from __future__ import annotations

from typing import Optional

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from mysql.connector import Error as MySQLError


class ApiError(Exception):
    def __init__(
        self,
        status_code: int,
        message: str,
        *,
        kind: str = "REQUEST",
        sql_message: Optional[str] = None,
        sql_state: Optional[str] = None,
        errno: Optional[int] = None,
    ):
        super().__init__(message)
        self.status_code = status_code
        self.message = message
        self.kind = kind
        self.sql_message = sql_message
        self.sql_state = sql_state
        self.errno = errno


def classify_mysql_error(err: MySQLError) -> tuple[int, str]:
    errno = getattr(err, "errno", None)
    sqlstate = getattr(err, "sqlstate", None)

    if errno == 1644 or sqlstate == "45000":
        return 409, "TRIGGER"
    if errno == 1062:
        return 409, "UNIQUE / PRIMARY KEY"
    if errno in (1451, 1452):
        return 400, "FOREIGN KEY"
    if errno == 3819:
        return 400, "CHECK"
    if errno in (1048, 1364):
        return 400, "NOT NULL"
    if errno in (1406, 1265, 1292, 1366, 1264):
        return 400, "DATA TYPE"
    if sqlstate:
        return 400, "SQL"
    return 500, "SERVER"


def build_error_payload(
    *,
    kind: str,
    message: str,
    sql_message: Optional[str] = None,
    sql_state: Optional[str] = None,
    errno: Optional[int] = None,
) -> dict:
    # client/src/api.js passes `data.error` into `new ApiError(data.error, res.status)`
    # and client/src/components/ui.jsx reads `kind`, `message`, `sqlMessage`, `sqlState`, `errno`.
    return {
        "error": {
            "kind": kind,
            "message": message,
            "sqlMessage": sql_message,
            "sqlState": sql_state,
            "errno": errno,
        },
        "kind": kind,
        "sqlMessage": sql_message,
        "sqlState": sql_state,
        "errno": errno,
    }


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def api_error_handler(_req: Request, exc: ApiError):
        return JSONResponse(
            status_code=exc.status_code,
            content=build_error_payload(
                kind=exc.kind,
                message=exc.message,
                sql_message=exc.sql_message,
                sql_state=exc.sql_state,
                errno=exc.errno,
            ),
        )

    @app.exception_handler(MySQLError)
    async def mysql_error_handler(_req: Request, exc: MySQLError):
        status_code, kind = classify_mysql_error(exc)
        sql_message = getattr(exc, "msg", None) or str(exc)
        sql_state = getattr(exc, "sqlstate", None)
        errno = getattr(exc, "errno", None)
        return JSONResponse(
            status_code=status_code,
            content=build_error_payload(
                kind=kind,
                message=sql_message,
                sql_message=sql_message,
                sql_state=sql_state,
                errno=errno,
            ),
        )

    @app.exception_handler(Exception)
    async def unhandled_error_handler(_req: Request, exc: Exception):
        return JSONResponse(
            status_code=500,
            content=build_error_payload(kind="SERVER", message=str(exc)),
        )

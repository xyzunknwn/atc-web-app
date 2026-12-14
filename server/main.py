from __future__ import annotations

import asyncio
import os
import time
from contextlib import asynccontextmanager
from typing import Any, Optional

from dotenv import load_dotenv
from fastapi import Body, FastAPI, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from mysql.connector import Error as MySQLError
from pydantic import BaseModel

from database import (
    call_proc,
    execute_write,
    format_sql_preview,
    query_all,
    query_one,
)
from errors import ApiError, build_error_payload, register_exception_handlers
from queries import Q1_SQL, QUERIES
from schema import TABLES, check_foreign_keys, resolve_table

load_dotenv()

DATE_COLS = {"scheduled_departure", "scheduled_arrival", "event_time"}


class StatusUpdate(BaseModel):
    status: str


async def _occupancy_sweeper() -> None:
    while True:
        try:
            await asyncio.to_thread(call_proc, "sp_release_expired_runways")
        except Exception:
            pass
        await asyncio.sleep(5)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    task = asyncio.create_task(_occupancy_sweeper())
    try:
        yield
    finally:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass


app = FastAPI(
    title="ATC Operations Terminal API",
    description="FastAPI + MySQL 8.x (Stored Procedures & Triggers) backend for the ATC Operations Terminal.",
    version="2.0.0",
    lifespan=lifespan,
)

register_exception_handlers(app)

raw_origins = os.getenv("CORS_ORIGIN", "")
origins = [o.strip().rstrip("/") for o in raw_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins if origins else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---- helpers ----
def _normalize(val: Any) -> Any:
    return val.strip() if isinstance(val, str) else val


def _is_blank(val: Any) -> bool:
    return val is None or val == ""


def _fix_date(val: Any) -> Any:
    if isinstance(val, str):
        v = val.replace("T", " ")
        # HTML datetime-local sends 'YYYY-MM-DD HH:MM' without seconds
        if len(v) == 16 and v[10] == " ":
            v += ":00"
        return v
    return val


def _get_table(name: str) -> tuple[str, dict]:
    resolved = resolve_table(name)
    if not resolved:
        raise ApiError(404, f"Unknown table '{name}'")
    return resolved, TABLES[resolved]


def _pick_row(meta: dict, body: dict) -> dict:
    row: dict[str, Any] = {}
    for col in meta["cols"]:
        if col not in body:
            continue
        val = _normalize(body[col])
        if col in meta["defaults"] and _is_blank(val):
            continue
        if val == "":
            val = None
        if col in DATE_COLS:
            val = _fix_date(val)
        row[col] = val
    return row


def _insert_row(name: str, body: dict) -> dict:
    meta = TABLES[name]
    row = _pick_row(meta, body)
    check_foreign_keys(meta, row)

    if name == "flights":
        if not row:
            raise ApiError(400, "No fields supplied")
        args = (
            row.get("flight_id"),
            row.get("flight_number"),
            row.get("tail_number"),
            row.get("origin_airport"),
            row.get("destination_airport"),
            row.get("scheduled_departure"),
            row.get("scheduled_arrival"),
            row.get("assigned_runway_id"),
            row.get("flight_status"),
        )
        rows = call_proc("sp_schedule_flight", args)
        return rows[0] if rows else {}

    if name == "atc_logs":
        if not row:
            raise ApiError(400, "No fields supplied")
        args = (
            row.get("log_id"),
            row.get("flight_id"),
            row.get("controller_id"),
            row.get("event_time"),
            row.get("clearance_type"),
            row.get("assigned_altitude_ft"),
            row.get("assigned_heading"),
            row.get("remarks"),
        )
        rows = call_proc("sp_issue_clearance", args)
        return rows[0] if rows else {}

    cols = list(row.keys())
    if not cols:
        raise ApiError(400, "No fields supplied")
    col_sql = ", ".join(f"`{c}`" for c in cols)
    placeholders = ", ".join(["%s"] * len(cols))
    sql = f"INSERT INTO `{name}` ({col_sql}) VALUES ({placeholders})"
    execute_write(sql, [row[c] for c in cols])
    created = query_one(
        f"SELECT * FROM `{name}` WHERE `{meta['pk']}` = %s",
        (row.get(meta["pk"]),),
    )
    return created or {}


# ---- health ----
@app.get("/api/health")
def health():
    try:
        query_one("SELECT 1 AS ok")
        return {"status": "ok", "db": "connected", "backend": "fastapi"}
    except Exception as exc:
        return JSONResponse(
            status_code=500,
            content={"status": "error", "db": "disconnected", "message": str(exc)},
        )


# ---- live runway occupancy & trigger messages ----
@app.get("/api/live")
def live(since: int = Query(default=0)):
    call_proc("sp_release_expired_runways")
    occupancy = query_all(
        """SELECT o.occupancy_id, o.runway_id, r.airport_code, r.designation,
                  f.flight_number, o.operation, o.occupied_until,
                  GREATEST(TIMESTAMPDIFF(SECOND, NOW(), o.occupied_until), 0) AS seconds_remaining
           FROM runway_occupancy o
           JOIN runways r ON r.runway_id = o.runway_id
           LEFT JOIN flights f ON f.flight_id = o.flight_id
           WHERE o.occupied_until > NOW()
           ORDER BY o.occupied_until"""
    )
    notifications = query_all(
        """SELECT notification_id, created_at, level, runway_id, message
           FROM atc_notifications
           WHERE notification_id > %s
           ORDER BY notification_id
           LIMIT 50""",
        (since,),
    )
    max_row = query_one("SELECT COALESCE(MAX(notification_id), 0) AS max_id FROM atc_notifications")
    return {
        "occupancy": occupancy,
        "notifications": notifications,
        "max_id": max_row["max_id"] if max_row else 0,
    }


# ---- dashboard ----
@app.get("/api/dashboard/kpis")
def dashboard_kpis():
    rows = call_proc("sp_get_dashboard_kpis")
    return rows[0] if rows else {}


@app.get("/api/dashboard/active-flights")
def dashboard_active_flights():
    rows = query_all(Q1_SQL)
    return {"sql": Q1_SQL, "rows": rows}


# ---- flights & runways ----
@app.get("/api/flights")
def list_flights(status: Optional[str] = Query(default=None)):
    params: list[Any] = []
    where = ""
    if status:
        where = "WHERE f.flight_status = %s"
        params.append(status)
    return query_all(
        f"""SELECT f.*, rw.designation AS runway
            FROM flights f
            LEFT JOIN runways rw ON f.assigned_runway_id = rw.runway_id
            {where}
            ORDER BY f.scheduled_departure ASC""",
        params,
    )


@app.patch("/api/flights/{flight_id}/status")
def update_flight_status(flight_id: int, payload: StatusUpdate):
    rows = call_proc("sp_update_flight_status", (flight_id, payload.status))
    if not rows:
        raise ApiError(404, f"Flight {flight_id} not found")
    return rows[0]


@app.patch("/api/runways/{runway_id}/status")
def update_runway_status(runway_id: int, payload: StatusUpdate):
    rows = call_proc("sp_update_runway_status", (runway_id, payload.status))
    if not rows:
        raise ApiError(404, f"Runway {runway_id} not found")
    return rows[0]


# ---- dropdown options & next id ----
@app.get("/api/options")
def options():
    return {
        "airports": query_all("SELECT airport_code, name, city FROM airports ORDER BY airport_code"),
        "airlines": query_all("SELECT airline_code, name FROM airlines ORDER BY airline_code"),
        "aircraft": query_all("SELECT tail_number, model, airline_code FROM aircraft ORDER BY tail_number"),
        "runways": query_all("SELECT runway_id, airport_code, designation, status FROM runways ORDER BY runway_id"),
        "flights": query_all(
            "SELECT flight_id, flight_number, origin_airport, destination_airport, flight_status "
            "FROM flights ORDER BY flight_id"
        ),
        "controllers": query_all(
            "SELECT controller_id, full_name, station_airport, sector_role FROM controllers ORDER BY controller_id"
        ),
    }


@app.get("/api/next-id/{name}")
def next_id(name: str):
    table_name, meta = _get_table(name)
    if not meta["auto_id"]:
        return {"table": table_name, "next_id": None}
    row = query_one(f"SELECT COALESCE(MAX(`{meta['pk']}`), 0) + 1 AS next_id FROM `{table_name}`")
    return {"table": table_name, "next_id": row["next_id"] if row else 1}


# ---- generic table explorer / CRUD ----
@app.get("/api/tables")
def table_counts():
    counts: dict[str, int] = {}
    for table_name in TABLES:
        row = query_one(f"SELECT COUNT(*) AS n FROM `{table_name}`")
        counts[table_name] = row["n"] if row else 0
    return counts


@app.get("/api/tables/{name}")
def get_table_rows(name: str):
    table_name, meta = _get_table(name)
    rows = query_all(f"SELECT * FROM `{table_name}` ORDER BY `{meta['order']}`")
    return {"table": table_name, "pk": meta["pk"], "rowCount": len(rows), "rows": rows}


@app.post("/api/tables/{name}", status_code=201)
def create_table_row(name: str, body: dict[str, Any] = Body(default={})):
    table_name, _ = _get_table(name)
    return _insert_row(table_name, body)


# Friendly aliases: POST /api/flights, /api/airports, /api/atc-logs, ...
for _alias in [*TABLES.keys(), "atc-logs"]:
    _resolved_alias = resolve_table(_alias)

    def _make_alias_handler(target_table: str):
        def _handler(body: dict[str, Any] = Body(default={})):
            return _insert_row(target_table, body)

        return _handler

    app.add_api_route(
        f"/api/{_alias}",
        _make_alias_handler(_resolved_alias),
        methods=["POST"],
        status_code=201,
        tags=["CRUD Aliases"],
    )


@app.patch("/api/tables/{name}/{item_id}")
def update_table_row(name: str, item_id: str, body: dict[str, Any] = Body(default={})):
    table_name, meta = _get_table(name)
    row = _pick_row(meta, body)
    row.pop(meta["pk"], None)
    check_foreign_keys(meta, row)
    cols = list(row.keys())
    if not cols:
        raise ApiError(400, "No updatable fields supplied")
    set_sql = ", ".join(f"`{c}` = %s" for c in cols)
    affected = execute_write(
        f"UPDATE `{table_name}` SET {set_sql} WHERE `{meta['pk']}` = %s",
        [*[row[c] for c in cols], item_id],
    )
    if not affected:
        existing = query_one(f"SELECT 1 AS ok FROM `{table_name}` WHERE `{meta['pk']}` = %s", (item_id,))
        if not existing:
            raise ApiError(404, f"{table_name} record '{item_id}' not found")
    updated = query_one(f"SELECT * FROM `{table_name}` WHERE `{meta['pk']}` = %s", (item_id,))
    return updated or {}


@app.delete("/api/tables/{name}/{item_id}")
def delete_table_row(name: str, item_id: str):
    table_name, meta = _get_table(name)
    affected = execute_write(f"DELETE FROM `{table_name}` WHERE `{meta['pk']}` = %s", (item_id,))
    if not affected:
        raise ApiError(404, f"{table_name} record '{item_id}' not found")
    return {"deleted": True, "table": table_name, "id": item_id}


# ---- analytics ----
@app.get("/api/analytics/queries")
def list_queries():
    return [
        {"id": q["id"], "title": q["title"], "concept": q["concept"], "description": q["description"]}
        for q in QUERIES
    ]


@app.post("/api/analytics/q7/run")
def run_trigger_test():
    rw = query_one(
        """SELECT runway_id, airport_code, designation, status
           FROM runways
           WHERE status = 'CLOSED'
           ORDER BY runway_id
           LIMIT 1"""
    )
    if not rw:
        raise ApiError(404, "No CLOSED runway available to test. Close a runway in the ATC Terminal first.")

    ac = query_one("SELECT tail_number FROM aircraft ORDER BY tail_number LIMIT 1")
    nid = query_one("SELECT COALESCE(MAX(flight_id), 0) + 1 AS id FROM flights")
    test_id = nid["id"] if nid else 9999
    tail = ac["tail_number"] if ac else None

    proc_sql = "CALL sp_schedule_flight(%s, %s, %s, %s, %s, %s, %s, %s, %s)"
    params = [
        test_id,
        "TEST000",
        tail,
        rw["airport_code"],
        "DEL",
        "2030-01-01 10:00:00",
        "2030-01-01 12:00:00",
        rw["runway_id"],
        "SCHEDULED",
    ]
    executed_sql = format_sql_preview(proc_sql, params)

    try:
        call_proc("sp_schedule_flight", params)
        execute_write("DELETE FROM flights WHERE flight_id = %s", (test_id,))
        return {
            "rejected": False,
            "runway": rw,
            "executed_sql": executed_sql,
            "message": "WARNING: insert succeeded - trg_prevent_closed_runway is NOT installed. Test row removed.",
        }
    except MySQLError as exc:
        return {
            "rejected": True,
            "runway": rw,
            "executed_sql": executed_sql,
            "error": {
                "sqlMessage": getattr(exc, "msg", None) or str(exc),
                "sqlState": getattr(exc, "sqlstate", None),
                "errno": getattr(exc, "errno", None),
                "code": getattr(exc, "errno", None),
            },
        }


@app.get("/api/analytics/{query_id}")
def run_analytics_query(query_id: str, request: Request):
    q = next((item for item in QUERIES if item["id"] == query_id), None)
    if not q:
        raise ApiError(404, f"Unknown query '{query_id}'")
    sql, params = q["build"](dict(request.query_params))
    started = time.perf_counter()
    rows = query_all(sql, params)
    elapsed_ms = round((time.perf_counter() - started) * 1000)
    return {
        "id": q["id"],
        "title": q["title"],
        "concept": q["concept"],
        "description": q["description"],
        "sql": sql,
        "params": params,
        "executed_sql": format_sql_preview(sql, params),
        "ms": elapsed_ms,
        "columns": list(rows[0].keys()) if rows else [],
        "rowCount": len(rows),
        "rows": rows,
    }


@app.api_route("/api/{rest_of_path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
def api_not_found(request: Request, rest_of_path: str):
    return JSONResponse(
        status_code=404,
        content=build_error_payload(
            kind="REQUEST",
            message=f"Route {request.method} /api/{rest_of_path} not found",
        ),
    )


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)

from __future__ import annotations

import os
import threading
import time
from contextlib import contextmanager
from datetime import date, datetime
from decimal import Decimal
from typing import Optional, Union
from urllib.parse import unquote, urlparse

from dotenv import load_dotenv
from mysql.connector import errors as mysql_errors
from mysql.connector import pooling

load_dotenv()

POOL_SIZE = max(1, min(int(os.getenv("DB_POOL_SIZE") or 16), 32))


def build_db_config(include_database: bool = True) -> dict:
    database_url = (os.getenv("DATABASE_URL") or "").strip()
    if database_url:
        parsed = urlparse(database_url)
        conn = {
            "host": parsed.hostname or "127.0.0.1",
            "port": int(parsed.port or 3306),
            "user": unquote(parsed.username or "root"),
            "password": unquote(parsed.password or ""),
            "database": parsed.path.lstrip("/") or os.getenv("DB_NAME", "atc"),
        }
    else:
        conn = {
            "host": os.getenv("DB_HOST") or "127.0.0.1",
            "port": int(os.getenv("DB_PORT") or 3306),
            "user": os.getenv("DB_USER") or "root",
            "password": os.getenv("DB_PASSWORD") or "",
            "database": os.getenv("DB_NAME") or "atc",
        }

    conn["connection_timeout"] = 10

    if not include_database:
        conn.pop("database", None)

    ssl_enabled = (
        os.getenv("DB_SSL", "false").strip().lower() == "true"
        or "ssl-mode=required" in database_url.lower()
        or "ssl=true" in database_url.lower()
    )
    if ssl_enabled:
        conn["ssl_disabled"] = False

    return conn


_pool: Optional[pooling.MySQLConnectionPool] = None
_pool_lock = threading.Lock()
_pool_semaphore = threading.BoundedSemaphore(POOL_SIZE)


def get_pool() -> pooling.MySQLConnectionPool:
    global _pool
    if _pool is None:
        with _pool_lock:
            if _pool is None:
                cfg = build_db_config(include_database=True)
                _pool = pooling.MySQLConnectionPool(
                    pool_name="atc_pool",
                    pool_size=POOL_SIZE,
                    pool_reset_session=True,
                    **cfg,
                )
    return _pool


@contextmanager
def get_connection():
    """Acquire a pooled MySQL connection, waiting gracefully instead of throwing PoolError."""
    acquired = _pool_semaphore.acquire(timeout=15)
    if not acquired:
        raise mysql_errors.PoolError("Timed out waiting for an available MySQL connection.")

    conn = None
    try:
        pool = get_pool()
        for attempt in range(5):
            try:
                conn = pool.get_connection()
                break
            except mysql_errors.PoolError:
                if attempt == 4:
                    raise
                time.sleep(0.1)

        if not conn.is_connected():
            conn.reconnect(attempts=2, delay=0.2)

        yield conn
    finally:
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass
        _pool_semaphore.release()


def serialize_value(val):
    if isinstance(val, datetime):
        return val.strftime("%Y-%m-%d %H:%M:%S")
    if isinstance(val, date):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == val.to_integral_value() else float(val)
    if isinstance(val, (bytes, bytearray)):
        return val.decode("utf-8", errors="replace")
    return val


def serialize_row(row: Optional[dict]) -> Optional[dict]:
    if row is None:
        return None
    return {k: serialize_value(v) for k, v in row.items()}


def serialize_rows(rows: list[dict]) -> list[dict]:
    return [serialize_row(r) for r in rows]


def query_all(sql: str, params: Union[tuple, list] = ()) -> list[dict]:
    with get_connection() as conn:
        cur = conn.cursor(dictionary=True)
        try:
            cur.execute(sql, tuple(params))
            rows = cur.fetchall()
            return serialize_rows(rows)
        finally:
            cur.close()


def query_one(sql: str, params: Union[tuple, list] = ()) -> Optional[dict]:
    rows = query_all(sql, params)
    return rows[0] if rows else None


def execute_write(sql: str, params: Union[tuple, list] = ()) -> int:
    with get_connection() as conn:
        cur = conn.cursor()
        try:
            cur.execute(sql, tuple(params))
            conn.commit()
            return cur.rowcount
        except Exception:
            if conn.is_connected():
                conn.rollback()
            raise
        finally:
            cur.close()


def call_proc(proc_name: str, args: tuple | list = ()) -> list[dict]:
    with get_connection() as conn:
        cur = conn.cursor(dictionary=True)
        try:
            cur.callproc(proc_name, tuple(args))
            results: list[dict] = []
            for result in cur.stored_results():
                results.extend(serialize_rows(result.fetchall()))
            conn.commit()
            return results
        except Exception:
            if conn.is_connected():
                conn.rollback()
            raise
        finally:
            cur.close()


def format_sql_preview(sql: str, params: Union[tuple, list] = ()) -> str:
    """Format a parameterized SQL preview for the UI's 'View Executed SQL' block."""
    out = sql
    for p in params:
        if p is None:
            rep = "NULL"
        elif isinstance(p, bool):
            rep = "1" if p else "0"
        elif isinstance(p, (int, float)):
            rep = str(p)
        else:
            escaped = str(p).replace("'", "''")
            rep = f"'{escaped}'"
        out = out.replace("%s", rep, 1)
    return out
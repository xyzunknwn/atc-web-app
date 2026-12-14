"""Initialize the MySQL `atc` database from ../db/init.sql.

Supports DELIMITER // blocks (triggers and stored procedures) and works for
both local MySQL and cloud MySQL (DATABASE_URL / DB_* / DB_SSL=true).
Usage:
    cd server
    python scripts/init_db.py
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

import mysql.connector

SERVER_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SERVER_DIR))

from database import build_db_config  # noqa: E402


def split_sql(text: str) -> list[str]:
    stmts: list[str] = []
    delim = ";"
    buf: list[str] = []

    for line in text.splitlines():
        m = re.match(r"^\s*DELIMITER\s+(\S+)", line, re.IGNORECASE)
        if m:
            delim = m.group(1)
            continue
        if re.match(r"^\s*--", line) and not "".join(buf).strip():
            continue
        buf.append(line + "\n")
        joined = "".join(buf).rstrip()
        if joined.endswith(delim):
            stmt = joined[: -len(delim)].strip()
            if stmt:
                stmts.append(stmt)
            buf = []

    tail = "".join(buf).strip()
    if tail:
        stmts.append(tail)
    return stmts


def main() -> None:
    cfg = build_db_config(include_database=True)
    db_name = cfg.pop("database", "atc")
    sql_path = SERVER_DIR.parent / "db" / "init.sql"
    raw_sql = sql_path.read_text(encoding="utf-8")

    stmts = [
        s
        for s in split_sql(raw_sql)
        if not re.match(r"^(CREATE\s+DATABASE|USE)\b", s, re.IGNORECASE)
    ]

    conn = mysql.connector.connect(**cfg)
    try:
        cur = conn.cursor()
        try:
            try:
                cur.execute(f"CREATE DATABASE IF NOT EXISTS `{db_name}`")
            except mysql.connector.Error as exc:
                print(f"Warning: could not CREATE DATABASE ({exc.msg}); assuming it exists.")
            cur.execute(f"USE `{db_name}`")

            for stmt in stmts:
                cur.execute(stmt)
            conn.commit()
            print(f"Executed {len(stmts)} statements against database '{db_name}'.")
        finally:
            cur.close()
    finally:
        conn.close()


if __name__ == "__main__":
    main()

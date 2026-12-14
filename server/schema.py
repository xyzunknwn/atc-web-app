from __future__ import annotations

from typing import Optional

from database import query_one
from errors import ApiError

# Table metadata for the generic CRUD / explorer endpoints.
# `fks` are re-checked in the API layer because MySQL ignores inline
# "col TYPE REFERENCES tbl(col)" clauses (it only enforces table-level FOREIGN KEY).
TABLES: dict[str, dict] = {
    "airports": {
        "pk": "airport_code",
        "order": "airport_code",
        "auto_id": False,
        "cols": ["airport_code", "name", "city", "country", "elevation_ft"],
        "defaults": [],
        "fks": {},
    },
    "airlines": {
        "pk": "airline_code",
        "order": "airline_code",
        "auto_id": False,
        "cols": ["airline_code", "name", "callsign"],
        "defaults": [],
        "fks": {},
    },
    "aircraft": {
        "pk": "tail_number",
        "order": "tail_number",
        "auto_id": False,
        "cols": ["tail_number", "airline_code", "model", "wake_turbulence_category"],
        "defaults": [],
        "fks": {"airline_code": ("airlines", "airline_code")},
    },
    "runways": {
        "pk": "runway_id",
        "order": "runway_id",
        "auto_id": True,
        "cols": ["runway_id", "airport_code", "designation", "length_ft", "status"],
        "defaults": ["status"],
        "fks": {"airport_code": ("airports", "airport_code")},
    },
    "flights": {
        "pk": "flight_id",
        "order": "flight_id",
        "auto_id": True,
        "cols": [
            "flight_id",
            "flight_number",
            "tail_number",
            "origin_airport",
            "destination_airport",
            "scheduled_departure",
            "scheduled_arrival",
            "assigned_runway_id",
            "flight_status",
        ],
        "defaults": ["flight_status"],
        "fks": {
            "tail_number": ("aircraft", "tail_number"),
            "origin_airport": ("airports", "airport_code"),
            "destination_airport": ("airports", "airport_code"),
            "assigned_runway_id": ("runways", "runway_id"),
        },
    },
    "controllers": {
        "pk": "controller_id",
        "order": "controller_id",
        "auto_id": True,
        "cols": ["controller_id", "full_name", "badge_number", "station_airport", "sector_role"],
        "defaults": [],
        "fks": {"station_airport": ("airports", "airport_code")},
    },
    "atc_logs": {
        "pk": "log_id",
        "order": "log_id",
        "auto_id": True,
        "cols": [
            "log_id",
            "flight_id",
            "controller_id",
            "event_time",
            "clearance_type",
            "assigned_altitude_ft",
            "assigned_heading",
            "remarks",
        ],
        "defaults": ["event_time"],
        "fks": {
            "flight_id": ("flights", "flight_id"),
            "controller_id": ("controllers", "controller_id"),
        },
    },
}

ALIASES = {"atc-logs": "atc_logs"}


def resolve_table(name: str) -> Optional[str]:
    key = ALIASES.get(name, name)
    return key if key in TABLES else None


def check_foreign_keys(meta: dict, row: dict) -> None:
    for col, (ref_table, ref_col) in meta["fks"].items():
        val = row.get(col)
        if val is None or val == "":
            continue
        found = query_one(
            f"SELECT 1 AS ok FROM `{ref_table}` WHERE `{ref_col}` = %s LIMIT 1",
            (val,),
        )
        if not found:
            msg = (
                f"Cannot add or update a child row: foreign key constraint fails "
                f"(`{col}` -> `{ref_table}`.`{ref_col}` = '{val}' does not exist)"
            )
            raise ApiError(
                400,
                msg,
                kind="FOREIGN KEY",
                sql_message=f"Foreign key check on {col} -> {ref_table}({ref_col}) failed",
                sql_state="23000",
                errno=1452,
            )

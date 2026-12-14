# The 7 required DBMS queries + bonus queries. Every user-supplied value is bound via %s.

Q1_SQL = """SELECT f.flight_id, f.flight_number, al.name AS airline, f.tail_number, ac.model AS aircraft_model,
       f.origin_airport, o.city AS origin_city, f.destination_airport, d.city AS destination_city,
       rw.designation AS runway, f.scheduled_departure, f.scheduled_arrival, f.flight_status
FROM flights f
LEFT JOIN aircraft ac ON f.tail_number = ac.tail_number
LEFT JOIN airlines al ON ac.airline_code = al.airline_code
LEFT JOIN airports o  ON f.origin_airport = o.airport_code
LEFT JOIN airports d  ON f.destination_airport = d.airport_code
LEFT JOIN runways rw  ON f.assigned_runway_id = rw.runway_id
WHERE f.flight_status IN ('AIRBORNE', 'TAXIING')
ORDER BY f.scheduled_departure ASC"""


def _build_q1(_qs: dict) -> tuple[str, list]:
    return Q1_SQL, []


def _build_q2(_qs: dict) -> tuple[str, list]:
    sql = """SELECT clearance_type,
       COUNT(*) AS total_clearances,
       ROUND(AVG(assigned_altitude_ft), 0) AS avg_altitude_ft,
       MIN(assigned_altitude_ft) AS min_altitude_ft,
       MAX(assigned_altitude_ft) AS max_altitude_ft
FROM atc_logs
GROUP BY clearance_type
HAVING COUNT(*) >= %s
ORDER BY avg_altitude_ft DESC"""
    return sql, [2]


def _build_q3(_qs: dict) -> tuple[str, list]:
    sql = """SELECT a.country,
       COUNT(r.runway_id) AS total_runways,
       SUM(r.length_ft) AS total_length_ft,
       ROUND(AVG(r.length_ft), 0) AS avg_length_ft
FROM runways r
JOIN airports a ON r.airport_code = a.airport_code
GROUP BY a.country
HAVING SUM(r.length_ft) > %s
ORDER BY total_length_ft DESC"""
    return sql, [13000]


def _build_q4(_qs: dict) -> tuple[str, list]:
    sql = """SELECT flight_id, flight_number, tail_number, origin_airport, destination_airport,
       assigned_runway_id, flight_status, scheduled_departure
FROM flights
WHERE assigned_runway_id IN (
    SELECT runway_id FROM runways WHERE status IN ('CLOSED', 'MAINTENANCE')
)
ORDER BY flight_id"""
    return sql, []


def _build_q5(_qs: dict) -> tuple[str, list]:
    sql = """SELECT DISTINCT ac.tail_number, ac.model, ac.wake_turbulence_category
FROM aircraft ac
JOIN flights f   ON f.tail_number = ac.tail_number
JOIN atc_logs l  ON l.flight_id = f.flight_id
WHERE l.assigned_altitude_ft > (SELECT AVG(assigned_altitude_ft) FROM atc_logs)
ORDER BY ac.tail_number"""
    return sql, []


def _build_q6(qs: dict) -> tuple[str, list]:
    airport = str(qs.get("airport") or "BLR").upper()
    if airport == "ALL":
        return "SELECT * FROM atc_activity_summary ORDER BY event_time ASC", []
    return "SELECT * FROM atc_activity_summary WHERE station_airport = %s ORDER BY event_time ASC", [airport]


def _build_b1(_qs: dict) -> tuple[str, list]:
    sql = """SELECT c.controller_id, c.full_name, c.station_airport, c.sector_role,
       COUNT(l.log_id) AS clearances_issued
FROM controllers c
LEFT JOIN atc_logs l ON l.controller_id = c.controller_id
GROUP BY c.controller_id, c.full_name, c.station_airport, c.sector_role
ORDER BY clearances_issued DESC, c.full_name"""
    return sql, []


def _build_b2(_qs: dict) -> tuple[str, list]:
    sql = """SELECT wake_turbulence_category, COUNT(*) AS aircraft_count
FROM aircraft
GROUP BY wake_turbulence_category
ORDER BY FIELD(wake_turbulence_category, 'L', 'M', 'H', 'J')"""
    return sql, []


def _build_b3(qs: dict) -> tuple[str, list]:
    like = f"%{str(qs.get('q') or '').strip()}%"
    sql = """SELECT l.log_id, l.event_time, f.flight_number, c.full_name AS controller_name,
       l.clearance_type, l.assigned_altitude_ft, l.assigned_heading, l.remarks
FROM atc_logs l
LEFT JOIN flights f     ON l.flight_id = f.flight_id
LEFT JOIN controllers c ON l.controller_id = c.controller_id
WHERE f.flight_number LIKE %s OR c.full_name LIKE %s OR l.clearance_type LIKE %s
ORDER BY l.event_time ASC"""
    return sql, [like, like, like]


QUERIES = [
    {
        "id": "q1",
        "title": "Q1 — Active Flights Radar",
        "concept": "Multi-table JOIN & ORDER BY",
        "description": "All AIRBORNE or TAXIING flights with airline, aircraft model, origin/destination cities and runway designation.",
        "build": _build_q1,
    },
    {
        "id": "q2",
        "title": "Q2 — Clearance Altitude Analytics",
        "concept": "COUNT, AVG, MIN, MAX, GROUP BY, HAVING",
        "description": "For each clearance_type issued >= 2 times: total clearances and avg/min/max assigned altitude.",
        "build": _build_q2,
    },
    {
        "id": "q3",
        "title": "Q3 — Runway Infrastructure by Country",
        "concept": "JOIN, COUNT, SUM, AVG, GROUP BY, HAVING",
        "description": "Total runways, combined length and average length per country where SUM(length_ft) > 13000.",
        "build": _build_q3,
    },
    {
        "id": "q4",
        "title": "Q4 — Operational Disruption Audit",
        "concept": "Nested subquery with IN",
        "description": "Flights assigned to runways whose status is CLOSED or MAINTENANCE.",
        "build": _build_q4,
    },
    {
        "id": "q5",
        "title": "Q5 — High-Altitude Fleet Profile",
        "concept": "Scalar subquery with AVG & DISTINCT",
        "description": "Distinct aircraft assigned an altitude above the overall average altitude in atc_logs.",
        "build": _build_q5,
    },
    {
        "id": "q6",
        "title": "Q6 — Controller Activity Feed",
        "concept": "MySQL VIEW atc_activity_summary",
        "description": "Filterable by controller station airport (default BLR, or ALL), ordered by event_time ASC.",
        "build": _build_q6,
    },
    {
        "id": "b1",
        "title": "Bonus — Controller Workload Leaderboard",
        "concept": "LEFT JOIN, COUNT, GROUP BY",
        "description": "Number of clearances issued per controller (including controllers with none).",
        "build": _build_b1,
    },
    {
        "id": "b2",
        "title": "Bonus — Fleet by Wake Turbulence Category",
        "concept": "GROUP BY, COUNT",
        "description": "Fleet distribution across L, M, H and J wake turbulence categories.",
        "build": _build_b2,
    },
    {
        "id": "b3",
        "title": "Bonus — ATC Log Timeline Search",
        "concept": "JOIN + LIKE (parameterized)",
        "description": "Search the full atc_logs timeline by flight number, controller name or clearance type.",
        "build": _build_b3,
    },
]

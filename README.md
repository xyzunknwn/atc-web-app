# ATC Operations Terminal

Full-stack Air Traffic Control terminal for a DBMS micro-project, backed **strictly by MySQL 8.x** (database `atc`).
Insert/update/delete live records across all 7 tables, run the 7 required DBMS queries live, invoke MySQL Stored Procedures,
and demonstrate real database-level `CHECK`, `UNIQUE`, `PRIMARY KEY`, and `TRIGGER` enforcement.

```text
db/       init.sql                      (schema, view, seed data, triggers, stored procedures)
server/   Python FastAPI + mysql-connector -> deploy to Render
client/   React (Vite) + Tailwind CSS      -> deploy to Vercel
```

| Route        | Purpose |
|--------------|---------|
| `/`          | KPI strip (`sp_get_dashboard_kpis`) + live active flight board (Query 1) with status switcher |
| `/terminal`  | Schedule flights (`sp_schedule_flight`, trigger demo), issue clearances (`sp_issue_clearance`, CHECK & 60s occupancy demo), register infrastructure, toggle runway status |
| `/analytics` | Q1–Q6, Q7 live trigger test, bonus queries, collapsible "View Executed SQL" |
| `/tables`    | Browser for all 7 tables with search, counts, delete, inline status edit |

---

## 1. Local Development

Requirements: **Python 3.11+** (3.9+ compatible), **Node 18+**, and **MySQL 8.0.16+** (`CHECK` constraints are enforced from MySQL 8.0.16+).

### a) Backend (`server/`)

```bash
cd server
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env               # set DB_USER / DB_PASSWORD (or DATABASE_URL)
```

Initialize the `atc` database (creates tables, view, 15 seed rows per table, 6 triggers, and 6 stored procedures):

```bash
python scripts/init_db.py
```

*(Alternatively, run `mysql -u root -p < ../db/init.sql` directly.)*

Start the FastAPI server (runs on port `8000` by default to avoid macOS AirPlay Receiver on `5000`):

```bash
uvicorn main:app --reload --port 8000
```

- Health check: `http://localhost:8000/api/health`
- Interactive OpenAPI docs (great for DBMS viva demos): `http://localhost:8000/docs`

### b) Frontend (`client/`)

```bash
cd client
cp .env.example .env               # VITE_API_BASE_URL=http://localhost:8000
npm install
npm run dev                        # http://localhost:5173
```

---

## 2. Environment Variables

**`server/.env`**

| Variable | Notes |
|----------|-------|
| `PORT` | Defaults to `8000` (Render injects `$PORT` automatically) |
| `CORS_ORIGIN` | Comma-separated origins, e.g. `http://localhost:5173,https://your-app.vercel.app` |
| `DATABASE_URL` | Optional `mysql://user:pass@host:port/atc` (takes priority over `DB_*`) |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Individual MySQL connection settings |
| `DB_SSL` | Set to `true` for cloud MySQL hosts requiring TLS (e.g. Aiven, Railway, TiDB Cloud) |

**`client/.env`** — `VITE_API_BASE_URL` (backend URL, no trailing slash; defaults to `http://localhost:8000`).

---

## 3. Deploy Backend to Render

1. Provision a cloud MySQL 8 instance (Aiven, Railway, TiDB Cloud, etc.).
2. Put the cloud MySQL credentials in `server/.env` (with `DB_SSL=true`) and load the schema once from your machine:
   ```bash
   cd server
   source .venv/bin/activate
   python scripts/init_db.py
   ```
3. In Render, create a **New Web Service** and connect this repository:
   - **Root Directory:** `server`
   - **Runtime:** Python 3
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path:** `/api/health`
4. Set environment variables in Render:
   - `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` (or a single `DATABASE_URL`)
   - `DB_SSL=true`
   - `CORS_ORIGIN=https://your-app.vercel.app` (or `http://localhost:5173,https://your-app.vercel.app`)

---

## 4. Deploy Frontend to Vercel

1. In Vercel, **Add New Project** and import this repository:
   - **Root Directory:** `client`
   - **Framework Preset:** `Vite`
2. Add Environment Variable:
   - `VITE_API_BASE_URL=https://your-service.onrender.com`
3. `client/vercel.json` rewrites every route to `/index.html`, so `/terminal`, `/analytics`, and `/tables` never 404.
4. Copy your live Vercel URL into Render's `CORS_ORIGIN` and redeploy the backend if needed.

---

## 5. DBMS Features & Live Demos

- **Stored Procedures:**
  - `sp_schedule_flight` — inserts into `flights` (firing `trg_prevent_closed_runway` and `trg_runway_must_match_origin`) and returns the joined flight row.
  - `sp_issue_clearance` — inserts into `atc_logs` (firing `trg_runway_occupancy_guard` and `trg_runway_occupy_after_log`).
  - `sp_update_flight_status` — updates `flights.flight_status` and returns the updated row.
  - `sp_update_runway_status` — updates `runways.status` and logs a status notice in `atc_notifications`.
  - `sp_release_expired_runways` — marks expired `runway_occupancy` rows as `released = 1` every 5 seconds via FastAPI's lifespan worker, firing `trg_runway_reopen_notice`.
  - `sp_get_dashboard_kpis` — computes live KPIs for the `/` dashboard.
- **Triggers:**
  - Closed/Maintenance Runway Guard (`trg_prevent_closed_runway`): schedule a flight on runway `109` (AMD, CLOSED) or `104` (BOM, MAINTENANCE) → MySQL raises `ERROR 1644 (45000)`.
  - Origin-Runway Match (`trg_runway_must_match_origin` / `_upd`): schedule a flight from `BOM` on a `CCU` runway → MySQL raises `ERROR 1644 (45000)`.
  - 60-Second Runway Occupancy (`trg_runway_occupancy_guard`, `trg_runway_occupy_after_log`, `trg_runway_reopen_notice`): issue `TAXI`, `TAKEOFF`, or `LANDING` to lock the runway for 60 seconds; a second such clearance on the same runway is blocked until expiry.
- **CHECK / UNIQUE / PK / FK:**
  - `assigned_heading = 400` in *Issue Clearance* → MySQL `CHECK` violation (`errno 3819`, HTTP `400`).
  - Duplicate `callsign`, `badge_number`, or primary key → `errno 1062` (HTTP `409`).

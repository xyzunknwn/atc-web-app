import { useCallback, useEffect, useState } from 'react';
import { Radar, Plane, TowerControl, Users, ClipboardList, RefreshCw } from 'lucide-react';
import { api } from '../api.js';
import { Badge, DataTable, ErrorBanner, PageTitle, SqlBlock } from '../components/ui.jsx';

const STATUSES = ['SCHEDULED', 'TAXIING', 'AIRBORNE', 'LANDED', 'DIVERTED', 'CANCELLED'];

function Kpi({ icon: Icon, label, value, sub, color }) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between">
        <span className="label !mb-0">{label}</span>
        <Icon size={18} className={color} />
      </div>
      <div className={`mt-2 font-mono text-3xl font-bold ${color}`}>{value ?? '—'}</div>
      <div className="font-mono text-xs text-slate-500">{sub}</div>
    </div>
  );
}

function StatusSwitch({ flight, onChange, busy }) {
  return (
    <select className="rounded border border-slate-700 bg-obsidian px-2 py-1 font-mono text-xs text-slate-200 focus:border-cyan-400"
      value={flight.flight_status} disabled={busy}
      onChange={(e) => onChange(flight.flight_id, e.target.value)}>
      {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
    </select>
  );
}

export default function Dashboard() {
  const [kpis, setKpis] = useState(null);
  const [active, setActive] = useState({ rows: [], sql: '' });
  const [scheduled, setScheduled] = useState([]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [k, a, s] = await Promise.all([api.kpis(), api.activeFlights(), api.flights('SCHEDULED')]);
      setKpis(k); setActive(a); setScheduled(s);
    } catch (e) { setError(e); }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [load]);

  const changeStatus = async (id, status) => {
    setBusy(true); setError(null);
    try { await api.setFlightStatus(id, status); await load(); } catch (e) { setError(e); }
    setBusy(false);
  };

  return (
    <div>
      <PageTitle icon={Radar} title="Live ATC Operations" subtitle="Real-time counts and flight board straight from MySQL (auto-refresh 10s)" />
      <ErrorBanner error={error} onClose={() => setError(null)} />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi icon={Plane} label="Active Flights" value={kpis?.active_flights} color="text-cyan-300"
          sub={kpis ? `${kpis.airborne} airborne · ${kpis.taxiing} taxiing` : ''} />
        <Kpi icon={TowerControl} label="Runways Open / Unavailable" color="text-emerald-300"
          value={kpis ? <>{kpis.runways_open}<span className="text-slate-500"> / </span><span className="text-rose-400">{kpis.runways_unavailable}</span></> : null}
          sub="OPEN vs CLOSED + MAINTENANCE" />
        <Kpi icon={Users} label="On-Duty Controllers" value={kpis?.controllers_on_duty} color="text-amber-300" sub="registered ATC staff" />
        <Kpi icon={ClipboardList} label="ATC Clearances Logged" value={kpis?.clearances_logged} color="text-slate-100" sub="rows in atc_logs" />
      </div>

      <section className="card mb-6">
        <div className="flex items-center justify-between border-b border-edge px-4 py-3">
          <h2 className="font-mono text-sm font-bold uppercase tracking-widest text-cyan-300">Active Flight Board · Query 1</h2>
          <button className="btn !py-1" onClick={load}><RefreshCw size={14} /> Refresh</button>
        </div>
        <DataTable
          rows={active.rows}
          columns={['flight_number', 'airline', 'tail_number', 'aircraft_model', 'origin_airport', 'destination_airport', 'runway', 'scheduled_departure', 'flight_status', 'switch']}
          empty="No AIRBORNE or TAXIING flights."
          renderCell={(r, c) => {
            if (c === 'switch') return <StatusSwitch flight={r} onChange={changeStatus} busy={busy} />;
            if (c === 'flight_status') return <Badge status={r[c]} />;
            if (c === 'flight_number') return <span className="font-bold text-cyan-300">{r[c]}</span>;
            if (c === 'origin_airport') return `${r.origin_airport} (${r.origin_city ?? ''})`;
            if (c === 'destination_airport') return `${r.destination_airport} (${r.destination_city ?? ''})`;
            return r[c] ?? <span className="text-slate-600">NULL</span>;
          }}
        />
        <div className="px-4 pb-3"><SqlBlock sql={active.sql} /></div>
      </section>

      <section className="card">
        <div className="border-b border-edge px-4 py-3">
          <h2 className="font-mono text-sm font-bold uppercase tracking-widest text-slate-300">Scheduled Departures · move to TAXIING</h2>
        </div>
        <DataTable
          rows={scheduled}
          columns={['flight_number', 'tail_number', 'origin_airport', 'destination_airport', 'runway', 'scheduled_departure', 'flight_status', 'switch']}
          empty="No SCHEDULED flights."
          renderCell={(r, c) => {
            if (c === 'switch') return <StatusSwitch flight={r} onChange={changeStatus} busy={busy} />;
            if (c === 'flight_status') return <Badge status={r[c]} />;
            return r[c] ?? <span className="text-slate-600">NULL</span>;
          }}
          maxHeight="max-h-72"
        />
      </section>
    </div>
  );
}

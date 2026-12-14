import { useEffect, useState } from 'react';
import { BarChart3, Play, ShieldCheck, Search, Loader2 } from 'lucide-react';
import { api } from '../api.js';
import { DataTable, ErrorBanner, PageTitle, SqlBlock } from '../components/ui.jsx';

function QueryCard({ q, airports }) {
  const [res, setRes] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [airport, setAirport] = useState('BLR');
  const [search, setSearch] = useState('');

  const run = async (override) => {
    setBusy(true); setError(null);
    const params = {};
    if (q.id === 'q6') params.airport = override ?? airport;
    if (q.id === 'b3') params.q = override ?? search;
    try { setRes(await api.runQuery(q.id, params)); } catch (e) { setError(e); setRes(null); }
    setBusy(false);
  };

  return (
    <section className="card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-mono text-sm font-bold uppercase tracking-wider text-cyan-300">{q.title}</h3>
          <div className="mt-1 inline-block rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-300">{q.concept}</div>
          <p className="mt-2 max-w-3xl text-xs text-slate-400">{q.description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {q.id === 'q6' && (
            <select className="input !w-auto" value={airport} onChange={(e) => { setAirport(e.target.value); if (res) run(e.target.value); }}>
              <option value="ALL">ALL</option>
              {airports.map((a) => <option key={a.airport_code} value={a.airport_code}>{a.airport_code}</option>)}
            </select>
          )}
          {q.id === 'b3' && (
            <input className="input !w-56" placeholder="flight / controller / type" value={search}
              onChange={(e) => { setSearch(e.target.value); run(e.target.value); }} />
          )}
          <button className="btn" onClick={() => run()} disabled={busy}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : q.id === 'b3' ? <Search size={15} /> : <Play size={15} />} Run
          </button>
        </div>
      </div>
      <div className="mt-3"><ErrorBanner error={error} onClose={() => setError(null)} /></div>
      {res && (
        <div className="mt-3 rounded-md border border-edge">
          <div className="border-b border-edge px-3 py-1 font-mono text-[11px] text-slate-500">{res.rowCount} row(s) · {res.ms} ms</div>
          <DataTable columns={res.columns} rows={res.rows} maxHeight="max-h-80" />
          <div className="px-3 pb-2"><SqlBlock sql={res.executed_sql} /></div>
        </div>
      )}
    </section>
  );
}

function TriggerTest() {
  const [res, setRes] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true); setError(null); setRes(null);
    try { setRes(await api.runTriggerTest()); } catch (e) { setError(e); }
    setBusy(false);
  };
  return (
    <section className="card border-rose-500/40 p-4">
      <h3 className="font-mono text-sm font-bold uppercase tracking-wider text-rose-300">Q7 — Live Trigger Test</h3>
      <div className="mt-1 inline-block rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-300">BEFORE INSERT trigger · trg_prevent_closed_runway</div>
      <p className="mt-2 text-xs text-slate-400">Attempts to INSERT a test flight onto a CLOSED runway. MySQL should reject it with Error 1644 / SQLSTATE 45000 and nothing is saved.</p>
      <button className="btn btn-danger mt-3" onClick={run} disabled={busy}>
        {busy ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />} Run Safety Trigger Test
      </button>
      <div className="mt-4"><ErrorBanner error={error} /></div>
      {res?.rejected && (
        <div>
          <ErrorBanner error={{ details: { ...res.error, kind: 'TRIGGER' } }} />
          <p className="font-mono text-xs text-slate-400">Target runway: {res.runway.runway_id} · {res.runway.airport_code} {res.runway.designation} · {res.runway.status}</p>
        </div>
      )}
      {res && !res.rejected && <div className="rounded border border-amber-500 bg-amber-500/10 p-3 font-mono text-sm text-amber-300">{res.message}</div>}
      {res && <SqlBlock sql={res.executed_sql} />}
    </section>
  );
}

export default function Analytics() {
  const [queries, setQueries] = useState([]);
  const [airports, setAirports] = useState([]);
  const [error, setError] = useState(null);
  useEffect(() => {
    api.queries().then(setQueries).catch(setError);
    api.options().then((o) => setAirports(o.airports)).catch(() => {});
  }, []);

  const core = queries.filter((q) => q.id.startsWith('q'));
  const bonus = queries.filter((q) => q.id.startsWith('b'));
  return (
    <div>
      <PageTitle icon={BarChart3} title="DBMS Analytics & Query Explorer" subtitle="Each card executes live SQL against MySQL" />
      <ErrorBanner error={error} />
      <div className="space-y-4">
        {core.map((q) => <QueryCard key={q.id} q={q} airports={airports} />)}
        <TriggerTest />
        <h2 className="pt-4 font-mono text-sm font-bold uppercase tracking-widest text-slate-400">Bonus operational queries</h2>
        {bonus.map((q) => <QueryCard key={q.id} q={q} airports={airports} />)}
      </div>
    </div>
  );
}

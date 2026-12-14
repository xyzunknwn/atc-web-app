import { useCallback, useEffect, useState } from 'react';
import { Database, Trash2, Search } from 'lucide-react';
import { api } from '../api.js';
import { DataTable, ErrorBanner, PageTitle, defaultCell } from '../components/ui.jsx';

const TABLES = ['airports', 'airlines', 'aircraft', 'runways', 'flights', 'controllers', 'atc_logs'];
const STATUS_OPTS = {
  runways: { col: 'status', opts: ['OPEN', 'CLOSED', 'MAINTENANCE'] },
  flights: { col: 'flight_status', opts: ['SCHEDULED', 'TAXIING', 'AIRBORNE', 'LANDED', 'DIVERTED', 'CANCELLED'] },
};

export default function Tables() {
  const [active, setActive] = useState('airports');
  const [counts, setCounts] = useState({});
  const [data, setData] = useState(null);
  const [q, setQ] = useState('');
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const [c, d] = await Promise.all([api.tableCounts(), api.table(active)]);
      setCounts(c); setData(d);
    } catch (e) { setError(e); }
  }, [active]);
  useEffect(() => { setData(null); setQ(''); load(); }, [load]);

  const act = async (fn) => { setError(null); try { await fn(); await load(); } catch (e) { setError(e); } };
  const status = STATUS_OPTS[active];

  const rows = (data?.rows || []).filter((r) =>
    !q || Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(q.toLowerCase())));
  const columns = data?.rows?.[0] ? [...Object.keys(data.rows[0]), 'actions'] : [];

  return (
    <div>
      <PageTitle icon={Database} title="Database Explorer" subtitle="Browse and manage all 7 tables in the atc database" />
      <div className="mb-4 flex flex-wrap gap-2">
        {TABLES.map((t) => (
          <button key={t} onClick={() => setActive(t)}
            className={`rounded-md border px-3 py-1.5 font-mono text-xs ${active === t ? 'border-cyan-400 bg-cyan-500/15 text-cyan-300' : 'border-edge text-slate-400 hover:text-slate-100'}`}>
            {t} <span className="ml-1 rounded bg-slate-700/60 px-1.5 text-slate-300">{counts[t] ?? '…'}</span>
          </button>
        ))}
      </div>
      <ErrorBanner error={error} onClose={() => setError(null)} />
      <div className="card">
        <div className="flex items-center justify-between gap-3 border-b border-edge p-3">
          <div className="font-mono text-xs text-slate-400">SELECT * FROM <span className="text-emerald-300">{active}</span> — {rows.length} of {data?.rowCount ?? 0} rows</div>
          <div className="relative">
            <Search size={14} className="absolute left-2 top-2.5 text-slate-500" />
            <input className="input !w-64 !pl-7" placeholder="Search rows…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        <DataTable columns={columns} rows={rows} maxHeight="max-h-[34rem]" empty={data ? 'No matching rows.' : 'Loading…'}
          renderCell={(r, c) => {
            if (c === 'actions') {
              const id = r[data.pk];
              return (
                <button title="DELETE row" className="text-rose-400 hover:text-rose-200"
                  onClick={() => window.confirm(`DELETE FROM ${active} WHERE ${data.pk} = ${id}?`) && act(() => api.remove(active, id))}>
                  <Trash2 size={14} />
                </button>
              );
            }
            if (status && c === status.col) {
              return (
                <select className="rounded border border-slate-700 bg-obsidian px-1 py-0.5 font-mono text-xs"
                  value={r[c]} onChange={(e) => act(() => api.update(active, r[data.pk], { [status.col]: e.target.value }))}>
                  {status.opts.map((s) => <option key={s}>{s}</option>)}
                </select>
              );
            }
            return defaultCell(r[c]);
          }} />
      </div>
    </div>
  );
}

import { useState } from 'react';
import { ShieldAlert, AlertTriangle, ChevronDown, ChevronRight, Code2 } from 'lucide-react';

const BADGE = {
  OPEN: 'emerald', LANDED: 'emerald',
  AIRBORNE: 'cyan', SCHEDULED: 'slate',
  TAXIING: 'amber', MAINTENANCE: 'amber',
  CLOSED: 'rose', CANCELLED: 'rose', DIVERTED: 'rose',
};
const COLORS = {
  emerald: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  cyan: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300',
  amber: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  rose: 'border-rose-500/40 bg-rose-500/10 text-rose-300',
  slate: 'border-slate-600 bg-slate-700/30 text-slate-300',
};
export const isStatus = (v) => typeof v === 'string' && Object.prototype.hasOwnProperty.call(BADGE, v);

export function Badge({ status }) {
  return (
    <span className={`inline-block rounded border px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wider ${COLORS[BADGE[status] || 'slate']}`}>
      {status}
    </span>
  );
}

export function ErrorBanner({ error, onClose }) {
  if (!error) return null;
  const d = error.details || { message: error.message };
  const trigger = d.errno === 1644 || d.sqlState === '45000' || d.kind === 'TRIGGER';
  const Icon = trigger ? ShieldAlert : AlertTriangle;
  return (
    <div role="alert" className={`mb-4 rounded-lg border-2 border-rose-500 bg-rose-950/60 p-4 ${trigger ? 'animate-pulse-slow shadow-[0_0_25px_rgba(244,63,94,0.35)]' : ''}`}>
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 shrink-0 text-rose-400" size={trigger ? 28 : 22} />
        <div className="min-w-0 flex-1">
          <div className="font-mono text-sm font-bold uppercase tracking-widest text-rose-300">
            {trigger ? 'ATC SAFETY INTERLOCK ALERT' : `Database ${d.kind || 'error'} violation`}
          </div>
          <div className="mt-1 font-mono text-sm text-rose-100">{d.sqlMessage || d.message}</div>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 font-mono text-xs text-rose-300/80">
            {d.errno != null && <span>MySQL Error {d.errno}</span>}
            {d.sqlState && <span>SQLSTATE {d.sqlState}</span>}
            {d.kind && <span>Type: {d.kind}</span>}
            {trigger && <span>Source: MySQL trigger</span>}
          </div>
        </div>
        {onClose && <button onClick={onClose} className="font-mono text-xs text-rose-300 hover:text-white">DISMISS</button>}
      </div>
    </div>
  );
}

export function SqlBlock({ sql, title = 'View Executed SQL' }) {
  const [open, setOpen] = useState(false);
  if (!sql) return null;
  return (
    <div className="mt-3">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-1 font-mono text-xs text-cyan-400 hover:text-cyan-200">
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />} <Code2 size={14} /> {title}
      </button>
      {open && (
        <pre className="mt-2 overflow-x-auto rounded-md border border-edge bg-obsidian p-3 font-mono text-xs leading-relaxed text-emerald-300">{sql}</pre>
      )}
    </div>
  );
}

export function DataTable({ columns, rows, renderCell, empty = 'No rows returned.', maxHeight = 'max-h-[28rem]' }) {
  const cols = columns?.length ? columns : rows?.[0] ? Object.keys(rows[0]) : [];
  if (!rows?.length) return <div className="p-6 text-center font-mono text-sm text-slate-500">{empty}</div>;
  return (
    <div className={`overflow-auto ${maxHeight}`}>
      <table className="w-full border-collapse">
        <thead className="sticky top-0 bg-panel">
          <tr>{cols.map((c) => <th key={c} className="th">{c}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="hover:bg-slate-800/40">
              {cols.map((c) => (
                <td key={c} className="td">
                  {renderCell ? renderCell(r, c) : defaultCell(r[c])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function defaultCell(v) {
  if (v === null || v === undefined) return <span className="text-slate-600">NULL</span>;
  if (isStatus(v)) return <Badge status={v} />;
  return String(v);
}

export function PageTitle({ icon: Icon, title, subtitle }) {
  return (
    <div className="mb-5 flex items-center gap-3">
      <Icon className="text-cyan-400" size={26} />
      <div>
        <h1 className="font-mono text-xl font-bold uppercase tracking-widest text-slate-100">{title}</h1>
        {subtitle && <p className="font-mono text-xs text-slate-500">{subtitle}</p>}
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Lock, Unlock, X } from 'lucide-react';
import { api } from '../api.js';

// Polls /api/live: shows runways currently occupied (60 s countdown) and pops up
// the messages written by the MySQL triggers (OCCUPIED / REOPENED).
export default function LiveBar() {
  const [occupancy, setOccupancy] = useState([]);
  const [toasts, setToasts] = useState([]);
  const since = useRef(null);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const d = await api.live(since.current ?? 0);
        if (!alive) return;
        setOccupancy(d.occupancy);
        if (since.current === null) { since.current = d.max_id; return; } // skip history on first load
        if (d.notifications.length) {
          since.current = d.max_id;
          const fresh = d.notifications.map((n) => ({ ...n, key: n.notification_id }));
          setToasts((t) => [...t, ...fresh].slice(-5));
          fresh.forEach((n) => setTimeout(() => setToasts((t) => t.filter((x) => x.key !== n.key)), 10000));
        }
      } catch { /* server offline: header shows status */ }
    };
    tick();
    const id = setInterval(tick, 2000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  // local 1s countdown between polls
  const [, force] = useState(0);
  useEffect(() => { const i = setInterval(() => force((x) => x + 1), 1000); return () => clearInterval(i); }, []);
  const started = useRef(new Map());
  occupancy.forEach((o) => { if (!started.current.has(o.occupancy_id)) started.current.set(o.occupancy_id, { at: Date.now(), secs: o.seconds_remaining }); });

  return (
    <>
      {occupancy.length > 0 && (
        <div className="border-b border-amber-500/30 bg-amber-500/5">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-2 font-mono text-xs">
            <span className="font-bold uppercase tracking-widest text-amber-300">Runways occupied</span>
            {occupancy.map((o) => {
              const s = started.current.get(o.occupancy_id);
              const left = Math.max(0, Math.round(s.secs - (Date.now() - s.at) / 1000));
              return (
                <span key={o.occupancy_id} className="flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-amber-200">
                  <Lock size={12} /> {o.runway_id} · {o.airport_code} {o.designation} · {o.operation} {o.flight_number} · {left}s
                </span>
              );
            })}
          </div>
        </div>
      )}
      <div className="fixed bottom-4 right-4 z-50 w-96 max-w-[90vw] space-y-2">
        {toasts.map((t) => {
          const open = t.level === 'REOPENED';
          return (
            <div key={t.key} className={`flex items-start gap-2 rounded-lg border-2 p-3 font-mono text-xs shadow-xl ${open ? 'border-emerald-500 bg-emerald-950/90 text-emerald-100' : 'border-amber-500 bg-amber-950/90 text-amber-100'}`}>
              {open ? <Unlock size={16} className="mt-0.5 shrink-0" /> : <Lock size={16} className="mt-0.5 shrink-0" />}
              <div className="flex-1"><div className="mb-0.5 font-bold tracking-widest">RUNWAY {t.level} · TRIGGER</div>{t.message}</div>
              <button onClick={() => setToasts((x) => x.filter((y) => y.key !== t.key))}><X size={14} /></button>
            </div>
          );
        })}
      </div>
    </>
  );
}

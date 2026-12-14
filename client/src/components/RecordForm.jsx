import { useCallback, useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { api } from '../api.js';
import { ErrorBanner } from './ui.jsx';

// fields: [{ name, label, type: text|number|select|datetime-local|textarea, options:[{value,label}], upper, maxLength, placeholder, help }]
export default function RecordForm({ table, pkField, fields, initial = {}, submitLabel, onSaved, children, extra }) {
  const [values, setValues] = useState(initial);
  const [error, setError] = useState(null);
  const [ok, setOk] = useState(null);
  const [busy, setBusy] = useState(false);

  const suggestId = useCallback(async () => {
    if (!pkField) return;
    try {
      const r = await api.nextId(table);
      if (r.next_id != null) setValues((v) => ({ ...v, [pkField]: String(r.next_id) }));
    } catch { /* non-fatal */ }
  }, [table, pkField]);

  useEffect(() => { suggestId(); }, [suggestId]);

  const set = (name, v) => setValues((s) => ({ ...s, [name]: v }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null); setOk(null);
    try {
      const row = await api.insert(table, values);
      setOk(`INSERT OK into ${table}: ${JSON.stringify(row)}`);
      setValues(initial);
      await suggestId();
      onSaved?.(row);
    } catch (err) { setError(err); }
    setBusy(false);
  };

  return (
    <form onSubmit={submit}>
      <ErrorBanner error={error} onClose={() => setError(null)} />
      {ok && <div className="mb-4 break-all rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 font-mono text-xs text-emerald-300">{ok}</div>}
      <div className="grid gap-4 md:grid-cols-2">
        {fields.map((f) => (
          <div key={f.name} className={f.type === 'textarea' ? 'md:col-span-2' : ''}>
            <label className="label" htmlFor={`${table}-${f.name}`}>{f.label || f.name}</label>
            {f.type === 'select' ? (
              <select id={`${table}-${f.name}`} className="input" value={values[f.name] ?? ''} onChange={(e) => set(f.name, e.target.value)}>
                <option value="">— select —</option>
                {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : f.type === 'textarea' ? (
              <textarea id={`${table}-${f.name}`} rows={2} className="input" value={values[f.name] ?? ''} onChange={(e) => set(f.name, e.target.value)} placeholder={f.placeholder} />
            ) : (
              <input id={`${table}-${f.name}`} className="input" type={f.type || 'text'} value={values[f.name] ?? ''}
                maxLength={f.maxLength} placeholder={f.placeholder}
                onChange={(e) => set(f.name, f.upper ? e.target.value.toUpperCase() : e.target.value)} />
            )}
            {f.help && <p className="mt-1 font-mono text-[10px] text-slate-500">{f.help}</p>}
            {f.render && f.render(values[f.name])}
          </div>
        ))}
      </div>
      {extra}
      <div className="mt-5 flex items-center gap-3">
        <button className="btn" disabled={busy}><Send size={15} /> {busy ? 'Transmitting…' : submitLabel}</button>
        {children}
      </div>
    </form>
  );
}

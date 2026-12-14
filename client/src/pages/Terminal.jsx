import { useCallback, useEffect, useState } from 'react';
import { TerminalSquare, PlaneTakeoff, Radio, Wrench } from 'lucide-react';
import { api } from '../api.js';
import { Badge, ErrorBanner, PageTitle } from '../components/ui.jsx';
import RecordForm from '../components/RecordForm.jsx';

const CLEARANCES = ['CLEARANCE', 'TAXI', 'TAKEOFF', 'ALTITUDE_CHANGE', 'LANDING', 'DIVERSION'];
const FLIGHT_STATUS = ['SCHEDULED', 'TAXIING', 'AIRBORNE', 'LANDED', 'DIVERTED', 'CANCELLED'];
const opt = (arr, v, l) => arr.map((x) => ({ value: x[v], label: l(x) }));

function RunwayToggle({ runways, onChanged }) {
  const [error, setError] = useState(null);
  const set = async (id, status) => {
    setError(null);
    try { await api.setRunwayStatus(id, status); onChanged(); } catch (e) { setError(e); }
  };
  return (
    <div className="mt-8">
      <h3 className="mb-3 font-mono text-sm font-bold uppercase tracking-widest text-amber-300">Runway Status Control</h3>
      <ErrorBanner error={error} onClose={() => setError(null)} />
      <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
        {runways.map((r) => (
          <div key={r.runway_id} className="flex items-center justify-between gap-2 rounded-md border border-edge bg-obsidian p-2">
            <div className="font-mono text-xs">
              <span className="font-bold text-slate-100">{r.runway_id}</span> · {r.airport_code} {r.designation} <Badge status={r.status} />
            </div>
            <div className="flex gap-1">
              {['OPEN', 'CLOSED', 'MAINTENANCE'].map((s) => (
                <button key={s} disabled={s === r.status} onClick={() => set(r.runway_id, s)}
                  className="rounded border border-slate-700 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 hover:border-cyan-400 disabled:opacity-30">
                  {s.slice(0, 4)}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const TABS = [
  { id: 'flight', label: 'Schedule Flight', icon: PlaneTakeoff },
  { id: 'clearance', label: 'Issue Clearance', icon: Radio },
  { id: 'infra', label: 'Infrastructure & Fleet', icon: Wrench },
];

const INFRA = ['airports', 'airlines', 'aircraft', 'runways', 'controllers'];

export default function Terminal() {
  const [tab, setTab] = useState('flight');
  const [infra, setInfra] = useState('airports');
  const [o, setO] = useState(null);
  const [error, setError] = useState(null);

  const loadOptions = useCallback(() => api.options().then(setO).catch(setError), []);
  useEffect(() => { loadOptions(); }, [loadOptions]);

  if (!o) return <div><PageTitle icon={TerminalSquare} title="ATC Terminal" /><ErrorBanner error={error} /><p className="font-mono text-sm text-slate-500">Loading reference data…</p></div>;

  const airports = opt(o.airports, 'airport_code', (a) => `${a.airport_code} — ${a.city}`);
  const runwayStatus = (id) => o.runways.find((r) => String(r.runway_id) === String(id))?.status;

  const forms = {
    flights: { table: 'flights', pk: 'flight_id', submit: 'File Flight Plan', fields: [
      { name: 'flight_id', label: 'flight_id (auto-suggested)', type: 'number' },
      { name: 'flight_number', label: 'flight_number', upper: true, maxLength: 10, placeholder: 'AI505' },
      { name: 'tail_number', label: 'tail_number', type: 'select', options: opt(o.aircraft, 'tail_number', (a) => `${a.tail_number} · ${a.model}`) },
      { name: 'origin_airport', label: 'origin_airport', type: 'select', options: airports },
      { name: 'destination_airport', label: 'destination_airport', type: 'select', options: airports },
      { name: 'scheduled_departure', label: 'scheduled_departure', type: 'datetime-local' },
      { name: 'scheduled_arrival', label: 'scheduled_arrival', type: 'datetime-local' },
      { name: 'assigned_runway_id', label: 'assigned_runway_id', type: 'select',
        options: opt(o.runways, 'runway_id', (r) => `${r.runway_id} · ${r.airport_code} ${r.designation} · ${r.status}`),
        help: 'Triggers: runway must be OPEN and located at the ORIGIN airport. Try 109 (AMD, CLOSED) or pick a runway from another airport.',
        render: (v) => v && runwayStatus(v) ? <div className="mt-1"><Badge status={runwayStatus(v)} /></div> : null },
      { name: 'flight_status', label: 'flight_status', type: 'select', options: FLIGHT_STATUS.map((s) => ({ value: s, label: s })) },
    ] },
    clearance: { table: 'atc_logs', pk: 'log_id', submit: 'Transmit Clearance', fields: [
      { name: 'log_id', label: 'log_id (auto-suggested)', type: 'number' },
      { name: 'flight_id', label: 'flight', type: 'select', options: opt(o.flights, 'flight_id', (f) => `${f.flight_id} · ${f.flight_number} ${f.origin_airport}→${f.destination_airport} (${f.flight_status})`) },
      { name: 'controller_id', label: 'controller', type: 'select', options: opt(o.controllers, 'controller_id', (c) => `${c.controller_id} · ${c.full_name} (${c.station_airport} ${c.sector_role})`) },
      { name: 'clearance_type', label: 'clearance_type', type: 'select', options: CLEARANCES.map((c) => ({ value: c, label: c })),
        help: 'TAXI / TAKEOFF / LANDING occupy the flight\'s runway for 60 s; it reopens automatically.' },
      { name: 'assigned_altitude_ft', label: 'assigned_altitude_ft', type: 'number', placeholder: '35000' },
      { name: 'assigned_heading', label: 'assigned_heading (0–360)', type: 'number', placeholder: '270', help: 'Enter e.g. 400 to see the MySQL CHECK constraint reject it.' },
      { name: 'remarks', label: 'remarks', type: 'textarea', placeholder: 'Climb and maintain FL350…' },
    ] },
    airports: { table: 'airports', pk: null, submit: 'Register Airport', fields: [
      { name: 'airport_code', label: 'airport_code (3)', upper: true, maxLength: 3 },
      { name: 'name', label: 'name' }, { name: 'city', label: 'city' }, { name: 'country', label: 'country' },
      { name: 'elevation_ft', label: 'elevation_ft', type: 'number' },
    ] },
    airlines: { table: 'airlines', pk: null, submit: 'Register Airline', fields: [
      { name: 'airline_code', label: 'airline_code (2)', upper: true, maxLength: 2 },
      { name: 'name', label: 'name' }, { name: 'callsign', label: 'callsign (UNIQUE)', upper: true },
    ] },
    aircraft: { table: 'aircraft', pk: null, submit: 'Register Aircraft', fields: [
      { name: 'tail_number', label: 'tail_number', upper: true, maxLength: 15 },
      { name: 'airline_code', label: 'airline', type: 'select', options: opt(o.airlines, 'airline_code', (a) => `${a.airline_code} — ${a.name}`) },
      { name: 'model', label: 'model' },
      { name: 'wake_turbulence_category', label: 'wake_turbulence_category', type: 'select', options: ['L', 'M', 'H', 'J'].map((x) => ({ value: x, label: x })) },
    ] },
    runways: { table: 'runways', pk: 'runway_id', submit: 'Register Runway', fields: [
      { name: 'runway_id', label: 'runway_id (auto-suggested)', type: 'number' },
      { name: 'airport_code', label: 'airport', type: 'select', options: airports },
      { name: 'designation', label: 'designation', maxLength: 5, upper: true, placeholder: '09L' },
      { name: 'length_ft', label: 'length_ft', type: 'number' },
      { name: 'status', label: 'status', type: 'select', options: ['OPEN', 'CLOSED', 'MAINTENANCE'].map((x) => ({ value: x, label: x })) },
    ] },
    controllers: { table: 'controllers', pk: 'controller_id', submit: 'Register Controller', fields: [
      { name: 'controller_id', label: 'controller_id (auto-suggested)', type: 'number' },
      { name: 'full_name', label: 'full_name' },
      { name: 'badge_number', label: 'badge_number (UNIQUE)', upper: true },
      { name: 'station_airport', label: 'station_airport', type: 'select', options: airports },
      { name: 'sector_role', label: 'sector_role', type: 'select', options: ['CLEARANCE', 'GROUND', 'TOWER', 'APPROACH', 'CENTER'].map((x) => ({ value: x, label: x })) },
    ] },
  };

  const renderForm = (key) => {
    const f = forms[key];
    return <RecordForm key={key} table={f.table} pkField={f.pk} fields={f.fields} submitLabel={f.submit} onSaved={loadOptions} />;
  };

  return (
    <div>
      <PageTitle icon={TerminalSquare} title="ATC Terminal" subtitle="Command console · inserts go straight into MySQL" />
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setTab(id)}
            className={`flex items-center gap-2 rounded-md border px-4 py-2 font-mono text-sm ${tab === id ? 'border-cyan-400 bg-cyan-500/15 text-cyan-300' : 'border-edge text-slate-400 hover:text-slate-100'}`}>
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>
      <div className="card p-5">
        {tab === 'flight' && renderForm('flights')}
        {tab === 'clearance' && renderForm('clearance')}
        {tab === 'infra' && (
          <>
            <div className="mb-5 flex flex-wrap gap-2">
              {INFRA.map((t) => (
                <button key={t} onClick={() => setInfra(t)}
                  className={`rounded border px-3 py-1 font-mono text-xs uppercase ${infra === t ? 'border-amber-400 bg-amber-500/15 text-amber-300' : 'border-edge text-slate-400 hover:text-slate-100'}`}>
                  {t}
                </button>
              ))}
            </div>
            {renderForm(infra)}
            <RunwayToggle runways={o.runways} onChanged={loadOptions} />
          </>
        )}
      </div>
    </div>
  );
}

// All backend calls live here.
const BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(details, status) {
    super(details?.message || 'Request failed');
    this.details = details; // { kind, message, sqlMessage, sqlState, errno }
    this.status = status;
  }
}

async function request(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError({ kind: 'NETWORK', message: `Cannot reach API at ${BASE}. Is the server running?` }, 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || { kind: 'SERVER', message: res.statusText }, res.status);
  return data;
}

export const api = {
  base: BASE,
  health: () => request('/api/health'),
  kpis: () => request('/api/dashboard/kpis'),
  activeFlights: () => request('/api/dashboard/active-flights'),
  flights: (status) => request(`/api/flights${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  setFlightStatus: (id, status) => request(`/api/flights/${id}/status`, { method: 'PATCH', body: { status } }),
  setRunwayStatus: (id, status) => request(`/api/runways/${id}/status`, { method: 'PATCH', body: { status } }),
  live: (since = 0) => request(`/api/live?since=${since}`),
  options: () => request('/api/options'),
  nextId: (table) => request(`/api/next-id/${table}`),
  tableCounts: () => request('/api/tables'),
  table: (name) => request(`/api/tables/${name}`),
  insert: (name, body) => request(`/api/tables/${name}`, { method: 'POST', body }),
  update: (name, id, body) => request(`/api/tables/${name}/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  remove: (name, id) => request(`/api/tables/${name}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  queries: () => request('/api/analytics/queries'),
  runQuery: (id, params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/api/analytics/${id}${qs ? `?${qs}` : ''}`);
  },
  runTriggerTest: () => request('/api/analytics/q7/run', { method: 'POST' }),
};

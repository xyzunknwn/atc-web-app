import { useEffect, useState } from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import { Radar, TerminalSquare, BarChart3, Database, PlaneTakeoff } from 'lucide-react';
import { api } from './api.js';
import Dashboard from './pages/Dashboard.jsx';
import Terminal from './pages/Terminal.jsx';
import Analytics from './pages/Analytics.jsx';
import Tables from './pages/Tables.jsx';
import LiveBar from './components/LiveBar.jsx';

const links = [
  { to: '/', label: 'Dashboard', icon: Radar },
  { to: '/terminal', label: 'ATC Terminal', icon: TerminalSquare },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/tables', label: 'DB Explorer', icon: Database },
];

export default function App() {
  const [health, setHealth] = useState(null);
  useEffect(() => {
    const ping = () => api.health().then(() => setHealth(true)).catch(() => setHealth(false));
    ping();
    const t = setInterval(ping, 15000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-edge bg-obsidian/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-3">
          <div className="flex items-center gap-2 font-mono text-lg font-bold tracking-widest text-cyan-300">
            <PlaneTakeoff size={22} /> ATC<span className="text-slate-500">/</span>OPS
          </div>
          <nav className="flex flex-1 flex-wrap gap-1">
            {links.map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} end={to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-2 rounded-md px-3 py-1.5 font-mono text-sm transition ${
                    isActive ? 'bg-cyan-500/15 text-cyan-300' : 'text-slate-400 hover:text-slate-100'}`}>
                <Icon size={16} /> {label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2 font-mono text-xs">
            <span className={`h-2 w-2 rounded-full ${health === null ? 'bg-amber-400' : health ? 'animate-pulse bg-emerald-400' : 'bg-rose-500'}`} />
            <span className="text-slate-400">MySQL {health === null ? '...' : health ? 'CONNECTED' : 'OFFLINE'}</span>
          </div>
        </div>
      </header>
      <LiveBar />
      <main className="mx-auto max-w-7xl px-4 py-6">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/terminal" element={<Terminal />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/tables" element={<Tables />} />
          <Route path="*" element={<Dashboard />} />
        </Routes>
      </main>
    </div>
  );
}

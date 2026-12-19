import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Database, Lightbulb, MessagesSquare, CalendarRange, BookOpen, Settings, LogOut, Cpu, Sparkles } from 'lucide-react';
import { useStore } from '../store/store';
import { useTheme } from '../store/theme';
import { clearSession } from '../lib/storage';
import { useState } from 'react';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/data', label: '1 Data & Privacy', icon: Database },
  { to: '/insights', label: '2 Insights', icon: Lightbulb },
  { to: '/ask', label: '3 Ask & Challenge', icon: MessagesSquare },
  { to: '/plan', label: '4 Plan', icon: CalendarRange },
  { to: '/story', label: '5 Story', icon: BookOpen },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export default function AppLayout() {
  const { session, setSession } = useStore();
  const theme = useTheme();
  const navigate = useNavigate();
  const [hasKey] = useState(() => Boolean(localStorage.getItem('yw:anthropic_key')));
  const [menuOpen, setMenuOpen] = useState(false);

  const logout = () => {
    clearSession();
    setSession(null);
    navigate('/login');
  };

  if (!session) {
    navigate('/login', { replace: true });
    return null;
  }

  const nav = (
    <nav className="flex flex-col gap-1" aria-label="Main">
      {NAV.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          onClick={() => setMenuOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
              isActive
                ? 'bg-primary-50 text-primary-800 dark:bg-primary-900/40 dark:text-primary-100'
                : 'text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-700/60'
            }`
          }
        >
          <Icon size={18} aria-hidden="true" />
          {label}
        </NavLink>
      ))}
      <button
        onClick={logout}
        className="mt-2 flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-900/30"
      >
        <LogOut size={18} aria-hidden="true" />
        Logout
      </button>
    </nav>
  );

  return (
    <div className="min-h-screen bg-stone-50 text-stone-800 dark:bg-stone-900 dark:text-stone-100">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-stone-200 bg-white p-4 dark:border-stone-700 dark:bg-stone-800 lg:flex">
        <div className="mb-6 flex items-center gap-2 px-2">
          <Sparkles size={22} className="text-primary-600 dark:text-primary-400" aria-hidden="true" />
          <span className="font-display text-xl font-bold">YearWise</span>
        </div>
        {nav}
        <div className="mt-auto px-2 pt-4">
          <p className="truncate text-xs text-stone-400 dark:text-stone-500">{session.email}</p>
        </div>
      </aside>

      {/* Mobile top bar + bottom tabs */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-stone-200 bg-white/90 px-4 py-3 backdrop-blur dark:border-stone-700 dark:bg-stone-800/90 lg:hidden">
        <button className="flex items-center gap-2" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen} aria-label="Toggle menu">
          <Sparkles size={20} className="text-primary-600 dark:text-primary-400" aria-hidden="true" />
          <span className="font-display text-lg font-bold">YearWise</span>
        </button>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${hasKey ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300' : 'bg-stone-100 text-stone-600 dark:bg-stone-700 dark:text-stone-300'}`}>
          <Cpu size={13} aria-hidden="true" />
          {hasKey ? 'Claude connected' : 'Local engine'}
        </span>
      </header>
      {menuOpen && (
        <div className="fixed inset-x-0 top-[57px] z-20 border-b border-stone-200 bg-white p-4 shadow-lg dark:border-stone-700 dark:bg-stone-800 lg:hidden">
          {nav}
        </div>
      )}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-stone-200 bg-white/95 py-2 backdrop-blur dark:border-stone-700 dark:bg-stone-800/95 lg:hidden" aria-label="Tabs">
        {NAV.slice(0, 6).map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) => `flex flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-[10px] ${isActive ? 'text-primary-700 dark:text-primary-300' : 'text-stone-500 dark:text-stone-400'}`}
          >
            <Icon size={20} aria-hidden="true" />
            {label.split(' ').slice(-1)[0]}
          </NavLink>
        ))}
      </nav>

      {/* AI mode chip (desktop) */}
      <div className="lg:pl-64">
        <div className="sticky top-0 z-20 hidden items-center justify-end gap-3 border-b border-stone-200 bg-stone-50/80 px-6 py-2.5 backdrop-blur dark:border-stone-700 dark:bg-stone-900/80 lg:flex">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${hasKey ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300' : 'bg-stone-200 text-stone-600 dark:bg-stone-700 dark:text-stone-300'}`}>
            <Cpu size={13} aria-hidden="true" />
            {hasKey ? 'Claude connected' : 'Local engine'}
          </span>
        </div>
        <main className="mx-auto max-w-5xl px-4 pb-24 pt-6 lg:px-8 lg:pb-12">
          <Outlet />
        </main>
      </div>
      <span className="hidden">{theme}</span>
    </div>
  );
}

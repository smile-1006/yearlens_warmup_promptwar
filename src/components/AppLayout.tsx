import { useState } from 'react';
import { NavLink, Outlet, useNavigate, Navigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Lightbulb,
  Activity,
  Database,
  CalendarRange,
  MessagesSquare,
  Settings,
  LogOut,
  Cpu,
  Sparkles,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  Menu,
  X,
  FileSpreadsheet,
  Tags,
  BookOpen,
  Plus,
} from 'lucide-react';
import { useStore } from '../store/store';
import { clearSession } from '../lib/storage';
import { isAiConfigured } from '../lib/claude';

const NAV = [
  { to: '/', label: 'Overview', short: 'Overview', icon: LayoutDashboard },
  { to: '/insights', label: 'Insights', short: 'Insights', icon: Lightbulb },
  { to: '/patterns', label: 'Patterns', short: 'Patterns', icon: Activity },
  { to: '/data', label: 'Data Ledger', short: 'Ledger', icon: Database },
  { to: '/plan-story', label: 'Plan & Story', short: 'Plan', icon: CalendarRange },
  { to: '/ask', label: 'Ask & Challenge', short: 'Ask', icon: MessagesSquare },
  { to: '/settings', label: 'Settings', short: 'Settings', icon: Settings },
];

export default function AppLayout() {
  const {
    session,
    setSession,
    privacyMode,
    togglePrivacyMode,
    privateCount,
    records,
    datasets,
    activeCsvId,
    activeDataset,
    setActiveCsvId,
  } = useStore();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const hasKey = isAiConfigured();
  const isShareable = privacyMode === 'shareable';

  const selectCsv = (id: string) => {
    setActiveCsvId(id);
    setMenuOpen(false);
  };

  const logout = () => {
    clearSession();
    setSession(null);
    navigate('/login');
  };

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  const privacyToggle = (
    <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 dark:border-stone-700 dark:bg-stone-900/60">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-stone-600 dark:text-stone-300">
          {isShareable ? (
            <ShieldCheck size={14} className="text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
          ) : (
            <Lock size={14} className="text-amber-700 dark:text-amber-400" aria-hidden="true" />
          )}
          Privacy view
        </span>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
            isShareable
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'
              : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200'
          }`}
        >
          {isShareable ? 'Shareable' : 'Private'}
        </span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={isShareable}
        aria-label={`Privacy mode: currently ${isShareable ? 'Shareable (private rows hidden)' : 'Private view (all rows visible)'}. Click to switch.`}
        onClick={togglePrivacyMode}
        className="flex w-full items-center justify-between rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs font-medium text-stone-800 transition-colors hover:border-primary-400 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
      >
        <span className="flex items-center gap-1.5">
          {isShareable ? (
            <>
              <EyeOff size={14} className="text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              Shareable
            </>
          ) : (
            <>
              <Eye size={14} className="text-amber-700 dark:text-amber-400" aria-hidden="true" />
              Private view
            </>
          )}
        </span>
        <span
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
            isShareable ? 'bg-emerald-600' : 'bg-stone-400 dark:bg-stone-600'
          }`}
          aria-hidden="true"
        >
          <span
            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
              isShareable ? 'translate-x-[18px]' : 'translate-x-[3px]'
            }`}
          />
        </span>
      </button>
      <p className="mt-2 text-[11px] leading-snug text-stone-600 dark:text-stone-400" aria-live="polite">
        {isShareable
          ? `${privateCount} private row${privateCount === 1 ? '' : 's'} hidden from ledger & evidence.`
          : `Showing all ${records.length} rows (${privateCount} private).`}
      </p>
    </div>
  );

  const nav = (
    <nav className="flex flex-col gap-1" aria-label="Main navigation">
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
                : 'text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-700/60'
            }`
          }
        >
          <Icon size={18} aria-hidden="true" />
          {label}
        </NavLink>
      ))}
      <button
        type="button"
        onClick={logout}
        className="mt-2 flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-900/30"
      >
        <LogOut size={18} aria-hidden="true" />
        Sign out
      </button>
    </nav>
  );

  const csvList = (
    <div className="mt-4 border-t border-stone-200 pt-3 dark:border-stone-700">
      <div className="mb-2 flex items-center justify-between px-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
          CSV Datasets ({datasets.length})
        </span>
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            navigate('/data');
          }}
          title="Upload another CSV"
          className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-primary-700 hover:bg-primary-50 dark:text-primary-300 dark:hover:bg-primary-900/30"
        >
          <Plus size={12} aria-hidden="true" />
          Add
        </button>
      </div>
      <div className="flex max-h-52 flex-col gap-1 overflow-y-auto pr-0.5" role="list" aria-label="CSV datasets">
        {datasets.map((ds) => {
          const isActive = ds.id === activeCsvId;
          const count =
            ds.kind === 'mapping'
              ? ds.mappingRules?.length ?? 0
              : ds.kind === 'dictionary'
              ? ds.dictionaryEntries?.length ?? 0
              : ds.records.length;
          const Icon =
            ds.kind === 'mapping' ? Tags : ds.kind === 'dictionary' ? BookOpen : FileSpreadsheet;
          return (
            <button
              key={ds.id}
              type="button"
              onClick={() => selectCsv(ds.id)}
              aria-current={isActive ? 'true' : undefined}
              className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                isActive
                  ? 'bg-primary-50 font-semibold text-primary-800 ring-1 ring-primary-200 dark:bg-primary-900/40 dark:text-primary-100 dark:ring-primary-700'
                  : 'text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-700/60'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <Icon size={14} className="shrink-0 opacity-80" aria-hidden="true" />
                <span className="truncate">{ds.filename}</span>
              </span>
              <span className="shrink-0 rounded-full bg-stone-200/80 px-1.5 py-0.5 font-mono text-[10px] text-stone-700 dark:bg-stone-700 dark:text-stone-200">
                {count}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-stone-50 text-stone-800 dark:bg-stone-900 dark:text-stone-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-xl focus:bg-primary-600 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      {/* Desktop sidebar */}
      <aside
        aria-label="Sidebar"
        className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col overflow-y-auto border-r border-stone-200 bg-white p-4 dark:border-stone-700 dark:bg-stone-800 lg:flex"
      >
        <div className="mb-5 flex items-center gap-2 px-2">
          <Sparkles size={22} className="text-primary-600 dark:text-primary-400" aria-hidden="true" />
          <span className="font-display text-xl font-bold tracking-tight text-stone-900 dark:text-stone-50">
            yearlin
          </span>
        </div>
        {nav}
        {csvList}
        <div className="mt-auto flex flex-col gap-3 pt-4">
          {privacyToggle}
          <div className="px-2">
            <p className="truncate text-xs font-medium text-stone-700 dark:text-stone-200">{session.name}</p>
            <p className="truncate text-xs text-stone-500 dark:text-stone-400">{session.email}</p>
          </div>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-stone-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-stone-700 dark:bg-stone-800/95 lg:hidden">
        <button
          type="button"
          className="flex items-center gap-2 rounded-lg p-1 text-stone-900 dark:text-stone-50"
          onClick={() => setMenuOpen((o) => !o)}
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
          aria-label="Toggle navigation menu"
        >
          {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          <Sparkles size={18} className="text-primary-600 dark:text-primary-400" aria-hidden="true" />
          <span className="font-display text-lg font-bold">yearlin</span>
        </button>
        <button
          type="button"
          role="switch"
          aria-checked={isShareable}
          onClick={togglePrivacyMode}
          aria-label={`Switch privacy mode (currently ${isShareable ? 'Shareable' : 'Private'})`}
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
            isShareable
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'
              : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200'
          }`}
        >
          {isShareable ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
          {isShareable ? 'Shareable' : 'Private'}
        </button>
      </header>

      {menuOpen && (
        <div
          id="mobile-menu"
          className="fixed inset-x-0 top-[57px] z-20 max-h-[80vh] overflow-y-auto border-b border-stone-200 bg-white p-4 shadow-lg dark:border-stone-700 dark:bg-stone-800 lg:hidden"
        >
          <div className="mb-3">{privacyToggle}</div>
          {nav}
          {csvList}
        </div>
      )}

      {/* Mobile bottom tabs */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-stone-200 bg-white/95 py-2 backdrop-blur dark:border-stone-700 dark:bg-stone-800/95 lg:hidden"
        aria-label="Primary tabs"
      >
        {NAV.slice(0, 5).map(({ to, short, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-medium ${
                isActive ? 'text-primary-700 dark:text-primary-300' : 'text-stone-600 dark:text-stone-300'
              }`
            }
          >
            <Icon size={19} aria-hidden="true" />
            {short}
          </NavLink>
        ))}
      </nav>

      {/* Main content area */}
      <div className="lg:pl-64">
        <div className="sticky top-0 z-20 hidden items-center justify-between gap-3 border-b border-stone-200 bg-stone-50/90 px-6 py-2.5 backdrop-blur dark:border-stone-700 dark:bg-stone-900/90 lg:flex">
          <div className="flex items-center gap-2 text-xs text-stone-600 dark:text-stone-300">
            {isShareable ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 font-medium text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200">
                <ShieldCheck size={13} aria-hidden="true" />
                Shareable mode — {privateCount} private row{privateCount === 1 ? '' : 's'} hidden
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 font-medium text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
                <Lock size={13} aria-hidden="true" />
                {activeDataset?.kind === 'mapping'
                  ? `Mapping rules — ${activeDataset.mappingRules?.length ?? 0} rules`
                  : activeDataset?.kind === 'dictionary'
                  ? `Data dictionary — ${activeDataset.dictionaryEntries?.length ?? 0} columns`
                  : `Private view — all ${records.length} rows visible`}
              </span>
            )}
            {activeDataset && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-100 px-2.5 py-1 font-mono text-[11px] font-semibold text-primary-800 dark:bg-primary-900/50 dark:text-primary-200">
                <FileSpreadsheet size={12} aria-hidden="true" />
                {activeDataset.filename}
              </span>
            )}
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
              hasKey
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'
                : 'bg-stone-200 text-stone-700 dark:bg-stone-700 dark:text-stone-200'
            }`}
          >
            <Cpu size={13} aria-hidden="true" />
            {hasKey ? 'Gemini connected' : 'Local engine'}
          </span>
        </div>
        <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 pb-24 pt-6 focus:outline-none lg:px-8 lg:pb-12">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

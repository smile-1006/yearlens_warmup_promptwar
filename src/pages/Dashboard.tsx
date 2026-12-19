import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer, LineChart, BarChart, Line, Bar, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine,
} from 'recharts';
import { CheckCircle2, Circle, AlertTriangle } from 'lucide-react';
import { useStore } from '../store/store';
import { Card, Badge, EmptyState, Button } from '../components/ui';
import { monthlyStats, computeDrainScores } from '../lib/stats';
import { monthLabel, monthFullName } from '../lib/dates';
import { RecordDrawer, setRecordRegistry } from '../components/RecordDrawer';
import type { YearRecord } from '../lib/types';

export default function Dashboard() {
  const { records, insights, chat, plan, stories } = useStore();
  const [drawerRecord, setDrawerRecord] = useState<YearRecord | null>(null);
  const [panelMonth, setPanelMonth] = useState<string | null>(null);

  setRecordRegistry(records);

  const stats = useMemo(() => {
    const s = monthlyStats(records);
    computeDrainScores(s);
    return s;
  }, [records]);

  const chartData = stats.map((s) => ({
    month: monthLabel(s.month),
    ym: s.month,
    mood: s.avgMood != null ? round1(s.avgMood) : null,
    energy: s.avgEnergy != null ? round1(s.avgEnergy) : null,
    sleep: s.avgSleep != null ? round1(s.avgSleep) : null,
    hours: s.totalHours != null ? round1(s.totalHours) : null,
    delivery: s.deliverySpend != null ? Math.round(s.deliverySpend) : null,
  }));

  const months = monthsCovered(records);
  const privatePct = records.length > 0 ? Math.round((records.filter((r) => r.private).length / records.length) * 100) : 0;
  const best = stats.filter((s) => s.avgMood != null).sort((a, b) => (b.avgMood ?? 0) - (a.avgMood ?? 0))[0];
  const hardest = stats.filter((s) => s.avgMood != null).sort((a, b) => (a.avgMood ?? 5) - (b.avgMood ?? 5))[0];

  const thin = months.length < 4 || records.length < 20;

  const steps = [
    { label: 'Upload your data', done: records.length > 0, to: '/data' },
    { label: 'Generate insights', done: Boolean(insights), to: '/insights' },
    { label: 'Ask a question', done: chat.length > 0, to: '/ask' },
    { label: 'Build your plan', done: Boolean(plan), to: '/plan' },
    { label: 'Create your story', done: stories.length > 0, to: '/story' },
  ];

  if (records.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <h2 className="font-display text-2xl font-bold">Dashboard</h2>
        <Onboarding steps={steps} />
        <EmptyState
          title="No data yet"
          body="Upload your journals, expense exports, calendars and logs on the Data & Privacy page — or load the sample year to explore."
          action={<Link to="/data"><Button>Go to Data & Privacy</Button></Link>}
        />
      </div>
    );
  }

  const monthRecords = panelMonth ? records.filter((r) => r.date.startsWith(panelMonth)) : [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-2xl font-bold">Dashboard</h2>
        {thin && (
          <p className="flex items-center gap-2 rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-800 dark:bg-amber-900/40 dark:text-amber-200" role="alert">
            <AlertTriangle size={16} aria-hidden="true" /> Evidence is thin — {records.length} records across {months.length} month{months.length === 1 ? '' : 's'}.
          </p>
        )}
      </div>

      <Onboarding steps={steps} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard label="Total records" value={String(records.length)} />
        <StatCard label="Months covered" value={String(months.length)} />
        <StatCard label="Private" value={`${privatePct}%`} />
        <StatCard label="Best month" value={best ? monthFullName(best.month) : '—'} />
        <StatCard label="Hardest month" value={hardest ? monthFullName(hardest.month) : '—'} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Mood & energy by month" subtitle="Monthly averages, 1–5">
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={chartData} onClick={(e) => e && pickMonth(e)}>
              <CartesianGrid strokeDasharray="3 3" stroke="#8884" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis domain={[0, 5]} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Line type="monotone" dataKey="mood" name="Mood" stroke="#1f6e5c" strokeWidth={2} dot={{ r: 3 }} connectNulls />
              <Line type="monotone" dataKey="energy" name="Energy" stroke="#dd9a2b" strokeWidth={2} dot={{ r: 3 }} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Work hours by month" subtitle="project_log + work/meeting categories">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={chartData} onClick={(e) => e && pickMonth(e)}>
              <CartesianGrid strokeDasharray="3 3" stroke="#8884" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="hours" name="Hours" fill="#1f6e5c" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Sleep by month" subtitle="Average hours, reference at 7h">
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={chartData} onClick={(e) => e && pickMonth(e)}>
              <CartesianGrid strokeDasharray="3 3" stroke="#8884" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <ReferenceLine y={7} stroke="#e11d48" strokeDasharray="4 4" label={{ value: '7h', fontSize: 11, fill: '#e11d48' }} />
              <Line type="monotone" dataKey="sleep" name="Sleep (h)" stroke="#2563eb" strokeWidth={2} dot={{ r: 3 }} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Food delivery spend by month" subtitle="INR, category food_delivery">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={chartData} onClick={(e) => e && pickMonth(e)}>
              <CartesianGrid strokeDasharray="3 3" stroke="#8884" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="delivery" name="Delivery ₹" fill="#dd9a2b" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <p className="text-xs text-stone-400 dark:text-stone-500">Tip: click any month on a chart to see its records.</p>

      {panelMonth && (
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-lg font-semibold">{monthFullName(panelMonth)} — {monthRecords.length} records</h3>
            <Button variant="ghost" onClick={() => setPanelMonth(null)}>Close</Button>
          </div>
          <ul className="max-h-80 divide-y divide-stone-100 overflow-y-auto dark:divide-stone-700/60">
            {monthRecords.map((r) => (
              <li key={r.id} className="flex items-start gap-3 py-2 text-sm">
                <span className="font-mono text-xs text-primary-700 dark:text-primary-400">{r.id}</span>
                <span className="flex-1">{r.private && <Badge tone="amber">private</Badge>} {r.description || <em className="text-stone-400">(no text)</em>}</span>
                <span className="whitespace-nowrap text-xs text-stone-400">{r.date.slice(5)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <RecordDrawer record={drawerRecord} onClose={() => setDrawerRecord(null)} />
    </div>
  );

  function pickMonth(e: { activeLabel?: unknown }) {
    const label = e.activeLabel as string | undefined;
    const found = chartData.find((d) => d.month === label);
    if (found) setPanelMonth(found.ym);
  }
}

function monthsCovered(records: YearRecord[]): string[] {
  return [...new Set(records.map((r) => r.date.slice(0, 7)))].sort();
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function Onboarding({ steps }: { steps: { label: string; done: boolean; to: string }[] }) {
  if (steps.every((s) => s.done)) return null;
  return (
    <Card>
      <h3 className="mb-3 font-display text-lg font-semibold">Get started</h3>
      <ol className="grid gap-2 sm:grid-cols-5">
        {steps.map((s, i) => (
          <li key={s.label}>
            <Link to={s.to} className="flex items-center gap-2 rounded-xl border border-stone-200 p-3 text-sm transition-colors hover:border-primary-400 hover:bg-primary-50/50 dark:border-stone-600 dark:hover:bg-primary-900/20">
              {s.done
                ? <CheckCircle2 size={16} className="shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                : <Circle size={16} className="shrink-0 text-stone-300 dark:text-stone-600" aria-hidden="true" />}
              <span>
                <span className="block text-xs text-stone-400">Step {i + 1}</span>
                {s.label}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-4 dark:border-stone-700 dark:bg-stone-800">
      <p className="text-xs font-medium uppercase tracking-wide text-stone-400 dark:text-stone-500">{label}</p>
      <p className="mt-1 truncate font-display text-lg font-semibold">{value}</p>
    </div>
  );
}

function ChartCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <Card>
      <h3 className="font-display font-semibold">{title}</h3>
      <p className="mb-2 text-xs text-stone-400 dark:text-stone-500">{subtitle}</p>
      {children}
    </Card>
  );
}

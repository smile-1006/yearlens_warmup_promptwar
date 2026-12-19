import { useMemo, useState, lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle, AlertTriangle, Lock, ShieldCheck, FileSpreadsheet } from 'lucide-react';
import { useStore } from '../store/store';
import { Card, Badge, EmptyState, Button, Spinner } from '../components/ui';
import {
  monthlyStats,
  computeDrainScores,
  monthsCovered,
  correlation,
  isMeeting,
  computeFinanceSummary,
  groupLinkedEvents,
} from '../lib/stats';
import { localInsights } from '../lib/localEngine';
import { monthLabel, monthFullName } from '../lib/dates';
import { RecordDrawer } from '../components/RecordDrawer';
import {
  CsvWorkingFlow,
  FinanceKpiGrid,
  ClickableCsvInsights,
  LinkedEventsPanel,
  CsvQaPanel,
  MappingDashboardView,
  DictionaryDashboardView,
} from '../components/CsvDashboardExtras';
import type { YearRecord } from '../lib/types';

const DashboardCharts = lazy(() => import('../components/DashboardCharts'));

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export default function Dashboard() {
  const {
    visibleRecords,
    records,
    privateCount,
    privacyMode,
    insights,
    corrections,
    chat,
    plan,
    stories,
    seeding,
    activeDataset,
    categoryMappingRules,
    dataDictionary,
  } = useStore();
  const [drawerRecord, setDrawerRecord] = useState<YearRecord | null>(null);
  const [panelMonth, setPanelMonth] = useState<string | null>(null);

  const fin = useMemo(() => computeFinanceSummary(visibleRecords), [visibleRecords]);
  const linkedEvents = useMemo(() => groupLinkedEvents(visibleRecords), [visibleRecords]);
  const activeInsights = useMemo(() => {
    if (insights && insights.insights.length > 0) return insights.insights;
    if (visibleRecords.length > 0) return localInsights({ records: visibleRecords, corrections }).insights;
    return [];
  }, [insights, visibleRecords, corrections]);

  const stats = useMemo(() => {
    const s = monthlyStats(visibleRecords);
    computeDrainScores(s);
    return s;
  }, [visibleRecords]);

  const chartData = useMemo(
    () =>
      stats.map((s) => ({
        month: monthLabel(s.month),
        ym: s.month,
        meetings: s.meetings,
        mood: s.avgMood != null ? round1(s.avgMood) : null,
        energy: s.avgEnergy != null ? round1(s.avgEnergy) : null,
        sleep: s.avgSleep != null ? round1(s.avgSleep) : null,
        hours: s.totalHours != null ? round1(s.totalHours) : null,
        delivery: s.deliverySpend != null ? Math.round(s.deliverySpend) : 0,
      })),
    [stats]
  );

  const kpis = useMemo(() => {
    let moodSum = 0;
    let moodCount = 0;
    let sleepSum = 0;
    let sleepCount = 0;
    let totalMeetings = 0;
    let deliverySpend = 0;
    for (const r of visibleRecords) {
      if (r.mood != null) {
        moodSum += r.mood;
        moodCount += 1;
      }
      if (r.sleep_hours != null) {
        sleepSum += r.sleep_hours;
        sleepCount += 1;
      }
      if (isMeeting(r)) totalMeetings += 1;
      if (r.category.toLowerCase() === 'food_delivery' && r.spend_inr != null) {
        deliverySpend += r.spend_inr;
      }
    }
    const rMeetingsMood = correlation(
      stats.map((s) => s.meetings),
      stats.map((s) => s.avgMood)
    );
    const months = monthsCovered(visibleRecords);
    const moodSorted = stats.filter((s) => s.avgMood != null).sort((a, b) => (b.avgMood ?? 0) - (a.avgMood ?? 0));
    return {
      avgMood: moodCount > 0 ? moodSum / moodCount : undefined,
      avgSleep: sleepCount > 0 ? sleepSum / sleepCount : undefined,
      totalMeetings,
      deliverySpend: Math.round(deliverySpend),
      rMeetingsMood,
      monthsCount: months.length,
      best: moodSorted[0],
      hardest: moodSorted[moodSorted.length - 1],
    };
  }, [visibleRecords, stats]);

  const monthRecords = useMemo(
    () => (panelMonth ? visibleRecords.filter((r) => r.date.startsWith(panelMonth)) : []),
    [panelMonth, visibleRecords]
  );

  const thin = kpis.monthsCount < 4 || visibleRecords.length < 20;
  const isShareable = privacyMode === 'shareable';

  const steps = [
    { label: 'Load your data', done: records.length > 0, to: '/data' },
    { label: 'Review insights', done: Boolean(insights), to: '/insights' },
    { label: 'Explore patterns', done: records.length > 0, to: '/patterns' },
    { label: 'Plan & story', done: Boolean(plan) || stories.length > 0, to: '/plan-story' },
    { label: 'Ask & challenge', done: chat.length > 0, to: '/ask' },
  ];

  const pickMonth = (e: { activeLabel?: unknown } | null) => {
    const label = e?.activeLabel as string | undefined;
    if (!label) return;
    const found = chartData.find((d) => d.month === label);
    if (found) setPanelMonth(found.ym);
  };

  if (seeding && records.length === 0 && !activeDataset) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="font-display text-2xl font-bold">Overview</h1>
        <Spinner label="Loading your 2026 sample year" />
      </div>
    );
  }

  if (activeDataset?.kind === 'mapping') {
    return (
      <div className="flex flex-col gap-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <FileSpreadsheet size={20} className="text-primary-600 dark:text-primary-400" aria-hidden="true" />
            <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-50">
              {activeDataset.filename}
            </h1>
            <Badge tone="blue">{activeDataset.title}</Badge>
          </div>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">{activeDataset.description}</p>
        </div>
        <CsvWorkingFlow dataset={activeDataset} mappingCount={categoryMappingRules.length} />
        <MappingDashboardView rules={categoryMappingRules} dataset={activeDataset} />
        <CsvQaPanel
          dataset={activeDataset}
          records={[]}
          corrections={corrections}
          mappingRules={categoryMappingRules}
          dictionaryEntries={dataDictionary}
          onOpenEvidence={setDrawerRecord}
        />
      </div>
    );
  }

  if (activeDataset?.kind === 'dictionary') {
    return (
      <div className="flex flex-col gap-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <FileSpreadsheet size={20} className="text-primary-600 dark:text-primary-400" aria-hidden="true" />
            <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-50">
              {activeDataset.filename}
            </h1>
            <Badge tone="blue">{activeDataset.title}</Badge>
          </div>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">{activeDataset.description}</p>
        </div>
        <CsvWorkingFlow dataset={activeDataset} mappingCount={categoryMappingRules.length} />
        <DictionaryDashboardView entries={dataDictionary} dataset={activeDataset} />
        <CsvQaPanel
          dataset={activeDataset}
          records={[]}
          corrections={corrections}
          mappingRules={categoryMappingRules}
          dictionaryEntries={dataDictionary}
          onOpenEvidence={setDrawerRecord}
        />
      </div>
    );
  }

  if (records.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="font-display text-2xl font-bold">Overview</h1>
        <Onboarding steps={steps} />
        <EmptyState
          title="No data yet"
          body="Upload your journals, expense exports, calendars and logs on the Data Ledger page — or load the 318-row sample year to explore."
          action={
            <Link to="/data">
              <Button>Go to Data Ledger</Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <FileSpreadsheet size={20} className="text-primary-600 dark:text-primary-400" aria-hidden="true" />
            <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-50">
              {activeDataset ? activeDataset.filename : 'Overview'}
            </h1>
            {activeDataset && <Badge tone="blue">{activeDataset.title}</Badge>}
          </div>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">
            {visibleRecords.length} rows across {kpis.monthsCount} month{kpis.monthsCount === 1 ? '' : 's'}
            {isShareable && privateCount > 0 ? ` (${privateCount} private hidden)` : ''}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {thin && (
            <p className="flex items-center gap-2 rounded-xl bg-amber-100 px-3 py-1.5 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-200" role="alert">
              <AlertTriangle size={14} aria-hidden="true" />
              Evidence is thin — {visibleRecords.length} rows across {kpis.monthsCount} month{kpis.monthsCount === 1 ? '' : 's'}.
            </p>
          )}
          <Badge tone={isShareable ? 'green' : 'amber'}>
            {isShareable ? <ShieldCheck size={12} aria-hidden="true" /> : <Lock size={12} aria-hidden="true" />}
            {isShareable ? 'Shareable' : 'Private view'}
          </Badge>
        </div>
      </div>

      {activeDataset && (
        <CsvWorkingFlow dataset={activeDataset} mappingCount={categoryMappingRules.length} />
      )}

      {fin.hasFinanceSchema && <FinanceKpiGrid fin={fin} />}

      {activeDataset && (
        <ClickableCsvInsights
          filename={activeDataset.filename}
          insights={activeInsights}
          onOpenEvidence={setDrawerRecord}
        />
      )}

      {/* KPI cards */}
      <section aria-label="Key metrics" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard
          label="Rows visible"
          value={String(visibleRecords.length)}
          hint={isShareable ? `${privateCount} hidden` : `${privateCount} private`}
        />
        <StatCard
          label="Avg mood"
          value={kpis.avgMood != null ? `${kpis.avgMood.toFixed(1)}/5` : '—'}
          hint={kpis.best ? `Best: ${monthFullName(kpis.best.month).slice(0, 3)}` : undefined}
        />
        <StatCard
          label="Avg sleep"
          value={kpis.avgSleep != null ? `${kpis.avgSleep.toFixed(1)}h` : '—'}
          hint="Target: 7.0h"
        />
        <StatCard
          label="Meetings"
          value={String(kpis.totalMeetings)}
          hint={kpis.rMeetingsMood != null ? `r = ${kpis.rMeetingsMood.toFixed(2)} vs mood` : undefined}
        />
        <StatCard
          label="Delivery spend"
          value={`₹${kpis.deliverySpend.toLocaleString('en-IN')}`}
          hint="food_delivery"
        />
        <StatCard
          label="Hardest month"
          value={kpis.hardest ? monthFullName(kpis.hardest.month) : '—'}
          hint={kpis.hardest?.avgMood != null ? `${kpis.hardest.avgMood.toFixed(1)}/5 mood` : undefined}
        />
      </section>

      <Suspense fallback={<Spinner label="Loading charts" />}>
        <DashboardCharts
          chartData={chartData}
          rMeetingsMood={kpis.rMeetingsMood}
          onPickMonth={pickMonth}
        />
      </Suspense>

      {linkedEvents.length > 0 && (
        <LinkedEventsPanel groups={linkedEvents} onOpenEvidence={setDrawerRecord} />
      )}

      {activeDataset && (
        <CsvQaPanel
          dataset={activeDataset}
          records={visibleRecords}
          corrections={corrections}
          mappingRules={categoryMappingRules}
          dictionaryEntries={dataDictionary}
          onOpenEvidence={setDrawerRecord}
        />
      )}

      {panelMonth && (
        <Card>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-semibold">
              {monthFullName(panelMonth)} — {monthRecords.length} row{monthRecords.length === 1 ? '' : 's'}
            </h3>
            <Button variant="ghost" onClick={() => setPanelMonth(null)}>Close</Button>
          </div>
          <ul className="max-h-80 divide-y divide-stone-100 overflow-y-auto dark:divide-stone-700/60">
            {monthRecords.map((r) => (
              <li key={r.id} className="flex items-start gap-3 py-2 text-sm">
                <button
                  type="button"
                  onClick={() => setDrawerRecord(r)}
                  className="shrink-0 font-mono text-xs font-medium text-primary-700 hover:underline dark:text-primary-300"
                >
                  {r.csvRow != null ? `Row ${r.csvRow}` : r.id}
                </button>
                <span className="flex-1 text-stone-700 dark:text-stone-200">
                  {r.private && <Badge tone="amber" className="mr-1.5">private</Badge>}
                  {r.description || <em className="text-stone-500">(no text)</em>}
                </span>
                <span className="whitespace-nowrap text-xs text-stone-500 dark:text-stone-400">{r.date.slice(5)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {!steps.every((s) => s.done) && <Onboarding steps={steps} />}

      <RecordDrawer record={drawerRecord} onClose={() => setDrawerRecord(null)} />
    </div>
  );
}

function Onboarding({ steps }: { steps: { label: string; done: boolean; to: string }[] }) {
  return (
    <Card>
      <h2 className="mb-3 font-display text-base font-semibold">Explore yearlin</h2>
      <ol className="grid gap-2 sm:grid-cols-5">
        {steps.map((s, i) => (
          <li key={s.label}>
            <Link
              to={s.to}
              className="flex items-center gap-2 rounded-xl border border-stone-200 p-3 text-sm transition-colors hover:border-primary-400 hover:bg-primary-50/50 dark:border-stone-600 dark:hover:bg-primary-900/20"
            >
              {s.done ? (
                <CheckCircle2 size={16} className="shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <Circle size={16} className="shrink-0 text-stone-400 dark:text-stone-500" aria-hidden="true" />
              )}
              <span>
                <span className="block text-xs text-stone-500 dark:text-stone-400">Step {i + 1}</span>
                <span className="font-medium text-stone-800 dark:text-stone-100">{s.label}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm dark:border-stone-700 dark:bg-stone-800">
      <p className="text-[11px] font-medium uppercase tracking-wide text-stone-500 dark:text-stone-400">{label}</p>
      <p className="mt-1 truncate font-display text-xl font-bold text-stone-900 dark:text-stone-50">{value}</p>
      {hint && <p className="mt-0.5 truncate text-xs text-stone-500 dark:text-stone-400">{hint}</p>}
    </div>
  );
}

import { useMemo } from 'react';
import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  ZAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
  Legend,
  Cell,
} from 'recharts';
import { ShieldCheck, Lock, FileSpreadsheet } from 'lucide-react';
import { useStore } from '../store/store';
import { Card, Badge, EmptyState } from '../components/ui';
import { MappingDashboardView, DictionaryDashboardView } from '../components/CsvDashboardExtras';
import {
  monthlyStats,
  categorySpend,
  projectHours,
  sleepMoodPoints,
  correlation,
} from '../lib/stats';
import { monthLabel } from '../lib/dates';
import { useRecordDrawer } from '../components/RecordDrawer';

export default function PatternsPage() {
  const {
    visibleRecords,
    privacyMode,
    privateCount,
    recordById,
    activeDataset,
    categoryMappingRules,
    dataDictionary,
  } = useStore();
  const drawer = useRecordDrawer();
  const isShareable = privacyMode === 'shareable';

  const stats = useMemo(() => monthlyStats(visibleRecords), [visibleRecords]);
  const scatterData = useMemo(() => sleepMoodPoints(visibleRecords), [visibleRecords]);
  const spendCats = useMemo(() => categorySpend(visibleRecords), [visibleRecords]);
  const projHours = useMemo(() => projectHours(visibleRecords), [visibleRecords]);

  const rSleepMood = useMemo(
    () =>
      correlation(
        scatterData.map((p) => p.sleep),
        scatterData.map((p) => p.mood)
      ),
    [scatterData]
  );

  const monthSeries = useMemo(
    () =>
      stats.map((s) => ({
        month: monthLabel(s.month),
        ym: s.month,
        delivery: Math.round(s.deliverySpend ?? 0),
        sleep: s.avgSleep != null ? Math.round(s.avgSleep * 10) / 10 : null,
        energy: s.avgEnergy != null ? Math.round(s.avgEnergy * 10) / 10 : null,
      })),
    [stats]
  );

  const avgDelivery = useMemo(() => {
    const vals = monthSeries.map((m) => m.delivery);
    if (vals.length === 0) return 0;
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  }, [monthSeries]);

  const peakDelivery = useMemo(
    () => monthSeries.reduce((best, cur) => (cur.delivery > best.delivery ? cur : best), { month: '—', ym: '', delivery: 0, sleep: null, energy: null }),
    [monthSeries]
  );

  const totalSpend = useMemo(() => spendCats.reduce((a, c) => a + c.spend, 0), [spendCats]);
  const totalProjHours = useMemo(() => projHours.reduce((a, p) => a + p.hours, 0), [projHours]);

  if (activeDataset?.kind === 'mapping') {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-50">Patterns</h1>
          <Badge tone="blue">
            <FileSpreadsheet size={12} aria-hidden="true" />
            {activeDataset.filename}
          </Badge>
        </div>
        <MappingDashboardView rules={categoryMappingRules} dataset={activeDataset} />
      </div>
    );
  }

  if (activeDataset?.kind === 'dictionary') {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-50">Patterns</h1>
          <Badge tone="blue">
            <FileSpreadsheet size={12} aria-hidden="true" />
            {activeDataset.filename}
          </Badge>
        </div>
        <DictionaryDashboardView entries={dataDictionary} dataset={activeDataset} />
      </div>
    );
  }

  if (visibleRecords.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="font-display text-2xl font-bold">Patterns</h1>
        <EmptyState title="No data to plot" body="Add records on the Data Ledger page to explore your yearly patterns." />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-50">Patterns</h1>
            {activeDataset && (
              <Badge tone="blue">
                <FileSpreadsheet size={12} aria-hidden="true" />
                {activeDataset.filename}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">
            Visual correlations across sleep, mood, energy, food-delivery spend, categories, and project hours.
          </p>
        </div>
        <Badge tone={isShareable ? 'green' : 'amber'}>
          {isShareable ? <ShieldCheck size={12} aria-hidden="true" /> : <Lock size={12} aria-hidden="true" />}
          {isShareable ? `Shareable (${privateCount} hidden)` : `Private view (${visibleRecords.length} rows)`}
        </Badge>
      </div>

      {/* 1. Sleep vs Mood Scatter */}
      <section aria-labelledby="sleep-mood-heading">
        <Card>
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 id="sleep-mood-heading" className="font-display text-lg font-semibold text-stone-900 dark:text-stone-50">
                Sleep vs mood scatter
              </h2>
              <p className="text-xs text-stone-600 dark:text-stone-400">
                {scatterData.length} paired entries with both sleep hours and mood score. Click any point to inspect its CSV row.
              </p>
            </div>
            {rSleepMood != null && (
              <Badge tone={rSleepMood > 0.5 ? 'green' : 'blue'}>r = {rSleepMood.toFixed(2)}</Badge>
            )}
          </div>
          <div role="img" aria-label={`Scatter plot of sleep hours versus mood score across ${scatterData.length} entries.`}>
            <ResponsiveContainer width="100%" height={280}>
              <ScatterChart margin={{ top: 10, right: 16, bottom: 10, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#8884" />
                <XAxis
                  type="number"
                  dataKey="sleep"
                  name="Sleep"
                  unit="h"
                  domain={[3.5, 9]}
                  tick={{ fontSize: 11 }}
                />
                <YAxis
                  type="number"
                  dataKey="mood"
                  name="Mood"
                  domain={[0.5, 5.5]}
                  ticks={[1, 2, 3, 4, 5]}
                  tick={{ fontSize: 11 }}
                />
                <ZAxis range={[60, 60]} />
                <ReferenceLine x={7} stroke="#1f6e5c" strokeDasharray="4 4" label={{ value: '7h', fontSize: 11, fill: '#1f6e5c' }} />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const p = payload[0].payload as (typeof scatterData)[number];
                    return (
                      <div className="rounded-xl border border-stone-200 bg-white p-2.5 text-xs shadow-lg dark:border-stone-700 dark:bg-stone-800">
                        <p className="font-mono font-semibold text-primary-700 dark:text-primary-300">
                          Row {p.csvRow ?? p.id.slice(1)} · {p.date}
                        </p>
                        <p className="mt-0.5 text-stone-700 dark:text-stone-200">
                          Sleep: <strong>{p.sleep}h</strong> · Mood: <strong>{p.mood}/5</strong>
                        </p>
                        <p className="mt-0.5 max-w-[220px] truncate text-stone-500 dark:text-stone-400">
                          {p.description}
                        </p>
                      </div>
                    );
                  }}
                />
                <Scatter
                  name="Sleep vs mood"
                  data={scatterData}
                  onClick={(point) => {
                    const id = point?.payload?.id as string | undefined;
                    if (id) {
                      const rec = recordById.get(id);
                      if (rec) drawer.open(rec);
                    }
                  }}
                >
                  {scatterData.map((entry) => (
                    <Cell
                      key={entry.id}
                      fill={entry.private ? '#d97706' : entry.mood >= 4 ? '#1f6e5c' : entry.mood <= 2 ? '#e11d48' : '#2563eb'}
                      fillOpacity={0.8}
                      style={{ cursor: 'pointer' }}
                    />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap gap-3 text-xs text-stone-600 dark:text-stone-400">
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-primary-600" /> Mood 4–5</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-blue-600" /> Mood 3</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-rose-600" /> Mood 1–2</span>
            {!isShareable && <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-amber-600" /> Private row</span>}
          </div>
        </Card>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* 2. Food-delivery spend by month */}
        <section aria-labelledby="delivery-spend-heading">
          <Card className="h-full">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 id="delivery-spend-heading" className="font-display text-lg font-semibold text-stone-900 dark:text-stone-50">
                  Food-delivery spend by month
                </h2>
                <p className="text-xs text-stone-600 dark:text-stone-400">
                  INR spend in <code>food_delivery</code> · Avg ₹{avgDelivery.toLocaleString('en-IN')}/mo
                </p>
              </div>
              {peakDelivery.delivery > 0 && (
                <Badge tone="amber">Peak: {peakDelivery.month.split(' ')[0]} ₹{peakDelivery.delivery.toLocaleString('en-IN')}</Badge>
              )}
            </div>
            <div role="img" aria-label={`Bar chart of monthly food-delivery spend. Peak was ${peakDelivery.month} at ${peakDelivery.delivery} INR.`}>
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={monthSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#8884" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val: number) => [`₹${val.toLocaleString('en-IN')}`, 'Delivery']} />
                  <ReferenceLine y={avgDelivery} stroke="#64748b" strokeDasharray="4 4" label={{ value: 'Avg', fontSize: 10, fill: '#64748b' }} />
                  <Bar dataKey="delivery" name="Delivery ₹" radius={[4, 4, 0, 0]}>
                    {monthSeries.map((m) => (
                      <Cell key={m.ym} fill={m.delivery > avgDelivery * 1.4 ? '#d97706' : '#ecc07f'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </section>

        {/* 3. Sleep and energy through the year */}
        <section aria-labelledby="sleep-energy-heading">
          <Card className="h-full">
            <div className="mb-3">
              <h2 id="sleep-energy-heading" className="font-display text-lg font-semibold text-stone-900 dark:text-stone-50">
                Sleep and energy through the year
              </h2>
              <p className="text-xs text-stone-600 dark:text-stone-400">
                Monthly average sleep hours (left axis) vs average energy 1–5 (right axis).
              </p>
            </div>
            <div role="img" aria-label="Dual-line chart tracking average sleep hours and energy score across each month of the year.">
              <ResponsiveContainer width="100%" height={250}>
                <LineChart data={monthSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#8884" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="sleep" domain={[3.5, 8.5]} tick={{ fontSize: 11 }} label={{ value: 'Sleep (h)', angle: -90, position: 'insideLeft', style: { fontSize: 11, fill: '#2563eb' } }} />
                  <YAxis yAxisId="energy" orientation="right" domain={[0, 5]} tick={{ fontSize: 11 }} label={{ value: 'Energy', angle: 90, position: 'insideRight', style: { fontSize: 11, fill: '#1f6e5c' } }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <ReferenceLine yAxisId="sleep" y={7} stroke="#e11d48" strokeDasharray="4 4" label={{ value: '7h', fontSize: 10, fill: '#e11d48' }} />
                  <Line yAxisId="sleep" type="monotone" dataKey="sleep" name="Sleep (h)" stroke="#2563eb" strokeWidth={2.2} dot={{ r: 3 }} connectNulls />
                  <Line yAxisId="energy" type="monotone" dataKey="energy" name="Energy (1–5)" stroke="#1f6e5c" strokeWidth={2.2} dot={{ r: 3 }} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </section>
      </div>

      {/* 4. Spend by category with project hours */}
      <section aria-labelledby="spend-projects-heading">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="spend-projects-heading" className="font-display text-lg font-semibold text-stone-900 dark:text-stone-50">
            Spend by category &amp; project hours
          </h2>
          <p className="text-xs text-stone-600 dark:text-stone-400">
            Total spend: <strong>₹{totalSpend.toLocaleString('en-IN')}</strong> · Logged project hours: <strong>{totalProjHours.toFixed(1)}h</strong>
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <h3 className="font-display font-semibold text-stone-900 dark:text-stone-50">Spend by category</h3>
            <p className="mb-2 text-xs text-stone-600 dark:text-stone-400">Total INR per expense category</p>
            {spendCats.length === 0 ? (
              <p className="py-8 text-center text-sm text-stone-500">No spend entries recorded.</p>
            ) : (
              <div role="img" aria-label={`Horizontal bar chart of spend across ${spendCats.length} categories.`}>
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={spendCats} layout="vertical" margin={{ left: 16, right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#8884" />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="category" width={100} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val: number) => [`₹${val.toLocaleString('en-IN')}`, 'Spend']} />
                    <Bar dataKey="spend" name="Spend (₹)" fill="#dd9a2b" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <Card>
            <h3 className="font-display font-semibold text-stone-900 dark:text-stone-50">Project hours</h3>
            <p className="mb-2 text-xs text-stone-600 dark:text-stone-400">Hours logged per project with average mood</p>
            {projHours.length === 0 ? (
              <p className="py-8 text-center text-sm text-stone-500">No project hours recorded.</p>
            ) : (
              <div className="flex flex-col gap-4">
                <div role="img" aria-label={`Bar chart of hours logged across ${projHours.length} projects.`}>
                  <ResponsiveContainer width="100%" height={180}>
                    <BarChart data={projHours}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#8884" />
                      <XAxis dataKey="project" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val: number) => [`${val}h`, 'Hours']} />
                      <Bar dataKey="hours" name="Project hours" fill="#1f6e5c" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {projHours.map((p) => (
                    <div key={p.project} className="rounded-xl bg-stone-50 px-3 py-2 text-xs dark:bg-stone-900/60">
                      <p className="font-semibold text-stone-800 dark:text-stone-100">{p.project}</p>
                      <p className="text-stone-600 dark:text-stone-300">
                        {p.hours}h · {p.entries} entries{p.avgMood != null ? ` · mood ${p.avgMood}/5` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>
        </div>
      </section>

      {drawer.drawer}
    </div>
  );
}

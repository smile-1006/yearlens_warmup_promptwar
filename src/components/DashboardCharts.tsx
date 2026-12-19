import {
  ResponsiveContainer,
  ComposedChart,
  LineChart,
  BarChart,
  Line,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
  Legend,
} from 'recharts';
import { Card, Badge } from './ui';

export interface DashboardChartPoint {
  month: string;
  ym: string;
  meetings: number;
  mood: number | null;
  energy: number | null;
  sleep: number | null;
  hours: number | null;
  delivery: number;
}

export default function DashboardCharts({
  chartData,
  rMeetingsMood,
  onPickMonth,
}: {
  chartData: DashboardChartPoint[];
  rMeetingsMood?: number;
  onPickMonth: (e: { activeLabel?: unknown } | null) => void;
}) {
  return (
    <>
      <section aria-labelledby="meetings-mood-heading">
        <Card>
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 id="meetings-mood-heading" className="font-display text-lg font-semibold text-stone-900 dark:text-stone-50">
                Meetings vs mood by month
              </h2>
              <p className="text-xs text-stone-600 dark:text-stone-400">
                Monthly calendar/meeting count (bars, left axis) alongside average mood 1–5 (line, right axis). Click any month to inspect rows.
              </p>
            </div>
            {rMeetingsMood != null && (
              <Badge tone={rMeetingsMood < -0.5 ? 'amber' : 'blue'}>
                r = {rMeetingsMood.toFixed(2)}
              </Badge>
            )}
          </div>
          <div role="img" aria-label={`Composed chart comparing monthly meetings against average mood across ${chartData.length} months.`}>
            <ResponsiveContainer width="100%" height={290}>
              <ComposedChart data={chartData} onClick={onPickMonth}>
                <CartesianGrid strokeDasharray="3 3" stroke="#8884" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" allowDecimals={false} tick={{ fontSize: 11 }} label={{ value: 'Meetings', angle: -90, position: 'insideLeft', style: { fontSize: 11, fill: '#64748b' } }} />
                <YAxis yAxisId="right" orientation="right" domain={[0, 5]} tick={{ fontSize: 11 }} label={{ value: 'Mood (1–5)', angle: 90, position: 'insideRight', style: { fontSize: 11, fill: '#64748b' } }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="left" dataKey="meetings" name="Meetings" fill="#dd9a2b" radius={[4, 4, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="mood" name="Avg mood" stroke="#1f6e5c" strokeWidth={2.5} dot={{ r: 4 }} connectNulls />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <table className="sr-only">
            <caption>Monthly meetings, mood, sleep, work hours, and delivery spend</caption>
            <thead>
              <tr>
                <th>Month</th><th>Meetings</th><th>Mood</th><th>Energy</th><th>Sleep</th><th>Hours</th><th>Delivery</th>
              </tr>
            </thead>
            <tbody>
              {chartData.map((d) => (
                <tr key={d.ym}>
                  <td>{d.month}</td><td>{d.meetings}</td><td>{d.mood ?? ''}</td><td>{d.energy ?? ''}</td>
                  <td>{d.sleep ?? ''}</td><td>{d.hours ?? ''}</td><td>{d.delivery}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <details className="mt-3 text-xs text-stone-600 dark:text-stone-300">
            <summary className="cursor-pointer font-medium hover:text-primary-700 dark:hover:text-primary-300">
              View accessible data table
            </summary>
            <div className="mt-2 overflow-x-auto rounded-lg border border-stone-200 dark:border-stone-700">
              <table className="w-full text-left">
                <thead className="bg-stone-50 dark:bg-stone-900/50">
                  <tr>
                    <th scope="col" className="px-3 py-1.5">Month</th>
                    <th scope="col" className="px-3 py-1.5">Meetings</th>
                    <th scope="col" className="px-3 py-1.5">Avg mood</th>
                    <th scope="col" className="px-3 py-1.5">Avg sleep (h)</th>
                    <th scope="col" className="px-3 py-1.5">Delivery (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-700/60">
                  {chartData.map((d) => (
                    <tr key={d.ym}>
                      <td className="px-3 py-1.5 font-medium">{d.month}</td>
                      <td className="px-3 py-1.5">{d.meetings}</td>
                      <td className="px-3 py-1.5">{d.mood ?? '—'}</td>
                      <td className="px-3 py-1.5">{d.sleep ?? '—'}</td>
                      <td className="px-3 py-1.5">₹{d.delivery.toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </Card>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartBox
          title="Mood & energy by month"
          subtitle="Monthly averages, 1–5"
          ariaLabel={`Line chart of monthly mood and energy averages across ${chartData.length} months.`}
        >
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={chartData} onClick={onPickMonth}>
              <CartesianGrid strokeDasharray="3 3" stroke="#8884" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis domain={[0, 5]} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey="mood" name="Mood" stroke="#1f6e5c" strokeWidth={2} dot={{ r: 3 }} connectNulls />
              <Line type="monotone" dataKey="energy" name="Energy" stroke="#dd9a2b" strokeWidth={2} dot={{ r: 3 }} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </ChartBox>

        <ChartBox
          title="Work hours by month"
          subtitle="project_log + work/meeting categories"
          ariaLabel={`Bar chart of monthly work hours across ${chartData.length} months.`}
        >
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={chartData} onClick={onPickMonth}>
              <CartesianGrid strokeDasharray="3 3" stroke="#8884" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="hours" name="Hours" fill="#1f6e5c" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartBox>

        <ChartBox
          title="Sleep by month"
          subtitle="Average hours, 7h reference line"
          ariaLabel={`Line chart of monthly average sleep hours across ${chartData.length} months.`}
        >
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={chartData} onClick={onPickMonth}>
              <CartesianGrid strokeDasharray="3 3" stroke="#8884" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <ReferenceLine y={7} stroke="#e11d48" strokeDasharray="4 4" label={{ value: '7h', fontSize: 11, fill: '#e11d48' }} />
              <Line type="monotone" dataKey="sleep" name="Sleep (h)" stroke="#2563eb" strokeWidth={2} dot={{ r: 3 }} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </ChartBox>

        <ChartBox
          title="Food delivery spend by month"
          subtitle="INR, category food_delivery"
          ariaLabel={`Bar chart of monthly food delivery spend in INR across ${chartData.length} months.`}
        >
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={chartData} onClick={onPickMonth}>
              <CartesianGrid strokeDasharray="3 3" stroke="#8884" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="delivery" name="Delivery ₹" fill="#dd9a2b" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartBox>
      </div>
    </>
  );
}

function ChartBox({
  title,
  subtitle,
  ariaLabel,
  children,
}: {
  title: string;
  subtitle: string;
  ariaLabel: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <div className="mb-3">
        <h3 className="font-display text-base font-semibold text-stone-900 dark:text-stone-50">{title}</h3>
        <p className="text-xs text-stone-600 dark:text-stone-400">{subtitle}</p>
      </div>
      <div role="img" aria-label={ariaLabel}>
        {children}
      </div>
    </Card>
  );
}

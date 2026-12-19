import { useState, useMemo } from 'react';
import {
  ArrowRight,
  Sparkles,
  Send,
  Link2,
  Search,
  CheckCircle2,
  Lightbulb,
  AlertTriangle,
} from 'lucide-react';
import { Card, Badge, Button } from './ui';
import { EvidenceChip } from './RecordDrawer';
import { localAnswer } from '../lib/localEngine';
import { matchNarration } from '../lib/csv';
import type {
  CsvDataset,
  Insight,
  YearRecord,
  CategoryMappingRule,
  DataDictionaryEntry,
  Correction,
} from '../lib/types';
import type { FinanceSummary, LinkedEventGroup } from '../lib/stats';

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

export function CsvWorkingFlow({
  dataset,
  mappingCount,
}: {
  dataset: CsvDataset;
  mappingCount: number;
}) {
  const steps =
    dataset.kind === 'mapping'
      ? [
          { title: '1. Load Rules', detail: `${dataset.mappingRules?.length ?? 0} regex rows` },
          { title: '2. Match Narration', detail: 'Case-insensitive regex' },
          { title: '3. Normalize', detail: 'merchant & category' },
          { title: '4. Classify', detail: 'need / want / saving' },
          { title: '5. Mapping Q&A', detail: 'Test & inspect' },
        ]
      : dataset.kind === 'dictionary'
      ? [
          { title: '1. Load Schema', detail: `${dataset.dictionaryEntries?.length ?? 0} columns` },
          { title: '2. Direction Rules', detail: 'expense − refund' },
          { title: '3. Dedupe Key', detail: 'row_id unique' },
          { title: '4. Join Key', detail: 'link_id (EVT-*)' },
          { title: '5. Schema Q&A', detail: 'Query definitions' },
        ]
      : [
          {
            title: '1. Load & Dedupe',
            detail: `${dataset.records.length} rows (${dataset.skipped} dupes skipped)`,
          },
          {
            title: '2. Map Narration',
            detail: `${mappingCount} regex rules`,
          },
          {
            title: '3. Metrics Engine',
            detail: 'Finance + Life KPIs',
          },
          {
            title: '4. Clickable Insights',
            detail: 'Click to inspect',
          },
          {
            title: '5. CSV Q&A',
            detail: 'Ask with evidence',
          },
        ];

  return (
    <Card className="bg-stone-50/70 dark:bg-stone-800/70">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
          Working Flow — {dataset.filename}
        </span>
        <Badge tone="blue">{dataset.kind}</Badge>
      </div>
      <div className="grid gap-2 sm:grid-cols-5">
        {steps.map((s, i) => (
          <div
            key={s.title}
            className="relative flex items-start gap-2 rounded-xl border border-stone-200 bg-white p-2.5 dark:border-stone-700 dark:bg-stone-900/60"
          >
            <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">{s.title}</p>
              <p className="truncate text-[11px] text-stone-500 dark:text-stone-400">{s.detail}</p>
            </div>
            {i < steps.length - 1 && (
              <ArrowRight
                size={13}
                className="hidden shrink-0 self-center text-stone-400 sm:block"
                aria-hidden="true"
              />
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}

export function FinanceKpiGrid({ fin }: { fin: FinanceSummary }) {
  return (
    <section aria-label="Finance metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
      <Card>
        <p className="text-xs font-medium uppercase tracking-wide text-stone-500 dark:text-stone-400">
          Savings Rate
        </p>
        <p className="mt-1 font-display text-2xl font-bold text-emerald-700 dark:text-emerald-400">
          {fin.savingsRate.toFixed(1)}%
        </p>
        <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
          SIPs: {inr(fin.investmentTotal)} ({fin.investmentRate.toFixed(1)}%)
        </p>
      </Card>
      <Card>
        <p className="text-xs font-medium uppercase tracking-wide text-stone-500 dark:text-stone-400">
          Monthly Burn Rate
        </p>
        <p className="mt-1 font-display text-2xl font-bold text-stone-900 dark:text-stone-50">
          {inr(fin.monthlyBurnRate)}
        </p>
        <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
          Personal {inr(fin.personalBurnRate)} · Biz {inr(fin.businessBurnRate)}
        </p>
      </Card>
      <Card>
        <p className="text-xs font-medium uppercase tracking-wide text-stone-500 dark:text-stone-400">
          Runway Months
        </p>
        <p className="mt-1 font-display text-2xl font-bold text-primary-700 dark:text-primary-300">
          {fin.runwayMonths != null ? `${fin.runwayMonths.toFixed(1)} mo` : '—'}
        </p>
        <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
          {fin.latestBalanceInr != null
            ? `Bal ${inr(fin.latestBalanceInr)} (${fin.latestBalanceDate})`
            : 'No balance_inr'}
        </p>
      </Card>
      <Card>
        <p className="text-xs font-medium uppercase tracking-wide text-stone-500 dark:text-stone-400">
          Recurring Run-Rate
        </p>
        <p className="mt-1 font-display text-2xl font-bold text-stone-900 dark:text-stone-50">
          {inr(fin.monthlyRecurringRunRate)}/mo
        </p>
        <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
          One-offs excluded: {inr(fin.oneOffIncome)}
        </p>
      </Card>
      <Card>
        <p className="text-xs font-medium uppercase tracking-wide text-stone-500 dark:text-stone-400">
          Card Interest
        </p>
        <p className="mt-1 font-display text-2xl font-bold text-rose-700 dark:text-rose-400">
          {inr(fin.cardInterestTotal)}
        </p>
        <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
          {fin.cardInterestCount} finance charge{fin.cardInterestCount === 1 ? '' : 's'}
        </p>
      </Card>
    </section>
  );
}

export function ClickableCsvInsights({
  filename,
  insights,
  onOpenEvidence,
}: {
  filename: string;
  insights: Insight[];
  onOpenEvidence: (r: YearRecord) => void;
}) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  if (insights.length === 0) return null;
  const safeIdx = Math.min(selectedIdx, insights.length - 1);
  const active = insights[safeIdx];

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Lightbulb size={18} className="text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-50">
            What to see in {filename}
          </h2>
        </div>
        <span className="text-xs text-stone-500 dark:text-stone-400">
          Click an insight below to inspect on Dashboard
        </span>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {insights.map((ins, i) => {
          const isSel = i === safeIdx;
          return (
            <button
              key={`${ins.title}-${i}`}
              type="button"
              onClick={() => setSelectedIdx(i)}
              className={`rounded-xl border px-3 py-1.5 text-left text-xs font-medium transition-colors ${
                isSel
                  ? 'border-primary-500 bg-primary-50 text-primary-900 dark:border-primary-400 dark:bg-primary-900/40 dark:text-primary-100'
                  : 'border-stone-200 bg-white text-stone-700 hover:border-primary-300 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200'
              }`}
            >
              <span className="font-semibold">{ins.stat ?? ins.type}</span>
              <span className="mx-1.5 opacity-40">·</span>
              <span>{ins.title}</span>
            </button>
          );
        })}
      </div>

      <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 dark:border-stone-700 dark:bg-stone-900/50">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-stone-900 dark:text-stone-50">
            {active.title}
          </h3>
          <div className="flex items-center gap-2">
            {active.stat && <Badge tone="blue">{active.stat}</Badge>}
            <Badge tone={active.confidence === 'high' ? 'green' : 'amber'}>
              {active.confidence} confidence
            </Badge>
          </div>
        </div>
        <p className="text-sm leading-relaxed text-stone-700 dark:text-stone-200">{active.finding}</p>
        <p className="mt-2 flex items-start gap-1.5 text-xs text-stone-500 dark:text-stone-400">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          {active.caveat}
        </p>
        {active.evidence.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-stone-500 dark:text-stone-400">Evidence:</span>
            {active.evidence.map((id) => (
              <EvidenceChip key={id} id={id} onOpen={onOpenEvidence} showRow />
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}

export function LinkedEventsPanel({
  groups,
  onOpenEvidence,
}: {
  groups: LinkedEventGroup[];
  onOpenEvidence: (r: YearRecord) => void;
}) {
  const [selectedLink, setSelectedLink] = useState(groups[0]?.linkId ?? '');
  if (groups.length === 0) return null;
  const active = groups.find((g) => g.linkId === selectedLink) ?? groups[0];

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link2 size={18} className="text-primary-600 dark:text-primary-400" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-50">
            Linked Events via <code className="font-mono text-sm">link_id</code> ({groups.length})
          </h2>
        </div>
        <span className="text-xs text-stone-500 dark:text-stone-400">
          Joins finance, calendar, project_log &amp; journal rows
        </span>
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {groups.map((g) => (
          <button
            key={g.linkId}
            type="button"
            onClick={() => setSelectedLink(g.linkId)}
            className={`rounded-full px-2.5 py-1 font-mono text-xs font-medium transition-colors ${
              g.linkId === active.linkId
                ? 'bg-primary-600 text-white'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200 dark:bg-stone-700 dark:text-stone-200'
            }`}
          >
            {g.linkId} ({g.records.length})
          </button>
        ))}
      </div>
      <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 dark:border-stone-700 dark:bg-stone-900/40">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-mono font-semibold text-stone-800 dark:text-stone-100">
            {active.linkId} · {active.dateRange}
          </span>
          <span className="text-stone-600 dark:text-stone-300">
            Sources: {active.sources.join(', ')}
            {active.totalSpend !== 0 ? ` · Spend ${inr(active.totalSpend)}` : ''}
            {active.totalIncome > 0 ? ` · Income ${inr(active.totalIncome)}` : ''}
          </span>
        </div>
        <ul className="space-y-1.5 text-xs">
          {active.records.map((r) => (
            <li
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 dark:bg-stone-800"
            >
              <span className="min-w-0 flex-1 text-stone-700 dark:text-stone-200">
                <span className="font-mono text-stone-500">{r.date}</span> ·{' '}
                <Badge tone="neutral">{r.source}</Badge> {r.description}
              </span>
              <span className="flex items-center gap-2">
                {r.amount_inr != null && (
                  <span className="font-mono font-medium text-stone-800 dark:text-stone-100">
                    {r.direction === 'income' ? '+' : ''}
                    {inr(r.amount_inr)}
                  </span>
                )}
                <EvidenceChip id={r.id} onOpen={onOpenEvidence} showRow />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

export function CsvQaPanel({
  dataset,
  records,
  corrections,
  mappingRules,
  dictionaryEntries,
  onOpenEvidence,
}: {
  dataset: CsvDataset;
  records: YearRecord[];
  corrections: Correction[];
  mappingRules: CategoryMappingRule[];
  dictionaryEntries: DataDictionaryEntry[];
  onOpenEvidence: (r: YearRecord) => void;
}) {
  const suggestions = useMemo(() => {
    if (dataset.kind === 'mapping') {
      return [
        'Which rules are marked as business expenses?',
        'Which rules are excluded from spending (transfer / investment / debt)?',
        'Which rules mark one-off income?',
      ];
    }
    if (dataset.kind === 'dictionary') {
      return [
        'How is spending calculated from direction and amount_inr?',
        'What is the dedupe key and join key?',
        'Which columns drive runway and drain detection?',
      ];
    }
    const hasFin = records.some((r) => r.direction || r.amount_inr != null);
    return hasFin
      ? [
          'What is my savings rate and SIP total?',
          'What is my monthly burn rate and runway?',
          'Compare recurring vs one-off income',
          'Did I pay any credit card interest?',
          'Show linked events by link_id',
        ]
      : [
          'Which months drained me most, and why?',
          'How do meetings affect my mood?',
          'What am I not noticing about my spending?',
          'When did I sleep best and why?',
        ];
  }, [dataset.kind, records]);

  const [q, setQ] = useState('');
  const [qaHistory, setQaHistory] = useState<{ q: string; a: string; evidence: string[] }[]>([]);

  const ask = (prompt: string) => {
    const trimmed = prompt.trim();
    if (!trimmed) return;
    setQ('');
    const lower = trimmed.toLowerCase();

    if (dataset.kind === 'mapping') {
      let a = '';
      if (/business/.test(lower)) {
        const biz = mappingRules.filter((r) => r.expense_type === 'business');
        a = `Found ${biz.length} business rules: ${biz.map((r) => `${r.merchant_clean} (${r.category})`).join(', ')}.`;
      } else if (/exclude|transfer|investment|saving|debt/.test(lower)) {
        const ex = mappingRules.filter((r) =>
          ['transfer', 'investment', 'debt'].includes(r.category.toLowerCase())
        );
        a = `Rules excluded from spending: ${ex.map((r) => `${r.merchant_clean} [${r.category}] — ${r.notes ?? ''}`).join('; ')}.`;
      } else if (/one-?off|prize|grant|settlement/.test(lower)) {
        const one = mappingRules.filter((r) => /one-off/i.test(r.notes ?? ''));
        a = `One-off income rules: ${one.map((r) => `${r.merchant_clean} (${r.subcategory})`).join(', ')}.`;
      } else {
        const matches = mappingRules.filter(
          (r) =>
            r.merchant_clean.toLowerCase().includes(lower) ||
            r.category.toLowerCase().includes(lower) ||
            r.match_pattern_regex.toLowerCase().includes(lower)
        );
        a =
          matches.length > 0
            ? `Matching rules (${matches.length}): ${matches.slice(0, 6).map((r) => `${r.match_pattern_regex} → ${r.merchant_clean} (${r.category})`).join('; ')}.`
            : `Loaded ${mappingRules.length} regex mapping rules. Try asking about business rules, excluded categories, or a merchant name.`;
      }
      setQaHistory((prev) => [...prev, { q: trimmed, a, evidence: [] }]);
      return;
    }

    if (dataset.kind === 'dictionary') {
      let a = '';
      if (/spend|direction|amount_inr/.test(lower)) {
        a = 'Spending = direction "expense" minus "refund" using positive amount_inr. Never count transfer, investment, loan_in, or loan_repay as spending.';
      } else if (/dedupe|row_id|join|link_id/.test(lower)) {
        a = 'row_id is the unique dedupe key (overlapping exports repeat rows). link_id (EVT-*) joins finance, calendar, and journal rows of the same life event.';
      } else if (/runway|balance|drain/.test(lower)) {
        a = 'balance_inr tracks running HDFC Savings balance for runway months. sleep_hours, mood (1-5), energy (1-5), and hours drive drain detection.';
      } else {
        const hits = dictionaryEntries.filter(
          (d) => d.column.toLowerCase().includes(lower) || d.description.toLowerCase().includes(lower)
        );
        a =
          hits.length > 0
            ? hits.slice(0, 4).map((d) => `${d.column} (${d.type_or_values}): ${d.description}`).join('\n')
            : `Schema has ${dictionaryEntries.length} documented columns. Ask about spending, row_id, link_id, balance_inr, or any column name.`;
      }
      setQaHistory((prev) => [...prev, { q: trimmed, a, evidence: [] }]);
      return;
    }

    const res = localAnswer(trimmed, { records, corrections });
    setQaHistory((prev) => [...prev, { q: trimmed, a: res.text, evidence: res.evidence }]);
  };

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles size={18} className="text-primary-600 dark:text-primary-400" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-50">
            Q&amp;A for {dataset.filename}
          </h2>
        </div>
        {qaHistory.length > 0 && (
          <button
            type="button"
            onClick={() => setQaHistory([])}
            className="text-xs font-medium text-stone-500 hover:text-stone-800 dark:text-stone-400"
          >
            Clear
          </button>
        )}
      </div>

      <div className="mb-3 flex flex-wrap gap-1.5">
        {suggestions.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => ask(s)}
            className="rounded-full border border-stone-300 px-3 py-1 text-xs font-medium text-stone-700 transition-colors hover:border-primary-500 hover:bg-primary-50 dark:border-stone-600 dark:text-stone-200 dark:hover:bg-primary-900/30"
          >
            {s}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(q);
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Ask a question about ${dataset.filename}…`}
          className="flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-primary-500 dark:border-stone-600 dark:bg-stone-900 dark:text-stone-100"
        />
        <Button type="submit">
          <Send size={14} aria-hidden="true" />
          Ask
        </Button>
      </form>

      {qaHistory.length > 0 && (
        <div className="mt-4 space-y-3">
          {qaHistory.map((item, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm dark:border-stone-700 dark:bg-stone-900/40"
            >
              <p className="font-semibold text-stone-900 dark:text-stone-100">{item.q}</p>
              <p className="mt-1 whitespace-pre-line text-stone-700 dark:text-stone-300">{item.a}</p>
              {item.evidence.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-stone-500">Evidence:</span>
                  {item.evidence.map((id) => (
                    <EvidenceChip key={id} id={id} onOpen={onOpenEvidence} showRow />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

export function MappingDashboardView({
  rules,
  dataset,
}: {
  rules: CategoryMappingRule[];
  dataset: CsvDataset;
}) {
  const [sampleNarration, setSampleNarration] = useState('NEFT-STATE STARTUP CELL-770092013');
  const [filter, setFilter] = useState('');
  const matched = useMemo(() => matchNarration(sampleNarration, rules), [sampleNarration, rules]);
  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return rules;
    return rules.filter(
      (r) =>
        r.merchant_clean.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.match_pattern_regex.toLowerCase().includes(q)
    );
  }, [rules, filter]);

  const mappingInsights: Insight[] = useMemo(() => {
    const bizCount = rules.filter((r) => r.expense_type === 'business').length;
    const personalCount = rules.filter((r) => r.expense_type === 'personal').length;
    const oneOffCount = rules.filter((r) => /one-off/i.test(r.notes ?? '')).length;
    const excludedCount = rules.filter((r) =>
      ['transfer', 'investment', 'debt'].includes(r.category.toLowerCase())
    ).length;
    return [
      {
        title: `${personalCount} personal vs ${bizCount} business mapping rules`,
        type: 'pattern',
        finding: `Out of ${rules.length} regex rules in ${dataset.filename}, ${personalCount} classify personal spending and ${bizCount} classify startup/business expenses.`,
        stat: `${bizCount} business`,
        statLabel: 'Business rules',
        evidence: [],
        confidence: 'high',
        caveat: 'ChatGPT Plus switches from personal before April to business from April in the master ledger.',
      },
      {
        title: `${excludedCount} non-spending flow rules (transfer, investment, debt)`,
        type: 'blind_spot',
        finding:
          'Zerodha Coin SIP (investment), ICICI Credit Card Bill (transfer), and Family (UPI) (debt) are explicitly flagged so they never inflate spending.',
        stat: `${excludedCount} excluded`,
        statLabel: 'Non-spending rules',
        evidence: [],
        confidence: 'high',
        caveat: 'Credit card bill transfers are excluded because underlying card purchases are already counted.',
      },
      {
        title: `${oneOffCount} one-off income rules excluded from run-rate`,
        type: 'turning_point',
        finding:
          'Acme Technologies F&F, DevFest Hackathon prize, and State Startup Cell grant are marked as one-offs so recurring income run-rate stays realistic.',
        stat: `${oneOffCount} one-offs`,
        statLabel: 'Run-rate exclusions',
        evidence: [],
        confidence: 'high',
        caveat: 'Client consulting invoices are lumpy but still counted in operating income.',
      },
    ];
  }, [rules, dataset.filename]);

  return (
    <div className="flex flex-col gap-6">
      <ClickableCsvInsights filename={dataset.filename} insights={mappingInsights} onOpenEvidence={() => {}} />

      <Card>
        <h2 className="mb-2 font-display text-base font-semibold text-stone-900 dark:text-stone-50">
          Live <code className="font-mono text-sm">raw_narration</code> Regex Tester
        </h2>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            type="text"
            value={sampleNarration}
            onChange={(e) => setSampleNarration(e.target.value)}
            placeholder="Paste any raw bank narration…"
            className="flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2 font-mono text-xs text-stone-900 dark:border-stone-600 dark:bg-stone-900 dark:text-stone-100"
          />
          {matched ? (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <Badge tone="green">{matched.merchant_clean}</Badge>
              <Badge tone="blue">{matched.category} / {matched.subcategory}</Badge>
              <Badge tone="neutral">{matched.necessity} · {matched.expense_type}</Badge>
            </div>
          ) : (
            <Badge tone="amber">No regex match</Badge>
          )}
        </div>
      </Card>

      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-50">
            Mapping Rules ({filtered.length})
          </h2>
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-2.5 text-stone-400" aria-hidden="true" />
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter merchant or regex…"
              className="rounded-xl border border-stone-300 bg-white py-1.5 pl-8 pr-3 text-xs dark:border-stone-600 dark:bg-stone-900"
            />
          </div>
        </div>
        <div className="max-h-96 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-stone-200 text-stone-500 dark:border-stone-700">
              <tr>
                <th className="py-2 pr-3">Regex</th>
                <th className="py-2 pr-3">Merchant</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Necessity</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {filtered.map((r, i) => (
                <tr key={i}>
                  <td className="py-2 pr-3 font-mono text-[11px] text-primary-700 dark:text-primary-300">
                    {r.match_pattern_regex}
                  </td>
                  <td className="py-2 pr-3 font-medium">{r.merchant_clean}</td>
                  <td className="py-2 pr-3">{r.category} · {r.subcategory}</td>
                  <td className="py-2 pr-3">{r.necessity}</td>
                  <td className="py-2 pr-3">{r.expense_type}</td>
                  <td className="py-2 text-stone-500">{r.notes ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export function DictionaryDashboardView({
  entries,
  dataset,
}: {
  entries: DataDictionaryEntry[];
  dataset: CsvDataset;
}) {
  const dictInsights: Insight[] = useMemo(
    () => [
      {
        title: 'Spending = expense minus refund (excludes transfers, SIPs, loans)',
        type: 'pattern',
        finding:
          'amount_inr is always positive; direction determines the sign. transfer, investment, loan_in, and loan_repay are excluded from spending.',
        stat: 'expense − refund',
        statLabel: 'Spending rule',
        evidence: [],
        confidence: 'high',
        caveat: 'Follows data_dictionary.csv direction specification.',
      },
      {
        title: 'Dedupe on row_id & join life events via link_id',
        type: 'turning_point',
        finding:
          'Overlapping exports intentionally repeat rows (dedupe on row_id). link_id (EVT-*) connects bank/card transactions to calendar & journal rows.',
        stat: 'row_id + link_id',
        statLabel: 'Data keys',
        evidence: [],
        confidence: 'high',
        caveat: 'Legacy CSVs without row_id fall back to date + description deduplication.',
      },
      {
        title: 'balance_inr tracks HDFC Savings for runway calculation',
        type: 'energy',
        finding:
          'Running balance_inr is recorded on HDFC Savings rows and powers monthly runway calculations.',
        stat: 'balance_inr',
        statLabel: 'Runway source',
        evidence: [],
        confidence: 'high',
        caveat: 'Credit card rows leave balance_inr blank.',
      },
    ],
    []
  );

  return (
    <div className="flex flex-col gap-6">
      <ClickableCsvInsights filename={dataset.filename} insights={dictInsights} onOpenEvidence={() => {}} />
      <Card>
        <h2 className="mb-3 font-display text-base font-semibold text-stone-900 dark:text-stone-50">
          Schema Columns ({entries.length})
        </h2>
        <div className="max-h-[420px] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-stone-200 text-stone-500 dark:border-stone-700">
              <tr>
                <th className="py-2 pr-3">Column</th>
                <th className="py-2 pr-3">Type / Values</th>
                <th className="py-2 pr-3">Description</th>
                <th className="py-2">How It Is Used</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {entries.map((e) => (
                <tr key={e.column}>
                  <td className="py-2 pr-3 font-mono font-semibold text-primary-700 dark:text-primary-300">
                    {e.column}
                  </td>
                  <td className="py-2 pr-3 font-mono text-[11px]">{e.type_or_values}</td>
                  <td className="py-2 pr-3 text-stone-700 dark:text-stone-200">{e.description}</td>
                  <td className="py-2 text-stone-500 dark:text-stone-400">{e.how_it_is_used}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

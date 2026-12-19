import { useState, useMemo } from 'react';
import { RefreshCw, AlertTriangle, ChevronDown, ChevronUp, ShieldCheck, Lock, FileSpreadsheet, CheckCircle2 } from 'lucide-react';
import { useStore } from '../store/store';
import { Card, Button, Badge, EmptyState, Spinner } from '../components/ui';
import { useToast } from '../components/toast';
import { localInsights, buildMappingInsights, buildDictionaryInsights } from '../lib/localEngine';
import { claudeInsights, isAiConfigured } from '../lib/claude';
import { getClaudeKey, getClaudeModel, loadJSON } from '../lib/storage';
import { minimizeForAI } from '../lib/piiFilter';
import { filterEvidenceIds, countHiddenPrivate } from '../lib/privacy';
import { gradeConfidence } from '../lib/honesty';
import { useRecordDrawer } from '../components/RecordDrawer';
import type { InsightsResult, Insight, YearRecord, PrivacyMode } from '../lib/types';

const TYPE_TONE: Record<Insight['type'], 'blue' | 'amber' | 'red' | 'green' | 'neutral'> = {
  pattern: 'blue',
  turning_point: 'green',
  blind_spot: 'amber',
  drain: 'red',
  energy: 'green',
};

const CONF_TONE = { high: 'green', medium: 'amber', low: 'red', none: 'red' } as const;
const CONF_LABEL = { high: 'Strong', medium: 'Moderate', low: 'Thin', none: 'Thin' } as const;

export default function InsightsPage() {
  const {
    records,
    visibleRecords,
    corrections,
    insights,
    setInsights,
    recordById,
    privacyMode,
    activeDataset,
    categoryMappingRules,
    dataDictionary,
  } = useStore();
  const { push } = useToast();
  const [loading, setLoading] = useState(false);
  const drawer = useRecordDrawer();

  const isShareable = privacyMode === 'shareable';

  const generate = async () => {
    setLoading(true);
    try {
      const sourceRecords = isShareable ? visibleRecords : records;
      if (isAiConfigured()) {
        try {
          const result = await claudeInsights({ key: getClaudeKey(), model: getClaudeModel() }, sourceRecords, corrections);
          setInsights(result);
          push('success', 'Insights generated with Gemini.');
          return;
        } catch {
          push('info', 'Gemini call failed — falling back to the Local engine.');
        }
      }
      setInsights(localInsights({ records, corrections }));
      push('success', 'Insights updated from your records.');
    } catch (e) {
      push('error', e instanceof Error ? e.message : 'Something went wrong generating insights.');
    } finally {
      setLoading(false);
    }
  };

  const privacySummary = useMemo(() => {
    const allowPrivate = loadJSON<boolean>('allowPrivateAI', false);
    const { privateDropped, maskedTotal } = minimizeForAI(records, '', allowPrivate);
    return { privateDropped, maskedTotal };
  }, [records]);

  const result: InsightsResult | null = useMemo(() => {
    if (activeDataset?.kind === 'mapping') {
      return buildMappingInsights(categoryMappingRules, activeDataset.filename);
    }
    if (activeDataset?.kind === 'dictionary') {
      return buildDictionaryInsights(dataDictionary, activeDataset.filename);
    }
    if (insights) return insights;
    if (records.length > 0) return localInsights({ records, corrections });
    return null;
  }, [activeDataset, categoryMappingRules, dataDictionary, insights, records, corrections]);

  if (!result && records.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="font-display text-2xl font-bold">Insights</h1>
        <EmptyState
          title="No data to analyse"
          body="Add records on the Data Ledger page first, then come back to view your 6 evidence-backed insights."
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-50">Insights</h1>
            {activeDataset && (
              <Badge tone="blue">
                <FileSpreadsheet size={12} aria-hidden="true" />
                {activeDataset.filename}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">
            {result ? `${result.insights.length} insight cards` : 'Insight cards'} for {activeDataset?.filename ?? 'your data'} — each with confidence badge, key stat, limits, and evidence.
          </p>
          {activeDataset?.kind === 'ledger' && (
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400" aria-live="polite">
              Privacy filter on: {privacySummary.privateDropped} rows excluded, {privacySummary.maskedTotal} details masked before sending to Gemini
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={isShareable ? 'green' : 'amber'}>
            {isShareable ? <ShieldCheck size={12} aria-hidden="true" /> : <Lock size={12} aria-hidden="true" />}
            {isShareable ? 'Private rows hidden in evidence' : 'All rows visible'}
          </Badge>
          {result && (
            <Badge tone={result.engine === 'claude' ? 'green' : 'neutral'}>
              {result.engine === 'claude' ? 'Gemini' : 'Local engine'}
            </Badge>
          )}
          <Button onClick={generate} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'animate-spin motion-reduce:animate-none' : ''} aria-hidden="true" />
            Regenerate
          </Button>
        </div>
      </div>

      {loading && <Spinner label="Analysing your year" />}

      {!loading && result && (
        <>
          <Card>
            <p className="text-sm leading-relaxed text-stone-700 dark:text-stone-200">{result.summary}</p>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            {result.insights.map((ins, i) => (
              <InsightCard
                key={`${ins.title}-${i}`}
                index={i}
                ins={ins}
                recordById={recordById}
                privacyMode={privacyMode}
                onOpenEvidence={drawer.open}
              />
            ))}
          </div>

          {result.thin_evidence.length > 0 && (
            <Card className="border-amber-200 dark:border-amber-800">
              <h2 className="mb-2 flex items-center gap-2 font-display text-base font-semibold text-amber-800 dark:text-amber-300">
                <AlertTriangle size={16} aria-hidden="true" /> Too thin to conclude
              </h2>
              <p className="text-sm text-stone-700 dark:text-stone-300">
                These areas have too little data for reliable conclusions: {result.thin_evidence.join(', ')}.
              </p>
            </Card>
          )}
        </>
      )}

      {drawer.drawer}
    </div>
  );
}

function InsightCard({
  index,
  ins,
  recordById,
  privacyMode,
  onOpenEvidence,
}: {
  index: number;
  ins: Insight;
  recordById: ReadonlyMap<string, YearRecord>;
  privacyMode: PrivacyMode;
  onOpenEvidence: (r: YearRecord) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const panelId = `evidence-list-${index}`;

  const visibleIds = useMemo(
    () => filterEvidenceIds(ins.evidence, recordById, privacyMode),
    [ins.evidence, recordById, privacyMode]
  );
  const hiddenCount = useMemo(
    () => (privacyMode === 'shareable' ? countHiddenPrivate(ins.evidence, recordById) : 0),
    [ins.evidence, recordById, privacyMode]
  );

  const grade = useMemo(() => gradeConfidence(ins.evidence, recordById), [ins.evidence, recordById]);
  const evCount = ins.evidenceCount ?? grade.count;
  const evMonths = ins.evidenceMonths ?? grade.months;

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={TYPE_TONE[ins.type]}>{ins.type.replace('_', ' ')}</Badge>
          <Badge tone={CONF_TONE[ins.confidence]}>
            {ins.confidence === 'high' ? (
              <CheckCircle2 size={12} aria-hidden="true" />
            ) : (
              <AlertTriangle size={12} aria-hidden="true" />
            )}
            {CONF_LABEL[ins.confidence]}
          </Badge>
          {ins.confidenceAdjusted && (
            <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
              Adjusted down by the app
            </span>
          )}
        </div>
        <span className="font-mono text-xs text-stone-500 dark:text-stone-400">#{index + 1}</span>
      </div>

      <p className="text-[11px] text-stone-500 dark:text-stone-400">
        Why this confidence? {evCount} valid record{evCount === 1 ? '' : 's'} across {evMonths} month{evMonths === 1 ? '' : 's'}.
      </p>

      <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-50">{ins.title}</h2>

      {ins.stat && (
        <div className="flex items-baseline gap-2 rounded-xl bg-stone-50 px-3 py-2 dark:bg-stone-900/60">
          <span className="font-display text-lg font-bold text-primary-700 dark:text-primary-300">{ins.stat}</span>
          {ins.statLabel && (
            <span className="text-xs font-medium text-stone-600 dark:text-stone-400">{ins.statLabel}</span>
          )}
        </div>
      )}

      <p className="text-sm leading-relaxed text-stone-700 dark:text-stone-200">{ins.finding}</p>

      {ins.caveat && (
        <div className="rounded-xl border border-stone-200 bg-stone-50/70 px-3 py-2 text-xs text-stone-600 dark:border-stone-700 dark:bg-stone-900/40 dark:text-stone-300">
          <strong className="font-semibold text-stone-800 dark:text-stone-100">Limits: </strong>
          {ins.caveat}
        </div>
      )}

      <div className="mt-auto pt-1">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-controls={panelId}
          className="flex w-full items-center justify-between rounded-xl border border-stone-200 px-3 py-2 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50 dark:border-stone-600 dark:text-stone-200 dark:hover:bg-stone-700/60"
        >
          <span>
            Evidence ({visibleIds.length} CSV row{visibleIds.length === 1 ? '' : 's'}
            {hiddenCount > 0 ? `, ${hiddenCount} private hidden` : ''})
          </span>
          {expanded ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
        </button>

        {expanded && (
          <div id={panelId} className="mt-2 rounded-xl border border-stone-200 bg-stone-50 p-2 dark:border-stone-700 dark:bg-stone-900/60">
            {visibleIds.length === 0 ? (
              <p className="px-2 py-1 text-xs text-stone-600 dark:text-stone-400">
                {hiddenCount > 0
                  ? `All ${hiddenCount} supporting row(s) are private and hidden in Shareable mode.`
                  : 'No supporting CSV rows available.'}
              </p>
            ) : (
              <ul className="divide-y divide-stone-200/80 dark:divide-stone-700/60">
                {visibleIds.map((id) => {
                  const r = recordById.get(id);
                  if (!r) return null;
                  return (
                    <li key={id} className="py-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenEvidence(r)}
                        className="flex w-full items-start gap-2 rounded-lg px-1.5 py-1 text-left text-xs transition-colors hover:bg-white dark:hover:bg-stone-800"
                      >
                        <span className="shrink-0 rounded bg-primary-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-primary-800 dark:bg-primary-900/60 dark:text-primary-200">
                          Row {r.csvRow ?? r.id.slice(1)}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-stone-500 dark:text-stone-400">
                          {r.date}
                        </span>
                        <span className="flex-1 truncate text-stone-700 dark:text-stone-200">
                          {r.private && <Lock size={11} className="mr-1 inline text-amber-600" aria-label="Private" />}
                          {r.description || r.category}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {hiddenCount > 0 && visibleIds.length > 0 && (
              <p className="mt-2 border-t border-stone-200 px-1.5 pt-1.5 text-[11px] text-emerald-700 dark:border-stone-700 dark:text-emerald-300">
                <ShieldCheck size={12} className="mr-1 inline" aria-hidden="true" />
                {hiddenCount} private row{hiddenCount === 1 ? '' : 's'} hidden in Shareable mode.
              </p>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

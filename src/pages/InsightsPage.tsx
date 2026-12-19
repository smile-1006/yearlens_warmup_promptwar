import { useState } from 'react';
import { RefreshCw, AlertTriangle } from 'lucide-react';
import { useStore } from '../store/store';
import { Card, Button, Badge, EmptyState, Spinner } from '../components/ui';
import { useToasts, ToastViewport } from '../components/toast';
import { localInsights } from '../lib/localEngine';
import { claudeInsights, stripFences, callClaude, SYSTEM_PROMPT, buildContext } from '../lib/claude';
import { setRecordRegistry, useRecordDrawer, EvidenceChip } from '../components/RecordDrawer';
import type { InsightsResult, Insight, YearRecord } from '../lib/types';

const TYPE_TONE: Record<Insight['type'], 'blue' | 'amber' | 'red' | 'green' | 'neutral'> = {
  pattern: 'blue', turning_point: 'green', blind_spot: 'amber', drain: 'red', energy: 'green',
};
const CONF_TONE = { high: 'green', medium: 'amber', low: 'red' } as const;

export default function InsightsPage() {
  const { records, corrections, insights, setInsights } = useStore();
  const { toasts, push, dismiss } = useToasts();
  const [loading, setLoading] = useState(false);
  const drawer = useRecordDrawer();
  setRecordRegistry(records);

  const generate = async () => {
    setLoading(true);
    try {
      const key = localStorage.getItem('yw:anthropic_key');
      if (key) {
        const model = localStorage.getItem('yw:anthropic_model') ?? 'claude-sonnet-5-5';
        try {
          const result = await claudeInsights({ key, model }, records, corrections);
          setInsights(result);
          push('success', 'Insights generated with Claude.');
        } catch {
          push('info', 'Claude call failed — falling back to the Local engine.');
          setInsights(localInsights({ records, corrections }));
        }
      } else {
        setInsights(localInsights({ records, corrections }));
      }
    } catch (e) {
      push('error', e instanceof Error ? e.message : 'Something went wrong generating insights.');
    } finally {
      setLoading(false);
    }
  };

  if (records.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <h2 className="font-display text-2xl font-bold">2 · Insights</h2>
        <EmptyState title="No data to analyse" body="Add records on the Data & Privacy page first, then come back to generate insights." />
      </div>
    );
  }

  const result: InsightsResult | null = insights;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold">2 · Insights</h2>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">Honest findings from your year, each with evidence and confidence.</p>
        </div>
        <div className="flex items-center gap-2">
          {result && <Badge tone={result.engine === 'claude' ? 'green' : 'neutral'}>{result.engine === 'claude' ? 'Claude' : 'Local engine'}</Badge>}
          <Button onClick={generate} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
            {result ? 'Regenerate' : 'Generate insights'}
          </Button>
        </div>
      </div>

      {loading && <Spinner label="Analysing your year" />}

      {!loading && result && (
        <>
          {result.insights.some((i) => i.evidence.length === 0) && (
            <p className="flex items-center gap-2 rounded-xl bg-stone-100 px-3 py-2 text-xs text-stone-500 dark:bg-stone-800 dark:text-stone-400">
              <AlertTriangle size={14} aria-hidden="true" /> Some findings have no verifiable evidence — treat them as hypotheses.
            </p>
          )}
          <Card>
            <p className="text-sm leading-relaxed text-stone-700 dark:text-stone-200">{result.summary}</p>
          </Card>
          <div className="grid gap-4 md:grid-cols-2">
            {result.insights.map((ins, i) => <InsightCard key={i} ins={ins} onOpenEvidence={drawer.open} />)}
          </div>
          {result.thin_evidence.length > 0 && (
            <Card className="border-amber-200 dark:border-amber-800">
              <h3 className="mb-2 flex items-center gap-2 font-display font-semibold text-amber-700 dark:text-amber-300">
                <AlertTriangle size={16} aria-hidden="true" /> Too thin to conclude
              </h3>
              <p className="text-sm text-stone-600 dark:text-stone-300">
                These areas have too little data for honest conclusions: {result.thin_evidence.join(', ')}.
              </p>
            </Card>
          )}
        </>
      )}

      {!loading && !result && (
        <EmptyState
          title="No insights yet"
          body={`You have ${records.length} records ready. Generate insights to see patterns, drain months, turning points and blind spots — each with evidence you can click.`}
          action={<Button onClick={generate}>Generate insights</Button>}
        />
      )}

      {drawer.drawer}
      <ToastViewport toasts={toasts} dismiss={dismiss} />
    </div>
  );
}

function InsightCard({ ins, onOpenEvidence }: { ins: Insight; onOpenEvidence: (r: YearRecord) => void }) {
  return (
    <Card className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={TYPE_TONE[ins.type]}>{ins.type.replace('_', ' ')}</Badge>
        <Badge tone={CONF_TONE[ins.confidence]}>{ins.confidence} confidence</Badge>
      </div>
      <h3 className="font-display font-semibold">{ins.title}</h3>
      <p className="text-sm text-stone-600 dark:text-stone-300">{ins.finding}</p>
      {ins.caveat && <p className="text-xs italic text-stone-400 dark:text-stone-500">Caveat: {ins.caveat}</p>}
      {ins.evidence.length > 0 && (
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-stone-500 dark:text-stone-400">Evidence:</span>
          {ins.evidence.map((id) => <EvidenceChip key={id} id={id} onOpen={onOpenEvidence} />)}
        </div>
      )}
    </Card>
  );
}

import { useState } from 'react';
import { CalendarRange, Copy, Download, Printer } from 'lucide-react';
import { useStore } from '../store/store';
import { Card, Button, Badge, EmptyState, Spinner } from '../components/ui';
import { useToasts, ToastViewport } from '../components/toast';
import { localInsights, applyDrainExclusions } from '../lib/localEngine';
import { claudePlan } from '../lib/claude';
import { EvidenceChip, setRecordRegistry, useRecordDrawer } from '../components/RecordDrawer';
import type { PlanResult } from '../lib/types';

export default function PlanPage() {
  const { records, corrections, insights, plan, setPlan } = useStore();
  const { toasts, push, dismiss } = useToasts();
  const [loading, setLoading] = useState(false);
  const drawer = useRecordDrawer();
  setRecordRegistry(records);

  const build = async () => {
    setLoading(true);
    try {
      const key = localStorage.getItem('yw:anthropic_key');
      if (key) {
        const model = localStorage.getItem('yw:anthropic_model') ?? 'claude-sonnet-5-5';
        try {
          const p = await claudePlan({ key, model }, records, corrections);
          setPlan(p);
          push('success', 'Plan built with Claude.');
          return;
        } catch {
          push('info', 'Claude call failed — using the Local engine.');
        }
      }
      setPlan(localPlan(records, corrections, insights?.insights ?? localInsights({ records, corrections }).insights));
    } catch (e) {
      push('error', e instanceof Error ? e.message : 'Something went wrong building the plan.');
    } finally {
      setLoading(false);
    }
  };

  const asMarkdown = (p: PlanResult): string => {
    const lines = [
      `# My plan for next year`,
      '',
      `## My capacity`,
      p.capacity,
      '',
      ...p.goals.map((g) => `## Goal: ${g.title}\n- Why: ${g.why}\n- First small step: ${g.firstStep}\n- Measurable check: ${g.check}\n- Go lighter: ${g.lighterMonths}`),
      '',
      '## Quarter by quarter',
      ...p.quarters.map((q) => `- **${q.q}**: ${q.text}`),
      '',
      '## Stop / reduce',
      ...p.stops.map((s) => `- ${s}`),
      '',
      '## Risks and assumptions',
      ...p.risks.map((r) => `- ${r}`),
    ];
    return lines.join('\n');
  };

  const download = () => {
    if (!plan) return;
    const blob = new Blob([asMarkdown(plan)], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'yearwise-plan.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  const copy = async () => {
    if (!plan) return;
    try {
      await navigator.clipboard.writeText(asMarkdown(plan));
      push('success', 'Plan copied as markdown.');
    } catch {
      push('error', 'Could not access the clipboard.');
    }
  };

  if (records.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <h2 className="font-display text-2xl font-bold">4 · Plan</h2>
        <EmptyState title="No data to plan from" body="Add records on the Data & Privacy page first." />
        <ToastViewport toasts={toasts} dismiss={dismiss} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold">4 · Plan for next year</h2>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">A realistic plan, grounded in what your records actually show.</p>
        </div>
        <div className="flex items-center gap-2">
          {plan && <Badge tone={plan.engine === 'claude' ? 'green' : 'neutral'}>{plan.engine === 'claude' ? 'Claude' : 'Local engine'}</Badge>}
          <Button onClick={build} disabled={loading}>
            <CalendarRange size={15} aria-hidden="true" />
            {plan ? 'Rebuild my plan for 2027' : 'Build my plan for 2027'}
          </Button>
        </div>
      </div>

      {loading && <Spinner label="Building your plan" />}

      {!loading && plan && (
        <>
          <Card>
            <h3 className="mb-2 font-display font-semibold">My capacity</h3>
            <p className="text-sm text-stone-600 dark:text-stone-300">{plan.capacity}</p>
            {plan.capacityEvidence.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-stone-500">Evidence:</span>
                {plan.capacityEvidence.map((id) => <EvidenceChip key={id} id={id} onOpen={drawer.open} />)}
              </div>
            )}
          </Card>

          {plan.goals.map((g, i) => (
            <Card key={i}>
              <h3 className="font-display font-semibold">Goal {i + 1}: {g.title}</h3>
              <dl className="mt-2 space-y-1.5 text-sm">
                <Def label="Why"><span>{g.why}</span>{g.evidence.length > 0 && <span className="ml-2 inline-flex gap-1">{g.evidence.map((id) => <EvidenceChip key={id} id={id} onOpen={drawer.open} />)}</span>}</Def>
                <Def label="First small step">{g.firstStep}</Def>
                <Def label="Measurable check">{g.check}</Def>
                <Def label="Go lighter in">{g.lighterMonths}</Def>
              </dl>
            </Card>
          ))}

          <Card>
            <h3 className="mb-2 font-display font-semibold">Quarter by quarter</h3>
            <ul className="space-y-2 text-sm text-stone-600 dark:text-stone-300">
              {plan.quarters.map((q, i) => (
                <li key={i}><strong className="text-stone-800 dark:text-stone-100">{q.q}:</strong> {q.text}</li>
              ))}
            </ul>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <h3 className="mb-2 font-display font-semibold">Stop / reduce</h3>
              <ul className="list-disc space-y-1 pl-5 text-sm text-stone-600 dark:text-stone-300">
                {plan.stops.map((s, i) => <li key={i}>{s}</li>)}
              </ul>
            </Card>
            <Card>
              <h3 className="mb-2 font-display font-semibold">Risks & assumptions</h3>
              <ul className="list-disc space-y-1 pl-5 text-sm text-stone-600 dark:text-stone-300">
                {plan.risks.map((r, i) => <li key={i}>{r}</li>)}
              </ul>
            </Card>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={copy}><Copy size={14} aria-hidden="true" /> Copy</Button>
            <Button variant="outline" onClick={download}><Download size={14} aria-hidden="true" /> Download as .md</Button>
            <Button variant="outline" onClick={() => window.print()}><Printer size={14} aria-hidden="true" /> Print</Button>
          </div>
        </>
      )}

      {!loading && !plan && (
        <EmptyState
          title="No plan yet"
          body="Build a plan to turn your hardest months, sleep patterns and thin evidence into at most 3 realistic goals for next year."
          action={<Button onClick={build}>Build my plan for 2027</Button>}
        />
      )}

      {drawer.drawer}
      <ToastViewport toasts={toasts} dismiss={dismiss} />
    </div>
  );
}

function Def({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap gap-2">
      <dt className="w-36 shrink-0 text-xs font-medium uppercase tracking-wide text-stone-400">{label}</dt>
      <dd className="flex-1 text-stone-700 dark:text-stone-200">{children}</dd>
    </div>
  );
}

function localPlan(records: import('../lib/types').YearRecord[], corrections: import('../lib/types').Correction[], insights: import('../lib/types').Insight[]): PlanResult {
  const { active, excluded } = applyDrainExclusions(records, corrections);
  const drainMonths = [...new Set(insights.filter((i) => i.type === 'drain').flatMap((i) => i.title.match(/January|February|March|April|May|June|July|August|September|October|November|December/g) ?? []))];
  const energyMonths = [...new Set(insights.filter((i) => i.type === 'energy').flatMap((i) => i.title.match(/January|February|March|April|May|June|July|August|September|October|November|December/g) ?? []))];
  const thin = insights.filter((i) => i.confidence === 'low' || i.type === 'blind_spot');

  const goals = insights.slice(0, 3).map((ins, i) => ({
    title: [
      'Protect sleep in your hardest months',
      'Keep the habits that worked',
      'Close your evidence gaps',
    ][i] ?? ins.title,
    why: `Linked to: "${ins.title}"`,
    evidence: ins.evidence.slice(0, 3),
    firstStep: 'Pick one concrete action this month (for example: lights out by 11pm on weeknights) and log it daily.',
    check: 'A number you can verify in next year\'s data (for example: average sleep at or above 7h in your drain months).',
    lighterMonths: drainMonths.length > 0 ? drainMonths.join(', ') : 'the months with your highest logged hours',
  }));

  return {
    capacity: `Your records show ${active.length} usable entries this year.` +
      (drainMonths.length > 0 ? ` ${drainMonths.join(', ')} were your hardest months (low mood, energy and sleep under high hours).` : ' Month-to-month contrast is still small.') +
      (energyMonths.length > 0 ? ` ${energyMonths.join(', ')} were your strongest — plan similar conditions next year.` : '') +
      (excluded.length > 0 ? ` ${excluded.length} records excluded by your corrections.` : ''),
    capacityEvidence: insights.find((i) => i.type === 'drain')?.evidence.slice(0, 3) ?? [],
    goals: goals.slice(0, 3),
    quarters: [
      { q: 'Q1', text: `Start lighter than feels necessary${drainMonths.length > 0 ? ` — your data says ${drainMonths[0]}-type months hit hardest, so front-load rest` : ''}.` },
      { q: 'Q2', text: 'Build on the habits that stuck in Q1; add one new commitment at most.' },
      { q: 'Q3', text: `Reduce load ahead of your historically hardest months${drainMonths.length > 0 ? ` (${drainMonths.join(', ')})` : ''}.` },
      { q: 'Q4', text: 'Protect sleep and recovery; keep only what survived Q3.' },
    ],
    stops: [
      'Late-night work after your sleep floor is already broken',
      ...(thin.some((t) => t.type === 'blind_spot') ? ['Untracked food delivery — it rises in your hardest months'] : []),
      'Taking on new projects during your drain months',
    ],
    risks: [
      ...(thin.length > 0 ? [`Evidence is thin on: ${thin.map((t) => t.title).join('; ')} — plan these areas with extra humility.`] : []),
      'Assumes next year resembles this year; a job change or move invalidates the drain patterns.',
      'Self-reported mood and energy are subjective; treat trends, not single points.',
    ],
    engine: 'local',
    createdAt: Date.now(),
  };
}

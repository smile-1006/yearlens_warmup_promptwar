import { useState, useMemo } from 'react';
import {
  CalendarRange,
  BookOpen,
  Copy,
  Download,
  Printer,
  Link2,
  Trash2,
  AlertTriangle,
  ShieldCheck,
  StopCircle,
  PlayCircle,
  RefreshCw,
  FileSpreadsheet,
} from 'lucide-react';
import { useStore } from '../store/store';
import { Card, Button, Badge, EmptyState, Spinner } from '../components/ui';
import { useToast } from '../components/toast';
import { localInsights, localPlan, localStory } from '../lib/localEngine';
import { MetaDatasetView } from '../components/CsvDashboardExtras';
import { claudePlan, claudeStory, isAiConfigured } from '../lib/claude';
import { getClaudeKey, getClaudeModel, loadJSON, saveJSON } from '../lib/storage';
import { maskPII, getNeverShareTerms } from '../lib/piiFilter';
import { leakGuard, filterEvidenceIds } from '../lib/privacy';
import { encodeStory } from '../lib/share';
import { EvidenceChip, useRecordDrawer } from '../components/RecordDrawer';
import type { PlanResult, PlanActionItem, StoryResult, Tone } from '../lib/types';

const TONES: { id: Tone; label: string }[] = [
  { id: 'warm', label: 'Warm' },
  { id: 'professional', label: 'Professional' },
  { id: 'playful', label: 'Playful' },
];

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export default function PlanStoryPage({ defaultView = 'all' }: { defaultView?: 'all' | 'plan' | 'story' }) {
  const {
    records,
    visibleRecords,
    publicRecordsList,
    privateCount,
    corrections,
    insights,
    plan,
    setPlan,
    stories,
    setStories,
    recordById,
    privacyMode,
    activeDataset,
    categoryMappingRules,
    dataDictionary,
  } = useStore();
  const { push } = useToast();
  const drawer = useRecordDrawer();

  const [view, setView] = useState<'all' | 'plan' | 'story'>(defaultView);
  const [planLoading, setPlanLoading] = useState(false);
  const [tone, setTone] = useState<Tone>('warm');
  const [storyLoading, setStoryLoading] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [showMaskInput, setShowMaskInput] = useState(false);
  const [maskWord, setMaskWord] = useState('');
  const [maskVersion, setMaskVersion] = useState(0);
  const [currentStory, setCurrentStory] = useState<StoryResult | null>(() => {
    if (stories.length > 0) return stories[0];
    return null;
  });

  const activeInsights = useMemo(
    () => insights?.insights ?? (records.length > 0 ? localInsights({ records, corrections }).insights : []),
    [insights, records, corrections]
  );

  const activePlan: PlanResult | null = useMemo(() => {
    if (plan?.stopStartContinue) return plan;
    if (records.length > 0) return localPlan(records, corrections, activeInsights);
    return plan;
  }, [plan, records, corrections, activeInsights]);

  const activeStory: StoryResult | null = useMemo(() => {
    if (currentStory) return currentStory;
    if (stories.length > 0) return stories[0];
    if (publicRecordsList.length > 0) {
      const generated = localStory(publicRecordsList, tone, privateCount);
      return leakGuard(generated.body, records) ? null : generated;
    }
    return null;
  }, [currentStory, stories, publicRecordsList, tone, privateCount, records]);

  const buildPlan = async () => {
    setPlanLoading(true);
    try {
      if (isAiConfigured()) {
        try {
          const base = await claudePlan({ key: getClaudeKey(), model: getClaudeModel() }, privacyMode === 'shareable' ? visibleRecords : records, corrections);
          const fallback = localPlan(records, corrections, activeInsights);
          setPlan({ ...base, stopStartContinue: fallback.stopStartContinue });
          push('success', 'Plan rebuilt with Gemini.');
          return;
        } catch {
          push('info', 'Gemini call failed — using the Local engine.');
        }
      }
      setPlan(localPlan(records, corrections, activeInsights));
      push('success', 'Stop / Start / Continue plan updated.');
    } catch (e) {
      push('error', e instanceof Error ? e.message : 'Something went wrong building the plan.');
    } finally {
      setPlanLoading(false);
    }
  };

  const generateStory = async () => {
    setStoryLoading(true);
    setBlocked(null);
    try {
      let story: StoryResult;
      if (isAiConfigured()) {
        try {
          story = await claudeStory({ key: getClaudeKey(), model: getClaudeModel() }, records, tone);
        } catch {
          push('info', 'Gemini call failed — using the Local engine.');
          story = localStory(publicRecordsList, tone, privateCount);
        }
      } else {
        story = localStory(publicRecordsList, tone, privateCount);
      }
      const leak = leakGuard(story.body, records);
      if (leak) {
        setBlocked(leak);
        return;
      }
      setCurrentStory(story);
      setStories([story, ...stories].slice(0, 20));
      push('success', 'Story created. Private rows were excluded.');
    } catch (e) {
      push('error', e instanceof Error ? e.message : 'Something went wrong creating the story.');
    } finally {
      setStoryLoading(false);
    }
  };

  const planAsMarkdown = (p: PlanResult): string => {
    const ssc = p.stopStartContinue;
    const lines = [
      '# yearlin — Plan for next year',
      '',
      '## Capacity',
      p.capacity,
      '',
      ...(ssc
        ? [
            '## Stop',
            ...ssc.stop.map((i) => `- **${i.title}**: ${i.detail} _(tied to: ${i.insightTitle})_`),
            '',
            '## Start',
            ...ssc.start.map((i) => `- **${i.title}**: ${i.detail} _(tied to: ${i.insightTitle})_`),
            '',
            '## Continue',
            ...ssc.continue.map((i) => `- **${i.title}**: ${i.detail} _(tied to: ${i.insightTitle})_`),
            '',
          ]
        : []),
      '## Goals',
      ...p.goals.map((g) => `- **${g.title}** — ${g.why} | First step: ${g.firstStep} | Check: ${g.check}`),
      '',
      '## Quarter by quarter',
      ...p.quarters.map((q) => `- **${q.q}**: ${q.text}`),
      '',
      '## Risks & assumptions',
      ...p.risks.map((r) => `- ${r}`),
    ];
    return lines.join('\n');
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      push('success', label);
    } catch {
      push('error', 'Could not access the clipboard.');
    }
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shareStoryLink = async () => {
    if (!activeStory) return;
    try {
      const data = await encodeStory(activeStory);
      const url = `${window.location.origin}${window.location.pathname}#/share/${data}`;
      await navigator.clipboard.writeText(url);
      push('success', 'Share link copied. It works in a logged-out window.');
    } catch {
      push('error', 'Could not create the share link.');
    }
  };

  const downloadStoryHtml = () => {
    if (!activeStory) return;
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';"><title>${escapeHtml(activeStory.title)}</title><style>body{font-family:Georgia,serif;max-width:680px;margin:2rem auto;padding:0 1rem;line-height:1.6;color:#1c1917}h1{font-size:1.8rem}p{white-space:pre-wrap}</style></head><body><h1>${escapeHtml(activeStory.title)}</h1>${activeStory.body.split(/\n\n+/).map((p) => `<p>${escapeHtml(p)}</p>`).join('')}<hr><p><small>Made with yearlin · ${escapeHtml(new Date(activeStory.createdAt).toLocaleDateString())}</small></p></body></html>`;
    downloadFile(html, 'yearlin-story.html', 'text/html;charset=utf-8');
  };

  if (records.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="font-display text-2xl font-bold">Plan &amp; Story</h1>
        <EmptyState
          title="No data yet"
          body="Add records on the Data Ledger page first to build your stop/start/continue plan and year story."
        />
      </div>
    );
  }

  const maskedPreview = useMemo(() => {
    if (!activeStory) return null;
    void maskVersion;
    return maskPII(activeStory.body);
  }, [activeStory, maskVersion]);

  const maskedDetailCount = useMemo(
    () => (maskedPreview ? maskedPreview.masked.reduce((sum, m) => sum + m.count, 0) : 0),
    [maskedPreview]
  );

  const addMaskedWord = () => {
    const w = maskWord.trim().slice(0, 40);
    if (!w) return;
    const existing = getNeverShareTerms();
    if (!existing.some((t) => t.toLowerCase() === w.toLowerCase())) {
      saveJSON('neverShare', [...existing, w].slice(0, 50));
    }
    setMaskWord('');
    setShowMaskInput(false);
    setMaskVersion((v) => v + 1);
    push('success', `Added "${w}" to Never share list.`);
  };

  if (activeDataset?.kind === 'mapping' || activeDataset?.kind === 'dictionary') {
    return (
      <MetaDatasetView
        title="Plan & Story"
        dataset={activeDataset}
        rules={categoryMappingRules}
        entries={dataDictionary}
      />
    );
  }

  const showPlan = view === 'all' || view === 'plan';
  const showStory = view === 'all' || view === 'story';

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-50">Plan &amp; Story</h1>
            {activeDataset && (
              <Badge tone="blue">
                <FileSpreadsheet size={12} aria-hidden="true" />
                {activeDataset.filename}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">
            Turn insights from {activeDataset?.filename ?? 'your logs'} into a Stop / Start / Continue plan and a shareable story.
          </p>
        </div>
        <div role="tablist" aria-label="Plan and Story view" className="inline-flex rounded-xl border border-stone-300 bg-white p-1 dark:border-stone-600 dark:bg-stone-800">
          {(['all', 'plan', 'story'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={view === tab}
              onClick={() => setView(tab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                view === tab
                  ? 'bg-primary-600 text-white'
                  : 'text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-700'
              }`}
            >
              {tab === 'all' ? 'Both' : tab}
            </button>
          ))}
        </div>
      </div>

      {/* PLAN SECTION */}
      {showPlan && (
        <section aria-labelledby="plan-heading" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="plan-heading" className="flex items-center gap-2 font-display text-xl font-bold text-stone-900 dark:text-stone-50">
              <CalendarRange size={20} className="text-primary-600 dark:text-primary-400" aria-hidden="true" />
              Stop / Start / Continue Plan
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {activePlan && (
                <Badge tone={activePlan.engine === 'claude' ? 'green' : 'neutral'}>
                  {activePlan.engine === 'claude' ? 'Gemini' : 'Local engine'}
                </Badge>
              )}
              <Button onClick={buildPlan} disabled={planLoading}>
                <RefreshCw size={14} className={planLoading ? 'animate-spin motion-reduce:animate-none' : ''} aria-hidden="true" />
                Rebuild plan
              </Button>
            </div>
          </div>

          {planLoading && <Spinner label="Building your plan" />}

          {!planLoading && activePlan && (
            <>
              <Card>
                <h3 className="mb-1.5 font-display font-semibold text-stone-900 dark:text-stone-50">Capacity summary</h3>
                <p className="text-sm leading-relaxed text-stone-700 dark:text-stone-200">{activePlan.capacity}</p>
                {activePlan.capacityEvidence.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-stone-500 dark:text-stone-400">Evidence:</span>
                    {filterEvidenceIds(activePlan.capacityEvidence, recordById, privacyMode).map((id) => (
                      <EvidenceChip key={id} id={id} showRow onOpen={drawer.open} />
                    ))}
                  </div>
                )}
              </Card>

              {activePlan.stopStartContinue && (
                <div className="grid gap-4 lg:grid-cols-3">
                  <ActionColumn
                    title="Stop"
                    tone="red"
                    icon={<StopCircle size={17} className="text-rose-600 dark:text-rose-400" aria-hidden="true" />}
                    items={activePlan.stopStartContinue.stop}
                    onOpen={drawer.open}
                    recordById={recordById}
                    privacyMode={privacyMode}
                  />
                  <ActionColumn
                    title="Start"
                    tone="green"
                    icon={<PlayCircle size={17} className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" />}
                    items={activePlan.stopStartContinue.start}
                    onOpen={drawer.open}
                    recordById={recordById}
                    privacyMode={privacyMode}
                  />
                  <ActionColumn
                    title="Continue"
                    tone="blue"
                    icon={<RefreshCw size={17} className="text-sky-600 dark:text-sky-400" aria-hidden="true" />}
                    items={activePlan.stopStartContinue.continue}
                    onOpen={drawer.open}
                    recordById={recordById}
                    privacyMode={privacyMode}
                  />
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                <Card>
                  <h3 className="mb-2 font-display font-semibold text-stone-900 dark:text-stone-50">Quarter by quarter</h3>
                  <ul className="space-y-2 text-sm text-stone-700 dark:text-stone-300">
                    {activePlan.quarters.map((q) => (
                      <li key={q.q}>
                        <strong className="text-stone-900 dark:text-stone-100">{q.q}:</strong> {q.text}
                      </li>
                    ))}
                  </ul>
                </Card>
                <Card>
                  <h3 className="mb-2 font-display font-semibold text-stone-900 dark:text-stone-50">Risks &amp; assumptions</h3>
                  <ul className="list-disc space-y-1.5 pl-5 text-sm text-stone-700 dark:text-stone-300">
                    {activePlan.risks.map((r, i) => <li key={i}>{r}</li>)}
                  </ul>
                </Card>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => copyText(planAsMarkdown(activePlan), 'Plan copied as markdown.')}>
                  <Copy size={14} aria-hidden="true" /> Copy plan
                </Button>
                <Button variant="outline" onClick={() => downloadFile(planAsMarkdown(activePlan), 'yearlin-plan.md', 'text/markdown;charset=utf-8')}>
                  <Download size={14} aria-hidden="true" /> Download .md
                </Button>
                <Button variant="outline" onClick={() => window.print()}>
                  <Printer size={14} aria-hidden="true" /> Print
                </Button>
              </div>
            </>
          )}
        </section>
      )}

      {/* STORY SECTION */}
      {showStory && (
        <section aria-labelledby="story-heading" className="flex flex-col gap-4 border-t border-stone-200 pt-6 dark:border-stone-700">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="story-heading" className="flex items-center gap-2 font-display text-xl font-bold text-stone-900 dark:text-stone-50">
                <BookOpen size={20} className="text-primary-600 dark:text-primary-400" aria-hidden="true" />
                Year Story
              </h2>
              <p className="text-xs text-stone-600 dark:text-stone-400">
                Built exclusively from your {publicRecordsList.length} public rows — {privateCount} private row{privateCount === 1 ? '' : 's'} permanently excluded and leak-guarded.
              </p>
            </div>
            <Badge tone="green">
              <ShieldCheck size={12} aria-hidden="true" />
              Leak guard active
            </Badge>
          </div>

          <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
            <div className="flex flex-col gap-4">
              <Card>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-stone-700 dark:text-stone-200">Tone:</span>
                  {TONES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setTone(t.id);
                        setCurrentStory(localStory(publicRecordsList, t.id, privateCount));
                      }}
                      aria-pressed={tone === t.id}
                      className={`rounded-full px-3 py-1 text-sm font-medium transition-colors ${
                        tone === t.id
                          ? 'bg-primary-600 text-white'
                          : 'border border-stone-300 text-stone-700 hover:bg-stone-50 dark:border-stone-600 dark:text-stone-200 dark:hover:bg-stone-700'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                  <Button onClick={generateStory} disabled={storyLoading} className="ml-auto">
                    <BookOpen size={14} aria-hidden="true" />
                    Save new story
                  </Button>
                </div>
              </Card>

              {storyLoading && <Spinner label="Writing your story" />}

              {blocked && (
                <Card className="border-rose-300 dark:border-rose-700">
                  <p className="flex items-start gap-2 text-sm text-rose-700 dark:text-rose-300" role="alert">
                    <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                    Blocked: the story may contain private content (near &ldquo;{blocked.slice(0, 40)}…&rdquo;). Regenerate to try again.
                  </p>
                </Card>
              )}

              {activeStory && !blocked && maskedPreview && (
                <Card>
                  <div className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-800 dark:bg-emerald-900/20">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-emerald-900 dark:text-emerald-200">
                          Privacy Preview
                        </p>
                        <p className="text-xs text-emerald-800 dark:text-emerald-300" aria-live="polite">
                          {privateCount} private row{privateCount === 1 ? '' : 's'} excluded, {maskedDetailCount} detail{maskedDetailCount === 1 ? '' : 's'} masked
                        </p>
                      </div>
                      <Button variant="outline" onClick={() => setShowMaskInput((s) => !s)}>
                        Mask another word
                      </Button>
                    </div>
                    {showMaskInput && (
                      <div className="mt-2 flex gap-2">
                        <input
                          type="text"
                          value={maskWord}
                          onChange={(e) => setMaskWord(e.target.value)}
                          placeholder="Word to mask (e.g. Acme)"
                          className="flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs dark:border-stone-600 dark:bg-stone-800"
                        />
                        <Button onClick={addMaskedWord}>Save</Button>
                      </div>
                    )}
                  </div>
                  <h3 className="font-display text-xl font-bold text-stone-900 dark:text-stone-50">{activeStory.title}</h3>
                  <p className="mt-3 whitespace-pre-wrap text-[15px] leading-relaxed text-stone-700 dark:text-stone-200">
                    {maskedPreview.text.split(/(\[(?:EMAIL|PHONE|UPI|PAN|AADHAAR|ACCOUNT|PRIVATE)\])/g).map((part, idx) =>
                      /^\[(?:EMAIL|PHONE|UPI|PAN|AADHAAR|ACCOUNT|PRIVATE)\]$/.test(part) ? (
                        <mark
                          key={idx}
                          className="rounded bg-amber-200 px-1 font-mono text-xs font-semibold text-amber-950 dark:bg-amber-800 dark:text-amber-100"
                        >
                          {part}
                        </mark>
                      ) : (
                        part
                      )
                    )}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button variant="outline" onClick={shareStoryLink}>
                      <Link2 size={14} aria-hidden="true" /> Copy share link
                    </Button>
                    <Button variant="outline" onClick={downloadStoryHtml}>
                      <Download size={14} aria-hidden="true" /> Download HTML
                    </Button>
                    <Button variant="outline" onClick={() => copyText(activeStory.body, 'Story text copied.')}>
                      <Copy size={14} aria-hidden="true" /> Copy text
                    </Button>
                    <Button variant="outline" onClick={() => window.print()}>
                      <Printer size={14} aria-hidden="true" /> Print / PDF
                    </Button>
                  </div>
                </Card>
              )}
            </div>

            <div className="flex flex-col gap-4">
              <Card>
                <h3 className="mb-2 flex items-center gap-2 font-display font-semibold text-stone-900 dark:text-stone-50">
                  <ShieldCheck size={16} className="text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                  Privacy guarantee
                </h3>
                <p className="text-sm text-stone-700 dark:text-stone-200">{publicRecordsList.length} public rows included.</p>
                <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                  {privateCount} private row{privateCount === 1 ? '' : 's'} excluded — never shown in stories, never sent to AI, and never encoded into share links.
                </p>
              </Card>

              {stories.length > 0 && (
                <Card>
                  <h3 className="mb-2 font-display font-semibold text-stone-900 dark:text-stone-50">Saved stories</h3>
                  <ul className="space-y-2">
                    {stories.map((s, i) => (
                      <li key={`${s.createdAt}-${i}`} className="flex items-start gap-2 rounded-xl bg-stone-50 p-2 text-xs dark:bg-stone-900/50">
                        <button
                          type="button"
                          className="flex-1 text-left"
                          onClick={() => { setCurrentStory(s); setBlocked(null); }}
                        >
                          <span className="block font-medium text-stone-800 dark:text-stone-100">{s.title}</span>
                          <span className="text-stone-500 dark:text-stone-400">
                            {s.tone} · {new Date(s.createdAt).toLocaleDateString()}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setStories(stories.filter((_, j) => j !== i))}
                          aria-label={`Delete story ${s.title}`}
                          className="text-stone-500 hover:text-rose-600"
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>
          </div>
        </section>
      )}

      {drawer.drawer}
    </div>
  );
}

function ActionColumn({
  title,
  tone,
  icon,
  items,
  onOpen,
  recordById,
  privacyMode,
}: {
  title: string;
  tone: 'red' | 'green' | 'blue';
  icon: React.ReactNode;
  items: PlanActionItem[];
  onOpen: (r: import('../lib/types').YearRecord) => void;
  recordById: ReadonlyMap<string, import('../lib/types').YearRecord>;
  privacyMode: import('../lib/types').PrivacyMode;
}) {
  const borderTone = {
    red: 'border-rose-200 dark:border-rose-900/60',
    green: 'border-emerald-200 dark:border-emerald-900/60',
    blue: 'border-sky-200 dark:border-sky-900/60',
  }[tone];

  return (
    <Card className={`flex flex-col gap-3 ${borderTone}`}>
      <h3 className="flex items-center gap-2 font-display text-base font-semibold text-stone-900 dark:text-stone-50">
        {icon}
        {title}
      </h3>
      <ul className="space-y-3">
        {items.map((item) => {
          const ev = filterEvidenceIds(item.evidence, recordById, privacyMode);
          return (
            <li key={item.title} className="rounded-xl bg-stone-50 p-3 text-sm dark:bg-stone-900/60">
              <p className="font-semibold text-stone-900 dark:text-stone-100">{item.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-stone-600 dark:text-stone-300">{item.detail}</p>
              <p className="mt-1.5 text-[11px] font-medium text-primary-700 dark:text-primary-300">
                Insight: {item.insightTitle}
              </p>
              {ev.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {ev.map((id) => (
                    <EvidenceChip key={id} id={id} showRow onOpen={onOpen} />
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

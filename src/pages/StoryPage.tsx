import { useState } from 'react';
import { BookOpen, Copy, Download, Printer, Link2, Trash2, AlertTriangle, ShieldCheck } from 'lucide-react';
import { useStore } from '../store/store';
import { Card, Button, EmptyState, Spinner } from '../components/ui';
import { useToasts, ToastViewport } from '../components/toast';
import { leakGuard, publicRecords } from '../lib/privacy';
import { encodeStory } from '../lib/share';
import { claudeStory } from '../lib/claude';
import { monthlyStats, computeDrainScores, isTurningRecord } from '../lib/stats';
import { monthFullName } from '../lib/dates';
import type { StoryResult, Tone, YearRecord } from '../lib/types';

const TONES: { id: Tone; label: string }[] = [
  { id: 'warm', label: 'Warm' },
  { id: 'professional', label: 'Professional' },
  { id: 'playful', label: 'Playful' },
];

export default function StoryPage() {
  const { records, stories, setStories } = useStore();
  const { toasts, push, dismiss } = useToasts();
  const [tone, setTone] = useState<Tone>('warm');
  const [loading, setLoading] = useState(false);
  const [current, setCurrent] = useState<StoryResult | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);

  const public_ = publicRecords(records);
  const privateCount = records.length - public_.length;

  const generate = async () => {
    setLoading(true);
    setBlocked(null);
    try {
      let story: StoryResult;
      const key = localStorage.getItem('yw:anthropic_key');
      if (key) {
        const model = localStorage.getItem('yw:anthropic_model') ?? 'claude-sonnet-5-5';
        try {
          story = await claudeStory({ key, model }, records, tone);
        } catch {
          push('info', 'Claude call failed — using the Local engine.');
          story = localStory(public_, tone);
        }
      } else {
        story = localStory(public_, tone);
      }
      const leak = leakGuard(story.body, records);
      if (leak) {
        setBlocked(leak);
        return;
      }
      setCurrent(story);
      setStories([{ ...story }, ...stories].slice(0, 20));
      push('success', 'Story created. Private records were excluded.');
    } catch (e) {
      push('error', e instanceof Error ? e.message : 'Something went wrong creating the story.');
    } finally {
      setLoading(false);
    }
  };

  const shareLink = async () => {
    if (!current) return;
    try {
      const data = await encodeStory(current);
      const url = `${window.location.origin}${window.location.pathname}#/share/${data}`;
      await navigator.clipboard.writeText(url);
      push('success', 'Share link copied. It works in a logged-out window.');
    } catch {
      push('error', 'Could not create the share link.');
    }
  };

  const downloadHtml = () => {
    if (!current) return;
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(current.title)}</title><style>body{font-family:Georgia,serif;max-width:680px;margin:2rem auto;padding:0 1rem;line-height:1.6}h1{font-size:1.8rem}</style></head><body><h1>${esc(current.title)}</h1>${current.body.split(/\n\n+/).map((p) => `<p>${esc(p)}</p>`).join('')}<hr><p><small>Made with YearWise · ${new Date(current.createdAt).toLocaleDateString()}</small></p></body></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'yearwise-story.html';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (records.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <h2 className="font-display text-2xl font-bold">5 · Year-in-review story</h2>
        <EmptyState title="No data yet" body="Add records on the Data & Privacy page first." />
        <ToastViewport toasts={toasts} dismiss={dismiss} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="font-display text-2xl font-bold">5 · Year-in-review story</h2>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          A shareable story of your year — private rows never reach it.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <div className="flex flex-col gap-4">
          <Card>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-stone-700 dark:text-stone-300">Tone:</span>
              {TONES.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTone(t.id)}
                  aria-pressed={tone === t.id}
                  className={`rounded-full px-3 py-1 text-sm transition-colors ${tone === t.id ? 'bg-primary-600 text-white' : 'border border-stone-300 text-stone-600 hover:bg-stone-50 dark:border-stone-600 dark:text-stone-300 dark:hover:bg-stone-700'}`}
                >
                  {t.label}
                </button>
              ))}
              <Button onClick={generate} disabled={loading} className="ml-auto">
                <BookOpen size={15} aria-hidden="true" />
                {current ? 'Regenerate story' : 'Create my story'}
              </Button>
            </div>
          </Card>

          {loading && <Spinner label="Writing your story" />}

          {blocked && (
            <Card className="border-rose-300 dark:border-rose-700">
              <p className="flex items-start gap-2 text-sm text-rose-700 dark:text-rose-300" role="alert">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                Blocked: the story may contain private content (near a record starting "{blocked.slice(0, 40)}…"). Regenerate to try again.
              </p>
              <Button variant="outline" onClick={generate} className="mt-3">Regenerate</Button>
            </Card>
          )}

          {current && !blocked && (
            <Card>
              <h3 className="font-display text-xl font-bold">{current.title}</h3>
              <p className="mt-3 whitespace-pre-wrap text-[15px] leading-relaxed text-stone-700 dark:text-stone-200">{current.body}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="outline" onClick={shareLink}><Link2 size={14} aria-hidden="true" /> Copy link</Button>
                <Button variant="outline" onClick={downloadHtml}><Download size={14} aria-hidden="true" /> Download as HTML</Button>
                <Button variant="outline" onClick={() => { navigator.clipboard.writeText(current.body).then(() => push('success', 'Story text copied.')); }}><Copy size={14} aria-hidden="true" /> Copy text</Button>
                <Button variant="outline" onClick={() => window.print()}><Printer size={14} aria-hidden="true" /> Print / Save as PDF</Button>
              </div>
            </Card>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <Card>
            <h3 className="mb-2 flex items-center gap-2 font-display font-semibold">
              <ShieldCheck size={16} className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" /> What is included
            </h3>
            <p className="text-sm text-stone-600 dark:text-stone-300">{public_.length} public records used.</p>
            <p className="text-sm text-stone-500 dark:text-stone-400">{privateCount} private records excluded (never shown, never sent to any AI, never in share links).</p>
          </Card>

          {stories.length > 0 && (
            <Card>
              <h3 className="mb-2 font-display font-semibold">Previous stories</h3>
              <ul className="space-y-2">
                {stories.map((s, i) => (
                  <li key={i} className="flex items-start gap-2 rounded-xl bg-stone-50 p-2 text-xs dark:bg-stone-900/50">
                    <button className="flex-1 text-left" onClick={() => { setCurrent(s); setBlocked(null); }}>
                      <span className="block font-medium text-stone-700 dark:text-stone-200">{s.title}</span>
                      <span className="text-stone-400">{new Date(s.createdAt).toLocaleString()}</span>
                    </button>
                    <button
                      onClick={() => setStories(stories.filter((_, j) => j !== i))}
                      aria-label={`Delete story ${s.title}`}
                      className="text-stone-400 hover:text-rose-500"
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
      <ToastViewport toasts={toasts} dismiss={dismiss} />
    </div>
  );
}

// local template story from public records only
function localStory(publicRecordsList: YearRecord[], tone: Tone): StoryResult {
  const stats = monthlyStats(publicRecordsList);
  computeDrainScores(stats);
  const moodMonths = stats.filter((s) => s.avgMood != null);
  const best = moodMonths.slice().sort((a, b) => (b.avgMood ?? 0) - (a.avgMood ?? 0))[0];
  const hardest = moodMonths.slice().sort((a, b) => (a.avgMood ?? 5) - (b.avgMood ?? 5))[0];
  const turning = publicRecordsList.filter(isTurningRecord).slice(0, 3);
  const highlights = publicRecordsList
    .filter((r) => (r.mood ?? 0) >= 4 || /win|award|promot|finish|launch|complete/i.test(r.description))
    .slice(0, 5);

  const openers = {
    warm: 'If this year had a texture, it would be woven from small, ordinary days — with a few bright threads running through.',
    professional: 'This year, in summary: steady work, measurable progress, and a few clear inflection points.',
    playful: 'Another trip around the sun, another 300-odd entries in a spreadsheet about my own life. Worth it.',
  };

  const body = [
    openers[tone],
    `The data covers ${publicRecordsList.length} moments I chose to write down.`,
    '',
    'Highlights',
    highlights.length > 0
      ? highlights.map((h) => `• ${h.date.slice(5)}: ${h.description.slice(0, 100)}`).join('\n')
      : 'The records hold more ordinary days than trophy moments — and that is its own kind of good.',
    '',
    'The turning point',
    turning.length > 0
      ? turning.map((t) => `${t.date}: ${t.description.slice(0, 120)}`).join('\n')
      : 'No single dramatic pivot shows up — more of a slow drift toward better.',
    '',
    'What I learned',
    best && hardest
      ? `${monthFullName(best.month)} was my brightest month and ${monthFullName(hardest.month)} was the hardest. The difference was mostly sleep and how much I had packed in.`
      : 'Patterns need more data — next year, write more down.',
    '',
    'Looking ahead',
    'Keep what worked, cut what drained, and leave more white space in the calendar than feels comfortable.',
  ].join('\n');

  return {
    title: tone === 'playful' ? 'My Year, According to My Own Logs' : tone === 'professional' ? 'A Year in Review' : 'The Year, Honestly',
    body,
    createdAt: Date.now(),
    tone,
    publicCount: publicRecordsList.length,
    privateCount: 0,
    engine: 'local',
  };
}



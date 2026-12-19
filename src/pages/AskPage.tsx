import { useState, useEffect } from 'react';
import { Send, Trash2, Undo2 } from 'lucide-react';
import { useStore } from '../store/store';
import { Card, Button, Badge, Spinner } from '../components/ui';
import { useToasts, ToastViewport } from '../components/toast';
import { localAnswer, applyDrainExclusions } from '../lib/localEngine';
import { claudeChat } from '../lib/claude';
import { EvidenceChip, setRecordRegistry, useRecordDrawer } from '../components/RecordDrawer';
import type { ChatTurn } from '../lib/types';

const SUGGESTIONS = [
  'Which months drained me most, and why?',
  'What changed after August?',
  'Where is my evidence too thin?',
  'What am I not noticing about my spending?',
  'When did I sleep best and why?',
];

export default function AskPage() {
  const { records, corrections, setCorrections, chat, setChat, lastQuestion, setLastQuestion } = useStore();
  const { toasts, push, dismiss } = useToasts();
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [correctionText, setCorrectionText] = useState('');
  const [compare, setCompare] = useState<{ before: string; after: string } | null>(null);
  const [rerunNote, setRerunNote] = useState('');
  const drawer = useRecordDrawer();
  setRecordRegistry(records);

  useEffect(() => {
    const el = document.getElementById('chat-bottom');
    el?.scrollIntoView({ behavior: 'smooth' });
  }, [chat.length, busy]);

  const answer = async (q: string, chatBefore: ChatTurn[]): Promise<ChatTurn> => {
    const key = localStorage.getItem('yw:anthropic_key');
    if (key) {
      const model = localStorage.getItem('yw:anthropic_model') ?? 'claude-sonnet-5-5';
      try {
        const { text, evidence } = await claudeChat({ key, model }, records, corrections, chatBefore, q);
        return { role: 'assistant', text, evidence, engine: 'claude', ts: Date.now() };
      } catch (e) {
        push('info', 'Claude call failed — using the Local engine for this answer.');
      }
    }
    const { text, evidence } = localAnswer(q, { records, corrections });
    return { role: 'assistant', text, evidence, engine: 'local', ts: Date.now() };
  };

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setQuestion('');
    const before: ChatTurn[] = [...chat, { role: 'user', text: trimmed, ts: Date.now() }];
    setChat(before);
    setLastQuestion(trimmed);
    try {
      const a = await answer(trimmed, chat);
      setChat([...before, a]);
    } catch (e) {
      push('error', e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const rerunWithCorrection = async () => {
    if (!lastQuestion) return;
    setBusy(true);
    setCompare(null);
    const prevAnswer = [...chat].reverse().find((t) => t.role === 'assistant' && t.text);
    const before = prevAnswer?.text ?? '';
    // recompute with corrections applied (they are already in the store)
    const a = await answer(lastQuestion, chat.filter((t, i, arr) => !(i === arr.length - 1 && t.role === 'assistant')));
    setChat([...chat.filter((t, i, arr) => !(i === arr.length - 1 && t.role === 'assistant')), { role: 'user', text: `(re-run) ${lastQuestion}`, ts: Date.now() }, a]);
    setCompare({ before: before.slice(0, 400), after: a.text.slice(0, 400) });
    const { excluded } = applyDrainExclusions(records, corrections);
    setRerunNote(excluded.length > 0
      ? `${excluded.length} record${excluded.length === 1 ? '' : 's'} excluded by your correction: ${excluded.slice(0, 8).map((r) => r.id).join(', ')}${excluded.length > 8 ? '…' : ''}`
      : 'Your correction was saved. It could not be applied automatically to the scoring — it is included as context for future answers.');
    setBusy(false);
  };

  const saveCorrection = () => {
    const t = correctionText.trim();
    if (!t) return;
    setCorrections([...corrections, { id: `C${Date.now()}`, text: t, createdAt: Date.now() }]);
    setCorrectionText('');
    push('success', 'Correction saved. Re-run your last question to see the effect.');
  };

  if (records.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <h2 className="font-display text-2xl font-bold">3 · Ask & Challenge</h2>
        <p className="text-sm text-stone-500 dark:text-stone-400">Add records on the Data & Privacy page first, then ask questions about your year here.</p>
        <ToastViewport toasts={toasts} dismiss={dismiss} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="font-display text-2xl font-bold">3 · Ask & Challenge</h2>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          Ask anything about your year. Every answer shows its evidence. Disagree? Add a correction and re-run.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        {/* Chat column */}
        <Card className="flex min-h-[400px] flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto">
            {chat.length === 0 && !busy && (
              <div className="flex flex-wrap gap-2 pt-4">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => ask(s)} className="rounded-full border border-stone-300 px-3 py-1.5 text-xs text-stone-600 transition-colors hover:border-primary-500 hover:bg-primary-50 dark:border-stone-600 dark:text-stone-300 dark:hover:bg-primary-900/30">
                    {s}
                  </button>
                ))}
              </div>
            )}
            {chat.map((t, i) => (
              <div key={i} className={`flex ${t.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${t.role === 'user' ? 'bg-primary-600 text-white' : 'bg-stone-100 text-stone-800 dark:bg-stone-700 dark:text-stone-100'}`}>
                  <p className="whitespace-pre-wrap leading-relaxed">{t.text}</p>
                  {t.evidence && t.evidence.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-stone-500 dark:text-stone-400">Evidence:</span>
                      {t.evidence.map((id) => <EvidenceChip key={id} id={id} onOpen={drawer.open} />)}
                    </div>
                  )}
                  {t.role === 'assistant' && t.engine && (
                    <p className="mt-1.5 text-[10px] uppercase tracking-wide text-stone-400">
                      {t.engine === 'claude' ? 'Claude' : 'Local engine'}
                    </p>
                  )}
                </div>
              </div>
            ))}
            {busy && <Spinner label="Thinking" />}
            <div id="chat-bottom" />
          </div>
          <form
            onSubmit={(e) => { e.preventDefault(); ask(question); }}
            className="mt-4 flex gap-2 border-t border-stone-200 pt-4 dark:border-stone-700"
          >
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about your year…"
              aria-label="Your question"
              className="flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-700"
            />
            <Button type="submit" disabled={busy || !question.trim()} aria-label="Send question">
              <Send size={16} aria-hidden="true" />
            </Button>
            {chat.length > 0 && (
              <Button variant="ghost" onClick={() => setChat([])} aria-label="Clear chat"><Trash2 size={16} aria-hidden="true" /> Clear</Button>
            )}
          </form>
        </Card>

        {/* Challenge column */}
        <Card className="flex flex-col gap-3">
          <h3 className="font-display font-semibold">Challenge</h3>
          <label htmlFor="correction" className="text-sm text-stone-600 dark:text-stone-300">
            Tell me what I got wrong or add context
          </label>
          <textarea
            id="correction"
            value={correctionText}
            onChange={(e) => setCorrectionText(e.target.value)}
            rows={3}
            placeholder="e.g. March 22-24 was my cousin's wedding in Jaipur, not work stress"
            className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-700"
          />
          <Button onClick={saveCorrection} disabled={!correctionText.trim()}>Save correction</Button>

          {corrections.length > 0 && (
            <ul className="space-y-2">
              {corrections.map((c) => (
                <li key={c.id} className="flex items-start gap-2 rounded-xl bg-stone-50 p-2 text-xs dark:bg-stone-900/50">
                  <span className="flex-1 text-stone-600 dark:text-stone-300">{c.text}</span>
                  <button
                    onClick={() => setCorrections(corrections.filter((x) => x.id !== c.id))}
                    aria-label="Delete correction"
                    className="text-stone-400 hover:text-rose-500"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {lastQuestion && (
            <Button variant="outline" onClick={rerunWithCorrection} disabled={busy}>
              <Undo2 size={14} aria-hidden="true" /> Re-run last question with this correction
            </Button>
          )}
          {rerunNote && <p className="text-xs text-stone-500 dark:text-stone-400">{rerunNote}</p>}
          {compare && (
            <div className="space-y-2 rounded-xl border border-stone-200 p-3 text-xs dark:border-stone-700">
              <div>
                <Badge tone="neutral">Before</Badge>
                <p className="mt-1 whitespace-pre-wrap text-stone-500 dark:text-stone-400">{compare.before}</p>
              </div>
              <div>
                <Badge tone="green">After</Badge>
                <p className="mt-1 whitespace-pre-wrap text-stone-700 dark:text-stone-200">{compare.after}</p>
              </div>
            </div>
          )}
        </Card>
      </div>

      {drawer.drawer}
      <ToastViewport toasts={toasts} dismiss={dismiss} />
    </div>
  );
}

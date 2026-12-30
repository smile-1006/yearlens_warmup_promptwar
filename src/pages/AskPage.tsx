import { useState, useEffect, useRef, useMemo } from 'react';
import { Send, Trash2, Undo2, ShieldCheck, FileSpreadsheet } from 'lucide-react';
import { useStore } from '../store/store';
import { Card, Button, Badge, Spinner, EmptyState } from '../components/ui';
import { useToast } from '../components/toast';
import {
  applyDrainExclusions,
  getDatasetSuggestions,
  answerDatasetQuestion,
} from '../lib/localEngine';
import { streamClaudeChat, isAiConfigured } from '../lib/claude';
import { getClaudeKey, getClaudeModel, loadJSON } from '../lib/storage';
import { minimizeForAI } from '../lib/piiFilter';
import { filterEvidenceIds } from '../lib/privacy';
import { EvidenceChip, useRecordDrawer } from '../components/RecordDrawer';
import type { ChatTurn } from '../lib/types';

export default function AskPage() {
  const {
    visibleRecords,
    recordById,
    privacyMode,
    privateCount,
    corrections,
    setCorrections,
    chat,
    setChat,
    lastQuestion,
    setLastQuestion,
    activeDataset,
    categoryMappingRules,
    dataDictionary,
  } = useStore();
  const { push } = useToast();
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [correctionText, setCorrectionText] = useState('');
  const [compare, setCompare] = useState<{ before: string; after: string } | null>(null);
  const [rerunNote, setRerunNote] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const correctionRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const drawer = useRecordDrawer();
  const suggestions = useMemo(
    () => getDatasetSuggestions(activeDataset, visibleRecords),
    [activeDataset, visibleRecords]
  );

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const isShareable = privacyMode === 'shareable';
  const privacySummary = useMemo(() => {
    const allowPrivate = loadJSON<boolean>('allowPrivateAI', false);
    const { privateDropped, maskedTotal } = minimizeForAI(visibleRecords, question, allowPrivate);
    return { privateDropped, maskedTotal };
  }, [visibleRecords, question]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chat.length, busy]);

  const answer = async (q: string, chatBefore: ChatTurn[]): Promise<ChatTurn> => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const isMeta = activeDataset?.kind === 'mapping' || activeDataset?.kind === 'dictionary';

    if (isAiConfigured() && !isMeta) {
      setStreamingText('');
      try {
        const { text, evidence } = await streamClaudeChat(
          { key: getClaudeKey(), model: getClaudeModel() },
          visibleRecords,
          corrections,
          chatBefore,
          q,
          (partial) => setStreamingText(partial),
          controller.signal
        );
        setStreamingText('');
        return { role: 'assistant', text, evidence, engine: 'claude', ts: Date.now() };
      } catch (e) {
        setStreamingText('');
        if (e instanceof Error && e.name === 'AbortError') throw e;
        push('info', 'Gemini call failed — using the Local engine for this answer.');
      }
    }
    const { text, evidence } = answerDatasetQuestion(
      q,
      activeDataset,
      visibleRecords,
      corrections,
      categoryMappingRules,
      dataDictionary
    );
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
    const trimmedHistory = chat.filter((_, i, arr) => !(i === arr.length - 1 && arr[i].role === 'assistant'));
    const a = await answer(lastQuestion, trimmedHistory);
    setChat([...trimmedHistory, { role: 'user', text: `(re-run) ${lastQuestion}`, ts: Date.now() }, a]);
    setCompare({ before: before.slice(0, 400), after: a.text.slice(0, 400) });
    const { excluded } = applyDrainExclusions(visibleRecords, corrections);
    setRerunNote(
      excluded.length > 0
        ? `${excluded.length} row${excluded.length === 1 ? '' : 's'} excluded by your correction: ${excluded.slice(0, 8).map((r) => r.id).join(', ')}${excluded.length > 8 ? '…' : ''}`
        : 'Your correction was saved and will be included as context for future answers.'
    );
    setBusy(false);
  };

  const saveCorrection = () => {
    const t = correctionText.trim();
    if (!t) return;
    setCorrections([...corrections, { id: `C${Date.now()}`, text: t, createdAt: Date.now() }]);
    setCorrectionText('');
    push('success', 'Correction saved. Re-run your last question to see the effect.');
  };

  const disagreeAndRerun = () => {
    correctionRef.current?.focus();
    if (correctionText.trim()) {
      saveCorrection();
    }
    if (lastQuestion && (correctionText.trim() || corrections.length > 0)) {
      void rerunWithCorrection();
    }
  };

  const isMetaDataset = activeDataset?.kind === 'mapping' || activeDataset?.kind === 'dictionary';
  if (visibleRecords.length === 0 && !isMetaDataset) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="font-display text-2xl font-bold">Ask &amp; Challenge</h1>
        <EmptyState
          title="No data yet"
          body="Add records on the Data Ledger page first, then ask questions about your year here."
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-50">Ask &amp; Challenge</h1>
            {activeDataset && (
              <Badge tone="blue">
                <FileSpreadsheet size={12} aria-hidden="true" />
                {activeDataset.filename}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">
            Ask anything about {activeDataset?.filename ?? 'your year'}. Answers cite CSV row evidence when available.
          </p>
          {!isMetaDataset && (
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400" aria-live="polite">
              Privacy filter on: {privacySummary.privateDropped} rows excluded, {privacySummary.maskedTotal} details masked before sending to Gemini
            </p>
          )}
        </div>
        {isShareable && (
          <Badge tone="green">
            <ShieldCheck size={12} aria-hidden="true" />
            {privateCount} private row{privateCount === 1 ? '' : 's'} excluded
          </Badge>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card className="flex min-h-[420px] flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto" aria-live="polite">
            {chat.length === 0 && !busy && (
              <div className="flex flex-wrap gap-2 pt-2">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => ask(s)}
                    className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:border-primary-500 hover:bg-primary-50 dark:border-stone-600 dark:text-stone-200 dark:hover:bg-primary-900/30"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
            {chat.map((t, i) => {
              const ev = t.evidence ? filterEvidenceIds(t.evidence, recordById, privacyMode) : [];
              return (
                <div key={`${t.ts}-${i}`} className={`flex ${t.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
                      t.role === 'user'
                        ? 'bg-primary-600 text-white'
                        : 'bg-stone-100 text-stone-800 dark:bg-stone-700 dark:text-stone-100'
                    }`}
                  >
                    <p className="whitespace-pre-wrap leading-relaxed">{t.text}</p>
                    {ev.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-stone-600 dark:text-stone-300">Evidence:</span>
                        {ev.map((id) => (
                          <EvidenceChip key={id} id={id} showRow onOpen={drawer.open} />
                        ))}
                      </div>
                    )}
                    {t.role === 'assistant' && t.engine && (
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <p className="text-[10px] font-medium uppercase tracking-wide text-stone-500 dark:text-stone-300">
                          {t.engine === 'claude' ? 'Gemini' : 'Local engine'}
                        </p>
                        {lastQuestion && (
                          <button
                            type="button"
                            onClick={disagreeAndRerun}
                            className="text-[11px] font-medium text-primary-700 underline hover:text-primary-900 dark:text-primary-300"
                          >
                            I disagree
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {busy && streamingText && (
              <div className="flex justify-start">
                <div className="max-w-[85%] rounded-2xl bg-stone-100 px-4 py-2.5 text-sm text-stone-800 dark:bg-stone-700 dark:text-stone-100">
                  <p className="whitespace-pre-wrap leading-relaxed">{streamingText}</p>
                  <p className="mt-1 text-[10px] font-medium uppercase tracking-wide text-stone-500">Streaming…</p>
                </div>
              </div>
            )}
            {busy && !streamingText && <Spinner label="Thinking" />}
            {busy && (
              <div className="flex justify-start">
                <Button variant="ghost" onClick={() => abortRef.current?.abort()}>
                  Cancel
                </Button>
              </div>
            )}
            <div ref={bottomRef} />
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
            <Button type="submit" disabled={busy || !question.trim()} aria-busy={busy} aria-label="Send question">
              <Send size={16} aria-hidden="true" />
            </Button>
            {chat.length > 0 && (
              <Button variant="ghost" onClick={() => setChat([])} aria-label="Clear chat">
                <Trash2 size={16} aria-hidden="true" /> Clear
              </Button>
            )}
          </form>
        </Card>

        <Card className="flex flex-col gap-3">
          <h2 className="font-display font-semibold text-stone-900 dark:text-stone-50">Challenge</h2>
          <label htmlFor="correction" className="text-sm text-stone-600 dark:text-stone-300">
            Add context or challenge a conclusion
          </label>
          <textarea
            ref={correctionRef}
            id="correction"
            value={correctionText}
            onChange={(e) => setCorrectionText(e.target.value)}
            rows={3}
            placeholder="e.g. March 22-24 was my cousin's wedding, not work stress"
            className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-700"
          />
          <Button onClick={saveCorrection} disabled={!correctionText.trim()}>
            Save correction
          </Button>

          {corrections.length > 0 && (
            <ul className="space-y-2">
              {corrections.map((c) => (
                <li key={c.id} className="flex items-start gap-2 rounded-xl bg-stone-50 p-2 text-xs dark:bg-stone-900/50">
                  <span className="flex-1 text-stone-700 dark:text-stone-200">{c.text}</span>
                  <button
                    type="button"
                    onClick={() => setCorrections(corrections.filter((x) => x.id !== c.id))}
                    aria-label="Delete correction"
                    className="text-stone-500 hover:text-rose-600"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {lastQuestion && (
            <Button variant="outline" onClick={rerunWithCorrection} disabled={busy}>
              <Undo2 size={14} aria-hidden="true" /> Re-run last question
            </Button>
          )}
          {rerunNote && <p className="text-xs text-stone-600 dark:text-stone-400">{rerunNote}</p>}
          {compare && (
            <div className="space-y-2 rounded-xl border border-stone-200 p-3 text-xs dark:border-stone-700">
              <div>
                <Badge tone="neutral">Before</Badge>
                <p className="mt-1 whitespace-pre-wrap text-stone-600 dark:text-stone-400">{compare.before}</p>
              </div>
              <div>
                <Badge tone="green">After</Badge>
                <p className="mt-1 whitespace-pre-wrap text-stone-800 dark:text-stone-100">{compare.after}</p>
              </div>
            </div>
          )}
        </Card>
      </div>

      {drawer.drawer}
    </div>
  );
}

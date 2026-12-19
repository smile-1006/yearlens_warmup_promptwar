import { useRef, useState, useMemo, useCallback } from 'react';
import { Upload, Download, Lock, LockOpen, Trash2, FileText, Search } from 'lucide-react';
import { useStore } from '../store/store';
import { Card, Button, Badge, EmptyState, Spinner } from '../components/ui';
import { parseCsv } from '../lib/csv';
import { parseJournal, parseIcs } from '../lib/files';
import { monthLabel } from '../lib/dates';
import { useToasts, ToastViewport } from '../components/toast';
import { setRecordRegistry, useRecordDrawer } from '../components/RecordDrawer';
import type { YearRecord } from '../lib/types';

const PAGE = 50;

export default function DataPage() {
  const { records, setRecords } = useStore();
  const { toasts, push, dismiss } = useToasts();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [fSource, setFSource] = useState('');
  const [fCategory, setFCategory] = useState('');
  const [fMonth, setFMonth] = useState('');
  const [fPrivacy, setFPrivacy] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const drawer = useRecordDrawer();

  setRecordRegistry(records);

  const sources = useMemo(() => [...new Set(records.map((r) => r.source))].sort(), [records]);
  const categories = useMemo(() => [...new Set(records.map((r) => r.category))].sort(), [records]);
  const months = useMemo(() => [...new Set(records.map((r) => r.date.slice(0, 7)))].sort(), [records]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return records.filter((r) =>
      (q === '' || r.description.toLowerCase().includes(q) || r.id.toLowerCase() === q) &&
      (fSource === '' || r.source === fSource) &&
      (fCategory === '' || r.category === fCategory) &&
      (fMonth === '' || r.date.startsWith(fMonth)) &&
      (fPrivacy === '' || (fPrivacy === 'private' ? r.private : !r.private))
    );
  }, [records, search, fSource, fCategory, fMonth, fPrivacy]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE));
  const pageRows = filtered.slice(page * PAGE, page * PAGE + PAGE);
  const privateCount = records.filter((r) => r.private).length;

  const ingest = useCallback(async (file: File) => {
    const text = await file.text();
    const name = file.name;
    let parsed;
    const lower = name.toLowerCase();
    if (lower.endsWith('.ics')) parsed = { records: parseIcs(text, name), added: 0, skipped: 0, badDates: 0, detectedHeaders: null };
    else if (lower.endsWith('.txt') || lower.endsWith('.md')) parsed = { records: parseJournal(text, name), added: 0, skipped: 0, badDates: 0, detectedHeaders: null };
    else if (lower.endsWith('.csv')) parsed = parseCsv(text, name);
    else { push('error', 'Unsupported file type. Use .csv, .txt, .md or .ics.'); return; }

    if (parsed.error === 'no-date-column') {
      push('error', `No date column found. Detected headers: ${parsed.detectedHeaders?.join(', ')}`);
      return;
    }
    const newRecords = parsed.records;
    if (newRecords.length === 0) {
      push('error', 'No dated entries found in this file.');
      return;
    }
    // assign stable ids, dedupe against existing records too
    let nextId = records.length + 1;
    const existingKeys = new Set(records.map((r) => `${r.date}||${r.description.toLowerCase()}`));
    const added: YearRecord[] = [];
    let skipped = 0;
    for (const r of newRecords) {
      const key = `${r.date}||${r.description.toLowerCase()}`;
      if (existingKeys.has(key)) { skipped++; continue; }
      existingKeys.add(key);
      added.push({ ...r, id: `E${nextId++}` });
    }
    // renumber all records in file order for stability
    const all = [...records, ...added].map((r, i) => ({ ...r, id: `E${i + 1}` }));
    setRecords(all);
    const badDates = 'badDates' in parsed ? parsed.badDates : 0;
    push('success', `Added ${added.length}, skipped ${skipped} duplicates, ${badDates} rows had bad dates`);
    setPage(0);
  }, [records, setRecords, push]);

  const loadSample = async () => {
    try {
      const res = await fetch('sample/yearwise_sample_2026.csv');
      if (!res.ok) throw new Error(String(res.status));
      const text = await res.text();
      await ingest(new File([text], 'yearwise_sample_2026.csv', { type: 'text/csv' }));
    } catch {
      push('error', 'Could not load the sample file. Make sure public/sample/yearwise_sample_2026.csv exists.');
    }
  };

  const togglePrivate = (id: string) => {
    setRecords(records.map((r) => (r.id === id ? { ...r, private: !r.private } : r)));
  };

  const bulkPrivacy = (mode: 'file' | 'source' | 'category' | 'selected', makePrivate: boolean) => {
    let targets: Set<string>;
    if (mode === 'file') {
      const f = window.prompt('Make all records from which file private/public? Enter the file name exactly:');
      if (!f) return;
      targets = new Set(records.filter((r) => r.file === f).map((r) => r.id));
    } else if (mode === 'source') {
      const s = window.prompt('Which source? (e.g. journal, expense)');
      if (!s) return;
      targets = new Set(records.filter((r) => r.source === s).map((r) => r.id));
    } else if (mode === 'category') {
      const c = window.prompt('Which category?');
      if (!c) return;
      targets = new Set(records.filter((r) => r.category === c).map((r) => r.id));
    } else {
      if (selected.size === 0) { push('info', 'Select rows first using their checkboxes.'); return; }
      targets = new Set(selected);
    }
    setRecords(records.map((r) => (targets.has(r.id) ? { ...r, private: makePrivate } : r)));
    push('success', `${targets.size} records marked ${makePrivate ? 'private' : 'public'}.`);
  };

  const deleteFile = () => {
    const f = window.prompt('Delete ALL records from which file? Enter the file name exactly:');
    if (!f) return;
    const left = records.filter((r) => r.file !== f);
    const removed = records.length - left.length;
    if (removed === 0) { push('info', `No records found for file "${f}".`); return; }
    setRecords(left.map((r, i) => ({ ...r, id: `E${i + 1}` })));
    push('success', `Deleted ${removed} records from "${f}".`);
  };

  const saveEdit = (id: string) => {
    setRecords(records.map((r) => (r.id === id ? { ...r, description: editText } : r)));
    setEditingId(null);
  };

  if (records.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <Header />
        <UploadBox
          dragging={dragging} setDragging={setDragging}
          onFiles={(files) => files.forEach(ingest)}
          inputRef={inputRef}
          onLoadSample={loadSample}
        />
        <ToastViewport toasts={toasts} dismiss={dismiss} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Header />
      <UploadBox
        dragging={dragging} setDragging={setDragging}
        onFiles={(files) => files.forEach(ingest)}
        inputRef={inputRef}
        onLoadSample={loadSample}
        compact
      />

      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-medium text-stone-700 dark:text-stone-200">
            {records.length} records, {privateCount} private
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => bulkPrivacy('source', true)}><Lock size={14} aria-hidden="true" /> Private by source</Button>
            <Button variant="outline" onClick={() => bulkPrivacy('category', true)}><Lock size={14} aria-hidden="true" /> Private by category</Button>
            <Button variant="outline" onClick={() => bulkPrivacy('selected', true)}><Lock size={14} aria-hidden="true" /> Private selected ({selected.size})</Button>
            <Button variant="outline" onClick={() => bulkPrivacy('selected', false)}><LockOpen size={14} aria-hidden="true" /> Make selected public</Button>
            <Button variant="danger" onClick={deleteFile}><Trash2 size={14} aria-hidden="true" /> Delete a file's records</Button>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" aria-hidden="true" />
            <input
              type="search"
              aria-label="Search records"
              placeholder="Search text or id…"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(0); }}
              className="w-full rounded-xl border border-stone-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-stone-600 dark:bg-stone-700"
            />
          </div>
          <select aria-label="Filter by source" value={fSource} onChange={(e) => { setFSource(e.target.value); setPage(0); }} className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-700">
            <option value="">All sources</option>
            {sources.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select aria-label="Filter by category" value={fCategory} onChange={(e) => { setFCategory(e.target.value); setPage(0); }} className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-700">
            <option value="">All categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select aria-label="Filter by month" value={fMonth} onChange={(e) => { setFMonth(e.target.value); setPage(0); }} className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-700">
            <option value="">All months</option>
            {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
          <select aria-label="Filter by privacy" value={fPrivacy} onChange={(e) => { setFPrivacy(e.target.value); setPage(0); }} className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-700">
            <option value="">Public + private</option>
            <option value="public">Public only</option>
            <option value="private">Private only</option>
          </select>
        </div>

        <div className="overflow-x-auto rounded-xl border border-stone-200 dark:border-stone-700">
          <table className="w-full text-left text-sm">
            <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500 dark:bg-stone-900/50 dark:text-stone-400">
              <tr>
                <th scope="col" className="px-3 py-2"><span className="sr-only">Select</span></th>
                <th scope="col" className="px-3 py-2">ID</th>
                <th scope="col" className="px-3 py-2">Date</th>
                <th scope="col" className="px-3 py-2">Source</th>
                <th scope="col" className="px-3 py-2">Category</th>
                <th scope="col" className="px-3 py-2">Description</th>
                <th scope="col" className="px-3 py-2">Details</th>
                <th scope="col" className="px-3 py-2">Privacy</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((r) => (
                <tr key={r.id} className={`border-t border-stone-100 dark:border-stone-700/60 ${r.private ? 'bg-stone-50/70 text-stone-400 dark:bg-stone-900/40 dark:text-stone-500' : ''}`}>
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      aria-label={`Select ${r.id}`}
                      checked={selected.has(r.id)}
                      onChange={(e) => {
                        const next = new Set(selected);
                        if (e.target.checked) next.add(r.id); else next.delete(r.id);
                        setSelected(next);
                      }}
                    />
                  </td>
                  <td className="px-3 py-2 font-mono text-xs">
                    <button className="text-primary-700 hover:underline dark:text-primary-400" onClick={() => drawer.open(r)}>{r.id}</button>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs">{r.date}</td>
                  <td className="px-3 py-2 text-xs">{r.source}</td>
                  <td className="px-3 py-2 text-xs">{r.category}</td>
                  <td className="max-w-xs px-3 py-2">
                    {editingId === r.id ? (
                      <div className="flex gap-1">
                        <input
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          aria-label="Edit description"
                          className="w-full rounded-lg border border-primary-400 px-2 py-1 text-xs dark:bg-stone-700"
                        />
                        <Button variant="ghost" onClick={() => saveEdit(r.id)}>Save</Button>
                      </div>
                    ) : (
                      <button
                        className="w-full truncate text-left hover:underline"
                        title={r.description}
                        onClick={() => drawer.open(r)}
                      >
                        {r.description || <em>(no text)</em>}
                      </button>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-stone-500 dark:text-stone-400">
                    {[r.hours != null && `${r.hours}h`, r.sleep_hours != null && `${r.sleep_hours}h sleep`, r.mood != null && `mood ${r.mood}`, r.spend_inr != null && `₹${r.spend_inr}`].filter(Boolean).join(' · ')}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => togglePrivate(r.id)}
                        aria-label={`${r.private ? 'Make public' : 'Make private'}: ${r.id}`}
                        className={`rounded-lg p-1.5 ${r.private ? 'text-amber-600 hover:bg-amber-50 dark:text-amber-400' : 'text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-700'}`}
                      >
                        {r.private ? <Lock size={16} aria-hidden="true" /> : <LockOpen size={16} aria-hidden="true" />}
                      </button>
                      <button
                        onClick={() => { setEditingId(r.id); setEditText(r.description); }}
                        aria-label={`Edit ${r.id}`}
                        className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-600 dark:hover:bg-stone-700"
                      >
                        <FileText size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex items-center justify-between text-sm">
          <p className="text-stone-500 dark:text-stone-400">
            Showing {page * PAGE + 1}–{Math.min(filtered.length, (page + 1) * PAGE)} of {filtered.length}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <Button variant="outline" disabled={page >= pageCount - 1} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        </div>
      </Card>
      {drawer.drawer}
      <ToastViewport toasts={toasts} dismiss={dismiss} />
    </div>
  );
}

function Header() {
  return (
    <div>
      <h2 className="font-display text-2xl font-bold">1 · Data & Privacy</h2>
      <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
        Upload journals, calendars, expense exports and logs. Mark anything private — private rows never reach the story or share links.
      </p>
    </div>
  );
}

function UploadBox({
  dragging, setDragging, onFiles, inputRef, onLoadSample, compact,
}: {
  dragging: boolean;
  setDragging: (v: boolean) => void;
  onFiles: (files: File[]) => void;
  inputRef: React.RefObject<HTMLInputElement>;
  onLoadSample: () => void;
  compact?: boolean;
}) {
  return (
    <Card className={compact ? '' : 'border-primary-200 dark:border-primary-800'}>
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          onFiles([...e.dataTransfer.files]);
        }}
        className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${dragging ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20' : 'border-stone-300 dark:border-stone-600'}`}
      >
        <Upload size={24} className="mx-auto mb-2 text-stone-400" aria-hidden="true" />
        <p className="text-sm font-medium text-stone-700 dark:text-stone-200">Drag & drop files here</p>
        <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">.csv, .txt, .md (journal), .ics (calendar)</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button onClick={() => inputRef.current?.click()}>Choose files</Button>
          <Button variant="outline" onClick={onLoadSample}><Download size={14} aria-hidden="true" className="rotate-180" /> Load sample data</Button>
          <a
            href="sample/yearwise_sample_2026.csv"
            download="yearwise_sample_2026.csv"
            className="inline-flex items-center gap-2 rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-600 dark:text-stone-200 dark:hover:bg-stone-700"
          >
            <Download size={14} aria-hidden="true" /> Download sample CSV
          </a>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.txt,.md,.ics"
          multiple
          className="sr-only"
          aria-label="Upload data files"
          onChange={(e) => {
            onFiles([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
      </div>
    </Card>
  );
}

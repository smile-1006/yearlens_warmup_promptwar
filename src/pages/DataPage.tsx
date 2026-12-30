import { useRef, useState, useMemo, useCallback, useDeferredValue, useEffect, memo } from 'react';
import {
  Upload,
  Download,
  Lock,
  LockOpen,
  Trash2,
  FileText,
  Search,
  ShieldCheck,
  FileSpreadsheet,
} from 'lucide-react';
import { useStore } from '../store/store';
import { Card, Button, Badge, Modal } from '../components/ui';
import { MappingDashboardView, DictionaryDashboardView } from '../components/CsvDashboardExtras';
import {
  exportRecordsCsv,
  MAX_CSV_BYTES,
  SAMPLE_CSV_FILENAME,
  getSampleCsvUrl,
  fetchSampleCsvText,
} from '../lib/csv';
import { parseCsvInWorker } from '../lib/csvWorkerClient';
import { parseJournal, parseIcs } from '../lib/files';
import { monthLabel } from '../lib/dates';
import { SEARCH_DEBOUNCE_MS } from '../lib/constants';
import { useToast } from '../components/toast';
import { useRecordDrawer } from '../components/RecordDrawer';
import type { YearRecord } from '../lib/types';

type BulkModalState =
  | null
  | { kind: 'source'; makePrivate: boolean }
  | { kind: 'category'; makePrivate: boolean }
  | { kind: 'deleteFile' };

export default function DataPage() {
  const {
    records,
    visibleRecords,
    privateCount,
    privacyMode,
    setRecords,
    addCsvDataset,
    categoryMappingRules,
    dataDictionary,
    activeDataset,
  } = useStore();
  const { push } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [pageSize, setPageSize] = useState<number>(0); // 0 = show all rows (all 318!)
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const deferredSearch = useDeferredValue(debouncedSearch);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [search]);
  const [fSource, setFSource] = useState('');
  const [fCategory, setFCategory] = useState('');
  const [fMonth, setFMonth] = useState('');
  const [fPrivacy, setFPrivacy] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [modal, setModal] = useState<BulkModalState>(null);
  const [modalValue, setModalValue] = useState('');
  const [parseProgress, setParseProgress] = useState<string | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const drawer = useRecordDrawer();

  const isShareable = privacyMode === 'shareable';

  const sources = useMemo(() => [...new Set(visibleRecords.map((r) => r.source))].sort(), [visibleRecords]);
  const categories = useMemo(() => [...new Set(visibleRecords.map((r) => r.category))].sort(), [visibleRecords]);
  const months = useMemo(() => [...new Set(visibleRecords.map((r) => r.date.slice(0, 7)))].sort(), [visibleRecords]);
  const files = useMemo(() => [...new Set(records.map((r) => r.file))].sort(), [records]);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return visibleRecords.filter((r) => {
      if (fSource && r.source !== fSource) return false;
      if (fCategory && r.category !== fCategory) return false;
      if (fMonth && !r.date.startsWith(fMonth)) return false;
      if (!isShareable && fPrivacy === 'private' && !r.private) return false;
      if (!isShareable && fPrivacy === 'public' && r.private) return false;
      if (!q) return true;
      const rowStr = r.csvRow != null ? `row ${r.csvRow} ${r.csvRow}` : '';
      return (
        r.description.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q) ||
        r.source.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        (r.project ?? '').toLowerCase().includes(q) ||
        (r.tags ?? '').toLowerCase().includes(q) ||
        r.date.includes(q) ||
        rowStr.includes(q)
      );
    });
  }, [visibleRecords, deferredSearch, fSource, fCategory, fMonth, fPrivacy, isShareable]);

  const effectivePageSize = pageSize === 0 ? Math.max(1, filtered.length) : pageSize;
  const pageCount = Math.max(1, Math.ceil(filtered.length / effectivePageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = useMemo(
    () =>
      pageSize === 0
        ? filtered
        : filtered.slice(safePage * effectivePageSize, safePage * effectivePageSize + effectivePageSize),
    [filtered, pageSize, safePage, effectivePageSize]
  );

  const ingest = useCallback(
    async (file: File) => {
      if (file.size > MAX_CSV_BYTES) {
        push('error', 'File is too large (max 10 MB).');
        return;
      }
      const text = await file.text();
      const name = file.name;
      const lower = name.toLowerCase();
      let parsed;
      if (lower.endsWith('.ics')) {
        parsed = { records: parseIcs(text, name), added: 0, skipped: 0, badDates: 0, detectedHeaders: null };
      } else if (lower.endsWith('.txt') || lower.endsWith('.md')) {
        parsed = { records: parseJournal(text, name), added: 0, skipped: 0, badDates: 0, detectedHeaders: null };
      } else if (lower.endsWith('.csv')) {
        setParseProgress('Parsing CSV…');
        try {
          parsed = await parseCsvInWorker(text, name, categoryMappingRules, setParseProgress);
        } finally {
          setParseProgress(null);
        }
      } else {
        push('error', 'Unsupported file type. Use .csv, .txt, .md or .ics.');
        return;
      }

      if (parsed.error === 'no-date-column') {
        push('error', `No date column found. Detected headers: ${parsed.detectedHeaders?.join(', ')}`);
        return;
      }
      if (parsed.error) {
        push('error', parsed.error);
        return;
      }
      const newRecords = parsed.records;
      if (newRecords.length === 0) {
        push('error', 'No dated entries found in this file.');
        return;
      }
      if (lower.endsWith('.csv')) {
        addCsvDataset({
          id: name,
          filename: name,
          title: name.replace(/\.csv$/i, ''),
          kind: 'ledger',
          description: `Uploaded CSV (${newRecords.length} rows)`,
          bundled: false,
          records: newRecords,
          added: newRecords.length,
          skipped: parsed.skipped,
          badDates: 'badDates' in parsed ? parsed.badDates : 0,
        });
        push('success', `Loaded ${name} (${newRecords.length} rows, ${parsed.skipped} duplicate${parsed.skipped === 1 ? '' : 's'} skipped).`);
        setPage(0);
        return;
      }
      const existingKeys = new Set(records.map((r) => `${r.date}||${r.description.toLowerCase()}`));
      const added: YearRecord[] = [];
      let skipped = parsed.skipped;
      for (const r of newRecords) {
        const key = `${r.date}||${r.description.toLowerCase()}`;
        if (existingKeys.has(key)) {
          skipped++;
          continue;
        }
        existingKeys.add(key);
        added.push(r);
      }
      const all = [...records, ...added].map((r, i) => ({
        ...r,
        id: `E${i + 1}`,
        csvRow: r.csvRow ?? i + 2,
      }));
      setRecords(all);
      const badDates = 'badDates' in parsed ? parsed.badDates : 0;
      push('success', `Added ${added.length}, skipped ${skipped} duplicate${skipped === 1 ? '' : 's'}${badDates > 0 ? `, ${badDates} bad date(s)` : ''}.`);
      setPage(0);
    },
    [records, setRecords, push, addCsvDataset, categoryMappingRules]
  );

  const loadSample = async () => {
    try {
      const text = await fetchSampleCsvText();
      await ingest(new File([text], SAMPLE_CSV_FILENAME, { type: 'text/csv' }));
    } catch {
      push('error', 'Could not load the sample file.');
    }
  };

  const exportCsv = () => {
    const csv = exportRecordsCsv(filtered);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = isShareable ? 'yearlin-ledger-shareable.csv' : 'yearlin-ledger.csv';
    a.click();
    URL.revokeObjectURL(url);
    push('success', `Exported ${filtered.length} rows (${isShareable ? 'private rows excluded' : 'full ledger'}).`);
  };

  const togglePrivate = (id: string) => {
    setRecords(records.map((r) => (r.id === id ? { ...r, private: !r.private } : r)));
  };

  const bulkSelectedPrivacy = (makePrivate: boolean) => {
    if (selected.size === 0) {
      push('info', 'Select rows first using their checkboxes.');
      return;
    }
    setRecords(records.map((r) => (selected.has(r.id) ? { ...r, private: makePrivate } : r)));
    push('success', `${selected.size} row${selected.size === 1 ? '' : 's'} marked ${makePrivate ? 'private' : 'public'}.`);
    setSelected(new Set());
  };

  const submitModal = () => {
    if (!modal || !modalValue.trim()) return;
    const val = modalValue.trim();
    if (modal.kind === 'source') {
      const targets = records.filter((r) => r.source === val).length;
      if (targets === 0) {
        push('info', `No rows found for source "${val}".`);
      } else {
        setRecords(records.map((r) => (r.source === val ? { ...r, private: modal.makePrivate } : r)));
        push('success', `${targets} row(s) in "${val}" marked ${modal.makePrivate ? 'private' : 'public'}.`);
      }
    } else if (modal.kind === 'category') {
      const targets = records.filter((r) => r.category === val).length;
      if (targets === 0) {
        push('info', `No rows found for category "${val}".`);
      } else {
        setRecords(records.map((r) => (r.category === val ? { ...r, private: modal.makePrivate } : r)));
        push('success', `${targets} row(s) in "${val}" marked ${modal.makePrivate ? 'private' : 'public'}.`);
      }
    } else if (modal.kind === 'deleteFile') {
      const left = records.filter((r) => r.file !== val);
      const removed = records.length - left.length;
      if (removed === 0) {
        push('info', `No rows found for file "${val}".`);
      } else {
        setRecords(left.map((r, i) => ({ ...r, id: `E${i + 1}` })));
        push('success', `Deleted ${removed} row(s) from "${val}".`);
      }
    }
    setModal(null);
    setModalValue('');
  };

  const saveEdit = (id: string) => {
    setRecords(records.map((r) => (r.id === id ? { ...r, description: editText.trim() } : r)));
    setEditingId(null);
    push('success', 'Entry updated.');
  };

  if (activeDataset?.kind === 'mapping') {
    return (
      <div className="flex flex-col gap-6">
        <Header filename={activeDataset.filename} />
        {parseProgress && (
        <div
          className="rounded-xl border border-primary-200 bg-primary-50 px-4 py-2 text-xs font-medium text-primary-800 dark:border-primary-800 dark:bg-primary-900/30 dark:text-primary-200"
          role="status"
          aria-live="polite"
        >
          {parseProgress}
        </div>
      )}

      <UploadBox
          dragging={dragging}
          setDragging={setDragging}
          onFiles={(filesList) => filesList.forEach(ingest)}
          inputRef={inputRef}
          onLoadSample={loadSample}
          compact
        />
        <MappingDashboardView rules={categoryMappingRules} dataset={activeDataset} />
      </div>
    );
  }

  if (activeDataset?.kind === 'dictionary') {
    return (
      <div className="flex flex-col gap-6">
        <Header filename={activeDataset.filename} />
        {parseProgress && (
        <div
          className="rounded-xl border border-primary-200 bg-primary-50 px-4 py-2 text-xs font-medium text-primary-800 dark:border-primary-800 dark:bg-primary-900/30 dark:text-primary-200"
          role="status"
          aria-live="polite"
        >
          {parseProgress}
        </div>
      )}

      <UploadBox
          dragging={dragging}
          setDragging={setDragging}
          onFiles={(filesList) => filesList.forEach(ingest)}
          inputRef={inputRef}
          onLoadSample={loadSample}
          compact
        />
        <DictionaryDashboardView entries={dataDictionary} dataset={activeDataset} />
      </div>
    );
  }

  if (records.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <Header filename={activeDataset?.filename} />
        {parseProgress && (
        <div
          className="rounded-xl border border-primary-200 bg-primary-50 px-4 py-2 text-xs font-medium text-primary-800 dark:border-primary-800 dark:bg-primary-900/30 dark:text-primary-200"
          role="status"
          aria-live="polite"
        >
          {parseProgress}
        </div>
      )}

      <UploadBox
          dragging={dragging}
          setDragging={setDragging}
          onFiles={(filesList) => filesList.forEach(ingest)}
          inputRef={inputRef}
          onLoadSample={loadSample}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Header filename={activeDataset?.filename} />

      {isShareable && (
        <div
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200"
          role="status"
          aria-live="polite"
        >
          <ShieldCheck size={18} className="shrink-0" aria-hidden="true" />
          <span>
            <strong>Shareable mode active:</strong> showing {visibleRecords.length} public rows. {privateCount} private row{privateCount === 1 ? '' : 's'} hidden from this ledger and exports.
          </span>
        </div>
      )}

      {parseProgress && (
        <div
          className="rounded-xl border border-primary-200 bg-primary-50 px-4 py-2 text-xs font-medium text-primary-800 dark:border-primary-800 dark:bg-primary-900/30 dark:text-primary-200"
          role="status"
          aria-live="polite"
        >
          {parseProgress}
        </div>
      )}

      <UploadBox
        dragging={dragging}
        setDragging={setDragging}
        onFiles={(filesList) => filesList.forEach(ingest)}
        inputRef={inputRef}
        onLoadSample={loadSample}
        compact
      />

      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-stone-800 dark:text-stone-100">
              Showing {filtered.length} of {visibleRecords.length} row{visibleRecords.length === 1 ? '' : 's'}
            </p>
            <Badge tone={isShareable ? 'green' : 'amber'}>
              {isShareable ? `${privateCount} private hidden` : `${privateCount} private`}
            </Badge>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={exportCsv}>
              <Download size={14} aria-hidden="true" /> Export CSV
            </Button>
            {!isShareable && (
              <>
                <Button variant="outline" onClick={() => { setModal({ kind: 'source', makePrivate: true }); setModalValue(sources[0] ?? ''); }}>
                  <Lock size={14} aria-hidden="true" /> Private by source
                </Button>
                <Button variant="outline" onClick={() => { setModal({ kind: 'category', makePrivate: true }); setModalValue(categories[0] ?? ''); }}>
                  <Lock size={14} aria-hidden="true" /> Private by category
                </Button>
                {selected.size > 0 && (
                  <>
                    <Button variant="outline" onClick={() => bulkSelectedPrivacy(true)}>
                      <Lock size={14} aria-hidden="true" /> Hide ({selected.size})
                    </Button>
                    <Button variant="outline" onClick={() => bulkSelectedPrivacy(false)}>
                      <LockOpen size={14} aria-hidden="true" /> Public ({selected.size})
                    </Button>
                  </>
                )}
                <Button variant="danger" onClick={() => { setModal({ kind: 'deleteFile' }); setModalValue(files[0] ?? ''); }}>
                  <Trash2 size={14} aria-hidden="true" /> Delete file
                </Button>
              </>
            )}
          </div>
        </div>

        <div className="mb-4 flex flex-wrap gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-500" aria-hidden="true" />
            <input
              type="search"
              aria-label="Search ledger rows"
              placeholder="Search text, CSV row, id, tag…"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(0); }}
              className="w-full rounded-xl border border-stone-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-stone-600 dark:bg-stone-700"
            />
          </div>
          <select
            aria-label="Filter by source"
            value={fSource}
            onChange={(e) => { setFSource(e.target.value); setPage(0); }}
            className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-700"
          >
            <option value="">All sources</option>
            {sources.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select
            aria-label="Filter by category"
            value={fCategory}
            onChange={(e) => { setFCategory(e.target.value); setPage(0); }}
            className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-700"
          >
            <option value="">All categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select
            aria-label="Filter by month"
            value={fMonth}
            onChange={(e) => { setFMonth(e.target.value); setPage(0); }}
            className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-700"
          >
            <option value="">All months</option>
            {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
          {!isShareable && (
            <select
              aria-label="Filter by privacy"
              value={fPrivacy}
              onChange={(e) => { setFPrivacy(e.target.value); setPage(0); }}
              className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-700"
            >
              <option value="">Public + private</option>
              <option value="public">Public only</option>
              <option value="private">Private only</option>
            </select>
          )}
          <select
            aria-label="Rows per page"
            value={String(pageSize)}
            onChange={(e) => { setPageSize(Number(e.target.value)); setPage(0); }}
            className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-700"
          >
            <option value="0">All rows ({filtered.length})</option>
            <option value="50">50 / page</option>
            <option value="100">100 / page</option>
          </select>
        </div>

        <div
          className="max-h-[600px] overflow-auto rounded-xl border border-stone-200 dark:border-stone-700"
          onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        >
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 z-10 bg-stone-50 text-xs uppercase tracking-wide text-stone-600 shadow-sm dark:bg-stone-900 dark:text-stone-300">
              <tr>
                {!isShareable && (
                  <th scope="col" className="px-3 py-2.5"><span className="sr-only">Select</span></th>
                )}
                <th scope="col" className="px-3 py-2.5">Row</th>
                <th scope="col" className="px-3 py-2.5">ID</th>
                <th scope="col" className="px-3 py-2.5">Date</th>
                <th scope="col" className="px-3 py-2.5">Source</th>
                <th scope="col" className="px-3 py-2.5">Category</th>
                <th scope="col" className="px-3 py-2.5">Description</th>
                <th scope="col" className="px-3 py-2.5">Metrics</th>
                {!isShareable && <th scope="col" className="px-3 py-2.5">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={isShareable ? 7 : 9} className="px-4 py-8 text-center text-sm text-stone-500">
                    No rows match your current filters.
                  </td>
                </tr>
              ) : (
                (() => {
                  const ROW_H = 48;
                  const VIEW_H = 600;
                  const OVERSCAN = 6;
                  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_H) - OVERSCAN);
                  const visibleCount = Math.ceil(VIEW_H / ROW_H) + OVERSCAN * 2;
                  const endIdx = Math.min(pageRows.length, startIdx + visibleCount);
                  const topPad = startIdx * ROW_H;
                  const bottomPad = Math.max(0, (pageRows.length - endIdx) * ROW_H);
                  const slice = pageRows.slice(startIdx, endIdx);
                  return (
                    <>
                      {topPad > 0 && (
                        <tr aria-hidden="true">
                          <td colSpan={isShareable ? 7 : 9} style={{ height: topPad, padding: 0 }} />
                        </tr>
                      )}
                      {slice.map((r) => (
                        <LedgerRow
                          key={r.id}
                          r={r}
                          isShareable={isShareable}
                          isSelected={selected.has(r.id)}
                          isEditing={editingId === r.id}
                          editText={editText}
                          onSelectChange={(checked) => {
                            const next = new Set(selected);
                            if (checked) next.add(r.id);
                            else next.delete(r.id);
                            setSelected(next);
                          }}
                          onOpen={() => drawer.open(r)}
                          onEditChange={setEditText}
                          onSaveEdit={() => saveEdit(r.id)}
                          onStartEdit={() => {
                            setEditingId(r.id);
                            setEditText(r.description);
                          }}
                          onTogglePrivate={() => togglePrivate(r.id)}
                        />
                      ))}
                      {bottomPad > 0 && (
                        <tr aria-hidden="true">
                          <td colSpan={isShareable ? 7 : 9} style={{ height: bottomPad, padding: 0 }} />
                        </tr>
                      )}
                    </>
                  );
                })()
              )}
            </tbody>
          </table>
        </div>

        {pageSize > 0 && (
          <div className="mt-4 flex items-center justify-between text-sm">
            <p className="text-stone-600 dark:text-stone-400">
              Showing {filtered.length === 0 ? 0 : safePage * effectivePageSize + 1}–{Math.min(filtered.length, (safePage + 1) * effectivePageSize)} of {filtered.length}
            </p>
            <div className="flex gap-2">
              <Button variant="outline" disabled={safePage === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
              <Button variant="outline" disabled={safePage >= pageCount - 1} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          </div>
        )}
      </Card>

      <Modal
        open={modal !== null}
        title={
          modal?.kind === 'deleteFile'
            ? 'Delete file records'
            : modal?.kind === 'source'
            ? 'Mark source as private'
            : 'Mark category as private'
        }
        onClose={() => setModal(null)}
      >
        <div className="flex flex-col gap-4">
          <label htmlFor="bulk-select" className="text-sm text-stone-700 dark:text-stone-300">
            Choose a {modal?.kind === 'deleteFile' ? 'file' : modal?.kind} to update:
          </label>
          <select
            id="bulk-select"
            value={modalValue}
            onChange={(e) => setModalValue(e.target.value)}
            className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-700"
          >
            {(modal?.kind === 'deleteFile' ? files : modal?.kind === 'source' ? sources : categories).map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setModal(null)}>Cancel</Button>
            <Button variant={modal?.kind === 'deleteFile' ? 'danger' : 'primary'} onClick={submitModal}>
              {modal?.kind === 'deleteFile' ? 'Delete records' : 'Apply'}
            </Button>
          </div>
        </div>
      </Modal>

      {drawer.drawer}
    </div>
  );
}

function Header({ filename }: { filename?: string }) {
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-50">Data Ledger</h1>
        {filename && (
          <Badge tone="blue">
            <FileSpreadsheet size={12} aria-hidden="true" />
            {filename}
          </Badge>
        )}
      </div>
      <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">
        Inspect, search, and filter all rows by source. Toggle Private / Shareable in the sidebar to hide sensitive rows everywhere.
      </p>
    </div>
  );
}

function UploadBox({
  dragging,
  setDragging,
  onFiles,
  inputRef,
  onLoadSample,
  compact,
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
        className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
          dragging ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20' : 'border-stone-300 dark:border-stone-600'
        }`}
      >
        <Upload size={22} className="mx-auto mb-1.5 text-stone-500" aria-hidden="true" />
        <p className="text-sm font-medium text-stone-800 dark:text-stone-100">Drag &amp; drop files here</p>
        <p className="mt-0.5 text-xs text-stone-600 dark:text-stone-400">.csv, .txt, .md (journal), .ics (calendar)</p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <Button onClick={() => inputRef.current?.click()}>Choose files</Button>
          <Button variant="outline" onClick={onLoadSample}>
            <Download size={14} aria-hidden="true" className="rotate-180" /> Load sample data
          </Button>
          <a
            href={getSampleCsvUrl()}
            download={SAMPLE_CSV_FILENAME}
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

const LedgerRow = memo(function LedgerRow({
  r,
  isShareable,
  isSelected,
  isEditing,
  editText,
  onSelectChange,
  onOpen,
  onEditChange,
  onSaveEdit,
  onStartEdit,
  onTogglePrivate,
}: {
  r: YearRecord;
  isShareable: boolean;
  isSelected: boolean;
  isEditing: boolean;
  editText: string;
  onSelectChange: (checked: boolean) => void;
  onOpen: () => void;
  onEditChange: (val: string) => void;
  onSaveEdit: () => void;
  onStartEdit: () => void;
  onTogglePrivate: () => void;
}) {
  return (
    <tr
      className={`border-t border-stone-100 dark:border-stone-700/60 ${
        r.private ? 'bg-amber-50/50 dark:bg-amber-950/20' : 'hover:bg-stone-50/60 dark:hover:bg-stone-700/30'
      }`}
    >
      {!isShareable && (
        <td className="px-3 py-2">
          <input
            type="checkbox"
            aria-label={`Select ${r.id}`}
            checked={isSelected}
            onChange={(e) => onSelectChange(e.target.checked)}
          />
        </td>
      )}
      <td className="whitespace-nowrap px-3 py-2 font-mono text-xs font-medium text-stone-600 dark:text-stone-300">
        {r.csvRow ?? r.id.slice(1)}
      </td>
      <td className="px-3 py-2 font-mono text-xs">
        <button
          type="button"
          className="text-primary-700 hover:underline dark:text-primary-300"
          onClick={onOpen}
        >
          {r.id}
        </button>
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-xs text-stone-700 dark:text-stone-300">{r.date}</td>
      <td className="whitespace-nowrap px-3 py-2 text-xs">
        <Badge tone="neutral">{r.source}</Badge>
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-xs text-stone-700 dark:text-stone-300">{r.category}</td>
      <td className="max-w-xs px-3 py-2">
        {isEditing ? (
          <div className="flex gap-1">
            <input
              value={editText}
              onChange={(e) => onEditChange(e.target.value)}
              aria-label="Edit description"
              className="w-full rounded-lg border border-primary-400 px-2 py-1 text-xs dark:bg-stone-700"
            />
            <Button variant="ghost" onClick={onSaveEdit}>Save</Button>
          </div>
        ) : (
          <button
            type="button"
            className="w-full truncate text-left text-stone-800 hover:underline dark:text-stone-100"
            title={r.description}
            onClick={onOpen}
          >
            {r.private && <Lock size={12} className="mr-1 inline text-amber-600" aria-label="Private" />}
            {r.description || <em className="text-stone-500">(no text)</em>}
          </button>
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-xs text-stone-600 dark:text-stone-300">
        {[
          r.hours != null && `${r.hours}h`,
          r.sleep_hours != null && `${r.sleep_hours}h sleep`,
          r.mood != null && `m:${r.mood}`,
          r.energy != null && `e:${r.energy}`,
          r.spend_inr != null && `₹${r.spend_inr}`,
        ]
          .filter(Boolean)
          .join(' · ')}
      </td>
      {!isShareable && (
        <td className="px-3 py-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onTogglePrivate}
              aria-label={`${r.private ? 'Make public' : 'Make private'}: ${r.id}`}
              className={`rounded-lg p-1.5 ${
                r.private
                  ? 'text-amber-700 hover:bg-amber-100 dark:text-amber-400 dark:hover:bg-amber-900/40'
                  : 'text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-700'
              }`}
            >
              {r.private ? <Lock size={15} aria-hidden="true" /> : <LockOpen size={15} aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={onStartEdit}
              aria-label={`Edit ${r.id}`}
              className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-800 dark:hover:bg-stone-700"
            >
              <FileText size={15} aria-hidden="true" />
            </button>
          </div>
        </td>
      )}
    </tr>
  );
});

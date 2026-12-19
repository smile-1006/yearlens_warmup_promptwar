import { useEffect, useRef, useState } from 'react';
import { X, Lock, ShieldAlert } from 'lucide-react';
import type { YearRecord } from '../lib/types';
import { monthLabel } from '../lib/dates';
import { useStore } from '../store/store';

export function RecordDrawer({ record, onClose }: { record: YearRecord | null; onClose: () => void }) {
  const { privacyMode } = useStore();
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!record) return;
    prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusables = panelRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prevFocusRef.current?.focus();
    };
  }, [record, onClose]);

  if (!record) return null;

  const redacted = privacyMode === 'shareable' && record.private;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-drawer-title"
    >
      <div className="absolute inset-0 bg-black/30" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        className="relative z-10 h-full w-full max-w-md overflow-y-auto bg-white p-6 shadow-2xl dark:bg-stone-800"
      >
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h3 id="record-drawer-title" className="font-display text-lg font-semibold text-stone-900 dark:text-stone-50">
              Record {record.id}
            </h3>
            {record.csvRow != null && (
              <p className="text-xs font-mono text-stone-500 dark:text-stone-400">CSV row {record.csvRow}</p>
            )}
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close record detail"
            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-stone-700"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {redacted ? (
          <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-4 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">
            <ShieldAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
            <p>This record is marked private and is hidden in Shareable mode. Switch to Private view in the sidebar to inspect it.</p>
          </div>
        ) : (
          <dl className="flex flex-col gap-3 text-sm">
            <Row label="Date">{monthLabel(record.date)} · {record.date}</Row>
            {record.row_id && <Row label="Row ID">{record.row_id}</Row>}
            <Row label="Source">{record.source}{record.account ? ` · ${record.account}` : ''}</Row>
            <Row label="Category">
              {record.category}
              {record.subcategory ? ` / ${record.subcategory}` : ''}
            </Row>
            {record.merchant && <Row label="Merchant">{record.merchant}</Row>}
            {record.link_id && <Row label="Linked Event">{record.link_id}</Row>}
            {record.project && <Row label="Project">{record.project}</Row>}
            <Row label="Text">{record.description || <em className="text-stone-500">No text</em>}</Row>
            {record.raw_narration && <Row label="Raw Narration"><span className="font-mono text-xs">{record.raw_narration}</span></Row>}
            <div className="grid grid-cols-2 gap-3">
              {record.hours != null && <Row label="Hours">{record.hours}</Row>}
              {record.sleep_hours != null && <Row label="Sleep (h)">{record.sleep_hours}</Row>}
              {record.mood != null && <Row label="Mood">{record.mood}/5</Row>}
              {record.energy != null && <Row label="Energy">{record.energy}/5</Row>}
              {record.amount_inr != null && (
                <Row label={`Amount (${record.direction ?? 'inr'})`}>₹{record.amount_inr.toLocaleString('en-IN')}</Row>
              )}
              {record.spend_inr != null && <Row label="Net Spend">₹{record.spend_inr.toLocaleString('en-IN')}</Row>}
              {record.balance_inr != null && <Row label="Balance">₹{record.balance_inr.toLocaleString('en-IN')}</Row>}
              {record.necessity && <Row label="Necessity">{record.necessity}</Row>}
              {record.expense_type && <Row label="Expense Type">{record.expense_type}</Row>}
            </div>
            {record.tags && <Row label="Tags">{record.tags}</Row>}
            {record.private && (
              <p className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">
                <Lock size={14} aria-hidden="true" /> Private — hidden in Shareable mode, stories, and share links.
              </p>
            )}
            <Row label="File">{record.file}</Row>
          </dl>
        )}
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-stone-500 dark:text-stone-400">{label}</dt>
      <dd className="text-stone-800 dark:text-stone-100">{children}</dd>
    </div>
  );
}

export function EvidenceChip({
  id,
  onOpen,
  showRow = false,
}: {
  id: string;
  onOpen: (r: YearRecord) => void;
  showRow?: boolean;
}) {
  const { recordById, privacyMode } = useStore();
  const record = recordById.get(id);
  if (!record || (privacyMode === 'shareable' && record.private)) return null;

  const rowLabel = record.csvRow != null ? `Row ${record.csvRow}` : id;
  return (
    <button
      type="button"
      onClick={() => onOpen(record)}
      className="inline-flex items-center gap-1 rounded-full bg-primary-50 px-2 py-0.5 font-mono text-xs font-medium text-primary-800 transition-colors hover:bg-primary-100 dark:bg-primary-900/40 dark:text-primary-200 dark:hover:bg-primary-900/70"
      aria-label={`Show record ${id}${record.csvRow != null ? `, CSV row ${record.csvRow}` : ''}`}
      title={`${record.date} · ${record.source}${record.csvRow != null ? ` · CSV row ${record.csvRow}` : ''}`}
    >
      {showRow ? `${rowLabel}` : id}
    </button>
  );
}

export function useRecordDrawer(): {
  record: YearRecord | null;
  open: (r: YearRecord) => void;
  close: () => void;
  drawer: React.ReactNode;
} {
  const [record, setRecord] = useState<YearRecord | null>(null);
  return {
    record,
    open: setRecord,
    close: () => setRecord(null),
    drawer: <RecordDrawer record={record} onClose={() => setRecord(null)} />,
  };
}

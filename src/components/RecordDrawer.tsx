import { useState } from 'react';
import { X, Lock } from 'lucide-react';
import type { YearRecord } from '../lib/types';
import { monthLabel } from '../lib/dates';

export function RecordDrawer({ record, onClose }: { record: YearRecord | null; onClose: () => void }) {
  if (!record) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Record detail">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="relative z-10 h-full w-full max-w-md overflow-y-auto bg-white p-6 shadow-2xl dark:bg-stone-800">
        <div className="mb-4 flex items-start justify-between">
          <h3 className="font-display text-lg font-semibold">Record {record.id}</h3>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-600 dark:hover:bg-stone-700">
            <X size={20} />
          </button>
        </div>
        <dl className="flex flex-col gap-3 text-sm">
          <Row label="Date">{monthLabel(record.date)} · {record.date}</Row>
          <Row label="Source">{record.source}</Row>
          <Row label="Category">{record.category}</Row>
          {record.project && <Row label="Project">{record.project}</Row>}
          <Row label="Text">{record.description || <em className="text-stone-400">No text</em>}</Row>
          <div className="grid grid-cols-2 gap-3">
            {record.hours != null && <Row label="Hours">{record.hours}</Row>}
            {record.sleep_hours != null && <Row label="Sleep (h)">{record.sleep_hours}</Row>}
            {record.mood != null && <Row label="Mood">{record.mood}/5</Row>}
            {record.energy != null && <Row label="Energy">{record.energy}/5</Row>}
            {record.spend_inr != null && <Row label="Spend">₹{record.spend_inr}</Row>}
          </div>
          {record.tags && <Row label="Tags">{record.tags}</Row>}
          {record.private && (
            <p className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
              <Lock size={14} aria-hidden="true" /> Private — excluded from story and share links.
            </p>
          )}
          <Row label="File">{record.file}</Row>
        </dl>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-stone-400 dark:text-stone-500">{label}</dt>
      <dd className="text-stone-800 dark:text-stone-100">{children}</dd>
    </div>
  );
}

export function EvidenceChip({ id, onOpen }: { id: string; onOpen: (r: YearRecord) => void }) {
  return (
    <button
      onClick={() => {
        const r = findRecord(id);
        if (r) onOpen(r);
      }}
      className="inline-flex items-center rounded-full bg-primary-50 px-2 py-0.5 font-mono text-xs font-medium text-primary-700 transition-colors hover:bg-primary-100 dark:bg-primary-900/40 dark:text-primary-300"
      aria-label={`Show record ${id}`}
    >
      {id}
    </button>
  );
}

// simple registry so chips anywhere can resolve a record
let registry: YearRecord[] = [];
export function setRecordRegistry(records: YearRecord[]) {
  registry = records;
}
function findRecord(id: string): YearRecord | undefined {
  return registry.find((r) => r.id === id);
}

export function useRecordDrawer(): { record: YearRecord | null; open: (r: YearRecord) => void; close: () => void; drawer: React.ReactNode } {
  const [record, setRecord] = useState<YearRecord | null>(null);
  return {
    record,
    open: setRecord,
    close: () => setRecord(null),
    drawer: <RecordDrawer record={record} onClose={() => setRecord(null)} />,
  };
}

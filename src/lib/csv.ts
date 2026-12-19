import Papa from 'papaparse';
import type { YearRecord } from './types';
import { parseDate } from './dates';

export interface ParsedFiles {
  records: YearRecord[];
  added: number;
  skipped: number;
  badDates: number;
  detectedHeaders: string[] | null; // null = never found a date column
  error?: string;
}

const COL = {
  date: ['date', 'day', 'time', 'when', 'start'],
  text: ['description', 'note', 'text', 'title', 'summary', 'event', 'memo', 'entry'],
  amount: ['spend_inr', 'amount', 'cost', 'spent', 'value'],
  hours: ['hours', 'duration'],
  sleep: ['sleep', 'sleep_hours'],
  mood: ['mood'],
  energy: ['energy'],
  category: ['category', 'type', 'label'],
  project: ['project'],
  source: ['source'],
  tags: ['tag'],
  private: ['private'],
};

function pick(headers: string[], keys: string[]): string | null {
  for (const key of keys) {
    const exact = headers.find((h) => h === key);
    if (exact) return exact;
  }
  for (const key of keys) {
    const sub = headers.find((h) => h.includes(key));
    if (sub) return sub;
  }
  return null;
}

export function num(v: unknown): number | undefined {
  if (v == null) return undefined;
  const s = String(v).replace(/[₹$€£,%\s]/g, '');
  if (!s) return undefined; // blank is NOT zero
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

function isYes(v: unknown): boolean {
  const s = String(v ?? '').trim().toLowerCase();
  return s === 'yes' || s === 'true' || s === '1' || s === 'y';
}

export function detectMapping(headers: string[]): Record<string, string | null> {
  const lower = headers.map((h) => h.trim().toLowerCase().replace(/^\uFEFF/, ''));
  const out: Record<string, string | null> = {};
  for (const [field, keys] of Object.entries(COL)) {
    out[field] = pick(lower, keys);
  }
  return out;
}

export function parseCsv(text: string, fileName: string): ParsedFiles {
  const clean = text.replace(/^\uFEFF/, '');
  const res = Papa.parse<Record<string, unknown>>(clean, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });
  const headers = (res.meta.fields ?? []).filter(Boolean);
  if (headers.length === 0) {
    return { records: [], added: 0, skipped: 0, badDates: 0, detectedHeaders: [], error: 'No columns found in this file.' };
  }
  const map = detectMapping(headers);
  if (!map.date) {
    return { records: [], added: 0, skipped: 0, badDates: 0, detectedHeaders: headers, error: 'no-date-column' };
  }

  const records: YearRecord[] = [];
  let badDates = 0;
  const seen = new Set<string>();
  let added = 0;
  let skipped = 0;

  for (const row of res.data) {
    const date = parseDate(map.date ? row[map.date] : null);
    if (!date) {
      // a fully blank row is skipped silently; otherwise count as a bad date
      const anyValue = Object.values(row).some((v) => String(v ?? '').trim() !== '');
      if (anyValue) badDates++;
      continue;
    }
    const description = String(map.text ? row[map.text] ?? '' : '').trim();
    const dedupeKey = `${date}||${description.toLowerCase()}`;
    if (seen.has(dedupeKey)) {
      skipped++;
      continue;
    }
    seen.add(dedupeKey);
    const id = `E${records.length + 1}`;
    records.push({
      id,
      date,
      source: (map.source ? String(row[map.source] ?? '').trim() : '') || 'custom',
      category: (map.category ? String(row[map.category] ?? '').trim() : '') || 'uncategorised',
      project: map.project ? String(row[map.project] ?? '').trim() || undefined : undefined,
      description,
      hours: map.hours ? num(row[map.hours]) : undefined,
      sleep_hours: map.sleep ? num(row[map.sleep]) : undefined,
      mood: map.mood ? clampScale(num(row[map.mood])) : undefined,
      energy: map.energy ? clampScale(num(row[map.energy])) : undefined,
      spend_inr: map.amount ? num(row[map.amount]) : undefined,
      tags: map.tags ? String(row[map.tags] ?? '').trim() || undefined : undefined,
      private: map.private ? isYes(row[map.private]) : false,
      file: fileName,
    });
    added++;
  }
  return { records, added, skipped, badDates, detectedHeaders: headers };
}

function clampScale(n: number | undefined): number | undefined {
  if (n === undefined) return undefined;
  if (n >= 1 && n <= 5) return n;
  if (n >= 1 && n <= 10) return Math.max(1, Math.min(5, Math.round(n / 2)));
  return undefined;
}

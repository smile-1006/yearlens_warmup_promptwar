import Papa from 'papaparse';
import type { YearRecord } from './types';
import { parseDate } from './dates.ts';
import { sanitizeCsvCell } from './crypto.ts';

export const MAX_CSV_BYTES = 10 * 1024 * 1024;
export const MAX_CSV_ROWS = 50_000;
export const MAX_DESC_LENGTH = 2000;

export const SAMPLE_CSV_FILENAME = 'yearwise_sample_2026.csv';
export const SAMPLE_CSV_PUBLIC_PATH = `public/sample/${SAMPLE_CSV_FILENAME}`;

/** Resolve the runtime URL for the bundled sample CSV. */
export function getSampleCsvUrl(): string {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return `${base.endsWith('/') ? base : `${base}/`}sample/${SAMPLE_CSV_FILENAME}`;
}

/** Fetch the raw text of the bundled sample CSV. */
export async function fetchSampleCsvText(): Promise<string> {
  const res = await fetch(getSampleCsvUrl());
  if (!res.ok) throw new Error(String(res.status));
  return res.text();
}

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

function cleanText(v: unknown, maxLen = MAX_DESC_LENGTH): string {
  return String(v ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function detectMapping(headers: string[]): Record<string, string | null> {
  const lower = headers.map((h) => h.trim().toLowerCase().replace(/^\uFEFF/, ''));
  const out: Record<string, string | null> = {};
  for (const [field, keys] of Object.entries(COL)) {
    out[field] = pick(lower, keys);
  }
  return out;
}

/** Build a lookup from lowercase header name to original trimmed header name. */
function buildHeaderLookup(headers: string[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const h of headers) {
    map.set(h.trim().toLowerCase().replace(/^\uFEFF/, ''), h);
  }
  return map;
}

export function parseCsv(text: string, fileName: string): ParsedFiles {
  if (text.length > MAX_CSV_BYTES) {
    return { records: [], added: 0, skipped: 0, badDates: 0, detectedHeaders: [], error: 'File is too large (max 10 MB).' };
  }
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
  const lowerMap = detectMapping(headers);
  if (!lowerMap.date) {
    return { records: [], added: 0, skipped: 0, badDates: 0, detectedHeaders: headers, error: 'no-date-column' };
  }
  const orig = buildHeaderLookup(headers);
  const col = (field: keyof typeof COL): string | null => {
    const k = lowerMap[field];
    return k ? orig.get(k) ?? k : null;
  };
  const cDate = col('date');
  const cText = col('text');
  const cSource = col('source');
  const cCategory = col('category');
  const cProject = col('project');
  const cHours = col('hours');
  const cSleep = col('sleep');
  const cMood = col('mood');
  const cEnergy = col('energy');
  const cAmount = col('amount');
  const cTags = col('tags');
  const cPrivate = col('private');

  const rows = res.data.slice(0, MAX_CSV_ROWS);
  const records: YearRecord[] = [];
  let badDates = 0;
  const seen = new Set<string>();
  let added = 0;
  let skipped = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const csvRow = i + 2; // 1-based CSV row (header = row 1, first data row = row 2)
    const date = parseDate(cDate ? row[cDate] : null);
    if (!date) {
      const anyValue = Object.values(row).some((v) => String(v ?? '').trim() !== '');
      if (anyValue) badDates++;
      continue;
    }
    const description = cleanText(cText ? row[cText] : '');
    const dedupeKey = `${date}||${description.toLowerCase()}`;
    if (seen.has(dedupeKey)) {
      skipped++;
      continue;
    }
    seen.add(dedupeKey);
    const id = `E${records.length + 1}`;
    records.push({
      id,
      csvRow,
      date,
      source: cleanText(cSource ? row[cSource] : '', 64) || 'custom',
      category: cleanText(cCategory ? row[cCategory] : '', 64) || 'uncategorised',
      project: cProject ? cleanText(row[cProject], 100) || undefined : undefined,
      description,
      hours: cHours ? num(row[cHours]) : undefined,
      sleep_hours: cSleep ? num(row[cSleep]) : undefined,
      mood: cMood ? clampScale(num(row[cMood])) : undefined,
      energy: cEnergy ? clampScale(num(row[cEnergy])) : undefined,
      spend_inr: cAmount ? num(row[cAmount]) : undefined,
      tags: cTags ? cleanText(row[cTags], 200) || undefined : undefined,
      private: cPrivate ? isYes(row[cPrivate]) : false,
      file: cleanText(fileName, 200),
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

/** Export records to CSV with formula-injection neutralization. */
export function exportRecordsCsv(records: YearRecord[]): string {
  const headers = [
    'id', 'csv_row', 'date', 'source', 'category', 'project', 'description',
    'hours', 'sleep_hours', 'mood', 'energy', 'spend_inr', 'private', 'tags', 'file',
  ];
  const lines = [headers.join(',')];
  for (const r of records) {
    const row = [
      r.id, r.csvRow ?? '', r.date, r.source, r.category, r.project ?? '', r.description,
      r.hours ?? '', r.sleep_hours ?? '', r.mood ?? '', r.energy ?? '', r.spend_inr ?? '',
      r.private ? 'yes' : 'no', r.tags ?? '', r.file,
    ].map(sanitizeCsvCell);
    lines.push(row.join(','));
  }
  return lines.join('\n');
}

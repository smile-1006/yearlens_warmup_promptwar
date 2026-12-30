import Papa from 'papaparse';
import type {
  YearRecord,
  CategoryMappingRule,
  DataDictionaryEntry,
  CsvDatasetKind,
} from './types';
import { parseDate } from './dates.ts';
import { sanitizeCsvCell } from './crypto.ts';

export const MAX_CSV_BYTES = 10 * 1024 * 1024;
export const MAX_CSV_ROWS = 50_000;
export const MAX_DESC_LENGTH = 2000;

export const SAMPLE_CSV_FILENAME = 'yearwise_sample_2026.csv';
export const MASTER_CSV_FILENAME = 'yearwise_master_2026.csv';
export const MAPPING_CSV_FILENAME = 'category_mapping.csv';
export const DICTIONARY_CSV_FILENAME = 'data_dictionary.csv';
export const SAMPLE_CSV_PUBLIC_PATH = `public/sample/${SAMPLE_CSV_FILENAME}`;
export const MASTER_CSV_PUBLIC_PATH = `public/sample/${MASTER_CSV_FILENAME}`;
export const MAPPING_CSV_PUBLIC_PATH = `public/sample/${MAPPING_CSV_FILENAME}`;
export const DICTIONARY_CSV_PUBLIC_PATH = `public/sample/${DICTIONARY_CSV_FILENAME}`;

export interface BundledCsvMeta {
  id: string;
  filename: string;
  title: string;
  kind: CsvDatasetKind;
  description: string;
}

export const BUNDLED_CSVS: BundledCsvMeta[] = [
  {
    id: MASTER_CSV_FILENAME,
    filename: MASTER_CSV_FILENAME,
    title: 'Master Finance & Life',
    kind: 'ledger',
    description: 'Full 2026 ledger with bank/card transactions, direction, balance_inr, link_id & life logs.',
  },
  {
    id: SAMPLE_CSV_FILENAME,
    filename: SAMPLE_CSV_FILENAME,
    title: 'Life & Spend Sample',
    kind: 'ledger',
    description: '318-row sample year across meetings, journals, sleep, food delivery & project hours.',
  },
  {
    id: MAPPING_CSV_FILENAME,
    filename: MAPPING_CSV_FILENAME,
    title: 'Category Mapping',
    kind: 'mapping',
    description: 'Regex rules mapping messy bank raw_narration into merchant, category, necessity & type.',
  },
  {
    id: DICTIONARY_CSV_FILENAME,
    filename: DICTIONARY_CSV_FILENAME,
    title: 'Data Dictionary',
    kind: 'dictionary',
    description: 'Schema definitions, money flow direction rules, and join keys (row_id, link_id).',
  },
];

/** Resolve the runtime URL for any CSV in public/sample/. */
export function getCsvUrl(filename: string): string {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return `${base.endsWith('/') ? base : `${base}/`}sample/${filename}`;
}

/** Resolve the runtime URL for the bundled sample CSV. */
export function getSampleCsvUrl(): string {
  return getCsvUrl(SAMPLE_CSV_FILENAME);
}

/** Fetch the raw text of any bundled CSV in public/sample/. */
export async function fetchCsvText(filename: string): Promise<string> {
  const res = await fetch(getCsvUrl(filename));
  if (!res.ok) throw new Error(String(res.status));
  return res.text();
}

/** Fetch the raw text of the bundled sample CSV. */
export async function fetchSampleCsvText(): Promise<string> {
  return fetchCsvText(SAMPLE_CSV_FILENAME);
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
  row_id: ['row_id'],
  date: ['date', 'day', 'time', 'when', 'start'],
  text: ['description', 'note', 'text', 'title', 'summary', 'event', 'memo', 'entry'],
  amount_inr: ['amount_inr'],
  amount: ['spend_inr', 'amount', 'cost', 'spent', 'value'],
  direction: ['direction'],
  account: ['account'],
  subcategory: ['subcategory'],
  merchant: ['merchant'],
  raw_narration: ['raw_narration'],
  payment_mode: ['payment_mode'],
  necessity: ['necessity'],
  expense_type: ['expense_type'],
  balance_inr: ['balance_inr'],
  link_id: ['link_id'],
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
    // eslint-disable-next-line no-control-regex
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

function parseSimpleCsvRows(text: string): Record<string, unknown>[] {
  return Papa.parse<Record<string, unknown>>(text.replace(/^\uFEFF/, ''), {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim().toLowerCase(),
  }).data;
}

/** Reject overly long or nested-quantifier regex patterns to prevent ReDoS. */
export function isSafeRegexPattern(pattern: string): boolean {
  if (!pattern || pattern.length > 200) return false;
  if (/\([^)]*[+*][^)]*\)[+*?]/.test(pattern)) return false;
  return true;
}

interface CompiledRule {
  re: RegExp;
  rule: CategoryMappingRule;
}

function compileMappingRules(rules: CategoryMappingRule[]): CompiledRule[] {
  const compiled: CompiledRule[] = [];
  for (const rule of rules) {
    if (!isSafeRegexPattern(rule.match_pattern_regex)) continue;
    try {
      compiled.push({ re: new RegExp(rule.match_pattern_regex, 'i'), rule });
    } catch {
      // Ignore malformed regex patterns
    }
  }
  return compiled;
}

/** Parse category_mapping.csv into regex mapping rules. */
export function parseCategoryMappingCsv(text: string): CategoryMappingRule[] {
  const out: CategoryMappingRule[] = [];
  for (const row of parseSimpleCsvRows(text)) {
    const pattern = cleanText(row.match_pattern_regex, 200);
    if (!pattern) continue;
    out.push({
      match_pattern_regex: pattern,
      merchant_clean: cleanText(row.merchant_clean, 100),
      category: cleanText(row.category, 64),
      subcategory: cleanText(row.subcategory, 64),
      necessity: cleanText(row.necessity, 32),
      expense_type: cleanText(row.expense_type, 32),
      notes: cleanText(row.notes, 300) || undefined,
    });
  }
  return out;
}

/** Parse data_dictionary.csv into column definitions. */
export function parseDataDictionaryCsv(text: string): DataDictionaryEntry[] {
  const out: DataDictionaryEntry[] = [];
  for (const row of parseSimpleCsvRows(text)) {
    const column = cleanText(row.column, 64);
    if (!column) continue;
    out.push({
      column,
      type_or_values: cleanText(row.type_or_values, 120),
      description: cleanText(row.description, 400),
      how_it_is_used: cleanText(row.how_it_is_used, 300),
    });
  }
  return out;
}

function matchCompiled(rawNarration: string, compiled: CompiledRule[]): CategoryMappingRule | null {
  if (!rawNarration || compiled.length === 0) return null;
  for (const { re, rule } of compiled) {
    if (re.test(rawNarration)) return rule;
  }
  return null;
}

/** Match a raw bank/card narration against category_mapping.csv regex rules. */
export function matchNarration(
  rawNarration: string,
  rules: CategoryMappingRule[]
): CategoryMappingRule | null {
  if (!rawNarration || rules.length === 0) return null;
  return matchCompiled(rawNarration, compileMappingRules(rules));
}

export function parseCsv(
  text: string,
  fileName: string,
  mappingRules: CategoryMappingRule[] = []
): ParsedFiles {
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
  const cRowId = col('row_id');
  const cDate = col('date');
  const cText = col('text');
  const cSource = col('source');
  const cAccount = col('account');
  const cCategory = col('category');
  const cSubcategory = col('subcategory');
  const cMerchant = col('merchant');
  const cRawNarration = col('raw_narration');
  const cDirection = col('direction');
  const cAmountInr = col('amount_inr');
  const cAmount = col('amount');
  const cPaymentMode = col('payment_mode');
  const cNecessity = col('necessity');
  const cExpenseType = col('expense_type');
  const cBalanceInr = col('balance_inr');
  const cProject = col('project');
  const cLinkId = col('link_id');
  const cHours = col('hours');
  const cSleep = col('sleep');
  const cMood = col('mood');
  const cEnergy = col('energy');
  const cTags = col('tags');
  const cPrivate = col('private');

  const compiledRules = compileMappingRules(mappingRules);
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
    const rowId = cRowId ? cleanText(row[cRowId], 64) || undefined : undefined;
    const description = cleanText(cText ? row[cText] : '');
    const dedupeKey = rowId ? `id:${rowId}` : `${date}||${description.toLowerCase()}`;
    if (seen.has(dedupeKey)) {
      skipped++;
      continue;
    }
    seen.add(dedupeKey);

    const rawNarration = cRawNarration ? cleanText(row[cRawNarration], 300) || undefined : undefined;
    const mapped = rawNarration ? matchCompiled(rawNarration, compiledRules) : null;

    const direction = cDirection ? cleanText(row[cDirection], 32).toLowerCase() || undefined : undefined;
    const amountInr = cAmountInr ? num(row[cAmountInr]) : undefined;
    const legacyAmount = cAmount ? num(row[cAmount]) : undefined;

    // Spending = direction "expense" minus "refund". Exclude transfer, investment, loan_in, loan_repay, income.
    let spendInr: number | undefined;
    if (direction && amountInr != null) {
      if (direction === 'expense') spendInr = amountInr;
      else if (direction === 'refund') spendInr = -amountInr;
      else spendInr = undefined;
    } else if (!direction) {
      spendInr = legacyAmount;
    }

    const category =
      (cCategory ? cleanText(row[cCategory], 64) : '') || mapped?.category || 'uncategorised';
    const subcategory =
      (cSubcategory ? cleanText(row[cSubcategory], 64) : '') || mapped?.subcategory || undefined;
    const merchant =
      (cMerchant ? cleanText(row[cMerchant], 100) : '') || mapped?.merchant_clean || undefined;
    const necessity =
      (cNecessity ? cleanText(row[cNecessity], 32) : '') || mapped?.necessity || undefined;
    const expenseType =
      (cExpenseType ? cleanText(row[cExpenseType], 32) : '') || mapped?.expense_type || undefined;

    const id = `E${records.length + 1}`;
    records.push({
      id,
      row_id: rowId,
      csvRow,
      date,
      source: cleanText(cSource ? row[cSource] : '', 64) || 'custom',
      account: cAccount ? cleanText(row[cAccount], 64) || undefined : undefined,
      category,
      subcategory,
      merchant,
      raw_narration: rawNarration,
      description,
      direction,
      amount_inr: amountInr,
      payment_mode: cPaymentMode ? cleanText(row[cPaymentMode], 32) || undefined : undefined,
      necessity,
      expense_type: expenseType,
      balance_inr: cBalanceInr ? num(row[cBalanceInr]) : undefined,
      project: cProject ? cleanText(row[cProject], 100) || undefined : undefined,
      link_id: cLinkId ? cleanText(row[cLinkId], 64) || undefined : undefined,
      hours: cHours ? num(row[cHours]) : undefined,
      sleep_hours: cSleep ? num(row[cSleep]) : undefined,
      mood: cMood ? clampScale(num(row[cMood])) : undefined,
      energy: cEnergy ? clampScale(num(row[cEnergy])) : undefined,
      spend_inr: spendInr,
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

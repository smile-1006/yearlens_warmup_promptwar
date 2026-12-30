import type { YearRecord } from './types';
import { loadJSON } from './storage.ts';

// Compile all PII regexes once at module level.
// Order matters: UPI before EMAIL; AADHAAR before PHONE/ACCOUNT; PHONE before ACCOUNT.
const UPI_RE = /\b[a-zA-Z0-9._-]+@[a-zA-Z0-9-]+(?![.\w-])/g;
const EMAIL_RE = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;
const PAN_RE = /\b[A-Z]{5}[0-9]{4}[A-Z]\b/g;
const AADHAAR_RE = /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g;
const PHONE_RE = /(?:\+91[\s-]?)?(?<!\d)[6-9](?:[\s-]?\d){9}(?!\d)/g;
const ACCOUNT_RE = /(?<!\d)\d{9,}(?!\d)/g;

const PII_RULES: { type: string; re: RegExp; tag: string }[] = [
  { type: 'UPI', re: UPI_RE, tag: '[UPI]' },
  { type: 'EMAIL', re: EMAIL_RE, tag: '[EMAIL]' },
  { type: 'PAN', re: PAN_RE, tag: '[PAN]' },
  { type: 'AADHAAR', re: AADHAAR_RE, tag: '[AADHAAR]' },
  { type: 'PHONE', re: PHONE_RE, tag: '[PHONE]' },
  { type: 'ACCOUNT', re: ACCOUNT_RE, tag: '[ACCOUNT]' },
];

const MAX_NEVER_SHARE_TERMS = 50;
const MAX_TERM_LENGTH = 40;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function getNeverShareTerms(): string[] {
  const raw = loadJSON<unknown>('neverShare', []);
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, MAX_TERM_LENGTH);
    if (trimmed) out.push(trimmed);
    if (out.length >= MAX_NEVER_SHARE_TERMS) break;
  }
  return out;
}

export interface MaskResult {
  text: string;
  masked: { type: string; count: number }[];
}

export function maskPII(text: string, opts?: { question?: string }): MaskResult {
  let out = String(text ?? '');
  const counts = new Map<string, number>();

  for (const { type, re, tag } of PII_RULES) {
    re.lastIndex = 0;
    out = out.replace(re, () => {
      counts.set(type, (counts.get(type) ?? 0) + 1);
      return tag;
    });
  }

  const questionLower = (opts?.question ?? '').toLowerCase();
  const terms = getNeverShareTerms();
  for (const term of terms) {
    // Context-aware rule: keep the term if the user explicitly asked about it.
    if (questionLower && questionLower.includes(term.toLowerCase())) {
      continue;
    }
    const termRe = new RegExp(`(?<!\\w)${escapeRegExp(term)}(?!\\w)`, 'gi');
    out = out.replace(termRe, () => {
      counts.set('PRIVATE', (counts.get('PRIVATE') ?? 0) + 1);
      return '[PRIVATE]';
    });
  }

  const masked = [...counts.entries()].map(([type, count]) => ({ type, count }));
  return { text: out, masked };
}

export interface MinimizedResult {
  records: YearRecord[];
  privateDropped: number;
  maskedTotal: number;
}

export function minimizeForAI(
  records: YearRecord[],
  question: string,
  allowPrivate = false
): MinimizedResult {
  let privateDropped = 0;
  let maskedTotal = 0;
  const minimized: YearRecord[] = [];

  for (const r of records) {
    if (r.private && !allowPrivate) {
      privateDropped++;
      continue;
    }
    const descRes = maskPII(r.description, { question });
    const tagsRes = r.tags ? maskPII(r.tags, { question }) : null;
    for (const m of descRes.masked) maskedTotal += m.count;
    if (tagsRes) {
      for (const m of tagsRes.masked) maskedTotal += m.count;
    }
    // Strip raw_narration, balance_inr, account, and link_id before sending to AI.
    minimized.push({
      ...r,
      description: descRes.text,
      tags: tagsRes ? tagsRes.text : undefined,
      raw_narration: undefined,
      balance_inr: undefined,
      account: undefined,
      link_id: undefined,
    });
  }

  return { records: minimized, privateDropped, maskedTotal };
}

import type { YearRecord, Correction } from './types';

export interface MonthStats {
  month: string;
  entries: number;
  avgMood?: number;
  avgEnergy?: number;
  avgSleep?: number;
  totalHours?: number;
  totalSpend?: number;
  deliverySpend?: number;
  exerciseSessions: number;
  drainScore?: number;
}

export function monthsCovered(records: YearRecord[]): string[] {
  return [...new Set(records.map((r) => r.date.slice(0, 7)))].sort();
}

export function avg(nums: number[]): number | undefined {
  if (nums.length === 0) return undefined;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export function sum(nums: number[]): number | undefined {
  if (nums.length === 0) return undefined;
  return nums.reduce((a, b) => a + b, 0);
}

export function isExercise(r: YearRecord): boolean {
  const cat = r.category.toLowerCase();
  const tags = (r.tags ?? '').toLowerCase();
  const desc = r.description.toLowerCase();
  return cat === 'health' || tags.includes('exercise') || /\b(run|gym|workout|yoga|walk)\b/.test(desc);
}

export function isWork(r: YearRecord): boolean {
  return r.source === 'project_log' || ['work', 'meeting'].includes(r.category.toLowerCase());
}

export function isFoodDelivery(r: YearRecord): boolean {
  return r.category.toLowerCase() === 'food_delivery';
}

export function monthlyStats(records: YearRecord[]): MonthStats[] {
  const byMonth = new Map<string, YearRecord[]>();
  for (const r of records) {
    const m = r.date.slice(0, 7);
    if (!byMonth.has(m)) byMonth.set(m, []);
    byMonth.get(m)!.push(r);
  }
  const out: MonthStats[] = [];
  for (const [month, rows] of [...byMonth.entries()].sort()) {
    const moods = rows.map((r) => r.mood).filter((v): v is number => v != null);
    const energies = rows.map((r) => r.energy).filter((v): v is number => v != null);
    const sleeps = rows.map((r) => r.sleep_hours).filter((v): v is number => v != null);
    const hours = rows.map((r) => (isWork(r) ? r.hours : undefined)).filter((v): v is number => v != null);
    const spends = rows.map((r) => r.spend_inr).filter((v): v is number => v != null);
    const delivery = rows.filter(isFoodDelivery).map((r) => r.spend_inr).filter((v): v is number => v != null);
    out.push({
      month,
      entries: rows.length,
      avgMood: avg(moods),
      avgEnergy: avg(energies),
      avgSleep: avg(sleeps),
      totalHours: sum(hours),
      totalSpend: sum(spends),
      deliverySpend: sum(delivery),
      exerciseSessions: rows.filter(isExercise).length,
    });
  }
  return out;
}

function zscores(values: (number | undefined)[]): (number | undefined)[] {
  const valid = values.filter((v): v is number => v != null);
  if (valid.length < 2) return values.map(() => undefined);
  const mean = valid.reduce((a, b) => a + b, 0) / valid.length;
  const sd = Math.sqrt(valid.reduce((a, b) => a + (b - mean) ** 2, 0) / valid.length);
  if (sd === 0) return values.map(() => 0);
  return values.map((v) => (v == null ? undefined : (v - mean) / sd));
}

export function computeDrainScores(stats: MonthStats[]): void {
  const zMood = zscores(stats.map((s) => s.avgMood));
  const zEnergy = zscores(stats.map((s) => s.avgEnergy));
  const zSleep = zscores(stats.map((s) => s.avgSleep));
  const zHours = zscores(stats.map((s) => s.totalHours));
  stats.forEach((s, i) => {
    const parts = [zMood[i] != null ? -zMood[i]! : undefined, zEnergy[i] != null ? -zEnergy[i]! : undefined,
      zSleep[i] != null ? -zSleep[i]! : undefined, zHours[i]];
    const used = parts.filter((v): v is number => v != null);
    if (used.length > 0) s.drainScore = used.reduce((a, b) => a + b, 0);
  });
}

export function correlation(xs: (number | undefined)[], ys: (number | undefined)[]): number | undefined {
  const pairs = xs.map((x, i) => [x, ys[i]] as const).filter(([x, y]) => x != null && y != null) as [number, number][];
  if (pairs.length < 3) return undefined;
  const mx = pairs.reduce((a, [x]) => a + x, 0) / pairs.length;
  const my = pairs.reduce((a, [, y]) => a + y, 0) / pairs.length;
  let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of pairs) {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
  }
  if (sxx === 0 || syy === 0) return undefined;
  return sxy / Math.sqrt(sxx * syy);
}

const DRAIN_WORDS = /tired|exhausted|behind|escalat|deadline|burn|skipped|fumes/i;
const TURNING_WORDS = /turning_point|started|new rule|first|win|burnt out/i;

export function isTurningRecord(r: YearRecord): boolean {
  return TURNING_WORDS.test(r.tags ?? '') || TURNING_WORDS.test(r.description);
}

export function drainEvidence(records: YearRecord[], month: string): YearRecord[] {
  return records
    .filter((r) => r.date.startsWith(month))
    .filter((r) => (r.mood != null && r.mood <= 2) || (r.energy != null && r.energy <= 2) ||
      (r.sleep_hours != null && r.sleep_hours < 5.5) || DRAIN_WORDS.test(r.description))
    .slice(0, 6);
}

export interface CorrectionEffect {
  excludedIds: Set<string>;
  note: string;
}

// Corrections containing a date range or month name exclude matching records.
export function applyCorrections(records: YearRecord[], corrections: Correction[]): CorrectionEffect | null {
  if (corrections.length === 0) return null;
  const excluded = new Set<string>();
  const applied: string[] = [];
  for (const c of corrections) {
    const text = c.text.toLowerCase();
    let matched = false;
    // date range: "March 22-24", "22-24 March", "Mar 22 to Mar 24"
    const range1 = text.match(/(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(?:st|nd|rd|th)?\s*(?:-|to|–)\s*(\d{1,2})(?:st|nd|rd|th)?/);
    const range2 = text.match(/(\d{1,2})(?:st|nd|rd|th)?\s*(?:-|to|–)\s*(\d{1,2})(?:st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december)/);
    const months: Record<string, number> = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
    let mm = 0, d1 = 0, d2 = 0;
    if (range1) { mm = months[range1[1]]; d1 = +range1[2]; d2 = +range1[3]; matched = true; }
    else if (range2) { mm = months[range2[3]]; d1 = +range2[1]; d2 = +range2[2]; matched = true; }
    else {
      const monthName = Object.keys(months).find((m) => text.includes(m));
      if (monthName) { mm = months[monthName]; matched = true; d1 = 1; d2 = 31; }
    }
    if (matched && mm > 0) {
      const month = `2026-${String(mm).padStart(2, '0')}`;
      const topic = extractTopic(c.text);
      for (const r of records) {
        if (!r.date.startsWith(month)) continue;
        if (d1 > 0) {
          const day = Number(r.date.slice(8));
          if (day < Math.min(d1, d2) || day > Math.max(d1, d2)) continue;
        }
        if (topic && !(r.description.toLowerCase().includes(topic) || r.category.toLowerCase().includes(topic))) continue;
        excluded.add(r.id);
      }
      if (excluded.size > 0) applied.push(c.text);
    }
  }
  return excluded.size > 0
    ? { excludedIds: excluded, note: applied.join('; ') }
    : null;
}

function extractTopic(text: string): string {
  const m = text.match(/was\s+(?:my|a|an)?\s*([a-z\s]{4,40}?)(?:,|\.|not\b|$)/);
  return m ? m[1].trim().split(/\s+/).slice(-2).join(' ') : '';
}

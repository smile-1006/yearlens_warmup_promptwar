import type { YearRecord, Correction } from './types';

export interface MonthStats {
  month: string;
  entries: number;
  meetings: number;
  meetingHours: number;
  avgMood?: number;
  avgEnergy?: number;
  avgSleep?: number;
  totalHours?: number;
  totalSpend?: number;
  deliverySpend?: number;
  exerciseSessions: number;
  drainScore?: number;
}

export interface CategorySpendItem {
  category: string;
  spend: number;
  count: number;
}

export interface ProjectHoursItem {
  project: string;
  hours: number;
  entries: number;
  avgMood?: number;
}

export interface SleepMoodPoint {
  id: string;
  csvRow?: number;
  date: string;
  sleep: number;
  mood: number;
  energy?: number;
  description: string;
  private: boolean;
}

export function monthsCovered(records: YearRecord[]): string[] {
  const set = new Set<string>();
  for (const r of records) set.add(r.date.slice(0, 7));
  return [...set].sort();
}

export function avg(nums: number[]): number | undefined {
  if (nums.length === 0) return undefined;
  let total = 0;
  for (const n of nums) total += n;
  return total / nums.length;
}

export function sum(nums: number[]): number | undefined {
  if (nums.length === 0) return undefined;
  let total = 0;
  for (const n of nums) total += n;
  return total;
}

export function isExercise(r: YearRecord): boolean {
  const cat = r.category.toLowerCase();
  const tags = (r.tags ?? '').toLowerCase();
  const desc = r.description.toLowerCase();
  return cat === 'health' || tags.includes('exercise') || /\b(run|gym|workout|yoga|walk)\b/.test(desc);
}

export function isWork(r: YearRecord): boolean {
  const cat = r.category.toLowerCase();
  return r.source.toLowerCase() === 'project_log' || cat === 'work' || cat === 'meeting';
}

export function isMeeting(r: YearRecord): boolean {
  return r.source.toLowerCase() === 'calendar' || r.category.toLowerCase() === 'meeting';
}

export function isFoodDelivery(r: YearRecord): boolean {
  return r.category.toLowerCase() === 'food_delivery';
}

interface MonthAcc {
  entries: number;
  meetings: number;
  meetingHours: number;
  moodSum: number;
  moodCount: number;
  energySum: number;
  energyCount: number;
  sleepSum: number;
  sleepCount: number;
  hoursSum: number;
  hoursCount: number;
  spendSum: number;
  spendCount: number;
  deliverySum: number;
  deliveryCount: number;
  exerciseSessions: number;
}

/** Single-pass O(n) monthly aggregation across all records. */
export function monthlyStats(records: YearRecord[]): MonthStats[] {
  const map = new Map<string, MonthAcc>();
  for (const r of records) {
    const m = r.date.slice(0, 7);
    let acc = map.get(m);
    if (!acc) {
      acc = {
        entries: 0,
        meetings: 0,
        meetingHours: 0,
        moodSum: 0,
        moodCount: 0,
        energySum: 0,
        energyCount: 0,
        sleepSum: 0,
        sleepCount: 0,
        hoursSum: 0,
        hoursCount: 0,
        spendSum: 0,
        spendCount: 0,
        deliverySum: 0,
        deliveryCount: 0,
        exerciseSessions: 0,
      };
      map.set(m, acc);
    }
    acc.entries += 1;
    if (isMeeting(r)) {
      acc.meetings += 1;
      if (r.hours != null) acc.meetingHours += r.hours;
    }
    if (r.mood != null) {
      acc.moodSum += r.mood;
      acc.moodCount += 1;
    }
    if (r.energy != null) {
      acc.energySum += r.energy;
      acc.energyCount += 1;
    }
    if (r.sleep_hours != null) {
      acc.sleepSum += r.sleep_hours;
      acc.sleepCount += 1;
    }
    if (isWork(r) && r.hours != null) {
      acc.hoursSum += r.hours;
      acc.hoursCount += 1;
    }
    if (r.spend_inr != null) {
      acc.spendSum += r.spend_inr;
      acc.spendCount += 1;
      if (isFoodDelivery(r)) {
        acc.deliverySum += r.spend_inr;
        acc.deliveryCount += 1;
      }
    }
    if (isExercise(r)) {
      acc.exerciseSessions += 1;
    }
  }

  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, acc]) => ({
      month,
      entries: acc.entries,
      meetings: acc.meetings,
      meetingHours: acc.meetingHours,
      avgMood: acc.moodCount > 0 ? acc.moodSum / acc.moodCount : undefined,
      avgEnergy: acc.energyCount > 0 ? acc.energySum / acc.energyCount : undefined,
      avgSleep: acc.sleepCount > 0 ? acc.sleepSum / acc.sleepCount : undefined,
      totalHours: acc.hoursCount > 0 ? acc.hoursSum : undefined,
      totalSpend: acc.spendCount > 0 ? acc.spendSum : undefined,
      deliverySpend: acc.deliveryCount > 0 ? acc.deliverySum : undefined,
      exerciseSessions: acc.exerciseSessions,
    }));
}

export function categorySpend(records: YearRecord[]): CategorySpendItem[] {
  const map = new Map<string, { spend: number; count: number }>();
  for (const r of records) {
    if (r.spend_inr == null || r.spend_inr <= 0) continue;
    const cat = r.category || 'uncategorised';
    const cur = map.get(cat);
    if (cur) {
      cur.spend += r.spend_inr;
      cur.count += 1;
    } else {
      map.set(cat, { spend: r.spend_inr, count: 1 });
    }
  }
  return [...map.entries()]
    .map(([category, v]) => ({ category, spend: Math.round(v.spend), count: v.count }))
    .sort((a, b) => b.spend - a.spend);
}

export function projectHours(records: YearRecord[]): ProjectHoursItem[] {
  const map = new Map<string, { hours: number; entries: number; moodSum: number; moodCount: number }>();
  for (const r of records) {
    const project = r.project?.trim();
    if (!project) continue;
    let cur = map.get(project);
    if (!cur) {
      cur = { hours: 0, entries: 0, moodSum: 0, moodCount: 0 };
      map.set(project, cur);
    }
    cur.entries += 1;
    if (r.hours != null) cur.hours += r.hours;
    if (r.mood != null) {
      cur.moodSum += r.mood;
      cur.moodCount += 1;
    }
  }
  return [...map.entries()]
    .map(([project, v]) => ({
      project,
      hours: Math.round(v.hours * 10) / 10,
      entries: v.entries,
      avgMood: v.moodCount > 0 ? Math.round((v.moodSum / v.moodCount) * 10) / 10 : undefined,
    }))
    .sort((a, b) => b.hours - a.hours);
}

export function sleepMoodPoints(records: YearRecord[]): SleepMoodPoint[] {
  const pts: SleepMoodPoint[] = [];
  for (const r of records) {
    if (r.sleep_hours != null && r.mood != null) {
      pts.push({
        id: r.id,
        csvRow: r.csvRow,
        date: r.date,
        sleep: r.sleep_hours,
        mood: r.mood,
        energy: r.energy,
        description: r.description,
        private: r.private,
      });
    }
  }
  return pts;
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
  for (let i = 0; i < stats.length; i++) {
    const parts = [
      zMood[i] != null ? -zMood[i]! : undefined,
      zEnergy[i] != null ? -zEnergy[i]! : undefined,
      zSleep[i] != null ? -zSleep[i]! : undefined,
      zHours[i],
    ];
    let total = 0;
    let count = 0;
    for (const p of parts) {
      if (p != null) {
        total += p;
        count += 1;
      }
    }
    if (count > 0) stats[i].drainScore = total;
  }
}

export function correlation(xs: (number | undefined)[], ys: (number | undefined)[]): number | undefined {
  const pairs: [number, number][] = [];
  const len = Math.min(xs.length, ys.length);
  for (let i = 0; i < len; i++) {
    const x = xs[i];
    const y = ys[i];
    if (x != null && y != null && Number.isFinite(x) && Number.isFinite(y)) {
      pairs.push([x, y]);
    }
  }
  if (pairs.length < 3) return undefined;
  let mx = 0;
  let my = 0;
  for (const [x, y] of pairs) {
    mx += x;
    my += y;
  }
  mx /= pairs.length;
  my /= pairs.length;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const [x, y] of pairs) {
    const dx = x - mx;
    const dy = y - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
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
  const out: YearRecord[] = [];
  for (const r of records) {
    if (!r.date.startsWith(month)) continue;
    if (
      (r.mood != null && r.mood <= 2) ||
      (r.energy != null && r.energy <= 2) ||
      (r.sleep_hours != null && r.sleep_hours < 5.5) ||
      DRAIN_WORDS.test(r.description)
    ) {
      out.push(r);
      if (out.length >= 6) break;
    }
  }
  return out;
}

export interface CorrectionEffect {
  excludedIds: Set<string>;
  note: string;
}

const MONTH_INDEX: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};

// Corrections containing a date range or month name exclude matching records.
export function applyCorrections(records: YearRecord[], corrections: Correction[]): CorrectionEffect | null {
  if (corrections.length === 0) return null;
  const excluded = new Set<string>();
  const applied: string[] = [];
  const defaultYear = records.length > 0 ? records[0].date.slice(0, 4) : '2026';

  for (const c of corrections) {
    const text = c.text.toLowerCase();
    let matched = false;
    const range1 = text.match(/(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(?:st|nd|rd|th)?\s*(?:-|to|–)\s*(\d{1,2})(?:st|nd|rd|th)?/);
    const range2 = text.match(/(\d{1,2})(?:st|nd|rd|th)?\s*(?:-|to|–)\s*(\d{1,2})(?:st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december)/);
    const single1 = text.match(/(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(?:st|nd|rd|th)?\b/);
    const single2 = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december)/);
    let mm = 0;
    let d1 = 0;
    let d2 = 0;
    let explicitDay = false;
    if (range1) {
      mm = MONTH_INDEX[range1[1]];
      d1 = +range1[2];
      d2 = +range1[3];
      matched = true;
      explicitDay = true;
    } else if (range2) {
      mm = MONTH_INDEX[range2[3]];
      d1 = +range2[1];
      d2 = +range2[2];
      matched = true;
      explicitDay = true;
    } else if (single1) {
      mm = MONTH_INDEX[single1[1]];
      d1 = +single1[2];
      d2 = +single1[2];
      matched = true;
      explicitDay = true;
    } else if (single2) {
      mm = MONTH_INDEX[single2[2]];
      d1 = +single2[1];
      d2 = +single2[1];
      matched = true;
      explicitDay = true;
    } else {
      const monthName = Object.keys(MONTH_INDEX).find((m) => text.includes(m));
      if (monthName) {
        mm = MONTH_INDEX[monthName];
        matched = true;
        d1 = 1;
        d2 = 31;
      }
    }
    if (matched && mm > 0) {
      const beforeSize = excluded.size;
      const monthSuffix = `-${String(mm).padStart(2, '0')}`;
      const topic = extractTopic(c.text);
      const inWindow = records.filter((r) => {
        if (!r.date.slice(4, 7).startsWith(monthSuffix) && !r.date.startsWith(`${defaultYear}${monthSuffix}`)) return false;
        const day = Number(r.date.slice(8));
        return day >= Math.min(d1, d2) && day <= Math.max(d1, d2);
      });
      const topicMatches = topic
        ? inWindow.filter((r) => r.description.toLowerCase().includes(topic) || r.category.toLowerCase().includes(topic))
        : inWindow;
      const chosen = topicMatches.length > 0 ? topicMatches : explicitDay ? inWindow : [];
      for (const r of chosen) {
        excluded.add(r.id);
      }
      if (excluded.size > beforeSize) applied.push(c.text);
    }
  }
  return excluded.size > 0
    ? { excludedIds: excluded, note: applied.join('; ') }
    : null;
}

function extractTopic(text: string): string {
  const m = text.match(/was\s+(?:my|a|an)?\s*([a-z\s]{4,40}?)(?:,|\.|not\b|$)/i);
  return m ? m[1].trim().toLowerCase().split(/\s+/).slice(-2).join(' ') : '';
}

export interface FinanceSummary {
  hasFinanceSchema: boolean;
  grossExpense: number;
  refundTotal: number;
  netSpending: number; // expense minus refund (excludes transfer, investment, loan_in, loan_repay)
  transferTotal: number;
  investmentTotal: number;
  loanInTotal: number;
  loanRepayTotal: number;
  totalIncome: number;
  recurringIncome: number;
  oneOffIncome: number;
  monthlyRecurringRunRate: number;
  monthlyBurnRate: number;
  personalBurnRate: number;
  businessBurnRate: number;
  personalSpend: number;
  businessSpend: number;
  savingsRate: number; // (totalIncome - netSpending) / totalIncome * 100
  investmentRate: number; // investmentTotal / totalIncome * 100
  latestBalanceInr?: number;
  latestBalanceDate?: string;
  runwayMonths?: number;
  cardInterestTotal: number;
  cardInterestCount: number;
  cardInterestRecords: YearRecord[];
  oneOffRecords: YearRecord[];
  monthsCount: number;
}

export interface LinkedEventGroup {
  linkId: string;
  records: YearRecord[];
  totalSpend: number;
  totalIncome: number;
  sources: string[];
  dateRange: string;
}

/** One-off income: income_salary full_and_final, prizes, and grants are excluded from recurring run-rate. */
export function isOneOffIncome(r: YearRecord): boolean {
  if (r.direction !== 'income') return false;
  const sub = (r.subcategory ?? '').toLowerCase();
  const cat = r.category.toLowerCase();
  if (cat === 'income_salary' && sub === 'full_and_final') return true;
  if (sub === 'prize' || sub === 'prizes' || sub === 'grant' || sub === 'grants') return true;
  return false;
}

export function isCardInterest(r: YearRecord): boolean {
  return (
    (r.subcategory ?? '').toLowerCase() === 'card_interest' ||
    r.category.toLowerCase() === 'fees_interest'
  );
}

/** Compute finance metrics from the new amount_inr + direction + balance_inr schema. */
export function computeFinanceSummary(records: YearRecord[]): FinanceSummary {
  let hasFinanceSchema = false;
  let grossExpense = 0;
  let refundTotal = 0;
  let transferTotal = 0;
  let investmentTotal = 0;
  let loanInTotal = 0;
  let loanRepayTotal = 0;
  let totalIncome = 0;
  let recurringIncome = 0;
  let oneOffIncome = 0;
  let personalSpend = 0;
  let businessSpend = 0;
  let latestBalanceInr: number | undefined;
  let latestBalanceDate: string | undefined;
  let cardInterestTotal = 0;
  const cardInterestRecords: YearRecord[] = [];
  const oneOffRecords: YearRecord[] = [];

  for (const r of records) {
    if (r.direction || r.amount_inr != null || r.balance_inr != null) {
      hasFinanceSchema = true;
    }
    const amt = r.amount_inr ?? r.spend_inr ?? 0;
    const dir = r.direction?.toLowerCase();

    if (dir === 'expense' || (!dir && r.spend_inr != null && r.spend_inr > 0)) {
      grossExpense += amt;
      if ((r.expense_type ?? '').toLowerCase() === 'business') businessSpend += amt;
      else personalSpend += amt;
    } else if (dir === 'refund' || (!dir && r.spend_inr != null && r.spend_inr < 0)) {
      const refAmt = r.amount_inr ?? Math.abs(r.spend_inr ?? 0);
      refundTotal += refAmt;
      if ((r.expense_type ?? '').toLowerCase() === 'business') businessSpend -= refAmt;
      else personalSpend -= refAmt;
    } else if (dir === 'transfer') {
      transferTotal += amt;
    } else if (dir === 'investment') {
      investmentTotal += amt;
    } else if (dir === 'loan_in') {
      loanInTotal += amt;
    } else if (dir === 'loan_repay') {
      loanRepayTotal += amt;
    } else if (dir === 'income') {
      totalIncome += amt;
      if (isOneOffIncome(r)) {
        oneOffIncome += amt;
        oneOffRecords.push(r);
      } else {
        recurringIncome += amt;
      }
    }

    if (isCardInterest(r)) {
      cardInterestTotal += amt;
      cardInterestRecords.push(r);
    }

    if (r.balance_inr != null) {
      if (!latestBalanceDate || r.date >= latestBalanceDate) {
        latestBalanceDate = r.date;
        latestBalanceInr = r.balance_inr;
      }
    }
  }

  const netSpending = Math.max(0, grossExpense - refundTotal);
  const monthsCount = Math.max(1, monthsCovered(records).length);
  const monthlyBurnRate = netSpending / monthsCount;
  const personalBurnRate = Math.max(0, personalSpend) / monthsCount;
  const businessBurnRate = Math.max(0, businessSpend) / monthsCount;
  const monthlyRecurringRunRate = recurringIncome / monthsCount;
  const savingsRate = totalIncome > 0 ? ((totalIncome - netSpending) / totalIncome) * 100 : 0;
  const investmentRate = totalIncome > 0 ? (investmentTotal / totalIncome) * 100 : 0;
  const runwayMonths =
    latestBalanceInr != null && monthlyBurnRate > 0
      ? latestBalanceInr / monthlyBurnRate
      : undefined;

  return {
    hasFinanceSchema,
    grossExpense,
    refundTotal,
    netSpending,
    transferTotal,
    investmentTotal,
    loanInTotal,
    loanRepayTotal,
    totalIncome,
    recurringIncome,
    oneOffIncome,
    monthlyRecurringRunRate,
    monthlyBurnRate,
    personalBurnRate,
    businessBurnRate,
    personalSpend: Math.max(0, personalSpend),
    businessSpend: Math.max(0, businessSpend),
    savingsRate,
    investmentRate,
    latestBalanceInr,
    latestBalanceDate,
    runwayMonths,
    cardInterestTotal,
    cardInterestCount: cardInterestRecords.length,
    cardInterestRecords,
    oneOffRecords,
    monthsCount,
  };
}

/** Group records that share a link_id (EVT-*) to join finance, calendar, and journal rows. */
export function groupLinkedEvents(records: YearRecord[]): LinkedEventGroup[] {
  const map = new Map<string, YearRecord[]>();
  for (const r of records) {
    if (!r.link_id) continue;
    const list = map.get(r.link_id) ?? [];
    list.push(r);
    map.set(r.link_id, list);
  }
  const groups: LinkedEventGroup[] = [];
  for (const [linkId, list] of map.entries()) {
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    let totalSpend = 0;
    let totalIncome = 0;
    const sources = new Set<string>();
    for (const r of sorted) {
      sources.add(r.source);
      if (r.spend_inr != null) totalSpend += r.spend_inr;
      if (r.direction === 'income' && r.amount_inr != null) totalIncome += r.amount_inr;
    }
    const first = sorted[0]?.date ?? '';
    const last = sorted[sorted.length - 1]?.date ?? '';
    groups.push({
      linkId,
      records: sorted,
      totalSpend,
      totalIncome,
      sources: [...sources],
      dateRange: first === last ? first : `${first} → ${last}`,
    });
  }
  return groups.sort((a, b) => (a.records[0]?.date ?? '').localeCompare(b.records[0]?.date ?? ''));
}

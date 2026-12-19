export type MoneyDirection =
  | 'expense'
  | 'income'
  | 'investment'
  | 'transfer'
  | 'refund'
  | 'loan_in'
  | 'loan_repay';

export interface YearRecord {
  id: string; // "E1", "E2", ... stable
  row_id?: string; // R0001.. dedupe key in new schema
  csvRow?: number; // 1-based CSV row number (header = row 1, first data row = row 2)
  date: string; // YYYY-MM-DD
  source: string; // bank | card | journal | calendar | activity | project_log | retro | custom
  account?: string; // HDFC Savings | ICICI Credit Card
  category: string;
  subcategory?: string;
  merchant?: string;
  raw_narration?: string;
  description: string;
  direction?: MoneyDirection | string;
  amount_inr?: number;
  payment_mode?: string;
  necessity?: string; // need | want | saving | neutral
  expense_type?: string; // personal | business
  balance_inr?: number;
  project?: string;
  link_id?: string; // EVT-* join key
  hours?: number;
  sleep_hours?: number;
  mood?: number; // 1-5
  energy?: number; // 1-5
  spend_inr?: number; // normalized spending (+expense, -refund; undefined for transfer/investment/loans/income)
  tags?: string;
  private: boolean;
  file: string;
}

export interface CategoryMappingRule {
  match_pattern_regex: string;
  merchant_clean: string;
  category: string;
  subcategory: string;
  necessity: string;
  expense_type: string;
  notes?: string;
}

export interface DataDictionaryEntry {
  column: string;
  type_or_values: string;
  description: string;
  how_it_is_used: string;
}

export type CsvDatasetKind = 'ledger' | 'mapping' | 'dictionary';

export interface CsvDataset {
  id: string; // filename e.g. 'yearwise_master_2026.csv'
  filename: string;
  title: string;
  kind: CsvDatasetKind;
  description: string;
  bundled: boolean;
  records: YearRecord[];
  mappingRules?: CategoryMappingRule[];
  dictionaryEntries?: DataDictionaryEntry[];
  added: number;
  skipped: number;
  badDates: number;
}

export interface Correction {
  id: string;
  text: string;
  createdAt: number;
}

export type InsightType = 'pattern' | 'turning_point' | 'blind_spot' | 'drain' | 'energy';
export type Confidence = 'high' | 'medium' | 'low' | 'none';
export type PrivacyMode = 'private' | 'shareable';

export interface Insight {
  title: string;
  type: InsightType;
  finding: string;
  stat?: string;
  statLabel?: string;
  evidence: string[];
  confidence: Confidence;
  confidenceAdjusted?: boolean;
  evidenceCount?: number;
  evidenceMonths?: number;
  caveat: string;
}

export interface InsightsResult {
  summary: string;
  insights: Insight[];
  thin_evidence: string[];
  engine: 'claude' | 'local';
  createdAt: number;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
  evidence?: string[];
  engine?: 'claude' | 'local';
  ts: number;
}

export interface PlanGoal {
  title: string;
  why: string;
  evidence: string[];
  firstStep: string;
  check: string;
  lighterMonths: string;
  confidence?: Confidence;
  confidenceAdjusted?: boolean;
  evidenceCount?: number;
  evidenceMonths?: number;
  caveat?: string;
}

export interface PlanActionItem {
  title: string;
  detail: string;
  insightTitle: string;
  evidence: string[];
}

export interface StopStartContinue {
  stop: PlanActionItem[];
  start: PlanActionItem[];
  continue: PlanActionItem[];
}

export interface PlanResult {
  capacity: string;
  capacityEvidence: string[];
  goals: PlanGoal[];
  quarters: { q: string; text: string }[];
  stops: string[];
  risks: string[];
  stopStartContinue?: StopStartContinue;
  engine: 'claude' | 'local';
  createdAt: number;
}

export type Tone = 'warm' | 'professional' | 'playful';

export interface StoryResult {
  title: string;
  body: string;
  createdAt: number;
  tone: Tone;
  publicCount: number;
  privateCount: number;
  engine: 'claude' | 'local';
}

export interface Session {
  email: string;
  name: string;
  userHash: string;
  token: string;
  loginAt: number;
}

export interface Account {
  email: string;
  name: string;
  userHash: string;
  createdAt?: number;
}

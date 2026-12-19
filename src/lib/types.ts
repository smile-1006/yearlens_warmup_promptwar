export interface YearRecord {
  id: string; // "E1", "E2", ... stable
  csvRow?: number; // 1-based CSV row number (header = row 1, first data row = row 2)
  date: string; // YYYY-MM-DD
  source: string; // journal | calendar | expense | activity | project_log | retro | custom
  category: string;
  project?: string;
  description: string;
  hours?: number;
  sleep_hours?: number;
  mood?: number; // 1-5
  energy?: number; // 1-5
  spend_inr?: number;
  tags?: string;
  private: boolean;
  file: string;
}

export interface Correction {
  id: string;
  text: string;
  createdAt: number;
}

export type InsightType = 'pattern' | 'turning_point' | 'blind_spot' | 'drain' | 'energy';
export type Confidence = 'high' | 'medium' | 'low';
export type PrivacyMode = 'private' | 'shareable';

export interface Insight {
  title: string;
  type: InsightType;
  finding: string;
  stat?: string;
  statLabel?: string;
  evidence: string[];
  confidence: Confidence;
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

import type { YearRecord, Confidence } from './types';

const CONF_RANK: Record<Confidence, number> = {
  none: 0,
  low: 1,
  medium: 2,
  high: 3,
};

export interface ConfidenceGrade {
  level: Confidence;
  count: number;
  months: number;
  reason: string;
}

/** Grade evidence confidence purely from valid unique records and distinct months. */
export function gradeConfidence(
  evidenceIds: string[],
  recordById: ReadonlyMap<string, YearRecord>
): ConfidenceGrade {
  const seen = new Set<string>();
  const monthSet = new Set<string>();

  for (const id of evidenceIds) {
    if (seen.has(id)) continue;
    const rec = recordById.get(id);
    if (!rec) continue;
    seen.add(id);
    monthSet.add(rec.date.slice(0, 7));
  }

  const count = seen.size;
  const months = monthSet.size;

  let level: Confidence = 'none';
  let reason = 'No valid supporting records cited.';
  if (count >= 5 && months >= 2) {
    level = 'high';
    reason = `${count} records across ${months} months.`;
  } else if (count >= 3) {
    level = 'medium';
    reason =
      count >= 5
        ? `${count} records but only ${months} month.`
        : `${count} records across ${months} month${months === 1 ? '' : 's'}.`;
  } else if (count >= 1) {
    level = 'low';
    reason = `Only ${count} record${count === 1 ? '' : 's'} across ${months} month${months === 1 ? '' : 's'}.`;
  }

  return { level, count, months, reason };
}

/** Override AI-claimed confidence with code-computed confidence. */
export function enforceConfidence<
  T extends {
    confidence?: Confidence;
    caveat?: string;
    evidence?: string[];
  },
>(
  item: T,
  recordById: ReadonlyMap<string, YearRecord>
): T & {
  confidence: Confidence;
  confidenceAdjusted?: boolean;
  evidenceCount: number;
  evidenceMonths: number;
} {
  const ids = Array.isArray(item.evidence) ? item.evidence : [];
  const grade = gradeConfidence(ids, recordById);
  const claimed = item.confidence ?? grade.level;
  const adjusted = CONF_RANK[claimed] > CONF_RANK[grade.level];

  const parts: string[] = [];
  if (item.caveat?.trim()) parts.push(item.caveat.trim());
  if (adjusted) parts.push(`Confidence adjusted: ${grade.reason}`);
  if (grade.count < 3) {
    parts.push(`Evidence is thin: only ${grade.count} record${grade.count === 1 ? '' : 's'}.`);
  }

  return {
    ...item,
    confidence: grade.level,
    ...(adjusted ? { confidenceAdjusted: true } : {}),
    evidenceCount: grade.count,
    evidenceMonths: grade.months,
    caveat: parts.join(' '),
  };
}

/** Flag sentences containing numbers or percentages that lack an [E#] citation. */
export function flagUncited(text: string): string {
  if (!text) return text;
  // Split into sentence chunks while preserving trailing separators.
  const parts = text.split(/(?<=[.!?])\s+/);
  return parts
    .map((sentence) => {
      const hasMetric = /\d|%/.test(sentence);
      const hasCitation = /\[E\d+\]/.test(sentence);
      if (!hasMetric || hasCitation) return sentence;
      return `${sentence} (no record cited)`;
    })
    .join(' ');
}

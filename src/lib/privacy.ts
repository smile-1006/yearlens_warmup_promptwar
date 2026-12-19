import type { YearRecord, PrivacyMode } from './types';

function normalizeForLeakCheck(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * LEAK GUARD: verifies that no private record content surfaces in a generated story.
 * Checks exact fragments and punctuation-normalized 4-word phrases from private record descriptions.
 * Returns the offending snippet (redacted to 60 chars) or null when clean.
 */
export function leakGuard(storyText: string, records: YearRecord[]): string | null {
  const lower = storyText.toLowerCase();
  const normalizedStory = ` ${normalizeForLeakCheck(storyText)} `;
  for (const r of records) {
    if (!r.private) continue;
    const desc = r.description.trim();
    if (desc.length < 12) continue;

    const descLower = desc.toLowerCase();
    const fragment = descLower.slice(0, 40);
    if (lower.includes(fragment)) {
      return desc.slice(0, 60);
    }

    const words = normalizeForLeakCheck(desc).split(' ').filter((w) => w.length >= 2);
    if (words.length >= 4) {
      for (let i = 0; i <= words.length - 4; i++) {
        const phrase = words.slice(i, i + 4).join(' ');
        if (phrase.length >= 16 && normalizedStory.includes(` ${phrase} `)) {
          return desc.slice(0, 60);
        }
      }
    }
  }
  return null;
}

export function publicRecords(records: YearRecord[]): YearRecord[] {
  return records.filter((r) => !r.private);
}

export function filterRecordsByPrivacy(records: YearRecord[], mode: PrivacyMode): YearRecord[] {
  return mode === 'shareable' ? publicRecords(records) : records;
}

export function filterEvidenceIds(
  ids: string[],
  recordById: ReadonlyMap<string, YearRecord>,
  mode: PrivacyMode
): string[] {
  if (mode === 'private') return ids;
  return ids.filter((id) => {
    const r = recordById.get(id);
    return r ? !r.private : false;
  });
}

export function countHiddenPrivate(
  ids: string[],
  recordById: ReadonlyMap<string, YearRecord>
): number {
  let count = 0;
  for (const id of ids) {
    if (recordById.get(id)?.private) count++;
  }
  return count;
}

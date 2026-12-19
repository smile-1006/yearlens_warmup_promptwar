import type { YearRecord, StoryResult } from './types';

// LEAK GUARD: a private record must never surface in a story.
// Returns the offending snippet or null when the story is clean.
export function leakGuard(storyText: string, records: YearRecord[]): string | null {
  const lower = storyText.toLowerCase();
  for (const r of records) {
    if (!r.private) continue;
    const desc = r.description.trim();
    if (desc.length < 15) continue;
    const fragment = desc.slice(0, 40).toLowerCase();
    if (lower.includes(fragment)) {
      return desc.slice(0, 60);
    }
  }
  return null;
}

export function publicRecords(records: YearRecord[]): YearRecord[] {
  return records.filter((r) => !r.private);
}

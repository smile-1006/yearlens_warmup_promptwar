import type { YearRecord } from './types';

// Journal .txt/.md: entries start at a heading or line beginning with YYYY-MM-DD.
export function parseJournal(text: string, fileName: string): YearRecord[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const entries: { date: string; body: string[] }[] = [];
  const dateRe = /^\s*#{0,3}\s*(\d{4}-\d{2}-\d{2})/;

  for (const line of lines) {
    const m = line.match(dateRe);
    if (m) {
      entries.push({ date: m[1], body: [] });
    } else if (entries.length > 0) {
      entries[entries.length - 1].body.push(line);
    }
  }

  const records: YearRecord[] = [];
  for (const e of entries) {
    const body = e.body.join('\n').trim();
    if (!body) continue;
    records.push({
      id: '',
      date: e.date,
      source: 'journal',
      category: 'journal',
      description: body,
      private: false,
      file: fileName,
    });
  }
  return records;
}

// Minimal .ics parser: VEVENT blocks with DTSTART (date form) + SUMMARY.
export function parseIcs(text: string, fileName: string): YearRecord[] {
  const records: YearRecord[] = [];
  const blocks = text.split(/BEGIN:VEVENT/).slice(1);
  for (const block of blocks) {
    const endIdx = block.indexOf('END:VEVENT');
    const body = endIdx >= 0 ? block.slice(0, endIdx) : block;
    const dt = body.match(/DTSTART[^:]*:(\d{4})(\d{2})(\d{2})/);
    const summary = body.match(/SUMMARY[^:]*:(.*)/);
    if (!dt) continue;
    records.push({
      id: '',
      date: `${dt[1]}-${dt[2]}-${dt[3]}`,
      source: 'calendar',
      category: 'calendar',
      description: summary ? summary[1].trim() : 'Event',
      private: false,
      file: fileName,
    });
  }
  return records;
}

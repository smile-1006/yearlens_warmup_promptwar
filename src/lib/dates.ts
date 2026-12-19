// Parse flexible dates into YYYY-MM-DD. Returns null when unparseable.
const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  january: 1, february: 2, march: 3, april: 4, june: 6, july: 7,
  august: 8, september: 9, october: 10, november: 11, december: 12,
};

export function parseDate(raw: unknown): string | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;

  // ics format: 20260304 or 20260304T090000Z
  const ics = s.match(/^(\d{4})(\d{2})(\d{2})(?:T|$)/);
  if (ics) {
    const d = build(+ics[1], +ics[2], +ics[3]);
    if (d) return d;
  }

  // YYYY-MM-DD or YYYY/MM/DD
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) {
    const d = build(+m[1], +m[2], +m[3]);
    if (d) return d;
  }

  // DD/MM/YYYY or DD-MM-YYYY (day-first preferred)
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) {
    let day = +m[1];
    let month = +m[2];
    if (month > 12 && day <= 12) {
      [day, month] = [month, day];
    }
    const d = build(+m[3], month, day);
    if (d) return d;
  }

  // "Mar 4 2026" or "Mar 4, 2026" or "4 Mar 2026"
  m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/);
  if (m) {
    const month = MONTHS[m[1].toLowerCase()];
    if (month) {
      const d = build(+m[3], month, +m[2]);
      if (d) return d;
    }
  }
  m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})/);
  if (m) {
    const month = MONTHS[m[2].toLowerCase()];
    if (month) {
      const d = build(+m[3], month, +m[1]);
      if (d) return d;
    }
  }

  // last resort: Date parse (accepts ISO-like inputs)
  const t = Date.parse(s);
  if (!Number.isNaN(t)) {
    const dt = new Date(t);
    const d = build(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
    if (d) return d;
  }
  return null;
}

function build(y: number, m: number, d: number): string | null {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function monthOf(date: string): string {
  return date.slice(0, 7); // YYYY-MM
}

export function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en', { month: 'short', year: 'numeric' });
}

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function monthFullName(ym: string): string {
  const m = Number(ym.split('-')[1]);
  return MONTH_NAMES[m - 1] ?? ym;
}

const UINT32_RANGE = 0x100000000;
const UNBIASED_LIMIT = UINT32_RANGE - (UINT32_RANGE % 10);

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

/** Generate a cryptographically strong random hex string. */
export function randomHex(byteLength = 16): string {
  const buf = new Uint8Array(byteLength);
  crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

/** Constant-time string comparison to reduce timing side channels. */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** CSPRNG 6-digit OTP using rejection sampling to eliminate modulo bias. */
export function randomOtp(): string {
  const buf = new Uint32Array(1);
  const digits: string[] = [];
  for (let i = 0; i < 6; i++) {
    let v: number;
    do {
      crypto.getRandomValues(buf);
      v = buf[0];
    } while (v >= UNBIASED_LIMIT);
    digits.push(String(v % 10));
  }
  return digits.join('');
}

/** Neutralize spreadsheet formula injection characters in CSV exports. */
export function sanitizeCsvCell(value: unknown): string {
  const raw = value == null ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

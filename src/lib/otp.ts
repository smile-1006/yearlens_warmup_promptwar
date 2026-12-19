import { sha256Hex, randomOtp, randomHex, constantTimeEqual } from './crypto.ts';

export const OTP_TTL_MS = 5 * 60 * 1000;
export const RESEND_COOLDOWN_S = 60;
export const MAX_ATTEMPTS = 5;
export const RATE_WINDOW_MS = 15 * 60 * 1000;
export const MAX_SENDS_PER_WINDOW = 5;

const OTP_KEY_PREFIX = 'yearlin:otp:';
const RATE_KEY_PREFIX = 'yearlin:otp_rate:';
const OTP_RE = /^\d{6}$/;

interface OtpState {
  salt: string;
  hash: string;
  exp: number;
  attempts: number;
  sentAt: number;
}

function key(email: string): string {
  return `${OTP_KEY_PREFIX}${email.trim().toLowerCase()}`;
}

function rateKey(email: string): string {
  return `${RATE_KEY_PREFIX}${email.trim().toLowerCase()}`;
}

function load(email: string): OtpState | null {
  try {
    const raw = localStorage.getItem(key(email));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OtpState>;
    if (
      typeof parsed.salt !== 'string' ||
      typeof parsed.hash !== 'string' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.attempts !== 'number' ||
      typeof parsed.sentAt !== 'number'
    ) {
      return null;
    }
    return parsed as OtpState;
  } catch {
    return null;
  }
}

function save(email: string, s: OtpState): void {
  try {
    localStorage.setItem(key(email), JSON.stringify(s));
  } catch {
    // storage quota or privacy mode; surface via missing OTP state on verify
  }
}

function loadSendHistory(email: string, now: number): number[] {
  try {
    const raw = localStorage.getItem(rateKey(email));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((ts): ts is number => typeof ts === 'number' && Number.isFinite(ts) && now - ts < RATE_WINDOW_MS);
  } catch {
    return [];
  }
}

function recordSend(email: string, now: number): void {
  const history = loadSendHistory(email, now);
  history.push(now);
  try {
    localStorage.setItem(rateKey(email), JSON.stringify(history));
  } catch {
    // ignore storage failures
  }
}

export function clearOtp(email: string): void {
  try {
    localStorage.removeItem(key(email));
  } catch {
    // ignore
  }
}

/** Remaining seconds if the email is currently rate-limited for OTP sends. */
export function sendRateLimitSeconds(email: string, now = Date.now()): number {
  const history = loadSendHistory(email, now);
  if (history.length < MAX_SENDS_PER_WINDOW) return 0;
  const oldest = Math.min(...history);
  return Math.max(0, Math.ceil((RATE_WINDOW_MS - (now - oldest)) / 1000));
}

export function attemptsRemaining(email: string): number {
  const s = load(email);
  if (!s) return MAX_ATTEMPTS;
  return Math.max(0, MAX_ATTEMPTS - s.attempts);
}

/** Generate a salted SHA-256 hashed 6-digit OTP; never persists the plaintext code. */
export async function createOtp(email: string, now = Date.now()): Promise<string> {
  const norm = email.trim().toLowerCase();
  const code = randomOtp();
  const salt = randomHex(16);
  const hash = await sha256Hex(`${salt}:${norm}:${code}`);
  save(norm, {
    salt,
    hash,
    exp: now + OTP_TTL_MS,
    attempts: 0,
    sentAt: now,
  });
  recordSend(norm, now);
  return code;
}

export type OtpVerifyResult = 'ok' | 'expired' | 'locked' | 'wrong' | 'invalid' | 'none';

export async function verifyOtp(email: string, code: string, now = Date.now()): Promise<OtpVerifyResult> {
  const norm = email.trim().toLowerCase();
  const trimmed = code.trim();
  if (!OTP_RE.test(trimmed)) return 'invalid';

  const s = load(norm);
  if (!s) return 'none';
  if (now > s.exp) {
    clearOtp(norm);
    return 'expired';
  }
  if (s.attempts >= MAX_ATTEMPTS) return 'locked';

  const candidate = await sha256Hex(`${s.salt}:${norm}:${trimmed}`);
  if (!constantTimeEqual(candidate, s.hash)) {
    const nextAttempts = s.attempts + 1;
    save(norm, { ...s, attempts: nextAttempts });
    return nextAttempts >= MAX_ATTEMPTS ? 'locked' : 'wrong';
  }

  clearOtp(norm);
  return 'ok';
}

export function resendIn(email: string, now = Date.now()): number {
  const s = load(email);
  if (!s) return 0;
  const left = RESEND_COOLDOWN_S - Math.floor((now - s.sentAt) / 1000);
  return Math.max(0, left);
}

export function otpExpiresIn(email: string, now = Date.now()): number {
  const s = load(email);
  if (!s) return 0;
  return Math.max(0, Math.ceil((s.exp - now) / 1000));
}

export function otpErrorText(result: OtpVerifyResult): string {
  switch (result) {
    case 'invalid':
      return 'Enter a valid 6-digit numeric code.';
    case 'wrong':
      return 'That code is not right. Try again.';
    case 'locked':
      return 'Too many wrong attempts. Send a new code to continue.';
    case 'expired':
      return 'That code has expired. Send a new one.';
    default:
      return 'Send a code first.';
  }
}

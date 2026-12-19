import { sha256Hex, randomOtp } from './crypto';

export const OTP_TTL_MS = 5 * 60 * 1000;
export const RESEND_COOLDOWN_S = 60;
export const MAX_ATTEMPTS = 5;

interface OtpState {
  hash: string;
  exp: number;
  attempts: number;
  sentAt: number;
}

function key(email: string) {
  return `yw:otp:${email.toLowerCase()}`;
}

function load(email: string): OtpState | null {
  try {
    const raw = localStorage.getItem(key(email));
    return raw ? (JSON.parse(raw) as OtpState) : null;
  } catch {
    return null;
  }
}

function save(email: string, s: OtpState) {
  localStorage.setItem(key(email), JSON.stringify(s));
}

export function clearOtp(email: string) {
  localStorage.removeItem(key(email));
}

export async function createOtp(email: string): Promise<string> {
  const code = randomOtp();
  const hash = await sha256Hex(email.toLowerCase() + code);
  save(email, { hash, exp: Date.now() + OTP_TTL_MS, attempts: 0, sentAt: Date.now() });
  return code;
}

export type OtpVerifyResult = 'ok' | 'expired' | 'locked' | 'wrong' | 'none';

export async function verifyOtp(email: string, code: string): Promise<OtpVerifyResult> {
  const s = load(email);
  if (!s) return 'none';
  if (Date.now() > s.exp) return 'expired';
  if (s.attempts >= MAX_ATTEMPTS) return 'locked';
  const hash = await sha256Hex(email.toLowerCase() + code.trim());
  if (hash !== s.hash) {
    s.attempts += 1;
    save(email, s);
    return s.attempts >= MAX_ATTEMPTS ? 'locked' : 'wrong';
  }
  clearOtp(email);
  return 'ok';
}

export function resendIn(email: string): number {
  const s = load(email);
  if (!s) return 0;
  const left = RESEND_COOLDOWN_S - Math.floor((Date.now() - s.sentAt) / 1000);
  return Math.max(0, left);
}

export function otpErrorText(result: OtpVerifyResult): string {
  switch (result) {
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

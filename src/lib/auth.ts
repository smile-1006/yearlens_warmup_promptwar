import type { Account } from './types';
import { sha256Hex } from './crypto.ts';

const ACCOUNTS_KEY = 'yearlin:accounts';
const LEGACY_ACCOUNTS_KEY = 'yw:accounts';

export const MAX_NAME_LENGTH = 80;
export const MAX_EMAIL_LENGTH = 254;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  const norm = normalizeEmail(email);
  return norm.length > 0 && norm.length <= MAX_EMAIL_LENGTH && EMAIL_RE.test(norm);
}

export function sanitizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME_LENGTH);
}

export function isValidAccount(v: unknown): v is Account {
  if (!v || typeof v !== 'object') return false;
  const obj = v as Record<string, unknown>;
  return (
    typeof obj.email === 'string' &&
    obj.email.length > 0 &&
    typeof obj.name === 'string' &&
    typeof obj.userHash === 'string' &&
    obj.userHash.length >= 12
  );
}

export function getAccounts(): Account[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY) ?? localStorage.getItem(LEGACY_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidAccount);
  } catch {
    return [];
  }
}

export function findAccount(email: string): Account | undefined {
  const norm = normalizeEmail(email);
  return getAccounts().find((a) => normalizeEmail(a.email) === norm);
}

/** Derive a stable non-reversible SHA-256 user namespace hash from an email address. */
export async function deriveUserHash(email: string): Promise<string> {
  const digest = await sha256Hex(`yearlin-user:${normalizeEmail(email)}`);
  return digest.slice(0, 24);
}

export async function createAccount(email: string, name: string): Promise<Account> {
  const norm = normalizeEmail(email);
  const cleanName = sanitizeName(name);
  if (!isValidEmail(norm)) {
    throw new Error('Invalid email address.');
  }
  if (!cleanName) {
    throw new Error('Name is required.');
  }
  const existing = findAccount(norm);
  if (existing) {
    throw new Error('An account with this email already exists.');
  }
  const acc: Account = {
    email: norm,
    name: cleanName,
    userHash: await deriveUserHash(norm),
    createdAt: Date.now(),
  };
  const all = [...getAccounts(), acc];
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(all));
  return acc;
}

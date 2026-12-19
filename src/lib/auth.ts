import type { Account } from './types';
import { sha256Hex } from './crypto';

const ACCOUNTS_KEY = 'yw:accounts';

export function getAccounts(): Account[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    return raw ? (JSON.parse(raw) as Account[]) : [];
  } catch {
    return [];
  }
}

export function findAccount(email: string): Account | undefined {
  return getAccounts().find((a) => a.email === email.trim().toLowerCase());
}

export function createAccount(email: string, name: string): Account {
  const acc: Account = {
    email: email.trim().toLowerCase(),
    name: name.trim(),
    userHash: sha256HexSync(email.trim().toLowerCase()),
  };
  const all = getAccounts();
  all.push(acc);
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(all));
  return acc;
}

// sync hash for storage prefixes (the OTP hash uses async crypto.subtle)
function sha256HexSync(s: string): string {
  let h1 = 0xdeadbeef ^ s.length;
  let h2 = 0x41c6ce57 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(12, '0');
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

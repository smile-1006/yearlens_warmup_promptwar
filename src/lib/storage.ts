import type { Session } from './types';

const SESSION_KEY = 'yw:session';

export function getSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    if (Date.now() - s.loginAt > 7 * 24 * 60 * 60 * 1000) {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

export function setSession(s: Session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(s));
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

export function userKey(k: string): string {
  const h = getSession()?.userHash ?? 'guest';
  return `yw:${h}:${k}`;
}

export function loadJSON<T>(k: string, def: T): T {
  try {
    const raw = localStorage.getItem(userKey(k));
    if (raw === null) return def;
    return JSON.parse(raw) as T;
  } catch {
    return def;
  }
}

export function saveJSON(k: string, v: unknown) {
  localStorage.setItem(userKey(k), JSON.stringify(v));
}

export function removeKey(k: string) {
  localStorage.removeItem(userKey(k));
}

export function clearAllForUser(userHash: string) {
  const prefix = `yw:${userHash}:`;
  const toRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(prefix)) toRemove.push(k);
  }
  toRemove.forEach((k) => localStorage.removeItem(k));
}

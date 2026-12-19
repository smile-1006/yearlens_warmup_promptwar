import type { Session, PrivacyMode } from './types';
import { SESSION_TTL_MS } from './constants.ts';

const SESSION_KEY = 'yearlin:session';
const CLAUDE_KEY_STORAGE = 'yearlin:anthropic_key';
const CLAUDE_MODEL_STORAGE = 'yearlin:anthropic_model';

export const DEFAULT_CLAUDE_MODEL = 'gemini-2.5-flash';

function isValidSession(v: unknown): v is Session {
  if (!v || typeof v !== 'object') return false;
  const s = v as Record<string, unknown>;
  return (
    typeof s.email === 'string' &&
    s.email.length > 0 &&
    typeof s.name === 'string' &&
    typeof s.userHash === 'string' &&
    s.userHash.length > 0 &&
    typeof s.loginAt === 'number' &&
    Number.isFinite(s.loginAt)
  );
}

/** Read and validate the persisted user session, clearing it if expired or malformed. */
export function getSession(now = Date.now()): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!isValidSession(parsed)) {
      clearSession();
      return null;
    }
    if (now - parsed.loginAt > SESSION_TTL_MS) {
      clearSession();
      return null;
    }
    return {
      ...parsed,
      token: typeof parsed.token === 'string' ? parsed.token : '',
    };
  } catch {
    return null;
  }
}

/** Persist the active user session to localStorage. */
export function setSession(s: Session): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  } catch {
    // ignore storage errors
  }
}

/** Remove the active user session from localStorage. */
export function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

/** Build a namespaced localStorage key for the given or current user. */
export function userKey(k: string, userHash?: string): string {
  const h = userHash ?? getSession()?.userHash ?? 'guest';
  return `yearlin:${h}:${k}`;
}

/** Load and parse a JSON value from user-scoped localStorage, returning def on failure. */
export function loadJSON<T>(k: string, def: T, userHash?: string): T {
  try {
    const raw = localStorage.getItem(userKey(k, userHash));
    if (raw === null) return def;
    return JSON.parse(raw) as T;
  } catch {
    return def;
  }
}

/** Serialize and save a JSON value to user-scoped localStorage. */
export function saveJSON(k: string, v: unknown, userHash?: string): void {
  try {
    localStorage.setItem(userKey(k, userHash), JSON.stringify(v));
  } catch {
    // ignore quota errors gracefully
  }
}

/** Remove a user-scoped key from localStorage. */
export function removeKey(k: string, userHash?: string): void {
  try {
    localStorage.removeItem(userKey(k, userHash));
  } catch {
    // ignore
  }
}

/** Delete all persisted data for a specific userHash. */
export function clearAllForUser(userHash: string): void {
  try {
    const prefix = `yearlin:${userHash}:`;
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) toRemove.push(k);
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}

/** Read the user's preferred privacy mode ('private' or 'shareable'). */
export function getPrivacyMode(userHash?: string): PrivacyMode {
  const mode = loadJSON<string>('privacyMode', 'private', userHash);
  return mode === 'shareable' ? 'shareable' : 'private';
}

/** Persist the user's preferred privacy mode. */
export function savePrivacyMode(mode: PrivacyMode, userHash?: string): void {
  saveJSON('privacyMode', mode, userHash);
}

/** Read the optional Google Gemini API key from sessionStorage. */
export function getClaudeKey(): string {
  try {
    return sessionStorage.getItem(CLAUDE_KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

/** Store the optional Google Gemini API key in sessionStorage (cleared on tab close). */
export function setClaudeKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) {
      sessionStorage.setItem(CLAUDE_KEY_STORAGE, trimmed);
    } else {
      sessionStorage.removeItem(CLAUDE_KEY_STORAGE);
    }
  } catch {
    // ignore
  }
}

/** Read the selected Gemini model from sessionStorage, defaulting to gemini-2.5-flash. */
export function getClaudeModel(): string {
  try {
    const stored = sessionStorage.getItem(CLAUDE_MODEL_STORAGE);
    if (!stored || !stored.trim().startsWith('gemini')) return DEFAULT_CLAUDE_MODEL;
    return stored.trim();
  } catch {
    return DEFAULT_CLAUDE_MODEL;
  }
}

/** Save the selected Gemini model in sessionStorage. */
export function setClaudeModel(model: string): void {
  try {
    const trimmed = model.trim() || DEFAULT_CLAUDE_MODEL;
    sessionStorage.setItem(CLAUDE_MODEL_STORAGE, trimmed);
  } catch {
    // ignore
  }
}

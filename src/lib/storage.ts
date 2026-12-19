import type { Session, PrivacyMode } from './types';

const SESSION_KEY = 'yearlin:session';
const LEGACY_SESSION_KEY = 'yw:session';
const CLAUDE_KEY_STORAGE = 'yearlin:anthropic_key';
const CLAUDE_MODEL_STORAGE = 'yearlin:anthropic_model';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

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

export function getSession(now = Date.now()): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY) ?? localStorage.getItem(LEGACY_SESSION_KEY);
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

export function setSession(s: Session): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  } catch {
    // ignore storage errors
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(LEGACY_SESSION_KEY);
  } catch {
    // ignore
  }
}

export function userKey(k: string, userHash?: string): string {
  const h = userHash ?? getSession()?.userHash ?? 'guest';
  return `yearlin:${h}:${k}`;
}

function legacyUserKey(k: string, userHash?: string): string {
  const h = userHash ?? getSession()?.userHash ?? 'guest';
  return `yw:${h}:${k}`;
}

export function loadJSON<T>(k: string, def: T, userHash?: string): T {
  try {
    const raw =
      localStorage.getItem(userKey(k, userHash)) ??
      localStorage.getItem(legacyUserKey(k, userHash));
    if (raw === null) return def;
    return JSON.parse(raw) as T;
  } catch {
    return def;
  }
}

export function saveJSON(k: string, v: unknown, userHash?: string): void {
  try {
    localStorage.setItem(userKey(k, userHash), JSON.stringify(v));
  } catch {
    // ignore quota errors gracefully
  }
}

export function removeKey(k: string, userHash?: string): void {
  try {
    localStorage.removeItem(userKey(k, userHash));
    localStorage.removeItem(legacyUserKey(k, userHash));
  } catch {
    // ignore
  }
}

export function clearAllForUser(userHash: string): void {
  try {
    const prefixes = [`yearlin:${userHash}:`, `yw:${userHash}:`];
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && prefixes.some((p) => k.startsWith(p))) toRemove.push(k);
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}

export function getPrivacyMode(userHash?: string): PrivacyMode {
  const mode = loadJSON<string>('privacyMode', 'private', userHash);
  return mode === 'shareable' ? 'shareable' : 'private';
}

export function savePrivacyMode(mode: PrivacyMode, userHash?: string): void {
  saveJSON('privacyMode', mode, userHash);
}

/** Store optional Anthropic API key in sessionStorage (cleared when tab closes) for better security. */
export function getClaudeKey(): string {
  try {
    return sessionStorage.getItem(CLAUDE_KEY_STORAGE) ?? localStorage.getItem('yw:anthropic_key') ?? '';
  } catch {
    return '';
  }
}

export function setClaudeKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) {
      sessionStorage.setItem(CLAUDE_KEY_STORAGE, trimmed);
    } else {
      sessionStorage.removeItem(CLAUDE_KEY_STORAGE);
    }
    // Always remove any legacy persistent copy in localStorage
    localStorage.removeItem('yw:anthropic_key');
  } catch {
    // ignore
  }
}

export function getClaudeModel(): string {
  try {
    const stored = sessionStorage.getItem(CLAUDE_MODEL_STORAGE);
    if (!stored || !stored.trim().startsWith('gemini')) return DEFAULT_CLAUDE_MODEL;
    return stored.trim();
  } catch {
    return DEFAULT_CLAUDE_MODEL;
  }
}

export function setClaudeModel(model: string): void {
  try {
    const trimmed = model.trim() || DEFAULT_CLAUDE_MODEL;
    sessionStorage.setItem(CLAUDE_MODEL_STORAGE, trimmed);
  } catch {
    // ignore
  }
}

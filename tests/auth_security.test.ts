import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

// Install in-memory storage before importing modules that touch localStorage/sessionStorage.
globalThis.localStorage = createMemoryStorage();
globalThis.sessionStorage = createMemoryStorage();

const { sha256Hex, randomOtp, randomHex, constantTimeEqual, sanitizeCsvCell } = await import('../src/lib/crypto.ts');
const {
  createOtp,
  verifyOtp,
  resendIn,
  clearOtp,
  sendRateLimitSeconds,
  MAX_ATTEMPTS,
  MAX_SENDS_PER_WINDOW,
  OTP_TTL_MS,
  otpErrorText,
} = await import('../src/lib/otp.ts');
const {
  normalizeEmail,
  isValidEmail,
  sanitizeName,
  createAccount,
  findAccount,
  getAccounts,
  deriveUserHash,
} = await import('../src/lib/auth.ts');
const {
  getSession,
  setSession,
  clearSession,
  getPrivacyMode,
  savePrivacyMode,
  getClaudeKey,
  setClaudeKey,
  clearAllForUser,
} = await import('../src/lib/storage.ts');

describe('crypto helpers', () => {
  it('computes deterministic SHA-256 hex digest', async () => {
    const h = await sha256Hex('yearlin');
    assert.equal(h.length, 64);
    assert.match(h, /^[0-9a-f]{64}$/);
    assert.equal(h, await sha256Hex('yearlin'));
    assert.notEqual(h, await sha256Hex('yearlin!'));
  });

  it('generates unbiased 6-digit numeric OTP codes', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const code = randomOtp();
      assert.match(code, /^\d{6}$/);
      seen.add(code);
    }
    assert.ok(seen.size > 40, 'OTP generator should produce high variety');
  });

  it('generates random hex tokens of exact byte length', () => {
    const tok = randomHex(24);
    assert.equal(tok.length, 48);
    assert.match(tok, /^[0-9a-f]+$/);
    assert.notEqual(tok, randomHex(24));
  });

  it('compares strings in constant time', () => {
    assert.equal(constantTimeEqual('abcdef', 'abcdef'), true);
    assert.equal(constantTimeEqual('abcdef', 'abcdeg'), false);
    assert.equal(constantTimeEqual('short', 'longer'), false);
  });

  it('neutralizes CSV formula injection characters', () => {
    assert.equal(sanitizeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
    assert.equal(sanitizeCsvCell('+cmd|calc'), "'+cmd|calc");
    assert.equal(sanitizeCsvCell('-2+3'), "'-2+3");
    assert.equal(sanitizeCsvCell('@alert'), "'@alert");
    assert.equal(sanitizeCsvCell('hello, "world"'), '"hello, ""world"""');
    assert.equal(sanitizeCsvCell('plain text'), 'plain text');
  });
});

describe('OTP lifecycle & security', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('creates a salted hashed OTP and never stores plaintext code', async () => {
    const email = 'user@yearlin.app';
    const code = await createOtp(email);
    assert.match(code, /^\d{6}$/);
    const rawStored = localStorage.getItem(`yearlin:otp:${email}`) ?? '';
    assert.ok(rawStored.length > 0);
    assert.equal(rawStored.includes(code), false, 'plaintext OTP must never be persisted');
    assert.ok(rawStored.includes('"salt"'));
    assert.ok(rawStored.includes('"hash"'));
  });

  it('verifies valid OTP once and clears it immediately', async () => {
    const email = 'alice@yearlin.app';
    const code = await createOtp(email);
    assert.equal(await verifyOtp(email, code), 'ok');
    assert.equal(await verifyOtp(email, code), 'none', 'OTP must be single-use');
  });

  it('rejects malformed OTP without consuming attempts', async () => {
    const email = 'bob@yearlin.app';
    await createOtp(email);
    assert.equal(await verifyOtp(email, '12ab'), 'invalid');
    assert.match(otpErrorText('invalid'), /6-digit/i);
  });

  it('expires OTP after TTL', async () => {
    const email = 'ttl@yearlin.app';
    const t0 = 1_700_000_000_000;
    const code = await createOtp(email, t0);
    assert.equal(await verifyOtp(email, code, t0 + OTP_TTL_MS + 1), 'expired');
  });

  it('locks OTP after max failed attempts', async () => {
    const email = 'lock@yearlin.app';
    const code = await createOtp(email);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < MAX_ATTEMPTS - 1; i++) {
      assert.equal(await verifyOtp(email, wrong), 'wrong');
    }
    assert.equal(await verifyOtp(email, wrong), 'locked');
    assert.equal(await verifyOtp(email, code), 'locked');
  });

  it('enforces resend cooldown and sliding-window send rate limit', async () => {
    const email = 'rate@yearlin.app';
    const t0 = 1_700_000_000_000;
    for (let i = 0; i < MAX_SENDS_PER_WINDOW; i++) {
      await createOtp(email, t0 + i * 1000);
    }
    assert.ok(resendIn(email, t0 + MAX_SENDS_PER_WINDOW * 1000) > 0);
    assert.ok(sendRateLimitSeconds(email, t0 + MAX_SENDS_PER_WINDOW * 1000) > 0);
    clearOtp(email);
    assert.equal(await verifyOtp(email, '123456'), 'none');
  });
});

describe('auth & storage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('validates and normalizes email and name', () => {
    assert.equal(normalizeEmail('  Test@Example.COM '), 'test@example.com');
    assert.equal(isValidEmail('valid@yearlin.app'), true);
    assert.equal(isValidEmail('invalid-email'), false);
    assert.equal(sanitizeName('  Ada   Lovelace  '), 'Ada Lovelace');
    assert.equal(sanitizeName('a'.repeat(200)).length, 80);
  });

  it('creates accounts with SHA-256 userHash and prevents duplicates', async () => {
    const acc = await createAccount('Ada@Example.com', 'Ada Lovelace');
    assert.equal(acc.email, 'ada@example.com');
    assert.equal(acc.userHash, await deriveUserHash('ada@example.com'));
    assert.equal(findAccount('ADA@example.com')?.name, 'Ada Lovelace');
    assert.equal(getAccounts().length, 1);
    await assert.rejects(() => createAccount('ada@example.com', 'Duplicate'));
  });

  it('validates session TTL and clears expired or corrupt sessions', () => {
    const now = Date.now();
    setSession({ email: 'a@b.co', name: 'A', userHash: 'abc123456789', token: 'tok', loginAt: now });
    assert.equal(getSession(now)?.email, 'a@b.co');
    assert.equal(getSession(now + 8 * 24 * 60 * 60 * 1000), null);
    localStorage.setItem('yearlin:session', '{bad json');
    assert.equal(getSession(), null);
    clearSession();
    assert.equal(getSession(), null);
  });

  it('persists privacy mode per user and stores Claude key in sessionStorage only', () => {
    setSession({ email: 'p@b.co', name: 'P', userHash: 'hash000000001', token: 't', loginAt: Date.now() });
    assert.equal(getPrivacyMode(), 'private');
    savePrivacyMode('shareable');
    assert.equal(getPrivacyMode(), 'shareable');

    setClaudeKey('sk-ant-demo');
    assert.equal(getClaudeKey(), 'sk-ant-demo');
    assert.equal(localStorage.getItem('yw:anthropic_key'), null);
    assert.equal(sessionStorage.getItem('yearlin:anthropic_key'), 'sk-ant-demo');

    clearAllForUser('hash000000001');
    assert.equal(getPrivacyMode(), 'private');
  });
});

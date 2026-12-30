import { describe, it, beforeEach } from 'vitest';
import assert from 'node:assert/strict';

import { maskPII, minimizeForAI, getNeverShareTerms } from '../src/lib/piiFilter.ts';
import { buildContext } from '../src/lib/claude.ts';
import { saveJSON } from '../src/lib/storage.ts';
import type { YearRecord } from '../src/lib/types.ts';

function ensureLocalStorage() {
  if (typeof globalThis.localStorage !== 'undefined') return;
  const store = new Map<string, string>();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(k: string) {
      return store.get(k) ?? null;
    },
    key(i: number) {
      return [...store.keys()][i] ?? null;
    },
    removeItem(k: string) {
      store.delete(k);
    },
    setItem(k: string, v: string) {
      store.set(k, String(v));
    },
  };
}

describe('context-aware PII filter', () => {
  beforeEach(() => {
    ensureLocalStorage();
    localStorage.clear();
  });

  it('masks UPI, EMAIL, PHONE, PAN, AADHAAR, and ACCOUNT and does not treat UPI as EMAIL', () => {
    const sample = [
      'Pay via hp@okaxis or email john.doe@example.com.',
      'Call +91 98765 43210 or 9123456789.',
      'PAN ABCDE1234F, Aadhaar 1234 5678 9012, Acc 12345678901234.',
    ].join(' ');

    const res = maskPII(sample);
    assert.ok(res.text.includes('[UPI]'));
    assert.ok(res.text.includes('[EMAIL]'));
    assert.ok(res.text.includes('[PHONE]'));
    assert.ok(res.text.includes('[PAN]'));
    assert.ok(res.text.includes('[AADHAAR]'));
    assert.ok(res.text.includes('[ACCOUNT]'));

    assert.ok(!res.text.includes('hp@okaxis'));
    assert.ok(!res.text.includes('john.doe@example.com'));
    assert.ok(!res.text.includes('98765'));
    assert.ok(!res.text.includes('ABCDE1234F'));
    assert.ok(!res.text.includes('1234 5678 9012'));
    assert.ok(!res.text.includes('12345678901234'));

    const upiEntry = res.masked.find((m) => m.type === 'UPI');
    const emailEntry = res.masked.find((m) => m.type === 'EMAIL');
    assert.equal(upiEntry?.count, 1);
    assert.equal(emailEntry?.count, 1);
  });

  it('drops private rows even if relevant unless allowPrivate is true', () => {
    const records: YearRecord[] = [
      {
        id: 'E1',
        date: '2026-07-12',
        source: 'journal',
        category: 'mood',
        description: 'Worried about rent and burnout',
        private: true,
        file: 'test.csv',
      },
      {
        id: 'E2',
        date: '2026-07-13',
        source: 'journal',
        category: 'mood',
        description: 'Went for a morning run, felt better',
        private: false,
        file: 'test.csv',
      },
    ];

    const dropped = minimizeForAI(records, 'rent burnout', false);
    assert.equal(dropped.records.length, 1);
    assert.equal(dropped.records[0].id, 'E2');
    assert.equal(dropped.privateDropped, 1);

    const allowed = minimizeForAI(records, 'rent burnout', true);
    assert.equal(allowed.records.length, 2);
    assert.equal(allowed.privateDropped, 0);
  });

  it('masks never-share terms unless the user question contains that term', () => {
    saveJSON('neverShare', ['Acme', 'Jaipur']);
    const text = 'Met Acme team in Jaipur for a workshop.';

    const maskedDefault = maskPII(text, { question: 'How was my mood?' });
    assert.ok(!maskedDefault.text.includes('Acme'));
    assert.ok(!maskedDefault.text.includes('Jaipur'));
    assert.ok(maskedDefault.text.includes('[PRIVATE]'));

    const keptForAcme = maskPII(text, { question: 'How was my work at Acme?' });
    assert.ok(keptForAcme.text.includes('Acme'));
    assert.ok(!keptForAcme.text.includes('Jaipur'));
  });

  it('caps never-share list at 50 terms and 40 chars each and escapes regex characters', () => {
    const huge = Array.from({ length: 80 }, (_, i) => `Term(${i})_[a+]+_${'x'.repeat(60)}`);
    saveJSON('neverShare', huge);
    const terms = getNeverShareTerms();
    assert.equal(terms.length, 50);
    assert.ok(terms.every((t) => t.length <= 40));

    saveJSON('neverShare', ['C++', 'Foo[Bar]']);
    const res = maskPII('Worked on C++ and Foo[Bar] today.');
    assert.ok(res.text.includes('[PRIVATE]'));
  });

  it('strips PII, private rows, and sensitive fields from buildContext and story body', () => {
    const records: YearRecord[] = [
      {
        id: 'E1',
        date: '2026-03-09',
        source: 'journal',
        category: 'mood',
        description: 'Secret private argument',
        private: true,
        file: 'master.csv',
      },
      {
        id: 'E2',
        date: '2026-03-10',
        source: 'bank',
        account: 'HDFC Savings',
        category: 'transport',
        raw_narration: 'UPI/999999999/UBER/uber@okaxis',
        description: 'Paid uber@okaxis, contact a@b.com or 9876543210',
        balance_inr: 95000,
        link_id: 'EVT-TRIP',
        spend_inr: 250,
        private: false,
        file: 'master.csv',
      },
    ];

    const ctx = buildContext(records, [], 'How much did I spend?', 20);
    assert.ok(!ctx.includes('Secret private argument'));
    assert.ok(!ctx.includes('uber@okaxis'));
    assert.ok(!ctx.includes('a@b.com'));
    assert.ok(!ctx.includes('9876543210'));
    assert.ok(!ctx.includes('HDFC Savings'));
    assert.ok(!ctx.includes('95000'));
    assert.ok(!ctx.includes('EVT-TRIP'));

    const storyRes = maskPII('I emailed test@example.com and called +91 98765 43210.');
    assert.ok(!storyRes.text.includes('test@example.com'));
    assert.ok(!storyRes.text.includes('98765'));
  });
});

import { describe, it, beforeEach, afterEach } from 'vitest';
import assert from 'node:assert/strict';
import type { VercelRequest, VercelResponse } from '@vercel/node';

import { gradeConfidence, enforceConfidence, flagUncited } from '../src/lib/honesty.ts';
import { claudeInsights, claudeChat, clearAiCache } from '../src/lib/claude.ts';
import handler, { resetRateLimitStore } from '../api/gemini.ts';
import type { YearRecord } from '../src/lib/types.ts';

function rec(id: string, date: string): YearRecord {
  return {
    id,
    date,
    source: 'journal',
    category: 'mood',
    description: `Entry ${id}`,
    private: false,
    file: 'test.csv',
  };
}

describe('evidence honesty enforcement', () => {
  it('downgrades "high" with 2 records to "low" and sets confidenceAdjusted', () => {
    const map = new Map<string, YearRecord>([
      ['E1', rec('E1', '2026-01-05')],
      ['E2', rec('E2', '2026-02-10')],
    ]);

    const res = enforceConfidence(
      {
        title: 'Test',
        confidence: 'high' as const,
        evidence: ['E1', 'E2'],
        caveat: 'Initial caveat.',
      },
      map
    );

    assert.equal(res.confidence, 'low');
    assert.equal(res.confidenceAdjusted, true);
    assert.equal(res.evidenceCount, 2);
    assert.equal(res.evidenceMonths, 2);
    assert.ok(res.caveat.includes('Evidence is thin: only 2 records.'));
  });

  it('does not grade 5 records in 1 month as "high"', () => {
    const map = new Map<string, YearRecord>([
      ['E1', rec('E1', '2026-03-01')],
      ['E2', rec('E2', '2026-03-05')],
      ['E3', rec('E3', '2026-03-10')],
      ['E4', rec('E4', '2026-03-15')],
      ['E5', rec('E5', '2026-03-20')],
    ]);

    const grade = gradeConfidence(['E1', 'E2', 'E3', 'E4', 'E5'], map);
    assert.notEqual(grade.level, 'high');
    assert.equal(grade.level, 'medium');
    assert.equal(grade.count, 5);
    assert.equal(grade.months, 1);
  });

  it('returns "none" for 0 valid ids and ignores invented ids', () => {
    const map = new Map<string, YearRecord>([['E1', rec('E1', '2026-01-01')]]);

    const noneGrade = gradeConfidence(['E999', 'E1000'], map);
    assert.equal(noneGrade.level, 'none');
    assert.equal(noneGrade.count, 0);

    const mixedGrade = gradeConfidence(['E1', 'E999', 'E1'], map);
    assert.equal(mixedGrade.level, 'low');
    assert.equal(mixedGrade.count, 1);
  });

  it('flagUncited flags "up 40%" without [E3] and leaves cited sentences alone', () => {
    const input = 'Delivery spend was up 40%. Sleep improved in August [E3].';
    const out = flagUncited(input);
    assert.ok(out.includes('Delivery spend was up 40%. (no record cited)'));
    assert.ok(out.includes('Sleep improved in August [E3].'));
    assert.ok(!out.includes('[E3]. (no record cited)'));
  });
});

describe('api/gemini json mode', () => {
  const origFetch = globalThis.fetch;
  const origKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    resetRateLimitStore();
    process.env.GEMINI_API_KEY = 'test-key';
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    if (origKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origKey;
  });

  it('sets generationConfig.responseMimeType when json: true is passed', async () => {
    let sentBody: Record<string, unknown> = {};
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      sentBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }) as typeof fetch;

    const req = {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.1' },
      body: { model: 'gemini-2.5-flash', system: 'sys', prompt: 'hi', maxTokens: 200, json: true },
    } as unknown as VercelRequest;

    let statusCode = 0;
    let payload: unknown = null;
    const res = {
      setHeader() {
        return res;
      },
      status(code: number) {
        statusCode = code;
        return res;
      },
      json(data: unknown) {
        payload = data;
        return res;
      },
    } as unknown as VercelResponse;

    await handler(req, res);
    assert.equal(statusCode, 200);
    assert.deepEqual(payload, { text: '{"ok":true}' });
    const genCfg = sentBody.generationConfig as Record<string, unknown>;
    assert.equal(genCfg.responseMimeType, 'application/json');
  });
});

describe('AI cache and AbortSignal cancellation', () => {
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    clearAiCache();
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
  });

  it('returns cached claudeInsights without a second fetch', async () => {
    let fetchCount = 0;
    globalThis.fetch = (async () => {
      fetchCount++;
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      summary: 'Good year.',
                      insights: [],
                      thin_evidence: [],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }) as typeof fetch;

    const records = [rec('E1', '2026-01-01')];
    const first = await claudeInsights({ key: 'test-key', model: 'gemini-2.5-flash' }, records, []);
    const second = await claudeInsights({ key: 'test-key', model: 'gemini-2.5-flash' }, records, []);
    assert.equal(fetchCount, 1);
    assert.equal(first.summary, second.summary);
  });

  it('cancels an in-flight claudeChat call when AbortSignal aborts', async () => {
    globalThis.fetch = ((_url: string | URL | Request, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      })) as typeof fetch;

    const ac = new AbortController();
    const p = claudeChat(
      { key: 'test-key', model: 'gemini-2.5-flash' },
      [rec('E1', '2026-01-01')],
      [],
      [],
      'How was January?',
      ac.signal
    );
    ac.abort();
    await assert.rejects(p, (e: Error) => e.name === 'AbortError' || /timed out/i.test(e.message));
  });
});

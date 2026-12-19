import { describe, it, beforeEach, afterEach } from 'vitest';
import assert from 'node:assert/strict';
import type { VercelRequest, VercelResponse } from '@vercel/node';

import handler, { resetRateLimitStore } from '../api/gemini.ts';

function makeReq(overrides: Partial<VercelRequest> = {}): VercelRequest {
  return {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': '203.0.113.10',
    },
    body: {
      model: 'gemini-2.5-flash',
      system: 'Be concise.',
      prompt: 'Hello',
      maxTokens: 100,
    },
    ...overrides,
  } as unknown as VercelRequest;
}

function makeRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let jsonBody: unknown = null;
  const res = {
    setHeader(k: string, v: string) {
      headers[k.toLowerCase()] = String(v);
      return res;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(data: unknown) {
      jsonBody = data;
      return res;
    },
  };
  return {
    res: res as unknown as VercelResponse,
    get statusCode() {
      return statusCode;
    },
    get body() {
      return jsonBody as Record<string, unknown>;
    },
    get headers() {
      return headers;
    },
  };
}

describe('api/gemini serverless proxy', () => {
  const origFetch = globalThis.fetch;
  const origKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    resetRateLimitStore();
    process.env.GEMINI_API_KEY = 'secret-test-key-123';
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    if (origKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origKey;
  });

  it('returns 405 on GET with Allow header', async () => {
    const out = makeRes();
    await handler(makeReq({ method: 'GET' }), out.res);
    assert.equal(out.statusCode, 405);
    assert.equal(out.headers.allow, 'POST');
  });

  it('returns 500 when GEMINI_API_KEY is missing without leaking env names', async () => {
    delete process.env.GEMINI_API_KEY;
    const out = makeRes();
    await handler(makeReq(), out.res);
    assert.equal(out.statusCode, 500);
    assert.equal(out.body.error, 'Server not configured');
  });

  it('returns 413 on bodies over 60 KB', async () => {
    const out = makeRes();
    await handler(
      makeReq({
        body: {
          model: 'gemini-2.5-flash',
          system: 'ok',
          prompt: 'a'.repeat(65 * 1024),
          maxTokens: 100,
        },
      }),
      out.res
    );
    assert.equal(out.statusCode, 413);
  });

  it('returns 400 on a non-whitelisted model', async () => {
    const out = makeRes();
    await handler(
      makeReq({
        body: {
          model: 'claude-sonnet-4-20250514',
          system: 'ok',
          prompt: 'hi',
          maxTokens: 100,
        },
      }),
      out.res
    );
    assert.equal(out.statusCode, 400);
  });

  it('clamps maxTokens to 2500, sends key in header, and returns only { text }', async () => {
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(url);
      capturedInit = init;
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'hello ' }, { text: 'world' }] } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }) as typeof fetch;

    const out = makeRes();
    await handler(
      makeReq({
        body: {
          model: 'gemini-2.5-flash',
          system: 'sys',
          prompt: 'hi',
          maxTokens: 99999,
        },
      }),
      out.res
    );

    assert.equal(out.statusCode, 200);
    assert.deepEqual(out.body, { text: 'hello world' });
    assert.ok(!capturedUrl.includes('secret-test-key-123'));
    const hdrs = capturedInit?.headers as Record<string, string>;
    assert.equal(hdrs['x-goog-api-key'], 'secret-test-key-123');
    const sentBody = JSON.parse(String(capturedInit?.body));
    assert.equal(sentBody.generationConfig.maxOutputTokens, 2500);
    assert.equal(sentBody.generationConfig.thinkingConfig.thinkingBudget, 0);
  });

  it('returns 429 with Retry-After on the 21st request from the same IP', async () => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )) as typeof fetch;

    for (let i = 0; i < 20; i++) {
      const out = makeRes();
      await handler(makeReq(), out.res);
      assert.equal(out.statusCode, 200);
    }

    const blocked = makeRes();
    await handler(makeReq(), blocked.res);
    assert.equal(blocked.statusCode, 429);
    assert.ok(Number(blocked.headers['retry-after']) >= 1);
  });
});

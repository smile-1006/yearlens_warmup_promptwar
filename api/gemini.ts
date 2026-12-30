import type { VercelRequest, VercelResponse } from '@vercel/node';

export const ALLOWED_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-pro',
  'gemini-3.5-flash',
] as const;

const MAX_BODY_BYTES = 60 * 1024;
const MAX_SYSTEM_CHARS = 8000;
const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 25_000;

// Note: serverless instances do not share memory, so this in-memory rate limit is best-effort.
const rateLimitStore = new Map<string, number[]>();

export function resetRateLimitStore(): void {
  rateLimitStore.clear();
}

function getClientIp(req: VercelRequest): string {
  const xff = req.headers['x-forwarded-for'];
  const first = Array.isArray(xff) ? xff[0] : xff?.split(',')[0];
  return first?.trim() || req.socket?.remoteAddress || 'unknown';
}

function checkRateLimit(ip: string, now = Date.now()): { allowed: boolean; retryAfterSec: number } {
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const recent = (rateLimitStore.get(ip) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= RATE_LIMIT_MAX) {
    const oldest = recent[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    rateLimitStore.set(ip, recent);
    return { allowed: false, retryAfterSec };
  }
  recent.push(now);
  rateLimitStore.set(ip, recent);
  return { allowed: true, retryAfterSec: 0 };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const startedAt = Date.now();
  res.setHeader('Cache-Control', 'no-store');
  const reply = (status: number, payload: Record<string, unknown>) => {
    console.info(`[api/gemini] status=${status} durationMs=${Date.now() - startedAt}`);
    return res.status(status).json(payload);
  };

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return reply(405, { error: 'Method not allowed' });
  }

  const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return reply(400, { error: 'Content-Type must be application/json' });
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return reply(500, { error: 'Server not configured' });
  }

  const contentLength = Number(req.headers['content-length'] ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return reply(413, { error: 'Request body too large' });
  }

  let body: unknown = req.body;
  if (typeof body === 'string') {
    if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) {
      return reply(413, { error: 'Request body too large' });
    }
    try {
      body = JSON.parse(body);
    } catch {
      return reply(400, { error: 'Invalid JSON body' });
    }
  } else if (body && typeof body === 'object') {
    if (Buffer.byteLength(JSON.stringify(body), 'utf8') > MAX_BODY_BYTES) {
      return reply(413, { error: 'Request body too large' });
    }
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return reply(400, { error: 'Invalid request body' });
  }

  const { model, system, prompt, maxTokens, json, stream } = body as Record<string, unknown>;
  if (
    typeof model !== 'string' ||
    typeof system !== 'string' ||
    typeof prompt !== 'string' ||
    typeof maxTokens !== 'number' ||
    !Number.isFinite(maxTokens) ||
    (json !== undefined && typeof json !== 'boolean') ||
    (stream !== undefined && typeof stream !== 'boolean') ||
    system.length > MAX_SYSTEM_CHARS
  ) {
    return reply(400, { error: 'Invalid request parameters' });
  }

  if (!(ALLOWED_MODELS as readonly string[]).includes(model)) {
    return reply(400, { error: 'Unsupported model' });
  }

  const ip = getClientIp(req);
  const limit = checkRateLimit(ip);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    return reply(429, { error: 'Too many requests' });
  }

  const clampedMaxTokens = Math.min(2500, Math.max(16, Math.floor(maxTokens)));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const endpoint = stream ? 'streamGenerateContent?alt=sse' : 'generateContent';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:${endpoint}`;
    const upstream = await fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          maxOutputTokens: clampedMaxTokens,
          temperature: 0.4,
          ...(json ? { responseMimeType: 'application/json' } : {}),
          ...(model.startsWith('gemini-2.5') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
        },
      }),
    });

    if (upstream.status === 429) {
      return reply(429, { error: 'Upstream rate limit reached' });
    }
    if (!upstream.ok) {
      return reply(502, { error: 'Upstream AI request failed' });
    }

    if (stream && upstream.body) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const rawJson = line.slice(5).trim();
          if (!rawJson || rawJson === '[DONE]') continue;
          try {
            const parsed = JSON.parse(rawJson) as {
              candidates?: { content?: { parts?: { text?: string }[] } }[];
            };
            const chunk =
              parsed.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
            if (chunk) res.write(`data: ${JSON.stringify({ text: chunk })}\n\n`);
          } catch {
            // Ignore partial/malformed SSE frames
          }
        }
      }
      console.info(`[api/gemini] status=200 stream=true durationMs=${Date.now() - startedAt}`);
      return res.end();
    }

    const data = (await upstream.json()) as {
      promptFeedback?: { blockReason?: string };
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };

    if (data.promptFeedback?.blockReason) {
      return reply(502, { error: 'Response blocked by safety filter' });
    }

    const text =
      data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('') ?? '';

    if (!text) {
      return reply(502, { error: 'Empty response from AI provider' });
    }

    return reply(200, { text });
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') {
      return reply(504, { error: 'Upstream request timed out' });
    }
    return reply(502, { error: 'Upstream AI request failed' });
  } finally {
    clearTimeout(timer);
  }
}

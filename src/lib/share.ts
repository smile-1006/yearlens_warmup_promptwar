import type { StoryResult } from './types';

const MAX_ENCODED_LEN = 32_768;
const MAX_DECODED_BYTES = 64_000;
const MAX_TITLE_LEN = 200;
const MAX_BODY_LEN = 20_000;

function bytesToBase64Url(bytes: Uint8Array): string {
  const chunks: string[] = [];
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + step)));
  }
  return btoa(chunks.join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Encode story JSON as compressed base64url for a share link. */
export async function encodeStory(story: Pick<StoryResult, 'title' | 'body' | 'createdAt'>): Promise<string> {
  const safePayload = {
    title: String(story.title).slice(0, MAX_TITLE_LEN),
    body: String(story.body).slice(0, MAX_BODY_LEN),
    createdAt: Number.isFinite(story.createdAt) ? story.createdAt : Date.now(),
  };
  const json = JSON.stringify(safePayload);
  const bytes = new TextEncoder().encode(json);
  let payload: Uint8Array;
  if (typeof CompressionStream !== 'undefined') {
    const cs = new CompressionStream('gzip');
    const blob = new Blob([bytes as BlobPart]);
    const compressed = await new Response(blob.stream().pipeThrough(cs)).arrayBuffer();
    payload = new Uint8Array(compressed);
  } else {
    payload = bytes;
  }
  return bytesToBase64Url(payload);
}

/** Decode and strictly validate a shared story payload with size limits. */
export async function decodeStory(data: string): Promise<{ title: string; body: string; createdAt: number } | null> {
  try {
    if (!data || data.length > MAX_ENCODED_LEN || !/^[A-Za-z0-9\-_]+$/.test(data)) {
      return null;
    }
    const b64 = data.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(b64 + '==='.slice((b64.length + 3) % 4));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    let json: string;
    const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
    if (isGzip && typeof DecompressionStream !== 'undefined') {
      const ds = new DecompressionStream('gzip');
      const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(ds);
      const reader = stream.getReader();
      const parts: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_DECODED_BYTES) {
          await reader.cancel();
          return null;
        }
        parts.push(value);
      }
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const p of parts) {
        merged.set(p, offset);
        offset += p.byteLength;
      }
      json = new TextDecoder().decode(merged);
    } else {
      if (bytes.byteLength > MAX_DECODED_BYTES) return null;
      json = new TextDecoder().decode(bytes);
    }

    const parsed = JSON.parse(json) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.title !== 'string' || typeof obj.body !== 'string') return null;
    const createdAt = typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
      ? obj.createdAt
      : Date.now();
    return {
      title: obj.title.slice(0, MAX_TITLE_LEN),
      body: obj.body.slice(0, MAX_BODY_LEN),
      createdAt,
    };
  } catch {
    return null;
  }
}

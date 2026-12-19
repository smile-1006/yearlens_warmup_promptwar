import type { StoryResult } from './types';

// Encode story JSON as compressed base64url for a share link.
export async function encodeStory(story: Pick<StoryResult, 'title' | 'body' | 'createdAt'>): Promise<string> {
  const json = JSON.stringify(story);
  const bytes = new TextEncoder().encode(json);
  let payload: Uint8Array;
  if ('CompressionStream' in window) {
    const cs = new CompressionStream('gzip');
    const blob = new Blob([bytes as BlobPart]);
    const compressed = await new Response(blob.stream().pipeThrough(cs)).arrayBuffer();
    payload = new Uint8Array(compressed);
  } else {
    payload = bytes;
  }
  let binary = '';
  payload.forEach((b) => { binary += String.fromCharCode(b); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function decodeStory(data: string): Promise<{ title: string; body: string; createdAt: number } | null> {
  try {
    const b64 = data.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(b64 + '==='.slice((b64.length + 3) % 4));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    let json: string;
    if ('DecompressionStream' in window) {
      const ds = new DecompressionStream('gzip');
      const blob = new Blob([bytes as BlobPart]);
      const decompressed = await new Response(blob.stream().pipeThrough(ds)).arrayBuffer();
      json = new TextDecoder().decode(decompressed);
    } else {
      json = new TextDecoder().decode(bytes);
    }
    const obj = JSON.parse(json) as { title: string; body: string; createdAt: number };
    if (typeof obj.title !== 'string' || typeof obj.body !== 'string') return null;
    return obj;
  } catch {
    return null;
  }
}

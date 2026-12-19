export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function randomOtp(): string {
  const buf = new Uint32Array(1);
  const digits: string[] = [];
  // rejection sampling avoids modulo bias
  for (let i = 0; i < 6; i++) {
    let v: number;
    do {
      crypto.getRandomValues(buf);
      v = buf[0];
    } while (v >= 4294967295 - (4294967295 % 10));
    digits.push(String(v % 10));
  }
  return digits.join('');
}

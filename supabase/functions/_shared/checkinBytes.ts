// Server side of the signed check-in bytes. Must stay byte-for-byte identical to the client builder in
// apps/mobile/src/lib/release/checkin.ts; both are pinned by the same fixed test vector (CHECKIN_VECTOR in the
// two test files). The encoding is the same length-framed one as canonicalBytes (keys/deviceSign.ts), with its own
// domain string so a destructive-action signature can never verify as a check-in, and the reverse.

export const CHECKIN_DOMAIN = "lyfos/v2/checkin";

const enc = new TextEncoder();

export function frame(...fields: string[]): Uint8Array {
  const parts = fields.map((f) => enc.encode(f));
  const out = new Uint8Array(parts.reduce((n, p) => n + 4 + p.length, 0));
  const dv = new DataView(out.buffer);
  let o = 0;
  for (const p of parts) { dv.setUint32(o, p.length, false); o += 4; out.set(p, o); o += p.length; }
  return out;
}

/** Signed bytes: domain, ownerId, String(ts), nonce. ownerId comes from the verified token, never from the body. */
export function checkinBytes(ownerId: string, ts: number, nonce: string): Uint8Array {
  return frame(CHECKIN_DOMAIN, ownerId, String(ts), nonce);
}

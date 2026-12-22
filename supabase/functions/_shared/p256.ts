// ECDSA P-256 / SHA-256 verification for the device key, using WebCrypto only (no dependencies).
// Key: X.509 SubjectPublicKeyInfo DER (91 bytes). Signature: ASN.1 DER SEQUENCE { INTEGER r, INTEGER s } as
// produced by iOS SecKeyCreateSignature(ecdsaSignatureMessageX962SHA256) and Android SHA256withECDSA.
// WebCrypto wants raw r||s (64 bytes), so the DER is converted strictly. High-S is accepted on purpose: the
// keystores do not normalise it.

// P-256 group order n
const N = BigInt("0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551");

export function b64decode(s: string): Uint8Array | null {
  if (typeof s !== "string" || s.length === 0 || s.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) return null;
  try {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch { return null; }
}

function readInt(der: Uint8Array, at: number): { value: Uint8Array; next: number } | null {
  if (at + 2 > der.length || der[at] !== 0x02) return null;
  const len = der[at + 1]!;
  if (len === 0 || len > 33 || (len & 0x80) !== 0) return null;     // short form only, 1..33 bytes
  const end = at + 2 + len;
  if (end > der.length) return null;
  let v = der.subarray(at + 2, end);
  if ((v[0]! & 0x80) !== 0) return null;                             // negative
  if (v.length > 1 && v[0] === 0x00) {
    if ((v[1]! & 0x80) === 0) return null;                           // non-minimal leading zero
    v = v.subarray(1);
  }
  if (v.length > 32) return null;                                    // oversized
  return { value: v, next: end };
}

/** Strict DER -> raw r||s (64 bytes). Null for anything that is not exactly one well-formed P-256 signature. */
export function derToRaw(der: Uint8Array): Uint8Array | null {
  if (der.length < 8 || der.length > 72 || der[0] !== 0x30) return null;
  const seqLen = der[1]!;
  if ((seqLen & 0x80) !== 0 || seqLen !== der.length - 2) return null; // short form, and no trailing bytes
  const r = readInt(der, 2);
  if (!r) return null;
  const s = readInt(der, r.next);
  if (!s || s.next !== der.length) return null;
  const raw = new Uint8Array(64);
  raw.set(r.value, 32 - r.value.length);
  raw.set(s.value, 64 - s.value.length);
  for (const half of [raw.subarray(0, 32), raw.subarray(32)]) {
    let x = 0n;
    for (const b of half) x = (x << 8n) | BigInt(b);
    if (x === 0n || x >= N) return null;                             // zero or >= group order
  }
  return raw;
}

/** True only for a valid signature by that key over `data`. Never throws. */
export async function verifyP256(spkiB64: string, data: Uint8Array, derSigB64: string): Promise<boolean> {
  try {
    const spki = b64decode(spkiB64);
    const der = b64decode(derSigB64);
    if (!spki || spki.length !== 91 || !der) return false;
    const raw = derToRaw(der);
    if (!raw) return false;
    const key = await crypto.subtle.importKey("spki", spki, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    return await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, raw, data);
  } catch { return false; }
}

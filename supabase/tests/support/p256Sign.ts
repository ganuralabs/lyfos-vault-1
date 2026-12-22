// Test helper: real P-256 keys via WebCrypto, signatures encoded as ASN.1 DER exactly like the iOS and Android
// keystores return them (low-S or high-S, variable length). Test code only.
export const N = BigInt("0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551");
const HALF_N = N >> 1n;

export function b64(b: Uint8Array): string { return Buffer.from(b).toString("base64"); }

export async function newDeviceKey() {
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const spki = new Uint8Array(await crypto.subtle.exportKey("spki", kp.publicKey));
  return { priv: kp.privateKey, spki, spkiB64: b64(spki) };
}

function intBytes(x: bigint): Uint8Array {
  let hex = x.toString(16); if (hex.length % 2) hex = "0" + hex;
  let b = Uint8Array.from(Buffer.from(hex, "hex"));
  if (b[0]! & 0x80) b = Uint8Array.from([0, ...b]);   // DER: positive integers get a leading zero when the top bit is set
  return b;
}
export function derOf(r: bigint, s: bigint): Uint8Array {
  const rb = intBytes(r), sb = intBytes(s);
  return Uint8Array.from([0x30, 4 + rb.length + sb.length, 0x02, rb.length, ...rb, 0x02, sb.length, ...sb]);
}
const big = (b: Uint8Array) => BigInt("0x" + Buffer.from(b).toString("hex"));

export interface Want { high?: boolean; maxLen?: number; minLen?: number }
/** Sign `data` until a signature of the wanted kind comes out. Returns DER bytes. */
export async function signDer(priv: CryptoKey, data: Uint8Array, want: Want = {}): Promise<Uint8Array> {
  for (let i = 0; i < 200000; i++) {
    const raw = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, priv, data));
    const r = big(raw.subarray(0, 32)), s = big(raw.subarray(32));
    for (const s2 of [s, N - s]) {                       // (r, s) and (r, n-s) are both valid signatures
      const high = s2 > HALF_N;
      if (want.high !== undefined && want.high !== high) continue;
      const der = derOf(r, s2);
      if (want.maxLen !== undefined && der.length > want.maxLen) continue;
      if (want.minLen !== undefined && der.length < want.minLen) continue;
      return der;
    }
  }
  throw new Error("could not produce the requested signature shape");
}

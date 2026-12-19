// Pure helpers for store server-to-server notifications (Apple ASSN V2, Google RTDN via Pub/Sub).
// WebCrypto only; no Deno-specific APIs and no network, so it runs under Node tests.

// SHA-256 of Apple Root CA - G3 (DER). Published by Apple (https://www.apple.com/certificateauthority/).
export const APPLE_ROOT_G3_SHA256 = "63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179";

const subtle = (globalThis as any).crypto.subtle as SubtleCrypto;

// ---------- encoding ----------
function b64ToBytes(s: string): Uint8Array {
  const b = s.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b + "=".repeat((4 - (b.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}
const utf8 = (s: string) => new TextEncoder().encode(s);
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const jsonOf = (b64: string) => JSON.parse(new TextDecoder().decode(b64ToBytes(b64)));

// ---------- minimal DER reader ----------
type Tlv = { tag: number; off: number; start: number; end: number };
function tlv(b: Uint8Array, off: number): Tlv {
  const tag = b[off];
  let len = b[off + 1];
  let p = off + 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + b[p++];
  }
  if (p + len > b.length) throw new Error("bad der");
  return { tag, off, start: p, end: p + len };
}
function kids(b: Uint8Array, t: Tlv): Tlv[] {
  const out: Tlv[] = [];
  let p = t.start;
  while (p < t.end) { const c = tlv(b, p); out.push(c); p = c.end; }
  return out;
}
function oidOf(b: Uint8Array, t: Tlv): string {
  const bytes = b.slice(t.start, t.end);
  const parts: number[] = [Math.floor(bytes[0] / 40), bytes[0] % 40];
  let v = 0;
  for (let i = 1; i < bytes.length; i++) {
    v = v * 128 + (bytes[i] & 0x7f);
    if (!(bytes[i] & 0x80)) { parts.push(v); v = 0; }
  }
  return parts.join(".");
}

const OID_EC_PUBLIC_KEY = "1.2.840.10045.2.1";
const CURVES: Record<string, { name: string; size: number }> = {
  "1.2.840.10045.3.1.7": { name: "P-256", size: 32 },
  "1.3.132.0.34": { name: "P-384", size: 48 },
};
const SIG_HASH: Record<string, string> = {
  "1.2.840.10045.4.3.2": "SHA-256",
  "1.2.840.10045.4.3.3": "SHA-384",
  "1.2.840.10045.4.3.4": "SHA-512",
};

type Cert = { der: Uint8Array; tbs: Uint8Array; sigAlgOid: string; sig: Uint8Array; spki: Uint8Array };
export function parseCert(der: Uint8Array): Cert {
  const cert = tlv(der, 0);
  const [tbs, sigAlg, sigBits] = kids(der, cert);
  if (!tbs || !sigAlg || !sigBits) throw new Error("bad cert");
  const tk = kids(der, tbs);
  const i = tk[0].tag === 0xa0 ? 1 : 0;
  const spki = tk[i + 5];
  if (!spki) throw new Error("bad cert");
  return {
    der,
    tbs: der.slice(tbs.off, tbs.end),
    sigAlgOid: oidOf(der, kids(der, sigAlg)[0]),
    sig: der.slice(sigBits.start + 1, sigBits.end),
    spki: der.slice(spki.off, spki.end),
  };
}

/** SPKI DER of a PEM-encoded X.509 certificate (used for Google's published OIDC certs). */
export function spkiFromCertPem(pem: string): Uint8Array {
  const body = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  return parseCert(b64ToBytes(body)).spki;
}

function ecCurve(spki: Uint8Array) {
  const root = tlv(spki, 0);
  const alg = kids(spki, kids(spki, root)[0]);
  if (oidOf(spki, alg[0]) !== OID_EC_PUBLIC_KEY || !alg[1]) throw new Error("not an EC key");
  const c = CURVES[oidOf(spki, alg[1])];
  if (!c) throw new Error("unsupported curve");
  return c;
}

/** DER ECDSA signature (SEQ{INT r, INT s}) -> raw r||s as WebCrypto expects. */
function derSigToRaw(der: Uint8Array, size: number): Uint8Array {
  const [r, s] = kids(der, tlv(der, 0));
  const fix = (t: Tlv) => {
    let v = der.slice(t.start, t.end);
    while (v.length > size && v[0] === 0) v = v.slice(1);
    if (v.length > size) throw new Error("bad sig");
    const o = new Uint8Array(size);
    o.set(v, size - v.length);
    return o;
  };
  const out = new Uint8Array(size * 2);
  out.set(fix(r), 0);
  out.set(fix(s), size);
  return out;
}

async function importEc(spki: Uint8Array) {
  const c = ecCurve(spki);
  return { key: await subtle.importKey("spki", spki, { name: "ECDSA", namedCurve: c.name }, false, ["verify"]), size: c.size };
}

async function certSignedBy(cert: Cert, issuerSpki: Uint8Array): Promise<boolean> {
  const hash = SIG_HASH[cert.sigAlgOid];
  if (!hash) return false;
  const { key, size } = await importEc(issuerSpki);
  return subtle.verify({ name: "ECDSA", hash }, key, derSigToRaw(cert.sig, size), cert.tbs);
}

/**
 * Verify an Apple-signed JWS (App Store Server Notifications V2 / signed transactions):
 *  1. header.x5c = [leaf, intermediate(s)..., root]; last cert's SHA-256 must equal the pinned Apple root,
 *  2. each cert must be signed by the next one,
 *  3. the JWS ES256 signature must verify with the leaf key.
 * Returns the decoded payload; throws on any failure. Certificate validity dates are not checked
 * (Apple signs historical notifications; the pinned root + chain is the trust anchor).
 */
export async function verifyAppleJws<T = Record<string, unknown>>(
  jws: string,
  opts: { rootSha256Hex?: string } = {},
): Promise<T> {
  const parts = jws.split(".");
  if (parts.length !== 3) throw new Error("not a JWS");
  const header = jsonOf(parts[0]);
  if (header.alg !== "ES256" || !Array.isArray(header.x5c) || header.x5c.length < 2) throw new Error("bad jws header");
  const certs = (header.x5c as string[]).map((c) => parseCert(b64ToBytes(c)));

  const root = certs[certs.length - 1];
  const want = (opts.rootSha256Hex ?? APPLE_ROOT_G3_SHA256).toLowerCase().replace(/[^0-9a-f]/g, "");
  if (hex(await subtle.digest("SHA-256", root.der)) !== want) throw new Error("untrusted root");
  for (let i = 0; i < certs.length - 1; i++) {
    if (!(await certSignedBy(certs[i], certs[i + 1].spki))) throw new Error("broken chain");
  }

  const { key, size } = await importEc(certs[0].spki);
  if (size !== 32) throw new Error("leaf must be P-256");
  const ok = await subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, b64ToBytes(parts[2]), utf8(`${parts[0]}.${parts[1]}`));
  if (!ok) throw new Error("bad signature");
  return jsonOf(parts[1]) as T;
}

// ---------- Apple notification mapping ----------
export type AppleNotification = {
  notificationType?: string;
  subtype?: string;
  data?: { bundleId?: string; environment?: string; signedTransactionInfo?: string };
};

/** Only refunds and revocations change entitlement; everything else is acknowledged and ignored. */
export function appleNotificationAction(type: string | undefined): "revoke" | "ignore" {
  return type === "REFUND" || type === "REVOKE" ? "revoke" : "ignore";
}

// ---------- Google Pub/Sub ----------
export type GoogleEvent =
  | { kind: "purchased"; purchaseToken: string; sku: string }
  | { kind: "revoke"; purchaseToken: string; sku?: string }
  | { kind: "ignore"; reason: string };

/** Decode a Pub/Sub push body ({message:{data: base64 JSON}}) into the one event we care about. */
export function decodeGoogleNotification(body: any, expectPackage?: string): GoogleEvent {
  const data = body?.message?.data;
  if (typeof data !== "string") return { kind: "ignore", reason: "no message" };
  let n: any;
  try { n = JSON.parse(new TextDecoder().decode(b64ToBytes(data))); } catch { return { kind: "ignore", reason: "bad data" }; }
  if (expectPackage && n.packageName && n.packageName !== expectPackage) return { kind: "ignore", reason: "other package" };
  const o = n.oneTimeProductNotification;
  if (o?.purchaseToken) {
    if (o.notificationType === 1) return { kind: "purchased", purchaseToken: o.purchaseToken, sku: o.sku };
    if (o.notificationType === 2) return { kind: "revoke", purchaseToken: o.purchaseToken, sku: o.sku };
    return { kind: "ignore", reason: "type" };
  }
  const v = n.voidedPurchaseNotification;
  if (v?.purchaseToken) return { kind: "revoke", purchaseToken: v.purchaseToken };
  return { kind: "ignore", reason: n.testNotification ? "test" : "type" };
}

/**
 * Verify a Google-signed OIDC bearer JWT (Pub/Sub push auth). `spkiByKid` maps key id -> SPKI DER
 * (build it from https://www.googleapis.com/oauth2/v1/certs with spkiFromCertPem).
 */
export async function verifyGoogleOidc(
  token: string,
  spkiByKid: Record<string, Uint8Array>,
  opts: { audience: string; email?: string; now?: number },
): Promise<Record<string, any>> {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("not a JWT");
  const header = jsonOf(parts[0]);
  if (header.alg !== "RS256") throw new Error("bad alg");
  const spki = spkiByKid[header.kid];
  if (!spki) throw new Error("unknown key");
  const key = await subtle.importKey("spki", spki, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  if (!(await subtle.verify("RSASSA-PKCS1-v1_5", key, b64ToBytes(parts[2]), utf8(`${parts[0]}.${parts[1]}`)))) throw new Error("bad signature");
  const c = jsonOf(parts[1]);
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  if (c.iss !== "https://accounts.google.com" && c.iss !== "accounts.google.com") throw new Error("bad issuer");
  if (c.aud !== opts.audience) throw new Error("bad audience");
  if (typeof c.exp !== "number" || c.exp < now) throw new Error("expired");
  if (opts.email && (c.email !== opts.email || c.email_verified !== true)) throw new Error("bad email");
  return c;
}

import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createHash, sign, type KeyObject } from "node:crypto";
import {
  verifyAppleJws, appleNotificationAction, decodeGoogleNotification, verifyGoogleOidc, spkiFromCertPem,
} from "./storeNotify.ts";

// ---- tiny DER builder so we can mint throwaway certificates ----
const cat = (...a: Uint8Array[]) => Uint8Array.from(a.flatMap((x) => [...x]));
const lenB = (n: number) => n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255];
const der = (tag: number, ...parts: Uint8Array[]) => { const c = cat(...parts); return cat(Uint8Array.from([tag, ...lenB(c.length)]), c); };
const oid = (s: string) => {
  const p = s.split(".").map(Number); const out = [p[0] * 40 + p[1]];
  for (const v of p.slice(2)) { const t = [v & 127]; let x = v >> 7; while (x) { t.unshift((x & 127) | 128); x >>= 7; } out.push(...t); }
  return der(0x06, Uint8Array.from(out));
};
const name = (cn: string) => der(0x30, der(0x31, der(0x30, oid("2.5.4.3"), der(0x0c, new TextEncoder().encode(cn)))));
const time = (s: string) => der(0x17, new TextEncoder().encode(s));

function mkCert(cn: string, subject: KeyObject, issuerCn: string, issuerKey: KeyObject, hash: "sha256" | "sha384") {
  const sigOid = oid(hash === "sha256" ? "1.2.840.10045.4.3.2" : "1.2.840.10045.4.3.3");
  const tbs = der(0x30,
    der(0xa0, der(0x02, Uint8Array.from([2]))), der(0x02, Uint8Array.from([1])), der(0x30, sigOid),
    name(issuerCn), der(0x30, time("250101000000Z"), time("491231000000Z")), name(cn),
    new Uint8Array(subject.export({ type: "spki", format: "der" })));
  const sig = new Uint8Array(sign(hash, tbs, issuerKey));
  return der(0x30, tbs, der(0x30, sigOid), der(0x03, Uint8Array.from([0]), sig));
}
const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64");
const b64u = (b: Uint8Array | string) => Buffer.from(b).toString("base64url");

function mkChain() {
  const root = generateKeyPairSync("ec", { namedCurve: "P-384" });
  const mid = generateKeyPairSync("ec", { namedCurve: "P-384" });
  const leaf = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const rootDer = mkCert("Test Root", root.publicKey, "Test Root", root.privateKey, "sha384");
  const midDer = mkCert("Test Mid", mid.publicKey, "Test Root", root.privateKey, "sha384");
  const leafDer = mkCert("Test Leaf", leaf.publicKey, "Test Mid", mid.privateKey, "sha256");
  return { leaf, x5c: [b64(leafDer), b64(midDer), b64(rootDer)], rootHex: createHash("sha256").update(rootDer).digest("hex") };
}
function mkJws(chain: ReturnType<typeof mkChain>, payload: object) {
  const h = b64u(JSON.stringify({ alg: "ES256", x5c: chain.x5c }));
  const p = b64u(JSON.stringify(payload));
  const s = sign("sha256", Buffer.from(`${h}.${p}`), { key: chain.leaf.privateKey, dsaEncoding: "ieee-p1363" });
  return { h, p, s: b64u(s), jws: `${h}.${p}.${b64u(s)}` };
}

test("apple JWS: accepts a good chain and returns the payload", async () => {
  const c = mkChain();
  const out = await verifyAppleJws<any>(mkJws(c, { notificationType: "REFUND" }).jws, { rootSha256Hex: c.rootHex });
  assert.equal(out.notificationType, "REFUND");
});

test("apple JWS: rejects a tampered payload", async () => {
  const c = mkChain();
  const j = mkJws(c, { notificationType: "TEST" });
  const evil = `${j.h}.${b64u(JSON.stringify({ notificationType: "REFUND" }))}.${j.s}`;
  await assert.rejects(verifyAppleJws(evil, { rootSha256Hex: c.rootHex }), /bad signature/);
});

test("apple JWS: rejects a chain that does not end at the pinned root", async () => {
  const c = mkChain();
  await assert.rejects(verifyAppleJws(mkJws(c, {}).jws, { rootSha256Hex: mkChain().rootHex }), /untrusted root/);
  await assert.rejects(verifyAppleJws(mkJws(c, {}).jws), /untrusted root/); // default = real Apple root
});

test("apple JWS: rejects a leaf not signed by the intermediate", async () => {
  const c = mkChain();
  const other = mkChain();
  const forged = { ...c, x5c: [other.x5c[0], c.x5c[1], c.x5c[2]], leaf: other.leaf };
  await assert.rejects(verifyAppleJws(mkJws(forged, {}).jws, { rootSha256Hex: c.rootHex }), /broken chain/);
});

test("apple JWS: rejects missing x5c and wrong alg", async () => {
  await assert.rejects(verifyAppleJws(`${b64u('{"alg":"ES256"}')}.${b64u("{}")}.AA`), /bad jws header/);
  await assert.rejects(verifyAppleJws("a.b"), /not a JWS/);
});

test("apple notification mapping", () => {
  assert.equal(appleNotificationAction("REFUND"), "revoke");
  assert.equal(appleNotificationAction("REVOKE"), "revoke");
  assert.equal(appleNotificationAction("ONE_TIME_CHARGE"), "ignore");
  assert.equal(appleNotificationAction("REFUND_DECLINED"), "ignore");
  assert.equal(appleNotificationAction(undefined), "ignore");
});

const push = (o: object) => ({ message: { data: Buffer.from(JSON.stringify(o)).toString("base64") } });
test("google pub/sub decode", () => {
  assert.deepEqual(decodeGoogleNotification(push({ packageName: "p", oneTimeProductNotification: { notificationType: 1, purchaseToken: "t", sku: "s" } }), "p"),
    { kind: "purchased", purchaseToken: "t", sku: "s" });
  assert.deepEqual(decodeGoogleNotification(push({ oneTimeProductNotification: { notificationType: 2, purchaseToken: "t", sku: "s" } })),
    { kind: "revoke", purchaseToken: "t", sku: "s" });
  assert.deepEqual(decodeGoogleNotification(push({ voidedPurchaseNotification: { purchaseToken: "t", orderId: "o" } })), { kind: "revoke", purchaseToken: "t" });
  assert.equal(decodeGoogleNotification(push({ testNotification: { version: "1" } })).kind, "ignore");
  assert.equal(decodeGoogleNotification(push({ packageName: "x", voidedPurchaseNotification: { purchaseToken: "t" } }), "p").kind, "ignore");
  assert.equal(decodeGoogleNotification({}).kind, "ignore");
  assert.equal(decodeGoogleNotification({ message: { data: "!!notbase64json" } }).kind, "ignore");
});

test("google OIDC: accepts valid, rejects wrong audience, expiry, tamper, unknown kid", async () => {
  const k = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const spki = new Uint8Array(k.publicKey.export({ type: "spki", format: "der" }));
  const mk = (claims: object, kid = "k1") => {
    const h = b64u(JSON.stringify({ alg: "RS256", kid })); const p = b64u(JSON.stringify(claims));
    return `${h}.${p}.${b64u(sign("sha256", Buffer.from(`${h}.${p}`), k.privateKey))}`;
  };
  const now = 1_000_000;
  const good = { iss: "https://accounts.google.com", aud: "aud1", exp: now + 60, email: "pubsub@x.iam", email_verified: true };
  const keys = { k1: spki };
  assert.equal((await verifyGoogleOidc(mk(good), keys, { audience: "aud1", email: "pubsub@x.iam", now })).aud, "aud1");
  await assert.rejects(verifyGoogleOidc(mk({ ...good, aud: "no" }), keys, { audience: "aud1", now }), /audience/);
  await assert.rejects(verifyGoogleOidc(mk({ ...good, exp: now - 1 }), keys, { audience: "aud1", now }), /expired/);
  await assert.rejects(verifyGoogleOidc(mk(good), keys, { audience: "aud1", email: "other@x", now }), /email/);
  await assert.rejects(verifyGoogleOidc(mk(good, "zz"), keys, { audience: "aud1", now }), /unknown key/);
  const t = mk(good).split("."); t[1] = b64u(JSON.stringify({ ...good, aud: "aud1", email: "evil" }));
  await assert.rejects(verifyGoogleOidc(t.join("."), keys, { audience: "aud1", now }), /bad signature/);
});

test("spkiFromCertPem extracts the key from an X.509 PEM", () => {
  const kp = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const certDer = mkCert("c", kp.publicKey, "c", kp.privateKey, "sha256");
  const pem = `-----BEGIN CERTIFICATE-----\n${b64(certDer)}\n-----END CERTIFICATE-----`;
  assert.deepEqual(Buffer.from(spkiFromCertPem(pem)), kp.publicKey.export({ type: "spki", format: "der" }));
});

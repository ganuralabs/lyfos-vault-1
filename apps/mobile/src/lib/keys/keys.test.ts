import { test } from "node:test";
import assert from "node:assert/strict";
import { ed25519, x25519 } from "@noble/curves/ed25519";
import { p256 } from "@noble/curves/p256";
import { sha256 } from "@noble/hashes/sha256";
import { fromHex, toHex, toBase64, fromBase64, utf8, concat } from "./bytes";
import { generateVaultKey, generateIdentityKeyPair, generateDocKey, deriveDocKey, identityFromSeed } from "./vaultKeys";
import { encryptDocument, decryptDocument, wrapDocKey, unwrapDocKey } from "./docCrypto";
import { generateNomineeKeyPair, sealNomineeBox, verifyAndOpenBox, BoxError, type NomineeBox } from "./nomineeBox";
import { deriveSafetyCode, qrMatches, SAFETY_WORDLIST } from "./safetyCode";
import {
  generateRecoveryPhrase, sealRecoveryKit, openRecoveryKit, pickChallengeIndexes, checkChallenge,
} from "./recoveryKit";
import { signDestructive, verifyDestructive, deviceKeyInfo, canonicalBytes, type DeviceKeystore, type DestructivePayload } from "./deviceSign";

const ctx = { docId: "doc-123", version: 2 };
const pt = utf8("passport scan bytes");

// ---------- known answers ----------
test("Ed25519 RFC 8032 test vector 1", () => {
  const kp = identityFromSeed(fromHex("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60"));
  assert.equal(toHex(kp.publicKey), "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a");
  assert.equal(
    toHex(ed25519.sign(new Uint8Array(0), kp.seed)),
    "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b",
  );
});
test("X25519 RFC 7748 section 6.1 vector", () => {
  const a = fromHex("77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a");
  const b = fromHex("5dab087e624a8a4b79e17f8b83800ee66f3bb1292618b6fd1c2f8b27ff88e0eb");
  assert.equal(toHex(x25519.getPublicKey(a)), "8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a");
  assert.equal(toHex(x25519.getSharedSecret(a, x25519.getPublicKey(b))), "4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742");
});

// ---------- key generation ----------
test("generated keys have right sizes and are unique", () => {
  assert.equal(generateVaultKey().length, 32);
  assert.equal(generateDocKey().length, 32);
  const id = generateIdentityKeyPair();
  assert.equal(id.seed.length, 32); assert.equal(id.publicKey.length, 32);
  assert.notEqual(toHex(generateVaultKey()), toHex(generateVaultKey()));
});
test("deriveDocKey is deterministic and bound to docId and version", () => {
  const vk = generateVaultKey();
  assert.equal(toHex(deriveDocKey(vk, "a", 1)), toHex(deriveDocKey(vk, "a", 1)));
  assert.notEqual(toHex(deriveDocKey(vk, "a", 1)), toHex(deriveDocKey(vk, "a", 2)));
  assert.notEqual(toHex(deriveDocKey(vk, "a", 1)), toHex(deriveDocKey(vk, "b", 1)));
  assert.notEqual(toHex(deriveDocKey(vk, "a", 1)), toHex(deriveDocKey(generateVaultKey(), "a", 1)));
});

// ---------- docCrypto ----------
test("document round trip; nonce is fresh each time", () => {
  const k = generateDocKey();
  const c1 = encryptDocument(k, pt, ctx), c2 = encryptDocument(k, pt, ctx);
  assert.notEqual(toHex(c1), toHex(c2));
  assert.deepEqual(decryptDocument(k, c1, ctx), pt);
});
test("document: wrong key, wrong docId, wrong version, any flipped byte all fail", () => {
  const k = generateDocKey();
  const c = encryptDocument(k, pt, ctx);
  assert.throws(() => decryptDocument(generateDocKey(), c, ctx));
  assert.throws(() => decryptDocument(k, c, { ...ctx, docId: "doc-124" }));
  assert.throws(() => decryptDocument(k, c, { ...ctx, version: 3 }));
  for (let i = 0; i < c.length; i++) {
    const t = c.slice(); t[i] ^= 1;
    assert.throws(() => decryptDocument(k, t, ctx), `byte ${i}`);
  }
  assert.throws(() => decryptDocument(k, c.subarray(0, 20), ctx));
});
test("doc key wrap round trip, tamper and AAD checks, domain separation from doc bodies", () => {
  const vk = generateVaultKey(), dk = generateDocKey();
  const w = wrapDocKey(vk, dk, ctx);
  assert.deepEqual(unwrapDocKey(vk, w, ctx), dk);
  assert.throws(() => unwrapDocKey(generateVaultKey(), w, ctx));
  assert.throws(() => unwrapDocKey(vk, w, { ...ctx, docId: "x" }));
  assert.throws(() => unwrapDocKey(vk, w, { ...ctx, version: 1 }));
  for (let i = 0; i < w.length; i++) { const t = w.slice(); t[i] ^= 0x80; assert.throws(() => unwrapDocKey(vk, t, ctx)); }
  // a wrapped key must not decrypt as a document body, and vice versa
  assert.throws(() => decryptDocument(vk, w, ctx));
});

// ---------- nominee box ----------
function setup() {
  const owner = generateIdentityKeyPair();
  const nominee = generateNomineeKeyPair();
  const docKey = generateDocKey();
  const box = sealNomineeBox(docKey, nominee.publicKey, owner, ctx);
  return { owner, nominee, docKey, box };
}
const reason = (f: () => unknown) => { try { f(); } catch (e) { return (e as BoxError).reason; } return "no-throw"; };

test("nominee box round trip", () => {
  const { owner, nominee, docKey, box } = setup();
  assert.deepEqual(verifyAndOpenBox(nominee.privateKey, owner.publicKey, box, { expected: ctx, lastSeenVersion: 2 }), docKey);
});
test("nominee box: wrong nominee key, wrong owner key rejected", () => {
  const { owner, nominee, box } = setup();
  assert.equal(reason(() => verifyAndOpenBox(generateNomineeKeyPair().privateKey, owner.publicKey, box)), "recipient");
  assert.equal(reason(() => verifyAndOpenBox(nominee.privateKey, generateIdentityKeyPair().publicKey, box)), "signature");
});
test("nominee box: tampering with every field is rejected", () => {
  const { owner, nominee, box } = setup();
  const flip = (b64: string) => { const u = fromBase64(b64); u[0] ^= 1; return toBase64(u); };
  const mutants: [string, NomineeBox][] = [
    ["docId", { ...box, docId: "doc-999" }],
    ["version", { ...box, version: 3 }],
    ["nomineePub", { ...box, nomineePub: flip(box.nomineePub) }],
    ["ephPub", { ...box, ephPub: flip(box.ephPub) }],
    ["nonce", { ...box, nonce: flip(box.nonce) }],
    ["ct", { ...box, ct: flip(box.ct) }],
    ["sig", { ...box, sig: flip(box.sig) }],
  ];
  for (const [name, m] of mutants) {
    assert.notEqual(reason(() => verifyAndOpenBox(nominee.privateKey, owner.publicKey, m)), "no-throw", name);
  }
  assert.equal(reason(() => verifyAndOpenBox(nominee.privateKey, owner.publicKey, { ...box, v: 2 as any })), "format");
});
test("nominee box: bad signature rejected even when ciphertext is valid (forged box)", () => {
  const { owner, nominee, docKey } = setup();
  const attacker = generateIdentityKeyPair();
  const forged = sealNomineeBox(docKey, nominee.publicKey, attacker, ctx);
  assert.equal(reason(() => verifyAndOpenBox(nominee.privateKey, owner.publicKey, forged)), "signature");
});
test("nominee box: swapped docId or version (expected mismatch) rejected", () => {
  const { owner, nominee, box } = setup();
  assert.equal(reason(() => verifyAndOpenBox(nominee.privateKey, owner.publicKey, box, { expected: { docId: "other" } })), "mismatch");
  assert.equal(reason(() => verifyAndOpenBox(nominee.privateKey, owner.publicKey, box, { expected: { version: 1 } })), "mismatch");
});
test("nominee box: rolled-back version rejected when lastSeenVersion supplied", () => {
  const { owner, nominee } = setup();
  const old = sealNomineeBox(generateDocKey(), nominee.publicKey, owner, { docId: "doc-123", version: 1 });
  assert.equal(reason(() => verifyAndOpenBox(nominee.privateKey, owner.publicKey, old, { lastSeenVersion: 2 })), "rollback");
  assert.doesNotThrow(() => verifyAndOpenBox(nominee.privateKey, owner.publicKey, old, { lastSeenVersion: 1 }));
  assert.doesNotThrow(() => verifyAndOpenBox(nominee.privateKey, owner.publicKey, old));
});
test("nominee box: different seals of same key differ (ephemeral key)", () => {
  const { owner, nominee, docKey } = setup();
  const a = sealNomineeBox(docKey, nominee.publicKey, owner, ctx), b = sealNomineeBox(docKey, nominee.publicKey, owner, ctx);
  assert.notEqual(a.ephPub, b.ephPub); assert.notEqual(a.ct, b.ct);
});
test("nominee box: low-order nominee public key refused at seal time", () => {
  const owner = generateIdentityKeyPair();
  assert.throws(() => sealNomineeBox(generateDocKey(), new Uint8Array(32), owner, ctx));
});

// ---------- safety code ----------
test("safety code is symmetric, 8 words, 12 digits, and key-sensitive", () => {
  const a = generateIdentityKeyPair().publicKey, b = generateIdentityKeyPair().publicKey, c = generateIdentityKeyPair().publicKey;
  const ab = deriveSafetyCode(a, b), ba = deriveSafetyCode(b, a);
  assert.deepEqual(ab, ba);
  assert.equal(ab.words.length, 8);
  assert.match(ab.digits, /^\d{4} \d{4} \d{4}$/);
  assert.ok(ab.words.every((w) => SAFETY_WORDLIST.includes(w)));
  assert.equal(SAFETY_WORDLIST.length, 256);
  assert.equal(new Set(SAFETY_WORDLIST).size, 256);
  assert.notEqual(deriveSafetyCode(a, c).qr, ab.qr);
  assert.ok(qrMatches(ba.qr, a, b));
  assert.ok(!qrMatches(deriveSafetyCode(a, c).qr, a, b));
  assert.throws(() => deriveSafetyCode(a, a));
});

// ---------- recovery kit ----------
test("recovery phrase is 24 words; kit round trip; wrong phrase fails", () => {
  const phrase = generateRecoveryPhrase();
  assert.equal(phrase.split(" ").length, 24);
  const vaultKey = generateVaultKey(), identitySeed = generateIdentityKeyPair().seed;
  const blob = sealRecoveryKit(phrase, { vaultKey, identitySeed });
  const parsed = JSON.parse(blob);
  assert.equal(parsed.v, 1);
  const out = openRecoveryKit(phrase.toUpperCase().replace(/ /g, "   "), blob); // normalisation
  assert.deepEqual(out.vaultKey, vaultKey); assert.deepEqual(out.identitySeed, identitySeed);
  assert.throws(() => openRecoveryKit(generateRecoveryPhrase(), blob), /decrypt/);
  assert.throws(() => openRecoveryKit("abandon ".repeat(23) + "zoo", blob), /phrase/);
  assert.throws(() => openRecoveryKit(phrase.split(" ").slice(0, 12).join(" "), blob), /phrase/);
});
test("recovery kit: tamper with any blob field fails; garbage rejected", () => {
  const phrase = generateRecoveryPhrase();
  const blob = JSON.parse(sealRecoveryKit(phrase, { vaultKey: generateVaultKey(), identitySeed: generateIdentityKeyPair().seed }));
  for (const f of ["salt", "nonce", "ct"]) {
    const u = fromBase64(blob[f]); u[0] ^= 1;
    assert.throws(() => openRecoveryKit(phrase, JSON.stringify({ ...blob, [f]: toBase64(u) })), f);
  }
  assert.throws(() => openRecoveryKit(phrase, JSON.stringify({ ...blob, v: 2 })), /format/);
  assert.throws(() => openRecoveryKit(phrase, "not json"), /format/);
});
test("challenge: 3 distinct in-range indexes; check accepts right words only", () => {
  for (let i = 0; i < 200; i++) {
    const idx = pickChallengeIndexes(3);
    assert.equal(new Set(idx).size, 3);
    assert.ok(idx.every((n) => n >= 0 && n < 24));
  }
  const phrase = generateRecoveryPhrase(), w = phrase.split(" ");
  const idx = pickChallengeIndexes(3);
  assert.ok(checkChallenge(phrase, idx.map((index) => ({ index, word: ` ${w[index].toUpperCase()} ` }))));
  assert.ok(!checkChallenge(phrase, idx.map((index, j) => ({ index, word: j === 0 ? "zzz" : w[index] }))));
  assert.ok(!checkChallenge(phrase, []));
  assert.ok(!checkChallenge(phrase, [{ index: 99, word: "x" }]));
});

// ---------- device signing (mocked keystore, software P-256, same DER/SHA-256/SPKI shape as native) ----------
const SPKI_HDR = fromHex("3059301306072a8648ce3d020106082a8648ce3d030107034200");
function mockKeystore(hardware: boolean) {
  const priv = p256.utils.randomPrivateKey();
  const spki = concat(SPKI_HDR, p256.getPublicKey(priv, false));
  const ks: DeviceKeystore = {
    async createDeviceKey() { return { publicKey: toBase64(spki), hardwareBacked: hardware }; },
    async sign(_alias, b64) { return toBase64(p256.sign(sha256(fromBase64(b64)), priv, { lowS: false }).toDERRawBytes()); },
    async deviceKeyInfo() { return hardware ? { hardwareBacked: true, level: "SecureEnclave" } : { hardwareBacked: false, level: "software" }; },
  };
  return { ks, spki };
}
const payload: DestructivePayload = { action: "delete-document", targetId: "doc-123", ts: 1766200000000, nonce: "n-1" };

test("device signature verifies; any payload field change, wrong key, bad sig fail", async () => {
  const { ks, spki } = mockKeystore(true);
  const { signature } = await signDestructive("alias", payload, ks);
  const der = fromBase64(signature);
  assert.ok(verifyDestructive(spki, payload, der));
  assert.ok(!verifyDestructive(spki, { ...payload, action: "remove-nominee" }, der));
  assert.ok(!verifyDestructive(spki, { ...payload, targetId: "doc-124" }, der));
  assert.ok(!verifyDestructive(spki, { ...payload, ts: payload.ts + 1 }, der));
  assert.ok(!verifyDestructive(spki, { ...payload, nonce: "n-2" }, der));
  assert.ok(!verifyDestructive(mockKeystore(true).spki, payload, der));
  const bad = der.slice(); bad[10] ^= 1;
  assert.ok(!verifyDestructive(spki, payload, bad));
  assert.ok(!verifyDestructive(spki.subarray(0, 50), payload, der));
  assert.ok(!verifyDestructive(spki, payload, new Uint8Array(3)));
});
test("canonical payload bytes are unambiguous across fields", () => {
  const a = canonicalBytes({ ...payload, targetId: "ab", nonce: "c" });
  const b = canonicalBytes({ ...payload, targetId: "a", nonce: "bc" });
  assert.notEqual(toHex(a), toHex(b));
});
test("deviceKeyInfo reports software fallback honestly", async () => {
  assert.deepEqual(await deviceKeyInfo("a", mockKeystore(false).ks), { hardwareBacked: false, level: "software" });
  assert.equal((await deviceKeyInfo("a", mockKeystore(true).ks)).hardwareBacked, true);
});

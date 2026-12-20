import { test } from "node:test";
import assert from "node:assert/strict";
import { ed25519, x25519 } from "@noble/curves/ed25519";
import { hkdf } from "@noble/hashes/hkdf";
import { sha256 } from "@noble/hashes/sha256";
import { xchacha20poly1305 } from "@noble/ciphers/chacha";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { frame, toHex, u32, utf8, wipe, concat } from "./bytes";
import {
  makeNomineeKeys, sealBox, openBox, boxAad, boxKey, signBox, verifyBox, safetyCode, safetyCodeMatches,
  parseSafetyQr, makeCheckChallenge, answerCheck, verifyCheckAnswer, BOX_LEN, type BoxContext, type Rng,
} from "./nomineeCrypto";

/** Deterministic rng: counter-filled stream from a label. */
function det(label: string): Rng {
  let c = 0;
  return (n) => { const out = new Uint8Array(n); let o = 0; while (o < n) { const h = sha256(utf8(`${label}:${c++}`)); out.set(h.subarray(0, Math.min(32, n - o)), o); o += 32; } return out; };
}

const owner = ed25519.getPublicKey(det("owner")(32));
const ownerSeed = det("owner")(32);
const nom = makeNomineeKeys(det("nominee"));
const docKey = det("dockey")(32);
const ctx: BoxContext = { ownerIdentityPublic: owner, nomineeId: "nom-1", docId: "doc-1", version: 3, keyVersion: 1 };
const cctx = { ownerIdentityPublic: owner, nomineeId: "nom-1", keyVersion: 1 };

test("makeNomineeKeys is deterministic and well-formed", () => {
  const a = makeNomineeKeys(det("x")), b = makeNomineeKeys(det("x")), c = makeNomineeKeys(det("y"));
  assert.equal(toHex(a.boxPublic), toHex(b.boxPublic));
  assert.equal(toHex(a.signPublic), toHex(b.signPublic));
  assert.notEqual(toHex(a.boxPublic), toHex(c.boxPublic));
  assert.equal(a.boxPublic.length, 32); assert.equal(a.signPublic.length, 32);
  assert.equal(toHex(a.signPublic), toHex(ed25519.getPublicKey(a.signSecret)));
  assert.equal(toHex(makeNomineeKeys().boxSecret).length, 64);
});

test("box round trip, random and deterministic", () => {
  const box = sealBox(docKey, nom.boxPublic, ctx);
  assert.equal(box.length, BOX_LEN);
  assert.deepEqual(openBox(box, nom.boxSecret, ctx), docKey);
  const d1 = sealBox(docKey, nom.boxPublic, ctx, det("seal")), d2 = sealBox(docKey, nom.boxPublic, ctx, det("seal"));
  assert.equal(toHex(d1), toHex(d2));
  assert.notEqual(toHex(sealBox(docKey, nom.boxPublic, ctx)), toHex(sealBox(docKey, nom.boxPublic, ctx)));
});

test("wrong nominee key fails", () => {
  const box = sealBox(docKey, nom.boxPublic, ctx);
  assert.throws(() => openBox(box, makeNomineeKeys(det("other")).boxSecret, ctx));
});

test("tampering any region fails", () => {
  const box = sealBox(docKey, nom.boxPublic, ctx);
  for (const i of [0, 31, 32, 55, 56, 80, BOX_LEN - 1]) {
    const t = box.slice(); t[i] ^= 1;
    assert.throws(() => openBox(t, nom.boxSecret, ctx), `byte ${i}`);
  }
  assert.throws(() => openBox(box.subarray(0, BOX_LEN - 1), nom.boxSecret, ctx));
});

test("AAD binds owner, nominee, doc, version, keyVersion", () => {
  const box = sealBox(docKey, nom.boxPublic, ctx);
  const variants: BoxContext[] = [
    { ...ctx, docId: "doc-2" }, { ...ctx, version: 4 }, { ...ctx, keyVersion: 2 },
    { ...ctx, nomineeId: "nom-2" }, { ...ctx, ownerIdentityPublic: ed25519.getPublicKey(det("o2")(32)) },
  ];
  for (const v of variants) assert.throws(() => openBox(box, nom.boxSecret, v));
});

test("owner signature: valid, and fails on any changed field or other owner", () => {
  const box = sealBox(docKey, nom.boxPublic, ctx);
  const t = { nomineeId: "nom-1", docId: "doc-1", version: 3, keyVersion: 1, box };
  const sig = signBox(ownerSeed, t);
  assert.equal(sig.length, 64);
  assert.equal(verifyBox(owner, t, sig), true);
  const tampered = box.slice(); tampered[60] ^= 1;
  for (const bad of [
    { ...t, nomineeId: "nom-2" }, { ...t, docId: "doc-2" }, { ...t, version: 4 },
    { ...t, keyVersion: 2 }, { ...t, box: tampered },
  ]) assert.equal(verifyBox(owner, bad, sig), false);
  assert.equal(verifyBox(ed25519.getPublicKey(det("o2")(32)), t, sig), false);
  const s2 = sig.slice(); s2[0] ^= 1;
  assert.equal(verifyBox(owner, t, s2), false);
  assert.equal(verifyBox(owner, t, new Uint8Array(3)), false);
});

test("known answer: HKDF key, AAD framing and wire layout", () => {
  // Reconstruct independently from primitives.
  const rng = det("kat");
  const box = sealBox(docKey, nom.boxPublic, ctx, rng);
  const rng2 = det("kat"); const ephSecret = rng2(32); const nonce = rng2(24);
  const ephPub = x25519.getPublicKey(ephSecret);
  const shared = x25519.getSharedSecret(ephSecret, nom.boxPublic);
  const key = hkdf(sha256, shared, concat(ephPub, nom.boxPublic), frame("lyfos/v2/nominee-box"), 32);
  const aad = frame("lyfos/v2/nominee-box-aad", owner, "nom-1", "doc-1", u32(3), u32(1));
  assert.equal(toHex(boxAad(ctx)), toHex(aad));
  assert.equal(toHex(boxKey(shared, ephPub, nom.boxPublic)), toHex(key));
  const expected = concat(ephPub, nonce, xchacha20poly1305(key, nonce, aad).encrypt(docKey));
  assert.equal(toHex(box), toHex(expected));
  // Frozen digest so format drift is caught.
  assert.equal(toHex(sha256(box)), KAT_BOX_SHA256);
  assert.equal(toHex(aad.subarray(0, 4)), "00000018");
});
const KAT_BOX_SHA256 = "8817464207f18a303fa51a4947d99a65c23662e6b5960422577f12ced182c4aa";

test("decrypted docKey is a fresh copy; wipe does not touch the box", () => {
  const box = sealBox(docKey, nom.boxPublic, ctx);
  const copy = box.slice();
  const out = openBox(box, nom.boxSecret, ctx);
  assert.notEqual(out.buffer, box.buffer);
  wipe(out);
  assert.deepEqual(out, new Uint8Array(32));
  assert.deepEqual(box, copy);
  assert.deepEqual(openBox(box, nom.boxSecret, ctx), docKey);
  // caller's input key is not modified or retained
  const k = docKey.slice(); sealBox(k, nom.boxPublic, ctx); assert.deepEqual(k, docKey);
});

test("safety code: stable, words are BIP39, any key change changes it", () => {
  const a = safetyCode(owner, nom.boxPublic, nom.signPublic);
  const b = safetyCode(owner, nom.boxPublic, nom.signPublic);
  assert.deepEqual(a.words, b.words); assert.equal(a.qr, b.qr);
  assert.equal(a.words.length, 4);
  for (const w of a.words) assert.ok(wordlist.includes(w), w);
  assert.equal(safetyCodeMatches(a, b), true);
  const other = makeNomineeKeys(det("zz"));
  const o2 = ed25519.getPublicKey(det("o3")(32));
  for (const c of [
    safetyCode(o2, nom.boxPublic, nom.signPublic),
    safetyCode(owner, other.boxPublic, nom.signPublic),
    safetyCode(owner, nom.boxPublic, other.signPublic),
  ]) { assert.equal(safetyCodeMatches(a, c), false); assert.notEqual(a.qr, c.qr); }
  // field order matters (frame, not concat): swapping box/sign public differs
  assert.equal(safetyCodeMatches(a, safetyCode(owner, nom.signPublic, nom.boxPublic)), false);
  // first word = top 11 bits of hash
  assert.equal(a.words[0], wordlist[((a.hash[0] << 3) | (a.hash[1] >> 5)) & 0x7ff]);
  assert.throws(() => safetyCode(owner.subarray(0, 31), nom.boxPublic, nom.signPublic));
});

test("safety QR round trip and malformed rejected", () => {
  const a = safetyCode(owner, nom.boxPublic, nom.signPublic);
  assert.match(a.qr, /^lyfos-safe:1:[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(parseSafetyQr(a.qr), a.hash);
  assert.equal(safetyCodeMatches(parseSafetyQr(a.qr)!, a), true);
  const body = a.qr.slice("lyfos-safe:1:".length);
  const bad = [
    "", "garbage", "lyfos-safe:2:" + body, "lyfos-safe:1:", "lyfos-safe:1:" + body.slice(1),
    "lyfos-safe:1:" + body + "A", "lyfos-safe:1:" + body.slice(0, 42) + "!", "lyfos-safe:1:" + body + "=",
    "lyfos-safety:1:" + body, " " + a.qr,
    // non-canonical final character (extra tail bits set)
    "lyfos-safe:1:" + body.slice(0, 42) + "B",
  ];
  for (const s of bad) assert.equal(parseSafetyQr(s), null, s);
  assert.equal(parseSafetyQr(null as any), null);
});

test("yearly check: round trip, wrong signer, wrong recipient, wrong context", () => {
  const ch = makeCheckChallenge(nom.boxPublic, cctx);
  assert.equal(ch.box.length, BOX_LEN); assert.equal(ch.expectedHash.length, 32);
  const sig = answerCheck(ch, nom.boxSecret, nom.signSeed, cctx);
  assert.equal(verifyCheckAnswer(nom.signPublic, ch.expectedHash, sig), true);
  const imp = makeNomineeKeys(det("imp"));
  assert.equal(verifyCheckAnswer(imp.signPublic, ch.expectedHash, sig), false);
  const wrongSigner = answerCheck(ch, nom.boxSecret, imp.signSeed, cctx);
  assert.equal(verifyCheckAnswer(nom.signPublic, ch.expectedHash, wrongSigner), false);
  assert.throws(() => answerCheck(ch, imp.boxSecret, nom.signSeed, cctx));
  assert.throws(() => answerCheck(ch, nom.boxSecret, nom.signSeed, { ...cctx, keyVersion: 2 }));
  assert.throws(() => answerCheck(ch, nom.boxSecret, nom.signSeed, { ...cctx, nomineeId: "x" }));
  assert.throws(() => answerCheck({ ...ch, challengeId: "other" }, nom.boxSecret, nom.signSeed, cctx));
  const ch2 = makeCheckChallenge(nom.boxPublic, cctx);
  assert.notEqual(ch.challengeId, ch2.challengeId);
  assert.equal(verifyCheckAnswer(nom.signPublic, ch2.expectedHash, sig), false);
  // a doc box can't be answered as a check, nor a check opened as a doc box
  const dbox = sealBox(docKey, nom.boxPublic, ctx);
  assert.throws(() => answerCheck({ challengeId: "id", box: dbox }, nom.boxSecret, nom.signSeed, cctx));
  assert.throws(() => openBox(ch.box, nom.boxSecret, ctx));
});

test("deterministic check challenge", () => {
  const a = makeCheckChallenge(nom.boxPublic, cctx, det("c")), b = makeCheckChallenge(nom.boxPublic, cctx, det("c"));
  assert.equal(a.challengeId, b.challengeId); assert.equal(toHex(a.box), toHex(b.box));
  assert.equal(toHex(a.expectedHash), toHex(b.expectedHash));
});

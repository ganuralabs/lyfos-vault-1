import { test } from "node:test";
import assert from "node:assert/strict";
import { appleToIncoming, decide, decodeJwsPayload, googleToIncoming, VAULT_PRODUCT_ID } from "./store.ts";

const uid = "11111111-2222-3333-4444-555555555555";
const tx = { originalTransactionId: "1000", productId: VAULT_PRODUCT_ID, bundleId: "in.ganura.lyfos", environment: "Sandbox" as const, appAccountToken: uid };

test("apple: valid sandbox purchase", () => {
  const i = appleToIncoming(tx, { bundleId: "in.ganura.lyfos", userId: uid });
  assert.equal(i.purchased, true); assert.equal(i.environment, "sandbox");
});
test("apple: wrong bundle, product or account are rejected", () => {
  assert.throws(() => appleToIncoming({ ...tx, bundleId: "x" }, { bundleId: "in.ganura.lyfos", userId: uid }));
  assert.throws(() => appleToIncoming({ ...tx, productId: "other" }, { bundleId: "in.ganura.lyfos", userId: uid }));
  assert.throws(() => appleToIncoming({ ...tx, appAccountToken: "aaaa" }, { bundleId: "in.ganura.lyfos", userId: uid }));
  assert.throws(() => appleToIncoming({ ...tx, appAccountToken: undefined }, { bundleId: "in.ganura.lyfos", userId: uid }));
});
test("apple: revocationDate means refunded", () => {
  const i = appleToIncoming({ ...tx, revocationDate: 1 }, { bundleId: "in.ganura.lyfos", userId: uid });
  assert.equal(i.refunded, true); assert.equal(i.purchased, false);
});
test("google: purchased / pending / cancelled / wrong account", () => {
  const ok = googleToIncoming({ purchaseState: 0, obfuscatedExternalAccountId: uid, purchaseType: 0 }, "tok", VAULT_PRODUCT_ID, { userId: uid });
  assert.equal(ok.purchased, true); assert.equal(ok.environment, "sandbox");
  assert.equal(googleToIncoming({ purchaseState: 2, obfuscatedExternalAccountId: uid }, "t", VAULT_PRODUCT_ID, { userId: uid }).purchased, false);
  assert.equal(googleToIncoming({ purchaseState: 1, obfuscatedExternalAccountId: uid }, "t", VAULT_PRODUCT_ID, { userId: uid }).refunded, true);
  assert.throws(() => googleToIncoming({ purchaseState: 0, obfuscatedExternalAccountId: "zzz" }, "t", VAULT_PRODUCT_ID, { userId: uid }));
});
const paid = { plan: "vault", status: "active", provider: "razorpay", current_period_end: null };
const trial = { plan: "vault", status: "trialing", provider: "system", current_period_end: new Date(Date.now() + 86400e3).toISOString() };
const inc = { store: "apple" as const, transactionId: "1", productId: VAULT_PRODUCT_ID, environment: "production" as const, purchased: true, refunded: false };
test("entitlement: free and trial users get granted, paid users get a duplicate flag", () => {
  assert.equal(decide(null, inc, false).action, "grant");
  assert.equal(decide({ ...paid, plan: "free", status: "active" }, inc, false).action, "grant");
  assert.equal(decide(trial, inc, false).action, "grant");
  assert.equal(decide(paid, inc, false).action, "duplicate");
});
test("entitlement: restore is idempotent; refund revokes only its own entitlement", () => {
  assert.equal(decide({ ...paid, provider: "apple" }, inc, true).action, "grant");
  assert.equal(decide({ ...paid, provider: "apple" }, { ...inc, purchased: false, refunded: true }, true).action, "revoke");
  assert.equal(decide(paid, { ...inc, purchased: false, refunded: true }, false).action, "ignore");
  assert.equal(decide(null, { ...inc, purchased: false }, false).action, "ignore");
});
test("decodeJwsPayload reads a JWS payload", () => {
  const p = Buffer.from(JSON.stringify({ a: 1 })).toString("base64url");
  assert.deepEqual(decodeJwsPayload(`x.${p}.y`), { a: 1 });
});

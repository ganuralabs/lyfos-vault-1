import { test } from "node:test";
import assert from "node:assert/strict";
import { toVerifyBody, VAULT_PRODUCT_ID } from "./storeBody";

test("iOS: uses the original transaction id when present", () => {
  assert.deepEqual(toVerifyBody({ productId: VAULT_PRODUCT_ID, transactionId: "2", originalTransactionIdentifierIOS: "1" }, "ios"), { platform: "apple", transactionId: "1" });
  assert.deepEqual(toVerifyBody({ productId: VAULT_PRODUCT_ID, transactionId: "2" }, "ios"), { platform: "apple", transactionId: "2" });
});
test("Android: needs a purchase token", () => {
  assert.deepEqual(toVerifyBody({ productId: VAULT_PRODUCT_ID, purchaseToken: "tok" }, "android"), { platform: "google", productId: VAULT_PRODUCT_ID, purchaseToken: "tok" });
  assert.equal(toVerifyBody({ productId: VAULT_PRODUCT_ID }, "android"), null);
});
test("other products and web are ignored", () => {
  assert.equal(toVerifyBody({ productId: "something.else", transactionId: "1" }, "ios"), null);
  assert.equal(toVerifyBody({ productId: VAULT_PRODUCT_ID, transactionId: "1" }, "web"), null);
});

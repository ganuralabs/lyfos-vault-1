// Pure helpers for Apple / Google store purchases. No Deno or network APIs
// here, so they run under plain Node tests too (store.test.ts).

export const VAULT_PRODUCT_ID = "in.ganura.lyfos.vault";

export type Existing = {
  plan: string;
  status: string;
  provider: string | null;
  current_period_end: string | null;
} | null;

export type Incoming = {
  store: "apple" | "google";
  transactionId: string;       // Apple originalTransactionId / Google purchaseToken
  productId: string;
  environment: "production" | "sandbox";
  purchased: boolean;          // false = pending / cancelled / refunded
  refunded: boolean;
};

export type Decision =
  | { action: "grant" }                     // write/overwrite the subscriptions row
  | { action: "duplicate" }                 // user already has Vault from another channel: log only
  | { action: "revoke" }                    // refund / revoke of THIS transaction's channel
  | { action: "ignore"; reason: string };

/** Base64url JWS payload decode (Apple signedTransactionInfo etc.). Does NOT verify a signature;
 *  callers only use it on data fetched directly from Apple's API over TLS with our own credentials. */
export function decodeJwsPayload<T = Record<string, unknown>>(jws: string): T {
  const parts = jws.split(".");
  if (parts.length !== 3) throw new Error("not a JWS");
  const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const json = typeof Buffer !== "undefined"
    ? Buffer.from(padded, "base64").toString("utf8")
    : new TextDecoder().decode(Uint8Array.from(atob(padded), (c) => c.charCodeAt(0)));
  return JSON.parse(json) as T;
}

export type AppleTx = {
  originalTransactionId: string;
  productId: string;
  bundleId: string;
  environment: "Production" | "Sandbox";
  appAccountToken?: string;       // the Lyfos user id, set at purchase time
  revocationDate?: number;        // ms epoch, present if refunded / revoked
  type?: string;
};

/** Validate an Apple transaction against what we expect, and map to Incoming. */
export function appleToIncoming(tx: AppleTx, expect: { bundleId: string; userId: string }): Incoming {
  if (tx.bundleId !== expect.bundleId) throw new Error("bundle id mismatch");
  if (tx.productId !== VAULT_PRODUCT_ID) throw new Error("unknown product");
  if (!tx.appAccountToken || tx.appAccountToken.toLowerCase() !== expect.userId.toLowerCase()) {
    throw new Error("purchase belongs to a different account");
  }
  const refunded = typeof tx.revocationDate === "number";
  return {
    store: "apple",
    transactionId: tx.originalTransactionId,
    productId: tx.productId,
    environment: tx.environment === "Sandbox" ? "sandbox" : "production",
    purchased: !refunded,
    refunded,
  };
}

export type GoogleProductPurchase = {
  purchaseState?: number;          // 0 purchased, 1 cancelled, 2 pending
  acknowledgementState?: number;   // 0 not acknowledged, 1 acknowledged
  obfuscatedExternalAccountId?: string;
  purchaseType?: number;           // 0 test (license testing), 1 promo, 2 rewarded; absent = real
  productId?: string;
  refundableQuantity?: number;
};

export function googleToIncoming(
  p: GoogleProductPurchase,
  token: string,
  productId: string,
  expect: { userId: string },
): Incoming {
  if (productId !== VAULT_PRODUCT_ID) throw new Error("unknown product");
  if (!p.obfuscatedExternalAccountId || p.obfuscatedExternalAccountId.toLowerCase() !== expect.userId.toLowerCase()) {
    throw new Error("purchase belongs to a different account");
  }
  const state = p.purchaseState ?? 2;
  return {
    store: "google",
    transactionId: token,
    productId,
    environment: p.purchaseType === 0 ? "sandbox" : "production",
    purchased: state === 0,
    refunded: state === 1,
  };
}

/** Whether the existing row already grants a paid plan right now. */
export function hasActivePaid(e: Existing, now = new Date()): boolean {
  if (!e) return false;
  if (e.plan === "free") return false;
  if (e.status === "active") return true;
  if (e.status === "trialing" && e.current_period_end && new Date(e.current_period_end) > now) return false; // a trial is not "paid"
  return false;
}

/**
 * One entitlement rule: any active purchase unlocks everywhere; a second purchase never
 * overrides or downgrades the first (it is logged as 'duplicate' for a possible refund).
 * `sameChannelRow` is true when the existing row was written by this same transaction.
 */
export function decide(existing: Existing, incoming: Incoming, sameChannelRow: boolean): Decision {
  if (incoming.refunded) return sameChannelRow ? { action: "revoke" } : { action: "ignore", reason: "refund of a transaction that is not the active entitlement" };
  if (!incoming.purchased) return { action: "ignore", reason: "purchase not completed" };
  if (sameChannelRow) return { action: "grant" }; // idempotent re-verify / restore
  if (hasActivePaid(existing)) return { action: "duplicate" };
  return { action: "grant" };
}

import { test } from "node:test";
import assert from "node:assert/strict";
import { applyIncoming } from "./storeApply.ts";
import { VAULT_PRODUCT_ID } from "./store.ts";

// Minimal in-memory stand-in for the supabase-js admin client.
function fakeAdmin(seed: { subscriptions?: any; store_transactions?: any[] } = {}) {
  const t: Record<string, any[]> = { subscriptions: seed.subscriptions ? [seed.subscriptions] : [], store_transactions: seed.store_transactions ?? [], billing_events: [] };
  const from = (name: string) => {
    let filters: [string, any][] = []; let mode = "select";
    const q: any = {
      select: () => q, eq: (k: string, v: any) => (filters.push([k, v]), q),
      update: (patch: any) => { mode = "update"; (q as any)._patch = patch; return q; },
      maybeSingle: async () => ({ data: t[name].find((r) => filters.every(([k, v]) => r[k] === v)) ?? null }),
      upsert: async (row: any, o: any) => { const keys = o.onConflict.split(","); const i = t[name].findIndex((r) => keys.every((k: string) => r[k] === row[k])); i >= 0 ? (t[name][i] = { ...t[name][i], ...row }) : t[name].push(row); return { error: null }; },
      insert: (row: any) => { t[name].push(row); return Promise.resolve({ error: null }); },
      then: (res: any) => { if (mode === "update") t[name].filter((r) => filters.every(([k, v]) => r[k] === v)).forEach((r) => Object.assign(r, q._patch)); res({ error: null }); },
    };
    return q;
  };
  return { from, t };
}
const inc = (over: any = {}) => ({ store: "apple" as const, transactionId: "T1", productId: VAULT_PRODUCT_ID, environment: "sandbox" as const, purchased: true, refunded: false, ...over });

test("first purchase grants vault and logs the transaction", async () => {
  const a = fakeAdmin();
  const r = await applyIncoming(a, "u1", inc());
  assert.equal(r.state, "purchased");
  assert.equal(a.t.subscriptions[0].plan, "vault"); assert.equal(a.t.subscriptions[0].provider, "apple");
  assert.equal(a.t.store_transactions[0].state, "purchased");
});
test("restore of the same transaction is idempotent", async () => {
  const a = fakeAdmin();
  await applyIncoming(a, "u1", inc()); const r = await applyIncoming(a, "u1", inc());
  assert.equal(r.state, "purchased"); assert.equal(a.t.subscriptions.length, 1);
});
test("buying on Android after paying on the web does not override: logged duplicate", async () => {
  const a = fakeAdmin({ subscriptions: { user_id: "u1", plan: "vault", status: "active", provider: "razorpay", current_period_end: null } });
  const r = await applyIncoming(a, "u1", inc({ store: "google", transactionId: "tok" }));
  assert.equal(r.state, "duplicate"); assert.equal(a.t.subscriptions[0].provider, "razorpay");
});
test("refund of the entitlement's own transaction revokes it", async () => {
  const a = fakeAdmin();
  await applyIncoming(a, "u1", inc());
  const r = await applyIncoming(a, "u1", inc({ purchased: false, refunded: true }));
  assert.equal(r.state, "refunded"); assert.equal(a.t.subscriptions[0].status, "cancelled");
});
test("a transaction cannot be claimed by a different account", async () => {
  const a = fakeAdmin(); await applyIncoming(a, "u1", inc());
  await assert.rejects(() => applyIncoming(a, "u2", inc()), /another account/);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { runSignOutFlow, wipeAndSignOut, signOutPrompts, type SignOutDeps } from "./signOutWipe";

function fake(o: { confirmed?: boolean; failSignOut?: boolean; failWipe?: boolean; failKitState?: boolean } = {}) {
  const calls: string[] = [];
  const d: SignOutDeps = {
    getKitConfirmed: async () => { calls.push("kitState"); if (o.failKitState) throw new Error("x"); return o.confirmed ?? true; },
    lockVault: () => { calls.push("lock"); },
    wipeLocalKeys: async () => { calls.push("wipe"); if (o.failWipe) throw new Error("x"); },
    clearKitQueue: async () => { calls.push("kitQueue"); },
    clearDocQueue: async () => { calls.push("docQueue"); },
    signOut: async () => { calls.push("signOut"); if (o.failSignOut) throw new Error("offline"); },
  };
  return { d, calls };
}

test("order: lock, wipe keys, clear queues, then sign out last", async () => {
  const f = fake();
  const r = await wipeAndSignOut(f.d);
  assert.deepEqual(f.calls, ["lock", "wipe", "kitQueue", "docQueue", "signOut"]);
  assert.deepEqual(r, { keysWiped: true, signedOut: true });
});
test("signOut failure still wipes keys and queues first", async () => {
  const f = fake({ failSignOut: true });
  const r = await wipeAndSignOut(f.d);
  assert.deepEqual(f.calls, ["lock", "wipe", "kitQueue", "docQueue", "signOut"]);
  assert.deepEqual(r, { keysWiped: true, signedOut: false });
});
test("a failed key wipe is reported and the rest still runs", async () => {
  const f = fake({ failWipe: true });
  const r = await wipeAndSignOut(f.d);
  assert.equal(r.keysWiped, false);
  assert.ok(f.calls.includes("signOut") && f.calls.includes("docQueue"));
});
test("confirmed kit: one prompt; unconfirmed: a second explicit prompt with the warning", () => {
  assert.equal(signOutPrompts(true).length, 1);
  const p = signOutPrompts(false);
  assert.equal(p.length, 2);
  assert.match(p[0].message, /removes your vault key from this phone/);
  assert.equal(p[1].message, "You haven't confirmed your Recovery Page. Without it, signing out can lose your vault.");
});
test("flow: nothing is touched before confirmation, and declining cancels with no wipe", async () => {
  const f = fake({ confirmed: true });
  const seen: string[] = [];
  const r = await runSignOutFlow(f.d, async (p) => { seen.push(p.title); assert.deepEqual(f.calls, ["kitState"]); return false; });
  assert.equal(r, "cancelled"); assert.equal(seen.length, 1); assert.deepEqual(f.calls, ["kitState"]);
});
test("flow: unconfirmed kit declining the second prompt cancels with no wipe", async () => {
  const f = fake({ confirmed: false });
  let n = 0;
  const r = await runSignOutFlow(f.d, async () => ++n === 1);
  assert.equal(r, "cancelled"); assert.equal(n, 2); assert.deepEqual(f.calls, ["kitState"]);
});
test("flow: unconfirmed and both confirmed wipes; unknown kit state counts as unconfirmed", async () => {
  const f = fake({ failKitState: true });
  let n = 0;
  const r = await runSignOutFlow(f.d, async () => { n++; return true; });
  assert.equal(n, 2);
  assert.deepEqual(r, { keysWiped: true, signedOut: true });
  assert.deepEqual(f.calls, ["kitState", "lock", "wipe", "kitQueue", "docQueue", "signOut"]);
});

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { configureKitStore, uploadKit, fetchKitBlob, flushPendingKitUpload, hasKitSession, KEY_PREFIX, type KitClient } from "./kitStore";

function fake(opts: { user?: string | null; failUpsert?: boolean } = {}) {
  const rows = new Map<string, any>();
  const store = new Map<string, string>();
  const user = opts.user === undefined ? "u1" : opts.user;
  const client: KitClient = {
    auth: { getUser: async () => ({ data: { user: user ? { id: user } : null } }) },
    from: () => ({
      upsert: async (row) => { if (opts.failUpsert) return { error: new Error("offline") }; rows.set(row.user_id as string, row); return { error: null }; },
      select: () => ({ eq: (_c, v) => ({ maybeSingle: async () => ({ data: rows.get(v) ?? null, error: null }) }) }),
    }),
  };
  const storage = { getItem: async (k: string) => store.get(k) ?? null, setItem: async (k: string, v: string) => { store.set(k, v); }, removeItem: async (k: string) => { store.delete(k); } };
  return { client, storage, rows, store };
}
const kit = { kitBlob: "BLOB", identityPublicKey: "PUB", devicePublicKey: "DEV", e2eeBackup: true };
beforeEach(() => configureKitStore(null));

test("upload upserts for the signed-in user and fetch returns the blob", async () => {
  const f = fake(); configureKitStore(f);
  assert.equal(await uploadKit(kit), "uploaded");
  assert.equal(f.rows.get("u1").kit_blob, "BLOB");
  assert.equal(f.rows.get("u1").e2ee_backup, true);
  assert.equal(await fetchKitBlob(), "BLOB");
  assert.equal(f.store.size, 0);
});
test("failed upload is queued and flushed later; phrase is never stored", async () => {
  const bad = fake({ failUpsert: true }); configureKitStore(bad);
  assert.equal(await uploadKit(kit), "queued");
  const pending = bad.store.get(`${KEY_PREFIX}pendingKitUpload`)!;
  assert.ok(pending && !/phrase/i.test(pending));
  assert.equal(await flushPendingKitUpload(), false);
  const good = fake(); good.store.set(`${KEY_PREFIX}pendingKitUpload`, pending); configureKitStore(good);
  assert.equal(await flushPendingKitUpload(), true);
  assert.equal(good.rows.get("u1").kit_blob, "BLOB");
  assert.equal(good.store.size, 0);
});
test("flush with nothing pending is a no-op true", async () => {
  configureKitStore(fake()); assert.equal(await flushPendingKitUpload(), true);
});
test("signed out: upload queues, fetch is null, hasKitSession false", async () => {
  const f = fake({ user: null }); configureKitStore(f);
  assert.equal(await uploadKit(kit), "queued");
  assert.equal(await fetchKitBlob(), null);
  assert.equal(await hasKitSession(), false);
});
test("no client configured: queues and fetch null", async () => {
  const f = fake(); configureKitStore({ client: null, storage: f.storage });
  assert.equal(await uploadKit(kit), "queued");
  assert.equal(await fetchKitBlob(), null);
});

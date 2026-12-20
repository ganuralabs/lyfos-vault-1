import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { configureKitStore, createKit, rotateKitUpload, hasServerKit, takeVaultExistsFlag, clearKitQueue, kitBlobHash, fetchKitBlob, flushPendingKitUpload, hasKitSession, KEY_PREFIX, type KitClient } from "./kitStore";

/** Fake backend that enforces the same rules as migration 0033 (insert-only create, proven rotation). */
function fake(opts: { user?: string | null; offline?: boolean; beforeUpdate?: (rows: Map<string, any>) => void } = {}) {
  const rows = new Map<string, any>();
  const store = new Map<string, string>();
  const user = opts.user === undefined ? "u1" : opts.user;
  const client: KitClient = {
    auth: { getUser: async () => ({ data: { user: user ? { id: user } : null } }) },
    from: () => ({
      insert: async (row) => {
        if (opts.offline) return { error: { message: "offline" } };
        if (rows.has(row.user_id as string)) return { error: { code: "23505" } };
        rows.set(row.user_id as string, { ...row }); return { error: null };
      },
      update: (row) => ({
        eq: async (_c, v) => {
          if (opts.offline) return { error: { message: "offline" } };
          opts.beforeUpdate?.(rows);
          const old = rows.get(v);
          if (!old) return { error: null };
          if (row.kit_version !== old.kit_version + 1 || row.rotated_from !== kitBlobHash(old.kit_blob)) return { error: { code: "23514" } };
          rows.set(v, { ...old, ...row }); return { error: null };
        },
      }),
      select: () => ({ eq: (_c, v) => ({ maybeSingle: async () => (opts.offline ? { data: null, error: new Error("offline") } : { data: rows.get(v) ?? null, error: null }) }) }),
    }),
  };
  const storage = { getItem: async (k: string) => store.get(k) ?? null, setItem: async (k: string, v: string) => { store.set(k, v); }, removeItem: async (k: string) => { store.delete(k); } };
  return { client, storage, rows, store };
}
const kit = { kitBlob: "BLOB", identityPublicKey: "PUB", devicePublicKey: "DEV", e2eeBackup: true };
const PENDING = `${KEY_PREFIX}pendingKitUpload`;
beforeEach(() => configureKitStore(null));

test("kitBlobHash matches the sha256 hex the server trigger computes (known vectors)", () => {
  assert.equal(kitBlobHash("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(kitBlobHash(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  // multi-byte UTF-8 (the trigger hashes convert_to(blob,'UTF8')): sha256 of bytes c3 a9
  assert.equal(kitBlobHash("\u00e9"), "4a99557e4033c3539de2eb65472017cad5f9557f7a0625a09f1c3f6e2ba69c4c");
});
test("create inserts for the signed-in user and fetch returns the blob", async () => {
  const f = fake(); configureKitStore(f);
  assert.equal(await createKit(kit), "created");
  assert.equal(f.rows.get("u1").kit_blob, "BLOB");
  assert.equal(f.rows.get("u1").kit_version, 1);
  assert.equal(await fetchKitBlob(), "BLOB");
  assert.equal(f.store.size, 0);
});
test("create twice returns exists and the first blob is untouched", async () => {
  const f = fake(); configureKitStore(f);
  assert.equal(await createKit(kit), "created");
  assert.equal(await createKit({ ...kit, kitBlob: "OTHER" }), "exists");
  assert.equal(f.rows.get("u1").kit_blob, "BLOB");
  assert.equal(f.store.size, 0, "exists must not queue anything");
});
test("offline create is queued; flush later creates it; phrase is never stored", async () => {
  const bad = fake({ offline: true }); configureKitStore(bad);
  assert.equal(await createKit(kit), "queued");
  const pending = bad.store.get(PENDING)!;
  assert.ok(pending && !/phrase/i.test(pending));
  assert.equal(await flushPendingKitUpload(), false);
  const good = fake(); good.store.set(PENDING, pending); configureKitStore(good);
  assert.equal(await flushPendingKitUpload(), true);
  assert.equal(good.rows.get("u1").kit_blob, "BLOB");
  assert.equal(good.store.size, 0);
  assert.equal(await takeVaultExistsFlag(), false);
});
test("queued create flushed after a vault appeared is dropped and flagged, server blob untouched", async () => {
  const bad = fake({ offline: true }); configureKitStore(bad);
  await createKit(kit);
  const pending = bad.store.get(PENDING)!;
  const good = fake(); good.rows.set("u1", { user_id: "u1", kit_blob: "EXISTING", kit_version: 1 });
  good.store.set(PENDING, pending); configureKitStore(good);
  assert.equal(await flushPendingKitUpload(), true);
  assert.equal(good.store.has(PENDING), false);
  assert.equal(good.rows.get("u1").kit_blob, "EXISTING");
  assert.equal(await takeVaultExistsFlag(), true);
  assert.equal(await takeVaultExistsFlag(), false, "flag is one-shot");
});
test("legacy queued entry (bare upload object) is still flushed as a create", async () => {
  const f = fake(); f.store.set(PENDING, JSON.stringify(kit)); configureKitStore(f);
  assert.equal(await flushPendingKitUpload(), true);
  assert.equal(f.rows.get("u1").kit_blob, "BLOB");
});
test("flush with nothing pending is a no-op true", async () => {
  configureKitStore(fake()); assert.equal(await flushPendingKitUpload(), true);
});
test("signed out: create queues, fetch is null, hasKitSession false, hasServerKit null", async () => {
  const f = fake({ user: null }); configureKitStore(f);
  assert.equal(await createKit(kit), "queued");
  assert.equal(await fetchKitBlob(), null);
  assert.equal(await hasKitSession(), false);
  assert.equal(await hasServerKit(), null);
});
test("no client configured: queues and fetch null", async () => {
  const f = fake(); configureKitStore({ client: null, storage: f.storage });
  assert.equal(await createKit(kit), "queued");
  assert.equal(await fetchKitBlob(), null);
  assert.equal(await hasServerKit(), null);
});
test("rotate ok: version + 1, new blob, proof of the old one", async () => {
  const f = fake(); configureKitStore(f);
  await createKit(kit);
  assert.equal(await rotateKitUpload({ ...kit, kitBlob: "NEW" }), "rotated");
  const row = f.rows.get("u1");
  assert.equal(row.kit_blob, "NEW"); assert.equal(row.kit_version, 2); assert.equal(row.rotated_from, kitBlobHash("BLOB"));
});
test("rotate when the server blob changed meanwhile is a conflict and writes nothing", async () => {
  const f = fake({ beforeUpdate: (rows) => { rows.set("u1", { ...rows.get("u1"), kit_blob: "CHANGED" }); } });
  configureKitStore(f);
  await createKit(kit);
  assert.equal(await rotateKitUpload({ ...kit, kitBlob: "NEW" }), "conflict");
  assert.equal(f.rows.get("u1").kit_blob, "CHANGED");
  assert.equal(f.store.size, 0, "a conflict is not queued or retried");
});
test("rotate with no server kit or offline fails without writing", async () => {
  const f = fake(); configureKitStore(f);
  assert.equal(await rotateKitUpload(kit), "failed");
  configureKitStore(fake({ offline: true }));
  assert.equal(await rotateKitUpload(kit), "failed");
});
test("hasServerKit reports presence", async () => {
  const f = fake(); configureKitStore(f);
  assert.equal(await hasServerKit(), false);
  await createKit(kit);
  assert.equal(await hasServerKit(), true);
});
test("clearKitQueue removes the pending create and the exists flag", async () => {
  const f = fake({ offline: true }); configureKitStore(f);
  await createKit(kit); f.store.set(`${KEY_PREFIX}vaultExists`, "1");
  await clearKitQueue();
  assert.equal(f.store.size, 0);
});

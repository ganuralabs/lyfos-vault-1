import { test } from "node:test";
import assert from "node:assert/strict";
import { createDeviceStore, makeFallbackUuid, DEVICE_TOKEN_KEY, APPEARANCE_KEY, KeyValueStore } from "./deviceStoreCore";

function fakeKv(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const kv: KeyValueStore = {
    getItem: async (k) => data.get(k) ?? null,
    setItem: async (k, v) => { data.set(k, v); }
  };
  return { kv, data };
}

test("ensureDeviceToken creates once and then reuses the token", async () => {
  const { kv, data } = fakeKv();
  let n = 0;
  const store = createDeviceStore(kv, () => `id-${++n}`);
  assert.equal(await store.getDeviceToken(), null);
  assert.equal(await store.ensureDeviceToken(), "id-1");
  assert.equal(await store.ensureDeviceToken(), "id-1");
  assert.equal(await store.getDeviceToken(), "id-1");
  assert.equal(data.get(DEVICE_TOKEN_KEY), "id-1");
  assert.equal(n, 1);
});

test("ensureDeviceToken keeps an existing stored token", async () => {
  const { kv } = fakeKv({ [DEVICE_TOKEN_KEY]: "old" });
  const store = createDeviceStore(kv, () => "new");
  assert.equal(await store.ensureDeviceToken(), "old");
});

test("fallback uuid is a v4 shape", () => {
  const id = makeFallbackUuid(() => 0.5);
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test("appearance defaults to system and round-trips light/dark", async () => {
  const { kv, data } = fakeKv();
  const store = createDeviceStore(kv);
  assert.equal(await store.loadAppearance(), "system");
  await store.saveAppearance("dark");
  assert.equal(data.get(APPEARANCE_KEY), JSON.stringify("dark"));
  assert.equal(await store.loadAppearance(), "dark");
  await store.saveAppearance("light");
  assert.equal(await store.loadAppearance(), "light");
  await store.saveAppearance("system");
  assert.equal(await store.loadAppearance(), "system");
});

test("appearance ignores junk and survives storage errors", async () => {
  assert.equal(await createDeviceStore(fakeKv({ [APPEARANCE_KEY]: "not json" }).kv).loadAppearance(), "system");
  assert.equal(await createDeviceStore(fakeKv({ [APPEARANCE_KEY]: '"purple"' }).kv).loadAppearance(), "system");
  const broken: KeyValueStore = { getItem: async () => { throw new Error("x"); }, setItem: async () => { throw new Error("x"); } };
  const store = createDeviceStore(broken);
  assert.equal(await store.loadAppearance(), "system");
  await store.saveAppearance("dark"); // must not throw
});

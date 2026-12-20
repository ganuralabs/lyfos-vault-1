import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { applyRenameOverlay, startBackgroundRename, onRenameSettled, _resetRenameOverlay, _pendingCount } from "./renameOverlay";

const items = () => [{ id: "a", title: "Old", area: "other" }, { id: "b", title: "Keep", area: "money" }];
beforeEach(() => _resetRenameOverlay());

test("overlay shows the new title at once while the rename is still running", async () => {
  let release!: () => void;
  const run = () => new Promise<void>((r) => { release = r; });
  const p = startBackgroundRename(run, { docId: "a", title: "  New  " }, () => assert.fail("no failure"));
  const out = applyRenameOverlay(items());
  assert.equal(out[0].title, "New"); assert.equal(out[0].area, "other"); assert.equal(out[1].title, "Keep");
  release(); await p;
  // server copy still old: overlay keeps showing the new title until the list catches up
  assert.equal(applyRenameOverlay(items())[0].title, "New");
  // once the fetched item matches, the entry is dropped
  applyRenameOverlay([{ id: "a", title: "New", area: "other" }]);
  assert.equal(_pendingCount(), 0);
});

test("area-only change overlays the area and keeps the title", async () => {
  await startBackgroundRename(async () => {}, { docId: "a", area: "medical" }, () => {});
  const o = applyRenameOverlay(items())[0];
  assert.equal(o.title, "Old"); assert.equal(o.area, "medical");
});

test("failure clears the overlay, reports the error and notifies listeners", async () => {
  let notified = 0, failed: unknown = null;
  onRenameSettled(() => { notified++; });
  await startBackgroundRename(async () => { throw new Error("net"); }, { docId: "a", title: "New" }, (e) => { failed = e; });
  assert.equal((failed as Error).message, "net");
  assert.equal(notified, 1); assert.equal(_pendingCount(), 0);
  assert.equal(applyRenameOverlay(items())[0].title, "Old");
});

test("success notifies listeners; unsubscribe stops it; a throwing listener does not break it", async () => {
  let n = 0;
  const off = onRenameSettled(() => { n++; });
  onRenameSettled(() => { throw new Error("bad listener"); });
  await startBackgroundRename(async () => {}, { docId: "a", title: "X" }, () => {});
  assert.equal(n, 1);
  off();
  await startBackgroundRename(async () => {}, { docId: "a", title: "Y" }, () => {});
  assert.equal(n, 1);
});

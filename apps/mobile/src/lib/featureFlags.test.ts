import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { keysV2Enabled } from "./featureFlags";

const orig = process.env.EXPO_PUBLIC_KEYS_V2;
afterEach(() => { if (orig === undefined) delete process.env.EXPO_PUBLIC_KEYS_V2; else process.env.EXPO_PUBLIC_KEYS_V2 = orig; });

test("keysV2Enabled is off by default", () => {
  delete process.env.EXPO_PUBLIC_KEYS_V2;
  assert.equal(keysV2Enabled(), false);
});
test("keysV2Enabled is on only for exactly '1'", () => {
  process.env.EXPO_PUBLIC_KEYS_V2 = "1";
  assert.equal(keysV2Enabled(), true);
  for (const v of ["0", "true", "", "01", " 1"]) { process.env.EXPO_PUBLIC_KEYS_V2 = v; assert.equal(keysV2Enabled(), false, v); }
});

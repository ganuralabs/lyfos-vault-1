import test from "node:test";
import assert from "node:assert/strict";
import { kitGateCopy } from "./kitGateCopy";

test("kit gate wording follows the confirmed flag", () => {
  assert.equal(kitGateCopy(true).title, "Your recovery page is saved");
  assert.equal(kitGateCopy(false).title, "Your recovery page isn't confirmed yet");
  assert.equal(kitGateCopy(null).title, "Your recovery page isn't confirmed yet");
});

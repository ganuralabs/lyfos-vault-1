import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AREAS, DOC_AREA_CHOICES, areaById, areaForType, docAreaLabel } from "./areas";
import { DOC_AREA_IDS, normalizeArea, groupByArea } from "./keys/docAreas";

const IDS = ["identity", "property", "money", "insurance", "medical", "vehicle", "emergency", "other"];
const LABELS = ["Identity", "Property", "Money & Bank", "Insurance", "Medical", "Vehicle", "Emergency", "Other"];

test("eight areas, in the owner's order, with short labels", () => {
  assert.deepEqual(AREAS.map((a) => a.id), IDS);
  assert.deepEqual(AREAS.map((a) => a.label), LABELS);
  assert.deepEqual([...DOC_AREA_IDS], IDS);
  assert.deepEqual(DOC_AREA_CHOICES.map((a) => a.id), IDS);
  assert.deepEqual(DOC_AREA_CHOICES.map((a) => a.label), LABELS);
  assert.equal(docAreaLabel("money"), "Money & Bank");
});

test("legacy and unknown area ids still open", () => {
  assert.equal(normalizeArea("access"), "other");
  assert.equal(normalizeArea("instructions"), "emergency");
  assert.equal(normalizeArea("money"), "money");
  assert.equal(normalizeArea("property"), "property");
  assert.equal(normalizeArea("nonsense"), "other");
  assert.equal(normalizeArea(undefined), "other");
  assert.equal(areaById("access")?.id, "other");
  assert.equal(areaById("instructions")?.id, "emergency");
  assert.equal(areaById("documents")?.id, "property");
  const g = groupByArea([{ area: "access" }, { area: "instructions" }, { area: "medical" }]);
  assert.equal(g.other.length, 1); assert.equal(g.emergency.length, 1); assert.equal(g.medical.length, 1);
});

test("every legacy record type still maps to an area; kinds are sensible", () => {
  for (const t of ["identity_document", "bank_account", "card", "password", "pin", "email_account", "insurance_policy", "important_document", "emergency_instruction"]) {
    assert.ok(AREAS.some((a) => a.types.includes(t)), t);
  }
  assert.equal(areaForType("mystery").id, "property");
  for (const id of ["property", "medical", "vehicle", "other"]) assert.equal(DOC_AREA_CHOICES.find((a) => a.id === id)!.kind, "important_document");
});

test("every area icon exists in IconName and has a drawing", () => {
  const src = readFileSync("src/icons.tsx", "utf8");
  for (const a of AREAS) {
    assert.ok(new RegExp(`\\| "${a.icon}"|"${a.icon}" \\|`).test(src), `IconName ${a.icon}`);
    assert.ok(src.includes(`case "${a.icon}":`), `drawing ${a.icon}`);
  }
});

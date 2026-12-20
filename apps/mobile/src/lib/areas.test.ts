import test from "node:test";
import assert from "node:assert/strict";
import { ICONS, ICON_NAMES, AREA_ICONS } from "../iconPaths";
import { AREAS, DOC_AREA_CHOICES, areaById, areaForType, docAreaLabel, itemAreaId, areaCounts, litAreaIds, recentItems, tileCaption, vaultSubtitle, shortDate } from "./areas";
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
  for (const a of AREAS) {
    assert.ok((ICON_NAMES as readonly string[]).includes(a.icon), `IconName ${a.icon}`);
    assert.ok(ICONS[a.icon].length > 0, `drawing ${a.icon}`);
  }
});

test("areas wear the Lucide-style area icons, including Other", () => {
  for (const a of AREAS) assert.equal(a.icon, AREA_ICONS[a.id as keyof typeof AREA_ICONS], a.id);
  assert.equal(AREAS.find((a) => a.id === "other")!.icon, "folder");
});

test("item area: v2 area wins, legacy records fall back to their type, unknown reads as other", () => {
  assert.equal(itemAreaId({ area: "medical", type: "important_document" }), "medical");
  assert.equal(itemAreaId({ area: "access" }), "other");
  assert.equal(itemAreaId({ area: "bogus" }), "other");
  assert.equal(itemAreaId({ type: "insurance_policy" }), "insurance");
  assert.equal(itemAreaId({ type: "mystery" }), "property");
  assert.equal(itemAreaId({}), "property");
});

test("tile counts cover all eight areas and drive the lit ring", () => {
  const empty = areaCounts([]);
  assert.deepEqual(Object.keys(empty), IDS);
  assert.ok(Object.values(empty).every((n) => n === 0));
  assert.deepEqual(litAreaIds(empty), []);
  const c = areaCounts([{ area: "identity" }, { area: "identity" }, { area: "vehicle" }, { area: "nonsense" }, { type: "bank_account" }]);
  assert.equal(c.identity, 2); assert.equal(c.vehicle, 1); assert.equal(c.other, 1); assert.equal(c.money, 1); assert.equal(c.medical, 0);
  assert.deepEqual(litAreaIds(c), ["identity", "money", "vehicle", "other"]);
  assert.deepEqual(litAreaIds({ other: 3, identity: 1 }), ["identity", "other"]);
});

test("recent: newest first, limited, undated last, input untouched", () => {
  const items = [
    { id: "a", updatedAt: "2026-01-01T10:00:00Z" }, { id: "b", updatedAt: "2026-03-01T10:00:00Z" },
    { id: "c" }, { id: "d", updatedAt: "2026-02-01T10:00:00Z" }, { id: "e", updatedAt: "not a date" }
  ];
  assert.deepEqual(recentItems(items).map((i) => i.id), ["b", "d", "a"]);
  assert.deepEqual(recentItems(items, 5).map((i) => i.id).slice(0, 3), ["b", "d", "a"]);
  assert.deepEqual(recentItems([], 3), []);
  assert.equal(items[0].id, "a");
});

test("home copy: tile caption, vault subtitle, short date", () => {
  assert.equal(tileCaption(0), "Add the first");
  assert.equal(tileCaption(1), "1 document");
  assert.equal(tileCaption(12), "12 documents");
  assert.equal(vaultSubtitle(0, 0), "Nothing sealed yet");
  assert.equal(vaultSubtitle(1, 1), "1 document sealed in 1 of 8 areas");
  assert.equal(vaultSubtitle(7, 5), "7 documents sealed in 5 of 8 areas");
  assert.equal(shortDate("2026-12-14T12:00:00"), "14 Dec 2026");
  assert.equal(shortDate(""), "");
  assert.equal(shortDate("garbage"), "");
});

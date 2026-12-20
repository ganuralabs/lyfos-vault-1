import test from "node:test";
import assert from "node:assert/strict";
import { ICONS, ICON_NAMES, AREA_ICONS, ICON_STROKE, ICON_BOX } from "../iconPaths";
import { AREAS } from "./areas";

test("icon set: 24 box, 1.75 stroke", () => {
  assert.equal(ICON_BOX, 24);
  assert.equal(ICON_STROKE, 1.75);
});

test("every IconName has geometry, and nothing outside the names", () => {
  assert.equal(new Set(ICON_NAMES).size, ICON_NAMES.length, "duplicate icon names");
  assert.deepEqual(Object.keys(ICONS).sort(), [...ICON_NAMES].sort());
  for (const n of ICON_NAMES) {
    const shapes = ICONS[n];
    assert.ok(shapes.length > 0, `${n} has no shapes`);
    for (const s of shapes) {
      if (s.k === "p") assert.match(s.d, /^[Mm][\d\s.,a-zA-Z-]+$/, `${n}: path looks wrong`);
      if (s.k === "c") assert.ok(s.r > 0 && s.cx >= 0 && s.cx <= 24 && s.cy >= 0 && s.cy <= 24, `${n}: circle out of the 24 box`);
      if (s.k === "r") assert.ok(s.x >= 0 && s.y >= 0 && s.x + s.w <= 24 && s.y + s.h <= 24, `${n}: rect out of the 24 box`);
    }
  }
});

test("area map covers all eight area ids with real icons", () => {
  const ids = AREAS.map((a) => a.id);
  assert.equal(ids.length, 8);
  assert.deepEqual(Object.keys(AREA_ICONS).sort(), [...ids].sort());
  for (const id of ids) {
    const name = (AREA_ICONS as Record<string, string>)[id];
    assert.ok(name && (ICON_NAMES as readonly string[]).includes(name), `${id} -> ${name}`);
    assert.ok(ICONS[name as keyof typeof ICONS].length > 0);
  }
});

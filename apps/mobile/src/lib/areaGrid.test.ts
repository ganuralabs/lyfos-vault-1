import { test } from "node:test";
import assert from "node:assert/strict";
import { palettes } from "../theme";
import { areaRowLook } from "./areaGrid";

function rgb(c: string): [number, number, number, number] {
  const h = /^#([0-9a-f]{6})$/i.exec(c);
  if (h) { const n = parseInt(h[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1]; }
  const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\s*\)$/.exec(c)!;
  return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
}
function lum([r, g, b]: number[]) {
  const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function over(fg: string, bg: string) {
  const [fr, fg2, fb, a] = rgb(fg); const [br, bg2, bb] = rgb(bg);
  return [fr * a + br * (1 - a), fg2 * a + bg2 * (1 - a), fb * a + bb * (1 - a)];
}
function ratio(a: number[], b: number[]) { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); }

for (const scheme of ["light", "dark"] as const) {
  const p = palettes[scheme];
  for (const selected of [false, true]) {
    test(`${scheme} area row ${selected ? "selected" : "unselected"}: outline >= 3:1 on the row fill and on the ground`, () => {
      const look = areaRowLook(p, selected);
      const fill = over(look.fill, p.bg);
      assert.ok(ratio(rgb(look.border).slice(0, 3), fill) >= 3, "border vs fill");
      assert.ok(ratio(rgb(look.border).slice(0, 3), rgb(p.bg).slice(0, 3)) >= 3, "border vs ground");
    });
    test(`${scheme} area row ${selected ? "selected" : "unselected"}: label >= 4.5:1`, () => {
      const look = areaRowLook(p, selected);
      const fill = over(look.fill, p.surface);
      assert.ok(ratio(rgb(look.text).slice(0, 3), fill) >= 4.5);
    });
  }
}

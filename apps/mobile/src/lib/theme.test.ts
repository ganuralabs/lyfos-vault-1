// WCAG 2.x contrast for every text/ground pair in both themes.
// Body text >= 4.5:1. Large text, icons and other non-text >= 3:1.
// The design spec's hand-computed table is advisory; this test is the truth.
// Covers the new palette plus the temporary legacy aliases that unmigrated screens still read.

import test from "node:test";
import assert from "node:assert/strict";
import { palettes, radii, space, layout, type, type Palette, type Scheme } from "../theme";

type RGBA = { r: number; g: number; b: number; a: number };

function parse(c: string): RGBA {
  const hex = /^#([0-9a-f]{6})$/i.exec(c);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
  }
  const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\s*\)$/.exec(c);
  if (!m) throw new Error(`Unparseable colour: ${c}`);
  return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
}

/** Composite `fg` over an opaque `bg`; returns an opaque colour. */
function over(fg: string, bg: string): RGBA {
  const f = parse(fg), b = parse(bg);
  return {
    r: Math.round(f.r * f.a + b.r * (1 - f.a)),
    g: Math.round(f.g * f.a + b.g * (1 - f.a)),
    b: Math.round(f.b * f.a + b.b * (1 - f.a)),
    a: 1
  };
}
const css = (c: RGBA) => `rgb(${c.r},${c.g},${c.b})`;

function lum(c: RGBA) {
  const ch = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
}
function ratio(fg: string, ground: string) {
  const g = parse(ground);
  const gOpaque = g.a < 1 ? over(ground, "#FFFFFF") : g;
  const f = over(fg, css(gOpaque));
  const [hi, lo] = [lum(f), lum(gOpaque)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

type Pair = { name: string; fg: string; ground: string; min: number };

function pairsFor(scheme: Scheme, p: Palette): Pair[] {
  const out: Pair[] = [];
  const add = (name: string, fg: string, ground: string, min: number) => out.push({ name, fg, ground, min });
  const tint = (soft: string, base: string) => css(over(soft, base));
  const grounds = [["bg", p.bg], ["surface", p.surface], ["raised", p.raised]] as const;

  // Text roles on every ground a screen can put them on
  for (const [gName, g] of grounds) {
    add(`text on ${gName}`, p.text, g, 7);
    add(`text2 on ${gName}`, p.text2, g, 4.5);
    add(`text3 on ${gName}`, p.text3, g, 4.5);
    add(`accent on ${gName} (links, selected)`, p.accent, g, 4.5);
    add(`danger on ${gName}`, p.danger, g, 4.5);
    add(`amberInk on ${gName}`, p.amberInk, g, 4.5);
    add(`amber on ${gName} (dot, shape)`, p.amber, g, 3);
  }

  // Non-text: chevrons, handles, unlit icons
  add("faint on bg (non-text)", p.faint, p.bg, 3);
  add("faint on surface (non-text)", p.faint, p.surface, 3);

  // Selected row: accent text on accentSoft laid over the page and over a card
  for (const [gName, g] of [["bg", p.bg], ["surface", p.surface]] as const) {
    add(`accent on accentSoft over ${gName}`, p.accent, tint(p.accentSoft, g), 4.5);
    add(`text on accentSoft over ${gName}`, p.text, tint(p.accentSoft, g), 7);
    add(`amberInk on amberSoft over ${gName}`, p.amberInk, tint(p.amberSoft, g), 4.5);
  }

  // Buttons: ink primary, accent "Seal it", disabled (raised fill, text3 label), raised secondary
  add("onInk on ink (primary button)", p.onInk, p.ink, 7);
  add("onAccent on accent (Seal it button)", p.onAccent, p.accent, 4.5);
  add("text3 on raised (disabled button)", p.text3, p.raised, 4.5);
  add("text on raised (secondary button)", p.text, p.raised, 7);
  add("ink on bg (button shape)", p.ink, p.bg, 3);
  add("accent on bg (focus ring, ring arcs)", p.accent, p.bg, 3);
  add("accent on surface (focus ring, ring arcs)", p.accent, p.surface, 3);

  // Chrome: tab bar labels over the blur fill (composited on bg, worst case)
  const chrome = css(over(p.chrome, p.bg));
  add("text2 on chrome (tab icon)", p.text2, chrome, 4.5);
  add("text3 on chrome (tab label)", p.text3, chrome, 4.5);

  // LEGACY ALIASES: unmigrated screens must stay readable until they move over.
  for (const [gName, g] of grounds) {
    add(`legacy green on ${gName}`, p.green, g, 4.5);
    add(`legacy redInk on ${gName}`, p.redInk, g, 4.5);
    add(`legacy placeholder on ${gName}`, p.placeholder, g, 4.5);
  }
  add("legacy greenInk on greenSoft over surface", p.greenInk, tint(p.greenSoft, p.surface), 4.5);
  add("legacy redInk on redSoft over surface", p.redInk, tint(p.redSoft, p.surface), 4.5);
  add("legacy onInk on inkBtn", p.onInk, p.inkBtn, 7);
  add("legacy text3 on inkOff (disabled button)", p.text3, p.inkOff, 4.5);
  add("legacy onSlip on slip", p.onSlip, p.slip, 7);
  add("legacy onSlip2 on slip", p.onSlip2, p.slip, 4.5);
  // Night block now aliases the dark palette, identical in both schemes
  for (const [gName, g] of [["night", p.night], ["night2", p.night2]] as const) {
    add(`legacy nightText on ${gName}`, p.nightText, g, 7);
    add(`legacy nightText2 on ${gName}`, p.nightText2, g, 4.5);
    add(`legacy nightText3 on ${gName}`, p.nightText3, g, 4.5);
    add(`legacy nightRed on ${gName}`, p.nightRed, g, 4.5);
    add(`legacy green(night) on ${gName}`, palettes.dark.accent, g, 4.5);
  }
  add("legacy nightFaint on night (non-text)", p.nightFaint, p.night, 3);
  add("legacy nightText3 on nightField (disabled)", p.nightText3, p.nightField, 4.5);
  add("legacy night on nightText (light button)", p.night, p.nightText, 7);

  void scheme;
  return out;
}

for (const scheme of ["light", "dark"] as const) {
  test(`contrast: ${scheme} theme`, () => {
    const pairs = pairsFor(scheme, palettes[scheme]);
    const failures: string[] = [];
    const lines: string[] = [];
    for (const p of pairs) {
      const r = ratio(p.fg, p.ground);
      const ok = r + 1e-9 >= p.min;
      lines.push(`${ok ? "ok  " : "FAIL"} ${scheme.padEnd(5)} ${p.name.padEnd(46)} ${r.toFixed(2)}:1 (need ${p.min})`);
      if (!ok) failures.push(`${scheme}: ${p.name} is ${r.toFixed(2)}:1, needs ${p.min}`);
    }
    console.log(lines.join("\n"));
    assert.deepEqual(failures, []);
  });
}

test("both palettes define identical token names", () => {
  assert.deepEqual(Object.keys(palettes.dark).sort(), Object.keys(palettes.light).sort());
});

// The "Not verified" pill: amberInk text on amberSoft laid over the page and over a card, both themes, >= 4.5:1.
for (const scheme of ["light", "dark"] as Scheme[]) {
  for (const ground of ["bg", "surface"] as const) {
    test(`amber pill text on its soft fill over ${ground} (${scheme}) >= 4.5:1`, () => {
      const p = palettes[scheme];
      const fill = css(over(p.amberSoft, p[ground]));
      const r = ratio(p.amberInk, fill);
      assert.ok(r >= 4.5, `${r.toFixed(2)}:1`);
    });
  }
}

test("danger tokens are the agreed values", () => {
  assert.equal(palettes.light.danger, "#B3261E");
  assert.equal(palettes.dark.danger, "#FF6961");
});

test("radii and type roles match the spec", () => {
  assert.deepEqual({ control: radii.control, card: radii.card, sheet: radii.sheet, pill: radii.pill }, { control: 12, card: 20, sheet: 28, pill: 9999 });
  assert.deepEqual([type.title.fontSize, type.title.lineHeight, type.title.fontWeight], [34, 40, "600"]);
  assert.deepEqual([type.heading.fontSize, type.heading.lineHeight, type.heading.fontWeight], [22, 28, "600"]);
  assert.deepEqual([type.body.fontSize, type.body.lineHeight, type.body.fontWeight], [17, 24, "400"]);
  assert.deepEqual([type.caption.fontSize, type.caption.lineHeight, type.caption.fontWeight], [13, 18, "400"]);
});

test("every spacing value sits on the 4 pt grid", () => {
  for (const v of Object.values(space)) assert.equal(v % 4, 0);
  for (const v of Object.values(layout)) assert.equal(v % 4, 0, `layout value ${v}`);
});

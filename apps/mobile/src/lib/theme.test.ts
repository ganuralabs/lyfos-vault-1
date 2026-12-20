// WCAG 2.x contrast for every text/ground pair in both themes.
// Body text >= 4.5:1. Large text, icons and other non-text >= 3:1.
// The design spec's hand-computed table is advisory; this test is the truth.

import test from "node:test";
import assert from "node:assert/strict";
import { palettes, type Palette, type Scheme } from "../theme";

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

  // Body text on every paper ground
  for (const [gName, g] of [["bg", p.bg], ["bgDeep", p.bgDeep], ["surface", p.surface], ["surfaceHi", p.surfaceHi]] as const) {
    add(`text on ${gName}`, p.text, g, 7);
    add(`text2 on ${gName}`, p.text2, g, 4.5);
    add(`text3 on ${gName}`, p.text3, g, 4.5);
  }
  add("placeholder on surface", p.placeholder, p.surface, 4.5);
  add("placeholder on bg", p.placeholder, p.bg, 4.5);

  // Non-text: chevrons, handles, unlit icons
  add("textFaint on bg (non-text)", p.textFaint, p.bg, 3);
  add("textFaint on surface (non-text)", p.textFaint, p.surface, 3);

  // Meaning colours as text (ink variants) on grounds and their own soft tints
  for (const [k, ink, soft, base] of [
    ["green", p.greenInk, p.greenSoft, p.green],
    ["amber", p.amberInk, p.amberSoft, p.amber],
    ["red",   p.redInk,   p.redSoft,   p.red]
  ] as const) {
    void base;
    add(`${k}Ink on bg`, ink, p.bg, 4.5);
    add(`${k}Ink on surface`, ink, p.surface, 4.5);
    add(`${k}Ink on ${k}Soft over bg`, ink, tint(soft, p.bg), 4.5);
    add(`${k}Ink on ${k}Soft over surface`, ink, tint(soft, p.surface), 4.5);
  }
  // Settings danger rows (title text) on every ground a row can sit on
  for (const [gName, g] of [["bg", p.bg], ["surface", p.surface], ["surfaceAlt", p.surfaceAlt], ["surfaceHi", p.surfaceHi]] as const) add(`danger on ${gName}`, p.danger, g, 4.5);
  // Base state colours: green and red also carry text-like glyphs (links, icons); amber is shape/dot only.
  add("green on bg", p.green, p.bg, 4.5);
  add("green on surface", p.green, p.surface, 4.5);
  add("red on bg", p.red, p.bg, 4.5);
  add("red on surface", p.red, p.surface, 4.5);
  add("amber on bg (shape)", p.amber, p.bg, 3);
  add("amber on surface (shape)", p.amber, p.surface, 3);
  add("greenBright on bg (shape)", p.greenBright, p.bg, 3);

  // Tinted card washes
  add("amberInk on washAmber", p.amberInk, p.washAmber, 4.5);
  add("redInk on washRed", p.redInk, p.washRed, 4.5);
  add("greenInk on washGreen", p.greenInk, p.washGreen, 4.5);
  add("text on washAmber", p.text, p.washAmber, 7);
  add("text2 on washRed", p.text2, p.washRed, 4.5);

  // Buttons and the Next-step slip
  add("onInk on inkBtn", p.onInk, p.inkBtn, 7);
  add("text3 on inkOff (disabled button)", p.text3, p.inkOff, 4.5);
  add("onSlip on slip", p.onSlip, p.slip, 7);
  add("onSlip2 on slip", p.onSlip2, p.slip, 4.5);

  // Chrome: tab bar labels over the blur fill (composited on bg, worst case)
  const chrome = css(over(p.chrome, p.bg));
  add("text2 on chrome (tab icon)", p.text2, chrome, 4.5);
  add("text3 on chrome (tab label)", p.text3, chrome, 4.5);

  // Night palette (fixed, both schemes)
  for (const [gName, g] of [["night", p.night], ["night2", p.night2]] as const) {
    add(`nightText on ${gName}`, p.nightText, g, 7);
    add(`nightText2 on ${gName}`, p.nightText2, g, 4.5);
    add(`nightText3 on ${gName}`, p.nightText3, g, 4.5);
    add(`nightRed on ${gName}`, p.nightRed, g, 4.5);
    add(`greenBright(night) on ${gName} (shape)`, palettes.light.greenBright, g, 3);
  }
  add("nightFaint on night (non-text)", p.nightFaint, p.night, 3);
  add("night button: nightText3 on nightField (disabled)", p.nightText3, css(over(p.nightField, p.night)), 4.5);
  add("night button: night on nightText (light button)", p.night, p.nightText, 7);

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

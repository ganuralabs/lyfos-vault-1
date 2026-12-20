// Lyfos design tokens. Paper and wax: a near-neutral, slightly warm ramp
// (hue ~40, saturation under 6%), system black in dark, one patina green
// (`accent`) that only ever means "protected", and ink for primary actions.
// SF system font, four type roles, three radii plus pill, a 4 pt grid.
//
// This file is pure data (no React Native imports) so the contrast test can
// run it under plain node. Screens read colours with `useTheme()` /
// `useColors()` from ThemeContext; the static `colors` export below is the
// light palette, kept only so screens not yet migrated still compile.
//
// Everything marked LEGACY ALIASES exists only so unmigrated screens keep
// compiling. Each old name points at a new value. Remove them as screens move.

export type Scheme = "light" | "dark";

// ── Palette ───────────────────────────────────────────────────────────
const lightCore = {
  // Ground
  bg:         "#F4F3F0",
  surface:    "#FCFBF9",                    // cards, tiles, sheets
  raised:     "#ECEAE6",                    // inset, pressed, input, disabled fill
  hairline:   "rgba(26,25,23,0.10)",

  // Ink
  text:       "#1A1917",
  text2:      "#55524B",
  text3:      "#6A665E",                    // meta only; lowest colour allowed for readable text
  faint:      "#8C887F",                    // NON-TEXT only: chevrons, handles, unlit icons
  track:      "rgba(26,25,23,0.14)",        // unlit ring arc (decorative)

  // Accent: protected, selected, links, the ring, one "Seal it" button
  accent:     "#0B6B58",
  onAccent:   "#FFFFFF",
  accentSoft: "rgba(11,107,88,0.10)",

  // Primary button is ink
  ink:        "#1A1917",
  onInk:      "#F4F3F0",

  // Status
  danger:     "#B3261E",
  amber:      "#B47A1E",                    // needs attention (shape / dot)
  amberInk:   "#6E4710",                    // amber as text
  amberSoft:  "rgba(180,122,30,0.10)",

  // Chrome (tab bar, top scrim) over BlurView
  chrome:     "rgba(252,251,249,0.78)",
  scrimTop:   "rgba(244,243,240,0.94)",
  scrimClear: "rgba(244,243,240,0)"
};

const darkCore: typeof lightCore = {
  bg:         "#000000",
  surface:    "#151413",
  raised:     "#201F1D",
  hairline:   "rgba(244,241,234,0.10)",

  text:       "#F4F1EA",
  text2:      "#A9A59C",
  text3:      "#8F8B83",
  faint:      "#6F6B64",
  track:      "rgba(244,241,234,0.16)",

  accent:     "#4FD1B5",
  onAccent:   "#00241D",
  accentSoft: "rgba(79,209,181,0.14)",

  ink:        "#F4F1EA",
  onInk:      "#0B0B0A",

  danger:     "#FF6961",
  amber:      "#D69A3E",
  amberInk:   "#E8B560",
  amberSoft:  "rgba(214,154,62,0.14)",

  chrome:     "rgba(21,20,19,0.78)",
  scrimTop:   "rgba(0,0,0,0.94)",
  scrimClear: "rgba(0,0,0,0)"
};

type Core = typeof lightCore;

// ── LEGACY ALIASES (temporary) ────────────────────────────────────────
// old token name -> value derived from the new palette. Delete a line when
// the last screen using it is migrated.
function legacyAliases(p: Core, isDark: boolean) {
  const d = darkCore;
  return {
    // grounds
    bgDeep:      p.raised,
    surfaceAlt:  p.surface,
    surfaceHi:   p.surface,
    // ink
    textFaint:   p.faint,
    text4:       p.faint,
    placeholder: p.text3,
    divider:     p.hairline,
    divider2:    p.hairline,
    // green family -> accent
    green:       p.accent,
    greenBright: p.accent,
    greenSoft:   p.accentSoft,
    greenInk:    p.accent,
    // red family -> danger
    red:         p.danger,
    redSoft:     isDark ? "rgba(255,105,97,0.14)" : "rgba(179,38,30,0.09)",
    redInk:      p.danger,
    neutralSoft: p.raised,
    // tinted card washes and borders -> plain surface / hairline
    washAmber:   p.surface,
    washRed:     p.surface,
    washGreen:   p.surface,
    borderAmber: p.hairline,
    borderRed:   p.hairline,
    borderGreen: p.hairline,
    // old primary button + Next-step slip -> ink
    inkBtn:      p.ink,
    inkBtnHover: p.ink,
    inkOff:      p.raised,
    slip:        p.ink,
    onSlip:      p.onInk,
    onSlip2:     isDark ? "rgba(11,11,10,0.70)" : "rgba(244,243,240,0.70)",
    // night block (identical in both schemes) -> the dark palette
    night:       d.bg,
    night2:      d.surface,
    nightText:   d.text,
    nightText2:  d.text2,
    nightText3:  d.text3,
    nightFaint:  d.faint,
    nightLine:   d.hairline,
    nightField:  d.raised,
    nightRed:    d.danger
  };
}

export type Palette = Core & ReturnType<typeof legacyAliases>;

const build = (p: Core, isDark: boolean): Palette => ({ ...p, ...legacyAliases(p, isDark) });

export const palettes: Record<Scheme, Palette> = { light: build(lightCore, false), dark: build(darkCore, true) };

/** Static light palette. Prefer `useColors()`; this only keeps unmigrated screens compiling. */
export const colors: Palette = palettes.light;

// ── Type ──────────────────────────────────────────────────────────────
export const fonts = {
  serif: "System",
  serifLight: "System",
  serifMedium: "System",
  serifItalic: "System"
};

/** Figures (counts, dates, word numbers, codes) line up. Spread into a style. */
export const tabular = { fontVariant: ["tabular-nums" as const] };

// Four roles, SF system font. Two weights in practice (400, 500); 600 only for title and heading.
export const type = {
  title:         { fontSize: 34, lineHeight: 40, letterSpacing: -0.4, fontWeight: "600" as const },
  heading:       { fontSize: 22, lineHeight: 28, letterSpacing: 0,    fontWeight: "600" as const },
  body:          { fontSize: 17, lineHeight: 24, letterSpacing: 0,    fontWeight: "400" as const },
  bodyMedium:    { fontSize: 17, lineHeight: 24, letterSpacing: 0,    fontWeight: "500" as const },   // row titles, buttons
  caption:       { fontSize: 13, lineHeight: 18, letterSpacing: 0,    fontWeight: "400" as const },
  captionMedium: { fontSize: 13, lineHeight: 18, letterSpacing: 0,    fontWeight: "500" as const },   // section labels

  // LEGACY ALIASES -> the four roles
  numeral:    { fontSize: 34, lineHeight: 40, letterSpacing: -0.4, fontWeight: "600" as const },
  largeTitle: { fontSize: 34, lineHeight: 40, letterSpacing: -0.4, fontWeight: "600" as const },
  title1:     { fontSize: 34, lineHeight: 40, letterSpacing: -0.4, fontWeight: "600" as const },
  title2:     { fontSize: 22, lineHeight: 28, letterSpacing: 0,    fontWeight: "600" as const },
  title3:     { fontSize: 17, lineHeight: 24, letterSpacing: 0,    fontWeight: "500" as const },
  italic:     { fontSize: 17, lineHeight: 24, letterSpacing: 0,    fontWeight: "400" as const },
  folio:      { fontSize: 17, lineHeight: 24, letterSpacing: 0,    fontWeight: "500" as const },
  numeralM:   { fontSize: 34, lineHeight: 40, letterSpacing: -0.4, fontWeight: "600" as const, fontVariant: ["tabular-nums" as const] },
  areaTitle:  { fontSize: 22, lineHeight: 28, letterSpacing: 0,    fontWeight: "600" as const },
  label:      { fontSize: 13, lineHeight: 18, letterSpacing: 0,    fontWeight: "500" as const },
  tabLabel:   { fontSize: 13, lineHeight: 18, letterSpacing: 0,    fontWeight: "500" as const }
};

// LEGACY ALIASES (all point at the four roles; no uppercase, no negative tracking under 34).
export const typography = {
  hero:    type.title,
  display: type.title,
  title1:  type.title,
  title2:  type.heading,
  title3:  type.bodyMedium,
  body:    type.body,
  callout: type.body,
  footnote:{ ...type.caption, color: colors.text2 },
  caption: { ...type.caption, color: colors.text3 }
};

/** Dynamic Type caps (`maxFontSizeMultiplier`): title 1.15, everything else 1.3. */
export const fontCaps = {
  display: 1.15,  // title
  heading: 1.3,
  body:    1.3,
  caption: 1.3
};

// ── Shape and space ───────────────────────────────────────────────────
export const radii = {
  control: 12,    // inputs, selectable rows, segmented bars, buttons
  card:    20,    // cards, tiles, grouped lists, document image
  sheet:   28,    // sheets (top corners), recovery paper sheet, document well
  pill:    9999,  // chips, status chips, floating add pill

  // LEGACY ALIASES
  sm: 12,
  md: 12,
  lg: 20,
  xl: 28
};

/** 4-pt scale: space[1]=4 ... space[8]=64, plus s20 and s40 so the whole grid (4 8 12 16 20 24 32 40 48 64) is reachable. */
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, s20: 20, 5: 24, 6: 32, s40: 40, 7: 48, 8: 64 } as const;
export const spacing = (n: number) => 4 * n;

export const layout = {
  gutter: 24,
  gutterSmall: 20,      // widths of 320 or less
  sectionGap: 32,       // between groups
  groupGap: 12,         // between sibling cards / tiles
  labelGap: 8,          // section label to its list
  rowList: 56,          // settings, people
  rowFolio: 64,         // area documents with thumbnail
  rowCompact: 44,
  rowSettings: 56,
  minTap: 44,
  button: 52,           // primary / secondary
  buttonMax: 56,
  textButton: 44,
  field: 56,
  header: 44,
  bottomInset: 16,      // action zone above the safe-area bottom
  fabScrollPad: 96      // scroll content ends this far above the bottom when a floating button exists
};
export const gutterFor = (width: number) => (width <= 320 ? layout.gutterSmall : layout.gutter);

// ── Motion ────────────────────────────────────────────────────────────
/** Easings are bezier control points; build them with `Easing.bezier(...)` (see ThemeContext `easings`). One curve everywhere: easeOut. */
export const motion = {
  duration: {
    press: 120,      // scale 0.98
    state: 180,      // colour, border, selected, crossfade (150 to 200)
    content: 300,    // screen content fade and rise
    sheet: 320,
    stagger: 40,     // tile stagger step
    ceremony: 1000,  // ring sealing

    // LEGACY ALIASES
    fast: 150,
    base: 200,
    slow: 300
  },
  /** Distance content rises while fading in. */
  rise: 8,
  /** Press scale. */
  pressScale: 0.98,
  bezier: {
    easeOut:   [0.22, 1, 0.36, 1] as const,
    easeIn:    [0.64, 0, 0.78, 0] as const,
    easeInOut: [0.65, 0, 0.35, 1] as const
  },
  // Springs only for list reorders (`layout`). `settle` and `pop` are LEGACY ALIASES, tuned to no overshoot.
  spring: {
    layout: { damping: 22, stiffness: 220 },
    settle: { damping: 26, stiffness: 160 },
    pop:    { damping: 26, stiffness: 220, mass: 1 },
    pressDown: { damping: 26, stiffness: 420 },
    pressUp:   { damping: 26, stiffness: 300 }
  }
};

// ── Elevation ─────────────────────────────────────────────────────────
// Light cards: none (hairline instead). Floating things (add pill, sheets): one soft shadow. Dark: none, surface step plus hairline.
type ShadowStyle = { shadowColor?: string; shadowOpacity?: number; shadowRadius?: number; shadowOffset?: { width: number; height: number }; elevation?: number };
export type Shadows = { card: ShadowStyle; float: ShadowStyle };

const shadowLight: Shadows = {
  card: {},
  float: {
    shadowColor: "#1A1917",
    shadowOpacity: 0.08,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6
  }
};

/** Static light shadows (legacy). */
export const shadow = shadowLight;
export const shadows: Record<Scheme, Shadows> = { light: shadowLight, dark: { card: {}, float: {} } };

// ── Status ────────────────────────────────────────────────────────────
// Always a dot plus a word. No fill pills, no tinted cards.
export function stateToneFor(p: Palette) {
  return {
    protected: { fg: p.accent, ink: p.accent,   soft: p.accentSoft, label: "Protected" },
    review:    { fg: p.amber,  ink: p.amberInk, soft: p.amberSoft,  label: "Review" },
    exposed:   { fg: p.danger, ink: p.danger,   soft: p.redSoft,    label: "Missing" }
  } as const;
}
/** Light-palette tone table (legacy). Use `useTheme().tone` in new code. */
export const stateTone = stateToneFor(colors);
export type AreaState = keyof typeof stateTone;

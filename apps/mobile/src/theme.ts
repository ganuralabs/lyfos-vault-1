// Lyfos — "Heirloom" design tokens (light) and "Nocturne" (dark).
//
// Calm, archival, modern. Warm paper ground, deep ink, one green that
// only ever means "protected". Serif display for the moments that
// matter (numbers, headlines); SF for everything you read and tap.
//
// This file is pure data (no React Native imports) so the contrast test can
// run it under plain node. Screens read colours with `useTheme()` /
// `useColors()` from ThemeContext; the static `colors` export below is the
// light palette, kept only so screens not yet migrated still compile.

export type Scheme = "light" | "dark";

// Night = the lock-screen palette. Identical in both schemes (entry screens,
// handoff). `nightText3` keeps its current 0.52 alpha (more legible than the
// spec's 0.50); `nightFaint` is a dimmer value for non-text only.
const night = {
  night:      "#0F0E0B",
  night2:     "#1A1813",
  nightText:  "#F3F0E8",
  nightText2: "rgba(243,240,232,0.56)",
  nightText3: "rgba(243,240,232,0.52)",
  nightFaint: "rgba(243,240,232,0.40)",
  nightLine:  "rgba(243,240,232,0.12)",
  nightField: "rgba(243,240,232,0.06)",
  nightRed:   "#E0857C"
};

const light = {
  // Ground
  bg:         "#F5F3EE",   // warm paper
  bgDeep:     "#ECE9E1",   // pressed / inset paper
  surface:    "#FFFFFF",
  surfaceAlt: "#FBFAF7",
  surfaceHi:  "#FFFFFF",   // raised slip, sheets

  // Ink
  text:       "#17150F",
  text2:      "#5F5B52",
  text3:      "#6A655A",   // lowest colour allowed for readable text
  textFaint:  "#8A8478",   // NON-TEXT only: chevrons, handles, unlit icons
  placeholder:"#6A655A",
  divider:    "rgba(23,21,15,0.08)",
  divider2:   "rgba(23,21,15,0.05)",
  hairline:   "rgba(23,21,15,0.10)",
  track:      "#ECE9E1",   // unlit arc, empty orbit (decorative)

  // Meaning
  green:      "#1E7A4E",   // protected — the only accent
  greenBright:"#2E9A64",
  greenSoft:  "rgba(30,122,78,0.09)",
  greenInk:   "#165C3B",
  amber:      "#B47A1E",   // review (shape / dot only in light)
  amberSoft:  "rgba(180,122,30,0.10)",
  amberInk:   "#7E5413",
  red:        "#B2433A",   // missing / destructive
  redSoft:    "rgba(178,67,58,0.09)",
  redInk:     "#8F2F27",
  neutralSoft:"rgba(23,21,15,0.06)",

  // Tinted card washes (Card tone="amber" | "danger" | "success")
  washAmber:  "#FBF5EA",
  washRed:    "#FAEFED",
  washGreen:  "#EEF5F0",
  borderAmber:"rgba(180,122,30,0.25)",
  borderRed:  "rgba(178,67,58,0.22)",
  borderGreen:"rgba(30,122,78,0.22)",

  // Primary button + the Next-step slip
  inkBtn:     "#17150F",
  inkBtnHover:"#000000",
  inkOff:     "#ECE9E1",   // disabled ink button fill (text = text3)
  onInk:      "#FFFFFF",
  slip:       "#0F0E0B",
  onSlip:     "#F3F0E8",
  onSlip2:    "rgba(243,240,232,0.56)",

  // Chrome (tab bar, top scrim) over BlurView
  chrome:     "rgba(251,250,247,0.72)",
  scrimTop:   "rgba(245,243,238,0.94)",
  scrimClear: "rgba(245,243,238,0)",

  ...night
};

const dark: typeof light = {
  bg:         "#0F0E0B",
  bgDeep:     "#080806",
  surface:    "#1A1813",
  surfaceAlt: "#14130F",
  surfaceHi:  "#24211A",

  text:       "#F3F0E8",
  text2:      "#A9A69E",
  text3:      "#928D82",
  textFaint:  "#6F6A5F",
  placeholder:"#928D82",
  divider:    "rgba(243,240,232,0.08)",
  divider2:   "rgba(243,240,232,0.05)",
  hairline:   "rgba(243,240,232,0.12)",
  track:      "#26231C",

  green:      "#3DAE76",
  greenBright:"#4CC48A",
  greenSoft:  "rgba(61,174,118,0.14)",
  greenInk:   "#7FD3A5",
  amber:      "#D69A3E",
  amberSoft:  "rgba(214,154,62,0.14)",
  amberInk:   "#E8B560",
  red:        "#E0857C",
  redSoft:    "rgba(224,133,124,0.14)",
  redInk:     "#F0A39B",
  neutralSoft:"rgba(243,240,232,0.08)",

  washAmber:  "#241D10",
  washRed:    "#271613",
  washGreen:  "#12201A",
  borderAmber:"rgba(214,154,62,0.30)",
  borderRed:  "rgba(224,133,124,0.30)",
  borderGreen:"rgba(61,174,118,0.30)",

  inkBtn:     "#F3F0E8",
  inkBtnHover:"#FFFFFF",
  inkOff:     "#24211A",
  onInk:      "#0F0E0B",
  slip:       "#F3F0E8",   // dark theme's one bright object
  onSlip:     "#17150F",
  onSlip2:    "#5F5B52",

  chrome:     "rgba(26,24,19,0.78)",
  scrimTop:   "rgba(15,14,11,0.94)",
  scrimClear: "rgba(15,14,11,0)",

  ...night
};

export type Palette = typeof light & { /** @deprecated use textFaint */ text4: string };

const withLegacy = (p: typeof light): Palette => ({ ...p, text4: p.textFaint });

export const palettes: Record<Scheme, Palette> = { light: withLegacy(light), dark: withLegacy(dark) };

/** Static light palette. Prefer `useColors()`; this only keeps unmigrated screens compiling. */
export const colors: Palette = palettes.light;

export const fonts = {
  serif: "Newsreader_400Regular",
  serifLight: "Newsreader_300Light",
  serifMedium: "Newsreader_500Medium",
  serifItalic: "Newsreader_400Regular_Italic"
};

// One scale for the whole app. Screens never invent sizes.
export const type = {
  numeral:    { fontFamily: "Newsreader_300Light",   fontSize: 54, lineHeight: 60, letterSpacing: -1.6 },
  largeTitle: { fontFamily: "Newsreader_400Regular", fontSize: 38, lineHeight: 43, letterSpacing: -1.0 },
  title1:     { fontFamily: "Newsreader_400Regular", fontSize: 32, lineHeight: 37, letterSpacing: -0.7 },
  title2:     { fontFamily: "Newsreader_400Regular", fontSize: 26, lineHeight: 31, letterSpacing: -0.45 },
  title3:     { fontFamily: "Newsreader_500Medium",  fontSize: 21, lineHeight: 26, letterSpacing: -0.3 },
  italic:     { fontFamily: "Newsreader_400Regular_Italic", fontSize: 19, lineHeight: 24, letterSpacing: -0.2 },
  // Added by the "Folio and Seal" direction
  folio:      { fontFamily: "Newsreader_400Regular", fontSize: 20, lineHeight: 25, letterSpacing: -0.3 },
  numeralM:   { fontFamily: "Newsreader_300Light",   fontSize: 34, lineHeight: 38, letterSpacing: -1.0, fontVariant: ["tabular-nums" as const] },
  areaTitle:  { fontFamily: "Newsreader_400Regular", fontSize: 26, lineHeight: 31, letterSpacing: -0.45 },
  label:      { fontSize: 13, lineHeight: 18, letterSpacing: -0.05, fontWeight: "600" as const },
  tabLabel:   { fontSize: 11, lineHeight: 13, letterSpacing: 0.1, fontWeight: "600" as const }
};

export const typography = {
  hero:    type.numeral,
  display: type.largeTitle,
  title1:  type.title1,
  title2:  type.title2,
  title3:  { fontSize: 17, lineHeight: 22, letterSpacing: -0.3, fontWeight: "600" as const },
  body:    { fontSize: 15, lineHeight: 22, letterSpacing: -0.15 },
  callout: { fontSize: 16, lineHeight: 22, letterSpacing: -0.25 },
  footnote:{ fontSize: 13, lineHeight: 18, letterSpacing: -0.05, color: colors.text2 },
  caption: { fontSize: 11, lineHeight: 14, color: colors.text3, letterSpacing: 1.2, textTransform: "uppercase" as const, fontWeight: "600" as const }
};

/** Dynamic Type caps (`maxFontSizeMultiplier`) by role. Serif display stays tight; SF reading text may grow most. */
export const fontCaps = {
  display: 1.2,   // numeral, largeTitle, title1
  heading: 1.35,  // title2, title3, folio, areaTitle
  body:    1.6,   // SF body, label, rows
  caption: 1.3    // caption, tabLabel, eyebrow
};

export const radii = { sm: 10, md: 14, lg: 20, xl: 26, pill: 9999 };

/** 4-pt scale: space[1]=4 ... space[8]=64. */
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48, 8: 64 } as const;
export const spacing = (n: number) => 4 * n;

export const layout = {
  gutter: 24,
  gutterSmall: 20,     // widths of 320 or less
  sectionGap: 48,
  rowFolio: 64,
  rowSettings: 52,
  minTap: 44
};
export const gutterFor = (width: number) => (width <= 320 ? layout.gutterSmall : layout.gutter);

/** Motion tokens. Easings are bezier control points; build them with `Easing.bezier(...)` (see ThemeContext `easings`). */
export const motion = {
  duration: { fast: 150, base: 220, slow: 420, ceremony: 900 },
  bezier: {
    easeOut:   [0.22, 1, 0.36, 1] as const,
    easeIn:    [0.64, 0, 0.78, 0] as const,
    easeInOut: [0.65, 0, 0.35, 1] as const
  },
  spring: {
    pressDown: { damping: 20, stiffness: 420 },
    pressUp:   { damping: 16, stiffness: 300 },
    settle:    { damping: 18, stiffness: 140 },
    pop:       { damping: 12, stiffness: 180, mass: 0.9 },
    layout:    { damping: 20, stiffness: 220 }
  }
};

const shadowLight = {
  card: {
    shadowColor: "#2A2418",
    shadowOpacity: 0.05,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2
  },
  float: {
    shadowColor: "#1A160E",
    shadowOpacity: 0.14,
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8
  }
};
export type Shadows = { card: Partial<typeof shadowLight.card>; float: Partial<typeof shadowLight.float> };

/** Static light shadows (legacy). Dark has none: layering is by tone plus a hairline. */
export const shadow = shadowLight;
export const shadows: Record<Scheme, Shadows> = { light: shadowLight, dark: { card: {}, float: {} } };

export function stateToneFor(p: Palette) {
  return {
    protected: { fg: p.green, ink: p.greenInk, soft: p.greenSoft, label: "Protected" },
    review:    { fg: p.amber, ink: p.amberInk, soft: p.amberSoft, label: "Review" },
    exposed:   { fg: p.red,   ink: p.redInk,   soft: p.redSoft,   label: "Missing" }
  } as const;
}
/** Light-palette tone table (legacy). Use `useTheme().tone` in new code. */
export const stateTone = stateToneFor(colors);
export type AreaState = keyof typeof stateTone;

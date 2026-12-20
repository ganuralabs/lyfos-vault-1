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
  night:      "#000000",
  night2:     "#1C1C1E",
  nightText:  "#FFFFFF",
  nightText2: "rgba(235,235,245,0.62)",
  nightText3: "rgba(235,235,245,0.55)",
  nightFaint: "rgba(243,240,232,0.40)",
  nightLine:  "rgba(235,235,245,0.16)",
  nightField: "rgba(120,120,128,0.24)",
  nightRed:   "#E0857C"
};

const light = {
  // Ground
  bg:         "#F2F2F7",   // warm paper
  bgDeep:     "#E5E5EA",   // pressed / inset paper
  surface:    "#FFFFFF",
  surfaceAlt: "#F9F9FB",
  surfaceHi:  "#FFFFFF",   // raised slip, sheets

  // Ink
  text:       "#000000",
  text2:      "#4A4A50",
  text3:      "#626266",   // lowest colour allowed for readable text
  textFaint:  "#807F85",   // NON-TEXT only: chevrons, handles, unlit icons
  placeholder:"#626266",
  divider:    "rgba(60,60,67,0.18)",
  divider2:   "rgba(60,60,67,0.10)",
  hairline:   "rgba(60,60,67,0.16)",
  track:      "#E5E5EA",   // unlit arc, empty orbit (decorative)

  // Meaning
  green:      "#0A6B5B",   // protected — the only accent
  greenBright:"#16856F",
  greenSoft:  "rgba(10,107,91,0.10)",
  greenInk:   "#07503F",
  amber:      "#B47A1E",   // review (shape / dot only in light)
  amberSoft:  "rgba(180,122,30,0.10)",
  amberInk:   "#6E4710",
  red:        "#B2433A",   // missing / destructive
  redSoft:    "rgba(178,67,58,0.09)",
  redInk:     "#8F2F27",
  danger:     "#B3261E",   // destructive rows and labels (>= 4.5:1 on bg and surface)
  neutralSoft:"rgba(23,21,15,0.06)",

  // Tinted card washes (Card tone="amber" | "danger" | "success")
  washAmber:  "#FBF5EA",
  washRed:    "#FAEFED",
  washGreen:  "#E7F3F0",
  borderAmber:"rgba(180,122,30,0.25)",
  borderRed:  "rgba(178,67,58,0.22)",
  borderGreen:"rgba(30,122,78,0.22)",

  // Primary button + the Next-step slip
  inkBtn:     "#075A4B",
  inkBtnHover:"#07503F",
  inkOff:     "#E5E5EA",   // disabled ink button fill (text = text3)
  onInk:      "#FFFFFF",
  slip:       "#0A3D35",
  onSlip:     "#FFFFFF",
  onSlip2:    "rgba(255,255,255,0.65)",

  // Chrome (tab bar, top scrim) over BlurView
  chrome:     "rgba(249,249,251,0.72)",
  scrimTop:   "rgba(242,242,247,0.94)",
  scrimClear: "rgba(242,242,247,0)",

  ...night
};

const dark: typeof light = {
  bg:         "#000000",
  bgDeep:     "#000000",
  surface:    "#1C1C1E",
  surfaceAlt: "#161618",
  surfaceHi:  "#2C2C2E",

  text:       "#FFFFFF",
  text2:      "#B4B4BA",
  text3:      "#98989F",
  textFaint:  "#707076",
  placeholder:"#98989F",
  divider:    "rgba(84,84,88,0.55)",
  divider2:   "rgba(84,84,88,0.35)",
  hairline:   "rgba(84,84,88,0.5)",
  track:      "#2C2C2E",

  green:      "#2FB89C",
  greenBright:"#3FD1B2",
  greenSoft:  "rgba(47,184,156,0.16)",
  greenInk:   "#7FE3CC",
  amber:      "#D69A3E",
  amberSoft:  "rgba(214,154,62,0.14)",
  amberInk:   "#E8B560",
  red:        "#E0857C",
  redSoft:    "rgba(224,133,124,0.14)",
  redInk:     "#F0A39B",
  danger:     "#FF6961",
  neutralSoft:"rgba(243,240,232,0.08)",

  washAmber:  "#241D10",
  washRed:    "#271613",
  washGreen:  "#0F2622",
  borderAmber:"rgba(214,154,62,0.30)",
  borderRed:  "rgba(224,133,124,0.30)",
  borderGreen:"rgba(61,174,118,0.30)",

  inkBtn:     "#52D3B8",
  inkBtnHover:"#3FD1B2",
  inkOff:     "#2C2C2E",
  onInk:      "#00241D",
  slip:       "#12332D",   // dark theme's one bright object
  onSlip:     "#FFFFFF",
  onSlip2:    "rgba(255,255,255,0.65)",

  chrome:     "rgba(28,28,30,0.78)",
  scrimTop:   "rgba(0,0,0,0.94)",
  scrimClear: "rgba(0,0,0,0)",

  ...night
};

export type Palette = typeof light & { /** @deprecated use textFaint */ text4: string };

const withLegacy = (p: typeof light): Palette => ({ ...p, text4: p.textFaint });

export const palettes: Record<Scheme, Palette> = { light: withLegacy(light), dark: withLegacy(dark) };

/** Static light palette. Prefer `useColors()`; this only keeps unmigrated screens compiling. */
export const colors: Palette = palettes.light;

export const fonts = {
  serif: "System",
  serifLight: "System",
  serifMedium: "System",
  serifItalic: "System"
};

// One scale for the whole app. Screens never invent sizes.
export const type = {
  numeral:    { fontSize: 54, lineHeight: 60, letterSpacing: 0.3, fontWeight: "300" as const },
  largeTitle: { fontSize: 34, lineHeight: 41, letterSpacing: 0.37, fontWeight: "700" as const },
  title1:     { fontSize: 34, lineHeight: 41, letterSpacing: 0.37, fontWeight: "700" as const },
  title2:     { fontSize: 22, lineHeight: 28, letterSpacing: 0.35, fontWeight: "700" as const },
  title3:     { fontSize: 20, lineHeight: 25, letterSpacing: 0.38, fontWeight: "600" as const },
  italic:     { fontSize: 17, lineHeight: 22, letterSpacing: -0.4, fontWeight: "400" as const },
  folio:      { fontSize: 17, lineHeight: 22, letterSpacing: -0.4, fontWeight: "600" as const },
  numeralM:   { fontSize: 34, lineHeight: 38, letterSpacing: 0.3, fontWeight: "300" as const, fontVariant: ["tabular-nums" as const] },
  areaTitle:  { fontSize: 22, lineHeight: 28, letterSpacing: 0.35, fontWeight: "700" as const },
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

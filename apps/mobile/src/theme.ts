// Lyfos — "Heirloom" design tokens.
//
// Calm, archival, modern. Warm paper ground, deep ink, one green that
// only ever means "protected". Serif display for the moments that
// matter (numbers, headlines); SF for everything you read and tap.

export const colors = {
  // Ground
  bg:         "#F5F3EE",   // warm paper
  bgDeep:     "#ECE9E1",   // pressed / inset paper
  surface:    "#FFFFFF",
  surfaceAlt: "#FBFAF7",

  // Ink
  text:       "#17150F",
  text2:      "#5F5B52",
  text3:      "#8C877C",
  text4:      "#B3AEA3",
  divider:    "rgba(23,21,15,0.08)",
  divider2:   "rgba(23,21,15,0.05)",
  hairline:   "rgba(23,21,15,0.10)",

  // Meaning
  green:      "#1E7A4E",   // protected — the only accent
  greenBright:"#2E9A64",
  greenSoft:  "rgba(30,122,78,0.09)",
  greenInk:   "#165C3B",
  amber:      "#B47A1E",   // review
  amberSoft:  "rgba(180,122,30,0.10)",
  amberInk:   "#7E5413",
  red:        "#B2433A",   // missing / destructive
  redSoft:    "rgba(178,67,58,0.09)",
  redInk:     "#8F2F27",

  inkBtn:     "#17150F",
  inkBtnHover:"#000000",

  // Night (lock screen)
  night:      "#0F0E0B",
  night2:     "#1A1813",
  nightText:  "#F3F0E8",
  nightText2: "rgba(243,240,232,0.56)",
  nightText3: "rgba(243,240,232,0.34)",
  nightLine:  "rgba(243,240,232,0.12)",
  nightField: "rgba(243,240,232,0.06)"
};

export const fonts = {
  serif: "InstrumentSerif_400Regular",
  serifItalic: "InstrumentSerif_400Regular_Italic"
};

export const typography = {
  hero:    { fontFamily: fonts.serif, fontSize: 60, lineHeight: 64, letterSpacing: -1 },
  display: { fontFamily: fonts.serif, fontSize: 44, lineHeight: 48, letterSpacing: -0.6 },
  title1:  { fontFamily: fonts.serif, fontSize: 36, lineHeight: 40, letterSpacing: -0.4 },
  title2:  { fontFamily: fonts.serif, fontSize: 28, lineHeight: 32, letterSpacing: -0.2 },
  title3:  { fontSize: 17, lineHeight: 22, letterSpacing: -0.3, fontWeight: "600" as const },
  body:    { fontSize: 15, lineHeight: 22, letterSpacing: -0.15 },
  callout: { fontSize: 16, lineHeight: 22, letterSpacing: -0.25 },
  footnote:{ fontSize: 13, lineHeight: 18, letterSpacing: -0.05, color: colors.text2 },
  caption: { fontSize: 11, lineHeight: 14, color: colors.text3, letterSpacing: 1.2, textTransform: "uppercase" as const, fontWeight: "600" as const }
};

export const radii = { sm: 10, md: 14, lg: 20, xl: 26, pill: 9999 };

export const spacing = (n: number) => 4 * n;

export const shadow = {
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

export const stateTone = {
  protected: { fg: colors.green, ink: colors.greenInk, soft: colors.greenSoft, label: "Protected" },
  review:    { fg: colors.amber, ink: colors.amberInk, soft: colors.amberSoft, label: "Review" },
  exposed:   { fg: colors.red,   ink: colors.redInk,   soft: colors.redSoft,   label: "Missing" }
} as const;
export type AreaState = keyof typeof stateTone;

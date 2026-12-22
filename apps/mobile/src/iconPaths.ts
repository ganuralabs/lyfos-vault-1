// Lyfos icon geometry. One custom line-icon set on a 24 box, drawn for a
// 1.75 stroke with round caps and joins (the Lucide visual style, own
// geometry). Pure data with no React Native imports so a plain-node test can
// check coverage; `icons.tsx` turns these shapes into react-native-svg.

export type Shape =
  | { k: "p"; d: string; w?: number }                                   // path; `w` overrides the stroke (dots)
  | { k: "c"; cx: number; cy: number; r: number }                       // circle
  | { k: "r"; x: number; y: number; w: number; h: number; rx: number }; // rounded rect

export const ICON_STROKE = 1.75;
export const ICON_BOX = 24;

const p = (d: string, w?: number): Shape => ({ k: "p", d, w });
const c = (cx: number, cy: number, r: number): Shape => ({ k: "c", cx, cy, r });
const r = (x: number, y: number, w: number, h: number, rx: number): Shape => ({ k: "r", x, y, w, h, rx });

// ── Shapes, defined once ───────────────────────────────────────────────
const house: Shape[] = [p("M4 10.5 12 4l8 6.5V19.5a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1V10.5Z")];
const idCard: Shape[] = [r(3, 5, 18, 14, 2.5), c(9, 11, 2), p("M6.2 16.2c.6-1.4 1.7-2.1 2.8-2.1s2.2.7 2.8 2.1M14.5 10h3M14.5 13.5h3")];
const landmark: Shape[] = [p("M3.5 9.5 12 4l8.5 5.5Z"), p("M6 12.5v5M10 12.5v5M14 12.5v5M18 12.5v5"), p("M4 20.5h16")];
const shield: Shape[] = [p("M12 3.5 5 6.2v5.3c0 4.4 3 7.7 7 8.9 4-1.2 7-4.5 7-8.9V6.2l-7-2.7Z")];
const shieldCheck: Shape[] = [...shield, p("m9.3 12 2 2 3.6-4")];
const heartPulse: Shape[] = [p("M12 20 4.6 12.6A4.9 4.9 0 0 1 12 6.2a4.9 4.9 0 0 1 7.4 6.4L12 20Z"), p("M7.5 12.5H10l1.5-2.5 2 4.5 1.5-2h1.5")];
const car: Shape[] = [
  p("M4.5 17v-4.2l1.7-4.3A1.8 1.8 0 0 1 7.9 7.3h8.2a1.8 1.8 0 0 1 1.7 1.2l1.7 4.3V17a.8.8 0 0 1-.8.8H5.3a.8.8 0 0 1-.8-.8Z"),
  p("M4.5 12.8h15"), p("M7.5 15.3h.01M16.5 15.3h.01", 2.4), p("M7.5 17.8v1.7M16.5 17.8v1.7")
];
const lifeBuoy: Shape[] = [c(12, 12, 9), c(12, 12, 3.5), p("M5.6 5.6l3.9 3.9M14.5 14.5l3.9 3.9M18.4 5.6l-3.9 3.9M9.5 14.5l-3.9 3.9")];
const folder: Shape[] = [p("M3.5 7.5A1.5 1.5 0 0 1 5 6h4l2 2.5h8a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V7.5Z")];
const fileText: Shape[] = [p("M7 3.5h6.5L18 8v11.5a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1Z"), p("M13 3.5V8.5h5M9 13h6M9 16.5h4")];

export const ICON_NAMES = [
  "home", "vault", "wealth", "circle", "plus", "search", "settings", "lock", "unlock",
  "chevronLeft", "chevronRight", "chevronDown", "close", "check", "copy", "eye", "eyeOff",
  "faceid", "key", "identity", "money", "access", "insurance", "documents", "emergency",
  "shield", "person", "bell", "trash", "edit", "sparkle", "arrowUp", "arrowRight", "arrowDown", "cloud", "device", "info",
  "bank", "card", "pin", "mail", "password", "property", "medical", "vehicle",
  // added with the area mapping and the home / viewer specs
  "idCard", "house", "landmark", "heartPulse", "car", "lifeBuoy", "folder", "camera", "image", "users", "share", "more"
] as const;

export type IconName = (typeof ICON_NAMES)[number];

export const ICONS: Record<IconName, Shape[]> = {
  home: house,
  vault: [r(3.5, 4.5, 17, 15, 3), c(12, 12, 3.6), p("M12 8.4V7M12 17v-1.4M15.6 12H17M7 12h1.4")],
  wealth: [p("M4 17.5 9 12l3.5 3.2L20 7.5"), p("M15 7.5h5v5")],
  circle: [c(12, 6.5, 2.2), c(5.8, 15.8, 2.2), c(18.2, 15.8, 2.2), p("M10.3 8.2 7.3 13.9M13.7 8.2l3 5.7M8 16.4h8")],
  plus: [p("M12 5v14M5 12h14")],
  search: [c(11, 11, 6.5), p("m16 16 4 4")],
  settings: [p("M10.14 5.05 L10.58 2.51 L13.42 2.51 L13.86 5.05 L15.60 5.76 L17.71 4.28 L19.72 6.29 L18.24 8.40 L18.95 10.14 L21.49 10.58 L21.49 13.42 L18.95 13.86 L18.24 15.60 L19.72 17.71 L17.71 19.72 L15.60 18.24 L13.86 18.95 L13.42 21.49 L10.58 21.49 L10.14 18.95 L8.40 18.24 L6.29 19.72 L4.28 17.71 L5.76 15.60 L5.05 13.86 L2.51 13.42 L2.51 10.58 L5.05 10.14 L5.76 8.40 L4.28 6.29 L6.29 4.28 L8.40 5.76Z"), c(12, 12, 3)],
  lock: [r(5, 10.5, 14, 10, 2.5), p("M8 10.5V8a4 4 0 0 1 8 0v2.5"), p("M12 14.5v2")],
  unlock: [r(5, 10.5, 14, 10, 2.5), p("M8 10.5V8a4 4 0 0 1 7.6-1.7")],
  chevronLeft: [p("M14.5 5.5 8 12l6.5 6.5")],
  chevronRight: [p("m9.5 5.5 6.5 6.5-6.5 6.5")],
  chevronDown: [p("m6 9.5 6 6 6-6")],
  close: [p("M6.5 6.5l11 11M17.5 6.5l-11 11")],
  check: [p("m5 12.5 4.5 4.5L19 7.5")],
  copy: [r(8.5, 8.5, 11, 11, 2.4), p("M15.5 8.5V6.4A1.9 1.9 0 0 0 13.6 4.5H6.4A1.9 1.9 0 0 0 4.5 6.4v7.2a1.9 1.9 0 0 0 1.9 1.9h2.1")],
  eye: [p("M2.8 12S6 5.8 12 5.8 21.2 12 21.2 12 18 18.2 12 18.2 2.8 12 2.8 12Z"), c(12, 12, 2.8)],
  eyeOff: [p("M9.9 6.1A9.6 9.6 0 0 1 12 5.8c6 0 9.2 6.2 9.2 6.2a16 16 0 0 1-2.7 3.4M6.3 7.6A15.4 15.4 0 0 0 2.8 12s3.2 6.2 9.2 6.2a9.4 9.4 0 0 0 4.5-1.1"), p("m4 4 16 16")],
  faceid: [p("M4 8.5V6.5A2.5 2.5 0 0 1 6.5 4h2M15.5 4h2A2.5 2.5 0 0 1 20 6.5v2M20 15.5v2a2.5 2.5 0 0 1-2.5 2.5h-2M8.5 20h-2A2.5 2.5 0 0 1 4 17.5v-2"), p("M9 9.5v1.2M15 9.5v1.2M12 9.5v3.6h-1M9.2 15.8a4.2 4.2 0 0 0 5.6 0")],
  key: [c(8, 15.5, 3.8), p("m10.8 12.8 8.2-8.3M16 7.5l2.5 2.5M14 9.5l2 2")],
  identity: idCard,
  money: landmark,
  access: [c(12, 12, 8.5), p("M12 8v4l2.6 1.6")],
  insurance: shieldCheck,
  documents: fileText,
  emergency: lifeBuoy,
  shield,
  person: [c(12, 8.5, 3.5), p("M5 19.5a7 7 0 0 1 14 0")],
  bell: [p("M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5l1.5-1.5Z"), p("M10 20.2a2.2 2.2 0 0 0 4 0")],
  trash: [p("M4.5 7h15M9.5 7V4.8h5V7M6.5 7l.8 11.7A1.6 1.6 0 0 0 8.9 20h6.2a1.6 1.6 0 0 0 1.6-1.3L17.5 7M10 11v5M14 11v5")],
  edit: [p("M14.5 5.5 18.5 9.5 9 19H5v-4l9.5-9.5Z"), p("m13 7 4 4")],
  sparkle: [p("M12 3.5c.6 4.6 2.9 6.9 7.5 7.5-4.6.6-6.9 2.9-7.5 7.5-.6-4.6-2.9-6.9-7.5-7.5 4.6-.6 6.9-2.9 7.5-7.5Z")],
  arrowUp: [p("M12 19V5M6 11l6-6 6 6")],
  arrowRight: [p("M5 12h14M13 6l6 6-6 6")],
  arrowDown: [p("M12 5v14M6 13l6 6 6-6")],
  cloud: [p("M7.5 18.5a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.6 1.5 3.3 3.3 0 0 1-.7 6.5H7.5Z")],
  device: [r(7, 3.5, 10, 17, 2.4), p("M11 17.5h2")],
  info: [c(12, 12, 8.5), p("M12 11v5M12 7.8v.2")],
  bank: landmark,
  card: [r(3.5, 6, 17, 12, 2.6), p("M3.5 10h17M7 14.5h3")],
  pin: [c(7.5, 8, 1), c(12, 8, 1), c(16.5, 8, 1), c(7.5, 12.5, 1), c(12, 12.5, 1), c(16.5, 12.5, 1), c(12, 17, 1)],
  mail: [r(3.5, 5.5, 17, 13, 2.6), p("m4.5 7.5 7.5 5.5 7.5-5.5")],
  password: [r(3, 8, 18, 8, 2.6), p("M7.5 12h.01M11 12h.01M14.5 12h.01", 2.4), p("M18 10.5v3")],
  property: house,
  medical: heartPulse,
  vehicle: car,
  idCard,
  house,
  landmark,
  heartPulse,
  car,
  lifeBuoy,
  folder,
  camera: [p("M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.2-2h5.6L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-9Z"), c(12, 13, 3.2)],
  image: [r(3.5, 4.5, 17, 15, 2.5), c(9, 10, 1.5), p("M4 17.5 8.5 13l3.5 3.5 3-3 4.5 4.5")],
  users: [c(9, 8, 3.2), p("M3 19.5a6 6 0 0 1 12 0"), p("M16 4.9a3.2 3.2 0 0 1 0 6.2M18.5 14.2a6 6 0 0 1 2.5 5.3")],
  share: [p("M12 15V3.5M8 7.5l4-4 4 4M5 12v6.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V12")],
  more: [p("M6 12h.01M12 12h.01M18 12h.01", 3)]
};

/** The eight areas (ids as in `lib/areas.ts`) and the icon each one wears. */
export type AreaId = "identity" | "property" | "money" | "insurance" | "medical" | "vehicle" | "emergency" | "other";
export const AREA_ICONS: Record<AreaId, IconName> = {
  identity: "idCard",
  property: "house",
  money: "landmark",
  insurance: "shield",
  medical: "heartPulse",
  vehicle: "car",
  emergency: "lifeBuoy",
  other: "folder"
};

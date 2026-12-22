// Pure geometry and timeline maths for the Seal ring. No React, no Reanimated
// imports, so it runs under node:test. Every function carries the 'worklet'
// directive so Reanimated can call it on the UI thread.

import { AREAS } from "./areas";

export const VIEWBOX = 120;
export const CENTER = 60;
export const RADIUS = 48;
export const INNER_RADIUS = 38;
export const ARC_COUNT = 8;
export const SLOT_DEG = 360 / ARC_COUNT; // 45
export const REST_GAP_DEG = 10;
export const CIRC = 2 * Math.PI * RADIUS;

/**
 * Keyhole, in viewBox units: one solid silhouette. A round head joined to a body that
 * flares downward, 28 tall in all, its bounding box centred on the ring (60,60).
 */
export const KEY_HEAD_R = 8;
export const KEY_HEIGHT = 28;
export const KEY_TOP = CENTER - KEY_HEIGHT / 2;     // 46
export const KEY_HEAD_CY = KEY_TOP + KEY_HEAD_R;    // 54
export const KEY_BOTTOM = KEY_TOP + KEY_HEIGHT;     // 74
export const KEY_NECK_W = 6;
export const KEY_BASE_W = 13;
export const KEY_CORNER = 1.5;
export const DOT_R = 3.5;

const f3 = (n: number) => Math.round(n * 1000) / 1000;

/** SVG path of the keyhole. One closed shape: head arc and body share their neck points, so there is no seam. */
export function keyholePath(): string {
  const nh = KEY_NECK_W / 2;
  const bh = KEY_BASE_W / 2;
  const neckY = KEY_HEAD_CY + Math.sqrt(KEY_HEAD_R * KEY_HEAD_R - nh * nh);
  // Rounded base corners: stop short of each corner along the flared side, curve into the base.
  const dx = bh - nh, dy = KEY_BOTTOM - neckY, len = Math.hypot(dx, dy);
  const ox = (dx / len) * KEY_CORNER, oy = (dy / len) * KEY_CORNER;
  const P = (x: number, y: number) => `${f3(x)} ${f3(y)}`;
  return [
    `M ${P(CENTER + nh, neckY)}`,
    `L ${P(CENTER + bh - ox, KEY_BOTTOM - oy)}`,
    `Q ${P(CENTER + bh, KEY_BOTTOM)} ${P(CENTER + bh - KEY_CORNER, KEY_BOTTOM)}`,
    `L ${P(CENTER - bh + KEY_CORNER, KEY_BOTTOM)}`,
    `Q ${P(CENTER - bh, KEY_BOTTOM)} ${P(CENTER - bh + ox, KEY_BOTTOM - oy)}`,
    `L ${P(CENTER - nh, neckY)}`,
    `A ${KEY_HEAD_R} ${KEY_HEAD_R} 0 1 1 ${P(CENTER + nh, neckY)}`,
    "Z"
  ].join(" ");
}

export const KEYHOLE_PATH = keyholePath();

export type SealState = "idle" | "loading" | "sealed" | "restored" | "empty" | "error";

export const LOADING_MS = 1600;
export const SEALED_MS = 1000;
export const RESTORED_MS = 960;
export const SEAL_HAPTIC_MS = 840;
export const INTRO_MS = 600;

/** Stroke of the arcs in points: clamp(size * 0.03, 2, 5). */
export function strokeFor(size: number): number {
  "worklet";
  return Math.min(5, Math.max(2, size * 0.03));
}

export const showInnerRing = (size: number) => size >= 64;
export const showKeyhole = (size: number) => size >= 40;

/** Arc length and start offset (in circumference units) for a given gap in degrees. */
export function arcDash(gapDeg: number): { length: number; offset: number } {
  "worklet";
  const g = Math.min(SLOT_DEG, Math.max(0, gapDeg));
  return { length: (CIRC * (SLOT_DEG - g)) / 360, offset: -(CIRC * (g / 2)) / 360 };
}

/** Start angle of slot i in degrees, 0 = 3 o'clock, -90 = 12 o'clock, clockwise. */
export const slotStartDeg = (i: number) => -90 + SLOT_DEG * i;

export interface ArcSpec { index: number; areaId: string | null; startDeg: number; endDeg: number; lengthDeg: number }

/** The 8 arcs at a given gap. Arc i is centred in slot i, so it starts g/2 after the slot start. */
export function arcSpecs(gapDeg: number = REST_GAP_DEG): ArcSpec[] {
  return Array.from({ length: ARC_COUNT }, (_, i) => {
    const startDeg = slotStartDeg(i) + gapDeg / 2;
    const lengthDeg = SLOT_DEG - gapDeg;
    return { index: i, areaId: AREAS[i]?.id ?? null, startDeg, endDeg: startDeg + lengthDeg, lengthDeg };
  });
}

/** litAreas = ids of the areas that hold a document. Returns a mask in AREAS order, one entry per arc. */
export function litMask(litAreas: readonly string[] | undefined, areaIds: readonly string[] = AREAS.map((a) => a.id)): boolean[] {
  const set = new Set(litAreas ?? []);
  return Array.from({ length: ARC_COUNT }, (_, i) => areaIds[i] !== undefined && set.has(areaIds[i]));
}

/** idle with no litAreas shows arc 0 lit; with litAreas (even empty) the mask rules. */
export function idleMask(litAreas?: readonly string[]): boolean[] {
  return litAreas ? litMask(litAreas) : Array.from({ length: ARC_COUNT }, (_, i) => i === 0);
}

const clamp01 = (x: number) => { "worklet"; return x < 0 ? 0 : x > 1 ? 1 : x; };
export const easeOutCubic = (x: number) => { "worklet"; const k = clamp01(x); return 1 - Math.pow(1 - k, 3); };
export const easeInOutCubic = (x: number) => { "worklet"; const k = clamp01(x); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };

/** Comet opacity: head 1, then .55, .25, then 0. d = clockwise distance behind the head, `t` runs 0 to 8. */
export function cometOpacity(t: number, i: number): number {
  "worklet";
  const d = (((t - i) % ARC_COUNT) + ARC_COUNT) % ARC_COUNT;
  if (d <= 1) return 1 - 0.45 * d;
  if (d <= 2) return 0.55 - 0.3 * (d - 1);
  if (d <= 3) return 0.25 - 0.25 * (d - 2);
  return 0;
}

/** Time (ms) at which arc i finishes lighting in a given sequence. */
export function lightEnd(i: number, stagger: number, each: number): number { "worklet"; return i * stagger + each; }

/**
 * Entry-screen intro (idle only): a light sweeps clockwise through all 8 arcs over INTRO_MS, easing out,
 * then settles on the resting mask. `t` is ms from 0 to INTRO_MS; at INTRO_MS the result is the resting mask.
 */
export function introOpacity(t: number, i: number, restLit: boolean): number {
  "worklet";
  const rest = restLit ? 1 : 0;
  if (t >= INTRO_MS) return rest;
  const head = ARC_COUNT * easeOutCubic(t / INTRO_MS);
  const settle = 1 - easeOutCubic((t - 450) / 150);
  const sweep = cometOpacity(head, i) * clamp01(t / 60) * settle;
  return Math.max(rest, sweep);
}

export interface ArcFrame { opacity: number; gap: number }

/** One arc at timeline value `t` (ms for sealed/restored, 0 to 8 for loading). */
export function arcFrame(state: SealState, t: number, i: number, mask: readonly boolean[], intro: boolean = false): ArcFrame {
  "worklet";
  if (intro && state === "idle") return { opacity: introOpacity(t, i, mask[i]), gap: REST_GAP_DEG };
  if (state === "loading") return { opacity: cometOpacity(t, i), gap: REST_GAP_DEG };
  if (state === "sealed") {
    const lit = easeOutCubic((t - i * 42) / 220);
    const gap = REST_GAP_DEG * (1 - easeInOutCubic((t - 520) / 320));
    return { opacity: lit, gap };
  }
  if (state === "restored") {
    return { opacity: easeOutCubic((t - i * 60) / 220), gap: REST_GAP_DEG };
  }
  if (state === "empty") return { opacity: 0, gap: REST_GAP_DEG };
  return { opacity: mask[i] ? 1 : 0, gap: REST_GAP_DEG };
}

export interface CoreFrame {
  /** keyhole scale about the ring centre */ keyScale: number;
  /** keyhole opacity (group opacity, so head and body never double up) */ keyOpacity: number;
  /** keyhole turn in degrees, clockwise about the ring centre */ turn: number;
  /** filled dot radius */ dot: number;
  /** whole-mark scale */ scale: number;
}

export function coreFrame(state: SealState, t: number): CoreFrame {
  "worklet";
  if (state === "sealed") {
    const k = easeInOutCubic((t - 520) / 320);
    const x = clamp01((t - SEAL_HAPTIC_MS) / 160);
    return { keyScale: 1 - 0.7 * k, keyOpacity: 1 - k, turn: 0, dot: DOT_R * k, scale: 1 + 0.04 * Math.sin(Math.PI * x) };
  }
  if (state === "restored") {
    return { keyScale: 1, keyOpacity: 1, turn: 90 * easeOutCubic((t - 640) / 320), dot: 0, scale: 1 };
  }
  return { keyScale: 1, keyOpacity: 1, turn: 0, dot: 0, scale: 1 };
}

/** Final timeline value of a state's ceremony (what reduced motion jumps to). */
export function endOf(state: SealState): number {
  return state === "sealed" ? SEALED_MS : state === "restored" ? RESTORED_MS : 0;
}

/** SVG matrix [a, b, c, d, tx, ty] that turns (clockwise degrees) and scales about the ring centre. */
export function spinMatrix(turnDeg: number, scale: number): number[] {
  "worklet";
  const r = (turnDeg * Math.PI) / 180;
  const a = scale * Math.cos(r), b = scale * Math.sin(r);
  return [a, b, -b, a, CENTER - a * CENTER + b * CENTER, CENTER - b * CENTER - a * CENTER];
}

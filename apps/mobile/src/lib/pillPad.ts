/** Clearance between the last row and the floating Add pill. */
export const PILL_CLEARANCE = 24;

/** Bottom padding for a scroll view under the pill: the pill zone (pill + gap + safe-area inset) plus clearance. */
export function pillScrollPad(zoneHeight: number): number {
  return Math.ceil(zoneHeight) + PILL_CLEARANCE;
}

/** The zone is never smaller than a one-line pill with its gap and inset. */
export function pillZone(measured: number, pillHeight: number, gap: number, inset: number): number {
  return Math.max(measured, pillHeight + gap + Math.max(inset, 0));
}

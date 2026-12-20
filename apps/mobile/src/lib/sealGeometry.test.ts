import test from "node:test";
import assert from "node:assert/strict";
import {
  ARC_COUNT, CIRC, RADIUS, REST_GAP_DEG, arcDash, arcFrame, arcSpecs, coreFrame, cometOpacity, idleMask,
  litMask, slotStartDeg, stemPoints, strokeFor, showInnerRing, showKeyhole, endOf
} from "./sealGeometry";
import { AREAS } from "./areas";

test("eight arcs, one per area, in AREAS order", () => {
  assert.equal(AREAS.length, 8);
  const specs = arcSpecs();
  assert.equal(specs.length, 8);
  assert.deepEqual(specs.map((s) => s.areaId), AREAS.map((a) => a.id));
  assert.equal(RADIUS, 48);
});

test("slots start at 12 o'clock and go clockwise in 45 degree steps", () => {
  assert.equal(slotStartDeg(0), -90);
  assert.equal(slotStartDeg(2), 0);
  assert.equal(slotStartDeg(7), -90 + 315);
});

test("10 degree resting gap: arc is 35 degrees, centred in its slot", () => {
  const s = arcSpecs()[0];
  assert.equal(REST_GAP_DEG, 10);
  assert.equal(s.lengthDeg, 35);
  assert.equal(s.startDeg, -90 + 5);
  assert.equal(s.endDeg, -90 + 40);
  const d = arcDash(10);
  assert.ok(Math.abs(d.length - (CIRC * 35) / 360) < 1e-9);
  assert.ok(Math.abs(d.offset + (CIRC * 5) / 360) < 1e-9);
});

test("gap closed: arcs span the full 45 degrees and touch", () => {
  const d = arcDash(0);
  assert.ok(Math.abs(d.length - CIRC / 8) < 1e-9);
  assert.equal(Math.abs(d.offset), 0);
  assert.equal(arcSpecs(0)[3].lengthDeg, 45);
  // clamped
  assert.ok(arcDash(-5).length <= CIRC / 8 + 1e-9);
  assert.ok(arcDash(99).length >= 0);
});

test("stroke is clamp(size * 0.03, 2, 5)", () => {
  assert.equal(strokeFor(16), 2);
  assert.equal(strokeFor(24), 2);
  assert.ok(Math.abs(strokeFor(72) - 2.16) < 1e-9);
  assert.ok(Math.abs(strokeFor(112) - 3.36) < 1e-9);
  assert.equal(strokeFor(168), 5);
  assert.equal(strokeFor(400), 5);
  assert.equal(showInnerRing(63), false); assert.equal(showInnerRing(64), true);
  assert.equal(showKeyhole(39), false); assert.equal(showKeyhole(40), true);
});

test("litAreas maps area ids onto arcs in AREAS order", () => {
  const ids = AREAS.map((a) => a.id);
  assert.deepEqual(litMask(undefined), Array(8).fill(false));
  assert.deepEqual(litMask([]), Array(8).fill(false));
  assert.deepEqual(litMask([ids[0], ids[3]]), [true, false, false, true, false, false, false, false]);
  assert.deepEqual(litMask([ids[7], "unknown"]), [false, false, false, false, false, false, false, true]);
  assert.deepEqual(litMask(ids), Array(8).fill(true));
  // order of the input does not matter
  assert.deepEqual(litMask([ids[3], ids[0]]), litMask([ids[0], ids[3]]));
  assert.deepEqual(idleMask(), [true, false, false, false, false, false, false, false]);
  assert.deepEqual(idleMask([]), Array(8).fill(false));
});

test("loading comet: head, then 55 %, 25 %, rest dark, loops each 8", () => {
  assert.equal(cometOpacity(3, 3), 1);
  assert.ok(Math.abs(cometOpacity(4, 3) - 0.55) < 1e-9);
  assert.ok(Math.abs(cometOpacity(5, 3) - 0.25) < 1e-9);
  assert.equal(cometOpacity(6, 3), 0);
  assert.equal(cometOpacity(0, 7), cometOpacity(8, 7));
  const lit = Array.from({ length: 8 }, (_, i) => cometOpacity(2.5, i)).filter((o) => o > 0);
  assert.ok(lit.length <= 4);
});

test("sealed: starts dark, ends all lit with closed gaps and a dot", () => {
  const mask = Array(8).fill(false);
  for (let i = 0; i < 8; i++) {
    const a = arcFrame("sealed", 0, i, mask);
    assert.equal(a.opacity, 0); assert.equal(a.gap, 10);
    const z = arcFrame("sealed", 1000, i, mask);
    assert.equal(z.opacity, 1); assert.equal(z.gap, 0);
  }
  // arcs light clockwise: arc 0 before arc 7
  assert.ok(arcFrame("sealed", 100, 0, mask).opacity > arcFrame("sealed", 100, 7, mask).opacity);
  // all lit by 520 ms, gaps still open until then
  assert.equal(arcFrame("sealed", 520, 7, mask).opacity, 1);
  assert.equal(arcFrame("sealed", 520, 7, mask).gap, 10);
  const end = coreFrame("sealed", 1000);
  assert.equal(end.stem, 0); assert.equal(end.ring, 0); assert.equal(end.dot, 3.5); assert.equal(end.scale, 1);
  assert.ok(coreFrame("sealed", 920).scale > 1);
  assert.equal(endOf("sealed"), 1000);
});

test("restored: all lit with gaps kept, key stem turned 90 degrees", () => {
  const mask = Array(8).fill(false);
  for (let i = 0; i < 8; i++) {
    const f = arcFrame("restored", 960, i, mask);
    assert.equal(f.opacity, 1); assert.equal(f.gap, 10);
  }
  assert.equal(coreFrame("restored", 0).turn, 0);
  assert.equal(coreFrame("restored", 960).turn, 90);
  const p = stemPoints(90, 9);
  assert.ok(Math.abs(p.y1 - p.y2) < 1e-9, "stem is horizontal after the turn");
  const q = stemPoints(0, 9);
  assert.ok(Math.abs(q.x1 - q.x2) < 1e-9 && q.y2 > q.y1, "stem points down at rest");
});

test("idle, empty, error use the mask; empty never lights", () => {
  const mask = litMask([AREAS[1].id]);
  assert.equal(arcFrame("idle", 0, 1, mask).opacity, 1);
  assert.equal(arcFrame("idle", 0, 0, mask).opacity, 0);
  assert.equal(arcFrame("error", 0, 1, mask).opacity, 1);
  assert.equal(arcFrame("empty", 0, 1, mask).opacity, 0);
  assert.equal(coreFrame("idle", 0).stem, 9);
});

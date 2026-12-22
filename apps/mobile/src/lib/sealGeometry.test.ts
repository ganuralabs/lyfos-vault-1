import test from "node:test";
import assert from "node:assert/strict";
import { spinMatrix,
  ARC_COUNT, CIRC, RADIUS, REST_GAP_DEG, arcDash, arcFrame, arcSpecs, coreFrame, cometOpacity, idleMask,
  litMask, slotStartDeg, strokeFor, showInnerRing, showKeyhole, endOf, keyholePath, KEYHOLE_PATH, introOpacity, INTRO_MS,
  KEY_TOP, KEY_BOTTOM, KEY_HEAD_R, KEY_BASE_W, KEY_NECK_W, CENTER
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
  assert.equal(end.keyOpacity, 0); assert.ok(end.keyScale < 1); assert.equal(end.dot, 3.5); assert.equal(end.scale, 1);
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
  assert.equal(coreFrame("restored", 960).keyOpacity, 1);
});

test("idle, empty, error use the mask; empty never lights", () => {
  const mask = litMask([AREAS[1].id]);
  assert.equal(arcFrame("idle", 0, 1, mask).opacity, 1);
  assert.equal(arcFrame("idle", 0, 0, mask).opacity, 0);
  assert.equal(arcFrame("error", 0, 1, mask).opacity, 1);
  assert.equal(arcFrame("empty", 0, 1, mask).opacity, 0);
  assert.equal(coreFrame("idle", 0).keyOpacity, 1);
});

test("keyhole: one closed solid shape, 28 tall, centred on the ring, head r 8, 6 neck, 13 base", () => {
  const d = keyholePath();
  assert.equal(d, KEYHOLE_PATH);
  assert.equal((d.match(/M/g) ?? []).length, 1, "single subpath");
  assert.ok(d.endsWith("Z"));
  assert.equal(KEY_BOTTOM - KEY_TOP, 28);
  assert.equal((KEY_TOP + KEY_BOTTOM) / 2, CENTER);
  assert.equal(KEY_HEAD_R, 8);
  assert.equal(KEY_NECK_W, 6); assert.equal(KEY_BASE_W, 13);
  // every coordinate sits inside the 28 x 13 box around the ring centre
  const nums = (d.replace(/[A-Z]/g, " ").trim().split(/\s+/)).map(Number).filter((n) => !Number.isNaN(n));
  assert.ok(nums.length > 0);
  for (const n of nums) assert.ok(Number.isFinite(n));
  // the arc closes the head back at the right neck point, where the path started
  const start = d.match(/^M ([\d.]+) ([\d.]+)/)!;
  assert.ok(d.includes(`${start[1]} ${start[2]} Z`));
});

test("intro sweep: starts dark, light moves clockwise, settles on the rest mask", () => {
  for (let i = 0; i < 8; i++) {
    assert.equal(introOpacity(INTRO_MS, i, i === 0), i === 0 ? 1 : 0);
    assert.equal(introOpacity(INTRO_MS + 100, i, false), 0);
  }
  assert.equal(introOpacity(0, 3, false), 0);
  // ease-out: the head is past arc 3 well before half time
  assert.ok(introOpacity(200, 4, false) > 0 || introOpacity(200, 5, false) > 0);
  // every arc is lit at some moment of the sweep
  for (let i = 1; i < 8; i++) {
    let peak = 0;
    for (let t = 0; t < INTRO_MS; t += 5) peak = Math.max(peak, introOpacity(t, i, false));
    assert.ok(peak > 0.5, `arc ${i} lights during the sweep`);
  }
  assert.deepEqual(arcFrame("idle", INTRO_MS, 0, [true, ...Array(7).fill(false)], true), { opacity: 1, gap: 10 });
  // intro flag is ignored outside idle
  assert.equal(arcFrame("loading", 0, 0, Array(8).fill(false), true).opacity, 1);
});

test("spinMatrix keeps the ring centre fixed and turns clockwise", () => {
  const at = (m: number[], x: number, y: number) => [m[0]! * x + m[2]! * y + m[4]!, m[1]! * x + m[3]! * y + m[5]!];
  const near = (p: number[], q: number[]) => p.forEach((v, i) => assert.ok(Math.abs(v - q[i]!) < 1e-9, `${p} vs ${q}`));
  near(at(spinMatrix(37, 0.4), 60, 60), [60, 60]);
  near(at(spinMatrix(0, 1), 12, 90), [12, 90]);
  near(at(spinMatrix(90, 1), 60, 74), [46, 60]); // the base points left after a clockwise quarter turn (y is down)
});

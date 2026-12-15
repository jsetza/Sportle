import assert from "node:assert/strict";
import test from "node:test";
import {
  ARENA,
  FRUITS,
  KINDS,
  SCORING,
  SliceReader,
  TUNING,
  addRound,
  cleanCosmetics,
  cleanPoints,
  cleanStats,
  comboX,
  emptyStats,
  planWave,
  posAt,
  resonanceX,
  sweep,
  toArena,
  type KindId,
  type Obj,
  type Slice,
  type Slicer,
} from "../src/shared/slice.ts";
import { addSlicer, newSlice, sliceInput, startSlice, stepSlice, simAt, rematch, endSlice } from "../src/server/slice.ts";
import { createSliceRoom, joinSlicer } from "../src/server/rooms.ts";
import { Particles, clip, halves, ident, shapeFor, volume } from "../src/client/slicemesh.ts";

// ——— helpers: a fake clock, a started round, readings and still targets ———
type Rig = { g: Slice; p: Slicer; now: number; seq: number };
function rig(opts: Parameters<typeof newSlice>[0] = {}, players = 1): Rig & { all: Slicer[] } {
  const g = newSlice({ seed: 1234, ...opts });
  const all = Array.from({ length: players }, (_, i) => addSlicer(g, "p" + i, "P" + i, "right"));
  for (const p of all) {
    p.calibrated = true;
    p.ready = true;
  }
  const r = { g, p: all[0], all, now: 1_000_000, seq: 0 };
  startSlice(g);
  tick(r, TUNING.countdown + 0.05);
  assert.equal(g.phase, "play");
  g.objs = []; // tests place their own targets
  for (const l of g.lanes) l.next = 1e9;
  g.currentUntil = 1e9;
  g.current = 0;
  return r;
}
function tick(r: Rig, seconds: number) {
  const n = Math.round(seconds * 120);
  for (let i = 0; i < n; i++) {
    r.now += 1000 / 120;
    // Keep every phone "connected".
    for (const p of r.g.players) p.lastSeen = r.now;
    stepSlice(r.g, Math.round(r.now));
  }
}
/** A still target at arena (x, y) that stays there (no gravity). */
function place(g: Slice, kind: KindId, x: number, y: number, lane = 0, link = 0, linkN = 3): Obj {
  const o: Obj = { id: g.nextId++, kind, lane, t0: g.s - 0.5, x0: x, y0: y, vx: 0, vy: 0, ax: 0, g: 0, ca: 0, cw: 0, rot: 0, link, linkN: link ? linkN : undefined, state: "fly" };
  g.objs.push(o);
  return o;
}
/** Normalised cursor for an arena point. */
const norm = (x: number, y: number): [number, number] => [x / (ARENA.w * 0.96), (y - ARENA.h / 2) / ((ARENA.h / 2) * 0.96)];
/** Move player p's cursor along arena points, one reading per `ms`, then let the server judge them. */
function drag(r: Rig, p: Slicer, path: [number, number][], ms = 16, w = 0.8) {
  const points = path.map(([x, y], i) => {
    const [nx, ny] = norm(x, y);
    return { t: Math.round(r.now + i * ms), x: nx, y: ny, w };
  });
  // Sent in packets of four, as a phone would.
  for (let i = 0; i < points.length; i += 4) assert.ok(sliceInput(r.g, p, { seq: ++r.seq, points: points.slice(i, i + 4) }, points[Math.min(points.length - 1, i + 3)].t));
  tick(r, (path.length * ms) / 1000 + 0.05);
}
const line = (x0: number, y0: number, x1: number, y1: number, n: number): [number, number][] =>
  Array.from({ length: n }, (_, i) => [x0 + ((x1 - x0) * i) / (n - 1), y0 + ((y1 - y0) * i) / (n - 1)]);

// ——————————————————————————— phone reader ———————————————————————————
function orient(r: SliceReader, alpha: number, beta: number, gamma: number, t: number) {
  r.orientation(alpha, beta, gamma, t);
}
test("calibration: pointing at the TV centre reads 0,0; wrist turns move the cursor proportionally", () => {
  const r = new SliceReader();
  // Remote grip: phone flat-ish, top edge toward the TV (beta ~ 20° up).
  r.filter.abs = { alpha: 30, beta: 20, gamma: 0 };
  assert.ok(r.calibrate());
  assert.equal(r.axis, "top");
  let t = 0;
  for (let i = 0; i < 40; i++) orient(r, 30, 20, 0, (t += 16));
  assert.ok(Math.abs(r.x) < 0.01 && Math.abs(r.y) < 0.01);
  // Turn right 11° (alpha decreases when turning clockwise seen from above).
  for (let i = 0; i < 60; i++) orient(r, 19, 20, 0, (t += 16));
  const rightX = r.x;
  assert.ok(rightX > 0.35 && rightX <= 1, "right turn moves the cursor right: " + rightX);
  // Tilt up 7°.
  for (let i = 0; i < 60; i++) orient(r, 30, 27, 0, (t += 16));
  assert.ok(Math.abs(r.x) < 0.05);
  assert.ok(r.y > 0.3, "tilting up moves the cursor up: " + r.y);
  // Left turn mirrors.
  for (let i = 0; i < 60; i++) orient(r, 41, 20, 0, (t += 16));
  assert.ok(r.x < -0.35);
  // Higher sensitivity: the same turn goes further.
  r.sensitivity = 2;
  for (let i = 0; i < 60; i++) orient(r, 36, 20, 0, (t += 16));
  const hi = r.x;
  r.sensitivity = 1;
  for (let i = 0; i < 60; i++) orient(r, 36, 20, 0, (t += 16));
  assert.ok(Math.abs(hi) > Math.abs(r.x) * 1.6);
});
test("calibration: range learning takes the player's own reach; upright grip uses the phone's back", () => {
  const r = new SliceReader();
  r.filter.abs = { alpha: 0, beta: 10, gamma: 0 };
  r.calibrate();
  r.startRange();
  let t = 0;
  for (const [a, b] of [
    [-12, 10],
    [12, 10],
    [0, 20],
    [0, 1],
  ])
    for (let i = 0; i < 20; i++) orient(r, a, b, 0, (t += 16));
  assert.ok(r.finishRange());
  assert.ok(Math.abs(r.range.left - 12 * 0.88) < 1.2, JSON.stringify(r.range));
  assert.ok(Math.abs(r.range.up - 10 * 0.88) < 1.2);
  // Too little movement: keep the old range.
  r.startRange();
  for (let i = 0; i < 20; i++) orient(r, 0, 10, 0, (t += 16));
  assert.equal(r.finishRange(), false);
  // Held upright (screen facing you, top edge up): the back of the phone points at the TV.
  const u = new SliceReader();
  u.filter.abs = { alpha: 0, beta: 85, gamma: 0 };
  assert.ok(u.calibrate());
  assert.equal(u.axis, "back");
});
test("a stationary phone produces no cursor movement and no slices", () => {
  const reader = new SliceReader();
  reader.filter.abs = { alpha: 10, beta: 15, gamma: 0 };
  reader.calibrate();
  const rr = rig();
  // A fruit flies right through the cursor's resting spot.
  const [cx, cy] = toArena(0, 0);
  const o: Obj = { id: rr.g.nextId++, kind: "sunberry", lane: 0, t0: rr.g.s, x0: cx - 6, y0: cy, vx: 12, vy: 0, ax: 0, g: 0, ca: 0, cw: 0, rot: 0, link: 0, state: "fly" };
  rr.g.objs.push(o);
  let seen = new Set<string>();
  for (let i = 0; i < 90; i++) {
    // Sensor noise of a hand-held but still phone: ±0.3°, tiny gyro rates.
    const n = Math.sin(i * 1.7) * 0.3;
    reader.motion({ x: 0, y: 0, z: 0 }, { alpha: n * 3, beta: n * 2, gamma: n }, rr.now);
    reader.orientation(10 + n, 15 - n, n * 0.5, rr.now);
    seen.add(reader.x.toFixed(4) + "," + reader.y.toFixed(4));
    sliceInput(rr.g, rr.p, { seq: ++rr.seq, points: [{ t: Math.round(rr.now), x: reader.x, y: reader.y, w: reader.intensity }] }, Math.round(rr.now));
    tick(rr, 1 / 60);
  }
  assert.equal(seen.size, 1, "cursor held still by the dead zone: " + [...seen].join(" "));
  assert.equal(rr.p.slices, 0);
  assert.equal(o.state, "fly");
  assert.ok(reader.intensity < 0.05);
});
test("compass jumps with a still gyroscope are absorbed (drift correction), real turns are not", () => {
  const r = new SliceReader();
  r.filter.abs = { alpha: 100, beta: 15, gamma: 0 };
  r.calibrate();
  let t = 0;
  for (let i = 0; i < 10; i++) orient(r, 100, 15, 0, (t += 16));
  orient(r, 140, 15, 0, (t += 16)); // a 40° heading jump while still
  for (let i = 0; i < 30; i++) orient(r, 140, 15, 0, (t += 16));
  assert.ok(Math.abs(r.x) < 0.05, "jump absorbed: " + r.x);
  assert.ok(r.drift >= 39);
  // Pointing far past the edge drags the centre along: coming back reaches the middle again.
  // A real (gyro-confirmed) turn of 60° to the right, well past the edge.
  for (let i = 1; i <= 20; i++) {
    r.motion({ x: 0, y: 0, z: 0 }, { alpha: -187, beta: 0, gamma: 0 }, t + 8);
    orient(r, 140 - i * 3, 15, 0, (t += 16));
  }
  for (let i = 0; i < 20; i++) {
    r.motion({ x: 0, y: 0, z: 0 }, { alpha: 0, beta: 0, gamma: 0 }, t + 8);
    orient(r, 80, 15, 0, (t += 16));
  }
  assert.equal(r.x, 1);
  for (let i = 1; i <= 11; i++) {
    r.motion({ x: 0, y: 0, z: 0 }, { alpha: 125, beta: 0, gamma: 0 }, t + 8);
    orient(r, 80 + i * 2, 15, 0, (t += 16));
  }
  for (let i = 0; i < 60; i++) orient(r, 102, 15, 0, (t += 16));
  assert.ok(Math.abs(r.x) < 0.3, "back near the middle after an over-reach: " + r.x);
});

// ——————————————————————————— collision ———————————————————————————
test("horizontal, vertical and diagonal slices cut along the real blade direction", () => {
  for (const [name, path, dir] of [
    ["horizontal", line(-3, 4.5, 3, 4.5, 12), [1, 0]],
    ["vertical", line(0, 7.5, 0, 1.5, 12), [0, -1]],
    ["diagonal", line(-3, 1.5, 3, 7.5, 12), [Math.SQRT1_2, Math.SQRT1_2]],
  ] as const) {
    const r = rig();
    const o = place(r.g, "sunberry", 0, 4.5);
    drag(r, r.p, path as unknown as [number, number][]);
    assert.equal(o.state, "cut", name);
    assert.ok(Math.abs(o.dx! - dir[0]) < 0.02 && Math.abs(o.dy! - dir[1]) < 0.02, name + " direction " + o.dx + "," + o.dy);
    assert.equal(r.p.slices, 1);
    assert.equal(r.p.score, SCORING.slice + SCORING.core, name + " through the middle = slice + core");
  }
});
test("fast swept hits: a slice faster than the reading rate still cuts what it passed", () => {
  const r = rig();
  const a = place(r.g, "sunberry", -2, 4.5),
    b = place(r.g, "prism", 2, 4.5);
  // Two readings 33 ms apart, from one side of the arena to the other: neither reading is near.
  drag(r, r.p, [
    [-7, 4.5],
    [7, 4.5],
  ], 33);
  assert.equal(a.state, "cut");
  assert.equal(b.state, "cut");
  // A fast object crossing a slowly-moving cursor between readings is caught too.
  const r2 = rig();
  const fast: Obj = { id: r2.g.nextId++, kind: "sunberry", lane: 0, t0: r2.g.s, x0: 0, y0: -1, vx: 0, vy: 40, ax: 0, g: 0, ca: 0, cw: 0, rot: 0, link: 0, state: "fly" };
  r2.g.objs.push(fast);
  // Object passes y = 4.5 at about 0.14 s; the cursor sweeps right across x = 0 slowly meanwhile.
  drag(r2, r2.p, line(-0.6, 4.5, 0.6, 4.5, 12), 25);
  assert.equal(fast.state, "cut");
});
test("a cursor too slow to slice, or a jump between readings, cuts nothing", () => {
  const r = rig();
  const o = place(r.g, "sunberry", 0, 4.5);
  drag(r, r.p, line(-1, 4.5, 1, 4.5, 60), 33); // 2 m over 2 s = 1 m/s
  assert.equal(o.state, "fly");
  // A jump: readings 33 ms apart but 3 arena-widths/s faster than any wrist (lost readings).
  const r2 = rig();
  const o2 = place(r2.g, "sunberry", 0, 4.5);
  drag(r2, r2.p, [
    [-7.5, 4.5],
    [7.5, 4.5],
  ], 10);
  assert.equal(o2.state, "fly");
});
test("splitting: Twinseed splits into two twinlets, Starpod bursts into five star bits", () => {
  const r = rig();
  const t = place(r.g, "twinseed", -2, 4.5),
    s = place(r.g, "starpod", 2, 4.5);
  drag(r, r.p, line(-4, 4.5, 4, 4.5, 14));
  assert.equal(t.state, "cut");
  assert.equal(s.state, "cut");
  const kids = r.g.objs.filter((o) => o.state === "fly");
  // The pieces are real objects (the same sweep can catch them, which pays as a slice).
  const all = r.g.objs;
  void kids;
  assert.equal(all.filter((o) => o.kind === "twinlet").length, 2);
  assert.equal(all.filter((o) => o.kind === "starbit").length, 5);
  // The twinlets fly apart across the blade.
  const [a, b] = all.filter((o) => o.kind === "twinlet");
  assert.ok(Math.sign(a.vx) !== Math.sign(b.vx));
});
test("objects never just disappear: uncut fruit falls away and counts as a drop", () => {
  const r = rig({ mode: "survival" });
  const o: Obj = { id: r.g.nextId++, kind: "sunberry", lane: 0, t0: r.g.s, x0: 0, y0: 3, vx: 0, vy: 0, ax: 0, g: 9, ca: 0, cw: 0, rot: 0, link: 0, state: "fly" };
  r.g.objs.push(o);
  tick(r, 0.3);
  assert.ok(r.g.objs.includes(o), "still falling on screen");
  tick(r, 1.5);
  assert.equal(o.state, "out");
  assert.equal(r.p.drops, 1);
  assert.equal(r.p.shields, SCORING.shields - 1);
});

// ——————————————————————————— scoring ———————————————————————————
test("scoring table: 3 / 5 / 8 objects in one continuous slice pay 2× / 3× / 5×", () => {
  assert.equal(comboX(2), 1);
  assert.equal(comboX(3), 2);
  assert.equal(comboX(5), 3);
  assert.equal(comboX(8), 5);
  for (const n of [3, 5, 8]) {
    const r = rig();
    // A row of n sunberries, cut just off-core so each is a plain 10.
    for (let i = 0; i < n; i++) place(r.g, "sunberry", -6 + (12 * i) / (n - 1 || 1), 4.5);
    drag(r, r.p, line(-7, 4.5 + 0.3, 7, 4.5 + 0.3, 30));
    tick(r, 0.4); // the stroke ends
    assert.equal(r.p.slices, n);
    // Resonance builds along the row (all gold): sum of 10 × multiplier per slice, then × combo.
    let base = 0;
    for (let i = 1; i <= n; i++) base += Math.round(SCORING.slice * resonanceX(i));
    assert.equal(r.p.score, base * comboX(n) + (n >= SCORING.streakEvery ? SCORING.streakBonus : 0), "n=" + n);
    assert.equal(r.p.topCombo, n);
  }
});
test("colour resonance raises the multiplier; a different colour starts again", () => {
  assert.equal(resonanceX(1), 1);
  assert.equal(resonanceX(2), 1 + SCORING.resonanceStep);
  assert.equal(resonanceX(99), SCORING.resonanceMax);
  const r = rig();
  place(r.g, "sunberry", -3, 4.8);
  place(r.g, "sunberry", 3, 4.8);
  drag(r, r.p, line(-5, 4.5, 5, 4.5, 16)); // two gold
  tick(r, 0.4);
  assert.equal(r.p.run, 2);
  place(r.g, "moonmelon", 0, 4.8); // blue: resets the run
  drag(r, r.p, line(-2, 4.5, 2, 4.5, 8));
  assert.equal(r.p.run, 1);
  assert.equal(r.p.mult, 1);
});
test("precision cores, rare objects and energy chains pay their bonuses", () => {
  const r = rig();
  place(r.g, "golden", 0, 4.5);
  drag(r, r.p, line(-2, 4.5, 2, 4.5, 8));
  tick(r, 0.4);
  assert.equal(r.p.rares, 1);
  assert.equal(r.p.cores, 1);
  assert.equal(r.p.score, SCORING.rare + SCORING.core);
  assert.ok(r.g.slowUntil > 0, "rare objects slow time a little");
  // Chain of three: all in one motion = chain bonus; in two motions = broken.
  const c = rig();
  for (const x of [-3, 0, 3]) place(c.g, "prism", x, 4.5, 0, 7);
  drag(c, c.p, line(-5, 4.8, 5, 4.8, 20));
  assert.equal(c.p.chains, 1);
  assert.ok(c.g.events.some((e) => e.type === "chain" && e.pts === SCORING.chain * 3));
  const b = rig();
  for (const x of [-3, 0, 3]) place(b.g, "prism", x, 4.5, 0, 9);
  drag(b, b.p, line(-5, 4.8, -1.5, 4.8, 8));
  tick(b, 0.5);
  drag(b, b.p, line(-1, 4.8, 5, 4.8, 12));
  assert.equal(b.p.chains, 0);
  assert.ok(b.g.events.some((e) => e.type === "chainbreak"));
});
test("hazards cost points and reset the multiplier; each kind has its own effect", () => {
  const r = rig();
  place(r.g, "sunberry", -3, 4.8);
  place(r.g, "sunberry", 0, 4.8);
  drag(r, r.p, line(-5, 4.5, 1.5, 4.5, 12));
  tick(r, 0.4);
  r.p.score += 500;
  const before = r.p.score;
  assert.ok(r.p.mult > 1);
  place(r.g, "reactor", 3, 4.5);
  drag(r, r.p, line(2, 4.5, 4.5, 4.5, 8));
  assert.equal(r.p.score, before - SCORING.hazard.reactor);
  assert.equal(r.p.mult, 1);
  assert.equal(r.p.hazards, 1);
  // Electric sphere: the slicer is stunned (cuts nothing) for a moment.
  place(r.g, "sphere", 0, 2);
  drag(r, r.p, line(-1.5, 2, 1.5, 2, 8));
  const s = place(r.g, "sunberry", 0, 6);
  drag(r, r.p, line(-1.5, 6, 1.5, 6, 6));
  assert.equal(s.state, "fly", "stunned");
  tick(r, TUNING.stunTime);
  drag(r, r.p, line(1.5, 6, -1.5, 6, 8));
  assert.equal(s.state, "cut");
  // Parasite drains the overcharge meter.
  r.p.overcharge = 0.8;
  place(r.g, "parasite", 0, 3);
  drag(r, r.p, line(-1.5, 3, 1.5, 3, 8));
  assert.equal(r.p.overcharge, 0);
  // Score never goes below zero; Relaxed has no penalties.
  const k = rig({ mode: "relaxed" });
  place(k.g, "corrupt", 0, 4.5);
  drag(k, k.p, line(-2, 4.5, 2, 4.5, 8));
  assert.equal(k.p.score, 0);
  // Survival: cutting a reactor cell costs a shield.
  const v = rig({ mode: "survival" });
  place(v.g, "reactor", 0, 4.5);
  drag(v, v.p, line(-2, 4.5, 2, 4.5, 8));
  assert.equal(v.p.shields, SCORING.shields - 1);
});
test("a Moonmelon needs a firm slice; a soft one glances off and keeps flying", () => {
  const r = rig();
  const m = place(r.g, "moonmelon", 0, 4.5);
  drag(r, r.p, line(-2, 4.5, 2, 4.5, 8), 16, 0.05);
  assert.equal(m.state, "fly");
  assert.ok(r.g.events.some((e) => e.type === "glance"));
  const [x, y] = posAt(m, r.g.s);
  drag(r, r.p, line(x - 2.5, y, x + 2.5, y, 8), 16, 0.9);
  assert.equal(m.state, "cut");
});
test("overcharge: a full meter adds a mirrored trail that cuts on the other side", () => {
  const r = rig();
  r.p.overcharge = 0.99;
  place(r.g, "volt", -3, 4.5);
  drag(r, r.p, line(-4, 4.5, -2, 4.5, 6));
  assert.ok(r.p.overUntil > r.g.s);
  const mirror = place(r.g, "sunberry", 3, 6);
  drag(r, r.p, line(-4, 6, -2, 6, 6));
  assert.equal(mirror.state, "cut", "cut by the mirrored trail");
});

// ——————————————————————————— input validation ———————————————————————————
test("input validation: malformed, out-of-range, replayed and stale readings are refused", () => {
  const now = 5_000_000;
  assert.equal(cleanPoints("x", now), null);
  assert.equal(cleanPoints([{ t: now, x: NaN, y: 0 }], now), null);
  assert.equal(cleanPoints([{ t: now, x: 2, y: 0 }], now), null);
  assert.equal(cleanPoints(new Array(TUNING.maxPoints + 1).fill({ t: now, x: 0, y: 0 }), now), null);
  assert.equal(cleanPoints([{ t: now, x: 0, y: 0 }, { t: now - 5, x: 0, y: 0 }], now), null, "time must increase");
  assert.deepEqual(cleanPoints([{ t: now - 10_000, x: 0, y: 0 }], now), [], "stale readings dropped");
  assert.deepEqual(cleanPoints([{ t: now + 10_000, x: 0, y: 0 }], now), [], "future readings dropped");
  assert.equal(cleanPoints([{ t: now, x: 0.5, y: -0.5, w: 7 }], now)![0].w, 1);
  const r = rig();
  assert.ok(sliceInput(r.g, r.p, { seq: 5, points: [] }, r.now));
  assert.equal(sliceInput(r.g, r.p, { seq: 5, points: [] }, r.now), false, "replayed sequence");
  assert.equal(sliceInput(r.g, r.p, { seq: 4, points: [] }, r.now), false);
  assert.equal(sliceInput(r.g, r.p, { seq: "6", points: [] }, r.now), false);
  // Cosmetics the player hasn't unlocked fall back to the defaults.
  sliceInput(r.g, r.p, { seq: 6, points: [], cos: { trail: "gold", effect: "nope" } }, r.now);
  assert.equal(r.p.cos.trail, "aurora");
  assert.equal(r.p.cos.effect, "spark");
  assert.equal(cleanCosmetics({ trail: "gold" }, ["eightfold"]).trail, "gold");
});
test("server clock: readings are judged at their own timestamps, through slow motion", () => {
  const r = rig();
  const at = r.now;
  const s = r.g.s;
  tick(r, 0.5);
  assert.ok(Math.abs(simAt(r.g, at) - s) < 0.01);
  r.g.slowUntil = r.now + 400;
  const t0 = r.now,
    s0 = r.g.s;
  tick(r, 0.3);
  assert.ok(Math.abs(simAt(r.g, t0 + 200) - (s0 + 0.2 * TUNING.slowScale)) < 0.02);
});

// ——————————————————————————— patterns, modes, multiplayer ———————————————————————————
test("patterns are seeded: the same seed gives the same waves", () => {
  const a = planWave(99, "harvest", 10, 1, 1, 0),
    b = planWave(99, "harvest", 10, 1, 1, 0);
  assert.deepEqual(a, b);
  const c = planWave(100, "harvest", 10, 1, 1, 0);
  assert.notDeepEqual(a.wave.spawns, c.wave.spawns);
  // Relaxed and the lobby never launch hazards.
  let seed = 7;
  for (let i = 0; i < 300; i++) {
    const w = planWave(seed, "relaxed", i, 1, 1, 0);
    seed = w.seed;
    assert.ok(w.wave.spawns.every((s) => !KINDS[s.kind].hazard));
  }
  // Every launched fruit comes down inside the arena (gravity current allowed for).
  seed = 3;
  for (let i = 0; i < 200; i++) {
    const w = planWave(seed, "harvest", i, 1.2, 1, i % 2 ? 1.6 : -1.6);
    seed = w.seed;
    for (const s of w.wave.spawns) {
      const flight = (2 * s.vy) / s.g;
      const o = { ...s, id: 0, lane: 0, state: "fly" } as Obj;
      const [x] = posAt(o, s.t0 + flight);
      assert.ok(Math.abs(x) < ARENA.w, s.kind + " lands at " + x);
    }
  }
});
test("multiplayer sync: split screen gives every player identical patterns, shared screen one arena", () => {
  const g = newSlice({ seed: 42, layout: "split" });
  for (const id of ["a", "b", "c"]) {
    const p = addSlicer(g, id, id, "right");
    p.calibrated = p.ready = true;
  }
  startSlice(g);
  let now = 2_000_000;
  const seen: Map<number, string>[] = [new Map(), new Map(), new Map()];
  for (let i = 0; i < 120 * 12; i++) {
    now += 1000 / 120;
    for (const p of g.players) p.lastSeen = now;
    stepSlice(g, Math.round(now));
    for (const o of g.objs) if (!o.practice) seen[o.lane].set(o.id, [o.kind, o.t0.toFixed(4), o.x0.toFixed(3), o.vy.toFixed(3)].join());
  }
  assert.deepEqual(new Set(g.players.map((p) => p.lane)), new Set([0, 1, 2]));
  const by = (lane: number) => [...seen[lane].values()];
  assert.ok(by(0).length > 8, "spawned " + by(0).length);
  assert.deepEqual(by(0), by(1));
  assert.deepEqual(by(1), by(2));
  // Shared: one lane, everyone slices the same objects; the first to reach one cuts it.
  const r = rig({ layout: "shared" }, 2);
  const o = place(r.g, "sunberry", 0, 4.5);
  drag(r, r.all[1], line(-2, 4.5, 2, 4.5, 8));
  drag(r, r.all[0], line(-2, 4.5, 2, 4.5, 8));
  assert.equal(o.by, "p1");
  assert.equal(r.all[0].slices, 0);
  assert.equal(r.all[1].slices, 1);
});
test("modes: Harvest ends on time with a ranking; Survival ends when shields run out; rematch reseeds", () => {
  const r = rig({ mode: "harvest", duration: 20 }, 2);
  r.all[1].score = 50;
  tick(r, 20.1);
  assert.equal(r.g.phase, "over");
  assert.deepEqual(r.g.ranking, ["p1", "p0"]);
  assert.ok(r.all[0].stats.badges.includes("first"));
  const seed = r.g.seed;
  assert.ok(rematch(r.g));
  assert.notEqual(r.g.seed, seed);
  const v = rig({ mode: "survival" });
  v.p.shields = 1;
  v.g.objs.push({ id: v.g.nextId++, kind: "sunberry", lane: 0, t0: v.g.s, x0: 0, y0: 2, vx: 0, vy: 0, ax: 0, g: 9, ca: 0, cw: 0, rot: 0, link: 0, state: "fly" });
  tick(v, 2);
  assert.equal(v.g.phase, "over");
  // Co-op: a team target.
  const c = rig({ coop: true, duration: 20 }, 2);
  assert.ok(c.g.target > 0);
  c.all[0].score = c.g.target;
  endSlice(c.g);
  assert.match(c.g.message, /Team target/);
  assert.ok(c.all[1].stats.badges.includes("team"));
});
test("a round plays itself out from real seeded waves: slices land, scores stay consistent", () => {
  const r = rig({ mode: "harvest", duration: 30 });
  r.g.lanes[0].next = r.g.s;
  r.g.currentUntil = r.g.s;
  // Sweep back and forth across the arena like a lively player.
  let x = -0.9,
    dir = 1;
  while (r.g.phase === "play") {
    const pts = [];
    for (let i = 0; i < 2; i++) {
      x += dir * 0.09;
      if (Math.abs(x) > 0.9) dir = -dir;
      pts.push({ t: Math.round(r.now + i * 16), x, y: Math.sin(r.now / 300) * 0.6, w: 0.7 });
    }
    sliceInput(r.g, r.p, { seq: ++r.seq, points: pts }, Math.round(r.now + 16));
    tick(r, 1 / 30);
  }
  assert.ok(r.p.slices > 10, "slices " + r.p.slices);
  assert.ok(r.p.score > 0);
  const events = r.g.events.map((e) => e.n);
  assert.deepEqual(events, [...events].sort((a, b) => a - b));
});
test("progression: rounds add up into stats and badges; stored stats are cleaned", () => {
  const s = emptyStats();
  const fresh = addRound(s, { mode: "harvest", score: 1200, slices: 120, cores: 12, rares: 1, chains: 3, hazards: 0, drops: 4, topCombo: 8, time: 90, coopWin: false });
  for (const b of ["first", "centurion", "eightfold", "cores", "chain", "bloom", "clean"]) assert.ok(fresh.includes(b), b);
  assert.equal(s.best.harvest, 1200);
  assert.deepEqual(addRound(s, { mode: "harvest", score: 10, slices: 1, cores: 0, rares: 0, chains: 0, hazards: 1, drops: 0, topCombo: 1, time: 90, coopWin: false }), []);
  assert.equal(s.best.harvest, 1200);
  const c = cleanStats({ games: -4, totalSlices: "9", badges: ["first", "bogus"], best: { harvest: 5, nope: 3 } });
  assert.equal(c.games, 0);
  assert.equal(c.totalSlices, 0);
  assert.deepEqual(c.badges, ["first"]);
  assert.deepEqual(c.best, { harvest: 5 });
});
test("sweep: an object's own path is followed between readings (spiral and gravity)", () => {
  const o: Obj = { id: 1, kind: "spiral", lane: 0, t0: 0, x0: 0, y0: 0, vx: 1, vy: 8, ax: 0.5, g: 9, ca: 0.8, cw: 3, rot: 0, link: 0, state: "fly" };
  const [x, y] = posAt(o, 0.5);
  // A short blade right through where it is at 0.5 s, during 0.49..0.51 s.
  assert.ok(sweep(o, x - 1, y, x + 1, y, 0.49, 0.51));
  // The same blade at 0.1 s misses: it was elsewhere then.
  assert.equal(sweep(o, x - 1, y, x + 1, y, 0.09, 0.11), null);
});

// ——————————————————————————— client geometry and effects (DOM-free) ———————————————————————————
test("mesh slicing: a cut along the real blade plane keeps the volume and caps both halves", () => {
  for (const kind of FRUITS) {
    const body = shapeFor(kind).body;
    const v = volume(body);
    assert.ok(v > 0, kind);
    // A diagonal blade through the middle, a little off centre.
    const n: [number, number, number] = [-Math.SQRT1_2, Math.SQRT1_2, 0];
    const [front, back] = clip(body, n, 0.05, [1, 1, 1]);
    assert.ok(front && back, kind + " splits in two");
    assert.ok(Math.abs(volume(front) + volume(back) - v) < v * 1e-6, kind + " volume preserved");
    assert.ok(front.faces.some((f) => f.cap) && back.faces.some((f) => f.cap), kind + " cut faces are capped");
  }
  // A blade that misses leaves the body whole on one side.
  const [a, b] = clip(shapeFor("sunberry").body, [1, 0, 0], 50, [1, 1, 1]);
  assert.ok((a === null) !== (b === null));
  // halves(): two pieces that separate, never vanishing.
  const ps = halves("moonmelon", [0, 4, 0], [0, 2, 0], ident(), [0, 4], [1, 0], 1);
  assert.equal(ps.length, 2);
  const sep = ps[0].vel.map((v, i) => v - ps[1].vel[i]);
  assert.ok(Math.hypot(...sep) > 0.5, "halves fly apart");
});
test("heavy particle load: the pool never grows past its cap, and everything expires", () => {
  const p = new Particles(500);
  for (let i = 0; i < 20000; i++) p.spawn(0, 0, 0, Math.cos(i), Math.sin(i), 0, 1 + (i % 7) * 0.1, 0.1, [1, 0.5, 0.2], i % 5);
  assert.equal(p.n, 500);
  p.limit = 120; // low quality: fewer live particles
  for (let i = 0; i < 1000; i++) p.spawn(0, 0, 0, 0, 0, 0, 1, 0.1, [1, 1, 1]);
  assert.ok(p.n <= 500);
  for (let i = 0; i < 300; i++) p.step(1 / 60);
  assert.equal(p.n, 0, "every particle expires");
});
test("rooms: phones join up to four, rejoin keeps the seat and score, quiet phones read as away", () => {
  const r = createSliceRoom({ mode: "harvest" }, 77);
  joinSlicer(r, "Ana", "right", undefined);
  const b = joinSlicer(r, "Ben", "left", undefined);
  joinSlicer(r, "Cy", "right", undefined);
  joinSlicer(r, "Di", "right", undefined);
  assert.throws(() => joinSlicer(r, "Ed", "right", undefined), /full/);
  const g = r.slice!;
  assert.deepEqual(
    g.players.map((p) => p.seat),
    [0, 1, 2, 3],
  );
  b.player.score = 140;
  // Ben's phone goes quiet: away after 4 s.
  const now = Date.now() + 5000;
  for (const p of g.players) if (p !== b.player) p.lastSeen = now;
  stepSlice(g, now);
  assert.equal(b.player.connected, false);
  // Rejoin with the saved credential: same player, seat and score.
  const again = joinSlicer(r, "Ben", "left", b.credential);
  assert.equal(again.player.id, b.player.id);
  assert.equal(again.player.seat, 1);
  assert.equal(again.player.score, 140);
  assert.equal(again.player.connected, true);
  assert.equal(g.players.length, 4);
  // A made-up credential is refused.
  assert.throws(() => joinSlicer(r, "Ben", "left", "nope"), /expired/);
});
test("everyone disconnected mid-round pauses the round; a phone coming back resumes it", () => {
  const r = rig({}, 2);
  const t = r.now + 5000;
  stepSlice(r.g, t);
  assert.equal(r.g.paused, true);
  assert.match(r.g.message, /reconnect/);
  r.all[1].lastSeen = t + 10;
  stepSlice(r.g, t + 10);
  assert.equal(r.g.paused, false);
});

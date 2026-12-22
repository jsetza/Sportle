import test from "node:test";
import assert from "node:assert/strict";
import {
  TUNING as C,
  RACE_COURSES,
  buildCourse,
  newBoat,
  placeBoat,
  stepBoat,
  checkGates,
  addStroke,
  locate,
  flowAt,
  StrokeReader,
  swipeStroke,
  type Boat,
  type RawStroke,
} from "../src/shared/rowing.ts";
import { newRowing, addPaddler, rowingInput, startRowing, stepRowing, canStart, disconnect } from "../src/server/rowing.ts";
import { createRowingRoom, joinRowing } from "../src/server/rooms.ts";

// ——— Synthetic phone (tests only) ———
// Held sideways like a paddle shaft, screen facing the player. The shaft is the phone's long (y)
// axis. `tilt` > 0 dips the +y end. A sweep turns the whole phone around the vertical.
type Sample = { beta: number; gamma: number; ra: number; rb: number; rg: number; t: number };
function pose(tilt: number, yaw: number, t: number, flip = 1): Sample {
  const th = (tilt * Math.PI) / 180;
  // World up in the phone's frame: (cos th, -sin th, 0) → beta = -tilt, gamma = -90.
  const up = [Math.cos(th), -Math.sin(th), 0];
  return { beta: -tilt, gamma: -90, ra: flip * yaw * up[2], rb: flip * yaw * up[0], rg: flip * yaw * up[1], t };
}
/** A stroke: dip `end` (+1 the +y end, −1 the other) and sweep at `peak` °/s for `dur` s. */
function strokeSamples(end: number, sweep: number, peak: number, hz: number, t0 = 0, dur = 0.5, flip = 1, dip = 24) {
  const out: Sample[] = [],
    dt = 1000 / hz;
  for (let t = 0; t <= dur * 1000 + 300; t += dt) {
    const a = t / 1000;
    const tilt = end * dip * Math.min(1, a / 0.08) * (a > dur + 0.1 ? Math.max(0, 1 - (a - dur - 0.1) / 0.1) : 1);
    const yaw = a < 0.04 || a > dur + 0.04 ? 0 : sweep * peak * Math.sin((Math.PI * (a - 0.04)) / dur);
    out.push(pose(tilt, yaw, t0 + t, flip));
  }
  return out;
}
function feed(r: StrokeReader, samples: Sample[]) {
  const got: RawStroke[] = [];
  for (const s of samples) {
    r.orientation(s.beta, s.gamma);
    const done = r.sample(s.ra, s.rb, s.rg, s.t);
    if (done) got.push(done);
  }
  return got;
}
function reader() {
  const r = new StrokeReader();
  r.guessSides(90);
  feed(r, [pose(0, 0, 0), pose(0, 0, 20)]);
  assert.ok(r.level());
  return r;
}

test("Rowing · reader: left and right, forward and back", () => {
  const r = reader();
  // Left forward: +y end dipped (left at 90°), swept counter-clockwise (+).
  const [lf] = feed(r, strokeSamples(1, 1, 220, 60, 100));
  assert.deepEqual([r.read(lf).side, r.read(lf).back], [-1, false]);
  const [rf] = feed(r, strokeSamples(-1, -1, 220, 60, 2000));
  assert.deepEqual([r.read(rf).side, r.read(rf).back], [1, false]);
  const [lb] = feed(r, strokeSamples(1, -1, 220, 60, 4000));
  assert.deepEqual([r.read(lb).side, r.read(lb).back], [-1, true]);
  const [rb] = feed(r, strokeSamples(-1, 1, 220, 60, 6000));
  assert.deepEqual([r.read(rb).side, r.read(rb).back], [1, true]);
});
test("Rowing · reader: power from gentle to strong, same at 60 and 120 Hz", () => {
  const powers = [90, 160, 260].map((peak) => {
    const r = reader();
    const [s] = feed(r, strokeSamples(1, 1, peak, 60, 100));
    return r.read(s).power;
  });
  assert.ok(powers[0] < 0.45 && powers[2] > 0.85, String(powers));
  assert.ok(powers[0] < powers[1] && powers[1] < powers[2]);
  for (const peak of [100, 200, 300]) {
    const a = reader(),
      b = reader();
    const [sa] = feed(a, strokeSamples(-1, -1, peak, 60, 100));
    const [sb] = feed(b, strokeSamples(-1, -1, peak, 120, 100));
    assert.equal(a.read(sa).side, b.read(sb).side);
    assert.ok(Math.abs(a.read(sa).power - b.read(sb).power) < 0.06, peak + ": " + a.read(sa).power + " vs " + b.read(sb).power);
  }
});
test("Rowing · reader: a level twist, a shaky hold and noise read as nothing", () => {
  const r = reader();
  // Twisting the level shaft back and forth fast: no dipped end, no stroke.
  const twist: Sample[] = [];
  for (let t = 0; t < 3000; t += 16) twist.push(pose(2 * Math.sin(t / 300), 300 * Math.sin(t / 120), 100 + t));
  assert.equal(feed(r, twist).length, 0);
  // Held roughly level with sensor noise for 5 s.
  let seed = 3;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 - 0.5);
  const noise: Sample[] = [];
  for (let t = 0; t < 5000; t += 16) noise.push(pose(rnd() * 6, rnd() * 40, 4000 + t));
  assert.equal(feed(r, noise).length, 0);
  assert.equal(r.rudder, 0);
});
test("Rowing · reader: a dipped, still shaft is the rudder on that side", () => {
  const r = reader();
  const hold: Sample[] = [];
  for (let t = 0; t <= 800; t += 16) hold.push(pose(Math.min(26, t / 4), 0, 100 + t));
  feed(r, hold);
  assert.ok(r.rudder < -0.4, "left rudder " + r.rudder);
  feed(r, [pose(0, 0, 1000), pose(0, 0, 1100), pose(0, 0, 1200)]);
  assert.equal(r.rudder, 0);
  const right: Sample[] = [];
  for (let t = 0; t <= 800; t += 16) right.push(pose(-Math.min(30, t / 4), 3, 2000 + t));
  feed(r, right);
  assert.ok(r.rudder > 0.4, "right rudder " + r.rudder);
});
test("Rowing · calibration learns the sides and the gyroscope's turn on any grip", () => {
  // Phone turned the other way round (+y end on the right) on a browser whose gyro reads backwards.
  const r = new StrokeReader();
  r.guessSides(90);
  feed(r, [pose(0, 0, 0), pose(0, 0, 20)]);
  r.level();
  const [left] = feed(r, strokeSamples(-1, 1, 250, 60, 100, 0.5, -1));
  r.learnLeft(left);
  const [wrong] = feed(r, strokeSamples(-1, 1, 250, 60, 2000, 0.5, -1));
  assert.match(r.learnRight(wrong, left), /same end/);
  const [right] = feed(r, strokeSamples(1, -1, 230, 60, 4000, 0.5, -1));
  assert.equal(r.learnRight(right, left), "");
  const [a] = feed(r, strokeSamples(-1, 1, 240, 60, 6000, 0.5, -1));
  const [b] = feed(r, strokeSamples(1, -1, 240, 60, 8000, 0.5, -1));
  assert.deepEqual([r.read(a).side, r.read(a).back, r.read(b).side, r.read(b).back], [-1, false, 1, false]);
  assert.ok(r.read(a).power > 0.85, "a calibrated strong stroke is near full power");
  // Touch pad swipes.
  assert.deepEqual(swipeStroke(-1, 0.5, 200)?.side, -1);
  assert.equal(swipeStroke(1, -0.5, 200)?.back, true);
  assert.equal(swipeStroke(1, 0.02, 200), null);
});

// ——— Physics ———
function sim(b: Boat, course: string, seconds: number, each?: (t: number) => void) {
  const c = buildCourse(course);
  const events: string[] = [];
  const hooks = { event: (k: string, _b: Boat, _x: number, _y: number, _z: number, _s: number, _p: number, text?: string) => events.push(k + (text ? ":" + text : "")) };
  let t = 0;
  for (; t < seconds; t += C.dt) {
    each?.(t);
    const { s0 } = stepBoat(c, b, t, C.dt, hooks);
    checkGates(c, b, s0, hooks);
  }
  return events;
}
const speed = (b: Boat) => b.rx * Math.cos(b.h) + b.rz * Math.sin(b.h);
test("Rowing · physics: alternating strokes go straight and fast, one side turns away from it", () => {
  const c = buildCourse("lab");
  const drift = newBoat("d", "kayak", 0, "D", ["d"], false);
  placeBoat(c, drift, 2, 0);
  sim(drift, "lab", 4);
  const row = newBoat("r", "kayak", 0, "R", ["r"], false);
  placeBoat(c, row, 2, 0);
  let n = 0;
  sim(row, "lab", 4, (t) => {
    if (t >= n * 0.6) addStroke(row, 0, n++ % 2 ? 1 : -1, 1, false, t);
  });
  assert.ok(Math.abs(row.h - c.h[2]) < 0.15, "straight: " + row.h);
  assert.ok(row.s - drift.s > 8, "paddling beats drifting: " + row.s + " vs " + drift.s);
  assert.ok(row.rhythm > 0.4, "steady alternation builds rhythm " + row.rhythm);
  for (const side of [-1, 1]) {
    const b = newBoat("t", "kayak", 0, "T", ["t"], false);
    placeBoat(c, b, 2, 0);
    const h0 = b.h;
    let k = 0;
    sim(b, "lab", 2.5, (t) => {
      if (t >= k * 0.6) (k++, addStroke(b, 0, side, 1, false, t));
    });
    // A left stroke swings the bow right (heading up), a right stroke swings it left.
    assert.ok(Math.sign(b.h - h0) === -side && Math.abs(b.h - h0) > 0.35, side + ": " + (b.h - h0));
    assert.ok(b.rhythm < 0.2, "same-side strokes build no rhythm");
  }
});
test("Rowing · physics: back-paddle brakes and turns toward its side; the rudder turns toward its side", () => {
  const c = buildCourse("lab");
  const make = () => {
    const b = newBoat("x", "kayak", 0, "X", ["x"], false);
    placeBoat(c, b, 2, 0);
    b.rx = Math.cos(b.h) * 3.5;
    b.rz = Math.sin(b.h) * 3.5;
    return b;
  };
  const glide = make();
  sim(glide, "lab", 1.2);
  const brake = make();
  const h0 = brake.h;
  sim(brake, "lab", 1.2, (t) => {
    if (t === 0 || Math.abs(t - 0.5) < C.dt / 2) addStroke(brake, 0, -1, 1, true, t);
  });
  assert.ok(speed(brake) < speed(glide) - 1.2, speed(brake) + " vs " + speed(glide));
  assert.ok(brake.h - h0 < -0.2, "left back-paddle turns left");
  for (const side of [-1, 1]) {
    const b = make();
    sim(b, "lab", 1, () => (b.seats[0].rudder = side * 0.8));
    assert.ok(Math.sign(b.h - h0) === side && Math.abs(b.h - h0) > 0.3, "rudder " + side + ": " + (b.h - h0));
    assert.ok(speed(b) < speed(glide), "the rudder drags");
  }
});
test("Rowing · physics: banks and rocks bounce, never let a boat through", () => {
  const c = buildCourse("willow");
  const b = newBoat("b", "kayak", 0, "B", ["b"], false);
  placeBoat(c, b, 20, 0);
  b.h += 1.35;
  b.rx = Math.cos(b.h) * 6;
  b.rz = Math.sin(b.h) * 6;
  const ev = sim(b, "willow", 4);
  assert.ok(ev.includes("bump"));
  assert.ok(Math.abs(b.off) <= c.w[b.i] / 2 - C.halfBeam + 0.05);
  const rock = c.rockAt[0];
  const r = newBoat("r", "kayak", 0, "R", ["r"], false);
  placeBoat(c, r, rock.s - 12, rock.off);
  r.rx = Math.cos(r.h) * 4;
  r.rz = Math.sin(r.h) * 4;
  let inside = false;
  const ev2 = sim(r, "willow", 4, () => {
    if (Math.hypot(r.x - rock.x, r.z - rock.z) < rock.r + C.halfBeam - 0.05) inside = true;
  });
  assert.ok(ev2.includes("rock"), ev2.join());
  assert.ok(!inside);
});
test("Rowing · physics: drops fly, then a straight landing boosts and a sideways one splashes", () => {
  const c = buildCourse("cedar");
  const [ds, height] = c.drops[0];
  const straight = newBoat("s", "kayak", 0, "S", ["s"], false);
  placeBoat(c, straight, ds - 8, 0);
  straight.rx = Math.cos(straight.h) * 4;
  straight.rz = Math.sin(straight.h) * 4;
  let flew = false;
  const ev = sim(straight, "cedar", 4, () => (flew ||= straight.air));
  assert.ok(flew && ev.some((e) => e.startsWith("drop")), ev.join());
  assert.ok(straight.y < -height + 0.2 - C.slope * straight.s + 0.01);
  const side = newBoat("x", "kayak", 0, "X", ["x"], false);
  placeBoat(c, side, ds - 3, 0);
  side.h += 1.1;
  side.rx = Math.cos(c.h[ds]) * 4;
  side.rz = Math.sin(c.h[ds]) * 4;
  const ev2 = sim(side, "cedar", 3);
  assert.ok(ev2.some((e) => e.startsWith("splash")), ev2.join());
});
test("Rowing · gates: through counts, outside adds the penalty", () => {
  const c = buildCourse("willow");
  const g = c.gateAt[0];
  for (const [off, ok] of [
    [g.off, true],
    [g.off + 4.5, false],
  ] as const) {
    const b = newBoat("g", "kayak", 0, "G", ["g"], false);
    placeBoat(c, b, g.s - 6, off);
    b.rx = Math.cos(b.h) * 3;
    b.rz = Math.sin(b.h) * 3;
    sim(b, "willow", 3);
    assert.equal(b.gates, ok ? 1 : 0);
    assert.equal(b.penalty, ok ? 0 : C.gatePenalty);
  }
});
test("Rowing · tandem: strokes together are IN SYNC, one paddler alone is slower than a solo kayak", () => {
  const c = buildCourse("lab");
  const solo = newBoat("s", "canoe", 0, "S", ["a"], false);
  const pair = newBoat("p", "canoe", 0, "P", ["a", "b"], false);
  const alone = newBoat("l", "canoe", 0, "L", ["a", "b"], false);
  for (const b of [solo, pair, alone]) placeBoat(c, b, 2, 0);
  let n = 0;
  const evs: string[] = [];
  const hooks = { event: (k: string) => evs.push(k) };
  for (let t = 0; t < 5; t += C.dt) {
    if (t >= n * 0.7) {
      const side = n % 2 ? 1 : -1;
      addStroke(solo, 0, side, 1, false, t);
      addStroke(pair, 0, side, 1, false, t, hooks as never);
      addStroke(pair, 1, -side, 1, false, t + 0.05, hooks as never);
      addStroke(alone, 0, side, 1, false, t);
      n++;
    }
    for (const b of [solo, pair, alone]) stepBoat(c, b, t);
  }
  assert.ok(evs.includes("sync") && pair.syncs >= 6);
  assert.ok(alone.s < solo.s - 3, "one tandem seat alone is weaker than a solo boat");
  assert.ok(pair.s > solo.s + 2, "a synced tandem is the fastest");
});
test("Rowing · the river flows downstream, faster mid-stream, and eddies push upstream", () => {
  const c = buildCourse("willow");
  const mid = locate(c, c.x[60], c.z[60]);
  const f = flowAt(c, mid, c.x[60], c.z[60], 0);
  assert.ok(f.vx * mid.fx + f.vz * mid.fz > 1);
  const edge = c.w[60] / 2 - 0.5;
  const ex = c.x[60] - Math.sin(c.h[60]) * edge,
    ez = c.z[60] + Math.cos(c.h[60]) * edge;
  const e = flowAt(c, locate(c, ex, ez), ex, ez, 0);
  assert.ok(Math.hypot(e.vx, e.vz) < Math.hypot(f.vx, f.vz));
  const ed = c.eddyAt[0];
  const l = locate(c, ed.x, ed.z);
  const ef = flowAt(c, l, ed.x + 0.3, ed.z, 0);
  assert.ok(ef.vx * l.fx + ef.vz * l.fz < 0, "upstream in an eddy");
});

// ——— Server ———
function game(mode: number, course = "willow", extra: Record<string, unknown> = {}) {
  const g = newRowing({ mode, course, ...extra }, 12345);
  return g;
}
test("Rowing · input validation: seq, stale, future, range, rate, foreign ids; stroke ids count once", () => {
  const g = game(2);
  const p = addPaddler(g, "p1", "Ana");
  const other = { ...p, id: "ghost" };
  const now = 1_000_000;
  assert.ok(rowingInput(g, p, { seq: 1, t: now, ready: true }, now));
  assert.ok(!rowingInput(g, p, { seq: 1, t: now + 1 }, now + 1), "seq must grow");
  assert.ok(!rowingInput(g, p, { seq: 2, t: now - 500 }, now), "stale");
  assert.ok(!rowingInput(g, p, { seq: 3, t: now + 1000 }, now), "future");
  assert.ok(!rowingInput(g, p, { seq: 4, t: now + 2, rudder: 2 }, now + 2), "rudder range");
  assert.ok(!rowingInput(g, p, { seq: 5, t: now + 3, rudder: NaN }, now + 3));
  for (const bad of [{ id: 1, side: 0, power: 1, back: false }, { id: 1, side: -1, power: 1.5, back: false }, { id: 1, side: -1, power: 0.5 }, { id: -1, side: 1, power: 0.5, back: false }, { id: 1.5, side: 1, power: 0.5, back: false }])
    assert.ok(!rowingInput(g, p, { seq: 6, t: now + 4, strokes: [bad] }, now + 4), JSON.stringify(bad));
  assert.ok(!rowingInput(g, p, { seq: 6, t: now + 4, strokes: new Array(7).fill({ id: 9, side: 1, power: 1, back: false }) }, now + 4));
  assert.ok(!rowingInput(g, other, { seq: 99, t: now + 5 }, now + 5), "not a paddler in this race");
  startRowing(g);
  while (g.phase !== "race") stepRowing(g, now);
  const boat = g.boats.find((b) => b.crew.includes(p.id))!;
  let seq = 10,
    t = now + 10;
  const send = (strokes: unknown[]) => rowingInput(g, p, { seq: seq++, t: t++, strokes }, t);
  assert.ok(send([{ id: 1, side: -1, power: 1, back: false }]));
  assert.ok(send([{ id: 1, side: -1, power: 1, back: false }]));
  assert.equal(boat.count, 1, "a resent stroke id is applied once");
  assert.ok(send([{ id: 2, side: 1, power: 1, back: false }]));
  assert.equal(boat.count, 1, "strokes closer than minStroke are ignored");
  for (let i = 0; i < 40; i++) stepRowing(g, now);
  assert.ok(send([{ id: 3, side: 1, power: 1, back: false }]));
  assert.equal(boat.count, 2);
  let accepted = 0;
  for (let i = 0; i < 100; i++) if (rowingInput(g, p, { seq: seq++, t: now + 200 + i * 0.001 + 0.0001 * i }, now + 200)) accepted++;
  assert.ok(accepted <= C.rate, "rate limited: " + accepted);
});
test("Rowing · bots of every level finish every course, and the race ends with placings", () => {
  for (const def of RACE_COURSES)
    for (const level of [0, 1, 2]) {
      const g = game(2, def.id, { level });
      const p = addPaddler(g, "h", "Human");
      const now = Date.now();
      rowingInput(g, p, { seq: 1, t: now, ready: true }, now);
      startRowing(g);
      for (let i = 0; i < 120 * 240 && g.phase !== "over"; i++) stepRowing(g, now);
      const bots = g.boats.filter((b) => b.bot);
      assert.equal(bots.length, 5);
      for (const b of bots) {
        assert.ok(b.finish > 30 && b.finish < 160, def.id + " " + level + " " + b.name + " " + b.finish);
        assert.ok(b.missed <= 1, def.id + " " + level + " missed " + b.missed);
      }
      assert.equal(g.phase, "over");
      assert.deepEqual(
        [...g.boats].map((b) => b.place).sort((a, b) => a - b),
        [1, 2, 3, 4, 5, 6],
      );
    }
});
test("Rowing · practice drills are judged on the server", () => {
  const g = game(0);
  const p = addPaddler(g, "p", "Ana");
  const now = 2_000_000;
  rowingInput(g, p, { seq: 1, t: now, ready: true }, now);
  startRowing(g);
  assert.equal(g.course, "lab");
  const boat = g.boats[0];
  let seq = 2,
    id = 0,
    t = now + 1;
  const stroke = (side: number, power: number, back = false) => rowingInput(g, p, { seq: seq++, t: t++, strokes: [{ id: id++, side, power, back }] }, t);
  for (let i = 0; i < 6; i++) {
    stroke(i % 2 ? 1 : -1, i === 5 ? 0.9 : 0.7);
    for (let k = 0; k < 70; k++) stepRowing(g, now);
  }
  assert.ok(boat.drills[0], "six alternating");
  assert.ok(boat.drills[1], "strong stroke");
  for (let i = 0; i < 4; i++) {
    stroke(-1, 1, true);
    for (let k = 0; k < 70; k++) stepRowing(g, now);
  }
  assert.ok(boat.drills[3], "back-paddle to a stop");
  for (let i = 0; i < 22; i++) {
    stroke(-1, 1);
    for (let k = 0; k < 70; k++) stepRowing(g, now);
  }
  assert.ok(boat.drills[2], "half a circle with strokes");
  assert.ok(g.events.some((e) => e.kind === "drill"));
});
test("Rowing · rooms: join, rejoin keeps the seat, a dropped phone gets the autopilot, all away pauses", () => {
  const r = createRowingRoom({ mode: 3, course: "gorge" });
  const a = joinRowing(r, "Ana", "host");
  const b = joinRowing(r, "Ben", "host");
  const g = r.rowing!;
  assert.ok(!canStart(g));
  const now = Date.now();
  rowingInput(g, a.player, { seq: 1, t: now, ready: true }, now);
  rowingInput(g, b.player, { seq: 1, t: now, ready: true }, now);
  assert.ok(canStart(g));
  startRowing(g);
  assert.equal(g.boats.length, 4);
  for (let i = 0; i < 120 * 5; i++) stepRowing(g, now);
  const back = joinRowing(r, "", "host", a.credential);
  assert.equal(back.player.id, a.player.id);
  assert.equal(back.player.boat, a.player.boat);
  assert.equal(back.player.ready, false);
  const boat = g.boats.find((x) => x.id === a.player.boat)!;
  const before = boat.count;
  for (let i = 0; i < 120 * 3; i++) stepRowing(g, now);
  assert.ok(boat.count > before, "the autopilot paddles while the phone sets up");
  assert.ok(!g.away);
  disconnect(b.player);
  stepRowing(g, now);
  assert.ok(g.away, "every human away pauses the race");
  const t0 = g.time;
  stepRowing(g, now);
  assert.equal(g.time, t0);
  assert.throws(() => joinRowing(r, "Cy", "host"), /started/);
});
test("Rowing · tandem crews pair up and online races need two TVs", () => {
  const g = game(5);
  const ps = ["A", "B", "C"].map((n) => addPaddler(g, n, n));
  const now = Date.now();
  ps.forEach((p) => rowingInput(g, p, { seq: 1, t: now, ready: true }, now));
  assert.ok(!canStart(g), "odd paddlers can't fill canoes");
  const d = addPaddler(g, "D", "D");
  rowingInput(g, d, { seq: 1, t: now, ready: true }, now);
  startRowing(g);
  const crews = g.boats.filter((b) => !b.bot);
  assert.equal(crews.length, 2);
  assert.ok(crews.every((b) => b.crew.length === 2 && b.craft === "canoe"));
  const o = game(4);
  const x = addPaddler(o, "x", "X", "host"),
    y = addPaddler(o, "y", "Y", "host");
  for (const p of [x, y]) rowingInput(o, p, { seq: 1, t: now, ready: true }, now);
  assert.ok(!canStart(o));
  y.display = "tv2";
  assert.ok(canStart(o));
});

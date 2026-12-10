/**
 * Sportle Sky Glide: the flight model (dive/climb, minimum speed, updrafts, boost, ground assist),
 * rings tested between ticks, streaks, checkpoint order, wrong way and loop-back, crashes and
 * respawns, course geometry, bots finishing every course, Ring Challenge, server-side input checks
 * and drop → autopilot → rejoin. All randomness is seeded; sensor input is synthetic.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { CHALLENGE_TIME, CHECKS, COURSES, SIGN, SIGN2, SOLID, TUBE_R, WATER, blockAtPos, course, crossRing, nearest, pointAt, solidAt, wrapS } from "../src/shared/glide.ts";
import type { CourseId, Flyer, Glide, Ring } from "../src/shared/glide.ts";
import { FLIGHT, addFlyer, glideAway, glideInput, glideView, keyboardInput, newGlide, physOf, startGlide, stepGlide } from "../src/server/glide.ts";
import { acceptInput, createGlideRoom, joinFlyer } from "../src/server/rooms.ts";
import type { Room } from "../src/server/rooms.ts";
import { DEFAULT_GEAR } from "../src/shared/types.ts";
import type { Input } from "../src/shared/types.ts";

const DT = 1 / 120;
const RAD = Math.PI / 180;
/** A race with one human (no bots) that is already flying. */
function flying(id: CourseId = "islands", laps = 2, mode: Glide["mode"] = "race") {
  const g = newGlide(mode, id, laps, 0, "club", 1234);
  const f = addFlyer(g, "me", "Me", "classic", { ...DEFAULT_GEAR }, 0, "host");
  startGlide(g);
  run(g, 3.05);
  assert.equal(g.phase, "race");
  return { g, f };
}
const run = (g: Glide, secs: number, dt = DT) => {
  for (let t = 0; t < secs - 1e-9; t += dt) stepGlide(g, dt);
};
/** Steer like a phone would (already smoothed): bank and pitch (+ = dive). */
const yoke = (g: Glide, f: Flyer, bank: number, pitch: number, extra: Record<string, unknown> = {}) =>
  glideInput(g, f, { seq: 0, t: Date.now(), pitch: 0, roll: 0, yaw: 0, strength: 0, direction: 0, swing: false, sensors: true, calibrated: true, mx: bank, mz: pitch, ...extra } as Input & Record<string, any>);
/** Put a glider somewhere (tests only): position, heading, pitch, speed and its progress. */
function put(g: Glide, f: Flyer, x: number, y: number, z: number, h: number, p: number, v: number, u?: number) {
  Object.assign(f, { x, y, z, h, p, b: 0, v, tumble: 0, respawn: 0, lift: 0, bankIn: 0, pitchIn: 0 });
  const c = course(g.course);
  const n = nearest(c.line, x, y, z, -1);
  f.s = n.s;
  f.u = u ?? n.s;
  physOf(f).hint = n.i;
  physOf(f).wrongT = 0;
}
/** Just before a ring, flying straight through it along its normal. */
function before(g: Glide, f: Flyer, r: Ring, back = 3, v = 25, u = r.s) {
  put(g, f, r.x - r.nx * back, r.y - r.ny * back, r.z - r.nz * back, Math.atan2(r.nz, r.nx), Math.asin(r.ny), v, u - back);
}

test("flight: diving gains speed and height is spent; climbing costs speed", () => {
  const { g, f } = flying();
  put(g, f, -150, 100, -160, 0, 0, FLIGHT.cruise);
  yoke(g, f, 0, 1);
  run(g, 2);
  assert.equal(f.crashes, 0);
  assert.ok(f.v > FLIGHT.cruise + 6, `dive speeds up: ${f.v.toFixed(1)}`);
  assert.ok(f.y < 80, `and loses height: ${f.y.toFixed(1)}`);
  assert.ok(f.p < -25 * RAD, "nose down");
  const fast = f.v;
  put(g, f, -150, 80, -160, 0, 0, fast);
  yoke(g, f, 0, -1);
  run(g, 1.5);
  assert.ok(f.v < fast - 5, `climb slows down: ${f.v.toFixed(1)}`);
  assert.ok(f.y > 85, `and gains height: ${f.y.toFixed(1)}`);
  // Level flight settles back toward cruise.
  put(g, f, -150, 100, -160, 0, 0, 36);
  yoke(g, f, 0, 0);
  run(g, 6);
  assert.ok(Math.abs(f.v - FLIGHT.cruise) < 4, `settles near cruise: ${f.v.toFixed(1)}`);
});

test("flight: never below the minimum speed; a long climb flattens out (soft stall)", () => {
  const { g, f } = flying();
  put(g, f, -150, 40, -160, 0, 0, FLIGHT.cruise);
  yoke(g, f, 0, -1);
  let minV = 99;
  for (let i = 0; i < 8 * 120; i++) {
    stepGlide(g, DT);
    minV = Math.min(minV, f.v);
  }
  assert.ok(minV >= FLIGHT.min, `min speed held: ${minV}`);
  // Climbing bleeds speed until the climb it can hold is shallow: it settles slow and nearly level.
  assert.ok(f.v < FLIGHT.min + 4, `slow after a long climb: ${f.v.toFixed(1)}`);
  assert.ok(f.p < 12 * RAD, `nose can't stay high when slow: ${(f.p / RAD).toFixed(1)}°`);
});

test("flight: banking turns, centring the yoke levels the wings", () => {
  const { g, f } = flying();
  put(g, f, -150, 100, -160, 0, 0, FLIGHT.cruise);
  yoke(g, f, 1, 0);
  run(g, 1);
  assert.ok(f.b > 45 * RAD, "banked right");
  assert.ok(f.h > 0.6, `turned right (heading ${f.h.toFixed(2)})`);
  yoke(g, f, 0, 0);
  run(g, 1);
  assert.ok(Math.abs(f.b) < 3 * RAD, "auto-level");
  // BRAKE / FLARE: slower and a tighter turn.
  put(g, f, -150, 100, -160, 0, 0, 30);
  yoke(g, f, 1, 0, { brake: true });
  run(g, 1);
  const braked = f.h;
  assert.ok(f.v < 26, "brake slows");
  put(g, f, -150, 100, -160, 0, 0, 30);
  yoke(g, f, 1, 0, { brake: false });
  run(g, 1);
  assert.ok(braked > f.h, "brake turns tighter");
});

test("flight: updrafts lift, BOOST bursts (each press once), boost charges are limited", () => {
  const { g, f } = flying();
  const c = course(g.course);
  const up = c.updrafts[0];
  const q = pointAt(c.line, up.s - 6);
  put(g, f, q.x, q.y, q.z, Math.atan2(q.tz, q.tx), 0, 16);
  yoke(g, f, 0, 0);
  let lift = 0;
  const y0 = f.y;
  for (let i = 0; i < 90; i++) {
    stepGlide(g, DT);
    lift = Math.max(lift, f.lift);
  }
  assert.ok(lift > 5, `updraft lift ${lift.toFixed(1)} m/s`);
  assert.ok(f.y > y0 + 2, "carried up");
  // Boost.
  put(g, f, -150, 100, -160, 0, 0, FLIGHT.cruise);
  f.boosts = 1;
  yoke(g, f, 0, 0, { boostId: 1 });
  assert.equal(f.boosts, 0);
  assert.ok(f.boostT > 0);
  run(g, 1);
  assert.ok(f.v > FLIGHT.cruise + 10, `boosted to ${f.v.toFixed(1)}`);
  assert.ok(g.callouts.some((k) => k.text === "BOOST!"));
  // The same press id again does nothing; with no charges a new press does nothing either.
  f.boosts = 1;
  yoke(g, f, 0, 0, { boostId: 1 });
  assert.equal(f.boosts, 1, "the same press is applied once");
  run(g, 1);
  yoke(g, f, 0, 0, { boostId: 2 });
  assert.equal(f.boosts, 0);
  run(g, 1.5);
  yoke(g, f, 0, 0, { boostId: 3 });
  assert.equal(f.boostT, 0, "no charges left: no boost");
});

test("flight: the ground nose-up assist (on by default) keeps a diving glider off the ground", () => {
  for (const assist of [true, false]) {
    const { g, f } = flying();
    const c = course(g.course);
    const q = pointAt(c.line, 610);
    let ground = 0;
    for (let d = 1; d < 14; d++)
      if (solidAt(c.world, q.x, q.y - d, q.z)) {
        ground = q.y - d;
        break;
      }
    assert.ok(ground, "ground under the test spot");
    put(g, f, q.x, ground + 7, q.z, Math.atan2(q.tz, q.tx), 0, FLIGHT.cruise);
    yoke(g, f, 0, 1, assist ? {} : { assist: false });
    run(g, 1.5);
    if (assist) assert.equal(f.crashes, 0, "assist pulled the nose up");
    else assert.ok(f.crashes > 0, "without assist a full dive hits the ground");
  }
});

test("rings: hits are tested on the path between ticks (fast gliders can't skip through)", () => {
  // Geometry: a 4 m step straight through the middle counts; beside the rim doesn't.
  const r = { x: 0, y: 50, z: 0, nx: 1, ny: 0, nz: 0, r: 4.2 };
  assert.equal(crossRing(r, [-2, 50, 0], [2, 50, 0]), 1);
  assert.equal(crossRing(r, [2, 50, 0], [-2, 50, 0]), -1);
  assert.equal(crossRing(r, [-2, 50, 5], [2, 50, 5]), 0);
  assert.equal(crossRing(r, [-4, 50, 0], [-1, 50, 0]), 0, "not reached yet");
  // In the game: one big step through a gold ring at boost speed still collects it.
  const { g, f } = flying();
  const c = course(g.course);
  const gold = c.rings.filter((x) => x.kind === "gold");
  before(g, f, gold[0], 1.5, 46);
  stepGlide(g, 0.1);
  assert.equal(f.rings, 1);
  assert.equal(f.streak, 1);
});

test("rings: gold builds a streak, a missed gold ring breaks it, blue gives a big burst", () => {
  const { g, f } = flying();
  const c = course(g.course);
  const gold = c.rings.filter((x) => x.kind === "gold");
  physOf(f).goldK = 0;
  for (let k = 0; k < 5; k++) {
    before(g, f, gold[k]);
    run(g, 0.25);
  }
  assert.equal(f.streak, 5);
  assert.equal(f.bestStreak, 5);
  assert.ok(g.callouts.some((k) => k.text === "RING STREAK x5!"));
  assert.equal(f.boosts, 2, "every 5th ring in a streak adds a boost charge");
  // Fly past the next gold ring outside it: the streak breaks (best streak stays).
  const miss = gold[5];
  const q = pointAt(c.line, miss.s - 4, 10, 0);
  put(g, f, q.x, q.y, q.z, Math.atan2(q.tz, q.tx), 0, 25, miss.s - 4);
  run(g, 0.8);
  assert.equal(f.streak, 0);
  assert.equal(f.bestStreak, 5);
  // A blue boost ring.
  const blue = c.rings.find((x) => x.kind === "boost")!;
  before(g, f, blue, 2, 25);
  run(g, 0.2);
  assert.ok(f.boostT > 0.5 && f.v > 28, `blue ring burst: v ${f.v.toFixed(1)}`);
  assert.ok(g.callouts.some((k) => k.text === "BOOST RING!"));
});

test("checkpoints: in order only; a missed one means looping back; laps and FINAL LAP; finish", () => {
  const { g, f } = flying("islands", 2);
  const c = course(g.course);
  const L = c.line.L;
  const ck = c.checks;
  assert.equal(ck.length, CHECKS.length);
  // Start line.
  before(g, f, ck[0], 3, 25, 0);
  run(g, 0.3);
  assert.equal(f.cps, 1);
  // Skip checkpoint 1: flying through checkpoint 2 doesn't count, and the glider is told to loop back.
  before(g, f, ck[2], 3, 25, ck[2].s);
  run(g, 0.3);
  assert.equal(f.cps, 1, "out of order: not counted");
  assert.equal(f.missed, true);
  assert.ok(g.callouts.some((k) => k.who === f.id && /MISSED CHECKPOINT/.test(k.text)));
  assert.equal((glideView(g) as Glide).flyers[0].missed, true, "the TV gets it for the arrow");
  // Loop back through checkpoint 1.
  before(g, f, ck[1], 3, 25, ck[1].s);
  run(g, 0.3);
  assert.equal(f.cps, 2);
  assert.equal(f.missed, false);
  for (const k of [2, 3]) {
    before(g, f, ck[k], 3, 25, ck[k].s);
    run(g, 0.3);
  }
  assert.equal(f.cps, 4);
  assert.ok(g.callouts.some((k) => k.text === "CHECKPOINT"));
  // Back over the start line: lap 2 of 2 → FINAL LAP.
  before(g, f, ck[0], 3, 25, L);
  run(g, 0.3);
  assert.equal(f.lap, 2);
  assert.equal(f.laps.length, 1);
  assert.ok(g.callouts.some((k) => k.text === "FINAL LAP!"));
  for (const k of [1, 2, 3]) {
    before(g, f, ck[k], 3, 25, L + ck[k].s);
    run(g, 0.3);
  }
  before(g, f, ck[0], 3, 25, 2 * L);
  run(g, 0.3);
  assert.ok(f.finished > 0, "finished");
  assert.equal(g.phase, "results", "the only flyer finished: results");
});

test("wrong way: flying backwards along the course says so", () => {
  const { g, f } = flying();
  const c = course(g.course);
  const q = pointAt(c.line, 300);
  put(g, f, q.x, q.y, q.z, Math.atan2(-q.tz, -q.tx), 0, 18, 300);
  yoke(g, f, 0, 0);
  run(g, 1.5);
  assert.equal(f.wrong, true);
});

test("crashes: a glancing hit bounces with a short tumble; a big crash respawns at the last checkpoint", () => {
  const { g, f } = flying("caverns");
  const c = course(g.course);
  /** A spot on the line and a heading `off` radians from it that meets rock `near`–`far` m ahead. */
  const aim = (off: number, near: number, far: number) => {
    for (let s = 30; s < c.line.L; s += 7) {
      const q = pointAt(c.line, s);
      for (const sign of [1, -1]) {
        const h = Math.atan2(q.tz, q.tx) + off * sign;
        for (let d = 1; d <= far; d += 0.25)
          if (solidAt(c.world, q.x + Math.cos(h) * d, q.y, q.z + Math.sin(h) * d)) {
            if (d >= near) return { q, h, s };
            break;
          }
      }
    }
    throw Error("no wall found");
  };
  // Glancing: slow, at a shallow angle into the rock beside the line.
  const glance = aim(0.6, 6, 22);
  put(g, f, glance.q.x, glance.q.y, glance.q.z, glance.h, 0, 15, glance.s);
  yoke(g, f, 0, 0);
  let tumbled = false;
  for (let i = 0; i < 120 && !tumbled; i++) {
    stepGlide(g, DT);
    tumbled = f.tumble > 0;
  }
  assert.ok(tumbled, "bounced and tumbled");
  assert.equal(f.respawn, 0, "no respawn for a glancing hit");
  assert.ok(g.callouts.some((k) => k.text === "BUMP!"));
  // Big: square into the rock, fast.
  const head = aim(Math.PI / 2, 6, 14);
  f.cps = 2;
  physOf(f).bumps = [];
  put(g, f, head.q.x, head.q.y, head.q.z, head.h, 0, 34, head.s);
  let crashed = false;
  for (let i = 0; i < 90 && !crashed; i++) {
    stepGlide(g, DT);
    crashed = f.respawn > 0;
  }
  assert.ok(crashed, "big crash");
  assert.ok(g.callouts.some((k) => k.text === "CRASH!"));
  run(g, FLIGHT.respawnTime + 0.05);
  assert.equal(f.respawn, 0, "back in the air after about 1.5 s");
  const back = c.checks[1];
  assert.ok(Math.hypot(f.x - back.x, f.z - back.z) < 25, "respawned at the last checkpoint passed");
  assert.ok(f.v >= FLIGHT.cruise - 1, "at cruise speed");
});

test("courses: five, 1–3 laps of ~1–2 minutes, rings reachable, checkpoints clear, solid ground under respawns", () => {
  assert.deepEqual(
    COURSES.map((d) => d.id),
    ["islands", "caverns", "canyon", "lantern", "temple"],
  );
  for (const d of COURSES) {
    const c = course(d.id);
    assert.ok(c.line.L > 800 && c.line.L < 1600, `${d.id} length ${c.line.L}`);
    assert.ok(c.rings.filter((r) => r.kind === "gold").length >= 20, `${d.id} gold rings`);
    assert.ok(c.rings.some((r) => r.kind === "boost"), `${d.id} blue rings`);
    assert.ok(c.updrafts.length >= 2, `${d.id} updrafts`);
    for (const r of c.rings) {
      // The ring's middle and most of its opening are open air, inside the carved flight tube.
      const n = nearest(c.line, r.x, r.y, r.z, -1);
      assert.ok(n.d < TUBE_R - 3, `${d.id} ring ${r.id} near the line`);
      const ax = -r.nz,
        az = r.nx,
        al = Math.hypot(ax, az) || 1;
      const open = r.kind === "check" ? 6 : r.r * 0.7;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const x = r.x + (ax / al) * Math.cos(a) * open,
          y = r.y + Math.sin(a) * open,
          z = r.z + (az / al) * Math.cos(a) * open;
        assert.ok(!solidAt(c.world, x, y, z), `${d.id} ${r.kind} ring ${r.id} blocked`);
      }
      assert.ok(!solidAt(c.world, r.x, r.y, r.z));
    }
    // Respawn points (just past each checkpoint, and the start grid): clear, with ground below.
    for (const s of [...c.checks.map((k) => k.s + 4), -16, -23]) {
      const q = pointAt(c.line, s);
      for (const [dx, dy, dz] of [
        [0, 0, 0],
        [3, 0, 0],
        [-3, 0, 0],
        [0, 3, 0],
        [0, -3, 0],
        [0, 0, 3],
        [0, 0, -3],
      ])
        assert.ok(!solidAt(c.world, q.x + dx, q.y + dy, q.z + dz), `${d.id} respawn at ${s.toFixed(0)} clear`);
      let floor = false;
      for (let y = q.y - 1; y > -2 && !floor; y -= 1) floor = solidAt(c.world, q.x, y, q.z) || blockAtPos(c.world, q.x, y, q.z) === WATER;
      assert.ok(floor, `${d.id} ground under the respawn at ${s.toFixed(0)}`);
    }
    // The start island's SPORTLE sign is made of blocks.
    let sign = 0;
    for (let i = 0; i < c.world.cells.length; i++) if (c.world.cells[i] === SIGN || c.world.cells[i] === SIGN2) sign++;
    assert.ok(sign > 100, `${d.id} SPORTLE sign blocks: ${sign}`);
    assert.ok(SOLID[SIGN]);
    assert.ok(wrapS(c.line, -1) > c.line.L - 2);
  }
});

test("bots finish every course (seeded: the same seed gives the same race)", () => {
  const results: Record<string, number[]> = {};
  for (const d of COURSES) {
    const g = newGlide("race", d.id, 2, 7, "club", 99);
    startGlide(g);
    for (let i = 0; i < 300 * 120 && g.phase !== "results"; i++) stepGlide(g, DT);
    assert.equal(g.phase, "results", `${d.id} race over`);
    assert.ok(g.flyers.every((f) => f.finished > 0), `${d.id}: every bot finished`);
    const win = Math.min(...g.flyers.map((f) => f.finished));
    assert.ok(win > 45 && win < 140, `${d.id} 2 laps in ${win.toFixed(1)} s (about a minute or two)`);
    results[d.id] = g.flyers.map((f) => f.finished);
    assert.ok(g.flyers.reduce((n, f) => n + f.crashes, 0) <= 2, `${d.id} bots crash rarely`);
  }
  // Same seed, same race.
  const again = newGlide("race", "islands", 2, 7, "club", 99);
  startGlide(again);
  for (let i = 0; i < 300 * 120 && again.phase !== "results"; i++) stepGlide(again, DT);
  assert.deepEqual(
    again.flyers.map((f) => f.finished),
    results.islands,
  );
  // Rookie and Pro on one course: Pro is quicker.
  const t = (level: "rookie" | "pro") => {
    const g = newGlide("race", "canyon", 1, 3, level, 5);
    startGlide(g);
    for (let i = 0; i < 200 * 120 && g.phase !== "results"; i++) stepGlide(g, DT);
    assert.ok(g.flyers.every((f) => f.finished > 0), level + " finished");
    return Math.min(...g.flyers.map((f) => f.finished));
  };
  assert.ok(t("pro") < t("rookie"));
});

test("Ring Challenge: 90 seconds, most rings wins, rings can be taken again later", () => {
  const g = newGlide("challenge", "islands", 1, 0, "club", 7);
  const f = addFlyer(g, "me", "Me", "classic", { ...DEFAULT_GEAR }, 0, "host");
  startGlide(g);
  f.auto = true; // the autopilot flies the line for this test
  for (let i = 0; i < (CHALLENGE_TIME + 4) * 120 && g.phase !== "results"; i++) stepGlide(g, DT);
  assert.equal(g.phase, "results");
  assert.equal(g.left, 0);
  assert.ok(f.rings > 20, `rings ${f.rings}`);
});

// ——— Inputs through the room (same admission as every game) ———
let seq = 1;
function send(r: Room, cred: string, now: number, a: Record<string, unknown> = {}) {
  return acceptInput(r, r.sessions.get(cred)!, { seq: seq++, t: now, pitch: 0, roll: 0, yaw: 0, strength: 0, direction: 0, swing: false, sensors: true, calibrated: true, mx: 0, mz: 0, ...a } as Input, now);
}

test("inputs: a phone not in the race is ignored; bad fields rejected; mid-race joiners wait", () => {
  const r = createGlideRoom("race", "islands", 1, 0, "club");
  const g = r.glide!;
  const a = joinFlyer(r, "Ana", undefined, "host", "classic", { ...DEFAULT_GEAR }, 1);
  let now = Date.now();
  assert.ok(send(r, a.credential, now, { mx: 0.5 }));
  // The TV can't fly; a controller for someone else is ignored.
  assert.equal(send(r, r.host, (now += 20), { mx: 1 }), false);
  r.sessions.set("ghost", { role: "controller", playerId: "nobody", expires: Date.now() + 1e6, lastSeq: -1, lastInput: 0 });
  assert.equal(send(r, "ghost", (now += 20), { mx: 1 }), false);
  // Out of range / malformed.
  assert.equal(send(r, a.credential, (now += 20), { mx: 2 }), false);
  assert.equal(send(r, a.credential, (now += 20), { mz: Number.NaN }), false);
  assert.equal(send(r, a.credential, (now += 20), { boostId: -1 }), false);
  assert.equal(send(r, a.credential, (now += 20), { brake: "yes" }), false);
  // Stale timestamps and replayed sequence numbers.
  assert.equal(send(r, a.credential, (now += 20), { t: now - 5000 }), false);
  const s = r.sessions.get(a.credential)!;
  assert.equal(acceptInput(r, s, { seq: 1, t: now + 40, pitch: 0, roll: 0, yaw: 0, strength: 0, direction: 0, swing: false, sensors: true, calibrated: true, mx: 0, mz: 0 } as Input, now + 40), false);
  startGlide(g);
  // Someone joining mid-race waits for the next race: their yoke is ignored.
  const b = joinFlyer(r, "Bo", undefined, "host", "classic", { ...DEFAULT_GEAR }, 2);
  assert.equal(b.player.waiting, true);
  assert.equal(send(r, b.credential, (now += 40), { mx: 1 }), false);
  // A keyboard flyer has its own sequence.
  const k = addFlyer(g, "kb", "Keys", "classic", { ...DEFAULT_GEAR }, 3, "host", true);
  assert.equal(keyboardInput(g, k, { seq: 1, mx: 1, mz: 0 }), false, "waiting too (joined mid-race)");
  k.waiting = false;
  assert.equal(keyboardInput(g, k, { seq: 2, mx: 1, mz: 0 }), true);
  assert.equal(keyboardInput(g, k, { seq: 2, mx: 1, mz: 0 }), false, "replayed");
  assert.equal(keyboardInput(g, k, { seq: 3, mx: 3, mz: 0 }), false, "out of range");
});

test("drop → autopilot → rejoin with the same phone takes the glider back", () => {
  const r = createGlideRoom("race", "islands", 2, 0, "club");
  const g = r.glide!;
  const a = joinFlyer(r, "Sam", undefined, "host", "classic", { ...DEFAULT_GEAR }, 1);
  const b = joinFlyer(r, "Kim", undefined, "host", "classic", { ...DEFAULT_GEAR }, 2);
  let now = Date.now();
  send(r, a.credential, now);
  send(r, b.credential, (now += 20));
  startGlide(g);
  const step = (secs: number, sam: boolean) => {
    for (let i = 0; i < secs * 120; i++) {
      now += 1000 / 120;
      if (i % 4 === 0) {
        send(r, b.credential, now, { mz: 0.1 });
        if (sam) send(r, a.credential, now, { mz: 0.1 });
        glideAway(g, now);
      }
      stepGlide(g, DT);
    }
  };
  step(5, true);
  const sam = g.flyers.find((f) => f.name === "Sam")!;
  assert.equal(g.phase, "race");
  assert.equal(sam.auto, false);
  // Sam's phone goes quiet: autopilot flies the glider along the course.
  step(4, false);
  assert.equal(sam.connected, false);
  assert.equal(sam.auto, true);
  assert.match(g.message, /Sam.*autopilot/);
  const u0 = sam.u;
  step(4, false);
  assert.ok(sam.u > u0 + 50, "autopilot keeps flying the course");
  // Sam rejoins with the same phone: same glider, mid-race, back in control.
  const back = joinFlyer(r, "Sam", a.credential, "host", "classic", { ...DEFAULT_GEAR }, 1);
  assert.equal(back.player.id, sam.id);
  step(0.5, true);
  assert.equal(sam.auto, false);
  assert.equal(sam.connected, true);
  assert.equal(g.flyers.filter((f) => !f.bot).length, 2);
});

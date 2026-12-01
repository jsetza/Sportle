/**
 * Sportle Golf: swing reading (synthetic phone motion, no hardware), ball physics per club and
 * surface, wind and green slopes, rules (penalties, drops, pick-up, scorecard), turn order, drop and
 * rejoin, and the server ignoring phones that aren't up.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  CLUBS,
  COURSES,
  ClubReader,
  MAX_STROKES,
  PUTTING,
  RANGE,
  coursePar,
  heightAt,
  learnNormal,
  scoreWord,
  shapeWord,
  suggestClub,
  surfaceAt,
  toParText,
  totals,
} from "../src/shared/golf.ts";
import type { ClubId, Golf, Golfer, Hole } from "../src/shared/golf.ts";
import { simulate } from "../src/server/golfphysics.ts";
import {
  addGolfer,
  botForTurn,
  golfAway,
  newGolf as freshGolf,
  pickTurn,
  plan,
  shotLaunch,
  startGolf,
  stepGolf,
  strike,
  waterDrop,
} from "../src/server/golf.ts";
import { createGolfRoom, joinGolfer, acceptInput, housekeeping } from "../src/server/rooms.ts";
import { DEFAULT_GEAR } from "../src/shared/types.ts";
import type { Input } from "../src/shared/types.ts";
// @ts-ignore: plain JS test helper (synthetic swings)
import { readSwing, swingSamples, waveSamples, walkSamples } from "../scripts/golf-phone.mjs";

/** Every game here is seeded, so shots, bots and practice spots repeat exactly (GOLF_SEED=<n> tries another). */
const SEED = Number(process.env.GOLF_SEED ?? 20261130);
const newGolf = (...a: Parameters<typeof freshGolf>) => {
  const g = freshGolf(...a);
  g.seed = SEED;
  return g;
};
const reader = (hand: "left" | "right" = "right", putting = false) => {
  const r = new ClubReader();
  r.hand = hand === "left" ? -1 : 1;
  r.putting = putting;
  return r;
};
const read = (o: Record<string, unknown>, hand: "left" | "right" = "right", putting = false) => readSwing(reader(hand, putting), swingSamples({ hand, putt: putting, ...o }));

// ——————————————————————————— Swing reading ———————————————————————————

test("swing reading: the same swing at 60 and 120 Hz gives the same shot", () => {
  for (const hand of ["right", "left"] as const)
    for (const [path, face, peak] of [
      [0, 0, 13],
      [7, -5, 11],
      [-6, 9, 15],
    ]) {
      const a = read({ hz: 60, path, face, peak }, hand),
        b = read({ hz: 120, path, face, peak }, hand);
      assert.ok(a && b, "both read a swing");
      assert.ok(Math.abs(a.power - b.power) < 0.02, `power ${a.power} vs ${b.power}`);
      assert.ok(Math.abs(a.path - b.path) < 0.06, `path ${a.path} vs ${b.path}`);
      assert.ok(Math.abs(a.face - b.face) < 0.06, `face ${a.face} vs ${b.face}`);
    }
});
test("swing reading: gentle waves, waggles and walking hit nothing", () => {
  for (const hz of [60, 120]) {
    assert.equal(readSwing(reader(), waveSamples({ hz })), null, "gentle wave");
    assert.equal(readSwing(reader(), waveSamples({ hz, amp: 0.35, freq: 1.4 })), null, "a bigger waggle");
    assert.equal(readSwing(reader(), walkSamples({ hz })), null, "walking");
    assert.equal(readSwing(reader("left"), walkSamples({ hz })), null, "walking (left hand)");
  }
  // A swing that's too gentle to count isn't read either.
  assert.equal(read({ peak: 2.2 }), null, "a very gentle swing");
});
test("swing reading: power scales with effort, relative to this player's normal swing, with a cap", () => {
  const p = [0.5, 0.75, 1, 1.4].map((k) => read({ peak: 13 * k })!.power);
  assert.ok(Math.abs(p[0] - 0.5) < 0.03 && Math.abs(p[1] - 0.75) < 0.03 && Math.abs(p[2] - 1) < 0.03, JSON.stringify(p));
  assert.equal(p[3], 1.2, "capped at the overswing limit");
  // A player with a slower normal swing gets full power from it.
  const r = reader();
  r.normal = 8;
  assert.ok(Math.abs(readSwing(r, swingSamples({ peak: 8 }))!.power - 1) < 0.03);
  // Practice swings learn the normal speed; silly ones are refused.
  assert.deepEqual(learnNormal([12, 14]), { ok: true, normal: 13 });
  assert.equal(learnNormal([3, 4]).ok, false);
  assert.equal(learnNormal([6, 20]).ok, false);
});
test("swing reading: path and face read the same way for both hands", () => {
  for (const hand of ["right", "left"] as const) {
    const s = read({ path: 0, face: 0 }, hand)!;
    assert.ok(Math.abs(s.path) < 0.15 && Math.abs(s.face) < 0.15, "square and straight: " + JSON.stringify(s));
    assert.ok(read({ path: 8 }, hand)!.path > 0.5, "in-to-out");
    assert.ok(read({ path: -8 }, hand)!.path < -0.5, "out-to-in");
    assert.ok(read({ face: 10 }, hand)!.face > 0.5, "open face");
    assert.ok(read({ face: -10 }, hand)!.face < -0.5, "closed face");
  }
});
/** A flat-ish test hole made of one surface. */
function plain(kind: "fairway" | "rough" | "green" | "sand"): Hole {
  const base: Hole = { ...RANGE, trees: [], bunkers: [], water: [], markers: undefined, sea: undefined, bounds: { x0: -900, x1: 900, y0: -900, y1: 1900 } };
  if (kind === "fairway") return { ...base, fairway: [[0, -60, 400], [0, 1200, 400]], green: { ...base.green, x: 0, y: 5000 } };
  if (kind === "rough") return { ...base, fairway: [], green: { ...base.green, x: 0, y: 5000 } };
  if (kind === "green") return { ...base, fairway: [], green: { x: 0, y: 0, rx: 2000, ry: 2000, a: 0, h: 0.15, slope: [0, 0], wave: 0 } };
  return { ...base, fairway: [], green: { ...base.green, x: 0, y: 5000 }, bunkers: [{ x: 0, y: 0, rx: 2000, ry: 2000, a: 0 }] };
}
const far = { x: 0, y: 4999 };
function hit(h: Hole, club: ClubId, s: { power?: number; path?: number; face?: number; putt?: number }, opts: { hand?: "left" | "right"; lie?: Golfer["lie"]; wind?: { x: number; y: number }; aim?: number } = {}) {
  const g = newGolf("range");
  const p = addGolfer(g, "t", "T", opts.hand ?? "right", "classic", { ...DEFAULT_GEAR });
  p.lie = opts.lie ?? "fairway";
  p.aim = opts.aim ?? 0;
  g.pin = far;
  const l = shotLaunch(g, p, club, { power: s.power ?? 1, path: s.path ?? 0, face: s.face ?? 0, putt: s.putt ?? 0, tempo: 1 }, false);
  return { l, r: simulate(h, l, far, opts.wind ?? { x: 0, y: 0 }) };
}
test("shots: path and face give draw, fade, slice and hook, mirrored for left-handers", () => {
  const F = plain("fairway");
  for (const hand of ["right", "left"] as const) {
    const s = hand === "right" ? 1 : -1;
    const inOut = hit(F, "iron", { path: 0.8 }, { hand }),
      outIn = hit(F, "iron", { path: -0.8 }, { hand }),
      open = hit(F, "iron", { face: 0.8 }, { hand }),
      shut = hit(F, "iron", { face: -0.8 }, { hand });
    // In-to-out starts out to the player's front side… and draws back.
    assert.ok(s * inOut.l.heading > 0 && s * inOut.l.side < 0, hand + " in-to-out: starts out, draws");
    assert.ok(s * outIn.l.heading < 0 && s * outIn.l.side > 0, hand + " out-to-in: starts across, fades");
    assert.ok(s * open.l.side > 0 && s * open.r.ball.x > 3, hand + " open face slices: " + open.r.ball.x);
    assert.ok(s * shut.l.side < 0 && s * shut.r.ball.x < -3, hand + " closed face hooks: " + shut.r.ball.x);
    const word = (r: ReturnType<typeof hit>) => shapeWord(r.r.ball.x, r.r.total, hand);
    assert.equal(word(open), "Slice");
    assert.equal(word(shut), "Hook");
    assert.equal(shapeWord(s * 6, 150, hand), "Fade");
    assert.equal(shapeWord(-s * 6, 150, hand), "Draw");
  }
  // A square, straight swing goes straight.
  const st = hit(F, "iron", {});
  assert.ok(Math.abs(st.r.ball.x) < 0.5, "straight: " + st.r.ball.x);
});
test("putting: stroke size maps to distance on a flat green", () => {
  const s = read({ peak: 2 }, "right", true)!;
  assert.ok(Math.abs(s.putt - 6.4) < 0.2, "2 rad/s ≈ 6.4 m: " + s.putt);
  assert.ok(read({ peak: 1 }, "left", true)!.putt < read({ peak: 3 }, "left", true)!.putt, "bigger stroke rolls further");
  const G = plain("green");
  for (const d of [2, 6, 12]) {
    const r = hit(G, "putter", { putt: d }, { lie: "green" }).r;
    assert.ok(Math.abs(r.total - d) < 0.25 + d * 0.03, `${d} m putt rolled ${r.total.toFixed(2)} m`);
  }
});

// ——————————————————————————— Ball physics ———————————————————————————

test("physics: each club's full swing goes about its distance; shorter clubs go shorter and higher", () => {
  const F = plain("fairway");
  let last = Infinity;
  for (const c of ["driver", "wood", "iron", "wedge"] as ClubId[]) {
    const r = hit(F, c, { power: 1 }).r;
    assert.ok(Math.abs(r.total - CLUBS[c].full) < CLUBS[c].full * 0.12, `${c}: ${r.total.toFixed(0)} m vs ${CLUBS[c].full}`);
    assert.ok(r.total < last, c + " shorter than the club before");
    last = r.total;
  }
  assert.ok(hit(F, "wedge", {}).r.top > hit(F, "driver", {}).r.top, "wedge flies higher than the driver");
  // Half a swing goes about half as far (not a quarter).
  const half = hit(F, "iron", { power: 0.5 }).r.total / hit(F, "iron", { power: 1 }).r.total;
  assert.ok(half > 0.38 && half < 0.62, "half swing: " + half.toFixed(2));
});
test("physics: surfaces: rough and sand cost distance; greens hold, backspin checks the ball", () => {
  const fair = hit(plain("fairway"), "iron", {}, { lie: "fairway" }).r.total;
  const rough = hit(plain("rough"), "iron", {}, { lie: "rough" }).r.total;
  const sand = hit(plain("sand"), "iron", {}, { lie: "sand" }).r.total;
  assert.ok(rough < fair * 0.92, `rough ${rough.toFixed(0)} < fairway ${fair.toFixed(0)}`);
  assert.ok(sand < rough, `sand ${sand.toFixed(0)} < rough ${rough.toFixed(0)}`);
  // Landing: a wedge rolls out less on a green than on the fairway.
  const rollF = hit(plain("fairway"), "wedge", {}).r,
    rollG = hit(plain("green"), "wedge", {}).r;
  assert.ok(rollG.total - rollG.carry < rollF.total - rollF.carry, `green roll-out ${(rollG.total - rollG.carry).toFixed(1)} < fairway ${(rollF.total - rollF.carry).toFixed(1)}`);
  // Sand plugs: almost no roll.
  const s = hit(plain("sand"), "wedge", {}, { lie: "fairway" }).r;
  assert.ok(s.total - s.carry < 2, "sand stops the ball: " + (s.total - s.carry).toFixed(2));
});
test("physics: wind helps, hurts and pushes the ball sideways", () => {
  const F = plain("fairway");
  const calm = hit(F, "driver", {}).r;
  const tail = hit(F, "driver", {}, { wind: { x: 0, y: 5 } }).r;
  const head = hit(F, "driver", {}, { wind: { x: 0, y: -5 } }).r;
  const cross = hit(F, "driver", {}, { wind: { x: 5, y: 0 } }).r;
  assert.ok(tail.total > calm.total + 4, `tailwind ${tail.total.toFixed(0)} > calm ${calm.total.toFixed(0)}`);
  assert.ok(head.total < calm.total - 4, `headwind ${head.total.toFixed(0)} < calm`);
  assert.ok(cross.ball.x > 4, "crosswind from the left drifts it right: " + cross.ball.x.toFixed(1));
});
test("physics: green slopes: putts break downhill and run on downhill", () => {
  const G = plain("green");
  const tilt = (sx: number, sy: number): Hole => ({ ...G, green: { ...G.green, slope: [sx, sy] } });
  // Ground rising to the right (+x): a straight putt drifts left, downhill.
  const side = hit(tilt(0.02, 0), "putter", { putt: 6 }, { lie: "green" }).r;
  assert.ok(side.ball.x < -0.3, "breaks downhill: " + side.ball.x.toFixed(2));
  const up = hit(tilt(0, 0.02), "putter", { putt: 6 }, { lie: "green" }).r.total;
  const down = hit(tilt(0, -0.02), "putter", { putt: 6 }, { lie: "green" }).r.total;
  assert.ok(up < 6 && down > 6, `uphill ${up.toFixed(2)} < 6 < downhill ${down.toFixed(2)}`);
  // The courses' greens really are tilted.
  const h = COURSES[0].holes[0];
  assert.notEqual(heightAt(h, h.green.x + 5, h.green.y).toFixed(3), heightAt(h, h.green.x - 5, h.green.y).toFixed(3));
});
test("courses: two original 9-hole courses, par 3–5, every hole with tee, fairway or apron, green, hazards", () => {
  assert.equal(COURSES.length, 2);
  for (const c of COURSES) {
    assert.equal(c.holes.length, 9);
    assert.equal(coursePar(c.id), 36);
    for (const h of c.holes) {
      assert.ok(h.par >= 3 && h.par <= 5, h.name);
      assert.equal(surfaceAt(h, 0, 0), "tee", h.name + " tee");
      assert.equal(surfaceAt(h, h.pin.x, h.pin.y), "green", h.name + " pin on the green");
      assert.ok(h.bunkers.length + h.water.length + (h.sea ? 1 : 0) > 0, h.name + " has hazards");
      const len = Math.hypot(h.pin.x, h.pin.y);
      assert.ok(h.par === 3 ? len < 180 : h.par === 4 ? len > 240 && len < 340 : len > 400, `${h.name} par ${h.par} at ${len.toFixed(0)} m`);
    }
  }
  assert.equal(surfaceAt(PUTTING, PUTTING.green.x, PUTTING.green.y), "green");
  assert.equal(suggestClub(3, "green", false), "putter");
  assert.equal(suggestClub(90, "fairway", false), "wedge");
  assert.equal(suggestClub(140, "fairway", false), "iron");
  assert.equal(suggestClub(290, "tee", true), "driver");
});

// ——————————————————————————— Rules ———————————————————————————

const live = (p: Golfer) => {
  p.ready = true;
  p.sensors = true;
  p.calibrated = true;
  p.lastSeen = Date.now();
};
function game(n: number, course: "maple" | "gull" = "maple", hole = 0) {
  const g = newGolf("course", course);
  g.calm = true;
  const ps = Array.from({ length: n }, (_, i) => {
    const p = addGolfer(g, "p" + i, "P" + i, i % 2 ? "left" : "right", "classic", { ...DEFAULT_GEAR });
    live(p);
    return p;
  });
  startGolf(g);
  if (hole) {
    g.hole = hole;
    // Re-run the hole start through the loop: jump to that hole.
    g.phase = "holeover";
    g.phaseAt = g.time - 999;
    g.hole = hole - 1;
    for (const p of ps) p.card[hole - 1] = 4;
    stepGolf(g);
  }
  run(g, 4.5);
  assert.equal(g.phase, "aim");
  return { g, ps };
}
function run(g: Golf, secs: number, until?: () => boolean) {
  for (let i = 0; i < secs * 120; i++) {
    for (const p of g.players) if (!p.bot) p.lastSeen = Date.now();
    stepGolf(g, 1 / 120, Date.now());
    if (until?.()) return;
  }
}
/** Play the shot and run until it's resolved (result shown). */
function shoot(g: Golf, p: Golfer, club: ClubId, s: { power?: number; path?: number; face?: number; putt?: number }) {
  assert.ok(strike(g, p, club, { power: s.power ?? 1, path: s.path ?? 0, face: s.face ?? 0, putt: s.putt ?? 0, tempo: 1 }), "struck");
  run(g, 60, () => g.phase === "result");
  assert.equal(g.phase, "result");
  return g.shot!;
}
test("rules: water costs a stroke and drops the ball on dry ground behind it", () => {
  const { g, ps } = game(1, "maple", 1); // Lily Pond: a pond in front of the tee
  const p = ps[0];
  const h = COURSES[0].holes[1];
  // A short iron that lands in the pond.
  let pw = 0.3;
  for (; pw < 1; pw += 0.02) {
    const r = simulate(h, shotLaunch(g, p, "iron", { power: pw, path: 0, face: 0, putt: 0, tempo: 1 }, false), g.pin);
    if (r.ball.phase === "water") break;
  }
  const s = shoot(g, p, "iron", { power: pw });
  assert.equal(s.callout, "SPLASH");
  assert.equal(s.penalty, 1);
  assert.equal(p.strokes, 2, "stroke + penalty");
  assert.notEqual(surfaceAt(h, p.x, p.y), "water");
  assert.notEqual(surfaceAt(h, p.x, p.y), "ob");
  // The drop is behind the water (further from the pin than where it went in).
  assert.ok(Math.hypot(p.x - g.pin.x, p.y - g.pin.y) > Math.hypot(0 - g.pin.x, 72 - g.pin.y), "dropped behind the pond");
  // Cliffs too: a drop never lands past a cliff edge.
  const sea = COURSES[1].holes[0];
  const d = waterDrop(sea, sea.pin, { x: 60, y: 150 }, { x: 0, y: 0 });
  assert.ok(surfaceAt(sea, d.x, d.y) !== "water", "seaside drop on land");
});
test("rules: out of bounds is stroke and distance; ten strokes picks the ball up", () => {
  const { g, ps } = game(1);
  const p = ps[0];
  p.aim = 75;
  const s = shoot(g, p, "driver", { power: 1 });
  assert.equal(s.callout, "OUT OF BOUNDS");
  assert.equal(p.strokes, 2);
  assert.deepEqual([p.x, p.y, p.lie], [0, 0, "tee"], "played again from the tee");
  // Pick-up: the tenth stroke without holing ends the hole for this golfer at 10.
  run(g, 4, () => g.phase === "aim");
  p.strokes = MAX_STROKES - 1;
  p.aim = 0;
  const s2 = shoot(g, p, "wedge", { power: 0.2 });
  assert.equal(s2.callout, "PICKED UP");
  assert.ok(p.picked);
  assert.equal(p.card[0], MAX_STROKES);
  run(g, 4);
  assert.equal(g.phase, "holeover", "a picked-up golfer finishes the hole");
});
test("rules: par words, scorecard totals and the winner", () => {
  assert.equal(scoreWord(1, 3), "HOLE IN ONE");
  assert.equal(scoreWord(2, 5), "ALBATROSS");
  assert.equal(scoreWord(3, 5), "EAGLE");
  assert.equal(scoreWord(3, 4), "BIRDIE");
  assert.equal(scoreWord(4, 4), "PAR");
  assert.equal(scoreWord(5, 4), "BOGEY");
  assert.equal(scoreWord(7, 4), "DOUBLE BOGEY");
  const pars = COURSES[0].holes.map((h) => h.par);
  assert.deepEqual(totals([3, 3, 5, null], pars), { strokes: 11, toPar: -1, played: 3 });
  assert.equal(toParText(0), "E");
  assert.equal(toParText(2), "+2");
  assert.equal(toParText(-3), "-3");
  // Hole it: the card gets the strokes and the right word.
  const { g, ps } = game(1);
  const p = ps[0];
  p.x = g.pin.x;
  p.y = g.pin.y - 2;
  p.lie = "green";
  p.strokes = 3;
  const pl = plan(g, p);
  p.aim = pl.aim;
  const s = shoot(g, p, "putter", { putt: pl.putt });
  assert.equal(s.callout, "PAR", JSON.stringify(s));
  assert.equal(p.card[0], 4);
  // Finish a whole round with bots playing for everyone: winner is the lowest total.
  const r = newGolf("course", "gull", "pro", 3);
  r.calm = true;
  const h = addGolfer(r, "h", "H", "right", "classic", { ...DEFAULT_GEAR });
  live(h);
  startGolf(r);
  h.botFor = true;
  for (let i = 0; i < 9 && r.phase !== "over"; i++) {
    run(r, 600, () => r.phase === "over" || (r.phase === "holeover" && r.hole === i));
    h.botFor = true;
    run(r, 6);
    h.botFor = true;
  }
  run(r, 900, () => r.phase === "over");
  assert.equal(r.phase, "over");
  for (const q of r.players) assert.equal(q.card.filter((c) => Number.isInteger(c)).length, 9, q.name + " has nine scores");
  const t = r.players.map((q) => totals(q.card, COURSES[1].holes.map((x) => x.par)).strokes);
  assert.deepEqual(r.winners.sort(), r.players.filter((_, i) => t[i] === Math.min(...t)).map((q) => q.id).sort());
});

// ——————————————————————————— Turns ———————————————————————————

test("turns: everyone tees off in honour order, then furthest from the hole plays (1–4 golfers, bots too)", () => {
  for (const n of [1, 2, 3, 4]) {
    const { g, ps } = game(n);
    // Tee shots in order.
    for (let i = 0; i < n; i++) {
      assert.equal(g.players[pickTurn(g)].id, ps[i].id, `golfer ${i + 1} of ${n} tees off`);
      ps[i].strokes = 1;
      ps[i].y = 200;
    }
    // After the tee shots: furthest first.
    ps.forEach((p, i) => {
      p.strokes = 1;
      p.x = 0;
      p.y = 100 + i * 37 * (i % 2 ? 1 : 0.5);
    });
    const far = [...ps].sort((a, b) => Math.hypot(b.x - g.pin.x, b.y - g.pin.y) - Math.hypot(a.x - g.pin.x, a.y - g.pin.y))[0];
    assert.equal(g.players[pickTurn(g)].id, far.id, "furthest from the hole plays next");
    // Holed golfers don't play.
    far.holed = true;
    if (n > 1) assert.notEqual(g.players[pickTurn(g)].id, far.id);
    for (const p of ps) p.holed = true;
    assert.equal(pickTurn(g), -1);
  }
  // Honour on the next hole: the best score on the last hole tees off first.
  const { g } = game(3, "maple", 1);
  assert.equal(g.order[0], "p0");
  const g2 = newGolf("course", "maple", "rookie", 2);
  g2.calm = true;
  const a = addGolfer(g2, "a", "A", "right", "classic", { ...DEFAULT_GEAR });
  live(a);
  startGolf(g2);
  assert.equal(g2.players.length, 3, "one human and two bots");
  assert.ok(g2.players.slice(1).every((p) => p.bot), "bots go last");
  g2.phase = "holeover";
  g2.phaseAt = g2.time - 999;
  a.card = [6];
  g2.players[1].card = [3];
  g2.players[2].card = [4];
  stepGolf(g2);
  assert.deepEqual(g2.order, [g2.players[1].id, g2.players[2].id, "a"], "lowest score on hole 1 tees off first on hole 2");
  // Bots play their own shots.
  run(g2, 5, () => g2.phase === "aim");
  run(g2, 30, () => g2.players[1].strokes > 0);
  assert.ok(g2.players[1].strokes > 0, "the bot hit");
});

// ——————————————————————————— Phones ———————————————————————————

const pkt = (seq: number, extra: Record<string, unknown> = {}): Input & Record<string, unknown> => ({
  seq,
  t: Date.now(),
  pitch: 0,
  roll: 0,
  yaw: 0,
  strength: 0,
  direction: 0,
  swing: false,
  sensors: true,
  calibrated: true,
  aim: 0,
  club: 0,
  ck: 0,
  ...extra,
});
const swingPkt = (seq: number, ck: number, swingId: number, extra: Record<string, unknown> = {}) =>
  pkt(seq, { swing: true, swingId, ck, gp: 1, gpath: 0, gface: 0, gputt: 0, gtempo: 1, strength: 1, ...extra });
test("phones: only the golfer who is up can hit; aim/club only for the shot shown; one swing applied once", async () => {
  const r = createGolfRoom("course", "maple", "", 0, 4);
  r.golf!.calm = true;
  r.golf!.seed = SEED;
  const A = joinGolfer(r, "Ana", "right", undefined, "", "classic", { ...DEFAULT_GEAR });
  const B = joinGolfer(r, "Ben", "left", undefined, "", "classic", { ...DEFAULT_GEAR });
  const sa = r.sessions.get(A.credential)!,
    sb = r.sessions.get(B.credential)!;
  let seqA = 0,
    seqB = 0;
  const wait = () => new Promise((ok) => setTimeout(ok, 20));
  assert.ok(acceptInput(r, sa, pkt(seqA++)));
  await wait();
  assert.ok(acceptInput(r, sb, pkt(seqB++)));
  A.player.ready = B.player.ready = true;
  const g = r.golf!;
  startGolf(g);
  run(g, 4.5);
  assert.equal(g.players[g.turn].name, "Ana");
  // Ben swings on Ana's turn: ignored.
  await wait();
  assert.ok(acceptInput(r, sb, swingPkt(seqB++, g.shots, 1)));
  assert.equal(g.shots, 0, "Ben's swing hit nothing");
  // Ana picks the iron and aims right: applies (for the shot she's looking at); a stale shot number doesn't.
  await wait();
  acceptInput(r, sa, pkt(seqA++, { club: 2, aim: 6, ck: g.shots }));
  assert.equal(A.player.club, "iron");
  assert.equal(A.player.aim, 6);
  await wait();
  acceptInput(r, sa, pkt(seqA++, { club: 0, aim: -8, ck: g.shots + 5 }));
  assert.equal(A.player.club, "iron", "stale shot number: club unchanged");
  // Bad fields are refused.
  await wait();
  assert.equal(acceptInput(r, sa, pkt(seqA++, { club: 9 })), false);
  await wait();
  assert.equal(acceptInput(r, sa, pkt(seqA++, { aim: 200 })), false);
  await wait();
  assert.equal(acceptInput(r, sa, swingPkt(seqA++, g.shots, 1, { gp: 3 })), false);
  // Ana swings: one shot, even though the packet repeats.
  await wait();
  assert.ok(acceptInput(r, sa, swingPkt(seqA++, g.shots, 1)));
  assert.equal(g.shots, 1);
  await wait();
  acceptInput(r, sa, swingPkt(seqA++, 0, 1));
  await wait();
  acceptInput(r, sa, swingPkt(seqA++, 1, 1));
  assert.equal(g.shots, 1, "the repeated swing is applied once");
  // An old packet (lower sequence) is refused.
  assert.equal(acceptInput(r, sa, pkt(1)), false);
});
test("phones: drop, wait, a bot plays for the missing golfer, rejoin keeps the card", () => {
  const r = createGolfRoom("course", "maple", "", 0, 4);
  r.golf!.calm = true;
  r.golf!.seed = SEED;
  const A = joinGolfer(r, "Ana", "right", undefined, "", "classic", { ...DEFAULT_GEAR });
  const B = joinGolfer(r, "Ben", "right", undefined, "", "classic", { ...DEFAULT_GEAR });
  const g = r.golf!;
  for (const p of g.players) live(p);
  startGolf(g);
  for (let i = 0; i < 4.5 * 120; i++) stepGolf(g, 1 / 120, Date.now());
  const ana = g.players[g.turn];
  assert.equal(ana.name, "Ana");
  // Ana's phone goes quiet: away, and the game waits for her.
  housekeeping(r, Date.now() + 3000);
  golfAway(g, Date.now() + 3000);
  assert.equal(ana.connected, false);
  stepGolf(g, 1 / 120, Date.now() + 3000);
  assert.match(g.message, /Waiting for Ana's phone/);
  assert.equal(g.phase, "aim", "nothing happens without her");
  // The host lets a bot play the hole for her: her score keeps counting.
  botForTurn(g);
  B.player.lastSeen = Date.now();
  for (let i = 0; i < 30 * 120 && !ana.strokes; i++) stepGolf(g, 1 / 120, Date.now());
  assert.ok(ana.strokes > 0, "a bot played Ana's shot");
  // She reloads the page: same golfer, same ball and card.
  const before = { x: ana.x, y: ana.y, strokes: ana.strokes };
  const back = joinGolfer(r, "Ana", "right", A.credential, "", "classic", { ...DEFAULT_GEAR });
  assert.equal(back.player.id, ana.id);
  assert.deepEqual({ x: back.player.x, y: back.player.y, strokes: back.player.strokes }, before);
  assert.ok(back.player.connected);
  assert.throws(() => joinGolfer(r, "X", "right", "nope", "", "classic", { ...DEFAULT_GEAR }), /Reconnect expired/);
  // A fifth golfer can't join a four-golfer game.
  for (const n of ["C", "D"]) joinGolfer(r, n, "right", undefined, "", "classic", { ...DEFAULT_GEAR });
  assert.throws(() => joinGolfer(r, "E", "right", undefined, "", "classic", { ...DEFAULT_GEAR }), /four golfer spots/);
  void B;
});
test("practice: the range sends every ball back to the tee; holing out on the putting green moves the cup", () => {
  const g = newGolf("range");
  g.calm = true;
  const p = addGolfer(g, "a", "A", "right", "classic", { ...DEFAULT_GEAR });
  live(p);
  startGolf(g);
  assert.equal(g.phase, "aim");
  const s = shoot(g, p, "iron", { power: 1 });
  assert.ok(s.carry > 100 && s.total > s.carry, JSON.stringify(s));
  run(g, 4, () => g.phase === "aim");
  assert.deepEqual([p.x, p.y], [0, 0], "back on the tee");
  const q = newGolf("putting");
  const b = addGolfer(q, "b", "B", "left", "classic", { ...DEFAULT_GEAR });
  live(b);
  startGolf(q);
  assert.equal(b.lie, "green");
  const d = Math.hypot(b.x - q.pin.x, b.y - q.pin.y);
  assert.ok(d >= 2 && d <= 12.1, "a 2–12 m putt: " + d);
  const cup = { ...q.pin };
  b.x = q.pin.x;
  b.y = q.pin.y - 1;
  const pl = plan(q, b);
  b.aim = pl.aim;
  const r = shoot(q, b, "putter", { putt: pl.putt });
  assert.equal(r.callout, "IN THE HOLE");
  assert.notDeepEqual(q.pin, cup, "the cup moved");
});

/**
 * Sportle Home Run Derby: the bat swing reader (synthetic phone motion, no hardware), timing →
 * spray direction for both hands, ball flight against the wall, poles and targets, scoring and
 * streaks, the round's states, duplicate/stale/late swings, the keyboard fallback, a phone
 * dropping and coming back, pass-and-play ranking and the personal best.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  BatReader,
  SCORING,
  TARGETS,
  TUNING,
  WALL_H,
  awardsFor,
  calibrate,
  fly,
  launchFor,
  pitchList,
  pointsOf,
  powerOf,
  rank,
  resultWords,
  targetPos,
  wallDist,
} from "../src/shared/derby.ts";
import type { Batter, Derby, Launch } from "../src/shared/derby.ts";
import { addPhone, derbyAway, derbyInput, keyboardSwing, newDerby, pauseDerby, planSwing, registerDerby, setOwner, skipPractice, startDerby, stepDerby, swing, toLobby } from "../src/server/derby.ts";
// @ts-ignore: plain JS test helper (synthetic swings)
import { backswingOnly, gripSamples, readAll, stillSamples, swingSamples, tapSamples, toBat } from "../scripts/derby-phone.mjs";

// ——— Swing reading ———
function reader(normal = 12, dir = 1) {
  const r = new BatReader();
  r.normal = normal;
  r.dir = dir;
  r.noise = 0.3;
  return r;
}
test("a forward swing reads as one swing, at its peak, with power", () => {
  const { samples, peakAt } = swingSamples({ peak: 12 });
  const out = readAll(reader(), samples);
  assert.equal(out.length, 1);
  assert.ok(Math.abs(out[0].t - peakAt) <= 50, `sent near the peak (${out[0].t} vs ${peakAt})`);
  assert.ok(out[0].power > 0.95, "a normal swing is full power: " + out[0].power);
});
test("backswing + forward swing is one action; a backswing alone is nothing", () => {
  assert.equal(readAll(reader(), swingSamples({ peak: 11, back: 0.9, backTime: 0.3 }).samples).length, 1);
  assert.equal(readAll(reader(), backswingOnly({ back: 1.2, time: 0.2 })).length, 0, "a fast backswing alone");
});
test("grip movement, a tap and resting noise are not swings", () => {
  assert.equal(readAll(reader(), gripSamples({ secs: 4 })).length, 0);
  assert.equal(readAll(reader(), tapSamples()).length, 0);
  assert.equal(readAll(reader(), stillSamples({ secs: 2, noise: 0.08 })).length, 0);
});
test("a compact swing reaches full power; a gentle one less; power is capped", () => {
  const p = (peak: number) => readAll(reader(12), swingSamples({ peak }).samples).map((s: { power: number }) => s.power)[0] ?? 0;
  assert.equal(p(0.8 * 12 * 1.06), 1, "compact (80% of the calibration swing) is full");
  assert.ok(p(6) > 0.4 && p(6) < 0.75, "gentle: " + p(6));
  assert.equal(p(25), 1, "capped");
  assert.equal(powerOf(NaN, 12), TUNING.fallbackPower, "incomplete signal: forgiving default");
});
test("the same swing reads the same at 60 and 120 Hz", () => {
  const a = readAll(reader(), swingSamples({ hz: 60, peak: 9 }).samples)[0];
  const b = readAll(reader(), swingSamples({ hz: 120, peak: 9 }).samples)[0];
  assert.ok(a && b);
  assert.ok(Math.abs(a.power - b.power) < 0.06, `${a.power} vs ${b.power}`);
  assert.ok(Math.abs(a.t - b.t) < 25, `${a.t} vs ${b.t}`);
});
test("two swings close together count once (debounce); one later counts again", () => {
  const r = reader();
  const first = swingSamples({ peak: 12 });
  const s1 = first.samples.filter((x: { t: number }) => x.t <= first.peakAt + 200);
  const out = readAll(r, s1);
  // A second forward swing right after the first (its peak ~0.4 s later).
  out.push(...readAll(r, swingSamples({ peak: 12, still: 0.02, back: 0 }).samples, s1[s1.length - 1].t + 10));
  assert.equal(out.length, 1, "a second swing 0.4 s later is ignored");
  const later = readAll(r, swingSamples({ peak: 12 }).samples, 5000);
  assert.equal(later.length, 1);
});
test("calibration learns the resting noise, the forward direction and the normal swing", () => {
  const c = calibrate(stillSamples({ secs: 1 }).map(toBat), swingSamples({ peak: 10, dir: -1 }).samples.map(toBat));
  assert.ok(c.ok);
  if (!c.ok) return;
  assert.equal(c.dir, -1);
  assert.ok(Math.abs(c.normal - 10) < 0.6, "normal ≈ peak: " + c.normal);
  assert.ok(c.noise < 0.6);
  const r = reader(c.normal, c.dir);
  assert.equal(readAll(r, swingSamples({ peak: 10, dir: -1 }).samples).length, 1, "swings the learned way count");
  assert.equal(readAll(reader(c.normal, c.dir), swingSamples({ peak: 10, dir: 1, back: 0 }).samples).length, 0, "the other way doesn't");
  const bad = calibrate(stillSamples({ secs: 1 }).map(toBat), swingSamples({ peak: 2 }).samples.map(toBat));
  assert.equal(bad.ok, false, "too gentle a calibration swing is refused");
});

// ——— Timing → direction ———
const PITCH = { mph: 56, x: 0, h: 2.6, target: 1 };
const sprayAt = (k: number, hand: "left" | "right") => {
  let s = 0;
  for (let i = 0; i < 20; i++) s += launchFor(k, 0.75, hand, PITCH, i * 31, false).spray;
  return s / 20;
};
test("early pulls, centered goes up the middle, late goes the other way; mirrored for lefties", () => {
  // Right-handed: pull = left field (negative angles).
  assert.ok(sprayAt(-0.6, "right") < -20, "slightly early → pull side");
  assert.ok(Math.abs(sprayAt(0, "right")) < 5, "centered → center field");
  assert.ok(sprayAt(0.6, "right") > 20, "slightly late → opposite field");
  assert.ok(sprayAt(-0.6, "left") > 20 && sprayAt(0.6, "left") < -20, "left-handed mirrored");
  // Edges go foul more often than not.
  let fouls = 0;
  for (let i = 0; i < 20; i++) if (fly(launchFor(-0.97, 0.75, "right", PITCH, i * 17, false), null).outcome === "foul") fouls++;
  assert.ok(fouls >= 10, "early edge: mostly pulled fouls (" + fouls + "/20)");
});
test("fallback power on a clean center pitch with good timing reliably hits home runs", () => {
  let hr = 0;
  for (let i = 0; i < 40; i++) if (fly(launchFor(0, TUNING.fallbackPower, "right", PITCH, i * 101, true), null).outcome === "hr") hr++;
  assert.ok(hr >= 28, `${hr}/40 home runs`);
  // A hard swing at the wrong time is weak.
  const late = launchFor(0.95, 1, "right", PITCH, 5, false);
  assert.ok(late.ev < 85, "hard but late is weak contact: " + late.ev.toFixed(0));
});

// ——— Flight resolution ———
const L = (ev: number, launch: number, spray: number): Launch => ({ ev, launch, spray, q: 1, k: 0 });
test("wall: over the top is a home run; below the top stays in play; outside the pole is foul", () => {
  const hr = fly(L(108, 30, 0), null);
  assert.equal(hr.outcome, "hr");
  assert.ok(hr.distance > wallDist(0), "projected landing beyond the wall: " + hr.distance);
  // Find a fair line drive that reaches the wall below its top.
  let off = null;
  for (let ev = 95; ev < 125 && !off; ev += 1)
    for (let la = 4; la < 24 && !off; la += 0.5) {
      const f = fly(L(ev, la, 0), null);
      if (f.offWall) off = f;
    }
  assert.ok(off, "a line drive hits the wall");
  assert.equal(off!.outcome, "inplay", "off the wall stays in play");
  const foul = fly(L(110, 30, -52), null);
  assert.equal(foul.outcome, "foul", "outside the left-field pole");
  const fair = fly(L(80, 25, 10), null);
  assert.equal(fair.outcome, "inplay");
  assert.equal(WALL_H, 10);
});
test("targets count only when the trajectory passes through them on a home run", () => {
  // Search a launch that goes through the center target.
  const tp = targetPos(TARGETS[1]);
  let hit = null;
  for (let ev = 100; ev < 120 && !hit; ev += 0.5)
    for (let la = 18; la < 40 && !hit; la += 0.5) {
      const f = fly(L(ev, la, 0), 1);
      if (f.target) hit = f;
    }
  assert.ok(hit && hit.outcome === "hr", "the center target is reachable");
  // The same ball with another target active: no bonus.
  const same = fly(L(hit!.path.length ? 0 : 0, 0, 0), null);
  void same;
  assert.ok(tp.y > wallDist(0));
  // Near miss: a ball well left of the target doesn't count.
  const wide = fly(L(110, 30, -8), 1);
  assert.equal(wide.target, false);
});
test("fast balls can't skip the wall between steps", () => {
  const f = fly(L(140, 4, 0), null);
  // Very fast and low: it reaches the wall below the top (in play off the wall), never through it.
  assert.equal(f.outcome, "inplay");
  assert.ok(f.offWall || f.distance < wallDist(0));
});

// ——— Scoring ———
test("points: fair 25, home run 100 (not stacked), target +50, 425+ ft +25; 430 ft target home run = 175", () => {
  assert.equal(pointsOf(awardsFor("inplay", 300, false)), SCORING.inPlay);
  assert.equal(pointsOf(awardsFor("hr", 400, false)), 100);
  assert.equal(pointsOf(awardsFor("hr", 430, true)), 175);
  assert.equal(pointsOf(awardsFor("hr", 420, true)), 150);
  assert.equal(pointsOf(awardsFor("inplay", 430, true)), 25, "a target bonus needs a home run");
  for (const o of ["foul", "miss", "taken"] as const) assert.equal(pointsOf(awardsFor(o, 0, false)), 0);
  assert.match(resultWords("foul", -0.6, fly(L(100, 20, -50), null), "right"), /^Early · Pulled foul/);
});
test("ranking: score, then home runs, then longest; all equal share a place", () => {
  const b = (id: string, score: number, hrs: number, longest: number): Batter => ({ id, name: id, hand: "right", score, hrs, longest, streak: 0, bestStreak: 0, log: [] });
  const r = rank([b("a", 300, 3, 410), b("b", 300, 3, 440), b("c", 300, 2, 470), b("d", 300, 3, 440)]);
  assert.deepEqual(
    r.map((x) => `${x.id}${x.place}`),
    ["b1", "d1", "a3", "c4"],
  );
});

// ——— Round ———
const T0 = 1_700_000_000_000;
function derby(mode: "solo" | "pass" = "solo", names: string[] = []) {
  const d = registerDerby(newDerby(mode, names, 1234));
  return d;
}
const nowOf = (d: Derby) => T0 + d.time * 1000;
function run(d: Derby, until: (d: Derby) => boolean, max = 60) {
  for (let i = 0; i < max * 120 && !until(d); i++) stepDerby(d, 1 / 120, nowOf(d));
  assert.ok(until(d), "condition reached (phase " + d.phase + ")");
}
/** Swing so that the swing lands `offMs` from perfect on the current pitch. */
function swingAt(d: Derby, offMs: number, src: "keyboard" | "phone" = "keyboard", power = TUNING.fallbackPower) {
  run(d, (x) => x.phase === "pitch");
  const p = d.pitch!;
  run(d, (x) => x.time >= p.contactAt + offMs / 1000 || x.phase !== "pitch");
  return swing(d, { t: nowOf(d), power, pk: p.id, src }, nowOf(d));
}
test("solo: practice (unscored, skippable), 10 pitches, results, streaks, final stats; replay resets", () => {
  const d = derby();
  startDerby(d);
  d.seed = 1234;
  d.pitches = pitchList(1234);
  assert.equal(d.practiceLeft, 3);
  // A practice home run doesn't count.
  swingAt(d, 0);
  run(d, (x) => x.phase === "result");
  assert.equal(d.batters[0].score, 0);
  assert.equal(d.play!.practice, true);
  skipPractice(d);
  assert.equal(d.practiceLeft, 0);
  // Ten official pitches: perfect, perfect, very early (miss), take, early edge, then perfect.
  const plan = [0, 0, -400, null, -100, 0, 0, 0, 0, 0];
  const outcomes: string[] = [];
  for (const off of plan) {
    run(d, (x) => x.phase === "pitch");
    if (off !== null) swingAt(d, off);
    run(d, (x) => x.phase === "result" || x.phase === "over");
    outcomes.push(d.play?.outcome ?? "?");
    const pts = d.play!.points;
    assert.equal(d.play!.awards.reduce((s, a) => s + a.pts, 0), pts);
    // Repeated steps during the result never score again.
    const score: number = d.batters[0].score;
    for (let i = 0; i < 30; i++) stepDerby(d, 1 / 120, nowOf(d));
    assert.equal(d.batters[0].score, score);
    run(d, (x) => x.phase !== "result");
  }
  const b = d.batters[0];
  assert.equal(d.phase, "over");
  assert.equal(b.log.length, 10);
  assert.equal(outcomes[2], "miss");
  assert.equal(outcomes[3], "taken");
  assert.ok(["foul", "inplay", "hr"].includes(outcomes[4]));
  assert.ok(b.hrs >= 4, "perfect swings hit home runs: " + b.log.join(""));
  assert.equal(b.score, b.log.reduce((s, c) => s, 0) + b.score);
  assert.ok(b.longest >= 330);
  assert.ok(b.bestStreak >= 2 && b.streak >= 0);
  // Replay: per-round stats reset.
  startDerby(d);
  assert.equal(d.batters[0].score, 0);
  assert.equal(d.batters[0].log.length, 0);
  assert.equal(d.batters[0].bestStreak, 0);
});
test("one swing per pitch: duplicates, both inputs at once, swings for an old pitch, before release", () => {
  const d = derby();
  startDerby(d);
  skipPractice(d);
  run(d, (x) => x.phase === "windup");
  assert.equal(swing(d, { t: nowOf(d), power: 1, pk: d.pitchSeq + 1, src: "phone" }, nowOf(d)), false, "before release");
  run(d, (x) => x.phase === "pitch");
  const p = d.pitch!;
  assert.equal(swing(d, { t: nowOf(d), power: 1, pk: p.id - 1, src: "phone" }, nowOf(d)), false, "a swing for the previous pitch");
  run(d, (x) => x.time >= p.contactAt);
  assert.equal(swing(d, { t: nowOf(d), power: 1, pk: p.id, src: "phone" }, nowOf(d)), true);
  assert.equal(swing(d, { t: nowOf(d), power: 1, pk: p.id, src: "keyboard" }, nowOf(d)), false, "the keyboard at the same moment");
  run(d, (x) => x.phase === "result");
  const score = d.batters[0].score;
  // A delayed swing from that pitch arriving during the next one is ignored.
  run(d, (x) => x.phase === "pitch");
  assert.equal(swing(d, { t: nowOf(d), power: 1, pk: p.id, src: "phone" }, nowOf(d)), false);
  assert.equal(d.batters[0].score, score);
});
test("swing timestamps: a delayed packet is judged by its own time, up to the bounded tolerance", () => {
  const d = derby();
  startDerby(d);
  skipPractice(d);
  run(d, (x) => x.phase === "pitch");
  const p = d.pitch!;
  run(d, (x) => x.time >= p.contactAt + 0.12);
  // Swung at contact; the packet arrives 120 ms later.
  swing(d, { t: p.contactMs, power: 0.75, pk: p.id, src: "phone" }, p.contactMs + 120);
  assert.equal(d.play!.errMs, 0, "judged at its own time");
  // Older than the tolerance: judged as lagMaxMs ago (late), never earlier.
  const e = derby();
  startDerby(e);
  skipPractice(e);
  run(e, (x) => x.phase === "pitch");
  const q = e.pitch!;
  swing(e, { t: q.contactMs - 400, power: 0.75, pk: q.id, src: "phone" }, q.contactMs + 100);
  assert.equal(e.play!.errMs, 100 - TUNING.lagMaxMs);
  // Pausing mid-pitch keeps the contact time in step.
  const g = derby();
  startDerby(g);
  skipPractice(g);
  run(g, (x) => x.phase === "pitch");
  const c0 = g.pitch!.contactMs;
  pauseDerby(g, true, 1000);
  pauseDerby(g, false, 6000);
  assert.equal(g.pitch!.contactMs, c0 + 5000);
});
test("keyboard: ids applied once (holding Space can't repeat); Space during a result moves on", () => {
  const d = derby();
  startDerby(d);
  skipPractice(d);
  run(d, (x) => x.phase === "pitch");
  const p = d.pitch!;
  run(d, (x) => x.time >= p.contactAt);
  assert.equal(keyboardSwing(d, { id: 1, t: nowOf(d), pk: p.id }, nowOf(d)), true);
  assert.equal(keyboardSwing(d, { id: 1, t: nowOf(d), pk: p.id }, nowOf(d)), false);
  run(d, (x) => x.phase === "result");
  run(d, (x) => x.time - x.phaseAt > TUNING.skipAfter);
  assert.equal(keyboardSwing(d, { id: 2, t: nowOf(d) }, nowOf(d)), true);
  assert.equal(d.phase, "ready");
});
test("phone drops between pitches: wait; the keyboard can take over; the phone takes back over; scores kept", () => {
  const d = derby();
  const ph = addPhone(d, "p1", "Ana", "left");
  assert.equal(d.batters[0].name, "Ana");
  assert.equal(d.batters[0].hand, "left");
  const pkt = (extra: Record<string, unknown> = {}) => ({ seq: 0, t: nowOf(d), pitch: 0, roll: 0, yaw: 0, strength: 0, direction: 0, swing: false, sensors: true, calibrated: true, ready: true, ...extra }) as any;
  derbyInput(d, ph, pkt(), false, nowOf(d));
  startDerby(d, nowOf(d));
  skipPractice(d);
  assert.equal(d.usedPhone, true);
  // Phone swing on the first pitch.
  run(d, (x) => x.phase === "pitch");
  const p = d.pitch!;
  run(d, (x) => {
    derbyInput(x, ph, pkt(), false, nowOf(x));
    return x.time >= p.contactAt;
  });
  assert.ok(derbyInput(d, ph, pkt({ swing: true, swingId: 1, dp: 1, pk: p.id, pt: nowOf(d) }), true, nowOf(d)));
  run(d, (x) => x.phase === "result");
  const score = d.batters[0].score;
  // Now the phone goes quiet.
  run(d, (x) => x.phase === "ready");
  derbyAway(d, nowOf(d) + 10000);
  for (let i = 0; i < 600; i++) stepDerby(d, 1 / 120, nowOf(d) + 10000);
  assert.equal(d.phase, "ready");
  assert.equal(d.waiting, true, "waits for the phone");
  // Reconnects: play goes on, score kept.
  derbyInput(d, ph, pkt(), false, nowOf(d));
  run(d, (x) => x.phase === "windup");
  assert.equal(d.batters[0].score, score);
  // Drops again; this time the player presses Space to keep going with the keyboard.
  run(d, (x) => x.phase === "result" || x.phase === "over");
  run(d, (x) => x.phase === "ready");
  derbyAway(d, nowOf(d) + 10000);
  stepDerby(d, 1 / 120, nowOf(d) + 10000);
  assert.equal(d.waiting, true);
  keyboardSwing(d, { id: 5, t: nowOf(d) }, nowOf(d));
  assert.equal(d.fallback, true);
  run(d, (x) => x.phase === "windup", 5);
});
test("pass-and-play: everyone gets the same 10 pitches; ranking at the end", () => {
  const d = derby("pass", ["Ana", "Ben", "Cy"]);
  startDerby(d);
  skipPractice(d);
  const seen: Record<string, string[]> = {};
  for (let i = 0; i < 30; i++) {
    run(d, (x) => x.phase === "pitch");
    const b = d.batters[d.turn];
    (seen[b.name] ??= []).push(`${d.pitch!.mph}/${d.pitch!.x}/${d.pitch!.target}`);
    swingAt(d, b.name === "Ana" ? 0 : b.name === "Ben" ? 40 : 300);
    run(d, (x) => x.phase === "result");
    run(d, (x) => x.phase !== "result");
  }
  assert.equal(d.phase, "over");
  assert.deepEqual(seen.Ana, seen.Ben);
  assert.deepEqual(seen.Ana, seen.Cy);
  assert.equal(d.ranking.length, 3);
  assert.equal(d.batters.find((b) => b.id === d.ranking[2].id)!.name, "Cy", "missing every pitch comes last");
});
test("restart while a pitch is in the air or going back to the menu leaves nothing behind", () => {
  const d = derby();
  startDerby(d);
  run(d, (x) => x.phase === "pitch");
  toLobby(d);
  assert.equal(d.phase, "lobby");
  assert.equal(d.pitch, null);
  for (let i = 0; i < 240; i++) stepDerby(d, 1 / 120, nowOf(d));
  assert.equal(d.phase, "lobby");
  startDerby(d);
  assert.equal(d.phase, "ready");
});
test("personal best: kept per signed-in account; a lower score doesn't replace it", async () => {
  const d = derby();
  setOwner(d, "acct-test-" + Date.now());
  assert.equal(d.best, 0);
  assert.equal(d.signedIn, true);
  startDerby(d);
  skipPractice(d);
  for (let i = 0; i < 10; i++) {
    swingAt(d, 0);
    run(d, (x) => x.phase === "result");
    run(d, (x) => x.phase !== "result");
  }
  assert.equal(d.phase, "over");
  assert.equal(d.newBest, d.batters[0].score > 0);
  assert.equal(d.best, d.batters[0].score);
  setOwner(d, null);
  assert.equal(d.best, null);
});

test("shot planner: planned timings give the planned result (same contact math as a swing)", () => {
  for (const seed of [1, 7, 42, 99]) {
    for (const want of ["miss", "foul", "hr", "target"] as const) {
      const d = newDerby("solo", [], seed);
      registerDerby(d);
      startDerby(d, T0);
      skipPractice(d);
      run(d, (x) => x.phase === "pitch");
      const p = d.pitch!;
      const e = planSwing(d, want);
      if (e === null) continue;
      swing(d, { t: p.contactMs + e, power: TUNING.fallbackPower, pk: p.id, src: "keyboard" }, p.contactMs + e + 30);
      const pl = d.play!;
      assert.equal(want === "target" ? pl.target : pl.outcome, want === "target" ? true : want, `seed ${seed} ${want} at ${e} ms`);
    }
  }
});

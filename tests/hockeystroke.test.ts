// Synthetic strokes for the "Move" control (tests only). Each stroke is a smooth hand movement
// (minimum-jerk profile) in the level frame; the test turns it into what a phone's motion
// sensor reports for a given grip, with noise and a resting offset, at 60 Hz.
import { test } from "node:test";
import assert from "node:assert/strict";
import { StrokeReader, STROKE, rotation } from "../src/shared/hockey.ts";

type Grip = { alpha: number; beta: number; gamma: number };
function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
function sim(seed = 1) {
  const rand = rng(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
  const r = new StrokeReader();
  let t = 0;
  let grip: Grip = { alpha: 0, beta: 0, gamma: 0 };
  const offset = [0.03, -0.025, 0.02];
  const heading = (g: Grip) => ((g.alpha + 90) * Math.PI) / 180;
  let h = heading(grip);
  function sample(side: number, ahead: number, rate: number, gravity = false) {
    const fx = Math.cos(h),
      fy = Math.sin(h);
    const e = side * fy + ahead * fx,
      n = -side * fx + ahead * fy,
      up = gravity ? 9.81 : 0;
    const R = rotation(grip.alpha, grip.beta, grip.gamma);
    // Phone frame = Rᵀ · level frame.
    const a: [number, number, number] = [0, 1, 2].map(
      (i) => R[i] * e + R[3 + i] * n + R[6 + i] * up + offset[i] + 0.04 * gauss(),
    ) as [number, number, number];
    r.orientation(grip.alpha, grip.beta, grip.gamma);
    r.motion(a, rate + Math.abs(gauss()) * 2, t, gravity);
    t += 1000 / 60;
  }
  function rest(seconds: number, gravity = false) {
    for (let i = 0; i < seconds * 60; i++) sample(0, 0, 1, gravity);
  }
  /** Move the hand dx to the right and dy forward (metres) over T seconds. */
  function stroke(dx: number, dy: number, T = 0.35, gravity = false) {
    const steps = Math.round(T * 60);
    for (let i = 1; i <= steps; i++) {
      const u = i / steps,
        k = (60 * u - 180 * u * u + 120 * u ** 3) / (T * T);
      sample(dx * k, dy * k, 60, gravity);
    }
  }
  function hold(g: Grip) {
    grip = g;
    h = heading(g);
    r.orientation(g.alpha, g.beta, g.gamma);
    r.center();
    rest(0.4);
  }
  return { r, rest, stroke, hold, sample, setGrip: (g: Grip) => (grip = g) };
}
const gain = STROKE.gains[1];

test("Hockey Move · a stroke right moves the mallet right by the stroke times the gain", () => {
  const s = sim(3);
  s.hold({ alpha: 37, beta: 0, gamma: 0 });
  s.stroke(0.2, 0);
  s.rest(0.3);
  assert.ok(Math.abs(s.r.x - 0.2 * gain) < 0.2 * gain * 0.15, "x " + s.r.x);
  assert.ok(Math.abs(s.r.y) < 0.03, "cross-talk " + s.r.y);
});

test("Hockey Move · forward and back strokes move the mallet forward and back", () => {
  const s = sim(4);
  s.hold({ alpha: -120, beta: 0, gamma: 0 });
  s.stroke(0, 0.15);
  s.rest(0.3);
  assert.ok(Math.abs(s.r.y - 0.15 * gain) < 0.15 * gain * 0.15, "y " + s.r.y);
  s.stroke(0, -0.15);
  s.rest(0.3);
  assert.ok(Math.abs(s.r.y) < 0.04, "back home " + s.r.y);
});

test("Hockey Move · tilting the phone changes nothing, only sliding it does", () => {
  const flat = sim(5),
    tipped = sim(5);
  flat.hold({ alpha: 10, beta: 0, gamma: 0 });
  tipped.hold({ alpha: 10, beta: 32, gamma: -24 });
  for (const s of [flat, tipped]) {
    s.stroke(-0.18, 0.08);
    s.rest(0.3);
  }
  assert.ok(Math.abs(flat.r.x - tipped.r.x) < 0.03, flat.r.x + " vs " + tipped.r.x);
  assert.ok(Math.abs(flat.r.y - tipped.r.y) < 0.03, flat.r.y + " vs " + tipped.r.y);
  // Pure tilt: rock the phone 35° and back with no hand travel.
  const s = sim(6);
  s.hold({ alpha: 0, beta: 0, gamma: 0 });
  for (let i = 0; i <= 24; i++) {
    s.setGrip({ alpha: 0, beta: 35 * Math.sin((i / 24) * Math.PI), gamma: 0 });
    s.sample(0, 0, 90);
  }
  s.rest(0.3);
  assert.ok(Math.hypot(s.r.x, s.r.y) < 0.015, "tilt moved " + Math.hypot(s.r.x, s.r.y));
});

test("Hockey Move · sensors that include gravity read the same as linear acceleration", () => {
  const a = sim(7),
    b = sim(7);
  a.hold({ alpha: 50, beta: 20, gamma: 10 });
  b.hold({ alpha: 50, beta: 20, gamma: 10 });
  a.stroke(0.12, 0.1);
  b.stroke(0.12, 0.1, 0.35, true);
  a.rest(0.3);
  b.rest(0.3, true);
  assert.ok(Math.abs(a.r.x - b.r.x) < 0.02 && Math.abs(a.r.y - b.r.y) < 0.02);
});

test("Hockey Move · holding still for ten seconds does not drift", () => {
  const s = sim(8);
  s.hold({ alpha: 0, beta: 5, gamma: 3 });
  s.rest(10);
  assert.ok(Math.hypot(s.r.x, s.r.y) < 0.01, "drift " + Math.hypot(s.r.x, s.r.y));
});

test("Hockey Move · thirty random strokes keep direction and come back close to where they should", () => {
  const s = sim(9),
    rand = rng(99);
  s.hold({ alpha: 140, beta: 12, gamma: -8 });
  let x = 0,
    y = 0,
    worst = 0;
  for (let i = 0; i < 30; i++) {
    // Stay inside the half so the rails don't re-anchor anything.
    const dx = (rand() - 0.5) * 0.3 - x * 0.5,
      dy = (rand() - 0.5) * 0.2 - y * 0.5;
    const before = [s.r.x, s.r.y];
    s.stroke(dx, dy, 0.25 + rand() * 0.25);
    s.rest(0.15 + rand() * 0.3);
    x += dx;
    y += dy;
    // Every stroke goes the way the hand went.
    const mx = s.r.x - before[0],
      my = s.r.y - before[1];
    if (Math.hypot(dx, dy) > 0.05) assert.ok(mx * dx + my * dy > 0, "stroke " + i + " went the wrong way");
    worst = Math.max(worst, Math.hypot(s.r.x - x * gain, s.r.y - y * gain));
  }
  assert.ok(worst < 0.09, "worst error " + worst.toFixed(3) + " m");
});

test("Hockey Move · the target stays on the player's half for both teams", () => {
  const s = sim(10);
  s.hold({ alpha: 0, beta: 0, gamma: 0 });
  s.stroke(2, 2, 0.5);
  s.rest(0.2);
  for (const team of [0, 1]) {
    const t = s.r.target(team);
    assert.ok(Math.abs(t.y) <= 0.5 && (team ? t.x > 0 : t.x < 0), JSON.stringify(t));
  }
  const home = new StrokeReader().target(0);
  assert.ok(Math.abs(home.x + STROKE.home) < 1e-9 && home.y === 0);
  assert.ok(new StrokeReader().target(1).x > 0);
});

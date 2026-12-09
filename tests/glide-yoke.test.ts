/**
 * Sportle Sky Glide yoke: centre and range from setup, dead zone, response curve, both landscape
 * grips, 60 Hz vs 120 Hz phones, invert pitch, sensitivity and the optional gestures. Sensor input
 * here is synthetic (no phone hardware).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { DEAD_ZONE, DEFAULT_YOKE, YokeGestures, YokeReader, bankAngle, curve, learnYoke, pitchAngle, upOf } from "../src/shared/glideyoke.ts";
import type { Vec3 } from "../src/shared/glideyoke.ts";

/**
 * World-up in the phone's axes for a phone held sideways, screen toward you: banked `turn` degrees
 * left (like a wheel) and leaning `lean` degrees with the top edge away from you. grip 1 = the
 * phone's +x edge up, grip -1 = the other way round.
 */
function yoke(turn: number, lean = 0, grip = 1): Vec3 {
  const th = ((grip > 0 ? 90 : -90) + turn) * (Math.PI / 180),
    l = lean * (Math.PI / 180);
  return [Math.cos(l) * Math.sin(th), Math.cos(l) * Math.cos(th), Math.sin(l)];
}
/** Set up a reader the way the phone does: centre, then left, right, forward and back. */
function setup(grip: number, left = 40, right = 40, fwd = 25, back = 25) {
  const r = new YokeReader();
  r.setCenter(yoke(0, 0, grip));
  const res = learnYoke(r.center, r.pitch0, bankAngle(yoke(left, 0, grip)), bankAngle(yoke(-right, 0, grip)), pitchAngle(yoke(0, fwd, grip)), pitchAngle(yoke(0, -back, grip)));
  assert.ok(res.ok, JSON.stringify(res));
  if (res.ok) r.profile = res.profile;
  return r;
}
/** Hold one pose for `ms` at `hz` and return the reader. */
function hold(r: YokeReader, u: Vec3, ms: number, hz = 60, t0 = r.at < 0 ? 0 : r.at) {
  const dt = 1000 / hz;
  for (let t = dt; t <= ms + 1e-6; t += dt) r.feed(u, t0 + t);
  return r;
}

test("yoke: the real deviceorientation math agrees with the test poses for both grips", () => {
  // Turning 30° left like a wheel adds 30° to the bank angle whichever edge is up.
  for (const [grip, base] of [
    [1, upOf(0, 0, -90)],
    [-1, upOf(0, 0, 89.9)],
  ] as const) {
    const left = grip > 0 ? upOf(0, -30, -90) : upOf(0, 30, 89.9);
    const d = bankAngle(left) - bankAngle(base);
    assert.ok(Math.abs(d - 30) < 0.5, `grip ${grip}: ${d}`);
    // Tipping the top edge away (gamma toward 0 by 20°) leans +20°: a dive, for both grips.
    const away = upOf(0, 0, grip > 0 ? -70 : 70);
    assert.ok(Math.abs(pitchAngle(away) - pitchAngle(base) - 20) < 0.5, `grip ${grip} lean`);
  }
});

test("yoke: centre and range from setup, dead zone, curve, both landscape grips", () => {
  for (const grip of [1, -1]) {
    const r = setup(grip, 40, 50, 20, 30);
    assert.ok(Math.abs(r.profile.left - 40) < 0.5 && Math.abs(r.profile.right - 50) < 0.5, JSON.stringify(r.profile));
    assert.ok(Math.abs(r.profile.fwd - 20) < 0.5 && Math.abs(r.profile.back - 30) < 0.5, JSON.stringify(r.profile));
    // Centre: nothing.
    hold(r, yoke(0, 0, grip), 400);
    assert.equal(r.bank, 0);
    assert.equal(r.pitch, 0);
    // Inside the dead zone: still nothing.
    hold(r, yoke(40 * 0.85 * DEAD_ZONE * 0.8, 0, grip), 400);
    assert.equal(r.bankRaw, 0, "small wobble is ignored");
    // Full left and full right (85% of the learned range is full input).
    hold(r, yoke(40, 0, grip), 400);
    assert.ok(r.bank < -0.97, `grip ${grip} left ${r.bank}`);
    hold(r, yoke(-50, 0, grip), 400);
    assert.ok(r.bank > 0.97, `grip ${grip} right ${r.bank}`);
    // Half way: gentler than linear (the curve gives fine control near the centre).
    hold(r, yoke(-25, 0, grip), 400);
    assert.ok(r.bank > 0.2 && r.bank < 0.5, `half bank ${r.bank}`);
    // Pitch: top edge away = dive (+), toward you = climb (−).
    hold(r, yoke(0, 20, grip), 400);
    assert.ok(r.pitch > 0.97, `dive ${r.pitch}`);
    hold(r, yoke(0, -30, grip), 400);
    assert.ok(r.pitch < -0.97, `climb ${r.pitch}`);
  }
  // The curve itself: 0 → 0, 1 → 1, monotonic, below linear in between.
  assert.equal(curve(0), 0);
  assert.equal(curve(1), 1);
  for (let u = 0.05; u < 1; u += 0.05) {
    assert.ok(curve(u) < u + 1e-9 && curve(u) > curve(u - 0.05));
  }
});

test("yoke: setup refuses a range that is too small or banked the same way twice", () => {
  const r = new YokeReader();
  r.setCenter(yoke(0));
  const c = r.center;
  assert.equal(learnYoke(c, 0, bankAngle(yoke(5)), bankAngle(yoke(-40)), 20, -20).ok, false);
  assert.equal(learnYoke(c, 0, bankAngle(yoke(30)), bankAngle(yoke(35)), 20, -20).ok, false);
  assert.equal(learnYoke(c, 0, bankAngle(yoke(30)), bankAngle(yoke(-30)), 3, -20).ok, false, "pitch range too small");
  assert.equal(learnYoke(c, 0, bankAngle(yoke(30)), bankAngle(yoke(-30)), 20, -20).ok, true);
});

test("yoke: 60 Hz and 120 Hz phones fly the same (time-based smoothing)", () => {
  const a = setup(1),
    b = setup(1);
  // Same moves over the same time: bank right, then dive, then back to centre.
  const moves: [Vec3, number][] = [
    [yoke(-30, 0), 120],
    [yoke(-30, 18), 90],
    [yoke(0, 0), 150],
  ];
  for (const [u, ms] of moves) {
    hold(a, u, ms, 60);
    hold(b, u, ms, 120);
    assert.ok(Math.abs(a.bank - b.bank) < 0.03, `bank ${a.bank} vs ${b.bank}`);
    assert.ok(Math.abs(a.pitch - b.pitch) < 0.03, `pitch ${a.pitch} vs ${b.pitch}`);
  }
  // Smoothing takes the edge off a single jerky reading but settles within ~0.25 s.
  const r = setup(1);
  hold(r, yoke(0), 200);
  r.feed(yoke(-40), r.at + 16);
  assert.ok(r.bank > 0 && r.bank < 0.4, `one reading moves it only part way: ${r.bank}`);
  hold(r, yoke(-40), 250);
  assert.ok(r.bank > 0.97);
});

test("yoke: invert pitch and sensitivity", () => {
  const r = setup(1);
  r.invert = true;
  hold(r, yoke(0, 25), 400);
  assert.ok(r.pitch < -0.97, "inverted: top edge away climbs");
  hold(r, yoke(0, -25), 400);
  assert.ok(r.pitch > 0.97, "inverted: toward you dives");
  r.invert = false;
  const at = (s: "gentle" | "normal" | "sharp") => {
    r.sensitivity = s;
    hold(r, yoke(-15), 400);
    return r.bank;
  };
  const g = at("gentle"),
    n = at("normal"),
    sh = at("sharp");
  assert.ok(g < n && n < sh, `${g} < ${n} < ${sh}`);
  // The standard profile (Skip) is sensible.
  assert.ok(DEFAULT_YOKE.left > 20 && DEFAULT_YOKE.fwd > 10);
});

test("yoke gestures: flick and shake only on sharp jerks, never from banking and pitching", () => {
  const g = new YokeGestures();
  const up: Vec3 = [1, 0, 0];
  let t = 0;
  // Ordinary flying: a few m/s² of movement for 3 s.
  for (let i = 0; i < 180; i++) {
    t += 16;
    const out = g.feed([Math.sin(i / 5) * 3, Math.cos(i / 7) * 3, Math.sin(i / 3) * 2], up, t);
    assert.equal(out, null);
  }
  // A sharp upward flick (along world-up).
  let got: string | null = null;
  for (let i = 0; i < 6 && !got; i++) got = g.feed([16, 0, 0], up, (t += 16));
  assert.equal(got, "flick");
  // A shake: hard jolts back and forth.
  t += 1500;
  got = null;
  for (let i = 0; i < 12 && got !== "shake"; i++) got = g.feed([0, i % 2 ? 18 : -18, 0], up, (t += 40));
  assert.equal(got, "shake");
});

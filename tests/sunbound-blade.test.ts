// SUNBOUND: the phone as a katana, from synthetic sensor data (not a real phone).
import test from "node:test";
import assert from "node:assert/strict";
import { BladeReader, cleanOptions, guarding, leanOf, phoneQuat, earthToView, tipOnScreen, type BladeEvent } from "../src/shared/sunboundblade.ts";
import { NEUTRAL, bladeFrom, qangle, qrot, qmul, type V3 } from "../src/shared/sunbound.ts";
import { rotation } from "../src/shared/hockey.ts";
import { hold, move, CUTS, type Pose } from "../scripts/sunbound-motion.mjs";

class Phone {
  r: BladeReader;
  t = 1000;
  hz: number;
  got: BladeEvent[] = [];
  base: Pose;
  noise = 0;
  constructor(opt = {}, base: Pose = {}, hz = 60) {
    this.r = new BladeReader(opt);
    this.base = base;
    this.hz = hz;
    this.rest(0.1);
    assert.equal(this.r.calibrate(), "");
    this.rest(0.3);
  }
  one(a: { alpha: number; beta: number; gamma: number }) {
    this.t += 1000 / this.hz;
    const n = () => (Math.random() - 0.5) * 2 * this.noise;
    const e = this.r.orientation(a.alpha + n(), a.beta + n(), a.gamma + n(), this.t);
    if (e) this.got.push(e);
  }
  rest(s: number, p: Pose = {}) {
    for (let i = 0; i < s * this.hz; i++) this.one(hold({ ...this.base, ...p }));
  }
  go(from: Pose, to: Pose, ms: number) {
    for (const a of move({ ...this.base, ...from }, { ...this.base, ...to }, ms, this.hz)) this.one(a);
  }
}
const near = (a: number, b: number, e: number, m = "") => assert.ok(Math.abs(a - b) <= e, `${m} ${a} vs ${b}`);

test("phone angles become the same rotation as the tested matrix", () => {
  for (const [a, b, g] of [[0, 0, 0], [30, 40, -20], [200, -70, 80], [350, 120, 10], [90, 90, 45]]) {
    const R = rotation(a, b, g),
      q = phoneQuat(a, b, g);
    for (const [i, v] of ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).entries()) {
      const r = qrot(q, v);
      for (let k = 0; k < 3; k++) near(r[k], R[k * 3 + i], 1e-9);
    }
  }
  // Facing north: east is right, north is forward, up is up.
  const v = earthToView(Math.PI / 2);
  for (const [e, w] of [[[1, 0, 0], [1, 0, 0]], [[0, 1, 0], [0, 0, -1]], [[0, 0, 1], [0, 1, 0]]] as [V3, V3][]) qrot(v, e).forEach((x, i) => near(x, w[i], 1e-9));
});
test("calibration puts the blade in the neutral pose from any compass direction", () => {
  for (const heading of [0, 90, 200, 310]) {
    const p = new Phone({}, { heading });
    assert.ok(qangle(p.r.q, NEUTRAL) < 0.02, "neutral at heading " + heading);
    const before = qrot(p.r.q, [0, 1, 0]);
    p.go({}, { right: 25 }, 900);
    p.rest(0.4, { right: 25 });
    const d = qrot(p.r.q, [0, 1, 0]);
    assert.ok(d[0] > before[0] + 0.25, "turning the hand right moves the tip right at heading " + heading);
    p.go({ right: 25 }, { up: -25 }, 900);
    p.rest(0.4, { up: -25 });
    assert.ok(qrot(p.r.q, [0, 1, 0])[1] < before[1] - 0.2, "tipping the hand down lowers the tip");
  }
});
test("a phone held flat or upside down is refused with advice", () => {
  const r = new BladeReader();
  assert.match(r.calibrate(), /No sensor/);
  const up = hold({ lean: 0 });
  r.orientation(up.alpha, up.beta, up.gamma, 10);
  assert.match(r.calibrate(), /Tip the top/);
  const down = hold({ lean: 150 });
  r.orientation(down.alpha, down.beta, down.gamma, 20);
  assert.match(r.calibrate(), /Point the top/);
});
test("the blade follows roll, and rolling fast never attacks", () => {
  const p = new Phone();
  const e0 = qrot(p.r.q, [0, 0, -1]);
  for (let i = 0; i < 6; i++) {
    p.go({ roll: 0 }, { roll: 80 }, 130);
    p.go({ roll: 80 }, { roll: 0 }, 130);
  }
  assert.equal(p.got.length, 0);
  p.go({ roll: 0 }, { roll: 60 }, 300);
  p.rest(0.3, { roll: 60 });
  assert.ok(qangle(p.r.q, NEUTRAL) > 0.8, "roll turned the edge");
  assert.ok(qrot(p.r.q, [0, 0, -1])[0] !== e0[0]);
});
test("every slash direction is recognised from a compact swing, at 60 and 100 Hz", () => {
  for (const hz of [60, 100])
    for (const heading of [90, 230])
      for (const [name, [a, b]] of Object.entries(CUTS)) {
        const p = new Phone({}, { heading }, hz);
        p.go({}, a, 420);
        p.rest(0.25, a);
        assert.equal(p.got.length, 0, `winding up for ${name} is not an attack (${p.got[0]?.dir} ${p.got[0]?.speed})`);
        p.go(a, b, 190);
        assert.equal(p.got.length, 1, `${name} at ${hz} Hz read ${p.got.map((g) => g.dir)}`);
        assert.equal(p.got[0].dir, name);
        p.go(b, {}, 520);
        p.rest(0.2);
        assert.equal(p.got.length, 1, `coming home after ${name} is not an attack`);
      }
});
test("an attack is read before the swing ends, and harder swings score higher", () => {
  const power = (ms: number) => {
    const p = new Phone();
    p.go({}, CUTS.left[0], 400);
    p.rest(0.2, CUTS.left[0]);
    const t0 = p.t;
    let at = 0;
    for (const a of move(CUTS.left[0], CUTS.left[1], ms, 60)) {
      p.one(a);
      if (p.got.length && !at) at = p.t - t0;
    }
    assert.ok(at > 0 && at < ms * 0.75, `read after ${at} of ${ms} ms`);
    return p.got[0].p;
  };
  assert.ok(power(150) > power(260) + 0.15);
});
test("small, slow and shaky movements never attack", () => {
  const p = new Phone();
  p.noise = 0.35;
  p.rest(4);
  p.go({}, { right: 30, up: 10 }, 900);
  p.go({ right: 30, up: 10 }, { right: -30, up: -15 }, 1000);
  p.go({ right: -30, up: -15 }, {}, 900);
  for (let i = 0; i < 40; i++) {
    const a = { right: (i % 2 ? 1 : -1) * 5, up: 0 };
    p.go({ right: -a.right }, a, 70);
  }
  assert.deepEqual(p.got.map((g) => g.dir), []);
});
test("a deliberate return cut makes a combo", () => {
  const p = new Phone();
  p.go({}, CUTS.left[0], 400);
  p.rest(0.2, CUTS.left[0]);
  p.go(CUTS.left[0], CUTS.left[1], 170);
  p.rest(0.12, CUTS.left[1]);
  p.go(CUTS.left[1], CUTS.left[0], 160);
  assert.deepEqual(p.got.map((g) => g.dir), ["left", "right"]);
  assert.ok(p.got[1].id > p.got[0].id);
});
test("a push along the blade is a thrust on either sign convention; a push sideways is not", () => {
  for (const sign of [1, -1]) {
    const p = new Phone({}, {}, 60);
    const a = hold();
    const q = phoneQuat(a.alpha, a.beta, a.gamma);
    // Earth up in phone axes = what a resting accelerometer reads (or its opposite).
    const inv: [number, number, number, number] = [-q[0], -q[1], -q[2], q[3]];
    const g = qrot(inv, [0, 0, 9.81 * sign]);
    for (let i = 0; i < 30; i++) p.r.motion([0, 0, 0], g, (p.t += 16));
    assert.equal(p.r.calibrate(), "");
    p.rest(0.2);
    const push = (v: V3) => {
      const got: string[] = [];
      for (let i = 0; i < 8; i++) {
        p.one(a);
        const e = p.r.motion([v[0] * sign, v[1] * sign, v[2] * sign], g, p.t);
        if (e) got.push(e.dir);
      }
      p.rest(0.6);
      return got;
    };
    assert.deepEqual(push([0, 18, 0]), ["thrust"]);
    assert.deepEqual(push([18, 0, 0]), []);
    assert.deepEqual(push([0, 5, 0]), []);
    assert.ok(Math.hypot(...p.r.off) < 0.02, "the hand springs back");
  }
});
test("the hand offset stays small and returns to rest whatever the sensor does", () => {
  const p = new Phone();
  for (let i = 0; i < 300; i++) {
    p.one(hold());
    p.r.motion([6, 6, 6], [0, 0, 9.81], p.t);
    assert.ok(Math.hypot(...p.r.off) <= 0.1301);
  }
  p.rest(1);
  assert.ok(Math.hypot(...p.r.off) < 0.005);
});
test("a wandering compass walks back to centre while the blade is held still", () => {
  const p = new Phone({ deadZone: 0 });
  const off = () => qangle(p.r.q, NEUTRAL);
  p.go({ heading: 90 }, { heading: 98 }, 6000);
  const before = off();
  for (let i = 0; i < 60 * 4; i++) p.one(hold({ heading: 98 }));
  assert.ok(off() < before * 0.6 && off() < 0.06, `${before} → ${off()}`);
  assert.equal(p.got.length, 0);
});
test("a sensor gap is a jump, not a cut", () => {
  const p = new Phone();
  p.t += 900;
  p.one(hold({ right: -60 }));
  p.rest(0.2, { right: -60 });
  assert.equal(p.got.length, 0);
});
test("guard poses, and steering by leaning", () => {
  assert.equal(guarding(NEUTRAL, 0), false);
  assert.equal(guarding(bladeFrom([-0.95, 0.2, -0.2], [0, 0, -1]), 0.2), true);
  assert.equal(guarding(bladeFrom([0.02, 1, -0.1], [0, 0, -1]), 0.2), true);
  assert.equal(guarding(bladeFrom([-0.95, 0.2, -0.2], [0, 0, -1]), 9), false);
  assert.deepEqual(leanOf(NEUTRAL), [0, 0]);
  const p = new Phone();
  p.rest(1.2, { right: 30 });
  assert.ok(leanOf(p.r.q)[0] > 0.4);
  p.rest(1.2, { up: -25 });
  assert.ok(leanOf(p.r.q)[1] > 0.4);
});
test("tip movement reads as screen directions however the blade points", () => {
  const chop: V3 = [0, 0, -1];
  assert.ok(tipOnScreen([0, 1, 0], chop)[1] < -0.95, "upright blade falling forward is down");
  assert.ok(tipOnScreen([0, 0, -1], [0, -1, 0])[1] < -0.95);
  assert.ok(tipOnScreen([0, 0.8, 0.6], [0, 0.6, -0.8])[1] < -0.95, "from over the shoulder too");
  assert.ok(tipOnScreen([1, 0, 0], [0, 0, -1])[0] < -0.9, "sweeping in from the right is left");
});
test("settings from storage are made safe", () => {
  assert.deepEqual(cleanOptions({ sensitivity: 99, hand: 7, smoothing: "x" }), { ...cleanOptions(null), sensitivity: 2 });
  assert.equal(cleanOptions({ hand: -1 }).hand, -1);
  void qmul;
});
test("winding up briskly is not a cut; the cut that follows is", () => {
  for (const dir of ["left", "right", "down"] as const) {
    const p = new Phone();
    p.go({}, CUTS[dir][0], 270);
    p.go(CUTS[dir][0], CUTS[dir][1], 190);
    p.rest(0.13, CUTS[dir][1]);
    p.go(CUTS[dir][1], {}, 380);
    assert.deepEqual(p.got.map((g) => g.dir), [dir]);
  }
});

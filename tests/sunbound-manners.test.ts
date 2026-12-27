/** SUNBOUND, Reenacted: soldiers keep their places when somebody walks at them, step aside once if they must, and walk home. */
import test from "node:test";
import assert from "node:assert/strict";
import { MANNERS, Manners, type Passer } from "../src/client/sunboundmanners.ts";
import { crowd } from "../scripts/dev/sunbound-crowd.ts";
const none = () => {}, dt = 1 / 60;
test("walked at, neither army slides, jumps, or opens a ring", () => {
  for (const r of [crowd(1, false), crowd(0, false), crowd(1, true)]) {
    assert.ok(r["farthest from own place (m)"] <= MANNERS.most + 0.1, JSON.stringify(r));
    assert.ok(r["fastest slide (m/s)"] < 3, JSON.stringify(r));
    assert.equal(r["jumps over 35 cm"], 0);
    assert.equal(r["most moved aside at once"], 0);
  }
});
const walk = (m: Manners, id: number, from: number, speed: number, seconds: number, each: (o: { x: number; z: number }, t: number, d: number) => void, side = 0.1) => {
  for (let i = 0; i < seconds * 60; i++) {
    const t = i * dt, z = from - speed * t, p: Passer = { x: side, z, y: 0, vx: 0, vz: -speed, r: 0.86, live: true };
    m.begin([], 0, 0);
    const o = m.step(id, 0, 0, 0, 0, [p], true, t, dt, none) ?? { x: 0, z: 0 };
    each(o, t, Math.hypot(o.x - p.x, o.z - p.z));
  }
};
test("somebody walked straight at takes one step to one side, out of the way in time, and steps back", () => {
  for (const speed of [1.2, 3.6]) {
    const m = new Manners();
    let least = 9, sides = new Set<number>(), last = { x: 9, z: 9 }, fast = 0, was = { x: 0, z: 0 };
    walk(m, 1040, 6, speed, 6 + 8 / speed, (o, _t, d) => { least = Math.min(least, d); if (Math.abs(o.x) > 0.2) sides.add(Math.sign(o.x)); fast = Math.max(fast, Math.hypot(o.x - was.x, o.z - was.z) / dt); last = o; was = { ...o }; });
    assert.ok(least > 0.55, speed + " m/s: came within " + least.toFixed(2));
    assert.equal(sides.size, 1, "one side, and it stays that side");
    assert.ok(fast < 2, "never faster than a step: " + fast);
    assert.ok(Math.hypot(last.x, last.z) < 0.05, "and home again: " + JSON.stringify(last));
  }
});
test("whoever is not in the way does not move, only looks", () => {
  const m = new Manners();
  walk(m, 1041, 6, 2, 6, (o) => assert.ok(Math.hypot(o.x, o.z) < 1e-6), 1.6);
});
test("released from a fight they walk home from where they stood", () => {
  const m = new Manners();
  m.begin([{ man: 1042, x: 9, z: 4, s: "circle" }], 0, 0);
  let was: [number, number] = [9, 4], fast = 0;
  for (let i = 0; i < 60 * 9; i++) {
    m.begin([], 0, 0);
    const o = m.step(1042, 0, 0, 0, 0, [], true, i * dt, dt, none);
    const at: [number, number] = o ? [o.x, o.z] : [0, 0];
    fast = Math.max(fast, Math.hypot(at[0] - was[0], at[1] - was[1]) / dt);
    was = at;
  }
  assert.ok(fast < 3 && Math.hypot(...was) < 0.05, "at " + was + ", fastest " + fast);
});
test("between two people squeezing past, nobody rocks from side to side", () => {
  const m = new Manners();
  let turns = 0, dir = 0;
  for (let i = 0; i < 60 * 8; i++) {
    const t = i * dt, a: Passer = { x: 0.5, z: 5 - t * 1.4, y: 0, vx: 0, vz: -1.4, r: 0.86, live: true }, b: Passer = { x: -0.5, z: -5 + t * 1.4, y: 0, vx: 0, vz: 1.4, r: 0.86, live: true };
    m.begin([], 0, 0);
    const o = m.step(1043, 0, 0, 0, 0, [a, b], true, t, dt, none);
    if (o && Math.abs(o.vx) > 0.25 && Math.sign(o.vx) !== dir) (turns++, (dir = Math.sign(o.vx)));
  }
  assert.ok(turns <= 3, "changed direction " + turns + " times");
});

import assert from "node:assert/strict";
import test from "node:test";
import { Blasts, LIMIT } from "../src/client/sunboundblast.ts";
import { Bodies, flung, fly } from "../src/client/sunboundbodies.ts";
import { Motes } from "../src/client/sunboundmotes.ts";
import type { Kit } from "../src/client/sunboundfront.ts";

/** Enough of a kit to step the pieces without a screen. */
const kit = (t = { now: 0 }) => ({ get t() { return t.now; }, dt: 1 / 60, low: false, c: {}, rel: (x: number, y: number, z: number) => [x, y, z], vis: () => true, puff: () => {}, host: () => {}, ring: () => {}, burst: () => {}, gust: () => {} }) as unknown as Kit;
const run = (b: Blasts, k: Kit, t: { now: number }, s: number, each?: () => void) => { for (let i = 0; i < s * 60; i++) (t.now += 1 / 60), b.step(k), each?.(); };

test("what is thrown comes down, stops on the ground and lies still", () => {
  const t = { now: 0 }, k = kit(t), b = new Blasts();
  b.floor = () => 0.5;
  b.shed([0, 0.6, 0], 3, 40);
  b.toss([0, 1.6, 0], [3, 5, 1], "loose:0");
  run(b, k, t, 6);
  assert.ok(b.chunks.length > 30);
  for (const c of b.chunks) {
    assert.ok(c.p.every(Number.isFinite) && c.p[1] >= 0.5 - 1e-6, "never through the ground");
    if (c.s < 0.8) assert.equal(c.rest, 1, `still moving after six seconds: ${JSON.stringify(c)}`);
  }
  const was = b.chunks.map((c) => [...c.p]);
  run(b, k, t, 0.5);
  b.chunks.forEach((c, i) => c.rest && assert.deepEqual(c.p, was[i] ?? c.p));
});

test("a wall sends it back, and nothing passes through", () => {
  const t = { now: 0 }, k = kit(t), b = new Blasts();
  b.floor = () => 0;
  b.floor = () => 0.5;
  b.walls = (p, d, far) => { if (d[0] <= 0) return null; const q = (4 - p[0]) / d[0]; return q >= 0 && q <= far ? { d: q, n: [-1, 0, 0] } : null; };
  b.shed([0, 1.2, 0], 5, 60);
  const big = b.chunks.filter((c) => c.s > 0.2).slice(0, 30);
  for (const c of big) (c.v = [14, 5, 0]), (c.s = 0.3);
  run(b, k, t, 3);
  assert.ok(big.length > 5);
  for (const c of big) assert.ok(c.p[0] < 4.3, `went through to ${c.p[0]}`);
});

test("a second blast throws up what the first one left, and the pool never grows past its limit", () => {
  const t = { now: 0 }, k = kit(t), b = new Blasts();
  b.floor = () => 0.5;
  b.shed([0, 0.6, 0], 2, 30);
  run(b, k, t, 5);
  const near = b.chunks.filter((c) => c.rest && Math.hypot(c.p[0], c.p[2]) < 9);
  assert.ok(near.length);
  b.go(k, [0, 0.5, 0], 3, { ground: true });
  assert.ok(near.every((c) => !c.rest && c.v[1] > 0));
  for (let i = 0; i < 40; i++) b.go(k, [i, 0.5, 0], 6, { ground: true });
  assert.ok(b.chunks.length <= LIMIT.chunks);
});

test("whoever stands by a blast is knocked back and finds their feet again; whoever is far off is not", () => {
  const b = new Bodies(), step = (n: number) => { for (let i = 0; i < n; i++) { b.begin(); b.want(1, 2, 0, 0, false); b.want(2, 40, 0, 0, false); b.step(1 / 60); } };
  step(10);
  b.blast(0, 0, 3);
  step(12);
  const one = b.get(1)!, two = b.get(2)!;
  assert.ok(one.x > 2.4 && one.reel > 0, `pushed to ${one.x}`);
  assert.ok(Math.abs(two.x - 40) < 0.01 && two.reel === 0);
  step(240);
  assert.ok(Math.abs(one.x - 2) < 0.15 && one.reel === 0, `back at ${one.x}`);
});

test("a body thrown hard comes off the ground once, slides, and stops", () => {
  let hopped = 0;
  for (let id = 0; id < 60; id++) {
    const f = flung(id, 1, 0.4, 5), p = { x: 0, z: 0 };
    let hits = 0, i = 0;
    for (; i < 600 && !(f.down && Math.hypot(f.vx, f.vz) < 0.05); i++) if (fly(f, p, 1 / 60)) hits++;
    assert.ok(i < 400 && hits >= 1 && hits <= 2, `${id}: ${hits} after ${i}`);
    assert.ok(Math.hypot(p.x, p.z) < 30 && f.up === 0);
    if (hits === 2) hopped++;
  }
  assert.ok(hopped > 20, `${hopped} came off the ground`);
});

test("a blast pushes smoke out, and leaves sparks and far smoke alone", () => {
  const m = new Motes(50);
  m.add({ x: 2, y: 1, z: 0, age: 0.5, life: 5 });
  m.add({ x: 2, y: 1, z: 0, age: 0.5, life: 5, stretch: 0.1 });
  m.add({ x: 60, y: 1, z: 0, age: 0.5, life: 5 });
  m.gust(0, 1, 0, 10, 12);
  const a = (m as unknown as { a: Float64Array }).a, N = a.length / 50;
  assert.ok(a[3] > 5 && a[N + 3] === 0 && a[2 * N + 3] === 0);
});

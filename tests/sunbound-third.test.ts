import test from "node:test";
import assert from "node:assert/strict";
import { Closely, Elbow, Fighter, bestView, cutBody, inTheWay, movers, overFloor, roomFor, swept, type Doing } from "../src/client/sunboundbody.ts";
import { REST, qrot, type V3 } from "../src/shared/sunbound.ts";
import { standOf, goneFrom } from "../src/shared/sunboundworld.ts";
import { MARKET } from "../src/shared/sunboundafter.ts";

const seen = (o: Record<string, unknown> = {}) => ({ kit: { arm: "blade" }, props: {}, ride: null, sled: null, mission: "ashes", ...o }) as unknown as Parameters<typeof bestView>[0];
const M = { aim: 0, tight: false, close: false };
const doing = (o: Partial<Doing> = {}): Doing => ({ yaw: 0, pitch: 0, to: 0, speed: 0, phase: 0, sw: null, guard: false, drawn: true, iai: 0, dodge: null, bq: [0, 0, 0, 1], bp: [...REST] as V3, live: false, square: false, air: false, hurt: 0, ...o });
const cut = (dx: number, dy: number, f: number) => ({ dx, dy, f, p: 0.8, c: false, th: false }) as unknown as NonNullable<Doing["sw"]>;
const run = (f: Fighter, d: Doing, s: number) => { let b = f.step(0, d); for (let i = 0; i < s * 60; i++) b = f.step(1 / 60, d); return b; };

test("the view suits the moment: outside to move and fight, their own eyes to aim, to sit at a gun and in tight places", () => {
  assert.equal(bestView(seen(), M), "follow");
  assert.equal(bestView(seen({ ride: {} }), M), "follow");
  assert.equal(bestView(seen(), { ...M, tight: true }), "first");
  assert.equal(bestView(seen(), { ...M, close: true }), "first");
  assert.equal(bestView(seen({ kit: { arm: "glass" } }), M), "shoulder");
  assert.equal(bestView(seen({ kit: { arm: "glass" } }), { ...M, aim: 0.9 }), "first");
  assert.equal(bestView(seen({ props: { seat: 1 } }), M), "first");
  assert.equal(bestView(seen({ mission: "r_drop", props: { mount: 1 } }), M), "first");
  assert.equal(bestView(seen({ mission: "r_market", props: { tool: 1 } }), M), "first");
});

test("the camera goes in only when there has been no room for a while, and does not flicker at the edge", () => {
  const e = new Elbow();
  for (let i = 0; i < 12; i++) e.step(0.2, 1 / 60);
  assert.equal(e.tight, false, "a post passing by is not a tight place");
  for (let i = 0; i < 12; i++) e.step(0.2, 1 / 60);
  assert.equal(e.tight, true);
  let turns = 0, was = e.tight;
  for (let i = 0; i < 600; i++) { e.step(i % 2 ? 0.35 : 0.7, 1 / 60); if (e.tight !== was) turns++, (was = e.tight); }
  assert.equal(turns, 0);
  for (let i = 0; i < 60; i++) e.step(1, 1 / 60);
  assert.equal(e.tight, false);
});

test("bent over something small it is their own eyes, never with somebody to fight close by", () => {
  const v = (foes: unknown[] = []) => ({ prompt: { x: 0, y: 0.8, z: -1.2, t: "Read", act: "interact" }, speed: 0, foes, sw: null, guard: false, dodge: null }) as unknown as Parameters<Closely["step"]>[0];
  const c = new Closely(), hold = (w: ReturnType<typeof v>, pitch: number) => { let on = false; for (let i = 0; i < 60; i++) on = c.step(w, [0, 0, 0], pitch, 1 / 60); return on; };
  assert.equal(hold(v(), 0), false);
  assert.equal(hold(v(), -0.6), true);
  assert.equal(hold(v([{ seen: true, s: "idle", x: 3, z: 0 }]), -0.6), false);
});

test("the body faces the way it runs, and squares up to a fight without the camera turning", () => {
  const f = new Fighter();
  run(f, doing({ speed: 6, to: Math.PI / 2 }), 1.5);
  assert.ok(Math.abs(f.h - Math.PI / 2) < 0.02, "it runs the way it goes, whatever is looked at");
  run(f, doing({ speed: 0, to: Math.PI / 2 }), 0.5);
  assert.ok(Math.abs(f.h - Math.PI / 2) < 0.05, "and stays as it stopped");
  run(f, doing({ sw: cut(1, 0, 0.5) }), 0.4);
  assert.ok(Math.abs(f.h) < 0.05, "a cut goes where the eyes are");
});

test("every cut carries the blade across, whichever way it goes, and nothing jumps from one picture to the next", () => {
  assert.ok(swept(0.1) === 0 && swept(0.8) === 1);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, tip = (t: number) => { const c = cutBody(cut(Math.cos(a), Math.sin(a), t), t).hand!, d = qrot(c.q, [0, 1, 0]); return [c.p[0] + d[0], c.p[1] + d[1], c.p[2] + d[2]]; };
    const p = tip(0.1), q = tip(0.85), far = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    assert.ok(far > 1, "cut " + i + " moves the point " + far.toFixed(2) + " m");
  }
  const f = new Fighter(); let was = run(f, doing(), 1).hand!;
  for (let i = 0; i < 90; i++) {
    const t = i / 26, b = f.step(1 / 60, doing({ sw: i < 26 ? cut(1, 0.2, t) : null })), h = b.hand!;
    assert.ok(Math.hypot(h.p[0] - was.p[0], h.p[1] - was.p[1], h.p[2] - was.p[2]) < 0.3, "the hand at picture " + i);
    for (const k of ["lean", "twist", "crouch", "side"] as const) assert.ok(Number.isFinite(b[k]), k);
    was = h;
  }
});

test("whoever dies goes down, and is up again at the next life", () => {
  const f = new Fighter(); run(f, doing(), 0.5);
  assert.equal(f.fall(1 / 60, true), null);
  for (let i = 0; i < 120; i++) f.fall(1 / 60, false);
  assert.ok(f.fall(0, false)!.crouch! > 0.1);
  assert.equal(f.fall(1 / 60, true), null);
});

test("nobody between the camera and the hero hides them, and nobody else is touched", () => {
  const hero: V3 = [0, -0.4, -3.6];
  assert.ok(inTheWay(0.2, -1.6, hero));
  assert.ok(inTheWay(0.5, 0.5, hero), "against the lens");
  assert.ok(!inTheWay(1.6, -3.4, hero), "beside the hero");
  assert.ok(!inTheWay(0, -5.2, hero), "in front of the hero");
  assert.ok(!inTheWay(0, 3, hero), "behind the camera");
});

test("the camera's arm stops short of walls, evenly, and climbs over the stairs behind them", () => {
  const none = () => false;
  let was = 1;
  // Backing up to a wall: less and less room, never a jump.
  const W = [{ x: 0, z: 10, w: 20, d: 1, yaw: 0, y0: 4000, y1: 6000 }];
  for (let z = 4; z < 9; z += 0.05) {
    const k = roomFor([0, 5000, z], [0, 0.5, 3.6], none, 1e9, W);
    assert.ok(k <= was + 1e-9 && was - k < 0.05, "at " + z.toFixed(2));
    was = k;
  }
  assert.ok(was < 0.25);
  assert.equal(roomFor([0, 5000, 5], [0, 0.5, -3.6], none, 1e9, W), 1, "away from the wall there is all of it");
  const Q = standOf("r_market")!, v = { mission: "r_market", stage: "queue", props: {} } as Parameters<typeof movers>[0];
  const from: V3 = [Q.x, Q.gy - 2.6, Q.z + 3], arm = overFloor(from, [0, 0.56, 3.65]);
  assert.ok(arm[1] > 0.56, "up over the stairs");
  assert.ok(roomFor(from, arm, goneFrom(v as never), 1e9, movers(v)) > 0.9);
  assert.equal(movers(v).length, 1);
  assert.ok(Math.abs(movers(v)[0].z - Q.z - MARKET.cart.z0) < 0.01);
});

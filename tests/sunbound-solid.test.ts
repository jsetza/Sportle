/** SUNBOUND: the sand and everything standing on it are solid, and nothing drawn sinks into it. */
import test from "node:test";
import assert from "node:assert/strict";
import * as MESH from "../src/client/sunboundmesh.ts";
import * as FORTS from "../src/client/sunboundforts.ts";
import { SunScene } from "../src/client/sunboundscene.ts";
import { forward, qrot, type Q4 } from "../src/shared/sunbound.ts";
import { emptySave } from "../src/shared/sunboundstory.ts";
import { BOXES, PYLONS, RIDE_ROCKS, SADDLE, WORM, collide, goneFrom, ground, heap, height, onBack, ridePoint, skirt } from "../src/shared/sunboundworld.ts";
import { newSun, sunAct } from "../src/server/sunbound.ts";
import { Player } from "../scripts/sunbound-player.ts";

process.env.SPORTLE_TEST = "1";
const from = (mission: string, stage: string) => {
  const g = newSun({ ...emptySave(), all: true }, 3);
  sunAct(g, { do: "test", mission, stage });
  return { g, p: new Player(g) };
};
test("feet stay on the dunes: walking, running, dodging, downhill and up", () => {
  const { g, p } = from("ashes", "cross");
  let deep = 0,
    high = 0,
    far = 0;
  const x0 = g.x,
    z0 = g.z;
  for (let i = 0; i < 14; i++)
    p.run(2, () => {
      g.foes = [];
      g.hp = g.sta = 100;
      p.mv = [0, 1];
      p.sprint = i % 3 > 0;
      p.look[0] += 0.01 * ((i % 3) - 1);
      if (i % 2) p.press("dodge");
      if (!g.floor) return;
      deep = Math.max(deep, ground(g.x, g.z, g.y + 1) - g.y);
      high = Math.max(high, g.y - ground(g.x, g.z, g.y + 1));
      far = Math.max(far, Math.hypot(g.x - x0, g.z - z0));
    });
  assert.ok(far > 40, "it really went somewhere: " + far);
  assert.ok(deep < 0.005, "sank " + deep);
  assert.ok(high < 0.35, "floated " + high);
});
test("the sled rides on the sand, nose and all, for the whole run", () => {
  const { g, p } = from("horizon", "run");
  let low = 9,
    nose = 9;
  p.run(100, () => {
    p.play();
    const s = g.sled;
    if (!s || g.stage !== "run" || g.st < 0.5) return;
    const f = forward(s.h);
    low = Math.min(low, g.y - height(g.x, g.z));
    nose = Math.min(nose, g.y + Math.sin(s.pit) * 2.4 - height(g.x + f[0] * 2.4, g.z + f[2] * 2.4));
  }, () => g.stage !== "run");
  assert.equal(g.stage, "arrive");
  assert.ok(low > 0.9, "the sled's middle came within " + low);
  assert.ok(nose > 0.5, "the sled's nose came within " + nose);
});
for (const [mission, stage, end, rocks] of [["back", "rocks", "arrive", RIDE_ROCKS], ["banners", "saddle", "first", PYLONS]] as const)
  test(`${mission}: the rider stands on the creature, clear of the sand, and it goes round rock`, () => {
    const { g, p } = from(mission, stage);
    let eye = 99,
      off = 0,
      gap = 99;
    p.run(170, () => {
      p.play();
      if (g.mode !== "ride" || g.phase !== "play" || !g.worm) return;
      let heaped = 0;
      for (const q of g.worm) {
        heaped = Math.max(heaped, heap(q[1] + WORM.half - height(q[0], q[2])) * Math.exp(-((g.x - q[0]) ** 2 + (g.z - q[2]) ** 2) / 225));
        for (const [s, o, r] of rocks) {
          const c = ridePoint(s, o);
          gap = Math.min(gap, Math.hypot(q[0] - c.x, q[2] - c.z) - r);
        }
      }
      const back = onBack(g.worm.flat(), SADDLE).p;
      off = Math.max(off, Math.hypot(back[0] - g.x, back[1] - g.y, back[2] - g.z));
      eye = Math.min(eye, g.y + 1.42 - height(g.x, g.z) - heaped);
    }, () => g.stage === end);
    assert.equal(g.stage, end);
    assert.ok(eye > 1.4, "the rider's eyes came within " + eye + " of the sand");
    assert.ok(off < 0.5, "feet left the back by " + off);
    assert.ok(gap > WORM.half * 0.5, "its body came within " + gap + " of a rock");
  });
test("driven straight at a rock, the creature is thrown round it and never through", () => {
  const { g, p } = from("back", "rocks"),
    [s, o, r] = RIDE_ROCKS[2];
  let gap = 99;
  p.run(30, () => {
    // Hold the line at the rock, whatever it would rather do.
    const e = o - g.ride!.off;
    p.mv = [Math.max(-1, Math.min(1, e / 4)), 0];
    for (const q of g.worm!.slice(0, 1)) {
      const c = ridePoint(s, o);
      gap = Math.min(gap, Math.hypot(q[0] - c.x, q[2] - c.z) - r);
    }
  }, () => g.phase !== "play" || g.ride!.s > s + 40);
  assert.ok(gap > 4, "its head came within " + gap);
  assert.ok(g.ride!.bal < 0.9, "and it cost something");
});
test("what is drawn at walking height can't be walked into", () => {
  type Prop = { mesh: string; x: number; z: number; y?: number; lift?: number; s?: number; q?: Q4 };
  const props: Prop[] = [];
  (SunScene.prototype as unknown as { place(this: { props: Prop[] }): void }).place.call({ props });
  const M = { ...MESH, ...FORTS } as unknown as Record<string, (a?: unknown) => Float32Array>,
    // Seen from far off, or watched rather than walked: covers and small things to pick up.
    loose = new Set(["supply", "helmet", "wreck", "engine", "city", "toll"]),
    built = new Map<string, Float32Array>();
  for (const p of props) {
    const [k, v] = p.mesh.split(":");
    if (loose.has(k)) continue;
    if (!built.has(p.mesh)) built.set(p.mesh, k === "rock" ? M.rock(Number(v)) : M[k]());
    const d = built.get(p.mesh)!,
      s = p.s ?? 1,
      y = p.y ?? height(p.x, p.z) + (p.lift ?? 0);
    let all = 0,
      open = 0;
    for (let i = 0; i < d.length; i += 14 * 3 * Math.max(1, Math.floor(d.length / 42 / 1500))) {
      const c = [0, 1, 2].map((a) => (d[i + a] + d[i + 14 + a] + d[i + 28 + a]) / 3) as [number, number, number],
        q = qrot(p.q ?? [0, 0, 0, 1], [c[0] * s, c[1] * s, c[2] * s]),
        x = p.x + q[0],
        z = p.z + q[2],
        g = ground(x, z, y + 3);
      if (y + q[1] < g + 0.5 || y + q[1] > g + 1.6) continue;
      all++;
      const o = { x, z };
      collide(o, g, 0.36, () => false);
      if (Math.hypot(o.x - x, o.z - z) < 0.02) open++;
    }
    // Ropes, awnings and a pylon's open legs aside, the most of it has to stop you.
    if (all > 12) assert.ok(open / all < (k === "well" ? 0.8 : 0.45), `${p.mesh} at ${Math.round(p.x)}, ${Math.round(p.z)}: ${open} of ${all} open`);
  }
});
test("things that aren't there in a mission don't stop anyone, and rock always does", () => {
  const inAshes = goneFrom({ mission: "ashes", stage: "cross", props: {} }),
    later = goneFrom({ mission: "master", stage: "stones", props: {} });
  const engine = BOXES.find((b) => b.id === "@ashes")!,
    a = { x: engine.x, z: engine.z },
    b = { ...a };
  collide(a, height(a.x, a.z), 0.36, inAshes);
  collide(b, height(b.x, b.z), 0.36, later);
  assert.ok(Math.hypot(a.x - engine.x, a.z - engine.z) > 1);
  assert.equal(Math.hypot(b.x - engine.x, b.z - engine.z), 0);
});
test("walkers go round what stands in the way", () => {
  // Straight through the gate's fallen block, as a foe would chase someone.
  const gone = () => false;
  let x = 40,
    z = -196,
    n = 0;
  while (z < -186 && n++ < 400) {
    const [u, w] = skirt(x, height(x, z), z, 40, -178, 0.45, gone),
      l = Math.hypot(u - x, w - z),
      p = { x: x + ((u - x) / l) * 0.1, z: z + ((w - z) / l) * 0.1 };
    collide(p, height(p.x, p.z), 0.4, gone);
    x = p.x;
    z = p.z;
  }
  assert.ok(z >= -186, "stuck at " + x + ", " + z);
});

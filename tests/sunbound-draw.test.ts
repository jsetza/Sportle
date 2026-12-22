// What SUNBOUND draws, checked without a screen: every model is sound, guns sit in the hand the
// way they should, and the light, its glass and its shade are drawn in every state the game reaches.
import test from "node:test";
import assert from "node:assert/strict";
import { TUNING as C, len, qrot, sub, type SunView, type V3 } from "../src/shared/sunbound.ts";
import { GUN, arcOf, type GunId } from "../src/shared/sunboundarms.ts";
import { FIELD } from "../src/shared/sunboundfield.ts";
import { emptySave } from "../src/shared/sunboundstory.ts";
import { BLADES } from "../src/shared/sunboundwar.ts";
import { EYE_AT, ground, height } from "../src/shared/sunboundworld.ts";
import { newSun, sunAct, sunView } from "../src/server/sunbound.ts";
import * as BODIES from "../src/client/sunboundmesh.ts";
import * as FORTS from "../src/client/sunboundforts.ts";
import * as GUNS from "../src/client/sunboundgunmesh.ts";
import * as FIELDS from "../src/client/sunboundfieldmesh.ts";
import { FieldView } from "../src/client/sunboundfieldview.ts";
import { GunHand, LASTS, PARTS, Strips, gunBones, gunHold, gunOn, poseOf, tumble } from "../src/client/sunboundgunview.ts";
import type { Item, Mesh } from "../src/client/sunboundgfx.ts";
import { Player } from "../scripts/sunbound-player.ts";

/** Numbers in one vertex: place 3, normal 3, colour 3, rough, metal, glow, kind, bone and cloth. */
const V = 14;
const ok = (a: ArrayLike<number>) => {
  for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false;
  return true;
};
/** Bones a model uses, and how far it reaches along one axis. */
const bonesOf = (d: Float32Array) => {
  let n = 0;
  for (let i = V - 1; i < d.length; i += V) n = Math.max(n, Math.floor(d[i] + 1e-4) + 1);
  return n;
};
const reach = (d: Float32Array, axis: number) => {
  let a = Infinity,
    b = -Infinity;
  for (let i = axis; i < d.length; i += V) (a = Math.min(a, d[i])), (b = Math.max(b, d[i]));
  return [a, b];
};
const MODELS = new Map<string, () => Float32Array>();
const HELPERS = ["tint", "rand", "build", "turnX", "turnY", "turnZ", "katana", "arm", "person", "supply", "rock", "slab", "Builder"];
for (const all of [BODIES, FORTS, GUNS, FIELDS])
  for (const [k, f] of Object.entries(all)) if (typeof f === "function" && !f.length && !HELPERS.includes(k)) MODELS.set(k, f as () => Float32Array);
for (const b of BLADES) MODELS.set("katana:" + b.id, () => BODIES.katana(b.id));
for (const s of [1, -1] as const) MODELS.set("arm:" + s, () => BODIES.arm(s));
for (const [k, s] of Object.entries(BODIES.STYLES)) MODELS.set("person:" + k, () => BODIES.person(s));
for (const i of [0, 1, 2]) MODELS.set("slab:" + i, () => FORTS.slab(i));
for (const id of ["water", "cell", "salve"]) MODELS.set("supply:" + id, () => BODIES.supply(id));
const made = new Map<string, Float32Array>();
const model = (k: string) => made.get(k) ?? (made.set(k, MODELS.get(k)!()), made.get(k)!);

test("every model is whole: real numbers, true normals, triangles, and no more joints than the shader has", () => {
  assert.ok(MODELS.size > 60, String(MODELS.size));
  for (const k of ["sandglass", "longnoon", "sinkstone", "seed", "flask", "jar", "sunTower", "sunEye", "mirrors", "greatMirror"]) assert.ok(MODELS.has(k), k);
  for (const k of MODELS.keys()) {
    const d = model(k);
    assert.ok(d.length > 0 && d.length % (V * 3) === 0, k + " is made of triangles");
    assert.ok(ok(d), k + " has a number that isn't one");
    // The beast under the sand is measured along its length and bent in a shader of its own.
    if (k === "sahrakai") continue;
    assert.ok(bonesOf(d) <= 24, k + " has " + bonesOf(d) + " joints");
    let bad = 0;
    for (let i = 0; i < d.length; i += V) if (Math.abs(Math.hypot(d[i + 3], d[i + 4], d[i + 5]) - 1) > 0.02) bad++;
    assert.ok(bad < d.length / V / 200, k + ": " + bad + " normals that aren't");
  }
});

test("a gun's barrel ends where its shots begin, and it keeps the joints its hand moves", () => {
  for (const [id, name] of [["glass", "sandglass"], ["noon", "longnoon"]] as [GunId, string][]) {
    const d = model(name),
      [, far] = reach(d, 1);
    assert.ok(Math.abs(far - PARTS[id].muzzle[1]) < 0.06, id + ": " + far.toFixed(3));
    assert.equal(bonesOf(d), PARTS[id].bones);
    assert.ok(PARTS[id].fore[1] < PARTS[id].muzzle[1] && far < 1.2);
    // A spent shot is folded away; the rest stay.
    const q = [0, 0, 0, 1] as const,
      m = gunBones(id, [...q], [0, 0, 0], 1);
    assert.ok(ok(m) && m.length === PARTS[id].bones * 16);
    for (let i = 1; i <= GUN[id].mag; i++) assert.equal(m[i * 16] === 0, i > 1, id + " shot " + i);
    const hand = new Float32Array(16).fill(0.5);
    assert.ok(ok(gunOn(id, hand, 0.9)) && ok(Object.values(gunHold(id, 0.5, 0.3, [0.1, -0.1], 0.02).hand).flat()));
    assert.ok(Math.abs(len(poseOf(id, [...q]).along) - 1) < 1e-6 && ok(tumble(3, 2)));
  }
});

const all = () => ({ ...emptySave(), all: true });
function field(stage: string) {
  const g = newSun({ ...all(), at: { m: "mirrors", s: stage, t: 0, d: 0 } }, 7);
  sunAct(g, { do: "continue" });
  return { g, p: new Player(g) };
}

test("hands: a gun comes up from below, is put away, and steel is there the moment a cut is", () => {
  const { g, p } = field("glare");
  g.foes = [];
  const h = new GunHand();
  let t = 0;
  const run = (s: number, watch: (v: SunView) => void = () => {}) =>
    p.run(s, () => {
      g.foes = [];
      Object.assign(g.beam!, { mode: "wince", t: -99 });
      const v = sunView(g);
      h.step(v, 0.025);
      watch(v);
      if (h.shown === "blade") return;
      for (const side of [1, -1] as const) {
        const o = h.place(v, side, [0, 0, 0], (t += 0.025));
        assert.ok(ok(o.at) && ok(o.q) && Math.abs(Math.hypot(...o.q) - 1) < 1e-3);
        assert.ok(len(o.at) < 1.1, "in reach of an arm");
      }
    });
  run(0.4);
  assert.equal(h.shown, "blade");
  p.arm = 2;
  let low = 1;
  run(0.6, () => void (low = Math.min(low, h.up)));
  assert.ok((h.shown as string) === "glass" && h.up === 1 && low < 0.2);
  p.arm = 0;
  p.guard = true;
  run(0.5);
  assert.ok(h.aim > 0.95);
  // Aiming, the sights are in the middle of the picture and level with it.
  const o = h.place(sunView(g), 1, [0, 0, 0], t),
    along = qrot(o.q, [0, 1, 0]);
  assert.ok(Math.abs(o.at[0]) < 0.01 && along[2] < -0.995, along.join());
  h.fire("glass");
  h.step(sunView(g), 0.03);
  assert.ok(h.kick > 0.005 && h.glint > 0.5, "a shot throws it back");
  p.guard = false;
  run(1);
  assert.ok(Math.abs(h.kick) < 0.002, "and it settles");
  p.cut(1, -1);
  p.run(0.03);
  h.step(sunView(g), 0.016);
  assert.ok(h.shown === "blade" && h.up === 1);
});

test("light in the air: threads, arcs, pools and rings are drawn, fade, and cost little", () => {
  const eye: V3 = [FIELD.x, height(FIELD.x, FIELD.z) + 1.7, FIELD.z];
  const count = (fn: (s: Strips) => void) => {
    const s = new Strips(eye, 1);
    fn(s);
    assert.ok(ok(s.out) && s.out.length % 21 === 0, "whole triangles of real numbers");
    return s.out.length / 7;
  };
  const a: V3 = [eye[0] + 0.2, eye[1] - 0.2, eye[2] - 0.5],
    b: V3 = [eye[0] + 6, eye[1] + 1, eye[2] - 60];
  for (const k of ["glass", "noon", "bolt"] as const) {
    assert.ok(count((s) => s.thread({ a, b, t: 0, k }, 0.03)) > 0, k);
    for (const age of [0, LASTS[k] * 0.5, LASTS[k]]) count((s) => s.thread({ a, b, t: 0, k }, age));
    assert.equal(count((s) => s.thread({ a, b: a, t: 0, k }, 0.03)), 0, "no length, no light");
  }
  // Straight at the eye there is nothing to see from the side, and nothing blows up.
  assert.equal(count((s) => s.line(add3(eye, [0, 0, -1]), add3(eye, [0, 0, -9]), 0.1, 0.1, [1, 1, 1], [1, 1, 1])), 0);
  const path = arcOf(eye, 0, 0.2, height);
  assert.ok(path.length > 4);
  const n = count((s) => s.arc(path, 2.4, 1.2, height));
  assert.ok(n > 100 && n < 4000, String(n));
  for (const f of [1, 0.6, 0.02]) count((s) => s.pool([eye[0] + 3, eye[1] - 1.7, eye[2]], f, 2, height));
  count((s) => s.halo(add3(eye, [0, 30, 0.001]), 4, [1, 1, 1]));
});

test("the Field of Mirrors is drawn in every state: asleep, hunting, burning, blinded, broken, at dusk", () => {
  const seen = new Set<string>();
  let most = 0;
  for (const [stage, act] of [["ridge", null], ["glare", "hunt"], ["glare", "ropes"], ["eye", "watch"], ["eye", "break"], ["dusk", null]] as const) {
    const { g, p } = field(stage),
      f = new FieldView(),
      cut: Record<string, number> = {};
    let was = sunView(g),
      t = 0;
    const mesh = (name: string) => {
      assert.ok(MODELS.has(name), "a model called " + name);
      return { name } as unknown as Mesh;
    };
    p.run(stage === "eye" ? 12 : 8, () => {
      g.foes = [];
      g.hp = C.health;
      if (g.phase !== "play") return;
      if (act === "hunt") Object.assign(g, { x: FIELD.x + 10, z: FIELD.z + 47, y: ground(FIELD.x + 10, FIELD.z + 47, 1e4), burn: 0 });
      if (act === "ropes" && g.st > 2 && !g.props.tie1) g.props.tie1 = g.props.mir4 = 1;
      if (act === "break" && g.st > 3) g.props.lens1 = g.props.lens = 1;
      const v = sunView(g);
      t += 0.025;
      for (const k of Object.keys(v.props)) if (/^(tie|mir|lens)\d/.test(k)) cut[k] ??= t;
      const age = (id: string) => (cut[id] === undefined ? -1 : t - cut[id]),
        eye: V3 = [v.x, v.y + C.eye, v.z],
        items: Item[] = [];
      seen.add(stage + ":" + v.beam?.k);
      f.items(items, { eye, t, dt: 0.025, mesh, age, seen: () => true, low: false, puff: (q) => assert.ok(ok(Object.values(q)), "a spark") }, was, v, 0.6, v);
      assert.ok(items.length > 6);
      for (const it of items) {
        const name = (it.mesh as unknown as { name: string }).name;
        assert.ok(ok(it.bones) && it.bones.length >= bonesOf(model(name)) * 16 && it.bones.length <= 24 * 16, stage + ": joints of " + name);
      }
      const s = new Strips(eye, 1);
      f.strips(s, { eye, t, age }, v);
      assert.ok(ok(s.out) && s.out.length % 21 === 0, stage);
      most = Math.max(most, s.out.length / 7);
      if (v.beam && v.beam.on > 0.6 && stage !== "dusk") {
        assert.ok(s.out.length > 0, "a light that is on can be seen");
        assert.ok(f.now && Math.hypot(f.now.x - v.beam.x, f.now.z - v.beam.z) < 3, "and it is drawn where it burns");
      }
      was = v;
    });
  }
  for (const k of ["ridge:dark", "glare:hunt", "eye:shut", "eye:open", "eye:burn"]) assert.ok(seen.has(k), k + " in " + [...seen]);
  assert.ok(most < 26000, "corners in one frame: " + most);
  // Elsewhere in the world the tower stands and nothing burns.
  const g = newSun(all(), 3);
  sunAct(g, { do: "start", mission: "back" });
  const v = sunView(g),
    f = new FieldView(),
    items: Item[] = [],
    s = new Strips([v.x, v.y, v.z], 1);
  f.items(items, { eye: [v.x, v.y, v.z], t: 1, dt: 0.02, mesh: () => ({}) as Mesh, age: () => -1, seen: () => true, low: true, puff: () => assert.fail("no sparks") }, v, v, 1, v);
  f.strips(s, { eye: [v.x, v.y, v.z], t: 1, age: () => -1 }, v);
  assert.ok(!s.out.length && !f.now);
  assert.ok(len(sub(EYE_AT, [FIELD.x, EYE_AT[1], FIELD.z])) < 120);
});
function add3(a: V3, b: V3): V3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

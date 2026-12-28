/**
 * SUNBOUND: who lives behind each mission, and the three pictures that open it. Tables only (no
 * DOM, no drawing), so tests can walk through every one. Nothing here can be hit, targeted or
 * escorted: people keep off the ways the mission uses, and what can be walked into is a solid
 * block in the shared tables as well.
 *
 * Places are [x, up, z]. For the later missions they are metres from the middle of the mission's
 * own place; for the first ones x and z are the world's and `up` is above the sand there.
 */
import { clamp, lerp, qmul, smooth, type Q4, type SunView, type V3 } from "../shared/sunbound.ts";
import { CART, GREAT, WAGONS, cartRun } from "../shared/sunboundfield.ts";
import { COURT, HELM, DOORS, VALVES, seaAt } from "../shared/sunboundplaces.ts";
import { BANNERS, FLATS, GATES, LINE, MESAS, SAEL, SLABS, SLED_START, TOLL, THAL, YARD, ground, height, ridePoint, siteAt, standOf } from "../shared/sunboundworld.ts";
import { ALCOVES, PADS, SPINDLES } from "./sunboundlivesmesh.ts";
import { rx, ry, rz, type Body } from "./sunboundpose.ts";
import { again } from "./sunboundagain.ts";
import { dawn, dawnShot, knows } from "./sunbounddawn.ts";

/** What a thing is told when it moves: the page's clock, how long since the reveal began (99 without one), the game. */
export type Now = { t: number; r: number; v: SunView; age: (id: string) => number };
type Shift = { x?: number; y?: number; z?: number; turn?: number; tip?: number; roll?: number; s?: number;
  /** Where the right hand is, for the few who do something exact with it. */
  hand?: V3 };
export type Thing = {
  mesh: string;
  at: V3;
  /** Which way its front (its -z) looks, in degrees from north, turning east. */
  face?: number; tip?: number; roll?: number; s?: number;
  /** How big it is, how far it can be seen from, and whether it is part of the far picture. */
  r?: number; max?: number; far?: boolean; sand?: number;
  when?: (v: SunView) => boolean;
  /** Only there while the opening pictures run. */
  shot?: boolean;
  /** For a model with parts of its own: every part's place, given the whole's. */
  bones?: (q: Q4, at: V3, s: number) => Float32Array;
  /** Moves; null hides it. */
  move?: (n: Now) => Shift | null;
};
export type Act = "stand" | "work" | "sweep" | "reach" | "sit" | "kneel" | "carry" | "wave" | "wrap" | "shield" | "bow" | "tap" | "practice" | "lean" | "pull" | "salute" | "join";
export type Soul = { style: string; at: V3; face: number | "ren"; act: Act; s?: number; far?: boolean; shot?: boolean; when?: (v: SunView) => boolean; move?: (n: Now) => Shift | null };
/** One picture: until when (s), from where, looking where, how wide. `ren`: behind their shoulder, ending as their own view. */
export type Shot3 = { till: number; from?: V3; at?: V3; from2?: V3; at2?: V3; fov?: number; fov2?: number; ren?: boolean; ride?: boolean };
export type Life = { things: Thing[]; souls: Soul[]; shots: Shot3[] };

const DEG = Math.PI / 180;
/** Where a table's place is in the world. */
export function spot(mission: string, p: V3): V3 {
  const s = standOf(mission);
  return s ? [s.x + p[0], s.gy + p[1], s.z + p[2]] : [p[0], height(p[0], p[2]) + p[1], p[2]];
}
/** Feet on the floor there, when there is one just under them. */
export function foot(mission: string, p: V3): V3 {
  const [x, y, z] = spot(mission, p),
    f = ground(x, z, y + 0.4);
  return [x, Math.abs(f - y) < 0.5 ? f : y, z];
}
export const facing = (deg: number, tip = 0, roll = 0): Q4 => qmul(ry(-deg * DEG), qmul(rx(tip), rz(roll)));

/** What a body does with itself, `t` seconds into its day. */
export function doing(act: Act, t: number): Partial<Body> {
  const w = Math.sin(t * 2.2),
    slow = Math.sin(t * 0.9);
  const Q: Q4 = [0, 0, 0, 1],
    H = (p: V3) => ({ p, q: Q });
  switch (act) {
    case "work": return { hand: H([0.16, 1.02 + 0.05 * w, -0.42]), left: [-0.16, 1.0 - 0.04 * w, -0.42], lean: 0.24, nod: -0.32, stance: 0.3 };
    case "sweep": return { hand: H([0.12 + 0.3 * w, 1.12, -0.46]), left: [-0.2, 0.95, -0.24], lean: 0.2, nod: -0.2, twist: 0.2 * w, stance: 0.4 };
    case "reach": return { hand: H([0.16, 1.62 + 0.1 * slow, -0.42]), left: [-0.24, 0.98, -0.16], nod: 0.22, lean: 0.06 };
    case "sit": return { sit: 1, crouch: 0.6, hand: H([0.16, 0.62, -0.36]), left: [-0.16, 0.62, -0.36], lean: 0.12 + 0.03 * slow, nod: -0.12 };
    case "kneel": return { crouch: 0.42, lean: 0.5, nod: -0.4, stance: 0.6, hand: H([0.18, 0.42 + 0.04 * w, -0.5]), left: [-0.18, 0.44, -0.48] };
    case "carry": return { hand: H([0.2, 1.05, -0.36]), left: [-0.2, 1.05, -0.36], lean: -0.05, stance: 0.2 };
    case "wave": return { hand: H([0.34 + 0.12 * w, 1.85, -0.16]), nod: 0.1 };
    case "wrap": return { hand: H([0.02 + 0.05 * w, 1.16 + 0.03 * Math.cos(t * 2.2), -0.34]), left: [-0.05, 1.14, -0.33], nod: -0.42, lean: 0.06 };
    case "shield": return { hand: H([0.02, 1.62, -0.24]), nod: -0.08, lean: -0.06, stance: 0.3 };
    case "bow": return { hand: H([0.12, 1.05, -0.24]), left: [-0.12, 1.05, -0.24], lean: 0.42, nod: -0.3 };
    case "tap": return { hand: H([0.22, 1.02 + 0.07 * Math.max(0, w) ** 3, -0.48]), left: [-0.2, 0.96, -0.14], nod: -0.2, lean: 0.12 };
    case "practice": { const k = (t % 2.6) / 2.6, d = smooth(0.35, 0.5, k) * (1 - smooth(0.7, 0.95, k)); return { hand: H([0.06, lerp(1.75, 0.95, d), lerp(-0.2, -0.62, d)]), left: [-0.04, lerp(1.7, 0.9, d), lerp(-0.18, -0.58, d)], stance: 0.6, lean: 0.12 * d, two: false }; }
    case "salute": return { hand: H([0.15, 1.7, -0.17]), left: [-0.24, 0.92, -0.04], nod: 0.06, stance: 0.1 };
    // Kneeling, both hands together: how people wait for water.
    case "join": return { crouch: 0.42, lean: 0.24, nod: -0.34, stance: 0.5, hand: H([0.035, 0.98 + 0.01 * slow, -0.34]), left: [-0.035, 0.98 + 0.01 * slow, -0.34] };
    case "lean": return { hand: H([0.2, 0.98, -0.34]), left: [-0.2, 0.98, -0.34], lean: 0.2, nod: -0.1 + 0.05 * slow };
    case "pull": return { hand: H([0.08, 1.3 + 0.3 * w, -0.34]), left: [-0.08, 1.3 - 0.3 * w, -0.34], lean: 0.08, stance: 0.4 };
    default: return { hand: H([0.24, 0.94, -0.1]), left: [-0.24, 0.94, -0.1], nod: 0.04 * slow };
  }
}

const REN: Shot3 = { till: 99, ren: true };
const after = (s: string[]) => (v: SunView) => s.includes(v.stage);
/** Seconds since a moment the server keeps in the stage's own time; -1 before it. */
const since = (v: SunView, prop: string) => (v.props[prop] ? v.st - v.props[prop] : -1);
const LIFE: Record<string, () => Life> = {
  ashes: () => ({
    things: [
      { mesh: "shelves", at: [-95, 8, -120], face: 142, r: 100, max: 2600, far: true, sand: 0.5, when: (v) => v.stage !== "fall" },
      { mesh: "signalFlag", at: [-63, 28.8, -89], face: 60, r: 3, max: 900, when: (v) => v.stage !== "fall", move: ({ v }) => ({ y: v.stage === "supplies" ? 0 : -5 * smooth(0, 5, v.st) }) },
      { mesh: "emptySeat", at: [1.85, 0.12, 3.4], face: 270, r: 1, max: 60, when: (v) => ["wake", "blade", "cut", "supplies"].includes(v.stage) },
      { mesh: "nameplate", at: [1.98, 1.2, 3.4], face: 270, r: 0.3, max: 30, when: (v) => ["wake", "blade", "cut", "supplies"].includes(v.stage) && !v.props.echo_helm },
      { mesh: "strap", at: [0.55, 3, -7.2], face: 0, r: 1, max: 80, sand: 0, when: (v) => ["blade", "cut", "supplies"].includes(v.stage), move: ({ r, t }) => ({ tip: r < 1.2 ? 0.5 * Math.exp(-r * 2.2) * Math.cos(r * 13) : 0.04 * Math.sin(t) }) },
    ],
    souls: [
      { style: "folk", at: [-62, 19, -90], face: 140, act: "wave", far: true, when: (v) => ["supplies", "patrol"].includes(v.stage) },
      { style: "folk2", at: [-65, 19, -88], face: 160, act: "stand", far: true, when: (v) => ["supplies", "patrol"].includes(v.stage) },
    ],
    shots: [
      { till: 1.5, from: [0.2, 2.1, -9.2], at: [0.5, 2.4, -7], from2: [0.5, 2.6, -19], at2: [0.2, 2, -6], fov: 50 },
      { till: 4.5, from: [-13, 9, 4], at: [6, 0, -34], from2: [-17, 17, 12], at2: [26, 4, -120], fov: 58 },
      REN,
    ],
  }),
  horizon: () => {
    const w = siteAt("well"),
      c = SLED_START,
      f: V3 = [Math.sin(GATES[1].h), 0, -Math.cos(GATES[1].h)],
      g = (i: number, back: number, up: number): V3 => [GATES[i].x - f[0] * back, up, GATES[i].z - f[2] * back];
    return {
      things: [
        { mesh: "teshinBowl", at: [w.x, 0, w.z], face: 110, r: 80, max: 2400, sand: 0.35 },
        ...MESAS.map(([x, z, a, s]) => ({ mesh: "mesa", at: [x, 0, z] as V3, face: a / DEG, s, r: 74, max: 4200, far: true, sand: 0.4 })),
        { mesh: "cupTable", at: [w.x - 5.2, 0, w.z - 4.4], face: 300, r: 1.5, max: 220, sand: 0.1 },
        // Turned over on the blue cloth: before the sled leaves, by a hand; at the end, for whoever has come.
        { mesh: "cup", at: [w.x - 5.06, 0.45, w.z - 4.64], r: 0.4, max: 70, move: ({ r, v }) => { const k = v.stage === "mount" ? smooth(0.5, 1.2, r) : v.stage === "arrive" && v.props.given ? 1 - smooth(1.5, 2.3, v.st - v.props.given) : 1; return { roll: Math.PI * k, y: 0.075 * k + 0.12 * Math.sin(k * Math.PI) }; } },
        { mesh: "cupDown", at: [w.x - 4.72, 0.45, w.z - 4.84], r: 0.4, max: 70 },
        { mesh: "blueCloth", at: [c.x + 0.62, 1.15, c.z + 0.5], face: 200, r: 1, max: 90, when: after(["mount"]) },
      ],
      souls: [
        { style: "folk", at: [w.x - 5.9, 0, w.z - 5.1], face: 135, act: "work", when: after(["mount", "arrive"]) },
        { style: "folk2", at: [c.x + 1.3, 0, c.z + 1.8], face: 320, act: "tap", when: after(["mount"]) },
        ...[0, 1, 2].map((i): Soul => ({ style: i % 2 ? "folk" : "folk2", at: [w.x + 16, 0, w.z + 14], face: 0, act: "carry", far: true, when: after(["arrive"]), move: ({ t }) => { const k = (t * 0.06 + i * 0.33) % 1; return { x: 6 * Math.sin(k * 6.28), z: -12 + 24 * k, turn: 0.35 * Math.cos(k * 6.28) }; } })),
      ],
      shots: [
        { till: 1.5, from: [w.x - 3.7, 1.2, w.z - 3.9], at: [w.x - 5.1, 0.62, w.z - 4.65], from2: [w.x - 4.0, 1.0, w.z - 4.0], fov: 34 },
        { till: 3.9, from: g(1, 5, 2.4), at: g(1, -8, 2.2), from2: g(1, 74, 8), at2: g(1, -20, 3), fov: 50, fov2: 44 },
        { till: 4.9, from: [c.x + 3.6, 1.7, c.z + 2.9], at: [c.x + 0.7, 0.9, c.z + 0.4], from2: [c.x + 3.1, 1.6, c.z + 2.2], at2: [c.x, 0.9, c.z], fov: 46 },
        REN,
      ],
    };
  },
  master: () => {
    const s = SLABS[0];
    return {
      things: [
        { mesh: "cliffHomes", at: [-2110, 0, 690], face: 180, r: 70, max: 2400, far: true, sand: 0.35 },
        { mesh: "bowls", at: [THAL.x - 6, 1.4, THAL.z + 15.5], r: 0.4, max: 60, when: (v) => v.mission === "master" },
      ],
      souls: [
        { style: "folk", at: [s.x + 1.7, 0, s.z + 0.8], face: 262, act: "sweep", when: (v) => v.stage === "stones" && !v.props.slab0, move: ({ v }) => (v.reveal ? {} : { x: 3.4, z: -2.6, turn: -0.8 }) },
        { style: "folk", at: [SLABS[2].x + 4.4, 0, SLABS[2].z + 2.2], face: 300, act: "sweep", s: 0.7, when: (v) => v.stage === "stones" && !!v.props[SLABS[2].id] },
        { style: "nahl", at: [SLABS[2].x + 5.3, 0, SLABS[2].z + 2.6], face: 285, act: "reach", when: (v) => v.stage === "stones" && !!v.props[SLABS[2].id] },
        { style: "folk2", at: [-2116, 7.1, 694.2], face: 180, act: "practice", far: true, when: (v) => !!v.props.slab0 || v.stage !== "stones" },
        { style: "folk", at: [-2086, 7.1, 693.6], face: 180, act: "sweep", far: true },
        { style: "folk2", at: [-2140, 1, 695], face: 150, act: "sit", far: true },
        { style: "folk", at: [-2098, 13, 694.4], face: 190, act: "lean", far: true },
      ],
      shots: [
        { till: 1.25, from: [s.x + 1.5, 1.5, s.z + 2.6], at: [s.x + 0.2, 1.25, s.z], from2: [s.x + 1.0, 1.5, s.z + 2.9], fov: 42 },
        { till: 3.75, from: [-2028, 13, 930], at: [-2090, 2, 830], from2: [-2052, 16, 948], at2: [-2100, 3, 800], fov: 54, fov2: 46 },
        { ...REN, fov: 36 },
      ],
    };
  },
  shadow: () => {
    const x = TOLL.x,
      z = -500,
      ledge = (i: number): V3 => [x - ALCOVES[i][0], ALCOVES[i][1], z + 4.6];
    return {
      things: [
        { mesh: "gorgeHomes", at: [x, 0, z], face: 0, r: 64, max: 1800, far: true, sand: 0.3 },
        // The lamps people eat by: pinched out one after another when the bell goes.
        ...ALCOVES.map(([ax, ay], i): Thing => ({ mesh: "homeLamp", at: [x + ax + 0.2, ay + 0.25, z - 4.4], r: 1, max: 1200, far: true, move: ({ v, age }) => (v.props.alarm && (age("alarm") < 0 || age("alarm") > i * 0.45 + 0.6) ? null : {}) })),
        { mesh: "scales", at: [x - 6, TOLL.y * 0 + 2.4, TOLL.z - 14.4], face: 180, r: 3, max: 300, when: (v) => v.mission === "shadow" },
        { mesh: "nook", at: [x + 3, 0, z - 17], face: 180, s: 2.4, r: 9, max: 400, shot: true },
        { mesh: "washing", at: [x + 3, 7.5, z - 17.4], face: 0, r: 4, max: 300, shot: true },
        { mesh: "blueCloth", at: [2383.2, 2.6, -611.6], face: 250, r: 1, max: 120, when: (v) => v.mission === "shadow" },
        { mesh: "stool", at: [2368.4, 0.02, -629.6], r: 0.5, max: 60, when: (v) => v.mission === "shadow" },
      ],
      souls: [
        ...[1, 3, 7, 9, 11].map((i): Soul => ({ style: i % 2 ? "folk" : "folk2", at: [2 * x - ledge(i)[0] - 0.9, ledge(i)[1], z - 4.6], face: 350, act: "sit", far: true })),
        { style: "infantry", at: [x + 7, 0, TOLL.z + 34], face: 170, act: "sweep", shot: true },
      ],
      shots: [
        { till: 1.75, from: [x + 13, 1.5, TOLL.z + 42], at: [x + 7, 1.4, TOLL.z + 33], from2: [x + 11.4, 1.6, TOLL.z + 41], at2: [x + 1, 2.4, TOLL.z + 28], fov: 48 },
        { till: 5.25, from: [x + 9.5, 9.6, z - 12], at: [x + 1, 8.6, z - 40], from2: [x + 1.5, 11, z - 13], at2: [x - 2, 7, z - 120], fov: 50, fov2: 36 },
        { till: 99, from: [2399, 7.2, -599], at: [2380, 2.2, -613], from2: [2391, 2.4, -606.5], at2: [2378, 1.4, -614.5], fov: 52 },
      ],
    };
  },
  mirrors: () => {
    const X = FLATS.x,
      Z = FLATS.z,
      wg = WAGONS[1],
      gr = GREAT[0],
      over = (v: SunView) => cartRun(v.st);
    return {
      things: [
        { mesh: "lowKiln", at: [X + 40, 10, Z - 330], face: 180, s: 1.6, r: 92, max: 3000, far: true, sand: 0.35, when: (v) => v.mission === "mirrors" },
        { mesh: "sunCoin", at: [X + wg[0] - 0.6, 0.35, Z + wg[1] + 1.5], face: 180, r: 0.4, max: 60, shot: true, move: ({ r }) => ({ x: 0.5 * r, y: 0.42 * r }) },
        { mesh: "cart", at: [X - 26, 0, Z + 163], face: 60, r: 2.4, max: 500, sand: 0.15, when: (v) => v.mission === "mirrors" && v.stage !== "dusk" },
        { mesh: "cart", at: [X + CART.x, 0, Z + CART.z], face: -31, r: 2.4, max: 500, sand: 0.15, when: (v) => v.mission === "mirrors" && v.stage === "dusk" && v.st > 6, move: ({ v }) => ({ x: -9 * over(v), z: -15 * over(v) }) },
      ],
      souls: [
        { style: "folk2", at: [X - 27.6, 0, Z + 164.2], face: 40, act: "lean", when: (v) => v.mission === "mirrors" && v.stage !== "dusk" },
        { style: "folk", at: [X - 24.4, 0, Z + 164.8], face: 20, act: "stand", s: 0.72, when: (v) => v.mission === "mirrors" && v.stage !== "dusk" },
        // Across the field by daylight, ahead of where Ren stands. She runs on; he starts to call her
        // back, sees what he is doing, and lets the hand down.
        ...(["wave", "carry"] as const).map((act, i): Soul => ({ style: "folk2", at: [X + 13.4, 0, Z - 3.4], face: -31, act, when: (v) => v.mission === "mirrors" && v.stage === "dusk" && v.st > 6 && (v.st > 16 && v.st < 22) === !i, move: ({ v }) => ({ x: -9 * over(v), z: -15 * over(v) }) })),
        { style: "folk", at: [X + 11.4, 0, Z - 4.6], face: -31, act: "stand", s: 0.72, when: (v) => v.mission === "mirrors" && v.stage === "dusk" && v.st > 6, move: ({ v }) => ({ x: -4 * smooth(12, 16, v.st) - 6 * smooth(22, 28, v.st), z: -7 * smooth(12, 16, v.st) - 10 * smooth(22, 28, v.st), turn: 2.8 * smooth(16, 16.8, v.st) * (1 - smooth(21.6, 22.4, v.st)) }) },
      ],
      shots: [
        { till: 1.5, from: [X + wg[0] + 1.4, 0.95, Z + wg[1] + 5.2], at: [X + wg[0], 0.75, Z + wg[1]], from2: [X + wg[0] + 1, 1.05, Z + wg[1] + 4.6], fov: 44 },
        { till: 4.5, from: [X - 20, 4, Z + 62], at: [X - 12, 0, Z + 30], from2: [X - 30, 15, Z + 48], at2: [X + gr.x, 2.6, Z + gr.z], fov: 56 },
        REN,
      ],
    };
  },
  back: () => {
    const c = siteAt("city"),
      k = siteAt("crest"),
      h = Math.atan2(k.x - c.x, -(k.z - c.z)),
      dir = [Math.sin(h), -Math.cos(h)],
      side = [-dir[1], dir[0]],
      deg = h / DEG;
    // The town under the ships: grounded bows across the bowl, at the city's near edge.
    const T = (r: number, s: number, up: number): V3 => [c.x + dir[0] * r + side[0] * s, up, c.z + dir[1] * r + side[1] * s];
    const keel = (r: number, s: number, up = 0): Thing => ({ mesh: "keelTown", at: T(r, s, up), face: deg, s: 1, r: 60, max: 9000, far: true, sand: 0.1, when: (v) => v.mission === "back" });
    // In the middle keel's own frame: right, up, toward the open side.
    const K = (x: number, up: number, out: number): V3 => T(540 + out, -x, up);
    return {
      things: [
        keel(540, 0), keel(505, 118), keel(505, -122), keel(560, 230, 4), keel(556, -236, 4),
        { mesh: "farWindows", at: [c.x, 0, c.z], face: deg + 180, r: 440, max: 12000, far: true, when: (v) => v.mission === "back" },
        { mesh: "oven", at: K(-6, 0, 2), face: deg, r: 3, max: 200, when: (v) => v.stage === "arrive" },
        { mesh: "nook", at: K(7, 0, 6), face: deg, r: 4, max: 200, when: (v) => v.stage === "arrive" },
        { mesh: "windowFrame", at: K(7, 1.1, 8.05), face: deg + 180, r: 1.4, max: 200, shot: true },
        { mesh: "shutter", at: K(7.5, 1.1, 8.3), face: deg, r: 1, max: 200, shot: true, move: ({ r }) => ({ turn: 2.1 * smooth(6.3, 7.1, r) }) },
        { mesh: "shutter", at: K(6.5, 1.1, 8.3), face: deg + 180, r: 1, max: 200, shot: true, move: ({ r }) => ({ turn: -2.1 * smooth(6.4, 7.2, r) }) },
      ],
      souls: [
        { style: "folk2", at: K(-6.7, 0, 3.9), face: deg + 200, act: "reach", when: after(["arrive"]) },
        { style: "folk", at: K(-3.6, 0, 5), face: deg + 150, act: "carry", when: after(["arrive"]) },
        { style: "folk", at: K(8.6, 0, 9), face: deg + 220, act: "reach", s: 0.68, shot: true },
      ],
      shots: [
        { till: 2, ride: true, from: [2.6, 0.15, -9], at: [0, 1.8, 30], from2: [2.2, 0.5, -5], at2: [0, 6, 60], fov: 58 },
        { till: 6, from: K(-20, 5, 22), at: K(-6, 4, 0), from2: K(-9.5, 2.2, 8.5), at2: K(-3, 5, -8), fov: 62, fov2: 58 },
        { till: 7.6, from: K(7.4, 1.8, 13), at: K(7, 1.75, 8), from2: K(7.1, 1.75, 11.4), fov: 40 },
        REN,
      ],
    };
  },
  banners: () => {
    const A = ridePoint(LINE.s, LINE.gap),
      R = (s: number, off: number, up: number): V3 => { const q = ridePoint(LINE.s + s, LINE.gap + off); return [q.x, up, q.z]; },
      deg = A.h / DEG,
      on = (v: SunView) => v.mission === "banners";
    return {
      things: [
        { mesh: "oven", at: [SAEL.x - 45, 0, SAEL.z + 30], face: 60, r: 3, max: 700, sand: 0.1, when: on },
        { mesh: "washing", at: [SAEL.x - 50, 0, SAEL.z + 18], face: 80, r: 4, max: 600, when: on },
        { mesh: "ropeLift", at: [SAEL.x + 20, 0, SAEL.z - 52], face: 200, r: 9, max: 900, when: on },
        { mesh: "halfHouse", at: [SAEL.x + 50, 0, SAEL.z - 20], face: 250, r: 6, max: 900, sand: 0.1, when: on },
        { mesh: "stool", at: [BANNERS[0].x + 1.1, 0, BANNERS[0].z + 0.8], r: 0.5, max: 120, when: (v) => v.stage === "second" },
        { mesh: "nook", at: [SAEL.x - 16, 0, SAEL.z + 5.3], face: 110, s: 0.95, r: 4, max: 300, when: (v) => ["marshal", "garrison"].includes(v.stage) },
      { mesh: "markedDoor", at: [SAEL.x - 14, 0, SAEL.z + 6], face: 110, r: 2, max: 300, when: (v) => ["marshal", "garrison"].includes(v.stage) },
        { mesh: "paintedOver", at: [SAEL.x - 14, 0, SAEL.z + 6], face: 110, r: 2, max: 200, when: (v) => v.stage === "garrison" && v.props.answer === 1 && since(v, "sworn") > 4.6 },
        { mesh: "signalFlag", at: R(2.4, 34, 12.6), face: deg - 90, s: 1.6, r: 4, max: 900, shot: true },
        { mesh: "crates", at: R(8.4, 33.4, 0), face: deg, r: 3, max: 300, shot: true },
        { mesh: "washing", at: R(11, 42, 0), face: deg + 200, r: 4, max: 300, shot: true },
      ],
      souls: [
        { style: "folk2", at: [SAEL.x - 43.6, 0, SAEL.z + 28.6], face: 250, act: "work", when: on },
        { style: "folk", at: [SAEL.x + 47, 0, SAEL.z - 21], face: 70, act: "carry", when: on },
        { style: "folk", at: [SAEL.x + 18, 0, SAEL.z - 49], face: 160, act: "pull", when: on },
        // With Nahl's people that is Nahl's to put right; under orders, somebody does it alone.
        ...(["nahl", "ally"] as const).map((style): Soul => ({ style, at: [BANNERS[0].x + 1.05, 0, BANNERS[0].z + 0.75], face: 305, act: "pull", when: (v) => v.stage === "second" && knows(v, "oath=claim") === (style === "ally") })),
        { style: "infantry", at: [SAEL.x - 12.6, 0, SAEL.z + 6.4], face: 290, act: "bow", when: (v) => v.stage === "garrison" && !(since(v, "sworn") > 4.6 && v.props.answer === 0) },
        { style: "infantry", at: [SAEL.x - 12.6, 0, SAEL.z + 6.4], face: 60, act: "wave", when: (v) => v.stage === "garrison" && since(v, "sworn") > 4.6 && v.props.answer === 0 },
        { style: "folk", at: R(9.6, 36, 0), face: deg - 90, act: "carry", shot: true },
        { style: "folk2", at: R(9.4, 37.6, 0), face: deg + 90, act: "reach", shot: true },
        { style: "folk", at: R(10.6, 35.2, 0), face: deg - 40, act: "lean", s: 0.68, shot: true },
      ],
      shots: [
        { till: 1.25, from: R(17, 40, 6), at: R(4, 35, 6.5), from2: R(16, 40.4, 2.6), at2: R(8, 36, 1.4), fov: 54 },
        { till: 3.75, from: R(-26, 92, 5), at: R(0, 62, 4), from2: R(-30, 12, 5), at2: R(0, 0, 4), fov: 52, fov2: 46 },
        REN,
      ],
    };
  },
  tempest: () => ({
    things: [
      { mesh: "surveyHamlet", at: [76, 0, 10], face: 270, r: 42, max: 900, far: true, sand: 0.3 },
      { mesh: "surveyHamlet", at: [-76, 0, -24], face: 90, r: 42, max: 900, far: true, sand: 0.3 },
      // Pulled inward when the machine stops.
      ...PADS.flatMap(([px, py], i): Thing[] => [
        { mesh: "woolPad", at: [76 - 3.6, py, 10 + px], face: 270, r: 1, max: 500, far: true, move: ({ v }) => (v.stage === "clearing" ? { x: 1.4 * smooth(1 + i * 0.35, 2 + i * 0.35, v.st), s: 1 - 0.6 * smooth(1 + i * 0.35, 2 + i * 0.35, v.st) } : {}) },
        { mesh: "woolPad", at: [-76 + 3.6, py, -24 - px], face: 90, r: 1, max: 500, far: true, move: ({ v }) => (v.stage === "clearing" ? { x: -1.4 * smooth(1.2 + i * 0.35, 2.2 + i * 0.35, v.st), s: 1 - 0.6 * smooth(1.2 + i * 0.35, 2.2 + i * 0.35, v.st) } : {}) },
      ]),
      ...[0, 1, 2].map((i): Thing => ({ mesh: "wire", at: [0, 25 + i * 2.6, 4 - i * 5], r: 72, max: 600, far: true, move: ({ t, v }) => { const still = v.props["mast" + i] || v.props.calmed; return { y: still ? 0 : (0.34 - i * 0.07) * Math.sin(t * (31 + i * 9)) }; } })),
      { mesh: "woolStrip", at: [1.2, 2.5, 74.95], face: 180, r: 1, max: 60, move: ({ t, v }) => ({ tip: v.reveal ? 0.02 * Math.sin(t) : 0.12 * Math.sin(t * 2) }) },
    ],
    souls: [
      ...[2, 4, 8].map((i): Soul => ({ style: i % 4 ? "folk" : "folk2", at: [70.6, PADS[i][1] - 1.2, 10 + PADS[i][0] + 1.6], face: 270, act: "lean", far: true, when: after(["clearing"]) })),
    ],
    shots: [
      { till: 1.25, from: [2.1, 1.6, 77.6], at: [1.1, 1.9, 74.9], from2: [2.3, 1.9, 78], at2: [1, 2, 74.9], fov: 46 },
      { till: 3.75, from: [2.2, 3.2, 79.5], at: [0, 3, 60], from2: [3, 9.5, 83], at2: [0, 8, 0], fov: 56 },
      REN,
    ],
  }),
  sleeping: () => ({
    things: [
      { mesh: "underStreet", at: [0, 5.75, 0], s: 0.56, r: 26, max: 300 },
      { mesh: "nook", at: [70, 1.9, 44], face: 180, r: 4, max: 200, shot: true },
      { mesh: "tap", at: [70, 1.9, 42.8], face: 180, r: 1.4, max: 200, shot: true },
      ...VALVES.map((q, i): Thing => ({ mesh: ["collarHand", "collarGrain", "collarFish"][i], at: [q.x - Math.sign(q.x) * -2.6, 2.5, q.z], face: q.x < 0 ? 90 : 270, r: 0.7, max: 70 })),
      // Over each wheel, a grate up to one of the kitchens it feeds.
      ...VALVES.flatMap((q, i): Thing[] => {
        const e = Math.sign(q.x),
          at: V3 = [q.x + e * 3.42, 3.5, q.z + 2.1],
          face = e < 0 ? 90 : 270;
        return [{ mesh: "grate", at, face, r: 1, max: 90 }, { mesh: "stream", at, face, r: 1, max: 60, move: ({ v, t }) => (v.props[q.id] && v.stage !== "descend" ? { s: 1 + 0.02 * Math.sin(t * 40), y: 0 } : null) }, ...(i === 1 ? [{ mesh: "wetRag", at, face, r: 1, max: 60, when: (v: SunView) => !!v.props[q.id] }] : [])];
      }),
      // The third kitchen, across from the top of the stair.
      { mesh: "nook", at: [27.4, 2.4, -40.4], face: 270, r: 4, max: 120, when: (v) => ["captain", "stair"].includes(v.stage) },
      { mesh: "tap", at: [28.6, 2.4, -39.2], face: 270, r: 1.4, max: 90, when: (v) => ["captain", "stair"].includes(v.stage) },
    ],
    souls: [
      { style: "nahl", at: [21.7, 2.4, -39.4], face: 80, act: "stand", when: after(["stair"]) },
      { style: "folk2", at: [27, 2.4, -41.2], face: 200, act: "bow", when: after(["stair"]) },
      { style: "folk", at: [70.9, 1.9, 44], face: 312, act: "reach", s: 0.68, shot: true },
      { style: "folk2", at: [69, 1.9, 43.7], face: 50, act: "work", shot: true },
    ],
    shots: [
      { till: 1.75, from: [70, 3.4, 47.4], at: [70.05, 3, 43], from2: [70, 3.2, 46.2], fov: 46 },
      { till: 5.25, from: [2, 4.4, 27], at: [-12, 3.4, 6], from2: [-3, 3.5, 14], at2: [-23, 2.4, 14], fov: 60, fov2: 52 },
      REN,
    ],
  }),
  caravan: () => {
    const X = 76,
      Z = -14;
    return {
      things: [
        // The glazier got this far.
        { mesh: "cart", at: [9.5, 0, 121], face: 300, r: 2.4, max: 260, sand: 0.1, when: (v) => knows(v, "mirrors") },
        { mesh: "spindleRow", at: [X, 0, Z], face: 270, r: 54, max: 1800, far: true, sand: 0.3 },
        // Each family's can goes up as the hauler comes level with it.
        ...SPINDLES.map(([sx, sy], i): Thing => ({ mesh: "can", at: [X - 2.7, 1.4, Z + sx + 2], s: 1.5, r: 1, max: 900, far: true, move: ({ v }) => { const near = (v.props.haul ?? 0) - (40 + (SPINDLES.length - 1 - i) * 19); return { y: (sy - 3.2) * smooth(0, 14, near) }; } })),
      ],
      souls: [
        ...[1, 4, 6].map((i): Soul => ({ style: i % 2 ? "folk" : "folk2", at: [X - 0.4, 12, Z + SPINDLES[i][0] + 0.6], face: 270, act: "pull", far: true })),
      ],
      shots: [
        { till: 1.5, from: [4.9, 0.95, 124.6], at: [2, 0.95, 124.4], from2: [5.6, 1, 125], fov: 40 },
        { till: 4.5, from: [7, 4, 131], at: [0, 2, 110], from2: [12, 30, 138], at2: [-2, 0, 50], fov: 60 },
        REN,
      ],
    };
  },
  siege: () => ({
    things: [
      { mesh: "registries", at: [0, 0, -72], face: 180, r: 100, max: 5000, far: true, sand: 0.1 },
      { mesh: "markedDoor", at: [-34, 0, 64], face: 60, r: 2, max: 200, sand: 0.1 },
      { mesh: "nook", at: [-36.4, 0, 65.4], face: 60, s: 0.95, r: 4, max: 200, sand: 0.1 },
      { mesh: "rod", at: [-32.12, 0, 63.29], face: 60, r: 1, max: 120, when: after(["field"]), move: ({ r }) => ({ y: 0.55 * smooth(0.3, 1.3, r), tip: -0.12 }) },
      { mesh: "stool", at: [-32.8, 0, 65.8], r: 0.5, max: 90 },
      { mesh: "paintedOver", at: [-34, 0, 64], face: 60, r: 2, max: 160, when: (v) => knows(v, "garrison=fear") },
      { mesh: "crates", at: [COURT.x + 3.7, 0, COURT.z - 1.3], face: 262, s: 0.5, r: 2, max: 90, when: after(["verdict"]) },
      { mesh: "ledgerBoard", at: [COURT.x + 3.85, 1.02, COURT.z - 1.25], face: 262, r: 0.5, max: 60, when: after(["verdict"]), move: ({ v }) => (v.props.answer === 1 ? { roll: Math.PI * 2 * smooth(0.6, 1.6, since(v, "sworn")) } : {}) },
      { mesh: "stool", at: [COURT.x + 4.6, 0, COURT.z + 0.4], r: 0.5, max: 90, move: ({ v }) => (v.stage === "verdict" && v.props.answer === 0 ? { x: 1.6 * (1 - smooth(0.4, 1.8, since(v, "sworn"))) } : null) },
    ],
    souls: [
      { style: "folk", at: [-31.7, 0, 63.2], face: 230, act: "carry", when: after(["field"]) },
      { style: "folk2", at: [-33.2, 0, 66.6], face: 100, act: "sit", when: after(["field", "winches"]) },
      // One of the soldiers who was let go, showing them which doors are homes; or a family in front of its own number.
      { style: "infantry", at: [-30.4, 0, 65.6], face: 290, act: "wave", when: (v) => ["field", "winches"].includes(v.stage) && knows(v, "garrison=mercy") },
      { style: "folk", at: [-33.1, 0, 64.6], face: 60, act: "shield", when: (v) => ["field", "winches"].includes(v.stage) && knows(v, "garrison=fear") },
      // The clerk is already writing.
      { style: "folk", at: [COURT.x + 4.4, 0, COURT.z - 1.2], face: 262, act: "work", when: after(["verdict"]) },
      { style: "folk2", at: [COURT.x + 5, 0, COURT.z + 1.6], face: 262, act: "bow", when: (v) => v.stage === "verdict" && knows(v, "governor=trial") },
      ...[-1, 1].map((s): Soul => ({ style: s < 0 ? "ally" : "ally2", at: [s * 2.6, 0, 80], face: 0, act: "stand", shot: true, move: ({ r }) => ({ z: -2.2 * clamp(r - 5, 0, 3) }) })),
    ],
    shots: [
      { till: 1.75, from: [-29.6, 1.7, 65.6], at: [-33, 1.2, 63.8], from2: [-29.9, 1.6, 64.7], at2: [-32.4, 1.5, 63.6], fov: 44 },
      { till: 5.25, from: [-6, 6, 66], at: [0, 8, -60], from2: [0, 20, 72], at2: [0, 34, -72], fov: 48, fov2: 60 },
      REN,
    ],
  }),
  fleet: () => ({
    things: [
      { mesh: "galley", at: [0, 2.9, 50.95], face: 180, s: 0.58, r: 6, max: 600 },
      ...[0, 1, 2].flatMap((i): Thing[] => [
        { mesh: "galleyLamp", at: [2.6 - i * 2.6, 4.5, 50], s: 0.55, r: 1, max: 500, when: (v) => !v.props["eng" + i] },
        { mesh: "galleyAmber", at: [2.6 - i * 2.6, 4.5, 50], s: 0.55, r: 1, max: 500, when: (v) => !!v.props["eng" + i] },
      ]),
      { mesh: "heronMark", at: [HELM.x, 1.42, HELM.z + 0.62], face: 180, r: 0.4, max: 40, when: after(["bridge", "helm"]) },
      { mesh: "sheet", at: [0.6, 3.8, 51.05], face: 180, r: 1, max: 60, shot: true, move: ({ r }) => { const k = smooth(0.1, 0.7, r); return { x: 3.4 * (1 - k), y: -1.4 * (1 - k) + 1.4 * smooth(1.3, 1.6, r), z: 4 * (1 - k), roll: 1.7 * (1 - k) + 0.05 * Math.sin(r * 24), tip: 0.9 * (1 - k) }; } },
    ],
    souls: [
      { style: "folk", at: [-1.8, 3.05, 49.6], face: 180, act: "work", s: 0.62 },
      { style: "folk2", at: [1.7, 3.05, 49.6], face: 170, act: "work", s: 0.62 },
      // Whoever is standing holds on to someone who isn't.
      { style: "folk", at: [-5.6, 0, -66], face: 60, act: "carry", when: after(["helm"]), move: ({ v }) => ({ roll: 0, y: v.props.turned ? -0.1 : 0 }) },
      { style: "folk2", at: [-5, 0, -65.5], face: 240, act: "kneel", when: after(["helm"]) },
    ],
    shots: [
      { till: 1.5, from: [1.8, 4, 55.6], at: [0.4, 3.8, 51], from2: [1.4, 3.95, 54.4], fov: 46 },
      { till: 4.5, from: [66, -16, 74], at: [0, -4, -10], from2: [50, 8, 92], at2: [0, 0, 20], fov: 58 },
      REN,
    ],
  }),
  furnace: () => ({
    things: [
      { mesh: "rimTown", at: [92, 0, 0], face: 270, r: 118, max: 2400, far: true },
      { mesh: "rimTown", at: [-92, 0, -14], face: 90, r: 118, max: 2400, far: true },
      { mesh: "kitchenBell", at: [-3.9, 2.4, 84.4], r: 0.4, max: 60 },
      // It will not lie flat while the floor shakes. Then it does.
      { mesh: "hinge", at: [-4.1, 1.02, 85.4], face: 120, r: 0.4, max: 60, when: after(["hammers"]), move: ({ t }) => ({ y: 0.05 * Math.abs(Math.sin(t * 9)), tip: 0.22 * Math.sin(t * 17), roll: 0.2 * Math.sin(t * 13) }) },
      { mesh: "bench", at: [2.1, 0, -53.6], face: 20, r: 1.6, max: 90, when: after(["choir"]) },
      { mesh: "hinge", at: [2, 0.49, -53.5], face: 160, r: 0.4, max: 60, when: after(["choir"]) },
    ],
    souls: [
      { style: "folk2", at: [3.6, 0, 84.8], face: 235, act: "shield", when: after(["hammers"]) },
      { style: "folk", at: [-4.6, 0, 86], face: 120, act: "work", when: after(["hammers"]) },
    ],
    shots: [
      { till: 1.5, from: [2.3, 1.75, 86.4], at: [3.5, 1.6, 84.9], from2: [2.0, 1.75, 86.2], fov: 38 },
      { till: 4.5, from: [0, 21, 97], at: [0, 2, 62], from2: [0, 19, 62], at2: [58, 20, -34], fov: 62 },
      REN,
    ],
  }),
  tide: () => ({
    things: [
      { mesh: "roofStreet", at: [-66, 0.4, 14], face: 90, r: 62, max: 2200, far: true },
      { mesh: "roofStreet", at: [70, 0.4, -14], face: 270, r: 62, max: 2200, far: true },
      ...([[-54, 1.2, 40], [58, 1, 12], [-54, 1.2, -16]] as V3[]).map((at, i): Thing => ({ mesh: "drownedLights", at: [at[0], at[1] - 2.4, at[2]], face: at[0] < 0 ? 90 : 270, r: 24, max: 600, far: true, when: (v) => !!v.props["bell" + i] })),
      { mesh: "kitchenBell", at: [-61.4, 5.6, 7.4], s: 2.2, r: 1, max: 400, far: true, move: ({ v, age, t }) => (v.props.bell1 && age("bell1") > 1 && age("bell1") < 9 ? { roll: 0.7 * Math.sin(t * 11) } : {}) },
      // The bakery, down in the drowned street, still says so.
      { mesh: "loaf", at: [-15.7, 3.3, -29], face: 90, s: 2.4, r: 0.8, max: 200 },
      { mesh: "doorFrame", at: [-7, 0, 62], face: 30, r: 1.6, max: 90 },
      ...[0, 1, 2].map((i): Thing => ({ mesh: "littleFish", at: [-7, 0.8 + i * 0.16, 62], r: 0.5, max: 30, move: ({ r, t, v }) => { const s = v.reveal ? r * 1.6 - 1.2 - i * 0.5 : ((t * 0.5 + i) % 9) - 4.5; return seaAt(v.time) < 1.1 ? null : { x: Math.sin(s + i) * 0.25 - 0.5 * s, z: 0.87 * s, turn: Math.PI + 0.52 + 0.3 * Math.cos(t * 9 + i) }; } })),
    ],
    souls: [...[0, 1, 2, 3].map((i): Soul => ({ style: i % 2 ? "folk" : "folk2", at: [-62, 3.6, 40 - i * 17], face: 80, act: (["lean", "work", "stand", "pull"] as const)[i], far: true })), { style: "folk2", at: [-4.4, 3, -65.4], face: 40, act: "lean", when: after(["surface"]) }],
    shots: [
      { till: 1.5, from: [-5.4, 0.62, 66], at: [-7, 1.1, 61.5], from2: [-6, 0.6, 64.6], at2: [-7.6, 1.9, 60], fov: 58 },
      { till: 4.5, from: [20, 2, 56], at: [13, 3.2, 47], from2: [24, 9, 62], at2: [-40, 2, 20], fov: 56 },
      REN,
    ],
  }),
  garden: () => ({
    things: [
      { mesh: "orchard", at: [0, -1, -118], face: 180, r: 76, max: 700, far: true },
      { mesh: "stiltHouses", at: [-74, 0, 18], face: 90, r: 44, max: 500, far: true },
      { mesh: "stiltHouses", at: [76, 0, -6], face: 270, r: 44, max: 500, far: true },
      // Curtains drawn one at a time as the night goes on.
      ...[0, 1, 2, 3, 4, 5, 6].flatMap((i): Thing[] => { const x = -39 + i * 13, y = 6.3 + ((i * 5) % 3) * 0.8, gone = (n: Now) => (["path"].includes(n.v.stage) ? n.v.st > 14 + i * 9 : i < 5 ? true : n.v.stage === "self" || n.v.stage === "lanterns"); return [{ mesh: "curtainLamp", at: [-71.2, y, 18 + x], face: 90, r: 1, max: 400, far: true, move: (n) => (gone(n) ? null : {}) }, { mesh: "curtainLamp", at: [73.2, y, -6 - x], face: 270, r: 1, max: 400, far: true, move: (n) => (gone(n) ? null : {}) }]; }),
      { mesh: "bowls", at: [13.6, 0.03, -36.9], r: 0.4, max: 60 },
      { mesh: "moth", at: [-2.6, 1.7, 77.8], s: 1.8, r: 0.3, max: 20, move: ({ t }) => ({ x: 0.34 * Math.sin(t * 2.7), y: 0.14 * Math.sin(t * 4.1), z: 0.34 * Math.cos(t * 2.7), turn: -t * 2.7, roll: 0.5 * Math.sin(t * 40) }) },
    ],
    souls: [{ style: "reflection", at: [-11.5, 0, 69], face: "ren", act: "stand", shot: true, move: ({ r }) => (r > 1.4 && r < 3.3 ? {} : null) }],
    shots: [
      { till: 1.25, from: [-1.1, 1.3, 80.4], at: [-2.6, 1.75, 77.8], from2: [-1.5, 1.35, 80.2], fov: 42 },
      { till: 3.75, from: [-2.6, 0.75, 81], at: [-9, 1, 70], from2: [1.6, 0.9, 81.6], at2: [-6, 1.2, 68], fov: 46 },
      REN,
    ],
  }),
  blades: () => ({
    things: [
      { mesh: "galleries", at: [0, 0, 0], r: 110, max: 2400, far: true },
      { mesh: "bench", at: [9.6, 0, 16.6], face: 210, r: 1.4, max: 120 },
      // Set down, or let fall.
      { mesh: "oldKey", at: [0.7, 0, -0.2], face: 30, r: 0.4, max: 60, when: (v) => v.stage === "debt" && !!v.props.sworn, move: ({ v }) => { const s = since(v, "sworn"); return v.props.answer === 1 ? { y: Math.max(0.01, 0.9 - 4.9 * Math.max(0, s - 0.5) ** 2), roll: s < 0.93 ? s * 5 : 0.3 } : { y: 0.9 * (1 - smooth(0.6, 1.8, s)) + 0.01 }; } },
    ],
    souls: [
      { style: "folk2", at: [9.4, 0, 16.2], face: 215, act: "wrap", when: after(["pair"]) },
      { style: "folk", at: [10.8, 0, 15.8], face: 230, act: "stand", when: after(["pair"]) },
    ],
    shots: [
      { till: 1.5, from: [8.2, 1.35, 14.5], at: [9.3, 1.2, 16.1], from2: [8.0, 1.4, 14.7], fov: 38 },
      { till: 4.5, from: [40, 7, 10], at: [66, 22, -26], from2: [70, 42, 26], at2: [0, 0, 0], fov: 60 },
      REN,
    ],
  }),
  moon: () => ({
    things: [
      { mesh: "brokenRooms", at: [0, 2, 40], r: 130, max: 1200, far: true },
      { mesh: "receivers", at: [11, 0.4, -15.6], face: 180, r: 2.6, max: 260 },
      // A quarter of the pictures clears with each tower that stops.
      ...Array.from({ length: 12 }, (_, i) => i).flatMap((i): Thing[] => { const at: V3 = [11 + 1.6 - (i % 4) * 1.06, 0.4 + 0.42 + Math.floor(i / 4) * 0.68, -15.44], on = (v: SunView) => (v.props["rel" + (i % 3)] ?? 0) > 0; return [{ mesh: "receiverOn", at, face: 180, r: 0.5, max: 160, when: on }, { mesh: "receiverOff", at, face: 180, r: 0.5, max: 160, when: (v) => !on(v), move: ({ t }) => ({ x: 0.006 * Math.sin(t * 61 + i * 7) }) }]; }),
      // The five, crossing the last lit screen, or staying.
      ...[0, 1, 2, 3, 4].map((i): Thing => ({ mesh: "pinpoint", at: [9.9 + i * 0.55, 1.5 + 0.2 * (i % 2), -15.1], s: 2.6, r: 0.3, max: 120, when: (v) => v.stage === "answer" && v.st > 10 && (knows(v, "names=release") || knows(v, "names=keep")), move: ({ v }) => (knows(v, "names=release") ? { x: -2.2 + 1.1 * (v.st - 10) * 0.5, y: 0.12 * Math.sin(v.st * 1.4 + i * 1.3) } : {}) })),
      { mesh: "axlePin", at: [0.6, 1.9, 88.4], r: 0.4, max: 60, shot: true, move: ({ r }) => ({ x: -0.3 * r, y: 0.05 * r, z: -1.1 * Math.max(0, r - 1.2), turn: r * 0.8, roll: r * 1.3 }) },
    ],
    souls: [],
    shots: [
      { till: 1.5, from: [1.6, 1.7, 90.4], at: [0.5, 1.95, 88.4], from2: [1.3, 1.7, 90.2], at2: [0.2, 2, 88.4], fov: 40 },
      { till: 4.5, from: [20, 13, 96], at: [0, 1, 40], from2: [13, 9, 92], at2: [-2, 1, 60], fov: 58 },
      REN,
    ],
  }),
  descent: () => ({
    things: [
      { mesh: "lowerQuarter", at: [130, 30, -20], face: 270, r: 120, max: 6000, far: true },
      { mesh: "lowerQuarter", at: [-110, 30, -170], face: 200, r: 120, max: 6000, far: true },
      { mesh: "sideGate", at: [86, 0, 4], face: 270, r: 3, max: 500 },
      { mesh: "markedDoor", at: [88, 0, -6], face: 270, r: 2, max: 300 },
      { mesh: "hinge", at: [85.2, 0.02, 3.2], face: 200, r: 0.4, max: 60 },
      // The same leaf, wedged under a side gate by the palace door.
      { mesh: "sideGate", at: [18, 0, -40], face: 270, r: 3, max: 300, when: (v) => ["steps", "threshold"].includes(v.stage) },
      { mesh: "hinge", at: [17.3, 0.02, -41.5], face: 200, s: 1.6, r: 0.5, max: 80, when: (v) => ["steps", "threshold"].includes(v.stage) },
    ],
    souls: [
      { style: "folk", at: [84.2, 0, 2.6], face: 80, act: "kneel" }, { style: "folk2", at: [83.6, 0, 5.4], face: 100, act: "reach" }, { style: "ally", at: [82.4, 0, 4.2], face: 90, act: "carry" }, { style: "folk", at: [83, 0, 0.4], face: 60, act: "stand", s: 0.72 }, { style: "folk2", at: [81.4, 0, 6.8], face: 95, act: "carry" },
      // Civilians first, before anybody with a spear.
      ...[0, 1, 2, 3, 4, 5].map((i): Soul => ({ style: i % 2 ? "folk" : "folk2", at: [12.6 + (i % 2) * 0.7, 0, -29], face: 0, act: "carry", s: i === 3 ? 0.7 : 1, when: after(["threshold"]), move: ({ v }) => { const k = v.st * 1.5 - i * 1.6; return k < 0 || k > 25 ? null : { z: -Math.min(11 + (i % 2) * 0.5, k), x: Math.max(0, k - 11), turn: 1.57 * smooth(10, 12, k) }; } })),
      { style: "nahl", at: [9.6, 0, -33.4], face: 60, act: "wave", when: after(["threshold"]) },
    ],
    shots: [
      { till: 1.75, from: [174, 62, -30], at: [200, 58, -26], from2: [96, 66, -6], at2: [200, 54, -30], fov: 54 },
      { till: 5.25, from: [66, 13, 26], at: [90, 6, -10], from2: [77.5, 1.9, 8.6], at2: [85, 1.5, 2.6], fov: 56, fov2: 46 },
      REN,
    ],
  }),
  sovereign: () => ({
    things: [
      { mesh: "handMarks", at: [0, 0.35, DOORS[2].z - 0.5], face: 0, r: 1.4, max: 60 },
      { mesh: "lowerQuarter", at: [0, 30, 260], face: 0, r: 120, max: 3000, far: true },
      ...dawn().things,
    ],
    souls: dawn().souls,
    shots: [
      { till: 1.5, from: [1.5, 2.1, DOORS[2].z - 4.2], at: [0, 1.7, DOORS[2].z - 0.5], from2: [0.6, 1.9, DOORS[2].z - 3.2], fov: 44 },
      ...[2, 1, 0].map((i, j): Shot3 => ({ till: 2.5 + j, from: [0, 2.2, DOORS[i].z + 6], at: [0, 2.6, DOORS[i].z], from2: [0, 2.3, DOORS[i].z + 7.4], fov: 46 })),
      REN,
    ],
  }),
  lessons: () => ({ ...yard(), shots: [{ till: 0.8, from: [YARD.x + 9.2, 1.75, YARD.z + 13.4], at: [YARD.x + 8.2, 0.85, YARD.z + 12], fov: 38 }, { till: 2.2, from: [YARD.x + 11, 2.2, YARD.z + 16], at: [YARD.x + 6, 1.1, YARD.z + 6], from2: [YARD.x + 8, 2.6, YARD.z + 17], at2: [YARD.x - 4, 1.4, YARD.z + 3], fov: 50 }, REN] }),
  training: () => ({ ...yard(), shots: [{ till: 0.8, from: [YARD.x - 8.2, 1.9, YARD.z - 17.4], at: [YARD.x - 9, 1.7, YARD.z - 20], fov: 44 }, { till: 2.2, from: [YARD.x + 9, 3.2, YARD.z + 12], at: [YARD.x - 6, 1.2, YARD.z - 4], from2: [YARD.x + 5, 3, YARD.z + 14], at2: [YARD.x + 4, 1.2, YARD.z - 6], fov: 54 }, REN] }),
};
/** The ring the player learned in: a teaching rail, a windbreak, a bowl of water. */
function yard(): Life {
  const at = (x: number, up: number, z: number): V3 => [YARD.x + x, up, YARD.z + z],
    on = (v: SunView) => v.mission === "lessons" || v.mission === "training";
  return {
    things: [
      { mesh: "sailcloth", at: at(-3, 0, 17.6), face: 0, r: 5, max: 400, when: on },
      { mesh: "sailcloth", at: at(-12.4, 0, 14.8), face: 38, r: 5, max: 400, when: on },
      // Two fingers raised. Nobody is standing there.
      { mesh: "sailShadow", at: at(-3, 0.2, 17.42), face: 0, s: 1.1, r: 1.6, max: 120, when: (v) => v.mission === "training" && knows(v, "blades") },
      { mesh: "teachRail", at: at(-15.6, 0, 4), face: 90, r: 2, max: 200, when: on },
      { mesh: "waterBowl", at: at(8.2, 0, 12), r: 0.7, max: 90, when: on },
      { mesh: "woodSword", at: at(9.1, 0.05, 12.2), roll: 0.3, tip: -0.1, r: 1, max: 60, when: (v) => v.mission === "training" },
      { mesh: "stool", at: at(-14.4, 0, 6.4), r: 0.5, max: 60, when: on },
    ],
    souls: [
      { style: "folk", at: at(8.9, 0, 11.4), face: 230, act: "tap", s: 1, shot: true },
      { style: "folk2", at: at(-21, 0, -14), face: 90, act: "work", far: true, when: (v) => v.mission === "training" },
    ],
    shots: [],
  };
}
const MADE = new Map<string, Life>();
/** A mission's people, neighbourhood and opening pictures. */
export function lifeOf(mission: string): Life | null {
  if (!LIFE[mission]) return null;
  let l = MADE.get(mission);
  if (!l) {
    l = LIFE[mission]();
    const more = again(mission);
    MADE.set(mission, (l = { ...l, things: [...l.things, ...(more.things ?? [])], souls: [...l.souls, ...(more.souls ?? [])] }));
  }
  return l;
}
/** Every model its people and things may show. */
export const lifeNeeds = (mission: string): string[] => {
  const l = lifeOf(mission);
  return l ? [...new Set([...l.things.map((t) => t.mesh), ...l.souls.map((s) => "person:" + s.style)])] : [];
};
/** The last cup, when the ending has one to show. */
export function lastPicture(v: SunView): { eye: V3; at: V3; fov: number } | null {
  const s = v.stage === "dawn" ? dawnShot(v) : null;
  return s && { eye: spot(v.mission, s.from!), at: spot(v.mission, s.at!), fov: s.fov! };
}
/** The picture at `r` seconds of `of`, in the world: eye, what it looks at, how wide; or that it is Ren's own. */
export function picture(mission: string, r: number, still = false): { n: number; eye: V3; at: V3; fov: number } | { n: number; ren: true; k: number; since: number; fov?: number } | { n: number; ride: true; eye: V3; at: V3; fov: number } | null {
  const l = lifeOf(mission);
  if (!l?.shots.length) return null;
  let n = 0;
  while (n < l.shots.length - 1 && r >= l.shots[n].till) n++;
  const s = l.shots[n],
    t0 = n ? l.shots[n - 1].till : 0;
  if (s.ren) return { n, ren: true, k: 0, since: r - t0, fov: s.fov };
  const end = Math.min(s.till, 99) === 99 ? t0 + 1.75 : s.till,
    // At rest at both ends, so no cut lands on a moving horizon.
    k = still ? 0.5 : smooth(0, 1, clamp((r - t0) / (end - t0), 0, 1)),
    mix = (a: V3, b: V3 = a): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)],
    fov = lerp(s.fov ?? 55, s.fov2 ?? s.fov ?? 55, k);
  if (s.ride) return { n, ride: true, eye: mix(s.from!, s.from2), at: mix(s.at!, s.at2), fov };
  return { n, eye: mix(spot(mission, s.from!), s.from2 ? spot(mission, s.from2) : undefined), at: mix(spot(mission, s.at!), s.at2 ? spot(mission, s.at2) : undefined), fov };
}

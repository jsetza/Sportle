/**
 * Sportle Bomber Missions meshes, built from parts with the shared MeshBuilder (aircraftmesh.ts):
 * the four era bombers and three fighters, bombs, torpedoes and rockets, ships, and the ground
 * targets (depots, rail cars, balloons, hangars, factories, radar, guns, the finale's core and
 * shield towers) plus the places to leave alone (villages, a lighthouse, a farm, a hospital ship).
 *
 * All designs are original and family friendly. The sides wear made-up emblems (a yellow
 * star-wing chevron for the Sky League and a grey cog for the Iron Pact); no real insignia.
 * Local frame as in aircraftmesh.ts: +x forward, +y up, +z right; metres.
 */
import { AIR_MATERIALS as M, MeshBuilder, SLOT, shipMesh } from "./aircraftmesh.ts";
import type { HeavyType } from "../shared/aircraft.ts";
import type { AvoidKind, TargetKind } from "../shared/bomber.ts";

type V3 = [number, number, number];
type Mat = { col: V3; rough: number; metal: number; slot: number; emit?: number };
const mat = (col: V3, rough = 0.7, metal = 0.05, slot: number = SLOT.plain, emit = 0): Mat => ({ col, rough, metal, slot, emit });
const canvas = mat([0.82, 0.74, 0.55], 0.85, 0);
const wood = mat([0.42, 0.28, 0.16], 0.8, 0);
const tyre = mat([0.07, 0.07, 0.08], 0.9, 0);
const prop = mat([0.12, 0.11, 0.1], 0.5, 0.3);
const glassM: Mat = { ...M.glass };
const amber = mat([1, 0.75, 0.3], 0.4, 0, SLOT.light, 2.2);

/** A body of revolution along x: profile points [x, r]. */
function lathe(b: MeshBuilder, prof: [number, number][], sides: number, m: Mat, y = 0, z = 0, sy = 1) {
  const rows = prof.map(([x, r]) => Array.from({ length: sides }, (_, i): V3 => [x, y + Math.cos((i / sides) * Math.PI * 2) * r * sy, z + Math.sin((i / sides) * Math.PI * 2) * r]));
  b.grid(rows, m, true);
  const first = prof[0],
    last = prof[prof.length - 1];
  if (first[1] > 0.01) b.fan(rows[0], [first[0] - first[1] * 0.3, y, z], m, [prof[1][0], y, z]);
  if (last[1] > 0.01) b.fan(rows[rows.length - 1], [last[0] + last[1] * 0.3, y, z], m, [prof[prof.length - 2][0], y, z]);
}
/** A body of revolution standing up: profile points [y, r]. */
function upright(b: MeshBuilder, cx: number, cz: number, prof: [number, number][], sides: number, m: Mat) {
  const rows = prof.map(([y, r]) => Array.from({ length: sides }, (_, i): V3 => [cx + Math.cos((i / sides) * Math.PI * 2) * r, y, cz + Math.sin((i / sides) * Math.PI * 2) * r]));
  b.grid(rows, m, true);
  const last = prof[prof.length - 1];
  if (last[1] > 0.01) b.fan(rows[rows.length - 1], [cx, last[0] + 0.01, cz], m, [cx, prof[0][0], cz]);
}
/** A wing panel (thin box) from root to tip, with sweep and dihedral. */
function wing(b: MeshBuilder, x: number, y: number, zRoot: number, zTip: number, chordRoot: number, chordTip: number, thick: number, m: Mat, sweep = 0, dihedral = 0) {
  const s = Math.sign(zTip - zRoot) || 1;
  const span = Math.abs(zTip - zRoot);
  const tipX = x - sweep * span,
    tipY = y + dihedral * span;
  const P = (cx: number, cy: number, cz: number, c: number, top: number): V3[] => [
    [cx + c * 0.5, cy + top, cz],
    [cx - c * 0.5, cy + top * 0.4, cz],
  ];
  const r0 = P(x, y, zRoot, chordRoot, thick),
    r1 = P(tipX, tipY, zTip, chordTip, thick * 0.6);
  const lo0 = P(x, y - thick, zRoot, chordRoot, 0),
    lo1 = P(tipX, tipY - thick * 0.6, zTip, chordTip, 0);
  b.quad(r0[0], r1[0], r1[1], r0[1], m, [0, 1, 0]);
  b.quad(lo0[0], lo0[1], lo1[1], lo1[0], m, [0, -1, 0]);
  b.quad(r0[0], lo0[0], lo1[0], r1[0], m, [1, 0, 0]);
  b.quad(r0[1], r1[1], lo1[1], lo0[1], m, [-1, 0, 0]);
  b.quad(r1[0], lo1[0], lo1[1], r1[1], m, [0, 0, s]);
}
/** The Sky League chevron (yellow star-wing) or the Iron Pact cog, flat on a wing's top. */
function emblem(b: MeshBuilder, x: number, y: number, z: number, r: number, foe: boolean) {
  const up: V3 = [0, 1, 0];
  if (foe) {
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2,
        a2 = ((i + 1) / n) * Math.PI * 2;
      b.tri([x, y, z], [x + Math.cos(a) * r * 0.7, y, z + Math.sin(a) * r * 0.7], [x + Math.cos(a2) * r * 0.7, y, z + Math.sin(a2) * r * 0.7], M.grey, up);
      const am = (a + a2) / 2;
      b.quad([x + Math.cos(am - 0.12) * r * 0.65, y, z + Math.sin(am - 0.12) * r * 0.65], [x + Math.cos(am - 0.1) * r, y, z + Math.sin(am - 0.1) * r], [x + Math.cos(am + 0.1) * r, y, z + Math.sin(am + 0.1) * r], [x + Math.cos(am + 0.12) * r * 0.65, y, z + Math.sin(am + 0.12) * r * 0.65], M.grey, up);
    }
    b.tri([x, y + 0.002, z], [x + r * 0.25, y + 0.002, z + r * 0.15], [x - r * 0.25, y + 0.002, z + r * 0.15], M.dark, up);
  } else {
    const a = M.accent;
    b.tri([x + r, y, z], [x - r * 0.6, y, z - r * 0.9], [x - r * 0.2, y, z], a, up);
    b.tri([x + r, y, z], [x - r * 0.2, y, z], [x - r * 0.6, y, z + r * 0.9], a, up);
  }
}
/** Engine positions (local) of each type, left to right: smoke, fire and the damage panel use them. */
export const ENGINE_POS: Record<HeavyType, V3[]> = {
  kite: [[4.2, 0.2, 0]],
  pelican: [[4.8, 0, 0]],
  thunderhead: [
    [3.2, 0.2, -10.5],
    [3.8, 0.1, -5.2],
    [3.8, 0.1, 5.2],
    [3.2, 0.2, 10.5],
  ],
  arrowhead: [
    [0.5, -0.4, -4.2],
    [0.5, -0.4, 4.2],
  ],
  hornet: [[3.2, 0.2, 0]],
  gadfly: [[4.2, 0, 0]],
  dart: [[-4, 0, 0]],
};
/** The tail gunner's seat (local), where the turret view sits. */
export const TURRET_POS: Partial<Record<HeavyType, V3>> = {
  kite: [-2.2, 1.3, 0],
  pelican: [-1.2, 1.5, 0],
  thunderhead: [-11.5, 1.4, 0],
  arrowhead: [-9.2, 1, 0],
};
/** Plane meshes: opaque and see-through (canopies, the turret bubble). */
export function heavyMesh(type: HeavyType): { opaque: Float32Array; glass: Float32Array } {
  const b = new MeshBuilder(),
    g = new MeshBuilder();
  const foe = type === "hornet" || type === "gadfly" || type === "dart";
  const body = M.body,
    dark = M.dark;
  const propDisc = (x: number, y: number, z: number, r: number) => {
    lathe(b, [[x + 0.4, 0.01], [x + 0.25, 0.35], [x, 0.4]], 8, M.metal, y, z);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 0.3;
      b.box(x + 0.05, y + Math.cos(a) * r * 0.5, z + Math.sin(a) * r * 0.5, 0.04, Math.abs(Math.cos(a)) * r * 0.5 + 0.1, Math.abs(Math.sin(a)) * r * 0.5 + 0.1, prop);
    }
  };
  if (type === "kite" || type === "hornet") {
    // Canvas biplanes: two wings, struts, wires, an open cockpit (or two).
    const L = type === "kite" ? 1 : 0.65;
    const skin = type === "kite" ? body : dark;
    lathe(b, [[-5.6 * L, 0.15], [-3 * L, 0.55], [0, 0.85], [3 * L, 0.9], [4 * L, 0.7]], 8, skin, 0.2);
    const span = (type === "kite" ? 7.5 : 4.6);
    for (const y of [1.9 * L, -0.4 * L]) for (const s of [-1, 1]) wing(b, 0.6 * L, y, 0, s * span, 1.9 * L, 1.7 * L, 0.12, type === "kite" ? canvas : body);
    for (const s of [-1, 1])
      for (const z of [0.4, span * 0.7]) {
        b.box(1.2 * L, 0.75 * L, s * z, 0.06, 1.15 * L, 0.06, wood);
        b.box(0, 0.75 * L, s * z, 0.06, 1.15 * L, 0.06, wood);
      }
    wing(b, -5 * L, 0.35, 0, 2.3 * L, 1.2 * L, 0.8 * L, 0.08, skin);
    wing(b, -5 * L, 0.35, 0, -2.3 * L, 1.2 * L, 0.8 * L, 0.08, skin);
    b.quad([-4.4 * L, 0.6, 0], [-5.8 * L, 2.1 * L, 0], [-6.2 * L, 2.1 * L, 0], [-6 * L, 0.5, 0], dark, [0, 0, 1]);
    b.quad([-4.4 * L, 0.6, 0], [-6 * L, 0.5, 0], [-6.2 * L, 2.1 * L, 0], [-5.8 * L, 2.1 * L, 0], dark, [0, 0, -1]);
    propDisc(4 * L, 0.2, 0, 1.6 * L);
    b.box(-0.5 * L, 1.05, 0, 0.6 * L, 0.18, 0.5, M.pilot);
    if (type === "kite") b.box(-2.2 * L, 1.0, 0, 0.5, 0.2, 0.45, M.pilot);
    for (const s of [-1, 1]) {
      b.box(1.4 * L, -1.2 * L, s * 1.1, 0.05, 0.6 * L, 0.05, wood);
      lathe(b, [[1.0 * L, 0.01], [1.15 * L, 0.35], [1.6 * L, 0.35], [1.75 * L, 0.01]], 8, tyre, -1.8 * L, s * 1.1, 1);
    }
    emblem(b, 0.6 * L, 1.9 * L + 0.13, span * 0.62, 0.8 * L, foe);
    emblem(b, 0.6 * L, 1.9 * L + 0.13, -span * 0.62, 0.8 * L, foe);
  } else if (type === "pelican" || type === "gadfly") {
    // Single-engine monoplanes with a bubble canopy.
    const L = type === "pelican" ? 1 : 0.82;
    lathe(b, [[-7 * L, 0.2], [-4 * L, 0.6], [0, 1.05], [3.5 * L, 1.1], [5 * L, 0.95]], 10, body);
    lathe(b, [[4.6 * L, 0.98], [5.1 * L, 1.0]], 10, dark);
    for (const s of [-1, 1]) wing(b, 0.6 * L, -0.45, 0, s * 7 * L, 2.6 * L, 1.3 * L, 0.22, body, 0.06, 0.06);
    for (const s of [-1, 1]) wing(b, -6.2 * L, 0.2, 0, s * 2.6 * L, 1.3 * L, 0.7 * L, 0.1, body, 0.1);
    b.quad([-5 * L, 0.6, 0], [-6.6 * L, 2.4 * L, 0], [-7.3 * L, 2.4 * L, 0], [-7.2 * L, 0.3, 0], dark, [0, 0, 1]);
    b.quad([-5 * L, 0.6, 0], [-7.2 * L, 0.3, 0], [-7.3 * L, 2.4 * L, 0], [-6.6 * L, 2.4 * L, 0], dark, [0, 0, -1]);
    lathe(g, [[-2.8 * L, 0.05], [-1.8 * L, 0.55], [0.6 * L, 0.6], [1.6 * L, 0.05]], 10, glassM, 0.9, 0, 1.1);
    b.box(-0.6 * L, 1.0, 0, 0.4, 0.25, 0.35, M.pilot);
    propDisc(5.1 * L, 0, 0, 1.9 * L);
    if (type === "pelican") {
      b.box(0.2, -1.15, 0, 1.6, 0.18, 0.4, dark);
      for (const s of [-1, 1]) b.box(1.6, -0.9, s * 2.1, 0.3, 0.2, 0.8, M.metal);
    }
    emblem(b, 0.4 * L, -0.2, 4.6 * L, 0.85 * L, foe);
    emblem(b, 0.4 * L, -0.2, -4.6 * L, 0.85 * L, foe);
  } else if (type === "thunderhead") {
    // Four-engine heavy bomber with nose and tail glazing and a twin tail.
    lathe(b, [[-12.5, 0.4], [-9, 1.25], [-2, 1.7], [5, 1.7], [8.5, 1.35], [9.6, 0.9]], 12, body);
    lathe(g, [[8.6, 1.2], [9.6, 0.9], [10.3, 0.2]], 10, glassM);
    lathe(g, [[-11.4, 0.55], [-12.3, 0.35], [-12.9, 0.05]], 8, glassM, 0.2);
    for (const s of [-1, 1]) wing(b, 1.5, 0.2, 0, s * 15.5, 4.8, 2, 0.4, body, 0.06, 0.03);
    for (const s of [-1, 1]) wing(b, -10.5, 0.6, 0, s * 5.2, 2.4, 1.4, 0.15, body, 0.15);
    for (const s of [-1, 1]) {
      b.quad([-9.6, 0.8, s * 5], [-10.4, 4, s * 5], [-11.8, 4, s * 5], [-11.6, 0.6, s * 5], dark, [0, 0, 1]);
      b.quad([-9.6, 0.8, s * 5], [-11.6, 0.6, s * 5], [-11.8, 4, s * 5], [-10.4, 4, s * 5], dark, [0, 0, -1]);
    }
    lathe(g, [[1.2, 0.05], [2.4, 0.75], [4.4, 0.75], [5.4, 0.05]], 10, glassM, 1.55, 0, 0.8);
    lathe(g, [[-1, 0.05], [-0.4, 0.6], [0.4, 0.6], [1, 0.05]], 8, glassM, 1.7, 0, 0.7);
    for (const p of ENGINE_POS.thunderhead) {
      lathe(b, [[p[0] - 5, 0.2], [p[0] - 3, 0.75], [p[0] - 0.4, 0.8], [p[0] - 0.05, 0.7]], 10, dark, p[1], p[2]);
      propDisc(p[0], p[1], p[2], 1.8);
    }
    b.box(-2, -1.55, 0, 3, 0.1, 0.7, M.metal);
    emblem(b, 2, 0.62, 11, 1.4, false);
    emblem(b, 2, 0.62, -11, 1.4, false);
  } else {
    // Jets: the swept twin-jet bomber and the small fighter.
    const L = type === "arrowhead" ? 1 : 0.62;
    lathe(b, [[-9.5 * L, 0.5 * L], [-6 * L, 1.1 * L], [2 * L, 1.25 * L], [7 * L, 1.0 * L], [9.5 * L, 0.35 * L], [10.4 * L, 0.02]], 12, body);
    lathe(g, [[5 * L, 0.05], [6 * L, 0.7 * L], [7.8 * L, 0.6 * L], [8.6 * L, 0.05]], 10, glassM, 0.95 * L, 0, 0.9);
    for (const s of [-1, 1]) wing(b, 1 * L, -0.2, 0, s * 11 * L, 5.4 * L, 1.6 * L, 0.3 * L, body, 0.5, -0.02);
    for (const s of [-1, 1]) wing(b, -7.6 * L, 2.6 * L, 0, s * 3.6 * L, 2 * L, 0.9 * L, 0.12, body, 0.6);
    b.quad([-5 * L, 0.9 * L, 0], [-7.6 * L, 3 * L, 0], [-9.2 * L, 3 * L, 0], [-9.4 * L, 0.4 * L, 0], dark, [0, 0, 1]);
    b.quad([-5 * L, 0.9 * L, 0], [-9.4 * L, 0.4 * L, 0], [-9.2 * L, 3 * L, 0], [-7.6 * L, 3 * L, 0], dark, [0, 0, -1]);
    if (type === "arrowhead")
      for (const p of ENGINE_POS.arrowhead) {
        lathe(b, [[p[0] - 3.4, 0.55], [p[0] - 2.8, 0.72], [p[0] + 2.4, 0.72], [p[0] + 3, 0.6]], 10, dark, p[1] - 0.4, p[2]);
        lathe(b, [[p[0] - 3.45, 0.5], [p[0] - 3.3, 0.45]], 10, M.burnt, p[1] - 0.4, p[2]);
      }
    else lathe(b, [[-9.6 * L, 0.42], [-9.2 * L, 0.45]], 10, M.burnt);
    emblem(b, 0, -0.05, 6 * L, 1.1 * L, foe);
    emblem(b, 0, -0.05, -6 * L, 1.1 * L, foe);
  }
  // Nav lights.
  const tip = type === "thunderhead" ? 15.5 : type === "arrowhead" ? 11 : type === "kite" ? 7.5 : type === "hornet" ? 4.6 : type === "dart" ? 6.8 : type === "gadfly" ? 5.7 : 7;
  b.box(type === "arrowhead" || type === "dart" ? -4 : 0.5, 0, -tip, 0.15, 0.1, 0.1, M.red);
  b.box(type === "arrowhead" || type === "dart" ? -4 : 0.5, 0, tip, 0.15, 0.1, 0.1, M.green);
  return { opaque: b.data(), glass: g.data() };
}
/** A bomb, torpedo, skip-bomb (a drum) or rocket along +x. */
export function shotMesh(kind: "bomb" | "practice" | "torpedo" | "skip" | "rocket"): Float32Array {
  const b = new MeshBuilder();
  const olive = mat([0.3, 0.33, 0.22], 0.6, 0.3);
  if (kind === "skip") {
    upright(b, 0, 0, [[-0.7, 0.9], [0.7, 0.9]], 12, olive);
    return b.data();
  }
  const L = kind === "torpedo" ? 2.6 : kind === "rocket" ? 1.1 : 1;
  const r = kind === "torpedo" ? 0.28 : kind === "rocket" ? 0.1 : kind === "practice" ? 0.16 : 0.25;
  lathe(b, [[-L, 0.03], [-L * 0.7, r], [L * 0.6, r], [L, 0.03]], 8, kind === "practice" ? mat([0.9, 0.5, 0.15], 0.6, 0) : kind === "rocket" ? M.white : olive);
  for (const s of [-1, 1]) {
    b.box(-L * 0.9, 0, s * r * 1.5, L * 0.12, 0.02, r * 0.8, M.grey);
    b.box(-L * 0.9, s * r * 1.5, 0, L * 0.12, r * 0.8, 0.02, M.grey);
  }
  return b.data();
}
/** Simple hulls for the ships that aren't the carrier: bow at +x, waterline y = 0. */
function hull(b: MeshBuilder, L: number, W: number, H: number, m: Mat, deck: Mat) {
  const rows: V3[][] = [];
  const xs = [-L / 2, -L * 0.42, 0, L * 0.3, L / 2];
  const ws = [0.75, 0.95, 1, 0.8, 0.02];
  for (let i = 0; i < xs.length; i++)
    rows.push([
      [xs[i], -H * 0.6, 0],
      [xs[i], -H * 0.2, (W / 2) * ws[i] * 0.85],
      [xs[i], H, (W / 2) * ws[i]],
      [xs[i], H, (-W / 2) * ws[i]],
      [xs[i], -H * 0.2, (-W / 2) * ws[i] * 0.85],
    ]);
  b.grid(rows, m, true);
  b.fan(rows[0], [-L / 2 - 0.5, H * 0.2, 0], m, [0, 0, 0]);
  b.box(0, H + 0.05, 0, L * 0.42, 0.05, W * 0.42, deck);
}
/** Target meshes in their own frame (ground targets sit on y = 0, ships at the waterline). */
export function targetMesh(kind: TargetKind): Float32Array {
  const b = new MeshBuilder();
  const roof = mat([0.42, 0.3, 0.26], 0.8, 0.1);
  const wall = mat([0.62, 0.58, 0.5], 0.85, 0);
  const olive = mat([0.32, 0.36, 0.24], 0.7, 0.2);
  const grey = mat([0.4, 0.42, 0.45], 0.55, 0.4);
  const pactGrey = mat([0.36, 0.36, 0.4], 0.55, 0.45);
  switch (kind) {
    case "practice": {
      // Rings of white and red chalk on the grass.
      const ring = (r0: number, r1: number, m: Mat) => {
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2,
            a2 = ((i + 1) / 24) * Math.PI * 2;
          b.quad([Math.cos(a) * r0, 0.3, Math.sin(a) * r0], [Math.cos(a) * r1, 0.3, Math.sin(a) * r1], [Math.cos(a2) * r1, 0.3, Math.sin(a2) * r1], [Math.cos(a2) * r0, 0.3, Math.sin(a2) * r0], m, [0, 1, 0]);
        }
      };
      const white = mat([0.95, 0.95, 0.92], 0.9, 0),
        red = mat([0.85, 0.15, 0.12], 0.9, 0);
      ring(26, 30, white);
      ring(17, 21, red);
      ring(9, 12, white);
      ring(0.01, 4, red);
      break;
    }
    case "depot":
      for (const [x, z, w, d, h] of [
        [-10, -6, 9, 6, 5],
        [8, 4, 7, 9, 6],
        [-2, 12, 6, 4, 3],
      ] as const) {
        b.box(x, h / 2, z, w / 2, h / 2, d / 2, wall);
        b.box(x, h + 0.6, z, w / 2 + 0.4, 0.6, d / 2 + 0.4, roof);
      }
      for (let i = 0; i < 8; i++) b.box(-12 + (i % 4) * 3.2, 0.9 + Math.floor(i / 4) * 1.8, 6 + (i % 2), 1.4, 0.9, 1.4, wood);
      for (let i = 0; i < 5; i++) upright(b, 12 + i * 2.2, -10, [[0, 0.9], [2.2, 0.9]], 8, olive);
      break;
    case "railcar":
      b.box(0, 2.4, 0, 7, 1.8, 1.5, mat([0.45, 0.25, 0.18], 0.8, 0.1));
      b.box(0, 4.3, 0, 7.2, 0.15, 1.6, roof);
      for (const x of [-5, -3.6, 3.6, 5]) for (const s of [-1, 1]) lathe(b, [[-0.1, 0.5], [0.1, 0.5]], 8, tyre, 0.5, s * 1.2);
      break;
    case "balloon":
      // A tethered observation balloon: a fat gasbag with fins and a basket.
      lathe(b, [[-12, 0.4], [-9, 4.5], [-2, 6.5], [5, 6], [10, 3.5], [12, 0.4]], 14, mat([0.7, 0.68, 0.6], 0.8, 0));
      for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const c = Math.cos(a),
          s = Math.sin(a);
        b.quad([-7, c * 3.5, s * 3.5], [-12.5, c * 3.5, s * 3.5], [-12.5, c * 7, s * 7], [-9.5, c * 7, s * 7], canvas, [0, -s, c]);
        b.quad([-7, c * 3.5, s * 3.5], [-9.5, c * 7, s * 7], [-12.5, c * 7, s * 7], [-12.5, c * 3.5, s * 3.5], canvas, [0, s, -c]);
      }
      b.box(0, -10, 0, 0.9, 0.6, 0.9, wood);
      b.box(0, -7.6, 0, 0.03, 2, 0.03, M.grey);
      break;
    case "carrier":
      return shipMesh("carrier", 17);
    case "cruiser":
      return shipMesh("escort", 9);
    case "cargo":
    case "convoy": {
      const own = kind === "convoy";
      hull(b, 76, 14, 7, own ? mat([0.3, 0.36, 0.44], 0.6, 0.3) : mat([0.34, 0.28, 0.26], 0.6, 0.3), mat([0.3, 0.26, 0.22], 0.85, 0));
      b.box(-26, 12, 0, 5, 5, 5.5, mat([0.92, 0.9, 0.84], 0.7, 0));
      upright(b, -26, 0, [[17, 1.4], [23, 1.2]], 8, own ? M.accent : mat([0.2, 0.2, 0.22], 0.6, 0.2));
      for (const x of [-6, 8, 22]) b.box(x, 9, 0, 5, 2, 5, own ? mat([0.75, 0.45, 0.2], 0.8, 0) : olive);
      if (own) emblem(b, 0, 7.4, 0, 4, false);
      break;
    }
    case "sub":
      lathe(b, [[-26, 0.4], [-20, 2.6], [14, 3], [24, 1.2], [26, 0.2]], 12, mat([0.18, 0.19, 0.21], 0.5, 0.4), 0.5, 0, 0.8);
      b.box(2, 4.2, 0, 4, 2.4, 1.1, mat([0.18, 0.19, 0.21], 0.5, 0.4));
      b.box(2, 7.2, 0, 0.12, 1, 0.12, M.grey);
      break;
    case "runway":
      b.box(0, 0.2, 0, 220, 0.2, 18, mat([0.2, 0.2, 0.21], 0.95, 0));
      for (let i = -9; i <= 9; i++) b.box(i * 22, 0.42, 0, 6, 0.02, 0.6, mat([0.9, 0.9, 0.86], 0.9, 0));
      break;
    case "parked": {
      const p = heavyMesh("gadfly").opaque;
      for (let i = 0; i < p.length; i += 13) p[i + 1] += 1.6;
      return p;
    }
    case "hangar": {
      const rows: V3[][] = [];
      for (const x of [-18, 18]) rows.push(Array.from({ length: 9 }, (_, i): V3 => [x, Math.sin((i / 8) * Math.PI) * 12, Math.cos((i / 8) * Math.PI) * 14]));
      b.grid(rows, mat([0.46, 0.48, 0.44], 0.6, 0.5), false);
      b.fan(rows[1], [18, 0, 0], wall, [0, 3, 0]);
      b.fan(rows[0], [-18, 0, 0], mat([0.2, 0.2, 0.2], 0.9, 0), [0, 3, 0]);
      break;
    }
    case "factory":
      b.box(0, 8, 0, 26, 8, 16, mat([0.48, 0.34, 0.28], 0.85, 0));
      for (let i = -2; i <= 2; i++) b.quad([i * 10 - 5, 16, -16], [i * 10 - 5, 16, 16], [i * 10 + 3, 20, 16], [i * 10 + 3, 20, -16], roof, [-0.4, 1, 0]);
      for (const x of [-18, -8]) upright(b, x, 10, [[0, 2.2], [32, 1.6]], 10, mat([0.45, 0.3, 0.26], 0.85, 0));
      break;
    case "tank":
      b.box(0, 1.2, 0, 3.2, 0.9, 1.6, olive);
      b.box(-0.2, 2.5, 0, 1.4, 0.5, 1.1, olive);
      b.box(2.4, 2.5, 0, 1.8, 0.15, 0.15, olive);
      for (const s of [-1, 1]) b.box(0, 0.6, s * 1.7, 3.4, 0.6, 0.35, tyre);
      break;
    case "radar":
      for (const [x, z] of [
        [-3, -3],
        [3, -3],
        [-3, 3],
        [3, 3],
      ])
        b.box(x * 0.6, 12, z * 0.6, 0.25, 12, 0.25, grey);
      for (let y = 4; y < 24; y += 5) b.box(0, y, 0, 2.2, 0.12, 2.2, grey);
      b.box(0, 26, 0, 0.6, 2.5, 0.6, grey);
      {
        const rows: V3[][] = [];
        for (const y of [-4, 4]) rows.push(Array.from({ length: 7 }, (_, i): V3 => [Math.cos(((i - 3) / 3) * 1.1) * 5 - 5, 30 + y, Math.sin(((i - 3) / 3) * 1.1) * 7]));
        b.grid(rows, mat([0.8, 0.82, 0.84], 0.4, 0.6), false);
      }
      break;
    case "battery":
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        b.box(Math.cos(a) * 7, 1, Math.sin(a) * 7, 1.6, 1, 2.4, mat([0.55, 0.5, 0.38], 0.95, 0), a);
      }
      b.box(0, 1.5, 0, 1.6, 1, 1.6, pactGrey);
      b.quad([0, 2.3, -0.2], [5.5, 6.5, -0.2], [5.5, 6.7, 0.2], [0, 2.5, 0.2], pactGrey);
      b.quad([0, 2.3, 0.2], [5.5, 6.5, 0.2], [5.5, 6.7, -0.2], [0, 2.5, -0.2], pactGrey);
      break;
    case "searchlight":
      upright(b, 0, 0, [[0, 1.6], [1.4, 1.6]], 8, pactGrey);
      lathe(b, [[-1, 1.1], [1, 1.2]], 10, pactGrey, 3, 0);
      b.box(1.05, 3, 0, 0.05, 1, 1, amber);
      break;
    case "core":
      upright(b, 0, 0, [[0, 30], [24, 28], [44, 20], [56, 9], [60, 0.5]], 16, mat([0.3, 0.3, 0.36], 0.4, 0.7));
      upright(b, 0, 0, [[44, 20.2], [47, 20.4]], 16, mat([1, 0.45, 0.2], 0.3, 0, SLOT.light, 1.5));
      break;
    case "tower":
      upright(b, 0, 0, [[0, 4], [30, 2.4], [36, 2.4]], 10, pactGrey);
      lathe(b, [[-2.5, 0.2], [0, 2.8], [2.5, 0.2]], 10, mat([0.4, 0.75, 1], 0.2, 0.2, SLOT.light, 1.8), 38, 0);
      break;
    case "dam":
    case "bridge":
      break;
  }
  return b.data();
}
/** Places to leave alone (they're never targets): cottages and a church, a lighthouse, a farm, a hospital ship. */
export function avoidMesh(kind: AvoidKind): Float32Array {
  const b = new MeshBuilder();
  const white = mat([0.92, 0.9, 0.86], 0.8, 0);
  const red = mat([0.7, 0.2, 0.16], 0.8, 0);
  const house = (x: number, z: number, w: number, d: number, h: number, yaw: number, m: Mat) => {
    b.box(x, h / 2, z, w, h / 2, d, m, yaw);
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const P = (lx: number, y: number, lz: number): V3 => [x + lx * c - lz * s, y, z + lx * s + lz * c];
    b.quad(P(-w - 0.4, h, -d - 0.4), P(-w - 0.4, h, d + 0.4), P(0, h + w * 0.8, d + 0.4), P(0, h + w * 0.8, -d - 0.4), red);
    b.quad(P(w + 0.4, h, d + 0.4), P(w + 0.4, h, -d - 0.4), P(0, h + w * 0.8, -d - 0.4), P(0, h + w * 0.8, d + 0.4), red);
  };
  if (kind === "village") {
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4,
        r = 14 + (i % 3) * 16;
      house(Math.cos(a) * r, Math.sin(a) * r, 4, 3, 4, a, i % 2 ? white : mat([0.78, 0.7, 0.56], 0.85, 0));
    }
    b.box(0, 6, 0, 3, 6, 6, white);
    upright(b, 0, -7, [[0, 2.2], [16, 2.2], [16.1, 2.4], [21, 0.1]], 4, mat([0.5, 0.5, 0.55], 0.7, 0));
  } else if (kind === "lighthouse") {
    upright(b, 0, 0, [[0, 5], [8, 4.4], [16, 3.8], [24, 3.2], [26, 3.4]], 12, white);
    for (const y of [5, 13, 21]) upright(b, 0, 0, [[y, 4.6 - y * 0.065], [y + 3, 4.4 - y * 0.065]], 12, red);
    upright(b, 0, 0, [[26, 2.4], [30, 2.4], [32, 0.2]], 10, amber);
    house(9, 0, 4, 3, 3.5, 0, white);
  } else if (kind === "farm") {
    house(0, 0, 9, 6, 7, 0.3, red);
    house(18, 10, 4, 3, 4, 0.3, white);
    upright(b, -12, 8, [[0, 3], [14, 3], [16, 1]], 10, mat([0.7, 0.7, 0.72], 0.5, 0.5));
    for (let i = 0; i < 10; i++) b.box(-30 + i * 6, 0.6, -22, 0.15, 0.6, 0.15, wood);
  } else {
    // Hospital ship: white with a broad green band (an original marking).
    hull(b, 90, 15, 8, white, mat([0.85, 0.85, 0.8], 0.85, 0));
    b.box(0, 8.6, 7.6, 30, 1.2, 0.05, mat([0.15, 0.7, 0.35], 0.6, 0));
    b.box(0, 8.6, -7.6, 30, 1.2, 0.05, mat([0.15, 0.7, 0.35], 0.6, 0));
    b.box(-10, 13, 0, 14, 5, 5.5, white);
    upright(b, -12, 0, [[18, 1.6], [25, 1.4]], 8, mat([0.15, 0.7, 0.35], 0.6, 0));
  }
  return b.data();
}
/** A parachute canopy (dome) and the crew member under it, centre at the harness. */
export function chuteMesh(): Float32Array {
  const b = new MeshBuilder();
  const silk = mat([0.95, 0.94, 0.9], 0.9, 0);
  const stripe = mat([0.92, 0.96, 0.22], 0.9, 0, SLOT.accent);
  const rows: V3[][] = [];
  for (let k = 0; k <= 4; k++) {
    const t = (k / 4) * (Math.PI / 2);
    rows.push(Array.from({ length: 12 }, (_, i): V3 => [Math.cos((i / 12) * Math.PI * 2) * Math.cos(t) * 4, 7 + Math.sin(t) * 2.6, Math.sin((i / 12) * Math.PI * 2) * Math.cos(t) * 4]));
  }
  b.grid(rows.slice().reverse(), (r) => (r % 2 ? stripe : silk), true);
  b.box(0, 0, 0, 0.3, 0.6, 0.25, M.pilot);
  b.box(0, 0.85, 0, 0.22, 0.22, 0.22, mat([0.85, 0.66, 0.52], 0.8, 0));
  for (const [x, z] of [
    [3.6, 0],
    [-3.6, 0],
    [0, 3.6],
    [0, -3.6],
  ]) {
    b.quad([0, 0.6, 0], [x, 7, z], [x * 1.01 + 0.04, 7, z * 1.01 + 0.04], [0.04, 0.6, 0.04], M.grey);
  }
  return b.data();
}

/**
 * SUNBOUND: the places people fight over. The Thalari stones, Dray's Toll and Sael Gate, built
 * from the same tables the server collides against (sunboundworld.ts), so nothing solid is drawn
 * where it isn't and nothing invisible stands in the way.
 */
import { clamp, lerp, qmul, type V3 } from "../shared/sunbound.ts";
import { SAEL_WALLS, SLABS, TERRACE, TOLL, TOLL_COVER, TOLL_WALLS } from "../shared/sunboundworld.ts";
import { SKIN, build, rand, tint, turnX, turnY, turnZ, type Builder } from "./sunboundmesh.ts";

const LIME = tint(SKIN.sandstone, 0.86);
/** A flat shape given thickness: `pts` run round it in the x-y plane. */
function plate(b: Builder, pts: [number, number][], z0: number, z1: number, grow = 1) {
  const ring = (z: number, k: number) => pts.map(([x, y]) => [x * k, y, z] as V3);
  b.loft([ring(z0, grow), ring(z1, 1)], { flat: true });
}
/** Keep the part of a shape on one side of a line through (0, cy). */
function halfOf(pts: [number, number][], a: number, cy: number, side: 1 | -1): [number, number][] {
  const n: [number, number] = [-Math.sin(a) * side, Math.cos(a) * side],
    d = (p: [number, number]) => p[0] * n[0] + (p[1] - cy) * n[1];
  const out: [number, number][] = [];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length],
      dp = d(p),
      dq = d(q);
    if (dp >= 0) out.push(p);
    if (dp > 0 !== dq > 0) {
      const k = dp / (dp - dq);
      out.push([lerp(p[0], q[0], k), lerp(p[1], q[1], k)]);
    }
  });
  return out;
}
/** An oath stone in two halves (bones 0 and 1), parted along the line carved in it. */
export const slab = (i: number) =>
  build((b) => {
    const a = SLABS[i].line,
      cy = 1.35,
      shape: [number, number][] = [[-0.86, -0.8], [0.86, -0.8], [0.8, 1.9], [0.62, 2.5], [0.1, 2.72], [-0.5, 2.6], [-0.78, 2.1]];
    for (const side of [-1, 1] as const) {
      b.use(SKIN.darkStone, side > 0 ? 1 : 0);
      plate(b, halfOf(shape, a, cy, side), -0.3, 0.3);
      // Old writing, worn thin, either side of the cut.
      b.use({ ...SKIN.oldGold, glow: 0.12 });
      for (let k = 0; k < 4; k++) {
        const o = side * (0.32 + k * 0.16),
          l = 0.62 - k * 0.11;
        b.at([-Math.sin(a) * o, cy + Math.cos(a) * o, 0.305], turnZ(a), () => b.box([((k * 37) % 5) * 0.03 - 0.06, 0, 0], l, 0.035, 0.02, 0.005));
      }
    }
    b.use({ ...SKIN.sea, glow: 2.6 }, 0);
    b.at([0, cy, 0.302], turnZ(a), () => b.box([0, 0, 0], 1.35, 0.045, 0.02, 0.008));
  });
/** The stones that stand round the Thalari ring, leaning in as if to listen. */
export const thalStones = () =>
  build((b) => {
    const r = rand(44);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + 0.28;
      if (Math.cos(a) > 0.93) continue;
      const R = 20.5 + r() * 2.5,
        tall = 6.5 + r() * 6,
        w = 1.25 + r() * 0.6;
      b.at([Math.sin(a) * R, -2.2, Math.cos(a) * R], qmul(turnY(a), turnX(-0.06 - r() * 0.07)), () => {
        b.use(r() < 0.5 ? SKIN.darkStone : SKIN.black).loft([[-3, 1.15], [1, 1.1], [tall * 0.7, 0.86], [tall, 0.42]].map(([y, k], j) => [[w * k, y + (j === 3 ? 0.9 : 0), 0.6 * k], [-w * k, y, 0.6 * k], [-w * k, y, -0.6 * k], [w * k, y + (j === 3 ? 0.9 : 0), -0.6 * k]] as V3[]), { flat: true });
        // A pale thread of light, broken like the blade's own.
        b.use({ ...SKIN.sea, glow: 1.5 });
        for (let k = 0; k < 5; k++) b.box([(k % 2 ? 0.12 : -0.1) * w, 2.6 + k * tall * 0.105, -0.6 * lerp(1.1, 0.8, k / 5) - 0.01], 0.05, tall * (0.05 + 0.03 * (k % 3)), 0.03, 0.008);
      });
    }
  });
/** A Throne wall: battered foot, cap, and buttresses on the long ones. */
function wall(b: Builder, x: number, z: number, w: number, d: number, h: number, seed: number) {
  b.use(LIME).box([x, h / 2 - 1.6, z], w, h + 3.2, d, 0.1);
  b.use(SKIN.darkStone).box([x, h - 0.12, z], w + 0.35, 0.42, d + 0.35, 0.08);
  const long = Math.max(w, d);
  if (long < 15) return;
  const n = Math.floor(long / 6);
  for (let i = 0; i <= n; i++) {
    const k = lerp(-0.5, 0.5, i / n) * (long - 1.2);
    b.use(LIME).box([x + (w > d ? k : 0), h / 2 - 1.2, z + (w > d ? 0 : k)], w > d ? 1.1 : w + 0.9, h + 1.4, w > d ? d + 0.9 : 1.1, 0.12);
    if ((i + seed) % 2 === 0) b.use(SKIN.crimson).at([x + (w > d ? k + 2.7 : 0), h - 0.4, z + (w > d ? 0 : k + 2.7)], w > d ? null : turnY(Math.PI / 2), () => {
      for (const s of [-1, 1]) b.banner([[-0.55, 0, s * (Math.min(w, d) / 2 + 0.08)], [0, 0, s * (Math.min(w, d) / 2 + 0.1)], [0.55, 0, s * (Math.min(w, d) / 2 + 0.08)]], [[-0.55, -2.7, s * (Math.min(w, d) / 2 + 0.1)], [0, -3.1, s * (Math.min(w, d) / 2 + 0.12)], [0.55, -2.7, s * (Math.min(w, d) / 2 + 0.1)]], 7, 0.5);
    });
  }
}
/** Dray's Toll, origin at its centre on the ground. */
export const toll = () =>
  build((b) => {
    const r = rand(19);
    // Swept paving, sand drifted over most of it.
    for (let x = -28; x <= 28; x += 4) for (let z = -24; z <= 24; z += 4) if (r() > 0.42) b.use(r() < 0.4 ? SKIN.darkStone : LIME).box([x + r() - 0.5, -0.06, z + r() - 0.5], 3.5, 0.16, 3.5, 0.03, turnY((r() - 0.5) * 0.08));
    TOLL_WALLS.slice(0, 6).forEach(([x, z, w, d, h], i) => wall(b, x, z, w, d, h, i));
    // Rubble where the east wall came down.
    for (let i = 0; i < 26; i++) b.use(i % 3 ? LIME : SKIN.darkStone).box([32 + (r() - 0.35) * 6, r() * 0.7 - 0.35, 5.4 + (i % 2 ? -1 : 1) * (2.4 + r() * 1.6)], 0.5 + r() * 1.3, 0.4 + r() * 1, 0.5 + r() * 1.2, 0.08, qmul(turnY(r() * 6), turnZ(r())));
    // The gatehouse: two piers, a lintel and the closed sun of the Throne.
    b.use(LIME).box([-4.4, 3, 28], 1.4, 9, 2.6, 0.15).box([4.4, 3, 28], 1.4, 9, 2.6, 0.15).box([0, 7.4, 28], 12, 1.8, 3, 0.2);
    b.use(SKIN.oldGold);
    b.at([0, 9.6, 28], turnX(Math.PI / 2), () => b.lathe([[-0.2, 1.35], [0.2, 1.35]], 24, true));
    for (let i = 0; i < 12; i++) b.at([0, 9.6, 28], turnZ((i / 12) * Math.PI * 2), () => b.box([0, 1.85, 0], 0.2, 0.7, 0.24, 0.05));
    // Barracks: low, slit-windowed, one door that opens on the yard.
    const [bx, bz, bw, bd, bh] = TOLL_WALLS[6];
    b.use(LIME).box([bx, bh / 2 - 1.2, bz], bw, bh + 2.4, bd, 0.2);
    b.use(SKIN.darkStone).box([bx, bh + 0.15, bz], bw + 0.8, 0.5, bd + 0.8, 0.1);
    for (let i = 0; i < 5; i++) b.use(i === 2 ? SKIN.wrap : { ...SKIN.lamp, glow: 0.7 }).box([bx + bw / 2 + 0.02, i === 2 ? 1.2 : 2.5, bz - 8 + i * 4], 0.12, i === 2 ? 2.4 : 0.9, i === 2 ? 1.5 : 0.28, 0.02);
    // The tower and its signal lamp.
    const [ox, oz, ow, , oh] = TOLL_WALLS[7];
    b.use(LIME).loft([[-3, ow / 2 + 0.3], [oh * 0.55, ow / 2 - 0.1], [oh, ow / 2 - 0.5], [oh + 0.02, ow / 2 + 0.3], [oh + 1.4, ow / 2 + 0.3]].map(([y, q]) => [[ox + q, y, oz + q], [ox - q, y, oz + q], [ox - q, y, oz - q], [ox + q, y, oz - q]] as V3[]), { flat: true });
    b.use(SKIN.iron).box([ox, oh + 3.2, oz], 0.3, 3.8, 0.3, 0.05);
    b.use({ ...SKIN.ember, glow: 3 }).ball([ox, oh + 5.3, oz], 0.42, 10);
    for (const y of [5, 8, 11]) b.use({ ...SKIN.lamp, glow: 0.8 }).box([ox + ow / 2 - 0.28, y, oz], 0.3, 1.1, 0.3, 0.03);
    // Cells: dividers, a roof of old hull and one row of bars above the doors.
    for (const [x, z, w, d, h] of TOLL_WALLS.slice(8)) b.use(SKIN.darkStone).box([x, h / 2 - 0.5, z], w, h + 1, d, 0.06);
    b.use(SKIN.darkHull).box([26.2, 3.62, -11.5], 12.2, 0.34, 22.4, 0.05, turnZ(-0.02));
    // The terrace, its ramp, and the awning Dray counts money under.
    const X = TERRACE.x - TOLL.x,
      Z = TERRACE.z - TOLL.z,
      T = TOLL.terrace;
    b.use(LIME).box([X, T / 2 - 1.55, Z], TERRACE.w, T + 3, TERRACE.d, 0.1);
    b.use(SKIN.darkStone).box([X, T - 0.17, Z], TERRACE.w + 0.3, 0.32, TERRACE.d + 0.3, 0.06);
    b.use(LIME).loft([-3, 3].map((x) => [[X + x, -0.4, Z + TERRACE.d / 2 + 5.1], [X + x, T, Z + TERRACE.d / 2 - 0.05], [X + x, -1, Z + TERRACE.d / 2 - 0.05]] as V3[]), { flat: true });
    b.use(SKIN.wood);
    for (const [x, z] of [[1.5, -5], [10.5, -5], [1.5, 1.4], [10.5, 1.4]]) b.at([X + x, T, Z + z], null, () => b.lathe([[-0.1, 0.1], [3.5, 0.08]], 8));
    b.use(SKIN.crimson);
    b.cloth = (p) => 0.3 * (1 - ((p[0] - X - 6) / 4.6) ** 2);
    b.loft(Array.from({ length: 7 }, (_, j) => Array.from({ length: 9 }, (_, i) => { const u = i / 4 - 1, w = j / 3 - 1; return [X + 6 + u * 4.9, T + 3.5 - 0.5 * (1 - u * u) * (1 - w * w), Z - 1.8 + w * 3.6] as V3; })), { open: true });
    b.cloth = null;
    b.use(SKIN.wood).box([X + 7, T + 0.86, Z - 3.1], 2.6, 0.1, 1.1, 0.03);
    for (const s of [-1, 1]) b.box([X + 7 + s * 1.1, T + 0.42, Z - 3.1], 0.1, 0.84, 0.9, 0.02);
    b.use(SKIN.linen).box([X + 6.8, T + 0.94, Z - 2.95], 0.42, 0.05, 0.56, 0.01, turnY(0.2)).box([X + 7.7, T + 0.95, Z - 3.2], 0.3, 0.07, 0.4, 0.01, turnY(-0.3));
    b.use(SKIN.crimson).box([X + 6.95, T + 0.975, Z - 2.8], 0.07, 0.02, 0.07, 0.005);
    // Jars in rows, each with a number: the toll, waiting.
    b.use({ ...SKIN.umber, c: [0.55, 0.3, 0.18] });
    for (let i = 0; i < 24; i++) b.at([-14.6 + (i % 8) * 0.62, 0, 13.6 + Math.floor(i / 8) * 0.66], null, () => b.lathe([[0, 0.16], [0.22, 0.27], [0.48, 0.23], [0.62, 0.1], [0.68, 0.14]], 9));
    // Crates and carts.
    TOLL_COVER.forEach(([x, z, w, d, h], i) => {
      const n = Math.max(1, Math.round(Math.max(w, d) / 1.25)),
        along = w > d;
      for (let k = 0; k < n; k++)
        for (let l = 0; l < 2; l++) {
          const o = (k - (n - 1) / 2) * (Math.max(w, d) / n);
          b.use((k + l + i) % 2 ? SKIN.wood : SKIN.linen).box([x + (along ? o : 0), h * (0.25 + l * 0.5), z + (along ? 0 : o)], (along ? w / n : w) - 0.08, h / 2 - 0.03, (along ? d : d / n) - 0.08, 0.06, turnY((r() - 0.5) * 0.06));
        }
      b.use(SKIN.iron).box([x, h * 0.5, z], w + 0.02, 0.05, d + 0.02, 0.01);
    });
  });
/** A yard lamp: post (bone 0) and the lantern on its arm (bone 1), which comes down when cut. */
export const lantern = () =>
  build((b) => {
    b.use(SKIN.iron, 0).lathe([[-0.4, 0.22], [0.12, 0.2], [0.2, 0.08], [3.1, 0.055]], 8).box([0.28, 3.05, 0], 0.72, 0.06, 0.06, 0.012);
    b.use(SKIN.iron, 1).lathe([[-0.62, 0.1], [-0.58, 0.19], [-0.52, 0.19]], 8, true).lathe([[-0.1, 0.19], [-0.04, 0.17], [0.05, 0.03]], 8, true);
    for (let i = 0; i < 4; i++) b.box([Math.cos(i * 1.571 + 0.78) * 0.16, -0.31, Math.sin(i * 1.571 + 0.78) * 0.16], 0.02, 0.44, 0.02, 0.004);
    b.use({ ...SKIN.lamp, glow: 4 }, 1).lathe([[-0.52, 0.11], [-0.3, 0.13], [-0.1, 0.09]], 10);
  });
/** One cell door: bars on bone 0, the chains across them on bone 1. Faces west (-x). */
export const cell = () =>
  build((b) => {
    b.use(SKIN.iron, 0);
    for (const y of [0.15, 1.6, 3.2]) b.box([0, y, 0], 0.12, 0.12, 6.1, 0.02);
    for (let i = 0; i < 17; i++) b.box([0, 1.65, -2.95 + i * 0.369], 0.07, 3.2, 0.07, 0.012);
    b.use({ ...SKIN.steel, rough: 0.5 }, 1);
    for (const s of [-1, 1]) for (let i = 0; i < 26; i++) { const k = i / 25 - 0.5; b.at([-0.14, 1.65 + k * 2.6 * s, k * 5.4], qmul(turnX(Math.atan2(-2.6 * s, 5.4)), turnZ(i % 2 ? Math.PI / 2 : 0)), () => b.box([0, 0, 0], 0.075, 0.03, 0.2, 0.01)); }
    b.use({ ...SKIN.ember, glow: 1.4 }, 1).box([-0.2, 1.65, 0], 0.1, 0.36, 0.36, 0.05, turnX(0.785));
  });
/** The button beside a door: a brass plate with a lit knob the size of a palm. Bone 1 is the knob. Faces +z. */
export const doorbutton = () =>
  build((b) => {
    b.use(SKIN.iron, 0).box([0, 0, 0.02], 0.5, 0.62, 0.08, 0.05);
    b.use(SKIN.oldGold, 0).at([0, 0.04, 0.05], turnX(Math.PI / 2), () => b.lathe([[0, 0.21], [0.07, 0.2], [0.08, 0.15], [0.02, 0.145]], 22, true));
    for (const s of [-1, 1]) for (const q of [-1, 1]) b.box([s * 0.19, q * 0.25, 0.07], 0.05, 0.05, 0.03, 0.01);
    b.use({ ...SKIN.ember, c: [1, 0.62, 0.2], glow: 3.2 }, 1).at([0, 0.04, 0.06], turnX(Math.PI / 2), () => b.lathe([[0, 0.14], [0.08, 0.135], [0.12, 0.1], [0.13, 0.01]], 20, true));
  });
/** A door of two leaves in its frame, for walls that have none of their own: one metre wide and high, stretched to fit. Bones 0 frame, 1 and 2 the leaves, hinged at x -0.5 and 0.5. Faces +z, stands on y 0. */
export const doorleaf = (size: string) => {
  const [w, h] = size.split("x").map(Number);
  return build((b) => {
    b.use(SKIN.oldGold, 0).box([0, h + 0.12, 0], w + 0.6, 0.3, 0.34, 0.05);
    for (const s of [-1, 1]) b.box([s * (w / 2 + 0.14), h / 2, 0], 0.3, h, 0.34, 0.05);
    b.use({ ...SKIN.black }, 0).box([0, h / 2, -0.08], w, h, 0.04, 0.01);
    for (const s of [-1, 1]) {
      const x = (s * w) / 4;
      b.use(SKIN.umber, s < 0 ? 1 : 2).box([x, h / 2, 0.02], w / 2 - 0.03, h - 0.04, 0.12, 0.03);
      b.use(SKIN.iron, s < 0 ? 1 : 2);
      for (const u of [0.16, 0.5, 0.84]) b.box([x, h * u, 0.09], w / 2 - 0.1, 0.12, 0.05, 0.02);
      b.use(SKIN.oldGold, s < 0 ? 1 : 2).at([s * 0.16, 1.15, 0.11], turnX(Math.PI / 2), () => b.lathe([[-0.02, 0.08], [0.04, 0.07]], 12));
    }
  });
};
/** The same knob once it has been pressed. */
export const doorlamp = () => build((b) => b.use({ ...SKIN.sea, c: [0.25, 1, 0.5], glow: 3.2 }).at([0, 0.04, 0.03], turnX(Math.PI / 2), () => b.lathe([[0, 0.14], [0.08, 0.135], [0.12, 0.1], [0.13, 0.01]], 20, true)));
/** A length of the Throne's line across the desert, 24 m, faced both ways. */
export const line = () =>
  build((b) => {
    b.use(LIME).loft([[-9, 4.2], [0, 3.6], [15, 2.3]].map(([y, q]) => [[12.1, y, q], [-12.1, y, q], [-12.1, y, -q], [12.1, y, -q]] as V3[]), { flat: true });
    b.use(SKIN.darkStone).box([0, 15.2, 0], 24.4, 0.9, 5.6, 0.2);
    for (let i = 0; i < 6; i++) b.use(LIME).box([-10 + i * 4, 16.3, 0], 1.9, 1.5, 5, 0.15);
    b.use(LIME);
    for (const s of [-1, 1]) for (const x of [-9, 0, 9]) b.loft([[-9, 5.6], [10, 3.7], [12, 2.9]].map(([y, q]) => [[x + 1, y, s * q], [x - 1, y, s * q], [x - 1, y, s * 2], [x + 1, y, s * 2]] as V3[]), { flat: true });
    b.use(SKIN.crimson);
    for (const s of [-1, 1]) b.banner([[-6.5, 14.4, s * 2.6], [-4.5, 14.4, s * 2.7], [-2.5, 14.4, s * 2.6]], [[-6.5, 4.2, s * 3.7], [-4.5, 3.4, s * 3.9], [-2.5, 4.2, s * 3.7]], 10, 0.6);
    b.use({ ...SKIN.ember, glow: 2.4 });
    for (const s of [-1, 1]) b.box([4.5, 12.4, s * 2.75], 0.7, 0.7, 0.3, 0.05);
  });
/** Its thin place: scaffolds and new brick, marked with red lamps for the masons. */
export const lineWeak = () =>
  build((b) => {
    const r = rand(5);
    b.use(SKIN.wood);
    for (let i = 0; i < 9; i++) for (const z of [-1.6, 1.6]) b.box([-16 + i * 4, 4, z], 0.32, 17, 0.32, 0.04);
    for (const y of [2.6, 6.4, 10.2]) for (const z of [-1.6, 1.6]) b.box([0, y, z], 33, 0.26, 0.5, 0.04);
    b.use(tint(SKIN.sandstone, 1.06));
    for (let i = 0; i < 56; i++) { const x = -16 + (i % 14) * 2.45, y = Math.floor(i / 14) * 2.1; if (r() > 0.16) b.box([x, y, 0], 2.35, 2, 1.5, 0.08); }
    b.use({ ...SKIN.ember, c: [1, 0.2, 0.08], glow: 5 });
    for (const x of [-16.5, 16.5]) for (const y of [4, 9, 13.4]) for (const z of [-2.1, 2.1]) b.ball([x, y, z], 0.5, 8);
  });
/** Harpoon pylon: what the Throne has instead of an answer to the Sahrakai. */
export const pylon = () =>
  build((b) => {
    b.use(SKIN.darkStone).lathe([[-10, 9], [1, 8.2], [3, 6.6]], 10, true);
    b.use(SKIN.iron);
    for (let i = 0; i < 4; i++) { const a = 0.785 + i * 1.571; b.tube([[Math.cos(a) * 6, 2, Math.sin(a) * 6], [Math.cos(a) * 2.2, 26, Math.sin(a) * 2.2]], 0.55, 6, true, true); for (const y of [9, 17]) b.at([0, y, 0], turnY(-a + 0.785), () => b.box([0, 0, lerp(5, 3, y / 26)], lerp(9, 5, y / 26), 0.4, 0.4, 0.05)); }
    b.use(SKIN.darkHull).box([0, 27.4, 0], 6, 3, 6, 0.4);
    b.use(SKIN.iron).at([0, 30, 0], turnX(0.35), () => b.lathe([[-5, 0.9], [7, 0.7], [7.2, 1.1], [8, 1.1]], 10));
    b.use(SKIN.steel).at([0, 30, 0], turnX(0.35), () => b.lathe([[8, 0.34], [13, 0.3], [13.2, 1], [16, 0.02]], 6, true));
    b.use({ ...SKIN.ember, glow: 4 }).box([0, 27.4, -3.1], 2.6, 0.5, 0.2, 0.04).box([0, 27.4, 3.1], 2.6, 0.5, 0.2, 0.04);
  });
/** A war banner on an 8 m pole; bone 1 is the cloth, so it can be raised, lowered or cut away. */
const flag = (b: Builder, cloth: typeof SKIN.crimson, mark: () => void) => {
  b.use(SKIN.darkStone, 0).lathe([[-1, 1.3], [0.35, 1.1], [0.5, 0.7]], 10, true);
  b.use(SKIN.wood, 0).lathe([[0.4, 0.13], [8.6, 0.08]], 8);
  b.use(SKIN.oldGold, 0).lathe([[8.6, 0.05], [8.75, 0.2], [8.9, 0.05], [9.3, 0.01]], 8);
  b.use(SKIN.wood, 1).box([0, 0, 0.95], 0.08, 0.08, 2.1, 0.015);
  b.use(cloth, 1).banner(Array.from({ length: 6 }, (_, i) => [0, 0, 0.1 + i * 0.36] as V3), Array.from({ length: 6 }, (_, i) => [0, -4.4 - (i % 2) * 0.35, 0.1 + i * 0.36] as V3), 12, 0.8);
  b.cloth = (p) => clamp((-p[1] / 4.4) * 0.8, 0, 0.8);
  mark();
  b.cloth = null;
};
export const throneFlag = () =>
  build((b) => flag(b, SKIN.crimson, () => {
    b.use(SKIN.oldGold, 1);
    for (const x of [-0.03, 0.03]) { b.at([x, -1.6, 1], turnZ(Math.PI / 2), () => b.lathe([[-0.01, 0.34], [0.01, 0.34]], 18, true)); for (let i = 0; i < 10; i++) b.at([x, -1.6, 1], turnX((i / 10) * Math.PI * 2), () => b.box([0, 0.5, 0], 0.015, 0.2, 0.06, 0.004)); }
  }));
/** Ours: the hollow sun, on whatever cloth there was. */
export const freeFlag = () =>
  build((b) => flag(b, { ...SKIN.linen, c: [0.82, 0.72, 0.52] }, () => {
    b.use({ ...SKIN.wrap, c: [0.3, 0.07, 0.05] }, 1);
    for (const x of [-0.035, 0.035]) b.loft(Array.from({ length: 27 }, (_, i) => { const a = -1.05 + (i / 26) * 5.2, c = Math.cos(a), s = Math.sin(a); return [[x, -1.8 + s * 0.46, 1 + c * 0.46], [x * 1.1, -1.8 + s * 0.58, 1 + c * 0.58]] as V3[]; }), { open: true });
  }));
/** Sael Gate's field works: low walls to fight round, the gate's own face, burnt carts. */
export const sael = () =>
  build((b) => {
    const r = rand(88);
    SAEL_WALLS.forEach(([x, z, w, d, h]) => {
      if (h > 5) {
        b.use(SKIN.black).loft([[-6, 0.62], [h * 0.8, 0.5], [h, 0.52]].map(([y, k]) => [[x + w * k, y, z + (d / 2) * (k > 0.6 ? 1.04 : 1)], [x - w * k, y, z + (d / 2) * (k > 0.6 ? 1.04 : 1)], [x - w * k, y, z - (d / 2) * (k > 0.6 ? 1.04 : 1)], [x + w * k, y, z - (d / 2) * (k > 0.6 ? 1.04 : 1)]] as V3[]), { flat: true });
        b.use(SKIN.darkStone);
        for (let i = 0; i < 7; i++) b.box([x, h + 0.7, z + (i - 3) * (d / 7)], w + 0.6, 1.7, 2.4, 0.15);
        b.use(SKIN.crimson);
        for (const o of [-10, 0, 10]) b.at([x + w / 2 + 0.35, h - 0.6, z + o], turnY(Math.PI / 2), () => b.banner([[-1.4, 0, 0], [0, 0, 0.05], [1.4, 0, 0]], [[-1.4, -7.4, 0.35], [0, -8.4, 0.4], [1.4, -7.4, 0.35]], 9, 0.5));
        return;
      }
      const n = Math.round(Math.max(w, d) / 1.6),
        along = w > d;
      for (let i = 0; i < n; i++) for (let l = 0; l < 2; l++) { const o = (i - (n - 1) / 2) * (Math.max(w, d) / n); b.use((i + l) % 3 ? LIME : SKIN.darkStone).box([x + (along ? o : 0), h * (0.24 + l * 0.5) - 0.1, z + (along ? 0 : o)], (along ? w / n : w) - 0.03, h * 0.52, (along ? d : d / n) - 0.03, 0.08, turnY((r() - 0.5) * 0.05)); }
      // Stakes leaning out over the top.
      b.use(SKIN.wood);
      for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * (Math.max(w, d) / n); b.at([x + (along ? o : 0), h - 0.3, z + (along ? 0 : o)], along ? turnX(0.6) : turnZ(-0.6), () => b.lathe([[-0.4, 0.07], [1.1, 0.055], [1.4, 0.005]], 6)); }
    });
    // The gate between the towers: shut, and leaned on from both sides for a hundred years.
    b.use(SKIN.iron).box([-52, 5.4, 0], 1.6, 13, 14.4, 0.15);
    b.use(SKIN.oldGold);
    for (const y of [2, 6, 10]) b.box([-51.1, y, 0], 0.25, 0.5, 14, 0.06);
    b.at([-51, 7, 0], turnZ(Math.PI / 2), () => b.lathe([[-0.3, 2.3], [0.1, 2.3]], 24, true));
    b.use(SKIN.black).box([-52, 13.2, 0], 5.4, 3, 15, 0.25);
    b.use(SKIN.darkHull);
    for (const [x, z, a] of [[27, -24, 0.5], [-34, 28, 2], [4, 44, 1.1]]) b.at([x, 0, z], qmul(turnY(a), turnZ(0.16)), () => { b.box([0, 0.9, 0], 2.2, 0.3, 4, 0.08); for (const s of [-1, 1]) for (const k of [-1, 1]) b.at([s * 1.25, 0.6, k * 1.2], turnZ(Math.PI / 2), () => b.lathe([[-0.1, 0.62], [0.1, 0.62]], 12, true)); });
  });

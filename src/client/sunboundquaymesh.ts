/**
 * SUNBOUND, Reenacted: models for the Hanging Quay. Everything that can be stood on, leaned on or
 * walked into is built from the tables in sunboundorris.ts the server uses, so a railing is a
 * railing in both. South (+z) is the open gap where the Heron lies; the fronts of things face +z.
 */
import { lerp, type V3 } from "../shared/sunbound.ts";
import { SKIN, build, rand, tint, turnX, turnY, turnZ, type Builder, type Skin } from "./sunboundmesh.ts";
import { AMBER, CLAY, DARKWIN, OCHRE, PALEROCK, ROOFS, WALLS, WHITE, YELLOW, block, house } from "./sunboundorriskit.ts";

const SLABS: Skin[] = [tint(SKIN.sandstone, 0.74), tint(SKIN.sandstone, 0.66), tint(SKIN.sandstone, 0.8), { ...SKIN.sandstone, c: [0.6, 0.44, 0.32] }],
  RUST: Skin = { ...SKIN.iron, c: [0.42, 0.24, 0.15], metal: 0.3, rough: 0.85 } as Skin,
  BRASS: Skin = { ...SKIN.oldGold, c: [0.72, 0.52, 0.24], rough: 0.36 } as Skin,
  CANVAS: Skin[] = [{ ...SKIN.crimson, c: [0.58, 0.2, 0.12] }, { ...SKIN.linen, c: [0.82, 0.7, 0.5] }, { ...SKIN.linen, c: [0.24, 0.4, 0.44] }, { ...SKIN.linen, c: [0.78, 0.48, 0.16] }];

/** Paving over a floor that is level or sloped along z, with a joint between every slab. */
export function paved(b: Builder, r: () => number, x0: number, x1: number, z0: number, z1: number, y0: number, y1 = y0, size = 1.9) {
  const nx = Math.max(1, Math.round((x1 - x0) / size)), nz = Math.max(1, Math.round((z1 - z0) / size)), w = (x1 - x0) / nx, d = (z1 - z0) / nz, g = 0.025;
  b.use(tint(SKIN.darkStone, 0.6)).quad([x0, y0 - 0.03, z0], [x0, y1 - 0.03, z1], [x1, y1 - 0.03, z1], [x1, y0 - 0.03, z0], [0, 1, 0]);
  for (let j = 0; j < nz; j++) {
    const off = (j % 2) * 0.5 * w, ya = lerp(y0, y1, j / nz), yb = lerp(y0, y1, (j + 1) / nz);
    for (let i = 0; i <= nx; i++) {
      const a = Math.max(x0, x0 + i * w - off) + g, c = Math.min(x1, x0 + (i + 1) * w - off) - g;
      if (c - a < 0.1) continue;
      b.use(SLABS[Math.floor(r() * 4)]);
      const h = (r() - 0.7) * 0.012;
      b.quad([a, ya + h, z0 + j * d + g], [a, yb + h, z0 + (j + 1) * d - g], [c, yb + h, z0 + (j + 1) * d - g], [c, ya + h, z0 + j * d + g], [0, 1, 0]);
    }
  }
}
/** The rock a terrace is cut from: a broken face going down and in. */
export function under(b: Builder, r: () => number, x0: number, x1: number, z0: number, z1: number, top: number, deep: number) {
  const ring = (y: number, k: number, rough: number): V3[] => {
    const out: V3[] = [], n = 9;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (const [ax, az, bx, bz] of [[x0, z1, x1, z1], [x1, z1, x1, z0], [x1, z0, x0, z0], [x0, z0, x0, z1]]) for (let i = 0; i < n; i++) {
      const u = i / n, x = lerp(ax, bx, u), z = lerp(az, bz, u);
      out.push([cx + (x - cx) * k + (r() - 0.5) * rough, y + (r() - 0.5) * rough * 0.5, cz + (z - cz) * k + (r() - 0.5) * rough]);
    }
    return out;
  };
  b.use({ ...SKIN.bareRock, c: [0.5, 0.35, 0.23] }).loft([ring(top - deep, 0.5, 6), ring(top - deep * 0.6, 0.8, 4), ring(top - deep * 0.25, 0.96, 2), ring(top - 0.7, 0.995, 0.3), ring(top - 0.04, 1, 0)], { flat: true, caps: [true, false] });
  b.use(tint(OCHRE, 0.8));
  for (const [ax, az, bx, bz] of [[x0, z1, x1, z1], [x1, z1, x1, z0], [x0, z0, x0, z1]]) {
    const n = Math.round(Math.hypot(bx - ax, bz - az) / 2.4);
    for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, side = ax === bx; b.box([lerp(ax, bx, u), top - 0.24, lerp(az, bz, u)], side ? 0.5 : 2.32, 0.44, side ? 2.32 : 0.5, 0.05); }
  }
}
/** A house you walk past at arm's length: courses, a door in a frame, shutters, a sill, somebody's plant. */
export function home(b: Builder, r: () => number, w: number, d: number, h: number) {
  const wall = WALLS[Math.floor(r() * WALLS.length)], Z = d / 2;
  b.use(wall).box([0, h / 2, 0], w, h, d, 0.08);
  b.use(tint(wall, 0.72)).box([0, 0.32, 0], w + 0.16, 0.66, d + 0.16, 0.05).box([0, 3.2, 0], w + 0.1, 0.16, d + 0.1, 0.03);
  // Corner stones, not all of them there.
  b.use(tint(wall, 1.15));
  for (const s of [-1, 1]) for (let y = 0.9; y < h - 0.4; y += 0.62) if (r() < 0.8) b.box([s * (w / 2 - 0.16), y, Z + 0.02], 0.5 + (y % 1.24 > 0.6 ? 0.2 : 0), 0.44, 0.12, 0.03);
  // The door.
  const dx = (r() - 0.5) * w * 0.4;
  b.use(SKIN.wood).box([dx, 1.08, Z + 0.02], 1.06, 2.16, 0.08, 0.02);
  for (let i = 0; i < 4; i++) b.box([dx - 0.39 + i * 0.26, 1.08, Z + 0.07], 0.22, 2.1, 0.03, 0.01);
  b.use(tint(wall, 0.62)).box([dx - 0.66, 1.15, Z + 0.06], 0.22, 2.34, 0.2, 0.03).box([dx + 0.66, 1.15, Z + 0.06], 0.22, 2.34, 0.2, 0.03).box([dx, 2.38, Z + 0.08], 1.7, 0.24, 0.26, 0.04).box([dx, 0.08, Z + 0.3], 1.5, 0.16, 0.6, 0.03);
  b.use(BRASS).ball([dx + 0.36, 1.05, Z + 0.12], 0.045, 6);
  // Windows and their shutters, up as many floors as there are.
  for (let y = 1.75; y < h - 0.9; y += 2.75) for (let x = -w / 2 + 1.25; x < w / 2 - 0.9; x += 2.1) {
    if (y < 3 && Math.abs(x - dx) < 1.5) continue;
    const lit = r() < 0.4;
    b.use(tint(wall, 0.62)).box([x, y - 0.62, Z + 0.08], 1.2, 0.1, 0.3, 0.02).box([x, y + 0.64, Z + 0.05], 1.2, 0.14, 0.16, 0.02);
    b.use(lit ? { ...AMBER, glow: 0.9 } : DARKWIN).box([x, y, Z + 0.005], 0.86, 1.16, 0.03, 0.005);
    b.use(SKIN.wood).box([x, y, Z + 0.03], 0.04, 1.16, 0.04, 0.005).box([x, y + 0.1, Z + 0.03], 0.86, 0.04, 0.04, 0.005);
    const c = tint(CANVAS[2], 0.7 + r() * 0.5);
    for (const s of [-1, 1]) { const o = r() < 0.75 ? 0 : 0.9; b.use({ ...SKIN.wood, c: c.c }).at([x + s * 0.46, y, Z + 0.05], turnY(-s * o), () => b.box([s * 0.23, 0, 0.02], 0.46, 1.2, 0.04, 0.01)); }
    if (r() < 0.35) { b.use(CLAY).box([x, y - 0.46, Z + 0.24], 0.7, 0.2, 0.2, 0.03); b.use({ ...SKIN.umber, c: [0.2, 0.34, 0.14] }); for (let i = 0; i < 6; i++) b.ball([x - 0.28 + i * 0.11, y - 0.3 + r() * 0.1, Z + 0.24 + (r() - 0.5) * 0.1], 0.09, 5); }
  }
  // A flat roof with a lip, a tiled one, or a turned dome.
  const k = r();
  if (k < 0.5) {
    b.use(ROOFS[Math.floor(r() * 2)]);
    const u = h + 0.5 + w * 0.16, n = 7;
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const a = i / n, c = (i + 1) / n; b.quad([-w / 2 - 0.4, lerp(h - 0.1, u, a) + 0.1, s * lerp(Z + 0.5, 0, a)], [w / 2 + 0.4, lerp(h - 0.1, u, a) + 0.1, s * lerp(Z + 0.5, 0, a)], [w / 2 + 0.4, lerp(h - 0.1, u, c), s * lerp(Z + 0.5, 0, c)], [-w / 2 - 0.4, lerp(h - 0.1, u, c), s * lerp(Z + 0.5, 0, c)], [0, 0.85, s * 0.5]); }
    b.use(wall).tri([w / 2, h, Z], [w / 2, h, -Z], [w / 2, u, 0]);
    b.tri([-w / 2, h, -Z], [-w / 2, h, Z], [-w / 2, u, 0]);
    b.use(tint(CLAY, 0.7)).tube([[-w / 2 - 0.4, u + 0.02, 0], [w / 2 + 0.4, u + 0.02, 0]], 0.14, 6);
  } else {
    b.use(tint(wall, 0.85));
    for (const s of [-1, 1]) b.box([0, h + 0.3, s * (Z - 0.12)], w, 0.6, 0.24, 0.04).box([s * (w / 2 - 0.12), h + 0.3, 0], 0.24, 0.6, d, 0.04);
    if (k > 0.75) b.use(SKIN.iron).at([w * 0.2, h, -d * 0.1], null, () => b.lathe([[0, 0.9], [1.5, 0.95], [1.9, 0.3], [2.4, 0.14]], 12));
    else { b.use(SKIN.wood); for (const x of [-1, 1]) b.box([x * w * 0.36, h + 1.3, Z - 0.2], 0.09, 2, 0.09, 0.01).box([x * w * 0.36, h + 1.3, -Z + 0.4], 0.09, 2, 0.09, 0.01); sail(b, [-w * 0.38, h + 2.3, -Z + 0.4], [w * 0.38, h + 2.3, -Z + 0.4], [w * 0.38, h + 2.1, Z + 0.3], [-w * 0.38, h + 2.1, Z + 0.3], CANVAS[Math.floor(r() * 4)]); }
  }
}
/** Cloth hung between four corners, sagging in the middle. */
export function sail(b: Builder, a: V3, c: V3, e: V3, f: V3, s: Skin, sag = 0.35) {
  const n = 7, p = (u: number, v: number): V3 => [lerp(lerp(a[0], c[0], u), lerp(f[0], e[0], u), v), lerp(lerp(a[1], c[1], u), lerp(f[1], e[1], u), v) - sag * 4 * u * (1 - u) * (0.4 + v * (1 - v) * 2.4), lerp(lerp(a[2], c[2], u), lerp(f[2], e[2], u), v)];
  for (let i = 0; i < n; i++) {
    b.use(i % 2 ? s : tint(s, 1.18));
    for (let j = 0; j < 4; j++) b.quad(p(i / n, j / 4), p((i + 1) / n, j / 4), p((i + 1) / n, (j + 1) / 4), p(i / n, (j + 1) / 4), [0, 1, 0.1]);
  }
}
/** One stroke of chalk on a floor that may slope. */
export const chalk = (b: Builder, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, w = 0.06) => {
  const l = Math.hypot(x1 - x0, z1 - z0) || 1, nx = (-(z1 - z0) / l) * w, nz = ((x1 - x0) / l) * w;
  b.quad([x0 - nx, y0, z0 - nz], [x1 - nx, y1, z1 - nz], [x1 + nx, y1, z1 + nz], [x0 + nx, y0, z0 + nz], [0, 1, 0]);
};
export const crank = () => build((b) => void b.use(SKIN.iron).at([0, 0, 0], turnZ(Math.PI / 2), () => b.lathe([[-0.05, 0.16], [0.05, 0.16]], 14)).tube([[0.06, 0, 0], [0.1, 0.34, 0], [0.3, 0.34, 0]], 0.025, 6).use(SKIN.wood).tube([[0.3, 0.34, 0], [0.46, 0.34, 0]], 0.035, 8));
/** The kettle, and the rope round it. */
export const kettle = () =>
  build((b) => {
    b.use({ ...SKIN.steel, c: [0.42, 0.44, 0.44], rough: 0.3 }).lathe([[0, 0.16], [0.1, 0.2], [0.24, 0.17], [0.32, 0.08], [0.34, 0.09], [0.37, 0.02]], 18);
    b.tube([[0.17, 0.12, 0], [0.27, 0.2, 0], [0.31, 0.3, 0]], (k) => 0.035 - 0.015 * k, 8);
    b.use(SKIN.wood).tube([[-0.13, 0.27, 0], [-0.1, 0.46, 0], [0.1, 0.46, 0], [0.13, 0.27, 0]], 0.016, 7);
    b.use(SKIN.linen).lathe([[0.13, 0.2], [0.15, 0.215], [0.17, 0.2]], 18, false, false).tube([[0, 0.16, 0.2], [0.02, 0.05, 0.4], [0, 0, 0.6]], 0.013, 6).tube([[0, 0.16, -0.2], [0.02, 0.05, -0.4], [0, 0, -0.6]], 0.013, 6);
  });
export const clapper = () => build((b) => void b.use(SKIN.iron).tube([[0, 0.07, 0.3], [0, 0.07, -0.26]], 0.028, 7).ball([0, 0.1, -0.34], 0.12, 10).lathe([[0.01, 0.01], [0.02, 0.02]], 4));
export const shirt = (n: number) =>
  build((b) => {
    const c = [[0.86, 0.82, 0.74], [0.42, 0.52, 0.56], [0.72, 0.4, 0.2]][n % 3] as V3;
    b.use({ ...SKIN.linen, c }).drape([[-0.24, 0, 0], [0, -0.03, 0], [0.24, 0, 0]], [[-0.26, -0.72, 0], [0, -0.7, 0], [0.26, -0.72, 0]], 6, 1.1);
    for (const s of [-1, 1]) b.drape([[s * 0.22, 0, 0], [s * 0.34, -0.06, 0]], [[s * 0.42, -0.4, 0], [s * 0.54, -0.36, 0]], 4, 1.2);
  });
export const clip = () => build((b) => { for (let i = 0; i < 4; i++) b.use(i % 2 ? YELLOW : SKIN.charcoal).box([0, i * 0.08, 0], 0.07, 0.082, 0.1, 0.01); b.use(SKIN.steel).tube([[0, 0.32, 0], [0.06, 0.4, 0], [0, 0.46, 0]], 0.014, 6); });
/** What was in the receiver's throat all morning. */
export const cloth = () => build((b) => { b.use({ ...SKIN.crimson, c: [0.2, 0.22, 0.27] }).ball([0, 0, 0], [0.34, 0.2, 0.32], 10); b.drape([[-0.2, 0, 0.3], [0, 0.04, 0.34], [0.2, 0, 0.3]], [[-0.24, -0.6, 0.62], [0, -0.7, 0.66], [0.26, -0.56, 0.6]], 5, 0.8); });
/** The assessor's folding measuring stick, n of its lengths open: along +y from its foot. */
export const stick = () => build((b) => { for (let i = 0; i < 5; i++) { b.use(i % 2 ? tint(SKIN.wood, 1.5) : YELLOW).box([(i % 2) * 0.012, 0.17 + i * 0.33, 0], 0.012, 0.34, 0.032, 0.003); b.use(BRASS).box([0.005, 0.34 + i * 0.33, 0], 0.03, 0.03, 0.036, 0.005); } });
/** An inspection craft: twenty-four metres, flat and dark. Bones 1-4 the stabilizers, which only come out when it brakes. */
export const inspector24 = () =>
  build((b) => {
    const H = { ...SKIN.darkHull, c: [0.13, 0.13, 0.15], rough: 0.42 } as Skin, sec = (z: number, w: number, h: number): V3[] => [[-w, 0, z], [-w * 0.72, h, z], [w * 0.72, h, z], [w, 0, z], [w * 0.62, -h * 0.7, z], [-w * 0.62, -h * 0.7, z]];
    b.use(H).loft([sec(-12, 1.1, 0.35), sec(-8.5, 2.9, 0.9), sec(0, 4.2, 1.25), sec(8, 3.9, 1.2), sec(12, 2.6, 0.75)], { flat: true });
    b.use(tint(H, 1.6)).box([0, 1.32, 1], 3.4, 0.24, 11, 0.08).box([0, 1.05, -7], 2, 0.3, 2.4, 0.1);
    b.use({ ...WHITE, glow: 3.4 }).box([0, 0.24, -11.7], 1.7, 0.09, 0.4, 0.02);
    b.use({ ...SKIN.ember, glow: 5 });
    for (const x of [-1.6, 0, 1.6]) b.box([x, 0.1, 12.05], 1, 0.34, 0.1, 0.03);
    b.use(WHITE).box([-4.05, 0.35, 2], 0.04, 0.34, 3, 0.01).box([4.05, 0.35, 2], 0.04, 0.34, 3, 0.01);
    [[-1, -5], [1, -5], [-1, 6.5], [1, 6.5]].forEach(([s, z], i) => {
      b.use(tint(H, 1.3), i + 1).loft([[[0, -0.1, -1.1], [0, 0.1, -1.1], [0, 0.1, 1.1], [0, -0.1, 1.1]], [[s * 4.4, -0.06, -0.5], [s * 4.4, 0.06, -0.5], [s * 4.4, 0.06, 0.9], [s * 4.4, -0.06, 0.9]]], { flat: true });
      b.use({ ...SKIN.sea, glow: 2.4 }, i + 1).box([s * 4.2, -0.12, 0.2], 0.3, 0.05, 1.2, 0.02);
      void z;
    });
  });
/** What the lift goes past on its way down, forty metres of it, from y 0 to -40: the undersides of homes, pipes, then stone. Seen through the doors, toward +z. */
export const shaft = () =>
  build((b) => {
    const r = rand(31);
    b.use({ ...SKIN.bareRock, c: [0.34, 0.25, 0.18] });
    const rows: V3[][] = Array.from({ length: 14 }, (_, j) => Array.from({ length: 9 }, (_, i): V3 => [-11 + i * 2.75, 0 - j * 3.1, 4.4 + r() * 1.3 + (j < 5 ? 3.2 : j > 8 ? 3.6 : 0)]));
    for (let j = 0; j < 13; j++) for (let i = 0; i < 8; i++) b.quad(rows[j + 1][i], rows[j + 1][i + 1], rows[j][i + 1], rows[j][i]);
    // Somebody lives under the floor: beams, joists, a lamp, hung pans, a cradle on ropes.
    for (let k = 0; k < 4; k++) {
      const y = -2.4 - k * 3.3;
      b.use(SKIN.wood).box([0, y, 5.4], 18, 0.36, 0.4, 0.04);
      for (let x = -7.5; x < 8; x += 1.5) b.box([x, y + 0.26, 6.4], 0.16, 0.24, 3, 0.02);
      b.use({ ...AMBER, glow: 2 + k }).box([-4 + k * 2.6, y - 1.2, 7], 1.1, 0.8, 0.06, 0.01);
      b.use(k % 2 ? CLAY : BRASS);
      for (let i = 0; i < 5; i++) b.at([-1 + k * 1.4 + i * 0.5, y - 0.7, 5.1], turnX(Math.PI / 2), () => b.lathe([[0, 0.17], [0.05, 0.19]], 10));
      b.use(RUST).tube([[-9, y - 0.5, 4.7], [-1, y - 0.62, 4.6], [9, y - 0.5, 4.7]], 0.09, 8);
    }
    b.use(SKIN.iron);
    for (const x of [-3, 3]) b.box([x, -20, 3.5], 0.22, 40, 0.22, 0.03);
  });
/** The canyon Orris hangs in: a wall of black ore on the east, ochre shelves with houses in them on the west and north. */
export const canyon = () =>
  build((b) => {
    const r = rand(90);
    // Ore: facets, some of them polished by the wind, a seam or two still bright.
    const wall = (n: number, m: number, at: (u: number, v: number) => V3, seam?: Skin) => {
      const P = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => at(i / n, j / m)));
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) b.quad(P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1]);
      // A seam lies in the face itself: a thin band across it, a hand's breadth proud.
      if (seam) for (let i = 0; i < n; i++) for (const k of [0.4, 0.63]) {
        const j = Math.floor((k + 0.1 * Math.sin(i * 0.33 + k * 9)) * m), a = 0.3 + 0.3 * r(), c = 0.3 + 0.3 * r(), on = (I: number, t: number): V3 => { const p = P[I][j], q = P[I][j + 1]; return [lerp(p[0], q[0], t) - 0.5, lerp(p[1], q[1], t), lerp(p[2], q[2], t)]; };
        if (r() < 0.55) b.use(seam).quad(on(i, a), on(i + 1, c), on(i + 1, c + 0.05), on(i, a + 0.05));
      }
    };
    b.use({ ...SKIN.bareRock, c: [0.055, 0.052, 0.062], rough: 0.38, metal: 0.4 } as Skin);
    wall(30, 16, (u, v) => { const z = lerp(620, -460, u), y = lerp(-330, 250, v); return [128 + 46 * Math.sin(u * 7) + (r() - 0.5) * 34 + v * 60 - 30 * Math.sin(v * 9), y, z]; }, { ...SKIN.oldGold, c: [0.5, 0.36, 0.16], rough: 0.3 } as Skin);
    // The other side: ledge over ledge, and people in all of them.
    for (let s = 0; s < 6; s++) {
      const y0 = -96 + s * 34, back = 24 + s * 21;
      b.use({ ...SKIN.bareRock, c: s % 2 ? [0.6, 0.43, 0.27] : [0.52, 0.36, 0.23] });
      wall(22, 3, (u, v) => { const z = lerp(420, -420, u), k = Math.sin(u * 5 + s) * 13; return [-92 - back + k + (r() - 0.5) * 7 - v * 7, y0 - 34 + v * 34, z]; });
      wall(16, 3, (u, v) => { const x = lerp(-240, 260, u), k = Math.sin(u * 6 + s * 2) * 12; return [x, y0 - 34 + v * 34, -118 - back + k + (r() - 0.5) * 7 - v * 7]; });
      b.use({ ...SKIN.bareRock, c: [0.62, 0.48, 0.34] });
      wall(22, 1, (u, v) => { const z = lerp(420, -420, u), k = Math.sin(u * 5 + s) * 13; return [-99 - back + k - v * 26, y0, z]; });
      wall(16, 1, (u, v) => { const x = lerp(-240, 260, u), k = Math.sin(u * 6 + s * 2) * 12; return [x, y0, -125 - back + k - v * 26]; });
      for (let i = 0; i < 24; i++) {
        const u = (i + 0.5) / 24, z = lerp(380, -200, u), uu = (420 - z) / 840;
        if (r() < 0.86) b.at([-108 - back + Math.sin(uu * 5 + s) * 13, y0, z], turnY(Math.PI / 2 + 0), () => house(b, r, 9 + r() * 7, 5 + r() * 10, 9));
        const x = lerp(-110, 118, u), xu = (x + 240) / 500;
        if (r() < 0.86) b.at([x, y0, -134 - back + Math.sin(xu * 6 + s * 2) * 12], null, () => house(b, r, 7 + r() * 5, 5 + r() * 9, 9));
      }
      // Ladders from one to the next, and shade sails.
      b.use(SKIN.wood);
      for (let i = 0; i < 5; i++) { const z = 260 - i * 110 + s * 9, uu = (420 - z) / 840; block(b, -90 - back + Math.sin(uu * 5 + s) * 13, y0 - 34, z, 0.6, 35, 2.4); }
      for (let i = 0; i < 6; i++) { const x = -90 + i * 36 + s * 5; b.use(CANVAS[(i + s) % 4]).quad([x, y0 + 7, -124 - back], [x + 13, y0 + 8, -124 - back], [x + 12, y0 + 5, -112 - back], [x + 2, y0 + 5, -112 - back], [0, 1, 0.2]); }
    }
    b.use(PALEROCK);
  });
/** Old cargo tracks slung across the gap a long way down, and what is being pulled along them: beds. */
export const tracks = () =>
  build((b) => {
    b.use(RUST);
    for (const [z, y] of [[0, 0], [26, -9]] as const) { for (const s of [-1, 1]) b.tube(Array.from({ length: 11 }, (_, i): V3 => [-100 + i * 20, y - 6 * Math.sin((i / 10) * Math.PI), z + s * 1.1]), 0.18, 5); for (let i = 0; i < 60; i++) { const k = i / 60; b.box([-100 + k * 200, y - 6 * Math.sin(k * Math.PI) - 0.1, z], 0.5, 0.2, 3, 0.03); } }
  });
export const bed = () => build((b) => { b.use(SKIN.iron).box([0, 0.5, 0], 2.1, 0.1, 1, 0.02); for (const x of [-1, 1]) b.box([x, 0.7, 0], 0.08, 1.1, 1, 0.02); b.use(SKIN.linen).box([0, 0.7, 0], 1.96, 0.3, 0.92, 0.08); b.use(CANVAS[0]).box([0.3, 0.9, 0], 1.2, 0.12, 0.98, 0.04); b.use(SKIN.wood).box([-0.5, 1.05, 0.1], 0.5, 0.4, 0.5, 0.04); });
/** Water that has gone up once already, coming down: silver threads in a box 12 wide and 14 high. */
export const silver = () =>
  build((b) => {
    const r = rand(3);
    b.use({ ...SKIN.water, c: [0.72, 0.78, 0.8], glow: 0.5 } as Skin);
    for (let i = 0; i < 150; i++) { const x = (r() - 0.5) * 12, y = r() * 14, z = (r() - 0.5) * 2.4, l = 0.4 + r() * 1.5, w = 0.006 + r() * 0.012; b.quad([x - w, y, z], [x + w, y, z], [x + w, y + l, z], [x - w, y + l, z], [0, 0, 1]); }
  });

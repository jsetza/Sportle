/**
 * SUNBOUND, Reenacted: models for the Hanging Quay. Everything that can be stood on, leaned on or
 * walked into is built from the tables in sunboundorris.ts the server uses, so a railing is a
 * railing in both. South (+z) is the open gap where the Heron lies; the fronts of things face +z.
 */
import { lerp, type V3 } from "../shared/sunbound.ts";
import { HOMES, QUAY, RAILS, SEATS, STALLS } from "../shared/sunboundorris.ts";
import { SKIN, build, rand, tint, turnX, turnY, turnZ, type Builder, type Skin } from "./sunboundmesh.ts";
import { AMBER, CLAY, DARKWIN, LINER, OCHRE, PAINT, PALEROCK, ROOFS, WALLS, WHITE, YELLOW, block, house, pane } from "./sunboundorriskit.ts";

const LOW = QUAY.low,
  SLABS: Skin[] = [tint(SKIN.sandstone, 0.74), tint(SKIN.sandstone, 0.66), tint(SKIN.sandstone, 0.8), { ...SKIN.sandstone, c: [0.6, 0.44, 0.32] }],
  CHALK: Skin = { ...SKIN.ivory, c: [0.86, 0.85, 0.8], rough: 0.95, metal: 0 } as Skin,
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
/** Rails: a post every metre and a half, a bar to hold and one to stop a child, down slopes too. */
function rails(b: Builder) {
  for (const [x0, z0, x1, z1, y0, y1] of RAILS) {
    // The crossing brings its own.
    if (z0 === 80) continue;
    const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / 1.6));
    b.use(SKIN.iron);
    for (let i = 0; i <= n; i++) { const k = i / n; b.box([lerp(x0, x1, k), lerp(y0, y1, k) + 0.5, lerp(z0, z1, k)], 0.07, 1.04, 0.07, 0.012); }
    b.use(SKIN.oldGold).tube([[x0, y0 + 1.05, z0], [x1, y1 + 1.05, z1]], 0.036, 7);
    b.use(SKIN.iron).tube([[x0, y0 + 0.62, z0], [x1, y1 + 0.62, z1]], 0.02, 5).tube([[x0, y0 + 0.24, z0], [x1, y1 + 0.24, z1]], 0.02, 5);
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
const wallX = (b: Builder, x0: number, x1: number, z: number, h: number, y = 0) => b.box([(x0 + x1) / 2, y + h / 2, z], Math.abs(x1 - x0), h, 0.4, 0.05),
  wallZ = (b: Builder, z0: number, z1: number, x: number, h: number, y = 0) => b.box([x, y + h / 2, (z0 + z1) / 2], 0.4, h, Math.abs(z1 - z0), 0.05);
/** One stroke of chalk on a floor that may slope. */
export const chalk = (b: Builder, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, w = 0.06) => {
  const l = Math.hypot(x1 - x0, z1 - z0) || 1, nx = (-(z1 - z0) / l) * w, nz = ((x1 - x0) / l) * w;
  b.quad([x0 - nx, y0, z0 - nz], [x1 - nx, y1, z1 - nz], [x1 + nx, y1, z1 + nz], [x0 + nx, y0, z0 + nz], [0, 1, 0]);
};

/** Everything on the quay that never moves. */
export function quayDress(b: Builder) {
  const r = rand(77), { shed: S, shelter: L, lift: F } = QUAY;
  // ——— the two streets and the way between them ———
  paved(b, r, -40, 40, -10, 66, 0);
  under(b, r, -40, 40, -10, 66, 0, 46);
  paved(b, r, -26, 14, -60, -11, LOW);
  paved(b, r, 14, 26, -60, -33, LOW);
  under(b, r, -26, 26, -60, -11, LOW, 40);
  paved(b, r, 22.9, 30.1, -26, -10, -3, 0, 1.5);
  paved(b, r, 14, 30, -32, -26, -3, -3, 1.5);
  paved(b, r, 13.9, 21.1, -26, -14, -3, LOW, 1.5);
  paved(b, r, 13.9, 21.1, -14, -10.8, LOW, LOW, 1.5);
  b.use(tint(SKIN.sandstone, 0.55));
  for (let i = 0; i < 24; i++) for (let j = 0; j < 5; j++) if (r() < 0.95) b.box([-25 + i * 2, LOW + 0.6 + j * 1.2, -10.4 + (j % 2) * 0.05], 1.94, 1.14, 0.8 + r() * 0.12, 0.05);
  for (let i = 0; i < 8; i++) b.box([15 + i * 2, LOW + 1.45, -32.3], 1.94, 2.9, 0.44, 0.06);
  b.box([26.5, -5, -18], 7.1, 5, 15.8, 0.1).box([30.05, -3.4, -21], 0.3, 6, 21, 0.05);
  rails(b);
  // The school's flight diagram, drawn all the way down by people half a metre tall: up, over, and home again.
  b.use(CHALK);
  const fall = (z: number) => (z > -10 ? 0.02 : z > -26 ? lerp(-3, 0, (z + 26) / 16) + 0.02 : -2.98), fall2 = (z: number) => (z < -26 ? -2.98 : z < -14 ? lerp(-3, LOW, (z + 26) / 12) + 0.02 : LOW + 0.02);
  for (let i = 0; i < 9; i++) {
    const z = -11.4 - i * 1.55, x = 26.5 + Math.sin(i * 0.9) * 1.3;
    chalk(b, x - 0.55, z, x + 0.55, z, fall(z), fall(z)), chalk(b, x - 0.55, z - 1.1, x + 0.55, z - 1.1, fall(z - 1.1), fall(z - 1.1)), chalk(b, x - 0.55, z, x - 0.55, z - 1.1, fall(z), fall(z - 1.1)), chalk(b, x + 0.55, z, x + 0.55, z - 1.1, fall(z), fall(z - 1.1));
    if (i % 3 === 1) chalk(b, x - 0.3, z - 0.9, x, z - 0.25, fall(z - 0.9), fall(z - 0.25)), chalk(b, x + 0.3, z - 0.9, x, z - 0.25, fall(z - 0.9), fall(z - 0.25));
    else chalk(b, x, z - 0.2, x, z - 0.9, fall(z - 0.2), fall(z - 0.9));
  }
  for (let i = 0; i < 14; i++) { const a = -Math.PI * (i / 14), c = -Math.PI * ((i + 1) / 14); chalk(b, 22 + Math.cos(a) * 4.4, -28 + Math.sin(a) * 2.6, 22 + Math.cos(c) * 4.4, -28 + Math.sin(c) * 2.6, -2.98, -2.98, 0.07); }
  for (let i = 0; i < 6; i++) { const z = -24.6 + i * 1.7; chalk(b, 17.5 - 0.5, z, 17.5, z + 0.7, fall2(z), fall2(z + 0.7)), chalk(b, 17.5 + 0.5, z, 17.5, z + 0.7, fall2(z), fall2(z + 0.7)); }
  // ——— whole houses ———
  for (const [x, z, w, d, h, y, a] of HOMES) b.at([x, y, z], turnY(-a), () => home(b, r, w, d, h));
  // ——— customs ———
  const cw = { ...OCHRE, c: [0.6, 0.56, 0.5] } as Skin;
  b.use(cw);
  wallX(b, S.x0, S.x1, S.z0, 5), wallX(b, S.x0, S.x1, S.z1, 5);
  wallZ(b, S.z0, 43.4, S.x1, 5), wallZ(b, 48.6, S.z1, S.x1, 5), b.box([S.x1, 4.1, 46], 0.4, 1.8, 5.2, 0.05);
  wallZ(b, S.z0, 44, S.x0, 5), wallZ(b, 48, S.z1, S.x0, 5), b.box([S.x0, 4.1, 46], 0.4, 1.8, 4, 0.05);
  b.use(tint(cw, 0.6)).box([-16, 0.5, S.z0 + 0.24], 15.6, 1, 0.08, 0.02).box([-16, 0.5, S.z1 - 0.24], 15.6, 1, 0.08, 0.02);
  for (const z of [43.4, 48.6]) b.box([S.x1, 1.6, z], 0.56, 3.2, 0.36, 0.05);
  b.use(SKIN.wood);
  for (let x = -23; x <= -9; x += 2.3) b.box([x, 4.75, 46], 0.22, 0.34, 13, 0.03);
  // A roof with three long lights in it: one of them somebody has painted over.
  b.use(LINER);
  for (const [z0, z1] of [[39.4, 41.4], [42.8, 45.3], [46.7, 49.2], [50.6, 52.6]]) b.box([-16, 5.05, (z0 + z1) / 2], 16.6, 0.18, z1 - z0, 0.03);
  b.use(CLAY).box([-16, 5.24, 39.3], 17, 0.24, 0.5, 0.05).box([-16, 5.24, 52.7], 17, 0.24, 0.5, 0.05).box([S.x1 + 0.1, 5.24, 46], 0.5, 0.24, 13.6, 0.05);
  b.use(tint(SKIN.wood, 0.85)).box([-16, 0.5, 50.4], 8, 1, 0.8, 0.04);
  b.use(SKIN.wood).box([-16, 1.0, 50.4], 8.2, 0.08, 1, 0.02);
  b.use(BRASS).box([-16, 1.045, 49.96], 8.1, 0.02, 0.05, 0.005);
  // The table the city stands on, drawers of labels, stamps, and a clock that has stopped.
  b.use(tint(SKIN.wood, 0.7)).box([QUAY.model.x, 0.45, QUAY.model.z], 4, 0.9, 1.5, 0.05);
  b.use(SKIN.charcoal).box([QUAY.model.x, 0.905, QUAY.model.z], 4.2, 0.04, 1.7, 0.01);
  for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) { b.use(SKIN.wood).box([-22.4 + i * 0.46, 1.5 + j * 0.42, S.z1 - 0.4], 0.42, 0.38, 0.4, 0.02); b.use(BRASS).box([-22.4 + i * 0.46, 1.5 + j * 0.42, S.z1 - 0.62], 0.16, 0.06, 0.02, 0.005); }
  b.use(SKIN.ivory);
  for (let i = 0; i < 14; i++) b.at([-19.5 + r() * 7, 1.05 + r() * 0.03, 50.3 + (r() - 0.5) * 0.6], turnY(r() * 3), () => b.box([0, 0, 0], 0.22, 0.004 + r() * 0.05, 0.3, 0.001));
  for (let i = 0; i < 6; i++) b.at([S.x0 + 0.23, 1.6 + (i % 2) * 0.5, 40.4 + i * 0.52], turnZ(0.02 * (i % 3 - 1)), () => b.box([0, 0, 0], 0.01, 0.42, 0.3, 0.001));
  b.use({ ...AMBER, glow: 2.6 });
  for (const x of [-20.6, -11.4]) b.ball([x, 3.6, 46], 0.13, 8);
  b.use(SKIN.iron);
  for (const x of [-20.6, -11.4]) b.tube([[x, 4.6, 46], [x, 3.72, 46]], 0.014, 5).at([x, 3.66, 46], null, () => b.lathe([[0, 0.28], [0.12, 0.08]], 12, false, false));
  // Crates, and a scale.
  b.use(SKIN.wood).box([-9.4, 0.4, 41], 1, 0.8, 1, 0.04).box([-9.6, 1.05, 41.1], 0.7, 0.5, 0.7, 0.04).box([-10.6, 0.35, 40.7], 0.9, 0.7, 0.9, 0.04);
  b.use(YELLOW).box([-9.4, 0.62, 41], 1.02, 0.08, 1.02, 0.01);
  // ——— the room behind the shutter ———
  b.use({ ...OCHRE, c: [0.42, 0.4, 0.37] });
  wallX(b, L.x0, S.x0, L.z0, 3.4), wallX(b, L.x0, S.x0, L.z1, 3.4), wallZ(b, L.z0, L.z1, L.x0, 3.4);
  b.use(tint(SKIN.darkStone, 0.7)).box([-30.8, 3.55, 46], 13.8, 0.3, 14.4, 0.05);
  b.use(SKIN.iron);
  for (let x = -36; x < -24; x += 3) b.box([x, 3.25, 46], 0.3, 0.3, 14, 0.04);
  b.use({ ...AMBER, glow: 1.6 });
  for (const x of [-34.5, -28.5]) b.box([x, 3.08, 46], 0.12, 0.05, 1.8, 0.01);
  b.use(SKIN.wood);
  for (const x of new Set(SEATS.map((s) => s.x))) for (const s of [-1, 1]) b.box([x, 0.42, 46 + s * 2.6], 0.42, 0.08, 3.4, 0.02).box([x, 0.2, 46 + s * 1.2], 0.36, 0.4, 0.1, 0.02).box([x, 0.2, 46 + s * 4], 0.36, 0.4, 0.1, 0.02);
  // Children have been here before: chalk ships at the height of a child.
  b.use(CHALK);
  for (let i = 0; i < 7; i++) pane(b, [-36 + i * 1.7, 0.9 + (i % 3) * 0.16, L.z0 + 0.22], [0.26, 0.05 * (i % 2 ? 1 : -1), 0], [0, 0.012, 0], [0, 0, 1]), pane(b, [-36 + i * 1.7, 1.06 + (i % 3) * 0.16, L.z0 + 0.22], [0.012, 0, 0], [0, 0.16, 0], [0, 0, 1]);
  // ——— the market and the lane behind it ———
  STALLS.forEach(([x, z], i) => {
    b.use(SKIN.wood).box([x, 0.94, z], 2, 0.1, 4.6, 0.03).box([x, 0.45, z], 1.7, 0.86, 4.3, 0.04);
    for (const [px, pz] of [[-1.15, -2.4], [-1.15, 2.4], [2.6, -2.4], [2.6, 2.4]]) b.box([x + px, 1.45, z + pz], 0.09, 2.9, 0.09, 0.015);
    // The awning runs out over the lane, so there is cover all the way along.
    sail(b, [x - 1.9, 2.55, z - 2.5], [x - 1.9, 2.55, z + 2.5], [x + 2.8, 3, z + 2.5], [x + 2.8, 3, z - 2.5], CANVAS[i % 4], 0.22);
    for (let k = 0; k < 15; k++) {
      const px = x - 0.8 + (k % 3) * 0.7, pz = z - 1.95 + Math.floor(k / 3) * 0.95;
      if (i % 2) b.use(k % 2 ? CLAY : BRASS).at([px, 0.98, pz], null, () => b.lathe([[0, 0.13], [0.16, 0.2], [0.3, 0.09], [0.36, 0.13]], 9));
      else { b.use(SKIN.wrap).box([px, 1.05, pz], 0.5, 0.12, 0.6, 0.02); b.use({ ...SKIN.umber, c: [[0.75, 0.32, 0.1], [0.5, 0.6, 0.2], [0.7, 0.12, 0.1]][k % 3] as V3 }); for (let q = 0; q < 6; q++) b.ball([px - 0.16 + (q % 3) * 0.16, 1.15, pz - 0.12 + Math.floor(q / 3) * 0.22], 0.085, 6); }
    }
  });
  // Lines of small flags over the street, and washing nobody has taken in.
  b.use(SKIN.wrap);
  for (const [z, sag] of [[62, 1.2], [44, 1], [35, 1.2]]) {
    const at = (k: number): V3 => [lerp(-8, 28, k), 6 - sag * 4 * k * (1 - k), z + k * 2];
    b.use(SKIN.wrap).tube(Array.from({ length: 13 }, (_, i) => at(i / 12)), 0.015, 4);
    for (let i = 1; i < 26; i++) { const p = at(i / 26); b.use(CANVAS[i % 4]).tri([p[0] - 0.17, p[1], p[2]], [p[0] + 0.17, p[1], p[2]], [p[0], p[1] - 0.42, p[2] + 0.06], [0, 0, 1], [0, 0, 1], [0, 0, 1]); }
  }
  // Ovens made of engine bells.
  for (const [x, z] of [[-9.6, 57], [18.5, 28]] as const) b.at([x, 0, z], null, () => {
    b.use(RUST).lathe([[0, 1.15], [0.7, 0.98], [1.5, 0.6], [1.9, 0.42], [2.6, 0.38]], 18);
    b.use(SKIN.iron).lathe([[0.62, 1.03], [0.72, 1.03]], 18, false, false);
    b.use({ ...SKIN.ember, glow: 2.4 }).box([0, 0.5, 1.06], 0.62, 0.4, 0.05, 0.02);
  });
  // ——— the bell court ———
  b.use(tint(BRASS, 0.8));
  for (const q of [3.1, 6.2, 9.4]) b.at([0, 0.004, 22], null, () => b.lathe([[0, q], [0.012, q], [0.012, q + 0.09], [0, q + 0.09]], 48, false, false));
  for (const x of [-7, 7]) for (const z of [15, 29]) b.at([x, 0, z], null, () => {
    b.use(tint(SKIN.darkStone, 0.8)).lathe([[0, 0.42], [0.5, 0.4], [0.6, 0.3]], 12);
    b.use(SKIN.iron).lathe([[0.6, 0.14], [4.4, 0.09]], 10);
    b.use({ ...AMBER, glow: 2.2 }).ball([0, 4.75, 0], 0.24, 10);
    b.use(BRASS).lathe([[4.45, 0.2], [4.55, 0.28], [4.6, 0.2]], 12).lathe([[4.98, 0.24], [5.15, 0.05]], 12);
  });
  // The receiver: a brass flower the height of a door, with its ear to three wires.
  b.at([0, 0, 22], null, () => {
    b.use(tint(SKIN.darkStone, 0.7)).lathe([[0, 1], [0.18, 1], [0.24, 0.8]], 8, true);
    b.use(BRASS).lathe([[0.24, 0.5], [0.9, 0.34], [1.3, 0.3], [1.5, 0.42], [1.9, 0.75], [2.2, 1.12], [2.24, 1.1], [1.95, 0.68], [1.6, 0.3]], 20);
    b.use(SKIN.iron);
    for (const s of [-1, 1]) b.box([s * 0.62, 1.2, 0], 0.9, 0.09, 0.14, 0.02).box([s * 1.08, 0.7, 0], 0.1, 1.1, 0.1, 0.02);
  });
  // ——— the clinic ———
  b.use({ ...WALLS[3] });
  wallX(b, 27, 40, -4, 4.4), wallX(b, 27, 40, 10.6, 4.4), wallZ(b, -4, 10.6, 39.7, 4.4);
  b.use(tint(WALLS[3], 0.7)).box([33.4, 4.5, 3.3], 13.4, 0.22, 15, 0.05).box([27.1, 4.1, 3.3], 0.3, 0.6, 14.6, 0.04);
  for (const z of [-3.6, 3.4, 10.2]) b.box([27.1, 2, z], 0.34, 4, 0.34, 0.04);
  b.use(SKIN.iron);
  for (const z of [QUAY.cart.z - 0.34, QUAY.cart.z + 0.34]) b.box([31, 0.012, z], 8.4, 0.035, 0.06, 0.01);
  for (const [x, z, w, d] of [[33, 8.6, 2.1, 1], [33, -2, 2.1, 1], [37.4, 3.6, 1, 2.1]] as const) {
    b.use(SKIN.iron).box([x, 0.36, z], w, 0.06, d, 0.02);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box([x + sx * (w / 2 - 0.06), 0.2, z + sz * (d / 2 - 0.06)], 0.05, 0.4, 0.05, 0.01);
    b.use(SKIN.linen).box([x, 0.5, z], w - 0.06, 0.2, d - 0.06, 0.06);
    b.use({ ...SKIN.linen, c: [0.9, 0.88, 0.82] }).box([x + (w > d ? -0.8 : 0), 0.66, z + (w > d ? 0 : -0.8)], w > d ? 0.42 : 0.7, 0.14, w > d ? 0.7 : 0.42, 0.05);
  }
  for (let i = 0; i < 12; i++) b.use(i % 3 ? { ...SKIN.glass, c: [0.2, 0.34, 0.3] } : CLAY).at([39.3, 1.6 + (i % 2) * 0.55, -1.6 + Math.floor(i / 2) * 0.28], null, () => b.lathe([[0, 0.07], [0.18, 0.075], [0.24, 0.03], [0.3, 0.035]], 8));
  b.use(SKIN.wood).box([39.36, 1.57, -0.9], 0.3, 0.04, 1.9, 0.01).box([39.36, 2.12, -0.9], 0.3, 0.04, 1.9, 0.01);
  b.use({ ...AMBER, glow: 2 }).ball([33.4, 4, 3.4], 0.14, 8);
  b.use(SKIN.wood).box([28.4, 0.42, 4], 0.5, 0.08, 0.46, 0.02);
  for (const s of [-1, 1]) b.box([28.4 + s * 0.2, 0.2, 4], 0.06, 0.4, 0.4, 0.01);
  // ——— the laundry ———
  b.use(SKIN.wood);
  for (const z of [-4, 16]) { for (const x of [-27, -22.2]) b.box([x, 1.3, z], 0.16, 2.6, 0.16, 0.02); b.box([-24.6, 2.55, z], 5, 0.14, 0.14, 0.02).box([-24.6, 1.4, z], 5, 0.1, 0.1, 0.02); }
  b.use(SKIN.iron);
  for (const x of [-32.6, -37.6]) b.box([x, 2.6, 6], 0.2, 5.2, 0.2, 0.03);
  b.box([-35.1, 5.1, 6], 5.4, 0.22, 0.3, 0.03);
  for (const [x, z] of [[-37.6, 0], [-37.6, 12.4]] as const) { b.use(tint(OCHRE, 0.7)).box([x, 0.45, z], 2.6, 0.9, 2.6, 0.08); b.use({ ...SKIN.water, c: [0.1, 0.24, 0.26] }).box([x, 0.86, z], 2.2, 0.1, 2.2, 0.01); }
  // ——— the school ———
  b.use({ ...WALLS[1] });
  wallX(b, -9, 9, -35, 4, LOW), wallZ(b, -35, -24, -9, 4, LOW), wallZ(b, -35, -24, 9, 4, LOW), wallX(b, -9, 1, -24, 1.1, LOW), wallX(b, 3.6, 9, -24, 1.1, LOW);
  b.use(SKIN.wood);
  for (const x of [-9, -4, 1, 3.6, 9]) b.box([x, LOW + 2, -24], 0.26, 4, 0.26, 0.03);
  b.box([0, LOW + 3.95, -24], 18.4, 0.24, 0.34, 0.03);
  for (const z of [-28.4, -31]) { b.box([-3.6, LOW + 0.46, z], 5, 0.08, 0.6, 0.02); for (const x of [-5.8, -1.4]) b.box([x, LOW + 0.22, z], 0.1, 0.44, 0.5, 0.02); }
  for (let x = -8; x < 9; x += 2) b.box([x, LOW + 4.1, -29.5], 0.14, 0.2, 11.4, 0.02);
  sail(b, [-9, LOW + 4.3, -35], [9, LOW + 4.3, -35], [9, LOW + 4.3, -24], [-9, LOW + 4.3, -24], CANVAS[3], 0.2);
  b.use(SKIN.charcoal).box([-2, LOW + 1.9, -34.74], 5.6, 1.7, 0.06, 0.02);
  b.use(CHALK);
  for (let i = 0; i < 16; i++) { const a = i / 16, c = (i + 1) / 16, y = (k: number) => LOW + 1.4 + 1.1 * Math.sin(k * Math.PI); b.quad([-4.4 + a * 4.6, y(a), -34.7], [-4.4 + c * 4.6, y(c), -34.7], [-4.4 + c * 4.6, y(c) + 0.035, -34.7], [-4.4 + a * 4.6, y(a) + 0.035, -34.7], [0, 0, 1]); }
  b.use(SKIN.iron);
  for (const x of [-7.1, -4.9]) b.box([x, LOW + 1.7, -18.4], 0.16, 3.4, 0.16, 0.02);
  b.box([-6, LOW + 3.35, -18.4], 2.6, 0.16, 0.22, 0.03);
  // ——— the freight lift's head ———
  b.at([F.x, LOW, F.z], null, () => {
    b.use(RUST);
    for (const x of [-F.hw - 0.12, F.hw + 0.12]) for (const z of [-F.hd - 0.12, F.hd + 0.12]) b.box([x, 3.4, z], 0.26, 6.8, 0.26, 0.04);
    b.use(SKIN.iron).box([0, 6.6, 0], 6, 0.3, 6.6, 0.05).box([0, 6.95, 0], 0.5, 0.5, 5, 0.05).at([0, 7.3, 0], turnZ(Math.PI / 2), () => b.lathe([[-0.2, 1], [-0.12, 0.86], [0.12, 0.86], [0.2, 1]], 22));
    b.use(YELLOW).box([0, 3.5, F.hd + 0.28], 5.6, 0.34, 0.06, 0.02);
  });
  // Pots, planters and barrels along the way, all out of anybody's.
  for (const [x, z, y] of [[-8.6, 65, 0], [8.4, 64.8, 0], [21, 65, 0], [39, 12, 0], [-39, 19, 0], [12, -12.4, LOW], [-24.6, -14, LOW], [24.8, -36, LOW], [-12, -58.6, LOW]] as const) {
    b.use(r() < 0.5 ? CLAY : tint(OCHRE, 0.7)).at([x, y, z], null, () => b.lathe([[0, 0.32], [0.3, 0.46], [0.62, 0.42], [0.68, 0.48]], 12));
    b.use({ ...SKIN.umber, c: [0.22, 0.36, 0.15] });
    for (let i = 0; i < 12; i++) b.ball([x + (r() - 0.5) * 0.7, y + 0.8 + r() * 0.6, z + (r() - 0.5) * 0.7], 0.15 + r() * 0.1, 6);
  }
}

/** The crossing, folded into the Heron's side. Bones 0-2 its three lengths, 3 its two feet, 4 the rail that stands up. Each length's far end is toward -z from its own origin. */
export const gangway = () =>
  build((b) => {
    for (let i = 0; i < 3; i++) {
      const w = 3.5 - i * 0.12;
      b.use(tint(PAINT, 0.8), i).box([0, -0.09, -2.45], w, 0.12, 4.9, 0.03);
      b.use(SKIN.iron, i);
      for (let z = -4.6; z < 0; z += 0.42) b.box([0, -0.022, z], w - 0.3, 0.02, 0.07, 0.005);
      for (const s of [-1, 1]) b.box([(s * w) / 2, -0.12, -2.45], 0.08, 0.24, 4.9, 0.02);
      b.use(YELLOW, i);
      b.box([0, -0.024, -4.82], w - 0.2, 0.022, 0.1, 0.004);
    }
    b.use(SKIN.iron, 3);
    for (const s of [-1, 1]) b.box([s * 1.2, -0.16, 0], 0.34, 0.3, 0.42, 0.04).lathe([[0, 0.01], [0.01, 0.02]], 5);
    b.use(SKIN.steel, 3);
    for (const s of [-1, 1]) b.box([s * 1.2, -0.02, -0.24], 0.5, 0.05, 0.5, 0.02);
    b.use(SKIN.oldGold, 4);
    for (const s of [-1, 1]) {
      for (let z = 0; z <= 14.2; z += 1.42) b.box([s * 1.72, 0.5, -z], 0.05, 1, 0.05, 0.01);
      for (const h of [0.55, 1.02]) b.tube([[s * 1.72, h, 0], [s * 1.72, h, -14.2]], 0.026, 6);
    }
  });
/** The shutter: bone 0 the slats, two metres above its middle to two below; bone 1 the striped strap that holds it. */
export const rollshutter = () =>
  build((b) => {
    b.use(tint(SKIN.hull, 0.8), 0);
    for (let y = 0; y < 3.2; y += 0.2) b.box([0, y + 0.1, 0], 0.07, 0.185, 3.96, 0.03);
    b.use(SKIN.iron, 0).box([0, 0.05, 0], 0.14, 0.12, 3.98, 0.03);
  });
export const lockstrap = () =>
  build((b) => {
    for (const bone of [0, 1]) for (let i = 0; i < 5; i++) b.use(i % 2 ? YELLOW : SKIN.charcoal, bone).box([0, (bone ? -1 : 1) * (0.07 + i * 0.12), 0], 0.02, 0.122, 0.16, 0.004);
    b.use(SKIN.iron, 1).box([0.02, -0.68, 0], 0.08, 0.14, 0.26, 0.02);
  });
export const crank = () => build((b) => void b.use(SKIN.iron).at([0, 0, 0], turnZ(Math.PI / 2), () => b.lathe([[-0.05, 0.16], [0.05, 0.16]], 14)).tube([[0.06, 0, 0], [0.1, 0.34, 0], [0.3, 0.34, 0]], 0.025, 6).use(SKIN.wood).tube([[0.3, 0.34, 0], [0.46, 0.34, 0]], 0.035, 8));
/** The kettle, and the rope round it. */
export const kettle = () =>
  build((b) => {
    b.use({ ...SKIN.steel, c: [0.42, 0.44, 0.44], rough: 0.3 }).lathe([[0, 0.16], [0.1, 0.2], [0.24, 0.17], [0.32, 0.08], [0.34, 0.09], [0.37, 0.02]], 18);
    b.tube([[0.17, 0.12, 0], [0.27, 0.2, 0], [0.31, 0.3, 0]], (k) => 0.035 - 0.015 * k, 8);
    b.use(SKIN.wood).tube([[-0.13, 0.27, 0], [-0.1, 0.46, 0], [0.1, 0.46, 0], [0.13, 0.27, 0]], 0.016, 7);
    b.use(SKIN.linen).lathe([[0.13, 0.2], [0.15, 0.215], [0.17, 0.2]], 18, false, false).tube([[0, 0.16, 0.2], [0.02, 0.05, 0.4], [0, 0, 0.6]], 0.013, 6).tube([[0, 0.16, -0.2], [0.02, 0.05, -0.4], [0, 0, -0.6]], 0.013, 6);
  });
/** A bell on its yoke. Bone 0 the yoke, 1 the bell. */
export const yokebell = () =>
  build((b) => {
    b.use(SKIN.wood, 0).box([0, 0, 0], 0.9, 0.18, 0.2, 0.03);
    b.use(BRASS, 1).lathe([[-0.95, 0.48], [-0.9, 0.5], [-0.8, 0.42], [-0.45, 0.31], [-0.2, 0.26], [-0.1, 0.12], [0, 0.05]], 22);
    b.use(SKIN.iron, 1).tube([[0, -0.2, 0], [0, -0.92, 0]], 0.025, 6).ball([0, -0.95, 0], 0.09, 8);
  });
export const clapper = () => build((b) => void b.use(SKIN.iron).tube([[0, 0.07, 0.3], [0, 0.07, -0.26]], 0.028, 7).ball([0, 0.1, -0.34], 0.12, 10).lathe([[0.01, 0.01], [0.02, 0.02]], 4));
/** A sheet on a line, a shirt on a peg. */
export const washsheet = () => build((b) => void b.use({ ...SKIN.linen, c: [0.86, 0.83, 0.76] }).drape([[-2.3, 0, 0], [-1.1, 0.02, 0], [0, 0, 0], [1.1, 0.02, 0], [2.3, 0, 0]], [[-2.3, -2.2, 0], [-1.1, -2.25, 0.05], [0, -2.2, -0.05], [1.1, -2.26, 0.05], [2.3, -2.2, 0]], 12, 1.3));
export const shirt = (n: number) =>
  build((b) => {
    const c = [[0.86, 0.82, 0.74], [0.42, 0.52, 0.56], [0.72, 0.4, 0.2]][n % 3] as V3;
    b.use({ ...SKIN.linen, c }).drape([[-0.24, 0, 0], [0, -0.03, 0], [0.24, 0, 0]], [[-0.26, -0.72, 0], [0, -0.7, 0], [0.26, -0.72, 0]], 6, 1.1);
    for (const s of [-1, 1]) b.drape([[s * 0.22, 0, 0], [s * 0.34, -0.06, 0]], [[s * 0.42, -0.4, 0], [s * 0.54, -0.36, 0]], 4, 1.2);
  });
export const clip = () => build((b) => { for (let i = 0; i < 4; i++) b.use(i % 2 ? YELLOW : SKIN.charcoal).box([0, i * 0.08, 0], 0.07, 0.082, 0.1, 0.01); b.use(SKIN.steel).tube([[0, 0.32, 0], [0.06, 0.4, 0], [0, 0.46, 0]], 0.014, 6); });
/** The oxygen cart: two bottles lying down, a handle at each end, four small wheels. The bell stands on it. */
export const oxycart = () =>
  build((b) => {
    b.use(WHITE).box([0, 0.42, 0], 1.5, 0.08, 0.66, 0.02);
    b.use({ ...SKIN.sea, glow: 0, c: [0.3, 0.52, 0.5] });
    for (const z of [-0.16, 0.16]) b.at([0, 0.6, z], turnZ(Math.PI / 2), () => b.lathe([[-0.62, 0.05], [-0.56, 0.14], [0.5, 0.14], [0.58, 0.07], [0.68, 0.05]], 14));
    b.use(SKIN.iron);
    for (const x of [-0.6, 0.6]) for (const z of [-0.34, 0.34]) b.at([x, 0.17, z], turnX(Math.PI / 2), () => b.lathe([[-0.03, 0.15], [0.03, 0.15]], 12));
    for (const s of [-1, 1]) b.tube([[s * 0.74, 0.44, -0.24], [s * 1, 0.96, -0.22], [s * 1, 0.96, 0.22], [s * 0.74, 0.44, 0.24]], 0.022, 7);
  });
/** What was in the receiver's throat all morning. */
export const cloth = () => build((b) => { b.use({ ...SKIN.crimson, c: [0.2, 0.22, 0.27] }).ball([0, 0, 0], [0.34, 0.2, 0.32], 10); b.drape([[-0.2, 0, 0.3], [0, 0.04, 0.34], [0.2, 0, 0.3]], [[-0.24, -0.6, 0.62], [0, -0.7, 0.66], [0.26, -0.56, 0.6]], 5, 0.8); });
export const clamp2 = () => build((b) => { b.use(YELLOW).box([0, 0, 0], 0.16, 0.34, 0.2, 0.03).box([0.12, 0.12, 0], 0.16, 0.06, 0.2, 0.02).box([0.12, -0.12, 0], 0.16, 0.06, 0.2, 0.02); b.use(SKIN.iron).tube([[-0.06, 0, 0], [-0.3, 0.05, 0]], 0.02, 6); });
/** The assessor's folding measuring stick, n of its lengths open: along +y from its foot. */
export const stick = () => build((b) => { for (let i = 0; i < 5; i++) { b.use(i % 2 ? tint(SKIN.wood, 1.5) : YELLOW).box([(i % 2) * 0.012, 0.17 + i * 0.33, 0], 0.012, 0.34, 0.032, 0.003); b.use(BRASS).box([0.005, 0.34 + i * 0.33, 0], 0.03, 0.03, 0.036, 0.005); } });
/** The city in small, on the customs table: three shelves round a bowl. `k` 0 the plaster, 1-3 a district of windows to light. */
export const smallcity = (k: number) =>
  build((b) => {
    const r = rand(60 + k), y = [0, 0.09, 0.2];
    if (!k) {
      b.use(tint(SKIN.linen, 0.9)).lathe([[-0.12, 0.2], [0, 0.24], [0.005, 0.38], [0.09, 0.4], [0.095, 0.6], [0.2, 0.62], [0.205, 0.8], [0.02, 0.84]], 36, true);
      b.use({ ...SKIN.ivory, c: [0.8, 0.76, 0.68] });
      const q = rand(9);
      for (let i = 0; i < 190; i++) { const s = i % 3, a = q() * 6.283, d = [0.27, 0.44, 0.65][s] + q() * [0.09, 0.13, 0.12][s]; b.at([Math.cos(a) * d, y[s], Math.sin(a) * d], turnY(-a), () => block(b, 0, 0, 0, 0.03 + q() * 0.02, 0.03 + q() * 0.06, 0.03)); }
      return;
    }
    b.use({ ...AMBER, glow: 4 });
    for (let i = 0; i < 46; i++) { const s = i % 3, a = (k - 1) * 2.094 + r() * 1.7, d = [0.27, 0.44, 0.65][s] + r() * [0.09, 0.13, 0.12][s]; b.box([Math.cos(a) * d, y[s] + 0.03 + r() * 0.05, Math.sin(a) * d], 0.017, 0.02, 0.017, 0.002); }
  });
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
export const FINS: readonly V3[] = [[-3.3, 0.2, -5], [3.3, 0.2, -5], [-3.6, 0.2, 6.5], [3.6, 0.2, 6.5]];
/** The platform the inspectors step off: it comes down on a counterweight. */
export const stepdown = () => build((b) => { b.use(tint(SKIN.darkHull, 0.8)).box([0, -0.08, 0], 3, 0.14, 2.2, 0.03); b.use(YELLOW).box([0, 0, 1.06], 3, 0.03, 0.08, 0.01).box([0, 0, -1.06], 3, 0.03, 0.08, 0.01); b.use(SKIN.iron); for (const x of [-1.4, 1.4]) b.tube([[x, 0, 0], [x, 14, 0]], 0.03, 5); });
/** The car of the freight lift: a floor, three sides, and glass where the doors are, so what goes by can be seen. */
export const liftcar = () =>
  build((b) => {
    const { hw: w, hd: d } = QUAY.lift;
    b.use(tint(SKIN.iron, 0.8)).box([0, -0.06, 0], w * 2, 0.12, d * 2, 0.03);
    b.use(SKIN.wood);
    for (let i = 0; i < 9; i++) b.box([-w + 0.3 + i * 0.6, 0.012, 0], 0.56, 0.03, d * 2 - 0.2, 0.01);
    b.use(tint(LINER, 0.9)).box([0, 1.6, -d], w * 2, 3.2, 0.12, 0.03).box([0, 3.2, 0], w * 2, 0.12, d * 2, 0.03);
    b.use(RUST);
    for (const s of [-1, 1]) { b.box([s * w, 0.5, 0], 0.1, 1, d * 2, 0.02); for (let z = -d; z <= d + 0.01; z += 1.5) b.box([s * w, 1.6, z], 0.1, 3.2, 0.1, 0.02); b.box([s * w, 2.9, 0], 0.1, 0.5, d * 2, 0.02); for (let i = 0; i < 4; i++) b.tube([[s * w, 1, -d + i * 1.5], [s * w, 2.65, -d + (i + 1) * 1.5]], 0.025, 5); }
    b.use({ ...AMBER, glow: 2.4 }).box([0, 3.1, 0], 0.3, 0.05, 1.6, 0.02);
  });
/** One of the two doors: slats and a gap you could put a measuring stick across. */
export const liftdoor = () => build((b) => { const w = QUAY.lift.hw; b.use(RUST); for (const x of [0.05, w - 0.05]) b.box([x, 1.55, 0], 0.1, 3.1, 0.08, 0.02); for (const y of [0.06, 1.05, 3.04]) b.box([w / 2, y, 0], w, 0.12, 0.08, 0.02); b.use(SKIN.iron); for (let i = 1; i < 6; i++) b.box([(i * w) / 6, 1.55, 0], 0.03, 3, 0.03, 0.008); });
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
/** The wall of water behind glass: the pane, its bars, and the bubbles that never stop. Twenty metres, y 0 to -20. */
export const waterwall = () =>
  build((b) => {
    b.use({ ...SKIN.water, c: [0.06, 0.34, 0.38], glow: 0.35 } as Skin);
    for (let j = 0; j < 10; j++) for (let i = 0; i < 8; i++) b.quad([-8 + i * 2, -j * 2 - 2, 4.3], [-6 + i * 2, -j * 2 - 2, 4.3], [-6 + i * 2, -j * 2, 4.3], [-8 + i * 2, -j * 2, 4.3], [0, 0, -1]);
    b.use(SKIN.iron);
    for (let x = -8; x <= 8; x += 4) b.box([x, -10, 4.1], 0.16, 20, 0.2, 0.03);
    for (let y = 0; y >= -20; y -= 5) b.box([0, y, 4.08], 16.2, 0.2, 0.22, 0.03);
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
/** The Heron's open door, seen from the sill: jambs, a lintel, and enough of the gallery behind to stand in. The outer face is at z 0; inside is +z. */
export const berthdoor = () =>
  build((b) => {
    b.use(LINER).box([0, -0.05, 2.6], 4, 0.1, 5.2, 0.02).box([0, 2.62, 2.6], 4.2, 0.12, 5.2, 0.02).box([-2, 1.3, 2.6], 0.14, 2.7, 5.2, 0.02).box([2, 1.3, 2.6], 0.14, 2.7, 5.2, 0.02).box([0, 1.3, 5.1], 4, 2.7, 0.14, 0.02);
    b.use(PAINT).box([-2, 1.3, 0], 0.42, 2.9, 0.3, 0.05).box([2, 1.3, 0], 0.42, 2.9, 0.3, 0.05).box([0, 2.66, 0], 4.4, 0.34, 0.34, 0.05);
    b.use(YELLOW).box([0, 0.004, 0.1], 3.5, 0.012, 0.1, 0.002);
    b.use(SKIN.iron);
    for (let z = 0.8; z < 5; z += 1.4) b.box([-1.92, 1.3, z], 0.1, 2.6, 0.14, 0.02).box([1.92, 1.3, z], 0.1, 2.6, 0.14, 0.02).box([0, 2.52, z], 3.9, 0.1, 0.14, 0.02);
    b.use({ ...AMBER, glow: 1.5 }).box([0.9, 2.54, 2.6], 0.07, 0.03, 3, 0.01);
  });
/** Water that has gone up once already, coming down: silver threads in a box 12 wide and 14 high. */
export const silver = () =>
  build((b) => {
    const r = rand(3);
    b.use({ ...SKIN.water, c: [0.72, 0.78, 0.8], glow: 0.5 } as Skin);
    for (let i = 0; i < 150; i++) { const x = (r() - 0.5) * 12, y = r() * 14, z = (r() - 0.5) * 2.4, l = 0.4 + r() * 1.5, w = 0.006 + r() * 0.012; b.quad([x - w, y, z], [x + w, y, z], [x + w, y + l, z], [x - w, y + l, z], [0, 0, 1]); }
  });

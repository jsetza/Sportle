/**
 * SUNBOUND, Reenacted: models for the archive under the reservoir, its emergency berth, and the
 * piece of the Heron that falls. What can be walked into comes from ARCHIVE in sunboundorris.ts,
 * which the server uses too. The lift and its passage are south (+z), the ship north (-z).
 */
import type { V3 } from "../shared/sunbound.ts";
import { ARCHIVE } from "../shared/sunboundorris.ts";
import { SKIN, build, rand, tint, turnX, turnY, turnZ, type Builder, type Skin } from "./sunboundmesh.ts";
import { AMBER, LINER, PAINT, RED, WHITE, YELLOW, pane } from "./sunboundorriskit.ts";

const BRASS: Skin = { ...SKIN.oldGold, c: [0.74, 0.53, 0.25], rough: 0.32 } as Skin,
  STONE: Skin = { ...SKIN.darkStone, c: [0.27, 0.27, 0.28] } as Skin,
  PALE: Skin = { ...SKIN.sandstone, c: [0.58, 0.56, 0.51], rough: 0.7 } as Skin,
  WET: Skin = { ...SKIN.darkStone, c: [0.2, 0.25, 0.26], rough: 0.3 } as Skin,
  LIGHT: Skin = { ...SKIN.sea, c: [0.62, 0.86, 0.84], glow: 2.1 } as Skin;
const { pool: PO } = ARCHIVE;

/** Slabs over a rectangle at one height. */
function slabs(b: Builder, r: () => number, x0: number, x1: number, z0: number, z1: number, y: number, s: Skin, size = 2) {
  const nx = Math.max(1, Math.round((x1 - x0) / size)), nz = Math.max(1, Math.round((z1 - z0) / size)), w = (x1 - x0) / nx, d = (z1 - z0) / nz, g = 0.02;
  b.use(tint(s, 0.4)).quad([x0, y - 0.02, z0], [x0, y - 0.02, z1], [x1, y - 0.02, z1], [x1, y - 0.02, z0], [0, 1, 0]);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const a = x0 + i * w + g, c = x0 + (i + 1) * w - g, e = z0 + j * d + g, f = z0 + (j + 1) * d - g;
    b.use(tint(s, 0.88 + r() * 0.24)).quad([a, y, e], [a, y, f], [c, y, f], [c, y, e], [0, 1, 0]);
  }
}
/** A wall of brass ends, one for everybody who was ever asked to say it again. Faces +z before it is turned. */
function shelf(b: Builder, r: () => number, w: number, y0: number, rows: number) {
  const n = Math.floor(w / 0.92);
  b.use(tint(STONE, 0.5)).box([0, y0 + (rows * 0.72) / 2, -0.24], w, rows * 0.72, 0.1, 0.01);
  for (let j = 0; j <= rows; j++) b.use(tint(STONE, 0.8)).box([0, y0 + j * 0.72, 0], w, 0.09, 0.5, 0.01);
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
    if (r() < 0.13) continue;
    const x = (i - (n - 1) / 2) * 0.92, y = y0 + 0.36 + j * 0.72, out = r() < 0.05 ? 0.2 : r() * 0.05;
    b.use(tint(BRASS, 0.5 + r() * 0.5)).at([x, y, 0], turnX(Math.PI / 2), () => b.lathe([[-0.18, 0.27], [0.2 + out, 0.27], [0.24 + out, 0.19]], 8, true));
    b.use(r() < 0.09 ? AMBER : SKIN.ivory), pane(b, [x, y, 0.246 + out], [0.09, 0, 0], [0, 0.045, 0], [0, 0, 1]);
  }
}
/** What stands in each pillar's window, cut from one brass sheet. About a metre and a half tall. */
const CUT: Record<string, (b: Builder) => void> = {
  sun: (b) => {
    b.lathe([[-0.05, 0.36], [0.05, 0.36]], 20, true);
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; b.box([Math.sin(a) * 0.6, 0, Math.cos(a) * 0.6], 0.09, 0.09, 0.32, 0.01, turnY(a)); }
  },
  hand: (b) => {
    b.box([0, 0, 0.3], 0.5, 0.09, 0.54, 0.04).box([0.36, 0, 0.16], 0.13, 0.09, 0.42, 0.03, turnY(0.7));
    for (const [x, l] of [[-0.2, 0.42], [-0.07, 0.56], [0.07, 0.5], [0.2, 0.34]]) b.box([x, 0, 0.04 - l / 2], 0.1, 0.09, l, 0.03);
  },
  fish: (b) => {
    const top = (a: number): V3 => [Math.cos(a) * 0.52 - 0.12, 0.045, Math.sin(a) * 0.29];
    for (let i = 0; i < 16; i++) {
      const p = top((i / 16) * 6.283), q = top(((i + 1) / 16) * 6.283), d = (v: V3): V3 => [v[0], -0.045, v[2]];
      b.tri([-0.12, 0.045, 0], q, p, [0, 1, 0], [0, 1, 0], [0, 1, 0]), b.tri([-0.12, -0.045, 0], d(p), d(q), [0, -1, 0], [0, -1, 0], [0, -1, 0]), b.quad(p, q, d(q), d(p));
    }
    for (const s of [-1, 1]) b.box([0.52, 0, s * 0.15], 0.4, 0.09, 0.13, 0.02, turnY(s * -0.7));
  },
};
function pillar(b: Builder, id: string) {
  b.use(STONE).lathe([[-0.6, 1.2], [0.12, 1.2], [0.2, 1.04], [1.55, 1.0]], 12, true).lathe([[3.35, 1.0], [6.4, 0.94], [6.9, 1.35], [9, 1.5]], 12, true);
  b.use(BRASS).lathe([[1.5, 1.07], [1.62, 1.07]], 24, true).lathe([[3.3, 1.07], [3.42, 1.07]], 24, true);
  // The window goes right through, so the light behind it draws the shape on whoever is looking.
  for (const s of [-1, 1]) b.use(tint(STONE, 1.15)).box([s * 0.8, 2.46, 0], 0.3, 1.8, 0.9, 0.04);
  b.use(tint(BRASS, 0.8)).at([0, 2.46, 0], turnX(Math.PI / 2), () => CUT[id](b));
}

export function archiveDress(b: Builder) {
  const r = rand(311), W = 24, N = -22, S = 40.4, H = 9;
  // ——— the ring, the pool let into it, and the two passages ———
  slabs(b, r, -W, W, PO.z + PO.hd, S, 0, PALE), slabs(b, r, -W, W, N, PO.z - PO.hd, 0, PALE);
  slabs(b, r, -W, -PO.hw, PO.z - PO.hd, PO.z + PO.hd, 0, PALE), slabs(b, r, PO.hw, W, PO.z - PO.hd, PO.z + PO.hd, 0, PALE);
  slabs(b, r, PO.x - PO.hw, PO.x + PO.hw, PO.z - PO.hd, PO.z + PO.hd, PO.y, WET, 1);
  for (const s of [-1, 1]) {
    b.use(tint(PALE, 0.7)).box([s * (PO.hw + 0.12), -0.27, PO.z], 0.26, 0.58, PO.hd * 2 + 0.5, 0.03).box([0, -0.27, PO.z + s * (PO.hd + 0.12)], PO.hw * 2, 0.58, 0.26, 0.03);
    b.use(BRASS).box([s * (PO.hw + 0.2), 0.02, PO.z], 0.12, 0.03, PO.hd * 2 + 0.5, 0.008).box([0, 0.02, PO.z + s * (PO.hd + 0.2)], PO.hw * 2 + 0.5, 0.03, 0.12, 0.008);
  }
  slabs(b, r, -3, 3, S, 53.4, 0, STONE, 1.5), slabs(b, r, -3, 3, -45, N, 0, STONE, 1.5);
  // ——— walls: plinth, brass, cornice ———
  const wall = (x: number, z: number, w: number, a: number, h = H, rows = 9) => b.at([x, 0, z], turnY(a), () => {
    b.use(STONE).box([0, h / 2, -0.35], w, h, 0.4, 0.02).box([0, 0.55, 0], w, 1.1, 0.56, 0.04).box([0, h - 0.4, 0], w, 0.8, 0.7, 0.05);
    if (rows) shelf(b, r, w - 0.6, 1.16, rows);
    b.use(BRASS).box([0, 1.13, 0.2], w, 0.05, 0.2, 0.01);
  });
  wall(-W, 9.2, 62.6, Math.PI / 2), wall(W, 9.2, 62.6, -Math.PI / 2);
  wall(-13.5, N, 21, 0), wall(13.5, N, 21, 0), wall(-13.5, S, 21, Math.PI), wall(13.5, S, 21, Math.PI);
  for (const z of [N, S]) b.use(STONE).box([0, 6.5, z], 6.4, 5, 0.8, 0.04).use(BRASS).box([0, 4.05, z], 6, 0.12, 0.92, 0.02);
  // ——— the underside of the reservoir: dark, with a long pane over the pool that the water shines through ———
  b.use(tint(STONE, 0.42));
  for (const s of [-1, 1]) b.box([s * 15.5, H + 0.2, 9.2], 17, 0.4, 62.6, 0.02).box([0, H + 0.2, s > 0 ? 31.7 : -9.5], 14, 0.4, s > 0 ? 17.4 : 25, 0.02);
  b.use(SKIN.iron);
  for (let i = 0; i <= 8; i++) b.box([0, H + 0.12, 3 + i * 2.5], 14.2, 0.3, 0.16, 0.02);
  for (let i = -3; i <= 3; i++) b.box([i * 2.33, H + 0.12, 13], 0.12, 0.3, 20.2, 0.02);
  b.use(tint(STONE, 0.7));
  for (const z of [-14, -4, 27, 35]) b.box([0, H - 0.35, z], 47.6, 0.7, 0.8, 0.05);
  ARCHIVE.pillars.forEach((p) => b.at([p.x, 0, p.z], null, () => pillar(b, p.id)));
  // ——— the desk, the one chair, and what stands behind them ———
  const D = ARCHIVE.desk, C = ARCHIVE.chair;
  b.use(tint(SKIN.wood, 0.55)).box([0, 0.5, D.z - 1], 4.4, 1, 1.2, 0.05).use(tint(SKIN.wood, 0.8)).box([0, 1.02, D.z - 1], 4.6, 0.06, 1.36, 0.02);
  b.use(BRASS).box([0, 1.058, D.z - 0.42], 4.5, 0.02, 0.06, 0.005);
  for (const s of [-1, 1]) {
    // Two horns, one for each recording, and the pointer each wheel's raised mark has to reach.
    b.use(BRASS).at([s * 1.2, 1.05, D.z - 1.15], turnZ(s * -0.25), () => b.lathe([[0, 0.12], [0.3, 0.07], [0.7, 0.1], [0.95, 0.22], [1.08, 0.4]], 16, false, false));
    b.tube([[s * 1.6, 0.9, D.z - 1], [s * 2.6, 0.12, D.z - 0.6], [s * 3.6, 0.1, D.z + 0.3]], 0.04, 7);
  }
  for (const w of ARCHIVE.wheels) {
    b.use(STONE).at([w.x, 0, w.z - 0.5], null, () => b.lathe([[0, 0.46], [0.14, 0.42], [0.2, 0.26], [1.02, 0.2], [1.12, 0.26], [1.2, 0.2]], 14));
    b.use(YELLOW).box([w.x, 1.86, w.z - 0.42], 0.05, 0.16, 0.05, 0.01).use(BRASS).tube([[w.x, 1.1, w.z - 0.62], [w.x, 1.7, w.z - 0.62], [w.x, 1.86, w.z - 0.46]], 0.025, 6);
  }
  b.use(SKIN.iron);
  for (const [x, z] of [[-0.24, -0.22], [0.24, -0.22], [-0.24, 0.22], [0.24, 0.22]]) b.tube([[C.x + x, 0, C.z + z], [C.x + x * 0.9, 0.46, C.z + z * 0.9]], 0.022, 6);
  b.use(tint(SKIN.wood, 0.7)).box([C.x, 0.47, C.z], 0.52, 0.05, 0.5, 0.015).box([C.x, 0.9, C.z - 0.26], 0.5, 0.34, 0.04, 0.012);
  // Four worn places in the floor where it has been scraped back, always the same way.
  b.use(tint(PALE, 1.5));
  for (const x of [-0.24, 0.24]) for (const z of [-0.9, -0.42]) pane(b, [C.x + x, 0.006, C.z + z], [0.02, 0, 0], [0, 0, 0.24], [0, 1, 0]);
  for (const s of [-1, 1]) b.at([s * 7.2, 0, -20.2], null, () => { b.use(tint(STONE, 0.7)).box([0, 2.5, -0.4], 5, 5, 0.6, 0.04); shelf(b, r, 4.8, 0.5, 6); });
  // ——— the control room: a frame with glass in it, and a machine that will not stop ———
  b.use(SKIN.iron);
  for (let i = 0; i <= 7; i++) b.box([-23.8 + i * 1.91, 1.6, -8.2], 0.09, 3.2, 0.12, 0.015).box([-10.4, 1.6, -21.8 + i * 1.94], 0.12, 3.2, 0.09, 0.015);
  for (const y of [0.45, 3.15]) b.box([-17, y, -8.2], 13.6, y < 1 ? 0.9 : 0.14, 0.14, 0.02).box([-10.4, y, -15], 0.14, y < 1 ? 0.9 : 0.14, 13.6, 0.02);
  // Glass is only where a light runs along it.
  b.use({ ...SKIN.sea, c: [0.5, 0.62, 0.64], glow: 0.35 });
  for (let i = 0; i < 7; i++) for (const k of [0, 0.16]) b.quad([-22.6 + i * 1.91 + k, 1.2, -8.14], [-22.55 + i * 1.91 + k, 1.2, -8.14], [-21.95 + i * 1.91 + k, 2.9, -8.14], [-22 + i * 1.91 + k, 2.9, -8.14], [0, 0, 1]);
  b.use(LINER).box([-17, 0.6, -14], 5, 1.2, 1.4, 0.05).box([-17, 1.9, -20.8], 9, 2.4, 1, 0.05);
  for (let i = 0; i < 22; i++) b.use(r() < 0.6 ? AMBER : i % 3 ? RED : LIGHT).box([-20.8 + (i % 11) * 0.76, 1.3 + Math.floor(i / 11) * 0.7, -20.27], 0.12, 0.08, 0.03, 0.01);
  // ——— the spiral stair ———
  b.at([ARCHIVE.stair.x, 0, ARCHIVE.stair.z], null, () => {
    b.use(SKIN.iron).lathe([[0, 0.5], [0.2, 0.3], [H, 0.26]], 12);
    for (let i = 0; i < 36; i++) { const a = i * 0.36 - 1.2, y = 0.25 * (i + 1); b.at([0, y, 0], turnY(a), () => { b.use(SKIN.iron).box([0, 0, 1.2], 0.62, 0.05, 1.9, 0.01); b.use(BRASS).box([0, 0.53, 2.1], 0.035, 1, 0.035, 0.006); }); }
    b.use(BRASS).tube(Array.from({ length: 46 }, (_, i): V3 => { const a = i * 0.28 - 1.2; return [Math.sin(a) * 2.1, 0.25 + i * 0.1944 + 1.02, Math.cos(a) * 2.1]; }), 0.03, 6);
  });
  // ——— pipes: they run round at the height of a head, and the one at the west end is sweating ———
  b.use({ ...SKIN.iron, c: [0.34, 0.4, 0.38] });
  for (const s of [-1, 1]) b.tube([[s * 22.9, 7.4, S - 1], [s * 22.9, 7.4, N + 1]], 0.26, 10).tube([[s * 22.6, 6.8, S - 1], [s * 22.6, 6.8, N + 1]], 0.12, 8);
  b.tube([[-22.9, 7.4, 24], [-13, 7.4, 24], [-13, 0, 24]], 0.4, 12);
  b.use(YELLOW).at([-13, 2.6, 24], null, () => b.lathe([[-0.1, 0.52], [0.1, 0.52]], 16, true)).use(RED).at([-13, 1.4, 24.6], turnX(Math.PI / 2), () => b.lathe([[-0.03, 0.32], [0.03, 0.32]], 14, true));
  // ——— the two passages ———
  const passage = (z0: number, z1: number, red: boolean) => {
    const l = z1 - z0, m = (z0 + z1) / 2;
    b.use(tint(STONE, 0.85));
    for (const s of [-1, 1]) b.box([s * 3.05, 2, m], 0.3, 4, l, 0.03);
    b.use(tint(STONE, 0.5)).box([0, 4.15, m], 6.4, 0.3, l, 0.03);
    for (let z = z0 + 1.5; z < z1; z += 3) { b.use(SKIN.iron).box([0, 3.85, z], 6, 0.24, 0.24, 0.03); for (const s of [-1, 1]) b.box([s * 2.82, 1.95, z], 0.18, 3.9, 0.24, 0.03); b.use(red ? { ...RED, c: [1, 0.2, 0.08], glow: 2.2 } : AMBER).box([0, 3.7, z], 0.7, 0.06, 0.1, 0.01); }
    b.use(SKIN.iron).tube([[-2.7, 3.3, z0], [-2.7, 3.3, z1]], 0.11, 8).tube([[2.72, 3.1, z0], [2.72, 3.1, z1]], 0.07, 8);
  };
  passage(S + 0.4, 53.3, false), passage(-45, N - 0.4, true);
  b.use(LINER).box([0, 2, 53.3], 6, 4, 0.3, 0.03).use(BRASS).box([0, 1.6, 53.1], 0.05, 3.1, 0.06, 0.01);
  // ——— the emergency berth ———
  slabs(b, r, -16, 16, -67.2, -45, 0, { ...LINER, c: [0.42, 0.4, 0.37] }, 2.4), slabs(b, r, -2.7, 2.7, -68.7, -67.2, 0, LINER, 1.4);
  b.use(tint(STONE, 0.9)).box([-9.5, 2.5, -45], 13, 5, 0.5, 0.05).box([9.5, 2.5, -45], 13, 5, 0.5, 0.05).box([0, 4.6, -45], 6.4, 0.9, 0.6, 0.05);
  b.use(YELLOW).box([0, 0.012, -66.6], 31, 0.02, 0.24, 0.005);
  for (let i = 0; i < 13; i++) b.box([-15 + i * 2.5, 0.013, -66], 0.22, 0.02, 1.2, 0.005, turnY(0.7));
  b.use(PAINT);
  for (const s of [-1, 1]) b.box([s * 16, 0.55, -56], 0.4, 1.1, 22, 0.05).box([s * 9.4, 0.55, -67], 13.2, 1.1, 0.3, 0.05).box([s * 2.7, 1.5, -67.8], 0.3, 3, 1.8, 0.04);
  b.use(YELLOW).box([0, 2.95, -68.2], 5.8, 0.2, 0.9, 0.03);
  b.use(tint(STONE, 0.6)).box([0, -4, -55.8], 32.6, 7.8, 23, 0.4);
  // A roof over half of it, held out on two arms, with the lamps under it.
  b.use(tint(STONE, 0.5)).box([0, 6.4, -50], 34, 0.6, 11, 0.08).use(SKIN.iron);
  for (const s of [-1, 1]) b.tube([[s * 14.5, 0, -46], [s * 14.5, 6, -47], [s * 14.5, 6.1, -55]], 0.24, 8), b.use(AMBER).box([s * 7, 6.05, -53], 3, 0.08, 0.2, 0.01), b.use(SKIN.iron);
  for (const [x, z] of [[-12, -49], [-10.6, -48.4], [12.6, -49.6]]) b.use(tint(SKIN.wood, 0.8)).box([x, 0.55, z], 1.2, 1.1, 1.2, 0.04).use(YELLOW).box([x, 0.8, z], 1.22, 0.1, 1.22, 0.01);
}

/** The water behind the pane: a model of its own, so that its light can come through it. */
export const skypane = () => build((b) => b.use(LIGHT).quad([-7, 9.5, 3], [7, 9.5, 3], [7, 9.5, 23], [-7, 9.5, 23], [0, -1, 0]));
/** A sixth of the city's streetlamps, as they are from a long way up. */
export const streetlamps = () =>
  build((b) => {
    const r = rand(8);
    b.use({ ...AMBER, glow: 5 });
    for (let i = 0; i < 210; i++) { const d = Math.floor(3 + r() * 13) * 38, a = (r() - 0.5) * 1.0, s = 1.7 + r() * 1.4; b.ball([Math.sin(a) * d, 64 + r() * 4, -Math.cos(a) * d], s, 4); }
  });
/** The brass drum somebody's childhood is kept in. Turns while it speaks. */
export const cyldrum = () =>
  build((b) => {
    b.use(BRASS).lathe([[0, 0.98], [0.16, 0.98], [0.22, 0.84], [0.8, 0.82], [0.86, 0.88], [0.94, 0.88], [1, 0.82], [2.2, 0.82], [2.26, 0.88], [2.36, 0.88], [2.42, 0.8], [2.8, 0.5], [3, 0.16]], 28);
    b.use(tint(BRASS, 0.55));
    // The groove: a thread wound round it from end to end.
    b.tube(Array.from({ length: 200 }, (_, i): V3 => { const a = i * 0.36; return [Math.sin(a) * 0.825, 1.05 + i * 0.0056, Math.cos(a) * 0.825]; }), 0.009, 4);
    b.use({ ...AMBER, glow: 2.6 });
    for (let i = 0; i < 3; i++) b.at([0, 0.5, 0], turnY(i * 2.094), () => b.box([0, 0, 0.83], 0.36, 0.05, 0.04, 0.01));
  });
/** One wheel: five notches, and the raised mark that has to come up under the pointer. Turns about z. */
export const brasswheel = () =>
  build((b) => {
    b.use(BRASS).tube(Array.from({ length: 33 }, (_, i): V3 => { const a = (i / 32) * 6.283; return [Math.sin(a) * 0.44, Math.cos(a) * 0.44, 0]; }), 0.035, 8, false);
    for (let i = 0; i < 5; i++) { const a = (i * 6.283) / 5; b.tube([[0, 0, 0], [Math.sin(a) * 0.44, Math.cos(a) * 0.44, 0]], 0.018, 6); b.box([Math.sin(a) * 0.5, Math.cos(a) * 0.5, 0], 0.05, 0.09, 0.06, 0.01, turnZ(-a)); }
    b.at([0, 0, 0], turnX(Math.PI / 2), () => b.lathe([[-0.08, 0.1], [0.1, 0.1], [0.14, 0.05]], 14));
    b.use({ ...AMBER, glow: 2.4 }).box([0, 0.57, 0], 0.07, 0.2, 0.08, 0.012);
  });
/** The drawer, with six names in it. One of them has a courier's wing on it. */
export const nameplates = () =>
  build((b) => {
    b.use(tint(SKIN.wood, 0.6)).box([0, -0.06, 0.3], 1.9, 0.03, 0.66, 0.01).box([0, 0, 0.62], 1.96, 0.2, 0.04, 0.01);
    for (const s of [-1, 1]) b.box([s * 0.94, 0, 0.3], 0.03, 0.16, 0.66, 0.008);
    for (let i = 0; i < 6; i++) {
      const x = -0.75 + i * 0.3;
      b.use(i % 2 ? SKIN.steel : tint(SKIN.steel, 1.35)).box([x, -0.02, 0.3], 0.24, 0.02, 0.42, 0.008);
      b.use(tint(SKIN.iron, 0.4));
      for (let j = 0; j < 3; j++) pane(b, [x, -0.008, 0.24 + j * 0.07], [0.085 - j * 0.02, 0, 0], [0, 0, 0.008], [0, 1, 0]);
      if (i === 3) b.use(YELLOW), b.tri([x - 0.08, -0.007, 0.16], [x, -0.007, 0.2], [x + 0.08, -0.007, 0.13], [0, 1, 0], [0, 1, 0], [0, 1, 0]);
    }
  });
/** The evidence. As long as a forearm, which is how it gets carried. */
export const evidence = () => build((b) => { b.use(BRASS).lathe([[-0.3, 0.09], [-0.27, 0.12], [0.27, 0.12], [0.3, 0.09]], 16).use(YELLOW).lathe([[-0.03, 0.123], [0.03, 0.123]], 16, true, false); });
export const woodtoken = () => build((b) => { b.use(tint(SKIN.wood, 1.35)).lathe([[-0.012, 0.1], [0.012, 0.1]], 24, false).use(SKIN.charcoal).lathe([[0.012, 0.055], [0.0135, 0.055]], 20, true).use(tint(SKIN.wood, 1.35)).lathe([[0.0135, 0.04], [0.0145, 0.04]], 20, true); });
/** The iron grating under the water, hinged along its foot. */
export const poolgrate = () =>
  build((b) => {
    b.use({ ...SKIN.iron, c: [0.3, 0.33, 0.3] });
    for (let i = 0; i <= 47; i++) b.box([-11.75 + i * 0.5, 0.75, 0], 0.05, 1.5, 0.05, 0.008);
    for (const y of [0.05, 0.78, 1.47]) b.box([0, y, 0], 23.6, 0.08, 0.09, 0.012);
  });
/** The door across the way out. It goes up. */
export const pressuredoor = () =>
  build((b) => {
    b.use({ ...PAINT, c: [0.5, 0.5, 0.47] }).box([0, 2, 0], 6, 4, 0.34, 0.06).use(SKIN.iron);
    for (const y of [0.5, 2, 3.5]) b.box([0, y, 0.2], 5.8, 0.2, 0.1, 0.03);
    b.use(YELLOW);
    for (let i = 0; i < 9; i++) b.box([-2.6 + i * 0.65, 0.16, 0.19], 0.26, 0.24, 0.03, 0.005, turnZ(0.6));
    b.use(RED).tube(Array.from({ length: 25 }, (_, i): V3 => { const a = (i / 24) * 6.283; return [Math.sin(a) * 0.5, 2 + Math.cos(a) * 0.5, 0.36]; }), 0.045, 8, false);
  });
/** One berth lock: a block bolted down, and a long handle (bone 1) with the pin on it. */
export const berthlock = () =>
  build((b) => {
    b.use({ ...SKIN.iron, c: [0.3, 0.3, 0.3] }, 0).box([0, 0.3, 0], 1.1, 0.6, 1.3, 0.08).box([0, 0.75, -0.3], 0.3, 0.5, 0.5, 0.05).use(YELLOW, 0).box([0, 0.61, 0.4], 1.12, 0.04, 0.3, 0.01);
    b.use(SKIN.steel, 0).tube([[0, 0.7, -0.4], [0, 0.6, -8.4]], 0.09, 8);
    b.use(RED, 1).tube([[0, 0, 0], [0, 1.0, 0]], 0.045, 8).use(AMBER, 1).ball([0, 1.05, 0], 0.09, 10);
  });
export const trolley = () =>
  build((b) => {
    b.use(YELLOW).box([0, 0.42, 0], 0.8, 0.07, 1.5, 0.02).use(SKIN.iron).tube([[-0.36, 0.45, 0.74], [-0.36, 1.05, 0.92], [0.36, 1.05, 0.92], [0.36, 0.45, 0.74]], 0.028, 7);
    for (const x of [-0.36, 0.36]) for (const z of [-0.55, 0.55]) b.at([x, 0.19, z], turnZ(Math.PI / 2), () => b.lathe([[-0.05, 0.19], [0.05, 0.19]], 14));
    b.use(RED).box([0, 0.62, -0.4], 0.5, 0.34, 0.4, 0.03).use(WHITE).box([0, 0.62, -0.19], 0.24, 0.07, 0.02, 0.003).box([0, 0.62, -0.19], 0.07, 0.24, 0.02, 0.003);
  });
/** A stamped receipt, with the thumbs that stand behind it. */
const paper = (n: number) => () =>
  build((b) => {
    b.use(SKIN.ivory).box([0, 0, 0], 0.15, 0.002, 0.2, 0.0004).use({ ...SKIN.crimson, c: [0.42, 0.08, 0.06] });
    for (let i = 0; i < n; i++) b.at([n === 1 ? 0.03 : -0.045 + (i % 3) * 0.045, 0.0015, n === 1 ? 0.05 : 0.02 + Math.floor(i / 3) * 0.05], turnY(0.3 * (i % 3) - 0.3), () => b.lathe([[0, 0.014], [0.0006, 0.014]], 10));
    b.use(SKIN.charcoal);
    for (let i = 0; i < 4; i++) pane(b, [0, 0.0016, -0.075 + i * 0.02], [0.055 - (i % 2) * 0.012, 0, 0], [0, 0, 0.0022], [0, 1, 0]);
  });
export const receipt6 = paper(6), receipt1 = paper(1);
/** Light thrown up by moving water: a net of bright lines a few metres across. Faces up. */
const net = (seed: number) => () =>
  build((b) => {
    const r = rand(seed), n = 13, P: V3[][] = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j): V3 => [(i / n - 0.5) * 7 + (r() - 0.5) * 0.62, 0, (j / n - 0.5) * 7 + (r() - 0.5) * 0.62]));
    b.use({ ...LIGHT, glow: 0.7 });
    const line = (p: V3, q: V3) => { const dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz) || 1, k = 0.012 + r() * 0.016, nx = (-dz / l) * k, nz = (dx / l) * k; b.quad([p[0] - nx, 0, p[2] - nz], [p[0] + nx, 0, p[2] + nz], [q[0] + nx * 0.4, 0, q[2] + nz * 0.4], [q[0] - nx * 0.4, 0, q[2] - nz * 0.4], [0, 1, 0]); };
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      if (Math.hypot(P[i][j][0], P[i][j][2]) > 3.6) continue;
      if (i < n && r() < 0.8) line(P[i][j], P[i + 1][j]);
      if (j < n && r() < 0.8) line(P[i][j], P[i][j + 1]);
    }
  });
export const waternet0 = net(5), waternet1 = net(23);

// ——— the Heron, coming apart ———
/** What divides the pilot from everybody else: the frame that was always there. The way through is in the middle. */
export const bulkhead = () =>
  build((b) => {
    b.use(LINER);
    for (const s of [-1, 1]) b.box([s * 1.75, 1.45, 0], 1.9, 2.9, 0.16, 0.03);
    b.box([0, 2.62, 0], 1.7, 0.6, 0.16, 0.03).use(YELLOW);
    for (const s of [-1, 1]) b.box([s * 0.79, 1.2, 0.09], 0.05, 2.3, 0.02, 0.005);
    b.use(SKIN.iron).box([-1.6, 1.25, 0.12], 1.5, 0.06, 0.06, 0.01).box([-1.6, 2.2, 0.12], 1.5, 0.06, 0.06, 0.01);
  });
/** The pressure door: a slab with a pane in it the size of two hands. */
export const cabindoor = () =>
  build((b) => {
    b.use(PAINT).box([0, 0.6, 0], 1.62, 1.2, 0.1, 0.03).box([0, 2.12, 0], 1.62, 0.5, 0.1, 0.03);
    for (const s of [-1, 1]) b.box([s * 0.61, 1.54, 0], 0.4, 0.7, 0.1, 0.03);
    b.use(SKIN.iron).box([0, 1.2, 0.06], 0.9, 0.05, 0.04, 0.01).box([0, 1.88, 0.06], 0.9, 0.05, 0.04, 0.01);
    for (const s of [-1, 1]) b.box([s * 0.42, 1.54, 0.06], 0.05, 0.7, 0.04, 0.01);
    b.use(RED).box([0, 0.9, 0.06], 0.5, 0.07, 0.03, 0.01);
    b.use({ ...SKIN.sea, c: [0.55, 0.62, 0.62], glow: 0.3 }).quad([-0.3, 1.24, 0.03], [-0.26, 1.24, 0.03], [0.02, 1.84, 0.03], [-0.02, 1.84, 0.03], [0, 0, 1]);
  });
/** The rock they roll behind: a needle a hundred and sixty metres tall. */
export const rockneedle = () =>
  build((b) => {
    const r = rand(91), ring = (y: number, w: number): V3[] => Array.from({ length: 11 }, (_, i) => { const a = (i / 11) * 6.283, q = w * (0.8 + r() * 0.4); return [Math.sin(a) * q + (y / 160) * 9, y, Math.cos(a) * q]; });
    b.use({ ...SKIN.bareRock, c: [0.42, 0.29, 0.2] }).loft([ring(-90, 46), ring(-30, 30), ring(20, 24), ring(60, 18), ring(100, 15), ring(130, 9), ring(158, 3)], { flat: true });
  });
/** A white panel, bent along the line it tore. */
export const whitepanel = () => build((b) => { b.use(WHITE).box([0, 0, 0], 1.5, 0.05, 1.2, 0.02).box([0.95, 0.16, 0], 0.5, 0.05, 1.2, 0.02, turnZ(0.7)).use(SKIN.iron).box([-0.76, 0, 0], 0.06, 0.08, 1.1, 0.01); });
export const warnlight = () => build((b) => { b.use(SKIN.iron).box([0, 0.03, 0], 0.2, 0.05, 0.1, 0.012).use({ ...RED, c: [1, 0.24, 0.07], glow: 3.4 }).box([0, -0.01, 0], 0.16, 0.05, 0.07, 0.012); });
/** A buckle on a strap that is not holding anything. Hangs from its own top. */
export const buckle = () => build((b) => { b.use(SKIN.umber).box([0, -0.13, 0], 0.045, 0.26, 0.008, 0.002).use(SKIN.steel).box([0, -0.29, 0], 0.075, 0.012, 0.014, 0.003).box([0, -0.35, 0], 0.075, 0.012, 0.014, 0.003).box([-0.034, -0.32, 0], 0.012, 0.07, 0.014, 0.003).box([0.034, -0.32, 0], 0.012, 0.07, 0.014, 0.003); });
/** The case the sword travels in; its clasp is bone 1. */
export const swordcase = () =>
  build((b) => {
    b.use({ ...SKIN.leather, c: [0.12, 0.09, 0.08] }, 0).box([0, 0, 0], 0.26, 0.16, 1.24, 0.03).use(SKIN.oldGold, 0);
    for (const z of [-0.6, 0.6]) b.box([0, 0, z], 0.275, 0.175, 0.05, 0.01);
    b.box([0, 0.03, 0], 0.27, 0.012, 1.2, 0.003);
    b.use(SKIN.gold, 1).box([0, 0.045, 0.012], 0.07, 0.1, 0.02, 0.005).use(SKIN.crimson, 1).box([0, 0.075, 0.024], 0.03, 0.03, 0.006, 0.002);
  });
/** The brake's own amber knob, on another lever. */
export const amberknob = () => build((b) => b.use({ ...AMBER, glow: 2.4 }).ball([0, 0, 0], 0.062, 12));

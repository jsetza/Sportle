/**
 * SUNBOUND, Reenacted: the models of the battle over Stormspire: the gun keeps of the city, a
 * siege ship in two halves, and the weapons that open on the tower's sides. Numbers come from
 * src/shared/sunboundbarrage.ts and sunboundspire.ts.
 */
import { lerp, type V3 } from "../shared/sunbound.ts";
import { siege } from "./sunboundfleetmesh.ts";
import { SKIN, build, rand, tint, turnX, turnY, turnZ, type Builder, type Skin } from "./sunboundmesh.ts";
import { AMBER, BASALT, DARKWIN, PALEWALL, PIER } from "./sunboundorriskit.ts";

const TAU = Math.PI * 2;
const STONE: Skin = { ...PIER, c: [0.3, 0.31, 0.315] }, DARK: Skin = { ...BASALT, c: [0.12, 0.125, 0.132] }, CAP: Skin = { ...PALEWALL, c: [0.46, 0.47, 0.46] },
  CHAR: Skin = { ...SKIN.black, c: [0.035, 0.032, 0.03], rough: 0.9, metal: 0 }, HOT: Skin = { ...SKIN.ember, c: [1, 0.42, 0.12], glow: 5 },
  SHELL: Skin = { ...SKIN.black, c: [0.06, 0.066, 0.074], rough: 0.28, metal: 0.35 }, RIB: Skin = { ...SHELL, c: [0.11, 0.118, 0.128] };

/** Where a keep comes apart: the tops of its foot, its waist and its crown, of a keep a hundred metres high. */
export const KEEP = [44, 72, 92] as const;
const sq = (y: number, w: number, d: number, k = 0.22): V3[] => { const a = w * (1 - k), c = d * (1 - k); return [[-w, y, -c], [-a, y, -d], [a, y, -d], [w, y, -c], [w, y, c], [a, y, d], [-a, y, d], [-w, y, c]]; };
const windows = (b: Builder, r: () => number, bone: number, y0: number, y1: number, w: number, d: number, n: number) => {
  for (let i = 0; i < n; i++) {
    const s = i % 4, u = (r() - 0.5) * 1.4, y = lerp(y0, y1, r());
    b.use(r() < 0.6 ? { ...AMBER, glow: 1.8 + r() * 1.6 } : DARKWIN, bone).box(s < 2 ? [u * w * 0.75, y, (s ? 1 : -1) * (d + 0.1)] : [(s === 2 ? 1 : -1) * (w + 0.1), y, u * d * 0.75], s < 2 ? 0.8 : 0.3, 1.6, s < 2 ? 0.3 : 0.8, 0);
  }
};
/** Broken masonry round the top of something that has lost what stood on it: fire shows between the teeth. */
const broken = (b: Builder, r: () => number, bone: number, y: number, w: number, d: number, up = 1) => {
  b.use(CHAR, bone).box([0, y - 0.8 * up, 0], w * 1.8, 1.4, d * 1.8, 0.1);
  for (let i = 0; i < 22; i++) { const a = (i / 22) * TAU, h = 1 + r() * 6; b.use(i % 3 ? CHAR : STONE, bone).box([Math.cos(a) * w * 0.86, y + up * h * 0.36, Math.sin(a) * d * 0.86], 2.4 + r() * 2.4, h, 2 + r() * 2, 0.1, turnY(-a)); }
  for (let i = 0; i < 9; i++) b.use(HOT, bone).box([(r() - 0.5) * w * 1.3, y + up * 0.5, (r() - 0.5) * d * 1.3], 1 + r() * 2.6, 0.7, 1 + r() * 2, 0.1, turnY(r() * 3));
};
/** A gun keep, a hundred metres high. Bones: 0 its foot, 1 its waist, 2 its crown, 3 the guns on it (about y = 96, pointing -z). */
export const gunkeep = () => build((b) => {
  const r = rand(4100), [a, m, c] = KEEP;
  b.use(STONE, 0).loft([sq(-14, 19, 19), sq(6, 17.6, 17.6), sq(a, 13.6, 13.6)], { flat: true, caps: [false, true] });
  b.use(DARK, 0);
  for (const s of [-1, 1]) for (const t of [-1, 1]) b.loft([[-14, 5], [20, 4], [a - 5, 2]].map(([y, w]) => { const q = lerp(18.6, 13.4, (y + 14) / (a + 14)); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [s * q + u * w * 0.5, y, t * q + v * w * 0.5] as V3); }), { flat: true, caps: true });
  windows(b, r, 0, 10, a - 4, 16, 16, 40);
  broken(b, r, 0, a + 0.2, 13, 13);
  b.use(STONE, 1).loft([sq(a, 13.8, 13.8), sq(m, 11.8, 11.8)], { flat: true, caps: true });
  b.use(CAP, 1).loft([sq(a + 0.4, 14.8, 14.8), sq(a + 2.4, 15, 15), sq(a + 3.2, 13.7, 13.7)], { flat: true, caps: true });
  windows(b, r, 1, a + 5, m - 3, 13, 13, 26);
  for (let i = 0; i < 4; i++) b.use(DARK, 1).at([0, 0, 0], turnY((i / 4) * TAU), () => b.box([0, (a + m) / 2 + 1, -13], 3, m - a - 4, 1.6, 0.2));
  // The crown leans out over everything, with a gallery of slits under it.
  b.use(DARK, 2).loft([sq(m, 11.8, 11.8), sq(m + 6, 17, 17), sq(m + 13, 18, 18), sq(c, 15, 15)], { flat: true, caps: true });
  b.use({ ...AMBER, glow: 3 }, 2);
  for (let i = 0; i < 4; i++) b.at([0, 0, 0], turnY((i / 4) * TAU), () => { for (let j = -3; j <= 3; j++) b.box([j * 3.6, m + 9.6, -17.7], 1.8, 1.1, 0.5, 0); });
  for (const s of [-1, 1]) b.use(CAP, 2).box([s * 12.4, c + 3, 11], 2.4, 7, 2.4, 0.3);
  b.use(SKIN.iron, 2).tube([[0, c, 12], [0, c + 24, 12]], 0.4, 6);
  // Two long barrels on a drum.
  b.use(RIB, 3).at([0, c + 2.6, 0], null, () => b.lathe([[-2.6, 8], [1, 8], [2.6, 6.2]], 20, true));
  for (const s of [-1, 1]) b.use(SHELL, 3).tube([[s * 3, c + 5, 5], [s * 3, c + 12, -26]], 1.35, 10).tube([[s * 3, c + 11.2, -22.4], [s * 3, c + 12.1, -26.4]], 1.9, 10);
  b.use(RIB, 3).box([0, c + 5.6, 2], 11, 5, 8, 0.6);
});
/** What was cut: everything on one side of a flat cut across her, closed with burning decks. `half` 0 is the nose. */
export const siegehalf = (half: number) => build((b) => {
  siege(b);
  const W = 14, src = b.out, out: number[] = [], in0 = (z: number) => (half ? z >= 0 : z <= 0);
  for (let i = 0; i < src.length; i += W * 3) {
    // Each triangle is cut where it crosses the line, with everything that belongs to its corners.
    const poly: number[][] = [];
    for (let k = 0; k < 3; k++) {
      const p = src.slice(i + k * W, i + (k + 1) * W), q = src.slice(i + ((k + 1) % 3) * W, i + ((k + 1) % 3 + 1) * W);
      if (in0(p[2])) poly.push(p);
      if (in0(p[2]) !== in0(q[2])) { const u = p[2] / (p[2] - q[2]); poly.push(p.map((v, n) => (n > 9 ? v : lerp(v, q[n], u)))); }
    }
    for (let k = 1; k + 1 < poly.length; k++) out.push(...poly[0], ...poly[k], ...poly[k + 1]);
  }
  b.out = out;
  const r = rand(500 + half), s = half ? -1 : 1;
  b.use(CHAR).box([0, 17, -s * 1.2], 62, 21, 1.4, 0);
  for (let d = 0; d < 6; d++) {
    const y = 8 + d * 3.7, w = 60 - Math.abs(d - 2) * 4;
    b.use(CHAR).box([0, y, s * 0.4], w, 0.6, 4, 0);
    for (let i = 0; i < 9; i++) if (r() < 0.62) b.use({ ...HOT, glow: 3 + r() * 5 }).box([(r() - 0.5) * w * 0.94, y + 1.7, -s * 0.2], 2 + r() * 6, 2.4, 0.8, 0);
  }
  // Ribs and girders that didn't break where the rest did.
  for (let i = 0; i < 34; i++) { const x = (r() - 0.5) * 66, y = 6 + r() * 24, l = 2 + r() * 11; b.use(i % 4 ? CHAR : SKIN.iron).box([x, y, s * l * 0.45], 0.5 + r() * 0.9, 0.5 + r() * 0.9, l, 0, turnX((r() - 0.5) * 0.7)); }
});
/** A rack of rockets on the tower's shoulder, facing +z, hinged at its back edge. Bones: 0 the frame, 1 its upper lid, 2 its lower. */
export const spirerack = () => build((b) => {
  b.use(RIB, 0).box([0, 0, 0], 7.4, 5.4, 3, 0.3).use(SHELL, 0).box([0, 0, -2.4], 3.4, 3.4, 3, 0.3);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) b.at([(i - 1.5) * 1.7, (j - 1) * 1.6, 1.5], turnX(Math.PI / 2), () => { b.use(CHAR, 0).lathe([[0, 0.62], [0.14, 0.62]], 10, true); b.use(HOT, 0).lathe([[0.16, 0.34], [0.5, 0.02]], 8, false, false); });
  b.use(SHELL, 1).box([0, 1.4, 1.9], 7.8, 2.9, 0.5, 0.1).use(SHELL, 2).box([0, -1.4, 1.9], 7.8, 2.9, 0.5, 0.1);
});
/** Three long horns round the upper eye that open as the beam is gathered. One horn, along +z from its hinge. */
export const spirehorn = () => build((b) => {
  b.use(RIB).loft([[0, 0.9], [4, 0.75], [9, 0.36], [12, 0.05]].map(([z, w]) => { const y = 0.9 * Math.sin((z / 12) * 2.2); return [[-w, y - w * 0.5, z], [w, y - w * 0.5, z], [w * 0.4, y + w, z], [-w * 0.4, y + w, z]] as V3[]; }), { flat: true, caps: true });
  b.use({ ...AMBER, glow: 6 });
  for (let i = 1; i < 6; i++) b.box([0, 0.9 * Math.sin(((i * 1.7) / 12) * 2.2) - 0.62 + i * 0.05, i * 1.7], 0.3, 0.12, 0.9, 0);
});
/** A pair of quick guns on a drum, on the tower's collars: they point along +z. */
export const spireflak = () => build((b) => {
  b.use(RIB).lathe([[-0.8, 1.5], [0.5, 1.5], [0.9, 1]], 12, true).box([0, 1, 0], 2.2, 1.5, 2, 0.2);
  for (const s of [-1, 1]) b.use(SHELL).tube([[s * 0.6, 1.2, 0.4], [s * 0.6, 1.2, 5.6]], 0.2, 7);
  b.use(SHELL).box([0, 1.2, -1.4], 1.2, 1, 1, 0.1, turnZ(0.2));
});

/**
 * SUNBOUND: what is left where something went off, as models: pieces of stone and hull that are
 * thrown, the hole and the thrown-out earth round it, ground a ray has melted, a transport burnt
 * down to her floor, and the low walls on the beach whole and broken. Sizes that can be walked
 * into come from the shared tables.
 */
import { lerp, type V3 } from "../shared/sunbound.ts";
import { WRECK_HIGH } from "../shared/sunboundfleet.ts";
import { TOOTH } from "../shared/sunboundwrath.ts";
import { hull } from "./sunboundfleetmesh.ts";
import { KIND, SKIN, build, rand, turnX, turnY, turnZ, type Skin } from "./sunboundmesh.ts";
import { BASALT, PIER } from "./sunboundorriskit.ts";

const TAU = Math.PI * 2;
const CHAR: Skin = { ...SKIN.black, c: [0.03, 0.028, 0.027], rough: 0.95, metal: 0 }, STONE: Skin = { ...PIER, c: [0.3, 0.3, 0.3], kind: KIND.rock }, EARTH: Skin = { ...BASALT, c: [0.045, 0.043, 0.042], rough: 1 },
  HOT: Skin = { ...SKIN.ember, c: [1, 0.36, 0.08], glow: 6 }, STEEL: Skin = { ...SKIN.iron, c: [0.16, 0.16, 0.165], rough: 0.45 };

/** A thrown piece, about a metre: "0" to "2" stone, "3" and "4" plate torn off something, "5" a bent girder. */
export const chunk = (k: number) => build((b) => {
  const r = rand(300 + k * 7);
  if (k < 3) {
    const ring = (y: number, w: number): V3[] => Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * TAU + 0.4 * r(), q = w * (0.7 + 0.5 * r()); return [Math.cos(a) * q, y + (r() - 0.5) * 0.16, Math.sin(a) * q * (0.7 + 0.2 * k)] as V3; });
    b.use(k === 1 ? EARTH : STONE);
    // Broken, not cut: big faces, and small ones where the corners went.
    const n = 9, lump = (y: number, w: number): V3[] => ring(y, w).flatMap((p, i, l) => { const q = l[(i + 1) % l.length], u = 0.35 + 0.3 * r(), m = 0.93 + 0.12 * r(); return i % 2 ? [p] : [p, [lerp(p[0], q[0], u) * m, lerp(p[1], q[1], u), lerp(p[2], q[2], u) * m] as V3]; }).slice(0, n);
    b.loft([lump(-0.44, 0.17), lump(-0.33, 0.37), lump(-0.08, 0.5), lump(0.16, 0.47), lump(0.34, 0.33), lump(0.45, 0.14)], { flat: true, caps: true });
  } else if (k < 5) {
    b.use(k === 3 ? CHAR : STEEL).loft([-0.7, -0.2, 0.3, 0.75].map((x, i) => { const w = 0.5 - 0.16 * Math.abs(i - 1.4) + 0.1 * r(), y = 0.16 * Math.sin(i * 1.3); return [[x, y - 0.03, -w], [x, y + 0.03, -w], [x + 0.1 * r(), y + 0.05, w], [x, y - 0.03, w]] as V3[]; }), { flat: true, caps: true });
    b.use({ ...HOT, glow: 2.4 }).box([0.74, 0.1, 0], 0.05, 0.05, 0.6, 0);
  } else b.use(STEEL).box([0, 0, 0], 2.2, 0.16, 0.12, 0.02, turnZ(0.1)).box([0.9, 0.22, 0], 0.9, 0.14, 0.1, 0.02, turnZ(0.6)).box([-0.6, 0, 0], 0.1, 0.5, 0.34, 0.02);
});
/** A hole about a metre across, laid on the ground: black middle, broken rim, streaks of what was thrown out. "0" to "2". */
export const blasthole = (k: number) => build((b) => {
  const r = rand(700 + k * 13), n = 26, edge = Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, q = 0.86 + 0.22 * r(); return [Math.cos(a) * q, 0.012 + 0.05 * r(), Math.sin(a) * q] as V3; });
  b.use(EARTH);
  // Streaks lie flat; the bowl's sides fall away from the rim to a floor that only looks deep.
  for (let i = 0; i < 30; i++) { const a = r() * TAU, l = 1.25 + r() * 1.1, w = 0.035 + r() * 0.07, c = Math.cos(a), s = Math.sin(a); b.tri([c * 0.85 - s * w, 0.02, s * 0.85 + c * w], [c * l, 0.012, s * l], [c * 0.85 + s * w, 0.02, s * 0.85 - c * w]); }
  for (let i = 0; i < n; i++) { const p = edge[i], q = edge[(i + 1) % n], m = (v: V3, w: number, y: number): V3 => [v[0] * w, y, v[2] * w]; b.use(EARTH).quad(q, p, m(p, 1.3, 0.004), m(q, 1.3, 0.004)); b.use(CHAR).quad(p, q, m(q, 0.62, 0.016), m(p, 0.62, 0.016)); b.tri(m(p, 0.62, 0.016), m(q, 0.62, 0.016), [0, 0.012, 0]); }
  for (let i = 0; i < 24; i++) { const a = r() * TAU, q = 0.8 + r() * 0.42, w = 0.05 + r() * 0.13; b.use(i % 3 ? EARTH : STONE).box([Math.cos(a) * q, 0.03, Math.sin(a) * q], w, w * 0.7, w * (0.6 + r()), 0.01, turnY(r() * 3)); }
  for (let i = 0; i < 9; i++) { const a = r() * TAU, q = r() * 0.55, w = 0.05 + r() * 0.12; b.use({ ...HOT, glow: 1.5 + 2 * r() }).box([Math.cos(a) * q, 0.022, Math.sin(a) * q], w, 0.018, w * 0.5, 0, turnY(r() * 3)); }
});
/** What one shot leaves, about a metre across: soot with ragged edges, stone broken to its paler inside in a few places, cracks running out of a small black pit, and for a moment something hot in it. */
export const pock = () => build((b) => {
  const r = rand(91), n = 13;
  const blot = (skin: Skin, w: number, wild: number, y: number, x = 0, z = 0) => {
    const e = Array.from({ length: n }, (_, i) => { const a = ((i + 0.35 * r()) / n) * TAU, q = w * (1 - wild + 2 * wild * r()); return [x + Math.cos(a) * q, y, z + Math.sin(a) * q] as V3; });
    b.use(skin);
    for (let i = 0; i < n; i++) b.tri([x, y, z], e[(i + 1) % n], e[i]);
  };
  blot({ ...CHAR, c: [0.13, 0.125, 0.12] }, 0.4, 0.34, 0.008);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + r(), q = 0.24 + 0.12 * r(); blot({ ...STONE, c: [0.46, 0.45, 0.43], rough: 1 }, 0.1 + 0.05 * r(), 0.3, 0.012 + i * 0.001, Math.cos(a) * q, Math.sin(a) * q); }
  b.use({ ...CHAR, c: [0.03, 0.03, 0.03] });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + r() * 0.7, l = 0.3 + 0.36 * r(), bend = (r() - 0.5) * 0.5, w = 0.008, m: V3 = [Math.cos(a) * l * 0.55, 0.019, Math.sin(a) * l * 0.55], e: V3 = [Math.cos(a + bend) * l, 0.019, Math.sin(a + bend) * l], side: V3 = [-Math.sin(a) * w, 0, Math.cos(a) * w];
    const p = (o: V3, k: number): V3 => [o[0] + side[0] * k, o[1], o[2] + side[2] * k];
    b.quad(p([0, 0.019, 0], 1.6), p(m, 1), p(m, -1), p([0, 0.019, 0], -1.6));
    b.tri(p(m, 1), e, p(m, -1));
  }
  blot({ ...CHAR, c: [0.022, 0.02, 0.02] }, 0.17, 0.26, 0.022);
  blot(HOT, 0.075, 0.4, 0.028);
});
/** A length of ground turned to glass, about a metre and a half along z: what glows of it, and the black it leaves. */
export const melt = () => build((b) => {
  const r = rand(55), side = (s: number, w: number, y: number): V3[] => Array.from({ length: 7 }, (_, i) => [s * w * (0.8 + 0.4 * r()), y, lerp(-0.86, 0.86, i / 6)] as V3);
  const strip = (skin: Skin, w: number, y: number) => { const l = side(-1, w, y), q = side(1, w, y); b.use(skin); for (let i = 0; i < 6; i++) b.quad(q[i], l[i], l[i + 1], q[i + 1]); };
  strip(EARTH, 1.15, 0.014);
  strip(CHAR, 0.78, 0.024);
  strip({ ...HOT, c: [1, 0.44, 0.12] }, 0.34, 0.034);
  for (let i = 0; i < 9; i++) { const s = i % 2 ? 1 : -1, w = 0.08 + r() * 0.2; b.use(i % 3 ? CHAR : STONE).box([s * (0.6 + r() * 0.5), 0.05, (r() - 0.5) * 1.6], w, w * 0.8, w * 1.3, 0.01, turnY(r() * 3)); }
});
/** What is left of a transport: her floor and the lower half of her sides, torn along the top and burning along the tears. */
export const burnthull = () => {
  const src = hull("transport"), W = 14, out: number[] = [];
  const cut = (x: number, z: number) => WRECK_HIGH - 0.5 + 0.55 * Math.sin(x * 2.1 + z * 0.9) * Math.sin(z * 1.7) + 0.5 * Math.sin(z * 0.45);
  for (let i = 0; i < src.length; i += W * 3) {
    const poly: number[][] = [];
    for (let k = 0; k < 3; k++) {
      const p = Array.from(src.slice(i + k * W, i + (k + 1) * W)), q = Array.from(src.slice(i + ((k + 1) % 3) * W, i + ((k + 1) % 3 + 1) * W)), a = cut(p[0], p[2]) - p[1], c = cut(q[0], q[2]) - q[1];
      if (a >= 0) poly.push(p);
      if (a >= 0 !== c >= 0) { const u = a / (a - c); poly.push(p.map((v, n) => (n > 9 ? v : lerp(v, q[n], u)))); }
    }
    for (let k = 1; k + 1 < poly.length; k++) for (const v of [poly[0], poly[k], poly[k + 1]]) { const w = [...v]; w[6] *= 0.16; w[7] *= 0.15; w[8] *= 0.15; out.push(...w); }
  }
  const more = build((b) => {
    const r = rand(88);
    b.use(CHAR).box([0, 0.75, 0], 5.6, 0.3, 20, 0.05);
    for (let i = 0; i < 26; i++) { const s = i % 2 ? 1 : -1, z = lerp(-10, 10, r()), h = 0.8 + r() * 2; b.use(i % 4 ? CHAR : STEEL).box([s * (2.6 + r() * 0.6), 1.4 + h * 0.4, z], 0.14, h, 0.3 + r() * 0.5, 0.02, turnX((r() - 0.5) * 0.9)); }
    for (let i = 0; i < 16; i++) b.use({ ...HOT, glow: 2.5 + r() * 4 }).box([(r() - 0.5) * 4.6, 0.96, (r() - 0.5) * 18], 0.4 + r() * 1.2, 0.14, 0.3 + r() * 1.4, 0, turnY(r() * 3));
    for (let i = 0; i < 14; i++) b.use(i % 2 ? CHAR : STONE).box([(r() - 0.5) * 4.8, 1.1 + r() * 0.3, (r() - 0.5) * 18], 0.5 + r() * 1.4, 0.3 + r() * 0.8, 0.5 + r() * 1.4, 0.05, turnY(r() * 3));
  });
  const all = new Float32Array(out.length + more.length);
  all.set(out);
  all.set(more, out.length);
  return all;
};
/** A length of low wall: whole, or what a sun leaves of it. Its middle on the ground, along x. */
export const beachwall = (k: string) => build((b) => {
  const r = rand(31), { w, d, h, rest } = TOOTH;
  if (k === "whole") {
    b.use(STONE).box([0, h * 0.2, 0], w, h * 0.4 + 0.6, d, 0.05).use({ ...STONE, c: [0.2, 0.205, 0.21] }).box([0, h * 0.68, 0], w * 0.97, h * 0.6, d * 0.76, 0.08).use(BASALT).box([0, h - 0.07, 0], w, 0.16, d * 0.92, 0.04);
    for (let i = 0; i < 5; i++) b.use(CHAR).box([(i - 2) * w * 0.2, h * 0.66, d * 0.385], 0.05, h * 0.5, 0.02, 0);
    for (let i = 0; i < 4; i++) b.use(SKIN.iron).tube([[(i - 1.5) * 0.9, h - 0.02, 0], [(i - 1.5) * 0.9, h + 0.32, 0.1]], 0.025, 5);
  } else {
    for (let i = 0; i < 17; i++) { const q = 0.35 + r() * 0.6; b.use(i % 3 ? STONE : BASALT).box([(r() - 0.5) * w, rest * 0.3 * r(), (r() - 0.5) * d * 1.1], q, q * 0.8, q * (0.7 + r() * 0.6), 0.05, turnY(r() * 3)); }
    b.use(STONE).box([-w * 0.42, rest * 0.4, 0], 0.5, rest * 1.2, d * 0.8, 0.06, turnZ(0.16)).box([w * 0.44, rest * 0.32, 0], 0.4, rest, d * 0.7, 0.06, turnZ(-0.2));
    for (let i = 0; i < 5; i++) b.use(SKIN.iron).tube([[(r() - 0.5) * w, 0.2, 0], [(r() - 0.5) * w, rest + 0.3 * r(), 0.3 * (r() - 0.5)]], 0.025, 5);
  }
});

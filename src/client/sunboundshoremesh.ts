/**
 * SUNBOUND, Reenacted: Breakwater Port and its country as models. The ground is `landAt`, the same
 * numbers the server walks people on; walls and stairs stand where the tables in sunboundshore.ts
 * say they do. Everything is wet, black or pale, so an army of either side reads against it.
 */
import { clamp, lerp, smooth, type V3 } from "../shared/sunbound.ts";
import { CITIES, CLIMB, CROWN, HIGH, HOMES, PORT, ROCKS, SHORE, STALLS, cliffZ, landAt } from "../shared/sunboundshore.ts";
import { SKIN, build, rand, tint, turnX, turnY, turnZ, type Builder, type Skin } from "./sunboundmesh.ts";
import { AMBER, DARKWIN, RED, WHITE, YELLOW, block, pane } from "./sunboundorriskit.ts";

export const BASALT: Skin = { ...SKIN.black, c: [0.1, 0.105, 0.11], rough: 0.42 },
  WET: Skin = { ...SKIN.bareRock, c: [0.125, 0.125, 0.125], rough: 0.38 },
  PIER: Skin = { ...SKIN.darkStone, c: [0.4, 0.42, 0.42], rough: 0.6 },
  PALEWALL: Skin = { ...SKIN.sandstone, c: [0.58, 0.6, 0.58], rough: 0.62 },
  RUSTY: Skin = { ...SKIN.hull, c: [0.36, 0.2, 0.13], metal: 0.4, rough: 0.75 },
  SAND: Skin = { ...SKIN.hull, c: [0.6, 0.52, 0.4], metal: 0.2, rough: 0.6 },
  SHINE: Skin = { ...AMBER, c: [1, 0.72, 0.4], glow: 2.6 },
  COOL: Skin = { ...AMBER, c: [0.72, 0.9, 1], glow: 2.2 };

// ——— the ground ———
/** Lines across the map, close together where somebody walks and far apart where nobody can. */
const lines = (marks: readonly (readonly [number, number])[], end: number) => {
  const out: number[] = [];
  marks.forEach(([from, step], i) => { const to = marks[i + 1]?.[0] ?? end; for (let v = from; v < to - step * 0.4; v += step) out.push(v); });
  out.push(end);
  return out;
};
/** The whole crescent, 2.2 km of it. No foot and no baked shade: it is the thing others stand on. */
/** The surface of the flats, in the shader's own numbering. */
const MUD = 14;
export const shoreland = () => {
  const xs = lines([[-1100, 24], [-860, 11], [-300, 7], [-128, 2.6], [30, 1.1], [48, 2.6], [140, 6], [250, 4], [372, 11], [860, 24]], 1100),
    zs = lines([[-620, 26], [-280, 12], [-126, 4], [-70, 2.3], [34, 1.5], [62, 2.3], [180, 8], [300, 26]], 700);
  const nx = xs.length, nz = zs.length, h = new Float32Array(nx * nz), n = new Float32Array(nx * nz * 3), c = new Float32Array(nx * nz * 4);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = xs[i], z = zs[j], k = j * nx + i, y = (h[k] = landAt(x, z)), e = 0.6,
      dx = landAt(x + e, z) - landAt(x - e, z), dz = landAt(x, z + e) - landAt(x, z - e), l = Math.hypot(dx, 2 * e, dz), up = (2 * e) / l;
    n.set([-dx / l, up, -dz / l], k * 3);
    // Wet sand by the water, stone where it is steep, and dark turf high up inland.
    const steep = 1 - smooth(0.55, 0.86, up), wet2 = 1 - smooth(0.2, 1.5, y), turf = smooth(-120, -260, z) + (x > 90 ? smooth(14, 18, y) * 0.8 : 0);
    const v = 0.9 + 0.2 * (Math.sin(x * 12.9898 + z * 78.233) * 43758.5453 % 1);
    const base: V3 = [lerp(0.17, 0.085, wet2), lerp(0.165, 0.09, wet2), lerp(0.155, 0.095, wet2)], g: V3 = [0.1, 0.115, 0.085], s: V3 = [0.13, 0.13, 0.135], t2 = clamp(turf, 0, 1) * (1 - steep);
    c.set([0, 1, 2].map((q) => lerp(lerp(base[q], g[q], t2), s[q], steep) * v).concat(lerp(lerp(0.62, 0.2, wet2), 0.62, Math.max(steep * 0.7, t2))), k * 4);
  }
  const out = new Float32Array((nx - 1) * (nz - 1) * 6 * 14);
  let o = 0;
  const put = (k: number, i: number, j: number) => { out[o++] = xs[i]; out[o++] = h[k]; out[o++] = zs[j]; for (let q = 0; q < 3; q++) out[o++] = n[k * 3 + q]; for (let q = 0; q < 3; q++) out[o++] = c[k * 4 + q]; out[o++] = c[k * 4 + 3]; out[o++] = 0; out[o++] = 0; out[o++] = c[k * 4 + 3] > 0.6 && n[k * 3 + 1] < 0.8 ? SKIN.bareRock.kind : MUD; out[o++] = 0; };
  for (let j = 0; j + 1 < nz; j++) for (let i = 0; i + 1 < nx; i++) {
    const a = j * nx + i;
    // Cut each square along the way that follows the ground better: edges of terraces stay straight.
    const one = Math.abs(h[a] - h[a + nx + 1]) <= Math.abs(h[a + 1] - h[a + nx]);
    for (const [q, u, w] of one ? [[a, i, j], [a + nx, i, j + 1], [a + nx + 1, i + 1, j + 1], [a, i, j], [a + nx + 1, i + 1, j + 1], [a + 1, i + 1, j]] : [[a, i, j], [a + nx, i, j + 1], [a + 1, i + 1, j], [a + 1, i + 1, j], [a + nx, i, j + 1], [a + nx + 1, i + 1, j + 1]]) put(q, u, w);
  }
  return out;
};
/** How far out from the crater's middle the six cities lie. */
export const RIM = 620;
/** The dead volcano inland and the six cities on its rim. Origin under High Orris, at the height of the sea. Bones 1–6 are the cities' lights, so each can change when it answers. */
export const crater = () => build((b) => {
  const r = rand(61), n = 72, rough = Array.from({ length: n }, () => r()), ring = (rad: number, y: number, k: number): V3[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, q = rad * (1 + (rough[(i * 7) % n] - 0.5) * k); return [Math.sin(a) * q, y + (rough[(i * 5 + 3) % n] - 0.5) * k * 90, -Math.cos(a) * q]; });
  b.use({ ...SKIN.bareRock, c: [0.1, 0.095, 0.095] });
  const rows = [ring(3400, -10, 0.1), ring(2300, 22, 0.1), ring(1300, 40, 0.12), ring(900, 62, 0.1), ring(700, 96, 0.05), ring(560, 104, 0.05), ring(470, 40, 0.08), ring(360, -90, 0.1), ring(230, -210, 0.1), ring(20, -240, 0)];
  // The south side is the shore's own ground: this one keeps under it.
  for (const g of rows) for (const p of g) { const w = smooth(880, 1000, p[2]); p[1] = lerp(p[1], -30, w); }
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < n; i++) { const k = (i + 1) % n; b.quad(rows[j][i], rows[j][k], rows[j + 1][k], rows[j + 1][i]); }
  // A thin line of old fire, half way down.
  b.use({ ...SKIN.ember, c: [1, 0.3, 0.07], glow: 2.6 });
  const f = ring(352, -84, 0.1), g = ring(344, -92, 0.1);
  for (let i = 0; i < n; i++) if (rough[i] > 0.24) b.quad(f[i], f[(i + 1) % n], g[(i + 1) % n], g[i], [0, 1, 0]);
  CITIES.forEach((city, k) => {
    // Breakwater is the port itself, by the sea.
    if (k === 5) return;
    const cx = Math.sin(city.a) * RIM, cz = -Math.cos(city.a) * RIM;
    for (let i = 0; i < 90; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * 105, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d * 0.7, w = 7 + r() * 13, h = 8 + r() * 34 * (1 - d / 130), y = 92 + r() * 6;
      b.use(tint(PIER, 0.55 + r() * 0.4), 0);
      block(b, x, y - 12, z, w, h + 12, w * (0.7 + r() * 0.6));
      b.use({ ...SHINE, glow: 2 + r() * 2 }, k + 1);
      for (let q = 0; q < 3; q++) { const s = Math.floor(r() * 4), o = w / 2 + 0.3, yy = y + 2 + r() * (h - 4), m = 0.8 + r() * 1.6; pane(b, s < 2 ? [x + (r() - 0.5) * w * 0.7, yy, z + (s ? o : -o)] : [x + (s > 2 ? o : -o), yy, z], s < 2 ? [m, 0, 0] : [0, 0, m], [0, 0.7, 0], s < 2 ? [0, 0, s ? 1 : -1] : [s > 2 ? 1 : -1, 0, 0]); }
      b.use({ ...SHINE, glow: 1.6 }, k + 1).quad([x - 1.6, y + h + 0.3, z - 1.6], [x + 1.6, y + h + 0.3, z - 1.6], [x + 1.6, y + h + 0.3, z + 1.6], [x - 1.6, y + h + 0.3, z + 1.6], [0, 1, 0]);
    }
  });
});
/** Where a city's middle is, from the middle of the shore; for its bell and its light. */
export const cityAt = (k: number): V3 => (k === 5 ? [0, 12, 10] : [CROWN.x + Math.sin(CITIES[k].a) * RIM, 110, CROWN.z - Math.cos(CITIES[k].a) * RIM]);
/** The sea as far as it goes: one flat sheet, dark, for looking down on from the air. */
export const farsea = () => build((b) => {
  b.use({ ...SKIN.water, c: [0.018, 0.034, 0.04], rough: 0.16 });
  const R = [0, 400, 1200, 3000, 7000, 16000];
  for (let j = 0; j + 1 < R.length; j++) for (let i = 0; i < 40; i++) { const p = (q: number, k: number): V3 => { const a = (k / 40) * Math.PI * 2; return [Math.cos(a) * q, 0, Math.sin(a) * q]; }; b.quad(p(R[j], i), p(R[j], i + 1), p(R[j + 1], i + 1), p(R[j + 1], i), [0, 1, 0]); }
});

// ——— the port ———
/** A wall of big wet stones: courses, buttresses, a lip along the top. */
function courses(b: Builder, r: () => number, x: number, z: number, w: number, d: number, y0: number, y1: number, s: Skin, butt = 5.5) {
  const along = w >= d, l = along ? w : d, t = along ? d : w, h = y1 - y0;
  b.use(tint(s, 0.62)).box([x, (y0 + y1) / 2, z], w - (along ? 0 : 0.24), h, d - (along ? 0.24 : 0), 0.05);
  const rowH = h > 9 ? 2.1 : 1.15, rows = Math.max(1, Math.round(h / rowH));
  for (let j = 0; j < rows; j++) for (let u = -l / 2 - (j % 2) * 1.4; u < l / 2 - 0.1;) {
    const a = Math.max(-l / 2, u), len = 2.2 + r() * 1.7, c = Math.min(l / 2, u + len);
    u += len;
    if (c - a < 0.2) continue;
    b.use(tint(s, 0.82 + r() * 0.36));
    const m = (a + c) / 2, y = y0 + ((j + 0.5) / rows) * h, q = t + (r() - 0.3) * 0.12;
    along ? b.box([x + m, y, z], c - a - 0.05, h / rows - 0.05, q, 0.06) : b.box([x, y, z + m], q, h / rows - 0.05, c - a - 0.05, 0.06);
  }
  b.use(tint(s, 1.12));
  along ? b.box([x, y1 + 0.14, z], w + 0.1, 0.3, d + 0.36, 0.06) : b.box([x, y1 + 0.14, z], w + 0.36, 0.3, d + 0.1, 0.06);
  if (butt) for (let u = -l / 2 + butt / 2; u < l / 2; u += butt) b.use(tint(s, 0.9)).loft([[y0, 0.55], [y1 - 0.5, 0.2]].map(([y, k]) => { const g = t / 2 + k, q = 0.55; return (along ? [[x + u - q, y, z - g], [x + u + q, y, z - g], [x + u + q, y, z + g], [x + u - q, y, z + g]] : [[x - g, y, z + u - q], [x + g, y, z + u - q], [x + g, y, z + u + q], [x - g, y, z + u + q]]) as V3[]; }), { flat: true });
}
/** Steps between two ramps' ends, with a rail wall each side. */
function flight(b: Builder, x: number, z0: number, z1: number, y0: number, y1: number, w: number, steps: boolean) {
  const n = Math.round(Math.abs(y1 - y0) / (steps ? 0.2 : 0.8));
  b.use(PIER);
  for (let i = 0; i < n; i++) { const k = (i + 0.5) / n, z = lerp(z0, z1, k), y = lerp(y0, y1, k); steps ? b.box([x, y - 0.28, z], w, 0.5, Math.abs(z1 - z0) / n + 0.04, 0.03) : b.box([x, y - 0.26, z], w, 0.5, Math.abs(z1 - z0) / n + 0.05, 0.02, turnX(Math.atan2(y1 - y0, -(z1 - z0)))); }
  if (!steps) for (const s of [-1.6, 1.6]) b.use(SKIN.steel).tube([[x + s, y0 + 0.06, z0], [x + s, y1 + 0.06, z1]], 0.07, 5);
}
const lampOn = (b: Builder, x: number, y: number, z: number, h = 4.4) => { b.use(SKIN.iron).tube([[x, y, z], [x, y + h, z], [x + 0.5, y + h + 0.3, z]], 0.07, 6); b.use(SHINE).box([x + 0.55, y + h + 0.16, z], 0.44, 0.2, 0.3, 0.05); };
/** Homes people went on living in: shut gates, a lit sill, water running off the roof. */
function housefront(b: Builder, r: () => number, x: number, z: number, w: number, d: number, y: number, h: number) {
  b.use(tint(PALEWALL, 0.6 + r() * 0.25)).box([x, y + h / 2 - 0.6, z], w, h + 1.2, d, 0.08);
  b.use(tint(PIER, 0.7)).box([x, y + h + 0.2, z], w + 0.7, 0.4, d + 0.7, 0.08).box([x, y + 3, z], w + 0.24, 0.2, d + 0.24, 0.04);
  for (const [sx, sz] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
    const across = sx ? d : w, o = (sx ? w : d) / 2, n = Math.floor(across / 2.5);
    for (let f = 0; f < 2; f++) for (let i = 0; i < n; i++) {
      const u = (i - (n - 1) / 2) * 2.4, door = !f && i === Math.floor(n / 2), at: V3 = [x + (sx ? sx * (o + 0.03) : u), y + (door ? 1.1 : 1.7 + f * 3), z + (sz ? sz * (o + 0.03) : u)], q = turnY(sx ? (sx * Math.PI) / 2 : sz > 0 ? 0 : Math.PI);
      b.at(at, q, () => {
        if (door) { b.use(RUSTY).box([0, 0, 0], 1.3, 2.2, 0.14, 0.02); b.use(SKIN.iron); for (let k = -2; k <= 2; k++) b.box([k * 0.26, 0, 0.1], 0.05, 2.3, 0.05, 0.01); return; }
        b.use(tint(PIER, 0.8)).box([0, -0.72, 0.1], 1.2, 0.12, 0.3, 0.02);
        b.use(r() < 0.3 ? { ...SHINE, glow: 1.3 } : DARKWIN).box([0, 0, 0], 0.86, 1.2, 0.05, 0.01);
        b.use(SKIN.wood).box([-0.24, 0, 0.05], 0.44, 1.24, 0.05, 0.01);
        if (r() < 0.6) b.box([0.24, 0, 0.05], 0.44, 1.24, 0.05, 0.01);
      });
    }
  }
  b.use(SKIN.iron).tube([[x + w / 2 + 0.1, y + h, z + d / 2 - 0.4], [x + w / 2 + 0.1, y, z + d / 2 - 0.4]], 0.07, 6).box([x, y + h + 0.9, z], 1.4, 1.2, 1.2, 0.06);
}
/** A hull under construction, hung from the yard's overhead line: sand-coloured, some plates still missing. */
export const slunghull = (k: string) => build((b) => {
  const r = rand(Number(k) * 13 + 5), n = 9, sec = (z: number, w: number, h: number): V3[] => Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return [Math.cos(a) * w, Math.sin(a) * h, z]; });
  const at = (i: number) => { const u = i / n; return sec(lerp(-9, 9, u), 2.7 * Math.sin(lerp(0.5, 2.7, u)) + 0.2, 1.9 * Math.sin(lerp(0.5, 2.75, u)) + 0.2); };
  for (let i = 0; i < n; i++) {
    const a = at(i), c = at(i + 1);
    b.use(SKIN.iron).tube([...c, c[0]], 0.07, 5);
    for (let j = 0; j < 12; j++) if (r() < 0.78) b.use(tint(SAND, 0.75 + r() * 0.45)).quad(a[j], a[(j + 1) % 12], c[(j + 1) % 12], c[j]), b.use(RUSTY).quad(a[j].map((v, q) => v * (q < 2 ? 0.95 : 1)) as V3, c[j].map((v, q) => v * (q < 2 ? 0.95 : 1)) as V3, c[(j + 1) % 12].map((v, q) => v * (q < 2 ? 0.95 : 1)) as V3, a[(j + 1) % 12].map((v, q) => v * (q < 2 ? 0.95 : 1)) as V3);
  }
  for (const z of [-5, 5]) for (const s of [-1, 1]) b.use(SKIN.iron).tube([[s * 2.2, 1, z], [s * 0.4, 5, z]], 0.05, 5);
  b.use(YELLOW).box([0, 5.1, 0], 1, 0.4, 12, 0.08);
});
/** Everything of the port that never moves. */
export function shoreDress(b: Builder) {
  const r = rand(145);
  // The arch: two basalt legs and what is left of the bow between them, leaning on each other.
  for (const s of [-1, 1]) b.use(BASALT).loft([[-2, 4.6, 4.8, 12], [5, 3.6, 4.1, 11.6], [11, 3.3, 3.6, 10.6], [15.5, 3, 3.2, 8.2], [18.6, 2.6, 3, 4.4], [19.6, 2.4, 2.8, s < 0 ? 0.4 : -0.4]].map(([y, w, d, x]) => Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * Math.PI * 2, k = 0.86 + r() * 0.26; return [s * x + Math.cos(a) * w * k, y + (r() - 0.5) * 0.7, PORT.arch.z + Math.sin(a) * d * k] as V3; })), { flat: true });
  for (let i = 0; i < 16; i++) { const s = i % 2 ? 1 : -1; b.use(tint(BASALT, 0.8 + r() * 0.5)).at([s * (16 + r() * 7), 0.2, PORT.arch.z + (r() - 0.5) * 14], turnY(r() * 3), () => b.ball([0, 0, 0], [0.8 + r() * 1.6, 0.6 + r(), 0.8 + r()], 7)); }
  // The foot of a ship that didn't make it: a leg as tall as a house, on its side.
  b.use(SKIN.darkHull).at([0, 1.6, 82], turnY(0.12), () => { b.at([0, 0, 0], turnZ(0.16), () => { b.box([0, 0, 0], 5.6, 3.4, 7.6, 0.5).box([0.4, 1.7, -0.6], 3.4, 1.1, 4.6, 0.3); b.use(SKIN.steel).tube([[0.5, 1.8, 0], [1.8, 5.2, 2.2], [1.4, 7.4, 5]], 0.5, 9).tube([[-1.2, 1.6, 1], [0.4, 5, 3], [0.6, 6.2, 4.6]], 0.2, 7); b.use(RUSTY).box([2.6, 0.9, 2.6], 1.2, 1.8, 2.2, 0.2); }); });
  b.use(SKIN.darkHull).box([-7.4, 0.3, 86], 5, 1.5, 2.4, 0.2, turnY(0.5)).box([8.6, 0.6, 76], 3, 1.3, 2.2, 0.2, turnY(-0.3));
  // The fallen walkway on the right.
  const wx = PORT.right.x;
  b.use(RUSTY);
  for (let z = 69.6; z < 96.4; z += 0.8) { const y = z > 88.5 ? lerp(2, 0, (z - 88.5) / 8) : z > 75.5 ? 2 : lerp(1.2, 2, (z - 69.3) / 6.2); if (r() < 0.93) b.box([wx + (r() - 0.5) * 0.1, y - 0.06, z], 3.3, 0.1, 0.72, 0.02); }
  b.use(SKIN.iron);
  for (let z = 72; z < 90; z += 4.2) for (const s of [-1, 1]) b.tube([[wx + s * 1.6, -1, z], [wx + s * 1.6, 2, z], [wx + s * 1.65, 3, z + 0.2]], 0.09, 6);
  b.tube([[wx - 1.65, 2.95, 72], [wx - 1.65, 2.9, 84.6], [wx - 1.4, 2.2, 88]], 0.04, 5);
  // ——— the customs wall ———
  const G = PORT.gate.w / 2, W = PORT.customs.z;
  courses(b, r, (-103 - G) / 2, W, 103 - G, 1.6, -1, 6.4, PALEWALL);
  courses(b, r, (44 + G) / 2, W, 44 - G, 1.6, -1, 6.4, PALEWALL);
  for (const s of [-1, 1]) { courses(b, r, s * (G + 1.6), 55, 2.4, 5.6, -1, 8.4, tint(PALEWALL, 0.86), 0); b.use(PIER).box([s * (G + 1.6), 9, 55], 3.2, 0.7, 6.4, 0.15); lampOn(b, s * (G + 1.4), 9.3, 57, 1.2); }
  // A walk along behind it for whoever holds it, and slits to look out of.
  for (let x = -100; x < 42; x += 3.1) if (Math.abs(x) > G + 4) b.use(DARKWIN).box([x, 4.3, W + 0.86], 0.24, 1, 0.05, 0.01);
  b.use(SKIN.iron);
  for (let x = -100; x < 42; x += 7.4) if (Math.abs(x) > G + 4) b.tube([[x, 6.5, W], [x + 0.2, 7.8, W + 1.4]], 0.06, 5);
  // Tank traps' honest cousins, in the shallows.
  for (let i = 0; i < 26; i++) { const x = lerp(-96, 96, r()), z = lerp(74, 122, r()); if (Math.abs(x) < 9 || Math.abs(x - wx) < 4 || Math.abs(x - PORT.left.x) < 4) continue; b.use(RUSTY).at([x, landAt(x, z) + 0.5, z], turnY(r() * 3), () => { b.box([0, 0, 0], 0.2, 2.4, 0.2, 0.03, turnZ(0.8)); b.box([0, 0, 0], 0.2, 2.4, 0.2, 0.03, turnZ(-0.8)); b.box([0, 0, 0], 0.2, 2.4, 0.2, 0.03, turnX(0.9)); }); }
  // ——— behind it: the market, homes, drains ———
  for (const [x, z, w, d] of HOMES) housefront(b, r, x, z, w, d, PORT.mid, 6.4);
  for (const [x, z] of STALLS) {
    b.use(SKIN.wood).box([x, PORT.mid + 0.5, z], 3.4, 1, 1.6, 0.05);
    for (const [u, w] of [[-1.6, -1], [1.6, -1], [-1.6, 1], [1.6, 1]]) b.box([x + u, PORT.mid + 1.4, z + w], 0.1, 2.8, 0.1, 0.02);
    b.use([SKIN.umber, { ...SKIN.linen, c: [0.42, 0.46, 0.44] as V3 }, SKIN.charcoal][Math.floor(r() * 3)]).loft([[-1.9, 2.6, 1.5], [0, 3.1, 0], [1.9, 2.55, -1.5]].map(([, y, q]) => [-2, -1, 0, 1, 2].map((u) => [x + u * 0.95, PORT.mid + y - 0.1 * (1 - (u / 2) ** 2), z + q] as V3)), { open: true });
    for (let i = 0; i < 5; i++) b.use([SKIN.wood, RUSTY, SKIN.linen][i % 3]).box([x + (r() - 0.5) * 2.6, PORT.mid + 1.12, z + (r() - 0.5)], 0.5, 0.24, 0.4, 0.04);
  }
  // Paving through the middle, and gutters taking the high town's rain down to the low one.
  for (let z = 50; z > -62; z -= 2.05) for (let x = -5; x < 5.4; x += 2.05) if (r() < 0.9) b.use(tint(PIER, 0.5 + r() * 0.3)).box([x, PORT.mid + 0.0, z], 1.98, 0.06, 1.98, 0.012);
  for (const s of [-1, 1]) b.use({ ...SKIN.water, c: [0.03, 0.05, 0.055] }).box([s * 6.6, PORT.mid + 0.02, -6], 0.7, 0.05, 104, 0.01);
  for (const [x, z] of [[-6.8, 44], [6.8, 30], [-6.8, 12], [6.8, -14], [-6.8, -40], [6.8, -56]]) lampOn(b, x, PORT.mid, z);
  // ——— the yard ———
  const y0 = -1, y1 = 8.4;
  for (const [x, z, w, d] of [[-103, 1, 2, 72], [-36, 25, 2, 26], [-36, -16, 2, 38], [-86, -35, 32, 2], [-50, -35, 28, 2], [-86, 36.4, 34, 2], [-50, 36.4, 28, 2]]) courses(b, r, x, z, w, d, y0, y1, PIER, 6);
  b.use(RUSTY).box([-86.6, 3, PORT.shutter.z], 31, 6, 1.2, 0.1).box([-49.4, 3, PORT.shutter.z], 25, 6, 1.2, 0.1);
  b.use(SKIN.iron);
  for (let x = -100; x < -37; x += 1.4) if (Math.abs(x + 68) > 5) b.box([x, 3, PORT.shutter.z + 0.66], 0.16, 6, 0.12, 0.02);
  b.use(YELLOW).box([-68, 6.4, PORT.shutter.z], 10.4, 0.8, 1.6, 0.1);
  for (const s of [-1, 1]) b.box([-68 + s * 4.9, 3, PORT.shutter.z], 0.5, 6.4, 1.7, 0.08);
  // The overhead line, its four posts and the galleries.
  b.use(SKIN.darkHull);
  for (const [x, z] of [[-60, 26], [-60, -8], [-78, 26], [-78, -8]]) b.box([x, 5, z], 1.1, 10.6, 1.1, 0.12);
  for (const x of [-60, -78]) b.box([x, 10.6, 4], 0.9, 1, 62, 0.12);
  for (let z = -26; z < 35; z += 6) b.box([-69, 11.2, z], 21, 0.5, 0.6, 0.08);
  b.use(RUSTY).box([-97, 4.7, 4], 9, 0.24, 58, 0.04).box([-41, 4.7, 26], 6, 0.24, 18, 0.04);
  b.use(SKIN.iron);
  for (let z = -24; z < 34; z += 2.4) b.box([-92.6, 5.3, z], 0.07, 1.1, 0.07, 0.01);
  b.tube([[-92.6, 5.85, -25], [-92.6, 5.85, 33]], 0.05, 5);
  b.use(SKIN.darkHull).box([-90, 1.8, 10], 7, 3.6, 15, 0.25).box([-47, 1.6, -4], 6, 3.2, 12, 0.25);
  b.use(SHINE).box([-86.4, 2.4, 10], 0.06, 0.3, 9, 0.02).box([-50.1, 2.2, -4], 0.06, 0.3, 7, 0.02);
  for (let i = 0; i < 22; i++) b.use([SKIN.wood, RUSTY, SAND][i % 3]).box([lerp(-99, -40, r()), 1.4, r() < 0.5 ? lerp(-32, -24, r()) : lerp(29, 34, r())], 1 + r(), 1 + r(), 1 + r(), 0.08, turnY(r()));
  // The skimmer's way, marked on the floor.
  for (const s of [-1, 1]) b.use(tint(YELLOW, 0.7)).box([-68 + s * 3.4, PORT.low + 0.02, -5], 0.16, 0.03, 44, 0.005);
  // ——— the plateau's face, the two ways up, the slab ———
  const T = PORT.plateau;
  courses(b, r, 43.8, 5, 1.8, 48, -1, T + 0.2, BASALT, 8);
  courses(b, r, 43.8, -45, 1.8, 34, -1, T + 0.2, BASALT, 8);
  courses(b, r, 70, 29.2, 54, 2, -1, T, BASALT, 9);
  courses(b, r, 70, -62, 54, 2, -1, T, BASALT, 9);
  flight(b, PORT.stairs.x, PORT.stairs.z0, PORT.stairs.z1, PORT.mid, T, 8.4, true);
  flight(b, PORT.incline.x, PORT.incline.z0, PORT.incline.z1, 4, T, 8.4, false);
  b.use(PIER).box([PORT.incline.x + 1.8, T - 0.3, -23], 12.6, 0.6, 6.4, 0.05);
  // The parapet follows each of them up.
  b.use(tint(PIER, 0.8));
  for (const [za, zb, ya, yb] of [[20, -20, PORT.mid, T], [-26, -66, T, 4]] as const) for (let i = 0; i < 20; i++) { const k = (i + 0.5) / 20, y = lerp(ya, yb, k); b.box([33.6, y - 2, lerp(za, zb, k)], 0.6, 6.4, 2.04, 0.06); }
  // One immense upright stone with a gallery cut through its foot.
  b.use(tint(BASALT, 1.5));
  for (const z of [-27.6, -18.4]) b.loft([[T - 1, 7.4, 2], [T + 10, 7.2, 1.8], [T + 24, 6.4, 1.6]].map(([y, w, d]) => Array.from({ length: 8 }, (_, i) => { const a = ((i + 0.5) / 8) * Math.PI * 2, k = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); return [50 + Math.cos(a) * w * k, y, z + Math.sin(a) * d * k * (z < -23 ? 1 : 1)] as V3; })), { flat: true });
  b.loft([[T + 5.4, 7.4], [T + 24, 6.4], [T + 31, 5]].map(([y, w]) => [[50 - w, y, -28.6], [50 + w, y, -28.6], [50 + w, y, -17.4], [50 - w, y, -17.4]] as V3[]), { flat: true });
  b.use(COOL).box([50, T + 5.2, -23], 9, 0.08, 0.3, 0.01);
  for (const z of [-26.7, -19.3]) b.use(SHINE).box([50, T + 2.6, z], 0.5, 0.2, 0.08, 0.02);
  // The battery: its rail, the ring the two long guns turn on, and the powder huts.
  b.use(PIER).box([80, T + 0.6, 26.6], 74, 1.2, 0.6, 0.08).at([PORT.battery.x, T, PORT.battery.z], null, () => b.lathe([[-0.2, 12], [0.12, 12], [0.16, 11.4]], 40, true));
  b.use(SKIN.steel).at([PORT.battery.x, T, PORT.battery.z], null, () => b.lathe([[0.1, 9.4], [0.24, 9.4], [0.24, 9], [0.1, 9]], 40, true, false));
  for (const [x, z] of [[84, -38], [92, -20], [88, 6]]) { b.use(tint(PIER, 0.8)).box([x, T + 1.7, z], 7, 3.6, 6, 0.15).box([x, T + 3.7, z], 7.8, 0.4, 6.8, 0.1); b.use(RUSTY).box([x - 3.55, T + 1.3, z], 0.1, 2.4, 1.6, 0.03); lampOn(b, x - 4.6, T, z + 3); }
  // ——— the terminus ———
  const zt = PORT.rail.z;
  for (const [x, z, w, d] of [[-16, -84, 9, 14], [17, -84, 9, 14]]) { b.use(tint(PALEWALL, 0.7)).box([x, 6, z], w, 6.4, d, 0.12); b.use(RUSTY).box([x, 9.4, z], w + 1, 0.4, d + 1, 0.08); b.use(DARKWIN); for (let i = -2; i <= 2; i++) b.box([x + (x < 0 ? w / 2 : -w / 2) * 1.01, 6.6, z + i * 2.5], 0.06, 1.3, 1.1, 0.02); }
  b.use(PIER).box([0, 4.6, -97], 44, 1.6, 1.4, 0.1);
  for (const x of [-31, 31]) courses(b, r, x, -66, x < 0 ? 14 : 1, 2, 1, 8, PIER, 0);
  b.use(SKIN.steel);
  for (const s of [-1.1, 1.1]) b.tube([[s, 4.12, zt + 10], [s, 4.12, -150], [s, 14, -240], [s, 38, -420]], 0.09, 5);
  b.use(SKIN.wood);
  for (let z = zt + 9; z > -148; z -= 1.3) b.box([0, 4.02, z], 3.2, 0.14, 0.4, 0.03);
  b.use(PIER).at([0, 4, zt], null, () => b.lathe([[-0.1, PORT.railRing], [0.03, PORT.railRing], [0.04, PORT.railRing - 0.3]], 44, true));
  for (const [x, z] of [[-9.6, -64], [9.6, -64], [-10, -92], [10, -92]]) lampOn(b, x, 4, z, 5);
  // ——— the high road ———
  b.use(PIER).box([0, HIGH.y - 0.7, HIGH.z], HIGH.x1 - HIGH.x0, 1.4, HIGH.w, 0.15);
  for (const s of [-1, 1]) b.use(tint(PIER, 0.85)).box([0, HIGH.y + 0.5, HIGH.z + s * (HIGH.w / 2 - 0.2)], HIGH.x1 - HIGH.x0, 1, 0.4, 0.05);
  for (let x = HIGH.x0 + 12; x < HIGH.x1; x += 24) {
    if (Math.abs(x) < 8) continue;
    const g = landAt(x, HIGH.z);
    if (g > HIGH.y - 2) continue;
    b.use(tint(PIER, 0.9)).loft([[g - 2, 2.6, 3.8], [HIGH.y - 4, 1.7, 3], [HIGH.y - 1.3, 3.6, 4]].map(([y, w, d]) => [[x - w, y, HIGH.z - d], [x + w, y, HIGH.z - d], [x + w, y, HIGH.z + d], [x - w, y, HIGH.z + d]] as V3[]), { flat: true });
    if (Math.round((x - HIGH.x0) / 24) % 2) lampOn(b, x, HIGH.y, HIGH.z - 3.6, 3.4);
  }
}
/** What stands along the rest of the crescent: sea walls, towers, breakwaters, the cliff's own stones. Nobody walks here but the army. */
export const farshore = () => build((b) => {
  const r = rand(800);
  for (const [x0, x1] of [[-760, -420], [-380, -112]] as const) for (let x = x0; x < x1; x += 20) { const z = 26 + 5 * Math.sin(x * 0.02), y = landAt(x, z); b.use(tint(PALEWALL, 0.7 + r() * 0.25)); block(b, x + 10, y - 2, z, 19.6, 4.6 + r() * 0.8, 2.4); if (r() < 0.28) { b.use(PIER); block(b, x + 10, y - 2, z - 2, 6.4, 11, 6.4); b.use(SHINE); pane(b, [x + 10, y + 6.4, z + 1.3], [1.3, 0, 0], [0, 0.3, 0], [0, 0, 1]); } }
  for (let i = 0; i < 90; i++) { const x = lerp(-780, 800, r()), z = lerp(-60, -300, r()); if (Math.abs(x) < 118) continue; const y = landAt(x, z), w = 7 + r() * 12, h = 5 + r() * 14; b.use(tint(PIER, 0.45 + r() * 0.4)); block(b, x, y - 4, z, w, h + 4, w * (0.6 + r() * 0.7)); for (let q = 0; q < 3; q++) if (r() < 0.6) b.use({ ...SHINE, glow: 1.6 }), pane(b, [x + (r() - 0.5) * w * 0.7, y + 2 + r() * (h - 3), z + w * 0.66], [0.7, 0, 0], [0, 0.45, 0], [0, 0, 1]); }
  // The cliff: stacks and columns along its edge, with the broken slope left open.
  for (let x = 108; x < 900; x += 9 + r() * 6) { if (x > CLIMB.x0 - 10 && x < CLIMB.x1 + 10) continue; const z = cliffZ(x) + 1 + r() * 1.5; b.use(tint(BASALT, 0.8 + r() * 0.7)).loft([[-2, 5.6], [9 + r() * 6, 4.4], [16 + r() * 4, 3]].map(([y, w]) => Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * Math.PI * 2 + x; return [x + Math.cos(a) * w * (0.8 + r() * 0.4), y, z + Math.sin(a) * w * 0.6] as V3; })), { flat: true }); }
  for (const [x, z, rad, h] of ROCKS) b.use(BASALT).loft([[-1, 0.86], [h * 0.6, 0.66], [h + 1.2, 0.34], [h + 2.6, 0.1]].map(([y, k]) => Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * Math.PI * 2, q = rad * k * (0.82 + r() * 0.3); return [x + Math.cos(a) * q, y, z + Math.sin(a) * q] as V3; })), { flat: true });
  // Breakwaters out into the sea, and the stacks Maro circles.
  for (const [x, z0, z1] of [[-196, 150, 340], [232, 140, 330]] as const) for (let z = z0; z < z1; z += 5) b.use(tint(BASALT, 0.8 + r() * 0.6)).at([x + (r() - 0.5) * 5, 0.2, z], turnY(r() * 3), () => b.box([0, 0, 0], 5 + r() * 3, 3 + r() * 2, 5, 0.6));
  for (const [x, z, w, h] of [[-300, 620, 26, 92], [-262, 660, 16, 60], [320, 700, 30, 110], [366, 640, 15, 52]]) b.use(BASALT).loft([[-30, 1.2], [h * 0.4, 0.9], [h * 0.8, 0.8], [h, 0.4]].map(([y, k]) => Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * Math.PI * 2; return [x + Math.cos(a) * w * k * (0.85 + r() * 0.3), y, z + Math.sin(a) * w * k * (0.85 + r() * 0.3)] as V3; })), { flat: true });
});

// ——— what moves ———
/** The Crown's standard on the customs wall. Bones: 0 the pole and its yoke, 1 the cloth's top edge, 2 the rest of it as it folds. */
export const ironstandard = () => build((b) => {
  b.use(SKIN.iron, 0).lathe([[0, 0.3], [9, 0.2], [9.4, 0.34], [9.9, 0.02]], 10).box([-3.4, 8.7, 0], 7.4, 0.3, 0.3, 0.05);
  const c: Skin = { ...SKIN.linen, c: [0.3, 0.36, 0.38] };
  const row = (y: number, s: number): V3[] => Array.from({ length: 11 }, (_, i) => [lerp(-6.9, 0.1, i / 10), y, 0.05 * s + 0.12 * Math.sin(i * 1.9 + y)] as V3);
  for (const s of [1, -1]) {
    b.use(c, 1);
    b.loft([row(8.5, s), row(7.6, s), row(6.6, s)].map((g) => (s > 0 ? g : g.reverse())), { open: true });
    b.use(c, 2);
    b.cloth = (p) => clamp((6.6 - p[1]) * 0.16, 0, 0.7);
    b.loft([row(6.6, s), row(5.2, s), row(3.8, s), row(2.4, s), row(1.1, s)].map((g) => (s > 0 ? g : g.reverse())), { open: true });
    b.cloth = null;
    // A pale crescent across the middle of it.
    b.use({ ...SKIN.linen, c: [0.82, 0.83, 0.8] }, 2);
    const arc = (rad: number, dy: number): V3[] => Array.from({ length: 15 }, (_, i) => { const a = lerp(-2, 2, i / 14); return [-3.4 + Math.sin(a) * rad, 4 - Math.cos(a) * rad + dy, s * 0.16 + 0.12 * Math.sin((3.5 + Math.sin(a) * rad) * 2.7 + 4)]; });
    b.loft((s > 0 ? [arc(1.7, 0), arc(1.15, 0.5)] : [arc(1.15, 0.5), arc(1.7, 0)]), { open: true });
  }
});
/** The armoured skimmer: low, blunt, a wall you can walk beside. Bone 1 the fans under it. */
export const skimmercar = () => build((b) => {
  const g = (y: number, w: number, z0: number, z1: number): V3[] => [[-w, y, z1], [w, y, z1], [w, y, z0 + 1], [w * 0.55, y, z0], [-w * 0.55, y, z0], [-w, y, z0 + 1]];
  b.use({ ...SKIN.hull, c: [0.42, 0.44, 0.43] }, 0).loft([g(0.35, 2.1, -4, 3.8), g(0.8, 2.6, -4.8, 4), g(1.9, 2.5, -4.4, 3.9), g(2.7, 1.7, -2.4, 3.2)], { flat: true });
  b.use(SKIN.darkHull, 0).box([0, 2.9, 1.2], 1.7, 0.6, 2.2, 0.15);
  for (const s of [-1, 1]) { b.box([s * 2.62, 1.3, -0.4], 0.14, 1.1, 6, 0.04); b.use(WHITE, 0).box([s * 2.7, 1.5, 1.4], 0.03, 0.12, 2.4, 0.005).use(SKIN.darkHull, 0); }
  b.use(DARKWIN, 0).box([0, 2.3, -3.1], 1.8, 0.24, 0.1, 0.03, turnX(0.5));
  b.use(COOL, 0).box([-1.3, 1.4, -4.72], 0.5, 0.16, 0.1, 0.03).box([1.3, 1.4, -4.72], 0.5, 0.16, 0.1, 0.03);
  b.use(SKIN.iron, 1);
  for (const [x, z] of [[-1.4, -2.4], [1.4, -2.4], [-1.4, 2.2], [1.4, 2.2]]) b.at([x, 0.3, z], null, () => b.lathe([[-0.12, 0.95], [0.1, 1]], 14));
});
/** A red clamp with a groove across it. Bone 1 the half that is cut away. */
export const redclamp = () => build((b) => { b.use(RED, 0).box([0, 0.5, 0], 0.5, 1.1, 0.7, 0.08).box([0, 1.3, 0.2], 0.4, 0.5, 0.4, 0.06); b.use(RED, 1).box([0, 1.12, -0.5], 0.36, 0.4, 1.3, 0.06).box([0, 0.72, -1.1], 0.36, 0.7, 0.3, 0.05); b.use({ ...AMBER, glow: 2.4 }, 0).box([0, 1.12, -0.02], 0.4, 0.44, 0.03, 0.005); });
/** The last shutter: slats in a frame, two halves that are pushed outward (bones 0 and 1). */
export const yardshutter = () => build((b) => { for (const [bone, s] of [[0, -1], [1, 1]] as const) for (let i = 0; i < 9; i++) b.use(i % 4 === 3 ? YELLOW : RUSTY, bone).box([s * 2.25, 0.4 + i * 0.6, 0], 4.4, 0.54, 0.2, 0.04); });
/** The land carrier: a tall blind front with one headlight, doors along its side, all of them shut. */
export const landcarrier = () => build((b) => {
  b.use({ ...SKIN.hull, c: [0.5, 0.52, 0.51] }).loft([[-13, 1.5, 1.4, 3.6], [-11.4, 2.3, 0.9, 4.8], [12, 2.4, 0.9, 5]].map(([z, w, y0, y1]) => [[-w, y0, z], [w, y0, z], [w, y1 - 0.6, z], [w * 0.7, y1, z], [-w * 0.7, y1, z], [-w, y1 - 0.6, z]] as V3[]), { flat: true });
  b.use(SKIN.darkHull);
  for (const s of [-1, 1]) for (let z = -8; z < 11; z += 4.6) b.box([s * 2.42, 2.5, z], 0.1, 2.4, 2.6, 0.04);
  b.use(SKIN.iron);
  for (const s of [-1.1, 1.1]) for (let z = -10; z < 11; z += 2.6) b.at([s, 0.6, z], turnZ(Math.PI / 2), () => b.lathe([[-0.16, 0.6], [0.16, 0.6]], 14));
  b.use({ ...WHITE, glow: 14 }).ball([0, 2.8, -13.1], [0.6, 0.6, 0.3], 14);
});
/** The battery's two long guns on their ring. Turns about its middle. Muzzles toward +z, the sea, at first. */
export const longguns = () => build((b) => {
  b.use(SKIN.darkHull).lathe([[0.2, 9], [1, 8.4], [1.4, 4.2], [3.6, 3.6]], 24, true);
  for (const s of [-1, 1]) {
    b.use(PIER).box([s * 3.2, 3, 0], 1.6, 4.6, 5, 0.3);
    b.at([s * 1.5, 4.6, 0], turnX(Math.PI / 2 - 0.42), () => { b.use(SKIN.iron).lathe([[-5, 1.1], [-3, 1.25], [4, 0.95], [5, 0.8]], 14).use(SKIN.steel).lathe([[5, 0.6], [17, 0.42], [17.1, 0.62], [18.4, 0.6]], 12); b.use({ ...SKIN.ember, glow: 3 }).lathe([[18.36, 0.4], [18.42, 0.38]], 10); });
  }
});
/** The command spindle: a waist-high wheel with two handles, and a needle for where the guns look. */
export const spindle = () => build((b) => { b.use(PIER).lathe([[0, 0.6], [0.7, 0.42], [0.8, 0.5]], 12); b.use(SKIN.oldGold).at([0, 0.98, 0], null, () => { b.tube(Array.from({ length: 21 }, (_, i) => { const a = (i / 20) * Math.PI * 2; return [Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62] as V3; }), 0.045, 7, false); for (let i = 0; i < 4; i++) b.at([0, 0, 0], turnY((i * Math.PI) / 2), () => b.box([0.3, 0, 0], 0.6, 0.05, 0.07, 0.01)); }); b.use(RED).box([0.62, 1.06, 0], 0.16, 0.14, 0.16, 0.03); });
/** The customs post's desk, a year on: six hooks along its front, and one key still on them. */
export const postdesk = () => build((b) => {
  b.use(SKIN.umber).box([0, 0.86, 0], 0.86, 0.07, 1.6, 0.02);
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.box([x * 0.34, 0.42, z * 0.7], 0.08, 0.86, 0.08, 0.02);
  b.use(SKIN.leather).box([0.3, 0.55, 0], 0.03, 0.5, 1.36, 0.01);
  b.use(SKIN.oldGold);
  for (let i = 0; i < 6; i++) b.tube([[0.44, 0.78, -0.6 + i * 0.24], [0.5, 0.74, -0.6 + i * 0.24], [0.5, 0.78, -0.6 + i * 0.24]], 0.009, 5);
  b.use(SKIN.steel).tube([[0.5, 0.75, 0.6], [0.5, 0.56, 0.6]], 0.012, 5).box([0.5, 0.57, 0.63], 0.012, 0.05, 0.05, 0.004);
});
export const customsbook = () => build((b) => { b.use(SKIN.leather).box([0, 0, 0], 0.3, 0.012, 0.42, 0.005).box([0, 0.055, 0], 0.3, 0.012, 0.42, 0.005); b.use(SKIN.linen).box([0.008, 0.028, 0], 0.28, 0.044, 0.4, 0.004); b.use(SKIN.oldGold).box([0, 0.063, 0], 0.09, 0.004, 0.09, 0.002); });
/** The old crew, painted under the windows of the new hull by hand: fourteen names, none of them quite level. */
export const crewnames = () => build((b) => {
  const r = rand(40);
  b.use(WHITE);
  for (let i = 0; i < 14; i++) {
    let x = (i % 7) * 1.02 - 0.2;
    const y = i < 7 ? 0.34 : 0, end = x + 0.52 + r() * 0.34;
    while (x < end) { const w = 0.035 + r() * 0.05, h = 0.09 + (r() < 0.3 ? 0.07 : 0); b.box([x, y + h / 2 + (r() - 0.5) * 0.02, 0], 0.022, h, 0.012, 0.003, turnZ((r() - 0.5) * 0.5)); if (r() < 0.6) b.box([x + w / 2, y + (r() < 0.5 ? 0.05 : 0.09), 0], w, 0.02, 0.012, 0.003); x += w + 0.035; }
  }
});
/** A bell on the sea wall. */
export const wallbell = () => build((b) => { b.use(SKIN.iron).tube([[-0.8, 0, 0], [-0.8, 1.9, 0], [0.8, 1.9, 0], [0.8, 0, 0]], 0.08, 6); b.use(SKIN.oldGold).at([0, 1.05, 0], null, () => b.lathe([[0, 0.52], [0.12, 0.44], [0.5, 0.3], [0.7, 0.1]], 16)); });
/** A ring on the ground that has to be held, painted by the crystal: thin, and broken into dashes. */
export const holdring = () => build((b) => { b.use({ ...SKIN.sea, c: [0.55, 0.95, 0.9], glow: 1.6 }); for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2, c = ((i + 0.62) / 40) * Math.PI * 2, p = (q: number, k: number): V3 => [Math.cos(q) * k, 0, Math.sin(q) * k]; b.quad(p(a, 0.985), p(c, 0.985), p(c, 1), p(a, 1), [0, 1, 0]); } });
/** A streak of light running over the sea: a skimmer's wake with somebody in front of it. */
export const seaskimmer = () => build((b) => { b.use(SKIN.darkHull).loft([[-3.4, 0.3, 0.5], [-1, 1.1, 0.9], [3, 1.2, 0.9]].map(([z, w, h]) => [[-w, 0.3, z], [w, 0.3, z], [w * 0.7, h, z], [-w * 0.7, h, z]] as V3[]), { flat: true }); b.use({ ...AMBER, glow: 5 }).box([0, 0.7, 3.1], 0.9, 0.3, 0.1, 0.02); });
void SHORE;

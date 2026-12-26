/**
 * SUNBOUND, Reenacted: models for what comes after the throne. The market cut into the shaded face
 * of a plateau, the dock over the dark side, and the valley a city is let down into. Whatever can
 * be stood on or walked into comes from the tables in sunboundafter.ts, which the server uses too.
 */
import { lerp, type V3 } from "../shared/sunbound.ts";
import { DOCK, LAND, LATCHES, MARKET } from "../shared/sunboundafter.ts";
import { SKIN, build, rand, tint, turnX, turnY, turnZ, type Builder, type Skin } from "./sunboundmesh.ts";
import { AMBER, DARKWIN, LINER, OCHRE, PAINT, PATCH, WALLS, WHITE, YELLOW, block, pane } from "./sunboundorriskit.ts";
import { chalk, home, paved, sail, under } from "./sunboundquaymesh.ts";

const LOW = MARKET.low, ROOF = MARKET.roof,
  PAPER: Skin = { ...SKIN.linen, c: [0.94, 0.9, 0.79], rough: 0.9 },
  INK: Skin = { ...SKIN.charcoal, c: [0.05, 0.045, 0.05] },
  BRASS: Skin = { ...SKIN.oldGold, c: [0.72, 0.52, 0.24], rough: 0.36 } as Skin,
  RUST: Skin = { ...SKIN.iron, c: [0.42, 0.24, 0.15], metal: 0.3, rough: 0.85 } as Skin,
  CLIFF: Skin = { ...SKIN.bareRock, c: [0.47, 0.31, 0.2] },
  CLOTHS: Skin[] = [{ ...SKIN.crimson, c: [0.55, 0.16, 0.1] }, { ...SKIN.linen, c: [0.8, 0.66, 0.42] }, { ...SKIN.linen, c: [0.2, 0.36, 0.42] }];

/** Rails at the height a hand wants them. */
function rail(b: Builder, x0: number, z0: number, x1: number, z1: number, y0: number, y1 = y0) {
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.6));
  b.use(SKIN.iron);
  for (let i = 0; i <= n; i++) { const k = i / n; b.box([lerp(x0, x1, k), lerp(y0, y1, k) + 0.5, lerp(z0, z1, k)], 0.07, 1.04, 0.07, 0.012); }
  b.use(SKIN.oldGold).tube([[x0, y0 + 1.05, z0], [x1, y1 + 1.05, z1]], 0.036, 7);
  b.use(SKIN.iron).tube([[x0, y0 + 0.55, z0], [x1, y1 + 0.55, z1]], 0.02, 5);
}
/** A face of the plateau: courses of broken rock between two corners, from one height to another. */
function face(b: Builder, r: () => number, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, out: V3) {
  const n = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) / 2.6)), m = Math.max(2, Math.round((y1 - y0) / 2.2)), p: V3[][] = [];
  for (let j = 0; j <= m; j++) p.push(Array.from({ length: n + 1 }, (_, i) => { const k = (r() - 0.55) * 0.9 * (j ? 1 : 0.2); return [lerp(x0, x1, i / n) + out[0] * k, lerp(y0, y1, j / m), lerp(z0, z1, i / n) + out[2] * k] as V3; }));
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
    b.use(tint(CLIFF, 0.72 + r() * 0.5));
    b.tri(p[j][i], p[j][i + 1], p[j + 1][i + 1], out, out, out), b.tri(p[j][i], p[j + 1][i + 1], p[j + 1][i], out, out, out);
  }
}
/** Strips of paper pegged along a line: today's prices, and tomorrow's. */
function pegged(b: Builder, r: () => number, a: V3, c: V3) {
  b.use(SKIN.iron).tube([a, [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2 - 0.12, (a[2] + c[2]) / 2], c], 0.008, 4);
  const n = Math.round(Math.hypot(c[0] - a[0], c[2] - a[2]) / 0.24), side = Math.abs(c[0] - a[0]) > Math.abs(c[2] - a[2]);
  for (let i = 1; i < n; i++) {
    if (r() < 0.2) continue;
    const k = i / n, x = lerp(a[0], c[0], k), z = lerp(a[2], c[2], k), y = lerp(a[1], c[1], k) - 0.48 * k * (1 - k), l = 0.3 + r() * 0.5;
    b.use(tint(PAPER, 0.8 + r() * 0.25)).drape(side ? [[x - 0.05, y, z], [x + 0.05, y, z]] : [[x, y, z - 0.05], [x, y, z + 0.05]], side ? [[x - 0.05, y - l, z], [x + 0.05, y - l, z]] : [[x, y - l, z - 0.05], [x, y - l, z + 0.05]], 3, 0.7);
  }
}
/** The open hand in the paper: four fingers and a thumb, as thin as a watermark is. */
function hand(b: Builder, o: V3, s: number, up: V3, side: V3) {
  const p = (x: number, y: number): V3 => [o[0] + (side[0] * x + up[0] * y) * s, o[1] + (side[1] * x + up[1] * y) * s, o[2] + (side[2] * x + up[2] * y) * s];
  b.tube([p(-0.3, 0), p(-0.32, 0.45), p(0.3, 0.45), p(0.28, 0), p(-0.3, 0)], 0.03 * s, 4);
  for (const [x, h] of [[-0.24, 0.42], [-0.08, 0.54], [0.09, 0.5], [0.25, 0.36]]) b.tube([p(x, 0.45), p(x * 1.15, 0.45 + h)], 0.055 * s, 4);
  b.tube([p(-0.3, 0.12), p(-0.62, 0.42)], 0.055 * s, 4);
}

// ——— the Tomorrow Market ———
export function marketDress(b: Builder) {
  const r = rand(901);
  paved(b, r, -16, 16, 10, 46, 0), paved(b, r, -3, 3, 2, 10, LOW, 0, 1.4), paved(b, r, -22, 22, -36.2, 2.2, LOW), paved(b, r, -18, 18, -62, -36.2, LOW), paved(b, r, 15.5, 20.5, -9.1, 1.1, ROOF, LOW, 1.4), paved(b, r, 15.5, 20.5, -33.1, -8.9, ROOF, ROOF, 1.4);
  under(b, r, -16.2, 16.4, 10, 46.2, 0, 70), under(b, r, -22, 22.4, -62.2, 2.2, LOW, 66);
  // The plateau's own face, up out of sight on the west and behind everything.
  const T = 104;
  face(b, r, -17.4, 50, -17.4, 9, 0, T, [1, 0, 0]), face(b, r, -23, 10.4, -23, -39, -6, T, [1, 0, 0]), face(b, r, -19.4, -36, -19.4, -66, -6, T, [1, 0, 0]), face(b, r, -24, -37.4, -18, -37.4, -6, T, [0, 0, 1]);
  face(b, r, -24, -63.8, 24, -63.8, -6, T, [0, 0, 1]), face(b, r, 22, -63.8, 74, -96, -60, T, [0.5, 0, 0.86]), face(b, r, 74, -96, 150, -190, -60, T, [0.8, 0, 0.6]), face(b, r, -22, 48, 24, 48, 0, T, [0, 0, -1]), face(b, r, 22, 48, 90, 86, -60, T, [0.5, 0, -0.86]), face(b, r, -24, 9.9, -16, 9.9, -6, T, [0, 0, -1]);
  // ——— the upper street ———
  for (let i = 0; i < 5; i++) b.at([-16.2, 0, 14.4 + i * 7], turnY(Math.PI / 2), () => home(b, r, 6.8, 1.2, 6.4 + (i % 3) * 0.7));
  b.use(WALLS[2]).box([0, 3.5, 46.4], 32.8, 7, 0.5, 0.06);
  for (const x of [-10.5, 10.5]) b.at([x, 0, 46], turnY(Math.PI), () => home(b, r, 9, 0.9, 6.6));
  rail(b, 16.2, 10, 16.2, 46, 0), rail(b, -16, 9.8, -3.2, 9.8, 0), rail(b, 3.2, 9.8, 16, 9.8, 0);
  for (const s of [-3.2, 3.2]) b.use(tint(OCHRE, 0.7)).box([s, -2.2, 5.9], 0.3, 5.6, 8, 0.05), rail(b, s, 2, s, 10, LOW + 0.3, 0.3);
  MARKET.stalls.forEach((s, i) => {
    const q = Math.sign(s.x), x = s.x + q * 2;
    b.use(SKIN.wood).box([x, 0.5, s.z], 1.1, 1, 4.6, 0.04).box([x - q * 0.1, 1.04, s.z], 1.5, 0.07, 4.9, 0.02);
    for (const z of [-2.3, 2.3]) b.box([x + q * 1.4, 1.5, s.z + z], 0.1, 3, 0.1, 0.01).box([x - q * 0.6, 1.3, s.z + z], 0.09, 2.6, 0.09, 0.01);
    sail(b, [x + q * 1.4, 3, s.z - 2.5], [x + q * 1.4, 3, s.z + 2.5], [x - q * 1.3, 2.4, s.z + 2.5], [x - q * 1.3, 2.4, s.z - 2.5], CLOTHS[i], 0.12);
    pegged(b, r, [x - q * 0.62, 2.35, s.z - 2.3], [x - q * 0.62, 2.35, s.z + 2.3]);
    b.use(PAPER);
    for (let j = 0; j < 12; j++) b.box([x + (r() - 0.5) * 0.9, 1.1 + r() * 0.05, s.z + (r() - 0.5) * 4], 0.1, 0.06 + r() * 0.1, 0.34, 0.01);
    // What each of them is really selling.
    if (i === 0) for (let j = 0; j < 9; j++) b.use({ ...SKIN.leather, c: [0.56, 0.35, 0.16] }).ball([x + (j % 3) * 0.24 - 0.2, 1.16, s.z - 1.7 + Math.floor(j / 3) * 0.26], [0.13, 0.08, 0.13], 7);
    if (i === 1) for (let j = 0; j < 5; j++) b.use({ ...SKIN.sea, glow: 0, c: [0.2, 0.42, 0.42] }).at([x + 0.1, 1.08, s.z + 0.8 + j * 0.24], null, () => b.lathe([[0, 0.08], [0.2, 0.1], [0.3, 0.04], [0.34, 0.05]], 9));
    if (i === 2) for (let j = 0; j < 4; j++) b.use(BRASS).at([x, 1.12 + j * 0.02, s.z - 1.5 + j * 0.5], turnZ(Math.PI / 2), () => b.lathe([[-0.2, 0.09], [0.2, 0.09]], 12));
  });
  for (let i = 0; i < 6; i++) pegged(b, r, [-14.6, 4.4 + (i % 2) * 0.6, 13 + i * 5.6], [15.8, 4.1, 14.4 + i * 5.4]);
  // The press that makes them: a bed, two cheeks, and a feed board.
  b.use(tint(SKIN.iron, 0.8)).box([0, 0.6, 44.4], 4.4, 1.1, 1.5, 0.08);
  for (const s of [-1, 1]) b.box([s * 1.9, 1.7, 44.4], 0.3, 2.5, 1.3, 0.08).at([s * 2.12, 1.7, 44.4], turnZ(Math.PI / 2), () => b.lathe([[-0.05, 0.62], [0.05, 0.62]], 20));
  b.use(BRASS).box([0, 2.95, 44.4], 4.1, 0.24, 0.5, 0.04);
  b.use(SKIN.wood).box([0, 1.18, 43.4], 2.2, 0.05, 0.9, 0.01);
  // ——— the yard ———
  b.use(tint(OCHRE, 0.72)).box([-12.6, LOW + 2.5, 2.2], 19, 5, 0.4, 0.05).box([9.4, LOW + 2.5, 2.2], 12.6, 5, 0.4, 0.05).box([-12.6, LOW + 2.5, -36.2], 19, 5, 0.5, 0.05).box([12.6, LOW + 2.5, -36.2], 19, 5, 0.5, 0.05);
  b.use(tint(OCHRE, 0.95)).box([0, LOW + 4.6, -36.2], 6.6, 0.9, 0.7, 0.06);
  b.use(INK).box([0, LOW + 4.6, -35.82], 2.4, 0.06, 0.02, 0.005);
  rail(b, 22.2, 2, 22.2, -36, LOW);
  for (let i = 0; i < 4; i++) b.at([-22.1, LOW, -2 - i * 9.2], turnY(Math.PI / 2), () => home(b, r, 8.6, 1.4, 6.5 + (i % 2)));
  for (const z of [-9, -21]) for (const [x, w] of [[-10.8, 4.2], [9.6, 3.4]]) {
    b.use(SKIN.wood).box([x, LOW + 0.55, z], w, 1.1, 5, 0.05).box([x, LOW + 1.12, z], w + 0.3, 0.07, 5.2, 0.02);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box([x + sx * w * 0.47, LOW + 1.3, z + sz * 2.4], 0.09, 2.6, 0.09, 0.01);
    sail(b, [x - w / 2 - 0.3, LOW + 2.75, z - 2.7], [x + w / 2 + 0.3, LOW + 2.75, z - 2.7], [x + w / 2 + 0.3, LOW + 2.45, z + 2.7], [x - w / 2 - 0.3, LOW + 2.45, z + 2.7], CLOTHS[z === -9 ? 1 : 2], 0.16);
    b.use(RUST);
    for (let j = 0; j < 5; j++) b.at([x + (r() - 0.5) * w * 0.7, LOW + 1.15, z + (r() - 0.5) * 4], null, () => b.lathe([[0, 0.14], [0.3, 0.2], [0.36, 0.12], [0.42, 0.13]], 9));
  }
  // Warehouses to the east, whose roofs are the other way through.
  b.use(tint(OCHRE, 0.85)).box([18, LOW + 1.65, -21], 5, 3.3, 24, 0.06);
  b.use(DARKWIN);
  for (let i = 0; i < 6; i++) b.box([15.46, LOW + 1.7, -11.5 - i * 3.8], 0.05, 1, 1.3, 0.01);
  for (const x of [15.4, 20.6]) rail(b, x, -9, x, 1, ROOF, LOW);
  rail(b, 20.6, -33, 20.6, -9, ROOF), rail(b, 15.5, -33.1, 20.5, -33.1, ROOF);
  b.use(YELLOW).box([16.2, LOW + 0.02, 1.5], 0.3, 0.02, 0.9, 0.004);
  chalk(b, 16.4, 1.7, 18, 0.9, LOW + 0.03, LOW + 0.05, 0.05);
  // The public weight: a drum on a frame, and one white word over it.
  b.use(SKIN.iron);
  for (const s of [-1.1, 1.1]) b.tube([[18 + s, ROOF, -31.9], [18 + s * 0.6, ROOF + 2.5, -31.5]], 0.07, 6);
  b.box([18, ROOF + 2.5, -31.5], 1.7, 0.16, 0.2, 0.03);
  b.use({ ...WHITE, glow: 0.3 }).box([18, ROOF + 2.85, -31.4], 1.5, 0.4, 0.05, 0.02);
  b.use(INK);
  for (let i = 0; i < 6; i++) b.box([17.5 + i * 0.2, ROOF + 2.85, -31.36], 0.1, i % 3 ? 0.2 : 0.24, 0.02, 0.003);
  // ——— the well court ———
  b.use(tint(OCHRE, 0.66)).box([18.2, LOW + 4, -49.2], 0.4, 8, 26, 0.05).box([0, LOW + 5, -62.2], 36.8, 10, 0.4, 0.05);
  for (let i = 0; i < 5; i++) b.use(tint(OCHRE, 0.9)).box([-14 + i * 7, LOW + 5, -61.8], 0.9, 10, 0.5, 0.05);
  // The well: a stone lip against the wall, iron over it, and pipes that go down a very long way.
  b.at([0, LOW, -57.8], null, () => {
    b.use(tint(SKIN.sandstone, 0.7)).lathe([[0, 3.1], [0.9, 3], [1, 2.7], [0.9, 2.4]], 22, true, false);
    b.use(INK).lathe([[0.5, 2.5], [0.55, 0.02]], 20, true, false);
    b.use(SKIN.iron);
    for (let i = -2; i <= 2; i++) b.tube([[i * 0.95, 1.02, -Math.sqrt(Math.max(0, 7 - i * i))], [i * 0.95, 1.02, Math.sqrt(Math.max(0, 7 - i * i))]], 0.05, 6);
    for (const s of [-1, 1]) b.tube([[s * 3.4, 0, -0.6], [s * 3.4, 3, -0.6], [s * 1.2, 3.6, -0.6], [s * 1.2, 0.6, -0.4]], 0.13, 8);
  });
  // The meter, and the allocation printed and pasted up next to it.
  b.at([0, LOW, MARKET.meter.z - 1], null, () => {
    b.use(tint(SKIN.iron, 0.9)).box([0, 0.55, 0], 4.4, 1.1, 1.6, 0.06).box([0, 1.7, -0.4], 4.2, 1.5, 0.4, 0.05);
    b.use({ ...WHITE, glow: 0.5 }).at([-1.05, 1.75, -0.18], turnX(Math.PI / 2), () => b.lathe([[-0.02, 0.56], [0.02, 0.56]], 28));
    b.use({ ...PAPER, glow: 0.25 }).box([1.05, 1.75, -0.18], 1.2, 1.16, 0.03, 0.006);
    b.use(INK);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; b.box([-1.05 + Math.sin(a) * 0.48, 1.75 + Math.cos(a) * 0.48, -0.15], 0.025, 0.07, 0.01, 0.002, turnZ(-a)); }
    for (let i = 0; i < 6; i++) b.box([1.05 - 0.1 * (i % 2), 2.16 - i * 0.16, -0.155], 0.95 - 0.2 * (i % 2), 0.05, 0.01, 0.002);
    b.use(SKIN.gold).at([0, 2.62, -0.35], null, () => b.box([0, 0, 0], 3, 0.1, 0.24, 0.02));
  });
  for (const d of MARKET.dials) b.use(SKIN.iron).at([d.x, LOW, d.z - 0.5], null, () => b.lathe([[0, 0.34], [0.12, 0.3], [0.16, 0.12], [1.05, 0.1]], 12));
  // The booth nobody was ever meant to leave, and the printer by its elbow.
  b.at([MARKET.booth.x, LOW, MARKET.booth.z - 0.9], null, () => {
    b.use(SKIN.wood).box([0, 0.1, 0.4], 2.4, 0.2, 2, 0.03).box([-1.15, 1.3, 0], 0.1, 2.6, 1.2, 0.02).box([1.15, 1.3, 0], 0.1, 2.6, 1.2, 0.02).box([0, 2.65, 0.2], 2.6, 0.12, 1.9, 0.03).box([0, 1.02, 0], 2.3, 0.1, 0.6, 0.02);
    b.use(BRASS).tube([[0, 1.05, 0.1], [0, 1.4, 0.05], [0, 1.52, 0.22]], 0.025, 7).ball([0, 1.54, 0.28], 0.1, 10);
    b.use({ ...AMBER, glow: 2.6 }).box([0, 2.4, 0.9], 0.5, 0.12, 0.04, 0.01);
  });
  b.at([MARKET.printer.x, LOW, -49.6], null, () => {
    b.use(tint(SKIN.iron, 0.85)).box([0, 0.55, 0], 3.4, 1.1, 1.6, 0.06).box([0.2, 1.4, -0.3], 1.4, 0.7, 0.8, 0.06);
    b.use(BRASS).at([0.2, 1.45, 0.16], turnZ(Math.PI / 2), () => b.lathe([[-0.6, 0.14], [0.6, 0.14]], 14));
  });
  // Every speaker on this side of the plateau is wired to it.
  for (const [x, z] of [[-17.6, -48], [17.6, -40], [-15.5, 22], [-15.5, 38], [-21.4, -14]] as const) {
    const y = z < 5 ? LOW + 4.6 : 4.4, s = Math.sign(x);
    b.use(SKIN.iron).at([x - s * 0.3, y, z], turnZ(s * 1.35), () => b.lathe([[0, 0.12], [0.3, 0.16], [0.8, 0.5]], 14, false, false));
  }
}
/** One forecast: a strip of warm paper, with an open hand in it that only light finds. Lies in x and y, print toward +z. */
export const slip = () =>
  build((b) => {
    b.use({ ...PAPER, glow: 0.12 }).drape([[-0.085, 0.24, 0], [0, 0.243, 0.004], [0.085, 0.24, 0]], [[-0.085, -0.26, 0.012], [0, -0.262, 0.004], [0.085, -0.258, 0.01]], 5, 0.25);
    b.use(INK);
    for (let i = 0; i < 5; i++) pane(b, [-0.012 * (i % 2), 0.19 - i * 0.045, 0.012], [0.062 - 0.014 * (i % 2), 0, 0], [0, 0.006, 0], [0, 0, 1]);
    // A name, written in one stroke. Every loop of it is the same on all of them.
    b.tube(Array.from({ length: 22 }, (_, i): V3 => { const a = i * 0.62; return [-0.055 + i * 0.0053 + 0.009 * Math.sin(a * 2), -0.19 + 0.017 * Math.cos(a * 2) * (i < 6 ? 1.5 : 0.8), 0.016]; }), 0.0022, 4);
  });
export const handmark = () => build((b) => void (b.use({ ...AMBER, glow: 2.2 }), hand(b, [0, -0.13, 0.014], 0.13, [0, 1, 0], [1, 0, 0])));
/** Loose paper in the draught. */
export const scrap = () => build((b) => void b.use(PAPER).drape([[-0.05, 0.2, 0], [0.05, 0.2, 0]], [[-0.05, -0.2, 0.05], [0.05, -0.2, 0.02]], 4, 1));
/** The roller of the press, about its own middle, along x. */
export const roller = () => build((b) => void (b.use(tint(BRASS, 0.9)).at([0, 0, 0], turnZ(Math.PI / 2), () => b.lathe([[-1.7, 0.26], [1.7, 0.26]], 20)), b.use(INK).box([0, 0.24, 0], 3.2, 0.06, 0.1, 0.01)));
/** A shade as wide as the lane, on four small wheels. */
export const shadeframe = () =>
  build((b) => {
    b.use(SKIN.wood);
    for (const s of [-2.5, 0, 2.5]) b.box([s, 1.25, 0], 0.1, 2.3, 0.1, 0.01);
    b.box([0, 0.2, 0], 5.4, 0.12, 0.7, 0.02).box([0, 2.4, 0], 5.4, 0.1, 0.1, 0.01);
    b.use(SKIN.iron);
    for (const x of [-2.4, 2.4]) for (const z of [-0.3, 0.3]) b.at([x, 0.09, z], turnX(Math.PI / 2), () => b.lathe([[-0.03, 0.09], [0.03, 0.09]], 10));
    b.use(CLOTHS[0]).drape([[-2.6, 2.38, 0.07], [-1.3, 2.36, 0.09], [0, 2.38, 0.07], [1.3, 2.36, 0.09], [2.6, 2.38, 0.07]], [[-2.6, 0.5, 0.12], [-1.3, 0.44, 0.16], [0, 0.5, 0.12], [1.3, 0.44, 0.16], [2.6, 0.5, 0.12]], 7, 0.4, 0.1);
    b.use({ ...WHITE }).box([0, 1.5, 0.2], 0.9, 0.5, 0.01, 0.002);
  });
/** The water cart: a tank as long as a room, and a seat nobody is sitting on. Faces -z. */
export const watercart = () =>
  build((b) => {
    b.use(tint(SKIN.oldGold, 0.8)).at([0, 1.5, 0.2], turnX(Math.PI / 2), () => b.lathe([[-1.9, 0.5], [-1.7, 0.9], [1.7, 0.9], [1.9, 0.5]], 20));
    b.use(SKIN.iron);
    for (const z of [-1.2, 0, 1.2]) b.at([0, 1.5, z], turnX(Math.PI / 2), () => b.lathe([[-0.04, 0.93], [0.04, 0.93]], 22, false, false));
    b.box([0, 0.56, 0], 1.7, 0.14, 4.2, 0.03).tube([[0, 0.6, -2.1], [0, 0.9, -3.2]], 0.05, 6).tube([[-0.5, 0.95, -3.25], [0.5, 0.95, -3.25]], 0.035, 6);
    b.use(SKIN.wood);
    for (const x of [-0.98, 0.98]) for (const z of [-1.3, 1.3]) b.at([x, 0.5, z], turnZ(Math.PI / 2), () => b.lathe([[-0.06, 0.5], [0.06, 0.5]], 18));
    b.use({ ...SKIN.sea, glow: 0.4, c: [0.2, 0.44, 0.46] }).box([0.93, 1.5, 0], 0.02, 0.24, 2.4, 0.005).box([-0.93, 1.5, 0], 0.02, 0.24, 2.4, 0.005);
  });
/** The gate to the well: bars that go up. */
export const wellgate = () => build((b) => { b.use(SKIN.iron); for (let i = 0; i < 12; i++) b.box([-2.9 + i * 0.527, 1.7, 0], 0.07, 3.4, 0.07, 0.01); b.use(tint(SKIN.oldGold, 0.8)).box([0, 0.4, 0], 6.1, 0.14, 0.14, 0.02).box([0, 2.7, 0], 6.1, 0.14, 0.14, 0.02); });
/** Bone 0 the weight itself, bone 1 the ring it is pulled by. */
export const publicweight = () => build((b) => { b.use(tint(SKIN.iron, 0.7), 0).lathe([[-0.5, 0.3], [-0.44, 0.44], [0.3, 0.44], [0.4, 0.16]], 16).tube([[0, 0.4, 0], [0, 1.9, 0]], 0.02, 5); b.use(YELLOW, 1).tube(Array.from({ length: 17 }, (_, i): V3 => [Math.sin((i / 16) * 6.283) * 0.16, Math.cos((i / 16) * 6.283) * 0.16, 0]), 0.026, 7, false).tube([[0, 0.16, 0], [0, 1, 0]], 0.012, 5); });
/** What is under the plate: one block, and the marks of six streets cut in it. */
export const stampblock = () =>
  build((b) => {
    b.use(tint(SKIN.wood, 0.7)).box([0, 0, 0], 1.5, 0.2, 0.62, 0.02);
    b.use(INK).box([0, 0.105, 0], 1.42, 0.02, 0.54, 0.004);
    b.use({ ...BRASS, glow: 0.35 });
    const at = (i: number): V3 => [-0.55 + (i % 6) * 0.22, 0.12, 0];
    for (let i = 0; i < 6; i++) { const [x, y] = at(i); b.box([x, y, 0], 0.19, 0.012, 0.4, 0.004); }
    b.use(INK);
    for (let i = 0; i < 8; i++) { const a = i * 0.785; b.tube([[-0.55 + Math.sin(a) * 0.03, 0.13, Math.cos(a) * 0.03], [-0.55 + Math.sin(a) * 0.075, 0.13, Math.cos(a) * 0.075]], 0.006, 4); }
    hand(b, [-0.33, 0.13, 0.08], 0.13, [0, 0, -1], [1, 0, 0]);
    b.tube([[-0.19, 0.13, 0], [-0.11, 0.13, -0.06], [-0.03, 0.13, 0], [-0.11, 0.13, 0.06], [-0.19, 0.13, 0]], 0.007, 4);
    for (let k = 0; k < 3; k++) b.tube([[0.05, 0.13, -0.08 + k * 0.08], [0.11, 0.13, -0.05 + k * 0.08], [0.17, 0.13, -0.08 + k * 0.08]], 0.007, 4);
    b.tube([[0.27, 0.13, 0.1], [0.33, 0.13, -0.1], [0.39, 0.13, 0.1], [0.27, 0.13, 0.1]], 0.007, 4), b.tube([[0.49, 0.13, -0.09], [0.61, 0.13, -0.09], [0.61, 0.13, 0.09], [0.49, 0.13, 0.09], [0.49, 0.13, -0.09]], 0.007, 4);
  });
export const plateseven = () => build((b) => { b.use(BRASS).box([0, 0, 0], 1.5, 0.05, 0.62, 0.012); b.use(INK); for (let i = 0; i < 7; i++) b.box([-0.42 + i * 0.14, 0.03, 0], i % 3 === 1 ? 0.03 : 0.08, 0.008, 0.13, 0.002); b.use(SKIN.iron); for (const x of [-0.66, 0.66]) b.ball([x, 0.03, 0], 0.03, 6); });

// ——— the repair dock ———
export function dockDress(b: Builder) {
  const r = rand(733), F: Skin = { ...SKIN.hull, c: [0.4, 0.41, 0.43], metal: 0.4, rough: 0.5 } as Skin;
  DOCK.pads.forEach((p, i) => {
    b.use(tint(F, 0.8)).box([p.x, -0.32, p.z], p.w, 0.6, p.d, 0.1);
    const nx = Math.round(p.w / 2), nz = Math.round(p.d / 2), w = p.w / nx, d = p.d / nz;
    for (let a = 0; a < nx; a++) for (let c = 0; c < nz; c++) { b.use(tint(F, 0.78 + r() * 0.34)); pane(b, [p.x - p.w / 2 + (a + 0.5) * w, 0.002, p.z - p.d / 2 + (c + 0.5) * d], [w / 2 - 0.02, 0, 0], [0, 0, d / 2 - 0.02], [0, 1, 0]); }
    b.use(SKIN.iron);
    for (const s of [-1, 1]) b.box([p.x + s * p.w * 0.3, -1.3, p.z], 0.5, 1.6, p.d * 0.8, 0.1);
    b.tube([[p.x, -1.6, p.z], [p.x + (i % 2 ? 9 : -11), -26, p.z - 6]], 0.35, 8);
    b.use(YELLOW);
    for (const s of [-1, 1]) if (i < 3) b.box([p.x, 0.012, p.z + s * (p.d / 2 - 0.25)], p.w - 0.4, 0.02, 0.2, 0.004);
  });
  // The cabin of the last one: three walls, and where the fourth used to be.
  const W: Skin = { ...PAINT, c: [0.62, 0.62, 0.6] };
  b.use(W).box([-14.1, 2.5, -18.5], 0.4, 5, 31, 0.06).box([0, 2.5, -34.1], 28.4, 5, 0.4, 0.06).box([14.1, 2.5, -28], 0.4, 5, 12, 0.06).box([14.1, 2.5, -5.6], 0.4, 5, 5.2, 0.06);
  b.use(tint(W, 0.7)).box([0, 5.15, -25.2], 28.6, 0.3, 18, 0.08);
  for (let i = 0; i < 6; i++) b.use(SKIN.iron).box([0, 4.92, -33 + i * 3.1], 28, 0.18, 0.22, 0.03);
  // Torn along a line of rivets, the way paper tears.
  b.use(tint(W, 0.85));
  for (let i = 0; i < 9; i++) for (const [z, s] of [[-22, 1], [-8.2, -1]] as const) b.box([14.1, 0.4 + i * 0.55, z + s * r() * 0.8], 0.34, 0.5, 0.9 + r() * 0.9, 0.05);
  rail(b, 14, -16.2, 14, -8.2, 0);
  for (let z = -32; z < -4; z += 3.4) b.use(LINER).box([-13.86, 1.7, z], 0.1, 2.6, 2.9, 0.03), b.use(DARKWIN).box([-13.8, 2.1, z], 0.06, 0.9, 1.4, 0.02);
  // The console, and behind it a grille the size of a plate, which is all there is of her.
  b.use(tint(SKIN.hull, 0.7)).box([0, 0.55, -27.4], 9.4, 1.1, 1.2, 0.08);
  b.use(LINER).box([0, 1.12, -27.2], 9.2, 0.06, 0.9, 0.02);
  DOCK.prompts.forEach((q, i) => {
    b.use(SKIN.iron).box([q.x, 1.18, -27], 1.7, 0.08, 0.6, 0.02);
    b.use({ ...[AMBER, WHITE, SKIN.sea][i], glow: 1.3 } as Skin);
    if (i === 0) for (let k = 0; k < 4; k++) b.box([q.x - 0.45 + k * 0.3, 1.24, -26.95], 0.2, 0.03, 0.3, 0.006);
    if (i === 1) b.box([q.x, 1.24, -26.95], 1.1, 0.02, 0.36, 0.004);
    if (i === 2) for (const x of [-0.2, 0.2]) b.ball([q.x + x, 1.22, -26.95], [0.12, 0.04, 0.12], 10);
  });
  b.use(SKIN.iron).box([0, 1.95, -33.7], 2.4, 1.6, 0.4, 0.08).at([0, 2, -33.46], turnX(Math.PI / 2), () => b.lathe([[-0.03, 0.44], [0.05, 0.46]], 26));
  b.use(INK);
  for (let i = -3; i <= 3; i++) b.box([0, 2 + i * 0.1, -33.38], 2 * Math.sqrt(Math.max(0, 0.15 - i * i * 0.0133)), 0.035, 0.03, 0.005);
  // The horn that speaks to ships.
  b.use(SKIN.oldGold).at([DOCK.horn.x, DOCK.horn.y + 1, -32.6], turnX(Math.PI / 2), () => b.lathe([[-0.8, 0.14], [-0.2, 0.2], [0.7, 0.72]], 20, false, false));
  b.use(INK).at([DOCK.horn.x, DOCK.horn.y + 1, -32.5], turnX(Math.PI / 2), () => b.lathe([[0, 0.5], [0.01, 0.05]], 20));
  // The padded screen, and the breaker behind it.
  for (let i = 0; i < 6; i++) b.use(i % 2 ? CLOTHS[2] : tint(CLOTHS[2], 1.3)).box([-9.4, 1.3, -33.2 + i * 1.44], 0.3, 2.5, 1.38, 0.1);
  b.use(SKIN.iron).box([DOCK.breaker.x, 1.4, -33.7], 1, 1.3, 0.3, 0.05);
  DOCK.dead.forEach((d) => {
    b.at([d.x, 0, d.z], null, () => {
      b.use(SKIN.iron).lathe([[0, 0.4], [0.1, 0.34], [0.14, 0.12], [1.3, 0.1]], 12);
      b.use(tint(SKIN.oldGold, 0.8)).at([0, 1.6, 0], turnX(Math.PI / 2), () => b.lathe([[-0.3, 0.12], [0, 0.2], [0.24, 0.44]], 18, false, false));
    });
  });
  // Seats still bolted down, and one belt that has been done up on nobody.
  for (let i = 0; i < 4; i++) b.at([-11 + (i % 2) * 2, 0, -15 + Math.floor(i / 2) * 3], null, () => { b.use(LINER).box([0, 0.45, 0], 0.7, 0.14, 0.66, 0.05).box([0, 0.95, 0.32], 0.7, 1, 0.12, 0.05); if (i === 2) b.use(YELLOW).box([0, 0.56, 0], 0.72, 0.03, 0.08, 0.005); });
}
/** A lamp round the edge of a platform, along x, one long. */
export const edgelamp = () => build((b) => void b.use({ ...SKIN.sea, glow: 3 }).box([0, 0.04, 0], 1, 0.05, 0.1, 0.01));
/** A courier: twenty-two metres, white once, and mended where they all break. */
export const courier = () =>
  build((b) => {
    const sec = (z: number, w: number, h: number, y = 0): V3[] => Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * 6.283; return [Math.cos(a) * w, y + Math.sin(a) * h, z] as V3; });
    b.use(PAINT).loft([sec(-11, 0.3, 0.25, -0.3), sec(-7.5, 1.3, 1, -0.1), sec(-2.4, 2, 1.5)], { caps: [true, false] }).loft([sec(-1.5, 2, 1.5), sec(5, 2.1, 1.6), sec(9, 1.5, 1.2), sec(11, 1.1, 0.9)], { caps: [false, true] });
    b.use(PATCH).loft([sec(-2.5, 2.08, 1.58), sec(-1.4, 2.08, 1.58)], { flat: true, caps: false });
    b.use(YELLOW);
    for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.2; b.box([Math.cos(a) * 2.1, Math.sin(a) * 1.6, -1.95], 0.22, 0.22, 0.9, 0.04); }
    b.use(DARKWIN).box([0, 0.72, -7.4], 1.2, 0.34, 0.9, 0.08);
    b.use(SKIN.iron);
    for (const s of [-1, 1]) b.at([s * 2.5, -0.2, 7], turnX(Math.PI / 2), () => b.lathe([[-3, 0.6], [2, 0.8], [3.4, 0.55]], 12)), b.use(WHITE).box([s * 3.4, 0.1, 5], 3, 0.1, 2.4, 0.03), b.use(SKIN.iron);
    b.use(DARKWIN);
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) b.box([s * 2.02, 0.4, 0.6 + i * 1.3], 0.1, 0.4, 0.6, 0.03);
  });
export const courierlit = () => build((b) => { b.use({ ...AMBER, glow: 3 }); for (let i = 0; i < 5; i++) for (const s of [-1, 1]) b.box([s * 2.06, 0.4, 0.6 + i * 1.3], 0.1, 0.36, 0.56, 0.03); b.use({ ...SKIN.ember, glow: 4 }); for (const s of [-1, 1]) b.at([s * 2.5, -0.2, 10.4], turnX(Math.PI / 2), () => b.lathe([[0, 0.5], [0.06, 0.4]], 12)); });
/** One leaf of the far shed's door, its closing edge at x 0, going away to +x. */
export const shedjaw = () => build((b) => { b.use(tint(SKIN.darkHull, 1.2)).box([15, 0, 0], 30, 40, 2.4, 0.2); b.use(YELLOW); for (let i = 0; i < 8; i++) b.box([0.7, -17.5 + i * 5, 1.25], 1.4, 2.4, 0.06, 0.02); b.use(SKIN.iron); for (let i = 0; i < 5; i++) b.box([15, -16 + i * 8, 1.4], 29, 0.8, 0.5, 0.08); });
export const shedframe = () => build((b) => { b.use(tint(SKIN.darkHull, 0.7)); for (const s of [-1, 1]) b.box([s * 34, 0, 14], 8, 52, 34, 0.6), b.box([0, s * 24, 14], 76, 8, 34, 0.6); b.use({ ...SKIN.ember, glow: 3 }); for (const s of [-1, 1]) for (let i = 0; i < 6; i++) b.box([s * 29, -18 + i * 7, -3.2], 0.6, 1.6, 0.2, 0.03); });
/** A long white bandage, let go of at one end. */
export const repairstrip = () => build((b) => void b.use({ ...SKIN.linen, c: [0.93, 0.93, 0.9] }).drape(Array.from({ length: 5 }, (_, i): V3 => [0, 0.16 - i * 0.08, 0]), Array.from({ length: 5 }, (_, i): V3 => [7, 0.3 - i * 0.12, 0.4]), 26, 1.3));
/** The plate on the console: three words cut in it, and a slot. */
export const orderplate = () => build((b) => { b.use(BRASS).box([0, 0, 0], 0.62, 0.05, 0.3, 0.012); b.use(INK); for (let i = 0; i < 3; i++) b.box([0, 0.028, -0.08 + i * 0.075], 0.44 - i * 0.08, 0.008, 0.025, 0.002); b.use({ ...SKIN.crimson, glow: 0.6 }).box([0.25, 0.03, 0], 0.05, 0.01, 0.2, 0.002); });
/** Veyra from above, one unit across the middle: rock, with nothing lit on it. */
export const veyraball = () => build((b) => void b.use({ ...SKIN.bareRock, c: [0.5, 0.31, 0.19] }).ball([0, 0, 0], 1, 72));

// ——— Orris, a year on ———
/** Two straps that used to hold people down, a board, and whoever is small enough. Hangs from its origin; swings about it. */
export const swing = () => build((b) => { b.use(YELLOW); for (const s of [-0.28, 0.28]) b.box([s, -1.1, 0], 0.07, 2.2, 0.015, 0.004); b.use(SKIN.steel).box([0.28, -0.7, 0], 0.13, 0.1, 0.04, 0.01); b.use(SKIN.wood).box([0, -2.2, 0], 0.74, 0.05, 0.26, 0.015); });
export const swingframe = () => build((b) => { b.use(SKIN.iron); for (const x of [-3, 3]) for (const z of [-1, 1]) b.tube([[x, 0, z], [x, 2.7, 0]], 0.05, 6); b.tube([[-3.2, 2.7, 0], [3.2, 2.7, 0]], 0.055, 7); });
/** Glass that was hit once. Somebody has put a star where it went in. Faces +z. */
export const starpane = () =>
  build((b) => {
    b.use(SKIN.wood).box([0, 0.66, 0], 1.3, 0.1, 0.1, 0.02).box([0, -0.66, 0], 1.3, 0.1, 0.1, 0.02).box([-0.62, 0, 0], 0.1, 1.3, 0.1, 0.02).box([0.62, 0, 0], 0.1, 1.3, 0.1, 0.02);
    b.use({ ...AMBER, glow: 0.8 }).box([0, 0, -0.01], 1.2, 1.24, 0.02, 0.004);
    b.use(BRASS);
    for (let i = 0; i < 5; i++) { const a = i * 1.2566; b.tube([[0.12, 0.1, 0.02], [0.12 + Math.sin(a) * 0.2, 0.1 + Math.cos(a) * 0.2, 0.02]], (k) => 0.045 * (1 - k) + 0.004, 5); }
    for (const [x, y] of [[-0.5, 0.5], [0.55, -0.3], [-0.3, -0.58]]) b.tube([[0.12, 0.1, 0.015], [lerp(0.12, x, 0.5) + 0.05, lerp(0.1, y, 0.5), 0.015], [x, y, 0.015]], 0.006, 4);
  });
/** Seven ships drawn by a school, six lines and a seventh, and one more that goes to a house. */
export const fleetchart = () =>
  build((b) => {
    b.use(SKIN.wood).box([0, 0, -0.03], 3.4, 2, 0.05, 0.02);
    b.use({ ...PAPER, glow: 0.1 }).box([0, 0, 0], 3.2, 1.8, 0.02, 0.004);
    const line = (pts: [number, number][], s: Skin, w = 0.012) => b.use(s).tube(pts.map(([x, y]): V3 => [x, y, 0.015]), w, 4);
    for (let i = 0; i < 7; i++) { const x = -1.3 + i * 0.36; line([[x - 0.12, 0.6], [x + 0.12, 0.6], [x + 0.08, 0.7], [x - 0.08, 0.7], [x - 0.12, 0.6]], INK, 0.009); line([[x, 0.6], [lerp(x, -0.25, 0.8), -0.25]], INK, 0.006); }
    line(Array.from({ length: 13 }, (_, i): [number, number] => [-0.25 + Math.cos((i / 12) * 6.283) * 0.75, -0.35 + Math.sin((i / 12) * 6.283) * 0.13]), INK, 0.01);
    // The eighth is in another hand, and in crayon.
    const RED: Skin = { ...SKIN.crimson, c: [0.75, 0.14, 0.06] };
    line([[0.45, -0.38], [0.8, -0.5], [1.05, -0.62]], RED, 0.018);
    line([[1, -0.8], [1, -0.55], [1.17, -0.38], [1.34, -0.55], [1.34, -0.8], [1, -0.8]], RED, 0.018);
    line([[1.13, -0.8], [1.13, -0.66], [1.22, -0.66], [1.22, -0.8]], RED, 0.012);
  });
/** One of the two latches on the old receiver's line: bone 0 the post, bone 1 the arm that drops. */
export const latchpost = () => build((b) => { b.use(tint(SKIN.iron, 0.9), 0).box([0, 0.55, 0], 0.3, 1.1, 0.3, 0.04).box([0, 0.04, 0], 0.7, 0.08, 0.7, 0.02); b.use(YELLOW, 0).box([0, 1.12, 0], 0.34, 0.05, 0.34, 0.01); b.use(YELLOW, 1).box([0, 0.36, 0], 0.09, 0.75, 0.07, 0.015); b.use(SKIN.wood, 1).ball([0, 0.76, 0], 0.085, 9); });
export const LATCH_AT = LATCHES;
/** The valley: level where people are going to live, a dry gully with a footbridge over it, and the old road going off. */
export const valley = () =>
  build((b) => {
    const r = rand(64), N = 46, G = LAND.bridge, soil: Skin = { ...SKIN.bone, c: [0.64, 0.45, 0.29], rough: 0.95 };
    const deep = (z: number) => { const m = (G.z0 + G.z1) / 2; return Math.max(0, 1 - ((z - m) / 9.4) ** 4); };
    const h = (x: number, z: number) => {
      const d = Math.hypot(x, z - LAND.z), out = Math.max(0, d - 70) / 700;
      return -11 * deep(z) * (1 + 0.1 * Math.sin(x * 0.2)) - 0.03 + Math.min(1, d / 160) ** 3 * (5 * Math.sin(x * 0.013 + 1) * Math.cos(z * 0.011) + 2 * Math.sin(x * 0.041) * Math.sin(z * 0.05)) + 90 * out * out * (0.6 + 0.4 * Math.sin(Math.atan2(x, z) * 5));
    };
    // Close together where somebody walks, further apart the further off.
    const axis = (i: number, c: number) => { const u = (i / N) * 2 - 1; return c + Math.sign(u) * (Math.abs(u) * 70 + Math.abs(u) ** 5 * 1500); };
    const zs = [...Array.from({ length: N + 1 }, (_, i) => axis(i, LAND.z)), ...Array.from({ length: 14 }, (_, i) => G.z1 - 0.4 + (i / 13) * (G.z0 - G.z1 + 0.8))].sort((a, c) => a - c), xs = Array.from({ length: N + 1 }, (_, i) => axis(i, 0));
    const p = (i: number, j: number): V3 => [xs[i], h(xs[i], zs[j]), zs[j]];
    const nrm = (i: number, j: number): V3 => { const x = xs[i], z = zs[j], e = 0.8, a = h(x + e, z) - h(x - e, z), c = h(x, z + e) - h(x, z - e), l = Math.hypot(a, 2 * e, c); return [-a / l, (2 * e) / l, -c / l]; };
    for (let j = 0; j + 1 < zs.length; j++) for (let i = 0; i < N; i++) {
      b.use(nrm(i, j)[1] < 0.86 && nrm(i, j + 1)[1] < 0.93 && Math.abs(zs[j] - (G.z0 + G.z1) / 2) < 12 ? tint({ ...SKIN.bareRock, c: [0.5, 0.33, 0.21] }, 0.85 + r() * 0.4) : tint(soil, 0.97 + 0.04 * Math.sin(xs[i] * 0.05 + zs[j] * 0.03)));
      b.tri(p(i, j), p(i, j + 1), p(i + 1, j + 1), nrm(i, j), nrm(i, j + 1), nrm(i + 1, j + 1)), b.tri(p(i, j), p(i + 1, j + 1), p(i + 1, j), nrm(i, j), nrm(i + 1, j + 1), nrm(i + 1, j));
    }
    // The old road: two ruts and the stones they threw out.
    for (const s of [-0.9, 0.9]) for (let i = 0; i < 26; i++) chalk(b, 22 + s + i * 1.6, -118 - i * 1.4, 22 + s + (i + 1) * 1.6, -118 - (i + 1) * 1.4, 0.02, 0.02, 0.14);
    for (let i = 0; i < 140; i++) { const a = r() * 6.283, d = 30 + r() * 120, x = Math.sin(a) * d, z = LAND.z + Math.cos(a) * d, w = 0.15 + r() ** 4 * 2.4; if (Math.abs(x) < 30 && z > -200 && z < -112) continue; b.use(tint(SKIN.bareRock, 0.8 + r() * 0.5)).ball([x, h(x, z) + w * 0.2, z], [w, w * 0.7, w * (0.7 + r() * 0.5)], 7); }
    // The footbridge: planks from six different streets.
    const l = G.z0 - G.z1 + 1;
    for (let i = 0; i < 48; i++) b.use(tint(i % 7 === 3 ? { ...SKIN.wood, c: [0.3, 0.42, 0.42] } : SKIN.wood, 0.7 + r() * 0.6)).box([0, -0.06, G.z0 + 0.5 - (i + 0.5) * (l / 48)], 3.3, 0.1, l / 48 - 0.03, 0.01);
    for (const s of [-1.7, 1.7]) {
      b.use(SKIN.wood);
      for (let i = 0; i <= 8; i++) b.box([s, 0.45, G.z0 + 0.4 - i * (l / 8.2)], 0.12, 1.3, 0.12, 0.015);
      b.use({ ...SKIN.linen, c: [0.7, 0.55, 0.33] }).tube(Array.from({ length: 33 }, (_, i): V3 => [s, 1.05 - 0.09 * Math.sin((i % 4) * 0.785 * 1), G.z0 + 0.4 - i * (l / 32.6)]), 0.028, 6);
      b.use(SKIN.iron).tube([[s * 0.8, -0.2, G.z0 + 0.6], [s * 0.8, -2.2, (G.z0 + G.z1) / 2], [s * 0.8, -0.2, G.z1 - 0.6]], 0.07, 6);
    }
  });
/** The winch at the ground end of the eighth line. Bone 0 stands; bone 1 is the drum, turning about x. */
export const groundwinch = () =>
  build((b) => {
    b.use(tint(SKIN.iron, 0.9), 0).box([0, 0.12, 0], 2.6, 0.24, 1.3, 0.05);
    for (const s of [-1, 1]) b.loft([[[s * 1.05 - 0.06, 0.2, -0.55], [s * 1.05 + 0.06, 0.2, -0.55], [s * 1.05 + 0.06, 0.2, 0.55], [s * 1.05 - 0.06, 0.2, 0.55]], [[s * 1.05 - 0.06, 1.05, -0.16], [s * 1.05 + 0.06, 1.05, -0.16], [s * 1.05 + 0.06, 1.05, 0.16], [s * 1.05 - 0.06, 1.05, 0.16]]], { flat: true });
    b.use({ ...SKIN.linen, c: [0.62, 0.42, 0.2] }, 1).at([0, 0, 0], turnZ(Math.PI / 2), () => { for (let i = 0; i < 14; i++) b.lathe([[-0.9 + i * 0.128, 0.3], [-0.84 + i * 0.128, 0.34], [-0.78 + i * 0.128, 0.3]], 16, false, false); });
    b.use(YELLOW, 1);
    for (let i = 0; i < 4; i++) b.at([1.2, 0, 0], turnX(i * 1.5708), () => b.box([0, 0.32, 0], 0.07, 0.64, 0.07, 0.015));
  });
/** A berth: four corner stakes with cloth on them, and a bell on a post in front. The bell is somebody else's model. */
export const berth = () => build((b) => { b.use(SKIN.wood); for (const x of [-5, 5]) for (const z of [-9, -1.6]) b.box([x, 0.7, z], 0.12, 1.4, 0.12, 0.015), b.use(CLOTHS[2]).drape([[x, 1.36, z], [x + 0.5, 1.36, z]], [[x, 1, z], [x + 0.44, 1, z]], 3, 1.2), b.use(SKIN.wood); chalk(b, -5, -9, 5, -9, 0.02, 0.02), chalk(b, -5, -1.6, 5, -1.6, 0.02, 0.02), chalk(b, -5, -9, -5, -1.6, 0.02, 0.02), chalk(b, 5, -9, 5, -1.6, 0.02, 0.02); b.use(SKIN.wood).box([1.4, 1.2, 0], 0.14, 2.4, 0.14, 0.02).box([0.8, 2.36, 0], 1.4, 0.12, 0.14, 0.02); });
/** The table with the valley on it. */
export const maptable = () =>
  build((b) => {
    b.use(SKIN.wood).box([0, 0.86, -1.1], 2.6, 0.07, 1.5, 0.02);
    for (const x of [-1.2, 1.2]) for (const z of [-1.75, -0.45]) b.box([x, 0.42, z], 0.09, 0.84, 0.09, 0.01);
    b.use(PAPER).box([0, 0.9, -1.1], 2.2, 0.012, 1.2, 0.003);
    b.use(INK).tube([[-0.9, 0.91, -0.7], [-0.4, 0.91, -1], [0.2, 0.91, -0.9], [0.9, 0.91, -1.4]], 0.007, 4).tube([[-0.8, 0.91, -1.5], [0, 0.91, -1.35], [0.4, 0.91, -1.6]], 0.005, 4);
  });
export const maproad = () => build((b) => void b.use({ ...SKIN.crimson, c: [0.72, 0.13, 0.06] }).tube([[-1, 0.915, -1.2], [-0.5, 0.915, -1.25], [0, 0.915, -1.1], [0.5, 0.915, -1.2], [1, 0.915, -1.05]], 0.012, 4));
/** The clerk's veto: heavy, with a wooden handle and one word on its foot. */
export const vetostamp = () => build((b) => { b.use(BRASS).lathe([[0, 0.12], [0.05, 0.12], [0.08, 0.05], [0.12, 0.03]], 14); b.use(tint(SKIN.wood, 0.6)).lathe([[0.12, 0.035], [0.18, 0.045], [0.26, 0.05], [0.29, 0.02]], 12); });
/** What the stamp came in, open, on a stool. */
export const stampcase = () => build((b) => { b.use(SKIN.wood).box([0, 0.48, 0], 0.5, 0.96, 0.5, 0.03).box([0, 1, 0.12], 0.44, 0.1, 0.3, 0.02).box([0, 1.16, -0.05], 0.44, 0.3, 0.03, 0.01); b.use({ ...SKIN.crimson, c: [0.4, 0.05, 0.05] }).box([0, 1.052, 0.12], 0.38, 0.01, 0.24, 0.003); });
/** A receiver put up for a settlement that hasn't said anything yet: a post, and a horn that listens. Faces +z. */
export const homereceiver = () => build((b) => { b.use(tint(SKIN.iron, 0.9)).lathe([[0, 0.5], [0.12, 0.42], [0.18, 0.14], [1.6, 0.1]], 14); b.use(tint(SKIN.oldGold, 0.9)).at([0, 1.95, 0], turnX(Math.PI / 2), () => b.lathe([[-0.45, 0.12], [0, 0.22], [0.4, 0.62]], 22, false, false)); b.use(INK).at([0, 1.95, 0.02], turnX(Math.PI / 2), () => b.lathe([[0, 0.24], [0.01, 0.02]], 18)); b.use(YELLOW).box([0, 1.2, 0.14], 0.3, 0.2, 0.04, 0.01); });
/** The house the kettle is in: one room, its front open to the evening, and a stove. Front toward +z. */
export const lasthouse = () =>
  build((b) => {
    const W = WALLS[1];
    b.use(tint(SKIN.sandstone, 0.7)).box([0, 0.06, -2.6], 6.6, 0.14, 5.6, 0.03);
    b.use(W).box([-3.2, 1.5, -2.6], 0.3, 2.9, 5.2, 0.05).box([3.2, 1.5, -2.6], 0.3, 2.9, 5.2, 0.05).box([0, 1.5, -5.1], 6.4, 2.9, 0.3, 0.05).box([-2.2, 1.5, 0], 2.2, 2.9, 0.3, 0.05).box([2.7, 1.5, 0], 1.3, 2.9, 0.3, 0.05).box([0.5, 2.6, 0], 3.2, 0.7, 0.3, 0.05);
    b.use(tint(SKIN.wood, 0.8)).box([0, 3.05, -2.5], 7.2, 0.2, 6.2, 0.05);
    b.use(SKIN.iron).box([-1.9, 0.5, -4.4], 1.1, 0.8, 0.8, 0.06).tube([[-1.9, 0.9, -4.7], [-1.9, 3.6, -4.7]], 0.09, 8);
    b.use({ ...SKIN.ember, glow: 3.4 }).box([-1.9, 0.44, -3.99], 0.5, 0.26, 0.02, 0.005);
    b.use(SKIN.wood).box([1.2, 0.74, -3], 1.5, 0.07, 0.9, 0.02).box([0.6, 0.37, -3], 0.08, 0.72, 0.7, 0.01).box([1.8, 0.37, -3], 0.08, 0.72, 0.7, 0.01);
    for (const x of [0.9, 1.5]) b.use(CLOTHS[1]).at([x, 0.78, -3], null, () => b.lathe([[0, 0.05], [0.09, 0.06]], 12, false));
    b.use({ ...AMBER, glow: 2 }).ball([0, 2.5, -2.6], 0.1, 8);
    void block;
  });

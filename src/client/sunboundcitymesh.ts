/**
 * SUNBOUND, Reenacted: High Orris as models. The part people fight through is `crownDress`, built
 * where the tables in sunboundshore.ts put its walls; the rest of the capital (`highorris`) is one
 * model seen from the beach, from Seven on the way up, and from the plaza, always the same city.
 * Origins: the bridge's own deck, which is level with the streets.
 */
import { lerp, type V3 } from "../shared/sunbound.ts";
import { CITY, CROWN } from "../shared/sunboundshore.ts";
import { SKIN, build, rand, tint, turnX, turnY, turnZ, type Builder, type Skin } from "./sunboundmesh.ts";
import { AMBER, DARKWIN, WHITE, block, pane } from "./sunboundorriskit.ts";
import { COOL, PALEWALL, PIER, SHINE } from "./sunboundshoremesh.ts";

const IVORYWALL: Skin = { ...SKIN.sandstone, c: [0.66, 0.68, 0.67], rough: 0.5 },
  COLD: Skin = { ...SKIN.hull, c: [0.3, 0.34, 0.36], metal: 0.6, rough: 0.45 },
  CERAMIC: Skin = { ...SKIN.ivory, c: [0.95, 0.94, 0.9], rough: 0.2 },
  SLATE: Skin = { ...SKIN.darkStone, c: [0.24, 0.26, 0.27], rough: 0.4 },
  LIFT: Skin = { ...SKIN.ember, c: [0.62, 0.86, 1], glow: 7 },
  BRASS: Skin = { ...SKIN.gold, c: [0.72, 0.55, 0.28] },
  LAMP: Skin = { ...AMBER, c: [1, 0.74, 0.42], glow: 5 },
  TREAD: Skin = { ...SKIN.sandstone, c: [0.6, 0.63, 0.62], rough: 0.7 };
/** Middle of the hanging city, from the bridge's deck, and how wide it is. */
const MID = { x: 0, z: -178, r: 232 };
/** The seven lift engines: one under the middle, six round it. */
export const ENGINES: readonly V3[] = [[MID.x, -92, MID.z], ...Array.from({ length: 6 }, (_, i): V3 => { const a = (i / 6) * Math.PI * 2 + 0.52; return [MID.x + Math.sin(a) * 148, -70, MID.z + Math.cos(a) * 148]; })];
const onStreets = (x: number, z: number) => Math.abs(x) < 47 && z > -62;
/** A tower of the capital: fins up its sides, narrow lights between them, a flat or stepped head. */
function tower(b: Builder, r: () => number, x: number, z: number, w: number, d: number, h: number) {
  const s = tint(IVORYWALL, 0.5 + r() * 0.42);
  b.use(s);
  block(b, x, -6, z, w, h + 6, d);
  if (r() < 0.5) block(b, x, h, z, w * 0.66, h * 0.22, d * 0.66), b.use(COLD), block(b, x, h * 1.22, z, w * 0.12, h * 0.2, w * 0.12);
  else b.use(COLD), block(b, x, h, z, w * 1.08, 1.2, d * 1.08);
  const n = Math.max(1, Math.round(w / 3.4)), m = Math.max(1, Math.round(d / 3.4)), rows = Math.max(1, Math.floor(h / 5.5));
  for (let i = 0; i <= n; i++) for (const q of [-1, 1]) b.use(tint(s, 1.2)), block(b, x - w / 2 + (i / n) * w, -2, z + q * (d / 2 + 0.3), 0.5, h + 1.4, 0.7, false);
  for (let j = 0; j < rows; j++) for (let i = 0; i < n + m; i++) for (const q of [-1, 1]) {
    if (r() < 0.52) continue;
    b.use(r() < 0.8 ? { ...SHINE, glow: 1.1 + r() * 1.8 } : { ...COOL, glow: 1.4 });
    const y = 3 + j * 5.5, a = i < n;
    pane(b, a ? [x - w / 2 + ((i + 0.5) / n) * w, y, z + q * (d / 2 + 0.06)] : [x + q * (w / 2 + 0.06), y, z - d / 2 + ((i - n + 0.5) / m) * d], a ? [0.7, 0, 0] : [0, 0, 0.7], [0, 1.6, 0], a ? [0, 0, q] : [q, 0, 0]);
  }
}
export const highorris = () => build((b) => {
  const r = rand(1500), circle = (rad: number, y: number, k = 0): V3[] => Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * Math.PI * 2, q = rad * (1 + k * (((i * 7) % 5) / 5 - 0.4)); return [MID.x + Math.sin(a) * q, y, MID.z + Math.cos(a) * q]; });
  // The dish it stands in, ribbed underneath, with seven sockets.
  b.use(SLATE).loft([circle(MID.r - 14, -0.6), circle(MID.r, -2.4)], { caps: false });
  b.use(PALEWALL).loft([circle(MID.r, -2.4), circle(MID.r + 2, -12), circle(MID.r - 26, -24)], { caps: false });
  b.use(COLD).loft([circle(MID.r - 26, -24), circle(168, -44, 0.05), circle(96, -62, 0.05), circle(30, -72)], { caps: false });
  b.use(tint(COLD, 0.7));
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, at = (q: number, y: number): V3 => [MID.x + Math.sin(a) * q, y, MID.z + Math.cos(a) * q]; b.tube([at(MID.r - 8, -20), at(170, -47), at(96, -66), at(24, -76)], 1.7, 5); }
  // Streets: a floor of slate, but for the piece that people really stand on.
  b.use(SLATE);
  const step = 23.5;
  for (let x = -235; x < 235; x += step) for (let z = MID.z - 235; z < MID.z + 235; z += step) { const cx = x + step / 2, cz = z + step / 2; if (Math.hypot(cx - MID.x, cz - MID.z) > MID.r - 6 || onStreets(cx, cz)) continue; b.use(tint(SLATE, 0.75 + r() * 0.4)).quad([x, -0.5, z], [x, -0.5, z + step], [x + step, -0.5, z + step], [x + step, -0.5, z], [0, 1, 0]); }
  // Districts: taller toward the middle, in seven wedges with an avenue between each.
  for (let i = 0; i < 230; i++) {
    const a = r() * Math.PI * 2, q = Math.sqrt(0.04 + r() * 0.96) * (MID.r - 18), x = MID.x + Math.sin(a) * q, z = MID.z + Math.cos(a) * q;
    if (onStreets(x, z - 9) || onStreets(x, z + 9) || (Math.abs(x) < 58 && z > -74) || Math.abs(((a * 7) / (Math.PI * 2)) % 1 - 0.5) < 0.08) continue;
    const near = 1 - q / MID.r, w = 9 + r() * 11;
    tower(b, r, x, z, w, w * (0.7 + r() * 0.5), 14 + near * 62 + r() * 24);
  }
  // The regent's needle, and a ring of light round its waist.
  tower(b, r, MID.x, MID.z - 10, 34, 34, 128);
  b.use({ ...COOL, glow: 3 }).at([MID.x, 104, MID.z - 10], null, () => b.lathe([[-1.2, 27], [0, 28], [1.2, 27], [0, 26], [-1.2, 27]], 32, true, false));
  // Seven bells under it, and counterweights fifteen storeys high on their chains.
  for (const [i, e] of ENGINES.entries()) {
    const k = i ? 1 : 1.35;
    b.at(e, null, () => {
      b.use(COLD).lathe([[34, 14 * k], [20, 22 * k], [2, 25 * k], [-16, 30 * k], [-20, 31 * k]], 26, false, false);
      b.use(tint(COLD, 0.6)).lathe([[-20, 30 * k], [-14, 28 * k], [4, 21 * k], [6, 2]], 26, false, false);
      b.use(BRASS).lathe([[-3, 26 * k], [0, 27 * k], [3, 26 * k]], 26, true, false);
      for (let j = 0; j < 8; j++) b.use(COLD).at([0, 0, 0], turnY((j / 8) * Math.PI * 2), () => b.box([26 * k, 8, 0], 3, 30, 2.4, 0.4));
    });
    if (!i) continue;
    const a = ((i - 0.5) / 6) * Math.PI * 2 + 0.52, x = MID.x + Math.sin(a) * 176, z = MID.z + Math.cos(a) * 176;
    b.use(SKIN.iron);
    for (const s of [-1, 1]) b.tube([[x + s * 5, -30, z], [x + s * 5, -118, z]], 0.7, 5);
    b.use(PALEWALL).box([x, -142, z], 15, 50, 15, 1.4).use(COLD).box([x, -116, z], 17, 3, 17, 0.6).box([x, -168, z], 17, 3, 17, 0.6);
    for (let q = 0; q < 14; q++) b.use({ ...SHINE, glow: 2 }), pane(b, [x + (q % 2 ? 7.6 : -7.6), -122 - q * 3, z + ((q * 5) % 9) - 4], [0, 0, 0.7], [0, 0.8, 0], [q % 2 ? 1 : -1, 0, 0]);
  }
  // Suspended streets between districts, over the drop on the near side.
  for (const [x0, x1, z, y] of [[-196, -58, -36, -3], [58, 196, -44, -3], [-150, -52, -8, -14], [52, 146, -14, -12]]) { b.use(PALEWALL).box([(x0 + x1) / 2, y, z], x1 - x0, 1.4, 7, 0.2); b.use(COLD); for (let x = x0; x <= x1; x += 11.5) b.tube([[x, y, z - 3.4], [x, y + 9, z - 3.4], [x + 5.7, y + 5, z - 3.4]], 0.24, 5).tube([[x, y, z + 3.4], [x, y + 9, z + 3.4], [x + 5.7, y + 5, z + 3.4]], 0.24, 5); for (let x = x0 + 6; x < x1; x += 23) b.use(SHINE).box([x, y + 4, z + 3.5], 0.8, 0.8, 0.2, 0.05); }
});
/** Light under one of the lift bells. Drawn once for each, brighter when they burn. */
export const liftfire = () => build((b) => { b.use(LIFT).lathe([[-12, 22], [-14, 20]], 24).use({ ...LIFT, glow: 3 }).lathe([[-14, 21], [-44, 12], [-86, 1]], 20, false, false); });

/** Everything between the bridge and the hall that never moves. */
export function crownDress(b: Builder) {
  const r = rand(26), C = CITY, paveTo = (x0: number, x1: number, z0: number, z1: number, y: number, size: number, s: Skin) => { for (let x = x0; x < x1 - 0.1; x += size) for (let z = z0; z < z1 - 0.1; z += size) b.use(tint(s, 0.75 + r() * 0.45)).box([x + size / 2, y - 0.1, z + size / 2], size - 0.05, 0.2, size - 0.05, 0.03); };
  // ——— the bridge: a spine, ribs, a rail each side, and nothing under it ———
  const w = C.bridge.w, z0 = C.bridge.z1, z1 = C.bridge.z0;
  paveTo(-w / 2, w / 2, z0, z1, 0, 1.5, PIER);
  b.use(COLD).box([0, -1.4, (z0 + z1) / 2], 2.6, 2.4, z1 - z0, 0.4);
  for (let z = z0 + 2; z < z1; z += 5) { b.loft([[-w / 2, -0.3, 0.3], [-1.6, -2.3, 0.6], [1.6, -2.3, 0.6], [w / 2, -0.3, 0.3]].map(([x, y, d]) => [[x, y, z - d], [x, y, z + d], [x, y + 0.3, z + d], [x, y + 0.3, z - d]] as V3[]), { flat: true }); for (const s of [-1, 1]) { b.use(IVORYWALL).box([(s * w) / 2, 0.6, z], 0.34, 1.3, 0.5, 0.06); b.use(COOL).box([s * (w / 2 - 0.18), 0.22, z], 0.03, 0.1, 0.34, 0.005); b.use(COLD); } }
  for (const s of [-1, 1]) b.use(BRASS).tube([[(s * w) / 2, 1.22, z0], [(s * w) / 2, 1.22, z1]], 0.07, 7).use(COLD).tube([[(s * w) / 2, 0.7, z0], [(s * w) / 2, 0.7, z1]], 0.04, 5);
  // Its gate end, where Seven's arm bites; and the frame the barrier runs in.
  b.use(COLD).box([0, -0.35, 94.5], 5.2, 0.5, 6.4, 0.08);
  const e = C.ramp.gate;
  for (const s of [-1, 1]) {
    b.box([s * e.x, e.h - 1.45, e.z], e.w, 2.9, e.w, 0.1).box([(s * (e.x + w / 2)) / 2, 0.56, z1], w / 2 - e.x, 1.12, 0.16, 0.03).use(BRASS).box([(s * (e.x + w / 2)) / 2, 1.18, z1], w / 2 - e.x + 0.2, 0.1, 0.24, 0.03);
    b.use(LAMP).box([s * e.x, e.h - 0.3, e.z + e.w / 2 + 0.02], 0.5, 0.12, 0.06, 0.02).box([s * e.x, e.h - 0.3, e.z - e.w / 2 - 0.02], 0.5, 0.12, 0.06, 0.02).use(COLD);
    b.use(IVORYWALL).box([s * 4.9, 2.6, C.barrier.z], 0.9, 6.4, 1.5, 0.1).use(COLD);
  }
  b.use(IVORYWALL).box([0, 5.6, C.barrier.z], 10.6, 0.8, 1.5, 0.12).use(COOL).box([0, 5.1, C.barrier.z], 8, 0.08, 0.3, 0.02);
  // ——— the gatehouse: two rooms, a wheel in each, and a passage between ———
  const wall = (x: number, z: number, ww: number, d: number, h: number, s = IVORYWALL) => {
    const along = ww >= d, l = along ? ww : d, n = Math.max(1, Math.round(l / 2.6));
    b.use(tint(s, 0.7)).box([x, h / 2, z], ww, h, d, 0.05);
    for (let i = 0; i < n; i++) { const u = ((i + 0.5) / n - 0.5) * l; b.use(tint(s, 0.95 + r() * 0.2)); along ? b.box([x + u, h * 0.5, z], l / n - 0.3, h * 0.86, d + 0.14, 0.05) : b.box([x, h * 0.5, z + u], ww + 0.14, h * 0.86, l / n - 0.3, 0.05); }
    b.use(COLD).box([x, h + 0.16, z], ww + 0.3, 0.32, d + 0.3, 0.06).box([x, 0.2, z], ww + 0.2, 0.4, d + 0.2, 0.05);
  };
  paveTo(-14.4, 14.4, 26, 40, 0, 1.6, PIER);
  for (const s of [-1, 1]) {
    wall(s * 13, 40, 17, 1, 8);
    wall(s * 14.4, 33, 1, 14, 8);
    wall(s * 10.4, C.gate.z, 9, 1.4, 9);
    b.use(tint(IVORYWALL, 0.6)).box([s * 10, 8.5, 33], 11, 0.6, 15, 0.1);
    b.use(SHINE).box([s * 14, 3.2, 33.4], 0.1, 0.6, 1.6, 0.02).box([s * 5.6, 5.4, 39.4], 0.6, 0.16, 0.1, 0.02);
    // Towers either side of the arch.
    b.use(IVORYWALL).loft([[0, 3.2], [16, 2.7], [22, 1.6]].map(([y, q]) => Array.from({ length: 8 }, (_, i) => { const a = ((i + 0.5) / 8) * Math.PI * 2; return [s * 17.4 + Math.cos(a) * q, y - 1, 27 + Math.sin(a) * q] as V3; })), { flat: true });
    b.use(COOL); for (let y = 4; y < 15; y += 3.4) b.box([s * 17.4, y, 29.9], 0.3, 1.5, 0.1, 0.02);
  }
  // ——— the plaza: rings of dark and pale stone round the column ———
  const cx = C.column.x, cz = C.column.z;
  for (let x = -35; x < 35; x += 2) for (let z = -57; z < 25; z += 2) { const d = Math.hypot(x + 1 - cx, z + 1 - (-17)), dark = d % 8 < 1.7; b.use(tint(dark ? SLATE : PIER, 0.78 + r() * 0.36)).box([x + 1, -0.1, z + 1], 1.95, 0.2, 1.95, 0.025); }
  // Arcades: an arch every eight metres, a walk above it, tall windows behind.
  const arcade = (s: number, a: number, c: number) => {
    b.use(tint(IVORYWALL, 0.62)).box([s * 34.6, 5, (a + c) / 2], 0.8, 10, c - a, 0.05);
    for (let z = a + 4; z < c - 3; z += 8) {
      for (const q of [-3.6, 3.6]) b.use(IVORYWALL).at([s * 33.6, 0, z + q], null, () => b.lathe([[0, 0.72], [0.4, 0.72], [0.5, 0.5], [5.4, 0.44], [5.7, 0.7], [6.1, 0.74]], 10));
      b.use(tint(IVORYWALL, 1.06)).tube(Array.from({ length: 11 }, (_, i) => { const u = (i / 10) * Math.PI; return [s * 33.6, 6 + Math.sin(u) * 2.4, z - Math.cos(u) * 3.6] as V3; }), 0.42, 6);
      b.use(r() < 0.6 ? { ...SHINE, glow: 0.9 } : DARKWIN).box([s * 34.16, 3.1, z], 0.06, 3.6, 2.2, 0.02);
      b.use(COLD).box([s * 34.1, 3.1, z], 0.1, 3.7, 0.1, 0.02).box([s * 34.1, 3.4, z], 0.1, 0.1, 2.3, 0.02);
    }
    b.use(COLD).box([s * 33.7, 9.4, (a + c) / 2], 2.2, 0.5, c - a, 0.08).box([s * 33.7, 10.4, (a + c) / 2], 0.2, 1.4, c - a, 0.04);
  };
  arcade(-1, -56, 24);
  arcade(1, -40, 24);
  wall(-24, 24, 20, 1, 10);
  wall(24, 24, 20, 1, 10);
  for (const z of [-24, -8, 8]) for (const s of [-1, 1]) b.use(IVORYWALL).at([s * 28, 0, z], null, () => { b.lathe([[0, 1.15], [0.6, 1.15], [0.7, 0.8], [8.2, 0.7], [8.6, 1.1], [9, 1.15]], 16); b.use({ ...COOL, glow: 2.6 }).lathe([[9, 0.4], [9.9, 0.55], [10.1, 0.2]], 12); });
  // The hall behind: a cliff of ivory with the closed crescent over its door.
  wall(-12, -56, 44, 1.4, 12);
  b.use(tint(IVORYWALL, 0.75)).box([-12, 20, -62], 46, 17, 10, 0.6);
  for (let x = -32; x < 9; x += 4) b.use(IVORYWALL).box([x, 17, -56.6], 1.1, 23, 1, 0.12), b.use(r() < 0.6 ? { ...SHINE, glow: 1.2 } : DARKWIN).box([x + 2, 16, -56.7], 1.5, 6, 0.1, 0.03);
  b.use(CERAMIC).loft([0, 1].map((k) => Array.from({ length: 25 }, (_, i) => { const a = lerp(-2.3, 2.3, i / 24), q = k ? 2.4 : 3.6; return [Math.sin(a) * q, 9.6 - Math.cos(a) * q + (k ? 0.9 : 0), -55.1] as V3; })), { open: true });
  b.use(COLD).box([28, 0.6, -56], 12, 1.2, 1.4, 0.1);
  // The dais, three steps up, and a lectern broken off at the foot of it.
  const dx = C.dais.x;
  for (let i = 0; i < 6; i++) b.use(tint(IVORYWALL, 0.95 + (i % 2) * 0.12)).box([dx, 0.1 + i * 0.2, -42 - i * 0.5], 12, 0.2, 0.62, 0.02);
  b.use(IVORYWALL).box([dx, 0.55, -50], 24, 1.2, 10.4, 0.06);
  for (let x = -11; x < 12; x += 2) for (let z = -54.4; z < -45; z += 2) b.use(tint(SLATE, 0.9 + r() * 0.5)).box([dx + x, 1.17, z], 1.94, 0.1, 1.94, 0.02);
  b.use(COLD).box([dx + 6, 1.8, -47], 1, 1.3, 0.8, 0.08, turnZ(0.2));
  // Balcony stairs, benches round the basin, and the relay that keeps talking.
  for (const [x, z] of [[-26, 12], [26, 6]]) b.use(tint(IVORYWALL, 0.8)).box([x, 0.5, z], 1, 1, 12, 0.08).use(SKIN.umber).box([x, 1.04, z], 0.9, 0.08, 11.6, 0.02);
  const q = C.relay;
  b.use(COLD).at([q.x, 0, q.z], null, () => { b.lathe([[0, 1.5], [0.4, 1.4], [0.5, 1], [3, 0.8], [3.4, 1.3]], 10, true); b.use(BRASS); for (let i = 0; i < 5; i++) b.at([0, 2.4, 0], turnY(i * 1.256), () => b.at([0, 0, 0.9], turnX(Math.PI / 2), () => b.lathe([[0, 0.1], [0.4, 0.2], [0.8, 0.5]], 10, false, false))); b.use({ ...AMBER, glow: 2.4 }).ball([0, 3.6, 0], 0.22, 8); });
  // The Heron's own ledge on the east side, with a rail round it.
  paveTo(34, 40, -53, -47, 0, 1.5, PIER);
  b.use(BRASS).tube([[39, 1.1, -46.8], [39, 1.1, -33.6]], 0.05, 6);
  for (let z = -46; z < -33; z += 2.6) b.use(COLD).box([39, 0.55, z], 0.1, 1.1, 0.1, 0.02);
}
/**
 * Seven's boarding ramp, let down on the bridge: pale treads you can see in the rain, a painted edge,
 * a lit rail each side and beams under it. Made from the same numbers as the floor and rails people
 * are stopped by (`CITY.ramp`), so what is drawn and what holds you are one thing. Origin: the bridge's deck.
 */
export const boardramp = () => build((b) => {
  const { z0, z1, w, rail } = CITY.ramp, r = rand(77), n = Math.round((z0 - z1) / 0.85), d = (z0 - z1) / n;
  for (let i = 0; i < n; i++) {
    const z = z1 + (i + 0.5) * d;
    b.use(tint(TREAD, 0.9 + r() * 0.2)).box([0, -0.05, z], w - 0.7, 0.1, d - 0.05, 0.02);
    // A raised batten on every tread, to put a boot against.
    b.use(COLD).box([0, 0.006, z], w - 1.1, 0.03, 0.07, 0.01);
    for (const s of [-1, 1]) b.use(i % 2 ? { ...SKIN.hull, c: [0.12, 0.12, 0.12] } : { ...SKIN.hull, c: [0.95, 0.66, 0.12], rough: 0.5 }).box([s * (w / 2 - 0.17), -0.04, z], 0.34, 0.12, d, 0.015);
  }
  for (const s of [-1, 0, 1]) b.use(COLD).box([s * (w / 2 - 0.4), -0.32, (z0 + z1) / 2], 0.3, 0.44, z0 - z1, 0.05);
  for (let z = z1 + 1.2; z < z0; z += 2.4) b.box([0, -0.4, z], w - 0.6, 0.22, 0.24, 0.04);
  for (const s of [-1, 1]) {
    const x = (s * (w + 0.2)) / 2;
    for (let i = 0; i <= 5; i++) { const z = z1 + 0.5 + ((z0 - z1 - 1) * i) / 5; b.use(IVORYWALL).box([x, rail / 2 - 0.05, z], 0.2, rail + 0.1, 0.2, 0.04).use(LAMP).box([x - s * 0.11, rail - 0.16, z], 0.05, 0.14, 0.14, 0.015); }
    b.use(BRASS).tube([[x, rail + 0.06, z1], [x, rail + 0.06, z0]], 0.07, 8).use(COLD).tube([[x, 0.68, z1], [x, 0.68, z0]], 0.045, 6).tube([[x, 0.34, z1], [x, 0.34, z0]], 0.045, 6);
  }
});
/** What closes the ship's end of it once she has gone: a gate of bars with a red lamp. */
export const boardgate = () => build((b) => {
  const { z0, w } = CITY.ramp;
  b.use(COLD); for (let i = 0; i <= 10; i++) b.box([(i / 10 - 0.5) * w, 1.45, z0], 0.12, 2.9, 0.16, 0.03);
  for (const y of [0.12, 1.5, 2.86]) b.box([0, y, z0], w + 0.3, 0.2, 0.26, 0.05);
  b.use({ ...SKIN.ember, c: [1, 0.16, 0.08], glow: 4 }).box([0, 1.5, z0 - 0.17], 0.9, 0.14, 0.05, 0.02);
});
/** The jammed barrier: a curtain of bars, lifted by Tavi and whoever is beside her. Origin at its foot. */
export const barrier = () => build((b) => { b.use(COLD); for (let x = -4.1; x <= 4.1; x += 0.68) b.box([x, 1.3, 0], 0.16, 2.6, 0.2, 0.03); for (const y of [0.14, 1.3, 2.5]) b.box([0, y, 0], 8.6, 0.24, 0.34, 0.05); b.use({ ...SKIN.crimson }).box([0, 1.3, 0.2], 1.3, 0.5, 0.04, 0.01); });
/** The great arch: two leaves of ivory hinged at the ground (bones 0 and 1), which lie down in the street when they give. */
export const greatarch = () => build((b) => { for (const [bone, s] of [[0, -1], [1, 1]] as const) { b.use(IVORYWALL, bone).box([s * 3, 4.4, 0], 5.9, 8.8, 0.7, 0.1); for (let i = 0; i < 4; i++) b.use(COLD, bone).box([s * 3, 1.3 + i * 2.1, 0.4], 5.4, 0.22, 0.14, 0.03).box([s * 3, 1.3 + i * 2.1, -0.4], 5.4, 0.22, 0.14, 0.03); b.use(CERAMIC, bone).loft([0, 1].map((k) => Array.from({ length: 13 }, (_, i) => { const a = lerp(0, 2.3, i / 12), q = k ? 1.5 : 2.2; return [s * Math.sin(a) * q, 5 - Math.cos(a) * q + (k ? 0.5 : 0), 0.44] as V3; })), { open: true }); } });
/** A gate wheel, facing +z, with a raised tick on its rim; the ring it is read against is `wheelring`. */
export const gatewheel = () => build((b) => { b.use(BRASS).tube(Array.from({ length: 31 }, (_, i) => { const a = (i / 30) * Math.PI * 2; return [Math.cos(a) * 0.72, Math.sin(a) * 0.72, 0] as V3; }), 0.055, 8, false); for (let i = 0; i < 5; i++) b.at([0, 0, 0], turnZ((i / 5) * Math.PI * 2), () => { b.box([0, 0.36, 0], 0.07, 0.7, 0.06, 0.015); b.use(COLD).box([0, 0.84, 0], 0.1, 0.16, 0.09, 0.02).use(BRASS); }); b.use(CERAMIC).box([0, 0.9, 0.05], 0.13, 0.3, 0.1, 0.02); b.use(COLD).at([0, 0, 0], turnX(Math.PI / 2), () => b.lathe([[-0.4, 0.13], [0.1, 0.16], [0.14, 0.08]], 12)); });
export const wheelring = () => build((b) => { b.use(IVORYWALL).at([0, 0, -0.22], turnX(Math.PI / 2), () => b.lathe([[-0.12, 1.24], [0.06, 1.24], [0.06, 1.05], [-0.12, 1.05]], 30, true, false)); for (let i = 0; i < 5; i++) b.at([0, 0, -0.14], turnZ((i / 5) * Math.PI * 2), () => b.use(i === 0 ? { ...AMBER, glow: 2.4 } : COLD).box([0, 1.14, 0], i ? 0.06 : 0.12, 0.17, 0.05, 0.01)); b.use(COLD).box([0, -1.1, -0.3], 0.5, 1.5, 0.4, 0.06); });
/**
 * One of the two last standards: a great red flag on a tall pole, the only red cloth in a square of
 * blue ones, with a lit band where the pole is to be cut. Bone 1 is the pole above the cut, with the cloth.
 */
export const laststandard = () => build((b) => {
  b.use(COLD, 0).lathe([[0, 0.7], [0.3, 0.6], [0.4, 0.16], [1.3, 0.13]], 10, true);
  b.use(COLD, 1).lathe([[1.3, 0.13], [7.6, 0.09], [7.9, 0.16], [8.2, 0.02]], 9).box([0, 7.4, 0], 3, 0.14, 0.14, 0.03);
  b.use({ ...AMBER, c: [1, 0.6, 0.18], glow: 5 }, 0).lathe([[1.08, 0.17], [1.28, 0.17]], 12, true);
  b.use({ ...AMBER, c: [1, 0.2, 0.08], glow: 5 }, 1).lathe([[7.95, 0.05], [8.05, 0.2], [8.3, 0.2], [8.4, 0.04]], 12, true);
  const n = 9;
  for (const s of [1, -1]) {
    b.use({ ...SKIN.linen, c: [0.72, 0.06, 0.035], glow: 0.14 }, 1);
    b.cloth = (p) => Math.min(0.8, Math.max(0, (7.3 - p[1]) * 0.24));
    b.loft(Array.from({ length: n }, (_, j) => Array.from({ length: 7 }, (_, i) => [lerp(-1.42, 1.42, i / 6) * s, 7.34 - j * 0.5, 0.06 * s] as V3)), { open: true });
    b.cloth = null;
  }
});
/** The signal column in the plaza. Its light is `columnlight`. Bone 1 the collar with the two handles, which goes round. */
export const signalcolumn = () => build((b) => {
  b.use(IVORYWALL, 0).lathe([[0, 1.5], [0.4, 1.5], [0.5, 1.1], [0.9, 1.05]], 20, true);
  b.lathe([[1.4, 1.02], [8.4, 0.72], [8.6, 1.05], [9, 1.05]], 20, true);
  b.use(BRASS, 1).lathe([[0.92, 1.12], [1, 1.2], [1.32, 1.2], [1.4, 1.1]], 24, true);
  for (const s of [-1, 1]) b.use(COLD, 1).tube([[s * 1.1, 1.12, 0], [s * 2.6, 1.12, 0]], 0.06, 7).use(SKIN.leather, 1).tube([[s * 1.95, 1.12, 0], [s * 2.62, 1.12, 0]], 0.08, 8);
  // The slot the seal goes in, facing the people.
  b.use(COLD, 0).box([0, 1.72, 1.04], 0.62, 0.5, 0.16, 0.04).use(DARKWIN, 0).box([0, 1.72, 1.13], 0.42, 0.28, 0.02, 0.01);
});
/** The column's own light: six bands, one for each city that has answered. */
export const columnband = () => build((b) => b.use({ ...AMBER, c: [1, 0.74, 0.42], glow: 5 }).lathe([[0, 0.98], [0.5, 0.95]], 20, true, false));
/** The command seal: a white disc with a crescent cut out of its edge. */
export const commandseal = () => build((b) => { b.use(CERAMIC).lathe([[0, 0.15], [0.03, 0.16], [0.05, 0.13]], 18); b.use(BRASS).lathe([[0.05, 0.08], [0.07, 0.07]], 14); });
export const fleetseal = () => build((b) => { b.use(SKIN.iron).box([0, 0, 0], 0.4, 0.26, 0.05, 0.02); b.use(BRASS); for (const s of [-1, 1]) b.box([s * 0.07, 0, 0.03], 0.05, 0.16, 0.02, 0.006, turnZ(s * 0.25)); });
/** Water draining out of the basin round the column: a sheet that sinks. One metre across. */
export const lowwater = () => build((b) => b.use({ ...SKIN.water, c: [0.03, 0.06, 0.07] }).quad([-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5], [0, 1, 0]));
/** Seven's boarding arm. Bones: 0 the root, 1 the reach, 2 the two jaws. Reaches toward -z from her nose. */
export const boardarm = () => build((b) => {
  b.use(SKIN.iron, 0).box([0, -0.3, 0], 2.2, 0.5, 1.6, 0.1);
  b.use(COLD, 1).box([0, -0.3, -3.2], 1.5, 0.3, 6.4, 0.06);
  for (const s of [-1, 1]) b.tube([[s * 0.7, -0.2, 0], [s * 0.7, 0.7, -0.4], [s * 0.7, 0.7, -6], [s * 0.7, -0.2, -6.4]], 0.06, 6);
  for (const s of [-1, 1]) b.use({ ...SKIN.hull, c: [0.7, 0.45, 0.1] }, 2).box([s * 0.8, -0.35, 0], 0.4, 0.7, 1.2, 0.1).box([s * 0.55, -0.7, -0.4], 0.8, 0.24, 0.5, 0.05);
});
/** A great tilted plate of the plaza's roof engine, for the pillar that shades the players: `slidepillar`. */
export const slidepillar = () => build((b) => { b.use(IVORYWALL).lathe([[0, 1.3], [0.5, 1.3], [0.6, 0.95], [5, 0.85], [5.4, 1.2]], 16); b.use({ ...COOL, glow: 1.4 }).lathe([[2.6, 0.93], [2.9, 0.92]], 16, true, false); });
/** A receipt out of the column: long, white, with one line that matters. */
export const receipt = () => build((b) => { b.use({ ...SKIN.linen, c: [0.95, 0.94, 0.9] }).box([0, 0, 0], 0.12, 0.34, 0.004, 0.001); b.use(SKIN.charcoal); for (let i = 0; i < 9; i++) b.box([i % 3 ? -0.005 : 0.01, 0.14 - i * 0.033, 0.003], i === 6 ? 0.1 : 0.07 + (i % 3) * 0.01, i === 6 ? 0.012 : 0.006, 0.002, 0.0005); });
void CROWN; void WHITE;

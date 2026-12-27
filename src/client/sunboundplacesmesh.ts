/**
 * SUNBOUND: models for the places of the later missions. Everything you can touch or stand on is
 * built from the tables in sunboundplaces.ts, the same ones the server collides against, so a wall
 * is where it looks. Dressing (roofs, crowds, a throne) stays out of reach of anybody walking.
 */
import { lerp, type Q4, type V3 } from "../shared/sunbound.ts";
import { CHANNELS, DOORS, HAMMER, NAMES, PLACES, SHARDS, WALK_LENGTH, walkPoint, type PBox, type Place, type Style } from "../shared/sunboundplaces.ts";
import { heronCabin } from "./sunboundorrismesh.ts";
import { archiveDress } from "./sunboundarchivemesh.ts";
import { quayDress } from "./sunboundquaymesh.ts";
import { dockDress, marketDress } from "./sunboundaftermesh.ts";
import { shoreDress } from "./sunboundshoremesh.ts";
import { crownDress } from "./sunboundcitymesh.ts";
import { SKIN, build, rand, tint, turnX, turnY, turnZ, type Builder, type Skin } from "./sunboundmesh.ts";

const sq = (y: number, q: number, t = q, x = 0, z = 0): V3[] => [[x + q, y, z + t], [x - q, y, z + t], [x - q, y, z - t], [x + q, y, z - t]];
const lit = (c: V3, glow: number): Skin => ({ ...SKIN.ember, c, glow });
const MOLTEN = lit([1, 0.36, 0.08], 3.4),
  COLD = lit([0.45, 0.8, 0.95], 2.4),
  SUNLIT = lit([1, 0.78, 0.4], 3),
  BARK: Skin = { ...SKIN.wood, c: [0.2, 0.18, 0.165], rough: 0.95 },
  LEAF: Skin = { ...SKIN.umber, c: [0.13, 0.21, 0.13] },
  MOONROCK: Skin = { ...SKIN.bareRock, c: [0.2, 0.2, 0.225] },
  WEED: Skin = { ...SKIN.umber, c: [0.09, 0.19, 0.16] };
const LOOK: Record<Exclude<Style, "none">, Skin> = {
  wall: SKIN.sandstone, stone: SKIN.darkStone, black: SKIN.black, hull: SKIN.darkHull, rock: SKIN.bareRock, crate: SKIN.wood, gold: SKIN.oldGold, wood: SKIN.wood, ivory: SKIN.ivory, glass: SKIN.glass,
};
/** The broken sun of the Order, or the closed one of the Throne, flat against +z. */
const sun = (b: Builder, at: V3, r: number, q: Q4 | null = null, thick = 0.1) =>
  b.at(at, q, () => {
    b.loft(Array.from({ length: 29 }, (_, i) => {
      const a = (i / 28) * Math.PI * 2,
        c = Math.cos(a),
        s = Math.sin(a);
      return [[c * r * 0.86, s * r * 0.86, -thick], [c * r, s * r, 0], [c * r * 0.86, s * r * 0.86, thick]] as V3[];
    }), { flat: true });
    for (let i = 0; i < 12; i++) b.at([0, 0, 0], turnZ((i / 12) * Math.PI * 2), () => b.box([0, r * 1.3, 0], r * 0.09, r * 0.4, thick * 1.4, 0.02));
  });
/** Rock that fills the space it blocks, and no more. */
function boulder(b: Builder, o: PBox, seed: number, skin: Skin) {
  const r = rand(seed * 77 + 5),
    n = 9;
  b.use(skin).loft([[-1.5, 1.06], [0.18, 1.04], [0.52, 0.98], [0.8, 0.86], [1, 0.66]].map(([y, k], j) => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + j * 0.12,
      c = Math.cos(a),
      s = Math.sin(a),
      // A squared circle, so its corners reach the corners of the block.
      m = 1 / Math.max(Math.abs(c), Math.abs(s), 0.72),
      q = k * (0.93 + r() * 0.12);
    return [o.x + c * m * q * o.w * 0.5, o.y + (y < 0 ? y : y * o.h), o.z + s * m * q * o.d * 0.5] as V3;
  })), { flat: true });
}
function block(b: Builder, o: PBox, seed: number) {
  if (o.k === "none") return;
  if (o.k === "rock") return boulder(b, o, seed, LOOK.rock);
  const s = LOOK[o.k],
    sunk = o.y ? 0 : 1;
  b.at([o.x, o.y, o.z], turnY(-o.yaw), () => {
    if (o.k === "crate") {
      b.use(s).box([0, o.h / 2, 0], o.w, o.h, o.d, 0.05);
      b.use(SKIN.iron);
      for (const y of [0.12, 0.88]) b.box([0, o.h * y, 0], o.w + 0.05, 0.13, o.d + 0.05, 0.02);
      return;
    }
    const tall = o.h > 2.6,
      long = Math.max(o.w, o.d) > 5;
    b.use(tint(s, 0.94 + ((seed * 7) % 5) * 0.03)).box([0, (o.h - sunk) / 2, 0], o.w, o.h + sunk, o.d, Math.min(0.22, o.h * 0.08));
    if (!tall || o.y) return;
    // A plinth, a cornice and ribs, all inside a hand's breadth of the wall itself.
    b.use(o.k === "ivory" ? SKIN.oldGold : o.k === "wall" ? tint(SKIN.sandstone, 0.74) : SKIN.iron);
    b.box([0, o.h - 0.42, 0], o.w + 0.16, 0.26, o.d + 0.16, 0.05);
    b.use(tint(s, 0.72)).box([0, 0.3, 0], o.w + 0.2, 0.7, o.d + 0.2, 0.08);
    if (!long || o.k === "stone") return;
    const n = Math.max(1, Math.round(Math.max(o.w, o.d) / 5)),
      wide = o.w > o.d;
    b.use(tint(s, 0.84));
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n - 0.5) * (wide ? o.w : o.d);
      b.box(wide ? [u, o.h * 0.48, 0] : [0, o.h * 0.48, u], wide ? 0.6 : o.w + 0.24, o.h * 0.82, wide ? o.d + 0.24 : 0.6, 0.06);
    }
  });
}
/** A floor you can stand on: level or sloping between its two ends. */
function flat(b: Builder, f: Place["floors"][number], thick: number) {
  if (f.k === "none") return;
  const n = f.z - f.d / 2,
    s = f.z + f.d / 2,
    w = f.w / 2;
  const end = (z: number, y: number): V3[] => [[f.x - w, y, z], [f.x + w, y, z], [f.x + w, y - thick, z], [f.x - w, y - thick, z]];
  b.use(LOOK[f.k]).loft([end(n, f.y), end(s, f.y2)], { flat: true });
}
function column(b: Builder, x: number, z: number, r: number, h: number, k: Style) {
  b.at([x, 0, z], null, () => {
    const s = LOOK[k as "gold"] ?? SKIN.sandstone;
    b.use(s).lathe([[-1, r * 1.02], [0.5, r], [h * 0.5, r * 0.9], [h - 0.7, r * 0.82]], 14, false);
    b.use(k === "gold" ? SKIN.ivory : k === "ivory" ? SKIN.oldGold : tint(s, 0.75));
    b.lathe([[-0.4, r * 1.22], [0.42, r * 1.22], [0.6, r * 1.04]], 14, true);
    b.lathe([[h - 0.95, r * 0.9], [h - 0.5, r * 1.3], [h, r * 1.36]], 14, true);
  });
}
/** A tall pale tree with a crown lost in the mist. */
function tree(b: Builder, x: number, z: number, r: number, h: number, seed: number) {
  const q = rand(seed * 131 + 9),
    lx = (q() - 0.5) * 3,
    lz = (q() - 0.5) * 3;
  const up = (k: number): V3 => [x + lx * k * k, k * h, z + lz * k * k];
  b.use(BARK).tube([[x, -0.8, z], up(0.02), up(0.12), up(0.4), up(0.7), up(1)], (k) => r * (k < 0.25 ? lerp(1.5, 0.95, k * 4) : lerp(0.95, 0.35, k)), 7, true, true);
  for (let i = 0; i < 4; i++) {
    const a = q() * 6.28,
      p = up(0.02);
    b.tube([[p[0], 0.7, p[2]], [p[0] + Math.cos(a) * r * 1.7, 0.12, p[2] + Math.sin(a) * r * 1.7], [p[0] + Math.cos(a) * r * 3.4, -0.4, p[2] + Math.sin(a) * r * 3.4]], (k) => r * lerp(0.42, 0.12, k), 5, false, true);
  }
  for (let i = 0; i < 5; i++) {
    const k = 0.42 + i * 0.13,
      a = q() * 6.28,
      l = 3.6 * (1.25 - k),
      p = up(k),
      e: V3 = [p[0] + Math.cos(a) * l, p[1] + 1.1, p[2] + Math.sin(a) * l];
    b.use(BARK).tube([p, [lerp(p[0], e[0], 0.5), p[1] + 0.9, lerp(p[2], e[2], 0.5)], e], (u) => r * lerp(0.32, 0.08, u), 5, false, true);
    // Long hanging leaves.
    const sx = -Math.sin(a) * 1.5,
      sz = Math.cos(a) * 1.5;
    b.use(tint(LEAF, 0.8 + q() * 0.5)).drape([[e[0] - sx, e[1] + 0.2, e[2] - sz], [e[0], e[1] + 0.6, e[2]], [e[0] + sx, e[1] + 0.2, e[2] + sz]], [[e[0] - sx * 0.8, e[1] - 3.6, e[2] - sz * 0.8], [e[0], e[1] - 4.6, e[2]], [e[0] + sx * 0.8, e[1] - 3.2, e[2] + sz * 0.8]], 5, 0.5);
  }
}

const DRESS: Record<string, (b: Builder, p: Place) => void> = {
  storm(b, p) {
    // Each slab was a rib of a ship once: a bent spar and torn plate over the top.
    p.boxes.forEach((o, i) => {
      const s = i % 2 ? 1 : -1;
      b.use(SKIN.iron).tube([[o.x + s * o.w * 0.5, -0.6, o.z], [o.x + s * o.w * 0.52, 3.6, o.z], [o.x + s * o.w * 0.32, 6.2, o.z + 0.3], [o.x - s * o.w * 0.1, 7.6, o.z + 0.8]], (k) => lerp(0.42, 0.14, k), 7, true, true);
      b.use(tint(SKIN.hull, 0.8)).at([o.x - s * o.w * 0.2, 3.5, o.z - 0.1], turnZ(s * 0.12), () => b.box([0, 0, 0], o.w * 0.5, 1.4, 0.2, 0.05));
    });
  },
  cistern(b) {
    b.use(tint(SKIN.darkStone, 0.6)).box([0, -0.42, 0], 60, 0.86, 68, 0.05);
    for (const [x, z, w, d] of CHANNELS) b.use({ ...SKIN.water, c: [0.03, 0.11, 0.12] }).quad([x - w / 2, 0.035, z - d / 2], [x + w / 2, 0.035, z - d / 2], [x + w / 2, 0.035, z + d / 2], [x - w / 2, 0.035, z + d / 2], [0, 1, 0]);
    // Pipes under the roof, and what they have dripped.
    b.use(SKIN.oldGold);
    for (const x of [-25.6, 25.6]) b.tube([[x, 4.9, 31], [x, 4.9, -31]], 0.34, 10, true);
    for (const z of [18, 0, -21]) b.tube([[-25.6, 4.9, z], [-25.6, 1.4, z]], 0.2, 8, true).tube([[25.6, 4.9, z], [25.6, 1.4, z]], 0.2, 8, true);
    for (const z of [-24, -8, 8, 24]) b.use(tint(SKIN.sandstone, 0.7)).box([0, 5.5, z], 56, 0.6, 0.9, 0.06);
    // The stair up to the city.
    for (let i = 0; i < 9; i++) b.use(tint(SKIN.sandstone, 0.85)).box([20, i * 0.3 - 0.1, -33 - i * 0.55], 6, 0.5, 0.7, 0.03);
    b.use(SUNLIT).box([20, 3.6, -39.2], 5, 2.4, 0.2, 0.02);
  },
  road(b) {
    const r = rand(4);
    for (let i = 0; i < 26; i++) {
      const s = i % 2 ? 1 : -1,
        z = 130 - i * 10;
      b.use(SKIN.wood).box([s * (28 + r() * 14), 0.5, z], 0.16, 2.6, 0.16, 0.02, turnZ((r() - 0.5) * 0.4));
    }
  },
  obol(b) {
    // The wall's teeth, its lamps, and the governor's house behind.
    b.use(SKIN.black);
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) b.box([s * (9 + i * 3.8), 9.6, 15.1], 2, 1.3, 0.7, 0.08);
    for (const s of [-1, 1]) {
      b.use(SKIN.black).box([s * 8.6, 6, 14], 3.4, 13, 4.4, 0.3);
      b.use(lit([1, 0.2, 0.08], 4)).ball([s * 8.6, 9.4, 16.4], 0.3, 8);
      b.use(SKIN.crimson).banner([[s * 8.6 - 1.1, 8.4, 16.35], [s * 8.6, 8.5, 16.4], [s * 8.6 + 1.1, 8.4, 16.35]], [[s * 8.6 - 1.1, 2.6, 16.5], [s * 8.6, 2, 16.6], [s * 8.6 + 1.1, 2.6, 16.5]], 8, 0.4);
    }
    b.use(SKIN.black).loft([sq(0, 30, 9, 0, -64), sq(16, 27, 8, 0, -64), sq(17, 21, 7, 0, -65), sq(32, 17, 6, 0, -66), sq(34, 9, 4, 0, -66), sq(52, 5, 3, 0, -66)], { flat: true });
    b.use(SUNLIT);
    for (let i = 0; i < 9; i++) b.box([-20 + i * 5, 11 + (i % 3), -55.3], 0.7, 2.2, 0.3, 0.05);
    b.use(SKIN.gold);
    sun(b, [0, 24, -58.5], 4.4, null, 0.3);
    for (const [x, z] of [[-19, -46], [19, -46], [-28, -38], [28, -38]]) b.use(MOLTEN).ball([x, 12.6, z], [0.8, 0.55, 0.8], 8);
  },
  fleet(b) {
    // Everything under the deck: a hull that narrows to a keel, its lights, and the drop.
    const sec = (z: number, w: number, y: number, k: number): V3[] => [[w, -0.45, z], [w * 1.12, -y * 0.35, z], [w * 0.4, -y, z], [-w * 0.4, -y, z], [-w * 1.12, -y * 0.35, z], [-w, -0.45, z]].map((q) => [q[0] * k, q[1], q[2]] as V3);
    b.use(SKIN.darkHull).loft([sec(-112, 4, 5, 1), sec(-80, 13.4, 12, 1), sec(-20, 13.4, 19, 1), sec(50, 13.4, 19, 1), sec(80, 13.4, 14, 1), sec(96, 8, 8, 1)], { flat: true });
    b.use(MOLTEN).box([0, -7, 96.5], 9, 6, 1, 0.3);
    for (const s of [-1, 1]) {
      b.use({ ...SKIN.lamp, glow: 2.2 });
      for (let i = 0; i < 15; i++) b.box([s * 15.1, -5.4, -66 + i * 9.4], 0.3, 0.7, 2.6, 0.06);
      // A rail to know the edge by, low enough to see over; gaps at the gangways.
      b.use(SKIN.oldGold);
      for (let i = 0; i < 40; i++) {
        const z = -78 + i * 4;
        if (![26, -2, -30].some((q) => Math.abs(z - q) < 4)) b.box([s * 13.35, 0.22, z], 0.16, 0.44, 0.16, 0.02).box([s * 13.35, 0.44, z], 0.1, 0.07, 3.9, 0.01);
      }
    }
    b.use(SKIN.ivory).loft([sq(8, 6, 2.4, 0, -79), sq(13, 5, 2, 0, -80), sq(20, 3, 1.4, 0, -81)], { flat: true });
    b.use(SUNLIT).box([0, 10.6, -76.7], 8, 1.1, 0.3, 0.06);
    b.use(SKIN.gold);
    sun(b, [0, 16, -78.2], 2.2, null, 0.18);
    for (let i = 0; i < 17; i++) b.use(tint(SKIN.iron, 0.8)).box([0, 0.015, -76 + i * 9.4], 26.6, 0.05, 0.22, 0.01);
    b.use(SKIN.oldGold);
    for (const s of [-1, 1]) b.box([s * 5.4, 0.02, 0], 0.18, 0.05, 156, 0.01);
  },
  heron: (b) => heronCabin(b),
  quay: (b) => quayDress(b),
  archive: (b) => archiveDress(b),
  market: (b) => marketDress(b),
  dock: (b) => dockDress(b),
  shore: (b) => shoreDress(b),
  crown: (b) => crownDress(b),
  foundry(b) {
    b.use(tint(SKIN.black, 0.8)).box([0, -0.44, 5], 60, 0.9, 170, 0.05);
    // Channels of slow iron along both walls and under the hammers' road.
    for (const s of [-1, 1]) {
      b.use(MOLTEN).box([s * 23.6, 0.04, -8], 2, 0.16, 50, 0.02).box([s * 4.45, 0.04, 51], 0.5, 0.16, 58, 0.02);
      b.use(SKIN.iron);
      for (let i = 0; i < 7; i++) b.tube([[s * 24.9, 9.4, 18 - i * 8], [s * 22, 7.4, 18 - i * 8], [s * 20.6, 5, 18 - i * 8]], 0.3, 8, true);
      for (let i = 0; i < 5; i++) b.use(tint(SKIN.black, 1.1)).lathe([[0, 3.4], [16, 2.8], [30 + i * 4, 2.2], [31 + i * 4, 2.8]].map(([y, r]) => [y, r, r, s * (34 + (i % 2) * 5), 14 - i * 22] as [number, number, number, number, number]), 12, true).use(MOLTEN).lathe([[31 + i * 4, 2.2], [31.4 + i * 4, 2]].map(([y, r]) => [y, r, r, s * (34 + (i % 2) * 5), 14 - i * 22] as [number, number, number, number, number]), 12, true);
    }
    // The King's pit: a floor of cooled plates over the fire.
    const r = rand(9);
    b.use(tint(SKIN.black, 1.25));
    for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) {
      const x = i * 2.2 + (j % 2) * 0.7,
        z = j * 2.2;
      if (Math.hypot(x, z) < 18.4) b.at([x, 0.05, -58 + z], turnY((r() - 0.5) * 0.09), () => b.box([0, 0, 0], 2.1 - r() * 0.14, 0.1, 2.1 - r() * 0.14, 0.03));
    }
    b.use(SKIN.iron);
    sun(b, [0, 10.5, -78.7], 5, null, 0.5);
  },
  drowned(b, p) {
    const r = rand(33);
    for (const o of p.boxes.filter((q) => q.h > 3.2 && q.w < 9)) {
      // Empty windows, and weed up to where the water comes.
      const s = o.x < 0 ? 1 : -1;
      for (let z = o.z - o.d / 2 + 2.5; z < o.z + o.d / 2 - 1.5; z += 4) b.use(SKIN.glass).box([o.x + s * (o.w / 2 + 0.03), 3.3, z], 0.12, 1.4, 1.1, 0.02);
      b.use(WEED);
      for (let i = 0; i < 9; i++) {
        const z = o.z + (r() - 0.5) * o.d * 0.9,
          x = o.x + s * (o.w / 2 + 0.05);
        b.drape([[x, 2.4 + r() * 0.5, z - 0.4], [x, 2.6, z], [x, 2.4, z + 0.4]], [[x + s * 0.1, 0.4 + r(), z - 0.3], [x + s * 0.12, 0.3, z], [x + s * 0.1, 0.5 + r(), z + 0.3]], 4, 0.5);
      }
      b.use(tint(SKIN.sandstone, 0.7)).loft([sq(o.h, o.w / 2, o.d / 2, o.x, o.z), sq(o.h + 1.6, o.w * 0.18, o.d / 2 - 0.4, o.x, o.z)], { flat: true });
    }
    // The sluice gate behind the sanctum, taller than anything else left.
    b.use(SKIN.ivory).loft([sq(0, 20, 1.4, 0, -80), sq(13, 18, 1.2, 0, -80), sq(17, 12, 1, 0, -80), sq(18, 6, 0.8, 0, -80)], { flat: true });
    b.use(SKIN.sea);
    sun(b, [0, 9.4, -78.4], 3.6, null, 0.2);
  },
  garden(b) {
    const r = rand(17);
    // Pale stones either side of the path, and a floor of them in the ring.
    for (let s = 0; s < WALK_LENGTH; s += 1.7) {
      const [x, z] = walkPoint(s);
      for (const e of [-1, 1]) b.use(tint(SKIN.bone, 0.55 + r() * 0.2)).at([x + e * (1.7 + r() * 0.4), 0.02, z + (r() - 0.5)], turnY(r() * 3), () => b.box([0, 0, 0], 0.34 + r() * 0.3, 0.16, 0.26 + r() * 0.2, 0.06));
    }
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      b.use(tint(SKIN.bone, 0.5)).at([Math.sin(a) * 15.2, 0.05, -30 + Math.cos(a) * 15.2], turnY(-a), () => b.box([0, 0, 0], 1.7, 0.3, 0.6, 0.1));
    }
    b.use(LEAF);
    for (let i = 0; i < 260; i++) {
      const a = i * 2.39996,
        q = 5 + Math.sqrt(i / 260) * 70,
        x = Math.cos(a) * q * 0.8,
        z = 20 + Math.sin(a) * q;
      if (Math.hypot(x, z + 30) < 15) continue;
      const h = 0.35 + r() * 0.5;
      for (let j = 0; j < 3; j++) { const u = j * 2.1 + r(); b.tri([x, -0.05, z], [x + Math.cos(u) * 0.5, h, z + Math.sin(u) * 0.5], [x + Math.cos(u + 0.7) * 0.4, h * 0.6, z + Math.sin(u + 0.7) * 0.4]); }
    }
  },
  arena(b) {
    const r = rand(61);
    b.use(tint(SKIN.sandstone, 0.62)).lathe([[-0.4, 20.9], [0.02, 20.9]], 40, true);
    b.use(SKIN.oldGold).lathe([[0, 17.3], [0.05, 17.3]], 48, true).use(tint(SKIN.sandstone, 0.74)).lathe([[0, 16.9], [0.07, 16.9]], 48, true);
    // Seven rows of stone, and everybody who paid to sit on them.
    for (let i = 0; i < 7; i++) {
      const y = 3.4 + i * 1.7,
        q = 23 + i * 3.1;
      for (let k = 0; k < 32; k++) {
        const a = (k / 32) * Math.PI * 2;
        b.use(tint(SKIN.ivory, 0.75 + (k % 2) * 0.05)).at([Math.sin(a) * q, y - 0.9, Math.cos(a) * q], turnY(a), () => b.box([0, 0, 0], (q + 1.6) * 0.198, 1.8, 3.1, 0.05));
      }
      for (let k = 0; k < 26 + i * 6; k++) {
        const a = (k / (26 + i * 6)) * Math.PI * 2 + r() * 0.1;
        if (r() < 0.16) continue;
        const c = [SKIN.crimson, SKIN.linen, SKIN.umber, SKIN.charcoal, SKIN.oldGold][Math.floor(r() * 5)],
          x = Math.sin(a) * q,
          z = Math.cos(a) * q,
          t = r() * 0.16;
        b.use(tint(c, 0.8 + r() * 0.4)).lathe([[y, 0.36], [y + 0.55, 0.3], [y + 0.95 + t, 0.2]].map(([h, w]) => [h, w, w * 0.8, x, z] as [number, number, number, number, number]), 5, true);
        b.use(tint(SKIN.leather, 1.4 + r())).lathe([[y + 0.95 + t, 0.1], [y + 1.1 + t, 0.15], [y + 1.28 + t, 0.08]].map(([h, w]) => [h, w, w, x, z] as [number, number, number, number, number]), 5, true);
      }
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.2;
      b.at([Math.sin(a) * 46, 0, Math.cos(a) * 46], turnY(a + Math.PI), () => {
        b.use(SKIN.ivory).loft([sq(0, 2.2), sq(20, 1.6), sq(27, 1.2)], { flat: true });
        b.use(SKIN.gold).box([0, 27.4, 0], 3.2, 0.7, 3.2, 0.1);
        b.use(SKIN.crimson).banner([[-1.3, 25, 1.7], [0, 25.2, 1.75], [1.3, 25, 1.7]], [[-1.3, 14, 2.4], [0, 13, 2.5], [1.3, 14, 2.4]], 8, 0.6);
      });
    }
  },
  moon(b) {
    // Shards hang in the air: a flat top, and torn rock underneath.
    SHARDS.forEach(([x, z, w, d, y], i) => {
      const r = rand(i * 19 + 3),
        ring = (h: number, k: number): V3[] => Array.from({ length: 12 }, (_, j) => {
          const a = (j / 12) * Math.PI * 2 + 0.26,
            c = Math.cos(a),
            s = Math.sin(a),
            m = 1 / Math.max(Math.abs(c), Math.abs(s));
          return [x + c * m * w * 0.5 * k * (k > 0.98 ? 1 : 0.86 + r() * 0.24), h, z + s * m * d * 0.5 * k * (k > 0.98 ? 1 : 0.86 + r() * 0.24)] as V3;
        });
      b.use(tint(MOONROCK, 1.25)).loft([ring(y - 0.35, 1), ring(y, 1)], { flat: true });
      b.use(MOONROCK).loft([ring(y - 0.35 - Math.min(w, d) * 0.85, 0.2), ring(y - 0.35 - Math.min(w, d) * 0.45, 0.6), ring(y - 1.3, 0.95), ring(y - 0.35, 1)], { flat: true });
      // What is left of the road that crossed them.
      b.use(tint(SKIN.ivory, 0.55));
      for (let k = 0; k < 4; k++) b.box([x + (k % 2 ? 1 : -1) * w * 0.3, y + 0.01, z + (k - 1.5) * d * 0.2], w * 0.26, 0.05, d * 0.15, 0.01);
      b.use(COLD);
      for (const e of [-1, 1]) b.ball([x + e * w * 0.44, y + 0.16, z - d * 0.44], 0.14, 6);
    });
    b.at([0, 0, 0], null, () => {
      b.use(SKIN.ivory).lathe([[14.6, 1.3], [16, 2.2], [17, 0.6]], 14, true);
      for (let i = 0; i < 6; i++) b.use(SKIN.iron).tube([[0, 11 + i * 0.4, 0], [Math.cos(i * 1.047) * 3, 14.6, Math.sin(i * 1.047) * 3], [Math.cos(i * 1.047) * 4.6, 19, Math.sin(i * 1.047) * 4.6]], (k) => lerp(0.2, 0.05, k), 6, true, true);
    });
    const r = rand(8);
    for (let i = 0; i < 46; i++) {
      const a = r() * 6.28,
        q = 22 + r() * 90,
        s = 1 + r() * r() * 9;
      boulder(b, { x: Math.cos(a) * (q + 34), z: Math.sin(a) * (q + 30), w: s, d: s * (0.7 + r()), h: s * 0.6, y: -8 - r() * 16, yaw: 0, k: "rock" }, i + 40, MOONROCK);
    }
  },
  steps(b) {
    // The foot of the palace: broad stairs up to a door the size of a ship.
    for (let i = 0; i < 12; i++) b.use(tint(SKIN.ivory, 0.88 + (i % 2) * 0.07)).box([0, i * 0.55 - 0.4, -48 - i * 1.5], 58 - i * 1.2, 1, 1.6, 0.06);
    b.use(SKIN.ivory).loft([sq(0, 38, 10, 0, -78), sq(34, 34, 9, 0, -80), sq(36, 24, 8, 0, -81), sq(64, 17, 6, 0, -83), sq(66, 8, 4, 0, -83), sq(112, 3, 2, 0, -84)], { flat: true });
    b.use(SKIN.gold).box([0, 13, -67.6], 13, 21, 0.8, 0.2);
    b.use(SUNLIT).box([0, 13, -67.1], 0.3, 20, 0.2, 0.02);
    b.use(SKIN.gold);
    sun(b, [0, 44, -74.5], 9, null, 0.6);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
      b.use(SKIN.ivory).loft([sq(0, 4, 4, s * (46 + i * 13), -58 - i * 9), sq(22 + i * 7, 3, 3, s * (46 + i * 13), -58 - i * 9), sq(30 + i * 9, 0.6, 0.6, s * (46 + i * 13), -58 - i * 9)], { flat: true });
      b.use(SUNLIT).box([s * (46 + i * 13), 14 + i * 5, -54.5 - i * 9], 1.4, 3, 0.4, 0.1);
    }
    b.use(tint(SKIN.ivory, 0.62)).box([0, -0.44, 0], 64, 0.9, 92, 0.05);
  },
  hall(b) {
    b.use(tint(SKIN.obsidian, 1.4)).box([0, -0.44, 6], 33, 0.9, 146, 0.04);
    b.use(tint(SKIN.obsidian, 1.4)).box([0, -0.45, -40], 45, 0.88, 40, 0.04);
    b.use(SKIN.oldGold);
    for (let i = 0; i < 12; i++) b.box([0, 0.01, 74 - i * 9], 28, 0.04, 0.14, 0.01);
    b.box([0, 0.012, 20], 0.16, 0.04, 116, 0.01);
    // Ribs overhead, open to the sky, with light coming down between them.
    for (let i = 0; i < 11; i++) {
      const z = 76 - i * 10;
      b.use(SKIN.ivory).tube([[-15.6, 13.6, z], [-11, 19, z], [0, 22.5, z], [11, 19, z], [15.6, 13.6, z]], 0.55, 8, true, true);
    }
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) b.use(SUNLIT).box([s * 14.94, 9.4, 70 - i * 10.6], 0.08, 5, 0.9, 0.02);
    b.use(SKIN.gold).lathe([[0, 18.2], [0.05, 18.2]].map(([y, r]) => [y, r, r, 0, -38] as [number, number, number, number, number]), 48, true);
    b.use(tint(SKIN.obsidian, 1.6)).lathe([[0, 17.8], [0.07, 17.8]].map(([y, r]) => [y, r, r, 0, -38] as [number, number, number, number, number]), 48, true);
    b.use(SKIN.gold);
    sun(b, [0, 11, -58.4], 6.4, null, 0.45);
    b.use(SUNLIT).at([0, 11, -58.7], turnX(Math.PI / 2), () => b.lathe([[-0.1, 5.2], [0.1, 5.2]], 28, true));
  },
};
/** A whole place, its middle at the origin, on its own ground. */
export function placeMesh(id: string): Float32Array {
  const p = PLACES.find((q) => q.id === id)!;
  return build((b) => {
    p.boxes.forEach((o, i) => !o.id && block(b, o, i + 1));
    if (id !== "moon") for (const f of p.floors) flat(b, f, id === "fleet" ? 0.5 : 0.3);
    if (!["market", "dock", "shore", "crown", "heron"].includes(id)) p.posts.forEach((c, i) => {
      if (id === "garden") {
        if (c.k === "wood") tree(b, c.x, c.z, c.r, c.h, i);
      } else if (id === "storm") mast(b, c.x, c.z);
      else column(b, c.x, c.z, c.r, c.h, c.k);
    });
    DRESS[id]?.(b, p);
  });
}
/** The foot of a storm mast; its head and stays are a piece of their own, so they can fall. */
function mast(b: Builder, x: number, z: number) {
  b.at([x, 0, z], null, () => {
    b.use(SKIN.black).loft([sq(-1.4, 1.5), sq(0.8, 1.3), sq(1.4, 0.8), sq(6, 0.62)], { flat: true });
    b.use(SKIN.iron);
    for (let i = 0; i < 4; i++) b.at([0, 0, 0], turnY(i * 1.5708 + 0.78), () => b.box([0, 0.5, 1.5], 0.5, 1.3, 1.1, 0.08));
    b.use(COLD).box([0, 2.6, 0], 1.3, 0.16, 1.3, 0.03).box([0, 4.2, 0], 1.2, 0.16, 1.2, 0.03);
  });
}
export const mastTop = () =>
  build((b) => {
    b.use(SKIN.black).loft([sq(0, 0.62), sq(5, 0.46), sq(9, 0.3), sq(10.4, 0.16)], { flat: true });
    b.use(SKIN.iron);
    for (let i = 0; i < 3; i++) b.at([0, 5 + i * 2, 0], turnY(i), () => b.box([0, 0, 0], 4.4 - i, 0.16, 0.3, 0.04).box([0, 0, 0], 0.3, 0.16, 4.4 - i, 0.04));
    b.use(COLD);
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) b.at([0, 5 + i * 2, 0], turnY(i), () => b.ball([s * (2.2 - i * 0.5), -0.2, 0], 0.16, 6));
    b.ball([0, 10.7, 0], 0.42, 10);
  });
/** The machine at the middle of the storm: bone 0 stands, bone 1 is the ring that turns. */
export const stormHeart = () =>
  build((b) => {
    b.use(SKIN.black, 0).lathe([[-0.6, 2], [0.5, 1.7], [0.8, 0.9], [1.5, 0.5]], 8, true);
    b.use(COLD).ball([0, 2.3, 0], 0.72, 14);
    b.use(SKIN.iron, 1);
    sun(b, [0, 0, 0], 1.6, null, 0.12);
    b.use(SKIN.oldGold, 1).at([0, 0, 0], turnY(Math.PI / 2), () => sun(b, [0, 0, 0], 1.25, null, 0.08));
  });
export const valve = () =>
  build((b) => {
    b.use(SKIN.iron, 0).tube([[-0.9, 0, 0], [-0.9, 1.3, 0], [-0.2, 1.3, 0]], 0.22, 10, true);
    b.use(SKIN.oldGold, 1).at([0, 0, 0], turnZ(Math.PI / 2), () => {
      b.loft(Array.from({ length: 17 }, (_, i) => { const a = (i / 16) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return [[c * 0.42, -0.05, s * 0.42], [c * 0.5, 0, s * 0.5], [c * 0.42, 0.05, s * 0.42]] as V3[]; }), { flat: true });
      b.box([0, 0, 0], 0.86, 0.06, 0.08, 0.02).box([0, 0, 0], 0.08, 0.06, 0.86, 0.02);
    });
  });
/** The caravan's hauler: eleven metres of wheels, water and patience, nose to -z. */
export const hauler = () =>
  build((b) => {
    b.use(SKIN.leather, 0).box([0, 1.25, 0], 3.2, 0.5, 11, 0.12);
    b.use(tint(SKIN.hull, 0.9)).loft([sq(1.4, 1.5, 1.5, 0, -4), sq(2.9, 1.4, 1.35, 0, -3.9), sq(3.7, 0.9, 0.9, 0, -3.6)], { flat: true });
    b.use(SKIN.glass).box([0, 2.7, -5.36], 2, 0.6, 0.16, 0.04);
    b.use({ ...SKIN.lamp, glow: 4 }).ball([-1.1, 1.8, -5.5], 0.2, 8).ball([1.1, 1.8, -5.5], 0.2, 8);
    b.use(SKIN.oldGold);
    for (const z of [-0.6, 3.1]) b.at([0, 2.75, z], turnX(Math.PI / 2), () => b.lathe([[-1.7, 0.7], [-1.45, 1.28], [1.45, 1.28], [1.7, 0.7]], 16, false));
    b.use(SKIN.iron);
    for (const z of [-1.7, 0.5, 2, 4.2]) b.at([0, 2.75, z], turnX(Math.PI / 2), () => b.lathe([[-0.09, 1.34], [0.09, 1.34]], 16, true));
    b.use(SKIN.umber).drape([[-1.5, 4.3, 0.8], [0, 4.6, 0.9], [1.5, 4.3, 0.8]], [[-1.5, 2.7, 5.4], [0, 2.6, 5.5], [1.5, 2.7, 5.4]], 6, 0.3);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++)
      b.use(SKIN.wood, i + 1).at([0, 0, 0], turnZ(Math.PI / 2), () => {
        b.at([0, -s * 1.85, 0], null, () => {
          b.use(SKIN.iron).lathe([[-0.28, 0.98], [0.28, 0.98]], 14, true);
          b.use(SKIN.wood).lathe([[-0.31, 0.72], [0.31, 0.72]], 10, true);
          b.use(SKIN.iron).box([0, -s * 0.33, 0], 1.3, 0.08, 0.2, 0.02).box([0, -s * 0.33, 0], 0.2, 0.08, 1.3, 0.02);
        });
      });
  });
/** Bone 0 is one half and bone 1 the other, so a cut can open it. */
export const barricade = () =>
  build((b) => {
    for (const s of [-1, 1]) {
      b.use(SKIN.wood, s > 0 ? 1 : 0);
      for (let i = 0; i < 4; i++) b.at([s * (0.6 + i * 1.15), 0.7, 0], turnZ(s * 0.5), () => b.box([0, 0, 0], 0.26, 2.4, 0.26, 0.04)).at([s * (0.6 + i * 1.15), 0.7, 0], turnZ(-s * 0.5), () => b.box([0, 0, 0.2], 0.26, 2.4, 0.26, 0.04));
      b.box([s * 2.25, 0.85, 0.1], 4.5, 0.3, 0.3, 0.05);
      b.use(SKIN.iron).box([s * 2.2, 0.85, 0.12], 0.4, 0.4, 0.4, 0.03).box([s * 0.2, 0.85, 0.12], 0.36, 0.44, 0.4, 0.03);
    }
  });
export const obolGate = () =>
  build((b) => {
    for (let i = 0; i < 9; i++) b.use(tint(SKIN.wood, 0.55 + (i % 3) * 0.08)).box([-6.1 + i * 1.53, 4, 0], 1.48, 8.4, 0.9, 0.08);
    b.use(SKIN.iron);
    for (const y of [1, 4, 7]) b.box([0, y, 0], 14, 0.5, 1.15, 0.08);
    b.use(SKIN.oldGold);
    sun(b, [0, 4.6, 0.62], 1.5, null, 0.1);
  });
/** Bone 0 the frame, bone 1 the drum and its weight of chain. */
export const winch = () =>
  build((b) => {
    b.use(SKIN.iron, 0).box([-1, 0.9, 0], 0.3, 2.2, 1.1, 0.06).box([1, 0.9, 0], 0.3, 2.2, 1.1, 0.06).box([0, 0.05, 0], 2.6, 0.3, 1.6, 0.06);
    b.use(SKIN.iron).tube([[0, 1.9, 0], [0, 5, -3], [0, 9.2, -5.4]], 0.09, 6, false);
    b.use(SKIN.darkHull, 1).at([0, 0, 0], turnZ(Math.PI / 2), () => b.lathe([[-0.8, 0.8], [-0.66, 0.5], [0.66, 0.5], [0.8, 0.8]], 14, true));
    b.use(SKIN.oldGold, 1);
    for (let i = 0; i < 4; i++) b.at([1.3, 0, 0], turnX(i * 1.5708), () => b.box([0, 0.5, 0], 0.1, 1, 0.12, 0.02));
  });
export const engineCore = () =>
  build((b) => {
    b.use(SKIN.iron, 0).lathe([[-0.2, 1.7], [0.3, 1.6], [0.5, 1]], 12, true).lathe([[3.6, 0.9], [4, 1.5], [4.4, 1.4]], 12, true);
    for (let i = 0; i < 4; i++) b.use(SKIN.darkHull).at([0, 0, 0], turnY(i * 1.5708 + 0.78), () => b.box([1.25, 2.1, 0], 0.26, 3.8, 0.3, 0.05));
    b.use(MOLTEN, 1).lathe([[-1.5, 0.3], [-0.8, 0.72], [0, 0.55], [0.8, 0.72], [1.5, 0.3]], 12, false);
  });
export const hammer = () =>
  build((b) => {
    b.use(SKIN.iron).box([0, 1.5, 0], 9.6, 3, HAMMER.d - 0.3, 0.3);
    b.use(SKIN.darkHull).box([0, 3.6, 0], 6, 1.4, 3.4, 0.2).box([0, 9.5, 0], 1.6, 11, 1.6, 0.1);
    b.use(MOLTEN).box([0, 0.12, 0], 9.2, 0.2, HAMMER.d - 0.7, 0.04);
    b.use(SKIN.oldGold);
    sun(b, [0, 1.6, HAMMER.d / 2 - 0.08], 0.9, null, 0.1);
  });
export const hammerFrame = () =>
  build((b) => {
    b.use(SKIN.black);
    for (const s of [-1, 1]) b.box([s * 5.5, 6, 0], 1, 14, 3, 0.15);
    b.box([0, 13.4, 0], 13, 2, 4, 0.3);
    b.use(tint(SKIN.oldGold, 0.8));
    // Where it falls, marked on the floor.
    for (const z of [-HAMMER.d / 2, HAMMER.d / 2]) b.box([0, 0.03, z], 9.8, 0.06, 0.2, 0.01);
  });
export const bellows = () =>
  build((b) => {
    b.use(SKIN.iron, 0).box([0, 0.3, 0], 2.6, 0.7, 2.6, 0.1).lathe([[0.6, 1], [0.9, 1.1]], 12, true);
    b.use(MOLTEN, 0).box([0, 0.5, 1.35], 1, 0.3, 0.1, 0.02);
    b.use(SKIN.leather, 1);
    b.lathe(Array.from({ length: 11 }, (_, i) => [0.9 + i * 0.22, i % 2 ? 0.7 : 1.05] as [number, number]), 12, true);
    b.use(SKIN.iron, 1).lathe([[3.1, 1.1], [3.4, 1]], 12, true);
  });
export const bell = () =>
  build((b) => {
    b.use(SKIN.darkStone, 0);
    for (const s of [-1, 1]) b.box([s * 1.35, 1.5, 0], 0.4, 4, 0.5, 0.06);
    b.box([0, 3.5, 0], 3.6, 0.4, 0.6, 0.08);
    b.use({ ...SKIN.oldGold, c: [0.3, 0.42, 0.35] }, 1).lathe([[-1.7, 0.95], [-1.55, 0.88], [-0.9, 0.62], [-0.35, 0.5], [-0.1, 0.18]], 16, false);
    b.use(SKIN.iron, 1).ball([0, -1.6, 0], 0.2, 8);
  });
/** A stone with a name cut across it. Halves part along the line it wants. */
export const nameStone = (i: number) => halves(NAMES[i].line, 0.62, 1.3, 0.34, tint(SKIN.bone, 0.62), COLD);
/** A sealed door, whose seal is the line. */
export const sealDoor = (i: number) => halves(DOORS[i].line, 4.4, 3.75, 0.42, SKIN.oldGold, SUNLIT);
/** A slab cut in two along a line: bone 0 lies to its left side, bone 1 to its right. Origin at its middle. */
function halves(line: number, w: number, h: number, d: number, stone: Skin, seam: Skin): Float32Array {
  return build((b) => {
    const dir: [number, number] = [Math.cos(line), Math.sin(line)],
      side = (p: [number, number]) => p[0] * dir[1] - p[1] * dir[0];
    const box: [number, number][] = [[-w, -h], [w, -h], [w, h], [-w, h]];
    for (const s of [-1, 1]) {
      // Everything on this side of the line.
      const poly: [number, number][] = [];
      box.forEach((p, i) => {
        const q = box[(i + 1) % 4],
          a = side(p) * s,
          c = side(q) * s;
        if (a >= 0) poly.push(p);
        if (a * c < 0) poly.push([lerp(p[0], q[0], a / (a - c)), lerp(p[1], q[1], a / (a - c))]);
      });
      b.use(stone, s > 0 ? 1 : 0).loft([poly.map(([x, y]) => [x, y, -d] as V3), poly.map(([x, y]) => [x, y, d] as V3)], { flat: true });
      if (w > 2) {
        b.use(SKIN.ivory, s > 0 ? 1 : 0).at([0, 0, 0], turnZ(line), () => b.box([0, -s * 0.42, 0], w * 1.5, 0.14, d * 2 + 0.12, 0.02));
      }
    }
    const l = Math.min(w / Math.max(0.01, Math.abs(dir[0])), h / Math.max(0.01, Math.abs(dir[1]))) * 0.86;
    b.use(seam, 0).at([0, 0, 0], turnZ(line), () => b.box([0, 0, 0], l * 2, w > 2 ? 0.16 : 0.07, d * 2 + 0.08, 0.01));
  });
}
export const relay = () =>
  build((b) => {
    b.use(SKIN.black, 0).loft([sq(-0.2, 1.1), sq(0.5, 0.9), sq(1.4, 0.35)], { flat: true });
    b.use(COLD, 0).box([0, 0.9, 0], 1.3, 0.1, 1.3, 0.02);
    b.use(SKIN.iron, 1).loft([sq(0, 0.34), sq(3.4, 0.2), sq(5.6, 0.08)], { flat: true });
    b.use(SKIN.oldGold, 1).at([0, 4, 0.2], turnX(1.1), () => b.lathe([[0, 0.2], [0.24, 1], [0.44, 1.45], [0.4, 1.4]], 16, false));
    b.use(COLD, 1).ball([0, 4.6, 0.8], 0.2, 8);
  });
export const throne = () =>
  build((b) => {
    b.use(SKIN.ivory, 0).box([0, 0.25, 0], 5, 0.5, 4, 0.08).box([0, 0.7, -0.2], 3.8, 0.5, 3, 0.08);
    b.use(SKIN.gold, 0).box([-0.95, 1.6, -0.2], 0.4, 1.5, 1.7, 0.08).box([-0.6, 3, -0.95], 1.2, 4, 0.4, 0.1).box([-0.5, 1.3, 0], 1, 0.35, 1.5, 0.05);
    b.use(SKIN.gold, 1).box([0.95, 1.6, -0.2], 0.4, 1.5, 1.7, 0.08).box([0.6, 3, -0.95], 1.2, 4, 0.4, 0.1).box([0.5, 1.3, 0], 1, 0.35, 1.5, 0.05);
  });
/** A lantern somebody might carry, or set on water. */
export const pathLight = () =>
  build((b) => {
    b.use(SKIN.wood).box([0, -0.24, 0], 0.4, 0.06, 0.4, 0.01).box([0, 0.26, 0], 0.44, 0.06, 0.44, 0.01);
    for (const x of [-0.17, 0.17]) for (const z of [-0.17, 0.17]) b.box([x, 0, z], 0.04, 0.5, 0.04, 0.005);
    b.use({ ...SKIN.lamp, glow: 5 }).box([0, 0, 0], 0.27, 0.42, 0.27, 0.03);
  });
/** A square of sea, a hundred metres either way. */
export const seaPlane = () =>
  build((b) => {
    b.use({ ...SKIN.water, c: [0.045, 0.2, 0.2], rough: 0.08, metal: 0.25 });
    const N = 28,
      s = 420 / N;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const x = -210 + i * s,
        z = -210 + j * s;
      b.quad([x, 0, z], [x + s, 0, z], [x + s, 0, z + s], [x, 0, z + s], [0, 1, 0]);
    }
  });
/** The fire itself: under the plates of the King's floor, and in the eye above it. */
export const kingFire = () =>
  build((b) => {
    b.use(MOLTEN).lathe([[-0.02, 18.6], [0.03, 18.6]].map(([y, r]) => [y, r, r, 0, -58] as [number, number, number, number, number]), 36, true);
    b.at([0, 10.5, -78.75], turnX(Math.PI / 2), () => b.lathe([[-0.1, 3.4], [0.1, 3.4]], 24, true));
  });
/** The way down to the King, drawn up into the wall. */
export const kingDoor = () =>
  build((b) => {
    b.use(SKIN.iron).box([0, 4, 0], 10, 8.2, 1, 0.12);
    b.use(SKIN.darkHull);
    for (const x of [-3.4, 0, 3.4]) b.box([x, 4, 0], 0.7, 8, 1.3, 0.08);
    b.use(MOLTEN).box([0, 0.3, 0], 9.6, 0.12, 1.1, 0.02);
    b.use(SKIN.oldGold);
    sun(b, [0, 4.8, 0.72], 1.5, null, 0.12);
  });

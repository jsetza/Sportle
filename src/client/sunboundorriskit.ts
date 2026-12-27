/**
 * SUNBOUND, Reenacted: the materials of Orris and the few shapes its models share. Not models
 * themselves, so nothing here can be asked for by name.
 */
import type { V3 } from "../shared/sunbound.ts";
import { SKIN, tint, type Builder, type Skin } from "./sunboundmesh.ts";

export const PAINT: Skin = { ...SKIN.hull, c: [0.8, 0.79, 0.75], metal: 0.15, rough: 0.55 } as Skin,
  /** The one panel that came from another ship. */
  PATCH: Skin = { ...PAINT, c: [0.62, 0.7, 0.74] },
  LINER: Skin = { ...SKIN.hull, c: [0.36, 0.33, 0.29], metal: 0.1, rough: 0.8 } as Skin,
  YELLOW: Skin = { ...SKIN.gold, c: [0.95, 0.66, 0.06], rough: 0.5 },
  RED: Skin = { ...SKIN.crimson, c: [0.62, 0.05, 0.03] },
  WHITE: Skin = { ...SKIN.ivory, c: [0.95, 0.93, 0.88] },
  AMBER: Skin = { ...SKIN.lamp, c: [1, 0.6, 0.24], glow: 2.1 },
  DARKWIN: Skin = { ...SKIN.glass },
  CLAY: Skin = { ...SKIN.sandstone, c: [0.56, 0.27, 0.16], rough: 0.85 },
  OCHRE: Skin = { ...SKIN.sandstone, c: [0.74, 0.53, 0.31] },
  PALEROCK: Skin = { ...SKIN.bareRock, c: [0.72, 0.62, 0.5] };
/** Five plain sides and no bevel: for things seen from a long way off. Stands on its foot. */
export function block(b: Builder, x: number, y: number, z: number, w: number, h: number, d: number, top = true) {
  const X = w / 2, Z = d / 2;
  b.quad([x - X, y, z + Z], [x + X, y, z + Z], [x + X, y + h, z + Z], [x - X, y + h, z + Z], [0, 0, 1]);
  b.quad([x + X, y, z - Z], [x - X, y, z - Z], [x - X, y + h, z - Z], [x + X, y + h, z - Z], [0, 0, -1]);
  b.quad([x + X, y, z + Z], [x + X, y, z - Z], [x + X, y + h, z - Z], [x + X, y + h, z + Z], [1, 0, 0]);
  b.quad([x - X, y, z - Z], [x - X, y, z + Z], [x - X, y + h, z + Z], [x - X, y + h, z - Z], [-1, 0, 0]);
  if (top) b.quad([x - X, y + h, z + Z], [x + X, y + h, z + Z], [x + X, y + h, z - Z], [x - X, y + h, z - Z], [0, 1, 0]);
}
/** A flat sheet facing `n` (one of the axes), used for windows and painted marks. */
export const pane = (b: Builder, a: V3, u: V3, v: V3, n: V3) => {
  const p = (i: number, j: number): V3 => [a[0] + u[0] * i + v[0] * j, a[1] + u[1] * i + v[1] * j, a[2] + u[2] * i + v[2] * j];
  b.quad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), n);
};

export const WALLS: Skin[] = [OCHRE, tint(OCHRE, 1.18), { ...OCHRE, c: [0.62, 0.38, 0.24] }, { ...SKIN.sandstone, c: [0.78, 0.68, 0.54] }, { ...OCHRE, c: [0.5, 0.43, 0.36] }];
export const ROOFS: Skin[] = [CLAY, tint(CLAY, 0.8), { ...SKIN.oldGold, c: [0.3, 0.42, 0.37], metal: 0.3, rough: 0.7 }];
/** One house, front toward +z, standing on y 0. */
export function house(b: Builder, r: () => number, w: number, h: number, d: number) {
  b.use(WALLS[Math.floor(r() * WALLS.length)]);
  block(b, 0, -1, 0, w, h + 1, d);
  const roof = ROOFS[Math.floor(r() * 5) % 3], k = r();
  b.use(roof);
  if (k < 0.45) {
    const o = 0.5, u = h + w * 0.28;
    b.quad([-w / 2 - o, h, d / 2 + o], [w / 2 + o, h, d / 2 + o], [w / 2 + o, u, 0], [-w / 2 - o, u, 0], [0, 0.8, 0.6]);
    b.quad([w / 2 + o, h, -d / 2 - o], [-w / 2 - o, h, -d / 2 - o], [-w / 2 - o, u, 0], [w / 2 + o, u, 0], [0, 0.8, -0.6]);
    b.use(WALLS[0]).tri([w / 2, h, d / 2], [w / 2, h, -d / 2], [w / 2, u - 0.4, 0]);
    b.tri([-w / 2, h, -d / 2], [-w / 2, h, d / 2], [-w / 2, u - 0.4, 0]);
  } else if (k < 0.62) b.at([0, h, 0], null, () => b.lathe([[0, Math.min(w, d) * 0.46], [w * 0.2, Math.min(w, d) * 0.36], [w * 0.32, w * 0.12]], 8));
  else {
    block(b, 0, h, d / 2 - 0.2, w, 0.8, 0.4);
    block(b, 0, h, -d / 2 + 0.2, w, 0.8, 0.4);
    if (r() < 0.5) b.use(SKIN.iron).at([w * 0.2, h, 0], null, () => b.lathe([[0, 1.1], [1.9, 1.1], [2.3, 0.4]], 8));
  }
  // Windows a person high, most of them lit: what makes it a city and not a rock.
  const floors = Math.max(1, Math.floor(h / 3.1)), across = Math.max(1, Math.floor(w / 2.8));
  for (let i = 0; i < floors; i++) for (let j = 0; j < across; j++) {
    const x = (j - (across - 1) / 2) * 2.7, y = 1.7 + i * 3.1;
    if (!i && j === Math.floor(across / 2)) {
      b.use(SKIN.wood);
      pane(b, [x, 1.05, d / 2 + 0.03], [0.55, 0, 0], [0, 1.05, 0], [0, 0, 1]);
      continue;
    }
    b.use(r() < 0.62 ? { ...AMBER, glow: 1.1 + r() * 1.7 } : DARKWIN);
    pane(b, [x, y, d / 2 + 0.03], [0.48, 0, 0], [0, 0.68, 0], [0, 0, 1]);
    if (r() < 0.3) b.use(r() < 0.5 ? AMBER : DARKWIN), pane(b, [w / 2 + 0.03, y, (r() - 0.5) * d * 0.5], [0, 0, -0.48], [0, 0.68, 0], [1, 0, 0]);
  }
  // Shade over the door: cloth.
  if (r() < 0.4) b.use([SKIN.crimson, SKIN.linen, SKIN.umber][Math.floor(r() * 3)]).quad([-w * 0.4, 2.9, d / 2], [-w * 0.42, 2.3, d / 2 + 2], [w * 0.42, 2.3, d / 2 + 2], [w * 0.4, 2.9, d / 2], [0, 0.9, 0.3]);
}
/** What the Black Shore is made of. */
export const BASALT: Skin = { ...SKIN.black, c: [0.1, 0.105, 0.11], rough: 0.42 },
  WET: Skin = { ...SKIN.bareRock, c: [0.125, 0.125, 0.125], rough: 0.38 },
  PIER: Skin = { ...SKIN.darkStone, c: [0.4, 0.42, 0.42], rough: 0.6 },
  PALEWALL: Skin = { ...SKIN.sandstone, c: [0.58, 0.6, 0.58], rough: 0.62 },
  RUSTY: Skin = { ...SKIN.hull, c: [0.36, 0.2, 0.13], metal: 0.4, rough: 0.75 },
  SAND: Skin = { ...SKIN.hull, c: [0.6, 0.52, 0.4], metal: 0.2, rough: 0.6 },
  SHINE: Skin = { ...AMBER, c: [1, 0.72, 0.4], glow: 2.6 },
  COOL: Skin = { ...AMBER, c: [0.72, 0.9, 1], glow: 2.2 };

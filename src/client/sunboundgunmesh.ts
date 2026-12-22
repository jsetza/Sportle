/**
 * SUNBOUND: models for what a desert war is fought with besides a sword. The Sandglass is an
 * hourglass laid along a barrel; the Long Noon is a lens in a broken ring at the end of a rail.
 * Same rules as sunboundmesh.ts: plain vertex arrays, no DOM.
 *
 * Guns are held at the origin, the barrel runs along +y and +z is up, so the same model fits a
 * hand on screen and the hand of a body seen from outside.
 */
import { lerp, norm, type V3 } from "../shared/sunbound.ts";
import { Builder, KIND, SKIN, build, tint, turnX, turnY, turnZ, type Skin } from "./sunboundmesh.ts";

const AMBER: Skin = { c: [0.86, 0.42, 0.11], rough: 0.07, metal: 0.35, glow: 0.16, kind: KIND.plain },
  PALE: Skin = { c: [0.5, 0.54, 0.47], rough: 0.05, metal: 0.45, glow: 0.05, kind: KIND.plain },
  SAND: Skin = { c: [0.88, 0.6, 0.32], rough: 0.85, metal: 0, glow: 0.12, kind: KIND.plain },
  COPPER: Skin = { ...SKIN.gold, c: [0.86, 0.45, 0.25], rough: 0.3 },
  CLAY: Skin = { c: [0.66, 0.33, 0.2], rough: 0.85, metal: 0, glow: 0, kind: KIND.plain };
/** A ring round an axis: "y" along a barrel, "z" facing up from it. */
function ring(b: Builder, at: V3, r: number, w: number, axis: "y" | "z", a0 = 0, a1 = Math.PI * 2, n = 22) {
  const full = a1 - a0 > 6.2;
  b.tube(Array.from({ length: n + 1 }, (_, i) => {
    const a = lerp(a0, a1, i / n),
      c = Math.cos(a) * r,
      s = Math.sin(a) * r;
    return [at[0] + c, at[1] + (axis === "z" ? s : 0), at[2] + (axis === "y" ? s : 0)] as V3;
  }), w, 6, !full);
}
/** Blown glass along y, filled with something up to a level: two skins on one shape. */
function vessel(b: Builder, z0: number, list: [number, number][], level: number, glass: Skin, fill: Skin, seg = 18) {
  const N = (j: number): number => {
    const a = list[Math.max(0, j - 1)],
      c = list[Math.min(list.length - 1, j + 1)];
    return -(c[1] - a[1]) / (c[0] - a[0] || 1e-3);
  };
  const p = (j: number, i: number): V3 => {
    const a = (i / seg) * Math.PI * 2;
    return [Math.cos(a) * list[j][1], list[j][0], z0 + Math.sin(a) * list[j][1]];
  };
  const n = (j: number, i: number): V3 => {
    const a = (i / seg) * Math.PI * 2;
    return norm([Math.cos(a), N(j), Math.sin(a)]);
  };
  for (let j = 0; j + 1 < list.length; j++)
    for (let i = 0; i < seg; i++) {
      const z = Math.sin(((i + 0.5) / seg) * Math.PI * 2) * (list[j][1] + list[j + 1][1]) * 0.5;
      b.use(z < level ? fill : glass);
      b.tri(p(j, i), p(j, i + 1), p(j + 1, i + 1), n(j, i), n(j, i + 1), n(j + 1, i + 1));
      b.tri(p(j, i), p(j + 1, i + 1), p(j + 1, i), n(j, i), n(j + 1, i + 1), n(j + 1, i));
    }
}
function grip(b: Builder, lean: number) {
  b.at([0, 0, -0.006], turnX(Math.PI / 2 + lean), () => {
    b.use(SKIN.leather).lathe([[-0.078, 0.013, 0.019], [-0.07, 0.0165, 0.023], [-0.02, 0.0145, 0.02], [0.05, 0.0165, 0.022]], 12);
    b.use(SKIN.wrap);
    for (let i = 0; i < 6; i++) ring(b, [0, -0.062 + i * 0.019, 0], 0.0178, 0.0035, "y", 0, Math.PI * 2, 12);
    b.use(SKIN.oldGold).lathe([[-0.088, 0.012, 0.018], [-0.077, 0.017, 0.024], [-0.072, 0.016, 0.022]], 12);
  });
}
const G = 0.084;
function glassGun(b: Builder) {
  b.bone = 0;
  grip(b, 0.26);
  b.use(SKIN.iron).box([0, 0.045, 0.066], 0.034, 0.17, 0.036, 0.007);
  b.use(SKIN.oldGold).box([0, 0.045, 0.085], 0.018, 0.14, 0.006, 0.002);
  b.tube([[0, 0.022, 0.05], [0, 0.05, 0.022], [0, 0.082, 0.05]], 0.0028, 5);
  b.use(SKIN.iron).tube([[0, 0.046, 0.05], [0, 0.05, 0.036], [0, 0.044, 0.028]], 0.003, 5);
  // The hourglass between its two plates, on three posts.
  b.use(SKIN.oldGold);
  for (const y of [0.122, 0.345]) b.at([0, y, G], null, () => b.lathe([[0, 0.05], [0.002, 0.0545], [0.011, 0.0545], [0.013, 0.05]], 20));
  for (const a of [Math.PI / 2, (Math.PI * 7) / 6, (Math.PI * 11) / 6]) b.tube([[Math.cos(a) * 0.0475, 0.13, G + Math.sin(a) * 0.0475], [Math.cos(a) * 0.0475, 0.348, G + Math.sin(a) * 0.0475]], 0.0042, 6);
  vessel(b, G, [[0.134, 0.02], [0.142, 0.033], [0.16, 0.042], [0.18, 0.0435], [0.203, 0.036], [0.222, 0.018], [0.234, 0.009]], 0.004, PALE, SAND);
  vessel(b, G, [[0.246, 0.009], [0.258, 0.018], [0.277, 0.036], [0.3, 0.0435], [0.32, 0.042], [0.338, 0.033], [0.346, 0.02]], -0.012, AMBER, { ...AMBER, c: [1, 0.52, 0.16], glow: 0.55 });
  b.use({ ...SKIN.ember, glow: 3 }).at([0, 0, G], null, () => b.lathe([[0.231, 0.0105], [0.24, 0.0125], [0.249, 0.0105]], 12));
  // Muzzle: a short throat with a lip of its own glass.
  b.use(SKIN.iron).at([0, 0, G], null, () => b.lathe([[0.356, 0.026], [0.372, 0.018], [0.42, 0.0165], [0.446, 0.024], [0.452, 0.03]], 16));
  b.use({ ...AMBER, glow: 0.7 });
  ring(b, [0, 0.453, G], 0.026, 0.0045, "y");
  b.use(SKIN.black).at([0, 0, G], null, () => b.lathe([[0.4, 0.004], [0.4535, 0.02]], 14, false, false));
  // Where the other hand goes.
  b.use(SKIN.wood).at([0, 0, G - 0.066], null, () => b.lathe([[0.196, 0.008], [0.21, 0.015], [0.27, 0.0165], [0.325, 0.014], [0.336, 0.006]], 12));
  b.use(SKIN.iron).box([0, 0.33, G - 0.058], 0.014, 0.012, 0.03, 0.003).box([0, 0.2, G - 0.058], 0.01, 0.01, 0.03, 0.003);
  // Sights.
  b.use(SKIN.gold).box([0, 0.351, G + 0.0605], 0.0036, 0.006, 0.016, 0.001);
  for (const x of [-0.0095, 0.0095]) b.box([x, 0.128, G + 0.0605], 0.005, 0.007, 0.014, 0.001);
  // A strip of the old regiment's cloth.
  b.use(SKIN.crimson);
  b.cloth = (p) => Math.min(0.6, Math.max(0, (0.06 - p[2]) * 7));
  b.tube([[-0.02, 0.09, 0.062], [-0.026, 0.092, 0.03], [-0.022, 0.088, -0.02], [-0.026, 0.084, -0.055]], (k) => 0.006 * (1 - k * 0.5), 5);
  b.cloth = null;
  // Six shots, where the one who carries it can see them.
  for (let i = 0; i < 6; i++) {
    const a = lerp(2.62, 0.52, i / 5);
    b.use({ ...SKIN.lamp, c: [1, 0.68, 0.28], glow: 3.4 }, i + 1).ball([Math.cos(a) * 0.036, 0.1195, G + Math.sin(a) * 0.036], [0.0062, 0.004, 0.0062], 9);
  }
  b.bone = 0;
}
/** Bones: 0 the gun, 1 to 6 its shots. */
export const sandglass = () => build(glassGun);

const N = 0.06;
function noonGun(b: Builder) {
  b.bone = 0;
  grip(b, 0.3);
  b.use(SKIN.obsidian).box([0, 0.17, N], 0.03, 0.47, 0.042, 0.009);
  b.use(SKIN.gold);
  for (const x of [-0.0155, 0.0155]) b.box([x, 0.17, N + 0.004], 0.0014, 0.42, 0.0035, 0.0005);
  b.tube([[0, 0.02, 0.045], [0, 0.05, 0.018], [0, 0.082, 0.044]], 0.0028, 5);
  b.use(SKIN.iron).tube([[0, 0.048, 0.045], [0, 0.052, 0.03], [0, 0.046, 0.022]], 0.003, 5);
  // Stock: old bone, bound in cord.
  b.use(SKIN.bone).tube([[0, -0.05, N], [0, -0.13, N - 0.006], [0, -0.21, N - 0.03], [0, -0.265, N - 0.05]], (k) => lerp(0.0145, 0.024, k), 10);
  b.use(SKIN.wrap);
  for (const y of [-0.075, -0.09, -0.105]) ring(b, [0, y, N - 0.003], 0.0175, 0.0035, "y", 0, Math.PI * 2, 12);
  b.use(SKIN.oldGold).at([0, -0.27, N - 0.052], turnX(0.35), () => b.lathe([[-0.012, 0.022, 0.03], [0.004, 0.026, 0.034], [0.01, 0.024, 0.031]], 14));
  // Two rails out to the lens.
  b.use(SKIN.darkHull);
  for (const x of [-0.0135, 0.0135]) b.tube([[x, 0.39, N], [x, 0.7, N + 0.004], [x * 1.4, 0.965, N + 0.012]], 0.0052, 7);
  b.use(SKIN.oldGold);
  for (const [y, z] of [[0.46, N + 0.001], [0.62, N + 0.003], [0.78, N + 0.006]]) ring(b, [0, y, z], 0.021, 0.0035, "y", 0, Math.PI * 2, 16);
  // The lens in its broken ring.
  const Z = N + 0.014;
  b.use(SKIN.obsidian);
  ring(b, [0, 0.985, Z], 0.071, 0.0085, "y", -1.05, 4.6, 30);
  b.use(SKIN.gold);
  ring(b, [0, 0.985, Z], 0.071, 0.0096, "y", -1.12, -1.03, 2);
  ring(b, [0, 0.985, Z], 0.071, 0.0096, "y", 4.58, 4.67, 2);
  ring(b, [0, 0.985, Z], 0.0605, 0.0024, "y", 0, Math.PI * 2, 30);
  for (const a of [0.6, 2.54, 3.9, 5.5]) b.tube([[Math.cos(a) * 0.022, 0.955, N + 0.012 + Math.sin(a) * 0.016], [Math.cos(a) * 0.063, 0.984, Z + Math.sin(a) * 0.063]], 0.003, 5);
  // Leaves of copper that open to the suns.
  for (const s of [-1, 1]) {
    b.use(COPPER);
    b.loft(Array.from({ length: 9 }, (_, i) => {
      const k = i / 8,
        y = 0.7 + k * 0.21,
        w = 0.004 + 0.034 * Math.sin(Math.PI * Math.min(1, k * 1.04)) ** 0.8,
        x = s * (0.02 + 0.062 * k ** 1.3),
        z = N + 0.012 + 0.02 * k;
      return [[x, y, z - w], [x + s * 0.0035, y, z - w * 0.6], [x + s * 0.007, y, z], [x + s * 0.0035, y, z + w * 0.6], [x, y, z + w], [x - s * 0.002, y, z]] as V3[];
    }));
  }
  // The ring you look through.
  b.use(SKIN.gold);
  ring(b, [0, 0.085, N + 0.047], 0.0145, 0.0022, "y", 0, Math.PI * 2, 20);
  b.box([0, 0.085, N + 0.026], 0.006, 0.006, 0.014, 0.001);
  // Three noons, in a row where the hand can feel them.
  for (let i = 0; i < 3; i++) {
    const y = 0.17 + i * 0.062;
    b.use(SKIN.gold, 0);
    ring(b, [0, y, N + 0.022], 0.0135, 0.0022, "z", 0, Math.PI * 2, 16);
    b.use({ ...SKIN.lamp, glow: 4.2 }, i + 1).at([0, y, N + 0.02], turnX(Math.PI / 2), () => b.lathe([[0, 0.0122], [0.004, 0.0112], [0.0062, 0.003]], 14));
  }
  b.use({ c: [1, 0.8, 0.48], rough: 0.04, metal: 0.3, glow: 1.5, kind: KIND.plain }, 4).ball([0, 0.985, Z], [0.0585, 0.0125, 0.0585], 20);
  b.bone = 0;
}
/** Bones: 0 the gun, 1 to 3 the noons in it, 4 the lens. */
export const longnoon = () => build(noonGun);

/** Lying where the caravan's guard left it. */
export const glassSupply = () =>
  build((b) => {
    b.use(SKIN.linen).box([0, 0.03, 0], 0.78, 0.05, 0.46, 0.02, turnY(0.2));
    b.use(SKIN.crimson).box([0.08, 0.056, 0], 0.16, 0.012, 0.47, 0.004, turnY(0.2));
    b.at([0.26, 0.115, -0.05], turnZ(Math.PI / 2), () => glassGun(b));
    b.out.forEach((v, i) => {
      // One thing now, not seven.
      if (i % 14 === 13) b.out[i] = v - Math.floor(v);
    });
  });

export const sinkstone = () =>
  build((b) => {
    b.use(SKIN.black).lathe([[-0.05, 0.012], [-0.036, 0.036], [0, 0.05], [0.036, 0.036], [0.05, 0.012]], 7, true);
    b.use(SKIN.oldGold);
    ring(b, [0, 0, 0], 0.0505, 0.0055, "y", 0, Math.PI * 2, 18);
    b.use({ ...SKIN.ember, glow: 2.4 });
    for (let i = 0; i < 4; i++) b.at([0, 0, 0], turnY(i * 1.571 + 0.4), () => b.box([0.0405, 0.021, 0], 0.012, 0.02, 0.005, 0.001, turnZ(0.55)));
  });
export const seed = () =>
  build((b) => {
    b.use({ ...SKIN.sea, c: [0.66, 0.9, 0.82], glow: 2.2 }).lathe([[-0.055, 0.003], [-0.03, 0.024], [0.005, 0.033], [0.034, 0.02], [0.062, 0.002]], 12);
    b.use(COPPER);
    for (let i = 0; i < 4; i++) b.at([0, 0, 0], turnY(i * 1.571), () => b.tube([[0.004, -0.058, 0], [0.028, -0.03, 0], [0.037, 0.005, 0], [0.023, 0.036, 0], [0.003, 0.066, 0]], 0.0024, 5));
  });
export const flask = () =>
  build((b) => {
    b.use(SKIN.leather).lathe([[-0.075, 0.02, 0.012], [-0.066, 0.046, 0.024], [-0.02, 0.056, 0.031], [0.03, 0.046, 0.027], [0.058, 0.016, 0.014]], 16);
    b.use(SKIN.wrap);
    ring(b, [0, -0.018, 0], 0.0375, 0.004, "y", 0, Math.PI * 2, 14);
    b.use(SKIN.oldGold).lathe([[0.056, 0.0135], [0.084, 0.0125], [0.088, 0.015], [0.095, 0.015], [0.096, 0.0115]], 14, false, false);
    b.use(tint(SKIN.black, 0.35)).lathe([[0.07, 0.01], [0.0945, 0.0115]], 12, false, [true, false] as unknown as boolean);
    b.use(SKIN.crimson).tube([[0.014, 0.078, 0], [0.04, 0.06, 0.006], [0.05, 0.02, 0.01], [0.054, -0.03, 0.004]], 0.0028, 5);
  });

const BELLY: [number, number][] = [[0.07, 0.2], [0.13, 0.275], [0.3, 0.3], [0.62, 0.3], [0.8, 0.25], [0.93, 0.13], [0.99, 0.115]];
/** Daylight in glass: a Throne supply jar in its iron cage. */
export const jar = () =>
  build((b) => {
    b.use(SKIN.iron).lathe([[0, 0.3], [0.02, 0.33], [0.07, 0.33], [0.085, 0.24]], 20);
    vessel(b, 0, BELLY, 9, AMBER, { c: [1, 0.66, 0.27], rough: 0.08, metal: 0, glow: 1.25, kind: KIND.plain }, 22);
    b.use(SKIN.iron);
    for (let i = 0; i < 6; i++) b.at([0, 0, 0], turnY((i / 6) * Math.PI * 2), () => b.tube(BELLY.map(([y, r]) => [r + 0.018, y, 0] as V3), 0.011, 5));
    for (const y of [0.3, 0.62]) ring(b, [0, y, 0], 0.322, 0.012, "y", 0, Math.PI * 2, 26);
    b.lathe([[0.98, 0.14], [1, 0.155], [1.05, 0.15], [1.07, 0.06]], 18);
    b.use(SKIN.oldGold);
    b.at([0, 1.11, 0], turnY(0.6), () => b.tube(Array.from({ length: 13 }, (_, i) => [Math.cos((i / 12) * Math.PI * 2) * 0.05, Math.sin((i / 12) * Math.PI * 2) * 0.05, 0] as V3), 0.009, 6, false));
  });
export const jarBroken = () =>
  build((b) => {
    b.use(SKIN.iron).lathe([[0, 0.3], [0.02, 0.33], [0.07, 0.33], [0.085, 0.24]], 20);
    for (let i = 0; i < 6; i++) b.at([0, 0.06, 0], turnY((i / 6) * Math.PI * 2 + 0.2), () => b.tube([[0.27, 0, 0], [0.38 + (i % 3) * 0.05, 0.16, 0.02], [0.52 + (i % 2) * 0.09, 0.24 + (i % 3) * 0.07, 0.06]], 0.011, 5));
    b.use({ ...AMBER, glow: 0.2 });
    for (let i = 0; i < 9; i++) b.at([0, 0.08, 0], turnY(i * 0.7), () => b.tri([0.2, 0, -0.06], [0.2, 0, 0.06], [0.25, 0.09 + (i % 4) * 0.05, 0.01]));
    b.use(tint(SKIN.black, 0.6)).lathe([[0.084, 0.235], [0.088, 0.001]], 18, true, false);
  });
/** A glass disc on a pole, facing the yard. Bones: 0 the pole and its ring, 1 the glass. The pole goes on under the sand. */
export const disc = () =>
  build((b) => {
    b.use(SKIN.wood, 0).tube([[0, -0.6, 0], [0.01, -3, 0], [0, -8, 0]], 0.035, 7);
    b.use(SKIN.crimson, 0);
    for (const y of [-0.72, -0.8]) ring(b, [0, y, 0], 0.045, 0.02, "y", 0, Math.PI * 2, 10);
    b.at([0, 0, 0], turnX(Math.PI / 2), () => {
      b.use(SKIN.iron, 0);
      ring(b, [0, 0, 0], 0.585, 0.03, "y", 0, Math.PI * 2, 34);
      b.use({ ...AMBER, glow: 0.3 }, 1).lathe([[-0.02, 0.02], [-0.022, 0.5], [0, 0.55], [0.022, 0.5], [0.02, 0.02]], 30);
      b.use(SKIN.ivory, 1);
      ring(b, [0, 0.022, 0], 0.32, 0.016, "y", 0, Math.PI * 2, 26);
      ring(b, [0, -0.022, 0], 0.32, 0.016, "y", 0, Math.PI * 2, 26);
    });
  });
/** A clay jug on a post. Bones: 0 the post, 1 the jug. */
export const jug = () =>
  build((b) => {
    b.use(SKIN.wood, 0).tube([[0, -0.42, 0], [0.02, -2, 0], [0, -7, 0]], 0.05, 7).box([0, -0.39, 0], 0.42, 0.05, 0.42, 0.015);
    b.use(CLAY, 1).lathe([[-0.36, 0.11], [-0.33, 0.16], [-0.12, 0.26], [0.06, 0.24], [0.18, 0.12], [0.26, 0.09], [0.32, 0.125], [0.33, 0.1]], 20);
    b.use(SKIN.ivory, 1).lathe([[-0.075, 0.257], [-0.07, 0.262], [-0.02, 0.26], [-0.015, 0.254]], 20, false, false);
    b.use(tint(CLAY, 0.8), 1);
    for (const s of [-1, 1]) b.tube([[s * 0.1, 0.27, 0], [s * 0.2, 0.24, 0], [s * 0.24, 0.13, 0], [s * 0.21, 0.04, 0]], 0.02, 6);
  });

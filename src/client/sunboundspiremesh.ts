/**
 * SUNBOUND, Reenacted: Stormspire as models. The tower in four lengths that come apart, its eyes
 * and vents, the bomb on its sled, the shed with the slit, everything that can be broken in the
 * pieces it breaks into, and the three machines. All sizes come from src/shared/sunboundspire.ts,
 * the numbers the server stops people with.
 */
import { clamp, lerp, qmul, type Q4, type V3 } from "../shared/sunbound.ts";
import { ARM, AWNING, BASIN, BLUE, BODY, BUTTRESS, GANTRY, PARAPETS, SLED, SPIRE, VAULT as V } from "../shared/sunboundspire.ts";
import { landAt } from "../shared/sunboundshore.ts";
import { SKIN, build, rand, tint, turnX, turnY, turnZ, type Builder, type Skin } from "./sunboundmesh.ts";
import { AMBER, BASALT, DARKWIN, PALEWALL, PIER, RUSTY, WHITE, YELLOW } from "./sunboundorriskit.ts";

const F = BASIN.floor, TAU = Math.PI * 2;
/** The tower's shell: black, wet and hard. It takes what light there is along its edges. */
const SHELL: Skin = { ...SKIN.black, c: [0.045, 0.05, 0.056], rough: 0.26, metal: 0.35 },
  RIB: Skin = { ...SHELL, c: [0.085, 0.092, 0.1], rough: 0.34 },
  INNER: Skin = { ...SKIN.iron, c: [0.2, 0.17, 0.14], rough: 0.7 },
  EYE: Skin = { ...AMBER, c: [1, 0.86, 0.56], glow: 9 },
  BLUELIGHT: Skin = { ...SKIN.sea, c: [0.45, 0.78, 1], glow: 5 },
  CLAY: Skin = { ...SKIN.ivory, c: [0.66, 0.65, 0.6], rough: 0.45 },
  SOFT: Skin = { ...SKIN.sea, c: [0.4, 1, 0.86], glow: 4.5 },
  STONE: Skin = { ...PIER, c: [0.33, 0.35, 0.36], rough: 0.5 };

// ——— the tower ———
/** How thick it is at a height over the basin. */
const girth = (y: number) => lerp(11.2, 1.1, clamp((y - BODY.skirt) / (BODY.high - BODY.skirt), 0, 1) ** 0.72);
const FLUTES = 11;
/** One ring of it: deep upright channels, turning a little as they climb. */
const ring = (y: number, k = 1): V3[] => Array.from({ length: FLUTES * 4 }, (_, i) => { const a = (i / (FLUTES * 4)) * TAU + y * 0.0035, q = [1, 1.02, 0.83, 0.83][i % 4], r = girth(y) * k * q; return [Math.cos(a) * r, y, Math.sin(a) * r * 0.86] as V3; });
/** Where it comes apart, in the model's own metres. Bone 0 the skirt, 1 to 3 the lengths over it, each turning about its lower edge, 4 to 7 its legs. */
export const LENGTHS = [BODY.skirt, 58, 108, BODY.high] as const;
/** Where each leg is hung from. */
export const HIPS = BODY.legs.map(([x, z]): V3 => [x - Math.sign(x) * 2.4, 14.5, z - Math.sign(z) * 2.4]);
const HAZARD: Skin = { ...SKIN.ember, c: [1, 0.2, 0.06], glow: 4 }, FURNACE: Skin = { ...SKIN.ember, c: [1, 0.46, 0.13], glow: 5 };
export const stormspire = () => build((b) => {
  const r = rand(134);
  // Four legs, each as big as a street of houses: plates over a frame, a piston behind the knee, claws in the ground.
  BODY.legs.forEach(([x, z], n) => {
    const s = Math.sign(x), t = Math.sign(z), h = BODY.leg / 2, bone = 4 + n, at = (y: number, k: number, ox: number): V3[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, w]) => [x + u * h * k - s * ox, y, z + w * h * k - t * ox] as V3);
    b.use(SHELL, bone).loft([at(-3, 0.9, 0), at(0.6, 1.12, 0), at(3, 1, 0), at(6.4, 0.84, 0.4), at(6.9, 1.02, 0.45), at(8.6, 1.02, 0.7), at(9.1, 0.82, 0.8), at(14.8, 0.96, 2.4)], { flat: true });
    b.use(RIB, bone).box([x, 0.35, z], BODY.leg + 1, 0.7, BODY.leg + 1, 0.16).box([x, 3.4, z], BODY.leg + 0.3, 0.35, BODY.leg + 0.3, 0.08);
    for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) b.loft([[0.9, 0, 0.5], [0.4, 1.1, 0.34], [-1.6, 1.7, 0.06]].map(([y, o, r0]) => [[-r0, -r0], [r0, -r0], [r0, r0], [-r0, r0]].map(([i, j]) => [x + u * (h + o * 0.7) + i, y, z + w * (h + o * 0.7) + j] as V3)), { flat: true });
    // The piston, bright where it slides.
    b.use(RIB, bone).tube([[x - s * 2.3, 3.2, z - t * 0.6], [x - s * 2.7, 9, z - t * 1.4]], 0.44, 8).use({ ...SKIN.iron, c: [0.42, 0.42, 0.42], rough: 0.25, metal: 0.8 }, bone).tube([[x - s * 2.7, 8.8, z - t * 1.4], [x - s * 3.4, 13.6, z - t * 2.4]], 0.25, 8);
    b.use(RIB, bone);
    for (let i = 0; i < 15; i++) { const y = 1.2 + r() * 11, f = i % 4, u = (r() - 0.5) * 2.4, o = h * lerp(1.0, 0.86, y / 14) + 0.05, ox = lerp(0, 2, y / 14.5); b.box(f < 2 ? [x + u - s * ox, y, z + (f ? o : -o) - t * ox] : [x + (f === 2 ? o : -o) - s * ox, y, z + u - t * ox], f < 2 ? 0.3 + r() * 0.7 : 0.16, 0.2 + r() * 0.9, f < 2 ? 0.16 : 0.3 + r() * 0.7, 0.02); }
    // Light in the seams of the knee, and a lamp so that ships don't fly into it.
    b.use({ ...FURNACE, glow: 3 }, bone).box([x - s * 0.55, 6.65, z - t * 0.55], BODY.leg * 0.9, 0.09, BODY.leg * 0.9, 0).box([x - s * 0.85, 8.85, z - t * 0.85], BODY.leg * 0.88, 0.09, BODY.leg * 0.88, 0);
    b.use(HAZARD, bone).box([x + s * h * 1.02, 3.9, z + t * h * 1.02], 0.16, 0.3, 0.16, 0.03);
  });
  b.use(SHELL, 0).loft([ring(12.6, 0.86), ring(12.9, 1.03), ring(15.6, 1.05), ring(17, 1)], { flat: true, caps: [true, false] });
  // What whoever is under it sees: ribs that run in to the middle, furnaces between them, pipes and hooks and chains.
  b.use(INNER, 0).lathe([[12.1, 4.9], [12.75, 5.4]], 22, true).lathe([[12.3, 8.2], [12.7, 8.4], [12.3, 8.6]], 28, true, false);
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * TAU, c = Math.cos(a), s = Math.sin(a) * 0.86, q = turnY(-Math.atan2(s, c));
    b.use(i % 2 ? RIB : INNER, 0).box([c * 7.4, 12.35, s * 7.4], 4.6, 0.7, 0.34, 0.04, q);
    if (i % 2) { b.use({ ...FURNACE, glow: 2.4 + r() * 4 }, 0).box([c * 6.7, 12.58, s * 6.7], 1.8, 0.08, 0.7, 0, q); continue; }
    const k = 5.6 + r() * 3.4, l = 0.6 + r() * 2.4;
    b.use(SKIN.iron, 0).tube([[c * k, 12.6, s * k], [c * k + 0.05, 12.6 - l, s * k]], 0.035, 5).box([c * k + 0.05, 12.5 - l, s * k], 0.2, 0.3, 0.1, 0.03, q);
  }
  // The three lengths. Each is closed at both ends, so there is something to see when it opens.
  for (let n = 0; n < 3; n++) {
    const y0 = LENGTHS[n] + (n ? 0 : 3.4), y1 = LENGTHS[n + 1], steps = 5;
    b.use(SHELL, n + 1).loft(Array.from({ length: steps + 1 }, (_, i) => ring(lerp(y0, y1, i / steps))), { flat: true, caps: false });
    b.use(INNER, n + 1).loft([ring(y0 + 0.4, 0.2), ring(y0, 0.98)], { flat: true, caps: false }).loft([ring(y1, 0.98), ring(y1 + 1.4, 0.2)], { flat: true, caps: [false, true] });
    // Heavy collars, with a seam of dull light under each.
    for (let y = y0 + 6; y < y1 - 4; y += 12 + r() * 5) {
      b.use(RIB, n + 1).loft([ring(y, 1.0), ring(y + 0.3, 1.09), ring(y + 1.5, 1.09), ring(y + 1.9, 1.0)], { flat: true, caps: false });
      b.use({ ...AMBER, c: [0.9, 0.5, 0.2], glow: 1.3 }, n + 1);
      for (let i = 0; i < 5; i++) { const a = r() * TAU, q = girth(y) * 1.035; b.box([Math.cos(a) * q, y - 0.35, Math.sin(a) * q * 0.86], 0.5, 0.16, 0.5, 0.03); }
      // Galleries with people-sized windows: they are what says how big it is.
      b.use({ ...AMBER, c: [1, 0.66, 0.34], glow: 2.6 }, n + 1);
      for (let i = 0; i < 16; i++) { const a = r() * TAU, q = girth(y) * 1.085; if (r() < 0.7) b.box([Math.cos(a) * q, y + 0.6 + r() * 0.6, Math.sin(a) * q * 0.86], 0.09, 0.05, 0.09, 0); }
    }
  }
  // Fire behind the shell: it shows in the deep channels, broken where the plates cross it, less of it the higher up.
  for (let j = 0; j < FLUTES; j++) for (let y = 17; y < 150; ) {
    const l = 1.4 + r() * 5.5, bone = y < LENGTHS[1] ? 1 : y < LENGTHS[2] ? 2 : 3, m = Math.min(y + l / 2, LENGTHS[bone] - 0.5), a = ((j * 4 + 2.5) / (FLUTES * 4)) * TAU + m * 0.0035, q = girth(m) * 0.835;
    if (r() < 0.62 - y * 0.0026 && Math.abs(m - BODY.mid.y) > 4) b.use({ ...FURNACE, c: [1, 0.3 + r() * 0.14, 0.07], glow: 1.6 + r() * 3.4 }, bone).box([Math.cos(a) * q, m, Math.sin(a) * q * 0.86], 0.12, l, 0.16 + r() * 0.22, 0, turnY(-a));
    y += l + 1.5 + r() * 7;
  }
  // Plates bolted on over older plates, tanks, ladders, the arms of cranes.
  for (let i = 0; i < 150; i++) {
    const y = lerp(17.5, 150, r() ** 1.5), bone = y < 58 ? 1 : y < 108 ? 2 : 3, a = r() * TAU, q = girth(y) * 0.97, turn = turnY(-a), w = 0.3 + r() * 1.3, h = 0.4 + r() * 2.6;
    if (Math.abs(y - BODY.mid.y) < 4 || Math.abs(y - BODY.vents) < 4 || Math.abs(y - BODY.upper.y) < 3) continue;
    b.use(i % 3 ? RIB : SHELL, bone).box([Math.cos(a) * q, y, Math.sin(a) * q * 0.86], 0.5 + r() * 0.5, h, w, 0.05, turn);
    if (i % 9 === 0) b.use(HAZARD, bone).box([Math.cos(a) * (q + 0.55), y + h / 2, Math.sin(a) * (q + 0.55) * 0.86], 0.14, 0.14, 0.14, 0.02);
    if (i % 25 === 0) { const c = Math.cos(a), d = Math.sin(a) * 0.86, l = 3 + r() * 3; b.use(SKIN.iron, bone).tube([[c * q, y + 1, d * q], [c * (q + l), y + 2.2, d * (q + l)]], 0.13, 5).tube([[c * (q + l), y + 2.2, d * (q + l)], [c * (q + l), y - 1.6 - r() * 3, d * (q + l)]], 0.03, 4); }
  }
  // Blades down its sides: from far away it is these that say what it is.
  for (const [a, y0, y1, w, bone] of [[0.5, 20, 52, 4.4, 1], [2.75, 22, 57, 3.6, 1], [4.1, 19, 48, 3.8, 1], [0.9, 63, 104, 3.2, 2], [3.6, 70, 106, 2.7, 2], [5.4, 66, 98, 2.4, 2], [1.9, 112, 150, 2, 3], [4.9, 118, 160, 1.7, 3]] as const) {
    const c = Math.cos(a), s = Math.sin(a), at = (y: number, out: number, side: number): V3 => { const q = girth(y) * 0.8 + out; return [c * q - s * side, y, s * q * 0.86 + c * side]; };
    b.use(RIB, bone).loft([[y0, 0.3], [lerp(y0, y1, 0.3), w], [y1, 0.2]].map(([y, o]) => [at(y, 0, -0.34), at(y, girth(y) * 0.2 + o, -0.08), at(y, girth(y) * 0.2 + o, 0.08), at(y, 0, 0.34)]), { flat: true });
  }
  // Collars the eyes ride on, and the ring the vents sit in.
  b.use(RIB, 1).lathe([[BODY.mid.y - 3.2, 9.3], [BODY.mid.y - 2.2, 9.9], [BODY.mid.y + 2.2, 9.9], [BODY.mid.y + 3.2, 9.2]], 30, true, false);
  b.use(RIB, 3).lathe([[BODY.upper.y - 2, 5], [BODY.upper.y - 1.3, 5.8], [BODY.upper.y + 1.3, 5.8], [BODY.upper.y + 2, 4.9]], 24, true, false);
  b.use(RIB, 2).lathe([[BODY.vents - 3, 7.6], [BODY.vents - 2.2, 9.2], [BODY.vents + 2.2, 9], [BODY.vents + 3.2, 7.2]], 30, true, false);
  // The spine of the crown: thin rods where the weather goes in.
  b.use(SKIN.iron, 3);
  for (let i = 0; i < 4; i++) { const a = i * 1.7; b.tube([[Math.cos(a) * 1.6, 158, Math.sin(a) * 1.6], [Math.cos(a) * 2.4, 170, Math.sin(a) * 2.4], [Math.cos(a) * 1.2, 180 + i * 2, Math.sin(a) * 1.2]], 0.13, 5); }
});
/**
 * One of its arms, along +y, its edge toward +z. Bones: 0 the hinge on the wall, 1 to 5 the sleeves,
 * each from its own joint. A sleeve is narrower than the one before it and slides out of it on
 * bright rods; the last carries the mouth.
 */
export const spirearm = () => build((b) => {
  const r = rand(77), W = [3.1, 2.65, 2.2, 1.8, 1.45], D = [3.7, 3.1, 2.55, 2.05, 1.6];
  const sec = (y: number, w: number, d: number, back = 0): V3[] => ([[0, -0.42], [0.36, -0.36], [0.5, -0.05], [0.24, 0.34], [0, 0.62], [-0.24, 0.34], [-0.5, -0.05], [-0.36, -0.36]] as const).map(([x, z]) => [x * w, y, z * d - back] as V3);
  // The hinge: two cheeks, a drum between them, and the ram that pushes.
  b.use(RIB, 0).box([1.75, 0, -0.4], 0.7, 4.6, 4.2, 0.2).box([-1.75, 0, -0.4], 0.7, 4.6, 4.2, 0.2).at([0, 0, 0], turnZ(Math.PI / 2), () => b.lathe([[-2.3, 0.9], [-2.2, 1.5], [2.2, 1.5], [2.3, 0.9]], 18, true));
  b.use({ ...FURNACE, glow: 3 }, 0).box([0, 0, -1.7], 2.6, 3.4, 0.3, 0.05);
  for (let j = 0; j < 5; j++) {
    const L = ARM.seg[j], w = W[j], d = D[j], bone = j + 1, last = j === 4;
    b.use(SHELL, bone).loft([sec(-0.7, w * 0.8, d * 0.8), sec(0, w * 1.12, d * 1.1), sec(1.5, w * 1.12, d * 1.1), sec(1.9, w * 0.94, d * 0.94), sec(L * 0.55, w, d * 1.06), sec(L * 0.92, w * 0.9, d * 0.9), ...(last ? [sec(L, w * 1.1, d * 1.05)] : [sec(L * 0.93, w * 1.02, d * 1.04), sec(L, w * 0.98, d)])], { flat: true });
    // The rods it runs out on, hot from use, and what drives them.
    if (j) { b.use({ ...SKIN.iron, c: [0.5, 0.5, 0.5], rough: 0.22, metal: 0.85 }, bone); for (const s of [-1, 1]) b.tube([[s * w * 0.27, -L * 0.42, -0.1], [s * w * 0.27, 0.2, -0.1]], 0.17 * w * 0.5, 7); b.use({ ...FURNACE, glow: 6 }, bone).box([0, -L * 0.2, 0.05], w * 0.2, L * 0.42, d * 0.24, 0.02); }
    // Bands, plates and bolts along it, and the seam it glows through.
    for (const u of [0.3, 0.62]) b.use(RIB, bone).loft([sec(L * u, w * 1.0, d * 1.05), sec(L * u + 0.12, w * 1.12, d * 1.16), sec(L * u + 0.62, w * 1.12, d * 1.16), sec(L * u + 0.74, w * 1.0, d * 1.05)], { flat: true, caps: false });
    for (const s of [-1, 1]) {
      b.use({ ...FURNACE, c: [1, 0.4, 0.1], glow: 4.2 }, bone).box([s * w * 0.45, L * 0.47, d * 0.08], 0.1, L * 0.24, 0.2, 0, turnY(s * 0.3)).box([s * w * 0.42, L * 0.8, d * 0.08], 0.1, L * 0.16, 0.16, 0, turnY(s * 0.3));
      b.use(RIB, bone);
      for (let i = 0; i < 7; i++) b.box([s * w * (0.43 + 0.05 * r()), 2.2 + r() * (L - 3.4), -d * (0.05 + 0.22 * r())], 0.3, 0.4 + r() * 1.5, 0.3 + r() * 0.7, 0.04, turnY(s * 0.25));
      // A hose that has to be long enough for all of it.
      b.use(SKIN.iron, bone).tube([[s * w * 0.3, 1.2, -d * 0.44], [s * w * 0.4, L * 0.4, -d * 0.56], [s * w * 0.26, L * 0.86, -d * 0.42]], 0.13, 6);
    }
    // Thorns down its outer edge, each longer than the one below.
    for (let i = 0; i < 3; i++) { const y = L * (0.24 + 0.27 * i), k = (0.8 + 0.35 * i) * w * 0.55; b.use(RIB, bone).loft([[y, 0.5, 0.26, 1.5], [y + k * 0.9, 0.62 + k * 0.32, 0.13, 0.7], [y + k * 2, 0.6 + k * 0.62, 0.012, 0.03]].map(([yy, z, t, l]) => [[-t, yy, d * z - l * 0.4], [t, yy, d * z - l * 0.4], [t, yy + 0.02, d * z + l * 0.3], [-t, yy + 0.02, d * z + l * 0.3]] as V3[]), { flat: true }); }
    if (!last) continue;
    // The mouth: a throat with fire in it and four teeth round it.
    b.use(RIB, bone).lathe([[L - 0.6, 0.95], [L, 1.15], [L + 0.7, 1.12], [L + 0.7, 0.8], [L + 0.1, 0.62]], 14, true, false);
    b.use({ ...FURNACE, c: [1, 0.62, 0.26], glow: 10 }, bone).lathe([[L + 0.1, 0.7], [L + 0.2, 0.02]], 14, false, false);
    for (let i = 0; i < 4; i++) b.at([0, L, 0], turnY((i / 4) * TAU + 0.4), () => b.use(SHELL, bone).loft([[0, 1.0, 0.44], [1.6, 1.45, 0.34], [3.2, 1.15, 0.16], [4.1, 0.62, 0.02]].map(([y, z, t]) => [[-t, y, z - t], [t, y, z - t], [t * 0.7, y, z + t * 0.9], [-t * 0.7, y, z + t * 0.9]] as V3[]), { flat: true }));
  }
});
/** An eye, three metres across, looking along +z. Bones: 0 its housing, 1 and 2 the lids, 3 the light. */
export const spireeye = () => build((b) => {
  b.at([0, 0, 0], turnX(Math.PI / 2), () => {
    b.use(RIB, 0).lathe([[-1.8, 2.2], [0, 3], [1, 3.1], [1.5, 2.7]], 22, true, [true, false] as unknown as boolean);
    b.use(SHELL, 0).lathe([[1.5, 2.7], [0.7, 2.2]], 22, true, false);
    b.use(EYE, 3).lathe([[0.55, 2.15], [0.8, 1.5], [0.9, 0.02]], 20, false, false);
  });
  for (const [bone, s] of [[1, 1], [2, -1]] as const) b.use(SHELL, bone).loft([[1.1, 2.5], [1.55, 2.2]].map(([z, w]) => Array.from({ length: 12 }, (_, i) => { const a = (i / 11) * Math.PI; return [Math.cos(a) * w, s * (0.95 + Math.sin(a) * w * 0.62), z] as V3; })).map((g) => (s > 0 ? g : g.reverse())), { flat: true });
});
/** One vent of the ring, mouth along +z. Bones: 0 the throat, 1 to 3 its petals. */
export const spirevent = () => build((b) => {
  b.at([0, 0, 0], turnX(Math.PI / 2), () => { b.use({ ...SKIN.ember, c: [1, 0.62, 0.26], glow: 6 }, 0).lathe([[0, 1.3], [0.1, 0.02]], 14, false, false); b.use(RIB, 0).lathe([[-0.8, 1.8], [0.4, 1.9], [0.4, 1.4], [0, 1.3]], 14, true, false); });
  for (let i = 0; i < 3; i++) b.use(SHELL, i + 1).at([0, 0, 0.5], turnZ((i / 3) * TAU), () => b.loft([[0, 1.9], [0.3, 1.8]].map(([z, r]) => [[0, 0, z], ...Array.from({ length: 6 }, (_, j) => { const a = lerp(0.52, 2.62, j / 5); return [Math.cos(a) * r, Math.sin(a) * r, z] as V3; })] as V3[]), { flat: true }));
});
/** A great length of its shell after it has come down: open on the under side, ribs showing. Lies along x, its middle on the ground. */
export const spireshell = () => build((b) => {
  const arc = (x: number, k: number, n = 12): V3[] => Array.from({ length: n }, (_, i) => { const a = lerp(-0.35, Math.PI + 0.35, i / (n - 1)), q = 4.4 * k * (i % 2 ? 0.88 : 1); return [x, Math.sin(a) * q * 0.95 + 0.4, Math.cos(a) * q * 0.86] as V3; });
  const r = rand(17), rings = Array.from({ length: 7 }, (_, i) => arc(lerp(-8.4, 8.4, i / 6), lerp(1.05, 0.7, i / 6)));
  for (const p of rings[0]) p[0] -= r() * 1.8;
  for (const p of rings[6]) p[0] += r() * 2.2;
  b.use(SHELL).loft(rings, { flat: true, open: true });
  b.use(INNER).loft(rings.map((g) => g.map(([x, y, z]) => [x, y * 0.92, z * 0.92] as V3).reverse()), { flat: true, open: true });
  b.use(RIB);
  for (let i = 1; i < 6; i++) b.tube(arc(lerp(-8.4, 8.4, i / 6), lerp(1.0, 0.68, i / 6)).map(([x, y, z]) => [x, y * 0.9, z * 0.9] as V3), 0.26, 5);
});
/** What is left standing in the water where it was. */
export const spirestump = () => build((b) => {
  const r = rand(5);
  b.use(SHELL).loft([ring(12, 1), ring(14, 0.98), ring(17, 0.86)].map((g, i) => g.map(([x, y, z]) => [x, y - 12.6 + (i === 2 ? r() * -2.6 : 0) - (i ? 0.8 : 0), z] as V3)), { flat: true, caps: false });
  b.use(INNER).lathe([[0, 9.6], [1.5, 6], [0.8, 2], [2.4, 0.4]], 16, true);
  for (const [x, z] of BODY.legs) { const h = 1.5 + r() * 1.6; b.use(SHELL).box([x, h / 2 - 0.2, z], BODY.leg, h, BODY.leg, 0.2, turnZ((r() - 0.5) * 0.3)); }
  b.use(RIB);
  for (let i = 0; i < 9; i++) { const a = r() * TAU, q = 4 + r() * 6; b.box([Math.cos(a) * q, 0.8 + r(), Math.sin(a) * q], 1 + r() * 2.6, 0.5 + r(), 0.7 + r() * 2, 0.1, turnY(r() * 3)); }
});

// ——— the bomb ———
/** The sled and what is on it, pushed toward -z. Bones: 0 the frame, 1 the sun bomb, 2 the bar, 3 and 4 the clasps. Its middle is on the rails. */
export const bombsled = () => build((b) => {
  const w = SLED.w / 2, d = SLED.d / 2;
  b.use(SKIN.darkHull, 0);
  for (const s of [-1, 1]) {
    b.loft([[-d - 0.5, 0.42, 0.2], [-d + 0.1, 0.12, 0.3], [d, 0.12, 0.3]].map(([z, y, h]) => [[s * 1.1 - 0.13, y, z], [s * 1.1 + 0.13, y, z], [s * 1.1 + 0.13, y + h, z], [s * 1.1 - 0.13, y + h, z]] as V3[]), { flat: true });
    b.use(YELLOW, 0).box([s * w, 0.62, 0], 0.1, 0.2, SLED.d * 0.9, 0.02).use(SKIN.darkHull, 0);
  }
  for (const z of [-1.7, -0.5, 0.7, 1.9]) b.box([0, 0.48, z], SLED.w, 0.16, 0.3, 0.03);
  for (const z of [-1.35, 1.35]) b.use(SKIN.steel, 0).tube(Array.from({ length: 11 }, (_, i) => { const a = lerp(-0.2, Math.PI + 0.2, i / 10); return [Math.cos(a) * 0.93, 1.22 + Math.sin(a) * -0.72, z] as V3; }), 0.07, 6);
  // The bomb: a glowing cylinder in a cage, and a face of brass at each end with somebody's chalk on it.
  const sun: Skin = { ...SKIN.sea, c: [0.72, 0.9, 1], glow: 3.4 };
  b.at([0, 1.24, 0], turnX(Math.PI / 2), () => {
    b.use(sun, 1).lathe([[-1.7, 0.6], [1.7, 0.6]], 18, false, false);
    // Dark cast ends, a worn brass lip, and a ring of what is inside showing round the hub.
    for (const s of [-1, 1]) {
      const ring = (list: [number, number][], shut = true) => b.lathe(s < 0 ? list.map(([y, k]) => [-y, k] as [number, number]).reverse() : list, 24, true, shut);
      b.use({ ...SKIN.iron, c: [0.13, 0.13, 0.135], rough: 0.5 }, 1);
      ring([[1.46, 0.64], [1.5, 0.76], [1.8, 0.76], [1.93, 0.6]]);
      ring([[1.93, 0.36], [1.99, 0.33], [2.02, 0.2]]);
      b.use({ ...SKIN.oldGold, c: [0.5, 0.34, 0.16] }, 1);
      ring([[1.8, 0.765], [1.84, 0.79], [1.91, 0.77], [1.95, 0.7], [1.95, 0.62], [1.92, 0.58]], false);
      b.use({ ...sun, glow: 2.2 }, 1);
      ring([[1.935, 0.56], [1.945, 0.53], [1.935, 0.5]], false);
      b.use(SKIN.iron, 1);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.at([Math.cos(a) * 0.48, s * 1.93, Math.sin(a) * 0.48], turnY(-a), () => b.box([0, s * 0.03, 0], 0.34, 0.09, 0.09, 0.02)); }
    }
    b.use({ ...SKIN.oldGold, c: [0.5, 0.34, 0.16] }, 1);
    for (const y of [-0.55, 0.55]) b.lathe([[y - 0.09, 0.62], [y - 0.07, 0.72], [y + 0.07, 0.72], [y + 0.09, 0.62]], 18, true, false);
    b.use(SKIN.iron, 1);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.box([Math.cos(a) * 0.68, 0, Math.sin(a) * 0.68], 0.09, 3, 0.09, 0.015); }
  });
  // The bar, waist high, with worn grips; it lies down until the clasps are off.
  b.use(SKIN.steel, 2);
  for (const s of [-1, 1]) b.tube([[s * 0.95, 0.5, d], [s * 0.98, 0.8, d + 0.45], [s * 1, 1.06, SLED.bar]], 0.055, 7);
  b.tube([[-1.04, 1.06, SLED.bar], [1.04, 1.06, SLED.bar]], 0.05, 8);
  b.use(SKIN.leather, 2);
  for (const x of SLED.hands) for (const s of [-0.17, 0.17]) b.at([x + s, 1.06, SLED.bar], turnZ(Math.PI / 2), () => b.lathe([[-0.09, 0.066], [0.09, 0.066]], 9));
  for (const [bone, s] of [[3, -1], [4, 1]] as const) { b.use(SKIN.iron, bone).box([s * (w + 0.1), 0.34, 0], 0.34, 0.5, 0.9, 0.05); b.use({ ...AMBER, glow: 3 }, bone).box([s * (w + 0.28), 0.42, 0], 0.03, 0.14, 0.5, 0.01); }
});
/** Under the tower: two arms that take the bomb and shut. Bones: 0 the bed, 1 and 2 the arms. */
export const spirecradle = () => build((b) => {
  b.use(RIB, 0).box([0, 0.05, -1.4], 4.6, 0.5, 3.6, 0.1).box([0, 0.9, -3], 3.4, 1.6, 0.7, 0.12);
  for (const s of [-1, 1]) {
    b.use(BLUELIGHT, 0).box([s * 1.62, 0.36, -0.6], 0.12, 0.08, 5, 0.02);
    b.use(SKIN.steel, s < 0 ? 1 : 2).tube([[s * 2.1, 0.4, 0], [s * 2.2, 1.5, 0], [s * 1.3, 2.3, 0], [s * 0.2, 2.36, 0]], 0.2, 7).box([s * 2.1, 0.5, 0], 0.7, 0.9, 1, 0.1);
    b.use({ ...AMBER, glow: 3 }, s < 0 ? 1 : 2).box([s * 0.9, 2.5, 0], 0.7, 0.07, 0.16, 0.02);
  }
});
/** A brake catch beside the rails: a sprung tooth, and a lamp that says whether it has been passed. Bones 0 the post, 1 the tooth. */
export const brakecatch = () => build((b) => { for (const s of [-1, 1]) { b.use(SKIN.iron, 0).box([s * 1.75, 0.5, 0], 0.34, 1, 0.5, 0.05); b.use(YELLOW, 0).box([s * 1.75, 1.04, 0], 0.36, 0.1, 0.52, 0.02); b.use(BLUELIGHT, 0).ball([s * 1.75, 1.2, 0], 0.13, 8); b.use(SKIN.steel, 1).box([s * 1.4, 0.24, 0], 0.6, 0.16, 0.3, 0.03); } });
/** The trigger under the slit: a box with one lever. Bones 0 the box, 1 the lever. */
export const suntrigger = () => build((b) => { b.use(SKIN.darkHull, 0).box([0, 0.5, 0], 0.5, 1, 0.4, 0.05).box([0, 1.04, 0.02], 0.62, 0.1, 0.5, 0.03); b.use(BLUELIGHT, 0).box([0, 0.8, 0.21], 0.3, 0.06, 0.02, 0.005); b.use(SKIN.steel, 1).tube([[0, 1.06, 0], [0, 1.34, 0.1]], 0.026, 6); b.use({ ...AMBER, glow: 2.6 }, 1).tube([[-0.13, 1.34, 0.1], [0.13, 1.34, 0.1]], 0.036, 7); });
/** The shed's two doors, a hand thick. Bones 0 and 1, sliding along z. */
export const blastdoors = () => build((b) => { for (const [bone, s] of [[0, -1], [1, 1]] as const) { const l = V.door.w / 4; b.use(RUSTY, bone).box([0, 1.35, s * l], 0.34, 2.7, V.door.w / 2, 0.05); b.use(YELLOW, bone); for (let i = 0; i < 3; i++) b.box([0.18, 0.5 + i * 0.85, s * l], 0.03, 0.16, V.door.w / 2 - 0.16, 0.01, turnX(s * 0.5)); b.use(SKIN.steel, bone).box([0.2, 1.35, s * 0.12], 0.06, 2.5, 0.1, 0.02); } });

// ——— what breaks ———
/** Pieces of a low wall, end to end. Bones 0 to 4. In the parapet's own place: its middle, on the basin's floor. */
export const spireparapet = () => build((b) => {
  const { w, d, h } = PARAPETS[0], r = rand(8), cut = [-w / 2, -w * 0.31, -w * 0.08, w * 0.14, w * 0.33, w / 2];
  for (let i = 0; i < 5; i++) {
    const x = (cut[i] + cut[i + 1]) / 2, l = cut[i + 1] - cut[i], e = 0.16;
    b.use(tint(STONE, 0.9 + r() * 0.2), i).loft([[0, 0], [h * 0.5, e], [h, -e]].map(([y, o]) => [[cut[i] + (i ? o : 0), y, -d / 2], [cut[i + 1] + (i < 4 ? o : 0), y, -d / 2], [cut[i + 1] + (i < 4 ? o : 0), y, d / 2], [cut[i] + (i ? o : 0), y, d / 2]] as V3[]), { flat: true });
    b.use(SKIN.iron, i).box([x, h + 0.02, 0], l * 0.96, 0.1, d + 0.12, 0.02);
    b.use(tint(YELLOW, 0.7), i).box([x, 0.5, d / 2 + 0.01], l * 0.8, 0.14, 0.02, 0.004);
  }
});
/** The cracked buttress: five great courses, leaning on each other. Bones 0 to 4. */
export const spirebuttress = () => build((b) => {
  const { w, d, h } = BUTTRESS, r = rand(29);
  for (let i = 0; i < 5; i++) { const y = (i / 5) * h, k = 1 - i * 0.03; b.use(tint(STONE, 0.8 + r() * 0.25), i).box([(r() - 0.5) * 0.12, y + h / 10, (r() - 0.5) * 0.14], w * k, h / 5 - 0.03, d * k, 0.14, turnY((r() - 0.5) * 0.04)); }
  // The crack, which is what to look for: a line of the light inside.
  b.use({ ...AMBER, c: [1, 0.6, 0.26], glow: 1.8 }, 2);
  for (let i = 0; i < 9; i++) { const k = i / 8; b.box([w / 2 + 0.03, 0.5 + k * 5, -0.6 + Math.sin(i * 2.1) * 0.5], 0.05, 0.7, 0.09, 0.01, turnX(Math.sin(i * 3.3) * 0.7)); }
});
/** The power gantry: the beam and the leg that go (bone 1 the beam, 2 the leg, 3 the cable drum). The other leg is part of the place. */
export const spiregantry = () => build((b) => {
  const { x, w, h } = GANTRY;
  void x;
  b.use(RUSTY, 1).box([4, h - 0.6, 0], 10, 1.1, w, 0.1);
  for (let i = 0; i < 5; i++) b.use(SKIN.iron, 1).tube([[-0.6 + i * 2, h - 1.2, 0.6], [0.4 + i * 2, h - 0.1, 0.6], [1.4 + i * 2, h - 1.2, 0.6]], 0.07, 5);
  b.use({ ...BLUELIGHT, glow: 3 }, 1).box([4, h - 1.24, 0], 7, 0.1, 0.2, 0.02);
  b.use(tint(RUSTY, 0.8), 2).box([8, h / 2 - 0.6, 0], w, h - 1.2, w, 0.12);
  b.use(SKIN.iron, 3).at([4, h - 2.2, 0], turnX(Math.PI / 2), () => b.lathe([[-0.6, 1], [-0.45, 0.6], [0.45, 0.6], [0.6, 1]], 14, true));
});
/** The awning by the rail: posts (bone 0), three lengths of roof (1 to 3), and the railing that goes first (4). From the ground under its middle. */
export const spireawning = () => build((b) => {
  const { x, z, w, d, y } = AWNING;
  b.use(SKIN.iron, 0);
  for (const [px, pz] of AWNING.posts) b.box([px - x, y / 2, pz - z], 0.24, y, 0.24, 0.03).box([px - x, 0.1, pz - z], 0.5, 0.2, 0.5, 0.04);
  for (let i = 0; i < 3; i++) { const c = (i - 1) * (w / 3); b.use(tint(RUSTY, 0.8 + i * 0.12), i + 1).box([c, y + 0.1, 0], w / 3 - 0.03, 0.12, d + 0.8, 0.02); for (let j = 0; j < 4; j++) b.box([c - w / 6 + (j + 0.5) * (w / 12), y + 0.2, 0], 0.08, 0.1, d + 0.7, 0.02); b.use(SKIN.iron, i + 1).box([c, y - 0.06, -d / 2], w / 3, 0.2, 0.12, 0.02).box([c, y - 0.06, d / 2], w / 3, 0.2, 0.12, 0.02); }
  b.use({ ...WHITE, glow: 1.6 }, 2).box([0, y - 0.04, 0], 0.16, 0.08, 3, 0.02);
  b.use(SKIN.steel, 4).tube([[-w / 2, 1.05, -d / 2], [w / 2, 1.05, -d / 2]], 0.045, 6);
  for (let i = 0; i < 6; i++) b.tube([[-w / 2 + (i / 5) * w, 0, -d / 2], [-w / 2 + (i / 5) * w, 1.05, -d / 2]], 0.03, 5);
});
/** One carriage of the empty train, on its side or not: twelve metres, its lamps out. */
export const railcar = () => build((b) => {
  b.use({ ...SKIN.hull, c: [0.5, 0.52, 0.51] }).loft([[-6, 1.7, 0.7, 3.2], [-5.4, 1.8, 0.5, 3.6], [5.4, 1.8, 0.5, 3.6], [6, 1.6, 0.8, 3.1]].map(([z, w, y0, y1]) => [[-w, y0, z], [w, y0, z], [w, y1 - 0.5, z], [w * 0.7, y1, z], [-w * 0.7, y1, z], [-w, y1 - 0.5, z]] as V3[]), { flat: true });
  b.use(SKIN.darkHull);
  for (const s of [-1, 1]) for (const z of [-3.6, 0, 3.6]) b.box([s * 1.8, 1.9, z], 0.08, 1.9, 2.1, 0.03);
  b.use(DARKWIN);
  for (const s of [-1, 1]) for (const z of [-1.8, 1.8]) b.box([s * 1.82, 2.5, z], 0.05, 0.5, 1, 0.02);
  b.use(SKIN.iron);
  for (const s of [-1.1, 1.1]) for (const z of [-4, -2.6, 2.6, 4]) b.at([s, 0.45, z], turnZ(Math.PI / 2), () => b.lathe([[-0.12, 0.45], [0.12, 0.45]], 12));
});

// ——— the machines ———
/** A latch crab: a low clay-white lid on six ceramic feet. Bones: 0 the lid, 1 to 6 its legs from the hip, 7 the light underneath. Faces -z. */
export const latchcrab = () => build((b) => {
  b.use(CLAY, 0).lathe([[0.3, 0.42], [0.42, 0.66], [0.58, 0.62], [0.72, 0.36], [0.76, 0.02]], 12, true);
  b.use(SKIN.darkHull, 0).lathe([[0.26, 0.44], [0.32, 0.5]], 12, true);
  for (const s of [-1, 1]) b.use(CLAY, 0).loft([[-0.5, 0.2, 0.34], [-0.86, 0.13, 0.3], [-1.04, 0.03, 0.2]].map(([z, w, y]) => [[s * 0.26 - w, y, z], [s * 0.26 + w, y, z], [s * 0.26 + w * 0.6, y + 0.14, z], [s * 0.26 - w * 0.6, y + 0.14, z]] as V3[]), { flat: true });
  b.use({ ...AMBER, glow: 3 }, 0).box([0, 0.5, -0.66], 0.26, 0.05, 0.05, 0.01);
  for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1, z = (Math.floor(i / 2) - 1) * 0.42; b.use(SKIN.iron, i + 1).tube([[s * 0.42, 0.42, z], [s * 0.84, 0.66, z * 1.3], [s * 1.04, 0.3, z * 1.5]], 0.05, 6); b.use(CLAY, i + 1).loft([[0.36, 0.09], [0.12, 0.1], [0, 0.02]].map(([y, w]) => [[s * 1.06 - w, y, z * 1.52 - w], [s * 1.06 + w, y, z * 1.52 - w], [s * 1.06 + w, y, z * 1.52 + w], [s * 1.06 - w, y, z * 1.52 + w]] as V3[]), { flat: true }); }
  b.use(SOFT, 7).lathe([[0.18, 0.02], [0.22, 0.34], [0.3, 0.4]], 10);
});
/** A kite spotter: three sails of creased metal on one hinge. Bones: 0 the hinge, 1 and 2 the wings, 3 the tail, 4 the lamp. Faces -z. */
export const kitespotter = () => build((b) => {
  const sail: Skin = { ...SKIN.steel, c: [0.34, 0.37, 0.4], rough: 0.32 };
  b.use(SKIN.iron, 0).at([0, 0, 0], turnX(Math.PI / 2), () => b.lathe([[-0.5, 0.05], [-0.3, 0.16], [0.4, 0.16], [0.6, 0.06]], 8));
  b.use(SOFT, 0).ball([0, -0.16, 0.12], [0.16, 0.14, 0.26], 8);
  for (const [bone, s] of [[1, -1], [2, 1]] as const) {
    const p = (x: number, y: number, z: number): V3 => [s * x, y, z], fold = [p(0.1, 0.05, -0.9), p(0.1, 0, 0.7), p(1, 0.34, -0.55), p(1, 0.26, 0.9), p(1.9, 0.02, -0.1), p(2, -0.04, 1.1), p(2.9, 0.3, 0.9)];
    b.use(sail, bone);
    for (const [i, j, k] of [[0, 1, 2], [2, 1, 3], [2, 3, 4], [4, 3, 5], [4, 5, 6]]) { const t: [V3, V3, V3] = [fold[i], fold[j], fold[k]]; b.tri(...t); b.tri(t[0], t[2], t[1]); }
    b.use(SKIN.iron, bone).tube([p(0.1, 0.05, -0.9), p(1, 0.34, -0.55), p(1.9, 0.02, -0.1), p(2.9, 0.3, 0.9)], 0.03, 5);
  }
  b.use(sail, 3);
  const t: V3[] = [[0, 0.05, 0.6], [0, 0.9, 1.7], [0, 0, 2]];
  b.tri(t[0], t[1], t[2]);
  b.tri(t[0], t[2], t[1]);
  b.use({ ...WHITE, glow: 7 }, 4).at([0, -0.05, -0.62], turnX(Math.PI / 2), () => b.lathe([[-0.05, 0.13], [0.05, 0.1]], 10));
});
/** A breakwater ram: broad, low, two shields for a face. Bones: 0 the body, 1 and 2 the shields, 3 to 6 the feet, 7 the vent at its back. Faces -z. */
export const breakram = () => build((b) => {
  const PLATE: Skin = { ...SKIN.hull, c: [0.24, 0.28, 0.3], rough: 0.5, metal: 0.4 };
  const g = (z: number, w: number, y0: number, y1: number): V3[] => [[-w, y0, z], [w, y0, z], [w, y0 + (y1 - y0) * 0.6, z], [w * 0.62, y1, z], [-w * 0.62, y1, z], [-w, y0 + (y1 - y0) * 0.6, z]];
  b.use(PLATE, 0).loft([g(-1.1, 0.8, 0.6, 1.5), g(-0.6, 1.02, 0.45, 1.95), g(0.7, 0.96, 0.45, 1.8), g(1.35, 0.62, 0.65, 1.3)], { flat: true });
  b.use(RUSTY, 0);
  for (const z of [-0.3, 0.2, 0.7]) b.box([0, 1.86 - Math.abs(z) * 0.1, z], 1.1, 0.12, 0.2, 0.03);
  for (const [bone, s] of [[1, -1], [2, 1]] as const) {
    b.use(tint(PIER, 1.1), bone).loft([[0.16, 0.12], [0.6, 0.02], [1.6, 0.06], [2, 0.3]].map(([y, o]) => [[s * 0.03, y, -1.5 + o], [s * (1.12 - o * 0.6), y, -1.25 + o], [s * (1.12 - o * 0.6), y, -1.05 + o], [s * 0.03, y, -1.24 + o]] as V3[]).map((q) => (s > 0 ? q : q.reverse())), { flat: true });
    b.use(YELLOW, bone).box([s * 0.55, 1.1, -1.42], 0.8, 0.12, 0.05, 0.01, turnZ(s * 0.35));
    b.use({ ...AMBER, glow: 3.4 }, bone).box([s * 0.4, 1.52, -1.4], 0.34, 0.07, 0.05, 0.01);
  }
  for (let i = 0; i < 4; i++) { const s = i % 2 ? 1 : -1, z = i < 2 ? -0.55 : 0.75; b.use(SKIN.iron, i + 3).tube([[s * 0.95, 0.95, z], [s * 1.2, 0.55, z + 0.1], [s * 1.16, 0.16, z]], 0.13, 7).box([s * 1.16, 0.1, z - 0.06], 0.42, 0.2, 0.6, 0.05); }
  b.use(SOFT, 7).box([0, 1, 1.32], 0.72, 0.42, 0.12, 0.03);
  b.use(SKIN.iron, 0).box([0, 1.27, 1.34], 0.86, 0.08, 0.16, 0.02).box([0, 0.73, 1.34], 0.86, 0.08, 0.16, 0.02);
});
/** A great clean ring, one metre across: for warnings on the ground and the edge of the blast. */
export const warnring = () => build((b) => { b.use({ ...AMBER, c: [1, 0.62, 0.24], glow: 2.6 }); for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU, c = ((i + 0.7) / 24) * TAU, p = (q: number, k: number): V3 => [Math.cos(q) * k, 0, Math.sin(q) * k]; b.quad(p(a, 0.93), p(c, 0.93), p(c, 1), p(a, 1), [0, 1, 0]); } });

// ——— the place itself ———
/** Everything at the end of the line that never moves: called by the shore's own model. */
export function terminus(b: Builder, r: () => number, zt: number, radius: number) {
  const W = tint(PALEWALL, 0.7);
  // The eastern shed is only a shed.
  b.use(W).box([17, 6, -84], 9, 6.4, 14, 0.12);
  b.use(RUSTY).box([17, 9.4, -84], 10, 0.4, 15, 0.08);
  b.use(DARKWIN);
  for (let i = -2; i <= 2; i++) b.box([17 - 4.55, 6.6, -84 + i * 2.5], 0.06, 1.3, 1.1, 0.02);
  // The western one can be gone into: four walls, a slit, and a way in from the line.
  const x0 = V.x - V.w / 2, x1 = V.x + V.w / 2, z0 = V.z - V.d / 2, z1 = V.z + V.d / 2, t = V.t, top = 3 + V.h, wall = (xa: number, xb: number, ya: number, yb: number, za: number, zb: number) => b.box([(xa + xb) / 2, (ya + yb) / 2, (za + zb) / 2], xb - xa, yb - ya, zb - za, 0.05);
  b.use(W);
  wall(x0, x0 + t, 3, top, z0, z1);
  wall(x0, x1, 3, top, z1 - t, z1);
  wall(x0, x1, 3, 4 + V.slit.y0, z0, z0 + t);
  wall(x0, x1, 4 + V.slit.y1, top, z0, z0 + t);
  for (const s of [-1, 1]) wall(s < 0 ? x0 : V.x + V.slit.w / 2, s < 0 ? V.x - V.slit.w / 2 : x1, 3, top, z0, z0 + t);
  wall(x1 - t, x1, 3, top, z0, V.door.z - V.door.w / 2);
  wall(x1 - t, x1, 3, top, V.door.z + V.door.w / 2, z1);
  wall(x1 - t, x1, 6.7, top, V.door.z - V.door.w / 2, V.door.z + V.door.w / 2);
  b.use(RUSTY).box([V.x, 9.3, V.z], V.w + 1, 0.4, V.d + 1, 0.08);
  b.use(SKIN.iron).box([V.x, 4 + V.slit.y0 - 0.06, z0 + 0.3], V.slit.w + 0.4, 0.12, 0.9, 0.03).box([V.x, 4 + V.slit.y1 + 0.06, z0 + 0.3], V.slit.w + 0.4, 0.12, 0.9, 0.03);
  for (const s of [-1, 0, 1]) b.box([V.x + s * 1.5, 4 + (V.slit.y0 + V.slit.y1) / 2, z0 + 0.35], 0.08, V.slit.y1 - V.slit.y0, 0.08, 0.01);
  b.use(YELLOW);
  for (const s of [-1, 1]) b.box([x1 + 0.06, 5.35, V.door.z + s * (V.door.w / 2 + 0.16)], 0.14, 2.8, 0.26, 0.03);
  b.box([x1 + 0.06, 6.86, V.door.z], 0.14, 0.26, V.door.w + 0.6, 0.03);
  b.use(SKIN.wood).box([x0 + 1.3, 4.45, V.z + 3.6], 1, 0.9, 2.4, 0.05).box([x0 + 1.3, 5.2, V.z + 3.2], 0.8, 0.6, 1, 0.05);
  b.use({ ...AMBER, glow: 1.4 }).box([V.x, 8.9, V.z], 0.16, 0.08, 6, 0.02);
  lived(b, r);
  // The wall at the end of the line and the blue arch in the gap of it.
  const ax = BLUE.w / 2;
  b.use(PIER);
  for (const s of [-1, 1]) b.box([s * (ax + 9.4), 4.7, -97], 18.8, 1.4, 1.4, 0.1).box([s * (ax + 0.55), 6, BLUE.z], 1.1, 6, 1.8, 0.1).box([s * (ax + 0.2), 9.1, BLUE.z], 1.9, 0.9, 1.9, 0.12);
  b.box([0, 9.6, BLUE.z], BLUE.w + 2.4, 1, 1.9, 0.14);
  b.use(BLUELIGHT);
  for (const s of [-1, 1]) for (const f of [-1, 1]) b.box([s * (ax - 0.02), 6.2, BLUE.z + f * 0.72], 0.07, 5.2, 0.14, 0.02);
  for (const f of [-1, 1]) b.box([0, 9.06, BLUE.z + f * 0.72], BLUE.w, 0.07, 0.14, 0.02);
  // The rails go down into the basin and out the other side under the hill.
  const zs = Array.from({ length: 47 }, (_, i) => zt + 10 - i * 4), y = (z: number) => landAt(0, z) + 0.12;
  b.use(SKIN.steel);
  for (const s of [-1.1, 1.1]) b.tube(zs.map((z) => [s, y(z), z] as V3), 0.09, 5);
  b.use(SKIN.wood);
  for (let z = zt + 9; z > -148; z -= 1.3) b.box([0, y(z) - 0.1, z], 3.2, 0.14, 0.4, 0.03);
  // Two low guides between which a sled can be steered, and yellow lines along them that the water doubles.
  b.use(tint(YELLOW, 0.9));
  for (const s of [-1, 1]) for (let z = -100.6; z > -129; z -= 3.2) b.box([s * 2.5, F + 0.06, z], 0.16, 0.05, 2.5, 0.01);
  b.use(PIER).at([0, 4, zt], null, () => b.lathe([[-0.1, radius], [0.03, radius], [0.04, radius - 0.3]], 44, true));
  // The basin: a kerb round it, slabs under the water, and the wall beside the buttress.
  b.use(BASALT);
  for (let i = 0; i < 46; i++) { const x = (r() - 0.5) * 62, z = lerp(-101, -148, r()), w = 2.4 + r() * 3, h = 0.05 + r() * 0.05; if (Math.abs(x) > 3.6) b.box([x, F + h / 2 - 0.02, z], w, h, 1.8 + r() * 2.4, 0.02); }
  b.use(STONE).box([-24, F + 1.5, -119], 20, 3, 1.2, 0.12);
  b.use(SKIN.iron).box([-24, F + 3.04, -119], 20, 0.1, 1.3, 0.02);
  for (const s of [-1, 1]) for (let z = -102; z > -149; z -= 9.4) b.use(tint(PIER, 0.8)).box([s * (BASIN.x + 1.4), 4.1, z], 1.6, 1.3, 9.2, 0.1);
  b.use(RUSTY).box([GANTRY.x, F + GANTRY.h / 2, GANTRY.z], GANTRY.w, GANTRY.h, GANTRY.w, 0.12);
  b.use(YELLOW).box([GANTRY.x, F + 1, GANTRY.z], GANTRY.w + 0.06, 0.4, GANTRY.w + 0.06, 0.02);
}
/** What people had here before it was a fort, and what they left when they were told to go: flat on the walls or over everybody's head, so nobody is stopped by it. */
function lived(b: Builder, r: () => number) {
  const E = 12.44, W = V.x + V.w / 2 + 0.04, salt: Skin = { ...SKIN.linen, c: [0.56, 0.58, 0.57], rough: 0.95 }, wet: Skin = { ...PIER, c: [0.1, 0.115, 0.125], rough: 0.24 }, warm: Skin = { ...AMBER, c: [1, 0.6, 0.28], glow: 0.5 }, sea: Skin = { ...SKIN.sea, c: [0.1, 0.3, 0.34], rough: 0.3, glow: 0 }, clay: Skin = { ...SKIN.ivory, c: [0.6, 0.33, 0.2], rough: 0.4 };
  // Dark with wet at the foot, a crust of salt where it dries, and streaks under every drain.
  for (const [x, z0, z1] of [[E, -91, -77], [W, -91, -82.3], [W, -78.5, -77]] as const) for (let z = z0; z < z1; z += 0.72) {
    const d = Math.min(0.74, z1 - z), h = 0.5 + 0.09 * Math.sin(z * 1.7) + 0.05 * r();
    b.use(wet).box([x, 4 + h / 2, z + d / 2], 0.05, h, d, 0);
    if (r() < 0.75) b.use(salt).box([x, 4 + h + 0.02, z + d / 2], 0.045, 0.03 + 0.05 * r(), d, 0);
    if (r() < 0.32) { const l = 0.8 + 1.7 * r(); b.use(wet).box([x, 9.1 - l / 2, z + 0.3], 0.03, l, 0.09 + 0.08 * r(), 0); }
  }
  // Somebody left the lamps on. Their shutters are tied back with cord.
  for (const i of [-1, 0, 2]) b.use(warm).box([E - 0.03, 6.6, -84 + i * 2.5], 0.06, 1.12, 0.92, 0.01), b.use(SKIN.wood).box([E - 0.06, 6.6, -84 + i * 2.5], 0.05, 1.2, 0.05, 0).box([E - 0.06, 6.72, -84 + i * 2.5], 0.05, 0.05, 1, 0).box([E - 0.09, 6, -84 + i * 2.5], 0.16, 0.07, 1.1, 0.01);
  for (let i = -2; i <= 2; i++) for (const s of [-1, 1]) {
    const z = -84 + i * 2.5 + s * 0.86;
    b.use(tint(SKIN.wood, 0.7)).box([E, 6.6, z], 0.07, 1.34, 0.52, 0.01);
    for (const y of [6.2, 7]) b.use(SKIN.iron).box([E - 0.04, y, z], 0.03, 0.05, 0.5, 0);
    b.use(SKIN.linen).box([E - 0.05, 6.6, z + s * 0.2], 0.03, 0.4, 0.025, 0);
  }
  // The family pattern, laid by hand, and the armour that was bolted over half of it. It goes on behind.
  for (let i = 0; i < 12; i++) for (let j = 0; j < 6; j++) { const k = (i * 5 + j * 3) % 4; b.use(k === 0 ? clay : k === 2 ? salt : sea).box([E - 0.01, 4.86 + j * 0.2, -80.9 + i * 0.2], 0.05, 0.185, 0.185, 0.006); }
  b.use({ ...SKIN.darkHull, c: [0.2, 0.22, 0.24] }).box([E - 0.06, 5.3, -79.3], 0.07, 1.5, 1.5, 0.02);
  for (const y of [4.7, 5.9]) for (const z of [-79.9, -78.7]) b.use(SKIN.steel).box([E - 0.11, y, z], 0.05, 0.09, 0.09, 0.02);
  // Work clothes on a line under the eaves, still up.
  b.use(SKIN.iron);
  for (const z of [-90, -77.8]) b.box([E - 0.5, 8.55, z], 1, 0.05, 0.05, 0);
  b.tube([[E - 0.95, 8.55, -90], [E - 0.95, 8.36, -84], [E - 0.95, 8.55, -77.8]], 0.012, 4);
  for (let i = 0; i < 7; i++) {
    const z = -89 + i * 1.7, y = 8.5 - 0.14 * Math.sin(((z + 90) / 12.2) * Math.PI), c = [sea, clay, salt, { ...SKIN.linen, c: [0.22, 0.24, 0.27] as V3 }][i % 4], w = 0.4 + 0.2 * r(), h = 0.7 + 0.3 * r();
    b.use({ ...c, rough: 0.95, metal: 0 }); b.cloth = (p) => clamp((y - p[1]) * 0.35, 0, 0.35);
    for (const f of [1, -1]) b.loft([0, 0.5, 1].map((t) => { const q = [-1, 0, 1].map((s) => [E - 0.95 + f * 0.006, y - t * h, z + s * w * 0.5] as V3); return f > 0 ? q : q.reverse(); }), { open: true });
    b.cloth = null;
  }
  // The way to the shelter, painted for people who are running: arrows along the wall, and its number by the door.
  b.use(tint(YELLOW, 0.85));
  for (const z of [-90, -88, -86, -84]) for (const s of [-1, 1]) b.at([W, 5.5 + s * 0.16, z], turnX(s * 0.75), () => b.box([0, 0, 0], 0.03, 0.13, 0.6, 0));
  for (const x of [-14, -16, -18]) for (const s of [-1, 1]) b.at([x, 5.5 + s * 0.16, V.z + V.d / 2 + 0.04], turnZ(s * 0.75), () => b.box([0, 0, 0], 0.6, 0.13, 0.03, 0));
  // The door they mean, round at the back.
  const K = V.x - V.w / 2;
  for (const s of [-1, 1]) b.box([K - 0.04, 5.1, -83.6 + s * 0.66], 0.08, 2.3, 0.16, 0.01);
  b.box([K - 0.04, 6.3, -83.6], 0.08, 0.16, 1.48, 0.01);
  b.use(RUSTY).box([K - 0.03, 5.05, -83.6], 0.06, 2.2, 1.16, 0.02).use(SKIN.iron).box([K - 0.09, 5.05, -83.2], 0.08, 0.3, 0.06, 0.01);
  b.use(tint(YELLOW, 0.85));
  for (const [y, z, h, w] of [[6.1, -77.6, 0.1, 0.44], [5.72, -77.6, 0.1, 0.44], [5.34, -77.6, 0.1, 0.44], [5.91, -77.78, 0.4, 0.1], [5.53, -77.42, 0.4, 0.1]] as const) b.box([W, y, z], 0.03, h, w, 0);
}
/** A year on: the middle of the awning put back in whatever there was, which was pale tile. */
export const patchroof = () => build((b) => { const r = rand(77); b.use(SKIN.wood); for (const s of [-1, 1]) for (const z of [-3, 0, 3]) b.box([0, -0.07, z], 2.9, 0.1, 0.14, 0.02).box([s * 1.2, -0.12, 0], 0.12, 0.1, 7.4, 0.02); for (let i = 0; i < 5; i++) for (let j = 0; j < 9; j++) b.use(tint({ ...SKIN.ivory, c: [0.62, 0.7, 0.68] }, 0.85 + r() * 0.3)).box([(i - 2) * 0.56, 0.02 + r() * 0.03, (j - 4) * 0.84], 0.54, 0.06, 0.82, 0.02); });
/** One loose sheet off a roof, bent at a corner. */
export const roofsheet = () => build((b) => { b.use(RUSTY).box([0, 0, 0], 1.7, 0.03, 2.5, 0.008); for (let i = -3; i <= 3; i++) b.box([i * 0.24, 0.025, 0], 0.05, 0.03, 2.5, 0.01); });
/** The bolt out of the frame of the glass: as long as a finger. It goes a long way, for its size. */
export const framebolt = () => build((b) => { b.use({ ...SKIN.steel, c: [0.62, 0.6, 0.56] }).lathe([[-0.034, 0.006], [0.02, 0.006]], 9); b.lathe([[0.02, 0.013], [0.031, 0.013], [0.033, 0.009]], 6, true); });

// ——— what hangs out of its belly, what it came out of, and what it leaves ———
/** Let down out of the middle of it once it stands over the basin: the drum the small eye and the small vents ride on. Its own middle on the basin's floor. */
export const spirehub = () => build((b) => {
  const r = rand(61);
  b.use(SHELL).loft([[29, 2.2], [30.4, 6.4], [33, 8], [44, 6.8], [58, 6.4], [66, 8.4], [72, 9.6]].map(([y, w]) => Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * TAU, q = w * (i % 3 ? 1 : 0.92); return [Math.cos(a) * q, y, Math.sin(a) * q] as V3; })), { flat: true, caps: [true, false] });
  b.use(RIB).lathe([[30.8, 8.4], [31.8, 9.3], [36.2, 9.3], [37.2, 8.2]], 30, true, false).lathe([[59, 7], [59.8, 8.4], [64.2, 8.4], [65.2, 7]], 30, true, false);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.3; b.use(SKIN.iron).tube([[Math.cos(a) * 7.2, 38, Math.sin(a) * 7.2], [Math.cos(a) * 9, 52, Math.sin(a) * 9], [Math.cos(a) * 13, 71, Math.sin(a) * 13]], 0.42, 7); b.use({ ...FURNACE, glow: 3 }).box([Math.cos(a + 0.5) * 6.75, 50, Math.sin(a + 0.5) * 6.75], 0.7, 9, 0.7, 0.1); }
  for (let i = 0; i < 26; i++) { const a = r() * TAU, y = 39 + r() * 18; b.use(i % 2 ? RIB : INNER).box([Math.cos(a) * 6.7, y, Math.sin(a) * 6.7], 1 + r() * 1.4, 0.8 + r() * 2.6, 1 + r(), 0.1, turnY(-a)); }
});
/** The ground it lifted to get out: great slabs of basalt on end round a hole. Radius 1. */
const turnMul = (a: Q4, b: Q4): Q4 => qmul(a, b);
export const spirepit = () => build((b) => {
  const r = rand(907);
  for (let i = 0; i < 54; i++) {
    const a = (i / 54) * TAU + r() * 0.1, q = 0.93 + r() * 0.3, h = 0.1 + r() * 0.2, w = 0.07 + r() * 0.09;
    b.use(i % 3 ? { ...STONE, c: [0.2, 0.21, 0.22] } : { ...BASALT, c: [0.09, 0.095, 0.1] }).box([Math.cos(a) * q, h * 0.25, Math.sin(a) * q], 0.05 + r() * 0.06, h, w, 0.008, turnMul(turnY(-a + (r() - 0.5) * 0.5), turnZ(-0.35 - r() * 0.7)));
  }
  for (let i = 0; i < 70; i++) { const a = r() * TAU, q = 1.1 + r() * 0.55, h = 0.01 + r() * 0.05; b.use({ ...BASALT, c: [0.12, 0.125, 0.13] }).box([Math.cos(a) * q, h * 0.2, Math.sin(a) * q], h * (1 + r()), h, h * (1 + r()), 0.003, turnY(r() * 3)); }
});
/** One of its feet, sheared off at the ankle and still standing in the mud. */
export const spirestub = () => build((b) => {
  const r = rand(71), h = SPIRE.leg / 2;
  const at = (y: number, k: number, j = 0): V3[] => Array.from({ length: 16 }, (_, i) => { const u = i % 4, e = Math.floor(i / 4), q = lerp(-1, 1, u / 4), p = [[q, -1], [1, q], [-q, 1], [-1, -q]][e]; return [p[0] * h * k, y + r() * j, p[1] * h * k] as V3; });
  b.use(SHELL).loft([at(-8, 1.1), at(3, 1.1), at(6, 1), at(9, 0.96, 4)], { flat: true, caps: false });
  b.use(INNER).box([0, 5, 0], h * 1.84, 4, h * 1.84, 0.3);
  b.use(RIB).box([0, 1.6, 0], SPIRE.leg + 4, 3, SPIRE.leg + 4, 0.7);
  for (let i = 0; i < 22; i++) b.use(i % 3 ? INNER : SKIN.iron).box([(r() - 0.5) * h * 1.6, 8 + r() * 3, (r() - 0.5) * h * 1.6], 0.5 + r() * 1.4, 2 + r() * 5, 0.5 + r() * 1.2, 0.1, turnX((r() - 0.5) * 0.8));
  for (let i = 0; i < 9; i++) b.use({ ...FURNACE, glow: 1.6 }).box([(r() - 0.5) * h * 1.4, 7.2, (r() - 0.5) * h * 1.4], 1 + r() * 2, 0.4, 1 + r() * 2, 0);
});

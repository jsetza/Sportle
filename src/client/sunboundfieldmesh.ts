/**
 * SUNBOUND: models for the Field of Mirrors. The burning tower and its eye, the mirrors that feed
 * it, and what it left of the people who tried to cross. Sizes come from sunboundfield.ts, the
 * table the server collides against, so whatever looks like shade is shade.
 */
import { lerp, qmul, type V3 } from "../shared/sunbound.ts";
import { ALL_MIRRORS, GREAT, TOWER, WAGON } from "../shared/sunboundfield.ts";
import { KIND, SKIN, build, rand, tint, turnX, turnY, turnZ, type Builder, type Skin } from "./sunboundmesh.ts";

const POLISH: Skin = { c: [0.93, 0.89, 0.8], rough: 0.05, metal: 1, glow: 0, kind: KIND.plain };
const BRONZE: Skin = { c: [0.71, 0.58, 0.42], rough: 0.36, metal: 0.95, glow: 0, kind: KIND.gold };
const CHAR: Skin = { c: [0.1, 0.085, 0.08], rough: 0.95, metal: 0, glow: 0, kind: KIND.plain };
const RED_LAMP: Skin = { ...SKIN.ember, c: [1, 0.2, 0.08], glow: 5 };
const sq = (y: number, q: number, t = q, x = 0, z = 0): V3[] => [[x + q, y, z + t], [x - q, y, z + t], [x - q, y, z - t], [x + q, y, z - t]];
/** The closed sun of the Throne: a disc and a ring of rays, facing +z. */
const sigil = (b: Builder, at: V3, r: number, thick = 0.12) =>
  b.at(at, null, () => {
    b.at([0, 0, 0], turnX(Math.PI / 2), () => b.lathe([[-thick, r], [thick, r]], 22, true));
    for (let i = 0; i < 12; i++) b.at([0, 0, 0], turnZ((i / 12) * Math.PI * 2), () => b.box([0, r * 1.42, 0], r * 0.14, r * 0.5, thick * 1.3, 0.02));
  });

/** The tower, origin on the ground at its middle; its gate faces the field (+z). */
export const sunTower = () =>
  build((b) => {
    const H = TOWER.h,
      E = TOWER.eye;
    b.use(SKIN.black).loft([sq(-4, 5.5), sq(1.2, 4.95), sq(9, 4.05), sq(15.4, 3.5), sq(H, 3.3)], { flat: true });
    b.use(SKIN.darkStone).box([0, -0.5, 0], 10.9, 2.6, 10.9, 0.35);
    // Four raked ribs, and courses that tie them.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.use(SKIN.darkStone).loft([[-3, 5.2, 0.95], [8, 4.3, 0.75], [17.4, 3.4, 0.6], [19.6, 3.7, 0.5]].map(([y, q, k]) => sq(y, k, k, sx * q, sz * q)), { flat: true });
    for (const [y, q] of [[5.4, 4.55], [10.6, 4], [15.8, 3.55]]) b.use(SKIN.darkStone).box([0, y, 0], q * 2 + 0.4, 0.42, q * 2 + 0.4, 0.08);
    b.use(SKIN.oldGold);
    for (const y of [5.75, 16.15]) b.box([0, y, 0], (y < 9 ? 4.55 : 3.5) * 2 + 0.3, 0.12, (y < 9 ? 4.55 : 3.5) * 2 + 0.3, 0.03);
    // The gate its keepers come out of.
    b.use(SKIN.darkStone).box([0, 2.1, 4.9], 4.4, 4.9, 1, 0.2);
    b.use(SKIN.iron).box([0, 1.75, 5.3], 2.9, 3.7, 0.4, 0.08);
    b.use(SKIN.oldGold).box([0, 1.75, 5.55], 0.14, 3.6, 0.1, 0.02);
    sigil(b, [0, 7.9, 4.42], 0.8);
    for (const s of [-1, 1]) b.use(RED_LAMP).ball([s * 1.95, 3.9, 5.5], 0.17, 8);
    // Banners on three sides, slits of light on all of them.
    b.use(SKIN.crimson);
    for (const a of [Math.PI / 2, Math.PI, -Math.PI / 2]) b.at([0, 0, 0], turnY(a), () => b.banner([[-1.15, 14.9, 3.72], [0, 14.9, 3.8], [1.15, 14.9, 3.72]], [[-1.15, 6.6, 4.5], [0, 5.7, 4.62], [1.15, 6.6, 4.5]], 10, 0.5));
    for (let i = 0; i < 4; i++) for (const y of [12.4, 13.4]) b.use({ ...SKIN.lamp, glow: 1.1 }).at([0, 0, 0], turnY((i * Math.PI) / 2), () => { for (const x of [-2.1, 2.1]) b.box([x, y, 3.72], 0.16, 0.62, 0.14, 0.02); });
    // The crown, and the arms that hold the sun up.
    b.use(SKIN.darkStone).box([0, H + 0.3, 0], 8.4, 0.9, 8.4, 0.2);
    b.use(SKIN.iron).lathe([[H, 2.3], [H + 1.4, 2], [H + 2.2, 1.1], [E - 4, 0.75], [E - 3.4, 1.35], [E - 3.05, 1.35]], 14, true);
    for (const s of [-1, 1]) {
      b.use(SKIN.iron).tube([[s * 3, H + 0.4, 0], [s * 5.1, H + 1.6, 0], [s * 6.4, H + 4.2, 0], [s * 6.55, E, 0]], (k) => lerp(0.72, 0.42, k), 8, true, true);
      b.use(SKIN.iron).tube([[0, H + 0.6, s * 3.2], [s * 2.4, H + 1.8, s * 2.6], [s * 5.4, H + 3.4, 0]], 0.2, 6, true);
      b.use(SKIN.oldGold).at([s * 6.55, E, 0], turnZ(Math.PI / 2), () => b.lathe([[-0.45, 0.62], [0.45, 0.62]], 12, true));
    }
    // Winches and cable, up to the eye.
    for (const [x, z] of [[-2.4, 2.4], [2.4, -2.4], [2.6, 2.2]] as const) b.use(BRONZE).at([x, H + 1.35, z], turnZ(Math.PI / 2), () => b.lathe([[-0.5, 0.72], [-0.42, 0.45], [0.42, 0.45], [0.5, 0.72]], 12, true)).use(SKIN.wrap).tube([[x, H + 1.8, z], [x * 0.3, E - 3.2, z * 0.3]], 0.05, 5, false);
  });
/** The broken sun the Throne took from the Order's temple, facing the field. Origin at its middle. */
export const sunRing = () =>
  build((b) => {
    const arc = (a0: number, a1: number, R: number, t: number, d: number, m: number) =>
      b.loft(Array.from({ length: m + 1 }, (_, i) => { const a = lerp(a0, a1, i / m), c = Math.cos(a), s = Math.sin(a); return [[c * (R - t), s * (R - t), -d], [c * (R + t), s * (R + t), -d], [c * (R + t), s * (R + t), d], [c * (R - t), s * (R - t), d]] as V3[]; }), { flat: true });
    b.use(SKIN.darkStone);
    arc(-1.12, 4.26, TOWER.ring, 0.62, 0.55, 40);
    b.use(SKIN.oldGold);
    arc(-1.08, 4.22, TOWER.ring - 0.8, 0.14, 0.62, 40);
    arc(-1.08, 4.22, TOWER.ring + 0.1, 0.12, 0.62, 40);
    for (let i = 0; i < 11; i++) { const a = lerp(-0.95, 4.1, i / 10); b.at([0, 0, 0], turnZ(a - Math.PI / 2), () => b.loft([[TOWER.ring + 0.5, 0.26], [TOWER.ring + (i % 2 ? 1.7 : 2.4), 0.04]].map(([y, k]) => sq(y, k, 0.2)), { flat: true })); }
  });
/** Eight shutters, and where they are hinged on the rim of the eye. */
export const PETALS = { n: 8, r: 1.86, z: -0.8 };
/**
 * The eye, looking along -z. Bones: 0 the housing, 1 to 8 the shutters (origin at the hinge),
 * 9 to 11 a third of the glass each, 12 the yoke it turns in (which only ever swings round).
 */
export const sunEye = () =>
  build((b) => {
    const F: ReturnType<typeof turnX> = turnX(-Math.PI / 2);
    b.use(SKIN.iron, 0).at([0, 0, 0], F, () => b.lathe([[-2.35, 0.35], [-2.15, 1.15], [-1.3, 1.95], [-0.2, 2.28], [0.55, 2.2], [0.86, 2.05]], 20));
    b.use(SKIN.oldGold, 0).at([0, 0, 0], F, () => b.lathe([[0.62, 2.24], [0.9, 2.2], [0.96, 1.9], [0.8, 1.7]], 24, true, false));
    // A furnace throat behind the glass.
    b.use({ ...SKIN.ember, glow: 1.5 }, 0).at([0, 0, 0], F, () => b.lathe([[-0.35, 0.05], [-0.3, 1.05], [0.35, 1.62]], 18, false, false));
    b.use({ ...SKIN.lamp, glow: 7 }, 0).ball([0, 0, 0.05], [0.72, 0.72, 0.5], 12);
    for (let i = 0; i < 8; i++) b.use(BRONZE, 0).at([0, 0, 0], turnZ((i + 0.5) * (Math.PI / 4)), () => b.tube([[0, 2.22, -0.5], [0, 2.32, 0.3], [0, 2, 1.35], [0, 1, 2.25]], 0.1, 5, true, true));
    for (let p = 0; p < PETALS.n; p++) {
      const at = (k: number, lift: number): [number, number, number] => {
        const a = k * Math.PI * 0.5,
          R = PETALS.r + lift;
        return [Math.max(0.015, PETALS.r * Math.cos(a)) * Math.tan(Math.PI / PETALS.n) * 1.015, R * Math.cos(a) - PETALS.r, -(1.42 + lift) * Math.sin(a)];
      };
      const rows = (lo: number, hi: number, w: number) => Array.from({ length: 7 }, (_, i) => {
        const [x, y, z] = at(i / 6, lo),
          [, y2, z2] = at(i / 6, hi);
        return [[-x * w, y, z], [x * w, y, z], [x * w, y2, z2], [-x * w, y2, z2]] as V3[];
      });
      b.use(SKIN.darkHull, 1 + p).loft(rows(0, 0.11, 1), { flat: true });
      b.use(SKIN.oldGold, 1 + p).loft(rows(0.1, 0.16, 0.16), { flat: true });
    }
    for (let k = 0; k < 3; k++) {
      // A lens in three pieces, each cast by a different hand.
      const a0 = (k / 3) * Math.PI * 2 + 0.55,
        n = 9;
      b.use({ c: [1, 0.62, 0.24], rough: 0.08, metal: 0.1, glow: 2.6 + k * 0.25, kind: KIND.plain }, 9 + k);
      const fan = (z: number, r: number, bulge: number) => [0, 0.45, 0.82, 1].map((u) => Array.from({ length: n }, (_, i) => { const a = a0 + 0.02 + ((Math.PI * 2) / 3 - 0.04) * (i / (n - 1)); return [Math.cos(a) * r * u, Math.sin(a) * r * u, z - bulge * (1 - u * u)] as V3; }));
      for (const g of [fan(-0.52, 1.66, 0.34), fan(-0.44, 1.66, 0.1)]) b.loft(g, { open: true });
    }
    b.use(SKIN.iron, 12).tube([[0, -3.2, 0], [-1.5, -3.05, 0], [-2.55, -1.9, 0], [-2.66, 0, 0]], 0.3, 8).tube([[0, -3.2, 0], [1.5, -3.05, 0], [2.55, -1.9, 0], [2.66, 0, 0]], 0.3, 8);
    for (const s of [-1, 1]) b.use(SKIN.oldGold, 12).at([s * 2.5, 0, 0], turnZ(Math.PI / 2), () => b.lathe([[-0.3, 0.5], [0.3, 0.5]], 12, true));
  });

/** One mirror's stand (bone `foot`, origin on the ground) and its glass (bone `glass`, origin on the axle). It shines toward -z. */
function mirror(b: Builder, foot: number, glass: number, w: number, h: number, seed: number) {
  const r = rand(seed),
    axle = 0.35 + h / 2,
    big = h > 4,
    t = big ? 0.2 : 0.13;
  for (const s of [-1, 1]) {
    const x = s * (w / 2 + 0.16);
    b.use(SKIN.iron, foot).box([x, axle / 2 - 0.3, 0], t, axle + 0.7, t * 1.5, 0.03);
    b.use(SKIN.wood, foot).tube([[x, axle * 0.92, 0.1], [x + s * 0.12, -0.25, h * 0.4]], t * 0.55, 6);
    b.use(BRONZE, foot).at([x + s * 0.14, axle, 0], turnZ(Math.PI / 2), () => b.lathe([[-0.05, h * 0.09], [0.05, h * 0.09]], 12, true));
  }
  b.use(SKIN.wood, foot).box([0, 0.08, h * 0.38], w + 0.7, t * 1.1, t * 1.1, 0.02).box([0, -0.02, 0.02], w + 0.5, t * 1.4, t * 1.4, 0.02);
  // The bright side, its hammered back, and the ribs that keep it true.
  b.use(POLISH, glass).box([0, 0, -0.075], w, h, 0.05, 0.02);
  b.use(BRONZE, glass).box([0, 0, -0.01], w - 0.06, h - 0.06, 0.07, 0.02);
  b.use(SKIN.iron, glass);
  for (const s of [-1, 1]) b.box([0, s * (h / 2 - 0.05), 0.02], w + 0.08, 0.16, 0.2, 0.03).box([s * (w / 2 - 0.05), 0, 0.02], 0.16, h, 0.2, 0.03);
  const ribs = big ? 4 : 3;
  for (let i = 1; i <= ribs; i++) b.box([lerp(-w / 2, w / 2, i / (ribs + 1)), 0, 0.07], 0.1, h - 0.2, 0.11, 0.02);
  b.box([0, 0, 0.1], w - 0.2, 0.14, 0.14, 0.03);
  if (big) {
    b.use(SKIN.oldGold, glass);
    sigil(b, [0, 0, 0.26], 0.78, 0.1);
    b.use(SKIN.crimson, glass);
    for (const s of [-1, 1]) b.drape([[s * 2.2 - 0.6, h / 2 - 0.2, 0.2], [s * 2.2, h / 2 - 0.2, 0.24], [s * 2.2 + 0.6, h / 2 - 0.2, 0.2]], [[s * 2.2 - 0.6, -h * 0.24, 0.24], [s * 2.2, -h * 0.32, 0.3], [s * 2.2 + 0.6, -h * 0.24, 0.24]], 7, 0.5);
  } else {
    // The Throne numbers everything it owns.
    b.use(SKIN.crimson, glass).box([w * 0.28, h * 0.23, 0.05], 0.62, 0.5, 0.03, 0.005);
    b.use(SKIN.ivory, glass);
    for (let i = 0; i < 1 + Math.floor(r() * 4); i++) b.box([w * 0.28 - 0.18 + i * 0.12, h * 0.23, 0.068], 0.05, 0.3, 0.01, 0.002);
  }
}
/** Ordinary mirrors are drawn a dozen at a time: stands on bones 0 to 11, glass on 12 to 23. */
export const ROW = 12;
export const mirrors = () =>
  build((b) => {
    for (let i = 0; i < ROW; i++) mirror(b, i, ROW + i, ALL_MIRRORS[0].w, ALL_MIRRORS[0].h, 300 + i);
  });
/** What is left when the glass goes: teeth round the frame. Bones 0 to 11, origin on the axle. */
export const mirrorTeeth = () =>
  build((b) => {
    const { w, h } = ALL_MIRRORS[0];
    for (let i = 0; i < ROW; i++) {
      const r = rand(700 + i);
      b.use(SKIN.iron, i);
      for (const s of [-1, 1]) b.box([0, s * (h / 2 - 0.05), 0.02], w + 0.08, 0.16, 0.2, 0.03).box([s * (w / 2 - 0.05), 0, 0.02], 0.16, h, 0.2, 0.03);
      b.box([-w * 0.25, -h * 0.1, 0.07], 0.1, h * 0.76, 0.11, 0.02);
      for (let k = 0; k < 13; k++) {
        const top = r() < 0.35,
          x = (r() - 0.5) * (w - 0.5),
          l = 0.2 + r() * (top ? 0.45 : 0.9),
          y = top ? h / 2 - 0.1 : -h / 2 + 0.1,
          s = top ? -1 : 1,
          k2 = 0.12 + r() * 0.24;
        b.use(POLISH, i).loft([[[x - k2, y, -0.09], [x + k2, y, -0.09], [x + k2, y, -0.05], [x - k2, y, -0.05]], [[x - 0.02 + (r() - 0.5) * 0.2, y + s * l, -0.09], [x + 0.02, y + s * l, -0.09], [x + 0.02, y + s * l, -0.05], [x - 0.02, y + s * l, -0.05]]], { flat: true });
      }
    }
  });
/** How long a great mirror's rope is drawn: from the top of the glass down into the sand. */
export const ROPE = 8;
/** A great mirror. Bones: 0 its stand, 1 its glass (on the axle), 2 the rope (from its top end, hanging along -y), 3 the stake. */
export const greatMirror = () =>
  build((b) => {
    mirror(b, 0, 1, GREAT[0].w, GREAT[0].h, 9);
    b.use({ ...SKIN.crimson, c: [0.55, 0.1, 0.07] }, 2).lathe([[0, 0.05], [-ROPE, 0.05]], 6, true);
    for (const [y, s] of [[-2.2, 1], [-3.7, -1], [-5.1, 1]]) b.use(SKIN.crimson, 2).drape([[0, y, 0], [s * 0.24, y - 0.03, 0], [s * 0.46, y - 0.05, 0]], [[0, y - 0.75, 0.02], [s * 0.2, y - 0.9, 0.05], [s * 0.42, y - 0.7, 0.03]], 5, 0.9);
    b.use(SKIN.iron, 3).lathe([[-0.8, 0.09], [0.7, 0.07], [0.74, 0.16], [0.82, 0.16], [0.86, 0.05]], 8, true).box([0, 0.02, 0], 0.7, 0.16, 0.7, 0.04);
    b.use(RED_LAMP, 3).ball([0, 0.98, 0], 0.13, 8);
  });
/** A hauler that tried to cross by day. */
export const burntWagon = () =>
  build((b) => {
    const r = rand(23),
      { w, d, h } = WAGON;
    b.use(CHAR);
    for (const s of [-1, 1]) b.tube([[-w / 2 - 0.3, 0.75, s * 0.85], [-w / 2 + 0.1, 0.14, s * 0.85], [w / 2 - 0.5, 0.06, s * 0.85], [w / 2 + 0.2, 0.3, s * 0.85]], 0.11, 6);
    b.box([0, 0.62, 0], w, 0.2, d, 0.04);
    for (const s of [-1, 1]) for (let i = 0; i < 8; i++) if (r() > 0.14) b.use(i % 3 ? CHAR : tint(SKIN.wood, 0.42)).box([-w / 2 + 0.32 + i * 0.62, 1.05 + r() * 0.08, s * (d / 2 - 0.06)], 0.56, 0.74 + r() * 0.16, 0.08, 0.015);
    // Hoops, and most of a cover.
    for (let i = 0; i < 5; i++) b.use(SKIN.iron).tube(Array.from({ length: 9 }, (_, j) => { const a = (j / 8) * Math.PI; return [-w / 2 + 0.3 + i * 1.1, 1.3 + Math.sin(a) * (h - 1.38), Math.cos(a) * (d / 2 - 0.08)] as V3; }), 0.045, 5);
    b.use({ ...SKIN.linen, c: [0.24, 0.17, 0.12] });
    for (let i = 0; i < 4; i++) {
      const from = i === 1 ? 0.42 : i === 3 ? 0.18 : 0;
      b.cloth = (p) => (p[1] < 1.6 ? 0.25 : 0.05);
      b.loft([0, 1].map((e) => Array.from({ length: 9 }, (_, j) => { const a = lerp(from, 1, j / 8) * Math.PI; return [-w / 2 + 0.3 + (i + e) * 1.1, 1.3 + Math.sin(a) * (h - 1.34), Math.cos(a) * (d / 2 - 0.04)] as V3; })), { open: true });
      b.cloth = null;
    }
    b.use({ ...SKIN.umber, c: [0.3, 0.17, 0.11] });
    for (let i = 0; i < 4; i++) b.at([w / 2 + 0.5 + r() * 0.9, -0.05, (r() - 0.5) * 2.2], qmul(turnY(r() * 6), turnZ(1.2 + r() * 0.4)), () => b.lathe([[0, 0.14], [0.2, 0.24], [0.44, 0.2], [0.55, 0.09]], 8));
    b.use(SKIN.bone).ball([w / 2 + 0.7, 0.1, 0.8], [0.12, 0.13, 0.15], 8);
  });

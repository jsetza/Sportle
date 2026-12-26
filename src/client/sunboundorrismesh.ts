/**
 * SUNBOUND, Reenacted: models for the Pale Heron in one piece, the hanging city of Orris and the
 * seven ships that carry it. Built from the numbers in sunboundorris.ts wherever somebody can
 * stand or cut; the rest is out of reach. The front of a ship is toward -z.
 */
import { lerp, type V3 } from "../shared/sunbound.ts";
import { HERON, PIER } from "../shared/sunboundorris.ts";
import { SKIN, STYLES, build, rand, tint, turnX, turnY, turnZ, type Builder, type Skin, type Style } from "./sunboundmesh.ts";

const PAINT: Skin = { ...SKIN.hull, c: [0.8, 0.79, 0.75], metal: 0.15, rough: 0.55 } as Skin,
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
function block(b: Builder, x: number, y: number, z: number, w: number, h: number, d: number, top = true) {
  const X = w / 2, Z = d / 2;
  b.quad([x - X, y, z + Z], [x + X, y, z + Z], [x + X, y + h, z + Z], [x - X, y + h, z + Z], [0, 0, 1]);
  b.quad([x + X, y, z - Z], [x - X, y, z - Z], [x - X, y + h, z - Z], [x + X, y + h, z - Z], [0, 0, -1]);
  b.quad([x + X, y, z + Z], [x + X, y, z - Z], [x + X, y + h, z - Z], [x + X, y + h, z + Z], [1, 0, 0]);
  b.quad([x - X, y, z - Z], [x - X, y, z + Z], [x - X, y + h, z + Z], [x - X, y + h, z - Z], [-1, 0, 0]);
  if (top) b.quad([x - X, y + h, z + Z], [x + X, y + h, z + Z], [x + X, y + h, z - Z], [x - X, y + h, z - Z], [0, 1, 0]);
}
/** A flat sheet facing `n` (one of the axes), used for windows and painted marks. */
const pane = (b: Builder, a: V3, u: V3, v: V3, n: V3) => {
  const p = (i: number, j: number): V3 => [a[0] + u[0] * i + v[0] * j, a[1] + u[1] * i + v[1] * j, a[2] + u[2] * i + v[2] * j];
  b.quad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), n);
};
/** A number as stencilled on a hull: seven strokes, some missing. Lies in x and y, faces `f` along z. */
const SEGS: [number, number, number, number][] = [[0, 1, 0.5, 0.12], [0.5, 0.5, 0.12, 0.42], [0.5, -0.5, 0.12, 0.42], [0, -1, 0.5, 0.12], [-0.5, -0.5, 0.12, 0.42], [-0.5, 0.5, 0.12, 0.42], [0, 0, 0.5, 0.12]];
const DIGIT = ["012345", "12", "01643", "01236", "1256", "02356", "023456", "012", "0123456", "012356"];
export const digit = (n: number) =>
  build((b) => {
    b.use({ ...SKIN.ivory, c: [0.9, 0.82, 0.62], rough: 0.8 });
    for (const s of DIGIT[n] ?? "") {
      const [x, y, w, h] = SEGS[Number(s)];
      pane(b, [x, y, 0], [w, 0, 0], [0, h, 0], [0, 0, 1]);
      pane(b, [x, y, -0.02], [-w, 0, 0], [0, h, 0], [0, 0, -1]);
    }
  });

// ——— the Pale Heron, whole, from inside ———
/** The cabin and the gallery behind it. The windows are holes: what is outside is really there. */
export function heronCabin(b: Builder) {
  const r = rand(11);
  // Decking, cabin and gallery.
  b.use(LINER);
  for (let z = -4.1; z < 4.6; z += 1.1) for (const x of [-2.03, -0.68, 0.68, 2.03]) b.box([x, -0.05, z + 0.55], 1.32, 0.1, 1.06, 0.012);
  for (let z = 4.7; z < 12.6; z += 1.1) for (const x of [0.45, 1.8]) b.box([x, -0.05, z + 0.55], 1.32, 0.1, 1.06, 0.012);
  b.use(SKIN.oldGold);
  for (let z = 5; z < 12.4; z += 0.55) b.box([1.15, 0.006, z], 0.9, 0.02, 0.06, 0.004);
  // Starboard side: a sill, a long opening, and the wall over it.
  const side = (sx: number, z0: number, z1: number, y0: number, y1: number, s: Skin = LINER) => {
    b.use(s).box([sx * 2.62, (y0 + y1) / 2, (z0 + z1) / 2], 0.14, y1 - y0, z1 - z0, 0.02);
    b.use(PAINT).box([sx * 2.74, (y0 + y1) / 2, (z0 + z1) / 2], 0.08, y1 - y0, z1 - z0, 0.02);
  };
  side(1, -4.1, 7.9, -0.1, 0.95);
  side(1, -4.1, 12.9, 2.32, 2.7);
  side(1, 3.6, 7.9, 0.95, 2.32);
  side(1, 7.9, 10.9, -0.1, 0.42);
  side(1, 10.9, 12.9, -0.1, 2.32);
  b.use(SKIN.iron);
  for (const z of [-3.95, -1.6, 0.35, 2.4, 3.6]) b.box([2.62, 1.64, z], 0.13, 1.42, z === -1.6 || z === 0.35 || z === 2.4 ? 0.07 : 0.16, 0.025);
  b.box([2.55, 0.97, -0.2], 0.3, 0.06, 7.7, 0.02).box([2.58, 2.32, -0.2], 0.2, 0.08, 7.7, 0.02);
  // The bay: a heavier frame, worn bright along the sill.
  for (const z of [7.9, 10.9]) b.box([2.6, 1.3, z], 0.26, 2.1, 0.2, 0.04);
  b.box([2.6, 2.28, 9.4], 0.26, 0.16, 3.1, 0.04);
  b.use(SKIN.steel).box([2.56, 0.44, 9.4], 0.36, 0.07, 3, 0.02);
  // Port side: shut, with a round light, lockers and the sealed case.
  side(-1, -4.1, 4.8, -0.1, 2.7);
  b.use(SKIN.iron).at([-2.52, 1.55, -1.2], turnZ(Math.PI / 2), () => b.lathe([[-0.03, 0.34], [0.05, 0.36], [0.07, 0.28]], 18));
  b.use({ ...SKIN.glass, c: [0.1, 0.13, 0.16] }).at([-2.49, 1.55, -1.2], turnZ(Math.PI / 2), () => b.lathe([[-0.02, 0.28], [0, 0.28]], 18));
  b.use(tint(LINER, 1.25));
  for (const z of [0.9, 1.9, 2.9]) b.box([-2.32, 0.55, z], 0.46, 1.05, 0.92, 0.03).box([-2.36, 1.95, z], 0.4, 0.62, 0.92, 0.03);
  b.use(SKIN.oldGold);
  for (const z of [0.9, 1.9, 2.9]) b.box([-2.07, 0.62, z], 0.03, 0.05, 0.22, 0.01).box([-2.14, 1.76, z], 0.03, 0.04, 0.2, 0.01);
  // Mourning Star, strapped shut and staying that way until the wreck.
  b.use(SKIN.wrap).box([-2.05, 1.24, 1.9], 0.18, 0.16, 1.5, 0.05);
  b.use(SKIN.crimson).box([-2.05, 1.24, 1.45], 0.2, 0.18, 0.06, 0.02).box([-2.05, 1.24, 2.35], 0.2, 0.18, 0.06, 0.02);
  b.use({ ...SKIN.gold, glow: 0.2 }).box([-1.95, 1.24, 1.9], 0.012, 0.05, 0.05, 0.01);
  // Bulkheads: behind the cabin, along the gallery, and at the end of it.
  b.use(LINER).box([-1.45, 1.3, 4.68], 2.5, 2.8, 0.14, 0.03).box([-0.24, 1.3, 8.7], 0.14, 2.8, 7.9, 0.03).box([1.2, 1.3, 12.75], 3, 2.8, 0.14, 0.03);
  b.use(SKIN.iron).box([-0.12, 1.3, 4.68], 0.16, 2.7, 0.26, 0.04).box([1.2, 2.3, 4.68], 2.8, 0.18, 0.24, 0.04);
  // Overhead: ribs, a low arch, two warm strips and straps that hang by themselves.
  b.use(LINER);
  for (const [x0, x1, z0, z1] of [[-2.7, 2.7, -4.1, 4.7], [-0.3, 2.7, 4.7, 12.8]] as const) b.box([(x0 + x1) / 2, 2.72, (z0 + z1) / 2], x1 - x0, 0.1, z1 - z0, 0.02);
  b.use(SKIN.iron);
  for (const z of [-3.9, -2.1, -0.3, 1.5, 3.3]) b.box([0, 2.6, z], 5.3, 0.14, 0.16, 0.03);
  for (let z = 5.4; z < 12.6; z += 1.5) b.box([1.2, 2.6, z], 2.9, 0.14, 0.14, 0.03).box([-0.1, 1.3, z], 0.12, 2.6, 0.14, 0.03);
  b.use({ ...AMBER, glow: 1.5 }).box([-1.5, 2.64, 0.6], 0.07, 0.03, 2.4, 0.01).box([0.4, 2.64, 8.6], 0.07, 0.03, 3.4, 0.01);
  b.use(SKIN.leather);
  for (const [x, z] of [[1.9, -0.7], [1.9, 1.6], [1.5, 6.4], [-0.9, 3.6]] as const) b.tube([[x, 2.55, z], [x + 0.02, 2.2, z], [x + 0.03, 2.0, z + 0.05], [x - 0.02, 2.2, z + 0.08], [x, 2.55, z + 0.08]], 0.016, 5);
  // The flying end: a console the width of the cabin, a tall windscreen in three.
  b.use(tint(LINER, 0.8)).box([0, 0.42, -3.6], 5.2, 0.88, 0.95, 0.05);
  b.use(tint(LINER, 1.1)).box([0, 0.9, -3.42], 5, 0.1, 0.9, 0.03, turnX(0.24));
  b.use(SKIN.glass);
  for (const x of [-1.9, -1.1, -0.3, 0.5]) b.box([x, 0.98, -3.38], 0.62, 0.03, 0.44, 0.015, turnX(0.24));
  b.use({ ...SKIN.ember, glow: 1.2 });
  for (let i = 0; i < 9; i++) b.box([-2.1 + i * 0.32, 1.0, -3.3 - (i % 3) * 0.08], 0.06 + r() * 0.12, 0.012, 0.015, 0.002, turnX(0.24));
  b.use({ ...SKIN.sea, glow: 0.9 });
  for (let i = 0; i < 5; i++) b.box([-1.9 + i * 0.5, 1.02, -3.48], 0.1, 0.012, 0.012, 0.002, turnX(0.24));
  b.use(SKIN.iron);
  for (const x of [-2.5, -0.95, 0.95, 2.5]) b.box([x, 1.72, -4.06], 0.1, 1.62, 0.12, 0.03);
  b.box([0, 2.5, -4.06], 5.2, 0.14, 0.14, 0.03).box([0, 0.94, -4.02], 5.2, 0.1, 0.16, 0.03);
  // The yoke, both grips worn through to brass, and Eska's seat and the one behind it.
  b.use(SKIN.iron).tube([[-0.75, 0.85, -3.1], [-0.75, 1.02, -2.72]], 0.04, 8).tube([[-1, 1.12, -2.66], [-0.98, 1.0, -2.7], [-0.75, 0.98, -2.7], [-0.52, 1.0, -2.7], [-0.5, 1.12, -2.66]], 0.026, 8);
  b.use(SKIN.oldGold).box([-1, 1.12, -2.66], 0.045, 0.14, 0.05, 0.015).box([-0.5, 1.12, -2.66], 0.045, 0.14, 0.05, 0.015);
  for (const [x, z, turn] of [[HERON.eska.x, HERON.eska.z, 0], [0.2, 2.7, -0.5]] as const)
    b.at([x, 0, z], turnY(turn), () => {
      b.use(SKIN.iron).box([0, 0.2, 0], 0.16, 0.4, 0.34, 0.03).box([0, 0.02, 0], 0.5, 0.05, 0.6, 0.02);
      b.use(SKIN.leather).box([0, 0.42, 0], 0.54, 0.12, 0.54, 0.04).box([0, 0.86, 0.29], 0.5, 0.84, 0.1, 0.05, turnX(0.12)).box([0, 1.36, 0.36], 0.28, 0.22, 0.09, 0.04, turnX(0.12));
      b.use(SKIN.crimson).box([-0.17, 0.95, 0.22], 0.045, 0.7, 0.02, 0.006, turnX(0.12)).box([0.17, 0.95, 0.22], 0.045, 0.7, 0.02, 0.006, turnX(0.12));
    });
  // Housing for the two needles, hung beside the glass on the starboard side.
  b.use(SKIN.iron).box([1.62, 1.34, -3.14], 0.62, 0.42, 0.12, 0.04).box([1.62, 1.05, -3.2], 0.12, 0.3, 0.1, 0.02);
  b.use(SKIN.oldGold).box([1.62, 1.56, -3.1], 0.66, 0.03, 0.17, 0.01).box([1.62, 1.12, -3.1], 0.66, 0.03, 0.17, 0.01);
  b.use({ ...SKIN.glass, c: [0.06, 0.055, 0.05] }).box([1.62, 1.34, -3.076], 0.54, 0.34, 0.01, 0.004);
  b.use({ ...SKIN.ivory, c: [0.6, 0.56, 0.48] });
  for (let i = -4; i <= 4; i++) b.box([1.62 + i * 0.055, 1.2, -3.07], 0.006, i ? 0.03 : 0.06, 0.004, 0.001);
  // The gallery's right hand: pipes, a coil of rope, the pedal under the bay.
  b.use(SKIN.darkHull).tube([[2.46, 1.9, 3.8], [2.46, 1.9, 7.7]], 0.05, 8).tube([[2.42, 1.75, 3.8], [2.42, 1.75, 7.6]], 0.03, 8);
  b.use(SKIN.wrap).at([2.38, 1.15, 6], turnZ(Math.PI / 2), () => b.lathe([[-0.06, 0.24], [0, 0.29], [0.07, 0.24]], 14, false, false));
  b.use(SKIN.iron).box([HERON.pedal.x + 0.35, 0.05, HERON.pedal.z], 0.5, 0.1, 0.5, 0.02);
}
/** The brake: bone 0 is its quadrant on the sill, bone 1 the handle, turning about its foot. */
export const heronbrake = () =>
  build((b) => {
    b.use(SKIN.iron, 0).box([0, -0.1, 0], 0.16, 0.1, 0.42, 0.02);
    b.loft([-0.045, 0.045].map((x) => Array.from({ length: 12 }, (_, i) => { const a = lerp(-1, 1, i / 11); return [x, Math.cos(a) * 0.2 - 0.12, Math.sin(a) * 0.2] as V3; })), { flat: true });
    b.use({ ...YELLOW, glow: 0.12 }, 1).tube([[0, -0.06, 0], [0, 0.2, 0]], 0.022, 8).box([0, 0.26, 0], 0.05, 0.16, 0.06, 0.02);
    b.use(SKIN.wrap, 1).box([0, 0.27, 0], 0.054, 0.09, 0.064, 0.02);
    b.use({ ...WHITE, glow: 0.4 }, 1).box([0, 0.35, 0], 0.04, 0.02, 0.05, 0.008);
  });
/** The two marks on the glass: bone 0 what the load does, bone 1 what the trim answers. Same white, different shape. */
export const needles = () =>
  build((b) => {
    const W: Skin = { ...WHITE, glow: 1.5 };
    b.use(W, 0).box([0, 0.02, 0], 0.012, 0.2, 0.006, 0.002).tri([-0.03, 0.15, 0], [0.03, 0.15, 0], [0, 0.1, 0]);
    b.use(W, 1).box([0, -0.02, 0.008], 0.012, 0.16, 0.006, 0.002).tri([0.03, -0.13, 0.008], [-0.03, -0.13, 0.008], [0, -0.08, 0.008]);
  });
/** An emergency hook cutter: blunt back, one short edge. Held like the sword, and nothing like it. */
export const hookcutter = () =>
  build((b) => {
    b.use(SKIN.wrap).tube([[0, -0.17, 0], [0, 0.1, 0]], 0.019, 8);
    b.use(YELLOW).box([0, 0.12, 0], 0.05, 0.05, 0.05, 0.012);
    b.use(SKIN.iron).tube([[0, 0.12, 0], [0, 0.72, 0]], 0.017, 8);
    b.use(SKIN.steel).loft([[[-0.006, 0.66, 0.02], [0.006, 0.66, 0.02], [0.006, 0.66, -0.05], [-0.006, 0.66, -0.05]], [[-0.006, 0.8, 0.02], [0.006, 0.8, 0.02], [0.003, 0.82, -0.09], [-0.003, 0.82, -0.09]], [[-0.005, 0.88, -0.02], [0.005, 0.88, -0.02], [0.001, 0.83, -0.16], [-0.001, 0.83, -0.16]], [[-0.004, 0.86, -0.17], [0.004, 0.86, -0.17], [0.001, 0.76, -0.19], [-0.001, 0.76, -0.19]]], { flat: true });
  });
/** A dock baton: insulated, heavy at the end, made for knocking clamps shut. */
export const baton = () =>
  build((b) => {
    b.use(SKIN.wrap).tube([[0, -0.16, 0], [0, 0.13, 0]], 0.022, 8);
    b.use(SKIN.leather).lathe([[0.13, 0.032], [0.15, 0.032]], 10);
    b.use({ ...SKIN.crimson, c: [0.5, 0.16, 0.05], rough: 0.6 }).tube([[0, 0.15, 0], [0, 0.78, 0]], (k) => 0.022 + k * 0.008, 10);
    b.use(SKIN.iron).lathe([[0.76, 0.034], [0.86, 0.036], [0.88, 0.024]], 10);
    b.use(WHITE).lathe([[0.4, 0.0285], [0.44, 0.029]], 10, false, false);
  });
/** What is caught in the fork. Bones: 0 the upper or left half, 1 the other; each has its red wrap. */
export const wrap = (n: number) =>
  build((b) => {
    const s = rand(30 + n);
    for (const bone of [0, 1]) {
      const e = bone ? -1 : 1;
      b.use(SKIN.iron, bone);
      for (let i = 0; i < 5; i++) {
        const x = (s() - 0.5) * 0.12, z = (s() - 0.5) * 0.12;
        const pts: V3[] = [[x * 0.4, 0, z * 0.4], [x, e * 0.35, z], [x * 1.6 + 0.05, e * 0.95, z * 1.4]];
        b.tube(n ? pts.map(([a, c, d]) => [a, d, c] as V3) : pts, 0.022, 6);
      }
      b.use(RED, bone);
      for (let i = 0; i < 4; i++) {
        const y = e * (0.02 + i * 0.045);
        if (n) b.at([0, 0, y], turnX(Math.PI / 2), () => b.lathe([[-0.02, 0.1], [0, 0.112], [0.02, 0.1]], 10, false, false));
        else b.lathe([[y - 0.02, 0.1], [y, 0.112], [y + 0.02, 0.1]], 10, false, false);
      }
    }
    // The line to cut along, a hair of light in the cloth.
    b.use({ ...SKIN.ember, c: [1, 0.55, 0.3], glow: 1.4 }, 0);
    if (n) b.box([-0.118, 0, 0], 0.004, 0.26, 0.01, 0.001);
    else b.box([-0.118, 0, 0], 0.004, 0.01, 0.26, 0.001);
  });
/** The white line that must not be cut: it carries the Heron. */
export const whiteline = () => build((b) => void b.use(WHITE).tube([[0, 0.5, 0], [0.1, 1.3, 0.05], [0, 2.2, 0]], 0.035, 8));
/** A sheet of hull bent across the opening. */
export const fairing = () =>
  build((b) => {
    b.use(PAINT).loft([[[-0.02, -0.9, -0.7], [0.02, -0.9, -0.7], [0.02, -0.9, 0.7], [-0.02, -0.9, 0.7]], [[0.1, 0, -0.75], [0.14, 0, -0.75], [0.2, 0, 0.72], [0.16, 0, 0.72]], [[-0.06, 0.9, -0.62], [-0.02, 0.9, -0.62], [0.1, 0.85, 0.5], [0.06, 0.85, 0.5]]], { flat: true });
    b.use(SKIN.iron);
    for (const y of [-0.6, 0.1, 0.6]) b.box([0.02, y, 0], 0.05, 0.06, 1.35, 0.01);
  });
/** The fork itself, outside the bay: an arm, two prongs, and a jaw that shuts (bone 1). */
export const fork = () =>
  build((b) => {
    b.use(PAINT, 0).loft([[[2.7, 0.1, 8.9], [2.7, 0.5, 8.9], [2.7, 0.5, 9.9], [2.7, 0.1, 9.9]], [[5.6, 0.45, 9.1], [5.6, 0.75, 9.1], [5.6, 0.75, 9.7], [5.6, 0.45, 9.7]]].map((q) => q as V3[]), { flat: true });
    b.use(SKIN.iron, 0);
    for (const s of [-1, 1]) b.box([6.1, 0.6, 9.4 + s * 0.42], 1.3, 0.3, 0.16, 0.04);
    b.use(YELLOW, 0).box([6.7, 0.6, 9.4 - 0.42], 0.14, 0.32, 0.18, 0.03).box([6.7, 0.6, 9.4 + 0.42], 0.14, 0.32, 0.18, 0.03);
    b.use(SKIN.steel, 1).box([0, 0, 0.42], 0.24, 0.26, 0.9, 0.05);
    b.use(YELLOW, 1).box([0, 0.15, 0.42], 0.2, 0.05, 0.6, 0.01);
  });
/** What the fork shuts on: a post of pale rock with an iron jaw let into it, its middle at y 0. */
export const berthrock = () =>
  build((b) => {
    const r = rand(77), rings: V3[][] = [];
    for (let i = 0; i < 16; i++) {
      const y = -46 + i * 3.4, w = 3.4 + (15 - i) * 0.3;
      rings.push(Array.from({ length: 11 }, (_, k) => { const a = (k / 11) * Math.PI * 2, q = w * (0.86 + r() * 0.28); return [Math.max(-0.2, 3.6 + Math.cos(a) * q), y + r() * 0.8, Math.sin(a) * q * 0.95] as V3; }));
    }
    b.use(PALEROCK).loft(rings, { flat: true });
    b.use(SKIN.iron).box([-0.1, 0, 0], 0.5, 0.9, 2.1, 0.08).box([-0.5, 0.36, 0], 0.7, 0.16, 1.5, 0.04).box([-0.5, -0.36, 0], 0.7, 0.16, 1.5, 0.04);
    b.use(YELLOW).box([-0.86, 0.36, 0], 0.05, 0.18, 1.52, 0.01).box([-0.86, -0.36, 0], 0.05, 0.18, 1.52, 0.01);
    // Ladders and lamps going by are what says how fast.
    b.use(SKIN.oldGold);
    for (let y = -40; y < 5; y += 0.6) b.box([-0.35, y, 1.9], 0.05, 0.05, 0.5, 0.01);
    b.use(AMBER);
    for (let y = -40; y < 5; y += 7) b.box([-0.4, y, -1.9], 0.12, 0.3, 0.12, 0.03);
  });
/** The seventh cable, a unit long and a unit across: stretched to wherever it runs. */
export const line7 = () => build((b) => void b.use({ ...SKIN.steel, c: [0.34, 0.33, 0.32], rough: 0.5 }).lathe([[0, 1], [1, 1]], 10, false, false));
/** What runs out along it when the brake takes: a white band, one long. */
export const stripe = () => build((b) => void b.use({ ...WHITE, glow: 1.6 }).lathe([[0, 1.3], [0.1, 1.5], [0.9, 1.5], [1, 1.3]], 10));
/** The passenger cage. Bone 1 is what shows of the crack; the window faces the Heron (-x). */
export const cage = () =>
  build((b) => {
    b.use(tint(SKIN.oldGold, 0.8)).box([0, 0, 0], 2.3, 0.12, 2.2, 0.03).box([0, 2.5, 0], 2.4, 0.14, 2.3, 0.04);
    b.use(SKIN.iron);
    for (const x of [-1.1, 1.1]) for (const z of [-1.05, 1.05]) b.box([x, 1.25, z], 0.09, 2.5, 0.09, 0.02);
    b.box([-1.12, 0.5, 0], 0.06, 0.9, 2.1, 0.02).box([-1.12, 2.3, 0], 0.06, 0.34, 2.1, 0.02).box([1.12, 1.25, 0], 0.05, 2.4, 2.1, 0.02).box([0, 0.6, 1.07], 2.2, 1.1, 0.05, 0.02).box([0, 0.6, -1.07], 2.2, 1.1, 0.05, 0.02);
    b.tube([[-0.9, 2.55, 0], [0, 3.5, 0]], 0.05, 6).tube([[0.9, 2.55, 0], [0, 3.5, 0]], 0.05, 6).lathe([[3.4, 0.16], [3.75, 0.2], [3.9, 0.1]], 10);
    b.use({ ...AMBER, glow: 2.4 }).box([0, 2.38, 0], 0.5, 0.05, 0.5, 0.02);
    b.use({ ...WHITE, glow: 0.7 }, 1);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.283 + 0.3, l = 0.16 + (i % 3) * 0.07;
      b.at([-1.155, 1.55, 0.1], turnX(a), () => b.box([0, l / 2, 0], 0.006, l, 0.007, 0.001).box([0, l * 0.7, l * 0.12], 0.006, 0.006, l * 0.3, 0.001));
    }
  });

// ——— the pier where Tavi stands ———
export const pier = () =>
  build((b) => {
    const { x0, x1, z0, z1, y, tongue: t } = PIER, r = rand(5);
    b.use(tint(SKIN.darkStone, 0.75)).box([(x0 + x1) / 2, y - 0.3, (z0 + z1) / 2], x1 - x0, 0.6, z1 - z0, 0.05);
    // The tongue goes round the cage's way down.
    b.box([(t.x + x0) / 2, y - 0.3, (t.z0 + 2) / 2], x0 - t.x, 0.6, 2 - t.z0, 0.05).box([(t.x + 7.2) / 2, y - 0.3, (2 + t.z1) / 2], 7.2 - t.x, 0.6, t.z1 - 2, 0.05);
    b.use(tint(SKIN.sandstone, 0.6));
    for (let x = x0 + 1; x < x1; x += 2.1) for (let z = z0 + 1; z < z1; z += 2.1) if (r() < 0.8) b.box([x, y - 0.012, z], 2 - r() * 0.1, 0.03, 2 - r() * 0.1, 0.008);
    b.use(SKIN.iron);
    for (let i = 0; i < 7; i++) b.box([x0 + 3 + i * 6, y - 1.6, (z0 + z1) / 2], 0.5, 2.6, z1 - z0 - 1, 0.08);
    // Rails: broken only where the cage comes in.
    b.use(SKIN.oldGold);
    const rail = (a: V3, c: V3) => {
      const n = Math.max(1, Math.round(Math.hypot(c[0] - a[0], c[2] - a[2]) / 1.6));
      for (let i = 0; i <= n; i++) b.box([lerp(a[0], c[0], i / n), y + 0.5, lerp(a[2], c[2], i / n)], 0.06, 1, 0.06, 0.01);
      for (const h of [0.55, 1]) b.tube([[a[0], y + h, a[2]], [c[0], y + h, c[2]]], 0.028, 6);
    };
    rail([x0, 0, z1], [x1, 0, z1]);
    rail([x0, 0, z0], [x1, 0, z0]);
    rail([t.x + 0.1, 0, t.z0], [t.x + 0.1, 0, t.z1]);
    rail([x0, 0, 4.8], [x0, 0, z1]);
    // A lamp post, a winch house and somebody's crates.
    b.use(SKIN.iron).box([14, y + 1.7, z0 + 0.4], 0.1, 3.4, 0.1, 0.02);
    b.use(AMBER).ball([14, y + 3.5, z0 + 0.4], 0.17, 8);
    b.use(OCHRE).box([30, y + 1.6, z0 + 1.6], 5, 3.2, 2.6, 0.08);
    b.use(CLAY).box([30, y + 3.35, z0 + 1.6], 5.5, 0.3, 3.1, 0.06);
    b.use(AMBER).box([29, y + 1.7, z0 + 2.93], 1.1, 0.8, 0.04, 0.01);
    b.use(SKIN.wood).box([12, y + 0.35, z1 - 0.7], 0.9, 0.7, 0.8, 0.04).box([13.1, y + 0.3, z1 - 0.8], 0.8, 0.6, 0.7, 0.04).box([12.2, y + 0.95, z1 - 0.7], 0.7, 0.5, 0.6, 0.04);
  });

// ——— Orris ———
/** Where each shelf runs: from, to, and how high its street is over the pier's. */
export const SHELVES = [[70, 180, 0], [188, 372, 19], [384, 640, 43]] as const;
const WALLS: Skin[] = [OCHRE, tint(OCHRE, 1.18), { ...OCHRE, c: [0.62, 0.38, 0.24] }, { ...SKIN.sandstone, c: [0.78, 0.68, 0.54] }, { ...OCHRE, c: [0.5, 0.43, 0.36] }];
const ROOFS: Skin[] = [CLAY, tint(CLAY, 0.8), { ...SKIN.oldGold, c: [0.3, 0.42, 0.37], metal: 0.3, rough: 0.7 }];
/** One house, front toward +z, standing on y 0. */
function house(b: Builder, r: () => number, w: number, h: number, d: number) {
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
/** A sixth of the city, `k` of three kinds, from -30 to +30 degrees about -z. Its middle is the city's. */
export const orris = (k: number) =>
  build((b) => {
    const r = rand(400 + k * 31), A = Math.PI / 6, at = (rad: number, a: number, y: number): V3 => [Math.sin(a) * rad, y, -Math.cos(a) * rad];
    const seg = 7, ang = (i: number) => -A + (2 * A * i) / seg;
    SHELVES.forEach(([r0, r1, y], s) => {
      for (let i = 0; i < seg; i++) {
        const [a, c] = [ang(i), ang(i + 1)], n: V3 = [-Math.sin((a + c) / 2), 0, Math.cos((a + c) / 2)];
        // The street, the face it shows the middle, and the dark under it.
        b.use(tint(SKIN.sandstone, 0.62)).quad(at(r0, a, y), at(r0, c, y), at(r1, c, y), at(r1, a, y), [0, 1, 0]);
        b.use(s ? tint(OCHRE, 0.72) : tint(SKIN.darkStone, 0.9)).quad(at(r0, a, y - (s ? 19 : 9)), at(r0, c, y - (s ? 19 : 9)), at(r0, c, y), at(r0, a, y), n);
        b.use(tint(SKIN.darkHull, 0.8));
        const deep = [-9, -26, -34][s];
        b.quad(at(r0, c, deep + (s ? y - 19 - deep : 0)), at(r0, a, deep + (s ? y - 19 - deep : 0)), at(r1, a, deep), at(r1, c, deep), [0, -1, 0]);
        if (s === 2) b.use(SKIN.hull).quad(at(r1 + 14, a, 8), at(r1 + 14, c, 8), at(r1, c, y + 3), at(r1, a, y + 3), [Math.sin((a + c) / 2), 0.2, -Math.cos((a + c) / 2)]), b.use(SKIN.darkHull).quad(at(r1 - 60, a, deep), at(r1 - 60, c, deep), at(r1 + 14, c, 8), at(r1 + 14, a, 8), [Math.sin((a + c) / 2), -0.6, -Math.cos((a + c) / 2)]);
        // Doors and windows cut into the risers, where the cheap rooms are.
        if (s) for (let j = 0; j < 8; j++) {
          const q = lerp(a, c, (j + 0.5) / 8), p = at(r0 - 0.15, q, y - 4 - (j % 3) * 4.4);
          b.use(r() < 0.55 ? { ...AMBER, glow: 0.9 + r() * 1.4 } : DARKWIN);
          pane(b, p, [Math.cos(q) * 0.9, 0, Math.sin(q) * 0.9], [0, 1.1, 0], [-Math.sin(q), 0, Math.cos(q)]);
        }
      }
      // A rail along every drop.
      b.use(SKIN.oldGold);
      const posts = Math.round((r0 * 2 * A) / (s ? 7 : 3));
      for (let i = 0; i < posts; i++) {
        const p = at(r0 + 0.5, lerp(-A, A, i / posts), y), q = at(r0 + 0.5, lerp(-A, A, (i + 1) / posts), y);
        block(b, p[0], y, p[2], 0.16, 1.2, 0.16, false);
        b.quad([p[0], y + 1.05, p[2]], [q[0], y + 1.05, q[2]], [q[0], y + 1.25, q[2]], [p[0], y + 1.25, p[2]], [-Math.sin(0), 0, 1]);
      }
      // Rows of houses with lanes between, every front toward the middle.
      const rows = [[84, 101, 124, 149], [201, 226, 252, 284, 318, 350], [400, 430, 462, 498, 536, 576, 612]][s];
      rows.forEach((rad, row) => {
        const step = (s ? 13 : 10.5) + row * (s ? 1.5 : 0.6), n = Math.floor((rad * 2 * A) / step);
        for (let i = 0; i < n; i++) {
          if (r() < (s === 2 ? 0.24 : 0.12)) continue;
          const a = lerp(-A, A, (i + 0.5) / n) + (r() - 0.5) * 0.008, w = step * (0.66 + r() * 0.22), h = (s ? 4.5 : 3.8) + r() * (row > 1 ? 9 : 5), p = at(rad + (r() - 0.5) * 3, a, y);
          b.at(p, turnY(-a), () => house(b, r, w, h, Math.min(11, step * 0.75)));
        }
      });
      // Something tall on each shelf to know it by.
      const a = (r() - 0.5) * 0.6, p = at(lerp(r0, r1, 0.52), a, y);
      b.at(p, turnY(-a), () => {
        if ((k + s) % 3 === 0) {
          b.use(WALLS[3]);
          block(b, 0, 0, 0, 7, 25, 7);
          b.use(SKIN.oldGold).at([0, 25, 0], null, () => b.lathe([[0, 3], [4, 3.6], [6.4, 1.2], [9, 0.2]], 10));
          b.use(AMBER);
          pane(b, [0, 21, 3.55], [1.5, 0, 0], [0, 1.5, 0], [0, 0, 1]);
        } else if ((k + s) % 3 === 1) {
          b.use(SKIN.iron);
          for (const x of [-4, 4]) for (const z of [-4, 4]) block(b, x, 0, z, 0.8, 13, 0.8);
          b.use({ ...SKIN.oldGold, c: [0.34, 0.45, 0.4] }).at([0, 13, 0], null, () => b.lathe([[0, 6], [8, 6], [11, 1]], 12));
        } else {
          // An engine bell set up as an oven, with its own smoke-hole glow.
          b.use(SKIN.iron).lathe([[0, 6], [5, 4.6], [9, 2.4], [12, 2]], 14);
          b.use({ ...SKIN.ember, glow: 3 });
          pane(b, [0, 1.6, 5.6], [1.6, 0, 0], [0, 1.3, 0], [0, 0, 1]);
        }
      });
    });
    // The rim's anchor, where one of the six cables comes down.
    b.use(SKIN.iron).at([0, 43, -560], null, () => b.lathe([[0, 17], [9, 12], [22, 7], [26, 9], [29, 4]], 12));
    b.use(YELLOW).at([0, 43, -560], null, () => b.lathe([[22.5, 7.6], [24.5, 8.6]], 12, false, false));
  });
/** The catch basin in the middle: a bowl of dark water with lamps round its lip. */
export const basin = () =>
  build((b) => {
    b.use(tint(SKIN.darkStone, 0.7)).lathe([[-44, 30], [-40, 62], [-9, 69.5]].map(([y, r]) => [y, r] as [number, number]), 40, false, false);
    b.lathe([[-9, 69.6], [-40, 62.4], [-46, 30], [-47, 1]].map(([y, r]) => [y, r] as [number, number]), 40, false, false);
    b.use({ ...SKIN.water, c: [0.05, 0.16, 0.18] }).lathe([[-37, 64.5], [-36.95, 0.1]], 40, false, false);
    b.use(AMBER);
    for (let i = 0; i < 18; i++) { const a = (i / 18) * 6.283; b.ball([Math.sin(a) * 67.6, -10, -Math.cos(a) * 67.6], 0.55, 6); }
  });

// ——— the ships that carry it ———
/** Metres: half length, half width, and the well through the middle. */
const L = { l: 90, w: 27, wl: 46, ww: 12, h: 13 };
/** Where the vanes turn: [along z, side]. Bones 1-4 are the inner ones, 5-8 the outer. */
export const VANES: readonly [number, number, number][] = [[-14, -1, 1], [14, -1, 2], [-14, 1, 3], [14, 1, 4], [-36, -1, 5], [36, -1, 6], [-36, 1, 7], [36, 1, 8]];
export const LIFT = { pulley: [0, -9, 0] as V3, hinge: 3 };
/** A lift ship: a town's worth of hull with a hole through it. Bone 0 the hull, 1-8 the vanes, 9 the pulley. */
const liftHull = (split: boolean) =>
  build((b) => {
    const r = rand(split ? 71 : 70), H = tint(SKIN.hull, 0.92), D = SKIN.darkHull;
    const beam = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, s: Skin, inset = 3) => {
      const q = (y: number, i: number): V3[] => [[x0 + i, y, z0 + i], [x1 - i, y, z0 + i], [x1 - i, y, z1 - i], [x0 + i, y, z1 - i]];
      b.use(s, 0).loft([q(y0, inset), q(y0 + 4, 0), q(y1 - 3, 0), q(y1, inset * 0.7)], { flat: true });
    };
    for (const s of [-1, 1]) beam(s > 0 ? L.ww : -L.w, s > 0 ? L.w : -L.ww, -L.wl - 8, L.wl + 8, -L.h, L.h, H);
    beam(-L.w, L.w, L.wl, 74, -L.h, L.h + 2, H, 4);
    beam(-L.w + 2, L.w - 2, -74, -L.wl, -L.h, L.h, H, 4);
    // The bow narrows; the stern is square, and Seven's is in two.
    b.use(H, 0).loft([[[-23, -9, -72], [23, -9, -72], [23, 10, -72], [-23, 10, -72]], [[-9, -5, -92], [9, -5, -92], [9, 6, -92], [-9, 6, -92]]], { flat: true });
    if (split) for (const s of [-1, 1]) b.loft([[[s * 5, -9, 72], [s * 24, -9, 72], [s * 24, 11, 72], [s * 5, 11, 72]].map((p) => p as V3), [[s * 15, 2, 104], [s * 24, 2, 104], [s * 24, 13, 108], [s * 15, 13, 108]].map((p) => p as V3)], { flat: true });
    else b.loft([[[-24, -9, 72], [24, -9, 72], [24, 12, 72], [-24, 12, 72]], [[-18, 1, 92], [18, 1, 92], [18, 13, 95], [-18, 13, 95]]], { flat: true });
    // Decks on top, engines slung under the shoulders, a keel of pipes, the kitchens' long window rows.
    for (let i = 0; i < 26; i++) {
      const s = i % 2 ? 1 : -1, z = -66 + i * 5.2, w = 5 + r() * 7;
      b.use(i % 5 ? tint(H, 0.8 + r() * 0.3) : D, 0);
      block(b, s * (L.ww + 7 + r() * 3), L.h - 1, z, w, 3 + r() * 8, 4 + r() * 3);
    }
    for (const s of [-1, 1]) for (const z of [-58, -20, 20, 58]) {
      b.use(D, 0).at([s * 31, -4, z], turnX(Math.PI / 2), () => b.lathe([[-9, 3.6], [-6, 5.4], [5, 5.6], [9, 4.2]], 14));
      b.use({ ...SKIN.ember, glow: 5 }, 0).at([s * 31, -4, z + 9.1], turnX(Math.PI / 2), () => b.lathe([[0, 3.4], [0.1, 3.2]], 14));
      b.use(D, 0).box([s * 27.5, -4, z], 4, 2.4, 6, 0.4);
    }
    for (const s of [-1, 1]) {
      b.use(SKIN.iron, 0);
      for (const x of [15, 18.5, 22]) b.tube([[s * x, -L.h - 0.4, -60], [s * x, -L.h - 0.4, 60]], 0.7, 6);
      for (let z = -60; z <= 60; z += 3.4) {
        b.use(r() < 0.6 ? { ...AMBER, glow: 1.6 } : DARKWIN, 0);
        pane(b, [s * (L.w + 0.06), 2, z], [0, 0, -s * 1.1], [0, 0.8, 0], [s, 0, 0]);
        if (Math.abs(z) < 44 && r() < 0.8) pane(b, [s * (L.ww - 0.06), 1, z], [0, 0, s * 1.1], [0, 0.8, 0], [-s, 0, 0]);
      }
      // The well's two girders, worn pale by a century of cable.
      b.use(SKIN.steel, 0).box([s * (L.ww - 0.6), -7, 0], 1.2, 2.2, 90, 0.2).box([s * (L.ww - 0.6), 6, 0], 1, 1.6, 90, 0.2);
    }
    b.use(SKIN.iron, 0).box([0, -6.2, 0], 24, 1.6, 2.4, 0.2).box([0, -12.6, 0], 10, 0.8, 1.2, 0.1);
    b.use(YELLOW, 0).box([0, -L.h - 0.1, -52], 30, 0.2, 1.2, 0.05).box([0, -L.h - 0.1, 52], 30, 0.2, 1.2, 0.05);
    // Vanes: hung in the well from the girders. Shut they close it; open they stand on edge.
    for (const [z, s, bone] of VANES) {
      if (split && bone > 6) continue;
      b.use(bone > 4 ? tint(SKIN.oldGold, 0.9) : SKIN.oldGold, bone).box([-s * 5.4, 0, 0], 10.6, 0.5, bone > 4 ? 17 : 24, 0.12);
      b.use(SKIN.iron, bone);
      for (const q of [-7, 0, 7]) b.box([-s * 5.4, -0.4, q], 10.4, 0.4, 0.5, 0.05);
      void z;
    }
    // The pulley, the size of a house.
    b.use(SKIN.iron, 9).at([0, 0, 0], turnX(0), () => b.at([0, 0, 0], turnZ(Math.PI / 2), () => b.lathe([[-1.6, 5.6], [-1.2, 6.4], [-0.9, 5.2], [0.9, 5.2], [1.2, 6.4], [1.6, 5.6]], 26).lathe([[-1.7, 1.4], [1.7, 1.4]], 10)));
    b.use(YELLOW, 9);
    for (let i = 0; i < 6; i++) b.at([0, 0, 0], turnX((i / 6) * Math.PI * 2), () => b.box([1.5, 3.4, 0], 0.3, 3.6, 0.7, 0.06).box([-1.5, 3.4, 0], 0.3, 3.6, 0.7, 0.06));
  });
export const lift = () => liftHull(false);
export const seven = () => liftHull(true);
/** Three windows in a kitchen under the hull, lit until they aren't. */
export const kitchen = () =>
  build((b) => {
    b.use({ ...AMBER, glow: 3.2 });
    pane(b, [0, 0, 0], [1.9, 0, 0], [0, 0, 1.2], [0, -1, 0]);
    pane(b, [0, 0.02, 0], [-1.9, 0, 0], [0, 0, 1.2], [0, 1, 0]);
  });
/** One of Seven's outer vanes, by itself. */
export const loosevane = () =>
  build((b) => {
    b.use(tint(SKIN.oldGold, 0.8)).loft([[[-5, -0.25, -8.5], [5, -0.25, -8.5], [5, 0.25, -8.5], [-5, 0.25, -8.5]], [[-5.2, 0.6, 0], [4.8, -0.1, 0], [4.8, 0.4, 0], [-5.2, 1.1, 0]], [[-4, 0.2, 7], [5, -0.3, 8.5], [5, 0.2, 8.5], [-4, 0.7, 7]]], { flat: true });
    b.use(SKIN.iron);
    for (const q of [-6, 0, 5]) b.box([0, -0.5, q], 10, 0.5, 0.6, 0.06);
    b.use({ ...SKIN.ember, glow: 3 }).box([-4.9, 0.4, 3], 0.4, 0.3, 6, 0.05).box([3, 0.1, 8.3], 3, 0.25, 0.3, 0.05);
  });
/** The Pale Heron from outside: 38 m, a white stripe, radiator leaves folded back, one panel in the wrong white. */
export const heronship = () =>
  build((b) => {
    const sec = (z: number, w: number, h: number, dy = 0): V3[] => Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2; return [Math.cos(a) * w, 1.2 + dy + Math.sin(a) * h, z]; });
    b.use(PAINT).loft([sec(-14, 0.5, 0.5, -0.4), sec(-10, 1.7, 1.3, -0.2), sec(-4.4, 3.1, 1.9)], { caps: [true, false] });
    b.loft([sec(4.8, 3.2, 1.95), sec(13, 3.4, 2.1), sec(19, 2.5, 1.7), sec(24, 1.5, 1.2)], { caps: [false, true] });
    b.box([-2.86, 1.3, 0.2], 0.1, 2.6, 9.2, 0.04).box([0, 3, 0.2], 5.4, 0.2, 9.4, 0.06).box([0, -0.4, 0.2], 5.6, 0.3, 9.4, 0.08);
    b.use(WHITE).box([-2.93, 1.7, 0.2], 0.06, 0.34, 9.4, 0.01).loft([sec(4.7, 3.24, 0.18, 0.5), sec(13, 3.45, 0.2, 0.5), sec(19, 2.56, 0.18, 0.5)], { caps: false });
    b.use(PATCH).box([-2.95, 0.7, 2.4], 0.07, 1.1, 1.9, 0.02);
    b.use(SKIN.iron);
    for (const [y, z] of [[0.25, 1.6], [0.25, 3.2], [1.15, 1.6], [1.15, 3.2]] as const) b.box([-3, y, z], 0.05, 0.08, 0.08, 0.02);
    for (const s of [-1, 1]) {
      // Leaves that fold flat along the back when she is towing.
      for (let i = 0; i < 4; i++) b.use(i % 2 ? SKIN.hull : PAINT).loft([[[s * 2.6, 2.3 + i * 0.12, 6 + i * 2.4], [s * 2.6, 2.4 + i * 0.12, 6 + i * 2.4], [s * 2.6, 2.4 + i * 0.12, 9 + i * 2.4], [s * 2.6, 2.3 + i * 0.12, 9 + i * 2.4]], [[s * (8.4 - i), 3.4 + i * 0.3, 12 + i * 2.6], [s * (8.4 - i), 3.5 + i * 0.3, 12 + i * 2.6], [s * (8.4 - i), 3.5 + i * 0.3, 14 + i * 2.6], [s * (8.4 - i), 3.4 + i * 0.3, 14 + i * 2.6]]].map((q) => q as V3[]), { flat: true });
      b.use(SKIN.iron).at([s * 3.9, 0.5, 15], turnX(Math.PI / 2), () => b.lathe([[-5, 1], [3, 1.3], [5, 0.9]], 12));
      b.use({ ...SKIN.ember, glow: 6 }).at([s * 3.9, 0.5, 20.1], turnX(Math.PI / 2), () => b.lathe([[0, 0.8], [0.1, 0.7]], 12));
      b.use(SKIN.iron).tube([[s * 2, -0.4, -2], [s * 2.8, -2.2, -2.4]], 0.14, 6).tube([[s * 2, -0.4, 9], [s * 3, -2.2, 9.4]], 0.16, 6).box([s * 2.8, -2.25, -2.4], 0.9, 0.14, 1.3, 0.04).box([s * 3, -2.25, 9.4], 0.9, 0.14, 1.3, 0.04);
    }
  });
/** The place it is all going: a black wall and a pale shelf, with a cradle cut into it. */
export const plateau = () =>
  build((b) => {
    const r = rand(12), ring = (rad: number, y: number, rough: number): V3[] => Array.from({ length: 34 }, (_, i) => { const a = (i / 34) * Math.PI * 2, q = rad * (1 - rough / 2 + r() * rough); return [Math.cos(a) * q, y + (r() - 0.5) * rough * 60, Math.sin(a) * q * 0.8]; });
    b.use({ ...SKIN.bareRock, c: [0.5, 0.33, 0.21] }).loft([ring(3600, -520, 0.1), ring(3100, -300, 0.12), ring(2700, -120, 0.12), ring(2450, -20, 0.08), ring(2300, 0, 0.05)], { flat: true, caps: [false, true] });
    b.use({ ...SKIN.black, c: [0.09, 0.085, 0.09] }).loft([[[-900, 0, -300], [900, 0, -420], [900, 0, -700], [-900, 0, -640]], [[-840, 150, -330], [860, 190, -450], [820, 170, -640], [-800, 130, -600]]], { flat: true });
    b.use(tint(SKIN.sandstone, 0.8));
    for (let i = 0; i < 40; i++) { const a = r() * 6.283, q = 700 + r() * 1200; block(b, Math.cos(a) * q, -3, Math.sin(a) * q * 0.75, 20 + r() * 40, 6 + r() * 26, 20 + r() * 30); }
    b.use(SKIN.iron);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; block(b, Math.cos(a) * 620, -2, Math.sin(a) * 620, 14, 46, 14); }
    b.use(AMBER);
    for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.283; b.ball([Math.cos(a) * 640, 12, Math.sin(a) * 640], 4, 6); }
  });
/** A landing cradle going by: two arms and lights, the size of a street. */
export const cradle = () =>
  build((b) => {
    b.use(SKIN.iron);
    for (const s of [-1, 1]) block(b, s * 24, -30, 0, 7, 60, 10), b.box([s * 13, 28, 0], 24, 4, 7, 0.4);
    b.use(YELLOW);
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) b.box([s * 27.6, -20 + i * 10, 0], 0.4, 3, 10.2, 0.05);
    b.use({ ...AMBER, glow: 4 });
    for (const s of [-1, 1]) b.ball([s * 3, 27, 3.8], 0.9, 8);
  });
/** A terrace hung on its own two cables: what the warm lights in the cloud turn out to be. */
export const terrace = () =>
  build((b) => {
    b.use(SKIN.iron).box([0, 4.1, -1.6], 24, 0.5, 1.2, 0.08).box([0, -0.6, -1.6], 24, 0.5, 3.4, 0.08);
    for (const x of [-10.6, 10.6]) b.tube([[x, 4.2, -1.6], [x * 0.96, 46, -1.6]], 0.13, 6);
    b.use(OCHRE);
    for (const x of [-10.4, 10.4]) b.box([x, 1.6, -1.7], 1.8, 4.2, 3.8, 0.06);
    b.use(AMBER);
    for (const x of [-10.4, 10.4]) b.box([x, 1.7, 0.22], 0.8, 1.1, 0.04, 0.01);
    b.use(SKIN.crimson).drape([[-9.4, -0.4, 0.3], [-8, -0.4, 0.3], [-6.8, -0.4, 0.3]], [[-9.3, -2, 0.4], [-8, -2.3, 0.4], [-6.9, -2, 0.4]], 5, 0.7);
    b.use(SKIN.linen).drape([[6.4, -0.4, 0.3], [7.4, -0.4, 0.3], [8.6, -0.4, 0.3]], [[6.5, -1.7, 0.4], [7.4, -1.9, 0.4], [8.5, -1.6, 0.4]], 5, 0.8);
  });
/** One clay roof tile, and one bolt. */
export const rooftile = () => build((b) => void b.use(CLAY).loft([[[-0.12, 0, 0.17], [0, 0.05, 0.17], [0.12, 0, 0.17], [0.1, -0.02, 0.17], [0, 0.03, 0.17], [-0.1, -0.02, 0.17]], [[-0.1, 0, -0.17], [0, 0.045, -0.17], [0.1, 0, -0.17], [0.08, -0.02, -0.17], [0, 0.025, -0.17], [-0.08, -0.02, -0.17]]], { flat: true }));
export const bolt = () => build((b) => void b.use(SKIN.steel).at([0, 0.022, 0], turnX(Math.PI / 2), () => b.lathe([[-0.07, 0.014], [0.05, 0.014]], 8).lathe([[0.05, 0.026], [0.075, 0.026]], 6, true)));
/** A room behind a window, going by at arm's length: bone 0 only. `k` 0 a shop, 1 a workshop, 2 a classroom. */
export const cityroom = (k: number) =>
  build((b) => {
    b.use(WALLS[k]).box([0, -0.2, -1.6], 6, 0.3, 4, 0.05).box([0, 3.2, -1.6], 6.2, 0.3, 4.2, 0.05).box([-2.9, 1.5, -1.6], 0.3, 3.2, 4, 0.05).box([2.9, 1.5, -1.6], 0.3, 3.2, 4, 0.05).box([0, 1.5, -3.5], 6, 3.4, 0.3, 0.05);
    b.use(CLAY).box([0, 3.55, -1.4], 6.8, 0.3, 4.8, 0.06);
    b.use(SKIN.wood).box([-2.6, 1.5, 0.3], 0.5, 3, 0.2, 0.03).box([2.6, 1.5, 0.3], 0.5, 3, 0.2, 0.03).box([0, 0.25, 0.3], 5, 0.5, 0.2, 0.03);
    b.use({ ...AMBER, glow: 3 }).ball([0, 2.75, -1.6], 0.16, 8);
    if (k === 0) {
      b.use(SKIN.wood).box([0, 0.8, -2.9], 4.6, 0.1, 0.6, 0.02).box([0, 1.7, -3.2], 4.6, 0.08, 0.4, 0.02);
      for (let i = 0; i < 9; i++) b.use(i % 2 ? CLAY : SKIN.oldGold).at([-2 + i * 0.5, 0.85 + (i % 3 ? 0.9 : 0), -3], null, () => b.lathe([[0, 0.12], [0.2, 0.16], [0.34, 0.07]], 8));
    } else if (k === 1) {
      b.use(SKIN.iron).box([1.6, 0.9, -2.9], 1.8, 0.12, 0.8, 0.02).at([1.4, 1.3, -2.9], turnX(1), () => b.lathe([[-0.2, 0.34], [0.2, 0.34]], 12));
      b.use(SKIN.wrap).tube([[-2, 2.6, -3], [-1, 2.1, -3.1], [0, 2.6, -3]], 0.05, 6);
    } else {
      b.use(SKIN.charcoal).box([0, 1.9, -3.3], 3.4, 1.2, 0.06, 0.02);
      b.use(WHITE).box([-0.9, 2, -3.26], 0.9, 0.03, 0.01, 0.002).box([0.2, 1.8, -3.26], 0.03, 0.6, 0.01, 0.002).box([0.8, 2.1, -3.26], 0.5, 0.03, 0.01, 0.002, turnZ(0.6));
    }
  });

// ——— who is aboard, and who is on the pier ———
const CLOTH = (c: V3): Skin => ({ ...SKIN.umber, c });
/** Added to the people sunboundmesh.ts knows how to build. */
export const ORRIS_STYLES: Record<string, Style> = {
  eska: { plate: { ...SKIN.leather, c: [0.36, 0.3, 0.24] }, trim: SKIN.oldGold, under: SKIN.charcoal, cloth: CLOTH([0.22, 0.31, 0.35]), bulk: 0.95, helm: "none", coat: 0.3, cape: 0, shoulders: 0.55, weapon: "none" },
  tavi: { plate: { ...SKIN.leather, c: [0.46, 0.25, 0.1] }, trim: SKIN.iron, under: SKIN.linen, cloth: CLOTH([0.62, 0.32, 0.12]), bulk: 1.05, helm: "hat", coat: 0.42, cape: 0, shoulders: 0.75, weapon: "none" },
  maro: { plate: { ...SKIN.leather, c: [0.3, 0.24, 0.19] }, trim: SKIN.oldGold, under: SKIN.linen, cloth: CLOTH([0.34, 0.4, 0.3]), bulk: 0.9, helm: "none", coat: 0.34, cape: 0, shoulders: 0.2, weapon: "none" },
  assessor: { plate: SKIN.charcoal, trim: SKIN.oldGold, under: SKIN.linen, cloth: CLOTH([0.17, 0.17, 0.2]), bulk: 0.93, helm: "hat", coat: 0.92, cape: 0, shoulders: 0.25, weapon: "none" },
  teacher: { plate: SKIN.linen, trim: SKIN.leather, under: SKIN.linen, cloth: CLOTH([0.3, 0.38, 0.52]), bulk: 0.95, helm: "hood", coat: 0.88, cape: 0, shoulders: 0, weapon: "none" },
  medic: { plate: SKIN.linen, trim: { ...SKIN.sea, glow: 0 }, under: SKIN.linen, cloth: CLOTH([0.74, 0.76, 0.72]), bulk: 0.94, helm: "hood", coat: 0.7, cape: 0, shoulders: 0.1, weapon: "none" },
  dockhand: { plate: { ...SKIN.leather, c: [0.4, 0.23, 0.12] }, trim: SKIN.iron, under: SKIN.umber, cloth: CLOTH([0.45, 0.36, 0.24]), bulk: 1.05, helm: "none", coat: 0.3, cape: 0, shoulders: 0.4, weapon: "none" },
  inspector: { ...STYLES.infantry, cloth: SKIN.charcoal, plate: { ...SKIN.darkHull, c: [0.3, 0.3, 0.33] }, trim: SKIN.ivory },
};

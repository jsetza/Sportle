/**
 * SUNBOUND, Reenacted: the hundred ships as models, the inside of Seven, and what is thrown at
 * them on the way down. The front of a ship is toward -z and its origin is the ground between its
 * feet. Seven's cabin is built from the numbers people walk by (SEVEN and SEVEN_BOXES).
 *
 * Told apart by outline: transports are deep ferries on a split keel, interceptors two swept blades
 * about a pod, siege ships a cliff going down toward the stern with a keel hung under it, command
 * ships three steps and a tower that isn't in the middle, and the Heron is pale with a needle
 * behind. Whatever moves is a model of its own, made about its hinge (HINGE says where that is).
 */
import { clamp, lerp, type V3 } from "../shared/sunbound.ts";
import { DRUM, HINGE, LOCK } from "../shared/sunboundfleet.ts";
import { BENCH, SEVEN } from "../shared/sunboundshore.ts";
import { SKIN, build, rand, tint, turnX, turnY, turnZ, type Builder, type Skin } from "./sunboundmesh.ts";
import { AMBER, LINER, PATCH, RED, WHITE, YELLOW, pane } from "./sunboundorriskit.ts";
import { digit, heronflying, heronleaf, heronlegs } from "./sunboundorrismesh.ts";

/** The Free Companies paint nothing they don't have to: grey-green iron, worn bright where hands go. */
const IRON: Skin = { ...SKIN.hull, c: [0.3, 0.325, 0.32], metal: 0.45, rough: 0.55 },
  DEEP: Skin = { ...SKIN.darkHull, c: [0.15, 0.165, 0.17] },
  /** The Crown's ships and stones are pale. */
  CROWN: Skin = { ...SKIN.ivory, c: [0.8, 0.82, 0.81], rough: 0.4 },
  JET: Skin = { ...SKIN.ember, c: [1, 0.55, 0.22], glow: 7 },
  WHITEHOT: Skin = { ...SKIN.ember, c: [1, 0.86, 0.62], glow: 9 },
  GLASSY: Skin = { ...SKIN.glass, c: [0.07, 0.1, 0.12] };
const CERAMIC: Skin = { ...SKIN.ivory, c: [0.58, 0.57, 0.53], rough: 0.62 },
  COPPER: Skin = { ...SKIN.oldGold, c: [0.78, 0.36, 0.18], rough: 0.38 };
/** A ring across the hull: a flattened circle, `sq` between round (0) and square (1). */
const sec = (z: number, w: number, h: number, y: number, n = 14, sq = 0.45): V3[] =>
  Array.from({ length: n }, (_, i) => {
    const a = ((i + 0.5) / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = lerp(1, 1 / Math.max(Math.abs(c), Math.abs(s)), sq);
    return [c * w * k, y + s * h * k, z];
  });
/** A bell for an engine, its mouth toward +z. */
const bell = (b: Builder, at: V3, r: number, l: number, hot: Skin = JET) => {
  b.at(at, turnX(Math.PI / 2), () => {
    b.use(DEEP).lathe([[-l, r * 0.6], [-l * 0.5, r * 0.82], [0, r]], 14, false, false);
    b.use(hot).lathe([[-0.02 * l, r * 0.84], [0, r * 0.8]], 14);
  });
};
/** Split tails, a blunt head and four heavy legs: hull numbers 1 to 40. `own` leaves out what the cabin draws for itself. */
function transport(b: Builder, own: boolean) {
  const r = rand(7);
  b.use(IRON);
  // Her back and shoulders. The bay is five and a half metres across.
  if (own) {
    b.loft([sec(-13.4, 0.75, 0.5, 4.75, 14, 0.2), sec(-11, 1.9, 0.85, 4.95), sec(-8, 2.9, 0.75, 5.35)], { caps: [true, false] });
    b.loft([sec(-8, 2.9, 0.75, 5.35), sec(10.4, 3.1, 0.8, 5.35)], { caps: false });
    b.loft([sec(-8, 3.05, 1, 1.05), sec(10.4, 3.1, 1.05, 1.05)], { caps: true });
  } else b.loft([sec(-14.2, 0.7, 0.7, 2.7, 14, 0.15), sec(-12, 1.9, 1.7, 3), sec(-8, 3.05, 2.65, 3.4), sec(10.4, 3.15, 2.7, 3.4)], { caps: [true, false] });
  b.loft([sec(10.4, 3.15, 2.7, 3.4), sec(17, 3, 2.3, 3.7), sec(22, 2.1, 1.5, 4.1)], { caps: [own, true] });
  // Shoulders for the engines, and belts of heavier plate.
  for (const s of [-1, 1]) {
    b.use(DEEP).loft([sec(3, 0.5, 0.6, 0, 10), sec(7, 1.35, 1.25, 0, 10), sec(17, 1.45, 1.35, 0, 10), sec(20, 1.1, 1.1, 0, 10)].map((g) => g.map(([x, y, z]) => [x + s * 4.35, y + 3.6, z] as V3)), { caps: true });
    bell(b, [s * 4.35, 3.6, 21.4], 1.25, 2);
    b.use(tint(IRON, 1.25)).box([s * 3.75, 3.6, 12], 1.2, 1.5, 6, 0.2);
    // The tails: two long blades with sky between them.
    b.use(IRON).loft([[[s * 1.2, 4.7, 16], [s * 2.5, 4.5, 16], [s * 2.5, 4.1, 16], [s * 1.2, 4.2, 16]], [[s * 2.3, 6, 23], [s * 3.3, 5.8, 23], [s * 3.3, 5.6, 23], [s * 2.3, 5.75, 23]], [[s * 3.7, 7.6, 28], [s * 4.1, 7.5, 28], [s * 4.1, 7.42, 28], [s * 3.7, 7.5, 28]]], { flat: true });
    b.use(WHITE).box([s * 3.05, 5.93, 22.6], 0.6, 0.05, 1.6, 0);
    // Legs' hips: the legs themselves are `hullfeet`.
    b.use(DEEP).box([s * 3.3, 1.5, -8], 1.1, 1.5, 2.2, 0.2).box([s * 3.4, 1.5, 10.6], 1.1, 1.5, 2.4, 0.2);
    // A slit of light along the bay.
    if (!own) for (let z = -5; z < 9; z += 2.4) b.use({ ...AMBER, glow: 1.6 }).box([s * 3.12, 3.9, z], 0.08, 0.16, 1.4, 0);
    b.use(DEEP);
    for (let z = -6.5; z < 10; z += 3.3) b.box([s * 2.95, 5.4, z], 0.5, 0.75, 0.22, 0);
  }
  // A split keel: two deep runners with a trench of light between them.
  for (const s of [-1, 1]) {
    b.use(DEEP).loft([[-10.5, 1.5, 0.35], [-6, 0.45, 0.62], [9, 0.35, 0.66], [17, 1.3, 0.4]].map(([z, y, w]) => [[s * 1.55 - w, y, z], [s * 1.55 + w, y, z], [s * 1.55 + w * 0.8, 2.1, z], [s * 1.55 - w * 0.8, 2.1, z]] as V3[]), { flat: true, caps: true });
    // Thick cheeks, in two plates; the corner of the lower one is cut away for the gun beside it.
    // On Seven they stop short of the glass: nothing of her own stands in front of her gun.
    const cheek = (y0: number, y1: number, skin: Skin) => b.use(skin).loft((own ? [[-9.9, 2.75, 3.1], [-9, 2.9, 3.26], [-7.7, 3.05, 3.42]] : [[-13.1, 1.75, 2.15], [-11.2, 2.5, 3.0], [-7.7, 3.05, 3.42]]).map(([z, a, c]) => [[s * a, y0 + (z + 7.7) * -0.09, z], [s * c, y0 + 0.12 + (z + 7.7) * -0.09, z], [s * c, y1 + (z + 7.7) * 0.05, z], [s * a, y1 + 0.1 + (z + 7.7) * 0.05, z]] as V3[]), { flat: true, caps: true });
    cheek(1.15, 2.5, own && s > 0 ? { ...PATCH, rough: 0.7 } : CERAMIC);
    cheek(3.35, 4.75, CERAMIC);
    b.use(SKIN.iron);
    for (const [z, x] of own ? [[-9.3, 3.24], [-8.2, 3.4]] : [[-12.4, 2.42], [-10.4, 3.14], [-8.4, 3.4]]) for (const y of [1.6, 2.2, 3.75, 4.35]) b.box([s * x, y, z], 0.1, 0.13, 0.13, 0);
  }
  for (let z = -6; z < 9; z += 2.5) b.use({ ...AMBER, glow: 2.2 }).box([0, 1.02, z], 0.7, 0.05, 0.9, 0).use(DEEP).box([0, 0.98, z + 1.25], 2.2, 0.16, 0.2, 0);
  // Ribs over the back, dark, standing out against a white sky; and the eyes the straps hang from.
  b.use(DEEP);
  for (let z = -6.6; z < 11; z += 2.9) b.box([0, 6.12, z], 5, 0.3, 0.34, 0);
  for (const z of HINGE.straps) for (const s of [-1, 1]) b.use(YELLOW).box([s * HINGE.strap.x, HINGE.strap.y, z], 0.16, 0.12, 0.2, 0);
  b.use(tint(IRON, 0.75));
  for (let i = 0; i < 16; i++) b.box([(r() - 0.5) * 3.6, 6.15, lerp(-6, 15, r())], 0.4 + r() * 1.1, 0.16 + r() * 0.2, 0.5 + r() * 1.6, 0);
  b.use(SKIN.iron).tube([[0.9, 6.1, 4], [0.9, 7.7, 4.2]], 0.05, 5).tube([[-0.6, 6.1, 5], [-0.6, 7.2, 5.1]], 0.04, 5);
  if (!own) {
    // Glass on the nose, and the gun under it.
    b.use(GLASSY).box([0, 4.55, -10.6], 1.9, 0.5, 1.2, 0.18, turnX(0.42)).ball([0, 2.5, -13.4], [0.95, 0.85, 1.1], 10);
    b.use(SKIN.iron);
    for (const s of [-1, 1]) b.at([s * 0.95, 1.95, -13.6], turnX(Math.PI / 2), () => b.lathe([[-3, 0.07], [0.4, 0.13]], 6));
  }
}
/** Interceptors: a narrow pod with everything it needs behind the pilot. The blades are `icblade`. */
function interceptor(b: Builder) {
  b.use(IRON).loft([sec(-7.4, 0.12, 0.1, 1.7, 10), sec(-4.4, 0.5, 0.42, 1.75, 10), sec(-0.6, 0.86, 0.72, 1.85, 10), sec(3.4, 0.9, 0.7, 1.85, 10), sec(6.4, 0.6, 0.5, 1.85, 10)], { caps: true });
  b.use(GLASSY).ball([0, 2.3, -1.5], [0.46, 0.42, 1.5], 10);
  // A slit of hard light underneath, end to end.
  b.use({ ...WHITEHOT, glow: 6 }).box([0, 1.1, 0.2], 0.16, 0.06, 6.4, 0);
  b.use(DEEP).box([0, 1.18, 0.2], 0.5, 0.14, 6.8, 0);
  // Copper, out in the wind where it can do some good.
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) b.use(COPPER).box([s * 0.95, 2.05 + 0.06 * i, 2.5 + i * 0.52], 0.95 - i * 0.07, 0.5, 0.09, 0, turnZ(s * 0.5));
  for (const s of [-1, 1]) bell(b, [s * 0.4, 1.85, 7], 0.42, 0.9);
  b.use(IRON).loft([[[-0.05, 2.4, 3.6], [0.05, 2.4, 3.6], [0.05, 2.4, 5.6], [-0.05, 2.4, 5.6]], [[-0.03, 4.1, 6.2], [0.03, 4.1, 6.2], [0.03, 4.1, 7], [-0.03, 4.1, 7]]], { flat: true, caps: true });
}
/** One blade, about its root: long, thin, swept back and then forward again at the tip. */
export const icblade = (side: string) => build((b) => {
  const s = side === "l" ? -1 : 1, list: [number, number, number, number, number][] = [[0, -2.2, 3.2, 0.2, 0], [1.8, -0.9, 3.6, 0.17, 0.06], [4, 1.6, 4.9, 0.12, 0.18], [6, 3.4, 5.6, 0.07, 0.42], [7.4, 3.3, 4.4, 0.03, 0.8]];
  const ring = (x: number, z0: number, z1: number, h: number, y: number): V3[] => { const m = (z0 + z1) / 2; const o: V3[] = [[s * x, y, z0], [s * x, y + h, lerp(z0, m, 0.7)], [s * x, y + h * 0.8, m], [s * x, y, z1], [s * x, y - h * 0.6, m], [s * x, y - h * 0.7, lerp(z0, m, 0.7)]]; return s > 0 ? o.reverse() : o; };
  b.use(IRON).loft(list.map((q) => ring(...q)), { caps: true });
  // The leading edge is worn to bright metal.
  b.use(SKIN.steel).tube(list.map(([x, z, , , y]) => [s * x, y, z - 0.02] as V3), 0.05, 5);
  b.use(SKIN.iron).tube([[0, 0, -1.6], [0, 0, 2.4]], 0.17, 7);
});
/**
 * Siege ships: a hundred and fifty metres of cliff, highest at the front and stepping down to the
 * stern, with a keel as long as a street hung under it on struts. The galleries along both sides
 * are holes with shutters over them (`siegeshutter`), and lamps small enough to say how big it is.
 */
export function siege(b: Builder) {
  const { x: gx, y: gy } = HINGE.shutter;
  const ring = (z: number, w: number, top: number, bot: number, slope = 0.82): V3[] => [[-w, bot + 5, z], [-w * 0.72, bot, z], [w * 0.72, bot, z], [w, bot + 5, z], [w, lerp(bot, top, 0.55), z], [w * slope, top, z], [-w * slope, top, z], [-w, lerp(bot, top, 0.55), z]];
  // The face: a wall, leaning out over what is under it.
  b.use(DEEP).loft([ring(-76, 40, 45, 9), ring(-70, 46, 48, 4), ring(-50, 45, 47, 3)], { flat: true, caps: true });
  b.use(tint(IRON, 0.75)).loft([ring(-50, 42, 41, 4), ring(-18, 40, 38, 4)], { flat: true, caps: true });
  b.use(DEEP).loft([ring(-18, 38, 31, 5), ring(20, 35, 28, 6)], { flat: true, caps: true });
  b.use(tint(IRON, 0.75)).loft([ring(20, 31, 23, 7), ring(56, 26, 19, 9)], { flat: true, caps: true });
  b.use(DEEP).loft([ring(56, 22, 16, 10), ring(74, 14, 14, 11)], { flat: true, caps: true });
  // The gallery's shelf and its roof run the whole length, whatever the hull behind them does.
  for (const s of [-1, 1]) {
    b.use(tint(IRON, 0.95)).box([s * (gx - 2), gy - 4.4, 0], 6.5, 1, 116, 0.2).box([s * (gx - 2), gy + 1.2, 0], 6.5, 1.1, 116, 0.2);
    b.use(DEEP).box([s * (gx - 5.6), gy - 1.6, 0], 1.6, 5, 114, 0.1);
    for (const z of HINGE.shutters) b.use(DEEP).box([s * (gx - 0.4), gy - 1.6, z + 5.2], 1.6, 5, 0.9, 0.1);
  }
  // The keel, with sky over it.
  b.use(IRON).loft([[-58, 1.2, -13, -10], [-46, 4, -19, -8], [30, 3.6, -17, -7], [62, 0.8, -9, -6]].map(([z, w, lo, hi]) => [[-w * 0.4, lo, z], [w * 0.4, lo, z], [w, lerp(lo, hi, 0.6), z], [w * 0.7, hi, z], [-w * 0.7, hi, z], [-w, lerp(lo, hi, 0.6), z]] as V3[]), { flat: true, caps: true });
  b.use(DEEP);
  for (const z of [-44, -24, -4, 16, 36]) for (const s of [-1, 1]) b.tube([[s * 1.8, -8, z], [s * 9, 5.4, z + 3]], 0.9, 7);
  const r = rand(71);
  // Lamps no bigger than a window, in rows, as people live.
  for (let i = 0; i < 90; i++) { const s = r() < 0.5 ? -1 : 1, z = lerp(-68, 50, r()), w = z < -50 ? 45.6 : z < -18 ? 41 : z < 20 ? 36.6 : 28.6; b.use(r() < 0.8 ? { ...AMBER, glow: 2.6 } : { ...WHITE, glow: 2.2 }).box([s * w, 10 + Math.floor(r() * 4) * 1.6, z], 0.5, 0.34, 0.5, 0); }
  for (let i = 0; i < 26; i++) b.use({ ...AMBER, glow: 2.4 }).box([lerp(-36, 36, r()), 32 + Math.floor(r() * 5) * 2.1, -75.6 + 0.0], 0.55, 0.4, 0.5, 0);
  // Seams down the face, and what stands on the steps.
  b.use(tint(DEEP, 1.5));
  for (let i = -3; i <= 3; i++) b.box([i * 11.4, 27, -74.4], 0.9, 33, 1.4, 0.2);
  for (let i = 0; i < 30; i++) { const z = lerp(-44, 66, r()), top = z < -18 ? 38.5 : z < 20 ? 29.5 : z < 56 ? 21 : 14.6, w = z < -18 ? 28 : z < 20 ? 25 : z < 56 ? 19 : 9; b.box([(r() - 0.5) * 2 * w, top + 1, z], 2 + r() * 6, 1.6 + r() * 3.4, 3 + r() * 6, 0.35); }
  for (const x of [-9, -3, 3, 9]) bell(b, [x, 12.4, 77], 2.7, 5);
  // The brow the front cells sit under.
  b.use(tint(IRON, 1.1)).box([0, 15.4, -76], 62, 2.2, 5, 0.7).box([0, 8.6, -76], 58, 1.8, 4.4, 0.6);
}
/** One shutter: hangs from its top edge and swings out. And the light that is behind it. */
export const siegeshutter = () => build((b) => {
  b.use(tint(IRON, 1.15)).box([0, -2, 0], 0.7, 4.1, 9.2, 0.15).use(DEEP);
  for (const z of [-3, 0, 3]) b.box([0.4, -2, z], 0.3, 3.6, 0.5, 0);
  b.use(SKIN.iron).tube([[0, 0, -4.7], [0, 0, 4.7]], 0.36, 7);
});
export const siegelight = () => build((b) => b.use({ ...WHITEHOT, glow: 7 }).box([0, -2, 0], 0.3, 3.4, 8.4, 0));
/** Command ships: three slabs, each smaller than the one under it, and a bridge that stands over one side of them. */
function command(b: Builder) {
  const slab = (w: number, y0: number, y1: number, z0: number, z1: number, skin: Skin) => b.use(skin).loft([[z0, 0.35], [z0 + 9, 1], [z1 - 4, 1], [z1, 0.8]].map(([z, k]) => [[-w * k * 0.86, y0, z], [w * k * 0.86, y0, z], [w * k, y1 - 0.9, z], [w * k, y1, z], [-w * k, y1, z], [-w * k, y1 - 0.9, z]] as V3[]), { flat: true, caps: true });
  slab(13, 1.6, 6.4, -46, 38, IRON);
  slab(9.6, 6.4, 11.4, -35, 34, DEEP);
  slab(6.4, 11.4, 16.4, -25, 29, IRON);
  // The bridge: tall, narrow, and not in the middle of anything.
  const bx = 4.6;
  b.use(DEEP).loft([[16, 3, -4, 12], [26, 2.5, -1, 10.5], [37, 2.1, 1.4, 9.4]].map(([y, w, z0, z1]) => [[bx - w, y, z0], [bx + w, y, z0], [bx + w, y, z1], [bx - w, y, z1]] as V3[]).reverse(), { flat: true, caps: true });
  b.use(IRON).box([bx - 0.6, 39, 4.6], 8.6, 3.6, 9.4, 0.5);
  b.use({ ...AMBER, glow: 2.6 }).box([bx - 0.6, 39.5, -0.16], 7.4, 0.9, 0.1, 0);
  for (const s of [-1, 1]) b.box([bx - 0.6 + s * 4.32, 39.5, 4.4], 0.1, 0.9, 7, 0);
  b.use({ ...AMBER, glow: 2 });
  for (let i = 0; i < 12; i++) for (const s of [-1, 1]) b.box([s * 6.42, 14.4, -16 + i * 3.4], 0.1, 0.4, 1.2, 0), b.box([s * 9.62, 9.2, -24 + i * 4.4], 0.1, 0.34, 0.8, 0);
  for (let i = 0; i < 6; i++) b.box([bx - 2.2 + (i % 2) * 0.1, 20 + i * 2.6, 0.1 + i * 0.2], 0.5, 0.5, 0.14, 0);
  b.use({ ...WHITE, glow: 0.7 });
  for (const s of [-1, 1]) b.box([s * 13.02, 5.95, -4], 0.1, 0.5, 62, 0);
  // What balances it: a boom of dishes out over the other side.
  b.use(SKIN.iron).tube([[-4, 16.4, 14], [-9, 21, 16], [-15, 21.6, 17]], 0.36, 7);
  for (const s of [-1, 1]) bell(b, [s * 5.4, 4.4, 40.5], 2, 3), bell(b, [s * 2, 8.8, 36.5], 1.3, 2.4);
}
/** The Pale Heron as she flies: her legs and the two leaves that cover them are `heronlegs` and `heronleaf`. */
export const hull = (role: string) =>
  role === "courier" ? heronflying()
  : build((b) => (role === "transport" ? transport(b, false) : role === "interceptor" ? interceptor(b) : role === "siege" ? siege(b) : command(b)));
const vent: Skin = { ...COPPER, c: [0.4, 0.2, 0.13] };
/** A brake vane, about its front edge: laid along the hull until it is wanted. `side`: l or r. */
export const brakevane = (side: string) => build((b) => {
  const s = side === "l" ? -1 : 1;
  b.use(tint(IRON, 1.2)).loft([[[s * 0.02, -0.95, 0], [s * 0.16, -0.95, 0], [s * 0.16, 0.95, 0], [s * 0.02, 0.95, 0]], [[s * 0.02, -1.15, 2.4], [s * 0.1, -1.15, 2.4], [s * 0.1, 1.15, 2.4], [s * 0.02, 1.15, 2.4]]].map((g) => (s > 0 ? g : [...g].reverse()) as V3[]), { flat: true, caps: true });
  b.use(vent);
  for (let i = 0; i < 4; i++) b.box([s * 0.15, -0.6 + i * 0.4, 1.3], 0.06, 0.14, 1.7, 0);
  b.use(SKIN.iron).tube([[0, -1, 0], [0, 1, 0]], 0.1, 6);
});
/** A strap from the roof, hanging by one end, with its hook. */
export const roofstrap = () => build((b) => { b.use(SKIN.leather).box([0, -0.7, 0], 0.03, 1.4, 0.13, 0).box([0, -1.66, 0.04], 0.03, 0.55, 0.13, 0, turnX(0.15)); b.use(SKIN.iron).tube([[0, -1.9, 0.07], [0, -2.04, 0.12], [0, -2.06, 0], [0, -1.98, -0.05]], 0.026, 5); });
/** One leg on the side of +x, about where it leaves the hull. */
export const hullfoot = () => build((b) => {
  b.use(SKIN.steel).tube([[4, 1.9, 0], [5.6, 0.5, 0]], 0.24, 7).tube([[4, 1.9, 0.9], [5.9, 0.4, 0.6]], 0.13, 6);
  b.use(DEEP).box([6.4, 0.05, 0], 1.9, 0.5, 2.7, 0.14).box([6.4, 0.42, 0], 1, 0.4, 1.5, 0.1);
});
/** Rain off the edge of a slab: threads, a metre wide and a metre high, stretched to fit. */
export const lipsheet = () => build((b) => { const r = rand(5); b.use({ ...WHITE, c: [0.5, 0.58, 0.64], glow: 0.35 }); for (let i = 0; i < 70; i++) { const z = (i + r()) / 70 - 0.5, h = 0.35 + 0.65 * r(), w = 0.0012 + r() * 0.0022; pane(b, [0.02 * r(), -h / 2, z], [0, 0, w], [0, h / 2, 0], [1, 0, 0]); pane(b, [0.02 * r(), -h / 2, z], [0, 0, -w], [0, h / 2, 0], [-1, 0, 0]); } });
/** Feet come down on their own: heavy, wide and always sinking further than Maro thinks. Lowered by its height. */
export const hullfeet = () => build((b) => {
  for (const s of [-1, 1]) for (const z of [-8, 10.6]) {
    b.use(SKIN.steel).tube([[s * 4, 1.9, z], [s * 5.6, 0.5, z]], 0.24, 7).tube([[s * 4, 1.9, z + 0.9], [s * 5.9, 0.4, z + 0.6]], 0.13, 6);
    b.use(DEEP).box([s * 6.4, 0.05, z], 1.9, 0.5, 2.7, 0.14).box([s * 6.4, 0.42, z], 1, 0.4, 1.5, 0.1);
  }
});
/** The cells along a siege ship's leading edge: shut until it fires, then a line of light. */
export const siegecells = () => build((b) => { for (let i = 0; i < 17; i++) b.use(WHITEHOT).box([(i - 8) * 3.3, 12, -76], 2.5, 3.6, 1.2, 0.3); });
/** What turns on top of the bridge. */
export const commandvanes = () => build((b) => {
  b.use(SKIN.iron).tube([[0, 0, 0], [0, 5.2, 0]], 0.3, 7);
  b.use(IRON).box([0, 3.6, 0], 7.6, 1.3, 0.3, 0.08).use({ ...WHITE, glow: 3 }).ball([0, 5.5, 0], 0.4, 8);
});
/** What an engine leaves behind it, seen from far away: a long thin light, one unit wide and one long. */
export const streak = () => build((b) => { b.use({ ...JET, glow: 4 }); for (const a of [0, Math.PI / 2]) b.at([0, 0, 0], turnZ(a), () => { pane(b, [0, 0, 0.5], [0.5, 0, 0], [0, 0, 0.5], [0, 1, 0]); }); });
/** One light on the plate by Ren's knee, for one ship. */
export const pip = () => build((b) => b.use({ ...AMBER, glow: 3 }).box([0, 0, 0], 1, 0.3, 1, 0.1));

// ——— Seven from inside ———
const L = (z: number) => z - SEVEN.z, D = SEVEN.deck;
/**
 * The bay, the pilot's shelf over the way through, and the glass bubble under her nose. The
 * windows are holes with a frame: what is outside them is really there. Origin as every ship.
 */
export const sevenin = () => build((b) => {
  const r = rand(77), z0 = L(137.4), z1 = L(155), W = 2.7, top = D + 2.75;
  // Deck plates and the grating down the middle.
  b.use(LINER);
  for (let z = z0; z < z1 - 0.2; z += 1.1) for (const s of [-1, 1]) b.box([s * 1.7, D - 0.05, z + 0.55], 1.9, 0.1, 1.06, 0.015);
  b.use(SKIN.iron).box([0, D - 0.08, (z0 + z1) / 2], 1.5, 0.05, z1 - z0, 0.01);
  for (let z = z0; z < z1; z += 0.26) b.use(SKIN.steel).box([0, D - 0.02, z], 1.46, 0.05, 0.05, 0.008);
  // Walls in panels between ribs, each side with a slit at eye height; the hatch is on starboard.
  const hz = L(SEVEN.hatch.z), hw = SEVEN.hatch.w / 2;
  const wall = (s: number, a: number, c: number) => {
    if (c - a < 0.05) return;
    b.use(LINER).box([s * (W + 0.05), D + 0.55, (a + c) / 2], 0.12, 1.24, c - a, 0.02).box([s * (W + 0.05), D + 2.2, (a + c) / 2], 0.12, 1.2, c - a, 0.02);
    b.use(DEEP).box([s * (W + 0.02), D + 1.18, (a + c) / 2], 0.2, 0.07, c - a, 0.02).box([s * (W + 0.02), D + 1.62, (a + c) / 2], 0.2, 0.07, c - a, 0.02);
  };
  wall(-1, z0, z1);
  wall(1, z0, hz - hw);
  wall(1, hz + hw, z1);
  b.use(LINER).box([W + 0.05, D + 2.62, hz], 0.12, 0.36, hw * 2, 0.02);
  b.use(YELLOW);
  for (const k of [-1, 1]) b.box([W - 0.03, D + 1.25, hz + k * (hw + 0.07)], 0.14, 2.5, 0.12, 0.03);
  b.use(DEEP);
  for (let z = z0; z <= z1 + 0.01; z += 2.2) for (const s of [-1, 1]) {
    if (s > 0 && Math.abs(z - hz) < hw) continue;
    b.tube([[s * (W - 0.02), D, z], [s * (W - 0.02), D + 2.05, z], [s * (W - 0.65), top - 0.1, z], [0, top, z]], 0.085, 6);
  }
  // Overhead: pipes, straps' rail, two rows of cabin lights (red ones are `cabinred`).
  b.use(LINER).box([0, top + 0.08, (z0 + z1) / 2], 4.4, 0.1, z1 - z0, 0.02);
  for (const s of [-1, 1]) b.box([s * 2.45, top - 0.28, (z0 + z1) / 2], 0.1, 0.75, z1 - z0, 0.02, turnZ(s * 0.72));
  b.use(SKIN.oldGold).tube([[-1.5, top - 0.12, z0], [-1.5, top - 0.12, z1]], 0.05, 7).tube([[-1.3, top - 0.1, z0], [-1.3, top - 0.1, z1]], 0.03, 6);
  b.use(SKIN.steel).tube([[0.7, top - 0.32, z0], [0.7, top - 0.32, z1]], 0.022, 6).tube([[-0.7, top - 0.32, z0], [-0.7, top - 0.32, z1]], 0.022, 6);
  // Benches with a net behind them, and what people have pushed under.
  for (const s of [-1, 1]) {
    const own = BENCH.filter((q) => q.side === s), a = L(own[0].z) - 0.5, c = L(own[own.length - 1].z) + 0.5;
    for (const [u, w] of s > 0 ? [[a, hz - hw - 0.1], [hz + hw + 0.1, c]] : [[a, c]]) {
      if (w - u < 0.3) continue;
      b.use(SKIN.leather).box([s * 2.2, D + 0.45, (u + w) / 2], 0.62, 0.09, w - u, 0.03);
      b.use(SKIN.iron).box([s * 2.2, D + 0.38, (u + w) / 2], 0.56, 0.05, w - u, 0.01);
      for (let z = u + 0.2; z < w; z += 1.02) b.box([s * 2, D + 0.18, z], 0.05, 0.36, 0.05, 0.01);
      b.use(SKIN.umber);
      for (let z = u + 0.1; z < w; z += 0.34) b.box([s * (W - 0.07), D + 0.85, z], 0.014, 0.66, 0.03, 0.004);
      for (let i = 0; i < (w - u) * 0.9; i++) b.use([SKIN.umber, SKIN.leather, SKIN.linen][Math.floor(r() * 3)]).ball([s * (2.2 + r() * 0.2), D + 0.16, lerp(u, w, r())], [0.2, 0.15, 0.24], 8);
    }
  }
  // The main ramp behind, which will not open.
  b.use(LINER).box([0, D + 1.35, z1 + 0.1], 5.3, 2.8, 0.18, 0.03);
  b.use(YELLOW).box([0, D + 0.2, z1 - 0.02], 4.4, 0.1, 0.06, 0.01).box([0, D + 2.35, z1 - 0.02], 4.4, 0.1, 0.06, 0.01);
  b.use(DEEP);
  for (const x of [-1.6, 0, 1.6]) b.box([x, D + 1.3, z1 - 0.02], 0.24, 2.4, 0.1, 0.03);
  // Maro's shelf: two rails and a step, so people can duck through underneath.
  const m = L(SEVEN.maro.z), my = SEVEN.maro.y;
  b.use(DEEP).box([0, my - 0.06, m + 0.1], 1.5, 0.1, 1.6, 0.03);
  b.use(SKIN.iron);
  for (const s of [-1, 1]) b.tube([[s * 0.78, D, m + 0.85], [s * 0.78, my, m + 0.85], [s * 0.78, my, m - 0.7], [s * 1.3, my + 0.1, m - 0.9]], 0.045, 7).tube([[s * 0.72, my, m + 0.8], [s * 0.72, my + 0.55, m + 0.75], [s * 0.72, my + 0.55, m - 0.3]], 0.03, 6);
  b.use(SKIN.leather).box([0, my + 0.36, m + 0.3], 0.56, 0.1, 0.56, 0.03).box([0, my + 0.8, m + 0.62], 0.54, 0.8, 0.1, 0.04, turnX(0.12));
  b.use(DEEP).box([0, my + 0.55, m - 0.75], 1.9, 0.34, 0.36, 0.05, turnX(-0.35));
  b.use({ ...AMBER, glow: 1.7 });
  for (let i = 0; i < 9; i++) b.box([(i - 4) * 0.19, my + 0.66, m - 0.6], 0.11, 0.02, 0.06, 0.004);
  // Her forward windows: three panes over the player's head.
  b.use(DEEP);
  for (const x of [-1.25, -0.42, 0.42, 1.25]) b.tube([[x, my + 0.62, m - 1.05], [x * 0.9, top + 0.02, m - 0.35]], 0.045, 6);
  b.tube([[-1.6, my + 0.6, m - 1.05], [1.6, my + 0.6, m - 1.05]], 0.06, 6).tube([[-1.5, top + 0.02, m - 0.35], [1.5, top + 0.02, m - 0.35]], 0.06, 6);
  b.use(IRON);
  for (const s of [-1, 1]) b.loft([[[s * 1.6, my + 0.6, m - 1.05], [s * 2.7, D + 1.6, z0], [s * 2.7, top, z0]], [[s * 1.5, top + 0.02, m - 0.35], [s * 2.2, top, z0], [s * 2.1, top + 0.05, z0]]], { open: true }), b.quad([s * 1.6, my + 0.6, m - 1.05], [s * 2.7, D + 1.62, z0], [s * 2.7, D - 0.2, z0], [s * 1.42, D - 0.2, m - 1.15]);
  // ——— the gun's cradle ———
  const gz = L(SEVEN.gun.z), gy = SEVEN.gun.y, back = L(136.1);
  b.use(DEEP).box([0, gy - 0.05, gz + 0.55], 1.9, 0.1, 2.2, 0.03);
  b.use(LINER);
  for (const s of [-1, 1]) b.box([s * 1.3, gy + 0.34, gz + 1.2], 0.14, 0.9, 1.9, 0.05);
  b.use(DEEP).box([-1.02, (gy + D) / 2, back + 0.1], 0.72, D - gy + 0.1, 0.16, 0.03).box([1.02, (gy + D) / 2, back + 0.1], 0.72, D - gy + 0.1, 0.16, 0.03).box([0, (gy + D) / 2 - 0.1, back + 0.2], 1.4, 0.3, 0.3, 0.04);
  // The rails the seat runs back on, and the tray for the hot cases.
  b.use(SKIN.steel);
  for (const s of [-1, 1]) b.tube([[s * 0.34, gy + 0.05, gz - 0.3], [s * 0.34, gy + 0.05, back - 0.1], [s * 0.34, D + 0.02, back + 0.9]], 0.026, 6);
  b.use(SKIN.iron).box([0.52, gy + 0.03, gz - 0.35], 0.42, 0.03, 0.5, 0.01).box([0.52, gy + 0.08, gz - 0.6], 0.42, 0.12, 0.02, 0.005).box([0.72, gy + 0.08, gz - 0.35], 0.02, 0.12, 0.5, 0.005);
  // The bubble: hoops and three long bars. Thin, and never across the middle of the view.
  b.use(SKIN.iron);
  const cy = gy + 1.05, hoop = (z: number, rad: number, w: number) => b.tube(Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return [Math.cos(a) * rad, cy + Math.sin(a) * rad * 0.94, z] as V3; }), w, 6, false);
  hoop(gz + 0.35, 1.42, 0.06);
  hoop(gz - 1, 1.2, 0.028);
  for (const a of [-0.32, Math.PI + 0.32, -Math.PI / 2]) b.tube(Array.from({ length: 8 }, (_, i) => { const k = i / 7, q = Math.cos(k * 1.35); return [Math.cos(a) * 1.42 * q, cy + Math.sin(a) * 1.42 * 0.94 * q, gz + 0.35 - Math.sin(k * 1.35) * 1.9] as V3; }), 0.026, 6);
  // The plate by the knee: ten rows of ten (`pip`), in a frame. Straps nobody had time to tidy.
  b.use(DEEP).box([-0.62, gy + 0.5, gz - 0.42], 0.4, 0.03, 0.3, 0.012, turnX(0.62)).tube([[-0.62, gy, gz - 0.2], [-0.62, gy + 0.48, gz - 0.4]], 0.02, 5);
  b.use(SKIN.leather).box([0, gy + 0.42, gz + 0.28], 0.5, 0.09, 0.5, 0.03).box([0, gy + 0.86, gz + 0.58], 0.48, 0.8, 0.09, 0.04, turnX(0.14));
});
/** Seven from outside, drawn together with her inside. */
export const sevenout = () => build((b) => {
  transport(b, true);
  // Skin over the cabin walls, with the slits left open, and the hatchway.
  const D2 = SEVEN.deck, hz = L(SEVEN.hatch.z), hw = SEVEN.hatch.w / 2;
  b.use(IRON);
  const side = (s: number, a: number, c: number) => b.box([s * 2.95, D2 + 0.4, (a + c) / 2], 0.24, 1.4, c - a, 0.05).box([s * 2.95, D2 + 2.35, (a + c) / 2], 0.24, 1.35, c - a, 0.05);
  side(-1, -7.8, 10.2);
  side(1, -7.8, hz - hw - 0.1);
  side(1, hz + hw + 0.1, 10.2);
  b.box([2.95, D2 + 2.75, hz], 0.24, 0.55, hw * 2 + 0.2, 0.05);
  // A painted seven, by hand, a little crooked.
  b.use(WHITE);
  for (const s of [-1, 1]) b.at([s * 3.1, D2 + 2.35, -4.6], turnY((s * Math.PI) / 2), () => b.at([0, 0, 0], turnZ(-0.06), () => { b.box([0, 0.36, 0], 0.62, 0.12, 0.02, 0.004); b.box([0.12, -0.1, 0], 0.12, 0.95, 0.02, 0.004, turnZ(-0.3)); }));
  // Seen from outside, the bubble has glass in it.
  b.use(SKIN.iron).box([0, 1.1, L(134.6)], 2.7, 0.3, 3, 0.1);
});
/** A friend's bubble outside the hull: the nose's frame again, a seat and somewhere for the feet. Origin under the seat. */
export const turret = () => build((b) => {
  b.use(SKIN.iron);
  const cy = 1.05, hoop = (z: number, rad: number, w: number) => b.tube(Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return [Math.cos(a) * rad, cy + Math.sin(a) * rad * 0.94, z] as V3; }), w, 6, false);
  hoop(0.35, 1.42, 0.06);
  hoop(-1, 1.2, 0.028);
  for (const a of [-0.32, Math.PI + 0.32, -Math.PI / 2]) b.tube(Array.from({ length: 8 }, (_, i) => { const k = i / 7, q = Math.cos(k * 1.35); return [Math.cos(a) * 1.42 * q, cy + Math.sin(a) * 1.42 * 0.94 * q, 0.35 - Math.sin(k * 1.35) * 1.9] as V3; }), 0.024, 5);
  b.use(DEEP).box([0, -0.05, 0.4], 1.7, 0.1, 1.7, 0.03).box([0, -0.5, 0.7], 0.9, 0.9, 1.1, 0.12);
  b.use(SKIN.leather).box([0, 0.42, 0.28], 0.5, 0.09, 0.5, 0.03).box([0, 0.86, 0.58], 0.48, 0.8, 0.09, 0.04, turnX(0.14));
});
/** The bubble's glass, for whoever stands outside it. */
export const blister = () => build((b) => b.use({ ...GLASSY, c: [0.16, 0.2, 0.22] }).ball([0, SEVEN.gun.y + 1.05, L(SEVEN.gun.z)], [1.36, 1.28, 1.5], 14));
/** The twin gun. Bones: 0 its cradle, 1 the left barrel, 2 the right one, 3 the grips. Its middle is between the barrels, over the eye's own line. */
export const helionmount = () => build((b) => {
  b.use(SKIN.iron, 0).tube([[-0.86, 0, 0], [-0.5, -0.12, 0.34], [0.5, -0.12, 0.34], [0.86, 0, 0]], 0.06, 7).box([0, -0.14, 0.36], 0.5, 0.16, 0.2, 0.04);
  for (const [bone, s] of [[1, -1], [2, 1]] as const) b.at([s * 0.92, 0, 0], turnX(-Math.PI / 2), () => {
    b.use(DEEP, bone).lathe([[-0.7, 0.13], [-0.62, 0.17], [0.3, 0.17], [0.42, 0.12]], 12);
    b.use(SKIN.steel, bone).lathe([[0.4, 0.062], [2.9, 0.05]], 10).lathe([[2.66, 0.085], [2.7, 0.1], [2.98, 0.095], [3, 0.06]], 10);
    // The sleeve that snaps forward again, and four fins that glow when they have had enough.
    b.use(SKIN.oldGold, bone).lathe([[0.5, 0.098], [0.56, 0.11], [1.36, 0.11], [1.42, 0.09]], 10);
    for (let i = 0; i < 5; i++) b.use(SKIN.iron, bone).lathe([[1.6 + i * 0.16, 0.1], [1.64 + i * 0.16, 0.1]], 10, true);
    b.use({ ...SKIN.iron, c: [0.12, 0.05, 0.018], glow: 14 }, bone).lathe([[1.5, 0.068], [2.4, 0.066]], 10, false, false);
  });
  b.use(SKIN.iron, 3).tube([[-0.24, 0, 0], [0.24, 0, 0]], 0.026, 7);
  for (const s of [-1, 1]) b.use(SKIN.leather, 3).tube([[s * 0.22, 0.02, 0], [s * 0.25, 0.16, 0.05]], 0.032, 8).use({ ...RED, glow: 0.5 }, 3).box([s * 0.235, 0.18, 0.03], 0.03, 0.02, 0.04, 0.006);
});
/** A spent case. */
export const casing = () => build((b) => b.use(SKIN.gold).lathe([[-0.09, 0.03], [0.05, 0.03], [0.09, 0.022]], 8).use({ ...SKIN.ember, glow: 2 }).lathe([[0.085, 0.018], [0.092, 0.016]], 8));
/** Lights of the cabin, as pictures of themselves: the lamps that throw light are kept by the view. */
export const cabinlight = (c: string) => build((b) => { b.use(c === "red" ? { ...RED, c: [1, 0.1, 0.05], glow: 4 } : c === "green" ? { ...SKIN.sea, c: [0.2, 1, 0.45], glow: 4 } : { ...WHITE, glow: 3 }); for (let i = 0; i < 4; i++) for (const s of [-1, 1]) b.box([s * 1.05, D + 2.68, L(140.5) + i * 4], 0.22, 0.05, 0.5, 0.02); });
/** The hatch: hinged along its lower edge, so it drops outward and is a bridge. Local: its hinge at the origin, standing up. Its catches are cut away first. */
export const sevenhatch = () => build((b) => {
  const w = SEVEN.hatch.w - 0.1, h = 2.5;
  b.use(IRON).box([0.08, h / 2, 0], 0.14, h, w, 0.04);
  b.use(LINER).box([-0.01, h / 2, 0], 0.08, h - 0.1, w - 0.1, 0.03);
  b.use(DEEP);
  for (const z of [-1, 0, 1]) b.box([-0.07, h / 2, z * w * 0.33], 0.07, h - 0.3, 0.12, 0.02);
  b.use(YELLOW).box([-0.09, h - 0.16, 0], 0.04, 0.1, w - 0.3, 0.01);
  // The slope folds out of it, plank after plank.
  b.use(SKIN.iron);
  for (let i = 0; i < 9; i++) b.box([-0.1, 0.3 + i * 0.26, 0], 0.04, 0.05, w - 0.5, 0.008);
});
/** A catch on the hatch, with a groove across it that says which way to cut. Bone 1 is the half that falls. */
export const hatchcatch = (line: string) => build((b) => {
  const q = line === "1" ? turnX(Math.PI / 2) : null;
  b.at([0, 0, 0], q, () => {
    for (const [bone, s] of [[0, -1], [1, 1]] as const) {
      b.use(YELLOW, bone).box([0, s * 0.13, 0], 0.13, 0.22, 0.34, 0.03);
      b.use(SKIN.steel, bone).box([-0.075, s * 0.12, 0], 0.03, 0.12, 0.22, 0.01);
    }
    b.use({ ...AMBER, glow: 2.4 }, 0).box([-0.05, 0, 0], 0.05, 0.02, 0.36, 0.004);
  });
});
/** The bar across the chest, from the seat's own shoulder. */
export const chestbar = () => build((b) => { b.use(YELLOW).tube([[-0.34, 0.12, 0.2], [-0.32, 0.1, -0.12], [0.32, 0.1, -0.12], [0.34, 0.12, 0.2]], 0.035, 8); b.use(SKIN.leather).box([0, 0.02, -0.12], 0.34, 0.2, 0.07, 0.03); b.use(SKIN.steel).box([0, 0.02, -0.17], 0.08, 0.06, 0.03, 0.01); });

// ——— what is thrown at them ———
/** White armour, broken: a long triangle with its own fire along the break. Bone 1 is the half that comes away. */
export const shard = () => build((b) => {
  const r = rand(3), jag = (k: number): V3[] => Array.from({ length: 7 }, (_, i) => [lerp(-1.5, 1.7, i / 6) + (r() - 0.5) * 0.35, (r() - 0.5) * 0.5 + k * 0.1, 0.2] as V3);
  const half = (bone: number, s: number, tip: V3, mid: V3[]) => {
    const up = mid.map(([x, y, z]) => [x, y + 0.02 * s, z + 0.34] as V3), dn = mid.map(([x, y, z]) => [x, y + 0.02 * s, z - 0.34] as V3);
    b.use({ ...CROWN, rough: 0.5 }, bone);
    for (let i = 0; i + 1 < mid.length; i++) b.tri(up[i], up[i + 1], [tip[0], tip[1], tip[2] + 0.12]), b.tri(dn[i], dn[i + 1], [tip[0], tip[1], tip[2] - 0.12]);
    b.use(DEEP, bone).tri(up[0], dn[0], tip);
    b.tri(up[mid.length - 1], dn[mid.length - 1], tip);
    // Still molten where it was torn.
    b.use({ ...SKIN.ember, glow: 5 }, bone);
    for (let i = 0; i + 1 < mid.length; i++) b.quad(up[i], up[i + 1], dn[i + 1], dn[i]);
    b.use(SKIN.iron, bone);
    for (let i = 1; i < 4; i++) b.tube([mid[i], [lerp(mid[i][0], tip[0], 0.6), lerp(mid[i][1], tip[1], 0.6), mid[i][2] + 0.4]], 0.05, 5);
  };
  const m = jag(0);
  half(0, 1, [0.3, 3.4, 0.1], m);
  half(1, -1, [-0.5, -2.9, 0.3], m);
});
/** A defender's fighter: pale, blunt and quick, blue at the back. */
export const raider = () => build((b) => {
  b.use(CROWN).loft([sec(-5.5, 0.25, 0.2, 0, 10), sec(-2, 1, 0.75, 0, 10), sec(3, 1.25, 0.95, 0, 10), sec(5, 0.8, 0.6, 0, 10)], { caps: true });
  b.use(GLASSY).ball([0, 0.65, -1.4], [0.5, 0.35, 1], 9);
  for (const s of [-1, 1]) {
    b.use(CROWN).loft([[[s * 0.9, 0.1, -1.6], [s * 0.9, 0.3, 1], [s * 0.9, 0.1, 3.4]], [[s * 5.6, -0.9, 1.4], [s * 5.6, -0.8, 2.4], [s * 5.6, -0.9, 3.6]], [[s * 6.2, 1.2, 2.2], [s * 6.2, 1.2, 3], [s * 6.2, 1.1, 3.9]]].map((g) => [...g, ...g.map(([x, y, z]) => [x, y - 0.16, z] as V3).reverse()] as V3[]), { flat: true });
    b.use(SKIN.steel).at([s * 3.2, -0.6, 0], turnX(Math.PI / 2), () => b.lathe([[-2.4, 0.08], [1.8, 0.16]], 7));
    bell(b, [s * 0.65, 0, 5.4], 0.5, 0.9, { ...JET, c: [0.5, 0.82, 1] });
  }
});
/** One plate of the orbital lock: a third of a wheel sixty metres across, pale outside and dark within. Its joint's end is at the origin. */
export const lockplate = () => build((b) => {
  const arc = 1.9, n = 16, ring = (rad: number, z: number): V3[] => Array.from({ length: n + 1 }, (_, i) => { const a = -(i / n) * arc; return [Math.cos(a) * rad - LOCK.r, Math.sin(a) * rad, z]; });
  const a = ring(LOCK.r + 13, 0), c = ring(LOCK.r + 7, 5), d = ring(8, 3.4), e = ring(8, -3.4), f = ring(LOCK.r + 7, -5);
  b.use(CROWN).loft([a, c, d], { open: true });
  b.loft([d, e], { open: true });
  b.loft([e, f, a], { open: true });
  b.use(tint(CROWN, 0.55));
  for (const i of [0, n]) b.quad(a[i], c[i], f[i], a[i]), b.quad(c[i], d[i], e[i], f[i]);
  b.use(DEEP);
  for (let i = 1; i < n; i += 2) b.tube([[c[i][0], c[i][1], 5.2], [d[i][0], d[i][1], 3.8]], 0.8, 5);
  b.use({ ...AMBER, c: [0.6, 0.85, 1], glow: 2 });
  for (let i = 1; i < n; i += 3) b.box([a[i][0], a[i][1], 1], 1.4, 1.4, 1.4, 0.2);
});
/** The joint itself: white, and lit from inside while it can be hurt. */
export const lockjoint = () => build((b) => {
  b.use({ ...WHITE, glow: 1.5 }).ball([0, 0, 3], [4.4, 4.4, 3.4], 14);
  b.use(DEEP).at([0, 0, 3], turnX(Math.PI / 2), () => b.lathe([[-2.2, 6.2], [-1, 6.8], [1, 6.8], [2.2, 6.2]], 18, false, false).lathe([[2.2, 5], [1, 5.2], [-1, 5.2], [-2.2, 5]], 18, false, false));
});
/** The shutter over a joint: two halves that draw apart (bones 0 and 1). */
export const lockshutter = () => build((b) => { for (const [bone, s] of [[0, -1], [1, 1]] as const) b.use(tint(CROWN, 0.8), bone).loft([sec(6.4, 5.4, 5.4, 0, 16, 0).map(([x, y, z]) => [s * Math.max(0, s * x), y, z] as V3), sec(8, 3.4, 3.4, 0, 16, 0).map(([x, y, z]) => [s * Math.max(0, s * x), y, z] as V3)], { caps: true }).use(DEEP, bone).box([s * 0.4, 0, 8.1], 0.7, 8, 0.6, 0.1); });
/** The hub they turn on, with the guns of the lock along its arms. */
export const lockhub = () => build((b) => {
  b.use(DEEP).at([0, 0, 0], turnX(Math.PI / 2), () => b.lathe([[-14, 5], [-9, 9], [9, 9], [16, 4]], 20));
  for (let i = 0; i < 3; i++) b.at([0, 0, -7], turnZ((i * Math.PI * 2) / 3), () => { b.use(tint(CROWN, 0.6)).box([LOCK.r * 0.55, 0, 0], LOCK.r * 1.06, 4, 5, 0.6); b.use(SKIN.iron); for (const x of [18, 32, 46]) b.at([x, 0, 5], turnX(Math.PI / 2), () => b.lathe([[-2, 1.6], [4, 1], [9, 0.7]], 8)); });
});
/** A harbour gun: a stone drum lying on its side over the headland. This is what stands still. */
export const drumbase = () => build((b) => {
  const r = rand(21);
  b.use(SKIN.black).loft([[-24, 30], [-6, 26], [0, 20]].map(([y, w]) => Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2, k = w * (0.9 + r() * 0.2); return [Math.cos(a) * k, y - DRUM.r - 8, Math.sin(a) * k * 0.8] as V3; })), { flat: true });
  for (const s of [-1, 1]) b.use(SKIN.darkStone).loft([[[s * 19, -34, -9], [s * 26, -34, -9], [s * 26, -34, 9], [s * 19, -34, 9]], [[s * 18.5, 4, -4], [s * 22, 4, -4], [s * 22, 4, 4], [s * 18.5, 4, 4]]], { flat: true });
  b.use(SKIN.iron);
  for (const s of [-1, 1]) b.at([s * 20.4, 0, 0], turnZ(Math.PI / 2), () => b.lathe([[-2.6, 5], [2.6, 5]], 16));
});
/** The drum: two rings turning against each other (bones 0 and 1), dark outside, with a burning face at the front of each. */
export const drumwheel = () => build((b) => {
  const R = DRUM.r;
  for (const [bone, x0, x1, rad] of [[0, -17, -1, R], [1, 1, 17, R * 0.93]] as const) {
    const arc = (k: number, x: number, a0: number, a1: number): V3[] => Array.from({ length: 27 }, (_, i) => { const a = lerp(a0, a1, i / 26); return [x, Math.sin(a) * k, Math.cos(a) * k]; });
    const a0 = 0.55, a1 = Math.PI * 2 - 0.55;
    b.use(SKIN.darkStone, bone).loft([arc(rad, x0, a0, a1), arc(rad, x1, a0, a1)], { open: true });
    b.loft([arc(rad * 0.72, x1, a0, a1), arc(rad * 0.72, x0, a0, a1)], { open: true });
    for (const [x, f] of [[x0, -1], [x1, 1]] as const) b.loft(f < 0 ? [arc(rad * 0.72, x, a0, a1), arc(rad, x, a0, a1)] : [arc(rad, x, a0, a1), arc(rad * 0.72, x, a0, a1)], { open: true });
    b.use(tint(SKIN.darkStone, 0.7), bone);
    for (let i = 0; i < 11; i++) { const a = lerp(0.8, Math.PI * 2 - 0.8, i / 10); b.at([(x0 + x1) / 2, Math.sin(a) * rad, Math.cos(a) * rad], turnX(-a), () => b.box([0, 0, 0], Math.abs(x1 - x0) * 0.8, 3.4, 1.8, 0.4)); }
    // What it throws comes from in here.
    b.use({ ...SKIN.ember, c: [1, 0.62, 0.26], glow: 5 }, bone).loft([arc(rad * 0.7, x0 + 1.5, -0.5, 0.5), arc(rad * 0.7, x1 - 1.5, -0.5, 0.5)], { open: true });
    b.use(SKIN.iron, bone);
    for (const a of [-0.5, 0.5]) b.box([(x0 + x1) / 2, Math.sin(a) * rad * 0.86, Math.cos(a) * rad * 0.86], Math.abs(x1 - x0), 1.6, rad * 0.3, 0.3, turnX(-a));
  }
});
/** Cables that trail behind a drum; once the drive goes they wind up into one bright knot. */
export const drumknot = () => build((b) => { const r = rand(9); for (let i = 0; i < 9; i++) { let a = r() * 6.3, y = (r() - 0.5) * 8; b.use(i % 3 ? SKIN.iron : { ...SKIN.ember, glow: 2.4 }).tube(Array.from({ length: 14 }, () => { a += 0.8; y += (r() - 0.5) * 5; return [Math.cos(a) * (5 + r() * 4), y, Math.sin(a) * (5 + r() * 4)] as V3; }), 0.5, 5); } });
/** One of Forty's five capsules, with its amber strobe. */
export const capsule = () => build((b) => {
  b.use(IRON).lathe([[0, 1.5], [0.3, 1.9], [2.6, 1.7], [3.6, 0.9], [3.9, 0.3]], 12);
  b.use(DEEP).box([0, 1.4, 1.75], 1.2, 1.9, 0.2, 0.06);
  b.use({ ...AMBER, glow: 6 }).ball([0, 4, 0], 0.32, 8);
  b.use(WHITE).at([0, 0, 0], null, () => b.lathe([[2.62, 1.72], [2.9, 1.52]], 12, false, false));
});
/** Something torn off a ship: a rib and the plate it held. */
export const wreckage = (k: string) => build((b) => { const r = rand(Number(k) + 40); b.use(k === "0" ? IRON : CROWN).loft([sec(-4, 2.6, 0.3, 0, 8), sec(1, 3.6, 0.4, 0.8, 8), sec(5, 1.2, 0.2, 0.2, 8)], { flat: true }); b.use({ ...SKIN.ember, glow: 3 }).box([1, 0.4, 4.4], 2, 0.3, 0.4, 0.05); b.use(DEEP); for (let i = 0; i < 4; i++) b.tube([[(r() - 0.5) * 4, 0, (r() - 0.5) * 5], [(r() - 0.5) * 7, 2 * r(), (r() - 0.5) * 8]], 0.16, 5); });
/** The two white needles of Seven's trim, drawn on the glass. */
export const trimframe = () => build((b) => { b.use({ ...WHITE, glow: 1.4 }); for (const s of [-1, 1]) b.tube(Array.from({ length: 12 }, (_, i) => { const a = lerp(0.62, 1.2, i / 11) * 1.0; return [s * Math.cos(a) * 0.5, Math.sin(a) * 0.5 - 0.5, 0] as V3; }), 0.003, 4); });
/** Numbers for hulls, as they are painted. */
export { digit, heronleaf, heronlegs };
void PATCH; void clamp;
/** The bright seam the shard leaves along the glass and the roof behind it. */
export const canopyseam = () => build((b) => {
  const c: V3 = [0, SEVEN.gun.y + 1.05, L(SEVEN.gun.z)], n = 22;
  // Up over the glass from the right shoulder, jumping where it skipped.
  for (const [a0, a1, w] of [[-0.75, -0.2, 0.012], [-0.14, 0.42, 0.02], [0.47, 0.95, 0.014]] as const) {
    const row = (k: number): V3[] => Array.from({ length: n }, (_, i) => { const t = lerp(a0, a1, i / (n - 1)), u = 0.62 + 0.05 * Math.sin(t * 9), e = k * w * Math.sin((i / (n - 1)) * Math.PI); return [c[0] + Math.sin(u + e) * Math.cos(t) * 1.35, c[1] + Math.cos(u + e) * Math.cos(t) * 1.27, c[2] + Math.sin(t) * 1.49]; });
    b.use({ ...SKIN.ember, c: [1, 0.8, 0.55], glow: 1.6 }).loft([row(-1), row(1)], { open: true });
  }
});
/** A bird of fired clay, small enough for a palm: a whistle, with a hole in its back. */
export const claybird = () => build((b) => {
  const clay: Skin = { ...SKIN.linen, c: [0.62, 0.34, 0.22], rough: 0.8 };
  b.use(clay).ball([0, 0.3, 0], [0.24, 0.2, 0.36], 14).ball([0, 0.52, -0.27], [0.13, 0.13, 0.15], 12);
  b.at([0, 0.52, -0.4], turnX(-Math.PI / 2), () => b.lathe([[0, 0.05], [0.13, 0.006]], 8));
  b.loft([[[-0.12, 0.34, 0.26], [0.12, 0.34, 0.26], [0.12, 0.26, 0.28], [-0.12, 0.26, 0.28]], [[-0.17, 0.44, 0.58], [0.17, 0.44, 0.58], [0.16, 0.4, 0.58], [-0.16, 0.4, 0.58]]], { flat: true });
  b.use(tint(clay, 0.55));
  for (const s of [-1, 1]) b.at([s * 0.2, 0.32, 0.05], turnZ(s * 0.35), () => b.lathe([[-0.04, 0.12], [0.03, 0.1]], 10)).ball([s * 0.1, 0.56, -0.34], 0.02, 6);
  b.use(SKIN.black).ball([0, 0.49, 0.06], [0.035, 0.012, 0.035], 8);
  b.use(clay).lathe([[0, 0.13], [0.12, 0.1]], 10);
});
/** A coin with a hole in it. */
export const coin = () => build((b) => b.use(SKIN.oldGold).lathe([[-0.002, 0.004], [-0.002, 0.014], [0.002, 0.014], [0.002, 0.004]], 14, false, false));
/** A cloth bag somebody packed in a hurry, tied with whatever there was. */
export const satchel = () => build((b) => {
  b.use({ ...SKIN.linen, c: [0.36, 0.32, 0.27] }).ball([0, 0.24, 0], [0.3, 0.26, 0.22], 12).lathe([[0.42, 0.09], [0.5, 0.05], [0.58, 0.12]], 10, false, false);
  b.use({ ...SKIN.linen, c: [0.5, 0.2, 0.15] }).lathe([[0.47, 0.065], [0.51, 0.065]], 10, false, false);
});
/** What is left of the customs standard's pole. */
/** The rail by the street: its bar, along z, and one of what holds it up. */
export const railbar = () => build((b) => b.use(SKIN.iron).tube([[0, 0, -2.3], [0, 0, 2.3]], 0.03, 8));
export const railpost = () => build((b) => b.use(SKIN.iron).tube([[0, 0, 0], [0, 0.94, 0]], 0.028, 7).box([0, 0.02, 0], 0.16, 0.04, 0.16, 0.01));
export const ironpole = () => build((b) => b.use(SKIN.iron).lathe([[0, 0.3], [2.4, 0.27], [2.7, 0.16], [2.86, 0.04]], 10));

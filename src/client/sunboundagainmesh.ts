/**
 * SUNBOUND, Reenacted: the one new thing each of the nineteen missions shows. Small things, each
 * made to be recognised by somebody who has carried the first of its kind through Orris.
 */
import type { V3 } from "../shared/sunbound.ts";
import { hinge } from "./sunboundlivesmesh.ts";
import { SKIN, build, tint, turnX, turnY, type Builder, type Skin } from "./sunboundmesh.ts";
import { AMBER, RED, WHITE } from "./sunboundorriskit.ts";

const GREY: Skin = { ...SKIN.leather, c: [0.24, 0.25, 0.27] } as Skin,
  PAPER: Skin = { ...SKIN.linen, c: [0.8, 0.75, 0.64] } as Skin,
  INK: Skin = { ...SKIN.charcoal, c: [0.05, 0.045, 0.05] } as Skin,
  BRASS: Skin = { ...SKIN.oldGold, c: [0.74, 0.53, 0.25], rough: 0.32 } as Skin,
  GREEN: Skin = { ...SKIN.sea, c: [0.4, 0.72, 0.6], glow: 0.9 } as Skin;

/** An open hand, flat, palm up, fingers along -z: raised a little off whatever it is on. */
const palm = (b: Builder, s: Skin, k: number) => {
  b.use(s).box([0, 0, 0.02 * k], 0.09 * k, 0.012 * k, 0.09 * k, 0.005 * k);
  for (let i = 0; i < 4; i++) b.tube([[(-0.034 + i * 0.0225) * k, 0, -0.02 * k], [(-0.044 + i * 0.029) * k, 0.002 * k, (-0.09 - (i === 1 || i === 2 ? 0.018 : 0)) * k]], 0.0085 * k, 6);
  b.tube([[0.04 * k, 0, 0.04 * k], [0.085 * k, 0.002 * k, -0.005 * k]], 0.0095 * k, 6);
};
/** The other half of the glove: the back of a hand, four fingers, and the cut end of the fifth. */
export const halfglove = () =>
  build((b) => {
    b.use(GREY).box([0, 0.02, 0.02], 0.13, 0.035, 0.15, 0.014).box([0, 0.024, 0.13], 0.11, 0.045, 0.09, 0.016);
    for (let i = 0; i < 4; i++) b.tube([[-0.048 + i * 0.032, 0.02, -0.05], [-0.052 + i * 0.036, 0.03, -0.1], [-0.05 + i * 0.037, 0.012, i ? -0.155 : -0.108]], 0.0145, 7);
    b.tube([[0.062, 0.02, 0.05], [0.115, 0.014, 0.0]], 0.0155, 7);
    b.use(tint(GREY, 0.45)).box([0, 0.046, 0.128], 0.115, 0.004, 0.012, 0.001).box([0, 0.046, 0.098], 0.115, 0.004, 0.012, 0.001);
    // The torn edge, where the rest of it stayed in a door.
    b.use(PAPER).tube([[-0.064, 0.02, 0.08], [-0.07, 0.022, 0.02], [-0.058, 0.02, -0.04]], 0.003, 4);
  });
/** A yellow and black strap from a cargo lock, round a cup and knotted the way everybody aboard knots it. */
export const knotwrap = () =>
  build((b) => {
    const YEL: Skin = { ...SKIN.linen, c: [0.72, 0.55, 0.16] } as Skin;
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; b.use(i % 2 ? YEL : SKIN.charcoal).at([Math.sin(a) * 0.043, 0.038, -Math.cos(a) * 0.043], turnY(-a), () => b.box([0, 0, 0], 0.025, 0.026, 0.005, 0.0015)); }
    b.use(YEL).ball([0, 0.04, -0.054], [0.015, 0.013, 0.011], 8).tube([[-0.008, 0.036, -0.056], [-0.03, 0.012, -0.07], [-0.036, -0.0, -0.085]], 0.0055, 5).tube([[0.008, 0.036, -0.056], [0.026, 0.014, -0.074], [0.04, 0.0, -0.08]], 0.0055, 5);
  });
const SHEET = (b: Builder, w: number, h: number) => { b.use(PAPER).box([0, 0, 0], w, 0.003, h, 0.001); b.use(INK); for (let i = 0; i < 8; i++) b.box([0.03 - (i % 3) * 0.02, 0.0025, -h * 0.36 + i * h * 0.08], w * (0.62 - (i % 4) * 0.07), 0.001, 0.006, 0.0003); };
/** The order's own paper, flat: six holes down the edge, as on every exercise anybody ever folded. */
export const vellum = () => build((b) => { SHEET(b, 0.44, 0.6); b.use(INK); for (let i = 0; i < 6; i++) b.at([-0.185, 0.0022, -0.25 + i * 0.1], null, () => b.lathe([[0, 0.012], [0.001, 0.0115]], 10)); });
/** A cart's plate: the number painted out by whoever it belonged to. */
export const plateout = () => build((b) => { b.use(BRASS).box([0, 0, 0], 0.5, 0.2, 0.02, 0.008); b.use(INK).box([0.01, 0.005, -0.012], 0.43, 0.12, 0.006, 0.002).tube([[-0.18, -0.055, -0.013], [-0.184, -0.12, -0.012]], 0.007, 5).tube([[0.09, -0.055, -0.013], [0.09, -0.15, -0.012]], 0.006, 5); });
/** A letter, sent back with one red word across it. Upright, its face to -z. */
export const refusal = () => build((b) => b.at([0, 0, 0], turnX(-Math.PI / 2), () => { SHEET(b, 0.24, 0.32); b.use(RED).at([0, 0.004, 0.02], turnY(0.35), () => { b.box([0, 0, -0.026], 0.2, 0.0016, 0.007, 0.0005).box([0, 0, 0.026], 0.2, 0.0016, 0.007, 0.0005); for (let i = 0; i < 6; i++) b.box([-0.075 + i * 0.03, 0, 0], 0.011, 0.0016, 0.034, 0.0005); }); }));
/** The first part anybody made for Seven: six holes, and an open hand pressed into the plate. */
export const openhinge = () => { const h = hinge(); const b = build((q) => { q.at([0.13, 0.024, 0.26], turnY(-0.2), () => palm(q, tint(BRASS, 1.1), 1.35)); q.use(tint(SKIN.iron, 1.5)).box([0.13, 0.011, 0.26], 0.25, 0.02, 0.24, 0.006); }); return join2(h, b); };
function join2(a: Float32Array, b: Float32Array) { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; }
/** A window under the water with a lamp behind it, and a hand held flat to the glass. Faces -z. */
export const windowhand = () =>
  build((b) => {
    b.use(tint(SKIN.iron, 0.8)).at([0, 0, 0], turnX(-Math.PI / 2), () => b.lathe([[-0.09, 0.62], [0.05, 0.66], [0.07, 0.56], [-0.05, 0.54]], 20));
    b.use(GREEN).at([0, 0, 0.03], turnX(Math.PI / 2), () => b.lathe([[0, 0.55], [0.01, 0.54]], 20));
    b.at([0.06, 0.02, -0.02], (turnX(-Math.PI / 2)), () => palm(b, tint(SKIN.umber, 0.5), 2.7));
  });
/** Somebody's hand on the inside of a drowned pane: only the hand, for the one who isn't there twice. */
export const farhand = () => build((b) => b.at([0, 0, 0], turnX(-Math.PI / 2), () => palm(b, tint(SKIN.umber, 0.6), 2.2)));
/** Six ships over an avenue, one line each, and the load they share between them. 200 m across, hung from its middle. */
export const sixlines = () =>
  build((b) => {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4, p: V3 = [Math.cos(a) * 96, 34 + (i % 3) * 6, Math.sin(a) * 58];
      b.at(p, turnY(-a), () => {
        b.use(tint(SKIN.hull, 1.35)).loft([-14, -8, 4, 12, 15].map((x, k) => { const w = [1.2, 3.6, 4, 2.6, 0.7][k], h = [0.8, 2.6, 2.8, 1.8, 0.6][k]; return [[x, -h, -w], [x, -h, w], [x, h, w * 0.7], [x, h, -w * 0.7]] as V3[]; }), { flat: true });
        b.use(SKIN.darkHull).box([0, -3.4, 0], 6, 1.4, 3, 0.2);
        b.use(AMBER).box([-13.4, 0.2, 0], 0.5, 0.5, 1.4, 0.05);
      });
      b.use(WHITE).tube([[p[0] * 0.98, p[1] - 4, p[2] * 0.98], [p[0] * 0.5, p[1] * 0.42, p[2] * 0.5], [p[0] * 0.12, 0, p[2] * 0.12]], 0.22, 5);
    }
    // What they are holding up: a length of the avenue that was cut from under the people on it.
    b.use(SKIN.ivory).box([0, -2, 0], 30, 2.4, 13, 0.4).use(SKIN.oldGold).box([0, -0.6, 6.3], 30, 0.8, 0.5, 0.1).box([0, -0.6, -6.3], 30, 0.8, 0.5, 0.1);
    b.use(SKIN.iron).tube(Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI * 2 + 0.4; return [Math.cos(a) * 11.5, 0, Math.sin(a) * 7] as V3; }), 0.5, 6);
  });
/** The drum that finishes sentences, in the arm of the chair. Along +y from its seat. */
export const chairvoice = () => build((b) => { b.use(BRASS).lathe([[0, 0.12], [0.34, 0.12], [0.36, 0.09]], 18, true, true); b.use(INK); for (let i = 0; i < 7; i++) b.lathe([[0.05 + i * 0.04, 0.1215], [0.056 + i * 0.04, 0.1215]], 18, false, false); b.use(AMBER).ball([0, 0.37, 0], 0.028, 8); });

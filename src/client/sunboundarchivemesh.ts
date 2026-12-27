/**
 * SUNBOUND, Reenacted: models for the archive under the reservoir, its emergency berth, and the
 * piece of the Heron that falls. What can be walked into comes from ARCHIVE in sunboundorris.ts,
 * which the server uses too. The lift and its passage are south (+z), the ship north (-z).
 */
import type { V3 } from "../shared/sunbound.ts";
import { ARCHIVE } from "../shared/sunboundorris.ts";
import { SKIN, build, rand, turnX, turnY, turnZ, type Skin } from "./sunboundmesh.ts";
import { AMBER, LINER, PAINT, RED, WHITE, YELLOW, pane } from "./sunboundorriskit.ts";

const BRASS: Skin = { ...SKIN.oldGold, c: [0.74, 0.53, 0.25], rough: 0.32 } as Skin;
const { pool: PO } = ARCHIVE;

/** A sixth of the city's streetlamps, as they are from a long way up. */
export const streetlamps = () =>
  build((b) => {
    const r = rand(8);
    b.use({ ...AMBER, glow: 5 });
    for (let i = 0; i < 210; i++) { const d = Math.floor(3 + r() * 13) * 38, a = (r() - 0.5) * 1.0, s = 1.7 + r() * 1.4; b.ball([Math.sin(a) * d, 64 + r() * 4, -Math.cos(a) * d], s, 4); }
  });
/** One wheel: five notches, and the raised mark that has to come up under the pointer. Turns about z. */
export const brasswheel = () =>
  build((b) => {
    b.use(BRASS).tube(Array.from({ length: 33 }, (_, i): V3 => { const a = (i / 32) * 6.283; return [Math.sin(a) * 0.44, Math.cos(a) * 0.44, 0]; }), 0.035, 8, false);
    for (let i = 0; i < 5; i++) { const a = (i * 6.283) / 5; b.tube([[0, 0, 0], [Math.sin(a) * 0.44, Math.cos(a) * 0.44, 0]], 0.018, 6); b.box([Math.sin(a) * 0.5, Math.cos(a) * 0.5, 0], 0.05, 0.09, 0.06, 0.01, turnZ(-a)); }
    b.at([0, 0, 0], turnX(Math.PI / 2), () => b.lathe([[-0.08, 0.1], [0.1, 0.1], [0.14, 0.05]], 14));
    b.use({ ...AMBER, glow: 2.4 }).box([0, 0.57, 0], 0.07, 0.2, 0.08, 0.012);
  });
/** The evidence. As long as a forearm, which is how it gets carried. */
export const evidence = () => build((b) => { b.use(BRASS).lathe([[-0.3, 0.09], [-0.27, 0.12], [0.27, 0.12], [0.3, 0.09]], 16).use(YELLOW).lathe([[-0.03, 0.123], [0.03, 0.123]], 16, true, false); });
export const trolley = () =>
  build((b) => {
    b.use(YELLOW).box([0, 0.42, 0], 0.8, 0.07, 1.5, 0.02).use(SKIN.iron).tube([[-0.36, 0.45, 0.74], [-0.36, 1.05, 0.92], [0.36, 1.05, 0.92], [0.36, 0.45, 0.74]], 0.028, 7);
    for (const x of [-0.36, 0.36]) for (const z of [-0.55, 0.55]) b.at([x, 0.19, z], turnZ(Math.PI / 2), () => b.lathe([[-0.05, 0.19], [0.05, 0.19]], 14));
    b.use(RED).box([0, 0.62, -0.4], 0.5, 0.34, 0.4, 0.03).use(WHITE).box([0, 0.62, -0.19], 0.24, 0.07, 0.02, 0.003).box([0, 0.62, -0.19], 0.07, 0.24, 0.02, 0.003);
  });
/** A stamped receipt, with the thumbs that stand behind it. */
const paper = (n: number) => () =>
  build((b) => {
    b.use(SKIN.ivory).box([0, 0, 0], 0.15, 0.002, 0.2, 0.0004).use({ ...SKIN.crimson, c: [0.42, 0.08, 0.06] });
    for (let i = 0; i < n; i++) b.at([n === 1 ? 0.03 : -0.045 + (i % 3) * 0.045, 0.0015, n === 1 ? 0.05 : 0.02 + Math.floor(i / 3) * 0.05], turnY(0.3 * (i % 3) - 0.3), () => b.lathe([[0, 0.014], [0.0006, 0.014]], 10));
    b.use(SKIN.charcoal);
    for (let i = 0; i < 4; i++) pane(b, [0, 0.0016, -0.075 + i * 0.02], [0.055 - (i % 2) * 0.012, 0, 0], [0, 0, 0.0022], [0, 1, 0]);
  });
export const receipt6 = paper(6);

// ——— the Heron, coming apart ———
/** What divides the pilot from everybody else: the frame that was always there. The way through is in the middle. */
export const bulkhead = () =>
  build((b) => {
    b.use(LINER);
    for (const s of [-1, 1]) b.box([s * 1.75, 1.45, 0], 1.9, 2.9, 0.16, 0.03);
    b.box([0, 2.62, 0], 1.7, 0.6, 0.16, 0.03).use(YELLOW);
    for (const s of [-1, 1]) b.box([s * 0.79, 1.2, 0.09], 0.05, 2.3, 0.02, 0.005);
    b.use(SKIN.iron).box([-1.6, 1.25, 0.12], 1.5, 0.06, 0.06, 0.01).box([-1.6, 2.2, 0.12], 1.5, 0.06, 0.06, 0.01);
  });
/** The pressure door: a slab with a pane in it the size of two hands. */
export const cabindoor = () =>
  build((b) => {
    b.use(PAINT).box([0, 0.6, 0], 1.62, 1.2, 0.1, 0.03).box([0, 2.12, 0], 1.62, 0.5, 0.1, 0.03);
    for (const s of [-1, 1]) b.box([s * 0.61, 1.54, 0], 0.4, 0.7, 0.1, 0.03);
    b.use(SKIN.iron).box([0, 1.2, 0.06], 0.9, 0.05, 0.04, 0.01).box([0, 1.88, 0.06], 0.9, 0.05, 0.04, 0.01);
    for (const s of [-1, 1]) b.box([s * 0.42, 1.54, 0.06], 0.05, 0.7, 0.04, 0.01);
    b.use(RED).box([0, 0.9, 0.06], 0.5, 0.07, 0.03, 0.01);
    b.use({ ...SKIN.sea, c: [0.55, 0.62, 0.62], glow: 0.3 }).quad([-0.3, 1.24, 0.03], [-0.26, 1.24, 0.03], [0.02, 1.84, 0.03], [-0.02, 1.84, 0.03], [0, 0, 1]);
  });
/** The rock they roll behind: a needle a hundred and sixty metres tall. */
export const rockneedle = () =>
  build((b) => {
    const r = rand(91), ring = (y: number, w: number): V3[] => Array.from({ length: 11 }, (_, i) => { const a = (i / 11) * 6.283, q = w * (0.8 + r() * 0.4); return [Math.sin(a) * q + (y / 160) * 9, y, Math.cos(a) * q]; });
    b.use({ ...SKIN.bareRock, c: [0.42, 0.29, 0.2] }).loft([ring(-90, 46), ring(-30, 30), ring(20, 24), ring(60, 18), ring(100, 15), ring(130, 9), ring(158, 3)], { flat: true });
  });
/** A white panel, bent along the line it tore. */
export const whitepanel = () => build((b) => { b.use(WHITE).box([0, 0, 0], 1.5, 0.05, 1.2, 0.02).box([0.95, 0.16, 0], 0.5, 0.05, 1.2, 0.02, turnZ(0.7)).use(SKIN.iron).box([-0.76, 0, 0], 0.06, 0.08, 1.1, 0.01); });
export const warnlight = () => build((b) => { b.use(SKIN.iron).box([0, 0.03, 0], 0.2, 0.05, 0.1, 0.012).use({ ...RED, c: [1, 0.24, 0.07], glow: 3.4 }).box([0, -0.01, 0], 0.16, 0.05, 0.07, 0.012); });
/** A buckle on a strap that is not holding anything. Hangs from its own top. */
export const buckle = () => build((b) => { b.use(SKIN.umber).box([0, -0.13, 0], 0.045, 0.26, 0.008, 0.002).use(SKIN.steel).box([0, -0.29, 0], 0.075, 0.012, 0.014, 0.003).box([0, -0.35, 0], 0.075, 0.012, 0.014, 0.003).box([-0.034, -0.32, 0], 0.012, 0.07, 0.014, 0.003).box([0.034, -0.32, 0], 0.012, 0.07, 0.014, 0.003); });
/** The case the sword travels in; its clasp is bone 1. */
export const swordcase = () =>
  build((b) => {
    b.use({ ...SKIN.leather, c: [0.12, 0.09, 0.08] }, 0).box([0, 0, 0], 0.26, 0.16, 1.24, 0.03).use(SKIN.oldGold, 0);
    for (const z of [-0.6, 0.6]) b.box([0, 0, z], 0.275, 0.175, 0.05, 0.01);
    b.box([0, 0.03, 0], 0.27, 0.012, 1.2, 0.003);
    b.use(SKIN.gold, 1).box([0, 0.045, 0.012], 0.07, 0.1, 0.02, 0.005).use(SKIN.crimson, 1).box([0, 0.075, 0.024], 0.03, 0.03, 0.006, 0.002);
  });
/** The brake's own amber knob, on another lever. */
export const amberknob = () => build((b) => b.use({ ...AMBER, glow: 2.4 }).ball([0, 0, 0], 0.062, 12));

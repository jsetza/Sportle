/**
 * SUNBOUND: where people live. The household things the story keeps coming back to (a cup, a blue
 * cloth, a hinge with six holes, a stool) and the neighbourhoods behind each mission. Plain
 * numbers, no DOM: built by name in the workshop. Metres, feet at y 0. Everything here is only to
 * be seen; what can be walked into is in the shared tables.
 */
import { lerp, qmul, type V3 } from "../shared/sunbound.ts";
import { TESHIN, TESHIN_HOMES } from "../shared/sunboundworld.ts";
import { Builder, KIND, SKIN, build, rand, tint, turnX, turnY, turnZ, type Skin } from "./sunboundmesh.ts";

const sk = (c: V3, rough = 0.9, metal = 0, kind: number = KIND.stone, glow = 0): Skin => ({ c, rough, metal, glow, kind });
const LIME = sk([0.84, 0.76, 0.62]),
  CHALK = sk([0.82, 0.79, 0.72]),
  RED = sk([0.6, 0.39, 0.27], 0.95, 0, KIND.rock),
  SHALE = sk([0.5, 0.32, 0.23], 0.95, 0, KIND.rock),
  BASALT = sk([0.17, 0.165, 0.18], 0.85, 0, KIND.rock),
  BRICK = sk([0.46, 0.3, 0.22]),
  PORCELAIN = sk([0.92, 0.9, 0.84], 0.22, 0, KIND.plain),
  BLUE = sk([0.05, 0.3, 0.44], 0.95, 0, KIND.cloth),
  REED = sk([0.62, 0.5, 0.3], 0.95, 0, KIND.cloth),
  COPPER = sk([0.66, 0.36, 0.22], 0.4, 0.9, KIND.gold),
  DARK = sk([0.045, 0.04, 0.04], 0.9, 0, KIND.plain),
  SLATE = sk([0.2, 0.29, 0.23], 0.85, 0, KIND.rock),
  OCHRE = sk([0.7, 0.45, 0.25], 0.95, 0, KIND.rock),
  HONEY = sk([0.8, 0.62, 0.38], 0.5);
const lit = (glow = 1.7): Skin => ({ ...SKIN.lamp, glow });

/** A plain box standing on `y`: twelve triangles, for what is far off or many. `top` narrows it. */
function bx(b: Builder, s: Skin, x: number, y: number, z: number, w: number, h: number, d: number, top = 1) {
  const W = w / 2,
    D = d / 2;
  const ring = (yy: number, k: number): V3[] => [[x + W * k, yy, z + D * k], [x - W * k, yy, z + D * k], [x - W * k, yy, z - D * k], [x + W * k, yy, z - D * k]];
  b.use(s).loft([ring(y, 1), ring(y + h, top)], { flat: true });
}
type Home = { door?: boolean; lit?: number; shut?: boolean; awn?: Skin; dome?: boolean; rail?: Skin; sill?: Skin };
/** One home, its front to -z: a door, windows, perhaps a shade or a dome. */
function home(b: Builder, r: () => number, x: number, y: number, z: number, w: number, h: number, d: number, s: Skin, turn = 0, o: Home = {}) {
  b.at([x, y, z], turn ? turnY(turn) : null, () => {
    bx(b, tint(s, 0.9 + r() * 0.2), 0, 0, 0, w, h, d, 0.97);
    const f = -d / 2 - 0.01;
    if (o.door !== false) bx(b, DARK, w * (r() < 0.5 ? -0.24 : 0.24), 0, f, 0.95, 2, 0.12);
    const n = Math.max(1, Math.round(w / 2.6)),
      floors = Math.max(1, Math.floor(h / 2.9));
    for (let j = 0; j < floors; j++)
      for (let i = 0; i < n; i++) {
        const wx = ((i + 0.5) / n - 0.5) * w * 0.8;
        if (!j && o.door !== false && Math.abs(Math.abs(wx) - w * 0.24) < 0.9) continue;
        const on = r() < (o.lit ?? 0.3);
        bx(b, on ? lit(1.3) : DARK, wx, 1.1 + j * 2.9, f, 0.62, 0.85, 0.1);
        if (o.sill) bx(b, o.sill, wx, 0.98 + j * 2.9, f - 0.08, 0.9, 0.1, 0.3);
        if (o.shut) bx(b, SKIN.wood, wx + 0.55, 1.05 + j * 2.9, f - 0.02, 0.4, 0.95, 0.07);
      }
    if (o.awn) b.use(o.awn).quad([-w * 0.42, 2.7, f], [w * 0.42, 2.7, f], [w * 0.44, 2.2, f - 1.7], [-w * 0.44, 2.2, f - 1.7], [0, 0.95, -0.3]), b.quad([-w * 0.42, 2.68, f], [w * 0.42, 2.68, f], [w * 0.44, 2.18, f - 1.7], [-w * 0.44, 2.18, f - 1.7], [0, -0.95, 0.3]);
    if (o.dome) b.use(s).at([0, h, 0], null, () => b.lathe([[-0.1, w * 0.36], [w * 0.18, w * 0.32], [w * 0.32, w * 0.15], [w * 0.36, 0.05]], 10));
    if (o.rail) for (let i = 0; i <= 6; i++) bx(b, o.rail, (i / 6 - 0.5) * w * 0.94, h, f + 0.15, 0.07, 0.85, 0.07);
    if (o.rail) bx(b, o.rail, 0, h + 0.8, f + 0.15, w * 0.96, 0.07, 0.09);
  });
}
/** Layers of eroded rock along x, its face to -z: a cliff that has been weathered into shelves. */
function cliff(b: Builder, r: () => number, s: Skin, x0: number, x1: number, y0: number, y1: number, z: number, deep: number, layers = 7, wear = 2.4, level = false) {
  const n = Math.max(4, Math.round((x1 - x0) / 7)),
    // Worn down toward both ends and drawn back there, so it reads as land and not as a wall.
    end = (i: number) => Math.abs((i / n) * 2 - 1) ** 3,
    tops = Array.from({ length: n + 1 }, (_, i) => (level ? y1 : lerp(y0, y1, 1 - 0.34 * end(i) - 0.2 * r()))),
    back = Array.from({ length: n + 1 }, (_, i) => (level ? 0 : end(i) * deep * 0.5));
  for (let j = 0; j < layers; j++) {
    const a = lerp(y0, y1, j / layers),
      c = lerp(y0, y1, (j + 1) / layers),
      out = (j % 2 ? wear : 0) + r() * wear * 0.5 - j * deep * 0.05;
    const face = Array.from({ length: n + 1 }, (_, i) => [lerp(x0, x1, i / n) + (i && i < n ? (r() - 0.5) * 2 : 0), z - out + back[i] + (r() - 0.5) * wear, Math.min(a, tops[i]), Math.min(c, tops[i])] as const);
    b.use(tint(s, j % 2 ? 1.08 : 0.86 + r() * 0.1));
    for (let i = 0; i < n; i++) {
      const [ax, az, a0, a1] = face[i],
        [cx, cz, c0, c1] = face[i + 1],
        nz = [az - cz, 0.1, -(cx - ax)],
        nl = 1 / Math.hypot(...nz),
        fn: V3 = [-nz[0] * nl, nz[1] * nl, nz[2] * nl];
      if (a1 > a0 || c1 > c0) b.quad([ax, a0, az], [cx, c0, cz], [cx, c1, cz + 0.5], [ax, a1, az + 0.5], fn);
      if (a1 < c || c1 < c || j === layers - 1 || j % 2) b.quad([ax, a1, az + 0.5], [cx, c1, cz + 0.5], [cx, c1, z + deep], [ax, a1, z + deep], [0, 1, 0]);
    }
    for (const [sx, i] of [[-1, 0], [1, n]] as const) b.quad([face[i][0], face[i][2], face[i][1]], [face[i][0], face[i][3], face[i][1]], [face[i][0], face[i][3], z + deep], [face[i][0], face[i][2], z + deep], [sx, 0, 0]);
  }
}
const rope = (b: Builder, a: V3, c: V3, sag = 0.4, t = 0.025) => b.use(SKIN.leather).tube(Array.from({ length: 9 }, (_, i) => { const k = i / 8; return [lerp(a[0], c[0], k), lerp(a[1], c[1], k) - Math.sin(k * Math.PI) * sag, lerp(a[2], c[2], k)] as V3; }), t, 4);

// ——— things people keep ———
const cupAt = (b: Builder, x: number, y: number, z: number, down = false) =>
  b.at([x, y, z], down ? turnX(Math.PI) : null, () => {
    const o = down ? -0.075 : 0;
    b.use(PORCELAIN).lathe([[o, 0.024], [o + 0.008, 0.026], [o + 0.012, 0.022], [o + 0.03, 0.036], [o + 0.06, 0.043], [o + 0.075, 0.044], [o + 0.073, 0.04], [o + 0.03, 0.032], [o + 0.018, 0.012]], 18, false, true);
    b.use(tint(BLUE, 1.2)).lathe([[o + 0.061, 0.0437], [o + 0.067, 0.0442]], 18, false, false);
  });
export const cup = () => build((b) => void cupAt(b, 0, 0, 0));
export const cupDown = () => build((b) => void cupAt(b, 0, 0, 0, true));
/** A low table with a blue cloth over one end, medicine bottles counted out on it. */
export const cupTable = () =>
  build((b) => {
    b.use(SKIN.wood).box([0, 0.4, 0], 1.5, 0.06, 0.8, 0.015);
    for (const [x, z] of [[-0.66, -0.32], [0.66, -0.32], [-0.66, 0.32], [0.66, 0.32]]) b.box([x, 0.19, z], 0.07, 0.38, 0.07, 0.01);
    b.use(BLUE).box([0.28, 0.436, 0], 0.86, 0.012, 0.74, 0.004);
    b.drape([[-0.15, 0.442, -0.38], [0.28, 0.442, -0.385], [0.71, 0.442, -0.38]], [[-0.14, 0.2, -0.42], [0.28, 0.17, -0.43], [0.7, 0.2, -0.42]], 4, 0.25);
    for (let i = 0; i < 9; i++) b.use(sk([0.32, 0.2, 0.09], 0.15, 0.1, KIND.plain)).at([-0.62 + (i % 5) * 0.1, 0.43, -0.12 + Math.floor(i / 5) * 0.14], null, () => { b.lathe([[0, 0.03], [0.09, 0.03], [0.11, 0.013], [0.14, 0.013]], 8); });
  });
export const blueCloth = () => build((b) => void b.use(BLUE).drape([[-0.09, 0, 0], [0, 0.01, 0], [0.09, 0, 0]], [[-0.1, -0.7, 0.02], [0, -0.78, 0.03], [0.1, -0.7, 0.02]], 7, 1));
/** A hinge leaf with six empty holes: the smith's. */
export const hinge = () =>
  build((b) => {
    b.use(tint(SKIN.iron, 1.25)).box([0.13, 0.011, 0], 0.24, 0.02, 0.34, 0.004);
    b.use(DARK);
    for (let i = 0; i < 6; i++) b.at([0.08 + (i % 2) * 0.1, 0.0215, -0.11 + Math.floor(i / 2) * 0.11], null, () => b.lathe([[0, 0.016], [0.0015, 0.015]], 12));
    b.use(SKIN.iron);
    for (const z of [-0.12, 0, 0.12]) b.tube([[0, 0.02, z - 0.045], [0, 0.02, z + 0.045]], 0.022, 10);
  });
/** What a household's water costs, in days, cut into ivory. */
export const rod = () =>
  build((b) => {
    b.use(SKIN.ivory).box([0, 0.75, 0], 0.045, 1.5, 0.02, 0.004);
    b.use(DARK);
    for (let i = 1; i < 30; i++) b.box([i % 5 ? 0.012 : 0.004, i * 0.05, -0.0105], i % 5 ? 0.02 : 0.036, 0.004, 0.002, 0.0005);
    b.use(SKIN.gold).box([0, 1.51, 0], 0.055, 0.03, 0.03, 0.004);
  });
export const stool = () =>
  build((b) => {
    b.use(SKIN.wood).at([0, 0.44, 0], null, () => b.lathe([[0, 0.19], [0.04, 0.2], [0.05, 0.185]], 14));
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.4; b.tube([[Math.cos(a) * 0.11, 0.45, Math.sin(a) * 0.11], [Math.cos(a) * 0.19, 0, Math.sin(a) * 0.19]], 0.02, 6); }
  });
export const bench = () =>
  build((b) => {
    b.use(SKIN.wood).box([0, 0.45, 0], 2.4, 0.06, 0.42, 0.012);
    for (const x of [-0.95, 0.95]) b.box([x, 0.21, 0], 0.09, 0.42, 0.36, 0.012);
    b.box([0, 0.2, 0], 1.9, 0.06, 0.06, 0.01);
  });
/** The glazier's handcart, panes on edge under a patched shade. */
export const cart = () =>
  build((b) => {
    b.use(SKIN.wood).box([0, 0.72, 0], 1.1, 0.08, 2, 0.02);
    for (const x of [-0.62, 0.62]) b.at([x, 0.5, 0.15], turnZ(Math.PI / 2), () => { b.lathe([[-0.035, 0.5], [0.035, 0.5]], 18, true); b.use(SKIN.iron).lathe([[-0.05, 0.08], [0.05, 0.08]], 8); b.use(SKIN.wood); });
    for (const x of [-0.45, 0.45]) b.tube([[x, 0.74, -0.9], [x, 0.86, -1.8]], 0.03, 6);
    for (let i = 0; i < 6; i++) b.use(sk([0.36, 0.52, 0.5], 0.06, 0.25, KIND.plain)).box([-0.36 + i * 0.14, 1.12, 0.1], 0.012, 0.74, 1.5, 0.002, turnZ(0.05));
    for (const [x, z] of [[-0.5, -0.8], [0.5, -0.8], [-0.5, 0.9], [0.5, 0.9]]) b.use(SKIN.wood).tube([[x, 0.72, z], [x, 1.95, z]], 0.022, 6);
    b.use(SKIN.linen).box([0, 1.96, 0.05], 1.2, 0.03, 1.95, 0.005, turnZ(0.04));
    b.use(BLUE).box([0.25, 1.985, 0.4], 0.4, 0.03, 0.5, 0.005, turnZ(0.04));
  });
/** A bracket with a brass loaf on it. */
export const loaf = () =>
  build((b) => {
    b.use(SKIN.iron).tube([[0, 0, 0], [0, 0.05, -0.5], [0, 0, -0.95]], 0.025, 6);
    rope(b, [0, 0.02, -0.7], [0, -0.22, -0.7], 0, 0.012);
    b.use(SKIN.gold).ball([0, -0.38, -0.7], [0.15, 0.17, 0.34], 14);
    for (const z of [-0.88, -0.7, -0.52]) b.use(SKIN.oldGold).box([0, -0.225, z], 0.2, 0.03, 0.03, 0.01, turnY(0.5));
  });
/** A water can with its lid sealed, and a small kitchen bell. */
export const can = () => build((b) => { b.use(sk([0.52, 0.5, 0.45], 0.45, 0.8, KIND.hull)).lathe([[0, 0.17], [0.03, 0.18], [0.4, 0.18], [0.5, 0.09], [0.56, 0.09], [0.57, 0.11], [0.6, 0.1]], 12); b.use(SKIN.crimson).box([0, 0.6, 0], 0.16, 0.02, 0.05, 0.005); b.use(SKIN.iron).tube([[-0.17, 0.42, 0], [-0.1, 0.72, 0], [0.1, 0.72, 0], [0.17, 0.42, 0]], 0.012, 5); });
export const kitchenBell = () => build((b) => { b.use(SKIN.oldGold).lathe([[0, 0.13], [0.03, 0.115], [0.13, 0.075], [0.18, 0.03]], 14); b.use(SKIN.iron).tube([[0, 0.18, 0], [0, 0.3, 0]], 0.01, 5); b.ball([0, 0.02, 0], 0.03, 8); });
/** A door with a child's height scratched up its frame. */
export const markedDoor = () =>
  build((b) => {
    b.use(tint(SKIN.wood, 0.9)).box([0, 1.05, 0], 1, 2.1, 0.08, 0.02);
    for (const x of [-0.6, 0.6]) b.use(LIME).box([x, 1.15, 0], 0.2, 2.35, 0.24, 0.02);
    b.box([0, 2.27, 0], 1.4, 0.2, 0.26, 0.03);
    [0.72, 0.8, 0.87, 0.95, 1.01, 1.1, 1.16, 1.27].forEach((y, i) => b.use(DARK).box([0.6, y, -0.122], i % 2 ? 0.1 : 0.14, 0.012, 0.004, 0.001));
    b.use(SKIN.iron).ball([-0.38, 1.02, -0.07], 0.04, 8);
  });
/** One window and its shutter leaf, for a hand to open. */
export const windowFrame = () => build((b) => { bx(b, lit(2.2), 0, 0.02, 0.05, 0.96, 1.16, 0.02); for (const x of [-0.54, 0.54]) b.use(SKIN.wood).box([x, 0.6, 0], 0.1, 1.3, 0.14, 0.02); for (const y of [-0.02, 1.22]) b.box([0, y, 0], 1.2, 0.1, 0.16, 0.02); });
/** Hinged at x 0, reaching toward +x. */
export const shutter = () => build((b) => { b.use(tint(SKIN.wood, 0.75)).box([0.24, 0.6, 0], 0.47, 1.16, 0.035, 0.008); for (let i = 0; i < 7; i++) b.use(SKIN.wood).box([0.24, 0.14 + i * 0.155, -0.02], 0.4, 0.09, 0.03, 0.006, turnX(0.5)); });
/** Black pan, brass arms: scales as tall as a person, and the long desk of a tax office. */
export const scales = () => build((b) => { b.use(SKIN.black).box([0, 0.55, 0], 3.6, 1.1, 0.9, 0.05); b.use(SKIN.gold).tube([[0, 1.1, 0], [0, 2.5, 0]], 0.05, 8); b.tube([[-1.2, 2.3, 0], [0, 2.5, 0], [1.2, 2.42, 0]], 0.035, 8); for (const [x, y] of [[-1.2, 1.55], [1.2, 1.68]]) { rope(b, [x, y + 0.75, 0], [x - 0.28, y, 0], 0, 0.008); rope(b, [x, y + 0.75, 0], [x + 0.28, y, 0], 0, 0.008); b.use(SKIN.gold).at([x, y, 0], null, () => b.lathe([[-0.06, 0.12], [0, 0.32], [0.01, 0.3]], 16)); } b.use(SKIN.linen).box([-0.9, 1.13, 0], 0.5, 0.04, 0.4, 0.005); });
/** A line of washing between two posts. */
export const washing = () =>
  build((b) => {
    const r = rand(31);
    for (const x of [-3.2, 3.2]) b.use(SKIN.wood).tube([[x, 0, 0], [x, 2.5, 0]], 0.05, 6);
    rope(b, [-3.2, 2.4, 0], [3.2, 2.4, 0], 0.22, 0.012);
    for (let i = 0; i < 6; i++) { const x = -2.5 + i * 1, w = 0.3 + r() * 0.14, l = 0.6 + r() * 0.7, y = 2.38 - Math.sin(((x + 3.2) / 6.4) * Math.PI) * 0.22; b.use([SKIN.linen, SKIN.umber, BLUE, SKIN.linen, SKIN.crimson, REED][i]).drape([[x - w, y, 0], [x, y, 0.01], [x + w, y, 0]], [[x - w, y - l, 0.03], [x, y - l - 0.04, 0.05], [x + w, y - l, 0.03]], 5, 0.9); }
  });
/** An oven of clay, its mouth to -z. */
export const oven = () => build((b) => { b.use(LIME).lathe([[-0.4, 1.3], [0.7, 1.25], [0.72, 1.05], [1.3, 0.95], [1.75, 0.6], [1.95, 0.24], [2.5, 0.22]], 16); b.use({ ...SKIN.ember, glow: 2.4 }).box([0, 1, -1.01], 0.62, 0.42, 0.06, 0.05); b.use(tint(LIME, 0.6)).box([0, 1.27, -1.0], 0.9, 0.14, 0.2, 0.03); b.box([0, 0.74, -1.2], 1.1, 0.08, 0.5, 0.02); for (const x of [-0.3, 0, 0.3]) b.use(sk([0.62, 0.38, 0.17], 0.8, 0, KIND.plain)).ball([x, 0.85, -1.22], [0.13, 0.08, 0.17], 8); });
/** Counterweight, frame and a platform on ropes. */
export const ropeLift = () => build((b) => { for (const x of [-1.5, 1.5]) for (const z of [-1.2, 1.2]) b.use(SKIN.wood).box([x, 4.2, z], 0.2, 9, 0.2, 0.03); b.box([0, 8.7, -1.2], 3.4, 0.24, 0.24, 0.03); b.box([0, 8.7, 1.2], 3.4, 0.24, 0.24, 0.03); b.at([0, 8.5, 0], turnX(Math.PI / 2), () => b.lathe([[-0.12, 0.55], [0.12, 0.55]], 16)); b.box([0, 3.4, 0], 2.6, 0.12, 2.2, 0.02); for (const x of [-1.2, 1.2]) rope(b, [x, 3.45, 0], [0, 8.4, 0], 0, 0.03); b.use(BASALT).box([2.1, 6.4, 0], 0.7, 1, 0.7, 0.08); rope(b, [2.1, 6.9, 0], [0.5, 8.7, 0], 0, 0.03); b.use(SKIN.linen).box([-0.4, 3.75, 0.2], 0.9, 0.55, 0.7, 0.1); });
/** A house nobody has finished, its stair in the open. */
export const halfHouse = () => build((b) => { const r = rand(12); b.use(LIME); b.box([0, 1.5, 2.6], 7, 5, 0.4, 0.05); b.box([-3.3, 1.2, 0], 0.4, 4.4, 5, 0.05); b.box([3.3, 0.4, 1.2], 0.4, 2.8, 2.6, 0.05); for (let i = 0; i < 9; i++) b.use(tint(LIME, 0.85)).box([-2.6 + i * 0.42, 0.15 + i * 0.33, 1.9], 0.5, 0.34, 1, 0.02); b.use(SKIN.wood).box([1.9, 3.1, 1.2], 2.6, 0.14, 2.6, 0.02); for (let i = 0; i < 5; i++) b.box([-2.6 + i * 1.3, 4.4, 1.4], 0.12, 0.12, 2.8, 0.02); for (let i = 0; i < 14; i++) b.use(BRICK).box([1 + (i % 4) * 0.42 + r() * 0.06, 0.1 + Math.floor(i / 4) * 0.2, -1.4], 0.4, 0.18, 0.2, 0.02); });
/** A tap over a basin, in a kitchen seen from the street. */
export const tap = () => build((b) => { b.use(COPPER).tube([[0, 1.95, 0.2], [0, 1.28, 0.2], [0, 1.2, 0.1], [0, 1.2, -0.12], [0, 1.1, -0.16]], 0.028, 8); b.use(SKIN.oldGold).box([0, 1.29, 0.06], 0.16, 0.025, 0.03, 0.006); b.use(LIME).box([0, 0.72, 0], 1.3, 0.1, 0.7, 0.03); b.box([0, 0.34, 0.05], 1.1, 0.7, 0.5, 0.03); b.use(PORCELAIN).at([0, 0.77, -0.12], null, () => b.lathe([[0, 0.12], [0.02, 0.13], [0.13, 0.25], [0.14, 0.24], [0.03, 0.11]], 16)); b.use(SKIN.linen).box([0.45, 0.785, -0.1], 0.24, 0.02, 0.3, 0.006); });
/** Two bowls, three: rims touching. */
export const bowls = () => build((b) => { b.use(sk([0.46, 0.28, 0.19], 0.7, 0, KIND.plain)); for (const [x, z] of [[-0.11, 0], [0.11, 0], [0, 0.19]]) b.at([x, 0, z], null, () => b.lathe([[0, 0.05], [0.03, 0.08], [0.08, 0.11], [0.085, 0.102], [0.03, 0.06]], 14)); });

/** A coin of sunlight. */
export const sunCoin = () => build((b) => void b.use(sk([1, 0.86, 0.55], 0.5, 0, KIND.plain, 3.4)).at([0, 0, 0], turnX(Math.PI / 2), () => b.lathe([[0, 0.12], [0.004, 0.11]], 18)));

// ——— neighbourhoods ———
/** Two shelves of rust rock with a hole worn clean through, and a signal mast on top. */
export const shelves = () =>
  build((b) => {
    const r = rand(71);
    cliff(b, r, RED, -78, -13, -14, 15, 0, 26, 7, 3.4);
    cliff(b, r, RED, 13, 74, -14, 13, 2, 24, 7, 3.4);
    // The span over the keyhole.
    b.use(RED).loft(Array.from({ length: 9 }, (_, i) => { const a = Math.PI * (i / 8), x = -Math.cos(a) * 17, y = 9 + Math.sin(a) * 8; return [[x, y + 7.5, 3], [x, y + 7, 17], [x * 0.8, y - 3 + Math.abs(x) * 0.1, 15], [x * 0.78, y - 2.4 + Math.abs(x) * 0.1, 5]] as V3[]; }), { flat: true });
    cliff(b, r, tint(RED, 0.8), -96, -20, -14, 7, -17, 20, 4, 2.6);
    b.use(SKIN.wood).tube([[-40, 14, 10], [-40, 21, 10]], 0.1, 6);
  });
export const signalFlag = () => build((b) => void b.use(SKIN.crimson).drape([[0, 0, 0], [1, 0.02, 0], [2, 0, 0]], [[0, -1.2, 0], [1, -1.25, 0], [2, -1.1, 0]], 5, 0.9));
/** Teshin, seen from its well: terraces of lime plaster round a bowl, reed shades over sunken courts. */
export const teshinBowl = () =>
  build((b) => {
    const r = rand(208);
    for (const [x, y, z, w, h, a] of TESHIN_HOMES) home(b, r, x, y, z, w, h, TESHIN.deep, LIME, a, { lit: 0.35, dome: r() < 0.25, awn: r() < 0.5 ? (r() < 0.4 ? BLUE : REED) : undefined });
  });
/** Homes cut into a face of thin red strata split by three fissures, racks of drying cloth between the doors. */
export const cliffHomes = () =>
  build((b) => {
    const r = rand(90);
    for (const [a, c, z] of [[-62, -33, 2], [-29, -4, 0], [0, 26, 1.5], [31, 60, 3]]) {
      cliff(b, r, RED, a, c, -12, 27, z, 22, 13, 1.1);
      for (let k = 0; k < 7; k++) {
        const x = lerp(a + 4, c - 4, r()),
          y = [1.2, 7.3, 13.2, 19.2][k % 4];
        bx(b, DARK, x, y, z - 1.9, 1.3, 2.3, 1.5);
        bx(b, tint(RED, 1.25), x, y - 0.35, z - 2.7, 4.2, 0.35, 2.2);
        if (r() < 0.6) bx(b, lit(1.4), x + 1.7, y + 1, z - 1.9, 0.5, 0.6, 1.2);
        if (r() < 0.55) for (let q = 0; q < 3; q++) b.use([SKIN.linen, SKIN.crimson, REED][(k + q) % 3]).drape([[x - 1.6 + q * 1.1, y + 2.1, z - 3.5], [x - 0.7 + q * 1.1, y + 2.1, z - 3.5]], [[x - 1.6 + q * 1.1, y + 0.5, z - 3.45], [x - 0.7 + q * 1.1, y + 0.6, z - 3.45]], 3, 0.5);
      }
    }
    for (const [x, y] of [[-31, 8], [-2, 14], [28.5, 8]]) { rope(b, [x - 3, y, -1], [x + 3.5, y + 0.4, -1], 0.8, 0.05); for (let i = 0; i < 6; i++) bx(b, SKIN.wood, x - 2.4 + i, y - 0.55 - Math.sin(((i + 0.6) / 6) * Math.PI) * 0.55, -1, 0.8, 0.07, 1.3); }
    for (let k = 0; k < 16; k++) bx(b, tint(RED, 1.15), -29.5 + k * 0.8, -1 + k * 0.52, -4.2, 0.9, 0.5, 1.7);
  });
/** Across from the toll: chalk alcoves where families eat, one low lamp in each. The lamps are their own model. */
export const ALCOVES = Array.from({ length: 15 }, (_, i) => [-42 + (i % 5) * 19 + (i % 3) * 3, 1.5 + Math.floor(i / 5) * 7.5] as const);
export const gorgeHomes = () =>
  build((b) => {
    const r = rand(44);
    cliff(b, r, CHALK, -58, 58, -14, 26, 0, 22, 8, 1.8);
    for (const [x, y] of ALCOVES) { bx(b, tint(CHALK, 0.42), x, y, -3.2, 5.2, 3, 1.2, 0.92); bx(b, tint(CHALK, 1.05), x, y - 0.5, -4.6, 6.2, 0.5, 2.8); bx(b, SKIN.linen, x - 1.7, y, -4.4, 0.9, 0.5, 0.7); bx(b, SKIN.umber, x + 1.5, y, -4.6, 0.7, 1, 0.6, 0.6); }
  });
export const homeLamp = () => build((b) => void bx(b, lit(3), 0, 0, 0, 0.4, 0.4, 0.4));
/** Low Kiln, the glassworkers' town: chimneys like stacks of plates that don't match. */
export const lowKiln = () =>
  build((b) => {
    const r = rand(515);
    for (let i = 0; i < 34; i++) { const x = (r() - 0.5) * 130, z = r() * 60; home(b, r, x, -3, z, 6 + r() * 5, 6.5 + r() * 4, 6 + r() * 3, r() < 0.3 ? BRICK : LIME, (r() - 0.5) * 0.5, { lit: 0.4, dome: r() < 0.3, awn: r() < 0.3 ? REED : undefined }); }
    for (let i = 0; i < 9; i++) {
      const x = -58 + i * 14 + r() * 6,
        z = 12 + r() * 36,
        n = 6 + Math.floor(r() * 6);
      let y = -2;
      for (let k = 0; k < n; k++) { const w = 3.6 - k * 0.16 + (r() - 0.5) * 1.5, h = 1.6 + r() * 1.3; b.use(tint(k % 2 ? BRICK : CHALK, 0.85 + r() * 0.25)).at([x + (r() - 0.5) * 0.4, y, z], null, () => b.lathe([[0, w * 0.82], [h * 0.75, w * 0.78], [h * 0.8, w], [h, w]], 10, true)); y += h; }
      b.use({ ...SKIN.ember, glow: 1.4 }).at([x, y, z], null, () => b.lathe([[0, 1.3], [0.05, 1.2]], 8));
    }
  });
/** Under the broken bow of a grounded ship: a town stacked in its shadow, lifts, vents and lit windows. */
export const keelTown = () =>
  build((b) => {
    const r = rand(640);
    // The bow, open side toward -z.
    const ribs = Array.from({ length: 12 }, (_, i) => {
      const k = i / 11,
        w = 34 * Math.sin(0.35 + k * 1.05),
        top = 40 + 10 * k,
        z = 46 - k * 58;
      return Array.from({ length: 13 }, (_, j) => { const a = Math.PI * (j / 12); return [Math.cos(a) * w, 4 + Math.sin(a) * top, z] as V3; });
    });
    b.use(tint(SKIN.darkHull, 1.15)).loft(ribs, { open: true, flat: true });
    b.use(tint(SKIN.darkHull, 0.7)).loft(ribs.map((g) => g.map(([x, y, z]) => [x * 0.965, y * 0.965, z] as V3)), { open: true, flat: true });
    for (const i of [1, 4, 7, 10]) b.use(SKIN.iron).tube(ribs[i].map(([x, y, z]) => [x * 0.95, y * 0.95, z] as V3), 0.7, 5);
    // The town: shelves of homes up both sides and across the back.
    for (let j = 0; j < 5; j++) {
      const y = j * 6.4,
        W = 25 - j * 2.4;
      for (let i = 0; i < 6; i++) { home(b, r, -W, y, 38 - i * 7.4, 6.6, 5.6 + r(), 7, r() < 0.4 ? tint(SKIN.hull, 0.95) : LIME, -Math.PI / 2 , { lit: 0.6, shut: true, awn: r() < 0.3 ? SKIN.crimson : undefined }); home(b, r, W, y, 38 - i * 7.4, 6.6, 5.6 + r(), 7, r() < 0.4 ? tint(SKIN.hull, 0.95) : LIME, Math.PI / 2, { lit: 0.6, shut: true, rail: r() < 0.4 ? SKIN.wood : undefined }); }
      for (let i = 0; i < 5; i++) home(b, r, -16 + i * 8, y, 40, 7.6, 5.6 + r(), 7, LIME, 0, { lit: 0.65, shut: true });
    }
    for (const [x, z] of [[-9, 14], [10, 22]]) { b.use(SKIN.iron); for (const s of [-1, 1]) b.tube([[x + s * 1.4, 0, z], [x + s * 1.4, 34, z]], 0.12, 5); b.use(SKIN.wood).box([x, 12 + (x > 0 ? 9 : 0), z], 2.6, 0.2, 2.4, 0.03); rope(b, [x, 12, z], [x, 36, z], 0, 0.05); }
    bx(b, tint(SKIN.sandstone, 0.8), 0, -3, 14, 62, 3, 66);
    for (let i = 0; i < 5; i++) rope(b, [-19 + i, 11 + i * 4, 6 + i * 6], [19 - i, 12 + i * 4, 9 + i * 6], 1.6, 0.05);
  });
/** The city's roof of ships from a long way off: keels over a bowl of cliffs, and hundreds of windows. */
export const farWindows = () => build((b) => { const r = rand(99); for (let i = 0; i < 420; i++) { const a = (r() - 0.5) * 2.4, y = 6 + r() * r() * 88, R = 438 - y * 0.6; b.use(lit(2.4)).at([Math.sin(a) * R, y, Math.cos(a) * R * 0.9], turnY(a), () => b.quad([-1.1, 0, 0], [1.1, 0, 0], [1.1, 2.6, 0], [-1.1, 2.6, 0], [0, 0, 1])); } });
/** Undercuts in black rock, windows stopped with round pads of wool. The pads are their own model. */
export const PADS = Array.from({ length: 12 }, (_, i) => [-26 + (i % 6) * 10.2 + (i > 5 ? 4 : 0), i > 5 ? 9.2 : 3] as const);
export const surveyHamlet = () => build((b) => { const r = rand(17); cliff(b, r, BASALT, -36, 38, -10, 16, 0, 16, 6, 2.2); for (const [x, y] of PADS) { bx(b, tint(BASALT, 1.6), x, y - 1.6, -3.6, 5.6, 0.4, 2.6); bx(b, lit(1.5), x, y - 0.55, -2.95, 1.1, 1.1, 0.8); bx(b, DARK, x + 1.9, y - 1.2, -2.95, 0.95, 2.1, 0.9); } for (const x of [-12, 9]) rope(b, [x, 9, -3], [x + 3, 25, -26], 0.3, 0.05); });
export const woolPad = () => build((b) => { b.use(sk([0.74, 0.68, 0.58], 1, 0, KIND.cloth)); b.at([0, 0, 0], turnX(Math.PI / 2), () => b.lathe([[-0.14, 0.62], [0, 0.8], [0.14, 0.62]], 12)); });
/** The cistern's ceiling: a street of kitchens hung upside down from riveted ribs, its floors toward you. */
export const underStreet = () =>
  build((b) => {
    const r = rand(33);
    for (let i = 0; i < 9; i++) { const z = -34 + i * 8.5; b.use(tint(SKIN.iron, 0.8)).box([0, 0.5, z], 52, 1, 0.7, 0.05); if (i < 8) for (let k = 0; k < 6; k++) { const x = -22 + k * 8.8; if (r() < 0.25) continue; bx(b, tint(r() < 0.5 ? BRICK : SKIN.hull, 0.8), x, -1.5 - r() * 1.5, z + 4.2, 6.8, 3.2, 6); bx(b, r() < 0.55 ? lit(0.35) : DARK, x, -2.2 - r(), z + 1.3, 1.6, 0.7, 0.12); b.use(SKIN.iron).tube([[x + 2, -1.4, z + 3], [x + 2, -3.6 - r(), z + 3]], 0.09, 5); } }
  });
/** A collar of fired clay for a pipe, with a stamp raised on it: hand, stalk, fish. */
const collar = (stamp: number) =>
  build((b) => {
    b.use(sk([0.62, 0.32, 0.2], 0.75, 0, KIND.plain)).lathe([[-0.42, 0.36], [-0.38, 0.42], [0.38, 0.42], [0.42, 0.36]], 18);
    b.use(SKIN.ivory);
    const z = -0.425;
    if (stamp === 0) { b.box([0, -0.08, z], 0.2, 0.2, 0.03, 0.02); for (let i = 0; i < 4; i++) b.box([-0.075 + i * 0.05, 0.12, z], 0.034, 0.2, 0.03, 0.012); b.box([0.14, -0.04, z], 0.05, 0.16, 0.03, 0.012, turnZ(-0.6)); }
    else if (stamp === 1) { b.box([0, -0.02, z], 0.025, 0.5, 0.03, 0.008); for (let i = 0; i < 4; i++) for (const s of [-1, 1]) b.at([s * 0.06, 0.02 + i * 0.08, z], turnZ(-s * 0.7), () => b.ball([0, 0, 0], [0.028, 0.06, 0.02], 8)); }
    else { b.ball([-0.03, 0, z], [0.17, 0.085, 0.02], 12); b.tri([0.11, 0, z - 0.015], [0.24, 0.1, z - 0.015], [0.24, -0.1, z - 0.015], [0, 0, -1], [0, 0, -1], [0, 0, -1]); b.use(DARK).ball([-0.12, 0.02, z - 0.018], 0.014, 6); }
  });
export const collarHand = () => collar(0);
export const collarGrain = () => collar(1);
export const collarFish = () => collar(2);
/** Spindle Row: a line of houses on a cliff, each with a beam and a rope for its water. */
export const SPINDLES = Array.from({ length: 9 }, (_, i) => [-36 + i * 9, 15 + (i % 3) * 1.6] as const);
export const spindleRow = () =>
  build((b) => {
    const r = rand(81);
    cliff(b, r, SHALE, -48, 48, -16, 9, 0, 20, 9, 1.6, true);
    for (const [a, c] of [[-74, -46], [46, 78]]) cliff(b, r, SHALE, a, c, -16, 13, 1, 24, 9, 1.8);
    cliff(b, r, CHALK, -48, 48, 9, 12, 1.5, 18, 1, 1, true);
    SPINDLES.forEach(([x, y], i) => {
      home(b, r, x, 12, 5, 7.4, y - 9, 7, i % 3 === 1 ? BRICK : LIME, 0, { lit: 0.5, shut: true, sill: SKIN.wood, dome: i % 4 === 2 });
      b.use(SKIN.wood).box([x + 2, y - 0.5, -0.4], 0.18, 0.18, 5, 0.03);
      b.at([x + 2, y - 0.7, -2.7], turnZ(Math.PI / 2), () => b.lathe([[-0.06, 0.24], [0.06, 0.24]], 12));
      // One family has made one long rope of three short ones.
      if (i === 4) for (const [h, s] of [[9, SKIN.crimson], [4, { ...BLUE, c: [0.2, 0.5, 0.75] as V3 }]] as const) b.use(s).ball([x + 2, h, -2.75], 0.17, 8);
    });
  });
/** Brick registries packed into the drains at a fortress's foot, and the measuring marks up its wall. */
export const registries = () =>
  build((b) => {
    const r = rand(27);
    // One block, no joints: shoulders stepping back from a prow, and higher than there is any need for.
    const mass = sk([0.075, 0.07, 0.078], 0.55, 0.1, KIND.rock),
      prow = (w: number, h: number, z: number, d: number, k: number, x = 0): void => { const ring = (y: number, m: number): V3[] => [[x + w * m, y, z + d], [x - w * m, y, z + d], [x - w * m, y, z + d * 0.24], [x - w * m * 0.3, y, z + (1 - m) * 9], [x + w * m * 0.3, y, z + (1 - m) * 9], [x + w * m, y, z + d * 0.24]]; b.use(mass).loft([ring(-12, 1), ring(h * 0.62, lerp(1, k, 0.5)), ring(h, k)], { flat: true }); };
    prow(66, 62, 11, 46, 0.76);
    prow(62, 34, 20, 40, 0.8, -84);
    prow(62, 28, 20, 40, 0.8, 88);
    prow(30, 84, 30, 26, 0.72, 8);
    for (let i = 0; i < 24; i++) bx(b, SKIN.ivory, 0, 2 + i * 2.4, 10.8 + ((i * 2.4 + 14) / 62) * 1.7, i % 5 ? 0.9 : 2, 0.14, 0.3);
    for (let i = 0; i < 26; i++) { const x = -68 + (i % 13) * 11 + r() * 3; home(b, r, x, i > 12 ? 7.5 : -4, 5.5 - (i > 12 ? 0 : 4.5), 5.5 + r() * 4, 7 + r() * 5, 6, BRICK, 0, { lit: 0.4, rail: r() < 0.5 ? SKIN.iron : undefined, shut: r() < 0.4 }); }
  });
/** Glass along a ship's side with a galley behind it. Its three lamps are their own models. */
export const galley = () => build((b) => { b.use(SKIN.darkHull).box([0, 0, 1.4], 15, 0.4, 3.2, 0.05); b.box([0, 3.1, 1.4], 15, 0.4, 3.2, 0.05); b.box([0, 1.5, 3], 15, 3, 0.3, 0.05); for (let i = 0; i <= 5; i++) b.use(SKIN.gold).box([-7.4 + i * 2.96, 1.55, 0], 0.16, 3, 0.2, 0.03); for (let i = 0; i < 4; i++) { b.use(SKIN.steel).box([-5.4 + i * 3.6, 0.65, 2.3], 2.6, 0.9, 0.8, 0.04); b.use(COPPER).at([-5.4 + i * 3.6, 1.12, 2.3], null, () => b.lathe([[0, 0.28], [0.3, 0.3], [0.31, 0.26]], 12)); } });
export const galleyLamp = () => build((b) => void b.use(lit(4)).box([0, 0, 0], 3.4, 0.12, 0.3, 0.03));
export const galleyAmber = () => build((b) => void b.use({ ...SKIN.ember, glow: 1.1 }).box([0, 0, 0], 3.4, 0.12, 0.3, 0.03));
/** A crater's rim with a town down the inside of it, copper cages of washing hung out to dry. */
export const rimTown = () =>
  build((b) => {
    const r = rand(303);
    for (let i = 0; i < 40; i++) { const x = (i - 20) * 5.6; b.use(tint(BASALT, 0.75 + r() * 0.5)).at([x, -20, 8 + Math.abs(i - 20) * 0.25], null, () => b.lathe([[0, 3.4], [66 + r() * 14, 3.2]], 6, true)); }
    for (let i = 0; i < 46; i++) { const x = (r() - 0.5) * 190, y = 4 + r() * 44; home(b, r, x, y, 3 + Math.abs(x) * 0.02, 5 + r() * 3, 4 + r() * 3.4, 4.5, r() < 0.5 ? tint(BRICK, 0.7) : tint(SKIN.iron, 0.9), 0, { door: false, lit: 0.55, shut: true, rail: r() < 0.35 ? SKIN.iron : undefined }); if (r() < 0.4) b.use(COPPER).at([x + 3, y + 1, -0.6], null, () => b.lathe([[0, 0.8], [1.6, 0.8]], 8, true, false)), rope(b, [x + 3, y + 2.6, -0.6], [x + 3, y + 5, 0.5], 0, 0.04); }
    for (const [x, y] of [[-60, 26], [10, 36], [58, 22]]) { b.use(SKIN.iron).box([x, y, -2.4], 30, 0.3, 2, 0.04); for (let i = 0; i < 9; i++) bx(b, SKIN.iron, x - 14 + i * 3.5, y + 0.1, -3.3, 0.1, 1.1, 0.1); }
  });
/** A street whose roofs are all that is left above the sea: beds for railings, boats on the chimney pots. */
export const roofStreet = () =>
  build((b) => {
    const r = rand(55);
    for (let i = 0; i < 18; i++) {
      const x = -52 + (i % 9) * 13 + r() * 3,
        z = i > 8 ? 15 : 0,
        top = 2.6 + r() * 1.3;
      home(b, r, x, top - 12.5, z, 9 + r() * 2, 12.5, 9, CHALK, i > 8 ? Math.PI : 0, { lit: 0.12 });
      for (let k = 0; k < 7; k++) bx(b, SKIN.iron, x - 4 + k * 1.35, top, z - 4.3, 0.06, 0.95, 0.06);
      bx(b, SKIN.iron, x, top + 0.9, z - 4.3, 8.6, 0.07, 0.08);
      bx(b, CHALK, x + 2.6, top, z + 1.6, 0.9, 1.8, 0.9);
      if (r() < 0.55) b.use(r() < 0.5 ? SKIN.crimson : REED).quad([x - 3.4, top + 2.2, z - 2.5], [x + 0.6, top + 2.2, z - 2.5], [x + 0.6, top + 1.9, z + 1.6], [x - 3.4, top + 1.9, z + 1.6], [0, 1, 0]);
      if (r() < 0.5) { b.use(SKIN.wood).at([x - 5.8, 0.15, z - 5.4], turnY(r()), () => b.loft([[-2, 0.05], [-1, 0.7], [0, 0.85], [1, 0.7], [2, 0.05]].map(([l, w]) => [[-w, 0.45, l], [0, -0.1, l], [w, 0.45, l]] as V3[]), { open: true })); rope(b, [x - 5.4, 0.6, z - 5.4], [x + 2.6, top + 1.4, z + 1.6], 0.7, 0.03); }
    }
    for (let i = 0; i < 6; i++) bx(b, SKIN.wood, -45 + i * 17, 2.7, 6.5, 1.2, 0.12, 8);
  });
/** One street's windows, lit from inside, under the water. */
export const drownedLights = () => build((b) => { const r = rand(6); for (let i = 0; i < 16; i++) bx(b, sk([0.75, 0.9, 0.6], 0.5, 0, KIND.plain, 3), -22 + i * 3 + r(), r() * 2.2, r() * 2, 0.8, 1.1, 0.12); });
/** Far across black water: houses on stilts, a lamp behind each curtain. The curtains are drawn one by one. */
export const stiltHouses = () => build((b) => { const r = rand(77); for (let i = 0; i < 7; i++) { const x = -39 + i * 13, y = 4 + r() * 3; for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) b.use(tint(SKIN.wood, 0.5)).tube([[x + dx * 1.3, -4, dz * 1.2], [x + dx, y, dz]], 0.16, 5); home(b, r, x, y, 0, 5.4, 3.6, 5, tint(SKIN.wood, 0.55), 0, { door: false, lit: 0 }); b.use(SLATE).loft([[[x - 3.3, y + 3.5, -3], [x + 3.3, y + 3.5, -3], [x + 3.3, y + 3.5, 3], [x - 3.3, y + 3.5, 3]], [[x - 0.3, y + 5.6, -2.4], [x + 0.3, y + 5.6, -2.4], [x + 0.3, y + 5.6, 2.4], [x - 0.3, y + 5.6, 2.4]]], { flat: true }); } });
export const curtainLamp = () => build((b) => void bx(b, lit(2.6), 0, 0, 0, 1.5, 1.3, 0.1));
/** Roots like the ribs of a cupped hand, and folded green slate behind. */
export const orchard = () => build((b) => { const r = rand(8); cliff(b, r, SLATE, -70, 70, -6, 30, 0, 20, 9, 4); for (let i = 0; i < 9; i++) { const x = -56 + i * 14, h = 9 + r() * 6; b.use(tint(SKIN.wood, 0.4)).tube([[x, -4, -9], [x + 1, 2, -9.5], [x + (r() - 0.5) * 4, h, -10 + r() * 3]], (k) => 0.9 - 0.7 * k, 7); for (let k = 0; k < 5; k++) { const a = k * 1.26 + r(); b.tube([[x, 1.4, -9], [x + Math.cos(a) * 2.6, 2.1, -9 + Math.sin(a) * 2.6], [x + Math.cos(a) * 4.6, -2, -9 + Math.sin(a) * 4.6]], (q) => 0.4 - 0.28 * q, 5); b.tube([[x, h - 2, -9.6], [x + Math.cos(a) * 3.4, h + 1.4, -9.6 + Math.sin(a) * 3]], (q) => 0.24 - 0.18 * q, 5); } } });
/** A quarry of galleries round the fighting pit: kitchens welded to the walls, an inclined lift. */
export const galleries = () =>
  build((b) => {
    const r = rand(1000);
    for (let j = 0; j < 4; j++) {
      const R = 46 + j * 13,
        y = 3 + j * 8.5,
        n = 26 + j * 4,
        seg = (k: number, rr: number, yy: number): V3 => [Math.sin((k / n) * Math.PI * 2) * rr, yy, Math.cos((k / n) * Math.PI * 2) * rr];
      b.use(tint(SHALE, 0.75 + j * 0.08));
      for (let k = 0; k < n; k++) { const m = seg(k + 0.5, -1, 0); b.quad(seg(k, R, y - 9), seg(k + 1, R, y - 9), seg(k + 1, R, y), seg(k, R, y), [m[0], 0, m[2]]); b.quad(seg(k, R, y), seg(k + 1, R, y), seg(k + 1, R + 13, y), seg(k, R + 13, y), [0, 1, 0]); }
      for (let k = 0; k < n; k++) if (r() < 0.5) { const [x, , z] = seg(k + r(), R + 9.4, 0); home(b, r, x, y, z, 5 + r() * 3, 3.4 + r() * 2.2, 5, [LIME, BRICK, tint(SKIN.charcoal, 1.3), SKIN.hull][j], Math.atan2(x, z), { lit: 0.6, awn: r() < 0.3 ? [SKIN.linen, SKIN.crimson, SKIN.charcoal, REED][j] : undefined }); }
      // Who stands along the edge: only shapes, in the colours of their trade.
      for (let k = 0; k < n * 3; k++) if (r() < 0.7) { const [x, , z] = seg(k / 3, R + 1.2, 0); b.use(tint([SKIN.linen, SKIN.umber, SKIN.charcoal, SKIN.ivory][j], 0.7 + r() * 0.4)).at([x, y, z], null, () => b.lathe([[0, 0.24], [1.15 + r() * 0.2, 0.2], [1.3, 0.1], [1.4, 0.13], [1.62, 0.02]], 6, false, false)); }
    }
    b.use(SKIN.iron); for (const s of [-1.6, 1.6]) b.tube([[44, -1, s], [92, 33, s]], 0.22, 5); b.box([68, 18.4, 0], 5, 3.4, 4.4, 0.1, turnZ(0.62));
  });
/** Half of somewhere people lived: a tiled bathroom, the other half of its mirror, brass rings, a dead corridor. */
export const brokenRooms = () =>
  build((b) => {
    const r = rand(18);
    b.at([-24, 6, -8], qmul(turnY(0.5), turnZ(0.16)), () => { bx(b, tint(BASALT, 1.5), 0, -3, 0, 9, 3, 7, 1.15); for (let i = 0; i < 6; i++) for (let k = 0; k < 4; k++) bx(b, (i + k) % 2 ? PORCELAIN : sk([0.42, 0.5, 0.52], 0.3, 0, KIND.plain), -3.2 + i * 1.2, 0.2 + k * 0.7, 2.9, 1.14, 0.66, 0.1); b.use(PORCELAIN).at([1.8, 0, 1.6], null, () => b.lathe([[0, 0.7, 0.45], [0.5, 0.95, 0.6], [0.52, 0.86, 0.52], [0.1, 0.6, 0.36]], 16)); b.use(SKIN.steel).box([-1.6, 1.7, 2.8], 1.1, 1.5, 0.04, 0.01); });
    b.at([-14, 9, -20], qmul(turnY(-2.4), turnZ(-0.3)), () => { bx(b, tint(BASALT, 1.4), 0, -2, 0, 5, 2, 4, 1.2); b.use(SKIN.steel).box([0, 1.4, 1.2], 1.1, 1.5, 0.04, 0.01); bx(b, PORCELAIN, 0, 0, 1.3, 3, 2.6, 0.08); });
    for (const [R, x, y, z, t] of [[26, 34, 20, -70, 0.5], [19, 30, 18, -66, 1.1], [12, 27, 17, -62, 0.1]]) b.use(SKIN.oldGold).at([x, y, z], qmul(turnY(t), turnX(0.4)), () => b.tube(Array.from({ length: 22 }, (_, i) => { const a = (i / 21) * 5.1; return [Math.cos(a) * R, Math.sin(a) * R, 0] as V3; }), 0.7, 6));
    for (let i = 0; i < 16; i++) b.use(tint(BASALT, 0.9 + r() * 0.7)).at([(r() - 0.5) * 130, -14 + r() * 40, -40 - r() * 80], qmul(turnY(r() * 6), turnZ(r() * 2)), () => b.ball([0, 0, 0], [1.5 + r() * 4, 1 + r() * 2.4, 1.5 + r() * 3], 6));
  });
/** A bank of household receivers. Each picture clears by itself, so the pictures are their own model. */
export const receivers = () => build((b) => { b.use(SKIN.iron).box([0, 1, 0.25], 4.4, 2.2, 0.4, 0.04); for (let i = 0; i < 12; i++) b.use(tint([SKIN.wood, SKIN.hull, BRICK][i % 3], 0.8)).box([-1.6 + (i % 4) * 1.06, 0.42 + Math.floor(i / 4) * 0.68, 0], 0.94, 0.6, 0.3, 0.04); });
export const receiverOn = () => build((b) => void b.use({ ...SKIN.sea, glow: 2.2 }).box([0, 0, 0], 0.72, 0.42, 0.02, 0.01));
export const receiverOff = () => build((b) => void b.use(sk([0.2, 0.2, 0.21], 0.6, 0, KIND.plain, 0.4)).box([0, 0, 0], 0.72, 0.42, 0.02, 0.01));
/** Under the gold: patched brick, scaffold homes and allotments on the roofs, a causeway over it all. */
export const lowerQuarter = () =>
  build((b) => {
    const r = rand(118);
    for (let j = 0; j < 6; j++) for (let i = 0; i < 12; i++) { const x = -66 + i * 11.6 + (j % 2) * 5, y = -30 + j * 7.4; home(b, r, x, y, 14 + j * 7, 8 + r() * 3, 7 + r() * 3, 8, [BRICK, LIME, tint(SKIN.wood, 0.9), tint(BRICK, 0.8)][Math.floor(r() * 4)], 0, { lit: 0.55, rail: r() < 0.4 ? SKIN.wood : undefined, awn: r() < 0.25 ? REED : undefined }); if (r() < 0.3) bx(b, sk([0.24, 0.36, 0.14], 1, 0, KIND.cloth), x, y + 9.6, 14 + j * 7, 5, 0.5, 5); }
    // The rich side: one smooth face of gold with thousands of narrow windows.
    bx(b, tint(SKIN.oldGold, 0.95), 0, 14, 66, 170, 90, 16, 0.98);
    for (let i = 0; i < 260; i++) bx(b, i % 5 ? DARK : lit(1.2), -80 + (i % 52) * 3.1, 24 + Math.floor(i / 52) * 15, 57.2 + Math.floor(i / 52) * 0.15, 0.7, 8, 0.5);
    for (const [y, z] of [[24, 4], [6, -8]]) { b.use(HONEY).box([0, y, z], 168, 2.4, 7, 0.3); for (let i = 0; i < 9; i++) { bx(b, HONEY, -76 + i * 19, y - 34, z, 3.4, 33, 3.4, 0.8); } }
  });
/** A side gate held open by a hinge leaf with six holes. */
export const sideGate = () => build((b) => { for (const x of [-1.7, 1.7]) b.use(BRICK).box([x, 1.8, 0], 0.7, 3.6, 0.7, 0.05); b.box([0, 3.7, 0], 4.2, 0.5, 0.8, 0.06); b.use(SKIN.iron).at([-1.35, 0, 0.1], turnY(-1.9), () => { b.box([0.8, 1.6, 0], 1.6, 3, 0.09, 0.02); for (let i = 0; i < 4; i++) b.box([0.3 + i * 0.34, 1.6, -0.06], 0.06, 2.9, 0.06, 0.01); }); for (const y of [0.7, 2.5]) b.use(tint(SKIN.steel, 1.2)).box([-1.33, y, -0.05], 0.3, 0.34, 0.05, 0.01); });
/** The Pale Heron's mark, stamped in brass: a wading bird in a ring. */
export const heronMark = () => build((b) => { b.use(SKIN.gold).at([0, 0, 0], turnX(Math.PI / 2), () => b.lathe([[-0.01, 0.16], [0.01, 0.16]], 24)); b.use(DARK).tube([[-0.06, -0.09, -0.014], [-0.02, 0, -0.014], [0.03, 0.03, -0.014], [0.02, 0.09, -0.014], [0.09, 0.075, -0.014]], 0.009, 5); });

// ——— small things a picture is built on ———
export const strap = () => build((b) => { b.use(tint(SKIN.linen, 0.7)).drape([[-0.05, 0, 0], [0, 0, 0.004], [0.05, 0, 0]], [[-0.06, -1.1, 0.1], [0, -1.16, 0.12], [0.05, -1.08, 0.1]], 8, 1); b.use(SKIN.iron).box([0, -1.12, 0.11], 0.13, 0.07, 0.02, 0.006); });
export const woolStrip = () => build((b) => void b.use(sk([0.74, 0.68, 0.58], 1, 0, KIND.cloth)).drape([[-0.08, 0, 0], [0, 0, 0.01], [0.08, 0, 0]], [[-0.09, -0.9, 0.01], [0, -0.96, 0.02], [0.07, -0.88, 0.01]], 7, 0.12));
/** Two walls, a floor and a lamp: enough of a kitchen to look into. Open toward -z. */
export const nook = () => build((b) => { b.use(tint(SKIN.hull, 0.8)).box([0, -0.06, 0], 4.4, 0.12, 4, 0.02); b.use(LIME).box([0, 1.5, 1.9], 4.4, 3, 0.2, 0.03); b.box([-2.15, 1.5, 0], 0.2, 3, 4, 0.03); b.box([2.15, 1.5, 0.5], 0.2, 3, 3, 0.03); b.use(tint(SKIN.hull, 0.6)).box([0, 3.05, 0], 4.5, 0.14, 4.1, 0.02); b.use(SKIN.wood).box([-1.2, 1.7, 1.7], 1.4, 0.05, 0.3, 0.01); for (let i = 0; i < 4; i++) cupAt(b, -1.7 + i * 0.3, 1.73, 1.68, i % 2 > 0); b.use(lit(3)).at([1.2, 2.2, 1.2], null, () => b.lathe([[0, 0.05], [0.05, 0.09], [0.16, 0.08], [0.2, 0.03]], 10)); b.use(SKIN.iron).tube([[1.2, 2.4, 1.2], [1.2, 3, 1.2]], 0.012, 5); b.use(SKIN.umber).box([-1.7, 0.45, -0.6], 0.7, 0.9, 1.6, 0.08); });
export const doorFrame = () => build((b) => { for (const x of [-0.75, 0.75]) b.use(LIME).box([x, 1.2, 0], 0.3, 2.4, 0.5, 0.04); b.box([0, 2.5, 0], 1.9, 0.3, 0.55, 0.05); });
export const littleFish = () => build((b) => { b.use(sk([0.75, 0.62, 0.35], 0.3, 0.5, KIND.plain)).ball([0, 0, 0], [0.035, 0.06, 0.16], 10); b.tri([0, 0, 0.13], [0, 0.07, 0.24], [0, -0.07, 0.24]); b.tri([0, 0, 0.13], [0, 0.07, 0.24], [0, -0.07, 0.24], [1, 0, 0], [1, 0, 0], [1, 0, 0]); b.tri([0, 0.05, -0.04], [0, 0.12, 0.05], [0, 0.05, 0.07], [1, 0, 0], [1, 0, 0], [1, 0, 0]); });
export const moth = () => build((b) => { b.use(sk([0.8, 0.74, 0.6], 0.9, 0, KIND.cloth)); for (const s of [-1, 1]) b.quad([0, 0, -0.02], [s * 0.05, 0.02, -0.04], [s * 0.045, 0.02, 0.03], [0, 0, 0.02], [0, 1, 0]); b.use(SKIN.umber).ball([0, 0, 0], [0.007, 0.007, 0.022], 6); });
export const axlePin = () => build((b) => { b.use(tint(SKIN.steel, 1.4)).at([0, 0, 0], turnZ(1.3), () => b.lathe([[-0.16, 0.035], [-0.13, 0.05], [-0.1, 0.05], [-0.095, 0.024], [0.14, 0.022], [0.16, 0.012]], 14)); });
export const sheet = () => build((b) => { b.use(SKIN.linen).box([0, 0, 0], 0.5, 0.66, 0.004, 0.001); b.use(DARK); for (let i = 0; i < 9; i++) b.box([-0.04 - (i % 3) * 0.02, 0.24 - i * 0.05, -0.0035], 0.34 - (i % 4) * 0.05, 0.009, 0.001, 0.0003); b.use(SKIN.crimson).tube([[-0.16, -0.24, -0.006], [-0.05, -0.12, -0.006], [0.1, -0.2, -0.006], [0.18, 0.02, -0.006]], 0.005, 4); });
/** A flat-topped mesa, ochre in bands. */
export const mesa = () => build((b) => { const r = rand(64), n = 13, ring = (R: number, y: number): V3[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; const k = R * (0.86 + 0.28 * Math.abs(Math.sin(i * 2.3 + 1))); return [Math.cos(a) * k * 1.4, y, Math.sin(a) * k] as V3; }); const lv: [number, number][] = [[44, -12], [36, 4], [32, 6], [31, 17], [28, 18.5], [27.4, 30], [25.6, 31]]; for (let i = 0; i + 1 < lv.length; i++) b.use(tint(OCHRE, 0.82 + (i % 2) * 0.22 + r() * 0.06)).loft([ring(...lv[i]), ring(...lv[i + 1])], { flat: true, caps: [false, i === lv.length - 2] }); });
/** Hands have worn the seam of a door, reaching for it from the inside. */
export const handMarks = () => build((b) => { b.use(tint(SKIN.oldGold, 0.42)); for (const [x, y, t] of [[-0.42, 1.35, 0.2], [0.3, 1.5, -0.15], [-0.1, 1.12, 0.05], [0.62, 1.2, -0.3], [-0.78, 1.55, 0.3], [0.1, 0.72, 0.1], [-0.35, 0.66, -0.1]] as const) b.at([x, y, 0], turnZ(t), () => { b.ball([0, 0, 0], [0.045, 0.05, 0.006], 10); for (let i = 0; i < 4; i++) b.ball([-0.033 + i * 0.022, 0.08 + (i % 3) * 0.006, 0], [0.009, 0.04, 0.005], 6); b.at([0.05, 0.01, 0], turnZ(-0.7), () => b.ball([0, 0.02, 0], [0.01, 0.034, 0.005], 6)); }); });
/** The practice ring's teaching rail, with three grooves cut in it, and a wooden sword leaning. */
export const teachRail = () => build((b) => { b.use(SKIN.sandstone).box([0, 0.45, 0], 3.4, 0.9, 0.4, 0.05); b.use(DARK); b.box([-1, 0.5, -0.203], 0.6, 0.03, 0.008, 0.002); b.box([0, 0.5, -0.203], 0.03, 0.6, 0.008, 0.002); b.at([1, 0.5, -0.203], turnZ(-Math.PI / 4), () => b.box([0, 0, 0], 0.7, 0.03, 0.008, 0.002)); b.use(SKIN.wood).tube([[1.5, 0, -0.4], [1.42, 1.1, -0.24]], 0.02, 6); });
/** A windbreak of white sailcloth between three posts. */
export const sailcloth = () => build((b) => { b.use(SKIN.wood); for (const x of [-4, 0, 4]) b.tube([[x, -1, 0], [x, 2.7, 0]], 0.07, 6); b.use(sk([0.86, 0.82, 0.74], 0.95, 0, KIND.cloth)).drape(Array.from({ length: 13 }, (_, i) => [-4 + (i / 12) * 8, 2.5 - 0.12 * Math.abs(Math.sin((i / 12) * Math.PI * 2)), 0] as V3), Array.from({ length: 13 }, (_, i) => [-4 + (i / 12) * 8, 0.3, 0.1] as V3), 6, 0.5); });
/** A bowl of water on a block, a wooden sword laid beside it. */
export const waterBowl = () => build((b) => { b.use(SKIN.sandstone).box([0, 0.3, 0], 0.8, 0.6, 0.8, 0.05); b.use(sk([0.46, 0.28, 0.19], 0.7, 0, KIND.plain)).at([0, 0.6, 0], null, () => b.lathe([[0, 0.12], [0.04, 0.18], [0.14, 0.26], [0.15, 0.245], [0.05, 0.16]], 20)); b.use(SKIN.water).at([0, 0.72, 0], null, () => b.lathe([[0, 0.23], [0.002, 0.01]], 20, false, false)); });
export const woodSword = () => build((b) => void b.use(SKIN.wood).tube([[0, 0, 0], [0, 0.28, 0], [0.01, 0.7, 0], [0.04, 1.02, 0]], (k) => 0.019 - 0.006 * k, 7));

// ——— what the story leaves lying about ———
/** The courier's empty seat: one harness hanging, the other done up round a parcel. */
export const emptySeat = () =>
  build((b) => {
    b.use(SKIN.leather).box([0, 0.46, 0], 0.56, 0.12, 0.52, 0.04).box([0, 0.86, 0.26], 0.56, 0.86, 0.1, 0.04);
    b.use(SKIN.iron).box([0, 0.2, 0], 0.3, 0.4, 0.3, 0.02);
    b.use(SKIN.linen).box([0, 0.66, 0.02], 0.32, 0.28, 0.24, 0.05);
    b.use(tint(SKIN.leather, 0.6)).box([0, 0.66, -0.105], 0.06, 0.29, 0.012, 0.003).box([0, 0.7, -0.106], 0.33, 0.05, 0.012, 0.003);
    b.tube([[-0.24, 1.2, 0.2], [-0.27, 0.9, 0.08], [-0.33, 0.62, -0.04], [-0.31, 0.42, -0.1]], 0.02, 5);
  });
export const nameplate = () => build((b) => { b.use(SKIN.oldGold).box([0, 0, 0], 0.17, 0.05, 0.008, 0.003); b.use(DARK); for (let i = 0; i < 5; i++) b.box([-0.055 + i * 0.026, 0, -0.0045], 0.014, 0.018, 0.001, 0.0003); });
/** A strip of the blue cloth from Teshin, tied round an arm. */
export const armCloth = () => build((b) => { b.use(BLUE).lathe([[-0.035, 0.074], [0, 0.08], [0.035, 0.074]], 12, false, true); b.drape([[-0.02, -0.02, -0.078], [0.01, -0.02, -0.08], [0.04, -0.02, -0.076]], [[-0.03, -0.24, -0.1], [0.01, -0.27, -0.1], [0.04, -0.22, -0.09]], 4, 0.6); });
/** One of the three wires over the canyon that Nahl's street raced home by. */
export const wire = () => build((b) => void b.use(sk([0.5, 0.48, 0.46], 0.4, 0.7, KIND.plain)).tube(Array.from({ length: 25 }, (_, i) => { const k = i / 24; return [-70 + 140 * k, -7 * Math.sin(k * Math.PI), 0] as V3; }), 0.05, 4));
/** A grate up to somebody's kitchen: bars, a lit wall, a basin. */
export const grate = () =>
  build((b) => {
    b.use(tint(SKIN.sandstone, 0.7)).box([0, 0, 0.1], 1.5, 1.1, 0.12, 0.02);
    b.use(lit(0.5)).box([0, 0.02, 0.03], 1.24, 0.84, 0.02, 0.004);
    b.use(DARK).box([0, -0.27, 0], 0.62, 0.14, 0.05, 0.01).box([0.36, 0.2, 0.01], 0.05, 0.3, 0.03, 0.006).box([0.27, 0.33, 0.01], 0.2, 0.04, 0.03, 0.006);
    b.use(SKIN.iron);
    for (let i = 0; i < 7; i++) b.box([-0.54 + i * 0.18, 0.02, -0.05], 0.025, 0.9, 0.025, 0.004);
  });
/** Water falling into that basin. */
export const stream = () => build((b) => void b.use(sk([0.6, 0.82, 0.86], 0.1, 0.1, KIND.plain, 0.7)).tube([[0.18, 0.31, 0], [0.18, 0.05, 0], [0.18, -0.2, 0]], 0.022, 6));
export const wetRag = () => build((b) => void b.use(SKIN.linen).drape([[-0.4, 0.38, -0.01], [-0.26, 0.375, -0.01], [-0.12, 0.38, -0.01]], [[-0.4, 0.02, -0.02], [-0.26, -0.02, -0.02], [-0.12, 0.03, -0.02]], 4, 0.6));
/** The key that shut the doors. */
export const oldKey = () => build((b) => { b.use(SKIN.oldGold).tube([[0, 0.012, 0], [0, 0.012, 0.2]], 0.011, 7); b.tube(Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return [Math.sin(a) * 0.045, 0.012, 0.245 + Math.cos(a) * 0.045] as V3; }), 0.009, 6); b.box([0.032, 0.012, 0.03], 0.055, 0.018, 0.02, 0.002).box([0.027, 0.012, 0.065], 0.045, 0.018, 0.02, 0.002); });
/** A clerk's board, with the page being written. */
export const ledgerBoard = () => build((b) => { b.use(SKIN.wood).box([0, 0, 0], 0.4, 0.02, 0.52, 0.005); b.use(SKIN.linen).box([0, 0.013, 0], 0.34, 0.006, 0.46, 0.001); b.use(DARK); for (let i = 0; i < 7; i++) b.box([-0.03 - (i % 3) * 0.02, 0.017, -0.18 + i * 0.05], 0.24 - (i % 3) * 0.05, 0.002, 0.008, 0.0004); });
/** Whitewash drawn over a name. */
export const paintedOver = () => build((b) => { b.use(sk([0.86, 0.84, 0.78], 0.9, 0, KIND.plain)); for (let i = 0; i < 5; i++) b.box([(i % 2) * 0.05 - 0.02, 1.0 + i * 0.13, -0.17], 0.62 - (i % 3) * 0.08, 0.14, 0.006, 0.002); });
/** Two fingers raised, on the sail: nobody is standing there. */
export const sailShadow = () => build((b) => { b.use(sk([0.36, 0.33, 0.3], 1, 0, KIND.plain)); const s = (x: number, y: number, w: number, h: number, t = 0) => b.box([x, y, 0], w, h, 0.004, 0.002, turnZ(t)); s(0, 0.75, 0.5, 1.5); s(0, 1.68, 0.27, 0.32); s(0.36, 1.36, 0.5, 0.13, 0.5); s(0.6, 1.66, 0.12, 0.42, -0.1); s(0.57, 1.94, 0.035, 0.2, 0.06); s(0.635, 1.94, 0.035, 0.2, -0.1); });
/** One of five streets, seen as a slice: wall, window, sill. The shutter is its own. */
export const streetSlice = () => build((b) => { b.use(LIME).box([-1.05, 1.5, 0], 0.9, 3, 0.4, 0.04).box([1.05, 1.5, 0], 0.9, 3, 0.4, 0.04).box([0, 0.45, 0], 1.3, 0.9, 0.4, 0.04).box([0, 2.6, 0], 1.3, 0.8, 0.4, 0.04); b.use(lit(1.1)).box([0, 1.55, 0.16], 1.24, 1.32, 0.03, 0.005); b.use(SKIN.wood).box([0, 0.93, -0.24], 1.4, 0.06, 0.2, 0.01); });
/** Four bolts through the feet of the chair, and the floor. */
export const chairBolts = () => build((b) => { b.use(SKIN.iron); for (const [x, z] of [[-1.05, -0.9], [1.05, -0.9], [-1.05, 0.9], [1.05, 0.9]]) b.at([x, 0, z], null, () => { b.box([0, 0.03, 0], 0.5, 0.06, 0.5, 0.01); b.lathe([[0.06, 0.12], [0.17, 0.11]], 6); }); });
/** Five points of light over a wall of receivers. */
export const pinpoint = () => build((b) => void b.use(lit(5)).ball([0, 0, 0], 0.045, 6));

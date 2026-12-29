/**
 * SUNBOUND, Reenacted: the two armies as models. Each side three times over: a whole person for
 * whoever is close, a plain one for the middle of the field, and a few faces for the far end of
 * it. They share the joints of every other body, and the same recorded movements (`clips`), so a
 * soldier who comes nearer changes model and not what they are doing.
 *
 * Told apart by their outline first, with the colour taken away: the Free Companies wear a coat
 * that ends in two tails and a dark cloth over one shoulder; the Crown's Guard carry a pale
 * crescent and a ridge along the helmet.
 */
import { ORRIS_STYLES } from "./sunboundorrismesh.ts";
import { lerp, type V3 } from "../shared/sunbound.ts";
import { BONE, BONES, SKIN, STYLES, build, person, turnX, turnZ, type Builder, type Skin, type Style } from "./sunboundmesh.ts";
import { foeHand, poseBody, restBody, rx, rz, type Body } from "./sunboundpose.ts";

const CLOTH = (c: V3): Skin => ({ ...SKIN.umber, c });
const INK = CLOTH([0.062, 0.066, 0.074]), COAT = CLOTH([0.15, 0.158, 0.165]),
  PALE: Skin = { ...SKIN.ivory, c: [0.66, 0.655, 0.62], rough: 0.46 }, GREY: Skin = { ...SKIN.steel, c: [0.34, 0.36, 0.38], rough: 0.45 }, SEA = CLOTH([0.2, 0.235, 0.24]);
const FREE: Style = { plate: { ...SKIN.leather, c: [0.24, 0.19, 0.15] }, trim: SKIN.iron, under: SKIN.charcoal, cloth: COAT, bulk: 1, helm: "mask", coat: 0, cape: 0, shoulders: 0.8, weapon: "sabre", look: { skin: [0.5, 0.34, 0.24], hair: [0.1, 0.08, 0.07] } };
const GUARD: Style = { plate: PALE, trim: GREY, under: { ...SKIN.charcoal, c: [0.2, 0.22, 0.25] }, cloth: SEA, bulk: 1.06, helm: "visor", coat: 0.5, cape: 0, shoulders: 1.05, weapon: "lance" };
/** People of this campaign who are not soldiers of the line. */
export const WAR_STYLES: Record<string, Style> = {
  free: FREE,
  free2: { ...FREE, helm: "hood", bulk: 0.94, cloth: CLOTH([0.21, 0.22, 0.2]), plate: { ...SKIN.leather, c: [0.31, 0.22, 0.14] }, look: { skin: [0.36, 0.23, 0.16], hair: [0.07, 0.06, 0.06] } },
  bareheaded: { ...FREE, helm: "none", look: { skin: [0.58, 0.41, 0.3], hair: [0.32, 0.2, 0.1] } },
  guard: GUARD,
  guard2: { ...GUARD, weapon: "sabre", bulk: 1 },
  captain: { ...STYLES.infantry, plate: { ...PALE, c: [0.7, 0.72, 0.72] }, cloth: CLOTH([0.12, 0.26, 0.3]), trim: SKIN.oldGold, weapon: "sabre", helm: "visor", coat: 0.6, shoulders: 1.2 },
  tavisabre: { ...ORRIS_STYLES.tavi, weapon: "sabre" },
  valech: { plate: { ...GREY, c: [0.27, 0.3, 0.33] }, trim: GREY, under: SKIN.charcoal, cloth: CLOTH([0.2, 0.26, 0.29]), bulk: 1.08, helm: "none", coat: 0.72, cape: 0, shoulders: 0.9, weapon: "sabre", look: { skin: [0.52, 0.37, 0.28], hair: [0.62, 0.61, 0.58], tied: true } },
};
/** Two tails down the back, and a dark cloth over the left shoulder. */
function tails(b: Builder, k: number, fine: boolean) {
  b.use(COAT, BONE.skirt);
  b.cloth = (p) => Math.max(0, Math.min(0.8, -p[1] * 1.1));
  for (const s of [-1, 1]) {
    if (fine) {
      const at = (u: number, e: number): V3 => { const w = lerp(0.13, 0.19, Math.sin(Math.min(1, u * 1.25) * 1.57)) * k * (1 - 0.72 * Math.max(0, u - 0.72) / 0.28), fold = 0.018 * u * Math.sin(e * 9.5 + s * 1.3) + 0.008 * u * Math.sin(e * 21 + u * 4); return [s * (0.01 + e * (w + 0.02)), 0.1 - 0.88 * u + 0.018 * Math.sin(e * 17 + s) * u ** 6 * 2, lerp(0.128, 0.29, u ** 0.9) * k - 0.055 * e * e + fold]; };
      for (const g of [0, 1]) b.loft(Array.from({ length: 11 }, (_, j) => { const l = Array.from({ length: 11 }, (_, i) => { const p = at(j / 10, i / 10); return [p[0], p[1], p[2] - g * 0.006] as V3; }); return g ? l.reverse() : l; }), { open: true });
      continue;
    }
    const row = (y: number, w: number, z: number): V3[] => [[s * 0.012, y, z], [s * (0.05 + w * 0.5), y - 0.01, z + 0.012], [s * (0.03 + w), y, z - 0.03]];
    b.loft([row(0.1, 0.13 * k, 0.118 * k), row(-0.25, 0.17 * k, 0.17 * k), row(-0.52, 0.15 * k, 0.24 * k), row(-0.78, 0.045 * k, 0.29 * k)], { open: true });
  }
  b.cloth = null;
  b.use(INK, BONE.chest);
  if (fine) {
    // Heavy cloth pinned on the shoulder, falling across the breast in folds.
    const row = (d: number): V3[] => Array.from({ length: 15 }, (_, i) => { const a = i / 14, u = lerp(-0.2, 0.17, a) * k, f = 0.011 * Math.sin(d * 9 + a * 2.2) * Math.sin(Math.PI * a); return [u - d * 0.02, 0.315 - 0.4 * a * a - d * lerp(0.05, 0.2, a), (-Math.sqrt(Math.max(0.05, 1 - (u / (0.205 * k)) ** 2)) * 0.157) * k - 0.006 + f] as V3; });
    b.loft(Array.from({ length: 9 }, (_, j) => row(j / 8)), { open: true });
    b.use(INK, BONE.armL).form([[-0.22, 0.094 * k, 0.098 * k], [-0.15, 0.1 * k, 0.103 * k], [-0.06, 0.099 * k, 0.102 * k], [0.03, 0.086 * k, 0.09 * k], [0.085, 0.05 * k, 0.052 * k], [0.1, 0.012]], 16, 9, { fold: 0.13, seed: 5, caps: [false, true] });
    return;
  }
  const n = 5;
  const across = (d: number): V3[] => Array.from({ length: n }, (_, i) => { const a = i / (n - 1), u = lerp(-0.235, 0.17, a) * k; return [u, 0.3 - 0.42 * a * a + 0.02 * d, (-0.155 - 0.02 * Math.sin(a * 3.1)) * k - 0.004 + d * 0.0] as V3; });
  b.loft([across(0), across(-7)], { open: true });
  b.use(INK, BONE.armL).lathe([[-0.2, 0.082 * k, 0.085 * k], [-0.06, 0.092 * k, 0.095 * k], [0.06, 0.075 * k, 0.08 * k], [0.09, 0.02]], fine ? 12 : 6, !fine);
}
/** The Guard's shield: a crescent, horns up, standing on the left hand. */
function crescent(b: Builder, n: number, thick: boolean) {
  const edge = (r: number, dy: number, bow: number): V3[] => Array.from({ length: n + 1 }, (_, i) => { const a = lerp(-2.42, 2.42, i / n), x = Math.sin(a) * r, y = -Math.cos(a) * r + dy; return [x, y, -0.16 - bow * (1 - (x / 0.46) ** 2)] as V3; });
  const o = edge(0.46, 0.02, 0.07), i = edge(0.27, 0.2, 0.09);
  // Beaten out from behind: full in the middle of the horn, thin at both edges.
  const part = (u: number): V3[] => o.map((p, j) => { const q = i[j]; return [lerp(p[0], q[0], u), lerp(p[1], q[1], u), lerp(p[2], q[2], u) - (thick ? 0.036 : 0) * Math.sin(u * Math.PI)] as V3; });
  b.use(PALE, BONE.handL).loft(thick ? [0, 0.12, 0.3, 0.5, 0.7, 0.88, 1].map(part) : [o, i], { open: true });
  b.loft([[...o].reverse().map((p) => [p[0], p[1], p[2] + 0.02] as V3), [...i].reverse().map((p) => [p[0], p[1], p[2] + 0.02] as V3)], { open: true });
  if (!thick) return;
  b.use(GREY, BONE.handL).tube(o, 0.012, 5).tube(i, 0.01, 5);
  for (let j = 1; j < 8; j++) { const p = part(0.5)[Math.round((j * n) / 8)]; b.box([p[0], p[1], p[2] - 0.004], 0.024, 0.024, 0.014, 0.005); }
  b.box([0, -0.16, -0.27], 0.07, 0.3, 0.03, 0.01);
  b.use(SKIN.leather, BONE.handL).tube([[-0.2, -0.06, -0.13], [-0.08, -0.01, -0.03], [0.08, -0.01, -0.03], [0.2, -0.06, -0.13]], 0.014, 5);
}
/** A ridge from the brow to the nape. */
const ridge = (b: Builder, fine: boolean) => {
  b.use(GREY, BONE.head);
  const n = fine ? 9 : 4, top = Array.from({ length: n }, (_, i) => { const t = lerp(-0.9, 1.5, i / (n - 1)); return [Math.sin(t) * 0.13, 0.12 + Math.cos(t) * 0.17] as const; });
  b.loft([top.map(([z, y]) => [-0.012, y - 0.07, z * 0.8] as V3), top.map(([z, y]) => [0, y, z] as V3), top.map(([z, y]) => [0.012, y - 0.07, z * 0.8] as V3)], { open: true });
};
const join = (...l: Float32Array[]) => { const o = new Float32Array(l.reduce((n, a) => n + a.length, 0)); let i = 0; for (const a of l) o.set(a, i), (i += a.length); return o; };
/** Whose they are, on the plate of the shoulder: a pale stripe split down its middle, or a raised chevron. */
function badge(b: Builder, guard: boolean, k: number, fine: boolean) {
  const x = (fine ? (guard ? 0.128 : 0.102) : guard ? 0.1 : 0.078) * k, white: Skin = { ...PALE, c: [0.78, 0.76, 0.68], rough: 0.6 }, dark: Skin = { ...GREY, c: [0.16, 0.2, 0.23] };
  for (const s of guard ? [1, -1] : [1]) {
    b.use(guard ? dark : white, s > 0 ? BONE.armR : BONE.armL);
    const quad = (y0: number, z0: number, y1: number, z1: number, w: number, d: number) => {
      const p = (y: number, z: number): V3 => [s * (x + d), y, z];
      if (fine) return void b.at([s * (x + d / 2), (y0 + y1) / 2, (z0 + z1) / 2], turnX(Math.atan2(z1 - z0, y1 - y0)), () => b.box([0, 0, 0], d + 0.03, Math.hypot(y1 - y0, z1 - z0), w, 0.003));
      const [a, c, e, f] = [p(y0, z0 - w / 2), p(y0, z0 + w / 2), p(y1, z1 + w / 2), p(y1, z1 - w / 2)];
      if (s > 0) b.tri(a, e, c), b.tri(a, f, e); else b.tri(a, c, e), b.tri(a, e, f);
    };
    if (guard) for (const z of [-1, 1]) quad(-0.105, z * 0.062, -0.035, 0, 0.026, 0.02);
    else for (const z of [-0.021, 0.021]) quad(-0.12, z, 0.045, z, 0.026, 0.012);
  }
}
/** A whole soldier: "free", "free2", "bareheaded", "guard", "guard2", "captain". */
export const trooper = (v: string, bare = false) => {
  const own = WAR_STYLES[v] ?? FREE, s: Style = bare ? { ...own, weapon: "away" } : own, guard = v.startsWith("guard") || v === "captain";
  return join(person(s), build((b) => { guard ? (ridge(b, true), v !== "captain" && crescent(b, 40, true)) : tails(b, s.bulk, true); badge(b, guard, s.bulk, true); }));
};
/** The one who holds it: a white ceramic guard on the right shoulder, big enough to know him by. A bone of its own, so it can come off. */
export const valech = (v?: string) =>
  join(person(WAR_STYLES.valech), build((b) => {
    if (v === "bare") return;
    b.use({ ...PALE, c: [0.96, 0.95, 0.92], rough: 0.16 }, BONE.armR);
    b.at([0.03, 0.05, 0], turnZ(0.4), () => {
      b.shell([[-0.2, 0.155, 0.17], [-0.08, 0.15, 0.165], [0.05, 0.12, 0.135], [0.1, 0.05, 0.06]], -40, 220, 0.016, 14);
      b.use(GREY, BONE.armR).tube(Array.from({ length: 13 }, (_, i) => { const a = lerp(-0.6, 3.75, i / 12); return [Math.sin(a) * 0.158, -0.2, Math.cos(a) * 0.173] as V3; }), 0.008, 5);
    });
  }));
/** The same shoulder guard, lying where it fell. */
export const shoulderguard = () => build((b) => b.use({ ...PALE, c: [0.96, 0.95, 0.92], rough: 0.16 }).at([0, 0.12, 0], turnX(1.2), () => b.shell([[-0.2, 0.155, 0.17], [-0.08, 0.15, 0.165], [0.05, 0.12, 0.135], [0.1, 0.05, 0.06]], -40, 220, 0.016, 14)));

/** Someone in the middle of the field: the same joints, a couple of hundred faces. */
export const rank = (v: string) => {
  const guard = v === "guard", s = guard ? GUARD : FREE, k = s.bulk;
  return build((b) => {
    b.use(s.under, BONE.hips).lathe([[-0.1, 0.14 * k, 0.11 * k], [0.2, 0.135 * k, 0.1 * k]], 8, true, false);
    b.use(s.plate, BONE.chest).lathe([[-0.08, 0.15 * k, 0.115 * k], [0.18, 0.19 * k, 0.14 * k], [0.3, 0.13 * k, 0.1 * k], [0.36, 0.06, 0.06]], 8, true);
    b.use(guard ? PALE : INK, BONE.head).lathe([[-0.04, 0.072, 0.085], [0.08, 0.1, 0.12], [0.18, 0.092, 0.108], [0.24, 0.05, 0.06], [0.26, 0.008, 0.01]], 8, true);
    for (const sd of [1, -1]) {
      b.use(s.under, sd > 0 ? BONE.armR : BONE.armL).lathe([[0.07, 0.03], [0.04, guard ? 0.1 : 0.075], [-0.3, 0.05]], 6, true, false);
      b.use(s.plate, sd > 0 ? BONE.foreR : BONE.foreL).lathe([[0, 0.055], [-0.27, 0.04]], 6, true, false);
      b.use(s.under, sd > 0 ? BONE.legR : BONE.legL).lathe([[0.04, 0.095 * k], [-0.44, 0.062 * k]], 6, true, false);
      b.use(guard ? s.plate : s.under, sd > 0 ? BONE.shinR : BONE.shinL).lathe([[0, 0.068 * k], [-0.14, 0.066 * k], [-0.4, 0.045 * k]], 6, true, false);
      b.use(SKIN.leather, sd > 0 ? BONE.footR : BONE.footL).box([0, -0.02, -0.035], 0.078, 0.07, 0.19, 0.02);
    }
    badge(b, guard, k, false);
    if (guard) {
      ridge(b, false);
      crescent(b, 16, false);
      b.use(s.cloth, BONE.skirt).lathe([[0.08, 0.16, 0.125], [-0.45, 0.27, 0.26]], 6, true, false);
      b.use(SKIN.darkHull, BONE.weapon).lathe([[-0.6, 0.016], [0.75, 0.016]], 3, true, false).use(SKIN.steel).loft([[[-0.03, 0.75, 0], [0, 0.75, 0.012], [0.03, 0.75, 0]], [[-0.004, 1.2, 0], [0, 1.2, 0.002], [0.004, 1.2, 0]]], { flat: true, caps: false });
    } else {
      tails(b, k, false);
      b.use(SKIN.steel, BONE.weapon).loft([[[-0.02, 0.1, 0], [0, 0.1, 0.01], [0.02, 0.1, 0]], [[-0.004, 1, 0.05], [0, 1, 0.055], [0.004, 1, 0.05]]], { flat: true, caps: false });
    }
  });
};
/** Someone a long way off: an outline that still walks and still lifts an arm. */
export const dot = (v: string) => {
  const guard = v === "guard", s = guard ? GUARD : FREE;
  return build((b) => {
    b.use(guard ? s.plate : s.cloth, BONE.chest).lathe([[-0.25, 0.17, 0.13], [0.32, 0.17, 0.12]], 3, true, false);
    b.use(guard ? PALE : INK, BONE.head).lathe([[-0.02, 0.1], [0.24, 0.07]], 3, true, true);
    b.use(s.under, BONE.legR).lathe([[0, 0.09], [-0.86, 0.06]], 3, true, false);
    b.use(s.under, BONE.legL).lathe([[0, 0.09], [-0.86, 0.06]], 3, true, false);
    if (guard) crescent(b, 4, false);
    else for (const x of [-1, 1]) b.use(COAT, BONE.skirt).tri([x * 0.16, 0.1, 0.14], [x * 0.02, 0.1, 0.14], [x * 0.12, -0.75, 0.3]);
    b.use(SKIN.steel, BONE.weapon).tri([-0.03, 0, 0], [0.03, 0, 0], [0, 1.05, 0.04]);
    b.tri([0, 0, -0.03], [0, 0, 0.03], [0, 1.05, 0.04]);
  });
};
/** A company's standard: split-tailed and black, or a square of iron-coloured cloth. "white": the one Three carries. Stands on its foot. */
export const standard = (v: string) =>
  build((b) => {
    b.use(SKIN.darkHull).lathe([[0, 0.03], [4.4, 0.022]], 5, true);
    const c = v === "guard" ? { ...SKIN.linen, c: [0.55, 0.6, 0.6] as V3 } : v === "white" ? { ...SKIN.linen, c: [0.93, 0.91, 0.85] as V3 } : INK;
    b.use(c);
    b.cloth = (p) => Math.min(1, Math.max(0, p[0] * 0.55));
    const n = 8;
    if (v === "guard") {
      b.use(GREY).box([0, 4.4, 0], 1.1, 0.07, 0.05, 0.01).use(c);
      b.cloth = (p) => Math.min(1, Math.max(0, (4.3 - p[1]) * 0.45));
      for (const s of [1, -1]) b.loft(Array.from({ length: 6 }, (_, j) => [-0.5, 0, 0.5].map((x) => [x * s, 4.36 - j * 0.34, 0.01 * s] as V3)), { open: true });
    } else
      for (const s of [1, -1])
        for (const t of [1, -1]) {
          const rows = Array.from({ length: n }, (_, i) => { const u = i / (n - 1), x = 0.03 + u * 1.9, gap = Math.max(0, u - 0.42) * 0.62; return [[x, 3.92 + t * gap, 0.008 * s], [x, 3.92 + t * (0.46 - u * 0.08), 0.008 * s]] as V3[]; });
          b.loft(s > 0 ? rows : rows.map((r) => r.reverse()), { open: true });
        }
    b.cloth = null;
    b.use(v === "guard" ? GREY : SKIN.oldGold).lathe([[4.4, 0.03], [4.5, 0.05], [4.66, 0.002]], 5, true);
  });
/** What people carried, by itself, lying flat at y = 0: 0 a sabre, 1 a lance broken short, 2 a shield, 3 a helmet. */
export const loose = (k: number) => k === 2 ? laid() : build((b) => {
  if (k === 0) b.at([0, 0.02, 0.4], turnX(-Math.PI / 2), () => { b.use(SKIN.steel).loft([[0.12, 0.019, 0], [0.5, 0.018, 0.02], [0.85, 0.013, 0.075], [1, 0.002, 0.12]].map(([y, w, x]) => [[x - w, y, 0], [x, y, 0.005], [x + w, y, 0], [x, y, -0.005]] as V3[]), { flat: true }); b.use(SKIN.leather).lathe([[-0.07, 0.014], [0.1, 0.013]], 7).use(SKIN.iron).box([0, 0.11, 0], 0.12, 0.014, 0.03, 0.004); });
  else if (k === 1) b.at([0, 0.025, 0.7], turnX(-Math.PI / 2), () => { b.use(SKIN.darkHull).lathe([[-0.1, 0.004], [0, 0.017], [1.05, 0.016]], 7).use(GREY).lathe([[1.03, 0.022], [1.12, 0.02]], 7).use(SKIN.steel).loft([[1.1, 0.012], [1.2, 0.036], [1.52, 0.002]].map(([y, w]) => [[-w, y, 0], [0, y, 0.008], [w, y, 0], [0, y, -0.008]] as V3[]), { flat: true }); });
  else b.at([0, 0.1, 0], turnZ(1.35), () => { b.use(PALE).form([[-0.1, 0.08, 0.1, 0.09], [-0.03, 0.098, 0.128, 0.112], [0.04, 0.1, 0.12, 0.118], [0.1, 0.076, 0.086, 0.09], [0.13, 0.01]], 14, 8, { caps: [false, true] }).use(SKIN.glass).form([[-0.03, 0.1, 0.13, 0.114], [0.0, 0.102, 0.128, 0.116]], 14, 1, { caps: false }).use(GREY).box([0, 0.09, 0], 0.014, 0.09, 0.19, 0.004); });
});
/** A shield laid down. */
export const laid = () => build((b) => b.at([0, 0.06, 0], turnX(-Math.PI / 2), () => b.at([0, 0, 0.16], null, () => { crescent(b, 32, false); for (let i = 13; i < b.out.length; i += 14) b.out[i] = 0; })));

// ——— the movements they share ———
export const CLIP_WIDE = BONES * 3;
type Clip = { at: number; n: number; loop: boolean };
export type ClipName = "idle" | "march" | "run" | "cut" | "sweep" | "guard" | "stagger" | "fall" | "back" | "kneel" | "sit" | "drag" | "cheer";
const PLAN: readonly [ClipName, number, boolean, (u: number, guard: boolean) => Partial<Body>][] = (() => {
  const hand = (g: boolean, s: Parameters<typeof foeHand>[1], f: number, line: number, thrust: boolean, guard: number | null = null) => { const h = foeHand(g ? "infantry" : "ally", s, f, line, guard, thrust); return { hand: { p: h.p, q: h.q }, twist: h.twist, lean: h.lean, crouch: h.crouch }; };
  const blow = (g: boolean, u: number, line: number, thrust: boolean) => (u < 0.42 ? hand(g, "wind", u / 0.42, line, thrust) : u < 0.55 ? hand(g, "strike", (u - 0.42) / 0.13, line, thrust) : hand(g, "recover", (u - 0.55) / 0.45, line, thrust));
  const calm = (g: boolean, u: number) => ({ ...hand(g, "circle", 0, 0, false), stance: 0.75, shield: g ? 0.85 : undefined, side: Math.sin(u * 6.283) * 0.03, crouch: 0.05 + 0.025 * Math.sin(u * 6.283) });
  return [
    ["idle", 14, true, (u, g) => ({ ...calm(g, u), turn: Math.sin(u * 6.283) * 0.22, stance: 0.4 })],
    ["march", 18, true, (u, g) => ({ ...hand(g, "circle", 0, 0, false), pace: 0.8, phase: u * 6.283, lean: 0.12, shield: g ? 0.7 : undefined })],
    ["run", 18, true, (u, g) => ({ ...hand(g, "patrol", 0, 0, false), pace: 1.45, phase: u * 6.283, lean: 0.34, nod: -0.16, shield: g ? 0.95 : undefined, twist: Math.sin(u * 6.283) * 0.12 })],
    ["cut", 30, true, (u, g) => ({ ...blow(g, u, 0.9, false), stance: 0.85, shield: g ? 1 - 0.5 * Math.sin(u * 3.14) : undefined, pace: 0.25, phase: u * 6.283 })],
    ["sweep", 30, true, (u, g) => ({ ...blow(g, u, g ? 0 : 0.05, g), stance: 0.9, shield: g ? 0.9 : undefined, pace: 0.3, phase: u * 6.283 + 1 })],
    ["guard", 24, true, (u, g) => ({ ...(g ? calm(g, u) : hand(g, "circle", 0, 0, false, 0.2)), stance: 1, shield: g ? 1 : undefined, crouch: 0.12 + 0.05 * Math.abs(Math.sin(u * 6.283)), lean: 0.12 + 0.16 * Math.max(0, Math.sin(u * 12.566)) ** 2 })],
    ["stagger", 22, true, (u, g) => ({ ...hand(g, "stagger", u, 0, false), stance: 1, lean: -0.34 * Math.sin(u * 3.14), side: 0.2 * Math.sin(u * 6.283), pace: 0.5, phase: u * 6.283, shield: g ? 0.4 : undefined })],
    ["fall", 18, false, (u, g) => ({ ...hand(g, "dead", 0, 0, false), tilt: rx(1.48 * Math.min(1, u * 1.15) ** 2), crouch: 0.3 * Math.sin(Math.min(1, u * 1.3) * 3.14), shield: g ? 0.2 : undefined, stance: 0.8 })],
    ["back", 18, false, (u, g) => ({ ...hand(g, "dead", 0, 0, false), tilt: rx(-1.46 * Math.min(1, u * 1.15) ** 2), crouch: 0.34 * Math.sin(Math.min(1, u * 1.3) * 3.14), shield: g ? 0.5 : undefined, stance: 0.4 })],
    ["kneel", 12, true, (u) => ({ crouch: 0.42, stance: 1.3, lean: 0.22 + 0.02 * Math.sin(u * 6.283), nod: 0.24, hand: null, shield: undefined })],
    ["sit", 16, true, (u) => ({ crouch: 0.44, stance: 0, lean: 0.1 + 0.03 * Math.sin(u * 6.283), sit: 0, hand: null, go: [0, -1], turn: 0.14 * Math.sin(u * 6.283), left: [-0.1, 0.72, -0.3] })],
    ["drag", 20, true, (u) => ({ crouch: 0.3, lean: 0.62, pace: 0.7, phase: u * 6.283, go: [0, 1], nod: -0.3, hand: { p: [0.14, 0.42, -0.42], q: rx(-2.4) }, left: [-0.14, 0.42, -0.42] })],
    ["cheer", 20, true, (u, g) => ({ hand: { p: [0.3, 1.86 + 0.06 * Math.sin(u * 12.566), -0.12], q: rz(-0.1) }, twist: 0.1 * Math.sin(u * 6.283), nod: -0.2, stance: 0.5, shield: g ? 0.1 : undefined })],
  ];
})();
/** Where each movement starts among the pictures, for each side. One picture more than it has, so the last can blend into the first. */
export const CLIPS: readonly Record<ClipName, Clip>[] = (() => {
  let at = 0;
  return [0, 1].map(() => Object.fromEntries(PLAN.map(([name, n, loop]) => { const c = { at, n, loop }; at += n + 1; return [name, c]; })) as Record<ClipName, Clip>);
})();
const ROWS = CLIPS.reduce((n, s) => n + Object.values(s).reduce((m, c) => m + c.n + 1, 0), 0) + 1;
/** Every picture of every movement: 18 joints, three rows of four numbers each. */
export function clips(): Float32Array {
  const out = new Float32Array(ROWS * CLIP_WIDE * 4), bones = new Float32Array(BONES * 16);
  CLIPS.forEach((set, side) => PLAN.forEach(([name, n, loop, how]) => {
    for (let i = 0; i <= n; i++) {
      const u = loop ? (i % n) / n : i / n;
      poseBody({ ...restBody(), time: u, ...how(u, side === 1) } as Body, bones);
      const row = (set[name].at + i) * CLIP_WIDE * 4;
      for (let b = 0; b < BONES; b++) for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[row + (b * 3 + r) * 4 + c] = bones[b * 16 + c * 4 + r];
    }
  }));
  out.copyWithin((ROWS - 1) * CLIP_WIDE * 4, (ROWS - 2) * CLIP_WIDE * 4, (ROWS - 1) * CLIP_WIDE * 4);
  return out;
}
/** Which picture `u` (turns, or 0..1 for one that ends) is into a movement. */
export const frameAt = (side: number, name: ClipName, u: number) => { const c = CLIPS[side][name]; return c.at + (c.loop ? (u - Math.floor(u)) * c.n : Math.min(1, Math.max(0, u)) * (c.n - 0.01)); };

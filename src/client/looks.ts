/**
 * Light, sky and haze for the richer look (surfaces.ts) of the games other than Kart, and the
 * rules that pick a surface for scenery built from plain boxes and balls.
 */
import { calm, SURF } from "./surfaces.ts";
import type { Mood } from "./surfaces.ts";
import type { Lighting } from "./renderer.ts";
import type { MapId } from "../shared/types.ts";
import { LOOKS, lightingFor } from "./maps.ts";

type V = number[];
type Mat = [number, number, number, number];
type V3 = [number, number, number];
export const lin = (r: number, g: number, b: number): V3 => [r ** 2.2, g ** 2.2, b ** 2.2];
const linv = (c: V) => lin(c[0], c[1], c[2]);

/** What a box is probably made of, from its colour and size. */
export function boxSurface(mat: Mat, w: number, h: number, d: number, c: V): Mat {
  const [r, g, b] = c,
    hi = Math.max(r, g, b),
    lo = Math.min(r, g, b),
    sat = hi ? (hi - lo) / hi : 0,
    area = w * d,
    as = (k: number, spec = 0.05): Mat => [spec, mat[1], 0, k],
    green = g >= r && g > b * 1.15 && sat > 0.2,
    brown = r > g && g > b && sat > 0.3 && hi < 0.62;
  if (h < 0.45 && area > 12) {
    if (green) return as(SURF.grass);
    if (b > r * 1.12 && sat > 0.18 && hi > 0.35) return as(SURF.water, 0.9);
    if (r > b * 1.12 && hi > 0.6 && sat > 0.16) return as(SURF.sand);
    if (hi < 0.42 && sat < 0.35) return as(SURF.asphalt);
    return as(SURF.wall, 0.1);
  }
  if (green && (h > 0.4 || Math.min(w, h, d) < 0.12)) return as(SURF.leaves);
  if (brown && Math.min(w, d) < 1.1 && (h < 9 || Math.min(w, d) < 0.6)) return as(SURF.wood);
  if (Math.max(w, d) > 2.2 && h > 1.8) return as(r > g * 1.45 && r > b * 1.45 && sat > 0.35 ? SURF.brick : SURF.wall, 0.1);
  // Dark panes catch the sky.
  if (hi < 0.3 && Math.min(w, h, d) < 0.35 && w * h * d > 0.05 && h > 0.6) return [0.9, mat[1], 0, SURF.toy];
  if (Math.min(w, h, d) < 0.15 && w * h * d > 0.02 && sat > 0.4 && h > 0.8) return as(SURF.cloth);
  return mat;
}
/** The same for a ball: leaves, blossom, rock, a snowy top, or nothing special (0). */
export function ballSurface(rx: number, ry: number, rz: number, c: V): number {
  const [r, g, b] = c,
    hi = Math.max(r, g, b),
    sat = hi ? (hi - Math.min(r, g, b)) / hi : 0,
    size = Math.min(rx, ry, rz);
  if (size < 0.3) return 0;
  if (hi > 0.85 && sat < 0.12) return size > 2 ? SURF.snow : 0;
  if (sat < 0.24) return SURF.rock;
  if (r > g && g > b && hi < 0.66 && size > 2.5) return SURF.rock;
  return Math.max(rx, rz) / ry > 3.5 && g < r ? 0 : SURF.leaves;
}

const day = (sky: V, more: Partial<Mood> = {}): Mood =>
  calm(linv(sky), {
    zenith: lin(sky[0] * 0.36, sky[1] * 0.62, Math.min(1, sky[2] * 0.9)),
    horizon: linv(sky.map((v, i) => v * 0.68 + [0.25, 0.265, 0.285][i])),
    glow: [0.7, 0.52, 0.3],
    clouds: 0.5,
    cloudLit: [1.05, 1.0, 0.94],
    cloudShade: lin(0.64, 0.7, 0.79),
    sunDisc: 12,
    ridge: 1,
    ridgeHigh: 0.08,
    ridgeCol: lin(0.3, 0.42, 0.34),
    ...more,
  });
const city = { ridge: 4, ridgeHigh: 0.16 },
  dusk = (sky: V, more: Partial<Mood> = {}) => day(sky, { zenith: lin(0.3, 0.4, 0.66), horizon: lin(0.98, 0.56, 0.34), glow: [0.9, 0.36, 0.12], clouds: 0.55, cloudLit: [1.25, 0.86, 0.6], cloudShade: lin(0.62, 0.48, 0.56), ridgeCol: lin(0.42, 0.34, 0.42), ...more });
const special: Partial<Record<MapId, () => Mood>> = {
  arena: () => calm(linv(LOOKS.arena.sky), { room: [0.75, 0.7, 0.66] }),
  tokyo: () => calm(lin(0.05, 0.04, 0.13), { horizon: lin(0.26, 0.13, 0.32), stars: 0.35, room: [0.35, 0.28, 0.45], ...city, ridgeCol: lin(0.1, 0.07, 0.17) }),
  nyc: () => calm(lin(0.02, 0.025, 0.08), { horizon: lin(0.17, 0.14, 0.25), stars: 0.6, room: [0.4, 0.38, 0.36], ...city, ridgeCol: lin(0.07, 0.06, 0.12) }),
  manila: () => dusk(LOOKS.manila.sky, city),
  usc: () => dusk(LOOKS.usc.sky),
  sf: () => day(LOOKS.sf.sky, { clouds: 0.75, horizon: lin(0.7, 0.79, 0.88), ridgeCol: lin(0.42, 0.48, 0.5) }),
  centralpark: () => day(LOOKS.centralpark.sky, { ...city, ridgeCol: lin(0.52, 0.6, 0.7) }),
  iceland: () => day(LOOKS.iceland.sky, { zenith: lin(0.52, 0.6, 0.68), horizon: lin(0.8, 0.84, 0.88), clouds: 1, sunDisc: 0, glow: [0.1, 0.1, 0.1], ridge: 2, ridgeHigh: 0.2, ridgeCol: lin(0.24, 0.27, 0.3) }),
  alps: () => day(LOOKS.alps.sky, { ridge: 2, ridgeHigh: 0.32, ridgeCol: lin(0.36, 0.42, 0.52), clouds: 0.35 }),
  hawaii: () => day(LOOKS.hawaii.sky, { zenith: lin(0.12, 0.45, 0.82), ridgeCol: lin(0.36, 0.55, 0.55), ridgeHigh: 0.1 }),
  sahara: () => day([0.66, 0.78, 0.92], { horizon: lin(0.95, 0.86, 0.7), clouds: 0.12, ridge: 3, ridgeHigh: 0.08, ridgeCol: lin(0.76, 0.56, 0.36), glow: [1.1, 0.76, 0.42] }),
  paris: () => day(LOOKS.paris.sky, { ...city, ridgeHigh: 0.06, ridgeCol: lin(0.62, 0.62, 0.64), clouds: 0.65 }),
  grandcanyon: () => day(LOOKS.grandcanyon.sky, { ridge: 3, ridgeHigh: 0.14, ridgeCol: lin(0.62, 0.38, 0.28), clouds: 0.3 }),
};
const kept = new Map<MapId, Mood>();
export function MAP_LOOKS(id: MapId): Mood {
  let m = kept.get(id);
  if (!m) kept.set(id, (m = special[id]?.() ?? day(LOOKS[id].sky)));
  return m;
}
/** The map's own light, with a lower, warmer sun outdoors so things throw longer shadows. */
export function mapLight(id: MapId): Lighting {
  const l = lightingFor(id),
    m = MAP_LOOKS(id);
  if (l.spots.length) return l;
  const low = id === "manila" || id === "usc",
    flat = id === "iceland",
    // Tall trees and towers stand close by here: a low sun would leave the court in the dark.
    shady = id === "centralpark",
    k = Math.hypot(0.62, 0.62, 0.42);
  return {
    ...l,
    sunDir: low || flat || shady ? l.sunDir : [-0.62 / k, -0.62 / k, -0.42 / k],
    sunColor: flat ? [0.9, 0.93, 0.98] : low ? [2.3, 1.4, 0.82] : [2.25, 1.95, 1.55],
    skyAmb: m.zenith.map((v, i) => v * 0.35 + m.horizon[i] * 0.3 + 0.06) as V3,
    exposure: l.exposure * (flat ? 1 : 0.92),
  };
}

// ——— the other games ———
const golfDay: Record<string, Mood> = {
  maple: day([0.5, 0.72, 0.95], { ridgeHigh: 0.075, ridgeCol: lin(0.36, 0.44, 0.3), clouds: 0.46, glow: [1.0, 0.72, 0.38] }),
  gull: day([0.56, 0.74, 0.9], { ridgeHigh: 0.03, ridgeCol: lin(0.5, 0.58, 0.6), clouds: 0.5, glow: [0.9, 0.7, 0.42] }),
};
export const golfMood = (sea: boolean): Mood => golfDay[sea ? "gull" : "maple"];
/** Golf's light with a low morning sun off to one side, so trees and golfers throw long shadows. */
export const golfSun = (l: Lighting): Lighting => ({ ...l, fogNear: 110, sunDir: [-0.72, -0.52, l.sunDir[2] > 0 ? 0.46 : -0.46], sunColor: [2.45, 2.0, 1.45], skyAmb: [0.27, 0.34, 0.45], groundAmb: [0.1, 0.13, 0.06], exposure: 0.95 });
export const derbyMood = (): Mood => calm(lin(0.05, 0.07, 0.19), { horizon: lin(0.24, 0.22, 0.4), stars: 0.5, clouds: 0.3, cloudLit: lin(0.2, 0.19, 0.32), cloudShade: lin(0.09, 0.1, 0.22), room: [0.7, 0.68, 0.62], ridge: 4, ridgeHigh: 0.1, ridgeCol: lin(0.09, 0.09, 0.17), dust: lin(0.6, 0.38, 0.22) });
export function sliceMood(env: string, as: V3): Mood {
  const sky = linv(as); // (the plain drawing darkens its sky colour the same way)
  if (env === "sunpeak") return day([0.37, 0.7, 0.94], { zenith: lin(0.06, 0.34, 0.74), horizon: lin(0.36, 0.67, 0.9), ridge: 2, ridgeHigh: 0.26, ridgeCol: lin(0.28, 0.42, 0.6), clouds: 0.4, room: [0.3, 0.3, 0.3] });
  if (env === "greenhouse") return calm(sky, { horizon: lin(0.24, 0.09, 0.32), stars: 0.3, clouds: 0.4, cloudLit: lin(0.36, 0.16, 0.44), cloudShade: lin(0.12, 0.08, 0.24), room: [0.7, 0.4, 0.75], ridge: 4, ridgeHigh: 0.22, ridgeCol: lin(0.1, 0.06, 0.18) });
  if (env === "lunar") return calm(sky, { horizon: lin(0.1, 0.15, 0.32), stars: 1, clouds: 0, room: [0.45, 0.52, 0.8], ridge: 1, ridgeHigh: 0.12, ridgeCol: lin(0.09, 0.12, 0.22) });
  return calm(sky, { horizon: lin(0.04, 0.13, 0.16), room: [0.25, 0.75, 0.7] });
}

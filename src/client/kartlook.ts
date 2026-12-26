/**
 * Light, sky and haze of each Sportle Kart track, for the richer look (surfaces.ts). The sun is
 * placed by the main straight: low and a little to one side of where the karts are heading, so
 * they throw long shadows and the road ahead is bright, without driving straight into it.
 */
import type { Lighting } from "./renderer.ts";
import type { Mood } from "./surfaces.ts";
import type { Track, TrackId } from "../shared/kart.ts";

type V3 = [number, number, number];
const lin = (r: number, g: number, b: number): V3 => [r ** 2.2, g ** 2.2, b ** 2.2];
type Look = Mood & {
  /** Sun: degrees to the right of the main straight, and above the horizon. */
  sun: [number, number];
  sunColor: V3;
  skyAmb: V3;
  groundAmb: V3;
  fog: [number, number];
  exposure: number;
  bloom: number;
};
const DAY: Look = {
  sun: [48, 36],
  sunColor: [2.0, 1.72, 1.34],
  skyAmb: [0.3, 0.38, 0.52],
  groundAmb: [0.13, 0.13, 0.09],
  fog: [85, 216],
  exposure: 1,
  bloom: 0.05,
  zenith: lin(0.16, 0.4, 0.78),
  horizon: lin(0.7, 0.82, 0.92),
  glow: [0.9, 0.66, 0.36],
  clouds: 0.55,
  cloudLit: [1.05, 1.0, 0.94],
  cloudShade: lin(0.62, 0.68, 0.78),
  stars: 0,
  sunDisc: 14,
  ridge: 1,
  ridgeHigh: 0.11,
  ridgeCol: lin(0.27, 0.4, 0.3),
  dust: lin(0.5, 0.42, 0.3),
  dusty: 0.35,
  edgeL: [0, 0, 0],
  edgeR: [0, 0, 0],
};
export const KART_LOOKS: Record<TrackId, Look> = {
  court: DAY,
  // Night, just after rain.
  neon: {
    ...DAY,
    sun: [-35, 42],
    sunColor: [0.2, 0.24, 0.42],
    skyAmb: [0.12, 0.09, 0.2],
    groundAmb: [0.09, 0.04, 0.1],
    fog: [70, 214],
    exposure: 1.25,
    bloom: 0.1,
    zenith: lin(0.03, 0.03, 0.11),
    horizon: lin(0.3, 0.13, 0.36),
    glow: [0.05, 0.05, 0.1],
    clouds: 0.35,
    cloudLit: lin(0.22, 0.13, 0.3),
    cloudShade: lin(0.1, 0.07, 0.17),
    stars: 0.7,
    sunDisc: 6,
    ridge: 4,
    ridgeHigh: 0.2,
    ridgeCol: lin(0.09, 0.06, 0.16),
    dusty: 0,
    edgeL: [0.5, 0.05, 0.32],
    edgeR: [0.03, 0.32, 0.5],
  },
  beach: { ...DAY, sun: [40, 30], sunColor: [2.05, 1.62, 1.12], skyAmb: [0.28, 0.38, 0.5], groundAmb: [0.2, 0.16, 0.1], exposure: 0.92, zenith: lin(0.12, 0.44, 0.8), horizon: lin(0.78, 0.86, 0.88), glow: [1.1, 0.74, 0.36], clouds: 0.42, ridgeHigh: 0.05, ridgeCol: lin(0.35, 0.5, 0.52), dust: lin(0.86, 0.74, 0.54), dusty: 0.55 },
  // Sunset over the roofs.
  skyline: { ...DAY, sun: [32, 21], sunColor: [2.6, 1.46, 0.74], skyAmb: [0.36, 0.31, 0.44], groundAmb: [0.17, 0.11, 0.1], exposure: 1.05, bloom: 0.08, zenith: lin(0.25, 0.27, 0.52), horizon: lin(0.96, 0.6, 0.42), glow: [1.7, 0.72, 0.24], clouds: 0.62, cloudLit: [1.25, 0.66, 0.42], cloudShade: lin(0.42, 0.33, 0.47), sunDisc: 11, ridge: 4, ridgeHigh: 0.17, ridgeCol: lin(0.3, 0.22, 0.31), dust: lin(0.4, 0.36, 0.33), dusty: 0.2 },
  frost: { ...DAY, sun: [55, 24], sunColor: [1.6, 1.36, 1.08], skyAmb: [0.25, 0.34, 0.52], groundAmb: [0.2, 0.24, 0.32], fog: [90, 217], exposure: 0.88, zenith: lin(0.12, 0.34, 0.72), horizon: lin(0.72, 0.82, 0.93), glow: [0.8, 0.58, 0.38], clouds: 0.38, ridge: 2, ridgeHigh: 0.42, ridgeCol: lin(0.33, 0.39, 0.5), dust: lin(0.9, 0.94, 1), dusty: 0.6 },
  // Warm mist between the trees.
  jungle: { ...DAY, sun: [38, 32], sunColor: [2.1, 1.74, 1.1], skyAmb: [0.22, 0.32, 0.3], groundAmb: [0.09, 0.12, 0.05], fog: [48, 208], zenith: lin(0.3, 0.55, 0.7), horizon: lin(0.74, 0.83, 0.72), glow: [1.0, 0.78, 0.36], clouds: 0.7, ridgeHigh: 0.2, ridgeCol: lin(0.16, 0.34, 0.2), dust: lin(0.36, 0.25, 0.14), dusty: 0.95 },
  stadium: { ...DAY, sun: [-50, 40], exposure: 1.02, zenith: lin(0.2, 0.42, 0.78), horizon: lin(0.72, 0.8, 0.9), clouds: 0.5, ridgeHigh: 0.07, dusty: 0.1 },
  canyon: { ...DAY, sun: [42, 22], sunColor: [2.35, 1.6, 0.94], skyAmb: [0.27, 0.32, 0.45], groundAmb: [0.17, 0.1, 0.06], fog: [105, 218], zenith: lin(0.15, 0.36, 0.7), horizon: lin(0.93, 0.79, 0.64), glow: [1.5, 0.8, 0.34], clouds: 0.28, cloudLit: [1.2, 0.98, 0.78], ridge: 3, ridgeHigh: 0.2, ridgeCol: lin(0.62, 0.35, 0.25), dust: lin(0.8, 0.52, 0.33), dusty: 0.9 },
};
export function kartLight(t: Track): Lighting {
  const l = KART_LOOKS[t.def.id];
  let i = 0;
  while (i < t.n - 1 && t.s[i] < t.S0) i++;
  const a = Math.atan2(t.tz[i], t.tx[i]) + (l.sun[0] * Math.PI) / 180,
    e = (l.sun[1] * Math.PI) / 180;
  return {
    sky: l.horizon.map((v) => v ** (1 / 2.2)) as V3,
    fogNear: l.fog[0],
    fogFar: l.fog[1],
    sunDir: [-Math.cos(a) * Math.cos(e), -Math.sin(e), -Math.sin(a) * Math.cos(e)],
    sunColor: l.sunColor,
    skyAmb: l.skyAmb,
    groundAmb: l.groundAmb,
    spots: [],
    exposure: l.exposure,
    bloom: l.bloom,
  };
}

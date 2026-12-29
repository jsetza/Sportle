/**
 * SUNBOUND, Reenacted: what Stormspire does to the landing. From the moment it has come up out of
 * the ground it burns the beach: a ray out of its lower eye that is drawn along the sand or through
 * a ship, burning suns that fall in handfuls, and whatever flies too near it. The Free Companies'
 * own ships answer with shells on the Crown's lines. The server says what is coming and when
 * (`Strike`, in the world's own time) and who was under it; every display draws the same thing from
 * that. Also the low walls on the beach that all of it breaks. Metres from the middle of the shore.
 */
import { clamp, lerp, smooth, type V3 } from "./sunbound.ts";
import { BERTHS, RAZED, roleOf, seeded } from "./sunboundfleet.ts";
import { FRONTS, PIT, armTip } from "./sunboundspire.ts";

export type Strike = {
  id: number;
  /** ray: along the ground from here to there. rain: burning suns, one after another. down: an interceptor caught in the air. salvo: ours, on them. run: one of our interceptors, low over their lines, letting go of everything she has. */
  k: "ray" | "rain" | "down" | "salvo" | "run";
  /** The world's own time it is begun, how long it can be seen coming, and how long it lasts. */
  at: number; warn: number; run: number;
  /** ray: x0, z0, x1, z1. rain, salvo and run: x, z of each. */
  p: number[];
  /** The ship it is the end of. */
  n?: number;
};
export const RAY = { warn: 1.5, run: 1.5, half: 2.1, kill: 3.4, harm: 34 } as const;
export const RAIN = { warn: 2.3, gap: 0.24, kill: 5, r: 2.9, harm: 30 } as const;
export const SALVO = { warn: 1.9, gap: 0.16, kill: 5.4 } as const;
/** A run over their lines: how long she can be heard coming, between one bomb and the next, how many, how far apart (m), how high and fast she is, and how long a bomb falls. */
export const RUN = { warn: 3.4, gap: 0.13, n: 9, step: 5.2, kill: 5.8, high: 46, fall: 1.5 } as const;
export const DOWN = { warn: 1.7, run: 4.6 } as const;
/** When number `i` of a handful lands, seconds after it was begun. */
export const lands = (s: Strike, i: number) => s.warn + i * (s.k === "salvo" ? SALVO.gap : s.k === "run" ? RUN.gap : RAIN.gap);
/** The ship that makes a run, `t` seconds after it was announced: level along the line of her bombs, in from the sea side and away over the town. */
export function bomberAt(s: Strike, t: number): { p: V3; yaw: number; roll: number; pitch: number } {
  const n = s.p.length / 2, x0 = s.p[0], z0 = s.p[1], x1 = s.p[n * 2 - 2], z1 = s.p[n * 2 - 1], l = Math.hypot(x1 - x0, z1 - z0) || 1, dx = (x1 - x0) / l, dz = (z1 - z0) / l, v = l / (Math.max(1, n - 1) * RUN.gap);
  // She is over a place when she lets go, and her bombs keep her speed for a good part of the way.
  const go = t - (RUN.warn - RUN.fall), far = go * v - RUN.fall * v * 0.55, up = RUN.high + 6.4 * Math.max(0, -go) ** 2 + 13 * Math.max(0, go - n * RUN.gap) ** 2;
  return { p: [x0 + dx * far, up, z0 + dz * far], yaw: Math.atan2(dx, -dz), roll: 0.9 * smooth(n * RUN.gap + 0.1, n * RUN.gap + 1.4, go) * (s.id % 2 ? 1 : -1), pitch: go < 0 ? -0.12 : 0.3 * smooth(n * RUN.gap, n * RUN.gap + 1, go) };
}
/** Where the ray is on the ground: null before and after. */
export function rayAt(s: Strike, time: number): { x: number; z: number; u: number } | null {
  const u = (time - s.at - s.warn) / s.run;
  return u < 0 || u > 1 ? null : { x: lerp(s.p[0], s.p[2], u), z: lerp(s.p[1], s.p[3], u), u };
}
/** How far a spot is from the ray's line, and how far along it (0..1). */
export function besideRay(p: readonly number[], x: number, z: number): { off: number; u: number } {
  const dx = p[2] - p[0], dz = p[3] - p[1], l = dx * dx + dz * dz || 1, u = clamp(((x - p[0]) * dx + (z - p[1]) * dz) / l, 0, 1);
  return { off: Math.hypot(x - p[0] - dx * u, z - p[1] - dz * u), u };
}
/** The transports among those it takes stand on the sand, and are burnt there. */
export const onSand = (n: number) => roleOf(n) === "transport";
export const razedAt = (i: number): { n: number; x: number; z: number } | null => { const n = RAZED[i]; return n === undefined ? null : onSand(n) ? { n, x: BERTHS[n][0], z: BERTHS[n][1] } : { n, x: 0, z: 0 }; };
/**
 * An interceptor on its last run: in from the sea over everybody's heads at the tower, caught by the
 * ray over the customs wall, and down in the town beyond. `t` seconds after it was announced.
 */
export function lastRun(n: number, t: number): { p: V3; roll: number; pitch: number; yaw: number; hit: boolean; down: boolean } {
  const s = n % 2 ? 1 : -1, x0 = 26 * s, from: V3 = [x0 - 20 * s, 74, 330], at: V3 = [x0 + 6, 58, 8], yaw = Math.atan2(at[0] - from[0], -(at[2] - from[2]));
  if (t < DOWN.warn) { const u = t / DOWN.warn; return { p: [lerp(from[0], at[0], u), lerp(from[1], at[1], u), lerp(from[2], at[2], u)], roll: 0.25 * s * Math.sin(u * 5), pitch: 0, yaw, hit: false, down: false }; }
  const u = t - DOWN.warn, p: V3 = [at[0] + s * 13 * u, at[1] + 7 * u - 9.6 * u * u, at[2] - 62 * u + 6.5 * u * u];
  return { p, roll: s * (0.6 * u + 1.9 * u * u), pitch: -0.2 * u - 0.12 * u * u, yaw: yaw + 0.3 * s * u, hit: true, down: p[1] < 4 };
}

// ——— low walls on the sand ———
/** Lengths of basalt somebody meant to stop hulls with. A soldier can stand behind one; a sun leaves half of it. x, z, turn. */
export const TEETH: readonly (readonly [number, number, number])[] = [
  [-25, 96, 0.2], [24.5, 94, -0.25], [-24, 74, -0.15], [-4.6, 73.6, 0.1], [6.4, 74.6, -0.1], [24, 78, 0.3], [-33, 86, 0.1], [33, 86, -0.12], [-14.5, 101.5, 0.1], [-32, 68, 0.2], [30, 68, -0.2], [-21, 110, 0.15],
];
export const TOOTH = { w: 3.8, d: 1.1, h: 1.9, rest: 0.55 } as const;
/** Which of them are broken is one number: a bit each. */
export const toothGone = (p: Readonly<Record<string, number>>, i: number) => !!((p.teeth ?? 0) & (1 << i));

// ——— where things come from ———
/** How long a sun is on its way. */
export const SUN_FLIGHT = 1.9;
/** Which arm throws number `i` of a handful. */
export const armOf = (s: Strike, i: number) => FRONTS[(s.id * 3 + i) % FRONTS.length];
/** The mouth it leaves by, at the moment it does. */
export const mouthOf = (s: Strike, i: number): V3 => armTip(armOf(s, i), s.at + lands(s, i) - SUN_FLIGHT, 1);
/** What one arm is doing about all this: drawn back, thrown forward, and slowly up again. */
export function lashOf(list: readonly Strike[], arm: number, time: number): number {
  let best = 0;
  for (const s of list) if (s.k === "rain") for (let i = 0; i < s.p.length / 2; i++) {
    if (armOf(s, i) !== arm) continue;
    const u = time - s.at - lands(s, i) + SUN_FLIGHT, l = u < -1.3 || u > 1.5 ? 0 : u < -0.16 ? -smooth(-1.3, -0.35, u) : u < 0 ? lerp(-1, 1, smooth(-0.16, 0, u)) : 1 - smooth(0.12, 1.5, u);
    if (Math.abs(l) > Math.abs(best)) best = l;
  }
  return best;
}
/** One of ours, over the sea behind everybody, fires on their lines: where a shell starts. */
export const battery = (id: number, i: number): V3 => [lerp(-260, 260, seeded(id, 3)) + i * 7, 150 + 40 * seeded(id, 4), 520 + 60 * seeded(id, 5)];
/** A shell's way there, 0..1: over, and down. */
export function shellAt(a: V3, b: V3, u: number, high: number): V3 { return [lerp(a[0], b[0], u), lerp(a[1], b[1], u) + high * 4 * u * (1 - u), lerp(a[2], b[2], u)]; }
/** How hard the ground shakes under somebody, by how far off the thing that shook it is (0..1). */
export const jolt = (far: number, big: number) => clamp(big / (1 + far / 14), 0, 1);
/** How much of the shore's own ground is broken up round the pit, 0..1. */
export const torn = (x: number, z: number) => 1 - smooth(PIT.r * 0.7, PIT.r * 1.15, Math.hypot(x - PIT.x, z - PIT.z));

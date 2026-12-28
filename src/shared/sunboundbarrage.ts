/**
 * SUNBOUND, Reenacted: the battle over Stormspire. The siege line comes back down to fight it; it
 * answers with a beam that cuts a ship in two, burning suns, rockets and flak, and the ships turn
 * their guns on the gun keeps of the city beyond the crater road. Four ships are lost, always the
 * same four in the same order, and each of them is answered. The server only says when each beam
 * was lit (`lance0`…`lance3`, the world's own time, -1 for long ago); everything else follows from
 * that and the clock, so everybody sees the same ship come down. Nothing here hurts a player: it
 * is all far beyond where anybody can walk. Metres from the middle of the shore.
 */
import { clamp, qaxis, qmul, qrot, smooth, viewRotation, type Q4, type V3 } from "./sunbound.ts";
import { FELLED, seeded } from "./sunboundfleet.ts";
import { TOWN, landAt } from "./sunboundshore.ts";

/** Where each siege ship holds, and which way she faces. The first four are the ones that are lost, in that order. */
export const LINE: readonly { n: number; p: V3; yaw: number }[] = [
  { n: FELLED[0], p: [-142, 146, -352], yaw: 1.25 }, { n: FELLED[1], p: [168, 160, -372], yaw: -1.2 }, { n: FELLED[2], p: [-250, 172, -452], yaw: 1.05 },
  // The last of them stands off over the harbour, behind whoever is looking at the tower and in front of whoever is running from it.
  { n: FELLED[3], p: [74, 158, 268], yaw: -0.95 },
  { n: 71, p: [352, 186, -468], yaw: -1.05 }, { n: 75, p: [-404, 190, -520], yaw: 1.2 }, { n: 80, p: [118, 262, -690], yaw: -0.8 }, { n: 82, p: [-122, 276, -720], yaw: 0.85 },
];
/** Seconds after the beam is lit: when it reaches her, how long it takes to cross her, when she breaks. */
export const LANCE = { charge: 2.4, sweep: 1.5, crack: 3.7, apart: 15 } as const;
/** And the answer: the line's guns come round, all fire at one keep, and it goes. A second one after the last. */
export const ANSWER = { from: 8.6, hit: 10.6, second: 2.6, over: 17 } as const;
/** The gun keeps: middle, metres high, turn. Which beam each is the answer to. */
export const KEEPS: readonly { x: number; z: number; h: number; yaw: number; for: number }[] = [
  { x: -118, z: -540, h: 150, yaw: 0.2, for: 0 }, { x: 146, z: -560, h: 164, yaw: -0.3, for: 1 }, { x: -262, z: -596, h: 158, yaw: 0.5, for: 2 },
  { x: 268, z: -584, h: 146, yaw: -0.5, for: 3 }, { x: 62, z: -606, h: 134, yaw: 0.1, for: 3 },
  // And the outer batteries, nearer and lower: each goes up after the one behind it.
  { x: -60, z: -450, h: 92, yaw: 0.1, for: 0 }, { x: 296, z: -474, h: 108, yaw: -0.4, for: 1 }, { x: -400, z: -380, h: 98, yaw: 0.7, for: 2 }, { x: 96, z: -500, h: 98, yaw: -0.1, for: 3 },
];
/** Places along the hanging city's rim that burn after the third and the fourth: from its own middle, at its streets' height. */
export const RIM: readonly { p: V3; for: number }[] = [{ p: [-168, 6, 150], for: 2 }, { p: [-96, -14, 206], for: 2 }, { p: [176, 10, 140], for: 3 }, { p: [104, -10, 200], for: 3 }];
/** Roofs of the town that catch, two after each: burning iron comes down on them. */
export const STREETS = TOWN.filter((t) => Math.abs(t.x) < 460 && t.z < -90).filter((_, i) => i % 3 === 0).slice(0, 8).map((t, i) => ({ p: [t.x, t.y + t.h, t.z] as V3, for: i >> 1 }));
/** Transports on the beach that are set alight. They are down already, and can be mended. */
export const ALIGHT = [4, 11, 22, 31] as const;

type Props = Readonly<Record<string, number>>;
/** Seconds since beam `i` was lit: null when it hasn't been, and 999 when it was long ago. */
export function lanceAge(p: Props, i: number, time: number): number | null {
  const a = p["lance" + i];
  if (a !== undefined) return a < 0 ? 999 : Math.max(0, time - a);
  return i < (p.felled ?? 0) ? 999 : null;
}
/** When keep `j` goes, seconds after the beam it answers was lit: one after another. */
export const fellAt = (j: number) => ANSWER.hit + ANSWER.second * KEEPS.slice(0, j).filter((k) => k.for === KEEPS[j].for).length;
/** Seconds since keep `j` was brought down, or null while it stands. */
export function keepAge(p: Props, j: number, time: number): number | null {
  const t = lanceAge(p, KEEPS[j].for, time), at = fellAt(j);
  return t === null || t < at ? null : t - at;
}
/** The one beam that is being answered or is still burning, and its age. */
export function lanceNow(p: Props, time: number): { i: number; t: number } | null {
  for (let i = FELLED.length - 1; i >= 0; i--) { const t = lanceAge(p, i, time); if (t !== null && t < ANSWER.over) return { i, t }; }
  return null;
}
/** Where along her the beam is, from her nose to her stern (m), or null when it isn't on her. */
export const cutAt = (t: number): number | null => { const u = (t - LANCE.charge) / LANCE.sweep; return u < 0 || u > 1 ? null : -58 + 116 * u; };
/** Which way she lies, whole. A ship on station is never quite still. */
export function stationOf(i: number, time: number): { p: V3; q: Q4 } {
  const s = LINE[i], w = 0.17 + 0.05 * seeded(s.n, 3);
  return { p: [s.p[0] + 5 * Math.sin(time * w + s.n), s.p[1] + 4 * Math.sin(time * w * 1.3 + s.n * 2), s.p[2]], q: qmul(viewRotation(s.yaw + 0.03 * Math.sin(time * w * 0.7 + s.n), 0), qaxis([0, 0, 1], 0.02 * Math.sin(time * w + 1))) };
}
/** She falls slowly, being very large. */
const G = 3.3;
/** The middle of each half, from her own origin; and how far under it the ground takes hold. */
const HALF: readonly V3[] = [[0, 21, -38], [0, 14, 38]], BED = [10, 6] as const;
const seaOrLand = (x: number, z: number) => Math.max(-9, landAt(clamp(x, -1090, 1090), clamp(z, -615, 690)));
/** One half of ship `i` (0 the nose, 1 the stern), `t` seconds after the beam was lit; `lit` the world's time then. `down`: seconds since it struck the ground, or -1. */
export function halfAt(i: number, half: 0 | 1, t: number, lit = 0): { p: V3; q: Q4; at: V3; down: number } {
  const s = stationOf(i, lit + Math.min(t, LANCE.crack)), u = Math.max(0, t - LANCE.crack), way = half ? 1 : -1, c0 = qrot(s.q, HALF[half]);
  const rest = fallsFor(i, half), v = Math.min(u, rest), out = way * (1.1 * v + 0.12 * v * v), along = qrot(s.q, [0, 0, 1]), side = Math.sign(LINE[i].p[0]) * 1.6 * v;
  const at: V3 = [s.p[0] + c0[0] + along[0] * out + side, s.p[1] + c0[1] - 0.5 * G * v * v, s.p[2] + c0[2] + along[2] * out + (i === 3 ? 6 * v : -1.5 * v)];
  // The nose goes down first; the stern hangs a moment longer and rolls. On the ground each settles the way it lies.
  const pitch = half ? 0.34 * smooth(0.6, 8, v) : -0.46 * smooth(0, 8, v), roll = (half ? 0.5 : -0.26) * smooth(1, 9, v) * (i % 2 ? -1 : 1), q = qmul(s.q, qmul(qaxis([1, 0, 0], pitch), qaxis([0, 0, 1], roll)));
  const o = qrot(q, HALF[half]);
  return { p: [at[0] - o[0], at[1] - o[1], at[2] - o[2]], q, at, down: u > rest ? u - rest : -1 };
}
/** Seconds from breaking to the ground. */
export function fallsFor(i: number, half: 0 | 1): number {
  const s = LINE[i].p, ground = i === 3 ? -7 : seaOrLand(s[0], s[2]);
  return Math.sqrt((2 * Math.max(1, s[1] + HALF[half][1] - ground - BED[half])) / G);
}
/** When half `half` of ship `i` strikes, seconds after the beam was lit. */
export const strikesAt = (i: number, half: 0 | 1) => LANCE.crack + fallsFor(i, half);

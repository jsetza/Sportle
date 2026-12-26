/**
 * SUNBOUND, Reenacted: the Pale Heron, the hanging city of Orris and everywhere else that only the
 * second campaign goes. Measured from the middle of each place (x east, z south, y up), like
 * sunboundplaces.ts. Whatever flies is worked out here from the numbers the server keeps, so a
 * friend in another seat, a replay and a test all see it in the same place.
 */
import { clamp, lerp, smooth } from "./sunbound.ts";
import { box, deck, place, type Place } from "./sunboundplacekit.ts";

// ——— the Pale Heron, hovering in the well of the city ———
/** Where things are aboard: the brake on the starboard sill, the two seats, the gallery aft and what is at the end of it. */
export const HERON = {
  brake: { x: 2.2, z: 1.15, y: 1.12 },
  /** Ren at the brake, and beside Eska at the glass. */
  seat: { x: 1.15, z: 1.35 }, glass: { x: 0.75, z: -1.7 },
  eska: { x: -0.75, z: -1.75 },
  wraps: [{ id: "red0", x: 2.25, z: 8.7, line: 0 }, { id: "red1", x: 2.25, z: 9.9, line: Math.PI / 2 }],
  pedal: { x: 1.75, z: 9.3 },
  /** The opening in the starboard wall that the fork looks out of. */
  bay: { z0: 7.9, z1: 10.9 },
  /** The city's seventh cable, and the prong of the fork that holds it. */
  cable: { x: 8.6, z: 3.3 },
  jaw: { x: 6.4, z: 9.4, y: 0.7 },
};
const heron = place("heron", 16000, -14000, 0, 1, {
  up: 1200, hw: 4, hd: 14,
  boxes: [
    box(-2.65, 0.25, 0.3, 9, 3, { k: "none" }), box(2.65, 4.2, 0.3, 17, 3, { k: "none" }), box(0, -4.1, 5.4, 0.3, 3, { k: "none" }),
    box(0, -3.4, 5, 1.1, 0.95, { k: "none" }), box(-1.45, 4.6, 2.5, 0.25, 3, { k: "none" }), box(-0.25, 8.6, 0.25, 8, 3, { k: "none" }), box(1.2, 12.7, 3, 0.3, 3, { k: "none" }),
    // The two seats.
    box(-0.75, -1.7, 0.75, 0.8, 1.1, { k: "none" }), box(0.2, 2.7, 0.7, 0.7, 1.1, { k: "none" }),
  ],
  floors: [deck(0, 0.25, 5.4, 9, 0, "none"), deck(1.2, 8.7, 3.1, 8.4, 0, "none")],
});

/** The well the Heron hovers in: the middle of the city, seen from aboard. Its inner edge is 70 m off, and the landing pier reaches in from it. */
export const CITY = { x: -20, z: -10, inner: 70, basin: -36 };
/** The seven lift ships: six round the rim, and Seven over the reservoir. Metres from the Heron, and which way each one faces. */
export const SHIPS = Array.from({ length: 7 }, (_, i) => {
  if (i === 6) return { x: CITY.x + 14, y: 330, z: CITY.z + 6, h: 0.35 };
  const a = 0.3 + (i / 6) * Math.PI * 2;
  return { x: CITY.x + Math.sin(a) * 560, y: 385 + (i % 3) * 22, z: CITY.z - Math.cos(a) * 560, h: a + Math.PI / 2 };
});
/** The pier: its deck, the tongue beside the cable, and the sheet of water lying on it. */
export const PIER = { x0: 10.2, x1: 52, z0: -3, z1: 8, y: -1, tongue: { x: 7.7, z0: -3, z1: 2.05 }, pool: { x: 20, z: 2.4, hw: 7.4, hd: 4.6 } };

type Props = Record<string, number>;
/** Seconds since something the server noted in the stage's own time; -1 before it, and long ago once its stage is over. */
export const since = (props: Props, key: string, st: number) => (props[key] === undefined ? -1 : props[key] < 0 ? 999 : Math.max(0, st - props[key]));
/**
 * A lift ship taking the strain, `t` seconds after the winch turns (section 3 of the brief): the
 * jolt of the pulley, the inner vanes, the outer ones 1.2 s later, the ship settling a little, its
 * neighbour correcting a moment after, and only then the load going up.
 */
export function strain(t: number) {
  if (t < 0) return { winch: 0, inner: 0, outer: 0, settle: 0, beside: 0, load: 0 };
  return {
    winch: (Math.PI / 2) * smooth(0, 0.35, t), inner: smooth(0.4, 1.3, t), outer: smooth(1.6, 2.6, t),
    settle: smooth(1.2, 2.2, t) * (1 - 0.65 * smooth(2.6, 4.6, t)), beside: smooth(1.9, 3, t) * (1 - 0.8 * smooth(3.4, 5.4, t)), load: smooth(2.4, 5.2, t),
  };
}
/** The seventh ship losing its outer vanes: it falls at its heavy end first and keeps its way on. */
export const stricken = (t: number) => (t < 0 ? { drop: 0, dip: 0, roll: 0 } : { drop: 26 * smooth(0, 7, t) * (1 - 0.45 * smooth(8, 16, t)), dip: 0.2 * smooth(0.3, 5, t) * (1 - 0.5 * smooth(9, 17, t)), roll: 0.07 * Math.sin(Math.min(t, 9) * 0.8) * Math.exp(-t * 0.18) });
/** How the city hangs: rolled about the pier's end (radians), and lifted (m). */
export function hang(stage: string, props: Props, st: number): { roll: number; dip: number; lift: number } {
  const p = (props.pull ?? 0) - (props.mark ?? 0),
    lost = since(props, "vane", st),
    s = stricken(lost > 900 ? -1 : lost);
  // A city turns slowly: everything heavy in it turns together.
  const rest = stage === "brake" ? (props.brake === undefined ? 0.03 : 0.03 * (1 - smooth(1, 5, since(props, "brake", st)))) : 0;
  return { roll: rest + 0.012 * p + s.roll * 0.3, dip: s.dip * 0.05, lift: -0.4 * s.drop / 26 };
}
/** Where the cage hangs on the seventh cable, above the pier (m), t seconds into the brake stage. */
export const cageFall = (t: number) => Math.max(1.05, 3.6 - 0.16 * t - 0.5 * smooth(2.2, 2.35, t) - 0.45 * smooth(6.1, 6.22, t));
/** The rock's jaw against the fork's, in metres up, over one pass from -half to +half seconds. It is slowest where the two meet. */
export const PASS = [{ half: 5.4, ok: 0.5 }, { half: 6.6, ok: 0.62 }, { half: 8, ok: 0.8 }] as const;
export const jawAt = (pass: number, t: number) => {
  const p = PASS[Math.min(pass, PASS.length - 1)],
    k = t / p.half - 1;
  return k < 0 ? -6 * Math.abs(k) ** 2.6 : 3.2 * k ** 2.6;
};
/** How far along the way to the landing (0 to 1), as the land below is drawn. */
export const landAt = (way: number) => ({ x: lerp(260, 0, smooth(0, 1, way)), y: lerp(-560, -58, smooth(0.05, 1, way) ** 0.8), z: lerp(-3400, 0, smooth(0, 1, way) ** 0.85) });
export const clampWay = (v: number) => clamp(v, 0, 1);

export const ORRIS_PLACES: Place[] = [heron];
export const ORRIS_AT: Record<string, string> = { r_lift: "heron" };

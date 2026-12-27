/**
 * SUNBOUND, Reenacted: the Pale Heron, the hanging city of Orris and everywhere else that only the
 * second campaign goes. Measured from the middle of each place (x east, z south, y up), like
 * sunboundplaces.ts. Whatever flies is worked out here from the numbers the server keeps, so a
 * friend in another seat, a replay and a test all see it in the same place.
 */
import { clamp, lerp, smooth } from "./sunbound.ts";
import { box, deck, place, type Place } from "./sunboundplacekit.ts";
import { AFTER_PLACES } from "./sunboundafter.ts";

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
/** The pier: its deck, the tongue beside the cable, and the sheet of water lying on it. */
export const PIER = { x0: 10.2, x1: 52, z0: -3, z1: 8, y: -1, tongue: { x: 5.4, z0: -3, z1: 4.6 }, pool: { x: 20, z: 2.4, hw: 7.4, hd: 4.6 } };

type Props = Record<string, number>;
/** Seconds since something the server noted in the stage's own time; -1 before it, and long ago once its stage is over. */
export const since = (props: Props, key: string, st: number) => (props[key] === undefined ? -1 : props[key] < 0 ? 999 : Math.max(0, st - props[key]));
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
/** The rock's jaw against the fork's, in metres up, over one pass from -half to +half seconds. It is slowest where the two meet. */
export const PASS = [{ half: 5.4, ok: 0.5 }, { half: 6.6, ok: 0.62 }, { half: 8, ok: 0.8 }] as const;
/** How far along the way to the landing (0 to 1), as the land below is drawn. */
export const landAt = (way: number) => ({ x: lerp(260, 0, smooth(0, 1, way)), y: lerp(-560, -58, smooth(0.05, 1, way) ** 0.8), z: lerp(-3400, 0, smooth(0, 1, way) ** 0.85) });

// ——— the Hanging Quay ———
type XZ = { x: number; z: number };
/** Where things are on the quay. The upper street is level 0, the school's tier six metres under it. */
export const QUAY = {
  low: -6, door: { x: 0, z: 82.6 }, bridge: { z0: 65.5, z1: 80, w: 1.7 }, look: 73.5, kettle: { x: -5, z: 60.4 },
  shed: { x: -16, z: 46, x0: -24, x1: -8, z0: 39.5, z1: 52.5 }, counter: { x: -16, z: 50.2 }, baton: { x: -14, z: 49.6 }, model: { x: -16.5, z: 41.2 },
  shutter: { x: -24, z: 46, w: 4 }, strap: { x: -23.6, z: 46 }, crank: { x: -23.3, z: 49.1 }, shelter: { x: -31, z: 46, x0: -37.5, z0: 39, z1: 53 },
  court: { x: 0, z: 22 }, laundry: { x: -35, z: 6 }, clips: [{ id: "clip0", x: -30, z: 1.4 }, { id: "clip1", x: -30, z: 10.6 }],
  clinic: { x: 36.6, z: 1 }, cart: { x0: 34, x1: 29, z: 2.4 },
  school: { x: 0, z: -28 }, clapper: { x: 2.3, z: -23.1 }, schoolbell: { x: -6, z: -18.4 }, steps: { x: 26.5, z: -9 },
  lift: { x: 9, z: -55, hw: 2.7, hd: 3 }, clamps: [{ x: -1.7, z: 22 }, { x: 1.7, z: 22 }],
  /** The way Tavi walks, a little ahead: to the shed, and later down to the lift. */
  toShed: [[-4.1, 61.2], [-3.2, 55], [-6.2, 47.4], [-11.5, 46.4], [-13, 48.2]] as readonly [number, number][],
  toLift: [[4, 20], [14, 2], [24.5, -8], [26.5, -26], [22, -29], [17.5, -27], [17.5, -12.6], [11, -16], [11, -40], [9.6, -50], [8, -55.6]] as readonly [number, number][],
} as const;
/** Whole houses on the quay: middle, width, depth, height, the height of their feet, and which way their doors look (0 south). */
export const HOMES: readonly (readonly [number, number, number, number, number, number, number])[] = [
  [-32, 60, 13, 9, 7, 0, Math.PI / 2], [-15, 33, 13, 7, 6, 0, 0], [-34, 25, 11, 8, 7.5, 0, Math.PI / 2], [-34, 34.5, 11, 6, 5, 0, Math.PI / 2],
  [34, 20, 11, 11, 7, 0, -Math.PI / 2], [34, 33, 11, 12, 9, 0, -Math.PI / 2], [34, 46.5, 11, 12, 6.5, 0, -Math.PI / 2], [34, 59.5, 11, 11, 8, 0, -Math.PI / 2],
  [-19, -46, 10, 12, 6, -6, Math.PI / 2], [21, -47, 8, 13, 7, -6, -Math.PI / 2], [-19, -30, 9, 10, 5.4, -6, Math.PI / 2],
];
/** Market stalls between the street and the sheltered lane behind their awnings. */
export const STALLS: readonly (readonly [number, number])[] = [[12.4, 59], [12.4, 50.5], [12.4, 42], [12.4, 33.5]];
/** Where people sit in the shelter under customs: rows with a way down the middle. */
export const SEATS: readonly XZ[] = Array.from({ length: 26 }, (_, i) => ({ x: -26.6 - Math.floor(i / 4) * 1.55, z: 46 + (i % 2 ? 1 : -1) * (1.7 + (i % 4 > 1 ? 1.75 : 0)) }));
const { shed: SH, shelter: SL, lift: LF } = QUAY;
/** A spot some way along a path (0 to its length in metres), and which way it goes there. */
export function along(path: readonly (readonly [number, number])[], s: number): XZ & { h: number } {
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1],
      [bx, bz] = path[i],
      l = Math.hypot(bx - ax, bz - az);
    if (s <= l || i === path.length - 1) {
      const k = clamp(s / l, 0, 1);
      return { x: lerp(ax, bx, k), z: lerp(az, bz, k), h: Math.atan2(bx - ax, -(bz - az)) };
    }
    s -= l;
  }
  return { x: path[0][0], z: path[0][1], h: 0 };
}
export const pathLength = (path: readonly (readonly [number, number])[]) => path.reduce((s, [x, z], i) => (i ? s + Math.hypot(x - path[i - 1][0], z - path[i - 1][1]) : 0), 0);
/** The bridge, t seconds after the door opens: its three lengths (0..1), its feet, the rail, the boot that tries it, and when it may be crossed. */
export const BRIDGE = { out: [0.9, 2, 3.1], slide: 0.9, feet: [4.1, 4.5], rail: 4.9, boot: 5.5, ready: 6.6 } as const;

// ——— the reservoir archive ———
/** The hall under the reservoir. The ring is level 0; the pool's floor half a metre under it. */
export const ARCHIVE = {
  lift: { x: 0, z: 50.4 }, intake: { x: 0, z: 44 }, pool: { x: 0, z: 12, hw: 12, hd: 10, y: -0.5 },
  /** The two brass cylinders and the exercise each has in it. */
  cylinders: [{ id: "west", x: -18, z: 8 }, { id: "east", x: 18, z: 8 }],
  desk: { x: 0, z: -11.6 }, chair: { x: 0, z: -15.4 }, wheels: [{ x: -3.6, z: -10.6 }, { x: 3.6, z: -10.6 }],
  /** Each pillar has its own hole cut in it, so people can call them by name. */
  pillars: [{ id: "sun", x: -6.4, z: 15.4 }, { id: "hand", x: 6.4, z: 15.4 }, { id: "fish", x: 0, z: 7.4 }],
  grate: { x: 0, z: 3.4 }, stair: { x: 17.5, z: 27 }, glass: { x: -16, z: -10 }, door: { x: 0, z: -30 },
  berth: { x: 0, z: -62 }, locks: [{ x: -4.2, z: -59 }, { x: 4.2, z: -59 }], eska: { x: 0.9, z: -64.6 }, tavi: { x: -2.3, z: -9 },
} as const;
/** Where the rings on the two wheels start, and where the raised ticks meet (0..4). */
export const RINGS = { start: [0, 4], meet: [3, 1], stops: 5, names: 6 } as const;
const { pool: PO } = ARCHIVE;

/** The cabin the campaign leaves Orris in, and what comes after the throne. */
export const ORRIS_PLACES: Place[] = [heron, ...AFTER_PLACES];
export const ORRIS_AT: Record<string, string> = { r_market: "market", r_return: "dock" };

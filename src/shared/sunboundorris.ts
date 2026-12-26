/**
 * SUNBOUND, Reenacted: the Pale Heron, the hanging city of Orris and everywhere else that only the
 * second campaign goes. Measured from the middle of each place (x east, z south, y up), like
 * sunboundplaces.ts. Whatever flies is worked out here from the numbers the server keeps, so a
 * friend in another seat, a replay and a test all see it in the same place.
 */
import { clamp, lerp, smooth } from "./sunbound.ts";
import { box, deck, place, post, type PBox, type Place } from "./sunboundplacekit.ts";
import { AFTER_PLACES, LAND_BOXES, LAND_FLOORS, LAND_POSTS } from "./sunboundafter.ts";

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
export const PIER = { x0: 10.2, x1: 52, z0: -3, z1: 8, y: -1, tongue: { x: 5.4, z0: -3, z1: 4.6 }, pool: { x: 20, z: 2.4, hw: 7.4, hd: 4.6 } };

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
/** The three bells: what each is, where its rope hangs, and how it strikes (seconds between strokes). */
export const BELLS_OF = [
  { id: "bell0", name: "the laundry", at: { x: -35, z: 6 }, y: 0, beats: [0, 0.32] },
  { id: "bell1", name: "the clinic", at: { x: 36.6, z: 1 }, y: 0, beats: [0] },
  { id: "bell2", name: "the school", at: { x: -6, z: -18.4 }, y: -6, beats: [0, 0.2, 0.4] },
] as const;
/** Rails you can lean on, each from one end to the other and the height of its feet at both. */
export const RAILS: readonly (readonly [number, number, number, number, number, number])[] = [
  [-1.85, 80, -1.85, 65.8, 0, 0], [1.85, 80, 1.85, 65.8, 0, 0],
  [-40, 66, -1.95, 66, 0, 0], [1.95, 66, 40, 66, 0, 0], [-40, 66, -40, -10, 0, 0], [40, 66, 40, -10, 0, 0], [-40, -10, 22.9, -10, 0, 0], [30.1, -10, 40, -10, 0, 0],
  [22.9, -10, 22.9, -26, 0, -3], [30.1, -10, 30.1, -32, 0, -3], [14, -26, 14, -32, -3, -3], [14, -32, 30.1, -32, -3, -3], [21.1, -26, 21.1, -11, -3, -6], [21.1, -26, 22.9, -26, -3, -3],
  [14, -26, 14, -16.4, -3, -5.4],
  [-26, -11, -26, -60, -6, -6], [-26, -60, 26, -60, -6, -6], [26, -60, 26, -33, -6, -6], [14.2, -33, 26, -33, -6, -6],
];
/** A rail is solid where it is drawn: a run of short upright boxes, so a slope has them too. */
const railBoxes = RAILS.flatMap(([x0, z0, x1, z1, y0, y1]) => {
  const long = Math.hypot(x1 - x0, z1 - z0),
    n = y0 === y1 ? 1 : Math.ceil(long / 2.5);
  return Array.from({ length: n }, (_, i): PBox => {
    const k = (i + 0.5) / n,
      y = Math.min(lerp(y0, y1, i / n), lerp(y0, y1, (i + 1) / n));
    return box(lerp(x0, x1, k), lerp(z0, z1, k), Math.max(0.14, Math.abs(x1 - x0) / n), Math.max(0.14, Math.abs(z1 - z0) / n), 1.08 + Math.abs(y1 - y0) / n, { y, k: "none" });
  });
});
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
const wallN = (x0: number, x1: number, z: number, h: number, y = 0) => box((x0 + x1) / 2, z, Math.abs(x1 - x0), 0.4, h, { y, k: "none" }),
  wallW = (z0: number, z1: number, x: number, h: number, y = 0, id?: string) => box(x, (z0 + z1) / 2, 0.4, Math.abs(z1 - z0), h, { y, k: "none", id });
const { shed: SH, shelter: SL, lift: LF } = QUAY;
const quay = place("quay", 18000, -14000, 0, 1, {
  up: 1200, hw: 44, hd: 90,
  boxes: [
    // The Heron's sill, and the crossing that is shut until its far end has found the stone.
    box(-1.9, 82, 0.3, 4.4, 3, { k: "none" }), box(1.9, 82, 0.3, 4.4, 3, { k: "none" }), box(0, 84.2, 4, 0.3, 3, { k: "none" }), box(0, 79.7, 3.6, 0.3, 2.4, { k: "none", id: "bridgegate" }),
    ...railBoxes,
    // Customs: four walls, a street door and a shutter; a counter; the city in small on its table.
    wallN(SH.x0, SH.x1, SH.z0, 5), wallN(SH.x0, SH.x1, SH.z1, 5), wallW(SH.z0, 43.4, SH.x1, 5), wallW(48.6, SH.z1, SH.x1, 5), wallW(SH.z0, 44, SH.x0, 5), wallW(48, SH.z1, SH.x0, 5),
    wallW(44, 48, SH.x0, 4, 0, "shutter"), box(-16, 50.4, 8, 0.8, 1.02, { k: "none" }), box(QUAY.model.x, QUAY.model.z, 4.2, 1.7, 0.92, { k: "none" }),
    // The shelter behind it.
    wallN(SL.x0, SH.x0, SL.z0, 3.4), wallN(SL.x0, SH.x0, SL.z1, 3.4), wallW(SL.z0, SL.z1, SL.x0, 3.4),
    ...HOMES.map(([x, z, w, d, h, y, a]) => (Math.abs(Math.sin(a)) > 0.5 ? box(x, z, d, w, h, { y, k: "none" }) : box(x, z, w, d, h, { y, k: "none" }))),
    ...STALLS.map(([x, z]) => box(x, z, 2, 4.6, 1.05, { k: "none" })),
    // The clinic: a ward open to the street, two beds, and the rails the cart runs on.
    wallN(27, 40, -4, 4.4), wallN(27, 40, 10.6, 4.4), wallW(-4, 10.6, 39.7, 4.4), box(33, 8.6, 2.1, 1, 0.75, { k: "none" }), box(33, -2, 2.1, 1, 0.75, { k: "none" }), box(37.4, 3.6, 1, 2.1, 0.75, { k: "none" }),
    // The laundry's drying frames.
    box(-24.6, -4, 5, 0.3, 2.6, { k: "none" }), box(-24.6, 16, 5, 0.3, 2.6, { k: "none" }),
    // The school: open windows, one doorway, two rows of benches.
    wallN(-9, 9, -35, 4, -6), wallW(-35, -24, -9, 4, -6), wallW(-35, -24, 9, 4, -6), wallN(-9, 1, -24, 1.1, -6), wallN(3.6, 9, -24, 1.1, -6), box(-3.6, -28.4, 5, 0.6, 0.5, { y: -6, k: "none" }), box(-3.6, -31, 5, 0.6, 0.5, { y: -6, k: "none" }),
    // The face the upper street shows the lower, and the wall under the landing.
    box(-2.4, -10.6, 47, 0.8, 6, { y: -6, k: "none" }), box(22, -32.4, 16, 0.4, 3, { y: -6, k: "none" }),
    // The old freight lift.
    wallN(LF.x - LF.hw, LF.x + LF.hw, LF.z - LF.hd, 3.2, -6), wallW(LF.z - LF.hd, LF.z + LF.hd, LF.x - LF.hw, 3.2, -6), wallW(LF.z - LF.hd, LF.z + LF.hd, LF.x + LF.hw, 3.2, -6),
    box(LF.x, LF.z + LF.hd, LF.hw * 2, 0.3, 3.2, { y: -6, k: "none", id: "liftdoor" }),
  ],
  floors: [
    deck(0, 83, 4, 6, 0, "none"), deck(0, 72.7, 3.6, 14.8, 0, "none"), deck(0, 28, 80, 76, 0, "none"),
    deck(26.5, -18, 7.2, 16, -3, "none", 0), deck(22, -29, 16, 6.02, -3, "none"), deck(17.5, -20, 7.2, 12, -3, "none", -6), deck(17.5, -12.4, 7.2, 3.3, -6, "none"),
    deck(-6, -35.5, 40, 49, -6, "none"), deck(20, -46.5, 12, 27, -6, "none"),
  ],
  // The court's four lamps, and the receiver in the middle of it.
  posts: [post(-7, 15, 0.3, 5, "wood"), post(7, 15, 0.3, 5, "wood"), post(-7, 29, 0.3, 5, "wood"), post(7, 29, 0.3, 5, "wood"), post(0, 22, 0.75, 2.6, "wood")],
});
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
const archive = place("archive", 20000, -14000, 0, 1, {
  up: 1200, hw: 26, hd: 74,
  boxes: [
    // The lift you came in by, and the intake passage.
    box(0, 53.4, 6, 0.4, 4, { k: "none" }), box(-3, 47, 0.4, 13, 4, { k: "none" }), box(3, 47, 0.4, 13, 4, { k: "none" }), box(-13.4, 40.4, 21, 0.4, 7, { k: "none" }), box(13.4, 40.4, 21, 0.4, 7, { k: "none" }),
    // The hall.
    box(-24, 9, 0.4, 63, 9, { k: "none" }), box(24, 9, 0.4, 63, 9, { k: "none" }), box(-13.6, -22, 21, 0.4, 9, { k: "none" }), box(13.6, -22, 21, 0.4, 9, { k: "none" }),
    // The corridor out, the door across it, and the berth beyond.
    box(-3, -33.4, 0.4, 23, 4, { k: "none" }), box(3, -33.4, 0.4, 23, 4, { k: "none" }), box(0, ARCHIVE.door.z, 6, 0.5, 4, { k: "none", id: "pdoor" }),
    box(-9.5, -45, 13, 0.4, 5, { k: "none" }), box(9.5, -45, 13, 0.4, 5, { k: "none" }), box(-16, -56, 0.4, 22, 1.1, { k: "none" }), box(16, -56, 0.4, 22, 1.1, { k: "none" }),
    box(-9.4, -67, 13.2, 0.3, 1.1, { k: "none" }), box(9.4, -67, 13.2, 0.3, 1.1, { k: "none" }), box(0, -68.6, 6, 0.3, 3, { k: "none" }), box(-2.7, -67.8, 0.3, 1.8, 3, { k: "none" }), box(2.7, -67.8, 0.3, 1.8, 3, { k: "none" }),
    // The desk, the chair nobody wants, the two wheels, and the rack behind them.
    box(0, ARCHIVE.desk.z - 1, 4.4, 1.2, 1.04, { k: "none" }), box(0, ARCHIVE.chair.z, 1, 1, 1, { k: "none" }), box(-7.2, -20.9, 5, 1.4, 5, { k: "none" }), box(7.2, -20.9, 5, 1.4, 5, { k: "none" }),
    // The control room's glass on the west, the spiral stair on the south-east.
    box(-17, -8.2, 13.6, 0.3, 3.2, { k: "none" }), box(-10.4, -15, 0.3, 13.6, 3.2, { k: "none" }),
    // A grating under the water between the fish and the far steps: while the pool is full it holds, and when it drains it hangs open.
    box(ARCHIVE.grate.x, ARCHIVE.grate.z, 23.6, 0.25, 1.5, { y: -0.5, k: "none", id: "grate" }),
  ],
  floors: [
    deck(0, 47, 6, 13.2, 0, "none"), deck(0, 31.2, 48, 18.4, 0, "none"), deck(-18, 12, 12, 20, 0, "none"), deck(18, 12, 12, 20, 0, "none"), deck(0, -10, 48, 24, 0, "none"),
    deck(PO.x, PO.z, PO.hw * 2, PO.hd * 2, PO.y, "none"),
    deck(0, -33.4, 6, 23, 0, "none"), deck(0, -56, 32, 22.4, 0, "none"), deck(0, -67.8, 5.4, 1.8, 0, "none"),
  ],
  posts: [
    ...ARCHIVE.pillars.map((p) => post(p.x, p.z, 1.05, 7, "wood")), ...ARCHIVE.cylinders.map((c) => post(c.x, c.z, 0.85, 3, "wood")), ...ARCHIVE.wheels.map((w) => post(w.x, w.z - 0.5, 0.42, 1.2, "wood")),
    post(ARCHIVE.stair.x, ARCHIVE.stair.z, 0.5, 8, "wood"), post(-13, 24, 0.5, 3, "wood"),
  ],
});

/** The same quay a year on, and the ground it is let down to. */
const year: Place = { ...quay, id: "year", x: 26000, hd: 200, boxes: [...quay.boxes, ...LAND_BOXES], floors: [...quay.floors, ...LAND_FLOORS], posts: [...quay.posts, ...LAND_POSTS] };
export const ORRIS_PLACES: Place[] = [heron, quay, archive, year, ...AFTER_PLACES];
export const ORRIS_AT: Record<string, string> = { r_lift: "heron", r_quay: "quay", r_witness: "archive", r_market: "market", r_return: "dock", r_line: "year" };

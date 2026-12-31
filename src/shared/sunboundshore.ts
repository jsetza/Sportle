/**
 * SUNBOUND, Reenacted: Orris. The shore a hundred ships came down on, the port behind it, and the
 * capital hanging over the crater inland. It is one country: High Orris really is fifteen hundred
 * metres up the rail from the customs wall, so whatever is won on the beach can be seen from the
 * bridge. Metres from the middle of each place (x east, z south, y up).
 *
 * The shore has ground of its own (`landAt`), used by the server, the army and the model alike.
 * Veyra's dunes, and the shader that draws them, are never shown here.
 */
import { clamp, lerp, smooth } from "./sunbound.ts";
import { box, deck, place, post, type PBox, type PFloor, type PPost, type Place } from "./sunboundplacekit.ts";
import { BASIN, SPIRE_BOXES, SPIRE_FLOORS } from "./sunboundspire.ts";

/** Middle of the shore in the world, and how far its own ground reaches. */
export const SHORE = { x: 30000, z: -14000, hx: 1100, z0: -620, z1: 700 } as const;
/** High Orris, seen from the shore: over the crater, at the top of the rail. `low` is where it hangs until the port is lost. */
export const CROWN = { x: 0, z: -1500, up: 900, low: 430 } as const;

// ——— Seven, where she comes down ———
/** The deck of her bay is this high over the water; the hatch is on her starboard side; the gun is under her nose. */
export const SEVEN = {
  z: 145, deck: 2.2,
  gun: { z: 133.9, y: 1.35 }, cradle: { z: 134.4, w: 2.6, d: 3.2 },
  bay: { z: 146.2, w: 5, d: 17.6 },
  hatch: { x: 2.5, z: 149, w: 3 }, catches: [{ id: "catch0", x: 2.3, z: 148.1, line: 0 }, { id: "catch1", x: 2.3, z: 149.9, line: Math.PI / 2 }],
  /** Where the open hatch reaches the water, and the way forward from there. */
  foot: { x: 8.4, z: 149 }, bar: { x: 0, z: 141.4 },
  maro: { x: 0, z: 138.4, y: 3.5 }, tavi: { x: 0, z: 143.4 },
} as const;
/** The two benches, twelve to a side, and Tavi in the aisle: the twenty-five of Company Seven. */
export const BENCH = Array.from({ length: 24 }, (_, i) => ({ x: i % 2 ? 2 : -2, z: 141.6 + Math.floor(i / 2) * 1.02, side: i % 2 ? 1 : -1 }));

// ——— the port ———
export const PORT = {
  arch: { x: 0, z: 100 }, customs: { x: 0, z: 57 }, yard: { x: -68, z: 2 }, battery: { x: 66, z: -12 }, rail: { x: 0, z: -72 },
  /** The crown's iron standard before the wall, and how far round it has to be held. */
  standard: { x: 0, z: 63.5 }, ring: 8, hold: 12,
  gate: { w: 11 }, plateau: 19, mid: 2.2, low: 0.9,
  /** Two ways round the broken landing foot. */
  left: { x: -17, z: 82 }, right: { x: 17, z: 81 },
  clamps: [{ id: "clamp0", x: -76.4, z: 13 }, { id: "clamp1", x: -59.6, z: 13 }],
  /** The skimmer's way through the yard: from its cradle, through the last shutter. */
  skimmer: { x: -68, z0: 13, z1: -25 }, shutter: { x: -68, z: -17 }, yardGate: { x: -36, z: 8 },
  /** The stairs from the market, the incline from the rail, and the gate in the slab they both meet at. */
  stairs: { x: 38, z0: 20, z1: -20 }, incline: { x: 38, z0: -66, z1: -26 }, slab: { x: 47, z: -23 }, spindle: { x: 66, z: -12 }, captain: { x: 60, z: -20 },
  railRing: 10, railHold: 30, train: { x: 0, z0: -420, z1: -92 },
} as const;
/** A year on: who is asked about what, the two wheels of the receiver in the wall, the table the councils are heard at, and what is left to do. */
export const HOME = {
  yard: { x: -31, z: 8 }, pump: { x: 31, z: 23 }, plate: { x: 6.6, z: 100.5 },
  wheels: [{ x: -9.4, z: 51.4 }, { x: 9.4, z: 51.4 }], start: [4, 1], meet: [1, 3], table: { x: 0, z: 12 }, deed: { x: 0, z: 84.5 + 5.6 },
} as const;
/** A year on, the new hull with the old number, drawn up beside the arch, and where its names can be read. */
export const NEWFORTY = { x: -17.4, z: 82, read: { x: -7.5, z: 90.4 } } as const;
/** A year on: the rail by the street that a child leans on (`x`, `z` its middle, `w` its length), and how high its top is. */
export const KIDRAIL = { x: 5.4, z: -38, w: 4.4, h: 0.92, kid: { x: 6, z: -37.6 } } as const;
/** Where the last thing is done. The endings are 0 open, 1 exile, 2 hollow, 3 sun. */
export const deedAt = (end: number): { x: number; z: number } => (end === 3 ? NEWFORTY.read : HOME.deed);
/** The skimmer, k of the way through the yard. */
export const skimmerAt = (k: number) => lerp(PORT.skimmer.z0, PORT.skimmer.z1, k);

// ——— the ground ———
const hash = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const lumps = (x: number, z: number) => {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return lerp(lerp(hash(i, j), hash(i + 1, j), a), lerp(hash(i, j + 1), hash(i + 1, j + 1), a), b);
};
/** Islands of black rock on the western flats: middle, radius, height. People go round them. */
export const ROCKS: readonly (readonly [number, number, number, number])[] = [
  [-262, 86, 12, 7], [-318, 120, 9, 5], [-372, 72, 15, 10], [-452, 104, 11, 6], [-508, 58, 17, 12], [-590, 112, 12, 7], [-668, 70, 16, 9], [-736, 116, 10, 5], [-214, 58, 9, 6], [212, 92, 8, 5], [420, 112, 11, 6], [560, 96, 13, 8], [690, 118, 10, 6],
];
/** Where the cliff's edge stands east of the port, and where the ground is broken enough to climb it. */
export const cliffZ = (x: number) => 30 + 5 * Math.sin(x * 0.031) + 3 * Math.sin(x * 0.083 + 1);
export const CLIMB = { x0: 262, x1: 352 } as const;
/** Height over the sea, metres, from the middle of the shore. */
export function landAt(x: number, z: number): number {
  // The sea bed, the tidal flats, the beach, and the ground behind the wall.
  const flat = -0.3 + 0.1 * lumps(x / 17, z / 17),
    beach = lerp(flat, 1.5, smooth(116, 68, z)),
    shelf = z > 190 ? -0.055 * (z - 190) : 0;
  let y = beach + Math.max(-14, shelf);
  const mid = lerp(PORT.mid, 4, smooth(-52, -62, z)) + 34 * smooth(-150, -420, z) + 5 * smooth(-130, -200, z) * lumps(x / 60, z / 60);
  // Behind the terminus the rain has nowhere to go: a basin, ankle deep, with the line running out through it.
  const west = smooth(-104, -150, x);
  if (z < 60) {
    const behind = lerp(mid, lerp(1.6, 9, smooth(20, -90, z)) + 26 * smooth(-150, -420, z), west);
    y = lerp(y, behind, smooth(60, lerp(56.5, 20, west), z));
    if (z < BASIN.z1 + 1 && Math.abs(x) < BASIN.x + 3) y = lerp(y, BASIN.floor, smooth(BASIN.z1 + 1, BASIN.z1 - 0.6, z) * smooth(BASIN.x + 3, BASIN.x, Math.abs(x)) * smooth(BASIN.z0 - 14, BASIN.z0, z));
  }
  // The yard is dug down to the tide.
  const yard = smooth(-104, -101, x) * (1 - smooth(-43, -35, x)) * smooth(-36, -33, z) * (1 - smooth(35, 38, z));
  y = lerp(y, PORT.low, yard);
  // The east plateau, eighteen metres over the yard, all the way along.
  if (x > 40) {
    const edge = x < 130 ? lerp(28, cliffZ(x), smooth(100, 130, x)) : cliffZ(x),
      back = 1 - smooth(-78, -112, z) * (1 - smooth(-200, -420, z)) * (1 - smooth(90, 150, x)),
      up = smooth(42, 43.4, x) * smooth(edge + 1.4, edge, z) * lerp(smooth(-62, -60, z), back, smooth(90, 94, x));
    // Broken ground, where a line of people can go up.
    const slope = smooth(CLIMB.x0 - 14, CLIMB.x0, x) * (1 - smooth(CLIMB.x1, CLIMB.x1 + 14, x)),
      ramp = smooth(78, -28, z);
    y = lerp(y, PORT.plateau + 1.4 * lumps(x / 40, z / 40) * smooth(90, 160, x), lerp(up, ramp, slope));
  }
  // Under the landing where the stairs and the incline meet, solid rock: nobody walks out of it into a cliff face.
  if (x > 34 && x < 46 && z > -27 && z < -19) y = Math.max(y, lerp(y, PORT.plateau - 0.1, smooth(34.6, 36, x) * smooth(-26.4, -25.6, z) * (1 - smooth(-20.4, -19.8, z))));
  for (const [rx, rz, r, h] of ROCKS) {
    const d = Math.hypot(x - rx, z - rz);
    if (d < r) y = Math.max(y, lerp(y, h, 1 - smooth(r * 0.55, r, d)) + (lumps(x / 2.7, z / 2.7) - 0.5) * smooth(r, r * 0.8, d));
  }
  return y;
}
/** Of the world's own coordinates: the ground here, or null anywhere else. */
export function shoreGround(x: number, z: number): number | null {
  const u = x - SHORE.x, w = z - SHORE.z;
  return u < -SHORE.hx || u > SHORE.hx || w < SHORE.z0 || w > SHORE.z1 ? null : landAt(u, w);
}
/** The viaduct the high road goes over the port on. */
export const HIGH = { z: -108, y: 17, x0: -300, x1: 300, w: 9 } as const;

const none = (x: number, z: number, w: number, d: number, h: number, y = 0, id?: string): PBox => box(x, z, w, d, h, { y, k: "none", id });
const D = SEVEN.deck;
/** Seven's cabin: walls to stay inside of, the bench rows, and the hatch that has to be cut open. */
export const SEVEN_BOXES: PBox[] = [
  none(-2.7, 146.4, 0.4, 18, 3, D), none(2.7, 143.6, 0.4, 7.8, 3, D), none(2.7, 152.9, 0.4, 4.8, 3, D), none(SEVEN.hatch.x + 0.2, SEVEN.hatch.z, 0.4, SEVEN.hatch.w, 3, D, "hatch"),
  none(0, 155.2, 5.4, 0.4, 3, D), none(-1.9, 137.2, 1.4, 0.4, 3, D), none(1.9, 137.2, 1.4, 0.4, 3, D),
  none(-2.05, 147.4, 0.9, 12.6, 0.5, D), none(2.05, 144.2, 0.9, 5.6, 0.5, D), none(2.05, 152.9, 0.9, 3.4, 0.5, D),
  none(-1.4, SEVEN.cradle.z, 0.2, 3.4, 2, 1.2), none(1.4, SEVEN.cradle.z, 0.2, 3.4, 2, 1.2), none(0, 132.7, 2.8, 0.2, 2, 1.2), none(0, 136.1, 2.8, 0.3, 1.2, 1),
  // Her keel and her belly, for anyone wading underneath, and the tail behind the bay.
  none(0, 148.6, 6, 23, 3.8, -1.8), none(0, 134.4, 2.7, 5, 2.9, -1.8), none(0, 158.4, 6, 6, 7.6, -1.8),
  ...[-1, 1].map((s) => none(s * 2.9, 136.9, 1.6, 1.8, 3.8, -1.8)), ...[[-4.9, 137], [4.9, 137], [-4.9, 155.1], [4.9, 155.7]].map(([x, z]) => none(x, z, 1.7, 1.7, 3.6, -1.8)),
  // Her feet, for anyone going round her outside.
  none(-6.4, 137, 1.8, 2.6, 3), none(6.4, 137, 1.8, 2.6, 3), none(-6.4, 154.6, 1.8, 2.6, 3), none(6.4, 156.6, 1.8, 2.6, 3),
];
export const SEVEN_FLOORS: PFloor[] = [deck(0, SEVEN.bay.z, SEVEN.bay.w + 0.4, SEVEN.bay.d, D, "none"), deck(0, SEVEN.cradle.z, SEVEN.cradle.w, SEVEN.cradle.d, SEVEN.gun.y, "none")];
/** Her hatch, dropped open: a sloped bridge to the shallows on her starboard side. Its high end is at the ship. */
const bridge = (x0: number, x1: number, z: number, w: number, y0: number, y1: number): PFloor[] => {
  // Decks slope north to south; one that slopes east is laid as narrow treads.
  const n = 14;
  return Array.from({ length: n }, (_, i) => deck(lerp(x0, x1, (i + 0.5) / n), z, (x1 - x0) / n + 0.05, w, lerp(y0, y1, (i + 0.5) / n), "none"));
};
const RAMP = bridge(2.5, SEVEN.foot.x, SEVEN.hatch.z, SEVEN.hatch.w - 0.2, D, -0.1);

/** The cliff, as something nobody walks up: in lengths, following its edge, with the broken slope left open. */
const cliffs: PBox[] = Array.from({ length: 98 }, (_, i) => 100 + i * 8).flatMap((x) => (x + 8 > CLIMB.x0 - 8 && x < CLIMB.x1 + 8 ? [] : [none(x + 4, cliffZ(x + 4) + 0.6, 8.4, 2.4, 26, -4)]));
const wallLine = (x0: number, x1: number, z: number, h: number, y = 0, t = 1.6) => none((x0 + x1) / 2, z, x1 - x0, t, h, y);
const G = PORT.gate.w / 2;
export const HOMES: readonly (readonly [number, number, number, number])[] = [[-24, 34, 11, 9], [24, 36, 11, 9], [-25, -30, 10, 12], [24, -44, 9, 10], [-26, 8, 8, 12], [26, 12, 7, 12]];
export const STALLS: readonly (readonly [number, number])[] = [[-9, 24], [9, 18], [-9, 4], [9, -6], [-9, -18], [9, -28]];

// ——— what else stands on the shore ———
// Every piece is written here once. The model is drawn from these numbers and the same numbers stop
// people, shots, sight and the camera, so nothing can be seen and walked through.
const sown = (seed: number) => { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };
/** Middle, width, height, depth, turn (the way a solid turns), and how light its stone is. `y` is the foot of it. */
export type Piece = { x: number; y: number; z: number; w: number; h: number; d: number; yaw: number; tone: number };
const list = (n: number, seed: number, make: (r: () => number, i: number) => Piece | null) => { const r = sown(seed); return Array.from({ length: n }, (_, i) => make(r, i)).filter((p): p is Piece => !!p); };
/** Lengths of sea wall along the western flats, and the squat towers on them. */
export const SEAWALL: readonly (Piece & { tower: boolean })[] = (() => {
  const r = sown(800), out: (Piece & { tower: boolean })[] = [];
  for (const [x0, x1] of [[-760, -420], [-380, -112]] as const) for (let x = x0; x < x1; x += 20) { const z = 26 + 5 * Math.sin(x * 0.02); out.push({ x: x + 10, y: landAt(x, z) - 2, z, w: 20.1, h: 4.6 + r() * 0.8, d: 2.4, yaw: 0, tone: 0.7 + r() * 0.25, tower: r() < 0.28 }); }
  return out;
})();
/** The low town inland: blocks people live and work in. */
export const TOWN = list(90, 801, (r) => { const x = lerp(-780, 800, r()), z = lerp(-60, -300, r()), w = 7 + r() * 12, h = 5 + r() * 14, d = w * (0.6 + r() * 0.7), tone = 0.45 + r() * 0.4; return Math.abs(x) < 118 || /* where the tower comes up */ Math.hypot(x - 96, z + 238) < 78 || Math.abs(z - HIGH.z) < HIGH.w / 2 + d / 2 + 1 ? null : { x, y: landAt(x, z) - 4, z, w, h: h + 4, d, yaw: 0, tone }; });
/** Three crossed irons, to stop a hull: `y` is the ground under them. */
export const TRAPS = list(26, 802, (r) => { const x = lerp(-96, 96, r()), z = lerp(74, 122, r()), yaw = r() * 3; return Math.abs(x) < 9 || Math.abs(Math.abs(x) - 17) < 4.6 || (Math.abs(x) < 26 && Math.abs(z - 100) < 9) ? null : { x, y: landAt(x, z), z, w: 1.5, h: 1.5, d: 1.5, yaw, tone: 1 }; });
export const CRATES = list(22, 803, (r) => ({ x: lerp(-99, -40, r()), y: PORT.low, z: r() < 0.5 ? lerp(-32, -24, r()) : lerp(29, 34, r()), w: 1 + r(), h: 1 + r(), d: 1 + r(), yaw: r(), tone: 1 }));
/** What fell off the arch. */
export const RUBBLE = list(16, 804, (r, i) => ({ x: (i % 2 ? 1 : -1) * (17 + r() * 7), y: 0.2, z: PORT.arch.z + (r() - 0.5) * 14, w: 1.6 + r() * 3, h: 1.2 + r() * 1.8, d: 1.6 + r() * 2, yaw: r() * 3, tone: 0.8 + r() * 0.5 }));
export const BREAKWATERS = [...[-196, 232].flatMap((x, k) => { const r = sown(805 + k), out: Piece[] = []; for (let z = 145; z < 338; z += 5) out.push({ x: x + (r() - 0.5) * 5, y: -1.8, z, w: 5 + r() * 3, h: 3.6 + r() * 1.6, d: 5, yaw: r() * 3, tone: 0.8 + r() * 0.6 }); return out; })];
export const HUTS: readonly (readonly [number, number])[] = [[84, -38], [92, -20], [88, 6]];
/** The legs of the viaduct: how far along, and the ground each stands on. */
export const PIERS: readonly { x: number; y: number; lamp: boolean }[] = Array.from({ length: 24 }, (_, i) => ({ x: HIGH.x0 + 12 + i * 24, y: 0, lamp: i % 2 === 1 })).filter((p) => Math.abs(p.x) > 8).map((p) => ({ ...p, y: landAt(p.x, HIGH.z) })).filter((p) => p.y <= HIGH.y - 2);
/** Lamps in the streets, [x, height of the ground, z]. */
export const STREETLAMPS: readonly (readonly [number, number, number])[] = [...([[-6.8, 44], [6.8, 30], [-6.8, 12], [6.8, -14], [-6.8, -40], [6.8, -56]] as const).map(([x, z]) => [x, PORT.mid, z] as const), ...([[-9.6, -64], [9.6, -64], [-10, -92], [10, -92]] as const).map(([x, z]) => [x, 4, z] as const)];
/** The cliff's own columns, shoulder to shoulder along its edge, with the broken slope left open. `w`, `d` across the foot, `h` to the top. */
export const COLUMNS = list(106, 806, (r, i) => { const x = 108 + i * 7.4 + (r() - 0.5) * 1.6, z = cliffZ(x) + 1 + r() * 1.2; return x > CLIMB.x0 - 9 && x < CLIMB.x1 + 9 ? null : { x, y: -2, z, w: 9.4 + r() * 2, h: 20 + r() * 5, d: 5.6 + r() * 1.4, yaw: 0, tone: 0.8 + r() * 0.7 }; });
const solidOf = (p: Piece, foot = p.y): PBox => none2(p.x, p.z, p.w, p.d, p.y + p.h - foot, foot, p.yaw);
const none2 = (x: number, z: number, w: number, d: number, h: number, y: number, yaw: number): PBox => box(x, z, w, d, h, { y, yaw, k: "none" });
const SCENERY: PBox[] = [
  ...SEAWALL.map((p) => solidOf(p)), ...SEAWALL.filter((p) => p.tower).map((p) => none2(p.x, p.z - 2, 6.4, 6.4, 11, p.y, 0)), ...TOWN.map((p) => solidOf(p)), ...CRATES.map((p) => solidOf(p)),
  // Boulders are round: the solid is what stands inside the stone.
  ...RUBBLE.map((p) => none2(p.x, p.z, p.w * 0.86, p.d * 0.86, p.h * 0.9, p.y - 1, p.yaw)), ...BREAKWATERS.map((p) => solidOf(p)),
  ...COLUMNS.map((p) => none2(p.x, p.z, p.w * 0.86, p.d * 0.86, p.h, p.y, 0)),
  ...HUTS.map(([x, z]) => none2(x, z, 7, 6, 3.8, PORT.plateau, 0)), ...PIERS.map((p) => none2(p.x, HIGH.z, 4.6, 6.8, HIGH.y - 1 - p.y + 2, p.y - 2, 0)),
];
const shore = place("shore", SHORE.x, SHORE.z, 0, 1, {
  hw: 820, hd: 330, gy: 0, walk: [-800, 560, -152, 178], nav: { hw: 108, hd: 160, top: 30 },
  boxes: [
    ...SEVEN_BOXES,
    // The arch: two legs of basalt.
    ...[-12, 12].flatMap((x) => [none(x, PORT.arch.z, 9.4, 5.4, 16, -1), none(x, PORT.arch.z, 6.2, 9.2, 16, -1)]),
    // The landing foot that broke, in the middle of the beach, and what is left of the walkway on its right.
    none(0, 82, 7, 9, 4.2, -1), box(-7.4, 86, 5, 2.4, 1.5, { y: -0.4, yaw: 0.5, k: "none" }), box(8.6, 76, 3, 2.2, 1.3, { yaw: -0.3, k: "none" }),
    // A year on: the desk by the arch, or the new hull.
    none(-1.9, HOME.deed.z - 0.2, 0.9, 1.7, 0.9, -0.2, "@deed"), none(-24.5, NEWFORTY.z, 41, 10.4, 8, -1, "@forty"),
    none(KIDRAIL.x + 0.3, KIDRAIL.z, 0.9, KIDRAIL.w, 1.1, PORT.mid, "@kidrail"),
    // The customs wall, west and east of its opening, and the corners it turns.
    wallLine(-103, -G, PORT.customs.z, 7.4, -1, 2.4), wallLine(G, 44, PORT.customs.z, 7.4, -1, 2.4), none(-G - 1.6, 55, 2.4, 5.6, 9.4, -1), none(G + 1.6, 55, 2.4, 5.6, 9.4, -1),
    // The plateau's foot, all round but for the gate in the slab.
    none(43.6, 5, 2.6, 48, 20.4, -1), none(43.6, -45, 2.6, 34, 20.4, -1), none(43.6, -19.5, 2.6, 1, 19.85, -1), none(43.6, -27, 2.6, 2, 19.85, -1), none(70, 29.2, 54, 2.9, 20, -1), none(70, -62, 54, 2.9, 20, -1),
    // The yard: its walls, the way in from the market, and the shutter at the far end.
    none(-103, 1, 2.7, 72, 9, -1), none(-36, 25, 2.7, 26, 9, -1), none(-36, -16, 2.7, 38, 9, -1), none(-86, -35, 32, 2.7, 9, -1), none(-50, -35, 28, 2.7, 9, -1), none(-86, 36.4, 34, 2.7, 9, -1), none(-50, 36.4, 28, 2.7, 9, -1),
    none(-86.6, PORT.shutter.z, 31, 1.4, 6, 0), none(-49.4, PORT.shutter.z, 25, 1.4, 6, 0), none(PORT.shutter.x, PORT.shutter.z, 9, 0.8, 5, 0, "shutter"),
    none(-90, 10, 7, 15, 3.6, 0), none(-47, -4, 6, 12, 3.2, 0),
    // Homes behind gates, the covered market's stalls, and the sheds at the terminus.
    ...HOMES.map(([x, z, w, d]) => none(x, z, w + 0.3, d + 0.3, 8, 1)), ...STALLS.map(([x, z]) => none(x, z, 3.4, 1.6, 1.1, PORT.mid)),
    none(17, -84, 9, 14, 6, 3), none(-31, -66, 14, 2, 6, 2), none(31, -66, 1, 2, 6, 2), ...SPIRE_BOXES,
    // The slab: a gallery cut through one upright stone, its gate, and the rail of the battery.
    ...[-27.6, -18.4].flatMap((z) => [none(50, z, 8, 3.6, 13, PORT.plateau - 4), none(50, z, 14.6, 1.8, 13, PORT.plateau - 4)]), none(80, 26.6, 74, 0.6, 1.2, PORT.plateau), none(66, -13.6, 2.6, 2.2, 1.2, PORT.plateau),
    // Under the fallen walkway.
    none(PORT.right.x, 82, 3.4, 13.2, 2.9, -1), none(PORT.right.x, 94, 3.4, 5, 1.7, -1),
    // The two ramps' rails.
    none(33.6, 0, 0.5, 40.6, 21, -1), none(33.6, -46, 0.5, 40, 21, -1), none(33.6, -23, 0.5, 7, 21, -1),
    ...cliffs, ...SCENERY,
  ],
  floors: [
    ...SEVEN_FLOORS, ...RAMP, ...SPIRE_FLOORS,
    // The fallen walkway: a way over the shallows on the right.
    deck(PORT.right.x, 92.5, 3.4, 8, 2, "none", 0), deck(PORT.right.x, 82, 3.4, 13.2, 2, "none"), deck(PORT.right.x, 72.4, 3.4, 6.2, 1.2, "none", 2),
    // Stairs and incline, and the landing where they meet.
    deck(PORT.stairs.x, 0, 8.4, 40, PORT.plateau, "none", PORT.mid), deck(PORT.incline.x, -46, 8.4, 40, 4, "none", PORT.plateau), deck(PORT.incline.x + 1.8, -23, 12.6, 6.2, PORT.plateau, "none"),
  ],
  posts: [...TRAPS.map((p) => post(p.x, p.z, 0.75, p.y + 1.5, "none")), ...STREETLAMPS.map(([x, y, z]) => post(x, z, 0.12, y + 4.4, "none")), post(PORT.standard.x + 3.4, PORT.standard.z, 0.3, 9, "none"), post(-60, 26, 0.8, 9, "none"), post(-60, -8, 0.8, 9, "none"), post(-78, 26, 0.8, 9, "none"), post(-78, -8, 0.8, 9, "none"), ...ROCKS.map(([x, z, r]): PPost => post(x, z, r * 0.8, 14, "none"))],
});

// ——— High Orris ———
export const CITY = {
  /** Seven alongside, the bridge she locks onto, and the two wheels in the gatehouse. */
  dock: { x: 0, z: 104 }, bridge: { z0: 92, z1: 40, w: 9 },
  /** Seven's boarding ramp, from under her hatch to the bridge: the floor, its rails and the picture of it (`boardramp`) are all made from this. `gate`: the two posts it bites, and how far out the bridge's own end rail goes. */
  ramp: { z0: 105.4, z1: 91.8, w: 5.2, rail: 1.1, gate: { x: 3.2, z: 91.6, w: 0.8, h: 2.65 } },
  barrier: { x: 0, z: 58 }, gate: { x: 0, z: 26 },
  wheels: [{ x: -8.6, z: 33.4 }, { x: 8.6, z: 33.4 }],
  /** The plaza, its two last standards, the column, and the dais Valech keeps. */
  plaza: { x: 0, z: -16, hw: 33, hd: 38 }, standards: [{ id: "std0", x: -21, z: -8 }, { id: "std1", x: 21, z: -22 }],
  column: { x: 0, z: -34 }, seal: { x: 0, z: -29.6 }, dais: { x: 0, z: -46 }, handles: [{ x: -2.3, z: -34 }, { x: 2.3, z: -34 }],
  arena: { x: 0, z: -18, r: 20 }, record: { x: 0, z: -40 }, heron: { x: 26, z: -49.6 },
  relay: { x: -30, z: -34 },
} as const;
/** Where the rings on the gate wheels start, and where the raised ticks meet. */
export const GATE = { start: [0, 3], meet: [3, 1], stops: 5 } as const;
/** The six cities, in the order they answer, and the pitch of each one's bell. The angle is where it lies round the crater. */
export const CITIES = [
  { name: "Brine", a: -2.5, bell: 196 }, { name: "Leth", a: -1.5, bell: 233 }, { name: "Old Stair", a: -0.55, bell: 262 }, { name: "Coil", a: 0.5, bell: 294 }, { name: "Varo", a: 1.45, bell: 349 }, { name: "Breakwater", a: Math.PI, bell: 147 },
] as const;
const PL = CITY.plaza, RW = CITY.ramp, LONG = RW.z0 - RW.z1;
const crown = place("crown", SHORE.x + CROWN.x, SHORE.z + CROWN.z, 0, 1, {
  up: CROWN.up, gy: CROWN.up, hw: 44, hd: 126,
  boxes: [
    // Seven lies side on to the bridge with her hatch let down on it: her plates behind you, a rail to each side.
    none(0, 105.4, 12, 0.4, 3), ...[-1, 1].flatMap((s) => [
      none((s * (RW.w + 0.2)) / 2, RW.z1 + LONG / 2, 0.4, LONG, RW.rail + 0.1),
      // The bridge is wider than the ramp: a post and a rail close the corner either side, so nobody walks off the end of it.
      none(s * RW.gate.x, RW.gate.z, RW.gate.w, RW.gate.w, RW.gate.h), none((s * (RW.gate.x + CITY.bridge.w / 2)) / 2, CITY.bridge.z0, CITY.bridge.w / 2 - RW.gate.x + 0.4, 0.4, RW.rail + 0.1),
    ]),
    // Bridge rails, and the barrier across the middle that has to be lifted.
    none(-CITY.bridge.w / 2, 66, 0.4, 52, 1.2), none(CITY.bridge.w / 2, 66, 0.4, 52, 1.2), none(0, CITY.barrier.z, 8.6, 0.6, 2.6, 0, "barrier"),
    // The gatehouse: two rooms with a wheel each, and the arch that folds into the street.
    none(-13, 40, 17, 1, 8), none(13, 40, 17, 1, 8), none(-14.4, 33, 1, 14, 8), none(14.4, 33, 1, 14, 8), none(-10.4, CITY.gate.z, 9, 1.4, 9), none(10.4, CITY.gate.z, 9, 1.4, 9), none(0, CITY.gate.z, 12, 1.2, 9, 0, "arch"),
    // Round the plaza: arcades west and east, the hall behind the dais.
    none(-34, -16, 1.4, 80, 10), none(34, -8, 1.4, 64, 10), none(34, -54.5, 1.4, 3, 10), none(-24, 24, 20, 1, 10), none(24, 24, 20, 1, 10), none(-12, -56, 44, 1.4, 12), none(28, -56, 12, 1.4, 1.2),
    none(39, -40, 0.4, 13, 1.1), none(37, -46.8, 5, 0.4, 1.1), none(37, -53.2, 5, 0.4, 1.1),
    // The market balcony's stair wall, benches round the pool, and the relay on the west side.
    none(-26, 12, 1, 12, 1.1), none(26, 6, 1, 12, 1.1), none(CITY.relay.x, CITY.relay.z, 2.6, 2.6, 3.4),
    // Under the dais and its steps is stone: nobody walks in beneath it.
    none(CITY.dais.x, -50.1, 24, 10.6, 0.9),
    // The lectern broken off at the front of it.
    none(CITY.dais.x + 6, -47, 1.1, 0.9, 2.5),
  ],
  floors: [
    deck(0, RW.z1 + LONG / 2, RW.w, LONG + 0.4, 0, "none"), deck(0, 66, CITY.bridge.w, 52.4, 0, "none"), deck(0, 33, 29, 14.6, 0, "none"), deck(PL.x, PL.z, 70, 82, 0, "none"),
    deck(CITY.dais.x, -50, 24, 10.4, 1.2, "none"), deck(CITY.dais.x, -43.4, 12, 3, 1.2, "none", 0), deck(37, -50, 6, 7, 0, "none"),
  ],
  posts: [post(CITY.column.x, CITY.column.z, 1.3, 9, "none"), ...[-24, -8, 8].flatMap((z) => [post(-28, z, 0.8, 9, "none"), post(28, z, 0.8, 9, "none")])],
});
export const WAR_PLACES: Place[] = [shore, crown];
export const WAR_AT: Record<string, string> = { r_drop: "shore", r_shore: "shore", r_crown: "crown", r_line: "shore" };
/** How high the city hangs over the shore, seconds after the port fell (-1 before). */
export const cityUp = (t: number) => (t < 0 ? CROWN.low : lerp(CROWN.low, CROWN.up, smooth(1.5, 40, t)));
/** Whether a spot on the shore's own map is under the sea or in it, and how deep (m). */
export const wet = (x: number, z: number) => Math.max(0, clamp(-landAt(x, z), 0, 20));

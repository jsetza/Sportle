/**
 * SUNBOUND, Reenacted: Stormspire. The places, numbers and shapes of the fight that interrupts the
 * victory on the Black Shore: a tower that rises out of the flooded basin behind the terminus, a
 * bomb on a freight sled, thirty metres of rail, and three kinds of machine. The server decides
 * with these numbers and the pictures are drawn from them. Metres from the middle of the shore.
 */
import { clamp, lerp, smooth, type V3 } from "./sunbound.ts";
import { box, deck, type PBox, type PFloor } from "./sunboundplacekit.ts";

export const SPIRE_STAGES = ["spirewake", "spirebase", "spirepush", "spirelock", "spirerun", "spirefall"] as const;
export const isSpire = (stage: string) => (SPIRE_STAGES as readonly string[]).includes(stage);
/** The flooded basin: how far it reaches, the stone under the water and the water. */
export const BASIN = { x: 34, z0: -150, z1: -99, floor: 3.45, water: 3.75 } as const;
/** The tower's model is made in its own metres, and stands this many times as large. */
export const BIG = 3.8;
/** The model's own numbers: how high, where its body begins, its four legs from its middle, the eye it watches the ground with, and its vents. */
export const BODY = { high: 172, skirt: 13, legs: [[-9, 9], [9, 9], [-9, -9], [9, -9]] as readonly (readonly [number, number])[], leg: 3.6, upper: { y: 116, r: 5.6 }, mid: { y: 34, r: 9.4 }, vents: 62 } as const;
export const SPIRE = {
  /** Where it stands in the end, astride the basin, and how high it is: about six hundred and fifty metres. */
  x: 0, z: -134, high: BODY.high * BIG,
  /** Its body begins this high over the basin; four legs carry it. */
  skirt: BODY.skirt * BIG, legs: BODY.legs.map(([x, z]) => [x * BIG, -134 + z * BIG]) as readonly (readonly [number, number])[], leg: BODY.leg * BIG,
  /** The eye that hunts ships, near its head; and the small one it lets down out of its belly to look at whoever is underneath. */
  upper: { y: BODY.upper.y * BIG, r: BODY.upper.r * BIG, side: -1.6 }, lower: { y: 34, r: 9.4, side: 1.9 },
  /** The ring of vents the falling suns come out of. */
  vents: 62,
} as const;
/** The blue service arch at the hole in the end wall, where the bomb was. */
export const BLUE = { x: 0, z: -98.6, w: 6.4, near: 5 } as const;
export const SLED = {
  x: 0, z0: -100, run: 30, catches: [10, 20], w: 2.3, d: 4.4, h: 1.5,
  /** The handle bar behind it: how far back, and where each pair of hands goes. */
  bar: 3, hands: [-0.62, 0.62],
  /** Metres a second with one, with two; seconds to get there; how far it rolls on by itself at most. */
  speed: 1.25, two: 1.4, gain: 0.5, coast: 0.5,
  /** What Tavi can do alone: hold it, and shuffle it this far at most each time. */
  alone: 0.22, most: 1.5,
  /** Seconds of the last shove, and where in it the thing sticks. */
  seat: 2.6, sticks: 0.62,
  /** How far off the rails' middle it can lean before it scrapes. */
  rub: 0.34, guide: 0.6,
} as const;
/** The sled's middle, `s` metres pushed. */
export const sledAt = (s: number, x = 0): { x: number; z: number } => ({ x: SLED.x + x, z: SLED.z0 - s });
/** Where a pair of hands stands to push. */
export const handleAt = (s: number, i: number, x = 0): { x: number; z: number } => ({ x: SLED.x + x + SLED.hands[i], z: SLED.z0 - s + SLED.bar + 0.55 });
/** The western shed: walls thick enough, a slit that looks at the tower, two doors on the track's side. */
export const VAULT = { x: -16, z: -84, w: 9, d: 14, h: 6, t: 0.7, door: { x: -11.5, z: -80.4, w: 3.4 }, slit: { y0: 1.2, y1: 3.5, w: 6 }, trigger: { x: -16, z: -89.6 }, inside: 0.5 } as const;
export const inVault = (x: number, z: number) => Math.abs(x - VAULT.x) < VAULT.w / 2 - VAULT.t + 0.1 && Math.abs(z - VAULT.z) < VAULT.d / 2 - VAULT.t + 0.1;
/** The way back, lit along the underside of the rail. */
export const RETREAT: readonly (readonly [number, number])[] = [[3.4, -124], [3.6, -112], [2.4, -99], [-2, -92.6], [-8.9, -87.5], [-9.4, -80.4]];

// ——— what can be broken ———
/** Everything the tower can take apart, each with the bit it is remembered by. */
export const BREAKS = [
  /** The rail awning: shelter over the east side of the terminus. */
  { id: "awning", bit: 16, at: [8, -78] },
  { id: "par0", bit: 32, at: [-9.5, -103.4] },
  { id: "par1", bit: 64, at: [9.5, -116] },
  { id: "gantry", bit: 128, at: [15, -104] },
  { id: "butt", bit: 256, at: [-12.5, -119] },
] as const;
export type BreakId = (typeof BREAKS)[number]["id"];
const none = (x: number, z: number, w: number, d: number, h: number, y = 0, id?: string, yaw = 0): PBox => box(x, z, w, d, h, { y, yaw, k: "none", id });
const F = BASIN.floor, V = VAULT;
/** Two rows of low wall to run between, the cracked buttress, and the gantry's feet. */
export const PARAPETS = [{ id: "par0", x: -9.5, z: -103.4, w: 6.2, d: 1.3, h: 3.2 }, { id: "par1", x: 9.5, z: -116, w: 6.2, d: 1.3, h: 3.2 }] as const;
export const BUTTRESS = { x: -12.5, z: -119, w: 3, d: 5.4, h: 6.4 } as const;
export const GANTRY = { x: 15, z: -104, w: 1.4, h: 9 } as const;
export const AWNING = { x: 8, z: -78, w: 8, d: 7, y: 3.5, posts: [[4.4, -81.2], [11.6, -81.2], [4.4, -74.8], [11.6, -74.8]] as readonly (readonly [number, number])[] } as const;
/** Where the empty train ends up: three carriages, thrown off the line. One lies across it, so there is a way round either side. Middle, turn. */
export const THROWN = [{ x: 0.4, z: -86.5, yaw: Math.PI / 2 + 0.06 }, { x: -21.5, z: -107.5, yaw: 0.5 }, { x: 21, z: -113.4, yaw: -0.5 }] as const;
const CAR = { w: 3.6, d: 12, h: 3.6 } as const;
/** What is left where each thing stood: lower, wider, and still in the way. */
const REST: Record<BreakId, readonly PBox[]> = {
  awning: [none(12.2, -77, 2.6, 5, 0.9, 4, "@r_awning", 0.3)],
  par0: [none(-11.6, -103.4, 2, 1.5, 2.1, F, "@r_par0"), none(-7.6, -102.2, 2.6, 1.6, 0.6, F, "@r_par0", 0.4)],
  par1: [none(11.7, -116, 1.8, 1.5, 2.1, F, "@r_par1"), none(7.6, -114.8, 2.6, 1.7, 0.6, F, "@r_par1", -0.3)],
  gantry: [none(19.4, -104.6, 8.4, 1.5, 1.2, F, "@r_gantry", 0.08)],
  butt: [none(-15.2, -121.4, 2.4, 2.2, 1.3, F, "@r_butt", 0.5)],
};
export const RESTS = Object.values(REST).flat();
/** Everything of this fight that stops a body, a shot or a look. */
export const SPIRE_BOXES: PBox[] = [
  // The wall at the end of the line, with the hole the line goes out by.
  none(-(BLUE.w / 2 + 9.4), -97, 18.8, 1.4, 1.4, 4), none(BLUE.w / 2 + 9.4, -97, 18.8, 1.4, 1.4, 4),
  ...[-1, 1].map((s) => none(s * (BLUE.w / 2 + 0.55), BLUE.z, 1.1, 1.8, 6, 3)),
  // The train standing at the end of the line, and what became of it.
  none(0, -106, CAR.w, 26, CAR.h, F, "@train"), ...THROWN.map((c) => none(c.x, c.z, CAR.w, CAR.d, CAR.h, F - 0.4, "@thrown", c.yaw)),
  ...SPIRE.legs.map(([x, z]) => none(x, z, SPIRE.leg, SPIRE.leg, SPIRE.skirt - 4, F - 2, "@spire")),
  // What is left of its two near feet, sheared off.
  ...SPIRE.legs.map(([x, z]) => none(x, z, SPIRE.leg, SPIRE.leg, 11, F - 2, "@stub")),
  // The shed: four walls, the slit in the north one, and the doors.
  none(V.x - V.w / 2 + V.t / 2, V.z, V.t, V.d, V.h, 3), none(V.x, V.z + V.d / 2 - V.t / 2, V.w, V.t, V.h, 3),
  none(V.x, V.z - V.d / 2 + V.t / 2, V.w, V.t, 1 + V.slit.y0, 3), none(V.x, V.z - V.d / 2 + V.t / 2, V.w, V.t, V.h - 1 - V.slit.y1, 4 + V.slit.y1),
  ...[-1, 1].map((s) => none(V.x + s * (V.slit.w / 2 + (V.w - V.slit.w) / 4), V.z - V.d / 2 + V.t / 2, (V.w - V.slit.w) / 2, V.t, V.h, 3)),
  none(V.x + V.w / 2 - V.t / 2, (V.z - V.d / 2 + V.door.z - V.door.w / 2) / 2, V.t, V.door.z - V.door.w / 2 - (V.z - V.d / 2), V.h, 3),
  none(V.x + V.w / 2 - V.t / 2, (V.door.z + V.door.w / 2 + V.z + V.d / 2) / 2, V.t, V.z + V.d / 2 - V.door.z - V.door.w / 2, V.h, 3),
  none(V.x + V.w / 2 - V.t / 2, V.door.z, V.t, V.door.w, V.h - 2.7, 6.7), none(V.x + V.w / 2 - V.t / 2, V.door.z, V.t, V.door.w, V.h, 3, "blastdoor"),
  // What can be broken, whole.
  ...PARAPETS.map((q) => none(q.x, q.z, q.w, q.d, q.h, F, q.id)), none(BUTTRESS.x, BUTTRESS.z, BUTTRESS.w, BUTTRESS.d, BUTTRESS.h, F, "butt"),
  // Beside the buttress a wall runs out to the basin's edge: the way round opens when it breaks.
  none(-24, -119, 20, 1.2, 3, F), none(GANTRY.x, GANTRY.z, GANTRY.w, GANTRY.w, GANTRY.h, F),
  none(GANTRY.x + 8, GANTRY.z, GANTRY.w, GANTRY.w, GANTRY.h, F, "gantry"), ...AWNING.posts.map(([x, z]) => none(x, z, 0.24, 0.24, AWNING.y, 4, "awning")),
  ...RESTS,
  // The kerb along either side of the basin.
  ...[-1, 1].map((s) => none(s * (BASIN.x + 1.4), -120.8, 1.6, 46.8, 1.75, 3)),
  // Where the tower came down: its foot, and three lengths of its shell across the far side of the basin.
  none(0, -138, 21, 13, 2.6, F, "@ruin"), none(-20, -142, 17, 7, 5.4, F, "@ruin", 0.5), none(19, -140, 15, 7, 4.6, F, "@ruin", -0.62),
];
/** The roof of the shed, so nothing that falls comes in. */
export const SPIRE_FLOORS: PFloor[] = [deck(V.x, V.z, V.w, V.d, 9.2, "none")];
export const SPIRE_HERE: Record<string, (m: string, s: string, p: Readonly<Record<string, number>>) => boolean> = {
  "@train": (m, s, p) => m === "r_shore" && s === "return" && !!p.stopped,
  "@thrown": (m, s) => m === "r_shore" && isSpire(s),
  "@spire": (m, s, p) => m === "r_shore" && isSpire(s) && !p.fell,
  "@stub": (m, _s, p) => (m === "r_shore" && !!p.fell) || m === "r_line",
  "@ruin": (m, _s, p) => (m === "r_shore" && !!p.fell) || m === "r_line",
  ...Object.fromEntries(BREAKS.map((b) => ["@r_" + b.id, (m: string, _s: string, p: Readonly<Record<string, number>>) => m === "r_shore" && !!p[b.id]])),
};
/** Roofs that a round falling from above does not come through: middle, half width, half depth, what takes it away. */
const ROOFS: readonly (readonly [number, number, number, number, string])[] = [[0, -108, 40, 4.3, ""], [V.x, V.z, V.w / 2, V.d / 2, ""], [AWNING.x, AWNING.z, AWNING.w / 2, AWNING.d / 2, "awning"], [0, SPIRE.z, 8, 8.4, "fell"]];
/** Under something that holds: the viaduct, the shed, the awning while it stands, the tower's own skirt. */
export const roofed = (x: number, z: number, p: Readonly<Record<string, number>>) => ROOFS.some(([rx, rz, w, d, id]) => Math.abs(x - rx) < w && Math.abs(z - rz) < d && !(id && p[id]));

// ——— what a save keeps ———
/** One whole number: clamps (1, 2), the last catch (0–2, times four), what is broken, how many ships were hit, and whether it is over. */
export type SpireMemo = { clamps: number; catch: number; broken: BreakId[]; ships: number; done: boolean };
export const SPIRE_MOST = 8191;
export function readSpire(v: number): SpireMemo {
  return { clamps: v & 3, catch: Math.min(2, (v >> 2) & 3), broken: BREAKS.filter((b) => v & b.bit).map((b) => b.id), ships: Math.min(HIT_SHIPS.length, (v >> 9) & 7), done: !!(v & 4096) };
}
export const writeSpire = (m: SpireMemo) => m.clamps | (m.catch << 2) | BREAKS.reduce((s, b) => s | (m.broken.includes(b.id) ? b.bit : 0), 0) | (m.ships << 9) | (m.done ? 4096 : 0);
/** Interceptors the upper eye can catch, in the order it does. They lose a fin and leave the fight; none is lost. */
export const HIT_SHIPS = [52, 58, 63, 66] as const;
/** The ones that roll through the gap, turn and turn about. */
export const LUCKY = [54, 61, 68] as const;

// ——— the three attacks ———
export type SpireAttack = {
  id: number;
  k: "hook" | "rake" | "suns";
  /** The world's own time it is announced, how long the warning is, and how long it takes to pass. */
  at: number; warn: number; run: number;
  /** A rake: from here to there. Suns: x, z of each, the first one bursting in the air. A hook: the two hulls, and which is hit (0 neither). */
  p: number[];
  /** For practice: it hurts nobody. */
  soft?: boolean;
  /** Where the rake is stopped, if something solid stops it (0..1 of the way). */
  stop?: number;
};
export const RAKE = { warn: 1.6, run: 1.2, half: 1.35, len: 26, harm: 38 } as const;
export const SUNS = { warn: 2.6, r: 3.1, harm: 44, burst: 0.5 } as const;
export const HOOK = { warn: 2.1, run: 1.3 } as const;
/** How much longer a warning is for each way of playing, and how fast one cycle follows another. */
export const PACE: Readonly<Record<string, { warn: number; rest: number }>> = { story: { warn: 1.35, rest: 1.35 }, warrior: { warn: 1, rest: 1 }, master: { warn: 0.94, rest: 0.72 } };
/** Where the lower eye is, in the shore's own numbers, while it looks along `a`. */
export const eyeAt = (which: "upper" | "lower", a: number): V3 => { const e = SPIRE[which]; return [SPIRE.x + Math.sin(a) * e.r, BASIN.floor + e.y, SPIRE.z + Math.cos(a) * e.r]; };
/** Where the fire is on the ground, `t` seconds after it was announced: null before and after. */
export function rakeAt(a: SpireAttack, time: number): { x: number; z: number; u: number } | null {
  const u = (time - a.at - a.warn) / a.run;
  return u < 0 || u > 1 ? null : { x: lerp(a.p[0], a.p[2], u), z: lerp(a.p[1], a.p[3], u), u };
}
/** Is this spot in the marked strip? `far`: how far from its middle line, `u`: how far along. */
export function inStrip(a: SpireAttack, x: number, z: number, room = 0.3): { u: number; off: number } | null {
  const [x0, z0, x1, z1] = a.p, dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz, u = ((x - x0) * dx + (z - z0) * dz) / l2, off = ((x - x0) * dz - (z - z0) * dx) / Math.sqrt(l2);
  return u >= 0 && u <= 1 && Math.abs(off) < RAKE.half + room ? { u, off } : null;
}
/** Is this spot going to be hurt by it, wherever it is by then? For looking for a way out. */
export const marked = (a: SpireAttack, x: number, z: number, room = 0.45): boolean =>
  a.k === "rake" ? !!inStrip(a, x, z, room) : a.k === "suns" ? sunsOf(a).some((q, i) => i > 0 && Math.hypot(x - q[0], z - q[1]) < SUNS.r + room) : false;
export const sunsOf = (a: SpireAttack): [number, number][] => Array.from({ length: a.p.length / 2 }, (_, i) => [a.p[i * 2], a.p[i * 2 + 1]]);

// ——— the machines ———
export type MachineKind = "crab" | "kite" | "ram";
/** latched, walk, click, pounce, bite · hang, buzz, scan, open · pace, scrape, charge, stuck, turn · dead */
export type MachineState = "latch" | "walk" | "click" | "pounce" | "bite" | "hang" | "buzz" | "scan" | "open" | "scrape" | "charge" | "stuck" | "dead";
export type Machine = { id: number; k: MachineKind; x: number; y: number; z: number; h: number; s: MachineState; /** Seconds in this state, and how long it lasts. */ a: number; span: number; hp: number; /** Which side of the sled, or which way it goes. */ side: number };
export const MACHINE = {
  most: 3,
  crab: { hp: 2, r: 0.75, walk: 2.3, click: 0.95, leap: 9, bite: 2.4, harm: 16, reach: 1.15, near: 5.4 },
  kite: { hp: 1, y: 2.5, high: 6.2, buzz: 1.3, scan: 2.2, open: 2.4, half: 0.42, far: 17, drift: 1.5 },
  ram: { hp: 3, w: 2.1, r: 1.35, pace: 2, scrape: 1.25, charge: 11.5, stuck: 3.6, harm: 34, len: 24 },
} as const;
/** What everybody is told about it: the two eyes' headings, what is being thrown, and the machines. */
export type SpireView = { hi: number; lo: number; a: SpireAttack[]; m: Machine[] };

// ——— the end of it ———
/** Seconds after the trigger. */
export const FALL = { line: 0.18, front: 0.85, passed: 2.2, folds: 6.6, over: 9.4, doors: 10, won: 17 } as const;
/** Three great lengths of shell come down at different times: when, where, and how they lie. */
export const SHELLS = [{ t: 4.4, x: -20, z: -142, yaw: 0.5 }, { t: 5.3, x: 19, z: -140, yaw: -0.62 }, { t: 6.2, x: 0, z: -168, yaw: 0.1 }] as const;
/** Where it comes up out of the ground, the moment the landing's first soldiers are on the sand: behind the battery, in sight of the whole beach. */
export const PIT = { x: 96, z: -238, r: 50 } as const;
/** Seconds after the ground first shakes: when its head breaks through, when it stands at its full height, when the eye over the beach opens, and when it first fires. */
export const RISE = { head: 1.1, up: 7.6, arms: 5.9, eye: 9.3, fire: 10.7 } as const;
/** How far out of the ground it has come, 0..1. It comes fast, and slows as the last of it is lifted. */
export const risen = (t: number) => { const u = clamp((t - RISE.head * 0.4) / (RISE.up - RISE.head * 0.4), 0, 1); return 1 - (1 - u) ** 1.9; };
/** Seconds since the ground first shook, by what the mission remembers: null before, 999 for long ago. */
export function wokenFor(p: Readonly<Record<string, number>>, stage: string, time: number): number | null {
  if (isSpire(stage)) return 999;
  const a = p.wake;
  return a === undefined ? null : a < 0 ? 999 : Math.max(0, time - a);
}
/**
 * Its walk from the pit to the terminus, `t` seconds into the picture of it. Two feet are always down:
 * one pair is lifted over whatever is there and put down half way, then the other, and again.
 * `feet`: each foot from where it belongs under the body. `planted`: how many times a pair has come down.
 */
export const WALK = { up: 26, steps: [[0.6, 1.7], [1.5, 2.8], [2.6, 3.9], [3.7, 5]] as readonly (readonly [number, number])[], over: 5 } as const;
export function strideAt(t: number): { x: number; y: number; z: number; roll: number; pitch: number; feet: V3[]; planted: number } {
  const go = WALK.steps.map(([a, b]) => smooth(a, b, t)), high = WALK.steps.map(([a, b]) => Math.sin(Math.PI * clamp((t - a) / (b - a), 0, 1))),
    pair = [(go[0] + go[2]) / 2, (go[1] + go[3]) / 2], k = (pair[0] + pair[1]) / 2, dx = SPIRE.x - PIT.x, dz = SPIRE.z - PIT.z;
  const feet = BODY.legs.map((_, i): V3 => { const w = i === 0 || i === 3 ? 0 : 1; return [dx * (pair[w] - k), WALK.up * Math.max(high[w], high[w + 2]), dz * (pair[w] - k)]; });
  const lean = high[0] + high[2] - high[1] - high[3];
  return { x: lerp(PIT.x, SPIRE.x, k), y: -5 * Math.abs(pair[0] - pair[1]) * 2, z: lerp(PIT.z, SPIRE.z, k), roll: 0.03 * lean, pitch: 0.035 * Math.max(...high), feet, planted: go.filter((g) => g >= 1).length };
}
/** The eye over the beach, in the shore's own numbers, while it stands at the pit and looks along `a`. */
export const midEye = (a: number): V3 => [PIT.x + Math.sin(a) * BODY.mid.r * BIG, BASIN.floor + BODY.mid.y * BIG, PIT.z + Math.cos(a) * BODY.mid.r * BIG];
/** And the mouths its burning suns come out of. */
export const ventAt = (i: number): V3 => { const a = (i - 1) * 0.72; return [PIT.x + Math.sin(a) * 8.6 * BIG, BASIN.floor + BODY.vents * BIG, PIT.z + Math.cos(a) * 7.8 * BIG]; };
// ——— its arms ———
/**
 * What looks like ribs laid one over another up its sides are arms, folded: three storeys of them,
 * each five sleeves that slide out of one another, swing away from the wall and bend upright again
 * further out, so that it stands there like a hand with too many fingers. Every one ends in a mouth.
 * In the model's own metres: how high it is hung, which way it looks, how large it is, and which
 * length of the tower carries it.
 */
export const ARM = { seg: [12, 11, 10, 8.6, 7.9], shut: 0.58, long: 1.07 } as const;
export const ARMS: readonly { y: number; a: number; s: number; bone: 1 | 2 | 3 }[] = [
  ...[0, 1, 2, 3, 4].map((i) => ({ y: 43, a: 0.63 + (i / 5) * 6.2832, s: 1, bone: 1 as const })),
  ...[0, 1, 2, 3, 4].map((i) => ({ y: 78, a: 0.55 + (i / 5) * 6.2832, s: 0.78, bone: 2 as const })),
  ...[0, 1, 2, 3].map((i) => ({ y: 122, a: 0.1 + (i / 4) * 6.2832, s: 0.56, bone: 3 as const })),
];
/** How thick the tower is at a height of the model. */
export const girthAt = (y: number) => lerp(11.2, 1.1, clamp((y - BODY.skirt) / (BODY.high - BODY.skirt), 0, 1) ** 0.72);
/** How far out one of them is, 0..1 and a little over, `t` seconds after the ground first shook: from the lowest storey up, one after another round it. */
export function armOpen(i: number, t: number): number {
  const u = clamp((t - RISE.arms - 0.75 * (ARMS[i].bone - 1) - 0.17 * (i % 5)) / 2.5, 0, 1);
  return u >= 1 ? 1 : 1 - (1 - u) ** 2.4 * Math.cos(u * 5.4);
}
/** The bend of each joint from upright, open: out, and round, and up. */
const BENDS = [1.2, 0.98, 0.5, 0.02, -0.36] as const;
/**
 * One arm: which way it looks, each sleeve's angle from upright, and where each begins, with the mouth
 * as the last. `lash`: -1 drawn back to strike, 1 thrown forward. From the tower's foot, in the model's metres.
 */
export function armBend(i: number, open: number, time: number, lash = 0): { a: number; th: number[]; at: V3[] } {
  const m = ARMS[i], o = Math.max(0, open), a = m.a + 0.07 * Math.min(1, o) * Math.sin(time * 0.37 + i * 2.1), c = Math.cos(a), s = Math.sin(a), r0 = girthAt(m.y) + 0.5 * m.s, th: number[] = [], at: V3[] = [];
  let out = r0, y = m.y;
  for (let j = 0; j < 5; j++) {
    // The root goes first, and each sleeve after the one that carries it.
    const f = o >= 1 ? o : clamp(o * 1.7 - j * 0.175, 0, 1.2), idle = 0.055 * Math.min(1, f) * j * Math.sin(time * 0.62 + i * 1.7 - j * 0.6), t = lerp(-0.07, BENDS[j], f) + idle + (lash > 0 ? (0.1 + 0.34 * j) * lash : (0.04 + 0.13 * j) * lash) * Math.min(1, f);
    th.push(t);
    at.push([s * out, y, c * out * 0.94]);
    const l = ARM.seg[j] * m.s * (j < 4 ? lerp(ARM.shut, ARM.long, Math.min(1, f)) + 0.05 * Math.max(0, lash) : 1);
    out += Math.sin(t) * l;
    y += Math.cos(t) * l;
  }
  at.push([s * out, y, c * out * 0.94]);
  return { a, th, at };
}
/** Those that can throw something at the shore. */
export const FRONTS = ARMS.map((_, i) => i).filter((i) => Math.cos(ARMS[i].a) > -0.35);
/** A mouth in the shore's own numbers, while it stands at the pit with everything open. */
export const armTip = (i: number, time: number, lash = 0): V3 => { const p = armBend(i, 1, time, lash).at[5]; return [PIT.x + p[0] * BIG, BASIN.floor + p[1] * BIG, PIT.z + p[2] * BIG]; };
/** Metres the blast's edge has run from the foot of it. */
export const frontAt = (t: number) => (t < FALL.line ? 0 : 58 * clamp((t - FALL.line) / (FALL.front - FALL.line), 0, 1) + 90 * Math.max(0, t - FALL.front));

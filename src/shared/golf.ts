/**
 * Sportle Golf: shared types, the two original courses, the practice areas, the ground (surface
 * and height at any point, used by the server's physics and the TV's terrain alike), scoring
 * words, and the phone-side club reader that turns a swing of the phone into a shot.
 *
 * Distances are the game's own metres. The phone measures how fast it turns and which way, never
 * a real club speed or a real ball flight.
 */
import { clamp } from "./types.ts";
import type { Gear, Outfit } from "./types.ts";
import { SwingCapture, deviceAxes } from "./motion.ts";
import type { Vec3 } from "./motion.ts";

// ——————————————————————————— Clubs and surfaces ———————————————————————————

export type ClubId = "driver" | "wood" | "iron" | "wedge" | "putter";
export const CLUB_IDS: ClubId[] = ["driver", "wood", "iron", "wedge", "putter"];
/**
 * speed: ball speed (game m/s) from a full, normal swing; launch: degrees; spin: backspin (rad/s);
 * full: about how far a full swing goes on the fairway with no wind (used for club suggestions).
 */
export const CLUBS: Record<ClubId, { name: string; speed: number; launch: number; spin: number; full: number }> = {
  driver: { name: "Driver", speed: 61, launch: 11, spin: 320, full: 205 },
  wood: { name: "Wood", speed: 52, launch: 13, spin: 360, full: 180 },
  iron: { name: "Iron", speed: 41, launch: 18, spin: 430, full: 148 },
  wedge: { name: "Wedge", speed: 29, launch: 30, spin: 600, full: 98 },
  putter: { name: "Putter", speed: 0, launch: 0, spin: 0, full: 30 },
};
export type Surface = "tee" | "fairway" | "rough" | "sand" | "green" | "water" | "ob";
/**
 * bounce: vertical speed kept on landing; keep: forward speed kept on landing; roll: rolling
 * slow-down (m/s²); lie: share of a full shot's speed when hitting from here; name for the TV.
 */
export const SURF: Record<Surface, { name: string; bounce: number; keep: number; roll: number; lie: number }> = {
  tee: { name: "Tee", bounce: 0.34, keep: 0.72, roll: 1.4, lie: 1 },
  fairway: { name: "Fairway", bounce: 0.34, keep: 0.72, roll: 1.4, lie: 1 },
  rough: { name: "Rough", bounce: 0.22, keep: 0.5, roll: 3.6, lie: 0.86 },
  sand: { name: "Bunker", bounce: 0.04, keep: 0.12, roll: 9, lie: 0.7 },
  green: { name: "Green", bounce: 0.28, keep: 0.68, roll: 0.62, lie: 1 },
  water: { name: "Water", bounce: 0, keep: 0, roll: 99, lie: 1 },
  ob: { name: "Out of bounds", bounce: 0.2, keep: 0.5, roll: 3, lie: 1 },
};
/** Putt strength read from the phone: metres the ball would roll on a flat green. */
export const PUTT_PER_RAD = 3.2;
export const PUTT_MAX = 32;
/** Cup radius (game metres; a touch bigger than a real cup) and the fastest a ball can drop in. */
export const CUP_R = 0.065;
export const CUP_SPEED = 1.7;
export const MAX_STROKES = 10;
export const MAX_GOLFERS = 4;
/** A phone away this long on its turn: the host may let a bot play for it. */
export const WAIT_LIMIT = 30;
export const FLYOVER_TIME = 4.2;
export const RESULT_TIME = 2.4;
export const HOLEOVER_TIME = 5;

// ——————————————————————————— Courses ———————————————————————————

export type P = { x: number; y: number };
/** Ellipse (a = rotation in radians). */
export type Ell = { x: number; y: number; rx: number; ry: number; a?: number };
export type Tree = { x: number; y: number; r: number; h: number };
export type Green = Ell & { h: number; slope: [number, number]; wave: number };
export type Hole = {
  name: string;
  par: number;
  pin: P;
  /** Fairway centreline: [x, y, half-width]. */
  fairway: [number, number, number][];
  green: Green;
  bunkers: Ell[];
  water: Ell[];
  trees: Tree[];
  bounds: { x0: number; x1: number; y0: number; y1: number };
  /** Seaside: beyond this x (on `side`) the ground drops off a cliff into the sea. */
  sea?: { side: 1 | -1; x: number };
  /** Driving range distance boards (metres). */
  markers?: number[];
};
export type CourseId = "maple" | "gull";
export type GolfMode = "course" | "range" | "putting";

/** Small deterministic PRNG for scenery (same trees on every screen). */
export function mulberry(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Spec = {
  name: string;
  par: number;
  fw: [number, number, number][];
  green: [number, number, number, number, number, number, number?];
  pin?: [number, number];
  bunkers?: [number, number, number, number, number?][];
  water?: [number, number, number, number, number?][];
  trees?: [number, number, number?][];
  sea?: { side: 1 | -1; x: number };
  width?: number;
};
/** Build a hole from a compact spec; rough-side trees are placed from a seed so they're the same everywhere. */
function hole(s: Spec, seed: number, wooded: boolean): Hole {
  const [gx, gy, rx, ry, sx, sy, wave] = s.green;
  const pin = s.pin ? { x: gx + s.pin[0], y: gy + s.pin[1] } : { x: gx, y: gy };
  const end = gy + ry + 30;
  const xs = [0, gx, ...s.fw.map((p) => p[0])];
  const w = s.width ?? 62;
  const bounds = { x0: Math.min(...xs) - w, x1: Math.max(...xs) + w, y0: -18, y1: end };
  const h: Hole = {
    name: s.name,
    par: s.par,
    pin,
    fairway: s.fw,
    green: { x: gx, y: gy, rx, ry, a: 0, h: 0.15, slope: [sx, sy], wave: wave ?? 0.08 },
    bunkers: (s.bunkers ?? []).map(([x, y, rx, ry, a]) => ({ x, y, rx, ry, a: a ?? 0 })),
    water: (s.water ?? []).map(([x, y, rx, ry, a]) => ({ x, y, rx, ry, a: a ?? 0 })),
    trees: (s.trees ?? []).map(([x, y, r]) => ({ x, y, r: r ?? 3, h: 9 + (r ?? 3) })),
    bounds,
    sea: s.sea,
  };
  // Scenery trees in the rough, away from the fairway, green, tee and water.
  const rnd = mulberry(seed);
  const n = wooded ? 70 : 26;
  for (let i = 0; i < n * 4 && h.trees.length < n + (s.trees?.length ?? 0); i++) {
    const x = bounds.x0 + 6 + rnd() * (bounds.x1 - bounds.x0 - 12),
      y = 10 + rnd() * (end - 20);
    const surf = surfaceAt(h, x, y);
    if (surf !== "rough") continue;
    if (fairwayDist(h, x, y) < 14 || ellDist(h.green, x, y) < 2.4) continue;
    if (h.water.some((e) => ellDist(e, x, y) < 1.6) || h.bunkers.some((e) => ellDist(e, x, y) < 1.8)) continue;
    // Keep the straight line from the tee to the green clear of scenery.
    if (lineDist(0, 0, pin.x, pin.y, x, y) < 16) continue;
    const r = 2.2 + rnd() * 2.2;
    h.trees.push({ x, y, r, h: 8 + r * 1.8 + rnd() * 3 });
  }
  return h;
}
// ——————————————————————————— The ground ———————————————————————————

/** Normalised distance from an ellipse's centre (< 1 inside). */
export function ellDist(e: Ell, x: number, y: number) {
  const dx = x - e.x,
    dy = y - e.y,
    c = Math.cos(-(e.a ?? 0)),
    s = Math.sin(-(e.a ?? 0));
  const lx = dx * c - dy * s,
    ly = dx * s + dy * c;
  return Math.hypot(lx / e.rx, ly / e.ry);
}
function lineDist(ax: number, ay: number, bx: number, by: number, x: number, y: number) {
  const dx = bx - ax,
    dy = by - ay,
    l = dx * dx + dy * dy || 1;
  const t = clamp(((x - ax) * dx + (y - ay) * dy) / l, 0, 1);
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}
/** How far inside (negative) or outside (positive) the fairway a point is, in metres. */
export function fairwayDist(h: Hole, x: number, y: number) {
  let best = Infinity;
  const f = h.fairway;
  for (let i = 0; i + 1 < f.length; i++) {
    const [ax, ay, aw] = f[i],
      [bx, by, bw] = f[i + 1];
    const dx = bx - ax,
      dy = by - ay,
      l = dx * dx + dy * dy || 1;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / l, 0, 1);
    const d = Math.hypot(x - ax - dx * t, y - ay - dy * t) - (aw + (bw - aw) * t);
    if (d < best) best = d;
  }
  if (f.length === 1) best = Math.hypot(x - f[0][0], y - f[0][1]) - f[0][2];
  return best;
}
const seaEdge = (h: Hole, y: number) => (h.sea ? h.sea.x + Math.sin(y * 0.045) * 7 + Math.sin(y * 0.13) * 2.5 : 0);
/** Beyond the cliff edge (metres past it, > 0 = over the edge). */
export const pastCliff = (h: Hole, x: number, y: number) => (h.sea ? h.sea.side * (x - seaEdge(h, y)) : -Infinity);
export const onTee = (x: number, y: number) => Math.abs(x) < 4 && y > -4 && y < 4;
export function surfaceAt(h: Hole, x: number, y: number): Surface {
  const b = h.bounds;
  if (pastCliff(h, x, y) > 0) return "water";
  if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) return "ob";
  for (const w of h.water) if (ellDist(w, x, y) < 1) return "water";
  for (const s of h.bunkers) if (ellDist(s, x, y) < 1) return "sand";
  if (ellDist(h.green, x, y) < 1) return "green";
  if (onTee(x, y)) return "tee";
  if (h.fairway.length && fairwayDist(h, x, y) < 0) return "fairway";
  return "rough";
}
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** The green's own surface height (its tilt plus a gentle roll). */
export function greenHeight(g: Green, x: number, y: number) {
  return g.h + g.slope[0] * (x - g.x) + g.slope[1] * (y - g.y) + g.wave * Math.sin((x - g.x) / 6.5) * Math.cos((y - g.y) / 8.5);
}
export const WATER_Y = -0.45;
export const SEA_Y = -9;
/** Ground height (metres) at a point: gentle undulation, flat tees, tilted greens, bunkers dug in, ponds and cliffs. */
export function heightAt(h: Hole, x: number, y: number) {
  let z = 0.32 * Math.sin(x * 0.083 + y * 0.031) + 0.24 * Math.sin(y * 0.052 - x * 0.047) + 0.12 * Math.sin(x * 0.21 + y * 0.17);
  // Flatter along the fairway, flat on the tee.
  const fd = h.fairway.length ? fairwayDist(h, x, y) : 99;
  z *= 0.55 + 0.45 * smooth(-6, 6, fd);
  const td = Math.max(Math.abs(x) - 4, Math.abs(y) - 4);
  z = z + (0.22 - z) * (1 - smooth(0, 2.5, td));
  // Green: its own tilted surface, blended in over a few metres around it.
  const gd = ellDist(h.green, x, y);
  if (gd < 1.5) z += (greenHeight(h.green, x, y) - z) * (1 - smooth(1, 1.5, gd));
  for (const s of h.bunkers) {
    const d = ellDist(s, x, y);
    if (d < 1.25) z += d < 1 ? -0.42 * (1 - d * d) - 0.04 : 0.12 * Math.sin((d - 1) * Math.PI * 4);
  }
  for (const w of h.water) {
    const d = ellDist(w, x, y);
    if (d < 1.2) z = Math.min(z, WATER_Y + 0.2 - 1.4 * (1 - smooth(0.9, 1.2, d)));
  }
  const c = pastCliff(h, x, y);
  if (c > -4) z = c < 0 ? z + (c + 4) * 0.12 : Math.max(SEA_Y - 2, 0.5 - c * 4);
  return z;
}
/** Downhill slope (gradient) at a point. */
export function slopeAt(h: Hole, x: number, y: number): [number, number] {
  const e = 0.25;
  return [(heightAt(h, x + e, y) - heightAt(h, x - e, y)) / (2 * e), (heightAt(h, x, y + e) - heightAt(h, x, y - e)) / (2 * e)];
}
/** Compass-free bearing (degrees, 0 = straight down the hole, + = right) from a to b. */
export const bearing = (ax: number, ay: number, bx: number, by: number) => (Math.atan2(bx - ax, by - ay) * 180) / Math.PI;

// ——————————————————————————— The two courses and the practice areas ———————————————————————————

const maple: Spec[] = [
  { name: "First Light", par: 4, fw: [[0, 40, 15], [0, 160, 17], [0, 262, 14]], green: [0, 290, 15, 12, 0.012, -0.008], pin: [3, 2], bunkers: [[-19, 236, 8, 5], [16, 300, 6, 5, 0.4]] },
  { name: "Lily Pond", par: 3, fw: [[0, 112, 9]], green: [4, 142, 14, 11, -0.015, 0.01], pin: [-3, 1], water: [[0, 72, 24, 18]], bunkers: [[-14, 148, 6, 4, 0.5]] },
  { name: "Long Meadow", par: 5, fw: [[0, 40, 16], [0, 200, 18], [26, 300, 15], [44, 404, 13]], green: [48, 432, 16, 12, 0.006, -0.014], pin: [-4, 3], bunkers: [[-20, 214, 9, 5], [24, 182, 7, 5], [60, 420, 6, 4]], water: [[34, 350, 32, 5, 0.25]] },
  { name: "Sand Alley", par: 4, fw: [[0, 40, 14], [-4, 160, 14], [-10, 276, 13]], green: [-12, 300, 14, 12, -0.01, -0.012], bunkers: [[-26, 210, 6, 8], [14, 222, 6, 8], [-28, 296, 5, 6], [4, 314, 6, 4]] },
  { name: "Little Maple", par: 3, fw: [], green: [-5, 118, 12, 10, 0.02, 0], pin: [2, -1], bunkers: [[-18, 110, 5, 4], [6, 104, 6, 3]] },
  { name: "Bend Left", par: 4, fw: [[0, 40, 15], [0, 186, 16], [-34, 284, 13]], green: [-46, 310, 14, 12, -0.012, 0.01], trees: [[-24, 216, 4.5], [-30, 236, 4]], bunkers: [[22, 200, 7, 5]] },
  { name: "Lakeside", par: 4, fw: [[0, 40, 14], [4, 150, 15], [6, 258, 13]], green: [6, 282, 14, 12, 0.014, 0.006], water: [[-38, 160, 16, 92]], bunkers: [[22, 270, 6, 5]] },
  { name: "The Long Climb", par: 5, fw: [[0, 40, 16], [0, 210, 17], [6, 300, 15], [0, 392, 14]], green: [0, 424, 15, 13, 0, -0.018], pin: [-4, -2], bunkers: [[-14, 306, 10, 3, 0.1], [16, 296, 8, 3, -0.1], [18, 430, 5, 6]] },
  { name: "Home Water", par: 4, fw: [[0, 40, 15], [0, 180, 16], [0, 270, 14]], green: [0, 320, 16, 12, -0.008, 0.012], pin: [5, 2], water: [[0, 292, 24, 9]], bunkers: [[-20, 330, 6, 5], [20, 326, 6, 5]] },
];
const gull: Spec[] = [
  { name: "Lighthouse", par: 4, fw: [[0, 40, 15], [6, 160, 15], [10, 256, 13]], green: [10, 280, 14, 12, -0.016, 0.004], sea: { side: 1, x: 44 }, bunkers: [[-14, 226, 6, 5], [24, 272, 5, 5]] },
  { name: "Cliff Carry", par: 3, fw: [[-6, 118, 8]], green: [-6, 148, 13, 11, 0.018, -0.006], pin: [2, 2], water: [[14, 76, 40, 28, 0.3]], bunkers: [[-20, 154, 5, 4]] },
  { name: "Dune Run", par: 4, fw: [[0, 40, 14], [-6, 170, 14], [0, 280, 13]], green: [0, 304, 14, 12, 0.01, 0.014], sea: { side: -1, x: -46 }, bunkers: [[12, 150, 4, 4], [-16, 196, 4, 4], [10, 236, 4, 4], [-10, 318, 5, 4]] },
  { name: "Gull's Flight", par: 5, fw: [[0, 40, 16], [-4, 200, 16], [-30, 312, 15], [-58, 410, 13]], green: [-64, 438, 15, 12, -0.012, -0.012], sea: { side: -1, x: -96 }, bunkers: [[-6, 300, 8, 6], [-46, 416, 5, 5]] },
  { name: "Sea Stack", par: 3, fw: [], green: [8, 134, 12, 10, -0.02, 0.008], pin: [2, 1], sea: { side: 1, x: 30 }, bunkers: [[-6, 124, 5, 4], [-6, 146, 5, 4]] },
  { name: "Wind Tunnel", par: 4, fw: [[0, 40, 13], [8, 170, 13], [4, 296, 12]], green: [4, 322, 14, 11, 0.008, -0.016], sea: { side: 1, x: 48 }, bunkers: [[-14, 246, 6, 5], [22, 316, 5, 6]] },
  { name: "Pot Luck", par: 4, fw: [[0, 40, 15], [0, 160, 15], [-4, 262, 14]], green: [-4, 290, 14, 12, -0.006, 0.016], bunkers: [[-10, 182, 3.5, 3.5], [9, 200, 3.5, 3.5], [-2, 226, 3.5, 3.5], [13, 248, 3.5, 3.5], [-17, 262, 3.5, 3.5], [8, 306, 4, 4]] },
  { name: "Long Shore", par: 5, fw: [[0, 40, 16], [6, 210, 16], [12, 330, 15], [8, 400, 13]], green: [8, 428, 15, 12, 0.012, -0.01], sea: { side: 1, x: 50 }, bunkers: [[-12, 236, 7, 5], [26, 404, 5, 5]] },
  { name: "Harbour Home", par: 4, fw: [[0, 40, 15], [4, 170, 15], [10, 270, 13]], green: [12, 306, 15, 12, -0.01, -0.01], water: [[-8, 282, 18, 12, -0.3]], bunkers: [[30, 300, 5, 6]] },
];
export const COURSES: { id: CourseId; name: string; note: string; holes: Hole[] }[] = [
  { id: "maple", name: "Maple Hollow", note: "Sunny parkland: tree-lined fairways, ponds and white bunkers", holes: maple.map((s, i) => hole(s, 101 + i * 7, true)) },
  { id: "gull", name: "Gull Point", note: "Seaside cliffs: ocean on one side, pot bunkers, more wind", holes: gull.map((s, i) => hole(s, 303 + i * 11, false)) },
];
/** The driving range: one wide fairway with target greens and distance boards. */
export const RANGE: Hole = {
  ...hole({ name: "Driving range", par: 0, fw: [[0, 20, 36], [0, 160, 40], [0, 300, 40]], green: [0, 250, 14, 12, 0, 0, 0], bunkers: [[-26, 140, 6, 4], [22, 196, 6, 4]] }, 7, false),
  markers: [50, 100, 150, 200, 250],
};
/** The putting green: one big, gently rolling green; the cup and the ball move after every putt. */
export const PUTTING: Hole = {
  ...hole({ name: "Putting green", par: 0, fw: [], green: [0, 18, 17, 14, 0.012, -0.008, 0.16], width: 30 }, 9, false),
  bounds: { x0: -40, x1: 40, y0: -18, y1: 54 },
};
export const holeOf = (g: { mode: GolfMode; course: CourseId; hole: number }) =>
  g.mode === "range" ? RANGE : g.mode === "putting" ? PUTTING : (COURSES.find((c) => c.id === g.course) ?? COURSES[0]).holes[g.hole] ?? COURSES[0].holes[0];
export const coursePar = (id: CourseId) => (COURSES.find((c) => c.id === id) ?? COURSES[0]).holes.reduce((s, h) => s + h.par, 0);

// ——————————————————————————— Game state ———————————————————————————

export type BotLevel = "" | "rookie" | "club" | "pro";
export const BOT_NAMES: Record<Exclude<BotLevel, "">, string[]> = {
  rookie: ["Pip Divot", "Dot Sliceworth", "Benny Bounce"],
  club: ["Marge Fairway", "Otto Chipwell", "Fen Lofton"],
  pro: ["Sterling Swift", "Juno Pinseeker", "Ash Greenley"],
};
export type Golfer = {
  id: string;
  name: string;
  hand: "left" | "right";
  outfit: Outfit;
  gear: Gear;
  bot: BotLevel;
  /** A bot plays for this phone until the hole ends (host's choice while the phone is away). */
  botFor: boolean;
  connected: boolean;
  lastSeen: number;
  ready: boolean;
  sensors: boolean;
  calibrated: boolean;
  display: string;
  /** Where this golfer's ball lies on the current hole, and on what. */
  x: number;
  y: number;
  lie: Surface;
  strokes: number;
  holed: boolean;
  picked: boolean;
  /** Spot the last shot was played from (for stroke-and-distance after out of bounds). */
  from: P;
  /** Strokes per hole (null = not played yet). */
  card: (number | null)[];
  /** Aim (degrees from the line to the pin, + = right) and club from the phone. */
  aim: number;
  club: ClubId;
  shots: number;
  /** Lag from the phone's swing to the server (ms, smoothed). */
  lagMs: number;
};
export type Flight = {
  x: number;
  y: number;
  h: number;
  vx: number;
  vy: number;
  vh: number;
  /** Spin vector (rad/s, world x/y/up): backspin about the shot's right-hand axis, sidespin about the vertical. */
  spin: [number, number, number];
  /** Backspin still on the ball (rad/s), for how it checks up on landing. */
  back: number;
  phase: "air" | "roll" | "rest" | "holed" | "water" | "ob";
  bounces: number;
  /** Trees the ball has clipped this shot. */
  tree: number;
  /** First landing spot (for carry), or null while still in the air. */
  land: P | null;
  /** Seconds since the shot was struck. */
  t: number;
};
export type Callout =
  | ""
  | "NICE SHOT"
  | "GREAT SHOT"
  | "ON THE GREEN"
  | "IN THE HOLE"
  | "SPLASH"
  | "OUT OF BOUNDS"
  | "BUNKER"
  | "TREE"
  | "HOLE IN ONE"
  | "ALBATROSS"
  | "EAGLE"
  | "BIRDIE"
  | "PAR"
  | "BOGEY"
  | "DOUBLE BOGEY"
  | "PICKED UP"
  | "LIP OUT"
  | "CLOSE";
export type Shot = {
  by: string;
  name: string;
  club: ClubId;
  /** 0–1.2 (1 = this player's normal full swing), or putt strength in metres. */
  power: number;
  putt: boolean;
  overswing: boolean;
  carry: number;
  total: number;
  /** Sideways finish from the line it started on (metres, + = right). */
  curve: number;
  shape: string;
  height: number;
  /** Distance to the pin after the shot (m). */
  left: number;
  surface: Surface;
  callout: Callout;
  extra: string;
  penalty: number;
  at: number;
  stroke: number;
  hole: number;
};
export type Golf = {
  game: "golf";
  mode: GolfMode;
  course: CourseId;
  hole: number;
  holes: number;
  phase: "lobby" | "flyover" | "aim" | "flight" | "result" | "holeover" | "over";
  phaseAt: number;
  time: number;
  players: Golfer[];
  /** Tee order on the current hole (ids; the best score on the last hole goes first). */
  order: string[];
  turn: number;
  /** Max players (1 = single player). */
  cap: number;
  bot: BotLevel;
  bots: number;
  ball: Flight | null;
  /** Flight path of the current shot: flat [x, y, h, …] every ~0.1 s. */
  trail: number[];
  /** Predicted landing spot of a normal full swing with the current club and aim: [x, y] or []. */
  aimAt: number[];
  shot: Shot | null;
  wind: { x: number; y: number };
  pin: P;
  message: string;
  event: number;
  paused: boolean;
  waitSince: number;
  winners: string[];
  seed: number;
  shots: number;
  /** No wind (quick tests). */
  calm?: boolean;
};

// ——————————————————————————— Scoring ———————————————————————————

export function scoreWord(strokes: number, par: number): Callout {
  if (strokes === 1) return "HOLE IN ONE";
  const d = strokes - par;
  return d <= -3 ? "ALBATROSS" : d === -2 ? "EAGLE" : d === -1 ? "BIRDIE" : d === 0 ? "PAR" : d === 1 ? "BOGEY" : "DOUBLE BOGEY";
}
/** Strokes so far and over/under par for the holes played. */
export function totals(card: (number | null)[], pars: number[]) {
  let strokes = 0,
    par = 0,
    played = 0;
  card.forEach((s, i) => {
    if (s === null || s === undefined) return;
    strokes += s;
    par += pars[i] ?? 0;
    played++;
  });
  return { strokes, toPar: strokes - par, played };
}
export const toParText = (n: number) => (n === 0 ? "E" : n > 0 ? "+" + n : String(n));
/** Club suggestion for a distance from a lie: putter on the green, otherwise the shortest club that gets there. */
export function suggestClub(dist: number, lie: Surface, fromTee: boolean): ClubId {
  if (lie === "green") return "putter";
  const reach = (c: ClubId) => CLUBS[c].full * SURF[lie].lie;
  if (dist <= reach("wedge") * 1.05) return "wedge";
  if (dist <= reach("iron") * 1.04) return "iron";
  if (dist <= reach("wood") * 1.03 || !fromTee) return lie === "sand" ? "iron" : "wood";
  return "driver";
}

// ——————————————————————————— Reading a swing on the phone ———————————————————————————
//
// Grip: the phone in both hands like a club grip, screen facing you, top edge pointing down at
// the ball. Pressing SWING takes the address: from the phone's pose right then, the target line
// (the phone's short side, which faces the target like a club face) and "away from you" (the
// screen points back at you). During the swing the clubhead's direction of travel is the rotation
// rate crossed with the phone's long axis. The backswing goes away from the target; the shot is
// read at the downswing's fastest point (SwingCapture), so power comes from that peak relative to
// the player's own normal swing, the path from where the head was travelling (toward the target
// and out, or across and in), and the face from how far the phone has turned about its long axis
// since address. Everything is an estimate of intent from rotation, not a measured club or ball.

export type GolfSwing = {
  /** Peak speed ÷ this player's normal swing (1 = normal; capped at OVERSWING). */
  power: number;
  /** −1..1: + = in-to-out (draws for the player), − = out-to-in (fades). */
  path: number;
  /** −1..1: + = face open (slices for the player), − = closed (hooks). */
  face: number;
  /** Seconds from the start of the backswing to the strike. */
  tempo: number;
  /** Peak rotation speed (rad/s). */
  peak: number;
  /** Putting: metres the stroke would roll the ball on a flat green. */
  putt: number;
};
export const OVERSWING = 1.2;
/** Below this share of the normal swing, a held swing doesn't hit (gentle waves). */
export const MIN_POWER = 0.22;
/** Rotation speeds (rad/s) for a downswing to count. */
export const SWING_MIN_RAD = 3.2;
export const PUTT_MIN_RAD = 0.2;
export const DEFAULT_NORMAL = 13;
export const PATH_DEG = 10;
export const FACE_DEG = 14;
const vdot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vcross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const hnorm = (v: Vec3): Vec3 | null => {
  const l = Math.hypot(v[0], v[1]);
  return l < 0.2 ? null : [v[0] / l, v[1] / l, 0];
};
export type ClubSample = { t: number; alpha: number; beta: number; gamma: number; ra: number; rb: number; rg: number };
/** Is the phone held at address (top edge pointing down)? */
export const atAddress = (alpha: number, beta: number, gamma: number) => deviceAxes(alpha, beta, gamma).Y[2] < -0.55;
export class ClubReader {
  /** This player's normal full swing peak (rad/s), learned from the practice swings. */
  normal = DEFAULT_NORMAL;
  hand: 1 | -1 = 1;
  putting = false;
  private T: Vec3 | null = null;
  private F: Vec3 = [0, 1, 0];
  private face0 = 0;
  private back = false;
  private backAt = 0;
  private cap = new SwingCapture();
  private downAt = 0;
  private lastT = 0;
  /** The downswing's readings (time, forward speed, path°, face°), to read the strike between samples. */
  private down: { t: number; rad: number; path: number; face: number }[] = [];
  /** Live readout for the phone's meter: current head speed and which part of the swing. */
  live = { rad: 0, stage: "idle" as "idle" | "address" | "back" | "down" };
  get armed() {
    return !!this.T;
  }
  /** Take the address from the phone's pose now. False if the top edge isn't pointing down. */
  address(alpha: number, beta: number, gamma: number) {
    const { X, Y, Z } = deviceAxes(alpha, beta, gamma);
    if (Y[2] > -0.55) return false;
    const away = hnorm([-Z[0], -Z[1], 0]);
    const tgt = hnorm([X[0] * this.hand, X[1] * this.hand, 0]);
    if (!tgt) return false;
    // "Away from you" is the horizontal at right angles to the target line, on the screen's far side.
    let F: Vec3 = [-tgt[1], tgt[0], 0];
    if (away && vdot(F, away) < 0) F = [-F[0], -F[1], 0];
    this.T = tgt;
    this.F = F;
    this.face0 = this.faceDeg(X);
    this.back = false;
    this.backAt = 0;
    this.downAt = 0;
    this.lastT = 0;
    this.cap.cancel();
    this.live = { rad: 0, stage: "address" };
    return true;
  }
  cancel() {
    this.T = null;
    this.cap.cancel();
    this.live = { rad: 0, stage: "idle" };
  }
  private faceDeg(X: Vec3) {
    const f: Vec3 = [X[0] * this.hand, X[1] * this.hand, X[2] * this.hand];
    return (Math.atan2(vdot(f, this.F), vdot(f, this.T!)) * 180) / Math.PI;
  }
  /** Feed one sensor reading while SWING is held. Returns the shot once the downswing has peaked. */
  feed(s: ClubSample): GolfSwing | null {
    if (!this.T) return null;
    const { X, Y, Z } = deviceAxes(s.alpha, s.beta, s.gamma);
    const r = Math.PI / 180;
    const w: Vec3 = [
      (X[0] * s.rb + Y[0] * s.rg + Z[0] * s.ra) * r,
      (X[1] * s.rb + Y[1] * s.rg + Z[1] * s.ra) * r,
      (X[2] * s.rb + Y[2] * s.rg + Z[2] * s.ra) * r,
    ];
    const v = vcross(w, Y);
    const rad = Math.hypot(v[0], v[1], v[2]);
    const along = rad > 1e-6 ? vdot(v, this.T) / rad : 0;
    this.live.rad = rad;
    const putt = this.putting;
    const backMin = putt ? 0.12 : 1.2;
    if (along < -0.4 && rad > backMin && !this.cap.active) {
      if (!this.back) this.backAt = s.t;
      this.back = true;
      this.live.stage = "back";
    }
    const trigger = putt ? PUTT_MIN_RAD : Math.max(SWING_MIN_RAD, this.normal * MIN_POWER);
    if (!this.cap.active && this.back && along > 0.4 && rad > trigger) {
      // The window spans the whole downswing so the peak is read wherever it falls.
      this.cap.start(s.t, 30, putt ? 420 : 260);
      this.downAt = s.t;
      this.down = [];
      this.live.stage = "down";
    }
    if (this.cap.active) {
      const pathDeg = (Math.atan2(vdot(v, this.F), Math.max(1e-6, vdot(v, this.T))) * 180) / Math.PI;
      // Path and face are read at the fastest point (the strike), carried in the sample's path/pitch.
      this.cap.add({
        t: s.t,
        rad: along > 0 ? rad : 0,
        strength: 0,
        direction: 0,
        side: pathDeg,
        path: { side: pathDeg, up: 0 },
        face: 1,
        pitch: this.faceDeg(X) - this.face0,
        roll: 0,
        yaw: 0,
      });
      this.down.push({ t: s.t, rad: along > 0 ? rad : 0, path: pathDeg, face: this.faceDeg(X) - this.face0 });
      if (this.cap.ready(s.t)) {
        this.cap.finish();
        const shot = strikeOf(this.down);
        const tempo = this.backAt ? (s.t - this.backAt) / 1000 : 0;
        this.cancel();
        const power = clamp(shot.rad / this.normal, 0, OVERSWING);
        return {
          power: Math.round(power * 1000) / 1000,
          path: Math.round(clamp(shot.path / PATH_DEG, -1, 1) * 1000) / 1000,
          face: Math.round(clamp(shot.face / FACE_DEG, -1, 1) * 1000) / 1000,
          tempo: Math.round(tempo * 100) / 100,
          peak: Math.round(shot.rad * 100) / 100,
          putt: putt ? Math.round(clamp(shot.rad * PUTT_PER_RAD, 0, PUTT_MAX) * 10) / 10 : 0,
        };
      }
    }
    this.lastT = s.t;
    return null;
  }
}
/**
 * The strike from the downswing's readings: the fastest moment found between samples (a parabola
 * through the fastest reading and its neighbours), with path and face read at that moment. So a
 * phone sending 60 readings a second and one sending 120 read the same swing the same way.
 */
export function strikeOf(d: { t: number; rad: number; path: number; face: number }[]) {
  if (!d.length) return { rad: 0, path: 0, face: 0 };
  let i = 0;
  for (let k = 1; k < d.length; k++) if (d[k].rad > d[i].rad) i = k;
  if (i === 0 || i === d.length - 1) return { rad: d[i].rad, path: d[i].path, face: d[i].face };
  const y0 = d[i - 1].rad,
    y1 = d[i].rad,
    y2 = d[i + 1].rad;
  const den = y0 - 2 * y1 + y2;
  const off = den < 0 ? clamp((0.5 * (y0 - y2)) / den, -0.5, 0.5) : 0;
  const rad = y1 - 0.25 * (y0 - y2) * off;
  const j = off < 0 ? i - 1 : i + 1,
    k = Math.abs(off);
  return { rad, path: d[i].path + (d[j].path - d[i].path) * k, face: d[i].face + (d[j].face - d[i].face) * k };
}
/** Practice swings: the normal swing speed is the average peak of the two (sensible range only). */
export function learnNormal(peaks: number[]): { ok: true; normal: number } | { ok: false; reason: string } {
  if (peaks.length < 2) return { ok: false, reason: "Take two practice swings" };
  const avg = peaks.reduce((a, b) => a + b, 0) / peaks.length;
  if (avg < 5) return { ok: false, reason: "Swing a little harder: a normal, full swing" };
  if (Math.max(...peaks) > 2.2 * Math.min(...peaks)) return { ok: false, reason: "The two swings were very different. Try two normal swings again" };
  return { ok: true, normal: clamp(Math.round(avg * 10) / 10, 5, 40) };
}
/** How a shot curved, in words, for the readouts. */
export function shapeWord(curve: number, dist: number, hand: "left" | "right" = "right") {
  const k = dist > 20 ? curve / Math.max(30, dist) : 0;
  const a = Math.abs(k);
  if (a < 0.025) return "Straight";
  // Fade/slice curve away from the player's front (right for right-handers), draw/hook toward it.
  const right = hand === "left" ? k < 0 : k > 0;
  return a < 0.08 ? (right ? "Fade" : "Draw") : right ? "Slice" : "Hook";
}

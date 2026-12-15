// Sportle Slice: shared rules, tables and the phone's pointer reader.
//
// The arena is a flat plane facing the TV: x from -ARENA.w to +ARENA.w (metres), y from 0 (the
// lab floor) to ARENA.h. Every flying object follows an analytic path (launch, gravity, a
// gravity-current push and an optional spiral), so the server can place it exactly at the time
// a phone reading was taken and test the cursor's swept segment against it. Nothing here
// integrates acceleration into position: the cursor comes from the phone's orientation only.
import { MotionFilter, SwingCapture, deviceAxes, sampleOf, wrap, type Vec3 } from "./motion.ts";
import { OUTFITS, type Outfit } from "./types.ts";

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// ——————————————————————————————— arena and tuning ———————————————————————————————
export const ARENA = { w: 8, h: 9 };
/** Every number that shapes play, in one place. */
export const TUNING = {
  /** Gravity for a weight-1 object (m/s²) at speed 1. */
  gravity: 9,
  /** A cursor segment slower than this (m/s in the arena) can't cut: a still cursor never slices. */
  minCutSpeed: 2.6,
  /** A stroke ("one continuous slice") lasts while the cursor moves at least this fast (m/s)… */
  strokeSpeed: 3.2,
  /** …and ends after this long slower than that, or this long without readings (s). */
  strokeGap: 0.14,
  /** Extra reach round an object (m), so a slice that clips the edge still counts. */
  slack: 0.1,
  /** Collision sub-steps: one per this much sim time (s). */
  subStep: 1 / 120,
  /** Cursor readings faster than this (normalised units per second) are a jump: no cut across it. */
  maxCursorSpeed: 60,
  /** Readings older than this (ms, server clock) are stale; newer than now + this are rejected. */
  staleMs: 1500,
  futureMs: 120,
  /** Most readings one packet may carry. */
  maxPoints: 24,
  /** Overcharge: fill per slice / per core, and how long the mirrored trail lasts (s). */
  overchargeSlice: 0.055,
  overchargeCore: 0.1,
  overchargeVolt: 0.35,
  overchargeTime: 8,
  /** Electric sphere stun and corrupted-crystal static (s). */
  stunTime: 1,
  staticTime: 2.5,
  /** Parasite: drains overcharge and clings to the cursor for this long (s). */
  parasiteTime: 2,
  /** Subtle slow motion for great combos and rare objects: time scale and length (real s). */
  slowScale: 0.55,
  slowTime: 0.9,
  /** Heavy objects need a firm slice (intensity 0..1); softer ones glance off. */
  firmSlice: 0.22,
  /** Countdown before play (s). */
  countdown: 3,
  /** Kept in snapshots after a cut (s), so every screen can show the halves. */
  keepCut: 0.6,
  /** Trail sent to screens (s of readings). */
  trailTime: 0.45,
};

// ——————————————————————————————— scoring (server-authoritative) ———————————————————————————————
/** All points in one table. Mode overrides below replace single entries. */
export const SCORING = {
  /** Standard slice. */
  slice: 10,
  /** Star bits and twinlets (the small pieces some objects burst into). */
  small: 5,
  /** Cutting through the glowing core: added to the slice. */
  core: 25,
  /** Rare objects (Crystal Bloom, Golden Orb). */
  rare: 50,
  /** Objects in one continuous slice → multiplier on that slice's points. */
  combo: [
    { n: 8, x: 5 },
    { n: 5, x: 3 },
    { n: 3, x: 2 },
  ],
  /** Energy chain: every member cut in one motion pays this per member. */
  chain: 30,
  /** Colour resonance: each consecutive same-colour slice adds this to the multiplier, up to max. */
  resonanceStep: 0.5,
  resonanceMax: 3,
  /** Timing: cut near the top of its flight. */
  apex: 5,
  apexSpeed: 1.3,
  /** Streak: every `every` slices without a drop or hazard. */
  streakEvery: 10,
  streakBonus: 25,
  /** End of round accuracy bonus (slices / (slices + drops)), with at least `min` slices. */
  accuracyAt: 0.9,
  accuracyBonus: 100,
  accuracyMin: 20,
  /** Hazard penalties (points); every hazard also resets the multiplier. */
  hazard: { reactor: 40, corrupt: 25, sphere: 20, parasite: 15 } as Record<string, number>,
  /** Survival: shields at the start. */
  shields: 3,
};
export type Scoring = typeof SCORING;
/** Mode-specific changes to the table (only what differs). */
export const MODE_SCORING: Partial<Record<SliceMode, Partial<Scoring>>> = {
  precision: { slice: 5, core: 50 },
  chain: { chain: 45 },
  relaxed: { hazard: { reactor: 0, corrupt: 0, sphere: 0, parasite: 0 } },
};
export const scoringFor = (mode: SliceMode): Scoring => ({ ...SCORING, ...(MODE_SCORING[mode] ?? {}) });
/** Multiplier for n objects in one continuous slice. */
export function comboX(n: number, s: Scoring = SCORING) {
  for (const c of s.combo) if (n >= c.n) return c.x;
  return 1;
}
/** Colour-resonance multiplier after n consecutive same-colour slices. */
export const resonanceX = (n: number, s: Scoring = SCORING) => clamp(1 + s.resonanceStep * Math.max(0, n - 1), 1, s.resonanceMax);

// ——————————————————————————————— modes, environments ———————————————————————————————
export type SliceMode = "harvest" | "survival" | "precision" | "chain" | "relaxed";
export const MODES: { id: SliceMode; name: string; line: string; time: number }[] = [
  { id: "harvest", name: "Harvest Run", line: "90 seconds. Slice everything, mind the hazards.", time: 90 },
  { id: "survival", name: "Survival", line: "Three shields. A dropped fruit or a reactor cell costs one. It speeds up.", time: 0 },
  { id: "precision", name: "Precision Lab", line: "Fewer, slower targets. Cut through the glowing cores.", time: 75 },
  { id: "chain", name: "Chain Reaction", line: "Linked fruit. Cut every link in one motion.", time: 90 },
  { id: "relaxed", name: "Relaxed", line: "No hazards, no penalties. Good for kids and warm-ups.", time: 120 },
];
export const modeInfo = (m: SliceMode) => MODES.find((x) => x.id === m) ?? MODES[0];
export type EnvId = "sunpeak" | "greenhouse" | "lunar" | "caverns";
export const ENVS: { id: EnvId; name: string; line: string }[] = [
  { id: "sunpeak", name: "Sunpeak Gardens", line: "A floating lab above the clouds, with waterfalls" },
  { id: "greenhouse", name: "Neon Greenhouse", line: "Glass domes over a night city" },
  { id: "lunar", name: "Lunar Orchard", line: "Moonlit trees on a quiet crater rim" },
  { id: "caverns", name: "Crystal Caverns", line: "Reflective crystals deep underground" },
];
export type Layout = "shared" | "split";
export const MAX_SLICERS = 4;
/** Trail colours of the four seats (and the mouse player). */
export const SEAT_COLORS = ["#4cf2ff", "#ff5fb8", "#ffd84a", "#7dff7a", "#c79bff"];

// ——————————————————————————————— objects ———————————————————————————————
export type KindId =
  | "sunberry"
  | "moonmelon"
  | "prism"
  | "starpod"
  | "cloudpear"
  | "volt"
  | "bloom"
  | "golden"
  | "spiral"
  | "twinseed"
  | "starbit"
  | "twinlet"
  | "reactor"
  | "corrupt"
  | "sphere"
  | "parasite";
export type Hue = "gold" | "blue" | "rose" | "green" | "violet" | "white" | "none";
export type Kind = {
  name: string;
  /** Colour family for resonance. */
  hue: Hue;
  skin: string;
  flesh: string;
  core: string;
  /** Radius (m) and glowing-core radius (m). */
  r: number;
  coreR: number;
  /** Gravity multiplier (heavy = falls faster, floaty = drifts). */
  weight: number;
  /** Spin (rad/s) shown on screen. */
  spin: number;
  rare?: boolean;
  small?: boolean;
  hazard?: boolean;
  /** Needs a firm slice; a soft one glances off. */
  heavy?: boolean;
  /** What happens on a cut. */
  burst?: "stars" | "twins" | "charge" | "bonus" | "slowmo";
  /** Short description for the help card. */
  note: string;
};
export const KINDS: Record<KindId, Kind> = {
  sunberry: { name: "Sunberry", hue: "gold", skin: "#ffb21e", flesh: "#ffe58a", core: "#fff6c8", r: 0.5, coreR: 0.13, weight: 1, spin: 2.4, note: "Bright and quick. The everyday harvest." },
  moonmelon: { name: "Moonmelon", hue: "blue", skin: "#3c5bd6", flesh: "#bfe0ff", core: "#f2f8ff", r: 0.82, coreR: 0.17, weight: 1.35, spin: 0.9, heavy: true, note: "Big and heavy. Needs a firm slice." },
  prism: { name: "Prism Peach", hue: "rose", skin: "#ff7aa8", flesh: "#ffd2b8", core: "#fff0e6", r: 0.56, coreR: 0.13, weight: 1, spin: 1.8, note: "Faceted skin that splits the light." },
  starpod: { name: "Starpod", hue: "violet", skin: "#7b4dff", flesh: "#e3d1ff", core: "#fffad6", r: 0.6, coreR: 0.14, weight: 0.95, spin: 2, burst: "stars", note: "Bursts into star bits. Sweep them up." },
  cloudpear: { name: "Cloudpear", hue: "white", skin: "#e9f4ff", flesh: "#ffffff", core: "#cfe9ff", r: 0.58, coreR: 0.14, weight: 0.45, spin: 0.7, note: "Floaty. Hangs in the air." },
  volt: { name: "Voltfruit", hue: "green", skin: "#5dff6a", flesh: "#e7ffb4", core: "#ffffff", r: 0.48, coreR: 0.12, weight: 1.05, spin: 3.2, burst: "charge", note: "Charges your Overcharge meter." },
  bloom: { name: "Crystal Bloom", hue: "rose", skin: "#ff9bf3", flesh: "#d9fffb", core: "#ffffff", r: 0.62, coreR: 0.16, weight: 0.8, spin: 1.2, rare: true, burst: "slowmo", note: "Rare. Time slows when it opens." },
  golden: { name: "Golden Orb", hue: "gold", skin: "#ffd23d", flesh: "#fff1a8", core: "#ffffff", r: 0.5, coreR: 0.15, weight: 0.85, spin: 2.6, rare: true, burst: "bonus", note: "Bonus. Sets off a harvest burst." },
  spiral: { name: "Spiral Plum", hue: "violet", skin: "#a246d8", flesh: "#ffc6e9", core: "#fff0fb", r: 0.5, coreR: 0.12, weight: 1, spin: 4, note: "Curls through the air." },
  twinseed: { name: "Twinseed", hue: "green", skin: "#2fd19a", flesh: "#d8ffe9", core: "#fbfff2", r: 0.58, coreR: 0.13, weight: 1, spin: 1.6, burst: "twins", note: "Splits into two twinlets. Cut both." },
  starbit: { name: "Star bit", hue: "none", skin: "#fff2a0", flesh: "#fff2a0", core: "#ffffff", r: 0.22, coreR: 0, weight: 0.6, spin: 5, small: true, note: "Collectible from a Starpod." },
  twinlet: { name: "Twinlet", hue: "green", skin: "#2fd19a", flesh: "#d8ffe9", core: "#fbfff2", r: 0.36, coreR: 0.09, weight: 1, spin: 3, small: true, note: "Half of a Twinseed." },
  reactor: { name: "Unstable reactor cell", hue: "none", skin: "#ff3b2f", flesh: "#ffd400", core: "#ffffff", r: 0.55, coreR: 0, weight: 1, spin: 1.4, hazard: true, note: "Don't cut. Costs points (and a shield in Survival)." },
  corrupt: { name: "Corrupted crystal", hue: "none", skin: "#2a1030", flesh: "#ff2bd6", core: "#ff2bd6", r: 0.55, coreR: 0, weight: 1, spin: 2.2, hazard: true, note: "Don't cut. Scrambles your multiplier and your points." },
  sphere: { name: "Electric sphere", hue: "none", skin: "#2aa8ff", flesh: "#e6fbff", core: "#ffffff", r: 0.52, coreR: 0, weight: 0.9, spin: 0.5, hazard: true, note: "Don't cut. Zaps your slicer for a second." },
  parasite: { name: "Energy parasite", hue: "none", skin: "#8a3cff", flesh: "#d6ff3c", core: "#d6ff3c", r: 0.45, coreR: 0, weight: 0.7, spin: 1, hazard: true, note: "Don't cut. Drains your Overcharge." },
};
export const FRUITS: KindId[] = ["sunberry", "moonmelon", "prism", "starpod", "cloudpear", "volt", "spiral", "twinseed"];
export const HAZARDS: KindId[] = ["reactor", "corrupt", "sphere", "parasite"];

/** A flying object. Its path is analytic from (t0, x0, y0, vx, vy, ax, g, curve). */
export type Obj = {
  id: number;
  kind: KindId;
  /** Which arena copy (split screen: one per player; shared: 0). */
  lane: number;
  t0: number;
  x0: number;
  y0: number;
  vx: number;
  vy: number;
  /** Sideways push from a gravity current (m/s²). */
  ax: number;
  g: number;
  /** Spiral plum: curl amplitude (m) and rate (rad/s). */
  ca: number;
  cw: number;
  /** Spin axis tilt and starting angle (cosmetic, seeded). */
  rot: number;
  /** Energy chain group (0 = none) and how many objects it has. */
  link: number;
  linkN?: number;
  /** "fly" → "cut" (sliced or collected) / "hit" (hazard set off) / "out" (fell away). */
  state: "fly" | "cut" | "hit" | "out";
  /** Set when cut: sim time, by whom, where and which way the blade went. */
  cutAt?: number;
  by?: string;
  cx?: number;
  cy?: number;
  dx?: number;
  dy?: number;
  core?: boolean;
  /** Practice object in the lobby (no score). */
  practice?: boolean;
};
export function posAt(o: Obj, s: number): [number, number] {
  const t = s - o.t0;
  let x = o.x0 + o.vx * t + 0.5 * o.ax * t * t,
    y = o.y0 + o.vy * t - 0.5 * o.g * t * t;
  if (o.ca) {
    x += o.ca * Math.sin(o.cw * t);
    y += 0.5 * o.ca * (1 - Math.cos(o.cw * t));
  }
  return [x, y];
}
export function velAt(o: Obj, s: number): [number, number] {
  const t = s - o.t0;
  let vx = o.vx + o.ax * t,
    vy = o.vy - o.g * t;
  if (o.ca) {
    vx += o.ca * o.cw * Math.cos(o.cw * t);
    vy += 0.5 * o.ca * o.cw * Math.sin(o.cw * t);
  }
  return [vx, vy];
}

// ——————————————————————————————— swept collision ———————————————————————————————
/** Closest approach of segment p→q to the origin: distance and position along it (0..1). */
export function segDist(px: number, py: number, qx: number, qy: number) {
  const dx = qx - px,
    dy = qy - py,
    l2 = dx * dx + dy * dy;
  const u = l2 > 1e-12 ? clamp(-(px * dx + py * dy) / l2, 0, 1) : 0;
  const x = px + dx * u,
    y = py + dy * u;
  return { d: Math.hypot(x, y), u };
}
export type Hit = { u: number; x: number; y: number; d: number; core: boolean };
/**
 * Swept test of the cursor moving a→b (arena metres) between sim times s0 and s1 against an
 * object that moves along its own path at the same time. Sub-stepped, and each sub-step is tested
 * in the object's frame (relative motion), so a fast cursor can't skip past a target and a fast
 * target can't skip past a still cursor. Returns the first contact, or null.
 */
export function sweep(o: Obj, ax: number, ay: number, bx: number, by: number, s0: number, s1: number, reach = TUNING.slack): Hit | null {
  const k = KINDS[o.kind];
  const n = clamp(Math.ceil(Math.abs(s1 - s0) / TUNING.subStep), 1, 24);
  const r = k.r + reach;
  let best: Hit | null = null;
  for (let i = 0; i < n; i++) {
    const u0 = i / n,
      u1 = (i + 1) / n;
    const [o0x, o0y] = posAt(o, s0 + (s1 - s0) * u0),
      [o1x, o1y] = posAt(o, s0 + (s1 - s0) * u1);
    const p0x = ax + (bx - ax) * u0 - o0x,
      p0y = ay + (by - ay) * u0 - o0y,
      p1x = ax + (bx - ax) * u1 - o1x,
      p1y = ay + (by - ay) * u1 - o1y;
    const c = segDist(p0x, p0y, p1x, p1y);
    if (c.d <= r) {
      const u = u0 + (u1 - u0) * c.u;
      // The cut plane runs along the blade: it goes through the glowing core if the blade's line
      // (relative to the object) passes within the core radius of its centre.
      const lx = p1x - p0x,
        ly = p1y - p0y,
        l = Math.hypot(lx, ly);
      const line = l > 1e-9 ? Math.abs(p0x * ly - p0y * lx) / l : c.d;
      best = { u, x: ax + (bx - ax) * u, y: ay + (by - ay) * u, d: c.d, core: k.coreR > 0 && line <= k.coreR };
      break;
    }
  }
  return best;
}
/** Normalised cursor (-1..1) → arena metres. */
export const toArena = (x: number, y: number): [number, number] => [x * ARENA.w * 0.96, ARENA.h / 2 + y * (ARENA.h / 2) * 0.96];

// ——————————————————————————————— seeded patterns ———————————————————————————————
/** Small, fast, seeded PRNG (mulberry32). Same seed → same patterns on every lane and screen. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return {
    get state() {
      return a;
    },
    next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}
export type Spawn = Omit<Obj, "id" | "lane" | "state" | "link"> & { link: number };
export type Wave = { spawns: Spawn[]; next: number; current?: number };
/**
 * The next wave for a lane: what launches, from where, and when the wave after it comes. Pure:
 * the same seed state, mode, time and speed always give the same wave.
 */
export function planWave(seed: number, mode: SliceMode | "practice", s: number, speed: number, linkBase: number, current: number): { wave: Wave; seed: number } {
  const R = rng(seed);
  const r = () => R.next();
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length) % a.length];
  const spawns: Spawn[] = [];
  const g0 = TUNING.gravity * speed * speed;
  const launch = (kind: KindId, x: number, apex: number, toX: number, delay = 0, link = 0, linkN = 0) => {
    const k = KINDS[kind];
    const g = g0 * k.weight;
    const y0 = -1.2;
    const vy = Math.sqrt(2 * g * Math.max(1.5, apex - y0));
    const flight = (2 * vy) / g;
    const ax = k.small ? 0 : current;
    // Aim so it comes down near toX, allowing for the current's push.
    const vx = (toX - x - 0.5 * ax * flight * flight) / flight;
    const sp: Spawn = { kind, t0: s + delay, x0: x, y0, vx, vy, ax, g, ca: 0, cw: 0, rot: r() * 6.283, link };
    if (link) sp.linkN = linkN;
    if (kind === "spiral") {
      sp.ca = 0.7 + r() * 0.5;
      sp.cw = (r() < 0.5 ? -1 : 1) * (3.2 + r() * 1.4);
    }
    spawns.push(sp);
  };
  const lane = (u: number) => -ARENA.w * 0.78 + u * ARENA.w * 1.56;
  const apex = () => ARENA.h * (0.56 + r() * 0.36);
  const fruit = (): KindId => {
    const x = r();
    return x < 0.24 ? "sunberry" : x < 0.36 ? "prism" : x < 0.46 ? "moonmelon" : x < 0.56 ? "cloudpear" : x < 0.66 ? "volt" : x < 0.76 ? "spiral" : x < 0.88 ? "starpod" : "twinseed";
  };
  const hazardP = mode === "relaxed" || mode === "practice" ? 0 : mode === "precision" ? 0.1 : clamp(0.12 + (speed - 1) * 0.35, 0.12, 0.32);
  let gap: number;
  const kind = mode === "practice" ? "toss" : mode === "chain" ? (r() < 0.6 ? "chain" : pick(["fan", "line", "toss"])) : mode === "precision" ? pick(["toss", "toss", "pair"]) : pick(["toss", "toss", "fan", "line", "pair", "chain", "spiral"]);
  if (kind === "toss") {
    const n = mode === "practice" ? 1 : 1 + Math.floor(r() * (mode === "precision" ? 2 : 3));
    for (let i = 0; i < n; i++) {
      const x = lane(r());
      launch(fruit(), x, apex(), clamp(x + (r() - 0.5) * 6, -6.5, 6.5), i * 0.25);
    }
    gap = mode === "practice" ? 2.6 : mode === "precision" ? 2.1 : 1.35;
  } else if (kind === "fan") {
    // One launch point, fruit spreading out: cut them in one sweep for a combo.
    const n = 3 + Math.floor(r() * 3);
    const x = lane(0.3 + r() * 0.4);
    const k = fruit();
    for (let i = 0; i < n; i++) launch(r() < 0.75 ? k : fruit(), x, ARENA.h * (0.6 + 0.06 * i), x + (i - (n - 1) / 2) * 2.4, i * 0.06);
    gap = 2.1;
  } else if (kind === "line") {
    // A row rising together: one flat sweep across catches them all.
    const n = 4 + Math.floor(r() * 5);
    const h = ARENA.h * (0.6 + r() * 0.2);
    for (let i = 0; i < n; i++) {
      const x = lane(i / Math.max(1, n - 1));
      launch(fruit(), x, h, x, 0);
    }
    gap = 2.4;
  } else if (kind === "pair") {
    const x = lane(r());
    launch(fruit(), x, apex(), -x * 0.6, 0);
    launch(fruit(), -x, apex(), x * 0.6, 0.15);
    gap = mode === "precision" ? 2.3 : 1.6;
  } else if (kind === "chain") {
    // An energy chain: 3–4 linked fruit in a row. Cut every link in one motion.
    const n = 3 + Math.floor(r() * 2);
    const link = linkBase + 1;
    const x = lane(0.1 + r() * 0.2);
    const span = 2.2 + r() * 1.2;
    const h = ARENA.h * (0.62 + r() * 0.18);
    const flip = r() < 0.5 ? 1 : -1;
    const k = fruit();
    for (let i = 0; i < n; i++) {
      const xi = flip * (x + i * span);
      launch(k === "moonmelon" ? "sunberry" : k, xi, h - i * 0.35, xi, 0, link, n);
    }
    gap = 2.3;
  } else {
    const x = lane(r());
    launch("spiral", x, apex(), -x * 0.5, 0);
    if (r() < 0.6) launch("spiral", -x, apex(), x * 0.5, 0.3);
    gap = 1.7;
  }
  // Rare objects now and then; never in the lobby.
  if (mode !== "practice" && r() < (mode === "precision" ? 0.12 : 0.08)) {
    const x = lane(r());
    launch(r() < 0.5 ? "bloom" : "golden", x, ARENA.h * 0.8, -x * 0.4, 0.4);
  }
  if (r() < hazardP) {
    const x = lane(r());
    launch(pick(HAZARDS), x, apex(), clamp(x + (r() - 0.5) * 5, -6, 6), 0.2 + r() * 0.3);
  }
  return { wave: { spawns, next: s + gap / Math.sqrt(speed) }, seed: R.state };
}

// ——————————————————————————————— snapshot types ———————————————————————————————
export type Point = { t: number; x: number; y: number; w: number };
export type Cosmetics = { trail: string; effect: string; particles: string; outfit: Outfit; theme: string; look: string };
export type Slicer = {
  id: string;
  name: string;
  seat: number;
  hand: "left" | "right";
  lane: number;
  connected: boolean;
  lastSeen: number;
  ready: boolean;
  /** Phone told us it calibrated (or it uses touch). */
  calibrated: boolean;
  source: "motion" | "touch" | "mouse";
  /** Latest cursor (normalised) and recent trail for the screens. */
  x: number;
  y: number;
  w: number;
  trail: Point[];
  score: number;
  /** Colour resonance run. */
  hue: Hue;
  run: number;
  mult: number;
  streak: number;
  slices: number;
  cores: number;
  rares: number;
  hazards: number;
  drops: number;
  chains: number;
  topCombo: number;
  bestStroke: number;
  apexes: number;
  shields: number;
  overcharge: number;
  /** Sim time the mirrored trail runs until (0 = off). */
  overUntil: number;
  stunUntil: number;
  staticUntil: number;
  parasiteUntil: number;
  /** Current stroke: objects cut, its points so far. */
  stroke: number;
  strokePts: number;
  cos: Cosmetics;
  /** Unlock progress shown on the phone (server-kept when signed in). */
  stats: SliceStats;
  signedIn: boolean;
  newBadges: string[];
};
export type SliceEvent = {
  n: number;
  type: "cut" | "core" | "combo" | "chain" | "chainbreak" | "hazard" | "drop" | "rare" | "streak" | "apex" | "overcharge" | "glance" | "shield" | "collect" | "resonance";
  pid: string;
  lane: number;
  kind?: KindId;
  obj?: number;
  x: number;
  y: number;
  pts: number;
  text: string;
  s: number;
};
export type SlicePhase = "lobby" | "countdown" | "play" | "over";
export type Slice = {
  mode: SliceMode;
  env: EnvId;
  layout: Layout;
  coop: boolean;
  phase: SlicePhase;
  paused: boolean;
  message: string;
  /** Sim time (s) and the current time scale (slow motion < 1). */
  s: number;
  scale: number;
  slowUntil: number;
  /** Sim time the phase began, and the round's length (0 = none). */
  phaseAt: number;
  duration: number;
  seed: number;
  /** Survival speed-up. */
  speed: number;
  /** Gravity current now (m/s², + = to the right) and when it changes. */
  current: number;
  currentUntil: number;
  players: Slicer[];
  objs: Obj[];
  events: SliceEvent[];
  event: number;
  nextId: number;
  nextLink: number;
  /** Per lane: PRNG state and next wave time. */
  lanes: { seed: number; next: number }[];
  /** Co-op target (team total), 0 when not co-op. */
  target: number;
  daily: boolean;
  /** Final ranking (player ids) once over. */
  ranking: string[];
  /** Real ms of the last step (server clock). */
  wall: number;
};

// ——————————————————————————————— input validation ———————————————————————————————
/** Clean one packet of cursor readings. Returns null if the packet is malformed. */
export function cleanPoints(raw: unknown, now: number): Point[] | null {
  if (!Array.isArray(raw) || raw.length > TUNING.maxPoints) return null;
  const out: Point[] = [];
  for (const p of raw) {
    if (!p || typeof p !== "object") return null;
    const { t, x, y, w } = p as Record<string, unknown>;
    if (typeof t !== "number" || typeof x !== "number" || typeof y !== "number") return null;
    if (!Number.isFinite(t) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (Math.abs(x) > 1.25 || Math.abs(y) > 1.25) return null;
    if (t > now + TUNING.futureMs || t < now - TUNING.staleMs) continue;
    const ww = typeof w === "number" && Number.isFinite(w) ? clamp(w, 0, 1) : 0;
    if (out.length && t <= out[out.length - 1].t) return null;
    out.push({ t, x: clamp(x, -1, 1), y: clamp(y, -1, 1), w: ww });
  }
  return out;
}

// ——————————————————————————————— phone pointer reader ———————————————————————————————
/**
 * One-euro filter: smooth when the hand is nearly still (no jitter), almost no lag when it moves
 * fast. Time-based, so 60 Hz and 120 Hz phones feel the same.
 */
export class OneEuro {
  minCutoff: number;
  beta: number;
  dCutoff: number;
  x: number | null = null;
  dx = 0;
  at = -1;
  constructor(minCutoff = 1.4, beta = 0.035, dCutoff = 1.2) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }
  static alpha(dt: number, cutoff: number) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }
  reset(v: number | null = null) {
    this.x = v;
    this.dx = 0;
    this.at = -1;
  }
  filter(v: number, now: number) {
    if (this.x === null || this.at < 0) {
      this.x = v;
      this.at = now;
      return v;
    }
    const dt = clamp((now - this.at) / 1000, 0.001, 0.1);
    this.at = now;
    const d = (v - this.x) / dt;
    this.dx += OneEuro.alpha(dt, this.dCutoff) * (d - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += OneEuro.alpha(dt, cutoff) * (v - this.x);
    return this.x;
  }
}
export type Range = { left: number; right: number; up: number; down: number };
/** Default reach (degrees of wrist turn for the edge of the screen): small wrist movements. */
export function defaultRange(hand: "left" | "right"): Range {
  // The wrist turns further toward the little finger than toward the thumb, so the default
  // reach is a little shorter on that side. Calibration replaces these with the player's own.
  return hand === "right" ? { left: 18, right: 22, up: 14, down: 15 } : { left: 22, right: 18, up: 14, down: 15 };
}
/**
 * The phone as a pointer. Hold it in portrait and point the top edge at the TV. Turning the wrist
 * left/right (yaw) moves the cursor across, tilting up/down (pitch) moves it up and down. How fast
 * the phone turns (from the gyroscope, through MotionFilter) sets the slicing intensity, and
 * SwingCapture reads each quick slash. Orientation only: the phone's position is never estimated.
 */
export class SliceReader {
  filter = new MotionFilter();
  capture = new SwingCapture();
  hand: "left" | "right" = "right";
  /** 0.5 (calm) … 2 (twitchy): divides the reach. */
  sensitivity = 1;
  range: Range = defaultRange("right");
  /** Which phone axis points at the TV: its top edge (remote grip) or its back (upright grip). */
  axis: "top" | "back" = "top";
  /** Forward (horizontal, unit) and the pitch (deg) of "straight at the TV centre". */
  fwd: [number, number] | null = null;
  pitch0 = 0;
  yaw = 0;
  pitch = 0;
  x = 0;
  y = 0;
  intensity = 0;
  /** rad/s of the last motion reading. */
  rad = 0;
  /** Latest slash read by SwingCapture (rad/s peak, 0..1 strength) and when. */
  slash = { rad: 0, strength: 0, at: -1 };
  /** Degrees of drift absorbed so far (for the setup screen). */
  drift = 0;
  private fx = new OneEuro();
  private fy = new OneEuro();
  private hold: [number, number] | null = null;
  private lastAlpha: number | null = null;
  private learning: { minYaw: number; maxYaw: number; minPitch: number; maxPitch: number } | null = null;
  private motionAt = -1;
  /** Readings below this rotation speed (rad/s) and inside the dead zone hold the cursor still. */
  static STILL_RAD = 0.35;
  static DEAD_DEG = 0.7;
  get calibrated() {
    return this.fwd !== null;
  }
  setHand(h: "left" | "right") {
    const learned = JSON.stringify(this.range) !== JSON.stringify(defaultRange(this.hand));
    this.hand = h;
    this.filter.hand = h === "left" ? -1 : 1;
    if (!learned) this.range = defaultRange(h);
  }
  /** The direction the chosen phone axis points (world frame, unit). */
  private pointing(alpha: number, beta: number, gamma: number): Vec3 {
    const { Y, Z } = deviceAxes(alpha, beta, gamma);
    return this.axis === "top" ? Y : [-Z[0], -Z[1], -Z[2]];
  }
  /** Point at the middle of the TV and call this: sets straight-ahead. False if the grip can't be read. */
  calibrate(alpha = this.filter.abs.alpha, beta = this.filter.abs.beta, gamma = this.filter.abs.gamma) {
    const { Y, Z } = deviceAxes(alpha, beta, gamma);
    // Use whichever axis is nearer level: the top edge for a remote-style grip, the back of the
    // phone when it's held more upright.
    const top = Math.hypot(Y[0], Y[1]),
      back = Math.hypot(Z[0], Z[1]);
    this.axis = top >= back ? "top" : "back";
    const P = this.pointing(alpha, beta, gamma);
    const h = Math.hypot(P[0], P[1]);
    if (h < 0.35) return false;
    this.fwd = [P[0] / h, P[1] / h];
    this.pitch0 = (Math.asin(clamp(P[2], -1, 1)) * 180) / Math.PI;
    this.x = this.y = this.yaw = this.pitch = 0;
    this.fx.reset(0);
    this.fy.reset(0);
    this.hold = null;
    this.lastAlpha = alpha;
    this.drift = 0;
    this.filter.calibrated = true;
    return true;
  }
  /** Recenter: whatever the phone points at now becomes the middle of the screen. */
  recenter() {
    return this.calibrate();
  }
  /** Range learning: trace the edges of the TV for a few seconds, then finishRange(). */
  startRange() {
    this.learning = { minYaw: 0, maxYaw: 0, minPitch: 0, maxPitch: 0 };
  }
  finishRange() {
    const l = this.learning;
    this.learning = null;
    if (!l) return false;
    const ok = (v: number) => Math.abs(v) >= 6;
    if (![l.minYaw, l.maxYaw, l.minPitch, l.maxPitch].every(ok)) return false;
    // A little inside the extremes, so the edges are reachable without straining.
    const r = (v: number) => clamp(Math.abs(v) * 0.88, 6, 45);
    this.range = { left: r(l.minYaw), right: r(l.maxYaw), up: r(l.maxPitch), down: r(l.minPitch) };
    return true;
  }
  get learningRange() {
    return this.learning !== null;
  }
  motion(acc: { x: number; y: number; z: number }, rotation: { alpha: number; beta: number; gamma: number }, now: number) {
    this.filter.motion(acc, rotation, 0, now);
    this.rad = this.filter.rad;
    const dt = this.motionAt < 0 ? 16 : clamp(now - this.motionAt, 1, 100);
    this.motionAt = now;
    // Intensity: how fast the wrist turns. Small quick flicks are enough (no big arm swings).
    const want = clamp((this.rad - 0.8) / 6, 0, 1);
    this.intensity += (1 - Math.exp(-dt / (want > this.intensity ? 25 : 120))) * (want - this.intensity);
    // A slash: a burst above ~3 rad/s, read by SwingCapture (peak speed of that burst).
    if (!this.capture.active && this.rad > 3) this.capture.start(now, 30, 160);
    if (this.capture.active) {
      this.capture.add(sampleOf(this.filter, now));
      if (this.capture.ready(now)) {
        const shot = this.capture.finish();
        this.slash = { rad: shot.rad, strength: clamp((shot.rad - 3) / 9, 0, 1), at: now };
      }
    }
  }
  orientation(alpha: number, beta: number, gamma: number, now: number) {
    this.filter.abs = { alpha, beta, gamma };
    if (!this.fwd) return;
    // Compass guard (drift correction): some phones jump the heading while barely turning. A big
    // heading jump with a still gyroscope is absorbed into the centre instead of moving the cursor.
    if (this.lastAlpha !== null) {
      const jump = wrap(alpha - this.lastAlpha);
      if (Math.abs(jump) > 25 && this.rad < 1.5) {
        const a = (jump * Math.PI) / 180;
        const [fx, fy] = this.fwd;
        // alpha turns about the vertical axis (counter-clockwise seen from above).
        this.fwd = [fx * Math.cos(a) - fy * Math.sin(a), fx * Math.sin(a) + fy * Math.cos(a)];
        this.drift += Math.abs(jump);
      }
    }
    this.lastAlpha = alpha;
    const P = this.pointing(alpha, beta, gamma);
    const [fx, fy] = this.fwd;
    const F = fx * P[0] + fy * P[1],
      Rr = fy * P[0] - fx * P[1];
    let yaw = (Math.atan2(Rr, F) * 180) / Math.PI;
    let pitch = (Math.asin(clamp(P[2], -1, 1)) * 180) / Math.PI - this.pitch0;
    if (this.learning) {
      const l = this.learning;
      l.minYaw = Math.min(l.minYaw, yaw);
      l.maxYaw = Math.max(l.maxYaw, yaw);
      l.minPitch = Math.min(l.minPitch, pitch);
      l.maxPitch = Math.max(l.maxPitch, pitch);
    }
    // Edge drag (drift correction): pointing past the edge carries the centre along, so the
    // cursor is never stuck off-screen and slow heading drift is corrected by normal play.
    const s = this.sensitivity;
    const rr = this.range.right / s,
      rl = this.range.left / s,
      ru = this.range.up / s,
      rd = this.range.down / s;
    const over = (v: number, lo: number, hi: number) => (v > hi * 1.12 ? v - hi * 1.12 : v < -lo * 1.12 ? v + lo * 1.12 : 0);
    const oy = over(yaw, rl, rr);
    if (oy && !this.learning) {
      const a = (-oy * Math.PI) / 180;
      this.fwd = [fx * Math.cos(a) - fy * Math.sin(a), fx * Math.sin(a) + fy * Math.cos(a)];
      yaw -= oy;
      this.drift += Math.abs(oy);
    }
    const op = over(pitch, rd, ru);
    if (op && !this.learning) {
      this.pitch0 += op;
      pitch -= op;
    }
    // Stationary dead zone: a still hand holds the cursor exactly still.
    if (this.hold && this.rad < SliceReader.STILL_RAD && Math.abs(yaw - this.hold[0]) < SliceReader.DEAD_DEG && Math.abs(pitch - this.hold[1]) < SliceReader.DEAD_DEG) {
      yaw = this.hold[0];
      pitch = this.hold[1];
    } else this.hold = [yaw, pitch];
    this.yaw = this.fx.filter(yaw, now);
    this.pitch = this.fy.filter(pitch, now);
    this.x = clamp(this.yaw / (this.yaw >= 0 ? rr : rl), -1, 1);
    this.y = clamp(this.pitch / (this.pitch >= 0 ? ru : rd), -1, 1);
  }
}

// ——————————————————————————————— progression ———————————————————————————————
export type SliceStats = {
  games: number;
  totalSlices: number;
  topCombo: number;
  cores: number;
  rares: number;
  chains: number;
  hazards: number;
  drops: number;
  /** Best score per mode. */
  best: Partial<Record<SliceMode, number>>;
  /** Longest survival (s). */
  survived: number;
  badges: string[];
};
export const emptyStats = (): SliceStats => ({ games: 0, totalSlices: 0, topCombo: 0, cores: 0, rares: 0, chains: 0, hazards: 0, drops: 0, best: {}, survived: 0, badges: [] });
export const accuracy = (s: { totalSlices?: number; slices?: number; drops: number }) => {
  const n = s.totalSlices ?? s.slices ?? 0;
  return n + s.drops ? n / (n + s.drops) : 0;
};
/** What one finished round adds (the round's own numbers). */
export type Round = { mode: SliceMode; score: number; slices: number; cores: number; rares: number; chains: number; hazards: number; drops: number; topCombo: number; time: number; coopWin: boolean };
export const BADGES: { id: string; name: string; note: string; test: (r: Round, s: SliceStats) => boolean }[] = [
  { id: "first", name: "First Harvest", note: "Finish a round", test: () => true },
  { id: "centurion", name: "Centurion", note: "100 slices in one round", test: (r) => r.slices >= 100 },
  { id: "eightfold", name: "Eightfold", note: "8 objects in one slice", test: (r) => r.topCombo >= 8 },
  { id: "cores", name: "Core Sense", note: "10 precision cores in one round", test: (r) => r.cores >= 10 },
  { id: "chain", name: "Chain Weaver", note: "Complete 3 energy chains in one round", test: (r) => r.chains >= 3 },
  { id: "bloom", name: "Rare Find", note: "Slice a rare object", test: (r) => r.rares >= 1 },
  { id: "clean", name: "Clean Lab", note: "Score 1,000+ with no hazards", test: (r) => r.score >= 1000 && r.hazards === 0 && r.mode !== "relaxed" },
  { id: "survivor", name: "Unshaken", note: "Last 90 s in Survival", test: (r) => r.mode === "survival" && r.time >= 90 },
  { id: "team", name: "Team Harvest", note: "Beat a co-op target", test: (r) => r.coopWin },
  { id: "thousand", name: "Thousand Cuts", note: "1,000 slices in total", test: (_r, s) => s.totalSlices >= 1000 },
];
/** Cosmetics and what unlocks them. */
export const COSMETICS = {
  trail: [
    { id: "aurora", name: "Aurora", colors: ["#4cf2ff", "#9b7bff"], unlock: "" },
    { id: "ember", name: "Ember", colors: ["#ff8a3d", "#ffd84a"], unlock: "first" },
    { id: "tide", name: "Tide", colors: ["#2fd1ff", "#2f7bff"], unlock: "cores" },
    { id: "lime", name: "Lime Spark", colors: ["#b6ff3c", "#3cff9a"], unlock: "chain" },
    { id: "rose", name: "Rose Quartz", colors: ["#ff7ad1", "#ffd0f0"], unlock: "bloom" },
    { id: "gold", name: "Solar Gold", colors: ["#ffe066", "#fff8d0"], unlock: "eightfold" },
  ],
  effect: [
    { id: "spark", name: "Sparks", unlock: "" },
    { id: "petals", name: "Petals", unlock: "first" },
    { id: "pixels", name: "Pixels", unlock: "centurion" },
    { id: "rings", name: "Ripple rings", unlock: "clean" },
  ],
  particles: [
    { id: "juice", name: "Juice drops", unlock: "" },
    { id: "glitter", name: "Glitter", unlock: "bloom" },
    { id: "bubbles", name: "Bubbles", unlock: "survivor" },
  ],
  outfit: OUTFITS.map((o, i) => ({ id: o.id as string, name: o.name, unlock: i < 2 ? "" : i < 4 ? "first" : i < 5 ? "centurion" : "team" })),
  theme: [
    { id: "lab", name: "Lab white", unlock: "" },
    { id: "mint", name: "Mint glass", unlock: "first" },
    { id: "dusk", name: "Dusk violet", unlock: "chain" },
    { id: "gold", name: "Gilded", unlock: "thousand" },
  ],
  look: [
    { id: "glass", name: "Glass", unlock: "" },
    { id: "neon", name: "Neon", unlock: "first" },
    { id: "leaf", name: "Leaf", unlock: "cores" },
    { id: "night", name: "Midnight", unlock: "survivor" },
  ],
};
export type CosKey = keyof typeof COSMETICS;
export const DEFAULT_COS: Cosmetics = { trail: "aurora", effect: "spark", particles: "juice", outfit: "classic", theme: "lab", look: "glass" };
export const unlocked = (key: CosKey, id: string, badges: string[]) => {
  const item = (COSMETICS[key] as { id: string; unlock: string }[]).find((c) => c.id === id);
  return !!item && (!item.unlock || badges.includes(item.unlock));
};
/** Keep only known cosmetics the player has unlocked; anything else falls back to the default. */
export function cleanCosmetics(raw: unknown, badges: string[]): Cosmetics {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_COS };
  for (const key of Object.keys(DEFAULT_COS) as CosKey[]) {
    const v = o[key];
    if (typeof v === "string" && unlocked(key, v, badges)) (out as Record<string, string>)[key] = v;
  }
  return out;
}
/** Merge a finished round into stats; returns the badges newly earned. */
export function addRound(s: SliceStats, r: Round): string[] {
  s.games++;
  s.totalSlices += r.slices;
  s.topCombo = Math.max(s.topCombo, r.topCombo);
  s.cores += r.cores;
  s.rares += r.rares;
  s.chains += r.chains;
  s.hazards += r.hazards;
  s.drops += r.drops;
  s.best[r.mode] = Math.max(s.best[r.mode] ?? 0, r.score);
  if (r.mode === "survival") s.survived = Math.max(s.survived, r.time);
  const fresh = BADGES.filter((b) => !s.badges.includes(b.id) && b.test(r, s)).map((b) => b.id);
  s.badges.push(...fresh);
  return fresh;
}
/** Clean stats read from storage or sent by a guest phone (display only: guests aren't verified). */
export function cleanStats(raw: unknown): SliceStats {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(1e9, Math.floor(v)) : 0);
  const s = emptyStats();
  for (const k of ["games", "totalSlices", "topCombo", "cores", "rares", "chains", "hazards", "drops", "survived"] as const) s[k] = n(o[k]);
  const best = (o.best && typeof o.best === "object" ? o.best : {}) as Record<string, unknown>;
  for (const m of MODES) if (best[m.id] !== undefined) s.best[m.id] = n(best[m.id]);
  s.badges = Array.isArray(o.badges) ? o.badges.filter((b): b is string => typeof b === "string" && BADGES.some((x) => x.id === b)) : [];
  return s;
}

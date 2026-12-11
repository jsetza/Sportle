/**
 * Sportle Bomber Missions (a story campaign of bomber missions through aviation history): every
 * rule and number the server, the TV and the phones share. The flight model, engines and fuel are
 * in aircraft.ts and the weapons in munitions.ts (both shared with Sky Aces); the twelve missions
 * are data in bombermissions.ts.
 *
 * Kept kid-friendly on purpose: fictional sides (the Sky League and the Iron Pact) with original
 * emblems, military targets only, no gore (ships list and sink, buildings fold into dust, downed
 * planes trail smoke and every crew parachutes out), and bonuses that reward precision and
 * leaving villages, lighthouses and hospital ships alone.
 */
import { HEAVY } from "./aircraft.ts";
import type { Chute, Engine, Era, HeavyType } from "./aircraft.ts";
import type { BombSpec, DiveSpec, FlakSpec, GunSpec, SkipSpec, TorpedoSpec } from "./munitions.ts";
import { CELL, HALF, N, rng } from "./jets.ts";
import { deviceAxes } from "./motion.ts";

export { HEAVY, rng, CELL, HALF, N };
export type { Era, HeavyType };
const RAD = Math.PI / 180;
export const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

// ——————————————————————————— Sides ———————————————————————————
/** Fictional sides. The player flies for the Sky League; the other side is the Iron Pact. Original emblems only. */
export const SIDES = {
  league: { name: "Sky League", emblem: "star-wing", body: [0.42, 0.5, 0.36] as [number, number, number], dark: [0.26, 0.3, 0.22] as [number, number, number] },
  pact: { name: "Iron Pact", emblem: "cog", body: [0.46, 0.44, 0.48] as [number, number, number], dark: [0.24, 0.23, 0.27] as [number, number, number] },
} as const;
/** Paint by era for the player's bomber (canvas, olive, bare metal, grey). */
export const ERA_PAINT: Record<Era, { body: [number, number, number]; dark: [number, number, number] }> = {
  "1918": { body: [0.78, 0.7, 0.5], dark: [0.45, 0.38, 0.26] },
  "1942": { body: [0.38, 0.46, 0.56], dark: [0.72, 0.74, 0.76] },
  "1944": { body: [0.66, 0.68, 0.7], dark: [0.38, 0.4, 0.42] },
  "1950": { body: [0.58, 0.6, 0.63], dark: [0.3, 0.32, 0.35] },
};

// ——————————————————————————— Tuning ———————————————————————————
/** Every number that sets how Bomber Missions plays (m, s, rad, m/s). */
export const TUNING = {
  bomb: { drag: 0.05, damage: 100, radius: 34 } satisfies BombSpec,
  practice: { drag: 0.05, damage: 0, radius: 6 } satisfies BombSpec,
  torpedo: { maxAlt: 60, maxSpeed: 95, maxPitch: 10 * RAD, run: 24, life: 40, damage: 220, radius: 9 } satisfies TorpedoSpec,
  skip: { maxAngle: 18 * RAD, minSpeed: 50, keep: 0.82, bounce: 0.55, maxSkips: 6, drag: 0.03, damage: 160, radius: 24 } satisfies SkipSpec,
  rocket: { speed: 260, life: 3.2, damage: 45, fuse: 10, splash: 12 },
  dive: { minAngle: 35 * RAD, high: 750, low: 260 } satisfies DiveSpec,
  flak: { radius: 42, damage: 8, spreadPerM: 0.11, minSpread: 45, lead: 0.4 } satisfies FlakSpec,
  /** Seconds between flak bursts per defended zone (at full strength) and per gun battery / ship. */
  flakEvery: 1.3,
  /** Flak reaches this high over a zone (m); searchlights make it this much more accurate. */
  flakCeiling: 2400,
  lightBoost: 1.8,
  /** Turret and fighter guns. */
  turretGun: { rate: 9, speed: 720, life: 1.4, damage: 6, spread: 0.02, heatPerSec: 0.22, cool: 0.4, overheatAt: 1, resumeAt: 0.3, range: 900 } satisfies GunSpec,
  fighterGun: { rate: 7, speed: 700, life: 1.3, damage: 1.1, spread: 0.035, heatPerSec: 0.25, cool: 0.4, overheatAt: 1, resumeAt: 0.3, range: 650 } satisfies GunSpec,
  /** The rear turret: how far it swings (rad, each way / up / down). */
  turret: { yaw: 100 * RAD, up: 60 * RAD, down: 25 * RAD },
  /** AI gunner (no gunner phone): aim error (rad), time to re-aim and how close it must be to fire. */
  aiGunner: { error: 4 * RAD, react: 0.7, fireWithin: 5 * RAD, range: 750 },
  /** Fighter AI by era: how hard it attacks, how well it aims, how long it breaks off. */
  fighter: { aim: 6 * RAD, breakOff: 160, attackFrom: 650, react: 0.6 },
  escortCooldown: 25,
  extinguishers: 2,
  /** Rings in the training flight (radius, m). */
  ring: 45,
  /** A crew bails out after this long down, and a checkpoint restart is offered. */
  bailDelay: 1.2,
  /** Seconds the cinematic flyover lasts (skippable). */
  intro: 6,
  /** RTB: a warning once the fuel left is less than this × what the way home needs. */
  rtbMargin: 1.25,
  awayMs: 2500,
  /** Practice bombs: a hit inside the ring; a direct hit inside this share of it. */
  direct: 0.4,
  /** Starting load extras by era. */
  flares: { "1918": 0, "1942": 0, "1944": 0, "1950": 6 } as Record<Era, number>,
} as const;

// ——————————————————————————— Targets ———————————————————————————
export type Weapon = "bomb" | "torpedo" | "skip" | "rocket" | "gun";
export type TargetKind =
  | "practice"
  | "depot"
  | "railcar"
  | "balloon"
  | "carrier"
  | "cruiser"
  | "cargo"
  | "runway"
  | "parked"
  | "hangar"
  | "factory"
  | "dam"
  | "bridge"
  | "tank"
  | "sub"
  | "radar"
  | "battery"
  | "searchlight"
  | "core"
  | "tower"
  | "convoy";
/** Places to leave alone: a bonus is lost if a blast lands near one. They are never targets. */
export type AvoidKind = "village" | "lighthouse" | "hospital" | "farm";
export type TargetInfo = { name: string; hp: number; r: number; h: number; weak: Partial<Record<Weapon, number>>; ship?: boolean; air?: boolean; aa?: number };
export const TARGET_INFO: Record<TargetKind, TargetInfo> = {
  practice: { name: "Practice target", hp: 1, r: 30, h: 0, weak: { torpedo: 0, skip: 0, rocket: 0, gun: 0 } },
  depot: { name: "Supply depot", hp: 70, r: 26, h: 8, weak: { gun: 0.1 } },
  railcar: { name: "Supply rail car", hp: 35, r: 12, h: 4, weak: { gun: 0.2 } },
  balloon: { name: "Observation balloon", hp: 30, r: 13, h: 0, weak: { bomb: 0, torpedo: 0, skip: 0, rocket: 1.4, gun: 1 }, air: true },
  carrier: { name: "Iron Pact carrier", hp: 320, r: 70, h: 18, weak: { torpedo: 2.2, gun: 0 }, ship: true, aa: 0.8 },
  cruiser: { name: "Iron Pact cruiser", hp: 170, r: 45, h: 12, weak: { torpedo: 2, gun: 0 }, ship: true, aa: 1 },
  cargo: { name: "Supply ship", hp: 110, r: 38, h: 9, weak: { torpedo: 2, gun: 0 }, ship: true },
  runway: { name: "Runway", hp: 80, r: 40, h: 0, weak: { gun: 0, rocket: 0.3, torpedo: 0 } },
  parked: { name: "Parked plane", hp: 25, r: 12, h: 3, weak: { gun: 0.5 } },
  hangar: { name: "Hangar", hp: 90, r: 30, h: 12, weak: { gun: 0.05 } },
  factory: { name: "Tank factory", hp: 160, r: 40, h: 18, weak: { gun: 0 } },
  dam: { name: "Dam", hp: 300, r: 90, h: 40, weak: { bomb: 0.1, torpedo: 0.2, rocket: 0.05, gun: 0, skip: 1.2 } },
  bridge: { name: "Bridge", hp: 150, r: 26, h: 18, weak: { gun: 0, torpedo: 0 } },
  tank: { name: "Armoured column", hp: 35, r: 10, h: 3, weak: { gun: 0.15 } },
  sub: { name: "Submarine", hp: 60, r: 26, h: 4, weak: { torpedo: 1.6, gun: 0.1 }, ship: true },
  radar: { name: "Radar tower", hp: 60, r: 16, h: 30, weak: { gun: 0.15, rocket: 1.4 } },
  battery: { name: "Gun battery", hp: 55, r: 16, h: 5, weak: { gun: 0.1 }, aa: 1 },
  searchlight: { name: "Searchlight", hp: 25, r: 10, h: 4, weak: { gun: 0.5, rocket: 1.2 } },
  core: { name: "Prototype core", hp: 420, r: 46, h: 60, weak: { gun: 0, rocket: 0.8 } },
  tower: { name: "Shield tower", hp: 90, r: 18, h: 40, weak: { gun: 0.1, rocket: 1.2 } },
  convoy: { name: "Sky League supply ship", hp: 140, r: 38, h: 9, weak: {}, ship: true },
};
export const AVOID_NAMES: Record<AvoidKind, string> = { village: "the village", lighthouse: "the lighthouse", hospital: "the hospital ship", farm: "the farm" };

// ——————————————————————————— Terrain recipes ———————————————————————————
export type Palette = { low: [number, number, number]; mid: [number, number, number]; high: [number, number, number]; rock: [number, number, number]; snow: number };
/** How a mission's ground is made: a seeded heightfield on the same grid as Sky Aces (±5 km). */
export type Recipe = {
  seed: number;
  /** Ground height away from features (m; negative = sea floor), rolling hills and their size. */
  base: number;
  hills: number;
  scale: number;
  /** Ridged mountains (m) and where land meets sea (a straight coast: points with x·nx+z·nz > at are sea). */
  ridges?: number;
  coast?: { nx: number; nz: number; at: number; width: number };
  islands?: { x: number; z: number; r: number; top: number }[];
  /** Rivers and fjords carved below sea level. */
  rivers?: { pts: [number, number][]; w: number; depth: number }[];
  /** Flattened pads (airfields, targets, the dam's lake). */
  flats?: { x: number; z: number; r: number; y: number }[];
  /** Mountains (a peak with a flattened top for the finale's fortress). */
  peaks?: { x: number; z: number; r: number; top: number }[];
  palette: Palette;
  /** Terrain shading style: 0 = green and sand, 1 = rock strata, 2 = snow. */
  style: 0 | 1 | 2;
};
/** A solid box for collisions and the TV (dams, bridges, the fortress). */
export type Solid = { kind: "dam" | "bridge" | "wall"; x: number; y: number; z: number; hx: number; hy: number; hz: number; yaw: number };
export type World = { key: string; h: Float32Array; solids: Solid[]; recipe: Recipe };

function hash2(x: number, z: number, s: number) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x: number, z: number, s: number) {
  const ix = Math.floor(x),
    iz = Math.floor(z);
  let fx = x - ix,
    fz = z - iz;
  fx = fx * fx * (3 - 2 * fx);
  fz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, s),
    b = hash2(ix + 1, iz, s),
    c = hash2(ix, iz + 1, s),
    d = hash2(ix + 1, iz + 1, s);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}
function fbm(x: number, z: number, s: number, oct = 4) {
  let sum = 0,
    amp = 0.5,
    f = 1,
    n = 0;
  for (let i = 0; i < oct; i++) {
    sum += vnoise(x * f, z * f, s + i * 17) * amp;
    n += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / n;
}
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export function distLine(px: number, pz: number, pts: [number, number][]) {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i],
      [bx, bz] = pts[i + 1];
    const dx = bx - ax,
      dz = bz - az;
    const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    best = Math.min(best, Math.hypot(px - ax - dx * t, pz - az - dz * t));
  }
  return best;
}
/** Ground height of a recipe at a point (before sampling into the grid). */
export function recipeHeight(r: Recipe, x: number, z: number) {
  let y = r.base + (fbm(x / r.scale, z / r.scale, r.seed) - 0.5) * 2 * r.hills;
  if (r.ridges) {
    const ridge = 1 - Math.abs(fbm(x / 700, z / 700, r.seed + 4) * 2 - 1);
    y += ridge * ridge * r.ridges;
  }
  if (r.coast) {
    const d = x * r.coast.nx + z * r.coast.nz - r.coast.at;
    const k = smoothstep(-r.coast.width, r.coast.width, d);
    y = y + (-45 + (fbm(x / 600, z / 600, r.seed + 2) - 0.5) * 20 - y) * k;
  }
  for (const s of r.islands ?? []) {
    const d = Math.hypot(x - s.x, z - s.z) / s.r;
    if (d >= 1.3) continue;
    const n = fbm(x / 260, z / 260, r.seed + 5) - 0.5;
    const core = 1 - smoothstep(0, 1.1 + n * 0.4, d);
    y = Math.max(y, -40 + (s.top + 40) * Math.pow(core, 1.5) + n * 30 * core);
  }
  for (const p of r.peaks ?? []) {
    const d = Math.hypot(x - p.x, z - p.z) / p.r;
    if (d >= 1.6) continue;
    const k = 1 - smoothstep(0.18, 1.5, d);
    y = Math.max(y, y + (p.top - y) * k * (0.85 + 0.15 * fbm(x / 200, z / 200, r.seed + 8)));
  }
  for (const rv of r.rivers ?? []) {
    const d = distLine(x, z, rv.pts);
    const carve = 1 - smoothstep(rv.w, rv.w * 2.2, d);
    if (carve > 0) y = y + (-rv.depth - y) * carve;
  }
  for (const f of r.flats ?? []) {
    const d = Math.hypot(x - f.x, z - f.z);
    const k = 1 - smoothstep(f.r, f.r * 1.7, d);
    if (k > 0) y = y + (f.y - y) * k;
  }
  return y;
}
const worlds = new Map<string, World>();
/** Build (once) and return a mission's heightfield. Deterministic per recipe key. */
export function buildWorld(key: string, r: Recipe, solids: Solid[] = []): World {
  const hit = worlds.get(key);
  if (hit) return hit;
  const h = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) h[j * N + i] = recipeHeight(r, -HALF + i * CELL, -HALF + j * CELL);
  const w: World = { key, h, solids, recipe: r };
  worlds.set(key, w);
  if (worlds.size > 16) worlds.delete(worlds.keys().next().value!);
  return w;
}
/** Terrain height (m), bilinear between samples. */
export function heightAt(w: World, x: number, z: number) {
  const fx = Math.min(N - 1.001, Math.max(0, (x + HALF) / CELL)),
    fz = Math.min(N - 1.001, Math.max(0, (z + HALF) / CELL));
  const i = Math.floor(fx),
    j = Math.floor(fz);
  const u = fx - i,
    v = fz - j;
  const a = w.h[j * N + i],
    b = w.h[j * N + i + 1],
    c = w.h[(j + 1) * N + i],
    d = w.h[(j + 1) * N + i + 1];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** What a plane can hit underneath: the ground or the water. */
export const groundAt = (w: World, x: number, z: number) => Math.max(0, heightAt(w, x, z));
/** Does a recipe have open water anywhere (the TV then draws the sea)? */
export const hasSea = (r: Recipe) => r.base < 0 || !!r.coast || !!r.islands?.length || !!r.rivers?.length;
export function inSolid(o: Solid, x: number, y: number, z: number, margin = 0) {
  const dx = x - o.x,
    dz = z - o.z;
  const c = Math.cos(-o.yaw),
    s = Math.sin(-o.yaw);
  const lx = dx * c - dz * s,
    lz = dx * s + dz * c;
  return Math.abs(lx) <= o.hx + margin && Math.abs(lz) <= o.hz + margin && Math.abs(y - o.y) <= o.hy + margin;
}
/** Ground for the terrain nudge: the ground plus any solid the plane is above. */
export function groundFor(w: World, y: number, live: (o: Solid) => boolean = () => true) {
  return (x: number, z: number) => {
    let g = groundAt(w, x, z);
    for (const o of w.solids) if (live(o) && y > o.y - o.hy - 10 && inSolid(o, x, o.y, z, 20)) g = Math.max(g, o.y + o.hy);
    return g;
  };
}

// ——————————————————————————— Missions (data types) ———————————————————————————
export type TimeOfDay = "dawn" | "noon" | "dusk" | "night";
export type Weather = { wind: [number, number]; cover: number; base: number; storm?: boolean };
export type TargetDef = {
  kind: TargetKind;
  x: number;
  z: number;
  /** Height above the ground (balloons, the core on its mountain) or a fixed height (bridges, the dam). */
  y?: number;
  h?: number;
  group: string;
  /** Hidden until a trigger shows it (a fleet in the clouds, a surfacing submarine). */
  hidden?: boolean;
  /** Moving targets: a path and speed (m/s); looped or one-way. */
  path?: [number, number][];
  speed?: number;
  loop?: boolean;
  /** Friendly (protect it, never a target). */
  friendly?: boolean;
  /** Shielded until a trigger lowers the shield (the finale's core). */
  shield?: boolean;
  /** Another name a trigger can show it by (submarines surfacing in turns). */
  tag?: string;
};
export type AvoidDef = { kind: AvoidKind; x: number; z: number; r: number };
export type ObjectiveDef = {
  id: string;
  text: string;
  primary: boolean;
  kind: "destroy" | "rings" | "reach" | "rtb" | "avoid" | "protect" | "time" | "takeoff" | "precision" | "wings";
  group?: string;
  count?: number;
  zone?: { x: number; z: number; r: number };
  t?: number;
  hidden?: boolean;
};
export type Cond =
  | { on: "start" }
  | { on: "time"; t: number }
  | { on: "destroyed"; group: string; count?: number }
  | { on: "zone"; x: number; z: number; r: number }
  | { on: "objective"; id: string }
  | { on: "hp"; below: number }
  | { on: "reached"; group: string; x: number; z: number; r: number };
export type Action =
  | { do: "radio"; who: string; text: string }
  | { do: "spawn"; wave: string }
  | { do: "show"; group: string }
  | { do: "objective"; id: string }
  | { do: "move"; group: string }
  | { do: "unshield"; group: string }
  | { do: "checkpoint" }
  | { do: "callout"; text: string }
  | { do: "halt"; group: string }
  | { do: "fail"; why: string }
  | { do: "launch"; group: string; type: HeavyType };
export type TriggerDef = { id: string; when: Cond; then: Action[] };
export type WaveDef = { fighters?: { type: HeavyType; n: number; from?: "behind" | "ahead" | "left" | "right"; dist?: number }[]; escorts?: number; wings?: number };
export type FlakZone = { x: number; z: number; r: number; power: number };
export type MissionDef = {
  id: string;
  chapter: 1 | 2 | 3 | 4;
  title: string;
  place: string;
  year: string;
  plane: HeavyType;
  foe: HeavyType;
  time: TimeOfDay;
  weather: Weather;
  terrain: Recipe;
  solids?: Solid[];
  start: { x: number; y: number; z: number; h: number; v: number; ground?: "runway" | "deck" };
  home: { x: number; z: number; r: number };
  load: { bombs: number; torpedoes?: number; skips?: number; rockets?: number; practice?: boolean };
  targets: TargetDef[];
  avoid: AvoidDef[];
  rings?: [number, number, number][];
  objectives: ObjectiveDef[];
  triggers: TriggerDef[];
  waves: Record<string, WaveDef>;
  flak: FlakZone[];
  /** Searchlights sweep at night; they make flak more accurate while they hold you. */
  lights?: { x: number; z: number }[];
  /** Seconds for the time part of the third star. */
  par: number;
  briefing: string;
  history: string;
  music: "march" | "swing" | "night" | "arctic" | "finale";
  /** Text for the cinematic flyover. */
  intro: string;
  /** Specials on this mission's phone buttons. */
  special: "none" | "torpedo" | "rockets" | "skip";
  /** Optional dive-bombing cue on the HUD. */
  dive?: boolean;
};

// ——————————————————————————— Triggers ———————————————————————————
export type TriggerCtx = {
  clock: number;
  /** How many of a group are destroyed, and how many there are. */
  group: (g: string) => { dead: number; total: number };
  inZone: (x: number, z: number, r: number) => boolean;
  /** Has any live target of a group come within a zone? */
  reached: (g: string, x: number, z: number, r: number) => boolean;
  done: (objective: string) => boolean;
  hp: number;
};
/** Is a trigger's condition true now? */
export function condMet(c: Cond, ctx: TriggerCtx) {
  switch (c.on) {
    case "start":
      return true;
    case "time":
      return ctx.clock >= c.t;
    case "destroyed": {
      const g = ctx.group(c.group);
      return g.total > 0 && g.dead >= (c.count ?? g.total);
    }
    case "zone":
      return ctx.inZone(c.x, c.z, c.r);
    case "objective":
      return ctx.done(c.id);
    case "hp":
      return ctx.hp < c.below;
    case "reached":
      return ctx.reached(c.group, c.x, c.z, c.r);
  }
}
/** The triggers that fire now (each fires once): their ids are added to `fired`. */
export function dueTriggers(defs: TriggerDef[], fired: Set<string>, ctx: TriggerCtx) {
  const out: TriggerDef[] = [];
  for (const t of defs) {
    if (fired.has(t.id) || !condMet(t.when, ctx)) continue;
    fired.add(t.id);
    out.push(t);
  }
  return out;
}

// ——————————————————————————— The rear turret from the gunner's phone ———————————————————————————
/**
 * Where the back of the phone points (the way a camera looks): compass yaw (rad, from the
 * phone's own north) and elevation (rad, + up). The gunner holds the phone upright and points it.
 */
export function pointing(alpha: number, beta: number, gamma: number) {
  const { Z } = deviceAxes(alpha, beta, gamma);
  const d: [number, number, number] = [-Z[0], -Z[1], -Z[2]];
  return { yaw: Math.atan2(d[0], d[1]), pitch: Math.asin(clamp(d[2], -1, 1)) };
}
/**
 * Turret aim from the phone, relative to the centre set in setup (pointing straight back out of
 * the tail): yaw + = the gunner's right, pitch + = up; clamped to the turret's swing. Returned
 * also as −1..1 numbers for the phone packet.
 */
export function turretAim(alpha: number, beta: number, gamma: number, center: { yaw: number; pitch: number }) {
  const p = pointing(alpha, beta, gamma);
  const dy = Math.atan2(Math.sin(p.yaw - center.yaw), Math.cos(p.yaw - center.yaw));
  const yaw = clamp(dy, -TUNING.turret.yaw, TUNING.turret.yaw);
  const pitch = clamp(p.pitch - center.pitch, -TUNING.turret.down, TUNING.turret.up);
  return { yaw, pitch, mx: yaw / TUNING.turret.yaw, mz: pitch >= 0 ? pitch / TUNING.turret.up : pitch / TUNING.turret.down };
}
/** Turret angles back from the packet's −1..1 numbers. */
export const turretFrom = (mx: number, mz: number) => ({ yaw: clamp(mx, -1, 1) * TUNING.turret.yaw, pitch: mz >= 0 ? Math.min(1, mz) * TUNING.turret.up : Math.max(-1, mz) * TUNING.turret.down });
/**
 * The turret's world direction for a plane heading h (pitch p): straight back out of the tail,
 * turned by the gunner's yaw (to the gunner's right, which is the plane's left) and pitch.
 */
export function turretDir(h: number, p: number, yaw: number, pitch: number): [number, number, number] {
  const back = h + Math.PI;
  // Facing the tail, a turn to the gunner's right (the plane's left) adds to the angle.
  const a = back + yaw;
  const el = pitch - p;
  return [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)];
}

// ——————————————————————————— Snapshot types ———————————————————————————
export type Role = "pilot" | "gunner" | "nav";
export type Seat = { id: string; name: string; role: Role; connected: boolean; ready: boolean; kb: boolean; auto: boolean; lag: number; display: string; outfit: string };
export type Turret = { yaw: number; pitch: number; firing: boolean; heat: number; over: boolean; human: boolean; target: string | null };
export type Plane = {
  type: HeavyType;
  x: number;
  y: number;
  z: number;
  h: number;
  p: number;
  b: number;
  v: number;
  throttle: number;
  engines: Engine[];
  fuel: number;
  leak: boolean;
  hydraulics: number;
  hp: number;
  max: number;
  crew: number;
  crewOk: number;
  bay: boolean;
  bombs: number;
  torpedoes: number;
  skips: number;
  rockets: number;
  flares: number;
  extinguishers: number;
  sight: boolean;
  brake: boolean;
  rtb: boolean;
  /** On the runway or the carrier deck (before take-off). */
  ground: boolean;
  down: boolean;
  auto: boolean;
  hurt: number;
  turret: Turret;
  escortCd: number;
  /** The bombsight's predicted impact, and the special weapon's release window. */
  aim: { x: number; z: number; t: number } | null;
  window: { kind: "torpedo" | "skip" | "dive" | "none"; ok: boolean; cue: string };
  lit: boolean;
};
export type Foe = { id: string; type: HeavyType; side: 0 | 1; wing: boolean; x: number; y: number; z: number; h: number; p: number; b: number; v: number; hp: number; down: boolean; firing: boolean; hurt: number };
export type TargetView = { id: string; kind: TargetKind; group: string; x: number; y: number; z: number; h: number; hp: number; max: number; dead: boolean; sink: number; hidden: boolean; friendly: boolean; shield: boolean };
export type Shot = { id: number; kind: "bomb" | "practice" | "torpedo" | "skip" | "rocket"; x: number; y: number; z: number; vx: number; vy: number; vz: number; running?: boolean };
export type Boom = { id: number; x: number; y: number; z: number; at: number; size: number; kind: "bomb" | "water" | "flak" | "plane" | "hit" | "skip" | "dust" | "ship" | "practice" };
export type ObjView = { id: string; text: string; primary: boolean; state: "active" | "done" | "failed"; n: number; of: number };
export type Radio = { at: number; who: string; text: string };
export type Callout = { at: number; text: string; kind: "good" | "bad" | "info" | "big" };
export type Mark = { id: number; x: number; z: number; at: number; by: string };
export type Settings = { film: boolean; sight: "easy" | "hard"; nudge: boolean };
export type Result = {
  ok: boolean;
  stars: number;
  why: string;
  time: number;
  drops: number;
  hits: number;
  precision: number;
  bonusDone: number;
  bonusOf: number;
  crewOk: boolean;
  medals: string[];
  unlocked: string | null;
  score: number;
};
export type Phase = "campaign" | "briefing" | "intro" | "play" | "debrief";
export type InstantOpts = { map: string; era: Era; target: "ships" | "bridge" | "depot" | "radar" | "airfield" };
export type Progress = { stars: Record<string, number>; best: Record<string, number>; medals: string[] };
export type Bomber = {
  game: "bomber";
  phase: Phase;
  mission: string;
  instant: InstantOpts | null;
  progress: Progress;
  signedIn: boolean;
  settings: Settings;
  clock: number;
  paused: boolean;
  message: string;
  event: number;
  seats: Seat[];
  plane: Plane | null;
  foes: Foe[];
  targets: TargetView[];
  shots: Shot[];
  booms: Boom[];
  chutes: Chute[];
  objectives: ObjView[];
  radio: Radio[];
  callouts: Callout[];
  marks: Mark[];
  lights: { x: number; z: number; h: number; p: number; on: boolean }[];
  wind: [number, number];
  result: Result | null;
  checkpoint: boolean;
  /** Bomb cam: the latest bomb in the air (follow it down). */
  bombCam: number;
  seed: number;
};

// ——————————————————————————— Stars, medals and progress ———————————————————————————
/** 1 star for the primary objectives; 2 with every bonus; 3 also with precision, the crew safe and inside par time. */
export function starsFor(r: { ok: boolean; bonusDone: number; bonusOf: number; precision: number; crewOk: boolean; time: number; par: number }) {
  if (!r.ok) return 0;
  let s = 1;
  if (r.bonusDone >= r.bonusOf) s++;
  if (s === 2 && r.precision >= 0.5 && r.crewOk && r.time <= r.par) s++;
  return s;
}
export const MEDALS: { id: string; name: string; text: string; color: [string, string] }[] = [
  { id: "canvas", name: "Canvas Wings Ribbon", text: "Finish Chapter 1", color: ["#c9a46a", "#6b4f2a"] },
  { id: "pacific", name: "Pacific Thunder Ribbon", text: "Finish Chapter 2", color: ["#3f8fe0", "#f4f1ea"] },
  { id: "fortress", name: "Fortress Europe Ribbon", text: "Finish Chapter 3", color: ["#7a8b5a", "#dc2b45"] },
  { id: "northern", name: "Northern Lights Ribbon", text: "Finish Chapter 4", color: ["#5aff8c", "#2a3f7a"] },
  { id: "pin", name: "Precision Pin", text: "Every bomb on target in a mission (3 or more)", color: ["#ebf538", "#14141f"] },
  { id: "neighbour", name: "Good Neighbour Medal", text: "Leave a village, lighthouse or hospital ship untouched", color: ["#ffffff", "#5ad1ff"] },
  { id: "homeward", name: "Homeward Bound Cross", text: "Finish a mission with an engine out", color: ["#ff8a1f", "#14141f"] },
  { id: "steady", name: "Steady Hands Star", text: "Skip a bouncing bomb into the dam", color: ["#c48bff", "#ffffff"] },
  { id: "gold", name: "Gold Wings", text: "Three stars on every campaign mission", color: ["#ffd24a", "#8a6a00"] },
];
export const emptyProgress = (): Progress => ({ stars: {}, best: {}, medals: [] });
/** A progress object from anywhere (a browser's saved copy, an old file): only known missions and medals, sane numbers. */
export function cleanProgress(p: unknown, missionIds: string[]): Progress {
  const out = emptyProgress();
  if (!p || typeof p !== "object") return out;
  const o = p as Record<string, unknown>;
  const stars = (o.stars && typeof o.stars === "object" ? o.stars : {}) as Record<string, unknown>;
  const best = (o.best && typeof o.best === "object" ? o.best : {}) as Record<string, unknown>;
  for (const id of missionIds) {
    const s = stars[id];
    if (Number.isInteger(s) && (s as number) >= 1 && (s as number) <= 3) out.stars[id] = s as number;
    const b = best[id];
    if (typeof b === "number" && Number.isFinite(b) && b > 0) out.best[id] = Math.min(1e6, Math.round(b));
  }
  if (Array.isArray(o.medals)) for (const m of o.medals) if (typeof m === "string" && MEDALS.some((x) => x.id === m) && !out.medals.includes(m)) out.medals.push(m);
  return out;
}
/** Missions unlock in order: the first is always open; each next one opens when the one before has a star. */
export function unlocked(p: Progress, order: string[], id: string) {
  const i = order.indexOf(id);
  if (i < 0) return false;
  return i === 0 || (p.stars[order[i - 1]] ?? 0) >= 1;
}
/** The next locked mission a result opens, if any. */
export function nextMission(order: string[], id: string) {
  const i = order.indexOf(id);
  return i >= 0 && i + 1 < order.length ? order[i + 1] : null;
}
/**
 * Save a mission result into progress: best stars and score, then any medals it earns. Returns
 * the medals won this time.
 */
export function record(p: Progress, chapters: string[][], id: string, r: { stars: number; score: number; precision: number; drops: number; hits: number; avoidKept: boolean; engineOut: boolean; skipHit: boolean }) {
  if (r.stars < 1) return [];
  p.stars[id] = Math.max(p.stars[id] ?? 0, r.stars);
  p.best[id] = Math.max(p.best[id] ?? 0, r.score);
  const won: string[] = [];
  const give = (m: string) => {
    if (!p.medals.includes(m)) {
      p.medals.push(m);
      won.push(m);
    }
  };
  const ids = ["canvas", "pacific", "fortress", "northern"];
  chapters.forEach((ch, i) => {
    if (ch.every((m) => (p.stars[m] ?? 0) >= 1)) give(ids[i]);
  });
  if (r.drops >= 3 && r.hits >= r.drops) give("pin");
  if (r.avoidKept) give("neighbour");
  if (r.engineOut) give("homeward");
  if (r.skipHit) give("steady");
  if (chapters.flat().every((m) => (p.stars[m] ?? 0) >= 3)) give("gold");
  return won;
}
export const ordinal = (n: number) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
export const RAD_ = RAD;

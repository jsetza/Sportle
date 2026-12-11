/**
 * Sportle Sky Aces (fighter-jet battle royale): the arenas (procedural terrain, ships, bridges and
 * a dam), times of day, modes, every tuning number in one TUNING table, and the snapshot types the
 * server sends. Shared by the server (rules and physics), the TV and the phone.
 *
 * The aircraft flight model, damage and ejection are in aircraft.ts and the weapons in
 * munitions.ts (both shared with the next game, Sportle Bomber Missions). Everything is original:
 * fictional jets, factions, places and words. Family-friendly: a hit jet bursts and its pilot
 * always ejects with a parachute.
 */
import { AIRFRAMES, JET_TYPES } from "./aircraft.ts";
import type { Chute, JetType } from "./aircraft.ts";
import type { GunSpec, MissileSpec, RocketSpec, MineSpec, FlareSpec } from "./munitions.ts";

export { AIRFRAMES, JET_TYPES };
export type { JetType };
const RAD = Math.PI / 180;

/** Seeded random numbers (mulberry32), so every match and test replays exactly. */
export function rng(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const ordinal = (n: number) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");

// ——————————————————————————— Tuning ———————————————————————————
export type Secondary = "heat" | "radar" | "swarm" | "mine";
export const SECONDARIES: Secondary[] = ["heat", "radar", "swarm", "mine"];
/** Original weapon names for the HUD. */
export const WEAPON_NAMES: Record<Secondary | "cannon", string> = { cannon: "Cannon", heat: "Heat-seeker", radar: "Radar missile", swarm: "Swarm rockets", mine: "Pulse mine" };
export const WEAPON_SHORT: Record<Secondary, string> = { heat: "HEAT", radar: "RADAR", swarm: "SWARM", mine: "MINE" };
export type BotLevel = "rookie" | "veteran" | "ace";
export type Persona = "aggressive" | "sniper" | "coward";
/** Every number that sets how Sky Aces plays, in one place (m, s, rad, m/s). */
export const TUNING = {
  cannon: { rate: 14, speed: 950, life: 1.15, damage: 3.4, spread: 0.012, heatPerSec: 0.24, cool: 0.34, overheatAt: 1, resumeAt: 0.35, range: 1050 } satisfies GunSpec,
  heat: { speed: 340, accel: 170, turn: 2.0, life: 7, damage: 55, fuse: 14, lockTime: 1.0, cone: 18 * RAD, range: 1700, rear: 70 * RAD, flareChance: 0.8, notchG: 99, notchRate: 0 } satisfies MissileSpec,
  radar: { speed: 310, accel: 120, turn: 1.45, life: 12, damage: 48, fuse: 16, lockTime: 2.2, cone: 30 * RAD, range: 3200, rear: Math.PI, flareChance: 0, notchG: 6, notchRate: 0.8 } satisfies MissileSpec,
  swarm: { speed: 430, life: 2.4, damage: 13, burst: 6, spread: 0.035, splash: 16, fuse: 9, gap: 0.07 } satisfies RocketSpec,
  mine: { life: 25, arm: 1.2, trigger: 70, radius: 130, emp: 3.5, damage: 10 } satisfies MineSpec,
  flares: { per: 4, life: 3, recharge: 9, max: 6 } satisfies FlareSpec,
  /** Missiles/rockets/mines a crate gives. */
  crateAmmo: { heat: 2, radar: 2, swarm: 2, mine: 2 } as Record<Secondary, number>,
  repair: { amount: 60, over: 4 },
  overdrive: { time: 10, rate: 1.8 },
  emp: { slow: 0.7 },
  /** Barrel roll (flick gesture): time, cooldown and the chance it breaks a missile lock. */
  roll: { time: 0.8, cooldown: 4, breakChance: 0.25 },
  crates: { perSqKm: 0.7, max: 30, respawn: 25, radius: 34, minClear: 140 },
  drop: { every: 50, from: 1500, to: 380, sink: 10, radius: 44 },
  /** Battle royale storm: each stage waits, then shrinks the circle to `frac` of its radius; damage per second outside. */
  storm: {
    stages: [
      { wait: 40, shrink: 25, frac: 0.62, dps: 3 },
      { wait: 30, shrink: 20, frac: 0.55, dps: 5 },
      { wait: 25, shrink: 18, frac: 0.5, dps: 8 },
      { wait: 20, shrink: 15, frac: 0.45, dps: 12 },
      { wait: 18, shrink: 15, frac: 0.0, dps: 18 },
    ],
    final: 380,
    warn: 10,
    /** After the last stage the circle closes (m/s) and the storm bites harder. */
    closeRate: 5,
    closeDps: 22,
  },
  /** Team Dogfight: seconds to respawn; Duos: seconds a partner must survive to re-launch a downed teammate. */
  respawn: 3,
  relaunch: 30,
  duel: { radius: 1500, gap: 4, start: 1100 },
  /** Start loadouts (secondary ammo) by mode. */
  loadout: {
    royale: { heat: 2, radar: 0, swarm: 0, mine: 0 },
    duel: { heat: 4, radar: 2, swarm: 0, mine: 0 },
    team: { heat: 4, radar: 1, swarm: 2, mine: 0 },
    training: { heat: 0, radar: 0, swarm: 0, mine: 0 },
    free: { heat: 0, radar: 0, swarm: 0, mine: 0 },
  } as Record<Mode, Record<Secondary, number>>,
  flaresStart: 4,
  awayMs: 2500,
  bots: {
    rookie: { aim: 9 * RAD, react: 1.1, flare: 0.35, dodge: 0.3, lead: 0.5, gunRange: 650, skill: 0.6 },
    veteran: { aim: 5 * RAD, react: 0.6, flare: 0.65, dodge: 0.65, lead: 0.85, gunRange: 800, skill: 0.8 },
    ace: { aim: 3 * RAD, react: 0.3, flare: 0.9, dodge: 0.9, lead: 1, gunRange: 900, skill: 1 },
  } as Record<BotLevel, { aim: number; react: number; flare: number; dodge: number; lead: number; gunRange: number; skill: number }>,
} as const;
export const BOT_LEVELS: { id: BotLevel; name: string }[] = [
  { id: "rookie", name: "Rookie" },
  { id: "veteran", name: "Veteran" },
  { id: "ace", name: "Ace" },
];
export const PERSONAS: Persona[] = ["aggressive", "sniper", "coward"];
export const BOT_NAMES = ["Rex", "Nova", "Blitz", "Sable", "Comet", "Juno", "Echo", "Zephyr", "Pip", "Rook", "Vega", "Kestrel", "Flint", "Mako", "Lark", "Bolt", "Quill", "Sprocket"];

// ——————————————————————————— Factions and paint ———————————————————————————
/** Fictional factions: a body colour and an emblem shape (no real insignia). Sportle accent is on every tail and wingtip. */
export const FACTIONS: { name: string; body: [number, number, number]; dark: [number, number, number]; emblem: "comet" | "flame" | "flake" | "leaf" | "moon" | "sun" }[] = [
  { name: "Comet Wing", body: [0.36, 0.45, 0.56], dark: [0.2, 0.26, 0.34], emblem: "comet" },
  { name: "Ember Wing", body: [0.58, 0.3, 0.24], dark: [0.34, 0.16, 0.13], emblem: "flame" },
  { name: "Glacier Wing", body: [0.72, 0.76, 0.8], dark: [0.48, 0.53, 0.6], emblem: "flake" },
  { name: "Jade Wing", body: [0.32, 0.44, 0.34], dark: [0.19, 0.27, 0.2], emblem: "leaf" },
  { name: "Dusk Wing", body: [0.38, 0.32, 0.5], dark: [0.22, 0.18, 0.3], emblem: "moon" },
  { name: "Sunburst Wing", body: [0.66, 0.58, 0.36], dark: [0.42, 0.36, 0.2], emblem: "sun" },
];
/** Sportle accent (tails and wingtips) and team colours for team modes. */
export const ACCENT: [number, number, number] = [0.92, 0.96, 0.22];
export const TEAM_COLORS: [number, number, number][] = [
  [0.33, 0.66, 0.98],
  [0.98, 0.45, 0.22],
];

// ——————————————————————————— Modes ———————————————————————————
export type Mode = "royale" | "duel" | "team" | "training" | "free";
export const MODES: { id: Mode; name: string; note: string }[] = [
  { id: "royale", name: "Battle Royale", note: "8–16 jets, the storm closes in, last jet flying wins" },
  { id: "duel", name: "1v1 Duel", note: "head-on start, best of 3 or 5 rounds" },
  { id: "team", name: "Team Dogfight", note: "2v2 or 4v4 with respawns, first to N takedowns" },
  { id: "training", name: "Training", note: "a guided flight lesson" },
  { id: "free", name: "Free Flight", note: "no enemies, just fly" },
];
export type Squads = "solo" | "duos";
export const MAX_HUMANS = 8;
export const MAX_JETS = 16;

// ——————————————————————————— Maps and terrain ———————————————————————————
export type MapId = "archipelago" | "canyon" | "fjords";
export type TimeId = "dawn" | "noon" | "sunset" | "night";
export const TIMES: { id: TimeId; name: string }[] = [
  { id: "dawn", name: "Dawn" },
  { id: "noon", name: "Noon" },
  { id: "sunset", name: "Sunset" },
  { id: "night", name: "Night" },
];
/** A solid box (a dam, a bridge deck, a ship hull): centre, half-sizes and yaw. */
export type Obstacle = { kind: "dam" | "bridge" | "carrier" | "escort"; x: number; y: number; z: number; hx: number; hy: number; hz: number; yaw: number };
export type Ship = { kind: "carrier" | "escort"; x: number; z: number; h: number };
export type MapDef = {
  id: MapId;
  name: string;
  note: string;
  /** Arena radius (m) and sea level (or null: no sea). */
  radius: number;
  sea: boolean;
  /** Cloud layer: base height, thickness, how much of the sky it covers (0..1), and low cloud. */
  cloudBase: number;
  cloudTop: number;
  cover: number;
  ships: Ship[];
  /** Where Duels are flown (a small arena inside the big one). */
  duel: [number, number];
  seed: number;
  /** Ground colours (low, mid, high) and rock. */
  palette: { low: [number, number, number]; mid: [number, number, number]; high: [number, number, number]; rock: [number, number, number]; snow: number };
};
export const MAPS: MapDef[] = [
  {
    id: "archipelago",
    name: "Archipelago",
    note: "tropical islands, a carrier group and sea stacks to weave through",
    radius: 3800,
    sea: true,
    cloudBase: 900,
    cloudTop: 1500,
    cover: 0.45,
    ships: [
      { kind: "carrier", x: -1900, z: 600, h: 0.35 },
      { kind: "escort", x: -1550, z: 1050, h: 0.35 },
      { kind: "escort", x: -2250, z: 250, h: 0.35 },
    ],
    duel: [700, -600],
    seed: 9127,
    palette: { low: [0.86, 0.8, 0.6], mid: [0.22, 0.46, 0.2], high: [0.3, 0.38, 0.22], rock: [0.42, 0.38, 0.33], snow: 9999 },
  },
  {
    id: "canyon",
    name: "Red Canyon",
    note: "a desert canyon network for low, tight chases, with a dam and bridges",
    radius: 3500,
    sea: false,
    cloudBase: 1300,
    cloudTop: 1800,
    cover: 0.25,
    ships: [],
    duel: [0, 0],
    seed: 4471,
    palette: { low: [0.62, 0.36, 0.22], mid: [0.72, 0.42, 0.25], high: [0.8, 0.56, 0.36], rock: [0.56, 0.3, 0.2], snow: 9999 },
  },
  {
    id: "fjords",
    name: "Frozen Fjords",
    note: "snowy cliffs, low clouds and the aurora at night",
    radius: 3800,
    sea: true,
    cloudBase: 520,
    cloudTop: 1000,
    cover: 0.55,
    ships: [{ kind: "carrier", x: 2300, z: -400, h: Math.PI + 0.25 }],
    duel: [-500, 400],
    seed: 6203,
    palette: { low: [0.34, 0.36, 0.33], mid: [0.28, 0.33, 0.3], high: [0.5, 0.5, 0.52], rock: [0.38, 0.38, 0.4], snow: 420 },
  },
];
export const mapDef = (id: MapId) => MAPS.find((m) => m.id === id) ?? MAPS[0];
export const CEILING = 3200;
/** The heightfield covers ±HALF metres in N×N samples (~19.5 m apart). */
export const HALF = 5000;
export const N = 513;
export const CELL = (HALF * 2) / (N - 1);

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
function fbm(x: number, z: number, s: number, oct = 5) {
  let sum = 0,
    amp = 0.5,
    f = 1,
    norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += vnoise(x * f, z * f, s + i * 17) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / norm;
}
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Distance from a point to a polyline (flat). */
function distLine(px: number, pz: number, pts: [number, number][]) {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i],
      [bx, bz] = pts[i + 1];
    const dx = bx - ax,
      dz = bz - az;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(px - ax - dx * t, pz - az - dz * t));
  }
  return best;
}
/** A winding channel from a start, heading `h`, `n` steps of `step` metres. */
function channel(R: () => number, x: number, z: number, h: number, n: number, step: number) {
  const pts: [number, number][] = [[x, z]];
  for (let i = 0; i < n; i++) {
    h += (R() - 0.5) * 0.9;
    x += Math.cos(h) * step;
    z += Math.sin(h) * step;
    pts.push([x, z]);
  }
  return pts;
}
export type Terrain = {
  id: MapId;
  h: Float32Array;
  /** Bridges, the dam and ship hulls. */
  obstacles: Obstacle[];
  /** Canyon/fjord centrelines (for bots and the rendering of river beds). */
  channels: [number, number][][];
  stacks: { x: number; z: number; r: number; top: number }[];
};
const terrains = new Map<MapId, Terrain>();
/** Build (once) and return a map's heightfield and obstacles. Deterministic per map. */
export function terrain(id: MapId): Terrain {
  const hit = terrains.get(id);
  if (hit) return hit;
  const m = mapDef(id);
  const R = rng(m.seed);
  const h = new Float32Array(N * N);
  const obstacles: Obstacle[] = [];
  const channels: [number, number][][] = [];
  const stacks: Terrain["stacks"] = [];
  const keepSea = m.ships.map((s) => [s.x, s.z, 650] as const);
  if (id === "archipelago") {
    const islands: { x: number; z: number; r: number; top: number }[] = [];
    while (islands.length < 11) {
      const a = R() * Math.PI * 2,
        d = 400 + R() * 3100;
      const isl = { x: Math.cos(a) * d, z: Math.sin(a) * d, r: 260 + R() * 520, top: 110 + R() * 300 };
      if (keepSea.some(([x, z, r]) => Math.hypot(isl.x - x, isl.z - z) < r + isl.r)) continue;
      if (Math.hypot(isl.x - m.duel[0], isl.z - m.duel[1]) < 900) continue;
      islands.push(isl);
    }
    islands.push({ x: 1600, z: 1700, r: 900, top: 620 }); // the big volcanic island
    for (let c = 0; c < 3; c++) {
      const a = R() * Math.PI * 2,
        d = 1200 + R() * 2000;
      const cx = Math.cos(a) * d,
        cz = Math.sin(a) * d;
      if (keepSea.some(([x, z, r]) => Math.hypot(cx - x, cz - z) < r + 200)) {
        c--;
        continue;
      }
      for (let k = 0; k < 7; k++) stacks.push({ x: cx + (R() - 0.5) * 700, z: cz + (R() - 0.5) * 700, r: 34 + R() * 18, top: 140 + R() * 130 });
    }
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = -HALF + i * CELL,
          z = -HALF + j * CELL;
        let y = -75 + fbm(x / 900, z / 900, m.seed) * 40;
        for (const s of islands) {
          const d = Math.hypot(x - s.x, z - s.z) / s.r;
          if (d >= 1.25) continue;
          const n = fbm(x / 260, z / 260, m.seed + 5) - 0.5;
          const core = 1 - smooth(0, 1.1 + n * 0.5, d);
          y = Math.max(y, -40 + (s.top + 40) * Math.pow(core, 1.6) + n * 50 * core);
        }
        for (const s of stacks) {
          const d = Math.hypot(x - s.x, z - s.z);
          if (d < s.r * 1.6) y = Math.max(y, s.top * (1 - smooth(s.r * 0.75, s.r * 1.6, d)) - 20 * smooth(s.r, s.r * 1.6, d));
        }
        h[j * N + i] = y;
      }
  } else if (id === "canyon") {
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + R() * 0.6;
      channels.push(channel(R, Math.cos(a) * 4200, Math.sin(a) * 4200, a + Math.PI + (R() - 0.5) * 0.5, 26, 330));
    }
    channels.push(channel(R, -3800, 2600, -0.4, 24, 330));
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = -HALF + i * CELL,
          z = -HALF + j * CELL;
        const n = fbm(x / 700, z / 700, m.seed);
        // Plateau with stepped mesas, carved by the canyons.
        let y = 300 + (n - 0.5) * 120;
        const steps = Math.floor(y / 45) * 45;
        y = steps + (y - steps) * 0.35;
        let d = Infinity;
        for (const c of channels) d = Math.min(d, distLine(x, z, c));
        const w = 95 + fbm(x / 500, z / 500, m.seed + 9) * 70;
        const carve = 1 - smooth(w, w + 150, d);
        const floor = 28 + fbm(x / 300, z / 300, m.seed + 3) * 18;
        y = y + (floor - y) * carve;
        h[j * N + i] = y;
      }
    // The dam across the first canyon and bridges over the others.
    const put = (c: [number, number][], at: number, kind: Obstacle["kind"]) => {
      const i = Math.floor(at * (c.length - 1));
      const [ax, az] = c[i],
        [bx, bz] = c[i + 1];
      const yaw = Math.atan2(bz - az, bx - ax);
      const mx = (ax + bx) / 2,
        mz = (az + bz) / 2;
      if (kind === "dam") obstacles.push({ kind, x: mx, y: 140, z: mz, hx: 16, hy: 120, hz: 230, yaw });
      else obstacles.push({ kind, x: mx, y: 175, z: mz, hx: 9, hy: 4, hz: 260, yaw });
    };
    put(channels[0], 0.42, "dam");
    put(channels[1], 0.5, "bridge");
    put(channels[2], 0.38, "bridge");
    put(channels[4], 0.55, "bridge");
  } else {
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + R() * 0.5;
      channels.push(channel(R, Math.cos(a) * 4600, Math.sin(a) * 4600, a + Math.PI + (R() - 0.5) * 0.3, 22, 320));
    }
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = -HALF + i * CELL,
          z = -HALF + j * CELL;
        const n = fbm(x / 1100, z / 1100, m.seed);
        const ridge = 1 - Math.abs(fbm(x / 600, z / 600, m.seed + 4) * 2 - 1);
        let y = 150 + n * 520 + ridge * ridge * 380;
        let d = Infinity;
        for (const c of channels) d = Math.min(d, distLine(x, z, c));
        const w = 170 + fbm(x / 600, z / 600, m.seed + 9) * 150;
        const carve = 1 - smooth(w, w + 260, d);
        y = y + (-55 - y) * carve;
        // Open water round the carrier and in the middle (the fjords meet in a sound).
        for (const [sx, sz, r] of keepSea) y = y + (-55 - y) * (1 - smooth(r * 0.8, r * 1.5, Math.hypot(x - sx, z - sz)));
        y = y + (-55 - y) * (1 - smooth(700, 1300, Math.hypot(x - m.duel[0], z - m.duel[1])));
        h[j * N + i] = y;
      }
  }
  for (const s of m.ships) {
    const big = s.kind === "carrier";
    obstacles.push({ kind: s.kind, x: s.x, y: big ? 10 : 7, z: s.z, hx: big ? 135 : 70, hy: big ? 12 : 9, hz: big ? 21 : 9, yaw: s.h });
  }
  const t: Terrain = { id, h, obstacles, channels, stacks };
  terrains.set(id, t);
  return t;
}
/** Terrain height (m) at a point, bilinear between samples; outside the field it's the edge value. */
export function heightAt(t: Terrain, x: number, z: number) {
  const fx = Math.min(N - 1.001, Math.max(0, (x + HALF) / CELL)),
    fz = Math.min(N - 1.001, Math.max(0, (z + HALF) / CELL));
  const i = Math.floor(fx),
    j = Math.floor(fz);
  const u = fx - i,
    v = fz - j;
  const a = t.h[j * N + i],
    b = t.h[j * N + i + 1],
    c = t.h[(j + 1) * N + i],
    d = t.h[(j + 1) * N + i + 1];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** What a jet can hit underneath: terrain or the sea surface. */
export function groundAt(t: Terrain, x: number, z: number) {
  const y = heightAt(t, x, z);
  return mapDef(t.id).sea ? Math.max(0, y) : y;
}
/** Is a point inside an obstacle box (with a margin)? */
export function inObstacle(o: Obstacle, x: number, y: number, z: number, margin = 0) {
  const dx = x - o.x,
    dz = z - o.z;
  const c = Math.cos(-o.yaw),
    s = Math.sin(-o.yaw);
  const lx = dx * c - dz * s,
    lz = dx * s + dz * c;
  return Math.abs(lx) <= o.hx + margin && Math.abs(lz) <= o.hz + margin && Math.abs(y - o.y) <= o.hy + margin;
}
/** Ground for one jet's terrain nudge: terrain, plus the top of any obstacle it is above (not under). */
export function groundFor(t: Terrain, y: number) {
  return (x: number, z: number) => {
    let g = groundAt(t, x, z);
    for (const o of t.obstacles) if (y > o.y - o.hy - 10 && inObstacle(o, x, o.y, z, 25)) g = Math.max(g, o.y + o.hy);
    return g;
  };
}
/** Is a point solid (terrain or an obstacle)? */
export function solidAt(t: Terrain, x: number, y: number, z: number) {
  if (y < groundAt(t, x, z)) return true;
  for (const o of t.obstacles) if (inObstacle(o, x, y, z)) return true;
  return false;
}
/** The deck of a carrier: height (m) and where its catapults point. */
export const DECK = { y: 22.5, len: 135, cat: 100 };

// ——————————————————————————— Snapshot types ———————————————————————————
export type Callout = { who: string; text: string; kind: string; at: number };
export type Feed = { at: number; text: string; kind: "down" | "storm" | "eject" | "info" | "cheer" };
export type Lock = { target: string | null; k: number; locked: boolean };
export type Jet = {
  id: string;
  name: string;
  bot: BotLevel | null;
  persona: Persona;
  kb: boolean;
  display: string;
  outfit: string;
  gear: { paddle: number; shoes: number; eyes: number };
  type: JetType;
  /** Faction (paint) index. */
  color: number;
  team: number;
  connected: boolean;
  ready: boolean;
  waiting: boolean;
  auto: boolean;
  x: number;
  y: number;
  z: number;
  h: number;
  p: number;
  b: number;
  v: number;
  g: number;
  boost: number;
  armor: number;
  hp: number;
  shield: number;
  /** Down: the jet burst and the pilot is under a parachute (spectating unless it respawns). */
  down: boolean;
  /** Out of this match for good (battle royale / duel round), spectating. */
  out: boolean;
  respawn: number;
  /** Duos: seconds until a downed teammate re-launches (if the partner survives), else 0; used once. */
  relaunch: number;
  relaunched: boolean;
  weapon: Secondary;
  ammo: Record<Secondary, number>;
  flares: number;
  flareT: number;
  heat: number;
  over: boolean;
  firing: boolean;
  burner: boolean;
  brake: boolean;
  lock: Lock;
  /** How many seekers are locking or locked on me. */
  lockedBy: number;
  /** Bearing (rad, + right) and distance (m) of the nearest missile coming at me, or null. */
  warn: number | null;
  warnD: number;
  overdrive: number;
  emp: number;
  repair: number;
  roll: number;
  rollCd: number;
  /** Seconds left on the catapult (launching from the carrier deck). */
  launch: number;
  kills: number;
  deaths: number;
  damage: number;
  shots: number;
  hits: number;
  streak: number;
  best: number;
  place: number;
  wins: number;
  /** Who downed me last, and who I'm watching while down. */
  by: string;
  spec: string;
  /** Recent input delay (ms, phone clock → server, from timestamps). */
  lag: number;
  look: boolean;
  /** Game clock of the last time this jet was hit (phones buzz or flash red on a change). */
  hurt: number;
  /** Seconds left of the take-off roll's protection (no damage right after a launch or respawn). */
  safe: number;
};
export type MissileView = { id: number; kind: "heat" | "radar" | "rocket"; owner: string; target: string | null; x: number; y: number; z: number; vx: number; vy: number; vz: number; lost: boolean; decoyed: boolean };
export type FlareView = { id: number; x: number; y: number; z: number };
export type MineView = { id: number; x: number; y: number; z: number; armed: boolean };
export type CrateKind = Secondary | "repair" | "boost" | "flares" | "shield" | "overdrive";
export const CRATE_NAMES: Record<CrateKind, string> = { heat: "Heat-seekers", radar: "Radar missiles", swarm: "Swarm rockets", mine: "Pulse mines", repair: "Repair kit", boost: "Boost refill", flares: "Flare pack", shield: "Shield", overdrive: "Overdrive" };
export type Crate = { id: number; x: number; y: number; z: number; kind: CrateKind; drop: boolean; until: number };
export type Boom = { id: number; x: number; y: number; z: number; at: number; size: number; kind: "jet" | "missile" | "mine" | "hit" | "ground" };
export type Zone = { x: number; z: number; r: number; nx: number; nz: number; nr: number; stage: number; left: number; shrinking: boolean; dps: number };
export type Lesson = { step: number; of: number; title: string; text: string; k: number; done: boolean };
export type Phase = "lobby" | "countdown" | "play" | "round" | "results";
export type Aces = {
  game: "jets";
  mode: Mode;
  map: MapId;
  time: TimeId;
  squads: Squads;
  bots: number;
  level: BotLevel;
  best: number;
  pickups: boolean;
  teamSize: number;
  target: number;
  ff: boolean;
  phase: Phase;
  clock: number;
  paused: boolean;
  message: string;
  event: number;
  round: number;
  teamScore: [number, number];
  callouts: Callout[];
  feed: Feed[];
  jets: Jet[];
  missiles: MissileView[];
  flares: FlareView[];
  mines: MineView[];
  crates: Crate[];
  chutes: Chute[];
  booms: Boom[];
  zone: Zone | null;
  lesson: Lesson | null;
  /** Arena centre and radius for this mode (Duels use a small one). */
  cx: number;
  cz: number;
  radius: number;
  shared: boolean;
  seed: number;
  /** Winner's name (or team) once the match is over. */
  winner: string;
};
export const jetName = (j: Pick<Jet, "name" | "type">) => `${j.name}'s ${AIRFRAMES[j.type].name}`;

/**
 * SUNBOUND: what a desert war is fought with besides a sword. Two guns that shoot the only things
 * Veyra has too much of (sand, and sun), two things to throw, and a flask. Tables and small pure
 * functions only: the server fires them, the display draws them, the tests check them.
 */
import { TUNING, add, clamp, cross, lerp, mul, norm, smooth, type V3 } from "./sunbound.ts";
import type { Save } from "./sunboundstory.ts";

// ——— what can be in the hand ———
export const ARMS = ["blade", "glass", "noon", "helion"] as const;
export type ArmId = (typeof ARMS)[number];
/** The last of them is bolted to a ship: whoever sits at it has it, and nobody carries it. */
export type GunId = Exclude<ArmId, "blade">;
export type GunDef = {
  name: string;
  note: string;
  /** Yours for good once this mission is done. */
  from: string;
  /** Shots it holds, and the shortest time between two (s). */
  mag: number;
  every: number;
  /** Damage to a body, how much more to a head, and how hard it knocks someone's stance. */
  damage: number;
  head: number;
  poise: number;
  /** Full strength out to `full` metres, `least` of it at `range`, nothing past that. */
  full: number;
  range: number;
  least: number;
  /** How far a shot may stray (radians): from the hip, raised to the eye, and added by each shot. */
  hip: number;
  aim: number;
  bloom: number;
  /** How far away it is heard (m). */
  loud: number;
  /** How many bodies one shot goes through. */
  pierce: number;
  /** Aiming: how much the view narrows, and how fast you can walk. */
  zoom: number;
  walk: number;
  /** How far the view climbs (radians). */
  kick: number;
};
export const GUN: Record<GunId, GunDef> = {
  glass: {
    name: "Sandglass", note: "Drinks sand and spits glass. Six quick shots, and everyone hears them. Refills fastest when you stand on sand.",
    from: "ashes", mag: 6, every: 0.2, damage: 13, head: 2.2, poise: 9, full: 16, range: 48, least: 0.45, hip: 0.021, aim: 0.0035, bloom: 0.011, loud: 34, pierce: 1, zoom: 0.8, walk: 0.8, kick: 0.006,
  },
  noon: {
    name: "Long Noon", note: "A lens with three noons stored in it. One shot goes through a line of men, almost without a sound. Only the suns refill it.",
    from: "horizon", mag: 3, every: 0.95, damage: 60, head: 1.9, poise: 58, full: 190, range: 190, least: 1, hip: 0.045, aim: 0, bloom: 0.02, loud: 9, pierce: 3, zoom: 0.4, walk: 0.5, kick: 0.02,
  },
  helion: {
    name: "Twin Helion", note: "Two barrels, one after the other. They glow when they have had enough: let go, and they breathe.",
    from: "", mag: 99, every: 0.12, damage: 20, head: 1, poise: 30, full: 3000, range: 3000, least: 1, hip: 0.0025, aim: 0.0008, bloom: 0.0012, loud: 200, pierce: 1, zoom: 0.72, walk: 0, kick: 0.004,
  },
};
export const isArm = (v: unknown): v is ArmId => ARMS.includes(v as ArmId);
export const isGun = (v: ArmId): v is GunId => v !== "blade";
/** Seconds to change weapon, to fill the Sandglass on sand and on stone, and for the Long Noon to drink one shot at midday. */
export const SWAP = 0.3,
  REFILL = { sand: 1, stone: 1.9 },
  CHARGE = 5;
/** Holding the trigger down keeps a gun firing, a little slower than a quick finger. */
export const HELD = 1.45;
/** How much sun there is to drink (0..1). Time of day as the sky uses it: 0.3 dawn, 0.7 dusk, 0.8 night. */
export const sunlight = (tod: number) => (tod >= 0.79 ? 0.05 : lerp(lerp(1, 0.55, smooth(0.63, 0.72, tod)), 0.05, smooth(0.72, 0.79, tod)));

// ——— things to throw ———
export const GEAR_IDS = ["sink", "mirage"] as const;
export type GearId = (typeof GEAR_IDS)[number];
export type GearDef = { name: string; note: string; from: string; most: number; /** Seconds until one more is ready. */ every: number };
export const GEAR: Record<GearId, GearDef> = {
  sink: { name: "Sinkstone", note: "Shakes sand until it runs like water. Whoever stands there sinks to the knee and stays.", from: "master", most: 2, every: 20 },
  mirage: { name: "Mirage", note: "A seed of heat that stands up in your shape. They go for it instead of you.", from: "shadow", most: 1, every: 26 },
};
/** The pool a Sinkstone opens (m, s), and the shock it gives on hard ground instead. */
export const POOL = { r: 3.4, life: 6.5, deep: 0.55, shock: 2.6 };
/** How long the double stands (s), how many blows it takes, and from how far it draws them (m). */
export const MIRAGE = { life: 8, hits: 3, call: 28 };
export const FLASK = { sips: 3, heal: 45, time: 1.15 };
export const THROW = { speed: 13.5, up: 0.2, gravity: 13, fuse: 2.2 };

/**
 * What someone carries. Finishing a mission gives its gun for good; `found` is what turned up in the
 * mission being played. Friends share: if one of you has it, all of you do.
 */
export const owns = (saves: readonly Save[], from: string, id: string, found: Record<string, number>, mission: string) =>
  mission === "training" || !!found[id] || saves.some((s) => !!s.all || !!s.done[from]);
/** Places where only steel is welcome: the Thalari ring, and the lessons about the sword. */
export const bladesOnly = (mission: string) => ["master", "lessons", "r_drop", "r_shore", "r_crown"].includes(mission);

// ——— aiming ———
/** Which way a shot leaves: the middle of the view, moved by where a phone points. */
export const aimDir = (yaw: number, pitch: number, off: readonly [number, number] = [0, 0]): V3 => {
  const y = yaw + off[0],
    p = clamp(pitch + off[1], -1.5, 1.5);
  return [Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)];
};
/** The same way, strayed by up to `spread` radians; `u` and `v` are two even random numbers (0..1). */
export function scatter(d: V3, spread: number, u: number, v: number): V3 {
  if (spread <= 0) return d;
  const r = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])),
    t = cross(r, d),
    a = u * Math.PI * 2,
    k = Math.sqrt(v) * spread;
  return norm(add(d, add(mul(r, Math.cos(a) * k), mul(t, Math.sin(a) * k))));
}
/** How far a shot may stray right now: raised to the eye it hardly does, on the run it does. */
export const spreadOf = (id: GunId, aim: number, speed: number, bloom: number) =>
  lerp(GUN[id].hip, GUN[id].aim, smooth(0, 1, aim)) * (1 + 0.8 * clamp(speed / TUNING.sprint, 0, 1)) + bloom * (1 - 0.65 * aim);
/** Share of a gun's damage left at a distance. */
export const reachOf = (id: GunId, d: number) => (d > GUN[id].range ? 0 : lerp(1, GUN[id].least, clamp((d - GUN[id].full) / Math.max(1, GUN[id].range - GUN[id].full), 0, 1)));
/** How far a phone may move the aim from the middle of the view (radians, sideways and up), and how hard a cut with it must be to drop a gun for the sword. */
export const POINT = { x: 0.33, y: 0.22, gain: 0.9, cut: 0.45 };
/** Whether a phone's cut is meant: waving a gun about, or jerking it with the trigger, is not a cut. */
export const meant = (arm: ArmId, trigger: boolean, p: number) => !isGun(arm) || (!trigger && p >= POINT.cut);
/** How close to a body a shot is drawn onto it (radians): a mouse needs a hair, a phone and one-handed play more. */
export const HELP = { mouse: 0.013, phone: 0.06, ease: 0.13, lock: 0.09, /** The big gun, at things the size of houses. */ mount: 0.03 };

/** Where something thrown from `eye` is after `t` seconds. */
export function thrown(eye: V3, yaw: number, pitch: number, t: number): V3 {
  const d = aimDir(yaw, pitch + THROW.up);
  return [eye[0] + d[0] * (0.4 + THROW.speed * t), eye[1] - 0.12 + d[1] * THROW.speed * t - 0.5 * THROW.gravity * t * t, eye[2] + d[2] * (0.4 + THROW.speed * t)];
}
/** Its whole path to the ground, for the line drawn before letting go; the last point is where it lands. */
export function arcOf(eye: V3, yaw: number, pitch: number, floor: (x: number, z: number, y: number) => number, step = 1 / 30): V3[] {
  const out: V3[] = [];
  for (let t = 0; t <= THROW.fuse; t += step) {
    const p = thrown(eye, yaw, pitch, t),
      g = floor(p[0], p[2], p[1] + 0.4);
    if (p[1] <= g) {
      out.push([p[0], g, p[2]]);
      break;
    }
    out.push(p);
  }
  return out;
}

// ——— what the display is told ———
export type KitView = {
  arm: ArmId;
  /** Asked for in the middle of a cut: it comes up as the cut ends. */
  want: ArmId | "";
  /** Guns and gear carried here, in the order of their keys. */
  has: GunId[];
  gears: GearId[];
  /** Shots ready, and how far the next one has come (0..1). */
  n: number;
  next: number;
  /** Refilling from the sand: 0..1, 0 when not. For the twin gun, how hot it is; `vent` while it has to breathe. */
  load: number;
  vent?: boolean;
  /** Changing weapon: 1 as it begins, 0 when it is ready. */
  swap: number;
  /** Raised to the eye, 0..1. */
  aim: number;
  /** How far a shot may stray (radians), and where a phone points from the middle of the view. */
  sp: number;
  off: [number, number];
  gear: GearId | "";
  /** Of the chosen gear: how many, and how far the next one has come. */
  left: number;
  more: number;
  sips: number;
  /** Drinking: 0..1, 0 when not. */
  drink: number;
  /** Only steel is welcome here. */
  shut: boolean;
  /** A phone's Throw button is held down: show where it would land. */
  arc: boolean;
};
/** Ground gone soft: where, and how much of its time is left (0..1). */
export type PoolView = { id: number; x: number; y: number; z: number; f: number };
/** A double made of heat. */
export type MirageView = { id: number; x: number; y: number; z: number; h: number; f: number; seat: number };
/** Something in the air. */
export type StoneView = { id: number; k: GearId; x: number; y: number; z: number };

/**
 * SUNBOUND — The Shattered Dominion. Shared core: tuning, small vector/quaternion maths, combat
 * rules, input parsing and the snapshot types. No DOM, no Node: the server decides with these,
 * the display and the phone draw with them, and the tests check them.
 *
 * Axes: world x east, y up, z south (north is -z). Yaw 0 looks north and grows to the right.
 * View space is GL's: x right, y up, -z forward. The blade is modelled along +y with its edge
 * toward -z, so a "blade quaternion" is the blade's rotation in view space.
 */
import type { Advice, Move } from "./sunboundadvice.ts";
import type { Guide, Reveal } from "./sunboundguide.ts";
import type { SpireView } from "./sunboundspire.ts";
import type { Strike } from "./sunboundwrath.ts";
import type { ArmId, GearId, GunId, KitView, MirageView, PoolView, StoneView } from "./sunboundarms.ts";
export const TITLE = "SUNBOUND";
export const SUBTITLE = "The Shattered Dominion";
export type V3 = [number, number, number];
export type Q4 = [number, number, number, number];

export const TUNING = {
  dt: 1 / 120,
  /** Input packets: how old, how far ahead of the server clock, and how many a second. */
  stale: 1500,
  future: 1500,
  rate: 140,
  /** Without a packet for this long the phone counts as away (ms). */
  timeout: 3500,
  eye: 1.66,
  radius: 0.36,
  walk: 3.5,
  sprint: 6.2,
  accel: 26,
  jump: 4.6,
  gravity: 13,
  health: 100,
  stamina: 100,
  staminaRegen: 30,
  staminaDelay: 0.55,
  sprintCost: 7,
  /** Blade: guard to tip, and how much slack a compact real-world swing gets at the target. */
  blade: 1.04,
  hilt: 0.13,
  assist: 0.26,
  /** A slash: its length, base damage, what it does to a stance, and its stamina. */
  swing: 0.36,
  damage: 36,
  stagger: 38,
  /** How long an ordinary foe flinches from a clean cut, and the damage that feels like a full blow in the hands. */
  flinch: 0.5,
  solid: 66,
  swingCost: 10,
  /**
   * From the start of one cut until the blade is ready for the next (times the blade's own `gap`),
   * however fast somebody clicks. A cut asked for up to `early` before that waits and is made then;
   * anything sooner is nothing. A parry, a clash or a perfect dodge makes the blade ready at once.
   */
  ready: 0.6,
  early: 0.14,
  lunge: 3.4,
  /** Raising a guard this long before the blow lands is a parry. */
  parry: 0.26,
  /** Cutting into an enemy's swing this long around its contact is a clash (also a parry). */
  clash: 0.2,
  /** Hit-stop: a light touch, and how much a hard blow and a killing blow add (s). */
  hitstop: 0.032,
  hitstopHard: 0.075,
  hitstopKill: 0.05,
  focusTime: 1.1,
  /** Share of the way the drawn blade is pulled toward a clean arc during a slash. */
  arcAssist: 0.62,
  light: 100,
} as const;

/** Ways of standing that say something. `dur` 0: until you move or act. */
export type PoseKind = "sheathe" | "inspect" | "bow" | "shoulder" | "arms" | "meditate" | "challenge" | "raise" | "sit" | "horizon" | "cloak" | "victory" | "walk" | "lift";
export const POSES: Record<PoseKind, { name: string; dur: number; blade: "in" | "out" | "any"; move?: boolean; ride?: boolean; click?: number; own?: boolean }> = {
  inspect: { name: "Look over the sword", dur: 4.2, blade: "out", ride: true },
  sheathe: { name: "Sheathe slowly", dur: 2.7, blade: "in", click: 1.85, move: true },
  walk: { name: "Walk on, unhurried", dur: 0, blade: "in", move: true },
  shoulder: { name: "Rest it on the shoulder", dur: 0, blade: "out", move: true, ride: true },
  bow: { name: "Bow", dur: 2.6, blade: "in" },
  arms: { name: "Cross your arms", dur: 0, blade: "in", ride: true },
  challenge: { name: "Call them out", dur: 2.2, blade: "out", ride: true },
  raise: { name: "Raise the sword", dur: 2.8, blade: "out", ride: true },
  horizon: { name: "Look to the horizon", dur: 0, blade: "in", ride: true },
  cloak: { name: "Settle the cloak", dur: 2, blade: "in" },
  sit: { name: "Sit", dur: 0, blade: "in", ride: true },
  meditate: { name: "Meditate", dur: 0, blade: "in" },
  victory: { name: "Together", dur: 3.6, blade: "out" },
  // Not chosen: it comes with the deed.
  lift: { name: "", dur: 1.1, blade: "any", own: true },
};
/** In the order a wheel or a list shows them. */
export const POSE_LIST = (Object.keys(POSES) as PoseKind[]).filter((k) => !POSES[k].own);
export const isPose = (k: unknown): k is PoseKind => typeof k === "string" && Object.hasOwn(POSES, k) && !POSES[k as PoseKind].own;
export type PoseView = { k: PoseKind; t: number } | null;
/** Metres from one footfall to the next: the server's steps and the picture's keep the same time. */
export const stride = (v: number) => (v > 4.5 ? 1.7 : 1.15);
export type DodgeKind = "left" | "right" | "back" | "roll" | "slide";
export const DODGE_KINDS: readonly DodgeKind[] = ["left", "right", "back", "roll", "slide"];
/** What sort of cut it is, for the eye and the ear: from how you were standing or moving when it began. */
export type SwingStyle = "flat" | "slant" | "fall" | "rise" | "thrust" | "draw" | "counter" | "heavy" | "run" | "slide" | "air" | "dodge";
export function swingStyle(s: { k: "slash" | "thrust"; dx: number; dy: number }, how: { counter: boolean; quick: boolean; charged: boolean; dodge: DodgeKind | null; floor: boolean; speed: number }): SwingStyle {
  if (how.counter) return "counter";
  if (how.quick) return "draw";
  if (how.charged) return "heavy";
  if (how.dodge) return how.dodge === "slide" ? "slide" : "dodge";
  if (!how.floor) return "air";
  if (how.speed > 4.7) return "run";
  if (s.k === "thrust") return "thrust";
  return s.dy > 0.6 ? "rise" : s.dy < -0.6 ? (Math.abs(s.dx) < 0.45 ? "fall" : "slant") : "flat";
}
export const DODGE = {
  /** Seconds at the start when nothing can hit you, and between the start of one and the next. */
  safe: 0.22,
  cool: 0.75,
  cost: 18,
  /** A press this long before it is possible still counts (s). */
  buffer: 0.18,
  /** Started this shortly before the blow lands, it is a perfect one. */
  perfect: 0.14,
  /** What that is worth: breath back, how long the moment stretches, how long the counter lasts, and how hard it hits. */
  reward: 26,
  slow: 0.55,
  counter: 1.7,
  bonus: 1.6,
  /** Each way of going: how long it takes and its speed (m/s). */
  kinds: {
    left: { dur: 0.42, speed: 7.4 },
    right: { dur: 0.42, speed: 7.4 },
    back: { dur: 0.42, speed: 7 },
    roll: { dur: 0.48, speed: 7.2 },
    slide: { dur: 0.5, speed: 8.8 },
  } as Record<DodgeKind, { dur: number; speed: number }>,
} as const;
/**
 * What an attack's wind-up says about it. White: guard, parry or dodge. Gold: a guard barely
 * holds, a parry throws it open. Red: nothing stops it, dodge. Purple: it doesn't come the usual
 * way (a feint, a shot, a shock through the ground).
 */
export const TELLS = ["white", "gold", "red", "purple"] as const;
export type Tell = 0 | 1 | 2 | 3;
export const tellOf = (a: { raw?: boolean; heavy?: boolean; feint?: boolean; shot?: boolean; ring?: number }): Tell => (a.raw ? 2 : a.feint || a.shot || a.ring ? 3 : a.heavy ? 1 : 0);

// ——— maths ———
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (a: number, b: number, v: number) => {
  const k = clamp((v - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix3 = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

export const QID: Q4 = [0, 0, 0, 1];
export const qmul = (a: Q4, b: Q4): Q4 => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qinv = (q: Q4): Q4 => [-q[0], -q[1], -q[2], q[3]];
export const qnorm = (q: Q4): Q4 => {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
};
export const qaxis = (axis: V3, angle: number): Q4 => {
  const n = norm(axis),
    s = Math.sin(angle / 2);
  return [n[0] * s, n[1] * s, n[2] * s, Math.cos(angle / 2)];
};
export function qrot(q: Q4, v: V3): V3 {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]),
    ty = 2 * (z * v[0] - x * v[2]),
    tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
/** Angle between two orientations, radians. */
export const qangle = (a: Q4, b: Q4) =>
  2 * Math.acos(clamp(Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]), 0, 1));
export function slerp(a: Q4, b: Q4, k: number): Q4 {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -1 : 1;
  d *= s;
  if (d > 0.9995) return qnorm([lerp(a[0], b[0] * s, k), lerp(a[1], b[1] * s, k), lerp(a[2], b[2] * s, k), lerp(a[3], b[3] * s, k)]);
  const t = Math.acos(d),
    i = 1 / Math.sin(t),
    u = Math.sin((1 - k) * t) * i,
    v = Math.sin(k * t) * i * s;
  return [a[0] * u + b[0] * v, a[1] * u + b[1] * v, a[2] * u + b[2] * v, a[3] * u + b[3] * v];
}
/** Rotation whose columns are the given orthonormal axes. */
export function qbasis(x: V3, y: V3, z: V3): Q4 {
  const t = x[0] + y[1] + z[2];
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    return qnorm([(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]);
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2;
    return qnorm([s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]);
  }
  if (y[1] > z[2]) {
    const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2;
    return qnorm([(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]);
  }
  const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2;
  return qnorm([(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]);
}
/** Blade rotation from where it points and which way its edge faces. */
export function bladeFrom(axis: V3, edge: V3): Q4 {
  const y = norm(axis);
  let e = sub(edge, mul(y, dot(edge, y)));
  if (len(e) < 1e-4) e = Math.abs(y[1]) < 0.9 ? [0, -1, 0] : [0, 0, -1];
  if (len(sub(e, mul(y, dot(e, y)))) < 1e-4) e = [1, 0, 0];
  e = norm(sub(e, mul(y, dot(e, y))));
  const z = mul(e, -1);
  return qbasis(cross(y, z), y, z);
}
/** How wide each kind of body is (m, half): what keeps two apart, on the server and in the page's own steps. */
export const RADII: Readonly<Record<FoeKind, number>> = { infantry: 0.34, duelist: 0.32, sentinel: 0.46, stalker: 0.42, guardian: 0.62, executioner: 0.44, warden: 0.42, mirror: 0.4, marksman: 0.33, nahl: 0.33, castellan: 0.33, marshal: 0.48, governor: 0.38, furnace: 0.7, reflection: 0.33, champion: 0.38, ilsabet: 0.33, sovereign: 0.42, valech: 0.36, ally: 0.33, dummy: 0.36, partner: 0.33 };
/** How far up and down anybody can look, on the page and on the server alike; and the most one message, or one stall of the line, may turn them (radians). */
export const PITCH = [-1.25, 1.2] as const, MOST_TURN = 14;
/** View → world rotation for a camera looking along yaw and pitch (up is positive). */
export const viewRotation = (yaw: number, pitch: number): Q4 => qmul(qaxis([0, 1, 0], -yaw), qaxis([1, 0, 0], pitch));
export const forward = (yaw: number): V3 => [Math.sin(yaw), 0, -Math.cos(yaw)];
export const rightOf = (yaw: number): V3 => [Math.cos(yaw), 0, Math.sin(yaw)];
/** Yaw that looks from a toward b. */
export const yawTo = (ax: number, az: number, bx: number, bz: number) => Math.atan2(bx - ax, -(bz - az));

// ——— blade poses ———
/** The neutral guard-ready pose on screen. The phone's neutral hold is mapped onto it. */
export const NEUTRAL: Q4 = bladeFrom([-0.2, 0.78, -0.6], [-0.1, -0.5, -0.85]);
export const REST: V3 = [0.17, -0.34, -0.46];
/** Slash directions, as the way the tip travels on screen. */
export const DIRS = ["right", "upright", "up", "upleft", "left", "downleft", "down", "downright"] as const;
export type Dir = (typeof DIRS)[number] | "thrust";
export const dirOf = (dx: number, dy: number): Dir => DIRS[(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8];
export const DIR_LABEL: Record<Dir, string> = {
  right: "Slash right",
  left: "Slash left",
  down: "Overhead cut",
  up: "Rising cut",
  downleft: "Diagonal down-left",
  downright: "Diagonal down-right",
  upleft: "Diagonal up-left",
  upright: "Diagonal up-right",
  thrust: "Thrust",
};
/** Where a clean slash's blade is at k (0..1) through it. */
export function arcPose(dx: number, dy: number, k: number): Q4 {
  const l = Math.hypot(dx, dy) || 1,
    ux = dx / l,
    uy = dy / l;
  const e = k * k * (3 - 2 * k),
    a = lerp(-1.32, 1.12, e),
    c = Math.cos(a),
    s = Math.sin(a);
  return bladeFrom([ux * s, uy * s - 0.06 * c, -c], [ux * c, uy * c, s]);
}
export const THRUST_POSE: Q4 = bladeFrom([-0.05, 0.1, -1], [0, -1, 0]);
/** Hand position through a slash or thrust (added to the rest position). */
export function swingReach(kind: "slash" | "thrust", dx: number, dy: number, k: number): V3 {
  const b = Math.sin(Math.PI * clamp(k, 0, 1));
  if (kind === "thrust") return [-0.12 * b, 0.12 * b, -0.62 * b];
  const s = lerp(-0.2, 0.2, k) * b;
  return [dx * s - 0.12 * b, dy * s + 0.16 * b, -0.36 * b];
}

// ——— combat rules ———
/** Angle between two lines (0..90°), given as angles in radians: a line has no front or back. */
export function lineGap(a: number, b: number) {
  const d = Math.abs(wrap(a - b));
  return d > Math.PI / 2 ? Math.PI - d : d;
}
/**
 * A blade held along `guard` stops a cut travelling along `cut` when they cross. A cut that runs
 * along the guarding blade slips past it. The same rule protects the player and the enemies.
 */
export const crosses = (guard: number, cut: number) => lineGap(guard, cut) > (48 * Math.PI) / 180;
/** The line a blade makes on screen, or null when it points too much at the viewer to block. */
export function guardLine(q: Q4): number | null {
  const d = qrot(q, [0, 1, 0]);
  return Math.hypot(d[0], d[1]) < 0.5 ? null : Math.atan2(d[1], d[0]);
}
/** Repeating one line gets read: each repeat inside the window does less. */
export const REPEAT = [1, 0.85, 0.62, 0.42];
export type Cut = { power: number; kind: "slash" | "thrust"; charged: number; quick: boolean; repeat: number; tired: boolean };
export type Defence = { armour: number; open: boolean; weak: boolean; reinforced: boolean };
/** Damage and stagger for a clean hit. Speed helps, within limits: technique decides fights. */
export function damageOf(c: Cut, d: Defence) {
  let k = 0.62 + 0.55 * clamp(c.power, 0, 1);
  if (c.kind === "thrust") k *= d.weak || d.open ? 1.25 : 0.85;
  k *= REPEAT[Math.min(c.repeat, REPEAT.length - 1)];
  k *= 1 + 0.75 * clamp(c.charged, 0, 1);
  if (c.quick) k *= 1.6;
  if (d.open) k *= 1.5;
  if (d.weak) k *= 1.6;
  if (d.reinforced) k *= 0.12;
  if (c.tired) k *= 0.45;
  const stagger = TUNING.stagger * k * (d.reinforced ? 0.5 : 1);
  return { damage: TUNING.damage * k * (1 - (d.weak ? d.armour * 0.3 : d.armour)), stagger };
}
/** Shortest distance between segments p0→p1 and q0→q1. */
export function segmentGap(p0: V3, p1: V3, q0: V3, q1: V3) {
  const d1 = sub(p1, p0),
    d2 = sub(q1, q0),
    r = sub(p0, q0);
  const a = dot(d1, d1),
    e = dot(d2, d2),
    f = dot(d2, r);
  let s = 0,
    t = 0;
  if (a <= 1e-9 && e <= 1e-9) return { gap: len(r), at: p0, s: 0, t: 0 };
  if (a <= 1e-9) t = clamp(f / e, 0, 1);
  else {
    const c = dot(d1, r);
    if (e <= 1e-9) s = clamp(-c / a, 0, 1);
    else {
      const b = dot(d1, d2),
        den = a * e - b * b;
      s = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a, 0, 1);
      }
    }
  }
  const at = add(p0, mul(d1, s)),
    bt = add(q0, mul(d2, t));
  return { gap: len(sub(at, bt)), at, s, t };
}
/**
 * Does a blade moving from (a0,b0) to (a1,b1) this tick touch a capsule? The sweep is cut into
 * steps no longer than the capsule is wide, so a fast tip can't jump through a body.
 */
export function sweepBlade(a0: V3, b0: V3, a1: V3, b1: V3, c0: V3, c1: V3, radius: number) {
  const travel = Math.max(len(sub(a1, a0)), len(sub(b1, b0)));
  const n = Math.min(24, Math.max(1, Math.ceil(travel / Math.max(0.05, radius * 0.8))));
  let best: { gap: number; at: V3; t: number } | null = null;
  for (let i = 1; i <= n; i++) {
    const k = i / n;
    const g = segmentGap(mix3(a0, a1, k), mix3(b0, b1, k), c0, c1);
    if (g.gap <= radius && (!best || g.gap < best.gap)) best = { gap: g.gap, at: g.at, t: g.t };
  }
  return best;
}

// ——— input ———
export type Slash = { id: number; dx: number; dy: number; p: number; k: "slash" | "thrust" };
/** Buttons are sent as running counts, so a lost or repeated packet never loses or doubles a press. */
export const BUTTONS = ["dodge", "interact", "ability", "lock", "recentre", "sheathe", "select", "fire", "reload", "throw", "gear", "drink", "arm", "route"] as const;
export type Button = (typeof BUTTONS)[number];
/** Pages from before the guns send only the first seven. The rest count as never pressed. */
const FEWEST = 7;
export type SunInput = {
  seq: number;
  t: number;
  q?: Q4;
  off?: V3;
  mv: [number, number];
  look: [number, number];
  btn: number[];
  sprint: boolean;
  guard: boolean;
  still: boolean;
  /** Trigger held down. */
  hold: boolean;
  /** From a phone: help with finding targets and lines, and walk to the next step by itself. */
  ease: boolean;
  go: boolean;
  /** Ready to throw: the button is down and not let go yet. */
  lob: boolean;
  /** `auto`: a cut whose direction is left to the game. */
  slash?: Slash & { auto?: boolean };
  pick: number;
  /** Weapon asked for by its own key: 0 none, then the places in ARMS. */
  arm: number;
  /** A pose asked for: which asking this is, and its place in POSE_LIST. */
  pose: [number, number] | null;
  /** Game time of the picture the player was looking at, 0 when unknown. */
  view: number;
  ready: boolean;
  /** Phone readings for the link display and diagnostics: sensor rate (Hz), tip speed (rad/s), round trip (ms). */
  lag: number;
  hz: number;
  tip: number;
};
const num = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const list = (v: unknown, n: number, lo: number, hi: number): v is number[] =>
  Array.isArray(v) && v.length === n && v.every((x) => num(x, lo, hi));
/** A checked copy of an input packet, or null when anything in it is malformed. */
export function parseInput(a: Record<string, unknown>): SunInput | null {
  if (!Number.isSafeInteger(a.seq) || (a.seq as number) < 0 || !num(a.t, 0, 1e15)) return null;
  const out: SunInput = { seq: a.seq as number, t: a.t as number, mv: [0, 0], look: [0, 0], btn: BUTTONS.map(() => 0), sprint: a.sprint === true, guard: a.guard === true, still: a.still === true, hold: a.hold === true, ease: a.ease === true, go: a.go === true, lob: a.lob === true, pose: null, pick: 0, arm: 0, view: num(a.view, 0, 1e9) ? (a.view as number) : 0, ready: a.ready === true, lag: num(a.lag, 0, 60000) ? (a.lag as number) : 0, hz: num(a.hz, 0, 1000) ? (a.hz as number) : 0, tip: num(a.tip, 0, 200) ? (a.tip as number) : 0 };
  if (a.q !== undefined) {
    if (!list(a.q, 4, -1.01, 1.01)) return null;
    const l = Math.hypot(...a.q);
    if (l < 0.9 || l > 1.1) return null;
    out.q = qnorm(a.q as unknown as Q4);
  }
  if (a.off !== undefined) {
    if (!list(a.off, 3, -0.3, 0.3)) return null;
    out.off = a.off as unknown as V3;
  }
  if (a.mv !== undefined) {
    if (!list(a.mv, 2, -1.01, 1.01)) return null;
    const l = Math.max(1, Math.hypot(a.mv[0], a.mv[1]));
    out.mv = [a.mv[0] / l, a.mv[1] / l];
  }
  if (a.look !== undefined) {
    if (!list(a.look, 2, -1e6, 1e6)) return null;
    out.look = [a.look[0], a.look[1]];
  }
  if (a.btn !== undefined) {
    const n = Array.isArray(a.btn) ? a.btn.length : 0;
    if (n < FEWEST || n > BUTTONS.length || !list(a.btn, n, 0, 1e9) || !a.btn.every(Number.isInteger)) return null;
    out.btn = BUTTONS.map((_, i) => (a.btn as number[])[i] ?? 0);
  }
  if (a.pick !== undefined) {
    if (!num(a.pick, 0, 5) || !Number.isInteger(a.pick)) return null;
    out.pick = a.pick as number;
  }
  if (a.pose !== undefined) {
    if (!Array.isArray(a.pose) || a.pose.length !== 2 || !Number.isSafeInteger(a.pose[0]) || !Number.isInteger(a.pose[1]) || a.pose[0] < 0 || !num(a.pose[1], 0, POSE_LIST.length - 1)) return null;
    out.pose = [a.pose[0], a.pose[1]];
  }
  if (a.arm !== undefined) {
    if (!num(a.arm, 0, 3) || !Number.isInteger(a.arm)) return null;
    out.arm = a.arm as number;
  }
  if (a.slash !== undefined && a.slash !== null) {
    const s = a.slash as Record<string, unknown>;
    if (typeof s !== "object" || !Number.isSafeInteger(s.id) || (s.id as number) < 0 || !num(s.dx, -1.01, 1.01) || !num(s.dy, -1.01, 1.01) || !num(s.p, 0, 1) || (s.k !== "slash" && s.k !== "thrust")) return null;
    const l = Math.hypot(s.dx as number, s.dy as number);
    if (s.k === "slash" && l < 0.5) return null;
    out.slash = { id: s.id as number, dx: s.k === "thrust" ? 0 : (s.dx as number) / l, dy: s.k === "thrust" ? 0 : (s.dy as number) / l, p: s.p as number, k: s.k, ...(s.auto === true ? { auto: true } : {}) };
  }
  return out;
}

// ——— disciplines ———
export const DISCIPLINES = [
  { id: "sight", name: "Fractured Sight", note: "Time slows. Attack lines and weak points show.", cost: 40, cool: 9 },
  { id: "step", name: "Sunstep", note: "A dash through heat haze, straight at your target.", cost: 22, cool: 3 },
  { id: "resonance", name: "Resonance", note: "A pressure wave. Throws back everything close.", cost: 45, cool: 11 },
] as const;

// ——— snapshots ———
export const FOES = ["infantry", "duelist", "sentinel", "stalker", "guardian", "executioner", "warden", "mirror", "marksman", "nahl", "castellan", "marshal", "governor", "furnace", "reflection", "champion", "ilsabet", "sovereign", "ally", "dummy", "partner", "valech"] as const;
export type FoeKind = (typeof FOES)[number];
export type FoeState =
  | "patrol" | "alert" | "chase" | "circle" | "wind" | "strike" | "recover" | "stagger" | "broken" | "retreat" | "under" | "leap" | "dead" | "idle";
export type FoeView = {
  id: number;
  /** Which of the two thousand they are, when they are one of them. */
  man?: number;
  k: FoeKind;
  x: number;
  y: number;
  z: number;
  h: number;
  s: FoeState;
  /** How far through the state (0..1), for wind-ups, strikes and staggers. */
  f: number;
  /** Seconds in this state. */
  a: number;
  hp: number;
  /** Line it guards with (radians on the player's screen), or null when open. */
  g: number | null;
  /** Line of the attack it is making. */
  c: number;
  heavy: boolean;
  seen: boolean;
  /** Vector Armor: the line it has hardened against. */
  v: number | null;
  sp: number;
  phase: number;
  /** How much it has noticed you, 0..1, before it knows. */
  n: number;
  /** While a blow is on its way: what it is, whose it is, the seconds until it lands, and the ground it covers (0 when it only reaches what is in front). */
  tell?: Tell;
  at?: number;
  in?: number;
  area?: number;
  /** Half the angle that ground spans (radians): PI all round. */
  wide?: number;
  /** Against several: a ward only two of you together can break (1 fresh, 0 gone), and nothing held back any more. */
  ward?: number;
  rage?: boolean;
  /** A beaten boss on its knees; and once it is over, the line of the last cut (right, up, and 1 for a thrust) and whose it was. */
  last?: boolean;
  fin?: [number, number, number];
  finBy?: number;
};
/** A question answered with the sword: cut left or right to pick, the same way again to swear it. */
export type ChoiceView = { id: string; q: string; a: string; an: string; b: string; bn: string; on: -1 | 0 | 1 };
export type SunEvent = {
  id: number;
  k:
    | "swing" | "hit" | "block" | "parry" | "clash" | "guard" | "hurt" | "break" | "down" | "dodge" | "ability" | "pickup" | "cut" | "step" | "say"
    | "impact" | "quake" | "breach" | "swallow" | "drum" | "anchor" | "gate" | "boost" | "bolt" | "ship" | "wake" | "ready" | "checkpoint" | "roar" | "lever" | "echo" | "charge" | "sheathe" | "draw" | "whoosh" | "fail" | "tired" | "land" | "refuse" | "evade" | "warn" | "click" | "salute" | "alarm" | "banner" | "swear" | "lesson" | "shot"
    | "route" | "cue" | "fire" | "struck" | "empty" | "load" | "swap" | "throw" | "sip" | "pool" | "mirage";
  x: number;
  y: number;
  z: number;
  p: number;
  t?: string;
  /** Game time it happened. */
  at: number;
  /** Whose body it happened to (their seat). Only sent when friends are playing together. */
  w?: number;
};
/** Most swords in one party, the host included. */
export const PARTY_MAX = 4;
/** Someone in the party, as the lobby lists them. */
export type CrewView = { seat: number; n: string; phone: "none" | "away" | "setup" | "ready"; away: boolean; /** Has everything ready for the mission about to start. */ set?: boolean };
/** How the phone reads the hand, kept in step between the phone and the display's settings. `by` last changed it. */
export type Tune = { n: number; by: "phone" | "tv" | ""; sens: number; smooth: number; slash: number; buzz: number; /** Counts requests to match the blade again. */ again: number };
export const TUNE: Record<"sens" | "smooth" | "slash" | "buzz", [number, number]> = { sens: [0.6, 2], smooth: [0.3, 3], slash: [0.5, 2], buzz: [0, 1.5] };
/** A friend's body and blade, as everyone else sees it. */
export type FriendView = {
  pose: PoseView;
  iai: number;
  seat: number; n: string; x: number; y: number; z: number; yaw: number; pitch: number; bq: Q4; bp: V3; speed: number; hp: number; guard: boolean; drawn: boolean; two: boolean;
  /** Seconds since they fell, 0 while standing. */
  down: number; away: boolean; blade: string; sw: SunView["sw"]; sled: SledView | null;
  arm: ArmId; aim: number; off: [number, number];
  dodge: SunView["dodge"];
};
export type Prompt = { x: number; y: number; z: number; t: string; act: "interact" | "slash" | "hold" | ""; /** A door with nobody to fight beside it: a click presses its button too. */ door?: boolean } | null;
/** The tower's light in the Field of Mirrors: where it falls, how bright, how far the eye is open, and how many lenses are broken. */
export type BeamView = { x: number; z: number; on: number; open: number; k: string; t: number; lens: number; chips: number };
export type SunView = {
  /** How they carry themselves, and the stance before a quick draw (0..1). */
  pose: PoseView;
  iai: number;
  phase: "menu" | "play" | "dead" | "done";
  paused: boolean;
  /** Paused because the katana dropped out. */
  lost: boolean;
  time: number;
  /** Which of the two campaigns is being played. */
  campaign: "original" | "reenacted";
  mission: string;
  stage: string;
  /** Seconds in this stage. */
  st: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  /** Look totals already applied, per source, so the display can turn at once. */
  ack: [number, number];
  /** The last message from this display that has been used: what it asked for since is not in this picture yet. */
  seq: number;
  bq: Q4;
  bp: V3;
  speed: number;
  hp: number;
  sta: number;
  focus: number;
  guard: boolean;
  drawn: boolean;
  /** Attack in progress: id and 0..1, or null. */
  sw: { id: number; f: number; dx: number; dy: number; k: "slash" | "thrust"; p: number; c: boolean; s: SwingStyle } | null;
  lock: number;
  slow: number;
  /** The dodge under way: which, how far through, and the way it goes. Then the seconds until the next is ready. */
  dodge: { k: DodgeKind; f: number; x: number; z: number; clean: boolean } | null;
  wait: number;
  /** How fast the world is going (1 when not said): slowed while a first danger is explained, or by a blow. */
  pace?: number;
  /** Seconds left of the moment after a perfect dodge, and of the counter it opened. */
  evade: number;
  counter: number;
  ab: number;
  cool: number[];
  foes: FoeView[];
  props: Record<string, number>;
  goal: { t: string; x: number; z: number; n?: string } | null;
  prompt: Prompt;
  /** The next step and where it is, and the look at the place that is playing (sunboundguide.ts). */
  guide: Guide | null;
  reveal: Reveal | null;
  /** The katana on its way back from a cut: seconds until it is ready, and out of how many. Null when it is. */
  edge: [number, number] | null;
  /** The one thing most worth doing now (sunboundadvice.ts). */
  advice?: Advice;
  /** Fraction of the view closed by black (fades), and letterbox bars. */
  fade: number;
  bars: number;
  sub: string;
  card: string[] | null;
  events: SunEvent[];
  worm: number[] | null;
  ride: RideView | null;
  sled: SledView | null;
  cinema: boolean;
  phone: "none" | "away" | "setup" | "ready";
  input: "phone" | "keys";
  lastDir: string;
  save: string;
  /** What the leader's run remembers: missions finished and answers given, as "horizon,shadow,oath=claim". */
  past: string;
  hand: 1 | -1;
  tod: number;
  count: number;
  /** Phone sensor rate and blade tip speed, for diagnostics. */
  hz: number;
  tip: number;
  /** Round trip the phone last measured (ms), 0 when unknown. */
  lag: number;
  allies: FoeView[];
  choice: ChoiceView | null;
  level: string;
  blade: string;
  /** Playing together: which body is yours (0 leads), who is here, and what they are doing. */
  seat: number;
  open: boolean;
  crew: CrewView[];
  /** The mission everyone is getting ready for, before it starts. */
  soon: string;
  tune: Tune;
  friends: FriendView[];
  /** Seconds since you fell with friends still standing, 0 while up. */
  down: number;
  /** What you carry besides the sword. */
  kit: KitView;
  pools: PoolView[];
  /** Marked ground, and how close it is to going up (0..1). */
  blasts: { id: number; x: number; y: number; z: number; r: number; f: number }[];
  mirages: MirageView[];
  stones: StoneView[];
  beam: BeamView | null;
  /** How hot that light has made you (at 1 it burns), and whether the tower can see you. */
  burn: number;
  lit: boolean;
  /** The two armies, while they are on the field: eighty companies and what has become of everybody (sunboundarmy.ts). */
  army: Record<string, string> | null;
  /** The tower behind the terminus: where its eyes look, what it is throwing, and its machines. */
  spire: SpireView | null;
  /** What Stormspire and the ships are throwing at the beach just now, in the world's own time. */
  wrath?: Strike[];
};
export type RideView = { s: number; of: number; steer: number; sp: number; trust: number; bal: number; off: number; lane: number; bolt: number; anchors: number; beat: number; hits: number };
export type SledView = { h: number; pit: number; rol: number; sp: number; gate: number; of: number; left: number; drift: number; air: boolean; boost: number; hull: number };
export type SunPhone = {
  /** Seconds until the katana is ready again; not there when it is. */
  edge?: number;
  /** 0 leads the party; only they can pause the world. */
  seat: number;
  down: boolean;
  phase: SunView["phase"];
  paused: boolean;
  mission: string;
  stage: string;
  hp: number;
  sta: number;
  /** Seconds until the next dodge, and whether there is breath for it. */
  wait: number;
  breath: boolean;
  /** A counter is open. */
  counter: boolean;
  focus: number;
  ab: number;
  cool: number[];
  prompt: string;
  /** The prompt wants a cut, not the Act button. */
  act?: "slash";
  /** Leaning the phone or the stick steers something right now. */
  steer?: true;
  goal: string;
  /** The next step, with its count. */
  guide: string;
  /** A look at the place is playing: the leader may end it. */
  reveal: boolean;
  /** All but at the place they were sent to. */
  near: boolean;
  buzz: { id: number; k: string; t?: string } | null;
  /** The best move: its button is lit. */
  tip?: Move;
  lock: boolean;
  drawn: boolean;
  cinema: boolean;
  mode: "blade" | "ride" | "sled";
  sub: string;
  choice: [string, string] | null;
  handSet: 1 | -1;
  tune: Tune;
  /** In the hand, what else is carried, shots ready and how full it is, gear and flask. */
  arm: ArmId;
  guns: GunId[];
  n: number;
  load: number;
  gear: GearId | "";
  /** Kinds of gear carried, and whether there is a flask at all. */
  gears: number;
  flask: boolean;
  left: number;
  sips: number;
  drink: boolean;
};

/** SUNBOUND on the server: the game's state and the small helpers every part of it uses. */
import { NEUTRAL, REST, TUNING as C, clamp, forward, type FoeKind, type FoeState, type Q4, type RideView, type SledView, type Slash, type SunEvent, type V3 } from "../shared/sunbound.ts";
import { readSave, type Save } from "../shared/sunboundstory.ts";
import { ground } from "../shared/sunboundworld.ts";

export type Attack = {
  name: string;
  /** Line on the player's screen (radians), or null for a stab. */
  line: number | null;
  wind: number;
  strike: number;
  rest: number;
  damage: number;
  reach: number;
  /** Drains the guard; `raw` can only be dodged. */
  heavy?: boolean;
  raw?: boolean;
  /** Ground covered during the strike (m). */
  lunge?: number;
  /** Follow with this attack (by name) at the given chance. */
  then?: string;
  /** Draw back once without striking, to pull out an early guard. */
  feint?: boolean;
};
export type Spec = {
  hp: number;
  armour: number;
  poise: number;
  r: number;
  h: number;
  walk: number;
  run: number;
  /** Distance it likes to keep while waiting its turn, and strikes from. */
  ring: number;
  sight: number;
  guards: boolean;
  /** Seconds between its own attacks. */
  tempo: [number, number];
  attacks: Attack[];
};
const H = 0,
  V = Math.PI / 2,
  A = Math.PI / 4,
  B = -Math.PI / 4;
export const SPECS: Record<FoeKind, Spec> = {
  infantry: {
    hp: 52, armour: 0.08, poise: 46, r: 0.34, h: 1.78, walk: 1.5, run: 3.5, ring: 3.6, sight: 34, guards: true, tempo: [1.6, 3],
    attacks: [
      { name: "stab", line: null, wind: 0.72, strike: 0.2, rest: 0.75, damage: 13, reach: 2.7, lunge: 0.9 },
      { name: "sweep", line: H, wind: 0.8, strike: 0.24, rest: 0.8, damage: 15, reach: 2.5, lunge: 0.4 },
      { name: "chop", line: V, wind: 0.85, strike: 0.22, rest: 0.85, damage: 17, reach: 2.4, lunge: 0.5 },
    ],
  },
  duelist: {
    hp: 96, armour: 0.05, poise: 70, r: 0.32, h: 1.8, walk: 1.7, run: 4.2, ring: 3.1, sight: 40, guards: true, tempo: [1.1, 2.2],
    attacks: [
      { name: "cut", line: B, wind: 0.55, strike: 0.18, rest: 0.4, damage: 15, reach: 2.6, lunge: 0.7, then: "back" },
      { name: "back", line: H, wind: 0.38, strike: 0.18, rest: 0.75, damage: 14, reach: 2.6, lunge: 0.5 },
      { name: "fall", line: V, wind: 0.62, strike: 0.18, rest: 0.8, damage: 19, reach: 2.6, lunge: 0.8, feint: true },
      { name: "stab", line: null, wind: 0.5, strike: 0.16, rest: 0.8, damage: 17, reach: 3, lunge: 1.3 },
    ],
  },
  sentinel: {
    hp: 150, armour: 0.3, poise: 120, r: 0.46, h: 2.05, walk: 1.2, run: 2.3, ring: 2.9, sight: 30, guards: false, tempo: [1.8, 3],
    attacks: [
      { name: "hammer", line: V, wind: 1.05, strike: 0.24, rest: 1.1, damage: 27, reach: 2.8, heavy: true, lunge: 0.6 },
      { name: "sweep", line: H, wind: 0.95, strike: 0.28, rest: 1, damage: 22, reach: 2.9, heavy: true, lunge: 0.3 },
    ],
  },
  stalker: {
    hp: 44, armour: 0, poise: 26, r: 0.42, h: 1.05, walk: 2, run: 6.4, ring: 6, sight: 46, guards: false, tempo: [1.2, 2.6],
    attacks: [
      { name: "leap", line: V, wind: 0.62, strike: 0.36, rest: 1, damage: 15, reach: 2, lunge: 5.2 },
      { name: "rake", line: A, wind: 0.5, strike: 0.2, rest: 0.8, damage: 12, reach: 1.9, lunge: 0.6 },
    ],
  },
  guardian: {
    hp: 190, armour: 0.42, poise: 150, r: 0.62, h: 2.7, walk: 1.1, run: 2, ring: 3, sight: 16, guards: false, tempo: [1.8, 2.8],
    attacks: [
      { name: "slam", line: V, wind: 1.15, strike: 0.24, rest: 1.7, damage: 32, reach: 3.3, heavy: true, raw: true, lunge: 0.4 },
      { name: "turn", line: H, wind: 0.95, strike: 0.3, rest: 1.4, damage: 24, reach: 3.3, heavy: true },
    ],
  },
  executioner: {
    hp: 600, armour: 0.12, poise: 150, r: 0.44, h: 2.12, walk: 1.5, run: 3.7, ring: 3.3, sight: 60, guards: true, tempo: [0.9, 1.9],
    attacks: [
      { name: "verdict", line: V, wind: 0.95, strike: 0.2, rest: 1.05, damage: 30, reach: 3.2, heavy: true, lunge: 1.1 },
      { name: "sentence", line: H, wind: 0.8, strike: 0.24, rest: 0.55, damage: 23, reach: 3.2, lunge: 0.7, then: "appeal" },
      { name: "appeal", line: B, wind: 0.42, strike: 0.2, rest: 0.95, damage: 21, reach: 3.1, lunge: 0.7 },
      { name: "stab", line: null, wind: 0.62, strike: 0.18, rest: 0.9, damage: 22, reach: 3.5, lunge: 1.9 },
      { name: "silence", line: H, wind: 1.35, strike: 0.26, rest: 1.35, damage: 42, reach: 3.7, raw: true, heavy: true, lunge: 1.4 },
    ],
  },
  dummy: { hp: 1e9, armour: 0, poise: 1e9, r: 0.36, h: 1.8, walk: 0, run: 0, ring: 3, sight: 0, guards: true, tempo: [9, 9], attacks: [] },
  partner: {
    hp: 1e9, armour: 0, poise: 60, r: 0.33, h: 1.8, walk: 1.3, run: 2.4, ring: 2.5, sight: 12, guards: false, tempo: [1.5, 2.3],
    attacks: [
      { name: "sweep", line: H, wind: 1, strike: 0.22, rest: 0.8, damage: 0, reach: 2.7, lunge: 0.4 },
      { name: "chop", line: V, wind: 1, strike: 0.22, rest: 0.8, damage: 0, reach: 2.7, lunge: 0.4 },
      { name: "slant", line: A, wind: 0.95, strike: 0.22, rest: 0.8, damage: 0, reach: 2.7, lunge: 0.4 },
      { name: "stab", line: null, wind: 0.9, strike: 0.2, rest: 0.8, damage: 0, reach: 2.9, lunge: 0.6 },
    ],
  },
};
export type Foe = {
  id: number;
  k: FoeKind;
  x: number;
  y: number;
  z: number;
  vy: number;
  h: number;
  s: FoeState;
  a: number;
  /** Length of the current state (s), when it has one. */
  span: number;
  hp: number;
  poise: number;
  g: number | null;
  guardAt: number;
  atk: Attack | null;
  /** This strike has already been resolved against the player. */
  done: boolean;
  feinted: boolean;
  next: number;
  seen: boolean;
  /** How much it has noticed (0..1) before it knows. */
  notice: number;
  look: { x: number; z: number } | null;
  route: [number, number][];
  leg: number;
  side: number;
  v: number | null;
  vAt: number;
  phase: number;
  /** Lines the player has cut it with lately (duelists learn). */
  lines: number[];
  tag: string;
  fromX: number;
  fromZ: number;
};
export type Swing = Slash & {
  t: number;
  dur: number;
  hit: Set<number | string>;
  charged: number;
  quick: boolean;
  tired: boolean;
  repeat: number;
  stopped: boolean;
};
export type Control = {
  seq: number;
  last: number;
  seen: number;
  window: number;
  count: number;
  btn: number[] | null;
  look: [number, number] | null;
  ack: [number, number];
  slash: number;
  mv: [number, number];
  sprint: boolean;
  guard: boolean;
  still: boolean;
  q: Q4 | null;
  off: V3;
  ready: boolean;
  hz: number;
  tip: number;
};
export const newControl = (): Control => ({
  seq: -1, last: 0, seen: 0, window: 0, count: 0, btn: null, look: null, ack: [0, 0], slash: 0, mv: [0, 0], sprint: false, guard: false, still: false, q: null, off: [0, 0, 0], ready: false, hz: 0, tip: 0,
});
export type Mode = "walk" | "fall" | "ride" | "sled" | "still";
export type Sun = {
  phase: "menu" | "play" | "dead" | "done";
  paused: boolean;
  lost: boolean;
  time: number;
  mission: string;
  stage: string;
  st: number;
  mode: Mode;
  /** Seconds this run has taken, and deaths in it. */
  run: number;
  deaths: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  floor: boolean;
  fallFrom: number;
  bq: Q4;
  bp: V3;
  base: Q4;
  hp: number;
  sta: number;
  staAt: number;
  hurtAt: number;
  focus: number;
  guard: boolean;
  guardAt: number;
  guardLine: number | null;
  drawn: boolean;
  armed: boolean;
  swing: Swing | null;
  swingAt: number;
  /** Lines and times of recent cuts, newest last. */
  cuts: { line: number | null; t: number }[];
  dodge: { t: number; x: number; z: number; safe: number; speed: number; dur: number } | null;
  stun: number;
  lock: number;
  stop: number;
  slow: number;
  ab: number;
  cool: number[];
  foes: Foe[];
  tokenAt: number;
  props: Record<string, number>;
  goal: { t: string; x: number; z: number; n?: string } | null;
  prompt: { x: number; y: number; z: number; t: string; act: "interact" | "slash" | "hold" | "" } | null;
  fade: number;
  bars: number;
  sub: string;
  subUntil: number;
  /** Echo and one-off lines waiting to be shown. */
  queue: { t: number; s: string }[];
  line: number;
  card: string[] | null;
  cardUntil: number;
  events: SunEvent[];
  eventId: number;
  worm: V3[] | null;
  trail: V3[];
  ride: (RideView & { vOff: number; vS: number; next: number; boltAt: number; boltLane: number; beats: number; miss: number; warn: number }) | null;
  sled: (SledView & { vx: number; vz: number; vy: number; y: number; storm: number }) | null;
  cinema: boolean;
  hand: 1 | -1;
  lastDir: string;
  lastKeys: number;
  phone: Control;
  tv: Control;
  phoneSeen: boolean;
  press: Record<string, number>;
  pick: number;
  save: Save;
  seed: number;
  foeId: number;
  tod: number;
  stepFoot: number;
  buzz: { id: number; k: string } | null;
  saves: number;
};
export function newSun(save: unknown, seed: number): Sun {
  return {
    phase: "menu", paused: false, lost: false, time: 0, mission: "", stage: "", st: 0, mode: "still", run: 0, deaths: 0,
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, floor: true, fallFrom: 0,
    bq: NEUTRAL, bp: [...REST], base: NEUTRAL, hp: C.health, sta: C.stamina, staAt: -9, hurtAt: -9, focus: 0,
    guard: false, guardAt: -9, guardLine: null, drawn: true, armed: true, swing: null, swingAt: -9, cuts: [], dodge: null, stun: 0,
    lock: 0, stop: 0, slow: 0, ab: 0, cool: [0, 0, 0], foes: [], tokenAt: 0, props: {}, goal: null, prompt: null,
    fade: 0, bars: 0, sub: "", subUntil: 0, queue: [], line: 0, card: null, cardUntil: 0, events: [], eventId: 0,
    worm: null, trail: [], ride: null, sled: null, cinema: false, hand: 1, lastDir: "", lastKeys: -99,
    phone: newControl(), tv: newControl(), phoneSeen: false, press: {}, pick: 0, save: readSave(save), seed: seed >>> 0, foeId: 0, tod: 0.4, stepFoot: 0, buzz: null, saves: 0,
  };
}
export function random(g: Sun) {
  g.seed = (Math.imul(g.seed, 1664525) + 1013904223) >>> 0;
  return g.seed / 4294967296;
}
export function event(g: Sun, k: SunEvent["k"], at: V3 | null = null, p = 1, t?: string) {
  const [x, y, z] = at ?? [g.x, g.y + 1.2, g.z];
  const r = (v: number) => Math.round(v * 100) / 100;
  g.events.push({ id: ++g.eventId, k, x: r(x), y: r(y), z: r(z), p: r(p), ...(t ? { t } : {}), at: r(g.time) });
  // Enough history for a slow poll or a late packet, no more.
  while (g.events.length > 24 || (g.events.length && g.events[0].at < g.time - 1)) g.events.shift();
  if (k === "hit" || k === "parry" || k === "clash" || k === "guard" || k === "hurt" || k === "break" || k === "impact" || k === "cut" || k === "anchor" || k === "drum" || k === "gate" || k === "draw") g.buzz = { id: g.eventId, k };
}
export function say(g: Sun, s: string, hold = 0) {
  g.sub = s;
  g.subUntil = g.time + (hold || 1.8 + s.length * 0.055);
}
export function showCard(g: Sun, lines: string[], seconds = 5.5) {
  g.card = lines;
  g.cardUntil = g.time + seconds;
}
export const eyeOf = (g: Sun): V3 => [g.x, g.y + C.eye, g.z];
export const midOf = (f: Foe): V3 => [f.x, f.y + SPECS[f.k].h * 0.62, f.z];
export const gapTo = (g: Sun, f: { x: number; z: number }) => Math.hypot(f.x - g.x, f.z - g.z);
export const foeAlive = (f: Foe) => f.s !== "dead";
export function spawn(g: Sun, k: FoeKind, x: number, z: number, o: Partial<Foe> = {}): Foe {
  const s = SPECS[k];
  const f: Foe = {
    id: ++g.foeId, k, x, y: ground(x, z, (o.y ?? 1e4)), z, vy: 0, h: 0, s: "patrol", a: 0, span: 0, hp: s.hp, poise: 0, g: null, guardAt: 0, atk: null, done: false,
    feinted: false, next: g.time + 1 + random(g), seen: false, notice: 0, look: null, route: [], leg: 0, side: random(g) < 0.5 ? -1 : 1, v: null, vAt: -9, phase: 1, lines: [], tag: "", fromX: x, fromZ: z, ...o,
  };
  f.y = ground(x, z, o.y ?? 1e4);
  g.foes.push(f);
  return f;
}
/** Take a press if there is one. */
export function pressed(g: Sun, b: string) {
  if (!g.press[b]) return false;
  g.press[b]--;
  return true;
}
export function facing(g: Sun, x: number, z: number) {
  const f = forward(g.yaw),
    d = Math.hypot(x - g.x, z - g.z) || 1;
  return (f[0] * (x - g.x) + f[2] * (z - g.z)) / d;
}
/** Phone in charge of the blade: connected, set up, and the keyboard hasn't just been used. */
export const phoneLive = (g: Sun, now = Date.now()) => g.phone.ready && now - g.phone.seen < C.timeout;
export const byPhone = (g: Sun, now = Date.now()) => phoneLive(g, now) && g.time - g.lastKeys > 2.5;
export const clamp01 = (v: number) => clamp(v, 0, 1);

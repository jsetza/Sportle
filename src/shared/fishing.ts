import { MotionFilter, SwingCapture, sampleOf, wrap } from "./motion.ts";
export const spots = ["Sunny Lake", "Rapids River", "Pier at Sea", "Ice Hole"];
export const times = ["Dawn", "Noon", "Sunset", "Night"];
export const modes = [
  "Free Fishing",
  "Tournament",
  "Big Fish Hunt",
  "Challenge Ladder",
];
export const lures = ["Worm", "Spinner", "Popper", "Jig", "Fly"];
export const rods = ["Light", "Medium", "Heavy"];
export const colors = ["#ffbd55", "#57f1d9", "#fa819d", "#ada2ff"];
export const clamp = (v: number, min = 0, max = 1) =>
  Math.max(min, Math.min(max, v));
function species(
  name: string,
  color: string,
  spots: number[],
  habitat: string,
  depth: number,
  hour: number,
  bait: number[],
  nibbles: number,
  style: string,
  min: number,
  max: number,
  rare = false,
  active = false,
) {
  return {
    name,
    color,
    spots,
    habitat,
    depth,
    hour,
    bait,
    nibbles,
    style,
    min,
    max,
    rare,
    active,
  };
}
export const fish = [
  species(
    "Sunny Perch",
    "#ffbe44",
    [0, 1],
    "weeds",
    0.6,
    1,
    [0, 4],
    1,
    "runs",
    0.3,
    1.6,
  ),
  species(
    "Stripe Bass",
    "#93d87c",
    [0, 2],
    "open",
    1,
    2,
    [1, 2],
    2,
    "jumps",
    1,
    4.8,
    false,
    true,
  ),
  species(
    "Moon Trout",
    "#acafff",
    [0, 1, 2, 3],
    "rocks",
    1,
    3,
    [0, 4],
    2,
    "dives",
    1,
    5,
  ),
  species(
    "Glass Koi",
    "#ff9393",
    [0],
    "weeds",
    0.7,
    2,
    [1, 0],
    3,
    "jumps",
    4,
    9,
    true,
  ),
  species(
    "Ripplefin",
    "#50ecca",
    [1],
    "rocks",
    1,
    0,
    [1, 0],
    1,
    "dives",
    0.6,
    3,
  ),
  species(
    "Ruby Runner",
    "#ff7068",
    [1],
    "open",
    1.5,
    1,
    [1],
    2,
    "runs",
    5,
    11,
    true,
    true,
  ),
  species("Citrus Ray", "#ff9b33", [2], "dock", 1, 1, [0, 3], 1, "dives", 1, 6),
  species(
    "Crown Sail",
    "#70bcff",
    [2],
    "open",
    1.8,
    2,
    [1, 3],
    2,
    "jumps",
    8,
    18,
    true,
    true,
  ),
  species(
    "Snow Button",
    "#ceeefa",
    [3],
    "dock",
    1.3,
    1,
    [0, 3],
    1,
    "runs",
    0.4,
    2.6,
    false,
    true,
  ),
  species(
    "Aurora Char",
    "#85ffba",
    [3],
    "dock",
    2,
    0,
    [1, 3],
    3,
    "dives",
    4,
    10,
    true,
    true,
  ),
];
export type Book = {
  count: number;
  best: Record<string, { kg: number; spot: number }>;
};
export function angler(id: string, name: string, bot = false) {
  return {
    id,
    name,
    bot,
    ready: bot,
    connected: true,
    lastSeen: Date.now(),
    seq: -1,
    action: -1,
    rod: 1,
    bait: 0,
    stage: "idle",
    age: 0,
    drills: 0,
    lean: 0,
    reel: 0,
    dip: false,
    x: 0,
    z: 0,
    y: 0,
    origin: 0,
    aim: 0,
    range: 0,
    perfect: false,
    worked: 0,
    kind: -1,
    kg: 0,
    nibbles: 0,
    biteAt: 0,
    wait: 0,
    line: 0,
    tension: 0.4,
    red: 0,
    slack: 0,
    run: 0,
    jump: 0,
    dipped: false,
    energy: 1,
    message: "",
    bag: [] as number[],
    landed: 0,
    casts: 0,
    biggest: 0,
    ladder: 0,
    book: { count: 0, best: {} } as Book,
  };
}
export type Player = ReturnType<typeof angler>;
export type Lake = {
  seed: number;
  spot: number;
  time: number;
  weather: number;
  shoal: { x: number; z: number }[];
  mode: number;
  level: number;
  bots: number;
  seconds: number;
  elapsed: number;
  paused: boolean;
  phase: string;
  players: Player[];
  daily: boolean;
  winner: string;
};
export const bag = (p: Player) =>
  Math.round(p.bag.reduce((a, b) => a + b, 0) * 100) / 100;
export function cast(power: number, aim: number, lag: number) {
  const perfect = lag >= 0 && lag <= 130;
  return {
    range:
      (4 + 24 * Math.sqrt(clamp(power))) * (perfect ? 1 : lag < 0 ? 0.65 : 0.4),
    aim: clamp(aim, -1, 1),
    perfect,
  };
}
export class RodReader {
  filter = new MotionFilter();
  capture = new SwingCapture();
  range = 330;
  peak = 0;
  peakAt = 0;
  back = false;
  turn = 0;
  speed = 0;
  last = 0;
  lastHook = -500;
  lastTwitch = -500;
  sweep = 0;
  lastPhaseAt = -500;
  previous = 0;
  captureTime = 0;
  start(t: number) {
    this.captureTime = t;
    this.peak = 0;
    this.back = false;
    this.capture.start(t);
  }
  sample(t: number, beta: number, gamma: number, alpha = 0) {
    const f = this.filter;
    f.motion({ x: 0, y: 0, z: 0 }, { alpha, beta, gamma }, 0, t);
    const dt = clamp(t - this.last, 1, 100);
    this.last = t;
    if (this.capture.active && t - this.captureTime > 4000)
      this.capture.cancel();
    if (this.capture.active) {
      if (beta > 45) this.back = true;
      if (-beta > this.peak) {
        this.peak = -beta;
        this.peakAt = t;
      }
      if (beta < 0) this.capture.add(sampleOf(f, t));
    }
    const phase = (Math.atan2(gamma, beta) * 180) / Math.PI;
    const delta = wrap(phase - this.previous);
    this.previous = phase;
    this.speed *= Math.exp(-dt / 105);
    if (Math.hypot(beta, gamma) > 30 && Math.abs(delta) < 70) {
      if (t - this.lastPhaseAt > 180) this.sweep = 0;
      this.lastPhaseAt = t;
      this.sweep = clamp(this.sweep + delta, -240, 240);
      this.turn += delta;
      this.speed += Math.abs(delta) / 48;
    }
    if (!this.capture.active && t - this.lastHook > 350 && beta > 52) {
      // A real yank ramps through the twitch band before it crosses the hook threshold.
      if (beta > 145) {
        this.lastHook = t;
        return "hook";
      }
      if (t - this.lastTwitch > 300) {
        this.lastTwitch = t;
        return "twitch";
      }
    }
    return "";
  }
  release(t: number) {
    const sample = this.capture.finish();
    if (this.peak < 38) return null;
    return {
      power: clamp(this.peak / this.range),
      aim: clamp(-this.filter.angle.yaw / 35, -1, 1),
      lag:
        !this.back ||
        (sample.rad > 0 &&
          this.filter.rad >= sample.rad * 0.99 &&
          t - this.peakAt < 8)
          ? -1
          : t - this.peakAt,
    };
  }
  get lean() {
    return clamp(this.filter.angle.roll / 30, -1, 1);
  }
  get reel() {
    return this.last && Math.abs(this.sweep) > 90 ? clamp(this.speed) : 0;
  }
}

export const surface = {
  dockY: 0.25,
  dockThickness: 0.24,
  padY: 0.078,
  padRadiusY: 0.035,
  iceY: 0.02,
  iceRadiusY: 0.012,
};
export const wave = (spot: number) => [0.028, 0.028, 0.12, 0][spot];

/**
 * The phone as a katana. Turns deviceorientation / devicemotion readings into a blade that
 * follows the hand all the time, and recognises deliberate attacks in that movement.
 *
 * - Orientation is a quaternion. The blade is the phone's long axis, out of its top edge.
 * - Attacks come from the speed of the blade's TIP. Rolling the wrist turns the edge but does not
 *   move the tip, so it never attacks; neither does a small or slow movement.
 * - Acceleration is used for two short things only: a thrust along the blade, and a small hand
 *   offset that always springs back to rest. Nothing here claims to know where the phone is.
 */
import {
  NEUTRAL, add, clamp, cross, dirOf, dot, len, mul, norm, qangle, qaxis, qinv, qmul, qnorm, qrot, slerp, smooth, sub,
  type Dir, type Q4, type Slash, type V3,
} from "./sunbound.ts";

export const BLADE = {
  /** Tip speed (rad/s) that starts reading a cut, and the angle it must cover before it counts. */
  speed: 4.2,
  arc: 0.3,
  /** Speed at which a cut is at full power. */
  full: 15,
  /** After a cut, the hand coming back to neutral needs this much more speed to be a new cut. */
  back: 1.5,
  backTime: 0.55,
  gap: 0.2,
  /** Speed that ends a cut and arms the next one. */
  rest: 2.2,
  /** Thrust: acceleration along the blade (m/s²), and the most rotation allowed with it. */
  thrust: 11,
  thrustTurn: 2.6,
  /** Smoothing: cut-off when still (Hz) and how fast it opens with speed. */
  cutoff: 2.4,
  open: 1.9,
  /** Heading correction while steady and near neutral (rad/s). */
  drift: 0.05,
  stillSpeed: 0.5,
  stillTime: 0.35,
  /** Offset spring: how far the hand may move on screen (m) and how fast it returns (s). */
  reach: 0.13,
  spring: 0.16,
  /** The top of the phone must lean at least this much toward the display to calibrate. */
  lean: 0.2,
};
export type BladeOptions = { sensitivity: number; smoothing: number; deadZone: number; slash: number; thrust: number; hand: 1 | -1 };
export const DEFAULTS: BladeOptions = { sensitivity: 1.15, smoothing: 1, deadZone: 0.4, slash: 1, thrust: 1, hand: 1 };
/** Settings from storage, made safe. */
export function cleanOptions(o: unknown): BladeOptions {
  const a = (o && typeof o === "object" ? o : {}) as Record<string, unknown>;
  const n = (k: keyof BladeOptions, lo: number, hi: number) =>
    typeof a[k] === "number" && Number.isFinite(a[k]) ? clamp(a[k] as number, lo, hi) : (DEFAULTS[k] as number);
  return {
    sensitivity: n("sensitivity", 0.6, 2),
    smoothing: n("smoothing", 0.3, 3),
    deadZone: n("deadZone", 0, 3),
    slash: n("slash", 0.5, 2),
    thrust: n("thrust", 0.5, 2),
    hand: a.hand === -1 ? -1 : 1,
  };
}
const RAD = Math.PI / 180;
/** Phone → earth (x east, y north, z up) from the W3C angles, which turn Z, then X, then Y. */
export function phoneQuat(alpha: number, beta: number, gamma: number): Q4 {
  return qmul(qmul(qaxis([0, 0, 1], alpha * RAD), qaxis([1, 0, 0], beta * RAD)), qaxis([0, 1, 0], gamma * RAD));
}
/** Earth → view, when the display is toward `heading` (radians anticlockwise from east). */
export function earthToView(heading: number): Q4 {
  // Turn the heading onto north, then tip north (y) onto forward (-z) and up (z) onto y.
  return qmul(qaxis([1, 0, 0], -Math.PI / 2), qaxis([0, 0, 1], Math.PI / 2 - heading));
}
/** Split tip movement into screen right and up, sensibly for any way the blade points. */
export function tipOnScreen(d: V3, v: V3): [number, number] {
  const flat = Math.hypot(d[0], d[2]);
  const a = Math.atan2(d[0], Math.max(-d[2], 0.15)) * smooth(0.25, 0.65, flat);
  const r: V3 = [Math.cos(a), 0, Math.sin(a)],
    f: V3 = [Math.sin(a), 0, -Math.cos(a)];
  const e = Math.atan2(d[1], dot(d, f));
  const up: V3 = [-Math.sin(e) * f[0], Math.cos(e), -Math.sin(e) * f[2]];
  return [dot(v, r), dot(v, up)];
}
/**
 * Which way a cut goes on screen. A wrist swing moves the tip round an arc, so its first moments
 * point up or down even in a flat cut. The arc's plane doesn't change, so read the direction
 * where that plane passes the middle of the view.
 */
export function cutDirection(from: V3, to: V3): [number, number] | null {
  const c = cross(from, to);
  if (len(c) < 1e-4) return null;
  const n = norm(c),
    mid = norm([0, 0.7, -0.71]),
    off = dot(mid, n);
  // The plane faces the viewer: there is no middle to read, use the tip's own path.
  const p = Math.abs(off) > 0.96 ? norm(add(from, to)) : norm(sub(mid, mul(n, off)));
  const [x, y] = tipOnScreen(p, cross(n, p)),
    l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
}
export type BladeEvent = Slash & { dir: Dir; speed: number };

export class BladeReader {
  opt: BladeOptions;
  /** Blade rotation in view space, smoothed: what the display draws. */
  q: Q4 = NEUTRAL;
  /** Short-lived hand offset in view space (m). */
  off: V3 = [0, 0, 0];
  calibrated = false;
  /** Tip speed now (rad/s) and where it is going on screen. */
  speed = 0;
  dir: [number, number] = [0, 0];
  /** The blade is being held still. */
  still = false;
  stillFor = 0;
  last: BladeEvent | null = null;
  /** Sensor readings a second (orientation), measured. */
  hz = 0;
  /** The last raw reading, phone → earth. */
  raw: Q4 | null = null;
  at = -1;
  private heading = 0;
  private home: Q4 = [0, 0, 0, 1];
  private raws: Q4 = NEUTRAL;
  private tip: V3 = [0, 1, 0];
  private vel: [number, number] = [0, 0];
  private vtip: V3 = [0, 0, 0];
  private swing: { from: V3; path: number; peak: number; fired: boolean; t: number } | null = null;
  private armed = true;
  private lastAt = -1e9;
  private lastV: [number, number] = [0, 0];
  private nextId = 0;
  private hand: V3 = [0, 0, 0];
  private flip = 1;
  private pushAt = -1e9;
  private motionAt = -1;
  private gravity: V3 | null = null;
  private yawDrift = 0;
  constructor(opt: Partial<BladeOptions> = {}, firstId = 0) {
    this.opt = cleanOptions({ ...DEFAULTS, ...opt });
    this.nextId = firstId;
  }
  /** Keep attack ids rising after a rejoin, so the server never takes a new cut for an old one. */
  resume(id: number) {
    this.nextId = Math.max(this.nextId, id);
  }
  /**
   * Make the pose the phone is in now the neutral one. Returns what is wrong, or "" when done.
   * `heading` is where the phone's top leans: hold it like the blade, tipped toward the display.
   */
  calibrate(): string {
    if (!this.raw) return "No sensor reading yet. Move the phone a little.";
    const top = qrot(this.raw, [0, 1, 0]);
    if (Math.hypot(top[0], top[1]) < BLADE.lean) return "Tip the top of the phone toward the screen, then hold.";
    if (top[2] < -0.5) return "Point the top of the phone up, like the blade on screen.";
    this.heading = Math.atan2(top[1], top[0]);
    this.home = qinv(qmul(earthToView(this.heading), this.raw));
    this.yawDrift = 0;
    // At rest gravity's reaction reads straight up (W3C). iOS and Android disagree on the sign.
    if (this.gravity) {
      const up = qrot(this.raw, this.gravity)[2];
      if (Math.abs(up) > 5) this.flip = up > 0 ? 1 : -1;
    }
    this.calibrated = true;
    this.q = this.raws = NEUTRAL;
    this.tip = qrot(NEUTRAL, [0, 1, 0]);
    this.vel = [0, 0];
    this.vtip = [0, 0, 0];
    this.speed = 0;
    this.off = [0, 0, 0];
    this.hand = [0, 0, 0];
    this.swing = null;
    this.armed = true;
    this.at = -1;
    return "";
  }
  /** One orientation reading (degrees, ms). Returns an attack when this reading completes one. */
  orientation(alpha: number, beta: number, gamma: number, t: number): BladeEvent | null {
    this.raw = phoneQuat(alpha, beta, gamma);
    if (!this.calibrated) {
      this.at = t;
      return null;
    }
    const dt = this.at < 0 ? 0 : (t - this.at) / 1000;
    if (this.at >= 0 && dt <= 0.0005) return null;
    this.at = t;
    // How far the phone has turned from neutral, in view space, then onto the neutral blade.
    let turn = qmul(qmul(earthToView(this.heading), this.raw), this.home);
    if (turn[3] < 0) turn = [-turn[0], -turn[1], -turn[2], -turn[3]];
    turn = qmul(qaxis([0, 1, 0], this.yawDrift), turn);
    if (turn[3] < 0) turn = [-turn[0], -turn[1], -turn[2], -turn[3]];
    const angle = 2 * Math.acos(clamp(turn[3], -1, 1));
    if (angle > 1e-5) turn = qaxis([turn[0], turn[1], turn[2]], Math.min(Math.PI * 0.98, angle * this.opt.sensitivity));
    const q = qmul(turn, NEUTRAL);
    if (dt === 0 || dt > 0.25) {
      // First reading, or a gap (the page slept): jump there without calling it a swing.
      this.q = this.raws = q;
      this.tip = qrot(q, [0, 1, 0]);
      this.vel = [0, 0];
      this.vtip = [0, 0, 0];
      this.swing = null;
      this.speed = 0;
      return null;
    }
    this.hz += (1 / dt - this.hz) * Math.min(1, dt * 2);
    const turnRate = qangle(this.raws, q) / dt;
    this.raws = q;
    // Smoothing opens with speed: steady when held, no lag in a cut.
    const cutoff = BLADE.cutoff / this.opt.smoothing + BLADE.open * turnRate;
    const gap = qangle(this.q, q);
    const zone = this.opt.deadZone * RAD;
    if (gap > zone) {
      const k = (1 - Math.exp(-dt * 2 * Math.PI * cutoff)) * ((gap - zone) / gap);
      this.q = qnorm(slerp(this.q, q, k));
    }
    // Tip velocity, lightly filtered over ~12 ms so sensor noise can't look like speed.
    const d = qrot(q, [0, 1, 0]);
    const before = this.tip;
    const v = mul(sub(d, before), 1 / dt);
    this.tip = d;
    const kv = 1 - Math.exp(-dt / 0.012);
    this.vtip = [this.vtip[0] + (v[0] - this.vtip[0]) * kv, this.vtip[1] + (v[1] - this.vtip[1]) * kv, this.vtip[2] + (v[2] - this.vtip[2]) * kv];
    this.speed = len(this.vtip);
    this.vel = tipOnScreen(d, this.vtip);
    const vl = Math.hypot(this.vel[0], this.vel[1]) || 1;
    this.dir = [this.vel[0] / vl, this.vel[1] / vl];
    this.stillFor = this.speed < BLADE.stillSpeed && turnRate < BLADE.stillSpeed * 1.6 ? this.stillFor + dt : 0;
    this.still = this.stillFor > BLADE.stillTime;
    if (this.still && angle < 0.5) {
      // Steady near neutral: let a slowly wandering compass walk back to centre.
      const n = qrot(NEUTRAL, [0, 1, 0]);
      const want = Math.atan2(n[0], -n[2]) - Math.atan2(d[0], -d[2]);
      const e = Math.atan2(Math.sin(want), Math.cos(want));
      this.yawDrift -= clamp(e, -BLADE.drift * dt, BLADE.drift * dt);
    }
    // The hand springs back to rest.
    const back = Math.exp(-dt / BLADE.spring);
    this.off = mul(this.off, back);
    return this.read(t, dt, before);
  }
  private read(t: number, dt: number, before: V3): BladeEvent | null {
    const start = BLADE.speed * this.opt.slash;
    const along = this.lastV[0] * this.dir[0] + this.lastV[1] * this.dir[1];
    // Just after a cut, a softer movement the other way is the hand coming home, not a new cut.
    const need = t - this.lastAt < BLADE.backTime * 1000 && along < 0.2 ? start * BLADE.back : start;
    if (!this.swing) {
      if (!this.armed) {
        if (this.speed < BLADE.rest || along < -0.35) this.armed = true;
        else return null;
      }
      if (this.speed < need) return null;
      this.swing = { from: before, path: 0, peak: 0, fired: false, t };
    }
    const s = this.swing;
    s.path += Math.acos(clamp(dot(before, this.tip), -1, 1));
    s.peak = Math.max(s.peak, this.speed);
    const straight = Math.acos(clamp(dot(s.from, this.tip), -1, 1));
    if (this.speed < BLADE.rest || t - s.t > 700) {
      this.swing = null;
      return null;
    }
    // A cut goes somewhere: shaking covers path without covering angle.
    if (straight < BLADE.arc || straight < s.path * 0.72 || s.peak < need || t - this.lastAt < BLADE.gap * 1000) return null;
    const way = cutDirection(s.from, this.tip);
    if (!way) return null;
    const [dx, dy] = way;
    this.swing = null;
    this.armed = false;
    this.lastAt = t;
    this.lastV = [dx, dy];
    return (this.last = {
      id: ++this.nextId,
      dx,
      dy,
      p: clamp((s.peak - start * 0.8) / (BLADE.full - start * 0.8), 0.12, 1),
      k: "slash",
      dir: dirOf(dx, dy),
      speed: s.peak,
    });
  }
  /**
   * One motion reading: acceleration without gravity (or null), with gravity, and t in ms.
   * Phone axes, m/s². Returns a thrust when it completes one.
   */
  motion(a: V3 | null, g: V3 | null, t: number): BladeEvent | null {
    if (g) this.gravity = this.gravity ? [0, 1, 2].map((i) => this.gravity![i] * 0.9 + g[i] * 0.1) as V3 : [...g];
    const dt = this.motionAt < 0 ? 0 : clamp((t - this.motionAt) / 1000, 0, 0.05);
    this.motionAt = t;
    if (!this.calibrated || !this.raw || !dt) return null;
    let e: V3;
    if (a) e = qrot(this.raw, mul(a, this.flip));
    else if (g) {
      e = qrot(this.raw, mul(g, this.flip));
      e = [e[0], e[1], e[2] - 9.81];
    } else return null;
    const v = qrot(earthToView(this.heading), e);
    const size = len(v);
    if (size < 40) {
      // A leaky push: speed fades in a tenth of a second and the offset springs home.
      const leak = Math.exp(-dt / 0.1);
      this.hand = [0, 1, 2].map((i) => (this.hand[i] + (size > 1.2 ? v[i] : 0) * dt) * leak) as V3;
      const o = [0, 1, 2].map((i) => this.off[i] + this.hand[i] * dt * 1.6) as V3;
      const l = len(o);
      this.off = l > BLADE.reach ? mul(o, BLADE.reach / l) : o;
    }
    const axis = qrot(this.raw, [0, 1, 0]);
    const push = dot(e, axis),
      side = len(sub(e, mul(axis, push)));
    // The push must come first: the braking at the end of a cut also points along the blade.
    if (push > BLADE.thrust * this.opt.thrust && side < push * 0.75 && this.speed < BLADE.thrustTurn && !this.swing) {
      if (t - this.lastAt > 420 && t - this.pushAt > 420) {
        this.pushAt = this.lastAt = t;
        this.lastV = [0, 0];
        return (this.last = { id: ++this.nextId, dx: 0, dy: 0, p: clamp((push - BLADE.thrust * 0.7) / 22, 0.2, 1), k: "thrust", dir: "thrust", speed: push });
      }
    }
    return null;
  }
}
/** Is the blade held across the body (a guard)? Uses the pose and that it is not mid-cut. */
export function guarding(q: Q4, speed: number) {
  if (speed > 3.4) return false;
  const d = qrot(q, [0, 1, 0]);
  // Level across the body, or upright. The neutral pose leans forward and is neither.
  const level = Math.abs(d[0]) > 0.74 && Math.abs(d[1]) < 0.55;
  const upright = d[1] > 0.93 && d[2] > -0.33;
  return level || upright;
}
/** Lean of the blade from neutral, for steering a creature or a sled: right and forward, -1..1. */
export function leanOf(q: Q4): [number, number] {
  const d = qrot(q, [0, 1, 0]),
    n = qrot(NEUTRAL, [0, 1, 0]);
  const dead = (v: number) => (Math.abs(v) < 0.1 ? 0 : (v - Math.sign(v) * 0.1) / 0.9);
  const side = Math.asin(clamp(d[0], -1, 1)) - Math.asin(n[0]);
  const fwd = Math.atan2(n[1], -n[2]) - Math.atan2(d[1], -d[2]);
  return [dead(clamp(side / 0.62, -1, 1)), dead(clamp(fwd / 0.6, -1, 1))];
}

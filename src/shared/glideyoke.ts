/**
 * Sportle Sky Glide: reading the phone as a flight yoke. The phone is held sideways in both hands,
 * screen toward you. Turning it like a wheel banks; tipping the top edge away dives and toward you
 * climbs. Setup learns the centre and the player's own range each way. Output is two numbers,
 * bank -1 (left) .. +1 (right) and pitch -1 (climb) .. +1 (dive), with a dead zone, a gentle
 * response curve and time-based smoothing (so 60 Hz and 120 Hz phones fly the same).
 *
 * These are the phone's orientation readings turned into intent; they are not real-world angles
 * of anything in the game, and the phone's exact position is never known.
 */
import { clamp } from "./types.ts";
import { deviceAxes, ease, wrap } from "./motion.ts";

export type Vec3 = [number, number, number];
/** World "up" in the phone's own axes, from a deviceorientation reading (W3C frame). */
export function upOf(alpha: number, beta: number, gamma: number): Vec3 {
  const { X, Y, Z } = deviceAxes(alpha, beta, gamma);
  return [X[2], Y[2], Z[2]];
}
/**
 * Bank angle (degrees): where "up" points within the screen's plane. Turning the phone like a
 * wheel changes it one-for-one whichever long edge is up, so both landscape grips read the same.
 * Counter-clockwise (bank left) makes it larger.
 */
export const bankAngle = (u: Vec3) => (Math.atan2(u[0], u[1]) * 180) / Math.PI;
/** How far the screen leans back (top edge away from you), degrees. Same for both grips. */
export const pitchAngle = (u: Vec3) => (Math.asin(clamp(u[2], -1, 1)) * 180) / Math.PI;

export type YokeProfile = {
  /** Comfortable full bank each way and full pitch each way (degrees), learned in setup. */
  left: number;
  right: number;
  /** +1 when banking left makes the bank angle larger (as it should); learned in setup. */
  sign: 1 | -1;
  fwd: number;
  back: number;
};
export const DEFAULT_YOKE: YokeProfile = { left: 35, right: 35, sign: 1, fwd: 24, back: 24 };
export type Sensitivity = "gentle" | "normal" | "sharp";
export const SENSITIVITY: Record<Sensitivity, number> = { gentle: 0.75, normal: 1, sharp: 1.3 };
export const DEAD_ZONE = 0.07;
/** Gentle response: fine control around the centre, full input at the end of the range. */
export const curve = (u: number) => clamp(0.35 * u + 0.65 * u * u, 0, 1);
const shape = (x: number) => {
  const ax = Math.abs(x);
  if (ax <= DEAD_ZONE) return 0;
  return Math.sign(x) * curve((Math.min(1, ax) - DEAD_ZONE) / (1 - DEAD_ZONE));
};
/** Learn the yoke's range from setup: full left, full right, full forward (dive), full back (climb). */
export function learnYoke(
  center: number,
  pitch0: number,
  leftAngle: number,
  rightAngle: number,
  fwdPitch: number,
  backPitch: number,
): { ok: true; profile: YokeProfile } | { ok: false; reason: string } {
  const l = wrap(leftAngle - center),
    r = wrap(rightAngle - center);
  if (Math.abs(l) < 12 || Math.abs(r) < 12) return { ok: false, reason: "Bank the phone further, like a steering wheel" };
  if (Math.sign(l) === Math.sign(r)) return { ok: false, reason: "Left and right banked the same way. Try again" };
  const f = fwdPitch - pitch0,
    b = backPitch - pitch0;
  if (f < 8 || b > -8) return { ok: false, reason: "Tip the top edge further away, then further toward you" };
  return {
    ok: true,
    profile: { left: Math.min(75, Math.abs(l)), right: Math.min(75, Math.abs(r)), sign: l > 0 ? 1 : -1, fwd: Math.min(60, f), back: Math.min(60, -b) },
  };
}
export class YokeReader {
  center = 0;
  pitch0 = 0;
  profile: YokeProfile = { ...DEFAULT_YOKE };
  sensitivity: Sensitivity = "normal";
  /** Tip toward you to dive instead (saved per phone). */
  invert = false;
  /** Smoothed outputs: bank -1..1 (+ right), pitch -1..1 (+ dive). */
  bank = 0;
  pitch = 0;
  /** Raw (unsmoothed) outputs of the last reading. */
  bankRaw = 0;
  pitchRaw = 0;
  angle = 0;
  lean = 0;
  at = -1;
  /** Smoothing time constant (ms). */
  tau = 55;
  mapBank(angle: number) {
    const delta = wrap(angle - this.center) * this.profile.sign; // + = banked left
    const range = (delta > 0 ? this.profile.left : this.profile.right) * 0.85;
    return shape((-delta / Math.max(8, range)) * SENSITIVITY[this.sensitivity]);
  }
  mapPitch(lean: number) {
    const delta = lean - this.pitch0; // + = top edge away = dive
    const range = (delta > 0 ? this.profile.fwd : this.profile.back) * 0.85;
    return shape((delta / Math.max(6, range)) * SENSITIVITY[this.sensitivity]) * (this.invert ? -1 : 1);
  }
  /** Feed one orientation reading (world-up in device axes) at time `t` (ms). */
  feed(u: Vec3, t: number) {
    this.angle = bankAngle(u);
    this.lean = pitchAngle(u);
    this.bankRaw = this.mapBank(this.angle);
    this.pitchRaw = this.mapPitch(this.lean);
    const dt = this.at < 0 ? 1000 / 60 : t - this.at;
    this.at = t;
    const k = ease(dt, this.tau);
    this.bank += k * (this.bankRaw - this.bank);
    this.pitch += k * (this.pitchRaw - this.pitch);
    if (Math.abs(this.bank) < 0.002) this.bank = 0;
    if (Math.abs(this.pitch) < 0.002) this.pitch = 0;
    return this;
  }
  setCenter(u: Vec3) {
    this.center = bankAngle(u);
    this.pitch0 = pitchAngle(u);
    this.bank = 0;
    this.pitch = 0;
  }
}
/**
 * Optional gestures (off by default), strict enough that normal flying never triggers them:
 * - flick: a sharp upward jerk (≥ 14 m/s² along world-up on ≥ 2 readings within 0.12 s) → barrel roll;
 * - shake: four or more hard jolts (≥ 15 m/s²) alternating direction within 0.9 s → quick recovery.
 * Banking and pitching are rotations and move the phone itself very little (a few m/s²).
 */
export class YokeGestures {
  private ups: number[] = [];
  private jolts: { t: number; dir: number }[] = [];
  private lastFlick = -1e9;
  private lastShake = -1e9;
  feed(acc: Vec3, up: Vec3, t: number): "flick" | "shake" | null {
    const along = acc[0] * up[0] + acc[1] * up[1] + acc[2] * up[2];
    const mag = Math.hypot(acc[0], acc[1], acc[2]);
    this.ups = this.ups.filter((q) => t - q <= 120);
    if (along >= 14) this.ups.push(t);
    if (mag >= 15) {
      const dir = Math.sign(along) || Math.sign(acc[0] + acc[1]) || 1;
      const last = this.jolts[this.jolts.length - 1];
      if (!last || last.dir !== dir) this.jolts.push({ t, dir });
    }
    this.jolts = this.jolts.filter((q) => t - q.t <= 900);
    if (this.jolts.length >= 4 && t - this.lastShake > 600) {
      this.lastShake = t;
      this.jolts = [];
      this.ups = [];
      return "shake";
    }
    if (this.ups.length >= 2 && t - this.lastFlick > 800 && this.jolts.length < 3) {
      this.lastFlick = t;
      this.ups = [];
      return "flick";
    }
    return null;
  }
}

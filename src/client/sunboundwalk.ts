/**
 * SUNBOUND: how it feels to be on foot. The head's own weight over each step, breath that comes
 * harder after a run, a dip on stopping, the lean into a climb. Pictures only: where the player
 * stands is the server's business, and none of this ever turns the view.
 */
import { TUNING, clamp, lerp, stride } from "../shared/sunbound.ts";

/** How much of each a player wants, 0 to 1. */
export type Comfort = { bob: number; breath: number; sway: number; landing: number; rush: number; tilt: number };
export const COMFORT: Comfort = { bob: 1, breath: 1, sway: 1, landing: 1, rush: 1, tilt: 1 };

export class Gait {
  /** Steps taken, as an angle: every PI one foot comes down. */
  phase = 0;
  /** Out of breath, 0..1. */
  spent = 0;
  y = 0;
  x = 0;
  pitch = 0;
  roll = 0;
  fov = 0;
  /** What the hands carry of it (view axes). */
  hand: [number, number, number] = [0, 0, 0];
  /** Climbing (+) or going down (-), smoothed. */
  rise = 0;
  private air = 0;
  private dip = 0;
  private dipV = 0;
  private was = 0;
  private side = 0;
  /** A foot came down on the server: keep in time with it. */
  beat() {
    const off = this.phase - Math.round(this.phase / Math.PI) * Math.PI;
    this.phase -= off * 0.4;
  }
  land(p: number) {
    this.dipV -= 0.55 + 1.5 * clamp(p, 0, 1);
  }
  step(dt: number, on: boolean, speed: number, rise: number, across: number, sprint: boolean, want: Comfort) {
    const v = on ? speed : 0,
      pace = clamp(v / TUNING.walk, 0, 1.7);
    this.phase += (v > 0.25 ? (v / stride(v)) * Math.PI : 0) * dt;
    this.rise += (clamp(v > 0.4 ? rise : 0, -0.8, 0.8) - this.rise) * (1 - Math.exp(-dt * 4));
    this.spent = clamp(this.spent + dt * (sprint ? 0.16 : this.rise > 0.25 ? 0.03 : -0.09), 0, 1);
    this.air += dt * lerp(1.45, 4.4, this.spent);
    // Stopping: the weight goes on for a moment after the feet have stopped.
    const lost = (this.was - v) / Math.max(dt, 1e-3);
    if (lost > 9 && this.was > 1.4) this.dipV -= Math.min(0.09, lost * dt * 0.05);
    this.was += (v - this.was) * (1 - Math.exp(-dt * 30));
    this.dipV += (-this.dip * 150 - this.dipV * 15) * dt;
    this.dip = clamp(this.dip + this.dipV * dt, -0.24, 0.1);
    const c = Math.cos(this.phase),
      s = Math.sin(this.phase);
    // Lowest as a foot takes the weight, quick down and slow up; heavier uphill and running.
    const down = Math.abs(c) ** 1.6,
      weight = pace * (1 + 0.5 * Math.max(0, this.rise) + 0.35 * Math.max(0, -this.rise)) * (pace > 1.2 ? 1.35 : 1);
    const inhale = Math.sin(this.air) * lerp(0.0035, 0.011, this.spent);
    this.y = (0.5 - down) * 0.05 * weight * want.bob + inhale * want.breath + this.dip * want.landing;
    this.x = Math.sin(this.phase) * 0.018 * weight * want.bob;
    this.side += (clamp(across / TUNING.walk, -1, 1) - this.side) * (1 - Math.exp(-dt * 6));
    this.pitch = (-0.035 * Math.max(0, this.rise) + 0.02 * Math.max(0, -this.rise) - (pace > 1.2 ? 0.012 : 0)) * want.tilt + this.dip * 0.09 * want.landing + inhale * 0.35 * want.breath;
    this.roll = (-0.014 * this.side + s * 0.0035 * weight) * want.tilt;
    this.fov = (pace > 1.25 ? 0.075 : 0) * want.rush;
    // Arms swing against the step; a runner's more, and a tired one's rise and fall.
    const run = pace > 1.2 ? 1.9 : 1;
    this.hand = [s * 0.0085 * pace * run * want.sway, (-down * 0.0085 * pace * run + Math.sin(this.air - 0.5) * lerp(0.0025, 0.008, this.spent) * want.breath + this.dip * 0.16) * want.sway, c * s * 0.012 * (run - 1) * want.sway];
  }
}

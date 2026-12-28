/**
 * Your own body, moved here at once and only corrected by the server. The page walks it by the
 * server's own rule (speed gained at one fixed rate towards what the keys ask, stopped by the same
 * walls), and every picture that arrives says where the server had it at a known moment of this
 * page's clock. The difference is let in over a fifth of a second. So a stall on the line shows as
 * nothing at all, and a real correction (a shove, something the page couldn't know) as a glide.
 * The server alone says where you are: this is only the picture.
 */
import { TUNING as C, clamp } from "../shared/sunbound.ts";
/** How long a difference takes to be let in (s), and how large one is a jump instead (m). */
const EASE = 0.16, JUMP = 1.9;
export type Told = { /** Where the server has this body. */ x: number; z: number; /** That moment on this page's clock, ms: when the keys it answers to were pressed. */ t: number };
export class Steps {
  /** Metres a second. */
  private v = [0, 0];
  /** Where it is shown. */
  private at: [number, number] = [0, 0];
  /** How far it has walked by itself, and when: to know what the server's picture has not seen yet. */
  private way = [0, 0];
  private past: { t: number; x: number; z: number }[] = [];
  private weight = 0;
  private lag = -1;
  readonly out: [number, number] = [0, 0];
  clear() {
    this.past.length = 0;
    this.v = [0, 0];
    this.weight = 0;
  }
  /** The line's usual delay, evened out: it wobbles from message to message, and the picture must not. */
  even(lag: number, dt: number) {
    return (this.lag = this.lag < 0 ? lag : this.lag + (clamp(lag, 0, 400) - this.lag) * (1 - Math.exp(-dt / 1.5)));
  }
  private walked(t: number) {
    const h = this.past;
    let i = h.length - 1;
    while (i > 0 && h[i - 1].t > t) i--;
    if (i <= 0) return h[0];
    const k = clamp((t - h[i - 1].t) / Math.max(0.01, h[i].t - h[i - 1].t), 0, 1);
    return { x: h[i - 1].x + (h[i].x - h[i - 1].x) * k, z: h[i - 1].z + (h[i].z - h[i - 1].z) * k };
  }
  /**
   * now in ms, dt in seconds; `want` in metres a second; `base`: where it would be shown from the
   * server's pictures alone; `plain`: walking and nothing else; `pass`: the way through walls and
   * people, from one spot towards another. Gives where to show it.
   */
  step(now: number, dt: number, want: readonly [number, number], told: Told, base: readonly [number, number], plain: boolean, pass: (from: { x: number; z: number }, to: { x: number; z: number }) => { x: number; z: number }) {
    const ex = want[0] - this.v[0],
      ez = want[1] - this.v[1],
      e = Math.hypot(ex, ez),
      a = e > C.accel * dt ? (C.accel * dt) / e : 1;
    this.v[0] += ex * a;
    this.v[1] += ez * a;
    if (this.weight < 0.01) (this.at[0] = base[0]), (this.at[1] = base[1]);
    // Its own step first, as far as there is room.
    const to = pass({ x: this.at[0], z: this.at[1] }, { x: this.at[0] + this.v[0] * dt, z: this.at[1] + this.v[1] * dt });
    this.way[0] += to.x - this.at[0];
    this.way[1] += to.z - this.at[1];
    this.at = [to.x, to.z];
    this.past.push({ t: now, x: this.way[0], z: this.way[1] });
    while (this.past.length > 2 && this.past[1].t < now - 900) this.past.shift();
    // Then what the server knows, brought up to now by what it hasn't seen.
    const then = this.walked(told.t),
      dx = told.x + this.way[0] - then.x - this.at[0],
      dz = told.z + this.way[1] - then.z - this.at[1],
      off = Math.hypot(dx, dz),
      k = off > JUMP ? 1 : 1 - Math.exp(-dt / EASE);
    if (off > 1e-6) {
      const by = pass({ x: this.at[0], z: this.at[1] }, { x: this.at[0] + dx * k, z: this.at[1] + dz * k });
      this.at = k === 1 ? [this.at[0] + dx, this.at[1] + dz] : [by.x, by.z];
    }
    this.weight += ((plain ? 1 : 0) - this.weight) * (1 - Math.exp(-dt / (plain ? 0.1 : 0.05)));
    // A dodge, a shove, a ride: the server's own pictures.
    if (!plain && this.weight < 0.02) this.weight = 0;
    this.out[0] = base[0] + (this.at[0] - base[0]) * this.weight;
    this.out[1] = base[1] + (this.at[1] - base[1]) * this.weight;
    return this.out;
  }
}

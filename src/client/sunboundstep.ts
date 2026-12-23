/**
 * Your own steps, shown before the server has answered. The page walks a second body by the same
 * rule as the server's (speed gained at one fixed rate towards what the keys ask). What it has walked
 * since the newest answered message is added to the place the server gives. Both walk the same way,
 * so nothing has to be corrected in the open, and standing still it is exactly nothing. The server
 * alone says where you are: this is only the picture.
 */
import { TUNING as C, clamp } from "../shared/sunbound.ts";
export class Steps {
  private v = [0, 0];
  private p = [0, 0];
  private past: { t: number; x: number; z: number }[] = [];
  private free = 1;
  private weight = 0;
  private lag = -1;
  readonly out: [number, number] = [0, 0];
  clear() {
    this.past.length = 0;
    this.v = [0, 0];
    this.weight = 0;
    this.free = 1;
    this.out[0] = this.out[1] = 0;
  }
  /**
   * now in ms, dt in seconds; `want` in metres a second; `lag`: ms between a key and the place that
   * shows it. `moved`: how fast the server has really been letting this body go. `plain`: walking and nothing else.
   */
  step(now: number, dt: number, want: readonly [number, number], lag: number, moved: number, plain: boolean) {
    const ex = want[0] - this.v[0],
      ez = want[1] - this.v[1],
      e = Math.hypot(ex, ez),
      a = e > C.accel * dt ? (C.accel * dt) / e : 1;
    this.v[0] += ex * a;
    this.v[1] += ez * a;
    this.p[0] += this.v[0] * dt;
    this.p[1] += this.v[1] * dt;
    this.past.push({ t: now, x: this.p[0], z: this.p[1] });
    // The line's delay wobbles from message to message; the picture must not.
    this.lag = this.lag < 0 ? lag : this.lag + (lag - this.lag) * (1 - Math.exp(-dt / 0.8));
    lag = clamp(this.lag, 0, 220);
    while (this.past.length > 2 && this.past[1].t <= now - lag - 60) this.past.shift();
    const at = (t: number) => {
      const h = this.past;
      let i = h.length - 1;
      while (i > 0 && h[i - 1].t > t) i--;
      if (!i) return h[0];
      const k = clamp((t - h[i - 1].t) / Math.max(0.01, h[i].t - h[i - 1].t), 0, 1);
      return { x: h[i - 1].x + (h[i].x - h[i - 1].x) * k, z: h[i - 1].z + (h[i].z - h[i - 1].z) * k };
    };
    const then = at(now - lag),
      before = at(now - lag - 50),
      meant = Math.hypot(then.x - before.x, then.z - before.z) / 0.05;
    // Against a wall the server holds the body where it is: then so does the picture.
    const free = meant > 1.2 ? clamp((moved / meant - 0.35) / 0.4, 0, 1) : 1;
    this.free += (free - this.free) * (1 - Math.exp(-dt / 0.05));
    this.weight += ((plain ? 1 : 0) - this.weight) * (1 - Math.exp(-dt / (plain ? 0.12 : 0.05)));
    let k = this.free * this.weight;
    const x = this.p[0] - then.x,
      z = this.p[1] - then.z,
      l = Math.hypot(x, z);
    if (l > 0.7) k *= 0.7 / l;
    this.out[0] = x * k;
    this.out[1] = z * k;
    return this.out;
  }
}

/**
 * Server-clock playback for snapshot streams (the approach Sky Aces and Sky Glide use).
 *
 * Snapshots reach the browser unevenly: on the live site, through the tunnel, they arrive up to
 * ~90 ms off their 30 Hz schedule and sometimes in bunches. Placing things by arrival time makes
 * them stutter. Each snapshot carries the server's own time, so this keeps a short history and
 * plays it back on the server's clock, a little behind real time (a jitter buffer that grows
 * when arrivals get uneven and shrinks when they are steady). Between two snapshots a scene
 * interpolates; past the newest one it may extrapolate briefly.
 */
export type Bracket<S> = {
  /** Snapshot at or before the render time. */
  a: S;
  /** Snapshot after the render time (the same as `a` when past the newest one). */
  b: S;
  /** 0..1 from a to b. */
  k: number;
  /** Seconds past `a` when there is no later snapshot (0 when interpolating), capped. */
  ahead: number;
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * The same clock with an even beat. The base above steps a few ms whenever a quicker snapshot than any
 * before arrives, which at speed is seen as a twitch: here what is shown leans towards it instead.
 */
export const lean = (shown: number, want: number, gap: number) => {
  const next = shown + gap,
    off = want - next;
  return Math.abs(off) > 250 ? want : next + off * (1 - Math.exp(-gap / 400));
};
export class SnapClock<S> {
  snaps: { s: S; st: number; at: number }[] = [];
  /** Arrival (performance.now) minus server time, at its smallest: the least-delayed snapshot. */
  offset: number | null = null;
  /** Typical lateness beyond the least-delayed snapshot, ms. */
  jitter = 8;
  /** Playback delay in use, ms (eases toward what the jitter needs). */
  delay = 30;
  keep: number;
  maxDelay: number;
  /** How much of the worst lateness is still remembered after each snapshot: nearer 1 for a line that stalls every few seconds. */
  fade: number;
  constructor(keep = 8, maxDelay = 90, fade = 0.985) {
    this.keep = keep;
    this.maxDelay = maxDelay;
    this.fade = fade;
  }
  /** Add a snapshot. Without a server time (previews, tests) it is timed by its arrival. */
  push(s: S, serverTime?: number) {
    const at = performance.now();
    const st = typeof serverTime === "number" && Number.isFinite(serverTime) ? serverTime : null;
    if (st === null) {
      this.offset = 0;
      this.jitter = 0;
      this.snaps.push({ s, st: at, at });
    } else {
      const o = at - st;
      // A much later offset than before means the clocks changed (server restart): start again.
      if (this.offset === null || o < this.offset || o - this.offset > 1500) this.offset = o;
      else this.offset += (o - this.offset) * 0.002;
      // Recent worst lateness, fading over a few seconds: an average undersized the buffer when
      // a few packets in ten came 60–90 ms late (as through the tunnel), so playback kept
      // running out of snapshots, freezing, then jumping.
      this.jitter = Math.max(this.jitter * this.fade, o - this.offset);
      const prev = this.snaps[this.snaps.length - 1];
      if (prev && st <= prev.st) {
        // A restarted server starts its clock again; anything else older is a late duplicate
        // (an action's reply crossing the stream): the newer snapshot already covers it.
        if (prev.st - st < 2000) return;
        this.snaps.length = 0;
      }
      this.snaps.push({ s, st, at });
    }
    while (this.snaps.length > this.keep) this.snaps.shift();
  }
  get latest(): S | null {
    return this.snaps.length ? this.snaps[this.snaps.length - 1].s : null;
  }
  /** Render time on the server clock for this frame (call once per frame with the frame's dt in s). */
  time(now: number, dt: number) {
    const want = clamp(this.jitter + 12, 0, this.maxDelay);
    this.delay += (want - this.delay) * (1 - Math.exp(-dt / 0.5));
    return now - (this.offset ?? 0) - this.delay;
  }
  /**
   * Seconds from the newest snapshot to "now" on the server's clock, for drawing the present
   * (no buffer delay). Unlike timing by arrival, a snapshot that arrived late in a bunch still
   * gets the right age, so extrapolating from it doesn't jump.
   */
  presentAhead(now: number, max = 0.25) {
    const last = this.snaps[this.snaps.length - 1];
    return last ? this.aheadOf(last.st, now, max) : 0;
  }
  /** Server time of the newest snapshot. */
  get latestSt() {
    return this.snaps.length ? this.snaps[this.snaps.length - 1].st : 0;
  }
  /** Seconds from server time `st` to "now" on the server's clock (see presentAhead). */
  aheadOf(st: number, now: number, max = 0.25) {
    return clamp((now - (this.offset ?? 0) - st) / 1000, 0, max);
  }
  /** The two snapshots around server time T, and how far between them T is. */
  bracket(T: number, maxAhead = 0.15): Bracket<S> | null {
    const n = this.snaps.length;
    if (!n) return null;
    const last = this.snaps[n - 1];
    if (T >= last.st) return { a: last.s, b: last.s, k: 0, ahead: clamp((T - last.st) / 1000, 0, maxAhead) };
    for (let i = n - 1; i > 0; i--) {
      const a = this.snaps[i - 1],
        b = this.snaps[i];
      if (a.st <= T) return { a: a.s, b: b.s, k: clamp((T - a.st) / Math.max(1, b.st - a.st), 0, 1), ahead: 0 };
    }
    return { a: this.snaps[0].s, b: this.snaps[0].s, k: 0, ahead: 0 };
  }
}

/**
 * Measuring SUNBOUND: how long the graphics card worked, how even the frames are, how old the
 * phone's movement is. Every number shown comes from a measurement; what can't be measured in
 * this browser says so.
 */
type TimerExt = { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number };
/** The card's own stopwatch, where the browser offers one. Answers arrive a few frames later. */
export class GpuTimer {
  /** Smoothed milliseconds, or null while unknown. */
  ms: number | null = null;
  /** The newest single answer. */
  last: number | null = null;
  /** Time every frame, not one in four. */
  every = false;
  private gl: WebGL2RenderingContext;
  private ext: TimerExt | null;
  private free: WebGLQuery[] = [];
  private waiting: WebGLQuery[] = [];
  private on = false;
  private n = 0;
  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.ext = gl.getExtension("EXT_disjoint_timer_query_webgl2") as TimerExt | null;
  }
  get able() {
    return !!this.ext;
  }
  begin() {
    const { gl, ext } = this;
    if (!ext) return;
    this.read();
    if ((!this.every && ++this.n % 4) || this.waiting.length > 5) return;
    const q = this.free.pop() ?? gl.createQuery();
    if (!q) return;
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    this.waiting.push(q);
    this.on = true;
  }
  end() {
    if (!this.on) return;
    this.on = false;
    this.gl.endQuery(this.ext!.TIME_ELAPSED_EXT);
  }
  private read() {
    const { gl, ext } = this,
      q = this.waiting[0];
    if (!q || !ext || !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return;
    this.waiting.shift();
    this.free.push(q);
    // The card was busy elsewhere or changed speed: that answer means nothing.
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) return;
    const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
    if (!(ms >= 0 && ms < 1000)) return;
    this.last = ms;
    this.ms = this.ms === null ? ms : this.ms + (ms - this.ms) * 0.15;
  }
}
/** What the last ten seconds were like, from the gaps between pictures (ms). */
export function pace(gaps: readonly number[]) {
  let sum = 0,
    from = gaps.length;
  while (from > 0 && sum < 10000) sum += gaps[--from];
  const s = gaps.slice(from).sort((a, b) => b - a),
    n = s.length;
  if (!n) return { average: 0, low: 0, worst: 0, frames: 0 };
  // 1% low: the average speed of the slowest hundredth of the frames.
  const k = Math.max(1, Math.round(n / 100));
  return { average: (n * 1000) / sum, low: 1000 / (s.slice(0, k).reduce((a, b) => a + b, 0) / k), worst: s[0], frames: n };
}
export type Reading = {
  times: readonly number[]; gap: number; cpu: number; gpu: number | null; gpuAble: boolean; calls: number; tris: number; motes: number; foes: number; w: number; h: number; share: number; look: string; level: number; why: string;
  ping: number; jitter: number; buffer: number; road: string; stream: string; lag: number; hz: number; age: number | null; phone: string; tip: number; missed: number; heap: number | null;
};
const ms = (v: number) => v.toFixed(1) + " ms";
/** The performance display's text. A thing that hasn't been measured is said to be, never guessed. */
export function report(r: Reading): string {
  const p = pace(r.times);
  return [
    `FPS          ${(1000 / Math.max(0.1, r.gap)).toFixed(0)} now   ${p.average.toFixed(0)} average   ${p.low.toFixed(0)} 1% low`,
    `Frame        ${ms(r.gap)}   worst ${ms(p.worst)} in ${p.frames} frames`,
    `Page's work  ${ms(r.cpu)}`,
    `Graphics     ${r.gpu !== null ? ms(r.gpu) : r.gpuAble ? "measuring" : "this browser doesn't tell"}`,
    `World draws  ${r.calls}   triangles ${r.tris >= 1e6 ? (r.tris / 1e6).toFixed(2) + " M" : Math.round(r.tris / 1000) + " k"}`,
    `Particles    ${r.motes}   enemies ${r.foes}`,
    `Picture      ${r.w}×${r.h}   ${Math.round(r.share * 100)}%   ${r.look}${r.level ? ", eased " + r.level + " of 8" : ""}`,
    ...(r.why ? [`             ${r.why}`] : []),
    `Server       ${r.ping ? ms(r.ping) + " there and back   ± " + ms(r.jitter) : "not measured yet"}   ${r.road}`,
    `World        ${r.stream}   shown ${ms(r.buffer)} late to stay even`,
    `Katana       ${r.phone === "none" ? "no phone" : r.phone + (r.lag ? "   " + r.lag + " ms there and back" : "") + (r.hz ? "   " + r.hz + " readings a second" : "   no motion") + (r.age !== null ? "   newest " + r.age.toFixed(0) + " ms ago" : "") + "   tip " + r.tip.toFixed(1) + " rad/s"}`,
    ...(r.heap !== null ? [`Memory       ${r.heap.toFixed(0)} MB of scripts` + (r.missed ? `   ${r.missed} models built late` : "")] : r.missed ? [`Models built late: ${r.missed}`] : []),
  ].join("\n");
}

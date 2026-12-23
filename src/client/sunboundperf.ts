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

/**
 * Filling the screen. Real fullscreen where the browser has it; elsewhere the page itself fills the
 * window edge to edge. Going in or out only changes the window: nothing in the game, the room or
 * the phones' lines hears of it.
 */
type Old = { webkitRequestFullscreen?: () => Promise<void> | void; webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void };
export class Screen {
  /** The player likes it filled: asked for again at the next click that starts or resumes play. */
  wanted: boolean;
  onChange: (full: boolean) => void = () => {};
  /** When this page last asked, so the mouse let go by the change isn't taken for a pause. */
  turnedAt = -1e9;
  private keep: (wanted: boolean) => void;
  constructor(wanted: boolean, keep: (wanted: boolean) => void) {
    this.wanted = wanted;
    this.keep = keep;
    for (const e of ["fullscreenchange", "webkitfullscreenchange"]) document.addEventListener(e, () => this.onChange(this.on));
  }
  /** Can this browser give a page the whole screen? */
  get able() {
    const d = document.documentElement as HTMLElement & Old;
    return !!(document.fullscreenEnabled || d.webkitRequestFullscreen);
  }
  get on() {
    return !!(document.fullscreenElement ?? (document as Document & Old).webkitFullscreenElement);
  }
  /** Straight from a click or a key: browsers refuse anything later. Never throws. */
  async enter() {
    if (this.on || !this.able) return this.on;
    this.turnedAt = performance.now();
    const d = document.documentElement as HTMLElement & Old;
    try {
      await (d.requestFullscreen ? d.requestFullscreen({ navigationUI: "hide" }) : d.webkitRequestFullscreen!());
    } catch {
      /* refused: the page goes on filling the window */
    }
    return this.on;
  }
  async leave() {
    if (!this.on) return;
    this.turnedAt = performance.now();
    try {
      await (document.exitFullscreen ? document.exitFullscreen() : (document as Document & Old).webkitExitFullscreen!());
    } catch {
      /* already out */
    }
  }
  /** The button and the key: in or out, and remembered. */
  async toggle() {
    this.want(!this.on);
    await (this.wanted ? this.enter() : this.leave());
  }
  want(on: boolean) {
    this.wanted = on;
    this.keep(on);
  }
}

/**
 * How much SUNBOUND draws: five presets, each part adjustable on its own, and Auto Optimize, which
 * gives up a little at a time while frames run long and gets it back once there is room. No DOM.
 * Nothing here changes the game itself: enemies, collisions and timing are the server's.
 */
export type Gfx = {
  /** Share of the display's own pixels, and the most pixels ever drawn. */
  scale: number;
  most: number;
  /** The most pixels the finished picture ever has, whatever size the world was drawn at. */
  glass: number;
  /** Ripples, pebbles, grains, the pattern of stone and plate: 0 plain, 1 near only, 2 all. */
  surface: 0 | 1 | 2;
  /** 0 none, 1 one small map, 2 two suns small, 3 full, 4 the finest. */
  shadow: 0 | 1 | 2 | 3 | 4;
  /** How far things are drawn, against what they were designed for. */
  draw: number;
  /** How much sand is thrown up, and how many particles may be in the air. */
  sand: number;
  motes: number;
  /** Fineness of the dunes near the feet, and small stones and scrub. */
  detail: 0 | 1 | 2 | 3;
  /** What metal and glass show of the sky: 0 a plain tint, 1 the sky, 2 the sky with its storm and suns. */
  reflect: 0 | 1 | 2;
  aa: boolean;
  /** Darkening in corners and where things meet the ground. */
  ao: boolean;
  bloom: 0 | 1 | 2;
  /** Heat over far sand, sand running on the wind. */
  air: 0 | 1 | 2;
  cloth: 0 | 1 | 2;
  /** Far-off people: 0 move at a lower rate from 25 m, 1 from 60 m, 2 always every frame. */
  people: 0 | 1 | 2;
  /** Wakes, dust and tracks of sled and creature. */
  vehicle: number;
};
export type Preset = "performance" | "low" | "medium" | "high" | "ultra";
export const PRESET_NAME: Record<Preset, string> = { performance: "Performance", low: "Low", medium: "Medium", high: "High", ultra: "Ultra" };
export const PRESETS: Record<Preset, Gfx> = {
  performance: { scale: 0.67, most: 1.1e6, glass: 2.1e6, surface: 1, shadow: 1, draw: 0.6, sand: 0.35, motes: 380, detail: 0, reflect: 0, aa: true, ao: false, bloom: 1, air: 0, cloth: 0, people: 0, vehicle: 0.4 },
  low: { scale: 0.75, most: 1.5e6, glass: 3.1e6, surface: 1, shadow: 2, draw: 0.75, sand: 0.5, motes: 650, detail: 1, reflect: 0, aa: true, ao: false, bloom: 1, air: 1, cloth: 1, people: 0, vehicle: 0.6 },
  medium: { scale: 0.85, most: 2.4e6, glass: 5e6, surface: 2, shadow: 2, draw: 0.9, sand: 0.8, motes: 1200, detail: 2, reflect: 1, aa: true, ao: false, bloom: 2, air: 1, cloth: 2, people: 1, vehicle: 0.8 },
  high: { scale: 1, most: 5.6e6, glass: 8.4e6, surface: 2, shadow: 3, draw: 1, sand: 1, motes: 2500, detail: 3, reflect: 2, aa: true, ao: false, bloom: 2, air: 2, cloth: 2, people: 2, vehicle: 1 },
  ultra: { scale: 1, most: 9e6, glass: 1.5e7, surface: 2, shadow: 4, draw: 1.35, sand: 1.25, motes: 3600, detail: 3, reflect: 2, aa: true, ao: true, bloom: 2, air: 2, cloth: 2, people: 2, vehicle: 1.25 },
};
export const isPreset = (v: unknown): v is Preset => typeof v === "string" && Object.hasOwn(PRESETS, v);
/** A stored or chosen override, made safe: unknown keys and wrong types are dropped. */
export function cleanOver(o: unknown): Partial<Gfx> {
  const out: Record<string, unknown> = {},
    a = (o && typeof o === "object" ? o : {}) as Record<string, unknown>;
  const range: Partial<Record<keyof Gfx, [number, number]>> = { scale: [0.4, 1], surface: [0, 2], shadow: [0, 4], draw: [0.4, 1.6], sand: [0.2, 1.5], motes: [200, 3600], detail: [0, 3], reflect: [0, 2], bloom: [0, 2], air: [0, 2], cloth: [0, 2], people: [0, 2], vehicle: [0, 1.5] };
  for (const [k, [lo, hi]] of Object.entries(range)) if (typeof a[k] === "number" && Number.isFinite(a[k]) && (a[k] as number) >= lo && (a[k] as number) <= hi) out[k] = a[k];
  for (const k of ["aa", "ao"]) if (typeof a[k] === "boolean") out[k] = a[k];
  return out as Partial<Gfx>;
}
export const LEVELS_OF_RELIEF = 8;
/**
 * The chosen look with `n` steps given up, cheapest to miss first: far dust, then shadow
 * sharpness, then a little resolution, and only then things the eye rests on.
 */
export function relieve(g: Gfx, n: number, resolution = true): Gfx {
  const o = { ...g },
    low = <K extends "shadow" | "reflect" | "air" | "surface" | "detail" | "cloth" | "people" | "bloom">(k: K, to: number) => void (o[k] = Math.min(o[k], to) as Gfx[K]);
  if (n >= 1) (o.motes = Math.min(o.motes, Math.max(260, g.motes * 0.6))), (o.sand = g.sand * 0.75), (o.ao = false), low("people", 1);
  if (n >= 2) low("shadow", 2), low("air", 1);
  if (n >= 4) low("reflect", 1), (o.draw = g.draw * 0.85), low("people", 0), (o.vehicle = g.vehicle * 0.7);
  if (n >= 6) low("detail", 1), low("cloth", 1), (o.motes = Math.min(o.motes, Math.max(220, g.motes * 0.35))), (o.sand = g.sand * 0.5), low("reflect", 0), low("air", 0);
  if (n >= 8) low("shadow", 1), low("surface", 1), low("bloom", 1), low("detail", 0), (o.draw = g.draw * 0.7);
  if (resolution) o.scale = g.scale * (n >= 8 ? 0.56 : n >= 7 ? 0.66 : n >= 5 ? 0.76 : n >= 3 ? 0.87 : 1);
  return o;
}
/** Canvas pixels for a view of `w`×`h` CSS pixels. Whole steps of 8, so small window changes don't reallocate. */
export function pixels(g: Gfx, w: number, h: number, dpr: number): [number, number] {
  const k = Math.min(g.scale * dpr, Math.sqrt(g.most / Math.max(1, w * h)));
  return [Math.max(8, Math.round((w * k) / 8) * 8), Math.max(8, Math.round((h * k) / 8) * 8)];
}
/**
 * The canvas's own size: the display's, up to what a look allows. The world is drawn at `pixels` and
 * gathered over several frames into this, so what is on the glass is always the glass's own pixels.
 */
export function canvasPixels(g: Gfx, w: number, h: number, dpr: number): [number, number] {
  if (!g.aa) return pixels(g, w, h, dpr);
  const own = pixels(g, w, h, dpr), k = Math.min(dpr, Math.sqrt(g.glass / Math.max(1, w * h)));
  return [Math.max(own[0], Math.round((w * k) / 8) * 8), Math.max(own[1], Math.round((h * k) / 8) * 8)];
}
/** Below this share of its time, neither the card nor the page is what makes a picture late. */
const IDLE = 0.55;
/** Shares of the picture's size it may be drawn at while the card is short of time. */
export const SHARES = [1, 0.92, 0.84, 0.76, 0.69, 0.62, 0.56] as const;
/**
 * The quick half of Auto Optimize: within a few frames of the card running short, the world is drawn
 * a little smaller and enlarged, and grows back when there is room. It costs nothing to change,
 * and in a storm of explosions it is what keeps the beat. The slow half is the Governor.
 */
export class Flex {
  private at = 0;
  private costs: number[] = [];
  private seen: number | null = null;
  private late = 0;
  private calm = 0;
  private rest = 30;
  private patience = 1.6;
  private since = 1e9;
  /** How far down it goes while there is still detail to give up instead: below this a picture is plainly soft. */
  static readonly SHARP = SHARES.indexOf(0.76);
  get share() {
    return SHARES[this.at];
  }
  /** One frame: the time since the last, what the card needed for its newest measured one (ms, or null), and what it may need. */
  frame(gap: number, gpu: number | null, want: number, least = SHARES.length - 1): number {
    if (gap > 250) return this.share;
    const dt = gap / 1000;
    this.since += dt;
    if (gpu !== null && gpu !== this.seen) this.costs.push((this.seen = gpu)), this.costs.length > 5 && this.costs.shift();
    // The middle one of the newest five: one long answer means nothing.
    const c = this.costs.length ? [...this.costs].sort((a, b) => a - b)[this.costs.length >> 1] : null;
    // Late, and the card had half its time to spare: something else was slow, and a softer picture would not help.
    this.late = Math.max(0, this.late + (gap > want * 1.4 && !(c !== null && c < want * IDLE) ? 1 : -0.16));
    if (this.rest > 0) return this.rest--, this.share;
    // Late pictures decide, not the card's own word: with time to spare it runs slower and says it was busy.
    if (this.late >= 2.4 && this.at < least) {
      this.set(Math.min(least, this.at + (c !== null && c > want * 1.25 ? 2 : 1)));
      // Only just enlarged: that was too soon, so be slower about it next time.
      this.patience = this.since < 6 ? Math.min(30, this.patience * 2) : Math.max(1.6, this.patience * 0.8);
      return this.share;
    }
    if (!this.at) return 1;
    const next = c === null ? 0 : c * Flex.less(SHARES[this.at - 1]) / Flex.less(this.share);
    this.calm = this.late < 0.5 ? this.calm + dt : 0;
    // For the same reason it is tried now and then even when the card says it would not fit.
    if (this.calm > (c === null || next > want * 0.94 ? 5 : 1) * this.patience) this.set(this.at - 1), (this.since = 0);
    return this.share;
  }
  private set(at: number) {
    this.at = Math.max(0, Math.min(SHARES.length - 1, at));
    this.costs = [];
    this.late = this.calm = 0;
    // The card's own times arrive some frames late.
    this.rest = 14;
  }
  /** What a frame costs at a share of the size, against the whole: shadows and shapes cost the same at any size. */
  static less(share: number) {
    return 0.42 + 0.58 * share * share;
  }
  reset() {
    this.at = this.late = this.calm = 0;
    this.costs = [];
    this.seen = null;
    this.rest = 30;
    this.patience = 1.6;
    this.since = 1e9;
  }
}
const RATES = [30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 240];
/** Which refresh rate a display has, from the shortest usual gap between its frames. */
export function rateOf(gap: number) {
  const f = 1000 / gap;
  return RATES.reduce((a, b) => (Math.abs(b - f) < Math.abs(a - f) ? b : a));
}
/**
 * Auto Optimize and frame pacing. It is told how long each frame took and decides, slowly, how
 * much relief is needed. It never answers one bad frame: a hitch is not a slow computer.
 */
export class Governor {
  /** Steps of relief in force, 0 for none. */
  level = 0;
  /** A fast display's every refresh is asked for only while there is plainly room for it. */
  swift = false;
  /**
   * Refreshes to a picture. A fast display is given an even 60 or so with everything sharp, rather
   * than twice the pictures at a quarter of the size.
   */
  get pace(): number {
    const n = this.auto && !this.limit && this.rate >= 100 ? Math.round(this.rate / 60) : 1;
    return this.swift ? Math.max(1, n >> 1) : n;
  }
  auto = true;
  /** The picture's size is looked after by Flex: the steps that only change it are passed over. */
  quick = false;
  /** Frames a second asked for, 0 for as many as the display shows. */
  limit = 0;
  rate = 60;
  /** Why it last changed, for the performance display. */
  why = "";
  private gaps: number[] = [];
  private slot = 0;
  private bad = 0;
  private good = 0;
  private fast = 0;
  private wait = 12;
  private raised = -1e9;
  private t = 0;
  /** Is this refresh one to draw on? Keeps an even beat instead of drawing whenever time is up. */
  due(now: number): boolean {
    const want = this.want();
    if (now - this.slot < want - 500 / this.rate) return false;
    const late = now - this.slot - want;
    this.slot = late > 0 && late < want ? this.slot + want : now;
    return true;
  }
  /** Milliseconds one frame may take. */
  want() {
    // Whole refreshes only: 60 on a 144 Hz display is an even 48, not a mix that stutters.
    return (1000 / this.rate) * Math.max(this.pace, this.limit ? Math.ceil(this.rate / this.limit - 0.06) : 1);
  }
  /** The display's own beat, seen at every refresh whether or not a frame was drawn. */
  beat(gap: number) {
    if (gap < 3 || gap > 60) return;
    this.gaps.push(gap);
    if (this.gaps.length < 90) return;
    const s = this.gaps.sort((a, b) => a - b);
    // The shortest tenth: long frames can hide the display's rate, short ones can't fake it.
    const r = rateOf(s[Math.floor(s.length * 0.1)]);
    if (r > this.rate || s[Math.floor(s.length * 0.5)] < 1100 / r) this.rate = r;
    this.gaps = [];
  }
  /**
   * One frame drawn: the time since the last (ms) and, where it can be measured, how long the
   * page and the graphics card worked on it. Returns true when the level or the pace changed.
   */
  frame(gap: number, cpu: number, gpu: number | null, share = 1): boolean {
    if (!this.auto || gap > 250) return false;
    const dt = gap / 1000,
      want = this.want();
    this.t += dt;
    const late = gap > want * 1.35 && !(gpu !== null && Math.max(cpu, gpu) < want * IDLE),
      // What it would come to at the full size: detail comes back only when that fits.
      work = gpu === null ? null : Math.max(cpu, gpu / Flex.less(share));
    // Drawn much smaller for seconds on end: then some detail is the better thing to give up.
    this.bad = Math.max(0, this.bad + (late ? 1 : share < 0.8 ? 0.05 : -0.12));
    // Room to spare: known when the card's time is known, otherwise only that nothing is late.
    this.good = late || share < 0.99 || (work !== null && work > want * 0.8) ? Math.max(0, this.good - dt * 3) : this.good + dt;
    if (this.bad > 14) return this.ease();
    if (this.good > this.wait && this.level > 0) return this.restore();
    // Every refresh, then: only when the whole of it, everything on, would fit with room to spare.
    this.fast = !this.swift && this.pace > 1 && !this.level && !late && share >= 0.99 && work !== null && work < (1000 / this.rate) * Math.max(1, this.pace >> 1) * 0.7 ? this.fast + dt : 0;
    if (this.fast > this.wait) return (this.fast = this.bad = 0), (this.raised = this.t), (this.swift = true), (this.why = "room for more pictures a second"), true;
    return false;
  }
  private ease() {
    this.bad = this.good = 0;
    // Slow again soon after getting something back: wait longer before the next try.
    if (this.t - this.raised < 20) this.wait = Math.min(240, this.wait * 2);
    this.raised = -1e9;
    if (this.swift) {
      this.swift = false;
      this.why = "fewer refreshes: steadier than missing some";
      return true;
    }
    if (this.level >= LEVELS_OF_RELIEF) return false;
    this.level++;
    if (this.quick && [3, 5, 7].includes(this.level)) this.level++;
    this.why = "eased to keep the pace";
    return true;
  }
  private restore() {
    this.good = 0;
    this.raised = this.t;
    this.level -= this.quick && [4, 6, 8].includes(this.level) ? 2 : 1;
    this.why = "detail given back";
    return true;
  }
  /** Start again: a new preset, a new screen size. */
  reset() {
    this.level = this.bad = this.good = 0;
    this.swift = false;
    this.fast = 0;
    this.wait = 12;
    this.raised = -1e9;
    this.why = "";
  }
}

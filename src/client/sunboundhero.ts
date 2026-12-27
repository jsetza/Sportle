/**
 * SUNBOUND, Reenacted: four moments worth being seen in. Going under the fire on one knee, a blade
 * held low while a machine slides to rest behind you, two shoulders under one frame, and walking
 * away. All of it is only how a body stands and where the hands are: nothing here moves anybody,
 * protects anybody or takes the controls, and anything the player does ends it.
 */
import { clamp, lerp, qmul, smooth, type Q4, type SunView, type V3 } from "../shared/sunbound.ts";
import { BASIN, SLED, handleAt, isSpire } from "../shared/sunboundspire.ts";
import { SHORE } from "../shared/sunboundshore.ts";
import { rx, rz, type Body } from "./sunboundpose.ts";

/** How long the blade is held after it (s), and how long the slide lasts at most. */
export const HERO = { hold: 0.35, slide: 0.85, bar: 1.06 } as const;
type P = Readonly<Record<string, number>>;
export type Deed = {
  /** Under the fire: 0..1 of the way down, and how far through it. */
  slide: number; at: number;
  /** The blade kept low. */
  low: number;
  /** Hands on the bar, which of the two places, how hard it is being leant on, and whether it is stuck. */
  grip: number; place: number; lean: number; stuck: number;
};
const NOTHING: Deed = { slide: 0, at: 0, low: 0, grip: 0, place: 0, lean: 0, stuck: 0 };
type Who = { seat: number; busy: boolean; dodge: { f: number } | null };
/** What somebody is in the middle of, from what the server has said happened to them. */
export class Deeds {
  private lowAt = new Map<number, { deed: number; from: number }>();
  private held = new Map<number, number>();
  private last = new Map<number, Deed>();
  private leaned = new Map<number, number>();
  read(v: SunView, w: Who, dt: number): Deed {
    if (!isSpire(v.stage)) return this.last.delete(w.seat), NOTHING;
    const p = v.props as P, was = this.last.get(w.seat) ?? NOTHING;
    const slid = p["thread" + w.seat], age = slid === undefined ? 9 : v.time - slid, dodging = !!w.dodge && age >= 0 && age < HERO.slide;
    const slide = dodging ? smooth(0, 0.16, age) * (1 - smooth(0.7, 1, w.dodge!.f)) : Math.max(0, was.slide - dt * 6);
    // The hold begins when the cut is over, and is over the moment they do anything else.
    const kill = p["silent" + w.seat];
    let low = this.lowAt.get(w.seat);
    if (kill !== undefined && low?.deed !== kill && v.time - kill < 0.7 && !w.busy) this.lowAt.set(w.seat, (low = { deed: kill, from: v.time }));
    const on = low && v.time - low.from < HERO.hold && !w.busy;
    if (low && w.busy) low.from = -9;
    const place = [0, 1].find((i) => p["grip" + i] === w.seat + 1), grip = clamp((this.held.get(w.seat) ?? 0) + (place === undefined ? -dt * 7 : dt * 5), 0, 1);
    this.held.set(w.seat, grip);
    const stuck = v.stage === "spirelock" && p.stuckAt !== undefined && p.locked === undefined && v.st - p.stuckAt < 1.7 ? 1 : 0,
      hard = place === undefined ? 0 : v.stage === "spirelock" ? (p.seated ?? 0) > 0 ? 1 : 0.2 : clamp((p.sledv ?? 0) / SLED.speed, 0, 1),
      lean = lerp(this.leaned.get(w.seat) ?? 0, hard, 1 - Math.exp(-dt * 5));
    this.leaned.set(w.seat, lean);
    const d: Deed = { slide, at: clamp(age / HERO.slide, 0, 1), low: on ? Math.min(1, was.low + dt * 14) : Math.max(0, was.low - dt * 9), grip: smooth(0, 1, grip), place: place ?? was.place, lean, stuck };
    this.last.set(w.seat, d);
    return d;
  }
}
/** The count they both lean on: one long push, and again. */
export const shove = (v: SunView): number => {
  const p = v.props as P;
  if (v.stage === "spirelock" && p.stuckAt !== undefined && p.locked === undefined) { const t = v.st - p.stuckAt; return t < 1.7 ? 0.35 + 0.65 * Math.max(0, Math.sin((t / 0.57) * Math.PI)) : 1; }
  return 0.6 + 0.4 * Math.sin((p.sled ?? 0) * 3.1);
};
const mix = (a: number | undefined, b: number, w: number) => lerp(a ?? 0, b, w);
/** The same moment on a whole body, laid over however it was standing. */
export function deedBody(d: Deed, v: SunView, b: Partial<Body>): Partial<Body> {
  if (d.slide + d.low + d.grip < 0.01) return b;
  let o = b;
  if (d.grip > 0.01) {
    const w = d.grip, s = shove(v) * d.lean, y = HERO.bar;
    o = { ...o, lean: mix(o.lean, 0.32 + 0.38 * s + 0.1 * d.stuck, w), crouch: mix(o.crouch, 0.08 + 0.12 * s + 0.06 * d.stuck, w), nod: mix(o.nod, -0.2 - 0.25 * s, w), twist: 0, side: 0, stance: 0.7 + 0.3 * d.lean, pace: d.stuck ? 0 : 0.5 * d.lean, phase: (v.props.sled ?? 0) * 4.4, two: false,
      ...(w > 0.5 ? { left: [-0.18, y, -0.55] as V3, hand: { p: [0.18, y, -0.55] as V3, q: rz(Math.PI / 2) }, sheath: undefined, fore: undefined } : {}) };
  }
  if (d.slide > 0.01) {
    // One knee down, the body laid back along the slide, one hand open on the water.
    const w = d.slide;
    o = { ...o, crouch: mix(o.crouch, 0.46, w), lean: mix(o.lean, -0.34, w), nod: mix(o.nod, 0.28, w), twist: mix(o.twist, 0.35, w), stance: 1, two: w > 0.3 ? false : o.two, ...(w > 0.3 ? { left: [-0.56, 0.1, 0.05] as V3 } : {}), cape: [0.7 * w + 0.1, 1.3 * w + 0.1] };
  }
  if (d.low > 0.01) {
    const w = d.low;
    o = { ...o, crouch: mix(o.crouch, 0.2, w), lean: mix(o.lean, 0.3, w), nod: mix(o.nod, 0.32, w), twist: mix(o.twist, 0.42, w), stance: 1, two: false, left: [-0.3, 1.0, 0.18], hand: { p: [0.46, 0.92, 0.02], q: qmul(rz(-1.2), rx(-0.35)) }, cape: [0.5, 0.9] };
  }
  return o;
}
/** Through their own eyes: how far the head goes down, and what the hands do (view space, right hand held up or not). */
export function deedLook(d: Deed, v: SunView, hand: 1 | -1): { drop: number; back: number; roll: number; pitch: number; skim: V3 | null; p: V3; q: Q4; w: number } {
  const s = shove(v) * d.lean * d.grip;
  return {
    drop: 0.34 * d.slide + 0.2 * d.low + (0.1 + 0.1 * s) * d.grip,
    // Arms out straight against the bar, so that the hands are in the picture.
    back: d.grip * (0.42 - 0.12 * s), roll: 0.1 * hand * d.slide - 0.02 * hand * d.low, pitch: 0.03 * d.slide - 0.035 * s,
    // The glove, flat, reaching for the water on the open side.
    skim: d.slide > 0.05 ? [-hand * lerp(0.46, 0.38, d.at), lerp(-0.6, -0.235, d.slide), lerp(-0.46, -0.74, Math.min(1, d.at * 2))] : null,
    p: [0.16 * hand, -0.27, -0.62], q: qmul(rz(-hand * 1.75), rx(-0.42)), w: d.low,
  };
}
/** Where two hands go on the bar, in the world, and which way the bar runs. */
export function barHands(v: SunView, d: Deed): { at: V3[]; axis: V3 } {
  const p = v.props as P, h = handleAt(p.sled ?? 0, d.place, p.sledx ?? 0);
  return { at: [-0.17, 0.17].map((s) => [SHORE.x + h.x + s, BASIN.floor + HERO.bar, SHORE.z + h.z - 0.55] as V3), axis: [1, 0, 0] };
}

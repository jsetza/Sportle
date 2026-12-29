/**
 * SUNBOUND: the hero seen from outside. Which way the body faces while the camera looks somewhere
 * else, how it runs, stands, guards, cuts, is hit and falls, and which of the two ways of seeing
 * suits the moment. Pure maths and pictures only: where anybody is, what a cut reaches and when
 * it lands are the server's business, and nothing here moves, turns or protects a player.
 */
import { REST, TUNING, add, bladeFrom, clamp, lerp, mul, qaxis, slerp, smooth, sub, wrap, type Q4, type SunView, type V3 } from "../shared/sunbound.ts";
import { isGun } from "../shared/sunboundarms.ts";
import { MARKET, cartAt } from "../shared/sunboundafter.ts";
import { HAUL, roadPoint } from "../shared/sunboundplaces.ts";
import { BASIN, SLED, sledAt } from "../shared/sunboundspire.ts";
import { BOXES, POSTS, ground, height, standOf, type Box } from "../shared/sunboundworld.ts";
import type { View } from "./sunboundcine.ts";
import type { Body } from "./sunboundpose.ts";

// ——— whose eyes ———
export type Moment = { /** 0..1, a gun brought up to the eye. */ aim: number; /** No room behind them for a camera. */ tight: boolean; /** Standing over something small enough to have to look at. */ close: boolean };
/**
 * The view that serves this moment best. Their own eyes where the hands have to be exact or there
 * is nowhere to stand behind them; outside for everything the whole body does.
 */
export function bestView(v: Pick<SunView, "kit" | "props" | "ride" | "sled" | "mission">, m: Moment): Exclude<View, "auto"> {
  const r = v.mission.startsWith("r_");
  if (v.props.seat || v.kit.arm === "helion") return "first";
  // Strapped in with empty hands, or with a tool on something small.
  if (r && v.props.tool !== undefined) return "first";
  if (r && v.props.mount && v.mission === "r_drop") return "first";
  if (isGun(v.kit.arm)) return m.aim > 0.12 || v.ride || v.sled || m.tight ? "first" : "shoulder";
  if (v.ride || v.sled) return "follow";
  return m.tight || m.close ? "first" : "follow";
}
/** Bent over a table, a letter or a latch, and in no hurry: what is there is for their own eyes. */
export class Closely {
  on = false;
  private t = 0;
  step(v: Pick<SunView, "prompt" | "speed" | "foes" | "sw" | "guard" | "dodge">, me: V3, pitch: number, dt: number) {
    const p = v.prompt, near = !!p && Math.hypot(p.x - me[0], p.z - me[2]) < 2.3 && p.y < me[1] + 1.5;
    const want = near && pitch < (this.on ? -0.2 : -0.32) && v.speed < 0.5 && !v.sw && !v.guard && !v.dodge && !v.foes.some((f) => f.seen && f.s !== "dead" && Math.hypot(f.x - me[0], f.z - me[2]) < 9);
    this.t = want === this.on ? 0 : this.t + dt;
    if (this.t > (this.on ? 0.15 : 0.35)) (this.on = want), (this.t = 0);
    return this.on;
  }
}
/** Whether somebody (from the camera) hides the hero, who is `hero` from the camera: against the lens, or in the line between. */
export function inTheWay(x: number, z: number, hero: V3): boolean {
  const l = Math.hypot(hero[0], hero[2]);
  if (l < 0.5 || x * x + z * z > (l + 1) ** 2) return false;
  const along = (x * hero[0] + z * hero[2]) / l, off = Math.abs(x * hero[2] - z * hero[0]) / l;
  return x * x + z * z < 1.1 ** 2 || (along > 0 && along < l - 0.55 && off < 0.62);
}
/** Whether there is room for the camera, without changing its mind in every doorway. `free` is 0..1 of its arm. */
const CLEAR = 0.34;
const WALLS: Record<string, readonly (readonly [number, number, number, number, number, number])[]> = {
  arena: Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return [Math.sin(a) * 25.2, -Math.cos(a) * 25.2, 7.2, 5, a, 9] as const; }),
  drowned: [[0, -83.4, 60, 4, 0, 9]],
  obol: [[0, -74.9, 60, 4, 0, 9]],
};
/** The big things that roll about, as the server keeps bodies out of them. */
export function movers(v: Pick<SunView, "mission" | "stage" | "props">): Box[] {
  const P = standOf(v.mission), p = v.props;
  if (!P) return [];
  const box = (o: { x: number; z: number }, w: number, d: number, yaw: number, y0: number, y1: number): Box => ({ x: P.x + o.x, z: P.z + o.z, w, d, yaw, y0: P.gy + y0, y1: P.gy + y1 });
  const wall = WALLS[P.id]; // Seats and parapets nobody can reach, so that no body needs a solid there: a camera does.
  if (wall) return wall.map(([x, z, w, d, yaw, y1]) => box({ x, z }, w, d, yaw, -4, y1));
  if (v.mission === "r_shore" && p.sled !== undefined && v.stage !== "spirefall") return [box(sledAt(p.sled, p.sledx ?? 0), SLED.w, SLED.d, 0, BASIN.floor - 1, BASIN.floor + 2.9)];
  if (v.mission === "r_market" && v.stage !== "audit" && v.stage !== "hour") return [box({ x: 0, z: cartAt(p.cart ?? 0) }, 2, 4.4, 0, MARKET.low, MARKET.low + 2.5)];
  if (v.mission === "caravan" && p.haul !== undefined) { const o = roadPoint(p.haul); return [box(o, HAUL.r * 1.7, HAUL.half * 2, o.h, -2, 4)]; }
  return [];
}
/** An arm that ends over whatever stairs, ramp or deck rises behind them, not in it. A ledge is no stair: it stops the arm instead. */
export function overFloor(from: V3, arm: V3): V3 {
  const y = from[1] + arm[1], g = ground(from[0] + arm[0], from[2] + arm[2], y + 0.55);
  if (y >= g + 0.6) return arm;
  const foot = from[1] - 1.52, half = ground(from[0] + arm[0] / 2, from[2] + arm[2] / 2, y + 0.55);
  return g - foot < 0.7 || half - foot > 0.3 * (g - foot) ? [arm[0], g + 0.6 - from[1], arm[2]] : arm;
}
export class Elbow {
  tight = false;
  private t = 0;
  step(free: number, dt: number) {
    const other = this.tight ? free > 0.74 : free < 0.4;
    this.t = other ? this.t + dt : 0;
    if (this.t > (this.tight ? 0.7 : 0.3)) (this.tight = !this.tight), (this.t = 0);
    return this.tight;
  }
}

/** How much of the camera's arm is clear of walls, posts and dunes (0..1). */
export function roomFor(from: V3, arm: V3, gone: (id: string) => boolean, lid = 1e9, more: readonly Box[] = []): number {
  let k = arm[1] > 0.01 ? clamp((lid - from[1]) / arm[1], 0, 1) : 1;
  const l = Math.hypot(...arm), PAD = 0.28;
  for (const list of [BOXES, more]) for (const b of list) {
    const dx = from[0] - b.x, dz = from[2] - b.z, far = l + 1 + (b.w + b.d) / 2;
    if (dx > far || dx < -far || dz > far || dz < -far || (b.id && gone(b.id))) continue;
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
    const o = [dx * c + dz * s, from[1] - (b.y0 + b.y1) / 2, -dx * s + dz * c], d = [arm[0] * c + arm[2] * s, arm[1], -arm[0] * s + arm[2] * c], h = [b.w / 2, (b.y1 - b.y0) / 2, b.d / 2];
    // Whoever stands right against it keeps what room there is.
    const pad = clamp(Math.max(Math.abs(o[0]) - h[0], Math.abs(o[1]) - h[1], Math.abs(o[2]) - h[2]) - 0.02, 0.02, PAD);
    let a = -1e9, z = 1e9;
    for (let q = 0; q < 3; q++) {
      const r = h[q] + pad;
      if (Math.abs(d[q]) < 1e-6) { if (Math.abs(o[q]) > r) a = 1e9; continue; }
      const u = (-r - o[q]) / d[q], w = (r - o[q]) / d[q];
      a = Math.max(a, Math.min(u, w)), (z = Math.min(z, Math.max(u, w)));
    }
    if (a <= z && z > 0 && a < k) k = Math.max(0, a);
  }
  const flat = arm[0] ** 2 + arm[2] ** 2;
  if (flat > 1e-6) for (const p of POSTS) {
    const ox = from[0] - p.x, oz = from[2] - p.z;
    if (ox > 9 + p.r || ox < -9 - p.r) continue;
    const off = Math.hypot(ox, oz);
    if (off > l + p.r + 0.4 || (p.id && gone(p.id))) continue;
    const r = p.r + clamp(off - p.r - 0.02, 0.02, 0.25), b = ox * arm[0] + oz * arm[2], q = b * b - flat * (ox * ox + oz * oz - r * r);
    if (q < 0 || b > 0) continue;
    const t = Math.max(0, (-b - Math.sqrt(q)) / flat);
    if (t < k && from[1] + arm[1] * t < p.y1) k = t;
  }
  // Over the sand, and over any floor it does not come up through from below.
  let was = 9;
  for (let i = 1; i <= 10; i++) {
    const t = (i / 10) * k, x = from[0] + arm[0] * t, y = from[1] + arm[1] * t, z = from[2] + arm[2] * t, over = y - CLEAR - Math.max(height(x, z), ground(x, z, y - 0.3));
    if (over < 0) return Math.max(0, t - (k / 10) * clamp(over / (over - Math.max(0.01, was)), 0, 1));
    was = over;
  }
  return k;
}

// ——— the body ———
type Hold = { p: V3; q: Q4 };
const mix = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const at = (p: V3, dir: V3, edge: V3): Hold => ({ p, q: bladeFrom(dir, edge) });
/** Walking with the point low and to the side; ready, with the blade up beside the head; running, with it trailing. */
const LOW = at([0.31, 0.93, -0.08], [0.3, -0.56, -0.77], [0, -0.8, 0.5]),
  READY = at([0.27, 1.27, -0.2], [0.3, 0.93, 0.12], [-0.1, 0.05, -1]),
  TRAIL = at([0.37, 0.98, 0.1], [0.42, -0.3, 0.86], [0.2, -0.95, -0.2]);
type Cut = NonNullable<SunView["sw"]>;
const RETURN = 0.62;
/** How far round a cut has come (0..1) at `f` of the way through it: held back, let go, stopped. */
export const swept = (f: number) => smooth(0.16, 0.74, f);
/** The whole body in a cut. `f` is 0..1 through it; the blade crosses the middle where the server's does. */
export function cutBody(c: Pick<Cut, "dx" | "dy" | "k" | "s">, f: number): Partial<Body> & { hand: Hold; feet: number } {
  const e = swept(f),
    big = c.s === "heavy" || c.s === "counter" ? 1.2 : 1,
    step = smooth(0.08, 0.46, f);
  if (c.k === "thrust") {
    const back = smooth(0, 0.2, f) * (1 - smooth(0.2, 0.46, f)), out = smooth(0.2, 0.5, f);
    return { hand: at(mix([0.33, 1.16, 0.1], [0.06, 1.36, -0.74], out), [lerp(0.05, -0.03, out), 0.03, -1], [0, -1, 0]), twist: lerp(-0.75, 0.6, out), lean: 0.34 * out - 0.06 * back, crouch: 0.16 * out + 0.05 * back, nod: 0.2 * out, side: 0, two: false, left: mix([-0.3, 1.3, -0.4], [-0.42, 0.98, 0.3], out), feet: 1.25 * step };
  }
  // Straight up or down it still crosses the body a little, from the sword's own side: nobody cuts through their own hat.
  const cx = c.dx - 0.42 * Math.max(0, Math.abs(c.dy) - 1.2 * Math.abs(c.dx)), l = Math.hypot(cx, c.dy) || 1, dx = cx / l, dy = c.dy / l, down = Math.max(0, -dy), up = Math.max(0, dy),
    // Round the chest from well behind to well past; a falling cut stops before the floor.
    a = lerp(-1.72 * (1 - 0.18 * up), lerp(1.4, 0.72, down * down), e),
    b = a + lerp(-0.72 * big * (1 - 0.35 * up), lerp(0.6, 0.12, down * down), e),
    dir = (t: number): V3 => [dx * Math.sin(t), dy * Math.sin(t), -Math.cos(t)],
    edge: V3 = [dx * Math.cos(b), dy * Math.cos(b), Math.sin(b)],
    mid: V3 = [0.05 + 0.2 * Math.abs(dy) * (1 - e), 1.26 + 0.06 * up, -0.1];
  const hand: Hold = { p: add(mid, mul(dir(a), 0.47)), q: bladeFrom(dir(b), edge) };
  // Never through the legs of the one who holds it.
  hand.p[1] = Math.max(0.74, hand.p[1]);
  const upright = Math.abs(dy) > 0.8;
  return {
    hand, two: upright && !up, twist: -dx * lerp(-0.85, 0.8, e) * big, side: dx * 0.12 * (e - 0.3), lean: lerp(-0.1 * down, 0.12 + 0.26 * down, e) * big - 0.1 * up * e, crouch: (0.05 + 0.12 * step) * big, nod: 0.12 * down * e, stance: 0.8,
    ...(upright && !up ? {} : { left: mix([-0.26, 1.18, -0.36], [-0.44, 1.02, 0.16], e) }), feet: big * step,
  };
}
export type Doing = {
  /** Where they look, which way they are going (headings), how fast, and how far through their steps they are. */
  yaw: number; pitch: number; to: number; speed: number; phase: number;
  sw: Cut | null; guard: boolean; drawn: boolean; iai: number;
  dodge: SunView["dodge"];
  /** The blade as the player's own hand has it; `live` when a phone is that hand. */
  bq: Q4; bp: V3; live: boolean;
  /** Somebody to fight close by, or a gun in the hands: the body squares up to where they look. */
  square: boolean;
  /** Off the ground; hurt just now (0..1). */
  air: boolean; hurt: number;
};
const NUM = ["lean", "nod", "twist", "stance", "crouch", "side", "turn", "run", "feet"] as const;
/** One body and all it has to carry from one frame to the next. */
export class Fighter {
  /** The way the body faces, which need not be the way its owner looks. */
  h = 0;
  private begun = false;
  private last: Cut | null = null;
  private since = 9;
  private n: Record<(typeof NUM)[number], number> = { lean: 0, nod: 0, twist: 0, stance: 0.3, crouch: 0, side: 0, turn: 0, run: 0, feet: 0 };
  private hand: Hold = { p: [...LOW.p], q: LOW.q };
  private left: V3 = [-0.26, 0.98, -0.1];
  private bank = 0;
  private ready = 0;
  /** How bright the blade's streak is now. */
  hot = 0;
  /** Seconds since they fell for good, 0 while they live. */
  private fell = 0;
  step(dt: number, d: Doing): Partial<Body> {
    const s = this.since, cut = d.sw;
    if (cut) (this.last = cut), (this.since = 0);
    else this.since += dt;
    const acting = !!cut || s < RETURN * 0.7,
      square = d.square || acting || d.guard || d.iai > 0.05 || (!!d.dodge && d.dodge.k !== "roll" && d.dodge.k !== "slide"),
      sprint = smooth(TUNING.walk + 0.6, TUNING.sprint - 0.5, d.speed);
    // Squared up to a fight; or facing the way they are going; or standing as they stopped.
    const face = d.dodge && (d.dodge.k === "roll" || d.dodge.k === "slide") && Math.hypot(d.dodge.x, d.dodge.z) > 0.1 ? Math.atan2(d.dodge.x, -d.dodge.z)
      : square && !(sprint > 0.6 && !acting && !d.guard) ? d.yaw : d.speed > 0.35 ? d.to : this.h;
    const was = this.h;
    if (!this.begun) (this.h = d.yaw), (this.begun = true);
    else this.h = wrap(this.h + wrap(face - this.h) * (1 - Math.exp(-dt * (cut ? 26 : d.dodge ? 22 : square ? 14 : 10))));
    const rate = clamp(wrap(this.h - was) / Math.max(dt, 1e-3), -7, 7);
    this.bank += (rate * Math.min(1, d.speed / 4) * 0.045 - this.bank) * (1 - Math.exp(-dt * 7));
    this.ready += ((d.square || acting || d.guard ? 1 : 0) - this.ready) * (1 - Math.exp(-dt * (d.square || acting ? 9 : 2.2)));
    // ——— how they carry themselves ———
    const pace = Math.min(1, d.speed / TUNING.walk), swing = Math.sin(d.phase), off = wrap(d.to - this.h), ahead = Math.cos(off);
    const n: Record<string, number> = {
      lean: 0.05 + 0.03 * pace * ahead + 0.25 * sprint * ahead + 0.04 * this.ready, nod: d.pitch * 0.35 + 0.16 * sprint, twist: -0.1 * swing * pace * (1 + sprint) - 0.34 * this.ready * (1 - sprint), stance: lerp(0.25, 0.8, this.ready) * (1 - sprint), crouch: 0.02 + 0.055 * this.ready + 0.03 * sprint,
      // The head stays with the eyes, as far as a neck goes.
      side: -this.bank, turn: clamp(-wrap(d.yaw - this.h), -1.05, 1.05) * (Math.abs(wrap(d.yaw - this.h)) > 2.3 ? 0.25 : 0.8), run: sprint, feet: 0,
    };
    const still = mix3h(LOW, READY, this.ready * (1 - sprint)), run = { p: add(TRAIL.p, [0, 0.03 * Math.abs(swing), 0.07 * swing] as V3), q: TRAIL.q };
    let hand: Hold = mix3h(still, run, sprint * 0.999),
      left: V3 = mix([-0.29, 0.94 + 0.03 * Math.abs(swing) * pace, -0.1 - 0.2 * swing * pace], [-0.27, 1.13 + 0.09 * swing, -0.2 - 0.3 * swing], sprint),
      two = this.ready > 0.6 && sprint < 0.3, quick = 13;
    if (d.live && !cut) (hand = { p: add([0.3, 1.24, -0.36], mul(sub(d.bp, REST), 1.35)), q: d.bq }), (two = false), (quick = 60);
    if (d.guard) (hand = { p: [0.3, 1.2, -0.44], q: d.bq }), (n.crouch = 0.13), (n.lean = 0.12), (n.stance = 1), (n.twist = -0.12), (two = true), (quick = 24);
    this.hot = 0;
    if (this.last && (cut || s < RETURN)) {
      // The cut, and the weight coming back from it.
      const c = cutBody(this.last, cut ? cut.f : 1), w = cut ? 1 : 1 - smooth(0.16, RETURN, s);
      for (const k of ["lean", "nod", "twist", "side", "crouch", "stance"] as const) n[k] = lerp(n[k], (c[k] as number | undefined) ?? n[k], w);
      n.feet = c.feet * w * (1 - pace * 0.8);
      hand = mix3h(hand, c.hand, w);
      two = w > 0.5 ? !!c.two : two;
      if (c.left) left = mix(left, c.left, w);
      quick = cut ? lerp(20, 48, smooth(0, 0.22, cut.f)) : 20;
      n.turn *= 1 - w;
      if (cut) this.hot = smooth(0.14, 0.3, cut.f) * (1 - smooth(0.72, 0.98, cut.f)) * (0.55 + 0.45 * cut.p + (cut.c ? 0.7 : 0));
    }
    if (d.hurt > 0.02) (n.lean -= 0.36 * d.hurt), (n.twist += 0.4 * d.hurt), (n.nod -= 0.3 * d.hurt), (n.crouch += 0.08 * d.hurt);
    if (d.air) (n.run = 1), (n.crouch += 0.02), (n.lean += 0.12);
    // One place to the next without a jump, whatever interrupted what.
    const e = 1 - Math.exp(-dt * quick), g = 1 - Math.exp(-dt * Math.max(16, quick * 0.7));
    for (const k of NUM) this.n[k] += (n[k] - this.n[k]) * g;
    this.hand = { p: mix(this.hand.p, hand.p, e), q: slerp(this.hand.q, hand.q, e) };
    this.left = mix(this.left, left, g);
    return {
      ...this.n, h: this.h, hand: d.drawn ? this.hand : null, two: two && d.drawn, left: this.left, go: [Math.sin(off), -ahead],
      ...(d.air ? { pace: 0.75, phase: 0.9 } : {}),
    };
  }
  /** Down for good: the knees go, and then the rest. `dt` 0 to stay as they are. */
  fall(dt: number, live: boolean): Partial<Body> | null {
    if (live) return (this.fell = 0), null;
    this.fell += dt;
    const k = smooth(0, 0.55, this.fell), l = smooth(0.4, 1.15, this.fell);
    return { h: this.h, crouch: 0.42 * k * (1 - 0.5 * l), lean: 0.35 * k, nod: -0.5 * k, stance: 0.6, pace: 0, two: false, hand: at([0.42, lerp(1, 0.6, k), -0.3], [0.55, -0.2, -0.8], [0, -1, 0]), left: [-0.36, lerp(1, 0.62, k), -0.25], tilt: qaxis([1, 0, 0], -1.38 * l * l), p: [0, 0.13 * l, 0] };
  }
}
const mix3h = (a: Hold, b: Hold, k: number): Hold => (k < 0.001 ? a : k > 0.998 ? b : { p: mix(a.p, b.p, k), q: slerp(a.q, b.q, k) });

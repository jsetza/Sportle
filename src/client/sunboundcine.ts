/**
 * SUNBOUND: bodies in repose, and where the camera stands to look at them. The camera never takes
 * the controls away: any movement, cut or dodge ends a shot at once.
 */
import { bladeFrom, forward, lerp, mul, add, qmul, rightOf, slerp, smooth, type PoseKind, type PoseView, type Q4, type V3 } from "../shared/sunbound.ts";
import { ry, type Body } from "./sunboundpose.ts";

// ——— poses ———
const mix = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
/** Where the sword hangs: at the left hip, edge up. */
export const HIP: { p: V3; q: Q4 } = { p: [-0.19, 0.98, -0.1], q: bladeFrom([-0.22, -0.34, 0.9], [0, 0.9, 0.36]) };
type Hold = { p: V3; q: Q4 };
const at = (p: V3, dir: V3, edge: V3 = [0, -0.6, -0.8]): Hold => ({ p, q: bladeFrom(dir, edge) });
const along = (k: number, ...s: [number, Hold][]): Hold => {
  let i = 0;
  while (i < s.length - 2 && k > s[i + 1][0]) i++;
  const f = smooth(s[i][0], s[i + 1][0], k);
  return { p: mix(s[i][1].p, s[i + 1][1].p, f), q: slerp(s[i][1].q, s[i + 1][1].q, f) };
};
const FLICK = at([0.44, 0.98, -0.34], [0.55, -0.55, -0.63]),
  OPEN = at([0.0, 1.12, -0.56], [-0.3, 0.05, 0.95], [0, 1, 0]);
/** The whole body in a pose, `t` seconds into it. */
export function poseOfBody(k: PoseKind, t: number, now: number): Partial<Body> {
  const sway = Math.sin(now * 1.3) * 0.01;
  switch (k) {
    case "sheathe": {
      // Sand and blood off the blade, the back of it along the scabbard's mouth, and slowly home.
      const h = along(t, [0, at([0.26, 1.16, -0.42], [-0.1, 0.75, -0.65])], [0.5, FLICK], [1.05, OPEN], [1.85, HIP]);
      return { hand: h, left: [-0.2, 0.98, -0.16], twist: -0.22 * smooth(0.5, 1.2, t) * (1 - smooth(1.9, 2.5, t)), nod: -0.32 * smooth(0.5, 1, t) * (1 - smooth(1.8, 2.4, t)), stance: 0.35 };
    }
    case "inspect": {
      const turn = 0.5 * Math.sin(t * 1.5);
      return { hand: { p: [0.2, 1.28, -0.42], q: qmul(bladeFrom([-0.93, 0.28, -0.2], [0, -0.3, -0.95]), ry(turn)) }, left: [-0.3, 1.36, -0.4], nod: -0.2, turn: 0.25 * Math.cos(t * 0.8), stance: 0.3 };
    }
    case "shoulder":
      return { hand: at([0.25, 1.2 + sway, -0.2], [0.16, 0.42, 0.89], [0, 0.9, -0.4]), stance: 0.35, twist: -0.12, side: 0.04 };
    case "arms":
      return { hand: { p: [-0.1, 1.15 + sway, -0.29], q: HIP.q }, left: [0.13, 1.1 + sway, -0.25], sheath: HIP, stance: 0.25, lean: -0.04 };
    case "bow": {
      const b = smooth(0.2, 0.9, t) * (1 - smooth(1.6, 2.4, t));
      return { hand: { p: [0.24, 0.92 - 0.12 * b, -0.12 - 0.2 * b], q: HIP.q }, left: [-0.24, 0.92 - 0.12 * b, -0.12 - 0.2 * b], sheath: HIP, lean: 0.95 * b, nod: -0.25 * b, stance: 0 };
    }
    case "challenge": {
      const e = smooth(0.1, 0.5, t);
      return { hand: along(t, [0, at([0.3, 1.1, -0.3], [0, 0.6, -0.8])], [0.5, at([0.24, 1.42, -0.62], [-0.04, 0.05, -1], [0, -1, 0])]), stance: 0.85 * e, crouch: 0.05 * e, twist: 0.2 * e, lean: 0.06 * e };
    }
    case "raise": {
      const e = smooth(0.15, 0.7, t);
      return { hand: along(t, [0, at([0.28, 1.1, -0.36], [0, 0.8, -0.6])], [0.7, at([0.2, 1.93, -0.14], [0.02, 1, -0.04], [0, 0, -1])]), nod: 0.32 * e, lean: -0.08 * e, stance: 0.4 };
    }
    case "victory": {
      const lift = smooth(0.7, 1.3, t);
      return { hand: along(t, [0, at([0.26, 1.1, -0.4], [0, 0.7, -0.7])], [0.6, at([0.16, 1.18, -0.44], [-0.25, 0.96, -0.1])], [1.3, at([0.24, 1.9, -0.2], [0.05, 0.98, -0.18], [0, 0, -1])]), nod: 0.25 * lift, stance: 0.5 };
    }
    case "horizon":
      return { hand: { p: [0.1, 1.66, -0.27], q: HIP.q }, left: [-0.24, 0.96, -0.1], sheath: HIP, turn: 0.35 * Math.sin(now * 0.35), stance: 0.35, lean: -0.03 };
    case "cloak": {
      const e = smooth(0, 0.5, t) * (1 - smooth(1.5, 1.95, t));
      return { hand: { p: [lerp(0.26, -0.06, e), lerp(0.95, 1.42, e), -0.22], q: HIP.q }, left: [lerp(-0.26, 0.06, e), lerp(0.95, 1.38, e), -0.24], sheath: HIP, twist: 0.3 * Math.sin(t * 5) * e, nod: -0.15 * e };
    }
    case "sit":
    case "meditate": {
      const e = smooth(0, 0.8, t),
        m = k === "meditate";
      return { sit: e, crouch: 0.6 * e, hand: { p: m ? [0.05, 0.47, -0.32] : [0.3, 0.5, -0.34], q: HIP.q }, left: m ? [-0.05, 0.47, -0.32] : [-0.3, 0.5, -0.34], sheath: { p: [-0.3, 0.3, -0.05], q: HIP.q }, nod: m ? -0.28 : 0.02, lean: (m ? 0.02 : 0.12) + sway };
    }
    case "walk":
      return { left: [-0.21, 1.0, -0.15], sheath: HIP, hand: null, lean: 0.02, nod: -0.06 };
    case "lift": {
      const e = smooth(0, 0.3, t) * (1 - smooth(0.6, 1.1, t));
      return { crouch: 0.4 * e, lean: 0.55 * e, hand: { p: [0.18, lerp(0.95, 0.55, e), -0.5], q: HIP.q }, left: [-0.18, lerp(0.95, 0.55, e), -0.5], sheath: HIP, stance: 0.6 };
    }
  }
}
/** Hand on the hilt, weight forward, waiting. */
export const iaiBody = (k: number): Partial<Body> => ({ hand: { p: [-0.1, 0.99, -0.2], q: HIP.q }, left: [-0.22, 0.98, -0.02], sheath: HIP, crouch: 0.16 * k, lean: 0.3 * k, stance: 0.9 * k, twist: -0.3 * k });

/** Goes into a pose and out of it smoothly, whenever it is broken off. */
export class Stance {
  k: PoseKind | null = null;
  t = 0;
  w = 0;
  step(p: PoseView, dt: number) {
    if (p) {
      if (p.k !== this.k) this.w = Math.min(this.w, 0.25);
      this.k = p.k;
      this.t = Math.abs(p.t - this.t - dt) > 0.12 ? p.t : this.t + dt;
      this.w = Math.min(1, this.w + dt * 5);
    } else {
      this.t += dt;
      this.w = Math.max(0, this.w - dt * 6);
      if (!this.w) this.k = null;
    }
  }
  /** Lay the pose over how the body would otherwise stand. */
  over(b: Partial<Body>, now: number): Partial<Body> {
    if (!this.k || !this.w) return b;
    const p = poseOfBody(this.k, this.t, now),
      w = smooth(0, 1, this.w),
      n: Partial<Body> = {};
    for (const k of ["lean", "nod", "twist", "stance", "crouch", "side", "turn"] as const) if (p[k] !== undefined) n[k] = lerp(b[k] ?? 0, p[k], w);
    const h0 = b.hand ?? null,
      h1 = p.hand === undefined ? h0 : p.hand;
    // Bent over, the cloak lies along the back and hangs from there.
    const bend = Math.max(0, (n.lean ?? 0) - 0.15),
      cape = b.cape && bend ? { cape: [Math.max(0.02, b.cape[0] - bend), b.cape[1] - bend * 1.25] as [number, number] } : {};
    return { ...b, ...n, ...cape, two: w > 0.4 ? false : b.two, hand: h0 && h1 ? { p: mix(h0.p, h1.p, w), q: slerp(h0.q, h1.q, w) } : w > 0.5 ? h1 : h0, ...(p.left && w > 0.3 ? { left: p.left } : {}), ...(p.sheath && w > 0.5 ? { sheath: p.sheath } : {}), ...(p.sit ? { sit: p.sit * w } : {}) };
  }
}
/** The sword before the player's own eyes in a pose: right, up, toward (view axes). */
export function poseInHand(k: PoseKind | null, t: number, hand: 1 | -1): Hold | null {
  const HOME = at([-0.08, -0.25, -0.52], [-0.62, -0.42, 0.62], [0, 0.9, 0.3]);
  let h: Hold;
  if (k === "sheathe") h = along(t, [0, at([0.2, -0.2, -0.48], [-0.12, 0.72, -0.68])], [0.5, at([0.36, -0.26, -0.5], [0.5, -0.42, -0.75])], [1.05, at([-0.02, -0.2, -0.52], [-0.62, 0.02, 0.78], [0, 1, 0])], [1.85, HOME]);
  else if (k === "inspect") h = { p: [0.27, -0.14, -0.52], q: qmul(bladeFrom([-0.97, 0.2, -0.12], [0, -0.3, -0.95]), ry(0.6 * Math.sin(t * 1.5))) };
  else if (k === "shoulder") h = at([0.27, -0.33, -0.34], [0.25, 0.55, 0.8], [0, 0.9, -0.4]);
  else if (k === "raise" || k === "victory") h = at([0.2, 0.16, -0.5], [0.02, 1, -0.12], [0, 0, -1]);
  else if (k === "challenge") h = at([0.16, -0.12, -0.62], [-0.06, 0.12, -1], [0, -1, 0]);
  else return null;
  return hand > 0 ? h : { p: [-h.p[0], h.p[1], h.p[2]], q: [h.q[0], -h.q[1], -h.q[2], h.q[3]] };
}

// ——— where the camera stands ———
export type View = "auto" | "first" | "shoulder" | "follow" | "wide";
export const VIEWS: readonly { id: View; name: string }[] = [{ id: "auto", name: "Best for the moment" }, { id: "first", name: "Your own eyes" }, { id: "shoulder", name: "Behind the shoulder" }, { id: "follow", name: "Following" }, { id: "wide", name: "Wide" }];
/** Right, up and back from the eye, turned with the view. */
export function armOf(v: View, riding: boolean, sled: boolean): V3 {
  if (riding) return v === "shoulder" ? [1.6, 1.3, 6.5] : v === "follow" ? [0, 8, 27] : [30, 9, 12];
  if (sled) return v === "shoulder" ? [0.9, 1.5, 5] : v === "follow" ? [0, 2.6, 8.5] : [5, 4.5, 14];
  return v === "shoulder" ? [0.92, 0.4, 3.1] : v === "follow" ? [0.48, 0.56, 3.65] : [1.2, 2, 7.2];
}
export type Shot = { eye: V3; yaw: number; pitch: number; roll: number; fov: number };
/** Look from one place at another. */
export function aim(eye: V3, to: V3, fov: number, roll = 0): Shot {
  const x = to[0] - eye[0],
    y = to[1] - eye[1],
    z = to[2] - eye[2];
  return { eye, yaw: Math.atan2(x, -z), pitch: Math.atan2(y, Math.hypot(x, z)), roll, fov };
}
export type Stage = { x: number; y: number; z: number; yaw: number };
/** Named ways to look at a moment: for finishing blows, poses and replays. */
export type Angle = "eyes" | "shoulder" | "wide" | "orbit" | "low" | "side" | "over";
export const ANGLES: readonly { id: Angle; name: string }[] = [{ id: "eyes", name: "Your own eyes" }, { id: "shoulder", name: "Shoulder" }, { id: "side", name: "Side on" }, { id: "low", name: "Low" }, { id: "wide", name: "Wide" }, { id: "orbit", name: "Circling" }, { id: "over", name: "Above" }];
export function angle(a: Angle, me: Stage, foe: V3 | null, t: number): Shot {
  const b: V3 = [me.x, me.y + 1.25, me.z],
    m: V3 = foe ? mix(b, foe, 0.5) : b,
    h = foe ? Math.atan2(foe[0] - me.x, -(foe[2] - me.z)) : me.yaw,
    gap = foe ? Math.min(12, Math.hypot(foe[0] - me.x, foe[2] - me.z)) : 0,
    f = forward(h),
    r = rightOf(h);
  const from = (right: number, up: number, back: number): V3 => add(m, add(add(mul(r, right), mul(f, -back)), [0, up, 0]));
  switch (a) {
    case "side":
      return aim(from(3.6 + gap * 0.7, 0.1, 0.2), m, 46);
    case "low":
      return aim(from(1.6, -0.85, 3.1 + gap * 0.6), add(m, [0, 0.35, 0]), 52, 0.03);
    case "wide":
      return aim(from(3, 2.2, 8 + gap), m, 44);
    case "over":
      return aim(from(0.6, 7 + gap * 0.5, 2.6), m, 48);
    case "orbit": {
      const o = t * 0.5;
      return aim(add(m, [Math.sin(o) * (4 + gap * 0.6), 0.55, Math.cos(o) * (4 + gap * 0.6)]), m, 48);
    }
    default:
      return aim(from(0.9, 0.55, 3.1 + gap * 0.5), m, 55);
  }
}

type Cine = { kind: "finish" | "pose" | "entrance"; t: number; dur: number; foe: number; side: number; seed: number; sw: number; out: number };
/** Chooses a shot when something deserves one, and lets go the moment the player wants to act. */
export class Director {
  /** 0 never, 1 for the great moments, 2 often. */
  often = 1;
  now: Cine | null = null;
  start(kind: Cine["kind"], dur: number, foe = 0, side = 1, sw = 0) {
    if (!this.often || (kind === "entrance" && this.often < 2)) return;
    this.now = { kind, t: 0, dur, foe, side: side || 1, seed: Math.random(), sw, out: 0 };
  }
  stop() {
    if (this.now && !this.now.out) this.now.out = 0.001;
  }
  /** The shot, and how much of it (0..1), or null. */
  step(dt: number, me: Stage, foe: V3 | null, line: [number, number, number] | null, busy: boolean): { shot: Shot; w: number } | null {
    const c = this.now;
    if (!c) return null;
    c.t += dt;
    if (busy && c.t > 0.15) this.stop();
    if (c.t > c.dur) this.stop();
    if (c.out) {
      c.out += dt;
      if (c.out > 0.3) {
        this.now = null;
        return null;
      }
    }
    const w = (c.kind === "finish" ? 1 : smooth(0, 0.55, c.t)) * (1 - smooth(0, 0.3, c.out));
    let shot: Shot;
    if (c.kind === "finish") {
      // The camera answers the cut: side on to a level one, low under a falling one, behind a thrust.
      const l = line ?? [1, -0.3, 0],
        s = c.side * (c.seed < 0.5 ? 1 : -1),
        me2 = { ...me };
      const a: Angle = l[2] ? "shoulder" : Math.abs(l[1]) > Math.abs(l[0]) ? "low" : c.seed < 0.35 ? "wide" : "side";
      shot = angle(a, me2, foe, c.t);
      if (s < 0) {
        const m: V3 = foe ? mix([me.x, me.y + 1.25, me.z], foe, 0.5) : [me.x, me.y + 1.25, me.z],
          h = foe ? Math.atan2(foe[0] - me.x, -(foe[2] - me.z)) : me.yaw,
          r = rightOf(h),
          o = (shot.eye[0] - m[0]) * r[0] + (shot.eye[2] - m[2]) * r[2];
        shot = aim([shot.eye[0] - 2 * o * r[0], shot.eye[1], shot.eye[2] - 2 * o * r[2]], m, shot.fov);
      }
      // Always drifting a little: nothing in the frame is ever quite still.
      const in2 = 1 - 0.13 * smooth(0, c.dur, c.t),
        m: V3 = foe ? mix([me.x, me.y + 1.25, me.z], foe, 0.5) : [me.x, me.y + 1.25, me.z];
      shot = { ...shot, eye: mix(m, shot.eye, in2) };
    } else if (c.kind === "pose") {
      const h = me.yaw + Math.PI * 0.82 * c.side + c.t * 0.09 * c.side,
        d = 3.4 - 0.35 * smooth(0, 6, c.t);
      shot = aim([me.x + Math.sin(h) * d * -1, me.y + 1.25, me.z + Math.cos(h) * d], [me.x, me.y + 1.12, me.z], 44);
      // Front quarter: the way they face, turned aside.
      const fr = forward(me.yaw + 0.6 * c.side + c.t * 0.07 * c.side);
      shot = aim([me.x + fr[0] * d, me.y + 1.05 + 0.1 * Math.sin(c.t * 0.4), me.z + fr[2] * d], [me.x, me.y + 1.08, me.z], 44);
    } else {
      // In over the sand to stand behind them, and through into their eyes.
      const k = smooth(0, c.dur, c.t),
        h = me.yaw + lerp(2.1, 0.25, k) * c.side,
        d = lerp(9, 2.4, k),
        f = forward(h);
      shot = aim([me.x - f[0] * d, me.y + lerp(3.2, 1.7, k), me.z - f[2] * d], [me.x, me.y + 1.35, me.z], lerp(42, 54, k));
    }
    return { shot, w };
  }
}


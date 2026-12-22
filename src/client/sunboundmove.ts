/**
 * SUNBOUND: how a body and a sword look while they do something particular: each dodge, each kind
 * of cut. Pure maths, drawn on top of what the server says; nothing here decides anything.
 */
import { add, clamp, lerp, mul, qaxis, qmul, qrot, smooth, wrap, type DodgeKind, type Q4, type SunView, type V3 } from "../shared/sunbound.ts";
import type { Body } from "./sunboundpose.ts";

const rx = (a: number) => qaxis([1, 0, 0], a),
  ry = (a: number) => qaxis([0, 1, 0], a),
  rz = (a: number) => qaxis([0, 0, 1], a);
/** What a dodge does to the camera, to the sword in the hand (view space), at `f` of the way through. */
export type DodgeLook = { drop: number; roll: number; pitch: number; fov: number; p: V3; q: Q4 };
export function dodgeLook(k: DodgeKind, f: number, hand: 1 | -1): DodgeLook {
  // In fast, out slowly: weight that has to be stopped again.
  const e = smooth(0, 0.22, f) * (1 - smooth(0.5, 1, f)),
    sd = k === "right" ? 1 : -1;
  if (k === "left" || k === "right")
    // The blade stays between you and them: it trails on the side you are leaving.
    return { drop: 0.17 * e, roll: -0.085 * sd * e, pitch: -0.015 * e, fov: 0.03 * e, p: [-0.15 * sd * e, -0.05 * e, 0.05 * e], q: qmul(rz(sd * 0.62 * e), ry(sd * 0.25 * e)) };
  if (k === "back")
    // Up and across, ready for whatever follows you.
    return { drop: 0.09 * e, roll: 0, pitch: 0.05 * e, fov: -0.035 * e, p: [-0.1 * hand * e, 0.05 * e, -0.05 * e], q: qmul(rz(hand * 0.8 * e), rx(0.2 * e)) };
  if (k === "roll")
    // Tucked in along the forearm, edge out, so nobody lands on it.
    return { drop: 0.78 * e, roll: 0.13 * hand * Math.sin(f * Math.PI * 2) * e, pitch: -0.3 * Math.sin(Math.min(1, f * 1.5) * Math.PI) * e, fov: 0.05 * e, p: [0.12 * hand * e, -0.2 * e, 0.16 * e], q: qmul(rx(0.95 * e), rz(-hand * 0.5 * e)) };
  // Sliding: low, leaning back, the point skimming the sand to one side.
  return { drop: 0.86 * e, roll: 0.07 * hand * e, pitch: 0.035 * e, fov: 0.08 * e, p: [0.13 * hand * e, -0.02 * e, 0.04 * e], q: qmul(rz(-hand * 1.05 * e), rx(-0.25 * e)) };
}
/** The same dodge on a whole body, for friends and for the view from behind. `p` moves the root. */
export function dodgeBody(k: DodgeKind, f: number): { body: Partial<Body>; lift: V3 } {
  const e = smooth(0, 0.2, f) * (1 - smooth(0.55, 1, f)),
    sd = k === "right" ? 1 : -1;
  if (k === "left" || k === "right") return { body: { crouch: 0.2 * e, side: -0.34 * sd * e, lean: 0.1, stance: 1, twist: -0.4 * sd * e, cape: [0.35 + 0.3 * e, 0.6 + 0.8 * e] }, lift: [0, 0, 0] };
  if (k === "back") return { body: { crouch: 0.15 * e, lean: -0.2 * e, stance: 1, cape: [0.02, 0.05] }, lift: [0, 0, 0] };
  if (k === "roll") {
    // Right over, about the middle of a curled-up body.
    const turn = -Math.PI * 2 * smooth(0.06, 0.8, f),
      q = rx(turn),
      c: V3 = [0, 0.62 - 0.1 * e, 0];
    return { body: { crouch: 0.5 * e, lean: 0.95 * e, nod: -0.7 * e, tilt: q, cape: [0.3, 0.5] }, lift: add(c, mul(qrot(q, [0, 0.62, 0]), -1)) };
  }
  return { body: { crouch: 0.5 * e, lean: -0.62 * e, nod: 0.45 * e, stance: 1, twist: 0.4 * e, cape: [0.9 * e + 0.1, 1.5 * e + 0.1] }, lift: [0, 0, 0] };
}

type Style = NonNullable<SunView["sw"]>["s"];
/**
 * What makes one cut look unlike another, on top of the line it takes: how far it is drawn back,
 * how it follows through, and how the shoulders and the eyes go with it. `k` is 0..1 through it.
 */
export function cutLook(s: Style, dx: number, dy: number, k: number, hand: 1 | -1): { p: V3; q: Q4; roll: number; yaw: number; pitch: number } {
  const go = Math.sin(Math.PI * clamp(k, 0, 1)),
    back = 1 - smooth(0, 0.22, k),
    after = smooth(0.5, 0.8, k) * (1 - smooth(0.82, 1, k));
  const w = s === "heavy" ? 1.5 : s === "counter" ? 1.35 : s === "draw" ? 1.15 : 1;
  // The hands arrive before the point does, and the point carries on after they stop.
  const p: V3 = [-dx * 0.1 * back * w + dx * 0.1 * after * w, -dy * 0.1 * back * w + dy * 0.12 * after * w, 0.09 * back * w - 0.05 * go * w];
  let q: Q4 = [0, 0, 0, 1];
  if (s === "rise") p[1] += -0.1 * back;
  else if (s === "fall") p[1] += 0.07 * back - 0.05 * after;
  else if (s === "draw") p[0] += -0.13 * hand * back, (q = ry(0.35 * hand * back));
  else if (s === "slide") p[1] -= 0.12 * go;
  else if (s === "air") p[1] += 0.12 * back - 0.14 * after;
  else if (s === "run") p[2] -= 0.09 * go;
  else if (s === "dodge") q = rz(-dx * 0.22 * go);
  else if (s === "thrust") p[2] -= 0.05 * go;
  return { p, q, roll: dx * 0.028 * go * w, yaw: dx * 0.012 * go * w, pitch: dy * 0.014 * go * w - (s === "heavy" ? 0.012 * after : 0) };
}
/** How the light of the cut looks: colour (linear, bright), how wide the streak is, how long it stays. */
export function cutLight(s: Style, charged: boolean): { c: V3; wide: number; life: number } {
  if (charged) return { c: [2.4, 1.3, 0.45], wide: 1.25, life: 0.19 };
  if (s === "counter") return { c: [1.5, 1.7, 1.9], wide: 1.2, life: 0.2 };
  if (s === "draw") return { c: [1.7, 1.5, 1.2], wide: 1.05, life: 0.16 };
  return { c: [1.1, 0.86, 0.6], wide: s === "thrust" ? 0.7 : 1, life: 0.13 };
}

/** The sword left alone for a while: small, slow things a hand does. Gone the moment anything happens. */
export class Idle {
  private still = 0;
  private k = 0;
  step(v: SunView, dt: number) {
    const busy = v.sw || v.guard || v.dodge || !v.drawn || v.speed > 0.6 || v.focus > 0.02 || v.tip > 1.6 || v.foes.some((f) => f.seen && f.s !== "dead" && Math.hypot(f.x - v.x, f.z - v.z) < 24);
    this.still = busy ? 0 : this.still + dt;
    const want = this.still > 7 ? 1 : 0;
    // Out in a tenth of a second: it must never be in the way of a cut.
    this.k += (want - this.k) * (1 - Math.exp(-dt * (want ? 1.6 : 26)));
  }
  look(hand: 1 | -1): { p: V3; q: Q4 } {
    const t = this.still - 7,
      k = this.k;
    if (k < 0.004) return { p: [0, 0, 0], q: [0, 0, 0, 1] };
    // Turn the flat to the light and look along it; roll the wrist; let the point sink and rise.
    const cycle = Math.floor(Math.max(0, t) / 9) % 3,
      u = (Math.max(0, t) % 9) / 9,
      e = smooth(0.05, 0.3, u) * (1 - smooth(0.7, 0.95, u)) * k;
    if (cycle === 0) return { p: [-0.1 * hand * e, 0.07 * e, 0.06 * e], q: qmul(rz(hand * 0.75 * e), ry(hand * 1.1 * e * Math.sin(u * 5))) };
    if (cycle === 1) return { p: [0.04 * hand * e, -0.03 * e, 0], q: rz(-hand * lerp(0, 0.5, e) * Math.sin(u * 9)) };
    return { p: [0.03 * hand * e, -0.13 * e, 0.04 * e], q: rx(-0.55 * e) };
  }
}
/** Which way, on this screen, something in the world is: 0 ahead, positive to the right. */
export const bearing = (yaw: number, dx: number, dz: number) => wrap(Math.atan2(dx, -dz) - yaw);

/** A cloak with some weight to it: it lags behind, swings past, and settles. */
export class Cloth {
  private a = 0.12;
  private av = 0;
  private b = 0.2;
  private bv = 0;
  private s = 0;
  private sv = 0;
  private yaw = 0;
  private fwd = 0;
  /** Speed forward and to the right, heading, and wind in the body's own frame; `rise` when falling. */
  step(dt: number, fwd: number, side: number, yaw: number, wind: [number, number], fall = 0) {
    dt = Math.min(dt, 0.04);
    let turn = yaw - this.yaw;
    turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
    this.yaw = yaw;
    const rate = Math.max(-9, Math.min(9, turn / Math.max(dt, 1e-3))),
      push = (fwd - this.fwd) / Math.max(dt, 1e-3);
    this.fwd += (fwd - this.fwd) * (1 - Math.exp(-dt * 14));
    // Out behind by speed and wind; thrown forward when the body stops under it.
    const air = Math.max(0, fwd) * 0.085 + wind[0] * 0.16 + fall * 0.09,
      want = 0.1 + Math.min(1.1, air),
      over = -Math.max(-0.35, Math.min(0.5, push * 0.006));
    this.av += ((want - this.a) * 46 - this.av * 7.5 - over * 22) * dt;
    this.a = Math.max(-0.12, Math.min(1.5, this.a + this.av * dt));
    // The lower half hangs from the upper one and follows it late.
    this.bv += ((this.a * 1.45 + 0.05 - this.b) * 30 - this.bv * 4.6) * dt;
    this.b = Math.max(-0.2, Math.min(2.1, this.b + this.bv * dt));
    this.sv += ((-side * 0.07 - rate * 0.075 + wind[1] * 0.13 - this.s) * 34 - this.sv * 5) * dt;
    this.s = Math.max(-0.75, Math.min(0.75, this.s + this.sv * dt));
  }
  get cape(): [number, number] {
    return [this.a, this.b];
  }
  get blow() {
    return this.s;
  }
}

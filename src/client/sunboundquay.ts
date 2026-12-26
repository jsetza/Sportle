/**
 * SUNBOUND, Reenacted: the Hanging Quay as it is seen. Bridge, craft, bells, washing, people and
 * the lift are all worked out from the server's numbers and the clock of the stage, so everybody
 * sees the same thing and a skipped picture leaves nothing behind. No rules here.
 */
import { add, clamp, lerp, qmul, qrot, smooth, type Q4, type SunView, type V3 } from "../shared/sunbound.ts";
import { BELLS_OF, BRIDGE, QUAY, SEATS, STALLS, along } from "../shared/sunboundorris.ts";
import { ground } from "../shared/sunboundworld.ts";
import type { Frame, Item, Look } from "./sunboundgfx.ts";
import { FINS } from "./sunboundquaymesh.ts";
import { matrix, rx, ry, rz, single, type Body } from "./sunboundpose.ts";
import type { OrrisCtx, OrrisShot } from "./sunboundorris.ts";

const QI: Q4 = [0, 0, 0, 1],
  LOW = QUAY.low;
type Spot3 = { x: number; z: number; gy: number };
const facing = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, -(tz - z)),
  mix = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
/** How far down the lift has gone, t seconds after the doors were told to shut. */
export const liftDown = (t: number) => (t < 2.6 ? 0 : t < 4.6 ? 0.9 * (t - 2.6) ** 2 : 3.6 + 3.6 * (t - 4.6));
/** Metres the quay has gone up past somebody standing in the lift. */
export const sinkOf = (v: SunView) => (v.mission === "r_quay" && v.stage === "lift" && v.props.ride !== undefined ? liftDown(v.st - v.props.ride) : 0);

/** The two pictures that come in the middle of things. */
export function quayShot(cue: string, r: number, calm: boolean): OrrisShot | null {
  const k = (a: number, b: number) => (calm ? (r < (a + b) / 2 ? 0 : 1) : smooth(a, b, r));
  if (cue === "r_quay.look") {
    // Sideways under the rail, with everything there is below it; then the kettle.
    if (r < 4.1) { const u = calm ? 0.5 : r / 4.1; return { eye: [-6.4, 0.35 - 0.5 * u, lerp(69.5, 75.5, u)], at: [9, lerp(-5, -9, u), lerp(72, 77, u)], fov: 62 }; }
    return { eye: mix([-6.9, 0.85, 63.1], [-0.6, 1.6, 65.8], k(5, 6)), at: [-4.6, 0.6, 60.6], fov: 42, own: calm ? 0 : smooth(5.5, 6, r) };
  }
  if (cue === "r_quay.face") {
    if (r < 5) return { eye: [lerp(-23.0, -22.7, calm ? 0.5 : r / 5), 1.6, 47.1], at: [-21.2, 1.6, 46.55], fov: lerp(27, 23, calm ? 0.5 : r / 5) };
    return { eye: [-13.4, 1.5, 47.6], at: [-9.6, 1.3, 45.4], fov: 46, own: calm ? 0 : smooth(5.4, 6, r) };
  }
  return null;
}
/** Late morning at the bottom of a canyon: one side black, the other gold, and mist with the sun in it a long way under everything. */
export function quaySky(v: SunView, P: Spot3, look: Look, eye: V3, t: number, low: boolean): Partial<Frame> {
  const down = sinkOf(v);
  look.sunA = [-0.52, 0.62, 0.587];
  look.sunB = [-0.6, 0.46, 0.65];
  look.haze = 0.00125;
  look.stars = 0;
  look.horizon = [0.93, 0.74, 0.54];
  look.zenith = [0.27, 0.4, 0.56];
  for (let i = 0; i < 3; i++) {
    // Whiter than the desert's sun, and the shade full of sky: three walls of a canyon throw it about.
    look.colA[i] *= [0.74, 0.86, 1.12][i];
    look.colB[i] *= [0.6, 0.72, 0.95][i];
    look.ambSky[i] *= [1, 1.14, 1.4][i];
    look.ambGround[i] *= [0.95, 1.08, 1.3][i];
  }
  if (down > 0) {
    // In the shaft there is only the lift's own lamp, and later the light in the water.
    const k = smooth(4, 16, down), w = smooth(25, 31, down);
    for (let i = 0; i < 3; i++) {
      look.colA[i] *= 1 - k;
      look.colB[i] *= 1 - k;
      look.ambSky[i] *= lerp(1, [0.2, 0.2 + 0.24 * w, 0.22 + 0.3 * w][i], k);
      look.ambGround[i] *= lerp(1, [0.3, 0.26 + 0.26 * w, 0.2 + 0.36 * w][i], k);
    }
    return {};
  }
  const y = eye[1] - P.gy, go = t * 3;
  return { clouds: { layers: ([[-196 - y, 0.86, 1, 5], [-176 - y, 0.55, 0.8, 5.02]] as [number, number, number, number][]).slice(0, low ? 1 : 2), go: [go, go * 0.4], wakes: new Float32Array(28).fill(1e5), gap: [1e5, 1e5, 1, 1] } };
}

/** What two hands do on something held in front, and how a figure walks. */
const holding = (x: number, y: number, z: number): Partial<Body> => ({ hand: { p: [x, y, z], q: rx(-1.2) }, left: [-x, y, z] }),
  walk = (s: number, on: boolean): Partial<Body> => (on ? { phase: s * 3.3, pace: 1 } : {});

export class QuayView {
  private was = new Map<string, { s: number; on: number }>();
  /** Is this number still going up? Smoothed, so a snapshot that repeats itself isn't a stop. */
  private going(key: string, s: number, dt: number) {
    const w = this.was.get(key) ?? { s, on: 0 };
    w.on = Math.max(0, Math.min(1, w.on + (Math.abs(s - w.s) > 0.001 ? 1 : -dt * 5)));
    w.s = s;
    this.was.set(key, w);
    return w.on;
  }
  draw(items: Item[], c: OrrisCtx, v: SunView, P: Spot3, cue: string, r: number, lampsNow: number[]) {
    const T = c.t, st = v.st, pr = v.props, stage = v.stage, year = v.mission === "r_line", at = year ? 5 : ["step", "shutters", "count", "stay", "lift"].indexOf(stage), down = sinkOf(v),
      rel = (x: number, y: number, z: number): V3 => [P.x + x - c.eye[0], P.gy + y + down - c.eye[1], P.z + z - c.eye[2]],
      still = (x: number, y: number, z: number): V3 => [P.x + x - c.eye[0], P.gy + y - c.eye[1], P.z + z - c.eye[2]],
      put = (mesh: string, q: Q4, o: V3, s = 1, more: Partial<Item> = {}) => void (c.seen(o, 16 * s, 900) && items.push({ mesh: c.mesh(mesh), bones: single(q, o, s), ...more })),
      vast = (mesh: string, q: Q4, o: V3, s = 1, more: Partial<Item> = {}) => void items.push({ mesh: c.mesh(mesh), bones: single(q, o, s), far: true, ...more }),
      many = (mesh: string, list: [Q4, V3][], more: Partial<Item> = {}) => {
        const m = new Float32Array(list.length * 16);
        list.forEach(([q, o], i) => matrix(m, i, q, o));
        items.push({ mesh: c.mesh(mesh), bones: m, ...more });
      },
      lamp = (x: number, y: number, z: number, w: number) => lampsNow.push(...rel(x, y, z), w),
      ex = c.eye[0] - P.x, ey = c.eye[1] - P.gy, ez = c.eye[2] - P.z,
      near = (x: number, z: number, d: number) => Math.hypot(ex - x, ez - z) < d,
      who = (style: string, x: number, z: number, h: number, body: Partial<Body> = {}, y = 0) => { if (near(x, z, 60)) c.person(style, P.x + x, P.gy + y + down, P.z + z, h, body); },
      wire = (a: V3, b: V3, thick: number, mesh = "line7", more: Partial<Item> = {}) => void items.push({ mesh: c.mesh(mesh), bones: rodOf(rel(...a), rel(...b), thick), shadow: false, ...more }),
      mist = (x: number, y: number, z: number, vx: number, vy: number, vz: number, s: number, a: number, life = 1.6, col: V3 = [0.8, 0.7, 0.56]) => c.puff({ x: P.x + x, y: P.gy + y, z: P.z + z, vx, vy, vz, life, s0: s, s1: s * 2.6, r: col[0], g: col[1], b: col[2], a, drag: 0.6 }),
      n = (rate: number) => (Math.random() < (c.dt * rate * (c.low ? 0.4 : 1)) % 1 ? 1 : 0) + Math.floor(c.dt * rate * (c.low ? 0.4 : 1));

    if (down > 0) return this.ride(c, v, { put, still, lamp, rel, down, P, T, lampsNow });

    // ——— the canyon, and the rest of the city across it ———
    vast("canyon", QI, rel(0, 0, 0), 1, { shadow: false });
    const tip = qmul(rz(0.17 + 0.004 * Math.sin(T * 0.23)), rx(-0.1)), mid: V3 = [150, 64, 1010];
    [-0.62, 0.42].forEach((a, i) => vast("orris:" + i, qmul(tip, ry(-a)), rel(...mid), 1, { shadow: false }));
    for (const [a, h] of [[-0.62, 1], [0.42, 2]] as const) { const o = qrot(qmul(tip, ry(-a)), [0, 70, -560]); wire(add(mid, o), [mid[0] + o[0] * 0.8 + h * 20, 620, mid[2] + o[2]], 1.6, "line7", { far: true }); }
    if (at <= 1 || (cue && !year)) {
      vast("tracks", ry(0.12), rel(4, -74, 104), 1, { shadow: false });
      for (let i = 0; i < 6; i++) {
        const u = (((T * 0.9 + i * 31) % 190) - 95) / 100, o = qrot(ry(0.12), [u * 100, -6 * Math.cos(u * 1.57), i % 2 ? 26 : 0]), y = -74 + o[1] - (i % 2 ? 9 : 0);
        put("bed", ry(0.12), rel(4 + o[0], y, 104 + o[2]), 1.2);
        if (cue) for (const dx of [1.9, -1.9]) c.person(dx > 0 ? "folk" : "folk2", P.x + 4 + o[0] + dx, P.gy + y, P.z + 104 + o[2], Math.PI / 2 - 0.12, { phase: T * 3 + i, pace: 0.7, lean: 0.25, scale: 1.1 });
      }
    }
    // Water from the broken basin, on its way down for the second time. It thins out and is gone.
    const wet = stage === "step" ? 1 - smooth(26, 44, st) : 0;
    if (wet > 0) for (const [x, z, s] of [[-13, 68.5, 1], [15, 69, 1.2], [29, 60, 1]] as const) {
      const f = (T * 8.5) % 14;
      for (const y of [-14, 0, 14]) if (y + f * -1 + 14 * s > -16) put("silver", QI, rel(x, y - f + 6, z), s * wet, { shadow: false, glow: 0.8 });
      for (let i = 0; i < n(16 * wet); i++) mist(x + (Math.random() - 0.5) * 11, z < 66 ? 0.05 : -7, z + (Math.random() - 0.5) * 2, 0, 0.7, 0, 0.14, 0.14, 0.6, [0.8, 0.86, 0.9]);
    }

    // ——— the Heron, and the way off her ———
    put("berthdoor", QI, rel(0, 0, 80.1));
    lamp(0.9, 2.3, 82.6, 1);
    if (ez < 80.4) put("heronship", ry(Math.PI / 2), rel(-9.4, 0, 84.1), 1);
    const b = stage === "step" ? st : 99,
      out = BRIDGE.out.map((s) => smooth(s, s + BRIDGE.slide, b)),
      feel = b < 5 ? 0.05 * Math.sin(b * 9) * smooth(3.4, 3.7, b) * (1 - smooth(4.4, 4.5, b)) : 0,
      len = [80, 80 - 4.75 * out[0], 80 - 4.75 * out[0] - 4.75 * out[1]],
      sag = (i: number) => (b < 4.6 ? 0.06 * i * (1 - smooth(4.1, 4.55, b)) : 0.012 * Math.sin(T * 1.7) * (i === 1 ? 1 : 0)) + feel * i;
    const end = len[2] - 4.75 * out[2], up = smooth(BRIDGE.rail, BRIDGE.rail + 0.5, b);
    // Each length is stowed inside the last one until it is wanted.
    many("gangway", [
      [QI, rel(0, -0.0, 80 + 4.85 * (1 - out[0]))], [QI, rel(0, -0.02 + sag(1), len[1] + 4.85 * (1 - out[1]))], [QI, rel(0, -0.04 + sag(2), len[2] + 4.85 * (1 - out[2]))],
      [rx(-1.4 * (1 - smooth(BRIDGE.feet[0] - 0.4, BRIDGE.feet[1], b))), rel(0, 0.02 + sag(2.4), end - 0.2)], [rx(-1.5 * (1 - up)), rel(0, -0.02 - 0.3 * (1 - up), 79.9)],
    ]);
    for (const f of BRIDGE.feet) if (b > f && b < f + 0.3) for (let i = 0; i < n(160); i++) mist((Math.random() - 0.5) * 3, 0.05, 65.6, (Math.random() - 0.5) * 2, 0.5, -1, 0.07, 0.3, 0.8);
    if (stage === "step") {
      who("eska", 1.35, 83.4, facing(1.35, 83.4, 0, 70), { hand: { p: [0.25, 1.05, -0.2], q: rx(-1.2) }, turn: 0.1 });
      // She tries the seam with the sole of her boot before she'll let anybody on it.
      const test = b > BRIDGE.boot - 0.2 && b < BRIDGE.ready - 0.4, wave = smooth(BRIDGE.ready - 0.5, BRIDGE.ready - 0.1, b) * (1 - smooth(11, 12, b)), back = smooth(BRIDGE.ready, BRIDGE.ready + 1.6, b);
      who("dockhand", 1.0 + 1.6 * back, 65.1 - 1.2 * back, Math.PI + 0.3 * back, { ...(test ? { phase: 1.3 + 0.5 * Math.sin((b - BRIDGE.boot) * 14), pace: 0.5, nod: 0.5, lean: 0.15 } : {}), ...(wave > 0 ? { hand: { p: [0.36, lerp(1, 1.42, wave), -0.34 + 0.16 * Math.sin(T * 5)], q: rx(-1.2) } } : {}) });
      const s = pr.tavi ?? 0, q = along(QUAY.toShed, s), on = this.going("tavi", s, c.dt) > 0;
      who("tavi", q.x, q.z, s < 0.05 ? facing(q.x, q.z, QUAY.kettle.x, QUAY.kettle.z) : on ? q.h : facing(q.x, q.z, ex, ez), s < 0.05 ? { crouch: 0.42, lean: 0.4, nod: 0.3, hand: { p: [0.12, 0.62 + 0.1 * Math.sin(T * 6), -0.42], q: rx(-1.2) }, left: [-0.12, 0.6 - 0.1 * Math.sin(T * 6), -0.42] } : walk(s, on));
    }
    put("kettle", ry(0.6), rel(QUAY.kettle.x, 0.02, QUAY.kettle.z), 1.15);

    // ——— the market ———
    const craft = stage === "shutters" ? st - (pr.craft ?? 1e9) : stage === "count" ? 1e3 : -1,
      wash = craft > 0 && craft < 900 ? smooth(0.6, 2.2, craft) * (1 - 0.7 * smooth(4, 7, craft)) : 0;
    STALLS.forEach(([x, z], i) => {
      const hid = wash > 0.3 && i === 1;
      who(i % 2 ? "folk" : "folk2", x + 1.6, z + 0.3, -Math.PI / 2 + 0.2 * Math.sin(T * 0.5 + i), { ...holding(0.16, hid ? 1.5 : 0.98, -0.36), crouch: hid ? 0.4 : 0, nod: hid ? 0.5 : 0.15 });
      if (i === 1 && wash > 0) put("washsheet", qmul(ry(Math.PI / 2), rx(-0.9 + 0.2 * Math.sin(T * 17))), rel(x + 1.2, 2.3 - 0.4 * wash, z), 0.9 * wash);
    });
    if (at <= 2) for (const [x, z, h, s] of [[4.5, 60, 2.2, "folk"], [5.6, 60.6, -1.4, "folk2"], [-9, 60.6, 0.6, "folk2"], [6.4, 35, 1.3, "folk"], [25, 63.4, 3, "folk2"]] as const) who(s, x, z, h, { side: 0.04 * Math.sin(T * 0.8 + x), turn: 0.3 * Math.sin(T * 0.4 + z), hand: { p: [0.2, 1 + 0.12 * Math.max(0, Math.sin(T * 1.7 + x)), -0.3], q: rx(-1.2) } });
    for (const [x, z] of [[-9.6, 57], [18.5, 28]] as const) { lamp(x, 0.8, z + 1.4, 1.6 + 0.4 * Math.sin(T * 9 + x)); if (near(x, z, 50)) for (let i = 0; i < n(5); i++) mist(x, 2.7, z, 0.2, 0.9, 0.1, 0.16, 0.13, 3, [0.5, 0.46, 0.42]); }

    // ——— the inspectors' craft: it slides in flat, and only opens to stop ———
    if (craft >= 0 && at <= 2) {
      const k = craft > 900 ? 1 : 1 - (1 - clamp(craft / 3.2, 0, 1)) ** 3, brake = craft > 900 ? 0.4 : smooth(1.3, 2, craft) * lerp(1, 0.4, smooth(4, 6, craft)),
        o = rel(lerp(120, 5, k), 11 + 0.15 * Math.sin(T * 1.3), lerp(96, 52, k)), q = qmul(ry(-0.5 * (1 - k)), rx(0.14 * brake * (1 - smooth(3, 4, craft)))), m = new Float32Array(80);
      matrix(m, 0, q, o);
      FINS.forEach((f, i) => matrix(m, i + 1, qmul(q, rz((i % 2 ? 1 : -1) * 1.45 * (1 - brake))), add(o, qrot(q, f))));
      items.push({ mesh: c.mesh("inspector24"), bones: m });
      const step = craft > 900 ? 1 : smooth(2.6, 4.2, craft);
      put("stepdown", QI, rel(-3.4, lerp(10, 0.1, step), 46.6));
      if (step < 1 && step > 0) for (const dx of [-0.7, 0.7]) c.person("inspector", P.x - 3.4 + dx, P.gy + lerp(10, 0.12, step), P.z + 46.6, -Math.PI / 2, { stance: 0.6 });
      for (let i = 0; i < n(70 * wash); i++) { const a = Math.random() * 6.28; mist(4 + Math.cos(a) * 3, 0.15, 52 + Math.sin(a) * 5, Math.cos(a) * 7, 0.4, Math.sin(a) * 7, 0.3, 0.16, 1.2); }
    }

    // ——— customs ———
    if (!year && near(-18, 46, 48)) this.customs(c, v, { items, put, many, who, lamp, rel, T, P, near, at, cue, r, n, mist });

    // ——— the bells, and the wires to the court ———
    const WIRES: V3[][] = [[[-35.1, 5, 6], [-7, 5.1, 15], [0, 2.2, 22]], [[27.2, 3.9, 2.4], [7, 5.1, 15], [0, 2.2, 22]], [[-6, LOW + 3.5, -18.4], [-3, 0.6, -10.4], [-7, 4.9, 15], [0, 2.2, 22]]];
    const HANG: V3[] = [[-35.1, 4.9, 6], [28.2, 3.7, 2.4], [-6, LOW + 3.2, -18.4]];
    BELLS_OF.forEach((bell, i) => {
      const when = pr[bell.id], age = when === undefined ? -1 : st - when, ago = age - bell.beats[bell.beats.length - 1];
      const swing = age >= 0 && ago < 6 ? 0.5 * Math.exp(-Math.max(0, ago) * 0.7) * Math.sin(age * 7) : 0;
      many("yokebell", [[QI, rel(...HANG[i])], [rx(swing), rel(...HANG[i])]]);
      if (i === 1) put("line7", QI, rel(28.2, 4.4, 2.4), 0.05);
      const path = WIRES[i];
      for (let j = 1; j < path.length; j++) wire(path[j - 1], path[j], 0.022);
      // A light goes down the wire, once for every stroke.
      if (age >= 0) for (const beat of bell.beats) {
        let s = (age - beat - 0.15) * 34;
        if (s < 0 || s > 90) continue;
        for (let j = 1; j < path.length; j++) {
          const l = Math.hypot(path[j][0] - path[j - 1][0], path[j][1] - path[j - 1][1], path[j][2] - path[j - 1][2]);
          if (s < l) { const a = mix(path[j - 1], path[j], s / l), e = mix(path[j - 1], path[j], Math.min(1, (s + 1.6) / l)); wire(a, e, 0.045, "stripe", { glow: 2.4 }); lamp(...a, 1.4); break; }
          s -= l;
        }
      }
    });
    if (near(-32, 6, 46)) this.laundry(c, v, { put, who, rel, T, at, near });
    if (near(33, 3, 40)) this.clinic(c, v, { put, who, lamp, T, at, rel });
    if (near(0, -26, 50)) this.school(c, v, { put, who, T, at, rel });
    this.court(c, v, { put, who, lamp, rel, wire, T, at, near, n, mist });

    // ——— the lift, waiting ———
    if (near(QUAY.lift.x, QUAY.lift.z, 60)) {
      const { x, z } = QUAY.lift;
      put("liftcar", QI, rel(x, LOW, z));
      this.doors(put, rel, stage === "lift" ? 0 : 1);
      lamp(x, LOW + 2.8, z, 1.8);
      if (stage === "lift") {
        const a = pr.stick === undefined ? -1 : st - pr.stick, go = smooth(1.6, 7, a);
        if (a >= 0) put("stick", qmul(rz(Math.PI / 2), QI), rel(x + 0.83, LOW + 1.3, z + 3.02));
        who("assessor", lerp(x + 3.6, x + 12, go), lerp(z + 4.2, z + 15, go), a < 1.4 ? facing(x + 3.6, z + 4.2, x, z + 3) : 2.45, a >= 1.6 && go < 1 ? walk(a * 1.5, true) : { hand: a < 0 ? null : { p: [0.1, 1.25, -0.5], q: rx(-1.2) } }, LOW);
        const s = pr.tavi ?? 0, q = along(QUAY.toLift, s), on = this.going("tavi", s, c.dt) > 0;
        c.person("tavi", P.x + q.x, ground(P.x + q.x, P.z + q.z, P.gy + 0.4), P.z + q.z, on ? q.h : facing(q.x, q.z, ex, ez), walk(s, on));
      }
    }
    void ey;
  }
  private doors(put: Put, rel: Rel, shut: number) {
    const { x, z, hw, hd } = QUAY.lift, o = (1 - shut) * (hw - 0.85);
    put("liftdoor", QI, rel(x + o, LOW, z + hd));
    put("liftdoor", ry(Math.PI), rel(x - o, LOW, z + hd));
  }
  /** Going down: the car stays where it is and everything else goes up. */
  private ride(c: OrrisCtx, v: SunView, o: { put: Put; still: Rel; lamp: (x: number, y: number, z: number, w: number) => void; rel: Rel; down: number; P: Spot3; T: number; lampsNow: number[] }) {
    const { put, still, down, P, T, lampsNow } = o, { x, z } = QUAY.lift, t = v.st - v.props.ride, sh = 0.012 * Math.sin(T * 31) * smooth(2.6, 3, t);
    put("liftcar", QI, still(x, LOW + sh, z));
    this.doors(put, still, smooth(0.4, 1.8, t));
    put("shaft", QI, still(x, LOW + down + 3.4, z));
    put("waterwall", QI, still(x, LOW + down - 27, z), 1, { glow: 0.7 });
    lampsNow.push(...still(x, LOW + 2.8, z), 2.6);
    for (let k = 0; k < 4; k++) { const y = LOW + down + 3.4 - 3.6 - k * 3.3; if (Math.abs(y - LOW - 1.5) < 9) lampsNow.push(...still(x - 4 + k * 2.6, y, z + 6), 2.4); }
    // The second sun is in the water, and turns every bubble into money.
    const w = smooth(24, 32, down);
    if (w > 0) {
      lampsNow.push(...still(x + 1.5 * Math.sin(T * 0.7), LOW + 2, z + 3.7), 3 * w);
      for (let i = 0; i < (c.low ? 1 : 3); i++) if (Math.random() < c.dt * 60 * w) c.puff({ x: P.x + x + (Math.random() - 0.5) * 11, y: P.gy + LOW - 1 + Math.random() * 3, z: P.z + z + 4.18, vx: 0.1 * Math.sin(T * 3 + i), vy: 4.4 + Math.random(), vz: 0, life: 1.3, s0: 0.03 + Math.random() * 0.05, s1: 0.06, r: 1.5, g: 1.12, b: 0.5, a: -0.7, drag: 0 });
    }
    const talk = t > 8 && t < 14 ? 0.12 * Math.sin(T * 2) : 0;
    c.person("tavi", P.x + x - 1.5, P.gy + LOW + 0.02 + sh, P.z + z + 0.9, facing(-1.5, 0.9, 0.4, 3), { hand: { p: [0.2, 1.05 + talk, -0.28], q: rx(-1.2) }, left: [-0.24, 1.3, -0.12], turn: t > 7 ? 0.5 : -0.2, nod: w * -0.1 });
  }
  private customs(c: OrrisCtx, v: SunView, o: CustomsTools) {
    const { put, many, who, lamp, rel, T, near, at, cue, r } = o, st = v.st, pr = v.props, stage = v.stage, ph = stage === "shutters" ? pr.ph ?? 0 : at > 1 ? 4 : 0;
    lamp(-20.6, 3.4, 46, 1.6), lamp(-11.4, 3.4, 46, 1.6);
    if (at >= 1) lamp(-30, 2.9, 46, 2);
    // The shutter: down; halfway once Maro has the crank; and up when the strap goes.
    const half = ph >= 2 ? (ph > 3 ? 1 : smooth(0.4, 2.2, st - pr.crank)) : 0, up = ph >= 3 ? (ph > 3 ? 1 : smooth(0, 1.1, st - pr.openAt)) : 0, y = 1.5 * half + 1.6 * up;
    const slack = 0.02 * Math.sin(T * 30) * (ph === 2 && half < 1 ? 1 : 0);
    put("rollshutter", QI, rel(QUAY.shutter.x, y + slack, QUAY.shutter.z), 1);
    const cut = at > 1 ? 99 : c.age("strap");
    if (cut < 2.4) { const e = Math.max(0, cut); many("lockstrap", [[rx(-1.2 * Math.min(1, e * 4)), rel(QUAY.strap.x + 0.02, 1.4 + 0.3 * e, 46)], [rx(0.8 * Math.min(1, e * 3)), rel(QUAY.strap.x + 0.02, 1.4 - 4.9 * e * e, 46)]]); }
    put("crank", qmul(ry(Math.PI), rx(ph >= 2 ? half * 14 : 0)), rel(QUAY.crank.x - 0.42, 1.3, QUAY.crank.z), 1.2);
    // The baton: Tavi has it, then it is sliding, then it is waiting.
    if (stage === "shutters" && ph === 0) { const k = pr.slid === undefined ? 0 : smooth(0, 0.7, st - pr.slid); put("baton", qmul(ry(1.2 + 2 * k), rx(Math.PI / 2)), rel(lerp(-17.4, QUAY.baton.x, k), 1.09, 50.2)); }
    // The city in small, with a district lit for every bell.
    put("smallcity:0", QI, rel(QUAY.model.x, 0.96, QUAY.model.z), 1.12);
    BELLS_OF.forEach((b, i) => {
      const age = pr[b.id] === undefined ? -1 : st - pr[b.id] - 1.2;
      if (age > 0) put("smallcity:" + (i + 1), QI, rel(QUAY.model.x, 0.96, QUAY.model.z), 1.12, { glow: Math.min(1, age * 0.8), shadow: false }), lamp(QUAY.model.x + Math.cos((i - 0) * 2.094 + 0.8) * 0.5, 1.4, QUAY.model.z + Math.sin(i * 2.094 + 0.8) * 0.5, 0.6 * Math.min(1, age));
    });
    // Who is in here.
    const gone = at > 2;
    if (!gone) {
      const fold = pr.folds === undefined ? -1 : st - pr.folds, face = cue === "r_quay.face" ? r : -1;
      if (at <= 1) {
        // He is measuring the doorway. He has measured every doorway on this street.
        const m = stage === "shutters" && ph < 2, said = face >= 0 ? smooth(3.4, 4.2, face) : ph > 0 ? 1 : 0, ax = ph >= 2 ? -20.2 : -21.2, az = ph >= 2 ? 41.8 : 46.5;
        who("assessor", ax, az, m || at === 0 ? -Math.PI / 2 + (face >= 0 ? 0.55 * smooth(0.5, 1.1, face) * (1 - said) : 0) : facing(ax, az, -23, 46), { hand: { p: [0.2, 1.22 - 0.28 * said, -0.44], q: rx(-1.2) }, turn: face >= 0 ? 0.25 * (1 - said) : 0.12 * Math.sin(T * 0.5), nod: face >= 0 ? 0.34 * said : 0.05, lean: 0.03 });
        if (face >= 0) lamp(ax - 1.3, 2.0, az + 0.9, 1.1);
        const hq = qmul(ry(Math.PI / 2), rx(-0.25 + 0.5 * said));
        put("stick", hq, rel(ax - 0.44, 1.1 - 0.28 * said, az - 0.2), 0.9);
      } else who("assessor", -14.6, 42.4, facing(-14.6, 42.4, QUAY.model.x, QUAY.model.z) + (fold > 0 ? 0.9 : 0), { nod: 0.4, hand: { p: [0.18, fold > 1 ? 0.9 : 1.16, -0.4], q: rx(-1.2) } });
    }
    const guard = stage === "shutters" && ph === 0 && st - (pr.craft ?? 1e9) > 4.2;
    if (guard) who("inspector", -9.6, 45.4, -Math.PI / 2, { stance: 0.7, ...holding(0.16, 1.1, -0.3) }), who("inspector", -9.4, 47.4, -Math.PI / 2, { stance: 0.7, ...holding(0.16, 1.1, -0.3), turn: 0.2 });
    if (stage === "shutters") who("tavi", -16.6 + (ph > 1 ? 0.6 : 0), 51.6, facing(-16.6, 51.6, near(-16, 46, 3) ? -16 : c.eye[0] - o.P.x, c.eye[2] - o.P.z), holding(0.2, 1.1, -0.42));
    if (at <= 2) {
      const cranking = ph === 2 && half < 1;
      who("maro", QUAY.crank.x + 0.5, QUAY.crank.z + 0.3, ph >= 2 || at === 2 ? -Math.PI / 2 : facing(-22.8, 49.4, -21.2, 46.5), cranking ? { hand: { p: [0.2, 1.2 + 0.24 * Math.sin(T * 9), -0.4 + 0.2 * Math.cos(T * 9)], q: rx(-1.2) }, left: [-0.1, 1.2, -0.42], lean: 0.2 } : { hand: { p: [0.18, 1, -0.24], q: rx(-1.2) }, turn: -0.2 });
    }
    // Everybody downstairs. Nobody speaks; they are holding hands because somebody told them to.
    if ((ph >= 2 && half > 0.2) || at > 1) SEATS.forEach((s, i) => {
      if ((c.low && i % 2) || (at > 1 && (i * 7) % 5 < at - 1)) return;
      const child = i % 7 === 3, a = ph === 3 && pr.inAt !== undefined ? smooth(0, 2, st - pr.inAt - (i % 6) * 0.2) : 0, h = Math.PI / 2;
      who(["folk", "folk2", "teacher", "folk2", "folk"][i % 5], s.x, s.z, h, { sit: 1, scale: child ? 0.72 : 0.97 + (i % 3) * 0.02, hand: { p: [0.42, 0.62, -0.2], q: rx(-1.2) }, left: [-0.42, 0.62, -0.2], nod: lerp(0.34, 0.02, a), turn: a * clamp(facing(s.x, s.z, c.eye[0] - o.P.x, c.eye[2] - o.P.z) - h, -0.9, 0.9), side: 0.015 * Math.sin(T * 0.9 + i) });
    });
  }
  private laundry(c: OrrisCtx, v: SunView, o: { put: Put; who: Who; rel: Rel; T: number; at: number; near: (x: number, z: number, d: number) => boolean }) {
    const { put, who, rel, T, at } = o, pr = v.props, st = v.st, up = pr.sheet === undefined ? (at > 2 ? 99 : -1) : st - pr.sheet;
    QUAY.clips.forEach((k, i) => { if (!pr[k.id] && at === 2) put("clip", ry(0.4 * i), rel(k.x - 0.1, 1.3, k.z), 1.5, { glow: 0.5 }); });
    // The great sheets in front of the bell: held by two clips, and then by nothing.
    if (up < 5) for (const z of [3.3, 8.7]) {
      const i = z > 6 ? 1 : 0, loose = pr["clip" + i] && up < 0 ? 0.35 : 0, e = Math.max(0, up);
      put("washsheet", qmul(ry(Math.PI / 2), rx(loose * Math.sin(T * 5) - 1.35 * smooth(0, 0.7, e))), rel(-30.4 + 9 * e * e * 0.35, 2.7 + 5.4 * e, z), 1.15);
    }
    const rise = up < 0 ? 0 : smooth(0, 1.4, up) * (0.35 + 0.65 * (1 - smooth(4, 9, up)));
    for (let line = 0; line < (c.low ? 2 : 4); line++) for (let i = 0; i < 13; i++) {
      const w = 0.16 * Math.sin(T * 2.1 + i * 0.7 + line) + 0.05;
      put("shirt:" + ((i + line) % 3), qmul(ry(Math.PI / 2), rx(-w - 2.1 * rise * (0.7 + 0.3 * Math.sin(T * 7 + i + line * 2)))), rel(-22.6 - line * 1.4, 2.5, -3.2 + i * 1.52), 1.1, { shadow: line < 2 });
    }
    who("folk2", -34.6, 2.2, 0.7, { hand: { p: [0.2, 1.1 + 0.1 * Math.sin(T * 3), -0.4], q: rx(-1.2) }, left: [-0.2, 1.1 - 0.1 * Math.sin(T * 3), -0.4], lean: 0.3 });
  }
  private clinic(c: OrrisCtx, v: SunView, o: { put: Put; who: Who; lamp: (x: number, y: number, z: number, w: number) => void; T: number; at: number; rel: Rel }) {
    const { put, who, lamp, T, at, rel } = o, pr = v.props, st = v.st, s = at > 2 ? 5 : pr.cart ?? 0, x = QUAY.cart.x0 - s, z = QUAY.cart.z, on = this.going("cart", s, c.dt) > 0;
    lamp(33.4, 3.7, 3.4, 1.8);
    put("oxycart", QI, rel(x, 0, z));
    who("medic", x + 1.42, z, -Math.PI / 2, { ...holding(0.2, 0.96, -0.4), lean: 0.16, ...(on ? walk(s * 1.2, true) : {}) });
    // Whoever it is for: propped up at the edge of the ward, with a hand free for a rope.
    const ring = pr.reach === undefined ? -1 : st - pr.reach, pull = smooth(1.2, 1.9, ring) * (1 - smooth(2.6, 3.4, ring));
    who("folk2", 28.4, 3.9, -0.5, { sit: 1, hand: { p: [0.2, lerp(0.7, 1.3 - 0.3 * smooth(2, 2.3, ring), pull), -0.32], q: rx(-1.2) }, left: [-0.22, 0.6, -0.24], nod: 0.2 * (1 - pull) });
    put("line7", QI, rel(28.45, 1.4 - 0.2 * pull, 3.3), 0.02);
    who("folk", 33, 8.5, 0, { sit: 1, nod: 0.4 }, 0.25);
    void T;
  }
  private school(c: OrrisCtx, v: SunView, o: { put: Put; who: Who; T: number; at: number; rel: Rel }) {
    const { put, who, T, at, rel } = o, pr = v.props, st = v.st, rung = pr.bell2 === undefined ? -1 : st - pr.bell2, held = !!pr.clap && pr.tool === 0, ears = held || (rung >= 0 && rung < 2.4 && at === 2) ? 1 : 0;
    if (!pr.clap && at <= 2) put("clapper", ry(1.2), rel(QUAY.clapper.x, LOW, QUAY.clapper.z), 1.1, { glow: 0.3 });
    // The teacher keeps the baton the way you would keep somebody's umbrella.
    const tx = 4.7, tz = -21.8;
    who("teacher", tx, tz, facing(tx, tz, c.eye[0] - (rel(0, 0, 0)[0] + c.eye[0]), c.eye[2] - (rel(0, 0, 0)[2] + c.eye[2])), { hand: { p: [0.2, 1.1, -0.3], q: rx(-1.2) }, left: [-0.2, 1.05, -0.26] }, LOW);
    if (held) put("baton", rx(0.3), rel(tx + 0.3, LOW + 0.72, tz + 0.3));
    for (let i = 0; i < (c.low ? 4 : 8); i++) {
      const x = -5.6 + (i % 4) * 1.25, z = i < 4 ? -28.4 : -31, up = rung > 0.6 && rung < 5 ? Math.max(0, Math.sin(T * 7 + i)) * 0.06 : 0;
      who(i % 2 ? "folk2" : "folk", x, z, Math.PI, { sit: 1, scale: 0.7 + (i % 3) * 0.03, hand: { p: ears ? [0.17, 1.5, -0.04] : [0.18, 0.62, -0.3], q: rx(-1.2) }, left: ears ? [-0.17, 1.5, -0.04] : [-0.18, 0.62, -0.3], nod: ears ? 0.4 : 0.1, turn: 0.3 * Math.sin(T * 0.6 + i * 1.3) }, LOW + up);
    }
  }
  private court(c: OrrisCtx, v: SunView, o: { put: Put; who: Who; lamp: (x: number, y: number, z: number, w: number) => void; rel: Rel; wire: (a: V3, b: V3, t: number, m?: string, more?: Partial<Item>) => void; T: number; at: number; near: (x: number, z: number, d: number) => boolean; n: (r: number) => number; mist: Mist }) {
    const { put, who, lamp, rel, wire, T, at, n, mist } = o, pr = v.props, st = v.st, stage = v.stage;
    for (const x of [-7, 7]) for (const z of [15, 29]) lamp(x, 4.5, z, 1.2);
    // The cloth in its throat.
    const out = at > 2 ? 99 : pr.cloth === undefined ? -1 : st - pr.cloth;
    if (out < 1.2) { const e = Math.max(0, out); put("cloth", rx(e * 2), rel(0.1 + e * 0.6, 1.92 + 0.3 * e - 1.6 * e * e, 22.25 + e * 0.9), 1.25); }
    const sending = stage === "stay" && pr.done2 === undefined && !pr.loose;
    if (at >= 3 || out > 1.2) lamp(0, 2.3, 22, sending ? 2 + 0.6 * Math.sin(T * 12) : 1.2);
    QUAY.clamps.forEach((k, i) => {
      const s = Math.sign(k.x), off = stage === "stay" && pr.loose === i + 1;
      put("clamp2", off ? qmul(ry(s < 0 ? Math.PI : 0), rz(1.2 + 0.2 * Math.sin(T * 4))) : ry(s < 0 ? Math.PI : 0), rel(off ? s * 1.5 : s * 1.12, off ? 0.42 : 1.24, 22), 1.3, { glow: off ? 1.5 : 0.2 });
      if (off) for (let j = 0; j < n(26); j++) c.puff({ x: rel(0, 0, 0)[0] + c.eye[0] + s * 1.2, y: rel(0, 0, 0)[1] + c.eye[1] + 1.2, z: rel(0, 0, 0)[2] + c.eye[2] + 22, vx: s * Math.random() * 2, vy: 1 + Math.random() * 2, vz: (Math.random() - 0.5) * 2, life: 0.35, s0: 0.02, s1: 0.006, r: 3, g: 1.8, b: 0.6, a: -1, drag: 1, fall: 9 });
    });
    void mist;
    if (stage === "stay" || stage === "lift") {
      // Somebody a long way off is holding the other end together with her hands.
      who("dockhand", 7.5, 13.9, 0.2, { hand: { p: [0.1, 1.72, -0.3], q: rx(-1.2) }, left: [-0.1, 1.6, -0.3], lean: -0.05 });
      wire([7.4, 1.7, 13.6], [7, 5.1, 15], 0.02);
      who("maro", 1.6, 20.3, facing(1.6, 20.3, 0, 22), { ...holding(0.16, 1.24, -0.4), nod: 0.1 });
    }
    if (stage === "count") who("tavi", -1.9, 19.7, facing(-1.9, 19.7, c.eye[0] - (rel(0, 0, 0)[0] + c.eye[0]), c.eye[2] - (rel(0, 0, 0)[2] + c.eye[2])), { hand: { p: [0.2, 1.1, -0.3], q: rx(-1.2) } });
    if (stage === "stay") who("tavi", -1.6, 20.2, facing(-1.6, 20.2, 0, 22), { ...holding(0.18, 1.3, -0.42), nod: 0.15, crouch: 0.05 });
  }
}
export type Rel = (x: number, y: number, z: number) => V3;
type Put = (mesh: string, q: Q4, o: V3, s?: number, more?: Partial<Item>) => void;
type Who = (style: string, x: number, z: number, h: number, body?: Partial<Body>, y?: number) => void;
type Mist = (x: number, y: number, z: number, vx: number, vy: number, vz: number, s: number, a: number, life?: number, col?: V3) => void;
type CustomsTools = { items: Item[]; put: Put; many: (mesh: string, list: [Q4, V3][], more?: Partial<Item>) => void; who: Who; lamp: (x: number, y: number, z: number, w: number) => void; rel: Rel; T: number; P: Spot3; near: (x: number, z: number, d: number) => boolean; at: number; cue: string; r: number; n: (r: number) => number; mist: Mist };
export function rodOf(a: V3, b: V3, thick: number): Float32Array {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, y: V3 = [d[0] / l, d[1] / l, d[2] / l], s: V3 = Math.abs(y[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0],
    k: V3 = [y[1] * s[2] - y[2] * s[1], y[2] * s[0] - y[0] * s[2], y[0] * s[1] - y[1] * s[0]], n = Math.hypot(...k) || 1, x: V3 = [k[0] / n, k[1] / n, k[2] / n],
    z: V3 = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  return new Float32Array([x[0] * thick, x[1] * thick, x[2] * thick, 0, d[0], d[1], d[2], 0, z[0] * thick, z[1] * thick, z[2] * thick, 0, a[0], a[1], a[2], 1]);
}
export const QUAY_WANT = [
  "place:quay", "canyon", "tracks", "bed", "silver", "berthdoor", "heronship", "gangway", "kettle", "rollshutter", "lockstrap", "crank", "baton", "inspector24", "stepdown", "yokebell", "clapper", "washsheet", "shirt:0", "shirt:1", "shirt:2", "clip", "oxycart", "cloth", "clamp2", "stick",
  "smallcity:0", "smallcity:1", "smallcity:2", "smallcity:3", "liftcar", "liftdoor", "shaft", "waterwall", "line7", "stripe", "orris:0", "orris:1",
  ...["eska", "tavi", "maro", "assessor", "teacher", "medic", "dockhand", "inspector", "inspector:bare", "folk", "folk2"].map((p) => "person:" + p), "person:ren:bare", "person:blade1:bare", "person:blade2:bare", "person:blade3:bare",
];

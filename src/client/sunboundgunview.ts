/**
 * SUNBOUND: how guns and gear are held and seen. What is in the player's own hands (raised, aimed,
 * refilled, kicked by a shot), the thread of light a shot leaves, the arc of a throw and ground
 * gone soft. Numbers in, poses and vertices out: only sunboundscene.ts puts them on the screen.
 */
import { TUNING, add, clamp, cross, len, mix3, mul, norm, qmul, qrot, smooth, sub, type Q4, type SunView, type V3 } from "../shared/sunbound.ts";
import { GUN, POOL, isGun, type ArmId, type GunId } from "../shared/sunboundarms.ts";
import { matrix, rx, ry, rz } from "./sunboundpose.ts";

/** A gun's barrel lies along +y with +z up: this points it the way an eye looks. */
export const LEVEL: Q4 = rx(-Math.PI / 2);
/** Where a shot leaves, where the other hand goes, and how far the handle leans back. */
export const PARTS: Record<GunId, { muzzle: V3; fore: V3; lean: number; bones: number }> = {
  glass: { muzzle: [0, 0.46, 0.084], fore: [0, 0.262, 0.016], lean: 0.26, bones: 7 },
  noon: { muzzle: [0, 0.99, 0.074], fore: [0, 0.31, 0.046], lean: 0.3, bones: 5 },
  // Bolted to a ship: its own view draws it, and these only keep the tables whole.
  helion: { muzzle: [0, 2.2, 0], fore: [0, 0.2, 0], lean: 0, bones: 4 },
};
/** The handle in view space: from the hip, and raised so the sights meet the eye. */
const HIP: Record<GunId, V3> = { glass: [0.155, -0.2, -0.42], noon: [0.15, -0.215, -0.36], helion: [0, -0.4, -0.5] },
  EYE: Record<GunId, V3> = { glass: [0, -0.166, -0.44], noon: [0, -0.127, -0.2], helion: [0, -0.4, -0.5] };
/** How stiffly each settles after a shot, and how hard it is thrown back. */
const SPRING: Record<GunId, [number, number, number]> = { glass: [430, 31, 2.1], noon: [150, 17, 3.3], helion: [620, 34, 1.1] };

/** What the player's own hands are doing with a gun. It follows the server's word and fills in the movement between. */
export class GunHand {
  /** What is seen in the hands: putting one thing away takes a moment. */
  shown: ArmId = "blade";
  /** 0 out of sight below, 1 ready. */
  up = 1;
  aim = 0;
  /** Thrown back (m), and how far the view climbs with it (radians). */
  kick = 0;
  climb = 0;
  /** A light running over it: a shot, or full again. */
  glint = 0;
  /** The other hand throwing: 1 as it begins. */
  fling = 0;
  /** Drinking, eased. */
  sip = 0;
  private kv = 0;
  private cv = 0;
  private run = 0;
  step(v: SunView, dt: number) {
    const want = v.kit.arm;
    // A cut brings the steel at once.
    if (want === "blade" && this.shown !== "blade" && v.sw) {
      this.shown = "blade";
      this.up = 1;
    }
    if (this.shown !== want) {
      this.up -= dt / 0.11;
      if (this.up <= 0) {
        this.up = 0;
        this.shown = want;
      }
    } else this.up = Math.min(1, this.up + dt / 0.17);
    const gun = isGun(this.shown) ? this.shown : null;
    this.aim += ((gun && want === gun ? v.kit.aim : 0) - this.aim) * (1 - Math.exp(-dt / 0.03));
    this.sip += ((v.kit.drink > 0 ? 1 : 0) - this.sip) * (1 - Math.exp(-dt / 0.09));
    this.glint *= Math.exp(-dt * 7);
    this.fling = Math.max(0, this.fling - dt / 0.36);
    const fast = clamp((v.speed - TUNING.walk * 1.15) / (TUNING.sprint - TUNING.walk * 1.15), 0, 1) * (1 - this.aim);
    this.run += (fast - this.run) * (1 - Math.exp(-dt * 7));
    const [K, C] = SPRING[gun ?? "glass"];
    for (let left = dt; left > 0; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      this.kv += (-K * this.kick - C * this.kv) * h;
      this.kick += this.kv * h;
      this.cv += (-190 * this.climb - 23 * this.cv) * h;
      this.climb += this.cv * h;
    }
  }
  fire(id: GunId) {
    this.kv += SPRING[id][2] * (1 - 0.35 * this.aim);
    this.cv += GUN[id].kick * 34;
    this.glint = 1;
  }
  /** Handle and turn in view space. `side` is the hand it is in. */
  place(v: SunView, side: 1 | -1, sway: V3, time: number): { at: V3; q: Q4 } {
    const id = this.shown as GunId,
      a = smooth(0, 1, this.aim),
      k = v.kit,
      up = smooth(0, 1, this.up),
      h = HIP[id];
    let at: V3 = mix3([h[0] * side, h[1], h[2]], EYE[id], a);
    at = add(at, mul(sway, 1 - 0.75 * a));
    let yaw = -k.off[0] - side * 0.03 * (1 - a),
      pitch = k.off[1] + this.kick * (id === "noon" ? 1.5 : 1.9),
      roll = -side * 0.06 * (1 - a);
    at = add(at, [k.off[0] * 0.14, k.off[1] * 0.1 + this.kick * 0.16, this.kick]);
    // Turned over like the hourglass it is, while the sand runs in.
    const t = id === "glass" && k.load > 0 ? smooth(0, 0.16, k.load) * (1 - smooth(0.84, 1, k.load)) : 0;
    pitch += t * (1.12 + 0.05 * Math.sin(time * 23));
    roll += t * side * 0.55;
    at = add(at, [-side * 0.05 * t, -0.03 * t, 0.05 * t]);
    // Carried across the body on the run.
    const r = this.run * (1 - t);
    yaw += side * 0.62 * r;
    pitch -= 0.34 * r;
    roll += side * 0.3 * r;
    at = add(at, [-side * 0.03 * r, -0.03 * r, 0.03 * r]);
    // Below the view while it is being changed; low while drinking.
    const down = Math.max(1 - up, this.sip * 0.45);
    pitch -= 0.95 * down;
    at = add(at, [0, -0.36 * down, 0.1 * down]);
    return { at, q: qmul(qmul(ry(yaw), rx(pitch)), qmul(rz(roll), LEVEL)) };
  }
}
/** Matrices for a gun's parts: the gun itself, then its shots (gone once spent), then its lens. */
export function gunBones(id: GunId, q: Q4, p: V3, left: number, s = 1): Float32Array {
  const n = PARTS[id].bones,
    out = new Float32Array(n * 16);
  for (let i = 0; i < n; i++) matrix(out, i, q, p, i > 0 && i <= GUN[id].mag && i > left ? 0 : s);
  return out;
}
/** The same gun in the hand of a body seen from outside: everything follows that hand's joint. */
export function gunOn(id: GunId, hand: Float32Array, s = 1): Float32Array {
  const n = PARTS[id].bones,
    out = new Float32Array(n * 16);
  for (let i = 0; i < n; i++) {
    out.set(hand, i * 16);
    for (let j = 0; j < 11; j++) out[i * 16 + j] *= s;
  }
  return out;
}
/** How a body holds a gun: its right hand in its own frame, and where along the barrel the left one goes. */
export function gunHold(id: GunId, aim: number, pitch: number, off: readonly [number, number], kick = 0) {
  const a = smooth(0, 1, aim),
    pivot: V3 = [0.12, 1.4, 0],
    up = rx(pitch * 0.9 + off[1]);
  const p = mix3([0.19, 1.12, -0.24], [0.1, 1.42, -0.3], a);
  return { hand: { p: add(add(pivot, qrot(up, sub(p, pivot))), [0, 0, kick]), q: qmul(qmul(ry(-off[0]), up), LEVEL) }, fore: PARTS[id].fore[1], twist: -0.35 * (0.5 + 0.5 * a), lean: 0.05 };
}

// ——— light and lines in the world ———
/** What a shot leaves in the air. World places; `t` is when it was drawn first. */
export type Thread = { a: V3; b: V3; t: number; k: "glass" | "noon" | "bolt" | "helion"; /** From the player's own gun: it stays at the mouth of it. */ own?: boolean };
export const LASTS = { glass: 0.34, noon: 0.42, bolt: 0.2, helion: 0.42 };
const NOTHING: V3 = [0, 0, 0];
/** Loose triangles for the renderer's strip pass: position from the eye 3, premultiplied colour 4. */
export class Strips {
  out: number[] = [];
  private eye: V3;
  private hdr: number;
  constructor(eye: V3, hdr: number) {
    this.eye = eye;
    this.hdr = hdr;
  }
  put(p: V3, c: V3, a = 0) {
    this.out.push(p[0], p[1], p[2], c[0] * this.hdr, c[1] * this.hdr, c[2] * this.hdr, a);
  }
  /** A glowing line that always faces the eye, bright along the middle and nothing at the edges. */
  line(a: V3, b: V3, wa: number, wb: number, ca: V3, cb: V3) {
    const p = sub(a, this.eye),
      q = sub(b, this.eye),
      d = sub(q, p);
    let u = cross(d, p),
      v = cross(d, q);
    // Looking straight along it: nothing to see from the side.
    if (len(u) < 1e-6 || len(v) < 1e-6) return;
    u = mul(norm(u), wa);
    v = mul(norm(v), wb);
    for (const s of [-1, 1]) {
      const e = add(p, mul(u, s)),
        f = add(q, mul(v, s));
      this.put(e, NOTHING), this.put(f, NOTHING), this.put(q, cb);
      this.put(e, NOTHING), this.put(q, cb), this.put(p, ca);
    }
  }
  thread(s: Thread, now: number) {
    const age = now - s.t,
      d = sub(s.b, s.a),
      l = len(d);
    if (l < 0.05) return;
    const n = mul(d, 1 / l),
      at = (k: number): V3 => add(s.a, mul(n, k)),
      // Never thinner than a hair on the screen, however far off.
      wide = (p: V3, w: number) => Math.max(w, 0.0013 * len(sub(p, this.eye)));
    if (s.k === "glass") {
      // A slug of molten glass: quick enough to be a streak, slow enough to be seen going.
      const head = Math.min(l, 190 * age + 3),
        tail = Math.max(0, Math.min(l, 190 * age - 5)),
        f = 1 - smooth(0.6, 1, age / LASTS.glass);
      if (tail < l - 0.02) this.line(at(tail), at(head), wide(at(tail), 0.01), wide(at(head), 0.026), [0.9 * f, 0.36 * f, 0.08 * f], [7 * f, 3.6 * f, 1.2 * f]);
      // And the heat it leaves.
      const h = 0.32 * (1 - age / LASTS.glass) ** 2;
      if (head > 0.3) this.line(at(0), at(head), 0.008, wide(at(head), 0.012), [h, h * 0.5, h * 0.18], [h, h * 0.5, h * 0.18]);
      return;
    }
    if (s.k === "helion") {
      // A bar of hot light that crosses half a mile while it is being looked at.
      const head = Math.min(l, 1500 * age + 6), tail = clamp(1500 * age - 46, 0, l), f = 1 - smooth(0.75, 1, age / LASTS.helion);
      if (tail < l - 0.5) this.line(at(tail), at(head), wide(at(tail), 0.02), wide(at(head), 0.09), [4 * f, 1.5 * f, 0.4 * f], [12 * f, 7 * f, 2.6 * f]);
      return;
    }
    const f = clamp(1 - age / LASTS[s.k], 0, 1);
    if (s.k === "noon") {
      const c = f * f,
        w = 0.5 + 0.5 * f;
      // A whole noon let go at once: white in the middle, and wide.
      const far = at(l);
      this.line(at(0), far, 0.05 * w, wide(far, 0.12 * w), [5 * c, 2.5 * c, 0.8 * c], [4 * c, 2 * c, 0.7 * c]);
      this.line(at(0), far, 0.014 * w, wide(far, 0.034 * w), [13 * c, 11 * c, 7 * c], [13 * c, 11 * c, 7 * c]);
    } else this.line(at(0), at(l), wide(at(0), 0.03 * f + 0.004), wide(at(l), 0.03 * f + 0.004), [9 * f, 3 * f, 0.8 * f], [9 * f, 3 * f, 0.8 * f]);
  }
  /** Light in the air round a bright thing: brightest in the middle, nothing at the rim. `up` and `right` face the eye. */
  halo(at: V3, r: number, col: V3, n = 26) {
    const c = sub(at, this.eye),
      f = norm(c),
      right = norm(Math.abs(f[1]) > 0.95 ? cross(f, [1, 0, 0]) : cross(f, [0, 1, 0])),
      up = cross(right, f);
    const rows: [number, number][] = [[0, 1], [0.12, 0.62], [0.3, 0.26], [0.6, 0.07], [1, 0]];
    const P = (i: number, k: number): V3 => {
      const u = (i / n) * Math.PI * 2;
      return add(c, add(mul(right, Math.cos(u) * r * k), mul(up, Math.sin(u) * r * k)));
    };
    for (let j = 0; j + 1 < rows.length; j++) {
      const [k0, g0] = rows[j],
        [k1, g1] = rows[j + 1],
        c0 = mul(col, g0),
        c1 = mul(col, g1);
      for (let i = 0; i < n; i++) {
        const a = P(i, k0),
          b = P(i + 1, k0),
          d = P(i + 1, k1),
          e = P(i, k1);
        this.put(a, c0), this.put(b, c0), this.put(d, c1);
        this.put(a, c0), this.put(d, c1), this.put(e, c1);
      }
    }
  }
  /** A ring lying on whatever is under it. */
  ring(c: V3, r: number, w: number, col: V3, a: number, floor: (x: number, z: number) => number, n = 44) {
    const at = (i: number, k: number): V3 => {
      const u = (i / n) * Math.PI * 2,
        x = c[0] + Math.cos(u) * k,
        z = c[2] + Math.sin(u) * k;
      return sub([x, floor(x, z) + 0.035, z], this.eye);
    };
    for (let i = 0; i < n; i++) {
      const p = at(i, r),
        q = at(i + 1, r);
      for (const s of [-1, 1]) {
        const e = at(i, r + w * s),
          f = at(i + 1, r + w * s);
        this.put(e, NOTHING), this.put(f, NOTHING), this.put(q, col, a);
        this.put(e, NOTHING), this.put(q, col, a), this.put(p, col, a);
      }
    }
  }
  /** Ground a blow will cover: its edge, and a second one growing out to meet it. `wide` is half its angle; `h` the way it faces. */
  reachOf(c: V3, r: number, h: number, wide: number, f: number, col: V3, floor: (x: number, z: number) => number) {
    const whole = wide > 3,
      n = whole ? 52 : 26,
      at = (i: number, k: number): V3 => {
        const a = whole ? (i / n) * Math.PI * 2 : h + (i / n - 0.5) * 2 * wide,
          x = c[0] + Math.sin(a) * k,
          z = c[2] - Math.cos(a) * k;
        return sub([x, floor(x, z) + 0.05, z], this.eye);
      };
    // Part light, part paint: on sand in full sun light alone would wash out.
    const band = (k0: number, k1: number, c0: V3, c1: V3, a0 = 0, a1 = 0) => {
      for (let i = 0; i < n; i++) {
        const a = at(i, k0),
          b = at(i + 1, k0),
          d = at(i + 1, k1),
          e = at(i, k1);
        this.put(a, c0, a0), this.put(b, c0, a0), this.put(d, c1, a1);
        this.put(a, c0, a0), this.put(d, c1, a1), this.put(e, c1, a1);
      }
    };
    const edge = mul(col, 0.5 + 0.5 * f);
    band(r - 0.34, r - 0.05, NOTHING, edge, 0, 0.75);
    band(r - 0.05, r + 0.03, edge, edge, 0.75, 0.75);
    band(r + 0.03, r + 0.07, edge, NOTHING, 0.75, 0);
    // What has filled so far: when it reaches the edge, the blow lands.
    const g = 0.4 + (r - 0.4) * f;
    band(Math.max(0.2, g - 0.9), g, NOTHING, mul(col, 0.16 + 0.22 * f), 0, 0.2 + 0.25 * f);
    if (!whole)
      for (const i of [0, n]) this.line(add(at(i, 0.5), this.eye), add(at(i, r), this.eye), 0.02, 0.04, NOTHING, edge);
  }
  /** Sand shaken until it runs: a dark, wet-looking round with rings travelling in to the middle. `f` is how much of its time is left. */
  pool(c: V3, f: number, now: number, floor: (x: number, z: number) => number) {
    const age = (1 - f) * POOL.life,
      open = smooth(0, 0.35, age),
      a = 0.8 * open * smooth(0, 0.14, f),
      n = 30,
      R = POOL.r * open;
    if (R < 0.05) return;
    const at = (i: number, k: number): V3 => {
      const u = (i / n) * Math.PI * 2 + 0.16 * Math.sin(now * 1.7 + k * 3),
        r = R * k * (1 + 0.035 * Math.sin(i * 2.1 + now * 2.3)),
        x = c[0] + Math.cos(u) * r,
        z = c[2] + Math.sin(u) * r;
      return sub([x, floor(x, z) + 0.028, z], this.eye);
    };
    const shade = (k: number) => a * (1 - smooth(0.72, 1, k));
    const lay = (p: V3, k: number) => this.put(p, mul([0.075, 0.038, 0.017], shade(k)), shade(k));
    const rows = [0, 0.45, 0.8, 1];
    for (let j = 0; j + 1 < rows.length; j++)
      for (let i = 0; i < n; i++) {
        const p = at(i, rows[j]),
          q = at(i + 1, rows[j]),
          s = at(i + 1, rows[j + 1]),
          t = at(i, rows[j + 1]);
        lay(p, rows[j]), lay(q, rows[j]), lay(s, rows[j + 1]);
        lay(p, rows[j]), lay(s, rows[j + 1]), lay(t, rows[j + 1]);
      }
    for (let i = 0; i < 3; i++) {
      const k = 1 - ((now * 0.42 + i / 3) % 1),
        g = 0.24 * a * Math.sin(Math.PI * k);
      this.ring(c, R * k * 0.95 + 0.05, 0.09, [g, g * 0.62, g * 0.36], 0, floor, 30);
    }
  }
  /** The path of a throw, in dashes, and a ring where it lands. */
  arc(path: V3[], r: number, now: number, floor: (x: number, z: number) => number) {
    const n = path.length;
    for (let i = 1; i < n; i++) {
      if ((i + Math.floor(now * 18)) % 3 === 0) continue;
      const f = smooth(0, 5, i) * 0.85;
      this.line(path[i - 1], path[i], 0.006 + 0.0011 * i, 0.006 + 0.0011 * i, [1.5 * f, 0.95 * f, 0.42 * f], [1.5 * f, 0.95 * f, 0.42 * f]);
    }
    const end = path[n - 1];
    if (!end) return;
    this.ring(end, 0.16, 0.05, [2.2, 1.5, 0.7], 0, floor, 18);
    this.ring(end, r, 0.07, [1.5, 0.95, 0.42], 0, floor);
  }
}
/** A thrown stone turns as it goes. */
export const tumble = (t: number, i: number): Q4 => qmul(ry(t * 5 + i), rx(t * 11));
export const poseOf = (id: GunId, q: Q4): { axis: V3; along: V3 } => ({ axis: qrot(q, [0, -Math.sin(PARTS[id].lean), Math.cos(PARTS[id].lean)]), along: qrot(q, [0, 1, 0]) });

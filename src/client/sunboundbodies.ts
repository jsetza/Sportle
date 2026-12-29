/**
 * SUNBOUND, Reenacted: a soldier in the crowd as something with weight. Their company says where
 * they ought to be; they get there on foot, no faster than somebody in boots can, turn as they go,
 * and keep off each other. In a fight each squares up to one opponent, and the two of them trade
 * blows in the same time: one strikes, the other guards or is knocked back. Whoever dies near an
 * explosion is thrown by it, turns over in the air, hits the ground and lies there.
 * Pictures only: who falls is on the server's roll. Metres from the middle of the shore.
 */
import { clamp, qaxis, qmul, wrap, type Q4, type V3 } from "../shared/sunbound.ts";
import { seeded } from "../shared/sunboundfleet.ts";

export const GAIT = { run: 4.4, late: 6.4, gain: 13, turn: 7.5, /** Further off than this from where they should be, they were never seen to go there (m). */ lost: 22, apart: 0.62 } as const;
export type Walker = { id: number; x: number; z: number; vx: number; vz: number; h: number; seen: number; /** Where they are wanted, and which way they would face there. */ tx: number; tz: number; th: number; fights: boolean; /** Whoever they are fighting, or -1. */ foe: number; /** Knocked back by a blast: seconds until they have their feet again. */ reel: number };
export class Bodies {
  private all = new Map<number, Walker>();
  private tick = 0;
  clear() { this.all.clear(); }
  get(id: number): Walker | undefined { return this.all.get(id); }
  get size() { return this.all.size; }
  begin() { this.tick++; }
  /** Somebody near enough to be looked at, and where their company wants them. */
  want(id: number, x: number, z: number, h: number, fights: boolean): Walker {
    let b = this.all.get(id);
    if (!b || this.tick - b.seen > 6 || Math.hypot(b.x - x, b.z - z) > GAIT.lost) this.all.set(id, (b = { id, x, z, vx: 0, vz: 0, h, seen: 0, tx: x, tz: z, th: h, fights, foe: -1, reel: 0 }));
    b.seen = this.tick;
    b.tx = x; b.tz = z; b.th = h; b.fights = fights;
    if (!fights) b.foe = -1;
    return b;
  }
  /** Something went off, `s` metres across: whoever is near and still standing is pushed away from it. */
  blast(x: number, z: number, s: number) {
    const far = 4 + s * 3.4;
    for (const b of this.all.values()) {
      const dx = b.x - x, dz = b.z - z, d = Math.hypot(dx, dz) || 1;
      if (d > far) continue;
      const k = 1 - d / far, w = 7.5 * k * Math.min(1.5, Math.sqrt(s / 2.4));
      b.vx += (dx / d) * w; b.vz += (dz / d) * w;
      b.reel = Math.max(b.reel, 0.35 + 1.15 * k);
    }
  }
  /** Everybody asked about since `begin`, moved on by `dt`. */
  step(dt: number) {
    const now: Walker[] = [];
    for (const b of this.all.values()) if (b.seen === this.tick) now.push(b); else if (this.tick - b.seen > 40) this.all.delete(b.id);
    if (this.tick % 14 === 0) this.pair(now);
    const t = Math.min(dt, 0.05);
    for (const b of now) {
      let x = b.tx, z = b.tz, face = b.th;
      const o = b.foe < 0 ? undefined : this.all.get(b.foe);
      if (o && o.seen === this.tick && o.foe === b.id) {
        // The two of them share one piece of ground, half-way between where their companies want them.
        const mx = (b.tx + o.tx) / 2, mz = (b.tz + o.tz) / 2, dx = b.x - o.x, dz = b.z - o.z, d = Math.hypot(dx, dz) || 1;
        x = mx + (dx / d) * 0.74; z = mz + (dz / d) * 0.74;
        face = Math.atan2(-dx, dz);
      }
      const ex = x - b.x, ez = z - b.z, e = Math.hypot(ex, ez), top = Math.min(e > 7 ? GAIT.late : GAIT.run, e * 2.4), k = b.reel > 0 ? 0 : e > 0.02 ? top / e : 0, gx = ex * k - b.vx, gz = ez * k - b.vz, g = Math.hypot(gx, gz), gain = b.reel > 0 ? 6.5 : GAIT.gain, a = g > gain * t ? (gain * t) / g : 1;
      b.reel = Math.max(0, b.reel - t);
      b.vx += gx * a; b.vz += gz * a;
      b.x += b.vx * t; b.z += b.vz * t;
      const v = Math.hypot(b.vx, b.vz), to = b.reel > 0 ? b.h : v > 1.25 ? Math.atan2(b.vx, -b.vz) : face;
      b.h = wrap(b.h + clamp(wrap(to - b.h), -GAIT.turn * t, GAIT.turn * t));
    }
    this.apart(now);
  }
  /** Each to the nearest of the other side who is free. A pair stays one while both are still at it. */
  private pair(now: Walker[]) {
    const free: Walker[] = [], crown: Walker[] = [];
    for (const b of now) {
      if (!b.fights) continue;
      const o = b.foe < 0 ? undefined : this.all.get(b.foe);
      if (o && o.foe === b.id && o.seen === this.tick && o.fights && Math.hypot(b.tx - o.tx, b.tz - o.tz) < 9) continue;
      b.foe = -1;
      (b.id < 1000 ? free : crown).push(b);
    }
    for (const b of free) {
      let best: Walker | null = null, d = 6.5;
      for (const o of crown) { if (o.foe >= 0) continue; const q = Math.hypot(b.x - o.x, b.z - o.z); if (q < d) (d = q), (best = o); }
      if (best) (b.foe = best.id), (best.foe = b.id);
    }
  }
  /** Nobody stands in anybody. Sorted along one axis, so a crowd costs what it is, not its square. */
  private apart(now: Walker[]) {
    now.sort((p, q) => p.x - q.x);
    for (let i = 0; i < now.length; i++) for (let j = i + 1; j < now.length; j++) {
      const p = now[i], q = now[j], dx = q.x - p.x;
      if (dx > GAIT.apart) break;
      const dz = q.z - p.z, d = Math.hypot(dx, dz);
      if (d >= GAIT.apart) continue;
      const k = ((GAIT.apart - d) / 2) * 0.35, a = d > 0.02 ? 0 : p.id * 2.4, ux = d > 0.02 ? dx / d : Math.cos(a), uz = d > 0.02 ? dz / d : Math.sin(a);
      p.x -= ux * k; p.z -= uz * k; q.x += ux * k; q.z += uz * k;
    }
  }
  /** Whose turn it is in a pair, and how far through it: both of them get the same answer. */
  blow(b: Walker, clock: number): { strikes: boolean; sweep: boolean; lands: boolean; u: number } | null {
    if (b.foe < 0 || !b.fights) return null;
    const lo = Math.min(b.id, b.foe), t = clock * (0.52 + 0.2 * seeded(lo, 31)) + seeded(lo, 32) * 9, n = Math.floor(t), who = seeded(lo, 100 + (n % 211)) < 0.55 ? lo : Math.max(b.id, b.foe);
    return { strikes: who === b.id, sweep: seeded(lo, 400 + (n % 97)) < 0.4, lands: seeded(lo, 600 + (n % 89)) < 0.3, u: t - n };
  }
}

/** Somebody off their feet. */
export type Flung = { vx: number; vy: number; vz: number; axis: V3; spin: number; turn: number; up: number; down: boolean; /** Times they have struck the ground. */ hops: number };
/** How a blast `d` metres off, `s` across, throws somebody at (dx, dz) from it. */
export function flung(id: number, dx: number, dz: number, s: number): Flung {
  const d = Math.hypot(dx, dz) || 1, k = clamp(1.25 - d / (3.4 + s * 2.4), 0.3, 1), out = Math.min(10, (3 + 6 * seeded(id, 71)) * k * Math.sqrt(s / 2.4)), a = Math.atan2(dx, dz) + (seeded(id, 72) - 0.5) * 0.7;
  return { vx: Math.sin(a) * out, vy: Math.min(11.5, (5.5 + 5 * seeded(id, 73)) * k * Math.sqrt(s / 2.4)), vz: Math.cos(a) * out, axis: [Math.cos(a), 0.35 * (seeded(id, 74) - 0.5), -Math.sin(a)], spin: (5 + 5 * seeded(id, 75)) * (id % 3 ? 1 : -1), turn: 0, up: 0.02, down: false, hops: 0 };
}
/** One frame of it: through the air, off the ground once if they hit it hard, then along it until it stops them. True in a frame they strike it. */
export function fly(f: Flung, p: { x: number; z: number }, dt: number): boolean {
  const t = Math.min(dt, 0.05);
  if (f.down) {
    const v = Math.hypot(f.vx, f.vz), g = v > 0.05 ? Math.max(0, 1 - (7 * t) / v) : 0;
    f.vx *= g; f.vz *= g;
    p.x += f.vx * t; p.z += f.vz * t;
    return false;
  }
  f.vy -= 9.8 * t;
  p.x += f.vx * t; p.z += f.vz * t;
  f.up += f.vy * t;
  f.turn += f.spin * t;
  if (f.up > 0) return false;
  f.up = 0;
  if (!f.hops++ && f.vy < -4.5) { f.vy *= -0.27; f.vx *= 0.6; f.vz *= 0.6; f.spin *= 0.55; return true; }
  f.down = true;
  f.vx *= 0.55; f.vz *= 0.55;
  return true;
}
/** How a body in the air is turned, and where its feet are for its middle to stay on its way. */
export function pitched(f: Flung, stand: Q4): { q: Q4; o: V3 } {
  if (f.down) return { q: stand, o: [0, 0, 0] };
  const q = qmul(qaxis(f.axis, f.turn), stand), c = 0.95, up: V3 = [2 * (q[0] * q[1] - q[3] * q[2]), 1 - 2 * (q[0] * q[0] + q[2] * q[2]), 2 * (q[1] * q[2] + q[3] * q[0])];
  return { q, o: [-up[0] * c, c - up[1] * c, -up[2] * c] };
}

/**
 * SUNBOUND: what an explosion does, as it is seen. A white instant, rolling fire that turns to
 * soot, a ring of dust, a sheet of streaking sparks, and pieces with weight: they fly, turn over,
 * strike the ground, bounce and lie there. The ground keeps the hole, and what a ray has melted
 * cools slowly. Everything comes out of fixed pools, so a bad minute costs no more than a good one.
 * Pictures only: who was standing there is the server's business. Metres from the middle of the shore.
 */
import { clamp, norm, qaxis, qmul, smooth, type Q4, type V3 } from "../shared/sunbound.ts";
import { seeded } from "../shared/sunboundfleet.ts";
import { ry } from "./sunboundpose.ts";
import type { Kit } from "./sunboundfront.ts";

const TAU = Math.PI * 2;
export const LIMIT = { chunks: 150, holes: 44, melts: 90, bangs: 16, pocks: 110 } as const;
type Pock = { p: V3; q: Q4; s: number; t: number; hot: number };
type Chunk = { p: V3; v: V3; axis: V3; turn: number; spin: number; k: number; s: number; age: number; rest: number; hot: number };
type Hole = { x: number; y: number; z: number; q: Q4; s: number; t: number; k: number };
type Melt = { x: number; y: number; z: number; q: Q4; s: number; t: number };
/** Something that has just gone off: whoever falls near it soon after was thrown by it. */
export type Bang = { x: number; y: number; z: number; s: number; t: number };
export type Kind = { /** How much black smoke, 0..1. */ soot?: number; /** Pieces: earth and stone, or a ship's. */ of?: "earth" | "ship" | "none"; /** On the ground: a hole is left, and dust runs out from it. */ ground?: boolean; tint?: V3 };

export class Blasts {
  readonly chunks: Chunk[] = [];
  private holes: Hole[] = [];
  private melts: Melt[] = [];
  private pocks: Pock[] = [];
  readonly bangs: Bang[] = [];
  /** How bright all of it is just now for everything round about, 0..1, and where it comes from. */
  flash = 0;
  private n = 0;
  /** The ground under a spot. */
  floor: (x: number, z: number) => number = () => 0;
  /** The first wall a line meets, and which way it faces. */
  walls: ((p: V3, dir: V3, far: number) => { d: number; n: V3 } | null) | null = null;
  /** A mark on a surface that faces `n`. */
  pock(p: V3, n: V3, s: number, t: number, hot = false) {
    const l = Math.hypot(n[0], n[2]), up: Q4 = l < 0.01 ? (n[1] < 0 ? [1, 0, 0, 0] : [0, 0, 0, 1]) : qaxis([n[2] / l, 0, -n[0] / l], Math.acos(clamp(n[1], -1, 1)));
    this.pocks.push({ p: [p[0] + n[0] * 0.006, p[1] + n[1] * 0.006, p[2] + n[2] * 0.006], q: qmul(up, ry(seeded(this.n++, 8) * TAU)), s, t, hot: hot ? 1 : 0.35 });
    if (this.pocks.length > LIMIT.pocks) this.pocks.shift();
  }
  clear() { this.pocks.length = this.chunks.length = this.holes.length = this.melts.length = this.bangs.length = 0; this.flash = 0; }

  /** Which way is up out of the ground there, turned about it by `a`. */
  private lie(x: number, z: number, a: number): Q4 {
    const e = 0.7, u = norm([this.floor(x - e, z) - this.floor(x + e, z), 2 * e, this.floor(x, z - e) - this.floor(x, z + e)]), ax: V3 = [u[2], 0, -u[0]], l = Math.hypot(ax[0], ax[2]);
    return l < 0.01 ? ry(a) : qmul(qaxis([ax[0] / l, 0, ax[2] / l], Math.asin(clamp(l, 0, 1))), ry(a));
  }
  /** `s`: metres across the first ball of it. */
  go(k: Kit, p: V3, s: number, o: Kind = {}) {
    const far = Math.hypot(...k.rel(...p)), soot = o.soot ?? 0.8, ground = o.ground ?? false, of = o.of ?? (ground ? "earth" : "none"), busy = k.c.busy ?? 0, few = (k.low ? 0.45 : 1) * (busy > 0.6 ? 0.55 : 1) * (far > 220 ? 0.5 : 1),
      // From inside one there would be nothing but white: the nearer the eye, the thinner its light and its smoke.
      near = clamp(far / (9 * s), 0.14, 1) ** 1.4, seen = k.vis(k.rel(...p), s * 6, 3200);
    this.bangs.push({ x: p[0], y: p[1], z: p[2], s, t: k.t });
    if (this.bangs.length > LIMIT.bangs) this.bangs.shift();
    this.flash = Math.max(this.flash, clamp((s * 9) / (far + 12), 0, 0.55));
    if (ground) this.hole(k, p[0], p[2], s * 0.95);
    // Walls near it are burnt and lose pieces.
    if (this.walls && far < 200) for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + s, dir: V3 = [Math.sin(a), 0.12 * (i % 3), Math.cos(a)], from: V3 = [p[0], p[1] + 0.9, p[2]], w = this.walls(from, dir, s * 2.6);
      if (!w || w.d < 0.05) continue;
      const at: V3 = [from[0] + dir[0] * w.d, from[1] + dir[1] * w.d, from[2] + dir[2] * w.d];
      this.pock(at, w.n, s * (0.72 - (0.2 * w.d) / s), k.t, true);
      this.shed([at[0] + w.n[0] * 0.4, at[1], at[2] + w.n[2] * 0.4], s * 0.5, k.low ? 1 : 4, "earth", 0.6);
    }
    if (!seen && far > 60) return;
    const T = o.tint ?? [7, 3.6, 1.3], big = Math.min(3, 0.75 + s * 0.17);
    // The instant: one white ball and a wider orange one.
    k.puff({ x: p[0], y: p[1] + s * 0.2, z: p[2], life: 0.09, s0: s * 1.2, s1: s * 1.9, r: 12, g: 9, b: 6, a: -0.9 * near, drag: 0 });
    k.puff({ x: p[0], y: p[1] + s * 0.3, z: p[2], life: 0.3, s0: s * 1.7, s1: s * 3.2, r: T[0], g: T[1], b: T[2], a: -0.55 * near, drag: 0 });
    // Fire with a body, thrown upward more than out: lobes that roll, cool and go black.
    for (let i = 0; i < 12 * few; i++) {
      const a = Math.random() * TAU, e = Math.random(), w = s * (1.2 + 2.6 * Math.random());
      k.puff({ x: p[0] + Math.cos(a) * s * 0.3, y: p[1] + s * 0.3 * e, z: p[2] + Math.sin(a) * s * 0.3, vx: Math.cos(a) * w * (1 - 0.6 * e), vy: s * (0.6 + 2.6 * e), vz: Math.sin(a) * w * (1 - 0.6 * e), life: (0.6 + 0.8 * Math.random()) * big, s0: s * 0.55, s1: s * (1 + 0.7 * Math.random()), r: 1, g: 1, b: 1, a: -near, drag: 2.1, seed: 1 + Math.random() });
    }
    // Smoke still lit from inside, and soot: a stalk of it that leans with the wind.
    for (let i = 0; i < 5 * few; i++) { const a = Math.random() * TAU, e = Math.random(); k.puff({ x: p[0] + Math.cos(a) * s * 0.5, y: p[1] + s * e, z: p[2] + Math.sin(a) * s * 0.5, vx: Math.cos(a) * s, vy: s * (0.8 + e), vz: Math.sin(a) * s, life: (0.7 + 0.7 * Math.random()) * big, s0: s * 0.7, s1: s * 1.9, r: 0.42, g: 0.15, b: 0.05, a: 0.5 * near, drag: 1.7 }); }
    for (let i = 0; i < 13 * few * soot; i++) {
      const a = Math.random() * TAU, e = Math.random(), w = s * (0.5 + 1.2 * Math.random());
      k.puff({ x: p[0] + Math.cos(a) * s * 0.4, y: p[1] + s * e, z: p[2] + Math.sin(a) * s * 0.4, vx: Math.cos(a) * w + 1.4, vy: s * (0.5 + 1.5 * e) + 1, vz: Math.sin(a) * w + 0.5, life: (1.8 + 2.4 * Math.random()) * big, s0: s * 0.7, s1: s * (1.7 + 1.4 * Math.random()), r: 0.03, g: 0.027, b: 0.028, a: 0.82 * Math.sqrt(near), drag: 1.5 });
    }
    // Sparks: most of them quick and short, some that go a long way up and come down again.
    for (let i = 0; i < clamp(44 + s * 26, 50, 230) * few; i++) {
      const a = Math.random() * TAU, e = Math.random() ** 0.8, w = (7 + 16 * Math.random()) * Math.sqrt(s) * (i % 5 ? 1 : 1.7), long = i % 5 ? 0.35 + 0.6 * Math.random() : 1 + 1.4 * Math.random();
      k.puff({ x: p[0], y: p[1] + 0.1, z: p[2], vx: Math.cos(a) * w * Math.sqrt(1 - e * e * 0.8), vy: w * e, vz: Math.sin(a) * w * Math.sqrt(1 - e * e * 0.8), life: long, s0: 0.024 * Math.sqrt(s) + far * 0.0005, s1: 0.01, r: 11, g: 4.4 + 2.4 * Math.random(), b: 1.1, a: -1, drag: i % 5 ? 1.7 : 0.5, stretch: 0.075, fall: 9.8 });
    }
    // And embers, carried up with the heat, that take their time coming down.
    for (let i = 0; i < clamp(10 + s * 9, 12, 70) * few; i++) {
      const a = Math.random() * TAU, w = s * (0.8 + 2.4 * Math.random());
      k.puff({ x: p[0] + Math.cos(a) * s * 0.5, y: p[1] + s * Math.random(), z: p[2] + Math.sin(a) * s * 0.5, vx: Math.cos(a) * w + 1.6, vy: s * (1.2 + 2.6 * Math.random()), vz: Math.sin(a) * w + 0.5, life: 2 + 2.8 * Math.random(), s0: 0.03 + 0.018 * Math.sqrt(s) + far * 0.0004, s1: 0.012, r: 9, g: 2.9 + 1.4 * Math.random(), b: 0.6, a: -1, drag: 0.9, stretch: 0.03, fall: 1.7 });
    }
    if (ground) {
      // What it stood on: earth straight up in jets, and dust out along the ground.
      for (let i = 0; i < 9 * few; i++) { const a = Math.random() * TAU, w = 0.12 + 0.3 * Math.random(); k.puff({ x: p[0], y: p[1], z: p[2], vx: Math.cos(a) * w * 9 * Math.sqrt(s), vy: (5 + 7 * Math.random()) * Math.sqrt(s), vz: Math.sin(a) * w * 9 * Math.sqrt(s), life: 1 + 0.7 * Math.random(), s0: 0.22 * s, s1: 0.85 * s, r: 0.06, g: 0.055, b: 0.05, a: 0.75, drag: 0.7, fall: 9 }); }
      for (let i = 0; i < 16 * few; i++) { const a = (i / (16 * few)) * TAU + Math.random() * 0.4, w = s * (3.6 + 2 * Math.random()); k.puff({ x: p[0] + Math.cos(a) * s * 0.5, y: p[1] + 0.3, z: p[2] + Math.sin(a) * s * 0.5, vx: Math.cos(a) * w, vy: 0.7 + Math.random(), vz: Math.sin(a) * w, life: 1.3 + Math.random(), s0: s * 0.3, s1: s * 1.3, r: 0.15, g: 0.14, b: 0.13, a: 0.36, drag: 2.4 }); }
    }
    if (of !== "none" && far < 260) this.shed(p, s, Math.round(clamp(5 + s * 3.2, 6, 26) * few), of);
  }
  /** Pieces off something. */
  shed(p: V3, s: number, n: number, of: "earth" | "ship" = "earth", push = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, e = 0.35 + 0.65 * Math.random(), w = (5 + 10 * Math.random()) * Math.sqrt(s) * push, size = (0.1 + 0.34 * Math.random() ** 2) * Math.sqrt(s);
      const c: Chunk = { p: [p[0] + Math.cos(a) * s * 0.25, p[1] + 0.25, p[2] + Math.sin(a) * s * 0.25], v: [Math.cos(a) * w * (1 - e * 0.6), w * e, Math.sin(a) * w * (1 - e * 0.6)], axis: norm([Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5]), turn: Math.random() * TAU, spin: (4 + 11 * Math.random()) / (0.5 + size), k: of === "ship" ? 3 + (this.n % 3) : this.n % 3, s: of === "ship" ? size * 1.7 : size, age: 0, rest: 0, hot: of === "ship" || i % 4 === 0 ? 1 : 0 };
      this.n++;
      if (this.chunks.length < LIMIT.chunks) this.chunks.push(c);
      else this.chunks[this.n % LIMIT.chunks] = c;
    }
  }
  hole(k: Kit, x: number, z: number, s: number) {
    const y = this.floor(x, z);
    // Water keeps nothing.
    if (y < 0.12) return void k.ring(x, z);
    // On top of an old one, the old one only gets bigger.
    const was = this.holes.find((h) => Math.hypot(h.x - x, h.z - z) < Math.max(h.s, s) * 0.8);
    if (was) return void ((was.s = Math.min(Math.max(was.s, s) * 1.06, 5)), (was.t = k.t));
    this.holes.push({ x, y, z, q: this.lie(x, z, seeded(this.n++, 5) * TAU), s, t: k.t, k: this.n % 3 });
    if (this.holes.length > LIMIT.holes) this.holes.shift();
  }
  /** One step of a line of melted ground, heading `h`. */
  melt(k: Kit, x: number, z: number, h: number, s: number) {
    const y = this.floor(x, z);
    if (y < 0.12) { k.ring(x, z); return; }
    this.melts.push({ x, y, z, q: this.lie(x, z, h), s, t: k.t });
    if (this.melts.length > LIMIT.melts) this.melts.shift();
  }
  /** Whatever threw somebody who fell here just now, or null. */
  threw(x: number, z: number, time: number): Bang | null {
    let best: Bang | null = null, d = 1;
    for (const b of this.bangs) { const q = Math.hypot(b.x - x, b.z - z) / (3 + b.s * 2.4); if (time - b.t < 1.3 && time >= b.t && q < d) (best = b), (d = q); }
    return best;
  }
  step(k: Kit) {
    const dt = Math.min(k.dt, 0.05);
    for (const b of this.bangs) { const age = k.t - b.t; if (age >= 0 && age < 2.6) k.burst(b.x, b.y + b.s * 0.8, b.z, b.s * b.s * (26 * Math.exp(-age * 7) + 11 * Math.exp(-age * 1.7) * (1 - age / 2.6) * (0.8 + 0.2 * Math.sin(k.t * 23 + b.x) * Math.sin(k.t * 37)))); }
    this.flash = Math.max(0, this.flash - k.dt * (0.6 + 3 * this.flash));
    // (The clock goes back when a stage is played again: what hasn't happened yet isn't there.)
    if (this.holes.some((h) => h.t > k.t + 1) || this.melts.some((h) => h.t > k.t + 1)) (this.holes = this.holes.filter((h) => h.t <= k.t)), (this.melts = this.melts.filter((h) => h.t <= k.t));
    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const c = this.chunks[i], life = 9 + (i % 7);
      c.age += k.dt;
      if (c.age > life + 2) { this.chunks.splice(i, 1); continue; }
      if (!c.rest) {
        c.v[1] -= 9.8 * dt;
        for (let j = 0; j < 3; j++) c.p[j] += c.v[j] * dt;
        c.turn += c.spin * dt;
        const y = this.floor(c.p[0], c.p[2]) + c.s * 0.24;
        if (c.p[1] < y) {
          c.p[1] = y;
          const hard = -c.v[1];
          if (y < 0.3 && this.floor(c.p[0], c.p[2]) < 0.05) { k.ring(c.p[0], c.p[2]); this.chunks.splice(i, 1); continue; }
          if (hard > 2.2) {
            c.v = [c.v[0] * 0.5, hard * 0.3, c.v[2] * 0.5];
            c.spin *= 0.55;
            if (c.s > 0.22) for (let j = 0; j < 2; j++) k.puff({ x: c.p[0], y, z: c.p[2], vx: (Math.random() - 0.5) * 2, vy: 0.8, vz: (Math.random() - 0.5) * 2, life: 0.8, s0: 0.1, s1: 0.7, r: 0.16, g: 0.15, b: 0.14, a: 0.3, drag: 1.4 });
          } else c.rest = 1;
        }
        // The big ones trail smoke, and the hot ones fire.
        if (c.hot && c.s > 0.2 && Math.random() < dt * 22) k.puff({ x: c.p[0], y: c.p[1], z: c.p[2], vy: 0.6, life: 0.7 + Math.random() * 0.6, s0: c.s * 0.8, s1: c.s * 2.6, r: 0.05, g: 0.045, b: 0.045, a: 0.4, drag: 0.8 });
      }
      const o = k.rel(...c.p), sink = c.age > life ? c.s * 0.6 * (c.age - life) : 0;
      if (Math.hypot(...o) > 260 + c.s * 90 || !k.vis(o, c.s)) continue;
      k.host("chunk:" + c.k, [o[0], o[1] - sink, o[2]], qaxis(c.axis, c.turn), c.s, 0.15 + 2.2 * c.hot * Math.exp(-c.age * 0.7));
    }
    for (const h of this.holes) { const o = k.rel(h.x, h.y + 0.03, h.z), age = k.t - h.t; if (Math.hypot(...o) < 420 && k.vis(o, h.s * 2)) k.host("blasthole:" + h.k, o, h.q, h.s * smooth(-0.02, 0.08, age), 0.03 + 2.4 * Math.exp(-age * 0.42)); }
    if (this.pocks.length && this.pocks[this.pocks.length - 1].t > k.t + 1) this.pocks = this.pocks.filter((h) => h.t <= k.t);
    for (const h of this.pocks) { const o = k.rel(...h.p); if (Math.hypot(...o) < 60 + h.s * 90 && k.vis(o, h.s)) k.host("pock", o, h.q, h.s, 0.01 + h.hot * Math.exp(-(k.t - h.t) * 1.9)); }
    for (const h of this.melts) {
      const o = k.rel(h.x, h.y + 0.04, h.z), age = k.t - h.t, heat = Math.exp(-age * 0.3);
      if (Math.hypot(...o) > 420 || !k.vis(o, h.s * 2)) continue;
      k.host("melt", o, h.q, h.s, 0.02 + 2.6 * heat);
      if (!k.low && heat > 0.25 && Math.random() < dt * 1.6) k.puff({ x: h.x, y: h.y + 0.2, z: h.z, vx: 0.8, vy: 1.4, vz: 0.2, life: 2, s0: 0.3, s1: 1.6, r: 0.1, g: 0.095, b: 0.095, a: 0.26, drag: 0.4 });
    }
  }
}
/** Every model any of this shows. */
export const BLAST_WANT = ["chunk:0", "chunk:1", "chunk:2", "chunk:3", "chunk:4", "chunk:5", "blasthole:0", "blasthole:1", "blasthole:2", "melt", "pock", "burnthull", "beachwall:whole", "beachwall:broken"];

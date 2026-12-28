/**
 * SUNBOUND, Reenacted: Stormspire's attack on the landing as it is seen. The ray that is drawn
 * along the sand and through ships, burning suns, whoever is swatted out of the air, our own
 * shells going the other way, the transports that have burnt down where they stood, and the low
 * walls that break. When and where all of it is comes from the server (`Strike`); a ray or a shell
 * ends at the first solid thing in its way, by the same table that stops people. No rules here.
 */
import { add, clamp, lerp, mul as times, qmul, qrot, smooth, sub, type Q4, type V3 } from "../shared/sunbound.ts";
import { RAZED, seeded, shipAt, wreckedThere, type Ledger, type Pose } from "../shared/sunboundfleet.ts";
import { SHORE, landAt } from "../shared/sunboundshore.ts";
import { PIT, midEye, wokenFor } from "../shared/sunboundspire.ts";
import { RAIN, RUN, TEETH, battery, bomberAt, lands, lastRun, mouthOf, onSand, rayAt, razedAt, shellAt, toothGone, type Strike } from "../shared/sunboundwrath.ts";
import { castWorld, goneFrom, ground, type Gone } from "../shared/sunboundworld.ts";
import { facing } from "../shared/sunboundflight.ts";
import { rx, ry, rz } from "./sunboundpose.ts";
import { Blasts } from "./sunboundblast.ts";
import type { Kit } from "./sunboundfront.ts";

const QI: Q4 = [0, 0, 0, 1], TAU = Math.PI * 2, FIRE: V3 = [7, 3, 0.8], OURS: V3 = [3.4, 4.6, 5.6];
const k3 = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];
const S: V3 = [SHORE.x, 0, SHORE.z];
/** Is any of this going on? */
const here = (v: Kit["v"]) => v.mission === "r_shore" || (v.mission === "r_drop" && v.stage === "exit");

export class WrathShow {
  readonly blasts = new Blasts();
  /** Where the eye over the beach is looking (its own turn about the tower), and what it is narrowed for, 0..1. */
  look = 0.3;
  hot = 0;
  private done = new Set<string>();
  private trail = new Map<number, V3>();
  private teeth = -1;
  private burnt = new Map<number, number>();
  private was = "";
  private gone: Gone = () => false;

  /** The first solid thing between two places, or the second of them. */
  private stop(a: V3, b: V3): { p: V3; on: boolean } {
    const d = sub(b, a), l = Math.hypot(...d), n = times(d, 1 / Math.max(0.01, l)), c = castWorld(add(S, a), n, l, this.gone);
    return c.d < l - 0.6 ? { p: add(a, times(n, c.d)), on: true } : { p: b, on: false };
  }
  private once(id: string) { if (this.done.has(id)) return false; this.done.add(id); if (this.done.size > 500) this.done = new Set([...this.done].slice(-250)); return true; }

  begin(k: Kit) {
    const v = k.v;
    if (this.was !== v.mission) (this.was = v.mission), this.blasts.clear(), this.burnt.clear(), this.done.clear(), (this.teeth = -1);
    this.gone = goneFrom(v);
    this.blasts.walls = (p, dir, far) => { const from = add(S, p), q = castWorld(from, dir, far, this.gone); return q.on === "stone" ? { d: q.d, n: facing(from, dir, q.d, this.gone) } : null; };
    this.blasts.floor = (x, z) => { const y = landAt(x, z); return y < 0.1 ? y : Math.max(y, ground(S[0] + x, S[2] + z, y + 2.4)); };
  }
  draw(k: Kit) {
    const v = k.v;
    if (here(v)) {
      this.walls(k);
      // What it is looking at: the thing it is about to burn, or whoever is nearest to the water.
      const all = v.wrath ?? [], ray = all.find((s) => s.k === "ray" && k.t < s.at + s.warn + s.run), down = all.find((s) => s.k === "down" && k.t < s.at + s.warn + 0.4), now = ray ? rayAt(ray, k.t) : null, me = sub([v.x, 0, v.z], S);
      const to: V3 = ray ? (now ? [now.x, 0, now.z] : [ray.p[0], 0, ray.p[1]]) : down ? lastRun(down.n!, k.t - down.at).p : [me[0] + 34 * Math.sin(k.t * 0.21), 0, me[2] + 30 * Math.sin(k.t * 0.16 + 1)];
      const want = Math.atan2(to[0] - PIT.x, to[2] - PIT.z), off = Math.atan2(Math.sin(want - this.look), Math.cos(want - this.look));
      this.look += off * (1 - Math.exp(-k.dt * (now ? 14 : ray || down ? 5 : 1.2)));
      this.hot += ((ray || down ? 1 : 0) - this.hot) * (1 - Math.exp(-k.dt * 5));
      if (wokenFor(v.props, v.stage, k.t) !== null) for (const s of all) if (k.t >= s.at) (s.k === "ray" ? this.ray(k, s) : s.k === "rain" ? this.rain(k, s) : s.k === "salvo" ? this.salvo(k, s) : s.k === "run" ? this.over(k, s) : this.down(k, s));
    } else this.hot = 0;
    this.blasts.step(k);
  }

  /** The low walls, whole or not; and the moment one goes. */
  private walls(k: Kit) {
    const now = k.v.props.teeth ?? 0, was = this.teeth < 0 ? now : this.teeth;
    this.teeth = now;
    TEETH.forEach(([x, z, yaw], i) => {
      const o = k.rel(x, landAt(x, z), z), broken = toothGone(k.v.props, i);
      if (broken && !(was & (1 << i))) this.blasts.shed([x, landAt(x, z) + 0.8, z], 1.6, k.low ? 8 : 20, "earth", 0.7);
      if (k.vis(o, 3, 600)) k.put(broken ? "beachwall:broken" : "beachwall:whole", ry(-yaw), o);
    });
  }

  private ray(k: Kit, s: Strike) {
    const t = k.t - s.at, eye = midEye(this.look), u = clamp(t / s.warn, 0, 1);
    if (t < s.warn) {
      // Light runs in to the eye from all round it, and a thread comes down to where it will begin.
      for (let i = 0; i < (k.low ? 8 : 18); i++) { const f = (k.t * (0.8 + u) + i / 18) % 1, a = seeded(i, 61) * TAU + f, e = (seeded(i, 62) - 0.5) * 2, r = lerp(46, 5, f), at = (q: number): V3 => [eye[0] + Math.cos(a) * Math.cos(e) * q, eye[1] + Math.sin(e) * q, eye[2] + Math.sin(a) * Math.cos(e) * q]; k.line(at(r + 8), at(r), 0.1, 0.8 * u + 0.2, [0, 0, 0], k3(FIRE, 0.2 + u)); }
      const g = 5 + 16 * u * u, p = this.stop(eye, [s.p[0], landAt(s.p[0], s.p[1]) + 0.1, s.p[1]]).p, w = 0.05 + 0.1 * u;
      k.puff({ x: eye[0], y: eye[1], z: eye[2], life: Math.max(0.02, k.dt * 1.5), s0: g, s1: g, r: 7 * u, g: 4 * u, b: 1.7 * u, a: -0.9, drag: 0 });
      k.line(eye, p, w * 3, w, k3(FIRE, 0.3 * u), k3(FIRE, 0.3 + 0.8 * u * (0.6 + 0.4 * Math.sin(k.t * 34))));
      // Where it is going to go, on the sand.
      const n = 12;
      for (let i = 0; i < n; i++) { const q = i / n, q1 = (i + 0.55) / n, a: V3 = [lerp(s.p[0], s.p[2], q), 0, lerp(s.p[1], s.p[3], q)], b: V3 = [lerp(s.p[0], s.p[2], q1), 0, lerp(s.p[1], s.p[3], q1)]; a[1] = landAt(a[0], a[2]) + 0.12; b[1] = landAt(b[0], b[2]) + 0.12; k.line(a, b, 0.09, 0.09, k3([3, 1, 0.24], 0.3 + u), k3([3, 1, 0.24], 0.3 + u)); }
      return;
    }
    const now = rayAt(s, k.t);
    if (now) {
      const aim: V3 = [now.x, landAt(now.x, now.z) + 0.1, now.z], { p: hit, on } = this.stop(eye, aim), j = 1 + 0.2 * Math.sin(k.t * 83) + 0.1 * Math.sin(k.t * 47), open = smooth(0, 0.08, now.u) * (1 - smooth(0.93, 1, now.u));
      k.line(eye, hit, 9 * j * open, 3.2 * j * open, k3([5, 1.5, 0.3], 0.34), k3([6, 2, 0.4], 0.5));
      k.line(eye, hit, 3.4 * j * open, 1.25 * j * open, [15, 9, 4], [18, 12, 6]);
      k.line(eye, hit, 1.3 * open, 0.5 * open, [26, 24, 19], [28, 25, 20]);
      k.burst(hit[0], hit[1] + 2.2, hit[2], 240 * open);
      k.puff({ x: hit[0], y: hit[1] + 0.6, z: hit[2], life: Math.max(0.03, k.dt * 2), s0: 5 * j, s1: 6, r: 8, g: 4.4, b: 1.8, a: -0.75, drag: 0 });
      this.blasts.flash = Math.max(this.blasts.flash, 0.14);
      const dx = s.p[2] - s.p[0], dz = s.p[3] - s.p[1], h = -Math.atan2(dx, dz) + Math.PI;
      const was = this.trail.get(s.id);
      if (!was || Math.hypot(was[0] - aim[0], was[2] - aim[2]) > 1.5) {
        this.trail.set(s.id, aim);
        if (this.trail.size > 8) this.trail.delete(this.trail.keys().next().value!);
        if (!on) this.blasts.melt(k, aim[0], aim[2], h, 1.35);
        // The ground boils and goes up behind it.
        this.blasts.shed(hit, 0.9, k.low ? 1 : 3, "earth");
        k.puff({ x: hit[0], y: hit[1] + 0.8, z: hit[2], vy: 4, life: 0.8 + Math.random() * 0.5, s0: 1.2, s1: 3, r: 1, g: 1, b: 1, a: -1, drag: 1.4, seed: 1 + Math.random() });
        k.puff({ x: hit[0], y: hit[1] + 1, z: hit[2], vx: 1.2, vy: 3, vz: 0.4, life: 3, s0: 1.4, s1: 5.5, r: 0.05, g: 0.045, b: 0.045, a: 0.5, drag: 0.8 });
      }
      const step = Math.floor(now.u * 5);
      if (this.once(`y${s.id}.${step}`)) this.blasts.go(k, hit, 1.7, { ground: !on, soot: 0.5 });
      else for (const b of this.blasts.bangs) if (b.t === k.t) (b.x = hit[0]), (b.z = hit[2]);
      for (let i = 0; i < k.dt * (k.low ? 90 : 260); i++) { const a = Math.random() * TAU, w = 5 + 15 * Math.random(); k.puff({ x: hit[0], y: hit[1] + 0.2, z: hit[2], vx: Math.cos(a) * w, vy: 4 + 15 * Math.random(), vz: Math.sin(a) * w, life: 0.4 + Math.random() * 0.7, s0: 0.05, s1: 0.015, r: 11, g: 5.4, b: 1.8, a: -1, drag: 0.8, stretch: 0.07, fall: 11 }); }
      return;
    }
    if (s.n && t < s.warn + s.run + 0.6 && this.once("n" + s.id)) {
      const at = razedAt(RAZED.indexOf(s.n as (typeof RAZED)[number]))!, y = Math.max(0, landAt(at.x, at.z));
      this.burst(k, [at.x, y + 3, at.z]);
      this.burnt.set(s.n, k.t);
    }
  }
  /** A ship goes up. */
  private burst(k: Kit, p: V3) {
    this.blasts.go(k, p, 6, { of: "ship", soot: 1 });
    for (const [dx, dz, s] of [[-2, -8, 3.4], [2, 7, 4], [0, 1, 4.6]] as const) this.blasts.go(k, [p[0] + dx, p[1] + 1.5, p[2] + dz], s, { of: "ship", soot: 0.7 });
    this.blasts.shed(p, 7, k.low ? 14 : 40, "ship", 1.1);
  }
  private rain(k: Kit, s: Strike) {
    for (let i = 0; i < s.p.length / 2; i++) {
      const x = s.p[i * 2], z = s.p[i * 2 + 1], at = lands(s, i), t = k.t - s.at, go = at - 1.9, u = (t - go) / 1.9, y = Math.max(0.05, landAt(x, z));
      if (t > at + 0.6) continue;
      const from = mouthOf(s, i), way = (q: number) => shellAt(from, [x, y, z], q, 60);
      if (t < at) {
        // The ground is marked before it is hit, for anybody near enough to be under it.
        const o = k.rel(x, y + 0.1, z), g = 0.5 + 1.3 * clamp(t / at, 0, 1);
        if (Math.hypot(...o) < 60) { k.put("warnring", QI, o, RAIN.r, { shadow: false, glow: g }); k.put("warnring", ry(0.2), o, Math.max(0.05, RAIN.r * clamp(t / at, 0, 1)), { shadow: false, glow: g * 0.8 }); }
      }
      if (u > 0 && u < 1) {
        const p = way(u), far = Math.hypot(...k.rel(...p)), g = Math.max(1.5, far * 0.014);
        for (let q = 0; q < (k.low ? 2 : 5); q++) { const a = way(Math.max(0, u - q * 0.018)), b = way(Math.max(0, u - (q + 1) * 0.018)), f = 1 - q / 5; k.line(b, a, 0.5 + 0.2 * q, 0.7 + 0.2 * q, k3(FIRE, 0.1 * f), k3(FIRE, 0.7 * f)); }
        k.puff({ x: p[0], y: p[1], z: p[2], life: Math.max(0.02, k.dt * 1.5), s0: g, s1: g, r: 8, g: 4.4, b: 1.7, a: -0.9, drag: 0 });
        if (Math.random() < k.dt * 30) k.puff({ x: p[0], y: p[1], z: p[2], vx: 0.6, vy: 0.6, life: 2.2, s0: 0.7, s1: 2.8, r: 0.07, g: 0.06, b: 0.06, a: 0.42, drag: 0.4 });
        if (far < 90) k.burst(p[0], p[1], p[2], 26);
      } else if (u >= 1 && this.once(`s${s.id}.${i}`)) this.blasts.go(k, [x, y + 0.1, z], 2.7, { ground: true });
    }
  }
  private salvo(k: Kit, s: Strike) {
    for (let i = 0; i < s.p.length / 2; i++) {
      const at = lands(s, i), t = k.t - s.at, u = (t - at + 1.7) / 1.7, x = s.p[i * 2], z = s.p[i * 2 + 1], y = Math.max(0.05, this.blasts.floor(x, z));
      if (t > at + 0.6 || u <= 0) continue;
      const from = battery(s.id, i), way = (q: number) => shellAt(from, [x, y, z], q, 70);
      if (u < 1) { const p = way(u), wide = Math.max(0.12, Math.hypot(...k.rel(...p)) * 0.0022); k.line(way(Math.max(0, u - 0.05)), p, wide * 0.3, wide, k3(OURS, 0.04), OURS); }
      else if (this.once(`o${s.id}.${i}`)) this.blasts.go(k, [x, y + 0.1, z], 2.9, { ground: true, tint: [6, 4.2, 2.4] });
    }
  }
  /** One of ours goes over them, low, and lets go of all she has. */
  private over(k: Kit, s: Strike) {
    const t = k.t - s.at, n = s.p.length / 2, me = bomberAt(s, t), o = k.rel(...me.p), last = lands(s, n - 1) + 2.4;
    if (t < last && k.vis(o, 16, 2600)) {
      k.host("hull:interceptor", o, qmul(ry(-me.yaw), qmul(rx(me.pitch), rz(-me.roll))), 1, 1.35);
      const back: V3 = [me.p[0] - Math.sin(me.yaw) * 9, me.p[1], me.p[2] + Math.cos(me.yaw) * 9];
      k.puff({ x: back[0], y: back[1], z: back[2], life: Math.max(0.02, k.dt * 1.5), s0: 2.6, s1: 2.6, r: 3, g: 4.4, b: 6, a: -0.8, drag: 0 });
    }
    for (let i = 0; i < n; i++) {
      const at = lands(s, i), u = (t - at + RUN.fall) / RUN.fall, x = s.p[i * 2], z = s.p[i * 2 + 1];
      if (u <= 0 || t > at + 0.6) continue;
      const y = Math.max(0.05, this.blasts.floor(x, z));
      if (u < 1) {
        const a = bomberAt(s, at - RUN.fall).p, way = (q: number): V3 => [lerp(a[0], x, q * (1.5 - 0.5 * q)), lerp(a[1] - 2, y, q * q * 0.8 + q * 0.2), lerp(a[2], z, q * (1.5 - 0.5 * q))], p = way(u), wide = Math.max(0.24, Math.hypot(...k.rel(...p)) * 0.0024);
        k.line(way(Math.max(0, u - 0.07)), p, wide * 0.4, wide, k3(FIRE, 0.05), k3(FIRE, 0.55));
      } else if (this.once(`v${s.id}.${i}`)) this.blasts.go(k, [x, y + 0.1, z], i % 3 === 1 ? 4.6 : 3.4, { ground: true, soot: 0.9 }), this.blasts.shed([x, y + 0.4, z], 2.2, k.low ? 4 : 12, "earth", 1);
    }
  }
  /** One of ours is caught. (The ship herself is drawn with the rest of the fleet: see `sky`.) */
  private down(k: Kit, s: Strike) {
    const t = k.t - s.at, a = lastRun(s.n!, t), eye = midEye(this.look);
    if (t < s.warn) { const u = t / s.warn; k.line(eye, a.p, 0.3, 0.12 + 0.3 * u, k3(FIRE, 0.2 + 0.4 * u), k3(FIRE, 0.1 + 0.6 * u * (0.6 + 0.4 * Math.sin(k.t * 40)))); return; }
    const w = t - s.warn;
    if (w < 0.34) { const f = 1 - w / 0.34, c = lastRun(s.n!, s.warn).p; k.line(eye, c, 5 * f, 4 * f, k3(FIRE, 0.6), k3(FIRE, 0.8)); k.line(eye, c, 1.8 * f, 1.4 * f, [18, 13, 8], [18, 13, 8]); }
    if (this.once("d" + s.id) && w < 0.6) this.blasts.go(k, a.p, 4.2, { of: "ship" }), this.blasts.shed(a.p, 4, k.low ? 8 : 24, "ship");
    if (!a.down) {
      for (let i = 0; i < k.dt * (k.low ? 24 : 60); i++) { k.puff({ x: a.p[0], y: a.p[1], z: a.p[2], life: 0.7 + Math.random() * 0.4, s0: 1.4, s1: 3, r: 1, g: 1, b: 1, a: -1, drag: 0.6, seed: 1 + Math.random() }); if (i % 2) k.puff({ x: a.p[0], y: a.p[1], z: a.p[2], vx: 1, vy: 1.4, life: 4 + Math.random() * 2, s0: 1.6, s1: 7, r: 0.045, g: 0.042, b: 0.045, a: 0.6, drag: 0.3 }); }
      k.burst(a.p[0], a.p[1], a.p[2], 260);
    } else if (this.once("c" + s.id) && w < s.run) this.blasts.go(k, [a.p[0], Math.max(landAt(a.p[0], a.p[2]), 1) + 2, a.p[2]], 7, { of: "ship", soot: 1 });
  }
  /** A place in the sky for one that is on her last run, null once she is down, undefined for everybody else. */
  sky(k: Kit, n: number): { p: V3; q: Q4; burn: number } | null | undefined {
    if (!here(k.v)) return undefined;
    const s = k.v.wrath?.find((a) => a.k === "down" && a.n === n);
    if (!s || k.t < s.at) return undefined;
    const a = lastRun(n, k.t - s.at);
    return a.down ? null : { p: a.p, q: qmul(ry(-a.yaw), qmul(rx(a.pitch), rz(-a.roll))), burn: a.hit ? 0.2 + 0.4 * Math.random() : 1 };
  }
  /** The transports it has burnt, where they stand. */
  wrecks(k: Kit, led: Ledger, me: Pose) {
    for (const n of RAZED) {
      if (!onSand(n) || !wreckedThere(n, k.v.mission, k.v.props)) continue;
      const s = shipAt(n, 999, k.t, { ...led, razed: 0 }, me);
      if (!s) continue;
      const o = k.rel(...s.p), d = Math.hypot(...o), age = k.t - (this.burnt.get(n) ?? -99);
      if (!k.vis(o, 14, 2600)) continue;
      k.raw({ mesh: k.c.mesh("burnthull"), bones: k.one(s.q, o), glow: 0.35 + 1.6 * Math.exp(-Math.max(0, age) * 0.08) * (0.8 + 0.2 * Math.sin(k.t * 9 + n)) });
      // It goes on burning.
      const busy = k.c.busy ?? 0, rate = (k.low ? 0.4 : 1) * (d > 200 ? 0.5 : 1) * (busy > 0.7 ? 0.4 : 1);
      for (const [z, w] of [[-6, 1], [1.5, 1.4], [7, 0.8]] as const) {
        const p = add(s.p, qrot(s.q, [0.6 * Math.sin(z), 1.6, z]));
        if (Math.random() < k.dt * 5 * rate) k.puff({ x: p[0] + (Math.random() - 0.5) * 2, y: p[1], z: p[2] + (Math.random() - 0.5) * 2, vx: 0.7, vy: 2.4 * w, vz: 0.2, life: 0.9 + Math.random() * 0.5, s0: 1 * w, s1: 1.7 * w, r: 1, g: 1, b: 1, a: -1, drag: 0.4, seed: 1 + Math.random() });
        if (Math.random() < k.dt * 1.7 * rate) k.puff({ x: p[0], y: p[1] + 2, z: p[2], vx: 2.4, vy: 3.2, vz: 0.9, life: 6 + Math.random() * 3, s0: 1.4 * w, s1: 7 * w, r: 0.04, g: 0.038, b: 0.042, a: 0.62, drag: 0.08 });
        if (Math.random() < k.dt * 7 * rate) k.puff({ x: p[0], y: p[1] + 0.4, z: p[2], vx: 1 + Math.random(), vy: 4 + 3 * Math.random(), vz: (Math.random() - 0.5) * 2, life: 1.8, s0: 0.03 + d * 0.0004, s1: 0.012, r: 9, g: 3.6, b: 1, a: -1, drag: 0.5, stretch: 0.04, fall: -0.4 });
      }
      if (d < 130) k.burst(s.p[0], s.p[1] + 4.4, s.p[2], 46 * (0.85 + 0.15 * Math.sin(k.t * 11 + n * 2)));
    }
  }
}

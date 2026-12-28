/**
 * SUNBOUND, Reenacted: the battle over Stormspire as it is seen. The siege line over the crater
 * road, the beam that cuts one of them in two and how she comes down, burning suns, rockets and
 * flak, and the broadsides that take the city's gun keeps apart. Called by sunboundfront.ts with a
 * kit of things to draw with. All of it follows the server's few numbers and the clock; what goes
 * on all the time (shells, flak, rockets) is worked out from the time alone. No rules here.
 */
import { add, clamp, lerp, mul as times, qmul, qrot, smooth, type Q4, type V3 } from "../shared/sunbound.ts";
import { ALIGHT, ANSWER, KEEPS, LANCE, LINE, RIM, STREETS, cutAt, halfAt, keepAge, lanceAge, lanceNow, stationOf } from "../shared/sunboundbarrage.ts";
import { BERTHS, seeded } from "../shared/sunboundfleet.ts";
import { BASIN, BIG, BODY, SPIRE, eyeAt, isSpire } from "../shared/sunboundspire.ts";
import { CROWN, landAt } from "../shared/sunboundshore.ts";
import { KEEP } from "./sunboundbarragemesh.ts";
import { matrix, rx, ry, rz } from "./sunboundpose.ts";
import type { Kit } from "./sunboundfront.ts";

const QI: Q4 = [0, 0, 0, 1], TAU = Math.PI * 2, F = BASIN.floor;
const FIRE: V3 = [7, 3, 0.8], OURS: V3 = [3.4, 4.6, 5.6];
const k3 = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];
const mix = (a: V3, b: V3, u: number): V3 => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
const arc = (a: V3, b: V3, u: number, high: number): V3 => { const p = mix(a, b, u); return [p[0], p[1] + high * 4 * u * (1 - u), p[2]]; };
/** The tower's rack on each shoulder, and its quick guns: how high, and which way they look. */
export const RACKS = { y: 88, a: [-1.12, 1.12] } as const;
export const FLAK: readonly { y: number; a: number }[] = [{ y: 74, a: -0.5 }, { y: 74, a: 0.6 }, { y: 100, a: -1.9 }, { y: 100, a: 1.9 }];

export class Barrage {
  /** How bright it is just now for everything round about, 0..1. */
  flash = 0;
  /** What has been seen to happen: so nothing goes off twice, and nothing that was missed goes off late. */
  private done = new Set<string>();
  static here = (k: Kit) => k.v.mission === "r_shore" && isSpire(k.v.stage);

  draw(k: Kit) {
    this.flash = Math.max(0, this.flash - k.dt * 2.2);
    // What happens close to the player comes first: far smoke gives way early, and far fire after it.
    const busy = k.c.busy ?? 0, puff = k.puff;
    if (busy > 0.5) k = { ...k, puff: (p) => { if (p.life > 2.5 || (busy > 0.74 && p.life > 0.3)) return; puff(p); } };
    const v = k.v, war = Barrage.here(k);
    this.keeps(k, war);
    if (v.mission === "r_line") return;
    if (!war) { this.done.clear(); if (v.mission === "r_crown") this.wrecks(k); return; }
    const boom = v.props.boom !== undefined;
    this.wrecks(k);
    this.rim(k);
    this.streets(k);
    if (v.props.felled) this.beach(k);
    if (boom) return;
    const now = lanceNow(v.props, k.t);
    if (now) this.lance(k, now.i, now.t);
    this.broadsides(k, now);
    this.answer(k);
  }
  private once(id: string) { if (this.done.has(id)) return false; this.done.add(id); return true; }

  // ——— fire and smoke, thriftily: there is a great deal of it and all of it is far away ———
  /** A burst seen from a long way off. `s` metres across the first ball of it. */
  private pop(k: Kit, p: V3, s: number, soot = 0.5, tint: V3 = FIRE) {
    const o = k.rel(...p);
    if (!k.vis(o, s * 5, 2400)) return;
    k.puff({ x: p[0], y: p[1], z: p[2], life: 0.14, s0: s * 1.6, s1: s * 2.6, r: tint[0], g: tint[1], b: tint[2], a: -0.7, drag: 0 });
    const n = k.low ? 3 : 5;
    this.fire(k, p, s, n, 1.5);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, e = Math.random() - 0.3, w = s * (1 + Math.random() * 2);
      if (i < n * 0.6 && soot > 0) k.puff({ x: p[0], y: p[1], z: p[2], vx: Math.cos(a) * w * 0.6 + 2, vy: e * w * 0.5 + s * 0.6, vz: Math.sin(a) * w * 0.6, life: 2 + Math.random() * 2, s0: s * 1.2, s1: s * 4, r: 0.05, g: 0.048, b: 0.05, a: 0.5 * soot, drag: 1 });
      k.puff({ x: p[0], y: p[1], z: p[2], vx: Math.cos(a) * w * 5, vy: Math.random() * w * 4, vz: Math.sin(a) * w * 5, life: 0.7 + Math.random() * 0.8, s0: s * 0.09, s1: s * 0.03, r: 9, g: 4, b: 1.4, a: -1, drag: 0.6, stretch: 0.06, fall: 9 });
    }
  }
  /** Something the size of a street goes up: heard in the stomach. */
  private great(k: Kit, p: V3, s: number, glare = 0.3) {
    k.puff({ x: p[0], y: p[1], z: p[2], life: 0.18, s0: s * 2, s1: s * 3.6, r: 6, g: 3.6, b: 1.6, a: -0.8, drag: 0 });
    this.fire(k, p, s, k.low ? 6 : 11, 3.2);
    for (let i = 0; i < (k.low ? 8 : 20); i++) {
      const a = Math.random() * TAU, e = Math.random() - 0.25, w = s * (1.4 + Math.random() * 2.4);
      if (i % 2) k.puff({ x: p[0], y: p[1], z: p[2], vx: Math.cos(a) * w * 0.8 + 2, vy: e * w * 0.6 + s * 0.5, vz: Math.sin(a) * w * 0.8, life: 3 + Math.random() * 2, s0: s * 1.1, s1: s * 3.2, r: 0.05, g: 0.047, b: 0.05, a: 0.5, drag: 1.1 });
      k.puff({ x: p[0], y: p[1], z: p[2], vx: Math.cos(a) * w * 3.4, vy: (e + 0.25) * w * 3.6, vz: Math.sin(a) * w * 3.4, life: 1 + Math.random() * 1.4, s0: s * 0.06, s1: s * 0.02, r: 9, g: 4, b: 1.4, a: -1, drag: 0.5, stretch: 0.06, fall: 12 });
    }
    k.burst(p[0], p[1], p[2], s * 9);
    this.flash = Math.min(0.16, Math.max(this.flash, glare * 0.5));
  }
  /** Rolling fire: `n` lobes of it, thrown out at `push` times their own size a second. */
  private fire(k: Kit, p: V3, s: number, n: number, push: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, e = Math.random() * 1.5 - 0.5, w = s * push * (0.25 + Math.random()), f = 0.75 + Math.random() * 0.5;
      k.puff({ x: p[0] + (Math.random() - 0.5) * s, y: p[1] + (Math.random() - 0.5) * s, z: p[2] + (Math.random() - 0.5) * s, vx: Math.cos(a) * w, vy: e * w * 0.8 + s * 0.3, vz: Math.sin(a) * w, life: (0.8 + Math.random() * 0.9) * (0.7 + s * 0.03), s0: s * 0.7 * f, s1: s * 2 * f, r: 1, g: 1, b: 1, a: -1, drag: 2, seed: 1 + Math.random() });
    }
  }
  /** Something that goes on burning: its fire, and the column that leans away from it. */
  private burn(k: Kit, p: V3, s: number, rate = 1, dark = 1.4) {
    if (!k.vis(k.rel(...p), s * 8, 2600)) return;
    const n = rate * (k.low ? 0.5 : 1);
    if (Math.random() < k.dt * 3.4 * n) k.puff({ x: p[0] + (Math.random() - 0.5) * s, y: p[1], z: p[2] + (Math.random() - 0.5) * s, vx: 1.2, vy: s * (0.5 + Math.random() * 0.5), vz: 0.5, life: 1.1 + Math.random() * 0.7, s0: s * 0.8, s1: s * 1.25, r: 1, g: 1, b: 1, a: -1, drag: 0.4, seed: 1 + Math.random() });
    if (Math.random() < k.dt * 1.05 * n) k.puff({ x: p[0] + (Math.random() - 0.5) * s, y: p[1] + s * 0.6, z: p[2] + (Math.random() - 0.5) * s, vx: 3.4, vy: 4 + s * 0.35, vz: 1.6, life: 9 + Math.random() * 4, s0: s * 1.1, s1: s * 3.9, r: 0.045 * dark, g: 0.045 * dark, b: 0.05 * dark, a: 0.62, drag: 0.05 });
    const f = Math.max(s * 1.6, Math.hypot(...k.rel(...p)) * 0.012);
    k.puff({ x: p[0], y: p[1], z: p[2], life: Math.max(0.02, k.dt * 1.5), s0: f, s1: f, r: 0.9, g: 0.32, b: 0.08, a: -0.4 * (0.8 + 0.2 * Math.sin(k.t * 13 + p[0])), drag: 0 });
  }

  // ——— the line ———
  /** A place for each of the siege line while there is a tower to fight, or null for the ones that are gone. */
  sky(k: Kit, n: number): { p: V3; q: Q4; burn: number; open: number } | null | undefined {
    if (!Barrage.here(k)) return undefined;
    const i = LINE.findIndex((s) => s.n === n);
    if (i < 0) return undefined;
    const p = k.v.props, age = i < 4 ? lanceAge(p, i, k.t) : null;
    if (age !== null && age >= LANCE.crack) return null;
    const s = stationOf(i, k.t), wake = k.v.stage === "spirewake" ? smooth(0, 9, k.cue ? k.r * 0.5 : k.st + 3) : 1, boom = p.boom === undefined ? 0 : p.boom < 0 ? 60 : Math.max(0, k.st - p.boom - 6);
    // Down out of the cloud when it rises, and up again when there is nothing left to fight.
    const up = 520 * (1 - wake) + 1.1 * boom * boom;
    if (up > 500) return null;
    const hit = age === null ? 0 : smooth(LANCE.charge, LANCE.crack, age), shake = hit * 1.6 * Math.sin(k.t * 23);
    return { p: [s.p[0] + shake, s.p[1] + up - 5 * hit, s.p[2]], q: qmul(s.q, qmul(rz(0.1 * hit), rx(-0.05 * hit))), burn: 0.55 + 0.3 * (1 - wake), open: this.salvo(i, k.t, lanceNow(p, k.t)).open };
  }
  /** Her guns: how open her galleries are, and how long ago the last volley began. Every ship keeps her own time but for the one volley they all fire together. */
  private salvo(i: number, time: number, now: { i: number; t: number } | null): { open: number; n: number; u: number; all: boolean } {
    if (now && now.t > ANSWER.from - 1.2 && now.t < ANSWER.hit + 1) { const u = now.t - ANSWER.from; return { open: smooth(-1.1, -0.2, u) * (1 - smooth(1.2, 2.2, u)), n: -1 - now.i, u, all: true }; }
    const every = 5.6 + 2.4 * seeded(i, 21), a = time / every + seeded(i, 22), n = Math.floor(a), u = (a - n) * every - 1;
    return { open: smooth(-0.9, 0, u) * (1 - smooth(1, 2, u)), n, u, all: false };
  }
  /** A broadside: six shells one after another, over the crater road to a keep, or to the tower, which hardly notices. */
  private broadsides(k: Kit, now: { i: number; t: number } | null) {
    const p = k.v.props, up = KEEPS.map((_, j) => j).filter((j) => keepAge(p, j, k.t) === null);
    LINE.forEach((s, i) => {
      if (i < 4 && lanceAge(p, i, k.t) !== null) return;
      const v = this.salvo(i, k.t, now), pose = stationOf(i, k.t);
      if (v.u < 0 || v.u > 4) return;
      const mine = v.all ? KEEPS.map((_, q) => q).filter((q) => KEEPS[q].for === now!.i) : [], j = v.all ? mine[i % mine.length] : seeded(v.n, 30 + i) < 0.35 || !up.length ? -1 : up[Math.floor(seeded(v.n, 31 + i) * up.length)], keep = KEEPS[j];
      const shells = v.all ? 9 : 6, long = v.all ? 1.75 : 1.9;
      // Which of her sides is toward it.
      const to0: V3 = keep ? [keep.x, landAt(keep.x, keep.z) + keep.h * 0.8, keep.z] : [SPIRE.x, 230, SPIRE.z], r = qrot(pose.q, [1, 0, 0]), side = r[0] * (to0[0] - pose.p[0]) + r[2] * (to0[2] - pose.p[2]) > 0 ? 1 : -1;
      for (let h = 0; h < shells; h++) {
        const u = (v.u - h * (v.all ? 0.09 : 0.14)) / long;
        if (u < 0 || u > 1 + k.dt / long) continue;
        const from = add(pose.p, qrot(pose.q, [side * 35, 19, 46 - h * (v.all ? 10 : 17)])), w = keep ? keep.h * 0.16 : 20, to: V3 = [to0[0] + (seeded(h, v.n + i) - 0.5) * 2 * w, to0[1] + (seeded(h, v.n + i + 40) - 0.6) * (keep ? keep.h * 0.5 : 190), to0[2] + (keep ? w : pose.p[2] > SPIRE.z ? 36 : -36)];
        if (u < 0.06 && this.once(`m${i}.${v.n}.${h}`)) k.puff({ x: from[0], y: from[1], z: from[2], life: 0.22, s0: 7, s1: 15, r: 7, g: 4.4, b: 2, a: -0.9, drag: 0 });
        if (u >= 1) { if (this.once(`h${i}.${v.n}.${h}`)) this.pop(k, to, keep ? 6 + 3 * seeded(h, i) : 9, keep ? 0.7 : 0.4, keep ? FIRE : [6, 5, 3.6]); continue; }
        const at = arc(from, to, u, 26), back = arc(from, to, Math.max(0, u - 0.09), 26), far = Math.hypot(...k.rel(...at)), wide = Math.max(0.5, far * 0.0032);
        k.line(back, at, wide * 0.2, wide, k3(OURS, 0.05), OURS);
      }
    });
    if (this.done.size > 900) this.done = new Set([...this.done].slice(-400));
  }

  // ——— the tower's side of it ———
  /** The beam: gathered out of the rain round the eye, let go, and drawn along a ship from end to end. */
  private lance(k: Kit, i: number, t: number) {
    if (t > LANCE.crack + 1) return;
    const eye = eyeAt("upper", k.v.spire?.hi ?? 0), s = stationOf(i, k.t), id = "L" + i;
    if (t < LANCE.charge) {
      const u = t / LANCE.charge, n = k.low ? 7 : 15;
      for (let j = 0; j < n; j++) {
        const f = (k.t * (0.7 + u) + j / n) % 1, a = seeded(j, 61) * TAU + f * 1.4, e = (seeded(j, 62) - 0.5) * 2.2, r = lerp(30, 2, f), p = (q: number): V3 => [eye[0] + Math.cos(a) * Math.cos(e) * q, eye[1] + Math.sin(e) * q, eye[2] + Math.sin(a) * Math.cos(e) * q];
        k.line(p(r + 5), p(r), 0.05, 0.4 * u + 0.1, [0, 0, 0], k3(FIRE, 0.25 + 1.2 * u));
      }
      const g = 2 + 9 * u * u + (u > 0.8 ? Math.random() * 3 : 0);
      k.puff({ x: eye[0], y: eye[1], z: eye[2], life: Math.max(0.02, k.dt * 1.5), s0: g, s1: g, r: 7 * u, g: 4.4 * u, b: 2 * u, a: -0.9, drag: 0 });
      // Who it is for: a thread, long before it is anything more.
      k.line(eye, s.p, 0.12, 0.3 + 0.4 * u, k3(FIRE, 0.14 + 0.3 * u), k3(FIRE, 0.1 + 0.35 * u * (0.6 + 0.4 * Math.sin(k.t * 30))));
      k.burst(eye[0], eye[1], eye[2], 60 * u * u);
      return;
    }
    const z = cutAt(t);
    if (z !== null) {
      const r = qrot(s.q, [1, 0, 0]), side = r[0] * (eye[0] - s.p[0]) + r[2] * (eye[2] - s.p[2]) > 0 ? 1 : -1, hit = add(s.p, qrot(s.q, [side * 33, 20 + 5 * Math.sin(t * 9), z])), j = 1 + 0.25 * Math.sin(k.t * 71);
      k.line(eye, hit, 3.2 * j, 6.4 * j, k3(FIRE, 0.5), k3(FIRE, 0.7));
      k.line(eye, hit, 1.1, 2.2, [16, 13, 9], [16, 12, 7]);
      // It goes in one side and comes out of the other.
      const out = add(s.p, qrot(s.q, [side * -40, 23, z])), past = add(out, times(add(out, times(hit, -1)), 1.6));
      k.line(out, past, 2, 0.4, k3(FIRE, 0.9), [0, 0, 0]);
      k.puff({ x: hit[0], y: hit[1], z: hit[2], life: 0.1, s0: 13 * j, s1: 15, r: 7, g: 4.2, b: 1.9, a: -0.8, drag: 0 });
      k.burst(hit[0], hit[1], hit[2], 190);
      k.burst(eye[0], eye[1], eye[2], 90);
      this.flash = Math.max(this.flash, 0.05);
      const step = Math.floor((t - LANCE.charge) / 0.17);
      if (this.once(id + "s" + step)) this.great(k, hit, 6 + 3 * seeded(step, i), 0.08);
      for (let q = 0; q < k.dt * (k.low ? 30 : 80); q++) k.puff({ x: hit[0], y: hit[1], z: hit[2], vx: (Math.random() - 0.5) * 50, vy: (Math.random() - 0.3) * 46, vz: (Math.random() - 0.5) * 50, life: 1.2, s0: 0.7, s1: 0.2, r: 9, g: 4.6, b: 1.6, a: -1, drag: 0.5, stretch: 0.05, fall: 14 });
    } else if (t < LANCE.crack) {
      // Quiet, for a second, but for what is burning inside her.
      const step = Math.floor(t * 7);
      if (this.once(id + "q" + step)) this.pop(k, add(s.p, qrot(s.q, [(seeded(step, 5) - 0.5) * 60, 14 + 18 * seeded(step, 6), (seeded(step, 7) - 0.5) * 120])), 5);
    }
  }
  /** Each half of each ship it has cut: coming down, or lying where it fell. */
  private wrecks(k: Kit) {
    const p = k.v.props;
    for (let i = 0; i < 4; i++) {
      const t = lanceAge(p, i, k.t);
      if (t === null || t < LANCE.crack) continue;
      const lit = t > 900 ? 0 : p["lance" + i], s = t - LANCE.crack, id = "W" + i, here = halfAt(i, 0, LANCE.crack, lit).at;
      if (s < 4.6) for (const [n, at, big] of [[0, 0, 20], [1, 0.4, 13], [2, 1.1, 15], [3, 1.9, 11], [4, 2.8, 14], [5, 4, 12]] as const) if (s >= at && this.once(id + "b" + n) && s < at + 0.6) {
        const h = halfAt(i, (n % 2) as 0 | 1, t, lit);
        this.great(k, n ? add(h.at, qrot(h.q, [(seeded(n, i) - 0.5) * 50, 4, (seeded(n, i + 9) - 0.5) * 50])) : add(here, qrot(h.q, [0, 0, 38])), big, n ? 0.2 : 0.42);
      }
      for (const half of [0, 1] as const) {
        const h = halfAt(i, half, t, lit), o = k.rel(...h.p), sunk = i === 3 && h.down > 0 ? 9 * smooth(0, 26, h.down) : 0;
        if (k.vis(k.rel(...h.at), 60, 3200)) k.raw({ mesh: k.c.mesh("siegehalf:" + half), bones: single(h.q, [o[0], o[1] - sunk, o[2]]), glow: (h.down > 40 ? 0.5 : 1) * (0.8 + 0.2 * Math.sin(k.t * 11 + half * 2)), far: true, shadow: false });
        const cut = add(h.p, qrot(h.q, [0, 17, 0]));
        if (h.down < 0) {
          // Everything she trails: fire at the break, and the black of it all the way up to where she was.
          for (let n = 0; n < k.dt * (k.low ? 14 : 30) || Math.random() < 0.02; n++) { const x = (Math.random() - 0.5) * 50, q = add(h.p, qrot(h.q, [x, 8 + Math.random() * 20, (half ? 1 : -1) * Math.random() * 20])); k.puff({ x: q[0], y: q[1], z: q[2], vx: 2, vy: 5, vz: 1, life: 1.3 + Math.random() * 0.9, s0: 7, s1: 14, r: 1, g: 1, b: 1, a: -1, drag: 0.4, seed: 1 + Math.random() }); }
          for (let n = 0; n < k.dt * (k.low ? 4 : 9) || Math.random() < 0.01; n++) k.puff({ x: cut[0] + (Math.random() - 0.5) * 40, y: cut[1] + 6, z: cut[2] + (Math.random() - 0.5) * 14, vx: 3, vy: 6, vz: 1.4, life: 5 + Math.random() * 3, s0: 10, s1: 26, r: 0.05, g: 0.046, b: 0.05, a: 0.55, drag: 0.1 });
          k.burst(cut[0], cut[1], cut[2], 80);
        } else {
          const y = i === 3 ? 0.5 : Math.max(0, landAt(h.at[0], h.at[2]));
          if (this.once(id + "d" + half) && h.down < 0.8) {
            this.great(k, [h.at[0], y + 6, h.at[2]], 24, 0.36);
            // A wall of what she fell into, going outward: earth, or the harbour.
            for (let n = 0; n < (k.low ? 20 : 46); n++) { const a = Math.random() * TAU, w = 20 + Math.random() * 26, sea = i === 3; k.puff({ x: h.at[0] + Math.cos(a) * 22, y, z: h.at[2] + Math.sin(a) * 22, vx: Math.cos(a) * w, vy: (sea ? 22 : 9) + Math.random() * 18, vz: Math.sin(a) * w, life: 3 + Math.random() * 2, s0: 7, s1: 28, r: sea ? 0.5 : 0.16, g: sea ? 0.56 : 0.15, b: sea ? 0.6 : 0.145, a: 0.5, drag: 0.9, fall: sea ? 12 : 4 }); }
            if (i === 3) for (let n = 0; n < 4; n++) k.ring(h.at[0] + (Math.random() - 0.5) * 40, h.at[2] + (Math.random() - 0.5) * 40);
          }
          if (h.down < 1.4 && this.once(id + "e" + half + Math.floor(h.down * 3))) this.pop(k, [h.at[0] + (Math.random() - 0.5) * 60, y + 10, h.at[2] + (Math.random() - 0.5) * 40], 10);
          this.burn(k, [cut[0], Math.max(y + 5, cut[1] - sunk), cut[2]], i === 3 ? 15 : 19, 1.1);
          if (h.down < 0.3) k.burst(h.at[0], y + 10, h.at[2], 260 * (1 - h.down / 0.3));
        }
      }
      // Whoever could get out of her: small lights, going down by themselves.
      if (s < 30) for (let n = 0; n < 5; n++) {
        const u = s - 0.5 - n * 0.5;
        if (u < 0) continue;
        const a = n * 1.3 + i, c: V3 = [here[0] + Math.cos(a) * (16 + 11 * u ** 0.8), here[1] - 3 - 6.4 * u, here[2] + Math.sin(a) * (16 + 11 * u ** 0.8) + 3 * u], on = (k.t * 1.3 + n * 0.23) % 1 < 0.35, g = Math.max(2, Math.hypot(...k.rel(...c)) * 0.012);
        if (c[1] < Math.max(0, landAt(c[0], c[2])) + 1) continue;
        k.host("capsule", k.rel(...c), rz(0.12 * Math.sin(k.t * 1.4 + n)), 1, on ? 3 : 0.1);
        if (on) k.puff({ x: c[0], y: c[1] + 4.4, z: c[2], life: k.dt * 1.4, s0: g, s1: g, r: 7, g: 3.2, b: 0.5, a: -1, drag: 0 });
      }
    }
  }
  /** What it does all the time to everything in the air: flak, a burning sun every few seconds, and rockets from its shoulders. */
  private answer(k: Kit) {
    if (k.v.stage === "spirewake" && k.cue && k.r < 4) return;
    const p = k.v.props, T = k.t, left = LINE.map((_, i) => i).filter((i) => !(i < 4 && lanceAge(p, i, T) !== null));
    const out = (a: number, y: number, r: number): V3 => [SPIRE.x + Math.sin(a) * r * BIG, F + y * BIG, SPIRE.z + Math.cos(a) * r * BIG * 0.9];
    // Flak: a stitch of tracer, and a black flower at the end of it.
    FLAK.forEach((g, i) => {
      const every = 1.15 + 0.4 * i * 0.3, a = T / every + i * 0.37, n = Math.floor(a), u = a - n, s = LINE[left[Math.floor(seeded(n, 81 + i) * left.length)] ?? 4], from = out(g.a, g.y + 1, 8.5);
      const to: V3 = [s.p[0] * (0.6 + 0.6 * seeded(n, 83 + i)) + (seeded(n, 82 + i) - 0.5) * 150, s.p[1] + (seeded(n, 84 + i) - 0.3) * 90, lerp(SPIRE.z, s.p[2], 0.55 + 0.4 * seeded(n, 85 + i)) + (seeded(n, 86 + i) - 0.5) * 60];
      for (let j = 0; j < 3; j++) { const w = u * 1.5 - j * 0.13; if (w > 0 && w < 1) { const a1 = mix(from, to, w), a0 = mix(from, to, Math.max(0, w - 0.06)), wide = Math.max(0.22, Math.hypot(...k.rel(...a1)) * 0.0018); k.line(a0, a1, wide * 0.3, wide, k3(FIRE, 0.1), k3(FIRE, 0.8)); } }
      if (u > 0.667 && this.once(`f${i}.${n}`) && u < 0.95) {
        k.puff({ x: to[0], y: to[1], z: to[2], life: 0.12, s0: 7, s1: 11, r: 7, g: 4, b: 1.8, a: -0.9, drag: 0 });
        for (let j = 0; j < 2; j++) k.puff({ x: to[0] + (Math.random() - 0.5) * 5, y: to[1], z: to[2], vx: 2, vy: 0.4, vz: 1, life: 4, s0: 4, s1: 12, r: 0.045, g: 0.045, b: 0.05, a: 0.6, drag: 0.3 });
      }
    });
    // A burning sun for a ship: up out of a vent in a long curve. Some of them arrive.
    {
      const every = 4.3, a = T / every + 0.4, n = Math.floor(a), u = ((a - n) * every) / 2.7, i = left[Math.floor(seeded(n, 91) * left.length)];
      if (i !== undefined && u <= 1 + k.dt) {
        const s = stationOf(i, T), v = (seeded(n, 92) < 0.5 ? -1 : 1) * 0.72, from = out(v, BODY.vents, 8), hits = seeded(n, 93) < 0.55, to = add(s.p, qrot(s.q, [hits ? (seeded(n, 94) - 0.5) * 50 : 90, hits ? 30 : 50, (seeded(n, 95) - 0.5) * 110]));
        if (u < 1) {
          const at = arc(from, to, u, 70), back = arc(from, to, Math.max(0, u - 0.07), 70), g = Math.max(4, Math.hypot(...k.rel(...at)) * 0.018);
          k.line(back, at, 0.4, 3, k3(FIRE, 0.05), k3(FIRE, 1.1));
          k.puff({ x: at[0], y: at[1], z: at[2], life: Math.max(0.02, k.dt * 1.5), s0: g, s1: g, r: 7, g: 4, b: 1.7, a: -0.9, drag: 0 });
          if (Math.random() < k.dt * 14) k.puff({ x: at[0], y: at[1], z: at[2], vy: 1, life: 2.4, s0: 1.6, s1: 6, r: 0.12, g: 0.1, b: 0.1, a: 0.4, drag: 0.4 });
        } else if (this.once("u" + n)) hits ? this.great(k, to, 8, 0.16) : this.pop(k, to, 10);
      }
    }
    // Rockets, eight at a time: at the ships, and every other time over your head to the ones on the beach.
    {
      const every = 7.2, a = T / every, n = Math.floor(a), t = (a - n) * every, beach = n % 2 === 1, i = left[Math.floor(seeded(n, 71) * left.length)] ?? 4, rack = RACKS.a[beach ? (n >> 1) % 2 : LINE[i].p[0] < 0 ? 0 : 1], from = out(rack, RACKS.y, 11);
      for (let j = 0; j < 8; j++) {
        const long = beach ? 3.1 : 2.4, u = (t - j * 0.12) / long;
        if (u < 0 || u > 1 + k.dt) continue;
        const berth = BERTHS[ALIGHT[j % ALIGHT.length]], s = LINE[i].p, to: V3 = beach ? [berth[0] + (seeded(n, j) - 0.5) * 60, 1, 190 + 70 * seeded(n, j + 9)] : [s[0] + (seeded(n, j) - 0.5) * 130, s[1] + (seeded(n, j + 20) - 0.2) * 60, s[2] + (seeded(n, j + 30) - 0.5) * 60];
        const w = (q: number): V3 => { const b = arc(from, to, q, beach ? 62 : 34), k0 = Math.sin(q * Math.PI) * (9 + 7 * seeded(j, 41)), f = q * 11 + j * 2.1; return [b[0] + Math.sin(f) * k0, b[1] + Math.cos(f * 0.8) * k0 * 0.6, b[2]]; };
        if (u >= 1) { if (this.once(`r${n}.${j}`)) { this.pop(k, to, beach ? 5 : 6.5, 0.8); if (beach) k.ring(to[0], to[2]); } continue; }
        const N = k.low ? 4 : 9, far = Math.hypot(...k.rel(...w(u))), wide = Math.max(0.3, far * 0.0022);
        for (let q = 0; q < N; q++) { const u0 = Math.max(0, u - (q + 1) * 0.022), u1 = Math.max(0, u - q * 0.022), g = 1 - q / N; if (u1 > 0) k.line(w(u0), w(u1), wide * (0.8 + q * 0.12), wide * (0.7 + q * 0.12), q ? k3([0.5, 0.42, 0.36], g * 0.5) : k3(FIRE, 0.5), q ? k3([0.5, 0.42, 0.36], g * 0.6) : k3(FIRE, 1.2)); }
        k.puff({ x: w(u)[0], y: w(u)[1], z: w(u)[2], life: Math.max(0.02, k.dt * 1.5), s0: Math.max(1, far * 0.008), s1: Math.max(1, far * 0.008), r: 6, g: 3, b: 1, a: -0.8, drag: 0 });
      }
    }
    // The city's keeps are in it as well, for as long as they stand.
    KEEPS.forEach((q, j) => { if (keepAge(p, j, T) === null) this.keepFires(k, j, left); });
  }
  /** What it has open for all this, on the body of the tower itself. `pose` is the tower's four lengths. */
  weapons(k: Kit, pose: readonly { q: Q4; p: V3 }[], rise: number) {
    const now = lanceNow(k.v.props, k.t), open = now && now.t < LANCE.crack ? smooth(0.1, LANCE.charge, now.t) * (1 - smooth(LANCE.charge + LANCE.sweep, LANCE.crack, now.t)) : 0, wake = smooth(0.55, 1, rise);
    const on = (bone: number, p: V3): V3 => add(pose[bone].p, qrot(pose[bone].q, times(p, BIG))), hi = k.v.spire?.hi ?? 0, eye = BODY.upper;
    const m = new Float32Array(48), base = qmul(pose[3].q, ry(hi)), o = on(3, [Math.sin(hi) * eye.r, eye.y, Math.cos(hi) * eye.r]);
    for (let i = 0; i < 3; i++) { const spin = rz((i / 3) * TAU + 0.5), q = qmul(qmul(base, spin), rx(-lerp(1.25, 0.32, open))), at = add(o, qrot(qmul(base, spin), [0, 3 * BIG, -0.6 * BIG])); k.raw({ mesh: k.c.mesh("spirehorn"), bones: single(q, k.rel(...at), (0.4 + 0.75 * wake) * BIG), glow: 0.15 + 1.5 * open, far: true, shadow: false }); }
    // The rockets' lids lift before each flight.
    const every = 7.2, a = k.t / every, t = (a - Math.floor(a)) * every, lid = Math.max(1 - smooth(1.2, 2, t), smooth(every - 1, every - 0.2, t)) * wake;
    for (const h of RACKS.a) { const q = qmul(pose[2].q, ry(h)), p = k.rel(...on(2, [Math.sin(h) * 8.4 * wake, RACKS.y, Math.cos(h) * 7.6 * wake])); matrix(m, 0, q, p, BIG); matrix(m, 1, qmul(q, rx(-1.2 * lid)), add(p, qrot(q, times([0, 2.4 * lid, -0.4 * lid], BIG))), BIG); matrix(m, 2, qmul(q, rx(1.2 * lid)), add(p, qrot(q, times([0, -2.4 * lid, -0.4 * lid], BIG))), BIG); k.raw({ mesh: k.c.mesh("spirerack"), bones: new Float32Array(m), glow: 0.2 + lid, far: true, shadow: false }); }
    for (const [i, g] of FLAK.entries()) { const q = qmul(pose[2].q, qmul(ry(g.a + 0.4 * Math.sin(k.t * 0.8 + i)), rx(-0.5 - 0.2 * Math.sin(k.t * 0.6 + i * 2)))); k.raw({ mesh: k.c.mesh("spireflak"), bones: single(q, k.rel(...on(2, [Math.sin(g.a) * (g.y > 90 ? 5.8 : 7.6), g.y, Math.cos(g.a) * (g.y > 90 ? 5 : 6.6)])), (1.3 * wake + 0.01) * BIG), far: true, shadow: false }); }
  }

  // ——— the city ———
  /** One keep fires at the line: two flashes and two long shells. */
  private keepFires(k: Kit, j: number, left: readonly number[]) {
    const every = 3.4 + j * 0.45, a = k.t / every + j * 0.29, n = Math.floor(a), t = (a - n) * every, i = left[Math.floor(seeded(n, 101 + j) * left.length)];
    if (i === undefined || t > 2) return;
    const s = LINE[i].p, m = this.muzzle(j, i);
    for (const w of [0, 1]) {
      const u = (t - w * 0.16) / 1.6;
      if (u < 0 || u > 1 + k.dt) continue;
      const to: V3 = [s[0] + (seeded(n, w + 5) - 0.5) * 90, s[1] + 8 + 34 * seeded(n, w + 6), s[2] - 30];
      if (this.once(`k${j}.${n}.${w}`)) k.puff({ x: m[0], y: m[1], z: m[2], life: 0.22, s0: 8, s1: 17, r: 7, g: 3.6, b: 1.2, a: -0.9, drag: 0 });
      if (u >= 1) { if (this.once(`K${j}.${n}.${w}`)) this.pop(k, to, 5, 0.6); continue; }
      const wide = Math.max(0.5, Math.hypot(...k.rel(...mix(m, to, u))) * 0.003);
      k.line(arc(m, to, Math.max(0, u - 0.08), 14), arc(m, to, u, 14), wide * 0.2, wide, k3(FIRE, 0.05), k3(FIRE, 0.8));
    }
  }
  private muzzle(j: number, i: number): V3 {
    const q = KEEPS[j], s = q.h / 100, h = Math.atan2(LINE[i].p[0] - q.x, -(LINE[i].p[2] - q.z));
    return [q.x + Math.sin(h) * 26 * s, landAt(q.x, q.z) + (KEEP[2] + 12) * s, q.z - Math.cos(h) * 26 * s];
  }
  /** The gun keeps: whole, coming apart, and what is left. They were there long before the tower woke, and their stumps are there a year after. */
  private keeps(k: Kit, war: boolean) {
    const p = k.v.props, year = k.v.mission === "r_line";
    KEEPS.forEach((q, j) => {
      const s = q.h / 100, y = landAt(q.x, q.z), base = k.rel(q.x, y, q.z);
      if (!k.vis(add(base, [0, q.h * 0.5, 0]), q.h, 4200)) return;
      const t = keepAge(p, j, k.t), m = new Float32Array(64), turn = ry(-q.yaw), fall = t === null ? 0 : t, way = q.x < 0 ? -1 : 1;
      // The crown goes over sideways, the waist is crushed under it, and both come down the outside.
      const u = clamp(fall / 4.4, 0, 1), d = u * u, tip = way * -1.9 * smooth(0, 0.9, u) ** 1.5, put = (bone: number, at: number, dx: number, down: number, roll: number) => { const lq = qmul(turn, rz(roll)), c: V3 = [0, at * s, 0], o = add(base, add(qrot(turn, [dx, 0, 0]), [0, at * s - down, 0])); matrix(m, bone, lq, add(o, times(qrot(lq, c), -1)), s); };
      matrix(m, 0, turn, base, s);
      put(1, 58, way * 15 * d * s, (58 - 12) * s * d, tip * 0.55);
      put(2, 82, way * 44 * u * s, (82 - 10) * s * d, tip);
      const aim = !year && war && t === null ? Math.atan2(LINE[4 + (j % 4)].p[0] - q.x, -(LINE[4 + (j % 4)].p[2] - q.z)) + 0.2 * Math.sin(k.t * 0.4 + j) : q.yaw, gq = t === null ? ry(-aim) : qmul(turn, rz(tip * 1.3));
      if (t === null) matrix(m, 3, gq, base, s);
      else { const c: V3 = [0, 95 * s, 0], o = add(base, add(qrot(turn, [way * 62 * u * s, 0, 8 * u]), [0, (95 + 26 * u * (1 - u) * 4) * s - (95 - 6) * s * d, 0])); matrix(m, 3, gq, add(o, times(qrot(gq, c), -1)), s); }
      k.raw({ mesh: k.c.mesh("gunkeep"), bones: m, glow: year ? 0.05 : t === null ? 1 : fall > 60 ? 0.35 : 0.8, far: true, shadow: false });
      if (t === null || year) return;
      const top: V3 = [q.x, y + KEEP[0] * s + 4, q.z];
      if (t < 5) {
        for (const [n, at, big, h] of [[0, 0, 32, 84], [1, 0.35, 21, 62], [2, 0.9, 25, 50], [3, 1.8, 17, 46], [4, 3, 18, 30], [5, 4.3, 26, 6]] as const) if (t >= at && this.once(`B${j}.${n}`) && t < at + 0.6) this.great(k, [q.x + way * (n > 2 ? 26 : 0) * s + (seeded(n, j) - 0.5) * 16, y + h * s, q.z + 14], big, n ? 0.18 : 0.4);
        // Stone thrown out in arcs with fire behind it, and the dust that comes rolling after.
        if (t < 0.5) for (let n = 0; n < k.dt * (k.low ? 60 : 160); n++) { const a = Math.random() * TAU, w = 18 + Math.random() * 40; k.puff({ x: q.x, y: y + 78 * s, z: q.z, vx: Math.cos(a) * w, vy: 16 + Math.random() * 34, vz: Math.sin(a) * w, life: 3 + Math.random() * 2, s0: 2.4, s1: 0.9, r: 7, g: 2.6, b: 0.7, a: -0.9, drag: 0.15, stretch: 0.05, fall: 17 }); }
        if (t > 1) for (let n = 0; n < k.dt * (k.low ? 7 : 16); n++) k.puff({ x: q.x + (Math.random() - 0.3) * way * 70 * s, y: y + 4 + Math.random() * 20, z: q.z + 20, vx: (Math.random() - 0.5) * 16, vy: 3 + Math.random() * 5, vz: 7, life: 5 + Math.random() * 3, s0: 10, s1: 34, r: 0.15, g: 0.14, b: 0.135, a: 0.5, drag: 0.4 });
      }
      this.burn(k, top, 15 * s, t > 200 ? 0.5 : 1);
      if (t > 4) this.burn(k, [q.x + way * 40 * s, y + 9, q.z + 12], 9, 0.6);
    });
  }
  /** Shells that were meant for the hanging city: its near edge goes up in places, and pieces of it come down for a long time. */
  private rim(k: Kit) {
    RIM.forEach((q, n) => {
      const age = lanceAge(k.v.props, q.for, k.t), t = age === null ? -1 : age - ANSWER.hit - 1.6 - n * 0.35, p: V3 = [CROWN.x + q.p[0], CROWN.low + q.p[1], CROWN.z + q.p[2]];
      if (t < 0) return;
      if (t < 3) for (const [j, at] of [[0, 0], [1, 0.4], [2, 1.2]] as const) if (t >= at && this.once(`R${n}.${j}`) && t < at + 0.6) this.great(k, add(p, [(seeded(j, n) - 0.5) * 50, (seeded(j, n + 4) - 0.5) * 20, 20]), 26 - j * 5, 0.2);
      this.burn(k, p, 18, 1);
      // Burning pieces of the edge of a street, a long way down.
      if (t < 40) for (let j = 0; j < 3; j++) { const u = ((t + j * 2.3) % 7) / 7, at = (w: number): V3 => [p[0] + (j - 1) * 26 + 14 * w, p[1] - 380 * w * w, p[2] + 30 + 20 * w]; k.line(at(Math.max(0, u - 0.05)), at(u), 0.6, 3.4, k3(FIRE, 0.03), k3(FIRE, 0.7 * (1 - u))); }
    });
  }
  /** Roofs in the town, set alight by what came down on them. */
  private streets(k: Kit) {
    STREETS.forEach((q, n) => {
      const age = lanceAge(k.v.props, q.for, k.t), t = age === null ? -1 : age - 7.4 - (n % 2) * 1.7;
      if (t < 0) return;
      if (t < 0.6 && this.once("S" + n)) this.great(k, q.p, 9, 0.12);
      this.burn(k, q.p, 5.5, 0.8);
    });
  }
  /** Behind you, on the sand: the ones that were hit where they stood. */
  private beach(k: Kit) {
    ALIGHT.slice(0, 1 + (k.v.props.felled ?? 0)).forEach((n, i) => { const [x, z] = BERTHS[n]; this.burn(k, [x + 2, 7, z + 8], 3.4 + (i % 2), 0.8); });
  }
}
const single = (q: Q4, o: V3, s = 1) => { const m = new Float32Array(16); matrix(m, 0, q, o, s); return m; };
/** What this needs, and what of it is there before and after. */
export const BARRAGE_WANT = ["gunkeep", "siegehalf:0", "siegehalf:1", "spirehorn", "spirerack", "spireflak"];

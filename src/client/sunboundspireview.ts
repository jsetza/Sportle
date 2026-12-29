/**
 * SUNBOUND, Reenacted: Stormspire as it is seen. The tower that comes up behind the terminus, what
 * it throws, the bomb on its rails, the machines, what has been broken and the end of it. Called by
 * sunboundfront.ts with a kit of things to draw with; positions are from the middle of the shore.
 * Every picture follows the server's numbers and clock. No rules here.
 */
import { add, clamp, lerp, mul as times, qmul, qrot, smooth, sub, type Q4, type V3 } from "../shared/sunbound.ts";
import { ARMS, AWNING, BASIN, BIG, BLUE, BODY, BUTTRESS, FALL, GANTRY, HIT_SHIPS, LUCKY, MACHINE, PARAPETS, PIT, RAKE, RETREAT, SHELLS, SLED, SPIRE, SUNS, THROWN, VAULT, WALK, eyeAt, frontAt, isSpire, rakeAt, readSpire, risen, sledAt, strideAt, sunsOf, wokenFor, RISE, armBend, armOpen, type Machine, type SpireAttack } from "../shared/sunboundspire.ts";
import { seeded } from "../shared/sunboundfleet.ts";
import { lashOf } from "../shared/sunboundwrath.ts";
import { landAt } from "../shared/sunboundshore.ts";
import { matrix, rx, ry, rz } from "./sunboundpose.ts";
import { HIPS, LENGTHS } from "./sunboundspiremesh.ts";
import { WrathShow } from "./sunboundwrathview.ts";
import { Barrage } from "./sunboundbarrage.ts";
import type { Kit } from "./sunboundfront.ts";

const F = BASIN.floor, W = BASIN.water, TAU = Math.PI * 2, QI: Q4 = [0, 0, 0, 1];
const ORANGE: V3 = [6, 2.7, 0.8], DIM: V3 = [0.9, 0.38, 0.1];
const k3 = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];
/** Seconds since the moment a number names in the stage as it is shown; long ago for -1; null when it hasn't happened. */
const since = (k: Kit, key: string): number | null => { const a = k.v.props[key]; return a === undefined || a === 0 ? null : a < 0 ? 99 : Math.max(0, k.st - a); };

export class SpireShow {
  /** What has been seen to happen already: attacks that have landed, ships that were hit. */
  private done = new Set<string>();
  private hits = new Map<number, { t: number; p: V3 }>();
  /** The war over its head. */
  readonly war = new Barrage();
  /** What it does to the landing, and every hole and thrown piece there is. */
  readonly wrath = new WrathShow();
  private lids = [0.06, 0.06, 0.06];
  private planted = -1;
  private doors = 0;
  private feet = new Map<number, number>();
  private was = "";
  /** How bright the blast is on everything just now, 0..1, for the light in the sky. */
  flash = 0;
  /** Is there a tower to be drawn or its remains? */
  static here = (k: Kit["v"]) => k.mission === "r_shore" && isSpire(k.stage);

  draw(k: Kit) {
    const v = k.v, p = v.props, year = v.mission === "r_line";
    this.flash = 0;
    if (!SpireShow.here(v) && !year) {
      const t = wokenFor(p, v.stage, k.t);
      if (t === null || !(v.mission === "r_shore" || v.mission === "r_drop")) this.lids = [0.06, 0.06, 0.06], (this.planted = -1);
      else this.pit(k, t), this.tower(k, risen(t), null, null, t);
    }
    const near = k.vis(k.rel(0, 6, -110), 60, 1500);
    if (near) this.pieces(k, year);
    if (year) { this.pit(k, 999); this.ruins(k); return; }
    if (!SpireShow.here(v)) { this.done.clear(); this.hits.clear(); this.feet.clear(); this.doors = 0; if (near) k.two("blastdoors", QI, k.rel(VAULT.x + VAULT.w / 2 - VAULT.t / 2, 4, VAULT.door.z), QI, k.rel(VAULT.x + VAULT.w / 2 - VAULT.t / 2, 4, VAULT.door.z)); return; }
    if (this.was !== v.stage) { this.was = v.stage; if (v.stage === "spirewake") this.done.clear(), this.hits.clear(); }
    const boom = since(k, "boom"), walk = v.stage === "spirewake" && k.cue ? k.r : null, s = v.spire;
    this.pit(k, 999);
    if (near) this.arena(k, boom);
    this.tower(k, 1, boom, walk);
    if (boom !== null) this.fall(k, boom);
    if (boom === null || boom < FALL.front) for (const a of s?.a ?? []) (a.k === "rake" ? this.rake(k, a) : a.k === "suns" ? this.suns(k, a) : this.hook(k, a));
    if (near) for (const m of s?.m ?? []) this.machine(k, m);
    if (near) this.people(k, boom);
  }

  /** The ground it came out of: it breaks, stands on end, and stays like that. */
  private pit(k: Kit, t: number) {
    const o = k.rel(PIT.x, BASIN.floor - 6, PIT.z), up = smooth(0, 4.5, t);
    if (up <= 0 || !k.vis(o, 120, 5200)) return;
    k.put("spirepit", QI, [o[0], o[1] - 26 * (1 - up), o[2]], PIT.r * (0.8 + 0.2 * up), { far: true, shadow: false });
    if (t > 11) { if (Math.random() < k.dt * 1.6) this.dust(k, 0.8, 5); return; }
    // Everything that was on top of it: dirt in columns, a wall of dust, whole rooms of basalt thrown over the port.
    const f = smooth(0, 1.4, t) * (1 - smooth(7.4, 11, t));
    for (let i = 0; i < k.dt * (k.low ? 16 : 44) * f; i++) this.dust(k, 1 + Math.random(), 12);
    for (let i = 0; i < k.dt * (k.low ? 8 : 22) * f; i++) { const a = Math.random() * TAU, w = 14 + 26 * Math.random(); k.puff({ x: PIT.x + Math.cos(a) * PIT.r * 0.91, y: 8, z: PIT.z + Math.sin(a) * PIT.r * 0.91, vx: Math.cos(a) * w, vy: 45 + 75 * Math.random(), vz: Math.sin(a) * w, life: 4.4 + Math.random() * 2, s0: 8, s1: 34, r: 0.2, g: 0.115, b: 0.07, a: 0.9, drag: 0.3, fall: 14 }); }
    // The fire it stands in down there, on the underside of everything it throws up.
    for (let i = 0; i < k.dt * (k.low ? 10 : 26) * f; i++) { const a = Math.random() * TAU, q = PIT.r * (0.45 + 0.52 * Math.random()); k.puff({ x: PIT.x + Math.cos(a) * q, y: 4, z: PIT.z + Math.sin(a) * q, vx: Math.cos(a) * 9, vy: 34 + 46 * Math.random(), vz: Math.sin(a) * 9, life: 1.8 + Math.random(), s0: 16, s1: 40, r: 1, g: 1, b: 1, a: -0.9, drag: 0.7, seed: 1 + Math.random() }); }
    for (let i = 0; i < k.dt * (k.low ? 60 : 190) * f; i++) { const a = Math.random() * TAU; k.puff({ x: PIT.x + Math.cos(a) * PIT.r * 0.76, y: 6, z: PIT.z + Math.sin(a) * PIT.r * 0.76, vx: Math.cos(a) * 26 * Math.random(), vy: 40 + 70 * Math.random(), vz: Math.sin(a) * 26 * Math.random(), life: 2 + 2 * Math.random(), s0: 0.5, s1: 0.2, r: 10, g: 4, b: 1.1, a: -1, drag: 0.4, stretch: 0.05, fall: 14 }); }
    k.burst(PIT.x, 30, PIT.z + 70, 420 * f);
    this.wrath.blasts.flash = Math.max(this.wrath.blasts.flash, 0.16 * f * (0.7 + 0.3 * Math.sin(k.t * 23) * Math.sin(k.t * 7.3)));
    const n = Math.floor(t * 4);
    if (t < 8 && this.once("P" + n)) this.wrath.blasts.shed([PIT.x + (seeded(n, 1) - 0.5) * 90, 12, PIT.z + 50 * seeded(n, 2)], 300, k.low ? 2 : 6, "earth", 0.3);
  }
  private dust(k: Kit, up: number, n: number) { const a = Math.random() * TAU, q = PIT.r * (0.75 + 0.5 * Math.random()); k.puff({ x: PIT.x + Math.cos(a) * q, y: 6 + 10 * Math.random(), z: PIT.z + Math.sin(a) * q, vx: Math.cos(a) * n, vy: 5 * up + 9 * Math.random(), vz: Math.sin(a) * n, life: 5 + 4 * Math.random(), s0: 14, s1: 46, r: 0.19 * up, g: 0.145 * up, b: 0.115, a: 0.5, drag: 0.5 }); }
  private once(id: string) { if (this.done.has(id)) return false; this.done.add(id); return true; }

  // ——— the tower ———
  /**
   * The four lengths of it and its legs. `rise`: how far out of the ground; `boom`: seconds since the
   * bomb; `walk`: seconds into its walk to the basin. It is drawn from the model's own metres, `BIG` times over.
   */
  private tower(k: Kit, rise: number, boom: number | null, walk: number | null, woken = 999) {
    const v = k.v, s = v.spire, t = boom ?? -1, atPit = !SpireShow.here(v), go = walk !== null ? strideAt(walk) : null, low = rise < 1 ? (1 - rise) * (BODY.high + 16) * BIG : 0, shake = low ? Math.min(1, low / 60) * 1.5 : 0;
    // It goes over inland, about its two far feet: slowly at first. The upper lengths hang back, and break when they arrive.
    const over = clamp((t - 0.75) / (FALL.over - 0.75), 0, 1), tip = 1.625 * over ** 2.7, lag = 0.13 * Math.sin(Math.PI * Math.min(1, over * 1.02)), gone = 0;
    const m = new Float32Array(128), pose: { q: Q4; p: V3 }[] = [], lean = go ? qmul(rx(go.pitch), rz(go.roll)) : low ? qmul(rx(0.006 * shake * Math.sin(k.t * 17)), rz(0.006 * shake * Math.sin(k.t * 21))) : QI;
    let at: V3 = go ? [go.x, F + go.y, go.z] : [(atPit ? PIT.x : SPIRE.x) + shake * 0.5 * Math.sin(k.t * 37), F - low, atPit ? PIT.z : SPIRE.z], q: Q4 = lean;
    if (t > 0) { const far: V3 = [0, 0, BODY.legs[2][1] * BIG], pin = add(at, far); q = rx(-tip); at = add(pin, qrot(q, times(far, -1))); at[1] += 5 * smooth(FALL.line, 0.5, t) * (1 - smooth(0.5, 0.95, t)); }
    const base = at, turn = q;
    for (let i = 0; i < 4; i++) {
      const piv = (i ? LENGTHS[i - 1] : 0) * BIG, pin = add(at, qrot(q, [0, piv, 0]));
      if (i) q = qmul(q, qmul(rx(lag * [0, 0.5, 1, 1.3][i] - 0.02 * i * smooth(0.96, 1, over)), rz((i % 2 ? 0.035 : -0.05) * smooth(0.9, 1, over))));
      at = add(pin, qrot(q, [0, -piv, 0]));
      if (i) at = add(at, qrot(q, [0, 7 * i * smooth(0.93, 1, over), 0]));
      pose.push({ q, p: at });
      matrix(m, i, q, k.rel(...at), BIG);
    }
    // Its legs: hung from the skirt, each foot where it was last put down.
    BODY.legs.forEach(([x, z], i) => {
      const hip = HIPS[i], h = add(base, qrot(turn, times(hip, BIG))), rest = times(sub([x, 0, z], hip), BIG);
      let lq = turn;
      if (go) { const to = sub(add([go.x, F, go.z], add([x * BIG, 0, z * BIG], go.feet[i])), h), a = times(rest, 1 / Math.hypot(...rest)), b = times(to, 1 / Math.hypot(...to)), c: V3 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], w = 1 + a[0] * b[0] + a[1] * b[1] + a[2] * b[2], l = Math.hypot(...c, w); lq = [c[0] / l, c[1] / l, c[2] / l, w / l]; }
      matrix(m, 4 + i, lq, k.rel(...add(h, qrot(lq, times(hip, -BIG)))), BIG);
    });
    if (go) this.tread(k, go);
    const on = (bone: number, p: V3): V3 => add(pose[bone].p, qrot(pose[bone].q, times(p, BIG))), mid = on(1, [0, 40, 0]);
    k.raw({ mesh: k.c.mesh("stormspire"), bones: m, glow: (t < 0 ? 1 : lerp(1.6, 0.12, smooth(1, 9, t))) * (0.9 + 0.1 * Math.sin(k.t * 2.1)), far: true, gone, shadow: t < 0 || t > FALL.over });
    if (t > FALL.over + 0.4) return;
    this.arms(k, pose, boom, walk, woken);
    if (t < 3 && !atPit) this.war.weapons(k, pose, 1);
    // The small one it has let down over the basin.
    const down = atPit ? 0 : walk !== null ? smooth(WALK.over - 0.4, WALK.over + 1.4, walk) : 1, live = s?.a ?? [], hook = live.some((a) => a.k === "hook" && k.t < a.at + a.warn + 0.3), rake = live.some((a) => a.k === "rake" && k.t < a.at + a.warn + a.run), pin = boom !== null ? 1 : 0, hub = down > 0 && t < 1.2;
    if (hub) k.put("spirehub", QI, k.rel(SPIRE.x, F + 42 * (1 - down) + 30 * smooth(0.2, 1.2, t), SPIRE.z), 1, { far: true, glow: 1, shadow: false });
    // The eyes: each looks where the server says it looks, and narrows before it does anything.
    const me = sub([v.x, 0, v.z], k.at), watch = Math.atan2(me[0] - base[0], me[2] - base[2]), W2 = this.wrath;
    for (const i of [0, 1, 2] as const) {
      if (i === 1 && (!hub || down < 1)) continue;
      const open0 = woken < (i === 2 ? RISE.eye : RISE.up) ? 0.06 : (i === 0 ? hook : i === 1 ? rake : W2.hot > 0.5) ? 0.34 : 0.86;
      this.lids[i] += (open0 - this.lids[i]) * (1 - Math.exp(-k.dt * 5));
      const a = i === 0 ? (atPit ? 0.5 * Math.sin(k.t * 0.23) : (s?.hi ?? 0.4)) : i === 1 ? (s?.lo ?? -0.3) : atPit ? W2.look : watch + 0.1 * Math.sin(k.t * 0.7), heading = a + (go ? 0.4 * Math.sin(k.r * 1.4 + i * 2) : 0), e = i === 0 ? BODY.upper : BODY.mid;
      const part = i === 1 ? { q: QI, p: [0, 0, 0] as V3 } : pose[i ? 1 : 3], o = i === 1 ? eyeAt("lower", heading) : on(i ? 1 : 3, [Math.sin(heading) * e.r, e.y, Math.cos(heading) * e.r]), open = pin ? 0.06 : this.lids[i], far = Math.hypot(...k.rel(...o));
      if (t > 5) continue;
      const pitch = i === 1 ? 0.32 : i ? 0.5 : -0.1, turned = qmul(part.q, qmul(ry(heading), rx(pitch))), em = new Float32Array(64), glow = (pin ? 3 : 1) * (0.9 + 0.1 * Math.sin(k.t * 17 + i)) * (open > 0.1 ? 1 : 0.1), big = i === 1 ? 1.15 : (i ? 1.45 : 0.95) * BIG;
      for (let b = 0; b < 4; b++) matrix(em, b, b === 1 ? qmul(turned, rx(0.34 * (open - 1))) : b === 2 ? qmul(turned, rx(-0.34 * (open - 1))) : turned, k.rel(...add(o, qrot(turned, [0, b === 1 ? (open - 1) * 1.5 * big : b === 2 ? (1 - open) * 1.5 * big : 0, 0]))), b === 3 ? big * (pin ? 0.2 : lerp(0.15, 1, smooth(0.08, 0.34, open))) : big);
      k.raw({ mesh: k.c.mesh("spireeye"), bones: em, glow, far: true, shadow: false });
      if (open < 0.1 && !pin) continue;
      // Seen from the far side of a harbour it is still a light.
      const dir = qrot(turned, [0, 0, 1]), to = times(k.rel(...o), -1 / Math.max(1, far)), face = Math.max(0, dir[0] * to[0] + dir[1] * to[1] + dir[2] * to[2]), g = (0.5 + face ** 3 * 2.4) * (pin ? 0.35 : 1);
      const g0 = add(o, times(dir, 1.5 * big)), size = Math.max(1.4 * big, far * 0.02) * (0.6 + 0.4 * open);
      k.puff({ x: g0[0], y: g0[1], z: g0[2], life: Math.max(0.02, k.dt * 1.5), s0: size, s1: size, r: 3.4 * g, g: 2.3 * g, b: 1.1 * g, a: -0.7, drag: 0 });
      if (i === 1) k.lamp(g0[0], g0[1], g0[2], 30 * g);
      if (pin) continue;
      // A shaft of it through the rain; the great one finds people on the ground with it.
      const l = add(g0, times(dir, i === 1 ? 46 : 240));
      if (i === 2) { const f = 0.055 * smooth(0, 1, open); k.line(g0, l, 7 * open, 34, [1.1 * f, 0.72 * f, 0.34 * f], [0, 0, 0]); }
      else k.line(g0, l, 0.9 * open * big, i ? 5 : 44, k3([0.2, 0.15, 0.08], 0.9 * g), [0, 0, 0]);
    }
    // Three vents toward the shore. They peel back before anything comes out of them.
    const sun = live.find((a) => a.k === "suns" && k.t < a.at + a.warn), storm = (v.wrath ?? []).find((a) => a.k === "rain" && k.t >= a.at && k.t < a.at + a.warn + a.run), peel = sun ? smooth(0, 0.7, k.t - sun.at) : 0, wide = storm ? smooth(0, 0.6, k.t - storm.at) : 0;
    const vent = (o: V3, q0: Q4, size: number, peel: number) => { const e = new Float32Array(64), r = k.rel(...o); matrix(e, 0, q0, r, size); for (let j = 0; j < 3; j++) { const spin = rz((j / 3) * TAU); matrix(e, j + 1, qmul(qmul(q0, spin), qmul(rx(-1.25 * peel), qmul(rz((-j / 3) * TAU), QI))), r, size); } k.raw({ mesh: k.c.mesh("spirevent"), bones: e, glow: 0.05 + peel, far: true, shadow: false }); };
    if (t < 3) for (let i = 0; i < 3; i++) {
      const a = (i - 1) * 0.72;
      vent(on(2, [Math.sin(a) * 8.2, BODY.vents, Math.cos(a) * 7.6]), qmul(pose[2].q, qmul(ry(a), rx(-0.5))), BIG, wide);
      if (hub && down === 1) vent([SPIRE.x + Math.sin(a) * 8.2, F + BODY.vents, SPIRE.z + Math.cos(a) * 8.2], qmul(ry(a), rx(0.5)), 1, peel);
    }
    if (t > 1) return;
    // Dirt and water run off it while it comes up; afterwards smoke, from low down, and steam round its feet.
    if (low > 1) for (let i = 0; i < k.dt * (k.low ? 20 : 60); i++) { const a = Math.random() * TAU, y = 20 + Math.random() * Math.max(10, rise * 58 * BIG), w = 8.8 * BIG - y * 0.05; k.puff({ x: base[0] + Math.cos(a) * w, y, z: base[2] + Math.sin(a) * w * 0.86, vx: Math.cos(a) * 5, vy: 10 * (1 - rise), vz: Math.sin(a) * 5, life: 2.4 + Math.random(), s0: 1.6, s1: 7, r: 0.09, g: 0.085, b: 0.08, a: 0.6, drag: 0.3, fall: 16 }); }
    if (k.vis(k.rel(...mid), 200) && Math.random() < k.dt * (k.low ? 1.2 : 3)) { const a = Math.random() * TAU, y = [0.46, 0.7, 1][Math.floor(Math.random() * 3)] * BODY.vents * BIG; k.puff({ x: base[0] + Math.cos(a) * 8.5 * BIG, y, z: base[2] + Math.sin(a) * 7.3 * BIG, vx: 5, vy: 5, vz: 2, life: 8 + Math.random() * 4, s0: 9, s1: 40, r: 0.05, g: 0.05, b: 0.055, a: 0.42, drag: 0.06 }); }
    // Furnaces: what is under it stands in their light.
    if (!atPit) k.burst(SPIRE.x, 46, SPIRE.z + 12, 150 * (0.9 + 0.1 * Math.sin(k.t * 5)));
  }
  /**
   * Its arms: folded to it while it comes up, then out, one storey after another, each bending upright
   * again as it goes. Those the server has throw suns at the shore; the rest keep firing at the fleet.
   */
  private arms(k: Kit, pose: { q: Q4; p: V3 }[], boom: number | null, walk: number | null, woken: number) {
    const t = boom ?? -1, strikes = k.v.wrath ?? [], sky = woken > RISE.fire && t < 0 && walk === null;
    if (woken < RISE.arms - 1.5 && risen(woken) < 0.2) return;
    ARMS.forEach((m, i) => {
      const turn = 5.2 + 0.9 * seeded(i, 81), n = Math.floor((k.t + turn * seeded(i, 82)) / turn), u = k.t + turn * seeded(i, 82) - n * turn, thrown = lashOf(strikes, i, k.t), mine = sky && !thrown && u < 2.6;
      // On the walk they are drawn in, so as not to be in its own way; when it is hit they let go.
      const open = walk !== null ? lerp(0.42, 1, smooth(WALK.over - 0.5, WALK.over + 1.6, walk - 0.1 * (i % 5))) : armOpen(i, woken), lash = t >= 0 ? 0.5 * Math.sin(Math.min(t, 0.4) * 30 + i) * (1 - smooth(0.2, 0.8, t)) + 1.25 * smooth(0.5, 3.4 + (i % 4) * 0.5, t) : thrown || (mine ? (u < 1 ? -0.55 * smooth(0, 0.85, u) : 0.2 * (1 - smooth(1, 2.6, u))) : 0);
      const b = armBend(i, open, k.t, lash), p = pose[m.bone], on = (q: V3): V3 => add(p.p, qrot(p.q, times(q, BIG))), o = k.rel(...on(b.at[0]));
      if (!k.vis(o, 240, 5200)) return;
      const e = new Float32Array(96), hot = t >= 0 ? Math.max(0.05, 1 - t * 0.4) : 0.7 + 0.12 * Math.sin(k.t * 3 + i) + 1.6 * Math.max(0, -lash) + 1.2 * Math.max(0, lash) + (woken < RISE.eye ? 0.9 * smooth(0.02, 0.4, open) * (1 - smooth(0.8, 1, open)) : 0), side = qmul(p.q, ry(b.a));
      matrix(e, 0, side, o, BIG * m.s);
      for (let j = 0; j < 5; j++) matrix(e, j + 1, qmul(side, rx(b.th[j])), k.rel(...on(b.at[j])), BIG * m.s);
      k.raw({ mesh: k.c.mesh("spirearm"), bones: e, glow: hot, far: true, shadow: false });
      if (t >= 0) return;
      const tip = on(b.at[5]), far = Math.hypot(...k.rel(...tip)), draw = Math.max(0, -lash);
      // Dust and scale off the hinge while it goes out.
      if (open > 0.05 && open < 0.97 && Math.random() < k.dt * (k.low ? 6 : 16)) { const h = on(b.at[1]); k.puff({ x: h[0], y: h[1], z: h[2], vx: (Math.random() - 0.5) * 9, vy: -4, vz: (Math.random() - 0.5) * 9, life: 3, s0: 4, s1: 15, r: 0.11, g: 0.1, b: 0.095, a: 0.5, drag: 0.4, fall: 5 }); for (let q = 0; q < 3; q++) k.puff({ x: h[0], y: h[1], z: h[2], vx: (Math.random() - 0.5) * 26, vy: 4 * Math.random(), vz: (Math.random() - 0.5) * 26, life: 1.6, s0: 0.7, s1: 0.2, r: 9, g: 3.8, b: 1, a: -1, drag: 0.3, stretch: 0.06, fall: 14 }); }
      if (draw > 0.05) { const g = (3 + 9 * draw) * m.s, w = 0.4 + 0.6 * draw; k.puff({ x: tip[0], y: tip[1], z: tip[2], life: Math.max(0.02, k.dt * 1.5), s0: Math.max(g, far * 0.008), s1: g, r: 6 * w, g: 2.7 * w, b: 0.8 * w, a: -0.8, drag: 0 }); }
      if (!mine || u < 1 || u > 2.6) { if (lash > 0.9 && this.once("f" + i + "." + Math.floor(k.t))) this.muzzle(k, tip, m.s * 1.3); return; }
      // Somewhere over the sea, where the fleet is.
      const from = on(armBend(i, open, k.t - (u - 1), 0.2).at[5]), to: V3 = [lerp(-420, 420, seeded(n * 7 + i, 83)), lerp(170, 430, seeded(n * 7 + i, 84)), lerp(120, 560, seeded(n * 7 + i, 85))], w = (u - 1) / 1.25, at = (q: number): V3 => [lerp(from[0], to[0], q), lerp(from[1], to[1], q) + 60 * q * (1 - q), lerp(from[2], to[2], q)];
      if (this.once("m" + i + "." + n)) this.muzzle(k, tip, m.s);
      if (w < 1) { const a = at(w), wide = Math.max(1.1, Math.hypot(...k.rel(...a)) * 0.0035); k.line(at(Math.max(0, w - 0.09)), a, wide * 0.25, wide, k3([7, 2.6, 0.6], 0.05), [9, 3.6, 0.9]); }
      else if (this.once("b" + i + "." + n)) {
        for (let q = 0; q < (k.low ? 2 : 4); q++) k.puff({ x: to[0] + (Math.random() - 0.5) * 12, y: to[1] + (Math.random() - 0.5) * 12, z: to[2] + (Math.random() - 0.5) * 12, vx: (Math.random() - 0.5) * 16, vy: (Math.random() - 0.5) * 16, vz: (Math.random() - 0.5) * 16, life: 0.9 + 0.5 * Math.random(), s0: 7, s1: 19, r: 1, g: 1, b: 1, a: -1, drag: 1.4, seed: 1 + Math.random() });
        k.puff({ x: to[0], y: to[1], z: to[2], vx: 3, vy: 1, life: 5, s0: 9, s1: 34, r: 0.05, g: 0.046, b: 0.05, a: 0.5, drag: 0.4 });
      }
    });
  }
  /** Fire out of a mouth as wide as a room. */
  private muzzle(k: Kit, p: V3, s: number) {
    k.puff({ x: p[0], y: p[1], z: p[2], life: 0.16, s0: 16 * s, s1: 34 * s, r: 9, g: 4.6, b: 1.5, a: -0.9, drag: 0 });
    for (let i = 0; i < (k.low ? 2 : 5); i++) k.puff({ x: p[0], y: p[1], z: p[2], vx: (Math.random() - 0.5) * 34, vy: 6 + 18 * Math.random(), vz: 12 + 26 * Math.random(), life: 0.7 + 0.5 * Math.random(), s0: 5 * s, s1: 15 * s, r: 1, g: 1, b: 1, a: -1, drag: 1.7, seed: 1 + Math.random() });
    k.puff({ x: p[0], y: p[1], z: p[2], vx: 4, vy: 5, vz: 6, life: 4.5, s0: 8 * s, s1: 30 * s, r: 0.06, g: 0.055, b: 0.055, a: 0.45, drag: 0.6 });
  }
  /** Each time a pair of feet is put down. */
  private tread(k: Kit, go: ReturnType<typeof strideAt>) {
    if (this.planted < 0 || this.planted > go.planted) this.planted = go.planted;
    if (go.planted === this.planted) return;
    const pair = go.planted % 2 ? [0, 3] : [1, 2];
    this.planted = go.planted;
    for (const i of pair) {
      const x = go.x + BODY.legs[i][0] * BIG + go.feet[i][0], z = go.z + BODY.legs[i][1] * BIG + go.feet[i][2], y = Math.max(0, landAt(x, z));
      for (let n = 0; n < (k.low ? 14 : 40); n++) { const a = Math.random() * TAU, w = 14 + 16 * Math.random(); k.puff({ x: x + Math.cos(a) * 9, y: y + 1, z: z + Math.sin(a) * 9, vx: Math.cos(a) * w, vy: 2 + 6 * Math.random(), vz: Math.sin(a) * w, life: 2.6 + 1.6 * Math.random(), s0: 3, s1: 14, r: 0.15, g: 0.145, b: 0.14, a: 0.5, drag: 1.3, fall: 1 }); }
      this.wrath.blasts.shed([x, y + 2, z], 12, k.low ? 4 : 14, "earth", 0.6);
    }
  }
  /** What is still standing of its feet, and the great lengths of it lying inland, for as long as there is anybody to look. */
  private stubs(k: Kit) { for (const [x, z] of SPIRE.legs) k.put("spirestub", ry(x * 0.02), k.rel(x, F - 0.5, z), 1, { far: true }); }
  private boil(k: Kit, r: number, n: number) {
    for (let i = 0; i < k.dt * n; i++) { const a = Math.random() * TAU, q = r * (0.35 + 0.65 * Math.random()); k.puff({ x: SPIRE.x + Math.sin(a) * q, y: W + 0.2, z: SPIRE.z + Math.cos(a) * q, vx: Math.sin(a) * 5, vy: 5 + Math.random() * 9, vz: Math.cos(a) * 5, life: 1.8, s0: 1.4, s1: 6, r: 0.5, g: 0.57, b: 0.6, a: 0.4, drag: 0.8, fall: 6 }); }
  }

  // ——— what it throws ———
  /** Two parallel lines and stripes that run along the water between them; then the fire itself, down out of the lower eye. */
  private rake(k: Kit, a: SpireAttack) {
    const t = k.t - a.at, u = clamp(t / a.warn, 0, 1), [x0, z0, x1, z1] = a.p, l = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / l, dz = (z1 - z0) / l, y = this.top(x0, z0) + 0.1, soft = a.soft ? 0.7 : 1;
    if (t < 0) return;
    const at = (s: number, o: number): V3 => [x0 + dx * s + dz * o, this.top(x0 + dx * s, z0 + dz * s) + 0.1, z0 + dz * s - dx * o];
    const now = rakeAt(a, k.t), passed = now ? now.u : t > a.warn ? 1 : 0;
    if (passed < 1) {
      const glow = (0.35 + 0.9 * u + (u > 0.75 ? 0.35 * Math.sin(k.t * 40) : 0)) * soft, seg = 6;
      for (const o of [-RAKE.half, RAKE.half]) for (let i = 0; i < seg; i++) { const s0 = lerp(l * passed, l, i / seg), s1 = lerp(l * passed, l, (i + 1) / seg); k.line(at(s0, o), at(s1, o), 0.07 + 0.05 * u, 0.07 + 0.05 * u, k3([2.6, 1.15, 0.34], glow), k3([2.6, 1.15, 0.34], glow)); }
      // The stripes run the way it will come, faster and closer as it gets nearer.
      const n = 13, run = (k.t * (1.2 + 1.6 * u)) % 1;
      for (let i = 0; i < n; i++) {
        const s = ((i + run) / n) * l;
        if (s < l * passed) continue;
        const f = glow * 0.55, tip = at(Math.min(l, s + 0.5), 0);
        k.line(at(s, -RAKE.half * 0.92), tip, 0.05, 0.11, k3([1.3, 1.5, 1.6], f * 0.5), k3([2.8, 2, 1.1], f));
        k.line(at(s, RAKE.half * 0.92), tip, 0.05, 0.11, k3([1.3, 1.5, 1.6], f * 0.5), k3([2.8, 2, 1.1], f));
      }
      if (Math.random() < k.dt * 14 * u) { const s = Math.random() * l, o = (Math.random() - 0.5) * 2; const q = at(s, o); k.ring(q[0], q[2]); }
    }
    if (!now) return;
    const eye = eyeAt("lower", k.v.spire?.lo ?? 0), hit: V3 = [now.x, this.top(now.x, now.z), now.z];
    // A fan of tracers, all of them converging on the place the splashes have got to.
    for (let i = 0; i < 6; i++) {
      const lag = i * 0.018, w = Math.max(0, now.u - lag), g: V3 = [lerp(x0, x1, w) + dz * (i % 3 - 1) * 0.7, this.top(hit[0], hit[2]), lerp(z0, z1, w) - dx * (i % 3 - 1) * 0.7], v = (k.t * 7 + i / 6) % 1, a0: V3 = [lerp(eye[0], g[0], v * 0.7), lerp(eye[1], g[1], v * 0.7), lerp(eye[2], g[2], v * 0.7)], a1: V3 = [lerp(eye[0], g[0], v * 0.7 + 0.3), lerp(eye[1], g[1], v * 0.7 + 0.3), lerp(eye[2], g[2], v * 0.7 + 0.3)];
      k.line(a0, a1, 0.05, 0.16, k3(ORANGE, 0.25), ORANGE);
    }
    k.line(eye, hit, 0.12, 0.3, k3(DIM, 0.8), k3(ORANGE, 0.7));
    k.lamp(hit[0], hit[1] + 0.8, hit[2], 9);
    for (let i = 0; i < k.dt * (k.low ? 70 : 190); i++) {
      const o = (Math.random() - 0.5) * RAKE.half * 2, x = hit[0] + dz * o, z = hit[2] - dx * o, fire = Math.random() < 0.35;
      k.puff(fire ? { x, y: hit[1] + 0.2, z, vx: dx * 5 + (Math.random() - 0.5) * 7, vy: 3 + Math.random() * 6, vz: dz * 5 + (Math.random() - 0.5) * 7, life: 0.5, s0: 0.05, s1: 0.02, r: 8, g: 3.6, b: 1.2, a: -1, drag: 0.6, stretch: 0.05, fall: 9 } : { x, y: hit[1], z, vx: dx * 2, vy: 4 + Math.random() * 7, vz: dz * 2, life: 0.7, s0: 0.14, s1: 0.7, r: 0.72, g: 0.7, b: 0.62, a: 0.5, drag: 0.9, fall: 11 });
    }
    if (Math.random() < k.dt * 18) k.ring(hit[0], hit[2]);
  }
  /** The top of what is under foot, near enough for a mark to lie on. */
  private top(x: number, z: number) { return z < BASIN.z1 && Math.abs(x) < BASIN.x ? W : 4.02; }
  /** Rings that close; something bright coming down in the middle of each. */
  private suns(k: Kit, a: SpireAttack) {
    const t = k.t - a.at, u = clamp(t / a.warn, 0, 1), all = sunsOf(a), id = "suns" + a.id;
    if (t < 0) return;
    all.forEach(([x, z], i) => {
      const v = (i - 1) * 0.72, from: V3 = [SPIRE.x + Math.sin(v) * 9, F + BODY.vents - 1, SPIRE.z + Math.cos(v) * 9], y = i ? this.top(x, z) : 92;
      // Up out of the vent, over, and down where the ring is.
      const w = clamp((t - 0.55) / (a.warn - 0.55), 0, 1), at = (q: number): V3 => { return [lerp(from[0], x, q), lerp(from[1], y, i ? q * q : q), lerp(from[2], z, q)]; };
      if (t > 0.55 && w < 1) {
        const p = at(w), b = at(Math.max(0, w - 0.05)), far = Math.hypot(...k.rel(...p));
        k.line(b, p, 0.12, 0.7, [0.5, 0.2, 0.05], [7, 4, 1.7]);
        const s = Math.max(1.3, far * 0.014);
        k.puff({ x: p[0], y: p[1], z: p[2], life: Math.max(0.02, k.dt * 1.5), s0: s, s1: s, r: 6, g: 3.6, b: 1.6, a: -0.9, drag: 0 });
        if (Math.random() < k.dt * 26) k.puff({ x: p[0], y: p[1], z: p[2], vy: 1, life: 1.2, s0: 0.5, s1: 1.8, r: 0.16, g: 0.14, b: 0.13, a: 0.3, drag: 0.4 });
      }
      if (i && t < a.warn) {
        const o = k.rel(x, y + 0.08, z), glow = 0.55 + 1.2 * u + (u > 0.8 ? 0.5 * Math.sin(k.t * 36) : 0);
        // Three things say how long: the outer ring stands still, one inside it opens to meet it, and the segments fill.
        k.put("warnring", ry(0), o, SUNS.r, { shadow: false, glow });
        k.put("warnring", ry(0.13), o, Math.max(0.05, SUNS.r * u), { shadow: false, glow: glow * 0.8 });
        for (let j = 0; j < 4; j++) { const g = (j / 4) * TAU + 0.4; k.line([x + Math.cos(g) * SUNS.r * 1.02, y + 0.1, z + Math.sin(g) * SUNS.r * 1.02], [x + Math.cos(g) * (SUNS.r + 0.9), y + 0.1, z + Math.sin(g) * (SUNS.r + 0.9)], 0.05, 0.12, k3(DIM, glow), k3(ORANGE, 0.3 * glow)); }
        if (Math.random() < k.dt * 16 * u) { const g = Math.random() * TAU; k.puff({ x: x + Math.cos(g) * SUNS.r, y: y + 0.05, z: z + Math.sin(g) * SUNS.r, vx: Math.cos(g) * 3, vy: 1.6, vz: Math.sin(g) * 3, life: 0.6, s0: 0.1, s1: 0.4, r: 0.6, g: 0.62, b: 0.6, a: 0.35, drag: 1, fall: 5 }); }
      }
      if (t >= a.warn && !this.done.has(id + i)) {
        this.done.add(id + i);
        if (t > a.warn + 0.8) return;
        if (i) this.wrath.blasts.go(k, [x, y + 0.2, z], 1.7, { ground: true, soot: 0.5 }); else k.blow([x, y, z], 4.5);
        if (i) { k.ring(x, z); for (let j = 0; j < (k.low ? 10 : 30); j++) { const g = (j / 30) * TAU; k.puff({ x: x + Math.cos(g), y: y + 0.1, z: z + Math.sin(g), vx: Math.cos(g) * 9, vy: 4 + Math.random() * 6, vz: Math.sin(g) * 9, life: 0.9, s0: 0.3, s1: 1.4, r: 0.55, g: 0.58, b: 0.56, a: 0.5, drag: 1.2, fall: 9 }); } }
      }
      if (i && t > a.warn && t < a.warn + 0.35) k.burst(x, y + 1.6, z, 30 * (1 - (t - a.warn) / 0.35));
    });
  }
  /** Where an interceptor fighting it is: wide rings round the head of it, never two the same. */
  static around(n: number, t: number): { p: V3; h: number; roll: number } {
    const s = n % 2 ? 1 : -1, w = 0.3 + 0.05 * (n % 3), a = n * 1.31 + s * t * w, r = 122 + 26 * Math.sin(t * 0.23 + n);
    return { p: [SPIRE.x + Math.sin(a) * r, 176 + 70 * Math.sin(t * 0.31 + n * 2), SPIRE.z + Math.cos(a) * r * 0.9], h: a + s * (Math.PI / 2 + 0.1), roll: -s * 0.75 };
  }
  /** The upper eye picks two, ticks, and lets go. One rolls through the gap; the other is hit if this is one that hits. */
  private hook(k: Kit, a: SpireAttack) {
    const t = k.t - a.at, u = clamp(t / a.warn, 0, 1), eye = eyeAt("upper", k.v.spire?.hi ?? 0), id = "hook" + a.id;
    if (t < 0) return;
    for (const [i, n] of [[0, a.p[0]], [1, a.p[1]]] as const) {
      const at = this.hits.get(n)?.p ?? SpireShow.around(n, k.t).p;
      // The lines aren't steady until the third tick.
      const off = (1 - u) * 16, p: V3 = [at[0] + Math.sin(k.t * 3 + i * 2) * off, at[1] + Math.cos(k.t * 2.3 + i) * off, at[2]];
      if (t < a.warn) k.line(eye, p, 0.07, 0.14 + 0.12 * u, k3(DIM, 0.5 + u), k3(DIM, 0.6 + 1.6 * u));
      else if (t < a.warn + 0.22) k.line(eye, p, 0.5, 1.3, k3(ORANGE, 1.2), k3(ORANGE, 1.5));
      if (t >= a.warn && !this.done.has(id + i)) {
        this.done.add(id + i);
        if (t > a.warn + 1) continue;
        if (i && a.p[2]) (this.hits.set(n, { t: k.t, p: at }), k.blow(at, 2.2));
        else k.blow([p[0] + 9, p[1] + 5, p[2]], 1.2);
      }
    }
  }
  /** A place for each of those that fight it, or null for the ones that have had to go. `k.t` is the world's own time. */
  sky(k: Kit, n: number): { p: V3; q: Q4; burn: number } | null | undefined {
    const i = HIT_SHIPS.indexOf(n as 52), lucky = LUCKY.indexOf(n as 54);
    if ((i < 0 && lucky < 0) || !SpireShow.here(k.v)) return undefined;
    const boom = since(k, "boom"), hit = this.hits.get(n), rise = k.v.stage === "spirewake" && k.cue ? smooth(1, 4, k.r) : 1;
    if (boom !== null && boom > 0.9) return undefined;
    if (i >= 0 && i < (k.v.props.ships ?? readSpire(0).ships) && !hit) return null;
    if (hit) {
      // One fin gone and vapour behind her: she drops out over the sea and goes home by herself.
      const t = k.t - hit.t;
      if (t > 15) return null;
      const p: V3 = [hit.p[0] + 14 * t, Math.max(26, hit.p[1] - 5 * t + 0.2 * t * t), hit.p[2] + 9 * t * (1 + t * 0.2)];
      for (let j = 0; j < k.dt * 26; j++) k.puff({ x: p[0], y: p[1], z: p[2], vy: 0.5, life: 3.4, s0: 1, s1: 6, r: 0.5, g: 0.52, b: 0.54, a: 0.3, drag: 0.2 });
      if (t < 2.4 && Math.random() < k.dt * 30) k.puff({ x: p[0], y: p[1], z: p[2], life: 0.5, s0: 0.8, s1: 2, r: 5, g: 2.2, b: 0.6, a: -0.7, drag: 0 });
      return { p, q: qmul(ry(Math.PI * 0.82), rz(0.5 * Math.sin(t * 2.6) * Math.exp(-t * 0.3) + 0.35)), burn: 0.35 + 0.3 * Math.random() };
    }
    const o = SpireShow.around(n, k.t), run = k.v.spire?.a.find((a) => a.k === "hook" && a.p[0] === n), r = run ? clamp((k.t - run.at - run.warn + 0.45) / 1.1, 0, 1) : 0;
    return { p: [o.p[0], o.p[1] + (1 - rise) * 60, o.p[2]], q: qmul(ry(-o.h), rz(o.roll + TAU * smooth(0, 1, r))), burn: 0.9 };
  }

  // ——— the end of it ———
  private fall(k: Kit, t: number) {
    // Nothing for a moment but a white line under it. Then the ring, the light, and the wind.
    if (t < FALL.line + 0.1) k.line([-13, F + 0.7, SPIRE.z + 8], [13, F + 0.7, SPIRE.z + 8], 0.06, 0.06, [14, 15, 16], [14, 15, 16]);
    const r = frontAt(t);
    if (t > FALL.line && r < 420) {
      const f = 1 - smooth(60, 400, r), n = k.low ? 36 : 72;
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU, b = ((i + 0.86) / n) * TAU, y = (z: number) => (z < BASIN.z1 ? W : 4.1) + 0.25; const p: V3 = [SPIRE.x + Math.sin(a) * r, 0, SPIRE.z + Math.cos(a) * r], q: V3 = [SPIRE.x + Math.sin(b) * r, 0, SPIRE.z + Math.cos(b) * r]; p[1] = y(p[2]); q[1] = y(q[2]); k.line(p, q, 0.3 + 0.5 * f, 0.3 + 0.5 * f, k3([6, 4.4, 2.6], f), k3([6, 4.4, 2.6], f)); }
      for (let i = 0; i < k.dt * (k.low ? 60 : 170); i++) { const a = Math.random() * TAU, x = SPIRE.x + Math.sin(a) * r, z = SPIRE.z + Math.cos(a) * r; k.puff({ x, y: W + 0.4, z, vx: Math.sin(a) * 26, vy: 5 + Math.random() * 5, vz: Math.cos(a) * 26, life: 0.9, s0: 0.8, s1: 4, r: 0.6, g: 0.6, b: 0.56, a: 0.36, drag: 1.4, fall: 5 }); }
    }
    this.flash = t < FALL.line ? 0 : smooth(FALL.line, 0.34, t) * Math.exp(-Math.max(0, t - 0.4) * 1.05);
    if (this.flash > 0.02) k.burst(SPIRE.x, F + 9, SPIRE.z + 12, 420 * this.flash);
    const once = (id: string, at: number, fn: () => void) => { if (t >= at && !this.done.has(id)) (this.done.add(id), t < at + 0.8 && fn()); };
    once("b0", 0.24, () => { k.blow([0, F + 4, SPIRE.z], 5, 0.3); k.blow([-7, F + 9, SPIRE.z + 5], 3.4, 0.2); k.blow([7, F + 12, SPIRE.z + 3], 3.4, 0.2); });
    // Up through it, and each of its feet in turn.
    once("b1", 0.6, () => { for (const [x, z] of SPIRE.legs) this.wrath.blasts.go(k, [x, F + 9, z], 8, { ground: true, of: "ship", soot: 0.8 }); });
    once("b2", 1.3, () => { k.blow([10, F + 110, SPIRE.z + 20], 14, 0.4); });
    once("b3", 2.4, () => { k.blow([-14, F + 210, SPIRE.z - 30], 16, 0.5); });
    once("b4", 4.2, () => { k.blow([6, F + 300, SPIRE.z - 190], 20, 0.5); });
    // The whole length of it arrives inland, from its foot to its head, and what it falls on goes up on both sides.
    if (t > FALL.over - 0.5 && t < FALL.over + 0.7) for (let i = 0; i < k.dt * (k.low ? 70 : 200); i++) { const l = 60 + 780 * Math.random(), e = Math.random() < 0.5 ? -1 : 1, w = 18 + 30 * Math.random(); k.puff({ x: e * (52 - l * 0.045), y: 4, z: SPIRE.z - 47 - l, vx: e * w, vy: 14 + 30 * Math.random(), vz: 5 * (Math.random() - 0.5), life: 4 + 4 * Math.random(), s0: 14, s1: 62, r: 0.14, g: 0.132, b: 0.125, a: 0.55, drag: 0.7, fall: 4 }); }
    for (let i = 0; i < 6; i++) once("l" + i, FALL.over - 0.45 + i * 0.13, () => { k.blow([(seeded(i, 3) - 0.5) * 50, 20, SPIRE.z - 110 - i * 130], 17 - i, 0.8); this.wrath.blasts.shed([0, 20, SPIRE.z - 110 - i * 130], 40, 6, "ship", 0.8); });
    if (t > 0.3 && t < 5) this.boil(k, 24, 46);
    // One last streak, up into the cloud, at nobody.
    if (t > 2.4 && t < 3.1) { const u = (t - 2.4) / 0.7; k.line([6, 190 - 20 * u, -200], [260, 700, 160], 2, 8, k3(ORANGE, 1 - u), k3(ORANGE, 0.5 * (1 - u))); }
    // Three great pieces of it, each at its own time.
    SHELLS.forEach((s, i) => {
      const u = clamp((t - s.t + 1.5) / 1.5, 0, 1), down = u * u;
      if (t < s.t - 1.5) return;
      const from: V3 = [s.x * 0.6, 66 + i * 10, SPIRE.z - 4], p: V3 = [lerp(from[0], s.x, u), lerp(from[1], F - 0.4, down), lerp(from[2], s.z, u)], q = qmul(ry(-s.yaw), qmul(rz((1 - u) * (1.4 + i * 0.7)), rx((1 - u) * (i ? -1.6 : 1.3))));
      k.put("spireshell", q, k.rel(...p), i === 2 ? 1.25 : 1, { far: true });
      once("s" + i, s.t, () => { k.blow([s.x, F + 1, s.z], 1.6, 0.2); for (let j = 0; j < (k.low ? 20 : 56); j++) { const a = Math.random() * TAU; k.puff({ x: s.x + Math.cos(a) * 7, y: W, z: s.z + Math.sin(a) * 4, vx: Math.cos(a) * 9, vy: 9 + Math.random() * 14, vz: Math.sin(a) * 9, life: 2.2, s0: 1, s1: 6, r: 0.55, g: 0.6, b: 0.62, a: 0.5, drag: 0.7, fall: 9 }); } k.ring(s.x, s.z + 8); });
    });
    // Steam: a wall of it, and then a break in the wall.
    if (t > 1.6 && t < 12) for (let i = 0; i < k.dt * (k.low ? 7 : 20) * (t < 5.5 ? 1 : 0.35); i++) { const x = (Math.random() - 0.5) * 66; k.puff({ x, y: W + 1, z: SPIRE.z + (Math.random() - 0.4) * 24, vx: x * 0.05, vy: (t < 3.6 ? 1.2 : 3) + Math.random() * 3, vz: 1.2, life: 4, s0: 3, s1: 12, r: 0.36, g: 0.4, b: 0.43, a: t < 2.6 ? 0.12 : t < 5 ? 0.3 : 0.14, drag: 0.3 }); }
    // Roof sheets go up one after another as the wind gets to them, the nearest first; and it comes in at the window.
    SHEETS.forEach(([x, y, z], i) => {
      const u = t - FALL.front - (Math.hypot(x - SPIRE.x, z - SPIRE.z) - 20) / 46;
      if (u > 3.4) return;
      const a = Math.atan2(x - SPIRE.x, z - SPIRE.z), w = Math.max(0, u), far = 15 * (1 - Math.exp(-w * 1.3)), yy = Math.max(4.1, y + 9 * w - 5.4 * w * w), on = yy > 4.1 ? w : 0;
      k.put("roofsheet", u <= 0 ? rx(0.02 * Math.sin(k.t * 40 + i) * smooth(-0.4, 0, u)) : qmul(ry(a), qmul(rx(on * (4 + (i % 3))), rz(on * (1 + (i % 2) * 2)))), k.rel(x + Math.sin(a) * far, yy, z + Math.cos(a) * far));
    });
    once("in", FALL.front + 0.5, () => { for (let i = 0; i < 46; i++) k.puff({ x: VAULT.x + (Math.random() - 0.5) * VAULT.slit.w, y: 4 + lerp(VAULT.slit.y0, VAULT.slit.y1, Math.random()), z: VAULT.z - VAULT.d / 2 + 0.8, vx: (Math.random() - 0.5) * 2, vy: Math.random(), vz: 5 + Math.random() * 7, life: 0.9, s0: 0.1, s1: 0.8, r: 0.4, g: 0.4, b: 0.38, a: 0.3, drag: 2.2 }); });
    if (t > 0.5) this.stubs(k);
    if (t > 1.4) k.put("spirestump", QI, k.rel(SPIRE.x, lerp(F - 8, F, smooth(1.4, 3, t)), SPIRE.z), 1, { far: true });
    if (t > 4.5 && t < 40) {
      // What is left of the light: broken pieces of gold on the water, and rings.
      if (Math.random() < k.dt * 2) k.ring((Math.random() - 0.5) * 34, SPIRE.z + 6 + Math.random() * 18);
      for (let i = 0; i < 10; i++) { const x = (seeded(i, 91) - 0.5) * 34, z = SPIRE.z + 8 + seeded(i, 92) * 18, g = (0.5 + 0.5 * Math.sin(k.t * 1.7 + i * 2)) * Math.exp(-(t - 4.5) * 0.09); k.line([x - 0.3, W + 0.03, z], [x + 0.4, W + 0.03, z + 0.1], 0.05, 0.03, k3([2.6, 1.7, 0.7], g), k3([1.4, 0.8, 0.3], g)); }
    }
  }
  private ruins(k: Kit) {
    this.tower(k, 1, 999, null);
    if (!k.vis(k.rel(0, 4, SPIRE.z), 70, 1400)) return;
    this.stubs(k);
    k.put("spirestump", QI, k.rel(SPIRE.x, F, SPIRE.z), 1, { far: true });
    SHELLS.forEach((s, i) => k.put("spireshell", ry(-s.yaw), k.rel(s.x, F - 0.4, s.z), i === 2 ? 1.25 : 1, { far: true }));
  }

  // ——— the place ———
  /** What can be broken: whole, cracked, and in pieces that come to rest where the solid ones are. */
  private pieces(k: Kit, year: boolean) {
    const p = k.v.props, spire = SpireShow.here(k.v), put = (mesh: string, n: number, x: number, z: number, y: number, id: string, poseOf: (i: number, u: number, crack: number) => { q: Q4; p: V3 } | null) => {
      if (!k.vis(k.rel(x, y + 2, z), 12, 700)) return;
      const age = !year && p[id] ? k.c.age(id) : -1, u = age < 0 ? 0 : Math.min(1, age / 0.9), crack = !year && p[id + "_h"] ? 1 : 0, m = new Float32Array(16 * n);
      for (let i = 0; i < n; i++) { const o = poseOf(i, u * u, crack); if (o) matrix(m, i, o.q, k.rel(x + o.p[0], y + o.p[1], z + o.p[2])); }
      k.raw({ mesh: k.c.mesh(mesh), bones: m });
      if (age >= 0 && age < 0.9 && spire) for (let i = 0; i < k.dt * (k.low ? 30 : 90); i++) k.puff({ x: x + (Math.random() - 0.5) * 6, y: y + Math.random() * 2, z: z + (Math.random() - 0.5) * 3, vx: (Math.random() - 0.5) * 9, vy: 1 + Math.random() * 5, vz: (Math.random() - 0.5) * 9, life: 1.6, s0: 0.4, s1: 2.4, r: 0.32, g: 0.33, b: 0.33, a: 0.4, drag: 1.6, fall: 3 });
    };
    // Two parapets. The end piece stands; the next three go over backwards; the last leans.
    PARAPETS.forEach((q, n) => { const s = n ? -1 : 1, base = n ? ry(Math.PI) : QI; put("spireparapet", 5, q.x, q.z, F, q.id, (i, u, c) => { const fall = i === 0 ? 0 : [0, 0.9, 1.45, 1.5, 1.35][i] * u, jolt = c * (seeded(i, 3) - 0.5) * 0.09, off: V3 = i ? [s * u * (seeded(i, 4) - 0.2) * 0.8, i === 0 ? 0 : u * 0.35, s * u * (0.9 + seeded(i, 5) * 0.7)] : [0, u * -1.1, 0]; return { q: qmul(base, qmul(rx(fall + jolt), rz(jolt))), p: off }; }); });
    put("spirebuttress", 5, BUTTRESS.x, BUTTRESS.z, F, "butt", (i, u, c) => (i < 1 ? { q: rz(0.02 * c), p: [-0.4 * u, -0.6 * u, 0] } : { q: qmul(ry(u * (seeded(i, 7) - 0.5) * 2), rz(u * (0.5 + seeded(i, 8)) + c * 0.02)), p: [-u * (1.6 + i * 0.7), -u * i * 1.18, -u * (seeded(i, 9) - 0.2) * 3.4] }));
    put("spiregantry", 4, GANTRY.x, GANTRY.z, F, "gantry", (i, u) => (i === 1 ? { q: qmul(ry(-0.08 * u), rz(-0.0 - 0.12 * u * (1 - u))), p: [0.4 * u, -(GANTRY.h - 1.3) * u, -0.6 * u] } : i === 2 ? { q: rx(-1.5 * u), p: [0, u * 0.5, u * -0.4] } : { q: rx(u * 3), p: [0, -(GANTRY.h - 3.2) * u, 1.6 * u] }));
    // The railing goes first, on the pass that is only there to be looked at.
    put("spireawning", 5, AWNING.x, AWNING.z, 4, "awning", (i, u) => (year && i === 2 ? null : i === 0 ? { q: QI, p: [0, 0, 0] } : i === 4 ? { q: qmul(rx(-1.45 * u), rz(0.2 * u)), p: [0, 0.1 * u, -0.8 * u] } : { q: qmul(ry(u * 0.3 * (i - 2)), rz(-u * [0, 0.5, 0.95, 0.35][i])), p: [u * [0, 3.6, 3.2, 1.6][i], -u * [0, 3.1, 2.4, 2.9][i], u * [0, 1.6, 0.6, -0.4][i]] }));
    if (year) k.put("patchroof", QI, k.rel(AWNING.x, 4 + AWNING.y + 0.1, AWNING.z));
    // It is still standing on the line when the thing comes up, and then it isn't.
    const off = k.cue && k.v.stage === "spirewake" ? smooth(3.9, 5, k.r) : 1;
    if (spire) THROWN.forEach((c, i) => k.put("railcar", qmul(ry(-c.yaw * off), rz([0.05, -0.12, 0.1][i] * off)), k.rel(lerp(0, c.x, off), lerp(4.1, (c.z > -97 ? 4 : F) - 0.35, off) + 2.4 * Math.sin(Math.PI * off), lerp(-86 - i * 13, c.z, off))));
  }
  private arena(k: Kit, boom: number | null) {
    const v = k.v, p = v.props, st = v.stage, T = k.t, s = p.sled === undefined ? 0 : k.num("sled"), x = k.num("sledx"), o = sledAt(s, x), sp = p.sledv ?? 0, base = st === "spirewake" || st === "spirebase", seated = clamp(k.num("seated") / SLED.seat, 0, 1), locked = p.locked === undefined ? 0 : p.locked < 0 ? 1 : smooth(0, 0.5, k.st - p.locked);
    if (boom === null || boom < 0.5) {
      // The sled: the bomb slides off its nose into the cradle at the end, and its bar only stands up when nothing holds it.
      const m = new Float32Array(80), q = qmul(ry(-x * 0.12), rz(sp > 0.1 ? 0.012 * Math.sin(T * 21) : 0)), r = k.rel(o.x, F, o.z), loose = base ? (p.clasp0 && p.clasp1 ? 1 : 0) : 1;
      matrix(m, 0, q, r);
      matrix(m, 1, q, add(r, [0, 0.02 * Math.sin(T * 2), -1.5 * seated]));
      // Laid down until then: turned about its feet.
      const lie = rx(1.15 * (1 - loose)), foot: V3 = [0, 0.5, SLED.d / 2], turned = qrot(lie, foot);
      matrix(m, 2, qmul(q, lie), add(r, qrot(q, sub(foot, turned))));
      for (const i of [0, 1]) if (base && !p["clasp" + i]) matrix(m, 3 + i, q, r);
      k.raw({ mesh: k.c.mesh("bombsled"), bones: m, glow: 0.85 + 0.15 * Math.sin(T * 3.1) + 0.5 * locked });
      k.lamp(o.x, F + 1.7, o.z - 1.5 * seated, 7 + 2 * Math.sin(T * 3.1));
      // Water heaped up in front of the runners.
      if (sp > 0.15) for (let i = 0; i < k.dt * 46 * sp; i++) { const w = Math.random() < 0.5 ? -1 : 1; k.puff({ x: o.x + w * (0.9 + Math.random() * 0.4), y: W, z: o.z - 2.4 - Math.random() * 0.4, vx: w * (1 + Math.random()), vy: 1.2 + Math.random(), vz: -sp * 1.4, life: 0.6, s0: 0.14, s1: 0.6, r: 0.6, g: 0.68, b: 0.72, a: 0.36, drag: 1.2, fall: 5 }); }
      if (Math.abs(x) > SLED.rub && sp > 0.2) for (let i = 0; i < k.dt * 50; i++) k.puff({ x: o.x + Math.sign(x) * 1.2, y: W + 0.1, z: o.z + (Math.random() - 0.5) * 4, vx: Math.sign(x) * 2, vy: 2 + Math.random() * 2, vz: 2, life: 0.35, s0: 0.03, s1: 0.01, r: 8, g: 4.4, b: 1.6, a: -1, drag: 0.4, stretch: 0.04, fall: 8 });
      if (sp > 0.4 && Math.random() < k.dt * 5) k.ring(o.x + (Math.random() - 0.5) * 3, o.z - 2.6);
      const c = new Float32Array(48), cr = k.rel(0, F, SPIRE.z + 1.6);
      matrix(c, 0, QI, cr);
      for (const [i, w] of [[1, -1], [2, 1]] as const) matrix(c, i, rz(w * -0.95 * (1 - locked)), add(cr, [w * 0.9 * (1 - locked), 0.5 * (1 - locked), 0]));
      k.raw({ mesh: k.c.mesh("spirecradle"), bones: c, glow: st === "spirelock" ? 1.2 + 0.5 * Math.sin(T * 5) : 0.8 });
      if (locked > 0 && locked < 1) for (let i = 0; i < 6; i++) k.puff({ x: (Math.random() - 0.5) * 3, y: F + 1.8, z: SPIRE.z + 1.6, vx: (Math.random() - 0.5) * 9, vy: 3, vz: (Math.random() - 0.5) * 9, life: 0.4, s0: 0.05, s1: 0.02, r: 9, g: 6, b: 3, a: -1, drag: 0.4, stretch: 0.05, fall: 9 });
    }
    SLED.catches.forEach((c, i) => { const at = sledAt(c).z + SLED.d / 2, past = (p.catch ?? 0) > i ? 1 : 0; k.two("brakecatch", QI, k.rel(0, F, at), rz(0), k.rel(0, F - 0.2 * (1 - past), at), { glow: past ? 0.25 : 0.8 + 0.5 * Math.sin(T * 4) }); });
    // The doors of the shed, and the light inside it.
    const open = p.blastdoor ? 1 : 0, dx = VAULT.x + VAULT.w / 2 - VAULT.t / 2;
    this.doors += clamp(open - this.doors, -k.dt * 1.6, k.dt * 0.9);
    const push = boom !== null ? 0.12 * Math.max(0, Math.sin((boom - FALL.front) * 20)) * Math.exp(-Math.max(0, boom - FALL.front) * 4) * (boom > FALL.front ? 1 : 0) : 0;
    k.two("blastdoors", QI, k.rel(dx - push, 4, VAULT.door.z - 1.62 * this.doors), QI, k.rel(dx - push, 4, VAULT.door.z + 1.62 * this.doors));
    k.lamp(VAULT.x, 7.6, VAULT.z, 5);
    if (st === "spirefall" || st === "spirerun") { const did = boom === null ? 0 : smooth(0, 0.12, boom), t = VAULT.trigger, o2 = k.rel(t.x, 4, t.z); k.two("suntrigger", QI, o2, rx(-0.0), add(o2, [0, 0, 0]), { glow: did ? 0.2 : 1 + 0.4 * Math.sin(T * 4) }); }
    // The way back, lamp by lamp, running toward the doors.
    if (st === "spirerun") RETREAT.forEach(([lx, lz], i) => { if (!i) return; const [px, pz] = RETREAT[i - 1], y = 4.12 - (lz < -99 ? 0.3 : 0), n = 5; for (let j = 0; j < n; j++) { const u = j / n, w = 0.35 + 0.65 * Math.max(0, Math.sin(T * 6 - (i + u) * 2.4)), x0 = lerp(px, lx, u), z0 = lerp(pz, lz, u), x1 = lerp(px, lx, u + 0.5 / n), z1 = lerp(pz, lz, u + 0.5 / n); k.line([x0, y, z0], [x1, y, z1], 0.09, 0.09, k3([1, 2.2, 2.6], w), k3([1, 2.2, 2.6], w)); } });
    if (st === "spirewake") k.lamp(BLUE.x, 7, BLUE.z + 1.2, 9);
  }

  // ——— the machines ———
  private machine(k: Kit, m: Machine) {
    const T = k.t, q = ry(-m.h), o = k.rel(m.x, m.y, m.z), dead = m.s === "dead", u = m.span ? clamp(m.a / m.span, 0, 1) : 0;
    if (!k.vis(o, 4, 500)) return;
    const turn = (this.feet.get(m.id) ?? 0) + k.dt * (m.s === "walk" ? 9 : m.s === "charge" ? 22 : m.s === "pounce" ? 0 : 1.5);
    this.feet.set(m.id, turn);
    if (m.k === "crab") {
      const b = new Float32Array(16 * 8), leap = m.s === "pounce" ? Math.sin(Math.PI * u) * 0.9 : 0, low = m.s === "click" ? 0.14 * smooth(0, 0.4, u) : dead ? 0.24 * smooth(0, 0.5, m.a) : 0, tip = m.s === "bite" ? 0.55 * smooth(0, 0.18, m.a) * (1 - smooth(m.span - 0.3, m.span, m.a)) : m.s === "latch" ? 0.12 : 0, body = qmul(q, rx(-tip + (m.s === "click" ? -0.16 * u : 0))), up = add(o, [0, leap - low + (m.s === "latch" ? 0.4 : 0), 0]), bare = m.s === "bite" ? 1.6 : m.s === "latch" && m.a > 4 && m.a % 3.4 > 1.7 ? 1.2 : 0.12;
      // Two clicks: the lid jumps twice.
      const clack = m.s === "click" ? 0.08 * (Math.max(0, 1 - Math.abs(u - 0.18) * 12) + Math.max(0, 1 - Math.abs(u - 0.42) * 12)) : 0;
      matrix(b, 0, body, add(up, [0, clack + tip * 0.5, 0]));
      for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1, ph = turn + (i % 3) * 2.1 + (i % 2) * Math.PI, step = m.s === "walk" ? 0.3 * Math.sin(ph) : 0, lift = m.s === "walk" ? 0.12 * Math.max(0, Math.cos(ph)) : 0; matrix(b, i + 1, qmul(q, qmul(ry(step), rz(s * (dead ? -0.9 * smooth(0, 0.5, m.a) : m.s === "pounce" ? 0.5 : m.s === "click" ? -0.16 * u : 0)))), add(up, [0, lift, 0])); }
      matrix(b, 7, body, add(up, [0, tip * 0.5, 0]));
      k.raw({ mesh: k.c.mesh("latchcrab"), bones: b, glow: dead ? 0 : bare, gone: smooth(9, 13.6, dead ? m.a : 0) });
      if (bare > 1) k.lamp(m.x, m.y + 0.4, m.z, 1.6);
      if (m.s === "bite" && m.a < 0.3) for (let i = 0; i < k.dt * 90; i++) k.puff({ x: m.x + Math.sin(m.h) * 0.8, y: m.y + 0.2, z: m.z - Math.cos(m.h) * 0.8, vx: (Math.random() - 0.5) * 5, vy: 2 + Math.random() * 3, vz: (Math.random() - 0.5) * 5, life: 0.4, s0: 0.03, s1: 0.01, r: 8, g: 5, b: 2, a: -1, drag: 0.4, stretch: 0.04, fall: 9 });
    } else if (m.k === "kite") {
      const b = new Float32Array(80), beat = m.s === "buzz" ? 0.3 * Math.sin(T * 46) : 0.12 * Math.sin(T * 2.3 + m.id), fold = dead ? 1.2 * smooth(0, 0.8, m.a) : m.s === "open" ? -0.95 * smooth(0, 0.3, m.a) : 0, sway = dead ? 0 : 0.12 * Math.sin(T * 1.2 + m.id), at = add(o, [0, dead ? 0.2 : 0.14 * Math.sin(T * 1.7), 0]), body = qmul(q, qmul(rz(sway + (dead ? 0.5 : 0)), rx(m.s === "scan" ? 0.3 : 0)));
      matrix(b, 0, body, at);
      for (const [i, s] of [[1, -1], [2, 1]] as const) matrix(b, i, qmul(body, rz(s * (beat + 0.1 - fold))), at);
      matrix(b, 3, qmul(body, rx(m.s === "open" ? -0.7 : 0)), at);
      matrix(b, 4, body, at);
      k.raw({ mesh: k.c.mesh("kitespotter"), bones: b, glow: dead ? 0 : m.s === "open" ? 1.7 : m.s === "scan" ? 1.3 : 0.35, gone: smooth(9, 13.6, dead ? m.a : 0) });
      if (m.s === "scan") {
        // The cone, as edges and a patch on the ground: it can be stepped out of.
        const y = this.top(m.x, m.z) + 0.08, half = MACHINE.kite.half / 2, end = (a: number, d: number): V3 => [m.x + Math.sin(m.h + a) * d, y, m.z - Math.cos(m.h + a) * d], from: V3 = [m.x, m.y, m.z], c: V3 = [1.7, 1.9, 1.5];
        for (const a of [-half, half]) k.line(from, end(a, MACHINE.kite.far), 0.03, 0.1, k3(c, 0.8), k3(c, 0.12)), k.line(end(a, 2), end(a, MACHINE.kite.far), 0.06, 0.1, k3(c, 0.8), k3(c, 0.25));
        for (let i = 0; i < 5; i++) { const d = 3 + ((i + (T * 1.4) % 1) / 5) * (MACHINE.kite.far - 3); k.line(end(-half, d), end(half, d), 0.05, 0.05, k3(c, 0.5), k3(c, 0.5)); }
      }
      if (m.s === "open") k.lamp(m.x, m.y - 0.3, m.z, 2.4);
    } else {
      const b = new Float32Array(16 * 8), lower = m.s === "scrape" ? smooth(0, 0.3, u) : m.s === "charge" ? 1 : 0, stuck = m.s === "stuck" ? Math.exp(-m.a * 3) * 0.12 * Math.sin(m.a * 30) : 0, gait = m.s === "walk" ? 0.05 * Math.sin(turn) : m.s === "charge" ? 0.09 * Math.sin(turn) : 0, sink = dead ? 0.3 * smooth(0.2, 1, m.a) : 0, body = qmul(q, qmul(rx(-0.16 * lower + stuck), rz(gait * 0.4))), at = add(o, [0, Math.abs(gait) - sink, 0]);
      matrix(b, 0, body, at);
      // Its two shields: together, then dropped wide when it has hit something, and falling one after the other at the end.
      for (const [i, s] of [[1, -1], [2, 1]] as const) { const f = dead ? smooth(0.35 + (s > 0 ? 0.45 : 0), 0.95 + (s > 0 ? 0.45 : 0), m.a) ** 2 : 0, w = m.s === "stuck" ? 0.5 * smooth(0, 0.4, m.a) : 0, foot = qrot(body, [0, 0, -1.25]), tq = qmul(body, qmul(rx(-1.45 * f), ry(s * -w * 0.6))); matrix(b, i, tq, add(add(at, foot), sub([0, 0, 0], qrot(tq, [0, 0, -1.25])))); }
      for (let i = 0; i < 4; i++) { const ph = turn + (i % 3 ? Math.PI : 0), dig = m.s === "scrape" ? Math.max(0, Math.sin(m.a * 11 + (i % 2) * Math.PI)) * (i < 2 ? 0.45 : 0) : 0; matrix(b, i + 3, qmul(q, rx((m.s === "walk" || m.s === "charge" ? 0.4 * Math.sin(ph) : 0) + dig)), add(at, [0, -Math.abs(gait) + sink * 0.8, 0])); }
      const vent = m.s === "stuck" ? 1.7 : m.s === "charge" ? 1.1 : dead ? 0 : 0.12;
      matrix(b, 7, body, at);
      k.raw({ mesh: k.c.mesh("breakram"), bones: b, glow: vent, gone: smooth(9, 13.6, dead ? m.a : 0) });
      if (m.s === "scrape" || m.s === "charge") for (let i = 0; i < k.dt * (m.s === "charge" ? 60 : 24); i++) k.puff({ x: m.x + (Math.random() - 0.5) * 2, y: W, z: m.z + (Math.random() - 0.5) * 2, vx: -Math.sin(m.h) * 4, vy: 2 + Math.random() * 2, vz: Math.cos(m.h) * 4, life: 0.7, s0: 0.2, s1: 1, r: 0.55, g: 0.6, b: 0.62, a: 0.42, drag: 1, fall: 6 });
      // Which way it is going to go, on the ground, once it can't change its mind.
      if (m.s === "scrape" && u > 0.35) { const y = this.top(m.x, m.z) + 0.08, l = 13 * smooth(0.35, 0.8, u); for (const s of [-1, 1]) k.line([m.x + Math.cos(m.h) * s * 1.2, y, m.z + Math.sin(m.h) * s * 1.2], [m.x + Math.cos(m.h) * s * 1.2 + Math.sin(m.h) * l, y, m.z + Math.sin(m.h) * s * 1.2 - Math.cos(m.h) * l], 0.06, 0.03, k3(DIM, 1.6), k3(DIM, 0.3)); }
      if (m.s === "stuck") k.lamp(m.x - Math.sin(m.h) * 1.6, m.y + 1.1, m.z + Math.cos(m.h) * 1.6, 2.6);
    }
  }
  /** Others at the edges of it: somebody holding the arch, two with one they are carrying, one signalling in the rain. */
  private people(k: Kit, boom: number | null) {
    const st = k.v.stage, T = k.t, y = 4;
    // The last of the people who lived here, round behind the shed by the painted arrows and in at the small door there, before anything is fired.
    if (st === "spirewake" && k.st < 14) for (let i = 0; i < (k.low ? 3 : 6); i++) {
      const u = (k.st + (k.cue ? 0 : 1.4) - i * 0.62) / 6.4, a: V3 = [-10.6 - (i % 2) * 0.8, 0, -69.4 - i * 0.3], b: V3 = [-22.2, 0, -75.2], c: V3 = [-21.6, 0, -83.6], f = clamp(u, 0, 1);
      if (f >= 1) continue;
      const g = f < 0.6 ? f / 0.6 : (f - 0.6) / 0.4, p = f < 0.6 ? a : b, q = f < 0.6 ? b : c, x = lerp(p[0], q[0], g), z = lerp(p[2], q[2], g), h = Math.atan2(q[0] - p[0], -(q[2] - p[2]));
      k.person(["folk", "folk2"][i % 2], x, landAt(x, z), z, h, { phase: T * 9 + i * 1.7, pace: u > 0 ? 1 : 0, go: [0, -1], lean: u > 0 ? 0.24 : 0.05, crouch: 0.08, turn: 0.35 * Math.sin(T * 1.3 + i * 2), scale: i === 3 ? 0.72 : 1, ...(i % 2 ? { left: [-0.16, 1.62, -0.12] as V3 } : {}) });
    }
    if (k.low && st !== "spirewake") return;
    if (boom !== null || st === "spirefall") return;
    k.person("free", 4.4, y, -94.6, 0.2, { crouch: 0.4, lean: 0.12, stance: 0.4, turn: 0.2 * Math.sin(T * 0.7) });
    k.person("free2", -4.6, y, -95.2, -0.25, { crouch: 0.3, lean: 0.1, stance: 0.4, turn: 0.25 * Math.sin(T * 0.5 + 2) });
    k.person("bareheaded", 12.6, y, -92.4, 2.4, { lean: 0.02, left: [-0.4, 1.55 + 0.22 * Math.sin(T * 5), -0.1], stance: 0.3 });
    // Back and forth to the shed, for as long as there is anybody to fetch.
    const u = (T * 0.045) % 1, z = lerp(-75, -89, u < 0.5 ? u * 2 : 2 - u * 2), h = u < 0.5 ? 0 : Math.PI;
    if (st !== "spirerun") for (const s of [-0.7, 0.7]) k.person(s < 0 ? "free2" : "free", -8.6, y, z + s, h, { phase: T * 4.2 + s, pace: 0.6, go: [0, -1], lean: 0.14, left: [-0.24, 0.8, -0.1], hand: { p: [0.24, 0.8, -0.1], q: rx(-1.2) } });
  }
}
/** Loose sheets on the roofs round about. */
const SHEETS: readonly V3[] = [[13, 9.75, -89.6], [-19, 9.6, -89.4], [18.6, 9.75, -86], [-13.4, 9.6, -84], [15, 9.75, -80], [21, 9.75, -78], [-18, 9.6, -78.6], [6, 7.75, -76], [10.4, 7.75, -75]];
/** Every model any of this shows. */
export const SPIRE_WANT = ["stormspire", "spirearm", "spirehub", "spirepit", "spirestub", "spireeye", "spirevent", "spireshell", "spirestump", "bombsled", "spirecradle", "brakecatch", "suntrigger", "blastdoors", "spireparapet", "spirebuttress", "spiregantry", "spireawning", "railcar", "roofsheet", "latchcrab", "kitespotter", "breakram", "warnring", "person:free", "person:free2", "person:bareheaded", "person:folk", "person:folk2"];

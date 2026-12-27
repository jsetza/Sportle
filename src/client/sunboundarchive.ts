/**
 * SUNBOUND, Reenacted: the archive, the escape from it, and the fall that follows, as they are
 * seen. All of it comes from the server's numbers and the clock of the picture on the screen, so
 * everybody sees the same and a skipped picture leaves nothing behind. No rules here.
 */
import { add, clamp, forward, lerp, qmul, qrot, smooth, type Q4, type SunView, type V3 } from "../shared/sunbound.ts";
import { ARCHIVE, RINGS } from "../shared/sunboundorris.ts";
import type { Frame, Item, Look } from "./sunboundgfx.ts";
import { matrix, rx, ry, rz, single, type Body } from "./sunboundpose.ts";
import type { OrrisCtx, OrrisShot } from "./sunboundorris.ts";

const QI: Q4 = [0, 0, 0, 1];
type Spot3 = { x: number; z: number; gy: number };
type Grip = { at: V3; axis: V3; w: number };
const facing = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, -(tz - z)),
  mix = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)],
  holding = (x: number, y: number, z: number): Partial<Body> => ({ hand: { p: [x, y, z], q: rx(-1.2) }, left: [-x, y, z] });
const { pool: PO } = ARCHIVE,
  /** The Heron at the berth: she lies across it, her door to the north end of the deck, her nose east. */
  SHIP = { x: 9.4, z: -71.7 },
  /** The valley, for the pictures that are not in the archive at all: far enough off never to be seen from it. */
  FAR: V3 = [0, 900, -9000],
  /** When the ship goes behind the cloud and comes out into the other half of the picture. */
  UNDER = 8.4, STRIKE = 15.6, INSIDE = 16.1;

/** The ship on her way down: where, and how she lies. r: seconds into the picture. */
function falling(r: number): { p: V3; q: Q4 } {
  if (r < UNDER) {
    const nose = -1.3 * smooth(0, 1.6, r) + 0.75 * smooth(4, 7, r), roll = 1.5 * smooth(3.4, 5, r);
    return { p: add(FAR, [0, -40 - 26 * r - 9 * r * r, -30 - 30 * r - 11 * Math.max(0, r - 3) ** 2]), q: qmul(rx(nose), rz(roll)) };
  }
  // Under the cloud: level, going north, and then hard over behind the rock.
  const t = r - UNDER, nose = -0.5 * (1 - smooth(0, 2.4, t)) + 0.04 * Math.sin(t), roll = 1.5 * (1 - smooth(0.2, 2.6, t)) - 1.25 * smooth(4.7, 5.5, t) * (1 - 0.4 * smooth(6.4, 7.2, t));
  return { p: add(FAR, [4000 - 70 * smooth(4.7, 7.4, t), -120 - 34 * smooth(0, 2.4, t), -t * 74]), q: qmul(rx(nose), rz(roll)) };
}
/** Cameras for this mission's pictures, in the place's own numbers. */
export function archiveShot(cue: string, r: number, calm: boolean): OrrisShot | null {
  const k = (a: number, b: number) => (calm ? (r < (a + b) / 2 ? 0 : 1) : smooth(a, b, r));
  if (cue === "r_witness.token") {
    // Only the water is looked at. What rolls over it is never in the picture.
    if (r < 3.5) return { eye: [-6.4, 0.62, 12.4], at: [lerp(-8.6, -9.6, k(0, 3.4)), -1.25, 9], fov: 34 };
    return { eye: [0, 0, 0], at: [0, 0, -1], fov: 50, own: 1 };
  }
  if (cue === "r_witness.public" || cue === "r_witness.sealed") return { eye: add(FAR, mix([760, 560, 900], [640, 500, 780], k(0, 8))), at: add(FAR, [-10, 70, -20]), fov: 50 };
  if (cue !== "r_witness.launch") return null;
  const cabin = (x: number, y: number, z: number): V3 => add(FAR, [x, y - 400, z]);
  if (r >= 10.3 && r < 11.7) return { eye: cabin(0.75, 1.5, 3.2), at: cabin(-0.3, 1.34, 1.3), fov: 38 };
  if (r < INSIDE) {
    // Bolted to the bent radiator, looking along her back. Nothing about this camera is steady but the bolt.
    const s = falling(r), shake = calm ? 0 : 0.03 * (1 + 5 * Math.exp(-Math.abs(r - STRIKE) * 5)), j = (n: number) => shake * Math.sin(r * (37 + n * 11) + n);
    const eye = add(s.p, qrot(s.q, [-6.2 + j(0), 6.4 + j(1), 23])), up = qrot(s.q, [0, 1, 0]), at = add(s.p, qrot(s.q, [1.8 + j(2), 2.2 + j(3), -12]));
    const d: V3 = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]], yaw = Math.atan2(d[0], -d[2]), side: V3 = [Math.cos(yaw), 0, Math.sin(yaw)];
    const over = up[0] * side[0] + up[1] * side[1] + up[2] * side[2], l = Math.hypot(...d), rise: V3 = [-Math.sin(yaw) * (d[1] / l), Math.hypot(d[0], d[2]) / l, Math.cos(yaw) * (d[1] / l)];
    return { eye, at, fov: 62, roll: calm ? 0 : Math.atan2(-over, up[0] * rise[0] + up[1] * rise[1] + up[2] * rise[2]) };
  }
  const close = k(24.5, 30), in2 = k(16.1, 18.4);
  return { eye: cabin(lerp(0.34, 0.06, close), 1.62, lerp(lerp(2.25, 1.75, in2), 1.36, close)), at: cabin(lerp(0.1, 0.02, close), 1.5, 0.2), fov: lerp(54, 46, close), roll: calm || r > 17.4 ? 0 : 0.07 * Math.exp(-(r - INSIDE) * 3) * Math.sin((r - INSIDE) * 24) };
}
/** How dark a picture is over and above the game's own fade. */
export const archiveDark = (cue: string, r: number) =>
  cue === "r_witness.launch" ? Math.max(1 - smooth(0, 0.5, r), smooth(STRIKE + 0.2, INSIDE - 0.02, r) * (1 - smooth(INSIDE, INSIDE + 0.35, r))) : cue === "r_witness.public" || cue === "r_witness.sealed" ? 1 - smooth(0, 0.8, r) : 0;

/** How much of the pool has gone: 0 full, 1 a skin of water at one end. */
export const drained = (v: SunView) => (v.props.drain === undefined ? 0 : smooth(0, 8, v.st - v.props.drain));

export class ArchiveView {
  /** Rings on the water: place (x, z in the hall's own numbers) and when, by the picture's clock. */
  private rings: { x: number; z: number; t: number }[] = [];
  private last = new Map<string, V3>();
  private ring(x: number, z: number, t: number) {
    if (Math.abs(x - PO.x) > PO.hw || Math.abs(z - PO.z) > PO.hd) return;
    this.rings.push({ x, z, t });
    if (this.rings.length > 6) this.rings.shift();
  }
  /** Anybody wading leaves a ring every step or so. */
  private wade(id: string, x: number, z: number, t: number) {
    const was = this.last.get(id);
    if (was && Math.hypot(was[0] - x, was[2] - z) < 0.75) return;
    this.last.set(id, [x, 0, z]);
    if (was) this.ring(x, z, t);
  }
  sky(v: SunView, P: Spot3, look: Look, eye: V3, t: number, low: boolean, cue: string, r: number): Partial<Frame> {
    const ez = eye[2] - P.z, valley = cue === "r_witness.public" || cue === "r_witness.sealed", launch = cue === "r_witness.launch";
    look.stars = valley ? 0.7 : 0;
    // Inside there is only what comes down through the water, and lamps.
    const out = launch || valley ? 1 : smooth(-38, -47, ez), cold: V3 = [0.5, 0.78, 0.86];
    for (let i = 0; i < 3; i++) {
      look.colA[i] *= valley ? 0.1 : out;
      look.colB[i] *= valley ? 0.16 : out;
      look.ambSky[i] *= valley ? [0.22, 0.26, 0.4][i] : lerp(1.6 * cold[i], 1, out);
      look.ambGround[i] *= valley ? [0.2, 0.2, 0.3][i] : lerp(1.35 * cold[i], 1, out);
      if (valley) look.zenith[i] *= [0.12, 0.15, 0.28][i], look.horizon[i] *= [0.3, 0.26, 0.36][i];
    }
    if (valley) {
      look.horizon = [0.045, 0.05, 0.085], look.zenith = [0.012, 0.016, 0.04];
      look.haze *= 0.25;
      return {};
    }
    if (out < 1) {
      // Down here the sun is whatever comes through eleven metres of water and an iron grid.
      const k = 1 - out, sway = 0.05 * Math.sin(t * 0.7), s: V3 = [0.16 + sway, 0.97, 0.12 + 0.05 * Math.sin(t * 0.53 + 1)], l = Math.hypot(...s);
      look.sunA = [lerp(look.sunA[0], s[0] / l, k), lerp(look.sunA[1], s[1] / l, k), lerp(look.sunA[2], s[2] / l, k)];
      look.colA = mix(look.colA, [1.5, 2.5, 2.6], k);
    }
    if (launch) {
      const under = r >= UNDER, veil = Math.exp(-(((r - UNDER) / 0.75) ** 2));
      look.haze = lerp(look.haze * 0.8, 0.12, veil);
      const y = eye[1] - P.gy - FAR[1], go = t * 40;
      if (r >= INSIDE || (r >= 10.3 && r < 11.7)) return {};
      return { clouds: { layers: ([[(under ? 190 : -800) - y, 0.86, 1, 7], [(under ? 260 : -860) - y, 0.7, 1, 7.02]] as [number, number, number, number][]).slice(0, low ? 1 : 2), go: [go, 0], wakes: new Float32Array(28).fill(1e5), gap: [1e5, 1e5, 1, 1] } };
    }
    if (ez < -34) return { clouds: { layers: [[-150 - (eye[1] - P.gy), 0.8, 1, 6]], go: [t * 6, t * 2], wakes: new Float32Array(28).fill(1e5), gap: [1e5, 1e5, 1, 1] } };
    // ——— the pool ———
    const gone = drained(v), dry = PO.x + PO.hw * 2 * 0.62 * gone, quiet2 = v.props.still !== undefined || v.stage !== "listen", y = P.gy + lerp(-0.1, PO.y + 0.035, gone);
    const now = [...this.rings];
    if (!quiet2) for (let i = 0; i < 3; i++) now.push({ x: -11, z: 8.2, t: t - ((t * 0.7 + i / 3) % 1) * 4.2 });
    const rings = now.filter((o) => t - o.t < 5 && t >= o.t && (gone < 0.9 || o.x > dry - PO.hw)).slice(-6).flatMap((o) => [P.x + o.x - eye[0], P.z + o.z - eye[2], t - o.t]);
    return { pool: { box: [P.x + dry - PO.hw - eye[0], P.x + PO.hw - eye[0], P.z + PO.z - PO.hd - eye[2], P.z + PO.z + PO.hd - eye[2]], y: y - eye[1], rings: new Float32Array(rings), tint: [0.03, 0.07, 0.075], depth: lerp(0.9, 0.7, gone), shake: quiet2 ? (gone > 0 && gone < 1 ? 0.8 : 0) : 0.35 } };
  }
  draw(items: Item[], c: OrrisCtx, v: SunView, P: Spot3, cue: string, r: number, lampsNow: number[]): Grip | null {
    const T = c.t, st = v.st, pr = v.props, stage = v.stage, at = ["listen", "compare", "assessor", "publish", "depart"].indexOf(stage),
      rel = (x: number, y: number, z: number): V3 => [P.x + x - c.eye[0], P.gy + y - c.eye[1], P.z + z - c.eye[2]],
      put = (mesh: string, q: Q4, o: V3, s = 1, more: Partial<Item> = {}) => void (c.seen(o, 16 * s, 900) && items.push({ mesh: c.mesh(mesh), bones: single(q, o, s), ...more })),
      vast = (mesh: string, q: Q4, o: V3, s = 1, more: Partial<Item> = {}) => void items.push({ mesh: c.mesh(mesh), bones: single(q, o, s), far: true, ...more }),
      two = (mesh: string, q0: Q4, p0: V3, q1: Q4, p1: V3, more: Partial<Item> = {}) => { const m = new Float32Array(32); matrix(m, 0, q0, p0), matrix(m, 1, q1, p1), items.push({ mesh: c.mesh(mesh), bones: m, ...more }); },
      lamp = (x: number, y: number, z: number, w: number) => lampsNow.push(...rel(x, y, z), w),
      ex = c.eye[0] - P.x, ez = c.eye[2] - P.z,
      who = (style: string, x: number, z: number, h: number, body: Partial<Body> = {}, y = 0) => { if (Math.hypot(ex - x, ez - z) < 70) c.person(style, P.x + x, P.gy + y, P.z + z, h, body); },
      mist = (x: number, y: number, z: number, vx: number, vy: number, vz: number, s: number, a: number, life = 1.4, col: V3 = [0.74, 0.84, 0.88]) => c.puff({ x: P.x + x, y: P.gy + y, z: P.z + z, vx, vy, vz, life, s0: s, s1: s * 2.4, r: col[0], g: col[1], b: col[2], a, drag: 0.8 }),
      glow = (x: number, y: number, z: number, s: number, col: V3, a: number) => c.puff({ x: P.x + x, y: P.gy + y, z: P.z + z, life: c.dt * 1.6, s0: s, s1: s, r: col[0], g: col[1], b: col[2], a: -a, drag: 0 }),
      n = (rate: number) => { const w = c.dt * rate * (c.low ? 0.4 : 1); return Math.floor(w) + (Math.random() < w % 1 ? 1 : 0); };
    if (cue === "r_witness.public" || cue === "r_witness.sealed") return this.valley(c, cue === "r_witness.public", r, { vast, glow, rel }), null;
    if (cue === "r_witness.launch") return this.launch(c, r, { items, put, vast, two, rel, lamp, mist, glow, n, P });
    let grip: Grip | null = null;

    // ——— the hall ———
    if (ez > -34) {
      put("skypane", QI, rel(0, 0, 0), 1, { shadow: false, glow: 1 + 0.12 * Math.sin(T * 1.3) });
      lamp(-9, 3.4, -13, 1.4), lamp(0, 2.2, -13.4, 1.5);
      const talk = pr.playing ? ARCHIVE.cylinders[pr.playing - 1].id : "", still = at > 0 || pr.still !== undefined;
      ARCHIVE.cylinders.forEach((k, i) => {
        const on = talk === k.id, heard = pr[k.id] !== undefined;
        put("cyldrum", ry(on ? T * 1.4 : i), rel(k.x, 0, k.z), 1, { glow: on ? 1.5 + 0.5 * Math.sin(T * 9) : heard ? 0.25 : 1 });
        lamp(k.x + (i ? -1.3 : 1.3), 1.2, k.z, on ? 2.6 : heard ? 0.6 : 1.6);
        // The voice shakes the water, the water shakes the light, and the light ends on the drum it comes from.
        if (!heard) for (const [m, w] of [["waternet0", 0], ["waternet1", 1]] as const) {
          const a = still ? 0.5 : 0.5 + 0.5 * Math.sin(T * 5.3 + w * 2.1), lane = i ? 1 : -1;
          put(m, qmul(ry(T * 0.05 * (w ? 1 : -1)), QI), rel(lane * (15 + 0.12 * Math.sin(T * 1.7 + w)), 0.012 + w * 0.004, k.z), 0.72, { glow: a * (i ? 0.45 : 1.3), shadow: false });
          put(m, qmul(rz((lane * Math.PI) / 2), ry(T * 0.06)), rel(lane * 23.1, 4.4 + 0.2 * Math.sin(T * 1.3 + w), k.z), 0.9, { glow: a * (i ? 0.4 : 1.2), shadow: false });
        }
      });
      for (let i = 0; i < n(3); i++) mist((Math.random() - 0.5) * 20, 0.2, PO.z + (Math.random() - 0.5) * 17, 0, 0.05, 0, 0.8, 0.035, 6);
      // Everybody wading, and the guard's heel before the guard.
      const T2 = c.t;
      if (Math.abs(v.x - P.x) < PO.hw + 1 && v.y < P.gy - 0.1) this.wade("me", v.x - P.x, v.z - P.z, T2);
      for (const f of v.friends) if (!f.away && f.y < P.gy - 0.1) this.wade("f" + f.seat, f.x - P.x, f.z - P.z, T2);
      const g = v.foes.find((f) => f.k === "warden");
      if (g) {
        if (g.y < P.gy - 0.1) this.wade("guard", g.x - P.x, g.z - P.z, T2);
        const heel = pr.heel === undefined ? -1 : c.time - pr.heel;
        if (heel >= 0 && heel < 0.4 && !this.last.has("heel" + pr.heel)) this.last.set("heel" + pr.heel, [0, 0, 0]), this.ring(clamp(g.x - P.x - Math.sin(g.h) * 0.6, -PO.hw + 0.1, PO.hw - 0.1), clamp(g.z - P.z + Math.cos(g.h) * 0.6, PO.z - PO.hd + 0.1, PO.z + PO.hd - 0.1), T2);
        // The same thing for anyone whose water shows nothing: spray, or dust, off the heel itself.
        if (heel >= 0 && heel < 0.5) for (let i = 0; i < n(90); i++) mist(g.x - P.x - Math.sin(g.h) * 0.6, g.y - P.gy + 0.08, g.z - P.z + Math.cos(g.h) * 0.6, -Math.sin(g.h) * 2 + (Math.random() - 0.5), 1 + Math.random() * 1.6, Math.cos(g.h) * 2 + (Math.random() - 0.5), 0.1, 0.4, 0.5);
      }
      // ——— the pipe, and where the water goes ———
      const burst = pr.drain === undefined ? -1 : st - pr.drain, gone = drained(v);
      if (burst >= 0 && burst < 11) for (let i = 0; i < n(80 * (1 - smooth(6, 11, burst))); i++) mist(-12.4, 1.2 + Math.random() * 0.8, 23.6, 5 + Math.random() * 5, 1 + Math.random() * 2, -4 - Math.random() * 4, 0.2, 0.3, 0.9);
      const hang = pr.grate ? smooth(1, 2.2, burst < 0 ? 9 : burst) : 0;
      if (at >= 1) put("poolgrate", rx(1.5 * hang), rel(ARCHIVE.grate.x, PO.y + 0.03, ARCHIVE.grate.z));
      else put("poolgrate", QI, rel(ARCHIVE.grate.x, PO.y - 1.42, ARCHIVE.grate.z));
      void gone;

      // ——— the desk ———
      ARCHIVE.wheels.forEach((w, i) => {
        const now = pr["ring" + i] ?? RINGS.start[i], since = pr["turnAt" + i] === undefined ? 9 : st - pr["turnAt" + i];
        const kick = 0.12 * Math.exp(-since * 14) * Math.sin(since * 60);
        const a = this.turn(i, (now - RINGS.meet[i]) * ((2 * Math.PI) / 5), c.dt) + kick;
        put("brasswheel", rz(-a), rel(w.x, 1.2, w.z - 0.4), 1, { glow: now === RINGS.meet[i] ? 1.4 : 0.6 });
        if (now === RINGS.meet[i] && at === 1) lamp(w.x, 1.9, w.z, 0.9);
        const mine = pr["hands" + i] === v.seat + 1;
        if (mine) { const g2 = rel(w.x + 0.42 * v.hand, 1.24, w.z - 0.36); grip = { at: add(c.eye, g2), axis: [0, 1, 0], w: 1 }; }
      });
      const drawer = pr.open === undefined ? 0 : pr.open < 0 ? 1 : smooth(0, 0.9, st - pr.open);
      put("nameplates", QI, rel(0, 0.72, ARCHIVE.desk.z - 1.02 + 0.62 * drawer), 1);
      if (drawer > 0.5) lamp(0, 1.5, ARCHIVE.desk.z + 0.3, 1);
      const playing = pr.matched !== undefined && pr.matched >= 0 && at === 1 && st - pr.matched < 16;
      if (playing) glow(st - pr.matched < 11 ? -1.4 : 1.4, 2.1, ARCHIVE.desk.z - 1.15, 0.4 + 0.12 * Math.sin(T * 17), [1, 0.66, 0.3], 0.35);
      // The token somebody pushed over a table at a child, again and again.
      if (cue === "r_witness.token") {
        const e = r, x = lerp(-7.2, -10.4, smooth(0, 3.4, e)), roll = e * 5.2, fall = smooth(2.7, 3.4, e);
        if (e < 3.5) lamp(x, 1.5, 9.6, 5), put("woodtoken", qmul(rz(1.5 * (1 - fall) + 0.1), ry(roll)), rel(x, 0.62 - 0.25 * fall, 9 + 0.3 * Math.sin(e * 2)), 3);
        else {
          const f = forward(v.yaw), s = v.hand, o: V3 = add(c.eye, [f[0] * 0.44 + -f[2] * 0.06 * s, -0.12, f[2] * 0.44 + f[0] * 0.06 * s]);
          items.push({ mesh: c.mesh("woodtoken"), bones: single(qmul(ry(-v.yaw), rx(1.1)), [o[0] - c.eye[0], o[1] + 0.09 - c.eye[1], o[2] - c.eye[2]], 0.5), shadow: false });
          grip = { at: o, axis: [0, 1, 0], w: smooth(3.5, 3.9, e) };
        }
      }

      // ——— who is here ———
      const flee = stage === "assessor" ? 0.3 + 0.7 * Math.abs(Math.sin(T * 2.3)) : 0.2;
      if (at <= 2) who("assessor", -17 + (at === 2 ? 1.6 * Math.sin(T * 0.5) : 0), -19.2, 0, { lean: 0.2, hand: { p: [0.2, 1.2 + 0.3 * flee, -0.45], q: rx(-1.2) }, left: [-0.24, 1.3 - 0.2 * flee, -0.45], nod: 0.2 });
      const caught = pr.done3 === undefined ? -1 : pr.done3 < 0 ? 99 : st - pr.done3, tx = at === 0 ? 3.4 : ARCHIVE.tavi.x, tz = at === 0 ? 29 : ARCHIVE.tavi.z;
      if (at < 4) {
        // Both forearms under it. It is the first time all day her hands have not been counting.
        const lap = smooth(0.2, 0.7, caught), h = facing(tx, tz, ex, ez);
        who("tavi", tx, tz, caught >= 0 ? h : at === 1 ? facing(tx, tz, 0, ARCHIVE.desk.z) : h, caught >= 0 ? { hand: { p: [0.2, 1.06 - 0.1 * (1 - lap), -0.4], q: rx(-1.2) }, left: [-0.24, 1.08, -0.38], crouch: 0.12 * Math.exp(-Math.max(0, caught - 0.4) * 2), nod: 0.2 } : at === 2 ? { lean: 0.1, left: [-0.25, 1.2, -0.3] } : {});
        if (caught >= 0) { const o = qrot(ry(-h), [0, 1.16 + 1.1 * (1 - smooth(0, 0.35, caught)), -0.4]); put("evidence", qmul(ry(-h), rz(Math.PI / 2 + 0.05)), rel(tx + o[0], o[1], tz + o[2]), 1.05); }
        else if (at >= 1) put("evidence", qmul(ry(0.2), rz(Math.PI / 2)), rel(-0.2, 1.18, ARCHIVE.desk.z - 0.75), 1.05);
        // Each one lights as it is said.
        if (caught >= 3.4 && caught < 12) glow(-0.75 + (clamp(pr.counted ?? 1, 1, 6) - 1) * 0.3, 0.78, ARCHIVE.desk.z - 0.08, 0.2, [1, 0.8, 0.45], 0.5);
      }
    }
    // ——— the way out ———
    if (at === 4 || ez < -18) {
      const up = pr.pdoor ? (pr.doorAt === undefined ? 1 : smooth(0, 1.6, st - pr.doorAt)) : 0;
      put("pressuredoor", QI, rel(0, 3.9 * up, ARCHIVE.door.z));
      if (up > 0 && up < 1) for (let i = 0; i < n(60); i++) mist((Math.random() - 0.5) * 5, 0.2, -30, (Math.random() - 0.5) * 3, 0.3, 2, 0.3, 0.2, 1);
      for (const z of [-26, -34, -41]) lamp(0, 3.2, z, 1.2 + 0.4 * Math.sin(T * 4 + z));
      const go = pr.trolleyAt === undefined ? 0 : smooth(0, 1.6, st - pr.trolleyAt), tz = lerp(-20, -13.6, go), off = smooth(3.4, 4.6, st - (pr.trolleyAt ?? st));
      if (at === 4 && ez > -44) {
        put("trolley", ry(0.12), rel(2.2, 0, tz));
        who("maro", 2.3, tz - 1.35, Math.PI, { ...holding(0.3, 1.02, -0.42), lean: 0.14, ...(go < 1 ? { phase: go * 12, pace: 1 } : {}) });
        const on = smooth(2, 2.7, st - (pr.trolleyAt ?? st)) * (1 - off), h = facing(0.9, -13.4, 2.2, -13.6), paperNow = pr.receipt !== undefined;
        who("tavi", 0.9, -13.4, paperNow ? facing(0.9, -13.4, ex, ez) : h, { hand: { p: [0.18, 1.08 - 0.3 * on, -0.42], q: rx(-1.2) }, left: [-0.22, 1.08 - 0.3 * on, -0.42], nod: 0.2 });
        if (!paperNow) put("evidence", qmul(ry(0.1), rz(Math.PI / 2)), rel(1.35 + 0.8 * on, 1.14 - 0.5 * on, -13.5), 1.05);
        else {
          const f = forward(v.yaw), e = st - pr.receipt, k = smooth(0, 0.6, e) * (1 - smooth(4, 4.8, e));
          if (k > 0.01) {
            const o: V3 = add(c.eye, [f[0] * 0.42 - f[2] * 0.08 * v.hand, -0.17 - 0.3 * (1 - k), f[2] * 0.42 + f[0] * 0.08 * v.hand]);
            items.push({ mesh: c.mesh(pr.sealed ? "receipt1" : "receipt6"), bones: single(qmul(ry(-v.yaw), rx(1.0)), [o[0] - c.eye[0], o[1] + 0.09 - c.eye[1], o[2] - c.eye[2]], 1), shadow: false });
            grip = { at: o, axis: [0, 1, 0], w: k };
          }
        }
      }
      this.berth(c, v, { vast, two, put, who, rel, lamp, mist, n });
    }
    return grip;
  }
  private angle = [NaN, NaN];
  private turn(i: number, to: number, dt: number) {
    if (Number.isNaN(this.angle[i])) this.angle[i] = to;
    return (this.angle[i] += (to - this.angle[i]) * (1 - Math.exp(-dt * 16)));
  }
  private berth(c: OrrisCtx, v: SunView, o: Pick<Tools, "vast" | "two" | "put" | "who" | "rel" | "lamp" | "mist" | "n">) {
    const { vast, two, put, who, rel, lamp, mist, n } = o, pr = v.props, st = v.st, T = c.t;
    const l0 = pr.lock0 === undefined ? -1 : st - pr.lock0, l1 = pr.lock1 === undefined ? -1 : st - pr.lock1, thrust = smooth(4.6, 7.2, l0), drop = Math.max(0, l0 - 0.35);
    // Hung by one corner: the tail goes, swings, and slowly comes up again as she finds the thrust.
    const roll = l0 < 0.35 ? 0 : (0.16 * smooth(0, 0.35, drop) + 0.05 * Math.exp(-drop * 1.4) * Math.sin(drop * 7)) * (1 - 0.86 * thrust), away = l1 < 0 ? 0 : 1.4 * l1 * l1;
    const pin: V3 = [4.2, 0, 0], q = rz(roll), at = qrot(q, [SHIP.x - pin[0], 0, 0]);
    vast("heronship", qmul(q, ry(-Math.PI / 2)), rel(pin[0] + at[0], at[1] - away, SHIP.z), 1);
    ARCHIVE.locks.forEach((k, i) => {
      const age = i ? l1 : l0, a = age < 0 ? 0 : smooth(0, 0.25, age), scream = i && l0 > 0.35 && l1 < 0 ? (1 - thrust) * 0.05 * Math.sin(T * 71) : 0;
      two("berthlock", QI, rel(k.x, 0, k.z), rx(-0.55 + 1.3 * a + scream), rel(k.x, 0.75, k.z), { glow: age < 0 ? 1.2 : 0.2 });
      lamp(k.x, 1.8, k.z + 0.4, age < 0 ? 1.4 : 0.4);
      if (i && scream) for (let j = 0; j < n(70 * (1 - thrust)); j++) c.puff({ x: rel(0, 0, 0)[0] + c.eye[0] + k.x, y: rel(0, 0, 0)[1] + c.eye[1] + 0.8, z: rel(0, 0, 0)[2] + c.eye[2] + k.z - 0.5, vx: (Math.random() - 0.5) * 4, vy: 1 + Math.random() * 3, vz: Math.random() * 2, life: 0.4, s0: 0.05, s1: 0.01, r: 3, g: 1.6, b: 0.6, a: -0.9, drag: 0.4 });
    });
    if (l0 > 4.6 && l1 < 1) for (let j = 0; j < n(34); j++) mist(16 + Math.random() * 4, -2, -71 + Math.random() * 4, 2, -6, 0, 0.8, 0.14, 1.2);
    // One palm, up, for as long as it takes. Then it closes.
    if (l1 < 1.4) {
      const palm = pr.palm === undefined ? 0 : smooth(0, 0.35, st - pr.palm), fist = pr.fist === undefined ? 0 : smooth(0, 0.18, st - pr.fist), { x, z } = ARCHIVE.eska;
      who("eska", x, z, facing(x, z, c.eye[0] - (rel(0, 0, 0)[0] + c.eye[0]), c.eye[2] - (rel(0, 0, 0)[2] + c.eye[2])), { hand: { p: [0.24, lerp(1.0, lerp(1.82, 1.58, fist), palm), lerp(-0.2, lerp(-0.5, -0.34, fist), palm)], q: rx(-1.2 + 0.9 * palm - 1.1 * fist) }, stance: 0.6, crouch: 0.06, side: l0 > 0 ? -0.05 : 0 });
    }
    // Outside: two of the lines the city hangs on, and what is left of the morning.
    const tip = qmul(rz(0.12), rx(-0.05));
    [-0.62, 0.42].forEach((a, i) => vast("orris:" + i, qmul(tip, ry(-a)), rel(-120, 190, -1150), 1, { shadow: false }));
    for (const x of [-46, 64]) vast("line7", QI, rel(x, -300, -190), 1, { bones: tall(rel(x, -300, -190), 900, 1.6), shadow: false } as Partial<Item>);
    void put;
  }
  /** Six channels, or one. */
  private valley(c: OrrisCtx, everyone: boolean, r: number, o: Pick<Tools, "vast" | "glow" | "rel">) {
    const { vast, glow, rel } = o, at = [2.2, 1.1, 3.4, 1.7, 4.3, 2.8];
    for (let i = 0; i < 6; i++) {
      const t = r - (everyone ? at[i] : 3), lit = t < 0 ? 0 : everyone ? smooth(0, 0.2, t) * (t < 0.9 && (t * 7) % 1 > 0.6 ? 0.25 : 1) : smooth(0, 0.06, t), a = 0.3 + (i * Math.PI) / 3;
      vast("orris:" + (i % 3), ry(-a), rel(...FAR), 1, { glow: 0.06 + 1.7 * lit, shadow: false });
      if (lit > 0) vast("streetlamps", ry(-a), rel(...FAR), 1, { glow: lit, shadow: false });
      // The voice itself: one slow ring from a mast, or six that will not agree.
      if (lit > 0.5) glow(FAR[0] + Math.sin(a) * 560, FAR[1] + 120, FAR[2] - Math.cos(a) * 560, 15 + 7 * Math.sin((r + i * (everyone ? 0.37 : 0)) * 6), [1, 0.76, 0.44], 0.3);
    }
    vast("basin", QI, rel(...FAR), 1, { shadow: false });
    void c;
  }
  private launch(c: OrrisCtx, r: number, o: Pick<Tools, "items" | "put" | "vast" | "two" | "rel" | "lamp" | "mist" | "glow" | "n" | "P">): Grip | null {
    const { items, put, vast, rel, lamp, mist, n, glow, P } = o, T = c.t, room: V3 = add(FAR, [0, -400, 0]), cabin = (x: number, y: number, z: number): V3 => rel(room[0] + x, room[1] + y, room[2] + z);
    if (r >= 10.3 && r < 11.7) {
      // The ship has turned over and come back, and the kettle has not moved at all.
      items.push({ mesh: c.mesh("place:heron"), bones: single(QI, cabin(0, 0, 0), 1) });
      put("kettle", ry(0.5), cabin(-0.3, 1.16, 1.3), 1);
      items.push({ mesh: c.mesh("line7"), bones: tall(cabin(-0.3, 1.62, 1.3), 1, 0.012) });
      lamp(room[0] + 0.6, room[1] + 2.2, room[2] + 2.2, 2.4);
      return null;
    }
    if (r < INSIDE) {
      const s = falling(r), over = (l: V3): V3 => add(s.p, qrot(s.q, l));
      vast("heronship", s.q, rel(...s.p), 1);
      if (r < UNDER + 0.4) {
        // The city she came out of, and two of the lines that hold it.
        for (let i = 0; i < 6; i++) vast("orris:" + (i % 3), ry(-(0.3 + (i * Math.PI) / 3)), rel(FAR[0], FAR[1] + 40, FAR[2]), 1, { shadow: false });
        vast("basin", QI, rel(FAR[0], FAR[1] + 40, FAR[2]), 1, { shadow: false });
        for (const [x, z] of [[-34, -330], [40, -420]] as const) vast("line7", QI, rel(0, 0, 0), 1, { bones: tall(rel(FAR[0] + x, FAR[1] - 1300, FAR[2] + z), 1500, 3), shadow: false } as Partial<Item>);
      } else {
        const g: V3 = add(FAR, [4000, 0, 0]);
        // Standing. For the first time in its life it is standing on something.
        vast("plateau", ry(0.4), rel(g[0] - 60, g[1] - 330, g[2] - 3000), 1, { shadow: false });
        for (let i = 0; i < 6; i++) vast("orris:" + (i % 3), ry(-(0.3 + (i * Math.PI) / 3)), rel(g[0] - 60, g[1] - 262, g[2] - 1750), 1, { shadow: false, glow: 1.4 });
        vast("rockneedle", QI, rel(g[0] + 74, g[1] - 190, g[2] - 455), 1.25, { shadow: false });
        vast("rockneedle", ry(2), rel(g[0] - 190, g[1] - 260, g[2] - 820), 1.4, { shadow: false });
        // The patrol: three of them, going the other way, with one light down.
        const e = r - 11.7;
        if (e > 0) for (let i = 0; i < 3; i++) {
          const m = new Float32Array(16 * 9), q = ry(-Math.PI / 2 + 0.3), p = rel(g[0] - 190 + e * 62 + (i % 2) * 30, g[1] + 70 + i * 9, g[2] - 430 + i * 34);
          for (let b = 0; b < 9; b++) matrix(m, b, q, p);
          items.push({ mesh: c.mesh("inspector24"), bones: m, far: true });
          if (i === 0 && e < 3.9) {
            const src = add(p, [0, -3, 0]), k = smooth(0.4, 1.5, e), aim = rel(...over([-3, 1.4, 6])), to = mix(add(aim, [-60, -20, -40]), aim, k);
            for (let j = 1; j <= (c.low ? 9 : 18); j++) { const u = j / (c.low ? 9 : 18), w = mix(src, to, u); c.puff({ x: w[0] + c.eye[0], y: w[1] + c.eye[1], z: w[2] + c.eye[2], life: c.dt * 1.6, s0: 2 + 9 * u, s1: 2 + 9 * u, r: 0.9, g: 0.94, b: 1, a: -0.07, drag: 0 }); }
            if (k > 0.9) lampAt(o, over([-4.4, 3, 6]), 5);
          }
        }
      }
      // Everything that comes off her comes off backwards.
      const back = over([-4.6, 3.4, 13]);
      for (let i = 0; i < n(22); i++) mist(back[0] + Math.random(), back[1], back[2], 0, 6, 20, 0.5, 0.12, 0.9, [0.3, 0.28, 0.27]);
      const hit = r - STRIKE + 0.12;
      if (hit > 0) {
        const h = over([-3.4, 3, 12]);
        glow(h[0], h[1], h[2], 9 * Math.exp(-hit * 5) + 1, [1, 0.8, 0.5], 0.9);
        lampAt(o, h, 12 * Math.exp(-hit * 4));
        for (let i = 0; i < n(420); i++) c.puff({ x: P.x + h[0], y: P.gy + h[1], z: P.z + h[2], vx: (Math.random() - 0.5) * 34, vy: (Math.random() - 0.3) * 26, vz: Math.random() * 30, life: 0.6, s0: 0.24, s1: 0.04, r: 3, g: 1.3, b: 0.4, a: -0.9, drag: 0.6 });
        for (let i = 0; i < 4; i++) put("whitepanel", qmul(rx(hit * 9 + i), rz(hit * 7)), rel(...add(h, [(i - 1.5) * 9 * hit, 12 * hit, 26 * hit + i])), 1.4);
      }
      return null;
    }
    // ——— two sides of one door ———
    const e = r - INSIDE, shut = smooth(0.5, 1.75, e), knock = (t: number) => Math.max(0, 1 - Math.abs(r - t) * 9), jolt = 0.006 * Math.sin(T * 37);
    items.push({ mesh: c.mesh("place:heron"), bones: single(QI, cabin(0, jolt, 0), 1) });
    put("bulkhead", QI, cabin(0, jolt, 0.5)), put("cabindoor", QI, cabin(lerp(-1.62, 0, shut), jolt, 0.5));
    lamp(room[0] + 0.5, room[1] + 2.3, room[2] + 1.9, 1.7 + 0.4 * Math.sin(T * 23) * (e < 2 ? 1 : 0.15)), lamp(room[0] - 0.5, room[1] + 2.1, room[2] - 1.2, 2.2);
    for (let i = 0; i < n(e < 3 ? 26 : 5); i++) mist(room[0] + (Math.random() - 0.5) * 2, room[1] + 2.4, room[2] + 0.7 + Math.random(), 0, -0.4, 0.3, 0.14, 0.12, 1.4, [0.4, 0.38, 0.36]);
    // Her side. Two taps, with the finger that has no glove on the end of it; and then she has to go and fly.
    const tap = Math.max(knock(18.6), knock(19), 0), go = smooth(26, 27.6, r), hx = 0.1;
    c.person("eska", P.x + room[0] + lerp(0.02, -0.45, go), P.gy + room[1], P.z + room[2] + lerp(-0.02, -1, go), lerp(Math.PI, 0.35, go), { hand: go < 0.5 ? { p: [-hx, 1.52, lerp(-0.36, -0.47, tap)], q: rx(-1.2) } : { p: [0.24, 1.16, -0.5], q: rx(-1.2) }, nod: 0.05, lean: 0.04 + 0.12 * go, stance: 0.5 });
    // His or hers or theirs: Ren's hand, a little too late, and then flat on the pane.
    const reach = smooth(0.2, 0.9, e) * (1 - smooth(1.25, 1.6, e)), flat = smooth(2.2, 3, e), mine = Math.max(knock(22.7), knock(23.1)), z = lerp(lerp(1.05, 0.5, reach), 0.64 - 0.05 * mine, flat);
    return { at: add([P.x, P.gy, P.z], add(room, [0.16, lerp(1.42, 1.5, flat), z])), axis: [0, 1, 0], w: Math.max(reach, flat) };
  }
  /** What is still aboard when the front of the ship has gone. Everything here is from the eye. */
  static fall(items: Item[], c: { mesh: (n: string) => Item["mesh"]; t: number; dt: number; low: boolean; puff: OrrisCtx["puff"]; eye: V3 }, v: SunView, lean: Q4, lever: Float32Array): Grip | null {
    const st = v.st, T = c.t, at = (l: V3): V3 => qrot(lean, l), put = (m: string, q: Q4, l: V3, s = 1, more: Partial<Item> = {}) => void items.push({ mesh: c.mesh(m), bones: single(qmul(lean, q), at(l), s), shadow: false, ...more });
    // The lever has the brake's own knob on it.
    const bone = lever.slice(16, 32), k: V3 = [0, 0.42, 0], knob: V3 = [0, 1, 2].map((i) => bone[i] * k[0] + bone[4 + i] * k[1] + bone[8 + i] * k[2] + bone[12 + i]) as V3;
    items.push({ mesh: c.mesh("amberknob"), bones: single(lean, knob, 1), shadow: false, glow: st > 17.5 && st < 25.5 && !v.props.lever ? 1.1 + 0.4 * Math.sin(T * 6) : 0.22 });
    // The forward cabin, going: a panel of it turns over once in the light.
    if (st < 5.4) {
      const e = Math.max(0, st - 0.5);
      put("whitepanel", qmul(rx(e * 1.7), rz(0.6 + e * 1.1)), [0.5 + e * 1.1, 0.3 + e * 0.75, -3 - e * 5.5], 1.7);
      if (e > 0) put("whitepanel", qmul(rx(-e * 2.3), ry(e)), [-1.2 - e * 1.6, 0.6 + e * 1.5, -3.6 - e * 7.4], 1.3);
    }
    for (let i = 0; i < 5; i++) put("warnlight", QI, [-0.62 + i * 0.31, 0.47 + 0.05 * (2 - Math.abs(i - 2)), -1.66], 1.2, { glow: st < 0.9 + i * 0.8 ? 1 : 0 });
    // It is only a buckle. It does it twice, and then it does it twice again.
    const beat = (st - 5) % 1.7, knock = st > 5 && st < 17 ? Math.max(0, 1 - Math.abs(beat - 0.2) * 10, 1 - Math.abs(beat - 0.52) * 10) : 0;
    put("buckle", rz(-0.12 + 0.2 * knock + 0.02 * Math.sin(T * 9)), [-0.6, 0.2, -1.12], 1);
    const open = smooth(11, 17.2, st) * 0.7 + (st > 26.4 ? 0.9 * smooth(26.4, 26.5, st) : 0), m = new Float32Array(32), cq = qmul(lean, ry(0.5)), o: V3 = [-0.34, -0.6, -1.02];
    matrix(m, 0, cq, at(o)), matrix(m, 1, qmul(cq, rx(-open)), at(add(o, qrot(ry(0.5), [0.13, 0.05, 0.1]))));
    items.push({ mesh: c.mesh("swordcase"), bones: m, shadow: false });
    // The ground, all at once.
    if (st > 26 && st < 31.2) for (let i = 0; i < c.dt * (c.low ? 60 : 190) * smooth(26, 29, st); i++) {
      const p = at([(Math.random() - 0.5) * 4, -1.4 + Math.random() * 0.6, -3.4]), d = at([0, 3.2, 3.4]);
      c.puff({ x: c.eye[0] + p[0], y: c.eye[1] + p[1], z: c.eye[2] + p[2], vx: d[0], vy: d[1] + 34 * 0, vz: d[2], life: 0.5, s0: 0.5, s1: 1.5, r: 0.78, g: 0.56, b: 0.36, a: 0.4, drag: 0 });
    }
    // The hand is where it was, on the glass, until there is no reason for it.
    const w = 1 - smooth(3.6, 5, st);
    return w > 0.01 ? { at: add(c.eye, at([0.16, -0.12, -0.72])), axis: [0, 1, 0], w } : null;
  }
}
type Tools = {
  items: Item[]; P: Spot3;
  put: (mesh: string, q: Q4, o: V3, s?: number, more?: Partial<Item>) => void;
  vast: (mesh: string, q: Q4, o: V3, s?: number, more?: Partial<Item>) => void;
  two: (mesh: string, q0: Q4, p0: V3, q1: Q4, p1: V3, more?: Partial<Item>) => void;
  who: (style: string, x: number, z: number, h: number, body?: Partial<Body>, y?: number) => void;
  rel: (x: number, y: number, z: number) => V3;
  lamp: (x: number, y: number, z: number, w: number) => void;
  mist: (x: number, y: number, z: number, vx: number, vy: number, vz: number, s: number, a: number, life?: number, col?: V3) => void;
  glow: (x: number, y: number, z: number, s: number, col: V3, a: number) => void;
  n: (rate: number) => number;
};
const lampAt = (o: Pick<Tools, "lamp">, p: V3, w: number) => o.lamp(p[0], p[1], p[2], w);
/** A model one metre long, stood up and made very long. */
const tall = (o: V3, h: number, thick: number) => new Float32Array([thick, 0, 0, 0, 0, h, 0, 0, 0, 0, thick, 0, ...o, 1]);

export const FALL_WANT = ["whitepanel", "warnlight", "buckle", "swordcase", "amberknob"];
export const ARCHIVE_WANT = [
  "place:archive", "place:heron", "cyldrum", "brasswheel", "nameplates", "evidence", "woodtoken", "poolgrate", "pressuredoor", "berthlock", "trolley", "receipt6", "receipt1", "waternet0", "waternet1",
  "baton", "skypane", "streetlamps", "bulkhead", "cabindoor", "rockneedle", "whitepanel", "heronship", "kettle", "inspector24", "line7", "plateau", "basin", "orris:0", "orris:1", "orris:2",
  ...["eska", "tavi", "maro", "assessor", "warden"].map((p) => "person:" + p), "person:ren:bare", "person:blade1:bare", "person:blade2:bare", "person:blade3:bare", ...FALL_WANT,
];

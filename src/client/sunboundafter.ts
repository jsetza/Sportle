/**
 * SUNBOUND, Reenacted: the Tomorrow Market, the dock over the dark side and the landing, as they
 * are seen. Everything comes from the server's numbers and the clock of the picture on the
 * screen, so friends see the same and a skipped picture leaves nothing behind. No rules here.
 */
import { add, clamp, forward, lerp, qmul, qrot, smooth, type Q4, type SunView, type V3 } from "../shared/sunbound.ts";
import { DIALS, DOCK, LAND, LATCHES, MARKET, PULSE, SITES, cartAt, draught, lowered } from "../shared/sunboundafter.ts";
import { QUAY } from "../shared/sunboundorris.ts";
import type { Frame, Item, Look } from "./sunboundgfx.ts";
import { matrix, rx, ry, rz, single, type Body } from "./sunboundpose.ts";
import type { OrrisCtx, OrrisShot } from "./sunboundorris.ts";
import { LIFT, VANES } from "./sunboundorrismesh.ts";
import { rodOf } from "./sunboundquay.ts";

const QI: Q4 = [0, 0, 0, 1], LOW = MARKET.low;
type Spot3 = { x: number; z: number; gy: number };
const facing = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, -(tz - z)),
  mix = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)],
  holding = (x: number, y: number, z: number): Partial<Body> => ({ hand: { p: [x, y, z], q: rx(-1.2) }, left: [-x, y, z] });
/** Seven as she flies herself, vanes held out: for pictures where nothing pulls on her. */
export function flying(q: Q4, at: V3, s: number) {
  const m = new Float32Array(160);
  matrix(m, 0, q, at, s);
  for (const [vz, side, bone] of VANES) matrix(m, bone, qmul(q, rz(side * -0.35)), add(at, qrot(q, [side * 11.2 * s, 3.4 * s, vz * s])), s);
  matrix(m, 9, q, add(at, qrot(q, [LIFT.pulley[0] * s, LIFT.pulley[1] * s, LIFT.pulley[2] * s])), s);
  return m;
}
/** Where the player looks, up and down as well. */
const look = (v: SunView): V3 => { const f = forward(v.yaw), k = Math.cos(v.pitch); return [f[0] * k, Math.sin(v.pitch), f[2] * k]; };
/** Seconds since something was done, a long time if it was before this stage, or -1. */
const ago = (v: SunView, id: string) => { const a = v.props[id]; return a === undefined ? -1 : a < 0 ? 99 : Math.max(0, v.st - a); };
/** How far the draught has carried a scrap of paper by now (m): down the street, and back up it when a carrier goes by. */
const CARRIED = (() => { const a = [0]; for (let i = 0; i < 340; i++) a.push(a[i] + draught(i / 10) * 0.1); return a; })();
const carried = (t: number) => Math.floor(t / 34) * CARRIED[340] + CARRIED[Math.floor((t % 34) * 10)];
/** On the ground, or on the way down to it: another part of the world from the quay. */
export const grounded = (v: SunView) => v.mission === "r_line" && (v.stage === "descent" || v.stage === "after");
/** Seconds since the line was let go; a long time once it is over. */
const since = (v: SunView) => (v.props.let === undefined ? -1 : v.stage === "after" ? 99 : v.st - v.props.let);
const DECK: V3 = [0, 1.55, 40.2];

export function afterShot(cue: string, r: number, calm: boolean): OrrisShot | null {
  const k = (a: number, b: number) => (calm ? (r < (a + b) / 2 ? 0 : 1) : smooth(a, b, r));
  if (cue === "r_market.paper") {
    if (r < 3.1) { const s = strip(calm ? 1.6 : r); return { eye: add(s, [1.5, 0.16, 0.25]), at: add(s, [0, -0.04, 0]), fov: 40 }; }
    if (r < 5.9) return { eye: mix([0.78, 1.8, 39.36], [0.66, 1.74, 39.48], k(3.1, 5.8)), at: [0.24, 1.46, 40.02], fov: 34 };
    return { eye: [-1.2, 1.9, 13.2], at: [3.2, -4, -9], fov: 52, own: calm ? 0 : smooth(7.3, 8, r) };
  }
  if (cue === "r_market.strip") return { eye: mix([11.3, LOW + 2.05, -46.5], [11.7, LOW + 1.95, -46.9], k(0, 6)), at: mix([12.9, LOW + 1.2, -48.9], [12.6, LOW + 1.42, -48.6], k(3, 4.4)), fov: 42 };
  if (cue === "r_return.open") {
    if (r < 4.2) return { eye: mix([11.4, 2.1, -12.6], [30, 5.4, -10], k(0.8, 4.2)), at: mix([17, 2.2, -16.6], [2, 1.4, -20], k(1, 3.2)), fov: 50 };
    return { eye: mix([5.4, 2.4, -20], [0.9, 1.95, -30.9], k(4.2, 7.2)), at: [0, 2, -33.4], fov: lerp(50, 34, k(4.2, 7.2)), own: calm ? 0 : smooth(8.3, 9, r) };
  }
  if (cue === "r_return.tap") return { eye: mix([-1.75, 1.86, -32.5], [-1.4, 1.84, -32.6], k(0, 5)), at: [0.16, 1.74, -32.95], fov: 44, own: calm ? 0 : smooth(6.8, 7.8, r) };
  if (cue === "r_line.open") {
    // The first thing the other story showed was one pair of boots in this much water.
    if (r < 6.9) return { eye: [2.3 + 0.04 * r, 0.22, 63], at: [0.1, 0.5, 58], fov: 44 };
    return { eye: [0.9, 1.7, 64.6], at: [-0.5, 1.5, 58], fov: 52, own: calm ? 0 : smooth(8.1, 9, r) };
  }
  if (cue === "r_line.kettle") {
    const h = LAND.home;
    return { eye: mix([h.x + 1.7, 2, h.z + 5.4], [h.x - 0.9, 1.45, h.z - 2.3], k(0.4, 6.4)), at: mix([h.x - 0.6, 1.4, h.z - 3], [h.x - 1.9, 1.08, h.z - 4.4], k(0.4, 5)), fov: lerp(52, 40, k(1, 6)) };
  }
  return null;
}
export const afterDark = (cue: string, r: number) => (cue === "r_market.paper" ? Math.max(1 - smooth(0, 0.6, r), smooth(5.7, 5.9, r) * (1 - smooth(5.9, 6.2, r))) : cue === "r_line.kettle" ? smooth(7.6, 8.9, r) : cue === "r_return.open" || cue === "r_line.open" ? 1 - smooth(0, 0.7, r) : 0);
/** The strip as it leaves the rollers and finds a hand. */
const strip = (r: number): V3 => { const u = smooth(0.7, 3, r); return [0.28 * u + 0.25 * Math.sin(r * 2.6) * u * (1 - u) * 3, 1.72 - 0.42 * u + 0.35 * Math.sin(u * 3.14), 43.3 - 3.2 * u]; };

export function afterSky(v: SunView, P: Spot3, look: Look, eye: V3, t: number, low: boolean, cue: string, r: number): Partial<Frame> {
  if (v.mission === "r_market") {
    // Afternoon, on the side of the plateau that has had no sun since noon; the second one is low and gets in under the awnings.
    look.sunA = [0.5, 0.78, -0.37], look.sunB = [0.94, 0.27, 0.2];
    look.haze = 0.0016, look.stars = 0;
    look.horizon = [0.95, 0.66, 0.42], look.zenith = [0.3, 0.36, 0.46];
    for (let i = 0; i < 3; i++) {
      look.colA[i] *= [0.5, 0.52, 0.6][i], look.colB[i] *= [1.12, 0.98, 0.76][i];
      look.ambSky[i] *= [1.05, 1.12, 1.3][i], look.ambGround[i] *= [1.2, 1.05, 0.95][i];
    }
    const y = eye[1] - P.gy, go = t * 2;
    return { clouds: { layers: ([[-150 - y, 0.8, 1, 5]] as [number, number, number, number][]).slice(0, low ? 1 : 1), go: [go, go * 0.3], wakes: new Float32Array(28).fill(1e5), gap: [1e5, 1e5, 1, 1] } };
  }
  if (v.mission === "r_return") {
    // One sun, just over the rim of the world, and what it throws back off the hulls.
    look.sunA = [0.7, 0.2, -0.685], look.sunB = [-0.45, 0.5, 0.74];
    look.colA = [3.2, 2.5, 1.9], look.colB = [0.2, 0.26, 0.42];
    look.ambSky = [0.13, 0.16, 0.24], look.ambGround = [0.15, 0.12, 0.12];
    look.haze = 0.00002, look.stars = 2;
    look.zenith = [0.006, 0.008, 0.018], look.horizon = [0.012, 0.012, 0.022];
    return {};
  }
  if (!grounded(v)) {
    if (cue !== "r_line.open" || r > 6.9) return {};
    const box: Pool = { box: [P.x - 2.6 - eye[0], P.x + 3.4 - eye[0], P.z + 58.6 - eye[2], P.z + 62.4 - eye[2]], y: P.gy + 0.055 - eye[1], rings: new Float32Array(0), tint: [0.05, 0.05, 0.05], depth: 0.85, shake: 0.12 };
    return { pool: box };
  }
  const d = since(v), shade = d < 0 ? 1 : lowered(d).shade;
  look.sunA = [0.46, 0.5, 0.735], look.sunB = [0.78, 0.36, 0.5];
  look.haze = 0.0009, look.stars = 0;
  look.horizon = [0.96, 0.76, 0.54], look.zenith = [0.3, 0.42, 0.56];
  for (let i = 0; i < 3; i++) {
    look.colA[i] *= 1 - 0.93 * shade, look.colB[i] *= 1 - 0.93 * shade;
    look.ambSky[i] *= lerp([1, 1.05, 1.15][i], [0.42, 0.47, 0.6][i], shade), look.ambGround[i] *= lerp(1, [0.62, 0.52, 0.45][i], shade);
  }
  return {};
}
type Pool = NonNullable<Frame["pool"]>;

export class AfterView {
  private turns = [0, 0, 0];
  /** A wheel turning toward where it is, and no faster than one can. */
  private turn(i: number, to: number, dt: number) { return (this.turns[i] += clamp(to - this.turns[i], -dt * 5, dt * 5)); }
  draw(items: Item[], c: OrrisCtx, v: SunView, P: Spot3, cue: string, r: number, lampsNow: number[]) {
    const T = c.t,
      rel = (x: number, y: number, z: number): V3 => [P.x + x - c.eye[0], P.gy + y - c.eye[1], P.z + z - c.eye[2]],
      put = (mesh: string, q: Q4, o: V3, s = 1, more: Partial<Item> = {}) => void (c.seen(o, 16 * s, 1400) && items.push({ mesh: c.mesh(mesh), bones: single(q, o, s), ...more })),
      tools: Tools = {
        items, rel, put, T, ex: c.eye[0] - P.x, ey: c.eye[1] - P.gy, ez: c.eye[2] - P.z,
        vast: (mesh, q, o, s = 1, more = {}) => void items.push({ mesh: c.mesh(mesh), bones: single(q, o, s), far: true, ...more }),
        two: (mesh, q0, p0, q1, p1, more = {}) => { const m = new Float32Array(32); matrix(m, 0, q0, p0), matrix(m, 1, q1, p1), items.push({ mesh: c.mesh(mesh), bones: m, ...more }); },
        lamp: (x, y, z, w) => void lampsNow.push(...rel(x, y, z), w),
        who: (style, x, z, h, body = {}, y = 0) => { if (Math.hypot(c.eye[0] - P.x - x, c.eye[2] - P.z - z) < 90) c.person(style, P.x + x, P.gy + y, P.z + z, h, body); },
        wire: (a, b, thick, mesh = "line7", more = {}) => void items.push({ mesh: c.mesh(mesh), bones: rodOf(rel(...a), rel(...b), thick), shadow: false, ...more }),
        glow: (x, y, z, s, col, a) => c.puff({ x: P.x + x, y: P.gy + y, z: P.z + z, life: c.dt * 1.6, s0: s, s1: s, r: col[0], g: col[1], b: col[2], a: -a, drag: 0 }),
        mist: (x, y, z, vx, vy, vz, s, a, life = 1.6, col = [0.8, 0.7, 0.56]) => c.puff({ x: P.x + x, y: P.gy + y, z: P.z + z, vx, vy, vz, life, s0: s, s1: s * 2.6, r: col[0], g: col[1], b: col[2], a, drag: 0.6 }),
        n: (rate) => { const w = c.dt * rate * (c.low ? 0.4 : 1); return Math.floor(w) + (Math.random() < w % 1 ? 1 : 0); },
      };
    if (v.mission === "r_market") this.market(c, v, tools, cue, r);
    else if (v.mission === "r_return") this.dock(c, v, tools, cue, r);
    else if (grounded(v)) this.land(c, v, tools, cue, r);
    else this.year(c, v, tools, cue, r);
  }
  // ——— the Tomorrow Market ———
  private market(c: OrrisCtx, v: SunView, o: Tools, cue: string, r: number) {
    const { put, rel, who, lamp, T, ex, ez, two, wire, glow, items } = o, pr = v.props, st = v.st, at = ["paper", "queue", "audit", "hour"].indexOf(v.stage), time = c.time;
    // Paper, in the air everywhere: it goes down the street, and now and then it all turns round and goes back.
    const go = carried(time), way = draught(time);
    for (let i = 0; i < (c.low ? 22 : 64); i++) {
      const h = (n: number) => { const s = Math.sin(i * 91.7 + n * 17.3) * 43758.5; return s - Math.floor(s); }, len = 104, z = 44 - (((h(1) * len + go * (1.6 + 2.2 * h(2))) % len) + len) % len, up = z > 10, x = (h(3) - 0.5) * (up ? 26 : 36) + Math.sin(T * (0.7 + h(4)) + i) * 0.8;
      put("scrap", qmul(ry(T * (h(5) - 0.5) * 3 + i), rx(1.2 * way + Math.sin(T * 2.4 + i * 1.9) * 0.9)), rel(x, (up ? 0 : z > 2 ? lerp(LOW, 0, (z - 2) / 8) : LOW) + 0.3 + h(6) * 4.4 + 0.4 * Math.sin(T * 1.1 + i * 2.3), z), 0.8 + h(7) * 0.7, { shadow: i % 3 === 0 });
    }
    // The carrier that turns it: a long way over everybody, and late for somewhere.
    const p = (time % 34) - 21;
    if (p > 0) { o.vast("courier", qmul(ry(-0.5), rz(0.05)), rel(-90 + p * 26, 74, 70 - p * 22), 2.6); o.vast("courierlit", qmul(ry(-0.5), rz(0.05)), rel(-90 + p * 26, 74, 70 - p * 22), 2.6, { glow: 1 }); }
    for (const [x, y, z, w] of [[-11, 2.6, 33, 1.2], [11, 2.6, 25, 1.2], [-11, 2.6, 17, 1.2], [0, LOW + 2.6, -51, 1.7], [MARKET.booth.x, LOW + 2.2, MARKET.booth.z, 1.5], [0, 2.2, 41.8, 1.1]] as const) lamp(x, y, z, w);
    put("roller", rx(T * 2.6), rel(0, 1.72, 44.1));

    // ——— the upper street ———
    if (ez > -4) {
      who("dockhand", 1.5, 42.2, 2.7, { hand: { p: [0.2, 1.1 + 0.08 * Math.sin(T * 5), -0.44], q: rx(-1.2) }, left: [-0.2, 1.1, -0.44] });
      MARKET.stalls.forEach((s, i) => {
        const q = Math.sign(s.x), near2 = Math.hypot(ex - s.x, ez - s.z) < 5;
        who(["folk2", "folk", "teacher"][i], s.x + q * 3.1, s.z, near2 ? facing(s.x + q * 3.1, s.z, ex, ez) : -q * Math.PI / 2, { ...holding(0.16, 1.16 + (near2 ? 0.05 * Math.sin(T * 2.4 + i) : 0), -0.4), nod: near2 ? 0 : 0.2 });
        if (pr[s.id] === undefined) put("slip", qmul(ry(-q * Math.PI / 2), rx(-1.3)), rel(s.x + q * 1.42, 1.12, s.z), 1.1, { glow: 1.4 });
        // Whoever was buying bread by it when Ren came up.
        if (at === 0 || i < 2) who(i % 2 ? "folk2" : "folk", s.x + q * 0.7, s.z - 1.8, q * Math.PI / 2, { hand: { p: [0.18, 1.2, -0.36], q: rx(-1.2) }, turn: near2 ? -q * 0.7 : 0, nod: 0.25 });
      });
      for (const [x, z, h, s] of [[4.6, 35.4, 2.3, "folk"], [5.5, 34.9, -0.9, "folk2"], [-4.8, 24.6, 0.7, "folk2"], [6, 14.6, 3, "folk"], [-6.8, 12.2, 1.7, "folk"]] as const) who(s, x, z, h, { hand: { p: [0.14, 1.24, -0.32], q: rx(-1.2) }, nod: 0.35, side: 0.04 * Math.sin(T * 0.7 + x) });
    }
    if (cue === "r_market.paper") {
      const s = strip(r), on = r > 3;
      if (!on) put("slip", qmul(ry(1.2 + r * 1.3), qmul(rx(-1.3 + Math.sin(r * 3) * 0.5), rz(0.3))), rel(...s), 1.5, { glow: 1.6 });
      c.person("ren:bare", v.x, P0(v, o), v.z, 0, {});
      const w: V3 = [0.25, 1.48, 40];
      who("ren:bare", -0.1, 40.42, 0.25, { hand: { p: [0.26, 1.3, -0.42], q: rx(-1.0) }, nod: 0.3 });
      if (on) {
        // Once round the hand, and flat enough to read.
        put("slip", qmul(ry(2.51), rx(-0.42 + 0.03 * Math.sin(T * 2))), rel(...w), 0.78, { glow: 1.1 });
        put("handmark", qmul(ry(2.51), rx(-0.42)), rel(...w), 0.78, { glow: 0.5 * smooth(3.4, 4.4, r), shadow: false });
        lamp(1.6, 2, 39.4, 1.2);
      }
    }
    // Held up to the second sun: what is in the paper is only there when something is behind it.
    if (pr.held && v.phase === "play" && !cue) {
      const e = st - pr.heldAt, up = smooth(0, 0.45, e) * (1 - smooth(3, 3.4, e)), f = look(v), s = v.hand, q = qmul(ry(-v.yaw), rx(v.pitch * 0.9 + 0.1)), stall = MARKET.stalls[pr.held - 1];
      if (up > 0.02 && Math.hypot(ex - stall.x, ez - stall.z) < 7) {
        const a: V3 = [f[0] * 0.6 + f[2] * 0.11 * s, f[1] * 0.6 - 0.03 - 0.4 * (1 - up), f[2] * 0.6 - f[0] * 0.11 * s];
        items.push({ mesh: c.mesh("slip"), bones: single(q, a, 0.72), glow: 1.2 + 2.6 * up, shadow: false });
        items.push({ mesh: c.mesh("handmark"), bones: single(q, a, 0.72), glow: 1.3 * smooth(0.4, 1.1, e) * up, shadow: false });
        return;
      }
    }

    // ——— the yard, and everybody in it ———
    const done = (id: string) => (at > 1 ? 99 : ago(v, id)), lift = pr.way === 2 ? done("weight") : -1;
    MARKET.shades.forEach((s, i) => {
      const e = done(s.id), k = e < 0 ? 0 : smooth(0, 1.3, e), up = pr.way === 2 && e >= 0;
      put("shadeframe", ry(up ? 0 : (i ? -1 : 1) * 1.571 * k), rel(up ? 0 : lerp(0, i ? 4.7 : -4.4, k), LOW + (up ? 2.7 * k : 0), s.z), 1);
      if (up) for (const x of [-2.2, 2.2]) wire([x, LOW + 2.4 + 2.7 * k, s.z], [x, LOW + 8, s.z], 0.018);
    });
    const e = lift < 0 ? 0 : smooth(0, 1.4, lift), wy = MARKET.roof + 1.9 - 1.3 * e;
    two("publicweight", QI, rel(18, wy, -31.4), rz(0.06 * Math.sin(T * 1.3)), rel(18, MARKET.roof + 1.35 - 0.7 * e, -30.9), { glow: 1 });
    wire([18, MARKET.roof + 2.5, -31.4], [3, LOW + 6.4, -36], 0.02), wire([3, LOW + 6.4, -36], [0, LOW + 4.6, -36], 0.02);
    const k = at > 1 ? 1 : pr.cart ?? 0, cz = cartAt(k), rolling = k > 0 && k < 1;
    put("wellgate", QI, rel(0, LOW + 3.3 * (at > 1 ? 1 : lift >= 0 ? smooth(0, 1.6, lift) : pr.wellgate ? smooth(0.62, 0.74, k) : 0), -36.2));
    put("watercart", QI, rel(at > 1 ? -6.5 : 0, LOW + (rolling ? 0.012 * Math.sin(T * 23) : 0), at > 1 ? -45 : cz));
    if (at <= 1) for (const s of [-0.7, 0.7]) who("dockhand", s, cz + 2.75, 0, { ...holding(0.24, 1.2, -0.42), lean: rolling ? 0.35 : 0.05, ...(rolling ? { phase: T * 5 + s, pace: 0.9 } : {}) }, LOW);
    // The queue. It was here before the slip was printed.
    const crews = !pr.answer, aired = at === 3 && pr.aired !== undefined ? st - pr.aired : -1, empty = aired > 2 && !crews ? smooth(2, 11, aired) : 0, order = aired > 2 && crews ? smooth(3, 12, aired) : 0;
    for (let i = 0; i < (c.low ? 11 : 22); i++) {
      if (i / 22 < empty) continue;
      const z = -33.4 + i * 1.32, x = lerp(3.55 + 0.35 * Math.sin(i * 2.7), 3.4, order), passed = at > 0 && (at > 1 || cz < z + 1), fight = at <= 1 && !passed && i % 5 === 1, look2 = passed && at < 3 ? 0.5 * Math.sin(T * 0.6 + i) : 0;
      who(["folk", "folk2", "folk", "medic", "folk2"][i % 5], x, z, fight ? (i % 2 ? 1.4 : -1.4) + 0.2 * Math.sin(T * 3) : order > 0.5 && i % 4 === 0 ? Math.PI : 0.1 * Math.sin(i), { ...(fight ? { hand: { p: [0.2, 1.3 + 0.16 * Math.sin(T * 6 + i), -0.44], q: rx(-1.2) }, lean: 0.12 } : { left: [-0.2, 0.8, -0.1], hand: i % 3 ? null : { p: [0.2, 0.75, -0.2], q: rx(-1.2) } }), turn: look2, scale: i % 7 === 4 ? 0.74 : 0.97 + (i % 3) * 0.02, ...(empty > 0 && empty < 1 ? { phase: T * 4 + i, pace: 0.6 } : {}) }, LOW);
      if (i % 3 === 0 && !empty) put("shirt:" + (i % 3), rx(Math.PI / 2), rel(x + 0.6, LOW + 0.1, z), 0.4);
    }

    // ——— the meter ———
    if (ez < -20) {
      MARKET.dials.forEach((d, i) => {
        const now = at === 3 ? DIALS.meet[i] : pr["ring" + i] ?? DIALS.start[i], since2 = pr["turnAt" + i] === undefined ? 9 : st - pr["turnAt" + i], a = this.turn(i, (now - DIALS.meet[i]) * 1.2566, c.dt) + 0.12 * Math.exp(-since2 * 14) * Math.sin(since2 * 60);
        put("brasswheel", rz(-a), rel(d.x, LOW + 1.2, d.z - 0.4), 1, { glow: now === DIALS.meet[i] ? 1.5 : 0.6 });
        put("stripe", QI, rel(d.x, LOW + 1.86, d.z - 0.4), 0.07, { glow: 2, shadow: false });
      });
      const both = [0, 1].reduce((a, i) => a + Math.abs((pr["ring" + i] ?? DIALS.start[i]) - DIALS.meet[i]), 0), a = this.turn(2, both * 0.42, c.dt) + 0.02 * Math.sin(T * 7);
      wire([-1.05, LOW + 1.75, -54.5], [-1.05 + Math.sin(a) * 0.4, LOW + 1.75 + Math.cos(a) * 0.4, -54.5], 0.014, "stripe", { glow: 1 });
      if (pr.matched !== undefined) glow(0, LOW + 2.65, -54.5, 0.5, [1, 0.75, 0.35], 0.3);
      const u = pr.plateUp === undefined ? 0 : pr.plateUp < 0 ? 1 : smooth(0, 1.1, st - pr.plateUp);
      put("stampblock", rx(0.05), rel(0, LOW + 0.14, -53.1), 1, { glow: 0.4 + u });
      put("plateseven", rx(-1.75 * u), rel(0, LOW + 0.3 + 0.32 * u, -53.1 - 0.42 * u));
      const f = MARKET.foreman, talk = u > 0;
      who("dockhand", f.x + 2.2 * u, f.z - 0.3 * u, talk ? facing(f.x + 2.2, f.z, ex, ez) : facing(f.x, f.z, 0, -54), { hand: { p: [0.2, talk ? 0.96 : 1.15, -0.36], q: rx(-1.2) }, nod: talk ? 0.35 : 0 }, LOW);
    }
    // ——— the hour ———
    if (at === 3 || ez < -30) {
      const pc = cue === "r_market.strip" ? r : -1, x = 11.2, z = -47.6;
      const out = pc < 0 ? (pr.strip !== undefined ? 1 : 0) : smooth(0.2, 2.4, pc), flip = pc < 0 ? out : smooth(4.9, 5.4, pc);
      if (out > 0) {
        put("slip", qmul(ry(0.25), qmul(rx(-Math.PI / 2), rx(Math.PI * flip))), rel(12.75, LOW + lerp(1.4, 1.13, out) + 0.16 * Math.sin(flip * 3.14), lerp(-49.4, -48.95, out)), 1.5, { glow: 1.4 });
        who("teacher", x + 0.7, z - 0.1, pc > 3 && pc < 4.6 ? facing(x, z, ex, ez) : facing(x + 0.7, z, 12.75, -49), { hand: { p: [0.22, 1.14 + 0.1 * Math.sin(flip * 3.14), lerp(-0.3, -0.62, smooth(4, 4.8, pc))], q: rx(-1.2) }, nod: pc > 3 && pc < 4.6 ? -0.05 : 0.4 }, LOW);
      } else who("teacher", x + 0.5, z + 1.4, facing(x, z, ex, ez), holding(0.14, 1.06, -0.3), LOW);
      if (aired >= 0 && crews) for (const [dx, h] of [[-0.6, 0.4], [0.35, -0.2]]) who("dockhand", MARKET.booth.x + dx, MARKET.booth.z + 0.1, h, { hand: { p: [0.2, 1.3 + 0.1 * Math.sin(T * 3 + dx * 4), -0.36], q: rx(-1.2) } }, LOW + 0.2);
      if (aired >= 0) lamp(MARKET.booth.x, LOW + 2.4, MARKET.booth.z + 0.4, 1.4 + 0.5 * Math.sin(T * 11));
    }
    // Tavi keeps to the side of whatever is going to matter next.
    const [tx, tz, ty, look3] = at === 0 ? (pr.same ? [1.9, 11.4, 0, 0] : [2.3, 38.4, 0, 1]) : at === 1 ? (pr.way !== undefined ? [-2.4, Math.min(-1, cz + 1.2), LOW, 0] : [-2.7, 1, LOW, 1]) : at === 2 ? [1.9, -50.6, LOW, 1] : [7.4, -44.4, LOW, 1];
    who("tavi", tx, tz, look3 ? facing(tx, tz, ex, ez) : 0, { ...(rolling && at === 1 ? { phase: T * 4.4, pace: 0.8 } : { hand: { p: [0.18, 1.1, -0.3], q: rx(-1.2) } }), nod: at === 2 && pr.plateUp ? 0.5 : 0 }, ty);
  }

  // ——— A Voice With No Lungs ———
  private dock(c: OrrisCtx, v: SunView, o: Tools, cue: string, r: number) {
    const { put, rel, lamp, T, wire, glow, vast, items, n, mist } = o, pr = v.props, st = v.st, at = ["cross", "tow", "test", "refuse"].indexOf(v.stage);
    vast("veyraball", ry(T * 0.001), rel(300, -2800, -2650), 2600, { shadow: false });
    // Couriers nobody has a use for, in a line, each of them mended in the same place.
    ([[-46, -9, 30, 0.4], [-52, 2, -6, 0.2], [-40, -14, -44, 0.9], [42, -16, 40, -0.5], [70, 12, 26, -0.9], [-78, 14, 26, 0.7], [26, -24, -70, 2]] as const).forEach(([x, y, z, h], i) => put("courier", qmul(ry(-h), rz(0.05 * Math.sin(T * 0.13 + i * 2))), rel(x, y + 0.4 * Math.sin(T * 0.2 + i), z), 1));
    for (const [x, z, w] of [[0, 27.5, 1.6], [6, 11.5, 1.6], [0, -5, 1.7], [-7, -22, 1.6], [7, -25, 1.4]] as const) lamp(x, 3, z, w);
    // The edge of whichever is next breathes.
    DOCK.pads.forEach((p, i) => {
      const next = at === 0 && pr.pad === i, w = p.w / 2, d = p.d / 2, a = next ? 1.6 + 0.8 * Math.sin(T * 4) : 0.35;
      for (const [x0, z0, x1, z1] of [[-w, d, w, d], [-w, -d, w, -d], [-w, -d, -w, d], [w, -d, w, d]]) if (i < 3 || z0 > 0) wire([p.x + x0, 0.03, p.z + z0], [p.x + x1, 0.03, p.z + z1], next ? 0.07 : 0.03, "stripe", { glow: a });
      if (next) lamp(p.x, 1.2, p.z + d - 1, 2.2);
    });
    // A bandage, let go of at one end, waving at nobody.
    put("repairstrip", qmul(ry(0.5 + 0.12 * Math.sin(T * 0.5)), rz(0.1 * Math.sin(T * 0.4))), rel(14.1, 2.3, -15.2), 0.7);
    put("heronship", ry(Math.PI / 2), rel(-9.4, 0, 50.8), 1);

    // ——— the tow ———
    const wave = pr.wave ?? (at > 1 ? 3 : 0), into = at === 1 && pr.waveAt !== undefined ? clamp((st - pr.waveAt) / 6, 0, 1) : 0, prog = at === 0 ? 0 : at > 1 ? 1 : wave >= 3 ? 1 : (wave + into * 0.7) / 3.1, after = at === 1 && wave >= 3 ? st - pr.waveAt : at > 1 ? 99 : -1;
    const pl = clamp(pr.pull ?? 0, -1.1, 1.1), mk = clamp(pr.mark ?? 0, -1.1, 1.1), sx = lerp(130, 58, prog) - Math.min(120, Math.max(0, after) * 5), sz = DOCK.bay.z + pl * 5, sy = 4 + 1.6 * Math.sin(T * 0.5) * 0.3;
    if (after < 24) {
      const q = qmul(ry(Math.PI / 2), rz(-(pl - mk) * 0.5));
      put("courier", q, rel(sx, sy, sz), 1.5), put("courierlit", q, rel(sx, sy, sz), 1.5, { glow: 1.2 });
      const S: V3 = [sx - 46, 27, DOCK.bay.z - 22];
      items.push({ mesh: c.mesh("seven"), bones: flying(qmul(ry(Math.PI / 2 + 0.1), rz(0.1 * mk)), rel(...S), 0.24), far: true });
      if (at === 1) wire([sx - 12, sy + 1, sz], [S[0] + 6, S[1] - 2, S[2]], 0.09, "stripe", { glow: 1.6 });
      if (at === 1 && wave < 3 && into > 0) for (let i = 0; i < n(50 * Math.abs(pl - mk)); i++) mist(sx + 14, sy, sz + (Math.random() - 0.5) * 6, 14, 0, (Math.random() - 0.5) * 6, 0.12, 0.5, 0.5, [2, 1.1, 0.4]);
    }
    const shut = after > 1.6 ? 1 : after > 0 ? smooth(0.6, 1.6, after) : 0, gap = lerp(lerp(24, 9.5, at === 0 ? 0 : prog), 0, shut), J = ry(Math.PI / 2);
    put("shedframe", J, rel(92, 4, DOCK.bay.z), 1, { far: true });
    put("shedjaw", J, rel(91, 4, DOCK.bay.z - gap), 0.98, { far: true }), put("shedjaw", qmul(J, rz(Math.PI)), rel(91, 4, DOCK.bay.z + gap), 0.98, { far: true });
    if (at >= 1) { const m = new Float32Array(32), jig = 0.004 * Math.sin(T * 33), q = ry(-Math.PI / 2); matrix(m, 0, q, rel(13.6, 1.5, DOCK.bay.z - 1.7 + pl * 0.3 + jig)), matrix(m, 1, q, rel(13.6, 1.5, DOCK.bay.z - 1.7 + mk * 0.3)), items.push({ mesh: c.mesh("needles"), bones: m, glow: at === 1 ? 1 : 0.4 }); }

    // ——— the voice ———
    const talking = pr.talk && at === 2 ? 1 : 0;
    if (at !== 3 || !pr.plateOut || st - pr.plateOut < 8) glow(0, 2, -33.2, 0.3 + 0.16 * talking * Math.abs(Math.sin(T * 13)), [1, 0.62, 0.3], 0.16 + 0.3 * talking), lamp(0, 2.3, -32.4, 0.8 + talking * Math.abs(Math.sin(T * 13)));
    const out = pr.plateOut === undefined ? -1 : st - pr.plateOut;
    if (out < 1.4) put("orderplate", rx(0.25 + 1.2 * smooth(0, 1.2, out)), rel(0.0, 1.22 + 0.5 * smooth(0, 1.2, out), -26.98 + 0.5 * smooth(0, 1.2, out)), 1.3, { glow: 0.6 });
    if (at === 3) {
      const off = pr.breaker !== undefined, dead = [0, 1, 2].filter((i) => pr["dead" + i] !== undefined).length;
      DOCK.dead.forEach((d, i) => {
        const a = pr["dead" + i] === undefined ? -1 : st - pr["dead" + i];
        if (a < 0) return;
        const k = smooth(0, 0.35, a), a0: V3 = [pr.fromX ?? 0, 1.4, pr.fromZ ?? -18];
        if (a < 0.4) for (let j = 0; j < 4; j++) { const w = clamp(k - j * 0.06, 0, 1); glow(lerp(a0[0], d.x, w), lerp(a0[1], 1.6, w), lerp(a0[2], d.z, w), 0.5 - j * 0.08, [0.5, 0.9, 1.2], 0.9); }
        else glow(d.x, 1.6, d.z + 0.2, 0.5 + 0.6 * Math.exp(-a), [0.45, 0.85, 1.1], 0.25 + 0.6 * Math.exp(-a * 2)), lamp(d.x, 1.8, d.z + 0.6, 1.1);
      });
      if (!off && dead < 3 && pr.pAt !== undefined) {
        const t = st - pr.pAt, h = DOCK.horn;
        if (t > 0 && t <= PULSE.warn) { const k = t / PULSE.warn; glow(h.x, h.y + 1, h.z - 1.6, 0.3 + 1.2 * k, [0.5, 0.9, 1.25], 0.35 + 0.5 * k); lamp(h.x, h.y + 1, h.z - 0.8, 3 * k); }
        else if (t > PULSE.warn && t < PULSE.warn + PULSE.fly) {
          const k = (t - PULSE.warn) / PULSE.fly;
          // Toward whoever is nearest the horn, which is where the server sends it.
          const P1 = [{ x: v.x, z: v.z, y: v.y }, ...v.friends.filter((f) => !f.away)].map((q) => ({ x: q.x - (c.eye[0] - o.ex), y: q.y - (c.eye[1] - o.ey) + 1.3, z: q.z - (c.eye[2] - o.ez) })).sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z))[0];
          for (let j = 0; j < 6; j++) { const w = Math.max(0, k - j * 0.05); glow(lerp(h.x, P1.x, w), lerp(h.y + 1, P1.y, w), lerp(h.z - 1.6, P1.z, w), 0.62 - j * 0.08, [0.5, 0.95, 1.3], 0.95 - j * 0.12); }
          lamp(lerp(h.x, P1.x, k), 2, lerp(h.z, P1.z, k), 3);
        }
      }
      if (!off) glow(DOCK.breaker.x, 1.8, -33.4, 0.16, [1, 0.6, 0.2], 0.6);
    }
    if (cue === "r_return.tap") {
      // Two taps, the way they were taught. Then a finger left where it is, in case.
      const tap = Math.max(...[1.2, 1.55].map((t) => Math.exp(-(((r - t) / 0.07) ** 2))), smooth(3, 3.3, r) * (1 - smooth(5.4, 6, r)));
      o.who("ren:bare", 0.36, -32.4, 0.32, { hand: { p: [0.02, 1.62, lerp(-0.42, -0.62, tap)], q: rx(-0.4) }, nod: 0.12, stance: 0.2 });
      lamp(1.2, 2.6, -31.6, 1.3);
    }
    if (cue === "r_return.open" && r > 4) lamp(0.6, 2.3, -31.6, 1.6);
  }

  // ——— Orris, a year on: what the quay's own view doesn't know about ———
  private year(c: OrrisCtx, v: SunView, o: Tools, cue: string, r: number) {
    const { put, rel, who, lamp, T, two, ex, ez, items, n, mist, glow } = o, pr = v.props, st = v.st, at = ["inspect", "cutoff", "vote"].indexOf(v.stage), Q = QUAY.low;
    // Restraints. It turns out they are exactly the right length.
    for (const [x, z] of [[-13.5, 24], [13.8, 27.4]] as const) {
      put("swingframe", ry(Math.PI / 2), rel(x, 0, z));
      for (const [i, dz] of [-1.7, 0, 1.7].entries()) {
        const a = at === 1 ? 0.06 * Math.sin(T * 2 + i) : 0.62 * Math.sin(T * 1.9 + i * 1.3 + x), kid = at !== 1 && i !== 1, q = qmul(ry(Math.PI / 2), rx(a));
        put("swing", q, rel(x, 2.68, z + dz));
        if (kid) { const s = qrot(q, [0, -2.2, 0]); c.person(i ? "folk2" : "folk", c.eye[0] + rel(x, 0, z)[0] + s[0], c.eye[1] + rel(0, 2.68, 0)[1] + s[1] - 0.42, c.eye[2] + rel(0, 0, z + dz)[2] + s[2], -Math.PI / 2, { sit: 1, scale: 0.7, hand: { p: [0.28, 1.1, -0.1], q: rx(-1.2) }, left: [-0.28, 1.1, -0.1], lean: -0.3 * a, nod: 0.1 }); }
      }
    }
    put("starpane", ry(Math.PI / 2), rel(-27.36, 1.95, 57.4), 1, { glow: 1.2 }), lamp(-26.4, 2, 57.4, 0.9);
    put("fleetchart", QI, rel(3.7, Q + 2, -34.72));
    // Who has an opinion, and is waiting to be asked for it.
    if (at >= 0) SITES.forEach((s, i) => {
      const [x, z] = [[s.at.x - 1.5, s.at.z + 0.9], [s.at.x + 1.6, s.at.z - 1.1], [s.at.x + 0.8, s.at.z - 1.6]][i], close = Math.hypot(ex - x, ez - z) < 9;
      who(["folk2", "medic", "folk"][i], x, z, close ? facing(x, z, ex, ez) : i === 0 ? 1.2 : i === 1 ? -1.4 : 3, { scale: i === 2 ? 0.76 : 1, hand: { p: [0.2, 1.12 + (close ? 0.08 * Math.sin(T * 2.2) : 0), -0.36], q: rx(-1.2) }, left: [-0.2, 1.05, -0.3] }, s.y);
      if (pr[s.id] === undefined && at === 0) glow(x, s.y + 2.15, z, 0.18, [1, 0.8, 0.4], 0.5);
    });
    LATCHES.forEach((l, i) => {
      const a = at > 1 ? 99 : ago(v, l.id), k = a < 0 ? 0 : smooth(0, 0.25, a);
      two("latchpost", QI, rel(l.x, 0, l.z), rz((i ? -1 : 1) * 1.9 * k), rel(l.x, 1.05, l.z), { glow: at === 1 && a < 0 ? 1.4 + 0.6 * Math.sin(T * 6) : 0.3 });
      if (at === 1 && a < 0) lamp(l.x, 1.7, l.z, 1.6 + Math.sin(T * 6));
      if (a >= 0 && a < 0.6) for (let j = 0; j < n(70); j++) mist(l.x, 0.9, l.z, (Math.random() - 0.5) * 3, 2 * Math.random(), (Math.random() - 0.5) * 3, 0.04, 0.7, 0.4, [2.4, 1.3, 0.5]);
    });
    // Seven, on her way somewhere nobody told her to go; and then Maro has her.
    if (at >= 1) {
      const back = pr.manual === undefined ? 0 : pr.manual < 0 ? 1 : smooth(0, 5, st - pr.manual), e = at === 1 ? Math.min(1, st / 9) : 1, q = qmul(ry(0.6), rz(0.5 * e * (1 - back) * Math.sin(T * 0.8)));
      items.push({ mesh: c.mesh("seven"), bones: flying(q, rel(lerp(-60, 30, e * (1 - back)), lerp(120, 170, e * (1 - back)), lerp(-20, -90, e * (1 - back))), 0.6), far: true });
    }
    if (at === 1 && pr.manual === undefined) lamp(0, 3.4, 22, 2 + 2 * Math.abs(Math.sin(T * 5)));
    const open = cue === "r_line.open" ? r : -1;
    if (open >= 0 && open < 6.9) {
      // The same camera, the same water. There is somebody on both sides this time.
      const step = smooth(3.4, 5.4, open);
      c.person("ren:bare", c.eye[0] - o.ex + 0.2, c.eye[1] - o.ey, c.eye[2] - o.ez + 58.1, Math.PI, { hand: null });
      who("maro", -1.2, 57.6, Math.PI - 0.2, { turn: 0.3 }), who("folk2", 1.3, 57.5, Math.PI + 0.3, { scale: 0.72, turn: -0.3 }), who("medic", -2.2, 57.3, 2.8, {}), who("teacher", 2.2, 57, 3.5, {});
      // She doesn't walk through it. She goes round.
      const x = lerp(-3.4, 1.1, step), z = 58.0 + 3.2 * 0;
      who("tavi", x, z - 1.4 * Math.sin(step * 3.14) - 0.2, step > 0 && step < 1 ? Math.PI / 2 : Math.PI, step > 0 && step < 1 ? { phase: open * 5, pace: 0.7 } : { hand: { p: [0.2, 1.1, -0.3], q: rx(-1.2) } });
    } else {
      const [x, z] = at === 0 ? [1.9, 58.8] : at === 1 ? [-2.4, 25.4] : [-1.9, 19.7];
      who("tavi", x, z, facing(x, z, ex, ez), at === 1 && pr.manual === undefined ? { hand: { p: [0.34, 1.7 + 0.1 * Math.sin(T * 8), -0.4], q: rx(-1.2) }, lean: 0.15 } : { hand: { p: [0.2, 1.08, -0.3], q: rx(-1.2) }, left: [-0.2, 1.05, -0.3] });
    }
    if (at === 2) for (const [x, z, s] of [[-4.4, 17.6, "folk"], [3.6, 17.2, "folk2"], [5, 20.4, "medic"], [-5.4, 21, "teacher"], [2.6, 26.8, "folk"]] as const) who(s, x, z, facing(x, z, 0, 22), { turn: 0.4 * Math.sin(T * 0.5 + x) });
  }

  // ——— the ground ———
  private land(c: OrrisCtx, v: SunView, o: Tools, cue: string, r: number) {
    const { put, vast, rel, who, lamp, T, two, wire, ex, ez, items, n, mist, glow } = o, pr = v.props, st = v.st, d = since(v), low = lowered(Math.max(0, d)), down = v.stage === "after", end = pr.end ?? 0, W = LAND.winch;
    vast("valley", QI, rel(0, 0, 0), 1, { sand: 0.55 });
    // The whole city: over your head, and then not.
    const up = low.up + 22 - 32 * (1 - (low.up - 14) / 78), cz = -122 - 300 - low.out * 5, sway = d < 0 ? 0.7 * Math.sin(T * 0.21) : 0;
    for (let i = 0; i < 6; i++) vast("orris:" + (i % 3), ry((i * Math.PI) / 3), rel(sway, up, cz), 1, { glow: 1.6 });
    vast("basin", QI, rel(sway, up, cz), 1);
    const rim = (k: number): V3 => [sway + Math.sin(k) * 600, up + 40, cz + Math.cos(k) * 600];
    if (d < 40) for (let i = 0; i < 3; i++) { const a = -0.5 + i * 0.5, q = rim(a), s: V3 = [q[0] * 1.1, up + 330, q[2] - 60]; items.push({ mesh: c.mesh(i === 1 ? "seven" : "lift"), bones: flying(ry(0.2 * i), rel(...s), 0.8), far: true }); wire(q, add(s, [0, -14, 0]), 1.2, "line7", { far: true }); }
    // The eighth line: from the drum, up, to the edge of everything.
    const pl = clamp(pr.pull ?? 0, -1.1, 1.1), mk = clamp(pr.mark ?? 0, -1.1, 1.1);
    if (!down) {
      const a: V3 = [0, 0.95, W.z - 1.6], b: V3 = [sway + 4 * pl, up - 34, W.z - 90 - low.out * 5], pay = d < 0 ? 0 : d;
      wire(a, b, 0.03);
      two("groundwinch", QI, rel(W.x, 0, W.z - 1.6), rx(d < 0 ? mk * 1.4 : pay < 21 ? -pay * pay * 1.2 : 0), rel(W.x, 0.95, W.z - 1.6));
      const m = new Float32Array(32), jig = 0.004 * Math.sin(T * 33); matrix(m, 0, QI, rel(pl * 0.26 + jig, 1.5, W.z - 1.7)), matrix(m, 1, QI, rel(mk * 0.26, 1.5, W.z - 1.7)), items.push({ mesh: c.mesh("needles"), bones: m, glow: 1 });
      if (d > 0 && d < 18) for (let i = 0; i < n(40); i++) mist((Math.random() - 0.5) * 1.6, 1, W.z - 1.6, (Math.random() - 0.5), 1.4, -1, 0.1, 0.3, 0.7);
    }
    // Dust, and the line of sunlight that comes after the shadow.
    if (d > 6 && d < 40) for (let i = 0; i < n(50 * smooth(15, 21, d) * (1 - smooth(26, 38, d))); i++) mist((Math.random() - 0.5) * 60, 0.4, -196 + Math.random() * 6, (Math.random() - 0.5) * 3, 1.5 + Math.random() * 2, 6 + Math.random() * 5, 1.6, 0.16, 5);
    if (d > 9 && d < 17) { const z = lerp(-196, W.z + 8, smooth(9.6, 15, d)); for (let i = 0; i < n(110); i++) mist((Math.random() - 0.5) * 34, 0.1 + Math.random() * 2.4, z + Math.random() * 3, 0, 0.3, 1.6, 0.05, 0.6, 1.4, [2.2, 1.6, 0.9]); lamp(0, 3, z, 4); }

    // ——— Tavi, whose hand it is ———
    if (!down) {
      const palm = pr.palm === undefined ? 0 : smooth(0, 0.35, st - pr.palm), fist = pr.fist === undefined ? 0 : smooth(0, 0.18, st - pr.fist), t = LAND.tavi, rest = d > 1 ? smooth(1, 2, d) : 0;
      who("tavi", t.x, t.z, facing(t.x, t.z, ex, ez) + (d > 2 ? 0.8 * smooth(2, 4, d) : 0), { hand: { p: [0.24, lerp(lerp(1.0, lerp(1.86, 1.6, fist), palm), 1, rest), lerp(-0.2, lerp(-0.5, -0.34, fist), palm * (1 - rest))], q: rx(-1.2 + (0.9 * palm - 1.1 * fist) * (1 - rest)) }, stance: 0.5 });
      if (palm && !fist) glow(t.x + 0.1, 2.05, t.z + 0.2, 0.3, [1, 0.85, 0.5], 0.3);
      for (const [x, z, s] of [[6.4, -128, "folk"], [7.6, -128.6, "folk2"], [-9.6, -129, "medic"], [-11, -127.6, "folk"]] as const) who(s, x, z, 0, { nod: d > 0 ? -0.1 : -0.35 });
    }
    const steam = (x: number, y: number, z: number, k: number) => { for (let i = 0; i < n(14 * k); i++) mist(x + 0.26, y, z, 0.25 + Math.random() * 0.2, 0.5 + Math.random() * 0.3, 0, 0.05, 0.4 * k, 1.1, [0.95, 0.93, 0.9]); };
    if (d < 23) return;

    // ——— the first evening ———
    const H = LAND.home, boil = cue === "r_line.kettle" ? smooth(1, 5.5, r) : 0.35;
    put("lasthouse", QI, rel(H.x, 0, H.z)), put("starpane", QI, rel(H.x - 2.2, 1.7, H.z + 0.2), 0.9, { glow: 1.4 });
    put("kettle", ry(0.4), rel(H.x - 1.9, 0.92 + (boil > 0.8 ? 0.004 * Math.sin(T * 50) : 0), H.z - 4.4), 1), steam(H.x - 1.9, 1.24, H.z - 4.4, boil);
    lamp(H.x, 2.2, H.z - 2.4, 0.7), lamp(H.x - 1.5, 0.8, H.z - 3.6, 0.5);
    if (!down) return;
    who("folk2", H.x + 1.9, H.z - 2.2, -1.9, { hand: { p: [0.2, 1, -0.34], q: rx(-1.2) }, nod: 0.2 });
    if (end === 0) {
      LAND.bells.forEach((b, i) => {
        const a = ago(v, b.id), sw = a >= 0 && a < 6 ? 0.5 * Math.exp(-a * 0.7) * Math.sin(a * 7) : 0, m = new Float32Array(32);
        put("berth", QI, rel(b.x, 0, b.z)), matrix(m, 0, QI, rel(b.x + 0.75, 2.3, b.z), 0.6), matrix(m, 1, rx(sw), rel(b.x + 0.75, 2.3, b.z), 0.6), items.push({ mesh: c.mesh("yokebell"), bones: m });
        if (a < 0) lamp(b.x + 0.7, 1.7, b.z + 0.8, 1.2);
        // Nobody is told to; they come over with what they are carrying and put it down.
        if (a > 0) for (let j = 0; j < 4; j++) { const k = clamp((a - 0.6 - j * 0.5) / 4, 0, 1), x = lerp(b.x + (j - 1.5) * 1.4, b.x + (j - 1.5) * 2, k), z = lerp(b.z - 24, b.z - 3 - (j % 2) * 2.4, k); if (k > 0) who(["folk", "folk2", ["folk", "medic", "teacher"][i], "folk"][j], x, z, k < 1 ? Math.PI : facing(x, z, ex, ez), { ...holding(0.2, k < 1 ? 1 : 0.7, -0.34), scale: j === 3 ? 0.74 : 1, ...(k < 1 ? { phase: T * 5 + j, pace: 0.9 } : {}) }); }
      });
      for (const [x, z, h] of [[-2.6, -183, 1], [2.8, -185, -1.2], [5, -181, 0.2]] as const) who(x > 3 ? "folk" : "folk2", x, z, h + Math.PI * 0, { hand: { p: [0.2, 1.1, -0.3], q: rx(-1.2) } });
      who("tavi", 3.4, -151, facing(3.4, -151, ex, ez), {});
    } else if (end === 1) {
      const M = LAND.map, held = pr.stamp !== undefined && pr.drawn === undefined, set = pr.drawn !== undefined;
      put("maptable", QI, rel(M.x, 0, M.z)), lamp(M.x, 2, M.z - 0.6, 1.4);
      const road = set ? smooth(2, 9, st - pr.drawn) : 0;
      if (road > 0) items.push({ mesh: c.mesh("maproad"), bones: rodScale(rel(M.x, 0, M.z), road) });
      if (!held) put("vetostamp", QI, set ? rel(M.x + 0.9, 0.9, M.z - 0.7) : rel(M.x + 3.35, 1.06, M.z + 0.55), 1);
      if (!set) put("stampcase", QI, rel(M.x + 3.35, 0, M.z + 0.4));
      who("teacher", M.x + 4.3, M.z + 0.5, facing(M.x + 4.3, M.z + 0.5, ex, ez), holding(0.14, 1.02, -0.3));
      who("tavi", M.x - 1.3, M.z - 2.4, set ? 2.7 : facing(M.x - 1.3, M.z - 2.4, ex, ez), set ? { hand: { p: [0.2 + 0.2 * Math.sin(T * 1.1), 0.98, -0.6], q: rx(-1.2) }, left: [-0.24, 0.96, -0.5], lean: 0.35, nod: 0.5 } : {});
      if (held) { const f = look(v), s = v.hand, a: V3 = [f[0] * 0.5 - f[2] * 0.2 * s, f[1] * 0.5 - 0.26, f[2] * 0.5 + f[0] * 0.2 * s]; items.push({ mesh: c.mesh("vetostamp"), bones: single(ry(-v.yaw), a, 0.8), shadow: false }); }
    } else if (end === 2) {
      const a = pr.opened === undefined ? -1 : st - pr.opened, C = LAND.crews;
      for (let i = 0; i < 6; i++) {
        const w = -1.25 + i * 0.5, x = C.x + Math.sin(w) * 9, z = C.z - Math.cos(w) * 6.5, off = a < 0 ? 0 : smooth(1 + i * 0.3, 1.5 + i * 0.3, a), q = rim(w * 0.5);
        if (off < 1) wire([x, lerp(1.1, 9, off), z - 0.6], [q[0] * 0.6, 40, cz + 640], 0.05);
        for (const s of [-0.5, 0.5]) { const h = facing(x + s, z, ex, ez); who("dockhand", x + s, z, off > 0.5 ? h : Math.PI + h * 0 + (s > 0 ? 0.3 : -0.3), off > 0.5 ? { hand: { p: [0.26, 1.25, -0.42], q: rx(0.2) }, left: [-0.26, 1.2, -0.4] } : { ...holding(0.12, 1.15, -0.4), lean: -0.18 }); }
      }
      // Somebody small, watching how it is done.
      const k = a < 0 ? 0 : smooth(3.6, 4.4, a);
      who("folk", C.x + 1.7, C.z + 1.2, facing(C.x + 1.7, C.z + 1.2, ex, ez), { scale: 0.72, hand: { p: [0.24, lerp(0.8, 1.32, k), lerp(-0.1, -0.46, k)], q: rx(-1.2 + 1.3 * k) } });
      who("tavi", C.x - 2.6, C.z + 1.6, facing(C.x - 2.6, C.z + 1.6, ex, ez), {});
    } else {
      const R = LAND.receiver, a = pr.lifted === undefined ? 0 : smooth(0, 1.1, st - pr.lifted);
      // Everything in line. It is very well done.
      for (let i = 0; i < 7; i++) { const x = -24 + i * 8; wire([x, 0, -199], [x, 130, -420], 0.12, "line7", { far: true }); if (Math.abs(x) < 26) who("dockhand", x, -156 + 0 * i, Math.PI, { stance: 0.3, ...holding(0.14, 1.1, -0.3) }); }
      put("homereceiver", QI, rel(R.x, 0, R.z - 1));
      put("cloth", qmul(ry(0.4), rx(-0.3 - 1.4 * a)), rel(R.x + 0.5 * a, 2.1 + 0.4 * a, R.z - 0.9 + 0.5 * a), 1.2), lamp(R.x, 2.6, R.z - 0.2, 1.1);
      who("tavi", R.x - 2.4, R.z + 1, facing(R.x - 2.4, R.z + 1, ex, ez), { nod: 0.15 });
    }
  }
}
const P0 = (v: SunView, o: Tools) => { void o; return v.y - 60; };
/** The road, drawn so far. */
const rodScale = (p: V3, k: number) => new Float32Array([k, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, p[0] - (1 - k), p[1], p[2], 1]);
type Tools = {
  items: Item[]; T: number; ex: number; ey: number; ez: number;
  rel: (x: number, y: number, z: number) => V3;
  put: (mesh: string, q: Q4, o: V3, s?: number, more?: Partial<Item>) => void;
  vast: (mesh: string, q: Q4, o: V3, s?: number, more?: Partial<Item>) => void;
  two: (mesh: string, q0: Q4, p0: V3, q1: Q4, p1: V3, more?: Partial<Item>) => void;
  lamp: (x: number, y: number, z: number, w: number) => void;
  who: (style: string, x: number, z: number, h: number, body?: Partial<Body>, y?: number) => void;
  wire: (a: V3, b: V3, thick: number, mesh?: string, more?: Partial<Item>) => void;
  glow: (x: number, y: number, z: number, s: number, col: V3, a: number) => void;
  mist: (x: number, y: number, z: number, vx: number, vy: number, vz: number, s: number, a: number, life?: number, col?: V3) => void;
  n: (rate: number) => number;
};
const FOLKS = ["tavi", "maro", "teacher", "medic", "dockhand", "folk", "folk2", "ren:bare", "blade1:bare", "blade2:bare", "blade3:bare"].map((p) => "person:" + p);
export const AFTER_WANT: Record<string, string[]> = {
  r_market: ["place:market", "scrap", "slip", "handmark", "roller", "shadeframe", "watercart", "wellgate", "publicweight", "stampblock", "plateseven", "brasswheel", "courier", "courierlit", "line7", "stripe", "shirt:0", ...FOLKS],
  r_return: ["place:dock", "veyraball", "courier", "courierlit", "shedjaw", "shedframe", "repairstrip", "orderplate", "needles", "heronship", "seven", "line7", "stripe", ...FOLKS],
  r_line: [
    "swing", "swingframe", "starpane", "fleetchart", "latchpost", "valley", "groundwinch", "berth", "maptable", "maproad", "vetostamp", "lasthouse", "needles", "seven", "lift", "basin", "orris:2", "stampcase", "homereceiver", "cloth", ...FOLKS],
};

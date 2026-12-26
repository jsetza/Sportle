/**
 * SUNBOUND, Reenacted: what moves in the missions only the second campaign has. Everything is
 * worked out from the server's numbers and the clock of the picture on the screen, so it looks
 * the same to every friend, in a replay, and after a skipped picture. No rules here.
 */
import { add, clamp, lerp, qmul, qrot, smooth, sub, type Q4, type SunView, type V3 } from "../shared/sunbound.ts";
import { CITY, HERON, PIER, SHIPS, cageFall, hang, jawAt, landAt, since, strain, stricken } from "../shared/sunboundorris.ts";
import { standOf } from "../shared/sunboundworld.ts";
import type { PlaceCtx } from "./sunboundplacesview.ts";
import type { Frame, Item, Look } from "./sunboundgfx.ts";
import { LIFT, VANES } from "./sunboundorrismesh.ts";
import { ARCHIVE_WANT, ArchiveView, archiveDark, archiveShot } from "./sunboundarchive.ts";
import { AFTER_WANT, AfterView, afterDark, afterShot, afterSky, grounded } from "./sunboundafter.ts";
import { QUAY_WANT, QuayView, quayShot, quaySky, sinkOf } from "./sunboundquay.ts";
import { matrix, rx, ry, rz, single, type Body } from "./sunboundpose.ts";

const QI: Q4 = [0, 0, 0, 1];
export type OrrisCtx = Omit<PlaceCtx, "person"> & { person: (style: string, x: number, y: number, z: number, h: number, body?: Partial<Body>) => void };
/** A camera for a moment of a picture: in the place's own numbers. `own`: how much of the player's own eyes is in it. */
export type OrrisShot = { eye: V3; at: V3; fov: number; roll?: number; own?: number };

const mix = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const facing = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, -(tz - z));
/** A rod from one place to another out of a model one long and one thick. */
function rod(a: V3, b: V3, thick: number): Float32Array {
  const d = sub(b, a),
    l = Math.hypot(...d) || 1,
    y: V3 = [d[0] / l, d[1] / l, d[2] / l],
    s: V3 = Math.abs(y[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0],
    c: V3 = [y[1] * s[2] - y[2] * s[1], y[2] * s[0] - y[0] * s[2], y[0] * s[1] - y[1] * s[0]],
    n = Math.hypot(...c) || 1,
    x: V3 = [c[0] / n, c[1] / n, c[2] / n],
    z: V3 = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  return new Float32Array([x[0] * thick, x[1] * thick, x[2] * thick, 0, d[0], d[1], d[2], 0, z[0] * thick, z[1] * thick, z[2] * thick, 0, a[0], a[1], a[2], 1]);
}

export class OrrisView {
  /** Where the player's own hand is asked to be, in the world, and the way what it holds points. */
  grip: { at: V3; axis: V3; w: number } | null = null;
  private lampsNow: number[] = [];
  get lamps() { return this.lampsNow; }
  /** How far the place has gone up past the player, in a lift (m). */
  sink = 0;
  private quay = new QuayView();
  private archive = new ArchiveView();
  private after = new AfterView();
  /** The one of Reenacted's pictures that is on, and how far in (s). */
  private cue = "";
  private r = 0;
  /** Said by the scene before anything else is asked for. */
  begin(v: SunView, r: number | null) {
    this.cue = v.mission.startsWith("r_") && r !== null && v.reveal ? v.reveal.id : "";
    this.r = r ?? 0;
    this.grip = null;
    this.sink = sinkOf(v);
  }
  private static P(v: SunView) { return standOf(v.mission)!; }
  /** The camera of the picture that is on, if it is one of these. */
  shot(v: SunView, calm: boolean): OrrisShot | null {
    const r = this.r,
      k = (a: number, b: number) => (calm ? (r < (a + b) / 2 ? 0 : 1) : smooth(a, b, r));
    if (this.cue === "r_lift.open") {
      const boot: V3 = [16.4, PIER.y, 2.5];
      if (r < 4) return { eye: [13.6 + 0.05 * r, PIER.y + 0.09, 2.2 + 0.06 * r], at: [40, PIER.y + 1.4, 0.4], fov: 46 };
      if (r < 6.3) return { eye: mix([14.2, PIER.y + 0.1, 2.35], [14.0, PIER.y + 1.05, 2.0], k(4.7, 6)), at: mix([boot[0] + 2, PIER.y + 0.35, 2.5], [boot[0], PIER.y + 1.32, 2.5], k(4.5, 5.8)), fov: 46 };
      if (r < 8) return { eye: [15.4, PIER.y + 1.5, 6.6], at: mix([7.4, PIER.y + 0.4, 0.4], [5.2, PIER.y + 3.4, 0.2], k(6.6, 8)), fov: 52 };
      const up = SHIPS[6];
      // Straight up the line, until the hull fills the hole in the cloud; then back for the cage.
      if (r < 10.05) return { eye: [HERON.cable.x + 2.4, PIER.y + 9 + 5 * (r - 8), HERON.cable.z + 1.8], at: [up.x, up.y, up.z + 4], fov: lerp(36, 29, clamp((r - 8) / 2, 0, 1)), roll: 0.5 };
      if (r < 11) return { eye: [12.4, PIER.y + 1.1, 6.6], at: [HERON.cable.x - 0.4, PIER.y + 5.2, HERON.cable.z], fov: 50 };
      const own = calm ? (r > 13.3 ? 1 : 0) : smooth(13, 13.9, r);
      if (r < 12.3) return { eye: [0.35, 1.42, -1.55], at: mix([1.75, 1.34, 1.1], [1.95, 1.3, 1.1], k(11, 12.2)), fov: 46, roll: calm ? 0 : 0.05 * Math.exp(-(r - 11) * 3) * Math.sin((r - 11) * 21) };
      return { eye: [1.05, 1.64, 1.7], at: mix([2.2, 1.28, 1.15], [3.4, 1.5, 1.15], k(12.9, 13.9)), fov: 50, own };
    }
    if (this.cue === "r_lift.survey") {
      if (r < 5) {
        const s = SHIPS[6], u = calm ? 0.42 : smooth(0, 5.4, r) * 1.02, y = lerp(6, 398, u), on = this.cable(y);
        // Fore and aft of the line, so the well is long in the picture and the pulley goes by one side of it.
        const aft = qrot(ry(-s.h), [3.5, 0, 19]), k = smooth(60, 280, y), level = smooth(344, 392, y);
        const out = qrot(ry(-s.h), [0, -10, -160]);
        return { eye: add(on, [lerp(5, aft[0], k), 0, lerp(5, aft[2], k)]), at: mix([lerp(on[0], s.x, k), Math.max(y + 24, s.y + 8), lerp(on[2], s.z, k)], [s.x + out[0], y - 16, s.z + out[2]], level), fov: 60, roll: 0 };
      }
      if (r < 10) return { eye: mix([980, 1240, 1160], [860, 1120, 1020], k(5, 10)), at: [-10, 120, -40], fov: 47 };
      if (r < 16) return { eye: [0, 4000, 0], at: [0, 4000, -10], fov: 50 };
      const own = calm ? (r > 21.4 ? 1 : 0) : smooth(20.9, 21.9, r);
      return { eye: mix([0.18, 1.6, -2.85], [0.7, 1.64, -1.75], k(19.4, 21.6)), at: mix([0.12, 1.66, -4.1], [0.7, 1.6, -9], k(18.4, 20)), fov: lerp(46, 58, k(19, 21.5)), own };
    }
    return quayShot(this.cue, r, calm) ?? archiveShot(this.cue, r, calm) ?? afterShot(this.cue, r, calm);
  }
  /** The seventh cable at a height: from the pier's edge up through the middle of the seventh ship. */
  private cable(y: number): V3 {
    const s = SHIPS[6], k = y / s.y;
    return [lerp(HERON.cable.x, s.x, k), y, lerp(HERON.cable.z, s.z, k)];
  }
  /** How dark the picture is over and above the game's own fade. */
  dark() {
    if (this.cue === "r_lift.open") return 1 - smooth(0, 1.6, this.r);
    if (this.cue === "r_lift.survey") return Math.max(smooth(9.75, 10, this.r) * (1 - smooth(10, 10.5, this.r)) * 0.8, smooth(15.7, 16, this.r) * (1 - smooth(16, 16.3, this.r)));
    return archiveDark(this.cue, this.r) || afterDark(this.cue, this.r);
  }
  /** Seconds of the stage as it is shown: held while a picture is on. */
  private clock(v: SunView) { return this.cue ? 0 : v.st; }
  /** Light, cloud, water and the planet. Changes `look`. */
  sky(v: SunView, look: Look, eye: V3, t: number, low: boolean): Partial<Frame> {
    if (!v.mission.startsWith("r_")) return {};
    const f = this.over(v, look, eye, t, low);
    f.floor = v.y - eye[1];
    if (f.pool && f.pool.lit === undefined) f.pool.lit = v.mission === "r_witness" ? 1 : 0.6;
    // Weather over the open places. Where there is a sheet to be seen overhead, it is that sheet's own shadow.
    const top = f.clouds?.layers[0];
    if (top && top[0] > 0 && !f.orbit) f.veil = { at: [top[0], top[1], 0.55, top[3]], go: f.clouds!.go, gap: f.clouds!.gap };
    else if (["r_quay", "r_market", "r_line"].includes(v.mission) && !f.orbit) f.veil = { at: [420, 0.5, v.mission === "r_market" ? 0.3 : 0.5, 11], go: [t * 13, t * 5], gap: [1e5, 1e5, 1, 1] };
    return f;
  }
  private over(v: SunView, look: Look, eye: V3, t: number, low: boolean): Partial<Frame> {
    if (v.mission === "r_quay") return quaySky(v, OrrisView.P(v), look, eye, t, low);
    if (v.mission === "r_witness") return this.archive.sky(v, OrrisView.P(v), look, eye, t, low, this.cue, this.r);
    if (v.mission === "r_line" && !grounded(v)) return { ...quaySky(v, OrrisView.P(v), look, eye, t, low), ...afterSky(v, OrrisView.P(v), look, eye, t, low, this.cue, this.r) };
    if (AFTER_WANT[v.mission]) return afterSky(v, OrrisView.P(v), look, eye, t, low, this.cue, this.r);
    if (v.mission !== "r_lift") return {};
    const P = OrrisView.P(v),
      y = eye[1] - P.gy,
      over = smooth(190, 270, y),
      way = this.way(v),
      st = this.clock(v);
    // Under the sheet it is still before dawn; over it the first sun has the hulls already.
    const dim = lerp(0.3, 1, over), cold: V3 = [0.62, 0.74, 1];
    look.sunA = [0.78, 0.33, -0.53];
    look.sunB = [0.93, 0.12, 0.35];
    const l = Math.hypot(...look.sunA);
    look.sunA = [look.sunA[0] / l, look.sunA[1] / l, look.sunA[2] / l];
    for (let i = 0; i < 3; i++) {
      look.colA[i] *= lerp(0.42, 1.05, over);
      look.colB[i] *= lerp(0.3, 1, over);
      look.ambSky[i] *= lerp(0.5 * cold[i], 0.95, over);
      look.ambGround[i] *= lerp(0.55 * cold[i], 0.8, over);
      look.zenith[i] *= lerp(0.3 * cold[i], 0.7, over);
      look.horizon[i] *= lerp(0.46 * lerp(cold[i], 1, 0.4), 0.9, over);
    }
    look.haze *= lerp(2.6, 1.1, over);
    look.stars = 0;
    void dim;
    const open = this.cue === "r_lift.open" ? this.r : 99,
      up = this.cue === "r_lift.survey" && this.r < 10;
    // The first second is only its lamps.
    look.exposure *= open < 4 ? lerp(0.32, 1, smooth(0.8, 3.6, open)) : 1;
    const wakes = new Float32Array(SHIPS.length * 4);
    SHIPS.forEach((s, i) => {
      const d = Math.hypot(s.x - CITY.x, s.z - CITY.z), ox = i === 6 ? 0 : (s.x - CITY.x) / d, oz = i === 6 ? 1 : (s.z - CITY.z) / d;
      wakes.set([P.x + s.x - eye[0], P.z + s.z - eye[2], ox, oz], i * 4);
    });
    const at = this.cable(230),
      // A cloud goes right over the glass on the second pull, and everything outside is gone for a breath.
      wave = v.props.wave === 1 && v.stage === "trim" ? st - (v.props.waveAt ?? 1e9) : -1,
      white = wave > 0 ? smooth(0.2, 1.6, wave) * (1 - smooth(3.4, 6, wave)) : 0;
    if (white > 0 && !up) look.haze = lerp(look.haze, 0.09, white ** 2), (look.horizon = mix(look.horizon, [0.4, 0.42, 0.46], white));
    const drift = t * 9 + way * 900;
    const layers: [number, number, number, number][] = [[232 - y, 0.6, 1, 1]];
    if (up || y > 200) layers.push([252 - y, 0.52, 0.7, 2], [212 - y, 0.56, 0.8, 1.02]);
    else layers.push([-170 - y, lerp(0.64, 0.42, way), 0.9, 3], [-150 - y, lerp(0.5, 0.3, way), 0.7, 3.02]);
    const f: Partial<Frame> = {
      clouds: { layers: low ? layers.slice(0, 2) : layers, go: [drift, -drift * 0.4], wakes, gap: up ? [P.x - eye[0] + 40, P.z - eye[2] + 60, 250, 90] : [P.x + at[0] - eye[0], P.z + at[2] - eye[2], 105, 40] },
    };
    if (open < 8.2) {
      const p = PIER.pool, rings: number[] = [];
      for (const [x, z, when] of [[16.2, 2.45, 4.18], [16.75, 2.62, 4.62], [18.4, 3.6, 2.6], [15.2, 1.5, 6.1]] as const) if (open > when) rings.push(P.x + x - eye[0], P.z + z - eye[2], open - when);
      f.pool = { box: [P.x + p.x - p.hw - eye[0], P.x + p.x + p.hw - eye[0], P.z + p.z - p.hd - eye[2], P.z + p.z + p.hd - eye[2]], y: P.gy + PIER.y + 0.02 - eye[1], rings: new Float32Array(rings), tint: [0.05, 0.055, 0.06], depth: 0.96, shake: smooth(1.6, 2.2, open) };
    }
    // Her finger's drawing on the glass, and the side of her hand taking a piece of it away.
    if (this.cue === "r_lift.survey" && this.r >= 16) f.breath = { at: [P.x + 0.02 - eye[0], P.gy + 1.68 - eye[1], P.z - 3.98 - eye[2]], hw: 0.92, hh: 0.7, wipe: smooth(17.9, 19, this.r), left: 1 - smooth(20.2, 21.9, this.r) };
    if (this.cue === "r_lift.survey" && this.r >= 10 && this.r < 16) f.orbit = { k: smooth(0, 4.4, this.r - 10), t: this.r }, (f.clouds = undefined);
    return f;
  }
  private way(v: SunView) { return this.cue === "r_lift.open" ? 0 : (v.props.way ?? 0); }
  private hidden() { return this.cue === "r_lift.survey" && this.r >= 10 && this.r < 16; }

  items(items: Item[], c: OrrisCtx, v: SunView) {
    this.lampsNow = [];
    if (v.mission === "r_lift" && !this.hidden()) this.aloft(items, c, v);
    if (v.mission === "r_quay") this.quay.draw(items, c, v, OrrisView.P(v), this.cue, this.r, this.lampsNow);
    if (v.mission === "r_line" && !grounded(v)) this.quay.draw(items, c, v, OrrisView.P(v), this.cue, this.r, this.lampsNow);
    if (AFTER_WANT[v.mission]) this.after.draw(items, c, v, OrrisView.P(v), this.cue, this.r, this.lampsNow);
    if (v.mission === "r_witness") this.grip = this.archive.draw(items, c, v, OrrisView.P(v), this.cue, this.r, this.lampsNow);
  }
  // ——— Seven Above Us ———
  private aloft(items: Item[], c: OrrisCtx, v: SunView) {
    const P = OrrisView.P(v), T = c.t, st = this.clock(v), pr = v.props, stage = v.stage,
      open = this.cue === "r_lift.open" ? this.r : -1,
      survey = this.cue === "r_lift.survey" ? this.r : -1,
      inside = Math.hypot(c.eye[0] - P.x, c.eye[1] - P.gy, c.eye[2] - P.z) < 15 && Math.abs(c.eye[0] - P.x) < 3,
      rel = (x: number, y: number, z: number): V3 => [P.x + x - c.eye[0], P.gy + y - c.eye[1], P.z + z - c.eye[2]],
      put = (mesh: string, q: Q4, o: V3, s = 1, more: Partial<Item> = {}) => void items.push({ mesh: c.mesh(mesh), bones: single(q, o, s), ...more }),
      two = (mesh: string, q0: Q4, p0: V3, q1: Q4, p1: V3, more: Partial<Item> = {}) => {
        const m = new Float32Array(32);
        matrix(m, 0, q0, p0);
        matrix(m, 1, q1, p1);
        items.push({ mesh: c.mesh(mesh), bones: m, ...more });
      },
      lamp = (x: number, y: number, z: number, w: number) => this.lampsNow.push(...rel(x, y, z), w),
      spark = (x: number, y: number, z: number, n: number, s = 1) => {
        for (let i = 0; i < c.dt * n * (c.low ? 0.4 : 1); i++) c.puff({ x: P.x + x, y: P.gy + y, z: P.z + z, vx: (Math.random() - 0.7) * 4 * s, vy: Math.random() * 3 * s, vz: (Math.random() - 0.5) * 4 * s, life: 0.3 + Math.random() * 0.5, s0: 0.018 * s, s1: 0.01, r: 2.4, g: 1.1, b: 0.3, a: -1, drag: 0.5, fall: 9, stretch: 0.03 });
      },
      mist = (x: number, y: number, z: number, vx: number, vy: number, vz: number, s: number, a: number, life = 1.6) => c.puff({ x: P.x + x, y: P.gy + y, z: P.z + z, vx, vy, vz, life, s0: s, s1: s * 2.4, r: 0.8, g: 0.84, b: 0.9, a, drag: 0.4 });
    const own = v.phase === "play" ? this.yawOf(v) : 0;
    void own;

    // ——— aboard ———
    const brake = open >= 0 ? -1 : stage === "brake" ? since(pr, "brake", st) : 999,
      chatter = stage === "brake" && brake < 0 && open < 0 ? Math.exp(-((st % 1.1) * 5)) * Math.sin(st * 90) * 0.05 : open > 11 ? 0.03 * Math.sin(T * 80) : 0,
      pull = brake < 0 ? 0 : brake > 900 ? 1 : Math.min(1, smooth(0, 0.22, brake) + 0.12 * Math.sin(brake * 26) * Math.exp(-brake * 7) * (brake > 0.2 ? 1 : 0)),
      lean = (-16 + 32 * pull) * (Math.PI / 180) + chatter,
      hq = rz(-lean), foot: V3 = [HERON.brake.x, HERON.brake.y - 0.02, HERON.brake.z];
    two("heronbrake", QI, rel(...foot), hq, rel(...foot));
    const knob = add(foot, qrot(hq, [0, 0.27, 0]));
    // The player's own wrist follows the handle through.
    const holding = open > 0 ? smooth(12.4, 12.9, open) : stage === "brake" ? (brake < 0 ? 0 : 1 - smooth(1.5, 2.3, brake)) : 0;
    if (holding > 0.01) this.grip = { at: [P.x + knob[0], P.gy + knob[1], P.z + knob[2]], axis: qrot(hq, [0, 1, 0]), w: holding };
    const mk = clamp(pr.mark ?? 0, -1.1, 1.1), pl = clamp(pr.pull ?? 0, -1.1, 1.1), jig = 0.004 * Math.sin(T * 33);
    two("needles", QI, rel(1.62 + pl * 0.22 + jig, 1.34, -3.06), QI, rel(1.62 + mk * 0.22, 1.34, -3.06), { glow: stage === "trim" ? 1 : 0.4 });
    HERON.wraps.forEach((w, i) => {
      const age = stage === "berth" ? 99 : c.age(w.id), e = age < 0 ? 0 : Math.min(1, age / 0.5) ** 2;
      if (age > 3) return;
      const o = rel(w.x, 1.36, w.z), shake: V3 = [0, 0.004 * Math.sin(T * 40 + i), 0];
      if (i) two("wrap:1", rx(-1.1 * e), add(add(o, shake), [0, -0.3 * e, 0.2 * e]), rx(1.1 * e), add(add(o, shake), [0, -0.3 * e, -0.2 * e]));
      else two("wrap:0", rz(-0.7 * e), add(add(o, shake), [0.2 * e, 0.15 * e, 0]), rz(0.8 * e), add(add(o, shake), [0.25 * e, -0.5 * e, 0]));
    });
    put("whiteline", QI, rel(2.4, 0, 9.35));
    const freed = [since(pr, "free1", st), since(pr, "free2", st)].map((a, i) => (stage === "berth" ? 99 : (pr.freed ?? 0) > i ? a : -1));
    freed.forEach((a, i) => {
      if (a > 3) return;
      const e = a < 0 ? 0 : a;
      put("fairing", qmul(rz(-1.8 * e * e - 0.02 * Math.sin(T * 21 + i)), rx(0.7 * e)), rel(2.86 + 5 * e * e, 1.36 - 5 * e * e, 8.75 + i * 1.3 + e * 2.4));
      if (a > 0 && a < 2.6) for (let j = 0; j < c.dt * 40; j++) mist(3.2, 0.7 + Math.random() * 1.4, 8.6 + i * 1.3 + Math.random(), -3.4 - Math.random() * 2, -0.2, (Math.random() - 0.5), 0.12, 0.28, 0.8);
    });
    if (freed[1] >= 0) put("bolt", ry(0.4), rel(2.5, 0.475, 9.4 + 0.55 * Math.sin(T * 1.1) * Math.exp(-0.02 * freed[1])));
    const latched = pr.latched === undefined ? -1 : st - pr.latched;
    two("fork", QI, rel(0, 0, 0), rx(-1.35 * (stage === "berth" && latched >= 0 ? 1 - smooth(0, 0.18, latched) : 1)), rel(6.35, 0.86, 8.96));
    lamp(-1.2, 2.3, 0.4, 1.1), lamp(0.9, 2.3, 8.6, 1.2);

    // Eska: at the brake with her hand on yours, then flying.
    const boom = since(pr, "vane", st), duck = stage === "trim" && boom > 1.55 && boom < 900 ? smooth(1.55, 1.75, boom) * (1 - smooth(2.3, 3, boom)) : 0;
    const by = open >= 11 ? 1 : stage === "brake" && open < 0 ? (brake < 0 ? 1 : 1 - smooth(1.2, 3, brake)) : 0;
    if (inside || open > 10.9) {
      const tap = pr.tapAt === undefined ? 0 : Math.max(0, 1 - Math.abs(st - pr.tapAt - 0.25) * 4), lurch = open > 11 ? Math.exp(-(open - 11) * 2.4) : 0;
      if (by > 0.4) {
        const ex = 1.66 - 0.35 * lurch, ez = 0.62 - 0.35 * lurch, h = facing(ex, ez, HERON.brake.x, HERON.brake.z) + 0.25, d = qrot(ry(h), sub([HERON.brake.x - 0.02, 1.36 + 0.06 * tap, HERON.brake.z - 0.03], [ex, 0, ez]));
        c.person("eska", P.x + ex, P.gy, P.z + ez, h, { left: d, lean: 0.12 + 0.3 * lurch, crouch: 0.05 + 0.1 * lurch, nod: 0.2, turn: open > 12.8 ? -0.6 : 0.15, stance: 0.6 });
      } else c.person("eska", P.x + HERON.eska.x, P.gy - 0.02, P.z + HERON.eska.z - 0.05, 0, { sit: 0.95, lean: 0.12 + 0.35 * duck, nod: 0.06 + 0.7 * duck, turn: 0.08 * Math.sin(T * 0.6) + (stage === "berth" ? 0.5 : 0), hand: { p: [0.24, 1.1, -0.72], q: rx(-0.3) }, left: [-0.24, 1.1, -0.74] });
    }
    // From outside she is a whole ship; from inside only what is around you.
    if (!inside && open < 11 && survey < 5) put("heronship", QI, rel(0, 0, 0));

    // ——— the pier, the cage and who is there ———
    const h = hang(stage, { ...pr, ...(open >= 0 ? {} : {}) }, st), cityQ = qmul(rz(h.roll), rx(h.dip)),
      city = (x: number, y: number, z: number): V3 => { const q = qrot(cityQ, [x - HERON.cable.x, y, z]); return rel(HERON.cable.x + q[0], q[1] + h.lift * 0, q[2]); };
    const towing = stage === "trim" || survey >= 0;
    if (!towing || survey >= 0 && survey < 5) {
      put("pier", QI, rel(0, 0, 0));
      lamp(14, PIER.y + 3.2, PIER.z0 + 0.6, 3);
    }
    const fell = open >= 0 ? (open < 10.15 ? 4.7 - 0.02 * open : open < 10.24 ? lerp(4.5, 3.6, (open - 10.15) / 0.09) : 3.6 + 0.12 * Math.exp(-(open - 10.24) * 4) * Math.cos((open - 10.24) * 18)) : stage !== "brake" ? 1.05 : brake < 0 ? cageFall(st) : lerp(pr.cage ?? cageFall(st - brake), 1.05, smooth(0, 3, brake)),
      cy = PIER.y + fell, swing = 0.02 * Math.sin(T * 0.9) * (brake < 0 ? 1.6 : 0.5);
    const top = this.cable(SHIPS[6].y - 8), slack = open >= 6.2 && open < 8 ? 1 : 0;
    if (!(towing && survey < 0)) {
      if (slack) {
        // Slack: it lies over the deck's edge and saws at it.
        const saw = 0.25 * Math.sin(T * 5), a: V3 = [5.42, PIER.y + 0.03, 0.8 + saw], d: V3 = [9.6, PIER.y + 0.05, 2 + saw * 0.4];
        items.push({ mesh: c.mesh("line7"), bones: rod(rel(...a), rel(top[0] - 34, top[1], top[2]), 0.055) }, { mesh: c.mesh("line7"), bones: rod(rel(...d), rel(...a), 0.055) }, { mesh: c.mesh("line7"), bones: rod(rel(...a), rel(1.5, PIER.y - 30, -3), 0.055) });
        spark(a[0], a[1], a[2], 170, 1.3);
        lamp(a[0], a[1] + 0.3, a[2], 3 + 2 * Math.random());
      } else items.push({ mesh: c.mesh("line7"), bones: rod(rel(HERON.cable.x, cy + 3.4, HERON.cable.z), rel(...top), 0.075), far: true });
      if (brake > 0.3 && brake < 3.4) {
        const s = (brake - 0.3) * 46, a = this.cable(cy + 3.6 + s), d = this.cable(cy + 3.6 + s + 9 + s * 0.3);
        items.push({ mesh: c.mesh("stripe"), bones: rod(rel(...a), rel(...d), 0.09), glow: 1.4 });
      }
      two("cage", qmul(rz(swing), QI), rel(HERON.cable.x, cy, HERON.cable.z), qmul(rz(swing), QI), rel(HERON.cable.x, cy, HERON.cable.z), { glow: 1 });
      lamp(HERON.cable.x - 0.7, cy + 1.9, HERON.cable.z, 2.4);
      // Somebody's palm on the inside of the glass, and then not.
      const press = brake < 0 ? (open >= 0 ? 1 : 0.6) : brake < 10.2 ? 1 : 1 - smooth(10.2, 11.2, brake);
      c.person("folk", P.x + 8.25, P.gy + cy + 0.06, P.z + 3.35, -Math.PI / 2, { hand: { p: [-0.14, lerp(1.0, 1.52, press), lerp(-0.2, -0.62, press)], q: rx(-1.2) }, nod: 0.1, turn: brake > 3 ? -0.3 : 0.2 });
    }
    // Tavi, Maro and two of the deck crew, wherever the pier can be seen from.
    if (!towing || survey >= 0 && survey < 1.5) {
      const palm = smooth(1.9, 2.9, brake) * (brake > 900 ? 0 : 1) * (1 - smooth(11.4, 12.4, brake)), calmly = latched > 5.5 ? smooth(5.5, 6.5, latched) : 0;
      if (open >= 0 && open < 11) {
        if (open > 4) {
          const step = smooth(4, 4.35, open);
          c.person("tavi", P.x + lerp(17.3, 16.4, step), P.gy + PIER.y, P.z + 2.5, -Math.PI / 2, open < 6.3 ? { phase: 1.2 + step * 2, pace: 1 - step, hand: { p: [0.05, 1.28 + 0.03 * Math.sin(open * 9), -0.17], q: rx(-1.2) }, left: [-0.1, 1.2, -0.2], nod: 0.25 * (1 - smooth(5.6, 6.2, open)) } : { nod: -0.5, turn: -0.4 });
        }
        c.person("dockhand", P.x + 21, P.gy + PIER.y, P.z + 6.6, 2.6, { nod: -0.3 });
      } else {
        const tx = stage === "berth" ? lerp(10.9, 11.5, calmly) : 6.7, tz = stage === "berth" ? 6.3 : 2.35, th = stage === "berth" ? lerp(-Math.PI / 2 - 0.2, 0.3, calmly) : facing(6.7, 2.35, 7.9, 3.3),
          wave = stage === "berth" && latched < 0 ? 1 : 0;
        c.person("tavi", P.x + tx, P.gy + PIER.y, P.z + tz, th, { ...(palm > 0.02 ? { hand: { p: [0.12, lerp(1, 1.62, palm), lerp(-0.2, -0.66, palm)], q: rx(-1.2) } } : wave ? { hand: { p: [0.42, 1.5 + 0.2 * Math.sin(T * 3.2), -0.3], q: rx(-0.5) }, left: [-0.4, 1.35 + 0.15 * Math.sin(T * 3.2), -0.34] } : calmly ? { hand: { p: [0.12, 1.06, -0.42], q: rx(-1.2) } } : {}), turn: brake > 6 && brake < 11 ? 1 : 0, nod: palm > 0 ? -0.15 : 0.05 });
      }
      const mx = 11.6, mz = 5.1, let2 = latched > 6.4;
      if (open < 0 || open > 6.3) c.person("maro", P.x + mx, P.gy + PIER.y, P.z + mz, -Math.PI / 2, { hand: { p: let2 ? [0.26, 0.86, -0.1] : [0.2, 1.02, -0.5], q: rx(-1.2) }, left: let2 ? [-0.24, 0.9, -0.2] : [-0.2, 1.02, -0.5], crouch: let2 ? 0 : 0.1, lean: let2 ? 0 : 0.14, nod: brake < 0 ? -0.4 : let2 ? 0.3 : 0 });
    }

    // ——— the city, hanging ———
    const far = survey >= 5 && survey < 10;
    const cq = (a: number): Q4 => qmul(cityQ, ry(-a));
    for (let i = 0; i < 6; i++) {
      const a = 0.3 + (i * Math.PI) / 3;
      items.push({ mesh: c.mesh("orris:" + (i % 3)), bones: single(cq(a), city(CITY.x, PIER.y, CITY.z), 1), far: true, glow: far ? 1.5 : 1, shadow: i % 3 === 0 ? undefined : undefined });
    }
    put("basin", cityQ, city(CITY.x, PIER.y, CITY.z), 1, { far: true });

    // ——— the seven, and the lines they hold ———
    const lost = stage === "trim" ? since(pr, "vane", st) : pr.vane ? 999 : -1, taking = stage === "brake" ? strain(brake > 0 ? brake - 0.3 : -1) : strain(99),
      cut = stricken(stage === "trim" ? lost : lost > 0 ? 20 : -1);
    SHIPS.forEach((s, i) => {
      const me = i === 6, beside = i === 2 ? taking.beside : 0,
        y = s.y + 2.2 * Math.sin(T * 0.13 + i * 1.9) - (me ? 5 * taking.settle + cut.drop : 3 * beside),
        q = qmul(ry(-s.h), qmul(rx((me ? cut.dip : 0) + 0.012 * Math.sin(T * 0.21 + i)), rz((me ? cut.roll : 0) + 0.014 * Math.sin(T * 0.17 + i * 2)))),
        o = rel(s.x, y, s.z), m = new Float32Array(160);
      matrix(m, 0, q, o);
      for (const [vz, side, bone] of VANES) {
        const k = bone > 4 ? taking.outer : taking.inner,
          a = me || stage !== "brake" ? lerp(0.12, 1.35, me ? k : 1) : 1.35;
        matrix(m, bone, qmul(q, rz(side * -a)), add(o, qrot(q, [side * 11.2, 3.4, vz])));
      }
      matrix(m, 9, qmul(q, rx(me ? taking.winch + T * 0 : 0)), add(o, qrot(q, LIFT.pulley)));
      items.push({ mesh: c.mesh(me ? "seven" : "lift"), bones: m, far: true });
      for (const [px, py, pz, dq, ds] of [[-19.5, -13.6, 30, rx(Math.PI / 2), 7], [27.3, 1, -34, ry(Math.PI / 2), 7.5], [-27.3, 1, -34, ry(-Math.PI / 2), 7.5]] as const)
        items.push({ mesh: c.mesh("digit:" + (i + 1)), bones: single(qmul(q, dq), add(o, qrot(q, [px, py, pz])), ds), shadow: false });
      for (const e of [-1, 1]) if (survey >= 4 && survey < 10) for (let j = 0; j < 1; j++) if (Math.random() < c.dt * 9) c.puff({ x: P.x + s.x, y: P.gy + 236, z: P.z + s.z, vx: 0, vy: 4, vz: 0, life: 3, s0: 18, s1: 46, r: 0.7, g: 0.68, b: 0.7, a: 0.07 * (e + 1), drag: 0 });
      if (me) [0, 1, 2].forEach((j) => {
        // Three kitchens go dark, one after another.
        const lit = open < 0 ? (brake > 2.6 + j * 0.5 ? 1 : 0.03) : open > 8.7 + j * 0.45 ? 0.03 : 1;
        put("kitchen", q, add(o, qrot(q, [19.5, -13.7, -16 + j * 6.5])), 1.5, { glow: lit, shadow: false });
      });
      else {
        const f0 = qrot(cityQ, [s.x - HERON.cable.x, 41 + 26, s.z]), foot: V3 = [HERON.cable.x + f0[0], f0[1] - 1, f0[2]];
        items.push({ mesh: c.mesh("line7"), bones: rod(rel(...foot), add(o, qrot(q, [0, -14, 0])), 0.5), far: true, shadow: false });
      }
    });
    if (far) {
      put("heronship", ry(0.5), rel(30, 60, 50), 1.6, { glow: 3 });
      c.puff({ x: P.x + 30, y: P.gy + 66, z: P.z + 50, life: c.dt * 1.6, s0: 20, s1: 20, r: 1.4, g: 1.3, b: 1.15, a: -0.35, drag: 0 });
    }

    // ——— the land, and what goes by ———
    const L = landAt(this.way(v)), rollIn = survey >= 16 ? 0.16 * (1 - smooth(19.4, 21.2, survey)) : 0;
    if (!far) put("plateau", qmul(rz(rollIn), ry(0.4)), rel(L.x + 300, L.y - 60, L.z - 3400 * (1 - smooth(0.6, 1, this.way(v))) - 900), 1, { far: false, shadow: false });
    if (survey >= 18) put("cradle", qmul(rz(rollIn), ry(0.5)), rel(lerp(-16, -46, smooth(18.4, 21.6, survey)), lerp(-6, 2, smooth(18.4, 21.6, survey)), lerp(-150, 12, smooth(18.4, 21.8, survey))));
    if (stage === "trim" && !this.cue) this.passing(c, v, { P, st, put, lamp, mist, rel, T, items });
    if (stage === "fork" && freed[1] >= 0 && freed[1] < 3.2) {
      const e = freed[1] - 0.9;
      if (e > 0) put("loosevane", qmul(rz(0.3 + e * 0.5), qmul(ry(0.2), rx(e * 0.4))), rel(12.4 - e * 0.7, 15 - 9 * e - 5 * e * e, 8.6 + e * 1.4)), spark(11, 14 - 9 * e - 5 * e * e, 9, 40, 2);
    }
    if (stage === "berth") this.meeting(c, v, latched, { P, st, put, lamp, mist, rel, T, items });
    // Cloud going by whatever is open.
    if (inside && Math.random() < c.dt * (c.low ? 0.8 : 2.4) && !open) mist(9 + Math.random() * 20, -3 + Math.random() * 8, -34, 0, 0, 13, 1.4, 0.05, 5);
  }
  private yawOf(v: SunView) { return v.yaw; }
  /** The three disturbances, as they are seen from the glass. */
  private passing(c: OrrisCtx, v: SunView, o: Tools) {
    const { P, st, put, lamp, mist, rel, T } = o, pr = v.props, wave = pr.wave ?? 0, t = st - (pr.waveAt ?? 1e9);
    if (wave === 0 && t > 0) for (let i = 0; i < c.dt * 46 * (1 - smooth(4, 9, t)); i++) mist(-16, -2 + Math.random() * 7, -5 - Math.random() * 16, 24 + Math.random() * 8, 0.4, 2, 0.3, 0.09, 1.3);
    // The neighbour goes over: first its shadow, then the whole underside of it.
    if (wave === 1 && t > -1 && t < 12) {
      const z = lerp(-420, 260, smooth(-1, 12, t));
      const m = new Float32Array(160), q = ry(0.35), at = rel(30 + z * 0.08, 84, z);
      matrix(m, 0, q, at);
      for (const [vz, s, bone] of VANES) matrix(m, bone, qmul(q, rz(s * -1.35)), add(at, qrot(q, [s * 11.2, 3.4, vz])));
      matrix(m, 9, qmul(q, rx(T)), add(at, qrot(q, LIFT.pulley)));
      o.items.push({ mesh: c.mesh("lift"), bones: m }, { mesh: c.mesh("digit:3"), bones: single(qmul(q, rx(Math.PI / 2)), add(at, qrot(q, [-19.5, -13.6, 30])), 7), shadow: false });
    }
    // Warm lights in the white: a street, going past level with the glass. On the last pull it keeps pace.
    const last = wave >= 2 && (wave > 2 || t > 2.4), x = wave === 1 ? lerp(46, -46, clamp(t / 7.4, 0, 1)) : lerp(34, 1.6, smooth(2.4, 6.4, wave > 2 ? 99 : t)), gone = wave > 2 ? smooth(0.4, 4, st - pr.waveAt) : 0;
    if ((wave === 1 && t > 0.6 && t < 7.4) || last) {
      const y = 0.15 + 0.12 * Math.sin(T * 0.7) - gone * 10 - (last ? 0.25 * (pr.pull ?? 0) : 0), z = (last ? -14.5 : -17) - gone * 26, q = rz(last ? 0.05 * (pr.pull ?? 0) : 0.02), at = (dx: number, dy: number, dz: number): V3 => { const w = qrot(q, [dx, dy, dz]); return [x + w[0], y + w[1], z + w[2]]; };
      put("terrace", q, rel(...at(0, 0, 0)));
      [-6.7, 0, 6.7].forEach((dx, i) => {
        put("cityroom:" + i, q, rel(...at(dx, 0, 0)));
        const l = at(dx, 2.4, -1.4);
        lamp(l[0], l[1], l[2], 2.6);
        const sat = pr["sitAt" + i] === undefined ? 0 : smooth(0, 1.1, st - pr["sitAt" + i]);
        const who: [string, number, number][] = i === 0 ? [["folk2", 0.4, -1.8]] : i === 1 ? [["dockhand", -0.9, -1.7], ["maro", 0.5, -1.9]] : [["teacher", -1.7, -2], ["folk", -0.6, -1.4], ["folk2", 0.2, -1.6], ["folk", 1, -1.3], ["folk2", 1.8, -1.7]];
        who.forEach(([s, px, pz], n) => {
          const w = at(dx + px, 0, pz), child = i === 2 && n > 0;
          const lean2 = (1 - sat) * 0.18 * Math.sin(T * 1.3 + n);
          c.person(s, P.x + w[0], P.gy + w[1], P.z + w[2], Math.PI + (n % 2 ? 0.25 : -0.2), { scale: child ? 0.74 : 1, sit: sat, side: lean2, left: sat > 0.5 ? [-0.36, 0.5, -0.16] : [-0.42, 1.2, -0.1], hand: { p: sat > 0.5 ? [0.36, 0.5, -0.16] : [0.44, 1.2, -0.12], q: rx(-1.2) }, crouch: (1 - sat) * 0.14, nod: 0.1 + sat * 0.15 });
        });
      });
    }
    // A vane comes off far up: bright, quite silent, across the glass and gone.
    const lost = since(pr, "vane", st);
    if (wave === 2 && lost >= 0 && lost < 5) {
      const e = lost, p: V3 = [lerp(-26, 34, e / 2.4), lerp(96, -46, (e / 2.4) ** 1.25), -92];
      if (e < 2.6) {
        put("loosevane", qmul(rz(e * 2.3), rx(e * 1.4)), rel(...p));
        for (let i = 0; i < c.dt * 160; i++) c.puff({ x: P.x + p[0] - Math.random() * 3, y: P.gy + p[1] + Math.random() * 6, z: P.z + p[2], vx: 4, vy: 9, vz: 0, life: 0.9 + Math.random() * 0.7, s0: 1.5, s1: 0.3, r: 3, g: 1.15, b: 0.28, a: -0.5, drag: 0.6 });
        for (let i = 0; i < c.dt * 40; i++) c.puff({ x: P.x + p[0], y: P.gy + p[1] + 3, z: P.z + p[2], vx: 0, vy: 2, vz: 0, life: 3.4, s0: 1.4, s1: 6, r: 0.13, g: 0.11, b: 0.1, a: 0.3, drag: 0.5 });
      }
    }
  }
  /** The rock comes by, the jaws meet, and it goes quiet. */
  private meeting(c: OrrisCtx, v: SunView, latched: number, o: Tools) {
    const { P, st, put, lamp, mist, rel, T } = o, pr = v.props;
    const off = latched >= 0 ? lerp(pr.off ?? 0, 0, smooth(0, 0.4, latched)) : pr.passAt === undefined ? -24 : jawAt(pr.pass ?? 0, st - pr.passAt),
      scraped = pr.scrapeAt === undefined ? 9 : st - pr.scrapeAt;
    const y = latched < 0 && st < (pr.passAt ?? 1e9) && (pr.pass ?? 0) > 0 ? -7 : Math.max(-26, off);
    put("berthrock", ry(0), rel(7.32, HERON.jaw.y + y, HERON.jaw.z));
    lamp(6.4, HERON.jaw.y + y + 1.6, 7.6, 2.2);
    const fast = latched >= 0 ? 0 : clamp(Math.abs(y) * 0.12, 0, 1);
    if (Math.random() < c.dt * 26 * fast) mist(6.6, 1 + Math.random() * 2, 8.4 + Math.random() * 2, -1, -3, 0, 0.3, 0.1, 0.9);
    if (scraped < 0.9 || (latched >= 0 && latched < 0.25)) for (let i = 0; i < c.dt * 220; i++) c.puff({ x: P.x + 6.5, y: P.gy + 0.8, z: P.z + 8.7 + Math.random() * 1.4, vx: -Math.random() * 3, vy: 1 + Math.random() * 3, vz: (Math.random() - 0.5) * 4, life: 0.5, s0: 0.02, s1: 0.01, r: 2.6, g: 1.3, b: 0.4, a: -1, drag: 0.4, fall: 9, stretch: 0.03 });
    for (const f of [1.5, 2.7]) if (latched > f && latched < f + 0.7) for (let i = 0; i < c.dt * 50; i++) mist(5 + Math.random() * 4, -3 + Math.random(), 6 + Math.random() * 7, (Math.random() - 0.5) * 3, 0.8, 1.5, 0.7, 0.16, 2.4);
    // A dozen roof tiles, one after another, over a gutter nobody can see from here.
    if (latched > 4) for (let i = 0; i < 12; i++) {
      const e = latched - 4.2 - i * 0.36 - 0.1 * Math.sin(i * 2.3);
      if (e < 0 || e > 1.6) continue;
      put("rooftile", qmul(ry(i * 1.3), rx(e * (2 + (i % 3)))), rel(4.3 + 0.25 * Math.sin(i * 1.7), 3 - 4.9 * e * e - 0.4 * e, 8.5 + (i % 5) * 0.42), 1.3);
    }
    void T;
  }
}
type Tools = {
  P: { x: number; z: number; gy: number };
  st: number;
  T: number;
  items: Item[];
  put: (mesh: string, q: Q4, o: V3, s?: number, more?: Partial<Item>) => void;
  lamp: (x: number, y: number, z: number, w: number) => void;
  mist: (x: number, y: number, z: number, vx: number, vy: number, vz: number, s: number, a: number, life?: number) => void;
  rel: (x: number, y: number, z: number) => V3;
};
/** Every model each of these missions may show. */
export const ORRIS_WANT: Record<string, string[]> = {
  ...AFTER_WANT,
  r_line: ["place:year", ...QUAY_WANT.filter((m) => m !== "place:quay"), ...AFTER_WANT.r_line],
  r_quay: QUAY_WANT,
  r_witness: ARCHIVE_WANT,
  r_lift: [
    "place:heron", "heronbrake", "needles", "hookcutter", "wrap:0", "wrap:1", "whiteline", "fairing", "fork", "berthrock", "line7", "stripe", "cage", "pier", "orris:0", "orris:1", "orris:2", "basin", "lift", "seven", "kitchen", "loosevane", "heronship",
    "plateau", "cradle", "rooftile", "bolt", "cityroom:0", "cityroom:1", "cityroom:2", "terrace", ...[1, 2, 3, 4, 5, 6, 7].map((n) => "digit:" + n), ...["eska", "tavi", "maro", "folk", "folk2", "dockhand", "teacher"].map((p) => "person:" + p),
    "person:ren:bare", "person:blade1:bare", "person:blade2:bare", "person:blade3:bare",
  ],
};

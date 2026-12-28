/**
 * SUNBOUND: draws the places of the later missions: the light and air of each world, and whatever
 * moves in them (gates, hammers, water, a lantern, a ring of fire). No rules here: the server's
 * snapshot says what is open, cut, turned or burning, and its clock says where the sea stands.
 */
import { add, clamp, lerp, qmul, qrot, smooth, sub, type Q4, type SunView, type V3 } from "../shared/sunbound.ts";
import {
  AWAY, BARS, BELLOWS, BELLS, DOORS, ENGINES, HAMMERS, HOLLOW, MASTS, NAMES, PIPES, RELAYS, RING, SHARDS, VALVES, WINCHES,
  gustAt, hammerAt, placeOf, roadPoint, seaAt, walkPoint,
} from "../shared/sunboundplaces.ts";
import { DAWN } from "../shared/sunbounddawn.ts";
import { knows } from "./sunbounddawn.ts";
import { standOf, type Stand } from "../shared/sunboundworld.ts";
import type { FieldCtx } from "./sunboundfieldview.ts";
import type { Frame, Item, Look } from "./sunboundgfx.ts";
import { matrix, rx, ry, rz, single } from "./sunboundpose.ts";

const QI: Q4 = [0, 0, 0, 1];
export type PlaceCtx = FieldCtx & {
  /** The server's clock, as shown. */
  time: number;
  person: (style: string, x: number, y: number, z: number, h: number, pace?: number) => void;
  /** A blow through the air: smoke within `r` metres is pushed out at up to `v` m/s. */
  gust?: (x: number, y: number, z: number, r: number, v: number) => void;
};
type World = { ground: [number, number, number, number]; look?: (l: Look) => void; wind: number; storm?: number };
const each = (c: V3, k: V3) => { for (let i = 0; i < 3; i++) c[i] *= k[i]; };
/** What the sky and the ground are made of, away from Veyra's desert. */
const WORLDS: Record<string, World> = {
  tempest: { ground: [0, 0, 0, 0], wind: 0.7, storm: 0.95 },
  r_drop: { ground: [0, 0, 0, 0], wind: 0.8, storm: 0 },
  r_shore: { ground: [0, 0, 0, 0], wind: 0.85, storm: 0 },
  r_crown: { ground: [0, 0, 0, 0], wind: 0.7, storm: 0 },
  r_market: { ground: [0, 0, 0, 0], wind: 0.45, storm: 0 },
  r_return: { ground: [0, 0, 0, 0], wind: 0, storm: 0 },
  r_line: { ground: [0, 0, 0, 0], wind: 0.3, storm: 0 },
  sleeping: { ground: [0, 0, 0, 0], wind: 0, look: (l) => { l.haze = 0.004; each(l.ambSky, [1.7, 1.55, 1.4]); each(l.ambGround, [2.4, 2.1, 1.8]); } },
  caravan: { ground: [0, 0, 0, 0], wind: 0.5 },
  siege: { ground: [0, 0, 0, 0], wind: 0.4 },
  fleet: { ground: [0, 0, 0, 0], wind: 1, look: (l) => { l.haze *= 0.55; } },
  furnace: { ground: [0.2, 0.17, 0.17, 1], wind: 0.2, storm: 0.9, look: (l) => { l.haze = 0.0028; l.horizon = [0.62, 0.2, 0.07]; l.zenith = [0.05, 0.03, 0.03]; l.colA = [1.5, 0.5, 0.2]; l.colB = [0.5, 0.2, 0.12]; l.ambSky = [0.3, 0.15, 0.1]; l.ambGround = [0.34, 0.12, 0.05]; l.stars = 0; l.exposure = 1.15; } },
  tide: { ground: [0.3, 0.38, 0.34, 0.95], wind: 0.5, storm: 0.5, look: (l) => { l.haze = 0.0014; l.horizon = [0.42, 0.56, 0.56]; l.zenith = [0.12, 0.2, 0.24]; l.colA = [2, 1.95, 1.7]; l.colB = [0.6, 0.7, 0.7]; l.ambSky = [0.34, 0.43, 0.45]; l.ambGround = [0.15, 0.2, 0.19]; } },
  garden: { ground: [0.14, 0.25, 0.14, 1], wind: 0.1, look: (l) => { l.haze = 0.017; l.horizon = [0.1, 0.15, 0.15]; l.zenith = [0.03, 0.05, 0.06]; l.ambSky = [0.13, 0.18, 0.18]; l.ambGround = [0.05, 0.08, 0.06]; l.colA = [0.4, 0.52, 0.56]; l.exposure = 1.25; l.stars = 0; } },
  blades: { ground: [0.24, 0.18, 0.17, 1], wind: 0.2, look: (l) => { l.haze = 0.0009; } },
  moon: { ground: [0, 0, 0, 0], wind: 0, storm: 0, look: (l) => { l.haze = 0.0004; l.stars = 1.6; l.zenith = [0.008, 0.01, 0.022]; l.horizon = [0.016, 0.018, 0.034]; l.colA = [1.35, 1.4, 1.6]; l.colB = [0.3, 0.26, 0.34]; l.ambSky = [0.11, 0.12, 0.17]; l.ambGround = [0.08, 0.07, 0.08]; l.exposure = 1; } },
  descent: { ground: [0.62, 0.5, 0.33, 0.85], wind: 0.3, look: (l) => { l.haze *= 0.7; l.horizon = [1, 0.74, 0.46]; l.zenith = [0.3, 0.25, 0.26]; } },
  sovereign: { ground: [0.62, 0.5, 0.33, 0.85], wind: 0, look: (l) => { l.haze = 0.0016; each(l.ambSky, [1.1, 1, 0.95]); } },
};
/** People who are only there to be seen: how far along, which stage, where, and who. */
const FOLK: Record<string, [number, number, string][]> = {
  "caravan.depart": [[4.5, 129, "folk2"], [6, 124, "folk"], [-5, 126, "folk"]],
  "furnace.choir": [[-6, -57, "folk2"], [7.6, -57, "folk"], [9, -61, "folk2"], [-10, -62, "folk"], [2.4, -54.6, "folk2"]],
  "tide.surface": [[-6, -62, "folk"], [5, -60, "folk2"], [8, -64, "folk"], [-9, -58, "folk2"]],
  "sovereign.people": [[-3, -22, "ally"], [3, -23, "folk"], [-6, -20, "folk2"], [6, -19, "ally2"], [0, -18, "nahl"], [-2, -13, "folk"], [2.4, -12, "folk2"], [-4, -9, "ally"], [4.6, -8, "folk"], [0, -6, "ally2"]],
};

export class PlacesView {
  private turned: number[] = [];
  private spin = 0;
  private lampsNow: number[] = [];
  /** Lamps of the place just drawn: camera-relative x, y, z and strength, four numbers each. */
  get lamps() { return this.lampsNow; }
  /** The sea's surface above the eye. */
  sea = -1e9;
  /** The light, wind and ground of the world this mission is on. Changes `look`. */
  air(v: SunView, look: Look, storm: Frame["storm"], eye: V3, time: number): { wind: number; ground: World["ground"]; terrain: boolean; away: boolean } | null {
    const w = WORLDS[v.mission],
      p = standOf(v.mission);
    if (!w || !p) return null;
    w.look?.(look);
    if (w.storm !== undefined) storm[3] = w.storm;
    let wind = w.wind;
    if (v.mission === "tempest") {
      const inside = 1 - smooth(HOLLOW.r - 4, HOLLOW.r + 12, Math.hypot(eye[0] - p.x - HOLLOW.x, eye[2] - p.z - HOLLOW.z)),
        calm = v.stage === "clearing" ? 1 : v.props.calmed ? smooth(0, 3, v.st - v.props.calmed) : 0,
        blow = v.stage === "clearing" ? 0 : gustAt(time) * (1 - calm);
      // The air itself says when to run: it thickens and darkens before it blows.
      const k = (0.5 + 0.5 * blow) * (1 - calm) * (1 - 0.7 * inside);
      look.haze = lerp(0.0005, 0.03, k * k);
      for (const c of [look.colA, look.colB]) for (let i = 0; i < 3; i++) c[i] *= 1 - 0.75 * k;
      for (let i = 0; i < 3; i++) look.horizon[i] *= 1 - 0.5 * k;
      storm[2] = lerp(0.06, 0.9, k);
      storm[3] = lerp(0.3, 1, k);
      wind = lerp(0.35, 1, blow) * (1 - inside);
    }
    if (v.mission === "tide" && eye[1] < p.gy + seaAt(time)) {
      look.haze = 0.11;
      look.horizon = [0.03, 0.15, 0.16];
      look.zenith = [0.06, 0.24, 0.25];
      each(look.colA, [0.25, 0.5, 0.5]);
      each(look.colB, [0.2, 0.4, 0.4]);
      storm[3] = 0;
    }
    if (v.stage === "dawn") look.stars = 0;
    return { wind, ground: w.ground, terrain: v.mission !== "moon" && !v.mission.startsWith("r_"), away: AWAY.has(v.mission) };
  }
  items(items: Item[], c: PlaceCtx, a: SunView, b: SunView, k: number, v: SunView, x: number, z: number) {
    this.lampsNow = [];
    const id = placeOf(v.mission)?.id,
      p = standOf(v.mission);
    if (!id || !p) return;
    const T = c.t,
      rel = (px: number, py: number, pz: number): V3 => [p.x + px - c.eye[0], p.gy + py - c.eye[1], p.z + pz - c.eye[2]],
      put = (mesh: string, q: Q4, o: V3, s = 1, more: Partial<Item> = {}) => { if (c.seen(o, 14 * s, 1600)) items.push({ mesh: c.mesh(mesh), bones: single(q, o, s), ...more }); },
      two = (mesh: string, q0: Q4, p0: V3, q1: Q4, p1: V3, more: Partial<Item> = {}) => {
        const m = new Float32Array(32);
        matrix(m, 0, q0, p0);
        matrix(m, 1, q1, p1);
        items.push({ mesh: c.mesh(mesh), bones: m, ...more });
      },
      num = (key: string) => lerp(a.mission === b.mission ? (a.props[key] ?? b.props[key] ?? 0) : (b.props[key] ?? 0), b.props[key] ?? 0, k),
      lamp = (px: number, py: number, pz: number, w: number) => this.lampsNow.push(...rel(px, py, pz), w),
      halo = (px: number, py: number, pz: number, s: number, col: V3, al = 0.5) => {
        // Tight and bright, then wide and faint: one disc alone looks like a disc.
        for (const [q, w] of [[0.45, 0.7], [1.15, 0.16]]) c.puff({ x: p.x + px, y: p.gy + py, z: p.z + pz, life: c.dt * 1.6, s0: s * q, s1: s * q, r: col[0], g: col[1], b: col[2], a: -al * w, drag: 0 });
      },
      smoke = (px: number, py: number, pz: number, rate: number, s: number, o: { r?: number; g?: number; b?: number; a?: number; up?: number; life?: number } = {}) => {
        if (Math.random() < c.dt * rate * (c.low ? 0.4 : 1)) c.puff({ x: p.x + px + (Math.random() - 0.5) * s, y: p.gy + py, z: p.z + pz + (Math.random() - 0.5) * s, vx: (Math.random() - 0.5) * 0.8, vy: (o.up ?? 1.6) * (0.7 + Math.random() * 0.6), vz: (Math.random() - 0.5) * 0.8, life: o.life ?? 2.6, s0: s * 0.5, s1: s * 2, r: o.r ?? 0.3, g: o.g ?? 0.28, b: o.b ?? 0.27, a: o.a ?? 0.3, drag: 0.6, fall: 0 });
      };
    // The dive is flown over open ground; its place is only the end of it, seen from far off.
    // The war's own view builds its shore and its city itself: they are one country, and both can be seen.
    if (id !== "shore" && id !== "crown") items.push({ mesh: c.mesh("place:" + id), bones: single(QI, rel(0, 0, 0), 1), sand: AWAY.has(v.mission) ? 0 : id === "dock" ? 0 : id === "market" ? 0.2 : id === "cistern" || id === "archive" ? 0 : 0.35, far: v.mission === "descent" });
    this.spin += c.dt;
    const fall = (age: number, over = 0.8) => (age < 0 ? 0 : Math.min(1, age / over) ** 2);
    for (const [fx, fz, s] of FOLK[v.mission + "." + v.stage] ?? []) c.person(s, p.x + fx, p.gy, p.z + fz, Math.atan2(x - p.x - fx, -(z - p.z - fz)));

    if (id === "storm") {
      MASTS.forEach((m, i) => {
        const age = v.stage === "clearing" ? 99 : c.age(m.id),
          e = fall(age, 1.7);
        two1("mastTop", qmul(ry(i * 2 + 0.6), rx(age < 0 ? 0.012 * Math.sin(T * 2.3 + i) : 1.62 * e)), rel(m.x, 6 - 0.6 * e, m.z), { glow: age < 0 ? 1.2 + 0.5 * Math.sin(T * 11 + i) : Math.max(0, 1 - age), sand: 0.2 * e });
        if (age < 0) halo(m.x, 16.7, m.z, 2.4 + 0.5 * Math.sin(T * 13 + i), [0.4, 0.8, 1]);
        if (age > 0 && age < 2.4) smoke(m.x, 0.6, m.z, 60, 2, { r: 0.6, g: 0.42, b: 0.26 });
      });
      const age = v.props.calmed ? Math.max(0, v.stage === "clearing" ? 99 : v.st - v.props.calmed) : -1,
        on = age < 0 ? 1 : Math.max(0, 1 - age / 1.5),
        q = qmul(ry(this.spin * (0.4 + 2.2 * on)), rx(this.spin * 1.7 * on + 0.6));
      two("stormHeart", QI, rel(HOLLOW.x, 0, HOLLOW.z), q, rel(HOLLOW.x, age < 0 ? 2.3 : lerp(2.3, 0.7, fall(age)), HOLLOW.z), { glow: on * (v.props.bare ? 2 : 0.9) });
      if (on > 0) halo(HOLLOW.x, 2.3, HOLLOW.z, 2.6 + (v.props.bare ? 1 : 0), [0.45, 0.85, 1.1], 0.6 * on), lamp(HOLLOW.x, 3.4, HOLLOW.z, 3 * on);
      const blow = v.props.calmed || v.stage === "clearing" ? 0 : gustAt(c.time);
      if (blow > 0.05) for (let i = 0; i < c.dt * 130 * blow * (c.low ? 0.4 : 1); i++) {
        // Always out of the north: what shelters you is what stands on that side.
        const o: V3 = [c.eye[0] + (Math.random() - 0.5) * 34, c.eye[1] + (Math.random() - 0.45) * 5, c.eye[2] - 6 - Math.random() * 20];
        c.puff({ x: o[0], y: o[1], z: o[2], vz: 26 * blow + 4, vx: 1, life: 0.8, s0: 0.03, s1: 0.03, r: 1, g: 0.72, b: 0.45, a: 0.5, drag: 0, stretch: 0.05 });
        if (i % 7 === 0) c.puff({ x: o[0], y: o[1], z: o[2], vz: 24 * blow, life: 1.1, s0: 2, s1: 5, r: 0.5, g: 0.35, b: 0.22, a: 0.16 * blow, drag: 0 });
      }
    }
    if (id === "cistern") {
      p.lamps.forEach(([lx, lz], i) => {
        const age = c.age("lamp" + i),
          e = fall(age, 0.55),
          left = age < 0 ? 1 : Math.max(0, 1 - age * 2.5);
        two("lantern", QI, rel(lx, 0, lz), qmul(rz(1.4 * e), rx(age < 0 ? 0.03 * Math.sin(T * 1.3 + i) : 0)), rel(lx + 0.56 + 0.2 * e, 3.02 - 2.72 * e, lz), { glow: Math.max(0.02, left) });
        if (left > 0) lamp(lx + 0.56, 2.7, lz, left * (4 + 0.3 * Math.sin(T * 9 + i))), halo(lx + 0.56, 2.7, lz, 1.1, [0.7, 0.33, 0.1], 0.5 * left);
      });
      VALVES.forEach((o) => {
        const age = c.age(o.id),
          q = o.x < 0 ? QI : ry(Math.PI);
        two("valve", q, rel(o.x, 0, o.z), qmul(q, rx(age < 0 ? 0 : 7 * smooth(0, 1.8, age))), add(rel(o.x, 0, o.z), qrot(q, [-0.1, 1.3, 0])));
        if (age >= 0) for (let i = 0; i < c.dt * 26; i++) c.puff({ x: p.x + o.x - Math.sign(o.x) * 0.9, y: p.gy + 1, z: p.z + o.z, vx: -Math.sign(o.x) * (1.5 + Math.random()), vy: 1 + Math.random(), vz: (Math.random() - 0.5) * 1.6, life: 0.7, s0: 0.05, s1: 0.16, r: 0.4, g: 0.6, b: 0.62, a: 0.4, drag: 0.2, fall: 9 });
      });
      lamp(20, 3.2, -36, 5);
    }
    if (id === "road") {
      const s = num("haul"),
        q = roadPoint(s),
        f = Math.max(0, 1 - (v.props.hull ?? 1)),
        yaw = ry(-q.h),
        body = qmul(yaw, v.stage === "stuck" ? rz(0.07) : rz(0.012 * Math.sin(s * 2.1))),
        o = rel(q.x, 0, q.z),
        m = new Float32Array(64);
      matrix(m, 0, body, add(o, [0, 0.02 * Math.sin(s * 3.3), 0]));
      [-3.5, 0, 3.6].forEach((wz, i) => matrix(m, i + 1, qmul(body, rx(-s / 0.98)), add(o, qrot(body, [0, 0.98, wz]))));
      items.push({ mesh: c.mesh("hauler"), bones: m, sand: 0.3 });
      if (v.props.moving) for (const e of [-1, 1]) { const w = qrot(yaw, [e * 1.9, 0, 4]); smoke(q.x + w[0], 0.3, q.z + w[2], 14, 0.9, { r: 0.62, g: 0.42, b: 0.25, a: 0.25, up: 0.7 }); }
      if (f > 0.3) smoke(q.x, 3.6, q.z, 26 * f, 1.1, { r: 0.07, g: 0.055, b: 0.05, a: 0.6, up: 3 });
      if (f > 0.6) halo(q.x, 3.2, q.z, 1.4 + Math.random(), [2, 0.7, 0.2]);
      BARS.forEach((bar) => {
        const w = roadPoint(bar.s),
          age = c.age(bar.id),
          e = fall(age, 0.7),
          h = ry(-w.h),
          at = rel(w.x, 0, w.z);
        if (age < 12) two("barricade", qmul(h, rz(1.2 * e)), add(at, qrot(h, [-2.6 * e, -0.3 * e, 0])), qmul(h, rz(-1.2 * e)), add(at, qrot(h, [2.6 * e, -0.3 * e, 0])), { sand: 0.3, gone: age > 0 ? smooth(8, 12, age) : 0 });
      });
    }
    if (id === "obol") {
      const age = c.age("obolGate"),
        e = fall(age, 1.5);
      two1("obolGate", rx(-1.53 * e), rel(0, -0.92 * e, 14), {});
      if (age > 1.2 && age < 2.2) for (let i = 0; i < 4; i++) smoke((Math.random() - 0.5) * 13, 0.4, 14 - Math.random() * 8, 60, 2.4, { r: 0.6, g: 0.42, b: 0.26, a: 0.5 });
      WINCHES.forEach((w) => {
        const cut = c.age(w.id);
        two("winch", QI, rel(w.x, 0, w.z), rx(cut < 0 ? 0 : 26 * smooth(0, 1.6, cut)), rel(w.x, 0.95, w.z));
      });
    }
    if (id === "fleet") {
      ENGINES.forEach((o, i) => {
        const age = c.age(o.id),
          on = age < 0 ? 1 : Math.max(0, 1 - age / 1.2);
        two("engineCore", QI, rel(o.x, 0, o.z), qmul(ry(this.spin * 6 * on + i), rz(age < 0 ? 0 : 0.35 * smooth(0, 0.6, age))), rel(o.x, 2.1 - (age < 0 ? 0 : 0.5 * smooth(0, 0.6, age)), o.z), { glow: on * (1 + 0.2 * Math.sin(T * 23 + i)) });
        if (on > 0) lamp(o.x, 3, o.z, 4 * on), halo(o.x, 2.1, o.z, 1.8, [2, 0.8, 0.25], 0.5 * on);
        else smoke(o.x, 2, o.z, 14, 1.2, { r: 0.08, g: 0.07, b: 0.065, a: 0.55, up: 2.5 });
      });
      // The rest of the fleet, which stops waiting for her as she dies.
      const behind = (v.props.dark ?? 0) * 60 + (v.props.turned ? 200 : 0);
      ([[-260, -40, -120, 1], [300, 30, -300, 1], [-420, 70, -620, 0.9], [170, -90, 330, 1]] as const).forEach(([sx, sy, sz, s], i) => items.push({ mesh: c.mesh("warship"), bones: single(QI, rel(sx, sy + 5 * Math.sin(T * 0.3 + i), sz - behind), s), shadow: false, far: true }));
      // Cloud, going by underneath and alongside.
      if (Math.random() < c.dt * (c.low ? 3 : 9)) c.puff({ x: p.x + (Math.random() - 0.5) * 240, y: p.gy - 14 - Math.random() * 50, z: c.eye[2] - 150, vz: 55, life: 5.5, s0: 14, s1: 26, r: 0.85, g: 0.6, b: 0.42, a: 0.2, drag: 0 });
      if (!c.low && Math.random() < c.dt * 30) c.puff({ x: c.eye[0] + (Math.random() - 0.5) * 20, y: c.eye[1] + (Math.random() - 0.4) * 5, z: c.eye[2] - 14, vz: 30, life: 0.9, s0: 0.012, s1: 0.012, r: 1.4, g: 1, b: 0.7, a: -0.4, drag: 0, stretch: 0.05 });
    }
    if (id === "foundry") {
      HAMMERS.forEach((h, i) => {
        const { up } = hammerAt(i, c.time),
          was = hammerAt(i, c.time - c.dt).up;
        put("hammerFrame", QI, rel(0, 0, h.z));
        put("hammer", QI, rel(0, up * 5.4, h.z), 1, { glow: 0.5 + 0.8 * (1 - up) });
        if (up === 0 && was > 0) for (let j = 0; j < (c.low ? 10 : 34); j++) { const an = Math.random() * 6.28; c.puff({ x: p.x + Math.cos(an) * 4.4, y: p.gy + 0.2, z: p.z + h.z + Math.sin(an) * 2.4, vx: Math.cos(an) * 5, vy: 1 + Math.random() * 4, vz: Math.sin(an) * 6, life: 0.5 + Math.random() * 0.4, s0: 0.03, s1: 0.01, r: 6, g: 1.9, b: 0.4, a: -1, drag: 0.5, fall: 9, stretch: 0.03 }); }
        lamp(0, 1.4, h.z, 1.6);
      });
      BELLOWS.forEach((o, i) => {
        const age = c.age(o.id),
          e = fall(age, 0.8);
        two("bellows", QI, rel(o.x, 0, o.z), qmul(rz(0.5 * e), QI), rel(o.x, age < 0 ? 0.28 * Math.sin(T * 2.4 + i * 1.6) - 0.15 : -0.9 * e, o.z), { glow: age < 0 ? 1.1 + 0.6 * Math.sin(T * 2.4 + i * 1.6) : 0.1 });
        if (age < 0) lamp(o.x + (o.x > 0 ? -1 : 1), 1, o.z + 1.6, 3);
        else if (age < 6) smoke(o.x, 1, o.z, 18, 0.8);
      });
      const kd = c.age("kdoor");
      if (kd < 4) put("kingDoor", QI, rel(0, kd < 0 ? 0 : 8.4 * smooth(0, 2.2, kd), -33), 1, { glow: 1 });
      const cold = v.stage === "choir" ? smooth(0, 7, v.st) : (v.props.quenched ?? 0) > c.time ? 0.65 : 0;
      put("kingFire", QI, rel(0, 0, 0), 1, { glow: Math.max(0.03, (0.55 + 0.06 * Math.sin(T * 1.7)) * (1 - cold)), shadow: false });
      if (cold < 1) for (const [lx, lz] of [[0, -58], [-12, -64], [12, -52]]) lamp(lx, 0.7, lz, (5 + 0.5 * Math.sin(T * 3 + lx)) * (1 - cold));
      // Steam finds the outline of him before the light does.
      const king = v.stage === "king" && v.st < 3.6 ? b.foes.find((f) => f.k === "furnace" && f.s !== "dead") : undefined;
      if (king) for (let i = 0; i < c.dt * (c.low ? 30 : 90); i++) { const a = Math.random() * 6.283; c.puff({ x: king.x + Math.cos(a) * 1.1, y: king.y + Math.random() * 3.2, z: king.z + Math.sin(a) * 1.1, vx: Math.cos(a) * 0.5, vy: 0.8, vz: Math.sin(a) * 0.5, life: 1.1, s0: 0.3, s1: 0.9, r: 0.62, g: 0.5, b: 0.44, a: 0.24, drag: 0.8, fall: 0 }); }
      for (const q of PIPES) {
        const at = v.props[q.id + "At"];
        if (v.props[q.id] && at !== undefined && v.st - at < 4.5) for (let i = 0; i < c.dt * 70; i++) c.puff({ x: p.x + q.x, y: p.gy + 2.2, z: p.z + q.z, vx: (Math.random() - 0.5) * 6, vy: 1 + Math.random() * 3, vz: (Math.random() - 0.5) * 6, life: 1.6, s0: 0.5, s1: 3, r: 0.75, g: 0.75, b: 0.76, a: 0.3, drag: 0.8 });
      }
      if (Math.random() < c.dt * (c.low ? 8 : 26)) c.puff({ x: c.eye[0] + (Math.random() - 0.5) * 24, y: c.eye[1] + Math.random() * 5 - 1.5, z: c.eye[2] + (Math.random() - 0.5) * 24, vx: 0.4, vy: 0.9 + Math.random(), vz: 0.2, life: 2, s0: 0.014, s1: 0.006, r: 5, g: 1.5, b: 0.3, a: -0.8, drag: 0 });
    }
    if (id === "drowned") {
      const sea = seaAt(c.time) + 0.05 * Math.sin(T * 1.1);
      this.sea = p.gy + sea - c.eye[1];
      items.push({ mesh: c.mesh("seaPlane"), bones: single(QI, [Math.round(c.eye[0]) - c.eye[0], p.gy + sea - c.eye[1], Math.round(c.eye[2]) - c.eye[2]], 6), shadow: false });
      BELLS.forEach((o) => {
        const age = c.age(o.id);
        two("bell", QI, rel(o.x, 0, o.z), rx(age < 0 ? 0.03 * Math.sin(T) : 0.65 * Math.sin(age * 3.6) * Math.exp(-Math.min(age, 40) * 0.12)), rel(o.x, 3.35, o.z));
        if (age >= 0) lamp(o.x, 1.4, o.z, 1.6), halo(o.x, sea + 0.2, o.z, 2.2 + 0.5 * Math.sin(T), [0.2, 0.7, 0.65], 0.4);
      });
      const rung = BELLS.filter((o) => v.props[o.id]).length,
        open = c.age("opened2");
      // Windows, far down.
      for (let i = 0; i < rung * 9; i++) halo(-60 + ((i * 47) % 120), sea + 0.05, -30 + ((i * 31) % 130) - 40, 0.7, [0.25, 0.75, 0.6], 0.25);
      two("valve", ry(-Math.PI / 2), rel(0, 3, -70.6), qmul(ry(-Math.PI / 2), rx(open < 0 ? 0 : 6 * smooth(0, 2, open))), rel(0, 4.3, -70.7), { glow: 1 });
      if (open >= 0) for (let i = 0; i < c.dt * 90; i++) c.puff({ x: p.x + (Math.random() - 0.5) * 26, y: p.gy + 10, z: p.z - 77.5, vx: (Math.random() - 0.5) * 2, vy: 1, vz: 5 + Math.random() * 4, life: 1.6, s0: 0.5, s1: 1.8, r: 0.6, g: 0.75, b: 0.76, a: 0.35, drag: 0.1, fall: 9 });
      if (v.x && Math.abs(v.y - p.gy - sea + 0.6) < 1.1 && Math.hypot(b.x - a.x, b.z - a.z) > 0.02 && Math.random() < c.dt * 24) c.puff({ x: v.x, y: p.gy + sea + 0.1, z: v.z, vx: (Math.random() - 0.5) * 3, vy: 1.8, vz: (Math.random() - 0.5) * 3, life: 0.6, s0: 0.08, s1: 0.3, r: 0.6, g: 0.75, b: 0.75, a: 0.4, drag: 0.3, fall: 9 });
    }
    if (id === "garden") {
      const s = v.stage === "path" ? num("lantern") : 1e4,
        [lx, lz] = walkPoint(s),
        ly = 1.55 + 0.12 * Math.sin(T * 1.6);
      if (v.stage !== "lanterns" || v.props.sworn === undefined) {
        const o = v.stage === "path" ? [lx, ly, lz] : v.stage === "lanterns" ? [-4.6, 1.9, -39] : [RING.x, 3.4 + 0.15 * Math.sin(T), RING.z];
        put("pathLight", ry(Math.sin(T * 0.5) * 0.6), rel(o[0], o[1], o[2]));
        lamp(o[0], o[1], o[2], 7);
        halo(o[0], o[1], o[2], 1.7, [1.4, 0.75, 0.28], 0.6);
      } else for (let i = 0; i < 5; i++) {
        // Five of them, kept close or let go.
        const up = Math.max(0, v.st - v.props.sworn) * (v.props.answer ? 1 : 0.12),
          o: V3 = [Math.cos(i * 1.257) * (3 + up * 0.6), 1.2 + up * 0.9 + 0.1 * Math.sin(T + i), -31 + Math.sin(i * 1.257) * (3 + up * 0.6)];
        put("pathLight", ry(T * 0.2 + i), rel(...o));
        lamp(...o, 3);
        halo(...o, 1.2, [1.4, 0.75, 0.28], 0.5);
      }
      NAMES.forEach((n, i) => {
        // They turn to whoever is reading them.
        const age = c.age(n.id),
          to = Math.atan2(x - p.x - n.x, z - p.z - n.z);
        this.turned[i] = age < 0 ? (this.turned[i] ?? to) + Math.atan2(Math.sin(to - (this.turned[i] ?? to)), Math.cos(to - (this.turned[i] ?? to))) * (1 - Math.exp(-c.dt * 1.4)) : (this.turned[i] ?? to);
        const q = ry(this.turned[i]),
          e = age < 0 ? 0 : smooth(0, 1.5, age),
          dir: V3 = [Math.cos(n.line) * 0.5 * e, Math.sin(n.line) * 0.5 * e - 0.2 * e, 0.08 * e],
          o = rel(n.x, 1.2, n.z);
        two("name:" + i, q, o, qmul(q, rz(-0.1 * e)), add(o, qrot(q, dir)), { glow: age < 0 ? 0.8 + 0.3 * Math.sin(T * 1.5 + i) : 0.25 });
        if (age < 0) lamp(n.x + Math.sin(this.turned[i]) * 0.8, 1.6, n.z + Math.cos(this.turned[i]) * 0.8, 0.9);
      });
      if (Math.random() < c.dt * (c.low ? 3 : 9)) { const an = Math.random() * 6.28, d = 5 + Math.random() * 16; c.puff({ x: c.eye[0] + Math.cos(an) * d, y: c.eye[1] - 1.1 + Math.random() * 0.8, z: c.eye[2] + Math.sin(an) * d, vx: 0.3, vy: 0.03, vz: 0.2, life: 6, s0: 2, s1: 4.5, r: 0.2, g: 0.27, b: 0.27, a: 0.14, drag: 0 }); }
    }
    if (id === "arena" && v.props.edge !== undefined) {
      const r = num("edge");
      // Tongues of it, each rising for a moment and gone: about five hundred alight at once.
      for (let i = 0; i < c.dt * (c.low ? 260 : 900); i++) {
        const an = Math.random() * 6.283,
          e = (Math.random() - 0.5) * 0.5;
        c.puff({ x: p.x + Math.sin(an) * (r + e), y: p.gy + 0.05, z: p.z + Math.cos(an) * (r + e), vx: (Math.random() - 0.5) * 0.4, vy: 1.1 + Math.random() * 1.7, vz: (Math.random() - 0.5) * 0.4, life: 0.4 + Math.random() * 0.35, s0: 0.5, s1: 0.08, r: 3, g: 0.85, b: 0.14, a: -0.7, drag: 0.4 });
      }
      for (let i = 0; i < 4; i++) lamp(Math.sin(i * 1.571) * r, 0.8, Math.cos(i * 1.571) * r, 4);
    }
    if (id === "moon") {
      RELAYS.forEach((o, i) => {
        const y = SHARDS[o.on][4],
          age = c.age(o.id),
          e = fall(age, 1.8);
        two("relay", QI, rel(o.x, y, o.z), qmul(ry(i * 2.1), rx(-1.35 * e)), rel(o.x, y + 1.35 - 0.4 * e, o.z), { glow: age < 0 ? 1.2 + 0.5 * Math.sin(T * 9 + i * 2) : Math.max(0, 1 - age) });
        if (age < 0) lamp(o.x, y + 2.4, o.z, 2);
      });
      const call = v.stage === "answer" ? 1 : v.stage === "beacon" ? num("call") : 0;
      if (call > 0) {
        halo(0, 16.4, 0, 2 + 3 * call, [0.6, 0.9, 1.2], 0.7);
        for (let i = 0; i < 26; i++) halo(0, 17 + i * 5 * (0.3 + call), 0, (0.9 + 0.5 * Math.sin(T * 6 - i)) * (0.5 + call), [0.45, 0.75, 1.1], 0.4 * call);
        lamp(0, 5, 0, 3 + 5 * call);
      }
      if (Math.random() < c.dt * 12) c.puff({ x: c.eye[0] + (Math.random() - 0.5) * 30, y: c.eye[1] + (Math.random() - 0.4) * 12, z: c.eye[2] + (Math.random() - 0.5) * 30, vx: 0.1, vy: 0.05, life: 5, s0: 0.012, s1: 0.012, r: 0.9, g: 1, b: 1.3, a: -0.6, drag: 0 });
    }
    if (id === "steps") ([[-190, 150, -420, 0.7], [240, 190, -520, 0.7]] as const).forEach(([sx, sy, sz, s], i) => items.push({ mesh: c.mesh("warship"), bones: single(ry(i ? 0.7 : -0.6), rel(sx, sy, sz), s), shadow: false, far: true }));
    if (id === "hall") {
      DOORS.forEach((d, i) => {
        const age = c.age(d.id);
        if (age > 4) return;
        // The two halves draw apart across the line that held them.
        const e = age < 0 ? 0 : 7.9 * smooth(0.1, 2.6, age),
          n: V3 = [Math.sin(d.line), -Math.cos(d.line), 0],
          o = rel(0, 3.75, d.z);
        two("seal:" + i, QI, sub(o, [n[0] * e, n[1] * e, 0]), QI, add(o, [n[0] * e, n[1] * e, 0]), { glow: age < 0 ? 0.8 + 0.4 * Math.sin(T * 1.8) : 1.6 * Math.max(0, 1 - age) });
        if (age < 0) lamp(0, 3.4, d.z + 2, 2.4);
      });
      const broke = v.stage === "crown" && v.props.sworn !== undefined && !v.props.answer ? Math.max(0, v.st - v.props.sworn) : -1;
      this.broken = v.stage === "crown" ? broke >= 0 : ["people", "dawn"].includes(v.stage) ? knows(v, "crown=break") : false;
      const e = this.broken ? (broke >= 0 && v.stage === "crown" ? fall(broke, 0.9) : 1) : 0;
      // Ren tries to bring it down to them. It gives a hand's breadth, three times, and no more.
      const tug = v.stage === "dawn" && v.props.pulling ? DAWN.pull.reduce((a, t0) => a + 0.09 * Math.max(0, Math.sin(Math.PI * clamp((v.st - t0) / 0.5, 0, 1))), 0) : 0;
      two("throne", QI, rel(0, 0, -56.5 + tug), qmul(rz(-1.3 * e), rx(0.2 * e)), rel(0.7 * e, 0.1 * e, -56.5 + tug), { glow: 1 });
      lamp(0, 8, -52, 5);
      if (v.stage === "dawn" && v.st > DAWN.insert - 1 && knows(v, "crown=take") && knows(v, "people=bind")) this.lampsNow.unshift(...rel(-5.1, 1.5, -43.2), 1.6);
      const f = b.foes.find((q) => q.k === "sovereign" && q.s !== "dead");
      if (f && v.props.lifting) {
        // His hand is up: the light gathers where everybody can see it.
        const g = clamp((v.props.edict - v.st) / 2.6, 0, 1);
        halo(f.x - p.x, 4.2, f.z - p.z, 0.8 + 3.4 * (1 - g), [2.4, 1.9, 1], 0.9);
        this.lampsNow.unshift(...rel(f.x - p.x, 4.2, f.z - p.z), 4 + 10 * (1 - g));
      }
    }
    function two1(mesh: string, q: Q4, o: V3, more: Partial<Item>) { items.push({ mesh: c.mesh(mesh), bones: single(q, o, 1), ...more }); }
  }
  private broken = false;
}
export type { Stand };

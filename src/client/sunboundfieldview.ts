/**
 * SUNBOUND: draws the Field of Mirrors: the tower and where its eye is looking, the shaft of light
 * and the glass it leaves in the sand, the patches of shade that are safe to stand in, and mirrors
 * that swing, shatter and turn to the sky. No rules here: the server says where the light is.
 */
import { add, clamp, cross, lerp, mul, norm, qmul, qrot, smooth, sub, viewRotation, wrap, type Q4, type SunView, type V3 } from "../shared/sunbound.ts";
import { ALL_MIRRORS, BEAM, FALL, FIELD, GREAT, TIES, TOWER, WAGON, WAGONS } from "../shared/sunboundfield.ts";
import { EYE_AT, FLATS, height } from "../shared/sunboundworld.ts";
import type { Item, Mesh } from "./sunboundgfx.ts";
import { PETALS, ROW } from "./sunboundfieldmesh.ts";
import type { Strips } from "./sunboundgunview.ts";
import { matrix, rx, ry, rz, single } from "./sunboundpose.ts";

const QI: Q4 = [0, 0, 0, 1],
  X = (x: number) => FIELD.x + x,
  Z = (z: number) => FIELD.z + z;
/** What the field needs from the scene each frame. */
export type FieldCtx = {
  eye: V3;
  t: number;
  dt: number;
  mesh: (name: string) => Mesh;
  /** Seconds since something was cut or broken: -1 whole, 99 long ago. */
  age: (id: string) => number;
  seen: (p: V3, r: number, max: number) => boolean;
  puff: (p: { x: number; y: number; z: number; vx?: number; vy?: number; vz?: number; life: number; s0: number; s1: number; r: number; g: number; b: number; a: number; drag?: number; fall?: number; stretch?: number; seed?: number }) => void;
  low: boolean;
};
type Patch = { id: string; x: number; z: number; rows: V3[][] };
/** Where each thing's shade falls on the sand, worked out once: from its foot to where a ray over its top lands. */
let shades: Patch[] | null = null;
function patches(): Patch[] {
  if (shades) return shades;
  const all = [...[...ALL_MIRRORS, ...GREAT].map((m) => ({ id: m.id, x: m.x, z: m.z, yaw: m.yaw, w: m.w, top: m.h + 0.35, d: 0 })), ...WAGONS.map(([x, z, yaw], i) => ({ id: "wagon" + i, x, z, yaw, w: WAGON.w, top: WAGON.h, d: WAGON.d }))];
  return (shades = all.map((m) => {
    const y0 = height(X(m.x), Z(m.z)) + m.top,
      c = Math.cos(m.yaw),
      s = Math.sin(m.yaw);
    const rows = [-0.53, -0.47, 0, 0.47, 0.53].map((u) => {
      const px = X(m.x) + u * m.w * c,
        pz = Z(m.z) + u * m.w * s,
        dir: V3 = [px - EYE_AT[0], y0 - EYE_AT[1], pz - EYE_AT[2]];
      let far = 1;
      for (; far < 1.6; far += 0.004) if (EYE_AT[1] + dir[1] * far < height(EYE_AT[0] + dir[0] * far, EYE_AT[2] + dir[2] * far)) break;
      return [0, 0.3, 0.6, 0.88, 1.03].map((v): V3 => {
        const k = 1 + (far - 1) * v,
          x = EYE_AT[0] + dir[0] * k,
          z = EYE_AT[2] + dir[2] * k;
        return [x, height(x, z) + 0.05, z];
      });
    });
    return { id: m.id, x: X(m.x), z: Z(m.z), rows };
  }));
}
const EDGE_U = [0, 1, 1, 1, 0],
  EDGE_V = [1, 1, 1, 0.85, 0];

export class FieldView {
  private h = Math.PI;
  private p = -0.4;
  private open = 0;
  private on = 0;
  private awake = 0;
  private spot: V3 = [0, 0, 0];
  private scar: { x: number; z: number; t: number }[] = [];
  private tip = 0;
  /** Where the light falls and how bright it is just now, for lamps, sound and the screen. */
  now: { x: number; y: number; z: number; on: number } | null = null;
  reset() {
    this.scar = [];
    this.on = this.open = this.awake = 0;
    this.now = null;
  }
  /** Tower, mirrors and wagons. */
  items(items: Item[], c: FieldCtx, a: SunView, b: SunView, k: number, v: SunView) {
    const here = v.mission === "mirrors",
      rel = (x: number, y: number, z: number): V3 => [x - c.eye[0], y - c.eye[1], z - c.eye[2]],
      base = rel(EYE_AT[0], FLATS.y, EYE_AT[2]),
      far = Math.hypot(base[0], base[2]);
    if (far > 4200) return;
    const beam = here ? b.beam : null,
      last = (here && a.beam) || beam;
    const dead = here && (v.props.lens ?? 0) >= 3,
      dusk = here && v.stage === "dusk";
    // ——— the eye: where it looks, how far it is open ———
    this.open += ((beam && !dead ? lerp(last!.open, beam.open, k) : dead ? 0.55 : 0) - this.open) * (1 - Math.exp(-c.dt * 14));
    this.on = beam ? lerp(last!.on, beam.on, k) : 0;
    this.awake += ((beam && !["dark", "wince"].includes(beam.k) ? 1 : 0) - this.awake) * (1 - Math.exp(-c.dt * 2.2));
    let wantH = Math.PI,
      wantP = -0.32;
    if (beam && !dead) {
      const x = lerp(last!.x, beam.x, k),
        z = lerp(last!.z, beam.z, k);
      this.spot = [x, height(x, z), z];
      if (beam.k !== "dark") {
        const d = sub(this.spot, EYE_AT);
        wantH = Math.atan2(d[0], -d[2]);
        wantP = Math.atan2(d[1], Math.hypot(d[0], d[2]));
      } else {
        // Asleep, it still turns a little, the way sleepers do.
        wantH = Math.PI + 0.5 * Math.sin(c.t * 0.23);
        wantP = -0.5 + 0.06 * Math.sin(c.t * 0.41);
      }
    }
    if (dead) wantP = -1.05;
    const turn = 1 - Math.exp(-c.dt * (beam && beam.k !== "dark" ? 16 : 1.6));
    this.h = wrap(this.h + wrap(wantH - this.h) * turn);
    this.p += (wantP - this.p) * turn;
    if (c.seen(base, 40, 4200)) {
      items.push({ mesh: c.mesh("sunTower"), bones: single(QI, base), sand: 0.35, far: far > 500, glow: dead ? 0.15 : 1 });
      const e = rel(...EYE_AT),
        q = viewRotation(this.h, this.p),
        m = new Float32Array(13 * 16),
        // A flinch shakes the whole head.
        jar = here && beam?.k === "wince" ? 0.09 * Math.exp(-beam.t * 1.6) : 0,
        at: V3 = [e[0] + jar * Math.sin(c.t * 61), e[1] + jar * Math.sin(c.t * 47), e[2]];
      matrix(m, 0, q, at);
      const wide = clamp(this.open, 0, 1);
      for (let i = 0; i < PETALS.n; i++) {
        const spin = qmul(q, rz((i / PETALS.n) * Math.PI * 2)),
          // Not all at once: they go round.
          o = clamp(wide * 1.35 - (i / PETALS.n) * 0.35, 0, 1);
        matrix(m, 1 + i, qmul(spin, rx(o * (dead ? 1.2 : 1.85))), add(at, qrot(spin, [0, PETALS.r, PETALS.z])));
      }
      for (let i = 0; i < 3; i++) {
        const broken = here && (v.props["lens" + (i + 1)] || dead);
        matrix(m, 9 + i, q, broken ? [0, -999, 0] : at, 1);
      }
      matrix(m, 12, ry(-this.h), at);
      items.push({ mesh: c.mesh("sunEye"), bones: m, glow: dead ? 0.02 : 0.12 + 0.5 * wide + 1.4 * this.on });
      // The ring stays up until the eye is out.
      const f = dusk ? v.st - FALL.at : -1,
        u = clamp(f / FALL.time, 0, 1),
        lean = dusk ? 0.12 * smooth(0, FALL.at, v.st) : 0,
        drop = u * u;
      const ringAt: V3 = [EYE_AT[0], lerp(EYE_AT[1], FLATS.y + 1.1, drop), EYE_AT[2] + (TOWER.w / 2 + 3 + FALL.out) * Math.min(1, u * 1.25)];
      items.push({ mesh: c.mesh("sunRing"), bones: single(rx(lean + 1.36 * Math.min(1, u * 1.1)), rel(...ringAt)), sand: 0.2, far: far > 500 });
    }
    // ——— mirrors ———
    const mid = rel(X(0), FLATS.y, Z(10));
    if (Math.hypot(mid[0], mid[2]) > 900) return;
    this.tip += ((dusk ? smooth(6.5, 11.5, v.st) : 0) - this.tip) * (1 - Math.exp(-c.dt * 6));
    for (let from = 0; from < ALL_MIRRORS.length; from += ROW) {
      const m = new Float32Array(ROW * 2 * 16),
        teeth = new Float32Array(ROW * 16);
      let any = false;
      for (let i = 0; i < ROW; i++) {
        const g = ALL_MIRRORS[from + i];
        if (!g) {
          for (const n of [i, ROW + i]) matrix(m, n, QI, [0, -999, 0], 0.001);
          matrix(teeth, i, QI, [0, -999, 0], 0.001);
          continue;
        }
        const p = rel(X(g.x), height(X(g.x), Z(g.z)), Z(g.z)),
          q = ry(-g.yaw),
          age = here ? c.age(g.id) : -1,
          // Set to throw the sky at the tower; at the end they let it go, one after another.
          late = clamp(this.tip * 1.6 - ((from + i) / ALL_MIRRORS.length) * 0.6, 0, 1),
          tilt = 0.09 + 0.02 * Math.sin(i * 5.1 + from) + late * 1.1,
          axle = add(p, [0, 0.35 + g.h / 2, 0]),
          gq = qmul(q, rx(tilt));
        matrix(m, i, q, p);
        matrix(m, ROW + i, gq, age >= 0 ? [0, -999, 0] : axle, age >= 0 ? 0.001 : 1);
        matrix(teeth, i, gq, age >= 0 ? axle : [0, -999, 0], age >= 0 ? 1 : 0.001);
        any ||= age >= 0;
      }
      items.push({ mesh: c.mesh("mirrors"), bones: m, sand: 0.12 });
      if (any) items.push({ mesh: c.mesh("mirrorTeeth"), bones: teeth });
    }
    GREAT.forEach((g, i) => {
      const p = rel(X(g.x), height(X(g.x), Z(g.z)), Z(g.z)),
        q = ry(-g.yaw),
        age = here ? c.age(TIES[i].id) : -1,
        e = age < 0 ? 0 : 1 - Math.exp(-age * 2.6) * Math.cos(age * 5.2),
        tilt = 0.12 + 0.42 * e + this.tip * 0.75,
        axle = add(p, [0, 0.35 + g.h / 2, 0]),
        gq = qmul(q, rx(tilt)),
        top = add(axle, qrot(gq, [0, g.h / 2, 0.1])),
        t = TIES[i],
        foot = rel(X(t.x), height(X(t.x), Z(t.z)), Z(t.z));
      const m = new Float32Array(4 * 16);
      matrix(m, 0, q, p);
      matrix(m, 1, gq, axle);
      // The rope runs from the top of the glass to its stake, and drops when it is cut.
      const line = norm(sub(foot, top)),
        slack = age < 0 ? 0 : Math.min(1, age * 1.6);
      matrix(m, 2, hang(norm(add(mul(line, 1 - slack), [0.05 * slack, -slack, 0]))), age > 3 ? [0, -999, 0] : top, age > 3 ? 0.001 : 1);
      matrix(m, 3, QI, foot);
      items.push({ mesh: c.mesh("greatMirror"), bones: m, sand: 0.12, glow: age >= 0 ? 0.1 : 0.75 + 0.25 * Math.sin(c.t * 3 + i) });
    });
    WAGONS.forEach(([x, z, yaw]) => {
      const p = rel(X(x), height(X(x), Z(z)), Z(z));
      if (c.seen(p, 4, 500)) items.push({ mesh: c.mesh("burntWagon"), bones: single(ry(-yaw), p), sand: 0.5 });
    });
    this.air(c, v, here);
  }
  /** Sparks, smoke and glare that come and go every frame. */
  private air(c: FieldCtx, v: SunView, here: boolean) {
    const on = here ? this.on : 0,
      [x, y, z] = this.spot;
    this.now = here && v.beam ? { x, y, z, on } : null;
    if (!here || !v.beam || (v.props.lens ?? 0) >= 3) return;
    if (on < 0.4) return;
    const n = c.low ? 26 : 60;
    for (let i = 0; i < 3; i++) {
      if (Math.random() > (c.dt * n) / 3) continue;
      const a = Math.random() * 6.283,
        r = Math.sqrt(Math.random()) * BEAM.r,
        px = x + Math.cos(a) * r,
        pz = z + Math.sin(a) * r,
        py = height(px, pz);
      if (i) c.puff({ x: px, y: py + 0.05, z: pz, vx: (Math.random() - 0.5) * 2, vy: 1.6 + Math.random() * 3.6, vz: (Math.random() - 0.5) * 2, life: 0.4 + Math.random() * 0.5, s0: 0.05, s1: 0.015, r: 9, g: 4.6, b: 1.4, a: -0.9, drag: 0.8, fall: 5, stretch: 0.05 });
      else c.puff({ x: px, y: py + 0.2, z: pz, vx: 0.4, vy: 1.5, vz: 0.3, life: 1.5, s0: 0.5, s1: 2.4, r: 0.62, g: 0.45, b: 0.3, a: 0.2, drag: 0.7 });
    }
    const end = this.scar[this.scar.length - 1];
    if (!end || Math.hypot(end.x - x, end.z - z) > 0.7) this.scar.push({ x, z, t: c.t });
    if (this.scar.length > 110) this.scar.shift();
  }
  /** Everything made of light or lying on the sand. */
  strips(s: Strips, c: { eye: V3; t: number; age: (id: string) => number }, v: SunView) {
    if (v.mission !== "mirrors") return;
    const rel = (p: V3): V3 => sub(p, c.eye);
    // ——— shade: the only places it can't look ———
    if (this.awake > 0.02 || v.beam?.k === "wince")
      for (const p of patches()) {
        const d = Math.hypot(p.x - c.eye[0], p.z - c.eye[2]);
        if (d > 95) continue;
        const age = c.age(p.id),
          a = 0.5 * Math.max(this.awake, 0.35) * (1 - smooth(60, 95, d)) * (age < 0 ? 1 : 1 - smooth(0, 0.6, age));
        if (a < 0.01) continue;
        for (let i = 0; i + 1 < p.rows.length; i++)
          for (let j = 0; j + 1 < p.rows[i].length; j++) {
            const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]] as const;
            for (const n of [0, 1, 2, 0, 2, 3]) {
              const [u, w] = q[n],
                k = a * EDGE_U[u] * EDGE_V[w];
              s.put(rel(p.rows[u][w]), [0.02 * k, 0.017 * k, 0.026 * k], k);
            }
          }
      }
    // ——— where it has been: sand run to black glass, still hot at first ———
    for (let i = 1; i < this.scar.length; i++) {
      const a = this.scar[i - 1],
        b = this.scar[i],
        age = c.t - b.t;
      if (age > 16 || b.t - a.t > 0.9 || Math.hypot(b.x - c.eye[0], b.z - c.eye[2]) > 110) continue;
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1,
        nx = -(b.z - a.z) / l,
        nz = (b.x - a.x) / l,
        k = 0.62 * (1 - smooth(9, 16, age)),
        hot = Math.exp(-age * 1.1),
        w = 0.95 + 0.25 * Math.sin(i * 1.7);
      const P = (p: { x: number; z: number }, u: number): V3 => {
        const x = p.x + nx * u * w,
          z = p.z + nz * u * w;
        return rel([x, height(x, z) + 0.03, z]);
      };
      const mid: V3 = [0.03 * k + 2.4 * hot, 0.02 * k + 0.7 * hot, 0.018 * k + 0.12 * hot];
      for (const u of [-1, 1]) {
        const e = P(a, u),
          f = P(b, u),
          g = P(b, 0),
          h = P(a, 0);
        s.put(e, NIL), s.put(f, NIL), s.put(g, mid, k);
        s.put(e, NIL), s.put(g, mid, k), s.put(h, mid, k);
      }
    }
    // ——— a great mirror let loose sends its own light home ———
    GREAT.forEach((g, i) => {
      const age = c.age(TIES[i].id);
      if (age < 0.15 || age > 5.5) return;
      const f = smooth(0.15, 0.5, age) * (1 - smooth(3.6, 5.5, age)),
        from: V3 = [X(g.x), height(X(g.x), Z(g.z)) + 3.4, Z(g.z)];
      s.line(from, EYE_AT, 2.6, 0.9, [0.5 * f, 0.34 * f, 0.17 * f], [1.5 * f, 1 * f, 0.5 * f]);
      s.line(from, EYE_AT, 0.9, 0.3, [1.6 * f, 1.2 * f, 0.7 * f], [5 * f, 3.8 * f, 2.2 * f]);
    });
    if (!v.beam || (v.props.lens ?? 0) >= 3) return;
    // ——— the shaft, and where it lands ———
    const f = qrot(viewRotation(this.h, this.p), [0, 0, -1]),
      a = add(EYE_AT, mul(f, 1.3)),
      on = this.on * (0.93 + 0.07 * Math.sin(c.t * 37));
    // Straight down the barrel it is hard to look at; from the side it only glows.
    const to = sub(c.eye, EYE_AT),
      far = Math.hypot(...to) || 1,
      stare = smooth(0.86, 1, (f[0] * to[0] + f[1] * to[1] + f[2] * to[2]) / far),
      hot = this.open * 0.35 + on * (0.8 + 2.2 * stare);
    if (hot > 0.02) s.halo(add(EYE_AT, mul(f, 1.9)), clamp(far * 0.07, 3, 9) * (0.6 + 0.5 * on + 0.7 * on * stare), [2.6 * hot, 1.5 * hot, 0.62 * hot]);
    const
      [x, y, z] = this.spot,
      b: V3 = [x, y + 0.1, z];
    if (v.beam.k === "open") {
      // Only a thread yet: where it is about to be.
      const w = 0.35 + 0.65 * Math.abs(Math.sin(c.t * 14));
      s.line(a, b, 0.05, 0.06, [2.4 * w, 1 * w, 0.35 * w], [2.4 * w, 1 * w, 0.35 * w]);
      s.ring(b, lerp(BEAM.r * 1.6, BEAM.r, clamp(v.beam.t / 1.7, 0, 1)), 0.16, [1.7 * w, 0.75 * w, 0.24 * w], 0, height);
    }
    if (on < 0.02) return;
    s.line(a, b, 1.5, BEAM.r * 1.15, [0.62 * on, 0.4 * on, 0.18 * on], [0.3 * on, 0.18 * on, 0.075 * on]);
    s.line(a, b, 0.8, BEAM.r * 0.6, [1.5 * on, 1.05 * on, 0.55 * on], [0.42 * on, 0.27 * on, 0.12 * on]);
    s.line(a, b, 0.28, 0.75, [5 * on, 3.9 * on, 2.4 * on], [0.8 * on, 0.56 * on, 0.3 * on]);
    const rows: [number, V3][] = [[0, [3.4, 2.5, 1.35]], [0.45, [2.3, 1.55, 0.72]], [0.82, [1.25, 0.72, 0.27]], [0.97, [1.5, 0.75, 0.22]], [1.12, [0, 0, 0]]],
      n = 34;
    const at = (i: number, r: number): V3 => {
      const u = (i / n) * Math.PI * 2,
        px = x + Math.cos(u) * r * BEAM.r,
        pz = z + Math.sin(u) * r * BEAM.r;
      return rel([px, height(px, pz) + 0.045, pz]);
    };
    for (let j = 0; j + 1 < rows.length; j++)
      for (let i = 0; i < n; i++) {
        const [r0, c0] = rows[j],
          [r1, c1] = rows[j + 1],
          p = at(i, r0),
          q = at(i + 1, r0),
          u = at(i + 1, r1),
          w = at(i, r1),
          k0 = mul(c0, on),
          k1 = mul(c1, on);
        s.put(p, k0), s.put(q, k0), s.put(u, k1);
        s.put(p, k0), s.put(u, k1), s.put(w, k1);
      }
  }
}
const NIL: V3 = [0, 0, 0];
/** Turned so that -y points along a direction. */
const hang = (d: V3): Q4 => {
  const from: V3 = [0, -1, 0],
    ax = cross(from, d),
    w = 1 + (from[0] * d[0] + from[1] * d[1] + from[2] * d[2]),
    l = Math.hypot(ax[0], ax[1], ax[2], w) || 1;
  return w < 1e-5 ? [1, 0, 0, 0] : [ax[0] / l, ax[1] / l, ax[2] / l, w / l];
};

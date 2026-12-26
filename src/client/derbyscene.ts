/**
 * Sportle Home Run Derby's 3D view: an original evening ballpark on the shared Scene renderer
 * (lighting, bloom, box/blob/text builders, capsule characters, sounds). The field is drawn in
 * the game's feet, scaled to metres for the renderer. Pitches and batted balls come from the
 * server's snapshots: the pitch from its release time and speed, the batted ball from the flight
 * path the server resolved, so the TV shows exactly the trajectory that was scored.
 */
import { Scene, palette } from "./scene.ts";
import { SURF } from "./surfaces.ts";
import { derbyMood } from "./looks.ts";
import type { Lighting } from "./renderer.ts";
import {
  CATCHER_Y,
  CONTACT_Y,
  FOUL_ANGLE,
  RELEASE,
  TARGETS,
  TUNING,
  WALL_H,
  flightAt,
  flightEnd,
  pitchAt,
  targetPos,
  wallDist,
} from "../shared/derby.ts";
import type { Derby, P3 } from "../shared/derby.ts";
import { clamp } from "../shared/types.ts";

type V = number[];
const FT = 0.3048;
/** World point (metres) of a field point in feet: x stays, center field runs toward −z, h is up. */
const W = (x: number, y: number, h: number): V => [x * FT, h * FT, -y * FT];
const lin = (c: V): [number, number, number] => [c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2];
const unit = (x: number, y: number, z: number): [number, number, number] => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};
const rad = (deg: number) => (deg * Math.PI) / 180;
const polar = (angle: number, dist: number) => ({ x: Math.sin(rad(angle)) * dist, y: Math.cos(rad(angle)) * dist });
/** A camera that sees the whole park (the shared one stops at 220 m). */
export function derbyCamera(aspect: number, eye: V, target: V, fov: number, shift: number) {
  const sub = (a: V, b: V) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const nrm = (a: V) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const crs = (a: V, b: V) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dt = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const z = nrm(sub(eye, target)),
    x = nrm(crs([0, 1, 0], z)),
    y = crs(z, x);
  const v = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dt(x, eye), -dt(y, eye), -dt(z, eye), 1];
  const f = 1 / Math.tan((fov * Math.PI) / 360),
    near = 0.25,
    far = 700;
  const p = [f / aspect, 0, 0, 0, 0, f, 0, 0, -shift, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) o[c * 4 + r] += p[i * 4 + r] * v[c * 4 + i];
  return o;
}
/** Evening sky, four light towers. */
const TOWERS = [
  { angle: -52, dist: 300 },
  { angle: -18, dist: 470 },
  { angle: 18, dist: 470 },
  { angle: 52, dist: 300 },
];
const LIGHT: Lighting = {
  sky: lin([0.05, 0.07, 0.17]),
  fogNear: 140,
  fogFar: 420,
  sunDir: unit(0.3, -0.9, 0.35),
  sunColor: [0.55, 0.6, 0.85],
  skyAmb: lin([0.16, 0.2, 0.36]).map((v) => v * 1.4 + 0.07) as [number, number, number],
  groundAmb: [0.06, 0.1, 0.05],
  spots: TOWERS.map((t) => {
    const p = polar(t.angle, t.dist);
    const pos = W(p.x, p.y, 150);
    const aim = W(p.x * 0.35, p.y * 0.35 + 40, 0);
    return {
      pos: pos as [number, number, number],
      dir: unit(aim[0] - pos[0], aim[1] - pos[1], aim[2] - pos[2]),
      color: [1.6, 1.55, 1.4] as [number, number, number],
      inner: 30,
      outer: 58,
      range: 150,
    };
  }),
  exposure: 1.05,
  bloom: 0.2,
};
const GRASS: V = [0.16, 0.42, 0.18],
  GRASS2: V = [0.13, 0.36, 0.15],
  DIRT: V = [0.55, 0.36, 0.22],
  WALLC: V = [0.08, 0.14, 0.3],
  NEON: V = [0.2, 0.95, 1],
  POLE: V = [1, 0.86, 0.18],
  SEAT: V = [0.12, 0.13, 0.2],
  BALL: V = [1, 1, 0.98];
const CROWD: V[] = [
  [0.86, 0.3, 0.32],
  [0.25, 0.55, 0.95],
  [0.95, 0.8, 0.3],
  [0.9, 0.9, 0.92],
  [0.35, 0.8, 0.5],
  [0.7, 0.4, 0.9],
];
const hash = (x: number, y: number) => {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
export class DerbyScene extends Scene {
  derby: Derby | null = null;
  /** Latest snapshot and when it arrived (performance.now), with its sim time. */
  snapAt = 0;
  reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  cam: { eye: V; target: V; fov: number } | null = null;
  lastFrameAt = 0;
  lastPhase = "";
  phaseAt = 0;
  lastPlay = -1;
  lastResult = -1;
  lastRelease = -1;
  contactFx: { at: number; p: P3; big: boolean } | null = null;
  burst: { at: number; target: number } | null = null;
  shake = 0;
  onResult: (d: Derby) => void = () => {};
  build() {
    this.vertices = [];
    this.fxv = [];
    this.mat = [0.15, 0, 0, 0];
    this.park();
    this.gl.setStatic(new Float32Array(this.vertices));
    this.vertices = [];
    this.gl.setStaticFx(new Float32Array(0));
    this.mat = [0.15, 0, 0, 0];
  }
  update(ds: Derby | any) {
    const d = ds as Derby;
    const now = performance.now();
    this.snapAt = now;
    if (d.phase !== this.lastPhase) {
      this.lastPhase = d.phase;
      this.phaseAt = now;
    }
    // Sounds and effects are tied to state changes (each once).
    const p = d.pitch;
    if (p && d.phase === "pitch" && p.id !== this.lastRelease) {
      this.lastRelease = p.id;
      this.click(900, 1, 0.12, 0.08, "lowpass");
    }
    const pl = d.play;
    if (pl && pl.pitchId !== this.lastPlay && pl.outcome !== "taken") {
      this.lastPlay = pl.pitchId;
      if (pl.flight) {
        const strong = pl.outcome === "hr" || (pl.flight.distance > 250 && pl.outcome === "inplay");
        this.batCrack(strong ? 1 : 0.55);
        this.contactFx = { at: now, p: { x: 0, y: CONTACT_Y, h: 3 }, big: strong };
        if (strong && !this.reduced) this.shake = 1;
      } else this.whoosh();
    }
    if (pl && d.phase === "result" && pl.pitchId !== this.lastResult) {
      this.lastResult = pl.pitchId;
      if (pl.outcome === "hr") {
        this.roar(pl.target ? 1.3 : 1);
        this.homerTune(pl.target);
        if (pl.target) this.burst = { at: now, target: d.activeTarget };
      } else if (pl.outcome === "inplay") this.roar(0.35);
      else if (pl.outcome === "foul") this.tone(330, 260, 0.25, 0.05, "triangle");
      this.onResult(d);
    }
    this.derby = d;
    this.state = null;
  }
  batCrack(k: number) {
    this.click(3400, 2.5, 0.05, 0.55 * k, "highpass");
    this.click(1200, 3, 0.07, 0.35 * k, "bandpass");
    this.tone(200, 90, 0.12, 0.12 * k, "triangle");
  }
  whoosh() {
    this.click(500, 0.7, 0.22, 0.12, "lowpass");
  }
  homerTune(target: boolean) {
    const notes = target ? [523, 659, 784, 1047, 1319] : [392, 523, 659, 784];
    notes.forEach((f, i) => setTimeout(() => this.tone(f, f * 1.01, 0.32, 0.06, "square"), i * 120));
  }
  // ——— Static park ———
  park() {
    this.dress(derbyMood());
    // Ground beyond everything (foul territory and outside).
    this.surf(SURF.turf, 0.1, 0);
    this.box(0, -0.06, -60, 400, 0.1, 400, [0.07, 0.15, 0.08]);
    // Outfield grass to the wall, mown in bands.
    for (let a = -FOUL_ANGLE - 3; a < FOUL_ANGLE + 3; a += 3) {
      const r0 = 0,
        a1 = a + 3;
      for (let band = 0; band < 8; band++) {
        const rA = (band / 8) * 1,
          rB = ((band + 1) / 8) * 1;
        const w0 = wallDist(a),
          w1 = wallDist(a1);
        const p00 = polar(a, rA * w0),
          p01 = polar(a1, rA * w1),
          p10 = polar(a, rB * w0),
          p11 = polar(a1, rB * w1);
        const col = band % 2 ? GRASS : GRASS2;
        this.tri(W(p00.x, p00.y, 0), W(p10.x, p10.y, 0), W(p11.x, p11.y, 0), col);
        this.tri(W(p00.x, p00.y, 0), W(p11.x, p11.y, 0), W(p01.x, p01.y, 0), col);
        void r0;
      }
    }
    // Infield: the dirt arc, then the infield grass square on top, the mound and the plate circle.
    this.surf(SURF.clay, 0.1);
    const up1 = 0.1,
      up2 = 0.2,
      up3 = 0.3;
    for (let a = -FOUL_ANGLE; a < FOUL_ANGLE; a += 5) {
      const p0 = polar(a, 96),
        p1 = polar(a + 5, 96);
      this.tri(W(0, 0, up1), W(p0.x, p0.y, up1), W(p1.x, p1.y, up1), DIRT);
    }
    const B = 90 / Math.SQRT2;
    const sq = [
      [0, 0],
      [B, B],
      [0, 2 * B],
      [-B, B],
    ].map(([x, y]) => [x * 0.86, y * 0.86 + 2 * B * 0.07]);
    this.surf(SURF.turf, 0.1);
    this.tri(W(sq[0][0], sq[0][1], up2), W(sq[1][0], sq[1][1], up2), W(sq[2][0], sq[2][1], up2), GRASS);
    this.tri(W(sq[0][0], sq[0][1], up2), W(sq[2][0], sq[2][1], up2), W(sq[3][0], sq[3][1], up2), GRASS);
    this.surf(SURF.clay, 0.1);
    this.disc(0, 0, 13, up3, DIRT);
    this.disc(0, 60.5, 9, up3, DIRT);
    this.with([0.05, 0, 0, this.rich ? SURF.clay : 0], () => this.blob(...(W(0, 60.5, 0) as [number, number, number]), 9 * FT, 0.25, 9 * FT, DIRT, 0, 4, 12));
    // Bases and the plate.
    this.material(0.4, 0.15);
    for (const [x, y] of [
      [B, B],
      [0, 2 * B],
      [-B, B],
    ])
      this.box(...(W(x, y, 0.4) as [number, number, number]), 0.38, 0.06, 0.38, palette.white);
    this.box(...(W(0, 0.6, 0.4) as [number, number, number]), 0.43, 0.03, 0.43, palette.white);
    // Batter's boxes.
    for (const s of [-1, 1]) this.outline(s * 3.4, 0.6, 4, 6, 0.42, palette.white);
    // Foul lines to the poles (chalk, glowing a little).
    this.material(0.2, 0.35);
    for (const s of [-1, 1]) {
      const end = polar(s * FOUL_ANGLE, wallDist(s * FOUL_ANGLE));
      const mid = W(end.x / 2, end.y / 2, 0.45);
      this.box(mid[0], mid[1], mid[2], 0.1, 0.02, Math.hypot(end.x, end.y) * FT, palette.white, 0, 0, -s * rad(FOUL_ANGLE));
    }
    // The outfield wall: padded, with a neon cap line; distance markers.
    const step = 2.5;
    for (let a = -FOUL_ANGLE; a < FOUL_ANGLE - 0.01; a += step) {
      const p0 = polar(a, wallDist(a)),
        p1 = polar(a + step, wallDist(a + step));
      const mx = (p0.x + p1.x) / 2,
        my = (p0.y + p1.y) / 2;
      const len = Math.hypot(p1.x - p0.x, p1.y - p0.y) + 0.4;
      const yaw = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      const c = W(mx, my, WALL_H / 2);
      this.surf(SURF.cloth, 0.3, 0);
      this.box(c[0], c[1], c[2], len * FT, WALL_H * FT, 1.2 * FT, WALLC, 0, 0, yaw);
      this.material(0.2, 1.6);
      const t = W(mx, my, WALL_H + 0.25);
      this.box(t[0], t[1], t[2], len * FT, 0.5 * FT, 1.4 * FT, NEON, 0, 0, yaw);
    }
    this.material(0.2, 0.9);
    for (const [a, label] of [
      [-FOUL_ANGLE + 2, "330"],
      [-22.5, "372"],
      [0, "405"],
      [22.5, "372"],
      [FOUL_ANGLE - 2, "330"],
    ] as [number, string][]) {
      // Along the wall's own curve, just in front of it.
      const q0 = polar(a - 1, wallDist(a - 1)),
        q1 = polar(a + 1, wallDist(a + 1));
      const p = polar(a, wallDist(a) - 1.6);
      this.facingText(label, p.x, p.y, 3.2, 0.32, palette.white, a, Math.atan2(q1.y - q0.y, q1.x - q0.x));
    }
    // Foul poles.
    this.material(0.3, 1.2);
    for (const s of [-1, 1]) {
      const p = polar(s * FOUL_ANGLE, wallDist(s * FOUL_ANGLE) + 1);
      const c = W(p.x, p.y, 35);
      this.box(c[0], c[1], c[2], 0.35, 70 * FT, 0.35, POLE);
      const f = W(p.x - s * 2.5, p.y - 2.5, 45);
      this.box(f[0], f[1], f[2], 0.06, 30 * FT, 1.1, POLE, 0, 0, s * rad(45));
    }
    // Stands beyond the wall and along the lines, with a scattered crowd.
    this.surf(SURF.wall, 0.15, 0);
    for (let a = -FOUL_ANGLE - 6; a < FOUL_ANGLE + 6; a += 5) {
      for (let row = 0; row < 7; row++) {
        const back = 22 + row * 14;
        const a0 = Math.max(-FOUL_ANGLE, Math.min(FOUL_ANGLE, a + 2.5));
        const p = polar(a + 2.5, wallDist(a0) + back);
        const h = 6 + row * 7;
        const c = W(p.x, p.y, h / 2);
        const yaw = -rad(a + 2.5);
        this.box(c[0], c[1], c[2], ((wallDist(a0) + back) * rad(5.2)) * FT, h * FT, 14 * FT, SEAT, 0, 0, yaw);
        for (let k = 0; k < 5; k++) {
          if (hash(a * 3 + row, k) < 0.35) continue;
          const pa = polar(a + 0.6 + k * 0.95, wallDist(a0) + back - 3);
          const hc = W(pa.x, pa.y, h + 1.6);
          this.box(hc[0], hc[1], hc[2], 0.5, 0.9, 0.5, CROWD[Math.floor(hash(k, a + row) * CROWD.length)]);
        }
      }
    }
    for (const s of [-1, 1])
      for (let along = 40; along < 300; along += 22)
        for (let row = 0; row < 5; row++) {
          // Along the foul line, set back into foul territory.
          const base = polar(s * FOUL_ANGLE, along);
          const out = 70 + row * 12;
          const nx = Math.cos(rad(FOUL_ANGLE)) * s,
            ny = -Math.sin(rad(FOUL_ANGLE));
          const px = base.x + nx * out,
            py = base.y + ny * out;
          const h = 4 + row * 5;
          const c = W(px, py, h / 2);
          this.box(c[0], c[1], c[2], 22 * FT, h * FT, 11 * FT, SEAT, 0, 0, s * rad(FOUL_ANGLE));
          for (let k = 0; k < 4; k++) {
            if (hash(along + row * 7, k + s) < 0.4) continue;
            const hc = W(px + (k - 1.5) * 4.4 * Math.cos(rad(FOUL_ANGLE)), py + (k - 1.5) * 4.4 * Math.sin(rad(FOUL_ANGLE)) * s, h + 1.6);
            this.box(hc[0], hc[1], hc[2], 0.5, 0.9, 0.5, CROWD[Math.floor(hash(k + row, along) * CROWD.length)]);
          }
        }
    // Light towers with glowing banks.
    for (const t of TOWERS) {
      const p = polar(t.angle, t.dist);
      const c = W(p.x, p.y, 75);
      this.material(0.4, 0);
      this.box(c[0], c[1], c[2], 1.2, 150 * FT, 1.2, [0.3, 0.32, 0.38]);
      this.material(0.2, 3);
      const l = W(p.x, p.y, 150);
      this.box(l[0], l[1], l[2], 9, 3, 0.8, [1, 0.97, 0.85], 0, 0, -rad(t.angle));
    }
    // Scoreboard frame beyond center field (the numbers are drawn live).
    this.material(0.3, 0);
    const sb = W(0, 540, 112);
    this.box(sb[0], sb[1], sb[2], 52, 18, 1, [0.04, 0.04, 0.07]);
    for (const s of [-1, 1]) {
      const leg = W(s * 60, 540, 41);
      this.box(leg[0], leg[1], leg[2], 1.4, 82 * FT, 1.4, [0.2, 0.2, 0.25]);
    }
    this.material(0.2, 1.4);
    const top = W(0, 540, 142);
    this.box(top[0], top[1] + 0.2, top[2] + 0.6, 52, 0.5, 0.2, NEON);
    // Inactive targets (the active one is drawn live).
    for (let i = 0; i < TARGETS.length; i++) this.targetRing(i, 0.5, 0.25);
    this.material(0.15);
  }
  disc(x: number, y: number, r: number, h: number, col: V) {
    const n = 24;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2,
        a1 = ((i + 1) / n) * Math.PI * 2;
      this.tri(W(x, y, h), W(x + Math.cos(a0) * r, y + Math.sin(a0) * r, h), W(x + Math.cos(a1) * r, y + Math.sin(a1) * r, h), col);
    }
  }
  outline(x: number, y: number, w: number, d: number, h: number, col: V) {
    const c = (px: number, py: number, sw: number, sd: number) => {
      const p = W(px, py, h);
      this.box(p[0], p[1], p[2], sw * FT, 0.02, sd * FT, col);
    };
    c(x - w / 2, y, 0.25, d);
    c(x + w / 2, y, 0.25, d);
    c(x, y - d / 2, w, 0.25);
    c(x, y + d / 2, w, 0.25);
  }
  /** Rotate (about the vertical) and move the vertices added since `start`. */
  place(start: number, x: number, h: number, z: number, yaw: number) {
    this.rich?.stand(x, h, z);
    const v = this.vertices,
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    for (let i = start; i < v.length; i += 13) {
      const px = v[i],
        pz = v[i + 2],
        nx = v[i + 3],
        nz = v[i + 5];
      v[i] = px * c + pz * s + x;
      v[i + 1] += h;
      v[i + 2] = -px * s + pz * c + z;
      v[i + 3] = nx * c + nz * s;
      v[i + 5] = -nx * s + nz * c;
    }
  }
  /** Lettering facing home plate at a field point (feet), `size` in metres per pixel. */
  facingText(s: string, x: number, y: number, h: number, size: number, col: V, angle: number, yaw = -rad(angle)) {
    const start = this.vertices.length;
    const w = this.text(s, 0, 0, 0, size, 1, 0, col, false);
    this.text(s, -w / 2, 0, 0, size, 1, 0, col);
    const p = W(x, y, h);
    this.place(start, p[0], p[1], p[2], yaw);
  }
  /** A target ring standing beyond the wall, facing home. */
  targetRing(i: number, glow: number, light: number, pulse = 0) {
    const t = TARGETS[i];
    const c = targetPos(t);
    const a = rad(t.angle);
    // Ring in the vertical plane facing home: across = horizontal at right angles to the line.
    const ax = Math.cos(a),
      ay = -Math.sin(a);
    const n = 28;
    const r = t.r * (1 + pulse * 0.05);
    this.material(0.2, glow);
    for (let k = 0; k < n; k++) {
      const th = (k / n) * Math.PI * 2;
      const px = c.x + ax * Math.cos(th) * r,
        py = c.y + ay * Math.cos(th) * r,
        ph = c.h + Math.sin(th) * r;
      const p = W(px, py, ph);
      this.box(p[0], p[1], p[2], 1.3, 1.3, 1.3, i === 1 ? [1, 0.55, 0.2].map((v) => v * light) : [0.35, 0.9, 1].map((v) => v * light));
    }
    // Support pole down to the stands.
    this.material(0.3, 0);
    const base = W(c.x, c.y, (c.h - t.r) / 2);
    this.box(base[0], base[1], base[2], 0.4, (c.h - t.r) * FT, 0.4, [0.25, 0.26, 0.3]);
  }
  // ——— Per frame ———
  /** Sim time now: the snapshot's time plus the time since it arrived. */
  simNow(now: number) {
    const d = this.derby;
    if (!d) return 0;
    const frozen = d.paused || d.phase === "lobby" || d.phase === "over";
    return d.time + (frozen ? 0 : Math.min(0.25, (now - this.snapAt) / 1000));
  }
  /** Where the ball is now (smooth between snapshots), or null. */
  ballNow(now: number): { p: P3; batted: boolean } | null {
    const d = this.derby;
    if (!d) return null;
    const t = this.simNow(now);
    const pl = d.play;
    if (pl?.flight && (d.phase === "inplay" || d.phase === "result")) {
      const ft = Math.min((t - pl.at) * TUNING.flightSpeed, flightEnd(pl.flight));
      return { p: flightAt(pl.flight, ft), batted: true };
    }
    const p = d.pitch;
    if (p && d.phase === "pitch") {
      const end = (CATCHER_Y - RELEASE.y) / (CONTACT_Y - RELEASE.y);
      return { p: pitchAt(p, clamp((t - p.releaseAt) / p.dur, 0, end)), batted: false };
    }
    if (p && d.phase === "result" && !pl?.flight) return { p: pitchAt(p, (CATCHER_Y - RELEASE.y) / (CONTACT_Y - RELEASE.y)), batted: false };
    return null;
  }
  render = () => {
    this.raf = requestAnimationFrame(this.render);
    const canvas = this.canvas,
      dpr = this.gl.scale;
    const w = Math.round(canvas.clientWidth * dpr),
      hgt = Math.round(canvas.clientHeight * dpr);
    if (w !== canvas.width || hgt !== canvas.height) {
      canvas.width = w;
      canvas.height = hgt;
    }
    const now = performance.now();
    const dt = clamp((now - (this.lastFrameAt || now)) / 1000, 0, 0.1);
    this.lastFrameAt = now;
    this.vertices = [];
    this.fxv = [];
    this.decals = [];
    this.tags = [];
    const d = this.derby;
    const ball = this.ballNow(now);
    this.players(d, now);
    if (ball) this.drawBall(ball.p, ball.batted);
    this.trail(d, now);
    this.liveTarget(d, now);
    // The board and the target's words change once a pitch at most: built into a cached layer
    // only when they change, not every frame (they were a third of the frame's geometry).
    const b = d?.batters[d.turn];
    const ti = d ? d.activeTarget : Math.floor(now / 2500) % 3;
    this.gl.layer("derby-board", [ti, b?.name, b?.score, b?.hrs, b?.streak, d?.pitchNo, d?.practiceLeft, d?.phase === "over"].join("|"), () => {
      const prev = this.vertices;
      this.vertices = [];
      this.scoreboard(d);
      this.targetWords(ti);
      const out = new Float32Array(this.vertices);
      this.vertices = prev;
      return out;
    });
    this.effects2(now);
    // ——— Camera ———
    const want = this.cameraFor(d, ball, now);
    const snap = !this.cam;
    if (!this.cam) this.cam = { eye: [...want.eye], target: [...want.target], fov: want.fov };
    const k = snap ? 1 : 1 - Math.exp(-dt * want.ease);
    for (let i = 0; i < 3; i++) {
      this.cam.eye[i] += (want.eye[i] - this.cam.eye[i]) * k;
      this.cam.target[i] += (want.target[i] - this.cam.target[i]) * k;
    }
    this.cam.fov += (want.fov - this.cam.fov) * k;
    const eye = [...this.cam.eye];
    if (this.shake > 0.01 && !this.reduced) {
      eye[0] += (Math.random() - 0.5) * 0.08 * this.shake;
      eye[1] += (Math.random() - 0.5) * 0.08 * this.shake;
      this.shake *= Math.exp(-dt * 6);
    }
    this.view = { eye, target: this.cam.target, fov: this.cam.fov, shift: want.shift } as never;
    const vp = derbyCamera(w / Math.max(1, hgt), eye, this.cam.target, this.cam.fov, want.shift);
    for (const [, el] of this.tagEls) el.style.display = "none";
    this.gl.frame(
      w,
      hgt,
      LIGHT,
      [{ rect: [0, 0, w, hgt], vp, eye, dynamic: new Float32Array(this.vertices), fx: new Float32Array(this.fxv), decals: this.decals }],
      this.postFx(now),
      now / 1000,
    );
  };
  postFx(now: number) {
    const p = this.fx.post(now);
    return { ...p, vignette: 0.45, focus: [0.5, 0.45] as [number, number] };
  }
  /** The baseball: bright, with a soft glow so it reads against the pitcher and the night sky. */
  drawBall(p: P3, batted: boolean) {
    const c = W(p.x, p.y, p.h);
    const r = batted ? 0.16 : 0.12;
    this.with([0.9, 0.5, 0.2], () => this.blob(c[0], c[1], c[2], r, r, r, BALL, 0, 6, 10));
    const prev = this.vertices;
    this.vertices = this.fxv;
    this.with([0.1, 1.6], () => this.blob(c[0], c[1], c[2], r * 2.2, r * 2.2, r * 2.2, [0.6, 0.6, 0.5], 0, 4, 8));
    this.fxv = this.vertices;
    this.vertices = prev;
    // Shadow on the field.
    if (p.h > 0.5) this.with([0.1, 0], () => this.blob(c[0], 0.06, c[2], 0.2 + p.h * 0.004, 0.003, 0.2 + p.h * 0.004, [0.04, 0.08, 0.04], 0, 2, 10));
  }
  /** The batted ball's path so far (strong contact), from the resolved flight. */
  trail(d: Derby | null, now: number) {
    const pl = d?.play;
    if (!d || !pl?.flight || !(d.phase === "inplay" || d.phase === "result")) return;
    if (!(pl.outcome === "hr" || pl.flight.distance > 250)) return;
    const ft = Math.min((this.simNow(now) - pl.at) * TUNING.flightSpeed, flightEnd(pl.flight));
    const fade = d.phase === "result" ? clamp(1 - (now - this.phaseAt) / 3500, 0, 1) : 1;
    if (fade <= 0) return;
    const pts: V[] = [];
    for (let t = 0; t <= ft; t += pl.flight.step) {
      const q = flightAt(pl.flight, t);
      pts.push(W(q.x, q.y, q.h));
    }
    const col: V = pl.target ? [1, 0.5, 0.2] : pl.outcome === "hr" ? [1, 0.92, 0.4] : [0.6, 0.9, 1];
    const prev = this.vertices;
    this.vertices = this.fxv;
    this.material(0.1, 1.1 * fade);
    const from = Math.max(0, pts.length - (this.reduced ? 12 : 40));
    for (let i = from; i + 1 < pts.length; i++) {
      const a = pts[i],
        b = pts[i + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (len < 0.01) continue;
      const ry = Math.atan2(b[0] - a[0], b[2] - a[2]);
      const rx = -Math.atan2(b[1] - a[1], Math.hypot(b[0] - a[0], b[2] - a[2]));
      const k = (i - from) / Math.max(1, pts.length - from);
      this.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 0.09, 0.09, len, col.map((v) => v * fade * (0.2 + 0.7 * k)), rx, 0, ry);
    }
    this.fxv = this.vertices;
    this.vertices = prev;
    this.material(0.15);
  }
  /** The active target: glowing, pulsing, labelled; a burst when it is hit. */
  liveTarget(d: Derby | null, now: number) {
    const i = d ? d.activeTarget : Math.floor(now / 2500) % 3;
    const pulse = this.reduced ? 0 : Math.sin(now / 220);
    const hit = this.burst && this.burst.target === i ? clamp(1 - (now - this.burst.at) / 2500, 0, 1) : 0;
    this.targetRing(i, 2.2 + pulse * 0.6 + hit * 4, 1.6 + hit, pulse);
    const t = TARGETS[i],
      c = targetPos(t);
    if (hit > 0) {
      // Target burst: an expanding ring of sparks in the target's plane.
      const prev = this.vertices;
      this.vertices = this.fxv;
      this.material(0.1, 2.5 * hit);
      const a = rad(t.angle),
        ax = Math.cos(a),
        ay = -Math.sin(a);
      const n = this.reduced ? 10 : 24;
      const r = t.r * (1 + (1 - hit) * 2.2);
      for (let k = 0; k < n; k++) {
        const th = (k / n) * Math.PI * 2;
        const p = W(c.x + ax * Math.cos(th) * r, c.y + ay * Math.cos(th) * r, c.h + Math.sin(th) * r);
        this.box(p[0], p[1], p[2], 0.8, 0.8, 0.8, [1, 0.6 + 0.4 * hit, 0.2]);
      }
      this.vertices = this.fxv;
      this.fxv = this.vertices;
      this.vertices = prev;
      this.material(0.15);
    }
  }
  /** "TARGET" and its points above and below the live target (drawn into the cached layer). */
  targetWords(i: number) {
    const t = TARGETS[i],
      c = targetPos(t);
    this.material(0.2, 1.4);
    this.facingText("TARGET", c.x, c.y, c.h + t.r + 4, 0.42, [1, 0.95, 0.6], t.angle);
    this.facingText("50", c.x, c.y, c.h - 2.2, 0.55, [1, 0.95, 0.6], t.angle);
    this.material(0.15);
  }
  /** The big board: pitch, score, home runs, streak. */
  scoreboard(d: Derby | null) {
    const b = d?.batters[d.turn];
    this.material(0.2, 1.3);
    const line1 = b ? `${b.name.toUpperCase().slice(0, 10)}` : "HOME RUN DERBY";
    const line2 = b && d ? `PTS ${b.score}  HR ${b.hrs}` : "SPORTLE";
    const line3 = b && d ? (d.practiceLeft > 0 && d.phase !== "over" ? "PRACTICE" : `PITCH ${Math.min(10, d.pitchNo + 1)}/10  STK ${b.streak}`) : "";
    const z = -540 * FT + 0.6;
    const row = (s: string, h: number, size: number, col: V) => {
      const w = this.text(s, 0, 0, 0, size, 1, 0, col, false);
      this.text(s, -w / 2, h * FT, z, size, 1, 0, col);
    };
    row(line1, 128, 0.5, palette.white);
    row(line2, 113, 0.55, [1, 0.85, 0.3]);
    if (line3) row(line3, 99, 0.42, [0.5, 0.95, 1]);
    this.material(0.15);
  }
  effects2(now: number) {
    const f = this.contactFx;
    if (!f) return;
    const age = (now - f.at) / 1000;
    if (age > 0.35) return;
    const prev = this.vertices;
    this.vertices = this.fxv;
    const c = W(f.p.x, f.p.y, f.p.h);
    const r = (f.big ? 0.9 : 0.5) * (0.3 + age * 3);
    this.with([0.1, (f.big ? 3 : 1.6) * (1 - age / 0.35)], () => this.blob(c[0], c[1], c[2], r, r, r, [1, 0.95, 0.7], 0, 4, 8));
    this.fxv = this.vertices;
    this.vertices = prev;
  }
  /** The pitcher's windup and delivery, and the batter's stance and swing. */
  players(d: Derby | null, now: number) {
    const t = this.simNow(now);
    // ——— Pitcher on the mound, facing home ———
    let arm = 0; // 0 set, 1 top of the windup, 2 released/follow-through
    let ballInHand = true;
    if (d) {
      const age = t - d.phaseAt;
      if (d.phase === "windup") arm = clamp(age / TUNING.windupTime, 0, 1) * 1.6;
      else if (d.phase === "pitch") {
        arm = 1.6 + clamp((t - (d.pitch?.releaseAt ?? t)) / 0.25, 0, 1) * 0.4;
        ballInHand = false;
      } else if (d.phase === "inplay" || d.phase === "result") {
        arm = 2;
        ballInHand = false;
      }
    }
    const lean = d && (d.phase === "pitch" || d.phase === "inplay") ? 0.2 : 0;
    let start = this.vertices.length;
    this.material(0.55);
    this.mascotBody(
      { team: 1, hand: "right", bot: true, id: "pitcher", outfit: "cap", body: [0.85, 0.85, 0.9] },
      { x: 0, y: 0, z: 0 },
      {
        swing: 0,
        pitch: 0,
        roll: 0,
        yaw: 0,
        moving: 0,
        server: false,
        owner: false,
        noRing: true,
        arms: (y0, col) => this.pitchArms(y0, col, arm, ballInHand),
      },
    );
    const mound = W(0, 60.5, 0.6);
    this.place(start, mound[0], mound[1], mound[2], Math.PI);
    void lean;
    // ——— Batter ———
    const b = d?.batters[d.turn];
    const hand = b?.hand ?? "right";
    const hs = hand === "right" ? 1 : -1;
    let swing = 0; // 0 stance → 1 contact → 2 follow-through
    if (d?.play && d.play.src !== "none" && (d.phase === "pitch" || d.phase === "inplay" || d.phase === "result")) {
      const since = t - d.play.at;
      swing = clamp(1 + since / 0.22, 0, 2);
      if (since < 0) swing = clamp(1 + since / 0.12, 0, 1);
    } else if (d?.phase === "pitch" && d.pitch) {
      // Loading as the ball comes in.
      swing = -clamp((t - d.pitch.releaseAt) / d.pitch.dur, 0, 1) * 0.15;
    }
    start = this.vertices.length;
    this.material(0.55);
    this.mascotBody(
      { team: 0, hand, bot: false, id: b?.id ?? "batter", outfit: "cap" },
      { x: 0, y: 0, z: 0 },
      {
        swing: 0,
        pitch: 0,
        roll: 0,
        yaw: 0,
        moving: 0,
        server: false,
        owner: true,
        noRing: true,
        cheer: d?.phase === "result" && d.play?.outcome === "hr" && t - d.phaseAt > 0.6 ? 1 : 0,
        arms: (y0, col) => this.batArms(y0, col, hs, swing),
      },
    );
    // RHB stands on the third-base side facing the plate (+x); LHB the mirror.
    const pos = W(-hs * 3.3, 0.8, 0.4);
    this.place(start, pos[0], pos[1], pos[2], hs > 0 ? -Math.PI / 2 : Math.PI / 2);
    // A low, crouched catcher behind the plate (kept small so the pitch stays in view).
    this.material(0.4);
    const ct = W(hs * 0.6, -3.6, 0);
    this.blob(ct[0], 0.42, ct[2], 0.26, 0.3, 0.24, [0.2, 0.22, 0.3], 0.05, 6, 10);
    this.blob(ct[0], 0.8, ct[2] + 0.02, 0.14, 0.14, 0.14, [0.15, 0.15, 0.2], 0, 6, 10);
    this.blob(ct[0] - 0.12, 0.62, ct[2] - 0.22, 0.12, 0.12, 0.08, [0.5, 0.3, 0.15], 0, 4, 6);
  }
  /** Throwing arm (right hand): `a` 0 set → 1.6 top of the windup → 2 follow-through. */
  pitchArms(y0: number, col: V, a: number, ball: boolean) {
    const sh: V = [0.3, y0 + 1.36, 0];
    // Angle of the arm in the vertical plane: down (0) → back and up (π·0.9) → over the top and forward.
    const ang = a <= 1.6 ? (a / 1.6) * Math.PI * 0.95 : Math.PI * 0.95 + ((a - 1.6) / 0.4) * Math.PI * 0.95;
    const hand: V = [sh[0] + 0.05, sh[1] - Math.cos(ang) * 0.62, sh[2] + Math.sin(ang) * 0.62];
    for (let i = 0; i <= 5; i++) {
      const k = i / 5;
      this.blob(sh[0] + (hand[0] - sh[0]) * k, sh[1] + (hand[1] - sh[1]) * k, sh[2] + (hand[2] - sh[2]) * k, 0.055, 0.055, 0.055, col, 0, 5, 7);
    }
    this.sphere(hand[0], hand[1], hand[2], 0.075, palette.white);
    if (ball) this.with([0.9, 0.4], () => this.sphere(hand[0], hand[1] + 0.02, hand[2] - 0.06, 0.05, BALL));
    // Glove arm.
    const gh: V = [-0.32, y0 + 1.15 + Math.min(1, a) * 0.15, -0.2];
    const gs: V = [-0.3, y0 + 1.36, 0];
    for (let i = 0; i <= 5; i++) {
      const k = i / 5;
      this.blob(gs[0] + (gh[0] - gs[0]) * k, gs[1] + (gh[1] - gs[1]) * k, gs[2] + (gh[2] - gs[2]) * k, 0.055, 0.055, 0.055, col, 0, 5, 7);
    }
    this.blob(gh[0], gh[1], gh[2], 0.11, 0.12, 0.08, [0.55, 0.32, 0.14], 0, 4, 6);
  }
  /**
   * Arms and bat in the batter's own frame (facing −z toward the plate; the pitcher is to the
   * batter's front side: −x for a right-hander). `s` −0.15 load … 0 stance … 1 contact … 2 finish.
   */
  batArms(y0: number, col: V, hs: number, s: number) {
    const lerp = (a: V, b: V, k: number): V => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    const nrm = (v: V): V => {
      const l = Math.hypot(v[0], v[1], v[2]) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    // Key poses: hands and bat direction.
    const stanceH: V = [hs * 0.22, y0 + 1.42, 0.05],
      stanceD: V = nrm([hs * 0.35, 0.85, 0.35]);
    const loadH: V = [hs * 0.3, y0 + 1.46, 0.12],
      loadD: V = nrm([hs * 0.55, 0.7, 0.45]);
    const hitH: V = [-hs * 0.05, y0 + 1.0, -0.32],
      hitD: V = nrm([-hs * 0.15, 0.03, -1]);
    const finH: V = [-hs * 0.28, y0 + 1.35, -0.05],
      finD: V = nrm([-hs * 0.2, 0.45, 0.9]);
    let hands: V, dir: V;
    if (s < 0) {
      const k = -s / 0.15;
      hands = lerp(stanceH, loadH, k);
      dir = nrm(lerp(stanceD, loadD, k));
    } else if (s <= 1) {
      // Through the zone: the bat sweeps flat around the body.
      const k = s * s;
      hands = lerp(loadH, hitH, k);
      const mid = nrm([hs * 0.9, 0.05, -0.3]);
      dir = k < 0.5 ? nrm(lerp(loadD, mid, k * 2)) : nrm(lerp(mid, hitD, (k - 0.5) * 2));
    } else {
      const k = Math.min(1, s - 1);
      hands = lerp(hitH, finH, k);
      const mid = nrm([-hs * 0.95, 0.15, -0.2]);
      dir = k < 0.5 ? nrm(lerp(hitD, mid, k * 2)) : nrm(lerp(mid, finD, (k - 0.5) * 2));
    }
    for (const sd of [-1, 1]) {
      const sh: V = [sd * 0.3, y0 + 1.36, -0.02];
      for (let i = 0; i <= 5; i++) {
        const k = i / 5;
        this.blob(sh[0] + (hands[0] - sh[0]) * k, sh[1] + (hands[1] - sh[1]) * k, sh[2] + (hands[2] - sh[2]) * k, 0.055, 0.055, 0.055, col, 0, 5, 7);
      }
    }
    this.sphere(hands[0], hands[1], hands[2], 0.08, palette.white);
    // The bat: thin handle to a thicker barrel (original glowing-edge style).
    this.with([0.7, 0.15, 0.2], () => {
      for (let i = 0; i <= 12; i++) {
        const k = i / 12;
        const r = 0.022 + 0.026 * Math.max(0, (k - 0.35) / 0.65);
        const L = 0.84 * k;
        this.blob(hands[0] + dir[0] * L, hands[1] + dir[1] * L, hands[2] + dir[2] * L, r, r, r, [0.82, 0.62, 0.36], 0, 3, 6);
      }
    });
  }
  cameraFor(d: Derby | null, ball: { p: P3; batted: boolean } | null, now: number): { eye: V; target: V; fov: number; shift: number; ease: number } {
    const shift = this.panelOpen ? 0.3 : 0;
    if (!d || d.phase === "lobby") {
      // Slow orbit over the park.
      const a = this.reduced ? 0.4 : now / 14000;
      const r = 200;
      return { eye: W(Math.sin(a) * r, -60 + Math.cos(a) * 60, 140), target: W(0, 230, 0), fov: 52, shift, ease: 1.2 };
    }
    const hand = d.batters[d.turn]?.hand ?? "right";
    const hs = hand === "right" ? 1 : -1;
    // Batting view: just behind and slightly beside the batter (on the batter's side).
    const bat = { eye: W(hs * 1.5, -24, 9.5), target: W(-hs * 0.4, 40, 2.5), fov: 44, shift, ease: 3 };
    if (d.phase === "over") return { eye: W(0, -70, 90), target: W(0, 260, 30), fov: 55, shift: 0, ease: 1 };
    const pl = d.play;
    if (ball?.batted && pl?.flight && pl.outcome !== "foul" && (d.phase === "inplay" || d.phase === "result")) {
      // Follow the ball toward the outfield, keeping the wall and the active target in view.
      const b = ball.p;
      const tp = targetPos(TARGETS[d.activeTarget]);
      const r = Math.max(60, Math.hypot(b.x, b.y));
      const dirx = b.x / r,
        diry = b.y / r;
      const back = this.reduced ? 160 : 120;
      const eye = W(b.x * 0.55 - dirx * back, b.y * 0.55 - diry * back, 40 + b.h * 0.35);
      const look = W(b.x * 0.75 + tp.x * 0.25, b.y * 0.75 + tp.y * 0.25, b.h * 0.7 + 10);
      return { eye, target: look, fov: 50, shift: 0, ease: this.reduced ? 1.6 : 2.6 };
    }
    if (ball?.batted && pl?.outcome === "foul") {
      const b = ball.p;
      return { eye: W(-hs * 10, -40, 30), target: W(b.x * 0.6, b.y * 0.6, b.h * 0.6), fov: 52, shift: 0, ease: 2 };
    }
    return bat;
  }
}

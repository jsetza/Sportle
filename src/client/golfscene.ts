/**
 * Sportle Golf's 3D view. Reuses the shared Scene (WebGL2 renderer, lighting, bloom, box/blob/text
 * builders, capsule characters, sounds, name tags) and draws a golf hole: one smooth terrain mesh
 * coloured by surface (so no two ground layers ever share a plane), water, trees, the flag and the
 * golfers. Ball positions come from the server's snapshots; the client only eases and animates.
 * Cameras: the hole fly-over, behind the golfer to aim, following the ball, a green view with the
 * slope shown, and an overhead map.
 */
import { Scene, palette } from "./scene.ts";
import { SURF } from "./surfaces.ts";
import { golfMood, golfSun } from "./looks.ts";
import { SnapClock } from "./snapclock.ts";
import type { Lighting } from "./renderer.ts";
import {
  CLUBS,
  FLYOVER_TIME,
  SEA_Y,
  WATER_Y,
  bearing,
  ellDist,
  fairwayDist,
  greenHeight,
  heightAt,
  holeOf,
  onTee,
  pastCliff,
  surfaceAt,
} from "../shared/golf.ts";
import type { CourseId, Golf, Golfer, GolfMode, Hole } from "../shared/golf.ts";
import { PADDLES, clamp } from "../shared/types.ts";

type V = number[];
export type GolfView = "auto" | "overhead";
export const GOLF_VIEW_LABELS: Record<GolfView, string> = { auto: "Auto", overhead: "Overhead map" };
const lin = (c: V): [number, number, number] => [c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2];
const unit = (x: number, y: number, z: number): [number, number, number] => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};
/** World position of a hole point: x stays, the hole runs toward -z, y is height. */
const W = (x: number, y: number, h: number): V => [x, h, -y];
/** Golf needs a long view: the shared camera stops at 220 m, so this one sees ~1.4 km. */
export function golfCamera(aspect: number, eye: V, target: V, fov: number, shift: number) {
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
    near = 0.35,
    far = 1400;
  const p = [f / aspect, 0, 0, 0, 0, f, 0, 0, -shift, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) o[c * 4 + r] += p[i * 4 + r] * v[c * 4 + i];
  return o;
}
export function golfLight(course: CourseId, mode: GolfMode): Lighting {
  const sea = course === "gull" && mode === "course";
  return {
    sky: lin(sea ? [0.56, 0.74, 0.9] : [0.5, 0.72, 0.95]),
    fogNear: 160,
    fogFar: sea ? 900 : 1000,
    sunDir: unit(-0.4, -0.85, sea ? 0.35 : -0.3),
    sunColor: sea ? [2.0, 1.92, 1.8] : [2.15, 2.02, 1.8],
    skyAmb: lin(sea ? [0.56, 0.74, 0.9] : [0.5, 0.72, 0.95]).map((v) => v * 0.7 + 0.06) as [number, number, number],
    groundAmb: [0.1, 0.16, 0.06],
    spots: [],
    exposure: 1.0,
    bloom: 0.05,
  };
}
type Look = { rough: V; rough2: V; fair: V; fair2: V; green: V; tee: V; sand: V; bed: V; far: V; cliff: V; leaf: V[]; trunk: V };
const LOOKS: Record<CourseId, Look> = {
  maple: {
    rough: [0.2, 0.43, 0.15],
    rough2: [0.25, 0.48, 0.17],
    fair: [0.36, 0.67, 0.25],
    fair2: [0.31, 0.6, 0.21],
    green: [0.43, 0.78, 0.32],
    tee: [0.4, 0.72, 0.29],
    sand: [0.93, 0.86, 0.66],
    bed: [0.16, 0.28, 0.22],
    far: [0.18, 0.38, 0.14],
    cliff: [0.5, 0.45, 0.38],
    leaf: [
      [0.14, 0.36, 0.12],
      [0.2, 0.42, 0.13],
      [0.62, 0.34, 0.1],
      [0.75, 0.52, 0.12],
    ],
    trunk: [0.36, 0.24, 0.14],
  },
  gull: {
    rough: [0.44, 0.52, 0.24],
    rough2: [0.52, 0.56, 0.3],
    fair: [0.38, 0.64, 0.27],
    fair2: [0.33, 0.57, 0.23],
    green: [0.42, 0.75, 0.33],
    tee: [0.38, 0.68, 0.28],
    sand: [0.92, 0.84, 0.62],
    bed: [0.2, 0.3, 0.3],
    far: [0.46, 0.5, 0.26],
    cliff: [0.56, 0.5, 0.42],
    leaf: [
      [0.13, 0.3, 0.16],
      [0.18, 0.34, 0.18],
    ],
    trunk: [0.32, 0.24, 0.17],
  },
};
const hash = (x: number, y: number) => {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
export class GolfScene extends Scene {
  mode: GolfMode = "course";
  course: CourseId = "maple";
  holeNo = 0;
  hole: Hole = holeOf({ mode: "course", course: "maple", hole: 0 });
  golf: Golf | null = null;
  snaps: { g: Golf; at: number }[] = [];
  /** Snapshots on the server's clock, so the ball flies smoothly however they arrive. */
  clock = new SnapClock<Golf>();
  lastCurAt = 0;
  viewMode2: GolfView = "auto";
  phaseSeen = { phase: "", at: 0 };
  cam: { eye: V; target: V; fov: number } | null = null;
  lastFrameAt = 0;
  lastShotAt = -1;
  lastShots = -1;
  lastBounces = 0;
  lastPhase = "";
  /** Live ball trail (world points) for the glow line. */
  trailPts: V[] = [];
  led: { word: string; at: number } | null = null;
  onShot: (g: Golf) => void = () => {};
  setHole(mode: GolfMode, course: CourseId, n: number) {
    if (mode === this.mode && course === this.course && n === this.holeNo && this.hole) return;
    this.mode = mode;
    this.course = course;
    this.holeNo = n;
    this.hole = holeOf({ mode, course, hole: n });
    this.cam = null;
    this.build();
  }
  update(gs: Golf | any, serverTime?: number) {
    const g = gs as Golf;
    const now = performance.now();
    this.clock.push(g, serverTime);
    this.snaps.push({ g, at: now });
    if (this.snaps.length > 4) this.snaps.shift();
    if (g.mode !== this.mode || g.course !== this.course || g.hole !== this.holeNo) this.setHole(g.mode, g.course, g.hole);
    if (g.phase !== this.phaseSeen.phase) {
      this.phaseSeen = { phase: g.phase, at: now };
      if (g.phase === "flyover" || g.phase === "aim") this.cam = null;
    }
    // Sounds: the strike, bounces, the cup, water and the crowd.
    if (g.shots !== this.lastShots) {
      if (this.lastShots >= 0 && g.phase === "flight" && g.shot) {
        this.trailPts = [];
        const putt = g.shot.putt;
        this.tone(putt ? 900 : 260, putt ? 700 : 120, putt ? 0.06 : 0.12, putt ? 0.05 : 0.12, "triangle");
        this.click(putt ? 2400 : 3600, 3, putt ? 0.03 : 0.06, putt ? 0.15 : 0.35, "highpass");
      }
      this.lastShots = g.shots;
      this.lastBounces = 0;
    }
    if (g.ball && g.phase === "flight") {
      const b = g.ball.bounces % 100;
      if (b > this.lastBounces) this.click(500 + Math.random() * 200, 2, 0.05, 0.18, "bandpass");
      this.lastBounces = b;
      if (g.ball.phase === "holed" && this.lastPhase !== "holed") this.cupSound();
      if (g.ball.phase === "water" && this.lastPhase !== "water") this.splash();
      this.lastPhase = g.ball.phase;
    } else this.lastPhase = "";
    if (g.shot && g.phase === "result" && g.shot.at !== this.lastShotAt) {
      this.lastShotAt = g.shot.at;
      const c = g.shot.callout;
      if (c) this.led = { word: c === "HOLE IN ONE" ? "ACE!" : c.split(" ")[0], at: now };
      if (c === "HOLE IN ONE" || c === "EAGLE" || c === "ALBATROSS") this.roar(1);
      else if (c === "BIRDIE" || c === "IN THE HOLE" || c === "GREAT SHOT") this.claps(1);
      else if (c === "PAR" || c === "ON THE GREEN" || c === "NICE SHOT") this.claps(0.5);
      if (c === "SPLASH" && this.lastPhase !== "water") this.splash();
      this.onShot(g);
    }
    this.golf = g;
    this.state = null;
  }
  cupSound() {
    for (let i = 0; i < 3; i++) setTimeout(() => this.click(1500 - i * 300, 4, 0.04, 0.2, "bandpass"), i * 70);
    this.tone(420, 300, 0.2, 0.07, "triangle");
  }
  splash() {
    for (let i = 0; i < 4; i++) setTimeout(() => this.click(700 + Math.random() * 900, 0.8, 0.18, 0.18, "lowpass"), i * 40);
  }
  /** Polite applause: a patter of soft claps. */
  claps(level: number) {
    const n = Math.round(10 + level * 22);
    for (let i = 0; i < n; i++) setTimeout(() => this.click(1300 + Math.random() * 1500, 1.4, 0.025, 0.05 + Math.random() * 0.05 * level, "bandpass"), Math.random() * (700 + level * 900));
  }
  // ——— Static build: the terrain, water, trees, tee markers, gallery and boards ———
  build() {
    this.vertices = [];
    this.fxv = [];
    this.mat = [0.15, 0, 0, 0];
    const h = this.hole ?? holeOf({ mode: "course", course: "maple", hole: 0 });
    const course = this.course ?? "maple";
    this.dress(golfMood(course === "gull" && h.par > 0), { r: 30, back: 90, far: 200, snap: true, aim: true });
    this.holeStatic(h, course);
    this.gl.setStatic(new Float32Array(this.vertices));
    this.vertices = [];
    this.gl.setStaticFx(new Float32Array(0));
    this.mat = [0.15, 0, 0, 0];
  }
  holeStatic(h: Hole, course: CourseId) {
    const look = LOOKS[course] ?? LOOKS.maple;
    this.terrain(h, look);
    this.waterSurfaces(h);
    // Tee markers and the tee box edge.
    this.material(0.5, 0.05);
    if (h.par) for (const s of [-1, 1]) this.blob(s * 3.2, heightAt(h, s * 3.2, 0.5) + 0.12, -0.5, 0.13, 0.13, 0.13, s < 0 ? palette.blue : palette.red, 0, 6, 8);
    // Trees.
    this.material(0.2, 0, 0);
    for (const t of h.trees) this.tree(h, t.x, t.y, t.r, t.h, look);
    this.material(0.2, 0, 0);
    // Gallery by the green (and along the range): capsule spectators behind a rope.
    this.gallery(h);
    // Driving range boards.
    if (h.markers)
      for (const d of h.markers) {
        const x = (d / 50) % 2 ? -34 : 34;
        const z = heightAt(h, x, d);
        this.material(0.3, 0);
        this.box(x, z + 1.2, -d, 0.12, 2.4, 0.12, [0.9, 0.9, 0.92]);
        this.box(x, z + 2.5, -d, 4.2, 1.6, 0.14, [0.08, 0.3, 0.16]);
        this.material(0.2, 0.9);
        this.text(String(d), x - (String(d).length * 6 * 0.16) / 2, z + 2.0, -d + 0.08, 0.16, 1, 0, palette.white);
        this.material(0.15);
      }
    // Big LED board by the tee (the hole number; the live board is drawn per frame).
    if (h.par) {
      const bx = -11,
        by = -4;
      const bz = heightAt(h, bx, by);
      this.material(0.3, 0, 0);
      for (const s of [-1, 1]) this.box(bx + s * 2.4, bz + 1.6, -by, 0.18, 3.2, 0.18, [0.15, 0.15, 0.18]);
      this.box(bx, bz + 3.6, -by - 0.02, 5.6, 2.6, 0.2, [0.05, 0.05, 0.07]);
    }
    this.material(0.15);
  }
  /** One heightfield: fine 2 m cells over the hole, coarser out to the horizon; colours by surface. */
  terrain(h: Hole, look: Look) {
    const b = h.bounds;
    const xs: number[] = [],
      ys: number[] = [];
    const axis = (lo: number, hi: number, out: number[]) => {
      for (let v = lo - 420; v < lo - 60; v += 30) out.push(v);
      for (let v = lo - 60; v < lo; v += 6) out.push(v);
      for (let v = lo; v < hi; v += 2) out.push(v);
      for (let v = hi; v < hi + 60; v += 6) out.push(v);
      for (let v = hi + 60; v <= hi + 420; v += 30) out.push(v);
    };
    axis(b.x0, b.x1, xs);
    axis(b.y0, b.y1, ys);
    const nx = xs.length,
      ny = ys.length;
    const H = new Float32Array(nx * ny);
    const C: V[] = new Array(nx * ny);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const x = xs[i],
          y = ys[j];
        const out = Math.max(b.x0 - x, x - b.x1, b.y0 - y, y - b.y1, 0);
        let z = heightAt(h, x, y);
        // Rolling hills beyond the course (and the sea floor beyond a cliff).
        if (out > 0 && pastCliff(h, x, y) <= 0) z += clamp(out / 120, 0, 1) ** 1.4 * (8 + 14 * hash(Math.floor(x / 90), Math.floor(y / 90))) * (0.6 + 0.4 * Math.sin(x * 0.011 + y * 0.007));
        H[j * nx + i] = z;
        C[j * nx + i] = this.groundColor(h, look, x, y, out, z);
      }
    const at = (i: number, j: number) => W(xs[i], ys[j], H[j * nx + i]);
    const normal = (i: number, j: number) => {
      const i0 = Math.max(0, i - 1),
        i1 = Math.min(nx - 1, i + 1),
        j0 = Math.max(0, j - 1),
        j1 = Math.min(ny - 1, j + 1);
      const dzdx = (H[j * nx + i1] - H[j * nx + i0]) / (xs[i1] - xs[i0] || 1);
      const dzdy = (H[j1 * nx + i] - H[j0 * nx + i]) / (ys[j1] - ys[j0] || 1);
      // World: x = x, z = -y.
      return unit(-dzdx, 1, dzdy);
    };
    this.material(0.08, 0, 0);
    for (let j = 0; j + 1 < ny; j++)
      for (let i = 0; i + 1 < nx; i++) {
        const q = [
          [i, j],
          [i + 1, j],
          [i + 1, j + 1],
          [i, j + 1],
        ];
        // Greens get a touch of sheen.
        const c0 = C[j * nx + i],
          g = c0 === look.green;
        if (this.rich) this.surf(c0 === look.sand || c0 === look.bed ? SURF.sand : g || c0 === look.tee ? SURF.felt : pastCliff(h, xs[i], ys[j]) > 0 ? SURF.rock : surfaceAt(h, xs[i], ys[j]) === "fairway" ? SURF.turf : SURF.grass, 0.08);
        else if (g) this.material(0.3, 0, 0);
        for (const tri of [
          [0, 2, 1],
          [0, 3, 2],
        ])
          for (const k of tri) {
            const [a, c] = q[k];
            this.vertex(at(a, c), normal(a, c), C[c * nx + a]);
          }
        if (g) this.material(0.08, 0, 0);
      }
  }
  groundColor(h: Hole, look: Look, x: number, y: number, out: number, z: number): V {
    const pc = pastCliff(h, x, y);
    if (pc > 0) return z < SEA_Y + 0.5 ? [0.72, 0.66, 0.5] : look.cliff.map((v, i) => v * (0.85 + 0.15 * hash(x, y)) * (i === 2 ? 0.95 : 1));
    if (out > 0) return out > 30 ? look.far : look.rough.map((v, i) => v * 0.9 + look.far[i] * 0.1);
    const s = surfaceAt(h, x, y);
    const n = 0.92 + 0.08 * hash(Math.floor(x / 3), Math.floor(y / 3));
    if (s === "green") return look.green;
    if (s === "sand") return look.sand;
    if (s === "water") return look.bed;
    if (s === "tee") return look.tee;
    if (s === "fairway") return (Math.floor(y / 12) % 2 ? look.fair : look.fair2).map((v) => v * (0.97 + 0.03 * n));
    // Rough: darker the further from the fairway; a lighter fringe right by the green.
    if (ellDist(h.green, x, y) < 1.25) return look.fair;
    const fd = h.fairway.length ? fairwayDist(h, x, y) : 20;
    const k = clamp(fd / 18, 0, 1);
    return look.rough2.map((v, i) => (v * (1 - k) + look.rough[i] * k) * n);
  }
  waterSurfaces(h: Hole) {
    this.surf(SURF.water, 0.9, 0.05);
    const col: V = [0.14, 0.42, 0.62];
    for (const w of h.water) {
      const n = 40,
        c = Math.cos(w.a ?? 0),
        s = Math.sin(w.a ?? 0);
      const pt = (k: number, r = 1.04): V => {
        const a = (k / n) * Math.PI * 2;
        const lx = Math.cos(a) * w.rx * r,
          ly = Math.sin(a) * w.ry * r;
        return W(w.x + lx * c - ly * s, w.y + lx * s + ly * c, WATER_Y);
      };
      const ctr = W(w.x, w.y, WATER_Y);
      for (let k = 0; k < n; k++) {
        this.vertex(ctr, [0, 1, 0], col);
        this.vertex(pt(k + 1), [0, 1, 0], col);
        this.vertex(pt(k), [0, 1, 0], col);
      }
    }
    if (h.sea) {
      // The sea: a wide plane below the cliffs out to the horizon.
      const s = h.sea.side;
      const x0 = h.sea.x - 4 * s,
        x1 = h.sea.x + 1500 * s;
      const y0 = h.bounds.y0 - 600,
        y1 = h.bounds.y1 + 600;
      const sea: V = [0.1, 0.36, 0.55];
      const q = [W(x0, y0, SEA_Y), W(x1, y0, SEA_Y), W(x1, y1, SEA_Y), W(x0, y1, SEA_Y)];
      for (const t of s > 0 ? [[0, 2, 1], [0, 3, 2]] : [[0, 1, 2], [0, 2, 3]]) for (const k of t) this.vertex(q[k], [0, 1, 0], sea);
    }
  }
  tree(h: Hole, x: number, y: number, r: number, ht: number, look: Look) {
    const z = heightAt(h, x, y);
    const k = hash(x, y);
    this.surf(SURF.wood, 0.05);
    this.box(x, z + ht * 0.25, -y, r * 0.22, ht * 0.5, r * 0.22, look.trunk);
    this.surf(SURF.leaves, 0.05);
    const from = this.vertices.length,
      more = this.rich ? 3 : 0;
    const leaf = look.leaf[Math.floor(k * look.leaf.length)];
    if (this.course === "gull") {
      // Seaside pines: stacked cones of blobs.
      for (let i = 0; i < 3; i++) this.blob(x, z + ht * (0.45 + i * 0.2), -y, r * (1 - i * 0.25), ht * 0.14, r * (1 - i * 0.25), leaf.map((v) => v * (0.9 + i * 0.08)), 0, 4, 8 + more);
      this.rough(from, r * 0.12);
      return;
    }
    this.blob(x, z + ht * 0.62, -y, r, ht * 0.32, r, leaf, 0, 5 + more, 9 + more);
    this.blob(x + r * 0.35, z + ht * 0.78, -y + r * 0.2, r * 0.7, ht * 0.22, r * 0.7, leaf.map((v) => v * 1.1), 0, 4 + more, 8 + more);
    if (more) this.blob(x - r * 0.4, z + ht * 0.7, -y - r * 0.25, r * 0.62, ht * 0.2, r * 0.62, leaf.map((v) => v * 0.92), 0, 6, 10);
    this.rough(from, r * 0.13);
  }
  gallery(h: Hole) {
    if (!h.par && !h.markers) return;
    const g = h.green;
    const rnd = (i: number) => hash(i * 3.1 + g.x, i * 7.7 + g.y);
    this.material(0.4, 0, 0);
    const spots: [number, number][] = [];
    if (h.markers) for (let i = 0; i < 18; i++) spots.push([-9 - rnd(i) * 4, -6 - i * 1.4]);
    else
      for (let i = 0; i < 26; i++) {
        const a = Math.PI * (0.15 + 0.7 * (i / 25)) * (i % 2 ? 1 : -1) + Math.PI / 2;
        const rr = 1.5 + rnd(i) * 0.2;
        const x = g.x + Math.cos(a) * g.rx * rr,
          y = g.y + Math.sin(a) * g.ry * rr * 0.9 - 4;
        const s = surfaceAt(h, x, y);
        if (s !== "rough" || h.trees.some((t) => Math.hypot(t.x - x, t.y - y) < t.r + 1)) continue;
        spots.push([x, y]);
      }
    spots.forEach(([x, y], i) => {
      const z = heightAt(h, x, y);
      const shirt = [palette.blue, palette.red, palette.orange, palette.white, palette.gold][Math.floor(rnd(i + 40) * 5)];
      this.blob(x, z + 0.55, -y, 0.2, 0.32, 0.17, shirt, 0.3, 4, 6);
      this.blob(x, z + 1.12, -y, 0.12, 0.13, 0.12, [0.86, 0.7, 0.56], 0, 4, 6);
    });
    this.material(0.15);
  }
  // ——— Per frame ———
  /**
   * The ball on the server's clock (see snapclock.ts): interpolated between the snapshots around
   * the render time, carried along its velocity only when the next one is late. Everything else
   * comes from the newest snapshot.
   */
  private current(now: number) {
    const last = this.snaps[this.snaps.length - 1];
    if (!last) return null;
    const g = last.g;
    const dt = Math.min(0.1, (now - (this.lastCurAt || now)) / 1000);
    this.lastCurAt = now;
    const br = this.clock.bracket(this.clock.time(now, dt), 0.06);
    const moving = (x: Golf) => !!x.ball && x.phase === "flight" && (x.ball.phase === "air" || x.ball.phase === "roll");
    if (!br || !moving(g) || br.b !== g && (br.b.hole !== g.hole || br.b.turn !== g.turn)) return { g, ball: g.ball };
    const { a, b: c, k, ahead } = br;
    const nb = c.ball!;
    if (a !== c && moving(a) && a.ball) {
      const p = a.ball;
      return { g, ball: { ...nb, x: p.x + (nb.x - p.x) * k, y: p.y + (nb.y - p.y) * k, h: p.h + (nb.h - p.h) * k } };
    }
    return { g, ball: moving(c) ? { ...nb, x: nb.x + nb.vx * ahead, y: nb.y + nb.vy * ahead, h: nb.h + nb.vh * ahead } : g.ball };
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
    const cur = this.current(now);
    const g = cur?.g ?? null;
    const h = this.hole;
    const pin = g ? g.pin : h.pin;
    // ——— Flag, cup ———
    this.flag(h, pin, g ? g.wind : { x: 2, y: 1 }, now, g);
    // ——— Balls and golfers ———
    const up = g ? g.players[g.turn] : undefined;
    let ballW: V | null = null;
    if (g && cur) {
      for (const p of g.players) {
        if (g.mode === "course" && (p.holed || p.picked) && p !== up) continue;
        const flying = p === up && g.phase === "flight" && cur.ball;
        if (!flying && !(g.mode === "course" && p.holed)) this.ballAt(h, p.x, p.y, null, ballColor(p));
      }
      if (cur.ball && (g.phase === "flight" || g.phase === "result") && up && !(g.phase === "result" && cur.ball.phase !== "air")) {
        const b = cur.ball;
        if (b.phase !== "holed" && b.phase !== "water" && b.phase !== "ob") {
          ballW = W(b.x, b.y, b.h);
          this.ballAt(h, b.x, b.y, b.h, ballColor(up));
        }
        if (g.phase === "flight") {
          const lp = this.trailPts[this.trailPts.length - 1];
          const np = W(b.x, b.y, b.h + 0.1);
          if (!lp || Math.hypot(np[0] - lp[0], np[1] - lp[1], np[2] - lp[2]) > 1.2) this.trailPts.push(np);
        }
      }
      this.drawTrail(g, now);
      this.drawGolfers(g, up, now);
      if (g.phase === "aim" && up) this.aimLine(g, up, now);
      if (up && (g.phase === "aim" || g.phase === "flight") && up.lie === "green" && up.club === "putter") this.slopeGrid(h, pin, now);
      this.board(g, h, now);
    }
    // ——— Camera ———
    const want = this.cameraFor(g, cur?.ball ?? null, up, now);
    const snap = !this.cam;
    if (!this.cam) this.cam = { eye: [...want.eye], target: [...want.target], fov: want.fov };
    const k = snap || want.snap ? 1 : 1 - Math.exp(-dt * want.ease);
    for (let i = 0; i < 3; i++) {
      this.cam.eye[i] += (want.eye[i] - this.cam.eye[i]) * k;
      this.cam.target[i] += (want.target[i] - this.cam.target[i]) * k;
    }
    this.cam.fov += (want.fov - this.cam.fov) * k;
    // Keep the camera above the ground.
    const ex = this.cam.eye[0],
      ey = -this.cam.eye[2];
    const gz = heightAt(h, ex, ey);
    if (this.cam.eye[1] < gz + 1.2) this.cam.eye[1] = gz + 1.2;
    this.view = { eye: this.cam.eye, target: this.cam.target, fov: this.cam.fov, shift: want.shift } as never;
    const vp = golfCamera(w / Math.max(1, hgt), this.cam.eye, this.cam.target, this.cam.fov, want.shift);
    const seen = new Set<string>();
    this.placeTags(vp, 0, canvas.clientWidth, 0, seen);
    for (const [key, el] of this.tagEls) if (!seen.has(key)) el.style.display = "none";
    void ballW;
    this.gl.frame(
      w,
      hgt,
      this.rich ? golfSun(golfLight(this.course, this.mode)) : golfLight(this.course, this.mode),
      [{ rect: [0, 0, w, hgt], focus: this.rich ? this.shadeAt() : undefined, vp, eye: this.cam.eye, dynamic: new Float32Array(this.vertices), fx: new Float32Array(this.fxv), decals: this.decals }],
      this.postFx(now),
      now / 1000,
    );
  };
  /** Shadows are drawn round the point on the ground some 18 m ahead of the camera. */
  shadeAt(): [number, number, number] {
    const { eye, target } = this.cam!,
      dx = target[0] - eye[0],
      dz = target[2] - eye[2],
      k = Math.min(1, 18 / (Math.hypot(dx, dz) || 1));
    const x = eye[0] + dx * k,
      z = eye[2] + dz * k;
    return [x, heightAt(this.hole, x, -z), z];
  }
  /** Pin, flag waving downwind, and the cup. */
  flag(h: Hole, pin: { x: number; y: number }, wind: { x: number; y: number }, now: number, g: Golf | null) {
    const z = heightAt(h, pin.x, pin.y);
    this.with([0.2, 0], () => this.blob(pin.x, z + 0.005, -pin.y, 0.11, 0.004, 0.11, [0.03, 0.03, 0.04], 0, 2, 14));
    // Pulled out for a short putt? Keep it in: the flag helps see the cup from far.
    const pole = 2.3;
    this.material(0.6, 0.1);
    this.box(pin.x, z + pole / 2, -pin.y, 0.035, pole, 0.035, palette.white);
    const ws = Math.hypot(wind.x, wind.y);
    const dir = ws > 0.2 ? Math.atan2(wind.x, wind.y) : 0.6;
    const len = 0.85,
      segs = 8;
    const flagCol: V = this.course === "gull" ? palette.orange : palette.red;
    this.material(0.3, 0.25);
    for (let i = 0; i < segs; i++) {
      const t = (i + 0.5) / segs;
      const flap = Math.sin(now / (160 - Math.min(80, ws * 12)) - t * 5) * 0.09 * t * (0.4 + Math.min(1, ws / 5));
      const droop = (1 - Math.min(1, ws / 3)) * t * 0.25;
      const fx = pin.x + Math.sin(dir) * len * t + Math.cos(dir) * flap,
        fy = pin.y + Math.cos(dir) * len * t - Math.sin(dir) * flap;
      this.box(fx, z + pole - 0.27 - droop, -fy, 0.12, 0.5, 0.12, flagCol, 0, 0, -dir);
    }
    if (g?.mode === "putting") {
      this.material(0.2, 0.8);
      this.ring(pin.x, -pin.y, 0.45, palette.ball, z + 0.03, 0.04, 24);
    }
    this.material(0.15);
  }
  ballAt(h: Hole, x: number, y: number, hh: number | null, col: V) {
    const ground = heightAt(h, x, y);
    const z = hh === null ? ground : hh;
    const r = 0.09;
    // Shadow on the ground (gets wider and fainter as the ball climbs).
    const up = Math.max(0, z - ground);
    this.with([0.1, 0], () => this.blob(x, ground + 0.02, -y, 0.12 + up * 0.02, 0.003, 0.12 + up * 0.02, [0.05, 0.08, 0.04], 0, 2, 10));
    this.with([0.9, 0.18, 0.2], () => this.blob(x, z + r, -y, r, r, r, col, 0, 6, 10));
    // A glow halo so the ball reads from far away.
    this.with([0.1, 1.4], () => this.blob(x, z + r, -y, r * 0.55, r * 0.55, r * 0.55, [1, 1, 0.92], 0, 3, 6));
  }
  /** The ball's path so far as a glowing ribbon. */
  drawTrail(g: Golf, now: number) {
    const pts = this.trailPts;
    if (!(g.phase === "flight" || g.phase === "result") || pts.length < 2) return;
    const col: V = [1, 0.95, 0.55];
    const fade = g.phase === "result" ? clamp(1 - (now - this.phaseSeen.at) / 2000, 0, 1) : 1;
    if (fade <= 0) return;
    const prev = this.vertices;
    this.vertices = this.fxv;
    this.material(0.1, 0.9 * fade);
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i],
        b = pts[i + 1];
      const mx = (a[0] + b[0]) / 2,
        my = (a[1] + b[1]) / 2,
        mz = (a[2] + b[2]) / 2;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const ry = Math.atan2(b[0] - a[0], b[2] - a[2]);
      const rx = -Math.atan2(b[1] - a[1], Math.hypot(b[0] - a[0], b[2] - a[2]));
      this.box(mx, my, mz, 0.05, 0.05, len, col.map((v) => v * fade * (0.25 + 0.5 * (i / pts.length))), rx, 0, ry);
    }
    this.fxv = this.vertices;
    this.vertices = prev;
    this.material(0.15);
  }
  /** Aim line from the ball along the aim, and a ring where a normal full swing would land. */
  aimLine(g: Golf, p: Golfer, now: number) {
    const h = this.hole;
    const head = ((bearing(p.x, p.y, g.pin.x, g.pin.y) + p.aim) * Math.PI) / 180;
    const fx = Math.sin(head),
      fy = Math.cos(head);
    const putt = p.club === "putter";
    const len = putt ? Math.min(30, Math.hypot(g.pin.x - p.x, g.pin.y - p.y) + 1.5) : g.aimAt.length ? Math.hypot(g.aimAt[0] - p.x, g.aimAt[1] - p.y) : CLUBS[p.club].full * 0.85;
    const prev = this.vertices;
    this.vertices = this.fxv;
    this.material(0.1, 1.3 + 0.4 * Math.sin(now / 240));
    const step = putt ? 0.5 : 4;
    for (let d = putt ? 0.6 : 3; d < len; d += step) {
      const x = p.x + fx * d,
        y = p.y + fy * d;
      const z = Math.max(heightAt(h, x, y), WATER_Y) + 0.06;
      this.box(x, z, -y, putt ? 0.05 : 0.35, 0.02, putt ? 0.22 : 1.6, [1, 0.9, 0.25], 0, 0, Math.atan2(fx, -fy));
    }
    if (!putt && g.aimAt.length) {
      const [ax, ay] = g.aimAt;
      const z = Math.max(heightAt(h, ax, ay), WATER_Y) + 0.08;
      this.ring(ax, -ay, 3 + Math.sin(now / 300) * 0.3, [1, 0.85, 0.2], z, 0.35, 28);
      this.ring(ax, -ay, 1.2, [1, 0.85, 0.2], z, 0.25, 16);
    }
    this.fxv = this.vertices;
    this.vertices = prev;
    this.material(0.15);
  }
  /** The green's slope: a dot grid coloured by height and small markers drifting downhill. */
  slopeGrid(h: Hole, pin: { x: number; y: number }, now: number) {
    const gr = h.green;
    let lo = Infinity,
      hi = -Infinity;
    const pts: [number, number, number][] = [];
    for (let x = gr.x - gr.rx; x <= gr.x + gr.rx; x += 1.4)
      for (let y = gr.y - gr.ry; y <= gr.y + gr.ry; y += 1.4) {
        if (ellDist(gr, x, y) > 0.97) continue;
        const z = greenHeight(gr, x, y);
        lo = Math.min(lo, z);
        hi = Math.max(hi, z);
        pts.push([x, y, z]);
      }
    // Dots: blue on the low side, orange on the high side.
    this.material(0.2, 0.25);
    for (const [x, y, z] of pts) {
      const k = (z - lo) / Math.max(0.01, hi - lo);
      const col: V = [0.15 + 0.85 * k, 0.3 + 0.25 * (1 - Math.abs(k - 0.5) * 2), 0.85 - 0.75 * k];
      this.blob(x, heightAt(h, x, y) + 0.02, -y, 0.045, 0.006, 0.045, col, 0, 2, 5);
    }
    const prev = this.vertices;
    this.vertices = this.fxv;
    this.material(0.1, 0.7);
    for (const [x, y] of pts) {
      // A marker drifting downhill from every other dot.
      if ((Math.round(x / 1.4) + Math.round(y / 1.4)) % 3) continue;
      const e = 0.2;
      const gx = (greenHeight(gr, x + e, y) - greenHeight(gr, x - e, y)) / (2 * e),
        gy = (greenHeight(gr, x, y + e) - greenHeight(gr, x, y - e)) / (2 * e);
      const s = Math.hypot(gx, gy);
      if (s < 0.004) continue;
      const t = ((now / 1600 + hash(x, y)) % 1) * 0.9;
      const mx = x - (gx / s) * t,
        my = y - (gy / s) * t;
      this.blob(mx, heightAt(h, mx, my) + 0.04, -my, 0.05, 0.008, 0.05, [0.7, 0.8, 1].map((v) => v * (1 - t) * 0.6), 0, 2, 4);
    }
    this.fxv = this.vertices;
    this.vertices = prev;
    void pin;
    this.material(0.15);
  }
  /** LED board by the tee: hole, par and the leader. */
  board(g: Golf, h: Hole, now: number) {
    if (!h.par) return;
    const bx = -11,
      by = -4;
    const bz = heightAt(h, bx, by);
    let line1 = `HOLE ${g.hole + 1} PAR ${h.par}`;
    let line2 = "";
    if (g.mode === "course" && g.players.length) {
      const t = g.players.map((p) => {
        let s = 0,
          par = 0;
        p.card.forEach((c, i) => {
          if (c == null) return;
          s += c;
          par += (holeOf({ mode: g.mode, course: g.course, hole: i }) as Hole).par;
        });
        return { p, d: s - par, n: s };
      });
      t.sort((a, b) => a.d - b.d);
      const top = t[0];
      line2 = top && top.n ? `${top.p.name.toUpperCase().slice(0, 8)} ${top.d === 0 ? "E" : top.d > 0 ? "+" + top.d : top.d}` : "TEE OFF";
    }
    if (this.led && now - this.led.at < 2600) {
      line1 = this.led.word;
      line2 = "";
    }
    this.material(0.1, 1.6);
    const size = 0.09;
    const w1 = line1.length * 6 * size;
    this.text(line1, bx - w1 / 2, bz + 3.95, -by + 0.12, size, 1, 0, palette.gold);
    if (line2) {
      const w2 = line2.length * 6 * size;
      this.text(line2, bx - w2 / 2, bz + 2.95, -by + 0.12, size, 1, 0, palette.white);
    }
    this.material(0.15);
  }
  drawGolfers(g: Golf, up: Golfer | undefined, now: number) {
    const h = this.hole;
    const age = (now - this.phaseSeen.at) / 1000;
    for (const p of g.players) {
      if (g.phase === "lobby") continue;
      const active = p === up && (g.phase === "aim" || g.phase === "flight" || g.phase === "result");
      if (!active && g.mode === "course" && (p.holed || p.picked)) continue;
      if (!active && g.phase !== "holeover" && g.phase !== "flyover" && p.strokes === 0 && up && up.strokes > 0) continue;
      // The shot's direction (to the pin, plus aim for the golfer who is up).
      const flight = active && g.phase !== "aim" && g.shot?.by === p.id;
      const fromX = flight ? (g.trail[0] ?? p.x) : p.x,
        fromY = flight ? (g.trail[1] ?? p.y) : p.y;
      const head = ((bearing(fromX, fromY, g.pin.x, g.pin.y) + (active ? p.aim : 0)) * Math.PI) / 180;
      const tx = Math.sin(head),
        ty = Math.cos(head);
      const hs = p.hand === "left" ? -1 : 1;
      // Facing: at right angles to the target line, toward the ball.
      const Fx = ty * hs,
        Fy = -tx * hs;
      let gx: number, gy: number;
      if (active) {
        gx = fromX - Fx * 0.85;
        gy = fromY - Fy * 0.85;
      } else {
        // Waiting golfers stand well to the side of their ball and a little ahead (out of the camera's way).
        gx = p.x - Fx * 6 + tx * 4;
        gy = p.y - Fy * 6 + ty * 4;
      }
      const gz = heightAt(h, gx, gy);
      let swing = 0;
      const putter = (active ? (flight ? g.shot!.club : p.club) : "iron") === "putter";
      if (active && g.phase === "aim") swing = 0.05 * Math.sin(now / 500);
      else if (flight) {
        // Strike already happened on the server: a quick through-swing into the finish.
        const t = clamp(age / 0.35, 0, 1);
        swing = g.phase === "flight" ? 1.2 - t * (putter ? 1.6 : 3.6) : putter ? -0.4 : -2.4;
      } else swing = 0;
      const yaw = Math.atan2(-Fx, Fy);
      const start = this.vertices.length;
      this.material(0.55);
      const cheer = g.phase === "result" && g.shot?.by === p.id && (p.holed || g.shot.callout === "GREAT SHOT" || g.shot.callout === "BIRDIE") ? 1 : 0;
      this.mascotBody(
        { team: 0, hand: p.hand, bot: !!p.bot, id: p.id, outfit: p.outfit, gear: p.gear },
        { x: 0, y: 0, z: 0 },
        {
          swing: 0,
          pitch: 0,
          roll: 0,
          yaw: 0,
          moving: 0,
          server: false,
          owner: active,
          cheer,
          noRing: !active,
          arms: cheer ? undefined : (y0, col) => this.clubArms(y0, col, hs, active ? swing : 0, putter, active),
        },
      );
      this.place(start, gx, gz, gy, yaw);
      this.tags.push({ id: p.id, name: p.name, team: 0, x: gx, y: gz + 2.1, z: -gy });
    }
  }
  /** Rotate (about the vertical) and move the vertices added since `start`. */
  place(start: number, x: number, z: number, y: number, yaw: number) {
    this.rich?.stand(x, z, -y);
    const v = this.vertices,
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    for (let i = start; i < v.length; i += 13) {
      const px = v[i],
        pz = v[i + 2],
        nx = v[i + 3],
        nz = v[i + 5];
      v[i] = px * c + pz * s + x;
      v[i + 1] += z;
      v[i + 2] = -px * s + pz * c - y;
      v[i + 3] = nx * c + nz * s;
      v[i + 5] = -nx * s + nz * c;
    }
  }
  /**
   * Both arms to the grip and the club (in the golfer's own frame: facing -z, the ball in front).
   * `swing` is the club's angle in the swing plane: 0 at address, + back, − through.
   */
  clubArms(y0: number, col: V, hs: number, swing: number, putter: boolean, show: boolean) {
    const pivot: V = [0, y0 + 1.32, -0.12];
    const ball: V = [0, 0.04, -0.85];
    const u = [ball[0] - pivot[0], ball[1] - pivot[1], ball[2] - pivot[2]];
    const L = Math.hypot(u[0], u[1], u[2]);
    const un = u.map((v) => v / L);
    const side: V = [hs, 0, 0];
    const a = putter ? swing * 0.35 : swing;
    const dir = [Math.cos(a) * un[0] + Math.sin(a) * side[0], Math.cos(a) * un[1] + Math.sin(a) * side[1], Math.cos(a) * un[2] + Math.sin(a) * side[2]];
    const arm = 0.62;
    const hands: V = [pivot[0] + dir[0] * arm, pivot[1] + dir[1] * arm, pivot[2] + dir[2] * arm];
    const len = putter ? L - arm : L - arm + 0.02;
    const headP: V = [hands[0] + dir[0] * len, hands[1] + dir[1] * len, hands[2] + dir[2] * len];
    for (const s of [-1, 1]) {
      const sh: V = [s * 0.3, y0 + 1.36, -0.04];
      for (let i = 0; i <= 5; i++) {
        const t = i / 5;
        this.blob(sh[0] + (hands[0] - sh[0]) * t, sh[1] + (hands[1] - sh[1]) * t, sh[2] + (hands[2] - sh[2]) * t, 0.055, 0.055, 0.055, col, 0, 5, 7);
      }
    }
    this.sphere(hands[0], hands[1], hands[2], 0.08, palette.white);
    if (!show && !putter) return;
    this.with([0.9, 0.05, 0.2], () => {
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        this.blob(hands[0] + (headP[0] - hands[0]) * t, hands[1] + (headP[1] - hands[1]) * t, hands[2] + (headP[2] - hands[2]) * t, 0.018, 0.018, 0.018, [0.75, 0.76, 0.8], 0, 3, 5);
      }
      this.blob(headP[0] + side[0] * 0.04, headP[1], headP[2], putter ? 0.08 : 0.06, 0.04, putter ? 0.03 : 0.045, putter ? [0.2, 0.2, 0.24] : [0.62, 0.63, 0.68], 0, 4, 6);
    });
  }
  cameraFor(g: Golf | null, ball: Golf["ball"] | null, up: Golfer | undefined, now: number): { eye: V; target: V; fov: number; shift: number; ease: number; snap?: boolean } {
    const h = this.hole;
    const shift = this.panelOpen ? 0.3 : 0;
    const gz = (x: number, y: number) => heightAt(h, x, y);
    const len = Math.hypot(h.pin.x, h.pin.y) || 60;
    const overhead = () => {
      const cx = (h.pin.x + 0) / 2,
        cy = (h.pin.y + 0) / 2;
      return { eye: W(cx - 2, cy - len * 0.42, len * 0.95 + 25), target: W(cx, cy + len * 0.04, 0), fov: 50, shift: 0, ease: 2.2 };
    };
    // Menu / lobby: a slow drift down the hole from behind the tee.
    if (!g || g.phase === "lobby") {
      const t = (now / 1000) % 40;
      const k = t / 40;
      const along = -20 + k * (len * 0.5);
      return { eye: W(Math.sin(now / 9000) * 18, along, 26 - k * 8), target: W(h.pin.x * 0.6, Math.min(len, along + 150), 0), fov: 50, shift, ease: 1.5 };
    }
    if (this.viewMode2 === "overhead" && g.phase !== "flyover") return overhead();
    if (g.phase === "over" || g.phase === "holeover") {
      // Around the green.
      const t = now / 7000;
      return { eye: W(h.pin.x + Math.sin(t) * 26, h.pin.y - 20 + Math.cos(t) * 8, gz(h.pin.x, h.pin.y) + 11), target: W(h.pin.x, h.pin.y, gz(h.pin.x, h.pin.y)), fov: 46, shift: g.phase === "over" ? 0 : shift, ease: 1.2 };
    }
    if (g.phase === "flyover") {
      // Fly from behind the tee along the fairway to the green.
      const k = clamp((now - this.phaseSeen.at) / 1000 / FLYOVER_TIME, 0, 1);
      const e = k * k * (3 - 2 * k);
      const pts: [number, number][] = [[0, -25], ...h.fairway.map((f) => [f[0], f[1]] as [number, number]), [h.pin.x, h.pin.y - 12]];
      let total = 0;
      const seg = pts.slice(1).map((p, i) => {
        const l = Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]);
        total += l;
        return l;
      });
      let d = e * total,
        i = 0;
      while (i < seg.length - 1 && d > seg[i]) d -= seg[i++];
      const a = pts[i],
        b = pts[i + 1];
      const t = seg[i] ? d / seg[i] : 0;
      const x = a[0] + (b[0] - a[0]) * t,
        y = a[1] + (b[1] - a[1]) * t;
      const ahead = Math.min(90, Math.hypot(h.pin.x - x, h.pin.y - y));
      const dx = h.pin.x - x,
        dy = h.pin.y - y,
        dl = Math.hypot(dx, dy) || 1;
      return { eye: W(x, y, 32 - e * 14), target: W(x + (dx / dl) * ahead, y + (dy / dl) * ahead, 0), fov: 52, shift: 0, ease: 6, snap: k < 0.02 };
    }
    if (!up) return overhead();
    const flight = g.phase !== "aim" && g.shot?.by === up.id;
    const fx0 = flight ? (g.trail[0] ?? up.x) : up.x,
      fy0 = flight ? (g.trail[1] ?? up.y) : up.y;
    const head = ((bearing(fx0, fy0, g.pin.x, g.pin.y) + up.aim) * Math.PI) / 180;
    const dx = Math.sin(head),
      dy = Math.cos(head);
    const putt = (flight ? g.shot!.club : up.club) === "putter";
    if (g.phase === "aim") {
      if (putt) {
        // Green view: high behind the ball, looking at the cup, slope visible.
        const d = Math.hypot(g.pin.x - up.x, g.pin.y - up.y);
        const back = 5.5 + d * 0.35;
        return {
          eye: W(up.x - dx * back, up.y - dy * back, gz(up.x, up.y) + 3.2 + d * 0.22),
          target: W(up.x + dx * d * 0.6, up.y + dy * d * 0.6, gz(g.pin.x, g.pin.y)),
          fov: 50,
          shift: shift * 0.5,
          ease: 3,
        };
      }
      // Low behind the ball on the aim line, so the ball sits above the turn banner and the hole opens up ahead.
      return { eye: W(up.x - dx * 9, up.y - dy * 9, gz(up.x, up.y) + 2.2), target: W(up.x + dx * 30, up.y + dy * 30, gz(up.x, up.y)), fov: 48, shift: shift * 0.5, ease: 3 };
    }
    if (!ball) return overhead();
    if (putt) {
      const d = Math.hypot(g.pin.x - fx0, g.pin.y - fy0);
      return { eye: W(fx0 - dx * 3, fy0 - dy * 3, gz(fx0, fy0) + 2.4 + d * 0.2), target: W(ball.x, ball.y, ball.h), fov: 46, shift: 0, ease: 3 };
    }
    // Follow the ball: behind and above it, looking at it; once it lands, ease round to a side view.
    const air = ball.phase === "air";
    const vx = ball.vx,
      vy = ball.vy;
    const sp = Math.hypot(vx, vy);
    const bx = sp > 2 ? vx / sp : dx,
      by = sp > 2 ? vy / sp : dy;
    if (air) {
      const back = 14 + Math.min(10, ball.t * 1.5);
      return { eye: W(ball.x - bx * back, ball.y - by * back, ball.h + 4 + Math.min(8, ball.t)), target: W(ball.x + bx * 6, ball.y + by * 6, ball.h * 0.7), fov: 52, shift: 0, ease: 4.5 };
    }
    return { eye: W(ball.x - bx * 11 + by * 4, ball.y - by * 11 - bx * 4, ball.h + 3.8), target: W(ball.x + bx * 2, ball.y + by * 2, ball.h), fov: 44, shift: 0, ease: 2.2 };
  }
}
/** Each golfer's ball colour comes from their gear colour choice (cosmetic); white by default. */
export const ballColor = (p: Golfer): V =>
  p.bot ? [0.96, 0.96, 0.9] : p.gear?.paddle ? ((PADDLES[p.gear.paddle] ?? PADDLES[0]).color as unknown as V) : [0.97, 0.97, 0.95];
export { onTee };

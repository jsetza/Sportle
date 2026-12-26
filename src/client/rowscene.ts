/**
 * River Rowing on the shared renderer. Terrain and scenery are baked once per course into
 * culled chunks; boats, paddlers, ducks and gate highlights are built every frame. Water, sky
 * and particles come from rowgfx.ts through the renderer's hooks. Boats are drawn at the
 * present time: the newest snapshot moved forward by its age, with eased corrections so a late
 * or early snapshot never makes a boat jump.
 */
import { Scene, camera } from "./scene.ts";
import { calm, SURF } from "./surfaces.ts";
import type { Lighting, ViewDraw } from "./renderer.ts";
import { SnapClock } from "./snapclock.ts";
import { RowGfx, moodFor, type Mood } from "./rowgfx.ts";
import {
  addStroke,
  angle,
  at,
  botDecide,
  buildCourse,
  checkGates,
  clamp,
  COLORS,
  gridSpot,
  newBoat,
  placeBoat,
  pointAt,
  stepBoat,
  TUNING as C,
  type BotMind,
  type Boat,
  type Course,
  type Hooks,
  type Row,
} from "../shared/rowing.ts";

type V3 = number[];
const TAU = Math.PI * 2;
const lin = (hex: string): V3 => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const sm = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (x: number, z: number) => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function vnoise(x: number, z: number) {
  const ix = Math.floor(x),
    iz = Math.floor(z),
    fx = x - ix,
    fz = z - iz;
  const u = fx * fx * (3 - 2 * fx),
    v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz),
    b = hash(ix + 1, iz),
    c = hash(ix, iz + 1),
    d = hash(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Rolling ground noise, -1..1. */
const fbm = (x: number, z: number) =>
  (vnoise(x / 41, z / 41) * 0.58 + vnoise(x / 15 + 7.3, z / 15 - 2.1) * 0.3 + vnoise(x / 5.2 - 4, z / 5.2 + 9) * 0.12) * 2 - 1;

type Kind = "round" | "pine" | "willow" | "birch" | "palm" | "bush" | "reed" | "boulder" | "flower" | "ice";
type Land = {
  shore: V3;
  bed: V3;
  ground: V3;
  ground2: V3;
  rock: V3;
  rock2: V3;
  leaf: V3[];
  trunk: V3;
  /** Height above the shore line at d metres from the bank, given ground noise n (-1..1). */
  rise: (d: number, n: number) => number;
  /** [kind, count, nearest d, furthest d] */
  plants: [Kind, number, number, number][];
  /** Colour reflected along the far banks in the water. */
  tree: V3;
  treeAng: number;
};
const LANDS: Record<string, Land> = {
  meadow: {
    shore: lin("#8b7652"),
    bed: lin("#4e4232"),
    ground: lin("#5d8a2c"),
    ground2: lin("#86a03c"),
    rock: lin("#7a766c"),
    rock2: lin("#958f82"),
    leaf: [lin("#4c7d29"), lin("#6a9734"), lin("#3c6a25"), lin("#86a33a")],
    trunk: lin("#5a4330"),
    rise: (d, n) => 1.4 * sm(1, 14, d) + 5 * sm(25, 110, d) + n * (0.3 + 2.2 * sm(8, 60, d)),
    plants: [
      ["round", 130, 5, 75],
      ["willow", 36, 2.5, 14],
      ["birch", 44, 6, 55],
      ["bush", 120, 2.4, 45],
      ["reed", 200, 0.2, 2.1],
      ["boulder", 26, 1, 30],
      ["flower", 220, 2.5, 40],
    ],
    tree: [0.05, 0.11, 0.04],
    treeAng: 0.13,
  },
  forest: {
    shore: lin("#6b5a44"),
    bed: lin("#3c3226"),
    ground: lin("#35602a"),
    ground2: lin("#4d6e2c"),
    rock: lin("#66655f"),
    rock2: lin("#7c7a72"),
    leaf: [lin("#24502a"), lin("#2f5e2c"), lin("#3d6e2f"), lin("#a8642a")],
    trunk: lin("#4a3626"),
    rise: (d, n) => 2.4 * sm(1, 12, d) + 9 * sm(25, 120, d) + n * (0.4 + 2.6 * sm(6, 50, d)),
    plants: [
      ["pine", 420, 3.5, 85],
      ["round", 110, 4, 70],
      ["bush", 90, 2.4, 40],
      ["reed", 90, 0.2, 2],
      ["boulder", 60, 0.8, 40],
    ],
    tree: [0.025, 0.06, 0.03],
    treeAng: 0.2,
  },
  gorge: {
    shore: lin("#8f6d4e"),
    bed: lin("#4a3a2c"),
    ground: lin("#8a7a3e"),
    ground2: lin("#9c8448"),
    rock: lin("#a05c36"),
    rock2: lin("#c07a4a"),
    leaf: [lin("#4d6328"), lin("#5e7030"), lin("#3f5524")],
    trunk: lin("#5b4532"),
    rise: (d, n) => 1.1 * sm(0.5, 4, d) + 15 * sm(4, 13, d) + 11 * sm(20, 85, d) + n * (0.3 + 3 * sm(4, 30, d)),
    plants: [
      ["pine", 90, 16, 80],
      ["bush", 70, 15, 70],
      ["boulder", 120, 0.6, 12],
    ],
    tree: [0.16, 0.08, 0.05],
    treeAng: 0.42,
  },
  night: {
    shore: lin("#5e5244"),
    bed: lin("#2f2922"),
    ground: lin("#3d6a35"),
    ground2: lin("#4f7a3a"),
    rock: lin("#68666a"),
    rock2: lin("#7e7c80"),
    leaf: [lin("#2e5a30"), lin("#3b6a34"), lin("#29502e"), lin("#4e7c3a")],
    trunk: lin("#44352a"),
    rise: (d, n) => 2 * sm(1, 12, d) + 7 * sm(25, 110, d) + n * (0.4 + 2 * sm(6, 60, d)),
    plants: [
      ["round", 170, 4, 75],
      ["pine", 130, 5, 80],
      ["bush", 70, 2.4, 40],
      ["reed", 110, 0.2, 2],
      ["boulder", 30, 1, 30],
    ],
    tree: [0.01, 0.02, 0.02],
    treeAng: 0.16,
  },
  glacier: {
    shore: lin("#77787c"),
    bed: lin("#3b4752"),
    ground: lin("#e8eef6"),
    ground2: lin("#d6e2ee"),
    rock: lin("#5d6670"),
    rock2: lin("#7d8792"),
    leaf: [lin("#24473a"), lin("#2c5242")],
    trunk: lin("#3d3129"),
    rise: (d, n) => 4.5 * sm(1.5, 12, d) + 19 * sm(18, 110, d) + n * (0.4 + 3 * sm(4, 60, d)),
    plants: [
      ["pine", 150, 6, 80],
      ["ice", 70, 0.8, 14],
      ["boulder", 90, 1, 40],
    ],
    tree: [0.4, 0.46, 0.52],
    treeAng: 0.3,
  },
  lagoon: {
    shore: lin("#d8c08c"),
    bed: lin("#b49c6c"),
    ground: lin("#cdb683"),
    ground2: lin("#7d9e3c"),
    rock: lin("#8a8274"),
    rock2: lin("#a39a88"),
    leaf: [lin("#3f8a2c"), lin("#57a032"), lin("#2f7a2a")],
    trunk: lin("#7a5c3c"),
    rise: (d, n) => 0.6 * sm(0, 18, d) + 2.6 * sm(28, 110, d) + n * 0.35 * sm(10, 60, d),
    plants: [
      ["palm", 46, 3, 40],
      ["bush", 50, 4, 45],
      ["reed", 40, 0.2, 2],
      ["boulder", 14, 1, 25],
      ["flower", 60, 5, 30],
    ],
    tree: [0.05, 0.12, 0.05],
    treeAng: 0.1,
  },
};
const SKINS = ["#f2c7a5", "#e0a47c", "#b97a52", "#8a5638", "#5e3a26"].map(lin);
const BOATS = COLORS.map(lin);
const WHITE = [0.92, 0.92, 0.9];
const DARK = [0.03, 0.035, 0.04];
/** Hull sizes (m): length, beam, deck height, keel depth; seat positions along the hull. */
const HULL = {
  kayak: { len: 3.7, beam: 0.64, deck: 0.16, keel: 0.2, seats: [-0.15] },
  canoe: { len: 4.9, beam: 0.92, deck: 0.34, keel: 0.22, seats: [0.95, -1.05] },
};
/** A boat as drawn: present-time pose. */
type Pose = { b: Boat; x: number; y: number; z: number; h: number; roll: number; pitch: number; speed: number };
type Spring = { eye: V3; look: V3; ev: V3; lv: V3; yaw: number; at: number };
export type ViewInfo = { boat: string; rect: [number, number, number, number] };

export class RowScene extends Scene {
  gfx: RowGfx;
  snaps = new SnapClock<Row>(10, 120);
  row?: Row;
  course?: Course;
  land: Land = LANDS.meadow;
  worldKey = "";
  mood: Mood = moodFor("meadow", 1, 0);
  /** Camera: 0 chase, 1 first person, 2 drone. */
  cam = 0;
  menu = true;
  reduced = false;
  display = "";
  preview = { course: "willow", hour: -1, weather: -1 };
  /** Nearest river sample on a 3 m grid around the course, for heights and particle floors. */
  grid = { x0: 0, z0: 0, step: 3, nx: 0, nz: 0, near: new Int32Array(0), water: new Float32Array(0) };
  corr = new Map<string, { x: number; z: number; h: number }>();
  springs = new Map<string, Spring>();
  hulls = new Map<string, Float32Array>();
  /** First person: each local boat's heads, drawn only in the other views. */
  fpHeads = new Map<string, number[]>();
  lastRowEvent = 0;
  lastTime = 0;
  lastClock = 0;
  shakeEnd = 0;
  flashes: { x: number; y: number; z: number; w: number; h: number; at: number; col: V3 }[] = [];
  /** Personal-best ghost for time trial: [t, x, y, z, h] every 0.2 s. */
  ghost: number[] | null = null;
  demoRun: { course: string; boats: Boat[]; minds: BotMind[]; time: number; carry: number } | null = null;
  rowViews: ViewInfo[] = [];
  poses = new Map<string, Pose>();
  river?: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode };
  nextChirp = 0;
  cpuMs = 0;
  /** Tags over other boats (crisp HTML names). */
  tagKeys = new Set<string>();
  build() {
    this.gl.setStatic(new Float32Array(0));
    this.gl.setStaticFx(new Float32Array(0));
  }
  constructor(canvas: HTMLCanvasElement) {
    super(canvas);
    cancelAnimationFrame(this.raf);
    this.gfx = new RowGfx(this.gl);
    if (this.gfx.ok) this.join(this.gfx, calm([0.5, 0.6, 0.7]));
    else this.gl.hooks = this.gfx;
    this.render();
  }

  // ——— world ———
  /** Bake the course (terrain, plants, gates, arches) when the course, hour or weather changes. */
  world(id: string, hour: number, weather: number) {
    const c = buildCourse(id);
    hour = hour < 0 ? c.hour : hour;
    weather = weather < 0 ? c.weather : weather;
    const key = id + "/" + hour + "/" + weather + "/" + (this.gfx.ok ? 1 : 0);
    if (key === this.worldKey) return;
    this.worldKey = key;
    this.course = c;
    this.land = LANDS[c.biome] ?? LANDS.meadow;
    this.mood = moodFor(c.biome, hour, weather);
    this.gfx.mood = this.mood;
    this.gfx.tree = this.land.tree as [number, number, number];
    this.gfx.treeAng = this.land.treeAng;
    this.gfx.lantern = hour === 3 ? 1 : 0;
    this.gfx.setCourse(c);
    this.gfx.rocks = [];
    this.corr.clear();
    this.springs.clear();
    const t0 = performance.now();
    this.bake(c, hour, weather);
    this.cpuMs = performance.now() - t0;
  }
  /** Index of the river sample nearest (x, z), using the grid then a local search. */
  nearest(x: number, z: number) {
    const c = this.course!,
      g = this.grid;
    const gx = clamp(Math.round((x - g.x0) / g.step), 0, g.nx - 1),
      gz = clamp(Math.round((z - g.z0) / g.step), 0, g.nz - 1);
    let best = g.near[gz * g.nx + gx],
      bd = Infinity;
    const lo = Math.max(0, best - 6),
      hi = Math.min(c.n - 1, best + 6);
    for (let i = lo; i <= hi; i++) {
      const d = (c.x[i] - x) ** 2 + (c.z[i] - z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return { i: best, dist: Math.sqrt(bd) };
  }
  /** Distance from the bank (negative in the river) and the water level there. */
  bank(x: number, z: number) {
    const c = this.course!,
      { i, dist } = this.nearest(x, z);
    return { i, d: dist - c.w[i] / 2, base: c.y[i] };
  }
  /** Terrain height. */
  height(d: number, base: number, x: number, z: number) {
    const n = fbm(x, z);
    return base - 0.35 + 0.55 * sm(-0.5, 2.5, d) - 1.3 * sm(0, -5, d) + this.land.rise(Math.max(0, d), n);
  }
  groundAt(x: number, z: number) {
    if (!this.course) return 0;
    const k = this.bank(x, z);
    return this.height(k.d, k.base, x, z);
  }
  waterAt(x: number, z: number) {
    const g = this.grid;
    if (!g.nx) return 0;
    const gx = clamp(Math.round((x - g.x0) / g.step), 0, g.nx - 1),
      gz = clamp(Math.round((z - g.z0) / g.step), 0, g.nz - 1);
    return g.water[gz * g.nx + gx];
  }
  bake(c: Course, hour: number, weather: number) {
    const L = this.land,
      snow = weather === 3 || c.biome === "glacier",
      night = hour === 3;
    const margin = 175,
      step = 3;
    const [bx0, bz0, bx1, bz1] = c.box;
    const g = this.grid;
    g.x0 = bx0 - margin;
    g.z0 = bz0 - margin;
    g.step = step;
    g.nx = Math.ceil((bx1 - bx0 + 2 * margin) / step) + 1;
    g.nz = Math.ceil((bz1 - bz0 + 2 * margin) / step) + 1;
    g.near = new Int32Array(g.nx * g.nz);
    g.water = new Float32Array(g.nx * g.nz);
    const dist = new Float32Array(g.nx * g.nz);
    for (let j = 0; j < g.nz; j++)
      for (let i = 0; i < g.nx; i++) {
        const x = g.x0 + i * step,
          z = g.z0 + j * step;
        let best = 0,
          bd = Infinity;
        for (let k = 0; k < c.n; k += 4) {
          const d = (c.x[k] - x) ** 2 + (c.z[k] - z) ** 2;
          if (d < bd) {
            bd = d;
            best = k;
          }
        }
        for (let k = Math.max(0, best - 4); k <= Math.min(c.n - 1, best + 4); k++) {
          const d = (c.x[k] - x) ** 2 + (c.z[k] - z) ** 2;
          if (d < bd) {
            bd = d;
            best = k;
          }
        }
        g.near[j * g.nx + i] = best;
        g.water[j * g.nx + i] = c.y[best];
        dist[j * g.nx + i] = Math.sqrt(bd) - c.w[best] / 2;
      }
    // Chunks of 48 m, culled per view.
    const tiles = new Map<string, number[]>();
    const T = 48;
    const into = (x: number, z: number) => {
      const k = Math.floor(x / T) + "," + Math.floor(z / T);
      let a = tiles.get(k);
      if (!a) tiles.set(k, (a = []));
      this.vertices = a;
    };
    if (this.rich) {
      const fog = this.mood.fog.map((v) => v ** 2.2) as [number, number, number];
      this.rich.mood = calm(fog, { zenith: this.mood.zenith as [number, number, number] });
    }
    // What the ground is there: rock where it is steep, sand by the water, snow, or grass.
    const ground = (d: number, ny: number, plain: number) =>
      this.surf(ny < 0.71 ? SURF.rock : snow && d > 2.2 ? SURF.snow : d < 1.9 || c.biome === "gorge" || (c.biome === "lagoon" && d < 12) ? SURF.sand : SURF.grass, plain);
    const color = (d: number, rel: number, ny: number, x: number, z: number) => {
      const v = vnoise(x / 7, z / 7);
      let col = mix(L.ground, L.ground2, sm(0.25, 0.85, v));
      if (c.biome === "lagoon") col = mix(L.ground, L.ground2, sm(8, 22, d) * sm(0.2, 0.7, v));
      const steep = sm(0.8, 0.62, ny);
      let rock = mix(L.rock, L.rock2, vnoise(x / 3, rel * 1.3));
      if (c.biome === "gorge") rock = mul(rock, 0.82 + 0.18 * Math.sin(rel * 2.6 + v * 2));
      col = mix(col, rock, steep);
      if (snow) col = mix(col, [0.86, 0.9, 0.96], sm(0.58, 0.8, ny) * sm(1.5, 3, d));
      col = mix(L.shore, col, sm(1.1, 2.8, d));
      if (d < 0.3) col = mix(L.bed, L.shore, sm(-2, 0.3, d));
      return col;
    };
    // 1) Fine bank skirts that follow the river: crisp shorelines and cliffs.
    const D = [-2.6, -1.2, -0.2, 0.5, 1.2, 2, 3, 4.2, 5.6, 7, 8.5];
    const ext = (i: number, side: number) => {
      const a = Math.max(0, i - 3),
        b = Math.min(c.n - 1, i + 3);
      const k = angle(c.h[b] - c.h[a]) / Math.max(1, b - a);
      if (Math.abs(k) < 1e-4 || Math.sign(k) !== side) return 8.5;
      return clamp(0.85 / Math.abs(k) - c.w[i] / 2, 2, 8.5);
    };
    const rows = c.loop ? c.n + 1 : c.n;
    const reach = [new Float32Array(c.n), new Float32Array(c.n)];
    for (let i = 0; i < c.n; i++) {
      reach[0][i] = ext(i, -1);
      reach[1][i] = ext(i, 1);
    }
    for (const side of [-1, 1]) {
      const P: V3[][] = [];
      for (let r = 0; r < rows; r++) {
        const i = r % c.n,
          half = c.w[i] / 2,
          fx = Math.cos(c.h[i]),
          fz = Math.sin(c.h[i]),
          e = reach[side > 0 ? 1 : 0][i];
        P.push(
          D.map((d0, k) => {
            const d = d0 <= 0 ? d0 : (d0 * e) / 8.5,
              off = side * (half + d);
            const x = c.x[i] - fz * off,
              z = c.z[i] + fx * off;
            return [x, this.height(d, c.y[i], x, z) - (k === D.length - 1 ? 0.06 : 0), z, d];
          }),
        );
      }
      for (let r = 0; r + 1 < rows; r++)
        for (let k = 0; k + 1 < D.length; k++) {
          const q = [P[r][k], P[r][k + 1], P[r + 1][k + 1], P[r + 1][k]];
          const nrm = (rr: number, kk: number) => {
            const a = P[Math.min(rows - 1, rr + 1)][kk],
              b = P[Math.max(0, rr - 1)][kk],
              e = P[rr][Math.min(D.length - 1, kk + 1)],
              f = P[rr][Math.max(0, kk - 1)];
            const n = unit(cross([e[0] - f[0], e[1] - f[1], e[2] - f[2]], [a[0] - b[0], a[1] - b[1], a[2] - b[2]]));
            return n[1] < 0 ? mul(n, -1) : n;
          };
          const ns = [nrm(r, k), nrm(r, k + 1), nrm(r + 1, k + 1), nrm(r + 1, k)];
          const cs = q.map((p, m) => color(p[3], p[1] - c.y[(r + (m >= 2 ? 1 : 0)) % c.n], ns[m][1], p[0], p[2]));
          into((q[0][0] + q[2][0]) / 2, (q[0][2] + q[2][2]) / 2);
          ground((q[0][3] + q[1][3]) / 2, (ns[0][1] + ns[1][1] + ns[2][1] + ns[3][1]) / 4, 0.08);
          for (const m of [0, 1, 2, 0, 2, 3]) this.vertex(q[m].slice(0, 3), ns[m], cs[m]);
        }
    }
    // 2) The wider land on the 3 m grid; near the river it tucks under the skirts.
    const H = new Float32Array(g.nx * g.nz);
    for (let j = 0; j < g.nz; j++)
      for (let i = 0; i < g.nx; i++) {
        const k = j * g.nx + i,
          x = g.x0 + i * step,
          z = g.z0 + j * step,
          s = g.near[k],
          d = dist[k];
        const tuck = Math.min(3.8, reach[1][s] - 4.3, reach[0][s] - 4.3);
        H[k] = d < Math.max(tuck, -1) ? c.y[s] - 2.4 : this.height(d, c.y[s], x, z);
      }
    const cell = (i: number, j: number) => [g.x0 + i * step, H[j * g.nx + i], g.z0 + j * step];
    const gnorm = (i: number, j: number) => {
      const a = H[j * g.nx + Math.min(g.nx - 1, i + 1)] - H[j * g.nx + Math.max(0, i - 1)],
        b = H[Math.min(g.nz - 1, j + 1) * g.nx + i] - H[Math.max(0, j - 1) * g.nx + i];
      return unit([-a / (2 * step), 1, -b / (2 * step)]);
    };
    const coarse = 2;
    for (let j = 0; j + 1 < g.nz; j++)
      for (let i = 0; i + 1 < g.nx; i++) {
        const near = Math.min(dist[j * g.nx + i], dist[(j + 1) * g.nx + i + 1]);
        // Far away (past ~110 m), every other cell is merged: half the triangles where fog hides detail.
        const far = near > 110;
        if (far && (i % coarse || j % coarse)) continue;
        const i1 = Math.min(g.nx - 1, i + (far ? coarse : 1)),
          j1 = Math.min(g.nz - 1, j + (far ? coarse : 1));
        const q = [cell(i, j), cell(i1, j), cell(i1, j1), cell(i, j1)];
        const ids = [
          [i, j],
          [i1, j],
          [i1, j1],
          [i, j1],
        ];
        const ns = ids.map(([a, b]) => gnorm(a, b));
        const cs = ids.map(([a, b], m) => {
          const k = b * g.nx + a;
          return color(dist[k], q[m][1] - c.y[g.near[k]], ns[m][1], q[m][0], q[m][2]);
        });
        into((q[0][0] + q[2][0]) / 2, (q[0][2] + q[2][2]) / 2);
        ground(near, (ns[0][1] + ns[1][1] + ns[2][1] + ns[3][1]) / 4, 0.06);
        for (const m of [0, 1, 2, 0, 2, 3]) this.vertex(q[m], ns[m], cs[m]);
      }
    // 3) Plants, rocks and props.
    const rnd = rng(c.id.split("").reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) | 0);
    const placeOK = (x: number, z: number, dmin: number) => {
      const k = this.bank(x, z);
      if (k.d < dmin - 0.6) return null;
      if (!c.loop && (k.i < 16 || k.i > c.n - 12) && k.d < 9) return null;
      return k;
    };
    for (const [kind, count0, dmin, dmax] of L.plants) {
      const count = Math.round(count0 * (c.length / 560));
      for (let n = 0; n < count; n++) {
        const i = Math.floor(rnd() * c.n),
          side = rnd() < 0.5 ? -1 : 1,
          d = dmin + (dmax - dmin) * rnd() ** 1.7,
          off = side * (c.w[i] / 2 + d);
        const x = c.x[i] - Math.sin(c.h[i]) * off + (rnd() - 0.5) * 3,
          z = c.z[i] + Math.cos(c.h[i]) * off + (rnd() - 0.5) * 3;
        const k = placeOK(x, z, dmin);
        if (!k) continue;
        const y = this.height(k.d, k.base, x, z);
        into(x, z);
        this.plant(kind, x, y, z, rnd, snow, night);
      }
    }
    // River rocks (hazards) and the lips of the drops.
    for (const r of c.rockAt) {
      const y = at(c, c.y, r.s);
      into(r.x, r.z);
      this.rock(r.x, y - 0.25 * r.r, r.z, r.r, rnd, snow);
      this.rock(r.x + r.r * 0.8, y - 0.35 * r.r, r.z - r.r * 0.5, r.r * 0.45, rnd, snow);
    }
    for (const [ds] of c.drops) {
      const i = Math.round(ds),
        half = c.w[i] / 2;
      for (const side of [-1, 1])
        for (let k = 0; k < 3; k++) {
          const off = side * (half - 0.6 + k * 1.4),
            p = pointAt(c, ds - 0.3 + k * 0.6, off);
          into(p.x, p.z);
          this.rock(p.x, c.y[Math.max(0, i - 1)] - 0.2, p.z, 0.9 - k * 0.15, rnd, snow);
        }
    }
    // Gates: striped poles on floats, a numbered banner facing upstream.
    c.gateAt.forEach((gt, n) => this.gate(gt, n, c, night, into));
    // Start and finish arches.
    if (!c.loop) {
      this.arch(c, 13, "START", BOATS[0], into, night);
      this.arch(c, c.length - 2.5, "FINISH", [0.9, 0.9, 0.9], into, night, true);
      this.crowd(c, rnd, into);
    } else this.arch(c, 13, "LAB", BOATS[2], into, night);
    // Night: lanterns along both banks.
    if (night)
      for (let s = 20; s < c.length - 5; s += 22)
        for (const side of [-1, 1]) {
          const i = Math.round(s),
            p = pointAt(c, s + side * 5, side * (c.w[i] / 2 + 2.2));
          const k = this.bank(p.x, p.z);
          into(p.x, p.z);
          this.lantern(p.x, this.height(k.d, k.base, p.x, p.z), p.z);
        }
    // Fallback water (no WebGL2 shaders): flat river strips.
    if (!this.gfx.ok)
      for (let i = 0; i + 1 < c.n; i++) {
        const q: V3[] = [];
        for (const [r, side] of [
          [i, -1],
          [i, 1],
          [i + 1, 1],
          [i + 1, -1],
        ]) {
          const off = side * (c.w[r] / 2 + 2);
          q.push([c.x[r] - Math.sin(c.h[r]) * off, c.y[r], c.z[r] + Math.cos(c.h[r]) * off]);
        }
        into(q[0][0], q[0][2]);
        this.material(0.9);
        const col = mix(this.mood.deep, this.mood.shallow, 0.3);
        for (const m of [0, 1, 2, 0, 2, 3]) this.vertex(q[m], [0, 1, 0], col);
      }
    this.gl.clearChunks();
    for (const a of tiles.values()) {
      if (!a.length) continue;
      const min = [Infinity, Infinity, Infinity],
        max = [-Infinity, -Infinity, -Infinity];
      for (let k = 0; k < a.length; k += 13)
        for (let m = 0; m < 3; m++) {
          min[m] = Math.min(min[m], a[k + m]);
          max[m] = Math.max(max[m], a[k + m]);
        }
      this.gl.addChunk(new Float32Array(a), min as [number, number, number], max as [number, number, number]);
    }
    this.vertices = [];
    this.mat = [0.15, 0, 0, 0];
  }
  cone(x: number, y: number, z: number, r: number, h: number, col: V3, segs = 8) {
    const slope = r / h;
    for (let k = 0; k < segs; k++) {
      const a0 = (k / segs) * TAU,
        a1 = ((k + 1) / segs) * TAU,
        am = (a0 + a1) / 2;
      this.vertex([x + Math.cos(a0) * r, y, z + Math.sin(a0) * r], unit([Math.cos(a0), slope, Math.sin(a0)]), col);
      this.vertex([x, y + h, z], unit([Math.cos(am), slope, Math.sin(am)]), mul(col, 1.15));
      this.vertex([x + Math.cos(a1) * r, y, z + Math.sin(a1) * r], unit([Math.cos(a1), slope, Math.sin(a1)]), col);
    }
  }
  /** Tapered tube from a to b. */
  tube(a: V3, b: V3, ra: number, rb: number, col: V3, n = 7) {
    const dir = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const u = unit(cross(dir, Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
      v = cross(dir, u);
    for (let i = 0; i < n; i++) {
      const t0 = (i / n) * TAU,
        t1 = ((i + 1) / n) * TAU;
      const n0 = [u[0] * Math.cos(t0) + v[0] * Math.sin(t0), u[1] * Math.cos(t0) + v[1] * Math.sin(t0), u[2] * Math.cos(t0) + v[2] * Math.sin(t0)],
        n1 = [u[0] * Math.cos(t1) + v[0] * Math.sin(t1), u[1] * Math.cos(t1) + v[1] * Math.sin(t1), u[2] * Math.cos(t1) + v[2] * Math.sin(t1)];
      const a0 = [a[0] + n0[0] * ra, a[1] + n0[1] * ra, a[2] + n0[2] * ra],
        a1 = [a[0] + n1[0] * ra, a[1] + n1[1] * ra, a[2] + n1[2] * ra],
        b0 = [b[0] + n0[0] * rb, b[1] + n0[1] * rb, b[2] + n0[2] * rb],
        b1 = [b[0] + n1[0] * rb, b[1] + n1[1] * rb, b[2] + n1[2] * rb];
      this.vertex(a0, n0, col);
      this.vertex(b0, n0, col);
      this.vertex(b1, n1, col);
      this.vertex(a0, n0, col);
      this.vertex(b1, n1, col);
      this.vertex(a1, n1, col);
    }
  }
  rock(x: number, y: number, z: number, r: number, rnd: () => number, snow: boolean) {
    const L = this.land,
      col = mix(L.rock, L.rock2, rnd());
    this.surf(SURF.rock, 0.2);
    const from = this.vertices.length,
      more = this.rich ? 3 : 0;
    this.blob(x, y, z, r * (0.9 + rnd() * 0.3), r * (0.65 + rnd() * 0.25), r * (0.85 + rnd() * 0.3), col, 0, 5 + more, 9 + more);
    this.rough(from, r * 0.08);
    this.surf(snow ? SURF.snow : SURF.leaves, 0.2);
    if (snow) this.blob(x, y + r * 0.5, z, r * 0.62, r * 0.22, r * 0.6, [0.88, 0.92, 0.97], 0, 3, 8);
    else if (this.course?.biome !== "gorge") this.blob(x, y + r * 0.45, z, r * 0.55, r * 0.2, r * 0.5, mix(col, [0.12, 0.25, 0.06], 0.55), 0, 3, 8);
  }
  plant(kind: Kind, x: number, y: number, z: number, rnd: () => number, snow: boolean, night: boolean) {
    const L = this.land,
      leaf = L.leaf[Math.floor(rnd() * L.leaf.length)],
      s = 0.75 + rnd() * 0.55;
    const snowy = (col: V3) => (snow ? mix(col, [0.9, 0.93, 0.97], 0.55) : col);
    const from = this.vertices.length,
      more = this.rich ? 2 : 0,
      wood = () => this.surf(SURF.wood, 0.08),
      green = () => this.surf(SURF.leaves, 0.08);
    this.material(0.08);
    if (kind === "pine") {
      wood();
      const h = (5.5 + rnd() * 5) * s;
      this.box(x, y + h * 0.12, z, 0.32 * s, h * 0.26, 0.32 * s, L.trunk);
      green();
      for (let k = 0; k < 3; k++) {
        const r = (1.9 - k * 0.5) * s * (0.85 + rnd() * 0.2);
        this.cone(x, y + h * (0.18 + k * 0.24), z, r, h * 0.42, snowy(mul(leaf, 0.85 + k * 0.08)), 7 + more);
      }
      this.rough(from, 0.12 * s);
      if (snow) this.cone(x, y + h * 0.76, z, 0.55 * s, h * 0.24, [0.92, 0.95, 0.99], 6);
    } else if (kind === "round" || kind === "birch") {
      const birch = kind === "birch",
        h = (birch ? 4.2 : 3.4) * s;
      wood();
      this.box(x, y + h / 2, z, (birch ? 0.22 : 0.36) * s, h, (birch ? 0.22 : 0.36) * s, birch ? [0.82, 0.8, 0.74] : L.trunk);
      const r = (birch ? 1.3 : 2.1) * s;
      green();
      const crown = this.vertices.length;
      this.blob(x, y + h + r * 0.45, z, r, r * 0.9, r, snowy(leaf), 0, 4 + more, 8 + more);
      this.blob(x + r * 0.55, y + h + r * 0.1, z - r * 0.3, r * 0.7, r * 0.65, r * 0.7, snowy(mul(leaf, 0.85)), 0, 3 + more, 7 + more);
      this.blob(x - r * 0.5, y + h + r * 0.2, z + r * 0.35, r * 0.65, r * 0.6, r * 0.65, snowy(mul(leaf, 1.12)), 0, 3 + more, 7 + more);
      this.rough(crown, r * 0.1);
    } else if (kind === "willow") {
      const h = 3.2 * s,
        lean = (rnd() - 0.5) * 0.6;
      wood();
      this.tube([x, y - 0.2, z], [x + lean, y + h, z], 0.3 * s, 0.22 * s, L.trunk);
      const r = 2.6 * s;
      green();
      this.blob(x + lean, y + h + 0.4, z, r, r * 0.55, r, snowy(mix(leaf, [0.6, 0.75, 0.25], 0.35)), 0, 5, 10);
      // Hanging fronds.
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * TAU + rnd() * 0.3,
          px = x + lean + Math.cos(a) * r * 0.85,
          pz = z + Math.sin(a) * r * 0.85;
        this.box(px, y + h - 0.6, pz, 0.32, 1.9 * s, 0.32, snowy(mix(leaf, [0.55, 0.72, 0.22], 0.45)));
      }
    } else if (kind === "palm") {
      const h = (5 + rnd() * 2.5) * s,
        bend = (rnd() - 0.5) * 1.6;
      wood();
      let prev = [x, y - 0.2, z];
      for (let k = 1; k <= 5; k++) {
        const t = k / 5,
          p = [x + bend * t * t, y + h * t, z + bend * 0.4 * t * t];
        this.tube(prev, p, 0.24 * s * (1 - t * 0.3), 0.22 * s * (1 - t * 0.3), mix(L.trunk, [0.55, 0.45, 0.3], t * 0.4), 6);
        prev = p;
      }
      const top = prev;
      green();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU + rnd() * 0.4,
          cx = Math.cos(a),
          cz = Math.sin(a),
          len = 2.8 * s;
        const tip = [top[0] + cx * len, top[1] - 1.1 * s, top[2] + cz * len],
          mid = [top[0] + cx * len * 0.55, top[1] + 0.25, top[2] + cz * len * 0.55];
        const side = [-cz * 0.55 * s, 0, cx * 0.55 * s];
        this.tri(top, [mid[0] + side[0], mid[1], mid[2] + side[2]], mid, leaf);
        this.tri(top, mid, [mid[0] - side[0], mid[1], mid[2] - side[2]], leaf);
        this.tri(mid, [mid[0] + side[0], mid[1], mid[2] + side[2]], tip, mul(leaf, 0.85));
        this.tri(mid, tip, [mid[0] - side[0], mid[1], mid[2] - side[2]], mul(leaf, 0.85));
      }
      this.blob(top[0], top[1] - 0.15, top[2], 0.35, 0.3, 0.35, [0.35, 0.22, 0.1], 0, 3, 6);
    } else if (kind === "bush") {
      const r = (0.7 + rnd() * 0.6) * s;
      green();
      this.blob(x, y + r * 0.45, z, r * 1.2, r * 0.8, r, snowy(mul(leaf, 0.9)), 0, 4 + more, 8 + more);
      this.rough(from, r * 0.1);
      if (!snow && !night && rnd() < 0.35)
        this.with([0.3, 0.1], () => {
          for (let k = 0; k < 5; k++)
            this.blob(x + (rnd() - 0.5) * r * 1.6, y + r * (0.7 + rnd() * 0.4), z + (rnd() - 0.5) * r * 1.4, 0.09, 0.09, 0.09, [0.9, 0.18, 0.2], 0, 2, 4);
        });
    } else if (kind === "reed") {
      const col = snow ? [0.62, 0.58, 0.45] : mix(leaf, [0.5, 0.48, 0.2], 0.4);
      for (let k = 0; k < 6; k++) {
        const px = x + (rnd() - 0.5) * 1.2,
          pz = z + (rnd() - 0.5) * 1.2,
          h = 0.9 + rnd() * 0.9;
        this.box(px, y + h / 2 - 0.25, pz, 0.05, h, 0.05, col, (rnd() - 0.5) * 0.25, (rnd() - 0.5) * 0.25);
        if (k < 2) this.blob(px, y + h - 0.2, pz, 0.06, 0.18, 0.06, [0.3, 0.17, 0.08], 0, 3, 5);
      }
    } else if (kind === "boulder") this.rock(x, y - 0.2, z, (0.5 + rnd() * 1.1) * s, rnd, snow);
    else if (kind === "ice") {
      const r = (0.8 + rnd() * 1.4) * s;
      this.with([0.9, 0.05, 0.1], () => this.box(x, y + r * 0.3, z, r * 1.4, r * 1.1, r, [0.55, 0.78, 0.92], (rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.4, rnd() * 3));
    } else if (kind === "flower") {
      if (snow) return;
      const cols = [lin("#f2d24a"), lin("#f08ab0"), lin("#ffffff"), lin("#b48cf0")];
      const col = cols[Math.floor(rnd() * cols.length)];
      this.with([0.2, 0.05], () => {
        for (let k = 0; k < 7; k++) this.box(x + (rnd() - 0.5) * 1.6, y + 0.1, z + (rnd() - 0.5) * 1.6, 0.13, 0.07, 0.13, col, 0, 0, rnd() * 3);
      });
    }
  }
  lantern(x: number, y: number, z: number) {
    this.material(0.3);
    this.box(x, y + 1.1, z, 0.1, 2.2, 0.1, [0.08, 0.07, 0.06]);
    this.box(x, y + 2.25, z, 0.32, 0.06, 0.32, [0.08, 0.07, 0.06]);
    this.with([0.2, 3.2], () => this.blob(x, y + 2.0, z, 0.2, 0.25, 0.2, [1, 0.62, 0.25], 0, 3, 6));
  }
  /** Run `fn` at the origin, then place what it built at `o` with axes ax (along), ay (up), az. */
  orient(o: V3, ax: V3, ay: V3, az: V3, fn: () => void) {
    const begin = this.vertices.length;
    fn();
    const v = this.vertices;
    for (let k = begin; k < v.length; k += 13) {
      const x = v[k],
        y = v[k + 1],
        z = v[k + 2],
        nx = v[k + 3],
        ny = v[k + 4],
        nz = v[k + 5];
      v[k] = o[0] + ax[0] * x + ay[0] * y + az[0] * z;
      v[k + 1] = o[1] + ax[1] * x + ay[1] * y + az[1] * z;
      v[k + 2] = o[2] + ax[2] * x + ay[2] * y + az[2] * z;
      v[k + 3] = ax[0] * nx + ay[0] * ny + az[0] * nz;
      v[k + 4] = ax[1] * nx + ay[1] * ny + az[1] * nz;
      v[k + 5] = ax[2] * nx + ay[2] * ny + az[2] * nz;
    }
  }
  /** Banner text centred on x = 0, readable from +z. Returns nothing; builds at the origin. */
  label(s: string, y: number, size: number, col: V3) {
    const w = this.text(s, 0, 0, 0, size, 1, 0, col, false);
    this.text(s, -w / 2, y, 0.06, size, 1, 0, col);
  }
  gate(gt: Course["gateAt"][number], n: number, c: Course, night: boolean, into: (x: number, z: number) => void) {
    const h = c.h[clamp(Math.round(gt.s), 0, c.n - 1)],
      f = [Math.cos(h), 0, Math.sin(h)],
      r = [-Math.sin(h), 0, Math.cos(h)];
    const y = at(c, c.y, gt.s),
      ink = c.loop ? lin("#ff8a1e") : n % 2 ? lin("#e03c3c") : lin("#25b45a");
    into(gt.x, gt.z);
    for (const side of [-1, 1]) {
      const px = gt.x + r[0] * side * gt.w * 0.5,
        pz = gt.z + r[2] * side * gt.w * 0.5;
      this.material(0.5);
      this.blob(px, y + 0.05, pz, 0.38, 0.22, 0.38, ink, 0, 4, 10);
      for (let k = 0; k < 6; k++) this.box(px, y + 0.35 + k * 0.42, pz, 0.12, 0.42, 0.12, k % 2 ? WHITE : ink);
      if (night) this.with([0.3, 3], () => this.blob(px, y + 2.95, pz, 0.16, 0.2, 0.16, [1, 0.7, 0.3], 0, 3, 6));
      else this.with([0.3, 0.5], () => this.box(px + f[0] * 0.25, y + 2.75, pz + f[2] * 0.25, 0.04, 0.3, 0.5, ink, 0, 0, -h));
    }
    // Wire and number plate over the middle, facing the boats coming downstream.
    this.orient([gt.x, y, gt.z], r, [0, 1, 0], mul(f, -1), () => {
      this.material(0.3);
      this.box(0, 2.85, 0, gt.w, 0.03, 0.03, DARK);
      this.box(0, 2.5, 0, 1.4, 0.75, 0.08, ink);
      this.with([0.3, 0.6], () => this.label(String(n + 1), 2.5 - 0.27, 0.09, WHITE));
    });
  }
  arch(c: Course, s: number, word: string, ink: V3, into: (x: number, z: number) => void, night: boolean, checks = false) {
    const i = clamp(Math.round(s), 0, c.n - 1),
      p = pointAt(c, s, 0),
      h = c.h[i],
      f = [Math.cos(h), 0, Math.sin(h)],
      r = [-Math.sin(h), 0, Math.cos(h)],
      span = c.w[i] + 4;
    into(p.x, p.z);
    this.orient([p.x, c.y[i], p.z], r, [0, 1, 0], mul(f, -1), () => {
      this.material(0.4);
      for (const side of [-1, 1]) {
        this.box((side * span) / 2, 2.6, 0, 0.45, 6.2, 0.45, [0.18, 0.18, 0.2]);
        this.box((side * span) / 2, 0.3, 0, 0.9, 1.2, 0.9, [0.3, 0.28, 0.25]);
      }
      this.box(0, 5.3, 0, span + 0.6, 1.3, 0.24, checks ? DARK : ink);
      if (checks)
        for (let k = 0; k < Math.floor(span / 0.6); k++)
          for (let row = 0; row < 2; row++)
            if ((k + row) % 2) this.box(-span / 2 + 0.3 + k * 0.6, 4.75 + row * 1.1, 0.13, 0.6, 0.3, 0.02, WHITE);
      this.with([0.3, night ? 1.6 : 0.5], () => this.label(word, 5.3 - 0.35, 0.12, checks ? WHITE : [1, 1, 1]));
      // Flags on top.
      for (let k = 0; k < 5; k++) {
        const x = -span / 2 + (span * (k + 0.5)) / 5;
        this.box(x, 6.4, 0, 0.04, 0.9, 0.04, DARK);
        this.box(x + 0.25, 6.7, 0, 0.5, 0.32, 0.02, BOATS[k % BOATS.length]);
      }
    });
  }
  /** A few cheering spectators and a dock near the finish. */
  crowd(c: Course, rnd: () => number, into: (x: number, z: number) => void) {
    const s0 = c.length - 18;
    for (let k = 0; k < 16; k++) {
      const s = s0 + rnd() * 20,
        i = clamp(Math.round(s), 0, c.n - 1),
        side = k % 2 ? 1 : -1,
        p = pointAt(c, s, side * (c.w[i] / 2 + 3 + rnd() * 4));
      const b = this.bank(p.x, p.z),
        y = this.height(b.d, b.base, p.x, p.z);
      into(p.x, p.z);
      const shirt = BOATS[Math.floor(rnd() * BOATS.length)],
        skin = SKINS[Math.floor(rnd() * SKINS.length)];
      this.material(0.2);
      this.blob(p.x, y + 0.65, p.z, 0.26, 0.45, 0.22, shirt, 0, 4, 8);
      this.blob(p.x, y + 1.3, p.z, 0.19, 0.2, 0.19, skin, 0, 4, 8);
      if (rnd() < 0.5) {
        this.box(p.x, y + 1.6, p.z, 0.03, 1.1, 0.03, DARK);
        this.box(p.x + 0.2, y + 2.0, p.z, 0.4, 0.26, 0.02, BOATS[Math.floor(rnd() * BOATS.length)]);
      }
    }
  }

  // ——— boats ———
  /** Hull mesh for a craft and colour, in boat space (x forward, y up, z right). */
  hull(craft: "kayak" | "canoe", color: number) {
    const key = craft + color;
    const hit = this.hulls.get(key);
    if (hit) return hit;
    const prev = this.vertices;
    this.vertices = [];
    const H = HULL[craft],
      ink = BOATS[color % BOATS.length],
      under = mix(ink, WHITE, 0.55),
      canoe = craft === "canoe";
    const N = 16,
      M = 12;
    const ring = (u: number) => {
      const t = (u / N) * 2 - 1,
        w = (H.beam / 2) * Math.max(0.001, 1 - Math.abs(t) ** 2.3) ** 0.55,
        sheer = H.deck + 0.07 * t * t,
        keel = -H.keel * (1 - Math.abs(t) ** 3) + 0.04 * t * t;
      const pts: V3[] = [];
      for (let k = 0; k <= M; k++) {
        // k = 0: deck centre (kayak) or right gunwale (canoe), round to the keel and back.
        const a = (k / M) * TAU;
        if (canoe) {
          const b = (k / M) * Math.PI;
          const sz = Math.cos(b);
          pts.push([(t * H.len) / 2, sheer - (sheer - keel) * Math.sin(b) ** 0.8, w * Math.sign(sz) * Math.abs(sz) ** 0.7]);
        } else {
          const sz = Math.sin(a),
            cy = Math.cos(a);
          const y = cy >= 0 ? sheer + 0.045 * cy : sheer + (sheer - keel) * cy;
          pts.push([(t * H.len) / 2, y, w * Math.sign(sz) * Math.abs(sz) ** 0.75]);
        }
      }
      return pts;
    };
    const rings: V3[][] = [];
    for (let u = 0; u <= N; u++) rings.push(ring(u));
    this.material(0.65, 0, 0.1);
    for (let u = 0; u < N; u++)
      for (let k = 0; k < M; k++) {
        const a = rings[u][k],
          b = rings[u + 1][k],
          c = rings[u + 1][k + 1],
          d = rings[u][k + 1];
        const mid = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2];
        const top = !canoe && mid[1] > H.deck - 0.03;
        const col = top || (canoe && mid[1] > 0.02) ? ink : mid[1] > 0.01 ? mix(ink, under, 0.35) : under;
        const inside = [mid[0], H.deck * 0.5, 0];
        this.tri(a, b, c, col, 1, inside);
        this.tri(a, c, d, col, 1, inside);
        if (canoe) {
          // Inside of the canoe: wood.
          const inner = (p: V3): V3 => [p[0], p[1] + 0.012, p[2] * 0.94];
          const out = [mid[0], H.deck + 1, 0];
          this.tri(inner(a), inner(b), inner(c), lin("#a8794a"), 0.9, out);
          this.tri(inner(a), inner(c), inner(d), lin("#a8794a"), 0.9, out);
        }
      }
    if (canoe) {
      this.material(0.4);
      for (const side of [-1, 1])
        for (let u = 0; u < N; u++) {
          const a = rings[u][side > 0 ? 0 : M],
            b = rings[u + 1][side > 0 ? 0 : M];
          this.tube(a, b, 0.03, 0.03, lin("#6b4a2c"), 5);
        }
      for (const x of [1.5, 0.15, -1.35]) this.box(x, H.deck - 0.08, 0, 0.18, 0.04, H.beam * 0.88, lin("#7b5532"));
    } else {
      // Cockpit rim and a dark opening; deck lines.
      this.material(0.3);
      const sx = H.seats[0];
      this.blob(sx, H.deck + 0.05, 0, 0.42, 0.04, 0.27, DARK, 0, 3, 14);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * TAU;
        this.box(sx + Math.cos(a) * 0.42, H.deck + 0.07, Math.sin(a) * 0.27, 0.13, 0.04, 0.05, [0.08, 0.08, 0.09], 0, 0, -a + Math.PI / 2);
      }
      for (const end of [1, -1]) this.box(end * 1.15, H.deck + 0.06, 0, 0.9, 0.015, 0.02, [0.85, 0.85, 0.8]);
    }
    const out = new Float32Array(this.vertices);
    this.vertices = prev;
    this.hulls.set(key, out);
    return out;
  }
  /** Rotation of a boat: columns are where its x, y, z axes point. */
  frame(p: Pose) {
    const ch = Math.cos(p.h),
      sh = Math.sin(p.h),
      cp = Math.cos(p.pitch),
      sp = Math.sin(p.pitch),
      cr = Math.cos(p.roll),
      sr = Math.sin(p.roll);
    // Roll about x (right side down), then pitch about z (nose up), then yaw.
    const local = (x: number, y: number, z: number): V3 => {
      const y1 = y * cr - z * sr,
        z1 = y * sr + z * cr;
      const x2 = x * cp - y1 * sp,
        y2 = x * sp + y1 * cp;
      return [x2 * ch - z1 * sh, y2, x2 * sh + z1 * ch];
    };
    return { ax: local(1, 0, 0), ay: local(0, 1, 0), az: local(0, 0, 1) };
  }
  stamp(src: Float32Array | number[], from: number, out: number[], p: Pose, glow?: V3) {
    const { ax, ay, az } = this.frame(p);
    for (let k = from; k < src.length; k += 13) {
      const x = src[k],
        y = src[k + 1],
        z = src[k + 2],
        nx = src[k + 3],
        ny = src[k + 4],
        nz = src[k + 5];
      out.push(
        p.x + ax[0] * x + ay[0] * y + az[0] * z,
        p.y + ax[1] * x + ay[1] * y + az[1] * z,
        p.z + ax[2] * x + ay[2] * y + az[2] * z,
        ax[0] * nx + ay[0] * ny + az[0] * nz,
        ax[1] * nx + ay[1] * ny + az[1] * nz,
        ax[2] * nx + ay[2] * ny + az[2] * nz,
        glow ? glow[0] : src[k + 6],
        glow ? glow[1] : src[k + 7],
        glow ? glow[2] : src[k + 8],
        glow ? 0 : src[k + 9],
        glow ? 0.55 : src[k + 10],
        glow ? 0 : src[k + 11],
        glow ? 0 : src[k + 12],
      );
    }
  }
  /** Paddlers and paddles in boat space for one boat at time `time`. */
  crew(b: Boat, time: number, headSink: number[] | null = null) {
    const H = HULL[b.craft],
      canoe = b.craft === "canoe",
      ink = BOATS[b.color % BOATS.length],
      skin = SKINS[Math.floor(hash(b.color * 7 + 3, b.id.length) * SKINS.length)];
    const helmet = mix(ink, WHITE, 0.35),
      sleeve = mix(ink, DARK, 0.55);
    b.seats.forEach((seat, k) => {
      const sx = H.seats[k] ?? 0,
        y0 = H.deck - (canoe ? 0.12 : 0.02);
      // Body
      this.material(0.25);
      this.blob(sx, y0 + 0.36, 0, 0.2, 0.3, 0.23, sleeve, 0, 5, 10);
      this.blob(sx + 0.03, y0 + 0.4, 0, 0.21, 0.22, 0.25, ink, 0, 5, 10);
      // Heads go elsewhere for a first-person boat: other views still see them.
      const body = this.vertices;
      if (headSink) this.vertices = headSink;
      this.blob(sx + 0.02, y0 + 0.83, 0, 0.14, 0.15, 0.14, skin, 0, 5, 10);
      this.material(0.7);
      this.blob(sx, y0 + 0.9, 0, 0.155, 0.11, 0.15, helmet, 0, 4, 10);
      this.with([0.2], () => {
        for (const e of [-1, 1]) this.blob(sx + 0.15, y0 + 0.85, e * 0.05, 0.015, 0.022, 0.015, DARK, 0, 2, 4);
      });
      this.vertices = body;
      // Paddle pose: catch ahead, pull to the hip, lift out.
      const age = time - seat.at,
        dur = 0.62,
        ph = age >= 0 && age < dur ? age / dur : -1;
      const side = seat.side || 1;
      const water = -0.05;
      let blade: V3,
        centre: V3 = [sx + 0.28, y0 + 0.5, 0];
      if (ph >= 0) {
        const u = seat.back ? 1 - ph : ph;
        const dip = Math.sin(Math.PI * clamp(ph * 1.15, 0, 1));
        blade = [sx + 0.95 - 1.55 * u, water + 0.32 - 0.5 * dip, side * (canoe ? 0.62 : 0.78)];
        centre = [sx + 0.3 - 0.2 * u, y0 + 0.5, side * 0.06];
      } else if (seat.rudder) {
        const rs = Math.sign(seat.rudder);
        blade = [sx - 0.75, water + 0.02, rs * 0.72];
        centre = [sx + 0.12, y0 + 0.5, rs * 0.08];
      } else {
        const sway = Math.sin(time * 1.3 + k) * 0.06;
        blade = canoe ? [sx + 0.2, y0 + 0.2, side * 0.55] : [sx + 0.3, y0 + 0.46 + sway, 1.08];
      }
      this.material(0.5);
      const shaft = canoe ? 1.35 : 2.25;
      let d = unit([blade[0] - centre[0], blade[1] - centre[1], blade[2] - centre[2]]);
      if (!canoe && ph < 0 && !seat.rudder) d = unit([0, sm(-1, 1, Math.sin(time * 1.3 + k)) * 0.12 - 0.06, 1]);
      const half = canoe ? 0 : shaft / 2;
      const endA: V3 = canoe ? [centre[0] - d[0] * 0.35, centre[1] - d[1] * 0.35 + 0.25, centre[2] - d[2] * 0.35] : [centre[0] - d[0] * half, centre[1] - d[1] * half, centre[2] - d[2] * half],
        endB: V3 = canoe ? [centre[0] + d[0] * (shaft - 0.35), centre[1] + d[1] * (shaft - 0.35), centre[2] + d[2] * (shaft - 0.35)] : [centre[0] + d[0] * half, centre[1] + d[1] * half, centre[2] + d[2] * half];
      this.tube(endA, endB, 0.022, 0.022, [0.15, 0.15, 0.17], 6);
      const bladeAt = (p: V3, dir: V3, sgn: number) => {
        // A flat blade whose face looks fore and aft, so it pushes water back.
        const q: V3 = [p[0] - dir[0] * 0.42 * sgn, p[1] - dir[1] * 0.42 * sgn, p[2] - dir[2] * 0.42 * sgn];
        const wv = mul(unit(cross(dir, [1, 0, 0])), 0.1);
        const a: V3 = [q[0] + wv[0] * 0.5, q[1] + wv[1] * 0.5, q[2] + wv[2] * 0.5],
          b: V3 = [q[0] - wv[0] * 0.5, q[1] - wv[1] * 0.5, q[2] - wv[2] * 0.5],
          c2: V3 = [p[0] + wv[0], p[1] + wv[1], p[2] + wv[2]],
          d2: V3 = [p[0] - wv[0], p[1] - wv[1], p[2] - wv[2]];
        this.material(0.6, 0.04);
        this.tri(a, c2, d2, ink);
        this.tri(a, d2, b, ink);
      };
      bladeAt(endB, d, 1);
      if (!canoe) bladeAt(endA, d, -1);
      else this.box(endA[0], endA[1], endA[2], 0.05, 0.05, 0.14, [0.15, 0.15, 0.17]);
      // Arms to the shaft.
      const grips: V3[] = canoe
        ? [endA, [centre[0] + d[0] * 0.55, centre[1] + d[1] * 0.55, centre[2] + d[2] * 0.55]]
        : [
            [centre[0] - d[0] * 0.38, centre[1] - d[1] * 0.38, centre[2] - d[2] * 0.38],
            [centre[0] + d[0] * 0.38, centre[1] + d[1] * 0.38, centre[2] + d[2] * 0.38],
          ];
      for (const g of grips) {
        const e = g[2] >= 0 ? 1 : -1,
          sh: V3 = [sx + 0.04, y0 + 0.6, e * 0.2],
          elbow: V3 = [(sh[0] + g[0]) / 2 - 0.05, Math.min(sh[1], g[1]) - 0.1, (sh[2] + g[2]) / 2 + e * 0.08];
        this.material(0.25);
        this.tube(sh, elbow, 0.055, 0.05, sleeve, 6);
        this.tube(elbow, g, 0.05, 0.045, skin, 6);
        this.blob(g[0], g[1], g[2], 0.05, 0.05, 0.05, skin, 0, 3, 5);
      }
    });
  }
  /** Boat pose from the latest snapshot, moved on to the present. */
  posesFor(s: Row, ahead: number, dt: number, time: number) {
    const k = Math.exp(-dt * 8);
    const out = new Map<string, Pose>();
    for (const b of s.boats) {
      const c = this.corr.get(b.id) ?? { x: 0, z: 0, h: 0 };
      c.x *= k;
      c.z *= k;
      c.h *= k;
      this.corr.set(b.id, c);
      const moving = s.phase === "race" && b.finish < 0 ? 1 : s.phase === "race" || s.phase === "over" ? 0.6 : 0;
      const a = ahead * moving;
      const speed = Math.hypot(b.vx, b.vz);
      out.set(b.id, this.pose(b, b.x + b.vx * a + c.x, b.y + b.vy * a * (b.air ? 1 : 0), b.z + b.vz * a + c.z, b.h + b.r * a + c.h, speed, time));
    }
    return out;
  }
  pose(b: Boat, x: number, y: number, z: number, h: number, speed: number, time: number): Pose {
    const stable = b.craft === "canoe" ? 0.6 : 1;
    let roll = clamp(b.r * speed * 0.035, -0.22, 0.22) * stable + Math.sin(time * 7.5) * b.wobble * 0.18;
    // A stroke leans the boat a touch toward the blade.
    for (const seat of b.seats) {
      const age = time - seat.at;
      if (age >= 0 && age < 0.6) roll += seat.side * 0.05 * Math.sin((age / 0.6) * Math.PI) * stable;
    }
    roll += Math.sin(time * 1.7 + b.color) * 0.012;
    const pitch = clamp(b.vy * 0.06, -0.35, 0.2) + Math.sin(time * 2.1 + b.color * 2) * 0.008 - (b.air ? 0.12 : 0);
    return { b, x, y: y + Math.sin(time * 2.3 + b.color) * 0.015, z, h, roll, pitch, speed };
  }

  // ——— network ———
  receive(s: Row, stamp: number) {
    const old = this.row,
      now = performance.now();
    if (old && old.round === s.round && old.course === s.course && s.phase === "race") {
      const a0 = this.snaps.presentAhead(now, 0.15);
      this.snaps.push(s, stamp);
      const a1 = this.snaps.presentAhead(now, 0.15);
      for (const b of s.boats) {
        const o = old.boats.find((q) => q.id === b.id);
        const c = this.corr.get(b.id) ?? { x: 0, z: 0, h: 0 };
        if (!o) continue;
        const ox = o.x + o.vx * a0 + c.x,
          oz = o.z + o.vz * a0 + c.z,
          oh = o.h + o.r * a0 + c.h;
        const nx = b.x + b.vx * a1,
          nz = b.z + b.vz * a1,
          nh = b.h + b.r * a1;
        c.x = ox - nx;
        c.z = oz - nz;
        c.h = angle(oh - nh);
        if (Math.hypot(c.x, c.z) > 6) c.x = c.z = c.h = 0;
        this.corr.set(b.id, c);
      }
    } else {
      this.snaps.push(s, stamp);
      this.corr.clear();
    }
    // First snapshot: old events are history. A restarted server counts from 1 again.
    const top = s.events.reduce((m, e) => Math.max(m, e.id), 0);
    if (!old || top < this.lastRowEvent - 200) this.lastRowEvent = top;
    this.row = s;
    this.events(s, now);
    // Countdown beeps.
    if (s.phase === "countdown" && Math.floor(s.clock) !== Math.floor(this.lastClock) && s.clock < 0) this.tone(660, 660, 0.18, 0.09, "square");
    this.lastClock = s.clock;
  }
  /** Boats this screen paddles (each tandem boat once). */
  mine(s: Row) {
    return s.boats.filter((b) => b.crew.some((id) => s.players.some((p) => p.id === id && !p.bot && p.display === this.display)));
  }
  events(s: Row, now: number) {
    const mine = new Set(this.mine(s).map((b) => b.id));
    const t = now / 1000;
    const near = (x: number, z: number) => {
      let d = Infinity;
      for (const v of this.rowViews) {
        const p = this.poses.get(v.boat);
        if (p) d = Math.min(d, Math.hypot(p.x - x, p.z - z));
      }
      return d === Infinity ? 0.4 : clamp(1.2 - d / 40, 0, 1);
    };
    for (const e of s.events) {
      if (e.id <= this.lastRowEvent) continue;
      this.lastRowEvent = e.id;
      if (s.time - e.time > 0.6) continue;
      const own = mine.has(e.boat),
        b = s.boats.find((q) => q.id === e.boat),
        vol = own ? 1 : near(e.x, e.z) * 0.6;
      const dx = b ? b.vx * 0.3 : 0,
        dz = b ? b.vz * 0.3 : 0;
      switch (e.kind) {
        case "stroke":
          this.gfx.splash(e.x, e.y, e.z, dx, dz, e.power, t);
          this.splashSound(e.power, vol);
          break;
        case "drop":
          this.gfx.spray(e.x, e.y, e.z, Math.min(1, e.power), t);
          this.whoosh(vol);
          break;
        case "splash":
          this.gfx.spray(e.x, e.y, e.z, 1, t);
          this.splashSound(1, vol);
          this.whoosh(vol * 0.8);
          if (own) this.shakeEnd = now + 380;
          break;
        case "bump":
        case "rock":
          this.gfx.spray(e.x, e.y, e.z, 0.35, t);
          if (vol > 0.05) {
            this.tone(140, 60, 0.22, 0.16 * vol, "sine");
            this.click(300, 0.8, 0.12, 0.2 * vol, "lowpass");
          }
          if (own) this.shakeEnd = now + 260;
          break;
        case "gate": {
          if (own) {
            this.tone(880, 880, 0.12, 0.08, "triangle");
            setTimeout(() => this.tone(1320, 1320, 0.22, 0.07, "triangle"), 90);
          }
          const g = this.course?.gateAt.find((q) => Math.hypot(q.x - e.x, q.z - e.z) < 30);
          if (g) this.flashes.push({ x: g.x, y: e.y, z: g.z, w: g.w, h: this.course!.h[clamp(Math.round(g.s), 0, this.course!.n - 1)], at: now, col: e.text === "BUOY!" ? [1, 0.6, 0.2] : [0.3, 1, 0.5] });
          break;
        }
        case "miss":
          if (own) this.tone(190, 150, 0.35, 0.1, "sawtooth");
          break;
        case "sync":
          if (own) [1046, 1318, 1568].forEach((f, k) => setTimeout(() => this.tone(f, f, 0.18, 0.05, "sine"), k * 55));
          break;
        case "go":
          this.tone(990, 990, 0.5, 0.1, "square");
          this.roar(0.35);
          break;
        case "start":
        case "drill":
          if (own) {
            this.tone(784, 784, 0.12, 0.07, "triangle");
            setTimeout(() => this.tone(1175, 1175, 0.25, 0.06, "triangle"), 100);
          }
          break;
        case "finish":
          if (own || vol > 0.3) {
            this.roar(own ? 0.9 : 0.4);
            if (own) [523, 659, 784, 1046].forEach((f, k) => setTimeout(() => this.tone(f, f, 0.3, 0.07, "triangle"), k * 110));
          }
          if (own) this.confetti(e.x, e.y, e.z, t);
          break;
      }
    }
  }
  confetti(x: number, y: number, z: number, t: number) {
    void t;
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * TAU,
        sp = 1 + Math.random() * 3;
      const col = BOATS[i % BOATS.length].map((v) => v * 1.4);
      this.gfx.pool.add(x, y + 2, z, Math.cos(a) * sp, 3 + Math.random() * 4, Math.sin(a) * sp, 2.2, 0.07, [...col, 1], { grav: 0.5, drag: 0.9 });
    }
  }
  splashSound(power: number, vol: number) {
    if (vol < 0.04) return;
    const p = clamp(power, 0, 1);
    this.click(700 + 700 * p + Math.random() * 200, 0.9, 0.12 + p * 0.1, (0.08 + 0.16 * p) * vol, "bandpass");
    this.tone(190 + Math.random() * 30, 95, 0.12, 0.04 * vol * (0.5 + p), "sine");
  }
  whoosh(vol: number) {
    if (vol < 0.04) return;
    this.click(420, 0.5, 0.55, 0.25 * vol, "lowpass");
    this.click(1800, 0.6, 0.45, 0.12 * vol, "bandpass");
  }
  /** River rush, birds and crickets. */
  ambience(dt: number, rough: number, fall: number, hour: number) {
    if (!this.audio || this.muted) {
      if (this.river && this.audio) this.river.gain.gain.setTargetAtTime(0, this.audio.currentTime, 0.1);
      return;
    }
    const a = this.audio;
    if (!this.river) {
      const len = a.sampleRate * 2,
        buf = a.createBuffer(1, len, a.sampleRate),
        d = buf.getChannelData(0);
      let b0 = 0,
        b1 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.97 * b0 + w * 0.08;
        b1 = 0.6 * b1 + w * 0.25;
        d[i] = b0 + b1 * 0.4;
      }
      const src = a.createBufferSource(),
        filter = a.createBiquadFilter(),
        gain = a.createGain();
      src.buffer = buf;
      src.loop = true;
      filter.type = "lowpass";
      filter.frequency.value = 700;
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.sfxOut());
      src.start();
      this.river = { src, gain, filter };
    }
    const target = this.menu ? 0.05 : 0.07 + rough * 0.12 + fall * 0.2;
    this.river.gain.gain.setTargetAtTime(target, a.currentTime, 0.4);
    this.river.filter.frequency.setTargetAtTime(600 + rough * 900 + fall * 1400, a.currentTime, 0.4);
    this.nextChirp -= dt;
    if (this.nextChirp <= 0) {
      if (hour === 3) {
        this.nextChirp = 0.6 + Math.random() * 0.9;
        for (let k = 0; k < 3; k++) setTimeout(() => this.tone(4300, 4250, 0.035, 0.012, "sine"), k * 70);
      } else if (this.course?.biome !== "glacier") {
        this.nextChirp = 2.5 + Math.random() * 4;
        const f = 2200 + Math.random() * 1600;
        for (let k = 0; k < 2 + Math.floor(Math.random() * 3); k++) setTimeout(() => this.tone(f, f * 1.25, 0.07, 0.018, "sine"), k * 120);
      } else this.nextChirp = 5;
    }
  }

  // ——— demo boats for the menu ———
  stepDemo(dt: number, course: string) {
    const c = buildCourse(course);
    if (!this.demoRun || this.demoRun.course !== course) {
      const boats = [0, 1, 2].map((k) => newBoat("demo" + k, k === 1 ? "canoe" : "kayak", [3, 0, 5][k], "", k === 1 ? ["a", "b"] : ["a"], true));
      boats.forEach((b, k) => {
        const g = gridSpot(c, k, 3);
        placeBoat(c, b, g.s + 8, g.off);
      });
      this.demoRun = { course, boats, minds: boats.map((_, k) => ({ next: k * 0.2, level: 2 - (k % 2), err: 0, errAt: 0 })), time: 0, carry: 0 };
    }
    const d = this.demoRun,
      t = performance.now() / 1000;
    const hooks: Hooks = {
      event: (kind, b, x, y, z, side, power) => {
        if (kind === "stroke") this.gfx.splash(x, y, z, b.vx * 0.3, b.vz * 0.3, power, t);
        else if (kind === "drop" || kind === "splash") this.gfx.spray(x, y, z, 0.8, t);
        void side;
      },
    };
    d.carry += Math.min(0.1, dt);
    let rnd = d.time * 1000;
    while (d.carry >= C.dt) {
      d.carry -= C.dt;
      d.time += C.dt;
      d.boats.forEach((b, k) => {
        const m = d.minds[k];
        for (let seat = 0; seat < b.seats.length; seat++) {
          const r = botDecide(c, b, m, d.time, () => ((rnd = (rnd * 9301 + 49297) % 233280), rnd / 233280));
          b.seats[seat].rudder = r.rudder;
          if (r.stroke) addStroke(b, seat, r.stroke.side, r.stroke.power, r.stroke.back, d.time, hooks);
        }
        const { s0 } = stepBoat(c, b, d.time, C.dt, hooks);
        checkGates(c, b, s0);
        if (!c.loop && b.s > c.length - 6) {
          const g = gridSpot(c, k, 3);
          placeBoat(c, b, g.s + 8, g.off);
        }
      });
    }
    return d;
  }

  // ——— cameras ———
  spring(key: string, eye: V3, look: V3, dt: number, w = 5) {
    let sp = this.springs.get(key);
    const now = performance.now();
    if (!sp || now - sp.at > 600 || Math.hypot(sp.eye[0] - eye[0], sp.eye[2] - eye[2]) > 40) {
      sp = { eye: eye.slice(), look: look.slice(), ev: [0, 0, 0], lv: [0, 0, 0], yaw: 0, at: now };
      this.springs.set(key, sp);
    }
    sp.at = now;
    // Critically damped: no overshoot, settles in ~1/w seconds.
    const stepV = (x: V3, v: V3, to: V3) => {
      for (let k = 0; k < 3; k++) {
        const a = -2 * w * v[k] - w * w * (x[k] - to[k]);
        v[k] += a * dt;
        x[k] += v[k] * dt;
      }
    };
    stepV(sp.eye, sp.ev, eye);
    stepV(sp.look, sp.lv, look);
    return sp;
  }
  camFor(key: string, p: Pose, dt: number, mode: number, t: number) {
    const sp0 = this.springs.get(key + ":yaw");
    let yaw = sp0 ? sp0.yaw : p.h;
    // Follow the heading, smoothed, leaning toward the travel direction when the boat drifts.
    const travel = p.speed > 0.6 ? Math.atan2(p.b.vz, p.b.vx) : p.h;
    const want = p.h + angle(travel - p.h) * 0.35;
    yaw += angle(want - yaw) * (1 - Math.exp(-dt / (mode === 1 ? 0.08 : 0.4)));
    if (sp0) sp0.yaw = yaw;
    else this.springs.set(key + ":yaw", { eye: [0, 0, 0], look: [0, 0, 0], ev: [0, 0, 0], lv: [0, 0, 0], yaw, at: 0 });
    const f = [Math.cos(yaw), 0, Math.sin(yaw)];
    let eye: V3, look: V3;
    if (this.menu || this.row?.phase === "over") {
      const a = t * 0.09 + p.b.color;
      const r = this.row?.phase === "over" ? 8 : 9.5;
      eye = [p.x + Math.cos(a) * r, p.y + 3.1, p.z + Math.sin(a) * r];
      look = [p.x + f[0] * 2, p.y + 0.6, p.z + f[2] * 2];
    } else if (mode === 1) {
      // Your eyes, a touch behind where the head is drawn (it isn't, in this view): the shaft,
      // hands and blades sit low in front, as they do in a real kayak.
      const H = HULL[p.b.craft],
        seat = this.row?.players.find((q) => q.display === this.display && !q.bot && q.boat === p.b.id)?.seat ?? 0,
        sx = (H.seats[seat] ?? 0) - 0.12;
      const { ax, ay } = this.frame({ ...p, roll: p.roll * 0.35 });
      const y = H.deck - (p.b.craft === "canoe" ? 0.12 : 0.02) + 0.88;
      eye = [p.x + ax[0] * sx + ay[0] * y, p.y + ax[1] * sx + ay[1] * y, p.z + ax[2] * sx + ay[2] * y];
      look = [eye[0] + f[0] * 10, eye[1] - 2.3, eye[2] + f[2] * 10];
      return { eye, look, fov: 72 };
    } else if (mode === 2) {
      eye = [p.x - f[0] * 12, p.y + 10, p.z - f[2] * 12];
      look = [p.x + f[0] * 7, p.y, p.z + f[2] * 7];
    } else {
      const back = 4.7 + Math.min(1.3, p.speed * 0.2);
      eye = [p.x - f[0] * back, p.y + 1.95, p.z - f[2] * back];
      look = [p.x + f[0] * 5, p.y + 0.45, p.z + f[2] * 5];
    }
    // Keep the camera out of the ground and above the water.
    const g = Math.max(this.groundAt(eye[0], eye[2]) + 1.2, this.waterAt(eye[0], eye[2]) + 0.9);
    if (eye[1] < g) eye[1] = g;
    const sp = this.spring(key + ":" + mode + (this.menu ? "m" : ""), eye, look, dt, this.menu ? 2.2 : mode === 2 ? 3.2 : 4.5);
    const e = sp.eye.slice();
    const g2 = Math.max(this.groundAt(e[0], e[2]) + 1, this.waterAt(e[0], e[2]) + 0.7);
    if (e[1] < g2) e[1] = g2;
    return { eye: e, look: sp.look.slice(), fov: mode === 2 ? 58 : 62 };
  }

  // ——— frame ———
  render = () => {
    this.raf = requestAnimationFrame(this.render);
    const canvas = this.canvas,
      w = Math.round(canvas.clientWidth * this.gl.scale),
      h = Math.round(canvas.clientHeight * this.gl.scale);
    if (!w || !h) return;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const now = performance.now(),
      t = now / 1000,
      dt = Math.min(0.1, Math.max(0, (now - (this.lastTime || now)) / 1000));
    this.lastTime = now;
    const s = this.row,
      live = !!s && !this.menu && s.phase !== "lobby";
    const id = s && !this.menu ? s.course : this.preview.course,
      hour = s && !this.menu ? s.hour : this.preview.hour,
      weather = s && !this.menu ? s.weather : this.preview.weather;
    this.world(id, hour, weather);
    const c = this.course!;
    const hr = hour < 0 ? c.hour : hour,
      wx = weather < 0 ? c.weather : weather;
    // Boats at the present time.
    let poses: Map<string, Pose>;
    let follow: string[];
    if (live) {
      const run = s!.phase === "race" && !s!.paused && !s!.away;
      const ahead = run ? this.snaps.presentAhead(now, 0.15) : 0;
      const time = s!.time + ahead;
      poses = this.posesFor(s!, ahead, dt, time);
      const mine = this.mine(s!);
      if (mine.length) follow = mine.slice(0, 4).map((b) => b.id);
      else {
        const humans = s!.boats.filter((b) => !b.bot);
        const lead = [...(humans.length ? humans : s!.boats)].sort((a, b) => (a.finish >= 0 && b.finish >= 0 ? a.finish - b.finish : b.s - a.s))[0];
        follow = lead ? [lead.id] : [];
      }
      this.buildBoats(poses, time, s!);
    } else {
      const d = this.stepDemo(dt, id);
      poses = new Map(d.boats.map((b) => [b.id, this.pose(b, b.x, b.y, b.z, b.h, Math.hypot(b.vx, b.vz), d.time)]));
      follow = [d.boats[0].id];
      this.buildBoats(poses, d.time, null);
    }
    this.poses = poses;
    // Views: one per local boat, split when several boats paddle here.
    const n = Math.max(1, follow.length);
    const rects: [number, number, number, number][] =
      n === 1
        ? [[0, 0, w, h]]
        : n === 2
          ? [
              [0, 0, Math.floor(w / 2), h],
              [Math.floor(w / 2), 0, w - Math.floor(w / 2), h],
            ]
          : [
              [0, Math.floor(h / 2), Math.floor(w / 2), h - Math.floor(h / 2)],
              [Math.floor(w / 2), Math.floor(h / 2), w - Math.floor(w / 2), h - Math.floor(h / 2)],
              [0, 0, Math.floor(w / 2), Math.floor(h / 2)],
              [Math.floor(w / 2), 0, w - Math.floor(w / 2), Math.floor(h / 2)],
            ];
    const shake = this.reduced ? 0 : Math.max(0, (this.shakeEnd - now) / 380) * 0.12;
    const dynamic = new Float32Array(this.vertices);
    const fx = new Float32Array(this.fxv);
    const views: ViewDraw[] = [];
    this.rowViews = [];
    follow.forEach((bid, k) => {
      const p = poses.get(bid);
      const rect = rects[k];
      if (!p || !rect) return;
      const cam = this.camFor(bid, p, dt, this.cam, t);
      if (shake) {
        cam.eye[1] += Math.sin(now * 0.09) * shake;
        cam.eye[0] += Math.sin(now * 0.073) * shake * 0.6;
      }
      const aspect = rect[2] / rect[3];
      const fov = aspect < 1.1 ? cam.fov + 12 : cam.fov;
      const vp = camera(aspect, cam.eye, cam.look, fov, 0);
      let own = dynamic;
      if (this.fpHeads.size) {
        const extra: number[] = [];
        for (const [id, a] of this.fpHeads) if (id !== bid) for (const x of a) extra.push(x);
        if (extra.length) {
          own = new Float32Array(dynamic.length + extra.length);
          own.set(dynamic);
          own.set(extra, dynamic.length);
        }
      }
      const v: ViewDraw = { rect, vp, eye: cam.eye, dynamic: own, fx };
      const fwd = unit([cam.look[0] - cam.eye[0], cam.look[1] - cam.eye[1], cam.look[2] - cam.eye[2]]);
      const right = unit(cross(fwd, [0, 1, 0])),
        up = cross(right, fwd);
      this.gfx.basis.set(v, { right: right as [number, number, number], up: up as [number, number, number] });
      views.push(v);
      this.rowViews.push({ boat: bid, rect });
    });
    const main = poses.get(follow[0]);
    if (main) this.gl.lightFocus = [main.x, main.y, main.z];
    // Water inputs: nearby boats (wakes) and rocks (foam).
    const list = [...poses.values()].sort((a, b) => (main ? Math.hypot(a.x - main.x, a.z - main.z) - Math.hypot(b.x - main.x, b.z - main.z) : 0)).slice(0, 8);
    this.gfx.boats = list.flatMap((p) => [p.x, p.z, p.h, p.speed]);
    if (main)
      this.gfx.rocks = [...c.rockAt]
        .sort((a, b) => Math.abs(a.s - main.b.s) - Math.abs(b.s - main.b.s))
        .slice(0, 16)
        .flatMap((r) => [r.s, r.off, r.r, 0]);
    // Weather, mist at the drops, fireflies.
    const eye0 = views[0]?.eye ?? [0, 0, 0];
    const mist = c.drops.map(([ds]) => {
      const p = pointAt(c, ds + 1.5, 0);
      return { x: p.x, y: p.y, z: p.z, w: c.w[Math.round(ds)] * 0.8 };
    });
    const glow = hr === 3 || (c.biome === "forest" && hr !== 1) || (c.biome === "meadow" && hr === 2);
    this.gfx.ambient(eye0, dt, wx, hr === 3, glow, mist);
    this.gfx.update(dt, (x, z) => this.waterAt(x, z));
    // Bow spray and drips on fast boats.
    for (const p of poses.values()) if (p.speed > 3.2 && Math.random() < dt * p.speed * 2) this.gfx.drip(p.x + Math.cos(p.h) * 1.7, p.y + 0.2, p.z + Math.sin(p.h) * 1.7);
    // Sound around the main boat.
    if (main) {
      const i = clamp(main.b.i, 0, c.n - 1);
      const fall = c.drops.reduce((m, [ds]) => Math.max(m, clamp(1 - Math.abs(main.b.s - ds) / 40, 0, 1)), 0);
      this.ambience(dt, c.rough[i] ?? 0, fall, hr);
    }
    this.rowTags(views, poses, follow);
    const m = this.mood,
      night = hr === 3;
    const light: Lighting = {
      sky: m.fog.map((v) => v ** 2.2) as [number, number, number],
      fogNear: m.fogDist * 0.15,
      fogFar: Math.min(m.fogDist, 205),
      sunDir: m.sunDir as [number, number, number],
      sunColor: m.sunCol.map((v) => v * (night ? 0.75 : 0.5)) as [number, number, number],
      skyAmb: m.skyAmb as [number, number, number],
      groundAmb: m.groundAmb as [number, number, number],
      spots: [],
      exposure: m.exposure,
      bloom: m.bloom,
    };
    this.gl.chunkRange = light.fogFar + 30;
    const boost = main && !this.reduced && !this.menu ? clamp(main.b.boost, 0, 1) : 0;
    this.gl.frame(w, h, light, views, { rgbSplit: 0, speedLines: boost * 0.35, flash: 0, vignette: 0.26, focus: [0.5, 0.5] }, t);
  };
  /** Boats, paddlers, ghost and highlights into this.vertices / this.fxv. */
  buildBoats(poses: Map<string, Pose>, time: number, s: Row | null) {
    this.vertices = [];
    this.fxv = [];
    this.mat = [0.15, 0, 0, 0];
    this.fpHeads.clear();
    const fp = new Set(s && this.cam === 1 && !this.menu && s.phase !== "over" ? this.mine(s).map((b) => b.id) : []);
    const tmp: number[] = [],
      heads: number[] = [];
    for (const p of poses.values()) {
      this.stamp(this.hull(p.b.craft, p.b.color), 0, this.vertices, p);
      const prev = this.vertices;
      this.vertices = tmp;
      tmp.length = 0;
      heads.length = 0;
      this.crew(p.b, time, fp.has(p.b.id) ? heads : null);
      this.vertices = prev;
      this.stamp(tmp, 0, this.vertices, p);
      if (fp.has(p.b.id)) {
        const out: number[] = [];
        this.stamp(heads, 0, out, p);
        this.fpHeads.set(p.b.id, out);
      }
    }
    const now = performance.now();
    const fx = () => {
      const prev = this.vertices;
      this.vertices = this.fxv;
      return () => {
        this.fxv = this.vertices;
        this.vertices = prev;
      };
    };
    const done = fx();
    // Next gate for each boat paddled here: glowing posts.
    if (s && s.phase === "race" && this.course) {
      const c = this.course;
      for (const b of this.mine(s)) {
        const g = c.gateAt[b.gate];
        if (!g || b.finish >= 0) continue;
        const h = c.h[clamp(Math.round(g.s), 0, c.n - 1)],
          r = [-Math.sin(h), Math.cos(h)],
          y = at(c, c.y, g.s),
          pulse = 0.55 + 0.45 * Math.sin(now / 160);
        this.material(0, 0.9 * pulse);
        for (const side of [-1, 1]) this.box(g.x + r[0] * side * g.w * 0.5, y + 1.7, g.z + r[1] * side * g.w * 0.5, 0.36, 3.6, 0.36, [0.4, 1, 0.6]);
        for (let k = 0; k <= 10; k++) {
          const u = (k / 10 - 0.5) * g.w;
          this.box(g.x + r[0] * u, y + 0.08, g.z + r[1] * u, 0.18, 0.04, 0.18, [0.4, 1, 0.6]);
        }
      }
    }
    // Gate flashes as boats pass.
    this.flashes = this.flashes.filter((f) => now - f.at < 600);
    for (const f of this.flashes) {
      const k = 1 - (now - f.at) / 600,
        r = [-Math.sin(f.h), Math.cos(f.h)];
      this.material(0, 1.6 * k);
      for (let j = 0; j <= 14; j++) {
        const u = (j / 14 - 0.5) * f.w;
        this.box(f.x + r[0] * u, f.y + 0.4 + (1 - k) * 2.5, f.z + r[1] * u, 0.2, 0.2, 0.2, f.col);
      }
    }
    // Personal-best ghost (time trial).
    if (s && s.mode === 1 && s.phase === "race" && this.ghost && this.ghost.length >= 10) {
      const g = this.ghost,
        tt = s.clock;
      const i = Math.min(g.length / 5 - 2, Math.max(0, Math.floor(tt / 0.2)));
      const a = i * 5,
        k = clamp((tt - g[a]) / Math.max(1e-3, g[a + 5] - g[a]), 0, 1);
      if (tt <= g[g.length - 5] + 1) {
        const lerp = (o: number) => g[a + o] + (g[a + 5 + o] - g[a + o]) * k;
        const gb = newBoat("ghost", s.craft, 6, "", ["g"], true);
        const p = this.pose(gb, lerp(1), lerp(2), lerp(3), g[a + 4] + angle(g[a + 9] - g[a + 4]) * k, 3, time);
        this.vertices = this.fxv;
        this.stamp(this.hull(s.craft, 6), 0, this.vertices, p, [0.35, 0.75, 1]);
        this.fxv = this.vertices;
      }
    }
    done();
    this.fauna(time);
    this.mat = [0.15, 0, 0, 0];
  }
  /** Ducks along the banks and birds overhead (simple, procedural from time). */
  fauna(time: number) {
    const c = this.course;
    if (!c || this.gl.quality === "low") return;
    const t = performance.now() / 1000;
    if (c.biome !== "glacier" && c.biome !== "gorge") {
      for (let k = 0; k < 7; k++) {
        const s = (k * 83 + t * 0.35 * (k % 2 ? 1 : -1) + 5000) % c.length,
          side = k % 3 ? 1 : -1,
          i = clamp(Math.round(s), 0, c.n - 1),
          p = pointAt(c, s, side * (c.w[i] / 2 - 1.3)),
          dir = c.h[i] + (k % 2 ? 0 : Math.PI),
          fx = Math.cos(dir),
          fz = Math.sin(dir),
          y = p.y + Math.sin(t * 3 + k) * 0.02;
        this.material(0.3);
        this.blob(p.x, y + 0.08, p.z, 0.2, 0.11, 0.2, k === 3 ? [0.75, 0.72, 0.6] : [0.42, 0.33, 0.22], 0, 3, 7);
        this.blob(p.x + fx * 0.18, y + 0.26, p.z + fz * 0.18, 0.08, 0.08, 0.08, k === 3 ? [0.75, 0.72, 0.6] : [0.05, 0.3, 0.12], 0, 3, 6);
        this.box(p.x + fx * 0.28, y + 0.24, p.z + fz * 0.28, 0.08, 0.03, 0.05, [0.95, 0.6, 0.1], 0, 0, -dir);
      }
    }
    const v0 = this.rowViews[0] && this.poses.get(this.rowViews[0].boat);
    if (!v0) return;
    for (let k = 0; k < 5; k++) {
      const a = t * 0.18 + k * 1.3,
        x = v0.x + Math.cos(a) * (30 + k * 4),
        z = v0.z + Math.sin(a) * (24 + k * 3),
        y = v0.y + 18 + k * 1.5,
        flap = Math.sin(t * 9 + k) * 0.45,
        d = [-Math.sin(a), Math.cos(a)],
        side = [Math.cos(a), Math.sin(a)];
      const col = this.mood.moon ? [0.05, 0.05, 0.07] : [0.12, 0.12, 0.14];
      this.material(0.1);
      for (const sgn of [-1, 1]) this.tri([x + d[0] * 0.3, y, z + d[1] * 0.3], [x - d[0] * 0.2, y, z - d[1] * 0.2], [x + side[0] * sgn * 0.9, y + flap, z + side[1] * sgn * 0.9], col);
    }
    void time;
  }
  /** Name tags over the other boats in each view. */
  rowTags(views: ViewDraw[], poses: Map<string, Pose>, follow: string[]) {
    const seen = new Set<string>();
    const s = this.row;
    if (s && !this.menu && s.phase !== "lobby") {
      const dpr = this.canvas.width / Math.max(1, this.canvas.clientWidth),
        ch = this.canvas.clientHeight;
      views.forEach((v, vi) => {
        const [rx, ry, rw, rh] = v.rect.map((q) => q / dpr);
        for (const p of poses.values()) {
          if (p.b.id === follow[vi] || p.b.id === "ghost") continue;
          if (Math.hypot(p.x - v.eye[0], p.z - v.eye[2]) > 70) continue;
          const m = v.vp,
            x = p.x,
            y = p.y + 1.6,
            z = p.z;
          const cx = m[0] * x + m[4] * y + m[8] * z + m[12],
            cy = m[1] * x + m[5] * y + m[9] * z + m[13],
            cw = m[3] * x + m[7] * y + m[11] * z + m[15];
          if (cw <= 0.3) continue;
          const sx = rx + ((cx / cw + 1) / 2) * rw,
            sy = ch - (ry + ((cy / cw + 1) / 2) * rh);
          if (sx < rx || sx > rx + rw || sy < ch - ry - rh || sy > ch - ry) continue;
          const key = p.b.id + "@" + vi;
          let el = this.tagEls.get(key);
          if (!el) {
            el = document.createElement("div");
            el.className = "nametag rowtag";
            this.tagLayer.appendChild(el);
            this.tagEls.set(key, el);
          }
          const label = (p.b.place && s.phase !== "countdown" ? p.b.place + " · " : "") + p.b.name;
          if (el.textContent !== label) el.textContent = label;
          el.style.borderColor = COLORS[p.b.color % COLORS.length];
          const sc = clamp(14 / cw, 0.6, 1.1);
          el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%) scale(${sc.toFixed(2)})`;
          el.style.display = "";
          seen.add(key);
        }
      });
    }
    for (const [key, el] of this.tagEls) if (!seen.has(key)) el.style.display = "none";
  }
}

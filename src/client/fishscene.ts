import { surface, wave, colors, fish, angler, lures, type Lake, type Player } from "../shared/fishing.ts";
import { Scene, camera } from "./scene.ts";
import { calm, SURF } from "./surfaces.ts";
import type { Lighting, Spot, ViewDraw } from "./renderer.ts";
import { FishGfx, moodFor, waveHeight, type Mood, type WaterSetup } from "./fishgfx.ts";

type V = number[];
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
const mix = (a: V, b: V, k: number) => a.map((v, i) => v + (b[i] - v) * k);
const { sin, cos, PI, min, max, abs, hypot } = Math;
const clamp01 = (v: number) => max(0, min(1, v));
/** Seeded noise for placing scenery (same every visit). */
const hash = (x: number, y = 0) => {
  const s = sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const preview = angler("preview", "");
preview.stage = "wait";
preview.z = 11;
preview.x = -2;
/** Dock deck height: the angler's feet. */
const DECK = surface.dockY + surface.dockThickness / 2;

type Part = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  col: V;
  size: number;
  /** 0 droplet, 1 confetti, 2 sparkle, 3 smoke puff */
  kind: number;
  spin: number;
};
type Seen = { stage: string; jump: number; next: number; lx: number; lz: number };

/** Water shape, flow and foam for each spot. */
function waterFor(spot: number): WaterSetup {
  const posts = [-5.25, 5.25].map((x) => ({ x, z: 0, r: 0.22, s: 0.7 }));
  if (spot === 1)
    return {
      spot,
      wave: wave(1),
      flow: [0.9, 0.05],
      banks: [-34, -1e4, 1e4],
      foam: [...posts, ...RIVER_ROCKS.map(([x, z, r]) => ({ x, z, r: r * 0.9, s: 1 }))],
    };
  if (spot === 2) return { spot, wave: wave(2), flow: [0, 0], banks: [-1e4, -1e4, 1e4], foam: posts };
  if (spot === 3) return { spot, wave: 0, flow: [0, 0], banks: [-1e4, -1e4, 1e4], foam: [] };
  return { spot, wave: wave(0), flow: [0.04, 0.02], banks: [-39, -42, 42], foam: posts };
}
const RIVER_ROCKS: [number, number, number][] = [
  [5, -6, 0.9],
  [7.5, -12, 1.2],
  [4.5, -19, 0.8],
  [9.5, -25, 1.4],
  [-8, -9, 1],
  [-11.5, -20, 1.3],
  [-4, -28, 0.9],
  [14, -15, 1],
];

export class FishScene extends Scene {
  lake?: Lake;
  spot = 0;
  hour = 2;
  eyePos = [5, 4, 9];
  look = [0, 1, -9];
  prev = "";
  nextClick = 0;
  nextBird = 0;
  gfx?: FishGfx;
  built = "";
  mood: Mood = moodFor(0, 2);
  parts: Part[] = [];
  seen = new Map<string, Seen>();
  lastT = 0;
  nextRain = 0;
  shoalPrev: { x: number; z: number; h: number }[] = [];
  /** Rectangles (CSS px) where underwater views of hooked players are drawn, by player id. */
  windows?: () => { id: string; rect: DOMRect }[];
  /** Called once right after the next frame is drawn (for saving a catch photo). */
  capture?: (c: HTMLCanvasElement) => void;
  build() {
    this.gl.setStatic(new Float32Array(0));
    this.gl.setStaticFx(new Float32Array(0));
  }
  constructor(canvas: HTMLCanvasElement) {
    super(canvas);
    cancelAnimationFrame(this.raf);
    this.gfx = new FishGfx(this.gl);
    if (this.gfx.ok) this.join(this.gfx.hooks(), calm(this.mood.horizon));
    this.gl.lightFocus = [0, 0, -5];
    this.render();
  }
  // ——————————————————————— primitives ———————————————————————
  segment(a: V, b: V, r: number, c: V) {
    const [x, y, z] = b.map((v, i) => v - a[i]),
      length = hypot(x, y, z);
    this.box(
      a[0] + x / 2,
      a[1] + y / 2,
      a[2] + z / 2,
      r,
      r,
      length,
      c,
      -Math.atan2(y, hypot(z, x)),
      0,
      Math.atan2(x, z),
    );
  }
  dot(x: number, y: number, z: number, r: number, col: V, rings = 4, segs = 7) {
    this.blob(x, y, z, r, r, r, col, 0, rings, segs);
  }
  /** Cone (tree layer, roof cap, hat): base centre (x, y, z), radius r, height h. */
  cone(x: number, y: number, z: number, r: number, h: number, col: V, segs = 8, phase = 0) {
    const top = [x, y + h, z];
    for (let i = 0; i < segs; i++) {
      const a = phase + (i / segs) * 2 * PI,
        b = phase + ((i + 1) / segs) * 2 * PI;
      const shade = 0.88 + 0.12 * cos(a - 0.8);
      this.tri([x + cos(a) * r, y, z + sin(a) * r], [x + cos(b) * r, y, z + sin(b) * r], top, col.map((v) => v * shade), 1);
    }
  }
  /** Rotate and move everything drawn since `start` (yaw about y, then pitch about z, then roll about x, all applied as roll→pitch→yaw). */
  place(start: number, at: V, yaw: number, pitch = 0, roll = 0, s = 1) {
    const v = this.vertices,
      cy = cos(yaw),
      sy = sin(yaw),
      cp = cos(pitch),
      sp = sin(pitch),
      cr = cos(roll),
      sr = sin(roll);
    const rot = (x: number, y: number, z: number) => {
      // roll about x
      let y1 = y * cr - z * sr,
        z1 = y * sr + z * cr;
      // pitch about z
      const x2 = x * cp - y1 * sp;
      y1 = x * sp + y1 * cp;
      // yaw about y
      return [x2 * cy - z1 * sy, y1, x2 * sy + z1 * cy];
    };
    for (let i = start; i < v.length; i += 13) {
      const p = rot(v[i] * s, v[i + 1] * s, v[i + 2] * s),
        n = rot(v[i + 3], v[i + 4], v[i + 5]);
      v[i] = p[0] + at[0];
      v[i + 1] = p[1] + at[1];
      v[i + 2] = p[2] + at[2];
      v[i + 3] = n[0];
      v[i + 4] = n[1];
      v[i + 5] = n[2];
    }
  }
  /** Additive glow (bloom) at a point. */
  glowDot(x: number, y: number, z: number, r: number, col: V, k: number) {
    const keep = this.vertices,
      m = this.mat;
    this.vertices = this.fxv;
    this.mat = [0, k, 0, 0];
    this.dot(x, y, z, r, col, 3, 6);
    this.vertices = keep;
    this.mat = m;
  }
  // ——————————————————————— the fish ———————————————————————
  /** A fish at the origin, head toward +x, 1 m long × s; `swim` is the tail-beat phase, `thrash` 0..1. */
  creatureLocal(k: number, s: number, swim: number, thrash = 0) {
    const f = fish[k],
      col = rgb(f.color),
      belly = mix(col, [1, 0.97, 0.9], 0.55),
      fin = col.map((v) => v * 0.78),
      dark = col.map((v) => v * 0.45),
      L = 0.5 * s,
      ray = f.name.includes("Ray"),
      tall = 0.13 + 0.035 * (k % 4),
      amp = 0.06 + thrash * 0.12;
    const bend = (x: number) => sin(swim - x * 5) * amp * s * max(0, 0.3 - x / L) * 2;
    const glass = f.rare;
    const m = this.mat;
    this.mat = [0.8, glass ? 0.25 : 0, 0, 0];
    if (ray) {
      // A ray: a wide flat diamond with flapping wings and a thin tail.
      const flap = sin(swim) * 0.12 * s;
      this.blob(0, 0, 0, L * 0.75, 0.06 * s, L * 0.45, col, 0, 5, 12);
      this.blob(0, -0.02 * s, 0, L * 0.7, 0.05 * s, L * 0.4, belly, 0, 4, 10);
      for (const side of [-1, 1]) this.blob(-0.05 * s, flap * side * 0, side * L * 0.55, L * 0.45, 0.03 * s, L * 0.45, fin, 0, 3, 8);
      this.segment([-L * 0.6, 0, 0], [-L * 1.6, flap, sin(swim * 0.5) * 0.1 * s], 0.02 * s, dark);
      for (const side of [-1, 1]) {
        this.dot(L * 0.45, 0.05 * s, side * 0.1 * s, 0.035 * s, [1, 1, 1]);
        this.dot(L * 0.48, 0.06 * s, side * 0.1 * s, 0.02 * s, [0.02, 0.04, 0.08]);
      }
      this.mat = m;
      return;
    }
    // Body in three overlapping sections that follow the swimming wave.
    this.blob(L * 0.38, 0, bend(L * 0.38), L * 0.55, tall * s, 0.1 * s, col, 0, 6, 12);
    this.blob(-L * 0.12, 0, bend(-L * 0.12), L * 0.58, tall * 0.95 * s, 0.095 * s, col, 0, 6, 12);
    this.blob(-L * 0.55, 0.005, bend(-L * 0.55), L * 0.35, tall * 0.6 * s, 0.065 * s, col, 0, 5, 10);
    // Pale belly.
    this.blob(L * 0.1, -tall * 0.35 * s, bend(L * 0.1), L * 0.75, tall * 0.55 * s, 0.085 * s, belly, 0, 5, 10);
    // Stripes.
    for (let j = 0; j < 1 + (k % 4); j++) {
      const x = L * (0.25 - j * 0.22);
      this.blob(x, 0.015 * s, bend(x), 0.025 * s, tall * 0.85 * s, 0.1 * s, dark, 0, 4, 8);
    }
    // Tail: two lobes swinging hardest.
    const tz = bend(-L) * 1.6;
    for (const up of [-1, 1])
      this.blob(-L * 1.0, up * tall * 0.55 * s, tz, L * 0.26, tall * 0.55 * s, 0.018 * s, fin, 0, 4, 8);
    // Dorsal fin and pectoral fins.
    this.blob(-L * 0.05, tall * 0.95 * s, bend(-L * 0.05), L * 0.42, tall * 0.42 * s, 0.015 * s, fin, 0, 4, 8);
    for (const side of [-1, 1])
      this.blob(L * 0.35, -tall * 0.3 * s, side * 0.1 * s + sin(swim * 1.7) * 0.02 * s, L * 0.16, 0.05 * s, 0.03 * s, fin, 0, 3, 6);
    // Eyes and a little mouth.
    for (const side of [-1, 1]) {
      this.dot(L * 0.72, tall * 0.25 * s, side * 0.075 * s, 0.035 * s, [1, 1, 1], 4, 8);
      this.dot(L * 0.75, tall * 0.26 * s, side * 0.092 * s, 0.022 * s, [0.02, 0.04, 0.08], 3, 6);
    }
    this.dot(L * 0.92, -tall * 0.1 * s, 0, 0.025 * s, dark, 3, 6);
    this.mat = m;
  }
  creature(k: number, at: V, heading: number, swim: number, s = 1, pitch = 0, roll = 0, thrash = 0) {
    if (k < 0) return;
    const start = this.vertices.length;
    this.creatureLocal(k, s, swim, thrash);
    this.place(start, at, heading, pitch, roll);
  }
  // ——————————————————————— anglers ———————————————————————
  /** The capsule angler at the origin facing −z; returns hand positions (local). */
  anglerLocal(p: Player, i: number, t: number, photo: boolean) {
    const col = rgb(colors[i % colors.length]),
      skin = [0.98, 0.74, 0.55],
      pants = [0.16, 0.22, 0.34],
      boot = [0.12, 0.1, 0.1],
      hat = mix(col, [1, 0.95, 0.8], 0.35),
      vest = mix(col, [0.35, 0.3, 0.22], 0.55),
      breathe = sin(t * 2.2 + i) * 0.012,
      lean = photo ? 0 : p.lean * 0.12;
    for (const side of [-1, 1]) {
      this.blob(side * 0.13, 0.07, -0.04, 0.1, 0.08, 0.16, boot, 0, 4, 8);
      this.blob(side * 0.12, 0.3, 0, 0.1, 0.22, 0.1, pants, 0, 4, 8);
    }
    const y0 = 0.5 + breathe;
    const start = this.vertices.length;
    this.blob(0, y0 + 0.24, 0, 0.29, 0.34, 0.24, col, 0, 6, 12);
    this.blob(0, y0 + 0.22, 0.015, 0.305, 0.27, 0.25, vest, 0, 6, 12);
    this.blob(0, y0 + 0.0, 0, 0.3, 0.05, 0.245, [0.2, 0.14, 0.1], 0, 3, 12);
    // Vest pockets (on the back too, so it reads from behind).
    for (const side of [-1, 1]) for (const zz of [-0.24, 0.24]) this.box(side * 0.13, y0 + 0.17, zz, 0.1, 0.08, 0.03, mix(vest, [0, 0, 0], 0.2));
    // Head and hat.
    this.dot(0, y0 + 0.83, 0, 0.29, skin, 7, 12);
    this.blob(0, y0 + 1.03, 0, 0.45, 0.04, 0.45, hat, 0, 3, 14);
    this.blob(0, y0 + 1.1, 0, 0.29, 0.16, 0.29, hat, 0, 5, 12);
    this.blob(0, y0 + 1.05, 0, 0.3, 0.035, 0.3, mix(col, [0, 0, 0], 0.4), 0, 2, 12);
    // Face (forward, −z): eyes, cheeks, a smile.
    const blink = (t + i * 1.7) % 4 < 0.12 ? 0.004 : 0.034;
    for (const side of [-1, 1]) {
      this.blob(side * 0.1, y0 + 0.86, -0.265, 0.03, blink, 0.02, [0.06, 0.08, 0.12], 0, 3, 6);
      this.blob(side * 0.17, y0 + 0.76, -0.235, 0.05, 0.03, 0.02, [1, 0.55, 0.55], 0, 3, 6);
    }
    this.blob(0, y0 + 0.72, -0.27, 0.07, photo ? 0.03 : 0.015, 0.015, [0.45, 0.16, 0.14], 0, 3, 6);
    this.place(start, [0, 0, 0], 0, -lean);
    // Hands.
    let left: V, right: V;
    if (photo) {
      const lift = 0.05 * sin(t * 3);
      left = [-0.3, y0 + 0.5 + lift, -0.42];
      right = [0.3, y0 + 0.5 + lift, -0.42];
    } else {
      const crank = t * 14 * p.reel;
      left = [0.16, y0 + 0.35, -0.42];
      right = [0.3 + cos(crank) * 0.06 * min(1, p.reel * 3), y0 + 0.24 + sin(crank) * 0.06 * min(1, p.reel * 3), -0.24];
    }
    for (const [side, hand] of [
      [-1, left],
      [1, right],
    ] as [number, V][]) {
      const sh = [side * 0.27 + lean * 0.5, y0 + 0.46, 0];
      const elbow = [(sh[0] + hand[0]) / 2 + side * 0.1, (sh[1] + hand[1]) / 2 - 0.12, (sh[2] + hand[2]) / 2 + 0.05];
      this.segment(sh, elbow, 0.12, col);
      this.segment(elbow, hand, 0.1, col);
      this.dot(hand[0], hand[1], hand[2], 0.07, skin, 4, 7);
    }
    return { left, right, y0 };
  }
  /** Rod (butt → bent tip), reel, line with sag, and the bobber or lure. Returns the tip. */
  rodAndLine(p: Player, i: number, base: V, t: number, g: Lake | undefined, ice: boolean) {
    const col = rgb(colors[i % colors.length]);
    const butt = [base[0] + 0.3, base[1] + 0.68, -0.12];
    // Rod direction: up and forward, leaning with the player; dipped low; swung on the cast.
    let dir = [p.lean * 0.45, p.dip ? 0.18 : 0.95, -1];
    if (p.stage === "flight" && p.age < 0.45) {
      const k = clamp01(p.age / 0.3);
      dir = mix([0.1, 1.1, 0.7], [0, 0.35, -1], 1 - (1 - k) ** 3);
    } else if (p.stage === "idle") dir = [0.15, 1.25, -0.55];
    else if (["drill", "lost"].includes(p.stage)) dir = [0.3, 0.6, -0.6];
    const dl = hypot(dir[0], dir[1], dir[2]);
    dir = dir.map((v) => v / dl);
    const len = ice ? 1.3 : 2.5;
    const lureOn = !["idle", "drill", "lost", "photo", "release"].includes(p.stage);
    const end = this.lurePos(p, t, g);
    const toLure = lureOn ? norm3(end.map((v, k) => v - butt[k])) : [0, -1, 0];
    const pull = p.stage === "fight" ? 0.25 + p.tension * 0.75 : p.stage === "bite" ? 0.5 : 0.08;
    const tip = butt.map((v, k) => v + dir[k] * len + toLure[k] * pull * len * 0.32);
    const ctrl = butt.map((v, k) => v + dir[k] * len * 0.62);
    // Cork handle and reel.
    this.segment(butt, butt.map((v, k) => v + dir[k] * 0.32), 0.055, [0.78, 0.6, 0.4]);
    const reelAt = butt.map((v, k) => v + dir[k] * 0.18);
    this.with([0.9, 0, 0, 0], () => {
      this.blob(reelAt[0] + 0.06, reelAt[1] - 0.06, reelAt[2], 0.07, 0.07, 0.05, [0.78, 0.82, 0.88], 0, 4, 8);
      this.dot(reelAt[0] + 0.13, reelAt[1] - 0.06, reelAt[2], 0.022, col, 3, 6);
    });
    // Blank: a tapered quadratic curve.
    let last = butt;
    const N = 9;
    for (let j = 1; j <= N; j++) {
      const u = j / N,
        q = butt.map((v, k) => (1 - u) ** 2 * v + 2 * (1 - u) * u * ctrl[k] + u * u * tip[k]);
      this.segment(last, q, 0.05 - u * 0.036, j % 3 === 0 ? col : [0.12, 0.13, 0.18]);
      last = q;
    }
    this.dot(tip[0], tip[1], tip[2], 0.02, col, 3, 5);
    if (!lureOn) return tip;
    // Line: sags when slack, straight and glinting when tight, red near snapping.
    const danger = p.tension > 0.87;
    const lineCol = danger ? [1, 0.12, 0.14] : mix([0.92, 0.96, 1], col, 0.3);
    const segs = 18,
      sag = (1 - clamp01(p.tension)) * min(1.6, hypot(end[0] - tip[0], end[2] - tip[2]) * 0.08);
    let prev = tip;
    this.with([0.8, danger ? 0.9 : 0.15, 0, 0], () => {
      for (let j = 1; j <= segs; j++) {
        const u = j / segs,
          v = end.map((e, k) => tip[k] + u * (e - tip[k]) - (k === 1 ? sin(PI * u) * sag : 0));
        this.segment(prev, v, 0.012, lineCol);
        prev = v;
      }
    });
    return tip;
  }
  /** Where the bobber or lure is now (world). */
  lurePos(p: Player, t: number, _g?: Lake): V {
    const z = -p.z,
      w = this.gfx?.setup.wave ?? 0;
    const surf = waveHeight(w, p.x, z, t);
    const y =
      p.stage === "flight"
        ? p.y
        : p.stage === "bite"
          ? surf - 0.12
          : p.stage === "fight"
            ? surf - 0.02
            : surf + 0.02 + 0.03 * sin(t * (p.stage === "nibble" ? 32 : 2.6)) * (p.stage === "nibble" ? 1.4 : 1);
    return [p.x, y, z];
  }
  bobber(p: Player, at: V, i: number, night: boolean) {
    const col = rgb(colors[i % colors.length]);
    if (p.stage === "flight" || p.stage === "fight") {
      this.dot(at[0], at[1], at[2], 0.06, col, 4, 7);
      return;
    }
    this.with([0.7, night ? 0.6 : 0.05, 0, 0], () => {
      this.blob(at[0], at[1] + 0.06, at[2], 0.1, 0.08, 0.1, [1, 0.2, 0.18], 0, 4, 10);
    });
    this.with([0.7, 0, 0, 0], () => this.blob(at[0], at[1] - 0.02, at[2], 0.1, 0.07, 0.1, [0.97, 0.97, 0.95], 0, 4, 10));
    this.segment([at[0], at[1] + 0.12, at[2]], [at[0], at[1] + 0.3, at[2]], 0.02, col);
    if (night) this.glowDot(at[0], at[1] + 0.3, at[2], 0.06, col, 2.5);
  }
  // ——————————————————————— the world (built once per spot/time) ———————————————————————
  buildWorld(spot: number, hour: number) {
    this.vertices = [];
    this.fxv = [];
    this.mat = [0.1, 0, 0, 0];
    const ice = spot === 3,
      sea = spot === 2,
      river = spot === 1,
      night = hour === 3;
    // Terrain height and colour.
    const lakeE = (x: number, z: number) => hypot(x / (ice ? 60 : 42), (z + (ice ? 18 : 14)) / (ice ? 40 : 25));
    const mountains = (x: number, z: number) => {
      const far = clamp01((-z - 70) / 45);
      const ridge = 1 - abs(sin(x * 0.045 + 1.3) * 0.6 + sin(x * 0.11) * 0.4);
      return far * (14 + 16 * ridge + 6 * sin(x * 0.21 + z * 0.05));
    };
    const height = (x: number, z: number) => {
      const bump = (sin(x * 0.31 + z * 0.17) + sin(x * 0.13 - z * 0.29)) * 0.6;
      if (sea) {
        if (z > 12) return min(2.2, (z - 12) * 0.22) + bump * 0.2;
        return -3;
      }
      if (river) {
        if (z > 8.5) return min(2.5, (z - 8.5) * 0.4) + bump * 0.3;
        if (z < -34) return min(4, (-34 - z) * 0.35) + max(0, bump) + mountains(x, z);
        return -1.2;
      }
      const e = lakeE(x, z);
      if (e < 1) return -1.2;
      return min(3.5, (e - 1) * (ice ? 6 : 9)) + max(0, bump) * clamp01((e - 1) * 3) + mountains(x, z);
    };
    const colorAt = (h: number, x: number, z: number) => {
      const n = hash(Math.floor(x * 0.7), Math.floor(z * 0.7)) * 0.08;
      if (ice) return h > 18 ? [0.98, 0.99, 1] : mix([0.92, 0.95, 1], [0.8, 0.86, 0.95], n * 4);
      if (h < 0.35) return mix([0.86, 0.77, 0.56], [0.7, 0.62, 0.45], n * 5);
      if (h > 22) return [0.96, 0.97, 1];
      if (h > 9) return mix([0.46, 0.47, 0.5], [0.38, 0.4, 0.42], n * 5);
      return sea ? mix([0.86, 0.78, 0.56], [0.55, 0.7, 0.35], clamp01(h / 2)) : mix([0.36, 0.62, 0.3], [0.27, 0.5, 0.25], n * 6);
    };
    // Heightfield: finer near the water, wide and coarse far away.
    const X = 64,
      Z = 52;
    const gx = (i: number) => {
      const u = (i / X) * 2 - 1;
      return Math.sign(u) * 200 * abs(u) ** 1.6;
    };
    const gz = (j: number) => 40 - 240 * (j / Z) ** 1.5;
    for (let j = 0; j < Z; j++)
      for (let i = 0; i < X; i++) {
        const pts = [
          [gx(i), gz(j)],
          [gx(i + 1), gz(j)],
          [gx(i), gz(j + 1)],
          [gx(i + 1), gz(j + 1)],
        ].map(([x, z]) => [x, height(x, z), z]);
        if (pts.every((p) => p[1] < -0.9)) continue;
        const hAvg = (pts[0][1] + pts[3][1]) / 2;
        const c = colorAt(hAvg, pts[0][0], pts[0][2]);
        this.surf(ice || hAvg > 22 ? SURF.snow : hAvg < 0.35 || (sea && hAvg < 1) ? SURF.sand : hAvg > 9 ? SURF.rock : SURF.grass, 0.1);
        this.tri(pts[0], pts[2], pts[1], c);
        this.tri(pts[1], pts[2], pts[3], c.map((v) => v * 0.97));
      }
    this.mat = [0.1, 0, 0, 0];
    // Trees: a ring round the water, skipping the view down the dock.
    const snow = ice;
    for (let k = 0; k < 150; k++) {
      const a = hash(k, 3) * 2 * PI,
        r = 1.06 + hash(k, 7) * 0.9;
      let x: number, z: number;
      if (sea) break;
      if (river) {
        x = (hash(k, 5) - 0.5) * 160;
        z = hash(k, 9) < 0.75 ? -36 - hash(k, 11) * 30 : 10 + hash(k, 11) * 14;
      } else {
        x = cos(a) * r * (ice ? 60 : 42);
        z = sin(a) * r * (ice ? 40 : 25) - (ice ? 18 : 14);
      }
      if (z > 2 && abs(x) < 16) continue;
      if (z > 18) continue;
      const h = height(x, z);
      if (h < 0.25 || h > 12) continue;
      const s = 0.75 + hash(k, 13) * 0.8;
      if (hash(k, 17) < (ice ? 0.95 : 0.65)) this.pine(x, h, z, s, snow);
      else this.leafy(x, h, z, s, hour);
    }
    // Rocks along the shore.
    if (!sea)
      for (let k = 0; k < 40; k++) {
        const a = hash(k, 21) * 2 * PI;
        const x = river ? (hash(k, 23) - 0.5) * 90 : cos(a) * (ice ? 60 : 42) * 1.02,
          z = river ? (hash(k, 25) < 0.5 ? -34.5 : 8.8) : sin(a) * (ice ? 40 : 25) * 1.02 - (ice ? 18 : 14);
        if (z > 2 && abs(x) < 12) continue;
        const s = 0.4 + hash(k, 27) * 0.9;
        this.rock(x, 0, z, s, ice ? [0.62, 0.66, 0.72] : [0.45, 0.46, 0.48]);
      }
    if (river) for (const [x, z, r] of RIVER_ROCKS) this.rock(x, -0.2, z, r, [0.42, 0.44, 0.47]);
    // Lake: lily pads with flowers, a frog, and rocks on the right.
    if (spot === 0) {
      for (let j = 0; j < 26; j++) {
        const x = -5.5 + (hash(j, 33) - 0.5) * 5.5,
          z = -13 + (hash(j, 35) - 0.5) * 8,
          s = 0.8 + hash(j, 31) * 0.5;
        const start = this.vertices.length;
        this.blob(0, 0, 0, 0.48 * s, surface.padRadiusY, 0.4 * s, j % 2 ? [0.27, 0.6, 0.26] : [0.32, 0.66, 0.3], 0, 3, 10);
        this.place(start, [x, surface.padY + (j % 3) * 0.001, z], j * 1.3);
        if (j % 3 === 0) this.flower(x + 0.1, surface.padY + 0.05, z, j);
      }
      this.frog(-4.2, surface.padY + 0.07, -11.3);
      for (const [x, z, s] of [
        [6.5, -11, 0.9],
        [8, -18, 1.3],
        [5.8, -24, 0.8],
      ])
        this.rock(x, -0.15, z, s, [0.5, 0.5, 0.52]);
    }
    if (!ice) this.dock(spot, night);
    if (sea) this.island(night);
    if (ice) this.shacks();
    this.gl.setStatic(new Float32Array(this.vertices));
    this.gl.setStaticFx(new Float32Array(this.fxv));
    this.vertices = [];
    this.fxv = [];
  }
  pine(x: number, y: number, z: number, s: number, snow: boolean) {
    this.surf(SURF.wood, 0.1);
    this.box(x, y + 0.6 * s, z, 0.3 * s, 1.2 * s, 0.3 * s, [0.36, 0.24, 0.16]);
    this.surf(SURF.leaves, 0.1);
    const from = this.vertices.length;
    const green = snow ? [0.18, 0.36, 0.3] : [0.13, 0.4 + hash(x, z) * 0.1, 0.27];
    for (let j = 0; j < 4; j++) {
      const r = (1.6 - j * 0.33) * s,
        yy = y + (1.0 + j * 0.85) * s;
      this.cone(x, yy, z, r, 1.5 * s, green, this.rich ? 12 : 8, hash(x, j) * 3);
      if (snow) this.cone(x, yy + 0.9 * s, z, r * 0.42, 0.62 * s, [0.95, 0.97, 1], 8, hash(x, j) * 3);
    }
    this.rough(from, 0.13 * s);
    this.mat = [0.1, 0, 0, 0];
  }
  leafy(x: number, y: number, z: number, s: number, hour: number) {
    this.surf(SURF.wood, 0.1);
    this.box(x, y + 0.9 * s, z, 0.3 * s, 1.8 * s, 0.3 * s, [0.4, 0.27, 0.18]);
    this.surf(SURF.leaves, 0.1);
    const from = this.vertices.length,
      more = this.rich ? 3 : 0;
    const warm = hour === 2 ? [0.55, 0.6, 0.22] : [0.3, 0.6, 0.27];
    for (let j = 0; j < 3; j++)
      this.blob(
        x + sin(j * 2.1) * 0.6 * s,
        y + (2.1 + j * 0.45) * s,
        z + cos(j * 2.1) * 0.5 * s,
        1.1 * s,
        0.95 * s,
        1.1 * s,
        mix(warm, [0.2, 0.45, 0.22], j * 0.25),
        0,
        4 + more,
        7 + more,
      );
    this.rough(from, 0.14 * s);
    this.mat = [0.1, 0, 0, 0];
  }
  rock(x: number, y: number, z: number, s: number, col: V) {
    const start = this.vertices.length,
      more = this.rich ? 4 : 0;
    this.surf(SURF.rock, 0.1);
    this.blob(0, 0, 0, 1 * s, 0.6 * s, 0.8 * s, col.map((v) => v * (0.9 + hash(x, z) * 0.2)), 0, 4 + more, 6 + more);
    this.blob(0.3 * s, 0.25 * s, 0.1 * s, 0.5 * s, 0.4 * s, 0.45 * s, col.map((v) => v * 1.08), 0, 3 + more, 5 + more);
    this.rough(start, 0.09 * s);
    this.mat = [0.1, 0, 0, 0];
    this.place(start, [x, y, z], hash(z, x) * 6);
  }
  flower(x: number, y: number, z: number, j: number) {
    const petal = j % 2 ? [1, 0.62, 0.82] : [1, 0.95, 0.96];
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * 2 * PI;
      this.blob(x + cos(a) * 0.08, y + 0.02, z + sin(a) * 0.08, 0.07, 0.035, 0.04, petal, 0, 3, 6);
    }
    this.dot(x, y + 0.04, z, 0.04, [1, 0.85, 0.3], 3, 6);
  }
  frog(x: number, y: number, z: number) {
    const g = [0.35, 0.72, 0.28];
    this.blob(x, y + 0.08, z, 0.16, 0.11, 0.13, g, 0, 4, 8);
    for (const side of [-1, 1]) {
      this.dot(x + side * 0.07, y + 0.2, z + 0.05, 0.05, g, 3, 6);
      this.dot(x + side * 0.08, y + 0.22, z + 0.09, 0.025, [0.05, 0.05, 0.05], 3, 5);
      this.blob(x + side * 0.15, y + 0.02, z - 0.04, 0.08, 0.03, 0.06, g, 0, 3, 5);
    }
  }
  dock(spot: number, night: boolean) {
    const sea = spot === 2;
    const n = sea ? 34 : 16;
    this.surf(SURF.wood, 0.1);
    for (let j = 0; j < n; j++) {
      const shade = 0.9 + hash(j, 41) * 0.18;
      this.box(0, surface.dockY, j * 0.48 - 0.28, 11 - (j % 2) * 0.06, surface.dockThickness, 0.44, [0.6 * shade, 0.39 * shade, 0.25 * shade]);
    }
    // Stringers under the planks and posts down into the water.
    for (const x of [-4.6, 0, 4.6]) this.box(x, surface.dockY - 0.2, n * 0.24 - 0.3, 0.2, 0.16, n * 0.48, [0.36, 0.24, 0.16]);
    for (const x of [-5.25, 5.25])
      for (let z = 0; z < n * 0.48; z += 3.4) this.box(x, -0.4, z, 0.3, sea ? 2.4 : 1.9, 0.3, [0.33, 0.21, 0.14]);
    // Lantern posts at the front corners.
    for (const x of [-5.25, 5.25]) {
      this.surf(SURF.wood, 0.1);
      this.box(x, 0.9, 0, 0.16, 1.3, 0.16, [0.3, 0.2, 0.13]);
      this.box(x, 1.6, 0, 0.32, 0.06, 0.32, [0.15, 0.15, 0.17]);
      this.with([0.3, night ? 1.6 : 0.3, 0, 0], () => this.blob(x, 1.75, 0, 0.13, 0.17, 0.13, [1, 0.8, 0.45], 0, 4, 8));
      this.cone(x, 1.92, 0, 0.2, 0.18, [0.15, 0.15, 0.17], 6);
      if (night) {
        const keep = this.vertices;
        this.vertices = this.fxv;
        this.mat = [0, 0.45, 0, 0];
        this.dot(x, 1.75, 0, 0.3, [1, 0.7, 0.35], 4, 8);
        this.vertices = keep;
        this.mat = [0.1, 0, 0, 0];
      }
    }
    // Bucket, tackle box and a coil of rope.
    this.blob(-4.2, DECK + 0.2, 2.2, 0.22, 0.2, 0.22, [0.25, 0.5, 0.75], 0, 4, 10);
    this.blob(-4.2, DECK + 0.39, 2.2, 0.2, 0.02, 0.2, [0.12, 0.25, 0.4], 0, 2, 10);
    this.box(4.1, DECK + 0.14, 2, 0.6, 0.28, 0.36, [0.85, 0.3, 0.22]);
    this.box(4.1, DECK + 0.3, 2, 0.62, 0.04, 0.38, [0.95, 0.4, 0.3]);
    this.segment([3.95, DECK + 0.32, 2], [4.25, DECK + 0.32, 2], 0.04, [0.2, 0.2, 0.22]);
    for (let k = 0; k < 3; k++) this.blob(4.4, DECK + 0.04 + k * 0.05, 4.2, 0.32 - k * 0.04, 0.03, 0.32 - k * 0.04, [0.85, 0.75, 0.55], 0, 2, 12);
  }
  island(night: boolean) {
    const x = 70,
      z = -165;
    const from = this.vertices.length,
      more = this.rich ? 6 : 0;
    this.surf(SURF.leaves, 0.1);
    this.blob(x, -2, z, 34, 12, 20, [0.32, 0.5, 0.3], 0, 6 + more, 14 + more);
    this.blob(x - 12, 2, z + 4, 18, 9, 12, [0.4, 0.55, 0.32], 0, 5 + more, 10 + more);
    this.blob(-90, -3, -190, 40, 9, 18, [0.34, 0.48, 0.36], 0, 5 + more, 12 + more);
    this.rough(from, 0.9);
    this.mat = [0.1, 0, 0, 0];
    // Lighthouse: white tower with red bands.
    for (let k = 0; k < 6; k++) this.box(x + 8, 10 + k * 1.4, z, 2.4 - k * 0.15, 1.4, 2.4 - k * 0.15, k % 2 ? [0.85, 0.2, 0.2] : [0.96, 0.96, 0.94]);
    this.with([0.3, night ? 2 : 0.5, 0, 0], () => this.dot(x + 8, 19, z, 1.1, [1, 0.9, 0.6], 4, 8));
    this.cone(x + 8, 19.8, z, 1.5, 1.4, [0.2, 0.2, 0.24], 8);
    // Distant sailboat.
    this.blob(-40, 0.2, -120, 2.4, 0.5, 0.7, [0.95, 0.95, 0.95], 0, 3, 8);
    this.tri([-40, 0.6, -120], [-40, 5, -120], [-37.6, 0.8, -120], [1, 1, 1]);
  }
  shacks() {
    const list: [number, number, V][] = [
      [-13, -17, [0.85, 0.25, 0.22]],
      [11, -24, [0.25, 0.45, 0.8]],
      [20, -13, [0.95, 0.75, 0.25]],
      [-25, -30, [0.3, 0.65, 0.4]],
    ];
    for (const [x, z, c] of list) {
      this.surf(SURF.wood, 0.1);
      this.box(x, 1.1, z, 2.6, 2.2, 2.2, c);
      this.mat = [0.1, 0, 0, 0];
      this.box(x - 0.7, 1.4, z + 2.21 * 0 + 1.11, 0.6, 1.4, 0.04, mix(c, [0, 0, 0], 0.45));
      this.box(x, 2.45, z - 0.55, 2.9, 0.12, 1.4, [0.96, 0.97, 1], 0.42);
      this.box(x, 2.45, z + 0.55, 2.9, 0.12, 1.4, [0.96, 0.97, 1], -0.42);
      this.box(x + 0.8, 2.8, z, 0.25, 0.8, 0.25, [0.3, 0.3, 0.32]);
      this.with([0.2, 0.9, 0, 0], () => this.box(x + 0.6, 1.3, z + 1.11, 0.5, 0.4, 0.04, [1, 0.85, 0.5]));
    }
  }
  // ——————————————————————— per-frame scenery ———————————————————————
  ambient(spot: number, t: number, night: boolean, weather: number, low: boolean) {
    const ice = spot === 3,
      sea = spot === 2;
    if (spot === 0) {
      // Rowboat bobbing.
      const bob = sin(t * 1.3) * 0.05,
        start = this.vertices.length;
      this.blob(0, 0, 0, 2.3, 0.6, 0.95, [0.78, 0.28, 0.16], 0, 4, 12);
      this.blob(0, 0.32, 0, 2.05, 0.4, 0.78, [0.92, 0.72, 0.46], 0, 4, 12);
      this.box(0, 0.45, 0, 0.3, 0.08, 1.5, [0.55, 0.36, 0.22]);
      this.segment([0.3, 0.6, -0.6], [1.5, -0.1, -1.6], 0.06, [0.6, 0.42, 0.25]);
      this.place(start, [11, 0.15 + bob, -22], 0.4, 0, sin(t * 0.9) * 0.05);
    }
    if (spot === 0 || spot === 1) {
      // Cattails swaying at the dock's sides.
      for (const [cx, cz] of [
        [-7.6, -1.5],
        [7.8, -2.8],
        [-9, -4],
        [-18, -30],
        [16, -33],
      ])
        for (let k = 0; k < 7; k++) {
          const x = cx + (hash(k, cx) - 0.5) * 1.4,
            z = cz + (hash(k, cz) - 0.5) * 1.2,
            h = 1.1 + hash(k, cx + cz) * 0.7,
            sw = sin(t * 1.4 + k + cx) * 0.12;
          this.segment([x, -0.2, z], [x + sw, h, z + sw * 0.4], 0.035, [0.36, 0.55, 0.25]);
          if (k % 2 === 0) this.blob(x + sw * 1.05, h + 0.05, z + sw * 0.42, 0.05, 0.16, 0.05, [0.42, 0.25, 0.14], 0, 3, 6);
        }
    }
    if (sea) {
      for (const [x, z, c] of [
        [-10, -19, [0.85, 0.15, 0.15]],
        [12, -26, [0.15, 0.6, 0.3]],
      ] as [number, number, V][]) {
        const y = waveHeight(wave(2), x, z, t);
        const start = this.vertices.length;
        this.blob(0, 0.2, 0, 0.35, 0.45, 0.35, c, 0, 4, 10);
        this.cone(0, 0.6, 0, 0.25, 0.6, c, 8);
        this.with([0, 1.5, 0, 0], () => this.dot(0, 1.3, 0, 0.08, [1, 0.95, 0.6]));
        this.place(start, [x, y, z], 0, sin(t * 1.7 + x) * 0.15, cos(t * 1.3 + z) * 0.15);
        if (night && (t * 0.8 + x) % 2 < 0.5) this.glowDot(x, y + 1.3, z, 0.3, [1, 0.8, 0.4], 2);
      }
      // Lighthouse beam sweeping at night.
      if (night) {
        const a = t * 0.7,
          from = [78, 19, -165],
          to = [78 + cos(a) * 120, 14, -165 + sin(a) * 120];
        const keep = this.vertices;
        this.vertices = this.fxv;
        this.mat = [0, 0.25, 1, 0];
        this.segment(from, to, 4, [1, 0.9, 0.6]);
        this.vertices = keep;
        this.mat = [0.15, 0, 0, 0];
      }
    }
    // Birds (gulls at sea), wings flapping as they circle.
    if (!night)
      for (let k = 0; k < (sea ? 5 : 3); k++) {
        const a = t * (0.12 + k * 0.03) + k * 2,
          x = cos(a) * (18 + k * 6),
          z = -45 + sin(a) * 12,
          y = 12 + k * 2 + sin(t + k) * 0.6,
          flap = sin(t * 7 + k * 2) * 0.5,
          wing = sea ? [0.96, 0.96, 0.96] : [0.15, 0.15, 0.18];
        const start = this.vertices.length;
        this.blob(0, 0, 0, 0.35, 0.12, 0.12, wing, 0, 3, 6);
        for (const side of [-1, 1]) this.segment([0, 0, 0], [0.1, flap * 0.6, side * 1.0], 0.07, wing);
        this.place(start, [x, y, z], a + PI / 2);
      }
    // Fireflies on warm nights; snow or rain in weather.
    if (night && !ice && !sea)
      for (let k = 0; k < 40; k++) {
        const x = sin(k * 5.1 + t * 0.2) * 12 + sin(t * 0.7 + k) * 0.6,
          y = 0.6 + (k % 5) * 0.35 + sin(t * 1.1 + k * 3) * 0.3,
          z = -2 - (k % 9) * 1.4 + cos(t * 0.5 + k) * 0.5;
        const on = 0.5 + 0.5 * sin(t * 3 + k * 7);
        if (on < 0.25) continue;
        this.with([0, 2 * on, 0, 0], () => this.dot(x, y, z, 0.035, [1, 1, 0.45], 2, 4));
        this.glowDot(x, y, z, 0.07, [0.9, 1, 0.3], on * 0.9);
      }
    if (weather === 2 && !low) {
      const n = ice ? 140 : 110;
      for (let j = 0; j < n; j++) {
        const fall = ice ? 1.2 : 9;
        const y = 9 - ((t * fall + j * 7.81) % 9),
          x = 15 * sin(j * 81) + (ice ? sin(t + j) * 0.4 : 0.15 * y),
          z = 6 - ((j * 3.7) % 30);
        if (ice) this.dot(x, y, z, 0.04, [1, 1, 1], 2, 4);
        else this.segment([x, y, z], [x + 0.06, y - 0.5, z], 0.012, [0.75, 0.85, 1]);
      }
      if (!ice && t > this.nextRain && this.gfx) {
        this.nextRain = t + 0.05;
        this.gfx.ripples.push({ x: (Math.random() - 0.5) * 24, z: -2 - Math.random() * 22, t, s: 0.12 });
      }
    }
    if (ice)
      // Chimney smoke from the shacks.
      for (const [x, z] of [
        [-12.2, -17],
        [11.8, -24],
        [20.8, -13],
        [-24.2, -30],
      ])
        for (let k = 0; k < 5; k++) {
          const u = (t * 0.25 + k / 5) % 1;
          this.blob(x + u * 1.2 + sin(t + k) * 0.2, 3.3 + u * 3, z, 0.25 + u * 0.5, 0.25 + u * 0.5, 0.25 + u * 0.5, [0.82, 0.85, 0.9].map((v) => v * (1 - u * 0.2)), 0, 3, 6);
        }
  }
  // ——————————————————————— particles and events ———————————————————————
  splash(x: number, y: number, z: number, n: number, power = 1) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 2 * PI,
        s = (0.6 + Math.random()) * power;
      this.parts.push({ x, y, z, vx: cos(a) * s, vy: (2.2 + Math.random() * 2) * power, vz: sin(a) * s, life: 0, max: 0.5 + Math.random() * 0.4, col: [0.85, 0.97, 1], size: 0.035 + Math.random() * 0.03, kind: 0, spin: 0 });
    }
  }
  confetti(x: number, y: number, z: number) {
    const pal = [rgb("#ffbd55"), rgb("#57f1d9"), rgb("#fa819d"), rgb("#ada2ff"), [1, 1, 1], rgb("#9cf06b")];
    for (let k = 0; k < 70; k++) {
      const a = Math.random() * 2 * PI,
        s = 1 + Math.random() * 2.2;
      this.parts.push({ x, y, z, vx: cos(a) * s, vy: 3 + Math.random() * 3, vz: sin(a) * s, life: 0, max: 2 + Math.random(), col: pal[k % pal.length], size: 0.05, kind: 1, spin: Math.random() * 10 });
    }
    for (let k = 0; k < 24; k++) {
      const a = Math.random() * 2 * PI;
      this.parts.push({ x: x + cos(a) * 0.6, y: y + Math.random(), z: z + sin(a) * 0.6, vx: 0, vy: 0.6, vz: 0, life: 0, max: 1 + Math.random(), col: [1, 0.9, 0.5], size: 0.05, kind: 2, spin: 0 });
    }
  }
  events(ps: Player[], t: number, g: Lake | undefined) {
    const gfx = this.gfx;
    if (!gfx || !g) return;
    for (const p of ps) {
      const s = this.seen.get(p.id) ?? { stage: p.stage, jump: 0, next: 0, lx: p.x, lz: -p.z };
      const at = this.lurePos(p, t, g);
      const ripple = (k: number) => gfx.ripples.push({ x: at[0], z: at[2], t, s: k });
      if (s.stage !== p.stage) {
        if (s.stage === "flight" && p.stage === "wait") {
          ripple(1);
          this.splash(at[0], 0.05, at[2], 14, 0.8);
        }
        if (p.stage === "bite") {
          ripple(1.3);
          this.splash(at[0], 0.05, at[2], 10, 0.6);
        }
        if (p.stage === "photo") this.confetti(p.origin, DECK + 1.8, 0.4);
        if (p.stage === "release") this.splash(p.origin, 0.05, -1.2, 18, 0.9);
        if (p.stage === "lost") this.splash(s.lx, 0.05, s.lz, 8, 0.5);
        s.stage = p.stage;
      }
      if (p.jump > 0.2 && s.jump <= 0.2) {
        ripple(1.4);
        this.splash(at[0], 0.1, at[2], 22, 1.2);
      }
      s.jump = p.jump;
      if (t > s.next) {
        if (p.stage === "nibble") {
          ripple(0.35);
          s.next = t + 0.45;
        } else if (p.stage === "fight") {
          ripple(0.55);
          if (Math.random() < 0.4) this.splash(at[0], 0.05, at[2], 3, 0.4);
          s.next = t + 0.3;
        } else if (p.stage === "wait") {
          ripple(0.12);
          s.next = t + 2.2;
        } else s.next = t + 0.5;
      }
      s.lx = at[0];
      s.lz = at[2];
      this.seen.set(p.id, s);
    }
    // Keep only live ripples.
    gfx.ripples = gfx.ripples.filter((r) => t - r.t < 3.5).slice(-12);
  }
  stepParts(dt: number) {
    for (const q of this.parts) {
      q.life += dt;
      if (q.kind === 1) {
        q.vx *= 1 - 1.6 * dt;
        q.vz *= 1 - 1.6 * dt;
        q.vy = max(q.vy - 6 * dt, -1.1);
      } else if (q.kind === 0) q.vy -= 9.8 * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.z += q.vz * dt;
      q.spin += dt * 8;
    }
    this.parts = this.parts.filter((q) => q.life < q.max && q.y > -0.2);
    for (const q of this.parts) {
      const fade = 1 - q.life / q.max;
      if (q.kind === 0) this.with([0.9, 0.35, 0, 0], () => this.dot(q.x, q.y, q.z, q.size * (0.5 + fade * 0.5), q.col, 2, 4));
      else if (q.kind === 1) this.box(q.x, q.y, q.z, 0.09, 0.012, 0.06, q.col, q.spin, q.spin * 0.7, q.spin * 0.3);
      else this.glowDot(q.x, q.y, q.z, 0.06 * fade, q.col, 3 * fade);
    }
  }
  // ——————————————————————— underwater view ———————————————————————
  underwater(p: Player, idx: number, t: number, aspect: number, g: Lake): { vp: V; eye: V; data: Float32Array } {
    const O = [3000 + idx * 90, -40, 0];
    const keep = this.vertices,
      keepMat = this.mat;
    this.vertices = [];
    this.mat = [0.25, 0, 0, 0];
    const spot = g.spot;
    const sand = spot === 2 ? [0.85, 0.76, 0.55] : spot === 3 ? [0.32, 0.36, 0.38] : spot === 1 ? [0.55, 0.52, 0.45] : [0.55, 0.5, 0.36];
    // Floor with gentle dunes and pebbles.
    for (let j = 0; j < 14; j++)
      for (let i = 0; i < 28; i++) {
        const P = (a: number, b: number) => {
          const x = -14 + a,
            z = 4 - b * 2;
          return [O[0] + x, O[1] - 2.4 + sin(x * 0.9 + z * 0.4) * 0.12 + cos(z * 1.3) * 0.08, O[2] + z];
        };
        const c = sand.map((v) => v * (0.92 + hash(i, j) * 0.16));
        this.tri(P(i, j), P(i, j + 1), P(i + 1, j), c);
        this.tri(P(i + 1, j), P(i, j + 1), P(i + 1, j + 1), c);
      }
    for (let k = 0; k < 7; k++)
      this.rock(O[0] - 6 + k * 2.1 + hash(k, 2), O[1] - 2.4, O[2] - 3 + hash(k, 5) * 2, 0.3 + hash(k, 9) * 0.5, spot === 2 ? [0.7, 0.45, 0.55] : [0.4, 0.42, 0.44]);
    // Weeds (or coral at sea) swaying.
    for (let k = 0; k < 11; k++) {
      const x = O[0] - 7 + k * 1.4 + hash(k, 13) * 0.6,
        z = O[2] - 2.5 + hash(k, 17) * 2;
      if (spot === 2 && k % 2) {
        const c = [rgb("#ff8a7a"), rgb("#ffcf5a"), rgb("#b49cff")][k % 3];
        for (let b = 0; b < 4; b++) this.segment([x, O[1] - 2.4, z], [x + sin(b * 2.3) * 0.35, O[1] - 1.6 + b * 0.1, z + cos(b * 2.3) * 0.2], 0.08, c);
        continue;
      }
      let prev = [x, O[1] - 2.4, z];
      const h = 1.6 + hash(k, 19) * 1.6;
      for (let s = 1; s <= 6; s++) {
        const u = s / 6,
          q = [x + sin(t * 1.2 + k + u * 2) * 0.25 * u, O[1] - 2.4 + h * u, z + cos(t * 0.9 + k) * 0.1 * u];
        this.segment(prev, q, 0.09 * (1 - u * 0.5), spot === 3 ? [0.2, 0.36, 0.34] : [0.22, 0.55, 0.28]);
        prev = q;
      }
    }
    // Lure and line up to the surface.
    const lure = [O[0], O[1] + 0.1 + sin(t * 2) * 0.05, O[2]];
    const fighting = p.stage === "fight";
    const run = p.run ?? 0;
    const lureAt = fighting ? [lure[0] + 0.55 + run * 0.6, lure[1] - 0.2 + sin(t * 5) * 0.1, lure[2]] : lure;
    this.with([0.6, 0.15, 0, 0], () => this.segment(lureAt, [lureAt[0] - (fighting ? 0.8 : 0), O[1] + 4, lureAt[2]], 0.012, [0.95, 0.97, 1]));
    const bait = lures[p.bait] ?? "Worm";
    if (bait === "Spinner") {
      this.with([1, 0.2, 0, 0], () => this.blob(lureAt[0], lureAt[1], lureAt[2] + 0.05 * sin(t * 20), 0.08, 0.04, 0.01, [0.9, 0.92, 0.95], 0, 3, 8));
      this.dot(lureAt[0], lureAt[1] - 0.08, lureAt[2], 0.04, [1, 0.4, 0.2]);
    } else if (bait === "Popper" || bait === "Jig") this.blob(lureAt[0], lureAt[1], lureAt[2], 0.09, 0.06, 0.06, bait === "Jig" ? [0.95, 0.85, 0.2] : [0.95, 0.3, 0.3], 0, 3, 8);
    else if (bait === "Fly") for (let k = 0; k < 5; k++) this.segment(lureAt, [lureAt[0] + cos(k) * 0.12, lureAt[1] + sin(k) * 0.08, lureAt[2]], 0.015, [0.9, 0.7, 0.3]);
    else {
      let prev = lureAt;
      for (let s = 1; s <= 5; s++) {
        const q = [lureAt[0] + sin(t * 6 + s) * 0.05, lureAt[1] - s * 0.05, lureAt[2] + cos(s) * 0.03];
        this.segment(prev, q, 0.035, [1, 0.55, 0.62]);
        prev = q;
      }
    }
    // The fish: circling closer while it nibbles, on the hook (thrashing) in a fight.
    const size = 1.05 + clamp01(p.kg / 6) * 0.9;
    let fishAt: V, heading: number, thrash = 0, pitch = 0;
    if (fighting) {
      thrash = clamp01(1 - p.energy * 0.6);
      const away = run >= 0 ? 0 : PI;
      heading = away + sin(t * 7) * 0.35 * thrash;
      fishAt = [lureAt[0] + cos(heading) * size * 0.45, lureAt[1] + p.jump * 1.5, lureAt[2] + sin(heading) * size * 0.45];
      pitch = p.jump > 0 ? 0.6 : sin(t * 3) * 0.12;
    } else {
      const k = Math.max(0, 1 - (p.stage === "bite" ? 1 : p.age * 0.6));
      const ang = t * 0.4;
      fishAt = [lure[0] + 0.6 + k * 1.7 + sin(ang) * 0.2 * k, lure[1] - 0.1 + sin(t * 1.7) * 0.08, lure[2] + cos(ang) * 0.3 * k];
      heading = PI + sin(t * 1.3) * 0.25 * k;
      if (p.stage === "bite") heading = PI;
    }
    this.creature(p.kind, fishAt, heading, t * (fighting ? 18 : 7), size, pitch, 0, thrash);
    // Bubbles.
    for (let k = 0; k < 14; k++) {
      const u = (t * (0.25 + hash(k, 3) * 0.2) + hash(k, 7)) % 1;
      const bx = (fighting && k < 8 ? fishAt[0] : O[0] - 5 + hash(k, 11) * 10) + sin(u * 9 + k) * 0.08;
      const bz = fighting && k < 8 ? fishAt[2] : O[2] - 1 + hash(k, 13);
      this.with([0.9, 0.25, 0, 0], () => this.dot(bx, O[1] - 2 + u * 6, bz, 0.03 + hash(k, 17) * 0.04, [0.85, 0.97, 1], 3, 5));
    }
    // Depth tint: things fade into the water colour with distance.
    const eye = [O[0] + 0.75, O[1] + 0.2, O[2] + 3.3];
    const target = fighting ? [fishAt[0] * 0.6 + lureAt[0] * 0.4, O[1] - 0.15, O[2]] : [O[0] + 1, O[1] - 0.25, O[2]];
    const water = this.mood.shallow.map((v) => v ** (1 / 2.2) * 0.9);
    const v = this.vertices;
    for (let i = 0; i < v.length; i += 13) {
      const d = hypot(v[i] - eye[0], v[i + 1] - eye[1], v[i + 2] - eye[2]);
      const f = (1 - Math.exp(-d / 5.5)) * 0.9;
      v[i + 6] = (v[i + 6] * 0.88) * (1 - f) + water[0] * f;
      v[i + 7] = v[i + 7] * (1 - f) + water[1] * f;
      v[i + 8] = (v[i + 8] * 1.04) * (1 - f) + water[2] * f;
    }
    const data = new Float32Array(v);
    this.vertices = keep;
    this.mat = keepMat;
    return { vp: camera(aspect, eye, target, 46, 0), eye, data };
  }
  // ——————————————————————— frame ———————————————————————
  render = () => {
    this.raf = requestAnimationFrame(this.render);
    const c = this.canvas,
      w = Math.round(c.clientWidth * this.gl.scale),
      h = Math.round(c.clientHeight * this.gl.scale);
    if (!w || !h) return;
    if (c.width !== w) c.width = w;
    if (c.height !== h) c.height = h;
    const t = performance.now() / 1000,
      dt = min(0.05, max(0, t - (this.lastT || t)));
    this.lastT = t;
    const g = this.lake,
      ps = g?.players.length ? g.players : [preview],
      spot = g?.spot ?? this.spot,
      ice = spot === 3,
      low = this.gl.quality === "low";
    const hour = g?.time ?? this.hour,
      night = hour === 3,
      weather = g?.weather ?? 0;
    const key = spot + ":" + hour;
    if (key !== this.built) {
      this.built = key;
      this.buildWorld(spot, hour);
      this.parts = [];
    }
    const mood = (this.mood = moodFor(spot, hour, weather));
    if (this.rich) (this.rich.mood.horizon = mood.horizon), (this.rich.mood.zenith = mood.zenith);
    const gfx = this.gfx;
    if (gfx) {
      gfx.mood = mood;
      gfx.setup = waterFor(spot);
    }
    const spots: Spot[] = [];
    if (night && !ice)
      for (const x of [-5.25, 5.25])
        spots.push({ pos: [x, 1.75, 0], dir: [0, -1, 0], color: [1.6, 1.1, 0.55], inner: 40, outer: 75, range: 5 });
    const light: Lighting = {
      sky: mood.horizon.map((v) => v ** (1 / 2.2)) as [number, number, number],
      fogNear: mood.fogDist * 0.4,
      fogFar: mood.fogDist * 2,
      sunDir: mood.sunDir,
      sunColor: mood.sunCol.map((v) => v * (night ? 0.7 : 0.48)) as [number, number, number],
      skyAmb: mood.skyAmb,
      groundAmb: mood.groundAmb,
      spots,
      exposure: mood.exposure,
      bloom: mood.bloom,
    };
    this.vertices = [];
    this.fxv = [];
    this.mat = [0.15, 0, 0, 0];
    if (!gfx?.ok) {
      // No WebGL2 shaders: a plain water plane.
      const water = mood.deep.map((v) => v ** (1 / 2.2));
      this.with([0.6, 0, 0, 0], () => {
        for (let z = -80; z < 14; z += 8)
          for (let x = -80; x < 80; x += 8) {
            this.tri([x, 0, z], [x, 0, z + 8], [x + 8, 0, z], water);
            this.tri([x + 8, 0, z], [x, 0, z + 8], [x + 8, 0, z + 8], water);
          }
      });
    }
    this.ambient(spot, t, night, weather, low);
    // Fish shadows from the shoal (heading from how they moved).
    if (gfx) {
      gfx.shades = [];
      if (g && !ice)
        g.shoal.forEach((q, i) => {
          const pr = this.shoalPrev[i];
          const hd = pr && hypot(q.x - pr.x, q.z - pr.z) > 0.001 ? Math.atan2(-q.z + pr.z, q.x - pr.x) : (pr?.h ?? 0);
          this.shoalPrev[i] = { x: q.x, z: q.z, h: hd };
          gfx.shades.push({ x: q.x, z: -q.z, len: 0.9, heading: hd });
        });
    }
    if (ice)
      for (const p of ps) {
        // Hole in the ice: dark water, a ring of snow lumps round it.
        this.with([0.9, 0.05, 0, 0], () => this.blob(p.origin, surface.iceY, -2, 0.85, surface.iceRadiusY, 0.85, [0.03, 0.16, 0.24], 0, 3, 16));
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * 2 * PI;
          this.blob(p.origin + cos(a) * 0.98, 0.05, -2 + sin(a) * 0.98, 0.22, 0.09, 0.16, [0.95, 0.97, 1], 0, 3, 6);
        }
      }
    const photo = ps.find((p) => p.stage === "photo"),
      active =
        photo ||
        ps.find((p) => p.stage === "bite" || p.stage === "nibble") ||
        ps.find((p) => p.stage === "fight" || p.stage === "flight") ||
        ps[0];
    ps.forEach((p, i) => {
      const x = p.origin,
        base = [x, ice ? 0 : DECK, 0],
        isPhoto = p.stage === "photo";
      const start = this.vertices.length;
      const hands = this.anglerLocal(p, i, t, isPhoto);
      // Turn round to face the camera for the catch photo.
      this.place(start, base, isPhoto ? PI : 0);
      if (isPhoto) {
        const hy = base[1] + hands.left[1];
        this.creature(p.kind, [x, hy + 0.05, 0.45], 0, t * 4, 1.15 + clamp01(p.kg / 6) * 0.5, 0.15 * sin(t * 2), 0, 0.2);
        return;
      }
      if (p.stage === "release") {
        const u = clamp01(p.age);
        this.creature(p.kind, [x + u * 0.6, 0.5 - u * 1.2 + sin(u * PI) * 0.4, -0.8 - u * 2.2], -PI / 2, t * 12, 1, -0.8 * u);
      }
      const tip = this.rodAndLine(p, i, base, t, g, ice);
      void tip;
      if (["idle", "drill", "lost", "photo", "release"].includes(p.stage)) return;
      const at = this.lurePos(p, t, g);
      this.bobber(p, at, i, night);
      if (gfx && (p.stage === "nibble" || p.stage === "bite" || p.stage === "fight") && p.kind >= 0)
        gfx.shades.push({
          x: at[0] + (p.stage === "fight" ? p.run * 0.6 : max(0, 1 - p.age) * 1.2 + 0.3),
          z: at[2] - 0.2,
          len: 0.8 + clamp01(p.kg / 6) * 0.8,
          heading: p.stage === "fight" ? (p.run >= 0 ? 0 : PI) + sin(t * 6) * 0.4 : PI,
        });
      if (p.jump > 0) {
        this.creature(p.kind, [at[0], p.jump * 1.8 + 0.1, at[2]], p.run >= 0 ? 0 : PI, t * 20, 0.9 + clamp01(p.kg / 6) * 0.6, 1.1 * (0.6 - p.jump), sin(t * 9) * 0.4, 1);
      }
    });
    this.events(ps, t, g);
    this.stepParts(dt);
    // ——— cameras ———
    const near = ps.length === 1 && (active.stage === "nibble" || active.stage === "bite"),
      follow = !!g && g.phase === "play" && ps.length === 1 && ["flight", "fight", "wait"].includes(active.stage);
    const lob = !g || g.phase === "lobby";
    const eye = lob
      ? [-1 + sin(t * 0.08) * 2.5, 3.1 + sin(t * 0.13) * 0.3, 7.5]
      : photo
        ? [photo.origin + 0.9, DECK + 1.6, 3.8]
        : near
          ? [active.x + 1.2, 1.6, 3.6 - active.z]
          : follow
            ? [active.x * 0.7 + 2, 3.8, 7 - active.z * 0.66]
            : [2.5, 4.1, 9];
    const target = lob
      ? [-4, 1.6, -15]
      : photo
        ? [photo.origin, DECK + 1.05, 0]
        : near || follow
          ? [active.x, 0.36, -active.z]
          : [0, 1, -9];
    const ease = 1 - Math.exp(-dt * 4);
    for (let i = 0; i < 3; i++) {
      this.eyePos[i] += (eye[i] - this.eyePos[i]) * ease;
      this.look[i] += (target[i] - this.look[i]) * ease;
    }
    const vp = camera(w / h, this.eyePos, this.look, photo ? 42 : 49, 0);
    this.tags = ps
      .filter((p) => p.name)
      .map((p, i) => ({ id: p.id, name: p.name, team: i % 2, x: p.origin, y: (ice ? 0 : DECK) + 2.05, z: 0 }));
    for (const el of this.tagEls.values()) el.style.display = "none";
    this.placeTags(vp, 0, c.clientWidth, 0, new Set());
    this.tags.forEach((tag, i) => {
      const label = this.tagEls.get(tag.id + "@0");
      if (label) label.style.color = label.style.borderColor = colors[i];
    });
    const views: ViewDraw[] = [
      { rect: [0, 0, w, h], vp, eye: this.eyePos, dynamic: new Float32Array(this.vertices), fx: new Float32Array(this.fxv) },
    ];
    // Underwater insets for hooked players.
    if (g && gfx?.ok && this.windows) {
      const k = w / c.clientWidth;
      this.windows().forEach(({ id, rect }, idx) => {
        const p = g.players.find((q) => q.id === id);
        if (!p || p.kind < 0 || rect.width < 8 || rect.height < 8) return;
        const r: [number, number, number, number] = [
          Math.round(rect.left * k),
          Math.round((c.clientHeight - rect.bottom) * k),
          Math.round(rect.width * k),
          Math.round(rect.height * k),
        ];
        const u = this.underwater(p, idx, t, rect.width / rect.height, g);
        const view: ViewDraw = { rect: r, vp: u.vp, eye: u.eye, dynamic: u.data, fx: new Float32Array(0) };
        gfx.underViews.add(view);
        views.push(view);
      });
    }
    this.gl.frame(w, h, light, views, { ...this.fx.post(performance.now()), vignette: 0.28, focus: [0.5, 0.5] }, t);
    if (this.capture) {
      const f = this.capture;
      this.capture = undefined;
      f(c);
    }
    if (!g || g.paused) return;
    const sig = ps.map((p) => p.stage).join();
    if (sig !== this.prev) {
      this.prev = sig;
      if (photo) [523, 659, 784, 1046].forEach((n, i) => setTimeout(() => this.tone(n, n, 0.38, 0.09), i * 105));
      else if (active.stage === "bite") this.tone(360, 72, 0.26, 0.22);
      else this.click(950, 1, 0.24, 0.13, "lowpass");
    }
    if (t > this.nextClick && active.reel > 0.05) {
      this.nextClick = t + 0.085 / active.reel;
      this.click(2200, 2, 0.035, 0.12, "bandpass");
      if (active.tension > 0.8) this.tone(770, 1150, 0.12, 0.035);
    }
    if (t > this.nextBird) {
      this.nextBird = t + 3.7;
      if (ice || spot === 2) this.click(ice ? 950 : 390, 0.6, 2, 0.08, "lowpass");
      else this.tone(night ? 3100 : 1480, night ? 3000 : 2120, 0.18, 0.028);
    }
  };
}
function norm3(v: V) {
  const l = hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

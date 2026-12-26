// Sportle Slice on the shared renderer: floating botanical labs, the flying fruit and crystals,
// their real cut halves, energy trails, particles and sound. The server decides every cut; this
// file only shows them. Objects follow the same analytic paths as on the server, drawn at the
// moment that matches the cursor readings shown with them.
import { Scene, camera } from "./scene.ts";
import { SURF } from "./surfaces.ts";
import { sliceMood } from "./looks.ts";
import type { Lighting, Post, ViewDraw } from "./renderer.ts";
import {
  ARENA,
  COSMETICS,
  KINDS,
  SEAT_COLORS,
  TUNING,
  clamp,
  planWave,
  posAt,
  sweep,
  toArena,
  velAt,
  type EnvId,
  type KindId,
  type Obj,
  type Point,
  type Slice,
  type SliceEvent,
  type Slicer,
} from "../shared/slice.ts";
import { Particles, axisAngle, hex, halves, mm, mv, shapeFor, spinAt, type Deco, type M3, type Piece, type Poly, type V3 } from "./slicemesh.ts";

type V = number[];
const { sin, cos, PI, min, max, abs, hypot } = Math;
/** Distance between lane copies of the arena (split screen). */
const GAP = 70;
const FOV = 50;
const TAN = Math.tan((FOV * PI) / 360);
/** Arena centre height (m). */
const MID = 4.45;
const seeded = (x: number, y = 0) => {
  const s = sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

type Look = {
  sky: V3;
  sunDir: V3;
  sunCol: V3;
  skyAmb: V3;
  groundAmb: V3;
  exposure: number;
  bloom: number;
  fog: [number, number];
  deck: V3;
  trim: V3;
  refl: number;
};
const LOOKS: Record<EnvId, Look> = {
  sunpeak: { sky: hex("#5fb2ef"), sunDir: [0.4, 0.85, 0.35], sunCol: [1.05, 0.95, 0.8], skyAmb: [0.4, 0.47, 0.6], groundAmb: [0.24, 0.22, 0.2], exposure: 0.9, bloom: 0.35, fog: [45, 190], deck: hex("#d9e3ea"), trim: hex("#53e0ff"), refl: 0 },
  greenhouse: { sky: hex("#130c2a"), sunDir: [-0.3, 0.8, 0.5], sunCol: [0.55, 0.55, 0.8], skyAmb: [0.32, 0.28, 0.5], groundAmb: [0.16, 0.12, 0.2], exposure: 1.15, bloom: 0.85, fog: [40, 170], deck: hex("#2b2f3d"), trim: hex("#ff4fd8"), refl: 0.25 },
  lunar: { sky: hex("#0c1530"), sunDir: [0.5, 0.7, -0.5], sunCol: [0.55, 0.65, 0.95], skyAmb: [0.28, 0.32, 0.48], groundAmb: [0.14, 0.15, 0.2], exposure: 1.2, bloom: 0.8, fog: [35, 160], deck: hex("#c8d0e0"), trim: hex("#9ab8ff"), refl: 0 },
  caverns: { sky: hex("#07141a"), sunDir: [0.2, 0.9, 0.3], sunCol: [0.45, 0.6, 0.65], skyAmb: [0.22, 0.32, 0.36], groundAmb: [0.12, 0.16, 0.18], exposure: 1.25, bloom: 0.95, fog: [24, 110], deck: hex("#1b2b33"), trim: hex("#3dffd8"), refl: 0.55 },
};
const THEMES: Record<string, { deck?: V3; trim?: V3 }> = {
  lab: {},
  mint: { deck: hex("#d6fff0"), trim: hex("#3cffb4") },
  dusk: { deck: hex("#3a2c5a"), trim: hex("#b07bff") },
  gold: { deck: hex("#3a3020"), trim: hex("#ffd24a") },
};
/** Each kind's slice sound: [noise centre Hz, Q, tone from, tone to, wave, extra]. */
const SOUNDS: Record<KindId, { n: number; q: number; f0: number; f1: number; wave: OscillatorType; gain: number; arp?: number[] }> = {
  sunberry: { n: 2600, q: 1.2, f0: 880, f1: 520, wave: "sine", gain: 0.08 },
  moonmelon: { n: 700, q: 0.8, f0: 240, f1: 110, wave: "sine", gain: 0.12 },
  prism: { n: 4200, q: 3, f0: 1320, f1: 1980, wave: "triangle", gain: 0.06 },
  starpod: { n: 3600, q: 2, f0: 990, f1: 1480, wave: "triangle", gain: 0.05, arp: [1320, 1760, 2093] },
  cloudpear: { n: 1400, q: 0.5, f0: 520, f1: 380, wave: "sine", gain: 0.05 },
  volt: { n: 3000, q: 1, f0: 160, f1: 900, wave: "sawtooth", gain: 0.035 },
  bloom: { n: 5200, q: 4, f0: 1568, f1: 2093, wave: "triangle", gain: 0.05, arp: [1568, 1976, 2349, 3136] },
  golden: { n: 4000, q: 3, f0: 1046, f1: 1568, wave: "triangle", gain: 0.06, arp: [1046, 1318, 1568, 2093] },
  spiral: { n: 2000, q: 1.5, f0: 700, f1: 420, wave: "sine", gain: 0.07 },
  twinseed: { n: 2400, q: 1.5, f0: 660, f1: 990, wave: "sine", gain: 0.06, arp: [990] },
  starbit: { n: 6000, q: 4, f0: 2093, f1: 2637, wave: "triangle", gain: 0.035 },
  twinlet: { n: 3000, q: 1.5, f0: 880, f1: 1175, wave: "sine", gain: 0.045 },
  reactor: { n: 400, q: 0.7, f0: 180, f1: 60, wave: "square", gain: 0.07 },
  corrupt: { n: 1800, q: 8, f0: 300, f1: 1400, wave: "square", gain: 0.04 },
  sphere: { n: 5000, q: 1, f0: 120, f1: 1600, wave: "sawtooth", gain: 0.05 },
  parasite: { n: 500, q: 2, f0: 300, f1: 90, wave: "sine", gain: 0.09 },
};
type Bit = Piece & { kind: KindId; lane: number; core: boolean; glow: number };
type Ring = { x: number; y: number; z: number; born: number; col: V3; size: number };
type Callout = { text: string; lane: number; x: number; y: number; born: number; col: string; big: boolean; el?: HTMLDivElement; half?: number };
type Bolt = { lane: number; a: V3; b: V3; born: number };

export class SliceScene extends Scene {
  g: Slice | null = null;
  /** Server clock: snapshot's server time, local receive time and the clock offset. */
  serverTime = 0;
  offset = 0;
  /** Cursor latency (ms) the objects are delayed by, so they line up with the trails. */
  lag = 90;
  env: EnvId = "sunpeak";
  theme = "lab";
  built = "";
  preview = false;
  bits: Bit[] = [];
  rings: Ring[] = [];
  bolts: Bolt[] = [];
  parts = new Particles(2400);
  seen = new Set<number>();
  lastEventN = 0;
  callouts: Callout[] = [];
  calloutLayer: HTMLDivElement;
  flash = 0;
  flashCol: V3 = [1, 1, 1];
  lastT = 0;
  /** Views drawn last frame (for mouse mapping): lane, pixel rect (CSS px), eye distance. */
  viewInfo: { lane: number; x: number; y: number; w: number; h: number; dist: number }[] = [];
  /** Called for each new server event (the page shows text, buzzes phones…). */
  onEvent?: (e: SliceEvent) => void;
  /** Local demo (hub preview, setup screen): a self-playing round. */
  auto: { g: Slice; t: number; seed: number; cursor: [number, number]; aim: number; pts: Point[] } | null = null;
  constructor(canvas: HTMLCanvasElement) {
    super(canvas);
    cancelAnimationFrame(this.raf);
    this.calloutLayer = document.createElement("div");
    this.calloutLayer.className = "slice-callouts";
    this.calloutLayer.setAttribute("aria-hidden", "true");
    canvas.after(this.calloutLayer);
    this.gl.lightFocus = [0, 3, 0];
    this.parts.limit = this.gl.quality === "low" ? 700 : this.gl.quality === "medium" ? 1400 : 2400;
    this.render();
  }
  build() {
    this.gl.setStatic(new Float32Array(0));
    this.gl.setStaticFx(new Float32Array(0));
  }
  /** New snapshot from the server. */
  show(g: Slice, serverTime: number, offset: number) {
    this.g = g;
    this.serverTime = serverTime;
    this.offset = offset;
    this.recvAt = performance.now();
    this.env = g.env;
    this.auto = null;
    for (const e of g.events) {
      if (e.n <= this.lastEventN) continue;
      this.handleEvent(e);
    }
    this.lastEventN = Math.max(this.lastEventN, ...g.events.map((e) => e.n), 0);
  }
  recvAt = 0;
  /** Sim time now on the server (s), from the latest snapshot. */
  simNow() {
    const g = this.auto?.g ?? this.g;
    if (!g) return 0;
    if (this.auto) return this.auto.t;
    const ahead = (performance.now() - this.recvAt) / 1000;
    return g.s + min(0.25, ahead) * g.scale;
  }
  /** Sim time to draw objects at: delayed by the cursor latency so they match the trails. */
  drawTime() {
    const g = this.g;
    if (this.auto || !g) return this.simNow();
    return this.simNow() - (this.lag / 1000) * g.scale;
  }
  setEnv(env: EnvId) {
    this.env = env;
  }
  /** The look of the lab, from the first player's arena theme. */
  private look() {
    const base = LOOKS[this.env];
    const t = THEMES[this.theme] ?? {};
    return { ...base, deck: t.deck ?? base.deck, trim: t.trim ?? base.trim };
  }

  // ————————————————————————— primitives —————————————————————————
  /** Draw a convex polyhedron turned by `rot`, at `pos`, scaled. */
  poly(p: Poly, rot: M3, pos: V3, scale = 1, glow = 0, coreFace?: (c: V3) => void) {
    for (const f of p.faces) {
      const pts = f.pts.map((q) => {
        const r = mv(rot, q);
        return [pos[0] + r[0] * scale, pos[1] + r[1] * scale, pos[2] + r[2] * scale];
      });
      this.mat = [0.55, f.emit + glow, 0, 0];
      for (let i = 1; i < pts.length - 1; i++) this.tri(pts[0], pts[i], pts[i + 1], f.color, 1, pos);
      if (f.cap && coreFace) {
        const c = pts.reduce((a, q) => [a[0] + q[0] / pts.length, a[1] + q[1] / pts.length, a[2] + q[2] / pts.length], [0, 0, 0]);
        coreFace(c as V3);
      }
    }
    this.mat = [0.15, 0, 0, 0];
  }
  decos(d: Deco[], rot: M3, pos: V3, scale = 1) {
    for (const q of d) {
      const c = mv(rot, q.at);
      const at = [pos[0] + c[0] * scale, pos[1] + c[1] * scale, pos[2] + c[2] * scale];
      this.mat = [0.4, q.emit, 0, 0];
      if (q.shape === "spike") this.box(at[0], at[1], at[2], q.size[0], q.size[1], q.size[2], q.color);
      else if (q.shape === "eye") {
        this.blob(at[0], at[1], at[2], q.size[0], q.size[1], q.size[2], q.color, 0, 3, 6);
        this.mat = [0.4, 0, 0, 0];
        this.blob(at[0], at[1], at[2] + 0.04, q.size[0] * 0.45, q.size[1] * 0.45, 0.03, [0.08, 0.05, 0.12], 0, 2, 6);
      } else this.blob(at[0], at[1], at[2], q.size[0], q.size[1], q.size[2], q.color, 0, q.shape === "dot" ? 3 : 2, 6);
    }
    this.mat = [0.15, 0, 0, 0];
  }
  /** Additive glow quad facing the camera (z). */
  glowQuad(x: number, y: number, z: number, w: number, h: number, col: V, k: number, ang = 0) {
    const keep = this.vertices;
    this.vertices = this.fxv;
    this.mat = [0, k, 0, 0];
    const c = cos(ang),
      s = sin(ang);
    const p = (u: number, v: number) => [x + u * w * c - v * h * s, y + u * w * s + v * h * c, z];
    const n = [0, 0, 1];
    const a = p(-1, -1),
      b = p(1, -1),
      d = p(1, 1),
      e = p(-1, 1);
    this.vertex(a, n, col);
    this.vertex(b, n, col);
    this.vertex(d, n, col);
    this.vertex(a, n, col);
    this.vertex(d, n, col);
    this.vertex(e, n, col);
    this.fxv = this.vertices;
    this.vertices = keep;
    this.mat = [0.15, 0, 0, 0];
  }
  /** Soft round glow (a fan) in the fx layer. */
  glowDisc(x: number, y: number, z: number, r: number, col: V, k: number, n = 14) {
    const keep = this.vertices;
    this.vertices = this.fxv;
    const nn = [0, 0, 1];
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * 2 * PI,
        a1 = ((i + 1) / n) * 2 * PI;
      this.mat = [0, k, 0, 0];
      this.vertex([x, y, z], nn, col);
      this.mat = [0, 0, 0, 0];
      this.vertex([x + cos(a0) * r, y + sin(a0) * r, z], nn, col);
      this.vertex([x + cos(a1) * r, y + sin(a1) * r, z], nn, col);
    }
    this.fxv = this.vertices;
    this.vertices = keep;
    this.mat = [0.15, 0, 0, 0];
  }
  /** A glowing line segment (width w) in the fx layer, strength fading from ka to kb. */
  beam(a: V, b: V, w: number, col: V, ka: number, kb = ka, colB: V = col) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      l = hypot(dx, dy) || 1;
    const nx = (-dy / l) * w,
      ny = (dx / l) * w;
    const keep = this.vertices;
    this.vertices = this.fxv;
    const n = [0, 0, 1];
    const A = (k: number) => (this.mat = [0, k, 0, 0]);
    A(ka);
    this.vertex([a[0] + nx, a[1] + ny, a[2]], n, col);
    this.vertex([a[0] - nx, a[1] - ny, a[2]], n, col);
    A(kb);
    this.vertex([b[0] - nx, b[1] - ny, b[2]], n, colB);
    A(ka);
    this.vertex([a[0] + nx, a[1] + ny, a[2]], n, col);
    A(kb);
    this.vertex([b[0] - nx, b[1] - ny, b[2]], n, colB);
    this.vertex([b[0] + nx, b[1] + ny, b[2]], n, colB);
    this.fxv = this.vertices;
    this.vertices = keep;
    this.mat = [0.15, 0, 0, 0];
  }
  /** Rotate (about y) and move everything drawn since `start`. */
  place(start: number, at: V, yaw: number, s = 1) {
    if (at[1] > -0.2) this.rich?.stand(at[0], 0, at[2]);
    const v = this.vertices,
      c = cos(yaw),
      sn = sin(yaw);
    for (let i = start; i < v.length; i += 13) {
      const x = v[i] * s,
        y = v[i + 1] * s,
        z = v[i + 2] * s;
      v[i] = at[0] + x * c + z * sn;
      v[i + 1] = at[1] + y;
      v[i + 2] = at[2] - x * sn + z * c;
      const nx = v[i + 3],
        nz = v[i + 5];
      v[i + 3] = nx * c + nz * sn;
      v[i + 5] = -nx * sn + nz * c;
    }
  }

  // ————————————————————————— the lab (static) —————————————————————————
  buildWorld(lanes: number) {
    const look = this.look();
    this.dress(sliceMood(this.env, look.sky));
    if (this.rich && this.env === "sunpeak") look.deck = look.deck.map((v) => v * 0.62) as V3; // pale targets stand out
    this.vertices = [];
    this.fxv = [];
    for (let lane = 0; lane < lanes; lane++) this.lab(lane * GAP, look, lane);
    this.gl.setStatic(new Float32Array(this.vertices));
    this.gl.setStaticFx(new Float32Array(this.fxv));
    this.vertices = [];
    this.fxv = [];
    this.mat = [0.15, 0, 0, 0];
  }
  lab(ox: number, look: Look, lane: number) {
    const env = this.env,
      S = (k: number) => (this.rich ? k : 0);
    const deck = look.deck,
      trim = look.trim;
    // The floating platform: top at y = 0 (so the reflective floor mirrors the targets).
    this.with([0.35, 0, look.refl, S(SURF.wall)], () => this.box(ox, -0.4, 0.8, 24, 0.8, 10, deck));
    this.with([0.5, 0, 0, 0], () => this.box(ox, -1.1, 0.8, 21, 0.6, 8.6, deck.map((v) => v * 0.7)));
    // Underside cone (floating) and a soft glow ring.
    this.with([0.3, 0.15, 0, S(SURF.rock)], () => this.blob(ox, -1.6, 0.8, 9.5, 1.6, 3.6, deck.map((v) => v * 0.55), 0, 4, 12));
    this.with([0.2, 2.2, 0, 0], () => {
      this.box(ox, 0.02, 5.78, 23.6, 0.05, 0.08, trim);
      this.box(ox, -0.25, 5.82, 23.6, 0.06, 0.05, trim);
    });
    // Glass rail at the back, planters with low-poly plants at the sides.
    this.with([0.9, 0.25, 0, 0], () => {
      for (let i = -5; i <= 5; i++) this.box(ox + i * 2.2, 0.5, -4, 0.06, 1, 0.06, trim);
      this.box(ox, 1, -4, 23, 0.05, 0.05, trim);
    });
    for (const side of [-1, 1]) {
      const px = ox + side * 10.4;
      this.with([0.2, 0, 0, S(SURF.wall)], () => this.box(px, 0.45, -1.5, 2, 0.9, 2.4, deck.map((v) => v * 0.85)));
      for (let k = 0; k < 6; k++) {
        const h = 0.8 + seeded(k + lane * 7, side) * 1.3;
        const leaf = env === "lunar" ? hex("#2f6f78") : env === "caverns" ? hex("#1f7a6a") : env === "greenhouse" ? hex("#2fbf7a") : hex("#3fcf5a");
        this.with([0.25, 0, 0, S(SURF.leaves)], () => this.blob(px + (seeded(k, 3) - 0.5) * 1.4, 0.9 + h / 2, -1.5 + (seeded(k, 5) - 0.5) * 1.6, 0.3, h / 2, 0.3, leaf, 0, 3, 6));
      }
      // Lab tubes with glowing sap.
      this.with([0.9, 1.1, 0, 0], () => this.blob(ox + side * 11.5, 2.2, -3.5, 0.32, 1.5, 0.32, trim.map((v) => v * 0.8), 1.4, 6, 10));
    }
    // Backdrops: far away and dimmed by fog, so they never compete with the targets.
    if (env === "sunpeak") {
      // (The richer look has clouds and far hills in its own sky.)
      for (let i = 0; i < (this.rich ? 0 : 26); i++) {
        const x = ox + (seeded(i, 1) - 0.5) * 140,
          z = -20 - seeded(i, 2) * 70,
          y = -9 + seeded(i, 3) * 7;
        this.with([0.1, 0.05, 0, 0], () => this.blob(x, y, z, 6 + seeded(i, 4) * 8, 2 + seeded(i, 5) * 2, 4 + seeded(i, 6) * 4, [1, 1, 1], 0, 4, 8));
      }
      for (let i = 0; i < 5; i++) {
        const x = ox + (i - 2) * 28 + seeded(i, 9) * 8,
          z = -55 - seeded(i, 8) * 25,
          y = 2 + seeded(i, 7) * 10;
        // Floating island: rock cone pointing down, a green top and a waterfall.
        const more = this.rich ? 5 : 0,
          from = this.vertices.length;
        this.with([0.2, 0, 0, S(SURF.rock)], () => this.blob(x, y - 3, z, 6, 5, 5, hex("#8d7b6a"), 0, 4 + more, 8 + more));
        this.with([0.2, 0, 0, S(SURF.leaves)], () => this.blob(x, y + 0.6, z, 6.3, 1.2, 5.2, hex("#58c46a"), 0, 3 + more, 10 + more));
        this.rough(from, 0.5);
        this.with([0.4, 1.2, 0, 0], () => this.box(x + 3.5, y - 9, z + 3, 0.9, 16, 0.4, hex("#bdeaff")));
      }
      for (let i = 0; i < (this.rich ? 0 : 6); i++) {
        const x = ox + (i - 2.5) * 40,
          z = -120;
        this.with([0.1, 0, 0, 0], () => this.blob(x, 6, z, 22, 30, 12, hex("#b7c7e4"), 0, 3, 7));
      }
    } else if (env === "greenhouse") {
      // Glass dome ribs over the lab.
      this.with([0.9, 0.6, 0, 0], () => {
        for (let k = 0; k < 7; k++) {
          const z = -6 - k * 4;
          for (let i = 0; i < 18; i++) {
            const a0 = (i / 18) * PI,
              a1 = ((i + 1) / 18) * PI;
            const r = 16;
            this.segment([ox + cos(a0) * r, sin(a0) * r * 0.9, z], [ox + cos(a1) * r, sin(a1) * r * 0.9, z], 0.08, trim.map((v) => v * 0.6));
          }
        }
      });
      // A night city beyond: dark towers with lit windows and neon strips.
      for (let i = 0; i < 34; i++) {
        const x = ox + (seeded(i, 1) - 0.5) * 220,
          z = -70 - seeded(i, 2) * 50,
          h = 14 + seeded(i, 3) * 45,
          w = 6 + seeded(i, 4) * 8;
        this.with([0.2, 0, 0, S(SURF.wall)], () => this.box(x, h / 2 - 12, z, w, h, w, hex("#1c1838")));
        this.with([0, 1.6, 0, 0], () => {
          for (let k = 0; k < 6; k++) {
            if (seeded(i, k + 10) < 0.45) continue;
            this.box(x + (seeded(i, k) - 0.5) * w * 0.8, -12 + seeded(k, i) * h, z + w / 2 + 0.05, 0.9, 0.5, 0.05, seeded(i, k + 3) < 0.5 ? hex("#ffd98a") : hex("#8ad8ff"));
          }
          if (seeded(i, 30) < 0.4) this.box(x, h - 12.5, z + w / 2 + 0.06, w * 0.8, 0.25, 0.05, seeded(i, 31) < 0.5 ? hex("#ff4fd8") : hex("#4ffff0"));
        });
      }
    } else if (env === "lunar") {
      // A big quiet moon and a crater rim, with an orchard round the lab.
      this.with([0, this.rich ? 0.72 : 1.4, 0, 0], () => this.blob(ox + 38, 48, -150, 20, 20, 2, hex("#f3f1e6"), 0, 6, 18));
      this.with([0.15, 0, 0, S(SURF.rock)], () => {
        const from = this.vertices.length;
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * PI;
          this.blob(ox + cos(a) * -90, -8, -60 - sin(a) * 40, 18, 7 + seeded(i, 2) * 5, 10, hex("#59627a"), 0, this.rich ? 8 : 3, this.rich ? 14 : 8);
        }
        this.rough(from, 0.9);
      });
      for (let i = 0; i < 14; i++) {
        const side = i % 2 ? 1 : -1;
        const x = ox + side * (15 + seeded(i, 1) * 16),
          z = -6 - seeded(i, 2) * 26;
        const start = this.vertices.length;
        this.with([0.2, 0, 0, 0], () => {
          this.box(0, 1, 0, 0.35, 2, 0.35, hex("#5a4a46"));
          this.mat[3] = S(SURF.leaves);
          this.blob(0, 2.8, 0, 1.6, 1.3, 1.6, hex("#2c5a66"), 0, 3, 7);
        });
        this.with([0.3, 2, 0, 0], () => {
          for (let k = 0; k < 4; k++) this.blob(cos(k * 1.7) * 1.2, 2.5 + sin(k) * 0.6, sin(k * 1.7) * 1.2, 0.16, 0.16, 0.16, hex("#a8f0ff"), 0, 2, 5);
        });
        this.place(start, [x, -1.5, z], seeded(i, 4) * 6);
      }
      // Stars.
      const keep = this.vertices;
      this.vertices = this.fxv;
      this.mat = [0, 1.2, 0, 0];
      for (let i = 0; i < 160; i++) {
        const x = ox + (seeded(i, 1) - 0.5) * 300,
          y = 12 + seeded(i, 2) * 70,
          z = -160;
        const s = 0.15 + seeded(i, 3) * 0.25;
        const n = [0, 0, 1],
          c = [0.9, 0.95, 1];
        this.vertex([x - s, y, z], n, c);
        this.vertex([x + s, y, z], n, c);
        this.vertex([x, y + s * 1.6, z], n, c);
      }
      this.fxv = this.vertices;
      this.vertices = keep;
    } else {
      // Crystal Caverns: rock walls and big glowing crystals that the floor reflects.
      this.with([0.2, 0, 0, S(SURF.rock)], () => {
        const from = this.vertices.length;
        for (let i = 0; i < 22; i++) {
          const a = (i / 22) * PI;
          this.blob(ox + cos(a) * 34, sin(a) * 22 - 4, -26 - sin(a) * 10, 9, 9, 7, hex(this.rich ? "#2c414c" : "#1a2830"), 0, this.rich ? 9 : 3, this.rich ? 12 : 7);
        }
        this.rough(from, 0.8);
      });
      for (let i = 0; i < 18; i++) {
        const side = i % 2 ? 1 : -1;
        const x = ox + side * (13 + seeded(i, 1) * 14),
          z = -5 - seeded(i, 2) * 18,
          h = 2 + seeded(i, 3) * 6;
        const col = seeded(i, 5) < 0.5 ? hex("#3dffd8") : hex("#c77dff");
        const start = this.vertices.length;
        this.with([0.95, 0.9, 0, 0], () => {
          this.blob(0, h / 2, 0, 0.6 + h * 0.08, h / 2, 0.6 + h * 0.08, col, 0, 2, 6);
        });
        this.place(start, [x, -0.5, z], seeded(i, 6) * 3);
        // Lean the crystal a little.
        for (let v = start; v < this.vertices.length; v += 13) this.vertices[v] += (this.vertices[v + 1] + 0.5) * (seeded(i, 7) - 0.5) * 0.5;
      }
    }
  }
  segment(a: V, b: V, r: number, c: V) {
    const [x, y, z] = b.map((v, i) => v - a[i]),
      length = hypot(x, y, z);
    this.box(a[0] + x / 2, a[1] + y / 2, a[2] + z / 2, r, r, length, c, -Math.atan2(y, hypot(z, x)), 0, Math.atan2(x, z));
  }

  // ————————————————————————— events: halves, particles, sound —————————————————————————
  handleEvent(e: SliceEvent) {
    const g = this.g;
    const p = g?.players.find((q) => q.id === e.pid);
    const col = p ? SEAT_COLORS[p.seat] ?? "#ffffff" : "#ffffff";
    const t = performance.now();
    // Callouts arriving together near each other stack upward instead of overprinting.
    const near = this.callouts.filter((c) => c.lane === e.lane && t - c.born < 450 && Math.abs(c.x - e.x) < 2.5 && Math.abs(c.y - e.y) < 1.5).length;
    const cy = e.y + near * 0.75;
    if (e.type === "combo" || e.type === "chain" || e.type === "overcharge" || e.type === "resonance" || e.type === "streak" || e.type === "shield" || e.type === "glance" || e.type === "chainbreak" || e.type === "hazard" || (e.pts && (e.type === "core" || e.type === "rare"))) {
      const big = e.type === "combo" || e.type === "chain" || e.type === "overcharge";
      this.callouts.push({ text: e.text, lane: e.lane, x: e.x, y: cy, born: t, col: e.type === "hazard" || e.type === "shield" ? "#ff5a5a" : col, big });
    } else if (e.pts > 0 && e.text) this.callouts.push({ text: e.text.split(" ")[0], lane: e.lane, x: e.x, y: cy, born: t, col, big: false });
    if (this.callouts.length > 18) this.callouts.splice(0, this.callouts.length - 18).forEach((c) => c.el?.remove());
    if (e.type === "combo") {
      const n = Number(e.text.split(" ")[0]) || 3;
      [523, 659, 784, 1046, 1318].slice(0, min(5, n - 1)).forEach((f, i) => setTimeout(() => this.tone(f, f * 1.01, 0.18, 0.06, "triangle"), i * 55));
    } else if (e.type === "chain") {
      this.tone(440, 1760, 0.35, 0.06, "sawtooth");
      setTimeout(() => this.tone(1760, 2637, 0.2, 0.05, "triangle"), 120);
    } else if (e.type === "overcharge") {
      this.tone(220, 880, 0.5, 0.07, "sawtooth");
      this.flash = max(this.flash, 0.35);
      this.flashCol = [0.6, 0.9, 1];
    } else if (e.type === "streak" || e.type === "resonance") this.tone(988, 1318, 0.16, 0.05, "triangle");
    else if (e.type === "glance") this.click(900, 2, 0.08, 0.12, "bandpass");
    else if (e.type === "drop") this.tone(330, 160, 0.25, 0.04, "sine");
    else if (e.type === "shield") this.tone(200, 90, 0.45, 0.08, "square");
    this.onEvent?.(e);
  }
  sliceSound(kind: KindId, power: number) {
    const s = SOUNDS[kind];
    this.click(s.n, s.q, 0.07 + power * 0.05, 0.08 + power * 0.1, "bandpass");
    this.tone(s.f0, s.f1, 0.16 + power * 0.08, s.gain * (0.7 + power * 0.6), s.wave);
    s.arp?.forEach((f, i) => setTimeout(() => this.tone(f, f, 0.14, s.gain * 0.7, "triangle"), 50 + i * 55));
  }
  /** An object was cut (or set off) on the server: its pieces, juice and sound. */
  breakObj(o: Obj, ox: number) {
    const k = KINDS[o.kind];
    const s = o.cutAt ?? this.drawTime();
    const [x, y] = posAt(o, s);
    const [vx, vy] = velAt(o, s);
    const rot = spinAt(o.kind, o.rot, s - o.t0);
    const dir: [number, number] = [o.dx ?? 1, o.dy ?? 0];
    const cut: [number, number] = [o.cx ?? x, o.cy ?? y];
    const who = this.g?.players.find((p) => p.id === o.by) ?? this.demoSlicer();
    const power = clamp(who?.w ?? 0.6, 0.2, 1);
    const at: V3 = [ox + x, y, 0];
    const pieces = halves(o.kind, at, [vx, vy, 0], rot, [ox + cut[0], cut[1]], dir, power);
    for (const pc of pieces) this.bits.push({ ...pc, kind: o.kind, lane: o.lane, core: !!o.core, glow: k.hazard ? 1 : 0 });
    // A hazard breaks into more pieces: cut each half again across.
    if (k.hazard && pieces.length === 2) {
      this.bits.splice(this.bits.length - 2, 2);
      for (const pc of pieces) {
        const more = halves(o.kind, pc.pos, pc.vel, pc.rot, [pc.pos[0], pc.pos[1]], [-dir[1], dir[0]], 1);
        // halves() starts from the whole shape: use its pieces at a smaller size.
        for (const m of more) this.bits.push({ ...m, scale: 0.7, kind: o.kind, lane: o.lane, core: false, glow: 1.2, vel: [m.vel[0] * 1.4, m.vel[1] * 1.4 + 2, (Math.random() - 0.5) * 3] });
      }
    }
    if (this.bits.length > 160) this.bits.splice(0, this.bits.length - 160);
    const flesh = hex(k.flesh),
      skin = hex(k.skin);
    const fxStyle = who ? who.cos.effect : "spark";
    const partStyle = who ? who.cos.particles : "juice";
    const tc = hex((COSMETICS.trail.find((t) => t.id === who?.cos.trail) ?? COSMETICS.trail[0]).colors[0]);
    const nx = -dir[1],
      ny = dir[0];
    const many = this.gl.quality === "low" ? 0.5 : 1;
    if (k.hazard) {
      const c = o.kind === "reactor" ? hex("#ffb020") : o.kind === "sphere" ? hex("#7fe8ff") : o.kind === "corrupt" ? hex("#ff2bd6") : hex("#b06bff");
      for (let i = 0; i < 70 * many; i++) {
        const a = Math.random() * 2 * PI,
          sp = 2 + Math.random() * 7;
        this.parts.spawn(at[0], at[1], 0.3, cos(a) * sp, sin(a) * sp, (Math.random() - 0.5) * 3, 0.5 + Math.random() * 0.6, 0.06 + Math.random() * 0.08, c, o.kind === "corrupt" ? 4 : 1);
      }
      this.rings.push({ x: at[0], y: at[1], z: 0.4, born: performance.now(), col: c, size: 2.6 });
      this.flash = max(this.flash, 0.5);
      this.flashCol = c;
      if (o.kind === "sphere" && who) {
        const [cx, cy] = toArena(who.x, who.y);
        this.bolts.push({ lane: o.lane, a: [at[0], at[1], 0.5], b: [ox + cx, cy, 0.6], born: performance.now() });
      }
    } else {
      const n = (k.small ? 8 : 18 + power * 16) * many;
      for (let i = 0; i < n; i++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const sp = 1.5 + Math.random() * 4 * (0.6 + power);
        const kind = partStyle === "glitter" ? 2 : partStyle === "bubbles" ? 3 : 0;
        this.parts.spawn(cut[0] + ox, cut[1], 0.2, vx * 0.3 + nx * side * sp + dir[0] * Math.random() * 2, vy * 0.2 + ny * side * sp + Math.random() * 2, (Math.random() - 0.3) * 2.5, 0.6 + Math.random() * 0.7, 0.05 + Math.random() * 0.06, Math.random() < 0.25 ? skin : flesh, kind);
      }
      // The blade's own effect along the cut line.
      for (let i = 0; i < 12 * many; i++) {
        const u = (Math.random() - 0.5) * 2 * k.r * 1.6;
        const px = cut[0] + ox + dir[0] * u,
          py = cut[1] + dir[1] * u;
        if (fxStyle === "petals") this.parts.spawn(px, py, 0.4, (Math.random() - 0.5) * 2, Math.random() * 1.5, 0, 1.4, 0.07, Math.random() < 0.5 ? hex("#ff9ad8") : hex("#9dff9a"), 2);
        else if (fxStyle === "pixels") this.parts.spawn(px, py, 0.4, (Math.random() - 0.5) * 3, Math.random() * 2, 0, 0.7, 0.08, tc, 4);
        else this.parts.spawn(px, py, 0.4, dir[0] * (2 + Math.random() * 4), dir[1] * (2 + Math.random() * 4), 0, 0.3 + Math.random() * 0.2, 0.04, tc, 1);
      }
      if (fxStyle === "rings" || o.core || k.rare) this.rings.push({ x: cut[0] + ox, y: cut[1], z: 0.4, born: performance.now(), col: o.core ? hex(k.core) : tc, size: k.rare ? 3 : 1.6 });
      if (k.rare) {
        this.flash = max(this.flash, 0.3);
        this.flashCol = hex(k.skin);
      }
    }
    this.sliceSound(o.kind, power);
  }
  demoSlicer(): Slicer | undefined {
    return this.auto?.g.players[0];
  }

  // ————————————————————————— demo (hub preview / menu background) —————————————————————————
  startDemo(env: EnvId = this.env) {
    this.env = env;
    this.g = null;
    const g = {
      mode: "harvest",
      env,
      layout: "shared",
      coop: false,
      phase: "play",
      paused: false,
      message: "",
      s: 0,
      scale: 1,
      slowUntil: 0,
      phaseAt: 0,
      duration: 0,
      seed: 7,
      speed: 0.9,
      current: 0,
      currentUntil: 0,
      players: [
        {
          id: "demo",
          name: "Demo",
          seat: 0,
          hand: "right",
          lane: 0,
          connected: true,
          lastSeen: 0,
          ready: true,
          calibrated: true,
          source: "motion",
          x: 0,
          y: 0,
          w: 0.8,
          trail: [],
          score: 0,
          hue: "none",
          run: 0,
          mult: 1,
          streak: 0,
          slices: 0,
          cores: 0,
          rares: 0,
          hazards: 0,
          drops: 0,
          chains: 0,
          topCombo: 0,
          bestStroke: 0,
          apexes: 0,
          shields: 3,
          overcharge: 0,
          overUntil: 0,
          stunUntil: 0,
          staticUntil: 0,
          parasiteUntil: 0,
          stroke: 0,
          strokePts: 0,
          cos: { trail: "aurora", effect: "spark", particles: "juice", outfit: "classic", theme: "lab", look: "glass" },
          stats: { games: 0, totalSlices: 0, topCombo: 0, cores: 0, rares: 0, chains: 0, hazards: 0, drops: 0, best: {}, survived: 0, badges: [] },
          signedIn: false,
          newBadges: [],
        },
      ],
      objs: [],
      events: [],
      event: 0,
      nextId: 1,
      nextLink: 1,
      lanes: [{ seed: 99, next: 0.5 }],
      target: 0,
      daily: false,
      ranking: [],
      wall: 0,
    } as Slice;
    this.auto = { g, t: 0, seed: 99, cursor: [0, -0.3], aim: 0, pts: [] };
    this.bits = [];
    this.parts.clear();
  }
  /** Advance the demo: launch waves, steer an automatic cursor at the targets, cut what it crosses. */
  stepDemo(dt: number) {
    const d = this.auto!;
    const g = d.g;
    const t0 = d.t;
    d.t += dt;
    g.s = d.t;
    const l = g.lanes[0];
    if (d.t >= l.next) {
      const { wave, seed } = planWave(l.seed, "relaxed", d.t, 0.9, 1, 0);
      l.seed = seed;
      l.next = wave.next + 0.3;
      for (const sp of wave.spawns) g.objs.push({ ...sp, id: g.nextId++, lane: 0, state: "fly" });
    }
    // Aim at the highest flying target, sweeping through it.
    const live = g.objs.filter((o) => o.state === "fly" && o.t0 <= d.t);
    const target = live.sort((a, b) => posAt(b, d.t)[1] - posAt(a, d.t)[1])[0];
    const prev = d.cursor.slice() as [number, number];
    if (target) {
      const [x, y] = posAt(target, d.t);
      const nx = x / (ARENA.w * 0.96),
        ny = (y - ARENA.h / 2) / ((ARENA.h / 2) * 0.96);
      d.aim += dt * 7;
      const sx = nx + cos(d.aim) * 0.35,
        sy = ny + sin(d.aim * 1.3) * 0.25;
      d.cursor[0] += (sx - d.cursor[0]) * min(1, dt * 9);
      d.cursor[1] += (sy - d.cursor[1]) * min(1, dt * 9);
    } else {
      d.cursor[0] += (cos(d.t * 0.7) * 0.4 - d.cursor[0]) * min(1, dt * 2);
      d.cursor[1] += (-0.2 - d.cursor[1]) * min(1, dt * 2);
    }
    const p = g.players[0];
    p.x = d.cursor[0];
    p.y = d.cursor[1];
    const now = d.t * 1000;
    p.trail.push({ t: now, x: p.x, y: p.y, w: 0.8 });
    while (p.trail.length && p.trail[0].t < now - TUNING.trailTime * 1000) p.trail.shift();
    const [ax, ay] = toArena(prev[0], prev[1]),
      [bx, by] = toArena(d.cursor[0], d.cursor[1]);
    if (hypot(bx - ax, by - ay) / max(dt, 1e-3) > TUNING.minCutSpeed)
      for (const o of live) {
        const h = sweep(o, ax, ay, bx, by, t0, d.t);
        if (!h) continue;
        Object.assign(o, { state: KINDS[o.kind].hazard ? "hit" : "cut", cutAt: d.t, by: "demo", cx: h.x, cy: h.y, dx: (bx - ax) / (hypot(bx - ax, by - ay) || 1), dy: (by - ay) / (hypot(bx - ax, by - ay) || 1), core: h.core });
      }
    g.objs = g.objs.filter((o) => (o.state === "fly" ? posAt(o, d.t)[1] > -3 || o.t0 > d.t : d.t - (o.cutAt ?? 0) < 1));
  }

  // ————————————————————————— frame —————————————————————————
  render = () => {
    this.raf = requestAnimationFrame(this.render);
    const c = this.canvas,
      W = Math.round(c.clientWidth * this.gl.scale),
      H = Math.round(c.clientHeight * this.gl.scale);
    if (!W || !H) return;
    if (c.width !== W) c.width = W;
    if (c.height !== H) c.height = H;
    const now = performance.now(),
      t = now / 1000,
      rdt = min(0.05, max(0, t - (this.lastT || t)));
    this.lastT = t;
    if (!this.g && !this.auto) this.startDemo(this.env);
    if (this.auto) this.stepDemo(rdt);
    const g = (this.auto?.g ?? this.g)!;
    const scale = g.scale || 1;
    const dt = rdt * scale;
    // Lanes and views.
    const split = g.layout === "split" && g.phase !== "lobby";
    const lanes = split ? max(1, ...g.players.map((p) => p.lane + 1)) : 1;
    this.theme = g.players.find((p) => p.seat === 0)?.cos.theme ?? g.players[0]?.cos.theme ?? "lab";
    const key = this.env + ":" + lanes + ":" + this.theme + ":" + this.gl.quality;
    if (key !== this.built) {
      this.built = key;
      this.buildWorld(lanes);
    }
    this.parts.limit = this.gl.quality === "low" ? 700 : this.gl.quality === "medium" ? 1400 : 2400;
    // Cursor latency: the newest reading's age, smoothed (objects are drawn that far back).
    if (this.g && !this.auto) {
      const serverNow = Date.now() + this.offset;
      let newest = 0;
      for (const p of this.g.players) if (p.connected && p.trail.length) newest = max(newest, p.trail[p.trail.length - 1].t);
      if (newest) this.lag += (clamp(serverNow - newest, 0, 250) - this.lag) * min(1, rdt * 2);
    }
    const ts = this.drawTime();
    const look = this.look();
    this.vertices = [];
    this.fxv = [];
    this.mat = [0.15, 0, 0, 0];
    // New cuts: break the objects into real pieces (once each).
    for (const o of g.objs)
      if ((o.state === "cut" || o.state === "hit") && !this.seen.has(o.id)) {
        this.seen.add(o.id);
        this.breakObj(o, o.lane * GAP);
      }
    if (this.seen.size > 4000) this.seen = new Set([...this.seen].slice(-1000));
    // Flying objects.
    for (const o of g.objs) {
      if (o.state !== "fly" || o.t0 > ts) continue;
      const k = KINDS[o.kind];
      const [x, y] = posAt(o, ts);
      if (y < -3) continue;
      const ox = o.lane * GAP;
      const s = shapeFor(o.kind);
      const rot = spinAt(o.kind, o.rot, ts - o.t0);
      const pulse = k.hazard ? 0.4 + 0.4 * sin(t * 9 + o.id) : k.rare ? 0.5 + 0.3 * sin(t * 5) : 0;
      const jitter = o.kind === "corrupt" && seeded(Math.floor(t * 14), o.id) < 0.25 ? 0.08 : 0;
      const at: V3 = [ox + x + jitter, y, 0];
      this.poly(s.body, rot, at, 1, pulse);
      this.decos(s.deco, rot, at);
      // The glowing core shows through on the side facing the TV.
      if (s.coreR > 0) {
        this.with([0.2, 2.4, 0, 0], () => this.blob(at[0], at[1], at[2] + k.r * 0.86, s.coreR * 0.75, s.coreR * 0.75, 0.05, s.core, 0, 3, 8));
        this.glowDisc(at[0], at[1], k.r + 0.1, s.coreR * 1.8, s.core, 0.6);
      }
      if (k.hazard) {
        // Readable warning: a pulsing ring round every hazard.
        const hc = o.kind === "reactor" ? [1, 0.25, 0.1] : o.kind === "corrupt" ? [1, 0.2, 0.85] : o.kind === "sphere" ? [0.3, 0.8, 1] : [0.7, 0.3, 1];
        this.ringFx(at[0], at[1], 0.5, k.r * 1.35 + 0.08 * sin(t * 8), 0.06, hc, 1.3);
        if (o.kind === "sphere")
          for (let i = 0; i < 3; i++) {
            const a = t * 7 + i * 2.1;
            this.beam([at[0] + cos(a) * k.r * 0.6, at[1] + sin(a) * k.r * 0.6, 0.6], [at[0] + cos(a + 0.8) * k.r * 1.4, at[1] + sin(a + 1.1) * k.r * 1.4, 0.6], 0.025, [0.7, 0.95, 1], 2.5, 0.5);
          }
      }
      if (k.rare) this.ringFx(at[0], at[1], 0.4, k.r * 1.6, 0.04, hex(k.skin), 0.9);
    }
    // Energy chains: a zig-zag tether between linked fruit still flying.
    const links = new Map<number, Obj[]>();
    for (const o of g.objs) if (o.link && o.state === "fly" && o.t0 <= ts) links.set(o.link, [...(links.get(o.link) ?? []), o]);
    for (const list of links.values()) {
      list.sort((a, b) => a.x0 - b.x0);
      for (let i = 0; i + 1 < list.length; i++) {
        const [ax, ay] = posAt(list[i], ts),
          [bx, by] = posAt(list[i + 1], ts);
        const ox = list[i].lane * GAP;
        const n = 6;
        let prev: V = [ox + ax, ay, 0.3];
        for (let k = 1; k <= n; k++) {
          const u = k / n;
          const j = k < n ? (seeded(Math.floor(t * 20) + k, list[i].id) - 0.5) * 0.35 : 0;
          const q: V = [ox + ax + (bx - ax) * u, ay + (by - ay) * u + j, 0.3];
          this.beam(prev, q, 0.035, [0.45, 1, 0.95], 2.2);
          prev = q;
        }
      }
    }
    // Gravity current: faint streaks drifting across the arena.
    if (g.current && g.phase === "play") {
      for (let lane = 0; lane < lanes; lane++)
        for (let i = 0; i < 10; i++) {
          const y = 0.8 + i * 0.85;
          const x = ((((t * g.current * 2.2 + seeded(i, 4) * 20) % 20) + 20) % 20) - 10;
          this.beam([lane * GAP + x, y, -0.6], [lane * GAP + x - g.current * 1.6, y, -0.6], 0.02, [0.6, 0.85, 1], 0.35, 0);
        }
    }
    // Pieces of cut objects: momentum, spin, gravity.
    for (const b of this.bits) {
      b.age += dt;
      b.vel[1] -= 9 * dt;
      b.pos = [b.pos[0] + b.vel[0] * dt, b.pos[1] + b.vel[1] * dt, b.pos[2] + b.vel[2] * dt];
      b.rot = mm(axisAngle(b.axis, b.spin * dt), b.rot);
      const s = shapeFor(b.kind);
      const fade = b.glow * max(0, 1 - b.age * 1.5);
      this.poly(b.poly, b.rot, b.pos, b.scale, fade, b.core ? (cc) => this.with([0.2, 2.6, 0, 0], () => this.blob(cc[0], cc[1], cc[2], s.coreR * 0.6, s.coreR * 0.6, s.coreR * 0.6, s.core, 0, 3, 6)) : undefined);
      this.decos(b.deco, b.rot, b.pos, b.scale);
    }
    this.bits = this.bits.filter((b) => b.pos[1] > -7 && b.age < 4);
    // Particles.
    this.parts.step(dt);
    this.drawParticles();
    // Rings and lightning.
    this.rings = this.rings.filter((r) => now - r.born < 600);
    for (const r of this.rings) {
      const u = (now - r.born) / 600;
      this.ringFx(r.x, r.y, r.z, 0.2 + u * r.size, 0.05 * (1 - u) + 0.01, r.col, 2.4 * (1 - u));
    }
    this.bolts = this.bolts.filter((b) => now - b.born < 450);
    for (const b of this.bolts) {
      let prev: V = b.a;
      for (let k = 1; k <= 8; k++) {
        const u = k / 8;
        const q: V = [b.a[0] + (b.b[0] - b.a[0]) * u + (k < 8 ? (Math.random() - 0.5) * 0.5 : 0), b.a[1] + (b.b[1] - b.a[1]) * u + (k < 8 ? (Math.random() - 0.5) * 0.5 : 0), 0.6];
        this.beam(prev, q, 0.04, [0.7, 0.95, 1], 3 * (1 - (now - b.born) / 450));
        prev = q;
      }
    }
    // Slicers (capsule characters) and their trails.
    g.players.forEach((p, i) => this.slicer(p, i, g, t, lanes));
    for (const p of g.players) this.trail(p, g, now);
    this.ambient(look, t, lanes);
    // ——— views ———
    const cw = c.clientWidth,
      ch = c.clientHeight;
    const rects: [number, number, number, number][] =
      lanes === 1
        ? [[0, 0, cw, ch]]
        : lanes === 2
          ? [
              [0, 0, cw / 2, ch],
              [cw / 2, 0, cw / 2, ch],
            ]
          : [
              [0, 0, cw / 2, ch / 2],
              [cw / 2, 0, cw / 2, ch / 2],
              [0, ch / 2, cw / 2, ch / 2],
              [cw / 2, ch / 2, cw / 2, ch / 2],
            ];
    const k = W / cw;
    const dyn = new Float32Array(this.vertices),
      fx = new Float32Array(this.fxv);
    this.viewInfo = [];
    const views: ViewDraw[] = [];
    for (let lane = 0; lane < lanes; lane++) {
      const [x, y, w, h] = rects[lane];
      const aspect = w / h;
      const dist = max(5.1 / TAN, 9 / (aspect * TAN));
      const ox = lane * GAP;
      const drift = this.preview ? sin(t * 0.25) * 0.6 : 0;
      const eye = [ox + drift, MID + 0.15, dist];
      const vp = camera(aspect, eye, [ox, MID, 0], FOV, 0);
      this.viewInfo.push({ lane, x, y, w, h, dist });
      views.push({ rect: [Math.round(x * k), Math.round((ch - y - h) * k), Math.round(w * k), Math.round(h * k)], vp, eye, dynamic: dyn, fx });
      this.placeCallouts(vp, x, y, w, h, lane, now);
    }
    this.flash *= Math.exp(-rdt * 5);
    const slow = g.scale < 1 ? 1 : 0;
    const light: Lighting = {
      sky: look.sky,
      fogNear: look.fog[0],
      fogFar: look.fog[1] * (this.rich ? 2.4 : 1),
      // These point up at the light; the renderer wants the way it travels. The plain look was
      // tuned without any sun because of that, so only the richer one has it right.
      sunDir: this.rich ? (look.sunDir.map((v) => -v / hypot(...look.sunDir)) as V3) : look.sunDir,
      sunColor: this.rich ? (look.sunCol.map((v) => v * 1.25) as V3) : look.sunCol,
      skyAmb: look.skyAmb,
      groundAmb: look.groundAmb,
      spots: [],
      exposure: look.exposure,
      bloom: look.bloom + this.flash * 0.6,
    };
    const post: Post = { rgbSplit: slow * 0.25 + this.flash * 0.4, speedLines: 0, flash: this.flash * 0.35, vignette: 0.22 + slow * 0.25, focus: [0.5, 0.5] };
    this.gl.frame(W, H, light, views, post, t);
  };
  ringFx(x: number, y: number, z: number, r: number, w: number, col: V, k: number, n = 28) {
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * 2 * PI,
        a1 = ((i + 1) / n) * 2 * PI;
      this.beam([x + cos(a0) * r, y + sin(a0) * r, z], [x + cos(a1) * r, y + sin(a1) * r, z], w, col, k);
    }
  }
  drawParticles() {
    const P = this.parts;
    for (let i = 0; i < P.n; i++) {
      const u = P.life[i] / P.max[i];
      const col = [P.r[i], P.g[i], P.b[i]];
      const s = P.size[i];
      const kind = P.kind[i];
      if (kind === 0) {
        // Juice drops: small solid beads that catch the light.
        this.mat = [0.8, 0.25, 0, 0];
        const x = P.x[i],
          y = P.y[i],
          z = P.z[i];
        const n = [0, 0, 1];
        this.vertex([x - s, y - s, z], n, col);
        this.vertex([x + s, y - s, z], n, col);
        this.vertex([x, y + s * 1.3, z], n, col);
      } else this.glowQuad(P.x[i], P.y[i], P.z[i], s * (kind === 3 ? 1.4 : 1), s * (kind === 3 ? 1.4 : 1), col, (kind === 1 ? 3 : 1.6) * u, kind === 4 ? 0 : P.x[i] * 3);
    }
    this.mat = [0.15, 0, 0, 0];
  }
  /** The player's capsule character at the front corner of their lane, slicer wand raised. */
  slicer(p: Slicer, i: number, g: Slice, t: number, lanes: number) {
    const shared = lanes === 1;
    const n = g.players.length;
    const lane = shared ? 0 : p.lane;
    const ox = lane * GAP;
    // Shared: spread along the front; split: one per lane, bottom left.
    const fx = shared ? (n === 1 ? -9.2 : -9.2 + (18.4 * i) / max(1, n - 1)) : -9.2;
    const col = hex(SEAT_COLORS[p.seat] ?? "#ffffff");
    const [cx, cy] = toArena(p.x, p.y);
    const start = this.vertices.length;
    const reach = Math.atan2(cy - 1.6, cx - fx);
    this.mascotBody(
      { team: 0, hand: p.hand, bot: false, id: p.id, outfit: p.cos.outfit, body: col },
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
        cheer: g.phase === "over" && g.ranking[0] === p.id ? 1 : 0,
        arms: (y0, c) => {
          const s = p.hand === "left" ? -1 : 1;
          const sh = [0.3 * s, 1.1 + y0, 0];
          const hand = [sh[0] + cos(reach) * 0.55 * s * 0.4, sh[1] + 0.25 + sin(reach) * 0.3, -0.45];
          this.segment(sh, hand, 0.13, c);
          this.segment([-0.3 * s, 1.1 + y0, 0], [-0.42 * s, 0.75 + y0, -0.05], 0.13, c);
          this.with([0.6, 1.8, 0, 0], () => this.segment(hand, [hand[0] + 0.05 * s, hand[1] + 0.5, hand[2] - 0.35], 0.06, hex((COSMETICS.trail.find((x) => x.id === p.cos.trail) ?? COSMETICS.trail[0]).colors[0])));
        },
      },
    );
    this.place(start, [ox + fx, 0, 2.4], PI + (fx < 0 ? -0.5 : 0.5), 0.9);
    void t;
  }
  /** A fading energy ribbon through the latest cursor readings, and the glowing cursor head. */
  trail(p: Slicer, g: Slice, now: number) {
    const ox = (g.layout === "split" && g.phase !== "lobby" ? p.lane : 0) * GAP;
    const cosm = COSMETICS.trail.find((x) => x.id === p.cos.trail) ?? COSMETICS.trail[0];
    const c0 = hex(cosm.colors[0]),
      c1 = hex(cosm.colors[1]);
    const seat = hex(SEAT_COLORS[p.seat] ?? "#ffffff");
    const pts = p.trail;
    const newest = pts.length ? pts[pts.length - 1].t : 0;
    const life = TUNING.trailTime * 1000;
    const stunned = g.s < p.stunUntil,
      fuzz = g.s < p.staticUntil;
    const mirror = g.s < p.overUntil;
    for (const m of mirror ? [1, -1] : [1]) {
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1],
          b = pts[i];
        const ua = 1 - (newest - a.t) / life,
          ub = 1 - (newest - b.t) / life;
        if (ub <= 0) continue;
        const [ax, ay] = toArena(a.x * m, a.y),
          [bx, by] = toArena(b.x * m, b.y);
        const j = fuzz ? (Math.random() - 0.5) * 0.25 : 0;
        const w = 0.03 + 0.13 * max(0, ub) * (0.5 + 0.5 * b.w);
        const col = m < 0 ? [0.85, 0.6, 1] : [c1[0] + (c0[0] - c1[0]) * ub, c1[1] + (c0[1] - c1[1]) * ub, c1[2] + (c0[2] - c1[2]) * ub];
        this.beam([ox + ax, ay + j, 0.7], [ox + bx, by + j, 0.7], w, col, 2.6 * max(0, ua), 2.6 * ub);
      }
      if (pts.length) {
        const [hx, hy] = toArena(p.x * m, p.y);
        const fresh = now - (this.auto ? now : this.recvAt) < 2000 && p.connected;
        const pulse = 0.8 + 0.2 * sin(now / 120);
        this.glowDisc(ox + hx, hy, 0.75, 0.24 + 0.1 * p.w, stunned ? [0.5, 0.8, 1] : seat, fresh ? 3 * pulse : 0.8);
        this.ringFx(ox + hx, hy, 0.75, 0.34, 0.025, m < 0 ? [0.85, 0.6, 1] : seat, 1.5, 16);
        if (now < this.parasiteFx(p, g))
          for (let k = 0; k < 4; k++) this.glowQuad(ox + hx + cos(now / 200 + k * 1.6) * 0.35, hy + sin(now / 200 + k * 1.6) * 0.35, 0.8, 0.06, 0.06, [0.7, 0.3, 1], 2);
      }
    }
  }
  parasiteFx(p: Slicer, g: Slice) {
    return g.s < p.parasiteUntil ? Infinity : 0;
  }
  /** Subtle living scenery: drifting cloud wisps, waterfall spray, fireflies, glints. */
  ambient(look: Look, t: number, lanes: number) {
    for (let lane = 0; lane < lanes; lane++) {
      const ox = lane * GAP;
      if (this.env === "sunpeak")
        for (let i = 0; i < 8; i++) {
          const x = ((t * (0.6 + seeded(i) * 0.6) + seeded(i, 2) * 60) % 60) - 30;
          this.with([0.05, 0.08, 0, 0], () => this.blob(ox + x, -3 + seeded(i, 3) * 2, -8 - seeded(i, 4) * 10, 3, 0.8, 1.6, [1, 1, 1], 0, 2, 6));
        }
      else if (this.env === "lunar")
        for (let i = 0; i < 14; i++) {
          const a = t * 0.4 + i * 1.7;
          this.glowQuad(ox + sin(a) * 12 + (seeded(i) - 0.5) * 20, 1 + (seeded(i, 2) * 5 + sin(a * 1.3)) , -3 - seeded(i, 3) * 6, 0.05, 0.05, [0.7, 1, 0.8], 1.4 * (0.5 + 0.5 * sin(t * 3 + i)));
        }
      else if (this.env === "greenhouse")
        for (let i = 0; i < 6; i++) {
          const u = (t * 0.3 + seeded(i)) % 1;
          this.glowQuad(ox + (seeded(i, 2) - 0.5) * 24, 9 - u * 9, -3.5, 0.03, 0.18, [0.6, 0.9, 1], 0.5 * (1 - u));
        }
      else
        for (let i = 0; i < 10; i++) {
          const k = max(0, sin(t * 1.3 + i * 2.3));
          this.glowQuad(ox + (seeded(i, 1) - 0.5) * 36, 1 + seeded(i, 2) * 5, -6 - seeded(i, 3) * 10, 0.12, 0.12, i % 2 ? [0.3, 1, 0.9] : [0.85, 0.5, 1], k * k * 2, PI / 4);
        }
    }
    void look;
  }
  /** Floating score text over the cut, placed on top of the canvas. */
  placeCallouts(vp: number[], x: number, y: number, w: number, h: number, lane: number, now: number) {
    for (const c of this.callouts) {
      const age = (now - c.born) / 1000;
      if (c.lane !== lane && !(this.viewInfo.length === 1)) continue;
      if (age > 1.3) {
        c.el?.remove();
        c.el = undefined;
        continue;
      }
      if (!c.el) {
        c.el = document.createElement("div");
        c.el.className = "slice-call" + (c.big ? " big" : "");
        c.el.textContent = c.text;
        c.el.style.color = c.col;
        this.calloutLayer.append(c.el);
        // Half the drawn width (with its grow-in scale), measured once, to keep it on screen.
        c.half = c.el.offsetWidth * 0.65;
      }
      const wx = (this.viewInfo.length === 1 ? 0 : lane * GAP) + c.x,
        wy = c.y + 0.6 + age * 0.9;
      const cx = vp[0] * wx + vp[4] * wy + vp[12],
        cy = vp[1] * wx + vp[5] * wy + vp[13],
        cw = vp[3] * wx + vp[7] * wy + vp[15];
      // Kept inside this view (split screens included), so long callouts never run off the edge.
      const half = min(c.half ?? 0, w / 2);
      const sx = clamp(x + ((cx / cw) * 0.5 + 0.5) * w, x + half + 6, x + w - half - 6),
        sy = clamp(y + (1 - ((cy / cw) * 0.5 + 0.5)) * h, y + 30, y + h - 30);
      c.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -50%) scale(${(1 + min(0.25, age * 2) * (c.big ? 1 : 0.4)).toFixed(3)})`;
      c.el.style.opacity = String(clamp(1.4 - age, 0, 1));
    }
    this.callouts = this.callouts.filter((c) => now - c.born < 1300 || c.el);
  }
  /** Screen point (CSS px in the canvas) → normalised cursor, for the TV's mouse player. */
  toCursor(px: number, py: number): [number, number] {
    const v = this.viewInfo[0] ?? { x: 0, y: 0, w: this.canvas.clientWidth, h: this.canvas.clientHeight, dist: 10.6 };
    const nx = ((px - v.x) / v.w) * 2 - 1,
      ny = 1 - ((py - v.y) / v.h) * 2;
    const ax = nx * v.dist * TAN * (v.w / v.h),
      ay = MID + ny * v.dist * TAN;
    return [clamp(ax / (ARENA.w * 0.96), -1, 1), clamp((ay - ARENA.h / 2) / ((ARENA.h / 2) * 0.96), -1, 1)];
  }
}

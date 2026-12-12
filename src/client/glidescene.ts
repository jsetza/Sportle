/**
 * Sky Glide's 3D view, on the shared renderer (reuses the pickleball Scene: capsule characters,
 * sounds, name tags). The block world comes from src/shared/glide.ts; a Web Worker
 * (glideworker.ts) bakes its light and meshes it into chunks (glidemesh.ts), nearest the camera
 * first, so a course loads without freezing the screen. The world, sky, water and waterfalls are
 * drawn by Sky Glide's own passes (glidegfx.ts) through the renderer's opt-in hooks.
 *
 * Every glider position comes from the server's snapshots: the screen interpolates them on the
 * server's clock (a small jitter buffer that adapts to how evenly snapshots arrive), extrapolates
 * briefly when one is late and smooths away any correction instead of snapping. Cameras are
 * critically damped springs; in tight caves the boom shortens and the view widens a little.
 *
 * Split screen: one view per local flyer (2 = side by side, 3–4 = quadrants); more flyers, or the
 * shared layout, use one view following the leader.
 */
import { GLYPHS, Scene, palette } from "./scene.ts";
import type { Lighting, Post, ViewDraw } from "./renderer.ts";
import { B, BLOCKS, NX, NZ, OX, OZ, SIGN_AT, WINGS, blockAt, clearReach, course, pointAt, primeCourse } from "../shared/glide.ts";
import type { Course, CourseId, Flyer, Glide, LightId } from "../shared/glide.ts";
import { clamp } from "../shared/types.ts";
import { GlideGfx, moodFor } from "./glidegfx.ts";
import { CHUNK, bakeLight, meshChunk, outerFor, skyLightAt, waterMap } from "./glidemesh.ts";
import type { ChunkMesh, LightField } from "./glidemesh.ts";

type V = number[];
type V3 = [number, number, number];
type Pose = { x: number; y: number; z: number; h: number; p: number; b: number };
export type GlideView = "chase" | "first" | "close" | "broadcast";
export const GLIDE_VIEW_LABELS: Record<GlideView, string> = { chase: "Chase", first: "First person", close: "Close", broadcast: "TV broadcast" };
export type Cam = { eye: number[]; target: number[]; fov: number; roll?: number };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const unit = (x: number, y: number, z: number): V3 => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};
const smooth01 = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const wingColor = (f: Pick<Flyer, "color">): V => (WINGS[f.color] ?? WINGS[0]).slice();
/** Sun, light and fog distances for each course (the sky itself is the mood in glidegfx.ts). */
export function glideLighting(id: LightId): Lighting {
  const m = moodFor(id);
  if (id === "night")
    return { sky: m.horizon, fogNear: 60, fogFar: 360, sunDir: unit(-0.3, -0.8, 0.45), sunColor: [0.42, 0.5, 0.78], skyAmb: [0.08, 0.09, 0.17], groundAmb: [0.035, 0.03, 0.05], spots: [], exposure: 1.35, bloom: 0.2 };
  if (id === "dusk")
    return { sky: m.horizon, fogNear: 80, fogFar: 400, sunDir: unit(0.6, -0.42, 0.42), sunColor: [2.0, 1.3, 0.95], skyAmb: [0.32, 0.26, 0.42], groundAmb: [0.1, 0.06, 0.09], spots: [], exposure: 1.05, bloom: 0.13 };
  if (id === "golden")
    return { sky: m.horizon, fogNear: 100, fogFar: 450, sunDir: unit(0.7, -0.42, 0.3), sunColor: [2.3, 1.75, 1.2], skyAmb: [0.36, 0.4, 0.55], groundAmb: [0.13, 0.09, 0.07], spots: [], exposure: 1.02, bloom: 0.11 };
  if (id === "desert")
    return { sky: m.horizon, fogNear: 100, fogFar: 450, sunDir: unit(0.32, -0.82, 0.48), sunColor: [2.3, 1.95, 1.5], skyAmb: [0.42, 0.42, 0.5], groundAmb: [0.16, 0.09, 0.05], spots: [], exposure: 0.98, bloom: 0.06 };
  return { sky: m.horizon, fogNear: 110, fogFar: 450, sunDir: unit(-0.42, -0.84, -0.34), sunColor: [2.15, 2.05, 1.85], skyAmb: [0.36, 0.48, 0.7], groundAmb: [0.12, 0.11, 0.08], spots: [], exposure: 1.0, bloom: 0.08 };
}
/** Which views the TV draws: one shared view in the lobby or with no local flyers, else one per flyer (≤ 4). */
export function viewIds(local: string[], shared: boolean, phase: string | null) {
  if (shared || !local.length || !phase || phase === "lobby") return ["shared"];
  const v = local.slice(0, 4);
  if (v.length === 3) v.push("shared");
  return v;
}
/** View-projection for Sky Glide: a farther far plane than the court games (the fog hides the end). */
export function glideCamera(aspect: number, eye: V, target: V, fov: number, far: number, roll = 0) {
  const zx = eye[0] - target[0],
    zy = eye[1] - target[1],
    zz = eye[2] - target[2];
  const zl = Math.hypot(zx, zy, zz) || 1;
  const z = [zx / zl, zy / zl, zz / zl];
  let x = [z[2], 0, -z[0]];
  const xl = Math.hypot(x[0], x[2]) || 1;
  x = [x[0] / xl, 0, x[2] / xl];
  let y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  if (roll) {
    // First person: the horizon tilts with the glider's bank.
    const c = Math.cos(roll),
      s = Math.sin(roll);
    const rx = x.map((v, i) => v * c + y[i] * s),
      ry = y.map((v, i) => y[i] * c - x[i] * s);
    x = rx;
    y = ry;
  }
  const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const view = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
  const f = 1 / Math.tan((fov * Math.PI) / 360),
    near = 0.35;
  const proj = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) o[c * 4 + r] += proj[i * 4 + r] * view[c * 4 + i];
  return o;
}

export { CHUNK, meshChunk };
const QUALITY_KEY = "pov-quality";
void QUALITY_KEY;

// ——————————————————————————— Scene ———————————————————————————
export class GlideScene extends Scene {
  courseId: CourseId = "islands";
  glide: Glide | null = null;
  /** Snapshots with their server time (ms) and arrival time. */
  snaps: { g: Glide; st: number; at: number }[] = [];
  viewMode2: GlideView = "chase";
  /** Ids of this screen's flyers (one view each), or [] for the shared leader view. */
  local: string[] = [];
  shared = false;
  cams = new Map<string, Cam & { vel: number[]; reach: number }>();
  camAt = new Map<string, number>();
  shown = new Map<string, Pose & { ex: number; ey: number; ez: number; raw: Pose }>();
  trails = new Map<string, { l: V3; r: V3; at: number }[]>();
  /** Chunk building: generation (a new course starts a new one), how many arrived, done? */
  gen = 0;
  built = 0;
  done = false;
  buildMs = 0;
  worker: Worker | null = null;
  workerDone = false;
  /** Chunks from the worker waiting for their GPU upload. */
  uploads: ChunkMesh[] = [];
  noWorker = false;
  /** Main-thread fallback when workers are unavailable: chunks still to mesh. */
  pending: [number, number][] = [];
  light: LightField | null = null;
  sky: Uint8Array | null = null;
  gfx: GlideGfx | null = null;
  /** Time-trial ghost: samples (t, x, y, z, h, p, b) of the best run. */
  ghost: number[] | null = null;
  ghostStart = 0;
  bursts: { x: number; y: number; z: number; at: number; col: V }[] = [];
  lastRings = new Map<string, number>();
  lastBoostT = new Map<string, number>();
  lastCrash = new Map<string, number>();
  lastCps = new Map<string, number>();
  wind: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
  rush: { gain: GainNode } | null = null;
  bus: { in: GainNode; wet: GainNode } | null = null;
  /** Cave darkness at the first view (0 = open sky, 1 = deep in a cave), smoothed. */
  cave = 0;
  exposure = 1;
  /** Snapshot clock: offset (arrival − server time, ms), jitter estimate and the buffer in use. */
  offset: number | null = null;
  jitter = 8;
  delay = 20;
  /** Frame timing for ?stats=1 and the checks. */
  frameTimes: number[] = [];
  statsEl: HTMLDivElement | null = null;
  showStats = /[?&]stats=1/.test(location.search);
  onViews: (rects: { id: string; x: number; y: number; w: number; h: number }[]) => void = () => {};
  setCourse(id: CourseId) {
    if (id === this.courseId && (this.built > 0 || this.gen > 0)) return;
    this.courseId = id;
    this.build();
  }
  build() {
    // Base constructor calls this before our fields exist.
    if (!this.cams) return;
    this.vertices = [];
    this.fxv = [];
    this.gl.setStatic(new Float32Array(0));
    this.gl.setStaticFx(new Float32Array(0));
    this.gl.clearChunks();
    const gfx = this.ensureGfx();
    gfx?.clear();
    const c = course(this.courseId);
    this.built = 0;
    this.done = false;
    this.workerDone = false;
    this.uploads = [];
    this.light = null;
    this.sky = null;
    this.gen++;
    if (gfx) {
      gfx.mood = moodFor(c.def.light);
      const o = outerFor(c.def);
      gfx.setOuter(o.y, o.water, o.block);
      gfx.seaDepth = c.def.sea ? c.def.sea - 2 : 6;
    }
    const near = pointAt(c.line, 0);
    this.startBuild(c, [near.x, near.z]);
    // Rings: glowing tori, each its own little culled chunk.
    for (const r of c.rings) this.ringMesh(r);
    this.cams.clear();
    this.mat = [0.15, 0, 0, 0];
  }
  ensureGfx() {
    if (!this.gfx && this.cams) {
      this.gfx = new GlideGfx(this.gl);
      if (this.gfx.ok) {
        this.gl.hooks = this.gfx.hooks();
        // Targets made before the hooks (a reflection target Sky Glide never uses) are rebuilt.
        this.gl.dropTargets();
      }
    }
    return this.gfx?.ok ? this.gfx : null;
  }
  startBuild(c: Course, near: [number, number]) {
    const gen = this.gen;
    if (!this.worker && !this.noWorker) {
      try {
        this.worker = new Worker("/glideworker.js", { type: "module" });
        this.worker.onmessage = (e) => this.fromWorker(e.data);
        this.worker.onerror = () => {
          // Fall back to building here, a little each frame.
          this.worker?.terminate();
          this.worker = null;
          this.noWorker = true;
          this.startBuild(course(this.courseId), near);
        };
      } catch {
        this.noWorker = true;
      }
    }
    if (this.worker) {
      this.worker.postMessage({ type: "build", gen, id: c.def.id, near });
      return;
    }
    this.pending = [];
    for (let z = 0; z < NZ / CHUNK; z++) for (let x = 0; x < NX / CHUNK; x++) this.pending.push([x, z]);
  }
  fromWorker(m: { type: string; gen: number; sky?: Uint8Array; water?: Uint8Array; mesh?: ChunkMesh | null; ms?: number; id?: string; cells?: Uint8Array; feat?: Course["features"] }) {
    if (m.type === "world") {
      primeCourse(m.id!, { world: { cells: m.cells! }, feat: m.feat! });
      return;
    }
    if (m.gen !== this.gen) return;
    if (m.type === "light") {
      this.sky = m.sky!;
      this.gfx?.setWaterMap(m.water!);
    } else if (m.type === "chunk") {
      // Uploaded a few at a time in render(), so a burst of chunks never stalls one frame.
      if (m.mesh) this.uploads.push(m.mesh);
      else this.built++;
    } else if (m.type === "done") {
      this.workerDone = true;
      this.buildMs = m.ms ?? 0;
    }
  }
  /** Fallback path (no workers): bake once, then mesh chunks nearest `near` within a time budget. */
  meshSome(near: number[], budgetMs: number) {
    if (this.worker || this.done || !this.pending.length) return;
    const c = course(this.courseId);
    const t = performance.now();
    if (!this.light) {
      this.light = bakeLight(c.world.cells);
      this.sky = this.light.sky;
      this.gfx?.setWaterMap(waterMap(c.world.cells));
      return;
    }
    const o = outerFor(c.def);
    const d = (q: [number, number]) => (OX + (q[0] + 0.5) * CHUNK * B - near[0]) ** 2 + (OZ + (q[1] + 0.5) * CHUNK * B - near[2]) ** 2;
    this.pending.sort((a, b) => d(a) - d(b));
    while (this.pending.length && performance.now() - t < budgetMs) {
      const [x, z] = this.pending.shift()!;
      const m = meshChunk(c.world.cells, this.light, x, z, o.y, o.water);
      if (m) this.gfx?.addChunk(m);
      this.built++;
    }
    if (!this.pending.length) this.done = true;
  }
  get ready() {
    return this.done;
  }
  ringMesh(r: Course["rings"][number]) {
    const keep = this.vertices;
    this.vertices = [];
    const n = [r.nx, r.ny, r.nz];
    let ax = -n[2],
      az = n[0];
    const al = Math.hypot(ax, az) || 1;
    ax /= al;
    az /= al;
    // b = n × a
    const bx = n[1] * az,
      by = n[2] * ax - n[0] * az,
      bz = -n[1] * ax;
    const seg = r.kind === "check" ? 40 : 28,
      tube = r.kind === "check" ? 0.55 : r.kind === "boost" ? 0.42 : 0.3,
      sides = 8;
    const emit = r.kind === "gold" ? 1.1 : r.kind === "boost" ? 1.7 : 1.0;
    const ring = (a: number) => [Math.cos(a), Math.sin(a)];
    for (let k = 0; k < seg; k++) {
      const [c0, s0] = ring((k / seg) * Math.PI * 2),
        [c1, s1] = ring(((k + 1) / seg) * Math.PI * 2);
      const col = r.kind === "gold" ? palette.gold : r.kind === "boost" ? palette.blue : Math.floor(k / 5) % 2 ? palette.white : palette.orange;
      this.material(0.6, emit, 0, 0);
      for (let s = 0; s < sides; s++) {
        const [cs0, ss0] = ring((s / sides) * Math.PI * 2),
          [cs1, ss1] = ring(((s + 1) / sides) * Math.PI * 2);
        // Point on the torus: centre + (R + t·cos φ)·(a cos θ + b sin θ) + t·sin φ·n.
        const P = (ct: number, st: number, cp: number, sp: number): V => {
          const rr = r.r + tube * cp;
          return [r.x + (ax * ct + bx * st) * rr + n[0] * tube * sp, r.y + by * st * rr + n[1] * tube * sp, r.z + (az * ct + bz * st) * rr + n[2] * tube * sp];
        };
        const N = (ct: number, st: number, cp: number, sp: number): V => [(ax * ct + bx * st) * cp + n[0] * sp, by * st * cp + n[1] * sp, (az * ct + bz * st) * cp + n[2] * sp];
        const q = [
          [c0, s0, cs0, ss0],
          [c1, s1, cs0, ss0],
          [c1, s1, cs1, ss1],
          [c0, s0, cs1, ss1],
        ];
        for (const i of [0, 1, 2, 0, 2, 3]) this.vertex(P(q[i][0], q[i][1], q[i][2], q[i][3]), N(q[i][0], q[i][1], q[i][2], q[i][3]), col);
      }
    }
    const data = new Float32Array(this.vertices);
    const R = r.r + 2;
    this.gl.addChunk(data, [r.x - R, r.y - R, r.z - R], [r.x + R, r.y + R, r.z + R]);
    this.vertices = keep;
  }
  /** Lighting for this frame: the course's, with the cave darkening and the eye adapting. */
  lighting(): Lighting {
    const c = course(this.courseId ?? "islands");
    const l = glideLighting(c.def.light);
    const q = this.gl.quality;
    const k = q === "high" ? 1 : q === "medium" ? 0.85 : 0.7;
    this.gl.chunkRange = l.fogFar * k + 24;
    if (this.gfx) {
      this.gfx.quality = q;
      this.gfx.frame.cave = this.cave;
    }
    // Gliders and rings use the shared shader: dim their sun and sky inside caves.
    const dim = 1 - 0.85 * this.cave;
    const flare = clamp((this.exposure / (l.exposure * (1 + 0.35 * this.cave)) - 1) * 2.4, 0, 1);
    return {
      ...l,
      fogNear: l.fogNear * k,
      fogFar: l.fogFar * k,
      exposure: this.exposure,
      bloom: l.bloom + flare * 0.45,
      sunColor: l.sunColor.map((v) => v * dim) as V3,
      skyAmb: l.skyAmb.map((v) => v * (0.25 + 0.75 * dim)) as V3,
    };
  }
  update(s: Glide | any, serverTime?: number) {
    const g = s as Glide;
    const now = performance.now();
    const st = typeof serverTime === "number" && serverTime > 0 ? serverTime : Date.now();
    // Clock offset: the fastest arrival sets it; it drifts up slowly if the path gets slower.
    const o = now - st;
    if (this.offset === null || o < this.offset) this.offset = o;
    else this.offset += (o - this.offset) * 0.002;
    const late = o - this.offset;
    this.jitter = this.jitter * 0.95 + late * 0.05;
    this.snaps.push({ g, st, at: now });
    while (this.snaps.length > 8) this.snaps.shift();
    if (g.course !== this.courseId || (!this.built && this.gen === 0)) this.setCourse(g.course);
    this.sounds(g);
    this.glide = g;
    this.state = null;
  }
  /** Ring, boost, checkpoint and crash sounds for this screen's flyers. */
  sounds(g: Glide) {
    for (const f of g.flyers) {
      const mine = this.local.includes(f.id) || (!this.local.length && !f.bot);
      const r = this.lastRings.get(f.id);
      if (r !== undefined && f.rings > r) {
        this.bursts.push({ x: f.x, y: f.y, z: f.z, at: performance.now(), col: f.boostT > 1 ? palette.blue : palette.gold });
        if (mine) this.tone(880 + Math.min(10, f.streak) * 60, 1320 + Math.min(10, f.streak) * 80, 0.18, 0.06, "triangle");
      }
      this.lastRings.set(f.id, f.rings);
      const b = this.lastBoostT.get(f.id) ?? 0;
      if (mine && f.boostT > b + 0.5) {
        this.click(700, 0.7, 0.4, 0.12, "lowpass");
        this.tone(220, 700, 0.35, 0.05, "sawtooth");
      }
      this.lastBoostT.set(f.id, f.boostT);
      const cr = this.lastCrash.get(f.id);
      if (mine && cr !== undefined && f.crashes > cr) this.tone(160, 60, 0.35, 0.12, "square");
      this.lastCrash.set(f.id, f.crashes);
      const cp = this.lastCps.get(f.id);
      if (mine && cp !== undefined && f.cps > cp) this.tone(660, 990, 0.3, 0.07, "triangle");
      this.lastCps.set(f.id, f.cps);
    }
  }
  /** Sound effects go through a bus with a cave echo (a synthetic reverb) mixed in by depth. */
  sfxOut() {
    const out = super.sfxOut();
    const a = this.audio!;
    if (!this.bus) {
      const input = a.createGain(),
        wet = a.createGain(),
        conv = a.createConvolver();
      const len = Math.floor(a.sampleRate * 1.8);
      const ir = a.createBuffer(2, len, a.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2) * (i < 40 ? i / 40 : 1);
      }
      conv.buffer = ir;
      wet.gain.value = 0;
      input.connect(out);
      input.connect(conv).connect(wet).connect(out);
      this.bus = { in: input, wet };
    }
    return this.bus.in;
  }
  /** Soft wind that rises with speed (quieter in caves), and a rushing waterfall when one is near. */
  windSound(speed: number, on: boolean, eye: number[]) {
    if (this.muted || !this.audio) {
      if (this.wind) this.wind.gain.gain.value = 0;
      if (this.rush) this.rush.gain.gain.value = 0;
      return;
    }
    const a = this.audio;
    const noiseLoop = (filterType: BiquadFilterType, freq: number) => {
      const len = a.sampleRate * 2;
      const buf = a.createBuffer(1, len, a.sampleRate);
      const d = buf.getChannelData(0);
      let p = 0;
      for (let i = 0; i < len; i++) {
        p = p * 0.96 + (Math.random() * 2 - 1) * 0.2;
        d[i] = filterType === "bandpass" ? p : Math.random() * 2 - 1;
      }
      const src = a.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = a.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = freq;
      filter.Q.value = 0.7;
      const gain = a.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.sfxOut());
      src.start();
      return { src, gain, filter };
    };
    if (!this.wind) this.wind = noiseLoop("bandpass", 400);
    if (!this.rush) this.rush = noiseLoop("lowpass", 1100);
    const t = a.currentTime;
    this.wind.filter.frequency.setTargetAtTime(300 + speed * 28, t, 0.2);
    this.wind.gain.gain.setTargetAtTime(on ? clamp(0.05 + (speed - 14) * 0.006, 0.03, 0.26) * (1 - 0.65 * this.cave) : 0, t, 0.25);
    // Nearest waterfall (distance to its curtain, in metres).
    const c = course(this.courseId);
    let near = Infinity;
    for (const f of c.features.falls) {
      const dy = eye[1] > f.top ? eye[1] - f.top : eye[1] < f.foot ? f.foot - eye[1] : 0;
      near = Math.min(near, Math.hypot(Math.max(0, Math.hypot(eye[0] - f.x, eye[2] - f.z) - f.w / 2), dy));
    }
    this.rush.gain.gain.setTargetAtTime(on || !this.glide ? clamp(0.16 * (1 - near / 70), 0, 0.16) : 0, t, 0.3);
    this.bus?.wet.gain.setTargetAtTime(0.55 * this.cave, t, 0.3);
  }
  /**
   * Where each flyer is shown now: snapshots interpolated on the server's clock, a little behind
   * it (the jitter buffer); extrapolated along the flight briefly when a snapshot is late; any
   * jump when a correction arrives is folded into an offset that fades out (never a snap).
   */
  positions(now: number, dt: number) {
    const out = new Map<string, Pose>();
    const last = this.snaps[this.snaps.length - 1];
    if (!last) return out;
    // Buffer: about twice the recent lateness of snapshots, 0–60 ms, eased.
    const want = clamp(this.jitter * 2 + 4, 0, 60);
    this.delay += (want - this.delay) * (1 - Math.exp(-dt / 0.5));
    const T = now - (this.offset ?? 0) - this.delay;
    const flying = last.g.phase === "race" || last.g.phase === "results";
    const dec = 1 - Math.exp(-dt / 0.12);
    for (const f of last.g.flyers) {
      if (f.waiting) continue;
      // Bracketing snapshots that both have this flyer.
      let a: Flyer | null = null,
        b: Flyer | null = null,
        ta = 0,
        tb = 0;
      for (let i = this.snaps.length - 1; i >= 0; i--) {
        const s = this.snaps[i];
        const q = s.g.flyers.find((x) => x.id === f.id);
        if (!q) continue;
        if (s.st >= T) {
          b = q;
          tb = s.st;
        } else {
          a = q;
          ta = s.st;
          break;
        }
      }
      let p: Pose;
      if (a && b && tb > ta) {
        const k = clamp((T - ta) / (tb - ta), 0, 1);
        p = { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), h: a.h + angle(b.h - a.h) * k, p: lerp(a.p, b.p, k), b: lerp(a.b, b.b, k) };
      } else {
        const q = a ?? b ?? f;
        const t0 = a ? ta : b ? tb : last.st;
        const ahead = clamp((T - t0) / 1000, 0, 0.12);
        const moving = flying && !last.g.paused && q.respawn <= 0;
        const cp = Math.cos(q.p);
        p = {
          x: q.x + (moving ? Math.cos(q.h) * cp * q.v * ahead : 0),
          y: q.y + (moving ? (Math.sin(q.p) * q.v + q.lift) * ahead : 0),
          z: q.z + (moving ? Math.sin(q.h) * cp * q.v * ahead : 0),
          h: q.h,
          p: q.p,
          b: q.b,
        };
      }
      const prev = this.shown.get(f.id);
      let ex = 0,
        ey = 0,
        ez = 0;
      if (prev) {
        // A step much bigger than the flight could make in this frame is a correction: hide it.
        const jump = Math.hypot(p.x - prev.raw.x, p.y - prev.raw.y, p.z - prev.raw.z);
        const expect = (f.v + 6) * dt * 1.6 + 0.05;
        ex = prev.ex * (1 - dec);
        ey = prev.ey * (1 - dec);
        ez = prev.ez * (1 - dec);
        if (jump > expect && jump < 10) {
          const shownX = prev.x,
            shownY = prev.y,
            shownZ = prev.z;
          ex = shownX - p.x + (p.x - prev.raw.x) * 0;
          ey = shownY - p.y;
          ez = shownZ - p.z;
          // Keep the expected motion of this frame.
          const vx = Math.cos(p.h) * Math.cos(p.p) * f.v * dt,
            vz = Math.sin(p.h) * Math.cos(p.p) * f.v * dt;
          ex += vx;
          ez += vz;
        } else if (jump >= 10) ex = ey = ez = 0;
      }
      const s = { x: p.x + ex, y: p.y + ey, z: p.z + ez, h: p.h, p: p.p, b: p.b };
      this.shown.set(f.id, { ...s, ex, ey, ez, raw: p });
      out.set(f.id, s);
    }
    return out;
  }
  /** A glider: the Sportle capsule character lying flat with smooth tapered wings, built at the origin then placed. */
  gliderModel(f: Pick<Flyer, "id" | "bot" | "outfit" | "gear" | "color" | "roll" | "tumble" | "finished">, pos: Pose, now: number) {
    const from = this.vertices.length;
    const wing = wingColor(f);
    this.material(0.55);
    this.mascotBody(
      { team: 0, hand: "right", bot: !!f.bot, id: f.id, outfit: f.outfit, gear: f.gear, body: wing },
      { x: 0, y: 0, z: 0 },
      { swing: 0, pitch: 0, roll: 0, yaw: 0, moving: 0, server: false, owner: false, noRing: true, arms: () => {} },
    );
    // Standing (facing -z) → lying flat, head forward: new = (old.y - 0.95, old.z, old.x).
    const v = this.vertices;
    for (let k = from; k < v.length; k += 13) {
      const x = v[k],
        y = v[k + 1],
        z = v[k + 2];
      v[k] = (y - 0.95) * 0.85;
      v[k + 1] = z * 0.85;
      v[k + 2] = x * 0.85;
      const nx = v[k + 3],
        ny = v[k + 4],
        nz = v[k + 5];
      v[k + 3] = ny;
      v[k + 4] = nz;
      v[k + 5] = nx;
    }
    // Wings: a smooth swept panel each side (top and bottom), with dihedral and darker tips.
    const tip: V = wing.map((c) => c * 0.62);
    this.material(0.5, 0.05);
    this.box(0.2, 0.32, 0, 0.6, 0.14, 0.6, [0.12, 0.12, 0.16]);
    for (const side of [-1, 1]) {
      // Root chord 0.9 m, tip chord 0.45 m, span 2.3 m, swept back, raised toward the tip.
      const root: V[] = [
        [0.62, 0.32, side * 0.3],
        [-0.28, 0.32, side * 0.3],
      ];
      const tipP: V[] = [
        [0.1, 0.52, side * 2.55],
        [-0.38, 0.52, side * 2.55],
      ];
      const steps = 6;
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps,
          t1 = (i + 1) / steps;
        const at = (t: number, e: number): V => [lerp(root[e][0], tipP[e][0], t), lerp(root[e][1], tipP[e][1], t) + Math.sin(t * Math.PI) * 0.04, lerp(root[e][2], tipP[e][2], t)];
        const col = i >= steps - 1 ? tip : wing;
        const th = 0.05 * (1 - t0 * 0.6);
        const a0 = at(t0, 0),
          a1 = at(t1, 0),
          b1 = at(t1, 1),
          b0 = at(t0, 1);
        const up = (p: V, d: number): V => [p[0], p[1] + d, p[2]];
        // Top and bottom faces (and a thin leading edge), normals mostly up/down.
        for (const [s, ny] of [
          [th, 1],
          [-th, -1],
        ] as const) {
          const n: V = [0, ny, side * 0.05 * ny];
          const q = [up(a0, s), up(a1, s), up(b1, s), up(b0, s)];
          for (const k of ny > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) this.vertex(q[k], n, col);
        }
        const le = [up(a0, th), up(a1, th), up(a1, -th), up(a0, -th)];
        for (const k of [0, 1, 2, 0, 2, 3]) this.vertex(le[k], [1, 0, 0], col);
      }
    }
    this.box(-0.95, 0.36, 0, 0.36, 0.08, 0.9, wing);
    this.box(-0.98, 0.55, 0, 0.3, 0.32, 0.08, tip);
    const spin = (f.roll > 0 ? (1 - f.roll / 0.6) * Math.PI * 2 : 0) + (f.tumble > 0 ? Math.sin(now / 40) * 0.6 : 0);
    this.place(from, pos.x, pos.y, pos.z, pos.h, pos.p, pos.b + spin, 1);
    this.material(0.15);
  }
  place(from: number, x: number, y: number, z: number, yaw: number, pitch = 0, roll = 0, scale = 1) {
    const v = this.vertices;
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch),
      cr = Math.cos(roll),
      sr = Math.sin(roll);
    const rot = (a: number, b: number, c: number, s: number): V3 => {
      // Local frame: +x forward, +y up, +z right. Roll about x, then pitch about z, then yaw.
      let px = a * s,
        py = b * s,
        pz = c * s;
      const ry = py * cr - pz * sr;
      pz = py * sr + pz * cr;
      py = ry;
      const rx = px * cp - py * sp;
      py = px * sp + py * cp;
      px = rx;
      return [px * cy - pz * sy, py, px * sy + pz * cy];
    };
    for (let k = from; k < v.length; k += 13) {
      const p = rot(v[k], v[k + 1], v[k + 2], scale);
      v[k] = p[0] + x;
      v[k + 1] = p[1] + y;
      v[k + 2] = p[2] + z;
      const n = rot(v[k + 3], v[k + 4], v[k + 5], 1);
      v[k + 3] = n[0];
      v[k + 4] = n[1];
      v[k + 5] = n[2];
    }
  }
  /** Is a point far enough from every camera to draw an effect there (effects never cover a view)? */
  clearOf(eyes: number[][], x: number, y: number, z: number, r = 6) {
    for (const e of eyes) if ((e[0] - x) ** 2 + (e[1] - y) ** 2 + (e[2] - z) ** 2 < r * r) return false;
    return true;
  }
  /** A flat glowing quad between four points (additive), for ribbons and streaks. */
  quadFx(a: V, b: V, c: V, d: V, col: V) {
    const n: V = [0, 1, 0];
    for (const p of [a, b, c, a, c, d]) this.vertex(p, n, col);
  }
  /** Glow (additive): soft ribbons from the wing tips, a boost flame, a respawn sparkle. */
  gliderFx(f: Flyer, pos: Pose, now: number, eyes: number[][]) {
    const keep = this.vertices;
    this.vertices = this.fxv;
    const trail = this.trails.get(f.id) ?? [];
    const last = trail[trail.length - 1];
    const span = 2.5;
    const rx = -Math.sin(pos.h) * Math.cos(pos.b),
      rz = Math.cos(pos.h) * Math.cos(pos.b),
      ry = Math.sin(pos.b);
    const tipL: V3 = [pos.x - rx * span, pos.y + 0.5 - ry * span, pos.z - rz * span],
      tipR: V3 = [pos.x + rx * span, pos.y + 0.5 + ry * span, pos.z + rz * span];
    if (!last || now - last.at > 30) trail.push({ l: tipL, r: tipR, at: now });
    while (trail.length && now - trail[0].at > 700) trail.shift();
    this.trails.set(f.id, trail);
    const col = f.boostT > 0 ? palette.blue : wingColor(f).map((c) => c * 0.6 + 0.4);
    const pts = [...trail, { l: tipL, r: tipR, at: now }];
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = pts[i],
        q = pts[i + 1];
      const age = (now - p.at) / 700;
      const w = 0.12 * (1 - age);
      this.mat = [0, 0.9 * (1 - age) * (1 - age), 0, 0];
      for (const side of ["l", "r"] as const) {
        const a = p[side],
          b = q[side];
        if (!this.clearOf(eyes, a[0], a[1], a[2], 2.5)) continue;
        this.quadFx([a[0], a[1] - w, a[2]], [b[0], b[1] - w, b[2]], [b[0], b[1] + w, b[2]], [a[0], a[1] + w, a[2]], col);
      }
    }
    if (f.boostT > 0) {
      // A soft flame behind the tail.
      this.mat = [0, 1.6, 1, 0];
      const c = Math.cos(pos.h),
        s = Math.sin(pos.h);
      for (let k = 0; k < 3; k++) {
        const d = 1.3 + k * 0.5 + Math.sin(now / 30 + k) * 0.08;
        const x = pos.x - c * d,
          y = pos.y + 0.25,
          z = pos.z - s * d;
        if (this.clearOf(eyes, x, y, z, 2)) this.box(x, y, z, 0.42 - k * 0.1, 0.42 - k * 0.1, 0.42 - k * 0.1, k ? palette.orange : [1, 0.9, 0.6], 0, now / 200 + k, 0);
      }
    }
    if (f.respawn > 0) {
      this.mat = [0, 1.1, 1, 0];
      const k = 1.5 - f.respawn;
      for (let i = 0; i < 10; i++) {
        const a = i * 2.4;
        const x = pos.x + Math.cos(a) * k * 3,
          y = pos.y + Math.sin(i * 1.3) * k * 2,
          z = pos.z + Math.sin(a) * k * 3;
        if (this.clearOf(eyes, x, y, z, 3)) this.box(x, y, z, 0.16, 0.16, 0.16, palette.white);
      }
    }
    this.vertices = keep;
    this.material(0.15);
  }
  /** Updraft shimmer, ring bursts, waterfall mist and daylight shafts in caves. */
  worldFx(c: Course, eyes: number[][], now: number) {
    const keep = this.vertices;
    this.vertices = this.fxv;
    const q = this.gl.quality;
    const many = q === "high" ? 1 : q === "medium" ? 0.7 : 0.45;
    for (const u of c.updrafts) {
      if (!eyes.some((e) => (e[0] - u.x) ** 2 + (e[2] - u.z) ** 2 < 220 * 220)) continue;
      const n = Math.round(30 * many);
      for (let k = 0; k < n; k++) {
        const a = k * 2.399,
          rr = u.r * (0.25 + ((k * 37) % 10) / 13);
        const span = u.y1 - u.y0;
        const y = u.y0 + (((now / 1000) * (6 + (k % 5)) + k * 9.7) % span);
        const fade = Math.sin((Math.PI * (y - u.y0)) / span);
        const x = u.x + Math.cos(a + now / 2500) * rr,
          z = u.z + Math.sin(a + now / 2500) * rr;
        if (!this.clearOf(eyes, x, y, z)) continue;
        // Thin rising streaks, not cubes.
        this.mat = [0, 0.8 * fade, 0, 0];
        this.quadFx([x - 0.06, y, z], [x + 0.06, y, z], [x + 0.06, y + 1.6, z], [x - 0.06, y + 1.6, z], [1, 0.62, 0.3]);
        this.quadFx([x, y, z - 0.06], [x, y, z + 0.06], [x, y + 1.6, z + 0.06], [x, y + 1.6, z - 0.06], [1, 0.62, 0.3]);
      }
    }
    // Ring bursts: small sparks flying out of a ring someone went through.
    this.bursts = this.bursts.filter((b) => now - b.at < 500);
    for (const b of this.bursts) {
      const k = (now - b.at) / 500;
      this.mat = [0, 1.4 * (1 - k), 0, 0];
      for (let i = 0; i < 12; i++) {
        const a = i * 0.52;
        const x = b.x + Math.cos(a) * k * 6,
          y = b.y + Math.sin(a) * k * 6,
          z = b.z + Math.sin(a * 1.7) * k * 3;
        if (this.clearOf(eyes, x, y, z, 4)) this.box(x, y, z, 0.14, 0.14, 0.14, b.col, i, i * 0.7, 0);
      }
    }
    // Waterfall mist: soft glowing puffs where the water lands.
    for (const f of c.features.falls) {
      if (!eyes.some((e) => (e[0] - f.x) ** 2 + (e[2] - f.z) ** 2 < 200 * 200)) continue;
      const n = Math.round((f.w > 6 ? 7 : 3) * many);
      for (let k = 0; k < n; k++) {
        const t = ((now / 1000) * 0.35 + k / n) % 1;
        const x = f.x + Math.sin(k * 2.1) * f.w * 0.4,
          y = f.foot + 1 + t * 4,
          z = f.z + Math.cos(k * 1.7) * f.w * 0.3;
        if (!this.clearOf(eyes, x, y, z, 7)) continue;
        this.mat = [0, 0.22 * Math.sin(t * Math.PI), 1, 0];
        const s = 2 + t * 3;
        this.box(x, y, z, s, s * 0.7, s, [0.85, 0.92, 1]);
      }
    }
    // Daylight shafts through cave roofs: soft-edged glowing columns.
    const sunny = c.def.light === "night" ? 0.25 : 0.6;
    for (const s of c.features.shafts) {
      if (!eyes.some((e) => (e[0] - s.x) ** 2 + (e[2] - s.z) ** 2 < 160 * 160)) continue;
      const h = s.y1 - s.y0 + 10;
      if (!this.clearOf(eyes, s.x, (s.y0 + s.y1) / 2, s.z, 4)) continue;
      this.mat = [0, 0.16 * sunny, 1, 0];
      this.box(s.x, s.y0 - 8 + h / 2, s.z, s.r * 2.2, h, s.r * 2.2, [1, 0.95, 0.82]);
    }
    this.vertices = keep;
    this.material(0.15);
  }
  /** Crystals (boost charges): spinning glowing blocks. */
  pickupModels(c: Course, now: number) {
    for (const k of c.pickups) {
      const a = now / 500 + k.id;
      this.material(0.7, 1.6, 0);
      this.box(k.x, k.y + Math.sin(now / 300 + k.id) * 0.4, k.z, 1.2, 1.2, 1.2, [0.35, 0.95, 1], a * 0.7, a * 0.4, a);
      this.material(0.3, 2.4);
      this.box(k.x, k.y + Math.sin(now / 300 + k.id) * 0.4, k.z, 0.6, 0.6, 0.6, palette.white, a, a * 0.6, a * 0.3);
    }
    this.material(0.15);
  }
  /** A board of glowing pixels (LED style) beside the start, facing the oncoming gliders. */
  ledBoard(c: Course, msg: string) {
    const p = pointAt(c.line, 110, -26, 6);
    const dx = p.tx,
      dz = p.tz;
    const h = Math.hypot(dx, dz) || 1;
    const fx = -dx / h,
      fz = -dz / h; // board faces back toward the start
    const rx = -fz,
      rz = fx; // reading direction
    const size = 0.42;
    let units = 0;
    for (const ch of msg) units += ch === " " ? 3 : (GLYPHS[ch]?.[0].length ?? 5) + 1;
    // Board backing.
    this.material(0.3, 0.02);
    this.box(p.x, p.y + 1.5, p.z, Math.abs(rx) * (units * size + 2) + Math.abs(fx) * 0.6, 7 * size + 2, Math.abs(rz) * (units * size + 2) + Math.abs(fz) * 0.6, [0.06, 0.06, 0.1]);
    this.material(0.1, 2);
    let cursor = -units / 2;
    const n: V3 = [fx, 0, fz];
    for (const ch of msg) {
      const g = GLYPHS[ch];
      if (!g) {
        cursor += 3;
        continue;
      }
      g.forEach((row, ry) =>
        [...row].forEach((bit, cx) => {
          if (bit !== "1") return;
          const u = (cursor + cx) * size,
            y = p.y + 1.5 + (3 - ry) * size;
          const x0 = p.x + rx * u + fx * 0.35,
            z0 = p.z + rz * u + fz * 0.35;
          const a: V3 = [x0, y, z0],
            b: V3 = [x0 + rx * size * 0.85, y, z0 + rz * size * 0.85],
            c2: V3 = [x0 + rx * size * 0.85, y + size * 0.85, z0 + rz * size * 0.85],
            d: V3 = [x0, y + size * 0.85, z0];
          for (const q of [a, b, c2, a, c2, d]) this.vertex(q, n, palette.gold);
        }),
      );
      cursor += g[0].length + 1;
    }
    this.material(0.15);
  }
  /** How enclosed a point is (0 = open sky, 1 = deep in a cave), from the baked sky light. */
  enclosed(p: number[]) {
    if (!this.sky) return 0;
    const ix = Math.floor((p[0] - OX) / B),
      iy = Math.floor(p[1] / B),
      iz = Math.floor((p[2] - OZ) / B);
    if (ix < 0 || iz < 0 || ix >= NX || iz >= NZ || iy >= 72) return 0;
    if (iy < 0) return 1;
    const s = skyLightAt({ sky: this.sky } as LightField, p[0], p[1], p[2]);
    return 1 - smooth01(0.3, 0.85, s);
  }
  /** Camera for one view: chase, close or broadcast; the shared view follows the leader. */
  camFor(key: string, f: Flyer | undefined, pos: Pose | undefined, c: Course, now: number, dt: number): Cam {
    const g = this.glide;
    let goal: Cam;
    if (!g || !f || !pos || g.phase === "lobby") {
      // Menu and lobby: a slow drift past the start and the floating SPORTLE sign.
      const s = -70 + (((now / 1000) * 4) % 60);
      const e = pointAt(c.line, s, -12 + Math.sin(now / 5000) * 6, 9);
      const t = pointAt(c.line, SIGN_AT, 0, 10);
      goal = { eye: [e.x, e.y, e.z], target: [t.x, t.y, t.z], fov: 58 };
      this.cams.set(key, { ...goal, vel: [0, 0, 0], reach: 1 });
      return goal;
    }
    const mode = key === "shared" && (this.viewMode2 === "close" || this.viewMode2 === "first") ? "chase" : this.viewMode2;
    const cp = Math.cos(pos.p),
      fx = Math.cos(pos.h) * cp,
      fz = Math.sin(pos.h) * cp,
      fy = Math.sin(pos.p);
    const rx = -Math.sin(pos.h),
      rz = Math.cos(pos.h);
    // Tight places (caves): a shorter boom and a slightly wider view.
    const tight = this.enclosed([pos.x, pos.y, pos.z]);
    if (mode === "first") {
      // From the pilot's eyes, just ahead of the head so the body stays behind the camera; the
      // horizon rolls with the bank and the view widens with speed.
      const up = [-fx * fy / Math.max(0.2, cp), cp, -fz * fy / Math.max(0.2, cp)];
      const eye = [pos.x + fx * 0.9 + up[0] * 0.45, pos.y + fy * 0.9 + up[1] * 0.45, pos.z + fz * 0.9 + up[2] * 0.45];
      goal = { eye, target: [eye[0] + fx * 30, eye[1] + fy * 30, eye[2] + fz * 30], fov: 80 + clamp(f.v - 22, 0, 26) * 0.5 + tight * 4, roll: pos.b };
    } else if (mode === "close") {
      goal = { eye: [pos.x - fx * 2.8, pos.y + 1.1 - fy * 2.8, pos.z - fz * 2.8], target: [pos.x + fx * 20, pos.y + fy * 20 + 0.4, pos.z + fz * 20], fov: 76 + clamp(f.v - 24, 0, 24) * 0.4 + tight * 4 };
    } else if (mode === "broadcast") {
      const step = 110;
      const at = Math.round(f.s / step) * step;
      const side = Math.floor(at / step) % 2 ? 1 : -1;
      const post = pointAt(c.line, at + 30, side * 30, 14);
      goal = { eye: [post.x, post.y, post.z], target: [pos.x, pos.y, pos.z], fov: 42 };
      // A broadcast camera inside rock would see nothing: follow from behind in caves.
      if (tight > 0.4 || clearReach(c.world, [pos.x, pos.y, pos.z], goal.eye) < 1) goal = { eye: [pos.x - fx * 9, pos.y + 2.4, pos.z - fz * 9], target: [pos.x + fx * 10, pos.y + 0.6, pos.z + fz * 10], fov: 66 };
    } else {
      // Behind and above, pulled back with speed, leaning into turns.
      const far = (key === "shared" ? 1.4 : 1) * (8 + clamp(f.v - 20, 0, 30) * 0.12) * (1 - 0.35 * tight);
      const lean = pos.b;
      goal = {
        eye: [pos.x - fx * far - rx * lean * 2, pos.y + 2.6 * (1 - 0.3 * tight) - fy * far * 0.6, pos.z - fz * far - rz * lean * 2],
        target: [pos.x + fx * 10 + rx * lean * 4, pos.y + fy * 10 + 0.8, pos.z + fz * 10 + rz * lean * 4],
        fov: 62 + clamp(f.v - 22, 0, 26) * 0.45 + tight * 6,
      };
    }
    const prev = this.cams.get(key);
    const idle = now - (this.camAt.get(key) ?? -1e9);
    this.camAt.set(key, now);
    let vel = [0, 0, 0],
      reach = 1;
    if (mode !== "first" && prev && idle < 300 && Math.hypot(prev.eye[0] - goal.eye[0], prev.eye[1] - goal.eye[1], prev.eye[2] - goal.eye[2]) < 50) {
      // Critically damped spring for the eye (smooth at any frame rate), quicker for close-up.
      const w = mode === "close" ? 16 : mode === "broadcast" ? 3 : 7;
      const eye = prev.eye.slice();
      vel = prev.vel.slice();
      let left = dt;
      while (left > 1e-6) {
        const h = Math.min(left, 1 / 120);
        for (let i = 0; i < 3; i++) {
          const acc = -2 * w * vel[i] - w * w * (eye[i] - goal.eye[i]);
          vel[i] += acc * h;
          eye[i] += vel[i] * h;
        }
        left -= h;
      }
      const e = 1 - Math.exp(-dt * w * 1.6);
      goal = {
        eye: mode === "broadcast" && tight < 0.4 ? goal.eye : eye,
        target: prev.target.map((v, i) => lerp(v, goal.target[i], Math.min(1, e))),
        fov: lerp(prev.fov, goal.fov, 1 - Math.exp(-dt * 4)),
      };
      reach = prev.reach;
    }
    // Never inside a block: pull the camera in toward the glider at once, let it out gently.
    if (mode !== "broadcast" || tight > 0.4) {
      const from = [pos.x, pos.y + 0.8, pos.z];
      const k = clearReach(c.world, from, goal.eye);
      reach = k < reach ? k : reach + (k - reach) * (1 - Math.exp(-dt * 2.5));
      if (reach < 1) goal = { ...goal, eye: goal.eye.map((v, i) => from[i] + (v - from[i]) * Math.max(0.12, reach)) };
    }
    this.cams.set(key, { ...goal, vel, reach });
    return goal;
  }
  lastFrame2 = 0;
  lastNear = 0;
  render = () => {
    this.raf = requestAnimationFrame(this.render);
    const canvas = this.canvas,
      dpr = this.gl.scale;
    const w = Math.round(canvas.clientWidth * dpr),
      h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (w !== canvas.width || h !== canvas.height) {
      canvas.width = w;
      canvas.height = h;
    }
    const now = performance.now();
    const rawDt = (now - this.lastFrame2) / 1000;
    const dt = Math.min(0.1, rawDt || 0.016);
    if (this.lastFrame2 && rawDt < 1) {
      this.frameTimes.push(rawDt * 1000);
      if (this.frameTimes.length > 600) this.frameTimes.shift();
    }
    this.lastFrame2 = now;
    const gfx = this.ensureGfx();
    const c = course(this.courseId ?? "islands");
    const g = this.glide;
    this.vertices = [];
    this.fxv = [];
    this.decals = [];
    let pos = this.positions(now, dt);
    let flyers = (g?.flyers ?? []).filter((f) => !f.waiting);
    // Start screen preview: a glider flying the course on its own (no game running).
    if (!g) {
      const s = ((now / 1000) * 24) % c.line.L;
      const q = pointAt(c.line, s, 2 * Math.sin(now / 1700), 0);
      const q2 = pointAt(c.line, s + 12);
      const turn = angle(Math.atan2(q2.tz, q2.tx) - Math.atan2(q.tz, q.tx));
      const demo = { id: "demo", name: "", bot: "club", outfit: "classic", gear: { paddle: 0, shoes: 0, eyes: 0 }, color: 0, roll: 0, tumble: 0, finished: 0, x: q.x, y: q.y, z: q.z, h: Math.atan2(q.tz, q.tx), p: Math.asin(clamp(q.ty, -1, 1)), b: clamp(turn * 3, -0.9, 0.9), v: 26, s, boostT: 0, respawn: 0 } as unknown as Flyer;
      flyers = [demo];
      pos = new Map([["demo", { x: q.x, y: q.y, z: q.z, h: demo.h, p: demo.p, b: demo.b }]]);
    }
    const views = g ? viewIds(this.local, this.shared, g.phase) : ["demo"];
    const leader = g ? flyers.find((f) => f.place === 1) : flyers[0];
    const n = views.length;
    const cams: Cam[] = [];
    const rects: { id: string; x: number; y: number; w: number; h: number }[] = [];
    const draws: ViewDraw[] = [];
    let speedSum = 0,
      speedN = 0,
      boosting = false;
    views.forEach((id) => {
      const follow = id === "shared" || id === "demo" ? leader : flyers.find((f) => f.id === id);
      const fp = follow ? pos.get(follow.id) : undefined;
      if (follow && fp) {
        speedSum += follow.v;
        speedN++;
        if (follow.boostT > 0) boosting = true;
      }
      cams.push(this.camFor(id, follow, fp, c, now, dt));
    });
    if (!this.built && this.gen === 0) this.build();
    // Chunks nearest the first camera first.
    if (this.worker && now - this.lastNear > 250 && !this.done) {
      this.lastNear = now;
      this.worker.postMessage({ type: "near", gen: this.gen, near: [cams[0].eye[0], cams[0].eye[2]] });
    }
    this.meshSome(cams[0]?.eye ?? [0, 0, 0], 6);
    // GPU uploads: nearest first, about 3 ms a frame.
    if (this.uploads.length) {
      const t = performance.now();
      while (this.uploads.length && performance.now() - t < 3) {
        this.gfx?.addChunk(this.uploads.shift()!);
        this.built++;
      }
    }
    if (this.workerDone && !this.uploads.length) this.done = true;
    // Cave darkness and the eye adapting: slow into the dark, a bright flare on the way out.
    const enclosed = this.enclosed(cams[0].eye);
    this.cave += (enclosed - this.cave) * (1 - Math.exp(-dt / 0.35));
    const base = glideLighting(c.def.light).exposure;
    const target = base * (1 + 0.35 * this.cave);
    this.exposure += (target - this.exposure) * (1 - Math.exp(-dt / (target > this.exposure ? 0.9 : 0.7)));
    const eyes = cams.map((q) => q.eye);
    for (const f of flyers) {
      const p = pos.get(f.id);
      if (!p) continue;
      if (f.respawn <= 0) this.gliderModel(f, p, now);
      this.gliderFx(f, p, now, eyes);
      if (!f.bot) this.tags.push({ id: f.id, name: f.name, team: 0, x: p.x, y: p.y + 1.6, z: p.z });
    }
    this.pickupModels(c, now);
    if (g && g.phase !== "lobby") {
      const top = [...flyers].sort((a, b) => a.place - b.place).slice(0, 3);
      this.ledBoard(c, g.phase === "countdown" ? "GET READY" : top.map((f) => `${f.place} ${f.name.toUpperCase().replace(/[^A-Z0-9 ]/g, "").slice(0, 6)}`).join("  "));
    } else this.ledBoard(c, "SKY GLIDE");
    // Time trial ghost: the best run, glowing.
    if (this.ghost && g?.mode === "trial" && g.phase === "race") {
      const tt = (now - this.ghostStart) / 1000;
      const q = this.ghost;
      for (let i = 0; i + 7 < q.length; i += 7)
        if (q[i + 7] >= tt) {
          const k = clamp((tt - q[i]) / (q[i + 7] - q[i] || 1), 0, 1);
          const keep = this.vertices;
          this.vertices = this.fxv;
          const gx = lerp(q[i + 1], q[i + 8], k),
            gy = lerp(q[i + 2], q[i + 9], k),
            gz = lerp(q[i + 3], q[i + 10], k),
            gh = q[i + 4] + angle(q[i + 11] - q[i + 4]) * k;
          this.mat = [0, 1, 0, 0];
          const rx = -Math.sin(gh),
            rz = Math.cos(gh);
          this.box(gx, gy, gz, 1.2, 0.5, 1.2, [0.5, 0.8, 1]);
          for (const sd of [-1, 1]) this.box(gx + rx * sd * 1.4, gy + 0.2, gz + rz * sd * 1.4, 0.8, 0.12, 1.6, [0.5, 0.8, 1], 0, 0, gh);
          this.vertices = keep;
          break;
        }
    }
    this.worldFx(c, eyes, now);
    this.material(0.15);
    const light = this.lighting();
    const dyn = new Float32Array(this.vertices);
    const fx = new Float32Array(this.fxv);
    const seen = new Set<string>();
    const far = light.fogFar + 40;
    views.forEach((id, idx) => {
      let vx = 0,
        vy = 0,
        vw = w,
        vh = h;
      if (n === 2) {
        vw = Math.floor(w / 2) - 1;
        vx = idx ? w - vw : 0;
      } else if (n >= 3) {
        vw = Math.floor(w / 2) - 1;
        vh = Math.floor(h / 2) - 1;
        vx = idx % 2 ? w - vw : 0;
        vy = idx < 2 ? h - vh : 0;
      }
      const cam = cams[idx];
      const vp = glideCamera(vw / Math.max(1, vh), cam.eye, cam.target, cam.fov, far, cam.roll ?? 0);
      const cw = canvas.clientWidth,
        ch = canvas.clientHeight;
      const ox = (vx / w) * cw,
        oy = ch - ((vy + vh) / h) * ch;
      this.placeTagsIn(vp, ox, oy, (vw / w) * cw, (vh / h) * ch, idx, seen, id);
      rects.push({ id, x: ox, y: oy, w: (vw / w) * cw, h: (vh / h) * ch });
      draws.push({ rect: [vx, vy, vw, vh], vp, eye: cam.eye, dynamic: dyn, fx, decals: this.decals });
    });
    const focus = leader && pos.get(leader.id);
    const mine = views[0] && flyers.find((f) => f.id === views[0]);
    const fp = (mine && pos.get(mine.id)) || focus;
    this.gl.lightFocus = fp ? [fp.x, fp.y, fp.z] : [cams[0].eye[0], cams[0].eye[1], cams[0].eye[2]];
    this.view = { eye: cams[0].eye, target: cams[0].target, fov: cams[0].fov, shift: 0 };
    const speed = speedN ? speedSum / speedN : 0;
    const fast = clamp((speed - 30) / 18, 0, 1);
    if (gfx) gfx.frame.blur = g ? fast * 0.5 * (n > 1 ? 0.6 : 1) : 0;
    const post: Post = { rgbSplit: 0, speedLines: g && boosting ? 0.55 : 0, flash: 0, vignette: 0.32 + fast * 0.12 + this.cave * 0.12, focus: [0.5, 0.5] };
    if (gfx) {
      gfx.draws = 0;
      gfx.vertsDrawn = 0;
    }
    this.gl.frame(w, h, light, draws, post, now / 1000);
    for (const [key, el] of this.tagEls) if (!seen.has(key)) el.style.display = "none";
    this.tags = [];
    this.onViews(g ? rects : []);
    this.windSound(speed, !!g && (g.phase === "race" || g.phase === "countdown") && !g.paused, cams[0].eye);
    if (this.showStats) this.drawStats();
  };
  /** Frame-time summary over the last few seconds (ms): average, 95th percentile, worst, fps. */
  frameStats() {
    const t = this.frameTimes.slice(-300);
    if (!t.length) return { fps: 0, avg: 0, p95: 0, max: 0, n: 0 };
    const s = [...t].sort((a, b) => a - b);
    const avg = t.reduce((a, b) => a + b, 0) / t.length;
    return { fps: 1000 / avg, avg, p95: s[Math.floor(s.length * 0.95)], max: s[s.length - 1], n: t.length };
  }
  drawStats() {
    if (!this.statsEl) {
      this.statsEl = document.createElement("div");
      this.statsEl.className = "gfps";
      document.body.appendChild(this.statsEl);
    }
    const s = this.frameStats();
    const r = this.gl;
    this.statsEl.textContent = `${s.fps.toFixed(0)} fps · ${s.avg.toFixed(1)} ms (p95 ${s.p95.toFixed(1)}, max ${s.max.toFixed(0)}) · ${r.pref === "auto" ? "Auto/" : ""}${r.quality} · ${this.gfx?.draws ?? 0} draws · ${((this.gfx?.vertsDrawn ?? 0) / 1000).toFixed(0)}k verts · chunks ${this.built}${this.done ? "" : "…"} · buffer ${this.delay.toFixed(0)} ms`;
  }
  /** Name tags inside one view rectangle (CSS pixels, origin top-left). */
  placeTagsIn(vp: V, ox: number, oy: number, cw: number, ch: number, pass: number, seen: Set<string>, own: string) {
    for (const t of this.tags) {
      if (t.id === own) continue;
      const cx = vp[0] * t.x + vp[4] * t.y + vp[8] * t.z + vp[12],
        cy = vp[1] * t.x + vp[5] * t.y + vp[9] * t.z + vp[13],
        cw4 = vp[3] * t.x + vp[7] * t.y + vp[11] * t.z + vp[15];
      if (cw4 <= 0.5 || cw4 > 90) continue;
      const sx = ox + ((cx / cw4 + 1) / 2) * cw,
        sy = oy + ((1 - cy / cw4) / 2) * ch;
      if (sx < ox || sx > ox + cw || sy < oy || sy > oy + ch) continue;
      const key = t.id + "@" + pass;
      let el = this.tagEls.get(key);
      if (!el) {
        el = document.createElement("div");
        this.tagLayer.appendChild(el);
        this.tagEls.set(key, el);
      }
      if (el.textContent !== t.name) el.textContent = t.name;
      if (el.className !== "nametag team0") el.className = "nametag team0";
      const scale = Math.max(0.55, Math.min(1, 14 / cw4));
      el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%) scale(${scale.toFixed(2)})`;
      el.style.display = "";
      seen.add(key);
    }
  }
}
/** Ground under a point (for tests and the minimap): the top solid cell's height, or 0. */
export function groundUnder(c: Course, x: number, z: number) {
  const ix = Math.floor((x - OX) / B),
    iz = Math.floor((z - OZ) / B);
  for (let iy = 71; iy >= 0; iy--) if (BLOCKS[blockAt(c.world, ix, iy, iz)].solid) return (iy + 1) * B;
  return 0;
}

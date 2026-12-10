/**
 * Sportle Sky Glide's 3D view, on the shared renderer (reuses the pickleball Scene: lighting,
 * shadows, bloom, the capsule characters, sounds). The block world comes from src/shared/glide.ts
 * and is meshed here into chunks of 32 × 32 columns: only faces that touch air, merged into big
 * quads (greedy meshing), one buffer and one draw per chunk, culled per view and by distance.
 * Every glider position comes from the server's snapshots; the screen only interpolates and adds
 * effects (cube trails, wind streaks, updraft particles, ring bursts).
 *
 * Split screen: one view per local flyer (2 = side by side, 3–4 = quadrants); more flyers, or the
 * shared layout, use one view following the leader.
 */
import { GLYPHS, Scene, camera, palette } from "./scene.ts";
import type { Lighting, Post, ViewDraw } from "./renderer.ts";
import {
  AIR,
  B,
  BLOCKS,
  NX,
  NY,
  NZ,
  OX,
  OZ,
  SIGN_AT,
  WINGS,
  blockAt,
  cellIndex,
  clearReach,
  course,
  pointAt,
} from "../shared/glide.ts";
import type { Course, CourseId, Flyer, Glide, LightId } from "../shared/glide.ts";
import { clamp } from "../shared/types.ts";

type V = number[];
type V3 = [number, number, number];
export type GlideView = "chase" | "close" | "broadcast";
export const GLIDE_VIEW_LABELS: Record<GlideView, string> = { chase: "Chase", close: "Close", broadcast: "TV broadcast" };
export type Cam = { eye: number[]; target: number[]; fov: number };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const lin = (c: V): V3 => [c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2];
const unit = (x: number, y: number, z: number): V3 => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};
export const wingColor = (f: Pick<Flyer, "color">): V => (WINGS[f.color] ?? WINGS[0]).slice();
/** Sky, sun and fog for each course. */
export function glideLighting(id: LightId): Lighting {
  if (id === "night")
    return { sky: lin([0.06, 0.08, 0.18]), fogNear: 70, fogFar: 330, sunDir: unit(-0.3, -0.8, 0.45), sunColor: [0.42, 0.5, 0.75], skyAmb: [0.07, 0.08, 0.15], groundAmb: [0.03, 0.025, 0.04], spots: [], exposure: 1.3, bloom: 0.22 };
  if (id === "dusk")
    return { sky: lin([0.66, 0.5, 0.8]), fogNear: 90, fogFar: 380, sunDir: unit(0.6, -0.5, 0.42), sunColor: [1.9, 1.3, 1.0], skyAmb: lin([0.66, 0.5, 0.8]).map((v) => v * 0.7 + 0.06) as V3, groundAmb: [0.08, 0.05, 0.09], spots: [], exposure: 1.08, bloom: 0.14 };
  if (id === "golden")
    return { sky: lin([0.78, 0.8, 0.96]), fogNear: 120, fogFar: 430, sunDir: unit(0.7, -0.5, 0.3), sunColor: [2.2, 1.75, 1.3], skyAmb: lin([0.78, 0.8, 0.96]).map((v) => v * 0.65 + 0.06) as V3, groundAmb: [0.12, 0.08, 0.07], spots: [], exposure: 1.05, bloom: 0.12 };
  if (id === "desert")
    return { sky: lin([0.96, 0.8, 0.6]), fogNear: 110, fogFar: 420, sunDir: unit(0.32, -0.82, 0.48), sunColor: [2.2, 1.9, 1.5], skyAmb: lin([0.96, 0.8, 0.6]).map((v) => v * 0.6 + 0.05) as V3, groundAmb: [0.14, 0.08, 0.05], spots: [], exposure: 1.0, bloom: 0.06 };
  return { sky: lin([0.55, 0.78, 1.0]), fogNear: 120, fogFar: 430, sunDir: unit(-0.42, -0.84, -0.34), sunColor: [2.1, 2.0, 1.8], skyAmb: lin([0.55, 0.78, 1.0]).map((v) => v * 0.75 + 0.06) as V3, groundAmb: [0.11, 0.1, 0.08], spots: [], exposure: 1.0, bloom: 0.08 };
}
/** Which views the TV draws: one shared view in the lobby or with no local flyers, else one per flyer (≤ 4). */
export function viewIds(local: string[], shared: boolean, phase: string | null) {
  if (shared || !local.length || !phase || phase === "lobby") return ["shared"];
  const v = local.slice(0, 4);
  if (v.length === 3) v.push("shared");
  return v;
}

// ——————————————————————————— Meshing ———————————————————————————
export const CHUNK = 32;
/**
 * Greedy-mesh one chunk of the world (CHUNK × CHUNK columns, full height): faces between a block
 * and air only, merged into the largest same-block rectangles. Returns floats (renderer STRIDE)
 * and the chunk's bounds, or null if it has no faces. Exported for tests.
 */
export function meshChunk(world: Course["world"], cx: number, cz: number) {
  const out: number[] = [];
  const x0 = cx * CHUNK,
    z0 = cz * CHUNK;
  const lo: V3 = [Infinity, Infinity, Infinity],
    hi: V3 = [-Infinity, -Infinity, -Infinity];
  const at = (x: number, y: number, z: number) => {
    if (y < 0) return 1;
    if (x < 0 || z < 0 || x >= NX || z >= NZ || y >= NY) return AIR;
    return world.cells[cellIndex(x, y, z)];
  };
  // Dimensions per axis: [x, y, z] extents of this chunk.
  const size = [CHUNK, NY, CHUNK],
    base = [x0, 0, z0];
  const mask = new Int16Array(CHUNK * NY);
  for (let axis = 0; axis < 3; axis++) {
    const u = axis === 0 ? 2 : 0,
      v = axis === 1 ? 2 : 1;
    const nu = size[u],
      nv = size[v];
    for (const sg of [1, -1]) {
      const n: V3 = [0, 0, 0];
      n[axis] = sg;
      for (let d = 0; d < size[axis]; d++) {
        // Mask of visible faces on this slice.
        let any = false;
        for (let j = 0; j < nv; j++)
          for (let i = 0; i < nu; i++) {
            const c = [0, 0, 0];
            c[axis] = base[axis] + d;
            c[u] = base[u] + i;
            c[v] = base[v] + j;
            const b = at(c[0], c[1], c[2]);
            let m = 0;
            if (b !== AIR) {
              c[axis] += sg;
              if (at(c[0], c[1], c[2]) === AIR) m = b;
            }
            mask[j * nu + i] = m;
            if (m) any = true;
          }
        if (!any) continue;
        // Greedy rectangles.
        for (let j = 0; j < nv; j++)
          for (let i = 0; i < nu; ) {
            const m = mask[j * nu + i];
            if (!m) {
              i++;
              continue;
            }
            let w = 1;
            while (i + w < nu && mask[j * nu + i + w] === m) w++;
            let h = 1;
            grow: while (j + h < nv) {
              for (let k = 0; k < w; k++) if (mask[(j + h) * nu + i + k] !== m) break grow;
              h++;
            }
            for (let hh = 0; hh < h; hh++) for (let k = 0; k < w; k++) mask[(j + hh) * nu + i + k] = 0;
            quad(out, axis, u, v, sg, base[axis] + d + (sg > 0 ? 1 : 0), base[u] + i, base[v] + j, w, h, m, n, lo, hi);
            i += w;
          }
      }
    }
  }
  if (!out.length) return null;
  return { data: new Float32Array(out), min: lo, max: hi };
}
function quad(out: number[], axis: number, u: number, v: number, sg: number, plane: number, i: number, j: number, w: number, h: number, block: number, n: V3, lo: V3, hi: V3) {
  const bl = BLOCKS[block];
  const corner = (a: number, b: number) => {
    const c = [0, 0, 0];
    c[axis] = plane;
    c[u] = a;
    c[v] = b;
    const p: V3 = [OX + c[0] * B, c[1] * B, OZ + c[2] * B];
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], p[k]);
      hi[k] = Math.max(hi[k], p[k]);
    }
    return p;
  };
  const p00 = corner(i, j),
    p10 = corner(i + w, j),
    p11 = corner(i + w, j + h),
    p01 = corner(i, j + h);
  const col = bl.color;
  const push = (p: V3) => out.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], bl.spec, bl.emit, 0, 3);
  void sg;
  push(p00);
  push(p10);
  push(p11);
  push(p00);
  push(p11);
  push(p01);
}

// ——————————————————————————— Scene ———————————————————————————
export class GlideScene extends Scene {
  courseId: CourseId = "islands";
  glide: Glide | null = null;
  snaps: { g: Glide; at: number }[] = [];
  viewMode2: GlideView = "chase";
  /** Ids of this screen's flyers (one view each), or [] for the shared leader view. */
  local: string[] = [];
  shared = false;
  cams = new Map<string, Cam>();
  camAt = new Map<string, number>();
  shown = new Map<string, { x: number; y: number; z: number; h: number; p: number; b: number }>();
  trails = new Map<string, { x: number; y: number; z: number; at: number }[]>();
  /** Chunks still to mesh for the current course (built a few per frame). */
  pending: [number, number][] = [];
  built = 0;
  /** Time-trial ghost: samples (t, x, y, z, h, p, b) of the best run. */
  ghost: number[] | null = null;
  ghostStart = 0;
  bursts: { x: number; y: number; z: number; at: number; col: V }[] = [];
  lastRings = new Map<string, number>();
  lastBoostT = new Map<string, number>();
  lastCrash = new Map<string, number>();
  lastCps = new Map<string, number>();
  wind: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
  onViews: (rects: { id: string; x: number; y: number; w: number; h: number }[]) => void = () => {};
  setCourse(id: CourseId) {
    if (id === this.courseId && this.pending.length + this.built > 0) return;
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
    const c = course(this.courseId);
    this.pending = [];
    this.built = 0;
    for (let z = 0; z < NZ / CHUNK; z++) for (let x = 0; x < NX / CHUNK; x++) this.pending.push([x, z]);
    // Rings as their own little chunks (static, culled like the world).
    for (const r of c.rings) this.ringMesh(r);
    this.cams.clear();
    this.mat = [0.15, 0, 0, 0];
  }
  /** Mesh up to `n` pending chunks, nearest to `near` first. */
  meshSome(near: number[], n: number) {
    if (!this.pending.length) return;
    const c = course(this.courseId);
    const d = (q: [number, number]) => (OX + (q[0] + 0.5) * CHUNK * B - near[0]) ** 2 + (OZ + (q[1] + 0.5) * CHUNK * B - near[2]) ** 2;
    this.pending.sort((a, b) => d(a) - d(b));
    for (let k = 0; k < n && this.pending.length; k++) {
      const [x, z] = this.pending.shift()!;
      const m = meshChunk(c.world, x, z);
      if (m) this.gl.addChunk(m.data, m.min, m.max);
      this.built++;
    }
  }
  get ready() {
    return !this.pending.length;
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
    const seg = r.kind === "check" ? 28 : 16;
    const size = r.kind === "check" ? 1.5 : r.kind === "boost" ? 1.1 : 0.85;
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      const x = r.x + (ax * Math.cos(a) + bx * Math.sin(a)) * r.r,
        y = r.y + by * Math.sin(a) * r.r,
        z = r.z + (az * Math.cos(a) + bz * Math.sin(a)) * r.r;
      const col = r.kind === "gold" ? palette.gold : r.kind === "boost" ? palette.blue : k % 2 ? palette.white : palette.orange;
      this.material(0.5, r.kind === "gold" ? 0.9 : r.kind === "boost" ? 1.6 : 1.0, 0, 0);
      this.box(x, y, z, size, size, size, col);
    }
    const data = new Float32Array(this.vertices);
    const R = r.r + 2;
    this.gl.addChunk(data, [r.x - R, r.y - R, r.z - R], [r.x + R, r.y + R, r.z + R]);
    this.vertices = keep;
  }
  lighting(): Lighting {
    const c = course(this.courseId ?? "islands");
    const l = glideLighting(c.def.light);
    const q = this.gl.quality;
    const k = q === "high" ? 1 : q === "medium" ? 0.85 : 0.7;
    this.gl.chunkRange = l.fogFar * k + 30;
    return { ...l, fogNear: l.fogNear * k, fogFar: l.fogFar * k };
  }
  update(s: Glide | any) {
    const g = s as Glide;
    const now = performance.now();
    this.snaps.push({ g, at: now });
    if (this.snaps.length > 4) this.snaps.shift();
    if (g.course !== this.courseId || (!this.built && !this.pending.length)) this.setCourse(g.course);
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
  /** Soft wind that rises with the speed of this screen's gliders. */
  windSound(speed: number, on: boolean) {
    if (this.muted || !this.audio) {
      if (this.wind) this.wind.gain.gain.value = 0;
      return;
    }
    const a = this.audio;
    if (!this.wind) {
      const len = a.sampleRate * 2;
      const buf = a.createBuffer(1, len, a.sampleRate);
      const d = buf.getChannelData(0);
      let p = 0;
      for (let i = 0; i < len; i++) {
        p = p * 0.96 + (Math.random() * 2 - 1) * 0.2;
        d[i] = p;
      }
      const src = a.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = a.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = 0.7;
      const gain = a.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.sfxOut());
      src.start();
      this.wind = { src, gain, filter };
    }
    const t = a.currentTime;
    this.wind.filter.frequency.setTargetAtTime(300 + speed * 28, t, 0.2);
    this.wind.gain.gain.setTargetAtTime(on ? clamp(0.05 + (speed - 14) * 0.006, 0.03, 0.26) : 0, t, 0.25);
  }
  /** Interpolated flyers: extrapolate a little from the latest snapshot along each one's flight. */
  positions(now: number) {
    const last = this.snaps[this.snaps.length - 1];
    const out = new Map<string, { x: number; y: number; z: number; h: number; p: number; b: number }>();
    if (!last) return out;
    const ahead = Math.min(0.1, (now - last.at) / 1000);
    const flying = last.g.phase === "race" || last.g.phase === "results";
    for (const f of last.g.flyers) {
      if (f.waiting) continue;
      const moving = flying && !last.g.paused && f.respawn <= 0;
      const cp = Math.cos(f.p);
      const goal = {
        x: f.x + (moving ? Math.cos(f.h) * cp * f.v * ahead : 0),
        y: f.y + (moving ? (Math.sin(f.p) * f.v + f.lift) * ahead : 0),
        z: f.z + (moving ? Math.sin(f.h) * cp * f.v * ahead : 0),
        h: f.h,
        p: f.p,
        b: f.b,
      };
      const prev = this.shown.get(f.id);
      let p = goal;
      if (prev && Math.hypot(prev.x - goal.x, prev.y - goal.y, prev.z - goal.z) < 8) {
        const k = 0.45;
        p = { x: lerp(prev.x, goal.x, k), y: lerp(prev.y, goal.y, k), z: lerp(prev.z, goal.z, k), h: prev.h + angle(goal.h - prev.h) * k, p: lerp(prev.p, goal.p, k), b: lerp(prev.b, goal.b, k) };
      }
      this.shown.set(f.id, p);
      out.set(f.id, p);
    }
    return out;
  }
  /** A glider: the Sportle capsule character lying flat with blocky wings, built at the origin then placed. */
  gliderModel(f: Pick<Flyer, "id" | "bot" | "outfit" | "gear" | "color" | "roll" | "tumble" | "finished">, pos: { x: number; y: number; z: number; h: number; p: number; b: number }, now: number) {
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
    // Blocky wings: three blocks a side with a little dihedral, darker tips, and a tail fin.
    const tip: V = wing.map((c) => c * 0.6);
    this.material(0.5, 0.05);
    this.box(0.2, 0.32, 0, 0.6, 0.14, 0.6, [0.12, 0.12, 0.16]);
    for (const side of [-1, 1])
      for (let k = 0; k < 3; k++) {
        const zz = side * (0.55 + k * 0.62);
        this.box(0.25 - k * 0.08, 0.32 + k * 0.06, zz, 0.72 - k * 0.12, 0.1, 0.62, k === 2 ? tip : wing);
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
  /** Glow (additive): cube trails from the wing tips, boost flames, crash poofs. */
  gliderFx(f: Flyer, pos: { x: number; y: number; z: number; h: number; p: number; b: number }, now: number) {
    const keep = this.vertices;
    this.vertices = this.fxv;
    const trail = this.trails.get(f.id) ?? [];
    const last = trail[trail.length - 1];
    if (!last || now - last.at > 45) trail.push({ x: pos.x, y: pos.y, z: pos.z, at: now });
    while (trail.length && now - trail[0].at > 900) trail.shift();
    this.trails.set(f.id, trail);
    const col = wingColor(f);
    const rx = -Math.sin(pos.h),
      rz = Math.cos(pos.h);
    trail.forEach((t, i) => {
      const age = (now - t.at) / 900;
      const s = 0.22 * (1 - age);
      this.mat = [0, 1.4 * (1 - age), 0, 0];
      for (const side of [-1, 1]) {
        const o = side * 2.1 * Math.cos(pos.b);
        this.box(t.x + rx * o, t.y + 0.3 - age * 0.6, t.z + rz * o, s, s, s, f.boostT > 0 ? palette.blue : col, i, i * 0.7, 0);
      }
    });
    if (f.boostT > 0) {
      this.mat = [0, 2.4, 0, 0];
      const c = Math.cos(pos.h),
        s = Math.sin(pos.h);
      for (let k = 0; k < 4; k++) {
        const d = 1.2 + k * 0.45 + Math.sin(now / 30 + k) * 0.1;
        this.box(pos.x - c * d, pos.y + 0.2, pos.z - s * d, 0.4 - k * 0.07, 0.4 - k * 0.07, 0.4 - k * 0.07, k ? palette.orange : [1, 0.9, 0.6], 0, now / 200 + k, 0);
      }
    }
    if (f.respawn > 0) {
      this.mat = [0, 1.2, 0, 0];
      const k = 1.5 - f.respawn;
      for (let i = 0; i < 10; i++) {
        const a = i * 2.4;
        this.box(pos.x + Math.cos(a) * k * 3, pos.y + Math.sin(i * 1.3) * k * 2, pos.z + Math.sin(a) * k * 3, 0.4, 0.4, 0.4, palette.white);
      }
    }
    this.vertices = keep;
    this.material(0.15);
  }
  /** Updraft columns: glowing cubes rising (only near a camera). */
  updraftFx(c: Course, eyes: number[][], now: number) {
    const keep = this.vertices;
    this.vertices = this.fxv;
    for (const u of c.updrafts) {
      if (!eyes.some((e) => (e[0] - u.x) ** 2 + (e[2] - u.z) ** 2 < 260 * 260)) continue;
      for (let k = 0; k < 36; k++) {
        const a = k * 2.399,
          rr = u.r * (0.25 + ((k * 37) % 10) / 13);
        const span = u.y1 - u.y0;
        const y = u.y0 + ((now / 1000) * (6 + (k % 5)) + k * 9.7) % span;
        const fade = Math.sin((Math.PI * (y - u.y0)) / span);
        this.mat = [0, 1.2 * fade, 0, 0];
        this.box(u.x + Math.cos(a + now / 2500) * rr, y, u.z + Math.sin(a + now / 2500) * rr, 0.45, 0.45, 0.45, [1, 0.62, 0.25], 0, 0, a);
      }
    }
    // Ring bursts: little cubes flying out of a ring someone went through.
    this.bursts = this.bursts.filter((b) => now - b.at < 600);
    for (const b of this.bursts) {
      const k = (now - b.at) / 600;
      this.mat = [0, 1.6 * (1 - k), 0, 0];
      for (let i = 0; i < 12; i++) {
        const a = i * 0.52;
        this.box(b.x + Math.cos(a) * k * 6, b.y + Math.sin(a) * k * 6, b.z + Math.sin(a * 1.7) * k * 3, 0.35, 0.35, 0.35, b.col);
      }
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
  /** Camera for one view: chase, close or broadcast; the shared view follows the leader. */
  camFor(key: string, f: Flyer | undefined, pos: { x: number; y: number; z: number; h: number; p: number; b: number } | undefined, c: Course, now: number, dt: number): Cam {
    const g = this.glide;
    let goal: Cam;
    if (!g || !f || !pos || g.phase === "lobby") {
      // Menu and lobby: a slow drift past the start and the floating SPORTLE sign.
      const s = -70 + ((now / 1000) * 4) % 60;
      const e = pointAt(c.line, s, -12 + Math.sin(now / 5000) * 6, 9);
      const t = pointAt(c.line, SIGN_AT, 0, 10);
      goal = { eye: [e.x, e.y, e.z], target: [t.x, t.y, t.z], fov: 58 };
      this.cams.set(key, goal);
      return goal;
    }
    const mode = key === "shared" && this.viewMode2 === "close" ? "chase" : this.viewMode2;
    const cp = Math.cos(pos.p),
      fx = Math.cos(pos.h) * cp,
      fz = Math.sin(pos.h) * cp,
      fy = Math.sin(pos.p);
    const rx = -Math.sin(pos.h),
      rz = Math.cos(pos.h);
    if (mode === "close") {
      goal = { eye: [pos.x - fx * 2.8, pos.y + 1.1 - fy * 2.8, pos.z - fz * 2.8], target: [pos.x + fx * 20, pos.y + fy * 20 + 0.4, pos.z + fz * 20], fov: 76 + clamp(f.v - 24, 0, 24) * 0.4 };
    } else if (mode === "broadcast") {
      const step = 110;
      const at = Math.round(f.s / step) * step;
      const side = Math.floor(at / step) % 2 ? 1 : -1;
      const post = pointAt(c.line, at + 30, side * 30, 14);
      goal = { eye: [post.x, post.y, post.z], target: [pos.x, pos.y, pos.z], fov: 42 };
    } else {
      // Behind and above, pulled back with speed, leaning into turns.
      const far = (key === "shared" ? 1.4 : 1) * (8 + clamp(f.v - 20, 0, 30) * 0.12);
      const lean = pos.b;
      goal = {
        eye: [pos.x - fx * far - rx * lean * 2, pos.y + 2.6 - fy * far * 0.6, pos.z - fz * far - rz * lean * 2],
        target: [pos.x + fx * 10 + rx * lean * 4, pos.y + fy * 10 + 0.8, pos.z + fz * 10 + rz * lean * 4],
        fov: 62 + clamp(f.v - 22, 0, 26) * 0.45,
      };
    }
    const prev = this.cams.get(key);
    const idle = now - (this.camAt.get(key) ?? -1e9);
    this.camAt.set(key, now);
    if (prev && idle < 300 && Math.hypot(prev.eye[0] - goal.eye[0], prev.eye[1] - goal.eye[1], prev.eye[2] - goal.eye[2]) < 50) {
      const e = 1 - Math.exp(-dt * (mode === "close" ? 18 : mode === "broadcast" ? 3 : 6));
      goal = {
        eye: mode === "broadcast" ? goal.eye : prev.eye.map((v, i) => lerp(v, goal.eye[i], e)),
        target: prev.target.map((v, i) => lerp(v, goal.target[i], Math.min(1, e * 1.6))),
        fov: lerp(prev.fov, goal.fov, e),
      };
    }
    // Never inside a block: pull the camera in toward the glider until the way is clear.
    if (mode !== "broadcast") {
      const from = [pos.x, pos.y + 0.8, pos.z];
      const k = clearReach(c.world, from, goal.eye);
      if (k < 1) goal = { ...goal, eye: goal.eye.map((v, i) => from[i] + (v - from[i]) * Math.max(0.12, k)) };
    }
    this.cams.set(key, goal);
    return goal;
  }
  lastFrame2 = 0;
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
    const dt = Math.min(0.1, (now - this.lastFrame2) / 1000 || 0.016);
    this.lastFrame2 = now;
    const c = course(this.courseId ?? "islands");
    const g = this.glide;
    this.vertices = [];
    this.fxv = [];
    this.decals = [];
    let pos = this.positions(now);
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
    // Cameras first (chunk meshing starts near them).
    const n = views.length;
    const cams: Cam[] = [];
    const rects: { id: string; x: number; y: number; w: number; h: number }[] = [];
    const draws: ViewDraw[] = [];
    let speedSum = 0,
      speedN = 0;
    views.forEach((id) => {
      const follow = id === "shared" || id === "demo" ? leader : flyers.find((f) => f.id === id);
      const fp = follow ? pos.get(follow.id) : undefined;
      if (follow && fp) {
        speedSum += follow.v;
        speedN++;
      }
      cams.push(this.camFor(id, follow, fp, c, now, dt));
    });
    if (!this.built && !this.pending.length) this.build();
    this.meshSome(cams[0]?.eye ?? [0, 0, 0], this.built < 8 ? 8 : 4);
    for (const f of flyers) {
      const p = pos.get(f.id);
      if (!p) continue;
      if (f.respawn <= 0) this.gliderModel(f, p, now);
      this.gliderFx(f, p, now);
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
    this.updraftFx(c, cams.map((q) => q.eye), now);
    // The next checkpoint of each view's flyer pulses (a glowing ring inside the ring).
    this.material(0.15);
    const light = this.lighting();
    const dyn = new Float32Array(this.vertices);
    const fx = new Float32Array(this.fxv);
    const seen = new Set<string>();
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
      const vp = camera(vw / Math.max(1, vh), cam.eye, cam.target, cam.fov, 0);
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
    const post: Post = { rgbSplit: 0, speedLines: g ? clamp((speed - 30) / 16, 0, 1) * 0.8 : 0, flash: 0, vignette: 0.3 + clamp((speed - 30) / 16, 0, 1) * 0.2, focus: [0.5, 0.5] };
    this.gl.frame(w, h, light, draws, post, now / 1000);
    for (const [key, el] of this.tagEls) if (!seen.has(key)) el.style.display = "none";
    this.tags = [];
    this.onViews(g ? rects : []);
    this.windSound(speed, !!g && (g.phase === "race" || g.phase === "countdown") && !g.paused);
  };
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
  for (let iy = NY - 1; iy >= 0; iy--) if (BLOCKS[blockAt(c.world, ix, iy, iz)].solid) return (iy + 1) * B;
  return 0;
}

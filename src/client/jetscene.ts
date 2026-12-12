/**
 * Sky Aces' 3D view on the shared renderer. The world, jets, ships, sky, ocean, clouds, smoke and
 * fire are drawn by Sky Aces' own passes (jetgfx.ts) through the renderer's opt-in hooks; pilots
 * and parachutes reuse the Sportle capsule character from the shared Scene.
 *
 * Every position comes from the server's snapshots: interpolated on the server's clock with a
 * small jitter buffer, extrapolated briefly when one is late. Gun rounds are not in the snapshot:
 * the screen draws cosmetic tracers from each jet's "firing" flag (hits are decided on the server).
 *
 * Cameras: chase, cockpit (with a HUD), look-at-target (held), missile cam, and a cinematic
 * spectator; the camera never goes inside terrain. Split screen: one view per local pilot
 * (2 = side by side, 3–4 = quadrants).
 */
import { Scene } from "./scene.ts";
import type { Post, ViewDraw } from "./renderer.ts";
import { ACCENT, FACTIONS, TEAM_COLORS, groundAt, mapDef, rng, terrain, MAPS, inObstacle } from "../shared/jets.ts";
import type { Aces, Jet, MapId, MissileView, TimeId } from "../shared/jets.ts";
import { AIRFRAMES } from "../shared/aircraft.ts";
import type { JetType } from "../shared/aircraft.ts";
import { clamp } from "../shared/types.ts";
import { JetGfx, PART_STRIDE, jetLighting, modelMatrix } from "./jetgfx.ts";
import type { BodyDraw } from "./jetgfx.ts";
import { LAYOUT } from "./aircraftmesh.ts";

type V3 = [number, number, number];
type Pose = { x: number; y: number; z: number; h: number; p: number; b: number };
export type JetView = "chase" | "cockpit" | "missile" | "cinematic";
export const JET_VIEW_LABELS: Record<JetView, string> = { chase: "Chase", cockpit: "First person", missile: "Missile cam", cinematic: "Cinematic" };
export type Cam = { eye: V3; target: V3; up: V3; fov: number; near: number };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Jet axes in the world: forward, up and right (same frame as the meshes). */
export function axes(p: Pick<Pose, "h" | "p" | "b">) {
  const m = modelMatrix(0, 0, 0, p.h, p.p, p.b);
  return { f: [m[0], m[1], m[2]] as V3, u: [m[4], m[5], m[6]] as V3, r: [m[8], m[9], m[10]] as V3 };
}
/** Faction paint (or team colours in Team Dogfight). */
export function paintOf(j: Pick<Jet, "color" | "team">, teams: boolean): { body: V3; dark: V3 } {
  if (teams) {
    const t = TEAM_COLORS[j.team % 2];
    return { body: [t[0] * 0.75, t[1] * 0.75, t[2] * 0.75], dark: [t[0] * 0.38, t[1] * 0.38, t[2] * 0.38] };
  }
  const f = FACTIONS[j.color % FACTIONS.length] ?? FACTIONS[0];
  return { body: f.body.slice() as V3, dark: f.dark.slice() as V3 };
}
const lin = (c: readonly number[]): V3 => [c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2];
/** Are two jets on the same side? (Solo battle royale: everyone is on their own.) */
export function friendly(a: Aces, x: Jet, y: Jet) {
  if (x.id === y.id) return true;
  if (a.mode === "royale" && a.squads === "solo") return false;
  if (a.mode === "free" || a.mode === "training") return true;
  return x.team === y.team;
}
/** View-projection with an up vector (the cockpit view rolls with the jet). */
export function camMatrix(aspect: number, c: Cam, far: number) {
  const z = norm(sub(c.eye, c.target));
  let x = cross(c.up, z);
  if (len(x) < 1e-6) x = cross([0, 1, 0], z);
  x = norm(x);
  const y = cross(z, x);
  const view = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, c.eye), -dot(y, c.eye), -dot(z, c.eye), 1];
  const f = 1 / Math.tan((c.fov * Math.PI) / 360),
    near = c.near;
  const proj = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
  const o = new Array(16).fill(0);
  for (let cc = 0; cc < 4; cc++) for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) o[cc * 4 + r] += proj[i * 4 + r] * view[cc * 4 + i];
  return { vp: o, right: x, up: y, fwd: [-z[0], -z[1], -z[2]] as V3 };
}
/** Which views this screen draws: one shared view in the lobby or with no local pilots, else one per pilot (≤ 4). */
export function viewIds(local: string[], shared: boolean, phase: string | null) {
  if (shared || !local.length || !phase || phase === "lobby") return ["shared"];
  const v = local.slice(0, 4);
  if (v.length === 3) v.push("shared");
  return v;
}

/** A particle (smoke, fire, spark, cloud-free) living on this screen only. */
type Part = { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; s0: number; s1: number; c: V3; a: number; kind: number; add: boolean; drag: number; rise: number; seed: number };
type Puff = { x: number; y: number; z: number; s: number; c: V3 };
/** Cosmetic gun tracer (the server decides hits). */
type Tracer = { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; owner: string };
export type HudView = { id: string; x: number; y: number; w: number; h: number };

export class JetScene extends Scene {
  aces: Aces | null = null;
  /** The match drawn this frame (the latest snapshot, or the preview's pretend one). */
  fa: Aces | null = null;
  mapId: MapId = "archipelago";
  timeId: TimeId = "sunset";
  snaps: { a: Aces; st: number; at: number }[] = [];
  viewMode2: JetView = "chase";
  local: string[] = [];
  shared = false;
  gfx: JetGfx | null = null;
  cams = new Map<string, Cam & { vel: V3; cut: number; subject: string }>();
  shown = new Map<string, Pose>();
  parts: Part[] = [];
  tracers: Tracer[] = [];
  trails = new Map<string, { l: V3[]; r: V3[]; at: number[] }>();
  mtrails = new Map<number, { p: V3[]; at: number[]; dead: number }>();
  clouds: Puff[] = [];
  seenBooms = new Set<number>();
  lastHurt = new Map<string, number>();
  lastLock = new Map<string, boolean>();
  lastMissiles = new Set<number>();
  shake = 0;
  flash = 0;
  offset: number | null = null;
  jitter = 8;
  delay = 30;
  frameTimes: number[] = [];
  statsEl: HTMLDivElement | null = null;
  showStats = /[?&]stats=1/.test(location.search);
  hudCanvas: HTMLCanvasElement | null = null;
  /** Look at the target while held (per local pilot id; keyboard or the phone's LOOK button). */
  onViews: (rects: HudView[]) => void = () => {};
  /** Preview only (hub card): a few jets circling, no game. */
  preview = false;
  engine: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode; osc: OscillatorNode; og: GainNode } | null = null;
  lockOsc: { osc: OscillatorNode; gain: GainNode } | null = null;
  beepAt = 0;
  gunAt = 0;
  build() {
    // The base constructor calls this before our fields exist.
    if (!this.cams) return;
    this.vertices = [];
    this.fxv = [];
    this.gl.setStatic(new Float32Array(0));
    this.gl.setStaticFx(new Float32Array(0));
    this.gl.clearChunks();
    const gfx = this.ensureGfx();
    gfx?.setMap(this.mapId, this.timeId);
    this.makeClouds();
    this.cams.clear();
  }
  ensureGfx() {
    if (!this.gfx && this.cams) {
      this.gfx = new JetGfx(this.gl);
      if (this.gfx.ok) {
        this.gl.hooks = this.gfx.hooks();
        this.gl.dropTargets();
      }
    }
    return this.gfx?.ok ? this.gfx : null;
  }
  setMap(map: MapId | string, time: TimeId = this.timeId) {
    const m = (MAPS.some((x) => x.id === map) ? map : "archipelago") as MapId;
    const changed = m !== this.mapId || time !== this.timeId || !this.gfx?.map;
    this.mapId = m;
    this.timeId = time;
    if (changed) this.build();
  }
  /** Cloud puffs for the map: seeded clusters in the cloud layer. */
  makeClouds() {
    const def = mapDef(this.mapId);
    const R = rng(def.seed + 404);
    this.clouds = [];
    const clusters = Math.round(def.cover * 70);
    for (let k = 0; k < clusters; k++) {
      const a = R() * Math.PI * 2,
        d = Math.sqrt(R()) * def.radius * 1.5;
      const cx = Math.cos(a) * d,
        cz = Math.sin(a) * d,
        cy = def.cloudBase + R() * (def.cloudTop - def.cloudBase) * 0.6;
      const n = 5 + Math.floor(R() * 8);
      const spread = 180 + R() * 260;
      for (let i = 0; i < n; i++) {
        const s = 130 + R() * 200;
        this.clouds.push({ x: cx + (R() - 0.5) * spread * 2, y: cy + R() * 120 - (i ? 0 : 40), z: cz + (R() - 0.5) * spread * 1.4, s, c: [1, 1, 1] });
      }
    }
  }
  update(s: Aces | any, serverTime?: number) {
    const a = s as Aces;
    const now = performance.now();
    const st = typeof serverTime === "number" && serverTime > 0 ? serverTime : Date.now();
    const o = now - st;
    if (this.offset === null || o < this.offset) this.offset = o;
    else this.offset += (o - this.offset) * 0.002;
    this.jitter = this.jitter * 0.95 + (o - this.offset) * 0.05;
    this.snaps.push({ a, st, at: now });
    while (this.snaps.length > 8) this.snaps.shift();
    if (a.map !== this.mapId || a.time !== this.timeId || !this.gfx?.map) this.setMap(a.map, a.time);
    this.events(a);
    this.aces = a;
    this.state = null;
  }
  mine(j: Jet) {
    return this.local.includes(j.id) || (!this.local.length && !j.bot);
  }
  /** New booms, hits, launches and locks → effects and sounds. */
  events(a: Aces) {
    for (const b of a.booms) {
      if (this.seenBooms.has(b.id)) continue;
      this.seenBooms.add(b.id);
      if (this.seenBooms.size > 400) this.seenBooms = new Set([...this.seenBooms].slice(-200));
      this.explode(b.x, b.y, b.z, b.size, b.kind);
    }
    const eye = this.cams.values().next().value?.eye;
    for (const j of a.jets) {
      const h0 = this.lastHurt.get(j.id);
      if (h0 !== undefined && j.hurt > h0 && this.mine(j)) {
        this.shake = Math.max(this.shake, 0.6);
        this.click(900, 0.8, 0.12, 0.18, "bandpass");
      }
      this.lastHurt.set(j.id, j.hurt);
      const l0 = this.lastLock.get(j.id) ?? false;
      if (j.lock.locked && !l0 && this.mine(j)) this.tone(1250, 1250, 0.12, 0.06, "square");
      this.lastLock.set(j.id, j.lock.locked);
    }
    const ids = new Set(a.missiles.map((m) => m.id));
    for (const m of a.missiles)
      if (!this.lastMissiles.has(m.id)) {
        const owner = a.jets.find((j) => j.id === m.owner);
        if (owner && this.mine(owner)) {
          this.click(420, 0.6, 0.5, 0.22, "lowpass");
          this.tone(300, 90, 0.5, 0.05, "sawtooth");
        } else if (eye) {
          const d = Math.hypot(m.x - eye[0], m.y - eye[1], m.z - eye[2]);
          if (d < 900) this.click(500, 0.6, 0.4, 0.12 * (1 - d / 900), "lowpass");
        }
      }
    this.lastMissiles = ids;
  }
  explode(x: number, y: number, z: number, size: number, kind: string) {
    const R = Math.random;
    const big = kind === "jet" ? 1 : kind === "ground" ? 0.8 : kind === "hit" ? 0.15 : 0.55;
    const q = this.gl.quality === "high" ? 1 : this.gl.quality === "medium" ? 0.7 : 0.45;
    const fire = Math.round(14 * big * q) + 2;
    for (let i = 0; i < fire; i++) {
      const d = norm([R() - 0.5, R() - 0.3, R() - 0.5]);
      const sp = (8 + R() * 22) * big + 4;
      this.parts.push({ x, y, z, vx: d[0] * sp, vy: d[1] * sp, vz: d[2] * sp, age: 0, life: 0.5 + R() * 0.6, s0: size * 0.25, s1: size * (0.7 + R() * 0.5), c: [3.2, 1.5 + R() * 0.6, 0.45], a: 1, kind: 2, add: true, drag: 2.5, rise: 3, seed: R() });
    }
    if (kind !== "hit") {
      const smoke = Math.round(12 * big * q) + 2;
      for (let i = 0; i < smoke; i++) {
        const d = norm([R() - 0.5, R() * 0.6, R() - 0.5]);
        const sp = (4 + R() * 10) * big;
        const g = 0.08 + R() * 0.1;
        this.parts.push({ x, y, z, vx: d[0] * sp, vy: d[1] * sp, vz: d[2] * sp, age: 0, life: 3 + R() * 4, s0: size * 0.3, s1: size * (1.2 + R()), c: [g, g, g * 1.05], a: 0.85, kind: 0, add: false, drag: 0.8, rise: 4, seed: R() });
      }
      const sparks = Math.round(18 * big * q);
      for (let i = 0; i < sparks; i++) {
        const d = norm([R() - 0.5, R() - 0.2, R() - 0.5]);
        const sp = 40 + R() * 80;
        this.parts.push({ x, y, z, vx: d[0] * sp, vy: d[1] * sp, vz: d[2] * sp, age: 0, life: 0.6 + R() * 0.8, s0: 1.6, s1: 0.4, c: [3, 2.0, 0.8], a: 1, kind: 2, add: true, drag: 0.6, rise: -9.8, seed: R() });
      }
    }
    if (kind === "ground" && mapDef(this.mapId).sea && y < 8) {
      // A water splash column.
      for (let i = 0; i < 10 * q; i++) this.parts.push({ x: x + (R() - 0.5) * 10, y, z: z + (R() - 0.5) * 10, vx: (R() - 0.5) * 8, vy: 25 + R() * 30, vz: (R() - 0.5) * 8, age: 0, life: 1.6 + R(), s0: 6, s1: 22, c: [0.85, 0.9, 0.95], a: 0.8, kind: 0, add: false, drag: 0.5, rise: -12, seed: R() });
    }
    // Sound and shake by distance from the first camera.
    const cam = this.cams.values().next().value;
    if (cam) {
      const d = Math.hypot(x - cam.eye[0], y - cam.eye[1], z - cam.eye[2]);
      const k = clamp(1 - d / 2500, 0, 1) * big;
      if (k > 0.02) {
        this.click(180, 0.7, 0.9 + big * 0.6, 0.45 * k, "lowpass");
        this.tone(90, 35, 0.8, 0.25 * k, "sine");
        this.shake = Math.max(this.shake, k * 1.2);
        if (d < 600) this.flash = Math.max(this.flash, 0.25 * k);
      }
    }
  }
  /** Interpolated poses of every jet (server clock minus the jitter buffer). */
  positions(now: number, dt: number) {
    const out = new Map<string, Pose>();
    const last = this.snaps[this.snaps.length - 1];
    if (!last) return out;
    const want = clamp(this.jitter * 2 + 10, 0, 80);
    this.delay += (want - this.delay) * (1 - Math.exp(-dt / 0.5));
    const T = now - (this.offset ?? 0) - this.delay;
    const live = (last.a.phase === "play" || last.a.phase === "round") && !last.a.paused;
    for (const j of last.a.jets) {
      if (j.waiting) continue;
      let A: Jet | null = null,
        B: Jet | null = null,
        ta = 0,
        tb = 0;
      for (let i = this.snaps.length - 1; i >= 0; i--) {
        const s = this.snaps[i];
        const q = s.a.jets.find((x) => x.id === j.id);
        if (!q) continue;
        if (s.st >= T) {
          B = q;
          tb = s.st;
        } else {
          A = q;
          ta = s.st;
          break;
        }
      }
      let p: Pose;
      if (A && B && tb > ta && Math.hypot(A.x - B.x, A.y - B.y, A.z - B.z) < 400) {
        const k = clamp((T - ta) / (tb - ta), 0, 1);
        p = { x: lerp(A.x, B.x, k), y: lerp(A.y, B.y, k), z: lerp(A.z, B.z, k), h: A.h + angle(B.h - A.h) * k, p: lerp(A.p, B.p, k), b: A.b + angle(B.b - A.b) * k };
      } else {
        const q = A ?? B ?? j;
        const t0 = A ? ta : B ? tb : last.st;
        const ahead = live && !q.down ? clamp((T - t0) / 1000, 0, 0.15) : 0;
        const cp = Math.cos(q.p);
        p = { x: q.x + Math.cos(q.h) * cp * q.v * ahead, y: q.y + Math.sin(q.p) * q.v * ahead, z: q.z + Math.sin(q.h) * cp * q.v * ahead, h: q.h, p: q.p, b: q.b };
      }
      out.set(j.id, p);
    }
    this.shown = out;
    return out;
  }
  /** Missiles: their latest position plus a little flight along the velocity (they're fast). */
  missilePos(m: MissileView, now: number) {
    const last = this.snaps[this.snaps.length - 1];
    const ahead = last ? clamp((now - (this.offset ?? 0) - this.delay - last.st) / 1000, -0.1, 0.12) : 0;
    return [m.x + m.vx * ahead, m.y + m.vy * ahead, m.z + m.vz * ahead] as V3;
  }
  ground(x: number, z: number) {
    return groundAt(terrain(this.mapId), x, z);
  }
  /** Keep a camera out of terrain and obstacles: pull it toward its subject. */
  clearCam(from: V3, eye: V3): V3 {
    const t = terrain(this.mapId);
    let k = 1;
    for (let i = 1; i <= 10; i++) {
      const s = i / 10;
      const p = add(from, sub(eye, from), s);
      const g = groundAt(t, p[0], p[2]) + 3;
      let blocked = p[1] < g;
      for (const o of t.obstacles) if (inObstacle(o, p[0], p[1], p[2], 3)) blocked = true;
      if (blocked) {
        k = Math.max(0.05, s - 0.12);
        break;
      }
    }
    const e = add(from, sub(eye, from), k);
    e[1] = Math.max(e[1], groundAt(t, e[0], e[2]) + 3);
    return e;
  }
  /** Camera goal for one view. */
  camFor(key: string, j: Jet | undefined, pos: Map<string, Pose>, now: number, dt: number): Cam {
    const a = this.fa;
    const def = mapDef(this.mapId);
    const prev = this.cams.get(key);
    // Lobby / no subject: a slow orbit over the carrier or the middle of the map.
    const p = j && pos.get(j.id);
    if (!a || !j || !p || a.phase === "lobby") {
      const ship = def.ships[0];
      const c: V3 = ship ? [ship.x, 40, ship.z] : [0, this.ground(0, 0) + 160, 0];
      const t = now / 1000;
      const r = ship ? 260 : 700;
      const eye: V3 = [c[0] + Math.cos(t * 0.05) * r, c[1] + (ship ? 60 : 200), c[2] + Math.sin(t * 0.05) * r];
      const goal = { eye: this.clearCam(c, eye), target: c, up: [0, 1, 0] as V3, fov: 50, near: 1 };
      this.cams.set(key, { ...goal, vel: [0, 0, 0], cut: 0, subject: "" });
      return goal;
    }
    const L = LAYOUT[j.type];
    const ax = axes(p);
    const P: V3 = [p.x, p.y, p.z];
    let mode: JetView = key === "shared" ? (this.viewMode2 === "cockpit" || this.viewMode2 === "missile" ? "chase" : this.viewMode2) : this.viewMode2;
    let subject = j.id;
    let goal: Cam;
    // Down: watch your parachute for a moment, then whoever you spectate.
    if ((j.down || j.out) && key !== "shared") {
      const chute = a.chutes.find((c) => c.id === j.id);
      const sp = j.spec && a.jets.find((x) => x.id === j.spec && !x.down);
      if (chute && (chute.t < 3.5 || !sp)) {
        const c: V3 = [chute.x, chute.y, chute.z];
        const eye: V3 = [c[0] + Math.cos(now / 4000) * 26, c[1] + 6, c[2] + Math.sin(now / 4000) * 26];
        goal = { eye: this.clearCam(c, eye), target: c, up: [0, 1, 0], fov: 55, near: 1 };
        this.cams.set(key, { ...goal, vel: [0, 0, 0], cut: 0, subject: "chute" });
        return goal;
      }
      if (sp) return this.camFor(key + ":spec", sp, pos, now, dt);
      mode = "cinematic";
    }
    if (mode === "missile") {
      const mm = [...a.missiles].reverse().find((m) => m.owner === j.id);
      if (mm) {
        const mp = this.missilePos(mm, now);
        const v = norm([mm.vx, mm.vy, mm.vz]);
        const tgt = mm.target ? pos.get(mm.target) : undefined;
        const look: V3 = tgt ? [tgt.x, tgt.y, tgt.z] : add(mp, v, 200);
        const eye = add(add(mp, v, -9), [0, 2.2, 0]);
        goal = { eye, target: look, up: [0, 1, 0], fov: 62, near: 0.5 };
        this.cams.set(key, { ...goal, vel: [0, 0, 0], cut: 0, subject: "m" + mm.id });
        return goal;
      }
      mode = "chase";
    }
    // Look at the target (held): from behind my jet toward the target.
    const tgt = j.look ? this.lookTarget(j, pos) : null;
    if (tgt && key !== "shared") {
      const to = norm(sub(tgt, P));
      const eye = add(add(P, to, -L.length * 2.6), ax.u, 6);
      goal = { eye: this.clearCam(P, eye), target: tgt, up: [0, 1, 0], fov: 58, near: 1 };
    } else if (mode === "cockpit" && key !== "shared") {
      const e = add(add(add(P, ax.f, L.eye[0]), ax.u, L.eye[1] + 0.15), ax.r, L.eye[2]);
      goal = { eye: e, target: add(e, ax.f, 100), up: ax.u, fov: 72, near: 0.3 };
      this.cams.set(key, { ...goal, vel: [0, 0, 0], cut: 0, subject });
      return goal;
    } else if (mode === "cinematic") {
      // Cuts between the action every few seconds: beside, below or ahead of a jet.
      const cut = prev?.subject === subject ? prev.cut : now;
      const shot = Math.floor(cut / 1000) % 4;
      const k = (now - cut) / 1000;
      const side = shot % 2 ? 1 : -1;
      let eye: V3;
      if (shot === 0) eye = add(add(add(P, ax.r, side * 40), ax.f, 60 - k * 18), [0, 8, 0]);
      else if (shot === 1) eye = add(add(P, ax.f, -40), [0, 18 + k, 0]);
      else if (shot === 2) eye = add(add(P, ax.r, side * 70), [0, -12, 0]);
      else eye = add(add(P, ax.f, 140 - k * 40), ax.r, side * 20);
      goal = { eye: this.clearCam(P, eye), target: add(P, ax.f, 10), up: [0, 1, 0], fov: 46, near: 1 };
      if (k > 6) this.cams.set(key, { ...goal, vel: [0, 0, 0], cut: now + 1, subject });
      else this.cams.set(key, { ...goal, vel: [0, 0, 0], cut, subject });
      return goal;
    } else {
      // Chase: behind and a little above, pulled back with speed, rolling partly with the jet.
      const far = L.length * (key === "shared" ? 3.4 : 2.3) + clamp(j.v - 120, 0, 150) * 0.05;
      const flatF = norm([ax.f[0], ax.f[1] * 0.7, ax.f[2]]);
      const eye = add(add(P, flatF, -far), [0, L.length * 0.42, 0]);
      const up = norm(add([0, 1, 0], ax.u, 0.45));
      goal = { eye, target: add(add(P, ax.f, 40), [0, 2, 0]), up, fov: 64 + clamp(j.v - 140, 0, 120) * 0.09 + (j.burner ? 4 : 0), near: 1 };
    }
    // Spring the eye toward the goal (smooth at any frame rate) unless the subject changed.
    let vel: V3 = [0, 0, 0];
    if (prev && prev.subject === subject && len(sub(prev.eye, goal.eye)) < 300) {
      const w = 9;
      const eye = prev.eye.slice() as V3;
      vel = prev.vel.slice() as V3;
      let left = dt;
      while (left > 1e-6) {
        const h = Math.min(left, 1 / 120);
        for (let i = 0; i < 3; i++) {
          // Follow the subject's own motion exactly; spring only the offset.
          const acc = -2 * w * vel[i] - w * w * (eye[i] - goal.eye[i]);
          vel[i] += acc * h;
          eye[i] += vel[i] * h;
        }
        left -= h;
      }
      // Keep the jet from sliding out of frame at high speed: never more than 40% off the goal.
      const off = sub(eye, goal.eye);
      const lim = len(sub(goal.eye, P)) * 0.4;
      const o = len(off) > lim ? add(goal.eye, norm(off), lim) : eye;
      goal = { ...goal, eye: o, up: norm(add(prev.up, sub(goal.up, prev.up), 1 - Math.exp(-dt * 6))), fov: lerp(prev.fov, goal.fov, 1 - Math.exp(-dt * 3)) };
    }
    goal = { ...goal, eye: this.clearCam(P, goal.eye) };
    this.cams.set(key, { ...goal, vel, cut: 0, subject });
    return goal;
  }
  /** Locked/locking target or the nearest enemy ahead, as a world point. */
  lookTarget(j: Jet, pos: Map<string, Pose>): V3 | null {
    const a = this.fa!;
    const id = j.lock.target;
    if (id) {
      const p = pos.get(id);
      if (p) return [p.x, p.y, p.z];
    }
    let best: V3 | null = null,
      bd = Infinity;
    for (const o of a.jets) {
      if (o.down || o.out || o.waiting || friendly(a, j, o)) continue;
      const p = pos.get(o.id);
      if (!p) continue;
      const d = Math.hypot(p.x - j.x, p.y - j.y, p.z - j.z);
      if (d < bd) {
        bd = d;
        best = [p.x, p.y, p.z];
      }
    }
    return best;
  }
  /** Step and spawn the screen-only effects: trails, tracers, smoke. */
  stepFx(pos: Map<string, Pose>, now: number, dt: number) {
    const a = this.fa;
    const R = Math.random;
    const q = this.gl.quality === "high" ? 1 : this.gl.quality === "medium" ? 0.7 : 0.45;
    if (a) {
      for (const j of a.jets) {
        const p = pos.get(j.id);
        if (!p || j.down || j.waiting) {
          this.trails.delete(j.id);
          continue;
        }
        const ax = axes(p);
        const P: V3 = [p.x, p.y, p.z];
        const L = LAYOUT[j.type];
        // Contrails from the wing tips: high up, or pulling hard.
        const tr = this.trails.get(j.id) ?? { l: [], r: [], at: [] };
        const tip = (t: V3) => add(add(add(P, ax.f, t[0]), ax.u, t[1]), ax.r, t[2]);
        if (!tr.at.length || now - tr.at[tr.at.length - 1] > 40) {
          tr.l.push(tip(L.tips[0]));
          tr.r.push(tip(L.tips[1]));
          tr.at.push(now + (j.g > 4 || p.y > 1800 ? 0 : -1e6));
        }
        while (tr.at.length && (now - Math.abs(tr.at[0]) > 1600 || tr.at.length > 40)) {
          tr.at.shift();
          tr.l.shift();
          tr.r.shift();
        }
        this.trails.set(j.id, tr);
        // Tracers while the guns fire (about 7 visible rounds a second; cosmetic).
        if (j.firing && (a.phase === "play" || a.phase === "round") && !a.paused) {
          const last = (this as any)["gun:" + j.id] ?? 0;
          if (now - last > 140) {
            (this as any)["gun:" + j.id] = now;
            const g = tip(L.gun);
            const sp = 950 + j.v;
            const d = norm(add(ax.f, [(R() - 0.5) * 0.012, (R() - 0.5) * 0.012, (R() - 0.5) * 0.012]));
            this.tracers.push({ x: g[0], y: g[1], z: g[2], vx: d[0] * sp, vy: d[1] * sp, vz: d[2] * sp, t: 0, owner: j.id });
            this.parts.push({ x: g[0] + ax.f[0] * 2, y: g[1] + ax.f[1] * 2, z: g[2] + ax.f[2] * 2, vx: ax.f[0] * j.v, vy: ax.f[1] * j.v, vz: ax.f[2] * j.v, age: 0, life: 0.06, s0: 1.4, s1: 0.6, c: [3, 2.2, 1], a: 1, kind: 2, add: true, drag: 0, rise: 0, seed: R() });
            if (this.mine(j) && now - this.gunAt > 60) {
              this.gunAt = now;
              this.click(1400, 0.9, 0.05, 0.07, "bandpass");
            }
          }
        }
        // Damage smoke (grey, then black with flames) from the engines.
        const f = AIRFRAMES[j.type];
        const health = (j.hp + j.armor) / (f.hp + f.armor);
        if (health < 0.55 && R() < dt * 30 * q) {
          const n = L.nozzles[0];
          const at = add(add(P, ax.f, n.x), ax.u, n.y);
          const g = health < 0.3 ? 0.06 : 0.35;
          this.parts.push({ x: at[0], y: at[1], z: at[2], vx: (R() - 0.5) * 4, vy: 2 + R() * 2, vz: (R() - 0.5) * 4, age: 0, life: 2.5 + R() * 2, s0: 3, s1: 16, c: [g, g, g], a: 0.7, kind: 0, add: false, drag: 0.5, rise: 2, seed: R() });
          if (health < 0.3) this.parts.push({ x: at[0], y: at[1], z: at[2], vx: 0, vy: 1, vz: 0, age: 0, life: 0.35, s0: 2.5, s1: 4, c: [3, 1.3, 0.3], a: 1, kind: 2, add: true, drag: 0, rise: 0, seed: R() });
        }
      }
      // Missile trails.
      const alive = new Set<number>();
      for (const m of a.missiles) {
        alive.add(m.id);
        const mp = this.missilePos(m, now);
        const t = this.mtrails.get(m.id) ?? { p: [], at: [], dead: 0 };
        if (!t.at.length || now - t.at[t.at.length - 1] > 30) {
          t.p.push(mp);
          t.at.push(now);
        }
        this.mtrails.set(m.id, t);
        if (R() < dt * 40 * q) this.parts.push({ x: mp[0], y: mp[1], z: mp[2], vx: (R() - 0.5) * 2, vy: (R() - 0.5) * 2, vz: (R() - 0.5) * 2, age: 0, life: 2.6 + R() * 1.5, s0: 2, s1: 9, c: [0.82, 0.82, 0.84], a: 0.55, kind: 0, add: false, drag: 0.3, rise: 1, seed: R() });
      }
      for (const [id, t] of this.mtrails) {
        if (!alive.has(id) && !t.dead) t.dead = now;
        while (t.at.length && now - t.at[0] > 2500) {
          t.at.shift();
          t.p.shift();
        }
        if (!t.at.length) this.mtrails.delete(id);
      }
      // Flares: hot sparks with a smoke trail.
      for (const fl of a.flares) if (R() < dt * 25 * q) this.parts.push({ x: fl.x, y: fl.y, z: fl.z, vx: 0, vy: -2, vz: 0, age: 0, life: 1.6, s0: 1.5, s1: 7, c: [0.9, 0.9, 0.9], a: 0.5, kind: 0, add: false, drag: 0.5, rise: 0.5, seed: R() });
    }
    // Step particles and tracers.
    for (const p of this.parts) {
      p.age += dt;
      const dr = Math.exp(-p.drag * dt);
      p.vx *= dr;
      p.vy = p.vy * dr + p.rise * dt;
      p.vz *= dr;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }
    this.parts = this.parts.filter((p) => p.age < p.life);
    const cap = Math.round(2600 * q);
    if (this.parts.length > cap) this.parts.splice(0, this.parts.length - cap);
    for (const t of this.tracers) {
      t.t += dt;
      t.x += t.vx * dt;
      t.y += t.vy * dt;
      t.z += t.vz * dt;
    }
    this.tracers = this.tracers.filter((t) => t.t < 1.1 && t.y > this.ground(t.x, t.z));
  }
  /** Camera-facing sprites and ribbons for one view. */
  particles(cam: { eye: V3; right: V3; up: V3; fwd: V3 }, pos: Map<string, Pose>, now: number) {
    const alpha: { d: number; v: number[] }[] = [];
    const addv: number[] = [];
    const E = cam.eye;
    const quad = (out: number[], c: V3, s: number, col: V3, a: number, kind: number, rot = 0) => {
      const cr = Math.cos(rot),
        sr = Math.sin(rot);
      const rx = add(add([0, 0, 0], cam.right, cr * s), cam.up, sr * s),
        uy = add(add([0, 0, 0], cam.up, cr * s), cam.right, -sr * s);
      const P = (u: number, v: number): number[] => [c[0] + rx[0] * (u * 2 - 1) + uy[0] * (v * 2 - 1), c[1] + rx[1] * (u * 2 - 1) + uy[1] * (v * 2 - 1), c[2] + rx[2] * (u * 2 - 1) + uy[2] * (v * 2 - 1), u, v, col[0], col[1], col[2], a, kind];
      out.push(...P(0, 0), ...P(1, 0), ...P(1, 1), ...P(0, 0), ...P(1, 1), ...P(0, 1));
    };
    const ribbon = (out: number[], pts: V3[], w: (i: number) => number, col: (i: number) => [V3, number], kind = 1) => {
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i],
          b = pts[i + 1];
        const dir = sub(b, a);
        if (len(dir) < 0.01) continue;
        const side = norm(cross(dir, sub(E, a)));
        const wa = w(i),
          wb = w(i + 1);
        const [ca, aa] = col(i),
          [cb, ab] = col(i + 1);
        const v = (p: V3, s: number, ww: number, uv: number, c: V3, al: number) => [p[0] + side[0] * s * ww, p[1] + side[1] * s * ww, p[2] + side[2] * s * ww, 0.5, uv, c[0], c[1], c[2], al, kind];
        out.push(...v(a, -1, wa, 0, ca, aa), ...v(b, -1, wb, 0, cb, ab), ...v(b, 1, wb, 1, cb, ab), ...v(a, -1, wa, 0, ca, aa), ...v(b, 1, wb, 1, cb, ab), ...v(a, 1, wa, 1, ca, aa));
      }
    };
    const light = jetLighting(this.mapId, this.timeId);
    const mood = this.gfx?.mood;
    const sunTo: V3 = [-light.sunDir[0], -light.sunDir[1], -light.sunDir[2]];
    // Clouds (lit on the sun side), faded right next to the camera.
    if (mood)
      for (const c of this.clouds) {
        const d = Math.hypot(c.x - E[0], c.y - E[1], c.z - E[2]);
        if (d > 14000) continue;
        const fade = clamp((d - c.s * 0.25) / (c.s * 0.8), 0, 1);
        if (fade <= 0) continue;
        const toward = norm([c.x - E[0], c.y - E[1], c.z - E[2]]);
        const lit = 0.55 + 0.45 * dot(norm(sub([c.x, c.y + c.s * 0.5, c.z], [c.x, c.y, c.z])), sunTo) - 0.25 * dot(toward, sunTo);
        const col = mood.cloudShade.map((v, i) => lerp(v, mood.cloudLit[i], clamp(lit, 0, 1))) as V3;
        const v: number[] = [];
        quad(v, [c.x, c.y, c.z], c.s, col, 0.85 * fade, 0, (c.x * 0.01) % 6.28);
        alpha.push({ d, v });
      }
    for (const p of this.parts) {
      const k = p.age / p.life;
      const s = lerp(p.s0, p.s1, Math.sqrt(k));
      const d = Math.hypot(p.x - E[0], p.y - E[1], p.z - E[2]);
      if (d < s * 0.6) continue;
      if (p.add) quad(addv, [p.x, p.y, p.z], s, p.c, p.a * (1 - k), 2, p.seed * 6);
      else {
        const v: number[] = [];
        quad(v, [p.x, p.y, p.z], s, p.c, p.a * (1 - k) * Math.min(1, k * 8), 0, p.seed * 6);
        alpha.push({ d, v });
      }
    }
    // Contrails.
    for (const [id, t] of this.trails) {
      const segs: V3[][] = [t.l, t.r];
      const on = (i: number) => (t.at[i] > 0 ? 1 : 0);
      for (const pts of segs) {
        if (pts.length < 2 || !t.at.some((x) => x > 0)) continue;
        const v: number[] = [];
        ribbon(
          v,
          pts,
          (i) => 0.5 + (1 - i / pts.length) * 1.5,
          (i) => [[0.95, 0.96, 1], 0.45 * on(i) * (i / pts.length)],
        );
        alpha.push({ d: len(sub(pts[pts.length - 1], E)), v });
      }
      void id;
    }
    // Missile smoke ribbons and motor glow.
    for (const [, t] of this.mtrails) {
      if (t.p.length < 2) continue;
      const v: number[] = [];
      ribbon(
        v,
        t.p,
        (i) => 1 + (1 - i / t.p.length) * 3,
        (i) => [[0.85, 0.85, 0.87], 0.6 * (i / t.p.length) * (t.dead ? clamp(1 - (now - t.dead) / 2000, 0, 1) : 1)],
      );
      alpha.push({ d: len(sub(t.p[t.p.length - 1], E)), v });
    }
    const a = this.fa;
    if (a) {
      for (const m of a.missiles) {
        const mp = this.missilePos(m, now);
        quad(addv, mp, 2.6, [3, 1.8, 0.6], 1, 2);
        const back = add(mp, norm([m.vx, m.vy, m.vz]), -3);
        quad(addv, back, 1.6, [3, 2.6, 1.6], 1, 2);
      }
      for (const f of a.flares) quad(addv, [f.x, f.y, f.z], 5 + Math.sin(now / 30 + f.id) * 1.2, [4, 2.6, 1.2], 1, 2);
      for (const m of a.mines) {
        const pulse = 0.6 + 0.4 * Math.sin(now / (m.armed ? 120 : 400));
        quad(addv, [m.x, m.y, m.z], 9, [0.4, 1.4, 3], pulse, 2);
        quad(addv, [m.x, m.y, m.z], 70, [0.2, 0.5, 1.2], 0.12 * pulse, 2);
      }
      // Crate glow and supply drop beacons.
      for (const c of a.crates) {
        if (c.until > a.clock) continue;
        const col: V3 = c.kind === "repair" ? [0.4, 2, 0.6] : c.kind === "shield" ? [0.5, 1.3, 3] : c.kind === "overdrive" ? [3, 0.8, 2] : [2.8, 2.6, 0.6];
        quad(addv, [c.x, c.y, c.z], 22, col, 0.35, 2);
        if (c.drop) {
          const g = this.ground(c.x, c.z);
          ribbon(addv, [[c.x, g, c.z], [c.x, c.y + 400, c.z]], () => 4, () => [[3, 0.6, 0.3], 0.5]);
        }
      }
      // Afterburners and engine glow.
      for (const j of a.jets) {
        const p = pos.get(j.id);
        if (!p || j.down || j.waiting) continue;
        const ax = axes(p);
        const P: V3 = [p.x, p.y, p.z];
        for (const n of LAYOUT[j.type].nozzles) {
          const at = add(add(add(P, ax.f, n.x), ax.u, n.y), ax.r, n.z);
          quad(addv, at, n.r * 1.4, j.burner ? [3.5, 1.6, 0.6] : [1.6, 0.6, 0.3], j.burner ? 1 : 0.5, 2);
          if (j.burner) {
            // A flame cone with shock diamonds.
            for (let k = 1; k <= 6; k++) {
              const c = add(at, ax.f, -k * 1.15);
              const flick = 0.85 + 0.15 * Math.sin(now / 20 + k * 2);
              quad(addv, c, n.r * (1.25 - k * 0.13) * flick, k % 2 ? [3.6, 1.8, 0.9] : [1.4, 1.2, 3.2], 0.9 - k * 0.11, 2);
            }
          }
        }
        // Nav light blink.
        if (Math.floor(now / 600) % 2 === 0) {
          const L = LAYOUT[j.type];
          for (const [t, col] of [
            [L.tips[0], [3, 0.2, 0.2]],
            [L.tips[1], [0.2, 3, 0.4]],
          ] as [V3, V3][])
            quad(addv, add(add(add(P, ax.f, t[0]), ax.u, t[1]), ax.r, t[2]), 0.9, col, 0.9, 2);
        }
      }
    }
    // Tracers: short glowing streaks.
    for (const t of this.tracers) {
      const p: V3 = [t.x, t.y, t.z];
      const back = add(p, norm([t.vx, t.vy, t.vz]), -14);
      ribbon(addv, [back, p], (i) => (i ? 0.35 : 0.15), (i) => [[3.2, 2.2, 0.8], i ? 1 : 0.2]);
    }
    alpha.sort((x, y) => y.d - x.d);
    const flat: number[] = [];
    for (const q of alpha) for (const n of q.v) flat.push(n);
    return { alpha: new Float32Array(flat), add: new Float32Array(addv) };
  }
  /** Bodies to draw this frame: jets (level of detail by distance), missiles, crates. */
  bodies(pos: Map<string, Pose>, eyes: V3[], hideIn: Map<string, number>, now: number): BodyDraw[] {
    const out: BodyDraw[] = [];
    const a = this.fa;
    const teams = a?.mode === "team";
    const nearest = (x: number, y: number, z: number) => Math.min(...eyes.map((e) => Math.hypot(e[0] - x, e[1] - y, e[2] - z)));
    const list = a ? a.jets.filter((j) => !j.waiting && !j.down) : [];
    for (const j of list) {
      const p = pos.get(j.id);
      if (!p) continue;
      if (hideIn.has(j.id) && eyes.length === 1) continue;
      const d = nearest(p.x, p.y, p.z);
      if (d > 9000) continue;
      const lod = d < 220 ? 0 : d < 900 ? 1 : 2;
      const roll = j.roll > 0 ? (1 - j.roll / 0.8) * Math.PI * 2 * Math.sign(j.b || 1) : 0;
      const paint = paintOf(j, !!teams);
      const f = AIRFRAMES[j.type];
      const health = (j.hp + j.armor) / (f.hp + f.armor);
      const hit = a ? clamp(1 - (a.clock - j.hurt) / 0.15, 0, 1) * 0.6 : 0;
      const outfit = FACTIONS[j.color % FACTIONS.length].body;
      out.push({
        mesh: `jet:${j.type}:${lod}`,
        model: modelMatrix(p.x, p.y, p.z, p.h, p.p, p.b + roll),
        body: lin(paint.body),
        dark: lin(paint.dark),
        accent: lin(ACCENT),
        pilot: lin(outfit.map((v) => v * 0.6 + 0.4)),
        hit: j.safe > 0 ? 0.15 + 0.15 * Math.sin(now / 80) : hit,
        scorch: clamp(1 - health * 1.6, 0, 1),
        glow: j.shield ? 0.6 + 0.3 * Math.sin(now / 150) : j.overdrive > 0 ? 0.9 : 0,
        glass: lod < 2,
        shadow: d < 600,
      });
    }
    if (a) {
      for (const m of a.missiles) {
        const mp = this.missilePos(m, now);
        if (nearest(mp[0], mp[1], mp[2]) > 3000) continue;
        const v = norm([m.vx, m.vy, m.vz]);
        out.push({ mesh: "missile:" + m.kind, model: modelMatrix(mp[0], mp[1], mp[2], Math.atan2(v[2], v[0]), Math.asin(clamp(v[1], -1, 1)), now / 200) });
      }
      for (const c of a.crates) {
        if (c.until > a.clock) continue;
        const t = now / 1000 + c.id;
        out.push({ mesh: "crate", model: modelMatrix(c.x, c.y + Math.sin(t * 1.3) * 2, c.z, t * 0.7, 0.3 * Math.sin(t), 0.2), accent: c.kind === "repair" ? [0.2, 1, 0.3] : c.kind === "shield" ? [0.3, 0.7, 1] : c.kind === "overdrive" ? [1, 0.3, 0.9] : [1, 0.85, 0.15], glow: 0.6 + 0.3 * Math.sin(t * 4) });
      }
    }
    return out;
  }
  /** Pilots under parachutes (shared capsule character) and the canopies. */
  chutes(now: number) {
    const a = this.fa;
    if (!a) return;
    for (const c of a.chutes) {
      const from = this.vertices.length;
      const j = a.jets.find((x) => x.id === c.id);
      const col = FACTIONS[c.color % FACTIONS.length].body.map((v) => v * 0.7 + 0.3);
      this.material(0.5);
      this.mascotBody(
        { team: 0, hand: "right", bot: !!j?.bot, id: c.id, outfit: (j?.outfit as any) ?? "classic", gear: j?.gear ?? { paddle: 0, shoes: 0, eyes: 0 }, body: col },
        { x: 0, y: 0, z: 0 },
        { swing: 0, pitch: 0, roll: 0, yaw: 0, moving: 0, server: false, owner: false, noRing: true, arms: () => {} },
      );
      // Scale the capsule up (so it reads from a distance) and place it under the canopy.
      const v = this.vertices;
      const sway = c.open ? Math.sin(now / 900 + c.t) * 0.12 : (now / 120) % 6.28;
      const cs = Math.cos(sway),
        sn = Math.sin(sway);
      for (let k = from; k < v.length; k += 13) {
        const x = v[k] * 1.6,
          y = v[k + 1] * 1.6,
          z = v[k + 2] * 1.6;
        v[k] = c.x + x;
        v[k + 1] = c.y + y * cs - z * sn;
        v[k + 2] = c.z + y * sn + z * cs;
      }
      if (c.open && !c.landed) {
        // Canopy: striped dome above, with lines down to the pilot.
        const top = c.y + 12,
          R = 6.5;
        const seg = 14;
        this.material(0.4);
        for (let i = 0; i < seg; i++) {
          const a0 = (i / seg) * Math.PI * 2,
            a1 = ((i + 1) / seg) * Math.PI * 2;
          const colr = i % 2 ? [0.97, 0.96, 0.93] : col;
          for (let r = 0; r < 3; r++) {
            const p0 = (r / 3) * (Math.PI / 2.4),
              p1 = ((r + 1) / 3) * (Math.PI / 2.4);
            const P = (aa: number, pp: number): number[] => [c.x + Math.cos(aa) * Math.sin(pp) * R, top + Math.cos(pp) * R * 0.55 - R * 0.3, c.z + Math.sin(aa) * Math.sin(pp) * R];
            const Nn = (aa: number, pp: number): number[] => [Math.cos(aa) * Math.sin(pp), Math.cos(pp), Math.sin(aa) * Math.sin(pp)];
            for (const [aa, pp] of [
              [a0, p0],
              [a1, p1],
              [a1, p0],
              [a0, p0],
              [a0, p1],
              [a1, p1],
            ])
              this.vertex(P(aa, pp), Nn(aa, pp), colr);
          }
        }
        this.material(0.2);
        for (let i = 0; i < 4; i++) {
          const ang = (i / 4) * Math.PI * 2 + 0.4;
          const x0 = c.x + Math.cos(ang) * R * 0.85,
            z0 = c.z + Math.sin(ang) * R * 0.85;
          this.box((x0 + c.x) / 2, (top - R * 0.45 + c.y + 1.5) / 2, (z0 + c.z) / 2, 0.06, top - R * 0.45 - c.y - 1.5, 0.06, [0.9, 0.9, 0.9], (Math.cos(ang) * 0.4) as number, 0, 0);
        }
      }
      if (j && !j.bot) this.tags.push({ id: "chute:" + c.id, name: j.name, team: 0, x: c.x, y: c.y + 5, z: c.z });
    }
    this.material(0.15);
  }
  /** Is the first camera inside a cloud (white-out)? */
  cloudAt(e: V3) {
    let w = 0;
    for (const c of this.clouds) {
      const d = Math.hypot(c.x - e[0], (c.y - e[1]) * 1.6, c.z - e[2]);
      if (d < c.s * 0.75) w = Math.max(w, 1 - d / (c.s * 0.75));
    }
    return clamp(w * 1.6, 0, 0.92);
  }
  /** Engine roar for the first view's jet, lock tones and the missile warning. */
  engineSound(j: Jet | undefined, live: boolean, now: number) {
    if (this.muted || !this.audio) {
      if (this.engine) this.engine.gain.gain.value = this.engine.og.gain.value = 0;
      if (this.lockOsc) this.lockOsc.gain.gain.value = 0;
      return;
    }
    const a = this.audio;
    if (!this.engine) {
      const len2 = a.sampleRate * 2;
      const buf = a.createBuffer(1, len2, a.sampleRate);
      const d = buf.getChannelData(0);
      let p = 0;
      for (let i = 0; i < len2; i++) {
        p = p * 0.985 + (Math.random() * 2 - 1) * 0.15;
        d[i] = p;
      }
      const src = a.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = a.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 500;
      const gain = a.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.sfxOut());
      src.start();
      const osc = a.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = 110;
      const og = a.createGain();
      og.gain.value = 0;
      const of = a.createBiquadFilter();
      of.type = "lowpass";
      of.frequency.value = 900;
      osc.connect(of).connect(og).connect(this.sfxOut());
      osc.start();
      this.engine = { src, gain, filter, osc, og };
      const lo = a.createOscillator();
      lo.type = "square";
      lo.frequency.value = 1250;
      const lg = a.createGain();
      lg.gain.value = 0;
      lo.connect(lg).connect(this.sfxOut());
      lo.start();
      this.lockOsc = { osc: lo, gain: lg };
    }
    const t = a.currentTime;
    const on = live && j && !j.down && !j.out;
    const v = j?.v ?? 0;
    this.engine.filter.frequency.setTargetAtTime(on ? 380 + v * 3 + (j!.burner ? 900 : 0) : 200, t, 0.15);
    this.engine.gain.gain.setTargetAtTime(on ? 0.16 + (j!.burner ? 0.16 : 0) : 0, t, 0.2);
    this.engine.osc.frequency.setTargetAtTime(on ? 90 + v * 0.55 : 60, t, 0.2);
    this.engine.og.gain.setTargetAtTime(on ? 0.018 : 0, t, 0.2);
    // Lock tone: steady while locked; beeps faster as the lock builds; warning when targeted.
    let lockGain = 0;
    if (on && j!.lock.locked) lockGain = 0.035;
    this.lockOsc!.gain.gain.setTargetAtTime(lockGain, t, 0.02);
    if (on && j!.lock.target && !j!.lock.locked && now - this.beepAt > 380 - j!.lock.k * 300) {
      this.beepAt = now;
      this.tone(900, 900, 0.06, 0.05, "square");
    }
    if (on && j!.warn !== null && now - this.beepAt > 140) {
      this.beepAt = now;
      this.tone(Math.floor(now / 140) % 2 ? 1700 : 1100, Math.floor(now / 140) % 2 ? 1700 : 1100, 0.09, 0.06, "square");
    }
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
    const rawDt = (now - this.lastFrame2) / 1000;
    const dt = Math.min(0.1, rawDt || 0.016);
    if (this.lastFrame2 && rawDt < 1) {
      this.frameTimes.push(rawDt * 1000);
      if (this.frameTimes.length > 600) this.frameTimes.shift();
    }
    this.lastFrame2 = now;
    const gfx = this.ensureGfx();
    if (gfx && !gfx.map) gfx.setMap(this.mapId, this.timeId);
    this.vertices = [];
    this.fxv = [];
    this.decals = [];
    let pos = this.positions(now, dt);
    let a = this.aces;
    // Preview (hub card / start screen before a room): a few jets circling the map.
    const demo = !a && this.preview;
    if (demo) {
      a = this.demoMatch(now);
      pos = new Map(a.jets.map((j) => [j.id, { x: j.x, y: j.y, z: j.z, h: j.h, p: j.p, b: j.b }]));
      this.shown = pos;
    }
    this.fa = a;
    const views = demo ? ["demo"] : a ? viewIds(this.local, this.shared, a.phase) : ["shared"];
    const jets = a?.jets ?? [];
    const pick = (id: string) => {
      if (id === "demo") return jets[0];
      if (id !== "shared") return jets.find((j) => j.id === id);
      // Shared view: a human flying, else the leader still flying.
      const fly = jets.filter((j) => !j.down && !j.out && !j.waiting);
      return fly.find((j) => !j.bot) ?? fly.sort((x, y) => x.place - y.place)[0];
    };
    const cams: Cam[] = views.map((id) => this.camFor(id, pick(id), pos, now, dt));
    // Shake (explosions, hits).
    this.shake *= Math.exp(-dt * 3.5);
    this.flash *= Math.exp(-dt * 6);
    const sk = this.shake;
    for (const c of cams) {
      const s = sk * (c.near < 0.5 ? 0.25 : 1);
      c.eye = add(c.eye, [Math.sin(now / 23) * s, Math.sin(now / 31 + 1) * s, Math.sin(now / 27 + 2) * s]);
    }
    if (a) this.stepFx(pos, now, dt);
    const eyes = cams.map((c) => c.eye);
    // Hide the jet I'm sitting in (cockpit view): the HUD draws the canopy frame.
    const hide = new Map<string, number>();
    views.forEach((id, i) => {
      if (cams[i].near < 0.5) hide.set(id, i);
    });
    if (gfx) {
      gfx.bodies = this.bodies(pos, eyes, hide, now);
      gfx.quality = this.gl.quality;
    }
    if (a && !demo) this.chutes(now);
    if (a && !demo)
      for (const j of a.jets) {
        const p = pos.get(j.id);
        if (!p || j.down || j.waiting || j.bot) continue;
        this.tags.push({ id: j.id, name: j.name, team: 0, x: p.x, y: p.y + 6, z: p.z });
      }
    this.material(0.15);
    const light = jetLighting(this.mapId, this.timeId);
    const dyn = new Float32Array(this.vertices);
    const fx = new Float32Array(this.fxv);
    const far = 46000;
    const n = views.length;
    const draws: ViewDraw[] = [];
    const rects: HudView[] = [];
    const seen = new Set<string>();
    const projs: { vp: number[]; cam: Cam }[] = [];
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
      const m = camMatrix(vw / Math.max(1, vh), cam, far);
      const cw = canvas.clientWidth,
        ch = canvas.clientHeight;
      const ox = (vx / w) * cw,
        oy = ch - ((vy + vh) / h) * ch;
      this.placeTagsIn(m.vp, ox, oy, (vw / w) * cw, (vh / h) * ch, idx, seen, id);
      rects.push({ id, x: ox, y: oy, w: (vw / w) * cw, h: (vh / h) * ch });
      const eye = cam.eye;
      if (gfx) gfx.parts.set(eye, this.particles({ eye, right: m.right, up: m.up, fwd: m.fwd }, pos, now));
      draws.push({ rect: [vx, vy, vw, vh], vp: m.vp, eye, dynamic: dyn, fx });
      projs.push({ vp: m.vp, cam });
    });
    // The first view's subject decides the screen effects (white-out, damage edge, storm, blur).
    const first = pick(views[0]);
    const fp = first && pos.get(first.id);
    this.gl.lightFocus = fp ? [fp.x, fp.y, fp.z] : (cams[0].eye.slice() as V3);
    this.view = { eye: cams[0].eye, target: cams[0].target, fov: cams[0].fov, shift: 0 };
    if (gfx) {
      const z = a?.zone;
      gfx.zone = z ? { x: z.x, z: z.z, r: z.r, warn: z.shrinking ? 1 : 0 } : null;
      const white = this.cloudAt(cams[0].eye);
      gfx.frame.white += (white - gfx.frame.white) * (1 - Math.exp(-dt * 8));
      const mineFirst = first && views[0] !== "shared" && !first.bot;
      const hurt = mineFirst && a ? clamp(1 - (a.clock - first.hurt) / 0.5, 0, 1) * 0.55 + (first.hp < 40 ? 0.18 + 0.08 * Math.sin(now / 200) : 0) : 0;
      gfx.frame.hurt = n === 1 ? hurt : 0;
      const outside = !!(z && first && Math.hypot(first.x - z.x, first.z - z.z) > z.r);
      gfx.frame.storm += ((outside && mineFirst ? 0.45 : 0) - gfx.frame.storm) * (1 - Math.exp(-dt * 3));
      gfx.frame.blur = !demo && first?.burner && n === 1 ? 0.35 : 0;
      gfx.draws = 0;
      gfx.tris = 0;
      gfx.chunksDrawn = 0;
    }
    const post: Post = { rgbSplit: 0, speedLines: !demo && first?.burner && views[0] !== "shared" && n === 1 ? 0.18 : 0, flash: this.flash, vignette: 0.3, focus: [0.5, 0.5] };
    this.gl.frame(w, h, light, draws, post, now / 1000);
    for (const [key, el] of this.tagEls) if (!seen.has(key)) el.style.display = "none";
    this.tags = [];
    this.onViews(a && !demo ? rects : []);
    if (!demo) this.hud(rects, projs, pos, now);
    else this.hud([], [], pos, now);
    this.engineSound(first && views[0] !== "shared" ? first : undefined, !!a && (a.phase === "play" || a.phase === "round") && !a.paused, now);
    if (this.showStats) this.drawStats();
  };
  /** A pretend match for the preview: jets circling over the map. */
  demoAlt: { map: string; y: number } | null = null;
  demoMatch(now: number): Aces {
    const t = now / 1000;
    const def = mapDef(this.mapId);
    const centre = def.ships[0] ? [def.ships[0].x + 300, def.ships[0].z] : [0, 0];
    // One height for the whole circle: above the highest ground under it.
    if (this.demoAlt?.map !== this.mapId) {
      let top = 0;
      for (let k = 0; k < 48; k++) for (const r of [200, 300, 400, 500]) top = Math.max(top, groundAt(terrain(this.mapId), centre[0] + Math.cos((k / 48) * 6.283) * r, centre[1] + Math.sin((k / 48) * 6.283) * r));
      this.demoAlt = { map: this.mapId, y: Math.max(260, top + 160) };
    }
    const alt = this.demoAlt.y;
    const jets = (["talon", "swift", "bulwark", "talon"] as JetType[]).map((type, i) => {
      const r = 260 + i * 40;
      const ang = t * (0.32 - i * 0.02) + i * 0.5;
      const x = centre[0] + Math.cos(ang) * r,
        z = centre[1] + Math.sin(ang) * r;
      return {
        id: "d" + i,
        name: "",
        bot: "veteran",
        team: i,
        color: [0, 1, 3, 5][i],
        type,
        x,
        y: alt + i * 18 + Math.sin(t + i) * 6,
        z,
        h: ang + Math.PI / 2,
        p: 0,
        b: 0.75,
        v: 160,
        g: 4,
        boost: 1,
        armor: 40,
        hp: 100,
        shield: 0,
        down: false,
        out: false,
        waiting: false,
        firing: i === 1 && Math.sin(t * 0.7) > 0.6,
        burner: i === 0,
        lock: { target: null, k: 0, locked: false },
        roll: 0,
        hurt: -9,
        safe: 0,
        overdrive: 0,
        place: i + 1,
      } as unknown as Jet;
    });
    return { game: "jets", mode: "free", map: this.mapId, time: this.timeId, phase: "play", clock: t, paused: false, jets, missiles: [], flares: [], mines: [], crates: [], chutes: [], booms: [], zone: null, callouts: [], feed: [] } as unknown as Aces;
  }
  /** HUD overlay per view: aim pipper, lock box, enemy markers, missile warning, cockpit frame. */
  hud(rects: HudView[], projs: { vp: number[]; cam: Cam }[], pos: Map<string, Pose>, now: number) {
    if (!this.hudCanvas) {
      this.hudCanvas = document.createElement("canvas");
      this.hudCanvas.className = "jhudcanvas";
      this.hudCanvas.setAttribute("aria-hidden", "true");
      this.canvas.after(this.hudCanvas);
    }
    const cv = this.hudCanvas;
    const cw = this.canvas.clientWidth,
      ch = this.canvas.clientHeight;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(cw * dpr) || cv.height !== Math.round(ch * dpr)) {
      cv.width = Math.round(cw * dpr);
      cv.height = Math.round(ch * dpr);
    }
    const g = cv.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cw, ch);
    const a = this.fa;
    if (!a || !rects.length || a.phase === "lobby") return;
    rects.forEach((r, i) => {
      const j = r.id === "shared" ? undefined : a.jets.find((x) => x.id === r.id);
      const { vp, cam } = projs[i];
      const project = (p: V3) => {
        const cx = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12],
          cy = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13],
          cw4 = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
        if (cw4 <= 0.1) return null;
        return { x: r.x + ((cx / cw4 + 1) / 2) * r.w, y: r.y + ((1 - cy / cw4) / 2) * r.h, d: cw4 };
      };
      g.save();
      g.beginPath();
      g.rect(r.x, r.y, r.w, r.h);
      g.clip();
      const scale = Math.min(1, r.h / 700) + 0.15;
      if (j && !j.down && !j.out && (a.phase === "play" || a.phase === "round" || a.phase === "countdown")) {
        const p = pos.get(j.id);
        if (p) {
          const ax = axes(p);
          const P: V3 = [p.x, p.y, p.z];
          const cockpit = cam.near < 0.5;
          // Enemy and teammate markers.
          for (const o of a.jets) {
            if (o.id === j.id || o.down || o.out || o.waiting) continue;
            const q = pos.get(o.id);
            if (!q) continue;
            const d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
            const fr = friendly(a, j, o);
            if (d > (fr ? 6000 : 4000)) continue;
            const s = project([q.x, q.y, q.z]);
            if (!s) continue;
            const col = fr ? "rgba(90,255,140,0.9)" : "rgba(255,80,60,0.92)";
            g.strokeStyle = col;
            g.fillStyle = col;
            g.lineWidth = 2;
            const k = 7 * scale;
            g.beginPath();
            g.moveTo(s.x, s.y - 12 * scale - k);
            g.lineTo(s.x + k, s.y - 12 * scale - 2 * k);
            g.lineTo(s.x - k, s.y - 12 * scale - 2 * k);
            g.closePath();
            fr ? g.stroke() : g.fill();
            if (d < 2500 || o.id === j.lock.target) {
              g.font = `600 ${Math.round(11 * scale + 2)}px system-ui, sans-serif`;
              g.textAlign = "center";
              g.fillText((d / 1000).toFixed(1) + " km", s.x, s.y - 12 * scale - 2.4 * k - 3);
            }
          }
          // Lock: a circle closing in while locking, a red box when locked.
          const tq = j.lock.target ? pos.get(j.lock.target) : undefined;
          if (tq) {
            const s = project([tq.x, tq.y, tq.z]);
            if (s) {
              const R = (60 - j.lock.k * 36) * scale;
              g.lineWidth = 3;
              if (j.lock.locked) {
                g.strokeStyle = Math.floor(now / 150) % 2 ? "#ff3b30" : "#ffd23f";
                g.strokeRect(s.x - 22 * scale, s.y - 22 * scale, 44 * scale, 44 * scale);
                g.font = `800 ${Math.round(14 * scale + 3)}px system-ui, sans-serif`;
                g.fillStyle = "#ff3b30";
                g.textAlign = "center";
                g.fillText("LOCKED", s.x, s.y + 40 * scale);
              } else {
                g.strokeStyle = "#ffd23f";
                g.beginPath();
                g.arc(s.x, s.y, R, 0, Math.PI * 2 * Math.max(0.15, j.lock.k));
                g.stroke();
              }
            }
          }
          // Gun pipper: where the nose points 600 m ahead.
          const pip = project(add(P, ax.f, 600));
          if (pip) {
            g.strokeStyle = j.over ? "#ff6b4a" : cockpit ? "rgba(120,255,150,0.95)" : "rgba(255,255,255,0.9)";
            g.lineWidth = 2;
            g.beginPath();
            g.arc(pip.x, pip.y, 14 * scale, 0, Math.PI * 2);
            g.moveTo(pip.x - 4, pip.y);
            g.lineTo(pip.x + 4, pip.y);
            g.moveTo(pip.x, pip.y - 4);
            g.lineTo(pip.x, pip.y + 4);
            g.stroke();
            // Heat bar under the pipper.
            g.fillStyle = "rgba(0,0,0,0.4)";
            g.fillRect(pip.x - 20 * scale, pip.y + 20 * scale, 40 * scale, 4);
            g.fillStyle = j.over ? "#ff6b4a" : j.heat > 0.7 ? "#ffb020" : "#ebf538";
            g.fillRect(pip.x - 20 * scale, pip.y + 20 * scale, 40 * scale * j.heat, 4);
          }
          // Missile warning: a red arrow at the edge toward the threat.
          if (j.warn !== null && Math.floor(now / 160) % 2 === 0) {
            const cx = r.x + r.w / 2,
              cy = r.y + r.h / 2;
            const ang = j.warn - Math.PI / 2;
            const rad = Math.min(r.w, r.h) * 0.36;
            const x = cx + Math.cos(ang) * rad,
              y = cy + Math.sin(ang) * rad;
            g.save();
            g.translate(x, y);
            g.rotate(ang + Math.PI / 2);
            g.fillStyle = "#ff3b30";
            g.beginPath();
            g.moveTo(0, -22 * scale);
            g.lineTo(16 * scale, 10 * scale);
            g.lineTo(-16 * scale, 10 * scale);
            g.closePath();
            g.fill();
            g.restore();
          }
          // Storm: an arrow toward the safe zone when outside.
          const z = a.zone;
          if (z && Math.hypot(p.x - z.x, p.z - z.z) > z.r) {
            const to = Math.atan2(z.z - p.z, z.x - p.x) - p.h;
            const cx = r.x + r.w / 2,
              cy = r.y + r.h * 0.2;
            g.save();
            g.translate(cx, cy);
            g.rotate(to);
            g.fillStyle = "#c48bff";
            g.beginPath();
            g.moveTo(26 * scale, 0);
            g.lineTo(-10 * scale, 14 * scale);
            g.lineTo(-10 * scale, -14 * scale);
            g.closePath();
            g.fill();
            g.restore();
          }
          if (cockpit) this.cockpitFrame(g, r, p, now);
        }
      }
      g.restore();
    });
  }
  /** Cockpit view: a pitch ladder, horizon line, speed and height, and the canopy frame. */
  cockpitFrame(g: CanvasRenderingContext2D, r: HudView, p: Pose, now: number) {
    const cx = r.x + r.w / 2,
      cy = r.y + r.h / 2;
    const pxPerRad = r.h / ((72 * Math.PI) / 180);
    g.save();
    g.translate(cx, cy);
    g.rotate(-p.b);
    g.strokeStyle = "rgba(120,255,150,0.85)";
    g.fillStyle = "rgba(120,255,150,0.85)";
    g.lineWidth = 2;
    g.font = "600 12px system-ui, sans-serif";
    for (let deg = -60; deg <= 60; deg += 10) {
      const y = (p.p - (deg * Math.PI) / 180) * pxPerRad;
      if (Math.abs(y) > r.h * 0.4) continue;
      const w2 = deg === 0 ? r.w * 0.3 : 60;
      g.setLineDash(deg < 0 ? [6, 6] : []);
      g.beginPath();
      g.moveTo(-w2, y);
      g.lineTo(-24, y);
      g.moveTo(24, y);
      g.lineTo(w2, y);
      g.stroke();
      if (deg) g.fillText(String(deg), w2 + 6, y + 4);
    }
    g.setLineDash([]);
    g.restore();
    // Canopy frame: dark bars at the sides and a bow at the top; a dashboard at the bottom.
    g.fillStyle = "rgba(12,14,18,0.92)";
    g.beginPath();
    g.moveTo(r.x, r.y + r.h);
    g.lineTo(r.x, r.y + r.h * 0.78);
    g.quadraticCurveTo(r.x + r.w / 2, r.y + r.h * 0.7, r.x + r.w, r.y + r.h * 0.78);
    g.lineTo(r.x + r.w, r.y + r.h);
    g.closePath();
    g.fill();
    g.strokeStyle = "rgba(12,14,18,0.9)";
    g.lineWidth = Math.max(6, r.w * 0.012);
    g.beginPath();
    g.moveTo(r.x + r.w * 0.12, r.y + r.h * 0.78);
    g.quadraticCurveTo(r.x + r.w * 0.2, r.y + r.h * 0.1, r.x + r.w * 0.5, r.y - 10);
    g.moveTo(r.x + r.w * 0.88, r.y + r.h * 0.78);
    g.quadraticCurveTo(r.x + r.w * 0.8, r.y + r.h * 0.1, r.x + r.w * 0.5, r.y - 10);
    g.stroke();
    void now;
  }
  frameStats() {
    const t = this.frameTimes.slice(-300);
    if (!t.length) return { fps: 0, avg: 0, p95: 0, max: 0, n: 0 };
    const s = [...t].sort((x, y) => x - y);
    const avg = t.reduce((x, y) => x + y, 0) / t.length;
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
    this.statsEl.textContent = `${s.fps.toFixed(0)} fps · ${s.avg.toFixed(1)} ms (p95 ${s.p95.toFixed(1)}) · ${r.pref === "auto" ? "Auto/" : ""}${r.quality} · ${this.gfx?.draws ?? 0} draws · ${((this.gfx?.tris ?? 0) / 1000).toFixed(0)}k tris · ${this.gfx?.chunksDrawn ?? 0} chunks · ${this.parts.length} particles · buffer ${this.delay.toFixed(0)} ms`;
  }
  placeTagsIn(vp: number[], ox: number, oy: number, cw: number, ch: number, pass: number, seen: Set<string>, own: string) {
    for (const t of this.tags) {
      if (t.id === own) continue;
      const cx = vp[0] * t.x + vp[4] * t.y + vp[8] * t.z + vp[12],
        cy = vp[1] * t.x + vp[5] * t.y + vp[9] * t.z + vp[13],
        cw4 = vp[3] * t.x + vp[7] * t.y + vp[11] * t.z + vp[15];
      if (cw4 <= 0.5 || cw4 > 1500) continue;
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
      const scale = Math.max(0.55, Math.min(1, 200 / cw4));
      el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%) scale(${scale.toFixed(2)})`;
      el.style.display = "";
      seen.add(key);
    }
  }
}

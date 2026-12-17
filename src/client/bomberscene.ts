/**
 * Sportle Bomber Missions' 3D view on the shared renderer, drawn by Sky Aces' realistic passes
 * (jetgfx.ts) through the renderer hooks: each mission's own heightfield, sea, sky mood and solid
 * boxes (dams, bridges) via JetGfx.setWorld, the era bombers, fighters, ships and ground targets
 * from bombermesh.ts, and soft particles for clouds, flak, smoke, fire, splashes and searchlights.
 *
 * Every position comes from the server's snapshots (interpolated on the local clock with a short
 * delay). The bombsight marker is the server's prediction; tracers are cosmetic (the server decides
 * hits). Cameras: chase, cockpit, cinematic, the bombsight (looking down at the predicted impact),
 * a skippable bomb cam, the intro flyover and a gunner inset; the camera never goes into the ground.
 * Optional era film grading (sepia and grain on the 1918 and 1940s missions).
 */
import { Scene } from "./scene.ts";
import { SnapClock } from "./snapclock.ts";
import type { Post, ViewDraw } from "./renderer.ts";
import { JetGfx, PART_STRIDE, jetLighting, modelMatrix } from "./jetgfx.ts";
import type { BodyDraw, CustomWorld } from "./jetgfx.ts";
import { camMatrix, axes } from "./jetscene.ts";
import type { Cam } from "./jetscene.ts";
import { ENGINE_POS, TURRET_POS, avoidMesh, chuteMesh, heavyMesh, shotMesh, targetMesh } from "./bombermesh.ts";
import { ERA_PAINT, SIDES, TARGET_INFO, TUNING, buildWorld, clamp, groundAt, hasSea, rng, turretDir } from "../shared/bomber.ts";
import type { Bomber, MissionDef, TargetView, World } from "../shared/bomber.ts";
import { MISSIONS, instantMission, missionById } from "../shared/bombermissions.ts";
import { HEAVY } from "../shared/aircraft.ts";
import { sightPoint } from "../shared/munitions.ts";
import type { MapId, TimeId } from "../shared/jets.ts";

type V3 = [number, number, number];
type Pose = { x: number; y: number; z: number; h: number; p: number; b: number };
export type BomberCam = "chase" | "cockpit" | "cinematic";
export const BOMBER_CAM_LABELS: Record<BomberCam, string> = { chase: "Chase", cockpit: "First person", cinematic: "Cinematic" };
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
const lin = (c: readonly number[]): V3 => [c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2];
const ACCENT: V3 = [0.92, 0.96, 0.22];
/** The mission a snapshot is flying (campaign data or the seeded Instant Action mission). */
export function missionOf(b: Pick<Bomber, "mission" | "instant" | "seed">): MissionDef {
  return b.mission === "instant" && b.instant ? instantMission(b.instant, b.seed) : (missionById(b.mission) ?? MISSIONS[0]);
}
/** The same world the server builds for a mission. */
export function worldOf(b: Pick<Bomber, "mission" | "instant" | "seed">, def = missionOf(b)): World {
  return buildWorld(def.id === "instant" ? `instant:${b.instant?.map}:${def.solids?.length ?? 0}:${b.seed}` : def.id, def.terrain, def.solids ?? []);
}
const LOOK: MapId[] = ["archipelago", "canyon", "fjords"];
const TIME: Record<MissionDef["time"], TimeId> = { dawn: "dawn", noon: "noon", dusk: "sunset", night: "night" };
/** The era's film look: 1918 sepia and grain, the 1940s a lighter grain, the 1950s clean. */
export const FILM: Record<string, { sepia: number; grain: number }> = { "1918": { sepia: 0.75, grain: 0.07 }, "1942": { sepia: 0.18, grain: 0.04 }, "1943": { sepia: 0.22, grain: 0.045 }, "1944": { sepia: 0.22, grain: 0.045 } };

type Part = { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; s0: number; s1: number; c: V3; a: number; add: boolean; rise: number; drag: number; seed: number };
type Puff = { x: number; y: number; z: number; s: number };
type Tracer = { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number };
type Snap = { b: Bomber; at: number };
export type HudRect = { x: number; y: number; w: number; h: number };

export class BomberScene extends Scene {
  snaps: Snap[] = [];
  /** Snapshots on the server's clock, so planes fly smoothly however unevenly they arrive. */
  clock = new SnapClock<Bomber>(10, 120);
  lastPoseAt = 0;
  b: Bomber | null = null;
  def: MissionDef | null = null;
  world: World | null = null;
  worldKey = "";
  gfx: JetGfx | null = null;
  camMode: BomberCam = "chase";
  /** Hub card / start screen: a demo bomber circling a mission's world. */
  preview = false;
  previewNo = 0;
  /** Era film grading on (the TV's switch; the server's setting wins during a room). */
  film = true;
  /** Show the gunner's inset view. */
  inset = true;
  parts: Part[] = [];
  tracers: Tracer[] = [];
  clouds: Puff[] = [];
  seenBooms = new Set<number>();
  seenShots = new Set<number>();
  camEye: V3 | null = null;
  camLook: V3 | null = null;
  hudCanvas: HTMLCanvasElement | null = null;
  shake = 0;
  flash = 0;
  phaseAt = 0;
  lastPhase = "";
  lastFrame2 = 0;
  engine: { a: OscillatorNode; b: OscillatorNode; lfo: OscillatorNode; lg: GainNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
  gunAt = 0;
  smokeAt = 0;
  /** Last frame's projected positions (for tests and the smoke check). */
  lastAim: { x: number; y: number } | null = null;
  build() {
    if (!this.snaps) return;
    this.vertices = [];
    this.fxv = [];
    this.gl.setStatic(new Float32Array(0));
    this.gl.setStaticFx(new Float32Array(0));
    this.gl.clearChunks();
    this.worldKey = "";
    this.ensureGfx();
  }
  ensureGfx() {
    if (!this.gfx && this.snaps) {
      this.gfx = new JetGfx(this.gl);
      if (this.gfx.ok) {
        this.gl.hooks = this.gfx.hooks();
        this.gl.dropTargets();
      }
    }
    return this.gfx?.ok ? this.gfx : null;
  }
  /** Build the world of a mission (once per mission). */
  setMission(def: MissionDef, world: World) {
    const key = world.key;
    this.def = def;
    this.world = world;
    const gfx = this.ensureGfx();
    if (!gfx) return;
    const look = LOOK[def.terrain.style] ?? "archipelago";
    const cw: CustomWorld = { key, h: world.h, palette: def.terrain.palette, sea: hasSea(def.terrain), kind: def.terrain.style, solids: world.solids };
    gfx.setWorld(cw, look, TIME[def.time]);
    if (key === this.worldKey) return;
    this.worldKey = key;
    // Clouds from the weather: seeded clusters at the cloud base.
    const R = rng(def.terrain.seed + 404);
    this.clouds = [];
    const clusters = Math.round(def.weather.cover * 60);
    for (let k = 0; k < clusters; k++) {
      const cx = (R() - 0.5) * 9000,
        cz = (R() - 0.5) * 9000,
        cy = def.weather.base + R() * 300;
      const n = 4 + Math.floor(R() * 7);
      for (let i = 0; i < n; i++) this.clouds.push({ x: cx + (R() - 0.5) * 500, y: cy + R() * 120, z: cz + (R() - 0.5) * 380, s: 120 + R() * 190 });
    }
    this.parts = [];
    this.tracers = [];
    this.seenBooms.clear();
    this.seenShots.clear();
    this.camEye = null;
  }
  update(st: Bomber | any, serverTime?: number) {
    const s = st as Bomber;
    const now = performance.now();
    this.clock.push(s, serverTime);
    this.snaps.push({ b: s, at: now });
    while (this.snaps.length > 6) this.snaps.shift();
    const def = missionOf(s);
    const w = worldOf(s, def);
    if (w.key !== this.worldKey || !this.gfx?.custom) this.setMission(def, w);
    if (s.phase !== this.lastPhase) {
      this.lastPhase = s.phase;
      this.phaseAt = now;
      this.camEye = null;
    }
    this.events(s);
    this.b = s;
    this.state = null;
  }
  /** New booms and shots → effects and sounds. */
  events(b: Bomber) {
    const cam = this.camEye ?? [0, 0, 0];
    for (const m of b.booms) {
      if (this.seenBooms.has(m.id)) continue;
      this.seenBooms.add(m.id);
      if (b.clock - m.at > 1.5) continue;
      this.explode(m.x, m.y, m.z, m.size, m.kind);
      const d = Math.hypot(m.x - cam[0], m.y - cam[1], m.z - cam[2]);
      const near = clamp(1 - d / 4000, 0.05, 1);
      if (m.kind === "flak") {
        this.click(140, 0.9, 0.5, 0.32 * near, "lowpass");
        if (d < 300) this.shake = Math.max(this.shake, 1.6);
      } else if (m.kind === "water" || m.kind === "skip") this.click(900, 0.6, 0.6, 0.2 * near, "bandpass");
      else if (m.kind === "practice") this.click(600, 0.8, 0.3, 0.15 * near, "lowpass");
      else {
        this.click(90, 0.7, 1.4, 0.5 * near, "lowpass");
        this.tone(110, 35, 1.1, 0.25 * near, "sine");
        if (d < 1200) this.shake = Math.max(this.shake, 2.5 * near);
        if (m.size > 30) this.flash = Math.max(this.flash, 0.25 * near);
      }
    }
    if (this.seenBooms.size > 600) this.seenBooms = new Set([...this.seenBooms].slice(-300));
    for (const s of b.shots) {
      if (this.seenShots.has(s.id)) continue;
      this.seenShots.add(s.id);
      // A whistle that falls in pitch as the bomb drops (only bombs near the camera).
      if ((s.kind === "bomb" || s.kind === "practice") && Math.hypot(s.x - cam[0], s.y - cam[1], s.z - cam[2]) < 1500) this.tone(1500, 420, Math.min(4, Math.sqrt((2 * Math.max(20, s.y)) / 9.81)), 0.045, "sine");
      if (s.kind === "rocket") this.click(1400, 0.5, 0.5, 0.15, "highpass");
      if (s.kind === "torpedo") this.click(500, 1, 0.4, 0.15, "lowpass");
    }
    if (this.seenShots.size > 600) this.seenShots = new Set([...this.seenShots].slice(-300));
  }
  explode(x: number, y: number, z: number, size: number, kind: string) {
    const R = Math.random;
    const puff = (n: number, c: V3, s0: number, s1: number, life: number, spd: number, rise: number, addB = false, a = 0.85) => {
      for (let i = 0; i < n; i++) {
        const u = norm([R() - 0.5, R() * 0.8, R() - 0.5]);
        this.parts.push({ x, y, z, vx: u[0] * spd * R(), vy: u[1] * spd * R(), vz: u[2] * spd * R(), age: 0, life: life * (0.7 + R() * 0.6), s0, s1, c, a, add: addB, rise, drag: 1.2, seed: R() });
      }
    };
    const s = Math.max(4, size);
    if (kind === "flak") {
      puff(6, [0.08, 0.08, 0.09], s * 0.25, s * 0.6, 4, 6, 0.5);
      puff(3, [3, 1.6, 0.6], s * 0.15, s * 0.3, 0.25, 10, 0, true, 1);
    } else if (kind === "water" || kind === "skip" || kind === "ship") {
      puff(kind === "skip" ? 8 : 16, [0.9, 0.94, 1], s * 0.2, s * 0.6, 2.2, s * 0.9, -6);
      if (kind === "ship") puff(10, [0.12, 0.12, 0.12], s * 0.3, s * 0.9, 7, 8, 5);
    } else if (kind === "practice") puff(10, [0.95, 0.93, 0.86], s * 0.4, s * 1.4, 2.5, 6, 1);
    else if (kind === "dust") puff(18, [0.55, 0.47, 0.36], s * 0.3, s * 1.2, 5, 9, 2);
    else {
      puff(12, [3.2, 1.6, 0.5], s * 0.2, s * 0.6, 0.5, s * 0.7, 2, true, 1);
      puff(16, [0.16, 0.14, 0.13], s * 0.3, s * 1.1, 6, s * 0.5, 4);
      if (kind === "bomb") puff(10, [0.5, 0.43, 0.34], s * 0.3, s, 4, s * 0.4, 1.5);
    }
    if (this.parts.length > 2400) this.parts.splice(0, this.parts.length - 2400);
  }
  /** Interpolated poses of the plane, foes and shots at render time. */
  poses(now: number): { plane: Pose | null; foes: Map<string, Pose>; shots: Map<number, V3> } {
    const out = { plane: null as Pose | null, foes: new Map<string, Pose>(), shots: new Map<number, V3>() };
    // Server-clock playback (see snapclock.ts): the two snapshots around the render time.
    const dt = clamp((now - (this.lastPoseAt || now)) / 1000, 0, 0.1);
    this.lastPoseAt = now;
    const br = this.clock.bracket(this.clock.time(now, dt), 0.15);
    if (!br) return out;
    const a = { b: br.a },
      c = { b: br.b },
      k = br.a === br.b ? 1 : br.k;
    // Past the newest snapshot (one arrived late): fly on along heading and pitch at speed.
    const late = br.a === br.b && !br.b.paused ? br.ahead : 0;
    const fly = (p: Pose & { v?: number }): Pose => {
      if (!late || !p.v) return { ...p };
      const cp = Math.cos(p.p);
      return { ...p, x: p.x + Math.cos(p.h) * cp * p.v * late, y: p.y + Math.sin(p.p) * p.v * late, z: p.z + Math.sin(p.h) * cp * p.v * late };
    };
    const P = (p: Pose & { v?: number }, q: Pose | undefined): Pose => (late ? fly(p) : q && Math.hypot(p.x - q.x, p.z - q.z) < 300 ? { x: lerp(q.x, p.x, k), y: lerp(q.y, p.y, k), z: lerp(q.z, p.z, k), h: q.h + angle(p.h - q.h) * k, p: lerp(q.p, p.p, k), b: q.b + angle(p.b - q.b) * k } : { ...p });
    if (c.b.plane) out.plane = P(c.b.plane, a.b.plane ?? undefined);
    for (const f of c.b.foes) out.foes.set(f.id, P(f, a.b.foes.find((q) => q.id === f.id)));
    for (const s of c.b.shots) {
      const q = a.b.shots.find((x) => x.id === s.id);
      out.shots.set(s.id, late ? [s.x + s.vx * late, s.y + s.vy * late, s.z + s.vz * late] : q ? [lerp(q.x, s.x, k), lerp(q.y, s.y, k), lerp(q.z, s.z, k)] : [s.x, s.y, s.z]);
    }
    return out;
  }
  ground(x: number, z: number) {
    return this.world ? groundAt(this.world, x, z) : 0;
  }
  /** Keep the camera out of the ground and solids. */
  clear(e: V3): V3 {
    const g = this.ground(e[0], e[2]);
    return [e[0], Math.max(e[1], g + 4), e[2]];
  }
  nextPreview() {
    this.previewNo = (this.previewNo + 1) % MISSIONS.length;
    const def = MISSIONS[[0, 3, 6, 10, 7, 11, 1, 4, 9, 2, 5, 8][this.previewNo]];
    this.setMission(def, worldOf({ mission: def.id, instant: null, seed: 1 }, def));
  }
  /** Where the action is in a mission (targets' centre), for menus and the preview. */
  focusOf(def: MissionDef): V3 {
    const ts = def.targets.length ? def.targets : [{ x: def.start.x, z: def.start.z }];
    const x = ts.reduce((s, t) => s + t.x, 0) / ts.length,
      z = ts.reduce((s, t) => s + t.z, 0) / ts.length;
    return [x, this.ground(x, z), z];
  }
  camFor(b: Bomber | null, plane: Pose | null, shots: Map<number, V3>, now: number, dt: number): Cam & { sight: boolean } {
    const def = this.def;
    const T = now / 1000;
    const smooth = (eye: V3, look: V3, k: number) => {
      if (!this.camEye || !this.camLook) {
        this.camEye = eye;
        this.camLook = look;
      }
      const s = 1 - Math.exp(-dt * k);
      this.camEye = add(this.camEye, sub(eye, this.camEye), s);
      this.camLook = add(this.camLook, sub(look, this.camLook), s);
      return { eye: this.clear(this.camEye), target: this.camLook };
    };
    // Menus and the preview: a slow orbit over the action, or a demo bomber.
    if (!b || !plane || b.phase === "campaign" || b.phase === "briefing" || (b.phase === "debrief" && !b.plane)) {
      if (!def) return { eye: [0, 800, 0], target: [0, 0, 1], up: [0, 1, 0], fov: 55, near: 2, sight: false };
      const f = this.focusOf(def);
      const r = 1500,
        a = T * 0.05;
      const eye = this.clear([f[0] + Math.cos(a) * r, f[1] + 520, f[2] + Math.sin(a) * r]);
      return { eye, target: [f[0], f[1] + 40, f[2]], up: [0, 1, 0], fov: 55, near: 2, sight: false };
    }
    const ax = axes(plane);
    const P: V3 = [plane.x, plane.y, plane.z];
    const big = HEAVY[b.plane!.type].span;
    // Intro: a cinematic sweep past the bomber.
    if (b.phase === "intro") {
      const k = clamp(b.clock / TUNING.intro, 0, 1);
      const side = add(add(P, ax.r, big * (2.4 - k * 1.2)), ax.f, big * (4 - k * 7));
      const eye = this.clear(add(side, [0, 1, 0], big * (0.3 + k * 0.6)));
      this.camEye = null;
      return { eye, target: add(P, ax.f, big * 0.5), up: [0, 1, 0], fov: 50, near: 1, sight: false };
    }
    // Bombsight: look down at the predicted impact (Easy: the server's marker; Hard: no wind).
    if (b.plane!.sight && !b.plane!.down) {
      const aim = b.settings.sight === "hard" ? sightPoint(b.plane!, TUNING.bomb, (x, z) => this.ground(x, z)) : b.plane!.aim;
      const eye: V3 = add(P, [0, -1, 0], 3);
      const tgt: V3 = aim ? [aim.x, this.ground(aim.x, aim.z), aim.z] : add(P, [Math.cos(plane.h) * 300, -plane.y, Math.sin(plane.h) * 300]);
      this.camEye = null;
      return { eye, target: tgt, up: [Math.cos(plane.h), 0, Math.sin(plane.h)], fov: 22, near: 2, sight: true };
    }
    // Bomb cam: follow the latest bomb down (skippable).
    const bc = b.bombCam && shots.get(b.bombCam);
    if (bc) {
      const s = b.shots.find((x) => x.id === b.bombCam)!;
      const v = norm([s.vx, s.vy, s.vz]);
      const eye = this.clear(add(add(bc, v, -18), [0, 1, 0], 6));
      this.camEye = null;
      return { eye, target: add(bc, v, 20), up: [0, 1, 0], fov: 60, near: 0.5, sight: false };
    }
    // Down: watch from a distance (the parachutes and the wreck).
    if (b.plane!.down) {
      const r = big * 9,
        a = T * 0.2;
      return { ...smooth([P[0] + Math.cos(a) * r, P[1] + big * 3, P[2] + Math.sin(a) * r], P, 2), up: [0, 1, 0], fov: 55, near: 1, sight: false };
    }
    if (this.camMode === "cockpit") {
      const L = big * 0.3;
      const eye = add(add(P, ax.f, L), ax.u, big * 0.07);
      this.camEye = null;
      return { eye, target: add(eye, ax.f, 100), up: ax.u, fov: 70, near: 0.3, sight: false };
    }
    if (this.camMode === "cinematic") {
      const a = T * 0.12;
      const r = big * 6;
      return { ...smooth([P[0] + Math.cos(a) * r, P[1] + big * 1.2 + Math.sin(T * 0.3) * big, P[2] + Math.sin(a) * r], P, 1.5), up: [0, 1, 0], fov: 50, near: 1, sight: false };
    }
    // Chase: behind and above; looks a little ahead.
    const flatF = norm([Math.cos(plane.h), 0, Math.sin(plane.h)]);
    const eye = add(add(P, flatF, -big * 2.6), [0, 1, 0], big * 0.75);
    const look = add(P, ax.f, big * 2);
    const c = smooth(eye, look, 6);
    return { ...c, up: [0, 1, 0], fov: 58, near: 1, sight: false };
  }
  /** The gunner's view: from the tail turret along where it points. */
  turretCam(b: Bomber, plane: Pose): Cam {
    const ax = axes(plane);
    const tp = TURRET_POS[b.plane!.type] ?? [-5, 1, 0];
    const eye = add(add(add([plane.x, plane.y, plane.z], ax.f, tp[0]), ax.u, tp[1] + 0.6), ax.r, tp[2]);
    const d = turretDir(plane.h, plane.p, b.plane!.turret.yaw, b.plane!.turret.pitch);
    return { eye, target: add(eye, d, 100), up: [0, 1, 0], fov: 55, near: 0.5 };
  }
  stepFx(b: Bomber, plane: Pose | null, foes: Map<string, Pose>, dt: number, now: number) {
    // Particles.
    for (const p of this.parts) {
      p.age += dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vz *= d;
      p.vy = p.vy * d + p.rise * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }
    this.parts = this.parts.filter((p) => p.age < p.life);
    for (const t of this.tracers) {
      t.t -= dt;
      t.x += t.vx * dt;
      t.y += t.vy * dt;
      t.z += t.vz * dt;
    }
    this.tracers = this.tracers.filter((t) => t.t > 0);
    const R = Math.random;
    const emit = (x: number, y: number, z: number, c: V3, s0: number, s1: number, life: number, addB = false, a = 0.7, rise = 3) => this.parts.push({ x, y, z, vx: (R() - 0.5) * 3, vy: (R() - 0.5) * 2, vz: (R() - 0.5) * 3, age: 0, life, s0, s1, c, a, add: addB, rise, drag: 0.6, seed: R() });
    const smokeTick = now - this.smokeAt > 70;
    if (smokeTick) this.smokeAt = now;
    // Damaged engines smoke; burning engines flame.
    if (plane && b.plane && smokeTick) {
      const ax = axes(plane);
      b.plane.engines.forEach((e, i) => {
        const ep = ENGINE_POS[b.plane!.type][i];
        if (!ep) return;
        const at = add(add(add([plane.x, plane.y, plane.z], ax.f, ep[0] - 1), ax.u, ep[1]), ax.r, ep[2]);
        if (e.fire > 0) {
          emit(at[0], at[1], at[2], [3, 1.4, 0.4], 1.2, 2.5, 0.4, true, 1, 0);
          emit(at[0], at[1], at[2], [0.08, 0.08, 0.08], 2, 9, 4, false, 0.8);
        } else if (e.out || e.hp < 60) emit(at[0], at[1], at[2], e.out ? [0.1, 0.1, 0.1] : [0.45, 0.45, 0.47], 1.5, 7, 3, false, e.out ? 0.7 : 0.4);
      });
      if (b.plane.leak) emit(plane.x - Math.cos(plane.h) * 3, plane.y, plane.z - Math.sin(plane.h) * 3, [0.85, 0.85, 0.9], 1, 5, 2, false, 0.25, 0);
    }
    // Downed fighters trail smoke; burning targets smoke.
    if (smokeTick) {
      for (const f of b.foes) {
        const p = foes.get(f.id);
        if (p && (f.down || f.hp < HEAVY[f.type].hp * 0.4)) emit(p.x, p.y, p.z, f.down ? [0.08, 0.08, 0.08] : [0.4, 0.4, 0.42], 2, 10, 4, false, 0.7);
      }
      for (const t of b.targets)
        if (t.dead && !t.hidden && !TARGET_INFO[t.kind].air && R() < 0.35) {
          emit(t.x + (R() - 0.5) * 10, t.y + 4, t.z + (R() - 0.5) * 10, [0.12, 0.11, 0.1], 6, 30, 9, false, 0.55, 5);
          if (R() < 0.3) emit(t.x, t.y + 2, t.z, [3, 1.3, 0.4], 3, 5, 0.6, true, 0.9, 2);
        }
    }
    // Cosmetic tracers: the turret and any fighter firing.
    if (now - this.gunAt > 80) {
      this.gunAt = now;
      const shoot = (from: V3, dir: V3, sound: number) => {
        const v = 620;
        this.tracers.push({ x: from[0], y: from[1], z: from[2], vx: dir[0] * v + (R() - 0.5) * 12, vy: dir[1] * v + (R() - 0.5) * 12, vz: dir[2] * v + (R() - 0.5) * 12, t: 1.1 });
        if (sound > 0) this.click(2400, 1, 0.05, sound, "bandpass");
      };
      if (plane && b.plane?.turret.firing) {
        const ax = axes(plane);
        const tp = TURRET_POS[b.plane.type] ?? [-5, 1, 0];
        shoot(add(add([plane.x, plane.y, plane.z], ax.f, tp[0]), ax.u, tp[1]), turretDir(plane.h, plane.p, b.plane.turret.yaw, b.plane.turret.pitch), 0.05);
      }
      for (const f of b.foes) {
        const p = foes.get(f.id);
        if (!p || !f.firing || f.down) continue;
        const ax = axes(p);
        shoot(add([p.x, p.y, p.z], ax.f, 5), ax.f, plane && Math.hypot(p.x - plane.x, p.z - plane.z) < 600 ? 0.025 : 0);
      }
    }
  }
  particles(cam: { eye: V3; right: V3; up: V3; fwd: V3 }, b: Bomber | null, plane: Pose | null, shots: Map<number, V3>, now: number) {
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
    const ribbon = (out: number[], pts: V3[], w: number, col: V3, al: number) => {
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i],
          c = pts[i + 1];
        const dir = sub(c, a);
        if (len(dir) < 0.01) continue;
        const side = norm(cross(dir, sub(E, a)));
        const v = (p: V3, s: number, uv: number) => [p[0] + side[0] * s * w, p[1] + side[1] * s * w, p[2] + side[2] * s * w, 0.5, uv, col[0], col[1], col[2], al, 1];
        out.push(...v(a, -1, 0), ...v(c, -1, 0), ...v(c, 1, 1), ...v(a, -1, 0), ...v(c, 1, 1), ...v(a, 1, 1));
      }
    };
    const mood = this.gfx?.mood;
    if (mood)
      for (const c of this.clouds) {
        const d = Math.hypot(c.x - E[0], c.y - E[1], c.z - E[2]);
        if (d > 12000) continue;
        const fade = clamp((d - c.s * 0.25) / (c.s * 0.8), 0, 1);
        if (fade <= 0) continue;
        const v: number[] = [];
        quad(v, [c.x, c.y, c.z], c.s, mood.cloudShade.map((q, i) => lerp(q, mood.cloudLit[i], 0.65)) as V3, 0.8 * fade, 0, (c.x * 0.01) % 6.28);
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
    for (const t of this.tracers) {
      const p: V3 = [t.x, t.y, t.z];
      ribbon(addv, [add(p, norm([t.vx, t.vy, t.vz]), -12), p], 0.3, [3.2, 2.2, 0.8], 1);
    }
    if (b && this.def) {
      // Rockets: a bright exhaust.
      for (const s of b.shots) {
        const at = shots.get(s.id);
        if (at && s.kind === "rocket") quad(addv, at, 1.6, [3.5, 1.8, 0.7], 1, 2);
        if (at && s.kind === "torpedo" && s.running) quad(addv, [at[0], 0.4, at[2]], 3, [0.8, 0.9, 1], 0.6, 2);
      }
      // Searchlight beams at night.
      for (const l of b.lights) {
        if (!l.on) continue;
        const g = this.ground(l.x, l.z) + 4;
        const dir: V3 = [Math.cos(l.h) * Math.cos(l.p), Math.sin(l.p), Math.sin(l.h) * Math.cos(l.p)];
        ribbon(addv, [[l.x, g, l.z], add([l.x, g, l.z], dir, 2400)], 14, [0.9, 0.85, 0.6], 0.16);
      }
      // Training rings (the next ones; done ones vanish).
      const rings = this.def.rings ?? [];
      const done = b.objectives.find((o) => o.id === "rings")?.n ?? 0;
      rings.forEach((r, i) => {
        if (i < done) return;
        const nxt = rings[i + 1] ?? [r[0] + 100, r[1], r[2]];
        const dir = norm([nxt[0] - r[0], 0, nxt[2] - r[2]]);
        const side: V3 = [-dir[2], 0, dir[0]];
        const pts: V3[] = [];
        for (let k = 0; k <= 24; k++) {
          const a = (k / 24) * Math.PI * 2;
          pts.push(add(add([r[0], r[1], r[2]], side, Math.cos(a) * TUNING.ring), [0, 1, 0], Math.sin(a) * TUNING.ring));
        }
        ribbon(addv, pts, i === done ? 2.2 : 1.4, [3, 2.8, 0.4], i === done ? 0.95 : 0.45);
      });
      // Navigator marks: a green beam straight up.
      for (const m of b.marks) {
        const g = this.ground(m.x, m.z);
        ribbon(addv, [[m.x, g, m.z], [m.x, g + 700, m.z]], 5, [0.4, 3, 0.8], 0.5 + 0.2 * Math.sin(now / 200));
      }
    }
    void plane;
    alpha.sort((x, y) => y.d - x.d);
    const flat: number[] = [];
    for (const q of alpha) for (const n of q.v) flat.push(n);
    return { alpha: new Float32Array(flat), add: new Float32Array(addv) };
  }
  mesh(key: string, make: () => Float32Array | { opaque: Float32Array; glass: Float32Array }) {
    const gfx = this.gfx!;
    if (gfx.meshes.has(key)) return key;
    const m = make();
    if (m instanceof Float32Array) gfx.addMesh(key, m);
    else {
      gfx.addMesh(key, m.opaque);
      gfx.addMesh(key + ":glass", m.glass);
    }
    if (!gfx.meshes.has(key)) gfx.addMesh(key, new Float32Array([0, -1e4, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1e4, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0.1, -1e4, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0]));
    return key;
  }
  bodies(b: Bomber | null, plane: Pose | null, foes: Map<string, Pose>, shots: Map<number, V3>, eye: V3, hidePlane: boolean, now: number): BodyDraw[] {
    const out: BodyDraw[] = [];
    const def = this.def;
    if (!def || !this.gfx) return out;
    const far = (x: number, y: number, z: number, r: number) => Math.hypot(x - eye[0], y - eye[1], z - eye[2]) > r;
    const plain = (key: string, x: number, y: number, z: number, h: number, extra: Partial<BodyDraw> = {}) => out.push({ mesh: key, model: modelMatrix(x, y, z, h, 0, 0), ...extra });
    // Places to leave alone.
    for (const a of def.avoid) {
      const key = this.mesh("avoid:" + a.kind, () => avoidMesh(a.kind));
      const y = a.kind === "hospital" ? 0 : this.ground(a.x, a.z);
      if (!far(a.x, y, a.z, 9000)) plain(key, a.x, y, a.z, a.kind === "hospital" ? now / 60000 : 0.4);
    }
    const targets = b ? b.targets : def.targets.map((t, i): TargetView => ({ id: "d" + i, kind: t.kind, group: t.group, x: t.x, y: t.y ?? 0, z: t.z, h: t.h ?? 0, hp: 1, max: 1, dead: false, sink: 0, hidden: !!t.hidden, friendly: !!t.friendly, shield: !!t.shield }));
    for (const t of targets) {
      if (t.hidden || t.kind === "dam" || t.kind === "bridge") continue;
      const info = TARGET_INFO[t.kind];
      const y = b ? t.y : info.ship ? 0 : info.air ? this.ground(t.x, t.z) + (t.y || 300) : this.ground(t.x, t.z) + (t.y || 0);
      if (far(t.x, y, t.z, 9000)) continue;
      if (info.air && t.dead) continue;
      const key = this.mesh("tgt:" + t.kind, () => targetMesh(t.kind));
      out.push({ mesh: key, model: modelMatrix(t.x, y - (info.ship ? t.sink * 14 : 0), t.z, t.h, info.ship ? t.sink * 0.12 : 0, info.ship ? t.sink * 0.25 : 0), scorch: t.dead ? 1 : clamp(1 - t.hp / Math.max(1, t.max), 0, 0.8), glow: t.shield ? 0.5 + 0.2 * Math.sin(now / 200) : 0, accent: ACCENT, shadow: !far(t.x, y, t.z, 700) });
    }
    // The bomber.
    if (b?.plane && plane && !hidePlane && !(b.plane.down && b.clock > 0 && plane.y <= this.ground(plane.x, plane.z) + 2)) {
      const t = b.plane.type;
      const paint = ERA_PAINT[HEAVY[t].era];
      out.push({
        mesh: this.mesh("heavy:" + t, () => heavyMesh(t)),
        model: modelMatrix(plane.x, plane.y, plane.z, plane.h, plane.p, plane.b),
        body: lin(paint.body),
        dark: lin(paint.dark),
        accent: ACCENT,
        pilot: lin([0.55, 0.45, 0.3]),
        hit: clamp(1 - (b.clock - b.plane.hurt) / 0.15, 0, 1) * 0.5,
        scorch: clamp(1 - b.plane.hp / b.plane.max, 0, 0.9),
        glass: true,
        shadow: true,
      });
    }
    for (const f of b?.foes ?? []) {
      const p = foes.get(f.id);
      if (!p || far(p.x, p.y, p.z, 7000)) continue;
      const side = f.side === 1 ? SIDES.pact : SIDES.league;
      const big = HEAVY[f.type].role === "bomber";
      out.push({
        mesh: this.mesh("heavy:" + f.type, () => heavyMesh(f.type)),
        model: modelMatrix(p.x, p.y, p.z, p.h, p.p, p.b),
        body: lin(big ? ERA_PAINT[HEAVY[f.type].era].body : side.body),
        dark: lin(big ? ERA_PAINT[HEAVY[f.type].era].dark : side.dark),
        accent: ACCENT,
        pilot: lin([0.5, 0.45, 0.4]),
        hit: b ? clamp(1 - (b.clock - f.hurt) / 0.15, 0, 1) * 0.5 : 0,
        scorch: f.down ? 1 : clamp(1 - f.hp / HEAVY[f.type].hp, 0, 0.8),
        glass: !far(p.x, p.y, p.z, 600),
        shadow: !far(p.x, p.y, p.z, 400),
      });
    }
    for (const s of b?.shots ?? []) {
      const at = shots.get(s.id);
      if (!at || far(at[0], at[1], at[2], 2500)) continue;
      const v = norm([s.vx, s.vy, s.vz]);
      out.push({ mesh: this.mesh("shot:" + s.kind, () => shotMesh(s.kind)), model: modelMatrix(at[0], at[1], at[2], Math.atan2(v[2], v[0]), Math.asin(clamp(v[1], -1, 1)), s.kind === "skip" ? now / 80 : 0) });
    }
    for (const c of b?.chutes ?? []) {
      if (far(c.x, c.y, c.z, 3000)) continue;
      out.push({ mesh: this.mesh("chute", chuteMesh), model: modelMatrix(c.x, c.y, c.z, c.t * 0.3, 0, Math.sin(c.t * 1.3) * 0.08, c.open ? 1 : 0.25), accent: ACCENT, pilot: lin([0.5, 0.45, 0.3]) });
    }
    return out;
  }
  /** Engine drone: props throb, jets roar; pitch follows the throttle and speed. */
  engineSound(b: Bomber | null, live: boolean) {
    if (this.muted || !this.audio) return;
    const a = this.audio;
    if (!this.engine) {
      const o1 = a.createOscillator(),
        o2 = a.createOscillator(),
        lfo = a.createOscillator(),
        lg = a.createGain(),
        gain = a.createGain(),
        filter = a.createBiquadFilter();
      o1.type = "sawtooth";
      o2.type = "sawtooth";
      o2.detune.value = 9;
      lfo.frequency.value = 18;
      lg.gain.value = 0.35;
      filter.type = "lowpass";
      filter.frequency.value = 300;
      gain.gain.value = 0;
      const am = a.createGain();
      am.gain.value = 0.65;
      lfo.connect(lg).connect(am.gain);
      o1.connect(filter);
      o2.connect(filter);
      filter.connect(am).connect(gain).connect(this.sfxOut());
      o1.start();
      o2.start();
      lfo.start();
      this.engine = { a: o1, b: o2, lfo, lg, gain, filter };
    }
    const p = b?.plane;
    const on = live && p && !p.down;
    const t = a.currentTime;
    const jet = p && HEAVY[p.type].power === "jet";
    const thr = p?.throttle ?? 0;
    const base = jet ? 120 : 52 + (p?.engines.length ?? 1) * 4;
    this.engine.a.frequency.setTargetAtTime(base * (0.8 + thr * 0.5), t, 0.3);
    this.engine.b.frequency.setTargetAtTime(base * (0.8 + thr * 0.5) * 1.5, t, 0.3);
    this.engine.lfo.frequency.setTargetAtTime(jet ? 0.5 : 9 + thr * 14, t, 0.3);
    this.engine.lg.gain.setTargetAtTime(jet ? 0.05 : 0.35, t, 0.3);
    this.engine.filter.frequency.setTargetAtTime(jet ? 900 + thr * 1400 : 260 + thr * 380, t, 0.2);
    const alive = p ? p.engines.filter((e) => !e.out).length / Math.max(1, p.engines.length) : 0;
    this.engine.gain.gain.setTargetAtTime(on ? (0.06 + thr * 0.07) * (0.3 + alive * 0.7) : 0, t, 0.25);
  }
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
    const gfx = this.ensureGfx();
    if (!this.def) {
      if (this.preview || !this.b) this.nextPreview();
    }
    this.vertices = [];
    this.fxv = [];
    this.decals = [];
    const b = this.b;
    const ps = b ? this.poses(now) : { plane: null, foes: new Map<string, Pose>(), shots: new Map<number, V3>() };
    let plane = ps.plane;
    // Preview: a bomber circling the world.
    let demoB: Bomber | null = null;
    if (!b && this.preview && this.def) {
      const f = this.focusOf(this.def);
      const a = now / 9000;
      const r = 900;
      plane = { x: f[0] + Math.cos(a) * r, y: Math.max(f[1] + 380, this.ground(f[0] + Math.cos(a) * r, f[2] + Math.sin(a) * r) + 250), z: f[2] + Math.sin(a) * r, h: a + Math.PI / 2, p: 0, b: 0.25 };
      demoB = this.demoState(plane);
    }
    const sb = b ?? demoB;
    const cam = demoB && plane ? this.previewCam(plane, now) : this.camFor(b, plane, ps.shots, now, dt);
    this.shake *= Math.exp(-dt * 3.5);
    this.flash *= Math.exp(-dt * 5);
    cam.eye = add(cam.eye, [Math.sin(now / 23) * this.shake, Math.sin(now / 31 + 1) * this.shake, Math.sin(now / 27 + 2) * this.shake]);
    if (sb) this.stepFx(sb, plane, ps.foes, dt, now);
    const hidePlane = cam.near < 0.5 && !(sb?.bombCam && ps.shots.get(sb.bombCam));
    if (gfx) {
      gfx.bodies = this.bodies(sb, plane, ps.foes, ps.shots, cam.eye, hidePlane && this.camMode === "cockpit", now);
      gfx.quality = this.gl.quality;
    }
    this.material(0.15);
    const def = this.def;
    const light = def ? jetLighting(LOOK[def.terrain.style] ?? "archipelago", TIME[def.time]) : jetLighting("archipelago", "noon");
    const dyn = new Float32Array(this.vertices);
    const fx = new Float32Array(this.fxv);
    const far = 40000;
    const draws: ViewDraw[] = [];
    const main = camMatrix(w / Math.max(1, h), cam, far);
    if (gfx) gfx.parts.set(cam.eye, this.particles({ eye: cam.eye, right: main.right, up: main.up, fwd: main.fwd }, sb, plane, ps.shots, now));
    draws.push({ rect: [0, 0, w, h], vp: main.vp, eye: cam.eye, dynamic: dyn, fx });
    // Gunner inset (bottom right) while the turret is busy or a gunner phone is aboard.
    let inset: HudRect | null = null;
    const gunnerOn = !!b?.seats.some((s) => s.role === "gunner");
    if (b?.plane && plane && this.inset && b.phase === "play" && !b.plane.down && !cam.sight && (gunnerOn || b.plane.turret.firing || b.plane.turret.target)) {
      const iw = Math.round(w * 0.26),
        ih = Math.round(iw * 0.6);
      const ix = w - iw - Math.round(16 * dpr),
        iy = Math.round(110 * dpr);
      const tc = this.turretCam(b, plane);
      const m = camMatrix(iw / ih, tc, far);
      if (gfx) gfx.parts.set(tc.eye, this.particles({ eye: tc.eye, right: m.right, up: m.up, fwd: m.fwd }, sb, plane, ps.shots, now));
      draws.push({ rect: [ix, iy, iw, ih], vp: m.vp, eye: tc.eye, dynamic: dyn, fx });
      inset = { x: ix / dpr, y: canvas.clientHeight - (iy + ih) / dpr, w: iw / dpr, h: ih / dpr };
    }
    this.gl.lightFocus = plane ? [plane.x, plane.y, plane.z] : (cam.eye.slice() as V3);
    this.view = { eye: cam.eye, target: cam.target, fov: cam.fov, shift: 0 };
    if (gfx) {
      const era = def?.year ?? "1950";
      const film = (b ? b.settings.film : this.film) && FILM[era.slice(0, 4)] ? FILM[era.slice(0, 4)] : { sepia: 0, grain: 0 };
      gfx.frame.sepia = film.sepia;
      gfx.frame.grain = film.grain;
      const p = b?.plane;
      gfx.frame.hurt = p && b.phase === "play" ? clamp(1 - (b.clock - p.hurt) / 0.5, 0, 1) * 0.45 + (p.hp < p.max * 0.3 ? 0.15 + 0.06 * Math.sin(now / 200) : 0) : 0;
      const inCloud = this.clouds.some((c) => Math.hypot(c.x - cam.eye[0], c.y - cam.eye[1], c.z - cam.eye[2]) < c.s * 0.55);
      gfx.frame.white += ((inCloud ? 0.6 : 0) - gfx.frame.white) * (1 - Math.exp(-dt * 6));
      gfx.frame.blur = 0;
      gfx.frame.storm = 0;
      gfx.draws = 0;
      gfx.tris = 0;
      gfx.chunksDrawn = 0;
    }
    const post: Post = { rgbSplit: 0, speedLines: 0, flash: this.flash, vignette: cam.sight ? 0.9 : 0.3, focus: [0.5, 0.5] };
    this.gl.frame(w, h, light, draws, post, now / 1000);
    this.hud(b, main.vp, cam.sight, inset);
    this.engineSound(b, !!b && (b.phase === "play" || b.phase === "intro") && !b.paused);
  };
  /** The preview's pretend state (no server): just enough for the bodies and effects. */
  demoState(plane: Pose): Bomber {
    const def = this.def!;
    return {
      game: "bomber",
      phase: "play",
      mission: def.id,
      instant: null,
      progress: { stars: {}, best: {}, medals: [] },
      signedIn: false,
      settings: { film: this.film, sight: "easy", nudge: true },
      clock: 0,
      paused: false,
      message: "",
      event: 0,
      seats: [],
      plane: { type: def.plane, ...plane, v: 80, throttle: 0.8, engines: Array.from({ length: HEAVY[def.plane].engines }, () => ({ hp: 100, fire: 0, out: false })), fuel: 1, leak: false, hydraulics: 1, hp: 1, max: 1, crew: 2, crewOk: 2, bay: false, bombs: 0, torpedoes: 0, skips: 0, rockets: 0, flares: 0, extinguishers: 0, sight: false, brake: false, rtb: false, ground: false, down: false, auto: false, hurt: -9, turret: { yaw: 0, pitch: 0, firing: false, heat: 0, over: false, human: false, target: null }, escortCd: 0, aim: null, window: { kind: "none", ok: false, cue: "" }, lit: false },
      foes: [],
      targets: def.targets.map((t, i) => ({ id: "d" + i, kind: t.kind, group: t.group, x: t.x, y: TARGET_INFO[t.kind].ship ? 0 : this.ground(t.x, t.z) + (t.y ?? 0), z: t.z, h: t.h ?? 0, hp: 1, max: 1, dead: false, sink: 0, hidden: !!t.hidden, friendly: !!t.friendly, shield: false })),
      shots: [],
      booms: [],
      chutes: [],
      objectives: [],
      radio: [],
      callouts: [],
      marks: [],
      lights: [],
      wind: def.weather.wind,
      result: null,
      checkpoint: false,
      bombCam: 0,
      seed: 1,
    };
  }
  previewCam(plane: Pose, now: number): Cam & { sight: boolean } {
    const ax = axes(plane);
    const big = HEAVY[this.def!.plane].span;
    const a = now / 7000;
    const eye = this.clear(add(add([plane.x, plane.y, plane.z], ax.r, Math.cos(a) * big * 2.6), ax.f, Math.sin(a) * big * 2.6 - big));
    return { eye: add(eye, [0, big * 0.6, 0]), target: [plane.x, plane.y, plane.z], up: [0, 1, 0], fov: 50, near: 1, sight: false };
  }
  /** Markers drawn over the 3D view: targets, the bombsight, rings, fighters, marks, home. */
  hud(b: Bomber | null, vp: number[], sight: boolean, inset: HudRect | null) {
    if (!this.hudCanvas) {
      this.hudCanvas = document.createElement("canvas");
      this.hudCanvas.className = "jhudcanvas bhudcanvas";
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
    this.lastAim = null;
    if (!b || b.phase !== "play" || !b.plane || !this.def) return;
    const proj = (x: number, y: number, z: number): { x: number; y: number } | null => {
      const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12],
        cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13],
        cwv = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
      if (cwv <= 0.1) return null;
      const sx = (cx / cwv) * 0.5 + 0.5,
        sy = 0.5 - (cy / cwv) * 0.5;
      if (sx < -0.1 || sx > 1.1 || sy < -0.1 || sy > 1.1) return null;
      return { x: sx * cw, y: sy * ch };
    };
    const p = b.plane;
    const font = (px: number) => (g.font = `700 ${px}px "Space Grotesk", system-ui, sans-serif`);
    const label = (t: string, x: number, y: number, col: string) => {
      font(12);
      g.fillStyle = "rgba(0,0,0,.55)";
      const tw = g.measureText(t).width;
      g.fillRect(x - tw / 2 - 4, y - 12, tw + 8, 16);
      g.fillStyle = col;
      g.textAlign = "center";
      g.fillText(t, x, y);
    };
    const bracket = (s: { x: number; y: number }, r: number, col: string) => {
      g.strokeStyle = col;
      g.lineWidth = 2;
      const q = r * 0.4;
      for (const [dx, dy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        g.beginPath();
        g.moveTo(s.x + dx * r, s.y + dy * (r - q));
        g.lineTo(s.x + dx * r, s.y + dy * r);
        g.lineTo(s.x + dx * (r - q), s.y + dy * r);
        g.stroke();
      }
    };
    // Targets the open primary objectives still need.
    const want = new Set(b.objectives.filter((o) => o.state === "active").map((o) => this.def!.objectives.find((d) => d.id === o.id)?.group).filter(Boolean) as string[]);
    for (const t of b.targets) {
      if (t.hidden || t.dead) continue;
      const s = proj(t.x, t.y + TARGET_INFO[t.kind].h * 0.5, t.z);
      if (!s) continue;
      const d = Math.hypot(t.x - p.x, t.z - p.z);
      if (t.friendly) {
        bracket(s, 14, "#5aff8c");
        if (d < 6000) label("PROTECT", s.x, s.y - 20, "#5aff8c");
      } else if (want.has(t.group)) {
        bracket(s, clamp(4000 / Math.max(200, d), 9, 24), t.shield ? "#5ad1ff" : "#ff5040");
        label(`${TARGET_INFO[t.kind].name.toUpperCase()} · ${(d / 1000).toFixed(1)} km${t.shield ? " · SHIELDED" : ""}`, s.x, s.y - 26, t.shield ? "#5ad1ff" : "#ffb0a0");
      }
    }
    for (const a of this.def.avoid) {
      const s = proj(a.x, this.ground(a.x, a.z) + 10, a.z);
      if (s && Math.hypot(a.x - p.x, a.z - p.z) < 5000) label("LEAVE ALONE", s.x, s.y, "#9fe0ff");
    }
    for (const f of b.foes) {
      if (f.down || f.wing) continue;
      const s = proj(f.x, f.y, f.z);
      if (!s) continue;
      g.strokeStyle = f.side === 1 ? "#ff5040" : "#5aff8c";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(s.x, s.y - 9);
      g.lineTo(s.x + 8, s.y + 6);
      g.lineTo(s.x - 8, s.y + 6);
      g.closePath();
      g.stroke();
    }
    for (const m of b.marks) {
      const s = proj(m.x, this.ground(m.x, m.z) + 5, m.z);
      if (s) label("NAV MARK · " + m.by.toUpperCase(), s.x, s.y - 14, "#5aff8c");
    }
    if (p.rtb) {
      const s = proj(this.def.home.x, this.ground(this.def.home.x, this.def.home.z) + 30, this.def.home.z);
      if (s) label("HOME", s.x, s.y, "#ebf538");
    }
    // Bombsight: Easy shows the server's predicted impact; Hard shows the no-wind sight only.
    const aim = b.settings.sight === "hard" ? sightPoint(p, TUNING.bomb, (x, z) => this.ground(x, z)) : p.aim;
    if (aim && (sight || p.bay)) {
      const s = proj(aim.x, this.ground(aim.x, aim.z), aim.z);
      if (s) {
        this.lastAim = s;
        g.strokeStyle = sight ? "#ebf538" : "rgba(235,245,56,.8)";
        g.lineWidth = sight ? 2.5 : 2;
        const r = sight ? 26 : 14;
        g.beginPath();
        g.arc(s.x, s.y, r, 0, Math.PI * 2);
        g.moveTo(s.x - r * 2, s.y);
        g.lineTo(s.x - r * 0.5, s.y);
        g.moveTo(s.x + r * 0.5, s.y);
        g.lineTo(s.x + r * 2, s.y);
        g.moveTo(s.x, s.y - r * 2);
        g.lineTo(s.x, s.y - r * 0.5);
        g.moveTo(s.x, s.y + r * 0.5);
        g.lineTo(s.x, s.y + r * 2);
        g.stroke();
        if (sight) label(`IMPACT ${aim.t.toFixed(1)} s${b.settings.sight === "hard" ? " · NO WIND" : ""}`, s.x, s.y + r * 2 + 18, "#ebf538");
      }
    }
    if (inset) {
      g.strokeStyle = p.turret.firing ? "#ebf538" : "rgba(255,255,255,.6)";
      g.lineWidth = 2;
      g.strokeRect(inset.x, inset.y, inset.w, inset.h);
      label(p.turret.human ? "GUNNER" : "AI GUNNER", inset.x + 46, inset.y + 18, "#fff");
      g.strokeStyle = "rgba(235,245,56,.9)";
      g.beginPath();
      g.arc(inset.x + inset.w / 2, inset.y + inset.h / 2, 10, 0, Math.PI * 2);
      g.stroke();
    }
  }
}

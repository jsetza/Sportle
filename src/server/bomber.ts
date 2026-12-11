/**
 * Sportle Bomber Missions on the server: one bomber per room flown by a pilot phone (or the TV
 * keyboard), with an optional gunner phone (rear turret) and navigator phone (map marks). Runs
 * every mission from its data (bombermissions.ts) on the shared 120 Hz loop: flight, engines,
 * fuel, bombs, torpedoes, skip-bombs, rockets, turret and fighter guns, flak, searchlights,
 * fighters, escorts and formation wings, the trigger system, objectives, stars, medals,
 * checkpoints and progress. Phones send held controls ~40 times a second and one-shot presses
 * with ids applied once; screens only draw what this decides.
 *
 * Kid-friendly by design: military targets only, ships list and sink with their crews in the
 * boats, and every crew (ours and theirs) parachutes out.
 */
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HEAVY, HEAVY_TUNING, burnEngine, clearanceAhead, eject, extinguish, flyStep, forward, fuelUse, heavyStep, hurtEngine, newCraft, newEngines, stepChute, velocity, wrapAngle } from "../shared/aircraft.ts";
import type { Chute, Controls, Craft, Engine, FlightEnv, HeavyFrame, HeavyType } from "../shared/aircraft.ts";
import { blastFalloff, diveCue, dropBomb, dropSkip, dropTorpedo, fireRoundDir, flakBurst, flakDamage, gunTick, newGun, sightPoint, skipWindow, stepBomb, stepRounds, stepSkip, stepTorpedo, sweptHit, torpedoWindow } from "../shared/munitions.ts";
import type { Bomb, BombSpec, GunState, HitBody, Round, Skip, Torpedo, V3 } from "../shared/munitions.ts";
import { AVOID_NAMES, ERA_PAINT, TARGET_INFO, TUNING, buildWorld, cleanProgress, clamp, dueTriggers, emptyProgress, groundAt, groundFor, inSolid, nextMission, record, rng, starsFor, turretDir, turretFrom, unlocked } from "../shared/bomber.ts";
import type { Action, Bomber, Boom, Foe, InstantOpts, MissionDef, ObjView, Plane, Progress, Result, Role, Seat, Settings, Solid, TargetDef, TargetInfo, TargetView, TriggerCtx, Weapon, World } from "../shared/bomber.ts";
import { CHAPTERS, ERA_PLANES, INSTANT_TARGETS, MISSIONS, ORDER, instantMission, missionById } from "../shared/bombermissions.ts";
import type { Outfit } from "../shared/types.ts";

const DT = 1 / 120;
const RAD = Math.PI / 180;
const CEILING = 3200;
const randSeed = () => randomBytes(4).readUInt32LE(0) | 0;
const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

// ——————————————————————————— Server-only state ———————————————————————————
const ID_KEYS = ["dropId", "specialId", "flareId", "extId", "escortId", "menuId", "skipId", "markId"] as const;
type IdKey = (typeof ID_KEYS)[number];
/** What one phone (or the TV keyboard) last asked for. */
type SeatIn = {
  lastSeen: number;
  live: boolean;
  mx: number;
  mz: number;
  throttle: number;
  bay: boolean;
  sight: boolean;
  stick: boolean;
  brake: boolean;
  fire: boolean;
  ids: Record<IdKey, number>;
  kbSeq: number;
  /** Joined during a mission: not in it until the next start (its packets are ignored). */
  waiting: boolean;
};
const seatIn = new WeakMap<Seat, SeatIn>();
const freshIds = (): Record<IdKey, number> => ({ dropId: -1, specialId: -1, flareId: -1, extId: -1, escortId: -1, menuId: -1, skipId: -1, markId: -1 });
function S(s: Seat): SeatIn {
  let p = seatIn.get(s);
  if (!p) {
    p = { lastSeen: 0, live: false, mx: 0, mz: 0, throttle: HEAVY_TUNING.startThrottle, bay: false, sight: false, stick: false, brake: false, fire: false, ids: freshIds(), kbSeq: -1, waiting: false };
    seatIn.set(s, p);
  }
  return p;
}

type Tgt = { v: TargetView; def: TargetDef; info: TargetInfo; seg: number; moving: boolean; gone: boolean; solid: Solid | null; attackT: number; warned: boolean; hitBy: Set<Weapon> };
type Fighter = { v: Foe; c: Craft; f: HeavyFrame; gun: GunState; mode: "attack" | "extend" | "form" | "leave"; t: number; target: string; passes: number; off: V3; cover: number };
type Rocket = { id: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number };
type Dropped = { b: Bomb; kind: "bomb" | "practice"; hit: boolean };
type Saved = { data: string };
/** One flight of a mission (rebuilt on start and on a checkpoint retry). */
type Run = {
  def: MissionDef;
  world: World;
  R: () => number;
  frame: HeavyFrame;
  c: Craft;
  engines: Engine[];
  fuel: number;
  hull: number;
  leak: boolean;
  hyd: number;
  ground: boolean;
  takeoffSpeed: number;
  deckEnd: number;
  tgts: Tgt[];
  fighters: Fighter[];
  rounds: Round[];
  bombs: Dropped[];
  torps: (Torpedo & { hit: boolean })[];
  skips: (Skip & { hit: boolean })[];
  rockets: Rocket[];
  fired: Set<string>;
  done: Set<string>;
  failed: Set<string>;
  revealed: Set<string>;
  ring: number;
  avoidHit: boolean;
  drops: number;
  hits: number;
  skipHit: boolean;
  crewOk: boolean;
  downAt: number;
  bailed: boolean;
  completeAt: number;
  failWhy: string;
  flakT: number[];
  aaT: Map<string, number>;
  nextId: number;
  stickT: number;
  gun: GunState;
  ai: { yaw: number; pitch: number; t: number; target: string | null };
  hold: { h: number; y: number } | null;
  rtbWarned: boolean;
  checkpoint: Saved | null;
  litFor: number;
  plan: { stage: string; t: number; key: string; lastDrop: number; ix: number; iz: number; fails: number; shot: boolean };
  flareT: number;
  storm: number;
};
type Internal = { run: Run | null; planner: boolean; account: string | null; saveDirty: boolean; speed: number };
const internal = new WeakMap<Bomber, Internal>();
function I(b: Bomber): Internal {
  let i = internal.get(b);
  if (!i) {
    i = { run: null, planner: false, account: null, saveDirty: false, speed: 1 };
    internal.set(b, i);
  }
  return i;
}
const runOf = (b: Bomber) => I(b).run;

// ——————————————————————————— Messages ———————————————————————————
const say = (b: Bomber, m: string) => {
  b.message = m;
  b.event++;
};
function radio(b: Bomber, who: string, text: string) {
  b.radio.push({ at: r3(b.clock) + b.event * 1e-6, who, text });
  if (b.radio.length > 6) b.radio.splice(0, b.radio.length - 6);
  b.event++;
}
function callout(b: Bomber, text: string, kind: "good" | "bad" | "info" | "big" = "good") {
  b.callouts.push({ at: r3(b.clock) + b.event * 1e-6, text, kind });
  if (b.callouts.length > 12) b.callouts.splice(0, b.callouts.length - 12);
  b.event++;
}
function boom(b: Bomber, run: Run, x: number, y: number, z: number, size: number, kind: Boom["kind"]) {
  b.booms.push({ id: run.nextId++, x: r1(x), y: r1(y), z: r1(z), at: r3(b.clock), size, kind });
  if (b.booms.length > 48) b.booms.splice(0, b.booms.length - 48);
}

// ——————————————————————————— Room state ———————————————————————————
export function newBomber(progress: unknown = null, signedIn = false, seed = randSeed()): Bomber {
  const b: Bomber = {
    game: "bomber",
    phase: "campaign",
    mission: ORDER[0],
    instant: null,
    progress: cleanProgress(progress, ORDER),
    signedIn,
    settings: { film: true, sight: "easy", nudge: true },
    clock: 0,
    paused: false,
    message: "Pick a mission on the map",
    event: 0,
    seats: [],
    plane: null,
    foes: [],
    targets: [],
    shots: [],
    booms: [],
    chutes: [],
    objectives: [],
    radio: [],
    callouts: [],
    marks: [],
    lights: [],
    wind: [0, 0],
    result: null,
    checkpoint: false,
    bombCam: 0,
    seed,
  };
  I(b);
  return b;
}
export const seatOf = (b: Bomber, id: string) => b.seats.find((s) => s.id === id);

/** A phone joins: it takes the role it asks for if free, else the next free one (pilot, gunner, navigator). */
export function addSeat(b: Bomber, id: string, name: string, want: Role | "auto", display: string, outfit: Outfit | string = "", kb = false): Seat {
  const humans = b.seats.filter((s) => !s.kb);
  if (!kb && humans.length >= 3) throw Error("This bomber is full (pilot, gunner and navigator)");
  const free = (r: Role) => !b.seats.some((s) => s.role === r && (!s.kb || kb));
  const order: Role[] = ["pilot", "gunner", "nav"];
  let role: Role | undefined = want !== "auto" && free(want) ? want : order.find(free);
  if (!role) throw Error("Every seat is taken");
  const midFlight = b.phase === "play" || b.phase === "intro";
  // A phone pilot takes over from the TV keyboard (at the next start if a mission is flying).
  if (role === "pilot" && !kb && !midFlight) b.seats = b.seats.filter((s) => !(s.kb && s.role === "pilot"));
  const seat: Seat = { id, name: String(name || (role === "pilot" ? "Pilot" : role === "gunner" ? "Gunner" : "Navigator")).slice(0, 16), role, connected: true, ready: false, kb, auto: false, lag: 0, display, outfit: typeof outfit === "string" ? outfit : "" };
  const p = S(seat);
  p.lastSeen = Date.now();
  // A phone that joins mid-mission waits for the next start (or a checkpoint retry).
  p.waiting = !kb && midFlight;
  seat.ready = !p.waiting;
  b.seats.push(seat);
  say(b, `${seat.name} is aboard as ${roleName(role)}`);
  return seat;
}
export const roleName = (r: Role) => (r === "pilot" ? "pilot" : r === "gunner" ? "tail gunner" : "navigator");
export function removeSeat(b: Bomber, id: string) {
  b.seats = b.seats.filter((s) => s.id !== id);
  b.event++;
}
/** Swap a seat to another free role (from the phone's seat picker). */
export function setRole(b: Bomber, s: Seat, role: unknown) {
  if (role !== "pilot" && role !== "gunner" && role !== "nav") return false;
  if (b.seats.some((q) => q !== s && q.role === role && !q.kb)) return false;
  if (role === "pilot") b.seats = b.seats.filter((q) => !(q.kb && q.role === "pilot"));
  s.role = role;
  b.event++;
  return true;
}
export function setSettings(b: Bomber, o: Record<string, unknown>) {
  if (typeof o.film === "boolean") b.settings.film = o.film;
  if (o.sight === "easy" || o.sight === "hard") b.settings.sight = o.sight;
  if (typeof o.nudge === "boolean") b.settings.nudge = o.nudge;
  b.event++;
}
/** Use the server's own mission planner as the pilot (tests and the smoke check only). */
export function setPlanner(b: Bomber, on: boolean, speed = 1) {
  I(b).planner = on;
  I(b).speed = on ? Math.max(1, Math.min(8, Math.round(speed))) : 1;
}
/** One tick of the server loop (the smoke check's planner may run a few steps per tick). */
export function stepBomberLoop(b: Bomber) {
  const n = I(b).speed;
  for (let k = 0; k < n; k++) stepBomber(b);
}

// ——————————————————————————— Campaign flow ———————————————————————————
export function selectMission(b: Bomber, id: unknown) {
  if (typeof id !== "string" || !missionById(id) || !unlocked(b.progress, ORDER, id)) return false;
  if (b.phase === "play" || b.phase === "intro") return false;
  b.mission = id;
  b.instant = null;
  b.phase = "briefing";
  b.result = null;
  say(b, "Briefing");
  return true;
}
export function selectInstant(b: Bomber, o: Record<string, unknown>) {
  if (b.phase === "play" || b.phase === "intro") return false;
  const map = typeof o.map === "string" && missionById(o.map) && unlocked(b.progress, ORDER, o.map) ? o.map : ORDER[0];
  const era = o.era === "1918" || o.era === "1942" || o.era === "1944" || o.era === "1950" ? o.era : "1942";
  const target = INSTANT_TARGETS.some((t) => t.id === o.target) ? (o.target as InstantOpts["target"]) : "depot";
  b.instant = { map, era, target };
  b.mission = "instant";
  b.phase = "briefing";
  b.result = null;
  say(b, "Instant Action");
  return true;
}
export function toMap(b: Bomber) {
  I(b).run = null;
  b.phase = "campaign";
  b.plane = null;
  b.foes = [];
  b.targets = [];
  b.shots = [];
  b.chutes = [];
  b.objectives = [];
  b.paused = false;
  b.result = null;
  b.checkpoint = false;
  for (const s of b.seats) {
    S(s).waiting = false;
    s.ready = true;
  }
  say(b, "Pick a mission on the map");
}
export const missionDef = (b: Bomber): MissionDef => (b.mission === "instant" && b.instant ? instantMission(b.instant, b.seed) : (missionById(b.mission) ?? MISSIONS[0]));

/** Start the briefed mission: the cinematic flyover first (skippable), then play. */
export function startMission(b: Bomber, seed = b.seed) {
  if (b.phase !== "briefing" && b.phase !== "debrief") return false;
  b.seed = seed;
  const def = missionDef(b);
  I(b).run = buildRun(b, def);
  b.clock = 0;
  b.radio = [];
  b.callouts = [];
  b.booms = [];
  b.chutes = [];
  b.marks = [];
  b.result = null;
  b.paused = false;
  b.checkpoint = false;
  b.phase = "intro";
  if (b.seats.some((s) => s.role === "pilot" && !s.kb)) b.seats = b.seats.filter((s) => !(s.kb && s.role === "pilot"));
  for (const s of b.seats) {
    const p = S(s);
    p.waiting = false;
    s.ready = true;
    p.throttle = HEAVY_TUNING.startThrottle;
    p.bay = false;
    p.ids = { ...p.ids };
  }
  b.wind = [...def.weather.wind];
  publish(b);
  say(b, def.intro);
  return true;
}
export function skipIntro(b: Bomber) {
  if (b.phase !== "intro") return false;
  b.phase = "play";
  const run = runOf(b)!;
  fireTriggers(b, run);
  say(b, missionDef(b).title);
  return true;
}
/** Try again: from the last checkpoint if there is one (and asked), else from the start. */
export function retry(b: Bomber, fromCheckpoint: boolean) {
  const run = runOf(b);
  if (b.phase !== "debrief" && b.phase !== "play") return false;
  if (fromCheckpoint && run?.checkpoint) {
    restore(b, run, run.checkpoint);
    b.phase = "play";
    b.result = null;
    b.paused = false;
    if (b.seats.some((s) => s.role === "pilot" && !s.kb)) b.seats = b.seats.filter((s) => !(s.kb && s.role === "pilot"));
    for (const s of b.seats) {
      S(s).waiting = false;
      s.ready = true;
    }
    radio(b, "Navigator", "Back on course from the checkpoint.");
    return true;
  }
  b.phase = "briefing";
  return startMission(b);
}
export function pauseBomber(b: Bomber, on: boolean) {
  if (b.phase !== "play" && b.phase !== "intro") return;
  b.paused = on;
  say(b, on ? "Paused" : "Flying");
}

// ——————————————————————————— Building a run ———————————————————————————
function solidFor(world: World, t: TargetDef): Solid | null {
  if (t.kind !== "bridge" && t.kind !== "dam") return null;
  let best: Solid | null = null,
    bd = 80;
  for (const o of world.solids) {
    if (o.kind !== t.kind) continue;
    const d = Math.hypot(o.x - t.x, o.z - t.z);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best;
}
function targetY(world: World, t: TargetDef, info: TargetInfo, x: number, z: number) {
  if (t.kind === "bridge" || t.kind === "dam") return t.y ?? groundAt(world, x, z);
  if (info.ship) return 0;
  return groundAt(world, x, z) + (t.y ?? 0);
}
function buildRun(b: Bomber, def: MissionDef): Run {
  const world = buildWorld(def.id === "instant" ? `instant:${b.instant?.map}:${def.solids?.length ?? 0}:${b.seed}` : def.id, def.terrain, def.solids ?? []);
  const frame = HEAVY[def.plane];
  const R = rng(b.seed ^ 0x5bd1e995);
  const s = def.start;
  const onGround = !!s.ground;
  const c = newCraft(s.x, onGround ? s.y + 2 : s.y, s.z, s.h, onGround ? 0 : s.v || frame.cruise);
  const home = def.targets.find((t) => t.friendly && t.group === "home");
  const tgts: Tgt[] = def.targets.map((t, k) => {
    const info = TARGET_INFO[t.kind];
    return {
      def: t,
      info,
      seg: 0,
      moving: false,
      gone: false,
      solid: solidFor(world, t),
      attackT: 0,
      warned: false,
      hitBy: new Set(),
      v: { id: `t${k}`, kind: t.kind, group: t.group, x: t.x, y: targetY(world, t, info, t.x, t.z), z: t.z, h: t.h ?? 0, hp: info.hp, max: info.hp, dead: false, sink: 0, hidden: !!t.hidden, friendly: !!t.friendly, shield: !!t.shield },
    };
  });
  const run: Run = {
    def,
    world,
    R,
    frame,
    c,
    engines: newEngines(frame),
    fuel: 1,
    hull: frame.hp,
    leak: false,
    hyd: 1,
    ground: onGround,
    takeoffSpeed: frame.min * 1.15,
    deckEnd: s.ground === "deck" && home ? home.x + 95 : s.x + 1400,
    tgts,
    fighters: [],
    rounds: [],
    bombs: [],
    torps: [],
    skips: [],
    rockets: [],
    fired: new Set(),
    done: new Set(),
    failed: new Set(),
    revealed: new Set(),
    ring: 0,
    avoidHit: false,
    drops: 0,
    hits: 0,
    skipHit: false,
    crewOk: true,
    downAt: -1,
    bailed: false,
    completeAt: -1,
    failWhy: "",
    flakT: def.flak.map(() => 0),
    aaT: new Map(),
    nextId: 1,
    stickT: 0,
    gun: newGun(),
    ai: { yaw: 0, pitch: 0, t: 0, target: null },
    hold: null,
    rtbWarned: false,
    checkpoint: null,
    litFor: 0,
    plan: { stage: "", t: 0, key: "", lastDrop: -9, ix: 0, iz: 0, fails: 0, shot: false },
    flareT: 0,
    storm: 0,
  };
  const p: Plane = {
    type: def.plane,
    x: c.x,
    y: c.y,
    z: c.z,
    h: c.h,
    p: 0,
    b: 0,
    v: c.v,
    throttle: HEAVY_TUNING.startThrottle,
    engines: run.engines,
    fuel: 1,
    leak: false,
    hydraulics: 1,
    hp: frame.hp,
    max: frame.hp,
    crew: frame.crew,
    crewOk: frame.crew,
    bay: false,
    bombs: def.load.bombs,
    torpedoes: def.load.torpedoes ?? 0,
    skips: def.load.skips ?? 0,
    rockets: def.load.rockets ?? 0,
    flares: TUNING.flares[frame.era],
    extinguishers: TUNING.extinguishers,
    sight: false,
    brake: false,
    rtb: false,
    ground: onGround,
    down: false,
    auto: false,
    hurt: 0,
    turret: { yaw: 0, pitch: 0, firing: false, heat: 0, over: false, human: false, target: null },
    escortCd: 0,
    aim: null,
    window: { kind: "none", ok: false, cue: "" },
    lit: false,
  };
  b.plane = p;
  b.foes = [];
  if (def.waves.start) spawnWave(b, run, def.waves.start);
  return run;
}
/** The flight world: ground (and any standing solid), a wide arena and a ceiling. */
function envFor(run: Run, y: number): FlightEnv {
  return { ground: groundFor(run.world, y, (o) => !deadSolid(run, o)), cx: 0, cz: 0, radius: 4600, ceiling: CEILING };
}
const deadSolid = (run: Run, o: Solid) => run.tgts.some((t) => t.solid === o && t.v.dead && t.def.kind === "bridge");
const groundFn = (run: Run) => groundFor(run.world, 1e9, (o) => !deadSolid(run, o));

// ——————————————————————————— Checkpoints ———————————————————————————
function save(b: Bomber, run: Run): Saved {
  const data = {
    clock: b.clock,
    c: run.c,
    engines: run.engines,
    fuel: run.fuel,
    hull: run.hull,
    leak: run.leak,
    hyd: run.hyd,
    tgts: run.tgts.map((t) => ({ v: t.v, seg: t.seg, moving: t.moving, gone: t.gone, attackT: t.attackT })),
    fired: [...run.fired],
    done: [...run.done],
    failed: [...run.failed],
    revealed: [...run.revealed],
    ring: run.ring,
    avoidHit: run.avoidHit,
    drops: run.drops,
    hits: run.hits,
    skipHit: run.skipHit,
    ammo: { bombs: b.plane!.bombs, torpedoes: b.plane!.torpedoes, skips: b.plane!.skips, rockets: b.plane!.rockets, flares: b.plane!.flares, ext: b.plane!.extinguishers },
    friends: run.fighters.filter((f) => f.v.side === 0 && !f.v.down).map((f) => ({ v: f.v, c: f.c, type: f.f.id, mode: f.mode, off: f.off })),
  };
  return { data: JSON.stringify(data) };
}
function restore(b: Bomber, run: Run, s: Saved) {
  const d = JSON.parse(s.data);
  b.clock = d.clock;
  Object.assign(run.c, d.c);
  run.engines.splice(0, run.engines.length, ...d.engines);
  run.fuel = d.fuel;
  run.hull = Math.max(d.hull, run.frame.hp * 0.5);
  run.leak = d.leak;
  run.hyd = d.hyd;
  d.tgts.forEach((t: { v: TargetView; seg: number; moving: boolean; gone: boolean; attackT: number }, k: number) => {
    Object.assign(run.tgts[k].v, t.v);
    run.tgts[k].seg = t.seg;
    run.tgts[k].moving = t.moving;
    run.tgts[k].gone = t.gone;
    run.tgts[k].attackT = t.attackT;
  });
  run.fired = new Set(d.fired);
  run.done = new Set(d.done);
  run.failed = new Set(d.failed);
  run.revealed = new Set(d.revealed);
  run.ring = d.ring;
  run.avoidHit = d.avoidHit;
  run.drops = d.drops;
  run.hits = d.hits;
  run.skipHit = d.skipHit;
  const p = b.plane!;
  Object.assign(p, { bombs: d.ammo.bombs, torpedoes: d.ammo.torpedoes, skips: d.ammo.skips, rockets: d.ammo.rockets, flares: d.ammo.flares, extinguishers: d.ammo.ext, down: false, auto: false, bay: false });
  p.engines = run.engines;
  run.fighters = d.friends.map((f: { v: Foe; c: Craft; type: HeavyType; mode: Fighter["mode"]; off: V3 }) => ({ v: f.v, c: f.c, f: HEAVY[f.type], gun: newGun(), mode: f.mode, t: 0, target: "", passes: 0, off: f.off, cover: 0 }));
  run.rounds = [];
  run.bombs = [];
  run.torps = [];
  run.skips = [];
  run.rockets = [];
  run.downAt = -1;
  run.bailed = false;
  run.completeAt = -1;
  run.failWhy = "";
  run.ground = false;
  run.hold = null;
  run.plan = { stage: "", t: 0, key: "", lastDrop: -9, ix: 0, iz: 0, fails: 0, shot: false };
  b.chutes = [];
  for (const s of b.seats) {
    S(s).bay = false;
  }
  publish(b);
}

// ——————————————————————————— Input ———————————————————————————
export function bomberFieldsOk(a: Record<string, unknown>) {
  for (const k of ID_KEYS) if (a[k] !== undefined && (!Number.isSafeInteger(a[k]) || (a[k] as number) < 0)) return false;
  for (const k of ["bay", "sight", "stick", "brake", "fire", "touch"]) if (a[k] !== undefined && typeof a[k] !== "boolean") return false;
  for (const k of ["mx", "mz"]) if (typeof a[k] !== "number" || !Number.isFinite(a[k]) || Math.abs(a[k] as number) > 1) return false;
  if (a.throttle !== undefined && (typeof a.throttle !== "number" || !Number.isFinite(a.throttle) || a.throttle < 0 || a.throttle > 1)) return false;
  return true;
}
/**
 * Apply one validated packet from a seat. The pilot sends stick (mx bank, mz pitch + = dive),
 * throttle, bay, bombsight, dive brake, held stick-drop and presses; the gunner sends the turret
 * (mx yaw, mz pitch, −1..1) and fire; the navigator sends a map mark (mx, mz = x, z / 5 km).
 * Returns false for a seat that isn't in this mission (joined mid-flight).
 */
export function bomberInput(b: Bomber, s: Seat, i: Record<string, any>, now = Date.now()) {
  const p = S(s);
  p.lastSeen = now;
  const live = s.kb || i.touch === true || (i.sensors === true && i.calibrated === true);
  if (!s.connected || (s.auto && live)) b.event++;
  s.connected = true;
  p.live = live;
  if (live) s.auto = false;
  if (Number.isFinite(i.t)) s.lag += (clamp(now - i.t, 0, 2000) - s.lag) * 0.1;
  const fresh = (key: IdKey) => {
    const v = i[key];
    if (typeof v !== "number" || v <= p.ids[key]) return false;
    p.ids[key] = v;
    return true;
  };
  if (p.waiting) {
    for (const k of ID_KEYS) fresh(k);
    return false;
  }
  p.mx = clamp(i.mx ?? 0, -1, 1);
  p.mz = clamp(i.mz ?? 0, -1, 1);
  p.fire = i.fire === true;
  if (s.role === "pilot") {
    if (typeof i.throttle === "number") p.throttle = clamp(i.throttle, 0, 1);
    p.bay = i.bay === true;
    p.sight = i.sight === true;
    p.stick = i.stick === true;
    p.brake = i.brake === true;
  }
  const run = runOf(b);
  const flying = !!run && b.phase === "play" && !b.paused && !b.plane?.down;
  if (fresh("menuId") && (b.phase === "play" || b.phase === "intro")) pauseBomber(b, !b.paused);
  if (fresh("skipId")) {
    if (b.phase === "intro") skipIntro(b);
    else if (b.bombCam) b.bombCam = 0;
  }
  if (s.role === "pilot") {
    if (fresh("dropId") && flying) dropOne(b, run!);
    if (fresh("specialId") && flying) special(b, run!);
    if (fresh("flareId") && flying) flares(b, run!);
    if (fresh("extId") && flying) useExtinguisher(b, run!);
    if (fresh("escortId") && flying) coverMe(b, run!);
  } else {
    for (const k of ["dropId", "specialId", "flareId", "extId"] as const) fresh(k);
    if (fresh("escortId") && flying) coverMe(b, run!);
  }
  if (fresh("markId") && s.role === "nav" && run) {
    b.marks.push({ id: run.nextId++, x: Math.round(p.mx * 5000), z: Math.round(p.mz * 5000), at: r3(b.clock), by: s.name });
    if (b.marks.length > 3) b.marks.splice(0, b.marks.length - 3);
    radio(b, "Navigator", "Target marked on the bombsight.");
  }
  return true;
}
/** A phone that rejoins (reload) starts its press counters again. */
export function resetIds(s: Seat) {
  S(s).ids = freshIds();
}
/** The TV keyboard flies the bomber while no pilot phone is aboard. Sequence numbers only go up. */
export function bomberKeyboard(b: Bomber, i: Record<string, any>, now = Date.now()) {
  if (!Number.isSafeInteger(i.seq) || !bomberFieldsOk(i)) return false;
  let s = b.seats.find((q) => q.kb);
  const phone = b.seats.find((q) => q.role === "pilot" && !q.kb && q.connected);
  if (phone) return false;
  if (!s) {
    b.seats = b.seats.filter((q) => !(q.role === "pilot" && !q.kb));
    s = addSeat(b, "kb", "Keyboard", "pilot", "tv", "", true);
  }
  const p = S(s);
  if (i.seq <= p.kbSeq) return false;
  p.kbSeq = i.seq;
  return bomberInput(b, s, { ...i, t: now, sensors: true, calibrated: true }, now);
}
export function resetKeyboard(b: Bomber) {
  const s = b.seats.find((q) => q.kb);
  if (s) {
    S(s).kbSeq = -1;
    S(s).ids = freshIds();
  }
}
const liveSeat = (s: Seat, now: number) => s.connected && now - S(s).lastSeen < 2000 && S(s).live && !S(s).waiting;
/** Phones that went quiet: mark them away; the pilot's autopilot holds course until it's back. */
export function bomberAway(b: Bomber, now = Date.now()) {
  for (const s of b.seats) {
    if (s.connected && now - S(s).lastSeen > TUNING.awayMs) {
      s.connected = false;
      b.event++;
    }
    const auto = (b.phase === "play" || b.phase === "intro") && !liveSeat(s, now);
    if (auto !== s.auto) {
      s.auto = auto;
      if (auto && s.role === "pilot") say(b, `${s.name}'s ${s.kb ? "keyboard" : "phone"} isn't live · the autopilot holds course until it's back`);
      else if (auto && s.role === "gunner") say(b, "The gunner's phone isn't live · the AI gunner takes the turret");
      else b.event++;
    }
  }
}
export function bomberBackground(b: Bomber, s: Seat) {
  s.connected = false;
  S(s).lastSeen = 0;
  if (b.phase === "play" || b.phase === "intro") s.auto = true;
  b.event++;
}
export const bomberLive = (s: Seat, now = Date.now()) => liveSeat(s, now);

// ——————————————————————————— Weapons ———————————————————————————
function altOf(run: Run) {
  return run.c.y - groundAt(run.world, run.c.x, run.c.z);
}
function bombSpec(run: Run): BombSpec {
  return run.def.load.practice ? TUNING.practice : TUNING.bomb;
}
function dropOne(b: Bomber, run: Run) {
  const p = b.plane!;
  if (run.ground) return false;
  if (!p.bay) {
    callout(b, "OPEN THE BOMB BAY", "info");
    return false;
  }
  if (p.bombs <= 0) {
    callout(b, "BOMB BAY EMPTY", "info");
    return false;
  }
  p.bombs--;
  const kind = run.def.load.practice ? "practice" : "bomb";
  const bomb = dropBomb(run.nextId++, "plane", 0, run.c);
  run.bombs.push({ b: bomb, kind, hit: false });
  run.drops++;
  b.bombCam = bomb.id;
  if (run.bombs.length === 1 || b.clock - run.stickT > 1.2) callout(b, "BOMBS AWAY!", "info");
  run.stickT = b.clock;
  return true;
}
function special(b: Bomber, run: Run) {
  const p = b.plane!;
  const sp = run.def.special;
  if (run.ground) return false;
  if (sp === "torpedo" || (p.torpedoes > 0 && sp !== "rockets" && sp !== "skip")) {
    if (p.torpedoes <= 0) return callout(b, "NO TORPEDOES LEFT", "info"), false;
    p.torpedoes--;
    const alt = run.c.y - Math.max(0, groundAt(run.world, run.c.x, run.c.z));
    const t = dropTorpedo(run.nextId++, "plane", run.c, alt, TUNING.torpedo);
    run.torps.push({ ...t, hit: false });
    run.drops++;
    if (!t.good) {
      const w = torpedoWindow(alt, run.c.v, run.c.p, TUNING.torpedo);
      callout(b, w.why === "HIGH" ? "TOO HIGH: IT WILL BREAK UP" : w.why === "FAST" ? "TOO FAST: IT WILL BREAK UP" : "TOO STEEP: IT WILL BREAK UP", "bad");
    } else callout(b, "TORPEDO AWAY!", "info");
    return true;
  }
  if (sp === "skip") {
    if (p.skips <= 0) return callout(b, "NO BOUNCING BOMBS LEFT", "info"), false;
    p.skips--;
    const s = dropSkip(run.nextId++, "plane", run.c);
    run.skips.push({ ...s, hit: false });
    run.drops++;
    b.bombCam = s.id;
    callout(b, "BOMB AWAY: SKIPPING!", "info");
    return true;
  }
  if (sp === "rockets" || p.rockets > 0) {
    if (p.rockets <= 0) return callout(b, "NO ROCKETS LEFT", "info"), false;
    p.rockets--;
    const f = forward(run.c);
    const v = velocity(run.c);
    const side = p.rockets % 2 ? 1 : -1;
    const rx = -Math.sin(run.c.h) * side * run.frame.span * 0.25,
      rz = Math.cos(run.c.h) * side * run.frame.span * 0.25;
    const sp2 = TUNING.rocket.speed;
    run.rockets.push({ id: run.nextId++, x: run.c.x + rx + f[0] * 4, y: run.c.y - 0.8 + f[1] * 4, z: run.c.z + rz + f[2] * 4, vx: v[0] + f[0] * sp2, vy: v[1] + f[1] * sp2, vz: v[2] + f[2] * sp2, t: 0 });
    return true;
  }
  return false;
}
function flares(b: Bomber, run: Run) {
  const p = b.plane!;
  if (p.flares <= 0) return callout(b, run.frame.era === "1950" ? "NO FLARES LEFT" : "NO FLARES IN THIS ERA", "info"), false;
  p.flares--;
  run.flareT = 1.2;
  boom(b, run, run.c.x, run.c.y - 4, run.c.z, 6, "hit");
  let n = 0;
  for (const f of run.fighters)
    if (f.v.side === 1 && !f.v.down && f.mode === "attack" && dist3(f.c, run.c) < 1100) {
      f.mode = "extend";
      f.t = 6;
      n++;
    }
  callout(b, n ? "FLARES! THEY BREAK OFF" : "FLARES!", "info");
  return true;
}
function useExtinguisher(b: Bomber, run: Run) {
  const p = b.plane!;
  if (!run.engines.some((e) => e.fire > 0)) return callout(b, "NO FIRE TO PUT OUT", "info"), false;
  if (p.extinguishers <= 0) return callout(b, "EXTINGUISHERS EMPTY", "bad"), false;
  p.extinguishers--;
  extinguish(run.engines);
  callout(b, "FIRE OUT!", "good");
  b.event++;
  return true;
}
function coverMe(b: Bomber, run: Run) {
  const p = b.plane!;
  const escorts = run.fighters.filter((f) => f.v.side === 0 && !f.v.wing && !f.v.down);
  if (!escorts.length) return radio(b, "Radio", "No escorts with us on this one."), false;
  if (p.escortCd > 0) return radio(b, "Escort", `Still busy! Give us ${Math.ceil(p.escortCd)} seconds.`), false;
  p.escortCd = TUNING.escortCooldown;
  for (const e of escorts) e.cover = 12;
  radio(b, "Escort", "On our way, big friend! Covering your tail.");
  return true;
}

// ——————————————————————————— Damage ———————————————————————————
function hurtPlane(b: Bomber, run: Run, amount: number, how: "flak" | "gun") {
  const p = b.plane!;
  if (p.down || amount <= 0) return;
  run.hull = Math.max(0, run.hull - amount);
  p.hurt = r3(b.clock);
  const R = run.R;
  if (R() < (how === "flak" ? 0.45 : 0.25)) {
    const e = run.engines[Math.floor(R() * run.engines.length)];
    const was = e.out;
    if (hurtEngine(e, amount * (how === "flak" ? 3 : 4), R())) callout(b, "ENGINE FIRE!", "bad");
    else if (!was && e.out) callout(b, "ENGINE OUT!", "bad");
  }
  if (!run.leak && R() < 0.04 * Math.min(3, amount / 3)) {
    run.leak = true;
    callout(b, "FUEL LEAK!", "bad");
  }
  if (R() < 0.05 * Math.min(3, amount / 3)) run.hyd = Math.max(0.2, run.hyd - 0.25);
  b.event++;
  if (run.hull <= 0) planeDown(b, run, how === "flak" ? "Flak brought the bomber down" : "Fighters brought the bomber down");
}
function planeDown(b: Bomber, run: Run, why: string) {
  const p = b.plane!;
  if (p.down) return;
  p.down = true;
  run.downAt = b.clock;
  run.crewOk = false;
  run.failWhy = why;
  boom(b, run, run.c.x, run.c.y, run.c.z, 14, "plane");
  callout(b, "BAIL OUT! BAIL OUT!", "bad");
  radio(b, "Pilot", "Everybody out! Chutes open!");
}
/** Distance (m) from a blast to a target's edge: boxes for bridges and dams, circles otherwise. */
function edgeDist(t: Tgt, x: number, y: number, z: number) {
  if (t.solid) {
    const o = t.solid;
    const dx = x - o.x,
      dz = z - o.z;
    const c = Math.cos(-o.yaw),
      s = Math.sin(-o.yaw);
    const lx = dx * c - dz * s,
      lz = dx * s + dz * c;
    const ex = Math.max(0, Math.abs(lx) - o.hx),
      ez = Math.max(0, Math.abs(lz) - o.hz),
      ey = Math.max(0, Math.abs(y - o.y) - o.hy - 10);
    return Math.hypot(ex, ez, ey);
  }
  const dy = t.info.air ? y - t.v.y : 0;
  return Math.max(0, Math.hypot(x - t.v.x, dy, z - t.v.z) - t.info.r);
}
const targetable = (t: Tgt) => !t.v.dead && !t.v.hidden && !t.gone;
/** A blast: damage every target in reach (never friendly ones or places to leave alone). Returns damage dealt. */
function blast(b: Bomber, run: Run, x: number, y: number, z: number, damage: number, radius: number, weapon: Weapon) {
  let dealt = 0;
  for (const t of run.tgts) {
    if (!targetable(t) || t.v.friendly) continue;
    if (t.info.air && weapon === "bomb") continue;
    const d = edgeDist(t, x, y, z);
    if (d >= radius) continue;
    const mul = t.info.weak[weapon] ?? 1;
    if (t.v.shield) {
      if (mul > 0) callout(b, "SHIELDED: TAKE THE TOWERS FIRST", "info");
      continue;
    }
    const dmg = damage * mul * blastFalloff(d, radius);
    if (dmg <= 0) continue;
    dealt += dmg;
    t.hitBy.add(weapon);
    damageTarget(b, run, t, dmg, weapon);
  }
  for (const a of run.def.avoid)
    if (!run.avoidHit && Math.hypot(x - a.x, z - a.z) < a.r + radius * 0.5) {
      run.avoidHit = true;
      callout(b, `CAREFUL! LEAVE ${AVOID_NAMES[a.kind].toUpperCase()} ALONE`, "bad");
      radio(b, "Navigator", `That was too close to ${AVOID_NAMES[a.kind]}. Nobody was hurt, but the bonus is gone.`);
    }
  return dealt;
}
function damageTarget(b: Bomber, run: Run, t: Tgt, dmg: number, weapon: Weapon) {
  t.v.hp = Math.max(0, t.v.hp - dmg);
  b.event++;
  if (t.v.hp > 0) return;
  t.v.dead = true;
  t.moving = false;
  const size = t.info.ship ? 18 : t.def.kind === "dam" ? 30 : t.info.air ? 8 : 12;
  boom(b, run, t.v.x, t.v.y + t.info.h * 0.5, t.v.z, size, t.info.ship ? "ship" : "dust");
  if (t.def.kind === "balloon") b.chutes.push(eject(`bc${t.v.id}`, { x: t.v.x, y: t.v.y, z: t.v.z, h: 0, p: 0, b: 0, v: 0, g: 1, boost: 0 }, 2));
  callout(b, t.def.kind === "dam" ? "THE DAM IS BREACHED!" : t.def.kind === "bridge" ? "BRIDGE DOWN!" : t.info.ship ? "SHIP SINKING: CREW TO THE BOATS" : "TARGET DESTROYED!", "good");
  if (weapon === "skip" && t.def.kind === "dam") run.skipHit = true;
}
function dist3(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

// ——————————————————————————— Triggers and objectives ———————————————————————————
function groupCount(run: Run, g: string) {
  const ts = run.tgts.filter((t) => t.def.group === g || t.def.tag === g);
  return { dead: ts.filter((t) => t.v.dead).length, total: ts.length };
}
function ctxFor(b: Bomber, run: Run): TriggerCtx {
  return {
    clock: b.clock,
    group: (g) => groupCount(run, g),
    inZone: (x, z, r) => Math.hypot(run.c.x - x, run.c.z - z) < r && !run.ground,
    reached: (g, x, z, r) => run.tgts.some((t) => t.def.group === g && !t.v.dead && Math.hypot(t.v.x - x, t.v.z - z) < r),
    done: (id) => run.done.has(id),
    hp: run.hull / run.frame.hp,
  };
}
function fireTriggers(b: Bomber, run: Run) {
  for (const t of dueTriggers(run.def.triggers, run.fired, ctxFor(b, run))) for (const a of t.then) act(b, run, a);
}
function act(b: Bomber, run: Run, a: Action) {
  const group = (g: string) => run.tgts.filter((t) => t.def.group === g || t.def.tag === g);
  switch (a.do) {
    case "radio":
      return radio(b, a.who, a.text);
    case "spawn": {
      const w = run.def.waves[a.wave];
      if (w) spawnWave(b, run, w);
      return;
    }
    case "show":
      for (const t of group(a.group)) t.v.hidden = false;
      b.event++;
      return;
    case "objective":
      run.revealed.add(a.id);
      b.event++;
      return;
    case "move":
      for (const t of group(a.group)) if (t.def.path && !t.v.dead) t.moving = true;
      return;
    case "halt":
      for (const t of group(a.group)) t.moving = false;
      return;
    case "unshield":
      for (const t of group(a.group)) t.v.shield = false;
      b.event++;
      return;
    case "checkpoint":
      if (!b.plane!.down) {
        run.checkpoint = save(b, run);
        b.checkpoint = true;
        callout(b, "CHECKPOINT", "info");
      }
      return;
    case "callout":
      return callout(b, a.text, "big");
    case "fail":
      if (run.completeAt < 0 && !run.failWhy) {
        run.failWhy = a.why;
        run.completeAt = b.clock;
        callout(b, a.why.toUpperCase(), "bad");
      }
      return;
    case "launch": {
      for (const t of group(a.group)) {
        if (t.v.dead || t.gone) continue;
        t.gone = true;
        t.v.hidden = true;
        const c = newCraft(t.v.x, t.v.y + 25, t.v.z, Math.atan2(run.c.z - t.v.z, run.c.x - t.v.x), HEAVY[a.type].cruise);
        addFighter(b, run, a.type, 1, c, false);
      }
      b.event++;
      return;
    }
  }
}
function spawnWave(b: Bomber, run: Run, w: NonNullable<MissionDef["waves"][string]>) {
  const c = run.c;
  for (const g of w.fighters ?? [])
    for (let k = 0; k < g.n; k++) {
      const d = g.dist ?? 1000;
      const ang = c.h + (g.from === "ahead" ? 0 : g.from === "left" ? -Math.PI / 2 : g.from === "right" ? Math.PI / 2 : Math.PI) + (k - (g.n - 1) / 2) * 0.18;
      const x = clamp(c.x + Math.cos(ang) * d, -4400, 4400),
        z = clamp(c.z + Math.sin(ang) * d, -4400, 4400);
      const y = Math.max(c.y + 120, groundAt(run.world, x, z) + 200);
      addFighter(b, run, g.type, 1, newCraft(x, y, z, Math.atan2(c.z - z, c.x - x), HEAVY[g.type].cruise), false);
    }
  const escortType: HeavyType = run.frame.era === "1918" ? "hornet" : run.frame.era === "1950" ? "dart" : "gadfly";
  for (let k = 0; k < (w.escorts ?? 0); k++) {
    const off: V3 = [-60 - k * 30, 70 + k * 20, k % 2 ? 90 : -90];
    const f = addFighter(b, run, escortType, 0, newCraft(c.x - 80, c.y + 70, c.z + (k % 2 ? 90 : -90), c.h, HEAVY[escortType].cruise), false);
    f.off = off;
    f.mode = "form";
  }
  for (let k = 0; k < (w.wings ?? 0); k++) {
    const off: V3 = [-70 - k * 20, -10 + k * 15, k % 2 ? 85 : -85];
    const f = addFighter(b, run, run.def.plane, 0, newCraft(c.x + off[0], c.y + off[1], c.z + off[2], c.h, c.v), true);
    f.off = off;
    f.mode = "form";
  }
}
function addFighter(b: Bomber, run: Run, type: HeavyType, side: 0 | 1, c: Craft, wing: boolean): Fighter {
  const f = HEAVY[type];
  const v: Foe = { id: `f${run.nextId++}`, type, side, wing, x: c.x, y: c.y, z: c.z, h: c.h, p: c.p, b: c.b, v: c.v, hp: f.hp, down: false, firing: false, hurt: 0 };
  const fi: Fighter = { v, c, f, gun: newGun(), mode: side === 1 ? "attack" : "form", t: 0, target: "plane", passes: 0, off: [0, 0, 0], cover: 0 };
  run.fighters.push(fi);
  b.event++;
  return fi;
}
/** Has every primary objective that needs doing been done? (and is any already failed?) */
function objectiveState(b: Bomber, run: Run, o: MissionDef["objectives"][number]): "active" | "done" | "failed" {
  if (run.done.has(o.id)) return "done";
  if (run.failed.has(o.id)) return "failed";
  return "active";
}
function checkObjectives(b: Bomber, run: Run) {
  const def = run.def;
  const p = b.plane!;
  const primaries = def.objectives.filter((o) => o.primary);
  const otherPrimDone = (self: string) => primaries.filter((o) => o.id !== self && o.kind !== "rtb" && o.kind !== "protect" && o.kind !== "avoid" && o.kind !== "time").every((o) => run.done.has(o.id));
  for (const o of def.objectives) {
    if (run.done.has(o.id) || run.failed.has(o.id)) continue;
    let done = false;
    switch (o.kind) {
      case "takeoff":
        done = !run.ground;
        break;
      case "rings":
        done = run.ring >= (def.rings?.length ?? 0);
        break;
      case "destroy": {
        const g = groupCount(run, o.group!);
        done = g.total > 0 && g.dead >= (o.count ?? g.total);
        if (!done && run.tgts.some((t) => t.def.group === o.group && t.gone) && g.dead + run.tgts.filter((t) => t.def.group === o.group && !t.v.dead && !t.gone).length < (o.count ?? g.total)) {
          run.failed.add(o.id);
          b.event++;
        }
        break;
      }
      case "reach":
        done = !!o.zone && Math.hypot(run.c.x - o.zone.x, run.c.z - o.zone.z) < o.zone.r;
        break;
      case "rtb":
        done = otherPrimDone(o.id) && Math.hypot(run.c.x - def.home.x, run.c.z - def.home.z) < def.home.r && altOf(run) < 600;
        break;
      case "protect": {
        const ts = run.tgts.filter((t) => t.def.group === o.group);
        if (ts.filter((t) => !t.v.dead).length < (o.count ?? ts.length)) {
          run.failed.add(o.id);
          b.event++;
          if (o.primary && !run.failWhy) {
            run.failWhy = "Too many convoy ships were lost";
            run.completeAt = b.clock;
          }
        }
        break;
      }
      case "avoid":
        if (run.avoidHit) {
          run.failed.add(o.id);
          b.event++;
        }
        break;
      case "time":
        if (b.clock > (o.t ?? 0)) {
          run.failed.add(o.id);
          b.event++;
        }
        break;
      case "wings":
        if (run.fighters.some((f) => f.v.wing && f.v.down)) {
          run.failed.add(o.id);
          b.event++;
        }
        break;
      case "precision":
        break;
    }
    if (done) {
      run.done.add(o.id);
      if (o.primary) callout(b, "OBJECTIVE COMPLETE", "good");
      else callout(b, "BONUS COMPLETE", "good");
    }
  }
  // Mission complete: every active primary done (protect not failed).
  if (run.completeAt < 0 && !p.down) {
    const need = primaries.filter((o) => o.kind !== "protect" && o.kind !== "avoid" && o.kind !== "time" && o.kind !== "precision" && o.kind !== "wings");
    if (need.every((o) => run.done.has(o.id)) && !primaries.some((o) => run.failed.has(o.id))) {
      run.completeAt = b.clock;
      // End-of-mission objectives settle now.
      for (const o of def.objectives) if (!run.failed.has(o.id) && (o.kind === "protect" || o.kind === "avoid" || o.kind === "time" || o.kind === "wings" || o.kind === "precision")) run.done.add(o.id);
      for (const o of def.objectives) if (o.kind === "destroy" && !run.done.has(o.id)) run.failed.add(o.id);
      b.event++;
    }
  }
}
function finish(b: Bomber, run: Run) {
  const def = run.def;
  const ok = !run.failWhy && !b.plane!.down;
  const bonus = def.objectives.filter((o) => !o.primary);
  const bonusDone = bonus.filter((o) => run.done.has(o.id)).length;
  const precision = run.drops ? run.hits / run.drops : 1;
  const stars = starsFor({ ok, bonusDone, bonusOf: bonus.length, precision, crewOk: run.crewOk, time: b.clock, par: def.par });
  const destroyed = run.tgts.filter((t) => t.v.dead && !t.v.friendly).length;
  const score = ok ? Math.round(stars * 1000 + destroyed * 120 + precision * 500 + Math.max(0, def.par - b.clock) * 3) : 0;
  let medals: string[] = [];
  let unlockedId: string | null = null;
  if (ok && def.id !== "instant") {
    const nxt = nextMission(ORDER, def.id);
    const wasOpen = nxt ? unlocked(b.progress, ORDER, nxt) : true;
    medals = record(
      b.progress,
      CHAPTERS.map((c) => c.missions),
      def.id,
      { stars, score, precision, drops: run.drops, hits: run.hits, avoidKept: def.avoid.length > 0 && !run.avoidHit, engineOut: run.engines.some((e) => e.out), skipHit: run.skipHit },
    );
    if (nxt && !wasOpen && unlocked(b.progress, ORDER, nxt)) unlockedId = nxt;
    saveProgress(b);
  }
  const result: Result = { ok, stars, why: ok ? "Mission accomplished" : run.failWhy || "Mission failed", time: Math.round(b.clock), drops: run.drops, hits: run.hits, precision: r2(precision), bonusDone, bonusOf: bonus.length, crewOk: run.crewOk, medals, unlocked: unlockedId, score };
  b.result = result;
  b.phase = "debrief";
  b.paused = false;
  b.checkpoint = !ok && !!run.checkpoint;
  if (ok) callout(b, `MISSION ACCOMPLISHED ${"★".repeat(stars)}`, "big");
  say(b, ok ? "Mission accomplished" : result.why);
}

// ——————————————————————————— Progress (signed-in accounts on the server) ———————————————————————————
const DIR = process.env.DATA_DIR || "data";
const FILE = () => join(process.env.DATA_DIR || DIR, "bomber-progress.json");
let store: Record<string, Progress> | null = null;
function loadStore() {
  if (store) return store;
  try {
    store = JSON.parse(readFileSync(FILE(), "utf8")) || {};
  } catch {
    store = {};
  }
  return store!;
}
/** The signed-in account on the TV (null = not signed in: the TV keeps progress in its browser). */
export function setOwner(b: Bomber, accountId: string | null, browser: unknown = null) {
  I(b).account = accountId;
  b.signedIn = !!accountId;
  if (accountId) {
    const mine = cleanProgress(loadStore()[accountId], ORDER);
    const local = cleanProgress(browser, ORDER);
    // Merge what this browser already earned into the account (best of both).
    for (const id of ORDER) {
      if ((local.stars[id] ?? 0) > (mine.stars[id] ?? 0)) mine.stars[id] = local.stars[id];
      if ((local.best[id] ?? 0) > (mine.best[id] ?? 0)) mine.best[id] = local.best[id];
    }
    for (const m of local.medals) if (!mine.medals.includes(m)) mine.medals.push(m);
    b.progress = mine;
  } else b.progress = cleanProgress(browser, ORDER);
  b.event++;
}
function saveProgress(b: Bomber) {
  const id = I(b).account;
  if (!id) return false;
  const all = loadStore();
  all[id] = b.progress;
  try {
    mkdirSync(process.env.DATA_DIR || DIR, { recursive: true });
    writeFileSync(FILE() + ".tmp", JSON.stringify(all), { mode: 0o600 });
    renameSync(FILE() + ".tmp", FILE());
  } catch (e) {
    console.error("[bomber] could not save progress:", e);
  }
  return true;
}
/** Tests: forget the cached store so a new DATA_DIR is read. */
export function resetStore() {
  store = null;
}

// ——————————————————————————— The step ———————————————————————————
export function stepBomber(b: Bomber, dt = DT) {
  const run = runOf(b);
  if (!run || b.paused) return;
  if (b.phase === "intro") {
    b.clock += dt;
    if (b.clock >= TUNING.intro) {
      b.clock = 0;
      skipIntro(b);
    } else return;
  }
  if (b.phase !== "play") return;
  b.clock += dt;
  const p = b.plane!;
  flyPlane(b, run, dt);
  moveTargets(b, run, dt);
  stepFighters(b, run, dt);
  stepGunner(b, run, dt);
  stepShots(b, run, dt);
  stepFlak(b, run, dt);
  stepSubs(b, run, dt);
  stepRings(b, run);
  if (p.escortCd > 0) p.escortCd = Math.max(0, p.escortCd - dt);
  for (const c of b.chutes) stepChute(c, (x, z) => groundAt(run.world, x, z), dt, b.wind);
  b.chutes = b.chutes.filter((c) => !c.landed || c.landed < 4);
  for (const t of run.tgts) if (t.v.dead && t.info.ship) t.v.sink = Math.min(1, t.v.sink + dt / 8);
  if (!p.down) {
    fireTriggers(b, run);
    checkObjectives(b, run);
  } else if (!run.bailed && b.clock - run.downAt > TUNING.bailDelay) {
    run.bailed = true;
    for (let k = 0; k < run.frame.crew; k++) {
      const c = { ...run.c, x: run.c.x + (k - run.frame.crew / 2) * 6, y: run.c.y + 4 };
      b.chutes.push(eject(`crew${k}`, c, 0));
    }
  }
  if (run.completeAt >= 0 && b.clock - run.completeAt > 2.5) finish(b, run);
  else if (p.down && b.clock - run.downAt > 5) finish(b, run);
  publish(b);
}

// ——————————————————————————— The bomber's flight ———————————————————————————
type PilotCmd = { bank: number; pitch: number; throttle: number; bay: boolean; sight: boolean; stick: boolean; brake: boolean; drop: boolean; special: boolean; ext: boolean };
function pilotCmd(b: Bomber, run: Run, now: number): PilotCmd {
  if (I(b).planner) return planPilot(b);
  const seat = b.seats.find((s) => s.role === "pilot" && !S(s).waiting);
  const p = seat ? S(seat) : null;
  const live = !!seat && (seat.kb ? now - p!.lastSeen < 2000 && seat.connected : liveSeat(seat, now));
  if (seat && p && live) {
    run.hold = null;
    return { bank: p.mx, pitch: p.mz, throttle: p.throttle, bay: p.bay, sight: p.sight, stick: p.stick, brake: p.brake, drop: false, special: false, ext: false };
  }
  // Autopilot: hold the heading and height, level the wings, close the bay.
  if (!run.hold) run.hold = { h: run.c.h, y: Math.max(run.c.y, groundAt(run.world, run.c.x, run.c.z) + 150) };
  const err = wrapAngle(run.hold.h - run.c.h);
  const climb = clamp((run.hold.y - run.c.y) / 300, -0.3, 0.3);
  return { bank: clamp(err * 2 - run.c.b * 0.4, -0.5, 0.5), pitch: clamp(-climb / (55 * RAD), -1, 1), throttle: p?.throttle ?? HEAVY_TUNING.startThrottle, bay: false, sight: false, stick: false, brake: false, drop: false, special: false, ext: false };
}
function flyPlane(b: Bomber, run: Run, dt: number) {
  const p = b.plane!;
  const c = run.c;
  const now = Date.now();
  if (p.down) {
    // Falling away trailing smoke (the crew are already out or going).
    c.p = Math.max(-0.7, c.p - 0.3 * dt);
    c.b += 0.6 * dt;
    const fw = forward(c);
    c.x += fw[0] * c.v * dt;
    c.y += fw[1] * c.v * dt;
    c.z += fw[2] * c.v * dt;
    const g = groundAt(run.world, c.x, c.z);
    if (c.y < g + 2) {
      c.y = g + 2;
      c.v = Math.max(0, c.v - 40 * dt);
    }
    return;
  }
  const cmd = pilotCmd(b, run, now);
  p.auto = !I(b).planner && !!run.hold;
  p.throttle = cmd.throttle;
  // The bay follows the switch (slowly with weak hydraulics).
  p.bay = cmd.bay && (run.hyd > 0.3 || p.bay || run.R() < dt * 2);
  p.sight = cmd.sight;
  p.brake = cmd.brake;
  if (cmd.drop) dropOne(b, run);
  if (cmd.special) special(b, run);
  if (cmd.ext) useExtinguisher(b, run);
  // Hold DROP to release a stick: one bomb every 0.3 s while the bay is open.
  if (cmd.stick && p.bay && p.bombs > 0 && b.clock - run.stickT >= 0.3) dropOne(b, run);
  // Engines, fuel and fire.
  for (const e of run.engines) {
    const hullHit = burnEngine(e, dt);
    if (hullHit) {
      run.hull = Math.max(0, run.hull - hullHit);
      if (run.hull <= 0) return planeDown(b, run, "An engine fire brought the bomber down");
    }
  }
  const push = run.engines.reduce((s, e) => s + (e.out ? 0 : e.hp >= HEAVY_TUNING.weakAt ? 1 : 0.45 + (0.55 * e.hp) / HEAVY_TUNING.weakAt), 0) / run.engines.length;
  run.fuel = Math.max(0, run.fuel - fuelUse(run.frame, cmd.throttle, push, run.leak) * dt);
  if (run.ground) return groundRoll(b, run, cmd, dt);
  // Storm gusts shake the wings a little.
  let bank = cmd.bank;
  if (run.def.weather.storm) {
    run.storm += dt;
    bank = clamp(bank + Math.sin(run.storm * 1.7) * Math.sin(run.storm * 0.63) * 0.12, -1, 1);
  }
  const env = envFor(run, c.y);
  const frame: HeavyFrame = run.hyd < 1 ? { ...run.frame, roll: run.frame.roll * (0.5 + 0.5 * run.hyd) } : run.frame;
  let pitch = cmd.pitch;
  // Our own terrain nudge (low enough for torpedo and skip runs over water).
  if (b.settings.nudge) {
    const ahead = clearanceAhead(c, env, 2.2);
    const wet = groundAt(run.world, c.x, c.z) <= 0.01;
    const keep = wet ? 9 : 35;
    if (ahead < keep) pitch = Math.min(pitch, -clamp((keep - ahead) / keep, 0.25, 1));
  }
  const hit = heavyStep(c, frame, { bank, pitch, burner: false, brake: false, assist: false, autoLevel: !I(b).planner, throttle: cmd.throttle, bay: p.bay, diveBrake: cmd.brake }, run.engines, run.fuel, env, dt);
  if (b.settings.nudge) {
    const g = env.ground(c.x, c.z);
    const floor = g + (g <= 0.01 ? 5 : 8);
    if (c.y < floor) {
      c.y = floor;
      c.p = Math.max(c.p, 4 * RAD);
    }
  } else if (hit === "ground") return planeDown(b, run, "The bomber hit the ground");
  if (run.fuel <= 0 && c.y < env.ground(c.x, c.z) + 9) return planeDown(b, run, "Out of fuel");
  // RTB warning.
  const home = Math.hypot(c.x - run.def.home.x, c.z - run.def.home.z);
  const need = (home / Math.max(30, c.v)) * fuelUse(run.frame, cmd.throttle, push, run.leak) * TUNING.rtbMargin;
  const rtb = run.fuel < need + 0.03;
  if (rtb && !run.rtbWarned) {
    run.rtbWarned = true;
    callout(b, "FUEL LOW: RETURN TO BASE", "bad");
    radio(b, "Navigator", "Fuel's getting low, skipper. Time to head home.");
  }
  p.rtb = rtb;
}
function groundRoll(b: Bomber, run: Run, cmd: PilotCmd, dt: number) {
  const c = run.c;
  const deck = run.def.start.ground === "deck";
  const a = (deck ? 13 : 6.5) * cmd.throttle - (cmd.throttle < 0.1 ? 4 : 0);
  c.v = clamp(c.v + a * dt, 0, run.frame.cruise);
  c.p = 0;
  c.b = 0;
  const fw = forward(c);
  c.x += fw[0] * c.v * dt;
  c.z += fw[2] * c.v * dt;
  const lift = (c.v >= run.takeoffSpeed && cmd.pitch < -0.2) || c.v >= run.frame.min * 1.35 || (deck && c.x > run.deckEnd);
  if (lift) {
    run.ground = false;
    c.v = Math.max(c.v, run.frame.min * 1.05);
    c.p = 8 * RAD;
    callout(b, "AIRBORNE!", "good");
  }
}
function moveTargets(b: Bomber, run: Run, dt: number) {
  for (const t of run.tgts) {
    if (!t.moving || t.v.dead || !t.def.path) continue;
    const path = t.def.path;
    const next = path[t.seg + 1];
    if (!next) {
      if (t.def.loop) t.seg = 0;
      else t.moving = false;
      continue;
    }
    const dx = next[0] - t.v.x,
      dz = next[1] - t.v.z;
    const d = Math.hypot(dx, dz);
    const step = (t.def.speed ?? 5) * dt;
    if (d <= step) {
      t.v.x = next[0];
      t.v.z = next[1];
      t.seg++;
    } else {
      t.v.x += (dx / d) * step;
      t.v.z += (dz / d) * step;
      t.v.h = Math.atan2(dz, dx);
    }
    t.v.y = targetY(run.world, t.def, t.info, t.v.x, t.v.z);
  }
}
/** A surfaced submarine lines up on the nearest convoy ship and fires after a while (kid-friendly: ships list, crews are safe). */
function stepSubs(b: Bomber, run: Run, dt: number) {
  for (const t of run.tgts) {
    if (t.def.kind !== "sub" || t.v.dead || t.v.hidden) continue;
    t.attackT += dt;
    if (t.attackT > 32 && !t.warned) {
      t.warned = true;
      radio(b, "Navigator", "That submarine is lining up on the convoy! Hurry!");
    }
    if (t.attackT > 48) {
      t.attackT = 0;
      t.warned = false;
      const ships = run.tgts.filter((q) => q.def.kind === "convoy" && !q.v.dead);
      ships.sort((a, c) => Math.hypot(a.v.x - t.v.x, a.v.z - t.v.z) - Math.hypot(c.v.x - t.v.x, c.v.z - t.v.z));
      const s = ships[0];
      if (s) {
        s.v.hp = Math.max(0, s.v.hp - 80);
        boom(b, run, s.v.x, 0, s.v.z, 10, "water");
        if (s.v.hp <= 0) {
          s.v.dead = true;
          s.moving = false;
          callout(b, "A CONVOY SHIP IS SINKING", "bad");
          radio(b, "Convoy", "We're going down! All hands to the lifeboats. We're safe!");
        } else callout(b, "A CONVOY SHIP WAS HIT", "bad");
      }
    }
  }
}
function stepRings(b: Bomber, run: Run) {
  const rings = run.def.rings;
  if (!rings || run.ring >= rings.length || run.ground) return;
  const [x, y, z] = rings[run.ring];
  if (Math.hypot(run.c.x - x, run.c.y - y, run.c.z - z) < TUNING.ring) {
    run.ring++;
    callout(b, run.ring >= rings.length ? "RING COURSE DONE!" : `RING ${run.ring}/${rings.length}`, "good");
  }
}

// ——————————————————————————— Fighters, escorts and formation wings ———————————————————————————
/** Stick to fly toward a point (bank toward it, pitch along the line to it). */
function steerAt(c: Craft, x: number, y: number, z: number, gain = 2.4) {
  const want = Math.atan2(z - c.z, x - c.x);
  const err = wrapAngle(want - c.h);
  const flat = Math.hypot(x - c.x, z - c.z) || 1;
  const climb = Math.atan2(y - c.y, flat);
  return { bank: clamp(err * gain - c.b * 0.25, -1, 1), pitch: clamp(-climb / (climb > 0 ? 55 * RAD : 60 * RAD), -1, 1), err };
}
function stepFighters(b: Bomber, run: Run, dt: number) {
  const plane = b.plane!;
  for (const f of run.fighters) {
    const c = f.c;
    if (f.v.down) {
      c.p = Math.max(-0.8, c.p - 0.4 * dt);
      const fw = forward(c);
      c.x += fw[0] * c.v * dt;
      c.y += fw[1] * c.v * dt;
      c.z += fw[2] * c.v * dt;
      if (c.y < groundAt(run.world, c.x, c.z) + 1) c.y = groundAt(run.world, c.x, c.z) + 1;
      f.v.firing = false;
      continue;
    }
    if (f.v.wing) {
      // Formation bombers hold station off the lead (kinematic, gently eased).
      const h = run.c.h;
      const cs = Math.cos(h),
        sn = Math.sin(h);
      const gx = run.c.x + cs * f.off[0] - sn * f.off[2],
        gz = run.c.z + sn * f.off[0] + cs * f.off[2],
        gy = run.c.y + f.off[1];
      const k = Math.min(1, dt * 0.8);
      c.x += (gx - c.x) * k + Math.cos(c.h) * c.v * dt * 0;
      c.y += (gy - c.y) * k;
      c.z += (gz - c.z) * k;
      c.h = h;
      c.p = run.c.p;
      c.b = run.c.b;
      c.v = run.c.v;
      continue;
    }
    let ctl: Controls = { bank: 0, pitch: 0, burner: false, brake: false, assist: true, autoLevel: true };
    let fire = false;
    if (f.v.side === 1) {
      const tgt = f.target === "plane" || !run.fighters.some((q) => q.v.id === f.target && !q.v.down) ? null : run.fighters.find((q) => q.v.id === f.target)!;
      const tc = tgt ? tgt.c : run.c;
      if (plane.down && !tgt) f.mode = "leave";
      if (f.mode === "attack") {
        const d = dist3(c, tc);
        const tv = velocity(tc);
        const lt = d / 700;
        const a = steerAt(c, tc.x + tv[0] * lt, tc.y + tv[1] * lt, tc.z + tv[2] * lt, 3);
        ctl = { ...ctl, bank: a.bank, pitch: a.pitch };
        const fw = forward(c);
        const dir = [tc.x + tv[0] * lt - c.x, tc.y + tv[1] * lt - c.y, tc.z + tv[2] * lt - c.z];
        const dl = Math.hypot(dir[0], dir[1], dir[2]) || 1;
        const off = Math.acos(clamp((fw[0] * dir[0] + fw[1] * dir[1] + fw[2] * dir[2]) / dl, -1, 1));
        fire = d < TUNING.fighterGun.range && off < TUNING.fighter.aim;
        if (d < TUNING.fighter.breakOff) {
          f.mode = "extend";
          f.t = 3.5 + run.R() * 2;
          f.passes++;
        }
      } else if (f.mode === "extend") {
        f.t -= dt;
        ctl.bank = 0.6;
        ctl.pitch = -0.3;
        if (f.t <= 0) f.mode = f.passes >= 3 ? "leave" : "attack";
        // Sometimes a fighter picks on a formation wing instead.
        if (f.mode === "attack") {
          const wings = run.fighters.filter((q) => q.v.wing && !q.v.down);
          f.target = wings.length && run.R() < 0.3 ? wings[Math.floor(run.R() * wings.length)].v.id : "plane";
        }
      } else if (f.mode === "leave") {
        const a = steerAt(c, c.x * 3, Math.max(c.y, 900), c.z * 3);
        ctl = { ...ctl, bank: a.bank * 0.5, pitch: a.pitch };
        if (Math.hypot(c.x, c.z) > 4300 || dist3(c, run.c) > 3500) f.v.down = true; // gone home (removed below)
      }
    } else {
      // Escorts: stay near the bomber, chase any enemy fighter close to it (harder when told to cover).
      f.cover = Math.max(0, f.cover - dt);
      const range = f.cover > 0 ? 3000 : 1400;
      let foe: Fighter | null = null,
        best = range;
      for (const q of run.fighters)
        if (q.v.side === 1 && !q.v.down && q.mode !== "leave") {
          const d = dist3(q.c, run.c);
          if (d < best) {
            best = d;
            foe = q;
          }
        }
      if (foe) {
        const d = dist3(c, foe.c);
        const tv = velocity(foe.c);
        const lt = d / 700;
        const a = steerAt(c, foe.c.x + tv[0] * lt, foe.c.y + tv[1] * lt, foe.c.z + tv[2] * lt, 3);
        ctl = { ...ctl, bank: a.bank, pitch: a.pitch };
        fire = d < 500 && Math.abs(a.err) < 8 * RAD;
      } else {
        const h = run.c.h;
        const cs = Math.cos(h),
          sn = Math.sin(h);
        const gx = run.c.x + cs * (f.off[0] + 200) - sn * f.off[2],
          gz = run.c.z + sn * (f.off[0] + 200) + cs * f.off[2];
        const a = steerAt(c, gx, run.c.y + f.off[1], gz);
        ctl = { ...ctl, bank: a.bank, pitch: a.pitch };
      }
    }
    const frame = f.v.side === 0 && f.cover > 0 ? { ...f.f, cruise: f.f.max, max: f.f.max * 1.1 } : f.v.side === 0 ? { ...f.f, cruise: Math.max(f.f.cruise, run.c.v * 1.05) } : f.f;
    flyStep(c, frame, ctl, envFor(run, c.y), dt);
    const n = gunTick(f.gun, TUNING.fighterGun, fire, dt);
    f.v.firing = fire && !f.gun.over;
    for (let k = 0; k < n; k++) {
      const v = velocity(c);
      run.rounds.push(fireRoundDir(f.v.id, f.v.side, [c.x, c.y, c.z], v, forward(c), TUNING.fighterGun, run.R));
    }
  }
  // Fighters that left (and wrecks that have landed) are dropped from the list.
  const before = run.fighters.length;
  run.fighters = run.fighters.filter((f) => !(f.v.down && (f.mode === "leave" || f.c.y <= groundAt(run.world, f.c.x, f.c.z) + 1.5)) || f.v.wing);
  if (run.fighters.length !== before) b.event++;
}
function fighterDown(b: Bomber, run: Run, f: Fighter) {
  if (f.v.down) return;
  f.v.down = true;
  f.v.firing = false;
  boom(b, run, f.c.x, f.c.y, f.c.z, 8, "plane");
  b.chutes.push(eject(`c${f.v.id}`, f.c, f.v.side === 1 ? 2 : 1));
  if (f.v.side === 1) callout(b, "FIGHTER DOWN!", "good");
  else if (f.v.wing) {
    callout(b, "WE LOST A WINGMAN: CHUTES OPEN", "bad");
    radio(b, "Wingman", "We're hit! Bailing out. See you back home!");
  } else radio(b, "Escort", "I'm hit! Bailing out!");
}
/** The rear turret: a gunner phone's aim (or the AI gunner when there isn't a live one). */
function stepGunner(b: Bomber, run: Run, dt: number) {
  const p = b.plane!;
  const tur = p.turret;
  const now = Date.now();
  const seat = b.seats.find((s) => s.role === "gunner" && !S(s).waiting);
  const human = !!seat && liveSeat(seat, now);
  tur.human = human;
  let fire = false;
  if (p.down || run.ground) {
    tur.firing = false;
    return;
  }
  if (human) {
    const a = turretFrom(S(seat!).mx, S(seat!).mz);
    tur.yaw = a.yaw;
    tur.pitch = a.pitch;
    fire = S(seat!).fire;
    tur.target = null;
  } else {
    // AI gunner: re-aim every so often at the closest enemy fighter in the turret's arc, with a small error.
    run.ai.t -= dt;
    let best: Fighter | null = null,
      bd: number = TUNING.aiGunner.range;
    for (const f of run.fighters) {
      if (f.v.side !== 1 || f.v.down) continue;
      const d = dist3(f.c, run.c);
      if (d < bd) {
        const ang = aimAngles(run.c, f.c);
        if (Math.abs(ang.yaw) <= TUNING.turret.yaw && ang.pitch <= TUNING.turret.up && ang.pitch >= -TUNING.turret.down) {
          bd = d;
          best = f;
        }
      }
    }
    tur.target = best?.v.id ?? null;
    if (best) {
      const lt = bd / TUNING.turretGun.speed;
      const tv = velocity(best.c),
        pv = velocity(run.c);
      const lead = { x: best.c.x + (tv[0] - pv[0]) * lt, y: best.c.y + (tv[1] - pv[1]) * lt, z: best.c.z + (tv[2] - pv[2]) * lt };
      const want = aimAngles(run.c, lead);
      if (run.ai.t <= 0) {
        run.ai.t = TUNING.aiGunner.react;
        run.ai.yaw = (run.R() - 0.5) * 2 * TUNING.aiGunner.error;
        run.ai.pitch = (run.R() - 0.5) * 2 * TUNING.aiGunner.error;
      }
      const gy = clamp(want.yaw + run.ai.yaw, -TUNING.turret.yaw, TUNING.turret.yaw),
        gp = clamp(want.pitch + run.ai.pitch, -TUNING.turret.down, TUNING.turret.up);
      const rate = 1.6 * dt;
      tur.yaw += clamp(gy - tur.yaw, -rate, rate);
      tur.pitch += clamp(gp - tur.pitch, -rate, rate);
      fire = Math.hypot(want.yaw - tur.yaw, want.pitch - tur.pitch) < TUNING.aiGunner.fireWithin + TUNING.aiGunner.error;
    } else {
      tur.yaw *= 1 - dt;
      tur.pitch *= 1 - dt;
    }
  }
  const n = gunTick(run.gun, TUNING.turretGun, fire, dt);
  tur.firing = fire && !run.gun.over;
  tur.heat = r2(run.gun.heat);
  tur.over = run.gun.over;
  if (!n) return;
  const dir = turretDir(run.c.h, run.c.p, tur.yaw, tur.pitch);
  const fw = forward(run.c);
  const tail: V3 = [run.c.x - fw[0] * run.frame.span * 0.45, run.c.y + 1.2, run.c.z - fw[2] * run.frame.span * 0.45];
  for (let k = 0; k < n; k++) run.rounds.push(fireRoundDir("plane", 0, tail, velocity(run.c), dir, TUNING.turretGun, run.R));
}
/** Turret angles (yaw + = gunner's right = the plane's left; pitch + = up) that point at a point. */
export function aimAngles(c: Pick<Craft, "x" | "y" | "z" | "h" | "p">, t: { x: number; y: number; z: number }) {
  const dx = t.x - c.x,
    dy = t.y - c.y,
    dz = t.z - c.z;
  const a = Math.atan2(dz, dx);
  const yaw = wrapAngle(a - (c.h + Math.PI));
  const el = Math.atan2(dy, Math.hypot(dx, dz));
  return { yaw, pitch: el + c.p };
}

// ——————————————————————————— Bombs, torpedoes, skip-bombs, rockets and rounds ———————————————————————————
function stepShots(b: Bomber, run: Run, dt: number) {
  const g = groundFn(run);
  const plane = b.plane!;
  // Bombs.
  const spec = bombSpec(run);
  run.bombs = run.bombs.filter((d) => {
    if (!stepBomb(d.b, spec, g, dt, b.wind)) return true;
    const x = d.b.x,
      z = d.b.z,
      y = Math.max(0, g(x, z));
    const wet = groundAt(run.world, x, z) <= 0.01 && y <= 0.01;
    if (d.kind === "practice") {
      boom(b, run, x, y, z, 5, "practice");
      let hit = false;
      for (const t of run.tgts) {
        if (t.def.kind !== "practice" || !targetable(t)) continue;
        const dd = Math.hypot(x - t.v.x, z - t.v.z);
        if (dd < t.info.r) {
          hit = true;
          t.v.hp = 0;
          t.v.dead = true;
          callout(b, dd < t.info.r * TUNING.direct ? "DIRECT HIT!" : "ON THE RING!", "good");
          b.event++;
          break;
        }
      }
      if (hit) run.hits++;
      else callout(b, "MISSED THE RING", "info");
      blast(b, run, x, y, z, 0, 8, "bomb");
    } else {
      boom(b, run, x, y, z, wet ? 9 : 10, wet ? "water" : "bomb");
      const dealt = blast(b, run, x, y, z, spec.damage, spec.radius, "bomb");
      if (dealt > 0) {
        run.hits++;
        if (dealt >= spec.damage * 0.85) callout(b, "DIRECT HIT!", "good");
      }
    }
    if (b.bombCam === d.b.id) b.bombCam = 0;
    return false;
  });
  // Torpedoes.
  run.torps = run.torps.filter((t) => {
    const r = stepTorpedo(t, TUNING.torpedo, dt);
    if (r === "water") boom(b, run, t.x, 0, t.z, t.good ? 4 : 6, "water");
    if (t.dead) return false;
    if (!t.running) return true;
    if (groundAt(run.world, t.x, t.z) > -2) {
      boom(b, run, t.x, 0, t.z, 6, "water");
      return false;
    }
    for (const s of run.tgts) {
      if (!targetable(s) || !s.info.ship || s.v.friendly) continue;
      if (Math.hypot(t.x - s.v.x, t.z - s.v.z) < s.info.r * 0.9) {
        boom(b, run, t.x, 0, t.z, 14, "water");
        const dealt = blast(b, run, s.v.x, 0, s.v.z, TUNING.torpedo.damage, TUNING.torpedo.radius + 1, "torpedo");
        if (dealt > 0) {
          run.hits++;
          callout(b, "TORPEDO HIT!", "good");
        }
        return false;
      }
    }
    return true;
  });
  // Skip-bombs: bounce across water into the dam (sinking against its wall counts too).
  run.skips = run.skips.filter((s) => {
    const r = stepSkip(s, TUNING.skip, (x, z) => groundAt(run.world, x, z), dt);
    if (r === "skip") boom(b, run, s.x, 0, s.z, 3, "skip");
    const wall = run.tgts.find((t) => t.solid && targetable(t) && (inSolid(t.solid, s.x, s.y, s.z, 4) || (r === "sink" && edgeDist(t, s.x, 0, s.z) < 70)));
    if (wall) {
      boom(b, run, s.x, Math.max(2, s.y), s.z, 16, "bomb");
      const dealt = blast(b, run, wall.v.x, wall.v.y, wall.v.z, TUNING.skip.damage, TUNING.skip.radius, "skip");
      if (dealt > 0) {
        run.hits++;
        callout(b, "DIRECT HIT ON THE DAM!", "good");
      }
      if (b.bombCam === s.id) b.bombCam = 0;
      return false;
    }
    if (r === "sink" || r === "ground" || s.dead) {
      boom(b, run, s.x, 0, s.z, 6, r === "ground" ? "bomb" : "water");
      if (r === "ground") {
        if (blast(b, run, s.x, g(s.x, s.z), s.z, TUNING.skip.damage * 0.6, TUNING.skip.radius, "bomb") > 0) run.hits++;
      }
      if (b.bombCam === s.id) b.bombCam = 0;
      return false;
    }
    return true;
  });
  // Rockets: fly straight, hit what they pass near, or burst on the ground.
  run.rockets = run.rockets.filter((m) => {
    const a0: V3 = [m.x, m.y, m.z];
    m.vy -= 9.81 * 0.15 * dt;
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    m.z += m.vz * dt;
    m.t += dt;
    const a1: V3 = [m.x, m.y, m.z];
    for (const t of run.tgts) {
      if (!targetable(t) || t.v.friendly) continue;
      const c: V3 = [t.v.x, t.v.y + t.info.h * 0.5, t.v.z];
      if (sweptHit(a0, a1, c, c, t.info.r * 0.6 + TUNING.rocket.fuse) >= 0) {
        boom(b, run, m.x, m.y, m.z, 6, "hit");
        if (blast(b, run, m.x, m.y, m.z, TUNING.rocket.damage, t.info.r + TUNING.rocket.splash, "rocket") > 0) callout(b, "ROCKET HIT!", "good");
        return false;
      }
    }
    if (m.y <= g(m.x, m.z)) {
      boom(b, run, m.x, Math.max(0, g(m.x, m.z)), m.z, 5, "bomb");
      blast(b, run, m.x, m.y, m.z, TUNING.rocket.damage * 0.6, TUNING.rocket.splash, "rocket");
      return false;
    }
    return m.t < TUNING.rocket.life;
  });
  // Gun rounds against planes.
  const bodies: HitBody[] = [];
  if (!plane.down && !run.ground) bodies.push({ id: "plane", team: 0, from: [run.c.x, run.c.y, run.c.z], to: [run.c.x, run.c.y, run.c.z], r: run.frame.radius });
  for (const f of run.fighters) if (!f.v.down) bodies.push({ id: f.v.id, team: f.v.side, from: [f.c.x, f.c.y, f.c.z], to: [f.c.x, f.c.y, f.c.z], r: f.f.radius + 2 });
  for (const h of stepRounds(run.rounds, bodies, dt, (x, z) => groundAt(run.world, x, z), false)) {
    if (h.target === "plane") hurtPlane(b, run, h.round.damage, "gun");
    else {
      const f = run.fighters.find((q) => q.v.id === h.target);
      if (!f) continue;
      f.v.hp = Math.max(0, f.v.hp - h.round.damage);
      f.v.hurt = r3(b.clock);
      if (f.v.hp <= 0) fighterDown(b, run, f);
    }
  }
}

// ——————————————————————————— Flak and searchlights ———————————————————————————
function stepFlak(b: Bomber, run: Run, dt: number) {
  const p = b.plane!;
  const c = run.c;
  const alt = altOf(run);
  // Searchlights: they hold the bomber in their beam while it's near and low enough.
  let lit = false;
  b.lights = (run.def.lights ?? []).map((l) => {
    const owner = run.tgts.find((t) => t.def.kind === "searchlight" && Math.hypot(t.def.x - l.x, t.def.z - l.z) < 30);
    const on = !owner || !owner.v.dead;
    const gy = groundAt(run.world, l.x, l.z);
    const d = Math.hypot(c.x - l.x, c.z - l.z);
    const holds = on && !p.down && d < 1100 && c.y - gy < 1600;
    if (holds) lit = true;
    const sweep = b.clock * 0.35 + l.x * 0.001;
    const h = holds ? Math.atan2(c.z - l.z, c.x - l.x) : sweep;
    const pp = holds ? Math.atan2(c.y - gy, d) : 0.9 + Math.sin(sweep * 1.7) * 0.3;
    return { x: l.x, z: l.z, h: r2(h), p: r2(pp), on };
  });
  if (lit !== p.lit) {
    p.lit = lit;
    if (lit) callout(b, "CAUGHT IN A SEARCHLIGHT!", "bad");
    b.event++;
  }
  if (p.down || run.ground) return;
  const acc = lit ? TUNING.lightBoost : 1;
  const burst = (accuracy: number) => {
    const pt = flakBurst(c, Math.max(60, alt), TUNING.flak, run.R, accuracy);
    boom(b, run, pt[0], pt[1], pt[2], 7, "flak");
    const d = Math.hypot(pt[0] - c.x, pt[1] - c.y, pt[2] - c.z);
    hurtPlane(b, run, flakDamage(d, TUNING.flak), "flak");
  };
  run.def.flak.forEach((z, k) => {
    if (Math.hypot(c.x - z.x, c.z - z.z) > z.r || c.y > TUNING.flakCeiling) {
      run.flakT[k] = Math.min(run.flakT[k], 0.5);
      return;
    }
    run.flakT[k] += dt;
    if (run.flakT[k] >= TUNING.flakEvery / Math.max(0.2, z.power)) {
      run.flakT[k] = 0;
      burst((0.55 + 0.45 * z.power) * acc);
    }
  });
  for (const t of run.tgts) {
    if (!t.info.aa || !targetable(t) || t.v.friendly) continue;
    if (Math.hypot(c.x - t.v.x, c.z - t.v.z) > 1500 || c.y > TUNING.flakCeiling) continue;
    const k = run.aaT.get(t.v.id) ?? run.R();
    const nk = k + dt;
    if (nk >= (TUNING.flakEvery * 5) / t.info.aa) {
      run.aaT.set(t.v.id, 0);
      burst(0.6 * acc);
    } else run.aaT.set(t.v.id, nk);
  }
}

// ——————————————————————————— What the screens get ———————————————————————————
function windowFor(b: Bomber, run: Run): Plane["window"] {
  const p = b.plane!;
  const c = run.c;
  const water = groundAt(run.world, c.x, c.z) <= 0.01;
  const altW = c.y - Math.max(0, groundAt(run.world, c.x, c.z));
  if (run.def.special === "torpedo" && p.torpedoes > 0 && water && altW < 400) {
    const w = torpedoWindow(altW, c.v, c.p, TUNING.torpedo);
    return { kind: "torpedo", ok: w.ok, cue: w.ok ? "TORPEDO: DROP NOW" : w.why === "HIGH" ? "TORPEDO: LOWER" : w.why === "FAST" ? "TORPEDO: SLOWER" : "TORPEDO: LEVEL OFF" };
  }
  if (run.def.special === "skip" && p.skips > 0 && water) {
    const w = skipWindow(altW, c.v, c.p, TUNING.skip);
    return { kind: "skip", ok: w.ok, cue: w.ok ? "SKIP BOMB: DROP NOW" : !w.low ? "SKIP BOMB: LOWER" : "SKIP BOMB: FASTER" };
  }
  if (run.def.dive && p.bombs > 0 && c.p < -15 * RAD) {
    const cue = diveCue(altOf(run), c.p, TUNING.dive);
    return { kind: "dive", ok: cue === "RELEASE", cue: cue === "RELEASE" ? "DIVE: RELEASE!" : cue === "DIVE" ? "DIVE: STEEPER" : cue === "HOLD" ? "DIVE: HOLD…" : "PULL UP!" };
  }
  return { kind: "none", ok: false, cue: "" };
}
/** Copy the run into the snapshot. */
function publish(b: Bomber) {
  const run = runOf(b);
  if (!run || !b.plane) return;
  const p = b.plane;
  const c = run.c;
  Object.assign(p, { x: c.x, y: c.y, z: c.z, h: c.h, p: c.p, b: c.b, v: c.v, fuel: run.fuel, leak: run.leak, hydraulics: run.hyd, hp: run.hull, ground: run.ground, crewOk: run.crewOk ? run.frame.crew : 0 });
  p.engines = run.engines;
  if (!run.ground && !p.down) {
    const sp = bombSpec(run);
    const wind: [number, number] = b.settings.sight === "easy" ? b.wind : [0, 0];
    const s = sightPoint(c, sp, groundFn(run), wind);
    p.aim = { x: s.x, z: s.z, t: s.t };
  } else p.aim = null;
  p.window = run.ground || p.down ? { kind: "none", ok: false, cue: "" } : windowFor(b, run);
  b.targets = run.tgts.map((t) => t.v);
  b.foes = run.fighters.map((f) => {
    Object.assign(f.v, { x: f.c.x, y: f.c.y, z: f.c.z, h: f.c.h, p: f.c.p, b: f.c.b, v: f.c.v });
    return f.v;
  });
  b.shots = [
    ...run.bombs.map((d) => ({ id: d.b.id, kind: d.kind, x: d.b.x, y: d.b.y, z: d.b.z, vx: d.b.vx, vy: d.b.vy, vz: d.b.vz })),
    ...run.torps.map((t) => ({ id: t.id, kind: "torpedo" as const, x: t.x, y: t.y, z: t.z, vx: t.vx, vy: t.vy, vz: t.vz, running: t.running })),
    ...run.skips.map((s) => ({ id: s.id, kind: "skip" as const, x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz })),
    ...run.rockets.map((m) => ({ id: m.id, kind: "rocket" as const, x: m.x, y: m.y, z: m.z, vx: m.vx, vy: m.vy, vz: m.vz })),
  ];
  b.objectives = run.def.objectives
    .filter((o) => !o.hidden || run.revealed.has(o.id))
    .map((o): ObjView => {
      const g = o.group ? groupCount(run, o.group) : null;
      const n = o.kind === "rings" ? run.ring : o.kind === "protect" && g ? g.total - g.dead : g ? g.dead : run.done.has(o.id) ? 1 : 0;
      const of = o.kind === "rings" ? (run.def.rings?.length ?? 0) : o.kind === "protect" ? (o.count ?? g?.total ?? 1) : g ? (o.count ?? g.total) : 1;
      return { id: o.id, text: o.text, primary: o.primary, state: objectiveState(b, run, o), n, of };
    });
}
const viewCache = new WeakMap<Bomber, { clock: number; event: number; phase: string; v: unknown }>();
/** The snapshot sent to the TV and phones (rounded; nothing private is on it). */
export function bomberView(b: Bomber) {
  const hit = viewCache.get(b);
  if (hit && hit.clock === b.clock && hit.event === b.event && hit.phase === b.phase) return hit.v;
  const p = b.plane;
  const v = {
    ...b,
    plane: p && {
      ...p,
      x: r1(p.x),
      y: r1(p.y),
      z: r1(p.z),
      h: r3(p.h),
      p: r3(p.p),
      b: r3(p.b),
      v: r1(p.v),
      fuel: r3(p.fuel),
      hp: r1(p.hp),
      hydraulics: r2(p.hydraulics),
      engines: p.engines.map((e) => ({ hp: Math.round(e.hp), fire: r1(e.fire), out: e.out })),
      turret: { ...p.turret, yaw: r3(p.turret.yaw), pitch: r3(p.turret.pitch) },
      aim: p.aim && { x: r1(p.aim.x), z: r1(p.aim.z), t: r2(p.aim.t) },
      escortCd: Math.ceil(p.escortCd),
    },
    foes: b.foes.map((f) => ({ ...f, x: r1(f.x), y: r1(f.y), z: r1(f.z), h: r3(f.h), p: r3(f.p), b: r3(f.b), v: r1(f.v), hp: r1(f.hp) })),
    targets: b.targets.map((t) => ({ ...t, x: r1(t.x), y: r1(t.y), z: r1(t.z), h: r3(t.h), hp: r1(t.hp), sink: r2(t.sink) })),
    shots: b.shots.map((s) => ({ ...s, x: r1(s.x), y: r1(s.y), z: r1(s.z), vx: r1(s.vx), vy: r1(s.vy), vz: r1(s.vz) })),
    chutes: b.chutes.map((c) => ({ ...c, x: r1(c.x), y: r1(c.y), z: r1(c.z), vx: r1(c.vx), vy: r1(c.vy), vz: r1(c.vz), t: r2(c.t) })),
    clock: r3(b.clock),
  };
  viewCache.set(b, { clock: b.clock, event: b.event, phase: b.phase, v });
  return v;
}
/** Input delay summary for the log: per seat, recent average (ms). */
export function lagReport(b: Bomber) {
  const h = b.seats.filter((s) => !s.kb && s.connected);
  return h.length ? h.map((s) => `${s.name} (${roleName(s.role)}) ${Math.round(s.lag)} ms`).join(", ") : "";
}

// ——————————————————————————— The mission planner (tests and the smoke check) ———————————————————————————
/**
 * A scripted pilot that flies any mission to at least one star: takes off, flies the rings, then
 * picks the next target an unfinished primary needs and attacks it with the right weapon (a level
 * bomb run using the bombsight, a low torpedo run with lead, a skip run down the lake, or a rocket
 * pass), going home when the mission needs it. It reads the same bombsight the players see.
 */
export function planPilot(b: Bomber): PilotCmd {
  const run = runOf(b)!;
  const c = run.c;
  const p = b.plane!;
  const cmd: PilotCmd = { bank: 0, pitch: 0, throttle: 0.85, bay: false, sight: false, stick: false, brake: false, drop: false, special: false, ext: run.engines.some((e) => e.fire > 0) && p.extinguishers > 0 };
  if (run.ground) return { ...cmd, throttle: 1, pitch: c.v > run.takeoffSpeed ? -0.6 : 0 };
  const def = run.def;
  const gAt = (x: number, z: number) => groundAt(run.world, x, z);
  /** Highest ground over the next few seconds (and around the turn), for a safe height. */
  const terrainAhead = (sec: number) => {
    let m = gAt(c.x, c.z);
    for (let k = 1; k <= 6; k++) {
      const d = (c.v * sec * k) / 6;
      for (const da of [-0.5, 0, 0.5]) m = Math.max(m, gAt(c.x + Math.cos(c.h + da) * d, c.z + Math.sin(c.h + da) * d));
    }
    return m;
  };
  const fly = (x: number, z: number, y: number, minClear = 90) => {
    const want = Math.atan2(z - c.z, x - c.x);
    const err = wrapAngle(want - c.h);
    const safe = terrainAhead(4) + minClear;
    const goalY = Math.max(y, safe);
    const climb = clamp((goalY - c.y) / Math.max(150, c.v * 3), -0.45, 0.5);
    return { bank: clamp(err * 2.2 - c.b * 0.5, -1, 1), pitch: clamp(-climb / (55 * RAD), -1, 1), err };
  };
  // 1) Rings first.
  if (def.rings && run.ring < def.rings.length) {
    const [x, y, z] = def.rings[run.ring];
    const d = Math.hypot(x - c.x, z - c.z);
    const want = Math.atan2(z - c.z, x - c.x);
    const err = wrapAngle(want - c.h);
    // Too close to turn in: fly out and come round again.
    if (d < 260 && Math.abs(err) > 0.6) {
      const s = fly(c.x + Math.cos(c.h) * 400, c.z + Math.sin(c.h) * 400, y);
      return { ...cmd, bank: s.bank * 0.3, pitch: s.pitch };
    }
    const s = fly(x, z, y, 40);
    const climb = clamp((y - c.y) / Math.max(120, d * 0.5), -0.5, 0.5);
    return { ...cmd, bank: s.bank, pitch: clamp(-climb / (55 * RAD), -1, 1) };
  }
  // 2) The next target a primary (then a bonus) needs.
  const open = (g: string) => run.tgts.filter((t) => (t.def.group === g || t.def.tag === g) && targetable(t) && !t.v.friendly);
  let goal: Tgt | null = null;
  let zone: { x: number; z: number; r: number } | null = null;
  const prim = def.objectives.filter((o) => o.primary && !run.done.has(o.id));
  for (const o of prim) {
    if (o.kind === "reach" && o.zone) {
      zone = o.zone;
      break;
    }
    if (o.kind === "destroy" && o.group) {
      const ts = open(o.group);
      if (ts.length) {
        // Stay on the target already being attacked until it's done.
        goal = ts.find((q) => q.v.id === run.plan.key) ?? nearestTarget(run, ts);
        break;
      }
    }
  }
  const homeNow = prim.some((o) => o.kind === "rtb") && prim.every((o) => o.kind === "rtb" || o.kind === "protect" || o.kind === "avoid" || o.kind === "time" || o.kind === "wings");
  if (!goal && !zone && !homeNow) {
    // Waiting for hidden targets (submarines surfacing, shield towers): loiter over the action.
    const pending = def.objectives.find((o) => o.primary && o.kind === "destroy" && !run.done.has(o.id));
    const ts = pending ? run.tgts.filter((t) => t.def.group === pending.group) : [];
    const cx = ts.length ? ts.reduce((s, t) => s + t.v.x, 0) / ts.length : 0,
      cz = ts.length ? ts.reduce((s, t) => s + t.v.z, 0) / ts.length : 0;
    const s = fly(cx + Math.cos(b.clock * 0.08) * 700, cz + Math.sin(b.clock * 0.08) * 700, gAt(cx, cz) + 450);
    return { ...cmd, bank: s.bank, pitch: s.pitch };
  }
  if (homeNow) {
    const s = fly(def.home.x, def.home.z, gAt(def.home.x, def.home.z) + 250);
    return { ...cmd, bank: s.bank, pitch: s.pitch };
  }
  if (zone) {
    const s = fly(zone.x, zone.z, gAt(zone.x, zone.z) + 400);
    return { ...cmd, bank: s.bank, pitch: s.pitch };
  }
  const t = goal!;
  const info = t.info;
  const tv = t.moving && t.def.path ? { x: Math.cos(t.v.h) * (t.def.speed ?? 5), z: Math.sin(t.v.h) * (t.def.speed ?? 5) } : { x: 0, z: 0 };
  // Pick a weapon.
  const canBomb = p.bombs > 0 && (info.weak.bomb ?? 1) > 0 && !info.air;
  const canTorp = p.torpedoes > 0 && info.ship && (def.special === "torpedo" || def.special === "none");
  const canSkip = p.skips > 0 && t.def.kind === "dam";
  const canRocket = p.rockets > 0 && (info.weak.rocket ?? 1) > 0;
  if (run.plan.key !== t.v.id) run.plan = { stage: "", t: 0, key: t.v.id, lastDrop: run.plan.lastDrop, ix: 0, iz: 0, fails: 0, shot: false };
  if (canSkip) return skipRun(b, run, t, cmd, fly);
  // Rockets first on targets they knock out quickly (balloons, radar dishes, towers, searchlights).
  // (A pass that never gets a clear shot, twice, means hills in the way: bomb it instead.)
  if (canRocket && (info.air || !canBomb || ((info.weak.rocket ?? 1) >= 1.2 && run.plan.fails < 2)) && p.rockets >= 2) return rocketRun(b, run, t, cmd, fly);
  if (canTorp && !(canBomb && info.ship && t.v.hp <= TUNING.bomb.damage * 0.9)) return torpedoRun(b, run, t, tv, cmd, fly);
  if (canBomb && !(info.air)) {
    // Level bomb run: put the bombsight's marker on where the target will be.
    const sp = bombSpec(run);
    const tgY = gAt(t.v.x, t.v.z);
    const alt = run.frame.era === "1918" ? 170 : run.frame.era === "1950" ? 380 : run.frame.id === "thunderhead" ? 600 : 260;
    const s0 = sightPoint(c, sp, groundFn(run), b.wind);
    const lead = s0.t;
    const tx = t.v.x + tv.x * lead,
      tz = t.v.z + tv.z * lead;
    const ox = s0.x - c.x,
      oz = s0.z - c.z;
    const goalY = Math.max(tgY + alt, Math.min(c.y, tgY + alt + 600));
    const st = run.plan;
    const O = Math.hypot(ox, oz);
    const toT = Math.hypot(tx - c.x, tz - c.z);
    if (st.stage === "") {
      // An initial point well back along the line from here to the target, then a straight run in.
      const hx = (tx - c.x) / (toT || 1),
        hz = (tz - c.z) / (toT || 1);
      const back = O + Math.max(900, (c.v / Math.max(0.15, run.frame.turn * 0.8)) * 2.5);
      st.ix = clamp(tx - hx * back, -4000, 4000);
      st.iz = clamp(tz - hz * back, -4000, 4000);
      st.stage = toT > back * 0.95 && Math.abs(wrapAngle(Math.atan2(tz - c.z, tx - c.x) - c.h)) < 0.35 ? "run" : "ip";
    }
    if (st.stage === "ip") {
      const s = fly(st.ix, st.iz, goalY);
      if (Math.hypot(st.ix - c.x, st.iz - c.z) < Math.max(150, (c.v / Math.max(0.15, run.frame.turn * 0.8)) * 1.2)) st.stage = "align";
      return { ...cmd, bank: s.bank, pitch: s.pitch };
    }
    if (st.stage === "align") {
      // At the initial point: turn onto the target, then start the run.
      const s = fly(tx, tz, goalY);
      if (Math.abs(s.err) < 0.2) st.stage = "run";
      else if (toT < O + (c.v / Math.max(0.15, run.frame.turn * 0.8)) * 1.5) st.stage = "";
      return { ...cmd, bank: s.bank, pitch: s.pitch };
    }
    // Turn onto the target first; correct for the bombsight's offset (drift) once lined up.
    const bearingErr = Math.abs(wrapAngle(Math.atan2(tz - c.z, tx - c.x) - c.h));
    const s = bearingErr > 0.3 ? fly(tx, tz, goalY) : fly(tx - ox, tz - oz, goalY);
    // Past the target (or badly off the line): set up again.
    if (toT < O * 0.7 || (toT < O + 300 && Math.abs(s.err) > 0.6)) st.stage = "";
    const miss = t.solid ? edgeDist({ ...t, v: { ...t.v, x: tx, z: tz } }, s0.x, t.solid.y, s0.z) : Math.hypot(s0.x - tx, s0.z - tz);
    const tol = t.solid ? 2 : t.def.kind === "practice" ? info.r * 0.35 : Math.max(5, Math.min(info.r * 0.5, 22));
    const near = Math.hypot(tx - c.x, tz - c.z) < 2200;
    const drop = near && miss < tol && Math.abs(c.b) < 0.35 && b.clock - run.plan.lastDrop > 0.3 && p.bay;
    if (drop) run.plan.lastDrop = b.clock;
    return { ...cmd, bank: s.bank, pitch: s.pitch, bay: near, sight: near, drop };
  }
  if (canRocket) return rocketRun(b, run, t, cmd, fly);
  // Nothing left to hit this with: go home (the mission can't be finished).
  const s = fly(def.home.x, def.home.z, gAt(def.home.x, def.home.z) + 300);
  return { ...cmd, bank: s.bank, pitch: s.pitch };
}
function nearestTarget(run: Run, ts: Tgt[]) {
  let best = ts[0],
    bd = Infinity;
  for (const t of ts) {
    const d = Math.hypot(t.v.x - run.c.x, t.v.z - run.c.z);
    if (d < bd) {
      bd = d;
      best = t;
    }
  }
  return best;
}
type Fly = (x: number, z: number, y: number, minClear?: number) => { bank: number; pitch: number; err: number };
function torpedoRun(b: Bomber, run: Run, t: Tgt, tv: { x: number; z: number }, cmd: PilotCmd, fly: Fly): PilotCmd {
  const c = run.c;
  // Intercept: where the ship will be when a torpedo dropped now would reach it.
  let ix = t.v.x,
    iz = t.v.z;
  for (let k = 0; k < 5; k++) {
    const d = Math.hypot(ix - c.x, iz - c.z);
    const tt = 2.5 + Math.max(0, d - c.v * 2.5) / TUNING.torpedo.run;
    ix = t.v.x + tv.x * tt;
    iz = t.v.z + tv.z * tt;
  }
  const d = Math.hypot(ix - c.x, iz - c.z);
  const st = run.plan;
  if (st.stage === "" || st.stage === "away") {
    // Set up 2 km out, then turn in.
    if (st.stage === "away" && d < 1800) {
      const s = fly(c.x + Math.cos(c.h) * 800, c.z + Math.sin(c.h) * 800, 250);
      return { ...cmd, bank: s.bank * 0.2, pitch: s.pitch };
    }
    st.stage = d > 1600 ? "in" : "away";
    if (st.stage === "away") return cmd;
  }
  const s = fly(ix, iz, 38, 0);
  const water = groundAt(run.world, c.x, c.z) <= 0.01;
  const low = d < 2400;
  const goalY = low && water ? 38 : Math.max(250, c.y);
  const climb = clamp((goalY - c.y) / 260, -0.25, 0.4);
  const w = torpedoWindow(c.y, c.v, c.p, TUNING.torpedo);
  const ok = d < 760 && d > 300 && Math.abs(s.err) < 0.035 && w.ok && water && Math.abs(c.b) < 0.2;
  if (ok) st.stage = "away";
  return { ...cmd, bank: s.bank, pitch: clamp(-climb / (55 * RAD), -1, 1), throttle: low ? 0.05 : 0.85, special: ok };
}
function skipRun(b: Bomber, run: Run, t: Tgt, cmd: PilotCmd, fly: Fly): PilotCmd {
  const c = run.c;
  const wall = t.solid!;
  const st = run.plan;
  const startX = wall.x - 4300;
  if (st.stage === "") st.stage = "setup";
  if (st.stage === "setup") {
    // Out west over the lake, then turn and line up east down the middle.
    const s = fly(startX, 0, 260);
    if (Math.hypot(c.x - startX, c.z) < 300) st.stage = "turn";
    return { ...cmd, bank: s.bank, pitch: s.pitch };
  }
  if (st.stage === "turn") {
    // Follow the line down the middle of the lake toward the dam.
    const s = fly(c.x + 450, wall.z, 200);
    if (Math.abs(c.z - wall.z) < 60 && Math.abs(wrapAngle(c.h)) < 0.12) st.stage = "run";
    if (c.x > wall.x - 1500) st.stage = "setup";
    return { ...cmd, bank: s.bank, pitch: s.pitch };
  }
  if (st.stage === "run") {
    const want = Math.atan2(wall.z - c.z, wall.x - c.x);
    const err = wrapAngle(want - c.h);
    const goalY = 22;
    const climb = clamp((goalY - c.y) / 200, -0.25, 0.3);
    const dist = wall.x - wall.hx - c.x;
    const w = skipWindow(c.y, c.v, c.p, TUNING.skip);
    const drop = dist < 420 && dist > 300 && w.ok && Math.abs(err) < 0.05;
    if (drop || dist < 300) st.stage = "climb";
    return { ...cmd, bank: clamp(err * 2.5 - c.b * 0.5, -1, 1), pitch: clamp(-climb / (55 * RAD), -1, 1), throttle: 0.9, special: drop };
  }
  // Climb over the dam and go round again.
  if (c.x > wall.x + 900) st.stage = "setup";
  return { ...cmd, bank: 0, pitch: -1, throttle: 1 };
}
function rocketRun(b: Bomber, run: Run, t: Tgt, cmd: PilotCmd, fly: Fly): PilotCmd {
  const c = run.c;
  const st = run.plan;
  const ty = t.v.y + t.info.h * 0.5;
  const d = Math.hypot(t.v.x - c.x, ty - c.y, t.v.z - c.z);
  if (st.stage === "extend") {
    st.t -= DT;
    const s = fly(c.x + Math.cos(c.h) * 600, c.z + Math.sin(c.h) * 600, ty + 250);
    if (st.t <= 0 && d > 1300) st.stage = "";
    return { ...cmd, bank: s.bank * 0.2, pitch: s.pitch };
  }
  // Line up from a distance at the target's height (air) or in a shallow dive (ground).
  const air = !!t.info.air;
  const approachY = air ? ty : ty + Math.min(700, Math.max(260, d * 0.36));
  const flat = Math.hypot(t.v.x - c.x, t.v.z - c.z);
  const want = Math.atan2(t.v.z - c.z, t.v.x - c.x);
  const err = wrapAngle(want - c.h);
  const climbTo = Math.atan2(ty - c.y, flat);
  let pitch: number;
  if (flat < 1900) pitch = clamp(-climbTo / ((climbTo < 0 ? 60 : 55) * RAD), -1, 1);
  else {
    const s = fly(t.v.x, t.v.z, approachY, air ? 60 : 120);
    pitch = s.pitch;
  }
  const fw = forward(c);
  const dir = [t.v.x - c.x, ty - c.y, t.v.z - c.z];
  const off = Math.acos(clamp((fw[0] * dir[0] + fw[1] * dir[1] + fw[2] * dir[2]) / (d || 1), -1, 1));
  const tooLow = !air && c.y - groundAt(run.world, c.x, c.z) < 90;
  // Only with a clear line to the target (ridges and hills get in the way).
  let clear = true;
  for (let k = 1; k < 16 && clear; k++) {
    const u = k / 16;
    const x = c.x + (t.v.x - c.x) * u,
      y = c.y + (ty - c.y) * u,
      z = c.z + (t.v.z - c.z) * u;
    if (y < groundAt(run.world, x, z) + 4 && u < 0.97) clear = false;
  }
  const fire = clear && d < (air ? 520 : 1250) && off < (air ? 0.02 : 0.025) && b.clock - st.lastDrop > 0.35;
  if (fire) {
    st.lastDrop = b.clock;
    st.shot = true;
  }
  if (d < (air ? 180 : 260) || tooLow) {
    if (!st.shot) st.fails++;
    st.shot = false;
    st.stage = "extend";
    st.t = 5;
  }
  return { ...cmd, bank: clamp(err * 2.6 - c.b * 0.5, -1, 1), pitch, special: fire, throttle: air ? 0.6 : 0.8 };
}

// ——————————————————————————— Test hooks ———————————————————————————
/** Read-only peek at server state for tests. */
export function debugRun(b: Bomber) {
  const run = runOf(b);
  return run && { def: run.def, world: run.world, craft: run.c, engines: run.engines, fuel: run.fuel, hull: run.hull, done: run.done, failed: run.failed, drops: run.drops, hits: run.hits, fighters: run.fighters, ground: run.ground, tgts: run.tgts.map((t) => t.v), ring: run.ring, leak: run.leak, rounds: run.rounds };
}
/** Tests: hurt the bomber as flak or guns would. */
export function debugHurt(b: Bomber, amount: number, how: "flak" | "gun" = "flak") {
  const run = runOf(b);
  if (run) hurtPlane(b, run, amount, how);
}
/** Tests: add an enemy fighter at a spot relative to the bomber. */
export function debugFighter(b: Bomber, type: HeavyType, dx: number, dy: number, dz: number) {
  const run = runOf(b)!;
  const c = run.c;
  return addFighter(b, run, type, 1, newCraft(c.x + dx, c.y + dy, c.z + dz, c.h, HEAVY[type].cruise), false).v;
}
/** Tests: drop a bomb now (bay opened first) and return its id. */
export function debugDrop(b: Bomber) {
  const run = runOf(b)!;
  b.plane!.bay = true;
  dropOne(b, run);
  return run.bombs[run.bombs.length - 1]?.b;
}
export const debugBombs = (b: Bomber) => runOf(b)?.bombs.map((d) => d.b) ?? [];
export { ERA_PAINT, ERA_PLANES, MISSIONS, ORDER, CHAPTERS, emptyProgress };
export type { Settings };
/** Tests: set fuel, position or heading directly. */
export function debugSet(b: Bomber, o: { fuel?: number; x?: number; y?: number; z?: number; h?: number; leak?: boolean }) {
  const run = runOf(b);
  if (!run) return;
  if (o.fuel !== undefined) run.fuel = o.fuel;
  if (o.leak !== undefined) run.leak = o.leak;
  for (const k of ["x", "y", "z", "h"] as const) if (o[k] !== undefined) run.c[k] = o[k]!;
  run.ground = false;
  publish(b);
}

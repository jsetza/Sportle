/**
 * Sportle Sky Glide on the server: the arcade flight model, rings, checkpoints and laps, crashes
 * and respawns, updrafts, boosts, bots, autopilot for a phone that dropped, placings, the Ring
 * Challenge timer and results. Runs on the shared 120 Hz loop. Phones only send steering (~30 Hz,
 * smoothed again here) and button presses with ids that are applied once.
 *
 * Flight is arcade, not simulation: speed comes from the flight-path angle (diving trades height
 * for speed, climbing spends it), with a gentle minimum speed so nobody stalls, and banking turns.
 */
import { randomBytes } from "node:crypto";
import {
  BOT_NAMES,
  CHALLENGE_TIME,
  CHECKS,
  MAX_FLYERS,
  WINGS,
  WORLD_TOP,
  blockAtPos,
  course,
  crossRing,
  nearest,
  pointAt,
  rng,
  segDist,
  solidAt,
  ordinal,
} from "../shared/glide.ts";
import type { BotLevel, Course, CourseId, Flyer, Glide, GlideMode, Ring } from "../shared/glide.ts";
import { WATER } from "../shared/glide.ts";
import { clamp } from "../shared/types.ts";
import type { Gear, Input, Outfit } from "../shared/types.ts";

const DT = 1 / 120;
const RAD = Math.PI / 180;
/** All flight numbers in one place (m, s, rad). */
export const FLIGHT = {
  /** Cruise speed level flight settles to, the gentle minimum, top speed and top boosted speed. */
  cruise: 22,
  min: 14,
  max: 40,
  boostMax: 48,
  /** Drag toward cruise (1/s) and gravity along the flight path (m/s²). */
  drag: 0.3,
  gravity: 9.8,
  maxBank: 55 * RAD,
  /** Turn rate at full bank (rad/s); BRAKE/FLARE turns tighter. */
  turn: 1.3,
  brakeTurn: 1.4,
  brakeDecel: 11,
  maxDive: 36 * RAD,
  maxClimb: 25 * RAD,
  /** Climb allowed at the minimum speed (a soft "stall": the nose won't go higher). */
  stallClimb: 5 * RAD,
  boostAccel: 16,
  boostTime: 1.1,
  goldBoost: 1.2,
  blueBoost: 5,
  blueTime: 1.4,
  maxCharges: 3,
  updraftLift: 13,
  /** Crash: a head-on speed into a block above this is a big crash (respawn), else a bounce. */
  bigCrash: 17,
  respawnTime: 1.5,
  tumbleTime: 0.7,
  rollTime: 0.6,
  rollBoost: 4,
  rollCooldown: 2.5,
  /** Ground assist: clearance kept below (m) and how far ahead it looks (s). */
  assistClear: 7,
  assistAhead: 0.9,
  awayMs: 2500,
} as const;
export const LEVELS: Record<BotLevel, { cruise: number; max: number; wander: number; rings: number; boost: number; aim: number }> = {
  rookie: { cruise: 19, max: 33, wander: 2.2, rings: 0.4, boost: 0, aim: 2.0 },
  club: { cruise: 21, max: 37, wander: 1.5, rings: 0.75, boost: 2, aim: 2.5 },
  pro: { cruise: 22, max: 40, wander: 0.8, rings: 1, boost: 1, aim: 3.0 },
};
type Phys = {
  lastSeen: number;
  live: boolean;
  touch: boolean;
  bankRaw: number;
  pitchRaw: number;
  brakeHeld: boolean;
  assist: boolean;
  ids: { boost: number; flick: number; shake: number };
  kbSeq: number;
  hint: number;
  /** When each ring was last taken (unwrapped progress), for once-per-lap and re-arming. */
  taken: Map<number, { u: number; t: number }>;
  pickups: Map<number, number>;
  goldK: number;
  cpMissedSaid: boolean;
  wrongT: number;
  diveT: number;
  diveSaid: boolean;
  rollCd: number;
  bumps: number[];
  phase: number;
  lastPlace: number;
  lapStart: number;
  lapSaid: number;
  turnBackSaid: number;
  lastRingAt: number;
};
const phys = new WeakMap<Flyer, Phys>();
const P = (f: Flyer) => {
  let p = phys.get(f);
  if (!p) phys.set(f, (p = freshPhys(0)));
  return p;
};
function freshPhys(phase: number): Phys {
  return {
    lastSeen: 0,
    live: false,
    touch: false,
    bankRaw: 0,
    pitchRaw: 0,
    brakeHeld: false,
    assist: true,
    ids: { boost: -1, flick: -1, shake: -1 },
    kbSeq: -1,
    hint: -1,
    taken: new Map(),
    pickups: new Map(),
    goldK: 0,
    cpMissedSaid: false,
    wrongT: 0,
    diveT: 0,
    diveSaid: false,
    rollCd: 0,
    bumps: [],
    phase,
    lastPlace: 0,
    lapStart: 0,
    lapSaid: 1,
    turnBackSaid: -99,
    lastRingAt: -99,
  };
}
export const physOf = (f: Flyer) => P(f);
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const randSeed = () => randomBytes(4).readUInt32LE(0) | 0;

export function flyer(id: string, name: string, bot: BotLevel | null = null): Flyer {
  return {
    id,
    name,
    bot,
    kb: false,
    display: "host",
    outfit: "classic",
    gear: { paddle: 0, shoes: 0, eyes: 0 },
    color: 0,
    connected: !bot,
    ready: !!bot,
    waiting: false,
    auto: false,
    x: 0,
    y: 0,
    z: 0,
    h: 0,
    p: 0,
    b: 0,
    v: 0,
    bankIn: 0,
    pitchIn: 0,
    boosts: 0,
    boostT: 0,
    brake: false,
    roll: 0,
    tumble: 0,
    respawn: 0,
    lift: 0,
    lap: 1,
    cps: 0,
    missed: false,
    wrong: false,
    u: 0,
    s: 0,
    place: 1,
    streak: 0,
    bestStreak: 0,
    rings: 0,
    finished: 0,
    best: 0,
    laps: [],
    crashes: 0,
  };
}
export function newGlide(mode: GlideMode = "race", courseId: CourseId = "islands", laps = 2, bots = 5, level: BotLevel = "club", seed = randSeed()): Glide {
  const g: Glide = {
    game: "glide",
    mode,
    course: courseId,
    laps: clamp(Math.round(laps), 1, 3),
    bots: clamp(Math.round(bots), 0, 7),
    level,
    phase: "lobby",
    clock: 0,
    paused: false,
    message: "Scan the QR with a phone to fly",
    event: 0,
    callouts: [],
    shared: false,
    flyers: [],
    seed,
    left: CHALLENGE_TIME,
  };
  course(courseId);
  park(g);
  return g;
}
const say = (g: Glide, m: string) => {
  g.message = m;
  g.event++;
};
function callout(g: Glide, who: string, text: string, kind = "good") {
  g.callouts.push({ who, text, kind, at: Math.round(g.clock * 1000) / 1000 + g.event * 1e-6 });
  if (g.callouts.length > 24) g.callouts.splice(0, g.callouts.length - 24);
  g.event++;
}
export const humans = (g: Glide) => g.flyers.filter((f) => !f.bot);
const racing = (g: Glide) => g.flyers.filter((f) => !f.waiting);
const C = () => CHECKS.length;

// ——————————————————————————— Lobby ———————————————————————————
export function addFlyer(g: Glide, id: string, name: string, outfit: Outfit, gear: Gear, color: number, display: string, kb = false) {
  const people = humans(g);
  if (g.mode === "trial" && people.length >= 1) throw Error("Time trial is for one flyer. Pick Race for more.");
  if (people.length >= MAX_FLYERS) throw Error("This sky is full (8 flyers)");
  const f = flyer(id, name.slice(0, 16) || "Flyer");
  f.outfit = outfit;
  f.gear = gear;
  f.color = ((color % WINGS.length) + WINGS.length) % WINGS.length;
  f.display = display || "host";
  f.kb = kb;
  f.connected = true;
  f.ready = kb;
  f.waiting = g.phase === "countdown" || g.phase === "race";
  phys.set(f, freshPhys(g.flyers.length * 1.7));
  P(f).lastSeen = Date.now();
  if (kb) P(f).live = true;
  // Humans fly ahead of the bots on the grid.
  const firstBot = g.flyers.findIndex((q) => q.bot);
  if (firstBot < 0) g.flyers.push(f);
  else g.flyers.splice(firstBot, 0, f);
  if (!f.waiting) park(g);
  say(g, f.waiting ? `${f.name} joined · flies from the next race` : `${f.name} joined`);
  return f;
}
export function removeFlyer(g: Glide, id: string) {
  g.flyers = g.flyers.filter((f) => f.id !== id);
  g.event++;
}
export function setOptions(g: Glide, a: Record<string, unknown>) {
  if (g.phase === "countdown" || g.phase === "race") throw Error("Change the options between races");
  if (a.mode === "race" || a.mode === "trial" || a.mode === "challenge") {
    if (a.mode === "trial" && humans(g).length > 1) throw Error("Time trial is for one flyer");
    g.mode = a.mode;
  }
  if (typeof a.course === "string" && ["islands", "caverns", "canyon", "lantern"].includes(a.course)) g.course = a.course as CourseId;
  if (Number.isInteger(a.laps)) g.laps = clamp(a.laps as number, 1, 3);
  if (Number.isInteger(a.bots)) g.bots = clamp(a.bots as number, 0, 7);
  if (a.level === "rookie" || a.level === "club" || a.level === "pro") g.level = a.level;
  if (typeof a.shared === "boolean") g.shared = a.shared;
  course(g.course);
  g.phase = "lobby";
  park(g);
  g.event++;
}
/** Everyone on the grid behind the start line, still (lobby and countdown). */
function park(g: Glide) {
  const c = course(g.course);
  racing(g).forEach((f, k) => {
    const row = Math.floor(k / 2),
      col = k % 2;
    const s = -16 - row * 7;
    const p = pointAt(c.line, s, (col ? 4 : -4) + (row % 2 ? 1.5 : -1.5), 0);
    f.x = p.x;
    f.y = p.y;
    f.z = p.z;
    f.h = Math.atan2(p.tz, p.tx);
    f.p = 0;
    f.b = 0;
    f.v = 0;
    f.u = s;
    f.s = ((s % c.line.L) + c.line.L) % c.line.L;
    P(f).hint = p.i;
  });
}
export function startGlide(g: Glide) {
  if (g.phase === "countdown" || g.phase === "race") throw Error("Already flying");
  const R = rng(g.seed);
  // Bots fill the sky (not in a time trial).
  g.flyers = g.flyers.filter((f) => !f.bot);
  for (const f of g.flyers) f.waiting = false;
  if (g.mode !== "trial") {
    const n = Math.min(g.bots, MAX_FLYERS - g.flyers.length);
    const names = [...BOT_NAMES];
    for (let i = 0; i < n; i++) {
      const name = names.splice(Math.floor(R() * names.length), 1)[0];
      const b = flyer("bot" + i, name, g.level);
      b.color = (i + 1 + g.flyers.length) % WINGS.length;
      b.outfit = (["classic", "astro", "headband", "chef", "visor"] as Outfit[])[i % 5] ?? "classic";
      phys.set(b, freshPhys(R() * 6.28));
      g.flyers.push(b);
    }
  }
  if (!g.flyers.length) throw Error("No flyers yet: scan the QR, or add a keyboard flyer");
  for (const f of g.flyers) {
    const keep = P(f);
    const fresh = freshPhys(keep.phase);
    phys.set(f, { ...fresh, lastSeen: keep.lastSeen, live: keep.live, touch: keep.touch, assist: keep.assist, ids: keep.ids, kbSeq: keep.kbSeq });
    Object.assign(f, { boosts: 1, boostT: 0, roll: 0, tumble: 0, respawn: 0, lift: 0, lap: 1, cps: 0, missed: false, wrong: false, streak: 0, bestStreak: 0, rings: 0, finished: 0, best: 0, laps: [], crashes: 0, bankIn: 0, pitchIn: 0, brake: false });
  }
  g.callouts = [];
  g.clock = -3;
  g.left = CHALLENGE_TIME;
  g.paused = false;
  g.phase = "countdown";
  park(g);
  for (const f of g.flyers) P(f).goldK = firstGold(course(g.course), f.u);
  say(g, "3 · 2 · 1 …");
}
export function toLobby(g: Glide) {
  g.flyers = g.flyers.filter((f) => !f.bot);
  for (const f of g.flyers) f.waiting = false;
  g.phase = "lobby";
  g.paused = false;
  g.clock = 0;
  park(g);
  say(g, "Pick a course and press Start");
}
export function raceAgain(g: Glide) {
  toLobby(g);
  g.seed = randSeed();
  startGlide(g);
}

// ——————————————————————————— Input ———————————————————————————
export function glideFieldsOk(a: Record<string, unknown>) {
  for (const k of ["boostId", "flickId", "shakeId"]) if (a[k] !== undefined && (!Number.isSafeInteger(a[k]) || (a[k] as number) < 0)) return false;
  for (const k of ["brake", "assist", "touch"]) if (a[k] !== undefined && typeof a[k] !== "boolean") return false;
  for (const k of ["mx", "mz"]) if (typeof a[k] !== "number" || !Number.isFinite(a[k]) || Math.abs(a[k] as number) > 1) return false;
  return true;
}
/** Apply one validated phone packet (or the TV keyboard's): steering plus presses with ids. */
export function glideInput(g: Glide, f: Flyer, a: Input & Record<string, any>, now = Date.now()) {
  const p = P(f);
  p.lastSeen = now;
  p.touch = a.touch === true;
  p.live = f.kb || p.touch || (a.sensors && a.calibrated);
  if (!f.connected || (f.auto && p.live)) g.event++;
  f.connected = true;
  if (p.live) f.auto = false;
  p.bankRaw = clamp(a.mx ?? 0, -1, 1);
  p.pitchRaw = clamp(a.mz ?? 0, -1, 1);
  p.brakeHeld = a.brake === true;
  if (typeof a.assist === "boolean") p.assist = a.assist;
  if (f.waiting) return;
  const flying = g.phase === "race" && !g.paused && !f.finished;
  const fresh = (key: "boost" | "flick" | "shake", v: unknown) => {
    if (typeof v !== "number" || v <= p.ids[key]) return false;
    p.ids[key] = v;
    return true;
  };
  if (fresh("boost", a.boostId) && flying) useBoost(g, f);
  if (fresh("flick", a.flickId) && flying) barrelRoll(g, f);
  if (fresh("shake", a.shakeId) && flying) {
    if (f.respawn > 0.4) f.respawn = 0.4;
    if (f.tumble > 0) f.tumble = 0;
  }
}
/** A phone that rejoins (reload) starts its press counters again. */
export function resetIds(f: Flyer) {
  P(f).ids = { boost: -1, flick: -1, shake: -1 };
}
/** TV keyboard packets: their own increasing sequence per keyboard flyer. */
export function keyboardInput(g: Glide, f: Flyer, a: Record<string, any>, now = Date.now()) {
  const p = P(f);
  if (!f.kb || !Number.isSafeInteger(a.seq) || a.seq <= p.kbSeq || !glideFieldsOk(a)) return false;
  p.kbSeq = a.seq;
  glideInput(g, f, { ...(a as any), sensors: true, calibrated: true }, now);
  return !f.waiting;
}
function useBoost(g: Glide, f: Flyer) {
  if (f.boosts <= 0 || f.respawn > 0 || f.boostT > 0.25) return;
  f.boosts--;
  f.boostT = FLIGHT.boostTime;
  callout(g, f.id, "BOOST!", "boost");
}
function barrelRoll(g: Glide, f: Flyer) {
  const p = P(f);
  if (p.rollCd > 0 || f.respawn > 0 || f.tumble > 0) return;
  f.roll = FLIGHT.rollTime;
  f.v = Math.min(f.v + FLIGHT.rollBoost, FLIGHT.boostMax);
  p.rollCd = FLIGHT.rollCooldown;
  callout(g, f.id, "BARREL ROLL!", "trick");
}
export function glideAway(g: Glide, now = Date.now()) {
  const flying = g.phase === "race" || g.phase === "countdown";
  for (const f of g.flyers) {
    if (f.bot) continue;
    if (f.connected && now - P(f).lastSeen > FLIGHT.awayMs) {
      f.connected = false;
      g.event++;
    }
    // A phone that dropped (or isn't live) flies on autopilot until it's back.
    const auto = flying && !f.waiting && !glideLive(f, now);
    if (auto !== f.auto) {
      f.auto = auto;
      if (auto) say(g, `${f.name}'s ${f.kb ? "keyboard" : "phone"} isn't live · autopilot is flying until it's back`);
      else g.event++;
    }
  }
}
/** The phone left the page (locked screen, switched apps). */
export function glideBackground(g: Glide, f: Flyer) {
  f.connected = false;
  P(f).lastSeen = 0;
  if (g.phase === "race" || g.phase === "countdown") f.auto = true;
  g.event++;
}
export function glideLive(f: Flyer, now = Date.now()) {
  const p = P(f);
  return f.connected && now - p.lastSeen < 2000 && p.live;
}

// ——————————————————————————— Flight ———————————————————————————
function firstGold(c: Course, u: number) {
  let k = 0;
  while (goldU(c, k) < u) k++;
  return k;
}
const golds = new WeakMap<Course, Ring[]>();
function goldList(c: Course) {
  let g = golds.get(c);
  if (!g) golds.set(c, (g = c.rings.filter((r) => r.kind === "gold")));
  return g;
}
function goldU(c: Course, k: number) {
  const gl = goldList(c);
  return Math.floor(k / gl.length) * c.line.L + gl[k % gl.length].s;
}
const cpU = (c: Course, n: number) => Math.floor(n / C()) * c.line.L + c.checks[n % C()].s;

/** Autopilot and bots: follow the racing line (and its rings) through the same flight model. */
function pilot(g: Glide, c: Course, f: Flyer, level: BotLevel, mayBoost: boolean) {
  const lv = LEVELS[level];
  const p = P(f);
  const look = 10 + f.v * 0.4;
  const wander = lv.wander * Math.sin(g.clock * 0.37 + p.phase) + 0.6 * Math.sin(g.clock * 1.1 + p.phase * 2);
  let tx: number, ty: number, tz: number;
  if (f.missed || f.wrong) {
    // Fly back toward the checkpoint that was missed (or the line ahead when turned around).
    const ck = c.checks[f.cps % C()];
    const q = pointAt(c.line, ck.s + 10);
    tx = q.x;
    ty = q.y;
    tz = q.z;
  } else {
    const q = pointAt(c.line, f.s + look, wander, 0);
    tx = q.x;
    ty = q.y;
    tz = q.z;
    // Aim for the next ring if it's close ahead (bots like rings too; better bots more often).
    const gl = goldList(c);
    const ring = gl[p.goldK % gl.length];
    const ahead = goldU(c, p.goldK) - f.u;
    if (ring && ahead > 6 && ahead < look + 10 && Math.sin(p.phase * 13 + p.goldK) * 0.5 + 0.5 < lv.rings) {
      tx = ring.x;
      ty = ring.y;
      tz = ring.z;
    }
  }
  // How hard the line bends over the next ~40 m: brake for it and save boosts for straights.
  const a0 = pointAt(c.line, f.s + 5),
    a1 = pointAt(c.line, f.s + 45);
  const bend = Math.abs(angle(Math.atan2(a1.tz, a1.tx) - Math.atan2(a0.tz, a0.tx)));
  const need = bend / (40 / Math.max(15, f.v));
  const want = Math.atan2(tz - f.z, tx - f.x);
  const err = angle(want - f.h);
  const flat = Math.hypot(tx - f.x, tz - f.z) || 1;
  const climb = Math.atan2(ty - f.y, flat);
  f.bankIn = clamp(err * lv.aim - f.b * 0.25, -1, 1);
  f.pitchIn = clamp((-climb * 1.5 + f.p * 0.2) / FLIGHT.maxDive, -1, 1);
  f.brake = (Math.abs(err) > 1.2 && f.v > 26) || (need > FLIGHT.turn * 0.75 && f.v > 24);
  if (mayBoost && lv.boost && f.boosts >= lv.boost && Math.abs(err) < 0.08 && bend < 0.25 && f.boostT <= 0 && f.respawn <= 0 && !f.missed) useBoost(g, f);
}
function nearGround(c: Course, f: Flyer) {
  const w = c.world;
  // Not in a tunnel: with rock just overhead too, pulling up would only hit the roof.
  for (let d = 2; d <= 10; d += 2) if (solidAt(w, f.x, f.y + d, f.z)) return false;
  for (let d = 2; d <= FLIGHT.assistClear; d += 2.5) if (solidAt(w, f.x, f.y - d, f.z)) return true;
  // And straight ahead along the flight path.
  const cp = Math.cos(f.p),
    vx = Math.cos(f.h) * cp,
    vz = Math.sin(f.h) * cp,
    vy = Math.sin(f.p);
  for (let k = 1; k <= 3; k++) {
    const t = (FLIGHT.assistAhead * k * Math.max(f.v, 15)) / 3;
    if (solidAt(w, f.x + vx * t, f.y + vy * t - 2, f.z + vz * t) && vy < 0.1) return true;
  }
  const sea = c.def.sea;
  return sea > 0 && f.y - sea < FLIGHT.assistClear;
}
function inUpdraft(c: Course, f: Flyer) {
  for (const u of c.updrafts) if (f.y > u.y0 && f.y < u.y1 && (f.x - u.x) ** 2 + (f.z - u.z) ** 2 < u.r * u.r) return true;
  return false;
}
function respawnAt(g: Glide, c: Course, f: Flyer) {
  // Back at the last checkpoint passed (or the start), level, at cruise speed.
  const n = Math.max(0, f.cps - 1);
  const ck = f.cps ? c.checks[n % C()] : null;
  const s = ck ? ck.s + 4 : -16;
  const q = pointAt(c.line, s);
  f.x = q.x;
  f.y = q.y;
  f.z = q.z;
  f.h = Math.atan2(q.tz, q.tx);
  f.p = 0;
  f.b = 0;
  f.v = FLIGHT.cruise;
  f.lift = 0;
  f.tumble = 0;
  f.missed = false;
  f.wrong = false;
  const p = P(f);
  p.hint = q.i;
  p.wrongT = 0;
  p.bumps = [];
  p.cpMissedSaid = false;
  f.u = ck ? Math.floor(n / C()) * c.line.L + s : s;
  f.s = q.i * c.line.ds;
  // Gold rings behind the respawn point no longer count as missed.
  while (goldU(c, p.goldK) < f.u + 2) p.goldK++;
  void g;
}
function crash(g: Glide, c: Course, f: Flyer, big: boolean, why: string) {
  f.crashes++;
  if (f.streak >= 3) callout(g, f.id, "STREAK LOST", "bad");
  if (big) {
    f.respawn = FLIGHT.respawnTime;
    f.v = 0;
    f.boostT = 0;
    f.streak = 0;
    callout(g, f.id, why, "bad");
  } else {
    f.tumble = FLIGHT.tumbleTime;
    callout(g, f.id, why, "bad");
  }
  void c;
}
function fly(g: Glide, c: Course, f: Flyer, dt: number) {
  const p = P(f);
  if (f.respawn > 0) {
    f.respawn -= dt;
    if (f.respawn <= 0) {
      f.respawn = 0;
      respawnAt(g, c, f);
    }
    return;
  }
  const done = !!f.finished || g.phase === "results";
  const lv = f.bot ?? "club";
  if (f.bot || f.auto || done) pilot(g, c, f, lv, !!f.bot && !done);
  else {
    // Phone steering, smoothed again here (~30 Hz packets → 120 Hz flight).
    const k = 1 - Math.exp(-dt / 0.06);
    f.bankIn += (p.bankRaw - f.bankIn) * k;
    f.pitchIn += (p.pitchRaw - f.pitchIn) * k;
    f.brake = p.brakeHeld;
  }
  const L = f.bot ? LEVELS[f.bot] : LEVELS.pro;
  const control = f.tumble > 0 ? 0.3 : 1;
  // Bank: toward the input, quicker back to level when the yoke is near centre (auto-level).
  const bankGoal = f.bankIn * FLIGHT.maxBank * control;
  const bankTau = Math.abs(f.bankIn) < 0.08 ? 0.12 : 0.18;
  f.b += (bankGoal - f.b) * (1 - Math.exp(-dt / bankTau));
  const turn = (f.brake ? FLIGHT.brakeTurn : FLIGHT.turn) * (Math.sin(f.b) / Math.sin(FLIGHT.maxBank));
  f.h = angle(f.h + turn * dt);
  // Pitch: dive up to 36°, climb up to 25° (less as speed drops: a soft stall, never a fall).
  let goal = -f.pitchIn * (f.pitchIn > 0 ? FLIGHT.maxDive : FLIGHT.maxClimb) * control;
  const climbCap = FLIGHT.stallClimb + (FLIGHT.maxClimb - FLIGHT.stallClimb) * clamp((f.v - FLIGHT.min) / (22 - FLIGHT.min), 0, 1);
  goal = Math.min(goal, climbCap);
  if ((f.bot || f.auto || p.assist) && nearGround(c, f)) goal = Math.max(goal, 11 * RAD);
  if (f.y > WORLD_TOP - 12) goal = Math.min(goal, -8 * RAD);
  f.p += (goal - f.p) * (1 - Math.exp(-dt / 0.3));
  // Speed: diving trades height for speed, climbing spends it, drag settles toward cruise.
  const cruise = f.bot ? L.cruise : FLIGHT.cruise;
  let a = -FLIGHT.gravity * Math.sin(f.p) - FLIGHT.drag * (f.v - cruise);
  if (f.boostT > 0) {
    a += FLIGHT.boostAccel;
    f.boostT = Math.max(0, f.boostT - dt);
  }
  if (f.brake && f.v > FLIGHT.min) a -= FLIGHT.brakeDecel;
  f.v += a * dt;
  const top = f.boostT > 0 ? FLIGHT.boostMax : f.bot ? L.max : FLIGHT.max;
  if (f.v > top) f.v -= (f.v - top) * Math.min(1, dt * 2.5);
  f.v = Math.max(FLIGHT.min, f.v);
  // Updrafts lift you (no speed cost).
  const liftGoal = inUpdraft(c, f) ? FLIGHT.updraftLift : 0;
  f.lift += (liftGoal - f.lift) * (1 - Math.exp(-dt / 0.5));
  f.roll = Math.max(0, f.roll - dt);
  f.tumble = Math.max(0, f.tumble - dt);
  p.rollCd = Math.max(0, p.rollCd - dt);
  // Move.
  const prev = [f.x, f.y, f.z];
  const cp = Math.cos(f.p);
  f.x += Math.cos(f.h) * cp * f.v * dt;
  f.z += Math.sin(f.h) * cp * f.v * dt;
  f.y += (Math.sin(f.p) * f.v + f.lift) * dt;
  // Stay in the sky: turn back at the edge of the world.
  const edge = 246;
  if (Math.abs(f.x) > edge || Math.abs(f.z) > edge) {
    const home = Math.atan2(-f.z, -f.x);
    f.h = angle(f.h + clamp(angle(home - f.h), -2 * dt, 2 * dt));
    f.x = clamp(f.x, -254, 254);
    f.z = clamp(f.z, -254, 254);
    if (g.clock - p.turnBackSaid > 3) {
      p.turnBackSaid = g.clock;
      callout(g, f.id, "TURN BACK", "bad");
    }
  }
  // Water: a splash (big crash, back at the checkpoint).
  const inWater = blockAtPos(c.world, f.x, f.y, f.z) === WATER && (solidAt(c.world, f.x, f.y - 2, f.z) || solidAt(c.world, f.x, f.y - 4, f.z));
  if ((c.def.sea > 0 && f.y < c.def.sea) || inWater) {
    crash(g, c, f, true, "SPLASH!");
    return;
  }
  // Blocks: a glancing hit bounces you, a hard one is a big crash.
  if (solidAt(c.world, f.x, f.y, f.z)) {
    const vx = (f.x - prev[0]) / dt,
      vy = (f.y - prev[1]) / dt,
      vz = (f.z - prev[2]) / dt;
    // Which face was crossed: test each axis alone.
    let nx = 0,
      ny = 0,
      nz = 0;
    if (solidAt(c.world, f.x, prev[1], prev[2])) nx = -Math.sign(vx) || 1;
    if (solidAt(c.world, prev[0], f.y, prev[2])) ny = -Math.sign(vy) || 1;
    if (solidAt(c.world, prev[0], prev[1], f.z)) nz = -Math.sign(vz) || 1;
    if (!nx && !ny && !nz) ny = vy > 0 ? -1 : 1;
    const nl = Math.hypot(nx, ny, nz);
    const head = Math.abs((vx * nx + vy * ny + vz * nz) / nl);
    f.x = prev[0];
    f.y = prev[1];
    f.z = prev[2];
    p.bumps = p.bumps.filter((t) => g.clock - t < 3);
    p.bumps.push(g.clock);
    if (head > FLIGHT.bigCrash || p.bumps.length >= 3) {
      crash(g, c, f, true, "CRASH!");
      return;
    }
    // Bounce: off a floor or ceiling the nose levels; off a wall the heading reflects.
    if (ny) f.p = ny > 0 ? 8 * RAD : -8 * RAD;
    if (nx || nz) {
      let dx = Math.cos(f.h),
        dz = Math.sin(f.h);
      if (nx) dx = Math.abs(dx) * Math.sign(nx);
      if (nz) dz = Math.abs(dz) * Math.sign(nz);
      f.h = Math.atan2(dz, dx);
    }
    f.v = Math.max(FLIGHT.min, f.v * 0.62);
    f.lift = 0;
    crash(g, c, f, false, "BUMP!");
  }
  progress(g, c, f, prev);
}
/** Progress along the line, rings, pickups, checkpoints and laps for one tick of movement. */
function progress(g: Glide, c: Course, f: Flyer, prev: number[]) {
  const p = P(f);
  const line = c.line;
  const near = nearest(line, f.x, f.y, f.z, p.hint, 40);
  let ds = near.s - f.s;
  if (ds > line.L / 2) ds -= line.L;
  if (ds < -line.L / 2) ds += line.L;
  // A far jump (rare: corner cutting across the loop) resyncs from a full search.
  if (Math.abs(ds) > 60) {
    const full = nearest(line, f.x, f.y, f.z, -1);
    p.hint = full.i;
    f.s = full.s;
  } else {
    p.hint = near.i;
    f.s = near.s;
    f.u += ds;
  }
  const here = [f.x, f.y, f.z];
  const tan = pointAt(line, f.s);
  const fwd = Math.cos(f.h) * Math.cos(f.p) * tan.tx + Math.sin(f.p) * tan.ty + Math.sin(f.h) * Math.cos(f.p) * tan.tz;
  p.wrongT = fwd < -0.25 ? p.wrongT + DT : 0;
  const wrong = p.wrongT > 1.2;
  if (wrong !== f.wrong) {
    f.wrong = wrong;
    g.event++;
  }
  const challenge = g.mode === "challenge";
  // Rings near here: tested on the path between the last tick and this one.
  for (const r of c.rings) {
    let d = r.s - f.s;
    if (d > line.L / 2) d -= line.L;
    if (d < -line.L / 2) d += line.L;
    if (Math.abs(d) > 40) continue;
    const side = crossRing(r, prev, here);
    if (!side) continue;
    if (r.kind === "check") continue;
    const last = p.taken.get(r.id);
    const again = challenge ? !last || g.clock - last.t > 8 : !last || f.u - last.u > line.L * 0.6;
    if (!again) continue;
    p.taken.set(r.id, { u: f.u, t: g.clock });
    f.rings++;
    p.lastRingAt = g.clock;
    if (r.kind === "boost") {
      f.v = Math.min(FLIGHT.boostMax, f.v + FLIGHT.blueBoost);
      f.boostT = Math.max(f.boostT, FLIGHT.blueTime);
      callout(g, f.id, "BOOST RING!", "boost");
    } else {
      f.v = Math.min(Math.max(f.v, FLIGHT.max), f.v + FLIGHT.goldBoost);
      f.streak++;
      f.bestStreak = Math.max(f.bestStreak, f.streak);
      if (f.streak % 5 === 0) {
        if (f.boosts < FLIGHT.maxCharges) f.boosts++;
        callout(g, f.id, `RING STREAK x${f.streak}!`, "streak");
      } else g.event++;
    }
  }
  // Checkpoints: the next one counts through its ring (a little generous at the rim).
  if (!challenge) {
    const ck = c.checks[f.cps % C()];
    if (crossRing(ck, prev, here, 3)) passCheckpoint(g, c, f);
  }
  // Gold rings passed without going through one break the streak.
  if (!challenge) {
    while (f.u > goldU(c, p.goldK) + 8) {
      const ring = goldList(c)[p.goldK % goldList(c).length];
      const t = p.taken.get(ring.id);
      const got = t && Math.abs(t.u - goldU(c, p.goldK)) < 60;
      if (!got && f.streak) {
        if (f.streak >= 3) callout(g, f.id, "STREAK LOST", "bad");
        f.streak = 0;
        g.event++;
      }
      p.goldK++;
    }
  } else if (f.streak && g.clock - p.lastRingAt > 5) {
    f.streak = 0;
    g.event++;
  }
  // Crystals: a boost charge.
  for (const k of c.pickups) {
    const last = p.pickups.get(k.id);
    if (last !== undefined && (challenge ? g.clock - last < 10 : f.u - last < line.L * 0.6)) continue;
    if (segDist(prev, here, [k.x, k.y, k.z]) > 3.4) continue;
    p.pickups.set(k.id, challenge ? g.clock : f.u);
    if (f.boosts < FLIGHT.maxCharges) f.boosts++;
    callout(g, f.id, "+1 BOOST", "boost");
  }
  // Missed the next checkpoint: loop back to it.
  if (!challenge && !f.finished) {
    const miss = f.u > cpU(c, f.cps) + 30;
    if (miss !== f.missed) {
      f.missed = miss;
      g.event++;
      if (miss && !p.cpMissedSaid) {
        p.cpMissedSaid = true;
        callout(g, f.id, "MISSED CHECKPOINT · LOOP BACK", "bad");
      }
    }
  }
  // NICE DIVE: a long, fast dive.
  if (f.p < -20 * RAD && f.v > 40) {
    p.diveT += DT;
    if (p.diveT > 1.2 && !p.diveSaid) {
      p.diveSaid = true;
      callout(g, f.id, "NICE DIVE!", "trick");
    }
  } else if (f.p > -5 * RAD) {
    p.diveT = 0;
    p.diveSaid = false;
  }
}
function passCheckpoint(g: Glide, c: Course, f: Flyer) {
  const p = P(f);
  f.cps++;
  f.missed = false;
  p.cpMissedSaid = false;
  const n = f.cps;
  if (n === 1) {
    p.lapStart = g.clock;
    g.event++;
    return;
  }
  if ((n - 1) % C() !== 0) {
    callout(g, f.id, "CHECKPOINT", "check");
    return;
  }
  // A lap: crossed the start/finish line again.
  const lapTime = g.clock - p.lapStart;
  p.lapStart = g.clock;
  f.laps.push(Math.round(lapTime * 1000) / 1000);
  if (!f.best || lapTime < f.best) f.best = Math.round(lapTime * 1000) / 1000;
  const done = Math.floor((n - 1) / C());
  if (done >= g.laps) {
    f.finished = Math.round(g.clock * 1000) / 1000;
    f.lap = g.laps;
    callout(g, f.id, "FINISHED!", "finish");
    return;
  }
  f.lap = done + 1;
  if (f.lap === g.laps && g.laps > 1) callout(g, f.id, "FINAL LAP!", "lap");
  else callout(g, f.id, `LAP ${f.lap}`, "lap");
  void c;
}
function rank(g: Glide) {
  const list = racing(g);
  const order = [...list].sort((a, b) => {
    if (g.mode === "challenge") return b.rings - a.rings || b.bestStreak - a.bestStreak;
    if (a.finished && b.finished) return a.finished - b.finished;
    if (a.finished || b.finished) return a.finished ? -1 : 1;
    return b.cps - a.cps || b.u - a.u;
  });
  order.forEach((f, i) => {
    const place = i + 1;
    if (f.place !== place) {
      const p = P(f);
      // Position changes for people (not in the first seconds, not every flicker).
      if (!f.bot && g.phase === "race" && g.clock > 4 && place < f.place && place !== p.lastPlace) callout(g, f.id, `UP TO ${ordinal(place).toUpperCase()}!`, "place");
      p.lastPlace = f.place;
      f.place = place;
      g.event++;
    }
  });
}
export function stepGlide(g: Glide, dt = DT) {
  if (g.paused || g.phase === "lobby") return;
  const c = course(g.course);
  if (g.phase === "countdown") {
    g.clock += dt;
    if (g.clock >= 0) {
      g.clock = 0;
      g.phase = "race";
      for (const f of racing(g)) {
        f.v = FLIGHT.cruise;
        f.p = -6 * RAD;
      }
      say(g, g.mode === "challenge" ? "Collect every ring you can!" : "GO!");
      callout(g, "*", "GO!", "go");
    }
    return;
  }
  g.clock += dt;
  for (const f of racing(g)) fly(g, c, f, dt);
  if (g.phase !== "race") return;
  rank(g);
  const people = racing(g).filter((f) => !f.bot);
  if (g.mode === "challenge") {
    g.left = Math.max(0, CHALLENGE_TIME - g.clock);
    if (g.left <= 0) finish(g, "Time! Most rings wins");
    return;
  }
  const pool = people.length ? people : racing(g);
  if (pool.every((f) => f.finished) || g.clock > 420) finish(g, g.mode === "trial" ? "Time trial done" : "Race over");
}
function finish(g: Glide, msg: string) {
  rank(g);
  g.phase = "results";
  const win = racing(g).find((f) => f.place === 1);
  say(g, win ? `${msg} · ${win.name} ${g.mode === "challenge" ? `takes it with ${win.rings} rings` : "wins"}` : msg);
}

// ——————————————————————————— Snapshots ———————————————————————————
const r2 = (v: number) => Math.round(v * 100) / 100;
const viewCache = new WeakMap<Glide, { clock: number; event: number; v: unknown }>();
/** The snapshot every screen gets (same for everyone: Sky Glide has no hidden information). */
export function glideView(g: Glide) {
  const hit = viewCache.get(g);
  if (hit && hit.clock === g.clock && hit.event === g.event) return hit.v;
  const v = {
    ...g,
    flyers: g.flyers.map((f) => ({ ...f, x: r2(f.x), y: r2(f.y), z: r2(f.z), h: r2(f.h), p: r2(f.p), b: r2(f.b), v: r2(f.v), u: r2(f.u), s: r2(f.s), lift: r2(f.lift), bankIn: r2(f.bankIn), pitchIn: r2(f.pitchIn), boostT: r2(f.boostT), roll: r2(f.roll), tumble: r2(f.tumble), respawn: r2(f.respawn), live: f.bot ? true : glideLive(f) })),
  };
  viewCache.set(g, { clock: g.clock, event: g.event, v });
  return v;
}
export function pauseGlide(g: Glide, on: boolean) {
  if (g.phase === "race" || g.phase === "countdown") g.paused = on;
  say(g, g.paused ? "Paused" : "Flying");
}

/**
 * Sportle Sky Aces on the server: flight, guns, missiles, flares, mines, pickups, the storm,
 * damage, ejections, bots, modes, placings and results. Runs on the shared 120 Hz loop. Phones send
 * stick (bank, pitch) ~40 times a second, held buttons (guns, afterburner, air brake) and one-shot
 * presses with ids that are applied once (missile, switch weapon, flares, barrel roll, cheer,
 * next view). Everything that decides the game happens here; screens only draw it.
 *
 * Family-friendly by design: a jet that goes down bursts, and its pilot always ejects and floats
 * down under a parachute.
 */
import { randomBytes } from "node:crypto";
import { AIRFRAMES, applyDamage, clamp, eject, flyStep, forward, newCraft, stepChute, velocity, wrapAngle } from "../shared/aircraft.ts";
import type { Controls, Craft, FlightEnv, JetType } from "../shared/aircraft.ts";
import {
  blastFalloff,
  bearing,
  dropFlares,
  dropMine,
  fireRound,
  flareDecoy,
  fromBehind,
  gunTick,
  launchMissile,
  leadPoint,
  mineTriggered,
  newGun,
  newLock,
  offBoresight,
  radarTrack,
  steerMissile,
  stepFlares,
  stepMine,
  stepRounds,
  sweptHit,
  updateLock,
} from "../shared/munitions.ts";
import type { Flare, GunState, HitBody, Lock as SeekLock, Mine, Missile, Round, V3 } from "../shared/munitions.ts";
import {
  BOT_NAMES,
  CEILING,
  DECK,
  FACTIONS,
  MAPS,
  MAX_HUMANS,
  MAX_JETS,
  PERSONAS,
  SECONDARIES,
  TUNING,
  CRATE_NAMES,
  groundAt,
  groundFor,
  inObstacle,
  jetName,
  mapDef,
  ordinal,
  rng,
  terrain,
} from "../shared/jets.ts";
import type { Aces, BotLevel, Crate, CrateKind, Jet, MapId, Mode, Persona, Secondary, Squads, Terrain, TimeId } from "../shared/jets.ts";
import type { Gear, Input, Outfit } from "../shared/types.ts";

const DT = 1 / 120;
const RAD = Math.PI / 180;
const randSeed = () => randomBytes(4).readUInt32LE(0) | 0;

/** Per-jet server-only state (inputs, guns, seekers, bot brain). */
type Phys = {
  lastSeen: number;
  live: boolean;
  touch: boolean;
  bank: number;
  pitch: number;
  fire: boolean;
  burner: boolean;
  brake: boolean;
  look: boolean;
  assist: boolean;
  autoLevel: boolean;
  ids: { missile: number; sw: number; flare: number; roll: number; cheer: number; next: number };
  kbSeq: number;
  gun: GunState;
  seek: SeekLock;
  prev: V3;
  swarmLeft: number;
  swarmT: number;
  takedowns: number[];
  lockSaid: boolean;
  warned: Set<number>;
  /** Bot brain. */
  think: number;
  target: string | null;
  goal: "hunt" | "crate" | "zone" | "evade" | "wander";
  evadeT: number;
  evadeDir: number;
  flared: Set<number>;
  wander: number;
  drone: boolean;
  /** Training: what the pilot has done. */
  sawLeft: boolean;
  sawRight: boolean;
  sawUp: boolean;
  sawDown: boolean;
  burnT: number;
  edgeSaid: number;
  stormSaid: number;
  lockStart: number;
  /** Stick smoothed on the server, and the catapult roll's length. */
  sbank: number;
  spitch: number;
  catT: number;
};
const phys = new WeakMap<Jet, Phys>();
function freshPhys(): Phys {
  return {
    lastSeen: 0,
    live: false,
    touch: false,
    bank: 0,
    pitch: 0,
    fire: false,
    burner: false,
    brake: false,
    look: false,
    assist: true,
    autoLevel: false,
    ids: { missile: -1, sw: -1, flare: -1, roll: -1, cheer: -1, next: -1 },
    kbSeq: -1,
    gun: newGun(),
    seek: newLock(),
    prev: [0, 0, 0],
    swarmLeft: 0,
    swarmT: 0,
    takedowns: [],
    lockSaid: false,
    warned: new Set(),
    think: 0,
    target: null,
    goal: "wander",
    evadeT: 0,
    evadeDir: 1,
    flared: new Set(),
    wander: 0,
    drone: false,
    sawLeft: false,
    sawRight: false,
    sawUp: false,
    sawDown: false,
    burnT: 0,
    edgeSaid: -99,
    stormSaid: -99,
    lockStart: 0,
    sbank: 0,
    spitch: 0,
    catT: 0,
  };
}
const P = (j: Jet) => {
  let p = phys.get(j);
  if (!p) phys.set(j, (p = freshPhys()));
  return p;
};
export const physOf = (j: Jet) => P(j);

/** Per-match server-only state: live rounds, missiles with their full guidance state, flares, mines. */
type World = {
  rounds: Round[];
  missiles: Missile[];
  flares: Flare[];
  mines: Mine[];
  next: number;
  batch: number;
  rnd: () => number;
  dropT: number;
  /** Training: the step's own timer and drones. */
  stepT: number;
  trainMissile: number;
  lastLag: number;
};
const worlds = new WeakMap<Aces, World>();
function W(a: Aces) {
  let w = worlds.get(a);
  if (!w) worlds.set(a, (w = { rounds: [], missiles: [], flares: [], mines: [], next: 1, batch: 1, rnd: rng(a.seed), dropT: 0, stepT: 0, trainMissile: -1, lastLag: 0 }));
  return w;
}
export const worldOf = (a: Aces) => W(a);

export function jet(id: string, name: string, bot: BotLevel | null = null): Jet {
  return {
    id,
    name,
    bot,
    persona: "aggressive",
    kb: false,
    display: "host",
    outfit: "classic",
    gear: { paddle: 0, shoes: 0, eyes: 0 },
    type: "talon",
    color: 0,
    team: 0,
    connected: !bot,
    ready: !!bot,
    waiting: false,
    auto: false,
    x: 0,
    y: 500,
    z: 0,
    h: 0,
    p: 0,
    b: 0,
    v: 0,
    g: 1,
    boost: 1,
    armor: 40,
    hp: 100,
    shield: 0,
    down: false,
    out: false,
    respawn: 0,
    relaunch: 0,
    relaunched: false,
    weapon: "heat",
    ammo: { heat: 0, radar: 0, swarm: 0, mine: 0 },
    flares: TUNING.flaresStart,
    flareT: 0,
    heat: 0,
    over: false,
    firing: false,
    burner: false,
    brake: false,
    lock: { target: null, k: 0, locked: false },
    lockedBy: 0,
    warn: null,
    warnD: 0,
    overdrive: 0,
    emp: 0,
    repair: 0,
    roll: 0,
    rollCd: 0,
    launch: 0,
    kills: 0,
    deaths: 0,
    damage: 0,
    shots: 0,
    hits: 0,
    streak: 0,
    best: 0,
    place: 1,
    wins: 0,
    by: "",
    spec: "",
    lag: 0,
    look: false,
    hurt: -99,
    safe: 0,
  };
}
export type AcesOptions = { mode: Mode; map: MapId; time: TimeId; squads: Squads; bots: number; level: BotLevel; best: number; pickups: boolean; teamSize: number; target: number; ff: boolean };
export const DEFAULTS: AcesOptions = { mode: "royale", map: "archipelago", time: "sunset", squads: "solo", bots: 11, level: "veteran", best: 3, pickups: true, teamSize: 2, target: 10, ff: false };
export function newAces(o: Partial<AcesOptions> = {}, seed = randSeed()): Aces {
  const opt = { ...DEFAULTS, ...o };
  // A Duel has no pickups unless asked for.
  if (o.pickups === undefined) opt.pickups = opt.mode !== "duel";
  const m = mapDef(opt.map);
  const a: Aces = {
    game: "jets",
    ...opt,
    bots: clamp(Math.round(opt.bots), 0, MAX_JETS - 1),
    phase: "lobby",
    clock: 0,
    paused: false,
    message: "Scan the QR with a phone to fly",
    event: 0,
    round: 0,
    teamScore: [0, 0],
    callouts: [],
    feed: [],
    jets: [],
    missiles: [],
    flares: [],
    mines: [],
    crates: [],
    chutes: [],
    booms: [],
    zone: null,
    lesson: null,
    cx: 0,
    cz: 0,
    radius: m.radius,
    shared: false,
    seed,
    winner: "",
  };
  terrain(opt.map);
  arena(a);
  return a;
}
function arena(a: Aces) {
  const m = mapDef(a.map);
  if (a.mode === "duel") {
    a.cx = m.duel[0];
    a.cz = m.duel[1];
    a.radius = TUNING.duel.radius;
  } else {
    a.cx = 0;
    a.cz = 0;
    a.radius = m.radius;
  }
}
const say = (a: Aces, m: string) => {
  a.message = m;
  a.event++;
};
function callout(a: Aces, who: string, text: string, kind = "good") {
  a.callouts.push({ who, text, kind, at: Math.round(a.clock * 1000) / 1000 + a.event * 1e-6 });
  if (a.callouts.length > 30) a.callouts.splice(0, a.callouts.length - 30);
  a.event++;
}
function feed(a: Aces, text: string, kind: Aces["feed"][number]["kind"] = "down") {
  a.feed.push({ at: Math.round(a.clock * 100) / 100 + a.event * 1e-6, text, kind });
  if (a.feed.length > 8) a.feed.splice(0, a.feed.length - 8);
  a.event++;
}
export const humans = (a: Aces) => a.jets.filter((j) => !j.bot);
const inMatch = (a: Aces) => a.jets.filter((j) => !j.waiting);
const flying = (j: Jet) => !j.down && !j.out && !j.waiting;
const T = (a: Aces) => terrain(a.map);

// ——————————————————————————— Lobby ———————————————————————————
export function addPilot(a: Aces, id: string, name: string, outfit: Outfit, gear: Gear, color: number, type: JetType, display: string, kb = false) {
  if (humans(a).length >= MAX_HUMANS) throw Error("This sky is full (8 pilots)");
  if (a.mode === "duel" && humans(a).filter((j) => !j.waiting).length >= 2 && a.phase === "lobby") throw Error("A Duel is for two pilots. Pick another mode for more.");
  const j = jet(id, name.slice(0, 16) || "Pilot");
  j.outfit = outfit;
  j.gear = gear;
  j.color = ((color % FACTIONS.length) + FACTIONS.length) % FACTIONS.length;
  j.type = AIRFRAMES[type] ? type : "talon";
  j.display = display || "host";
  j.kb = kb;
  j.connected = true;
  j.ready = kb;
  j.waiting = a.phase !== "lobby" && a.phase !== "results";
  phys.set(j, freshPhys());
  P(j).lastSeen = Date.now();
  if (kb) P(j).live = true;
  const firstBot = a.jets.findIndex((q) => q.bot);
  if (firstBot < 0) a.jets.push(j);
  else a.jets.splice(firstBot, 0, j);
  if (!j.waiting) park(a);
  say(a, j.waiting ? `${j.name} joined · flies from the next match` : `${j.name} joined`);
  return j;
}
export function removePilot(a: Aces, id: string) {
  a.jets = a.jets.filter((j) => j.id !== id);
  a.event++;
}
/** A phone (or keyboard) picks its jet and paint between matches. */
export function setJet(a: Aces, j: Jet, type: unknown, color: unknown) {
  if (typeof type === "string" && type in AIRFRAMES) j.type = type as JetType;
  if (Number.isInteger(color)) j.color = (((color as number) % FACTIONS.length) + FACTIONS.length) % FACTIONS.length;
  a.event++;
}
export function setOptions(a: Aces, o: Record<string, unknown>) {
  if (a.phase !== "lobby" && a.phase !== "results") throw Error("Change the options between matches");
  if (typeof o.mode === "string" && ["royale", "duel", "team", "training", "free"].includes(o.mode)) {
    if (o.mode === "duel" && humans(a).length > 2) throw Error("A Duel is for two pilots");
    a.mode = o.mode as Mode;
  }
  if (typeof o.map === "string" && MAPS.some((m) => m.id === o.map)) a.map = o.map as MapId;
  if (typeof o.time === "string" && ["dawn", "noon", "sunset", "night"].includes(o.time)) a.time = o.time as TimeId;
  if (o.squads === "solo" || o.squads === "duos") a.squads = o.squads;
  if (Number.isInteger(o.bots)) a.bots = clamp(o.bots as number, 0, MAX_JETS - 1);
  if (o.level === "rookie" || o.level === "veteran" || o.level === "ace") a.level = o.level;
  if (o.best === 3 || o.best === 5) a.best = o.best;
  if (typeof o.pickups === "boolean") a.pickups = o.pickups;
  if (o.teamSize === 2 || o.teamSize === 4) a.teamSize = o.teamSize;
  if (Number.isInteger(o.target)) a.target = clamp(o.target as number, 3, 30);
  if (typeof o.ff === "boolean") a.ff = o.ff;
  if (typeof o.shared === "boolean") a.shared = o.shared;
  terrain(a.map);
  a.phase = "lobby";
  a.zone = null;
  a.lesson = null;
  arena(a);
  park(a);
  a.event++;
}

// ——————————————————————————— Spawning ———————————————————————————
/** Spots for the first pilots on the carrier deck (if the map has one), behind the catapults. */
function deckSpot(a: Aces, k: number) {
  const ship = mapDef(a.map).ships.find((s) => s.kind === "carrier");
  if (!ship || k >= 4) return null;
  const along = -35 - Math.floor(k / 2) * 55,
    side = k % 2 ? 9 : -9;
  const c = Math.cos(ship.h),
    s = Math.sin(ship.h);
  // The catapult roll lasts until the jet is clear of the bow.
  const roll = Math.sqrt((2 * (DECK.len + 25 - along)) / 58);
  return { x: ship.x + c * along - s * side, z: ship.z + s * along + c * side, h: ship.h, delay: Math.floor(k / 2) * 1.2, roll };
}
/** Formation slots in the air: groups of four, spread round the arena, facing the middle. */
function formation(a: Aces, k: number, total: number, side = -1) {
  const t = T(a);
  const groups = Math.max(1, Math.ceil(total / 4));
  const g = Math.floor(k / 4),
    s = k % 4;
  let ang = (g / groups) * Math.PI * 2 + 0.4;
  if (side >= 0) ang = side ? 0 : Math.PI;
  const r = a.radius * (a.mode === "team" ? 0.55 : 0.78);
  let x = a.cx + Math.cos(ang) * r,
    z = a.cz + Math.sin(ang) * r;
  if (a.mode === "team") {
    const row = Math.floor(k / 4);
    x += Math.cos(ang) * row * 120;
    z += Math.sin(ang) * row * 120;
  }
  const h = Math.atan2(a.cz - z, a.cx - x);
  const back = [0, 60, 60, 120][s],
    lat = [0, -45, 45, 0][s];
  const fx = Math.cos(h),
    fz = Math.sin(h),
    rx = -fz,
    rz = fx;
  x += -fx * back + rx * lat;
  z += -fz * back + rz * lat;
  const y = Math.max(900, groundAt(t, x, z) + 450) + [0, 15, 15, 30][s];
  return { x, y, z, h };
}
/** Everyone at their start (lobby and countdown): deck spots for the first pilots, formation for the rest. */
function park(a: Aces) {
  const list = inMatch(a);
  if (a.mode === "duel") {
    list.slice(0, 2).forEach((j, i) => {
      const s = i ? 1 : -1;
      const y = Math.max(700, groundAt(T(a), a.cx + s * TUNING.duel.start, a.cz) + 400);
      place(j, a.cx + s * TUNING.duel.start, y, a.cz, i ? Math.PI : 0, 0);
    });
    return;
  }
  let deck = 0,
    air = 0;
  const useDeck = a.mode === "royale" || a.mode === "free" || a.mode === "training";
  list.forEach((j) => {
    const spot = useDeck && !j.bot ? deckSpot(a, deck) : null;
    if (spot) {
      deck++;
      place(j, spot.x, DECK.y, spot.z, spot.h, 0);
      j.launch = spot.roll + spot.delay;
      P(j).catT = spot.roll;
      return;
    }
    const f = a.mode === "team" ? formation(a, Math.floor(air / 2) + (j.team ? 0 : 0), list.length, j.team) : formation(a, air, list.length);
    air++;
    place(j, f.x, f.y, f.z, f.h, 0);
    j.launch = 0;
  });
}
function place(j: Jet, x: number, y: number, z: number, h: number, v: number) {
  Object.assign(j, { x, y, z, h, p: 0, b: 0, v, g: 1 });
  P(j).prev = [x, y, z];
}
function resetJet(a: Aces, j: Jet) {
  const f = AIRFRAMES[j.type];
  const lo = TUNING.loadout[a.mode];
  Object.assign(j, {
    armor: f.armor,
    hp: f.hp,
    shield: 0,
    down: false,
    out: false,
    respawn: 0,
    relaunch: 0,
    relaunched: false,
    ammo: { ...lo },
    weapon: (SECONDARIES.find((s) => lo[s] > 0) ?? "heat") as Secondary,
    flares: TUNING.flaresStart,
    flareT: 0,
    heat: 0,
    over: false,
    firing: false,
    burner: false,
    brake: false,
    lock: { target: null, k: 0, locked: false },
    lockedBy: 0,
    warn: null,
    warnD: 0,
    overdrive: 0,
    emp: 0,
    repair: 0,
    roll: 0,
    rollCd: 0,
    boost: 1,
    by: "",
    spec: "",
    safe: 3,
  });
  const p = P(j);
  p.gun = newGun();
  p.seek = newLock();
  p.swarmLeft = 0;
  p.warned = new Set();
  p.flared = new Set();
}
function addBots(a: Aces, n: number, R: () => number) {
  const names = [...BOT_NAMES];
  const used = new Set(a.jets.map((j) => j.color));
  for (let i = 0; i < n; i++) {
    const name = names.splice(Math.floor(R() * names.length), 1)[0] ?? "Bot " + (i + 1);
    const b = jet("bot" + i, name, a.level);
    b.persona = PERSONAS[Math.floor(R() * PERSONAS.length)] as Persona;
    b.type = (["swift", "talon", "bulwark"] as JetType[])[Math.floor(R() * 3)];
    let c = Math.floor(R() * FACTIONS.length);
    for (let k = 0; k < FACTIONS.length && used.has(c) && used.size < FACTIONS.length; k++) c = (c + 1) % FACTIONS.length;
    used.add(c);
    b.color = c;
    phys.set(b, freshPhys());
    P(b).wander = R() * 6.28;
    a.jets.push(b);
  }
}
/** Teams: solo (everyone alone), duos (pairs), team mode (two sides), duel (two jets). */
function assignTeams(a: Aces) {
  const list = inMatch(a);
  if (a.mode === "team") {
    list.forEach((j, i) => (j.team = i % 2));
    const h = list.filter((j) => !j.bot);
    // Humans alternate sides (so two phones fly against each other); bots fill both sides evenly.
    h.forEach((j, i) => (j.team = i % 2));
    const bots = list.filter((j) => j.bot);
    let n0 = h.filter((j) => j.team === 0).length,
      n1 = h.length - n0;
    for (const b of bots) {
      b.team = n0 <= n1 ? 0 : 1;
      if (b.team) n1++;
      else n0++;
    }
  } else if (a.mode === "royale" && a.squads === "duos") list.forEach((j, i) => (j.team = Math.floor(i / 2)));
  else list.forEach((j, i) => (j.team = i));
}
export function startAces(a: Aces) {
  if (a.phase === "countdown" || a.phase === "play" || a.phase === "round") throw Error("Already flying");
  const R = rng(a.seed);
  worlds.delete(a);
  const w = W(a);
  a.jets = a.jets.filter((j) => !j.bot);
  for (const j of a.jets) j.waiting = false;
  const people = a.jets.length;
  if (a.mode === "duel") {
    if (people > 2) throw Error("A Duel is for two pilots");
    addBots(a, 2 - people, R);
  } else if (a.mode === "team") addBots(a, Math.max(0, a.teamSize * 2 - people), R);
  else if (a.mode === "royale") addBots(a, Math.min(a.bots, MAX_JETS - people), R);
  if (!a.jets.length) throw Error("No pilots yet: scan the QR, or add a keyboard pilot");
  if (a.mode === "royale" && a.jets.length < 2) addBots(a, 1, R);
  arena(a);
  assignTeams(a);
  for (const j of a.jets) {
    const keep = P(j);
    const fresh = freshPhys();
    phys.set(j, { ...fresh, lastSeen: keep.lastSeen, live: keep.live, touch: keep.touch, assist: keep.assist, autoLevel: keep.autoLevel, ids: keep.ids, kbSeq: keep.kbSeq, wander: keep.wander });
    resetJet(a, j);
    Object.assign(j, { kills: 0, deaths: 0, damage: 0, shots: 0, hits: 0, streak: 0, best: 0, place: 1, wins: 0, hurt: -99 });
  }
  a.callouts = [];
  a.feed = [];
  a.booms = [];
  a.chutes = [];
  a.round = 1;
  a.teamScore = [0, 0];
  a.winner = "";
  a.lesson = null;
  a.zone = null;
  a.crates = a.mode === "training" || a.mode === "free" || (a.mode === "duel" && !a.pickups) ? [] : crateSpots(a, R);
  if (a.mode === "royale") {
    const r = a.radius * 0.98;
    a.zone = { x: a.cx, z: a.cz, r, nx: a.cx, nz: a.cz, nr: r, stage: 0, left: TUNING.storm.stages[0].wait, shrinking: false, dps: TUNING.storm.stages[0].dps };
    planZone(a, w.rnd);
  }
  if (a.mode === "training") startLesson(a);
  a.clock = -3;
  a.paused = false;
  a.phase = "countdown";
  park(a);
  for (const j of a.jets) j.v = 0;
  say(a, "3 · 2 · 1 …");
}
export function toLobby(a: Aces) {
  a.jets = a.jets.filter((j) => !j.bot);
  for (const j of a.jets) j.waiting = false;
  a.phase = "lobby";
  a.paused = false;
  a.clock = 0;
  a.zone = null;
  a.lesson = null;
  a.crates = [];
  a.missiles = [];
  a.flares = [];
  a.mines = [];
  a.chutes = [];
  a.booms = [];
  worlds.delete(a);
  arena(a);
  for (const j of a.jets) resetJet(a, j);
  park(a);
  say(a, "Pick a mode and map, then press Start");
}
export function again(a: Aces) {
  toLobby(a);
  a.seed = randSeed();
  startAces(a);
}

// ——————————————————————————— Pickups ———————————————————————————
const CRATE_ODDS: [CrateKind, number][] = [
  ["heat", 25],
  ["radar", 14],
  ["swarm", 15],
  ["mine", 7],
  ["repair", 15],
  ["boost", 8],
  ["flares", 8],
  ["shield", 5],
  ["overdrive", 4],
];
function crateKind(R: () => number): CrateKind {
  const total = CRATE_ODDS.reduce((s, [, w]) => s + w, 0);
  let x = R() * total;
  for (const [k, w] of CRATE_ODDS) if ((x -= w) < 0) return k;
  return "heat";
}
/** Is this a good spot for a floating crate: open sky, clear of terrain and obstacles all round? */
export function openSky(t: Terrain, x: number, y: number, z: number, clear: number) {
  for (let k = 0; k < 9; k++) {
    const a = (k / 8) * Math.PI * 2,
      r = k ? clear * 0.6 : 0;
    if (y - groundAt(t, x + Math.cos(a) * r, z + Math.sin(a) * r) < clear) return false;
  }
  for (const o of t.obstacles) if (inObstacle(o, x, y, z, clear)) return false;
  return true;
}
function crateSpots(a: Aces, R: () => number): Crate[] {
  const t = T(a);
  const area = (Math.PI * a.radius * a.radius) / 1e6;
  const n = Math.min(TUNING.crates.max, Math.round(area * TUNING.crates.perSqKm));
  const out: Crate[] = [];
  let tries = 0;
  while (out.length < n && tries++ < 4000) {
    const ang = R() * Math.PI * 2,
      d = Math.sqrt(R()) * a.radius * 0.88;
    const x = a.cx + Math.cos(ang) * d,
      z = a.cz + Math.sin(ang) * d;
    const y = Math.max(groundAt(t, x, z), 0) + 180 + R() * 320;
    if (!openSky(t, x, y, z, TUNING.crates.minClear)) continue;
    if (out.some((c) => Math.hypot(c.x - x, c.z - z) < 350)) continue;
    out.push({ id: out.length + 1, x, y, z, kind: crateKind(R), drop: false, until: 0 });
  }
  return out;
}
function takeCrate(a: Aces, j: Jet, c: Crate) {
  const f = AIRFRAMES[j.type];
  const carried = () => SECONDARIES.reduce((s, k) => s + j.ammo[k], 0);
  const give = (k: Secondary, n: number) => {
    const room = Math.max(0, f.slots - carried());
    const add = Math.min(room, n);
    j.ammo[k] += add;
    if (j.ammo[j.weapon] <= 0 || add > 0) j.weapon = k;
    return add;
  };
  const kinds: CrateKind[] = c.drop ? [c.kind, "shield"] : [c.kind];
  for (const k of kinds) {
    if (k === "heat" || k === "radar" || k === "swarm" || k === "mine") give(k, TUNING.crateAmmo[k] * (c.drop ? 2 : 1));
    else if (k === "repair") j.repair = TUNING.repair.over;
    else if (k === "boost") j.boost = 1;
    else if (k === "flares") j.flares = Math.min(TUNING.flares.max, j.flares + 3);
    else if (k === "shield") j.shield = 1;
    else if (k === "overdrive") j.overdrive = TUNING.overdrive.time;
  }
  callout(a, j.id, (c.drop ? "SUPPLY DROP! " : "") + CRATE_NAMES[c.kind].toUpperCase() + "!", "pickup");
  if (c.drop) a.crates = a.crates.filter((q) => q !== c);
  else c.until = a.clock + TUNING.crates.respawn;
  a.event++;
}

// ——————————————————————————— Storm ———————————————————————————
function planZone(a: Aces, R: () => number) {
  const z = a.zone!;
  const st = TUNING.storm.stages[Math.min(z.stage, TUNING.storm.stages.length - 1)];
  const nr = st.frac > 0 ? z.r * st.frac : TUNING.storm.final;
  // The next circle sits inside the current one, somewhere random (seeded).
  const t = T(a);
  for (let k = 0; k < 30; k++) {
    const ang = R() * Math.PI * 2,
      d = Math.sqrt(R()) * Math.max(0, z.r - nr) * 0.9;
    const nx = z.x + Math.cos(ang) * d,
      nz = z.z + Math.sin(ang) * d;
    z.nx = nx;
    z.nz = nz;
    // Prefer an end circle over low ground or sea (room to fight).
    if (st.frac > 0 || groundAt(t, nx, nz) < 300) break;
  }
  z.nr = nr;
  z.left = st.wait;
  z.dps = st.dps;
  z.shrinking = false;
}
function stepZone(a: Aces, dt: number) {
  const z = a.zone;
  if (!z) return;
  const stages = TUNING.storm.stages;
  const st = stages[Math.min(z.stage, stages.length - 1)];
  z.left -= dt;
  if (!z.shrinking) {
    if (z.stage < stages.length && z.left <= TUNING.storm.warn && z.left + dt > TUNING.storm.warn) callout(a, "*", "ZONE CLOSING", "zone");
    if (z.left <= 0 && z.stage < stages.length) {
      z.shrinking = true;
      z.left = st.shrink;
      (z as any).fx = z.x;
      (z as any).fz = z.z;
      (z as any).fr = z.r;
      callout(a, "*", "ZONE CLOSING", "zone");
    }
  } else {
    const k = clamp(1 - z.left / st.shrink, 0, 1);
    const s = k * k * (3 - 2 * k);
    const fx = (z as any).fx as number,
      fz = (z as any).fz as number,
      fr = (z as any).fr as number;
    z.x = fx + (z.nx - fx) * s;
    z.z = fz + (z.nz - fz) * s;
    z.r = fr + (z.nr - fr) * s;
    if (z.left <= 0) {
      z.x = z.nx;
      z.z = z.nz;
      z.r = z.nr;
      z.stage++;
      if (z.stage < stages.length) planZone(a, W(a).rnd);
      else {
        z.shrinking = false;
        z.left = 0;
        z.dps = TUNING.storm.closeDps;
        callout(a, "*", "FINAL CIRCLE · THE STORM CLOSES IN", "zone");
      }
      a.event++;
    }
  }
  // After the last stage the circle keeps closing until someone wins.
  if (z.stage >= stages.length && z.r > 0) {
    z.r = Math.max(0, z.r - TUNING.storm.closeRate * dt);
    z.nr = z.r;
  }
}
export const outsideZone = (a: Aces, j: Pick<Jet, "x" | "z">) => !!a.zone && Math.hypot(j.x - a.zone.x, j.z - a.zone.z) > a.zone.r;

// ——————————————————————————— Input ———————————————————————————
const ID_KEYS = ["missileId", "switchId", "flareId", "rollId", "cheerId", "nextId"] as const;
export function jetsFieldsOk(a: Record<string, unknown>) {
  for (const k of ID_KEYS) if (a[k] !== undefined && (!Number.isSafeInteger(a[k]) || (a[k] as number) < 0)) return false;
  for (const k of ["fire", "burner", "brake", "look", "assist", "autoLevel", "touch"]) if (a[k] !== undefined && typeof a[k] !== "boolean") return false;
  for (const k of ["mx", "mz"]) if (typeof a[k] !== "number" || !Number.isFinite(a[k]) || Math.abs(a[k] as number) > 1) return false;
  return true;
}
/** Apply one validated phone (or keyboard) packet: stick, held buttons, presses applied once. */
export function jetsInput(a: Aces, j: Jet, i: Input & Record<string, any>, now = Date.now()) {
  const p = P(j);
  p.lastSeen = now;
  p.touch = i.touch === true;
  p.live = j.kb || p.touch || (i.sensors && i.calibrated);
  if (!j.connected || (j.auto && p.live)) a.event++;
  j.connected = true;
  if (p.live) j.auto = false;
  if (Number.isFinite(i.t)) j.lag += (clamp(now - i.t, 0, 2000) - j.lag) * 0.1;
  p.bank = clamp(i.mx ?? 0, -1, 1);
  p.pitch = clamp(i.mz ?? 0, -1, 1);
  p.fire = i.fire === true;
  p.burner = i.burner === true;
  p.brake = i.brake === true;
  p.look = i.look === true;
  if (typeof i.assist === "boolean") p.assist = i.assist;
  if (typeof i.autoLevel === "boolean") p.autoLevel = i.autoLevel;
  if (j.waiting) return;
  const live = (a.phase === "play" || a.phase === "round") && !a.paused;
  const fresh = (key: keyof Phys["ids"], v: unknown) => {
    if (typeof v !== "number" || v <= p.ids[key]) return false;
    p.ids[key] = v;
    return true;
  };
  const canAct = live && flying(j) && j.launch <= 0;
  if (fresh("missile", i.missileId) && canAct) fireSecondary(a, j);
  if (fresh("sw", i.switchId)) switchWeapon(a, j);
  if (fresh("flare", i.flareId) && canAct) popFlares(a, j);
  if (fresh("roll", i.rollId) && canAct) barrelRoll(a, j);
  if (fresh("cheer", i.cheerId) && (j.down || j.out)) {
    feed(a, `${j.name} cheers! 🎉`, "cheer");
    callout(a, "*", `${j.name.toUpperCase()} CHEERS!`, "cheer");
  }
  if (fresh("next", i.nextId) && (j.down || j.out)) nextSpec(a, j);
}
/** A phone that rejoins (reload) starts its press counters again. */
export function resetIds(j: Jet) {
  P(j).ids = { missile: -1, sw: -1, flare: -1, roll: -1, cheer: -1, next: -1 };
}
export function keyboardInput(a: Aces, j: Jet, i: Record<string, any>, now = Date.now()) {
  const p = P(j);
  if (!j.kb || !Number.isSafeInteger(i.seq) || i.seq <= p.kbSeq || !jetsFieldsOk(i)) return false;
  p.kbSeq = i.seq;
  jetsInput(a, j, { ...(i as any), t: now, sensors: true, calibrated: true }, now);
  return !j.waiting;
}
export function jetsAway(a: Aces, now = Date.now()) {
  const active = a.phase === "play" || a.phase === "round" || a.phase === "countdown";
  for (const j of a.jets) {
    if (j.bot) continue;
    if (j.connected && now - P(j).lastSeen > TUNING.awayMs) {
      j.connected = false;
      a.event++;
    }
    const auto = active && !j.waiting && !jetsLive(j, now);
    if (auto !== j.auto) {
      j.auto = auto;
      if (auto) say(a, `${j.name}'s ${j.kb ? "keyboard" : "phone"} isn't live · autopilot is flying until it's back`);
      else a.event++;
    }
  }
}
export function jetsBackground(a: Aces, j: Jet) {
  j.connected = false;
  P(j).lastSeen = 0;
  if (a.phase === "play" || a.phase === "round" || a.phase === "countdown") j.auto = true;
  a.event++;
}
export function jetsLive(j: Jet, now = Date.now()) {
  const p = P(j);
  return j.connected && now - p.lastSeen < 2000 && p.live;
}
function switchWeapon(a: Aces, j: Jet) {
  const order = SECONDARIES;
  for (let k = 1; k <= order.length; k++) {
    const w = order[(order.indexOf(j.weapon) + k) % order.length];
    if (j.ammo[w] > 0) {
      j.weapon = w;
      P(j).seek = newLock();
      a.event++;
      return;
    }
  }
}
function popFlares(a: Aces, j: Jet) {
  if (j.flares <= 0) {
    callout(a, j.id, "NO FLARES", "bad");
    return;
  }
  j.flares--;
  const w = W(a);
  w.flares.push(...dropFlares(j.id, j, TUNING.flares, w.batch++, w.next));
  w.next += TUNING.flares.per;
  a.event++;
}
function barrelRoll(a: Aces, j: Jet) {
  if (j.rollCd > 0) return;
  j.roll = TUNING.roll.time;
  j.rollCd = TUNING.roll.cooldown;
  const w = W(a);
  // A small chance to shake off each missile tracking it.
  for (const m of w.missiles) if (m.target === j.id && !m.lost && w.rnd() < TUNING.roll.breakChance) m.lost = true;
  callout(a, j.id, "BARREL ROLL!", "trick");
}
function fireSecondary(a: Aces, j: Jet) {
  const w = W(a);
  const p = P(j);
  const kind = j.weapon;
  if (j.ammo[kind] <= 0) {
    switchWeapon(a, j);
    if (j.ammo[j.weapon] <= 0) {
      callout(a, j.id, "NO MISSILES · GRAB A CRATE", "bad");
      return;
    }
    return;
  }
  if (kind === "heat" || kind === "radar") {
    if (!p.seek.locked || !p.seek.target) {
      callout(a, j.id, "NO LOCK", "bad");
      return;
    }
    const spec = TUNING[kind];
    j.ammo[kind]--;
    const m = launchMissile(w.next++, kind, j.id, j.team, j, spec, p.seek.target, j.ammo[kind] % 2 ? 1 : -1);
    w.missiles.push(m);
    j.shots++;
    const t = a.jets.find((q) => q.id === m.target);
    if (t) callout(a, t.id, "MISSILE INCOMING!", "warn");
    callout(a, j.id, kind === "heat" ? "FOX TWO!" : "RADAR AWAY!", "fire");
  } else if (kind === "swarm") {
    j.ammo.swarm--;
    p.swarmLeft = TUNING.swarm.burst;
    p.swarmT = 0;
    callout(a, j.id, "SWARM AWAY!", "fire");
  } else {
    j.ammo.mine--;
    w.mines.push(dropMine(w.next++, j.id, j.team, j));
    callout(a, j.id, "PULSE MINE DROPPED", "fire");
  }
  if (j.ammo[j.weapon] <= 0) switchWeapon(a, j);
  a.event++;
}
function nextSpec(a: Aces, j: Jet) {
  const alive = a.jets.filter((q) => flying(q) && q.id !== j.id);
  if (!alive.length) return;
  const i = alive.findIndex((q) => q.id === j.spec);
  j.spec = alive[(i + 1) % alive.length].id;
  a.event++;
}

// ——————————————————————————— Damage, downs, ejection ———————————————————————————
const enemies = (a: Aces, j: Jet, q: Jet) => q.id !== j.id && (a.mode === "free" ? false : a.mode === "training" ? P(q).drone !== P(j).drone : q.team !== j.team);
function hurt(a: Aces, target: Jet, amount: number, by: Jet | null, missile: boolean) {
  if (!flying(target) || target.launch > 0 || target.safe > 0) return;
  if (by && !a.ff && by.id !== target.id && by.team === target.team) return;
  const r = applyDamage(target, amount, missile);
  target.hurt = a.clock;
  if (r.shielded) callout(a, target.id, "SHIELD SAVED YOU!", "pickup");
  if (by && by.id !== target.id) {
    by.damage += r.dealt;
    target.by = by.id;
  }
  if (r.down) goDown(a, target, by, missile ? "missile" : "guns");
  a.event++;
}
function goDown(a: Aces, j: Jet, by: Jet | null, how: "missile" | "guns" | "storm" | "ground" | "mine" | "rockets") {
  if (j.down || j.out) return;
  const w = W(a);
  j.down = true;
  j.hp = 0;
  j.armor = 0;
  j.deaths++;
  j.streak = 0;
  j.firing = false;
  j.burner = false;
  j.lock = { target: null, k: 0, locked: false };
  P(j).seek = newLock();
  a.booms.push({ id: w.next++, x: j.x, y: j.y, z: j.z, at: a.clock, size: 1, kind: "jet" });
  a.chutes.push(eject(j.id, j, j.color));
  // Missiles still chasing it fly on dumb.
  for (const m of w.missiles) if (m.target === j.id) m.lost = true;
  const killer = by && by.id !== j.id ? by : null;
  j.spec = killer && flying(killer) ? killer.id : "";
  if (killer) {
    killer.kills++;
    killer.streak++;
    killer.best = Math.max(killer.best, killer.streak);
    const kp = P(killer);
    kp.takedowns = kp.takedowns.filter((t) => a.clock - t < 5);
    kp.takedowns.push(a.clock);
    callout(a, killer.id, kp.takedowns.length >= 3 ? "TRIPLE TAKEDOWN!" : kp.takedowns.length === 2 ? "DOUBLE TAKEDOWN!" : "SPLASH ONE!", "splash");
    feed(a, `${jetName(killer)} splashed ${j.name} · parachute open`, "down");
    if (a.mode === "team") a.teamScore[killer.team as 0 | 1]++;
  } else if (how === "storm") feed(a, `${jetName(j)} was caught in the storm · parachute open`, "storm");
  else feed(a, `${jetName(j)} ${how === "ground" ? "clipped the ground" : "went down"} · parachute open`, "eject");
  callout(a, j.id, "EJECT! EJECT!", "down");
  // What happens next depends on the mode.
  if (a.mode === "team" || a.mode === "free" || a.mode === "training") j.respawn = a.mode === "training" && P(j).drone ? 0 : TUNING.respawn;
  else if (a.mode === "royale") {
    const mate = a.squads === "duos" ? a.jets.find((q) => q !== j && q.team === j.team && flying(q)) : undefined;
    if (mate && !j.relaunched) {
      j.relaunch = TUNING.relaunch;
      callout(a, mate.id, `SURVIVE 30 S TO RE-LAUNCH ${j.name.toUpperCase()}!`, "info");
    } else eliminate(a, j);
  } else if (a.mode === "duel") j.out = true;
  a.event++;
}
/** Out of a battle royale: when its whole team is out, the team gets its place. */
function eliminate(a: Aces, j: Jet) {
  j.out = true;
  j.relaunch = 0;
  const team = a.jets.filter((q) => q.team === j.team);
  if (team.some((q) => !q.out)) return;
  const aliveTeams = new Set(a.jets.filter((q) => !q.out).map((q) => q.team));
  for (const q of team) q.place = aliveTeams.size + 1;
  // TOP 3 for the humans still flying.
  if (aliveTeams.size === 3) for (const q of a.jets) if (!q.out && !q.bot) callout(a, q.id, "TOP 3!", "place");
}
function respawn(a: Aces, j: Jet) {
  resetJet(a, j);
  if (a.mode === "team") {
    const f = formation(a, Math.floor(W(a).rnd() * 4), 8, j.team);
    place(j, f.x, f.y, f.z, f.h, AIRFRAMES[j.type].cruise);
  } else {
    const f = formation(a, Math.floor(W(a).rnd() * 12), 12);
    place(j, f.x, f.y, f.z, f.h, AIRFRAMES[j.type].cruise);
  }
  j.launch = 0;
  a.event++;
}

// ——————————————————————————— Bots and autopilot ———————————————————————————
function aimAt(j: Jet, x: number, y: number, z: number, gain = 2.4) {
  const want = Math.atan2(z - j.z, x - j.x);
  const err = wrapAngle(want - j.h);
  const flat = Math.hypot(x - j.x, z - j.z) || 1;
  const climb = Math.atan2(y - j.y, flat);
  return { bank: clamp(err * gain - j.b * 0.2, -1, 1), pitch: clamp((-(climb - j.p) * 2.2 - climb * 0.6) / 0.9, -1, 1), err };
}
/** Bots (and the autopilot of a phone that dropped): hunt, grab crates, stay in the zone, dodge missiles. */
function pilot(a: Aces, j: Jet, dt: number): Controls & { fire: boolean } {
  const p = P(j);
  const lv = TUNING.bots[j.bot ?? "veteran"];
  const t = T(a);
  const ctl = { bank: 0, pitch: 0, burner: false, brake: false, assist: true, autoLevel: false, fire: false };
  const minAlt = (x: number, z: number) => Math.max(groundAt(t, x, z), 0) + 220;
  // Training drones fly a lazy circle and never shoot.
  if (p.drone) {
    const r = 700;
    const ang = Math.atan2(j.z - a.cz, j.x - a.cx) + 0.35;
    const g = aimAt(j, a.cx + Math.cos(ang) * r, Math.max(650, minAlt(j.x, j.z)), a.cz + Math.sin(ang) * r, 1.2);
    return { ...ctl, bank: g.bank * 0.6, pitch: g.pitch };
  }
  const w = W(a);
  // Missile coming: flares (once per missile, by skill) and a hard break turn.
  const threat = w.missiles.find((m) => m.target === j.id && !m.lost && m.flare < 0 && Math.hypot(m.x - j.x, m.y - j.y, m.z - j.z) < 1400);
  if (threat && !p.flared.has(threat.id)) {
    p.flared.add(threat.id);
    if (w.rnd() < lv.flare) popFlares(a, j);
    if (w.rnd() < lv.dodge) {
      p.evadeT = 2.2;
      p.evadeDir = bearing(j, threat) > 0 ? -1 : 1;
    }
  }
  if (p.evadeT > 0) {
    p.evadeT -= dt;
    return { ...ctl, bank: p.evadeDir, pitch: j.y > minAlt(j.x, j.z) + 200 ? 0.2 : -0.3, burner: true };
  }
  if (a.zone && Math.hypot(j.x - a.zone.x, j.z - a.zone.z) > a.zone.r * 0.92) p.goal = "zone";
  p.think -= dt;
  const foes = a.jets.filter((q) => flying(q) && enemies(a, j, q) && q.launch <= 0);
  if (p.think <= 0) {
    p.think = lv.react * (0.6 + w.rnd() * 0.8);
    let best: { id: string; s: number } | null = null;
    for (const q of foes) {
      const d = Math.hypot(q.x - j.x, q.y - j.y, q.z - j.z);
      const ang = offBoresight(j, q);
      const s = d * (j.persona === "sniper" ? 0.6 : 1) + ang * 600 + (q.id === p.target ? -300 : 0);
      if (!best || s < best.s) best = { id: q.id, s };
    }
    p.target = best?.id ?? null;
    const lowHp = j.hp < AIRFRAMES[j.type].hp * 0.5;
    const noAmmo = SECONDARIES.every((k) => j.ammo[k] <= 0);
    const crate = a.crates.filter((c) => c.until <= a.clock).sort((c1, c2) => Math.hypot(c1.x - j.x, c1.z - j.z) - Math.hypot(c2.x - j.x, c2.z - j.z))[0];
    const tgt = foes.find((q) => q.id === p.target);
    const tgtD = tgt ? Math.hypot(tgt.x - j.x, tgt.z - j.z) : Infinity;
    const zoneFar = a.zone && Math.hypot(j.x - a.zone.x, j.z - a.zone.z) > a.zone.r * 0.82;
    const nextOut = a.zone && Math.hypot(j.x - a.zone.nx, j.z - a.zone.nz) > a.zone.nr * 0.9 && a.zone.left < 12;
    if (zoneFar || nextOut) p.goal = "zone";
    else if (crate && Math.hypot(crate.x - j.x, crate.z - j.z) < 1600 && (noAmmo || lowHp || j.persona === "coward") && tgtD > 700) p.goal = "crate";
    else if (tgt && !(j.persona === "coward" && lowHp && tgtD > 500)) p.goal = "hunt";
    else p.goal = crate && Math.hypot(crate.x - j.x, crate.z - j.z) < 2500 ? "crate" : "wander";
  }
  let out = ctl;
  const tgt = foes.find((q) => q.id === p.target);
  if (p.goal === "hunt" && tgt) {
    const d = Math.hypot(tgt.x - j.x, tgt.y - j.y, tgt.z - j.z);
    const tv = velocity(tgt);
    const lead = leadPoint(j, { x: tgt.x, y: tgt.y, z: tgt.z, vx: tv[0], vy: tv[1], vz: tv[2] }, TUNING.cannon.speed);
    const k = lv.lead;
    const ax = tgt.x + (lead.point[0] - tgt.x) * k,
      ay = tgt.y + (lead.point[1] - tgt.y) * k,
      az = tgt.z + (lead.point[2] - tgt.z) * k;
    const g = aimAt(j, ax, Math.max(ay, minAlt(ax, az) - 120), az, 2.6);
    out = { ...ctl, bank: g.bank, pitch: g.pitch, burner: d > 1400 || (j.persona === "aggressive" && d > 700 && j.boost > 0.4), brake: d < 220 && offBoresight(tgt, j) > 2.4 };
    const aimErr = offBoresight(j, { x: lead.point[0], y: lead.point[1], z: lead.point[2] });
    out.fire = d < lv.gunRange && aimErr < lv.aim * (1 + 300 / Math.max(100, d));
  } else {
    let gx: number, gz: number, gy: number;
    const c = a.crates.filter((q) => q.until <= a.clock).sort((c1, c2) => Math.hypot(c1.x - j.x, c1.z - j.z) - Math.hypot(c2.x - j.x, c2.z - j.z))[0];
    if (p.goal === "zone" && a.zone) {
      gx = a.zone.nx;
      gz = a.zone.nz;
      gy = minAlt(gx, gz) + 200;
    } else if (p.goal === "crate" && c) {
      gx = c.x;
      gz = c.z;
      gy = c.y;
    } else {
      p.wander += dt * 0.05;
      const r = a.radius * 0.45;
      gx = a.cx + Math.cos(p.wander) * r;
      gz = a.cz + Math.sin(p.wander) * r;
      gy = minAlt(gx, gz) + 300;
    }
    const g = aimAt(j, gx, Math.max(gy, minAlt(j.x, j.z)), gz, 2.0);
    out = { ...ctl, bank: g.bank, pitch: g.pitch, burner: p.goal === "zone" && j.boost > 0.3 };
  }
  // Keep off the ground (bots fly higher than the nudge's minimum).
  if (j.y < minAlt(j.x, j.z) - 80 && out.pitch > -0.4) out.pitch = Math.min(out.pitch, -0.5);
  // Missiles: fire once locked (after a short think), pick the seeker that suits the shot.
  if (tgt && p.seek.locked && p.think < lv.react * 0.5) {
    if (j.weapon === "heat" || j.weapon === "radar") fireSecondary(a, j);
  }
  if (tgt && j.weapon !== "heat" && j.ammo.heat > 0 && fromBehind(j, tgt, TUNING.heat.rear)) j.weapon = "heat";
  else if (tgt && j.weapon === "heat" && j.ammo.heat <= 0 && j.ammo.radar > 0) j.weapon = "radar";
  if (tgt && j.weapon === "swarm" && j.ammo.swarm > 0 && Math.hypot(tgt.x - j.x, tgt.y - j.y, tgt.z - j.z) < 600 && offBoresight(j, tgt) < 0.08) fireSecondary(a, j);
  if (tgt && j.weapon === "mine" && j.ammo.mine > 0 && offBoresight(tgt, j) < 0.4 && Math.hypot(tgt.x - j.x, tgt.z - j.z) < 700) fireSecondary(a, j);
  return out;
}

// ——————————————————————————— The tick ———————————————————————————
function envFor(a: Aces, j: Jet): FlightEnv {
  return { ground: groundFor(T(a), j.y), cx: a.cx, cz: a.cz, radius: a.radius, ceiling: CEILING, slow: j.emp > 0 ? TUNING.emp.slow : 1 };
}
function fly(a: Aces, j: Jet, dt: number) {
  const p = P(j);
  p.prev = [j.x, j.y, j.z];
  if (j.down || j.out) return;
  const f = AIRFRAMES[j.type];
  // Catapult launch off the carrier deck.
  if (j.launch > 0) {
    j.launch -= dt;
    if (j.launch < p.catT) {
      const acc = 58;
      j.v += acc * dt;
      const fw = forward(j);
      j.x += fw[0] * j.v * dt;
      j.z += fw[2] * j.v * dt;
      j.y = DECK.y;
    }
    if (j.launch <= 0) {
      j.launch = 0;
      j.p = 10 * RAD;
      j.safe = 2;
      callout(a, j.id, "LAUNCH!", "go");
    }
    return;
  }
  let ctl: Controls & { fire: boolean };
  const done = a.phase === "results";
  if (j.bot || j.auto || done) ctl = pilot(a, j, dt);
  else {
    // Stick smoothed again on the server (~40 Hz packets → 120 Hz flight).
    const k = 1 - Math.exp(-dt / 0.05);
    p.sbank += (p.bank - p.sbank) * k;
    p.spitch += (p.pitch - p.spitch) * k;
    ctl = { bank: p.sbank, pitch: p.spitch, burner: p.burner, brake: p.brake, assist: p.assist, autoLevel: p.autoLevel, fire: p.fire };
  }
  if (done) ctl.fire = false;
  if (j.roll > 0) {
    ctl.bank = 0;
    ctl.pitch = 0;
  }
  if (j.emp > 0) {
    ctl.bank *= 0.6;
    ctl.pitch *= 0.6;
  }
  j.burner = ctl.burner && j.boost > 0.01;
  j.brake = ctl.brake;
  j.look = !j.bot && p.look;
  const hit = flyStep(j, f, ctl, envFor(a, j), dt);
  if (hit === "edge" && !j.bot && a.clock - p.edgeSaid > 4) {
    p.edgeSaid = a.clock;
    callout(a, j.id, "TURN BACK", "bad");
  }
  // Obstacles (the dam, bridges, ship hulls): flying into one brings the jet down.
  for (const o of T(a).obstacles)
    if (inObstacle(o, j.x, j.y, j.z, 2)) {
      goDown(a, j, null, "ground");
      return;
    }
  if (hit === "ground") {
    goDown(a, j, null, "ground");
    return;
  }
  // Training: what the pilot has done with the stick.
  if (!j.bot) {
    if (p.bank < -0.5) p.sawLeft = true;
    if (p.bank > 0.5) p.sawRight = true;
    if (p.pitch < -0.4) p.sawUp = true;
    if (p.pitch > 0.4) p.sawDown = true;
    if (j.burner) p.burnT += dt;
  }
  // Guns.
  const w = W(a);
  const n = gunTick(p.gun, TUNING.cannon, ctl.fire, dt, j.overdrive > 0 ? TUNING.overdrive.rate : 1);
  j.heat = p.gun.heat;
  if (p.gun.over && !j.over && !j.bot) callout(a, j.id, "GUNS OVERHEATED", "bad");
  j.over = p.gun.over;
  j.firing = ctl.fire && !p.gun.over;
  for (let i = 0; i < n; i++) {
    w.rounds.push(fireRound(j.id, j.team, j, TUNING.cannon, w.rnd));
    j.shots++;
  }
  // Swarm rockets leave one after another.
  if (p.swarmLeft > 0) {
    p.swarmT -= dt;
    if (p.swarmT <= 0) {
      p.swarmT = TUNING.swarm.gap;
      p.swarmLeft--;
      const m = launchMissile(w.next++, "rocket", j.id, j.team, j, TUNING.swarm, null, p.swarmLeft % 2 ? 1 : -1);
      const sp = TUNING.swarm.spread;
      m.vx += (w.rnd() - 0.5) * sp * m.v;
      m.vy += (w.rnd() - 0.5) * sp * m.v;
      m.vz += (w.rnd() - 0.5) * sp * m.v;
      w.missiles.push(m);
      j.shots++;
    }
  }
  // Seeker for the selected missile (heat or radar).
  const spec = j.weapon === "radar" ? TUNING.radar : TUNING.heat;
  const seeking = (j.weapon === "heat" || j.weapon === "radar") && j.ammo[j.weapon] > 0 && j.emp <= 0;
  if (seeking) {
    const cands = a.jets.filter((q) => flying(q) && q.launch <= 0 && enemies(a, j, q)).map((q) => ({ id: q.id, c: q as Craft }));
    const got = updateLock(p.seek, spec, j, cands, dt);
    if (got && !j.bot) callout(a, j.id, "LOCKED!", "lock");
  } else p.seek = newLock();
  const lk = { target: p.seek.target, k: p.seek.target ? Math.round((p.seek.t / spec.lockTime) * 100) / 100 : 0, locked: p.seek.locked };
  if (lk.target !== j.lock.target || lk.locked !== j.lock.locked) a.event++;
  j.lock = lk;
  // Timers: repair, overdrive, EMP, flares recharge, roll.
  const max = AIRFRAMES[j.type];
  if (j.repair > 0) {
    const heal = (TUNING.repair.amount / TUNING.repair.over) * Math.min(dt, j.repair);
    const toHp = Math.min(max.hp - j.hp, heal);
    j.hp += toHp;
    j.armor = Math.min(max.armor, j.armor + heal - toHp);
    j.repair = Math.max(0, j.repair - dt);
  }
  j.overdrive = Math.max(0, j.overdrive - dt);
  j.emp = Math.max(0, j.emp - dt);
  j.roll = Math.max(0, j.roll - dt);
  j.rollCd = Math.max(0, j.rollCd - dt);
  j.safe = Math.max(0, j.safe - dt);
  if (j.flares < TUNING.flares.max && j.flares < TUNING.flaresStart) {
    j.flareT += dt;
    if (j.flareT >= TUNING.flares.recharge) {
      j.flareT = 0;
      j.flares++;
    }
  } else j.flareT = 0;
  // The storm.
  if (a.zone && outsideZone(a, j)) {
    if (!j.bot && a.clock - p.stormSaid > 5) {
      p.stormSaid = a.clock;
      callout(a, j.id, "IN THE STORM · GET TO THE SAFE ZONE", "zone");
    }
    const before = j.hp;
    applyDamage(j, a.zone.dps * dt, false);
    if (j.hp < before) j.hurt = Math.floor(a.clock);
    if (j.hp <= 0) goDown(a, j, null, "storm");
  }
}
function bodies(a: Aces): HitBody[] {
  return a.jets.filter((j) => flying(j) && j.launch <= 0).map((j) => ({ id: j.id, team: j.team, from: P(j).prev, to: [j.x, j.y, j.z] as V3, r: AIRFRAMES[j.type].radius }));
}
function stepWeapons(a: Aces, dt: number) {
  const w = W(a);
  const t = T(a);
  const ground = (x: number, z: number) => groundAt(t, x, z);
  const byId = new Map(a.jets.map((j) => [j.id, j]));
  const bs = bodies(a);
  const ff = a.ff;
  // Cannon rounds.
  for (const h of stepRounds(w.rounds, bs, dt, ground, ff)) {
    const tgt = byId.get(h.target),
      by = byId.get(h.round.owner) ?? null;
    if (!tgt) continue;
    if (by) by.hits++;
    hurt(a, tgt, h.round.damage, by, false);
    if (w.rnd() < 0.15) a.booms.push({ id: w.next++, x: tgt.x, y: tgt.y, z: tgt.z, at: a.clock, size: 0.15, kind: "hit" });
  }
  // Flares drift and burn out.
  stepFlares(w.flares, dt);
  // Missiles and rockets.
  const keep: Missile[] = [];
  for (const m of w.missiles) {
    const shooter = byId.get(m.owner) ?? null;
    const target = m.target ? byId.get(m.target) : undefined;
    const tgtLive = !!target && flying(target);
    const m0: V3 = [m.x, m.y, m.z];
    if (m.kind === "rocket") steerMissile(m, { speed: TUNING.swarm.speed, accel: 0, turn: 0 }, null, dt);
    else {
      const spec = TUNING[m.kind];
      let aim: { x: number; y: number; z: number; vx: number; vy: number; vz: number } | null = null;
      const fl = flareDecoy(m, spec, w.flares, tgtLive ? [target!.x, target!.y, target!.z] : null, w.rnd);
      if (m.flare >= 0) {
        if (fl) aim = { x: fl.x, y: fl.y, z: fl.z, vx: fl.vx, vy: fl.vy, vz: fl.vz };
        else m.lost = true;
      } else if (tgtLive && !m.lost) {
        const v = velocity(target!);
        aim = { x: target!.x, y: target!.y, z: target!.z, vx: v[0], vy: v[1], vz: v[2] };
        if (m.kind === "radar" && radarTrack(m, spec, target!.g, dt) && !target!.bot) callout(a, target!.id, "RADAR LOCK BROKEN!", "good");
        // A heat-seeker that overshoots (target behind it) loses it.
        const dir: V3 = [m.vx / m.v, m.vy / m.v, m.vz / m.v];
        const to: V3 = [target!.x - m.x, target!.y - m.y, target!.z - m.z];
        const d = Math.hypot(...to);
        if (d > 80 && (dir[0] * to[0] + dir[1] * to[1] + dir[2] * to[2]) / d < (m.kind === "heat" ? 0.2 : -0.2)) m.lost = true;
      } else m.lost = true;
      steerMissile(m, spec, aim, dt);
      if (tgtLive) m.closest = Math.min(m.closest, Math.hypot(target!.x - m.x, target!.y - m.y, target!.z - m.z));
    }
    const m1: V3 = [m.x, m.y, m.z];
    // Hit test along the path (proximity fuse adds to the jet's radius).
    let hitId: string | null = null;
    for (const b of bs) {
      if (b.id === m.owner) continue;
      const bj = byId.get(b.id)!;
      if (shooter && !ff && bj.team === shooter.team) continue;
      if (sweptHit(m0, m1, b.from, b.to, b.r + m.fuse * (m.kind === "rocket" || b.id === m.target ? 1 : 0.4)) >= 0) {
        hitId = b.id;
        break;
      }
    }
    if (hitId) {
      const tgt = byId.get(hitId)!;
      if (shooter) shooter.hits++;
      a.booms.push({ id: w.next++, x: m.x, y: m.y, z: m.z, at: a.clock, size: m.kind === "rocket" ? 0.35 : 0.6, kind: "missile" });
      hurt(a, tgt, m.damage, shooter, m.kind !== "rocket");
      if (m.kind === "rocket")
        for (const q of a.jets)
          if (q !== tgt && flying(q) && q.id !== m.owner) {
            const d = Math.hypot(q.x - m.x, q.y - m.y, q.z - m.z);
            const k = blastFalloff(d, TUNING.swarm.splash);
            if (k > 0) hurt(a, q, m.damage * k * 0.5, shooter, false);
          }
      continue;
    }
    if (m.y < ground(m.x, m.z)) {
      a.booms.push({ id: w.next++, x: m.x, y: Math.max(m.y, ground(m.x, m.z)), z: m.z, at: a.clock, size: 0.4, kind: "ground" });
      dodged(a, m, target);
      continue;
    }
    if (m.t >= m.life) {
      dodged(a, m, target);
      continue;
    }
    // Lost or decoyed: the target dodged it.
    if ((m.lost || m.flare >= 0) && target) dodged(a, m, target, true);
    keep.push(m);
  }
  w.missiles = keep;
  // Pulse mines.
  const mines: Mine[] = [];
  for (const mn of w.mines) {
    stepMine(mn, dt);
    if (mn.t > TUNING.mine.life) continue;
    const owner = byId.get(mn.owner);
    const trig = bs.find((b) => {
      const q = byId.get(b.id)!;
      return (!owner || enemies(a, owner, q)) && mineTriggered(mn, TUNING.mine, b);
    });
    if (trig) {
      a.booms.push({ id: w.next++, x: mn.x, y: mn.y, z: mn.z, at: a.clock, size: 0.8, kind: "mine" });
      for (const q of a.jets) {
        if (!flying(q) || q.id === mn.owner) continue;
        const d = Math.hypot(q.x - mn.x, q.y - mn.y, q.z - mn.z);
        if (d > TUNING.mine.radius) continue;
        q.emp = TUNING.mine.emp;
        P(q).seek = newLock();
        q.lock = { target: null, k: 0, locked: false };
        for (const mm of w.missiles) if (mm.target === q.id || mm.owner === q.id) mm.lost = true;
        callout(a, q.id, "EMP! SYSTEMS SCRAMBLED", "bad");
        hurt(a, q, TUNING.mine.damage * blastFalloff(d, TUNING.mine.radius), owner ?? null, false);
      }
      continue;
    }
    mines.push(mn);
  }
  w.mines = mines;
  // Crates (and supply drops sinking on their parachutes).
  for (const c of a.crates) {
    if (c.drop && c.y > TUNING.drop.to) c.y = Math.max(TUNING.drop.to, c.y - TUNING.drop.sink * dt);
    if (c.until > a.clock) continue;
    const r = c.drop ? TUNING.drop.radius : TUNING.crates.radius;
    for (const b of bs) {
      const p: V3 = [c.x, c.y, c.z];
      if (sweptHit(p, p, b.from, b.to, r + b.r) >= 0) {
        takeCrate(a, byId.get(b.id)!, c);
        break;
      }
    }
  }
}
/** A missile that missed its target: once, if it came close, the target hears "MISSILE DODGED!". */
function dodged(a: Aces, m: Missile, target: Jet | undefined, early = false) {
  if (!target || m.kind === "rocket") return;
  const p = P(target);
  if (p.warned.has(m.id)) return;
  if (early && m.closest > 1500) return;
  if (m.closest < 1500 && flying(target)) {
    p.warned.add(m.id);
    callout(a, target.id, "MISSILE DODGED!", "good");
  }
}
/** Warnings for each jet: who is locking it, and the nearest missile coming at it. */
function warnings(a: Aces) {
  const w = W(a);
  for (const j of a.jets) {
    j.lockedBy = 0;
    j.warn = null;
    j.warnD = 0;
  }
  const byId = new Map(a.jets.map((j) => [j.id, j]));
  for (const j of a.jets) if (j.lock.target && j.lock.k > 0.3 && !j.down) {
    const t = byId.get(j.lock.target);
    if (t) t.lockedBy++;
  }
  for (const m of w.missiles) {
    if (!m.target || m.lost || m.flare >= 0) continue;
    const t = byId.get(m.target);
    if (!t || !flying(t)) continue;
    const d = Math.hypot(m.x - t.x, m.y - t.y, m.z - t.z);
    if (d > 4500 || (t.warn !== null && d > t.warnD)) continue;
    t.warn = Math.round(bearing(t, m) * 100) / 100;
    t.warnD = Math.round(d);
  }
}
function finish(a: Aces, winner: string) {
  a.phase = "results";
  a.winner = winner;
  for (const j of a.jets) if (j.place === 1 && !j.bot) callout(a, j.id, "CHAMPION!", "win");
  say(a, winner ? `${winner} wins!` : "Match over");
}
function rank(a: Aces) {
  if (a.mode === "royale") return;
  const list = inMatch(a);
  const score = (j: Jet) => (a.mode === "duel" ? j.wins * 1000 : a.mode === "team" ? a.teamScore[j.team as 0 | 1] * 1000 : 0) + j.kills * 10 - j.deaths + j.damage * 0.001;
  [...list].sort((x, y) => score(y) - score(x)).forEach((j, i) => (j.place = a.mode === "team" ? (a.teamScore[j.team as 0 | 1] >= a.teamScore[(1 - j.team) as 0 | 1] ? 1 : 2) : i + 1));
}
function endChecks(a: Aces, dt: number) {
  if (a.mode === "royale") {
    // Duos re-launches.
    for (const j of a.jets) {
      if (!j.down || j.out || j.relaunch <= 0) continue;
      const mate = a.jets.find((q) => q !== j && q.team === j.team && flying(q));
      if (!mate) {
        eliminate(a, j);
        continue;
      }
      j.relaunch -= dt;
      if (j.relaunch <= 0) {
        resetJet(a, j);
        j.relaunched = true;
        const f = forward(mate);
        place(j, mate.x - f[0] * 150, mate.y + 40, mate.z - f[2] * 150, mate.h, mate.v);
        callout(a, j.id, "RE-LAUNCHED!", "go");
        feed(a, `${j.name} re-launched to fly with ${mate.name}`, "info");
      }
    }
    const alive = new Set(a.jets.filter((j) => !j.out).map((j) => j.team));
    if (alive.size <= 1) {
      // Last team flying (or, if the last two went down together, the last to go down).
      const team = alive.size ? [...alive][0] : a.jets.find((j) => j.place === 1)?.team;
      const win = a.jets.filter((j) => j.team === team);
      for (const j of win) j.place = 1;
      finish(a, win.length ? win.map((j) => j.name).join(" & ") : "");
    }
    return;
  }
  if (a.mode === "duel") {
    const down = a.jets.filter((j) => j.out);
    if (!down.length) return;
    const up = a.jets.filter((j) => !j.out);
    if (up.length === 1) {
      up[0].wins++;
      callout(a, up[0].id, "ROUND WON!", "win");
    }
    rank(a);
    const need = Math.ceil(a.best / 2);
    const champ = a.jets.find((j) => j.wins >= need);
    if (champ) {
      for (const j of a.jets) j.place = j === champ ? 1 : 2;
      finish(a, champ.name);
      return;
    }
    a.phase = "round";
    W(a).stepT = TUNING.duel.gap;
    say(a, up.length === 1 ? `Round ${a.round} to ${up[0].name} · ${a.jets.map((j) => `${j.name} ${j.wins}`).join(" – ")}` : `Round ${a.round} is a draw`);
    return;
  }
  if (a.mode === "team" || a.mode === "free" || a.mode === "training") {
    for (const j of a.jets) {
      if (!j.down || j.respawn <= 0) continue;
      j.respawn -= dt;
      if (j.respawn <= 0) respawn(a, j);
    }
    if (a.mode === "training") {
      // Drones that went down are removed.
      a.jets = a.jets.filter((j) => !(P(j).drone && j.down && a.chutes.every((c) => c.id !== j.id || c.landed)));
    }
  }
  if (a.mode === "team") {
    rank(a);
    const [s0, s1] = a.teamScore;
    if (s0 >= a.target || s1 >= a.target || a.clock > 480) {
      const t = s0 === s1 ? -1 : s0 > s1 ? 0 : 1;
      for (const j of a.jets) j.place = t < 0 ? 1 : j.team === t ? 1 : 2;
      finish(a, t < 0 ? "" : t ? "Orange team" : "Blue team");
    }
  }
}
/** Start the next Duel round: both jets back to the head-on start. */
function nextRound(a: Aces) {
  a.round++;
  W(a).missiles = [];
  W(a).rounds = [];
  W(a).mines = [];
  for (const j of a.jets) resetJet(a, j);
  park(a);
  for (const j of a.jets) j.v = AIRFRAMES[j.type].cruise;
  a.phase = "play";
  callout(a, "*", `ROUND ${a.round}`, "go");
  say(a, `Round ${a.round} · fight!`);
}
export function stepAces(a: Aces, dt = DT) {
  if (a.paused || a.phase === "lobby") return;
  if (a.phase === "countdown") {
    a.clock += dt;
    if (a.clock >= 0) {
      a.clock = 0;
      a.phase = "play";
      for (const j of inMatch(a)) if (j.launch <= 0) j.v = AIRFRAMES[j.type].cruise;
      say(a, a.mode === "royale" ? "GO! Last jet flying wins" : a.mode === "training" ? "Flight lesson" : "GO!");
      callout(a, "*", "GO!", "go");
    }
    return;
  }
  a.clock += dt;
  const w = W(a);
  if (a.phase === "round") {
    w.stepT -= dt;
    for (const j of inMatch(a)) fly(a, j, dt);
    stepChutes(a, dt);
    if (w.stepT <= 0) nextRound(a);
    return;
  }
  for (const j of inMatch(a)) fly(a, j, dt);
  if (a.phase === "results") {
    stepChutes(a, dt);
    return;
  }
  stepWeapons(a, dt);
  warnings(a);
  stepZone(a, dt);
  stepChutes(a, dt);
  // Supply drops in a battle royale.
  if (a.mode === "royale" && a.zone) {
    w.dropT += dt;
    if (w.dropT >= TUNING.drop.every) {
      w.dropT = 0;
      const z = a.zone;
      for (let k = 0; k < 20; k++) {
        const ang = w.rnd() * Math.PI * 2,
          d = Math.sqrt(w.rnd()) * z.nr * 0.8;
        const x = z.nx + Math.cos(ang) * d,
          zz = z.nz + Math.sin(ang) * d;
        if (!openSky(T(a), x, TUNING.drop.to, zz, 60)) continue;
        a.crates.push({ id: 1000 + w.next++, x, y: TUNING.drop.from, z: zz, kind: (["heat", "radar", "swarm", "overdrive"] as CrateKind[])[Math.floor(w.rnd() * 4)], drop: true, until: 0 });
        callout(a, "*", "SUPPLY DROP INBOUND", "pickup");
        break;
      }
    }
  }
  if (a.mode === "training") stepLesson(a, dt);
  // Spectators follow someone still flying.
  for (const j of a.jets) if ((j.down || j.out) && (!j.spec || !a.jets.some((q) => q.id === j.spec && flying(q)))) {
    const alive = a.jets.filter((q) => flying(q));
    const near = alive.sort((x, y) => Math.hypot(x.x - j.x, x.z - j.z) - Math.hypot(y.x - j.x, y.z - j.z))[0];
    if (near) j.spec = near.id;
  }
  // Booms fade from the snapshot after a few seconds.
  if (a.booms.length && a.clock - a.booms[0].at > 4) a.booms = a.booms.filter((b) => a.clock - b.at <= 4);
  endChecks(a, dt);
  // Public views of the weapons (a few rounded numbers each).
  a.missiles = w.missiles.map((m) => ({ id: m.id, kind: m.kind, owner: m.owner, target: m.target, x: r1(m.x), y: r1(m.y), z: r1(m.z), vx: r1(m.vx), vy: r1(m.vy), vz: r1(m.vz), lost: m.lost, decoyed: m.flare >= 0 }));
  a.flares = w.flares.map((f) => ({ id: f.id, x: r1(f.x), y: r1(f.y), z: r1(f.z) }));
  a.mines = w.mines.map((m) => ({ id: m.id, x: r1(m.x), y: r1(m.y), z: r1(m.z), armed: m.t >= TUNING.mine.arm }));
}
function stepChutes(a: Aces, dt: number) {
  const t = T(a);
  a.chutes = a.chutes.filter((c) => stepChute(c, (x, z) => groundAt(t, x, z), dt));
}
const r1 = (v: number) => Math.round(v * 10) / 10;

// ——————————————————————————— Training ———————————————————————————
const LESSONS = [
  { title: "Bank", text: "Turn the phone like a wheel: bank left, then bank right." },
  { title: "Climb and dive", text: "Tip the top edge toward you to climb, away from you to dive." },
  { title: "Afterburner", text: "Hold AFTERBURNER (left thumb) for two seconds. Watch the boost meter." },
  { title: "Guns", text: "Two training drones ahead. Hold FIRE GUNS and lead them (aim at the pipper)." },
  { title: "Missile lock", text: "Get behind the drone, wait for LOCKED!, then tap MISSILE." },
  { title: "Flares", text: "A training missile is coming (it can't hurt you). Tap FLARES and break hard!" },
];
function startLesson(a: Aces) {
  a.lesson = { step: 0, of: LESSONS.length, title: LESSONS[0].title, text: LESSONS[0].text, k: 0, done: false };
}
function addDrone(a: Aces, j: Jet, n: number, ahead: number) {
  const f = forward(j);
  const d = jet("drone" + W(a).next++, "Drone " + n, "rookie");
  d.type = "swift";
  d.color = 2;
  d.team = 1;
  d.persona = "coward";
  phys.set(d, freshPhys());
  P(d).drone = true;
  resetJet(a, d);
  d.safe = 0;
  d.hp = 20;
  d.armor = 0;
  const y = Math.max(650, groundAt(T(a), j.x + f[0] * ahead, j.z + f[2] * ahead) + 350);
  place(d, j.x + f[0] * ahead + -f[2] * (n - 1.5) * 120, y, j.z + f[2] * ahead + f[0] * (n - 1.5) * 120, j.h, 105);
  a.jets.push(d);
}
function stepLesson(a: Aces, dt: number) {
  const l = a.lesson;
  const me = humans(a)[0];
  if (!l || l.done || !me) return;
  const p = P(me);
  const w = W(a);
  w.stepT += dt;
  const drones = a.jets.filter((j) => P(j).drone);
  const next = () => {
    l.step++;
    w.stepT = 0;
    callout(a, me.id, "NICE!", "good");
    if (l.step >= LESSONS.length) {
      l.done = true;
      l.k = 1;
      me.place = 1;
      finish(a, me.name);
      say(a, "Training complete! You're ready for the Battle Royale");
      return;
    }
    l.title = LESSONS[l.step].title;
    l.text = LESSONS[l.step].text;
    l.k = 0;
    if (l.step === 3) for (let n = 1; n <= 2; n++) addDrone(a, me, n, 900);
    if (l.step === 4) {
      me.ammo.heat = 4;
      me.weapon = "heat";
      addDrone(a, me, 1, 700);
    }
    if (l.step === 5) {
      // A harmless training missile from behind.
      const f = forward(me);
      const m = launchMissile(w.next++, "heat", "trainer", 9, { ...me, x: me.x - f[0] * 1300, y: me.y + 60, z: me.z - f[2] * 1300 } as Craft, TUNING.heat, me.id);
      m.damage = 0;
      w.missiles.push(m);
      w.trainMissile = m.id;
      me.flares = Math.max(me.flares, 3);
      callout(a, me.id, "MISSILE INCOMING!", "warn");
    }
    a.event++;
  };
  if (l.step === 0) {
    l.k = (p.sawLeft ? 0.5 : 0) + (p.sawRight ? 0.5 : 0);
    if (p.sawLeft && p.sawRight) next();
  } else if (l.step === 1) {
    l.k = (p.sawUp ? 0.5 : 0) + (p.sawDown ? 0.5 : 0);
    if (p.sawUp && p.sawDown) next();
  } else if (l.step === 2) {
    l.k = clamp(p.burnT / 2, 0, 1);
    if (p.burnT >= 2) next();
  } else if (l.step === 3) {
    const left = drones.filter((d) => !d.down).length;
    l.k = 1 - left / 2;
    if (!left) next();
    else if (w.stepT > 60 && drones.length < 2) for (let n = 1; n <= 2 - drones.length; n++) addDrone(a, me, n, 800);
  } else if (l.step === 4) {
    const d = drones[0];
    l.k = me.lock.locked ? 0.5 : me.lock.k * 0.5;
    if (!d || d.down) next();
    else if (me.ammo.heat <= 0) me.ammo.heat = 2;
  } else if (l.step === 5) {
    const m = w.missiles.find((q) => q.id === w.trainMissile);
    l.k = m ? clamp(1 - Math.hypot(m.x - me.x, m.y - me.y, m.z - me.z) / 1300, 0, 1) * 0.8 : 1;
    if (!m || m.lost || m.flare >= 0) next();
    else if (w.stepT > 20) next();
  }
}

// ——————————————————————————— Snapshot ———————————————————————————
const r2 = (v: number) => Math.round(v * 100) / 100;
const viewCache = new WeakMap<Aces, { clock: number; event: number; v: unknown }>();
/** The snapshot every screen gets (Sky Aces has no hidden information). */
export function acesView(a: Aces) {
  const hit = viewCache.get(a);
  if (hit && hit.clock === a.clock && hit.event === a.event) return hit.v;
  const v = {
    ...a,
    jets: a.jets.map((j) => ({
      ...j,
      x: r1(j.x),
      y: r1(j.y),
      z: r1(j.z),
      h: r2(j.h),
      p: r2(j.p),
      b: r2(j.b),
      v: r1(j.v),
      g: r1(j.g),
      boost: r2(j.boost),
      armor: r1(j.armor),
      hp: r1(j.hp),
      heat: r2(j.heat),
      damage: Math.round(j.damage),
      lag: Math.round(j.lag),
      launch: r2(j.launch),
      respawn: r1(j.respawn),
      relaunch: r1(j.relaunch),
      overdrive: r1(j.overdrive),
      emp: r1(j.emp),
      repair: r1(j.repair),
      roll: r2(j.roll),
      rollCd: r1(j.rollCd),
      flareT: r1(j.flareT),
      safe: r1(j.safe),
      live: j.bot ? true : jetsLive(j),
    })),
    chutes: a.chutes.map((c) => ({ ...c, x: r1(c.x), y: r1(c.y), z: r1(c.z), vx: r1(c.vx), vy: r1(c.vy), vz: r1(c.vz), t: r2(c.t) })),
    zone: a.zone ? { ...a.zone, x: r1(a.zone.x), z: r1(a.zone.z), r: r1(a.zone.r), nx: r1(a.zone.nx), nz: r1(a.zone.nz), nr: r1(a.zone.nr), left: r1(a.zone.left) } : null,
    crates: a.crates.map((c) => ({ ...c, y: r1(c.y) })),
    clock: Math.round(a.clock * 1000) / 1000,
  };
  viewCache.set(a, { clock: a.clock, event: a.event, v });
  return v;
}
export function pauseAces(a: Aces, on: boolean) {
  if (a.phase === "play" || a.phase === "countdown" || a.phase === "round") a.paused = on;
  say(a, a.paused ? "Paused" : "Flying");
}
/** Input delay summary for the log: per pilot, recent average (ms). */
export function lagReport(a: Aces) {
  const h = humans(a).filter((j) => !j.kb && j.connected);
  return h.length ? h.map((j) => `${j.name} ${Math.round(j.lag)} ms`).join(", ") : "";
}
export { ordinal };

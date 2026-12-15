// Sportle Slice server: the authoritative 120 Hz round. Phones send cursor readings (normalised
// x, y, intensity, each stamped with the server clock); the server queues them and, tick by tick,
// sweeps the segment between consecutive readings against every object at the sim time those
// readings were taken. Scores, combos, chains, hazards, shields and progression are decided here.
import { readFileSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  ARENA,
  KINDS,
  MAX_SLICERS,
  TUNING,
  addRound,
  cleanCosmetics,
  cleanPoints,
  cleanStats,
  clamp,
  comboX,
  emptyStats,
  modeInfo,
  planWave,
  posAt,
  resonanceX,
  rng,
  scoringFor,
  sweep,
  toArena,
  velAt,
  DEFAULT_COS,
  ENVS,
  MODES,
  type EnvId,
  type Layout,
  type Obj,
  type Point,
  type Round,
  type Slice,
  type SliceEvent,
  type SliceMode,
  type Slicer,
  type Spawn,
} from "../shared/slice.ts";

const DT = 1 / 120;
/** Server-only per-player state: queued readings and the last judged reading. */
type Pen = {
  queue: Point[];
  prev: { t: number; s: number; x: number; y: number } | null;
  /** Last reading time (server ms) that moved at stroke speed. */
  fastAt: number;
  strokeId: number;
  /** Chain links touched in this stroke. */
  links: Set<number>;
  lastPacket: number;
  seq: number;
};
const pens = new WeakMap<Slicer, Pen>();
const pen = (p: Slicer) => {
  let x = pens.get(p);
  if (!x) pens.set(p, (x = { queue: [], prev: null, fastAt: 0, strokeId: 1, links: new Set(), lastPacket: 0, seq: -1 }));
  return x;
};
/** Recent (server ms, sim s) pairs, to place a reading on the sim clock (slow motion included). */
const clocks = new WeakMap<Slice, number[]>();
/** Which object a cut belongs to in a stroke (for chains). */
const cutStroke = new WeakMap<Obj, number>();
const owners = new WeakMap<Slicer, string>();
const folder = join(process.env.DATA_DIR || "data", "slice");

// ——————————————————————————————— setup ———————————————————————————————
export type SliceOptions = { mode?: unknown; env?: unknown; layout?: unknown; coop?: unknown; duration?: unknown; seed?: number; daily?: boolean };
export function newSlice(a: SliceOptions): Slice {
  const mode = (MODES.some((m) => m.id === a.mode) ? a.mode : "harvest") as SliceMode;
  const env = (ENVS.some((e) => e.id === a.env) ? a.env : "sunpeak") as EnvId;
  const layout: Layout = a.layout === "split" ? "split" : "shared";
  const d = Number(a.duration);
  const duration = Number.isInteger(d) && d >= 20 && d <= 300 ? d : modeInfo(mode).time;
  const seed = (Number.isInteger(a.seed) ? Number(a.seed) : Math.floor(Math.random() * 2 ** 31)) >>> 0;
  return {
    mode,
    env,
    layout,
    coop: a.coop === true,
    phase: "lobby",
    paused: false,
    message: "Pair your phones, then press Start",
    s: 0,
    scale: 1,
    slowUntil: 0,
    phaseAt: 0,
    duration,
    seed,
    speed: 1,
    current: 0,
    currentUntil: 0,
    players: [],
    objs: [],
    events: [],
    event: 0,
    nextId: 1,
    nextLink: 1,
    lanes: [{ seed: seed ^ 0x5bd1e995, next: 1.5 }],
    target: 0,
    daily: !!a.daily,
    ranking: [],
    wall: Date.now(),
  };
}
/** Seat for a new player: the first free one of four. */
export function addSlicer(g: Slice, id: string, name: string, hand: "left" | "right", source: Slicer["source"] = "motion"): Slicer {
  const taken = new Set(g.players.map((p) => p.seat));
  let seat = source === "mouse" ? 4 : 0;
  while (source !== "mouse" && taken.has(seat)) seat++;
  if (source !== "mouse" && g.players.filter((p) => p.source !== "mouse").length >= MAX_SLICERS) throw Error("This game is full (4 phones)");
  if (source === "mouse" && taken.has(4)) throw Error("The mouse player is already in");
  const p: Slicer = {
    id,
    name: name.slice(0, 16) || "Slicer",
    seat,
    hand,
    lane: 0,
    connected: true,
    lastSeen: Date.now(),
    ready: source === "mouse",
    calibrated: source === "mouse",
    source,
    x: 0,
    y: 0,
    w: 0,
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
    shields: scoringFor(g.mode).shields,
    overcharge: 0,
    overUntil: 0,
    stunUntil: 0,
    staticUntil: 0,
    parasiteUntil: 0,
    stroke: 0,
    strokePts: 0,
    cos: { ...DEFAULT_COS },
    stats: emptyStats(),
    signedIn: false,
    newBadges: [],
  };
  g.players.push(p);
  pen(p);
  g.event++;
  return p;
}
/** Signed-in phone: its stats come from (and go back to) the server's own record. */
export function identifySlicer(p: Slicer, account?: string | null, guestStats?: unknown) {
  if (account) {
    owners.set(p, account);
    p.signedIn = true;
    try {
      p.stats = cleanStats(JSON.parse(readFileSync(join(folder, encodeURIComponent(account) + ".json"), "utf8")));
    } catch {
      p.stats = emptyStats();
    }
  } else if (guestStats !== undefined) p.stats = cleanStats(guestStats);
}
function saveStats(p: Slicer) {
  const id = owners.get(p);
  if (!id) return;
  const path = join(folder, encodeURIComponent(id) + ".json");
  try {
    mkdirSync(folder, { recursive: true });
    writeFileSync(path + ".tmp", JSON.stringify(p.stats), { mode: 0o600 });
    renameSync(path + ".tmp", path);
  } catch (e) {
    console.error("Slice stats", e);
  }
}
export function removeSlicer(g: Slice, id: string) {
  if (g.phase !== "lobby") return false;
  const i = g.players.findIndex((p) => p.id === id);
  if (i < 0) return false;
  g.players.splice(i, 1);
  g.event++;
  return true;
}
/** Host lobby options (fixed once play starts). */
export function sliceOptions(g: Slice, a: SliceOptions) {
  if (g.phase !== "lobby" || g.daily) return false;
  const next = newSlice({ mode: a.mode ?? g.mode, env: a.env ?? g.env, layout: a.layout ?? g.layout, coop: a.coop ?? g.coop, seed: g.seed });
  g.mode = next.mode;
  g.env = next.env;
  g.layout = next.layout;
  g.coop = next.coop;
  g.duration = next.duration;
  for (const p of g.players) p.shields = scoringFor(g.mode).shields;
  g.event++;
  return true;
}

// ——————————————————————————————— input ———————————————————————————————
/**
 * One packet from a phone (or the TV's mouse player): sequence number, cursor readings with
 * server-clock timestamps, and setup flags. Returns false for anything that doesn't validate.
 */
export function sliceInput(g: Slice, p: Slicer, a: Record<string, unknown>, now = Date.now()) {
  const pn = pen(p);
  const seq = a.seq;
  if (!Number.isInteger(seq) || (seq as number) <= pn.seq) return false;
  const pts = cleanPoints(a.points ?? [], now);
  if (!pts) return false;
  pn.seq = seq as number;
  p.lastSeen = now;
  pn.lastPacket = now;
  if (!p.connected) {
    p.connected = true;
    g.event++;
  }
  if (typeof a.ready === "boolean" && a.ready !== p.ready) {
    p.ready = a.ready && (p.calibrated || a.calibrated === true);
    g.event++;
  }
  if (typeof a.calibrated === "boolean") p.calibrated = a.calibrated || p.source === "touch";
  if (a.source === "touch" || a.source === "motion") p.source = p.source === "mouse" ? "mouse" : a.source;
  if (a.hand === "left" || a.hand === "right") p.hand = a.hand;
  if (a.cos !== undefined) p.cos = cleanCosmetics(a.cos, p.stats.badges);
  // Readings must continue from the last one queued or judged.
  const last = pn.queue.length ? pn.queue[pn.queue.length - 1].t : (pn.prev?.t ?? -Infinity);
  for (const q of pts) if (q.t > last) pn.queue.push(q);
  if (pn.queue.length > 240) pn.queue.splice(0, pn.queue.length - 240);
  return true;
}

// ——————————————————————————————— round control ———————————————————————————————
export function startSlice(g: Slice) {
  if (g.phase === "countdown" || g.phase === "play") return false;
  const humans = g.players;
  if (!humans.length) throw Error("Pair a phone (or add the mouse player) first");
  if (g.daily && humans.length > 1) throw Error("Daily Sportle is for one player");
  // Fresh round: same seed for every lane, so split screen and online rivals get identical patterns.
  g.objs = [];
  g.events = [];
  g.ranking = [];
  g.nextId = 1;
  g.nextLink = 1;
  g.speed = 1;
  g.current = 0;
  g.currentUntil = 0;
  g.scale = 1;
  g.slowUntil = 0;
  // Split screen: one arena copy per player (by seat order); shared: everyone in one arena.
  const order = [...humans].sort((a, b) => a.seat - b.seat);
  const lanes = g.layout === "split" ? humans.length : 1;
  g.lanes = Array.from({ length: lanes }, () => ({ seed: g.seed ^ 0x5bd1e995, next: 0 }));
  humans.forEach((p) => {
    p.lane = g.layout === "split" ? order.indexOf(p) : 0;
    clearRound(g, p);
  });
  g.target = g.coop ? coopTarget(g.mode, humans.length) : 0;
  g.phase = "countdown";
  g.phaseAt = g.s;
  g.paused = false;
  g.message = "Get ready…";
  g.event++;
  return true;
}
/** A player's round totals back to zero (new round or rematch). */
function clearRound(g: Slice, p: Slicer) {
  Object.assign(p, {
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
    shields: scoringFor(g.mode).shields,
    overcharge: 0,
    overUntil: 0,
    stunUntil: 0,
    staticUntil: 0,
    parasiteUntil: 0,
    stroke: 0,
    strokePts: 0,
    newBadges: [],
  });
  const pn = pen(p);
  pn.prev = null;
  pn.queue = [];
}
/** Co-op challenge: a team total that grows with the number of players. */
export function coopTarget(mode: SliceMode, n: number) {
  const per = mode === "survival" ? 600 : mode === "precision" ? 700 : mode === "relaxed" ? 900 : 1200;
  return per * Math.max(1, n);
}
export function rematch(g: Slice) {
  if (g.phase !== "over") return false;
  g.phase = "lobby";
  g.objs = [];
  g.message = "Rematch: press Start when everyone's ready";
  for (const p of g.players) clearRound(g, p);
  g.ranking = [];
  g.seed = (Math.imul(g.seed, 1664525) + 1013904223) >>> 0;
  g.lanes = [{ seed: g.seed ^ 0x5bd1e995, next: g.s + 1 }];
  g.event++;
  return true;
}
export function pauseSlice(g: Slice, on: boolean) {
  if (g.phase === "over" || g.phase === "lobby") return false;
  g.paused = on;
  g.message = on ? "Paused" : "Back to the harvest";
  for (const p of g.players) {
    const pn = pen(p);
    pn.queue = [];
    pn.prev = null;
  }
  g.event++;
  return true;
}

// ——————————————————————————————— the clock ———————————————————————————————
/** Sim time (s) at a server-clock moment (ms), from the recent history (slow motion included). */
export function simAt(g: Slice, wall: number) {
  const h = clocks.get(g);
  if (!h || !h.length) return g.s - (g.wall - wall) / 1000;
  const n = h.length;
  if (wall >= h[n - 2]) return h[n - 1] + ((wall - h[n - 2]) / 1000) * g.scale;
  if (wall <= h[0]) return h[1] - (h[0] - wall) / 1000;
  // Binary search the pair just before `wall`.
  let lo = 0,
    hi = n / 2 - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (h[mid * 2] <= wall) lo = mid;
    else hi = mid;
  }
  const w0 = h[lo * 2],
    s0 = h[lo * 2 + 1],
    w1 = h[hi * 2],
    s1 = h[hi * 2 + 1];
  return w1 > w0 ? s0 + ((wall - w0) / (w1 - w0)) * (s1 - s0) : s0;
}
function event(g: Slice, e: Omit<SliceEvent, "n" | "s">) {
  g.events.push({ ...e, n: ++g.event, s: g.s });
  if (g.events.length > 60) g.events.splice(0, g.events.length - 60);
}
function slowMo(g: Slice, wall: number) {
  g.slowUntil = Math.max(g.slowUntil, wall + TUNING.slowTime * 1000);
}
function spawn(g: Slice, lane: number, sp: Spawn, practice = false): Obj {
  const o: Obj = { ...sp, id: g.nextId++, lane, state: "fly", practice: practice || undefined };
  g.objs.push(o);
  return o;
}

// ——————————————————————————————— cutting ———————————————————————————————
function inPlay(g: Slice) {
  return g.phase === "play" && !g.paused;
}
function cut(g: Slice, p: Slicer, o: Obj, hit: { x: number; y: number; core: boolean }, dir: [number, number], w: number, s: number, wall: number) {
  const k = KINDS[o.kind];
  const sc = scoringFor(g.mode);
  const pn = pen(p);
  const scoring = inPlay(g) && !o.practice;
  if (k.hazard) {
    o.state = "hit";
    o.cutAt = s;
    o.by = p.id;
    o.cx = hit.x;
    o.cy = hit.y;
    [o.dx, o.dy] = dir;
    if (!scoring) {
      event(g, { type: "hazard", pid: p.id, lane: o.lane, kind: o.kind, obj: o.id, x: hit.x, y: hit.y, pts: 0, text: "Practice: that one's a hazard!" });
      return;
    }
    const pts = Math.min(p.score, sc.hazard[o.kind] ?? 0);
    p.score -= pts;
    p.hazards++;
    p.run = 0;
    p.hue = "none";
    p.mult = 1;
    p.streak = 0;
    // The motion's combo is lost too.
    p.stroke = 0;
    p.strokePts = 0;
    pn.links.clear();
    const lost = pts ? " −" + pts : "";
    let text = "Hazard!" + lost;
    if (o.kind === "sphere") {
      p.stunUntil = s + TUNING.stunTime;
      text = "Zapped!" + lost;
    } else if (o.kind === "corrupt") {
      p.staticUntil = s + TUNING.staticTime;
      text = "Static!" + lost + " · half points";
    } else if (o.kind === "parasite") {
      p.overcharge = 0;
      p.overUntil = 0;
      p.parasiteUntil = s + TUNING.parasiteTime;
      text = "Parasite! Overcharge drained";
    } else if (o.kind === "reactor") {
      text = "Reactor!" + lost;
      if (g.mode === "survival") {
        p.shields = Math.max(0, p.shields - 1);
        event(g, { type: "shield", pid: p.id, lane: o.lane, x: hit.x, y: hit.y, pts: 0, text: p.shields ? p.shields + " shields left" : "No shields left" });
      }
    }
    event(g, { type: "hazard", pid: p.id, lane: o.lane, kind: o.kind, obj: o.id, x: hit.x, y: hit.y, pts: -pts, text });
    return;
  }
  if (k.heavy && w < TUNING.firmSlice) {
    // Too soft for a Moonmelon: it glances off and keeps flying (new path from here).
    const [x, y] = posAt(o, s),
      [vx, vy] = velAt(o, s);
    Object.assign(o, { t0: s, x0: x, y0: y, vx: clamp(vx + dir[0] * 2.2, -7, 7), vy: Math.max(vy, 2.5) + dir[1] * 1.2, ax: o.ax, ca: 0 });
    event(g, { type: "glance", pid: p.id, lane: o.lane, kind: o.kind, obj: o.id, x: hit.x, y: hit.y, pts: 0, text: "Too soft! Slice firmer" });
    return;
  }
  o.state = "cut";
  o.cutAt = s;
  o.by = p.id;
  o.cx = hit.x;
  o.cy = hit.y;
  [o.dx, o.dy] = dir;
  o.core = hit.core;
  cutStroke.set(o, pn.strokeId);
  if (!scoring) {
    event(g, { type: "cut", pid: p.id, lane: o.lane, kind: o.kind, obj: o.id, x: hit.x, y: hit.y, pts: 0, text: hit.core ? "Core!" : "" });
    burst(g, o, dir, s, true);
    return;
  }
  const base = k.rare ? sc.rare : k.small ? sc.small : sc.slice;
  const core = hit.core ? sc.core : 0;
  const apex = !k.small && o.g > 0 && Math.abs(velAt(o, s)[1]) < sc.apexSpeed ? sc.apex : 0;
  if (k.hue !== "none") {
    p.run = k.hue === p.hue ? p.run + 1 : 1;
    p.hue = k.hue;
  }
  p.mult = resonanceX(p.run, sc);
  const half = s < p.staticUntil ? 0.5 : 1;
  const pts = Math.round((base + core + apex) * p.mult * half);
  p.score += pts;
  p.stroke++;
  p.strokePts += pts;
  p.slices++;
  if (hit.core) p.cores++;
  if (apex) p.apexes++;
  if (k.rare) p.rares++;
  p.streak++;
  const parts = [hit.core ? "Core" : "", apex ? "Apex" : "", p.mult > 1 ? "×" + p.mult : ""].filter(Boolean);
  event(g, { type: k.small ? "collect" : hit.core ? "core" : k.rare ? "rare" : "cut", pid: p.id, lane: o.lane, kind: o.kind, obj: o.id, x: hit.x, y: hit.y, pts, text: "+" + pts + (parts.length ? " " + parts.join(" · ") : "") });
  if (p.run >= 3 && k.hue !== "none" && p.run % 3 === 0)
    event(g, { type: "resonance", pid: p.id, lane: o.lane, x: hit.x, y: hit.y, pts: 0, text: "Resonance ×" + p.mult });
  if (p.streak % sc.streakEvery === 0) {
    p.score += sc.streakBonus;
    event(g, { type: "streak", pid: p.id, lane: o.lane, x: hit.x, y: hit.y, pts: sc.streakBonus, text: p.streak + " streak +" + sc.streakBonus });
  }
  // Overcharge meter; full → a mirrored second trail for a few seconds.
  if (s >= p.overUntil) {
    p.overcharge = clamp(p.overcharge + (hit.core ? TUNING.overchargeCore : TUNING.overchargeSlice) + (k.burst === "charge" ? TUNING.overchargeVolt : 0), 0, 1);
    if (p.overcharge >= 1 && s >= p.parasiteUntil) {
      p.overUntil = s + TUNING.overchargeTime;
      event(g, { type: "overcharge", pid: p.id, lane: o.lane, x: hit.x, y: hit.y, pts: 0, text: "OVERCHARGE! Mirror trail" });
    }
  }
  if (k.rare) slowMo(g, wall);
  // Energy chain: every member cut in this one motion.
  if (o.link) {
    const members = g.objs.filter((q) => q.link === o.link && q.lane === o.lane);
    pn.links.add(o.link);
    const mine = members.filter((q) => q.state === "cut" && q.by === p.id && cutStroke.get(q) === pn.strokeId);
    if (mine.length >= (o.linkN ?? members.length)) {
      const bonus = sc.chain * members.length;
      p.score += bonus;
      p.chains++;
      pn.links.delete(o.link);
      event(g, { type: "chain", pid: p.id, lane: o.lane, x: hit.x, y: hit.y, pts: bonus, text: "Energy chain ×" + members.length + " +" + bonus });
      slowMo(g, wall);
    }
  }
  burst(g, o, dir, s, false);
}
/** What an object leaves behind when it's cut: star bits, twinlets, a harvest burst. */
function burst(g: Slice, o: Obj, dir: [number, number], s: number, practice: boolean) {
  const k = KINDS[o.kind];
  const [x, y] = posAt(o, s);
  const [vx] = velAt(o, s);
  const R = rng((g.seed ^ (o.id * 2654435761)) >>> 0);
  const g0 = TUNING.gravity * g.speed * g.speed;
  const base = { t0: s, x0: x, y0: y, ax: 0, ca: 0, cw: 0, link: 0 };
  if (k.burst === "stars")
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * (0.15 + 0.7 * (i / 4)) + (R.next() - 0.5) * 0.2;
      spawn(g, o.lane, { ...base, kind: "starbit", vx: Math.cos(a) * 3.2 + vx * 0.3, vy: Math.sin(a) * 4 + 1.5, g: g0 * 0.6, rot: R.next() * 6 }, practice);
    }
  else if (k.burst === "twins") {
    // The two halves fly apart across the blade.
    const nx = -dir[1],
      ny = dir[0];
    for (const side of [-1, 1])
      spawn(g, o.lane, { ...base, kind: "twinlet", vx: (nx * 2.6 + dir[0] * 1.4) * side + vx * 0.4, vy: Math.max(3.2, 3.2 + ny * side * 2), g: g0, rot: R.next() * 6 }, practice);
  } else if (k.burst === "bonus" && !practice) {
    // Golden Orb: a harvest burst of sunberries from below.
    for (let i = 0; i < 5; i++) {
      const xi = -5 + i * 2.5;
      const gg = g0;
      const vy = Math.sqrt(2 * gg * (ARENA.h * 0.7 + 1.2));
      spawn(g, o.lane, { ...base, kind: "sunberry", t0: s + 0.25 + i * 0.08, x0: xi, y0: -1.2, vx: -xi * 0.12, vy, g: gg, rot: R.next() * 6 });
    }
  }
}
/** Judge one queued reading: the segment from the previous reading to this one. */
function judge(g: Slice, p: Slicer, q: Point, wall: number) {
  const pn = pen(p);
  const s1 = simAt(g, q.t);
  const [bx, by] = toArena(q.x, q.y);
  const prev = pn.prev;
  pn.prev = { t: q.t, s: s1, x: bx, y: by };
  p.x = q.x;
  p.y = q.y;
  p.w = q.w;
  p.trail.push({ t: q.t, x: q.x, y: q.y, w: q.w });
  if (!prev || q.t - prev.t > 250) {
    endStroke(g, p, wall);
    return;
  }
  const dtw = (q.t - prev.t) / 1000;
  const [ax, ay] = [prev.x, prev.y];
  const dist = Math.hypot(bx - ax, by - ay);
  const norm = Math.hypot((bx - ax) / (ARENA.w * 0.96), (by - ay) / ((ARENA.h / 2) * 0.96));
  if (dtw <= 0 || norm / dtw > TUNING.maxCursorSpeed) {
    // A jump (lost readings, a recenter): no cut across it.
    endStroke(g, p, wall);
    return;
  }
  const speed = dist / dtw;
  if (speed >= TUNING.strokeSpeed) pn.fastAt = q.t;
  else if (p.stroke && q.t - pn.fastAt > TUNING.strokeGap * 1000) endStroke(g, p, wall);
  const playing = inPlay(g) || g.phase === "lobby";
  if (!playing || speed < TUNING.minCutSpeed || s1 < p.stunUntil) return;
  // Survival: a player with no shields left is out (in split screen the others play on).
  if (g.mode === "survival" && p.shields <= 0 && inPlay(g)) return;
  const dir: [number, number] = [(bx - ax) / (dist || 1), (by - ay) / (dist || 1)];
  const trails: [number, number, number, number][] = [[ax, ay, bx, by]];
  if (s1 < p.overUntil) trails.push([-ax, ay, -bx, by]);
  for (const [x0, y0, x1, y1] of trails) {
    const hits: { o: Obj; h: NonNullable<ReturnType<typeof sweep>> }[] = [];
    for (const o of g.objs) {
      if (o.state !== "fly" || o.lane !== p.lane || o.t0 > s1) continue;
      if (g.phase === "lobby" && !o.practice) continue;
      const s0 = Math.max(prev.s, o.t0);
      const h = sweep(o, x0, y0, x1, y1, s0, s1, KINDS[o.kind].small ? TUNING.slack + 0.25 : TUNING.slack);
      if (h) hits.push({ o, h });
    }
    hits.sort((a, b) => a.h.u - b.h.u);
    const d: [number, number] = x0 === ax ? dir : [-dir[0], dir[1]];
    for (const { o, h } of hits) if (o.state === "fly") cut(g, p, o, h, d, q.w, s1, wall);
  }
}
/** A continuous slice ended: pay its combo multiplier. */
function endStroke(g: Slice, p: Slicer, wall: number) {
  const pn = pen(p);
  if (p.stroke > 0) {
    const sc = scoringFor(g.mode);
    const x = comboX(p.stroke, sc);
    p.topCombo = Math.max(p.topCombo, p.stroke);
    p.bestStroke = Math.max(p.bestStroke, p.stroke);
    if (x > 1 && inPlay(g)) {
      const bonus = p.strokePts * (x - 1);
      p.score += bonus;
      event(g, { type: "combo", pid: p.id, lane: p.lane, x: pn.prev?.x ?? 0, y: pn.prev?.y ?? 0, pts: bonus, text: p.stroke + " in one slice ×" + x + " +" + bonus });
      if (p.stroke >= 5) slowMo(g, wall);
    }
    // Links cut in this motion but not finished: the chain is broken.
    for (const link of pn.links) {
      const members = g.objs.filter((q) => q.link === link);
      if (members.some((q) => q.state === "fly"))
        event(g, { type: "chainbreak", pid: p.id, lane: p.lane, x: pn.prev?.x ?? 0, y: pn.prev?.y ?? 0, pts: 0, text: "Chain broken" });
    }
  }
  pn.links.clear();
  p.stroke = 0;
  p.strokePts = 0;
  pn.strokeId++;
}

// ——————————————————————————————— the tick ———————————————————————————————
export function stepSlice(g: Slice, now = Date.now()) {
  g.wall = now;
  // Connection: a phone that stopped sending for 4 s is away.
  for (const p of g.players) {
    const away = now - p.lastSeen > 4000;
    if (away === p.connected) {
      p.connected = !away;
      g.event++;
    }
  }
  if (g.phase === "play" && !g.paused && g.players.length && g.players.every((p) => !p.connected)) {
    g.paused = true;
    g.message = "Waiting for a phone to reconnect…";
    g.event++;
  } else if (g.paused && g.message.startsWith("Waiting for a phone") && g.players.some((p) => p.connected)) {
    pauseSlice(g, false);
  }
  if (g.paused) {
    recordClock(g, now);
    return;
  }
  g.scale = now < g.slowUntil ? TUNING.slowScale : 1;
  g.s += DT * g.scale;
  recordClock(g, now);
  // Judge queued readings up to now, oldest first.
  for (const p of g.players) {
    const pn = pen(p);
    while (pn.queue.length && pn.queue[0].t <= now) judge(g, p, pn.queue.shift()!, now);
    if (p.stroke && now - pn.lastPacket > 350) endStroke(g, p, now);
    const cutoff = now - TUNING.trailTime * 1000;
    while (p.trail.length && p.trail[0].t < cutoff) p.trail.shift();
    if (p.overcharge > 0 && g.s < p.overUntil) p.overcharge = clamp((p.overUntil - g.s) / TUNING.overchargeTime, 0, 1);
    else if (p.overUntil && g.s >= p.overUntil) {
      p.overUntil = 0;
      p.overcharge = 0;
    }
  }
  if (g.phase === "countdown" && g.s - g.phaseAt >= TUNING.countdown) {
    g.phase = "play";
    g.phaseAt = g.s;
    g.message = modeInfo(g.mode).name + "!";
    for (const l of g.lanes) l.next = g.s + 0.4;
    g.currentUntil = g.s + 12;
    g.event++;
  }
  const elapsed = g.s - g.phaseAt;
  if (g.phase === "play") {
    g.speed =
      g.mode === "survival"
        ? Math.min(1.8, 1 + 0.1 * Math.floor(elapsed / 15))
        : g.mode === "relaxed"
          ? 0.85
          : g.mode === "precision"
            ? 0.8
            : 1 + 0.15 * clamp(elapsed / Math.max(1, g.duration), 0, 1);
    // Gravity currents (not in Relaxed or Precision): seeded, so every lane gets the same.
    if (g.s >= g.currentUntil) {
      const R = rng((g.seed + Math.floor(g.s)) >>> 0);
      const on = g.mode !== "relaxed" && g.mode !== "precision" && R.next() < 0.55;
      g.current = on ? (R.next() < 0.5 ? -1 : 1) * (1 + R.next() * 0.8) : 0;
      g.currentUntil = g.s + 14 + R.next() * 6;
      g.event++;
    }
  }
  // Spawning: in play, and gentle practice fruit in the lobby once someone's ready.
  const practice = g.phase === "lobby" && g.players.some((p) => p.ready || p.calibrated);
  if (g.phase === "play" || practice) {
    g.lanes.forEach((l, i) => {
      if (g.s < l.next) return;
      if (practice && g.objs.filter((o) => o.state === "fly").length >= 3) {
        l.next = g.s + 1;
        return;
      }
      const { wave, seed } = planWave(l.seed, practice ? "practice" : g.mode, g.s, practice ? 0.85 : g.speed, g.nextLink, g.phase === "play" ? g.current : 0);
      l.seed = seed;
      l.next = wave.next;
      if (wave.spawns.some((sp) => sp.link)) g.nextLink++;
      for (const sp of wave.spawns) spawn(g, i, sp, practice);
    });
  }
  // Objects that fell away, and cut ones whose halves have had their moment on screen.
  const sc = scoringFor(g.mode);
  g.objs = g.objs.filter((o) => {
    if (o.state === "fly") {
      if (o.t0 > g.s) return true;
      const [x, y] = posAt(o, g.s);
      const [, vy] = velAt(o, g.s);
      if (y < -2.6 && vy < 0) {
        o.state = "out";
        const k = KINDS[o.kind];
        if (!k.hazard && !k.small && !o.practice && inPlay(g)) {
          for (const p of g.players.filter((q) => q.lane === o.lane)) {
            p.drops++;
            p.streak = 0;
            if (g.mode === "survival" && p.shields > 0) {
              p.shields--;
              event(g, { type: "shield", pid: p.id, lane: o.lane, x, y: 0, pts: 0, text: p.shields ? "Dropped! " + p.shields + " shields left" : "No shields left" });
            }
          }
          event(g, { type: "drop", pid: "", lane: o.lane, kind: o.kind, obj: o.id, x, y: 0, pts: 0, text: "" });
        }
        return false;
      }
      return Math.abs(x) < ARENA.w * 3;
    }
    return o.state !== "out" && g.s - (o.cutAt ?? g.s) < TUNING.keepCut;
  });
  void sc;
  // End of round.
  if (g.phase === "play") {
    const timeUp = g.mode === "survival" ? elapsed >= 600 : elapsed >= g.duration;
    const fallen = g.mode === "survival" && g.players.every((p) => p.shields <= 0);
    if (timeUp || fallen) finish(g, now);
  }
}
function recordClock(g: Slice, now: number) {
  let h = clocks.get(g);
  if (!h) clocks.set(g, (h = []));
  h.push(now, g.s);
  if (h.length > 600) h.splice(0, h.length - 600);
}
function finish(g: Slice, now: number) {
  const sc = scoringFor(g.mode);
  for (const p of g.players) endStroke(g, p, now);
  const time = g.s - g.phaseAt;
  for (const p of g.players) {
    const n = p.slices + p.drops;
    if (p.slices >= sc.accuracyMin && n && p.slices / n >= sc.accuracyAt) {
      p.score += sc.accuracyBonus;
      event(g, { type: "streak", pid: p.id, lane: p.lane, x: 0, y: ARENA.h / 2, pts: sc.accuracyBonus, text: "Accuracy bonus +" + sc.accuracyBonus });
    }
  }
  const team = g.players.reduce((a, p) => a + p.score, 0);
  const coopWin = g.coop && team >= g.target;
  g.ranking = [...g.players].sort((a, b) => b.score - a.score || b.slices - a.slices).map((p) => p.id);
  for (const p of g.players) {
    const round: Round = { mode: g.mode, score: p.score, slices: p.slices, cores: p.cores, rares: p.rares, chains: p.chains, hazards: p.hazards, drops: p.drops, topCombo: p.topCombo, time, coopWin };
    p.newBadges = addRound(p.stats, round);
    saveStats(p);
  }
  g.phase = "over";
  g.phaseAt = g.s;
  g.scale = 1;
  g.slowUntil = 0;
  const top = g.players.find((p) => p.id === g.ranking[0]);
  g.message = g.coop ? (coopWin ? "Team target reached!" : "Team total " + team + " / " + g.target) : g.players.length > 1 ? (top?.name ?? "") + " wins!" : "Round over";
  g.event++;
}
/** For tests and the daily check: end the round now. */
export const endSlice = (g: Slice) => g.phase === "play" && finish(g, Date.now());
/** Snapshot for screens and phones (server-only queues are never included). */
export function sliceView(g: Slice) {
  return g;
}

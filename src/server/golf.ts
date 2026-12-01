/**
 * Sportle Golf on the server: lobby, whose turn it is (furthest from the hole plays next; the
 * best score on the last hole tees off first), strokes, penalties and drops, the pick-up rule,
 * the scorecard, the practice modes and the bots. Ball flight runs in ./golfphysics.ts inside the
 * same 120 Hz loop. Only the golfer who is up can hit: swings from any other phone are ignored.
 */
import { randomBytes } from "node:crypto";
import {
  BOT_NAMES,
  CLUBS,
  CLUB_IDS,
  COURSES,
  FLYOVER_TIME,
  HOLEOVER_TIME,
  MAX_GOLFERS,
  MAX_STROKES,
  OVERSWING,
  PUTTING,
  RESULT_TIME,
  SURF,
  WAIT_LIMIT,
  bearing,
  ellDist,
  holeOf,
  mulberry,
  pastCliff,
  scoreWord,
  shapeWord,
  suggestClub,
  surfaceAt,
  totals,
} from "../shared/golf.ts";
import type { BotLevel, Callout, ClubId, CourseId, Golf, Golfer, GolfMode, Hole, P, Shot, Surface } from "../shared/golf.ts";
import { DEFAULT_GEAR, clamp } from "../shared/types.ts";
import type { Gear, Input, Outfit } from "../shared/types.ts";
import { ballDone, launchBall, simulate, stepBall } from "./golfphysics.ts";
import type { Launch } from "./golfphysics.ts";

/** Green speed used to turn a putt's strength (metres on a flat green) into ball speed. */
const GREEN_ROLL = 0.62;
export function newGolf(mode: GolfMode = "course", course: CourseId = "maple", bot: BotLevel = "", bots = 0, cap = MAX_GOLFERS): Golf {
  return {
    game: "golf",
    mode,
    course,
    hole: 0,
    holes: mode === "course" ? 9 : 1,
    phase: "lobby",
    phaseAt: 0,
    time: 0,
    players: [],
    order: [],
    turn: 0,
    cap: clamp(Math.round(cap), 1, MAX_GOLFERS),
    bot,
    bots: bot ? clamp(Math.round(bots) || 1, 1, MAX_GOLFERS - 1) : 0,
    ball: null,
    trail: [],
    aimAt: [],
    shot: null,
    wind: { x: 0, y: 0 },
    pin: { ...holeOf({ mode, course, hole: 0 }).pin },
    message: "Scan the QR to join",
    event: 0,
    paused: false,
    waitSince: 0,
    winners: [],
    seed: randomBytes(4).readUInt32LE(0) | 0,
    shots: 0,
  };
}
export function golfer(id: string, name: string, hand: "left" | "right" = "right"): Golfer {
  return {
    id,
    name,
    hand,
    outfit: "classic",
    gear: { ...DEFAULT_GEAR },
    bot: "",
    botFor: false,
    connected: true,
    lastSeen: Date.now(),
    ready: false,
    sensors: false,
    calibrated: false,
    display: "",
    x: 0,
    y: 0,
    lie: "tee",
    strokes: 0,
    holed: false,
    picked: false,
    from: { x: 0, y: 0 },
    card: [],
    aim: 0,
    club: "driver",
    shots: 0,
    lagMs: 0,
  };
}
export const humans = (g: Golf) => g.players.filter((p) => !p.bot);
const say = (g: Golf, msg: string) => {
  g.message = msg;
  g.event++;
};
/** Seeded random number in [0, 1) from the room's seed (the same swing gives the same shot). */
export function rng(g: Golf) {
  g.seed = (g.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(g.seed ^ (g.seed >>> 15), 1 | g.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
/** Is this golfer's phone live right now? */
export const live = (p: Golfer, now = Date.now()) => !!p.bot || (p.connected && now - p.lastSeen < 2500 && p.sensors && p.calibrated);
export const hole = (g: Golf): Hole => holeOf(g);
export const parOf = (g: Golf) => (g.mode === "course" ? (COURSES.find((c) => c.id === g.course) ?? COURSES[0]).holes.map((h) => h.par) : []);
export const distToPin = (g: Golf, p: { x: number; y: number }) => Math.hypot(p.x - g.pin.x, p.y - g.pin.y);
export const current = (g: Golf): Golfer | undefined =>
  g.phase === "aim" || g.phase === "flight" || g.phase === "result" ? g.players[g.turn] : undefined;

export function addGolfer(g: Golf, id: string, name: string, hand: "left" | "right", outfit: Outfit, gear: Gear, display = "") {
  if (humans(g).length >= g.cap) throw Error(g.cap === 1 ? "This is a single-player game" : "All four golfer spots are taken");
  if (g.phase === "over") throw Error("This round is over. Ask the host for a new one.");
  const p = golfer(id, name, hand);
  p.outfit = outfit;
  p.gear = gear;
  p.display = display;
  if (g.phase !== "lobby") {
    // Joining mid-round: start on the next hole (earlier holes stay blank), or play along now in practice.
    if (g.mode === "course") {
      p.holed = true;
      p.picked = true;
      p.card = Array(g.hole + 1).fill(null);
      say(g, `${name} joins from hole ${g.hole + 2 <= g.holes ? g.hole + 2 : g.holes}`);
    } else placeForPractice(g, p);
  }
  // Bots go last.
  const up = g.players[g.turn];
  const firstBot = g.players.findIndex((q) => q.bot);
  if (firstBot >= 0) g.players.splice(firstBot, 0, p);
  else g.players.push(p);
  if (up) g.turn = g.players.indexOf(up);
  if (!g.order.includes(p.id)) g.order.push(p.id);
  return p;
}
export function setOptions(g: Golf, a: Record<string, unknown>) {
  if (g.phase !== "lobby" && g.phase !== "over") throw Error("Change the round before it starts");
  if (a.mode === "course" || a.mode === "range" || a.mode === "putting") {
    g.mode = a.mode;
    g.holes = a.mode === "course" ? 9 : 1;
  }
  if (COURSES.some((c) => c.id === a.course)) g.course = a.course as CourseId;
  if (a.bot === "" || a.bot === "rookie" || a.bot === "club" || a.bot === "pro") g.bot = a.bot;
  if (typeof a.bots === "number" && Number.isFinite(a.bots)) g.bots = clamp(Math.round(a.bots), 0, MAX_GOLFERS - 1);
  if (g.bot && !g.bots) g.bots = 1;
  if (!g.bot) g.bots = 0;
  g.pin = { ...holeOf(g).pin };
  g.event++;
}
/** Host: start the round once every phone that joined is set up. */
export function startGolf(g: Golf, now = Date.now()) {
  if (g.phase !== "lobby" && g.phase !== "over") throw Error("Already playing");
  const h = humans(g);
  if (!h.length) throw Error("Scan the QR with a phone to join first");
  const notReady = h.filter((p) => !p.ready || !live(p, now));
  if (notReady.length) throw Error(`Waiting for ${notReady.map((p) => p.name).join(" & ")} to finish phone setup`);
  g.players = g.players.filter((p) => !p.bot);
  if (g.bot) {
    const n = Math.min(g.bots || 1, MAX_GOLFERS - g.players.length);
    for (let i = 0; i < n; i++) {
      const b = golfer(`bot-${g.bot}-${i}`, BOT_NAMES[g.bot][i % 3], i % 2 ? "left" : "right");
      b.bot = g.bot;
      b.outfit = (["cap", "headband", "astro"] as Outfit[])[i % 3];
      b.ready = true;
      g.players.push(b);
    }
  }
  for (const p of g.players) {
    p.card = [];
    p.shots = 0;
    p.botFor = false;
  }
  g.order = g.players.map((p) => p.id);
  g.winners = [];
  g.hole = 0;
  g.shots = 0;
  g.paused = false;
  g.shot = null;
  startHole(g);
}
/** Host: back to the lobby (change mode or course). */
export function toLobby(g: Golf) {
  g.players = g.players.filter((p) => !p.bot);
  for (const p of g.players) p.ready = p.ready && live(p);
  g.ball = null;
  g.trail = [];
  g.shot = null;
  g.paused = false;
  setPhase(g, "lobby");
  say(g, "Pick a course and press Start");
}
function setPhase(g: Golf, phase: Golf["phase"]) {
  g.phase = phase;
  g.phaseAt = g.time;
  g.event++;
}
/** Wind for a hole: calm to breezy, more at the seaside; none on the putting green. */
function rollWind(g: Golf) {
  if (g.mode === "putting" || g.calm) return { x: 0, y: 0 };
  const max = g.mode === "range" ? 3 : g.course === "gull" ? 7 : 4.5;
  const s = Math.round(rng(g) * max * 10) / 10,
    a = rng(g) * Math.PI * 2;
  return { x: Math.round(Math.sin(a) * s * 10) / 10, y: Math.round(Math.cos(a) * s * 10) / 10 };
}
function startHole(g: Golf) {
  const h = hole(g);
  g.pin = { ...h.pin };
  g.wind = rollWind(g);
  g.ball = null;
  g.trail = [];
  for (const p of g.players) {
    const late = p.card.length > g.hole && g.mode === "course";
    p.x = 0;
    p.y = 0;
    p.from = { x: 0, y: 0 };
    p.lie = "tee";
    p.strokes = 0;
    p.holed = late;
    p.picked = late;
    p.aim = 0;
    if (g.mode === "course") while (p.card.length < g.hole) p.card.push(null);
    if (g.mode === "putting") placeForPractice(g, p);
  }
  // Honour: the best score on the last hole tees off first (ties keep the previous order).
  if (g.mode === "course" && g.hole > 0) {
    const prev = g.hole - 1;
    const pos = new Map(g.order.map((id, i) => [id, i]));
    g.order = g.players
      .map((p) => p.id)
      .sort((a, b) => {
        const pa = g.players.find((p) => p.id === a)!,
          pb = g.players.find((p) => p.id === b)!;
        const sa = pa.card[prev] ?? 99,
          sb = pb.card[prev] ?? 99;
        return sa - sb || (pos.get(a) ?? 9) - (pos.get(b) ?? 9);
      });
  } else {
    for (const p of g.players) if (!g.order.includes(p.id)) g.order.push(p.id);
    g.order = g.order.filter((id) => g.players.some((p) => p.id === id));
  }
  if (g.mode === "course") {
    setPhase(g, "flyover");
    say(g, `Hole ${g.hole + 1} · Par ${h.par} · ${Math.round(Math.hypot(h.pin.x, h.pin.y))} m · ${h.name}`);
  } else nextTurn(g);
}
/** Practice green: a fresh spot 2–12 m from the cup, on the green. */
function placeForPractice(g: Golf, p: Golfer) {
  p.holed = false;
  p.picked = false;
  if (g.mode === "range") {
    p.x = p.y = 0;
    p.lie = "tee";
    return;
  }
  const h = PUTTING;
  for (let i = 0; i < 60; i++) {
    const a = rng(g) * Math.PI * 2,
      d = 2 + rng(g) * 10;
    const x = g.pin.x + Math.sin(a) * d,
      y = g.pin.y + Math.cos(a) * d;
    if (ellDist(h.green, x, y) < 0.92) {
      p.x = Math.round(x * 100) / 100;
      p.y = Math.round(y * 100) / 100;
      p.lie = "green";
      return;
    }
  }
  p.x = g.pin.x;
  p.y = g.pin.y - 4;
  p.lie = "green";
}
function movePracticeCup(g: Golf) {
  const h = PUTTING;
  for (let i = 0; i < 60; i++) {
    const x = h.green.x + (rng(g) * 2 - 1) * h.green.rx * 0.6,
      y = h.green.y + (rng(g) * 2 - 1) * h.green.ry * 0.6;
    if (ellDist(h.green, x, y) < 0.7) {
      g.pin = { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
      return;
    }
  }
}
/** Who plays next: anyone yet to tee off (in honour order), then whoever is furthest from the hole. */
export function pickTurn(g: Golf): number {
  const left = g.players.filter((p) => !p.holed && !p.picked);
  if (!left.length) return -1;
  const rank = (p: Golfer) => g.order.indexOf(p.id);
  const fresh = left.filter((p) => p.strokes === 0).sort((a, b) => rank(a) - rank(b));
  if (fresh.length) return g.players.indexOf(fresh[0]);
  let best = left[0];
  for (const p of left) {
    const d = distToPin(g, p),
      bd = distToPin(g, best);
    if (d > bd + 0.01 || (Math.abs(d - bd) <= 0.01 && rank(p) < rank(best))) best = p;
  }
  return g.players.indexOf(best);
}
function nextTurn(g: Golf) {
  if (g.mode !== "course") {
    // Practice: everyone takes turns in order.
    const n = g.players.length;
    if (!n) return;
    const prevId = g.shot ? g.shot.by : null;
    const at = prevId ? g.order.indexOf(prevId) : -1;
    const id = g.order[(at + 1) % g.order.length] ?? g.players[0].id;
    g.turn = Math.max(0, g.players.findIndex((p) => p.id === id));
  } else {
    const t = pickTurn(g);
    if (t < 0) return endHole(g);
    g.turn = t;
  }
  const p = g.players[g.turn];
  if (g.mode === "range") placeForPractice(g, p);
  p.aim = 0;
  p.club = suggestClub(distToPin(g, p), p.lie, p.lie === "tee");
  g.ball = null;
  g.trail = [];
  g.aimAt = [];
  aimMemo.delete(g);
  g.waitSince = 0;
  setPhase(g, "aim");
  if (g.mode === "course") say(g, `${p.name} · stroke ${p.strokes + 1} · ${Math.round(distToPin(g, p))} m to the pin`);
  else say(g, g.mode === "range" ? `${p.name} is up on the range` : `${p.name} · ${distToPin(g, p).toFixed(1)} m putt`);
}
function endHole(g: Golf) {
  g.ball = null;
  setPhase(g, "holeover");
  const h = hole(g);
  const best = Math.min(...g.players.map((p) => p.card[g.hole] ?? 99));
  const names = g.players.filter((p) => p.card[g.hole] === best).map((p) => p.name);
  say(g, `Hole ${g.hole + 1} done · best: ${names.join(" & ")} with ${best} (par ${h.par})`);
}
function finish(g: Golf) {
  const pars = parOf(g);
  const t = g.players.map((p) => totals(p.card, pars).strokes);
  const top = Math.min(...t);
  g.winners = g.players.filter((_, i) => t[i] === top).map((p) => p.id);
  g.ball = null;
  setPhase(g, "over");
  const names = g.players.filter((p) => g.winners.includes(p.id)).map((p) => p.name);
  say(g, `${names.join(" & ")} ${names.length > 1 ? "tie" : "wins"} with ${top}`);
}

// ——————————————————————————— Shots ———————————————————————————

export type SwingIn = { power: number; path: number; face: number; putt: number; tempo: number };
/** A swing (phone or bot) into a ball launch. Randomness is small: a little more when overswinging. */
export function shotLaunch(g: Golf, p: Golfer, club: ClubId, s: SwingIn, noise = true): Launch {
  const base = bearing(p.x, p.y, g.pin.x, g.pin.y) + p.aim;
  const hand = p.hand === "left" ? -1 : 1;
  const n = () => (noise ? rng(g) * 2 - 1 : 0);
  if (club === "putter") {
    // Putts: the stroke's strength is how far it would roll on a flat green; the face nudges the line.
    const d = clamp(s.putt, 0, 40);
    const lie = p.lie === "green" ? 1 : SURF[p.lie].lie;
    return {
      x: p.x,
      y: p.y,
      heading: base + hand * (s.face * 1.6 + s.path * 0.6) + n() * 0.25,
      speed: Math.sqrt(2 * GREEN_ROLL * d) * lie * (1 + n() * 0.01),
      launch: 0,
      back: 0,
      side: 0,
    };
  }
  const c = CLUBS[club];
  const pw = clamp(s.power, 0, OVERSWING);
  const over = Math.max(0, (pw - 1) / (OVERSWING - 1));
  const eff = Math.min(pw, 1) + 0.3 * Math.max(0, pw - 1);
  const lie = p.lie === "sand" && club === "wedge" ? 0.9 : SURF[p.lie].lie;
  const back = c.spin * (0.6 + 0.4 * Math.min(1, pw)) * (p.lie === "rough" ? 0.55 : p.lie === "sand" ? 0.75 : 1);
  return {
    x: p.x,
    y: p.y,
    // Start line from the swing path (and a little from the face); sidespin from face vs path.
    heading: base + hand * (s.path * 4 + s.face * 1.5) + n() * (0.4 + over * 2.5),
    speed: c.speed * Math.pow(eff, 0.7) * lie * (1 + n() * (0.01 + over * 0.03)),
    launch: c.launch + (p.lie === "rough" ? 2 : 0) + (p.lie === "sand" && club === "wedge" ? 6 : 0),
    back,
    side: hand * (s.face * 160 - s.path * 85) + n() * (6 + over * 40),
  };
}
type Pending = { shot: Shot; start: P; heading: number; top: number; lastTrail: number };
const pending = new WeakMap<Golf, Pending>();
export function strike(g: Golf, p: Golfer, club: ClubId, s: SwingIn) {
  if (g.phase !== "aim" || g.players[g.turn] !== p || g.paused) return false;
  if (g.mode === "course" && (p.holed || p.picked)) return false;
  const h = hole(g);
  const l = shotLaunch(g, p, club, s);
  p.club = club;
  p.from = { x: p.x, y: p.y };
  p.strokes++;
  p.shots++;
  g.shots++;
  g.ball = launchBall(h, l);
  g.trail = [r2(l.x), r2(l.y), r2(g.ball.h)];
  g.aimAt = [];
  const putt = club === "putter";
  const shot: Shot = {
    by: p.id,
    name: p.name,
    club,
    power: putt ? Math.round(s.putt * 10) / 10 : Math.round(clamp(s.power, 0, OVERSWING) * 100) / 100,
    putt,
    overswing: !putt && s.power > 1.02,
    carry: 0,
    total: 0,
    curve: 0,
    shape: "",
    height: 0,
    left: 0,
    surface: p.lie,
    callout: "",
    extra: "",
    penalty: 0,
    at: g.event + 1,
    stroke: p.strokes,
    hole: g.hole,
  };
  g.shot = shot;
  pending.set(g, { shot, start: { x: l.x, y: l.y }, heading: l.heading, top: 0, lastTrail: 0 });
  setPhase(g, "flight");
  g.message = `${p.name} · ${CLUBS[club].name}${putt ? ` · ${shot.power} m putt` : ` · ${Math.round(shot.power * 100)}%`}`;
  return true;
}
const r2 = (v: number) => Math.round(v * 100) / 100;
/** Where to drop after water: back from where it went in, on the line from the pin, on dry ground. */
export function waterDrop(h: Hole, pin: P, at: P, from: P): P {
  let dx = at.x - pin.x,
    dy = at.y - pin.y;
  const l = Math.hypot(dx, dy) || 1;
  dx /= l;
  dy /= l;
  for (let k = 1; k < 120; k++) {
    const x = at.x + dx * k,
      y = at.y + dy * k;
    const s = surfaceAt(h, x, y);
    if (s === "water" || s === "ob" || pastCliff(h, x, y) > -3) continue;
    // Two more metres clear of the hazard.
    const x2 = x + dx * 2,
      y2 = y + dy * 2;
    const s2 = surfaceAt(h, x2, y2);
    if (s2 !== "water" && s2 !== "ob") return { x: r2(x2), y: r2(y2) };
  }
  // Toward the spot it was hit from instead (e.g. a cliff on the far side).
  for (let k = 1; k < 200; k++) {
    const t = k / 200;
    const x = at.x + (from.x - at.x) * t,
      y = at.y + (from.y - at.y) * t;
    const s = surfaceAt(h, x, y);
    if (s !== "water" && s !== "ob" && pastCliff(h, x, y) < -3) return { x: r2(x), y: r2(y) };
  }
  return { ...from };
}
function resolve(g: Golf, p: Golfer) {
  const pd = pending.get(g)!;
  const b = g.ball!;
  const h = hole(g);
  const shot = pd.shot;
  const s = pd.start;
  const r = (pd.heading * Math.PI) / 180;
  const fx = Math.sin(r),
    fy = Math.cos(r);
  const ex = b.x - s.x,
    ey = b.y - s.y;
  shot.total = Math.round(Math.hypot(ex, ey) * 10) / 10;
  shot.carry = b.land ? Math.round(Math.hypot(b.land.x - s.x, b.land.y - s.y) * 10) / 10 : shot.total;
  if (shot.putt) shot.carry = 0;
  shot.curve = Math.round((ex * fy - ey * fx) * 10) / 10;
  shot.shape = shot.putt ? "" : shapeWord(shot.curve, shot.total, p.hand);
  shot.height = Math.round(pd.top * 10) / 10;
  const wasOnGreen = p.lie === "green";
  let callout: Callout = "";
  let extra = "";
  if (b.phase === "holed") {
    p.holed = true;
    p.x = g.pin.x;
    p.y = g.pin.y;
    p.lie = "green";
  } else if (b.phase === "water") {
    const at = b.land && surfaceAt(h, b.land.x, b.land.y) === "water" ? b.land : { x: b.x, y: b.y };
    const drop = waterDrop(h, g.pin, at, p.from);
    p.x = drop.x;
    p.y = drop.y;
    p.lie = surfaceAt(h, p.x, p.y);
    p.strokes++;
    shot.penalty = 1;
    callout = "SPLASH";
    extra = "+1 stroke · drop";
  } else if (b.phase === "ob") {
    // Stroke and distance: play again from where it was hit.
    p.x = p.from.x;
    p.y = p.from.y;
    p.lie = surfaceAt(h, p.x, p.y);
    if (g.mode === "course" && p.x === 0 && p.y === 0) p.lie = "tee";
    p.strokes++;
    shot.penalty = 1;
    callout = "OUT OF BOUNDS";
    extra = "+1 stroke · play again";
  } else {
    p.x = r2(b.x);
    p.y = r2(b.y);
    p.lie = surfaceAt(h, p.x, p.y);
    if (g.mode === "course" && Math.hypot(p.x, p.y) < 1 && p.lie === "tee") p.lie = "tee";
  }
  shot.surface = b.phase === "water" ? "water" : b.phase === "ob" ? "ob" : p.lie;
  shot.left = b.phase === "holed" ? 0 : Math.round(distToPin(g, p) * 10) / 10;
  if (g.mode === "course") {
    const par = h.par;
    if (p.holed) {
      p.card[g.hole] = p.strokes;
      callout = scoreWord(p.strokes, par);
      extra = p.strokes === 1 ? "" : `${p.strokes} strokes`;
    } else if (p.strokes >= MAX_STROKES) {
      p.picked = true;
      p.card[g.hole] = MAX_STROKES;
      callout = "PICKED UP";
      extra = `${MAX_STROKES} strokes`;
    }
  } else if (b.phase === "holed") callout = "IN THE HOLE";
  if (!callout) {
    if (b.bounces >= 100 && !p.holed) callout = "LIP OUT";
    else if (b.tree) callout = "TREE";
    else if (p.lie === "green" && !wasOnGreen) callout = "ON THE GREEN";
    else if (p.lie === "sand") callout = "BUNKER";
    else if (shot.putt && shot.left < 0.6) callout = "CLOSE";
    else if (!shot.putt && p.lie === "fairway" && shot.total >= 190) callout = "GREAT SHOT";
    else if (!shot.putt && p.lie === "fairway" && shot.total >= 120) callout = "NICE SHOT";
  }
  shot.callout = callout;
  shot.extra = extra;
  shot.at = g.event + 1;
  setPhase(g, "result");
  g.message =
    callout === "SPLASH"
      ? `Splash! ${p.name} drops · +1 stroke`
      : callout === "OUT OF BOUNDS"
        ? `Out of bounds · ${p.name} plays again · +1 stroke`
        : p.holed && g.mode === "course"
          ? `${p.name}: ${callout === "HOLE IN ONE" ? "HOLE IN ONE!" : callout} (${p.strokes})`
          : `${p.name}: ${shot.putt ? "" : `carry ${Math.round(shot.carry)} m · `}${Math.round(shot.total)} m · ${SURF[p.lie].name}`;
  // Practice: the next ball goes back to the tee, or to a new spot on the putting green.
  if (g.mode === "putting") {
    if (b.phase === "holed") {
      movePracticeCup(g);
      for (const q of g.players) placeForPractice(g, q);
    } else placeForPractice(g, p);
  }
}

// ——————————————————————————— Bots ———————————————————————————

/** Full-swing distance (total) on flat ground for each club, by power: cached once. */
const reachTable = new Map<ClubId, number[]>();
const POWERS = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
function reach(club: ClubId) {
  let t = reachTable.get(club);
  if (!t) {
    const flat: Hole = { ...PUTTING, fairway: [[0, -50, 200], [0, 600, 200]], green: { ...PUTTING.green, x: 0, y: 2000 }, bunkers: [], water: [], trees: [], bounds: { x0: -999, x1: 999, y0: -999, y1: 2999 }, sea: undefined };
    const g = newGolf("range");
    const p = golfer("t", "t");
    p.lie = "fairway";
    g.pin = { x: 0, y: 2000 };
    t = POWERS.map((pw) => simulate(flat, shotLaunch(g, p, club, { power: pw, path: 0, face: 0, putt: 0, tempo: 1 }, false), g.pin).total);
    reachTable.set(club, t);
  }
  return t;
}
/** Power that sends a club about `d` metres (interpolated from the table). */
export function powerFor(club: ClubId, d: number) {
  const t = reach(club);
  if (d <= t[0]) return POWERS[0] * (d / t[0]);
  for (let i = 1; i < t.length; i++) if (d <= t[i]) return POWERS[i - 1] + ((POWERS[i] - POWERS[i - 1]) * (d - t[i - 1])) / (t[i] - t[i - 1]);
  return 1;
}
const BOT_SKILL: Record<Exclude<BotLevel, "">, { power: number; dir: number; curve: number; putt: number; read: number }> = {
  rookie: { power: 0.17, dir: 1, curve: 0.75, putt: 0.32, read: 0.3 },
  club: { power: 0.09, dir: 0.5, curve: 0.42, putt: 0.16, read: 0.6 },
  pro: { power: 0.04, dir: 0.18, curve: 0.16, putt: 0.07, read: 0.9 },
};
/** A target on the fairway about `d` metres away and closer to the pin (tee shots on long holes). */
function fairwayTarget(h: Hole, from: P, pin: P, d: number): P | null {
  let best: P | null = null,
    err = Infinity;
  const pinD = Math.hypot(pin.x - from.x, pin.y - from.y);
  const f = h.fairway;
  for (let i = 0; i + 1 < f.length; i++)
    for (let t = 0; t <= 1; t += 0.02) {
      const x = f[i][0] + (f[i + 1][0] - f[i][0]) * t,
        y = f[i][1] + (f[i + 1][1] - f[i][1]) * t;
      const dd = Math.hypot(x - from.x, y - from.y);
      if (Math.hypot(pin.x - x, pin.y - y) >= pinD) continue;
      const e = Math.abs(dd - d);
      if (e < err) {
        err = e;
        best = { x, y };
      }
    }
  return best;
}
export type Plan = { club: ClubId; aim: number; power: number; putt: number };
/**
 * The ideal shot for a golfer (no misses): putts read the slope by trying lines and strengths;
 * full shots pick a club and a target (the pin, or a spot on the fairway), then power for the
 * distance, corrected once for wind and slope, laying up short of water or out of bounds.
 */
export function plan(g: Golf, p: Golfer): Plan {
  const h = hole(g);
  const D = distToPin(g, p);
  const aim0 = p.aim;
  if (p.lie === "green" || (D < 14 && p.lie === "fairway")) {
    let best = { aim: 0, d: D + 0.4, miss: Infinity };
    const holes = new Set<string>();
    const tryPutt = (aim: number, k: number) => {
      p.aim = aim;
      const d = (D + 0.35) * k;
      const r = simulate(h, shotLaunch(g, p, "putter", { power: 0, path: 0, face: 0, putt: d, tempo: 1 }, false), g.pin, g.wind, 1 / 60);
      const miss = r.ball.phase === "holed" ? 0 : Math.hypot(r.ball.x - g.pin.x, r.ball.y - g.pin.y);
      if (!miss) holes.add(aim.toFixed(2) + "," + k);
      if (miss < best.miss) best = { aim, d, miss };
    };
    for (let aim = -9; aim <= 9; aim += 1.5) tryPutt(aim, 1.1);
    const a0 = best.aim;
    const KS = [1, 1.1, 1.22];
    for (let aim = a0 - 1.5; aim <= a0 + 1.5 + 1e-9; aim += 0.25) for (const k of KS) tryPutt(aim, k);
    // Of the lines and strengths that drop, take the one with the most margin: the one whose
    // neighbours (a little left/right, softer/firmer) drop too, not one that only just catches the edge.
    let top = -1;
    for (const key of holes) {
      const [aim, k] = key.split(",").map(Number);
      const ki = KS.indexOf(k);
      let n = 0;
      for (const da of [-0.5, -0.25, 0.25, 0.5]) if (holes.has((aim + da).toFixed(2) + "," + k)) n++;
      for (const dk of [-1, 1]) if (KS[ki + dk] !== undefined && holes.has(aim.toFixed(2) + "," + KS[ki + dk])) n++;
      if (n > top) {
        top = n;
        best = { aim, d: (D + 0.35) * k, miss: 0 };
      }
    }
    p.aim = aim0;
    return { club: "putter", aim: best.aim, power: 0, putt: Math.round(best.d * 100) / 100 };
  }
  let club = suggestClub(D, p.lie, p.lie === "tee");
  let target: P = g.pin;
  if (D > CLUBS[club].full * SURF[p.lie].lie * 1.05) {
    const t = fairwayTarget(h, p, g.pin, CLUBS[club].full * SURF[p.lie].lie * 0.95);
    if (t) target = t;
  }
  const want = Math.hypot(target.x - p.x, target.y - p.y);
  let aim = bearing(p.x, p.y, target.x, target.y) - bearing(p.x, p.y, g.pin.x, g.pin.y);
  p.aim = aim;
  let power = powerFor(club, want / SURF[p.lie].lie);
  // One correction for wind and slope, then lay up short of trouble.
  const test = (pw: number) => simulate(h, shotLaunch(g, p, club, { power: pw, path: 0, face: 0, putt: 0, tempo: 1 }, false), g.pin, g.wind, 1 / 60);
  let r = test(power);
  const along = (r.ball.x - p.x) * Math.sin((bearing(p.x, p.y, target.x, target.y) * Math.PI) / 180) + (r.ball.y - p.y) * Math.cos((bearing(p.x, p.y, target.x, target.y) * Math.PI) / 180);
  if (along > 5) power = clamp(power * Math.pow(want / along, 0.8), 0.1, 1);
  r = test(power);
  for (let i = 0; i < 3 && (r.ball.phase === "water" || r.ball.phase === "ob"); i++) {
    power *= 0.82;
    if (power < 0.35 && club !== "wedge") {
      club = club === "driver" ? "wood" : club === "wood" ? "iron" : "wedge";
      power = 0.9;
    }
    r = test(power);
  }
  // Wind drift: aim off a little into the crosswind (better bots read it better).
  const lat = (r.ball.x - target.x) * Math.cos((bearing(p.x, p.y, target.x, target.y) * Math.PI) / 180) - (r.ball.y - target.y) * Math.sin((bearing(p.x, p.y, target.x, target.y) * Math.PI) / 180);
  if (want > 20) aim -= ((lat / want) * 180) / Math.PI;
  p.aim = aim0;
  return { club, aim, power: clamp(power, 0.1, 1), putt: 0 };
}
/** A bot's shot: the plan, read and played as well as its level allows. */
export function botShot(g: Golf, p: Golfer) {
  const lvl = BOT_SKILL[(p.bot || "club") as Exclude<BotLevel, "">];
  const n = () => rng(g) * 2 - 1;
  const pl = plan(g, p);
  const straight = bearing(p.x, p.y, g.pin.x, g.pin.y);
  void straight;
  if (pl.club === "putter") {
    p.aim = pl.aim * lvl.read + n() * (1 - lvl.read) * 3;
    return strike(g, p, "putter", { power: 0, path: 0, face: n() * lvl.putt, putt: pl.putt * (1 + n() * lvl.putt), tempo: 1 });
  }
  // Better bots also read the wind's drift (the plan's correction).
  const raw = pl.aim;
  p.aim = raw + n() * lvl.dir * 6;
  return strike(g, p, pl.club, { power: clamp(pl.power * (1 + n() * lvl.power), 0.1, 1.08), path: n() * lvl.curve, face: n() * lvl.curve, putt: 0, tempo: 1 });
}

// ——————————————————————————— The loop ———————————————————————————

const aimMemo = new WeakMap<Golf, { key: string; at: number }>();
/** Predicted landing spot for the golfer who is up: a normal full swing, straight, with the wind. */
function updateAim(g: Golf, p: Golfer) {
  if (p.bot || p.botFor || p.club === "putter") {
    if (g.aimAt.length) g.aimAt = [];
    return;
  }
  const key = `${p.club},${p.aim.toFixed(1)},${p.x},${p.y}`;
  const m = aimMemo.get(g);
  if (m && (m.key === key || g.time - m.at < 0.25)) return;
  aimMemo.set(g, { key, at: g.time });
  const l = shotLaunch(g, p, p.club, { power: 1, path: 0, face: 0, putt: 0, tempo: 1 }, false);
  const b = launchBall(hole(g), l);
  for (let i = 0; i < 40 * 60 && b.phase === "air"; i++) stepBall(b, hole(g), g.pin, g.wind, 1 / 60);
  const at = b.land ?? { x: b.x, y: b.y };
  g.aimAt = [r2(at.x), r2(at.y)];
}
/** Fixed-step update (120 Hz). */
export function stepGolf(g: Golf, dt = 1 / 120, now = Date.now()) {
  if (g.paused || g.phase === "lobby" || g.phase === "over") return;
  g.time += dt;
  const age = g.time - g.phaseAt;
  if (g.phase === "flyover") {
    if (age > FLYOVER_TIME) nextTurn(g);
    return;
  }
  if (g.phase === "holeover") {
    if (age > HOLEOVER_TIME) {
      if (g.hole + 1 >= g.holes) return finish(g);
      g.hole++;
      startHole(g);
    }
    return;
  }
  const p = g.players[g.turn];
  if (!p) return;
  if (g.phase === "aim") {
    if (p.bot || p.botFor) {
      if (age > 1.6) botShot(g, p);
      return;
    }
    updateAim(g, p);
    if (!live(p, now)) {
      if (!g.waitSince) g.waitSince = now;
      const waited = (now - g.waitSince) / 1000;
      const msg =
        waited >= WAIT_LIMIT
          ? `${p.name}'s phone is still away · Host: let a bot play this hole`
          : `Waiting for ${p.name}'s phone… ${Math.ceil(WAIT_LIMIT - waited)} s`;
      if (g.message !== msg) say(g, msg);
    } else if (g.waitSince) {
      g.waitSince = 0;
      say(g, `${p.name} is back · your shot`);
    }
    return;
  }
  if (g.phase === "flight" && g.ball) {
    const pd = pending.get(g);
    stepBall(g.ball, hole(g), g.pin, g.wind, dt);
    if (pd) {
      pd.top = Math.max(pd.top, g.ball.h - (g.trail[2] ?? 0));
      if (g.ball.t - pd.lastTrail >= 0.1 || ballDone(g.ball)) {
        pd.lastTrail = g.ball.t;
        if (g.trail.length < 900) g.trail.push(r2(g.ball.x), r2(g.ball.y), r2(g.ball.h));
      }
    }
    if (ballDone(g.ball)) resolve(g, p);
    return;
  }
  if (g.phase === "result" && age > (g.shot && (g.shot.callout === "HOLE IN ONE" || p.holed) ? RESULT_TIME + 0.8 : RESULT_TIME)) {
    if (p.botFor && (p.holed || p.picked)) p.botFor = false;
    nextTurn(g);
  }
}
/** Host: a bot plays the rest of this hole for the missing golfer (their score keeps counting). */
export function botForTurn(g: Golf) {
  const p = g.players[g.turn];
  if (g.phase !== "aim" || !p || p.bot) throw Error("Nobody is waiting to play");
  p.botFor = true;
  g.phaseAt = g.time;
  say(g, `A bot plays this hole for ${p.name}`);
}
/** Extra phone fields for golf: aim, club, the shot number they refer to, and the swing. */
export function golfFieldsOk(a: Record<string, unknown>) {
  const num = (k: string, lo: number, hi: number) => typeof a[k] === "number" && Number.isFinite(a[k]) && (a[k] as number) >= lo && (a[k] as number) <= hi;
  if (!num("aim", -90, 90)) return false;
  if (!Number.isInteger(a.club) || (a.club as number) < 0 || (a.club as number) > 4) return false;
  if (!Number.isSafeInteger(a.ck) || (a.ck as number) < 0) return false;
  if (a.swing === true) {
    if (!num("gp", 0, 1.5) || !num("gpath", -1, 1) || !num("gface", -1, 1) || !num("gputt", 0, 40) || !num("gtempo", 0, 10)) return false;
    if (a.pt !== undefined && !num("pt", 0, 1e15)) return false;
  }
  return true;
}
/** Apply one validated phone packet. Returns whether a shot was struck. */
export function golfInput(g: Golf, p: Golfer, a: Input & Record<string, any>, fresh: boolean, now = Date.now()) {
  p.lastSeen = now;
  if (!p.connected) g.event++;
  p.connected = true;
  p.sensors = a.sensors;
  p.calibrated = a.calibrated;
  const up = g.phase === "aim" && g.players[g.turn] === p && !p.botFor && !g.paused;
  // Aim and club only count for the golfer who is up, and only for the shot the phone is looking at.
  if (up && a.ck === g.shots) {
    const club = CLUB_IDS[a.club] ?? p.club;
    p.club = club;
    p.aim = clamp(a.aim, club === "putter" ? -30 : -75, club === "putter" ? 30 : 75);
  }
  if (!(a.swing && fresh && a.sensors && a.calibrated)) return false;
  // Only the golfer who is up is armed: every other phone's swing is ignored here.
  if (!up || a.ck !== g.shots) return false;
  if (typeof a.pt === "number") {
    const lag = clamp(now - a.pt, 0, 2000);
    p.lagMs = Math.round(p.lagMs ? p.lagMs * 0.8 + lag * 0.2 : lag);
  }
  return strike(g, p, CLUB_IDS[a.club] ?? p.club, { power: a.gp, path: a.gpath, face: a.gface, putt: a.gputt, tempo: a.gtempo });
}
/** Phone went to the background (locked, switched apps). */
export function golfBackground(g: Golf, p: Golfer) {
  p.connected = false;
  g.event++;
}
/** Housekeeping: phones silent for 2.5 s are away. */
export function golfAway(g: Golf, now = Date.now()) {
  for (const p of g.players)
    if (!p.bot && p.connected && now - p.lastSeen > 2500) {
      p.connected = false;
      g.event++;
    }
}
export { MAX_GOLFERS };
export type { Surface };

/**
 * Sportle Home Run Derby on the server: the round and pitch states, the pitch sequence, judging
 * each swing against the pitch's real progress, the batted ball's flight and its resolution,
 * scoring, streaks, pass-and-play turns, phones dropping and coming back, and the personal best.
 * Runs on the shared 120 Hz loop. Phones (and the TV's Space / Swing button) only send swings;
 * the server decides whether one counts and records at most one per pitch.
 */
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  CATCHER_Y,
  MAX_BATTERS,
  SCORING,
  TUNING,
  awardsFor,
  flightAt,
  flightEnd,
  flightTime,
  fly,
  forgivingFor,
  launchFor,
  pitchAt,
  pitchList,
  pointsOf,
  practicePitch,
  rank,
  resultWords,
  timingK,
  timingWord,
} from "../shared/derby.ts";
import type { Batter, Derby, DerbyMode, DerbyPhase, DerbyPhone, Hand, Outcome, Pitch, Play } from "../shared/derby.ts";
import type { Input } from "../shared/types.ts";

export function batter(id: string, name: string, hand: Hand = "right"): Batter {
  return { id, name, hand, score: 0, hrs: 0, longest: 0, streak: 0, bestStreak: 0, log: [] };
}
export function newDerby(mode: DerbyMode = "solo", names: string[] = [], seed = randomBytes(4).readUInt32LE(0) | 0): Derby {
  const list = mode === "pass" ? names.slice(0, MAX_BATTERS) : names.slice(0, 1);
  while (list.length < (mode === "pass" ? 2 : 1)) list.push(mode === "pass" ? `Player ${list.length + 1}` : "Player");
  return {
    game: "derby",
    mode,
    phase: "lobby",
    phaseAt: 0,
    time: 0,
    paused: false,
    batters: list.map((n, i) => batter("b" + i, n)),
    turn: 0,
    pitchNo: 0,
    practiceLeft: TUNING.practice,
    seed,
    pitches: pitchList(seed),
    pitch: null,
    pitchSeq: 0,
    play: null,
    ball: null,
    activeTarget: 1,
    phones: [],
    usedPhone: false,
    fallback: false,
    waiting: false,
    message: "Pair a phone or press Start to play with the keyboard",
    event: 0,
    best: null,
    signedIn: false,
    newBest: false,
    ranking: [],
  };
}
const say = (d: Derby, m: string) => {
  d.message = m;
  d.event++;
};
const setPhase = (d: Derby, p: DerbyPhase) => {
  d.phase = p;
  d.phaseAt = d.time;
  d.event++;
};
export const up = (d: Derby) => d.batters[d.turn];
export const phoneLive = (p: DerbyPhone, now = Date.now()) => p.connected && now - p.lastSeen < TUNING.awayMs && p.ready;
export const anyPhoneLive = (d: Derby, now = Date.now()) => d.phones.some((p) => phoneLive(p, now));

// ——— Lobby and round ———
export function addPhone(d: Derby, id: string, name: string, hand: Hand) {
  if (d.phones.length >= 8) throw Error("Too many phones in this room");
  const p: DerbyPhone = { id, name, hand, connected: true, lastSeen: Date.now(), sensors: false, calibrated: false, ready: false, lagMs: 0 };
  d.phones.push(p);
  // Solo: the batter takes the first phone's name and hand (in the lobby).
  if (d.mode === "solo" && d.phase === "lobby" && d.phones.length === 1) {
    d.batters[0].name = name;
    d.batters[0].hand = hand;
  }
  say(d, `${name}'s phone joined`);
  return p;
}
export function setOptions(d: Derby, a: Record<string, unknown>) {
  if (d.phase !== "lobby" && d.phase !== "over") throw Error("Change the derby between rounds");
  if (a.mode === "solo" || a.mode === "pass") {
    d.mode = a.mode;
    if (d.mode === "solo") d.batters = d.batters.slice(0, 1);
    else while (d.batters.length < 2) d.batters.push(batter("b" + d.batters.length, `Player ${d.batters.length + 1}`));
  }
  if (Array.isArray(a.names) && d.mode === "pass") {
    const names = a.names.filter((n): n is string => typeof n === "string").map((n) => n.trim().slice(0, 16)).slice(0, MAX_BATTERS);
    if (names.length >= 2) d.batters = names.map((n, i) => ({ ...(d.batters[i] ?? batter("b" + i, n)), id: "b" + i, name: n || `Player ${i + 1}` }));
  }
  d.event++;
}
/** A batter's hand: between pitches only (the TV, or the phone for whoever is up). */
export function setHand(d: Derby, id: string | null, hand: Hand) {
  if (d.phase === "windup" || d.phase === "pitch" || d.phase === "inplay") throw Error("Change hands between pitches");
  const b = id ? d.batters.find((x) => x.id === id) : up(d);
  if (!b) throw Error("No such batter");
  b.hand = hand;
  d.event++;
}
export function startDerby(d: Derby, now = Date.now(), seed = randomBytes(4).readUInt32LE(0) | 0) {
  if (d.phase !== "lobby" && d.phase !== "over") throw Error("Already playing");
  for (const b of d.batters) Object.assign(b, batter(b.id, b.name, b.hand));
  d.seed = seed;
  d.pitches = pitchList(d.seed);
  d.turn = 0;
  d.pitchNo = 0;
  d.practiceLeft = TUNING.practice;
  d.play = null;
  d.pitch = null;
  d.ball = null;
  d.paused = false;
  d.newBest = false;
  d.ranking = [];
  d.fallback = !anyPhoneLive(d, now);
  d.usedPhone = !d.fallback;
  nextPitch(d, true);
}
/** Back to the menu (also cancels a pitch in the air). */
export function toLobby(d: Derby) {
  d.play = null;
  d.pitch = null;
  d.ball = null;
  d.paused = false;
  d.waiting = false;
  setPhase(d, "lobby");
  say(d, "Pick a mode and press Start");
}
export function skipPractice(d: Derby) {
  if (!d.practiceLeft || d.phase === "lobby" || d.phase === "over") return;
  // A practice pitch in the air is dropped; practice never scores.
  d.practiceLeft = 0;
  d.play = null;
  d.pitch = null;
  d.ball = null;
  nextPitch(d, true);
  say(d, "Practice skipped · here come the real pitches");
}
/** Player pressed Next during a result (once it is known). */
export function advance(d: Derby) {
  if (d.phase !== "result" || d.time - d.phaseAt < TUNING.skipAfter) return false;
  afterResult(d);
  return true;
}
/** The pitch the batter who is up faces next (practice first). */
const currentPitch = (d: Derby): Pitch => (d.practiceLeft > 0 ? practicePitch(TUNING.practice - d.practiceLeft) : d.pitches[d.pitchNo]);
function nextPitch(d: Derby, fresh = false) {
  d.play = null;
  d.ball = null;
  d.pitch = null;
  d.activeTarget = currentPitch(d).target;
  setPhase(d, "ready");
  if (fresh || d.pitchNo === 0) {
    const b = up(d);
    say(d, d.practiceLeft > 0 ? `Practice · ${d.practiceLeft} slower pitch${d.practiceLeft > 1 ? "es" : ""} · they don't count` : d.mode === "pass" && d.batters.length > 1 ? `${b.name} is up${d.turn ? " · hand them the phone" : ""}` : "Here come the real pitches");
  }
}
function release(d: Derby, now: number) {
  const p = currentPitch(d);
  const dur = flightTime(p.mph);
  d.pitch = { ...p, id: ++d.pitchSeq, practice: d.practiceLeft > 0, releaseAt: d.time, contactAt: d.time + dur, contactMs: now + dur * 1000, dur };
  setPhase(d, "pitch");
}

// ——— Swings ———
export type SwingIn = { t: number; power: number; pk: number; src: Play["src"] };
/**
 * One swing from the phone or the TV. Counts only for the pitch it names, only once per pitch,
 * only after the release; its time is its own timestamp (server clock) trusted up to `lagMaxMs`.
 */
export function swing(d: Derby, s: SwingIn, now = Date.now()) {
  const p = d.pitch;
  if (d.paused || !p || d.phase !== "pitch" || s.pk !== p.id || d.play) return false;
  // Judge the swing by its own (server-clock) timestamp against the pitch's contact time, so a
  // late packet or an uneven server tick never changes the result. A timestamp from the future
  // counts as now; one older than lagMaxMs counts as lagMaxMs ago.
  const t = Math.max(now - TUNING.lagMaxMs, Math.min(now, s.t));
  if (t < p.contactMs - p.dur * 1000) return false;
  const forgiving = forgivingFor(d, p.practice);
  const errMs = t - p.contactMs;
  const k = timingK(errMs, forgiving);
  const b = up(d);
  const power = Math.max(0, Math.min(1, s.power));
  const base: Omit<Play, "outcome" | "words" | "flight" | "knownAt" | "distance" | "target"> = {
    pitchId: p.id,
    practice: p.practice,
    batter: b.id,
    timing: timingWord(k, forgiving),
    errMs: Math.round(errMs),
    k: +k.toFixed(3),
    power: +power.toFixed(2),
    src: s.src,
    at: d.time,
    awards: [],
    points: 0,
    scored: false,
  };
  if (Math.abs(k) > 1) {
    // Swing and miss: the ball carries on to the catcher, then the result shows.
    d.play = { ...base, outcome: "miss", words: resultWords("miss", k, null, b.hand, forgiving), flight: null, knownAt: Math.max(d.time, p.contactAt + 0.12), distance: 0, target: false };
    d.event++;
    return true;
  }
  const f = contact(d, k, power, forgiving);
  d.play = { ...base, outcome: f.outcome, words: resultWords(f.outcome, k, f, b.hand, forgiving), flight: f, knownAt: d.time + f.knownAt / TUNING.flightSpeed, distance: f.distance, target: f.target };
  setPhase(d, "inplay");
  return true;
}
/** The ball off the bat for timing k on the current pitch (deterministic: seed, pitch and k). */
function contact(d: Derby, k: number, power: number, forgiving: boolean) {
  const p = d.pitch!;
  const l = launchFor(k, power, up(d).hand, p, d.seed ^ (p.id * 7919) ^ (d.practiceLeft > 0 ? 0 : d.pitchNo * 104729), forgiving);
  return fly(l, d.activeTarget);
}
/**
 * Shot planner for tests and demos: the timing (ms from contact, - = early) that gives the wanted
 * result on the current pitch with the given swing power, or null if no timing does. Uses the
 * same contact math as a real swing. "target" = a home run through the glowing target.
 */
export function planSwing(d: Derby, want: Outcome | "target", power = TUNING.fallbackPower): number | null {
  const p = d.pitch;
  if (!p) return null;
  const forgiving = forgivingFor(d, p.practice);
  const order: number[] = [];
  for (let e = 0; e <= 400; e += 2) order.push(e, -e);
  for (const errMs of order) {
    const k = timingK(errMs, forgiving);
    if (Math.abs(k) > 1) {
      if (want === "miss") return errMs;
      continue;
    }
    if (want === "miss") continue;
    const f = contact(d, k, power, forgiving);
    if (want === "target" ? f.target : f.outcome === want && !f.target) return errMs;
  }
  return null;
}
/** Pause or resume; a pitch in the air keeps its wall-clock contact time in step with the pause. */
export function pauseDerby(d: Derby, paused: boolean, now = Date.now()) {
  if (d.phase === "lobby" || d.phase === "over" || d.paused === paused) return;
  d.paused = paused;
  if (paused) d.pausedMs = now;
  else if (d.pitch && d.pausedMs) d.pitch.contactMs += now - d.pausedMs;
}
/** Score a resolved pitch once (practice never scores). */
function score(d: Derby) {
  const pl = d.play;
  if (!pl || pl.scored) return;
  pl.scored = true;
  pl.awards = awardsFor(pl.outcome, pl.distance, pl.target);
  pl.points = pointsOf(pl.awards);
  if (pl.practice) return;
  const b = d.batters.find((x) => x.id === pl.batter) ?? up(d);
  b.score += pl.points;
  if (pl.outcome === "hr") {
    b.hrs++;
    b.streak++;
    b.bestStreak = Math.max(b.bestStreak, b.streak);
    b.longest = Math.max(b.longest, pl.distance);
  } else b.streak = 0;
  b.log.push(pl.outcome === "hr" ? (pl.target ? "T" : "H") : pl.outcome === "inplay" ? "F" : pl.outcome === "foul" ? "X" : pl.outcome === "miss" ? "M" : "K");
}
function showResult(d: Derby) {
  score(d);
  setPhase(d, "result");
  const pl = d.play!;
  say(d, pl.words + (pl.points ? ` · +${pl.points}` : ""));
}
function afterResult(d: Derby) {
  const pl = d.play;
  if (pl?.practice) d.practiceLeft = Math.max(0, d.practiceLeft - 1);
  else if (pl) d.pitchNo++;
  if (d.pitchNo >= TUNING.pitches) {
    if (d.turn + 1 < d.batters.length) {
      d.turn++;
      d.pitchNo = 0;
      nextPitch(d, true);
      return;
    }
    finish(d);
    return;
  }
  nextPitch(d, d.practiceLeft === 0 && pl?.practice === true);
}
function finish(d: Derby) {
  d.play = null;
  d.pitch = null;
  d.ball = null;
  d.ranking = rank(d.batters);
  setPhase(d, "over");
  if (d.mode === "solo") {
    const b = d.batters[0];
    const r = saveBest(d, b.score);
    d.newBest = r;
  }
  const w = d.batters.find((b) => b.id === d.ranking[0]?.id)!;
  say(d, d.mode === "solo" ? `Final: ${w.score} points · ${w.hrs} home run${w.hrs === 1 ? "" : "s"}` : `${d.ranking.filter((r) => r.place === 1).map((r) => d.batters.find((b) => b.id === r.id)!.name).join(" & ")} win${d.ranking.filter((r) => r.place === 1).length > 1 ? "" : "s"}!`);
}

// ——— The loop ———
export function stepDerby(d: Derby, dt = 1 / 120, now = Date.now()) {
  if (d.paused || d.phase === "lobby" || d.phase === "over") return;
  d.time += dt;
  const age = d.time - d.phaseAt;
  if (d.phase === "ready") {
    // A phone was in use and is away now: wait before the next pitch (the keyboard can take over).
    const wait = d.usedPhone && !d.fallback && !anyPhoneLive(d, now);
    if (wait !== d.waiting) {
      d.waiting = wait;
      say(d, wait ? "Waiting for the phone… or press Space / Swing to keep playing with the keyboard" : "Phone back · next pitch coming");
    }
    if (wait) {
      d.phaseAt = d.time;
      return;
    }
    if (age >= TUNING.readyTime) setPhase(d, "windup");
    return;
  }
  if (d.phase === "windup") {
    if (age >= TUNING.windupTime) release(d, now);
    return;
  }
  const p = d.pitch;
  if (d.phase === "pitch" && p) {
    const k = (d.time - p.releaseAt) / p.dur;
    const end = (CATCHER_Y - 54) / (1.2 - 54);
    d.ball = pitchAt(p, Math.min(k, end));
    if (d.play?.outcome === "miss") {
      if (d.time >= d.play.knownAt && k >= end) showResult(d);
      return;
    }
    // No swing by the latest moment a delayed swing could still be on time: a taken pitch.
    const edge = (TUNING.edgeMs * (forgivingFor(d, p.practice) ? TUNING.forgive : 1) + TUNING.lagMaxMs) / 1000;
    if (d.time > p.contactAt + edge && k >= end) {
      const b = up(d);
      d.play = {
        pitchId: p.id,
        practice: p.practice,
        batter: b.id,
        outcome: "taken",
        words: "Taken pitch",
        timing: "No swing",
        errMs: 0,
        k: 0,
        power: 0,
        src: "none",
        at: d.time,
        knownAt: d.time,
        flight: null,
        awards: [],
        points: 0,
        distance: 0,
        target: false,
        scored: false,
      };
      showResult(d);
    }
    return;
  }
  const pl = d.play;
  if ((d.phase === "inplay" || d.phase === "result") && pl?.flight) {
    const t = Math.min((d.time - pl.at) * TUNING.flightSpeed, flightEnd(pl.flight));
    d.ball = flightAt(pl.flight, t);
    if (d.phase === "inplay" && d.time >= pl.knownAt) showResult(d);
  }
  if (d.phase === "result" && pl) {
    // Home runs get to finish their flight; misses and fouls move on quickly.
    const hold = TUNING.result[pl.outcome as Outcome] ?? 1.5;
    const flightLeft = pl.flight && pl.outcome === "hr" ? pl.at + flightEnd(pl.flight) / TUNING.flightSpeed + 0.8 - d.time : 0;
    if (d.time - d.phaseAt >= hold && flightLeft <= 0) afterResult(d);
  }
}

// ——— Phones ———
export function derbyFieldsOk(a: Record<string, unknown>) {
  const num = (k: string, lo: number, hi: number) => typeof a[k] === "number" && Number.isFinite(a[k]) && (a[k] as number) >= lo && (a[k] as number) <= hi;
  if (a.ready !== undefined && typeof a.ready !== "boolean") return false;
  if (a.swing === true) {
    if (!num("dp", 0, 1) || !Number.isSafeInteger(a.pk) || (a.pk as number) < 0 || !num("pt", 0, 1e15)) return false;
    if (a.tap !== undefined && typeof a.tap !== "boolean") return false;
  }
  return true;
}
/** Apply one validated phone packet; `fresh` = a swing id not applied before. */
export function derbyInput(d: Derby, p: DerbyPhone, a: Input & Record<string, any>, fresh: boolean, now = Date.now()) {
  if (!p.connected) {
    p.connected = true;
    d.event++;
  }
  p.lastSeen = now;
  p.sensors = a.sensors;
  p.calibrated = a.calibrated;
  if (typeof a.ready === "boolean" && a.ready !== p.ready) {
    p.ready = a.ready;
    d.event++;
  }
  if (p.ready && d.phase !== "lobby" && d.phase !== "over" && !d.usedPhone) d.usedPhone = true;
  // A phone that is back takes over from the keyboard fallback.
  if (phoneLive(p, now) && d.fallback && d.phase !== "pitch" && d.phase !== "inplay") {
    d.fallback = false;
    d.usedPhone = true;
  }
  if (!(a.swing && fresh)) return false;
  // Stale: the swing's own time is far older than any network delay.
  if (now - a.pt > 1500) return false;
  const tap = a.tap === true;
  if (!tap && !(a.sensors && a.calibrated)) return false;
  const lag = Math.max(0, Math.min(2000, now - a.pt));
  p.lagMs = Math.round(p.lagMs ? p.lagMs * 0.8 + lag * 0.2 : lag);
  return swing(d, { t: a.pt, power: tap ? TUNING.fallbackPower : a.dp, pk: a.pk, src: tap ? "tap" : "phone" }, now);
}
/** The TV's Space key / Swing button (fallback power), through the same swing path. */
export function keyboardSwing(d: Derby, a: { id?: unknown; t?: unknown; pk?: unknown }, now = Date.now()) {
  if (!Number.isSafeInteger(a.id) || typeof a.t !== "number" || !Number.isFinite(a.t)) throw Error("Bad swing");
  // Duplicate (same id) or old (older than the last) presses are ignored.
  const id = a.id as number;
  if (id <= (kbIds.get(d) ?? -1)) return false;
  kbIds.set(d, id);
  if (d.waiting && d.phase === "ready") {
    // The player chose the keyboard while the phone is away.
    d.fallback = true;
    d.waiting = false;
    say(d, "Playing with the keyboard · the phone takes over when it's back");
    return false;
  }
  if (d.phase === "result") return advance(d);
  if (now - (a.t as number) > 1500) return false;
  const pk = Number.isSafeInteger(a.pk) ? (a.pk as number) : d.pitch?.id ?? -1;
  return swing(d, { t: a.t as number, power: TUNING.fallbackPower, pk, src: "keyboard" }, now);
}
const kbIds = new WeakMap<Derby, number>();
export function registerDerby(d: Derby) {
  kbIds.set(d, -1);
  return d;
}
/** The TV page reloaded: its swing ids restart. */
export const resetKeyboard = (d: Derby) => kbIds.set(d, -1);
export function derbyBackground(d: Derby, p: DerbyPhone) {
  p.connected = false;
  d.event++;
}
export function derbyAway(d: Derby, now = Date.now()) {
  for (const p of d.phones)
    if (p.connected && now - p.lastSeen > TUNING.awayMs) {
      p.connected = false;
      d.event++;
    }
}
/** What the TV and phones are sent (the same object; nothing private is kept on it). */
export const derbyView = (d: Derby) => d;

// ——— Personal best (signed-in accounts on the server; the TV keeps its own in the browser otherwise) ———
const DIR = process.env.DATA_DIR || "data";
const FILE = join(DIR, "derby-best.json");
let bests: Record<string, number> | null = null;
const owners = new WeakMap<Derby, string>();
function loadBests() {
  if (bests) return bests;
  try {
    bests = JSON.parse(readFileSync(FILE, "utf8")) || {};
  } catch {
    bests = {};
  }
  return bests!;
}
/** The signed-in account on the TV that runs this derby (null = not signed in). */
export function setOwner(d: Derby, accountId: string | null) {
  if (accountId) owners.set(d, accountId);
  else owners.delete(d);
  d.signedIn = !!accountId;
  d.best = accountId ? (loadBests()[accountId] ?? 0) : null;
}
function saveBest(d: Derby, score: number) {
  const id = owners.get(d);
  if (!id) return false;
  const all = loadBests();
  if (score <= (all[id] ?? 0)) return false;
  all[id] = score;
  d.best = score;
  try {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(FILE + ".tmp", JSON.stringify(all), { mode: 0o600 });
    renameSync(FILE + ".tmp", FILE);
  } catch (e) {
    console.error("[derby] could not save the personal best:", e);
  }
  return true;
}
export { SCORING, TUNING };

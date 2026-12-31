/**
 * Sportle Poker on the server: No-limit Texas Hold'em, authoritative. The deck and every hole card
 * live only in a private WeakMap (`secrets`), never on the table object that gets serialised; each
 * client gets its own snapshot from `pokerView(table, seat)`: the TV and spectators see public
 * state only, a phone (or a computer whose player took a seat with no phone) sees public state plus
 * its own two cards. Cards are shown to everyone only
 * when the rules make a player show them (showdown, or an all-in with no more betting).
 *
 * Shuffling uses node:crypto (`randomInt`, Fisher–Yates). Bots decide from the same per-seat view
 * a phone gets (`botDecide`), so they never see hidden cards. Play chips only.
 */
import { randomBytes, randomInt } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  BLIND_STEPS,
  DEFAULT_OPTIONS,
  MAX_SEATS,
  STACKS,
  TIMERS,
  BLIND_EVERY,
  buildPots,
  evaluate,
  fullDeck,
  isCard,
  legalFor,
  rankOf,
  plural,
  splitPot,
} from "../shared/poker.ts";
import type {
  ActionType,
  BotLevel,
  BotStyle,
  Card,
  HandResult,
  LastAction,
  Legal,
  PokerMode,
  PokerOptions,
  PokerStats,
  PokerView,
  SeatView,
  Standing,
  Street,
} from "../shared/poker.ts";
import type { Gear, Outfit } from "../shared/types.ts";

export type Seat = {
  id: string;
  seat: number;
  name: string;
  outfit: Outfit;
  gear: Gear;
  bot: { level: BotLevel; style: BotStyle } | null;
  /** Played from a computer's own screen, with no phone. */
  screen: boolean;
  stack: number;
  bet: number;
  committed: number;
  inHand: boolean;
  folded: boolean;
  allIn: boolean;
  acted: boolean;
  /** The table's raise count when this seat last acted (betting reopens on a later full raise). */
  raiseSeen: number;
  sittingOut: boolean;
  sitOutNext: boolean;
  leaving: boolean;
  connected: boolean;
  lastSeen: number;
  last: LastAction | null;
  won: number;
  busted: boolean;
  bustedAt: number;
  /** Public only after the rules turn the cards face up. */
  shown: Card[] | null;
  pre: { checkFold: boolean; callAny: boolean };
};
export type Poker = {
  mode: PokerMode;
  options: PokerOptions;
  phase: "lobby" | "playing" | "over";
  handNo: number;
  street: Street;
  seats: (Seat | null)[];
  board: Card[];
  button: number;
  sbSeat: number;
  bbSeat: number;
  sb: number;
  bb: number;
  level: number;
  toAct: number;
  deadline: number;
  turnNo: number;
  currentBet: number;
  minRaise: number;
  raiseSeq: number;
  /** Last seat to bet or raise on the river (shows first at showdown). */
  riverAggressor: number;
  runout: boolean;
  log: string[];
  result: HandResult | null;
  standings: Standing[];
  message: string;
  paused: boolean;
  pausedAt: number;
  event: number;
  startedAt: number;
  /** A scheduled step: deal the next street / show down, or start the next hand. */
  wait: { at: number; what: "advance" | "next" | "start" } | null;
  botAt: number;
  autoAt: number;
  actionN: number;
};
type Forced = { bySeat: Record<number, Card[]>; board: Card[] };
type Secret = {
  deck: Card[];
  hole: Map<string, Card[]>;
  forced: Forced | null;
  rng: () => number;
  /** Highest action id applied per seat id (ids only ever go up, so each is applied once). */
  ids: Map<string, number>;
  accounts: Map<string, string>;
};
const secrets = new WeakMap<Poker, Secret>();
const secret = (p: Poker) => secrets.get(p)!;

/** Seeded PRNG for bots' choices and thinking time (never for the deck). */
export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** A fresh deck shuffled with node:crypto (Fisher–Yates). */
export function shuffled(): Card[] {
  const d = fullDeck();
  for (let i = d.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

const BOT_NAMES = ["Pip", "Clover", "Marlo", "Juniper", "Biscuit", "Tango", "Nova", "Waffles", "Sunny", "Rocco"];
const STYLE_ORDER: BotStyle[] = ["tight", "loose", "aggressive", "station"];

export function cleanOptions(o: Record<string, unknown> = {}, base: PokerOptions = DEFAULT_OPTIONS): PokerOptions {
  const pick = <T>(v: unknown, list: readonly T[], d: T) => (list.includes(v as T) ? (v as T) : d);
  const stack = pick(o.stack, STACKS, base.stack);
  const bb = pick(o.bb, [10, 20, 50, 100], base.bb);
  return {
    stack,
    bb,
    sb: bb / 2,
    blindEvery: pick(o.blindEvery, BLIND_EVERY, base.blindEvery),
    timer: pick(o.timer, TIMERS, base.timer),
    botLevel: pick(o.botLevel, ["rookie", "club", "pro"] as const, base.botLevel),
    fillBots: typeof o.fillBots === "boolean" ? o.fillBots : base.fillBots,
  };
}
export function newPoker(mode: PokerMode, options: Partial<PokerOptions> = {}, seed?: number): Poker {
  const p: Poker = {
    mode,
    options: cleanOptions(options as Record<string, unknown>),
    phase: "lobby",
    handNo: 0,
    street: "waiting",
    seats: Array(MAX_SEATS).fill(null),
    board: [],
    button: -1,
    sbSeat: -1,
    bbSeat: -1,
    sb: 0,
    bb: 0,
    level: 0,
    toAct: -1,
    deadline: 0,
    turnNo: 0,
    currentBet: 0,
    minRaise: 0,
    raiseSeq: 0,
    riverAggressor: -1,
    runout: false,
    log: [],
    result: null,
    standings: [],
    message: "Scan the QR to take a seat",
    paused: false,
    pausedAt: 0,
    event: 0,
    startedAt: Date.now(),
    wait: null,
    botAt: 0,
    autoAt: 0,
    actionN: 0,
  };
  const s = seed ?? randomInt(2 ** 31);
  secrets.set(p, { deck: [], hole: new Map(), forced: null, rng: mulberry(s), ids: new Map(), accounts: new Map() });
  return p;
}
const seatsOf = (p: Poker) => p.seats.filter((s): s is Seat => !!s);
export const humans = (p: Poker) => seatsOf(p).filter((s) => !s.bot);
const live = (p: Poker) => seatsOf(p).filter((s) => s.inHand && !s.folded);
const canAct = (s: Seat | null): s is Seat => !!s && s.inHand && !s.folded && !s.allIn;
function say(p: Poker, line: string) {
  p.log.push(line);
  if (p.log.length > 14) p.log.splice(0, p.log.length - 14);
}
/** The next seat after `from` (clockwise) that matches. */
function next(p: Poker, from: number, ok: (s: Seat) => boolean): number {
  for (let i = 1; i <= MAX_SEATS; i++) {
    const k = (from + i + MAX_SEATS) % MAX_SEATS;
    const s = p.seats[k];
    if (s && ok(s)) return k;
  }
  return -1;
}

// ——————————————————————— Seats ———————————————————————
/** The order seats are taken in (seat numbers run clockwise round the table). */
export const FILL = [3, 4, 2, 5, 1, 6, 0, 7];
/** Someone playing on this screen sits nearest to it. */
const SCREEN_FILL = [7, 0, 6, 1, 5, 2, 4, 3];
export function addSeat(p: Poker, o: { id: string; name: string; outfit?: Outfit; gear?: Gear; account?: string | null; seat?: number; screen?: boolean }, now = Date.now()): Seat {
  // Seats fill from the far side of the table (best seen on the TV) outward (tests may pick one).
  const free = o.seat !== undefined && !p.seats[o.seat] ? o.seat : ((o.screen ? SCREEN_FILL : FILL).find((k) => !p.seats[k]) ?? -1);
  if (free < 0) throw Error("The table is full (8 seats)");
  const s: Seat = {
    id: o.id,
    seat: free,
    name: o.name.slice(0, 16) || "Player",
    outfit: o.outfit ?? "classic",
    gear: o.gear ?? { paddle: 0, shoes: 0, eyes: 0 },
    bot: null,
    screen: o.screen === true,
    stack: p.options.stack,
    bet: 0,
    committed: 0,
    inHand: false,
    folded: false,
    allIn: false,
    acted: false,
    raiseSeen: -1,
    sittingOut: false,
    sitOutNext: false,
    leaving: false,
    connected: true,
    lastSeen: now,
    last: null,
    won: 0,
    busted: false,
    bustedAt: 0,
    shown: null,
    pre: { checkFold: false, callAny: false },
  };
  p.seats[free] = s;
  if (o.account) secret(p).accounts.set(s.id, o.account);
  if (p.phase === "playing") say(p, `${s.name} sits down (plays from the next hand)`);
  p.event++;
  return s;
}
export function setAccount(p: Poker, seatId: string, account: string | null) {
  if (account) secret(p).accounts.set(seatId, account);
}
export function addBot(p: Poker, style?: BotStyle): Seat {
  if (p.phase === "playing" && p.street !== "done" && p.street !== "waiting") throw Error("Add bots between hands");
  const used = new Set(seatsOf(p).map((s) => s.name));
  const name = BOT_NAMES.find((n) => !used.has(n)) ?? "Bot";
  const n = seatsOf(p).filter((s) => s.bot).length;
  const s = addSeat(p, { id: "bot-" + randomBytes(4).toString("hex"), name, outfit: (["cap", "headband", "classic"] as Outfit[])[n % 3] });
  s.bot = { level: p.options.botLevel, style: style ?? STYLE_ORDER[n % STYLE_ORDER.length] };
  return s;
}
export function removeBot(p: Poker, id: string) {
  const s = seatsOf(p).find((x) => x.id === id && x.bot);
  if (!s) throw Error("No such bot");
  if (p.phase === "playing" && s.inHand && p.street !== "done") throw Error("Remove bots between hands");
  p.seats[s.seat] = null;
  p.event++;
}
export function cycleStyle(p: Poker, id: string) {
  const s = seatsOf(p).find((x) => x.id === id && x.bot);
  if (!s?.bot) throw Error("No such bot");
  s.bot.style = STYLE_ORDER[(STYLE_ORDER.indexOf(s.bot.style) + 1) % STYLE_ORDER.length];
  p.event++;
}
export function setOptions(p: Poker, o: Record<string, unknown>) {
  if (p.phase === "playing") throw Error("Change the table between games");
  p.options = cleanOptions(o, p.options);
  for (const s of seatsOf(p)) {
    if (s.bot) s.bot.level = p.options.botLevel;
    s.stack = p.options.stack;
  }
  p.event++;
}
/** A phone's heartbeat. */
export function presence(p: Poker, seatId: string, now = Date.now()) {
  const s = seatsOf(p).find((x) => x.id === seatId);
  if (!s) return false;
  if (!s.connected) {
    s.connected = true;
    p.event++;
  }
  s.lastSeen = now;
  return true;
}
/** Phones that stopped sending heartbeats are marked away (their turn timer keeps running). */
export function pokerAway(p: Poker, now = Date.now()) {
  for (const s of seatsOf(p))
    if (!s.bot && s.connected && now - s.lastSeen > 8000) {
      s.connected = false;
      p.event++;
    }
}
/** A phone reloaded or reconnected: it keeps its seat and stack, and is back in. */
export function rejoin(p: Poker, seatId: string, now = Date.now()) {
  const s = seatsOf(p).find((x) => x.id === seatId);
  if (!s) throw Error("Your seat is gone. Join the table again.");
  s.connected = true;
  s.lastSeen = now;
  s.sittingOut = false;
  p.event++;
  return s;
}
export function background(p: Poker, seatId: string) {
  const s = seatsOf(p).find((x) => x.id === seatId);
  if (s && s.connected) {
    s.connected = false;
    p.event++;
  }
}
export function sitOut(p: Poker, seatId: string, on: boolean) {
  const s = seatsOf(p).find((x) => x.id === seatId);
  if (!s) throw Error("No seat");
  if (on) s.sitOutNext = true;
  else {
    s.sitOutNext = false;
    s.sittingOut = false;
  }
  p.event++;
}
export function setPre(p: Poker, seatId: string, pre: { checkFold?: unknown; callAny?: unknown }, now = Date.now()) {
  const s = seatsOf(p).find((x) => x.id === seatId);
  if (!s) throw Error("No seat");
  s.pre = { checkFold: pre.checkFold === true, callAny: pre.callAny === true && pre.checkFold !== true };
  if (p.seats[p.toAct] === s && (s.pre.checkFold || s.pre.callAny)) p.autoAt = now + 350;
  p.event++;
}
export function leaveSeat(p: Poker, seatId: string, now = Date.now()) {
  const s = seatsOf(p).find((x) => x.id === seatId);
  if (!s) return;
  s.leaving = true;
  say(p, `${s.name} leaves the table`);
  if (p.phase === "playing" && s.inHand && !s.folded && p.street !== "done" && p.street !== "waiting") {
    if (p.toAct === s.seat) apply(p, s, "fold", 0, now);
    else {
      s.folded = true;
      s.last = { kind: "fold", amount: 0, n: ++p.actionN };
      if (live(p).length <= 1) endRound(p, now);
    }
  } else p.seats[s.seat] = null;
  p.event++;
}

// ——————————————————————— Game flow ———————————————————————
/** Start a game. Tests may give chosen seats other starting stacks and pick the first button. */
export function startGame(p: Poker, now = Date.now(), test: { stacks?: Record<number, number>; button?: number } = {}) {
  const stacks = test.stacks ?? {};
  if (p.options.fillBots) while (seatsOf(p).length < 6) addBot(p);
  const players = seatsOf(p).filter((s) => !s.leaving);
  if (players.length < 2) throw Error("Poker needs at least 2 players: add a bot or scan the QR with another phone");
  for (const s of seatsOf(p)) {
    if (s.leaving) {
      p.seats[s.seat] = null;
      continue;
    }
    Object.assign(s, { stack: p.options.stack, busted: false, bustedAt: 0, won: 0, last: null, shown: null, inHand: false, folded: false, allIn: false, bet: 0, committed: 0, sitOutNext: false });
    s.sittingOut = false;
    if (Number.isInteger(stacks[s.seat]) && stacks[s.seat] > 0) s.stack = stacks[s.seat];
  }
  Object.assign(p, { phase: "playing", handNo: 0, level: 0, button: -1, result: null, standings: [], log: [], paused: false });
  if (Number.isInteger(test.button)) p.button = (test.button! - 1 + MAX_SEATS) % MAX_SEATS;
  say(p, `New game · ${p.options.stack} chips each · blinds ${p.options.sb}/${p.options.bb}`);
  startHand(p, now);
}
function blinds(p: Poker) {
  const k = BLIND_STEPS[Math.min(p.level, BLIND_STEPS.length - 1)];
  const bb = Math.max(2, Math.round((p.options.bb * k) / 2) * 2);
  return { sb: bb / 2, bb };
}
function startHand(p: Poker, now: number) {
  const sec = secret(p);
  for (const s of seatsOf(p)) if (s.leaving) p.seats[s.seat] = null;
  for (const s of seatsOf(p)) {
    if (s.sitOutNext) {
      s.sittingOut = true;
      s.sitOutNext = false;
    }
    Object.assign(s, { inHand: false, folded: false, allIn: false, bet: 0, committed: 0, acted: false, raiseSeen: -1, last: null, won: 0, shown: null });
    s.pre = { checkFold: false, callAny: false };
  }
  p.board = [];
  p.result = null;
  p.runout = false;
  p.riverAggressor = -1;
  sec.hole.clear();
  sec.deck = [];
  const alive = seatsOf(p).filter((s) => s.stack > 0);
  if (alive.length <= 1) return endGame(p, now);
  const dealt = (s: Seat) => s.stack > 0 && !s.sittingOut && !s.leaving;
  if (seatsOf(p).filter(dealt).length < 2) {
    p.street = "waiting";
    p.toAct = -1;
    p.deadline = 0;
    p.message = "Waiting for players · someone is sitting out";
    p.wait = { at: now + 1000, what: "start" };
    p.event++;
    return;
  }
  p.handNo++;
  if (p.options.blindEvery > 0) p.level = Math.floor((p.handNo - 1) / p.options.blindEvery);
  const b = blinds(p);
  if (b.bb !== p.bb && p.handNo > 1) say(p, `Blinds go up to ${b.sb}/${b.bb}`);
  p.sb = b.sb;
  p.bb = b.bb;
  for (const s of seatsOf(p)) if (dealt(s)) s.inHand = true;
  p.button = next(p, p.button < 0 ? (sec.rng() * MAX_SEATS) | 0 : p.button, (s) => s.inHand);
  const inHand = seatsOf(p).filter((s) => s.inHand);
  if (inHand.length === 2) {
    p.sbSeat = p.button;
    p.bbSeat = next(p, p.button, (s) => s.inHand);
  } else {
    p.sbSeat = next(p, p.button, (s) => s.inHand);
    p.bbSeat = next(p, p.sbSeat, (s) => s.inHand);
  }
  // ——— Deal: crypto-shuffled deck (or a test's forced cards), one at a time from left of the button ———
  sec.deck = shuffled();
  const forced = sec.forced;
  sec.forced = null;
  if (forced) {
    const taken = new Set([...Object.values(forced.bySeat).flat(), ...forced.board]);
    sec.deck = sec.deck.filter((c) => !taken.has(c));
  }
  const order: Seat[] = [];
  for (let k = next(p, p.button, (s) => s.inHand), i = 0; i < inHand.length; i++, k = next(p, k, (s) => s.inHand)) order.push(p.seats[k]!);
  for (const s of order) sec.hole.set(s.id, []);
  for (let round = 0; round < 2; round++)
    for (const s of order) sec.hole.get(s.id)!.push(forced?.bySeat[s.seat]?.[round] ?? sec.deck.pop()!);
  if (forced?.board.length === 5) {
    // Cards come off the end of the deck: burn, flop ×3, burn, turn, burn, river.
    const [f1, f2, f3, t, r] = forced.board;
    const b = [sec.deck.shift()!, sec.deck.shift()!, sec.deck.shift()!];
    sec.deck.push(r, b[2], t, b[1], f3, f2, f1, b[0]);
  }
  p.street = "preflop";
  p.message = `Hand ${p.handNo}`;
  say(p, `— Hand ${p.handNo} · blinds ${p.sb}/${p.bb} —`);
  newStreet(p);
  post(p, p.seats[p.sbSeat]!, p.sb, "sb");
  post(p, p.seats[p.bbSeat]!, p.bb, "bb");
  p.currentBet = p.bb;
  p.minRaise = p.bb;
  p.wait = null;
  // First to act preflop: heads-up the button (small blind), otherwise left of the big blind.
  const first = inHand.length === 2 ? p.sbSeat : next(p, p.bbSeat, (s) => s.inHand);
  turnFrom(p, first, now, true);
  p.event++;
}
function post(p: Poker, s: Seat, amount: number, kind: "sb" | "bb") {
  const a = Math.min(amount, s.stack);
  s.stack -= a;
  s.bet += a;
  s.committed += a;
  if (s.stack === 0) s.allIn = true;
  s.last = { kind, amount: a, n: ++p.actionN };
  say(p, `${s.name} posts the ${kind === "sb" ? "small" : "big"} blind $${a}${s.allIn ? " and is all in" : ""}`);
}
function newStreet(p: Poker) {
  for (const s of seatsOf(p)) {
    s.bet = 0;
    s.acted = false;
    s.raiseSeen = -1;
    s.pre = { checkFold: false, callAny: false };
  }
  p.currentBet = 0;
  p.minRaise = p.bb;
  p.raiseSeq = 0;
}
const needsToAct = (p: Poker, s: Seat | null) => canAct(s) && !(s.acted && s.bet === p.currentBet);
function roundDone(p: Poker) {
  const l = live(p);
  if (l.length <= 1) return true;
  const actors = l.filter((s) => !s.allIn);
  if (actors.length === 0) return true;
  if (actors.length === 1) {
    const top = Math.max(...l.filter((s) => s !== actors[0]).map((s) => s.bet));
    if (actors[0].bet >= top && (actors[0].acted || actors[0].bet >= p.currentBet)) return true;
  }
  return actors.every((s) => s.acted && s.bet === p.currentBet);
}
/** Give the turn to the first seat at or after `from` that still has to act. */
function turnFrom(p: Poker, from: number, now: number, inclusive = false) {
  if (roundDone(p)) return endRound(p, now);
  const k = inclusive && needsToAct(p, p.seats[from]) ? from : next(p, from, (s) => needsToAct(p, s));
  if (k < 0) return endRound(p, now);
  p.toAct = k;
  p.turnNo++;
  const s = p.seats[k]!;
  const rng = secret(p).rng;
  p.deadline = !s.bot && p.options.timer > 0 ? now + p.options.timer * 1000 : 0;
  p.botAt = s.bot ? now + 700 + rng() * (s.bot.level === "pro" ? 1600 : s.bot.level === "club" ? 1200 : 1500) : 0;
  p.autoAt = !s.bot && (s.sittingOut || s.leaving || s.pre.checkFold || s.pre.callAny) ? now + (s.sittingOut ? 700 : 350) : 0;
  p.event++;
}
function endRound(p: Poker, now: number) {
  p.toAct = -1;
  p.deadline = 0;
  p.botAt = p.autoAt = 0;
  // An uncalled bet goes back to whoever made it.
  const inHand = seatsOf(p).filter((s) => s.inHand);
  const byBet = [...inHand].sort((a, b) => b.bet - a.bet);
  if (byBet.length >= 2 && byBet[0].bet > byBet[1].bet) {
    const back = byBet[0].bet - byBet[1].bet;
    byBet[0].bet -= back;
    byBet[0].committed -= back;
    byBet[0].stack += back;
    if (byBet[0].stack > 0) byBet[0].allIn = false;
    say(p, `Uncalled $${back} returned to ${byBet[0].name}`);
  }
  for (const s of inHand) s.bet = 0;
  const l = live(p);
  if (l.length === 1) return winByFold(p, l[0], now);
  if (p.street === "river") return showdown(p, now);
  if (l.filter((s) => !s.allIn).length <= 1 && !p.runout) {
    // No more betting possible: all hands are turned face up and the board is run out.
    p.runout = true;
    for (const s of l) s.shown = [...secret(p).hole.get(s.id)!];
    say(p, "All in · the hands are turned face up");
  }
  p.wait = { at: now + (p.runout ? 1500 : 900), what: "advance" };
  p.event++;
}
function advance(p: Poker, now: number) {
  const d = secret(p).deck;
  const burnAndDeal = (n: number) => {
    d.pop();
    for (let i = 0; i < n; i++) p.board.push(d.pop()!);
  };
  if (p.street === "preflop") {
    burnAndDeal(3);
    p.street = "flop";
  } else if (p.street === "flop") {
    burnAndDeal(1);
    p.street = "turn";
  } else if (p.street === "turn") {
    burnAndDeal(1);
    p.street = "river";
  } else return showdown(p, now);
  say(p, `${p.street[0].toUpperCase() + p.street.slice(1)}: ${p.board.join(" ")}`);
  newStreet(p);
  p.wait = null;
  if (p.runout) {
    p.wait = { at: now + 1500, what: "advance" };
    p.event++;
    return;
  }
  turnFrom(p, p.button, now);
}
function finish(p: Poker, now: number, result: HandResult) {
  p.result = result;
  p.street = "done";
  p.toAct = -1;
  p.deadline = 0;
  const sec = secret(p);
  for (const s of seatsOf(p)) {
    if (!s.inHand) continue;
    const acct = sec.accounts.get(s.id);
    if (acct) recordStats(acct, s.won > 0, s.won);
  }
  for (const s of seatsOf(p))
    if (s.stack === 0 && !s.busted && s.inHand) {
      s.busted = true;
      s.bustedAt = p.handNo;
      say(p, `${s.name} is out of chips`);
    }
  p.wait = { at: now + (result.byFold ? 3500 : 7000), what: "next" };
  p.event++;
}
function winByFold(p: Poker, w: Seat, now: number) {
  const total = seatsOf(p).reduce((a, s) => a + s.committed, 0);
  w.stack += total;
  w.won = total;
  say(p, `${w.name} wins $${total} · everyone else folded`);
  finish(p, now, { hand: p.handNo, byFold: true, awards: [{ seat: w.seat, amount: total, pot: 0 }], hands: [], mucked: [], pots: [{ amount: total, eligible: [w.seat] }] });
}
function showdown(p: Poker, now: number) {
  p.street = "showdown";
  const sec = secret(p);
  const inHand = seatsOf(p).filter((s) => s.inHand);
  const pots = buildPots(inHand.map((s) => ({ seat: s.seat, amount: s.committed, folded: s.folded })));
  const l = live(p);
  const value = new Map(l.map((s) => [s.seat, evaluate([...sec.hole.get(s.id)!, ...p.board])]));
  // Showing order: the last river bettor/raiser first, else the first live seat left of the button.
  const start = p.riverAggressor >= 0 && p.seats[p.riverAggressor] && !p.seats[p.riverAggressor]!.folded ? p.riverAggressor : next(p, p.button, (s) => s.inHand && !s.folded);
  const order: Seat[] = [];
  for (let k = start, i = 0; i < l.length; i++, k = next(p, k, (s) => s.inHand && !s.folded)) order.push(p.seats[k]!);
  const bestShown = pots.map(() => -1);
  const mucked: number[] = [];
  for (const s of order) {
    const v = value.get(s.seat)!.score;
    const mine = pots.map((pt, i) => (pt.eligible.includes(s.seat) ? i : -1)).filter((i) => i >= 0);
    // Show when the hand can still win (or tie) a pot it's in; otherwise muck unseen.
    const show = !!s.shown || mine.some((i) => v >= bestShown[i]);
    if (show) {
      s.shown = [...sec.hole.get(s.id)!];
      for (const i of mine) bestShown[i] = Math.max(bestShown[i], v);
      say(p, `${s.name} shows ${s.shown.join(" ")} · ${value.get(s.seat)!.label}`);
    } else {
      mucked.push(s.seat);
      say(p, `${s.name} mucks`);
    }
  }
  const awards: HandResult["awards"] = [];
  const winners = new Set<number>();
  pots.forEach((pt, i) => {
    const top = Math.max(...pt.eligible.map((k) => value.get(k)?.score ?? -1));
    const ws = pt.eligible.filter((k) => value.get(k)?.score === top);
    for (const [k, amt] of splitPot(pt.amount, ws, p.button)) {
      const s = p.seats[k]!;
      s.stack += amt;
      s.won += amt;
      winners.add(k);
      awards.push({ seat: k, amount: amt, pot: i });
      say(p, `${s.name} wins $${amt}${pots.length > 1 ? (i === 0 ? " from the main pot" : ` from side pot ${i}`) : ""}${ws.length > 1 ? " (split)" : ""}`);
    }
  });
  const hands = l.filter((s) => s.shown).map((s) => ({ seat: s.seat, label: value.get(s.seat)!.label, best: value.get(s.seat)!.best, win: winners.has(s.seat) }));
  finish(p, now, { hand: p.handNo, byFold: false, awards, hands, mucked, pots });
}
function endGame(p: Poker, now: number) {
  p.phase = "over";
  p.street = "done";
  p.toAct = -1;
  p.deadline = 0;
  p.wait = null;
  p.standings = standings(p);
  const w = p.standings[0];
  p.message = w ? `${w.name} wins the game!` : "Game over";
  say(p, p.message);
  void now;
  p.event++;
}
export function standings(p: Poker): Standing[] {
  const list = seatsOf(p).filter((s) => !s.leaving);
  list.sort((a, b) => b.stack - a.stack || b.bustedAt - a.bustedAt || a.seat - b.seat);
  const out: Standing[] = [];
  list.forEach((s, i) => {
    const prev = out[i - 1];
    const tie = prev && prev.stack === s.stack && (s.stack > 0 || list[i - 1].bustedAt === s.bustedAt);
    out.push({ seat: s.seat, id: s.id, name: s.name, stack: s.stack, place: tie ? prev.place : i + 1, bot: !!s.bot });
  });
  return out;
}
/** Host: end the game now (standings by stack). Between hands it ends at once; mid-hand after it. */
export function endNow(p: Poker, now = Date.now()) {
  if (p.phase !== "playing") return;
  if (p.street === "done" || p.street === "waiting") return endGame(p, now);
  // Mid-hand: give everything back as it was before this hand, then end.
  for (const s of seatsOf(p)) {
    s.stack += s.committed;
    s.committed = 0;
    s.bet = 0;
  }
  say(p, "The host ended the game · this hand's bets went back");
  endGame(p, now);
}
/**
 * Deal the next hand now instead of waiting for everyone to read the result. Only for a seat with
 * no other person at the table: nobody else's reading time is cut short.
 */
export function dealNext(p: Poker, seatId: string, now = Date.now()) {
  if (p.phase !== "playing" || p.paused || p.wait?.what !== "next") throw Error("The hand isn't over yet");
  if (humans(p).some((s) => s.id !== seatId)) throw Error("Someone else is still looking at the result");
  p.wait.at = now;
}
export function rematch(p: Poker, now = Date.now()) {
  if (p.phase !== "over") throw Error("The game is still going");
  startGame(p, now);
}
export function toLobby(p: Poker) {
  p.phase = "lobby";
  p.street = "waiting";
  p.wait = null;
  p.toAct = -1;
  for (const s of seatsOf(p)) Object.assign(s, { stack: p.options.stack, inHand: false, shown: null, last: null, busted: false, bet: 0, committed: 0 });
  p.event++;
}
export function pausePoker(p: Poker, on: boolean, now = Date.now()) {
  if (p.phase !== "playing" || p.paused === on) return;
  if (on) {
    p.paused = true;
    p.pausedAt = now;
  } else {
    const d = now - p.pausedAt;
    p.paused = false;
    if (p.deadline) p.deadline += d;
    if (p.botAt) p.botAt += d;
    if (p.autoAt) p.autoAt += d;
    if (p.wait) p.wait.at += d;
  }
  p.message = on ? "Paused" : `Hand ${p.handNo}`;
  p.event++;
}

// ——————————————————————— Actions ———————————————————————
function reopened(p: Poker, s: Seat) {
  return !s.acted || s.raiseSeen < p.raiseSeq;
}
export function legal(p: Poker, s: Seat): Legal {
  const others = live(p).filter((x) => x !== s && !x.allIn);
  return legalFor({ stack: s.stack, bet: s.bet, currentBet: p.currentBet, minRaise: p.minRaise, bb: p.bb, reopened: reopened(p, s), othersCanAct: others.length > 0 });
}
/** Apply a validated action for the seat to act. */
function apply(p: Poker, s: Seat, type: ActionType, to: number, now: number, timeout = false) {
  const L = legal(p, s);
  let kind: LastAction["kind"] = type === "allin" ? "allin" : (type as LastAction["kind"]);
  let shown = 0;
  if (type === "fold") {
    s.folded = true;
    say(p, `${s.name} folds${timeout ? " (out of time)" : ""}`);
  } else if (type === "check") {
    say(p, `${s.name} checks${timeout ? " (out of time)" : ""}`);
  } else if (type === "call" || (type === "allin" && !L.raise)) {
    const add = L.call;
    s.stack -= add;
    s.bet += add;
    s.committed += add;
    shown = s.bet;
    if (s.stack === 0) {
      s.allIn = true;
      kind = "allin";
    } else kind = "call";
    say(p, `${s.name} calls $${add}${s.allIn ? " and is all in" : ""}`);
  } else {
    // Bet / raise to `to` (all in: to the whole stack).
    const target = type === "allin" ? L.maxTo : to;
    const add = target - s.bet;
    const wasBet = p.currentBet === 0;
    s.stack -= add;
    s.bet = target;
    s.committed += add;
    const size = target - p.currentBet;
    const full = wasBet ? target >= p.bb : size >= p.minRaise;
    if (target > p.currentBet) {
      if (full) {
        p.minRaise = Math.max(size, p.bb);
        p.raiseSeq++;
      }
      p.currentBet = target;
      if (p.street === "river") p.riverAggressor = s.seat;
    }
    if (s.stack === 0) s.allIn = true;
    kind = s.allIn ? "allin" : wasBet ? "bet" : "raise";
    shown = target;
    say(p, `${s.name} ${s.allIn ? "goes all in" + (wasBet ? ` for $${target}` : ` to $${target}`) : wasBet ? `bets $${target}` : `raises to $${target}`}`);
  }
  s.acted = true;
  s.raiseSeen = p.raiseSeq;
  s.pre = { checkFold: false, callAny: false };
  s.last = { kind, amount: shown, n: ++p.actionN };
  p.event++;
  turnFrom(p, s.seat, now);
}
export type ActInput = { id?: unknown; turn?: unknown; type?: unknown; amount?: unknown; t?: unknown };
/**
 * A phone's (or a bot's) action. Validated here: the seat must be the one to act, `turn` must be
 * the current turn number (a late packet for an earlier turn is refused), `id` must be higher than
 * every id this seat sent before (so a retried packet is applied once), and the action must be
 * legal. Returns null when applied, or the reason it was refused.
 */
export function act(p: Poker, seatId: string, a: ActInput, now = Date.now()): string | null {
  const s = seatsOf(p).find((x) => x.id === seatId);
  if (!s) return "No seat";
  const sec = secret(p);
  if (!Number.isSafeInteger(a.id) || (a.id as number) < 0) return "Bad action id";
  if ((a.id as number) <= (sec.ids.get(s.id) ?? -1)) return "Already applied";
  if (p.phase !== "playing" || p.paused) return "Not now";
  if (p.toAct !== s.seat) return "It's not your turn";
  if (a.turn !== p.turnNo) return "That was for an earlier turn";
  const type = a.type as ActionType;
  if (!["fold", "check", "call", "raise", "allin"].includes(type)) return "Unknown action";
  const L = legal(p, s);
  let to = 0;
  if (type === "check" && !L.check) return L.why.check ?? "Can't check";
  if (type === "call" && L.call <= 0) return L.why.call ?? "Nothing to call";
  if (type === "allin" && !L.allIn) return "Can't go all in now";
  if (type === "raise") {
    if (!L.raise) return L.why.raise ?? "Can't raise";
    to = Number(a.amount);
    if (!Number.isInteger(to)) return "Bad amount";
    if (to > L.maxTo) return `You only have $${L.maxTo} in total`;
    if (to < L.minTo) return `The minimum ${L.isBet ? "bet" : "raise"} is to $${L.minTo}`;
  }
  sec.ids.set(s.id, a.id as number);
  s.sittingOut = false;
  apply(p, s, type, to, now);
  return null;
}

// ——————————————————————— The loop ———————————————————————
export function stepPoker(p: Poker, now = Date.now()) {
  if (p.phase !== "playing" || p.paused) return;
  if (p.wait && now >= p.wait.at) {
    const w = p.wait.what;
    p.wait = null;
    if (w === "advance") advance(p, now);
    else if (w === "next" || w === "start") {
      if (seatsOf(p).filter((s) => s.stack > 0 && !s.leaving).length <= 1) endGame(p, now);
      else startHand(p, now);
    }
    return;
  }
  if (p.toAct < 0) return;
  const s = p.seats[p.toAct];
  if (!s) return;
  if (s.bot) {
    if (now >= p.botAt) {
      const d = botDecide(pokerView(p, s.seat, now), secret(p).rng, s.bot.level, s.bot.style);
      const err = act(p, s.id, { id: (secret(p).ids.get(s.id) ?? 0) + 1, turn: p.turnNo, type: d.type, amount: d.amount }, now);
      if (err) {
        botFallbacks++;
        const L = legal(p, s);
        apply(p, s, L.check ? "check" : "fold", 0, now);
      }
    }
    return;
  }
  if (p.autoAt && now >= p.autoAt) {
    const L = legal(p, s);
    if (s.sittingOut || s.leaving || s.pre.checkFold) return apply(p, s, L.check ? "check" : "fold", 0, now);
    if (s.pre.callAny) return apply(p, s, L.check ? "check" : "call", 0, now);
    p.autoAt = 0;
  }
  if (p.deadline && now >= p.deadline) {
    const L = legal(p, s);
    say(p, `${s.name} ran out of time · sitting out until they act again`);
    s.sittingOut = true;
    apply(p, s, L.check ? "check" : "fold", 0, now, true);
  }
}

// ——————————————————————— Bots (they see only what a phone would) ———————————————————————
/** Times a bot's choice was refused and replaced by check/fold (tests expect 0). */
export let botFallbacks = 0;
const rel = (v: PokerView) => v.seats.filter((s) => s && s.inHand && !s.folded && s.id !== v.me?.id).length;
/** Win chance of the bot's own hand against `opps` random hands (unknown cards drawn at random). */
export function equity(cards: Card[], board: Card[], opps: number, iters: number, rng: () => number): number {
  const known = new Set([...cards, ...board]);
  const rest = fullDeck().filter((c) => !known.has(c));
  let score = 0;
  for (let it = 0; it < iters; it++) {
    // Partial shuffle of what we need.
    const need = 5 - board.length + opps * 2;
    const pool = rest.slice();
    for (let i = 0; i < need; i++) {
      const j = i + Math.floor(rng() * (pool.length - i));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const b = [...board, ...pool.slice(0, 5 - board.length)];
    const mine = evaluate([...cards, ...b]).score;
    let best = 0,
      ties = 0,
      lost = false;
    for (let o = 0; o < opps; o++) {
      const h = pool.slice(5 - board.length + o * 2, 7 - board.length + o * 2);
      const v = evaluate([...h, ...b]).score;
      if (v > mine) {
        lost = true;
        break;
      }
      if (v === mine) ties++;
      best = Math.max(best, v);
    }
    if (!lost) score += 1 / (ties + 1);
  }
  return score / iters;
}
/**
 * A bot's choice from its own view (its two cards, the board and public chips). Hand strength
 * by simulation, pot odds, position, its style and some randomness. Always a legal action.
 */
export function botDecide(v: PokerView, rng: () => number, level: BotLevel, style: BotStyle): { type: ActionType; amount?: number } {
  const me = v.me!;
  const L = me.legal;
  if (!L) return { type: "fold" };
  const opps = Math.max(1, rel(v));
  const iters = level === "pro" ? 260 : level === "club" ? 150 : 70;
  const eq = equity(me.cards, v.board, opps, iters, rng);
  const noise = (rng() - 0.5) * (level === "rookie" ? 0.3 : level === "club" ? 0.14 : 0.06);
  const pot = v.potTotal;
  const toCall = L.call;
  const odds = toCall / Math.max(1, pot + toCall);
  // Late position (button or the seat before it) plays a little looser.
  const late = me.seat === v.button || (level !== "rookie" && v.seats.filter((s) => s?.inHand && !s.folded).length > 2 && me.seat === (v.button + 7) % 8);
  const adj = (style === "tight" ? 0.06 : style === "loose" ? -0.06 : style === "aggressive" ? -0.03 : -0.04) - (late && level !== "rookie" ? 0.03 : 0);
  const e = eq + noise;
  const fair = 1 / (opps + 1);
  const strength = e / fair; // 1 = an average hand at this table
  const raiseBar = (style === "aggressive" ? 1.35 : style === "station" ? 1.9 : style === "loose" ? 1.5 : 1.6) + adj * 2;
  const bluff = (style === "aggressive" ? 0.12 : style === "station" ? 0.01 : level === "pro" ? 0.06 : 0.03) * (late ? 1.5 : 1);
  const size = (k: number) => {
    const want = (L.isBet ? 0 : v.currentBet) + Math.max(v.bb, Math.round((pot + toCall) * k));
    return Math.max(L.minTo, Math.min(L.maxTo, Math.round(want / v.sb) * v.sb || want));
  };
  if (L.raise && (strength > raiseBar || (toCall === 0 && rng() < bluff))) {
    if (e > 0.82 && rng() < (style === "aggressive" ? 0.35 : 0.15)) return { type: "allin" };
    const to = size(strength > raiseBar + 0.6 ? 0.9 : 0.55 + rng() * 0.25);
    if (to >= L.maxTo) return { type: "allin" };
    return { type: "raise", amount: to };
  }
  if (toCall === 0) return { type: "check" };
  const margin = style === "station" ? -0.12 : style === "loose" ? -0.03 : style === "tight" ? 0.05 : 0;
  // Calling off the stack needs a real hand (except the calling station, sometimes).
  if (L.callAllIn && e < 0.45 + adj && !(style === "station" && rng() < 0.3)) return { type: "fold" };
  if (e >= odds + margin + (level === "rookie" ? 0 : 0.02)) return { type: "call" };
  return { type: "fold" };
}

// ——————————————————————— Per-viewer snapshots ———————————————————————
function seatView(s: Seat): SeatView {
  return {
    id: s.id,
    seat: s.seat,
    name: s.name,
    outfit: s.outfit,
    gear: s.gear,
    bot: !!s.bot,
    ...(s.bot ? { level: s.bot.level, style: s.bot.style } : {}),
    ...(s.screen ? { screen: true as const } : {}),
    stack: s.stack,
    bet: s.bet,
    committed: s.committed,
    inHand: s.inHand,
    folded: s.folded,
    allIn: s.allIn,
    sittingOut: s.sittingOut,
    sitOutNext: s.sitOutNext,
    away: !s.bot && !s.connected,
    leaving: s.leaving,
    cards: s.inHand && !s.folded ? 2 : 0,
    shown: s.shown ? [...s.shown] : null,
    last: s.last,
    won: s.won,
    busted: s.busted,
  };
}
/**
 * The snapshot one viewer may see. `seat`: the viewer's own seat number (a phone, or a screen whose
 * player took a seat there), or null for the TV, a spectator display or anyone else. Only that seat's hole cards are added; every other
 * seat carries a card count and, only after the rules turn them up, `shown`.
 */
export function pokerView(p: Poker, seat: number | null, now = Date.now()): PokerView {
  const sec = secret(p);
  const inHand = seatsOf(p).filter((s) => s.inHand);
  const pots = p.street === "done" && p.result ? p.result.pots : buildPots(inHand.map((s) => ({ seat: s.seat, amount: s.committed - s.bet, folded: s.folded })));
  const own = seat !== null ? p.seats[seat] : null;
  let me: PokerView["me"] = null;
  if (own) {
    const cards = [...(sec.hole.get(own.id) ?? [])];
    let hand = "";
    if (cards.length === 2 && p.board.length >= 3) hand = evaluate([...cards, ...p.board]).label;
    else if (cards.length === 2 && rankOf(cards[0]) === rankOf(cards[1])) hand = `Pair of ${plural(rankOf(cards[0]))}`;
    const acct = sec.accounts.get(own.id);
    me = {
      seat: own.seat,
      id: own.id,
      cards,
      legal: p.phase === "playing" && !p.paused && p.toAct === own.seat ? legal(p, own) : null,
      pre: { ...own.pre },
      hand,
      stats: acct ? statsFor(acct) : null,
    };
  }
  const n = p.options.blindEvery;
  return {
    phase: p.phase,
    mode: p.mode,
    options: { ...p.options },
    handNo: p.handNo,
    street: p.street,
    seats: p.seats.map((s) => (s ? seatView(s) : null)),
    board: [...p.board],
    button: p.button,
    sbSeat: p.sbSeat,
    bbSeat: p.bbSeat,
    sb: p.sb,
    bb: p.bb,
    level: p.level,
    nextLevelIn: n > 0 && p.handNo > 0 ? n - ((p.handNo - 1) % n) : 0,
    toAct: p.toAct,
    deadline: p.deadline,
    turnNo: p.turnNo,
    currentBet: p.currentBet,
    minRaise: p.minRaise,
    pots,
    potTotal: inHand.reduce((a, s) => a + s.committed, 0),
    log: [...p.log],
    result: p.result,
    standings: p.standings,
    message: p.paused ? "Paused" : p.message,
    paused: p.paused,
    event: p.event,
    time: (now - p.startedAt) / 1000,
    me,
  };
}

// ——————————————————————— Tests and smoke tests only ———————————————————————
/** Force the next hand's cards (tests, and the smoke test when the server runs with POKER_TEST=1). */
export function forceNextHand(p: Poker, f: { bySeat?: Record<number, unknown>; board?: unknown }) {
  const bySeat: Record<number, Card[]> = {};
  for (const [k, v] of Object.entries(f.bySeat ?? {})) if (Array.isArray(v) && v.every(isCard)) bySeat[Number(k)] = v.slice(0, 2);
  const board = Array.isArray(f.board) && f.board.length === 5 && f.board.every(isCard) ? (f.board as Card[]) : [];
  const all = [...Object.values(bySeat).flat(), ...board];
  if (new Set(all).size !== all.length) throw Error("Duplicate forced cards");
  secret(p).forced = { bySeat, board };
}
/** Tests only: the hidden state, to check that no snapshot leaks it. */
export function testSecrets(p: Poker) {
  const s = secret(p);
  return { deck: [...s.deck], hole: new Map([...s.hole].map(([k, v]) => [k, [...v]])) };
}

// ——————————————————————— Light per-account stats (no chips are ever kept) ———————————————————————
const DIR = process.env.DATA_DIR || "data";
const FILE = join(DIR, "poker-stats.json");
let stats: Record<string, PokerStats> | null = null;
function loadStats() {
  if (stats) return stats;
  try {
    stats = JSON.parse(readFileSync(FILE, "utf8")) || {};
  } catch {
    stats = {};
  }
  return stats!;
}
export function statsFor(account: string): PokerStats {
  return { ...(loadStats()[account] ?? { hands: 0, won: 0, biggestPot: 0 }) };
}
function recordStats(account: string, won: boolean, amount: number) {
  const all = loadStats();
  const s = (all[account] ??= { hands: 0, won: 0, biggestPot: 0 });
  s.hands++;
  if (won) s.won++;
  s.biggestPot = Math.max(s.biggestPot, amount);
  try {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(FILE + ".tmp", JSON.stringify(all), { mode: 0o600 });
    renameSync(FILE + ".tmp", FILE);
  } catch (e) {
    console.error("[poker] could not save stats:", e instanceof Error ? e.message : "error");
  }
}

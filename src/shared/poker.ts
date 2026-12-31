/**
 * Sportle Poker: shared No-limit Texas Hold'em pieces used by the server, the TV and the phone.
 * Cards, the hand evaluator (with its "Full House, Kings over 7s" labels), pots and side pots, the
 * legal-action rules for a seat, the public snapshot types, and the phone's optional motion
 * gestures (GestureReader) and tilt-to-peek. No randomness lives here: the server shuffles with
 * node:crypto (src/server/poker.ts) and is the only place that knows the deck and hole cards.
 *
 * Play chips only: no real money, no purchases, no prizes.
 */

export const RANKS = "23456789TJQKA";
export const SUITS = "shdc";
/** A card: rank character + suit character, e.g. "As", "Td", "7c". */
export type Card = string;
export const MAX_SEATS = 8;
export const MIN_SEATS = 2;

export const fullDeck = (): Card[] => {
  const d: Card[] = [];
  for (const s of SUITS) for (const r of RANKS) d.push(r + s);
  return d;
};
export const isCard = (c: unknown): c is Card => typeof c === "string" && c.length === 2 && RANKS.includes(c[0]) && SUITS.includes(c[1]);
export const rankOf = (c: Card) => RANKS.indexOf(c[0]) + 2;
export const suitOf = (c: Card) => c[1];
export const SUIT_SYMBOL: Record<string, string> = { s: "♠", h: "♥", d: "♦", c: "♣" };
export const SUIT_NAME: Record<string, string> = { s: "spades", h: "hearts", d: "diamonds", c: "clubs" };
export const RANK_LABEL = (r: number) => (r === 14 ? "A" : r === 13 ? "K" : r === 12 ? "Q" : r === 11 ? "J" : r === 10 ? "10" : String(r));
/** "A♠", "10♥". */
export const cardText = (c: Card) => RANK_LABEL(rankOf(c)) + SUIT_SYMBOL[c[1]];

// ——————————————————————— Hand evaluation ———————————————————————
export const CATEGORY = ["High Card", "Pair", "Two Pair", "Three of a Kind", "Straight", "Flush", "Full House", "Four of a Kind", "Straight Flush"] as const;
export type HandValue = {
  /** Comparable: higher wins, equal splits. */
  score: number;
  /** 0 high card … 8 straight flush. */
  cat: number;
  /** The ranks that decide ties, most important first (a straight's top card only). */
  ranks: number[];
  /** The best five cards, in the order they matter. */
  best: Card[];
  /** e.g. "Full House, Kings over 7s". */
  label: string;
};
const one = (r: number) => (r === 14 ? "Ace" : r === 13 ? "King" : r === 12 ? "Queen" : r === 11 ? "Jack" : r === 10 ? "10" : String(r));
/** Plural rank names: Aces, Kings, … 10s, 7s. */
export const plural = (r: number) => (r >= 11 ? one(r) + "s" : r === 6 ? "6s" : String(r) + "s");
const highName = (r: number) => (r >= 11 || r === 10 ? one(r) : String(r));
export function labelOf(cat: number, ranks: number[]): string {
  switch (cat) {
    case 8:
      return ranks[0] === 14 ? "Royal Flush" : `Straight Flush, ${highName(ranks[0])} high`;
    case 7:
      return `Four of a Kind, ${plural(ranks[0])}`;
    case 6:
      return `Full House, ${plural(ranks[0])} over ${plural(ranks[1])}`;
    case 5:
      return `Flush, ${highName(ranks[0])} high`;
    case 4:
      return `Straight, ${highName(ranks[0])} high`;
    case 3:
      return `Three of a Kind, ${plural(ranks[0])}`;
    case 2:
      return `Two Pair, ${plural(ranks[0])} and ${plural(ranks[1])}`;
    case 1:
      return `Pair of ${plural(ranks[0])}`;
    default:
      return `High Card, ${highName(ranks[0])}`;
  }
}
/** Evaluate exactly five cards. */
export function eval5(cards: Card[]): HandValue {
  const rs = cards.map(rankOf);
  const counts = new Map<number, number>();
  for (const r of rs) counts.set(r, (counts.get(r) ?? 0) + 1);
  // Groups: by count, then rank (both descending).
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const flush = cards.every((c) => c[1] === cards[0][1]);
  const uniq = [...new Set(rs)].sort((a, b) => b - a);
  let straightHigh = 0;
  if (uniq.length === 5) {
    if (uniq[0] - uniq[4] === 4) straightHigh = uniq[0];
    else if (uniq[0] === 14 && uniq[1] === 5 && uniq[4] === 2) straightHigh = 5; // the wheel A-2-3-4-5
  }
  let cat: number;
  let ranks: number[];
  if (straightHigh && flush) {
    cat = 8;
    ranks = [straightHigh];
  } else if (groups[0][1] === 4) {
    cat = 7;
    ranks = [groups[0][0], groups[1][0]];
  } else if (groups[0][1] === 3 && groups[1][1] === 2) {
    cat = 6;
    ranks = [groups[0][0], groups[1][0]];
  } else if (flush) {
    cat = 5;
    ranks = uniq;
  } else if (straightHigh) {
    cat = 4;
    ranks = [straightHigh];
  } else if (groups[0][1] === 3) {
    cat = 3;
    ranks = groups.map((g) => g[0]);
  } else if (groups[0][1] === 2 && groups[1][1] === 2) {
    cat = 2;
    ranks = groups.map((g) => g[0]);
  } else if (groups[0][1] === 2) {
    cat = 1;
    ranks = groups.map((g) => g[0]);
  } else {
    cat = 0;
    ranks = uniq;
  }
  let score = cat;
  for (let i = 0; i < 5; i++) score = score * 15 + (ranks[i] ?? 0);
  // Best five in the order they matter (for a straight: high to low, the wheel's ace last).
  const order = (c: Card) => {
    const r = rankOf(c);
    if (cat === 4 || cat === 8) return straightHigh === 5 && r === 14 ? 1 : r;
    return counts.get(r)! * 100 + r;
  };
  const best = [...cards].sort((a, b) => order(b) - order(a) || SUITS.indexOf(a[1]) - SUITS.indexOf(b[1]));
  return { score, cat, ranks, best, label: labelOf(cat, ranks) };
}
/** The best five-card hand from five to seven cards. */
export function evaluate(cards: Card[]): HandValue {
  if (cards.length < 5) throw Error("Need at least five cards");
  if (cards.length === 5) return eval5(cards);
  let top: HandValue | null = null;
  const n = cards.length;
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let c = b + 1; c < n; c++)
        for (let d = c + 1; d < n; d++)
          for (let e = d + 1; e < n; e++) {
            const v = eval5([cards[a], cards[b], cards[c], cards[d], cards[e]]);
            if (!top || v.score > top.score) top = v;
          }
  return top!;
}

// ——————————————————————— Pots ———————————————————————
export type Pot = { amount: number; /** Seat numbers that can win it. */ eligible: number[] };
/**
 * Main pot and side pots from what each seat put in this hand. Folded chips stay in the pots they
 * reached but folded seats can't win. Pots with the same eligible seats are merged.
 */
export function buildPots(contribs: { seat: number; amount: number; folded: boolean }[]): Pot[] {
  const levels = [...new Set(contribs.filter((c) => !c.folded && c.amount > 0).map((c) => c.amount))].sort((a, b) => a - b);
  const pots: Pot[] = [];
  let prev = 0;
  for (const level of levels) {
    let amount = 0;
    for (const c of contribs) amount += Math.max(0, Math.min(c.amount, level) - Math.min(c.amount, prev));
    const eligible = contribs.filter((c) => !c.folded && c.amount >= level).map((c) => c.seat).sort((a, b) => a - b);
    const last = pots[pots.length - 1];
    if (last && last.eligible.join() === eligible.join()) last.amount += amount;
    else if (amount > 0) pots.push({ amount, eligible });
    prev = level;
  }
  // Folded chips above the highest live contribution (can only happen with uncalled bets that were
  // not returned yet) go to the last pot.
  let extra = 0;
  for (const c of contribs) extra += Math.max(0, c.amount - prev);
  if (extra && pots.length) pots[pots.length - 1].amount += extra;
  return pots;
}
/**
 * Split one pot between tied winners: equal shares, then the odd chips one at a time to the
 * winners in seat order starting from the first seat left of the button.
 */
export function splitPot(amount: number, winners: number[], button: number, seats = MAX_SEATS): Map<number, number> {
  const out = new Map<number, number>();
  const share = Math.floor(amount / winners.length);
  for (const w of winners) out.set(w, share);
  let odd = amount - share * winners.length;
  const order = [...winners].sort((a, b) => ((a - button - 1 + seats * 2) % seats) - ((b - button - 1 + seats * 2) % seats));
  for (let i = 0; odd > 0; i = (i + 1) % order.length, odd--) out.set(order[i], out.get(order[i])! + 1);
  return out;
}

// ——————————————————————— Legal actions ———————————————————————
export type ActionType = "fold" | "check" | "call" | "raise" | "allin";
export type Legal = {
  fold: boolean;
  check: boolean;
  /** Chips a call adds (0 when there's nothing to call). */
  call: number;
  /** A call that puts the seat all in. */
  callAllIn: boolean;
  raise: boolean;
  /** "Raise to" limits for this street's total bet (a bet when nothing is bet yet). */
  minTo: number;
  maxTo: number;
  /** Raise is a bet (nothing bet yet this street). */
  isBet: boolean;
  allIn: boolean;
  /** Why an action is not available, for the phone's disabled buttons. */
  why: { check?: string; call?: string; raise?: string };
};
/**
 * What a seat may do now. `reopened`: there has been a full bet or raise since this seat last
 * acted (an all-in for less than a full raise doesn't reopen the betting). `othersCanAct`: some
 * other live seat still has chips (raising is pointless against only all-in players).
 */
export function legalFor(s: { stack: number; bet: number; currentBet: number; minRaise: number; bb: number; reopened: boolean; othersCanAct: boolean }): Legal {
  const owe = Math.max(0, s.currentBet - s.bet);
  const call = Math.min(owe, s.stack);
  const maxTo = s.bet + s.stack;
  const isBet = s.currentBet === 0;
  const fullMin = isBet ? Math.max(s.bb, 1) : s.currentBet + Math.max(s.minRaise, s.bb);
  const canRaise = s.reopened && s.othersCanAct && maxTo > s.currentBet && s.stack > owe;
  const why: Legal["why"] = {};
  if (owe > 0) why.check = `Can't check, the bet is $${s.currentBet}` + (s.bet ? ` (you have $${s.bet} in)` : "");
  if (owe === 0) why.call = "Nothing to call";
  if (!canRaise)
    why.raise = s.stack <= owe ? "Not enough chips to raise" : !s.othersCanAct ? "Everyone else is all in" : !s.reopened ? "The betting wasn't reopened (a short all-in)" : "Can't raise";
  return {
    fold: true,
    check: owe === 0,
    call,
    callAllIn: owe > 0 && call >= s.stack,
    raise: canRaise,
    minTo: canRaise ? Math.min(fullMin, maxTo) : 0,
    maxTo: canRaise ? maxTo : 0,
    isBet,
    allIn: s.stack > 0 && (canRaise || owe > 0),
    why,
  };
}

// ——————————————————————— Snapshot types (what clients see) ———————————————————————
export type BotLevel = "rookie" | "club" | "pro";
export type BotStyle = "tight" | "loose" | "aggressive" | "station";
export const BOT_STYLES: { id: BotStyle; name: string }[] = [
  { id: "tight", name: "Tight" },
  { id: "loose", name: "Loose" },
  { id: "aggressive", name: "Aggressive" },
  { id: "station", name: "Calling station" },
];
export type PokerMode = "local" | "bots" | "online";
export type Street = "waiting" | "preflop" | "flop" | "turn" | "river" | "showdown" | "done";
export type LastAction = { kind: "fold" | "check" | "call" | "bet" | "raise" | "allin" | "sb" | "bb" | "timeout"; amount: number; n: number };
export type SeatView = {
  id: string;
  seat: number;
  name: string;
  outfit: string;
  gear: { paddle: number; shoes: number; eyes: number };
  bot: boolean;
  /** Played from a computer's own screen, with no phone. */
  screen?: true;
  level?: BotLevel;
  style?: BotStyle;
  stack: number;
  /** Chips in front this street. */
  bet: number;
  /** Chips put in this hand. */
  committed: number;
  inHand: boolean;
  folded: boolean;
  allIn: boolean;
  sittingOut: boolean;
  sitOutNext: boolean;
  away: boolean;
  leaving: boolean;
  /** How many hole cards this seat holds (backs only: never which). */
  cards: number;
  /** Hole cards turned face up at showdown (or an all-in runout), else null. */
  shown: Card[] | null;
  last: LastAction | null;
  /** Chips won in the last finished hand. */
  won: number;
  busted: boolean;
};
export type HandResult = {
  hand: number;
  byFold: boolean;
  awards: { seat: number; amount: number; pot: number }[];
  /** Hands shown at showdown with their label and best five (winners marked). */
  hands: { seat: number; label: string; best: Card[]; win: boolean }[];
  /** Seats that mucked at showdown (cards never shown). */
  mucked: number[];
  pots: Pot[];
};
export type PokerOptions = {
  stack: number;
  sb: number;
  bb: number;
  /** Raise the blinds every N hands (0 = never). */
  blindEvery: number;
  /** Seconds to act (0 = no timer). */
  timer: number;
  botLevel: BotLevel;
  /** Fill empty seats with bots when the game starts (up to `botSeats` total seats). */
  fillBots: boolean;
};
export const DEFAULT_OPTIONS: PokerOptions = { stack: 1000, sb: 10, bb: 20, blindEvery: 0, timer: 30, botLevel: "club", fillBots: false };
export const STACKS = [500, 1000, 2000, 5000];
export const TIMERS = [0, 15, 30, 45, 60];
export const BLIND_EVERY = [0, 5, 10, 15];
/** Blind levels for increases, as multiples of the starting big blind. */
export const BLIND_STEPS = [1, 1.5, 2.5, 4, 6, 10, 15, 25, 40, 60, 100];
export type Standing = { seat: number; id: string; name: string; stack: number; place: number; bot: boolean };
export type PokerStats = { hands: number; won: number; biggestPot: number };
export type Me = {
  seat: number;
  id: string;
  cards: Card[];
  legal: Legal | null;
  pre: { checkFold: boolean; callAny: boolean };
  /** The seat's own best hand right now (from its own cards and the board), when it has one. */
  hand: string;
  stats: PokerStats | null;
};
export type PokerView = {
  phase: "lobby" | "playing" | "over";
  mode: PokerMode;
  options: PokerOptions;
  handNo: number;
  street: Street;
  seats: (SeatView | null)[];
  board: Card[];
  button: number;
  sbSeat: number;
  bbSeat: number;
  sb: number;
  bb: number;
  level: number;
  /** Hands until the blinds go up (0 = no increases). */
  nextLevelIn: number;
  toAct: number;
  /** Server epoch ms when the seat to act runs out of time (0 = no timer). */
  deadline: number;
  turnNo: number;
  currentBet: number;
  minRaise: number;
  pots: Pot[];
  potTotal: number;
  log: string[];
  result: HandResult | null;
  standings: Standing[];
  message: string;
  paused: boolean;
  event: number;
  time: number;
  me: Me | null;
};

/** Short words for a last action ("RAISE TO $120"). */
export function actionWords(a: LastAction): string {
  switch (a.kind) {
    case "fold":
      return "FOLD";
    case "check":
      return "CHECK";
    case "call":
      return `CALL $${a.amount}`;
    case "bet":
      return `BET $${a.amount}`;
    case "raise":
      return `RAISE TO $${a.amount}`;
    case "allin":
      return "ALL IN!";
    case "sb":
      return `SMALL BLIND $${a.amount}`;
    case "bb":
      return `BIG BLIND $${a.amount}`;
    case "timeout":
      return "TIME";
  }
}

// ——————————————————————— Phone gestures (optional, off by default) ———————————————————————
/**
 * One motion sample from the phone: acceleration without gravity (m/s²), acceleration with
 * gravity (m/s², to tell face up from face down) and rotation rate (deg/s, W3C names: alpha about
 * the screen normal z, beta about x, gamma about y), at time t (ms).
 */
export type MotionSample = { t: number; ax: number; ay: number; az: number; gx: number; gy: number; gz: number; ra: number; rb: number; rg: number };
export type Gesture = "check" | "fold" | "allin";
/**
 * Reads three deliberate gestures and nothing else:
 *  - two sharp taps with the phone lying face down → check;
 *  - a quick flick of the top edge away from you (fast turn about the phone's x axis) → fold;
 *  - a firm push straight forward (along the phone's top edge, without turning) → all-in.
 * Thresholds are strict and each needs a short, sharp shape with quiet before it, so picking the
 * phone up, putting it down, walking or tilting to peek never match. Fold and all-in still need a
 * confirm tap on the phone. A 1.5 s rest follows every gesture.
 */
export class GestureReader {
  static TAP_G = 7; // m/s² spike on a tap (face down on a table)
  static TAP_GAP = [90, 550]; // ms between the two taps
  static FLICK_RATE = 420; // deg/s about the phone's x axis
  static PUSH_ACC = 11; // m/s² along the phone's top edge
  static TURN_MAX = 120; // deg/s: a push turns little
  static QUIET_MS = 250; // quiet before a flick or push
  static REST_MS = 1500;
  private faceDownSince = -1;
  private lastTapAt = -1e9;
  private tapPeakAt = -1e9;
  private quietSince = -1;
  private restUntil = -1e9;
  private flickStart = -1;
  private pushStart = -1;
  reset() {
    this.faceDownSince = -1;
    this.lastTapAt = -1e9;
    this.tapPeakAt = -1e9;
    this.quietSince = -1;
    this.flickStart = -1;
    this.pushStart = -1;
  }
  feed(s: MotionSample): Gesture | null {
    const t = s.t;
    if (t < this.restUntil) return null;
    const lin = Math.hypot(s.ax, s.ay, s.az);
    const turn = Math.hypot(s.ra, s.rb, s.rg);
    // Face down: gravity along −z of the screen (lying screen-down on the table).
    const down = s.gz < -8.2 && Math.abs(s.gx) < 3 && Math.abs(s.gy) < 3;
    if (down) {
      if (this.faceDownSince < 0) this.faceDownSince = t;
    } else this.faceDownSince = -1;
    // ——— Double tap face down: two short z spikes with the phone otherwise still ———
    if (down && t - this.faceDownSince > 300 && turn < 60) {
      if (Math.abs(s.az) > GestureReader.TAP_G && t - this.tapPeakAt > GestureReader.TAP_GAP[0] * 0.8) {
        this.tapPeakAt = t;
        const gap = t - this.lastTapAt;
        if (gap >= GestureReader.TAP_GAP[0] && gap <= GestureReader.TAP_GAP[1]) return this.fire(t, "check");
        this.lastTapAt = t;
      }
      return null;
    }
    // Everything else happens face up, in the hand.
    if (s.gz < 2) {
      this.quietSince = -1;
      this.flickStart = this.pushStart = -1;
      return null;
    }
    const quiet = lin < 1.5 && turn < 40;
    if (quiet) {
      if (this.quietSince < 0) this.quietSince = t;
    }
    const calmBefore = this.quietSince >= 0 && t - this.quietSince >= GestureReader.QUIET_MS;
    // ——— Flick: a fast turn of the top edge away (beta rate negative), short and mostly about x ———
    if (Math.abs(s.rb) > GestureReader.FLICK_RATE * 0.5 && Math.abs(s.rb) > 1.6 * Math.hypot(s.ra, s.rg)) {
      if (this.flickStart < 0 && calmBefore) this.flickStart = t;
      if (this.flickStart >= 0 && -s.rb > GestureReader.FLICK_RATE && t - this.flickStart < 220) return this.fire(t, "fold");
    } else if (this.flickStart >= 0 && t - this.flickStart > 220) this.flickStart = -1;
    // ——— Push: strong acceleration along the phone's top edge (+y), little turning ———
    if (s.ay > GestureReader.PUSH_ACC * 0.5 && turn < GestureReader.TURN_MAX && Math.abs(s.ay) > 2 * Math.hypot(s.ax, s.az)) {
      if (this.pushStart < 0 && calmBefore) this.pushStart = t;
      if (this.pushStart >= 0 && s.ay > GestureReader.PUSH_ACC && t - this.pushStart < 260) return this.fire(t, "allin");
    } else if (this.pushStart >= 0 && t - this.pushStart > 260) this.pushStart = -1;
    if (!quiet && !(this.flickStart >= 0 || this.pushStart >= 0)) this.quietSince = -1;
    return null;
  }
  private fire(t: number, g: Gesture): Gesture {
    this.restUntil = t + GestureReader.REST_MS;
    this.reset();
    return g;
  }
}
/**
 * Tilt to peek (optional): cards show while the phone is lifted up toward you, i.e. its screen
 * tilted up past ~62° from flat (W3C beta), and hide again below ~50° (hysteresis), or when the
 * phone lies flat or faces away.
 */
export class PeekTilt {
  showing = false;
  feed(beta: number, gamma: number): boolean {
    const b = Math.abs(beta);
    if (Math.abs(gamma) > 50 || beta < 0) this.showing = false;
    else if (!this.showing && b > 62 && b < 115) this.showing = true;
    else if (this.showing && (b < 50 || b > 125)) this.showing = false;
    return this.showing;
  }
}

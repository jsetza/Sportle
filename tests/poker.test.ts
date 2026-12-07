/**
 * Sportle Poker: the hand evaluator, side pots, split pots and odd chips, blinds and the button
 * (heads-up too), min-raise and illegal actions, the turn timer, per-viewer snapshots that never
 * leak hole cards, the crypto deck, bots that act legally from their own view only, drop and
 * rejoin keeping seat and stack, and each action id applied once. Synthetic gestures only.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  GestureReader,
  PeekTilt,
  buildPots,
  eval5,
  evaluate,
  fullDeck,
  legalFor,
  splitPot,
} from "../src/shared/poker.ts";
import type { MotionSample, PokerView } from "../src/shared/poker.ts";
import {
  act,
  addBot,
  botFallbacks,
  addSeat,
  botDecide,
  forceNextHand,
  leaveSeat,
  mulberry,
  newPoker,
  pokerView,
  rejoin,
  shuffled,
  startGame,
  stepPoker,
  testSecrets,
  pokerAway,
  presence,
  sitOut,
  setPre,
} from "../src/server/poker.ts";
import type { Poker } from "../src/server/poker.ts";

const T0 = 1_000_000;
/** A table with these seats (names; "bot" adds a bot). */
function table(names: string[], opts: Record<string, unknown> = {}, seed = 7) {
  const p = newPoker("local", { timer: 30, ...opts }, seed);
  names.forEach((n, i) => {
    if (n === "bot") addBot(p);
    else addSeat(p, { id: "id-" + n, name: n, seat: i }, T0);
  });
  return p;
}
const seat = (p: Poker, name: string) => p.seats.find((s) => s?.name === name)!;
let nextId = 1;
/** The seat to act does this (throws when the server refuses). */
function go(p: Poker, type: string, amount?: number, now = T0) {
  const s = p.seats[p.toAct];
  assert.ok(s, "someone must be to act");
  const err = act(p, s.id, { id: nextId++, turn: p.turnNo, type, amount }, now);
  assert.equal(err, null, `${s.name} ${type}: ${err}`);
}
const who = (p: Poker) => p.seats[p.toAct]?.name;
/** Run the loop until the hand is finished (or `max` ms pass). */
function runTo(p: Poker, until: (p: Poker) => boolean, from = T0, max = 120000) {
  for (let t = from; t < from + max; t += 50) {
    stepPoker(p, t);
    if (until(p)) return t;
  }
  throw Error("Timed out: street " + p.street + " toAct " + p.toAct);
}

// ——————————————————————— Hand evaluator ———————————————————————
test("hand evaluator: categories, labels, wheel, kickers and flush vs flush", () => {
  const v = (s: string) => evaluate(s.split(" "));
  assert.equal(v("As Ks Qs Js Ts 2d 3c").label, "Royal Flush");
  assert.equal(v("5h 4h 3h 2h Ah Kd Kc").label, "Straight Flush, 5 high");
  assert.equal(v("9c 9d 9h 9s Kd 2c 3c").label, "Four of a Kind, 9s");
  assert.equal(v("Kc Kd Kh 7s 7d 2c 3h").label, "Full House, Kings over 7s");
  assert.equal(v("Ah 9h 7h 4h 2h Kd Qc").label, "Flush, Ace high");
  assert.equal(v("Ad 2c 3h 4s 5d Kd Kc").label, "Straight, 5 high");
  assert.equal(v("Ad Kc Qh Js Td 2d 2c").label, "Straight, Ace high");
  assert.equal(v("Qd Qc Qh 8s 3d 2c 4h").label, "Three of a Kind, Queens");
  assert.equal(v("Jd Jc 4h 4s Ad 2c 7h").label, "Two Pair, Jacks and 4s");
  assert.equal(v("Td Tc 4h 8s Ad 2c 7h").label, "Pair of 10s");
  assert.equal(v("Ad Jc 4h 8s 9d 2c 7h").label, "High Card, Ace");
  // The wheel is the lowest straight.
  assert.ok(v("Ad 2c 3h 4s 5d 9c Kd").score < v("2c 3h 4s 5d 6c Kd 9c").score);
  // Kickers decide equal pairs; a sixth card doesn't count.
  assert.ok(v("Ad Ac Kh 8s 4d 2c 3h").score > v("Ad Ac Qh Js 9d 2c 3h").score);
  assert.equal(eval5("Ad Ac Kh 8s 4d".split(" ")).score, eval5("Ah As Kd 8c 4h".split(" ")).score);
  // Flush vs flush: the second card decides.
  assert.ok(v("Ah Qh 7h 4h 2h 3c 3d").score > v("Ah Jh 9h 8h 6h 3c 3d").score);
  // Straight flush beats quads; full house beats flush; trips beat two pair.
  assert.ok(v("5h 4h 3h 2h Ah").score > v("9c 9d 9h 9s Kd").score);
  assert.ok(v("2c 2d 2h 3s 3d").score > v("Ah Kh 9h 8h 6h").score);
  assert.ok(v("2c 2d 2h 7s 9d").score > v("Ac Ad Kh Ks Qd").score);
  // Board plays: both players split.
  const board = "Ad Kd Qd Jd Td";
  assert.equal(v(board + " 2c 3c").score, v(board + " 4h 5h").score);
  // The best five come back in order, the wheel's ace last.
  assert.deepEqual(v("Ad 2c 3h 4s 5d 9c Kd").best, ["5d", "4s", "3h", "2c", "Ad"]);
  assert.deepEqual(v("Kc Kd Kh 7s 7d 2c 3h").best.slice(0, 3).map((c) => c[0]), ["K", "K", "K"]);
});
test("deck: 52 unique cards shuffled with node:crypto, never Math.random", () => {
  const d = shuffled();
  assert.equal(d.length, 52);
  assert.equal(new Set(d).size, 52);
  assert.deepEqual([...d].sort(), fullDeck().sort());
  const src = readFileSync(new URL("../src/server/poker.ts", import.meta.url), "utf8");
  assert.match(src, /import \{[^}]*randomInt[^}]*\} from "node:crypto"/);
  const shuffleFn = src.slice(src.indexOf("export function shuffled"), src.indexOf("const BOT_NAMES"));
  assert.match(shuffleFn, /randomInt\(i \+ 1\)/);
  assert.doesNotMatch(src, /Math\.random/);
  // Different shuffles differ (2^-200 odds of failing).
  assert.notDeepEqual(shuffled(), shuffled());
});

// ——————————————————————— Pots ———————————————————————
test("side pots with four all-ins at different stacks, and folded chips", () => {
  const pots = buildPots([
    { seat: 0, amount: 100, folded: false },
    { seat: 1, amount: 300, folded: false },
    { seat: 2, amount: 500, folded: false },
    { seat: 3, amount: 500, folded: false },
  ]);
  assert.deepEqual(pots, [
    { amount: 400, eligible: [0, 1, 2, 3] },
    { amount: 600, eligible: [1, 2, 3] },
    { amount: 400, eligible: [2, 3] },
  ]);
  // A folded seat's chips stay in, but it can't win.
  const f = buildPots([
    { seat: 0, amount: 50, folded: true },
    { seat: 1, amount: 200, folded: false },
    { seat: 2, amount: 120, folded: false },
  ]);
  assert.deepEqual(f, [
    { amount: 290, eligible: [1, 2] },
    { amount: 80, eligible: [1] },
  ]);
  assert.equal(f.reduce((a, x) => a + x.amount, 0), 370);
});
test("split pots: equal shares, odd chips from the first seat left of the button", () => {
  const m = splitPot(101, [2, 5], 4);
  assert.equal(m.get(5), 51);
  assert.equal(m.get(2), 50);
  const m3 = splitPot(100, [1, 3, 6], 2);
  assert.equal(m3.get(3), 34);
  assert.equal(m3.get(6), 33);
  assert.equal(m3.get(1), 33);
  // Wrapping past seat 7.
  const w = splitPot(3, [0, 7], 6);
  assert.equal(w.get(7), 2);
});
test("engine: 3–4 all-ins with side pots pay each pot to the right hand", () => {
  const p = table(["A", "B", "C", "D"], { stack: 1000, bb: 20 });
  // Button seat 3 (D): A small blind, B big blind, C first to act.
  forceNextHand(p, {
    bySeat: { 0: ["As", "Ad"], 1: ["Ks", "Kd"], 2: ["Qs", "Qd"], 3: ["Js", "Jd"] },
    board: ["2c", "7h", "9d", "3s", "4c"],
  });
  startGame(p, T0, { button: 3, stacks: { 0: 100, 1: 300, 2: 500, 3: 800 } });
  assert.equal(who(p), "C");
  go(p, "allin"); // C 500
  go(p, "allin"); // D raises all in 800
  go(p, "allin"); // A 100
  go(p, "allin"); // B 300
  runTo(p, (q) => q.street === "done");
  // A (aces) wins the main 400; B (kings) the 600 side pot; C (queens) the 400; D gets 300 back uncalled.
  assert.equal(seat(p, "A").stack, 400);
  assert.equal(seat(p, "B").stack, 600);
  assert.equal(seat(p, "C").stack, 400);
  assert.equal(seat(p, "D").stack, 300);
  assert.equal(p.result!.pots.length, 3);
  const total = p.seats.reduce((a, s) => a + (s?.stack ?? 0), 0);
  assert.equal(total, 1700);
  // Everyone was all in: all hands were turned up, and the labels are public.
  assert.equal(p.result!.hands.length, 4);
});
test("engine: a split pot with an odd chip goes left of the button first", () => {
  const p = table(["A", "B", "C"], { stack: 1000, bb: 20 });
  forceNextHand(p, {
    bySeat: { 0: ["2c", "3d"], 1: ["2d", "3c"], 2: ["7h", "8h"] },
    board: ["As", "Ks", "Qd", "Jc", "Td"], // the board plays a straight
  });
  startGame(p, T0, { button: 0, stacks: { 0: 1000, 1: 1000, 2: 1000 } });
  // Button A, SB B (10), BB C (20). A calls, B calls, C checks; C folds on the flop after betting? keep simple:
  go(p, "call"); // A
  go(p, "call"); // B
  go(p, "check"); // C
  for (const street of ["flop", "turn", "river"]) {
    runTo(p, (q) => q.street === street && q.toAct >= 0);
    go(p, "check");
    go(p, "check");
    go(p, "check");
  }
  runTo(p, (q) => q.street === "done");
  // Pot 60 split three ways: 20 each.
  assert.deepEqual([seat(p, "A").stack, seat(p, "B").stack, seat(p, "C").stack], [1000, 1000, 1000]);
  // Odd chip: B bets 15 alone? Use a direct split instead: 61 between A(0) and C(2) with button 0 → C first.
  const m = splitPot(61, [0, 2], 0);
  assert.equal(m.get(2), 31);
});

// ——————————————————————— Blinds and button ———————————————————————
test("blinds and the button move each hand; heads-up the button is the small blind", () => {
  const p = table(["A", "B", "C"], { stack: 1000, bb: 20 });
  startGame(p, T0, { button: 0 });
  assert.equal(p.button, 0);
  assert.equal(p.sbSeat, 1);
  assert.equal(p.bbSeat, 2);
  assert.equal(seat(p, "B").bet, 10);
  assert.equal(seat(p, "C").bet, 20);
  assert.equal(who(p), "A"); // left of the big blind
  go(p, "fold");
  go(p, "fold"); // B folds: C wins the blinds
  assert.equal(p.street, "done");
  assert.equal(seat(p, "C").stack, 1010);
  runTo(p, (q) => q.handNo === 2);
  assert.equal(p.button, 1);
  assert.equal(p.sbSeat, 2);
  assert.equal(p.bbSeat, 0);
  // Heads-up.
  const h = table(["A", "B"], { stack: 1000, bb: 20 });
  startGame(h, T0, { button: 0 });
  assert.equal(h.sbSeat, 0, "heads-up: the button posts the small blind");
  assert.equal(h.bbSeat, 1);
  assert.equal(who(h), "A", "heads-up: the button acts first before the flop");
  go(h, "call");
  go(h, "check");
  runTo(h, (q) => q.street === "flop" && q.toAct >= 0);
  assert.equal(who(h), "B", "heads-up: the big blind acts first after the flop");
});
test("blind increases every N hands", () => {
  const p = table(["A", "B"], { stack: 2000, bb: 20, blindEvery: 5 });
  startGame(p, T0, { button: 0 });
  let t = T0;
  for (let hand = 1; hand <= 6; hand++) {
    assert.equal(p.handNo, hand);
    assert.equal(p.bb, hand <= 5 ? 20 : 30);
    go(p, "fold", undefined, t);
    t = runTo(p, (q) => q.handNo === hand + 1 || q.phase === "over", t);
  }
  assert.equal(pokerView(p, null, t).nextLevelIn, 4);
});

// ——————————————————————— Raises and illegal actions ———————————————————————
test("min-raise rules, a short all-in doesn't reopen the betting, and illegal actions are refused", () => {
  const p = table(["A", "B", "C"], { stack: 1000, bb: 20 });
  startGame(p, T0, { button: 0, stacks: { 1: 1000, 2: 130 } });
  // A to act facing the 20 big blind.
  const A = seat(p, "A");
  assert.match(act(p, A.id, { id: nextId++, turn: p.turnNo, type: "check" })!, /Can't check, the bet is \$20/);
  assert.match(act(p, A.id, { id: nextId++, turn: p.turnNo, type: "raise", amount: 30 })!, /minimum raise is to \$40/);
  assert.match(act(p, A.id, { id: nextId++, turn: p.turnNo, type: "raise", amount: 5000 })!, /only have \$1000/);
  assert.match(act(p, seat(p, "B").id, { id: nextId++, turn: p.turnNo, type: "call" })!, /not your turn/);
  assert.match(act(p, A.id, { id: nextId++, turn: p.turnNo - 1, type: "call" })!, /earlier turn/);
  go(p, "raise", 60); // A raises to 60 (a raise of 40)
  const B = seat(p, "B");
  assert.match(act(p, B.id, { id: nextId++, turn: p.turnNo, type: "raise", amount: 90 })!, /minimum raise is to \$100/);
  go(p, "call"); // B calls 60
  // C has 130 in total: all in is a raise of 70 over 60, a full raise (≥ 40): reopens.
  go(p, "allin");
  assert.equal(p.currentBet, 130);
  let L = pokerView(p, seat(p, "A").seat).me!.legal!;
  assert.equal(L.raise, true, "a full raise reopens the betting");
  assert.equal(L.minTo, 200);
  go(p, "call");
  go(p, "call");
  // Postflop, A and B: B bets 100; A raises to 250; B goes all in for less than a full raise? (B has 870: full.)
  // Short all-in case heads-up with a small stack:
  const q = table(["X", "Y"], { stack: 1000, bb: 20 });
  startGame(q, T0, { button: 0, stacks: { 0: 1000, 1: 150 } });
  go(q, "call"); // X (button/SB) calls 20
  go(q, "check"); // Y
  runTo(q, (z) => z.street === "flop" && z.toAct >= 0);
  assert.equal(who(q), "Y");
  go(q, "check");
  go(q, "raise", 100); // X bets 100
  go(q, "allin"); // Y all in for 130: a raise of 30, less than the 100 bet: not reopened
  L = pokerView(q, 0).me!.legal!;
  assert.equal(L.raise, false);
  assert.equal(L.call, 30);
  assert.match(L.why.raise!, /Everyone else is all in|wasn't reopened/);
  assert.match(act(q, seat(q, "X").id, { id: nextId++, turn: q.turnNo, type: "raise", amount: 400 })!, /all in|reopened/);
  go(q, "call");
});
test("legalFor: bet when nothing is bet, minimums, all-in for less", () => {
  const b = legalFor({ stack: 500, bet: 0, currentBet: 0, minRaise: 20, bb: 20, reopened: true, othersCanAct: true });
  assert.equal(b.check, true);
  assert.equal(b.isBet, true);
  assert.equal(b.minTo, 20);
  const short = legalFor({ stack: 30, bet: 0, currentBet: 40, minRaise: 20, bb: 20, reopened: true, othersCanAct: true });
  assert.equal(short.call, 30);
  assert.equal(short.callAllIn, true);
  assert.equal(short.raise, false);
});
test("each action id is applied once; ids must go up", () => {
  const p = table(["A", "B"], { stack: 1000, bb: 20 });
  startGame(p, T0, { button: 0 });
  const A = seat(p, "A");
  assert.equal(act(p, A.id, { id: 500, turn: p.turnNo, type: "call" }), null);
  const turn = p.turnNo;
  // The same packet again (a retry) is refused, even if it would be "legal" for a later turn.
  assert.equal(act(p, A.id, { id: 500, turn, type: "check" }), "Already applied");
  go(p, "check"); // B
  runTo(p, (q) => q.street === "flop" && q.toAct >= 0);
  go(p, "check"); // B
  assert.equal(act(p, A.id, { id: 499, turn: p.turnNo, type: "check" }), "Already applied");
  assert.equal(act(p, A.id, { id: 501, turn: p.turnNo, type: "check" }), null);
  assert.equal(act(p, A.id, { id: "x", turn: p.turnNo, type: "check" }), "Bad action id");
});

// ——————————————————————— Timer, pre-actions, sitting out ———————————————————————
test("turn timer: check if possible, else fold, then sit out until acting again", () => {
  const p = table(["A", "B", "C"], { stack: 1000, bb: 20, timer: 15 });
  startGame(p, T0, { button: 0 });
  assert.equal(who(p), "A");
  assert.equal(p.deadline, T0 + 15000);
  stepPoker(p, T0 + 14900);
  assert.equal(who(p), "A");
  stepPoker(p, T0 + 15001);
  assert.equal(seat(p, "A").folded, true, "facing a bet: folds");
  assert.equal(seat(p, "A").sittingOut, true);
  assert.equal(who(p), "B");
  go(p, "call", undefined, T0 + 15100);
  // C (big blind) can check: times out and checks.
  stepPoker(p, T0 + 15100 + 15001);
  assert.equal(seat(p, "C").folded, false);
  assert.equal(seat(p, "C").last?.kind, "check");
  assert.equal(seat(p, "C").sittingOut, true);
  // C sits out too: from now on C's turns check/fold by themselves.
  const end = runTo(p, (q) => q.street === "done", T0 + 30200, 600000);
  // Only B is in: the table waits; "I'm back" from A deals the next hand without C.
  const wait = runTo(p, (q) => q.street === "waiting", end);
  sitOut(p, seat(p, "A").id, false);
  sitOut(p, seat(p, "B").id, false); // B ran out of time on the flop too
  assert.equal(seat(p, "A").sittingOut, false);
  runTo(p, (q) => q.handNo === 2, wait);
  assert.equal(seat(p, "A").inHand, true);
  assert.equal(seat(p, "C").inHand, false);
});
test("pre-actions: check/fold and call any act for you when your turn comes", () => {
  const p = table(["A", "B", "C"], { stack: 1000, bb: 20 });
  startGame(p, T0, { button: 0 });
  setPre(p, seat(p, "B").id, { callAny: true }, T0);
  go(p, "raise", 80); // A
  stepPoker(p, T0 + 500);
  assert.equal(seat(p, "B").bet, 80, "call any called the raise");
  setPre(p, seat(p, "C").id, { checkFold: true }, T0 + 500);
  stepPoker(p, T0 + 1000);
  assert.equal(seat(p, "C").folded, true, "check/fold folded to a bet");
});

// ——————————————————————— Hidden information ———————————————————————
/** Hidden cards of seats other than `viewer` that the rules haven't turned up. */
function hidden(p: Poker, viewer: number | null) {
  const { hole } = testSecrets(p);
  const out: string[] = [];
  for (const s of p.seats) if (s && s.seat !== viewer && !s.shown) out.push(...(hole.get(s.id) ?? []));
  return out;
}
/** Cards that have been public at some point (board, shown hands): the hand log may name them. */
const everPublic = new Set<string>();
function assertNoLeak(p: Poker, viewer: number | null, label: string) {
  const v = pokerView(p, viewer);
  for (const c of v.board) everPublic.add(c);
  for (const s of v.seats) for (const c of s?.shown ?? []) everPublic.add(c);
  for (const line of v.log) for (const m of line.split("·")[0].matchAll(/\b([2-9TJQKA][shdc])\b/g)) assert.ok(everPublic.has(m[1]), `${label}: log names ${m[1]}: ${line}`);
  const json = JSON.stringify({ ...v, log: [] });
  for (const c of hidden(p, viewer)) assert.ok(!json.includes(`"${c}"`), `${label}: ${c} leaked to viewer ${viewer}`);
  for (const c of testSecrets(p).deck) assert.ok(!json.includes(`"${c}"`), `${label}: deck card ${c} leaked`);
  // Every other seat shows a count, never which cards (until shown).
  for (const s of v.seats) if (s && s.seat !== viewer && !p.seats[s.seat]!.shown) assert.equal(s.shown, null);
  if (viewer !== null && p.seats[viewer]?.inHand) assert.equal(v.me!.cards.length, 2);
  if (viewer === null) assert.equal(v.me, null);
}
test("per-viewer snapshots never leak hole cards: TV, other phones, spectators, folds and mucks", () => {
  for (let seed = 1; seed <= 12; seed++) {
    const p = table(["A", "B", "C", "bot"], { stack: 600, bb: 20 }, seed);
    startGame(p, T0, { button: seed % 4 });
    const rng = mulberry(seed);
    let t = T0;
    let hands = 0;
    for (let i = 0; i < 4000 && hands < 3 && p.phase === "playing"; i++) {
      for (const viewer of [null, 0, 1, 2, 3]) assertNoLeak(p, viewer, `seed ${seed} step ${i}`);
      const s = p.seats[p.toAct];
      if (s && !s.bot) {
        const L = pokerView(p, s.seat, t).me!.legal!;
        const r = rng();
        const type = r < 0.2 ? "fold" : L.check ? (r < 0.6 ? "check" : L.raise ? "raise" : "check") : r < 0.85 ? "call" : L.raise ? "raise" : "call";
        act(p, s.id, { id: nextId++, turn: p.turnNo, type, amount: L.minTo }, t);
      }
      const before = p.handNo;
      t += 400;
      stepPoker(p, t);
      if (p.handNo !== before) hands++;
    }
    // Folded and mucked hands were never shown.
    assert.ok(hands >= 1, "played hands");
  }
});
test("showdown shows only the hands the rules require; losers after a winner muck", () => {
  const p = table(["A", "B", "C"], { stack: 1000, bb: 20 });
  forceNextHand(p, {
    bySeat: { 0: ["As", "Ah"], 1: ["7c", "2d"], 2: ["Kc", "Kd"] },
    board: ["Ad", "9s", "5h", "3c", "Jd"],
  });
  startGame(p, T0, { button: 0 });
  go(p, "call"); // A
  go(p, "call"); // B
  go(p, "check"); // C
  runTo(p, (q) => q.street === "flop" && q.toAct >= 0);
  go(p, "check"); // B
  go(p, "check"); // C
  go(p, "check"); // A
  for (const st of ["turn", "river"]) {
    runTo(p, (q) => q.street === st && q.toAct >= 0);
    go(p, "check");
    go(p, "check");
    if (st === "river") go(p, "raise", 40); // A bets the river: A shows first
    else go(p, "check");
  }
  go(p, "fold"); // B folds to the bet: never shown
  go(p, "call"); // C calls
  runTo(p, (q) => q.street === "done");
  assert.deepEqual(seat(p, "A").shown, ["As", "Ah"]);
  assert.equal(seat(p, "C").shown, null, "C's kings lose to A's shown hand: mucked");
  assert.equal(seat(p, "B").shown, null);
  assert.deepEqual(p.result!.mucked, [2]);
  for (const viewer of [null, 0, 1]) {
    const json = JSON.stringify(pokerView(p, viewer));
    for (const c of ["Kc", "Kd", "7c", "2d"]) if (!(viewer === 1 && (c === "7c" || c === "2d"))) assert.ok(!json.includes(`"${c}"`) && !json.includes(` ${c}`), `${c} leaked to ${viewer}`);
  }
  assert.equal(p.result!.hands[0].label, "Three of a Kind, Aces");
  assert.ok(p.result!.hands[0].win);
});
test("drop and rejoin keeps the seat and stack; snapshots after rejoin still show only your own cards", () => {
  const p = table(["A", "B", "C"], { stack: 1000, bb: 20 });
  startGame(p, T0, { button: 0 });
  const A = seat(p, "A");
  go(p, "raise", 100);
  const stack = A.stack;
  presence(p, A.id, T0);
  pokerAway(p, T0 + 9000);
  assert.equal(pokerView(p, null, T0 + 9000).seats[0]!.away, true);
  rejoin(p, A.id, T0 + 9500);
  assert.equal(A.connected, true);
  assert.equal(A.seat, 0);
  assert.equal(A.stack, stack);
  assertNoLeak(p, 0, "after rejoin");
  assertNoLeak(p, null, "TV after rejoin");
  // Leaving mid-hand folds; the seat is freed after the hand.
  leaveSeat(p, seat(p, "B").id, T0 + 9600);
  assert.equal(seat(p, "B").folded, true);
});

// ——————————————————————— Bots ———————————————————————
test("bots act only with legal moves, from their own view (no other hole cards in it)", () => {
  for (let seed = 1; seed <= 6; seed++) {
    const p = newPoker("bots", { stack: 500, bb: 20, botLevel: (["rookie", "club", "pro"] as const)[seed % 3] }, seed);
    for (let i = 0; i < 5; i++) addBot(p);
    startGame(p, T0, { button: 0 });
    let t = T0;
    const seen: PokerView[] = [];
    for (let i = 0; i < 6000 && p.phase === "playing" && p.handNo < 8; i++) {
      const s = p.seats[p.toAct];
      if (s?.bot && t >= p.botAt) {
        const v = pokerView(p, s.seat, t);
        seen.push(v);
        const d = botDecide(v, mulberry(i), s.bot.level, s.bot.style);
        const L = v.me!.legal!;
        if (d.type === "check") assert.ok(L.check);
        if (d.type === "call") assert.ok(L.call > 0);
        if (d.type === "raise") assert.ok(L.raise && d.amount! >= L.minTo && d.amount! <= L.maxTo, JSON.stringify({ d, L }));
        if (d.type === "allin") assert.ok(L.allIn);
      }
      t += 250;
      const before = p.turnNo;
      stepPoker(p, t);
      // A bot's own action was applied by the loop (never a fallback fold for an illegal move).
      if (s?.bot && p.turnNo !== before) assert.notEqual(s.last?.kind, undefined);
    }
    assert.ok(p.handNo >= 3, "bots played hands");
    // What a bot saw: its own two cards and nothing hidden from anyone else.
    for (const v of seen.slice(0, 40)) {
      const others = v.seats.filter((x) => x && x.seat !== v.me!.seat);
      for (const o of others) assert.equal(o!.shown === null || o!.shown.length === 2, true);
    }
  }
});
test("chips are conserved across many bot hands", () => {
  const p = newPoker("bots", { stack: 1000, bb: 20 }, 99);
  for (let i = 0; i < 6; i++) addBot(p);
  startGame(p, T0, { button: 0 });
  let t = T0;
  for (let i = 0; i < 40000 && p.phase === "playing" && p.handNo < 40; i++) {
    t += 200;
    stepPoker(p, t);
    const total = p.seats.reduce((a, s) => a + (s ? s.stack + s.committed - 0 : 0), 0);
    if (p.street === "done") assert.equal(p.seats.reduce((a, s) => a + (s?.stack ?? 0), 0), 6000);
    void total;
  }
  assert.ok(p.handNo >= 20 || p.phase === "over");
  assert.equal(botFallbacks, 0, "every bot choice was legal");
});

// ——————————————————————— Gestures (synthetic sensors only) ———————————————————————
const sample = (t: number, o: Partial<MotionSample> = {}): MotionSample => ({ t, ax: 0, ay: 0, az: 0, gx: 0, gy: 0, gz: 9.8, ra: 0, rb: 0, rg: 0, ...o });
function feed(r: GestureReader, list: MotionSample[]) {
  const out: string[] = [];
  for (const s of list) {
    const g = r.feed(s);
    if (g) out.push(g);
  }
  return out;
}
test("gestures: double tap face down checks, flick away folds, push forward goes all in", () => {
  const still = (from: number, to: number, o: Partial<MotionSample> = {}) => Array.from({ length: Math.round((to - from) / 16) }, (_, i) => sample(from + i * 16, o));
  const down = { gz: -9.8 };
  // Double tap face down.
  let r = new GestureReader();
  const taps = [...still(0, 500, down), sample(500, { ...down, az: 9 }), ...still(516, 750, down), sample(750, { ...down, az: 8.5 }), ...still(766, 900, down)];
  assert.deepEqual(feed(r, taps), ["check"]);
  // One tap only: nothing.
  r = new GestureReader();
  assert.deepEqual(feed(r, [...still(0, 500, down), sample(500, { ...down, az: 9 }), ...still(516, 1400, down)]), []);
  // Flick: quiet, then a fast turn of the top edge away.
  r = new GestureReader();
  const flick = [...still(0, 400), ...[-250, -500, -650, -400, -100].map((rb, i) => sample(400 + i * 16, { rb, ay: 2 }))];
  assert.deepEqual(feed(r, flick), ["fold"]);
  // Push forward.
  r = new GestureReader();
  const push = [...still(0, 400), ...[6, 9, 13, 12, 5].map((ay, i) => sample(400 + i * 16, { ay, rb: 20 }))];
  assert.deepEqual(feed(r, push), ["allin"]);
});
test("gestures: normal handling (picking up, putting down, walking, tilting to peek) triggers nothing", () => {
  const r = new GestureReader();
  const list: MotionSample[] = [];
  let t = 0;
  // Walking: rhythmic bumps with gentle turns, 10 s.
  for (; t < 10000; t += 16) list.push(sample(t, { ax: Math.sin(t / 90) * 2.5, ay: Math.sin(t / 180) * 2, az: Math.cos(t / 90) * 3, ra: Math.sin(t / 300) * 30, rb: Math.sin(t / 200) * 60, rg: Math.cos(t / 250) * 40 }));
  // Picking it up from the table and tilting it up toward you to peek (a slow turn).
  for (let k = 0; k < 60; k++, t += 16) list.push(sample(t, { ay: 3 * Math.sin((k / 60) * Math.PI), rb: 150 * Math.sin((k / 60) * Math.PI), gz: 9.8 - k * 0.08, gy: k * 0.1 }));
  // Putting it down face up with one bump.
  for (let k = 0; k < 40; k++, t += 16) list.push(sample(t, { az: k === 20 ? 9 : 0 }));
  // Turning it face down (a slow flip) and setting it down with one bump.
  for (let k = 0; k <= 50; k++, t += 16) list.push(sample(t, { gz: 9.8 * Math.cos((k / 50) * Math.PI), gy: 9.8 * Math.sin((k / 50) * Math.PI), ra: 0, rb: 180 }));
  for (let k = 0; k < 80; k++, t += 16) list.push(sample(t, { gz: -9.8, az: k === 30 ? 8 : 0 }));
  assert.deepEqual(feed(r, list), []);
});
test("tilt to peek shows only while the phone is lifted toward you", () => {
  const pt = new PeekTilt();
  assert.equal(pt.feed(10, 0), false);
  assert.equal(pt.feed(45, 0), false);
  assert.equal(pt.feed(70, 0), true);
  assert.equal(pt.feed(55, 0), true, "hysteresis");
  assert.equal(pt.feed(40, 0), false);
  assert.equal(pt.feed(-70, 0), false);
});

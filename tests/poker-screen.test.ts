/**
 * Sportle Poker with no phone: the person at the computer takes a seat at the screen itself. Its
 * seat, its legal moves and their checks, sitting down again after a reload, and whose hole cards
 * each viewer is sent, first on the room itself and then over real HTTP and SSE.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dailyFor } from "../src/shared/daily.ts";
import { act, dealNext, forceNextHand, leaveSeat, pausePoker, pokerAway, pokerView, presence, startGame, stepPoker, testSecrets } from "../src/server/poker.ts";
import type { Poker } from "../src/server/poker.ts";
import { createPokerRoom, joinPokerSeat, pokerSeatOf, sitAtScreen } from "../src/server/rooms.ts";
import type { Room, Session } from "../src/server/rooms.ts";

const T0 = 1_000_000;
const GEAR = { paddle: 0, shoes: 0, eyes: 0 };
const sit = (r: Room, s: Session, name = "Cam") => sitAtScreen(r, s, name, "classic", GEAR, null);
/** A room with bots, and its host screen's own session. */
function room(bots: number, options = {}) {
  const r = createPokerRoom("bots", { timer: 0, ...options }, bots, 5);
  return { r, p: r.poker!, host: r.sessions.get(r.host)! };
}
/** Another screen that opened the table, as /api/join makes one. */
function display(r: Room, key = "display") {
  const s: Session = { role: "display", expires: Date.now() + 1e6, lastSeq: -1, lastInput: 0 };
  r.sessions.set(key, s);
  return s;
}
/** What a session is sent: exactly how the server picks its view. */
const sees = (r: Room, s?: Session) => pokerView(r.poker!, pokerSeatOf(r, s)?.seat ?? null, T0);
const cardsOf = (p: Poker, id: string) => testSecrets(p).hole.get(id) ?? [];
/**
 * Cards named anywhere in a view, as a value or a word of a log line. Random seat ids ("a45d") and
 * the names of hands ("Pair of 8s") are left out: they are written like cards and are none.
 */
const holds = (view: unknown, cards: string[]) => {
  const text = JSON.stringify(view, (k, v) => (k === "id" || k === "hand" || k === "label" ? undefined : k === "log" ? v.map((l: string) => l.replace(/ · .*/, "")) : v));
  return cards.filter((c) => new RegExp(`\\b${c}\\b`).test(text));
};
let id = 1;
/** Play on until it's this seat's turn, or the hand is over; the bots choose for themselves. */
function untilTurn(p: Poker, seat: number, from = T0) {
  for (let t = from; t < from + 240000; t += 50) {
    if (p.toAct === seat || p.street === "done") return t;
    stepPoker(p, t);
  }
  throw Error("Timed out");
}

test("a computer with no phone takes a seat, and only that seat's cards reach its screen", () => {
  const { r, p, host } = room(3);
  assert.equal(pokerSeatOf(r, host), null);
  assert.equal(sees(r, host).me, null, "nobody sat down at the screen yet");
  const me = sit(r, host);
  assert.equal(me.name, "Cam");
  startGame(p, T0);
  const v = sees(r, host);
  assert.equal(v.me!.id, me.id);
  assert.deepEqual(v.me!.cards, cardsOf(p, me.id));
  assert.equal(v.me!.cards.length, 2);
  assert.deepEqual(holds(v, v.me!.cards), v.me!.cards, "the search does find a card that is there");
  assert.equal(v.seats[me.seat]!.screen, true);
  assert.equal(v.seats[me.seat]!.bot, false);
  for (const s of p.seats) {
    if (!s || s.id === me.id) continue;
    assert.equal(cardsOf(p, s.id).length, 2);
    assert.deepEqual(holds(v, cardsOf(p, s.id)), [], "a bot's cards");
  }
});

test("a screen with no seat, a second screen and a phone never get the computer's cards", () => {
  const { r, p, host } = room(1);
  const me = sit(r, host);
  const phone = joinPokerSeat(r, "Dee", undefined, "classic", GEAR, null);
  const phoneSession = r.sessions.get(phone.credential)!;
  const other = display(r);
  startGame(p, T0);
  const mine = cardsOf(p, me.id),
    theirs = cardsOf(p, phone.player.id);
  assert.equal(sees(r, other).me, null);
  assert.deepEqual(holds(sees(r, other), [...mine, ...theirs]), []);
  assert.deepEqual(holds(sees(r), [...mine, ...theirs]), [], "nobody in particular");
  assert.deepEqual(sees(r, phoneSession).me!.cards, theirs);
  assert.deepEqual(holds(sees(r, phoneSession), mine), []);
  assert.deepEqual(holds(sees(r, host), theirs), []);
  // The page can tell that somebody else is at the table, and turns the cards face down.
  assert.ok(sees(r, host).seats.some((s) => s && !s.bot && s.id !== me.id));
  // A second household's computer can sit down as well: its own cards only.
  const far = sit(r, other, "Eli");
  assert.notEqual(far.id, me.id);
  assert.equal(sees(r, other).me!.id, far.id);
  assert.deepEqual(holds(sees(r, other), [...mine, ...theirs]), []);
  // A phone can't take a second seat this way.
  assert.throws(() => sit(r, phoneSession), /own seat/);
});

test("the computer's moves go through the same checks: turn, id, amount and only what's legal", () => {
  const { r, p, host } = room(2);
  const me = sit(r, host);
  startGame(p, T0);
  const t = untilTurn(p, me.seat);
  assert.equal(p.toAct, me.seat);
  const L = sees(r, host).me!.legal!;
  assert.equal(L.check, p.currentBet === me.bet);
  assert.equal(L.call, p.currentBet - me.bet);
  assert.equal(L.maxTo, me.stack + me.bet);
  assert.ok(L.raise && L.minTo >= p.currentBet + p.minRaise);
  assert.match(act(p, me.id, { id: id++, turn: p.turnNo - 1, type: "call" }, t)!, /earlier turn/);
  assert.match(act(p, me.id, { id: id++, turn: p.turnNo, type: "raise", amount: L.minTo - 1 }, t)!, /minimum/);
  assert.match(act(p, me.id, { id: id++, turn: p.turnNo, type: "raise", amount: L.maxTo + 1 }, t)!, /only have/);
  if (!L.check) assert.match(act(p, me.id, { id: id++, turn: p.turnNo, type: "check" }, t)!, /Can't check/);
  const turn = p.turnNo;
  assert.equal(act(p, me.id, { id: 500, turn, type: "raise", amount: L.minTo }, t), null);
  assert.equal(me.bet, L.minTo);
  assert.equal(act(p, me.id, { id: 500, turn, type: "raise", amount: L.minTo }, t), "Already applied");
  assert.match(act(p, me.id, { id: 501, turn: p.turnNo, type: "fold" }, t)!, /not your turn/);
  assert.equal(sees(r, host).me!.legal, null, "nothing to press while others think");
});

test("a reload or a short disconnect gives the same seat, chips and cards back", () => {
  const { r, p, host } = room(2, { timer: 15 });
  const me = sit(r, host);
  startGame(p, T0);
  const t = untilTurn(p, me.seat);
  const L = sees(r, host).me!.legal!;
  act(p, me.id, { id: 900, turn: p.turnNo, type: L.check ? "check" : "call" }, t);
  const stack = me.stack,
    cards = [...cardsOf(p, me.id)];
  me.lastSeen = T0;
  pokerAway(p, T0 + 9000);
  assert.equal(sees(r, host).seats[me.seat]!.away, true);
  me.sittingOut = true; // it timed out meanwhile
  const again = sit(r, host, "Somebody else");
  assert.equal(again, me, "the same seat, not a second one");
  assert.equal(me.name, "Cam");
  assert.deepEqual([me.stack, me.sittingOut, sees(r, host).me!.cards], [stack, false, cards]);
  assert.equal(p.seats.filter((s) => s && !s.bot).length, 1);
  // Its heartbeat is enough after a short disconnect with no reload.
  me.connected = false;
  assert.ok(presence(p, me.id));
  assert.equal(sees(r, host).seats[me.seat]!.away, false);
});

test("next hand: at once when alone with bots, never while someone else is at the table", () => {
  const { r, p, host } = room(1);
  const me = sit(r, host);
  startGame(p, T0);
  assert.throws(() => dealNext(p, me.id, T0), /isn't over/);
  let t = untilTurn(p, me.seat);
  if (p.street !== "done") act(p, me.id, { id: 700, turn: p.turnNo, type: "fold" }, t);
  assert.equal(p.street, "done");
  const phone = joinPokerSeat(r, "Dee", undefined, "classic", GEAR, null);
  assert.throws(() => dealNext(p, me.id, t), /Someone else/);
  leaveSeat(p, phone.player.id, t);
  pausePoker(p, true, t);
  assert.throws(() => dealNext(p, me.id, t), /isn't over/);
  pausePoker(p, false, t);
  dealNext(p, me.id, t);
  stepPoker(p, t);
  assert.equal(p.handNo, 2, "no waiting");
});

/** A server of its own on a free port, and a way to call it. */
async function serve(extra: string[] = []) {
  const port = await new Promise<number>((ok) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const n = (s.address() as { port: number }).port;
      s.close(() => ok(n));
    });
  });
  const base = `http://127.0.0.1:${port}/api/`;
  const child = spawn(process.execPath, [...extra, "src/server/index.ts"], {
    env: { ...process.env, HOST: "127.0.0.1", PORT: String(port), POKER_TEST: "1", DATA_DIR: mkdtempSync(join(tmpdir(), "poker-screen-")) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise<void>((ok, no) => {
    child.stdout.once("data", () => ok());
    child.once("exit", (c) => no(Error("Server exited " + c)));
    setTimeout(() => no(Error("startup timeout")), 5000).unref();
  });
  const call = async (path: string, data?: unknown, key?: string) => {
    const r = await fetch(base + path, {
      method: data === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json", ...(key ? { authorization: "Bearer " + key } : {}) },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    return { status: r.status, data: await r.json() };
  };
  return { base, child, call };
}

test("a Daily poker game is for one player: the computer or one phone, not both", async () => {
  // The server's clock is set to a day whose Daily is poker.
  let day = Date.UTC(2026, 11, 31, 12);
  while (dailyFor(new Date(day).toISOString().slice(0, 10)).game !== "poker") day += 86400000;
  const date = new Date(day).toISOString().slice(0, 10);
  const { child, call } = await serve(["--import", `data:text/javascript,const n=Date.now,o=${day}-n();const D=Date;globalThis.Date=class extends D{constructor(...a){a.length?super(...a):super(n()+o)}static now(){return n()+o}}`]);
  try {
    const make = async () => {
      const c = await call("create", { game: "poker", daily: date });
      assert.equal(c.status, 200, JSON.stringify(c.data));
      return { c: c.data, at: (p: string) => p + "?room=" + c.data.code };
    };
    const a = await make();
    assert.equal((await call(a.at("poker/seat"), { name: "Cam" }, a.c.credential)).status, 200);
    assert.equal((await call(a.at("join"), { name: "Dee", pair: a.c.pair })).status, 409, "the computer has the seat");
    assert.equal((await call(a.at("poker/seat"), {}, a.c.credential)).status, 200, "its own seat after a reload");
    const b = await make();
    assert.equal((await call(b.at("join"), { name: "Dee", pair: b.c.pair })).status, 200);
    assert.equal((await call(b.at("poker/seat"), { name: "Cam" }, b.c.credential)).status, 409, "a phone has the seat");
  } finally {
    child.kill();
  }
});

test("over HTTP and SSE: the host's screen plays a seat; its cards go nowhere else", async () => {
  const { base, child, call } = await serve();
  const firstEvent = async (room: string, key: string) => {
    const ac = new AbortController();
    const r = await fetch(`${base}events?room=${room}`, { headers: { authorization: "Bearer " + key }, signal: ac.signal });
    const reader = r.body!.getReader();
    let text = "";
    while (!text.includes("\n\n")) text += new TextDecoder().decode((await reader.read()).value);
    ac.abort();
    return text.slice(0, text.indexOf("\n\n"));
  };
  try {
    const c = await call("create", { game: "poker", mode: "bots", bots: 1, seed: 3, options: { timer: 0 } });
    const at = (p: string) => p + "?room=" + c.data.code,
      host = c.data.credential;
    // Acting or leaving needs a seat; a stranger can't sit down at somebody's screen.
    assert.equal((await call(at("poker/act"), { id: 1, turn: 1, type: "fold", t: Date.now() }, host)).status, 403);
    assert.equal((await call(at("poker/seat"), { name: "X" }, "nonsense")).status, 401);
    const took = await call(at("poker/seat"), { name: "Cam" }, host);
    assert.equal(took.status, 200);
    const seat = took.data.seat as number;
    const phone = await call(at("join"), { name: "Dee", pair: c.data.pair });
    assert.equal((await call(at("poker/seat"), { name: "Two" }, phone.data.credential)).status, 403, "a phone has its own seat");
    const other = await call(at("join"), { role: "display" });
    const hands: Record<number, string[]> = { [seat]: ["As", "Ah"], [phone.data.player.seat]: ["Kc", "Kd"], 3: ["7h", "2s"] };
    assert.equal((await call(at("poker/force"), { bySeat: hands, board: ["9c", "5d", "3h", "Jc", "Qs"] }, host)).status, 200);
    assert.equal((await call(at("start"), {}, host)).status, 200);
    const check = (text: string, mine: number | null, label: string) => {
      for (const [k, cards] of Object.entries(hands)) for (const x of cards) assert.equal(text.includes(`"${x}"`), Number(k) === mine, `${label}: ${x}`);
    };
    for (const [key, mine, label] of [[host, seat, "host"], [phone.data.credential, phone.data.player.seat, "phone"], [other.data.credential, null, "display"]] as const) {
      check(JSON.stringify((await call(at("state"), undefined, key)).data), mine, label + " state");
      check(await firstEvent(c.data.code, key), mine, label + " stream");
    }
    // The computer acts for its own seat only, once, on its own turn, with a fresh timestamp.
    let st = (await call(at("state"), undefined, host)).data.state;
    for (let i = 0; i < 200 && !st.me.legal; i++) {
      if (st.toAct === phone.data.player.seat) await call(at("poker/act"), { id: 1000 + i, turn: st.turnNo, type: st.currentBet > st.seats[st.toAct].bet ? "call" : "check", t: Date.now() }, phone.data.credential);
      await new Promise((ok) => setTimeout(ok, 50));
      st = (await call(at("state"), undefined, host)).data.state;
    }
    assert.ok(st.me.legal, "it came round to the computer");
    const move = { id: 5, turn: st.turnNo, type: "fold", t: Date.now() };
    assert.equal((await call(at("poker/act"), { ...move, t: Date.now() - 60000 }, host)).data.accepted, false);
    assert.equal((await call(at("poker/act"), move, other.data.credential)).status, 403);
    assert.equal((await call(at("poker/act"), move, host)).data.accepted, true);
    assert.equal((await call(at("poker/act"), move, host)).data.accepted, false);
    // Sitting down again (a reload) changes nothing; getting up keeps the screen, with nobody's cards.
    assert.equal((await call(at("poker/seat"), {}, host)).data.seat, seat);
    assert.equal((await call(at("poker/here"), {}, host)).data.ok, true);
    assert.equal((await call(at("poker/leave"), {}, host)).status, 200);
    const after = await call(at("state"), undefined, host);
    assert.equal(after.status, 200);
    assert.equal(after.data.state.me, null);
  } finally {
    child.kill();
  }
});

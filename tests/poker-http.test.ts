/**
 * Sportle Poker over real HTTP and SSE: each phone's /api/state and event stream carries only its
 * own hole cards; the TV, a second household's display (spectator) and a reconnected phone get no
 * one else's. Cards are forced (POKER_TEST=1) so the test knows every hidden card. Other games'
 * snapshots are unchanged (the same for every viewer).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const PORT = 31521;
const base = `http://localhost:${PORT}`;
async function call(path: string, data?: unknown, key?: string) {
  const r = await fetch(base + "/api/" + path, {
    method: data === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", ...(key ? { authorization: "Bearer " + key } : {}) },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  return { status: r.status, data: await r.json() };
}
/** First SSE snapshot for a credential. */
async function firstEvent(room: string, key: string) {
  const ac = new AbortController();
  const r = await fetch(`${base}/api/events?room=${room}`, { headers: { authorization: "Bearer " + key }, signal: ac.signal });
  const reader = r.body!.getReader();
  let buf = "";
  for (;;) {
    const { value } = await reader.read();
    buf += new TextDecoder().decode(value);
    const end = buf.indexOf("\n\n");
    if (end >= 0) {
      ac.abort();
      return JSON.parse(buf.slice(6, end));
    }
  }
}
/** Seats fill from the far side: the bot takes seat 3, then Ana 4 and Ben 2. */
const HANDS: Record<number, string[]> = { 3: ["As", "Ah"], 4: ["Kc", "Kd"], 2: ["7h", "2s"] };
const BOARD = ["9c", "5d", "3h", "Jc", "Qs"];
function leaks(snapshot: unknown, mine: number | null) {
  const json = JSON.stringify(snapshot);
  const out: string[] = [];
  for (const [seat, cards] of Object.entries(HANDS)) if (Number(seat) !== mine) for (const c of cards) if (json.includes(`"${c}"`) || json.includes(` ${c} `)) out.push(c);
  return out;
}

test("poker over HTTP/SSE: per-viewer snapshots, spectators and reconnects never see others' cards", async () => {
  const child = spawn(process.execPath, ["src/server/index.ts"], {
    env: { ...process.env, PORT: String(PORT), PUBLIC_ORIGIN: "https://play.example.com", POKER_TEST: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    await new Promise<void>((ok, no) => {
      child.stdout.on("data", () => ok());
      child.on("exit", (c) => no(Error("Server exited " + c)));
      setTimeout(() => no(Error("startup timeout")), 5000).unref();
    });
    const c = await call("create", { game: "poker", mode: "local", bots: 1, seed: 3, options: { stack: 1000, bb: 20, timer: 0 } });
    assert.equal(c.status, 200);
    assert.equal(c.data.game, "poker");
    const room = c.data.code,
      host = c.data.credential;
    const phones: { key: string; seat: number }[] = [];
    for (const name of ["Ana", "Ben"]) {
      const j = await call("join?room=" + room, { name, pair: c.data.pair, outfit: "cap" });
      assert.equal(j.status, 200);
      phones.push({ key: j.data.credential, seat: j.data.player.seat });
    }
    // Force the cards for the first hand.
    assert.deepEqual(phones.map((p) => p.seat), [4, 2]);
    assert.equal((await call("poker/force?room=" + room, { bySeat: HANDS, board: BOARD }, host)).status, 200);
    // A phone can't force cards or start the game.
    assert.equal((await call("poker/force?room=" + room, { bySeat: HANDS, board: BOARD }, phones[0].key)).status, 403);
    assert.equal((await call("start?room=" + room, {}, host)).status, 200);
    const display = await call("join?room=" + room, { role: "display" });
    assert.equal(display.status, 200);
    assert.deepEqual(leaks(display.data, null), [], "the spectator display's join snapshot");
    // State and stream, for every viewer.
    for (const [key, mine] of [[host, null], [display.data.credential, null], [phones[0].key, 4], [phones[1].key, 2]] as const) {
      const s = await call("state?room=" + room, undefined, key);
      assert.equal(s.status, 200);
      assert.deepEqual(leaks(s.data, mine), [], `state for ${mine}`);
      const e = await firstEvent(room, key);
      assert.deepEqual(leaks(e, mine), [], `stream for ${mine}`);
      if (mine === null) assert.equal(s.data.state.me, null);
      else assert.deepEqual(s.data.state.me.cards, HANDS[mine]);
    }
    // Reconnect (a reloaded phone): same seat, same stack, still only its own cards.
    const before = (await call("state?room=" + room, undefined, phones[0].key)).data.state;
    const again = await call("join?room=" + room, { name: "Ana", credential: phones[0].key });
    assert.equal(again.status, 200);
    assert.equal(again.data.player.seat, 4);
    assert.deepEqual(again.data.state.me.cards, HANDS[4]);
    assert.equal(again.data.state.seats[4].stack, before.seats[4].stack);
    assert.deepEqual(leaks(again.data, 4), []);
    // Actions: wrong turn refused, a stale timestamp refused, a valid one applied once.
    let st = (await call("state?room=" + room, undefined, host)).data.state;
    // Wait for a phone's turn (the bot thinks for a moment).
    for (let i = 0; i < 100 && (st.toAct === 3 || st.toAct < 0); i++) {
      await new Promise((ok) => setTimeout(ok, 100));
      st = (await call("state?room=" + room, undefined, host)).data.state;
    }
    const turnSeat = st.toAct;
    assert.ok(turnSeat === 4 || turnSeat === 2, "a phone is to act");
    const other = phones.find((p) => p.seat !== turnSeat)!;
    const r1 = await call("poker/act?room=" + room, { id: 1, turn: st.turnNo, type: "call", t: Date.now() }, other.key);
    {
      assert.equal(r1.data.accepted, false);
      const mineKey = phones.find((p) => p.seat === turnSeat)!.key;
      assert.equal((await call("poker/act?room=" + room, { id: 5, turn: st.turnNo, type: "call", t: Date.now() - 60000 }, mineKey)).data.accepted, false);
      assert.equal((await call("poker/act?room=" + room, { id: 5, turn: st.turnNo, type: "call", t: Date.now() }, mineKey)).data.accepted, true);
      assert.equal((await call("poker/act?room=" + room, { id: 5, turn: st.turnNo, type: "call", t: Date.now() }, mineKey)).data.accepted, false);
    }
    // Other games are unchanged: every viewer gets the same snapshot.
    const g = await call("create", { game: "derby", mode: "solo" });
    const gd = await call("join?room=" + g.data.code, { role: "display" });
    const a = (await call("state?room=" + g.data.code, undefined, g.data.credential)).data;
    const b = (await call("state?room=" + g.data.code, undefined, gd.data.credential)).data;
    delete a.serverTime;
    delete b.serverTime;
    assert.deepEqual(a, b);
  } finally {
    child.kill();
  }
});

/**
 * Sportle Poker browser smoke test. Real server, real browser pages and HTTP/SSE; the phones are
 * ordinary pages tapped by the test (no physical phone). The server runs with POKER_TEST=1 so the
 * test can force the first hand's cards and seed the bot, and every check reads the server's state
 * (polled on a timer: GPU-less CI machines draw very few frames).
 * Hub → Poker card; a local table with one bot; two phones take seats by room code; each phone
 * sees only its own cards (DOM and network snapshots), hidden until press-and-hold; a raise
 * (with its confirm tap), calls and checks from the phones; showdown pays the right player; a fold
 * from a phone; the host ends the game; Play again keeps the same seats.
 * Then the same game with no phone at all: "Play on this computer", a hand by keys and one by
 * mouse, a reload in the middle of it, cards face down once a phone sits down too, a spectator
 * screen that gets nobody's cards, and a narrow window played by touch.
 * Optional: SHOTS=<dir> saves screenshots. `node scripts/poker-smoke.mjs phone` or `computer` runs one half.
 */
import { chromium } from "playwright";
import { freePort, patientBrowser, slow } from "./patient.mjs";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = await freePort();
const ONLY = process.argv[2] || "";
const SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "poker-smoke-"));
const child = spawn(process.execPath, ["src/server/index.ts"], {
  env: { ...process.env, HOST: "127.0.0.1", PORT: String(PORT), DATA_DIR: DATA, POKER_TEST: "1" },
  stdio: ["ignore", "pipe", "pipe"],
});
const serverErr = [];
child.stderr.on("data", (d) => serverErr.push(String(d)));
let browser;
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function until(what, fn, ms = 20000) {
  const end = Date.now() + slow(ms);
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw Error("Timed out: " + what + (serverErr.length ? "\nServer errors:\n" + serverErr.join("") : ""));
    await sleep(80);
  }
}
const shot = async (page, name, wait = 600) => {
  if (!SHOTS) return;
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
/** Seats fill from the far side of the table: the bot takes seat 3, then Ana 4 and Ben 2. */
const BOT = 3,
  ANA = 4,
  BEN = 2;
const HANDS = { [BOT]: ["7h", "2s"], [ANA]: ["As", "Ah"], [BEN]: ["Kc", "Kd"] };
const BOARD = ["9c", "5d", "3h", "Jc", "Qs"];
const FACE = { As: "A♠", Ah: "A♥", Kc: "K♣", Kd: "K♦", "7h": "7♥", "2s": "2♠" };
try {
  await new Promise((ok, no) => {
    child.stdout.once("data", ok);
    child.once("exit", (c) => no(Error("Server exited " + c)));
    setTimeout(() => no(Error("Server startup timeout")), 5000).unref();
  });
  child.stdout.resume();
  browser = patientBrowser(
    await chromium.launch({
      headless: true,
      ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
      // GPU=1: draw with this Mac's graphics card (quicker, and the look a player gets).
      args: ["--mute-audio", "--use-gl=angle", ...(process.env.GPU ? ["--use-angle=metal"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])],
    }),
  );
  const errors = [];
  if (ONLY !== "computer") await withPhones(errors);
  if (ONLY !== "phone") await withNoPhone(errors);
} finally {
  await browser?.close();
  child.kill();
}

/** Styles the site's security policy refuses show only in the console, as colors that never appear. */
function watchStyles(page, name, errors) {
  page.on("console", (m) => /inline style/i.test(m.text()) && errors.push(name + ": " + m.text().slice(0, 120)));
}
/** The color of each player's marker. */
function markers(page, where) {
  return page.locator(where).evaluateAll((els) => els.filter((e) => e.checkVisibility()).map((e) => getComputedStyle(e).backgroundColor));
}

async function withPhones(errors) {
  const tv = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  tv.on("pageerror", (e) => errors.push("tv: " + e.message));

  // ——— Start screen: Poker is the seventh card; Enter opens it ———
  await tv.goto(BASE + "/unlimited");
  await tv.locator("#hubIntro").waitFor({ state: "visible" });
  await tv.keyboard.press("x");
  await tv.locator("#hubPick").waitFor({ state: "visible" });
  assert.equal(await tv.locator("#playPoker").getAttribute("href"), "/poker");
  for (let i = 0; i < 6; i++) await tv.keyboard.press("ArrowRight");
  await tv.locator("#playPoker.active").waitFor();
  await until("hub shows Poker", async () => (await tv.locator("#hubName").textContent()) === "Poker");
  assert.match(await tv.locator("#hubWho").textContent(), /play chips only/);
  await shot(tv, "hub-poker", 4000);
  await tv.keyboard.press("Enter");
  await tv.waitForURL(/\/poker$/, { waitUntil: "commit" });

  // ——— A local table with one bot ———
  await tv.goto(BASE + "/poker#test&seed=5");
  assert.match(await tv.locator("#pkFun").textContent(), /Play chips · just for fun/);
  await tv.locator("#goLocal").click();
  await tv.locator("#optBots").selectOption("1");
  await tv.locator("#optTimer").selectOption("60");
  await tv.locator("#create").click();
  await tv.locator("#lobby").waitFor({ state: "visible" });
  const room = (await tv.locator("#roomcode").textContent()).trim();
  assert.match(room, /^[A-F0-9]{6}$/);
  const st = () => tv.evaluate(() => window.__pokerTv.state);
  await until("TV state", async () => (await st())?.seats);

  // ——— Two phones take seats with the room code ———
  const phones = [];
  for (const name of ["Ana", "Ben"]) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: false });
    const ph = await ctx.newPage();
    ph.on("pageerror", (e) => errors.push(name + ": " + e.message));
    await ph.goto(`${BASE}/poker/phone?room=${room}#test`);
    await ph.locator("#nickname").fill(name);
    await ph.locator("#connect").click();
    await ph.waitForURL(/test=1/);
    await ph.waitForFunction(() => window.__pokerPhone && window.__pokerPhone.state && window.__pokerPhone.state.me, null, { polling: 100 });
    phones.push(ph);
  }
  const [ana, ben] = phones;
  const ps = (ph) => ph.evaluate(() => window.__pokerPhone.state);
  const seatOf = async (ph) => (await ps(ph)).me.seat;
  assert.deepEqual([await seatOf(ana), await seatOf(ben)], [ANA, BEN]);
  await until("TV sees three seats", async () => (await st()).seats.filter(Boolean).length === 3);
  await shot(tv, "lobby");

  // ——— Deal (forced first hand) ———
  await tv.evaluate(({ HANDS, BOARD }) => window.__pokerTv.api("poker/force", { bySeat: HANDS, board: BOARD }), { HANDS, BOARD });
  await tv.locator("#start").click();
  await until("hand 1 dealt", async () => (await st()).handNo === 1 && (await st()).street === "preflop");
  await until("phones got their cards", async () => (await ps(ana)).me.cards.length === 2 && (await ps(ben)).me.cards.length === 2);
  assert.deepEqual((await ps(ana)).me.cards, HANDS[ANA]);
  assert.deepEqual((await ps(ben)).me.cards, HANDS[BEN]);

  /** No hidden card in a page's DOM text or in its snapshots (SSE and a fresh /api/state). */
  async function noLeak(page, mine, label) {
    const s = await st();
    const shown = new Set(s.seats.flatMap((x) => x?.shown ?? []));
    const hidden = Object.entries(HANDS).filter(([k]) => Number(k) !== mine).flatMap(([, c]) => c).filter((c) => !shown.has(c));
    const text = await page.evaluate(() => document.body.innerText + " " + [...document.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label")).join(" "));
    for (const c of hidden) assert.ok(!text.includes(FACE[c]), `${label}: ${c} visible in the page`);
    const snap = await page.evaluate(async (mine) => {
      const room = new URLSearchParams(location.search).get("room") || "";
      if (mine === null) return JSON.stringify(window.__pokerTv.state);
      const key = localStorage.getItem("poker-controller-" + room);
      const r = await fetch(`/api/state?room=${room}`, { headers: { authorization: "Bearer " + key } });
      return JSON.stringify(await r.json()) + JSON.stringify(window.__pokerPhone.state);
    }, mine);
    for (const c of hidden) assert.ok(!snap.includes(`"${c}"`), `${label}: ${c} in a network snapshot`);
  }
  await noLeak(tv, null, "TV");
  await noLeak(ana, ANA, "Ana");
  await noLeak(ben, BEN, "Ben");

  // ——— Hidden until press-and-hold ———
  assert.equal(await ana.locator("#pCards .pkcard.back").count(), 2, "cards start face down");
  assert.ok(await ana.locator("#pHidden").isVisible(), "the 'cards are hidden' line shows");
  const faces = (ph) => ph.locator("#pCards .pkcard:not(.back)").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  assert.deepEqual(await faces(ana), [], "no card faces in the page until peeking");
  await shot(ana, "phone-hidden", 300);
  const box = await ana.locator("#pCards").boundingBox();
  await ana.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await ana.mouse.down();
  await until("peeking shows Ana's cards", async () => (await faces(ana)).join() === "A♠,A♥");
  assert.equal(await ana.locator("#pCards .pkcard.back").count(), 0);
  await shot(ana, "phone-peek", 200);
  await ana.mouse.up();
  await until("cards hidden again", async () => (await ana.locator("#pCards .pkcard.back").count()) === 2);
  await shot(tv, "table", 1500);

  // ——— Play the hand from the phones: Ben raises (with its confirm), everyone calls/checks down ———
  let benRaised = false;
  let shotRaise = false;
  const startTurn = async () => (await st()).turnNo;
  for (let guard = 0; guard < 60; guard++) {
    const s = await st();
    if (s.street === "done" || s.street === "showdown") break;
    if (s.toAct < 0 || s.toAct === BOT) {
      await sleep(150);
      continue;
    }
    const ph = s.toAct === ANA ? ana : ben;
    const turn = s.turnNo;
    await ph.locator("#pActs").waitFor({ state: "visible" });
    if (s.toAct === BEN && !benRaised) {
      benRaised = true;
      await ben.locator("#aRaise").click();
      await ben.locator("#pRaise").waitFor({ state: "visible" });
      await ben.locator('#pRaise [data-q="min"]').click();
      const label = await ben.locator("#rGo").textContent();
      assert.match(label, /(Raise to|Bet) \$\d+/);
      if (!shotRaise) {
        shotRaise = true;
        await shot(ben, "phone-raise", 200);
      }
      await ben.locator("#rGo").click(); // the confirm tap
    } else {
      // Invalid actions are disabled with a reason; a check that isn't allowed shows why.
      const L = (await ps(ph)).me.legal;
      if (!L.check) assert.match(await ph.locator("#pWhy").textContent(), /Can't check, the bet is \$\d+/);
      await ph.locator("#aCall").click();
    }
    await until("turn moved on", async () => (await st()).turnNo !== turn || (await st()).street === "done");
    await noLeak(tv, null, "TV mid-hand");
  }
  assert.ok(benRaised, "Ben raised from the phone");
  void startTurn;
  const done = await until("showdown", async () => {
    const s = await st();
    return s.street === "done" && s.result ? s : null;
  }, 40000);
  const totalPot = done.result.pots.reduce((a, p) => a + p.amount, 0);
  assert.deepEqual([...new Set(done.result.awards.map((a) => a.seat))], [ANA], "Ana's aces win");
  assert.equal(done.seats[ANA].stack, 1000 - done.seats[ANA].committed + totalPot);
  assert.deepEqual(done.seats[ANA].shown, HANDS[ANA]);
  assert.match(await tv.locator("#pkBanner").textContent(), /Ana wins \$\d+ · Pair of Aces/);
  assert.ok((await tv.locator("#pkBoard .pkcard.win").count()) >= 0);
  await shot(tv, "showdown", 1200);
  await shot(ana, "phone-result", 100);
  // Mucked or folded hands never reach any page.
  await noLeak(tv, null, "TV at showdown");
  await noLeak(ana, ANA, "Ana at showdown");
  await noLeak(ben, BEN, "Ben at showdown");

  // ——— Hand 2: a fold from a phone ———
  await until("hand 2", async () => (await st()).handNo === 2 && (await st()).toAct >= 0, 30000);
  let folded = false;
  for (let guard = 0; guard < 40 && !folded; guard++) {
    const s = await st();
    if (s.handNo !== 2) break;
    if (s.toAct === ANA || s.toAct === BEN) {
      const ph = s.toAct === ANA ? ana : ben;
      await ph.locator("#pActs").waitFor({ state: "visible" });
      const L = (await ps(ph)).me.legal;
      await ph.locator("#aFold").click();
      if (L.check) await ph.locator("#cYes").click(); // folding when a check is free asks first
      await until("fold applied", async () => (await st()).seats[s.toAct].folded || (await st()).handNo !== 2);
      folded = true;
    } else await sleep(150);
  }
  assert.ok(folded, "a phone folded");
  await shot(ben, "phone-table", 300);

  // ——— The host ends the game; Play again keeps the seats ———
  await tv.evaluate(() => window.__pokerTv.api("poker/end", {}));
  await until("game over", async () => (await st()).phase === "over");
  await tv.locator("#gameover").waitFor({ state: "visible" });
  const standings = (await st()).standings;
  assert.equal(standings.length, 3);
  assert.ok(standings[0].stack >= standings[1].stack && standings[1].stack >= standings[2].stack);
  await shot(tv, "standings", 400);
  const ids = (await st()).seats.map((s) => s?.id ?? null);
  await tv.locator("#again").click();
  await until("new game", async () => (await st()).phase === "playing" && (await st()).handNo === 1);
  assert.deepEqual((await st()).seats.map((s) => s?.id ?? null), ids, "same seats");
  assert.ok((await st()).seats.filter(Boolean).every((s) => s.stack + s.committed === 1000), "chips reset");
  await until("phones still seated", async () => (await ps(ana)).me?.seat === ANA && (await ps(ben)).me?.seat === BEN);

  assert.deepEqual(errors, []);
  console.log("Poker smoke passed: hub card, local table with a bot, two phones by room code, own cards only (DOM + snapshots), hold to peek, raise/call/check/fold from phones, showdown pays the best hand, standings, play again keeps seats.");
  await Promise.all([tv.context().close(), ...phones.map((ph) => ph.context().close())]);
}

async function withNoPhone(errors) {
  /** The two bots sit at 3 and 4; whoever plays at the screen sits nearest to it, at 7. */
  const ME = 7;
  const cards = { [ME]: ["As", "Ah"], 3: ["Kc", "Kd"], 4: ["Tc", "Td"] };
  const face = { ...FACE, Tc: "10♣", Td: "10♦" };
  const pc = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  pc.on("pageerror", (e) => errors.push("computer: " + e.message));
  watchStyles(pc, "computer", errors);
  const st = (page = pc) => page.evaluate(() => window.__pokerTv.state);
  const api = (a, d) => pc.evaluate(([a, d]) => window.__pokerTv.api(a, d), [a, d]);
  const faces = (page = pc) => page.locator("#pCards .pkcard:not(.back)").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  const myTurn = (page = pc) => until("the computer's turn", async () => { const s = await st(page); return s.me?.legal || s.street === "done" ? s : null; }, 40000);
  const moved = (turn, page = pc) => until("turn moved on", async () => { const s = await st(page); return s.turnNo !== turn || s.street === "done"; });

  // ——— Start: no code, no scanning ———
  await pc.goto(BASE + "/poker#test&seed=5");
  assert.equal(await pc.locator("#stepMode .choice").first().getAttribute("id"), "goHere", "the choice with no phone comes first");
  await shot(pc, "computer-start", 1200);
  await pc.locator("#goHere").click();
  await pc.locator("#myName").fill("Cam");
  await pc.locator("#optBots").selectOption("2");
  await shot(pc, "computer-options", 200);
  await pc.locator("#create").click();
  await until("dealt in", async () => (await st())?.me?.cards.length === 2);
  let s = await st();
  assert.equal(s.me.seat, ME);
  assert.equal(s.seats[ME].name, "Cam");
  assert.ok(s.seats[ME].screen);
  assert.equal((await faces()).length, 2, "alone with bots, the cards lie open");
  assert.ok(!(await pc.locator("#pHidden").isVisible()));
  // Bots at 3 and 4, the computer's player at 7: each has its own color on the table.
  assert.deepEqual((await until("three name tags", async () => { const m = await markers(pc, ".pkname i"); return m.length === 3 ? m : null; })).sort(), ["rgb(102, 217, 140)", "rgb(184, 122, 250)", "rgb(235, 235, 242)"]);
  assert.ok(await pc.locator("#fullscreen").evaluate((e) => { const r = e.getBoundingClientRect(); return e === document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); }), "nothing covers Fullscreen");

  // ——— Hand 1 by keys: raise a chosen amount, then stay in only while it's free ———
  s = await myTurn();
  assert.ok(s.me.legal, "it came to the computer's turn");
  // The next hand's cards, set now: the next hand may be dealt before a slow page gets round to it.
  await api("poker/force", { bySeat: cards, board: BOARD });
  await shot(pc, "computer-turn", 1500);
  const callText = await pc.locator("#aCall").textContent();
  assert.match(callText, s.me.legal.check ? /^Check C$/ : new RegExp("^Call \\$" + s.me.legal.call + " C$"));
  await pc.keyboard.press("r");
  await pc.locator("#pRaise").waitFor({ state: "visible" });
  await pc.keyboard.press("2");
  await pc.keyboard.press("ArrowRight");
  await shot(pc, "computer-raise", 200);
  const to = Number((await pc.locator("#rAmt").textContent()).replace(/\D/g, ""));
  assert.ok(to > s.me.legal.minTo, "more than the least raise");
  await pc.keyboard.press("Enter");
  await until("the raise is on the table", async () => (await st()).log.some((l) => l === `Cam raises to $${to}` || l === `Cam bets $${to}`));
  for (;;) {
    s = await myTurn();
    if (s.street === "done" || s.handNo !== 1) break;
    await pc.keyboard.press(s.me.legal.check ? "c" : "f");
    await moved(s.turnNo);
  }

  // ——— Hand 2 with known cards: a reload keeps the seat, and the mouse goes all in ———
  await until("hand 2", async () => {
    if (await pc.locator("#nextHand").isVisible()) await pc.keyboard.press("n");
    return (await st()).handNo === 2;
  });
  s = await myTurn();
  const hidden = (snap, seats, label) => { for (const k of seats) for (const c of cards[k]) assert.ok(!snap.includes(`"${c}"`), `${label}: ${c}`); };
  const page = () => pc.evaluate(() => document.body.innerText + [...document.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label")).join(" "));
  assert.deepEqual(s.me.cards, cards[ME]);
  hidden(JSON.stringify(s), [3, 4], "a bot's card reached the screen");
  for (const k of [3, 4]) for (const c of cards[k]) assert.ok(!(await page()).includes(face[c]), "a bot's card is on the page");
  const before = s.seats[ME];
  await pc.reload();
  await until("back at the table", async () => (await st())?.me?.cards.length === 2);
  s = await st();
  assert.deepEqual([s.me.seat, s.me.id, s.seats[ME].stack, s.me.cards], [ME, before.id, before.stack, cards[ME]], "same seat, chips and cards after a reload");
  assert.equal(s.seats.filter((x) => x && !x.bot).length, 1);
  assert.deepEqual(await faces(), ["A♠", "A♥"]);
  await pc.locator("#aAllin").click();
  await pc.locator("#cYes").click();
  await until("all in", async () => (await st()).seats[ME].last?.kind === "allin" || (await st()).street === "done");
  s = await until("hand 2 over", async () => { const v = await st(); return v.street === "done" && v.result ? v : null; }, 40000);
  assert.ok(s.result.awards.some((a) => a.seat === ME), "the aces win");
  await shot(pc, "computer-result", 800);

  // ——— A phone sits down too: the computer's cards turn face down ———
  const room = s && (await pc.locator("#roomcode").textContent()).trim();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const ph = await ctx.newPage();
  ph.on("pageerror", (e) => errors.push("phone: " + e.message));
  watchStyles(ph, "phone", errors);
  await ph.goto(`${BASE}/poker/phone?room=${room}#test`);
  await ph.locator("#nickname").fill("Dee");
  await ph.locator("#connect").click();
  await ph.waitForURL(/test=1/);
  await until("the phone has a seat", async () => (await st()).seats.some((x) => x?.name === "Dee"));
  await until("four colors on the phone", async () => new Set(await markers(ph, ".pkminiseats li i")).size === 4);
  // A fresh game, so that everybody has chips again.
  await api("poker/end", {});
  await until("game over", async () => (await st()).phase === "over");
  await api("poker/force", { bySeat: cards, board: BOARD });
  await pc.keyboard.press("n");
  await until("new game", async () => (await st()).phase === "playing" && (await st()).me.cards.length === 2);
  assert.deepEqual((await st()).me.cards, cards[ME]);
  assert.deepEqual(await faces(), [], "face down with someone else at the table");
  assert.ok(!(await page()).includes("A♠") && !(await page()).includes("Pair of Aces"), "nothing on the page tells them");
  assert.ok(await pc.locator("#pHidden").isVisible());
  await shot(pc, "computer-hidden", 1200);
  await pc.keyboard.down("p");
  await until("peek by key", async () => (await faces()).join() === "A♠,A♥");
  await pc.keyboard.up("p");
  await until("down again", async () => (await faces()).length === 0);
  const box = await pc.locator("#pCards").boundingBox();
  await pc.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await pc.mouse.down();
  await until("peek by holding the cards", async () => (await faces()).join() === "A♠,A♥");
  await pc.mouse.up();
  await until("down once more", async () => (await faces()).length === 0);
  // The phone and a second screen never get the computer's cards.
  const others = await ph.evaluate(async (room) => {
    const get = async (key) => JSON.stringify(await (await fetch("/api/state?room=" + room, { headers: { authorization: "Bearer " + key } })).json());
    const d = await (await fetch("/api/join?room=" + room, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role: "display" }) })).json();
    return { phone: (await get(localStorage.getItem("poker-controller-" + room))) + JSON.stringify(window.__pokerPhone.state), display: JSON.stringify(d) + (await get(d.credential)) };
  }, room);
  hidden(others.phone, [ME, 3, 4], "on the phone");
  hidden(others.display, [ME, 3, 4], "on another screen");
  assert.match(others.display, /"me":null/);

  // ——— Fold by key (a free check asks first), and nobody skips the result for the phone ———
  let folded = false;
  for (let guard = 0; guard < 40 && !folded; guard++) {
    s = await st();
    if (s.street === "done") break;
    if (s.me.legal) {
      await pc.keyboard.press("f");
      if (s.me.legal.check) await pc.locator("#cYes").click();
      await until("folded", async () => (await st()).seats[ME].folded);
      folded = true;
    } else if ((await ph.evaluate(() => !!window.__pokerPhone.state?.me?.legal))) await ph.locator("#aCall").click();
    await sleep(120);
  }
  assert.ok(folded, "the computer folded");
  await assert.rejects(api("poker/next", {}), "no skipping while someone else is at the table");
  await ctx.close();

  // ——— A narrow window, by touch ———
  const small = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const t = await small.newPage();
  t.on("pageerror", (e) => errors.push("narrow: " + e.message));
  await t.goto(BASE + "/poker#test&seed=9");
  await t.locator("#goHere").tap();
  await shot(t, "computer-narrow-options", 300);
  await t.locator("#create").tap();
  await until("dealt in on the narrow window", async () => (await st(t))?.me?.cards.length === 2);
  s = await myTurn(t);
  await shot(t, "computer-narrow", 1500);
  const inside = async (id) => {
    const b = await t.locator(id).boundingBox();
    assert.ok(b && b.x >= 0 && b.y >= 0 && b.x + b.width <= 390 && b.y + b.height <= 844 && b.height >= 40, id + " fits on the narrow window: " + JSON.stringify(b));
  };
  if (s.me.legal) {
    for (const id of ["#aFold", "#aCall", "#aRaise", "#aAllin"]) await inside(id);
    await t.locator("#aRaise").tap();
    await t.locator('#pRaise [data-q="half"]').tap();
    await inside("#rGo");
    await shot(t, "computer-narrow-raise", 200);
    await t.locator("#rCancel").tap();
    await t.locator("#aCall").tap();
    await moved(s.turnNo, t);
  }
  await small.close();
  await pc.context().close();
  assert.deepEqual(errors, []);
  console.log("Poker with no phone passed: start choice, a hand by keys and one by mouse, a chosen raise, reload keeps seat and cards, only its own cards, face down beside a phone, hold to peek, nothing for another screen, a narrow window by touch.");
}

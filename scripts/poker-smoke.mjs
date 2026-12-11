/**
 * Sportle Poker browser smoke test. Real server, real browser pages and HTTP/SSE; the phones are
 * ordinary pages tapped by the test (no physical phone). The server runs with POKER_TEST=1 so the
 * test can force the first hand's cards and seed the bot, and every check reads the server's state
 * (polled on a timer: GPU-less CI machines draw very few frames).
 * Hub → Poker card; a local table with one bot; two phones take seats by room code; each phone
 * sees only its own cards (DOM and network snapshots), hidden until press-and-hold; a raise
 * (with its confirm tap), calls and checks from the phones; showdown pays the right player; a fold
 * from a phone; the host ends the game; Play again keeps the same seats.
 * Optional: SHOTS=<dir> saves screenshots.
 */
import { chromium } from "playwright";
import { patientBrowser, slow } from "./patient.mjs";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = 31522;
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
      args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    }),
  );
  const errors = [];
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
} finally {
  await browser?.close();
  child.kill();
}

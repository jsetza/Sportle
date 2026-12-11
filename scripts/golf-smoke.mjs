/**
 * Sportle Golf browser smoke test. Real server, real browser pages and HTTP/SSE; the phones are
 * pages with SYNTHETIC sensor events (NOT a physical phone test).
 * Hub → Golf; two phones (one right-, one left-handed) join one QR room and finish setup (motion,
 * hand, address, two practice swings); turns alternate; a drive lands on the fairway; the hole is
 * played out with swings planned by the server's own shot planner, so a putt drops; the hole's
 * score is recorded on the scorecard. Every check reads the server's state (via the phone's
 * snapshot), polled on a timer, because GPU-less CI machines draw very few frames.
 * Optional: SHOTS=<dir> saves screenshots (each course, the cameras, the scorecard, the phone).
 */
import { chromium } from "playwright";
import { patientBrowser, slow } from "./patient.mjs";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import { joinPhone, swing, pose, ADDRESS } from "./golf-phone.mjs";
import { plan } from "../src/server/golf.ts";

const PORT = 31498;
const SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const child = spawn(process.execPath, ["src/server/index.ts"], {
  env: { ...process.env, HOST: "127.0.0.1", PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});
const serverErr = [];
child.stderr.on("data", (d) => serverErr.push(String(d)));
let browser;
const BASE = `http://127.0.0.1:${PORT}`;
async function until(what, fn, ms = 15000) {
  const end = Date.now() + slow(ms);
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw Error("Timed out: " + what + (serverErr.length ? "\nServer errors:\n" + serverErr.join("") : ""));
    await new Promise((ok) => setTimeout(ok, 100));
  }
}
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
  const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 } }),
    ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const a = await ctxA.newPage(),
    b = await ctxB.newPage();
  for (const p of [tv, a, b]) p.on("pageerror", (e) => errors.push(e.message));
  // Start screen: Golf is the fifth card; Enter opens it.
  await tv.goto(BASE + "/unlimited");
  await tv.locator("#hubIntro").waitFor({ state: "visible" });
  await tv.keyboard.press("x");
  await tv.locator("#hubPick").waitFor({ state: "visible" });
  assert.equal(await tv.locator("#playGolf").getAttribute("href"), "/golf");
  for (let i = 0; i < 4; i++) await tv.keyboard.press("ArrowRight");
  await tv.locator("#playGolf.active").waitFor();
  await until("hub shows Golf", async () => (await tv.locator("#hubName").textContent()) === "Golf");
  if (SHOTS) {
    await tv.waitForTimeout(1200);
    await tv.screenshot({ path: SHOTS + "/hub-golf.png" });
  }
  await tv.keyboard.press("Enter");
  await tv.waitForURL(/\/golf$/, { waitUntil: "commit" });
  // Multiplayer, Maple Hollow, no wind (so the fairway check doesn't depend on a gust).
  await tv.goto(BASE + "/golf?calm=1#test");
  await tv.locator("#goMulti").click();
  await tv.locator("label[for=gc-maple]").click();
  if (SHOTS) {
    await tv.waitForTimeout(800);
    await tv.screenshot({ path: SHOTS + "/menu-maple.png" });
  }
  await tv.locator("#create").click();
  await tv.locator("#lobby").waitFor({ state: "visible" });
  const room = (await tv.locator("#roomcode").textContent()).trim();
  assert.match(room, /^[A-F0-9]{6}$/);
  assert.match(await tv.locator("#pairHint").textContent(), /HTTPS/);
  await joinPhone(a, BASE, room, "Ana", { hand: "right" });
  await joinPhone(b, BASE, room, "Ben", { hand: "left" });
  const st = (p) => p.evaluate(() => window.__golfPhone.state);
  const golfer = async (name) => (await st(a))?.players.find((q) => q.name === name);
  await until("both golfers ready", async () => {
    const s = await st(a);
    return s && s.players.length === 2 && s.players.every((q) => q.ready);
  });
  assert.equal((await golfer("Ben")).hand, "left", "Ben plays left-handed");
  const saved = await a.evaluate(() => JSON.parse(localStorage.getItem("sportle-golf") || "null"));
  assert.ok(saved && saved.normal > 10 && saved.normal < 16, "practice swings learned a normal swing: " + JSON.stringify(saved));
  if (SHOTS) {
    await a.screenshot({ path: SHOTS + "/phone-ready.png" });
    await tv.screenshot({ path: SHOTS + "/lobby.png" });
  }
  await tv.locator("#start").click();
  await until("hole 1 fly-over", async () => (await st(a))?.phase === "flyover", 20000);
  if (SHOTS) {
    await tv.waitForTimeout(1500);
    await tv.screenshot({ path: SHOTS + "/flyover-maple.png" });
  }
  await until("first shot", async () => (await st(a))?.phase === "aim", 20000);
  const phones = { Ana: a, Ben: b };
  const upName = async () => {
    const s = await st(a);
    return s.players[s.turn].name;
  };
  /** The golfer who is up plays the server planner's shot with a synthetic swing. */
  async function playShot(label) {
    const s = await st(a);
    const p = s.players[s.turn];
    const page = phones[p.name];
    await until(p.name + "'s phone shows YOUR SHOT", () => page.evaluate(() => document.body.classList.contains("myturn")));
    const pl = plan(structuredClone(s), structuredClone(p));
    await page.evaluate(([club, aim]) => {
      window.__golfPhone.setClub(club);
      window.__golfPhone.setAim(aim);
    }, [pl.club, pl.aim]);
    // Let a packet carry the club and aim before the swing.
    await until("aim reaches the server", async () => {
      const q = (await st(a)).players.find((x) => x.id === p.id);
      return q.club === pl.club && Math.abs(q.aim - Math.round(pl.aim * 2) / 2) < 0.01;
    });
    const normal = await page.evaluate(() => window.__golfPhone.reader.normal);
    const shots0 = s.shots;
    if (pl.club === "putter") await swing(page, { hand: p.hand, putt: true, peak: Math.max(0.22, pl.putt / 3.2) });
    else await swing(page, { hand: p.hand, peak: normal * pl.power });
    await until(label + ": the shot is struck", async () => (await st(a)).shots > shots0);
    const r = await until(label + ": the ball comes to rest", async () => {
      const q = await st(a);
      return (q.phase === "result" || q.phase === "holeover") && q.shot && q.shot.stroke && q.shot.by === p.id && q.shot;
    }, 40000);
    console.log(`${label}: ${p.name} ${r.club} ${r.putt ? r.power + " m putt" : Math.round(r.power * 100) + "%"} → ${r.surface}, total ${r.total} m, ${r.left} m left${r.callout ? " · " + r.callout : ""}`);
    return r;
  }
  // Ana (first on the tee) drives: it lands on the fairway.
  assert.equal(await upName(), "Ana", "Ana has the honour on hole 1");
  if (SHOTS) {
    await tv.waitForTimeout(800);
    await tv.screenshot({ path: SHOTS + "/aim-maple.png" });
    await a.screenshot({ path: SHOTS + "/phone-your-shot.png" });
  }
  const drive = await playShot("Ana's drive");
  assert.equal(drive.club, "driver");
  assert.equal(drive.surface, "fairway", "the drive lands on the fairway: " + JSON.stringify(drive));
  assert.ok(drive.total > 150, "a full drive goes a long way: " + drive.total);
  if (SHOTS) await a.screenshot({ path: SHOTS + "/phone-result.png" });
  // Turns alternate: Ben hasn't teed off, so he's next (then whoever is furthest from the hole).
  await until("Ben is up", async () => (await st(a)).phase === "aim" && (await upName()) === "Ben", 20000);
  const benDrive = await playShot("Ben's drive");
  assert.ok(benDrive.total > 120, "Ben's drive went down the hole: " + benDrive.total);
  // Play the hole out: furthest from the hole plays next, until both have holed out.
  let putts = 0,
    dropped = false,
    seenGreen = false;
  for (let i = 0; i < 18; i++) {
    const s = await until("next shot or hole over", async () => {
      const q = await st(a);
      return (q.phase === "aim" || q.phase === "holeover" || q.phase === "flyover") && q;
    }, 20000);
    if (s.phase !== "aim" || s.hole !== 0) break;
    const p = s.players[s.turn];
    const far = Math.max(...s.players.filter((q) => !q.holed && !q.picked).map((q) => Math.hypot(q.x - s.pin.x, q.y - s.pin.y)));
    assert.ok(Math.abs(Math.hypot(p.x - s.pin.x, p.y - s.pin.y) - far) < 0.02, "furthest from the hole plays next");
    if (SHOTS && p.lie === "green" && !seenGreen) {
      seenGreen = true;
      await tv.waitForTimeout(800);
      await tv.screenshot({ path: SHOTS + "/green-view.png" });
    }
    const r = await playShot(`Shot ${i + 3}`);
    if (r.putt) putts++;
    if (r.putt && (r.callout === "BIRDIE" || r.callout === "PAR" || r.callout === "BOGEY" || r.callout === "EAGLE" || r.callout === "DOUBLE BOGEY" || r.left === 0)) dropped = true;
  }
  assert.ok(putts > 0 && dropped, `a putt dropped (${putts} putts)`);
  const done = await until("hole 1 over", async () => {
    const q = await st(a);
    return (q.phase === "holeover" || q.hole > 0) && q;
  }, 20000);
  for (const p of done.players) assert.ok(Number.isInteger(p.card[0]) && p.card[0] >= 2 && p.card[0] <= 10, `${p.name}'s hole 1 score recorded: ${p.card[0]}`);
  console.log("Hole 1 scores:", done.players.map((p) => `${p.name} ${p.card[0]}`).join(", "));
  // The TV's scorecard shows them.
  await until("scorecard on the TV", () => tv.evaluate(() => /Ana/.test(document.getElementById("card")?.textContent || "")));
  if (SHOTS) {
    await tv.waitForTimeout(600);
    await tv.screenshot({ path: SHOTS + "/scorecard.png" });
  }
  // Inputs from a phone that isn't up are ignored: Ben swings while it's Ana's turn (or vice versa).
  await until("hole 2 tee shot", async () => (await st(a)).phase === "aim" && (await st(a)).hole === 1, 30000);
  const s2 = await st(a);
  const idle = s2.players[s2.turn].name === "Ana" ? b : a;
  await idle.evaluate(() => window.__golfPhone.inject({ power: 1, path: 0, face: 0, tempo: 1, peak: 13, putt: 0 }));
  await idle.waitForTimeout(slow(600));
  assert.equal((await st(a)).shots, s2.shots, "a swing from the phone that isn't up hits nothing");
  console.log("Swing from the phone that isn't up: ignored");
  if (SHOTS) {
    // The overhead map, the second course and the practice modes.
    await tv.locator("#view").click();
    await tv.waitForTimeout(1200);
    await tv.screenshot({ path: SHOTS + "/overhead-maple.png" });
    await tv.locator("#view").click();
    const host = (path, body = {}) =>
      tv.evaluate(async ([path, body]) => {
        const h = JSON.parse(sessionStorage.getItem("golf-host"));
        const r = await fetch(`/api/${path}?room=${h.room}`, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + h.credential }, body: JSON.stringify(body) });
        return r.json();
      }, [path, body]);
    for (const [mode, course, name] of [
      ["course", "gull", "gull"],
      ["range", "maple", "range"],
      ["putting", "maple", "putting"],
    ]) {
      await host("golf/lobby");
      await until("lobby", async () => (await st(a)).phase === "lobby");
      await host("golf/options", { mode, course });
      await until("options " + name, async () => (await st(a)).mode === mode && (await st(a)).course === course);
      await host("start");
      await until("play " + name, async () => (await st(a)).phase === "flyover" || (await st(a)).phase === "aim", 20000);
      if (mode === "course") {
        await tv.waitForTimeout(1800);
        await tv.screenshot({ path: SHOTS + "/flyover-gull.png" });
        await until("aim gull", async () => (await st(a)).phase === "aim", 20000);
        await tv.waitForTimeout(900);
        await tv.screenshot({ path: SHOTS + "/aim-gull.png" });
        await playShot("Gull Point drive");
        await tv.screenshot({ path: SHOTS + "/result-gull.png" });
      } else {
        await tv.waitForTimeout(900);
        await playShot(name);
        await tv.waitForTimeout(400);
        await tv.screenshot({ path: SHOTS + `/${name}.png` });
      }
    }
    await pose(a, ADDRESS);
  }
  assert.deepEqual(errors, [], "no page errors");
  console.log("Golf smoke OK: hub → golf, two phones set up (right and left hand), turns alternate, a drive lands on the fairway, a putt drops, the hole's score is recorded, a phone that isn't up can't hit");
} finally {
  await browser?.close();
  child.kill();
}

/**
 * Sportle Bomber Missions browser smoke test. Real server, real browser pages and HTTP/SSE; the
 * phones are pages with SYNTHETIC sensor events (NOT a physical phone test).
 *
 * Hub → Bomber Missions; the TV opens the hangar; a pilot phone and a gunner phone join and finish
 * setup; First Flight starts (the flyover is skipped); the pilot throttles up and lifts off, and
 * banking the phone banks the plane (loopback tilt → server bank delay printed); the gunner points
 * the phone and the turret follows, and FIRE fires (aim → fire delay printed); the pilot opens the
 * BOMB BAY and taps DROP (DROP → release delay printed); then the server's scripted planner (a
 * test-only switch, SPORTLE_TEST=1) flies the rest: a practice bomb hits a target, the mission
 * completes with stars, and the next mission unlocks and can be picked.
 * Everything is judged on the server's state as the pages receive it (the CI runners have no GPU).
 * Optional: SHOTS=<dir> saves screenshots along the way.
 */
import { chromium } from "playwright";
import { patientBrowser, slow } from "./patient.mjs";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { joinGunner, joinPilot, point, pose, stick } from "./bomber-phone.mjs";

const PORT = 31633;
const SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "bomber-smoke-"));
const child = spawn(process.execPath, ["src/server/index.ts"], {
  env: { ...process.env, HOST: "127.0.0.1", PORT: String(PORT), SPORTLE_TEST: "1", DATA_DIR: DATA },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverErr = "";
child.stderr.on("data", (d) => (serverErr += d));
let browser;
const BASE = `http://127.0.0.1:${PORT}`;
try {
  await new Promise((ok, no) => {
    child.stdout.once("data", ok);
    child.once("exit", (c) => no(Error("Server exited " + c)));
    setTimeout(() => no(Error("Server startup timeout")), 5000).unref();
  });
  browser = patientBrowser(
    await chromium.launch({
      headless: true,
      ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
      args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    }),
  );
  const errors = [];
  const tv = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const a = await (await browser.newContext({ viewport: { width: 844, height: 390 } })).newPage(),
    g = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  for (const p of [tv, a, g]) p.on("pageerror", (e) => errors.push(e.message));
  for (const p of [tv, a, g]) p.on("console", (m) => /Content Security Policy/.test(m.text()) && p.url().includes("/bomber") && errors.push("CSP on " + p.url() + ": " + m.text().slice(0, 120)));
  // Start screen: Bomber Missions is the tenth card (after Sky Aces); Enter opens it.
  await tv.goto(BASE + "/unlimited", { waitUntil: "domcontentloaded" });
  await tv.locator("#hubIntro").waitFor({ state: "visible" });
  await tv.keyboard.press("x");
  await tv.locator("#hubPick").waitFor({ state: "visible" });
  assert.equal(await tv.locator("#playBomber").getAttribute("href"), "/bomber");
  for (let i = 0; i < 9; i++) await tv.keyboard.press("ArrowRight");
  await tv.locator("#playBomber.active").waitFor();
  if (SHOTS) {
    await tv.waitForTimeout(3500);
    await tv.screenshot({ path: SHOTS + "/hub-bomber.png" });
  }
  await tv.keyboard.press("Enter");
  await tv.waitForURL(/\/bomber$/, { waitUntil: "commit" });

  await tv.goto(BASE + "/bomber#test");
  await tv.locator("#create").click();
  await tv.locator("#lobby").waitFor({ state: "visible" });
  const room = (await tv.locator("#roomcode").textContent()).trim();
  assert.match(room, /^[A-F0-9]{6}$/);
  assert.match(await tv.locator("#pairHint").textContent(), /HTTPS/);
  await tv.locator("#campaign").waitFor({ state: "visible" });
  assert.equal(await tv.locator(".bmis:not(.locked)").count(), 1, "only First Flight is open at first");
  await joinPilot(a, BASE, room, "Ana");
  await joinGunner(g, BASE, room, "Ben");
  await tv.locator("#crew li", { hasText: "Ben" }).waitFor();
  assert.match(await tv.locator("#crew").textContent(), /Pilot\s*Ana/);
  assert.match(await tv.locator("#crew").textContent(), /Gunner\s*Ben/);
  if (SHOTS) await tv.screenshot({ path: SHOTS + "/bomber-campaign.png" });
  const st = (p) => p.evaluate(() => window.__bomberPhone.state);
  // First Flight: briefing → start → skip the flyover.
  await tv.locator('.bmis[data-m="first-flight"]').click();
  await tv.locator("#briefing").waitFor({ state: "visible" });
  assert.match(await tv.locator("#briefTitle").textContent(), /First Flight/);
  await tv.locator("#start").click();
  await a.waitForFunction(() => window.__bomberPhone.state?.phase === "intro", null, { timeout: slow(10000) });
  await tv.locator("#skipIntro").click();
  await a.waitForFunction(() => window.__bomberPhone.state?.phase === "play", null, { timeout: slow(10000) });
  // Take off: full throttle, then tip the top toward you.
  await a.evaluate(() => window.__bomberPhone.setThrottle(1));
  await a.waitForFunction(() => window.__bomberPhone.state.plane.v > 30, null, { timeout: slow(20000) });
  await pose(a, stick(0, -0.7));
  await a.waitForFunction(() => !window.__bomberPhone.state.plane.ground && window.__bomberPhone.state.plane.y > 70, null, { timeout: slow(30000) });
  await pose(a, stick(0, -0.2));
  console.log("Took off from the runway");
  // Bank: level the wings, then tilt the phone left and time it until the server banks left.
  await pose(a, stick(0, 0));
  await a.waitForFunction(() => Math.abs(window.__bomberPhone.state.plane.b) < 0.05, null, { timeout: slow(10000) });
  const t0 = Date.now();
  await pose(a, stick(-0.9, 0));
  await a.waitForFunction(() => window.__bomberPhone.state.plane.b < -0.05, null, { timeout: slow(8000), polling: 5 });
  const tilt = Date.now() - t0;
  await a.waitForFunction(() => window.__bomberPhone.state.plane.b < -0.25, null, { timeout: slow(8000) });
  console.log(`Banking the phone banks the plane (loopback tilt → server bank seen on the phone: ${tilt} ms)`);
  await pose(a, stick(0, -0.1));
  // Gunner: point right → the turret swings; hold FIRE → it fires.
  const g0 = Date.now();
  await g.evaluate((p) => (window.testPose = p), point(-30, 0));
  await g.waitForFunction(() => window.__bomberPhone.state?.plane?.turret.human && window.__bomberPhone.state.plane.turret.yaw > 0.4, null, { timeout: slow(8000), polling: 5 });
  const aimMs = Date.now() - g0;
  const box = await g.locator("#fireBtn").boundingBox();
  await g.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const f0 = Date.now();
  await g.mouse.down();
  await g.waitForFunction(() => window.__bomberPhone.state.plane.turret.firing, null, { timeout: slow(8000), polling: 5 });
  const fireMs = Date.now() - f0;
  await g.mouse.up();
  console.log(`Gunner phone aims the turret (aim → turret seen: ${aimMs} ms) and fires (FIRE → firing seen: ${fireMs} ms)`);
  if (SHOTS) await g.screenshot({ path: SHOTS + "/bomber-gunner-phone.png" });
  // Pilot: open the bomb bay, tap DROP → a practice bomb leaves the bay.
  await a.locator("#bayBtn").click();
  await a.waitForFunction(() => window.__bomberPhone.state.plane.bay, null, { timeout: slow(8000) });
  const bombs0 = (await st(a)).plane.bombs;
  const dbox = await a.locator("#dropBtn").boundingBox();
  await a.mouse.move(dbox.x + dbox.width / 2, dbox.y + dbox.height / 2);
  const d0 = Date.now();
  await a.mouse.down();
  await a.mouse.up();
  await a.waitForFunction((n) => window.__bomberPhone.state.plane.bombs < n, bombs0, { timeout: slow(8000), polling: 5 });
  const dropMs = Date.now() - d0;
  console.log(`DROP releases a bomb (DROP → release seen on the phone: ${dropMs} ms)`);
  if (SHOTS) await a.screenshot({ path: SHOTS + "/bomber-pilot-phone.png" });
  // The rest of the flight: the server's planner (test-only) flies the rings and bombs the targets.
  const cred = await tv.evaluate(() => JSON.parse(sessionStorage.getItem("bomber-host")));
  const demo = await tv.evaluate(async ({ room, credential }) => (await fetch("/api/bomber/demo?room=" + room, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify({ on: true, speed: 4 }) })).status, cred);
  assert.equal(demo, 200, "test-only planner switch");
  await a.waitForFunction(() => window.__bomberPhone.state.objectives.find((o) => o.id === "bomb")?.n >= 1, null, { timeout: slow(120000) });
  console.log("A practice bomb hit a target");
  await tv.locator("#debrief").waitFor({ state: "visible", timeout: slow(180000) });
  const res = (await st(a)).result;
  assert.ok(res.ok && res.stars >= 1, "mission complete with stars: " + JSON.stringify(res));
  assert.match(await tv.locator("#debStars").textContent(), /★/);
  assert.equal(res.unlocked, "supply-line");
  if (SHOTS) await tv.screenshot({ path: SHOTS + "/bomber-debrief.png" });
  console.log(`Mission complete: ${res.stars} star(s), ${res.hits}/${res.drops} hits; Supply Line unlocked`);
  // Next mission: its briefing opens; back on the map it's unlocked.
  await tv.locator("#next").click();
  await tv.locator("#briefTitle", { hasText: "Supply Line" }).waitFor({ timeout: slow(8000) });
  await tv.locator("#briefBack").click();
  await tv.locator("#campaign").waitFor({ state: "visible" });
  assert.equal(await tv.locator(".bmis:not(.locked)").count(), 2, "two missions open now");
  // Not signed in: the progress is kept in this browser.
  const local = await tv.evaluate(() => JSON.parse(localStorage.getItem("sportle-bomber-progress")));
  assert.ok(local?.stars?.["first-flight"] >= 1, "progress saved in the browser");
  assert.deepEqual(errors, [], "no page errors");
  const serverErrors = serverErr.split("\n").filter((l) => l.trim() && !/Warning|--trace-warnings/.test(l));
  assert.deepEqual(serverErrors, [], "no server errors");
  console.log(`LATENCY tilt→bank ${tilt} ms · aim→turret ${aimMs} ms · FIRE→firing ${fireMs} ms · DROP→release ${dropMs} ms (loopback, synthetic sensors)`);
  console.log("Bomber smoke OK: hub → Bomber Missions, pilot + gunner phones, take-off, bank, turret aim + fire, bay + drop, practice hit, mission complete with stars, next mission unlocked");
} finally {
  await browser?.close();
  child.kill();
  fs.rmSync(DATA, { recursive: true, force: true });
}

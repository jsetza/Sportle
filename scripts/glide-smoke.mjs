/**
 * Sportle Sky Glide browser smoke test. Real server, real browser pages and HTTP/SSE; the phones
 * are pages with SYNTHETIC sensor events (NOT a physical phone test).
 * Hub → Sky Glide; two phones join one room (one in each landscape grip) and finish the yoke
 * setup; split screen; banking a phone left turns its glider left on the server (and the loopback
 * delay from the tilt to the server's steering is printed); tipping it forward dives; BOOST; a
 * ring is collected; a checkpoint and the lap are counted; results are shown. While flying, a
 * small autopilot in this script turns and tips each phone (synthetic orientation events) to
 * follow the course. Everything is judged on the server's state, timed by its race clock.
 * Optional: SHOTS=<dir> saves screenshots along the way.
 */
import { chromium } from "playwright";
import { patientBrowser, slow } from "./patient.mjs";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import { joinPhone, yoke, pose, angleFor } from "./glide-phone.mjs";
import { course, pointAt } from "../src/shared/glide.ts";

const PORT = 31532;
const SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const child = spawn(process.execPath, ["src/server/index.ts"], {
  env: { ...process.env, HOST: "127.0.0.1", PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverErr = "";
child.stderr.on("data", (d) => (serverErr += d));
let browser;
const BASE = `http://127.0.0.1:${PORT}`;
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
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
  const ctxA = await browser.newContext({ viewport: { width: 844, height: 390 } }),
    ctxB = await browser.newContext({ viewport: { width: 844, height: 390 } });
  const a = await ctxA.newPage(),
    b = await ctxB.newPage();
  for (const p of [tv, a, b]) p.on("pageerror", (e) => errors.push(e.message));
  // Start screen: Sky Glide is the eighth card (after Poker); Enter opens it.
  await tv.goto(BASE + "/unlimited", { waitUntil: "domcontentloaded" });
  await tv.locator("#hubIntro").waitFor({ state: "visible" });
  await tv.keyboard.press("x");
  await tv.locator("#hubPick").waitFor({ state: "visible" });
  assert.equal(await tv.locator("#playGlide").getAttribute("href"), "/glide");
  for (let i = 0; i < 7; i++) await tv.keyboard.press("ArrowRight");
  await tv.locator("#playGlide.active").waitFor();
  if (SHOTS) {
    await tv.waitForTimeout(2500);
    await tv.screenshot({ path: SHOTS + "/hub-glide.png" });
  }
  await tv.keyboard.press("Enter");
  await tv.waitForURL(/\/glide$/, { waitUntil: "commit" });
  // A one-lap race with no bots on Sky Islands (laps=1 keeps the test short).
  await tv.goto(BASE + "/glide?laps=1&bots=0#test");
  await tv.locator("#goMulti").click();
  await tv.locator("label[for=gc-islands]").click();
  await tv.locator("#create").click();
  await tv.locator("#lobby").waitFor({ state: "visible" });
  const room = (await tv.locator("#roomcode").textContent()).trim();
  assert.match(room, /^[A-F0-9]{6}$/);
  assert.match(await tv.locator("#pairHint").textContent(), /HTTPS/);
  await joinPhone(a, BASE, room, "Ana", { grip: 1, wing: 0 });
  await joinPhone(b, BASE, room, "Ben", { grip: -1, wing: 2 });
  await tv.locator("#flyers li", { hasText: "Ben" }).waitFor();
  // The phone menu fits a landscape phone (844×390).
  await a.locator("#menuBtn").click();
  const menuFits = await a.evaluate(() => ["menuClose", "sensSeg", "invSeg", "assistSeg", "flickSeg", "shakeSeg", "redo", "pauseRace"].every((id) => { const r = document.getElementById(id).getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; }));
  assert.ok(menuFits, "every phone menu setting is on screen at 844×390");
  await a.locator("#menuClose").click();
  await tv.waitForFunction(() => window.__glideScene.glide?.flyers.filter((f) => !f.bot).every((f) => f.ready), null, { timeout: slow(15000) });
  if (SHOTS) {
    await tv.screenshot({ path: SHOTS + "/glide-lobby.png" });
    await a.screenshot({ path: SHOTS + "/glide-phone-ready.png" });
  }
  const state = (p) => p.evaluate(() => window.__glidePhone.state);
  const me = async (p, name) => (await state(p)).flyers.find((f) => f.name === name);
  await tv.locator("#start").click();
  await a.waitForFunction(() => window.__glidePhone.state?.phase === "race", null, { timeout: slow(15000) });
  await tv.waitForFunction(() => document.querySelectorAll(".gview").length === 2, null, { timeout: slow(8000) });
  // Autopilot for both phones (Ben all along; Ana once the checks below are done): turn and tip
  // the phone like a yoke toward the racing line (and the next gold ring).
  const c = course("islands");
  const golds = c.rings.filter((r) => r.kind === "gold");
  const grips = { Ana: 1, Ben: -1 };
  const range = { bank: 38, fwd: 25, back: 25 };
  const auto = { Ana: false, Ben: true };
  let flying = true;
  const want = (f) => {
    let look = pointAt(c.line, f.s + 12 + f.v * 0.4);
    if (f.missed || f.wrong) look = pointAt(c.line, c.checks[f.cps % c.checks.length].s + 8);
    else {
      const ring = golds.find((r) => {
        const d = (r.s - f.s + c.line.L) % c.line.L;
        return d > 5 && d < 30;
      });
      if (ring) look = ring;
    }
    const err = angle(Math.atan2(look.z - f.z, look.x - f.x) - f.h);
    const climb = Math.atan2(look.y - f.y, Math.hypot(look.x - f.x, look.z - f.z) || 1);
    const bank = Math.max(-1, Math.min(1, err * 2.5 - f.b * 0.25));
    const pitch = Math.max(-1, Math.min(1, (-climb * 1.6 + f.p * 0.2) / (36 * Math.PI / 180)));
    return { bank, pitch };
  };
  const poseFor = (bank, pitch, grip) => yoke(-angleFor(bank, range.bank), angleFor(pitch, pitch > 0 ? range.fwd : range.back), grip);
  const pilot = async () => {
    while (flying) {
      for (const [name, page] of [["Ana", a], ["Ben", b]]) {
        if (!auto[name]) continue;
        const s = await state(page).catch(() => null);
        const f = s?.flyers.find((q) => q.name === name);
        if (f) {
          const w = want(f);
          await pose(page, poseFor(w.bank, w.pitch, grips[name])).catch(() => {});
        }
      }
      await new Promise((ok) => setTimeout(ok, 40));
    }
  };
  const piloting = pilot();
  // Wait until Ana flies freely (out of the countdown, not tumbling, a second into the race).
  const free = (f) => !f.tumble && !f.respawn && !f.roll;
  await a.waitForFunction(() => {
    const s = window.__glidePhone.state;
    const f = s.flyers.find((q) => q.name === "Ana");
    return s.phase === "race" && s.clock > 1 && !f.tumble && !f.respawn;
  }, null, { timeout: slow(15000) });
  // Bank Ana's phone left: her glider banks left and turns left (heading decreases).
  // The turn is added up in the server's game time, only while she is banked left and flying freely.
  const t0 = Date.now();
  const first = await state(a);
  await pose(a, poseFor(-1, 0, 1));
  let delay = 0,
    freeTime = 0,
    turned = 0,
    prev = { s: first, f: first.flyers.find((q) => q.name === "Ana") };
  const samples = [];
  while (first.clock + 6 > prev.s.clock && freeTime < 0.6) {
    await a.waitForTimeout(50);
    const st = await state(a);
    const f = st.flyers.find((q) => q.name === "Ana");
    if (!delay && f.bankIn < -0.2) delay = Date.now() - t0;
    const dt = st.clock - prev.s.clock;
    if (st.phase === "race" && dt > 0 && prev.f.bankIn < -0.3 && f.bankIn < -0.3 && free(prev.f) && free(f)) {
      turned += angle(f.h - prev.f.h);
      freeTime += dt;
    }
    samples.push(`t${st.clock.toFixed(2)} v${f.v.toFixed(1)} bankIn${f.bankIn.toFixed(2)} b${f.b.toFixed(2)} h${f.h.toFixed(2)} free${freeTime.toFixed(2)}s turned${turned.toFixed(2)}`);
    prev = { s: st, f };
  }
  const why = "\n" + samples.join("\n");
  assert.ok(delay > 0, "server bank went left" + why);
  assert.ok(freeTime >= 0.2 && turned < -0.1, `the glider turned left: ${turned.toFixed(2)} rad over ${freeTime.toFixed(2)} s` + why);
  const after = prev.f;
  assert.ok(after.b < -0.3, "wings banked left");
  console.log(`Bank check: turned ${turned.toFixed(2)} rad in ${freeTime.toFixed(2)} s of game time`);
  console.log(`Loopback tilt → server steering seen on the phone: ${delay} ms (synthetic sensors, same machine; not a real-phone measurement)`);
  // Tip Ana's phone forward: the glider dives (nose down, losing height, speeding up).
  await pose(a, poseFor(0, 1, 1));
  const d0 = await me(a, "Ana");
  await a.waitForFunction((y0) => {
    const f = window.__glidePhone.state.flyers.find((q) => q.name === "Ana");
    return (f.p < -0.25 && f.y < y0 - 2) || f.respawn > 0;
  }, d0.y, { timeout: slow(8000) });
  const d1 = await me(a, "Ana");
  assert.ok(d1.p < -0.25 || d1.respawn > 0, "nose down: " + d1.p);
  console.log(`Dive check: pitch ${(d1.p * 57.3).toFixed(0)}°, height ${d0.y.toFixed(0)} → ${d1.y.toFixed(0)} m, speed ${d0.v.toFixed(1)} → ${d1.v.toFixed(1)} m/s`);
  if (SHOTS) {
    await tv.screenshot({ path: SHOTS + "/glide-split.png" });
    await a.screenshot({ path: SHOTS + "/glide-phone-flying.png" });
  }
  // Back to the autopilot, then BOOST (Ana starts with one charge).
  auto.Ana = true;
  await a.waitForFunction(() => {
    const f = window.__glidePhone.state.flyers.find((q) => q.name === "Ana");
    return !f.respawn && !f.tumble;
  }, null, { timeout: slow(8000) });
  const before = await me(a, "Ana");
  assert.ok(before.boosts >= 1, "a boost charge to use");
  const box = await a.locator("#boostBtn").boundingBox();
  await a.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await a.waitForFunction((n) => {
    const s = window.__glidePhone.state;
    const f = s.flyers.find((q) => q.name === "Ana");
    return f.boosts < n || s.callouts.some((k) => k.who === f.id && k.text === "BOOST!");
  }, before.boosts, { timeout: slow(4000) });
  console.log("BOOST used");
  // A ring, a checkpoint and the lap: the one-lap race finishes for both phones.
  const lapLog = [];
  const logLap = setInterval(async () => {
    const f = await me(a, "Ana").catch(() => null);
    if (f) lapLog.push(`cps${f.cps} s${f.s.toFixed(0)}/${c.line.L.toFixed(0)} y${f.y.toFixed(0)} v${f.v.toFixed(1)} rings${f.rings} missed${f.missed} wrong${f.wrong} crashes${f.crashes}`);
    if (lapLog.length > 30) lapLog.shift();
  }, 2000);
  await a.waitForFunction(() => window.__glidePhone.state.flyers.find((q) => q.name === "Ana").rings >= 1, null, { timeout: slow(40000) });
  console.log("Ring collected");
  await a.waitForFunction(() => window.__glidePhone.state.flyers.find((q) => q.name === "Ana").cps >= 2, null, { timeout: slow(40000) });
  console.log("Checkpoint counted");
  // Well into the race: the GO! pill and the countdown are gone from the TV (no stale HUD items).
  const pill = await tv.evaluate(() => {
    const m = document.getElementById("message");
    return { shown: getComputedStyle(m).display !== "none", text: m.textContent, count: getComputedStyle(document.getElementById("gcount")).display !== "none" };
  });
  assert.ok(!(pill.shown && /^(GO!|Collect every ring|3 · 2 · 1)/.test(pill.text)), "GO! pill gone once the race is under way: " + JSON.stringify(pill));
  assert.ok(!pill.count, "countdown hidden during the race");
  console.log("No stale GO! pill or countdown");
  await a
    .waitForFunction(() => window.__glidePhone.state.flyers.find((q) => q.name === "Ana").finished > 0, null, { timeout: slow(120000) })
    .catch((e) => {
      throw Error(e.message.split("\n")[0] + "\n" + lapLog.join("\n"));
    })
    .finally(() => clearInterval(logLap));
  const done = await me(a, "Ana");
  assert.ok(done.laps.length === 1 && done.finished > 0, "lap counted with a lap time: " + JSON.stringify(done.laps));
  await tv.locator("#results").waitFor({ state: "visible", timeout: slow(120000) });
  flying = false;
  await piloting;
  const table = await tv.locator("#resTable").textContent();
  assert.ok(table.includes("Ana") && table.includes("Ben"), "results list both flyers");
  assert.match(await a.locator("#pStatus").textContent(), /\d(st|nd|rd|th)/);
  if (SHOTS) await tv.screenshot({ path: SHOTS + "/glide-results.png" });
  assert.deepEqual(errors, [], "no page errors");
  const serverErrors = serverErr.split("\n").filter((l) => l.trim() && !/Warning|--trace-warnings/.test(l));
  assert.deepEqual(serverErrors, [], "no server errors");
  console.log(`Glide smoke OK: hub → glide, two phones, split screen, bank turns, dive, boost, ring, checkpoint, lap (${done.finished.toFixed(1)} s), results`);
} finally {
  await browser?.close();
  child.kill();
}

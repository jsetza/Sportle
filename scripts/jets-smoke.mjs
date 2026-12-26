/**
 * Sportle Sky Aces browser smoke test. Real server, real browser pages and HTTP/SSE; the phones
 * are pages with SYNTHETIC sensor events (NOT a physical phone test).
 *
 * Part 1, Battle Royale (two phones + bots): hub → Sky Aces; Ana and Ben join one room (one in each
 * landscape grip) and finish the stick setup; split screen; banking Ana's phone left turns her
 * jet left on the server (the loopback tilt → server bank delay is printed); holding FIRE GUNS
 * fires (button → shot delay printed); Ana chases Ben until LOCKED!, taps MISSILE and a missile
 * flies; Ben taps FLARES and the missile is decoyed (MISSILE DODGED!); a jet goes down and its
 * pilot ejects under a parachute; the storm shrinks.
 * Part 2, 1v1 Duel (Ana vs a rookie bot, best of 3): a round ends and the results show.
 * While flying, a small autopilot in this script turns and tips each phone (synthetic
 * orientation events). Everything is judged on the server's state as the phones receive it.
 * Optional: SHOTS=<dir> saves screenshots along the way.
 */
import { chromium } from "playwright";
import { patientBrowser, slow } from "./patient.mjs";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import { joinPhone, pose, stick } from "./jets-phone.mjs";
import { groundAt, terrain } from "../src/shared/jets.ts";

const PORT = 31533;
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
/**
 * Two pilots who always turn towards each other can end up on one perfect circle for ever, neither
 * able to hit (about one scripted duel in twenty). So after ten seconds of game time without a hit
 * the scripted pilot flies straight out and up for four, as a person would, and comes in afresh.
 */
const stale = { hits: "", since: 0, until: 0 };
function duelGoal(j, t, round, clock) {
  const hits = [round, Math.round(j.damage), Math.round(t.damage)].join();
  if (hits !== stale.hits || clock < stale.since - 5) Object.assign(stale, { hits, since: clock, until: 0 });
  if (clock - stale.since > 10) Object.assign(stale, { since: clock + 4, until: clock + 4 });
  if (clock < stale.until) return { x: j.x + Math.cos(j.h) * 800, y: j.y + 250, z: j.z + Math.sin(j.h) * 800 };
  return { x: t.x + Math.cos(t.h) * t.v * 0.4, y: t.y, z: t.z + Math.sin(t.h) * t.v * 0.4 };
}
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** Stick (bank, pitch +dive) to fly jet `j` toward point `g`, staying well above the ground. */
function steer(j, g, map) {
  const ground = groundAt(terrain(map), j.x, j.z);
  const err = angle(Math.atan2(g.z - j.z, g.x - j.x) - j.h);
  const climb = Math.atan2(g.y - j.y, Math.hypot(g.x - j.x, g.z - j.z) || 1);
  let bank = clamp(err * 2.2, -1, 1);
  let pitch = clamp(-(climb - j.p) * 3, -1, 1);
  if (j.y - ground < 220) {
    pitch = -1;
    bank *= 0.3;
  }
  return { bank, pitch };
}
/** A page-side log of what the phone has seen (snapshots arrive ~30 times a second). */
const watch = (p) =>
  p.evaluate(() => {
    window.__seen = { fox: 0, dodged: false, decoyed: false, down: [], chutes: 0, shrink: false, r0: 0, rounds: 0, warnAt: 0, inFlight: 0 };
    let last = -1;
    setInterval(() => {
      const s = window.__jetsPhone.state;
      if (!s) return;
      const w = window.__seen;
      for (const c of s.callouts) {
        if (c.at <= last) continue;
        if (/FOX TWO|RADAR AWAY/.test(c.text)) w.fox++;
        if (/MISSILE DODGED/.test(c.text)) w.dodged = true;
      }
      last = Math.max(last, ...s.callouts.map((c) => c.at));
      if (s.missiles.some((m) => m.decoyed)) w.decoyed = true;
      // A missile warning can come and go between two test polls on a slow machine: keep the time.
      if (s.jets.some((q) => q.name === "Ben" && q.warn !== null && q.warn !== undefined)) w.warnAt = Date.now();
      w.inFlight = s.missiles.length;
      for (const j of s.jets) if (j.down && !w.down.includes(j.name)) w.down.push(j.name);
      w.chutes = Math.max(w.chutes, s.chutes.length);
      if (s.zone) {
        if (!w.r0) w.r0 = s.zone.r;
        if (s.zone.shrinking && s.zone.r < w.r0 - 1) w.shrink = true;
      }
      if (s.phase === "round") w.rounds = Math.max(w.rounds, s.round);
    }, 30);
  });
const seen = (p) => p.evaluate(() => window.__seen);
const hold = async (p, id, ms) => {
  const box = await p.locator("#" + id).boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.mouse.down();
  await p.waitForTimeout(ms);
  await p.mouse.up();
};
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
  const ctxA = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: false }),
    ctxB = await browser.newContext({ viewport: { width: 844, height: 390 } });
  const a = await ctxA.newPage(),
    b = await ctxB.newPage();
  for (const p of [tv, a, b]) p.on("pageerror", (e) => errors.push(e.message));
  for (const p of [tv, a, b]) p.on("console", (m) => /Content Security Policy/.test(m.text()) && p.url().includes("/jets") && errors.push("CSP on " + p.url() + ": " + m.text().slice(0, 120))); // (the hub's own inline styles are not checked here)
  // Start screen: Sky Aces is the ninth card (after Sky Glide); Enter opens it.
  await tv.goto(BASE + "/unlimited", { waitUntil: "domcontentloaded" });
  await tv.locator("#hubIntro").waitFor({ state: "visible" });
  await tv.keyboard.press("x");
  await tv.locator("#hubPick").waitFor({ state: "visible" });
  assert.equal(await tv.locator("#playJets").getAttribute("href"), "/jets");
  for (let i = 0; i < 8; i++) await tv.keyboard.press("ArrowRight");
  await tv.locator("#playJets.active").waitFor();
  if (SHOTS) {
    await tv.waitForTimeout(3500);
    await tv.screenshot({ path: SHOTS + "/hub-jets.png" });
  }
  await tv.keyboard.press("Enter");
  await tv.waitForURL(/\/jets$/, { waitUntil: "commit" });

  // ——— Part 1: Battle Royale, two phones and three rookie bots on the Archipelago ———
  await tv.goto(BASE + "/jets?bots=3#test");
  await tv.locator("#goMulti").click();
  await tv.locator("label[for=jv-rookie]").click();
  await tv.locator("#create").click();
  await tv.locator("#lobby").waitFor({ state: "visible" });
  const room = (await tv.locator("#roomcode").textContent()).trim();
  assert.match(room, /^[A-F0-9]{6}$/);
  assert.match(await tv.locator("#pairHint").textContent(), /HTTPS/);
  await joinPhone(a, BASE, room, "Ana", { grip: 1, jet: "swift", paint: 0 });
  await joinPhone(b, BASE, room, "Ben", { grip: -1, jet: "bulwark", paint: 3 });
  await tv.locator("#pilots li", { hasText: "Ben" }).waitFor();
  // The phone menu fits a landscape phone (844×390).
  await a.locator("#menuBtn").click();
  await a.locator("#menu[open]").waitFor();
  const menuFits = await a.evaluate(() => ["menuClose", "sensSeg", "invSeg", "assistSeg", "levelSeg", "flickSeg", "redo", "pauseRace"].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return { id, ok: r.height > 0 && r.top >= 0 && r.bottom <= innerHeight, r: [r.top | 0, r.bottom | 0, innerHeight] }; }));
  assert.ok(menuFits.every((m) => m.ok), "every phone menu setting is on screen at 844×390: " + JSON.stringify(menuFits.filter((m) => !m.ok)));
  await a.locator("#menuClose").click();
  await tv.waitForFunction(() => window.__jetScene.aces?.jets.filter((j) => !j.bot).every((j) => j.ready), null, { timeout: slow(15000) });
  if (SHOTS) await tv.screenshot({ path: SHOTS + "/jets-lobby.png" });
  await tv.locator("#start").click();
  await watch(a);
  await watch(b);
  const state = (p) => p.evaluate(() => window.__jetsPhone.state);
  const me = async (p, name) => (await state(p)).jets.find((j) => j.name === name);
  await a.waitForFunction(() => window.__jetsPhone.state?.phase === "play", null, { timeout: slow(20000) });
  await tv.waitForFunction(() => document.querySelectorAll(".jview").length === 2, null, { timeout: slow(8000) });
  console.log("Split screen: two views");
  // Autopilots (synthetic orientation): Ben circles the middle of the zone; Ana chases Ben.
  const grips = { Ana: 1, Ben: -1 };
  const mode = { Ana: "off", Ben: "circle" };
  let flying = true;
  const goalFor = (name, s) => {
    const j = s.jets.find((q) => q.name === name);
    if (!j || j.down || j.launch > 0) return null;
    if (mode[name] === "circle") {
      const z = s.zone ?? { x: s.cx, z: s.cz };
      const ang = Math.atan2(j.z - z.z, j.x - z.x) + 0.35;
      return { j, g: { x: z.x + Math.cos(ang) * 1100, y: 750, z: z.z + Math.sin(ang) * 1100 } };
    }
    if (mode[name] === "chase") {
      const t = s.jets.find((q) => q.name === "Ben" && !q.down) ?? s.jets.filter((q) => q.id !== j.id && !q.down && !q.out).sort((x, y) => Math.hypot(x.x - j.x, x.z - j.z) - Math.hypot(y.x - j.x, y.z - j.z))[0];
      if (!t) return null;
      // Straight at the target, on the air brake when close: a heat-seeker only locks from behind,
      // and the faster jet otherwise flies past and gets shot down before it is ever in place.
      return { j, g: { x: t.x, y: t.y, z: t.z }, brake: Math.hypot(t.x - j.x, t.y - j.y, t.z - j.z) < 350 };
    }
    if (mode[name] === "duel") {
      const t = s.jets.find((q) => q.id !== j.id && !q.down && !q.out);
      if (!t) return null;
      return { j, g: duelGoal(j, t, s.round, s.clock) };
    }
    return null;
  };
  const pages = { Ana: a, Ben: b };
  let braking = false;
  const brake = async (on) => {
    if (on === braking) return;
    braking = on;
    await a.locator("#brakeBtn").dispatchEvent(on ? "pointerdown" : "pointerup", { pointerId: 7 }, { timeout: 2000 }).catch(() => (braking = !on));
  };
  const pilot = async () => {
    while (flying) {
      for (const name of ["Ana", "Ben"]) {
        if (mode[name] === "off") continue;
        const s = await state(pages[name]).catch(() => null);
        const want = s && goalFor(name, s);
        if (want) {
          const w = steer(want.j, want.g, s.map);
          await pose(pages[name], stick(w.bank, w.pitch, grips[name])).catch(() => {});
        }
        if (name === "Ana") await brake(!!want?.brake);
      }
      await sleep(40);
    }
    await brake(false);
  };
  const piloting = pilot();
  // Wait until Ana is off the catapult and flying freely.
  await a.waitForFunction(() => {
    const s = window.__jetsPhone.state;
    const j = s.jets.find((q) => q.name === "Ana");
    return s.phase === "play" && j.launch <= 0 && !j.down && j.y > 40;
  }, null, { timeout: slow(20000) });
  // Climb away from the sea first (so the bank check isn't a ground nudge).
  mode.Ana = "climb";
  await pose(a, stick(0, -0.8, 1));
  await a.waitForFunction(() => window.__jetsPhone.state.jets.find((q) => q.name === "Ana").y > 220, null, { timeout: slow(20000) });
  await pose(a, stick(0, 0, 1));
  await a.waitForTimeout(600);
  // Bank Ana's phone left: the server banks her jet left and it turns left (heading decreases).
  const first = await state(a);
  await a.evaluate((b0) => {
    window.__bank = 0;
    const at = performance.now();
    const t = setInterval(() => {
      const j = window.__jetsPhone.state.jets.find((q) => q.name === "Ana");
      if (j.b < b0 - 0.03) {
        window.__bank = performance.now() - at;
        clearInterval(t);
      }
    }, 2);
  }, first.jets.find((q) => q.name === "Ana").b);
  await pose(a, stick(-1, 0, 1));
  let delay = 0,
    turned = 0,
    time = 0,
    prev = { s: first, j: first.jets.find((q) => q.name === "Ana") };
  const samples = [];
  while (time < 1.2 && prev.s.clock < first.clock + 8) {
    await a.waitForTimeout(40);
    const st = await state(a);
    const j = st.jets.find((q) => q.name === "Ana");
    const dt = st.clock - prev.s.clock;
    if (dt > 0 && j.b < -0.3 && !j.down) {
      turned += angle(j.h - prev.j.h);
      time += dt;
    }
    samples.push(`t${st.clock.toFixed(2)} y${j.y.toFixed(0)} v${j.v.toFixed(0)} b${j.b.toFixed(2)} h${j.h.toFixed(2)} turned${turned.toFixed(2)}`);
    prev = { s: st, j };
  }
  delay = Math.round(await a.evaluate(() => window.__bank));
  const why = "\n" + samples.slice(-30).join("\n");
  assert.ok(delay > 0, "the server banked Ana's jet left" + why);
  assert.ok(time >= 0.3 && turned < -0.1, `Ana's jet turned left: ${turned.toFixed(2)} rad over ${time.toFixed(2)} s` + why);
  console.log(`Bank check: turned ${turned.toFixed(2)} rad in ${time.toFixed(2)} s of game time`);
  console.log(`Loopback tilt → server bank first seen on the phone (timed in the page, includes the roll rate): ${delay} ms (synthetic sensors, same machine; not a real-phone measurement)`);
  await pose(a, stick(0, 0, 1));
  // Guns: hold FIRE GUNS; the server fires (rounds counted) and the jet shows as firing.
  const s0 = (await me(a, "Ana")).shots;
  // Timed inside the phone page: from the button's pointerdown to the first snapshot with a new round.
  await a.evaluate((n) => {
    window.__shot = 0;
    document.getElementById("fireBtn").addEventListener(
      "pointerdown",
      () => {
        const at = performance.now();
        const t = setInterval(() => {
          if (window.__jetsPhone.state.jets.find((q) => q.name === "Ana").shots > n) {
            window.__shot = performance.now() - at;
            clearInterval(t);
          }
        }, 2);
      },
      { once: true },
    );
  }, s0);
  await hold(a, "fireBtn", 1500);
  const shotDelay = Math.round(await a.evaluate(() => window.__shot));
  assert.ok(shotDelay > 0, "a round was seen after the press");
  const s1 = (await me(a, "Ana")).shots;
  assert.ok(s1 - s0 >= 8, `guns fired: ${s1 - s0} rounds in 1.5 s`);
  console.log(`Guns: ${s1 - s0} rounds in 1.5 s · loopback FIRE press → first round seen on the phone: ${shotDelay} ms (synthetic, same machine)`);
  // Missile lock: Ana chases Ben (who circles) until LOCKED!, then taps MISSILE.
  mode.Ana = "chase";
  const lockLog = [];
  const logLock = setInterval(async () => {
    const s = await state(a).catch(() => null);
    if (!s) return;
    const j = s.jets.find((q) => q.name === "Ana"),
      t = s.jets.find((q) => q.name === "Ben");
    lockLog.push(`t${s.clock.toFixed(1)} d${Math.hypot(t.x - j.x, t.y - j.y, t.z - j.z).toFixed(0)} lock${JSON.stringify(j.lock)} Ana y${j.y.toFixed(0)} Ben y${t.y.toFixed(0)} down${j.down}/${t.down}`);
    if (lockLog.length > 25) lockLog.shift();
  }, 1500);
  let fired = 0,
    dodged = false;
  for (let attempt = 0; attempt < 2 && !dodged; attempt++) {
    await a
      .waitForFunction(() => {
        const j = window.__jetsPhone.state.jets.find((q) => q.name === "Ana");
        if (j.down) throw Error("Ana was shot down before she had a lock"); // no respawn in this mode
        return j.lock.locked;
      }, null, { timeout: slow(70000) })
      .catch((e) => {
        throw Error(e.message.split("\n")[0] + "\n" + lockLog.join("\n"));
      });
    if (!attempt) console.log("LOCKED! on Ben");
    if (SHOTS && !attempt) await tv.screenshot({ path: SHOTS + "/jets-locked.png" });
    const firedAt = await b.evaluate(() => Date.now());
    const box = await a.locator("#missileBtn").boundingBox();
    await a.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await a.waitForFunction((n) => window.__seen.fox > n, fired, { timeout: slow(4000) });
    fired++;
    console.log("Missile away");
    // Ben sees the warning, then pops flares (three taps) and keeps turning.
    // Ben's phone shows the warning (or the missile was already over before a poll caught it).
    await b.waitForFunction((t) => window.__seen.warnAt > t || window.__seen.decoyed || window.__seen.dodged || (Date.now() - t > 1500 && window.__seen.inFlight === 0), firedAt, { timeout: slow(6000), polling: 50 });
    if (SHOTS && !attempt) {
      await tv.screenshot({ path: SHOTS + "/jets-dogfight.png" });
      await b.screenshot({ path: SHOTS + "/jets-phone-warning.png" });
    }
    for (let i = 0; i < 3; i++) {
      const fb = await b.locator("#flareBtn").boundingBox();
      await b.mouse.click(fb.x + fb.width / 2, fb.y + fb.height / 2);
      await b.waitForTimeout(250);
    }
    await b.waitForFunction(() => window.__seen.decoyed || window.__seen.dodged || window.__jetsPhone.state.jets.find((q) => q.name === "Ben").warn === null, null, { timeout: slow(10000) });
    await b.waitForTimeout(400);
    const w = await seen(b);
    dodged = w.decoyed || w.dodged;
    console.log(dodged ? "Flares broke the lock: missile decoyed" : "That missile wasn't fooled; trying the second one");
  }
  clearInterval(logLock);
  assert.ok(dodged, "flares decoyed one of two heat-seekers");
  // A jet goes down and its pilot ejects: Ana keeps chasing Ben with the guns (bots fight too).
  const gunning = (async () => {
    while (flying && !(await seen(a)).down.length) {
      const s = await state(a);
      const j = s.jets.find((q) => q.name === "Ana"),
        t = s.jets.find((q) => q.name === "Ben");
      const d = Math.hypot(t.x - j.x, t.y - j.y, t.z - j.z);
      if (d < 900 && !j.over) await hold(a, "fireBtn", 600);
      else await sleep(200);
    }
  })();
  await a.waitForFunction(() => window.__seen.down.length > 0 && window.__seen.chutes > 0, null, { timeout: slow(90000) });
  const downs = await seen(a);
  console.log(`Down: ${downs.down.join(", ")} · parachutes seen: ${downs.chutes}`);
  if (SHOTS) await tv.screenshot({ path: SHOTS + "/jets-takedown.png" });
  // The storm shrinks (the first stage waits 40 s).
  await a.waitForFunction(() => window.__seen.shrink, null, { timeout: slow(70000) });
  const z = (await state(a)).zone;
  console.log(`Storm shrinking: zone ${z.r.toFixed(0)} m → ${z.nr.toFixed(0)} m`);
  if (SHOTS) {
    await tv.screenshot({ path: SHOTS + "/jets-split.png" });
    await a.screenshot({ path: SHOTS + "/jets-phone.png" });
  }
  flying = false;
  await gunning;
  await piloting;
  // No stale GO! pill or countdown well into the match.
  const pill = await tv.evaluate(() => ({ shown: getComputedStyle(document.getElementById("message")).display !== "none", text: document.getElementById("message").textContent, count: getComputedStyle(document.getElementById("jcount")).display !== "none" }));
  assert.ok(!(pill.shown && /^GO!/.test(pill.text)) && !pill.count, "GO! and the countdown are gone: " + JSON.stringify(pill));

  // ——— Part 2: 1v1 Duel, Ana vs a rookie bot, best of 3 ———
  await tv.evaluate(() => sessionStorage.clear());
  await tv.goto(BASE + "/jets?duel=1#test");
  await tv.locator("#goSingle").click();
  await tv.locator("label[for=jm-duel]").click();
  await tv.locator("label[for=jv-rookie]").click();
  await tv.locator("#create").click();
  await tv.locator("#lobby").waitFor({ state: "visible" });
  const room2 = (await tv.locator("#roomcode").textContent()).trim();
  await joinPhone(a, BASE, room2, "Ana", { grip: 1, jet: "talon" });
  await tv.waitForFunction(() => window.__jetScene.aces?.jets.some((j) => !j.bot && j.ready), null, { timeout: slow(15000) });
  await tv.locator("#start").click();
  await watch(a);
  await a.waitForFunction(() => window.__jetsPhone.state?.phase === "play", null, { timeout: slow(20000) });
  flying = true;
  mode.Ana = "duel";
  mode.Ben = "off";
  const duelPilot = pilot();
  const duelGuns = (async () => {
    while (flying) {
      const s = await state(a).catch(() => null);
      const j = s?.jets.find((q) => q.name === "Ana"),
        t = s?.jets.find((q) => q.bot);
      if (s?.phase === "play" && j && t && !j.down && !t.down && !j.over && Math.hypot(t.x - j.x, t.y - j.y, t.z - j.z) < 900) await hold(a, "fireBtn", 500);
      else if (j?.lock.locked) {
        const box = await a.locator("#missileBtn").boundingBox();
        await a.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await sleep(300);
      } else await sleep(150);
    }
  })();
  await a.waitForFunction(() => window.__seen.rounds >= 1, null, { timeout: slow(150000) });
  console.log("Duel: round 1 over");
  await tv.locator("#results").waitFor({ state: "visible", timeout: slow(300000) });
  flying = false;
  await duelGuns;
  await duelPilot;
  const table = await tv.locator("#resTable").textContent();
  assert.ok(table.includes("Ana"), "results list Ana");
  assert.match(await tv.locator("#resTitle").textContent(), /CHAMPION/);
  assert.match(await a.locator("#pStatus").textContent(), /\d(st|nd)/);
  if (SHOTS) await tv.screenshot({ path: SHOTS + "/jets-results.png" });
  assert.deepEqual(errors, [], "no page errors");
  const serverErrors = serverErr.split("\n").filter((l) => l.trim() && !/Warning|--trace-warnings/.test(l));
  assert.deepEqual(serverErrors, [], "no server errors");
  console.log("Jets smoke OK: hub → Sky Aces, two phones, split screen, bank turns, guns, lock + missile, flares decoy, takedown + parachute, storm shrinks, duel round + results");
} finally {
  await browser?.close();
  child.kill();
}

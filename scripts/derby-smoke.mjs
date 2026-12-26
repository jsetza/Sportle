/**
 * Sportle Home Run Derby browser smoke test. Real server, real browser pages and HTTP/SSE; the phone
 * is a page with SYNTHETIC sensor events (NOT a physical phone test).
 * Hub → Home Run Derby card; Solo Derby; a phone joins the QR room and finishes setup (motion,
 * hand, calibration: hold still, then one practice swing); on practice pitches a backswing alone
 * sends nothing and a real swing is read; the phone drops (the derby waits), comes back, drops
 * again and the keyboard takes over; the round is played with the Space key and keyboard swings
 * timed by the server's own shot planner (miss, foul, fair hit, home run, target home run); the
 * final scoreboard adds up and Play again starts a new round. Every check reads the server's state
 * (the TV's snapshot), polled on a timer, because GPU-less CI machines draw very few frames.
 * Optional: SHOTS=<dir> saves screenshots.
 */
import { chromium } from "playwright";
import { patientBrowser, slow } from "./patient.mjs";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sensors, play, drained, swingSamples, backswingOnly, stillSamples } from "./derby-phone.mjs";
import { planSwing } from "../src/server/derby.ts";
import { timingK, forgivingFor } from "../src/shared/derby.ts";

const PORT = 31512;
const SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "derby-smoke-"));
const child = spawn(process.execPath, ["src/server/index.ts"], {
  env: { ...process.env, HOST: "127.0.0.1", PORT: String(PORT), DATA_DIR: DATA, SPORTLE_TEST: "1", SPORTLE_DERBY_TEST_SEED: "1" },
  stdio: ["ignore", "pipe", "pipe"],
});
const serverErr = [];
child.stderr.on("data", (d) => serverErr.push(String(d)));
let browser;
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function until(what, fn, ms = 15000) {
  const end = Date.now() + slow(ms);
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw Error("Timed out: " + what + (serverErr.length ? "\nServer errors:\n" + serverErr.join("") : ""));
    await sleep(60);
  }
}
const shot = async (page, name, wait = 600) => {
  if (!SHOTS) return;
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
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
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const ph = await ctx.newPage();
  for (const p of [tv, ph]) p.on("pageerror", (e) => errors.push(e.message));

  // ——— Start screen: Home Run Derby is the sixth card; Enter opens it ———
  await tv.goto(BASE + "/unlimited");
  await tv.locator("#hubIntro").waitFor({ state: "visible" });
  await tv.keyboard.press("x");
  await tv.locator("#hubPick").waitFor({ state: "visible" });
  assert.equal(await tv.locator("#playDerby").getAttribute("href"), "/derby");
  for (let i = 0; i < 5; i++) await tv.keyboard.press("ArrowRight");
  await tv.locator("#playDerby.active").waitFor();
  await until("hub shows Home Run Derby", async () => (await tv.locator("#hubName").textContent()) === "Home Run Derby");
  await shot(tv, "hub-derby", 4000);
  await tv.keyboard.press("Enter");
  await tv.waitForURL(/\/derby$/, { waitUntil: "commit" });

  // ——— Solo Derby room ———
  await tv.goto(BASE + "/derby#test");
  await tv.locator("#goSolo").click();
  await tv.locator("#lobby").waitFor({ state: "visible" });
  const room = (await tv.locator("#roomcode").textContent()).trim();
  assert.match(room, /^[A-F0-9]{6}$/);
  const st = () => tv.evaluate(() => window.__derbyTv.state);
  assert.match(await tv.locator("#start").textContent(), /keyboard/i, "no phone yet: the keyboard plays");
  await shot(tv, "lobby");

  // ——— The phone joins and sets up (synthetic sensors) ———
  await ph.goto(`${BASE}/derby/phone?room=${room}#test`);
  await ph.locator("#nickname").fill("Robin");
  await ph.locator("#connect").click();
  await ph.waitForURL(/test=1/);
  await ph.waitForFunction(() => window.__derbyPhone && window.__derbyPhone.state, null, { polling: 100 });
  await sensors(ph);
  await ph.locator("#hold").click(); // 01 motion
  await ph.locator("#handPick").waitFor({ state: "visible" });
  await ph.locator('#handPick button[data-hand="right"]').click(); // 02 hand
  await until("calibrate step", () => ph.evaluate(() => window.__derbyPhone.step === "calibrate"));
  await play(ph, stillSamples({ secs: 0.4 }));
  await ph.locator("#hold").click(); // 03 calibrate: hold still…
  await until("swing prompt", async () => /ONE COMFORTABLE SWING/.test(await ph.locator("#gText").textContent()), 8000);
  await play(ph, swingSamples({ peak: 12, dir: 1 }).samples); // …then one practice swing
  await until("phone ready", () => ph.evaluate(() => window.__derbyPhone.ready), 10000);
  const prof = await ph.evaluate(() => JSON.parse(localStorage.getItem("sportle-derby") || "null"));
  assert.ok(prof && prof.hand === "right" && prof.normal > 9 && prof.normal < 15, "calibration learned a normal swing: " + JSON.stringify(prof));
  await until("TV sees a ready phone", async () => (await st()).phones.some((p) => p.ready && p.connected));
  assert.match(await tv.locator("#start").textContent(), /Play ball/);
  await shot(ph, "phone-ready", 200);

  // ——— Practice pitches: a backswing alone sends nothing; a real swing is read ———
  await tv.locator("#start").click();
  const seen = new Set();
  /** Wait for the next pitch in the air (a new pitch id). */
  async function nextPitch(label) {
    const s = await until(label, async () => {
      const s = await st();
      return s.phase === "pitch" && s.pitch && !seen.has(s.pitch.id) && !s.play ? s : null;
    }, 30000);
    seen.add(s.pitch.id);
    return s;
  }
  const resultOf = (id) =>
    until("result of pitch " + id, async () => {
      const s = await st();
      return s.play && s.play.pitchId === id && (s.phase === "result" || s.phase === "ready" || s.phase === "windup" || s.phase === "over") ? s : null;
    }, 30000);
  let s = await nextPitch("first practice pitch");
  assert.equal(s.pitch.practice, true);
  const sent0 = await ph.evaluate(() => window.__derbyPhone.swings);
  await play(ph, backswingOnly({ dir: 1 }));
  await drained(ph);
  s = await until("pitch taken", async () => {
    const s = await st();
    return s.play?.outcome === "taken" ? s : null;
  }, 20000);
  assert.equal(await ph.evaluate(() => window.__derbyPhone.swings), sent0, "a backswing alone sends no swing");
  // A real swing, started so its peak comes near contact (the samples play at about 60 Hz).
  let phoneHit = null;
  for (let i = 0; i < 2 && !phoneHit; i++) {
    s = await nextPitch("practice pitch for the phone swing");
    const sw = swingSamples({ peak: 13, dir: 1, still: 0.02, back: 0.3, backTime: 0.18 });
    const go = s.pitch.contactMs - sw.peakAt - 30;
    while (Date.now() < go) await sleep(Math.min(10, go - Date.now()));
    await play(ph, sw.samples);
    const r = await resultOf(s.pitch.id);
    if (r.play.src === "phone") phoneHit = r.play;
  }
  assert.ok(phoneHit, "a phone swing was read on a practice pitch");
  assert.ok(phoneHit.power > 0.3, "swing power from the calibrated reader: " + phoneHit.power);
  console.log(`phone swing: ${phoneHit.timing} (${phoneHit.errMs} ms) → ${phoneHit.outcome}`);
  await shot(tv, "practice-result", 200);

  // ——— The phone drops: the derby waits; it comes back; drops again and the keyboard takes over ———
  await ph.goto("about:blank");
  await until("waiting for the phone", async () => (await st()).waiting, 20000);
  assert.match(await tv.locator("#message").textContent(), /Waiting for the phone/);
  await shot(tv, "waiting");
  await ph.goto(`${BASE}/derby/phone?room=${room}&test=1#test`);
  await ph.waitForFunction(() => window.__derbyPhone && window.__derbyPhone.state, null, { polling: 100 });
  await sensors(ph);
  await ph.locator("#hold").click(); // motion again; the saved calibration is reused
  await until("phone ready again", () => ph.evaluate(() => window.__derbyPhone.ready));
  await until("derby stops waiting", async () => !(await st()).waiting, 20000);
  await ph.goto("about:blank");
  await until("waiting again", async () => (await st()).waiting, 20000);
  await tv.locator("body").click({ position: { x: 640, y: 200 } });
  await tv.keyboard.press("Space");
  await until("keyboard takes over", async () => {
    const s = await st();
    return s.fallback && !s.waiting;
  });
  if ((await st()).practiceLeft > 0) await tv.locator("#skipPractice").click();
  // The click returns before the server answers: until then a practice pitch may still be in the air.
  await until("practice over", async () => (await st()).practiceLeft === 0);

  // ——— The round: keyboard swings timed by the server's shot planner ———
  const wants = ["miss", "foul", "inplay", "hr", "target", "space", "button"];
  const got = new Set();
  let points = 0;
  for (let n = 0; n < 10; n++) {
    s = await nextPitch("official pitch " + (n + 1));
    assert.equal(s.pitch.practice, false, "official pitch");
    const want = wants.find((w) => !got.has(w)) ?? "hr";
    let e = null;
    let planned = want;
    if (want === "space") {
      await until("pitch near contact", async () => Date.now() >= s.pitch.contactMs - 40, 5000);
      await tv.keyboard.press("Space");
    } else if (want === "button") {
      await until("pitch near contact", async () => Date.now() >= s.pitch.contactMs - 40, 5000);
      await tv.locator("#swingBtn").dispatchEvent("pointerdown");
    } else {
      e = planSwing(s, want);
      if (e === null) {
        planned = "hr";
        e = planSwing(s, planned);
      }
      if (e !== null) {
        const at = s.pitch.contactMs + e;
        while (Date.now() < at) await sleep(Math.min(10, at - Date.now()));
        await tv.evaluate((t) => window.__derbyTv.swingAt(t), at);
      }
    }
    const r = await resultOf(s.pitch.id);
    const pl = r.play;
    points += pl.points;
    console.log(`pitch ${n + 1}: want ${want}${e === null ? " (no planned swing)" : `, planned ${planned} at ${e} ms`} → ${pl.src} ${pl.timing} (${pl.errMs} ms) ${pl.outcome}${pl.target ? " TARGET" : ""}${pl.distance ? ` ${Math.round(pl.distance)} ft` : ""} +${pl.points}`);
    if (want === "space" || want === "button") {
      assert.equal(pl.src, "keyboard", want + " swing reached the server");
      got.add(want);
    } else if (
      e !== null &&
      pl.src === "keyboard" &&
      pl.errMs === e &&
      pl.k === +timingK(e, forgivingFor(s, s.pitch.practice)).toFixed(3)
    ) {
      // Delivered in time: the planned timing gives the planned result.
      const ok = planned === "target" ? pl.target : pl.outcome === planned && !pl.target;
      assert.ok(ok, `planned ${planned} at ${e} ms`);
      got.add(planned);
      if (planned === "target") {
        assert.ok(pl.points >= 150, "target home run scores the bonus: " + pl.points);
        await shot(tv, "target-hr", 100);
      }
    } else if (e !== null) console.log(`  (swing timing differed: judged at ${pl.errMs} ms, not counted)`);
    // Space during a result moves on (or the hold ends by itself).
    if (r.phase === "result" && n % 2 === 0) await tv.keyboard.press("Space");
  }
  for (const w of ["miss", "foul", "inplay", "hr", "target", "space", "button"])
    assert.ok(got.has(w), "seen: " + w + " (got " + [...got].join(", ") + ")");

  // ——— Final scoreboard and Play again ———
  s = await until("derby over", async () => {
    const s = await st();
    return s.phase === "over" ? s : null;
  }, 30000);
  const b = s.batters[0];
  assert.equal(b.log.length, 10);
  assert.equal(b.score, points, "score is the sum of the pitches' points");
  assert.ok(b.hrs >= 2);
  await tv.locator("#gameover").waitFor({ state: "visible" });
  assert.match(await tv.locator("#goBody").textContent(), new RegExp(String(points)));
  assert.match(await tv.locator("#goBody").textContent(), /personal best/i);
  await shot(tv, "final", 800);
  await tv.locator("#again").click();
  await until("a new round", async () => {
    const s = await st();
    return s.phase !== "over" && s.batters[0].score === 0 && s.batters[0].log.length === 0;
  });

  // ——— Pass-and-Play setup: names and batting order ———
  const tv2 = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  tv2.on("pageerror", (e) => errors.push(e.message));
  await tv2.goto(BASE + "/derby#test");
  await tv2.evaluate(() => sessionStorage.removeItem("derby-host"));
  await tv2.goto(BASE + "/derby#test");
  await tv2.locator("#goPass").click();
  await tv2.locator("#dn0").fill("Ada");
  await tv2.locator("#dn1").fill("Bo");
  await tv2.locator("#createPass").click();
  await tv2.locator("#lobby").waitFor({ state: "visible" });
  await until("two batters in order", async () => (await tv2.locator("#order li").count()) === 2);
  const s2 = await tv2.evaluate(() => window.__derbyTv.state);
  assert.deepEqual(s2.batters.map((x) => x.name), ["Ada", "Bo"]);
  await shot(tv2, "pass-lobby");

  assert.deepEqual(errors, [], "no page errors");
  console.log("Derby smoke test passed");
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser?.close();
  child.kill();
  fs.rmSync(DATA, { recursive: true, force: true });
}

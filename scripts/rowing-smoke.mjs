// Browser check for River Rowing (synthetic phone sensors, tests only): hub card → TV, two
// phones pair and calibrate, a left stroke moves the boat and turns it right, a dropped phone's
// boat is paddled by the autopilot through a gate, pause/resume, a phone reload rejoins with its
// saved calibration, the host ends the race, results, rematch. No page errors anywhere.
import { chromium } from "playwright";
import { patientBrowser, slow } from "./patient.mjs";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pairPhone, paddle, calibrate } from "./rowing-phone.mjs";
const port = "31704",
  base = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["src/server/index.ts"], {
  env: { ...process.env, HOST: "127.0.0.1", PUBLIC_ORIGIN: "https://river.example", PORT: port, DATA_DIR: await mkdtemp(join(tmpdir(), "sportle-rowing-")), SPORTLE_TEST: "1" },
  stdio: "inherit",
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(label, fn, ms = 15000) {
  const end = Date.now() + slow(ms);
  do {
    const a = await fn();
    if (a) return a;
    await sleep(80);
  } while (Date.now() < end);
  throw Error("Timeout: " + label);
}
let browser;
const errors = [];
const watch = (p, name) => {
  p.on("pageerror", (e) => errors.push(name + ": " + e));
  // Console errors from the Rowing pages (the hub's own wordmark trips its CSP; not this game's).
  p.on("console", (m) => {
    if (m.type() !== "error" || /favicon|Failed to load resource/.test(m.text()) || /\/hub\.js/.test(m.location().url)) return;
    errors.push(name + " console: " + m.text());
  });
};
try {
  await until("server", () => fetch(base + "/healthz").then((r) => r.ok, () => false));
  browser = patientBrowser(
    await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }),
  );
  // ——— Hub: the River Rowing card sits after Air Hockey ———
  const tv = await browser.newPage({ viewport: { width: 1024, height: 640 } });
  watch(tv, "tv");
  await tv.goto(base + "/unlimited");
  await tv.locator("#hubIntro").waitFor();
  await tv.keyboard.press("x");
  await tv.locator("#hubPick").waitFor();
  for (let i = 0; i < 14; i++) await tv.keyboard.press("ArrowRight");
  await tv.locator("#playRowing.active").waitFor();
  await tv.keyboard.press("Enter");
  await tv.waitForURL(/\/rowing$/);
  await tv.waitForSelector("#mode option", { state: "attached" });
  // ——— Race vs bots on Willow Bend, two phones ———
  await tv.selectOption("#mode", "2");
  await tv.selectOption("#course", "willow");
  const created = tv.waitForResponse((r) => r.url().endsWith("/api/create"));
  await tv.click("#create");
  const { code, credential, pair: token } = await (await created).json();
  const state = async () => (await (await fetch(base + "/api/state?room=" + code, { headers: { Authorization: "Bearer " + credential } })).json()).state;
  await tv.waitForSelector("#qr:visible");
  const a = await pairPhone(browser, base, code, token, "Ana");
  watch(a, "phone A");
  const b = await pairPhone(browser, base, code, token, "Ben");
  watch(b, "phone B");
  assert.ok(await a.locator("#phoneStatus").innerText().then((t) => t.includes("wait for the TV")), "phone waits for the TV");
  await until("both ready on the TV", async () => (await state()).players.filter((p) => !p.bot && p.ready).length === 2);
  await tv.waitForSelector("#start:enabled");
  await tv.click("#start");
  await tv.waitForSelector("#hud:visible");
  await until("race starts", async () => (await state()).phase === "race", 8000);
  let s = await state();
  const boatOf = (s, name) => s.boats.find((x) => x.crew.includes(s.players.find((p) => p.name === name).id));
  const before = boatOf(s, "Ana");
  assert.equal(s.boats.length, 6, "two paddlers and four bots");
  // Ana: five strokes on the left. The boat moves and turns right (heading increases).
  for (let i = 0; i < 5; i++) await paddle(a, -1);
  await sleep(300);
  s = await state();
  const after = boatOf(s, "Ana");
  assert.ok(after.count >= 4, "left strokes reached the boat: " + after.count);
  assert.ok(Math.hypot(after.x - before.x, after.z - before.z) > 1.5, "the boat moved");
  assert.ok(after.h - before.h > 0.15, "left strokes turn the boat right: " + (after.h - before.h).toFixed(2));
  assert.ok(await a.locator("#lastStroke").innerText().then((t) => /LEFT/.test(t)), "phone shows the stroke it read");
  // Alternating strokes on both sides.
  for (let i = 0; i < 4; i++) await paddle(a, i % 2 ? -1 : 1);
  // Ben's phone goes to the background: the autopilot paddles his boat through the first gate.
  await b.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await until("autopilot passes a gate", async () => boatOf(await state(), "Ben").gates >= 1, 60000);
  // Pause and resume from the TV.
  await tv.click("#pause");
  await until("paused", async () => (await state()).paused);
  const t0 = (await state()).time;
  await sleep(500);
  assert.equal((await state()).time, t0, "the clock stops while paused");
  await tv.click("#pause");
  await until("resumed", async () => !(await state()).paused);
  // Ana reloads: her phone rejoins, finds its saved calibration and paddles again.
  await a.reload();
  await a.click("#join");
  await a.waitForSelector("#setup:visible");
  await calibrate(a);
  assert.ok(await a.locator("#saved").isVisible(), "calibration saved on the phone");
  await a.click("#ready");
  await a.waitForSelector("#padPanel:visible");
  const n0 = boatOf(await state(), "Ana").count;
  await paddle(a, 1);
  await paddle(a, -1);
  await until("strokes after rejoin", async () => boatOf(await state(), "Ana").count >= n0 + 2, 5000);
  // The host ends the race: results by distance, then a rematch.
  await tv.click("#finish");
  await tv.waitForSelector("#results:visible");
  const summary = await tv.innerText("#summary");
  assert.ok(/Ana/.test(summary) && /Ben/.test(summary), "results list both paddlers");
  await a.waitForSelector("#results:visible");
  await b.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await tv.selectOption("#nextCourse", "gorge");
  await tv.click("#again");
  await until("rematch on the next course", async () => {
    const s = await state();
    return s.phase === "countdown" || s.phase === "race" ? s.course === "gorge" : false;
  }, 10000);
  await tv.waitForSelector("#hud:visible");
  await sleep(1200);
  assert.deepEqual(errors, [], "no page errors");
  console.log("River Rowing smoke passed");
} finally {
  await browser?.close();
  server.kill();
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
}

// Browser check for the "Move the phone" control (synthetic sensors, tests only): a phone held
// flat makes one stroke right and one back. The mallet must follow by the stroke times the
// Normal gain and come home again; tilt is covered by tests/hockeystroke.test.ts.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { patientBrowser, slow } from "./patient.mjs";
const port = "31645",
  base = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["src/server/index.ts"], {
  env: { ...process.env, HOST: "127.0.0.1", PUBLIC_ORIGIN: "https://rink.example", PORT: port, DATA_DIR: await mkdtemp(join(tmpdir(), "sportle-move-")), SPORTLE_TEST: "1" },
  stdio: "inherit",
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let browser;
const errors = [];
try {
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + "/hockey")).ok) break; } catch {}
    if (i > 150) throw Error("server did not start");
    await sleep(100);
  }
  browser = patientBrowser(await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }));
  const tv = await browser.newPage({ viewport: { width: 1024, height: 640 } });
  tv.setDefaultTimeout(slow(30000));
  tv.on("pageerror", (e) => errors.push("tv " + e));
  await tv.goto(base + "/hockey");
  await tv.waitForSelector("#mode option", { state: "attached" });
  await tv.selectOption("#mode", "0");
  const created = tv.waitForResponse((r) => r.url().endsWith("/api/create"));
  await tv.click("#create");
  const { code, credential, pair: token } = await (await created).json();
  const state = async () => (await (await fetch(base + "/api/state?room=" + code, { headers: { Authorization: "Bearer " + credential } })).json()).state;
  const ph = await browser.newPage({ viewport: { width: 390, height: 844 } });
  ph.setDefaultTimeout(slow(30000));
  ph.on("pageerror", (e) => errors.push("phone " + e));
  await ph.goto(base + "/hockey/phone?room=" + code + "#pair=" + token);
  await ph.fill("#name", "Mo");
  await ph.click("#join");
  await ph.waitForSelector("#setup");
  assert.equal(await ph.inputValue("#control"), "move", "Move the phone is the default grip");
  // Synthetic sensors: flat phone, top edge toward the TV, a steady 60 Hz stream.
  await ph.evaluate(() => {
    window.hkMotion = { ax: 0 };
    setInterval(() => {
      dispatchEvent(new DeviceOrientationEvent("deviceorientation", { alpha: 0, beta: 0, gamma: 0 }));
      const ax = window.hkMotion.ax;
      dispatchEvent(new DeviceMotionEvent("devicemotion", {
        acceleration: { x: ax, y: 0, z: 0 },
        accelerationIncludingGravity: { x: ax, y: 0, z: 9.81 },
        rotationRate: { alpha: ax ? 40 : 0, beta: 0, gamma: 0 },
        interval: 16,
      }));
    }, 16);
  });
  await ph.click("#allow");
  await ph.waitForSelector("#hold:visible");
  const r = await ph.locator("#hold").boundingBox();
  await ph.mouse.move(r.x + 10, r.y + 10);
  await ph.mouse.down();
  await ph.waitForSelector("#skip:enabled");
  await ph.mouse.up();
  await ph.click("#skip");
  await tv.waitForSelector("#start:enabled");
  await tv.click("#start");
  await tv.waitForSelector("#hud");
  for (let i = 0; i < 100 && (await state()).phase !== "playing"; i++) await sleep(50);
  await sleep(400);
  const me = async () => (await state()).players.find((p) => p.name === "Mo");
  // A smooth 20 cm hand stroke (minimum-jerk acceleration) over 0.35 s, then still.
  async function stroke(dir) {
    await ph.evaluate((s) => new Promise((done) => {
      const T = 0.35, t0 = performance.now();
      const id = setInterval(() => {
        const u = (performance.now() - t0) / 1000 / T;
        if (u >= 1) { window.hkMotion.ax = 0; clearInterval(id); done(); return; }
        window.hkMotion.ax = (s * 0.2 * (60 * u - 180 * u * u + 120 * u ** 3)) / (T * T);
      }, 8);
    }), dir);
    await sleep(slow(600));
  }
  const start = (await me()).y;
  await stroke(1);
  const right = (await me()).y;
  await stroke(-1);
  const back = (await me()).y;
  const want = 0.2 * 1.75;
  assert.ok(Math.abs(right - start - want) < 0.06, `stroke right moved ${(right - start).toFixed(3)} m, want ~${want}`);
  assert.ok(Math.abs(back - start) < 0.05, `stroke back left ${(back - start).toFixed(3)} m from home`);
  assert.deepEqual(errors, []);
  console.log(`Hockey Move smoke passed: 20 cm stroke → ${(right - start).toFixed(3)} m, back to ${(back - start).toFixed(3)} m`);
} finally {
  await browser?.close();
  server.kill();
}

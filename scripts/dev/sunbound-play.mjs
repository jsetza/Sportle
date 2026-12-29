// What a player's screen gets in the thick of the battle under the wall: pictures a second, late ones,
// and how many of the screen's pixels are really drawn, with nothing waiting for the card in between.
// Everything on Auto, a Retina laptop's size. Tests only (SPORTLE_TEST=1).
//   node scripts/dev/sunbound-play.mjs [folder of a built copy] [seconds] [60|120]
// 120: Chrome's own steady 60 with one more refresh halfway between, which is what a page sees of a 120 Hz screen.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { standOf } from "../../src/shared/sunboundworld.ts";
const root = resolve(process.argv[2] || "."), secs = Number(process.argv[3]) || 12, rate = Number(process.argv[4]) || 60,
  port = String(33100 + (process.pid % 900)), base = "http://127.0.0.1:" + port, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ["src/server/index.ts"], { cwd: root, env: { ...process.env, HOST: "127.0.0.1", PUBLIC_ORIGIN: "https://sand.example", PORT: port, DATA_DIR: await mkdtemp(join(tmpdir(), "sunbound-play-")), SPORTLE_TEST: "1" }, stdio: ["ignore", "ignore", "inherit"] });
let browser;
try {
  for (let i = 0; i < 80 && !(await fetch(base + "/healthz").then((r) => r.ok, () => false)); i++) await sleep(100);
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
  const page = await browser.newPage({ viewport: { width: Number(process.env.W) || 1512, height: Number(process.env.H) || 860 }, deviceScaleFactor: Number(process.env.D) || 2 });
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.stack || String(e)));
  await page.addInitScript((rate) => {
    localStorage.setItem("pov-quality", "auto");
    if (rate <= 60) return;
    const raf = window.requestAnimationFrame.bind(window); let q = [], n = 0;
    const run = (t) => { const l = q; q = []; for (const f of l) f(t); }, beat = (t) => { raf(beat); run(t); setTimeout(() => run(t + 1000 / rate), 1000 / rate - 0.5); };
    raf(beat); window.requestAnimationFrame = (f) => (q.push(f), ++n);
  }, rate);
  await page.goto(base + "/sunbound?debug=1");
  await page.waitForFunction(() => window.sun?.scene.times.length > 20, null, { timeout: 15000 });
  const made = page.waitForResponse((r) => r.url().endsWith("/api/create"));
  await page.click("#training");
  const { code, credential } = await (await made).json(), p = standOf("r_shore");
  const act = (o) => fetch(base + "/api/sunbound/act?room=" + code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify({ do: "test", ...o }) });
  await sleep(500);
  await page.evaluate(() => window.sun.scene.load("r_shore"));
  await act({ campaign: "reenacted", seed: 7, mission: "r_shore", stage: "wall", picks: {}, done: [] });
  await page.waitForFunction(() => window.sun.scene.view?.stage === "wall");
  await act({ at: [p.x - 20, p.z + 74, p.gy + 0.05], yaw: 0.9, pitch: 0.02 }), await act({ hp: 1000 });
  await sleep(4000);
  await page.keyboard.down("ArrowRight");
  const r = await page.evaluate((secs) => new Promise((done) => {
    const s = window.sun.scene, f = s.frame.bind(s), gaps = [], px = []; let last = 0; const from = performance.now();
    s.frame = (now) => { f(now); const t = performance.now(); if (last) gaps.push(t - last); last = t; px.push((s.drawnAt[0] * s.drawnAt[1]) / (s.canvas.clientWidth * s.canvas.clientHeight * devicePixelRatio ** 2)); if (t - from > secs * 1000) (s.frame = f), done({ gaps, px, level: s.governor.level, pace: s.governor.pace, size: s.drawnAt.join("x"), card: s.gfx.timer.ms }); };
  }), secs);
  const g = [...r.gaps].sort((a, b) => a - b), want = 1000 / 60, mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
  console.log(`${rate} Hz  ${(1000 / mean(r.gaps)).toFixed(1)} pictures a second  middle ${g[g.length >> 1].toFixed(1)}  worst in a hundred ${g[Math.floor(g.length * 0.99)].toFixed(1)}  longest ${g.at(-1).toFixed(0)} ms  late ${g.filter((x) => x > want * 1.5).length} of ${g.length}\n       pixels drawn ${(100 * mean(r.px)).toFixed(0)}% of the screen's (least ${(100 * Math.min(...r.px)).toFixed(0)}%), ended at ${r.size}, detail given up ${r.level} of 8, card ${r.card?.toFixed(1)} ms`);
} finally {
  await browser?.close();
  server.kill();
}

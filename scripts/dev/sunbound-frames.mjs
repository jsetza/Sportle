// Frame times for SUNBOUND on this machine's real GPU (headless Chrome, Metal on macOS), with
// fighting going on, vsync off. Also compares the terrain the graphics card draws with the
// server's height function. Tests only: jumps to stages with the server's test aid.
// Run: node scripts/dev/sunbound-frames.mjs [name,name…]
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { height } from "../../src/shared/sunboundworld.ts";
const only = (process.argv[2] || "").split(",").filter(Boolean),
  port = String(32800 + (process.pid % 900)),
  base = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["src/server/index.ts"], { env: { ...process.env, HOST: "127.0.0.1", PORT: port, PUBLIC_ORIGIN: "https://sand.example", DATA_DIR: await mkdtemp(join(tmpdir(), "sunbound-frames-")), SPORTLE_TEST: "1" }, stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** name: [mission, stage, fight, quality, more] */
const RUNS = {
  "patrol fight, high": ["ashes", "patrol", true, "high"],
  "temple fight, high": ["ashes", "cross", true, "high", { at: [30, -400], yaw: 0 }],
  "temple fight, medium": ["ashes", "cross", true, "medium", { at: [30, -400], yaw: 0 }],
  "temple fight, low": ["ashes", "cross", true, "low", { at: [30, -400], yaw: 0 }],
  "duel, high": ["ashes", "boss", true, "high"],
  // Worlds of the later missions, fighting where there is somebody to fight.
  "black storm, high": ["tempest", "masts", true, "high"],
  "siege yard, high": ["siege", "yard", true, "high"],
  "foundry, high": ["furnace", "king", true, "high"],
  "drowned city, high": ["tide", "landing", true, "high"],
  "garden, high": ["garden", "names", true, "high"],
  "arena, high": ["blades", "closing", true, "high"],
  "throne, high": ["sovereign", "throne", true, "high"],
  "drift sled, high": ["horizon", "run", false, "high"],
  "creature in the storm, high": ["back", "storm", false, "high"],
  "tollhouse at night, high": ["shadow", "cells", false, "high", { at: [2368, -604], yaw: -1.1 }],
  "tollhouse at night, low": ["shadow", "cells", false, "low", { at: [2368, -604], yaw: -1.1 }],
  "banner battle, high": ["banners", "third", true, "high"],
  "banner battle, medium": ["banners", "third", true, "medium"],
  "banner battle, low": ["banners", "third", true, "low"],
  "ride to the line, high": ["banners", "saddle", false, "high"],
  "city, high": ["back", "arrive", false, "high"],
  "in the light, high": ["mirrors", "glare", true, "high", { at: [1710, -573], yaw: 0, beam: { mode: "hunt", x: 1711, z: -573, on: 1 } }],
  "in the light, medium": ["mirrors", "glare", true, "medium", { at: [1710, -573], yaw: 0, beam: { mode: "hunt", x: 1711, z: -573, on: 1 } }],
  "in the light, low": ["mirrors", "glare", true, "low", { at: [1710, -573], yaw: 0, beam: { mode: "hunt", x: 1711, z: -573, on: 1 } }],
  "under the eye, high": ["mirrors", "eye", true, "high"],
};
let browser;
const dist = (a) => ((a = [...a].sort((x, y) => x - y)), [0.5, 0.95, 0.99].map((p) => a[Math.floor(a.length * p)].toFixed(2).padStart(6)).join(" "));
try {
  for (let i = 0; i < 100 && !(await fetch(base + "/healthz").then((r) => r.ok, () => false)); i++) await sleep(100);
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--enable-gpu", "--ignore-gpu-blocklist", "--disable-frame-rate-limit", "--disable-gpu-vsync", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.stack || String(e)));
  await page.goto(base + "/sunbound?debug=1");
  await page.waitForFunction(() => window.sun?.scene.times.length > 60);
  const made = page.waitForResponse((r) => r.url().endsWith("/api/create"));
  await page.click("#training");
  const { code, credential } = await (await made).json();
  const head = { "Content-Type": "application/json", Authorization: "Bearer " + credential };
  const act = (o) => fetch(base + "/api/sunbound/act?room=" + code, { method: "POST", headers: head, body: JSON.stringify({ do: "test", ...o }) }).then((r) => r.json());
  await page.waitForFunction(() => window.sun.scene.view?.stage === "ring");
  console.log((await page.evaluate(() => { const gl = window.sun.scene.gfx.gl, e = gl.getExtension("WEBGL_debug_renderer_info"); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : "?"; })) + "\nframe interval ms                   p50    p95    p99   fps  size        cpu ms p50    p95    p99");
  for (const [name, [mission, stage, fight, quality, more]] of Object.entries(RUNS)) {
    if (only.length && !only.some((o) => name.includes(o))) continue;
    await page.evaluate((q) => window.sun.scene.setQuality(q), quality);
    await act({ mission, stage });
    if (more) await sleep(150), await act(more);
    await sleep(stage === "patrol" ? 7000 : 1500);
    await page.waitForFunction((n) => window.sun.scene.view?.stage === n, stage);
    let on = true;
    const busy = (async () => {
      for (let i = 0; on && fight; i++) await page.keyboard.press(["KeyJ", "KeyL", "KeyK", "KeyI"][i % 4]), await act({ hp: 100 }), await sleep(420);
    })();
    const r = await page.evaluate(async () => {
      const s = window.sun.scene;
      if (!s.timed) {
        const f = s.frame.bind(s);
        s.timed = { at: [], cpu: [] };
        s.frame = (now) => { const a = performance.now(); f(now); s.timed.at.push(a); s.timed.cpu.push(performance.now() - a); };
      }
      s.timed.at.length = s.timed.cpu.length = 0;
      await new Promise((r) => setTimeout(r, 3500));
      const a = s.timed.at;
      return { gaps: a.slice(1).map((t, i) => t - a[i]), cpu: [...s.timed.cpu], size: s.w + "x" + s.h + (s.step ? " step " + s.step : ""), foes: s.view.foes.length, stage: s.view.stage };
    });
    on = false;
    await busy;
    console.log(name.padEnd(30), dist(r.gaps), (r.gaps.length / (r.gaps.reduce((a, b) => a + b) / 1000)).toFixed(0).padStart(5), r.size.padEnd(12), "    ", dist(r.cpu), " ", r.foes, "enemies");
  }
  // The drawn ground against the ground the server stands you on.
  const worst = [];
  let tall = 0;
  for (let level = 0; level < 4; level++) {
    const l = await page.evaluate((i) => { const l = window.sun.scene.gfx.readLevel(i), pts = []; for (let k = 0; k < 400; k++) { const x = 1 + ((k * 7919) % (l.n - 2)), y = 1 + ((k * 104729) % (l.n - 2)); pts.push([x, y, l.data[(y * l.n + x) * 4]]); } return { ...l, data: 0, pts }; }, level);
    tall = Math.max(tall, ...l.pts.map((p) => Math.abs(p[2])));
    worst.push(Math.max(...l.pts.map(([x, y, h]) => Math.abs(h - height(l.ox + (x - 1) * l.cell, l.oz + (y - 1) * l.cell)))));
  }
  console.log("terrain drawn vs server, worst of 400 points per ring (m):", worst.map((w) => w.toFixed(4)).join("  "), "on heights up to", tall.toFixed(1));
} finally {
  await browser?.close();
  server.kill();
}

// Frame intervals and CPU submission time for River Rowing on this machine's real GPU
// (headless Chrome, Metal on macOS). A keyboard paddler races five bots; each course is
// measured at High and Low quality, then a two-boat split screen.
// Run: node scripts/dev/rowing-frames.mjs [course,course…]
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const port = "31708",
  base = "http://127.0.0.1:" + port,
  courses = (process.argv[2] || "willow,gorge,cedar,lantern,glacier").split(",");
const server = spawn(process.execPath, ["src/server/index.ts"], {
  env: { ...process.env, HOST: "127.0.0.1", PORT: port, PUBLIC_ORIGIN: "https://river.example", DATA_DIR: await mkdtemp(join(tmpdir(), "rowing-frames-")), SPORTLE_TEST: "1" },
  stdio: "ignore",
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 100; i++) {
  if (await fetch(base + "/healthz").then((r) => r.ok, () => false)) break;
  await sleep(100);
}
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ["--enable-gpu", "--disable-frame-rate-limit", "--disable-gpu-vsync", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])],
});
const dist = (a) => {
  a = [...a].sort((x, y) => x - y);
  return { p50: +a[Math.floor(a.length * 0.5)].toFixed(2), p95: +a[Math.floor(a.length * 0.95)].toFixed(2) };
};
try {
  const tv = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  tv.on("pageerror", (e) => console.error(String(e)));
  await tv.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    window.rwFrames = [];
    window.rwCost = [];
    window.requestAnimationFrame = (fn) =>
      raf((t) => {
        const a = performance.now();
        fn(t);
        if (fn.name === "render") {
          window.rwFrames.push(a);
          window.rwCost.push(performance.now() - a);
        }
      });
  });
  const measure = async (label) => {
    const r = await tv.evaluate(async () => {
      window.rwFrames.length = window.rwCost.length = 0;
      await new Promise((r) => setTimeout(r, 5000));
      const f = window.rwFrames;
      const gl = document.getElementById("river").getContext("webgl2");
      const ext = gl?.getExtension("WEBGL_debug_renderer_info");
      return { f: f.slice(1).map((t, i) => t - f[i]), cost: window.rwCost, fps: (1000 * (f.length - 1)) / (f.at(-1) - f[0]), gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "?" };
    });
    console.log(label.padEnd(26), "fps", r.fps.toFixed(1).padStart(6), " interval ms", JSON.stringify(dist(r.f)), " cpu ms", JSON.stringify(dist(r.cost)), " ", r.gpu);
  };
  const race = async (course, mode, players) => {
    await tv.goto(base + "/rowing");
    await tv.waitForSelector("#mode option", { state: "attached" });
    await tv.selectOption("#mode", String(mode));
    await tv.selectOption("#course", course);
    const created = tv.waitForResponse((r) => r.url().endsWith("/api/create"));
    await tv.click("#create");
    const { code } = await (await created).json();
    await tv.click("#keys");
    // Extra paddlers for split screen join as HTTP clients (they never stroke: the autopilot doesn't
    // take a connected, ready seat, so they sit still; enough to draw a second view).
    for (let i = 1; i < players; i++) {
      const j = await (await fetch(base + "/api/join?room=" + code, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "P" + (i + 1) }) })).json();
      const send = async (seq) =>
        fetch(base + "/api/rowing/input?room=" + code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + j.credential }, body: JSON.stringify({ t: Date.now(), seq, ready: true }) });
      await send(1);
      let seq = 2;
      const beat = setInterval(() => void send(seq++).catch(() => {}), 700);
      tv.once("close", () => clearInterval(beat));
      tv.once("framenavigated", () => clearInterval(beat));
    }
    await tv.waitForSelector("#start:enabled");
    await tv.click("#start");
    await tv.waitForSelector("#hud:visible");
    let k = 0;
    const row = setInterval(() => void tv.keyboard.press(k++ % 2 ? "d" : "a").catch(() => {}), 450);
    await sleep(5000);
    return () => clearInterval(row);
  };
  for (const course of courses) {
    const stop = await race(course, 2, 1);
    for (const tier of ["High", "Low"]) {
      for (let i = 0; i < 4 && (await tv.innerText("#quality")) !== tier; i++) await tv.click("#quality");
      await sleep(1200);
      await measure(course + " · " + tier);
    }
    while ((await tv.innerText("#quality")) !== "Auto") await tv.click("#quality");
    stop();
  }
  const stop = await race(courses[0], 3, 2);
  await measure(courses[0] + " · split ×2 · Auto");
  stop();
} finally {
  await browser.close();
  server.kill();
}

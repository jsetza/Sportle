// How steadily the view and the feet move on a connection like the live one's: uneven, with a stall
// of a tenth of a second every couple of seconds. Tests only: a scripted mouse and keyboard, and the
// server's test aid (SPORTLE_TEST=1).
//   node scripts/dev/sunbound-feel.mjs [seconds]      (CLEAN=1: no delay at all; ROOT=another checkout)
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { createServer, connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
const secs = Number(process.argv[2]) || 10, port = 32000 + (process.pid % 900), clean = !!process.env.CLEAN;
const server = spawn(process.execPath, ["src/server/index.ts"], { cwd: process.env.ROOT || ".", env: { ...process.env, HOST: "127.0.0.1", PORT: String(port), PUBLIC_ORIGIN: "https://sand.example", DATA_DIR: await mkdtemp(join(tmpdir(), "sunbound-feel-")), SPORTLE_TEST: "1" }, stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// One road for both lines: when it stalls, everything on it waits together, and arrives together.
const began = performance.now(), held = (t) => { const u = (t - began) % 2300; return u < 105 ? 105 - u : 0; };
const proxy = createServer((a) => {
  const b = connect(port, "127.0.0.1");
  for (const [from, to] of [[a, b], [b, a]]) {
    from.setNoDelay(true);
    let due = 0;
    const wait = [];
    from.on("data", (d) => {
      const t = performance.now();
      due = Math.max(due, clean ? t : t + held(t) + 20 + Math.random() * 12);
      wait.push(d);
      setTimeout(() => { const n = wait.shift(); to.destroyed || to.write(n); }, due - t);
    });
    from.on("error", () => to.destroy());
    from.on("close", () => setTimeout(() => to.destroy(), 60));
  }
}).listen(port + 1000, "127.0.0.1");
let browser;
try {
  for (let i = 0; i < 60 && !(await fetch(`http://127.0.0.1:${port}/healthz`).catch(() => null))?.ok; i++) await sleep(100);
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])] });
  const p = await browser.newPage({ viewport: { width: 960, height: 540 } });
  p.on("pageerror", (e) => console.log("PAGE ERROR", e.stack || String(e)));
  await p.goto(`http://127.0.0.1:${port + 1000}/sunbound?debug=1`);
  await p.waitForFunction(() => window.sun?.scene.t > 0.5, null, { timeout: 15000 });
  const made = p.waitForResponse((r) => r.url().endsWith("/api/create"));
  await p.click("#training");
  const { code, credential } = await (await made).json();
  const act = (o) => fetch(`http://127.0.0.1:${port}/api/sunbound/act?room=${code}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify({ do: "test", ...o }) });
  await p.waitForFunction(() => window.sun.scene.view?.stage === "ring");
  await sleep(700);
  const run = (kind) => p.evaluate(async ([kind, secs]) => {
    const s = window.sun.scene, frames = [], keys = (d, c) => dispatchEvent(new KeyboardEvent(d, { code: c, key: c, bubbles: true }));
    const mouse = (x, y) => s.canvas ? 0 : 0;
    void mouse;
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const yaw0 = s.yaw - s.look[0];
    let t0 = performance.now(), last = t0, side = 0, own = s.look[0];
    if (kind === "walk") { keys("keydown", "KeyW"); await new Promise((r) => setTimeout(r, 700)); }
    t0 = last = performance.now();
    let pos = [s.viewer[0], s.viewer[2]];
    while (performance.now() - t0 < secs * 1000) {
      await new Promise(requestAnimationFrame);
      const t = performance.now(), dt = (t - last) / 1000;
      last = t;
      if (kind === "turn") {
        // Steady turns, with a hard flick right round every second.
        const u = ((t - t0) / 1000) % 1, w = u < 0.16 ? 16 : 1.4 * Math.sin((t - t0) / 300);
        const add = w * dt;
        s.look[0] += add; own += add;
      }
      if (kind === "strafe") { const want = Math.floor((t - t0) / 600) % 2 ? "KeyA" : "KeyD"; if (want !== side) { if (side) keys("keyup", side); keys("keydown", want); side = want; } }
      const n = [s.viewer[0], s.viewer[2]];
      frames.push([dt, wrap(s.yaw - yaw0 - own), Math.hypot(n[0] - pos[0], n[1] - pos[1]) / dt, n[0], n[1]]);
      pos = n;
    }
    for (const c of ["KeyW", "KeyA", "KeyD"]) keys("keyup", c);
    const f = frames.slice(3), q = (a, k) => { a = [...a].sort((x, y) => x - y); return +a[Math.min(a.length - 1, Math.floor(a.length * k))].toFixed(3); };
    // A lurch: the ground going by at a pace quite unlike the frame before.
    const sp = f.map((r) => r[2]), usual = q(sp, 0.5), jolts = f.filter((r, i) => i && Math.abs(r[2] - f[i - 1][2]) > 0.45 * Math.max(usual, 2)).length;
    return kind === "turn" ? { offBy: [q(f.map((r) => Math.abs(r[1])), 0.5), q(f.map((r) => Math.abs(r[1])), 0.99), q(f.map((r) => Math.abs(r[1])), 1)], leftOver: +Math.abs(f.at(-1)[1]).toFixed(3) }
      : { speed: [q(sp, 0.02), usual, q(sp, 0.98), q(sp, 1)], jolts, of: f.length };
  }, [kind, secs]);
  const place = async (x, z, yaw = 0) => { await act({ campaign: "reenacted", mission: "r_shore", stage: "wall", x, z, yaw, hp: 1000 }); await p.waitForFunction(() => window.sun.scene.view?.stage === "wall"); await act({ x, z, yaw, hp: 1000, foes: [] }); await sleep(2500); };
  await act({ mission: "training", stage: "ring" });
  await sleep(1200);
  console.log("turn  (radians the view is away from the hand: usual, 99th, worst)", JSON.stringify(await run("turn")));
  console.log("walk  (m/s: 2nd, usual, 98th, worst)", JSON.stringify(await run("walk")));
  await act({ mission: "training", stage: "ring" });
  await sleep(1200);
  console.log("strafe", JSON.stringify(await run("strafe")));
  void place;
} finally {
  await browser?.close();
  proxy.close();
  server.kill();
}
process.exit(0);

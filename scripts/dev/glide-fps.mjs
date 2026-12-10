// Developer measurement of Sky Glide's smoothness in a headless browser: frame times at each
// Quality level while a made-up race snapshot flies a glider along the course at race speed
// (snapshots every 50 ms with server time, like the real stream), through open sky and a cave,
// plus the worst frame while a course loads. The page draws through Chromium's software GL
// (SwiftShader) unless GL=metal is set, so absolute numbers are only comparable run to run on this
// machine — they are not a real TV's or phone's frame rate.
// Run: node scripts/dev/glide-fps.mjs [course] [seconds]   (GL=metal to try the Mac's GPU)
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { course, pointAt } from "../../src/shared/glide.ts";

const id = process.argv[2] || "islands";
const secs = +(process.argv[3] || 8);
const PORT = 31621;
const child = spawn(process.execPath, ["src/server/index.ts"], { env: { ...process.env, HOST: "127.0.0.1", PORT: String(PORT) }, stdio: ["ignore", "pipe", "pipe"] });
await new Promise((ok) => child.stdout.once("data", ok));
const args = process.env.GL === "metal" ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] : ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const browser = await chromium.launch({ headless: true, args });
const c = course(id);
const cv = c.features.cave;
// Fly from a little before the cave to a little after it (open sky → cave → exit), at 26 m/s.
const s0 = Math.max(0, cv.s0 - 26 * secs * 0.35);
const path = [];
for (let t = 0; t <= secs + 1; t += 0.05) {
  const s = s0 + 26 * t;
  const p = pointAt(c.line, s),
    q = pointAt(c.line, s + 8);
  path.push({ x: p.x, y: p.y, z: p.z, h: Math.atan2(p.tz, p.tx), p: Math.asin(Math.max(-1, Math.min(1, p.ty))) * 0.6, b: Math.max(-0.8, Math.min(0.8, (Math.atan2(q.tz, q.tx) - Math.atan2(p.tz, p.tx)) * 3)), s });
}
const rows = [];
try {
  for (const quality of ["high", "medium", "low"]) {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    page.on("pageerror", (e) => console.log("pageerror", e.message));
    await page.goto(`http://127.0.0.1:${PORT}/glide?quality=${quality}&stats=1#test`);
    await page.waitForFunction(() => window.__glideScene);
    const r = await page.evaluate(
      async ({ id, path, secs }) => {
        const s = window.__glideScene;
        const flyer = (k) => ({ id: "me", name: "ME", bot: null, display: "host", outfit: "classic", gear: { paddle: 0, shoes: 0, eyes: 0 }, color: 0, connected: true, ready: true, waiting: false, ...path[k], v: 26, boostT: 0, roll: 0, tumble: 0, respawn: 0, lift: 0, lap: 1, cps: 0, place: 1, streak: 0, rings: 0, finished: 0, crashes: 0, u: path[k].s, boosts: 1 });
        const snap = (k) => ({ game: "glide", mode: "race", course: id, laps: 2, phase: "race", clock: 10 + k * 0.05, paused: false, message: "", flyers: [flyer(k)], callouts: [] });
        s.local = ["me"];
        // Load the course; the worst frame while it builds is the load hitch.
        const t0 = performance.now();
        s.update(snap(0), Date.now());
        s.frameTimes.length = 0;
        while (!s.ready && performance.now() - t0 < 120000) {
          s.update(snap(0), Date.now());
          await new Promise((r) => setTimeout(r, 50));
        }
        const load = { ms: performance.now() - t0, worst: Math.max(0, ...s.frameTimes), worker: s.buildMs };
        // Fly: a snapshot every 50 ms (server time), frames measured by the scene itself.
        s.frameTimes.length = 0;
        const a = performance.now();
        let k = 0,
          drawsMax = 0,
          vertsMax = 0;
        while (performance.now() - a < secs * 1000) {
          const want = Math.floor((performance.now() - a) / 50);
          while (k < want && k < path.length - 1) s.update(snap(++k), Date.now());
          drawsMax = Math.max(drawsMax, s.gfx?.draws ?? 0);
          vertsMax = Math.max(vertsMax, s.gfx?.vertsDrawn ?? 0);
          await new Promise((r) => setTimeout(r, 16));
        }
        const t = [...s.frameTimes].sort((x, y) => x - y);
        // A course change mid-session (shaders already compiled): its worst frame.
        const other = id === "canyon" ? "lantern" : "canyon";
        s.frameTimes.length = 0;
        const c0 = performance.now();
        s.update({ ...snap(k), course: other }, Date.now());
        while (!s.ready && performance.now() - c0 < 120000) {
          s.update({ ...snap(k), course: other }, Date.now());
          await new Promise((r) => setTimeout(r, 50));
        }
        const change = { ms: performance.now() - c0, worst: Math.max(0, ...s.frameTimes) };
        const avg = t.reduce((x, y) => x + y, 0) / t.length;
        return { quality: s.gl.quality, frames: t.length, fps: 1000 / avg, avg, p50: t[Math.floor(t.length / 2)], p95: t[Math.floor(t.length * 0.95)], max: t[t.length - 1], drawsMax, vertsMax, load, change, buffer: s.delay, gl: (() => { const g = s.gl.gl, x = g.getExtension("WEBGL_debug_renderer_info"); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER); })() };
      },
      { id, path, secs },
    );
    rows.push(r);
    console.log(`${quality}: ${r.fps.toFixed(1)} fps · avg ${r.avg.toFixed(1)} ms · p50 ${r.p50.toFixed(1)} · p95 ${r.p95.toFixed(1)} · worst ${r.max.toFixed(0)} ms · ≤${r.drawsMax} draws · ≤${(r.vertsMax / 1000).toFixed(0)}k verts · course load ${(r.load.ms / 1000).toFixed(1)} s (worker ${(r.load.worker / 1000).toFixed(1)} s, worst frame while loading ${r.load.worst.toFixed(0)} ms; course change ${(r.change.ms / 1000).toFixed(1)} s, worst frame ${r.change.worst.toFixed(0)} ms) · jitter buffer ${r.buffer.toFixed(0)} ms`);
    await page.context().close();
  }
  console.log(`GL: ${rows[0]?.gl}`);
} finally {
  await browser.close();
  child.kill();
}

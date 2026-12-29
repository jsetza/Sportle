// Several versions of SUNBOUND's picture from the same places on a Retina laptop's screen: standing
// still and while the head turns, what a frame costs, and how rough and how sharp it is. Tests only.
//   node scripts/dev/sunbound-looks.mjs <outDir> '{"name":{"over":{…}},…}' [place,place…]
import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { height, standOf } from "../../src/shared/sunboundworld.ts";
const [out, versions, only] = process.argv.slice(2);
const PLACES = {
  wall: { m: "r_shore", stage: "wall", x: -20, z: 74, yaw: 0.9, pitch: 0.02 },
  beach: { m: "r_shore", stage: "beach", x: 9, z: 103, yaw: -0.55, pitch: 0 },
  spire: { m: "r_shore", stage: "spirebase", x: 3, z: -92, yaw: 0, pitch: 0.3 },
  fleet: { m: "r_drop", stage: "screen", fly: 12 },
};
const W = Number(process.env.W) || 1512, H = Number(process.env.H) || 860, D = Number(process.env.D) || 2,
  port = String(33100 + (process.pid % 900)), base = "http://127.0.0.1:" + port, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await mkdir(out, { recursive: true });
const server = spawn(process.execPath, ["src/server/index.ts"], { env: { ...process.env, HOST: "127.0.0.1", PUBLIC_ORIGIN: "https://sand.example", PORT: port, DATA_DIR: await mkdtemp(join(tmpdir(), "sunbound-looks-")), SPORTLE_TEST: "1" }, stdio: ["ignore", "ignore", "inherit"] });
let browser;
try {
  for (let i = 0; i < 80 && !(await fetch(base + "/healthz").then((r) => r.ok, () => false)); i++) await sleep(100);
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
  for (const [name, v] of Object.entries(JSON.parse(versions))) {
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: D });
    page.on("pageerror", (e) => console.log("PAGE ERROR", e.stack || String(e)));
    page.on("console", (m) => m.type() === "error" && console.log("console:", m.text().slice(0, 1200)));
    await page.addInitScript(() => localStorage.setItem("pov-quality", "high"));
    await page.goto(base + "/sunbound?debug=1");
    await page.waitForFunction(() => window.sun?.scene.times.length > 20, null, { timeout: 15000 });
    await page.evaluate((o) => { Object.defineProperty(window.sun.scene, "hurt", { get: () => 0, set() {} }); const g = window.sun.scene.gfx, own = g.apply.bind(g); g.apply = (q) => own({ ...q, ...o }); g.apply(g.q); const s = new CSSStyleSheet(); s.replaceSync("body > *:not(#view) { opacity: 0 !important }"); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; }, v.over ?? {});
    const made = page.waitForResponse((r) => r.url().endsWith("/api/create"));
    await page.click("#training");
    const { code, credential } = await (await made).json();
    const act = (o) => fetch(base + "/api/sunbound/act?room=" + code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify({ do: "test", ...o }) });
    await sleep(500);
    for (const [place, P] of Object.entries(PLACES).filter(([k]) => !only || only.split(",").includes(k))) {
      const p = standOf(P.m) ?? { x: 0, z: 0, gy: 0 };
      await page.evaluate((m) => window.sun.scene.load(m), P.m);
      await act({ campaign: "reenacted", seed: 7, mission: P.m, stage: P.stage, picks: {}, done: [] });
      await page.waitForFunction((s) => window.sun.scene.view?.stage === s, P.stage);
      if (P.x !== undefined) await act({ at: [p.x + P.x, p.z + P.z, p.gy + 0.05], yaw: P.yaw, pitch: P.pitch }), await act({ hp: 1000 });
      if (P.fly) await act({ props: { fly: P.fly } });
      await sleep(1500);
      const file = (k) => join(out, name + "-" + place + "-" + k + ".png");
      const cost = await page.evaluate(async () => {
        const s = window.sun.scene, gl = s.gfx.gl, px = new Uint8Array(4), f = s.frame.bind(s), t = [];
        await new Promise((done) => { s.frame = (now) => { const a = performance.now(); f(now); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - a); if (t.length > 50) (s.frame = f), done(); }; });
        t.sort((a, b) => a - b); return { ms: +t[25].toFixed(1), slow: +t[48].toFixed(1), world: s.drawnAt.join("x"), glass: s.w + "x" + s.h };
      });
      await page.screenshot({ path: file("still") });
      if (P.x !== undefined) { await page.keyboard.down("ArrowRight"); await sleep(350); await page.screenshot({ path: file("turn") }); await page.keyboard.up("ArrowRight"); }
      console.log(name.padEnd(10), place.padEnd(6), JSON.stringify(cost), rough(file("still")));
    }
    await page.close();
  }
} finally {
  await browser?.close();
  server.kill();
}
/** Of 32-pixel squares: how much neighbouring pixels differ in the calm half (grain) and in the liveliest twentieth (edges). */
function rough(file) {
  const [w, h] = [W * D, H * D], g = execFileSync("ffmpeg", ["-loglevel", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", "gray", "-"], { maxBuffer: 1e9 }), a = [];
  for (let y = 32; y < h - 32; y += 32) for (let x = 32; x < w - 32; x += 32) { let s = 0; for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) { const o = (y + j) * w + x + i, l = 4 * g[o] - g[o - 1] - g[o + 1] - g[o - w] - g[o + w]; s += l * l; } a.push(Math.sqrt(s / 1024)); }
  a.sort((x, y) => x - y); const at = (q) => a[Math.floor(a.length * q)].toFixed(1);
  return "calm " + at(0.3) + " middle " + at(0.6) + " edges " + at(0.95);
}

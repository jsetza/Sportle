// What each part of the picture costs the graphics card, in the busiest places of the invasion: the
// same frames with one part left out at a time. Tests only: the server's test aid (SPORTLE_TEST=1).
//   node scripts/dev/sunbound-card.mjs [stage,stage…]      (ONLY=glow,sky…, PORT=…, SECS= a part, W= H=)
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const port = Number(process.env.PORT) || 33000 + (process.pid % 900), base = "http://127.0.0.1:" + port, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stages = (process.argv[2] || "wall,spirepush").split(","), secs = Number(process.env.SECS) || 1.1;
const server = spawn(process.execPath, ["src/server/index.ts"], { env: { ...process.env, HOST: "127.0.0.1", PORT: String(port), PUBLIC_ORIGIN: "https://sand.example", DATA_DIR: await mkdtemp(join(tmpdir(), "sunbound-card-")), SPORTLE_TEST: "1" }, stdio: "ignore" });
let browser;
try {
  for (let i = 0; i < 80 && !(await fetch(base + "/healthz").then((r) => r.ok, () => false)); i++) await sleep(100);
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.env.FREE ? ["--disable-gpu-vsync", "--disable-frame-rate-limit"] : []), ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])] });
  const p = await browser.newPage({ viewport: { width: Number(process.env.W) || 2560, height: Number(process.env.H) || 1440 } });
  p.on("pageerror", (e) => console.log("PAGE ERROR", e.stack || String(e)));
  await p.goto(base + "/sunbound?debug=1");
  await p.waitForFunction(() => window.sun?.scene.t > 0.4, null, { timeout: 20000 });
  const made = p.waitForResponse((r) => r.url().endsWith("/api/create"));
  await p.click("#training");
  const { code, credential } = await (await made).json();
  const act = (o) => fetch(base + "/api/sunbound/act?room=" + code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify({ do: "test", campaign: "reenacted", mission: "r_shore", ...o }) });
  await p.evaluate(() => (window.sun.scene.setQuality("high"), window.sun.scene.load("r_shore")));
  for (const stage of stages) {
    await act({ seed: 7, stage });
    await p.waitForFunction((s) => window.sun.scene.view?.stage === s, stage);
    const heal = setInterval(() => void act({ hp: 100 }), 400);
    await sleep(1800);
    console.log("\n" + stage);
    const r = await p.evaluate(async ([secs, only]) => {
      const s = window.sun.scene, g = s.gfx, T = g.timer, q0 = { ...g.q }, nothing = () => undefined;
      T.every = true;
      const own = {}, off = (o, ...ks) => { for (const k of ks) (own[k] = [o, Object.hasOwn(o, k), o[k]]), (o[k] = nothing); }, back = () => { for (const k in own) { const [o, had, f] = own[k]; if (had) o[k] = f; else delete o[k]; delete own[k]; } };
      const CASES = {
        "everything": [],
        "drawn at 56%": [() => (s.flex.at = 6, s.look0.auto = true, s.flex.frame = () => 0.56), () => (delete s.flex.frame, (s.look0.auto = false))],
        "no shadows drawn": [() => off(g, "shadows"), back],
        "no shadows at all": [() => (g.q.shadow = 0), () => (g.q.shadow = q0.shadow)],
        "no crowd": [() => off(g, "many"), back],
        "no solids": [() => off(g, "solids"), back],
        "no ground": [() => off(g, "terrain"), back],
        "no sky": [() => off(g, "sky"), back],
        "no see-through": [() => off(g, "transparent"), back],
        "no depth first": [() => (g.prepass = false), () => (g.prepass = true)],
        "no glow": [() => (g.q.bloom = 0, g.apply({ ...g.q })), () => (g.q.bloom = q0.bloom, g.apply({ ...q0 }))],
        "glow of 3": [() => (g.hooks.settings.bloomLevels = 3, s.r.dropTargets()), () => (g.hooks.settings.bloomLevels = 3, s.r.dropTargets())],
        "glow of 1": [() => (g.hooks.settings.bloomLevels = 1, s.r.dropTargets()), () => (g.hooks.settings.bloomLevels = 3, s.r.dropTargets())],
        "dry": [() => (s.__w = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(s.orris.front), "wetness"), Object.defineProperty(s.orris.front, "wetness", { configurable: true, get: () => 0 })), () => delete s.orris.front.wetness],
        "everything again": [],
      };
      for (const k of Object.keys(CASES)) if (only && !only.split(",").some((o) => k.includes(o))) delete CASES[k];
      const out = [];
      for (const [name, [begin, end]] of Object.entries(CASES)) {
        begin?.();
        const ms = [], t0 = performance.now();
        let seen = T.last;
        while (performance.now() - t0 < secs * 1000) {
          await new Promise(requestAnimationFrame);
          if (performance.now() - t0 > 250 && T.last !== seen) ms.push((seen = T.last));
        }
        end?.();
        ms.sort((a, b) => a - b);
        out.push([name, ms[Math.floor(ms.length / 2)], ms[Math.floor(ms.length * 0.95)], ms.length]);
      }
      return out;
    }, [secs, process.env.ONLY || ""]);
    clearInterval(heal);
    for (const [n, a, b, c] of r) console.log(n.padEnd(20), a?.toFixed(1).padStart(6), b?.toFixed(1).padStart(6), "  of", c);
  }
} finally {
  await browser?.close();
  server.kill();
}
process.exit(0);

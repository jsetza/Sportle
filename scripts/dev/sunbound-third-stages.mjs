// Every stage of every mission as the automatic camera shows it, on contact sheets, with the view it
// chose and how much of the way back it had room for. Tests only (SPORTLE_TEST=1).
//   node scripts/dev/sunbound-third-stages.mjs <outDir> [mission,mission…]     (VIEW=follow to force one; WALK=1 to walk on for a second first)
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ALL_MISSIONS } from "../../src/shared/sunboundstory.ts";
const [out = "stages", only = ""] = process.argv.slice(2), view = process.env.VIEW || "auto", sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const list = ALL_MISSIONS.filter((m) => !only || only.split(",").includes(m.id)).flatMap((m) => m.stages.map((s) => [m.id, s.id]));
await mkdir(out, { recursive: true });
const port = String(33100 + (process.pid % 900)), base = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["src/server/index.ts"], { env: { ...process.env, HOST: "127.0.0.1", PUBLIC_ORIGIN: "https://sand.example", PORT: port, DATA_DIR: await mkdtemp(join(tmpdir(), "sunbound-stages-")), SPORTLE_TEST: "1" }, stdio: ["ignore", "ignore", "inherit"] });
let browser;
const shots = new Map();
try {
  for (let i = 0; i < 80 && !(await fetch(base + "/healthz").then((r) => r.ok, () => false)); i++) await sleep(100);
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
  const queue = [...list], again = new Map();
  await Promise.all(Array.from({ length: Math.min(4, list.length) }, async () => {
    const page = await browser.newPage({ viewport: { width: 854, height: 480 } });
    page.on("pageerror", (e) => console.log("PAGE ERROR", e.stack || String(e)));
    await page.addInitScript(() => localStorage.setItem("pov-quality", "low"));
    await page.goto(base + "/sunbound?debug=1");
    await page.waitForFunction(() => window.sun?.scene.times.length > 30, null, { timeout: 15000 });
    const made = page.waitForResponse((r) => r.url().endsWith("/api/create"));
    await page.click("#training");
    const { code, credential } = await (await made).json();
    const act = (o) => fetch(base + "/api/sunbound/act?room=" + code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify({ do: "test", ...o }) }).then(async (r) => r.ok || console.log(o.mission, o.stage, r.status, await r.text()));
    await sleep(500);
    await page.evaluate((w) => { window.sun.scene.opt.view = w; }, view);
    for (let q; (q = queue.shift()); ) {
      const [m, s] = q;
      await page.evaluate((m) => window.sun.scene.load(m), m);
      await act({ campaign: m.startsWith("r_") ? "reenacted" : "original", mission: m, stage: s, look: 0, hp: 100 });
      if (!(await page.waitForFunction(([m, s]) => window.sun.scene.view?.mission === m && window.sun.scene.view.stage === s, [m, s], { timeout: 4000 }).then(() => 1, () => 0))) {
        // Some stages are over at once from here; tried twice before it is said.
        if (!again.get(m + s)) again.set(m + s, 1), queue.push(q); else console.log("not shown:", m, s);
        continue;
      }
      await sleep(1500);
      if (process.env.WALK) { await page.keyboard.down("KeyW"); await sleep(1000); await page.keyboard.up("KeyW"); }
      const said = await page.evaluate(() => { const c = window.sun.scene; return { behind: c.behind, boom: c.boom, lid: c.lid < 1e8, tight: c.elbow.tight, bent: c.closely.on, stage: c.view.stage }; });
      shots.set(m + " " + s, { said, data: (await page.screenshot({ type: "jpeg", quality: 70 })).toString("base64") });
    }
    await page.close();
  }));
  const page = await browser.newPage({ viewport: { width: 1920, height: 1350 } }), names = list.map(([m, s]) => m + " " + s).filter((n) => shots.has(n));
  for (let i = 0; i * 20 < names.length; i++) {
    await page.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(4,480px);background:#000;font:15px sans-serif;color:#fff">` + names.slice(i * 20, i * 20 + 20).map((n) => { const { said: q, data } = shots.get(n); return `<div style="position:relative;height:270px"><img width=480 height=270 src="data:image/jpeg;base64,${data}"><b style="position:absolute;left:4px;top:2px;text-shadow:0 0 4px #000,0 0 4px #000">${n} · ${q.behind > 0.5 ? "out " + q.boom.toFixed(2) : "eyes"}${q.lid ? " roof" : ""}${q.tight ? " tight" : ""}${q.bent ? " close" : ""}</b></div>`; }).join(""));
    await writeFile(join(out, "sheet" + i + ".jpg"), await page.screenshot({ type: "jpeg", quality: 82 }));
  }
  const all = names.map((n) => shots.get(n).said);
  console.log(names.length + " of " + list.length + " stages, " + all.filter((q) => q.behind > 0.5).length + " from outside");
} finally {
  await browser?.close();
  server.kill();
}

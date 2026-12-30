// Scenes that change with what a run remembers, stopped at the moments that matter, to be looked at
// by eye. Tests only (SPORTLE_TEST=1). Usage:
//   node scripts/dev/sunbound-moments.mjs <outDir> [name,name…] [quality]
import { chromium } from "playwright";
import { DOORWAYS } from "../../src/shared/sunbounddoors.ts";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const [out = "moments", only = "", quality = "high"] = process.argv.slice(2);
const all = ["horizon", "shadow", "mirrors", "back", "banners", "sleeping", "caravan", "siege", "fleet", "furnace", "tide", "garden", "blades", "moon", "descent"],
  end = (crown, people) => ({ m: "sovereign", stage: "dawn", run: true, done: all, picks: { crown, people } });
/** name: mission, stage, what the run remembers, and the seconds (since the stage began) to stop at. */
const MOMENTS = {
  open: { ...end("break", "free"), st: [2.6, 5.6, 9.9, 13] },
  hollow: { ...end("break", "bind"), st: [1.2, 3.2, 9, 14.6] },
  exile: { ...end("take", "free"), st: [2.5, 4.6, 8.6, 12] },
  sun: { ...end("take", "bind"), st: [2.5, 5, 14.8, 17.4] },
  ashes: { m: "ashes", stage: "wake", done: [], st: [3, 12] },
  shadow: { m: "shadow", stage: "mark", done: ["horizon"], st: [6, 18] },
  mirrors: { m: "mirrors", stage: "dusk", done: all, run: true, st: [8, 14, 19, 26] },
  back: { m: "back", stage: "arrive", done: all, st: [5, 14, 20] },
  landing: { m: "sleeping", stage: "stair", done: all, st: [2, 5, 9] },
  mercy: { m: "banners", stage: "garrison", done: all, st: [4, 8] },
  clearing: { m: "tempest", stage: "clearing", done: all, st: [3, 9] },
  verdict: { m: "siege", stage: "verdict", done: all, st: [2, 6] },
  helm: { m: "fleet", stage: "helm", done: all, st: [2, 8] },
  choir: { m: "furnace", stage: "choir", done: all, st: [3, 10] },
  surface: { m: "tide", stage: "surface", done: all, st: [3, 7] },
  debt: { m: "blades", stage: "debt", done: all, st: [3, 7] },
  answer: { m: "moon", stage: "answer", done: all, picks: { names: "release" }, st: [6, 12, 15] },
  // The top of the way out of the cisterns, from the foot of its stair and from the landing.
  stairfoot: { m: "sleeping", stage: "stair", done: all, at: [-7080, -734.4, -8], yaw: 0, st: [3] },
  stairtop: { m: "sleeping", stage: "stair", done: all, at: [-7080, -738.2, -7.35], yaw: 0, props: { landing: 1 }, st: [4] },
  threshold: { m: "descent", stage: "threshold", done: all, picks: { oath: "return" }, st: [3, 7, 11] },
  plain: { ...end("take", "bind"), done: [], st: [14.8, 17.4] },
};
// Every door there is to open, from two and a half metres in front of its button: `door:cell0`, and so on.
for (const d of DOORWAYS) MOMENTS["door:" + d.id] = { m: d.at.split(".")[0], stage: d.at.split(".")[1], done: all, at: [d.x + Math.sin(d.h) * 2.3, d.z - Math.cos(d.h) * 2.3, d.y - 1.35], yaw: d.h + Math.PI, pitch: 0, props: { landing: 1, ...(d.id === "kdoor" ? { bellows0: 1, bellows1: 1, bellows2: 1, bellows3: 1 } : {}) }, st: [4] };
const list = Object.keys(MOMENTS).filter((k) => !only || only.split(",").includes(k));
await mkdir(out, { recursive: true });
const port = process.env.PORT || String(32800 + (process.pid % 900)),
  base = "http://127.0.0.1:" + port,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ["src/server/index.ts"], { env: { ...process.env, HOST: "127.0.0.1", PUBLIC_ORIGIN: "https://sand.example", PORT: port, DATA_DIR: await mkdtemp(join(tmpdir(), "sunbound-openings-")), SPORTLE_TEST: "1" }, stdio: "inherit" });
let browser;
try {
  for (let i = 0; i < 80 && !(await fetch(base + "/healthz").then((r) => r.ok, () => false)); i++) await sleep(100);
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--mute-audio", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
  const lanes = Math.min(4, list.length);
  await Promise.all(Array.from({ length: lanes }, (_, i) => lane(list.filter((_, k) => k % lanes === i))));
  async function lane(mine) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on("pageerror", (e) => console.log("PAGE ERROR", e.stack || String(e)));
    page.on("console", (m) => ["error", "warning"].includes(m.type()) && console.log("console:", m.text().slice(0, 600)));
    await page.addInitScript((q) => localStorage.setItem("pov-quality", q), quality);
    await page.goto(base + "/sunbound?debug=1");
    await page.waitForFunction(() => window.sun?.scene.times.length > 60);
    const made = page.waitForResponse((r) => r.url().endsWith("/api/create"));
    await page.click("#training");
    const { code, credential } = await (await made).json();
    const act = (o) => fetch(base + "/api/sunbound/act?room=" + code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify({ do: "test", ...o }) }).then((r) => r.json());
    await sleep(900);
    for (const name of mine) {
      const { m, stage, st, picks, done, at, yaw, pitch, props, run } = MOMENTS[name];
      await act({ mission: m, stage, picks, done });
      await page.waitForFunction(([m, s]) => window.sun.scene.view?.mission === m && window.sun.scene.view.stage === s, [m, stage]);
      await act({ at, yaw, pitch, props });
      await sleep(1500);
      for (const t of st) {
        // A long wait is cut short, except where Ren is being walked.
        const now = await page.evaluate(() => window.sun.scene.view.st);
        if (t - now > 0.5 && !run) await act({ st: t - 0.35 });
        await page.waitForFunction((t) => window.sun.scene.view.st >= t, t);
        await page.screenshot({ path: join(out, name + "-" + t.toFixed(1).padStart(4, "0") + ".jpg"), type: "jpeg", quality: 82 });
      }
      console.log(name, JSON.stringify(await page.evaluate(() => ({ stage: window.sun.scene.view?.stage, missed: window.sun.scene.missed }))));
    }
    await page.close();
  }
} finally {
  await browser?.close();
  server.kill();
}

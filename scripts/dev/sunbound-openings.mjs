// The three pictures that open each SUNBOUND mission, taken on this machine's GPU to be looked at
// by eye. Tests only (SPORTLE_TEST=1). Usage:
//   node scripts/dev/sunbound-openings.mjs <outDir> [mission,mission…] [quality]
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { REVEALS } from "../../src/shared/sunboundguide.ts";
import { lifeOf } from "../../src/client/sunboundlives.ts";
const [out = "openings", only = "", quality = "high"] = process.argv.slice(2),
  list = only ? only.split(",") : Object.keys(REVEALS);
await mkdir(out, { recursive: true });
const port = process.env.PORT || String(32800 + (process.pid % 900)),
  base = "http://127.0.0.1:" + port,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ["src/server/index.ts"], { env: { ...process.env, HOST: "127.0.0.1", PUBLIC_ORIGIN: "https://sand.example", PORT: port, DATA_DIR: await mkdtemp(join(tmpdir(), "sunbound-openings-")), SPORTLE_TEST: "1" }, stdio: "inherit" });
let browser;
try {
  for (let i = 0; i < 80 && !(await fetch(base + "/healthz").then((r) => r.ok, () => false)); i++) await sleep(100);
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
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
    for (const m of mine) {
      const r = REVEALS[m],
        shots = lifeOf(m).shots;
      await act({ mission: m, stage: r.stage, look: 0 });
      await page.waitForFunction((m) => window.sun.scene.view?.mission === m, m);
      await sleep(1300);
      for (const [i, s] of shots.entries()) {
        const from = i ? shots[i - 1].till : 0,
          to = Math.min(s.till, r.time);
        for (const [n, k] of (process.env.ALL ? [["a", 0.1], ["b", 0.75]] : [["", 0.6]])) {
          // The last one early: the world goes on by itself when it is over.
          const t = i === shots.length - 1 && !process.env.ALL ? from + 0.1 : from + (to - from) * k - 0.12;
          await act(r.over ? { st: t, look: t } : { look: t });
          await sleep(140);
          await page.evaluate((t) => ((window.sun.scene.showing.t = t), new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))), t);
          await page.screenshot({ path: join(out, m + "-" + (i + 1) + n + ".jpg"), type: "jpeg", quality: 82 });
        }
      }
      console.log(m, JSON.stringify(await page.evaluate(() => ({ stage: window.sun.scene.view?.stage, missed: window.sun.scene.missed }))));
    }
    await page.close();
  }
} finally {
  await browser?.close();
  server.kill();
}

// Screenshots of SUNBOUND on this machine's GPU, for looking at by eye. Tests only: it uses the
// server's test aid (SPORTLE_TEST=1) to jump to a stage. Usage:
//   node scripts/dev/sunbound-shots.mjs <outDir> [name,name…] [quality]
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const out = process.argv[2] || "shots",
  only = (process.argv[3] || "").split(",").filter(Boolean),
  quality = process.argv[4] || "high";
await mkdir(out, { recursive: true });
const port = process.env.PORT || String(31800 + (process.pid % 900)),
  base = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["src/server/index.ts"], { env: { ...process.env, HOST: "127.0.0.1", PUBLIC_ORIGIN: "https://sand.example", PORT: port, DATA_DIR: await mkdtemp(join(tmpdir(), "sunbound-shots-")), SPORTLE_TEST: "1" }, stdio: "inherit" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** name: [mission, stage, seconds to wait, extra test aids] */
const SHOTS = {
  menu: null, map: "map", comfort: "options",
  fall: ["ashes", "fall", 9], fall2: ["ashes", "fall", 2, { st: 20 }],
  wake: ["ashes", "wake", 5.5], blade: ["ashes", "blade", 1.5],
  cut: ["ashes", "cut", 1.2, { yaw: 0, pitch: 0 }], cutout: ["ashes", "cut", 1, { at: [0, -9], yaw: 0 }],
  supplies: ["ashes", "supplies", 2, { at: [6, -34], yaw: 0.6, pitch: 0.02 }], ship: ["ashes", "supplies", 2, { at: [26, -40], yaw: -2.6, pitch: 0.06 }],
  patrol: ["ashes", "patrol", 9], cross: ["ashes", "cross", 2, { at: [44, -135], yaw: 0, pitch: 0.08 }],
  statue: ["ashes", "cross", 2, { at: [-40, -262], yaw: -1.1, pitch: 0.14 }], temple: ["ashes", "cross", 2, { at: [30, -385], yaw: 0, pitch: 0.06 }],
  boss: ["ashes", "boss", 5], swallow1: ["ashes", "swallow", 9], swallow2: ["ashes", "swallow", 5, { st: 20 }], swallow3: ["ashes", "swallow", 7, { st: 20 }], swallow4: ["ashes", "swallow", 9, { st: 20 }],
  swallow0: ["ashes", "swallow", 3, { st: 9 }], mount: ["horizon", "mount", 3], run0: ["horizon", "run", 2], run: ["horizon", "run", 5], arrive: ["horizon", "arrive", 3],
  prepare: ["back", "prepare", 3], call: ["back", "call", 2], sprint: ["back", "sprint", 5], board: ["back", "board", 1.6],
  rocks: ["back", "rocks", 5], ravine: ["back", "ravine", 4], storm: ["back", "storm", 5], guns: ["back", "guns", 6], crest: ["back", "crest", 6], reveal: ["back", "arrive", 5],
  across: ["lessons", "across", 3], parry: ["lessons", "parry", 4], stones: ["master", "stones", 4], nahl: ["master", "nahl", 6], oath: ["master", "oath", 4],
  watch: ["shadow", "watch", 4], yard: ["shadow", "watch", 2, { at: [2368, -604], yaw: -1.1, pitch: 0.02 }], cells: ["shadow", "cells", 3, { at: [2362, -622], yaw: 1.4, pitch: 0 }], mark: ["shadow", "mark", 3], terrace: ["shadow", "mark", 2, { at: [2345, -622], yaw: 0, pitch: 0.05 }], ledger: ["shadow", "ledger", 3], out: ["shadow", "out", 4],
  slab: ["master", "stones", 2, { at: [-2048, 907], yaw: 0.35, props: { slab0: 1 } }], opened: ["shadow", "cells", 3, { at: [2362, -622], yaw: 1.4, pitch: 0, props: { cell0: 1, cell1: 1 } }],
  line: ["banners", "saddle", 13],
  saddle: ["banners", "saddle", 8], first: ["banners", "first", 5], second: ["banners", "second", 5], third: ["banners", "third", 5], marshal: ["banners", "marshal", 5], garrison: ["banners", "garrison", 4],
  ring: ["training", "ring", 3], karn: ["ashes", "cross", 2, { at: [700, -1100], yaw: 0.6, pitch: 0.04 }],
};
let browser;
try {
  for (let i = 0; i < 80 && !(await fetch(base + "/healthz").then((r) => r.ok, () => false)); i++) await sleep(100);
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
  const names = Object.keys(SHOTS).filter((n) => !only.length || only.includes(n));
  // A few pages at once, each with its own room, so the whole set takes under a minute.
  const lanes = Math.min(4, names.length);
  await Promise.all(Array.from({ length: lanes }, (_, i) => lane(names.filter((_, k) => k % lanes === i))));
  async function lane(list) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
    page.on("pageerror", (e) => console.log("PAGE ERROR", e.stack || String(e)));
    page.on("console", (m) => ["error", "warning"].includes(m.type()) && console.log("console:", m.text().slice(0, 900)));
    await page.addInitScript((q) => localStorage.setItem("pov-quality", q), quality);
    await page.goto(base + "/sunbound?debug=1");
    await page.waitForFunction(() => window.sun?.scene.times.length > 90);
    for (const n of list.filter((n) => !Array.isArray(SHOTS[n]))) {
      // Menu screens, with half a campaign behind them.
      if (n !== "menu") await page.evaluate(() => localStorage.setItem("sunbound-save", JSON.stringify({ v: 1, done: { ashes: { t: 431, d: 1 }, horizon: { t: 96, d: 0 }, back: { t: 260, d: 2 }, master: { t: 180, d: 0 }, shadow: { t: 240, d: 0 } }, at: null, echoes: [], picks: { oath: "return", water: "thalari" }, skills: ["riposte"] }))), await page.reload(), await page.waitForFunction(() => window.sun?.scene.times.length > 60);
      if (n === "map") await page.click("#start");
      if (n === "comfort") await page.click("#settings");
      await sleep(500);
      await page.screenshot({ path: join(out, n + ".png") });
      if (n !== "menu") await page.evaluate(() => localStorage.removeItem("sunbound-save")), await page.reload(), await page.waitForFunction(() => window.sun?.scene.times.length > 60);
    }
    list = list.filter((n) => Array.isArray(SHOTS[n]));
    if (!list.length) return;
    const made = page.waitForResponse((r) => r.url().endsWith("/api/create"));
    await page.click("#training");
    const { code, credential } = await (await made).json();
    const act = (o) => fetch(base + "/api/sunbound/act?room=" + code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify({ do: "test", ...o }) }).then((r) => r.json());
    await sleep(900);
    if (process.env.VIEW === "shoulder") await page.evaluate(() => (window.sun.scene.opt.third = true));
    for (const n of list) {
      const [mission, stage, wait, more] = SHOTS[n];
      await act({ mission, stage });
      if (more) await sleep(250), await act(more);
      await sleep(wait * 1000 + 500);
      await page.screenshot({ path: join(out, n + ".png") });
      console.log(n, JSON.stringify(await page.evaluate(() => { const s = window.sun.scene; return { stage: s.view?.stage, phase: s.view?.phase, puffs: s.puffs.length }; })));
    }
    await page.close();
  }
} finally {
  await browser?.close();
  server.kill();
}

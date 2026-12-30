// The second campaign, stopped at the moments that matter, to be looked at by eye. Tests only
// (SPORTLE_TEST=1). Usage:
//   node scripts/dev/sunbound-reenacted.mjs <outDir> [name,name…] [quality]   (BARE=1 for the picture alone, W and H for its size, VIEW=auto for the camera, CAMPAIGN=original)
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { height, standOf } from "../../src/shared/sunboundworld.ts";
import { MOMENTS as OLDER } from "./sunbound-reenacted-moments.mjs";
import { WAR_MOMENTS } from "./sunbound-war-moments.mjs";
const MOMENTS = { ...OLDER, ...WAR_MOMENTS };
const [out = "reenacted", only = "", quality = "high"] = process.argv.slice(2);
const list = only ? only.split(",") : Object.keys(MOMENTS);
await mkdir(out, { recursive: true });
const port = process.env.PORT || String(33100 + (process.pid % 900)),
  base = "http://127.0.0.1:" + port,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ["src/server/index.ts"], { env: { ...process.env, HOST: "127.0.0.1", PUBLIC_ORIGIN: "https://sand.example", PORT: port, DATA_DIR: await mkdtemp(join(tmpdir(), "sunbound-reenacted-")), SPORTLE_TEST: "1" }, stdio: ["ignore", "ignore", "inherit"] });
let browser;
try {
  for (let i = 0; i < 80 && !(await fetch(base + "/healthz").then((r) => r.ok, () => false)); i++) await sleep(100);
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--mute-audio", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
  const lanes = Math.min(4, list.length);
  await Promise.all(Array.from({ length: lanes }, (_, i) => lane(list.filter((_, k) => k % lanes === i))));
  async function lane(mine) {
    const page = await browser.newPage({ viewport: { width: Number(process.env.W) || 1280, height: Number(process.env.H) || 720 } });
    page.on("pageerror", (e) => console.log("PAGE ERROR", e.stack || String(e)));
    page.on("console", (m) => ["error", "warning"].includes(m.type()) && console.log("console:", m.text().slice(0, 900)));
    await page.addInitScript((q) => localStorage.setItem("pov-quality", q), quality);
    await page.goto(base + "/sunbound?debug=1");
    if (process.env.BARE) await page.evaluate(() => { const s = new CSSStyleSheet(); s.replaceSync("body > *:not(#view) { opacity: 0 !important }"); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; });
    await page.waitForFunction(() => window.sun?.scene.times.length > 40, null, { timeout: 12000 });
    const made = page.waitForResponse((r) => r.url().endsWith("/api/create"));
    await page.click("#training");
    const { code, credential } = await (await made).json();
    const act = (o) => fetch(base + "/api/sunbound/act?room=" + code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify({ do: "test", ...o }) }).then(async (r) => r.ok || console.log("act", r.status, await r.text()));
    await sleep(700);
    for (const name of mine) {
      const { m, stage, look, st = [], fly = [], x, z, y = 0.05, yaw, pitch, props, more, live, wait = live ? 0 : 1200, view = process.env.VIEW || "first", done = [], picks = {} } = MOMENTS[name],
        p = standOf(m) ?? { x: 0, z: 0, gy: x === undefined ? 0 : height(x, z) };
      await page.evaluate((m) => window.sun.scene.load(m), m);
      await act({ campaign: process.env.CAMPAIGN || "reenacted", mission: m, stage, picks, done, ...(look ? { look: 0 } : {}), ...(live ? { props, look: 0 } : {}) });
      await page.waitForFunction(([m, s]) => window.sun.scene.view?.mission === m && window.sun.scene.view.stage === s, [m, stage]);
      if (x !== undefined) await act({ at: [p.x + x, p.z + z, p.gy + y], yaw: yaw ?? 0, pitch: pitch ?? 0 });
      if (yaw !== undefined && x === undefined) await act({ yaw, pitch: pitch ?? 0 });
      await page.evaluate((w) => { window.sun.scene.opt.view = w; }, view);
      await act({ hp: 100, ...(props ? { props } : {}), ...more });
      await sleep(wait);
      const shot = (t) => page.screenshot({ path: join(out, name + "-" + t.toFixed(1).padStart(4, "0") + ".jpg"), type: "jpeg", quality: 84 });
      for (const t of look ?? []) {
        await act({ look: Math.max(0, t - 0.5) });
        await page.waitForFunction((t) => window.sun.scene.showing.t >= t, t, { polling: 16, timeout: 4000 }).catch(() => console.log(name, "picture over before", t));
        await shot(t);
      }
      for (const t of fly) {
        await act({ props: { fly: t - 0.4 } });
        await page.waitForFunction(([t, s]) => window.sun.scene.view.props.fly >= t || window.sun.scene.view.stage !== s, [t, stage], { polling: 16, timeout: 6000 }).catch(() => console.log(name, "never flew to", t));
        await shot(t);
      }
      // Real seconds from here, nothing skipped: `still` is how long Ren stands and watches.
      const from = Date.now();
      for (const t of MOMENTS[name].still ?? []) {
        await sleep(Math.max(0, from + t * 1000 - Date.now()));
        await shot(t);
      }
      for (const t of st) {
        const now = await page.evaluate(() => window.sun.scene.view.st);
        if (t - now > 0.5) await act({ st: t - 0.4 });
        await page.waitForFunction((t) => window.sun.scene.view.st >= t, t, { polling: 16, timeout: 9000 }).catch(() => console.log(name, "never got to", t));
        await shot(t);
      }
      console.log(name, JSON.stringify(await page.evaluate(() => ({ stage: window.sun.scene.view?.stage, fps: Math.round(window.sun.scene.fps), missed: window.sun.scene.missed }))));
    }
    await page.close();
  }
} finally {
  await browser?.close();
  server.kill();
}

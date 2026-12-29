// How sharp is the picture on a dense display, and what does it cost? The same places at the glass's
// own pixels, cut out of the middle without any scaling, with the card's time for each. Tests only.
//   node scripts/dev/sunbound-sharp.mjs <outDir> [place,…]
//   SHARES=1,0.76 the world's share of its size (Auto would choose it); ROOT= another built copy; TAG= its name; TURN=1 while turning; LOOK=high
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const PLACES = { ring: ["", "training", "ring"], beach: ["reenacted", "r_shore", "beach"], wall: ["reenacted", "r_shore", "wall"], screen: ["reenacted", "r_drop", "screen"], tower: ["reenacted", "r_shore", "spirepush"], garden: ["", "garden", "names"], temple: ["", "ashes", "cross"] };
const [out = "sharp", only = "ring,beach,wall,tower"] = process.argv.slice(2), root = process.env.ROOT || process.cwd(), tag = process.env.TAG || "new", shares = (process.env.SHARES || "1,0.76").split(",").map(Number), port = 33950 + (process.pid % 900);
await mkdir(out, { recursive: true });
const server = spawn(process.execPath, ["src/server/index.ts"], { cwd: root, env: { ...process.env, HOST: "127.0.0.1", PORT: String(port), PUBLIC_ORIGIN: "https://sand.example", DATA_DIR: await mkdtemp(join(tmpdir(), "sunbound-sharp-")), SPORTLE_TEST: "1" }, stdio: "ignore" }), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let browser;
try {
  for (let i = 0; i < 60 && !(await fetch(`http://127.0.0.1:${port}/healthz`).catch(() => null))?.ok; i++) await sleep(100);
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])] });
  const p = await browser.newPage({ viewport: { width: 1512, height: 850 }, deviceScaleFactor: 2 });
  p.on("pageerror", (e) => { console.log("PAGE ERROR", e.stack || String(e)); process.exitCode = 1; void browser.close(); });
  await p.goto(`http://127.0.0.1:${port}/sunbound?debug=1`);
  await p.waitForFunction(() => window.sun?.scene.t > 0.5, null, { timeout: 15000 });
  await p.evaluate((q) => window.sun.scene.setQuality(q), process.env.LOOK || "high");
  const made = p.waitForResponse((r) => r.url().endsWith("/api/create"));
  await p.click("#training");
  const { code, credential } = await (await made).json();
  const act = (o) => fetch(`http://127.0.0.1:${port}/api/sunbound/act?room=${code}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify({ do: "test", ...o }) });
  await p.waitForFunction(() => window.sun.scene.view?.stage === "ring");
  for (const name of only.split(",")) {
    const [campaign, mission, stage] = PLACES[name];
    await p.evaluate((m) => window.sun.scene.load?.(m), mission);
    await act({ ...(campaign ? { campaign } : {}), mission, stage });
    await p.waitForFunction((s) => window.sun.scene.view?.stage === s, stage);
    await sleep(3000);
    for (const share of shares) {
      await act({ hp: 100 });
      const r = await p.evaluate(async ([share, turn]) => {
        const s = window.sun.scene, f = s.frame.bind(s), ms = [];
        const size = s.size.bind(s);
        s.size = (gap) => { size(gap); const w = s.whole ?? [s.w, s.h]; s.drawnAt = [Math.round((w[0] * share) / 8) * 8, Math.round((w[1] * share) / 8) * 8]; };
        let pic = null, at = performance.now(), t0 = at, seen = null;
        await new Promise((done) => {
          s.frame = (now) => {
            const t = performance.now(); if (turn) s.turn(0.7 * Math.min(0.05, (t - at) / 1000) * (Math.floor((t - t0) / 1500) % 2 ? -1 : 1), 0); at = t;
            f(now);
            if (s.gfx.timer.last !== seen && s.gfx.timer.last !== null) ms.push((seen = s.gfx.timer.last));
            if (t - t0 > 3200) {
              const c = document.createElement("canvas"); c.width = s.canvas.clientWidth * devicePixelRatio; c.height = s.canvas.clientHeight * devicePixelRatio;
              const g = c.getContext("2d"); g.imageSmoothingQuality = "low"; g.drawImage(s.canvas, 0, 0, c.width, c.height);
              const k = document.createElement("canvas"); k.width = 960; k.height = 720; k.getContext("2d").drawImage(c, -(c.width - 960) * 0.5, -(c.height - 720) * 0.55);
              pic = k.toDataURL("image/jpeg", 0.95); s.frame = f; s.size = size; done();
            }
          };
        });
        ms.sort((a, b) => a - b);
        return { pic, ms: ms[ms.length >> 1], p95: ms[Math.floor(ms.length * 0.95)], drawn: s.drawnAt.join("x"), glass: s.canvas.width + "x" + s.canvas.height };
      }, [share, !!process.env.TURN]);
      await writeFile(join(out, `${name}-${tag}-${share}.jpg`), Buffer.from(r.pic.split(",")[1], "base64"));
      console.log(`${tag} ${name.padEnd(7)} share ${share}  world ${r.drawn} on ${r.glass}  card ${r.ms?.toFixed(1)} ms, 95th ${r.p95?.toFixed(1)}`);
    }
  }
} finally { await browser?.close(); server.kill(); }

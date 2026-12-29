// How a body moves when it is seen from outside: strips of pictures taken a few hundredths of a
// second apart while keys are pressed. Tests only (SPORTLE_TEST=1).
//   node scripts/dev/sunbound-third.mjs <outDir> [move,move…] [view]     (ROOT=another checkout, GAP=ms between pictures, FAR=1 the whole picture)
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
// Keys as [ms, key, down?]; `view` for one move alone, `at` where from.
export const MOVES = {
  walk: { keys: [[0, "KeyW", 1]], wait: 900 }, run: { keys: [[0, "ShiftLeft", 1], [0, "KeyW", 1]], wait: 1100 },
  left: { keys: [[0, "KeyA", 1]], wait: 900 }, back: { keys: [[0, "KeyS", 1]], wait: 900 }, turn: { keys: [[0, "KeyW", 1], [700, "KeyW", 0], [700, "KeyD", 1]], wait: 650 },
  cut: { keys: [[60, "KeyJ", 1], [110, "KeyJ", 0], [560, "KeyL", 1], [610, "KeyL", 0]], wait: 0, gap: 60, n: 20 }, down: { keys: [[60, "KeyK", 1], [110, "KeyK", 0]], wait: 0, gap: 45, n: 16 }, thrust: { keys: [[60, "KeyC", 1], [110, "KeyC", 0]], wait: 0, gap: 45, n: 16 },
  combo: { keys: [[0, "KeyW", 1], [300, "KeyJ", 1], [350, "KeyJ", 0], [800, "KeyL", 1], [850, "KeyL", 0], [1300, "KeyK", 1], [1350, "KeyK", 0]], wait: 200, gap: 75, n: 20 },
  guard: { keys: [[0, "KeyZ", 1]], wait: 500, n: 4 }, roll: { keys: [[0, "KeyW", 1], [350, "Space", 1], [400, "Space", 0]], wait: 330, gap: 55, n: 16 }, side: { keys: [[0, "KeyA", 1], [350, "Space", 1], [400, "Space", 0]], wait: 330, gap: 45, n: 12 },
  stop: { keys: [[0, "ShiftLeft", 1], [0, "KeyW", 1], [900, "KeyW", 0], [900, "ShiftLeft", 0]], wait: 800, gap: 70 }, idle: { keys: [], wait: 300, gap: 500, n: 6 },
  sheathe: { keys: [[0, "KeyX", 1], [60, "KeyX", 0]], wait: 0, gap: 160, n: 16 }, aim: { keys: [[0, "Digit2", 1], [60, "Digit2", 0], [900, "KeyZ", 1]], wait: 500, gap: 90, n: 12 },
};
if (process.argv[1]?.endsWith("sunbound-third.mjs")) {
  const [out = "third", only = "", view = "auto"] = process.argv.slice(2), list = only ? only.split(",") : Object.keys(MOVES);
  await mkdir(out, { recursive: true });
  const port = String(33100 + (process.pid % 900)), base = "http://127.0.0.1:" + port, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const server = spawn(process.execPath, ["src/server/index.ts"], { cwd: process.env.ROOT || ".", env: { ...process.env, HOST: "127.0.0.1", PUBLIC_ORIGIN: "https://sand.example", PORT: port, DATA_DIR: await mkdtemp(join(tmpdir(), "sunbound-third-")), SPORTLE_TEST: "1" }, stdio: ["ignore", "ignore", "inherit"] });
  let browser;
  try {
    for (let i = 0; i < 80 && !(await fetch(base + "/healthz").then((r) => r.ok, () => false)); i++) await sleep(100);
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
    const lanes = Math.min(3, list.length);
    await Promise.all(Array.from({ length: lanes }, async (_, i) => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      page.on("pageerror", (e) => console.log("PAGE ERROR", e.stack || String(e)));
      await page.addInitScript(() => localStorage.setItem("pov-quality", "high"));
      await page.goto(base + "/sunbound?debug=1");
      await page.waitForFunction(() => window.sun?.scene.times.length > 40, null, { timeout: 12000 });
      const made = page.waitForResponse((r) => r.url().endsWith("/api/create"));
      await page.click("#training");
      const { code, credential } = await (await made).json();
      const act = (o) => fetch(base + "/api/sunbound/act?room=" + code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify({ do: "test", ...o }) }).then(async (r) => r.ok || console.log("act", r.status, await r.text()));
      await page.waitForFunction(() => window.sun.scene.view?.stage === "ring");
      await sleep(600);
      const home = await page.evaluate(() => ({ x: window.sun.scene.view.x, y: window.sun.scene.view.y, z: window.sun.scene.view.z }));
      for (const name of list.filter((_, k) => k % lanes === i)) {
        const m = MOVES[name];
        await act({ at: [home.x, home.z, home.y], yaw: m.yaw ?? 0, pitch: -0.08, hp: 100 });
        await page.evaluate((w) => { window.sun.scene.opt.view = w; }, m.view ?? view);
        await sleep(900);
        const url = await page.evaluate(async ([m, gap, far]) => {
          const s = window.sun.scene, n = m.n ?? 12, cols = 4, W = far ? 640 : 480, H = far ? 360 : 400, c = document.createElement("canvas"), g = c.getContext("2d"), view = document.getElementById("view");
          c.width = W * cols; c.height = H * Math.ceil(n / cols);
          const keys = m.keys.map((k) => [...k]), down = new Set(), key = (d, code) => dispatchEvent(new KeyboardEvent(d ? "keydown" : "keyup", { code, key: code, bubbles: true }));
          const from = performance.now(), frame = s.frame.bind(s);
          let i = 0;
          await new Promise((done) => {
            s.frame = (now) => {
              const t = performance.now() - from;
              while (keys.length && keys[0][0] <= t) { const [, code, d] = keys.shift(); key(d, code); d ? down.add(code) : down.delete(code); }
              frame(now);
              if (i < n && t >= m.wait + i * gap) {
                // The middle of the picture, where the body is; or all of it.
                const w = view.width, h = view.height, ch = far ? h : h * 0.86, cw = far ? w : (ch * W) / H;
                g.drawImage(view, (w - cw) / 2, (h - ch) / 2 + (far ? 0 : h * 0.07), cw, ch, (i % cols) * W, Math.floor(i / cols) * H, W, H);
                g.fillStyle = "#fff"; g.font = "16px sans-serif"; g.fillText(Math.round(t) + " ms" + (s.view.sw ? " cut " + s.view.sw.f.toFixed(2) : s.view.dodge ? " " + s.view.dodge.k + " " + s.view.dodge.f.toFixed(2) : ""), (i % cols) * W + 8, Math.floor(i / cols) * H + 20);
                if (++i === n) done();
              }
            };
          });
          s.frame = frame;
          for (const k of down) key(0, k);
          return c.toDataURL("image/jpeg", 0.86);
        }, [m, Number(process.env.GAP) || (m.gap ?? 80), !!process.env.FAR]);
        await writeFile(join(out, name + ".jpg"), Buffer.from(url.split(",")[1], "base64"));
      }
      console.log(JSON.stringify(await page.evaluate(() => ({ fps: Math.round(window.sun.scene.fps), missed: window.sun.scene.missed }))));
      await page.close();
    }));
  } finally {
    await browser?.close();
    server.kill();
  }
}

// Sportle Kart's look: the same moments of the same bot races drawn by any checkout, so an old copy
// and this one can be put side by side, and timed. No phones: the racers are bots run right here.
//   node scripts/dev/kart-look.mjs shots <checkout> <out dir>   one PNG per track and camera
//   node scripts/dev/kart-look.mjs time  <checkout>             ms per frame, waiting for the card
//   (LOOK=medium … for another quality, ONLY=court,neon for some of the tracks)
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { addRacer, kartInput, newKart, startKart, stepKart, kartView } from "../../src/server/kart.ts";
import { TRACKS } from "../../src/shared/kart.ts";
import { DEFAULT_GEAR } from "../../src/shared/types.ts";

const [what = "shots", root = ".", out = "kart-look"] = process.argv.slice(2),
  look = process.env.LOOK || "high",
  only = process.env.ONLY?.split(","),
  tracks = TRACKS.map((t) => t.id).filter((id) => !only || only.includes(id)),
  port = 32000 + (process.pid % 900);
/** A bot race stopped `secs` after GO. */
function race(id, secs) {
  const k = newKart("race", id, "pro", true, 3);
  k.seed = 11;
  let now = 7_000_000;
  // A race needs one phone to begin; a bot then drives for it.
  const me = addRacer(k, "p", "Player", "classic", { ...DEFAULT_GEAR }, "classic", 0);
  kartInput(k, me, { seq: 1, t: now, pitch: 0, roll: 0, yaw: 0, strength: 0, direction: 0, swing: false, sensors: true, calibrated: true, mx: 0, mz: 0 }, now);
  me.ready = true;
  startKart(k, now);
  me.bot = "pro";
  for (let i = 0; i < 120 * 90 && !(k.phase === "race" && k.clock >= secs) && !(secs < 0 && k.phase === "countdown" && i > 60); i++) stepKart(k, 1 / 120, (now += 1000 / 120));
  const v = JSON.parse(JSON.stringify(kartView(k)));
  const mid = [...v.racers].sort((a, b) => a.place - b.place);
  return { v, ids: [mid[4], mid[6], mid[2], mid[7]].map((r) => r.id) };
}
const server = spawn(process.execPath, ["src/server/index.ts"], { cwd: resolve(root), env: { ...process.env, HOST: "127.0.0.1", PORT: String(port), DATA_DIR: mkdtempSync(join(tmpdir(), "kart-look-")) }, stdio: "ignore" });
const browser = await chromium.launch({ args: ["--mute-audio", "--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])] });
try {
  for (let i = 0; i < 100 && !(await fetch(`http://127.0.0.1:${port}/healthz`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 100));
  const open = async (quality) => {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
    p.on("pageerror", (e) => console.log("PAGE ERROR", String(e)));
    p.on("console", (m) => m.type() === "error" && !/Failed to load/.test(m.text()) && console.log("CONSOLE", m.text()));
    await p.addInitScript((q) => localStorage.setItem("pov-quality", q), quality);
    await p.goto(`http://127.0.0.1:${port}/kart#test`);
    await p.waitForFunction(() => window.__kartScene);
    // From here on frames are drawn by hand, on a clock of our own.
    await p.evaluate(() => {
      const s = window.__kartScene;
      cancelAnimationFrame(s.raf);
      window.requestAnimationFrame = () => 0;
      window.clockNow = 50000;
      performance.now = () => window.clockNow;
      for (const e of document.body.querySelectorAll("*")) if (e !== s.canvas && !e.contains(s.canvas)) e.style.visibility = "hidden";
      s.canvas.style.cssText += ";position:fixed;inset:0;width:100vw;height:100vh;z-index:99";
      window.show = (k, local, mode, frames) => {
        s.viewMode2 = mode;
        s.local = local;
        s.shared = !local.length;
        s.snaps = [];
        s.clock.snaps = [];
        s.cams.clear();
        s.corr.clear();
        s.corrSnap = null;
        s.update(k);
        for (let i = 0; i < frames; i++) (window.clockNow += 1000 / 60), s.render();
      };
    });
    return p;
  };
  if (what === "shots") {
    mkdirSync(out, { recursive: true });
    const p = await open(look);
    for (const id of tracks) {
      const grid = race(id, -1),
        run = race(id, 17);
      run.v.racers.find((r) => r.id === run.ids[0]).boost = 0.8;
      for (const [name, r, mode, n] of [["grid", grid, "chase", 1], ["race", run, "chase", 1], ["side", run, "broadcast", 1], ["lobby", run, "chase", 0]]) {
        await p.evaluate(([k, l, m]) => window.show(k, l, m, 70), [r.v, n ? r.ids.slice(0, n) : [], n ? mode : "broadcast"]);
        // Drawn again inside the same task, so the picture is still there to be read.
        const url = await p.evaluate(() => (window.__kartScene.render(), window.__kartScene.canvas.toDataURL("image/jpeg", 0.92)));
        (await import("node:fs")).writeFileSync(join(out, `${id}-${name}.jpg`), Buffer.from(url.split(",")[1], "base64"));
      }
    }
  } else {
    console.log(`${resolve(root).split("/").pop()}   median ms to draw a frame, 1280×720 page at 1.5×: one view, four views`);
    const rows = {};
    for (const q of process.env.LOOK ? [look] : ["high", "medium", "low"]) {
      const p = await open(q);
      for (const id of tracks) {
        const run = race(id, 17);
        for (const n of [1, 4]) {
          const ms = await p.evaluate(([k, l]) => {
            window.show(k, l, "chase", 20);
            const s = window.__kartScene, g = s.gl, gl = g.gl, px = new Uint8Array(4), a = [];
            // Only the drawing: the page’s own work (building the drivers) is the same either way.
            let args;
            const own = g.frame;
            g.frame = (...x) => ((args = x), own.apply(g, x));
            s.render();
            g.frame = own;
            const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), at = () => new Event("x").timeStamp;
            wait();
            for (let i = 0; i < 24; i++) {
              const t = at();
              for (let j = 0; j < 4; j++) g.frame(...args);
              wait();
              a.push((at() - t) / 4);
            }
            return a.sort((x, y) => x - y)[12];
          }, [run.v, run.ids.slice(0, n)]);
          (rows[id] ??= []).push(`${q} ${n}: ${ms.toFixed(2)}`);
        }
      }
      await p.close();
    }
    for (const [id, r] of Object.entries(rows)) console.log(id.padEnd(9), r.join("   "));
  }
} finally {
  await browser.close();
  server.kill();
}

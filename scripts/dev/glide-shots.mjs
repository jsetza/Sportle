// Developer screenshots of Sportle Sky Glide: each course from fixed spots on its racing line
// (open sky, cave interior, cave exit, water/waterfall, snow) and one split-screen view.
// A real server and the real TV page; a made-up race snapshot places one glider per view at a
// given fraction of the lap (no phones, nothing flies: the camera just settles behind it).
// Run: node scripts/dev/glide-shots.mjs <out-dir> [prefix] [course,...]
// Example: node scripts/dev/glide-shots.mjs docs/screenshots/glide after
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { course, pointAt } from "../../src/shared/glide.ts";

export const SHOTS = {
  islands: { open: 0.12, cave: 0.365, exit: 0.418, water: 0.62, snow: 0.27 },
  caverns: { open: 0.92, cave: 0.175, exit: 0.35, water: 0.225, snow: 0.04 },
  canyon: { open: 0.1, cave: 0.6, exit: 0.66, water: 0.42, snow: 0.5 },
  lantern: { open: 0.3, cave: 0.665, exit: 0.715, water: 0.76, snow: 0.58 },
  temple: { open: 0.08, cave: 0.69, exit: 0.745, water: 0.5, snow: 0.6 },
};
const out = process.argv[2] || "docs/screenshots/glide";
const prefix = process.argv[3] || "shot";
const only = process.argv[4] ? process.argv[4].split(",") : Object.keys(SHOTS);
const W = +(process.env.W || 1280),
  H = +(process.env.H || 720);
fs.mkdirSync(out, { recursive: true });
const PORT = 31601;
const child = spawn(process.execPath, ["src/server/index.ts"], { env: { ...process.env, HOST: "127.0.0.1", PORT: String(PORT) }, stdio: ["ignore", "pipe", "pipe"] });
await new Promise((ok) => child.stdout.once("data", ok));
const browser = await chromium.launch({ headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const flyer = (id, c, f, color) => {
  const s = f * c.line.L;
  const p = pointAt(c.line, s);
  return { id, name: id.toUpperCase(), bot: null, kb: false, display: "host", outfit: "classic", gear: { paddle: 0, shoes: 0, eyes: 0 }, color, connected: true, ready: true, waiting: false, auto: false, x: p.x, y: p.y, z: p.z, h: Math.atan2(p.tz, p.tx), p: Math.asin(Math.max(-1, Math.min(1, p.ty))) * 0.6, b: 0, v: 26, bankIn: 0, pitchIn: 0, boosts: 2, boostT: 0, brake: false, roll: 0, tumble: 0, respawn: 0, lift: 0, lap: 1, cps: 0, missed: false, wrong: false, u: s, s, place: 1, streak: 0, bestStreak: 0, rings: 0, finished: 0, best: 0, laps: [], crashes: 0 };
};
try {
  const page = await (await browser.newContext({ viewport: { width: W, height: H }, bypassCSP: true })).newPage();
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  page.on("console", (m) => (m.type() === "error" || m.type() === "warning") && console.log("console", m.type(), m.text().slice(0, 400)));
  await page.goto(`http://127.0.0.1:${PORT}/glide${process.env.Q ? "?quality=" + process.env.Q : ""}#test`);
  await page.waitForFunction(() => window.__glideScene);
  await page.addStyleTag({ content: "#panel,.paneltab,.topbar,.message,#ghud,#gmap,#gboard,#gcount,.nametag{display:none!important}" });
  const shoot = async (id, flyers, file) => {
    const c = course(id);
    const g = { game: "glide", mode: "race", course: id, laps: 2, bots: 0, level: "club", phase: "race", clock: 20, paused: false, message: "", event: 1, callouts: [], shared: false, flyers, seed: 1, left: 0 };
    await page.evaluate(
      async ({ g, ids }) => {
        const s = window.__glideScene;
        s.local = ids;
        s.shared = false;
        s.cams?.clear?.();
        const t0 = performance.now();
        while (performance.now() - t0 < 900 || !s.ready) {
          s.update({ ...g, flyers: g.flyers.map((f) => ({ ...f })) }, Date.now());
          await new Promise((r) => setTimeout(r, 33));
          if (performance.now() - t0 > 120000) break;
        }
        // Let the camera spring settle.
        for (let k = 0; k < 40; k++) {
          s.update({ ...g, flyers: g.flyers.map((f) => ({ ...f })) }, Date.now());
          await new Promise((r) => setTimeout(r, 33));
        }
      },
      { g, ids: flyers.map((f) => f.id) },
    );
    await page.screenshot({ path: file });
    console.log("saved", file);
    void c;
  };
  for (const id of only) {
    const c = course(id);
    for (const [name, f] of Object.entries(SHOTS[id])) await shoot(id, [flyer("me", c, f, 0)], `${out}/${prefix}-${id}-${name}.png`);
  }
  if (only.includes("islands")) {
    const c = course("islands");
    await shoot("islands", [flyer("ana", c, 0.36, 0), flyer("ben", c, 0.6, 2)], `${out}/${prefix}-islands-split.png`);
  }
} finally {
  await browser.close();
  child.kill();
}

// Developer check that shared-renderer changes leave the other games untouched: screenshots of
// each game's TV page with the page clock frozen (Playwright clock), so two runs of the same
// code give byte-identical PNGs. Run before and after a change and compare the files.
// Run: node scripts/dev/other-games-shots.mjs <out-dir>
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs";
import crypto from "node:crypto";

const out = process.argv[2] || "/tmp/other-games";
fs.mkdirSync(out, { recursive: true });
const PORT = 31602;
const child = spawn(process.execPath, ["src/server/index.ts"], { env: { ...process.env, HOST: "127.0.0.1", PORT: String(PORT) }, stdio: ["ignore", "pipe", "pipe"] });
await new Promise((ok) => child.stdout.once("data", ok));
const browser = await chromium.launch({ headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const pages = ["/", "/bowling", "/kart", "/boxing", "/golf", "/derby", "/poker", "/?game=1"];
try {
  for (const p of pages) {
    const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
    const page = await ctx.newPage();
    await page.clock.install({ time: new Date("2026-01-01T12:00:00Z") });
    await page.addInitScript(() => {
      let s = 42;
      Math.random = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
      // A fixed quality (Auto would react to this machine's frame times).
      try {
        localStorage.setItem("pov-quality", "high");
      } catch {}
    });
    await page.goto(`http://127.0.0.1:${PORT}${p}`, { waitUntil: "load" });
    await page.clock.runFor(1500);
    await page.waitForTimeout(300);
    await page.clock.runFor(500);
    const name = p.replace(/[^a-z]/g, "") || "hub";
    const file = `${out}/${name}${p.includes("game") ? "-q" : ""}.png`;
    // The 3D view only (DOM overlays carry live clocks and CSS animations).
    const canvas = page.locator("canvas").first();
    await (await canvas.count() ? canvas : page).screenshot({ path: file, animations: "disabled" });
    const h = crypto.createHash("sha1").update(fs.readFileSync(file)).digest("hex").slice(0, 12);
    console.log(file, h);
    await ctx.close();
  }
} finally {
  await browser.close();
  child.kill();
}

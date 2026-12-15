// Screenshots for docs/screenshots/slice: every lab mid-round, the side-by-side and shared
// multiplayer arenas, and the results screen. Slicers here are scripted HTTP clients sending
// synthetic cursor paths (no phones): good for pictures, not a device test.
// Run: node scripts/dev/slice-shots.mjs
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const port = "31643",
  base = "http://127.0.0.1:" + port,
  folder = "docs/screenshots/slice";
const server = spawn(process.execPath, ["src/server/index.ts"], {
  env: { ...process.env, HOST: "127.0.0.1", PORT: port, DATA_DIR: await mkdtemp(join(tmpdir(), "slice-shots-")), SPORTLE_TEST: "1" },
  stdio: "inherit",
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 100; i++) {
  if (await fetch(base + "/healthz").then((r) => r.ok, () => false)) break;
  await sleep(100);
}
await mkdir(folder, { recursive: true });
const call = async (room, cred, action, data) =>
  (
    await fetch(base + "/api/" + action + "?room=" + room, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(cred ? { Authorization: "Bearer " + cred } : {}) },
      body: JSON.stringify(data),
    })
  ).json();
/** A scripted slicer: sweeps across the arena at changing heights. */
function bot(room, cred, phase) {
  let seq = 0,
    k = 0,
    on = true;
  (async () => {
    while (on) {
      const pts = [];
      const t0 = Date.now();
      const y = [-0.5, -0.1, 0.25, 0.55][(k + phase) % 4];
      for (let i = 0; i < 8; i++) {
        const u = i / 7;
        pts.push({ t: t0 + i * 18, x: (k % 2 ? 1 - 2 * u : -1 + 2 * u) * 0.95, y: y + Math.sin(u * 3 + phase) * 0.15, w: 0.8 });
      }
      await sleep(150);
      await call(room, cred, "slice/input", { seq: ++seq, points: pts, ready: true, calibrated: true, source: "touch", hand: "right" }).catch(() => {});
      await sleep(120 + phase * 30);
      k++;
    }
  })();
  return () => (on = false);
}
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
async function round(env, layout, names, shotName, waitMs = 5200) {
  await page.goto(base + "/slice?duration=20");
  await page.locator("#create").waitFor();
  await page.selectOption("#env", env);
  await page.selectOption("#layout", layout);
  const created = page.waitForResponse((r) => r.url().includes("/api/create"));
  await page.click("#create");
  const { code } = await (await created).json();
  const stops = [];
  for (const [i, name] of names.entries()) {
    const j = await call(code, null, "join", { name, hand: i % 2 ? "left" : "right" });
    stops.push(bot(code, j.credential, i));
  }
  await sleep(800);
  await page.click("#start");
  await sleep(waitMs);
  await page.screenshot({ path: folder + "/" + shotName + ".png" });
  return { code, stops };
}
for (const env of ["sunpeak", "greenhouse", "lunar", "caverns"]) {
  const { stops } = await round(env, "shared", ["Ana"], "lab-" + env);
  stops.forEach((s) => s());
}
{
  const { stops } = await round("greenhouse", "split", ["Ana", "Ben"], "split-two");
  stops.forEach((s) => s());
}
{
  const { stops } = await round("sunpeak", "split", ["Ana", "Ben", "Cy", "Di"], "split-four");
  stops.forEach((s) => s());
}
{
  const { stops } = await round("lunar", "shared", ["Ana", "Ben", "Cy"], "shared-three", 4000);
  // Let the 20 s round finish for the results screen.
  await page.locator("#results:not([hidden])").waitFor({ timeout: 40000 });
  await sleep(600);
  await page.screenshot({ path: folder + "/results.png" });
  stops.forEach((s) => s());
}
await browser.close();
server.kill();
console.log("Saved screenshots in " + folder);

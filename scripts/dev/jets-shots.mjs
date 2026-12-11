/**
 * Sky Aces screenshots of each map at two times of day (the start screen's flying preview, with
 * the panel hidden). Real browser, software WebGL. Usage: node scripts/dev/jets-shots.mjs [dir]
 * The dogfight, split screen, phone and results shots come from SHOTS=<dir> node scripts/jets-smoke.mjs.
 */
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs";

const OUT = process.argv[2] || "docs/screenshots/jets";
fs.mkdirSync(OUT, { recursive: true });
const PORT = 31595;
const child = spawn(process.execPath, ["src/server/index.ts"], { env: { ...process.env, HOST: "127.0.0.1", PORT: String(PORT) }, stdio: ["ignore", "pipe", "pipe"] });
await new Promise((ok) => child.stdout.once("data", ok));
const browser = await chromium.launch({ headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const SHOTS = [
  ["archipelago", "sunset"],
  ["archipelago", "noon"],
  ["canyon", "dawn"],
  ["canyon", "noon"],
  ["fjords", "noon"],
  ["fjords", "night"],
];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(`http://127.0.0.1:${PORT}/jets?quality=high#test`, { waitUntil: "domcontentloaded" });
  await page.locator("#goSingle").click();
  for (const [map, time] of SHOTS) {
    await page.locator(`label[for=jp-${map}]`).click();
    await page.locator(`label[for=jt-${time}]`).click();
    await page.evaluate(() => {
      for (const id of ["panel", "panelToggle", "message"]) document.getElementById(id).style.visibility = "hidden";
      document.querySelector(".topbar").style.visibility = "hidden";
    });
    await page.waitForTimeout(4000);
    await page.screenshot({ path: `${OUT}/map-${map}-${time}.png` });
    await page.evaluate(() => {
      for (const id of ["panel", "panelToggle", "message"]) document.getElementById(id).style.visibility = "";
      document.querySelector(".topbar").style.visibility = "";
    });
    console.log("saved", map, time);
  }
} finally {
  await browser.close();
  child.kill();
}

/**
 * Screenshots for docs/screenshots/bomber/: the campaign map, one mission per chapter, the
 * bombsight, and the pilot, gunner and navigator phones (SYNTHETIC sensors). The server's
 * scripted planner (SPORTLE_TEST=1) flies so the views show real missions in progress.
 * Usage: node scripts/dev/bomber-shots.mjs [outDir]
 */
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { joinGunner, joinPilot } from "../bomber-phone.mjs";

const OUT = process.argv[2] || "docs/screenshots/bomber";
fs.mkdirSync(OUT, { recursive: true });
const PORT = 31634;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "bomber-shots-"));
const child = spawn(process.execPath, ["src/server/index.ts"], { env: { ...process.env, HOST: "127.0.0.1", PORT: String(PORT), SPORTLE_TEST: "1", DATA_DIR: DATA }, stdio: ["ignore", "pipe", "inherit"] });
const BASE = `http://127.0.0.1:${PORT}`;
const ORDER = ["first-flight", "supply-line", "balloons", "carrier-strike", "island-airfield", "typhoon-convoy", "long-run", "bouncing-bomb", "bridge", "arctic-convoy", "radar-shield", "iron-fortress"];
let browser;
try {
  await new Promise((ok) => child.stdout.once("data", ok));
  browser = await chromium.launch({ headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const tv = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await tv.goto(BASE + "/bomber#test");
  // Some progress so the map shows stars and open missions.
  await tv.evaluate((ids) => localStorage.setItem("sportle-bomber-progress", JSON.stringify({ stars: Object.fromEntries(ids.map((id, i) => [id, i < 7 ? 1 + (i % 3) : i < 11 ? 1 : 0])), best: {}, medals: ["canvas", "pin"] })), ORDER);
  await tv.reload();
  await tv.locator("#create").click();
  await tv.locator("#campaign").waitFor({ state: "visible" });
  const room = (await tv.locator("#roomcode").textContent()).trim();
  const api = (p, body = {}) => tv.evaluate(async ({ p, body }) => { const c = JSON.parse(sessionStorage.getItem("bomber-host")); const r = await fetch(`/api/${p}?room=${c.room}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + c.credential }, body: JSON.stringify(body) }); return r.json(); }, { p, body });
  const state = () => tv.evaluate(() => window.__bomber?.state);
  await tv.waitForTimeout(2500);
  await tv.screenshot({ path: OUT + "/campaign-map.png" });
  // Crew phones for the first mission.
  const pctx = await browser.newContext({ viewport: { width: 844, height: 390 } });
  const gctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const nctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const pilot = await pctx.newPage(),
    gun = await gctx.newPage(),
    nav = await nctx.newPage();
  await joinPilot(pilot, BASE, room, "Ana");
  await joinGunner(gun, BASE, room, "Ben");
  await nav.goto(`${BASE}/bomber/phone?room=${room}#test`);
  await nav.locator("#nickname").fill("Cleo");
  await nav.locator("#seat").selectOption("nav");
  await nav.locator("#connect").click();
  await nav.locator("#fly").waitFor({ state: "visible" });
  const fly = async (id, secs, speed = 2) => {
    await api("bomber/select", { mission: id });
    await tv.locator("#briefing").waitFor({ state: "visible" });
    if (id === "carrier-strike") await tv.screenshot({ path: OUT + "/briefing.png" });
    await api("start");
    await api("bomber/skip");
    await api("bomber/demo", { on: true, speed });
    await tv.waitForTimeout(secs * 1000);
  };
  await fly("first-flight", 14);
  await tv.screenshot({ path: OUT + "/ch1-first-flight.png" });
  await pilot.screenshot({ path: OUT + "/phone-pilot.png" });
  await gun.screenshot({ path: OUT + "/phone-gunner.png" });
  await nav.locator("#navMap").click({ position: { x: 200, y: 180 } });
  await nav.waitForTimeout(600);
  await nav.screenshot({ path: OUT + "/phone-navigator.png" });
  await api("bomber/demo", { on: false });
  await api("bomber/map");
  await fly("carrier-strike", 20);
  await tv.screenshot({ path: OUT + "/ch2-carrier-strike.png" });
  await api("bomber/map");
  // The Long Run: wait for the planner's bomb run to look through the bombsight.
  await fly("long-run", 4, 4);
  await tv.waitForFunction(() => window.__bomber?.state?.plane?.sight, null, { timeout: 240000, polling: 50 });
  await api("bomber/demo", { on: true, speed: 1 });
  await tv.waitForTimeout(1200);
  await tv.screenshot({ path: OUT + "/bombsight.png" });
  await tv.waitForTimeout(8000);
  await tv.screenshot({ path: OUT + "/ch3-long-run.png" });
  await api("bomber/map");
  await fly("iron-fortress", 25);
  await tv.screenshot({ path: OUT + "/ch4-iron-fortress.png" });
  void state;
  console.log("Saved screenshots to " + OUT);
} finally {
  await browser?.close();
  child.kill();
  fs.rmSync(DATA, { recursive: true, force: true });
}

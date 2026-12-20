// Screenshots for docs/screenshots/rowing: the menu, every river mid-race in each camera, the
// practice lab and the phone pages. The racer here is the TV's keyboard paddler (A/D pressed by
// the script) against bots: good for pictures, not a phone test.
// Run: node scripts/dev/rowing-shots.mjs [folder] [course,course…]
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const port = "31702",
  base = "http://127.0.0.1:" + port,
  folder = process.argv[2] || "docs/screenshots/rowing",
  only = process.argv[3]?.split(",");
const server = spawn(process.execPath, ["src/server/index.ts"], {
  env: { ...process.env, HOST: "127.0.0.1", PORT: port, PUBLIC_ORIGIN: "https://river.example", DATA_DIR: await mkdtemp(join(tmpdir(), "rowing-shots-")), SPORTLE_TEST: "1" },
  stdio: "inherit",
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 100; i++) {
  if (await fetch(base + "/healthz").then((r) => r.ok, () => false)) break;
  await sleep(100);
}
await mkdir(folder, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: process.platform === "darwin" ? ["--enable-gpu", "--use-angle=metal"] : ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const errors = [];
try {
  const tv = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  tv.on("pageerror", (e) => errors.push(String(e)));
  tv.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await tv.goto(base + "/rowing");
  await tv.waitForSelector("#mode option", { state: "attached" });
  await sleep(2500);
  await tv.screenshot({ path: folder + "/menu.png" });
  const courses = only || ["willow", "gorge", "cedar", "lantern", "glacier"];
  for (const course of courses) {
    await tv.goto(base + "/rowing");
    await tv.waitForSelector("#mode option", { state: "attached" });
    await tv.selectOption("#mode", "2");
    await tv.selectOption("#course", course);
    await tv.click("#create");
    await tv.waitForSelector("#keys:visible");
    await tv.click("#keys");
    await tv.waitForSelector("#start:enabled");
    await tv.click("#start");
    await tv.waitForSelector("#hud:visible");
    let side = 0;
    const row = setInterval(() => {
      void tv.keyboard.press(side++ % 2 ? "d" : "a").catch(() => {});
    }, 430);
    await sleep(9000);
    for (const [i, cam] of ["chase", "first", "drone"].entries()) {
      while ((await tv.innerText("#camera")) !== ["Chase", "First person", "Drone"][i]) await tv.click("#camera");
      await sleep(1500);
      await tv.screenshot({ path: `${folder}/${course}-${cam}.png` });
    }
    while ((await tv.innerText("#camera")) !== "Chase") await tv.click("#camera");
    clearInterval(row);
  }
  if (!only) {
    // Practice lab.
    await tv.goto(base + "/rowing");
    await tv.waitForSelector("#mode option", { state: "attached" });
    await tv.selectOption("#mode", "0");
    await tv.click("#create");
    await tv.click("#keys");
    await tv.waitForSelector("#start:enabled");
    await tv.click("#start");
    await tv.waitForSelector("#hud:visible");
    for (let i = 0; i < 12; i++) {
      await tv.keyboard.press(i % 2 ? "d" : "a");
      await sleep(420);
    }
    await sleep(800);
    await tv.screenshot({ path: folder + "/lab.png" });
    // Split screen: the keyboard paddler and a second paddler (an HTTP client that stays still).
    await tv.goto(base + "/rowing");
    await tv.waitForSelector("#mode option", { state: "attached" });
    await tv.selectOption("#mode", "3");
    await tv.selectOption("#course", "cedar");
    const made = tv.waitForResponse((r) => r.url().endsWith("/api/create"));
    await tv.click("#create");
    const room = (await (await made).json()).code;
    await tv.click("#keys");
    const j = await (await fetch(base + "/api/join?room=" + room, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Kit" }) })).json();
    let q = 1;
    const beat = setInterval(() => void fetch(base + "/api/rowing/input?room=" + room, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + j.credential }, body: JSON.stringify({ t: Date.now(), seq: q++, ready: true }) }).catch(() => {}), 500);
    await tv.waitForSelector("#start:enabled");
    await tv.click("#start");
    await tv.waitForSelector("#hud:visible");
    for (let i = 0; i < 16; i++) {
      await tv.keyboard.press(i % 2 ? "d" : "a");
      await sleep(430);
    }
    await tv.screenshot({ path: folder + "/split.png" });
    await tv.click("#finish");
    await tv.waitForSelector("#results:visible");
    await sleep(1500);
    await tv.screenshot({ path: folder + "/results.png" });
    clearInterval(beat);
    // Phone pages (no sensors: the setup page as first seen, then touch pads).
    const ph = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    ph.on("pageerror", (e) => errors.push("phone " + e));
    await tv.goto(base + "/rowing");
    await tv.waitForSelector("#mode option", { state: "attached" });
    await tv.selectOption("#mode", "2");
    const created = tv.waitForResponse((r) => r.url().endsWith("/api/create"));
    await tv.click("#create");
    const { code, pair } = await (await created).json();
    await sleep(800);
    await tv.screenshot({ path: folder + "/lobby.png" });
    await ph.goto(base + "/rowing/phone?room=" + code + "#pair=" + pair);
    await ph.fill("#name", "Rio");
    await ph.click("#join");
    await ph.waitForSelector("#setup:visible");
    await ph.screenshot({ path: folder + "/phone-setup.png" });
    await ph.selectOption("#control", "touch");
    await ph.click("#ready");
    await ph.waitForSelector("#padPanel:visible");
    await sleep(500);
    await ph.screenshot({ path: folder + "/phone-pads.png" });
  }
} finally {
  await browser.close();
  server.kill();
  if (errors.length) console.log("Page errors:\n" + errors.join("\n"));
  else console.log("Screenshots in " + folder);
}

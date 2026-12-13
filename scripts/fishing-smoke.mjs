import { chromium } from "playwright";
import { patientBrowser, slow } from "./patient.mjs";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { install, flick } from "./fishing-phone.mjs";
const base = "http://127.0.0.1:31629",
  dir = await mkdtemp(join(tmpdir(), "sportle-rod-"));
const server = spawn(process.execPath, ["src/server/index.ts"], {
  env: {
    ...process.env,
    HOST: "127.0.0.1",
    PORT: "31629",
    DATA_DIR: dir,
    SPORTLE_TEST: "1",
    FISHING_SMOKE: "1",
  },
  stdio: "inherit",
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(label, fn, ms = 15000) {
  const end = Date.now() + slow(ms);
  do {
    const a = await fn();
    if (a) return a;
    await sleep(50);
  } while (Date.now() < end);
  throw Error("Timeout: " + label);
}
const folder = "docs/screenshots/fishing";
const shot = async (p, name) => {
  if (process.env.FISH_SHOTS) {
    await mkdir(folder, { recursive: true });
    // Chrome can lose a compositor frame while software WebGL is busy in another tab.
    // Retry optional captures independently of the HTTP and game assertions below.
    for (let i = 0; i < 3; i++) {
      try {
        await p.screenshot({
          path: folder + "/" + name + ".png",
          timeout: 4000,
        });
        return;
      } catch (e) {
        if (i === 2) console.warn("Missing screenshot", name, String(e));
        else await sleep(180);
      }
    }
  }
};
let browser;
const phones = [],
  errors = [];
try {
  await until("server", () =>
    fetch(base + "/healthz")
      .then((r) => r.ok)
      .catch(() => false),
  );
  browser = patientBrowser(
    await chromium.launch({
      executablePath: process.env.CHROME_PATH || undefined,
      args: [
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
      ],
    }),
  );
  const tv = await browser.newPage({ viewport: { width: 1024, height: 640 } });
  tv.on("pageerror", (e) => errors.push(String(e)));
  await tv.goto(base + "/unlimited");
  await tv.locator("#hubIntro").waitFor();
  await tv.keyboard.press("x");
  await tv.locator("#hubPick").waitFor();
  for (let i = 0; i < 10; i++) await tv.keyboard.press("ArrowRight");
  await tv.locator("#playFishing.active").waitFor();
  await tv.keyboard.press("Enter");
  await tv.waitForURL(/\/fishing$/);
  await tv.locator("#mode").selectOption("1");
  const created = tv.waitForResponse((r) => r.url().endsWith("/api/create"));
  await tv.click("#create");
  const { credential, code } = await (await created).json();
  const state = async () =>
    (
      await (
        await fetch(base + "/api/state?room=" + code, {
          headers: { Authorization: "Bearer " + credential },
        })
      ).json()
    ).state;
  for (const name of ["Brook", "Finn"]) {
    const ph = await browser.newPage({ viewport: { width: 390, height: 844 } });
    phones.push(ph);
    ph.on("pageerror", (e) => errors.push(String(e)));
    await ph.addInitScript(install);
    await ph.goto(base + "/fishing/phone?room=" + code);
    await ph.locator("#joinRod").waitFor();
    if (name === "Brook") await shot(ph, "join");
    await ph.fill("#name", name);
    await ph.click("#joinRod");
    await ph.click("#enable");
    await ph.locator("#center").waitFor();
    await ph.evaluate(() => window.sample(0));
    await ph.click("#center");
    await ph.locator("#practice").waitFor({ timeout: slow(5000) });
    await flick(ph, "practice");
    if (name === "Brook") await shot(ph, "setup");
    await ph.click("#ready");
    await ph.evaluate((snap) => window.fight(snap), name === "Finn");
  }
  await shot(phones[0], "ready");
  await tv.click("#start");
  await until("playing", async () => (await state()).phase === "play");
  await Promise.all(
    phones.map((ph) => ph.getByText("IDLE", { exact: true }).waitFor()),
  );
  await shot(phones[0], "idle");
  await Promise.all(phones.map((ph) => flick(ph, "action")));
  await until("casts", async () =>
    (await state()).players.every((p) => p.range > 15 && p.range <= 28),
  );
  const flight = shot(tv, "flight");
  const casting = shot(phones[0], "casting");
  const steps = process.env.FISH_SHOTS
    ? (async () => {
        for (const phase of ["WAIT", "NIBBLE", "BITE", "RELEASE"]) {
          try {
            await phones[0]
              .getByText(phase, { exact: true })
              .waitFor({ timeout: phase === "RELEASE" ? 18000 : 4000 });
            await shot(phones[0], phase.toLowerCase());
          } catch {}
        }
      })()
    : undefined;
  await until(
    "fight",
    async () => (await state()).players[0].stage === "fight",
  );
  await Promise.all([flight, casting]);
  await shot(tv, "underwater");
  await shot(phones[0], "reel");
  await until(
    "landed",
    async () => (await state()).players[0].landed > 0,
    22000,
  );
  await shot(tv, "photo");
  await shot(phones[0], "landed");
  await until("scores", async () => (await state()).phase === "over", 36000);
  await steps;
  await tv.locator("#winner").waitFor();
  await shot(phones[0], "results");
  const log = await phones[1].evaluate(() => window.events);
  assert.ok(
    log.some((x) => x.msg.includes("SNAP")),
    JSON.stringify(log),
  );
  assert.ok(log.some((x) => x.stage === "BITE"));
  assert.ok(log.some((x) => x.stage === "FIGHT"));
  assert.deepEqual(errors, []);
  if (process.env.FISH_SHOTS) {
    await tv.goto(base + "/fishing");
    for (const spot of ["0", "1", "2", "3"])
      for (const hour of ["1", "3"]) {
        await tv.selectOption("#spot", spot);
        await tv.selectOption("#time", hour);
        await sleep(550);
        await shot(tv, "spot-" + spot + "-" + hour);
      }
  }
  console.log("Fishing browser OK");
} catch (e) {
  console.error(errors);
  for (const p of phones)
    console.error(
      await p
        .evaluate(() => [document.body.innerText, window.events])
        .catch(() => []),
    );
  throw e;
} finally {
  await browser?.close();
  server.kill();
  await rm(dir, { recursive: true, force: true });
}

import { chromium } from "playwright";
import { patientBrowser, slow } from "./patient.mjs";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pair, aim } from "./hockey-phone.mjs";
const port = "31644",
  base = "http://127.0.0.1:" + port,
  dir = await mkdtemp(join(tmpdir(), "sportle-hockey-"));
const server = spawn(process.execPath, ["src/server/index.ts"], {
  env: {
    ...process.env,
    HOST: "127.0.0.1",
    PUBLIC_ORIGIN: "https://rink.example",
    PORT: port,
    DATA_DIR: dir,
    SPORTLE_TEST: "1",
  },
  stdio: "inherit",
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(label, fn, ms = 15000) {
  const end = Date.now() + slow(ms);
  do {
    const a = await fn();
    if (a) return a;
    await sleep(60);
  } while (Date.now() < end);
  throw Error("Timeout: " + label);
}
const folder = "hockey-shots";
const shot = async (p, name) => {
  if (!process.env.HOCKEY_SHOTS) return;
  await mkdir(folder, { recursive: true });
  for (let i = 0; i < 3; i++) {
    try {
      await p.screenshot({ path: folder + "/" + name + ".png", timeout: 4000 });
      return;
    } catch (e) {
      if (i === 2) console.warn("Missing screenshot", name, String(e));
      else await sleep(180);
    }
  }
};
let browser;
const errors = [];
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
  // ——— Hub: the Hockey card sits after Slice ———
  const tv = await browser.newPage({ viewport: { width: 1024, height: 640 } });
  tv.on("pageerror", (e) => errors.push("tv: " + e));
  await tv.goto(base + "/unlimited");
  await tv.locator("#hubIntro").waitFor();
  await tv.keyboard.press("x");
  await tv.locator("#hubPick").waitFor();
  for (let i = 0; i < 13; i++) await tv.keyboard.press("ArrowRight");
  await tv.locator("#playHockey.active").waitFor();
  await tv.keyboard.press("Enter");
  await tv.waitForURL(/\/hockey$/);
  tv.setDefaultTimeout(30000);
  await tv.waitForSelector("#mode option", { state: "attached" });
  await shot(tv, "menu");
  await tv.selectOption("#mode", "2");
  await tv.selectOption("#to", "5");
  const created = tv.waitForResponse((r) => r.url().endsWith("/api/create"));
  await tv.click("#create");
  const { code, credential, pair: token } = await (await created).json();
  await tv.waitForSelector("#qr");
  const state = async () =>
    (
      await (
        await fetch(base + "/api/state?room=" + code, {
          headers: { Authorization: "Bearer " + credential },
        })
      ).json()
    ).state;
  const phones = [];
  for (let i = 0; i < 2; i++) {
    const ph = await browser.newPage({ viewport: { width: 390, height: 844 } });
    ph.on("pageerror", (e) => errors.push("phone " + e));
    phones.push(ph);
    await pair(
      ph,
      base + "/hockey/phone?room=" + code + "#pair=" + token,
      ["Aria", "Kai"][i],
      i === 1,
    );
    if (!i) assert.ok(await tv.isDisabled("#start"));
  }
  await tv.waitForSelector("#start:enabled");
  await shot(tv, "lobby");
  await tv.click("#start");
  await tv.waitForSelector("#hud");
  await tv.click("#pause");
  await until("paused", async () => (await state()).paused);
  await tv.click("#pause");
  await until("resumed", async () => !(await state()).paused);
  const previousIds = (await state()).players.map((p) => p.id);
  await phones[1].reload();
  await phones[1].click("#join");
  await phones[1].waitForSelector("#setup");
  await until(
    "rejoined phone still setting up",
    async () => (await state()).away,
  );
  await phones[1].click("#skip");
  await phones[1].waitForSelector("#pad");
  await until("ready after rejoining", async () => !(await state()).away);
  assert.deepEqual(
    (await state()).players.map((p) => p.id),
    previousIds,
  );
  await shot(phones[0], "phone");
  await shot(tv, "table");
  for (let turn = 0; turn < 9; turn++) {
    const g = await until("new serve", async () => {
      const s = await state();
      return s.phase === "playing" && s;
    });
    const team = g.serve,
      y = g.puck.y * 1.051;
    // Park the defender away from centre. Line up the shooter before driving forward.
    await aim(phones[1 - team], 1 - team, 0.75, 0.32);
    await aim(phones[team], team, 0.8, y);
    await until(
      "approach",
      async () => {
        const s = await state(),
          p = s.players[team];
        return (
          Math.abs(p.y - y) < 0.004 &&
          Math.abs(p.vy) < 0.04 &&
          Math.abs(s.players[1 - team].y - 0.32) < 0.01
        );
      },
      3500,
    );
    await phones[team].mouse.up();
    await aim(phones[team], team, 0.2, y);
    await until(
      "goal",
      async () => {
        const s = await state();
        return s.score[0] + s.score[1] > turn;
      },
      3000,
    );
    await Promise.all(phones.map((p) => p.mouse.up()));
    if ((await state()).phase === "over") break;
  }
  await tv.waitForSelector("#results");
  await shot(tv, "result");
  await tv.click("#again");
  await until("rematch", async () => {
    const s = await state();
    return (
      s.round === 2 && s.phase === "playing" && s.score.every((x) => x === 0)
    );
  });
  assert.deepEqual(errors, []);
  console.log(
    "Hockey · QR, two touch controllers, synthetic tilt, reconnect, goals and rematch passed",
  );
} finally {
  console.log(errors);
  await browser?.close();
  server.kill();
  await (
    await import("node:fs/promises")
  ).rm(dir, { recursive: true, force: true });
}

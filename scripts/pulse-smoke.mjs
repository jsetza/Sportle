import { chromium } from "playwright";
import { patientBrowser, slow } from "./patient.mjs";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pair, sweep } from "./pulse-phone.mjs";
import { qrMatrix } from "../src/client/qr.ts";
import { chart } from "../src/shared/pulsecharts.ts";
const base = "http://127.0.0.1:31630",
  dir = await mkdtemp(join(tmpdir(), "sportle-pulse-"));
const server = spawn(process.execPath, ["src/server/index.ts"], {
  env: {
    ...process.env,
    HOST: "127.0.0.1",
    PORT: "31630",
    PUBLIC_ORIGIN: "https://pulse.example",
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
    await sleep(50);
  } while (Date.now() < end);
  throw Error("Timeout: " + label);
}
const folder = "pulse-shots";
const shot = async (p, name) => {
  if (process.env.PULSE_SHOTS) {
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
  await tv.addInitScript(() => {
    const Base = window.AudioContext;
    window.AudioContext = class extends Base {
      constructor(...args) {
        super(...args);
        window.audio = this;
      }
    };
  });
  await tv.goto(base + "/pulse");
  await tv.waitForSelector("#tracks button");
  await shot(tv, "tracks");
  await tv.selectOption("#venue", "3");
  await tv.selectOption("#mode", "3");
  await tv.selectOption("#dual", "1");
  await tv.selectOption("#drill", "1");
  const created = tv.waitForResponse((r) => r.url().endsWith("/api/create"));
  await tv.click("#create");
  const { code, credential, pair: token } = await (await created).json();
  await tv.waitForSelector("#qr");
  // Compare every QR module against the expected HTTPS link, then exercise the token on loopback.
  const grid = qrMatrix(
    "https://pulse.example/pulse/phone?room=" + code + "#pair=" + token,
  );
  assert.ok(
    await tv.locator("#qr").evaluate((c, m) => {
      const data = c
        .getContext("2d")
        .getImageData(0, 0, c.width, c.height).data;
      return m.every((row, y) =>
        row.every(
          (bit, x) =>
            bit === data[4 * ((y * 5 + 22) * c.width + x * 5 + 22)] < 100,
        ),
      );
    }, grid),
  );
  const state = async () =>
    (
      await (
        await fetch(base + "/api/state?room=" + code, {
          headers: { Authorization: "Bearer " + credential },
        })
      ).json()
    ).state;
  for (const hand of [0, 1]) {
    const ph = await browser.newPage({ viewport: { width: 390, height: 844 } });
    phones.push(ph);
    ph.on("pageerror", (e) => errors.push(String(e)));
    ph.setDefaultTimeout(slow(7000));
    await pair(ph, base, code + (hand === 0 ? "#pair=" + token : ""), hand);
    if (!hand) {
      await shot(ph, "controller");
      assert.ok(await tv.isDisabled("#start"));
    }
  }
  await until(
    "both hands ready",
    async () =>
      (await state()).players[0]?.pads.filter((p) => p.ready).length === 2,
  );
  await shot(tv, "stage");
  await tv.click("#start");
  const g = await until("play", async () => {
    const s = await state();
    return s.phase === "play" && s;
  });
  for (const [i, p] of phones.entries())
    await p.evaluate(sweep, {
      notes: chart(g).filter((n) => n.hand === i),
      start: g.start,
    });
  await until(
    "first hit",
    async () => (await state()).players[0].stats.score > 0,
  );
  assert.equal(await tv.evaluate(() => window.audio?.state), "running");
  await shot(tv, "game");
  await tv.waitForSelector("#results", { timeout: slow(18000) });
  const s = await state();
  const stats = s.players[0].stats;
  assert.equal(stats.judged, chart(g).length);
  assert.ok(stats.max >= 2, JSON.stringify(stats));
  await shot(tv, "results");
  assert.deepEqual(errors, []);
  console.log("Pulse dual-motion practice passed", stats);
} finally {
  await browser?.close();
  server.kill();
  await rm(dir, { recursive: true, force: true });
}

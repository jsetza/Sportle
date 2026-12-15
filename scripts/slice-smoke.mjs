// Sportle Slice browser check: hub → TV → two synthetic phones (motion + touch) → a short round
// → results, with pause, reconnect and rematch. Synthetic sensors only: this is not a device test.
// CI has no GPU: waits are stretched with slow(), progress is read from server state by polling,
// and short-lived events are read from the TV page's own continuous event log (window.sliceLog).
import { chromium } from "playwright";
import { patientBrowser, slow } from "./patient.mjs";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { install } from "./slice-phone.mjs";
const port = "31641",
  base = "http://127.0.0.1:" + port,
  dir = await mkdtemp(join(tmpdir(), "sportle-slice-"));
const server = spawn(process.execPath, ["src/server/index.ts"], {
  env: { ...process.env, HOST: "127.0.0.1", PORT: port, DATA_DIR: dir, SPORTLE_TEST: "1" },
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
const folder = "docs/screenshots/slice";
const shot = async (p, name) => {
  if (!process.env.SLICE_SHOTS) return;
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
      args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    }),
  );
  // ——— Hub: the Slice card sits after Fishing ———
  const tv = await browser.newPage({ viewport: { width: 1024, height: 640 } });
  tv.on("pageerror", (e) => errors.push("tv: " + e));
  await tv.goto(base + "/unlimited");
  await tv.locator("#hubIntro").waitFor();
  await tv.keyboard.press("x");
  await tv.locator("#hubPick").waitFor();
  for (let i = 0; i < 12; i++) await tv.keyboard.press("ArrowRight");
  await tv.locator("#playSlice.active").waitFor();
  assert.match(await tv.locator("#playSlice").innerText(), /Slice/);
  await until("card line", async () => /Your phone is the slicer/.test(await tv.locator("#hubPick").innerText()));
  // Short round for the test: the server accepts 20–300 s. CI renders without a GPU and every wait
  // there is stretched with slow(), so the round is longer there too or it ends mid-test.
  await tv.goto(base + "/slice?duration=" + (process.env.CI ? 120 : 20));
  await tv.locator("#create").waitFor();
  await shot(tv, "tv-setup");
  const created = tv.waitForResponse((r) => r.url().endsWith("/api/create"));
  await tv.click("#create");
  const { credential, code } = await (await created).json();
  assert.match(code, /^[A-Z0-9]{4,6}$/);
  const state = async () =>
    (
      await (
        await fetch(base + "/api/state?room=" + code, { headers: { Authorization: "Bearer " + credential } })
      ).json()
    ).state;
  const player = async (name) => (await state()).players.find((p) => p.name === name);
  await tv.locator("#lobby").waitFor();

  // ——— Phone 1: motion (synthetic gyroscope + orientation) ———
  const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: false });
  const ana = await ctxA.newPage();
  ana.on("pageerror", (e) => errors.push("ana: " + e));
  await ana.addInitScript(install);
  await ana.goto(base + "/slice/phone?room=" + code);
  await ana.locator("#join").waitFor();
  await shot(ana, "phone-join");
  await ana.fill("#name", "Ana");
  await ana.click("#join");
  await ana.locator("#calib").waitFor();
  await ana.locator("#safety").waitFor();
  await ana.click("#enable");
  await ana.locator("#aim").waitFor();
  await ana.evaluate(() => window.still(200));
  await shot(ana, "phone-aim");
  // Hold to aim while holding still.
  const aim = await ana.locator("#aim").boundingBox();
  await ana.mouse.move(aim.x + aim.width / 2, aim.y + aim.height / 2);
  await ana.mouse.down();
  await ana.evaluate(() => window.still(1100));
  await ana.mouse.up();
  await ana.locator("#reach").waitFor({ timeout: slow(5000) });
  // Learn the reach: trace the TV's edges with small wrist turns.
  await ana.click("#learn");
  await ana.evaluate(async () => {
    for (const [a, b] of [[-14, 0], [0, 11], [16, 0], [0, -12], [0, 0]]) await window.flick(0, a, b, 300);
    await window.still(3900);
  });
  await until("reach learned", async () => /Reach saved|standard reach/.test(await ana.locator("#guide").innerText()));
  assert.match(await ana.locator("#guide").innerText(), /Reach saved/);
  await shot(ana, "phone-reach");
  await ana.click("#ready");
  await ana.locator("#pad").waitFor();

  // ——— Phone 2: touch fallback ———
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let ben = await ctxB.newPage();
  ben.on("pageerror", (e) => errors.push("ben: " + e));
  await ben.goto(base + "/slice/phone?room=" + code);
  await ben.fill("#name", "Ben");
  await ben.click("#handL");
  await ben.click("#join");
  await ben.locator("#calib").waitFor();
  await ben.click("#touch");
  await ben.click("#ready");
  await ben.locator("#pad").waitFor();
  await until("both slicers ready", async () => {
    const s = await state();
    const a = s.players.find((p) => p.name === "Ana"),
      b = s.players.find((p) => p.name === "Ben");
    return a?.ready && a.calibrated && a.source === "motion" && b?.ready && b.source === "touch" && b.hand === "left";
  });
  const benId = (await player("Ben")).id,
    anaId = (await player("Ana")).id;
  // Stationary phone: a still hand sends no cursor movement.
  const before = await player("Ana");
  await ana.evaluate(() => window.still(600));
  const after = await player("Ana");
  assert.ok(Math.abs(after.x - before.x) < 0.02 && Math.abs(after.y - before.y) < 0.02, "still phone holds the cursor");
  // Lobby practice: targets float up once a phone is aimed.
  await until("practice targets", async () => (await state()).objs.length > 0);
  await shot(tv, "tv-lobby");
  await shot(ana, "phone-pad");

  // ——— Round ———
  await tv.click("#start");
  await until("round playing", async () => (await state()).phase === "play", 20000);
  const stopA = await ana.evaluateHandle(() => window.slasher());
  // Touch slicing: drag across the pad.
  const swipe = async () => {
    const pad = await ben.locator("#touchpad").boundingBox();
    if (!pad) return; // not laid out yet: until() tries again
    // The drag is played inside the page on a steady 10 ms clock: driving it step by step from here
    // is so slow on CI (no GPU) that the pad reads it as gentle pointing, which never cuts. Moves with a
    // button held are all the pad reads (a synthetic pointerdown can't take pointer capture).
    await ben.evaluate(async () => {
      const el = document.getElementById("touchpad"), r = el.getBoundingClientRect();
      const fire = (type, x, y, buttons) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: "mouse", buttons, clientX: x, clientY: y }));
      for (const y of [0.3, 0.5, 0.7]) {
        for (let i = 0; i <= 12; i++) {
          fire("pointermove", r.left + 10 + ((r.width - 20) * i) / 12, r.top + r.height * (y - 0.1 + 0.016 * i), 1);
          await new Promise((ok) => setTimeout(ok, 10));
        }
        await new Promise((ok) => setTimeout(ok, 80));
      }
    });
  };
  await until(
    "motion phone slices",
    async () => {
      return (await player("Ana")).slices > 0;
    },
    20000,
  );
  await shot(tv, "tv-play");
  await until(
    "touch phone slices",
    async () => {
      await swipe();
      return (await player("Ben")).slices > 0;
    },
    20000,
  );
  // The TV's own log saw the cuts as they arrived, credited to the right players.
  const log = await tv.evaluate(() => window.sliceLog.map((e) => ({ type: e.type, pid: e.pid })));
  assert.ok(log.some((e) => e.type !== "drop" && e.pid === anaId), "TV saw Ana's cut");
  assert.ok(log.some((e) => e.type !== "drop" && e.pid === benId), "TV saw Ben's cut");

  // Pause from a phone and resume.
  await ana.click("#padPause");
  await until("paused", async () => (await state()).paused);
  const frozen = (await state()).s;
  await sleep(400);
  assert.equal((await state()).s, frozen, "paused clock holds");
  await ana.click("#padPause");
  await until("resumed", async () => !(await state()).paused);

  // Reconnect: Ben's phone reloads and rejoins with its saved credential, keeping seat and score.
  const benBefore = await player("Ben");
  await ben.close();
  ben = await ctxB.newPage();
  ben.on("pageerror", (e) => errors.push("ben2: " + e));
  await ben.goto(base + "/slice/phone?room=" + code);
  await ben.fill("#name", "Ben");
  await ben.click("#join");
  await ben.locator("#calib").waitFor();
  const benAfter = await player("Ben");
  assert.equal(benAfter.id, benBefore.id);
  assert.equal(benAfter.seat, benBefore.seat);
  assert.ok(benAfter.score >= benBefore.score);
  assert.equal((await state()).players.length, 2);
  await ben.click("#touch");
  await ben.click("#ready");

  // ——— Results ———
  await until("round over", async () => (await state()).phase === "over", 40000);
  await ana.evaluate((stop) => stop(), stopA);
  await tv.locator("#results").waitFor();
  await until("results table", async () => (await tv.locator("#resTable tr").count()) === 3);
  const s = await state();
  assert.equal(s.ranking.length, 2);
  const [first, second] = s.ranking.map((id) => s.players.find((p) => p.id === id));
  assert.ok(first.score >= second.score, "ranking by score");
  await ana.locator("#end").waitFor();
  assert.match(await ana.locator("#endStats").innerText(), /points/);
  await shot(tv, "tv-results");
  await shot(ana, "phone-results");
  // Rematch: back to the lobby with scores cleared.
  await tv.click("#again");
  await until("rematch lobby", async () => {
    const r = await state();
    return r.phase === "lobby" && r.players.every((p) => p.score === 0);
  });
  assert.deepEqual(errors, []);
  console.log("Slice smoke passed: hub card, motion + touch phones, slicing, pause, reconnect, results, rematch");
} catch (e) {
  console.error(e);
  if (errors.length) console.error(errors);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill();
}

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { patientBrowser, slow } from "./patient.mjs";
import { DAY, LAUNCH, dailyFor, dayIndex } from "../src/shared/daily.ts";
import { planSwing } from "../src/server/derby.ts";

let day = dayIndex(LAUNCH);
let challenge = dailyFor(LAUNCH);
while (challenge.game !== "derby" || challenge.target !== 1) {
  challenge = dailyFor(new Date(++day * DAY).toISOString().slice(0, 10));
}
const fixture = challenge.date;

const data = await mkdtemp(join(tmpdir(), "sportle-daily-"));
const port = 31533;
const base = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["src/server/index.ts"], {
  env: {
    ...process.env,
    HOST: "127.0.0.1",
    PORT: String(port),
    DATA_DIR: data,
    SPORTLE_TEST: "1",
    SPORTLE_DAILY_TEST_DATE: fixture,
  },
  stdio: "inherit",
});
let browser;
try {
  for (let i = 0; ; i++) {
    if (
      await fetch(base + "/healthz")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    if (i === 100 || server.exitCode !== null)
      throw Error("Server did not start");
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = patientBrowser(
    await chromium.launch({
      executablePath: process.env.CHROME_PATH || undefined,
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    }),
  );
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    timezoneId: "UTC",
  });
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.clock.setFixedTime(new Date(fixture + "T12:00:00Z"));
  await page.goto(base);
  const play = page.getByRole("link", { name: "Play today’s Sportle" });
  await play.waitFor();
  if (process.env.DAILY_SCREENSHOTS) {
    await mkdir("docs/screenshots/daily", { recursive: true });
    await page.screenshot({ path: "docs/screenshots/daily/landing.png" });
  }
  await play.click();
  assert.match(page.url(), /\?daily=\d{4}-\d{2}-\d{2}$/);
  const giveUp = page.getByRole("button", { name: "Give up" });
  await giveUp.waitFor();
  const date = new URL(page.url()).searchParams.get("daily");
  const forged = await page.request.post(base + "/api/daily/result", {
    data: { date, solved: true },
  });
  assert.equal(forged.status(), 405);
  const host = await page.evaluate(
    (date) => JSON.parse(sessionStorage.getItem("derby-host-daily-" + date)),
    fixture,
  );
  const roomApi = (action, data) =>
    fetch(base + "/api/" + action + "?room=" + host.room, {
      method: data === undefined ? "GET" : "POST",
      headers: {
        authorization: "Bearer " + host.credential,
        "content-type": "application/json",
      },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  const fixed = await roomApi("derby/options", { mode: "pass" });
  assert.equal(fixed.status, 409);
  assert.equal((await roomApi("start", {})).status, 200);
  await roomApi("derby/skip", {});
  let solved = false;
  let last = -1;
  let swingId = 0;
  let progress = "";
  const deadline = Date.now() + slow(100000);
  while (Date.now() < deadline) {
    const response = await roomApi("state");
    assert.ok(response.ok, `Daily state returned HTTP ${response.status}`);
    const { state, daily } = await response.json();
    progress = `${state.phase} · pitch ${state.pitchNo + 1} · ${state.batters[0].hrs} HR`;
    if (daily.result) {
      assert.equal(
        daily.result.solved,
        true,
        `Daily result: ${JSON.stringify(daily.result)}`,
      );
      console.log("Server completed Daily Derby:", daily.result);
      solved = true;
      break;
    }
    if (
      state.phase === "pitch" &&
      !state.pitch.practice &&
      state.pitch.id !== last
    ) {
      last = state.pitch.id;
      const error = planSwing(state, "hr") ?? planSwing(state, "target");
      if (error !== null) {
        const at = state.pitch.contactMs + error;
        while (Date.now() < at)
          await new Promise((r) =>
            setTimeout(r, Math.min(10, at - Date.now())),
          );
        await roomApi("derby/swing", { id: ++swingId, t: at, pk: last });
      }
    } else if (state.phase === "result") await roomApi("derby/next", {});
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.ok(
    solved,
    `Daily Derby timed out at ${progress}. Browser errors: ${pageErrors.join("; ")}`,
  );
  const result = page
    .getByRole("dialog")
    .filter({ hasText: "Challenge solved" });
  await result.waitFor().catch((error) => {
    throw Error(
      `Server finished, but the Daily result dialog did not open. Browser errors: ${pageErrors.join("; ")}`,
      { cause: error },
    );
  });
  assert.match(await result.innerText(), /1 try.*1 day streak/s);
  await result.getByRole("button", { name: "Share" }).click();
  await result
    .getByRole("status")
    .filter({ hasText: /Result shared|Sportle #/ })
    .waitFor();
  if (process.env.DAILY_SCREENSHOTS)
    await page.screenshot({ path: "docs/screenshots/daily/result.png" });
  await result
    .getByRole("link", { name: "Keep playing in Sportle Unlimited" })
    .click();
  await page.locator("#hub").waitFor({ state: "visible" });
  console.log(
    "Daily landing → fixed Derby → keyboard win → shared result → Unlimited passed",
  );
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    const exited = new Promise((resolve) => server.once("exit", resolve));
    server.kill("SIGTERM");
    await exited;
  }
  await rm(data, { recursive: true, force: true });
}

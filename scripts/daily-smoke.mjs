import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

const data = await mkdtemp(join(tmpdir(), "sportle-daily-"));
const port = 31533;
const base = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["src/server/index.ts"], {
  env: {
    ...process.env,
    HOST: "127.0.0.1",
    PORT: String(port),
    DATA_DIR: data,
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
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  page.setDefaultTimeout(30000);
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
  await giveUp.click();
  const result = page
    .getByRole("dialog")
    .filter({ hasText: "Gave up for today" });
  await result.waitFor();
  assert.match(await result.innerText(), /1 try.*0 day streak/s);
  if (process.env.DAILY_SCREENSHOTS)
    await page.screenshot({ path: "docs/screenshots/daily/result.png" });
  await result
    .getByRole("link", { name: "Keep playing in Sportle Unlimited" })
    .click();
  await page.locator("#hub").waitFor({ state: "visible" });
  console.log(
    "Daily landing → fixed room → give up → result → Unlimited passed",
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

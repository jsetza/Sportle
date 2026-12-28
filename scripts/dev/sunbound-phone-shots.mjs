// Pictures of SUNBOUND's phone page in every layout, for looking at by eye, and a check that
// nothing on it hangs off the screen or is too small for a thumb. Synthetic sensors, tests only.
//   node scripts/dev/sunbound-phone-shots.mjs <outDir>
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pairKatana } from "../sunbound-phone.mjs";
const out = process.argv[2] || "shots";
await mkdir(out, { recursive: true });
const port = String(32700 + (process.pid % 250)),
  base = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["src/server/index.ts"], { env: { ...process.env, HOST: "127.0.0.1", PUBLIC_ORIGIN: "https://sand.example", PORT: port, DATA_DIR: await mkdtemp(join(tmpdir(), "sunbound-phone-shots-")), SPORTLE_TEST: "1" }, stdio: "inherit" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let browser,
  bad = 0;
try {
  for (let i = 0; i < 80 && !(await fetch(base + "/healthz").then((r) => r.ok, () => false)); i++) await sleep(100);
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
  const tv = await browser.newPage({ viewport: { width: 960, height: 540 } });
  await tv.addInitScript(() => localStorage.setItem("pov-quality", "low"));
  await tv.goto(base + "/sunbound");
  const created = tv.waitForResponse((r) => r.url().endsWith("/api/create")),
    paired = tv.waitForResponse((r) => r.url().includes("/api/pair"));
  await tv.click("#connect");
  const { code, credential } = await (await created).json(),
    { pair } = await (await paired).json();
  const act = (o) => fetch(base + "/api/sunbound/act?room=" + code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify(o) }).then((r) => r.json());
  const phone = await pairKatana(browser, base, code, pair, (p) => p.on("pageerror", (e) => (bad++, console.log("PAGE ERROR", e.stack || String(e)))));
  await phone.click("#pTestDone");
  await tv.click("#pairing [data-back]");
  await tv.click("#training");
  await sleep(700);
  const tap = async (sel) => { const b = await phone.locator(sel).boundingBox(); await phone.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await phone.mouse.down(); await phone.mouse.up(); await sleep(450); };
  const shot = async (name, w = 390, h = 664) => {
    await phone.setViewportSize({ width: w, height: h });
    await sleep(250);
    // Every button a thumb needs, whole, on the screen, and big enough.
    const found = await phone.evaluate(() => {
      const low = [];
      for (const e of document.querySelectorAll("#pPlay button, #pStick, #pLook")) {
        const r = e.getBoundingClientRect();
        if (!r.width) continue;
        const what = (e.textContent || e.id).trim().slice(0, 14);
        if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) low.push(what + " off the screen by " + Math.round(Math.max(-r.left, -r.top, r.right - innerWidth, r.bottom - innerHeight)));
        if (r.width < 44 || r.height < 44) low.push(what + " only " + Math.round(r.width) + "x" + Math.round(r.height));
        if (e.scrollWidth > e.clientWidth + 1) low.push(what + " word wider than its button");
      }
      return low;
    });
    if (found.length) bad++;
    console.log(name.padEnd(9), w + "x" + h, found.length ? found.join("; ") : "ok");
    await phone.screenshot({ path: join(out, name + ".png") });
  };
  await shot("blade");
  await tap('[data-b="arm"]');
  await shot("glass");
  await shot("small", 320, 480);
  await shot("tall", 430, 800);
  await shot("land", 740, 340);
  await phone.setViewportSize({ width: 390, height: 664 });
  await act({ do: "options", cinema: true });
  await sleep(200);
  await shot("cinema");
  await act({ do: "options", cinema: false });
  await tap('[data-b="arm"]');
  await tap("#pAim");
  await shot("noon");
  await phone.evaluate(() => { document.querySelector("#pTouchCuts").hidden = false; });
  await shot("touch");
  await shot("touchsmall", 320, 480);
  await phone.evaluate(() => { document.querySelector("#pTouchCuts").hidden = true; });
  await act({ do: "test", mission: "ashes", stage: "blade" });
  await sleep(400);
  await shot("first");
  // A question to answer, a machine to steer, and the drawer of what is seldom needed.
  await act({ do: "test", mission: "master", stage: "oath" });
  await phone.waitForSelector("#pChoice:not([hidden])");
  await sleep(200);
  await shot("choice");
  await act({ do: "test", mission: "horizon", stage: "run" });
  await sleep(500);
  await shot("sled");
  await act({ do: "test", mission: "siege", stage: "winches", done: ["ashes", "horizon", "master", "shadow", "mirrors"] });
  await sleep(500);
  await tap("#pMore");
  await shot("more");
  await shot("moresmall", 320, 480);
} finally {
  await browser?.close();
  server.kill();
}
process.exitCode = bad ? 1 : 0;

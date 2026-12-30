// Browser check for SUNBOUND's screen, settings and loading (a synthetic phone, tests only):
// fullscreen from the button, from F and at Play, in and out without the game, the mission or the
// phone noticing; the picture fills the window at several shapes; presets, single parts, Performance
// Mode and Restore Defaults really change what is drawn and are kept; the blade's settings reach the
// phone and back; the F3 display shows measured numbers; nothing has to be built once play has begun;
// long play leaves nothing behind.
import { chromium } from "playwright";
import { LOAD, freePort, patientBrowser, slow, steadyFetch as fetch } from "./patient.mjs";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cut, pairKatana } from "./sunbound-phone.mjs";
const port = await freePort(),
  base = "http://127.0.0.1:" + port,
  shots = process.env.SUNBOUND_SHOTS;
const server = spawn(process.execPath, ["src/server/index.ts"], {
  env: { ...process.env, HOST: "127.0.0.1", PUBLIC_ORIGIN: "https://sand.example", PORT: port, DATA_DIR: await mkdtemp(join(tmpdir(), "sportle-sunscreen-")), SPORTLE_TEST: "1" },
  stdio: "inherit",
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(label, fn, ms = 15000) {
  const end = Date.now() + slow(ms);
  do {
    const a = await fn();
    if (a) return a;
    await sleep(40);
  } while (Date.now() < end);
  throw Error("Timeout: " + label);
}
if (shots) await mkdir(shots, { recursive: true });
const shot = (p, name) => shots && p.screenshot({ path: join(shots, name + ".png") });
let browser;
const errors = [];
const watch = (p, name) => {
  p.on("pageerror", (e) => errors.push(name + ": " + (e.stack || e)));
  p.on("console", (m) => m.type() === "error" && !/favicon|Failed to load resource/.test(m.text()) && errors.push(name + " console: " + m.text()));
};
try {
  await until("server", () => fetch(base + "/healthz").then((r) => r.ok, () => false));
  browser = patientBrowser(
    await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: process.env.SUNBOUND_GPU ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] : ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }),
  );
  const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const tv = await context.newPage();
  watch(tv, "tv");
  await tv.goto(base + "/sunbound?debug");
  await tv.waitForFunction(() => window.sun?.scene);
  const look = () => tv.evaluate(() => { const s = window.sun.scene; return { q: { ...s.gfx.q }, level: s.governor.level, bright: s.gfx.bright, gamma: s.gfx.gamma, w: s.w, h: s.h }; });
  const full = () => tv.evaluate(() => !!document.fullscreenElement && document.documentElement.classList.contains("filled"));
  const fills = async (why) => {
    // The picture takes the window's new size with the next frame drawn, and without a graphics card
    // one frame can take seconds: wait for it, but not for ever.
    await until(why + ": the picture takes the window's shape", () => tv.evaluate(() => { const v = document.querySelector("#view"); return Math.abs(v.width / v.height - innerWidth / innerHeight) < 0.02; }));
    const r = await tv.evaluate(() => { const b = document.querySelector("#view").getBoundingClientRect(); return { b: [b.x, b.y, b.width, b.height], w: [innerWidth, innerHeight], scroll: [document.documentElement.scrollHeight - innerHeight, document.documentElement.scrollWidth - innerWidth], pic: [document.querySelector("#view").width, document.querySelector("#view").height] }; });
    assert.deepEqual(r.b, [0, 0, ...r.w], why + ": the picture reaches every edge");
    assert.ok(r.scroll[0] <= 0 && r.scroll[1] <= 0, why + ": nothing to scroll");
    assert.ok(Math.abs(r.pic[0] / r.pic[1] - r.w[0] / r.w[1]) < 0.02, why + ": not stretched " + r.pic + " in " + r.w);
  };
  // Without a graphics card the first guess is the lightest look, and it eases itself.
  if (!process.env.SUNBOUND_GPU) assert.equal(await tv.locator("#optQuality").inputValue(), "performance", "the first guess knows a computer without a graphics card");

  // ——— the settings page ———
  await tv.click("#settings");
  await tv.waitForSelector("#options:visible");
  await tv.uncheck("#optEase");
  await tv.selectOption("#optQuality", "ultra");
  const ultra = (await look()).q;
  await tv.selectOption("#optQuality", "low");
  const low = (await look()).q;
  assert.ok(ultra.ao && !low.ao && ultra.shadow > low.shadow && ultra.draw > low.draw && ultra.motes > low.motes && ultra.scale > low.scale, "presets really differ");
  await tv.click("#gfxMore summary");
  const part = tv.locator("#gfxList label", { hasText: "Shadows" }).locator("select");
  await part.selectOption({ label: "High" });
  assert.equal((await look()).q.shadow, 3, "one part by itself");
  assert.match(await tv.locator("#easeNote").innerText(), /1 part is set by you/);
  await tv.check("#optPerf");
  assert.equal(await tv.locator("#optQuality").inputValue(), "performance");
  assert.ok((await look()).q.shadow < 3, "choosing a look sets every part");
  await tv.uncheck("#optPerf");
  assert.equal(await tv.locator("#optQuality").inputValue(), "low", "Performance Mode gives back what was chosen before");
  await tv.locator("#optBright").evaluate((e) => ((e.value = "1.3"), e.dispatchEvent(new Event("input")), e.dispatchEvent(new Event("change"))));
  assert.equal((await look()).bright, 1.3);
  await shot(tv, "settings");
  await tv.reload();
  await tv.waitForFunction(() => window.sun?.scene);
  assert.equal((await look()).bright, 1.3, "kept over a reload");
  assert.equal(await tv.locator("#optQuality").inputValue(), "low");
  await tv.click("#settings");
  await tv.click("#optReset");
  assert.equal((await look()).bright, 1, "Restore defaults");
  assert.ok(await tv.locator("#optEase").isChecked(), "Auto Optimize is on by default");
  await tv.selectOption("#optQuality", "performance");
  await tv.uncheck("#optAutoFull");
  await tv.click("#options [data-back]");

  // ——— the phone, and a mission ———
  const created = tv.waitForResponse((r) => r.url().endsWith("/api/create")),
    paired = tv.waitForResponse((r) => r.url().includes("/api/pair"));
  await tv.click("#connect");
  const { code, credential } = await (await created).json(),
    { pair: token } = await (await paired).json();
  await tv.waitForSelector("#qr:visible");
  const act = (o) => fetch(base + "/api/sunbound/act?room=" + code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify(o) });
  const phone = await pairKatana(browser, base, code, token, (p) => watch(p, "phone"));
  await cut(phone, "down");
  await cut(phone, "left");
  await phone.waitForFunction(() => document.querySelectorAll("#pTestList .done").length === 3);
  await phone.click("#pTestDone");
  await until("the phone is the katana", () => tv.evaluate(() => window.sun.scene.view?.phone === "ready"));
  await tv.click("#pairing [data-back]");
  await tv.evaluate(() => (window.loads = []) && new MutationObserver(() => window.loads.push(Number(document.querySelector("#ldBar").getAttribute("aria-valuenow")))).observe(document.querySelector("#ldBar"), { attributes: true, attributeFilter: ["aria-valuenow"] }));
  await tv.click("#training");
  const cover = await tv.evaluate(() => { const e = document.querySelector("#loading"), r = e.getBoundingClientRect(); return [e.hidden, r.x, r.y, r.width - innerWidth, r.height - innerHeight]; });
  assert.deepEqual(cover, [false, 0, 0, 0, 0], "the loading screen covers everything, at once");
  await until("play", () => tv.evaluate(() => window.sun.scene.view?.phase === "play"), LOAD);
  const bar = await tv.evaluate(() => window.loads);
  assert.ok(bar.length > 4 && bar.every((n, i) => !i || n >= bar[i - 1]) && bar.at(-1) === 100, "the bar only goes forward, to the end: " + bar);
  await until("the cover lifts", async () => !(await tv.locator("#loading").isVisible()));

  // ——— in and out of fullscreen while playing ———
  const now = () => tv.evaluate(() => { const v = window.sun.scene.view; return { mission: v.mission, stage: v.stage, t: v.time, phase: v.phase, paused: v.paused, phone: v.phone, x: v.x }; });
  const was = await now();
  for (let i = 0; i < 3; i++) {
    await tv.keyboard.press("KeyF");
    await until("F fills the screen", full);
    await fills("fullscreen");
    assert.equal(await tv.locator("#leave").isVisible(), false, "no way to the site in the picture");
    assert.equal(await tv.evaluate(() => getComputedStyle(document.querySelector("#view")).cursor), "none", "no cursor in play");
    if (!i) await shot(tv, "full");
    await tv.keyboard.press("KeyF");
    await until("F gives it back", async () => !(await full()));
  }
  const is = await now();
  assert.equal(is.mission, was.mission);
  assert.equal(is.stage, was.stage);
  assert.equal(is.phase, "play");
  assert.equal(is.paused, false, "changing the screen never pauses");
  assert.equal(is.phone, "ready", "nor lets go of the phone");
  assert.ok(is.t > was.t, "the world went on");
  for (const [w, h] of [[1720, 720], [1280, 800], [1920, 1080], [900, 900]]) {
    await tv.setViewportSize({ width: w, height: h });
    await tv.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [w, h]);
    await fills(w + "×" + h);
  }
  await tv.setViewportSize({ width: 960, height: 540 });

  // ——— the performance display ———
  assert.equal(await tv.locator("#diag").isVisible(), false, "off unless asked for");
  await tv.keyboard.press("F3");
  await until("measured numbers", async () => /FPS\s+[1-9]/.test(await tv.locator("#diag").innerText()) && /triangles [1-9]/.test(await tv.locator("#diag").innerText()));
  const said = await tv.locator("#diag").innerText();
  for (const word of ["1% low", "Page's work", "Graphics", "World draws", "Particles", "enemies", "Picture", "Server", "Katana", "readings a second"]) assert.ok(said.includes(word), word + " in\n" + said);
  if (process.env.SUNBOUND_SAY) console.log(said);
  await shot(tv, "monitor");
  await tv.keyboard.press("F3");
  assert.equal(await tv.locator("#diag").isVisible(), false);

  // ——— the blade's settings, both ways ———
  await tv.keyboard.press("Escape");
  await tv.waitForSelector("#pauseScreen:visible");
  assert.ok(await tv.locator("#pauseScreen [data-full]").isVisible(), "fullscreen from the pause menu");
  await tv.click("#pauseScreen [data-full]");
  await until("the button fills it", full);
  assert.match(await tv.locator("#pauseScreen [data-full]").innerText(), /Leave fullscreen/);
  await tv.click("#pauseSettings");
  await tv.locator("#tnSens").evaluate((e) => ((e.value = "1.6"), e.dispatchEvent(new Event("input"))));
  await until("the phone heard", () => phone.evaluate(() => JSON.parse(localStorage.getItem("sunbound-blade") || "{}").sensitivity === 1.6));
  await phone.locator("#pSens").evaluate((e) => ((e.value = "1.2"), e.dispatchEvent(new Event("input"))));
  await until("the display heard", async () => (await tv.locator("#tnSens").inputValue()) === "1.2");
  await tv.click("#options [data-back]");
  // Resuming asks for the screen again by itself once the player has shown they like it.
  await tv.evaluate(() => document.exitFullscreen());
  await until("out", async () => !(await full()));
  await tv.click("#resume");
  await until("and in again at Resume", full);
  await until("playing on", () => tv.evaluate(() => !window.sun.scene.view.paused));

  // ——— nothing is built late, nothing is left behind ———
  const count = () => tv.evaluate(() => { const s = window.sun.scene; return { missed: [...s.missed], meshes: s.meshes.size, canvases: document.querySelectorAll("canvas").length }; });
  assert.deepEqual((await count()).missed, [], "every model was ready before play");
  const first = await count();
  for (let i = 0; i < 4; i++) {
    await act({ do: "restart" });
    await sleep(slow(400));
  }
  assert.deepEqual(await count(), first, "starting over makes nothing anew");
  assert.deepEqual(errors, []);
  console.log("SUNBOUND screen smoke passed: fullscreen by button, key and Resume, in play with a phone linked; four window shapes; presets, single parts, Performance Mode, defaults; blade settings both ways; F3 numbers; true loading bar; no late models, nothing left after restarts");
} finally {
  await browser?.close();
  server.kill();
}

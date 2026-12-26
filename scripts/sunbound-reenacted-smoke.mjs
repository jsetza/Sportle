// Browser check for SUNBOUND, Reenacted. Tests only.
//   play:  the first minutes from an empty slot on a keyboard alone, at their real pace, both pictures
//          watched: the brake, the tow, the cutter, the berth, the bridge and the first fight on the quay.
//          Nothing is placed or skipped; the script does what the guide on the screen says.
//   slots: the two campaigns side by side: each keeps its own checkpoint through switches, a refresh
//          and a new room; skipping either picture leaves the same thing to do; a friend joins it.
//   node scripts/sunbound-reenacted-smoke.mjs [play|slots]
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { patientBrowser, slow } from "./patient.mjs";
const part = process.argv[2] || "both",
  port = String(32600 + (process.pid % 300)),
  base = "http://127.0.0.1:" + port,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ["src/server/index.ts"], { env: { ...process.env, HOST: "127.0.0.1", PUBLIC_ORIGIN: "https://sand.example", PORT: port, DATA_DIR: await mkdtemp(join(tmpdir(), "sunbound-r-")), SPORTLE_TEST: "1" }, stdio: ["ignore", "ignore", "inherit"] });
async function until(label, fn, ms = 15000) {
  const end = Date.now() + slow(ms);
  do {
    const a = await fn();
    if (a) return a;
    await sleep(40);
  } while (Date.now() < end);
  throw Error("Timeout: " + label);
}
let browser;
const errors = [];
async function display(name, at = "", viewport = { width: 960, height: 540 }) {
  const c = await browser.newContext({ viewport });
  await c.addInitScript(() => localStorage.getItem("pov-quality") ?? localStorage.setItem("pov-quality", "low"));
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(name + ": " + (e.stack || e)));
  p.on("console", (m) => m.type() === "error" && !/favicon|Failed to load resource/.test(m.text()) && errors.push(name + ": " + m.text()));
  // A second page drawn in software shares one thread with the first.
  await p.goto(base + "/sunbound?debug=1" + at, { timeout: slow(60_000) });
  if (!at) await p.waitForSelector("#title:visible");
  return p;
}
const look = (p) => p.evaluate(() => {
  const s = window.sun.scene, v = s.view;
  return v && { m: v.mission, stage: v.stage, st: v.st, phase: v.phase, x: v.x, z: v.z, yaw: s.yaw, hp: v.hp, props: v.props, guide: v.guide, prompt: v.prompt, reveal: v.reveal && !v.reveal.over ? v.reveal.id ?? "a picture" : null, campaign: v.campaign, foes: v.foes.map((f) => ({ x: f.x, z: f.z, s: f.s, k: f.k })), sub: v.sub };
});
/** Start a campaign from the title, and the room it was given. */
async function begin(p, slot) {
  const made = p.waitForResponse((r) => r.url().endsWith("/api/create"), { timeout: 4000 }).then((r) => r.json(), () => null);
  await p.click("#start");
  await p.waitForSelector("#campaigns:visible");
  await p.click("#slotGo_" + slot);
  return made;
}
const saved = (p) => p.evaluate(() => ["", "-reenacted"].map((k) => JSON.parse(localStorage.getItem("sunbound-save" + k) || "null")));
async function play() {
  const p = await display("player"), t0 = Date.now(), at = {}, seen = [], down = new Set();
  const hold = async (...want) => {
    for (const k of [...down]) if (!want.includes(k)) down.delete(k), await p.keyboard.up(k);
    for (const k of want) if (!down.has(k)) down.add(k), await p.keyboard.down(k);
  };
  const made = await begin(p, "reenacted");
  await until("the lift begins", async () => (await look(p))?.m === "r_lift", 25000);
  if (process.env.FROM) {
    // To look at one stage while writing this: not a test.
    const [mission, stage] = process.env.FROM.split(".");
    await fetch(base + "/api/sunbound/act?room=" + made.code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + made.credential }, body: JSON.stringify({ do: "test", campaign: "reenacted", mission, stage }) });
    await sleep(600);
  }
  let last = 0, first = null, done = false, said = "";
  while (!done) {
    const s = await look(p), now = Date.now(), key = s.m + "." + s.stage, g = s.guide;
    if (!(key in at)) (at[key] = Math.round((now - t0) / 1000)), console.log("  " + at[key] + " s", key);
    if (now - t0 > (Number(process.env.MOST) || 420) * 1000) throw Error("stuck at " + key + " " + s.st.toFixed(1) + " " + JSON.stringify([[s.x, s.z, s.yaw], g, s.prompt, s.props]));
    if (s.reveal) {
      if (!seen.includes(s.reveal)) seen.push(s.reveal);
      await hold();
      await sleep(60);
      continue;
    }
    first ??= (now - t0) / 1000;
    if (s.sub) said += s.sub + "\n";
    done = s.m === "r_quay" && !["step", "shutters"].includes(s.stage);
    const press = async (k, gap = 700) => { if (now - last > gap) (last = now), await p.keyboard.press(k); };
    const go = async (x, z, near) => {
      const d = Math.hypot(x - s.x, z - s.z), e = Math.atan2(Math.sin(Math.atan2(x - s.x, s.z - z) - s.yaw), Math.cos(Math.atan2(x - s.x, s.z - z) - s.yaw)), keys = [];
      if (d > 0.3 && Math.abs(e) > 0.09) keys.push(e > 0 ? "ArrowRight" : "ArrowLeft");
      if (d > near && Math.abs(e) < 0.6) keys.push("KeyW");
      await hold(...keys);
      return d <= near + 0.2 && Math.abs(e) < 0.3;
    };
    const foe = s.foes.filter((f) => !["dead", "broken", "down"].includes(f.s)).sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0];
    if (s.prompt?.act === "interact") await press("KeyE");
    if (!g || ["wait", "auto", "free"].includes(g.k)) await hold();
    else if (g.k === "steer") await hold(...(g.lean > 1 ? ["KeyD"] : g.lean < -1 ? ["KeyA"] : []));
    else if ((g.k === "fight" || g.k === "duel") && foe) (await go(foe.x, foe.z, 1.7)) && (await press(["KeyJ", "KeyL", "KeyK"][Math.floor(now / 900) % 3], 520));
    else if (g.to && g.at) await go(g.at[0], g.at[2], 0.35); // a corner on the way, not the thing itself
    else if (g.k === "cut" && g.at) (await go(g.at[0], g.at[2], 1.7)) && (await press(Math.abs(Math.sin(g.line ?? 0)) > 0.7 ? "KeyK" : "KeyL"));
    else if (g.at) await go(g.at[0], g.at[2], 0.5);
    else await hold();
    await sleep(30);
  }
  await hold();
  assert.ok(first < 20 * (process.env.CI ? 4 : 1), "something to do within " + first + " s of pressing Start");
  assert.deepEqual(seen.slice(0, 2), ["r_lift.open", "r_lift.survey"], "both pictures of the first mission were shown");
  const [o, r] = await saved(p);
  assert.equal(o, null, "nothing was written for the other campaign");
  assert.ok(r.done.r_lift && r.at.m === "r_quay", "the landing is saved, and the quay after it");
  console.log("SUNBOUND Reenacted play passed: first control after " + first.toFixed(1) + " s; pictures " + seen.join(", ") + "; past the first fight after " + Math.round((Date.now() - t0) / 1000) + " s");
  await p.close();
}
async function slots() {
  const p = await display("slots");
  const made = await begin(p, "reenacted");
  await until("the lift begins", async () => (await look(p))?.reveal === "r_lift.open", 25000);
  const { code, credential } = made;
  const act = (o) => fetch(base + "/api/sunbound/act?room=" + code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify(o) });
  // Each picture is passed over by itself, and what is left to do is the stage's own first step.
  const enter = (id) => until("Enter passes over " + id, async () => { const s = await look(p); if (s.reveal !== id) return true; await p.keyboard.press("Enter"); await sleep(slow(250)); return false; }, 9000);
  await enter("r_lift.open");
  await until("the brake is asked for", async () => { const s = await look(p); return s.stage === "brake" && s.guide?.k === "act"; });
  await until("Act pulls the brake", async () => { await p.keyboard.press("KeyE"); await sleep(slow(200)); return (await look(p)).props.brake !== undefined; });
  await until("the second picture", async () => (await look(p)).reveal === "r_lift.survey", 25000);
  await enter("r_lift.survey");
  await until("the needles are asked for", async () => { const s = await look(p); return s.stage === "trim" && s.guide?.k === "steer"; });
  await act({ do: "test", campaign: "reenacted", mission: "r_quay", stage: "count" });
  await until("a checkpoint on the quay", async () => (await saved(p))[1]?.at?.s === "count");
  const quit = async () => {
    await until("the pause menu", async () => { if (await p.locator("#quit").isVisible()) return true; await p.keyboard.press("Escape"); await sleep(slow(400)); return false; });
    await p.click("#quit");
    await p.waitForSelector("#title:visible");
  };
  const reen = JSON.stringify((await saved(p))[1].at);
  await quit();
  for (let turn = 0; turn < 2; turn++) {
    await begin(p, "original");
    await until("the original fall", async () => { const s = await look(p); return s.m === "ashes" && s.campaign !== "reenacted"; }, 25000);
    if (!turn) await act({ do: "test", campaign: "original", mission: "ashes", stage: "patrol" });
    await until("the original's checkpoint", async () => (await saved(p))[0]?.at?.s === "patrol");
    assert.equal(JSON.stringify((await saved(p))[1].at), reen, "the other slot is as it was");
    assert.equal((await saved(p))[0].c, undefined, "an original save carries no new name");
    if (turn) {
      await p.reload();
      await p.waitForSelector("#pauseScreen:visible");
      assert.equal((await look(p)).stage, "patrol");
    }
    await quit();
    await begin(p, "reenacted");
    await until("the quay again", async () => { const s = await look(p); return s.m === "r_quay" && s.stage === "count"; }, 25000);
    assert.equal((await saved(p))[0].at.s, "patrol");
    if (!turn) await quit();
  }
  // A friend comes into it: told which campaign it is, and nothing lands in their other slot.
  await act({ do: "party", open: true, name: "Mira" });
  const b = await display("friend", "&join=" + code, { width: 640, height: 360 });
  await b.waitForSelector("#partyDoor:visible");
  await b.fill("#partyName", "Ash");
  await b.click("#partyJoin");
  await b.waitForSelector("#partyLook:visible");
  assert.match(await b.locator("#partyLook").innerText(), /Reenacted/);
  await b.click("#partyJoin");
  await until("the friend is on the quay", async () => { const s = await look(b).catch(() => null); return s?.m === "r_quay" && s.campaign === "reenacted"; }, 25000);
  assert.equal((await saved(b))[0], null, "the friend's original slot is untouched");
  // Two pages drawn in software share one thread, and the friend has nothing left to show.
  await b.context().close();
  // A new room, as after a restart: both slots go on from the browser's own saves.
  await p.evaluate(() => sessionStorage.clear());
  await p.goto(base + "/sunbound?debug=1", { timeout: slow(60_000) });
  await p.waitForSelector("#title:visible");
  await begin(p, "reenacted");
  await until("the quay from the save", async () => { const s = await look(p); return s?.m === "r_quay" && s.stage === "count"; }, 25000);
  assert.equal((await saved(p))[0].at.s, "patrol");
  console.log("SUNBOUND Reenacted slots passed: both pictures skipped, two campaigns alternated twice, refresh, friend, new room");
}
try {
  await until("server", () => fetch(base + "/healthz").then((r) => r.ok, () => false));
  browser = patientBrowser(await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: process.env.SUNBOUND_GPU ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] : ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }));
  if (part !== "slots") await play();
  if (part !== "play") await slots();
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.kill();
}

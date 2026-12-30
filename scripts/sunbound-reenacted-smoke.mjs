// Browser check for SUNBOUND, Reenacted. Tests only.
//   play:  The Drop from an empty slot on a keyboard alone, at its real pace: the first shot, the two
//          raiders, the lock, the storm, the harbour guns, the landing, the hatch, and out onto the shore.
//          Nothing is placed or skipped; the script does what the guide on the screen says.
//   slots: the two campaigns side by side: each keeps its own checkpoint through switches, a refresh
//          and a new room; skipping either picture leaves the same thing to do; a friend joins it.
//   tower: Stormspire on a keyboard to High Orris, by the guide on the screen, with the page fetched
//          again half way through the push.
//   odd:   reduced motion with guidance and sound off; the map of Orris; the twin gun pointed with a
//          (synthetic) phone; the graphics context lost.
//   node scripts/sunbound-reenacted-smoke.mjs [play|tower|slots|odd]
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LOAD, freePort, patientBrowser, slow, steadyFetch as fetch, sunboundLook } from "./patient.mjs";
import { aim, cut, pairKatana } from "./sunbound-phone.mjs";
const part = process.argv[2] || "both",
  port = await freePort(),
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
  await sunboundLook(c);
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
  const q = v?.guide?.at && s.project(...v.guide.at);
  return v && { aim: q && [(q.x - 0.5) * 1.78, q.y - 0.5, q.d], heat: v.kit?.load ?? 0, vent: !!v.kit?.vent, army: !!v.army, m: v.mission, stage: v.stage, st: v.st, phase: v.phase, x: v.x, z: v.z, yaw: s.yaw, hp: v.hp, props: v.props, guide: v.guide, prompt: v.prompt, reveal: v.reveal && !v.reveal.over ? v.reveal.id ?? "a picture" : null, campaign: v.campaign, foes: v.foes.map((f) => ({ x: f.x, z: f.z, s: f.s, k: f.k })), sub: v.sub };
});
/** Start a campaign from the title, and the room it was given: null if the page has a room already, and goes on in it. */
async function begin(p, slot, fresh = true) {
  await p.click("#start");
  await p.waitForSelector("#campaigns:visible");
  // From the press that asks for the room, not before: a slow page takes seconds to get this far.
  const made = fresh ? p.waitForResponse((r) => r.url().endsWith("/api/create"), { timeout: slow(15_000) }).then((r) => r.json()) : null;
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
  await until("the drop begins", async () => (await look(p))?.m === "r_drop", LOAD);
  const live = Date.now();
  if (process.env.FROM) {
    // To look at one stage while writing this: not a test.
    const [mission, stage] = process.env.FROM.split(".");
    await fetch(base + "/api/sunbound/act?room=" + made.code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + made.credential }, body: JSON.stringify({ do: "test", campaign: "reenacted", mission, stage }) });
    await sleep(600);
  }
  let falls = 0, last = 0, first = null, ships = null, done = false;
  while (!done) {
    const s = await look(p), now = Date.now(), key = s.m + "." + s.stage, g = s.guide;
    if (!(key in at)) (at[key] = Math.round((now - t0) / 1000)), console.log("  " + at[key] + " s", key);
    if (now - t0 > (Number(process.env.MOST) || 420) * 1000) throw Error("stuck at " + key + " " + s.st.toFixed(1) + " " + JSON.stringify([[s.x, s.z, s.yaw], g, s.prompt, s.props]));
    // Shot down by the harbour guns: what anybody would do is try again.
    if (s.phase === "dead") {
      await hold();
      if (await p.locator("#again").isVisible()) falls++, console.log("  lost at " + key + ", again"), await p.click("#again");
      assert.ok(falls <= 2, "lost three times");
      await sleep(400);
      continue;
    }
    if (s.reveal) {
      if (!seen.includes(s.reveal)) seen.push(s.reveal);
      await hold();
      await sleep(60);
      continue;
    }
    // A gun is in hand from the first picture: the first shot is asked for at once.
    if (first === null) (await p.keyboard.press("Enter")), (first = (Date.now() - live) / 1000);
    ships ??= s.m === "r_drop" ? s.stage : null;
    done = s.m === "r_shore" && s.st > 2;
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
    else if (g.k === "aim") {
      const [x, y, d] = s.aim ?? [1, 0, 100], keys = [], near = Math.max(0.012, 4 / d);
      if (Math.abs(x) > near) keys.push(x > 0 ? "ArrowRight" : "ArrowLeft");
      if (Math.abs(y) > near) keys.push(y > 0 ? "ArrowDown" : "ArrowUp");
      await hold(...keys);
      if (Math.abs(x) < near * 3 && Math.abs(y) < near * 3 && !s.vent) await press("Enter", 90);
    } else if (g.k === "steer") await hold(...(g.lean > 1 ? ["KeyD"] : g.lean < -1 ? ["KeyA"] : []));
    else if ((g.k === "fight" || g.k === "duel") && foe) (await go(foe.x, foe.z, 1.7)) && (await press(["KeyJ", "KeyL", "KeyK"][Math.floor(now / 900) % 3], 520));
    else if (g.to && g.at) await go(g.at[0], g.at[2], 0.35); // a corner on the way, not the thing itself
    else if (g.k === "cut" && g.at) (await go(g.at[0], g.at[2], 1.7)) && (await press(Math.abs(Math.sin(g.line ?? 0)) > 0.7 ? "KeyK" : "KeyL"));
    else if (g.at) await go(g.at[0], g.at[2], 0.5);
    else await hold();
    await sleep(30);
  }
  await hold();
  assert.ok(first < 2 * (process.env.CI ? 4 : 1), "something to do " + first + " s after it began");
  assert.equal(ships, "contact", "no title, no briefing");
  assert.deepEqual(seen.filter((id) => id.startsWith("r_drop")), [], "nothing in the drop takes the gun away");
  const [o, r] = await saved(p);
  assert.equal(o, null, "nothing was written for the other campaign");
  assert.ok(r.done.r_drop && r.at.m === "r_shore", "the landing is saved, and the shore after it");
  console.log("SUNBOUND Reenacted play passed: first shot asked for " + first.toFixed(1) + " s after the drop began; lost and tried again " + falls + " times; on the shore after " + Math.round((Date.now() - t0) / 1000) + " s");
  await p.close();
}
/** Stormspire on a keyboard, from the first shadow to High Orris, at its own pace, by the guide on the screen. */
async function tower() {
  const p = await display("tower"), down = new Set(), at = {}, t0 = Date.now();
  const hold = async (...want) => {
    for (const k of [...down]) if (!want.includes(k)) down.delete(k), await p.keyboard.up(k);
    for (const k of want) if (!down.has(k)) down.add(k), await p.keyboard.down(k);
  };
  const made = await begin(p, "reenacted");
  await until("the drop begins", async () => (await look(p))?.m === "r_drop", LOAD);
  await fetch(base + "/api/sunbound/act?room=" + made.code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + made.credential }, body: JSON.stringify({ do: "test", campaign: "reenacted", mission: "r_shore", stage: "spirewake" }) });
  await until("the tower", async () => (await look(p)).stage === "spirewake", 25000);
  let falls = 0, last = 0, dodged = 0, traced = 0, reloaded = false, booms = 0, boom = false;
  for (;;) {
    const s = await look(p).catch(() => null);
    if (!s) { await sleep(100); continue; }
    const now = Date.now(), key = s.m + "." + s.stage, g = s.guide;
    if (!(key in at)) (at[key] = Math.round((now - t0) / 1000)), console.log("  " + at[key] + " s", key);
    if (s.m === "r_crown") break;
    if (now - t0 > slow(330) * 1000) throw Error("stuck at " + key + " " + s.st.toFixed(1) + " " + JSON.stringify([[s.x, s.z, s.yaw], g, s.prompt, s.props]));
    if (process.env.TRACE && now - traced > 2500) (traced = now), console.log("   ", Math.round((now - t0) / 1000), s.phase, "hp", Math.round(s.hp), [s.x - 30000, s.z + 14000, s.yaw].map((v) => v.toFixed(1)).join(" "), "sled", s.props.sled, "grips", s.props.grip0, s.props.grip1, s.props.tgrip, JSON.stringify([g?.k, g?.t, g?.what, g?.to, s.prompt?.t]), [...down].join());
    // The page fetched again half way: the same metres pushed, the same thing to do.
    if (!reloaded && s.stage === "spirepush" && s.props.catch >= 1) {
      reloaded = true;
      down.clear();
      await p.reload();
      await until("the sled where it was caught", async () => { const q = await look(p).catch(() => null); return q?.stage === "spirepush" && q.props.sled >= 10; }, 25000);
      if (await p.locator("#pauseScreen").isVisible()) await p.keyboard.press("Escape");
      continue;
    }
    if (await p.locator("#pauseScreen").isVisible()) { await p.keyboard.press("Escape"); await sleep(400); continue; }
    if (s.phase === "dead") {
      await hold();
      if (await p.locator("#again").isVisible()) falls++, console.log("  lost at " + key + ", again"), await p.click("#again");
      assert.ok(falls <= 8, "lost nine times");
      await sleep(400);
      continue;
    }
    if (s.props.boom !== undefined && !boom) booms++;
    boom = s.props.boom !== undefined;
    if (s.reveal) { await hold(); await sleep(60); continue; }
    const press = async (k, gap = 700) => { if (now - last > gap) (last = now), await p.keyboard.press(k); };
    const go = async (x, z, near, ...more) => {
      const d = Math.hypot(x - s.x, z - s.z), e = Math.atan2(Math.sin(Math.atan2(x - s.x, s.z - z) - s.yaw), Math.cos(Math.atan2(x - s.x, s.z - z) - s.yaw)), keys = [];
      if (d > 0.3 && Math.abs(e) > 0.09) keys.push(e > 0 ? "ArrowRight" : "ArrowLeft");
      // Out of something in any direction, without turning round first.
      if (d > near) { if (Math.cos(e) > 0.38) keys.push("KeyW"); else if (Math.cos(e) < -0.38) keys.push("KeyS"); if (Math.sin(e) > 0.38) keys.push("KeyD"); else if (Math.sin(e) < -0.38) keys.push("KeyA"); }
      await hold(...keys, ...(d > near ? more : []));
      return d <= near + 0.2 && Math.abs(e) < 0.3;
    };
    const foe = s.foes.filter((f) => !["dead", "broken", "down"].includes(f.s)).sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0], pushing = g?.k === "steer";
    if (s.prompt?.act === "interact" && s.prompt.t !== "Let go") await press("KeyE", 350);
    if (g?.k === "danger" && g.at) {
      // A dodge is what lets go of the bar.
      if ((g.t === 5 || /Let go/.test(g.t)) && now - dodged > 1200) (dodged = now), await go(g.at[0], g.at[2], 0.3), await p.keyboard.press("Space");
      await go(g.at[0], g.at[2], 0.4, "ShiftLeft");
    } else if (/Sidestep/.test(g?.t)) {
      await hold("KeyD");
      if (now - dodged > 1300) (dodged = now), await p.keyboard.press("Space");
    } else if (pushing) await hold("KeyW", ...(g.lean > 3 ? ["KeyD"] : g.lean < -3 ? ["KeyA"] : []));
    else if (!g || ["wait", "auto", "free"].includes(g.k)) await hold();
    else if (g.k === "cut" && g.at) (await go(g.at[0], g.at[2], 1.5)) && (await press(["KeyJ", "KeyL", "KeyK"][Math.floor(now / 900) % 3], 420));
    else if (foe && Math.hypot(foe.x - s.x, foe.z - s.z) < 4) (await go(foe.x, foe.z, 1.6)) && (await press(["KeyJ", "KeyL", "KeyK"][Math.floor(now / 900) % 3], 420));
    else if (g.at) await go(g.at[0], g.at[2], g.to ? 0.35 : 0.5);
    else await hold();
    await sleep(25);
  }
  await hold();
  const s = await look(p), [, r] = await saved(p);
  assert.equal(s.stage, "climb", "the flight to High Orris");
  assert.ok(reloaded && booms <= 1 + falls, "one detonation");
  assert.ok(r.done.r_shore && r.at.m === "r_crown", "the shore is done, once it has fallen and not before");
  console.log("SUNBOUND Reenacted tower passed in " + Math.round((Date.now() - t0) / 1000) + " s on a keyboard, page fetched again half way; lost and tried again " + falls + " times");
  await p.close();
}
async function slots() {
  const p = await display("slots");
  const made = await begin(p, "reenacted");
  await until("the drop begins", async () => (await look(p))?.m === "r_drop", LOAD);
  const { code, credential } = made;
  const act = (o) => fetch(base + "/api/sunbound/act?room=" + code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify(o) });
  const ask = async () => (await (await fetch(base + "/api/state?room=" + code, { headers: { Authorization: "Bearer " + credential } })).json()).state;
  // A picture is passed over by itself, and what is left to do is the stage's own next step.
  const enter = (id) => until("Enter passes over " + id, async () => { const s = await look(p); if (s.reveal !== id) return true; await p.keyboard.press("Enter"); await sleep(slow(250)); return false; }, 9000);
  await act({ do: "test", campaign: "reenacted", mission: "r_crown", stage: "claim", props: { sealed: 1, slot: 1, push: 0.1, rises: 0.1, cities: 6, cityAt: 0, city5: -9 } });
  // It lasts eleven seconds, and a slow page can need longer to have the city ready: once the game has
  // come to it, it is held at its first moment until the page shows it.
  await until("the picture from orbit", async () => {
    const r = (await ask()).reveal;
    if (r?.id === "r_crown.victory" && !r.over) await act({ do: "test", look: 0 });
    return (await look(p)).reveal === "r_crown.victory";
  }, 25000);
  await enter("r_crown.victory");
  await until("the record is next", async () => { const s = await look(p); return s.stage === "record" && !s.reveal; }, 25000);
  assert.equal((await saved(p))[1].war?.o, 1, "Orris is written down as taken");
  await act({ do: "test", campaign: "reenacted", mission: "r_shore", stage: "wall" });
  await until("a checkpoint on the shore", async () => (await saved(p))[1]?.at?.s === "wall");
  const quit = async () => {
    // Escape opens the menu and closes it too, and a slow page shows it late: pressed again only while the game itself is not paused.
    await until("the pause menu", async () => {
      if (await p.locator("#quit").isVisible()) return true;
      if (!(await ask()).paused) {
        await p.keyboard.press("Escape");
        await until("the game pauses", async () => (await ask()).paused, 6000).catch(() => {});
      }
      return false;
    }, 25000);
    await p.click("#quit");
    // If it hangs, say what was on the screen.
    await p.waitForSelector("#title:visible").catch(async (e) => {
      console.log("no title:", JSON.stringify(await p.evaluate(() => { const v = window.sun.scene.view; return [v?.phase, v?.paused, v?.mission, v?.stage, [...document.querySelectorAll(".screen")].filter((q) => !q.hidden).map((q) => q.id), document.querySelector("#error")?.textContent]; })));
      throw e;
    });
  };
  const reen = JSON.stringify((await saved(p))[1].at);
  await quit();
  for (let turn = 0; turn < 2; turn++) {
    await begin(p, "original", false);
    await until("the original fall", async () => { const s = await look(p); return s.m === "ashes" && s.campaign !== "reenacted"; }, LOAD);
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
    await begin(p, "reenacted", false);
    await until("the shore again", async () => { const s = await look(p); return s.m === "r_shore" && s.stage === "wall" && s.army; }, LOAD);
    assert.equal((await saved(p))[0].at.s, "patrol");
    if (!turn) await quit();
  }
  // A friend comes into it: told which campaign it is, and nothing lands in their other slot.
  await act({ do: "party", open: true, name: "Mira" });
  // Both pages are drawn on one thread here, and the host's has two armies in it: a small window while the friend's loads.
  await p.setViewportSize({ width: 320, height: 180 });
  const b = await display("friend", "&join=" + code, { width: 640, height: 360 });
  await b.waitForSelector("#partyDoor:visible");
  await b.fill("#partyName", "Ash");
  await b.click("#partyJoin");
  await b.waitForSelector("#partyLook:visible");
  assert.match(await b.locator("#partyLook").innerText(), /Reenacted/);
  await b.click("#partyJoin");
  await until("the friend is on the shore", async () => { const s = await look(b).catch(() => null); return s?.m === "r_shore" && s.campaign === "reenacted"; }, LOAD);
  assert.equal((await saved(b))[0], null, "the friend's original slot is untouched");
  // Two pages drawn in software share one thread, and the friend has nothing left to show.
  await b.context().close();
  // A new room, as after a restart: both slots go on from the browser's own saves.
  await p.evaluate(() => sessionStorage.clear());
  await p.goto(base + "/sunbound?debug=1", { timeout: slow(60_000) });
  await p.waitForSelector("#title:visible");
  await begin(p, "reenacted");
  await until("the shore from the save", async () => { const s = await look(p); return s?.m === "r_shore" && s.stage === "wall"; }, LOAD);
  assert.equal((await saved(p))[0].at.s, "patrol");
  console.log("SUNBOUND Reenacted slots passed: a picture skipped, two campaigns alternated twice, refresh, friend, new room");
}
async function odd() {
  // ——— everything turned down: reduced motion, no guidance, no sound, the lightest picture ———
  const c = await browser.newContext({ viewport: { width: 640, height: 360 }, reducedMotion: "reduce" });
  await c.addInitScript(() => {
    localStorage.setItem("pov-quality", "performance");
    localStorage.getItem("sunbound-options") ?? localStorage.setItem("sunbound-options", JSON.stringify({ over: { scale: 0.5, aa: false }, guide: "off", sfx: 0, music: 0, calm: true, shake: 0, flash: 0 }));
  });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push("quiet: " + (e.stack || e)));
  await p.goto(base + "/sunbound?debug=1", { timeout: slow(60_000) });
  await p.waitForSelector("#title:visible");
  const { code, credential } = await begin(p, "reenacted");
  const act = (o) => fetch(base + "/api/sunbound/act?room=" + code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify(o) });
  await until("the drop begins", async () => (await look(p))?.m === "r_drop", LOAD);
  await until("the gun fires with everything turned down", async () => { await p.keyboard.press("Enter"); return (await look(p)).heat > 0.02; });
  await sleep(1500);
  assert.equal(await p.locator("#guide").isVisible(), false, "guidance is off");
  for (const [mission, stage] of [["r_shore", "wall"], ["r_crown", "square"]]) {
    await act({ do: "test", campaign: "reenacted", mission, stage });
    await until(mission + " " + stage + " is drawn", async () => { const s = await look(p); return s.m === mission && s.stage === stage && s.army; }, LOAD);
    await sleep(800);
    assert.equal(await p.locator("#guide").isVisible(), false, "guidance stays off in " + stage);
  }
  // ——— the war map: Orris over Veyra, with what this save has done ———
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("sunbound-save-reenacted"));
    s.done = { r_drop: { t: 190, d: 0 }, r_shore: { t: 420, d: 1 } };
    localStorage.setItem("sunbound-save-reenacted", JSON.stringify(s));
    sessionStorage.clear();
  });
  await p.goto(base + "/sunbound?debug=1", { timeout: slow(60_000) });
  await p.waitForSelector("#title:visible");
  await p.click("#start");
  await p.click("#slotMap_reenacted");
  await p.waitForSelector("#orrisMap:visible");
  assert.ok((await p.locator("#orrisLine").innerText()).length > 10, "the map of Orris says something");
  assert.ok(await p.evaluate(() => { const m = document.querySelector("#orrisMap"), d = m.getContext("2d").getImageData(0, 0, m.width, m.height).data; const s = new Set(); for (let i = 0; i < d.length; i += 404) s.add(d[i] + "," + d[i + 1] + "," + d[i + 2]); return s.size > 20; }), "and is drawn");
  if (process.env.SUNBOUND_SHOTS) await p.setViewportSize({ width: 1280, height: 720 }), await sleep(300), await p.screenshot({ path: join(process.env.SUNBOUND_SHOTS, "orris-map.png") });
  assert.ok(await p.locator('[data-mission="r_crown"]').isEnabled());
  await c.close();

  // ——— the gun pointed with a phone (synthetic sensors): it turns, it fires, and the view stays where it was ———
  const tv = await display("tv", "", { width: 640, height: 360 });
  const made = tv.waitForResponse((r) => r.url().endsWith("/api/create")), paired = tv.waitForResponse((r) => r.url().includes("/api/pair"));
  await tv.click("#connect");
  const room = await (await made).json(), { pair } = await (await paired).json();
  const phone = await pairKatana(browser, base, room.code, pair, (q) => q.on("pageerror", (e) => errors.push("phone: " + (e.stack || e))));
  for (const way of ["down", "left"]) await cut(phone, way);
  await phone.click("#pTestDone");
  await phone.waitForSelector("#pPlay:visible");
  await fetch(base + "/api/sunbound/act?room=" + room.code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + room.credential }, body: JSON.stringify({ do: "test", campaign: "reenacted", mission: "r_drop", stage: "contact" }) });
  await until("the drop, with a phone", async () => (await look(tv))?.m === "r_drop", LOAD);
  await phone.waitForSelector("#pFire:visible");
  // The menu looks another way. The mission's own direction is taken with its first picture, not before it.
  await until("the drop's first picture", async () => Math.abs((await look(tv)).yaw) < 0.01);
  const v0 = await look(tv);
  await aim(phone, { right: 14 });
  await sleep(400);
  const v1 = await look(tv);
  assert.ok(Math.abs(v1.yaw - v0.yaw) < 0.01, "pointing the gun turned the view by " + (v1.yaw - v0.yaw));
  assert.ok(v1.heat < 0.02, "not fired yet");
  const box = await phone.locator("#pFire").boundingBox();
  assert.ok(box && box.width >= 44 && box.height >= 44, "the trigger is big enough for a thumb");
  await phone.locator("#pFire").dispatchEvent("pointerdown", { pointerId: 1, isPrimary: true, bubbles: true });
  await until("the phone's trigger fires the twin gun", async () => (await look(tv)).heat > 0.02);
  await phone.locator("#pFire").dispatchEvent("pointerup", { pointerId: 1, isPrimary: true, bubbles: true });
  // ——— the picture lost under the game, as when a laptop changes its graphics card ———
  await tv.evaluate(() => void (window.old = true));
  await tv.evaluate(() => document.querySelector("#view").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
  await sleep(300);
  await until("the same drop goes on after the page has fetched itself again", async () => { const s = await look(tv).catch(() => null); return s?.m === "r_drop" && !(await tv.evaluate(() => window.old)); }, LOAD);
  if (process.env.SUNBOUND_SHOTS) await tv.screenshot({ path: join(process.env.SUNBOUND_SHOTS, "lost.png") });
  console.log("SUNBOUND Reenacted odd passed: everything turned down, the map of Orris, the gun by phone, a lost picture came back");
}
try {
  await until("server", () => fetch(base + "/healthz").then((r) => r.ok, () => false));
  browser = patientBrowser(await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: process.env.SUNBOUND_GPU ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] : ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }));
  if (part === "both" || part === "play") await play();
  if (part === "both" || part === "tower") await tower();
  if (part === "both" || part === "slots") await slots();
  if (part === "both" || part === "odd") await odd();
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.kill();
}

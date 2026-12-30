// Browser check for SUNBOUND (synthetic katana sensors, tests only): hub card → title; pairing
// screen with QR, code and address; a phone pairs, matches the blade, passes the motion test and
// moves the blade on the menu; cuts, a held guard, a gun and a throw in the training grounds; the
// phone drops out, the game waits, the phone reloads and takes the blade back; keyboard and mouse
// fight without a phone, by click, by key and by gun; keys are changed; a question is answered by
// keys; the light in the Field of Mirrors burns; a mission checkpoint survives a refresh and
// Continue; settings persist. No page errors.
import { chromium } from "playwright";
import { LOAD, freePort, patientBrowser, slow, steadyFetch as fetch, sunboundLook } from "./patient.mjs";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { aim, calibrate, cut, pairKatana } from "./sunbound-phone.mjs";
// "phone" or "keys" runs one half, so the two can run side by side; no argument runs both.
const part = process.argv[2] || "both";
const port = await freePort(),
  base = "http://127.0.0.1:" + port,
  shots = process.env.SUNBOUND_SHOTS;
const server = spawn(process.execPath, ["src/server/index.ts"], {
  env: { ...process.env, HOST: "127.0.0.1", PUBLIC_ORIGIN: "https://sand.example", PORT: port, DATA_DIR: await mkdtemp(join(tmpdir(), "sportle-sunbound-")), SPORTLE_TEST: "1" },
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
let browser;
const errors = [];
const watch = (p, name) => {
  p.on("pageerror", (e) => errors.push(name + ": " + (e.stack || e)));
  p.on("console", (m) => {
    // Offline is only ever this test's own doing: the browser notes each try to connect meanwhile.
    if (m.type() !== "error" || /favicon|Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(m.text()) || /\/hub\.js/.test(m.location().url)) return;
    errors.push(name + " console: " + m.text());
  });
};
if (shots) await mkdir(shots, { recursive: true });
const shot = (p, name) => shots && p.screenshot({ path: join(shots, name + ".png") });
try {
  await until("server", () => fetch(base + "/healthz").then((r) => r.ok, () => false));
  browser = patientBrowser(
    await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: process.env.SUNBOUND_GPU ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] : ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }),
  );
  // ——— Hub: the card sits after River Rowing ———
  const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
  await sunboundLook(context);
  const tv = await context.newPage();
  watch(tv, "tv");
  let code, credential;
  const head = () => ({ "Content-Type": "application/json", Authorization: "Bearer " + credential });
  const state = async () => (await (await fetch(base + "/api/state?room=" + code, { headers: head() })).json()).state;
  const act = (o) => fetch(base + "/api/sunbound/act?room=" + code, { method: "POST", headers: head(), body: JSON.stringify(o) }).then((r) => r.json());
  const dummy = async () => (await state()).foes.find((f) => f.k === "dummy");
  const face = async () => { const d = await dummy(); await act({ do: "test", at: [d.x, d.z + 1.7], yaw: 0, pitch: 0 }); };
  // The server keeps an event for about a second, and a slow page can take longer than that to come
  // to rest after a cut. So what any look at the game has shown is remembered here, by event id.
  let seen = 0;
  const heard = new Map();
  const news = async () => {
    for (const e of (await state()).events) heard.set(e.id, e);
    return [...heard.values()].filter((e) => e.id > seen);
  };
  const mark = async () => {
    await news();
    seen = Math.max(seen, ...heard.keys());
  };
  const landed = (ms = 2500) => until("a hit", () => happened("hit"), ms).catch(() => false);
  /** Which way each cut since the last mark was read. */
  const cuts = async () => (await news()).filter((e) => ["swing", "draw"].includes(e.k)).map((e) => e.t);
  const settled = () => until("dummy settles", async () => (await dummy()).s !== "stagger", 4000);
  const kit = async () => (await state()).kit;
  const happened = async (k) => (await news()).some((e) => e.k === k);
  if (part !== "keys") {
  await tv.goto(base + "/unlimited");
  await tv.locator("#hubIntro").waitFor();
  await tv.keyboard.press("x");
  await tv.locator("#hubPick").waitFor();
  for (let i = 0; i < 15; i++) await tv.keyboard.press("ArrowRight");
  await tv.locator("#playSunbound.active").waitFor();
  if (shots) await sleep(2500);
  await shot(tv, "hub");
  await tv.keyboard.press("Enter");
  await tv.waitForURL(/\/sunbound$/);
  await tv.waitForSelector("#title:visible");
  assert.equal(await tv.locator("#continue").isVisible(), false, "nothing to continue yet");
  for (const id of ["start", "connect", "training", "settings"]) assert.ok(await tv.locator("#" + id).isVisible(), id);

  // ——— Pairing ———
  const created = tv.waitForResponse((r) => r.url().endsWith("/api/create")),
    paired = tv.waitForResponse((r) => r.url().includes("/api/pair"));
  await tv.click("#connect");
  ({ code, credential } = await (await created).json());
  const { pair: token } = await (await paired).json();
  await tv.waitForSelector("#qr:visible");
  assert.equal(await tv.locator("#pairCode").innerText(), code);
  assert.match(await tv.locator("#pairUrl").innerText(), /sand\.example\/sunbound\/phone/);
  assert.match(await tv.locator("#pairStatus").innerText(), /Waiting/);
  const phone = await pairKatana(browser, base, code, token, (p) => watch(p, "phone"));
  await tv.waitForFunction(() => /match this blade/.test(document.querySelector("#pairStatus").textContent));
  await shot(tv, "pairing");
  // The motion test hears real cuts and names them.
  // One that a slow page misread is made again, as the list on the phone asks for.
  await until("the motion test hears both cuts", async () => {
    for (const [k, dir] of [["down", "down"], ["side", "left"]]) if (!(await phone.locator(`#pTestList [data-t="${k}"].done`).count())) await cut(phone, dir);
    return (await phone.locator("#pTestList .done").count()) === 3;
  });
  await shot(phone, "phone-test");
  await phone.click("#pTestDone");
  await phone.waitForSelector("#pPlay:visible");
  await until("katana ready", async () => (await state()).phone === "ready");
  // The blade on the menu follows the hand, and only the blade: the view does not turn.
  const s0 = await state();
  await aim(phone, { right: 45 });
  await until("the blade follows on the menu", async () => { const s = await state(); return Math.hypot(...s.bq.map((q, i) => q - s0.bq[i])) > 0.25; }, 4000);
  assert.equal((await state()).yaw, s0.yaw, "moving the katana never turns the camera");
  await aim(phone, {}, { from: { right: 45 } });

  // ——— Combat with the phone ———
  await tv.click("#pairing [data-back]");
  await tv.click("#training");
  await until("training begins", async () => (await state()).stage === "ring", LOAD);
  await sleep(600);
  await face();
  for (const dir of ["left", "down", "right"]) {
    let struck = false;
    // A software-rendered page can swallow one cut: allow a second try, never a free pass.
    for (let n = 0; n < 3 && !struck; n++) {
      await mark();
      const swing = cut(phone, dir);
      struck = await landed();
      await swing;
      await settled();
    }
    assert.ok(struck, "a " + dir + " cut lands");
    const read = await cuts();
    assert.ok(read.includes(dir), "a " + dir + " cut was read as " + (read.join(", ") || "nothing"));
  }
  assert.equal((await state()).input, "phone");
  // How the katana is linked is always in sight on the display, and on the phone.
  await tv.waitForFunction(() => /Katana (linked|slow)\s+\d+ ms\s+\d+ readings/.test(document.querySelector("#linkChip").textContent));
  assert.match(await phone.locator("#pLink").innerText(), /\d+ ms/);
  // A blade held across the body is a guard; at rest it is not.
  await aim(phone, { right: 72, up: 0 });
  await until("held blade guards", async () => (await state()).guard, 4000);
  await aim(phone, {}, { from: { right: 72 } });
  await until("guard drops", async () => !(await state()).guard, 4000);
  // Touch: the look pad turns the view, the stick walks.
  const pad = await phone.locator("#pLook").boundingBox(),
    stick = await phone.locator("#pStick").boundingBox();
  // A drag made while the game waits for a slow phone turns nothing, as for a player, who drags again.
  let turned = false;
  for (let n = 0; n < 3 && !turned; n++) {
    await until("playing before the look pad", async () => !(await state()).paused, 9000);
    const y0 = (await state()).yaw;
    await phone.mouse.move(pad.x + 60, pad.y + 80);
    await phone.mouse.down();
    await phone.mouse.move(pad.x + 120, pad.y + 80, { steps: 4 });
    await phone.mouse.up();
    turned = await until("look pad turns the view", async () => (await state()).yaw - y0 > 0.2, 4000).catch(() => false);
  }
  assert.ok(turned, "look pad turns the view");
  const p0 = await state();
  await phone.mouse.move(stick.x + 80, stick.y + 80);
  await phone.mouse.down();
  await phone.mouse.move(stick.x + 80, stick.y + 140, { steps: 4 });
  await until("the stick walks", async () => { const s = await state(); return Math.hypot(s.x - p0.x, s.z - p0.z) > 1; }, 6000);
  await phone.mouse.up();
  await shot(phone, "phone-play");
  await shot(tv, "training");

  await phone.locator("#pMore").dispatchEvent("pointerdown");
  await phone.click("#pPoses");
  await phone.locator("#pPoseList button", { hasText: "Bow" }).click();
  await until("the phone's list strikes a pose", async () => (await state()).pose?.k === "bow", 6000);
  assert.ok(await phone.locator("#pPoseList").isHidden());
  // ——— A gun and a throw from the phone ———
  await phone.click('[data-b="arm"]');
  // Pointing is measured from how the phone is held once the gun is up.
  await until("Weapon brings up the Sandglass", async () => { const k = await kit(); return k.arm === "glass" && !k.swap; }, 6000);
  await phone.waitForSelector("#pGun:visible");
  const facing = (await state()).yaw;
  await aim(phone, { right: 22 });
  await until("the phone points the gun", async () => (await kit()).off[0] > 0.15, 4000);
  assert.equal((await state()).yaw, facing, "and pointing never turns the view");
  assert.equal((await kit()).arm, "glass", "waving a gun about is not a cut");
  await mark();
  await phone.click("#pFire", { delay: 150 });
  await until("Fire fires", () => happened("fire"), 6000);
  await phone.click("#pAim");
  await until("Aim raises it", async () => (await kit()).aim > 0.9, 6000);
  await shot(phone, "phone-gun");
  await shot(tv, "phone-aim");
  await phone.click("#pAim");
  await aim(phone, {}, { from: { right: 22 } });
  await mark();
  const lob = await phone.locator("#pThrow").boundingBox();
  await phone.mouse.move(lob.x + lob.width / 2, lob.y + lob.height / 2);
  await phone.mouse.down();
  await until("held, Throw shows where", async () => (await kit()).arc, 6000);
  assert.ok(!(await happened("throw")), "and nothing has left the hand");
  await shot(tv, "phone-arc");
  await phone.mouse.up();
  await until("let go, it flies", () => happened("throw"), 6000);
  await until("a real cut brings the sword back", async () => { await cut(phone, "left"); await sleep(slow(200)); return (await kit()).arm === "blade"; }, 9000);
  await phone.waitForSelector("#pGun", { state: "hidden" });

  // ——— The katana drops out, then comes back ———
  await phone.evaluate(() => (window.sbStop = true));
  await phone.context().setOffline(true);
  await until("the game waits", async () => { const s = await state(); return s.paused && s.lost; }, 9000);
  await tv.waitForSelector("#pauseScreen:visible");
  assert.match(await tv.locator("#pauseTitle").innerText(), /slipped/);
  await phone.context().setOffline(false);
  await phone.reload();
  await phone.click("#pConnect");
  await calibrate(phone);
  await phone.click("#pTestDone");
  await until("the blade is taken back", async () => { const s = await state(); return s.phone === "ready" && !s.paused && !s.lost; }, 9000);
  await face();
  await sleep(300);
  let again = false;
  for (let n = 0; n < 3 && !again; n++) {
    await mark();
    const swing = cut(phone, "left");
    again = await landed();
    await swing;
  }
  assert.ok(again, "a cut lands after reconnecting");
  // A choice answered with the blade: one cut picks, the same cut again swears it.
  await act({ do: "test", mission: "master", stage: "oath" });
  await tv.waitForSelector("#choice:visible");
  await until("a cut picks", async () => { await cut(phone, "left"); await sleep(slow(250)); const s = await state(); return s.choice?.on === -1 || !s.choice; }, 9000);
  await shot(tv, "choice");
  await until("the same cut swears", async () => { if (!(await state()).choice) return true; await cut(phone, "left"); await sleep(slow(250)); return false; }, 9000);
  await until("the answer is saved", async () => /"oath":"return"/.test((await state()).save));
  // The same question by the phone's own buttons: they name the answers; one tap picks, the same again swears.
  await act({ do: "test", mission: "training", stage: "ring" });
  await phone.waitForSelector("#pChoice", { state: "hidden" });
  await act({ do: "test", mission: "master", stage: "oath" });
  await phone.waitForSelector("#pChoice:visible");
  const other = phone.locator('[data-answer="right"]');
  assert.ok((await other.textContent()).trim().length > 2, "the button names its answer");
  await other.tap();
  await until("a tap picks", async () => (await state()).choice?.on === 1, 5000);
  await sleep(700);
  await other.tap();
  await until("the same tap swears", async () => !(await state()).choice, 5000);
  await until("the tapped answer is saved", async () => { const s = (await state()).save; return /"oath":"/.test(s) && !/"oath":"return"/.test(s); });
  await act({ do: "test", mission: "training", stage: "ring" });
  await until("back in the ring", async () => (await state()).stage === "ring");
  // Pause from the phone, resume from the phone.
  await phone.click("#pMenu");
  await until("phone pauses", async () => (await state()).paused);
  await phone.click("#pResume");
  await until("phone resumes", async () => !(await state()).paused);

  // The phone goes for good: the world waits for it, and the display can carry on alone.
  await phone.close();
  await until("the world waits for the phone", async () => { const s = await state(); return s.phone === "away" && s.paused && s.lost; }, 9000);
  await tv.waitForSelector("#pauseScreen:visible");
  await tv.click("#resume");
  await until("resumed by the display", async () => !(await state()).paused);
  await tv.waitForSelector("#pauseScreen", { state: "hidden" });
  assert.deepEqual(errors, []);
  console.log("SUNBOUND phone smoke passed: hub, pairing, motion test, cuts, guard, touch, a gun, a throw, drop-out and return");
  }
  if (part !== "phone") {
  // ——— Keyboard and mouse, no phone, in a room of its own ———
  seen = 0;
  heard.clear();
  await tv.goto(base + "/sunbound");
  await tv.evaluate(() => { sessionStorage.clear(); localStorage.removeItem("sunbound-save"); });
  await tv.reload();
  await tv.waitForSelector("#training:visible");
  // The war map: points earned are spent, unearned blades stay shut, and it is all kept.
  await tv.evaluate(() => localStorage.setItem("sunbound-save", JSON.stringify({ v: 1, done: { ashes: { t: 400, d: 0 } }, at: null, echoes: [] })));
  await tv.reload();
  // Two campaigns, side by side; nothing of one is in the other.
  await tv.click("#start");
  await tv.waitForSelector("#campaigns:visible");
  assert.match(await tv.locator("#slotNext_original").innerText(), /Next: .*1 of 19/);
  assert.match(await tv.locator("#slotNext_reenacted").innerText(), /^Next: A Hundred Going In$/);
  assert.equal(await tv.locator("#slotMap_reenacted").isVisible(), false);
  await shot(tv, "campaigns");
  await tv.click("#slotMap_original");
  await tv.waitForSelector("#missions:visible");
  assert.ok(await tv.locator('[data-mission="horizon"]').isEnabled());
  assert.ok(await tv.locator('[data-mission="banners"]').isDisabled());
  assert.ok(await tv.locator('[data-blade="dusk"]').isDisabled());
  await tv.click('[data-skill="riposte"]');
  assert.equal(await tv.locator('[data-skill="riposte"]').getAttribute("aria-pressed"), "true");
  assert.ok(await tv.locator('[data-skill="breath"]').isDisabled(), "one point, one skill");
  assert.match(await tv.locator("#warMap").getAttribute("aria-label"), /Southern Sand Ocean: free/);
  await shot(tv, "warmap");
  await tv.reload();
  await tv.waitForSelector("#title:visible");
  assert.deepEqual(await tv.evaluate(() => JSON.parse(localStorage.getItem("sunbound-save")).skills), ["riposte"]);
  await tv.evaluate(() => localStorage.removeItem("sunbound-save"));
  await tv.reload();
  await tv.waitForSelector("#training:visible");
  // Comfort and difficulty.
  await tv.click("#settings");
  await tv.selectOption("#optLevel", "story");
  await tv.selectOption("#optFlash", "0");
  await tv.fill("#optShake", "0");
  await tv.click("#options [data-back]");
  const opened = tv.waitForResponse((r) => r.url().endsWith("/api/create"));
  await tv.click("#training");
  ({ code, credential } = await (await opened).json());
  await until("training begins", async () => (await state()).stage === "ring", LOAD);
  await tv.waitForSelector("#title", { state: "hidden" });
  assert.equal((await state()).level, "story", "difficulty reaches the server");
  const k0 = await state();
  await tv.keyboard.down("KeyS");
  await until("S walks back", async () => { const s = await state(); return Math.hypot(s.x - k0.x, s.z - k0.z) > 0.8; }, 6000);
  await tv.keyboard.up("KeyS");
  await face();
  await sleep(300);
  let keyed = false;
  for (let n = 0; n < 3 && !keyed; n++) {
    await mark();
    await tv.keyboard.press("KeyJ");
    keyed = await landed();
  }
  assert.ok(keyed, "a keyboard cut lands");
  assert.equal((await state()).input, "keys");
  // A click cuts by itself, before it is let go. Placing the pointer turns the view, so face the post after it.
  await tv.mouse.move(560, 240);
  await sleep(slow(200));
  let clicked = false;
  for (let n = 0; n < 4 && !clicked; n++) {
    await settled();
    await face();
    await sleep(slow(200));
    await mark();
    await tv.mouse.down();
    clicked = await landed();
    await tv.mouse.up();
  }
  assert.ok(clicked, "a click cuts, with the button still down");
  // A flick to one side as it is clicked cuts that way.
  let flicked = false;
  for (let n = 0; n < 6 && !flicked; n++) {
    await tv.mouse.move(600, 240);
    await sleep(slow(500));
    await mark();
    await tv.mouse.move(500, 240, { steps: 3 });
    await tv.mouse.down();
    await tv.mouse.up();
    flicked = await until("a cut to the left", async () => (await cuts()).includes("left"), 1500).catch(() => false);
  }
  assert.ok(flicked, "a flick aims the cut");
  await tv.mouse.down({ button: "right" });
  await until("right button guards", async () => (await state()).guard, 4000);
  await tv.mouse.up({ button: "right" });
  // A gun: its key, a click to fire, the right button to aim, a cutting key for the sword again.
  await tv.keyboard.press("Digit2");
  await until("2 takes the Sandglass", async () => (await kit()).arm === "glass", 6000);
  await mark();
  await tv.mouse.down();
  await until("a click fires", () => happened("fire"), 6000);
  await tv.mouse.up();
  await tv.mouse.down({ button: "right" });
  await until("right button aims", async () => (await kit()).aim > 0.9, 6000);
  await shot(tv, "aim");
  await tv.mouse.up({ button: "right" });
  await tv.keyboard.press("KeyJ");
  await until("a cut brings the sword back", async () => (await kit()).arm === "blade", 6000);
  // Cameras, poses, a photograph and a look back.
  const view = () => tv.evaluate(() => document.getElementById("optView").value);
  await tv.keyboard.press("KeyY");
  assert.equal(await view(), "first", "Y changes the camera, from the one that chooses for itself");
  const cameras = await tv.evaluate(() => document.getElementById("optView").options.length);
  for (let i = 1; i < cameras; i++) await tv.keyboard.press("KeyY");
  assert.equal(await view(), "auto", "and round to it again");
  await until("in the open they are seen from behind", () => tv.evaluate(() => document.body.classList.contains("outside")), 6000);
  await settled();
  await until("the cut is over: nobody poses in the middle of one", async () => !(await state()).sw, 4000);
  await tv.keyboard.down("KeyB");
  await tv.mouse.move(600, 200);
  await tv.mouse.move(600, 330, { steps: 4 });
  await sleep(slow(150));
  await shot(tv, "poses");
  const y1 = (await state()).yaw;
  await tv.keyboard.up("KeyB");
  await until("the wheel strikes a pose", async () => (await state()).pose, 6000);
  assert.ok(Math.abs((await state()).yaw - y1) < 0.02, "pointing at a pose never turns the view");
  await tv.keyboard.press("KeyJ");
  await until("a cut ends it", async () => !(await state()).pose, 6000);
  await tv.keyboard.press("KeyP");
  await tv.waitForSelector("#photo:visible");
  await until("alone, the world waits for the picture", async () => (await state()).paused, 6000);
  await tv.selectOption("#phPose", "bow");
  const [picture] = await Promise.all([tv.waitForEvent("download"), tv.click("#phTake")]);
  assert.equal(picture.suggestedFilename(), "sunbound.png");
  await shot(tv, "photo");
  // The answer to "go on" is held back, as a slow line would: Escape in that moment still counts.
  let answered = false;
  await tv.route(/\/resume(\?|$)/, async (r) => {
    const response = await r.fetch();
    await sleep(slow(700));
    await r.fulfill({ response });
    answered = true;
  });
  await tv.click("#phBack");
  await until("and goes on after it", async () => !(await state()).paused, 6000);
  await tv.keyboard.press("Escape");
  await tv.waitForSelector("#pauseScreen:visible");
  await tv.click("#pauseReplay");
  await tv.waitForSelector("#replay:visible");
  // The late answer comes while the replay is open, and never closes it. (Let go of the route only after it: a held request let go of is sent twice.)
  await until("the held answer comes", () => answered, 9000);
  await tv.unroute(/\/resume(\?|$)/);
  await sleep(slow(3600));
  assert.ok(await tv.isVisible("#replay"), "a late answer never closes the replay");
  await tv.selectOption("#rpAngle", "orbit");
  await tv.fill("#rpAt", "0.98");
  await shot(tv, "replay");
  const [clip] = await Promise.all([tv.waitForEvent("download", { timeout: slow(60000) }), tv.click("#rpSave")]);
  assert.match(clip.suggestedFilename(), /^sunbound\.(webm|mp4)$/);
  // From so near the end it lasts a moment: it was over before the recorder had begun, and no file came.
  assert.ok((await stat(await clip.path())).size > 1000, "even a very short clip has a picture in it");
  await tv.keyboard.press("Escape");
  await tv.waitForSelector("#pauseScreen:visible");
  await tv.click("#resume");
  await tv.waitForSelector("#pauseScreen", { state: "hidden" });
  await until("playing on before the map", async () => !(await state()).paused);
  // The map opens and shuts by key, and shuts by mouse.
  await tv.keyboard.press("KeyM");
  await tv.waitForSelector("#mapScreen:visible");
  await tv.keyboard.press("KeyM");
  await tv.waitForSelector("#mapScreen", { state: "hidden" });
  await tv.keyboard.press("KeyM");
  await tv.waitForSelector("#mapScreen:visible");
  await tv.click("#mapClose");
  await tv.waitForSelector("#mapScreen", { state: "hidden" });
  assert.equal((await state()).paused, false, "back in play");
  await tv.keyboard.press("Escape");
  await tv.waitForSelector("#pauseScreen:visible");
  await until("Escape pauses", async () => (await state()).paused);
  await shot(tv, "pause");
  // Changing a key: the page says what it is now, and who lost it, and the game obeys.
  await tv.click("#pauseKeys");
  await tv.waitForSelector("#keysScreen:visible");
  await tv.click('[data-key="dodge0"]');
  await tv.keyboard.press("KeyT");
  assert.match(await tv.locator("#keysSaid").innerText(), /is now T\. Use discipline has no key now\./);
  await tv.click('[data-key="ability0"]');
  await tv.keyboard.press("Escape");
  assert.match(await tv.locator("#keysSaid").innerText(), /Left as it was/);
  assert.ok(await tv.locator("#keysScreen").isVisible(), "Escape here is only a no");
  await tv.click('[data-key="ability0"]');
  await tv.locator("#keysSaid").click({ button: "middle" });
  assert.equal(await tv.locator('[data-key="ability0"]').innerText(), "Middle click");
  await shot(tv, "keys");
  await tv.click("#keysBack");
  await tv.waitForSelector("#pauseScreen:visible");
  await tv.click("#resume");
  await tv.waitForSelector("#pauseScreen", { state: "hidden" });
  await until("resumed", async () => !(await state()).paused);
  await mark();
  // Standing still that key jumps; on the move it dodges.
  await tv.keyboard.down("KeyA");
  await until("the new key dodges", async () => { await tv.keyboard.press("KeyT"); await sleep(slow(250)); return happened("dodge"); }, 9000);
  await tv.keyboard.up("KeyA");
  await tv.keyboard.press("Escape");
  await tv.waitForSelector("#pauseScreen:visible");
  await tv.click("#pauseKeys");
  await tv.click("#keysReset");
  assert.equal(await tv.locator('[data-key="dodge0"]').innerText(), "Space");
  await tv.click("#keysBack");
  await tv.click("#pauseSettings");
  await tv.check("#optDiag");
  await shot(tv, "settings");
  await tv.click("#options [data-back]");
  await tv.click("#quit");
  await tv.waitForSelector("#title:visible");

  // ——— Lessons: they open, and any of them can be passed over ———
  await tv.click("#lessons");
  await until("the first lesson", async () => (await state()).stage === "walk", LOAD);
  await tv.waitForSelector("#title", { state: "hidden" });
  await until("Enter passes it over", async () => { await tv.keyboard.press("Enter"); await sleep(slow(250)); return (await state()).stage !== "walk"; }, 9000);
  await tv.keyboard.press("Escape");
  await tv.waitForSelector("#pauseScreen:visible");
  assert.ok(await tv.locator("#skipLesson").isVisible());
  await tv.click("#quit");
  await tv.waitForSelector("#title:visible");

  // ——— The campaign, a fight, and a save that survives a refresh ———
  await tv.click("#start");
  await tv.click("#slotGo_original");
  await until("the campaign starts", async () => (await state()).stage === "fall", LOAD);
  await act({ do: "test", mission: "ashes", stage: "patrol" });
  await until("a checkpoint", async () => (await state()).stage === "patrol");
  await until("a search party", async () => (await state()).foes.length >= 3, 15000);
  const foe = (await state()).foes[0];
  await act({ do: "test", at: [foe.x, foe.z + 1.8], yaw: 0, pitch: 0 });
  await until("steel meets the search party", async () => {
    await tv.keyboard.press(["KeyJ", "KeyL", "KeyK"][Math.floor(Math.random() * 3)]);
    const s = await state(),
      near = s.foes.filter((f) => f.s !== "dead").sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0];
    if (!near || s.foes.some((f) => f.s === "dead")) return true;
    if (Math.hypot(near.x - s.x, near.z - s.z) > 2.2) await act({ do: "test", at: [near.x, near.z + 1.7], yaw: 0, pitch: 0, hp: 100 });
    await sleep(300);
    return false;
  }, 40000);
  await shot(tv, "patrol");
  // A question: arrow keys pick, Enter swears.
  await act({ do: "test", mission: "master", stage: "oath" });
  await tv.waitForSelector("#choice:visible");
  await until("an arrow key picks", async () => { await tv.keyboard.press("ArrowRight"); await sleep(slow(300)); return (await state()).choice?.on === 1; }, 9000);
  await tv.keyboard.press("ArrowLeft");
  await until("and picks again", async () => (await state()).choice?.on === -1, 6000);
  await until("Enter swears", async () => { if (!(await state()).choice) return true; await tv.keyboard.press("Enter"); await sleep(slow(300)); return false; }, 9000);
  await until("the answer is saved", async () => /"oath":"return"/.test((await state()).save));
  // The Field of Mirrors: in the open its light finds you and burns; with the eye broken it goes dark.
  await act({ do: "test", mission: "mirrors", stage: "glare" });
  await until("the light is on", async () => (await state()).beam?.on > 0.5, 15000);
  await until("it burns", async () => { await act({ do: "test", at: [1710, -573], hp: 100, beam: { mode: "hunt", x: 1711, z: -573, on: 1 } }); await sleep(slow(120)); return (await state()).burn > 0.5; }, 9000);
  await shot(tv, "light");
  await act({ do: "test", mission: "mirrors", stage: "eye" });
  await until("the eye opens and shuts", async () => ["open", "burn"].includes((await state()).beam?.k), 20000);
  await shot(tv, "eye");
  await act({ do: "test", mission: "ashes", stage: "patrol" });
  await until("back with the search party", async () => (await state()).stage === "patrol");
  const saved = await until("a local save", () => tv.evaluate(() => { const s = JSON.parse(localStorage.getItem("sunbound-save") || "null"); return s?.at?.m === "ashes" && s; }));
  await tv.reload();
  await tv.waitForSelector("#pauseScreen:visible");
  assert.equal((await state()).stage, "patrol", "a refresh takes the same room back, paused");
  await tv.click("#quit");
  await tv.waitForSelector("#title:visible");
  // A brand new room (as after a server restart) continues from the browser's save.
  await tv.evaluate(() => sessionStorage.clear());
  await tv.reload();
  await tv.waitForSelector("#continue:visible");
  await shot(tv, "title");
  const next = tv.waitForResponse((r) => r.url().endsWith("/api/create"));
  await tv.click("#continue");
  const fresh = await (await next).json();
  const other = async () => (await (await fetch(base + "/api/state?room=" + fresh.code, { headers: { Authorization: "Bearer " + fresh.credential } })).json()).state;
  await until("Continue restores the checkpoint", async () => { const s = await other(); return s.mission === "ashes" && s.stage === saved.at.s; }, LOAD);
  assert.ok(await tv.locator("#diag").isVisible(), "settings persist: diagnostics still on");
  await until("diagnostics read out", async () => /ms/.test(await tv.locator("#diag").innerText()));
  assert.deepEqual(errors, []);
  console.log("SUNBOUND keyboard smoke passed: walking, cuts by key, click and flick, guard, a gun, cameras, poses, a photograph, a replay clip, map, pause, changed keys, settings, a fight, a question, the light, save after refresh, Continue");
  }
} catch (e) {
  if (errors.length) console.error("Page errors:\n" + errors.join("\n"));
  throw e;
} finally {
  await browser?.close();
  server.kill();
}

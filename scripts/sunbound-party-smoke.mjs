// Browser check for SUNBOUND with friends (synthetic katana sensors, tests only). Two display
// pages in separate browser contexts and one phone, over the real server: open a party, join by
// link, pair the friend's own phone, play in one world, see each other, pause rules, a refresh, a
// wrong code, a closed door, removal; and the game's own web address. No page errors.
import { chromium } from "playwright";
import { LOAD, freePort, patientBrowser, slow, steadyFetch as fetch, sunboundLook } from "./patient.mjs";
import { spawn } from "node:child_process";
import { request } from "node:http";
import assert from "node:assert/strict";
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cut, pairKatana } from "./sunbound-phone.mjs";
const port = await freePort(),
  base = "http://127.0.0.1:" + port,
  own = "https://sun.example",
  shots = process.env.SUNBOUND_SHOTS;
const server = spawn(process.execPath, ["src/server/index.ts"], {
  env: { ...process.env, HOST: "127.0.0.1", PUBLIC_ORIGIN: "https://sand.example", SUNBOUND_ORIGIN: own, PORT: port, DATA_DIR: await mkdtemp(join(tmpdir(), "sportle-sunparty-")), SPORTLE_TEST: "1" },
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
/** Ask the server for a page as if it had been reached by that name. */
const by = (host, path, o = {}) =>
  new Promise((ok, no) => {
    const q = request({ host: "127.0.0.1", port, path, method: o.method || "GET", headers: { ...o.headers, host } }, (r) => {
      const parts = [];
      r.on("data", (d) => parts.push(d));
      r.on("end", () => ok({ status: r.statusCode, headers: r.headers, body: Buffer.concat(parts) }));
    });
    q.on("error", no);
    q.end(o.body);
  });
let browser;
const errors = [];
const watch = (p, name) => {
  p.on("pageerror", (e) => errors.push(name + ": " + (e.stack || e)));
  p.on("console", (m) => {
    if (m.type() !== "error" || /favicon|Failed to load resource/.test(m.text())) return;
    // Only HTTP is answered for the made-up address, so a WebSocket there must fail; the page goes on without.
    if (name === "own address" && m.text().startsWith("WebSocket connection to 'wss://sun.example/")) return;
    errors.push(name + " console: " + m.text());
  });
};
if (shots) await mkdir(shots, { recursive: true });
const shot = (p, name) => shots && p.screenshot({ path: join(shots, name + ".png") });
try {
  await until("server", () => fetch(base + "/healthz").then((r) => r.ok, () => false));
  // ——— Its own address ———
  const front = await by("sun.example", "/");
  assert.equal(front.status, 200);
  assert.match(front.body.toString(), /<title>SUNBOUND/);
  assert.match((await by("sun.example", "/phone")).body.toString(), /id="pRoom"/);
  assert.equal((await by("sun.example", "/bowling")).headers.location, "https://sand.example/bowling");
  assert.equal((await by("sun.example", "/sunbound.css")).status, 200);
  assert.doesNotMatch((await by("sand.example", "/")).body.toString(), /<title>SUNBOUND/, "Sportle's front page is still Sportle's");
  const made = (origin) => by("sun.example", "/api/create", { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ game: "sunbound" }) });
  assert.equal((await made(own)).status, 200);
  assert.notEqual((await made("https://elsewhere.example")).status, 200, "other sites can't make rooms");

  browser = patientBrowser(
    await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: process.env.SUNBOUND_GPU ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] : ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }),
  );
  const display = async (name) => {
    const c = await browser.newContext({ viewport: { width: 960, height: 540 }, permissions: ["clipboard-read", "clipboard-write"] });
    await sunboundLook(c);
    const p = await c.newPage();
    watch(p, name);
    return p;
  };
  const [a, b] = await Promise.all([display("host"), display("friend")]);

  // ——— Hosting ———
  await a.goto(base + "/sunbound");
  await a.waitForFunction(() => !document.querySelector("#moved").hidden);
  assert.equal(await a.locator("#movedTo").innerText(), "sun.example");
  const created = a.waitForResponse((r) => r.url().endsWith("/api/create"));
  await a.click("#friends");
  await a.fill("#partyName", "Mira");
  await a.click("#partyHost");
  const { code, credential } = await (await created).json();
  await a.waitForSelector("#partyInvite:visible");
  assert.equal(await a.locator("#partyShown").innerText(), code);
  assert.equal(await a.locator("#partyUrl").innerText(), "sun.example");
  await a.click("#partyCopy");
  assert.equal(await a.evaluate(() => navigator.clipboard.readText()), own + "/?join=" + code);
  const ask = async (key) => (await (await fetch(base + "/api/state?room=" + code, { headers: { Authorization: "Bearer " + key } })).json()).state;
  const act = (o) => fetch(base + "/api/sunbound/act?room=" + code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify(o) }).then((r) => r.json());

  // ——— Joining ———
  await b.goto(base + "/sunbound");
  await b.click("#friends");
  await b.fill("#partyCode", "ZZZZZZ");
  await b.click("#partyJoin");
  await b.waitForFunction(() => /No game has that code/.test(document.querySelector("#error").textContent));
  await b.goto(base + "/sunbound?join=" + code);
  await b.waitForSelector("#partyDoor:visible");
  assert.equal(await b.inputValue("#partyCode"), code);
  await shot(b, "party-join");
  await b.fill("#partyName", "Ash <b>");
  // Which campaign it is comes first; joining is the press after that.
  await b.click("#partyJoin");
  await b.waitForSelector("#partyLook:visible");
  assert.match(await b.locator("#partyLook").innerText(), /^Mira is playing Original: The Shattered Dominion/);
  assert.equal(await a.locator("#crew li").count(), 1, "looking is not joining");
  const joined = b.waitForResponse((r) => r.url().includes("/api/join"));
  await b.click("#partyJoin");
  const friend = await (await joined).json();
  await b.waitForSelector("#partyRoom:visible");
  await b.waitForFunction(() => /Waiting for Mira to choose a mission/.test(document.querySelector("#partyStatus").textContent));
  await a.waitForFunction(() => document.querySelectorAll("#crew li").length === 2);
  assert.match(await a.locator("#crew").innerText(), /Ash b/);
  assert.equal(await b.locator("#title").isVisible(), false, "the host picks the mission");
  await shot(a, "party-lobby");

  // ——— The friend's own katana ———
  const paired = b.waitForResponse((r) => r.url().includes("/api/pair"));
  await b.click("#partyPair");
  const { pair } = await (await paired).json();
  await b.waitForSelector("#qr:visible");
  assert.equal(await b.locator("#pairCode").innerText(), code + "-2");
  assert.equal(await b.locator("#pairUrl").innerText(), "sun.example/phone");
  const phone = await pairKatana(browser, base, code + "-2", pair, (p) => watch(p, "phone"));
  await phone.click("#pTestDone");
  await until("the friend's katana, not the host's", async () => {
    const s = await ask(credential);
    return s.crew[1].phone === "ready" && s.crew[0].phone === "none";
  });
  await b.click("#pairing [data-back]");
  await b.waitForSelector("#party:visible");

  // ——— One world ———
  await a.click("#party [data-back]");
  await a.click("#training");
  await until("both are in it", async () => (await ask(credential)).phase === "play" && (await ask(friend.credential)).phase === "play", LOAD);
  await b.waitForFunction(() => [...document.querySelectorAll(".screen")].every((e) => e.hidden));
  const [s, t] = [await ask(credential), await ask(friend.credential)];
  assert.equal(s.friends[0].n, "Ash b");
  assert.equal(t.friends[0].n, "Mira");
  assert.ok(Math.hypot(s.x - s.friends[0].x, s.z - s.friends[0].z) < 5, "they begin side by side");
  assert.ok(Math.hypot(t.x - s.friends[0].x, t.z - s.friends[0].z) < 1, "and agree on where they are");
  // The friend's cut from their phone is seen in the host's world, as the friend's.
  const from = Math.max(0, ...s.events.map((e) => e.id));
  await until("the friend's cut", async () => {
    // Looked for while the cut is made: the server keeps an event for about a second, and a slow phone page can take longer to come to rest.
    let made = false,
      over = false;
    const moving = cut(phone, "left").finally(() => (over = true));
    do {
      const last = over;
      made ||= (await ask(credential)).events.some((e) => e.id > from && ["swing", "draw"].includes(e.k) && e.w === 1);
      if (last) break;
      await sleep(60);
    } while (!made);
    await moving;
    return made;
  });
  // The host walks by keyboard; the friend stays put.
  const p0 = await ask(credential);
  await a.keyboard.down("KeyW");
  await until("the host walks", async () => { const q = await ask(credential); return Math.hypot(q.x - p0.x, q.z - p0.z) > 1.5; });
  await a.keyboard.up("KeyW");
  const q0 = await ask(friend.credential);
  assert.ok(Math.hypot(q0.x - t.x, q0.z - t.z) < 1);
  await act({ do: "test", at: [q0.x + 1.6, q0.z - 2.6], yaw: -2.6, pitch: -0.1 });
  await sleep(500);
  await shot(a, "party-host-sees-friend");
  await shot(b, "party-friend-sees-host");

  // ——— Menus: a friend's is their own; the host's stops the world ———
  await b.keyboard.press("Escape");
  await b.waitForSelector("#pauseScreen:visible");
  assert.equal(await b.locator("#pauseTitle").innerText(), "Your menu");
  assert.equal(await b.locator("#quit").isVisible(), false);
  assert.equal((await ask(credential)).paused, false, "the others play on");
  await shot(b, "party-friend-menu");
  await b.click("#regroup");
  await b.waitForSelector("#pauseScreen", { state: "hidden" });
  await a.keyboard.press("Escape");
  await b.waitForFunction(() => /Mira paused the game/.test(document.querySelector("#pauseTitle").textContent) && !document.querySelector("#pauseScreen").hidden);
  assert.equal(await b.locator("#resume").isVisible(), false);
  await a.click("#resume");
  await b.waitForSelector("#pauseScreen", { state: "hidden" });

  // ——— A refresh keeps the same place, and the same phone ———
  await b.reload();
  await until("the friend is back in seat 2", async () => {
    const q = await ask(credential);
    return q.crew.length === 2 && q.crew[1].n === "Ash b" && !q.crew[1].away && q.crew[1].phone === "ready";
  });
  await b.waitForFunction(() => [...document.querySelectorAll(".screen")].every((e) => e.hidden));

  // ——— A closed door, and removal ———
  await a.keyboard.press("Escape");
  await a.click("#pauseFriends");
  await a.click("#partyClose");
  await until("closed", async () => !(await ask(credential)).open);
  const late = await fetch(base + "/api/join?room=" + code, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: "display", name: "Late" }) });
  assert.ok(!late.ok && /isn’t open/.test((await late.json()).error));
  // The message goes away by itself after six seconds, less than a slow page can need to show the title: noted as it is put up.
  await b.evaluate(() => {
    const e = document.querySelector("#error");
    window.said = [];
    new MutationObserver(() => window.said.push(e.checkVisibility() ? e.innerText : "")).observe(e, { childList: true, characterData: true, subtree: true });
  });
  await a.click('#crew button[aria-label^="Remove"]');
  await b.waitForSelector("#title:visible");
  assert.match((await b.evaluate(() => window.said)).join("\n"), /over for you/);
  await phone.waitForSelector("#pJoin:visible");
  await until("alone again", async () => (await ask(credential)).crew.length < 2);
  assert.equal((await fetch(base + "/api/state?room=" + code, { headers: { Authorization: "Bearer " + friend.credential } })).status, 401);

  // ——— The campaign can move to the new address ———
  // The party is over. Its pages would go on drawing, and a new page waits behind them for its turn.
  await Promise.all([a, b, phone].map((p) => p.context().close()));
  const c = await display("own address");
  await c.route(own + "/**", async (route) => {
    const q = route.request(),
      u = new URL(q.url());
    const r = await by("sun.example", u.pathname + u.search, { method: q.method(), headers: await q.allHeaders(), body: q.postData() ?? undefined });
    const { "transfer-encoding": _, connection: __, ...headers } = r.headers;
    await route.fulfill({ status: r.status, headers, body: r.body });
  });
  await c.goto(own + "/?transport=poll#save=" + encodeURIComponent(JSON.stringify({ v: 1, done: { ashes: { t: 400, d: 0 } }, at: null, echoes: [] })), { timeout: slow(60_000) });
  await c.waitForSelector("#title:visible");
  assert.equal(await c.locator("#start").innerText(), "Campaigns", "the campaign came along");
  assert.equal(new URL(c.url()).hash, "");
  assert.equal(await c.locator("#moved").isVisible(), false);
  assert.ok(await c.evaluate(() => !!JSON.parse(localStorage.getItem("sunbound-save")).done.ashes));
  await c.click("#connect");
  await c.waitForSelector("#qr:visible");
  assert.equal(await c.locator("#pairUrl").innerText(), "sun.example/phone");
  assert.deepEqual(errors, []);
  console.log("SUNBOUND party smoke passed: own address, invite, join, the friend's own katana, one world, pause rules, refresh, closed door, removal, campaign moved");
} finally {
  await browser?.close();
  server.kill();
}

// SUNBOUND with four players on this machine's real GPU: pictures of friends in every situation,
// and frame times against playing alone. Tests only: three scripted friends join over the real
// HTTP API and the server's test aid (SPORTLE_TEST=1) jumps between stages.
//   node scripts/dev/sunbound-party.mjs shots <outDir> [name,name…]
//   node scripts/dev/sunbound-party.mjs frames
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { standOf } from "../../src/shared/sunboundworld.ts";
const frames = process.argv[2] === "frames",
  out = process.argv[3] || "shots",
  only = (process.argv[4] || "").split(",").filter(Boolean),
  port = String(33800 + (process.pid % 900)),
  base = "http://127.0.0.1:" + port;
if (!frames) await mkdir(out, { recursive: true });
const server = spawn(process.execPath, ["src/server/index.ts"], { env: { ...process.env, HOST: "127.0.0.1", PORT: port, PUBLIC_ORIGIN: "https://sand.example", DATA_DIR: await mkdtemp(join(tmpdir(), "sunbound-party-")), SPORTLE_TEST: "1" }, stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port0 = standOf("r_shore"),
  SPLIT = { at: [port0.x - 62, port0.z + 8], yaw: -0.9, party: [{ seat: 1, at: [port0.x + 50, port0.z - 18], yaw: 0.6 }, { seat: 2, at: [port0.x + 52, port0.z - 15], yaw: 0.6 }, { seat: 3, at: [port0.x - 60, port0.z + 5], yaw: -0.9 }] };
/** name: [mission, stage, seconds, more test aid, who looks: the host unless "friend"] */
const SHOTS = {
  group: ["training", "ring", 2, { spread: true }],
  down: ["ashes", "patrol", 1, { spread: true, party: [{ seat: 1, down: 1 }, { seat: 2, down: 1 }] }],
  sled: ["horizon", "run", 3.5], sledFriend: ["horizon", "run", 5, {}, "friend"],
  ride: ["back", "rocks", 4], rideFriend: ["back", "rocks", 4, {}, "friend"],
  boss: ["ashes", "boss", 6], banners: ["banners", "third", 5], swallow: ["ashes", "swallow", 8], fall: ["ashes", "fall", 9, {}, "friend"],
  oath: ["master", "oath", 4, {}, "friend"], toll: ["shadow", "cells", 3], selfDown: ["ashes", "patrol", 2, { party: [{ seat: 1, down: 1 }] }, "friend"],
  // Friends with guns out: seen from the front, then across their shoulders with the triggers held.
  guns: ["training", "ring", 1.6, { spread: true, arms: true }], gunsAim: ["training", "ring", 1.6, { spread: true, arms: true, aim: true }], gunsFire: ["banners", "third", 2.2, { spread: true, arms: true, fire: true, turn: 0.5 }], gunsSide: ["training", "ring", 1.6, { spread: true, arms: true, aim: true, turn: Math.PI / 2 }],
  // The Hundred-Ship War: four seats in one ship, one beach, and two pairs with a district each.
  warGun: ["r_drop", "screen", 6], warWing: ["r_drop", "screen", 6, {}, "friend"], warBeach: ["r_shore", "beach", 4], warWall: ["r_shore", "wall", 4, {}, "friend"],
  warYard: ["r_shore", "port", 4, SPLIT], warBattery: ["r_shore", "port", 4, SPLIT, "friend"], warSquare: ["r_crown", "square", 4],
  // The same, seen from behind the shoulder.
  behindDown: ["ashes", "patrol", 2, { party: [{ seat: 1, down: 1 }] }, "friend", true], behind: ["training", "ring", 3, {}, "friend", true],
};
const slot = (m) => (m.startsWith("r_") ? { campaign: "reenacted" } : {});
let browser, code, host;
const post = (path, key, o) => fetch(base + "/api/" + path + "?room=" + code, { method: "POST", headers: { "Content-Type": "application/json", ...(key ? { Authorization: "Bearer " + key } : {}) }, body: JSON.stringify(o) }).then((r) => r.json());
const act = (o) => post("sunbound/act", host, { do: "test", ...o });
const bots = [];
/** What the scripted friends do with their hands: a gun each, held up, and firing. */
let hands = {};
let live = true;
async function bot(name) {
  const j = await post("join", null, { role: "display", name });
  if (!j.credential) throw Error(JSON.stringify(j));
  const b = { ...j, seq: 0, slash: 0 };
  bots.push(b);
  void (async () => {
    for (let i = 0; live; i++) {
      // Asking for the picture is what keeps a player present.
      const s = (await (await fetch(base + "/api/state?room=" + code, { headers: { Authorization: "Bearer " + b.credential } })).json()).state;
      const fight = s.phase === "play" && s.foes.some((f) => f.seen && f.s !== "dead" && Math.hypot(f.x - s.x, f.z - s.z) < 12);
      if (s.phase === "play") {
        const cut = i % 6 === b.seat && !s.sled && (fight || s.mission === "training") ? { slash: { id: ++b.slash, dx: i % 12 < 6 ? 1 : -1, dy: 0, p: 0.6, k: "slash" } } : {};
        await post("sunbound/input", b.credential, { seq: ++b.seq, t: Date.now(), mv: s.sled ? [0.12 * (b.seat - 2), 1] : [0, 0], look: [0, 0], btn: [0, 0, 0, 0, 0, 0, 0], guard: hands.arms ? !!hands.aim : i % 24 > 18, hold: !!hands.fire, arm: hands.arms && i % 8 < 4 ? 2 + (b.seat % 2) : 0, ready: true, ...(hands.arms ? {} : cut) });
      }
      await sleep(100);
    }
  })().catch(() => {});
}
const spread = async (turn = Math.PI) => {
  const s = (await (await fetch(base + "/api/state?room=" + code, { headers: { Authorization: "Bearer " + host } })).json()).state;
  const f = [Math.sin(s.yaw), -Math.cos(s.yaw)],
    r = [Math.cos(s.yaw), Math.sin(s.yaw)];
  return { pitch: -0.08, party: [1, 2, 3].map((seat) => ({ seat, at: [s.x + f[0] * 4.2 + r[0] * (seat - 2) * 1.7, s.z + f[1] * 4.2 + r[1] * (seat - 2) * 1.7], yaw: s.yaw + turn + (seat - 2) * 0.4 })) };
};
try {
  for (let i = 0; i < 100 && !(await fetch(base + "/healthz").then((r) => r.ok, () => false)); i++) await sleep(100);
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : []), ...(frames ? ["--disable-frame-rate-limit", "--disable-gpu-vsync"] : [])] });
  const open = async () => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: frames ? 2 : 1 });
    await c.addInitScript(() => localStorage.setItem("pov-quality", "high"));
    const p = await c.newPage();
    p.on("pageerror", (e) => console.log("PAGE ERROR", e.stack || String(e)));
    await p.goto(base + "/sunbound?debug=1");
    await p.waitForFunction(() => window.sun?.scene.times.length > 30);
    return p;
  };
  const a = await open();
  const made = a.waitForResponse((r) => r.url().endsWith("/api/create"));
  await a.click("#friends");
  await a.fill("#partyName", "Mira");
  await a.click("#partyHost");
  ({ code, credential: host } = await (await made).json());
  await a.waitForSelector("#partyInvite:visible");
  const measure = async (label) => {
    console.log(label.padEnd(26), await a.evaluate(async () => {
      const s = window.sun.scene,
        t = [];
      let last = performance.now();
      const end = last + 5000;
      while (last < end) await new Promise((r) => requestAnimationFrame(() => { const n = performance.now(); t.push(n - last); last = n; r(); }));
      t.sort((x, y) => x - y);
      return [0.5, 0.95, 0.99].map((p) => t[Math.floor(t.length * p)].toFixed(2).padStart(7)).join("") + "   friends " + s.view.friends.length + " foes " + s.view.foes.length + " size " + s.w + "x" + s.h;
    }));
  };
  // WAR=1: the hundred ships, the beach and the flooded square instead.
  const STAGES = process.env.WAR ? [["r_drop", "screen"], ["r_shore", "wall"], ["r_crown", "square"]] : [["ashes", "boss"], ["banners", "third"], ["horizon", "run"]];
  if (frames) {
    console.log("frame interval, ms            p50    p95    p99");
    for (const n of [0, 3]) {
      if (n) for (const x of ["Ash", "Bex", "Cal"]) await bot(x);
      for (const [mission, stage] of STAGES) {
        await act({ ...slot(mission), mission, stage });
        await sleep(3500);
        await measure(mission + " " + stage + (n ? ", four" : ", alone"));
      }
    }
  } else {
    const b = await open();
    await b.click("#friends");
    await b.fill("#partyName", "Ash");
    await b.fill("#partyCode", code);
    await b.click("#partyJoin");
    await b.waitForSelector("#partyLook:visible");
    await b.click("#partyJoin");
    await b.waitForSelector("#partyRoom:visible");
    for (const x of ["Bex", "Cal"]) await bot(x);
    for (const [name, [mission, stage, wait, more = {}, who, third = false]] of Object.entries(SHOTS)) {
      if (only.length && !only.includes(name)) continue;
      for (const p of [a, b]) await p.evaluate((t) => (window.sun.scene.opt.view = t ? "shoulder" : "first"), third);
      await act({ ...slot(mission), mission, stage });
      await sleep(700);
      const { spread: s, party = [], arms = false, aim = false, fire = false, turn, ...rest } = more;
      hands = { arms, aim, fire };
      if (s) await act(await spread(turn));
      if (party.length || Object.keys(rest).length) await act({ party, ...rest });
      await sleep(wait * 1000);
      const p = who === "friend" ? b : a;
      await p.bringToFront();
      await sleep(400);
      await p.screenshot({ path: join(out, name + ".png") });
      console.log(name, JSON.stringify(await p.evaluate(() => { const v = window.sun.scene.view; return [v.stage, v.phase, v.friends.map((f) => [f.n, f.away, f.down, Math.round(Math.hypot(f.x - v.x, f.z - v.z) * 10) / 10])]; })));
    }
  }
} finally {
  live = false;
  await browser?.close();
  server.kill();
}

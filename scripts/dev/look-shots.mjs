// The same moments of every game but Kart and SUNBOUND drawn by any checkout, so an old copy and this one
// can be put side by side, and timed. No phones: play is made right here by the server's own code
// with bots, and the scene classes are built on a blank page with a clock of our own.
//   node scripts/dev/look-shots.mjs shots <checkout> <out dir>   one JPEG per moment
//   node scripts/dev/look-shots.mjs time  <checkout>             ms per frame, waiting for the card
//   THEN="js" to do something to the scene `s` first;
//   GAMES=golf,poker for some games, ONLY=text,text for moments whose name contains one, LOOK=high,low
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { match, player, start, step } from "../../src/server/engine.ts";
import { MAPS, DEFAULT_GEAR } from "../../src/shared/types.ts";
import { newBowl, addBowler, startBowl, stepBowl } from "../../src/server/bowling.ts";
import { LANES } from "../../src/shared/bowling.ts";
import { newBox, addBoxer, startBox, stepBox, boxView } from "../../src/server/boxing.ts";
import { RINGS } from "../../src/shared/boxing.ts";
import { newGolf, addGolfer, startGolf, stepGolf } from "../../src/server/golf.ts";
import { newHockey, addHockey, startHockey, stepHockey } from "../../src/server/hockey.ts";
import { newDerby, addPhone, startDerby, stepDerby } from "../../src/server/derby.ts";

const [what = "shots", root = ".", out = "look-shots"] = process.argv.slice(2),
  games = process.env.GAMES?.split(","),
  only = process.env.ONLY,
  looks = (process.env.LOOK || (what === "time" ? "high,medium,low" : "high")).split(","),
  port = 33000 + (process.pid % 900),
  plain = (o) => JSON.parse(JSON.stringify(o));
/** Run a game's own step until `done`, from a phone that is only there to press Start. */
const run = (stepOne, done, secs = 40) => {
  let now = Date.now();
  for (let i = 0; i < 120 * secs && !done(i / 120); i++) stepOne(1 / 120, (now += 1000 / 120));
};
const ready = (p) => (Object.assign(p, { ready: true, connected: true, calibrated: true, sensors: true, lastSeen: Date.now() + 1e6 }), p.gloves?.forEach((g) => typeof g === "object" && ready(g)), p);

const MOMENTS = [];
const add = (game, name, module, cls, state, show, frames = 90) => MOMENTS.push({ game, name: `${game}-${name}`, module, cls, state, show, frames });
for (const { id } of MAPS)
  add("pickleball", id, "scene", "Scene", () => {
    const m = match("doubles", "medium", id);
    m.players = [0, 1, 0, 1].map((t, i) => Object.assign(player("b" + i, "Bot " + i, t, true), { outfit: ["classic", "cap", "headband", "astro"][i] }));
    m.players[2].pos.x = -1.5;
    m.players[3].pos.x = 1.5;
    m.rules.warmup = false;
    start(m);
    run((dt) => step(m, dt), () => m.phase === "rally" && m.hits >= 3 && m.ball.y > 1);
    return m;
  }, "s.panelOpen = false; s.follows = ['b0']; s.viewMode = 'third'; s.update(state); hold = () => { s.history.length = 0; s.update({ ...state }); s.history[0].at = performance.now(); }");
for (const { id } of LANES)
  add("bowling", id, "bowlscene", "BowlScene", () => {
    const b = newBowl("game", id, "pro");
    ready(addBowler(b, "p", "Player", "right", "classic", { ...DEFAULT_GEAR }));
    startBowl(b);
    run((dt, now) => stepBowl(b, dt, now), (t) => t > 2.5);
    return b;
  }, "s.panelOpen = false; s.setLane(state.lane); hold = () => s.update({ ...state }, 1e6 + performance.now()); hold()");
for (const { id } of RINGS)
  add("boxing", id, "boxscene", "BoxScene", () => {
    const b = newBox("solo", id, "pro", "zola");
    ready(addBoxer(b, "p", "Player", "right", "classic", { ...DEFAULT_GEAR }).fighter).botFor = true;
    startBox(b);
    run((dt, now) => stepBox(b, dt, now), (t) => b.phase === "fight" && t > 9, 14);
    return boxView(b);
  }, "s.panelOpen = false; s.setRing(state.ring); s.local = [state.fighters[0].id]; hold = () => s.update({ ...state }); hold()");
for (const [mode, course, hole] of [["course", "maple", 0], ["course", "maple", 4], ["course", "gull", 0], ["course", "gull", 6], ["range", "maple", 0], ["green", "maple", 0]])
  add("golf", mode === "course" ? course + (hole + 1) : mode, "golfscene", "GolfScene", () => {
    const g = newGolf(mode, course);
    ready(addGolfer(g, "p", "Player", "right", "classic", { ...DEFAULT_GEAR }));
    startGolf(g);
    run((dt, now) => stepGolf(g, dt, now), () => g.phase === "aim", 20);
    return { g, hole };
  }, "s.panelOpen = false; s.setHole(state.g.mode, state.g.course, state.hole); if (!state.hole) hold = () => s.update({ ...state.g }, 1e6 + performance.now()); hold?.()");
for (const [name, secs] of [["play", 3]])
  add("derby", name, "derbyscene", "DerbyScene", () => {
    const d = newDerby("solo", ["Player"], 7);
    ready(addPhone(d, "p", "Player", "right"));
    startDerby(d, Date.now(), 7);
    run((dt, now) => stepDerby(d, dt, now), (t) => t > secs);
    return d;
  }, "s.panelOpen = false; hold = () => s.update({ ...state }); hold()");
add("derby", "menu", "derbyscene", "DerbyScene", () => null, "s.panelOpen = true");
add("poker", "table", "pokerscene", "PokerScene", () => null, "s.panelOpen = false");
for (const env of ["sunpeak", "greenhouse", "lunar", "caverns"]) add("slice", env, "slicescene", "SliceScene", () => env, "s.panelOpen = false; s.startDemo(state)", 200);
for (const v of [0, 1, 2, 3, 4]) add("pulse", "venue" + v, "pulsescene", "PulseScene", () => v, "s.venue = state; s.song = state; s.playing = state % 2 === 0");
// Games with effects of their own: their menu previews, which need no match.
for (const [n, name] of ["lake", "river", "pier", "ice"].entries())
  for (const [hour, at] of [[1, "noon"], [2, "dusk"]]) add("fishing", name + "-" + at, "fishscene", "FishScene", () => [n, hour], "s.lake = undefined; [s.spot, s.hour] = state", 30);
for (const c of ["willow", "gorge", "cedar", "glacier", "lantern"]) add("rowing", c, "rowscene", "RowScene", () => c, "s.menu = true; s.preview = { course: state, hour: -1, weather: -1 }", 120);
add("hockey", "menu", "hockeyscene", "HockeyScene", () => null, "s.menu = true");
add("hockey", "play", "hockeyscene", "HockeyScene", () => {
  const g = newHockey({ mode: 2 }, 1);
  for (const id of ["a", "b"]) addHockey(g, id, id, id === "a" ? "host" : "away").ready = true;
  startHockey(g);
  run((_, now) => stepHockey(g, now), (t) => g.phase === "playing" && t > 5, 8);
  return g;
}, "s.menu = false; s.display = 'host'; hold = () => s.receive({ ...state }, performance.now()); hold()");
for (const [map, time] of [["archipelago", "noon"], ["canyon", "dawn"], ["fjords", "noon"]]) add("jets", map, "jetscene", "JetScene", () => [map, time], "s.preview = true; s.setMap(...state)", 120);
for (const n of [0, 6, 7, 11]) add("bomber", "world" + n, "bomberscene", "BomberScene", () => n, "s.preview = true; s.previewNo = state - 1; s.nextPreview()", 120);
for (const c of ["islands", "canyon", "lantern"]) add("glide", c, "glidescene", "GlideScene", () => c, "s.setCourse ? s.setCourse(state) : (s.courseId = state)", 90);

const server = spawn(process.execPath, ["src/server/index.ts"], { cwd: resolve(root), env: { ...process.env, HOST: "127.0.0.1", PORT: String(port), DATA_DIR: mkdtempSync(join(tmpdir(), "look-shots-")) }, stdio: "ignore" });
const browser = await chromium.launch({ args: ["--mute-audio", "--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])] });
const list = MOMENTS.filter((m) => (!games || games.includes(m.game)) && (!only || only.split(",").some((t) => m.name.includes(t))));
try {
  for (let i = 0; i < 100 && !(await fetch(`http://127.0.0.1:${port}/healthz`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 100));
  if (what === "shots") mkdirSync(out, { recursive: true });
  const rows = {};
  for (const look of looks)
    for (const m of list) {
      const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
      p.on("pageerror", (e) => console.log(m.name, "PAGE ERROR", String(e).slice(0, 300)));
      p.on("console", (c) => ["error", "warning"].includes(c.type()) && !/Failed to load|GPU stall|ReadPixels/.test(c.text()) && console.log(m.name, "CONSOLE", c.text().slice(0, 300)));
      await p.addInitScript((q) => localStorage.setItem("pov-quality", q), look);
      await p.goto(`http://127.0.0.1:${port}/healthz`);
      let state;
      try {
        state = plain(m.state());
      } catch (e) {
        console.log(m.name, "STATE", e.message);
      }
      await p.evaluate(async ([module, cls, state, show, frames]) => {
        document.body.innerHTML = "<canvas style='position:fixed;inset:0;width:100vw;height:100vh'></canvas>";
        let at = 50000, seed = 42;
        window.requestAnimationFrame = () => 0;
        performance.now = () => at;
        Math.random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
        const s = (window.scene = new (await import(`/${module}.js`))[cls](document.querySelector("canvas")));
        let hold = null;
        eval(show);
        for (let i = 0; i < frames; i++) {
          at += 1000 / 60;
          if (hold && i % 3 === 0) hold();
          s.render();
        }
        for (const e of document.body.children) if (e.tagName !== "CANVAS") e.style.display = "none";
      }, [m.module, m.cls, state ?? null, m.show + "; " + (process.env.THEN ?? ""), m.frames]);
      if (what === "shots") {
        const url = await p.evaluate(() => (window.scene.render(), window.scene.canvas.toDataURL("image/jpeg", 0.92)));
        writeFileSync(join(out, m.name + ".jpg"), Buffer.from(url.split(",")[1], "base64"));
      } else {
        const ms = await p.evaluate(() => {
          const s = window.scene, g = s.gl, gl = g.gl, px = new Uint8Array(4), a = [], own = g.frame;
          let args;
          g.frame = (...x) => ((args = x), own.apply(g, x));
          s.render();
          g.frame = own;
          const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), clock = () => new Event("x").timeStamp;
          wait();
          for (let i = 0; i < 20; i++) {
            const t = clock();
            for (let j = 0; j < 4; j++) g.frame(...args);
            wait();
            a.push((clock() - t) / 4);
          }
          return a.sort((x, y) => x - y)[10];
        });
        (rows[m.name] ??= []).push(`${look} ${ms.toFixed(2)}`);
      }
      await p.close();
    }
  for (const [name, r] of Object.entries(rows)) console.log(name.padEnd(24), r.join("   "));
} finally {
  await browser.close();
  server.kill();
}

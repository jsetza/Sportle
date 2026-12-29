// SUNBOUND's before-and-after benchmark. Runs against any checkout, so an old copy and this one are
// measured the same way on the same machine. Tests only: scripted players, synthetic sensors, the
// server's test aid (SPORTLE_TEST=1).
//   node scripts/dev/sunbound-bench.mjs cpu|gpu|play|route|hitch|switch|smooth|net|phone|memory [root of a checkout] [lag ms]   (LOOK=ultra … for another look,
//   OVER='{"ao":false}' for one part of it changed, ONLY="temple fight,garden" for some of the places)
import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { createServer, connect } from "node:net";
import { cpus, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { hold } from "../sunbound-motion.mjs";
const part = process.argv[2] || "cpu",
  root = resolve(process.argv[3] || "."),
  lagged = Number(process.argv[4]) || 0,
  port = 31000 + (process.pid % 900);
let base = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["src/server/index.ts"], { cwd: root, env: { ...process.env, HOST: "127.0.0.1", PORT: String(port), PUBLIC_ORIGIN: "https://sand.example", DATA_DIR: await mkdtemp(join(tmpdir(), "sunbound-bench-")), SPORTLE_TEST: "1" }, stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  pick = (a, p) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] ?? NaN,
  dist = (a) => [0.5, 0.95, 0.99].map((p) => pick(a, p).toFixed(1).padStart(6)).join(" ");
/** A line with a one-way delay and some unevenness, in order, as a phone's connection is. */
function slowLine(ms) {
  const s = createServer((a) => {
    const b = connect(port, "127.0.0.1");
    for (const [from, to] of [[a, b], [b, a]]) {
      from.setNoDelay(true);
      let due = 0;
      // Timers count whole milliseconds, so two could change places: each sends whatever is first in line.
      const wait = [];
      from.on("data", (d) => {
        due = Math.max(due, performance.now() + ms * (0.7 + Math.random() * 0.9));
        wait.push(d);
        setTimeout(() => { const n = wait.shift(); to.destroyed || to.write(n); }, due - performance.now());
      });
      from.on("error", () => to.destroy());
      from.on("close", () => setTimeout(() => to.destroy(), ms * 2));
    }
  });
  s.listen(port + 1000, "127.0.0.1");
  return s;
}
let browser, code, key, line;
const post = (path, k, o) => fetch(`http://127.0.0.1:${port}/api/${path}?room=${code}`, { method: "POST", headers: { "Content-Type": "application/json", ...(k ? { Authorization: "Bearer " + k } : {}) }, body: JSON.stringify(o) }).then((r) => r.json());
const act = (o) => post("sunbound/act", key, { do: "test", ...o });
const launch = async (vsync) => (browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-precise-memory-info", ...(process.platform === "darwin" ? ["--use-angle=metal"] : []), ...(vsync ? [] : ["--disable-frame-rate-limit", "--disable-gpu-vsync"])] }));
async function display(w, h, scale, quality = process.env.LOOK || "high") {
  const c = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  await c.addInitScript((q) => localStorage.setItem("pov-quality", q), quality);
  const p = await c.newPage();
  p.on("pageerror", (e) => console.log("PAGE ERROR", e.stack || String(e)));
  await p.goto(base + "/sunbound?debug=1");
  await p.waitForFunction(() => window.sun?.scene.t > 0.5, null, { timeout: 15000 });
  await p.evaluate((q) => window.sun.scene.setQuality(q), quality);
  // TRY='sun => …' runs in the page first: to leave one thing out and see what it cost.
  if (process.env.TRY) await p.evaluate((f) => void (0, eval)(f)(window.sun), process.env.TRY);
  // OFF=reflection,many: whole passes left out, to see what each one costs.
  if (process.env.OFF) await p.evaluate((l) => { for (const n of l.split(",")) window.sun.scene.gfx[n] = () => null; }, process.env.OFF);
  if (process.env.OVER) await p.evaluate((o) => { const g = window.sun.scene.gfx, own = g.apply.bind(g); g.apply = (q) => own({ ...q, ...o }); g.apply(g.q); }, JSON.parse(process.env.OVER));
  return p;
}
async function enter(p) {
  const made = p.waitForResponse((r) => r.url().endsWith("/api/create"));
  await p.click("#training");
  ({ code, credential: key } = await (await made).json());
  await p.waitForFunction(() => window.sun.scene.view?.stage === "ring");
}
// REENACTED=1 measures the second campaign's own places instead (this checkout only).
const PLACES = process.env.REENACTED ? { "orbital exchange": ["r_drop", "contact"], "two waves": ["r_drop", "screen"], "the storm": ["r_drop", "storm"], "harbour guns": ["r_drop", "guns"], "shore assault": ["r_shore", "beach"], "shield wall": ["r_shore", "wall"], "gate bridge": ["r_crown", "bridge"], "flooded plaza": ["r_crown", "square"], "victory orbit": ["r_crown", "claim", { look: 4 }], "tomorrow market": ["r_market", "paper"], "seven returns": ["r_return", "cross"], "the year after": ["r_line", "inspect"], "final landing": ["r_line", "descent"] } : { "open desert": ["ashes", "patrol"], "temple fight": ["ashes", "cross", { at: [30, -400], yaw: 0 }], "sandworm ride": ["back", "rocks"], "sandstorm": ["back", "storm"], "sled": ["horizon", "run"], "banner battle": ["banners", "third"], "garden": ["garden", "names"], "throne boss": ["sovereign", "throne"], "five worlds' streets": ["tide", "bells"], "caravan road": ["caravan", "haul"], "the dawn": ["sovereign", "dawn"] };
const go = async (p, [mission, stage, more]) => {
  await act({ ...(mission.startsWith("r_") ? { campaign: "reenacted" } : {}), mission, stage });
  if (more) await act(more);
  await p.waitForFunction((s) => window.sun.scene.view?.stage === s, stage);
};
try {
  for (let i = 0; i < 100 && !(await fetch(base + "/healthz").then((r) => r.ok, () => false)); i++) await sleep(100);
  console.log(`${part}  ${cpus()[0].model}  ${root === resolve(".") ? "this checkout" : root}`);
  if (part === "cpu" || part === "gpu") {
    // cpu: a tiny picture, so what is left is the page's own work. gpu: a full one, waiting for the card.
    await launch(false);
    const p = await display(1280, 720, part === "cpu" ? 1 : 2);
    await enter(p);
    if (part === "cpu") await p.setViewportSize({ width: 320, height: 180 });
    console.log("ms".padEnd(18), "   p50    p95    p99");
    for (const [name, place] of Object.entries(PLACES)) {
      if (process.env.ONLY && !process.env.ONLY.split(",").includes(name)) continue;
      await go(p, place);
      await sleep(1300);
      const r = await p.evaluate(async () => {
        const s = window.sun.scene,
          gl = s.gfx.gl,
          px = new Uint8Array(4),
          f = s.frame.bind(s),
          ms = [];
        const gpu = gl.drawingBufferWidth > 1000;
        await new Promise((done) => {
          s.frame = (now) => {
            const a = performance.now();
            f(now);
            // Reading a pixel back waits until the card has drawn it all.
            if (gpu) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
            ms.push(performance.now() - a);
            if (ms.length > 40 && performance.now() - t0 > 2600) (s.frame = f), done();
          };
          const t0 = performance.now();
        });
        return { ms: ms.slice(8), size: s.w + "x" + s.h, q: s.look0?.preset ?? s.r.quality };
      });
      await act({ hp: 100 });
      console.log(name.padEnd(18), dist(r.ms), " ", r.size, r.q);
    }
  } else if (part === "hitch") {
    // The first seconds in each place, at the display's own pace: what a player feels as a stutter.
    // The page gets ready first, as it does behind its loading screen, and that time is told apart.
    await launch(true);
    const p = await display(1280, 720, 2);
    await enter(p);
    let all = 0;
    for (const [name, [mission, stage]] of Object.entries(PLACES)) {
      const r = await p.evaluate(async (m) => {
        const s = window.sun.scene, ready = performance.now();
        if (s.load) await s.load(m.mission);
        else { let n = 0; for (const _ of s.warm(m.mission)) if (++n % 6 === 0) await new Promise((r) => setTimeout(r, 0)); }
        const took = performance.now() - ready;
        await new Promise((r) => setTimeout(r, 120));
        const t = [];
        let on = true, last = performance.now();
        const f = (n) => { const a = performance.now(); t.push(a - last); last = a; if (on) requestAnimationFrame(f); };
        requestAnimationFrame(f);
        await fetch("/api/sunbound/act?room=" + m.code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + m.key }, body: JSON.stringify({ do: "test", ...(m.mission.startsWith("r_") ? { campaign: "reenacted" } : {}), mission: m.mission, stage: m.stage }) });
        await new Promise((r) => setTimeout(r, 4500));
        on = false;
        return { t, took };
      }, { mission, stage, code, key });
      const long = r.t.filter((x) => x > 25);
      all += long.length;
      console.log(name.padEnd(18), "frames over 25 ms:", String(long.length).padStart(3), "  longest", Math.max(...r.t).toFixed(0).padStart(4), "ms   of", r.t.length, "  got ready in", r.took.toFixed(0), "ms");
    }
    console.log("total long frames", all);
  } else if (part === "play") {
    // Real moments of play at a full picture, not held to the display's pace: ms for each frame, all of it.
    await launch(false);
    const p = await display(1280, 720, 2);
    await enter(p);
    const down = (k) => p.keyboard.down(k), up = (k) => p.keyboard.up(k);
    const SAND = ["ashes", "cross", { at: [52, -160], yaw: 0.4, pitch: -0.05, hp: 100 }];
    const turn = () => p.evaluate(() => { window.turning = setInterval(() => (window.sun.scene.look[0] += 0.09), 16); });
    const still = () => p.evaluate(() => clearInterval(window.turning));
    const friends = async (n) => {
      await act({ mission: "training", stage: "ring" });
      const keys = [];
      await post("sunbound/act", key, { do: "party", open: true, name: "A" });
      for (let i = 1; i < n; i++) keys.push((await post("join", null, { role: "display", name: "B" + i })).credential);
      let seq = 0;
      return { keys, hands: setInterval(() => { seq++; keys.forEach((k, i) => void post("sunbound/input", k, { seq, t: Date.now(), mv: [Math.sin(seq / 40 + i), 0.4], look: [seq * 0.004, 0], btn: [0, 0, 0, 0, 0, 0, 0], ready: true, ...(seq % 40 === i ? { slash: { id: seq, dx: 1, dy: 0, p: 0.6, k: "slash" } } : {}) }).catch(() => {})); }, 1000 / 30) };
    };
    let crowd = null;
    const MOMENTS = {
      "standing in the desert": [SAND],
      "walking the dunes": [SAND, () => down("KeyW"), () => up("KeyW")],
      "sprinting past people": [["horizon", "arrive"], async () => { await down("ShiftLeft"); await down("KeyW"); }, async () => { await up("KeyW"); await up("ShiftLeft"); }],
      "turning fast": [SAND, turn, still],
      "cut after cut": [["training", "ring"], () => p.evaluate(() => { const K = ["KeyJ", "KeyL", "KeyK", "KeyI"]; let i = 0; window.turning = setInterval(() => { const o = { code: K[i++ % 4], key: "x", bubbles: true }; window.dispatchEvent(new KeyboardEvent("keydown", o)); document.dispatchEvent(new KeyboardEvent("keydown", o)); setTimeout(() => document.dispatchEvent(new KeyboardEvent("keyup", o)), 40); }, 260); }), still],
      "several enemies": [["ashes", "patrol"]],
      "boss, alone": [["ashes", "boss"]],
      "worm at full speed": [["back", "sprint"], () => down("KeyW"), () => up("KeyW")],
      "aircraft and guns": [["back", "guns"]],
      "sandstorm": [["back", "storm"]],
      "boss, three players": [["banners", "marshal"], async () => { crowd = await friends(3); await go(p, ["banners", "marshal"]); }],
      "boss, four players": [["banners", "marshal"], async () => { clearInterval(crowd.hands); for (const seat of [1, 2]) void seat; crowd = { ...(await friends(2)) }; await go(p, ["banners", "marshal"]); }],
    };
    console.log("ms".padEnd(24), "   p50    p95    p99   1% low");
    for (const [name, [place, begin, end]] of Object.entries(MOMENTS)) {
      await p.evaluate((m) => window.sun.scene.load?.(m), place[0]);
      await go(p, place);
      await begin?.();
      await sleep(1100);
      const heal = setInterval(() => void act({ hp: 100 }), 400);
      const r = await p.evaluate(async () => {
        const s = window.sun.scene, gl = s.gfx.gl, px = new Uint8Array(4), f = s.frame.bind(s), ms = [];
        await new Promise((done) => {
          const t0 = performance.now();
          s.frame = (now) => {
            const a = performance.now();
            f(now);
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
            ms.push(performance.now() - a);
            if (performance.now() - t0 > 2600) (s.frame = f), done();
          };
        });
        return { ms: ms.slice(8), foes: s.view.foes.filter((e) => e.s !== "dead").length, friends: s.view.friends?.length ?? 0 };
      });
      clearInterval(heal);
      await end?.();
      const w = r.ms.sort((a, b) => b - a).slice(0, Math.max(1, Math.round(r.ms.length / 100)));
      console.log(name.padEnd(24), dist(r.ms), (1000 / (w.reduce((a, b) => a + b, 0) / w.length)).toFixed(0).padStart(6), "fps  enemies", r.foes, " friends", r.friends);
    }
    clearInterval(crowd?.hands);
  } else if (part === "route") {
    // The same seeded minute in every version: twenty seconds of the flight, twenty of the busiest fight on the ground,
    // twenty of four players walking up the shore. At the display's own pace; the card is waited for, so its cost is in "whole".
    await launch(true);
    const p = await display(1280, 720, 2);
    await enter(p);
    const cdp = await p.context().newCDPSession(p);
    await cdp.send("Performance.enable");
    const heap = async () => (await cdp.send("HeapProfiler.collectGarbage"), (await cdp.send("Performance.getMetrics")).metrics.find((m) => m.name === "JSHeapUsedSize").value / 1048576);
    const cpu = () => { const s = execFileSync("/bin/ps", ["-o", "time=", "-p", String(server.pid)]).toString().trim().split(":"); return Number(s.at(-1)) + 60 * Number(s.at(-2)); };
    await p.evaluate(() => {
      const gl = window.sun.scene.gfx.gl, m = (window.route = { calls: 0, voices: 0, most: 0, long: [] });
      for (const k of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"]) { const f = gl[k].bind(gl); gl[k] = (...a) => { m.calls++; f(...a); }; }
      const P = AudioScheduledSourceNode.prototype, start = P.start;
      for (const C of [AudioBufferSourceNode, OscillatorNode, ConstantSourceNode]) { const own = Object.hasOwn(C.prototype, "start") ? C.prototype.start : start; C.prototype.start = function (...a) { m.most = Math.max(m.most, ++m.voices); this.addEventListener("ended", () => m.voices--); return own.apply(this, a); }; }
      new PerformanceObserver((l) => l.getEntries().forEach((e) => m.long.push(e.duration))).observe({ entryTypes: ["longtask"] });
    });
    const LEGS = (process.env.LEGS || "flight,ground,four").split(","), secs = Number(process.env.SECS) || 20;
    // Sounds are made outside the frame: what the dearest of them cost.
    await p.evaluate(() => { const a = window.sun.audio, own = a.event.bind(a); window.loud = []; a.event = (e, ...x) => { const t = performance.now(); own(e, ...x); window.loud.push([+(performance.now() - t).toFixed(1), e.k + ":" + (e.t ?? "")]); }; });
    let seq = 0;
    for (const leg of LEGS) {
      const place = { flight: ["r_drop", "screen"], ground: ["r_shore", "wall"], four: ["r_shore", "beach"], spire: ["r_shore", "spirepush"], first: ["r_drop", "contact"], fall: ["r_shore", "spirefall"] }[leg];
      await p.evaluate((m) => window.sun.scene.load?.(m), place[0]);
      let keys = [], hands = 0;
      if (leg === "four") {
        await act({ mission: "training", stage: "ring" });
        await post("sunbound/act", key, { do: "party", open: true, name: "A" });
        for (let i = 1; i < 4; i++) keys.push((await post("join", null, { role: "display", name: "B" + i })).credential);
      }
      await act({ seed: 7, campaign: "reenacted", mission: place[0], stage: place[1], ...(leg === "fall" ? { st: 2, props: { boom: 3 } } : {}) });
      await p.waitForFunction((s) => window.sun.scene.view?.stage === s, place[1]);
      if (keys.length) hands = setInterval(() => { seq++; keys.forEach((k, i) => void post("sunbound/input", k, { seq, t: Date.now(), mv: [Math.sin(seq / 40 + i) * 0.4, 0.5], look: [0, 0], btn: [0, 0, 0, 0, 0, 0, 0], ready: true })); }, 50);
      // The first explosions have to be in the picture, so nothing is waited out there.
      await sleep(leg === "first" || leg === "fall" ? 0 : 1500);
      const heal = setInterval(() => void act({ hp: 100, ...(keys.length ? { party: [1, 2, 3].map((seat) => ({ seat, hp: 100 })) } : {}) }), 500);
      // The walk, the turns and the cuts by the clock, the same ones every time.
      const steer = leg === "flight" || leg === "first" || leg === "fall" ? 0 : (async () => { for (let i = 0; i < 4; i++) { await p.keyboard.down("KeyW"); await sleep(1400); await p.keyboard.up("KeyW"); for (const k of ["KeyJ", "KeyL"]) await p.keyboard.press(k), await sleep(500); await p.keyboard.down("KeyS"); await sleep(1100); await p.keyboard.up("KeyS"); await sleep(1000); } })().catch(() => {});
      const h0 = await heap(), c0 = cpu(), t0 = performance.now();
      if (process.env.PROFILE) await cdp.send("Profiler.enable"), await cdp.send("Profiler.setSamplingInterval", { interval: 250 }), await cdp.send("Profiler.start");
      const r = await p.evaluate(async (secs) => {
        const s = window.sun.scene, gl = s.gfx.gl, px = new Uint8Array(4), f = s.frame.bind(s), gap = [], work = [], whole = [], calls = [], slow = [], m = window.route;
        m.long.length = 0; m.most = m.voices;
        let last = 0;
        const tris = [];
        await new Promise((done) => {
          const t0 = performance.now();
          s.frame = (now) => {
            const a = performance.now(), c = m.calls;
            if (last) gap.push(a - last);
            // What was going on when one took long: how much of it was the page's, and what had just been heard.
            if (last && a - last > 28) slow.push([+((a - t0) / 1000).toFixed(1), Math.round(a - last), +(work.at(-1) ?? 0).toFixed(1), +(whole.at(-1) ?? 0).toFixed(1), (s.view.events ?? []).slice(-4).map((e) => e.k + ":" + (e.t ?? "")).join(" ")]);
            last = a;
            f(now);
            work.push(performance.now() - a);
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
            whole.push(performance.now() - a);
            calls.push(m.calls - c), tris.push(s.gfx.count?.tris ?? 0);
            if (a - t0 > secs * 1000) (s.frame = f), done();
          };
        });
        return { tris, slow, gap, work, whole, calls, long: [...m.long], most: m.most, size: s.w + "x" + s.h, q: s.look0?.preset ?? "", card: s.gfx.timer.ms, share: s.flex?.share ?? 1, eased: s.governor.level };
      }, secs);
      const took = (performance.now() - t0) / 1000, used = cpu() - c0;
      // PROFILE=1: which of the page's own functions the time went to (ms in a second; the profiler itself costs some).
      if (process.env.PROFILE) {
        const { profile: f } = await cdp.send("Profiler.stop"), own = new Map(), by = new Map(f.nodes.map((n) => [n.id, n]));
        f.samples.forEach((id, i) => { const c = by.get(id).callFrame, k = c.functionName + " " + c.url.split("/").at(-1) + ":" + (c.lineNumber + 1); own.set(k, (own.get(k) ?? 0) + f.timeDeltas[i] / 1000 / took); });
        for (const [k, ms] of [...own].filter(([k]) => !/^\((idle|program)|readPixels/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 26)) console.log("    " + ms.toFixed(1).padStart(6) + "  " + k);
      }
      clearInterval(heal), clearInterval(hands);
      await steer;
      const h1 = await heap();
      console.log(`${leg.padEnd(7)} ${r.size} ${r.q}\n  between frames ${dist(r.gap)}   over 33 ms: ${r.gap.filter((x) => x > 33.4).length} of ${r.gap.length}   longest ${Math.max(...r.gap).toFixed(0)}\n  page's work    ${dist(r.work)}\n  whole          ${dist(r.whole)}\n  the card alone ${r.card?.toFixed(1) ?? "?"} ms, drawn at ${Math.round(r.share * 100)}% of the size, eased ${r.eased}\n  draw calls ${pick(r.calls, 0.5)} (most ${Math.max(...r.calls)}), ${(pick(r.tris, 0.5) / 1e6).toFixed(2)} million triangles (most ${(Math.max(...r.tris) / 1e6).toFixed(2)})   voices at once ${r.most}   long tasks ${r.long.length}${r.long.length ? " (longest " + Math.max(...r.long).toFixed(0) + " ms)" : ""}   heap ${h0.toFixed(0)} → ${h1.toFixed(0)} MB   server CPU ${((used / took) * 100).toFixed(0)}%`);
      for (const q of r.slow) console.log("  slow at " + q[0] + " s: " + q[1] + " ms, of which page " + q[2] + ", whole " + q[3] + "  " + q[4]);
      // HEAVY=1: what of what there are many of weighs most just now, in thousands of triangles.
      if (process.env.HEAVY) console.log("  heaviest " + (await p.evaluate(() => { const s = window.sun.scene, name = new Map([...s.meshes].map(([n, m]) => [m, n])), by = new Map(), g = s.gfx.frame; for (const h of g.hosts ?? []) if (h.n) by.set("*" + h.n + " " + name.get(h.mesh) + (h.shadow ? " (shadow)" : ""), (h.mesh.count / 3) * h.n); for (const i of g.items) { const k = name.get(i.mesh); by.set(k, (by.get(k) ?? 0) + i.mesh.count / 3); } return [...by].sort((a, b) => b[1] - a[1]).slice(0, 24).map(([k, n]) => k + " " + Math.round(n / 1000)).join(", "); })));
      console.log("  dearest sounds " + JSON.stringify(await p.evaluate(() => window.loud.splice(0).sort((a, b) => b[0] - a[0]).slice(0, 4))));
      for (const k of keys) void post("leave", k, {}).catch(() => {});
    }
  } else if (part === "voices") {
    // Which lines are heard, how long after their words appear, and how loud against everything else.
    await launch(true);
    const p = await display(1280, 720, 1), sent = [];
    p.on("response", (r) => /\/voices\//.test(r.url()) && sent.push([r.status(), r.url().split("/").at(-1)]));
    await enter(p);
    await p.evaluate(() => {
      const a = window.sun.audio, c = a.ctx, m = (window.said = []), ear = c.createAnalyser(), buf = new Float32Array(2048);
      ear.fftSize = 2048; a.speech.connect(ear);
      const start = AudioBufferSourceNode.prototype.start, line = a.line.bind(a);
      a.line = (w, r, secs) => { m.push({ w, secs, t: performance.now(), at: null, peak: 0 }); return line(w, r, secs); };
      AudioBufferSourceNode.prototype.start = function (...x) { const l = m.at(-1); if (l?.secs && l.at === null && Math.abs(this.buffer.duration - l.secs) < 0.12) l.at = performance.now() - l.t; return start.apply(this, x); };
      setInterval(() => { ear.getFloatTimeDomainData(buf); let q = 0; for (const v of buf) q = Math.max(q, Math.abs(v)); if (m.length) m.at(-1).peak = Math.max(m.at(-1).peak, q); }, 30);
    });
    for (const [mission, stage, secs] of [["r_drop", "screen", 16], ["r_shore", "beach", 32], ["r_shore", "spirepush", 16], ["r_crown", "relay", 14], ["r_line", "port", 12]]) {
      await act({ campaign: "reenacted", mission, stage });
      const heal = setInterval(() => void act({ hp: 100 }), 500);
      await sleep(secs * 1000);
      clearInterval(heal);
      console.log(mission, stage);
      for (const l of await p.evaluate(() => window.said.splice(0))) console.log("  ", l.at === null ? (l.secs ? "LATE  " : "silent") : (l.at.toFixed(0) + " ms").padEnd(6), l.secs.toFixed(1), "s, peak", l.peak.toFixed(2), " ", l.w);
    }
    console.log("files fetched", sent.length, "failed", sent.filter(([s]) => s > 299 && s !== 304).length);
  } else if (part === "switch") {
    // Things a player changes in the middle of play, at the display's own pace.
    await launch(true);
    const p = await display(1280, 720, 2);
    await enter(p);
    const during = async (name, f, ms = 1200) => {
      await p.evaluate(() => { window.gapsNow = []; let last = performance.now(); window.gapsOn = true; const g = () => { const a = performance.now(); window.gapsNow.push(a - last); last = a; if (window.gapsOn) requestAnimationFrame(g); }; requestAnimationFrame(g); });
      await f();
      await sleep(ms);
      const r = await p.evaluate(() => ((window.gapsOn = false), window.gapsNow.slice(1)));
      const v = await p.evaluate(() => { const v = window.sun.scene.view; return v.phase + (v.paused ? ", paused" : ""); });
      console.log(name.padEnd(34), "longest", Math.max(...r).toFixed(0).padStart(4), "ms   over 25 ms:", r.filter((x) => x > 25).length, " ", v);
    };
    for (const q of ["ultra", "performance", "low", "medium", "high"]) await during("look to " + q, () => p.evaluate((q) => window.sun.scene.setQuality(q), q));
    await during("window from 1280×720 to 1720×720", () => p.setViewportSize({ width: 1720, height: 720 }));
    if (await p.$("[data-full]")) {
      await during("into fullscreen", () => p.keyboard.press("KeyF"));
      await during("out of fullscreen", () => p.keyboard.press("KeyF"));
    }
    for (let i = 0; i < 3; i++) await during("mission started again", () => post("sunbound/act", key, { do: "restart" }));
  } else if (part === "smooth") {
    // How evenly your own body moves in the picture, and how soon after the key it sets off.
    if (lagged) (line = slowLine(lagged)), (base = "http://127.0.0.1:" + (port + 1000));
    await launch(true);
    const p = await display(1280, 720, 1);
    await enter(p);
    const watch = (ms) => p.evaluate(async (ms) => {
      const s = window.sun.scene, a = [], end = performance.now() + ms;
      while (performance.now() < end) { const at = await new Promise((r) => requestAnimationFrame((n) => setTimeout(r, 0, n))); a.push([at, s.eye[0], s.eye[1], s.eye[2], s.yaw]); }
      return a;
    }, ms);
    const say = (name, a) => {
      const v = a.slice(1).map((q, i) => Math.hypot(q[1] - a[i][1], q[3] - a[i][3]) / Math.max(0.004, (q[0] - a[i][0]) / 1000)),
        mid = pick(v, 0.5),
        ay = a.slice(2).map((q, i) => Math.abs(q[2] - 2 * a[i + 1][2] + a[i][2]));
      console.log(name.padEnd(26), (mid.toFixed(2) + " m/s").padStart(10), ((Math.sqrt(v.reduce((s, x) => s + (x - mid) ** 2, 0) / v.length) / mid) * 100).toFixed(1).padStart(8) + "%", ((v.filter((x) => Math.abs(x - mid) > mid * 0.25).length / v.length) * 100).toFixed(1).padStart(12) + "%", (pick(ay, 0.99) * 1000).toFixed(1).padStart(12), "mm");
    };
    console.log("line delayed by", lagged, "ms each way");
    console.log("".padEnd(28), "speed   uneven   frames a quarter off   up-down jolt p99");
    await go(p, ["ashes", "cross", { at: [52, -160], yaw: 0.4, pitch: 0, hp: 100 }]);
    await sleep(700);
    const t = await p.evaluate(async () => {
      const s = window.sun.scene, out = [];
      for (let i = 0; i < 8; i++) {
        await new Promise((r) => setTimeout(r, 700));
        const x = s.eye[0], z = s.eye[2], t0 = performance.now(), o = { code: "KeyW", key: "w", bubbles: true };
        document.dispatchEvent(new KeyboardEvent("keydown", o));
        while (Math.hypot(s.eye[0] - x, s.eye[2] - z) < 0.02 && performance.now() - t0 < 1000) await new Promise((r) => requestAnimationFrame(r));
        out.push(performance.now() - t0);
        document.dispatchEvent(new KeyboardEvent("keyup", o));
      }
      return out;
    });
    await p.keyboard.down("KeyW");
    await sleep(700);
    say("walking the dunes", await watch(3500));
    await p.keyboard.down("ShiftLeft");
    await sleep(700);
    say("sprinting", await watch(2200));
    await p.keyboard.up("ShiftLeft"), await p.keyboard.up("KeyW");
    await go(p, ["back", "rocks"]);
    await sleep(1500);
    say("on the sandworm", await watch(3500));
    await go(p, ["horizon", "run"]);
    await sleep(1500);
    say("on the sled", await watch(3500));
    console.log("key to first step (2 cm)  ", pick(t, 0.5).toFixed(0), "ms   slowest", Math.max(...t).toFixed(0));
  } else if (part === "net") {
    const { Unpack } = await import(join(root, "src/shared/sunbounddelta.ts")).catch(() => ({}));
    console.log("players   KB/s to each display   snapshots/s   bytes each   server CPU %   worst gap ms");
    for (const n of [1, 2, 3, 4]) {
      code = "";
      const host = await fetch(base + "/api/create", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ game: "sunbound" }) }).then((r) => r.json());
      ({ code, credential: key } = host);
      await post("sunbound/act", key, { do: "party", open: true, name: "A" });
      const keys = [key];
      for (let i = 1; i < n; i++) keys.push((await post("join", null, { role: "display", name: "B" + i })).credential);
      const stop = new AbortController();
      const got = keys.map(() => ({ bytes: 0, n: 0, gap: 0, last: 0 }));
      keys.forEach(async (k, i) => {
        const r = await fetch(base + "/api/events?room=" + code + (Unpack ? "&delta=1" : ""), { headers: { Authorization: "Bearer " + k }, signal: stop.signal }).catch(() => null);
        try {
          for await (const c of r.body) {
            const g = got[i], t = performance.now();
            g.bytes += c.length;
            g.n += Buffer.from(c).toString().split("\n\n").length - 1;
            if (g.last) g.gap = Math.max(g.gap, t - g.last);
            g.last = t;
          }
        } catch {}
      });
      let seq = 0;
      const hands = setInterval(() => { seq++; keys.forEach((k, i) => void post("sunbound/input", k, { seq, t: Date.now(), mv: [Math.sin(seq / 40 + i), 0.4], look: [seq * 0.004, 0], btn: [0, 0, 0, 0, 0, 0, 0], ready: true, ...(seq % 40 === i ? { slash: { id: seq, dx: 1, dy: 0, p: 0.6, k: "slash" } } : {}) }).catch(() => {})); }, 1000 / 60);
      await act({ mission: "banners", stage: "third" });
      await sleep(1500);
      const heal = setInterval(() => void act({ hp: 100, party: [1, 2, 3].map((seat) => ({ seat, hp: 100 })) }), 500);
      const cpu = () => { const s = execFileSync("/bin/ps", ["-o", "time=", "-p", String(server.pid)]).toString().trim().split(":"); return Number(s.at(-1)) + 60 * Number(s.at(-2)); };
      for (const g of got) Object.assign(g, { bytes: 0, n: 0, gap: 0 });
      const c0 = cpu(), t0 = performance.now();
      await sleep(7000);
      const dt = (performance.now() - t0) / 1000, used = cpu() - c0;
      clearInterval(hands), clearInterval(heal), stop.abort();
      const b = got.reduce((s, g) => s + g.bytes, 0) / n, m = got.reduce((s, g) => s + g.n, 0) / n;
      console.log(String(n).padEnd(9), (b / dt / 1024).toFixed(0).padStart(8), (m / dt).toFixed(0).padStart(22), (b / m).toFixed(0).padStart(12), ((used / dt) * 100).toFixed(0).padStart(13), Math.max(...got.map((g) => g.gap)).toFixed(0).padStart(14));
      await post("sunbound/act", key, { do: "menu" });
      await sleep(300);
    }
  } else if (part === "phone") {
    if (lagged) (line = slowLine(lagged)), (base = "http://127.0.0.1:" + (port + 1000));
    await launch(true);
    const p = await display(960, 540, 1, "medium");
    await enter(p);
    const token = (await post("pair", key, {})).pair;
    const ph = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
    ph.on("pageerror", (e) => console.log("PHONE ERROR", String(e)));
    await ph.goto(base + "/sunbound/phone?room=" + code + "#pair=" + token);
    await ph.click("#pConnect");
    await ph.click("#pSafe");
    await ph.evaluate((rest) => { window.sbPose = rest; setInterval(() => dispatchEvent(new DeviceOrientationEvent("deviceorientation", window.sbPose)), 16); }, hold({ heading: 70 }));
    if (await ph.locator("#pAllow").isVisible()) await ph.click("#pAllow");
    await ph.waitForSelector("#pNeutral:visible");
    await sleep(500);
    await ph.click("#pHold");
    await ph.waitForSelector("#pTest:visible");
    await ph.click("#pTestDone");
    await p.waitForFunction(() => window.sun.scene.view?.phone === "ready");
    const turn = [], tap = [], poses = [hold({ heading: 70 }), hold({ heading: 70, right: 11 })];
    for (let i = 1; i <= 16; i++) {
      // The phone jumps to a new pose, too small a move to be a cut; the time until the blade on the screen is half way, and nearly there.
      const seen = p.evaluate(async () => {
        const s = window.sun.scene, q0 = [...s.bq], log = [], t0 = performance.now();
        await new Promise((r) => { const f = () => { log.push([performance.timeOrigin + performance.now(), [...s.bq]]); performance.now() - t0 < 1100 ? requestAnimationFrame(f) : r(); }; requestAnimationFrame(f); });
        return { q0, log };
      });
      await sleep(180 + Math.random() * 30);
      const at = await ph.evaluate((o) => { window.sbPose = o; dispatchEvent(new DeviceOrientationEvent("deviceorientation", o)); return performance.timeOrigin + performance.now(); }, poses[i % 2]);
      const { log } = await seen;
      const ang = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]))), end = log.at(-1)[1], from = log.filter((l) => l[0] <= at).at(-1)?.[1] ?? log[0][1], full = ang(from, end);
      if (full < 0.1) continue;
      const when = (k) => log.find((l) => l[0] > at && ang(l[1], end) < full * (1 - k))?.[0] - at;
      turn.push([when(0.05), when(0.5), when(0.9)]);
      // Dodge (standing still, it is a jump): from the touch to the display being told of it.
      const dodge = p.evaluate(() => new Promise((r) => { const s = window.sun.scene, y = s.view.y, t0 = performance.now(), did = () => s.view.dodge || s.view.y - y > 0.02, f = () => (did() || performance.now() - t0 > 1500 ? r(did() ? performance.timeOrigin + performance.now() : 0) : requestAnimationFrame(f)); f(); }));
      const down = await ph.evaluate(() => { const e = document.querySelector("#pDodge"), t = performance.timeOrigin + performance.now(); e.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 5 })); e.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 5 })); return t; });
      const d = await dodge;
      if (d) tap.push(d - down);
      await act({ hp: 100 });
      await sleep(900);
    }
    const c = (i) => turn.map((t) => t[i]).filter(Number.isFinite);
    console.log(`line delay each way ${lagged} ms (uneven)   ms from the sensor event to the picture, median and 95th of ${turn.length}`);
    for (const [n, i] of [["blade starts to move", 0], ["half way", 1], ["nine tenths", 2]]) console.log(n.padEnd(24), pick(c(i), 0.5).toFixed(0).padStart(4), pick(c(i), 0.95).toFixed(0).padStart(5));
    console.log("dodge seen by display".padEnd(24), pick(tap, 0.5).toFixed(0).padStart(4), pick(tap, 0.95).toFixed(0).padStart(5));
    console.log("phone's own round trip  ", await ph.textContent("#pStats"));
  } else if (part === "memory") {
    await launch(false);
    const p = await display(640, 360, 1, "medium");
    await enter(p);
    const cdp = await p.context().newCDPSession(p);
    await cdp.send("Performance.enable");
    const read = async () => {
      await cdp.send("HeapProfiler.collectGarbage");
      const m = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
      return { heap: m.JSHeapUsedSize / 1048576, nodes: m.Nodes, listeners: m.JSEventListeners };
    };
    const tour = Object.values(PLACES);
    for (let round = 0; round < 4; round++) {
      for (const [mission, stage] of tour) await act({ ...(mission.startsWith("r_") ? { campaign: "reenacted" } : {}), mission, stage }), await sleep(1000);
      await act({ mission: "training", stage: "ring" });
      await sleep(1200);
      const r = await read();
      const fr = await p.evaluate(async () => { const s = window.sun.scene; s.times.length = 0; await new Promise((r) => setTimeout(r, 1500)); return { ms: s.times.reduce((a, b) => a + b, 0) / s.times.length, meshes: s.meshes.size, film: s.film.length }; });
      console.log("after", String((round + 1) * tour.length).padStart(2), "missions   heap", r.heap.toFixed(1), "MB   page nodes", r.nodes, "  listeners", r.listeners, "  frame", fr.ms.toFixed(2), "ms   models", fr.meshes, "  replay snapshots", fr.film);
    }
  }
} finally {
  await browser?.close();
  line?.close();
  server.kill();
}
process.exit(0);

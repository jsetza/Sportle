// SUNBOUND's before-and-after benchmark. Runs against any checkout, so an old copy and this one are
// measured the same way on the same machine. Tests only: scripted players, synthetic sensors, the
// server's test aid (SPORTLE_TEST=1).
//   node scripts/dev/sunbound-bench.mjs cpu|gpu|hitch|net|phone|memory [root of a checkout] [lag ms]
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
      from.on("data", (d) => ((due = Math.max(due, performance.now() + ms * (0.7 + Math.random() * 0.9))), setTimeout(() => to.destroyed || to.write(d), due - performance.now())));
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
async function display(w, h, scale, quality = "high") {
  const c = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  await c.addInitScript((q) => localStorage.setItem("pov-quality", q), quality);
  const p = await c.newPage();
  p.on("pageerror", (e) => console.log("PAGE ERROR", e.stack || String(e)));
  await p.goto(base + "/sunbound?debug=1");
  await p.waitForFunction(() => window.sun?.scene.t > 0.5, null, { timeout: 60000 });
  await p.evaluate((q) => window.sun.scene.setQuality(q), quality);
  return p;
}
async function enter(p) {
  const made = p.waitForResponse((r) => r.url().endsWith("/api/create"));
  await p.click("#training");
  ({ code, credential: key } = await (await made).json());
  await p.waitForFunction(() => window.sun.scene.view?.stage === "ring");
}
const PLACES = { "open desert": ["ashes", "patrol"], "temple fight": ["ashes", "cross", { at: [30, -400], yaw: 0 }], "sandworm ride": ["back", "rocks"], "sandstorm": ["back", "storm"], "sled": ["horizon", "run"], "banner battle": ["banners", "third"], "garden": ["garden", "names"], "throne boss": ["sovereign", "throne"] };
const go = async (p, [mission, stage, more]) => {
  await act({ mission, stage });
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
    await launch(true);
    const p = await display(1280, 720, 2);
    await enter(p);
    let all = 0;
    for (const [name, [mission, stage]] of Object.entries(PLACES)) {
      const r = await p.evaluate(async (m) => {
        const t = [];
        let on = true, last = performance.now();
        const f = (n) => { const a = performance.now(); t.push(a - last); last = a; if (on) requestAnimationFrame(f); };
        requestAnimationFrame(f);
        await fetch("/api/sunbound/act?room=" + m.code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + m.key }, body: JSON.stringify({ do: "test", mission: m.mission, stage: m.stage }) });
        await new Promise((r) => setTimeout(r, 4500));
        on = false;
        return t;
      }, { mission, stage, code, key });
      const long = r.filter((x) => x > 25);
      all += long.length;
      console.log(name.padEnd(18), "frames over 25 ms:", String(long.length).padStart(3), "  longest", Math.max(...r).toFixed(0).padStart(4), "ms   of", r.length);
    }
    console.log("total long frames", all);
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
      for (const [mission, stage] of tour) await act({ mission, stage }), await sleep(1000);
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

// Does the picture ever jump by itself while somebody looks round? A scripted hand turns the view
// steadily all the way round at each point of the invasion; every frame's camera and a small copy of
// the picture are kept, and any frame unlike both its neighbours is reported.
// Tests only: the server's test aid (SPORTLE_TEST=1).
//   node scripts/dev/sunbound-flicks.mjs [stage,stage…]     (OUT=dir keeps the odd frames; RATE=radians a second)
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const PLACES = {
  contact: ["r_drop", "contact"], screen: ["r_drop", "screen"], storm: ["r_drop", "storm"], guns: ["r_drop", "guns"], land: ["r_drop", "land"],
  beach: ["r_shore", "beach"], wall: ["r_shore", "wall"], spire: ["r_shore", "spirepush"], bridge: ["r_crown", "bridge"], square: ["r_crown", "square"],
  temple: ["ashes", "cross"], garden: ["garden", "names"],
};
const only = process.argv[2]?.split(",") ?? Object.keys(PLACES), port = 33000 + (process.pid % 900), out = process.env.OUT, rate = Number(process.env.RATE) || 1.6;
const server = spawn(process.execPath, ["src/server/index.ts"], { env: { ...process.env, HOST: "127.0.0.1", PORT: String(port), PUBLIC_ORIGIN: "https://sand.example", DATA_DIR: await mkdtemp(join(tmpdir(), "sunbound-flicks-")), SPORTLE_TEST: "1" }, stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let browser, bad = 0;
try {
  if (out) await mkdir(out, { recursive: true });
  for (let i = 0; i < 60 && !(await fetch(`http://127.0.0.1:${port}/healthz`).catch(() => null))?.ok; i++) await sleep(100);
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])] });
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  p.on("pageerror", (e) => console.log("PAGE ERROR", e.stack || String(e)));
  await p.goto(`http://127.0.0.1:${port}/sunbound?debug=1`);
  await p.waitForFunction(() => window.sun?.scene.t > 0.5, null, { timeout: 15000 });
  if (process.env.LOOK) await p.evaluate((q) => window.sun.scene.setQuality(q), process.env.LOOK);
  const made = p.waitForResponse((r) => r.url().endsWith("/api/create"));
  await p.click("#training");
  const { code, credential } = await (await made).json();
  const act = (o) => fetch(`http://127.0.0.1:${port}/api/sunbound/act?room=${code}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify({ do: "test", ...o }) });
  await p.waitForFunction(() => window.sun.scene.view?.stage === "ring");
  for (const name of only) {
    const [mission, stage] = PLACES[name];
    await p.evaluate((m) => window.sun.scene.load?.(m), mission);
    await act({ ...(mission.startsWith("r_") ? { campaign: "reenacted" } : {}), mission, stage });
    await p.waitForFunction((s) => window.sun.scene.view?.stage === s, stage);
    await sleep(3500);
    const heal = setInterval(() => void act({ hp: 100 }), 300);
    const r = await p.evaluate(async ([rate, keep]) => {
      const s = window.sun.scene, gl = s.gfx.gl, W = 64, H = 36, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      const small = document.createElement("canvas"); small.width = W; small.height = H;
      const c = small.getContext("2d", { willReadFrequently: true }), rows = [], f = s.frame.bind(s), kept = [];
      let own = 0, last = performance.now();
      await new Promise((done) => {
        const t0 = last;
        s.frame = (now) => {
          const t = performance.now(), dt = Math.min(0.05, (t - last) / 1000); last = t;
          const d = rate * dt; s.turn(d, 0); own += d;
          f(now);
          c.drawImage(s.canvas, 0, 0, W, H);
          const px = c.getImageData(0, 0, W, H).data, a = new Float32Array(W * H);
          for (let i = 0; i < a.length; i++) a[i] = 0.3 * px[i * 4] + 0.6 * px[i * 4 + 1] + 0.1 * px[i * 4 + 2];
          rows.push({ a, t: t - t0, dt, d, yaw: s.yaw, q: [...s.viewQ], eye: [...s.eye], share: s.share ?? s.flex?.share, size: s.drawnAt?.join("x"), level: s.governor?.level, dir: s.dir.now?.kind ?? "", st: s.view.stage });
          if (keep) { kept.push(s.canvas.toDataURL("image/jpeg", 0.6)); if (kept.length > 3) kept.shift(); rows.at(-1).kept = kept.length > 2 ? [...kept] : null; }
          if (t - t0 > (Math.PI * 4 * 1000) / rate) (s.frame = f), done();
        };
      });
      const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) n += Math.abs(a[i] - b[i]); return n / a.length; }, odd = [], turns = [], sizes = new Set();
      for (let i = 3; i < rows.length - 1; i++) {
        const b = rows[i - 1], r = rows[i], n = rows[i + 1];
        sizes.add(r.size);
        const u = diff(r.a, b.a), w = diff(r.a, n.a), skip = diff(b.a, n.a);
        // Unlike both neighbours, while they are like each other: one bad frame.
        if (Math.min(u, w) > 5 && Math.min(u, w) > skip * 1.35) odd.push({ at: +(r.t / 1000).toFixed(2), yaw: +r.yaw.toFixed(2), by: +u.toFixed(1), skip: +skip.toFixed(1), size: r.size, dir: r.dir, kept: rows[i + 1].kept });
        const v = 2 * Math.acos(Math.min(1, Math.abs(r.q.reduce((x, y, k) => x + y * b.q[k], 0)))), off = Math.abs(v - r.d), jump = Math.hypot(...r.eye.map((x, k) => x - b.eye[k]));
        if (off > 0.05 || jump > 1.2) turns.push({ at: +(r.t / 1000).toFixed(2), yaw: +r.yaw.toFixed(2), turned: +v.toFixed(3), hand: +r.d.toFixed(3), eye: +jump.toFixed(2), dir: r.dir, st: r.st });
      }
      return { n: rows.length, odd, turns, sizes: [...sizes], long: rows.filter((r) => r.dt > 0.034).length, level: rows.at(-1).level };
    }, [rate, !!out]);
    clearInterval(heal);
    bad += r.odd.length + r.turns.length;
    if (out) for (const [i, o] of r.odd.entries()) if (o.kept) for (const [j, u] of o.kept.entries()) await writeFile(join(out, `${name}-${i}-${"abc"[j]}.jpg`), Buffer.from(u.split(",")[1], "base64"));
    for (const o of r.odd) delete o.kept;
    console.log(`${name.padEnd(9)} ${r.n} frames, ${r.long} late, odd pictures ${r.odd.length}, camera jumps ${r.turns.length}, sizes ${r.sizes.length} (${r.sizes.slice(0, 4).join(" ")}) level ${r.level}`);
    for (const o of r.odd.slice(0, 6)) console.log("   picture", JSON.stringify(o));
    for (const o of r.turns.slice(0, 6)) console.log("   camera ", JSON.stringify(o));
  }
} finally {
  await browser?.close();
  server.kill();
}
process.exit(bad ? 1 : 0);

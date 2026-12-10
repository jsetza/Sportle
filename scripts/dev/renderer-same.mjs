// Developer check that changes to the shared renderer (src/client/renderer.ts) leave the games
// that don't opt in to its hooks pixel-for-pixel the same. A fixed scene (ground, lit and glossy
// boxes, glowing blocks, a spotlight, additive effects, two views, every post effect) is drawn
// through two copies of the renderer, at High, Medium and Low quality, several frames each, and
// the canvas pixels are compared exactly. Full-page screenshots of the games aren't used for
// this because their live server state and CSS animations differ from run to run.
// Run: node scripts/dev/renderer-same.mjs <other-checkout-dir>   (e.g. an export of HEAD)
import { chromium } from "playwright";
import { spawn } from "node:child_process";

const other = process.argv[2];
if (!other) throw Error("usage: node scripts/dev/renderer-same.mjs <other-checkout-dir>");
const start = (cwd, port) => {
  const child = spawn(process.execPath, ["src/server/index.ts"], { cwd, env: { ...process.env, HOST: "127.0.0.1", PORT: String(port), DATA_DIR: cwd + "/.tmp-data" }, stdio: ["ignore", "pipe", "pipe"] });
  return new Promise((ok) => child.stdout.once("data", () => ok(child)));
};
const servers = [await start(process.cwd(), 31611), await start(other, 31612)];
const browser = await chromium.launch({ headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });

function harness() {
  return async (quality) => {
    const { Renderer } = await import("/renderer.js");
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 360;
    canvas.style.cssText = "width:640px;height:360px";
    document.body.appendChild(canvas);
    const r = new Renderer(canvas);
    r.setQuality(quality);
    // Geometry: 13 floats per vertex (position, normal, colour, material spec/emit/…).
    const v = [];
    const quad = (p, n, c, m) => {
      for (const i of [0, 1, 2, 0, 2, 3]) v.push(...p[i], ...n, ...c, ...m);
    };
    const box = (x, y, z, s, c, m) => {
      const h = s / 2;
      const P = (a, b, d) => [x + a * h, y + b * h, z + d * h];
      quad([P(-1, 1, -1), P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1)], [0, 1, 0], c, m);
      quad([P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)], [0, -1, 0], c, m);
      quad([P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), P(1, -1, 1)], [1, 0, 0], c, m);
      quad([P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1)], [-1, 0, 0], c, m);
      quad([P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)], [0, 0, 1], c, m);
      quad([P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), P(1, -1, -1)], [0, 0, -1], c, m);
    };
    quad([[-40, 0, -40], [-40, 0, 40], [40, 0, 40], [40, 0, -40]], [0, 1, 0], [0.3, 0.6, 0.35], [0.4, 0, 0, 0]);
    box(0, 1, 0, 2, [0.9, 0.3, 0.2], [0.2, 0, 0, 0]);
    box(4, 1.5, -2, 3, [0.2, 0.4, 0.9], [0.9, 0, 0, 0]);
    box(-4, 0.5, 2, 1, [1, 0.9, 0.3], [0.1, 2, 0, 0]);
    r.setStatic(new Float32Array(v));
    const dyn = [];
    const keep = v.length;
    box(-2, 2.5, -3, 1, [0.8, 0.8, 0.8], [0.6, 0, 0, 0]);
    dyn.push(...v.slice(keep));
    v.length = keep;
    const fxv = [];
    box(2, 3, 2, 0.6, [0.3, 0.9, 1], [0, 1.5, 1, 0]);
    fxv.push(...v.slice(keep));
    const cam = (eye, target, aspect) => {
      const sub = (a, b) => a.map((x, i) => x - b[i]);
      const norm = (a) => a.map((x) => x / Math.hypot(...a));
      const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const z = norm(sub(eye, target)),
        x = norm(cross([0, 1, 0], z)),
        y = cross(z, x);
      const view = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
      const f = 1 / Math.tan((55 * Math.PI) / 360),
        n = 0.1,
        fa = 200;
      const proj = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (fa + n) / (n - fa), -1, 0, 0, (2 * fa * n) / (n - fa), 0];
      const o = new Array(16).fill(0);
      for (let c = 0; c < 4; c++) for (let rr = 0; rr < 4; rr++) for (let i = 0; i < 4; i++) o[c * 4 + rr] += proj[i * 4 + rr] * view[c * 4 + i];
      return o;
    };
    const light = {
      sky: [0.5, 0.7, 0.9],
      fogNear: 30,
      fogFar: 90,
      sunDir: [-0.4, -0.8, -0.3],
      sunColor: [2, 1.9, 1.7],
      skyAmb: [0.35, 0.45, 0.6],
      groundAmb: [0.1, 0.1, 0.08],
      spots: [{ pos: [0, 10, 6], dir: [0, -0.8, -0.6], color: [1.5, 1.4, 1.2], inner: 20, outer: 35, range: 40 }],
      exposure: 1.1,
      bloom: 0.15,
    };
    const post = { rgbSplit: 0.3, speedLines: 0.4, flash: 0.1, vignette: 0.3, focus: [0.5, 0.5] };
    const views = [
      { rect: [0, 0, 319, 360], vp: cam([8, 6, 10], [0, 1, 0], 319 / 360), eye: [8, 6, 10], dynamic: new Float32Array(dyn), fx: new Float32Array(fxv), decals: [] },
      { rect: [321, 0, 319, 360], vp: cam([-9, 4, -8], [0, 1, 0], 319 / 360), eye: [-9, 4, -8], dynamic: new Float32Array(dyn), fx: new Float32Array(fxv), decals: [] },
    ];
    const gl = r.gl;
    const sums = [];
    for (let k = 0; k < 4; k++) {
      r.frame(640, 360, light, k % 2 ? views : views.slice(0, 1).map((x) => ({ ...x, rect: [0, 0, 640, 360], vp: cam([8, 6, 10], [0, 1, 0], 640 / 360) })), post, 1 + k * 0.25);
      const px = new Uint8Array(640 * 360 * 4);
      gl.readPixels(0, 0, 640, 360, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let h = 2166136261;
      for (let i = 0; i < px.length; i++) h = Math.imul(h ^ px[i], 16777619);
      let lit = 0;
      for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 30) lit++;
      sums.push({ hash: (h >>> 0).toString(16), lit, quality: r.quality });
    }
    return sums;
  };
}
let same = true;
try {
  const results = [];
  for (const port of [31611, 31612]) {
    const page = await browser.newPage();
    // Auto quality would react to this machine's frame times, so each run sets a level.
    await page.goto(`http://127.0.0.1:${port}/health`).catch(() => {});
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "load" });
    await page.evaluate(() => document.querySelectorAll("canvas").forEach((c) => c.remove()));
    const out = {};
    for (const q of ["high", "medium", "low"]) out[q] = await page.evaluate(`(${harness.toString()})()(${JSON.stringify(q)})`);
    results.push(out);
    await page.close();
  }
  for (const q of ["high", "medium", "low"])
    for (let k = 0; k < 4; k++) {
      const a = results[0][q][k],
        b = results[1][q][k];
      const ok = a.hash === b.hash;
      same &&= ok;
      console.log(`${q} frame ${k} (${k % 2 ? "two views" : "one view"}): this ${a.hash} (${a.lit} lit px, ${a.quality}) · other ${b.hash} (${b.lit} lit px) ${ok ? "SAME" : "DIFFERENT"}`);
    }
} finally {
  await browser.close();
  for (const s of servers) s.kill();
}
console.log(same ? "Renderer output identical (pixel-for-pixel) for games without hooks." : "Renderer output DIFFERS");
process.exitCode = same ? 0 : 1;

// The five kinds of ship as black shapes on white, small, as they are seen against a pale sky.
// Usage: node scripts/dev/sunbound-silhouettes.mjs out.png
import { chromium } from "playwright";
import { makeModel } from "../../src/client/sunboundmake.ts";
import { HINGE } from "../../src/shared/sunboundfleet.ts";
const pi = Math.PI, rot = (axis, a) => ([x, y, z]) => { const c = Math.cos(a), s = Math.sin(a); return axis === "y" ? [x * c + z * s, y, -x * s + z * c] : axis === "z" ? [x * c - y * s, x * s + y * c, z] : [x, y * c - z * s, y * s + z * c]; };
const both = (f) => [-1, 1].flatMap(f), B = HINGE.blade, H = HINGE.shutter, V = HINGE.vane;
const SHIPS = {
  "transport 40 m": [["hull:transport"], ["hullfeet"], ...both((w) => HINGE.vanes.map((z) => ["brakevane:" + (w < 0 ? "l" : "r"), [w * V.x, V.y, z], rot("y", w * 0.9)]))],
  "interceptor 15 m": [["hull:interceptor"], ...both((w) => [["icblade:" + (w < 0 ? "l" : "r"), [w * B.x, B.y, B.z], rot("z", w * 0.06)]])],
  "siege 150 m": [["hull:siege"], ...both((w) => HINGE.shutters.map((z) => ["siegeshutter", [w * H.x, H.y, z], w < 0 ? rot("y", pi) : null]))],
  "command 92 m": [["hull:command"], ["commandvanes", [4, 40.8, 4.6]]],
  "courier 27 m": [["hull:courier"]],
};
const tris = Object.entries(SHIPS).map(([name, parts]) => {
  const out = [];
  for (const [n, o = [0, 0, 0], q] of parts) { const m = makeModel(n); for (let i = 0; i < m.length; i += 14) { let p = [m[i], m[i + 1], m[i + 2]]; if (q) p = q(p); out.push(+(p[0] + o[0]).toFixed(2), +(p[1] + o[1]).toFixed(2), +(p[2] + o[2]).toFixed(2)); } }
  return { name, n: out.length / 9, out };
});
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 640 } });
  await page.setContent("<body style='margin:0;background:#fff'><canvas id=c width=1000 height=640></canvas>");
  await page.evaluate((ships) => {
    const g = document.getElementById("c").getContext("2d");
    g.font = "13px sans-serif";
    ships.forEach(({ name, out, n }, col) => {
      g.fillStyle = "#777"; g.fillText(name + " · " + n + " tris", col * 200 + 8, 16);
      // From the side, from ahead, from below and to one side; then the last one again, thumbnail size.
      const views = [(x, y, z) => [z, y], (x, y, z) => [x, y], (x, y, z) => { const a = 0.75, b = -0.35, u = x * Math.cos(a) + z * Math.sin(a), w = -x * Math.sin(a) + z * Math.cos(a); return [u, y * Math.cos(b) - w * Math.sin(b)]; }];
      [...views, views[2]].forEach((f, row) => {
        const p = []; let lo = [1e9, 1e9], hi = [-1e9, -1e9];
        for (let i = 0; i < out.length; i += 3) { const q = f(out[i], out[i + 1], out[i + 2]); p.push(q); for (const k of [0, 1]) lo[k] = Math.min(lo[k], q[k]), hi[k] = Math.max(hi[k], q[k]); }
        const size = row === 3 ? 34 : 170, s = size / Math.max(hi[0] - lo[0], hi[1] - lo[1]), cx = col * 200 + 100, cy = 105 + row * 180 - (row === 3 ? 60 : 0);
        g.fillStyle = "#000"; g.beginPath();
        for (let i = 0; i < p.length; i += 3) { const q = [0, 1, 2].map((k) => [cx + (p[i + k][0] - (lo[0] + hi[0]) / 2) * s, cy - (p[i + k][1] - (lo[1] + hi[1]) / 2) * s]); const a = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]); if (a < 0) q.reverse(); g.moveTo(...q[0]); g.lineTo(...q[1]); g.lineTo(...q[2]); g.closePath(); }
        g.fill();
      });
    });
  }, tris);
  await page.screenshot({ path: process.argv[2] || "silhouettes.png" });
} finally { await browser.close(); }

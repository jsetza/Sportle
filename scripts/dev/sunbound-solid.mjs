// Everything a place really shows, against what stops a body: at each stage of each mission the page
// says which models it has drawn and where, and every spot a player could walk to within reach is
// looked at for a surface passing through their middle. People and things in the hand are left out.
// Tests only: the server's test aid (SPORTLE_TEST=1).
//   node scripts/dev/sunbound-solid.mjs [mission[.stage],…]      (R= how far to look, m; ALL=1 every line; PART=0/3 a third)
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeModel } from "../../src/client/sunboundmake.ts";
import { collide, goneFrom, ground, walkOn, embedded, freeSpot } from "../../src/shared/sunboundworld.ts";
import { ALL_MISSIONS } from "../../src/shared/sunboundstory.ts";
const port = Number(process.env.PORT) || 33900 + (process.pid % 900), base = "http://127.0.0.1:" + port, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const R = Number(process.env.R) || 45, STEP = 0.5, only = process.argv[2]?.split(","), [part, parts] = (process.env.PART || "0/1").split("/").map(Number);
const PEOPLE = /^(person|trooper|rank|dot|standard|katana|arm|hand|pip|liftfire|streak|cabinlight|sahrakai|orb|shard|slug|spark|gun|cap|flask|sash|shieldglow|holdring|trimframe|lipsheet|chart|heronleaf|bolt|ringlight|threads?|bird|cloth)/;
const jobs = ALL_MISSIONS.filter((m) => !only || only.some((o) => o.split(".")[0] === m.id)).flatMap((m) => m.stages.filter((s) => !only || only.some((o) => o === m.id || o === m.id + "." + s.id)).map((s) => [m.id, s.id])).filter((_, i) => i % parts === part);
const server = spawn(process.execPath, ["src/server/index.ts"], { env: { ...process.env, HOST: "127.0.0.1", PORT: String(port), PUBLIC_ORIGIN: "https://sand.example", DATA_DIR: await mkdtemp(join(tmpdir(), "sunbound-solid-")), SPORTLE_TEST: "1" }, stdio: "ignore" });
const models = new Map(), model = (n) => models.get(n) ?? models.set(n, makeModel(n)).get(n);
/** The upright surfaces of one drawn thing, where it stands in the world. */
function surfaces(name, m, eye, add) {
  const d = model(name);
  for (let o = 0; o < d.length; o += 42) {
    const p = [];
    for (let k = 0; k < 3; k++) { const x = d[o + k * 14], y = d[o + k * 14 + 1], z = d[o + k * 14 + 2]; p.push(m[0] * x + m[4] * y + m[8] * z + m[12] + eye[0], m[1] * x + m[5] * y + m[9] * z + m[13] + eye[1], m[2] * x + m[6] * y + m[10] * z + m[14] + eye[2]); }
    const ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2], vx = p[6] - p[0], vy = p[7] - p[1], vz = p[8] - p[2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    if (l >= 0.03 && Math.abs(ny) / l < 0.75) add(name, p);
  }
}
const ofHost = (d, o) => { const s = d[o + 3], [x, y, z, w] = d.slice(o + 4, o + 8); return [s * (1 - 2 * (y * y + z * z)), s * 2 * (x * y + z * w), s * 2 * (x * z - y * w), 0, s * 2 * (x * y - z * w), s * (1 - 2 * (x * x + z * z)), s * 2 * (y * z + x * w), 0, s * 2 * (x * z + y * w), s * 2 * (y * z - x * w), s * (1 - 2 * (x * x + y * y)), 0, d[o], d[o + 1], d[o + 2], 1]; };
export function look(shown) {
  const { eye, at, items, mission, stage, props } = shown, gone = goneFrom({ mission, stage, props }), CELL = 2, bins = new Map(), key = (i, j) => (i + 8192) * 16384 + j + 8192;
  const add = (name, p) => {
    const x0 = Math.min(p[0], p[3], p[6]), x1 = Math.max(p[0], p[3], p[6]), z0 = Math.min(p[2], p[5], p[8]), z1 = Math.max(p[2], p[5], p[8]);
    if (x1 < at[0] - R - 1 || x0 > at[0] + R + 1 || z1 < at[2] - R - 1 || z0 > at[2] + R + 1) return;
    const t = { name, p, x0, x1, z0, z1, y0: Math.min(p[1], p[4], p[7]), y1: Math.max(p[1], p[4], p[7]) };
    for (let i = Math.floor(Math.max(x0, at[0] - R - 1) / CELL); i <= Math.floor(Math.min(x1, at[0] + R + 1) / CELL); i++) for (let j = Math.floor(Math.max(z0, at[2] - R - 1) / CELL); j <= Math.floor(Math.min(z1, at[2] + R + 1) / CELL); j++) { const k = key(i, j); (bins.get(k) ?? bins.set(k, []).get(k)).push(t); }
  };
  for (const [name, m] of items) surfaces(name, m, eye, add);
  const cuts = (x, z, lo, hi, r) => {
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (const t of bins.get(key(i, j)) ?? []) {
      if (t.y1 < lo || t.y0 > hi || x < t.x0 - r || x > t.x1 + r || z < t.z0 - r || z > t.z1 + r) continue;
      for (let k = 0; k < 5; k++) {
        const h = lo + ((hi - lo) * (k + 0.5)) / 5, e = [];
        for (let q = 0; q < 3; q++) { const u = q * 3, w = ((q + 1) % 3) * 3, a = t.p[u + 1], b = t.p[w + 1]; if (a > h !== b > h) { const s = (h - a) / (b - a); e.push(t.p[u] + (t.p[w] - t.p[u]) * s, t.p[u + 2] + (t.p[w + 2] - t.p[u + 2]) * s); } }
        if (e.length < 4) continue;
        const dx = e[2] - e[0], dz = e[3] - e[1], s = Math.max(0, Math.min(1, ((x - e[0]) * dx + (z - e[1]) * dz) / (dx * dx + dz * dz || 1)));
        if (Math.hypot(e[0] + dx * s - x, e[1] + dz * s - z) < r) return t.name;
      }
    }
    return null;
  };
  const n = Math.ceil((2 * R) / STEP), Y = new Float32Array(n * n).fill(1e9), spot = (c) => [at[0] - R + ((c % n) + 0.5) * STEP, at[2] - R + (Math.floor(c / n) + 0.5) * STEP];
  const free = freeSpot(at[0], at[2], at[1], 0.36, gone) ?? [at[0], at[2]], c0 = Math.floor((free[1] - at[2] + R) / STEP) * n + Math.floor((free[0] - at[0] + R) / STEP), list = [c0];
  Y[c0] = ground(...spot(c0), at[1] + 0.3);
  for (let k = 0; k < list.length; k++) {
    const c = list[k], i = c % n, [x0, z0] = spot(c);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = c + di + dj * n;
      if (i + di < 0 || i + di >= n || q < 0 || q >= Y.length || Y[q] < 1e8) continue;
      const [x, z] = spot(q), y = ground(x, z, Y[c] + 0.05);
      if (y > Y[c] + 0.8) continue;
      const w = walkOn({ x: x0, z: z0 }, { x, z }, y, 0.36, gone);
      if (Math.hypot(w.x - x, w.z - z) > STEP * 0.5) continue;
      Y[q] = y; list.push(q);
    }
  }
  const bad = new Map();
  for (const c of list) { const [x, z] = spot(c), y = Y[c]; if (embedded(x, z, y, 0.36, gone)) continue; const name = cuts(x, z, y + 0.5, y + 1.5, 0.1); if (name) (bad.get(name) ?? bad.set(name, []).get(name)).push([x, z, y]); }
  return { reached: list.length, bad };
}
let browser;
const total = new Map();
try {
  for (let i = 0; i < 80 && !(await fetch(base + "/healthz").then((r) => r.ok, () => false)); i++) await sleep(100);
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])] });
  const p = await browser.newPage({ viewport: { width: 960, height: 540 } });
  p.on("pageerror", (e) => console.log("PAGE ERROR", e.stack || String(e)));
  await p.goto(base + "/sunbound?debug=1");
  await p.waitForFunction(() => window.sun?.scene.t > 0.4, null, { timeout: 20000 });
  const made = p.waitForResponse((r) => r.url().endsWith("/api/create"));
  await p.click("#training");
  const { code, credential } = await (await made).json();
  const act = (o) => fetch(base + "/api/sunbound/act?room=" + code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify({ do: "test", ...o }) });
  let last = "";
  for (const [mission, stage] of jobs) {
    if (mission !== last) await p.evaluate((m) => window.sun.scene.load(m), mission), (last = mission);
    await act({ ...(mission.startsWith("r_") ? { campaign: "reenacted" } : {}), mission, stage });
    const there = await p.waitForFunction(([m, s]) => window.sun.scene.view?.mission === m && window.sun.scene.view?.stage === s, [mission, stage], { timeout: 4000 }).then(() => true, () => false);
    if (!there) { console.log(mission + "." + stage + "  (moved on at once)"); continue; }
    // The page draws the new place once its models are in; until then the camera is still where it was.
    await p.waitForFunction(() => { const s = window.sun.scene, v = s.view, e = s.gfx.frame.eye; return Math.hypot(e[0] - v.x, e[2] - v.z) < 80; }, null, { timeout: 8000 }).catch(() => console.log(mission + "." + stage + "  (camera never came)"));
    await sleep(450);
    const shown = await p.evaluate((people) => {
      const s = window.sun.scene, f = s.gfx.frame, no = new RegExp(people), names = new Map([...s.meshes].map(([k, m]) => [m, k])), items = [], hosts = [];
      const seen = s.gfx.inView; void seen;
      for (const it of f.items) { const k = names.get(it.mesh); if (k && !it.view && !it.ghost && !it.spine && it.bones.length === 16 && !no.test(k)) items.push([k, [...it.bones]]); }
      for (const h of f.hosts ?? []) { const k = names.get(h.mesh); if (k && !no.test(k)) hosts.push([k, h.n, [...h.data.subarray(0, h.n * 12)]]); }
      const v = s.view;
      return { eye: [...f.eye], at: [v.x, v.y, v.z], mode: v.mode, mission: v.mission, stage: v.stage, props: v.props, items, hosts };
    }, PEOPLE.source);
    for (const [k, n, d] of shown.hosts) for (let i = 0; i < n; i++) if (d[i * 12 + 8] < 0 || true) shown.items.push([k, ofHost(d, i * 12)]);
    const r = look(shown), rows = [...r.bad].sort((a, b) => b[1].length - a[1].length);
    if (rows.length || process.env.ALL) console.log(`${mission}.${stage}  (${r.reached} spots)  ` + rows.map(([k, s]) => `${k} ${s.length} @${(s[s.length >> 1][0]).toFixed(1)},${(s[s.length >> 1][1]).toFixed(1)}`).join("   "));
    if (process.env.DETAIL) for (const [k, s] of rows) {
      const left = [...s];
      while (left.length) { const g = [left.pop()]; for (let i = 0; i < g.length; i++) for (let j = left.length - 1; j >= 0; j--) if (Math.hypot(left[j][0] - g[i][0], left[j][1] - g[i][1]) < 1.3) g.push(left.splice(j, 1)[0]); const X = g.map((q) => q[0]), Z = g.map((q) => q[1]), Y = g.map((q) => q[2]); if (g.length > 1) console.log(`      ${k}  x ${Math.min(...X).toFixed(1)}…${Math.max(...X).toFixed(1)}  z ${Math.min(...Z).toFixed(1)}…${Math.max(...Z).toFixed(1)}  y ${Math.min(...Y).toFixed(1)}  ${g.length}`); }
    }
    for (const [k, s] of rows) total.set(k, Math.max(total.get(k) ?? 0, s.length));
  }
} finally {
  await browser?.close();
  server.kill();
}
console.log("most spots walked through, by model: " + ([...total].sort((a, b) => b[1] - a[1]).map(([k, n]) => k + " " + n).join(", ") || "none"));
process.exit(0);

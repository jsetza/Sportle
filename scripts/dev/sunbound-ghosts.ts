/**
 * SUNBOUND: what is drawn but can be walked through, and what stops you though nothing is drawn.
 * Fills outward from where a mission starts, by the server's own rule for a walking body, then looks
 * for drawn surfaces standing between knee and head at every spot it could reach.
 *   node scripts/dev/sunbound-ghosts.ts shore|crown [step] [--all]
 */
import { placeMesh } from "../../src/client/sunboundplacesmesh.ts";
import { farshore } from "../../src/client/sunboundshoremesh.ts";
import { build } from "../../src/client/sunboundmesh.ts";
import { BOXES, POSTS, collide, goneFrom, ground, standAt } from "../../src/shared/sunboundworld.ts";
export type Spot = { n: number; x0: number; x1: number; z0: number; z1: number; y: number };
export function audit(id: string, step = 0.5, props: Record<string, number> = {}, stage = "port") {
const P = standAt(id), gone = goneFrom({ mission: id === "shore" ? "r_shore" : "r_crown", stage, props: { hatch: 1, standard: 1, shutter: 1, barrier: 1, arch: 1, ...props } });
const [X0, X1, Z0, Z1] = P.walk ?? [-P.hw, P.hw, -P.hd, P.hd];
const meshes = [placeMesh(id), ...(id === "shore" ? [farshore()] : [])];
type Tri = { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number; p: number[] };
const CELL = 2, bins = new Map<number, Tri[]>(), key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
for (const m of meshes) for (let o = 0; o < m.length; o += 42) {
  const p = [m[o], m[o + 1], m[o + 2], m[o + 14], m[o + 15], m[o + 16], m[o + 28], m[o + 29], m[o + 30]],
    ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2], vx = p[6] - p[0], vy = p[7] - p[1], vz = p[8] - p[2],
    nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
  if (l < 0.04 || Math.abs(ny) / l > 0.75) continue;
  const t: Tri = { x0: Math.min(p[0], p[3], p[6]), x1: Math.max(p[0], p[3], p[6]), z0: Math.min(p[2], p[5], p[8]), z1: Math.max(p[2], p[5], p[8]), y0: Math.min(p[1], p[4], p[7]), y1: Math.max(p[1], p[4], p[7]), p };
  if (t.x1 < X0 - 2 || t.x0 > X1 + 2 || t.z1 < Z0 - 2 || t.z0 > Z1 + 2) continue;
  for (let i = Math.floor(t.x0 / CELL); i <= Math.floor(t.x1 / CELL); i++) for (let j = Math.floor(t.z0 / CELL); j <= Math.floor(t.z1 / CELL); j++) { const k = key(i, j); (bins.get(k) ?? bins.set(k, []).get(k)!).push(t); }
}
/** Whether a surface passes within `r` of a spot, between two heights. */
const cuts = (x: number, z: number, lo: number, hi: number, r: number) => {
  for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (const t of bins.get(key(i, j)) ?? []) {
    if (t.y1 < lo || t.y0 > hi || x < t.x0 - r || x > t.x1 + r || z < t.z0 - r || z > t.z1 + r) continue;
    // Where level cuts through the triangle run, and how near the spot is to them.
    for (let k = 0; k < 5; k++) {
      const h = lo + ((hi - lo) * (k + 0.5)) / 5, e: number[] = [];
      for (let q = 0; q < 3; q++) { const u = q * 3, w = ((q + 1) % 3) * 3, y0 = t.p[u + 1], y1 = t.p[w + 1]; if (y0 > h !== y1 > h) { const s = (h - y0) / (y1 - y0); e.push(t.p[u] + (t.p[w] - t.p[u]) * s, t.p[u + 2] + (t.p[w + 2] - t.p[u + 2]) * s); } }
      if (e.length < 4) continue;
      const dx = e[2] - e[0], dz = e[3] - e[1], s = Math.max(0, Math.min(1, ((x - e[0]) * dx + (z - e[1]) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(e[0] + dx * s - x, e[1] + dz * s - z) < r) return true;
    }
  }
  return false;
};
const nx = Math.ceil((X1 - X0) / step), nz = Math.ceil((Z1 - Z0) / step), Y = new Float32Array(nx * nz).fill(1e9), at = (c: number): [number, number] => [X0 + ((c % nx) + 0.5) * step, Z0 + (Math.floor(c / nx) + 0.5) * step];
const starts: [number, number][] = id === "shore" ? [[0, 112], [0, 40], [-68, 20], [0, -58], [60, 0]] : [[0, 80], [0, -10]], list: number[] = [], blocked = new Map<number, number>();
for (const [x, z] of starts) { const c = Math.floor((z - Z0) / step) * nx + Math.floor((x - X0) / step); Y[c] = ground(P.x + x, P.z + z, P.gy + (z > -40 && x > 45 ? 20 : 3)); list.push(c); }
for (let k = 0; k < list.length; k++) {
  const c = list[k], i = c % nx;
  for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const n = c + di + dj * nx;
    if (i + di < 0 || i + di >= nx || n < 0 || n >= Y.length || Y[n] < 1e8) continue;
    const [x, z] = at(n), y = ground(P.x + x, P.z + z, Y[c] + 0.05), q = { x: P.x + x, z: P.z + z };
    if (y > Y[c] + 0.8) continue;
    collide(q, y, 0.36, gone);
    if (Math.hypot(q.x - P.x - x, q.z - P.z - z) > step * 0.5) { blocked.set(n, c); continue; }
    Y[n] = y; list.push(n);
  }
}
// Spots a body can stand on where something is drawn through its middle.
const bad = new Set(list.filter((c) => { const [x, z] = at(c), y = Y[c] - P.gy, q = { x: P.x + x, z: P.z + z }; collide(q, Y[c], 0.36, gone); return cuts(q.x - P.x, q.z - P.z, y + 0.55, y + 1.5, 0.12); }));
const groups = (set: Set<number>, reach: number) => {
  const seen = new Set<number>(), out: Spot[] = [];
  for (const c of set) if (!seen.has(c)) {
    const g = [c]; seen.add(c);
    for (let k = 0; k < g.length; k++) for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) { const n = g[k] + a + b * nx; if (set.has(n) && !seen.has(n)) seen.add(n), g.push(n); }
    const xs = g.map((q) => at(q)[0]), zs = g.map((q) => at(q)[1]);
    out.push({ n: g.length, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), y: Y[c] < 1e8 ? Y[c] - P.gy : NaN });
  }
  return out.sort((a, b) => b.n - a.n);
};
const unseen = new Set([...blocked].filter(([n, c]) => { const [x, z] = at(c), y = Y[c] - P.gy; return Y[n] > 1e8 && !cuts(x, z, y + 0.2, y + 1.9, 0.36 + step + 0.35); }).map(([n]) => n));
return { reached: list.length, square: Math.round(list.length * step * step), ghosts: groups(bad, 2), spots: bad.size, air: groups(unseen, 2).filter((g) => g.n > 2), unseen: unseen.size };
}
if (process.argv[1]?.endsWith("sunbound-ghosts.ts")) {
  const id = process.argv[2] ?? "shore", a = audit(id, Number(process.argv[3]) || 0.5), show = (g: Spot[]) => { for (const q of g.slice(0, process.argv.includes("--all") ? 999 : 40)) console.log(`  x ${q.x0.toFixed(1)}…${q.x1.toFixed(1)}  z ${q.z0.toFixed(1)}…${q.z1.toFixed(1)}  y ${q.y.toFixed(1)}  ${q.n} spots`); };
  console.log(id + ": " + a.reached + " spots reached on foot, " + a.square + " m²; walked through: " + a.spots + " spots in " + a.ghosts.length + " places");
  show(a.ghosts);
  console.log("stopped by nothing drawn: " + a.unseen + " spots in " + a.air.length + " places");
  show(a.air);
  console.log(BOXES.length + " boxes, " + POSTS.length + " posts in the whole world");
}

/**
 * SUNBOUND: where the camera behind the hero would have something drawn in front of it that no solid
 * tells it about (awnings, beams, lintels, roofs). Stands at every spot a body can reach in a place,
 * looks eight ways, and asks how much of the camera's arm is free by the solids and by what is drawn.
 *   node scripts/dev/sunbound-camera.ts [place,place…] [step]
 */
import { placeMesh } from "../../src/client/sunboundplacesmesh.ts";
import { collide, ground, standAt } from "../../src/shared/sunboundworld.ts";
import { ORRIS_AT } from "../../src/shared/sunboundorris.ts";
import { PLACES } from "../../src/shared/sunboundplaces.ts";
import { movers, roomFor } from "../../src/client/sunboundbody.ts";
import type { V3 } from "../../src/shared/sunbound.ts";
const MISSION: Record<string, string> = { arena: "blades", drowned: "tide", obol: "siege" };
const [which = "", st = "1"] = process.argv.slice(2), step = Number(st), ids = which ? which.split(",") : [...new Set([...PLACES.map((p) => p.id), ...Object.values(ORRIS_AT)])], R = 3.65, UP = 0.56;
for (const id of ids) {
  const P = standAt(id);
  if (!P) { console.log(id, "no such place"); continue; }
  const m = placeMesh(id), CELL = 2, bins = new Map<string, number[][]>(), [X0, X1, Z0, Z1] = P.walk ?? [-P.hw, P.hw, -P.hd, P.hd];
  for (let o = 0; o < m.length; o += 42) {
    const p = [m[o], m[o + 1], m[o + 2], m[o + 14], m[o + 15], m[o + 16], m[o + 28], m[o + 29], m[o + 30]];
    const lo = [0, 1, 2].map((k) => Math.min(p[k], p[k + 3], p[k + 6])), hi = [0, 1, 2].map((k) => Math.max(p[k], p[k + 3], p[k + 6]));
    if (hi[0] < X0 - 5 || lo[0] > X1 + 5 || hi[2] < Z0 - 5 || lo[2] > Z1 + 5) continue;
    for (let i = Math.floor(lo[0] / CELL); i <= Math.floor(hi[0] / CELL); i++) for (let j = Math.floor(lo[2] / CELL); j <= Math.floor(hi[2] / CELL); j++) { const k = i + "," + j; (bins.get(k) ?? bins.set(k, []).get(k)!).push(p); }
  }
  /** The first drawn surface along an arm, as a part of it (1: none). */
  const drawn = (a: V3, d: V3) => {
    let best = 1; const seen = new Set<string>();
    for (let s = 0; s <= 8; s++) { const k = Math.floor((a[0] + (d[0] * s) / 8) / CELL) + "," + Math.floor((a[2] + (d[2] * s) / 8) / CELL); if (seen.has(k)) continue; seen.add(k);
      for (const p of bins.get(k) ?? []) {
        const e1 = [p[3] - p[0], p[4] - p[1], p[5] - p[2]], e2 = [p[6] - p[0], p[7] - p[1], p[8] - p[2]], h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
        if (Math.abs(det) < 1e-9) continue;
        const t = [a[0] - p[0], a[1] - p[1], a[2] - p[2]], u = (t[0] * h[0] + t[1] * h[1] + t[2] * h[2]) / det; if (u < 0 || u > 1) continue;
        const q = [t[1] * e1[2] - t[2] * e1[1], t[2] * e1[0] - t[0] * e1[2], t[0] * e1[1] - t[1] * e1[0]], v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det; if (v < 0 || u + v > 1) continue;
        const f = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det; if (f > 0.02 && f < best) best = f;
      } }
    return best;
  };
  const nx = Math.ceil((X1 - X0) / step), nz = Math.ceil((Z1 - Z0) / step), big = nx * nz > 60000, skip = big ? Math.ceil(Math.sqrt((nx * nz) / 60000)) : 1;
  const more = movers({ mission: MISSION[id] ?? "", stage: "", props: {} });
  let asked = 0; const bad: { x: number; y: number; z: number; h: number; s: number; d: number }[] = [];
  for (let i = 0; i < nx; i += skip) for (let j = 0; j < nz; j += skip) {
    const x = X0 + (i + 0.5) * step, z = Z0 + (j + 0.5) * step, tops = new Set<number>();
    for (const up of [30, 6, 3, -1, -4, -12]) tops.add(Math.round(ground(P.x + x, P.z + z, P.gy + up) * 100) / 100);
    for (const y of tops) {
      const q = { x: P.x + x, z: P.z + z }; collide(q, y, 0.36, () => false);
      if (Math.hypot(q.x - P.x - x, q.z - P.z - z) > 0.05) continue;
      for (let h = 0; h < 8; h++) {
        const a = h * 0.7854, from: V3 = [x, y - P.gy + 1.52, z], arm: V3 = [Math.sin(a) * R, UP, Math.cos(a) * R];
        const s = roomFor([P.x + x, y + 1.52, P.z + z], arm, () => false, 1e9, more), d = drawn(from, arm);
        asked++;
        if (d < s - 0.06) bad.push({ x, y: y - P.gy, z, h, s, d });
      }
    }
  }
  const spots = new Map<string, { n: number; x: number; z: number; y: number }>();
  for (const b of bad) { const wx = b.x + Math.sin(b.h * 0.7854) * R * b.d, wz = b.z + Math.cos(b.h * 0.7854) * R * b.d, k = Math.round(wx / 4) + "," + Math.round(wz / 4), e = spots.get(k) ?? { n: 0, x: wx, z: wz, y: b.y + 1.52 + UP * b.d }; e.n++; spots.set(k, e); }
  console.log(id.padEnd(10), ((bad.length / Math.max(1, asked)) * 100).toFixed(1).padStart(5) + "% of " + asked + "  " + [...spots.values()].sort((p, q) => q.n - p.n).slice(0, 7).map((e) => `${e.n}@${e.x.toFixed(1)},${e.y.toFixed(1)},${e.z.toFixed(1)}`).join("  "));
}

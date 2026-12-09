// Developer check for Sportle Sky Glide: lists coplanar overlapping faces (flicker) in each
// course's meshed block world and its rings. The shared find-zfighting.ts checks box-built scenes;
// Sky Glide's world is greedy-meshed faces, so it gets this face-level check instead.
// Run: node --experimental-strip-types scripts/dev/find-zfighting-glide.ts
import { COURSES, NX, NZ, course } from "../../src/shared/glide.ts";
import { CHUNK, meshChunk } from "../../src/client/glidescene.ts";

const STRIDE = 13;
type Quad = { key: string; a0: number; a1: number; b0: number; b1: number; where: string };
let total = 0;
for (const d of COURSES) {
  const c = course(d.id);
  const planes = new Map<string, Quad[]>();
  let faces = 0;
  for (let cz = 0; cz < NZ / CHUNK; cz++)
    for (let cx = 0; cx < NX / CHUNK; cx++) {
      const m = meshChunk(c.world, cx, cz);
      if (!m) continue;
      const f = m.data;
      for (let q = 0; q < f.length; q += STRIDE * 6) {
        faces++;
        const nx = f[q + 3],
          ny = f[q + 4],
          nz = f[q + 5];
        const axis = nx ? 0 : ny ? 1 : 2;
        const [u, v] = axis === 0 ? [1, 2] : axis === 1 ? [0, 2] : [0, 1];
        let a0 = Infinity,
          a1 = -Infinity,
          b0 = Infinity,
          b1 = -Infinity;
        for (let k = 0; k < 6; k++) {
          const p = q + k * STRIDE;
          a0 = Math.min(a0, f[p + u]);
          a1 = Math.max(a1, f[p + u]);
          b0 = Math.min(b0, f[p + v]);
          b1 = Math.max(b1, f[p + v]);
        }
        // Faces flicker only when they share a plane AND face the same way.
        const key = `${axis}:${f[q + axis].toFixed(3)}:${nx + ny + nz}`;
        const list = planes.get(key) ?? [];
        list.push({ key, a0, a1, b0, b1, where: `chunk ${cx},${cz}` });
        planes.set(key, list);
      }
    }
  let bad = 0;
  for (const list of planes.values()) {
    list.sort((p, q) => p.a0 - q.a0);
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length && list[j].a0 < list[i].a1 - 1e-6; j++) {
        const p = list[i],
          q = list[j];
        if (Math.min(p.b1, q.b1) - Math.max(p.b0, q.b0) > 1e-6 && Math.min(p.a1, q.a1) - Math.max(p.a0, q.a0) > 1e-6) {
          bad++;
          if (bad <= 5) console.log(`  ${d.id}: overlap on plane ${p.key} (${p.where} / ${q.where})`);
        }
      }
  }
  // Rings: cube segments must not overlap each other (same-size boxes side by side would flicker).
  let ringBad = 0;
  for (const r of c.rings) {
    const seg = r.kind === "check" ? 28 : 16;
    const size = r.kind === "check" ? 1.5 : r.kind === "boost" ? 1.1 : 0.85;
    const gap = 2 * r.r * Math.sin(Math.PI / seg);
    if (gap <= size * Math.SQRT2) ringBad++;
  }
  console.log(`${d.id}: ${faces} faces, ${bad} coplanar overlaps; ${c.rings.length} rings, ${ringBad} with overlapping segments`);
  total += bad + ringBad;
}
console.log(total ? `FOUND ${total} possible flicker spots` : "No coplanar overlapping faces in any Sky Glide course.");
process.exitCode = total ? 1 : 0;

// Developer check for Sportle Sky Aces' own meshes and surfaces (the shared find-zfighting.ts
// checks box-built scenes; Sky Aces draws its jets, ships, missiles and crates from triangle
// meshes and its world from a heightfield plus an ocean plane):
//   1. coplanar overlaps inside each mesh: two front-facing triangles on the same plane covering
//      the same spot (flicker), for every jet type and level of detail, missiles, ships, crate;
//   2. winding: each triangle's stored normal agrees with its winding (back-face culling);
//   3. shoreline: on sea maps, terrain lying within 0.5 m of the ocean plane over a wide area
//      (the terrain shader drops what is under water and the ocean is drawn with a polygon
//      offset, so only large flat areas right at sea level could shimmer).
// Exit code 1 on any problem. Run: node --experimental-strip-types scripts/dev/find-zfighting-jets.ts
import { AIR_STRIDE, crateMesh, jetMesh, missileMesh, shipMesh } from "../../src/client/aircraftmesh.ts";
import { DECK, HALF, MAPS, N, terrain } from "../../src/shared/jets.ts";

type V = [number, number, number];
let total = 0;
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function check(name: string, d: Float32Array) {
  const tris: { p: V[]; n: V; d: number; area: number }[] = [];
  let wrong = 0;
  for (let i = 0; i + AIR_STRIDE * 3 <= d.length; i += AIR_STRIDE * 3) {
    const p = [0, 1, 2].map((k) => [d[i + k * AIR_STRIDE], d[i + k * AIR_STRIDE + 1], d[i + k * AIR_STRIDE + 2]] as V);
    const f = cross(sub(p[1], p[0]), sub(p[2], p[0]));
    const l = Math.hypot(...f);
    if (l < 1e-7) continue;
    const n: V = [f[0] / l, f[1] / l, f[2] / l];
    const sn: V = [0, 0, 0];
    for (let k = 0; k < 3; k++) for (let q = 0; q < 3; q++) sn[q] += d[i + k * AIR_STRIDE + 3 + q];
    if (dot(sn, n) < 0) wrong++;
    tris.push({ p, n, d: dot(n, p[0]), area: l / 2 });
  }
  // Coplanar overlaps: same plane (normal within ~1°, offset within 1 cm), and a sample point of
  // one triangle's interior lies inside the other.
  const inside = (t: { p: V[]; n: V }, q: V) => {
    for (let k = 0; k < 3; k++) {
      const a = t.p[k],
        b = t.p[(k + 1) % 3];
      if (dot(cross(sub(b, a), sub(q, a)), t.n) < -1e-6) return false;
    }
    return true;
  };
  let overlaps = 0;
  const bucket = new Map<string, number[]>();
  tris.forEach((t, i) => {
    const key = `${Math.round(t.n[0] * 50)},${Math.round(t.n[1] * 50)},${Math.round(t.n[2] * 50)},${Math.round(t.d * 50)}`;
    (bucket.get(key) ?? bucket.set(key, []).get(key)!).push(i);
  });
  for (const list of bucket.values()) {
    for (let x = 0; x < list.length; x++)
      for (let y = x + 1; y < list.length; y++) {
        const A = tris[list[x]],
          B = tris[list[y]];
        if (dot(A.n, B.n) < 0.9998 || Math.abs(A.d - B.d) > 0.01) continue;
        // Interior samples of A (barycentric, away from the edges).
        let hit = false;
        for (const [u, v] of [[0.33, 0.33], [0.6, 0.2], [0.2, 0.6], [0.2, 0.2]]) {
          const q: V = [0, 1, 2].map((k) => A.p[0][k] + (A.p[1][k] - A.p[0][k]) * u + (A.p[2][k] - A.p[0][k]) * v) as V;
          if (inside(B, q)) hit = true;
        }
        if (hit) {
          overlaps++;
          if (overlaps <= 3) console.log(`  ${name}: coplanar overlap near ${A.p[0].map((v) => v.toFixed(2)).join(",")}`);
        }
      }
  }
  if (wrong || overlaps) console.log(`${name}: ${overlaps} coplanar overlaps, ${wrong} triangles wound against their normal`);
  total += overlaps + wrong;
}
for (const t of ["swift", "talon", "bulwark"] as const)
  for (const l of [0, 1, 2] as const) {
    const m = jetMesh(t, l);
    check(`${t} lod${l}`, m.opaque);
    check(`${t} lod${l} glass`, m.glass);
  }
for (const k of ["heat", "radar", "rocket"] as const) check("missile " + k, missileMesh(k));
check("carrier", shipMesh("carrier", DECK.y));
check("escort", shipMesh("escort", 9));
check("crate", crateMesh());
// Shoreline: count heightfield cells sitting flat within ±0.5 m of the sea.
for (const m of MAPS) {
  if (!m.sea) continue;
  const t = terrain(m.id);
  let flat = 0;
  for (let i = 0; i < N * N; i++) if (Math.abs(t.h[i]) < 0.5) flat++;
  const cell = (2 * HALF) / (N - 1);
  const area = flat * cell * cell;
  console.log(`${m.id}: ${(area / 1e4).toFixed(1)} ha of terrain within 0.5 m of the sea`);
  if (flat > N * N * 0.01) {
    console.log(`  ${m.id}: more than 1% of the map is flat at sea level (shoreline shimmer risk)`);
    total++;
  }
}
console.log(total ? `${total} problems` : "No z-fighting found in Sky Aces meshes or shorelines");
process.exit(total ? 1 : 0);

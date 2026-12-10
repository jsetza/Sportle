// Developer check for Sportle Sky Glide's meshed block world (the shared find-zfighting.ts checks
// box-built scenes; Sky Glide's world is greedy-meshed triangles, so it gets these checks):
//   1. coplanar overlaps: two faces covering the same spot of the same plane (flicker);
//   2. hidden faces: a solid face whose front is inside another solid block;
//   3. transparent overlaps: water or waterfall faces lying on another face (sorting flicker);
//      and water/waterfall faces that don't border open air;
//   4. T-junction cracks: a vertex lying inside another triangle's edge (inside a chunk, across
//      chunk seams and where the world meets the outer ground/sea frame);
//   5. rings: no ring tube runs through a solid block.
// Every check is over every course and the outer frame past the map edge. Exit code 1 if any.
// Run: node --experimental-strip-types scripts/dev/find-zfighting-glide.ts [course,...]
import { B, BLOCKS, COURSES, NX, NY, NZ, OX, OZ, AIR, course } from "../../src/shared/glide.ts";
import { CHUNK, NORMALS, VERTEX_BYTES, bakeLight, meshChunk, outerFor, outerFrame, readVertex } from "../../src/client/glidemesh.ts";

type Tri = { p: number[][]; n: number; kind: "solid" | "water" | "falls" | "outer"; where: string };
const only = process.argv[2]?.split(",");
const SOLID = BLOCKS.map((b) => !!b?.solid);
let total = 0;
for (const d of COURSES) {
  if (only && !only.includes(d.id)) continue;
  const c = course(d.id);
  const cells = c.world.cells;
  const cellAt = (x: number, y: number, z: number) => {
    const ix = Math.floor((x - OX) / B),
      iy = Math.floor(y / B),
      iz = Math.floor((z - OZ) / B);
    if (ix < 0 || iz < 0 || ix >= NX || iz >= NZ || iy < 0 || iy >= NY) return -1;
    return cells[(iz * NX + ix) * NY + iy];
  };
  const light = bakeLight(cells);
  const o = outerFor(d);
  const tris: Tri[] = [];
  const take = (buf: ArrayBuffer, kind: Tri["kind"], where: string) => {
    const n = buf.byteLength / VERTEX_BYTES;
    for (let i = 0; i + 2 < n; i += 3) {
      const a = readVertex(buf, i),
        b = readVertex(buf, i + 1),
        e = readVertex(buf, i + 2);
      tris.push({ p: [[a.x, a.y, a.z], [b.x, b.y, b.z], [e.x, e.y, e.z]], n: a.n, kind, where });
    }
  };
  for (let cz = 0; cz < NZ / CHUNK; cz++)
    for (let cx = 0; cx < NX / CHUNK; cx++) {
      const m = meshChunk(cells, light, cx, cz, o.y, o.water);
      if (!m) continue;
      take(m.solid, "solid", `chunk ${cx},${cz}`);
      take(m.water, "water", `chunk ${cx},${cz}`);
      take(m.falls, "falls", `chunk ${cx},${cz}`);
    }
  const frame = outerFrame(o.y, o.water, o.block);
  take(frame.buf, "outer", "outer frame");
  const problems: Record<string, number> = { coplanar: 0, hidden: 0, transparent: 0, notAir: 0, tjunction: 0, ring: 0, facing: 0 };
  const say = (k: string, msg: string) => {
    problems[k]++;
    if (problems[k] <= 4) console.log(`  ${d.id}: ${msg}`);
  };
  // ——— 1 & 3: coverage samples per plane (an off-grid lattice so samples never sit on edges) ———
  const planes = new Map<string, number[]>();
  tris.forEach((t, i) => {
    const N = NORMALS[t.n];
    const axis = N[0] ? 0 : N[1] ? 1 : 2;
    const key = `${axis}:${t.p[0][axis].toFixed(3)}`;
    // The geometric normal must agree with the stored one (else the face is culled from the front).
    const u = [t.p[1][0] - t.p[0][0], t.p[1][1] - t.p[0][1], t.p[1][2] - t.p[0][2]],
      v = [t.p[2][0] - t.p[0][0], t.p[2][1] - t.p[0][1], t.p[2][2] - t.p[0][2]];
    const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (cr[0] * N[0] + cr[1] * N[1] + cr[2] * N[2] <= 0 && t.kind !== "falls") say("facing", `triangle facing the wrong way (${t.where})`);
    if (t.p.some((p) => Math.abs(p[axis] - t.p[0][axis]) > 1e-4)) say("facing", `triangle not on its plane (${t.where})`);
    const l = planes.get(key) ?? [];
    l.push(i);
    planes.set(key, l);
  });
  const STEP = 0.5;
  for (const [key, list] of planes) {
    const axis = +key[0];
    const [ua, va] = axis === 0 ? [2, 1] : axis === 1 ? [0, 2] : [0, 1];
    const seen = new Map<number, number>();
    for (const ti of list) {
      const t = tris[ti];
      const P = t.p.map((p) => [p[ua], p[va]]);
      const u0 = Math.min(P[0][0], P[1][0], P[2][0]),
        u1 = Math.max(P[0][0], P[1][0], P[2][0]),
        v0 = Math.min(P[0][1], P[1][1], P[2][1]),
        v1 = Math.max(P[0][1], P[1][1], P[2][1]);
      // The frame reaches 7 km out: only the part within 40 m of the map is sampled (below).
      const area = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1]);
      if (Math.abs(area) < 1e-9) continue;
      const cu0 = Math.max(u0, OX - 40),
        cu1 = Math.min(u1, OX + NX * B + 40),
        cv0 = Math.max(v0, axis === 1 ? OZ - 40 : -40),
        cv1 = Math.min(v1, axis === 1 ? OZ + NZ * B + 40 : 400);
      for (let su = Math.floor(cu0 / STEP) * STEP + 0.1371; su < cu1; su += STEP)
        for (let sv = Math.floor(cv0 / STEP) * STEP + 0.2913; sv < cv1; sv += STEP) {
          // Strictly inside the triangle?
          let inside = true;
          for (let k = 0; k < 3 && inside; k++) {
            const a = P[k],
              b = P[(k + 1) % 3];
            const s = ((b[0] - a[0]) * (sv - a[1]) - (b[1] - a[1]) * (su - a[0])) * Math.sign(area);
            if (s <= 1e-7) inside = false;
          }
          if (!inside) continue;
          const id = Math.round((su + 8000) / STEP) * 100000 + Math.round((sv + 8000) / STEP);
          const prev = seen.get(id);
          if (prev === undefined) {
            seen.set(id, ti);
            continue;
          }
          const q = tris[prev];
          if (t.kind === "solid" && q.kind === "solid") say("coplanar", `${t.n === q.n ? "same-facing" : "back-to-back"} solid faces on plane ${key} near (${su.toFixed(1)}, ${sv.toFixed(1)}) (${t.where} / ${q.where})`);
          else say("transparent", `${t.kind} face on a ${q.kind} face, plane ${key} near (${su.toFixed(1)}, ${sv.toFixed(1)}) (${t.where} / ${q.where})`);
        }
    }
  }
  // ——— 2: hidden faces, and transparent faces that must border open air ———
  for (const t of tris) {
    if (t.kind === "outer") continue;
    const N = NORMALS[t.n];
    const cx = (t.p[0][0] + t.p[1][0] + t.p[2][0]) / 3,
      cy = (t.p[0][1] + t.p[1][1] + t.p[2][1]) / 3,
      cz = (t.p[0][2] + t.p[1][2] + t.p[2][2]) / 3;
    const front = cellAt(cx + N[0] * 0.05, cy + N[1] * 0.05, cz + N[2] * 0.05);
    const back = cellAt(cx - N[0] * 0.05, cy - N[1] * 0.05, cz - N[2] * 0.05);
    if (t.kind === "solid") {
      if (front >= 0 && SOLID[front]) say("hidden", `solid face hidden inside a block at (${cx.toFixed(1)}, ${cy.toFixed(1)}, ${cz.toFixed(1)}) (${t.where})`);
      if (back < 0 || !SOLID[back]) say("hidden", `solid face with no block behind it at (${cx.toFixed(1)}, ${cy.toFixed(1)}, ${cz.toFixed(1)})`);
    } else if (front !== AIR && front !== -1) say("notAir", `${t.kind} face against ${BLOCKS[front]?.name} at (${cx.toFixed(1)}, ${cy.toFixed(1)}, ${cz.toFixed(1)})`);
  }
  // ——— 4: T-junction cracks ———
  // A face's outline is made of its triangles' unshared edges (fan spokes inside a merged face are
  // shared by two triangles). A crack is where an outline edge runs along the same line as another
  // outline edge and that edge's end sits strictly inside it (the two faces meet with mismatched
  // vertices). A corner merely touching the inside of another face (a shore on a rock wall) is fine.
  const R = (v: number) => Math.round(v * 1000);
  const shared = new Map<string, number>();
  const ekey = (t: Tri, a: number[], b: number[]) => {
    const [p, q] = R(a[0]) * 1e9 + R(a[1]) * 1e4 + R(a[2]) < R(b[0]) * 1e9 + R(b[1]) * 1e4 + R(b[2]) ? [a, b] : [b, a];
    return `${t.kind}:${t.n}:${p.map(R).join(",")}:${q.map(R).join(",")}`;
  };
  for (const t of tris) for (let k = 0; k < 3; k++) {
    const e = ekey(t, t.p[k], t.p[(k + 1) % 3]);
    shared.set(e, (shared.get(e) ?? 0) + 1);
  }
  // Outline edges that are axis-aligned, grouped by the line they lie on; their ends, per line.
  type Edge = { lo: number; hi: number; t: Tri };
  const lines = new Map<string, { edges: Edge[]; ends: Set<number> }>();
  for (const t of tris)
    for (let k = 0; k < 3; k++) {
      const a = t.p[k],
        b = t.p[(k + 1) % 3];
      if (shared.get(ekey(t, a, b))! > 1) continue;
      const diff = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const ax = [0, 1, 2].filter((i) => Math.abs(diff[i]) > 1e-6);
      if (ax.length !== 1) continue;
      const i = ax[0];
      const lk = `${i}:${[0, 1, 2].filter((j) => j !== i).map((j) => R(a[j])).join(",")}`;
      const l = lines.get(lk) ?? { edges: [], ends: new Set<number>() };
      const lo = R(Math.min(a[i], b[i])),
        hi = R(Math.max(a[i], b[i]));
      if (hi - lo > 1200000) continue; // the far outer frame
      l.edges.push({ lo, hi, t });
      l.ends.add(lo);
      l.ends.add(hi);
      lines.set(lk, l);
    }
  for (const [lk, l] of lines) {
    const ends = [...l.ends].sort((x, y) => x - y);
    for (const e of l.edges) {
      // Any end strictly inside this edge? (binary search for the first end > lo)
      let lo = 0,
        hi = ends.length;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (ends[m] <= e.lo) lo = m + 1;
        else hi = m;
      }
      if (lo < ends.length && ends[lo] < e.hi) {
        // Only a crack if the end belongs to an edge that overlaps this one (faces meeting here).
        const at = ends[lo];
        const meets = l.edges.some((o) => o !== e && (o.lo === at || o.hi === at) && Math.min(o.hi, e.hi) - Math.max(o.lo, e.lo) >= 0 && o.t !== e.t);
        if (meets) say("tjunction", `crack on line ${lk} at ${(at / 1000).toFixed(1)}: a ${e.t.kind} edge ${(e.lo / 1000).toFixed(1)}…${(e.hi / 1000).toFixed(1)} (${e.t.where})`);
      }
    }
  }
  // ——— 5: rings clear of blocks ———
  for (const r of c.rings) {
    const n = [r.nx, r.ny, r.nz];
    let ax = -n[2],
      az = n[0];
    const al = Math.hypot(ax, az) || 1;
    ax /= al;
    az /= al;
    const bx = n[1] * az,
      by = n[2] * ax - n[0] * az,
      bz = -n[1] * ax;
    for (let k = 0; k < 48; k++) {
      const th = (k / 48) * Math.PI * 2;
      const x = r.x + (ax * Math.cos(th) + bx * Math.sin(th)) * r.r,
        y = r.y + by * Math.sin(th) * r.r,
        z = r.z + (az * Math.cos(th) + bz * Math.sin(th)) * r.r;
      const b = cellAt(x, y, z);
      if (b > 0 && SOLID[b]) {
        say("ring", `${r.kind} ring at (${r.x.toFixed(0)}, ${r.y.toFixed(0)}, ${r.z.toFixed(0)}) runs through ${BLOCKS[b].name}`);
        break;
      }
    }
  }
  const sum = Object.values(problems).reduce((a, b) => a + b, 0);
  console.log(`${d.id}: ${tris.length} triangles; ` + Object.entries(problems).map(([k, v]) => `${k} ${v}`).join(", "));
  total += sum;
}
console.log(total ? `FOUND ${total} problems` : "0 problems: no overlapping, hidden or misfacing faces, no transparent overlaps, no T-junction cracks, rings clear.");
process.exitCode = total ? 1 : 0;

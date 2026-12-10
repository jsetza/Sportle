/**
 * Sky Glide world meshing, shared by the TV (in a Web Worker) and the developer checks.
 *
 * - bakeLight: per-cell light from the open sky (flood fill from every open column, 1 level per
 *   block, so caves darken with depth and cave mouths fade in) and coloured light from glowing
 *   blocks (crystals, lanterns, lit windows, ember rock, glow caps, vents), one flood fill per
 *   colour channel.
 * - meshChunk: greedy meshing of one 32 × 32 column chunk into three vertex lists: solid blocks,
 *   still water and falling water. Each solid face carries per-corner ambient occlusion (the
 *   classic three-neighbour voxel rule), sky light and block light, sampled from the air cells
 *   in front of it. Faces merge only when every corner of every face has the same values, so
 *   merged quads light exactly like single blocks. Quad edges that would meet a neighbour's
 *   vertex mid-edge (a T-junction, which can leave pixel cracks) get that vertex too, and every
 *   edge on a chunk border is split at each block, so chunks always meet without cracks.
 *
 * Vertex layout (20 bytes, VERTEX_BYTES): position as 3 floats, then 8 bytes: normal (0..5 =
 * +x −x +y −y +z −z), block id, ambient occlusion (0..3), sky light (0..SKY), block light R, G, B
 * (0..15) and one extra (falls: foot height in blocks).
 */
import { AIR, B, CRYSTAL, CRYSTAL2, FALLS, FUNGUS, GRASS, LANTERN, LAVA, NX, NY, NZ, OX, OZ, SAND, SOLID, VENT, WATER, WINDOW, cellIndex } from "../shared/glide.ts";

export const CHUNK = 32;
export const VERTEX_BYTES = 20;
/** Sky light levels (one per block away from open sky). */
export const SKY = 24;
const N = NX * NY * NZ;
export type LightField = { sky: Uint8Array; r: Uint8Array; g: Uint8Array; b: Uint8Array };
/** Light given off by glowing blocks per channel (0..15). */
export const EMIT: Record<number, [number, number, number]> = {
  [LANTERN]: [15, 11, 5],
  [WINDOW]: [13, 10, 5],
  [CRYSTAL]: [4, 12, 15],
  [CRYSTAL2]: [13, 5, 12],
  [LAVA]: [15, 7, 2],
  [FUNGUS]: [3, 13, 10],
  [VENT]: [14, 8, 2],
};

/** Flood fill with one list per level (each cell is settled once, at its brightest). */
function flood(cells: Uint8Array, level: Uint8Array, buckets: number[][], top: number, step = 1) {
  const XY = NX * NY;
  for (let L = top; L > step; L--) {
    const list = buckets[L];
    for (let k = 0; k < list.length; k++) {
      const idx = list[k];
      if (level[idx] !== L) continue;
      const iy = idx % NY,
        col = (idx - iy) / NY,
        ix = col % NX,
        iz = (col - ix) / NX;
      const next = L - step;
      const go = (n: number) => {
        if (!SOLID[cells[n]] && level[n] < next) {
          level[n] = next;
          buckets[next].push(n);
        }
      };
      if (iy > 0) go(idx - 1);
      if (iy < NY - 1) go(idx + 1);
      if (ix > 0) go(idx - NY);
      if (ix < NX - 1) go(idx + NY);
      if (iz > 0) go(idx - XY);
      if (iz < NZ - 1) go(idx + XY);
    }
    buckets[L] = [];
  }
}
export function bakeLight(cells: Uint8Array): LightField {
  const sky = new Uint8Array(N);
  const colTop = new Int16Array(NX * NZ);
  for (let col = 0; col < NX * NZ; col++) {
    const base = col * NY;
    let t = -1;
    for (let iy = NY - 1; iy >= 0; iy--)
      if (SOLID[cells[base + iy]]) {
        t = iy;
        break;
      }
    colTop[col] = t;
    for (let iy = t + 1; iy < NY; iy++) sky[base + iy] = SKY;
  }
  let buckets: number[][] = Array.from({ length: SKY + 1 }, () => []);
  for (let iz = 0; iz < NZ; iz++)
    for (let ix = 0; ix < NX; ix++) {
      const col = iz * NX + ix,
        t = colTop[col];
      // Sky cells beside a roofed neighbour light it from the side.
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const jx = ix + dx,
          jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= NX || jz >= NZ) {
          // The open world past the edge lights roofed cells on the border.
          for (let iy = 0; iy <= t; iy++) {
            const idx = col * NY + iy;
            if (!SOLID[cells[idx]] && sky[idx] < SKY - 1) {
              sky[idx] = SKY - 1;
              buckets[SKY - 1].push(idx);
            }
          }
          continue;
        }
        const tj = colTop[jz * NX + jx];
        for (let iy = t + 1; iy <= tj; iy++) if (!SOLID[cells[(jz * NX + jx) * NY + iy]]) buckets[SKY].push(col * NY + iy);
      }
    }
  // Daylight fades over about 12 blocks (24 m) past an opening, so caves go properly dark.
  flood(cells, sky, buckets, SKY, 2);
  const r = new Uint8Array(N),
    g = new Uint8Array(N),
    b = new Uint8Array(N);
  const chans = [r, g, b];
  const lists: number[][][] = chans.map(() => Array.from({ length: 16 }, () => []));
  for (let idx = 0; idx < N; idx++) {
    const e = EMIT[cells[idx]];
    if (!e) continue;
    for (let c = 0; c < 3; c++)
      if (e[c] > chans[c][idx]) {
        chans[c][idx] = e[c];
        lists[c][e[c]].push(idx);
      }
  }
  for (let c = 0; c < 3; c++) flood(cells, chans[c], lists[c], 15);
  buckets = [];
  return { sky, r, g, b };
}

export type ChunkMesh = { cx: number; cz: number; solid: ArrayBuffer; water: ArrayBuffer; falls: ArrayBuffer; min: number[]; max: number[] };
/** Pack vertices (x, y, z, then 8 small integers each) into the 20-byte layout. */
function packVerts(v: number[]) {
  const n = v.length / 11;
  const buf = new ArrayBuffer(n * VERTEX_BYTES);
  const f = new Float32Array(buf),
    b = new Uint8Array(buf);
  for (let i = 0; i < n; i++) {
    const s = i * 11,
      o = i * 5;
    f[o] = v[s];
    f[o + 1] = v[s + 1];
    f[o + 2] = v[s + 2];
    for (let k = 0; k < 8; k++) b[o * 4 + 12 + k] = v[s + 3 + k];
  }
  return buf;
}
/** Read back one vertex (for checks): position, normal index, block, ao, sky, r, g, b, extra. */
export function readVertex(buf: ArrayBuffer, i: number) {
  const f = new Float32Array(buf, i * VERTEX_BYTES, 3),
    b = new Uint8Array(buf, i * VERTEX_BYTES + 12, 8);
  return { x: f[0], y: f[1], z: f[2], n: b[0], block: b[1], ao: b[2], sky: b[3], r: b[4], g: b[5], b: b[6], extra: b[7] };
}
export const NORMALS = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];
type Corner = { ao: number; sky: number; r: number; g: number; b: number };
/**
 * Mesh one chunk. `edge` is the height (m) of the ground or sea that continues past the map
 * edge: faces facing out of the map below it are left out (the outer plane covers them). Sea
 * water inside the map is meshed here like any water; `_sea` is kept for callers (unused).
 */
export function meshChunk(cells: Uint8Array, light: LightField, cx: number, cz: number, edge: number, _sea = false): ChunkMesh | null {
  const x0 = cx * CHUNK,
    z0 = cz * CHUNK;
  const at = (x: number, y: number, z: number) => {
    if (y < 0) return 1;
    if (x < 0 || z < 0 || x >= NX || z >= NZ || y >= NY) return AIR;
    return cells[(z * NX + x) * NY + y];
  };
  const skyAt = (x: number, y: number, z: number) => {
    if (y >= NY || x < 0 || z < 0 || x >= NX || z >= NZ) return SKY;
    if (y < 0) return 0;
    return light.sky[(z * NX + x) * NY + y];
  };
  const chan = (a: Uint8Array, x: number, y: number, z: number) => (y < 0 || y >= NY || x < 0 || z < 0 || x >= NX || z >= NZ ? 0 : a[(z * NX + x) * NY + y]);
  const solidAt = (x: number, y: number, z: number) => SOLID[at(x, y, z)] === 1;
  /** Lowest cell of the column of falling water through (x, y, z). */
  const footOf = (x: number, y: number, z: number) => {
    while (y > 0 && at(x, y - 1, z) === FALLS) y--;
    return y;
  };
  /** Corner values for the corner (du, dv) of a face whose front (air) cell is c. */
  const c3 = [0, 0, 0],
    s1 = [0, 0, 0],
    s2 = [0, 0, 0],
    cc = [0, 0, 0];
  const corner = (c: number[], u: number, v: number, du: number, dv: number): Corner => {
    s1[0] = c[0];
    s1[1] = c[1];
    s1[2] = c[2];
    s1[u] += du;
    s2[0] = c[0];
    s2[1] = c[1];
    s2[2] = c[2];
    s2[v] += dv;
    cc[0] = s1[0];
    cc[1] = s1[1];
    cc[2] = s1[2];
    cc[v] += dv;
    const a = solidAt(s1[0], s1[1], s1[2]),
      b2 = solidAt(s2[0], s2[1], s2[2]),
      k = solidAt(cc[0], cc[1], cc[2]);
    const ao = a && b2 ? 0 : 3 - ((a ? 1 : 0) + (b2 ? 1 : 0) + (k ? 1 : 0));
    // Light: average of the open cells among the four around the corner.
    let n = 1,
      sky = skyAt(c[0], c[1], c[2]),
      r = chan(light.r, c[0], c[1], c[2]),
      g = chan(light.g, c[0], c[1], c[2]),
      bl = chan(light.b, c[0], c[1], c[2]);
    const add = (p: number[], solid: boolean) => {
      if (solid) return;
      n++;
      sky += skyAt(p[0], p[1], p[2]);
      r += chan(light.r, p[0], p[1], p[2]);
      g += chan(light.g, p[0], p[1], p[2]);
      bl += chan(light.b, p[0], p[1], p[2]);
    };
    add(s1, a);
    add(s2, b2);
    if (!(a && b2)) add(cc, k);
    return { ao, sky: Math.round(sky / n), r: Math.round(r / n), g: Math.round(g / n), b: Math.round(bl / n) };
  };
  const pack = (q: Corner) => q.ao | (q.sky << 2) | (q.r << 7) | (q.g << 11) | (q.b << 15);
  type Quad = { axis: number; u: number; v: number; sg: number; plane: number; i: number; j: number; w: number; h: number; block: number; corners: Corner[]; extra: number };
  const solids: Quad[] = [],
    waters: Quad[] = [],
    falls: Quad[] = [];
  const size = [CHUNK, NY, CHUNK],
    base = [x0, 0, z0];
  const mask = new Float64Array(CHUNK * NY);
  const kind = new Uint8Array(CHUNK * NY);
  const c = [0, 0, 0];
  for (let axis = 0; axis < 3; axis++) {
    const u = axis === 0 ? 2 : 0,
      v = axis === 1 ? 2 : 1;
    const nu = size[u],
      nv = size[v];
    for (const sg of [1, -1]) {
      for (let d = 0; d < size[axis]; d++) {
        let any = false;
        mask.fill(0);
        for (let j = 0; j < nv; j++)
          for (let i = 0; i < nu; i++) {
            c[axis] = base[axis] + d;
            c[u] = base[u] + i;
            c[v] = base[v] + j;
            const b = at(c[0], c[1], c[2]);
            if (b === AIR) continue;
            c[axis] += sg;
            const outside = c[0] < 0 || c[2] < 0 || c[0] >= NX || c[2] >= NZ;
            const nb = at(c[0], c[1], c[2]);
            const k = j * nu + i;
            let m = 0,
              t = 0;
            if (SOLID[b]) {
              if (SOLID[nb]) continue;
              // Past the map edge the outer plane continues the ground or sea.
              if (outside && (c[1] + 1) * B <= edge + 0.01) continue;
              t = 1;
            } else if (b === WATER) {
              if (nb !== AIR || outside) continue;
              t = 2;
            } else if (b === FALLS) {
              if (nb !== AIR || outside) continue;
              t = 3;
            } else continue;
            // Corner values: identical corners can merge; otherwise the face stays on its own.
            const q = [corner(c, u, v, -1, -1), corner(c, u, v, 1, -1), corner(c, u, v, 1, 1), corner(c, u, v, -1, 1)];
            const foot = t === 3 ? footOf(c[0] - (axis === 0 ? sg : 0), c[1] - (axis === 1 ? sg : 0), c[2] - (axis === 2 ? sg : 0)) : 0;
            const p0 = pack(q[0]);
            const uniform = p0 === pack(q[1]) && p0 === pack(q[2]) && p0 === pack(q[3]);
            m = uniform ? 1 + b + 32 * (p0 + (1 << 19) * foot) : -(1 + k);
            mask[k] = m;
            kind[k] = t;
            any = true;
          }
        if (!any) continue;
        for (let j = 0; j < nv; j++)
          for (let i = 0; i < nu; ) {
            const k0 = j * nu + i;
            const m = mask[k0];
            if (!m) {
              i++;
              continue;
            }
            let w = 1,
              h = 1;
            if (m > 0) {
              while (i + w < nu && mask[k0 + w] === m) w++;
              grow: while (j + h < nv) {
                for (let kk = 0; kk < w; kk++) if (mask[(j + h) * nu + i + kk] !== m) break grow;
                h++;
              }
            }
            for (let hh = 0; hh < h; hh++) for (let kk = 0; kk < w; kk++) mask[(j + hh) * nu + i + kk] = 0;
            c[axis] = base[axis] + d;
            c[u] = base[u] + i;
            c[v] = base[v] + j;
            const b = at(c[0], c[1], c[2]);
            c[axis] += sg;
            const t = kind[k0];
            const corners = [corner(c, u, v, -1, -1), corner(c, u, v, 1, -1), corner(c, u, v, 1, 1), corner(c, u, v, -1, 1)];
            // (Merged quads are uniform: the whole quad shares its faces' corner values.)
            const extra = t === 3 ? footOf(c[0] - (axis === 0 ? sg : 0), c[1] - (axis === 1 ? sg : 0), c[2] - (axis === 2 ? sg : 0)) * B : 0;
            const quad: Quad = { axis, u, v, sg, plane: base[axis] + d + (sg > 0 ? 1 : 0), i: base[u] + i, j: base[v] + j, w, h, block: b, corners, extra };
            (t === 1 ? solids : t === 2 ? waters : falls).push(quad);
            i += w;
          }
      }
    }
  }
  if (!solids.length && !waters.length && !falls.length) return null;
  // Every quad corner (solid, water and falling water), to split edges where another quad's corner
  // sits mid-edge: shores and waterfall edges meet the rock without cracks too.
  const W = CHUNK + 1,
    H = NY + 1;
  const verts = new Uint8Array(W * H * W);
  const vkey = (x: number, y: number, z: number) => ((x - x0) * H + y) * W + (z - z0);
  const cornerCells = (q: Quad) => {
    const out: number[][] = [];
    for (const [a, bb] of [
      [q.i, q.j],
      [q.i + q.w, q.j],
      [q.i + q.w, q.j + q.h],
      [q.i, q.j + q.h],
    ]) {
      const p = [0, 0, 0];
      p[q.axis] = q.plane;
      p[q.u] = a;
      p[q.v] = bb;
      out.push(p);
    }
    return out;
  };
  for (const list of [solids, waters, falls]) for (const q of list) for (const p of cornerCells(q)) verts[vkey(p[0], p[1], p[2])] = 1;
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  const emit = (list: Quad[], split: boolean) => {
    const out: number[] = [];
    for (const q of list) {
      const P = cornerCells(q);
      const n = [0, 0, 0];
      n[q.axis] = q.sg;
      const vert = (p: number[], k: Corner) => {
        const x = OX + p[0] * B,
          y = p[1] * B,
          z = OZ + p[2] * B;
        if (x < lo[0]) lo[0] = x;
        if (y < lo[1]) lo[1] = y;
        if (z < lo[2]) lo[2] = z;
        if (x > hi[0]) hi[0] = x;
        if (y > hi[1]) hi[1] = y;
        if (z > hi[2]) hi[2] = z;
        out.push(x, y, z, q.axis * 2 + (q.sg > 0 ? 0 : 1), q.block, k.ao, k.sky, k.r, k.g, k.b, Math.min(255, Math.round(q.extra / B)));
      };
      // Facing: counter-clockwise seen from the front.
      const order = (a: number[], b: number[], cc2: number[], ka: Corner, kb: Corner, kc: Corner) => {
        const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
          e2 = [cc2[0] - a[0], cc2[1] - a[1], cc2[2] - a[2]];
        const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        if (cr[q.axis] * q.sg >= 0) {
          vert(a, ka);
          vert(b, kb);
          vert(cc2, kc);
        } else {
          vert(a, ka);
          vert(cc2, kc);
          vert(b, kb);
        }
      };
      // Points along each edge (T-junction fix), when splitting is on.
      let ring: { p: number[]; k: Corner }[] | null = null;
      if (split && (q.w > 1 || q.h > 1)) {
        const pts: { p: number[]; k: Corner }[] = [];
        let added = false;
        for (let e = 0; e < 4; e++) {
          const a = P[e],
            b = P[(e + 1) % 4];
          pts.push({ p: a, k: q.corners[e] });
          const len = Math.abs(a[q.u] - b[q.u]) + Math.abs(a[q.v] - b[q.v]);
          const axisE = a[q.u] !== b[q.u] ? q.u : q.v;
          const step = Math.sign(b[axisE] - a[axisE]);
          // On a chunk border every block gets a vertex, so both chunks match whatever they merged.
          const border = (axisE !== 0 && (a[0] === x0 || a[0] === x0 + CHUNK)) || (axisE !== 2 && (a[2] === z0 || a[2] === z0 + CHUNK));
          for (let s = 1; s < len; s++) {
            const p = a.slice();
            p[axisE] += step * s;
            if (border || verts[vkey(p[0], p[1], p[2])]) {
              pts.push({ p, k: q.corners[0] });
              added = true;
            }
          }
        }
        if (added) ring = pts;
      }
      if (ring) {
        // Fan from the centre (merged faces are uniform, so every point shares the corner values).
        const ctr = [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2, (P[0][2] + P[2][2]) / 2];
        for (let e = 0; e < ring.length; e++) order(ctr, ring[e].p, ring[(e + 1) % ring.length].p, q.corners[0], ring[e].k, ring[(e + 1) % ring.length].k);
        continue;
      }
      const k = q.corners;
      // Split along the diagonal that keeps occlusion gradients smooth.
      if (k[0].ao + k[2].ao >= k[1].ao + k[3].ao) {
        order(P[0], P[1], P[2], k[0], k[1], k[2]);
        order(P[0], P[2], P[3], k[0], k[2], k[3]);
      } else {
        order(P[1], P[2], P[3], k[1], k[2], k[3]);
        order(P[1], P[3], P[0], k[1], k[3], k[0]);
      }
    }
    return packVerts(out);
  };
  const solid = emit(solids, true),
    water = emit(waters, true),
    fall = emit(falls, true);
  return { cx, cz, solid, water, falls: fall, min: lo, max: hi };
}

/**
 * Per column, for the water shader (256 × 256 RGBA): R = shore foam (1 at the water's edge,
 * fading over 4 blocks), G = water depth (m × 8), B = water here (255), A = surface height (m).
 */
export function waterMap(cells: Uint8Array) {
  const out = new Uint8Array(NX * NZ * 4);
  const surf = new Int16Array(NX * NZ).fill(-1);
  for (let col = 0; col < NX * NZ; col++) {
    const base = col * NY;
    for (let iy = NY - 2; iy >= 0; iy--)
      if (cells[base + iy] === WATER && !SOLID[cells[base + iy + 1]] && cells[base + iy + 1] !== WATER) {
        surf[col] = iy;
        let dep = 0;
        while (iy - dep >= 0 && cells[base + iy - dep] === WATER) dep++;
        out[col * 4 + 1] = Math.min(255, dep * B * 8);
        out[col * 4 + 2] = 255;
        out[col * 4 + 3] = Math.min(255, (iy + 1) * B);
        break;
      }
  }
  // Distance (in blocks, up to 4) from each water column to land at its surface height.
  const dist = new Uint8Array(NX * NZ).fill(255);
  let q: number[] = [];
  for (let iz = 0; iz < NZ; iz++)
    for (let ix = 0; ix < NX; ix++) {
      const col = iz * NX + ix,
        iy = surf[col];
      if (iy < 0) continue;
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const jx = ix + dx,
          jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= NX || jz >= NZ) continue;
        if (SOLID[cells[(jz * NX + jx) * NY + iy]] || SOLID[cells[(jz * NX + jx) * NY + iy + 1]]) {
          dist[col] = 0;
          q.push(col);
          break;
        }
      }
    }
  for (let d = 0; d < 4 && q.length; d++) {
    const next: number[] = [];
    for (const col of q) {
      const ix = col % NX,
        iz = (col - ix) / NX;
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const jx = ix + dx,
          jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= NX || jz >= NZ) continue;
        const j = jz * NX + jx;
        if (surf[j] >= 0 && dist[j] > d + 1) {
          dist[j] = d + 1;
          next.push(j);
        }
      }
    }
    q = next;
  }
  for (let col = 0; col < NX * NZ; col++) if (dist[col] < 5) out[col * 4] = Math.round(255 * (1 - dist[col] / 5));
  return out;
}

/** Sky light (0..1) at a world point, for cave darkness at the camera. */
export function skyLightAt(light: LightField | null, x: number, y: number, z: number) {
  if (!light) return 1;
  const ix = Math.floor((x - OX) / B),
    iy = Math.floor(y / B),
    iz = Math.floor((z - OZ) / B);
  if (iy >= NY || ix < 0 || iz < 0 || ix >= NX || iz >= NZ) return 1;
  if (iy < 0) return 0;
  return light.sky[cellIndex(ix, iy, iz)] / SKY;
}

/** Height and block of the ground or sea that continues past the map edge. */
export function outerFor(def: { sea: number; canyon?: { top: number }; town?: { ground: number } }) {
  if (def.sea > 0) return { y: def.sea, water: true, block: SAND };
  if (def.canyon) return { y: def.canyon.top, water: false, block: SAND };
  if (def.town) return { y: def.town.ground, water: false, block: GRASS };
  return { y: 8, water: false, block: GRASS };
}

/**
 * The ground or sea past the map edge, out to ±7000 m: a frame of triangles around the map whose
 * inner edge has a vertex at every block, so it meets the world's border faces without cracks.
 */
export function outerFrame(y: number, water: boolean, block: number) {
  const F = 7000,
    x0 = OX,
    x1 = OX + NX * B,
    z0 = OZ,
    z1 = OZ + NZ * B;
  const v: number[] = [];
  const sky = SKY;
  const vert = (x: number, z: number) => v.push(x, y, z, 2, water ? 5 : block, 3, sky, 0, 0, 0, 0);
  const strip = (inner: number[][], far: number[][]) => {
    // Fan from the first far corner over the inner points, then close with the other far corner.
    const [fa, fb] = far;
    for (let i = 0; i + 1 < inner.length; i++) {
      vert(fa[0], fa[1]);
      vert(inner[i + 1][0], inner[i + 1][1]);
      vert(inner[i][0], inner[i][1]);
    }
    vert(fa[0], fa[1]);
    vert(fb[0], fb[1]);
    vert(inner[inner.length - 1][0], inner[inner.length - 1][1]);
  };
  const line = (ax: number, az: number, bx: number, bz: number, ends: boolean) => {
    const pts: number[][] = [];
    if (ends) pts.push([ax < bx ? -F : ax, az < bz ? -F : az]);
    const n = Math.round(Math.hypot(bx - ax, bz - az) / B);
    for (let i = 0; i <= n; i++) pts.push([ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n]);
    return pts;
  };
  // North (z < z0): inner edge from x=-F..F along z0.
  strip([[-F, z0], ...line(x0, z0, x1, z0, false), [F, z0]], [[-F, -F], [F, -F]]);
  // South (z > z1).
  strip([[F, z1], ...line(x1, z1, x0, z1, false), [-F, z1]], [[F, F], [-F, F]]);
  // West (x < x0) between z0 and z1.
  strip(line(x0, z1, x0, z0, false), [[-F, z1], [-F, z0]]);
  // East (x > x1).
  strip(line(x1, z0, x1, z1, false), [[F, z0], [F, z1]]);
  // Fix facing: every triangle must face up (counter-clockwise seen from above).
  const n = v.length / 11;
  for (let t = 0; t < n; t += 3) {
    const a = t * 11,
      b = (t + 1) * 11,
      c = (t + 2) * 11;
    const cr = (v[b + 2] - v[a + 2]) * (v[c] - v[a]) - (v[b] - v[a]) * (v[c + 2] - v[a + 2]);
    if (cr < 0) for (let k = 0; k < 11; k++) [v[b + k], v[c + k]] = [v[c + k], v[b + k]];
  }
  const buf = new ArrayBuffer(n * VERTEX_BYTES);
  const f = new Float32Array(buf),
    by = new Uint8Array(buf);
  for (let i = 0; i < n; i++) {
    f[i * 5] = v[i * 11];
    f[i * 5 + 1] = v[i * 11 + 1];
    f[i * 5 + 2] = v[i * 11 + 2];
    for (let k = 0; k < 8; k++) by[i * 20 + 12 + k] = v[i * 11 + 3 + k];
  }
  return { buf, n };
}

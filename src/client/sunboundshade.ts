/**
 * How open each spot of a model is to the sky, worked out once when the model is made: corners,
 * the undersides of ledges and the foot of a wall come out dark at no cost to a frame. It rides
 * in the fraction of the vertex's kind (0 open, 0.5 closed), which SOLID_FS in sunboundgfx.ts reads.
 *
 * Instead of casting rays, all the model's surface is poured into a coarse grid of boxes and
 * blurred. A spot is as closed in as there is surface around the point a little way out from it.
 * That takes milliseconds, is smooth by nature, and never flickers. No DOM.
 */
const V = 14,
  KIND_AT = 12,
  BONE_AT = 13;
/** Most boxes along one side, and most triangles that splitting may add to a model. */
const SIDE = 88,
  EXTRA = 1200;

type Grid = { cell: number; o: number[]; n: number[]; d: Float32Array };
/** Surface per box, blurred: 1 where one whole flat sheet passes through. */
function pour(m: Float32Array, tris: number[], lo: number[], hi: number[], cell: number): Grid {
  const o = lo.map((v) => v - cell * 3),
    n = hi.map((v, k) => Math.ceil((v - o[k]) / cell) + 4),
    [nx, ny] = n,
    d = new Float32Array(n[0] * n[1] * n[2]);
  for (const t of tris) {
    const a = t,
      b = t + V,
      c = t + V * 2;
    const ux = m[b] - m[a], uy = m[b + 1] - m[a + 1], uz = m[b + 2] - m[a + 2],
      vx = m[c] - m[a], vy = m[c + 1] - m[a + 1], vz = m[c + 2] - m[a + 2];
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2 / (cell * cell);
    if (!(area > 1e-9)) continue;
    // Points spread evenly over the triangle (the R2 sequence, folded).
    const k = Math.min(20000, Math.max(1, Math.ceil(area * 3))),
      w = area / k;
    for (let i = 0; i < k; i++) {
      let p = (0.5 + i * 0.7548776662) % 1,
        q = (0.5 + i * 0.569840291) % 1;
      if (p + q > 1) (p = 1 - p), (q = 1 - q);
      const x = (m[a] + ux * p + vx * q - o[0]) / cell, y = (m[a + 1] + uy * p + vy * q - o[1]) / cell, z = (m[a + 2] + uz * p + vz * q - o[2]) / cell;
      const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z),
        fx = x - ix, fy = y - iy, fz = z - iz,
        at = ix + nx * (iy + ny * iz);
      for (let e = 0; e < 8; e++) d[at + (e & 1) + (e & 2 ? nx : 0) + (e & 4 ? nx * ny : 0)] += w * (e & 1 ? fx : 1 - fx) * (e & 2 ? fy : 1 - fy) * (e & 4 ? fz : 1 - fz);
    }
  }
  for (let pass = 0; pass < 2; pass++)
    for (const s of [1, nx, nx * ny]) {
      let before = 0;
      for (let i = s; i < d.length - s; i++) {
        // In place along x; the other two need what stood there before, one line back.
        if (s === 1) {
          const now = d[i];
          d[i] = (before + 2 * now + d[i + 1]) / 4;
          before = now;
        }
      }
      if (s > 1) {
        const line = new Float32Array(s);
        for (let i = 0; i + s < d.length; i++) {
          const now = d[i];
          d[i] = (line[i % s] + 2 * now + d[i + s]) / 4;
          line[i % s] = now;
        }
      }
    }
  return { cell, o, n, d };
}
const FLAT = 0.33;
function dense({ cell, o, n, d }: Grid, px: number, py: number, pz: number) {
  const x = (px - o[0]) / cell, y = (py - o[1]) / cell, z = (pz - o[2]) / cell,
    ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  if (ix < 0 || iy < 0 || iz < 0 || ix > n[0] - 2 || iy > n[1] - 2 || iz > n[2] - 2) return 0;
  const fx = x - ix, fy = y - iy, fz = z - iz,
    at = ix + n[0] * (iy + n[1] * iz);
  let s = 0;
  for (let e = 0; e < 8; e++) s += d[at + (e & 1) + (e & 2 ? n[0] : 0) + (e & 4 ? n[0] * n[1] : 0)] * (e & 1 ? fx : 1 - fx) * (e & 2 ? fy : 1 - fy) * (e & 4 ? fz : 1 - fz);
  return s / FLAT;
}
/** Cut every edge longer than `most` in half, again and again. Neighbours cut the same edge alike, so no gaps open. */
function split(m: Float32Array, most: number): Float32Array {
  const out: number[] = [],
    far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
    half = (a: number[], b: number[]) => {
      const c = a.map((v, i) => (v + b[i]) / 2),
        l = Math.hypot(c[3], c[4], c[5]) || 1;
      (c[3] /= l), (c[4] /= l), (c[5] /= l);
      return c;
    };
  const go = (a: number[], b: number[], c: number[], left: number) => {
    const e = [far(a, b), far(b, c), far(c, a)],
      l = Math.max(...e);
    if (l <= most || !left) return void out.push(...a, ...b, ...c);
    if (e[0] === l) { const h = half(a, b); go(a, h, c, left - 1), go(h, b, c, left - 1); }
    else if (e[1] === l) { const h = half(b, c); go(a, b, h, left - 1), go(a, h, c, left - 1); }
    else { const h = half(c, a); go(a, b, h, left - 1), go(h, b, c, left - 1); }
  };
  for (let i = 0; i < m.length; i += V * 3) go([...m.subarray(i, i + V)], [...m.subarray(i + V, i + V * 2)], [...m.subarray(i + V * 2, i + V * 3)], 12);
  return new Float32Array(out);
}
/** How many triangles `split` would add, near enough. */
function added(m: Float32Array, most: number) {
  let n = 0;
  for (let i = 0; i < m.length; i += V * 3) {
    let l = 0, s = 1e9;
    for (let k = 0; k < 3; k++) {
      const a = i + k * V, b = i + ((k + 1) % 3) * V, d = Math.hypot(m[a] - m[b], m[a + 1] - m[b + 1], m[a + 2] - m[b + 2]);
      (l = Math.max(l, d)), (s = Math.min(s, d));
    }
    n += Math.max(1, l / most) * Math.max(1, (s / most) * 1.3) * (l > most ? 1.4 : 1) - 1;
  }
  return n;
}
/**
 * `foot`: it stands on the ground at its own zero, which closes in what is near it.
 * `cut`: big flat faces may be divided so the dark stays in the corner.
 */
export function shade(m: Float32Array, { foot = false, cut = false } = {}): Float32Array {
  const lo0 = [Infinity, Infinity, Infinity], hi0 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.length; i += V) for (let k = 0; k < 3; k++) (lo0[k] = Math.min(lo0[k], m[i + k])), (hi0[k] = Math.max(hi0[k], m[i + k]));
  const whole = Math.max(...hi0.map((v, k) => v - lo0[k]));
  if (cut) {
    let most = Math.max(0.5, whole / 60);
    const room = Math.min(EXTRA, m.length / 84);
    while (added(m, most) > room) most *= 1.25;
    // What is reckoned is on the low side, so count.
    let more = split(m, most);
    while (more.length - m.length > room * 42) more = split(m, (most *= 1.3));
    m = more;
  } else m = m.slice();
  // Each bone's part keeps its own measure: they only come together when it is posed.
  const parts = new Map<number, number[]>();
  for (let i = 0; i < m.length; i += V * 3) {
    const b = Math.floor(m[i + BONE_AT] + 1e-4);
    parts.has(b) ? parts.get(b)!.push(i) : parts.set(b, [i]);
  }
  for (const tris of parts.values()) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const t of tris) for (let v = 0; v < 3; v++) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], m[t + v * V + k])), (hi[k] = Math.max(hi[k], m[t + v * V + k]));
    const size = Math.max(...hi.map((v, k) => v - lo[k]));
    if (!(size > 1e-6)) continue;
    // Two reaches: a tight one for joints and steps, a wide one for rooms and undersides.
    const tight = Math.max(size / SIDE, Math.min(0.28, size / 26)),
      wide = Math.max(tight * 2.6, Math.min(1.1, size / 10)),
      near = pour(m, tris, lo, hi, tight),
      room = pour(m, tris, lo, hi, wide),
      spare = Math.exp(-2);
    for (const t of tris)
      for (let v = 0; v < 3; v++) {
        const i = t + v * V,
          [x, y, z, a, b, c] = m.subarray(i, i + 6);
        let shut = 0;
        for (const [g, k] of [[near, 0.55], [room, 0.6]] as const) {
          const r = g.cell * 2.1;
          let q = dense(g, x + a * r, y + b * r, z + c * r) - spare;
          if (foot) q += 0.8 * Math.exp(-(((y + b * r) / (g.cell * 1.3)) ** 2) / 2) * Math.min(1, 1.2 - Math.max(0, b));
          shut += k * Math.min(1, Math.max(0, q));
        }
        const kind = Math.floor(m[i + KIND_AT] + 0.02),
          // Lamps and embers are what lights a corner.
          open = m[i + 11] > 0.5 ? 1 : 1 - Math.min(0.56, shut * 0.6);
        m[i + KIND_AT] = kind + (1 - open) * 0.5;
      }
  }
  return m;
}

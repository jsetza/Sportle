/**
 * A big model cut into places: its triangles put in order by where they are, so that only the
 * places in view need to be sent to the graphics card. No DOM and no WebGL: the workshop does it.
 */
const W = 14;
/** For each part: its first vertex, how many, the middle of it and how far it reaches. */
export const PART = 6;
/** Only worth it for something wide and heavy that stands still as one piece. */
export function partsOf(data: Float32Array): { data: Float32Array<ArrayBuffer>; parts: Float32Array<ArrayBuffer> } | null {
  const n = data.length / W / 3;
  if (n < 6000) return null;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < data.length; i += W) {
    if (data[i + W - 1] >= 1) return null;
    x0 = Math.min(x0, data[i]); x1 = Math.max(x1, data[i]); z0 = Math.min(z0, data[i + 2]); z1 = Math.max(z1, data[i + 2]);
  }
  const wide = Math.max(x1 - x0, z1 - z0);
  if (wide < 60) return null;
  const cell = Math.max(22, wide / 24), across = Math.ceil((x1 - x0) / cell) + 1;
  const key = new Uint32Array(n), size = new Map<number, number>();
  for (let t = 0; t < n; t++) {
    const o = t * W * 3, at = (k: number) => (data[o + k] + data[o + W + k] + data[o + 2 * W + k]) / 3;
    const k = (key[t] = Math.floor((at(0) - x0) / cell) + across * Math.floor((at(2) - z0) / cell));
    size.set(k, (size.get(k) ?? 0) + 1);
  }
  const keys = [...size.keys()].sort((a, b) => a - b), from = new Map<number, number>(), out = new Float32Array(data.length), parts = new Float32Array(keys.length * PART);
  let at = 0;
  for (const k of keys) from.set(k, at), (at += size.get(k)!);
  const next = new Map(from);
  for (let t = 0; t < n; t++) {
    const to = next.get(key[t])!;
    next.set(key[t], to + 1);
    out.set(data.subarray(t * W * 3, (t + 1) * W * 3), to * W * 3);
  }
  keys.forEach((k, i) => {
    const a = from.get(k)! * 3, c = size.get(k)! * 3, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let v = a; v < a + c; v++) for (let j = 0; j < 3; j++) (lo[j] = Math.min(lo[j], out[v * W + j])), (hi[j] = Math.max(hi[j], out[v * W + j]));
    parts.set([a, c, (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2], i * PART);
  });
  return { data: out, parts };
}

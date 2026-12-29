/**
 * Dust, sparks and spray: one fixed block of numbers, reused for as long as the page is open.
 * Nothing is allocated while playing, and drawing order comes from a counting sort. No DOM.
 */
export type Mote = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; age: number; s0: number; s1: number; r: number; g: number; b: number; /** Above 0: smoke, that much of it. Below: light. */ a: number; drag: number; fall: number; stretch: number; seed: number };
const N = 18,
  /** Numbers a particle takes on the way to the card. */
  OUT = 12,
  SHELVES = 256;
const d2 = (a: Float64Array, o: number, e: readonly [number, number, number]) => (a[o] - e[0]) ** 2 + (a[o + 1] - e[1]) ** 2 + (a[o + 2] - e[2]) ** 2;
export class Motes {
  readonly most: number;
  /** How many may be alive now; the oldest make way. */
  cap: number;
  /** Ready to send: `count` × 12 numbers, farthest first. */
  readonly data: Float32Array;
  count = 0;
  /** How much of the picture all of them together paint over (1: about once), and how much they may before the surplus thins out. */
  area = 0;
  budget = 5;
  private share = 1;
  /** Alive (those are the first `n` rows). */
  n = 0;
  private a: Float64Array;
  private shelf: Uint8Array;
  private tally = new Uint32Array(SHELVES + 1);
  constructor(most = 3700) {
    this.most = this.cap = most;
    this.a = new Float64Array(most * N);
    this.data = new Float32Array(most * OUT);
    this.shelf = new Uint8Array(most);
  }
  clear() {
    this.n = this.count = 0;
  }
  add(p: Partial<Mote> & { x: number; y: number; z: number }) {
    let i = this.n;
    if (i >= Math.min(this.cap, this.most)) {
      // Full: take the place of the one nearest its end among a few.
      let best = 0,
        old = -1;
      for (let k = 0; k < 6; k++) {
        const j = (Math.random() * this.n) | 0,
          f = this.a[j * N + 7] / this.a[j * N + 6];
        if (f > old) (old = f), (best = j);
      }
      i = best;
    } else this.n++;
    const a = this.a,
      o = i * N;
    a[o] = p.x;
    a[o + 1] = p.y;
    a[o + 2] = p.z;
    a[o + 3] = p.vx ?? 0;
    a[o + 4] = p.vy ?? 0;
    a[o + 5] = p.vz ?? 0;
    a[o + 6] = p.life ?? 1;
    a[o + 7] = p.age ?? 0;
    a[o + 8] = p.s0 ?? 0.2;
    a[o + 9] = p.s1 ?? 0.6;
    a[o + 10] = p.r ?? 0.62;
    a[o + 11] = p.g ?? 0.42;
    a[o + 12] = p.b ?? 0.25;
    a[o + 13] = p.a ?? 0.5;
    a[o + 14] = p.drag ?? 1;
    a[o + 15] = p.fall ?? 0;
    a[o + 16] = p.stretch ?? 0;
    a[o + 17] = p.seed ?? Math.random();
  }
  /** Something goes off at (x, y, z): the smoke and dust round it are pushed out, up to `v` m/s, fading over `r` metres. Sparks have weight and don't care. */
  gust(x: number, y: number, z: number, r: number, v: number) {
    const a = this.a;
    for (let i = 0; i < this.n; i++) {
      const o = i * N;
      if (a[o + 16] || a[o + 7] < 0.12) continue;
      const dx = a[o] - x, dy = a[o + 1] - y, dz = a[o + 2] - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d >= r || d < 1e-3) continue;
      const w = (v * (1 - d / r)) / d;
      a[o + 3] += dx * w;
      a[o + 4] += Math.max(dy * w, 0) + v * 0.12 * (1 - d / r);
      a[o + 5] += dz * w;
    }
  }
  private move(from: number, to: number) {
    if (from !== to) this.a.copyWithin(to * N, from * N, from * N + N);
  }
  /** Move everything on by `dt` and lay it out for the card, seen from `eye`. Returns how many to draw. */
  step(dt: number, eye: readonly [number, number, number], fwd?: readonly [number, number, number]): number {
    const a = this.a,
      d = this.data,
      shelf = this.shelf,
      tally = this.tally.fill(0);
    let shown = 0;
    for (let i = 0; i < this.n; ) {
      const o = i * N,
        age = (a[o + 7] += dt);
      if (age >= a[o + 6]) {
        this.move(--this.n, i);
        continue;
      }
      const drag = a[o + 14] ? Math.exp(-a[o + 14] * dt) : 1;
      a[o + 3] *= drag;
      a[o + 4] = a[o + 4] * drag - a[o + 15] * dt;
      a[o + 5] *= drag;
      a[o] += a[o + 3] * dt;
      a[o + 1] += a[o + 4] * dt;
      a[o + 2] += a[o + 5] * dt;
      const x = a[o] - eye[0],
        y = a[o + 1] - eye[1],
        z = a[o + 2] - eye[2],
        l = x * x + y * y + z * z;
      // Behind the eye there is nothing to draw, but it lives on. Shelf 0 is the farthest.
      if (fwd && x * fwd[0] + y * fwd[1] + z * fwd[2] < -a[o + 9] * 2) shelf[i] = 255;
      else {
        const s = 254 - Math.min(254, Math.max(0, (Math.log2(l + 0.02) + 6) * 9.5)) | 0;
        shelf[i] = s;
        tally[s + 1]++;
        shown++;
      }
      i++;
    }
    for (let s = 1; s <= SHELVES; s++) tally[s] += tally[s - 1];
    // Eased, so that nothing is seen to go: quickly down, slowly back.
    const want = Math.min(1, this.budget / Math.max(1e-6, this.area));
    this.share += (want - this.share) * (1 - Math.exp(-dt * (want < this.share ? 9 : 2)));
    this.area = 0;
    for (let i = 0; i < this.n; i++) {
      if (shelf[i] === 255) continue;
      const o = i * N,
        q = tally[shelf[i]]++ * OUT,
        k = a[o + 7] / a[o + 6],
        al = a[o + 13],
        size = a[o + 8] + (a[o + 9] - a[o + 8]) * Math.sqrt(k),
        st = a[o + 16] ? (a[o + 16] / Math.max(0.004, size)) * 0.2 : 0;
      // Big and near: what costs. The small ones, and all that is far off, always stay.
      const near = (size * size) / Math.max(0.3, d2(a, o, eye));
      let thin = 1;
      if (near > 0.02) {
        this.area += Math.min(1, near);
        if (this.share < 0.995) thin = Math.min(1, Math.max(0, (this.share * 1.2 - ((a[o + 17] * 7.137) % 1)) * 5));
      }
      d[q] = a[o] - eye[0];
      d[q + 1] = a[o + 1] - eye[1];
      d[q + 2] = a[o + 2] - eye[2];
      d[q + 3] = thin > 0 ? size : 0;
      d[q + 4] = a[o + 10];
      d[q + 5] = a[o + 11];
      d[q + 6] = a[o + 12];
      d[q + 7] = (al > 0 ? al * Math.min(1, k * 6) * (1 - k) ** 1.2 : al * (1 - k * k)) * thin;
      d[q + 8] = a[o + 3] * st;
      d[q + 9] = a[o + 4] * st;
      d[q + 10] = a[o + 5] * st;
      d[q + 11] = a[o + 17];
    }
    return (this.count = shown);
  }
}

/**
 * SUNBOUND: what is left in the sand. Prints under every pair of feet, grooves from a slide, ruts
 * behind a sled, furrows where a blade or a boss came down. Flat pieces laid on the dunes and
 * filled in by the wind; the shapes of the dunes themselves never change.
 */
import { forward, rightOf, type V3 } from "../shared/sunbound.ts";
import { height } from "../shared/sunboundworld.ts";

type Print = { x: number; z: number; h: number; t: number; k: number; side: number };
type Rut = { x: number; z: number; h: number; t: number; w: number; deep: number };
type Scar = { x: number; z: number; h: number; t: number; l: number; w: number; ring: boolean };
const DARK: V3 = [0.09, 0.04, 0.016],
  PALE: V3 = [0.46, 0.25, 0.12];
const LIFE = { print: 45, rut: 34, scar: 26 };

export class Tracks {
  /** Scales with the sand particle setting. */
  amount = 1;
  private prints: Print[] = [];
  private ruts = new Map<string, Rut[]>();
  private scars: Scar[] = [];
  private gone = new Map<string | number, number>();
  clear() {
    this.prints = [];
    this.ruts.clear();
    this.scars = [];
    this.gone.clear();
  }
  print(x: number, z: number, h: number, side: number, t: number, k = 1) {
    const r = rightOf(h);
    this.prints.push({ x: x + r[0] * 0.13 * side * k, z: z + r[2] * 0.13 * side * k, h, t, k, side });
    if (this.prints.length > 260 * this.amount) this.prints.shift();
  }
  /** Somebody who is only seen, not heard from: a print each time they have gone a stride. True on the step. */
  walked(id: string | number, x: number, z: number, h: number, phase: number, t: number, k = 1): boolean {
    const n = Math.floor(phase / Math.PI);
    const last = this.gone.get(id);
    this.gone.set(id, n);
    if (last === undefined || n === last) return false;
    this.print(x, z, h, n % 2 ? 1 : -1, t, k);
    return true;
  }
  /** A runner's line. `id` is one runner; lift it and the line breaks. */
  rut(id: string, x: number, z: number, h: number, t: number, w: number, deep: number) {
    let l = this.ruts.get(id);
    if (!l) this.ruts.set(id, (l = []));
    const q = l[l.length - 1];
    if (q && Math.hypot(q.x - x, q.z - z) < 1.1) return;
    l.push({ x, z, h, t, w, deep });
    if (l.length > 110) l.shift();
  }
  scar(x: number, z: number, h: number, l: number, w: number, t: number, ring = false) {
    this.scars.push({ x, z, h, t, l, w, ring });
    if (this.scars.length > 40) this.scars.shift();
  }
  draw(out: number[], eye: V3, t: number) {
    const at = (x: number, z: number): V3 => [x - eye[0], height(x, z) + 0.02 - eye[1], z - eye[2]];
    const tri = (a: V3, b: V3, c: V3, k: V3, x: number, y: number, z: number) => {
      out.push(...a, k[0] * x, k[1] * x, k[2] * x, x, ...b, k[0] * y, k[1] * y, k[2] * y, y, ...c, k[0] * z, k[1] * z, k[2] * z, z);
    };
    this.prints = this.prints.filter((m) => t - m.t < LIFE.print);
    for (const m of this.prints) {
      if (Math.hypot(m.x - eye[0], m.z - eye[2]) > 40) continue;
      const a = 0.44 * (1 - (t - m.t) / LIFE.print),
        f = forward(m.h),
        r = rightOf(m.h);
      const P = (u: number, w: number) => at(m.x + (f[0] * w + r[0] * u) * m.k, m.z + (f[2] * w + r[2] * u) * m.k);
      const quad = (u: number, w0: number, w1: number, k: V3, al: number, off = 0) => {
        const c = [P(off - u, w0), P(off + u, w0), P(off + u * 0.8, w1), P(off - u * 0.8, w1)];
        tri(c[0], c[1], c[2], k, al, al, al), tri(c[0], c[2], c[3], k, al, al, al);
      };
      quad(0.055, -0.14, -0.03, DARK, a);
      quad(0.062, 0, 0.14, DARK, a);
      // The toe pushes a lip up in front, and the outside edge stands a little proud.
      quad(0.05, 0.14, 0.18, PALE, a * 0.6);
      quad(0.012, -0.12, 0.12, PALE, a * 0.35, 0.075 * m.side);
    }
    for (const [id, l] of this.ruts) {
      while (l.length && t - l[0].t > LIFE.rut) l.shift();
      if (!l.length) this.ruts.delete(id);
      for (let i = 1; i < l.length; i++) {
        const p = l[i - 1],
          q = l[i];
        const far = Math.hypot(q.x - eye[0], q.z - eye[2]);
        if (far > 120 || Math.hypot(p.x - q.x, p.z - q.z) > 6) continue;
        const al = (o: Rut) => 0.5 * o.deep * (1 - (t - o.t) / LIFE.rut) * Math.min(1, (120 - far) / 40),
          a = al(p),
          b = al(q),
          rp = rightOf(p.h),
          rq = rightOf(q.h);
        const band = (u0: number, u1: number, k: V3, s: number) => {
          const A = at(p.x + rp[0] * u0 * p.w, p.z + rp[2] * u0 * p.w),
            B = at(p.x + rp[0] * u1 * p.w, p.z + rp[2] * u1 * p.w),
            C = at(q.x + rq[0] * u1 * q.w, q.z + rq[2] * u1 * q.w),
            D = at(q.x + rq[0] * u0 * q.w, q.z + rq[2] * u0 * q.w);
          tri(A, B, C, k, a * s, a * s, b * s), tri(A, C, D, k, a * s, b * s, b * s);
        };
        band(-0.5, 0.5, DARK, 1);
        band(-0.75, -0.5, PALE, 0.45);
        band(0.5, 0.75, PALE, 0.45);
      }
    }
    this.scars = this.scars.filter((m) => t - m.t < LIFE.scar);
    for (const m of this.scars) {
      if (Math.hypot(m.x - eye[0], m.z - eye[2]) > 60) continue;
      const a = 0.5 * (1 - (t - m.t) / LIFE.scar),
        f = forward(m.h),
        r = rightOf(m.h);
      if (m.ring) {
        const P = (i: number, q: number) => at(m.x + Math.sin((i / 24) * 6.2832) * q, m.z + Math.cos((i / 24) * 6.2832) * q);
        for (let i = 0; i < 24; i++) {
          const [A, B, C, D] = [P(i, m.l - m.w), P(i + 1, m.l - m.w), P(i + 1, m.l), P(i, m.l)],
            [E, F] = [P(i + 1, m.l + m.w * 0.5), P(i, m.l + m.w * 0.5)];
          tri(A, B, C, DARK, 0, 0, a), tri(A, C, D, DARK, 0, a, a);
          tri(D, C, E, PALE, a * 0.5, a * 0.5, 0), tri(D, E, F, PALE, a * 0.5, 0, 0);
        }
        continue;
      }
      // A furrow: deepest in the middle, a point at either end.
      const P = (u: number, w: number) => at(m.x + f[0] * w + r[0] * u, m.z + f[2] * w + r[2] * u);
      const n = 5;
      for (let i = 0; i < n; i++) {
        const w0 = (i / n - 0.5) * m.l,
          w1 = ((i + 1) / n - 0.5) * m.l,
          k0 = Math.sin((i / n) * Math.PI) * m.w,
          k1 = Math.sin(((i + 1) / n) * Math.PI) * m.w;
        tri(P(-k0, w0), P(k0, w0), P(k1, w1), DARK, a, a, a), tri(P(-k0, w0), P(k1, w1), P(-k1, w1), DARK, a, a, a);
        for (const s of [-1, 1]) tri(P(k0 * s, w0), P(k0 * 1.7 * s, w0), P(k1 * s, w1), PALE, a * 0.5, 0, a * 0.5), tri(P(k0 * 1.7 * s, w0), P(k1 * 1.7 * s, w1), P(k1 * s, w1), PALE, 0, 0, a * 0.5);
      }
    }
  }
}

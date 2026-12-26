/**
 * The Sahrakai: a round, ringed body tapering into the sand, and a mouth like the end of a tunnel.
 * Inside it rows of broad black-glass blades wind down toward Helion light in the throat.
 *
 * Bent along its spine on the graphics card (sunboundgfx.ts), so nothing here is in plain metres:
 * - the body: x and y across it, z how far along (0 the first joint, 1 the tail's end);
 * - the head: x and y from the middle of the mouth, z = -1 - how much that part draws together
 *   when the mouth closes (0..1), and `bone` how many metres it is ahead of the first joint.
 * Its size is `WORM`, `girth` and `bulge` in sunboundworld.ts: riders stand on the same numbers.
 */
import { clamp, cross, dot, lerp, mul, norm, smooth, sub, type V3 } from "../shared/sunbound.ts";
import { WORM, bulge, girth, ringAt } from "../shared/sunboundworld.ts";
import { KIND, rand } from "./sunboundmesh.ts";

const HIDE: V3 = [0.43, 0.4, 0.375],
  LIP: V3 = [0.56, 0.5, 0.445],
  FLESH: V3 = [0.2, 0.105, 0.085],
  GLASS: V3 = [0.075, 0.07, 0.078];
const TAU = Math.PI * 2;
/** The mouth's outline from the neck, over the lip and down the throat: metres ahead, radius, how much it closes, how open to the sky, light. */
const LIPS: [number, number, number, number, number][] = [
  [-0.8, 9.3, 0, 1, 0], [1.6, 9.5, 0.02, 0.8, 0], [3.4, 9.95, 0.1, 1, 0], [5.4, 10.35, 0.24, 0.9, 0], [7.4, 10.75, 0.42, 1, 0], [9.4, 11.2, 0.62, 0.95, 0], [11.2, 11.75, 0.8, 0.8, 0],
  [12.4, 12.25, 0.9, 0.9, 0], [13.5, 12.55, 0.96, 1, 0], [14.5, 12.4, 1, 1, 0], [15, 11.75, 1, 1, 0], [14.95, 11.05, 1, 1, 0], [14.4, 10.45, 1, 0.9, 0], [13.4, 10.05, 0.97, 0.7, 0.01],
  [11.6, 9.55, 0.86, 0.5, 0.02], [9, 8.75, 0.66, 0.4, 0.05], [6, 7.65, 0.42, 0.32, 0.1], [3, 6.45, 0.2, 0.28, 0.2], [0, 5.2, 0.06, 0.26, 0.4], [-3.5, 3.95, 0, 0.3, 0.8], [-7, 2.95, 0, 0.4, 1.5], [-10.5, 2.3, 0, 0.6, 2.6], [-13, 1.5, 0, 1, 4], [-14, 0.02, 0, 1, 5],
];
const SKIN_ENDS = 12;
/** Radius of the funnel's wall this many metres ahead. */
const wall = (a: number) => {
  for (let i = SKIN_ENDS; i + 1 < LIPS.length; i++) if (a <= LIPS[i][0] && a >= LIPS[i + 1][0]) return lerp(LIPS[i][1], LIPS[i + 1][1], (LIPS[i][0] - a) / (LIPS[i][0] - LIPS[i + 1][0]));
  return 2;
};
const closing = (a: number) => {
  for (let i = SKIN_ENDS; i + 1 < LIPS.length; i++) if (a <= LIPS[i][0] && a >= LIPS[i + 1][0]) return lerp(LIPS[i][2], LIPS[i + 1][2], (LIPS[i][0] - a) / (LIPS[i][0] - LIPS[i + 1][0]));
  return 0;
};
const packed = (kind: number, open: number) => kind + (1 - clamp(open, 0.05, 1)) * 0.5;

export function sahrakai(): Float32Array {
  const out: number[] = [];
  const put = (x: number, y: number, z: number, n: V3, c: V3, rough: number, glow: number, kind: number, bone: number) => out.push(x, y, z, n[0], n[1], n[2], c[0], c[1], c[2], rough, 0, glow, kind, bone);
  const r = rand(77);
  // ——— the body ———
  const seg = 48,
    L = WORM.length,
    lumps = Array.from({ length: 26 }, () => [r() * L, r() * TAU, 5 + r() * 9, (r() - 0.45) * 0.55]);
  const radius = (back: number, a: number) => {
    const up = Math.cos(a);
    let R = girth(back) + bulge(back, up);
    // Nothing alive is turned on a lathe.
    if (!(back > 6 && back < 54 && up > 0.3)) {
      for (const [z, w, wide, k] of lumps) if (Math.abs(back - z) < wide * 2) R += k * Math.exp(-(((back - z) / wide) ** 2)) * (0.5 + 0.5 * Math.cos(a - w));
      R += 0.09 * Math.sin(a * 5 + back * 0.21) * Math.min(1, girth(back) / 6);
    }
    return Math.max(0.05, R);
  };
  // Closer together at the creases, where the shape turns.
  const cuts: number[] = [];
  for (let z = 0; z < L; ) {
    cuts.push(z);
    const u = ringAt(z),
      k = Math.abs(2 * (u - Math.floor(u)) - 1);
    z += lerp(2.6, 0.8, smooth(0.5, 0.95, k)) * (z > 120 ? 1.5 : 1);
  }
  cuts.push(L);
  const at = (back: number, a: number): V3 => {
    const R = radius(back, a);
    return [Math.sin(a) * R, Math.cos(a) * R, -back];
  };
  const rings = cuts.map((z) =>
    Array.from({ length: seg }, (_, i) => {
      const a = (i / seg) * TAU,
        e = 0.22,
        n = norm(cross(sub(at(z, a + 0.04), at(z, a - 0.04)), sub(at(z - e, a), at(z + e, a))));
      const p = at(z, a),
        k = Math.abs(2 * (ringAt(z) - Math.floor(ringAt(z))) - 1);
      return { p, z: Math.min(1, z / L), n: dot(n, [p[0], p[1], 0]) < 0 ? mul(n, -1) : n, open: 1 - 0.62 * smooth(0.7, 1, k) * Math.min(1, girth(z) / 6) };
    }),
  );
  const skin = (v: (typeof rings)[0][0]) => put(v.p[0], v.p[1], v.z, v.n, HIDE, 0.82, 0, packed(KIND.hide, v.open), 0);
  for (let j = 0; j + 1 < rings.length; j++)
    for (let i = 0; i < seg; i++) {
      const [a, b, c, d] = [rings[j][i], rings[j][(i + 1) % seg], rings[j + 1][(i + 1) % seg], rings[j + 1][i]];
      for (const v of [a, c, b, a, d, c]) skin(v);
    }
  // ——— the head: neck, lip and funnel in one piece ———
  const around = 72,
    shape = (j: number, a: number): V3 => {
      const [ahead, R] = LIPS[j],
        lip = Math.exp(-(((ahead - 13.6) / 2.6) ** 2)) * (j > 6 && j < 15 ? 1 : 0.4) * (j > 17 ? 0 : 1),
        // Puckered like a drawn bag, never twice the same.
        pucker = lip * (0.20 * Math.sin(a * 21 + 1.3 * Math.sin(a * 3)) + 0.13 * Math.sin(a * 34 + 2 * Math.sin(a * 2 + 1)) + 0.34 * Math.sin(a * 3 + 0.8) + 0.2 * Math.sin(a * 5 + 2)),
        ribs = j > 13 && j < 21 ? 0.14 * Math.sin(a * 24.4) : 0;
      return [Math.sin(a) * (R + pucker + ribs), Math.cos(a) * (R + pucker + ribs), ahead + lip * 0.35 * Math.sin(a * 4 + 1)];
    };
  const head = LIPS.map((_, j) =>
    Array.from({ length: around }, (_, i) => {
      const a = (i / around) * TAU,
        n = norm(cross(sub(shape(j, a + 0.03), shape(j, a - 0.03)), sub(shape(Math.max(0, j - 1), a), shape(Math.min(LIPS.length - 1, j + 1), a))));
      return { p: shape(j, a), n };
    }),
  );
  const flesh = (j: number, i: number) => {
    const v = head[j][i % around],
      [, , close, open, glow] = LIPS[j],
      inside = j > SKIN_ENDS;
    put(v.p[0], v.p[1], -1 - close, v.n, inside ? FLESH : j > 6 ? LIP : HIDE, inside ? 0.42 : 0.86, glow, packed(inside ? KIND.gullet : KIND.hide, open), v.p[2]);
  };
  for (let j = 0; j + 1 < LIPS.length; j++)
    for (let i = 0; i < around; i++) {
      // One material to a triangle: the ring where they meet is made twice.
      const inside = j >= SKIN_ENDS;
      for (const [q, k] of [[j, i], [j + 1, i + 1], [j, i + 1], [j, i], [j + 1, i], [j + 1, i + 1]] as const) {
        if (inside && q === SKIN_ENDS) {
          const v = head[q][k % around];
          put(v.p[0], v.p[1], -1 - LIPS[q][2], v.n, FLESH, 0.42, 0, packed(KIND.gullet, 0.75), v.p[2]);
        } else flesh(q, k);
      }
    }
  // ——— the blades: one row that never ends, winding down into the light ———
  const count = 150;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1),
      a = (i / 24.4) * TAU + (r() - 0.5) * 0.05,
      ahead = lerp(13.1, -2.2, t ** 0.86),
      R = wall(ahead) + 0.25,
      long = lerp(4.5, 2.3, t) * (0.86 + r() * 0.28),
      wide = lerp(1.32, 0.62, t) * (0.9 + r() * 0.2),
      lean = 0.42 + 0.22 * r(),
      twist = 0.32 + (r() - 0.5) * 0.3,
      w = closing(ahead),
      out2: V3 = [Math.sin(a), Math.cos(a), 0],
      side0: V3 = [Math.cos(a), -Math.sin(a), 0];
    // Inward, curling back down the throat; the flat of it turned a little, so each catches the light by itself.
    const spine = (k: number): V3 => {
      const inward = R - long * (k - 0.16 * k * k),
        z = ahead + long * (lean * k - 0.95 * k * k);
      return [out2[0] * inward, out2[1] * inward, z];
    };
    const face: V3 = norm([side0[0] * Math.cos(twist), side0[1] * Math.cos(twist), Math.sin(twist)]);
    const rows = 5,
      pts = Array.from({ length: rows + 1 }, (_, j) => {
        const k = j / rows,
          p = spine(k),
          half = wide * (k < 0.25 ? lerp(0.72, 1, k / 0.25) : (1 - (k - 0.25) / 0.75) ** 0.6),
          dir = norm(sub(spine(Math.min(1, k + 0.05)), spine(Math.max(0, k - 0.05)))),
          up = norm(cross(face, dir)),
          thick = 0.24 * wide * (1 - k * 0.8);
        return { l: sub(p, mul(face, half)), m: [p[0] + up[0] * thick, p[1] + up[1] * thick, p[2] + up[2] * thick] as V3, u: sub(p, mul(up, thick)), r: [p[0] + face[0] * half, p[1] + face[1] * half, p[2] + face[2] * half] as V3, k };
      });
    // Lit from behind the deeper they stand; the edges, ground thin, let more of it through.
    const glow = 0.02 + 0.5 * t * t;
    const side = (e: "l" | "r" | "m" | "u") => (e === "l" || e === "r" ? 1 : 0);
    for (let j = 0; j < rows; j++) {
      const p = pts[j],
        q = pts[j + 1];
      for (const [e, m, up] of [["l", "m", 1], ["m", "r", 1], ["r", "u", -1], ["u", "l", -1]] as const) {
        // One flat facet, ground smooth along its length.
        const n = (k: number): V3 => {
          const s = pts[Math.min(rows - 1, k)],
            t = pts[Math.min(rows - 1, k) + 1],
            f = norm(cross(sub(s[m], s[e]), sub(t[e], s[e])));
          return dot(f, sub(s.m, s.u)) * up < 0 ? mul(f, -1) : f;
        };
        const a = n(j),
          b = n(j + 1);
        const v = (at: typeof p, x: "l" | "r" | "m" | "u", nn: V3) => put(at[x][0], at[x][1], -1 - w, nn, GLASS, 0.1, glow * (0.25 + 1.5 * side(x)), packed(KIND.fang, lerp(0.35, 1, at.k) * lerp(1, 0.6, t)), at[x][2]);
        v(p, e, a), v(p, m, a), v(q, m, b);
        if (j + 1 < rows) v(p, e, a), v(q, m, b), v(q, e, b);
      }
    }
  }
  return new Float32Array(out);
}

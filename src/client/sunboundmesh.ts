/**
 * SUNBOUND's geometry, all of it made here from code. No DOM and no WebGL: plain vertex arrays,
 * so tests can build and check every model.
 *
 * One vertex is 14 numbers: position 3, normal 3, colour 3 (sRGB), roughness, metal, glow,
 * surface kind, and bone + how much it moves like cloth (the fraction).
 */
import { add, bladeFrom, clamp, cross, dot, len, lerp, mul, norm, qaxis, qmul, qrot, sub, QID, type Q4, type V3 } from "../shared/sunbound.ts";
import { TEMPLE, WRECK, COLUMNS } from "../shared/sunboundworld.ts";

export const KIND = { plain: 0, stone: 1, hull: 2, cloth: 3, shell: 4, blade: 5, gold: 6 } as const;
export type Skin = { c: V3; rough: number; metal: number; glow: number; kind: number };
const skin = (c: V3, rough: number, metal: number, kind = 0, glow = 0): Skin => ({ c, rough, metal, glow, kind });
export const SKIN = {
  obsidian: skin([0.13, 0.12, 0.125], 0.28, 0.25, KIND.gold),
  steel: skin([0.3, 0.285, 0.28], 0.34, 0.95, KIND.blade),
  iron: skin([0.27, 0.25, 0.235], 0.55, 0.8, KIND.hull),
  darkHull: skin([0.24, 0.215, 0.2], 0.5, 0.7, KIND.hull),
  hull: skin([0.52, 0.46, 0.39], 0.5, 0.55, KIND.hull),
  gold: skin([0.83, 0.62, 0.31], 0.27, 1, KIND.gold),
  oldGold: skin([0.62, 0.45, 0.24], 0.45, 0.9, KIND.gold),
  ivory: skin([0.86, 0.8, 0.69], 0.38, 0.05, KIND.gold),
  crimson: skin([0.4, 0.075, 0.06], 0.9, 0, KIND.cloth),
  umber: skin([0.31, 0.225, 0.165], 0.95, 0, KIND.cloth),
  charcoal: skin([0.15, 0.13, 0.12], 0.95, 0, KIND.cloth),
  linen: skin([0.7, 0.6, 0.46], 0.95, 0, KIND.cloth),
  leather: skin([0.23, 0.15, 0.1], 0.65, 0, KIND.plain),
  wrap: skin([0.085, 0.075, 0.08], 0.85, 0, KIND.cloth),
  sandstone: skin([0.76, 0.58, 0.41], 0.92, 0, KIND.stone),
  darkStone: skin([0.36, 0.275, 0.215], 0.9, 0, KIND.stone),
  black: skin([0.12, 0.105, 0.1], 0.6, 0.1, KIND.stone),
  bareRock: skin([0.42, 0.28, 0.19], 0.95, 0, KIND.plain),
  shell: skin([0.17, 0.14, 0.125], 0.3, 0.2, KIND.shell),
  hide: skin([0.33, 0.24, 0.175], 0.75, 0, KIND.shell),
  bone: skin([0.8, 0.72, 0.58], 0.55, 0, KIND.plain),
  ember: skin([1, 0.52, 0.16], 0.5, 0, KIND.plain, 3.2),
  lamp: skin([1, 0.74, 0.36], 0.5, 0, KIND.plain, 5),
  sea: skin([0.36, 0.66, 0.62], 0.4, 0, KIND.plain, 1.4),
  glass: skin([0.05, 0.06, 0.065], 0.08, 0.3, KIND.plain),
  wood: skin([0.42, 0.28, 0.17], 0.8, 0, KIND.plain),
  water: skin([0.1, 0.3, 0.32], 0.06, 0.1, KIND.plain),
} satisfies Record<string, Skin>;
export const tint = (s: Skin, k: number): Skin => ({ ...s, c: [clamp(s.c[0] * k, 0, 1), clamp(s.c[1] * k, 0, 1), clamp(s.c[2] * k, 0, 1)] });
export const rand = (seed: number) => {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
};

export class Builder {
  out: number[] = [];
  skin: Skin = SKIN.iron;
  bone = 0;
  /** Cloth weight for a local point (0 = rigid). */
  cloth: ((p: V3) => number) | null = null;
  private q: Q4 = QID;
  private o: V3 = [0, 0, 0];
  private stack: [Q4, V3][] = [];
  use(s: Skin, bone = this.bone) {
    this.skin = s;
    this.bone = bone;
    return this;
  }
  /** Run `fn` with everything moved and turned. */
  at(o: V3, q: Q4 | null, fn: () => void) {
    this.stack.push([this.q, this.o]);
    this.o = add(this.o, qrot(this.q, o));
    if (q) this.q = qmul(this.q, q);
    fn();
    [this.q, this.o] = this.stack.pop()!;
    return this;
  }
  private vert(p: V3, n: V3) {
    const s = this.skin,
      w = this.cloth ? clamp(this.cloth(p), 0, 1) : 0;
    const a = add(this.o, qrot(this.q, p)),
      m = qrot(this.q, n);
    this.out.push(a[0], a[1], a[2], m[0], m[1], m[2], s.c[0], s.c[1], s.c[2], s.rough, s.metal, s.glow, s.kind, this.bone + w * 0.98);
  }
  /** A triangle, wound to agree with its normals. */
  tri(a: V3, b: V3, c: V3, na?: V3, nb?: V3, nc?: V3) {
    const g = cross(sub(b, a), sub(c, a));
    if (len(g) < 1e-10) return;
    const n = norm(g);
    na ??= n;
    nb ??= n;
    nc ??= n;
    if (dot(g, add(add(na, nb), nc)) < 0) {
      this.vert(a, na);
      this.vert(c, nc);
      this.vert(b, nb);
    } else {
      this.vert(a, na);
      this.vert(b, nb);
      this.vert(c, nc);
    }
  }
  quad(a: V3, b: V3, c: V3, d: V3, n?: V3) {
    this.tri(a, b, c, n, n, n);
    this.tri(a, c, d, n, n, n);
  }
  /** Skin a stack of rings. `flat` gives hard facets; otherwise normals are smooth. */
  loft(rings: V3[][], o: { flat?: boolean; open?: boolean; caps?: boolean | [boolean, boolean] } = {}) {
    const n = rings[0].length,
      m = o.open ? n - 1 : n,
      mid = rings.map((r) => mul(r.reduce(add), 1 / n));
    const all = mul(mid.reduce(add), 1 / mid.length);
    const wrapI = (i: number) => (o.open ? clamp(i, 0, n - 1) : (i + n) % n);
    const nrm = (j: number, i: number): V3 => {
      const u = sub(rings[j][wrapI(i + 1)], rings[j][wrapI(i - 1)]),
        v = sub(rings[Math.min(j + 1, rings.length - 1)][i], rings[Math.max(j - 1, 0)][i]);
      let k = cross(u, v);
      if (len(k) < 1e-9) k = sub(rings[j][i], mid[j]);
      if (len(k) < 1e-9) k = sub(mid[j], all);
      k = norm(k);
      const out = o.open ? sub(rings[j][i], add(all, mul(sub(mid[j], all), 0.6))) : sub(rings[j][i], mid[j]);
      return !o.open && dot(k, out) < 0 ? mul(k, -1) : k;
    };
    const N = o.flat ? null : rings.map((r, j) => r.map((_, i) => nrm(j, i)));
    for (let j = 0; j + 1 < rings.length; j++)
      for (let i = 0; i < m; i++) {
        const k = wrapI(i + 1),
          a = rings[j][i],
          b = rings[j][k],
          c = rings[j + 1][k],
          d = rings[j + 1][i];
        if (N) {
          this.tri(a, b, c, N[j][i], N[j][k], N[j + 1][k]);
          this.tri(a, c, d, N[j][i], N[j + 1][k], N[j + 1][i]);
        } else {
          let f = cross(sub(c, a), sub(d, b));
          if (len(f) < 1e-10) f = cross(sub(b, a), sub(c, a));
          f = norm(f);
          const ctr = mul(add(add(a, b), add(c, d)), 0.25);
          if (!o.open && dot(f, sub(ctr, mul(add(mid[j], mid[j + 1]), 0.5))) < 0) f = mul(f, -1);
          this.quad(a, b, c, d, f);
        }
      }
    const caps = Array.isArray(o.caps) ? o.caps : [o.caps !== false, o.caps !== false];
    if (o.open) return this;
    for (const e of [0, 1]) {
      if (!caps[e]) continue;
      const j = e ? rings.length - 1 : 0;
      let f = norm(sub(mid[j], mid[e ? j - 1 : 1] ?? all));
      if (!Number.isFinite(f[0])) f = [0, 1, 0];
      for (let i = 0; i < n; i++) this.tri(mid[j], rings[j][i], rings[j][(i + 1) % n], f, f, f);
    }
    return this;
  }
  /** Rings of an ellipse up the y axis: [y, rx, rz, offset x, offset z]. */
  lathe(list: [number, number, number?, number?, number?][], seg = 14, flat = false, caps = true, turn = 0) {
    return this.loft(
      list.map(([y, rx, rz = rx, ox = 0, oz = 0]) =>
        Array.from({ length: seg }, (_, i) => {
          const a = (i / seg) * Math.PI * 2 + turn;
          return [ox + Math.cos(a) * rx, y, oz + Math.sin(a) * rz] as V3;
        }),
      ),
      { flat, caps },
    );
  }
  /** A box with its edges taken off, so metal and stone catch the light. */
  box(c: V3, w: number, h: number, d: number, bevel = Math.min(w, h, d) * 0.12, q: Q4 | null = null) {
    return this.at(c, q, () => {
      const X = w / 2,
        Y = h / 2,
        Z = d / 2,
        e = Math.min(bevel, X, Y, Z);
      const ring = (y: number, k: number): V3[] => {
        const x = X - k,
          z = Z - k,
          b = e * (k ? 0.6 : 1);
        return [[x - b, y, z], [x, y, z - b], [x, y, -z + b], [x - b, y, -z], [-x + b, y, -z], [-x, y, -z + b], [-x, y, z - b], [-x + b, y, z]];
      };
      this.loft([ring(-Y, e), ring(-Y + e, 0), ring(Y - e, 0), ring(Y, e)], { flat: true });
    });
  }
  ball(c: V3, r: V3 | number, seg = 12) {
    const [x, y, z] = typeof r === "number" ? [r, r, r] : r;
    return this.at(c, null, () => {
      const rows = Math.max(4, Math.round(seg * 0.6));
      this.lathe(
        Array.from({ length: rows + 1 }, (_, i) => {
          const a = -Math.PI / 2 + (i / rows) * Math.PI;
          return [Math.sin(a) * y, Math.max(0.0005, Math.cos(a)) * x, Math.max(0.0005, Math.cos(a)) * z];
        }),
        seg, false, false,
      );
    });
  }
  /** A tube along points; radius may change. `sx` flattens it sideways. */
  tube(pts: V3[], r: number | ((k: number) => number), seg = 8, caps = true, flat = false) {
    let side: V3 = [1, 0, 0];
    const rings = pts.map((p, i) => {
      const t = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
      side = sub(side, mul(t, dot(side, t)));
      if (len(side) < 1e-3) side = Math.abs(t[1]) < 0.9 ? cross(t, [0, 1, 0]) : cross(t, [0, 0, 1]);
      side = norm(side);
      const up = cross(side, t),
        w = typeof r === "number" ? r : r(i / (pts.length - 1));
      return Array.from({ length: seg }, (_, j) => {
        const a = (j / seg) * Math.PI * 2;
        return add(p, add(mul(side, Math.cos(a) * w), mul(up, Math.sin(a) * w)));
      });
    });
    return this.loft(rings, { caps, flat });
  }
  /** Curved armour: part of an elliptical shell with real thickness. Angles from +z, degrees. */
  shell(list: [number, number, number, number?, number?][], a0: number, a1: number, thick = 0.018, seg = 8) {
    const arc = (y: number, rx: number, rz: number, ox: number, oz: number): V3[] =>
      Array.from({ length: seg + 1 }, (_, i) => {
        const a = (lerp(a0, a1, i / seg) * Math.PI) / 180;
        return [ox + Math.sin(a) * rx, y, oz + Math.cos(a) * rz];
      });
    const rings = list.map(([y, rx, rz, ox = 0, oz = 0]) => [...arc(y, rx, rz, ox, oz), ...arc(y, rx - thick, rz - thick, ox, oz).reverse()]);
    // Smooth faces, hard rims: outside, inside and edges are separate skins.
    const cut = (from: number, to: number) => rings.map((r) => r.slice(from, to));
    const outer = cut(0, seg + 1),
      inner = cut(seg + 1, 2 * seg + 2);
    const face = (g: V3[][], sign: number) => {
      const N = (j: number, i: number): V3 => {
        const u = sub(g[j][Math.min(i + 1, seg)], g[j][Math.max(i - 1, 0)]),
          v = sub(g[Math.min(j + 1, g.length - 1)][i], g[Math.max(j - 1, 0)][i]);
        let n = norm(cross(u, v));
        const [, , , ox = 0, oz = 0] = list[j];
        if ((g[j][i][0] - ox) * n[0] + (g[j][i][2] - oz) * n[2] < 0) n = mul(n, -1);
        return mul(n, sign);
      };
      for (let j = 0; j + 1 < g.length; j++)
        for (let i = 0; i < seg; i++) {
          this.tri(g[j][i], g[j][i + 1], g[j + 1][i + 1], N(j, i), N(j, i + 1), N(j + 1, i + 1));
          this.tri(g[j][i], g[j + 1][i + 1], g[j + 1][i], N(j, i), N(j + 1, i + 1), N(j + 1, i));
        }
    };
    face(outer, 1);
    face(inner, -1);
    const last = rings.length - 1;
    for (let i = 0; i < seg; i++) for (const j of [0, last]) this.quad(rings[j][i], rings[j][i + 1], rings[j][2 * seg - i], rings[j][2 * seg + 1 - i], [0, j ? 1 : -1, 0]);
    for (let j = 0; j < last; j++)
      for (const i of [0, seg]) {
        const k = 2 * seg + 1 - i;
        this.quad(rings[j][i], rings[j + 1][i], rings[j + 1][k], rings[j][k]);
      }
    return this;
  }
  /** Hanging cloth between a top edge and a bottom edge; it moves more the lower it is. */
  drape(top: V3[], bottom: V3[], rows = 8, sway = 1, belly = 0) {
    const grid = Array.from({ length: rows + 1 }, (_, j) => {
      const k = j / rows;
      return top.map((p, i) => {
        const q = bottom[i],
          fold = Math.sin((i / (top.length - 1)) * Math.PI * 7) * 0.018 * k;
        return [lerp(p[0], q[0], k), lerp(p[1], q[1], k), lerp(p[2], q[2], k) + Math.sin(k * Math.PI) * belly + fold] as V3;
      });
    });
    const y0 = top[0][1],
      y1 = bottom[0][1];
    const keep = this.cloth;
    this.cloth = (p) => sway * clamp((p[1] - y0) / (y1 - y0 || 1), 0, 1);
    this.loft(grid, { open: true });
    this.cloth = keep;
    return this;
  }
  done() {
    return new Float32Array(this.out);
  }
}
export const build = (fn: (b: Builder) => void) => {
  const b = new Builder();
  fn(b);
  return b.done();
};
const X: V3 = [1, 0, 0],
  Y: V3 = [0, 1, 0],
  Z: V3 = [0, 0, 1];
export const turnX = (a: number) => qaxis(X, a),
  turnY = (a: number) => qaxis(Y, a),
  turnZ = (a: number) => qaxis(Z, a);

// ——— Mourning Star ———
/** A curved blade along +y with its edge toward -z. Cross-section: spine, shinogi, edge. */
function blade(b: Builder, y0: number, long: number, width: number, thick: number, curve: number, metal: Skin, edge: Skin, channel: Skin | null) {
  const n = 22;
  const at = (k: number) => {
    // Curve back (+z) toward the tip, and a real point (kissaki) in the last part.
    const y = y0 + long * k,
      z = curve * k * k,
      tip = clamp((k - 0.94) / 0.06, 0, 1),
      w = width * (1 - 0.22 * k) * (1 - tip ** 1.6 * 0.97),
      t = thick * (1 - 0.3 * k) * (1 - tip * 0.9);
    return { y, back: z + width * 0.42 * (1 - 0.2 * k), front: z + width * 0.42 * (1 - 0.2 * k) - w, t };
  };
  const strip = (s: Skin, f0: number, f1: number, t0: number, t1: number, k0 = 0, k1 = 1) => {
    b.use(s);
    for (const side of [-1, 1]) {
      const rows = Array.from({ length: n + 1 }, (_, i) => {
        const a = at(lerp(k0, k1, i / n));
        return [
          [side * a.t * t0, a.y, lerp(a.back, a.front, f0)],
          [side * a.t * t1, a.y, lerp(a.back, a.front, f1)],
        ] as [V3, V3];
      });
      const nor = norm([side * 1, 0, (-(t1 - t0) * thick) / ((f1 - f0) * width) * -1 * -1]);
      for (let i = 0; i < n; i++) b.quad(rows[i][0], rows[i][1], rows[i + 1][1], rows[i + 1][0], [side * Math.abs(nor[0]), 0, nor[2] * (t1 < t0 ? 1 : -1) * Math.sign(1)]);
    }
  };
  strip(metal, 0, 0.36, 0.55, 1);
  strip(metal, 0.36, 0.86, 1, 0.22);
  strip(edge, 0.86, 1, 0.22, 0);
  // Spine.
  b.use(metal);
  for (let i = 0; i < n; i++) {
    const a = at(i / n),
      c = at((i + 1) / n);
    b.quad([-a.t * 0.55, a.y, a.back], [a.t * 0.55, a.y, a.back], [c.t * 0.55, c.y, c.back], [-c.t * 0.55, c.y, c.back], [0, 0, 1]);
  }
  if (channel) {
    // Engraved channel: broken strokes, like writing worn thin.
    b.use(channel);
    const cuts = [0.05, 0.17, 0.2, 0.31, 0.335, 0.52, 0.545, 0.6, 0.625, 0.8];
    for (let c = 0; c < cuts.length; c += 2)
      for (const side of [-1, 1])
        for (let i = 0; i < 6; i++) {
          const k0 = lerp(cuts[c], cuts[c + 1], i / 6),
            k1 = lerp(cuts[c], cuts[c + 1], (i + 1) / 6),
            p = at(k0),
            q = at(k1);
          const x = (a: { t: number }) => side * (a.t * 0.965 + 0.00012),
            z = (a: { back: number; front: number }, f: number) => lerp(a.back, a.front, f);
          b.quad([x(p), p.y, z(p, 0.26)], [x(p), p.y, z(p, 0.33)], [x(q), q.y, z(q, 0.33)], [x(q), q.y, z(q, 0.26)], [side, 0, 0]);
        }
  }
}
export const CORD = 1;
/** Bone 0 the sword, bone 1 the hanging ornament. The hand holds it at the origin. */
export const katana = (kind = "star") =>
  build((b) => {
    if (kind === "dusk") blade(b, 0.135, 0.99, 0.031, 0.0036, 0.055, { ...SKIN.steel, c: [0.13, 0.12, 0.15] }, { ...SKIN.steel, c: [0.62, 0.66, 0.72], rough: 0.14 }, { ...SKIN.sea, c: [0.4, 0.85, 0.95], glow: 1.7, kind: KIND.blade });
    else if (kind === "breaker") blade(b, 0.135, 1.05, 0.056, 0.0066, 0.09, { ...SKIN.steel, c: [0.4, 0.33, 0.27] }, { ...SKIN.gold, c: [1, 0.55, 0.3], rough: 0.2, glow: 0.2 }, { ...SKIN.ember, c: [1, 0.36, 0.1], glow: 2.8, kind: KIND.blade });
    else if (kind === "ember") blade(b, 0.135, 1.02, 0.042, 0.005, 0.07, { ...SKIN.steel, c: [0.19, 0.14, 0.13] }, { ...SKIN.ember, c: [1, 0.42, 0.14], glow: 1.1 }, { ...SKIN.ember, c: [1, 0.24, 0.05], glow: 4, kind: KIND.blade });
    else if (kind === "moon") blade(b, 0.135, 1.06, 0.03, 0.0034, 0.1, { ...SKIN.steel, c: [0.55, 0.58, 0.64] }, { ...SKIN.ivory, c: [0.86, 0.9, 0.97], rough: 0.14 }, { ...SKIN.sea, c: [0.72, 0.82, 1], glow: 1.5, kind: KIND.blade });
    else if (kind === "edge") blade(b, 0.135, 1.1, 0.048, 0.0054, 0.045, { ...SKIN.gold, rough: 0.2 }, { ...SKIN.ivory, metal: 0.7, rough: 0.12 }, { ...SKIN.gold, c: [1, 0.86, 0.5], glow: 2.6, kind: KIND.blade });
    else blade(b, 0.135, 1.04, 0.038, 0.0042, 0.075, SKIN.steel, { ...SKIN.gold, rough: 0.16, glow: 0.12 }, { ...SKIN.ember, c: [1, 0.66, 0.3], glow: 2.1, kind: KIND.blade });
    // Collar.
    b.use(SKIN.gold).box([0, 0.139, 0.004], 0.014, 0.028, 0.034, 0.003);
    // The guard: a ring broken in one place, with a smaller ring held inside it.
    b.use(SKIN.obsidian);
    const arc = (r: number, a0: number, a1: number, w: number, h: number, n: number) => {
      const pts = Array.from({ length: n + 1 }, (_, i) => lerp(a0, a1, i / n));
      b.loft(pts.map((a) => {
        const c = Math.cos(a),
          s = Math.sin(a);
        return [[c * (r - w), 0.12, s * (r - w)], [c * (r - w * 0.7), 0.12 + h, s * (r - w * 0.7)], [c * (r + w * 0.7), 0.12 + h, s * (r + w * 0.7)], [c * (r + w), 0.12, s * (r + w)], [c * (r + w * 0.7), 0.12 - h, s * (r + w * 0.7)], [c * (r - w * 0.7), 0.12 - h, s * (r - w * 0.7)]] as V3[];
      }), { flat: true });
    };
    arc(0.041, -0.95, 4.75, 0.0075, 0.0038, 26);
    b.use(SKIN.gold);
    arc(0.041, -0.99, -0.93, 0.0085, 0.0046, 2);
    arc(0.041, 4.72, 4.79, 0.0085, 0.0046, 2);
    arc(0.0265, 0, Math.PI * 2, 0.0016, 0.0022, 24);
    b.use(SKIN.obsidian);
    for (const a of [0.2, 1.7, 3.2, 4.4]) b.at([0, 0.12, 0], turnY(-a), () => b.box([0.026, 0, 0], 0.026, 0.004, 0.006, 0.001));
    // Grip: pale ray skin under crossed black wrap, slightly waisted.
    const g = (y: number) => 0.0135 + 0.0025 * Math.abs(Math.sin((y - 0.01) * 9));
    b.use({ ...SKIN.ivory, c: [0.6, 0.52, 0.4], rough: 0.8 });
    b.lathe(Array.from({ length: 8 }, (_, i) => { const y = -0.165 + (i / 7) * 0.275; return [y, g(y) * 0.72, g(y)]; }), 12);
    b.use(SKIN.wrap);
    for (const s of [-1, 1])
      for (let i = 0; i < 11; i++) {
        const y = -0.158 + i * 0.0245;
        const pts = Array.from({ length: 13 }, (_, j) => {
          const a = (j / 12) * Math.PI * 2;
          const k = g(y) + 0.0022;
          return [Math.cos(a) * k * 0.74, y + s * Math.sin(a * 1) * 0.0125 + 0.012, Math.sin(a) * k] as V3;
        });
        b.tube(pts, 0.0036, 5, false);
      }
    b.use(SKIN.gold).lathe([[-0.186, 0.009, 0.012], [-0.182, 0.0135, 0.018], [-0.166, 0.0135, 0.018], [-0.162, 0.011, 0.015]], 12);
    // Ornament: a cord with a split sun and two threads.
    b.use(SKIN.crimson, CORD).tube([[0, 0, 0], [0.001, -0.03, 0], [0, -0.062, 0]], 0.0016, 5);
    b.use(SKIN.gold, CORD);
    b.at([0, -0.074, 0], null, () => {
      b.loft(Array.from({ length: 15 }, (_, i) => {
        const a = -1 + (i / 14) * 5.1,
          c = Math.cos(a),
          s = Math.sin(a);
        return [[c * 0.009, s * 0.009, -0.0016], [c * 0.0125, s * 0.0125, 0], [c * 0.009, s * 0.009, 0.0016]] as V3[];
      }), { flat: true });
    });
    b.use(SKIN.crimson, CORD);
    b.cloth = (p) => clamp((-p[1] - 0.08) * 7, 0, 0.35);
    for (const x of [-0.004, 0.004]) b.tube([[x, -0.085, 0], [x * 1.6, -0.12, 0.001], [x * 1.3, -0.16, 0]], (k) => 0.0021 * (1 - k * 0.4), 5);
    b.cloth = null;
  });

// ——— the player's arms, seen from inside ———
/** Bones: 0 hand (grips along y), 1 forearm (wrist at origin, elbow toward -y), 2 upper arm. */
export const arm = (side: 1 | -1) =>
  build((b) => {
    // A fist round the grip: four plated fingers and a thumb, knuckles outward from the blade's edge.
    b.use(SKIN.leather, 0);
    b.ball([0.013 * side, 0, 0.022], [0.026, 0.047, 0.031], 12);
    for (let i = 0; i < 4; i++) {
      const y = 0.036 - i * 0.0235,
        r = 0.0115 - (i === 3 ? 0.0015 : 0);
      const pts = Array.from({ length: 9 }, (_, j) => {
        const a = 0.7 + (j / 8) * 4.5;
        return [side * Math.cos(a) * 0.0265 * (j > 6 ? 0.86 : 1), y - j * 0.0006, Math.sin(a) * -0.03 * -1] as V3;
      });
      b.use(SKIN.leather, 0).tube(pts, (k) => r * (1 - k * 0.18), 8);
      // Knuckle plates.
      b.use(SKIN.obsidian, 0);
      for (const a of [1.15, 2.35]) b.at([side * Math.cos(a) * 0.0325, y, Math.sin(a) * 0.036], turnY(side * (a - Math.PI / 2) * -1), () => b.box([0, 0, 0.002], 0.021, 0.019, 0.007, 0.003));
    }
    b.use(SKIN.leather, 0).tube([[side * 0.02, 0.022, 0.036], [side * -0.004, 0.043, 0.036], [side * -0.024, 0.05, 0.016], [side * -0.026, 0.05, -0.008]], (k) => 0.0135 * (1 - k * 0.25), 8);
    // Back of the hand: one curved plate with a gold rim.
    b.at([side * 0.012, -0.004, 0.03], turnY(side * 0.35), () => {
      b.use(SKIN.obsidian, 0).shell([[-0.05, 0.036, 0.026], [-0.03, 0.041, 0.03], [0.03, 0.04, 0.03], [0.046, 0.03, 0.022]], -72, 72, 0.004, 8);
      b.use(SKIN.gold, 0).tube(Array.from({ length: 9 }, (_, i) => { const a = lerp(-1.25, 1.25, i / 8); return [Math.sin(a) * 0.036, -0.05, Math.cos(a) * 0.027] as V3; }), 0.0022, 5);
    });
    // Forearm: wrapped cloth under a lacquered guard laced with cord.
    b.use(SKIN.wrap, 1);
    b.lathe([[0.02, 0.03, 0.026], [-0.02, 0.032, 0.028], [-0.1, 0.039, 0.036], [-0.2, 0.049, 0.046], [-0.3, 0.05, 0.048]], 14);
    for (let i = 0; i < 9; i++) {
      const y = -0.004 - i * 0.026,
        r = lerp(0.0325, 0.05, i / 9);
      b.use(i % 3 === 1 ? SKIN.umber : SKIN.charcoal, 1).tube(Array.from({ length: 13 }, (_, j) => { const a = (j / 12) * Math.PI * 2; return [Math.cos(a) * r, y + Math.sin(a + i) * 0.006, Math.sin(a) * r * 0.93] as V3; }), 0.0065, 5, false);
    }
    b.use(SKIN.obsidian, 1);
    for (let i = 0; i < 3; i++) {
      const y = -0.035 - i * 0.068,
        r = lerp(0.045, 0.06, i / 2.4);
      b.shell([[y - 0.066, r + 0.008, r + 0.006], [y - 0.03, r + 0.007, r + 0.006], [y, r + 0.001, r]], -88, 88, 0.005, 10);
      b.use(SKIN.gold, 1).tube(Array.from({ length: 11 }, (_, j) => { const a = (lerp(-88, 88, j / 10) * Math.PI) / 180; return [Math.sin(a) * (r + 0.009), y - 0.066, Math.cos(a) * (r + 0.007)] as V3; }), 0.0019, 5);
      b.use(SKIN.obsidian, 1);
    }
    b.use(SKIN.gold, 1);
    b.at([0, -0.1, 0.062], null, () => {
      for (let i = 0; i < 9; i++) {
        const a = -0.9 + (i / 8) * 4.9;
        b.box([Math.cos(a) * 0.014, Math.sin(a) * 0.014, 0], 0.0062, 0.003, 0.002, 0.0006, turnZ(a + Math.PI / 2));
      }
    });
    // Sleeve: wide, heavy cloth gathered above the guard and falling from the elbow.
    b.use(SKIN.umber, 1);
    const ring = (y: number, r: number, drop: number, f: number) => Array.from({ length: 22 }, (_, i) => {
      const a = (i / 22) * Math.PI * 2,
        w = 1 + f * Math.sin(a * 6 + y * 20);
      return [Math.cos(a) * r * w, y - (Math.sin(a) < 0 ? 0.02 : 0), Math.sin(a) * r * w - drop * Math.max(0, -Math.sin(a))] as V3;
    });
    b.cloth = (p) => clamp((-p[2] - 0.05) * 1.6, 0, 0.28);
    b.loft([ring(-0.222, 0.064, 0.0, 0.03), ring(-0.215, 0.072, 0.012, 0.05), ring(-0.255, 0.086, 0.05, 0.05), ring(-0.34, 0.1, 0.085, 0.045), ring(-0.46, 0.108, 0.06, 0.03)], { caps: false });
    b.use(SKIN.crimson, 1);
    b.loft([ring(-0.219, 0.071, 0.012, 0.05), ring(-0.226, 0.0745, 0.016, 0.05), ring(-0.236, 0.079, 0.028, 0.05)], { caps: false });
    b.cloth = null;
    b.use(SKIN.umber, 2).lathe([[0.03, 0.09], [-0.1, 0.105], [-0.36, 0.125]], 16);
  });

// ——— people ———
export const BONE = { hips: 0, chest: 1, head: 2, armR: 3, foreR: 4, weapon: 5, armL: 6, foreL: 7, handL: 8, legR: 9, shinR: 10, footR: 11, legL: 12, shinL: 13, footL: 14, cape: 15, capeLow: 16, skirt: 17 } as const;
export const BONES = 18;
export type Shape = { hip: number; spine: number; neck: number; shoulder: number; arm: number; fore: number; thigh: number; shin: number; width: number };
export type Style = {
  plate: Skin; trim: Skin; under: Skin; cloth: Skin; bulk: number;
  helm: "mask" | "visor" | "veil" | "hood" | "crown" | "block" | "hat" | "comb" | "tower" | "none";
  coat: number; cape: number; shoulders: number; weapon: "lance" | "sabre" | "hammer" | "verdict" | "fists" | "staff" | "katana" | "caster" | "fang" | "glaive" | "away" | "none"; glow?: Skin; /** Carried on the left arm: 1 is chest to knee, more is taller. */ shield?: number; /** The shield is one polished sheet. */ mirror?: boolean;
};
export const SHAPE: Shape = { hip: 0.94, spine: 0.23, neck: 0.33, shoulder: 0.19, arm: 0.29, fore: 0.27, thigh: 0.44, shin: 0.43, width: 0.1 };
/**
 * A person, each part modelled at its own joint: limbs hang along -y, the body faces -z.
 * The scene poses the joints; `scale` makes giants out of the same proportions.
 */
export const person = (s: Style, h: Shape = SHAPE) =>
  build((b) => {
    const k = s.bulk;
    // Hips, belt and skirt plates.
    b.use(s.under, BONE.hips).lathe([[-0.1, 0.13 * k, 0.1 * k], [0, 0.15 * k, 0.115 * k], [0.12, 0.135 * k, 0.1 * k], [0.2, 0.13 * k, 0.095 * k]], 14);
    b.use(s.trim, BONE.hips).lathe([[0.03, 0.158 * k, 0.122 * k], [0.045, 0.163 * k, 0.127 * k], [0.075, 0.163 * k, 0.127 * k], [0.09, 0.156 * k, 0.12 * k]], 16);
    b.use(s.cloth, BONE.hips).lathe([[0.0, 0.158 * k, 0.123 * k], [0.03, 0.16 * k, 0.125 * k], [0.09, 0.158 * k, 0.122 * k], [0.12, 0.145 * k, 0.11 * k]], 16);
    b.use(s.plate, BONE.skirt);
    if (s.plate.kind !== KIND.cloth)
      for (const a of s.coat > 0 ? [0] : [-58, -20, 20, 58, 100, -100, 150, -150])
        for (let i = 0; i < 3; i++) b.shell([[-0.12 - i * 0.09, (0.186 + i * 0.022) * k, (0.152 + i * 0.022) * k], [-0.02 - i * 0.09, (0.166 + i * 0.022) * k, (0.132 + i * 0.022) * k]], 180 + a - 17, 180 + a + 17, 0.012, 3);
    if (s.coat > 0) {
      const ring = (y: number, rx: number, rz: number, a0: number, a1: number, n = 15): V3[] => Array.from({ length: n }, (_, i) => { const a = lerp(a0, a1, i / (n - 1)); return [Math.sin(a) * rx, y, Math.cos(a) * rz]; });
      b.use(s.cloth, BONE.skirt);
      b.drape(ring(0.06, 0.158 * k, 0.122 * k, -2.75, 2.75, 27), ring(-s.coat, 0.325 * k, 0.33 * k, -2.75, 2.75, 27), 9, 0.7);
      b.use(s.trim, BONE.skirt);
      b.cloth = (p) => clamp((-p[1] / s.coat) * 0.7, 0, 0.7);
      for (const a of [-2.75, 2.75]) b.tube([[Math.sin(a) * 0.16 * k, 0.05, Math.cos(a) * 0.124 * k], [Math.sin(a) * 0.243 * k, -s.coat / 2, Math.cos(a) * 0.228 * k], [Math.sin(a) * 0.328 * k, -s.coat, Math.cos(a) * 0.333 * k]], 0.006, 4);
      b.cloth = null;
    }
    // Chest: cloth, then a two-part cuirass with a raised centre.
    b.use(s.under, BONE.chest).lathe([[-0.08, 0.13 * k, 0.095 * k], [0.06, 0.145 * k, 0.105 * k], [0.2, 0.165 * k, 0.115 * k], [0.29, 0.14 * k, 0.095 * k], [0.34, 0.06 * k, 0.06 * k]], 14);
    b.use(s.plate, BONE.chest);
    b.shell([[-0.05, 0.15 * k, 0.118 * k], [0.06, 0.165 * k, 0.135 * k, 0, -0.004], [0.18, 0.182 * k, 0.142 * k, 0, -0.006], [0.27, 0.165 * k, 0.118 * k], [0.3, 0.13 * k, 0.09 * k]], 98, 262, 0.016, 14);
    b.shell([[-0.05, 0.15 * k, 0.118 * k], [0.08, 0.165 * k, 0.13 * k], [0.2, 0.18 * k, 0.132 * k], [0.29, 0.15 * k, 0.1 * k]], -80, 80, 0.016, 10);
    b.use(s.trim, BONE.chest);
    for (const y of [-0.045, 0.285]) {
      const r = y < 0 ? [0.153, 0.121] : [0.147, 0.104];
      b.tube(Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return [Math.sin(a) * r[0] * k, y, Math.cos(a) * r[1] * k] as V3; }), 0.007, 5, false);
    }
    // The mark on the breast: a filled sun for the Throne, a hollow one for the Order.
    b.at([0, 0.16, -0.147 * k], null, () => {
      const hollow = s.weapon === "katana" || s.weapon === "staff" || s.weapon === "away";
      b.loft(Array.from({ length: 17 }, (_, i) => { const a = (hollow ? -1.1 : 0) + (i / 16) * (hollow ? 5.2 : Math.PI * 2), c = Math.cos(a), q = Math.sin(a); return [[c * (hollow ? 0.023 : 0.004), q * (hollow ? 0.023 : 0.004), -0.004], [c * 0.029, q * 0.029, -0.008], [c * 0.034, q * 0.034, 0.004]] as V3[]; }), { flat: true });
      if (!hollow) for (let i = 0; i < 12; i++) b.box([Math.cos(i * 0.5236) * 0.05, Math.sin(i * 0.5236) * 0.05, 0.002], 0.024, 0.005, 0.006, 0.001, turnZ(i * 0.5236));
    });
    if (s.glow) b.use(s.glow, BONE.chest).box([0, 0.02, -0.142 * k], 0.09, 0.006, 0.006, 0.001);
    // Neck guard.
    b.use(s.under, BONE.chest).lathe([[0.28, 0.062, 0.062], [0.4, 0.052, 0.055]], 10);
    b.use(s.plate, BONE.chest).shell([[0.28, 0.115 * k, 0.1 * k], [0.35, 0.105 * k, 0.092 * k], [0.4, 0.1 * k, 0.09 * k]], -110, 110, 0.012, 10);
    // Head.
    head(b, s);
    // Arms.
    for (const sd of [1, -1] as const) {
      const A = sd > 0 ? BONE.armR : BONE.armL,
        F = sd > 0 ? BONE.foreR : BONE.foreL,
        H = sd > 0 ? BONE.weapon : BONE.handL;
      b.use(s.under, A).lathe([[0.03, 0.052 * k, 0.055 * k], [-0.06, 0.06 * k, 0.06 * k], [-0.2, 0.05 * k, 0.05 * k], [-h.arm - 0.01, 0.043 * k]], 11);
      if (s.shoulders > 0) {
        b.use(s.plate, A);
        for (let i = 0; i < 4; i++) {
          const w = 0.088 * s.shoulders * k * (1 + i * 0.07);
          b.at([sd * 0.012, 0.055 - i * 0.052, 0], turnZ(sd * (0.35 - i * 0.05)), () => b.shell([[-0.062, w, w * 1.06], [-0.01, w * 0.97, w], [0.024, w * 0.72, w * 0.76]], sd * 90 - 98, sd * 90 + 98, 0.011, 9));
        }
        b.use(s.trim, A).at([sd * 0.012, 0.055, 0], turnZ(sd * 0.35), () => b.tube(Array.from({ length: 13 }, (_, i) => { const a = ((sd * 90 + lerp(-98, 98, i / 12)) * Math.PI) / 180, w = 0.089 * s.shoulders * k; return [Math.sin(a) * w, -0.062, Math.cos(a) * w * 1.06] as V3; }), 0.005, 5));
      }
      b.use(s.under, F).lathe([[0.01, 0.044 * k], [-0.08, 0.047 * k], [-h.fore + 0.02, 0.031 * k]], 11);
      b.use(s.plate, F).shell([[-h.fore + 0.02, 0.041 * k, 0.041 * k], [-0.12, 0.052 * k, 0.052 * k], [-0.035, 0.056 * k, 0.056 * k]], sd * 90 - 105, sd * 90 + 105, 0.009, 9);
      b.use(s.trim, F).tube(Array.from({ length: 11 }, (_, i) => { const a = (i / 10) * Math.PI * 2; return [Math.cos(a) * 0.043 * k, -h.fore + 0.025, Math.sin(a) * 0.043 * k] as V3; }), 0.005, 5, false);
      b.use(s.plate, F).ball([0, 0.008, 0.014], [0.048 * k, 0.048 * k, 0.045 * k], 9);
      // Fist: closed round the weapon's grip.
      b.use(SKIN.leather, H).ball([0, 0, 0.018], [0.036 * k, 0.05 * k, 0.045 * k], 9);
      b.use(s.plate, H).shell([[-0.045, 0.043 * k, 0.05 * k, 0, 0.014], [0.045, 0.043 * k, 0.05 * k, 0, 0.014]], -75, 75, 0.008, 6);
    }
    // Legs.
    for (const [L, S, F, sd] of [[BONE.legR, BONE.shinR, BONE.footR, 1], [BONE.legL, BONE.shinL, BONE.footL, -1]] as const) {
      b.use(s.under, L).lathe([[0.05, 0.086 * k, 0.09 * k], [-0.12, 0.09 * k, 0.092 * k], [-0.3, 0.07 * k, 0.074 * k], [-h.thigh, 0.056 * k, 0.06 * k]], 12);
      b.use(s.under, S).lathe([[0.02, 0.056 * k, 0.06 * k], [-0.1, 0.06 * k, 0.066 * k, 0, 0.01], [-0.28, 0.047 * k], [-h.shin + 0.03, 0.038 * k]], 12);
      if (s.plate.kind !== KIND.cloth) {
        b.use(s.plate, L).shell([[-0.36, 0.078 * k, 0.084 * k], [-0.2, 0.096 * k, 0.1 * k], [-0.08, 0.1 * k, 0.104 * k]], 180 + sd * -12 - 80, 180 + sd * -12 + 80, 0.011, 9);
        b.use(s.plate, S).shell([[-h.shin + 0.05, 0.052 * k, 0.054 * k], [-0.24, 0.062 * k, 0.066 * k], [-0.05, 0.068 * k, 0.074 * k]], 92, 268, 0.011, 9);
        b.use(s.trim, S).box([0, -0.2, -0.069 * k], 0.008, 0.26, 0.008, 0.002);
        b.use(s.plate, S).ball([0, 0.005, -0.024], [0.056 * k, 0.062 * k, 0.05 * k], 9);
      } else {
        b.use(s.cloth, S);
        for (let i = 0; i < 6; i++) b.tube(Array.from({ length: 11 }, (_, j) => { const a = (j / 10) * Math.PI * 2, r = lerp(0.045, 0.062, i / 6) * k; return [Math.cos(a) * r, -h.shin + 0.07 + i * 0.045 + Math.sin(a + i) * 0.01, Math.sin(a) * r] as V3; }), 0.011, 5, false);
      }
      b.use(SKIN.leather, F);
      b.loft([[-0.036, 0.05], [-0.046, 0.02], [-0.05, -0.06], [-0.046, -0.13], [-0.03, -0.175]].map(([w, z], i) => { const t = [0.045, 0.06, 0.05, 0.035, 0.018][i]; return [[w * k, -0.055, z], [-w * k, -0.055, z], [-w * k * 0.9, -0.055 + t * 0.9, z], [0, -0.055 + t * 1.35, z], [w * k * 0.9, -0.055 + t * 0.9, z]] as V3[]; }));
      if (s.plate.kind !== KIND.cloth) b.use(s.plate, F).at([0, -0.02, -0.06], turnX(0.35), () => b.shell([[-0.02, 0.054 * k, 0.1], [0.02, 0.04 * k, 0.07]], 100, 260, 0.008, 7));
    }
    if (s.cape > 0) {
      // Two joints, so a long cloak can trail, and folds that deepen toward the hem.
      const n = 21,
        w = 0.215 * k,
        half = s.cape / 2,
        // The lower joint hangs 0.62 below the collar: short cloaks still have to reach it.
        upper = Math.max(half, 0.64);
      const row = (y: number, r: number, z: number): V3[] => Array.from({ length: n }, (_, i) => { const a = lerp(-1.75, 1.75, i / (n - 1)); return [Math.sin(a) * r, y, z + Math.cos(a) * r * 0.62]; });
      b.use(s.cloth, BONE.cape).drape(row(0, w, 0.01), row(-upper, w * 1.35, 0.03), 7, 0.4, 0.02);
      b.use(s.cloth, BONE.capeLow);
      b.cloth = null;
      const y0 = 0;
      const grid = Array.from({ length: 9 }, (_, j) => row(y0 - (half * j) / 8, w * lerp(1.35, 1.85, j / 8), 0.03).map((p, i) => [p[0], p[1] - (j === 8 ? (i % 3) * 0.02 : 0), p[2] + Math.sin((i / (n - 1)) * Math.PI * 7) * lerp(0.018, 0.045, j / 8)] as V3));
      b.cloth = (p) => clamp(0.4 + 0.6 * (-p[1] / half), 0, 1);
      b.loft(grid, { open: true });
      b.cloth = null;
      // Collar roll.
      b.use(s.cloth, BONE.cape).tube(row(0.01, w * 0.98, 0.01), 0.03 * k, 7);
    }
    weapon(b, s);
    if (s.shield) shield(b, s, s.shield);
  });
/** A tower shield on the left hand's bone, standing upright, its face toward -z. */
function shield(b: Builder, s: Style, k: number) {
  const w = 0.4 * k,
    top = 0.62 * k,
    low = -0.8 * k;
  if (s.mirror) {
    // A mirror as tall as its bearer's chest, bowed a little, in a rim of rays.
    const sheet = Array.from({ length: 13 }, (_, j) => {
      const y = lerp(low, top, j / 12),
        e = w * Math.sqrt(Math.max(0.03, 1 - ((y - (top + low) / 2) / ((top - low) / 2)) ** 2 * 0.86));
      return Array.from({ length: 13 }, (_, i) => { const a = i / 6 - 1; return [a * e, y, -0.2 + 0.14 * a * a + 0.05 * (y / k) ** 2] as V3; });
    });
    b.use({ c: [0.97, 0.93, 0.85], rough: 0.03, metal: 1, glow: 0, kind: KIND.plain }, BONE.handL);
    b.loft(sheet.map((r) => [...r, ...r.map((p) => [p[0], p[1], p[2] + 0.022] as V3).reverse()]));
    b.use(s.trim, BONE.handL);
    b.tube([...sheet.map((r) => r[0]), ...sheet.map((r) => r[12]).reverse(), sheet[0][0]], 0.016, 6, false);
    for (let i = 0; i < 9; i++) b.at([0, top - 0.03, -0.19], turnZ(lerp(-0.95, 0.95, i / 8)), () => b.box([0, 0.1, 0], 0.016, 0.16 - 0.05 * Math.abs(i / 4 - 1), 0.012, 0.004));
    return;
  }
  const row = (y: number, q: number, z: number) => Array.from({ length: 9 }, (_, i) => { const a = i / 4 - 1; return [a * w * q, y + (y > 0 ? 0.09 * (1 - a * a) : 0), z + 0.16 * a * a] as V3; });
  b.use(s.plate, BONE.handL);
  b.loft([[low, 0.7, -0.1], [low * 0.7, 0.98, -0.16], [0, 1, -0.19], [top * 0.8, 0.96, -0.17], [top, 0.86, -0.14]].map(([y, q, z]) => [...row(y, q, z), ...row(y, q, z + 0.035).reverse()]), { flat: true });
  b.use(s.trim, BONE.handL).box([0, -0.05 * k, -0.2], 0.05 * k, 1.2 * k, 0.03, 0.01);
  b.at([0, 0.14 * k, -0.21], turnX(Math.PI / 2), () => b.lathe([[-0.02, 0.17 * k], [0.03, 0.15 * k], [0.05, 0.05]], 18));
  for (let i = 0; i < 8; i++) b.at([0, 0.14 * k, -0.2], turnZ((i / 8) * Math.PI * 2), () => b.box([0, 0.24 * k, 0], 0.025, 0.1 * k, 0.02, 0.005));
  b.use(s.cloth, BONE.handL).box([0, low * 0.62, -0.185], 0.5 * k, 0.1, 0.02, 0.005);
}
function head(b: Builder, s: Style) {
  const B = BONE.head;
  const face = () => {
    b.use(skin([0.45, 0.3, 0.21], 0.7, 0), B).lathe([[-0.02, 0.05, 0.06, 0, -0.01], [0.02, 0.068, 0.08, 0, -0.008], [0.1, 0.078, 0.092], [0.17, 0.076, 0.092], [0.22, 0.05, 0.066], [0.235, 0.01, 0.012]], 14);
    b.box([0, 0.085, -0.094], 0.022, 0.045, 0.026, 0.008);
  };
  if (s.helm === "visor") {
    // Throne infantry: a closed ivory shell with one dark slit and a cut crest.
    b.use(s.plate, B).lathe([[-0.03, 0.07, 0.085, 0, -0.008], [0.03, 0.09, 0.11, 0, -0.01], [0.1, 0.1, 0.118], [0.17, 0.098, 0.115], [0.225, 0.07, 0.085], [0.245, 0.012, 0.014]], 18);
    b.use(SKIN.glass, B).shell([[0.088, 0.103, 0.124], [0.112, 0.104, 0.124]], 118, 242, 0.01, 10);
    b.use(s.trim, B).box([0, 0.2, -0.005], 0.014, 0.1, 0.2, 0.004);
    b.box([0, 0.05, -0.121], 0.012, 0.07, 0.014, 0.003);
    b.use(s.plate, B).shell([[-0.07, 0.135, 0.145, 0, 0.01], [0.02, 0.112, 0.125]], -115, 115, 0.01, 11);
  } else if (s.helm === "mask") {
    face();
    b.use(s.plate, B).shell([[-0.035, 0.05, 0.075, 0, -0.012], [0.03, 0.078, 0.1, 0, -0.008], [0.085, 0.086, 0.106]], 112, 248, 0.007, 10);
    b.use(s.cloth, B).lathe([[0.06, 0.088, 0.103, 0, 0.012], [0.16, 0.094, 0.108, 0, 0.008], [0.23, 0.068, 0.082, 0, 0.012], [0.25, 0.012, 0.014, 0, 0.012]], 16);
    b.drape([[-0.07, 0.12, 0.07], [0, 0.12, 0.112], [0.07, 0.12, 0.07]], [[-0.1, -0.12, 0.13], [0, -0.12, 0.16], [0.1, -0.12, 0.13]], 5, 0.5);
    b.use(s.trim, B).box([0, 0.12, -0.104], 0.05, 0.014, 0.012, 0.003);
  } else if (s.helm === "veil") {
    face();
    b.use(s.plate, B).lathe([[0.13, 0.089, 0.104], [0.19, 0.088, 0.1], [0.24, 0.05, 0.06], [0.33, 0.008, 0.01, 0, 0.05]], 14);
    b.use(s.cloth, B).drape([[-0.086, 0.13, -0.03], [-0.05, 0.13, -0.088], [0, 0.13, -0.106], [0.05, 0.13, -0.088], [0.086, 0.13, -0.03]], [[-0.08, -0.08, -0.05], [-0.05, -0.1, -0.1], [0, -0.12, -0.12], [0.05, -0.1, -0.1], [0.08, -0.08, -0.05]], 6, 0.35);
    b.use(s.trim, B).lathe([[0.122, 0.092, 0.108], [0.14, 0.092, 0.108]], 16, false, false);
  } else if (s.helm === "crown") {
    // The Executioner: a smooth ivory face without features under a tall black sun-dial crest.
    b.use(SKIN.ivory, B).lathe([[-0.06, 0.04, 0.06, 0, -0.015], [0.02, 0.078, 0.102, 0, -0.012], [0.1, 0.09, 0.116], [0.19, 0.088, 0.112], [0.25, 0.05, 0.07]], 18);
    b.use(SKIN.glass, B);
    for (const x of [-0.034, 0.034]) b.box([x, 0.105, -0.107], 0.034, 0.0065, 0.014, 0.002, turnZ(x > 0 ? 0.12 : -0.12));
    b.use(SKIN.crimson, B).box([0, 0.02, -0.112], 0.004, 0.12, 0.005, 0.001);
    b.use(s.plate, B).shell([[-0.09, 0.14, 0.15, 0, 0.015], [0.04, 0.112, 0.135], [0.17, 0.108, 0.13], [0.26, 0.075, 0.09]], -122, 122, 0.013, 14);
    b.use(s.trim, B);
    for (let i = 0; i < 9; i++) {
      const a = lerp(-1.15, 1.15, i / 8),
        l = 0.36 - Math.abs(a) * 0.1;
      b.at([0, 0.14, 0.09], qmul(turnZ(-a), turnX(0.16)), () => b.box([0, l / 2 + 0.05, 0], 0.017, l, 0.009, 0.004));
    }
    b.tube(Array.from({ length: 19 }, (_, i) => { const a = lerp(-1.25, 1.25, i / 18); return [Math.sin(a) * 0.255, 0.14 + Math.cos(a) * 0.255, 0.13] as V3; }), 0.0075, 6);
  } else if (s.helm === "block") {
    b.use(s.plate, B).box([0, 0.08, 0], 0.26, 0.26, 0.28, 0.05);
    b.use(s.glow ?? SKIN.ember, B).box([0, 0.09, -0.141], 0.15, 0.018, 0.01, 0.003);
    b.use(s.trim, B).box([0, 0.22, 0], 0.3, 0.03, 0.32, 0.01);
    b.use(s.trim, B).box([0, 0.02, -0.142], 0.03, 0.1, 0.012, 0.003);
  } else if (s.helm === "comb") {
    // Dray: a clerk's bare face under far too much gold.
    face();
    b.use(s.cloth, B).lathe([[0.13, 0.086, 0.1, 0, 0.008], [0.2, 0.084, 0.098, 0, 0.01], [0.245, 0.05, 0.06, 0, 0.01]], 16);
    b.use(s.trim, B).lathe([[0.125, 0.09, 0.105, 0, 0.006], [0.15, 0.092, 0.106, 0, 0.006]], 18, false, false);
    for (let i = 0; i < 7; i++) b.at([0, 0.2, 0.03], turnZ(lerp(-0.95, 0.95, i / 6)), () => b.box([0, 0.12, 0], 0.03, 0.17, 0.012, 0.005));
  } else if (s.helm === "tower") {
    // Orune: a gate for a face. Barred, with a crest like a keep.
    b.use(s.plate, B).lathe([[-0.05, 0.085, 0.1, 0, -0.006], [0.04, 0.108, 0.128], [0.17, 0.108, 0.128], [0.24, 0.09, 0.108], [0.29, 0.1, 0.118], [0.33, 0.1, 0.118]], 8, true);
    b.use(SKIN.glass, B).box([0, 0.085, -0.115], 0.12, 0.09, 0.03, 0.006);
    b.use(s.trim, B);
    for (let i = 0; i < 5; i++) b.box([-0.048 + i * 0.024, 0.085, -0.13], 0.008, 0.11, 0.01, 0.002);
    for (let i = 0; i < 8; i++) b.box([Math.cos(i * 0.785) * 0.092, 0.35, Math.sin(i * 0.785) * 0.108], 0.035, 0.05, 0.035, 0.006);
    b.use(s.cloth, B).drape([[-0.06, 0.32, 0.1], [0, 0.32, 0.12], [0.06, 0.32, 0.1]], [[-0.1, -0.35, 0.2], [0, -0.4, 0.24], [0.1, -0.35, 0.2]], 8, 0.7);
  } else if (s.helm === "hat") {
    face();
    b.use(s.cloth, B).lathe([[-0.05, 0.1, 0.11, 0, 0.012], [0.04, 0.094, 0.108, 0, 0.014], [0.12, 0.09, 0.104, 0, 0.012]], 14, false, false);
    b.use(skin([0.5, 0.38, 0.24], 0.9, 0, KIND.cloth), B).lathe([[0.135, 0.34], [0.145, 0.342], [0.2, 0.2], [0.275, 0.05], [0.285, 0.004]], 24, false, false);
    b.lathe([[0.137, 0.335], [0.18, 0.2], [0.24, 0.05]], 24, false, false);
  } else if (s.helm === "hood") {
    face();
    b.use(s.cloth, B).shell([[-0.1, 0.16, 0.16, 0, 0.03], [0.02, 0.115, 0.135, 0, 0.012], [0.12, 0.112, 0.135, 0, 0.004], [0.2, 0.095, 0.12, 0, 0.004], [0.25, 0.04, 0.06, 0, 0.012]], -138, 138, 0.012, 14);
    b.use(SKIN.linen, B).shell([[-0.03, 0.07, 0.085], [0.06, 0.084, 0.102]], 105, 255, 0.006, 10);
  } else face();
}
/** Weapons sit on the right hand's bone, along +y like the player's own sword. */
function weapon(b: Builder, s: Style) {
  const B = BONE.weapon;
  b.bone = B;
  if (s.weapon === "sabre") {
    blade(b, 0.12, 0.98, 0.034, 0.0045, 0.12, SKIN.steel, { ...SKIN.ivory, metal: 0.8, rough: 0.2 }, null);
    b.use(SKIN.leather, B).lathe([[-0.15, 0.014], [0.1, 0.014]], 8);
    b.use(s.trim, B).lathe([[0.1, 0.02], [0.106, 0.045], [0.114, 0.045], [0.12, 0.02]], 14);
  } else if (s.weapon === "katana") {
    blade(b, 0.135, 1.04, 0.036, 0.0045, 0.075, SKIN.steel, SKIN.gold, { ...SKIN.ember, glow: 2.4 });
    b.use(SKIN.wrap, B).lathe([[-0.17, 0.015], [0.115, 0.015]], 8);
    b.use(SKIN.obsidian, B).lathe([[0.113, 0.02], [0.117, 0.046], [0.124, 0.046], [0.128, 0.02]], 14);
  } else if (s.weapon === "lance") {
    // A short glaive: stave, collar, broad head.
    b.use(SKIN.darkHull, B).lathe([[-0.62, 0.012], [-0.6, 0.019], [0.72, 0.016]], 9);
    b.use(s.trim, B).lathe([[0.68, 0.02], [0.7, 0.032], [0.75, 0.032], [0.77, 0.02]], 10);
    blade(b, 0.76, 0.46, 0.06, 0.007, 0.05, SKIN.steel, { ...SKIN.ivory, metal: 0.8, rough: 0.2 }, null);
    b.use(SKIN.crimson, B);
    b.cloth = (p) => clamp((0.72 - p[1]) * 3, 0, 0.7);
    b.tube([[0.018, 0.71, 0.02], [0.03, 0.62, 0.04], [0.03, 0.5, 0.045]], (k) => 0.013 * (1 - k * 0.6), 6);
    b.cloth = null;
  } else if (s.weapon === "hammer") {
    b.use(SKIN.darkHull, B).lathe([[-0.4, 0.02], [0.9, 0.024]], 10);
    b.use(s.plate, B).box([0, 1, 0], 0.2, 0.24, 0.42, 0.04);
    b.use(s.trim, B).box([0, 1, 0], 0.215, 0.05, 0.435, 0.01);
    b.use(s.glow ?? SKIN.ember, B).box([0, 1, 0.213], 0.1, 0.12, 0.012, 0.004);
    b.box([0, 1, -0.213], 0.1, 0.12, 0.012, 0.004);
  } else if (s.weapon === "verdict") {
    // The Executioner's long, straight-backed blade with a square end.
    blade(b, 0.2, 1.42, 0.062, 0.0075, 0.03, { ...SKIN.steel, c: [0.2, 0.18, 0.18] }, { ...SKIN.ivory, metal: 0.85, rough: 0.18 }, { ...SKIN.ember, c: [0.8, 0.12, 0.06], glow: 1.8, kind: KIND.blade });
    b.use(SKIN.crimson, B).lathe([[-0.28, 0.016], [0.16, 0.017]], 9);
    b.use(SKIN.gold, B).box([0, 0.18, 0], 0.03, 0.03, 0.17, 0.008);
    b.ball([0, -0.3, 0], 0.028, 9);
  } else if (s.weapon === "caster") {
    // A bolt-caster: a lens at the end of a long rail, and a breath of heat round it.
    b.use(SKIN.darkHull, B).box([0, 0.36, 0.01], 0.045, 1.1, 0.07, 0.01).box([0, -0.12, 0.04], 0.05, 0.3, 0.1, 0.015);
    b.use(s.trim, B).box([0, 0.2, -0.05], 0.06, 0.24, 0.05, 0.01).lathe([[0.88, 0.03], [0.92, 0.055], [1, 0.055], [1.02, 0.03]], 10);
    b.use({ ...SKIN.ember, glow: 3 }, B).lathe([[1, 0.035], [1.03, 0.03], [1.035, 0.004]], 10);
  } else if (s.weapon === "fang") {
    // Thalari work: a forward-hooked blade ground from a Sahrakai tooth.
    blade(b, 0.13, 0.98, 0.05, 0.006, -0.1, { ...SKIN.bone, rough: 0.35, kind: KIND.blade }, { ...SKIN.ivory, rough: 0.2 }, { ...SKIN.sea, glow: 1.8, kind: KIND.blade });
    b.use(SKIN.leather, B).lathe([[-0.18, 0.015], [0.12, 0.016]], 8);
    b.use(SKIN.crimson, B).tube([[0, -0.18, 0], [0.02, -0.26, 0.03], [0.01, -0.36, 0.05]], 0.006, 5);
  } else if (s.weapon === "glaive") {
    b.use(SKIN.darkHull, B).lathe([[-0.72, 0.012], [-0.68, 0.026], [0.62, 0.02]], 10);
    b.use(s.trim, B).lathe([[0.56, 0.024], [0.6, 0.05], [0.68, 0.05], [0.72, 0.024]], 12);
    blade(b, 0.68, 0.82, 0.1, 0.011, 0.14, SKIN.steel, { ...SKIN.ivory, metal: 0.85, rough: 0.18 }, { ...SKIN.ember, c: [1, 0.36, 0.1], glow: 1.8, kind: KIND.blade });
    b.use(SKIN.oldGold, B).box([0, 0.78, 0.1], 0.025, 0.16, 0.07, 0.008, turnX(-0.4));
  } else if (s.weapon === "staff") {
    b.use(SKIN.wood, B).lathe([[-0.2, 0.014], [0.12, 0.015], [0.95, 0.012]], 9);
    b.use(SKIN.crimson, B).lathe([[-0.02, 0.018], [0.08, 0.018]], 9);
  } else if (s.weapon === "away") {
    // The sword rides at the hip while something else is in the hand.
    const k = s.bulk;
    b.use(SKIN.obsidian, BONE.hips).tube([[-0.165 * k, 0.09, -0.15], [-0.185 * k, 0.02, 0.1], [-0.2 * k, -0.08, 0.4], [-0.205 * k, -0.2, 0.7]], (q) => 0.018 * (1 - q * 0.25), 7);
    b.use(SKIN.gold, BONE.hips).tube([[-0.163 * k, 0.093, -0.165], [-0.165 * k, 0.09, -0.15]], 0.034, 10);
    b.use(SKIN.wrap, BONE.hips).tube([[-0.163 * k, 0.095, -0.17], [-0.145 * k, 0.15, -0.42]], 0.0145, 7);
  }
}
const THRONE = { plate: SKIN.ivory, trim: SKIN.oldGold, under: SKIN.charcoal, cloth: SKIN.crimson };
export const STYLES: Record<"infantry" | "duelist" | "sentinel" | "guardian" | "executioner" | "partner" | "ren" | "nahl" | "folk" | "folk2" | "warden" | "marksman" | "nahlduel" | "castellan" | "marshal" | "marshal2" | "ally" | "ally2" | "blade1" | "blade2" | "blade3" | "mirror" | "mirror2" | "governor" | "furnace" | "furnace2" | "reflection" | "champion" | "champion2" | "ilsabet" | "sovereign", Style> = {
  // Friends: fellow blades of the Hollow Sun. Told apart by silhouette first, then by cloth.
  blade1: { plate: { ...SKIN.obsidian, c: [0.2, 0.2, 0.2] }, trim: { ...SKIN.sea, glow: 0.3 }, under: SKIN.charcoal, cloth: { ...SKIN.umber, c: [0.12, 0.3, 0.29] }, bulk: 0.96, helm: "hood", coat: 0.72, cape: 1.1, shoulders: 0.9, weapon: "katana" },
  blade2: { plate: SKIN.leather, trim: SKIN.oldGold, under: SKIN.charcoal, cloth: { ...SKIN.crimson, c: [0.5, 0.13, 0.1] }, bulk: 1.04, helm: "mask", coat: 0.7, cape: 1.25, shoulders: 1.15, weapon: "katana" },
  blade3: { plate: tint(SKIN.ivory, 0.8), trim: SKIN.iron, under: SKIN.linen, cloth: { ...SKIN.linen, c: [0.5, 0.47, 0.62] }, bulk: 0.98, helm: "veil", coat: 0.8, cape: 1.15, shoulders: 0.95, weapon: "katana" },
  governor: { plate: { ...SKIN.black, c: [0.09, 0.085, 0.1] }, trim: SKIN.gold, under: SKIN.charcoal, cloth: { ...SKIN.crimson, c: [0.36, 0.05, 0.1] }, bulk: 1.04, helm: "comb", coat: 0.94, cape: 1.3, shoulders: 1.2, weapon: "sabre" },
  // White hot, and black iron once the water has found him.
  furnace: { plate: { ...SKIN.iron, c: [0.62, 0.2, 0.07], glow: 0.9 }, trim: { ...SKIN.ember, glow: 2.4 }, under: SKIN.black, cloth: SKIN.black, bulk: 1.62, helm: "block", coat: 0, cape: 0, shoulders: 1.6, weapon: "hammer", glow: { ...SKIN.ember, glow: 3 } },
  furnace2: { plate: { ...SKIN.iron, c: [0.13, 0.125, 0.13] }, trim: SKIN.iron, under: SKIN.black, cloth: SKIN.black, bulk: 1.62, helm: "block", coat: 0, cape: 0, shoulders: 1.6, weapon: "hammer", glow: { ...SKIN.ember, glow: 0.4 } },
  reflection: { plate: { ...SKIN.glass, c: [0.16, 0.2, 0.24] }, trim: { ...SKIN.sea, glow: 0.8 }, under: SKIN.black, cloth: { ...SKIN.black, c: [0.07, 0.09, 0.12] }, bulk: 1, helm: "hat", coat: 0.66, cape: 1.3, shoulders: 1.05, weapon: "katana" },
  champion: { plate: { ...SKIN.shell }, trim: SKIN.crimson, under: SKIN.umber, cloth: SKIN.crimson, bulk: 1.26, helm: "crown", coat: 0.5, cape: 0, shoulders: 1.5, weapon: "verdict" },
  champion2: { plate: SKIN.leather, trim: SKIN.ivory, under: SKIN.linen, cloth: { ...SKIN.linen, c: [0.74, 0.7, 0.62] }, bulk: 0.92, helm: "mask", coat: 0.72, cape: 0, shoulders: 0.6, weapon: "katana" },
  ilsabet: { plate: tint(SKIN.obsidian, 1.3), trim: SKIN.oldGold, under: SKIN.charcoal, cloth: { ...SKIN.linen, c: [0.62, 0.6, 0.57] }, bulk: 0.94, helm: "none", coat: 0.82, cape: 1.1, shoulders: 0.8, weapon: "katana" },
  sovereign: { plate: SKIN.gold, trim: SKIN.ivory, under: SKIN.charcoal, cloth: { ...SKIN.linen, c: [0.85, 0.8, 0.7] }, bulk: 1.14, helm: "crown", coat: 0.96, cape: 1.45, shoulders: 1.4, weapon: "verdict", glow: { ...SKIN.gold, glow: 2.2 } },
  warden: { ...THRONE, plate: tint(SKIN.ivory, 0.9), bulk: 1.12, helm: "visor", coat: 0.5, cape: 0, shoulders: 1.2, weapon: "sabre", shield: 1 },
  mirror: { ...THRONE, plate: tint(SKIN.ivory, 0.86), trim: SKIN.gold, bulk: 1.08, helm: "visor", coat: 0.55, cape: 0, shoulders: 1.05, weapon: "sabre", shield: 1.08, mirror: true },
  mirror2: { ...THRONE, plate: tint(SKIN.ivory, 0.86), trim: SKIN.gold, bulk: 1.08, helm: "visor", coat: 0.55, cape: 0, shoulders: 1.05, weapon: "sabre" },
  marksman: { ...THRONE, plate: tint(SKIN.ivory, 0.7), trim: SKIN.iron, bulk: 0.92, helm: "visor", coat: 0.6, cape: 0.7, shoulders: 0.6, weapon: "caster" },
  nahlduel: { plate: SKIN.leather, trim: { ...SKIN.sea, glow: 0.5 }, under: SKIN.linen, cloth: { ...SKIN.umber, c: [0.5, 0.31, 0.17] }, bulk: 0.96, helm: "hood", coat: 0.78, cape: 1.05, shoulders: 0.8, weapon: "fang" },
  castellan: { plate: { ...SKIN.crimson, c: [0.33, 0.06, 0.07] }, trim: SKIN.gold, under: SKIN.charcoal, cloth: { ...SKIN.linen, c: [0.78, 0.7, 0.58] }, bulk: 1.02, helm: "comb", coat: 0.88, cape: 0.95, shoulders: 0.9, weapon: "sabre" },
  marshal: { plate: { ...SKIN.obsidian, c: [0.26, 0.23, 0.22] }, trim: SKIN.oldGold, under: SKIN.black, cloth: SKIN.crimson, bulk: 1.22, helm: "tower", coat: 0.8, cape: 1.2, shoulders: 1.5, weapon: "lance", shield: 0.98 },
  marshal2: { plate: { ...SKIN.obsidian, c: [0.26, 0.23, 0.22] }, trim: SKIN.oldGold, under: SKIN.black, cloth: SKIN.crimson, bulk: 1.22, helm: "tower", coat: 0.8, cape: 0, shoulders: 1.5, weapon: "glaive", glow: { ...SKIN.ember, glow: 2 } },
  ally: { plate: SKIN.leather, trim: { ...SKIN.sea, glow: 0 }, under: SKIN.linen, cloth: { ...SKIN.linen, c: [0.72, 0.6, 0.4] }, bulk: 0.96, helm: "hood", coat: 0.7, cape: 0, shoulders: 0.7, weapon: "fang" },
  ally2: { plate: SKIN.umber, trim: SKIN.oldGold, under: SKIN.umber, cloth: { ...SKIN.umber, c: [0.2, 0.33, 0.31] }, bulk: 1.04, helm: "hat", coat: 0.6, cape: 0, shoulders: 0.9, weapon: "sabre" },
  infantry: { ...THRONE, bulk: 1, helm: "visor", coat: 0, cape: 0, shoulders: 1, weapon: "lance" },
  duelist: { plate: { ...SKIN.obsidian, c: [0.2, 0.17, 0.165] }, trim: SKIN.gold, under: SKIN.charcoal, cloth: SKIN.crimson, bulk: 0.94, helm: "veil", coat: 0.72, cape: 0, shoulders: 0.8, weapon: "sabre" },
  sentinel: { ...THRONE, plate: tint(SKIN.ivory, 0.82), trim: SKIN.iron, bulk: 1.38, helm: "block", coat: 0, cape: 0, shoulders: 1.35, weapon: "hammer", glow: SKIN.ember },
  guardian: { plate: { ...SKIN.darkStone, c: [0.42, 0.33, 0.25] }, trim: SKIN.oldGold, under: SKIN.black, cloth: { ...SKIN.black }, bulk: 1.5, helm: "block", coat: 0, cape: 0, shoulders: 1.45, weapon: "fists", glow: SKIN.ember },
  executioner: { plate: SKIN.obsidian, trim: SKIN.gold, under: SKIN.charcoal, cloth: SKIN.crimson, bulk: 1.1, helm: "crown", coat: 0.86, cape: 1.25, shoulders: 1.3, weapon: "verdict", glow: { ...SKIN.ember, c: [0.9, 0.14, 0.06], glow: 2.5 } },
  partner: { plate: SKIN.umber, trim: SKIN.leather, under: SKIN.linen, cloth: SKIN.linen, bulk: 0.95, helm: "mask", coat: 0.6, cape: 0, shoulders: 0, weapon: "staff" },
  ren: { plate: SKIN.obsidian, trim: SKIN.oldGold, under: SKIN.charcoal, cloth: { ...SKIN.umber, c: [0.27, 0.13, 0.1] }, bulk: 1, helm: "hat", coat: 0.66, cape: 1.3, shoulders: 1.05, weapon: "katana" },
  nahl: { plate: SKIN.leather, trim: { ...SKIN.sea, glow: 0 }, under: SKIN.linen, cloth: { ...SKIN.umber, c: [0.56, 0.38, 0.22] }, bulk: 0.95, helm: "hood", coat: 0.74, cape: 0.9, shoulders: 0.7, weapon: "none" },
  folk: { plate: SKIN.linen, trim: SKIN.leather, under: SKIN.linen, cloth: { ...SKIN.linen, c: [0.6, 0.47, 0.32] }, bulk: 0.94, helm: "hood", coat: 0.8, cape: 0, shoulders: 0, weapon: "none" },
  folk2: { plate: SKIN.umber, trim: SKIN.leather, under: SKIN.umber, cloth: { ...SKIN.umber, c: [0.42, 0.24, 0.16] }, bulk: 0.96, helm: "hat", coat: 0.8, cape: 0, shoulders: 0, weapon: "none" },
};
/** A training post: base, spindle and an arm that turns to show the line it guards. */
export const dummy = () =>
  build((b) => {
    b.use(SKIN.darkStone, 0).lathe([[-0.1, 0.42], [0.1, 0.4], [0.16, 0.3]], 12, true);
    b.use(SKIN.wood, 0).lathe([[0.1, 0.075], [1.1, 0.065], [1.75, 0.075]], 10);
    b.use(SKIN.linen, 0);
    for (let i = 0; i < 9; i++) b.lathe([[0.86 + i * 0.075, 0.1 + 0.05 * Math.sin((i / 8) * Math.PI)], [0.92 + i * 0.075, 0.105 + 0.05 * Math.sin((i / 8) * Math.PI)]], 12);
    b.use(SKIN.wrap, 0);
    for (const y of [0.98, 1.24, 1.5]) b.lathe([[y, 0.16], [y + 0.03, 0.163]], 12);
    b.use(SKIN.wood, 1).box([0, 0, 0], 0.055, 1.15, 0.055, 0.014);
    b.use(SKIN.iron, 1);
    for (const y of [-0.54, 0, 0.54]) b.box([0, y, 0], 0.07, 0.06, 0.07, 0.01);
  });

// ——— Dune Stalker ———
/** Bones: 0 chest, 1 hips, 2 neck+head, 3 jaw, 4-5 tail, 6.. legs (upper, lower) FR FL BR BL. */
export const stalker = () =>
  build((b) => {
    const s = SKIN.shell,
      h = SKIN.hide;
    b.use(h, 0).at([0, 0, 0], turnX(-Math.PI / 2), () => b.lathe([[-0.42, 0.14, 0.16], [-0.1, 0.2, 0.25], [0.18, 0.21, 0.24], [0.36, 0.13, 0.15]], 14));
    b.use(h, 1).at([0, 0, 0], turnX(-Math.PI / 2), () => b.lathe([[-0.34, 0.09, 0.1], [-0.12, 0.17, 0.17], [0.2, 0.15, 0.17]], 14));
    // Back plates and the fin that shows above the sand.
    for (let i = 0; i < 5; i++) b.use(s, 0).at([0, 0.06, -0.26 + i * 0.13], turnX(-0.42), () => b.shell([[0, 0.24, 0.05, 0, 0], [0.13, 0.215, 0.05]], -90, 90, 0.018, 8).shell([[0, 0.22, 0.2], [0.13, 0.2, 0.17]], -80, 80, 0.014, 8));
    b.use(s, 0).loft([[[0.022, 0.2, -0.24], [-0.022, 0.2, -0.24], [-0.022, 0.18, 0.34], [0.022, 0.18, 0.34]], [[0.012, 0.42, -0.02], [-0.012, 0.42, -0.02], [-0.012, 0.44, 0.38], [0.012, 0.44, 0.38]], [[0.003, 0.62, 0.3], [-0.003, 0.62, 0.3], [-0.003, 0.6, 0.46], [0.003, 0.6, 0.46]]], { flat: true });
    b.use({ ...SKIN.ember, glow: 1.4, kind: KIND.shell }, 0).box([0, 0.3, 0.1], 0.03, 0.02, 0.4, 0.004);
    // Head: a flat wedge, no eyes, three heat pits.
    b.use(h, 2).at([0, 0, 0], turnX(-Math.PI / 2), () => b.lathe([[-0.08, 0.13, 0.14], [0.14, 0.12, 0.11], [0.26, 0.15, 0.1], [0.46, 0.09, 0.05], [0.53, 0.02, 0.012]], 12));
    b.use(s, 2).loft([[[-0.16, 0.03, -0.16], [0, 0.13, -0.12], [0.16, 0.03, -0.16]], [[-0.17, 0.02, -0.3], [0, 0.11, -0.3], [0.17, 0.02, -0.3]], [[-0.08, 0.005, -0.52], [0, 0.05, -0.56], [0.08, 0.005, -0.52]]], { open: true });
    b.use({ ...SKIN.ember, glow: 3 }, 2);
    for (const x of [-0.075, 0.075]) for (const z of [-0.33, -0.39, -0.44]) b.ball([x * (1 - (-z - 0.33) * 2.2), 0.052 - (-z - 0.33) * 0.25, z], 0.0095, 6);
    b.use(SKIN.bone, 2);
    for (let i = 0; i < 7; i++) for (const x of [-1, 1]) b.at([x * (0.1 - i * 0.012), -0.035, -0.24 - i * 0.042], turnX(Math.PI), () => b.lathe([[0, 0.011], [0.055 + (i % 3) * 0.012, 0.001]], 5));
    b.use(h, 3).loft([[[-0.1, 0.01, 0], [0.1, 0.01, 0], [0.08, -0.05, 0], [-0.08, -0.05, 0]], [[-0.09, 0.01, -0.2], [0.09, 0.01, -0.2], [0.06, -0.035, -0.2], [-0.06, -0.035, -0.2]], [[-0.02, 0.01, -0.36], [0.02, 0.01, -0.36], [0.012, -0.01, -0.36], [-0.012, -0.01, -0.36]]], { flat: true });
    b.use(SKIN.bone, 3);
    for (let i = 0; i < 6; i++) for (const x of [-1, 1]) b.at([x * (0.078 - i * 0.01), 0.005, -0.08 - i * 0.045], null, () => b.lathe([[0, 0.009], [0.045, 0.001]], 5));
    for (const [bone, r0, r1] of [[4, 0.1, 0.06], [5, 0.06, 0.012]] as const) {
      b.use(h, bone).at([0, 0, 0], turnX(Math.PI / 2), () => b.lathe([[0, r0], [0.42, r1]], 9));
      b.use(s, bone);
      for (let i = 0; i < 3; i++) b.at([0, r0 * 0.7, 0.06 + i * 0.13], turnX(0.5), () => b.loft([[[0.03, 0, 0], [-0.03, 0, 0], [0, 0, 0.09]], [[0.002, 0.12 - i * 0.02, 0.06], [-0.002, 0.12 - i * 0.02, 0.06], [0, 0.12 - i * 0.02, 0.075]]], { flat: true }));
    }
    for (let i = 0; i < 4; i++) {
      const up = 6 + i * 2,
        lo = up + 1,
        f = i < 2;
      b.use(h, up).lathe([[0.05, 0.075, 0.09], [-0.14, 0.068, 0.085], [-0.34, 0.04]], 9);
      b.use(s, up).shell([[-0.26, 0.062, 0.07], [0.04, 0.095, 0.11]], (i % 2 ? -90 : 90) - 70, (i % 2 ? -90 : 90) + 70, 0.014, 6);
      b.use(h, lo).lathe([[0.02, 0.042], [-0.2, 0.03], [-0.38, 0.022]], 8);
      b.use(SKIN.black, lo);
      for (const x of [-0.035, 0, 0.035]) b.at([x, -0.38, -0.02], qmul(turnY(-x * 9), turnX(-1.9)), () => b.lathe([[0, 0.017], [f ? 0.13 : 0.1, 0.002]], 6));
    }
  });

// ——— the Sahrakai ———
/**
 * Bent on the graphics card: x and y are metres across the body, z is how far along (0 head,
 * 1 tail), and `bone` is how many metres the head reaches past the first joint.
 */
export const sahrakai = () =>
  build((b) => {
    const seg = 34,
      L = 230;
    const wide = (s: number) => 9.5 * (s < 0.05 ? lerp(0.86, 1, s / 0.05) : s < 0.55 ? 1 : (1 - (s - 0.55) / 0.45) ** 0.8 * 0.97 + 0.03);
    const point = (a: number, s: number, lift: number): V3 => {
      const w = wide(s),
        x = Math.sin(a),
        y = Math.cos(a);
      // Flat underneath, arched on top, ridged down the middle.
      const h = y > 0 ? 0.56 : 0.34;
      const ridge = y > 0.8 ? ((y - 0.8) / 0.2) ** 2 * 0.075 : 0;
      return [x * w * (1 + lift), y * w * (h + ridge) * (1 + lift), s];
    };
    const n3 = (p: V3, q: V3, r: V3, out: V3): V3 => {
      // Normals in metres: stretch z back to its real length first.
      const m = (v: V3): V3 => [v[0], v[1], -v[2] * L];
      let n = norm(cross(sub(m(q), m(p)), sub(m(r), m(p))));
      if (n[0] * out[0] + n[1] * out[1] < 0) n = mul(n, -1);
      return n;
    };
    // Body: overlapping rings of plates, each lifting at its back edge.
    const rings = 74;
    for (let j = 0; j < rings; j++) {
      const s0 = 0.012 + (j / rings) * 0.985,
        s1 = 0.012 + ((j + 1.28) / rings) * 0.985;
      const cut = [0, 0.35, 0.82, 1],
        lift = [0, 0.03, 0.07, 0.022];
      for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * Math.PI * 2,
          a1 = ((i + 1) / seg) * Math.PI * 2;
        const top = Math.cos((a0 + a1) / 2) > -0.25;
        // Plate rows are staggered and notched, so the back edge is never a straight line.
        const notch = (a: number) => (Math.floor((a / (Math.PI * 2)) * 11 + (j % 2) * 0.5 + 1e-6) % 2 ? 0.0024 : 0) + 0.0016 * Math.sin(a * 13 + j * 1.7);
        b.use(top ? SKIN.shell : SKIN.hide);
        for (let c = 0; c < 3; c++) {
          const p = (a: number, k: number) => point(a, Math.min(1, lerp(s0, s1, cut[k]) + (k > 1 ? notch(a) : 0)), top ? lift[k] : lift[k] * 0.3);
          const A = p(a0, c),
            B = p(a1, c),
            C = p(a1, c + 1),
            D = p(a0, c + 1);
          const N0 = n3(A, p(a0 + 0.1, c), D, A),
            N1 = n3(B, p(a1 + 0.1, c), C, B);
          b.tri(A, B, C, N0, N1, N1);
          b.tri(A, C, D, N0, N1, N0);
        }
      }
      // Mineral light along the seams, brighter toward the head.
      if (j % 2 === 0) {
        b.use({ ...SKIN.ember, c: [1, 0.56, 0.22], kind: KIND.shell, glow: 1.6 * (1 - j / rings) });
        for (const sd of [-1, 1]) {
          const a = sd * 1.02;
          const P = (da: number, ds: number) => point(a + da, s0 + ds, 0.045);
          b.tri(P(0, 0), P(0.06, 0.002), P(0.02, 0.0085), [sd * 0.8, 0.6, 0], [sd * 0.8, 0.6, 0], [sd * 0.8, 0.6, 0]);
          b.tri(P(0, 0), P(0.02, 0.0085), P(-0.03, 0.006), [sd * 0.8, 0.6, 0], [sd * 0.8, 0.6, 0], [sd * 0.8, 0.6, 0]);
        }
      }
      // A broken crest down the spine, leaving the rider's stretch flat.
      if (s0 < 0.09 || s0 > 0.17) {
        const hgt = (1.1 + 1.5 * Math.abs(Math.sin(j * 1.9))) * (wide(s0) / 9.5);
        b.use(SKIN.shell);
        const base = wide(s0) * 0.62;
        for (const sd of [-1, 1]) {
          b.tri([sd * 0.75, base, s0], [0, base + hgt, s0 + 0.011], [sd * 0.5, base, s0 + 0.012], [sd * 0.9, 0.4, 0], [sd * 0.9, 0.4, 0], [sd * 0.9, 0.4, 0]);
          b.tri([sd * 0.75, base, s0], [0, base - 0.2, s0 - 0.003], [0, base + hgt, s0 + 0.011], [sd * 0.6, 0.4, 0.6], [sd * 0.6, 0.4, 0.6], [sd * 0.6, 0.4, 0.6]);
        }
      }
    }
    // Fins: seven pairs of long blades that row through the sand.
    for (let i = 0; i < 7; i++) {
      const s = 0.1 + i * 0.105,
        w = wide(s),
        span = 13 * (1 - i * 0.085);
      for (const sd of [-1, 1]) {
        const grid: V3[][] = Array.from({ length: 9 }, (_, j) => {
          const k = j / 8,
            x = sd * (w * 0.9 + span * k),
            y = -0.6 - 2.2 * k * k,
            c = 0.034 * (1 - k ** 2.2) + 0.002;
          return [-0.5, -0.2, 0.15, 0.5].map((q, m) => [x, y + (m === 1 || m === 2 ? 0.55 * (1 - k) : 0), s + 0.022 * k + q * c] as V3);
        });
        b.use(SKIN.hide);
        b.cloth = (p) => clamp((Math.abs(p[0]) - w * 0.95) / span, 0, 1);
        for (let j = 0; j < 8; j++) for (let m = 0; m < 3; m++) b.quad(grid[j][m], grid[j][m + 1], grid[j + 1][m + 1], grid[j + 1][m], norm([sd * 0.12, 1, 0]));
        b.use(SKIN.shell);
        for (let j = 0; j < 8; j++) {
          const p = grid[j][0],
            q = grid[j + 1][0];
          b.quad([p[0], p[1] + 0.25, p[2] - 0.0012], [p[0], p[1] - 0.25, p[2]], [q[0], q[1] - 0.12, q[2]], [q[0], q[1] + 0.12, q[2] - 0.0012], [0, 0.5, 0.86]);
        }
        b.cloth = null;
      }
    }
    // Head: three long plates closing like a plough over a ringed throat. Reaches 26 m ahead.
    const reach = 26;
    b.bone = 0;
    const jaw = (mid: number, half: number, len2: number, open: number) => {
      const rows = 10,
        cols = 9;
      const grid = Array.from({ length: rows + 1 }, (_, j) => {
        const k = j / rows;
        return Array.from({ length: cols }, (_, i) => {
          const u = (i / (cols - 1)) * 2 - 1,
            a = mid + u * half * (1 - 0.55 * k * k);
          const r = 8.4 * (1 - 0.72 * k ** 1.7) * (1 + 0.09 * Math.sin(k * Math.PI)) + open * k;
          const y = Math.cos(a) * r * (Math.cos(a) > 0 ? 0.64 : 0.42);
          // The local z is metres ahead here; the shader adds bone × tangent, so split by row.
          return { p: [Math.sin(a) * r, y] as [number, number], ahead: len2 * k * (1 - 0.12 * u * u) };
        });
      });
      const put = (g: { p: [number, number]; ahead: number }, s: Skin, nn: V3, lift = 0) => {
        const m = Math.floor(g.ahead);
        void m;
        b.out.push(g.p[0] * (1 + lift), g.p[1] * (1 + lift), 0.0125, nn[0], nn[1], nn[2], s.c[0], s.c[1], s.c[2], s.rough, s.metal, s.glow, s.kind, g.ahead);
      };
      const N = (j: number, i: number): V3 => {
        const at = (q: number, r: number) => { const g = grid[clamp(q, 0, rows)][clamp(r, 0, cols - 1)]; return [g.p[0], g.p[1], g.ahead] as V3; };
        let n = norm(cross(sub(at(j, i + 1), at(j, i - 1)), sub(at(j + 1, i), at(j - 1, i))));
        if (n[0] * grid[j][i].p[0] + n[1] * grid[j][i].p[1] < 0) n = mul(n, -1);
        return n;
      };
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols - 1; i++) {
          const q = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]],
            n = [N(j, i), N(j, i + 1), N(j + 1, i + 1), N(j + 1, i)];
          for (const [x, y, z] of [[0, 1, 2], [0, 2, 3]]) for (const e of [x, y, z]) put(q[e], SKIN.shell, n[e]);
          // Inside: raw hide ribbed with bone.
          for (const [x, y, z] of [[0, 2, 1], [0, 3, 2]]) for (const e of [x, y, z]) put(q[e], j % 2 ? { ...SKIN.crimson, c: [0.3, 0.1, 0.07], kind: 0, rough: 0.6 } : SKIN.hide, mul(n[e], -1), -0.06);
        }
      // Teeth like broken columns along both edges.
      for (const i of [0, cols - 1])
        for (let j = 1; j < rows; j++) {
          const g = grid[j][i],
            l = 0.62;
          const tip = { p: [g.p[0] * l, g.p[1] * l] as [number, number], ahead: g.ahead + 0.7 };
          const o = 0.45;
          for (const [dx, dy] of [[o, 0], [-o, 0], [0, o], [0, -o]] as const) {
            const n = norm([dx, dy, 0.2]);
            put({ p: [g.p[0] + dx, g.p[1] + dy], ahead: g.ahead - 0.3 }, SKIN.bone, n);
            put({ p: [g.p[0] + dy, g.p[1] - dx], ahead: g.ahead + 0.4 }, SKIN.bone, n);
            put(tip, SKIN.bone, n);
          }
        }
    };
    jaw(0, 1.25, reach, 0);
    jaw(2.2, 0.95, reach * 0.86, 0.8);
    jaw(-2.2, 0.95, reach * 0.86, 0.8);
    b.bone = 0;
  });

// ——— the Pale Heron ———
/** The hull section you wake in. Local origin at the wreck's centre, floor at y 0. */
export const wreck = () =>
  build((b) => {
    const H = 3.1,
      z0 = -12.6,
      z1 = 10.6,
      r = rand(5);
    // Deck plates, some lifted.
    b.use(SKIN.iron);
    for (let z = z0; z < z1; z += 1.45) for (const x of [-1.95, -0.65, 0.65, 1.95]) b.box([x, -0.06 + (r() < 0.12 ? 0.02 : 0), z + 0.72], 1.27, 0.1, 1.41, 0.012);
    // The cross-section: straight sides leaning into an arched roof.
    const prof: [number, number][] = [[2.72, -0.1], [2.78, 0.9], [2.6, 1.9], [2.05, 2.72], [1.1, H], [0, H + 0.1], [-1.1, H], [-2.05, 2.72], [-2.6, 1.9], [-2.78, 0.9], [-2.72, -0.1]];
    const skinPanel = (z: number, len2: number, gone: (i: number) => boolean) => {
      for (let i = 0; i + 1 < prof.length; i++) {
        if (gone(i)) continue;
        const [x0, y0] = prof[i],
          [x1, y1] = prof[i + 1];
        const n = norm([-(y1 - y0), x1 - x0, 0]),
          inn: V3 = dot(n, [-(x0 + x1) / 2, 1.4 - (y0 + y1) / 2, 0]) < 0 ? mul(n, -1) : n;
        for (const [o, sg, s] of [[0, 1, SKIN.darkHull], [0.13, -1, SKIN.hull]] as const) {
          const e = mul(inn, -o);
          b.use(s).quad([x0 + e[0], y0 + e[1], z], [x1 + e[0], y1 + e[1], z], [x1 + e[0], y1 + e[1], z + len2], [x0 + e[0], y0 + e[1], z + len2], mul(inn, sg));
        }
      }
    };
    for (let j = 0; j < 8; j++) {
      const z = z0 + j * 2.9;
      // Torn openings let light down between the ribs.
      skinPanel(z, 2.86, (i) => (j === 1 && (i === 3 || i === 4)) || (j === 3 && (i === 6 || i === 5)) || (j === 5 && i === 3) || (j === 6 && (i === 7 || i === 6)) || (j === 0 && i > 2 && i < 6));
    }
    // Ribs.
    for (let j = 0; j <= 8; j++) {
      const z = z0 + j * 2.9;
      b.use(SKIN.iron);
      for (let i = 0; i + 1 < prof.length; i++) {
        const [x0, y0] = prof[i],
          [x1, y1] = prof[i + 1],
          l = Math.hypot(x1 - x0, y1 - y0),
          k = 0.965;
        b.at([((x0 + x1) / 2) * k, 1.4 + ((y0 + y1) / 2 - 1.4) * k, z], turnZ(Math.atan2(y1 - y0, x1 - x0)), () => b.box([0, 0, 0], l + 0.06, 0.15, 0.22, 0.03));
      }
      b.use(SKIN.oldGold);
      if (j % 2) for (const sx of [-1, 1]) b.box([sx * 2.62, 1.25, z], 0.06, 0.36, 0.26, 0.01);
    }
    // Pipes and trunking, one run sagging loose.
    b.use(SKIN.darkHull);
    for (const [x, y, w] of [[2.35, 2.05, 0.06], [2.2, 2.25, 0.04], [-2.4, 1.98, 0.075]] as const) b.tube(Array.from({ length: 12 }, (_, i) => [x, y + Math.sin(i * 1.7) * 0.02, lerp(z0 + 1, z1 - 0.5, i / 11)] as V3), w, 8);
    b.use(SKIN.wrap);
    b.tube([[-0.9, H - 0.1, -8], [-0.95, 2.2, -7.2], [-0.7, 1.75, -6.3], [-0.9, 2.3, -5.6], [-1.1, H - 0.1, -5]], 0.025, 6);
    b.tube([[1.4, 2.9, 4], [1.45, 1.9, 3.5], [1.6, 1.5, 3.4]], 0.022, 6);
    // Consoles, a dead chart table, the cradle that held the sword.
    b.use(SKIN.darkHull).box([-1.9, 0.5, 6.4], 1.05, 1, 1.95, 0.06);
    b.use(SKIN.glass).box([-1.86, 1.04, 6.4], 0.85, 0.05, 1.7, 0.02);
    b.use({ ...SKIN.sea, glow: 0.5 }).box([-1.7, 1.072, 6.9], 0.3, 0.006, 0.02, 0.001);
    b.use(SKIN.hull).box([1.95, 0.62, -1.6], 0.95, 1.24, 2.3, 0.06);
    b.use(SKIN.glass).at([1.52, 1, -1.6], turnZ(0.35), () => b.box([0, 0, 0], 0.05, 0.55, 1.9, 0.01));
    b.use(SKIN.oldGold);
    for (const z of [-2.4, -1.6, -0.8]) b.box([1.46, 0.45, z], 0.02, 0.3, 0.06, 0.004);
    b.use(SKIN.iron).box([0.95, 0.32, 3.4], 0.5, 0.64, 0.5, 0.05);
    b.use(SKIN.oldGold).box([0.95, 0.66, 3.4], 0.42, 0.04, 0.42, 0.01);
    // Seats torn out of their row, straps loose.
    for (const [x, z, a] of [[-1.7, 2.6, 0.4], [1.7, 7.8, -0.5], [-1.6, 9.2, 1.4]] as const)
      b.at([x, 0, z], turnY(a), () => {
        b.use(SKIN.leather).box([0, 0.42, 0], 0.55, 0.12, 0.52, 0.04).box([0, 0.85, 0.27], 0.52, 0.85, 0.11, 0.05, turnX(0.18));
        b.use(SKIN.iron).box([0, 0.2, 0], 0.1, 0.4, 0.3, 0.02);
      });
    b.use(SKIN.hull).box([0, 1.5, z1 + 0.25], 5.6, 3.2, 0.35, 0.05);
    b.use(SKIN.crimson);
    b.drape([[-2.2, 2.5, 8.2], [-2.3, 2.5, 7.9], [-2.35, 2.5, 7.5]], [[-2.1, 0.9, 8.2], [-2.2, 0.9, 7.9], [-2.25, 0.9, 7.5]], 6, 0.3);
    // Sand has already come in.
    b.use({ ...SKIN.bareRock, c: [0.78, 0.52, 0.3] });
    b.ball([-2.1, -0.18, -8.4], [1.3, 0.5, 2.2], 12).ball([2.2, -0.2, -11], [1.6, 0.6, 1.9], 12);
    // Outside: torn stringers fore and aft, the broken spine, a fin.
    b.use(SKIN.hull);
    for (const [x, y, z, l, a, p] of [[2.9, 2.5, -13.5, 3.4, 0.2, 0.5], [-2.7, 3, -13.3, 2.6, -0.25, 0.3], [0.7, 3.5, -13.6, 2.2, 0.1, 0.7], [-3, 1, 12, 4, -0.3, -0.35], [2.8, 2.4, 12.4, 5, 0.24, -0.5]] as const) b.at([x, y, z], qmul(turnY(a), turnX(p)), () => b.box([0, 0, 0], 0.22, 0.16, l, 0.03));
    b.at([0, 3.4, 5], qmul(turnZ(0.12), turnX(-0.25)), () => {
      b.use(SKIN.hull).loft([[[-0.2, 0, -3.4], [0.2, 0, -3.4], [0.24, 0, 3.6], [-0.24, 0, 3.6]], [[-0.08, 5.6, 1.2], [0.08, 5.6, 1.2], [0.1, 5.2, 4.3], [-0.1, 5.2, 4.3]]], { flat: true });
      b.use(SKIN.oldGold).loft([[[-0.12, 5.5, 1.3], [0.12, 5.5, 1.3], [0.12, 5.2, 4.2], [-0.12, 5.2, 4.2]], [[-0.1, 5.75, 1.45], [0.1, 5.75, 1.45], [0.1, 5.45, 4.25], [-0.1, 5.45, 4.25]]], { flat: true });
    });
    // Broken wing roots.
    for (const sx of [-1, 1]) b.use(SKIN.hull).loft([[[sx * 2.9, 1.4, -4], [sx * 2.9, 0.6, -4], [sx * 2.9, 0.6, 5], [sx * 2.9, 1.4, 5]], [[sx * 5.6, 1.7, -2], [sx * 5.6, 1.2, -2], [sx * 6.2, 1.2, 4.2], [sx * 6.2, 1.7, 4.2]], [[sx * 8.1, 1.4, 0.8], [sx * 8.1, 1.1, 0.8], [sx * 7.4, 1.1, 3.6], [sx * 7.4, 1.4, 3.6]]], { flat: true });
  });
/** What blocks the way out. Bone 0 stays; bones 1 and 2 are the halves that fall when cut. */
export const cables = () =>
  build((b) => {
    const r = rand(9);
    for (let i = 0; i < 26; i++) {
      const x = -2.3 + (i / 25) * 4.6 + (r() - 0.5) * 0.12,
        z = (r() - 0.5) * 0.36,
        w = 0.018 + r() * 0.03,
        mid = 1.35 + (r() - 0.5) * 0.3,
        top = 3 - Math.abs(x) * 0.25;
      b.use(i % 7 === 3 ? SKIN.crimson : i % 5 ? SKIN.wrap : SKIN.oldGold);
      b.bone = 1;
      b.tube([[x, top, z], [x + (r() - 0.5) * 0.3, 2.1, z], [x + (r() - 0.5) * 0.2, mid, z]], w, 6);
      b.bone = 2;
      b.tube([[x + (r() - 0.5) * 0.02, mid, z], [x + (r() - 0.5) * 0.3, 0.7, z + 0.05], [x + (r() - 0.5) * 0.4, 0, z + r() * 0.2]], w, 6);
    }
    b.bone = 1;
    b.use(SKIN.darkHull).box([0.3, 2.1, 0], 3.4, 0.14, 0.12, 0.03, turnZ(0.16));
  });
export const strut = () =>
  build((b) => {
    // A deck beam fallen flat across the way, knee to shoulder; a downward cut parts it.
    for (const [bone, x0, x1] of [[1, -2.55, 0], [2, 0, 2.55]] as const) {
      b.use(SKIN.hull, bone).box([(x0 + x1) / 2, 1.18, 0], 2.54, 0.42, 0.3, 0.05);
      b.use(SKIN.iron, bone);
      for (const y of [0.98, 1.38]) b.box([(x0 + x1) / 2, y, 0], 2.54, 0.06, 0.4, 0.015);
      for (let i = 0; i < 4; i++) b.box([lerp(x0, x1, (i + 0.5) / 4), 1.18, 0.16], 0.05, 0.36, 0.05, 0.01);
      b.use(SKIN.darkHull, bone).box([(x0 + x1) / 2, 0.45, 0.1], 2.4, 0.16, 0.14, 0.03, turnZ(bone === 1 ? 0.12 : -0.16));
      b.box([(x0 + x1) / 2, 2.1, -0.05], 2.4, 0.12, 0.12, 0.03, turnZ(bone === 1 ? -0.1 : 0.2));
      b.box([bone === 1 ? -1.6 : 1.5, 1.4, 0], 0.12, 2.8, 0.12, 0.03, turnZ(bone === 1 ? 0.2 : -0.12));
    }
    b.use({ ...SKIN.gold, glow: 0.5 }, 1).box([-0.03, 1.18, 0.155], 0.03, 0.4, 0.01, 0.002);
  });
export const plating = () =>
  build((b) => {
    // The last wall: hull skin, split along a seam where a level cut opens it.
    for (const [bone, y0, y1] of [[1, 1.42, 2.95], [2, 0, 1.42]] as const) {
      b.use(SKIN.hull, bone);
      for (let i = 0; i < 4; i++) {
        const x = -1.95 + i * 1.3,
          top = Math.min(y1, 3.05 - Math.abs(x) * 0.3);
        b.box([x, (y0 + top) / 2, 0], 1.28, top - y0 - 0.02, 0.09, 0.02);
      }
      b.use(SKIN.iron, bone);
      for (const x of [-1.3, 0, 1.3]) b.box([x, (y0 + y1) / 2, 0.08], 0.1, y1 - y0 - 0.06, 0.09, 0.02);
      b.box([0, bone === 1 ? y0 + 0.07 : y1 - 0.07, 0.08], 4.9, 0.09, 0.08, 0.02);
    }
    b.use({ ...SKIN.lamp, c: [1, 0.72, 0.4], glow: 2.4 }, 1).box([0, 1.42, 0], 4.7, 0.014, 0.07, 0.002);
  });
/** What frames the view in the falling ship: window ribs, straps, the ballast lever. Bone 1 is the lever. */
export const cockpit = () =>
  build((b) => {
    b.use(SKIN.darkHull, 0);
    const pts = (r: number, z: number, n = 9): V3[] => Array.from({ length: n }, (_, i) => { const a = lerp(-2.05, 2.05, i / (n - 1)); return [Math.sin(a) * r * 1.35, Math.cos(a) * r, z]; });
    b.tube(pts(1.28, -1.7), 0.09, 6, true, true).tube(pts(1.45, -0.7), 0.1, 6, true, true);
    for (const a of [-1.5, -0.62, 0.62, 1.5]) b.tube([[Math.sin(a) * 1.73, Math.cos(a) * 1.28, -1.7], [Math.sin(a) * 1.96, Math.cos(a) * 1.45, -0.7], [Math.sin(a) * 2, Math.cos(a) * 1.5, 0.6]], 0.075, 6, true, true);
    b.box([0, -0.98, -1.55], 3.4, 0.4, 0.7, 0.08);
    b.use(SKIN.hull, 0).box([0, -0.76, -1.45], 2.9, 0.07, 0.75, 0.03, turnX(0.3));
    b.use(SKIN.glass, 0);
    for (const x of [-0.95, -0.35, 0.35, 0.95]) b.box([x, -0.71, -1.42], 0.46, 0.03, 0.36, 0.01, turnX(0.3));
    b.use({ ...SKIN.ember, glow: 1.4 }, 0);
    for (const [x, w] of [[-1.05, 0.12], [-0.85, 0.06], [0.28, 0.2], [0.9, 0.1]] as const) b.box([x, -0.69, -1.4], w, 0.004, 0.02, 0.001, turnX(0.3));
    b.use(SKIN.crimson, 0);
    b.drape([[-1.15, 1, -1.3], [-1.1, 1, -1.25]], [[-1.0, 0.2, -1.2], [-0.95, 0.2, -1.15]], 6, 0.9);
    b.use(SKIN.leather, 0).tube([[0.8, 1.05, -1.3], [0.76, 0.6, -1.2], [0.84, 0.3, -1.15]], 0.02, 5);
    b.use(SKIN.iron, 0).box([0.62, -0.72, -1], 0.16, 0.1, 0.3, 0.02);
    b.use(SKIN.iron, 1).lathe([[0, 0.018], [0.34, 0.014]], 8);
    b.use(SKIN.crimson, 1).lathe([[0.32, 0.03], [0.44, 0.026]], 10);
    b.use(SKIN.gold, 1).lathe([[0.44, 0.03], [0.46, 0.022]], 10);
  });
export const engine = () =>
  build((b) => {
    b.at([0, 2.4, 0], qmul(turnZ(0.14), turnX(Math.PI / 2 + 0.12)), () => {
      b.use(SKIN.hull).lathe([[-7.5, 2.3], [-7, 2.9], [-3, 3.5], [2, 3.3], [5.5, 2.6]], 22);
      b.use(SKIN.iron).lathe([[-7.6, 2.6], [-7.7, 2.2], [-6, 1.7], [-3.5, 0.6]], 22, false, false);
      b.use(SKIN.darkHull);
      for (let i = 0; i < 16; i++) b.at([0, 0, 0], turnY((i / 16) * Math.PI * 2), () => b.box([1.25, -6.6, 0], 1.9, 0.1, 0.5, 0.02, turnX(0.6)));
      b.use(SKIN.oldGold).lathe([[-3.1, 3.55], [-2.7, 3.56]], 22, false, false).lathe([[1.8, 3.38], [2.2, 3.36]], 22, false, false);
      b.use(SKIN.hull).lathe([[5.4, 2.6], [7.2, 1.2], [7.4, 0.4]], 16);
    });
  });
export const wing = () =>
  build((b) => {
    b.use(SKIN.hull).loft([[[-11, -1, -1.6], [-11, 2.4, -1.4], [-11, 2.4, 1.4], [-11, -1, 1.6]], [[0, -1, -1.5], [0, 4.2, -0.9], [0, 4.2, 0.9], [0, -1, 1.5]], [[11, -1, -0.8], [11, 6.8, -0.3], [11, 6.8, 0.4], [11, -1, 0.8]], [[16, 3, -0.4], [15, 9.5, -0.12], [15, 9.5, 0.12], [16, 3, 0.4]]], { flat: true });
    b.use(SKIN.oldGold).loft([[[-11, 1.5, -1.5], [-11, 1.7, -1.5], [11, 5.2, -0.5], [11, 4.95, -0.5]], [[-11, 1.5, 1.5], [-11, 1.7, 1.5], [11, 5.2, 0.6], [11, 4.95, 0.6]]], { flat: true, caps: true });
    b.use(SKIN.iron);
    for (let i = 0; i < 5; i++) b.box([-11 + i * 0.4, 2.6 + i * 0.2, 0.3 - i * 0.12], 2.6, 0.1, 0.1, 0.02, turnZ(0.2 + i * 0.12));
  });
export const pod = () =>
  build((b) => {
    b.at([0, 1.2, 0], turnZ(0.16), () => {
      b.use(SKIN.hull).box([0, 0, 0], 4.6, 3, 8.6, 0.45);
      b.use(SKIN.iron);
      for (const z of [-3.2, 0, 3.2]) b.box([0, 0, z], 4.8, 3.15, 0.35, 0.08);
      b.use(SKIN.oldGold).box([0, 0.4, 4.33], 1.7, 1.7, 0.05, 0.02, turnZ(0.785));
      b.use(SKIN.darkHull).box([0, -0.1, 4.36], 2.4, 2.2, 0.05, 0.02);
    });
  });
export const supply = (id: string) =>
  build((b) => {
    if (id === "water") {
      for (const [x, z, a] of [[-0.25, 0, 0.3], [0.2, 0.1, -0.5], [0, -0.28, 1.2]] as const) b.at([x, 0.12, z], turnY(a), () => { b.use(SKIN.leather).ball([0, 0, 0], [0.24, 0.13, 0.15], 12); b.use(SKIN.oldGold).at([0.24, 0.03, 0], turnZ(-1.4), () => b.lathe([[0, 0.028], [0.06, 0.02]], 8)); b.use(SKIN.crimson).tube([[-0.12, 0.1, 0.05], [0, 0.17, 0], [0.12, 0.1, 0.05]], 0.012, 5); });
    } else if (id === "cell") {
      b.at([0, 0.2, 0], turnZ(0.4), () => { b.use(SKIN.iron).lathe([[-0.24, 0.1], [-0.2, 0.13], [-0.13, 0.13], [-0.12, 0.09]], 12).lathe([[0.12, 0.09], [0.13, 0.13], [0.2, 0.13], [0.24, 0.1]], 12); b.use({ ...SKIN.lamp, glow: 3 }).lathe([[-0.13, 0.075], [0.13, 0.075]], 12); b.use(SKIN.gold); for (let i = 0; i < 4; i++) b.at([0, 0, 0], turnY(i * 1.5708), () => b.box([0.105, 0, 0], 0.02, 0.3, 0.03, 0.005)); });
    } else {
      b.use(SKIN.linen).box([0, 0.12, 0], 0.42, 0.22, 0.3, 0.05); b.use(SKIN.crimson).box([0, 0.12, 0], 0.09, 0.235, 0.31, 0.01).box([0, 0.232, 0], 0.43, 0.012, 0.07, 0.003); b.use(SKIN.sea).lathe([[0.235, 0.035], [0.31, 0.035]], 9);
    }
  });
export const helmet = () =>
  build((b) => {
    b.use(SKIN.hull).at([0, 0.15, 0], qmul(turnX(-0.7), turnZ(0.4)), () => { b.lathe([[-0.14, 0.12], [-0.05, 0.16], [0.08, 0.155], [0.16, 0.08], [0.18, 0.01]], 16); b.use(SKIN.glass).shell([[-0.04, 0.166, 0.166], [0.07, 0.162, 0.162]], 110, 250, 0.01, 10); b.use(SKIN.crimson).box([0, 0.14, 0], 0.03, 0.05, 0.24, 0.01); });
  });

// ——— stone ———
/** Half-buried gateway: two towers and a cracked lintel, for giants. Origin on the sand. */
export const gateway = () =>
  build((b) => {
    for (const sx of [-1, 1])
      b.at([sx * 13, 0, 0], null, () => {
        b.use(SKIN.sandstone).loft([[-9, 5], [3, 4.7], [3.4, 4.2], [21, 3.6], [21.6, 4.1], [25, 4]].map(([y, r]) => [[r, y, r], [-r, y, r], [-r, y, -r], [r, y, -r]] as V3[]), { flat: true });
        b.use(SKIN.darkStone);
        for (let i = 0; i < 3; i++) b.box([-sx * 1.6 + i * 1.6 * sx, 11.5, 3.95], 0.7, 14, 0.5, 0.12);
        // A guardian relief: a tall figure with a disc for a face.
        b.use(SKIN.sandstone).loft([[4, 1.5], [9, 1.7], [15, 1.1], [16, 0.6]].map(([y, r]) => [[r, y, 4.6], [-r, y, 4.6], [-r, y, 3.6], [r, y, 3.6]] as V3[]), { flat: true });
        b.at([0, 17.6, 4.2], turnX(Math.PI / 2), () => b.lathe([[-0.2, 1.3], [0.35, 1.25], [0.5, 1]], 18, true));
      });
    b.use(SKIN.sandstone);
    // Lintel in three pieces, the middle one slipping.
    b.box([-9.5, 27.6, 0], 13, 5, 7.4, 0.4).box([9.8, 27.6, 0], 12.4, 5, 7.4, 0.4);
    b.box([0.2, 26.2, 0.3], 7, 4.6, 6.8, 0.4, turnZ(-0.09));
    b.use(SKIN.darkStone).box([-7, 31, 0], 20, 1.6, 8.6, 0.3).box([12, 31, 0], 9, 1.6, 8.6, 0.3);
    b.use(SKIN.oldGold);
    b.at([0.2, 26.4, 3.9], null, () => { for (let i = 0; i < 20; i++) { const a = -0.8 + (i / 19) * 5; b.box([Math.cos(a) * 1.7, Math.sin(a) * 1.7, 0], 0.56, 0.3, 0.25, 0.05, turnZ(a + Math.PI / 2)); } });
    // Fallen blocks.
    const r = rand(31);
    b.use(SKIN.sandstone);
    for (let i = 0; i < 14; i++) b.box([(r() - 0.5) * 46, r() * 1.2 - 0.6, (r() - 0.5) * 22 + 4], 1.5 + r() * 3, 1 + r() * 2, 1.4 + r() * 2, 0.15, qmul(turnY(r() * 6), turnZ(r() * 0.8)));
  });
/** One column of the temple; `tall` stops where it broke. Bone-free, origin at its foot. */
function column(b: Builder, x: number, z: number, y: number, tall: number, seed: number) {
  const r = rand(seed);
  b.at([x, y, z], null, () => {
    b.use(SKIN.sandstone).box([0, 0.35, 0], 2.7, 0.7, 2.7, 0.12);
    const flute: [number, number][] = [[0.7, 1.12], [1, 1.02], [tall * 0.5, 0.96], [tall - 0.7, 0.9]];
    b.loft(flute.map(([h, w], j) => Array.from({ length: 32 }, (_, i) => { const a = (i / 32) * Math.PI * 2, k = w * (i % 2 ? 0.93 : 1); return [Math.cos(a) * k, h + (j === 3 && tall < 9 ? Math.sin(a * 2 + seed) * 0.5 + Math.sin(a * 5) * 0.2 : 0), Math.sin(a) * k] as V3; })), { flat: true });
    if (tall >= 9) {
      b.use(SKIN.darkStone).lathe([[tall - 0.75, 0.95], [tall - 0.3, 1.45], [tall, 1.5]], 16, true);
      b.use(SKIN.oldGold).lathe([[tall - 1.1, 0.95], [tall - 0.95, 0.96]], 16, false, false);
    } else for (let i = 0; i < 3; i++) b.at([(r() - 0.5) * 7, 0.7, (r() - 0.5) * 6], qmul(turnY(r() * 6), turnZ(Math.PI / 2 + r() * 0.1)), () => b.lathe([[0, 0.95], [1.3 + r(), 0.93]], 16, true));
  });
}
/** Origin at the middle of the temple floor, y 0 its surface. */
export const temple = () =>
  build((b) => {
    const { w, d, stairs } = TEMPLE,
      r = rand(77);
    b.use(SKIN.sandstone).box([0, -3.2, 0], w, 6.4, d, 0.25);
    b.use(SKIN.darkStone).box([0, -0.62, 0], w + 1, 0.5, d + 1, 0.12);
    // Paving set a finger proud, worn through in places.
    for (let x = -21; x <= 21; x += 3) for (let z = -17; z <= 17; z += 3) if (r() > 0.07) b.use(r() < 0.3 ? SKIN.darkStone : SKIN.sandstone).box([x, 0.0, z], 2.94, 0.05 + r() * 0.012, 2.94, 0.02);
    // The hollow sun set in the floor.
    b.use(SKIN.oldGold).loft(Array.from({ length: 41 }, (_, i) => { const a = -1.05 + (i / 40) * 5.4, c = Math.cos(a), s = Math.sin(a); return [[c * 5.2, 0.034, s * 5.2], [c * 5.25, 0.05, s * 5.25], [c * 5.75, 0.05, s * 5.75], [c * 5.8, 0.034, s * 5.8]] as V3[]; }), { flat: true });
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; b.box([Math.cos(a) * 7.4, 0.035, Math.sin(a) * 7.4], 1.7, 0.03, 0.16, 0.008, turnY(-a)); }
    b.use(SKIN.sandstone);
    const n = 9;
    for (let i = 0; i < n; i++) b.box([0, -0.18 - (i * 2.5) / n - 1.5, d / 2 + ((i + 0.5) * stairs) / n], 15, 3.3, stairs / n + 0.02, 0.05);
    for (const sx of [-1, 1]) { b.box([sx * 8.4, -1.1, d / 2 + stairs / 2], 1.8, 4, stairs + 1, 0.15); b.use(SKIN.darkStone).box([sx * 8.4, 1.5, d / 2 + stairs - 0.6], 1.7, 1.2, 1.7, 0.2); b.use(SKIN.sandstone); }
    COLUMNS.forEach(([x, z, tall], i) => column(b, x - TEMPLE.x, z - TEMPLE.z, 0, tall, i + 3));
    // Beams still up on the west side; the east ones lie where they fell.
    b.use(SKIN.sandstone).box([-15.5, 11.6, -8], 2.6, 1.5, 9.8, 0.15, turnZ(0.01));
    b.box([19.6, 0.5, 2], 2.4, 1.3, 9, 0.15, qmul(turnY(0.3), turnZ(0.1)));
    // Back wall with the broken sun.
    b.box([-10.5, 4.3, -17.6], 13, 8.8, 2.3, 0.2).box([10.5, 3.4, -17.6], 13, 7, 2.3, 0.2).box([0, 1.6, -17.6], 9, 3.4, 2.3, 0.2);
    b.use(SKIN.darkStone).box([-10.5, 9, -17.6], 13.8, 0.8, 3, 0.15);
    const ring = (a0: number, a1: number, R: number, t: number, dd: number, m: number) => b.loft(Array.from({ length: m + 1 }, (_, i) => { const a = lerp(a0, a1, i / m), c = Math.cos(a), s = Math.sin(a); return [[c * (R - t), 9 + s * (R - t), -17.6 - dd], [c * (R + t), 9 + s * (R + t), -17.6 - dd], [c * (R + t), 9 + s * (R + t), -17.6 + dd], [c * (R - t), 9 + s * (R - t), -17.6 + dd]] as V3[]; }), { flat: true });
    b.use(SKIN.darkStone);
    ring(-1.1, 3.55, 7, 0.9, 0.8, 30);
    b.use(SKIN.oldGold);
    ring(-1.05, 3.5, 5.9, 0.12, 0.9, 30);
    b.use(SKIN.darkStone).box([-4, 0.9, -14.6], 4, 1.7, 1.6, 0.2, qmul(turnY(0.4), turnZ(0.5)));
    b.use(SKIN.sandstone).box([0, 0.5, -15.2], 5, 1, 1.8, 0.12);
    // Bowls of old fire.
    for (const sx of [-1, 1]) b.at([sx * 9.5, 0, 14.5], null, () => { b.use(SKIN.darkStone).lathe([[0, 0.7], [0.3, 0.45], [1, 0.4], [1.25, 0.9], [1.5, 1.05]], 12, true); b.use({ ...SKIN.ember, glow: 1.6 }).lathe([[1.42, 0.85], [1.52, 0.5], [1.55, 0.05]], 12, true); });
  });
/** Practice ring: a stone platform with four posts and a hollow sun. Origin on its surface. */
export const yard = () =>
  build((b) => {
    b.use(SKIN.sandstone).lathe([[-6, 17], [-0.5, 16.2], [-0.02, 15.6]], 40, true);
    b.use(SKIN.darkStone).lathe([[-0.6, 16.7], [-0.3, 16.75], [-0.25, 16.3]], 40, true, false);
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; b.use(i % 2 ? SKIN.sandstone : SKIN.darkStone).at([0, 0, 0], turnY(a), () => b.loft([[[9.8, -0.02, -1.25], [15.2, -0.02, -1.95], [15.2, -0.02, 1.95], [9.8, -0.02, 1.25]], [[9.85, 0.02, -1.2], [15.15, 0.02, -1.9], [15.15, 0.02, 1.9], [9.85, 0.02, 1.2]]], { flat: true })); }
    b.use(SKIN.oldGold).loft(Array.from({ length: 49 }, (_, i) => { const a = -1.05 + (i / 48) * 5.4, c = Math.cos(a), s = Math.sin(a); return [[c * 8.2, 0, s * 8.2], [c * 8.3, 0.03, s * 8.3], [c * 9, 0.03, s * 9], [c * 9.1, 0, s * 9.1]] as V3[]; }), { flat: true });
    for (let i = 0; i < 4; i++) { const a = 0.785 + i * 1.571; b.at([Math.cos(a) * 14.2, 0, Math.sin(a) * 14.2], turnY(-a), () => { b.use(SKIN.sandstone).box([0, 0.4, 0], 1.7, 0.8, 1.7, 0.1).loft([[0.8, 0.55], [5.6 + i * 0.5, 0.42]].map(([y, q]) => [[q, y, q], [-q, y, q], [-q, y, -q], [q, y, -q]] as V3[]), { flat: true }); b.use(SKIN.crimson).drape([[-0.5, 5.2, -0.5], [-0.5, 5.2, 0], [-0.5, 5.2, 0.5]], [[-0.55, 2.2, -0.5], [-0.55, 2, 0], [-0.55, 2.2, 0.5]], 8, 0.8); }); }
  });
/** A wind-cut rock standing `r` wide; seeds give different ones. */
export const rock = (seed: number, tall = 2.3) =>
  build((b) => {
    const r = rand(seed),
      n = 13,
      ph = r() * 6;
    b.use(SKIN.bareRock);
    const lev = [-1.2, -0.3, 0.12, 0.3, 0.5, 0.66, 0.84, 1];
    b.loft(lev.map((k, j) => Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2,
        band = j % 2 ? 0.9 : 1.03;
      const w = (k < 0.1 ? 1.15 : lerp(1.02, 0.42, k ** 1.5)) * band * (0.82 + 0.22 * Math.sin(a * 2 + ph) + 0.1 * Math.sin(a * 5 + ph * 2 + j));
      return [Math.cos(a) * w + k * 0.18, k * tall + 0.06 * Math.sin(a * 3 + j), Math.sin(a) * w] as V3;
    })), { flat: true });
  });
export const standingStone = () =>
  build((b) => {
    b.use(SKIN.darkStone).loft([[-3, 1.7, 0.9], [0.4, 1.6, 0.85], [7, 1.1, 0.62], [9.5, 0.6, 0.4]].map(([y, w, d], i) => [[w, y + (i === 3 ? 0.6 : 0), d], [-w, y, d], [-w, y, -d], [w, y + (i === 3 ? 0.6 : 0), -d]] as V3[]), { flat: true });
    b.use({ ...SKIN.oldGold, glow: 0.2 });
    for (const [y, l] of [[2.4, 1.2], [2.9, 0.7], [3.4, 1.4], [3.9, 0.5], [4.4, 1]] as const) b.box([0, y, 0.86 - y * 0.03], l, 0.07, 0.05, 0.01);
  });
export const drum = () =>
  build((b) => {
    b.use(SKIN.darkStone).lathe([[-1, 2.4], [0.1, 2.2], [0.16, 2]], 14, true);
    b.use(SKIN.iron).lathe([[0.16, 0.7], [0.3, 0.8], [0.36, 0.62], [0.9, 0.5], [0.98, 0.66], [1.06, 0.66]], 18);
    b.use(SKIN.linen).lathe([[1.06, 0.62], [1.09, 0.55], [1.095, 0.02]], 18);
    b.use(SKIN.crimson);
    for (let i = 0; i < 9; i++) b.at([0, 0, 0], turnY((i / 9) * Math.PI * 2), () => b.tube([[0.68, 1.02, 0], [0.55, 0.62, 0.08], [0.72, 0.32, 0.16]], 0.014, 5));
    b.use(SKIN.oldGold).lathe([[0.6, 0.57], [0.66, 0.57]], 18, false, false);
  });
/** The stone hand lying beside the statue, palm up. */
export const stoneHand = () =>
  build((b) => {
    b.use(SKIN.sandstone);
    b.at([0, 1.4, 0], qmul(turnY(0.6), turnZ(0.12)), () => {
      b.box([0, 0, 0], 5.4, 1.9, 5.8, 0.7);
      for (let i = 0; i < 4; i++) for (const [k, l, up] of [[0, 2.6, 0.12], [1, 2.1, 0.5]] as const) b.box([-2 + i * 1.35, 0.1 + k * 0.75, -3.9 - k * 2.2 + Math.abs(i - 1.4) * 0.4], 1.15, 1.2 - k * 0.15, l, 0.3, turnX(up));
      b.box([3.2, 0.5, -0.4], 1.5, 1.3, 3.6, 0.35, turnY(-0.6));
      b.box([0, -0.3, 4.4], 3.6, 2, 3.4, 0.5);
    });
  });
/** Faceless colossus, waist-deep in the dune: chest, one arm, a head turned away. ~44 m tall. */
export const colossus = () =>
  build((b) => {
    b.use(SKIN.sandstone);
    const sq = (y: number, w: number, d: number, x = 0, z = 0): V3[] => Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = 1 / Math.max(Math.abs(c), Math.abs(s)) ** 0.55; return [x + c * w * k, y, z + s * d * k]; });
    b.loft([sq(-8, 12.4, 9.4), sq(0, 11.6, 8.8), sq(9, 9.4, 6.8), sq(13, 9.8, 6.9), sq(22, 12.4, 7.2), sq(27, 11.4, 6), sq(29.4, 5, 4), sq(32, 3.2, 3.2)], { flat: true });
    b.use(SKIN.darkStone).loft([sq(9.6, 9.9, 7.3), sq(10.4, 10.2, 7.6), sq(12.2, 10.2, 7.6), sq(12.8, 9.9, 7.2)], { flat: true });
    // Robe folds.
    b.use(SKIN.sandstone);
    for (let i = 0; i < 7; i++) b.loft([[[-7.4 + i * 2.4, -6, 10 - Math.abs(i - 3) * 0.5], [-6.1 + i * 2.4, -6, 10.4 - Math.abs(i - 3) * 0.5], [-5.2 + i * 2.4, -6, 7]], [[-5.7 + i * 1.85, 9.6, 7.5 - Math.abs(i - 3) * 0.3], [-5.1 + i * 1.85, 9.6, 7.8 - Math.abs(i - 3) * 0.3], [-4.6 + i * 1.85, 9.6, 5]]], { flat: true });
    b.at([12.6, 24.5, 0], turnZ(0.16), () => { b.loft([sq(2.6, 3, 3.2), sq(0, 4, 3.9), sq(-7, 3, 3), sq(-13, 2.6, 2.7)], { flat: true }); });
    b.at([13.6, 12, 3.2], turnX(1.15), () => b.loft([sq(1, 2.7, 2.7), sq(-9, 2.2, 2.2), sq(-10, 2.9, 2)], { flat: true }));
    // The left arm ends at a break.
    b.at([-12.4, 24.5, 0], turnZ(-0.2), () => b.loft([sq(2.6, 3, 3.2), sq(0, 4, 3.9), sq(-5, 3.1, 3), [...sq(-6.4, 2.8, 2.8)].map((p, i) => [p[0], p[1] + (i % 3) * 0.9, p[2]] as V3)], { flat: true }));
    b.at([0, 32, 0.4], turnY(-0.35), () => {
      b.loft([sq(-1, 2.7, 3), sq(2, 3.6, 4.2), sq(6.4, 3.7, 4.4), sq(9.6, 2.7, 3.4), sq(10.6, 1, 1.4)], { flat: true });
      // Where the face was: a clean chiselled plane.
      b.use(SKIN.darkStone).box([0, 4.4, 4.3], 5.2, 6.6, 0.5, 0.3);
      b.use(SKIN.oldGold);
      for (let i = 0; i < 11; i++) { const a = lerp(-1.4, 1.4, i / 10); b.box([Math.sin(a) * 6.6, 5 + Math.cos(a) * 6.6, -0.6], 0.5, i === 3 || i === 8 ? 1.4 : 3.2, 0.5, 0.12, turnZ(-a)); }
    });
  });
/** Karn: the Throne's black fortress on the northern horizon, ~600 m across, 260 m high. */
export const fortress = () =>
  build((b) => {
    const r = rand(12);
    const tower = (x: number, z: number, w: number, h: number) => {
      b.use(SKIN.black).loft([[-30, 1.25], [h * 0.5, 1], [h * 0.86, 0.86], [h * 0.87, 1], [h, 0.92]].map(([y, k]) => [[x + w * k, y, z + w * k * 0.8], [x - w * k, y, z + w * k * 0.8], [x - w * k, y, z - w * k * 0.8], [x + w * k, y, z - w * k * 0.8]] as V3[]), { flat: true });
      b.use({ ...SKIN.ember, glow: 2.2 });
      for (let i = 0; i < 4; i++) b.box([x + (r() - 0.5) * w, h * (0.25 + r() * 0.55), z + w * 0.82], w * 0.05, h * 0.03, 1.4, 0.2);
    };
    b.use(SKIN.black).loft([[-40, 300], [40, 270], [44, 262]].map(([y, w]) => [[w, y, w * 0.6], [-w, y, w * 0.6], [-w, y, -w * 0.6], [w, y, -w * 0.6]] as V3[]), { flat: true });
    tower(0, 0, 58, 260);
    tower(-92, 30, 36, 176);
    tower(104, 20, 40, 150);
    tower(-190, 60, 30, 104);
    tower(204, 70, 32, 118);
    tower(48, 80, 24, 128);
    tower(-40, 96, 22, 92);
    for (let i = 0; i < 9; i++) tower(-250 + i * 62, 152, 11, 60 + r() * 26);
    b.use(SKIN.gold);
    b.at([0, 300, 0], null, () => b.loft(Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return [[c * 30, s * 30, -2], [c * 35, s * 35, 0], [c * 30, s * 30, 2]] as V3[]; }), { flat: true }));
    for (let i = 0; i < 12; i++) b.at([0, 300, 0], turnZ(i * 0.5236), () => b.box([0, 47, 0], 3, 16, 3, 0.8));
    b.use(SKIN.black).box([0, 268, 0], 14, 30, 14, 2);
  });
/** Sael Ombra: terraces of sandstone under the Throne's black spire. Faces +z (its gate). */
export const city = () =>
  build((b) => {
    const r = rand(404);
    const block = (x: number, z: number, y: number, w: number, h: number, d: number, s: Skin) => b.use(s).loft([[[x + w / 2, y - 14, z + d / 2], [x - w / 2, y - 14, z + d / 2], [x - w / 2, y - 14, z - d / 2], [x + w / 2, y - 14, z - d / 2]], [[x + w * 0.46, y + h, z + d * 0.46], [x - w * 0.46, y + h, z + d * 0.46], [x - w * 0.46, y + h, z - d * 0.46], [x + w * 0.46, y + h, z - d * 0.46]]], { flat: true, caps: [false, true] });
    // Walls with a tall gate.
    for (let i = 0; i < 26; i++) {
      const a0 = 0.32 + (i / 26) * (Math.PI * 2 - 0.64),
        a1 = 0.32 + ((i + 1) / 26) * (Math.PI * 2 - 0.64),
        R = 430;
      const p = (a: number): V3 => [Math.sin(a) * R, 0, Math.cos(a) * R * 0.9];
      const u = p(a0),
        v = p(a1),
        m = mul(add(u, v), 0.5),
        l = len(sub(v, u));
      b.use(SKIN.sandstone).at([m[0], 0, m[2]], turnY(-Math.atan2(v[2] - u[2], v[0] - u[0])), () => { b.box([0, 6, 0], l + 2, 50, 12, 1.5); b.use(SKIN.darkStone).box([0, 32, 0], l + 3, 4, 15, 0.8); });
      b.use(SKIN.sandstone).at([u[0], 0, u[2]], null, () => b.lathe([[-20, 15], [42, 12.5], [43, 15], [51, 14.5]], 12, true));
    }
    for (const sx of [-1, 1]) { b.use(SKIN.sandstone).box([sx * 62, 44, 392], 54, 130, 44, 3); b.use(SKIN.darkStone).box([sx * 62, 112, 392], 60, 8, 50, 1.5); b.use(SKIN.oldGold).box([sx * 62, 70, 415], 26, 60, 2, 0.6); }
    b.use(SKIN.sandstone).box([0, 98, 392], 80, 18, 36, 2);
    // Houses climbing the terraces.
    for (let i = 0; i < 620; i++) {
      const a = r() * Math.PI * 2,
        R = 60 + 345 * Math.sqrt(r()),
        x = Math.sin(a) * R,
        z = Math.cos(a) * R * 0.9;
      if (Math.abs(x) < 16 && z > 60) continue;
      const y = Math.max(0, Math.floor((168 - R * 0.42) / 13) * 13),
        w = 11 + r() * 17,
        h = 8 + r() * 24 * (R < 200 ? 1.5 : 1);
      block(x, z, y, w, h, 11 + r() * 15, r() < 0.2 ? tint(SKIN.sandstone, 0.8) : tint(SKIN.sandstone, 0.92 + r() * 0.16));
      if (r() < 0.13) b.use(r() < 0.4 ? SKIN.oldGold : SKIN.sandstone).at([x, y + h, z], null, () => b.lathe([[0, w * 0.36], [w * 0.2, w * 0.33], [w * 0.36, w * 0.16], [w * 0.44, 0.3]], 10));
      if (r() < 0.45) b.use({ ...SKIN.lamp, glow: 1.6 }).box([x + (r() - 0.5) * w * 0.5, y + h * 0.4, z + 13], 1.5, 2.3, 1, 0.2);
      if (r() < 0.12) b.use(r() < 0.6 ? SKIN.crimson : { ...SKIN.sea, glow: 0, kind: KIND.cloth, rough: 0.9 }).box([x, y + h + 2, z + 6], 9, 0.5, 8, 0.1);
    }
    // Slim towers, some with gold caps, some broken.
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2,
        R = 120 + 260 * r(),
        y = Math.max(0, 168 - R * 0.42),
        h = 46 + r() * 62,
        w = 4.5 + r() * 3.5;
      b.use(tint(SKIN.sandstone, 0.86 + r() * 0.2)).at([Math.sin(a) * R, y - 16, Math.cos(a) * R * 0.9], null, () => b.lathe([[0, w * 1.25], [h * 0.6, w], [h * 0.61, w * 1.4], [h * 0.65, w * 1.4], [h * 0.66, w * 0.85], [h, w * 0.75], [h * 1.02, w * 0.2]], 10));
      if (r() < 0.5) b.use(SKIN.oldGold).at([Math.sin(a) * R, y - 16 + h, Math.cos(a) * R * 0.9], null, () => b.lathe([[0, w * 0.95], [w * 0.8, w * 0.9], [w * 1.7, w * 0.4], [w * 2.6, 0.2]], 10));
    }
    // The Throne's spire, driven through the old palace.
    b.use(SKIN.sandstone).lathe([[-10, 130], [130, 92], [138, 76], [162, 70]], 14, true);
    b.use(SKIN.black).loft([[120, 34], [250, 24], [256, 30], [370, 13], [376, 17], [470, 4]].map(([y, w]) => [[w, y, w], [-w, y, w], [-w, y, -w], [w, y, -w]] as V3[]), { flat: true });
    b.use({ ...SKIN.ember, glow: 2.6 });
    for (const y of [220, 276, 316, 350]) b.box([0, y, 24 - (y - 70) * 0.03], 5, 9, 14, 0.5);
    b.use(SKIN.gold).at([0, 422, 0], null, () => b.loft(Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return [[c * 26, s * 26, -2], [c * 30, s * 30, 0], [c * 26, s * 26, 2]] as V3[]; }), { flat: true }));
  });

// ——— ships ———
/** A Throne warship: a slab of black and ivory hung in the air. ~300 m, nose toward -z. */
export const warship = () =>
  build((b) => {
    const sec = (z: number, w: number, h: number, dy = 0): V3[] => [[w, dy, z], [w * 0.62, dy + h, z], [-w * 0.62, dy + h, z], [-w, dy, z], [-w * 0.45, dy - h * 0.8, z], [w * 0.45, dy - h * 0.8, z]];
    b.use(SKIN.darkHull).loft([sec(-150, 3, 3, 4), sec(-110, 17, 9, 2), sec(-20, 34, 17), sec(70, 38, 20), sec(120, 30, 16, 2), sec(138, 22, 11, 3)], { flat: true });
    b.use(SKIN.ivory).loft([sec(-112, 10, 13, 5), sec(-20, 20, 25, 3), sec(62, 23, 28, 3), sec(70, 16, 24, 3)].map((r) => r.map((p) => [p[0], Math.max(p[1], 3), p[2]] as V3)), { flat: true });
    b.use(SKIN.black).box([0, 36, 44], 16, 26, 30, 3).box([0, 52, 48], 9, 12, 14, 2);
    b.use(SKIN.gold);
    b.at([0, 64, 48], null, () => b.loft(Array.from({ length: 21 }, (_, i) => { const a = (i / 20) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return [[c * 8, s * 8, -0.6], [c * 9.6, s * 9.6, 0], [c * 8, s * 8, 0.6]] as V3[]; }), { flat: true }));
    for (const sx of [-1, 1]) {
      b.use(SKIN.darkHull).loft([[[sx * 30, 2, -10], [sx * 30, -4, -10], [sx * 32, -4, 90], [sx * 32, 2, 90]], [[sx * 78, -8, 40], [sx * 78, -11, 40], [sx * 82, -11, 100], [sx * 82, -8, 100]]], { flat: true });
      b.use(SKIN.iron).at([sx * 80, -9, 74], turnX(Math.PI / 2), () => b.lathe([[-34, 6], [-20, 8], [26, 7.4], [34, 5]], 12, true));
      b.use({ ...SKIN.ember, glow: 5 }).at([sx * 80, -9, 108.5], turnX(Math.PI / 2), () => b.lathe([[0, 4.6], [0.6, 4.2]], 12, true));
      b.use({ ...SKIN.lamp, glow: 2 });
      for (let i = 0; i < 9; i++) b.box([sx * (30 + i * 0.6), 7 - i * 0.1, -40 + i * 13], 1, 1.1, 4, 0.2);
    }
    b.use({ ...SKIN.ember, glow: 5 }).box([0, 4, 138.5], 26, 8, 1.4, 0.3);
    b.use(SKIN.iron);
    for (let i = 0; i < 6; i++) b.box([(i % 2 ? 1 : -1) * 9, -17, -70 + i * 26], 4, 7, 13, 1);
  });
/** A lander / gunship: compact, four-legged. ~14 m, nose toward -z. */
export const lander = () =>
  build((b) => {
    const sec = (z: number, w: number, h: number, dy = 0): V3[] => [[w, dy, z], [w * 0.7, dy + h, z], [-w * 0.7, dy + h, z], [-w, dy, z], [-w * 0.6, dy - h * 0.7, z], [w * 0.6, dy - h * 0.7, z]];
    b.use(SKIN.ivory).loft([sec(-7, 0.6, 0.5, 2.4), sec(-5, 1.7, 1.2, 2.6), sec(-1, 2.5, 1.7, 2.8), sec(4, 2.4, 1.7, 2.8), sec(6.4, 1.6, 1.2, 3)], { flat: true });
    b.use(SKIN.glass).loft([sec(-6.1, 0.92, 0.75, 2.75), sec(-4.6, 1.42, 1.05, 2.95), sec(-3.2, 1.55, 1.3, 3)].map((r) => r.map((p) => [p[0] * 0.97, Math.max(p[1], 2.95), p[2]] as V3)), { flat: true });
    b.use(SKIN.crimson).box([0, 4.55, 1], 0.7, 0.05, 6, 0.01);
    for (const sx of [-1, 1]) {
      b.use(SKIN.darkHull).loft([[[sx * 2.2, 3.4, -1], [sx * 2.2, 2.9, -1], [sx * 2.2, 2.9, 4], [sx * 2.2, 3.4, 4]], [[sx * 5.6, 4.2, 1.4], [sx * 5.6, 3.9, 1.4], [sx * 5.6, 3.9, 4.2], [sx * 5.6, 4.2, 4.2]]], { flat: true });
      b.use(SKIN.iron).at([sx * 5.7, 4, 2.6], turnX(Math.PI / 2), () => b.lathe([[-2.4, 0.6], [-1.6, 0.95], [1.6, 0.9], [2.4, 0.6]], 14));
      b.use({ ...SKIN.ember, glow: 5 }).at([sx * 5.7, 4, 5.02], turnX(Math.PI / 2), () => b.lathe([[0, 0.5], [0.05, 0.46]], 14));
      b.use(SKIN.iron);
      for (const z of [-3, 3.6]) b.at([sx * 1.9, 1.6, z], turnZ(sx * 0.35), () => b.box([0, -0.7, 0], 0.22, 2, 0.3, 0.05).box([0, -1.72, 0], 0.8, 0.16, 0.9, 0.05));
      b.use(SKIN.darkHull).at([sx * 1.4, 1.7, -4], turnX(Math.PI / 2), () => b.lathe([[-1.8, 0.1], [1, 0.14]], 8));
    }
    b.use({ ...SKIN.lamp, glow: 3 }).box([0, 1.72, -3], 0.8, 0.06, 0.3, 0.02);
    b.use(SKIN.darkHull).box([0, 1.1, 5.7], 2, 0.12, 3, 0.03, turnX(0.42));
  });
/** The Pale Heron before it broke: a long-necked courier. ~70 m, nose toward -z. */
export const heron = () =>
  build((b) => {
    const sec = (z: number, w: number, h: number, dy = 0): V3[] => Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return [Math.cos(a) * w, dy + Math.sin(a) * h, z]; });
    b.use(SKIN.ivory).loft([sec(-38, 0.4, 0.4), sec(-30, 1.6, 1.4), sec(-14, 2, 2), sec(0, 4.6, 3.6), sec(16, 4.8, 3.8), sec(26, 3, 2.6), sec(30, 2, 1.8)]);
    for (const sx of [-1, 1]) {
      b.use(SKIN.hull).loft([[[sx * 4, 0.5, -4], [sx * 4, -0.5, -4], [sx * 4, -0.5, 16], [sx * 4, 0.5, 16]], [[sx * 30, 5, 18], [sx * 30, 4.7, 18], [sx * 30, 4.7, 25], [sx * 30, 5, 25]]], { flat: true });
      b.use(SKIN.iron).at([sx * 8, -1, 18], turnX(Math.PI / 2), () => b.lathe([[-8, 1.6], [6, 2], [8, 1.4]], 14));
      b.use({ ...SKIN.ember, glow: 7 }).at([sx * 8, -1, 26.1], turnX(Math.PI / 2), () => b.lathe([[0, 1.2], [0.1, 1.1]], 14));
    }
    b.use(SKIN.oldGold).loft([sec(-2, 4.5, 3.6), sec(-1.4, 4.75, 3.72)], { caps: false });
  });

// ——— the road ———
/** Drift Sled. Origin at the rider's seat height, nose toward -z. */
export const sled = () =>
  build((b) => {
    const sec = (z: number, w: number, h: number, y: number): V3[] => [[w, y, z], [w * 0.6, y + h, z], [-w * 0.6, y + h, z], [-w, y, z], [-w * 0.5, y - h * 0.8, z], [w * 0.5, y - h * 0.8, z]];
    b.use(SKIN.hull).loft([sec(-3.1, 0.12, 0.08, -0.42), sec(-2.4, 0.3, 0.2, -0.46), sec(-1.1, 0.46, 0.3, -0.5), sec(0.4, 0.4, 0.26, -0.52), sec(1.7, 0.34, 0.3, -0.4), sec(2.1, 0.2, 0.2, -0.36)], { flat: true });
    b.use(SKIN.leather).box([0, -0.2, 0.55], 0.36, 0.13, 1, 0.06);
    b.use(SKIN.oldGold).box([0, -0.27, -2], 0.05, 0.05, 1.6, 0.01, turnX(-0.06));
    for (const sx of [-1, 1]) {
      // Runners on long struts, with a hot leading edge.
      b.use(SKIN.iron).loft([[[sx * 1.02, -0.86, -2.7], [sx * 1.2, -0.86, -2.7], [sx * 1.11, -0.78, -2.7]], [[sx * 0.95, -0.98, -1.6], [sx * 1.27, -0.98, -1.6], [sx * 1.11, -0.86, -1.6]], [[sx * 0.97, -0.98, 1.6], [sx * 1.25, -0.98, 1.6], [sx * 1.11, -0.84, 1.6]], [[sx * 1.06, -0.88, 2.3], [sx * 1.16, -0.88, 2.3], [sx * 1.11, -0.8, 2.3]]], { flat: true });
      b.use({ ...SKIN.ember, glow: 1.8 }).box([sx * 1.11, -0.995, 0], 0.1, 0.02, 3, 0.004);
      b.use(SKIN.darkHull);
      for (const z of [-1.2, 1]) b.at([sx * 0.72, -0.72, z], turnZ(sx * -0.45), () => b.box([0, 0, 0], 0.95, 0.07, 0.16, 0.02));
      b.use(SKIN.iron).at([sx * 0.36, -0.28, 1.7], turnX(Math.PI / 2), () => b.lathe([[-0.7, 0.1], [0.4, 0.16], [0.6, 0.12]], 12));
      b.use({ ...SKIN.ember, glow: 5 }).at([sx * 0.36, -0.28, 2.32], turnX(Math.PI / 2), () => b.lathe([[0, 0.1], [0.02, 0.09]], 12));
      b.use(SKIN.linen).box([sx * 0.44, -0.24, 1.05], 0.26, 0.3, 0.6, 0.08);
      b.use(SKIN.wrap).at([0, 0.02, -0.72], turnZ(sx * -0.18), () => b.box([sx * 0.34, 0, 0], 0.26, 0.04, 0.04, 0.012));
    }
    b.use(SKIN.iron).box([0, -0.16, -0.78], 0.06, 0.38, 0.06, 0.015, turnX(0.25)).box([0, 0.02, -0.72], 0.6, 0.035, 0.035, 0.01);
    b.use(SKIN.glass).loft([[[-0.26, -0.12, -1.3], [0.26, -0.12, -1.3], [0.24, -0.12, -1.28], [-0.24, -0.12, -1.28]], [[-0.2, 0.22, -1.02], [0.2, 0.22, -1.02], [0.19, 0.22, -1], [-0.19, 0.22, -1]]], { flat: true });
    b.use(SKIN.crimson).drape([[0.05, 0.02, 2.1], [0, 0.02, 2.1], [-0.05, 0.02, 2.1]], [[0.1, -0.3, 3.4], [0, -0.3, 3.5], [-0.1, -0.3, 3.4]], 8, 1);
  });
/** A pair of road beacons, 34 m apart. Bone 0; the flames are bone 1 so they can go out. */
export const lamps = () =>
  build((b) => {
    for (const sx of [-1, 1])
      b.at([sx * 17, 0, 0], null, () => {
        // Ship's masts, set deep: tall enough to show over a dune.
        b.use(SKIN.wood, 0).lathe([[-14, 0.42], [0, 0.36], [18.6, 0.15]], 9);
        b.use(SKIN.iron, 0).lathe([[0.4, 0.46], [0.5, 0.52], [1.1, 0.5], [1.2, 0.42]], 9, true).box([0, 18.3, 0.9], 0.16, 0.16, 3.4, 0.03).lathe([[16.9, 0.5], [17.05, 0.62], [17.25, 0.2]], 9, true).lathe([[15.3, 0.24], [15.42, 0.56], [15.55, 0.56]], 9, true);
        b.use(SKIN.lamp, 1).lathe([[15.55, 0.34], [16.05, 0.48], [16.6, 0.36], [16.9, 0.12]], 10);
        // A long banner, crimson on the outside of the road.
        b.use(SKIN.crimson, 0).drape([[0, 18.2, 0.5], [0, 18.2, 1.4], [0, 18.2, 2.5]], [[0, 9.6, 0.5], [0, 8.8, 1.4], [0, 9.8, 2.5]], 12, 1);
        b.use(SKIN.oldGold, 0).box([0, 18.02, 1.5], 0.07, 0.34, 2.04, 0.01);
        // Stones banked round the foot.
        b.use(SKIN.darkStone, 0);
        for (let i = 0; i < 6; i++) b.box([Math.cos(i * 1.05) * 0.95, 0.1 + (i % 2) * 0.14, Math.sin(i * 1.05) * 0.95], 0.8, 0.9, 0.7, 0.12, turnY(i * 1.3));
      });
  });
export const tent = () =>
  build((b) => {
    b.use(SKIN.umber).loft([[3.4, 0], [3.2, 0.9], [1.5, 2.6], [0.25, 3.6]].map(([w, y]) => Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2, k = w * (i % 2 ? 0.9 : 1); return [Math.cos(a) * k, y - 0.2, Math.sin(a) * k] as V3; })));
    b.use(SKIN.crimson).lathe([[0.95, 3.3], [1.1, 3.18]], 12, false, false);
    b.use(SKIN.wood).lathe([[3, 0.05], [4.4, 0.03]], 6);
    b.use(SKIN.linen).drape([[0, 4.35, 0], [0.02, 4.35, 0.3], [0, 4.35, 0.6]], [[0, 3.8, 0], [0.02, 3.7, 0.3], [0, 3.8, 0.6]], 5, 1);
    b.use(SKIN.wrap).box([0, 0.8, 3.25], 1.1, 1.7, 0.1, 0.02, turnX(-0.25));
  });
/** The well at Teshin: a stone ring, a shade on four posts, low houses round a court. */
export const well = () =>
  build((b) => {
    b.use(SKIN.sandstone).lathe([[-3, 3], [0.75, 2.6], [0.8, 2.1], [0.2, 1.9]], 20, true, false);
    b.use(SKIN.water).lathe([[0.36, 2.05], [0.37, 0.01]], 20, false, false);
    b.use(SKIN.wood);
    for (const [x, z] of [[-2.9, -2.9], [2.9, -2.9], [-2.9, 2.9], [2.9, 2.9]]) b.at([x, 0, z], null, () => b.lathe([[-2, 0.13], [4.2, 0.1]], 8));
    b.use(SKIN.crimson);
    const top = Array.from({ length: 9 }, (_, j) => Array.from({ length: 9 }, (_, i) => { const x = (i / 8) * 2 - 1, z = (j / 8) * 2 - 1; return [x * 3.6, 4.2 - 0.55 * (1 - x * x) * (1 - z * z) - (Math.abs(x) === 1 || Math.abs(z) === 1 ? 0.12 : 0), z * 3.6] as V3; }));
    b.cloth = (p) => 0.35 * (1 - (p[0] / 3.6) ** 2);
    b.loft(top, { open: true });
    b.cloth = null;
    const r = rand(8);
    for (let i = 0; i < 9; i++) {
      const a = 0.9 + i * 0.6,
        R = 17 + r() * 7;
      b.at([Math.sin(a) * R, 0, Math.cos(a) * R], turnY(a), () => {
        const w = 5 + r() * 3.5,
          h = 3 + r() * 2.2;
        b.use(tint(SKIN.sandstone, 0.95 + r() * 0.12)).box([0, h / 2 - 1.5, 0], w, h + 3, w * 0.85, 0.4);
        b.use(SKIN.darkStone).box([0, 1, -w * 0.43], 1.1, 2.1, 0.12, 0.04);
        b.use({ ...SKIN.lamp, glow: 1.5 }).box([w * 0.3, 1.9, -w * 0.43], 0.5, 0.6, 0.1, 0.03);
        if (i % 3 === 0) b.use(SKIN.sandstone).at([0, h, 0], null, () => b.lathe([[-0.1, w * 0.4], [w * 0.2, w * 0.36], [w * 0.38, w * 0.16], [w * 0.42, 0.05]], 14));
        if (i % 3 === 1) b.use(SKIN.linen).box([0, 2.6, -w * 0.43 - 1], w * 0.7, 0.06, 2, 0.01, turnX(-0.15));
      });
    }
    // Water jars.
    b.use(skin([0.55, 0.3, 0.18], 0.8, 0));
    for (let i = 0; i < 7; i++) b.at([3.6 + r() * 1.8, 0, -1 + i * 0.55], null, () => b.lathe([[0, 0.14], [0.2, 0.24], [0.42, 0.2], [0.55, 0.09], [0.6, 0.12]], 10));
  });
export const crates = () =>
  build((b) => {
    const r = rand(66);
    for (let i = 0; i < 9; i++) { const x = (i % 3) * 1.3 - 1.3, z = Math.floor(i / 3) * 1.2 - 1.2; if (r() < 0.25) continue; b.use(i % 2 ? SKIN.wood : SKIN.linen).box([x, 0.42, z], 1, 0.85, 0.95, 0.06, turnY((r() - 0.5) * 0.5)); if (r() < 0.4) b.use(SKIN.wood).box([x, 1.2, z], 0.8, 0.7, 0.8, 0.05, turnY(r())); }
  });
/** Anchor hook, plate and rope at the rider's hands. */
export const anchor = () =>
  build((b) => {
    b.use(SKIN.iron).tube([[0, 0.55, 0], [0, 0.1, 0], [0.02, -0.12, -0.06], [0.05, -0.16, -0.2], [0.05, -0.04, -0.3]], (k) => 0.034 * (1 - k * 0.55), 8);
    b.use(SKIN.oldGold).lathe([[0.46, 0.05], [0.5, 0.065], [0.56, 0.05]], 10);
    b.use(SKIN.crimson).tube([[0, 0.55, 0], [0.05, 0.62, 0.25], [0.02, 0.5, 0.6], [0, 0.42, 1]], 0.018, 6);
  });
/** A tuft of dry scrub that leans and shivers in the wind. */
export const scrub = () =>
  build((b) => {
    const r = rand(21);
    b.use(skin([0.5, 0.36, 0.2], 0.95, 0));
    b.cloth = (p) => clamp(p[1] * 1.6, 0, 0.7);
    for (let i = 0; i < 26; i++) {
      const a = r() * 6.28,
        l = 0.22 + r() * 0.3,
        o = 0.12 + r() * 0.2,
        w = 0.006 + r() * 0.005;
      const p: V3 = [Math.cos(a) * 0.05, -0.05, Math.sin(a) * 0.05],
        q: V3 = [Math.cos(a) * (0.05 + o * 0.5), l * 0.7, Math.sin(a) * (0.05 + o * 0.5)],
        t: V3 = [Math.cos(a) * (0.05 + o), l, Math.sin(a) * (0.05 + o)],
        s: V3 = [-Math.sin(a) * w, 0, Math.cos(a) * w];
      b.quad(sub(p, s), add(p, s), add(q, s), sub(q, s), [Math.cos(a) * 0.4, 0.9, Math.sin(a) * 0.4]);
      b.tri(sub(q, s), add(q, s), t, [Math.cos(a) * 0.4, 0.9, Math.sin(a) * 0.4], [0, 1, 0], [0, 1, 0]);
    }
  });
/** Ripped hull shapes for far-off wrecks. */
export const carcass = () =>
  build((b) => {
    b.use(SKIN.darkHull);
    for (let i = 0; i < 9; i++) {
      const z = -60 + i * 14,
        R = 22 * Math.sin(((i + 1.5) / 11) * Math.PI);
      b.at([0, 0, z], turnZ(0.25), () => b.tube(Array.from({ length: 9 }, (_, j) => { const a = lerp(-1.75, i % 3 === 1 ? 0.4 : 1.5, j / 8); return [Math.sin(a) * R, Math.cos(a) * R, 0] as V3; }), 1.1, 5, true, true));
    }
    b.use(SKIN.hull).at([0, 0, 0], turnZ(0.25), () => b.tube(Array.from({ length: 9 }, (_, i) => [0, 22 * Math.sin(((i + 1.5) / 11) * Math.PI), -60 + i * 14] as V3), 1.8, 5, true, true));
  });
export const GRIP: Q4 = bladeFrom([0, 1, 0], [0, 0, -1]);
export { WRECK };

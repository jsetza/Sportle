// Sportle Slice geometry, without the DOM (unit-tested): each object kind is a low-poly convex
// body (plus small decorations), cut for real along the blade's plane. Clipping a convex
// polyhedron by a plane gives two convex pieces, each closed by a cap polygon that shows the
// object's interior colour. A capped particle pool keeps juice, sparks and shards bounded.
import { KINDS, type KindId } from "../shared/slice.ts";

export type V3 = [number, number, number];
export type Face = { pts: V3[]; color: V3; emit: number; cap?: boolean };
/** A convex polyhedron (faces wound any way: normals are taken from the centre when drawn). */
export type Poly = { faces: Face[] };
/** A small part that isn't cut (leaf, stem, spike): it rides on whichever piece it sits over. */
export type Deco = { at: V3; size: V3; color: V3; emit: number; shape: "leaf" | "dot" | "spike" | "eye" };
export type Shape = { body: Poly; deco: Deco[]; flesh: V3; core: V3; coreR: number };

export const hex = (c: string): V3 => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as V3;
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const shade = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];
const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/**
 * A surface of revolution about y: `profile` gives (radius, height) from the bottom pole to the
 * top pole. Quads between rings of a surface of revolution are flat, so every face is planar and
 * the body is convex as long as the profile is (radius never dips inward).
 */
function lathe(profile: [number, number][], segs: number, color: (ring: number, seg: number) => V3, emit = 0): Poly {
  const faces: Face[] = [];
  const ring = (i: number, j: number): V3 => {
    const [r, y] = profile[i],
      a = (j / segs) * Math.PI * 2;
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  };
  for (let i = 0; i < profile.length - 1; i++)
    for (let j = 0; j < segs; j++) {
      const a = ring(i, j),
        b = ring(i, j + 1),
        c = ring(i + 1, j + 1),
        d = ring(i + 1, j);
      const pts = profile[i][0] < 1e-6 ? [a, c, d] : profile[i + 1][0] < 1e-6 ? [a, b, c] : [a, b, c, d];
      faces.push({ pts, color: color(i, j), emit });
    }
  return { faces };
}
/** Profile of an ellipsoid-like body: `rings` bands, radius r, height h, `top`/`bottom` pinch. */
function round(r: number, h: number, rings: number, pinchTop = 1, pinchBottom = 1): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= rings; i++) {
    const a = (i / rings) * Math.PI; // 0 bottom pole → π top pole
    const y = -Math.cos(a) * h;
    const k = y > 0 ? pinchTop : pinchBottom;
    // Pinching narrows one half smoothly (still convex for k in 0.5..1).
    const w = Math.sin(a) * r * (1 - (1 - k) * Math.max(0, Math.abs(y) / h) ** 1.5);
    out.push([i === 0 || i === rings ? 0 : w, y]);
  }
  return out;
}
const cache = new Map<KindId, Shape>();
/** The body and decorations of one kind, built once (radius from the rules table). */
export function shapeFor(kind: KindId): Shape {
  const hit = cache.get(kind);
  if (hit) return hit;
  const k = KINDS[kind];
  const skin = hex(k.skin),
    flesh = hex(k.flesh),
    core = hex(k.core);
  const r = k.r;
  let body: Poly;
  const deco: Deco[] = [];
  const leaf = hex("#3ccf6a");
  switch (kind) {
    case "sunberry":
      body = lathe(round(r, r * 0.92, 6), 10, (i, j) => shade(skin, 0.9 + 0.1 * ((i + j) % 2)));
      deco.push({ at: [0, r * 0.95, 0], size: [0.22, 0.05, 0.12], color: leaf, emit: 0, shape: "leaf" }, { at: [0, r * 0.9, 0], size: [0.03, 0.12, 0.03], color: hex("#6b4a2a"), emit: 0, shape: "spike" });
      break;
    case "moonmelon":
      // Pale stripes on deep blue, like a night melon.
      body = lathe(round(r, r * 0.82, 7), 14, (_i, j) => (j % 2 ? mix(skin, hex("#9fc4ff"), 0.45) : skin));
      break;
    case "prism":
      // Faceted: few segments, alternating facet tints.
      body = lathe(round(r, r, 4, 0.85), 6, (i, j) => mix(skin, hex("#ffd36e"), ((i * 3 + j) % 3) * 0.22));
      deco.push({ at: [0, r * 0.96, 0], size: [0.18, 0.04, 0.1], color: leaf, emit: 0, shape: "leaf" });
      break;
    case "starpod":
      body = lathe(round(r, r * 0.95, 5), 5, (i, j) => shade(skin, 0.85 + 0.15 * ((i + j) % 2)));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.3;
        deco.push({ at: [Math.cos(a) * r * 0.86, 0.1, Math.sin(a) * r * 0.86], size: [0.08, 0.08, 0.08], color: hex("#fff3a0"), emit: 2.2, shape: "dot" });
      }
      break;
    case "cloudpear":
      body = lathe(round(r, r * 1.05, 7, 0.62), 10, (i) => mix(skin, hex("#bfe3ff"), i / 14));
      deco.push({ at: [0, r * 1.05, 0], size: [0.03, 0.16, 0.03], color: hex("#8a7a6a"), emit: 0, shape: "spike" });
      break;
    case "volt":
      // Lemon shape with glowing seams.
      body = lathe(round(r, r * 1.2, 6, 0.6, 0.6), 8, (_i, j) => (j % 4 === 0 ? hex("#f4ff9a") : skin), 0.25);
      break;
    case "bloom":
      // A crystal bipyramid that opens like a flower when cut.
      body = lathe(
        [
          [0, -r * 1.15],
          [r * 0.95, -r * 0.1],
          [r * 0.95, r * 0.15],
          [0, r * 1.2],
        ],
        6,
        (i, j) => mix(skin, hex("#bffcff"), ((i + j) % 2) * 0.5),
        0.6,
      );
      break;
    case "golden":
      body = lathe(round(r, r, 6), 12, (i, j) => shade(skin, 0.92 + 0.08 * ((i + j) % 2)), 0.9);
      break;
    case "spiral":
      body = lathe(round(r * 0.92, r * 1.08, 6, 0.8), 12, (i, j) => ((i + j) % 4 < 2 ? skin : mix(skin, hex("#ff9ad8"), 0.6)));
      deco.push({ at: [0, r * 1.06, 0], size: [0.2, 0.04, 0.1], color: leaf, emit: 0, shape: "leaf" });
      break;
    case "twinseed":
      // A capsule with a glowing seam where it splits.
      body = lathe(
        [
          [0, -r * 1.1],
          [r * 0.55, -r * 0.95],
          [r * 0.8, -r * 0.5],
          [r * 0.82, 0],
          [r * 0.8, r * 0.5],
          [r * 0.55, r * 0.95],
          [0, r * 1.1],
        ],
        10,
        (i) => (i === 2 || i === 3 ? mix(skin, hex("#d9ffe9"), 0.5) : skin),
      );
      break;
    case "starbit":
      body = lathe(
        [
          [0, -r],
          [r * 0.7, 0],
          [0, r],
        ],
        4,
        () => skin,
        2.4,
      );
      break;
    case "twinlet":
      body = lathe(round(r, r, 5), 8, () => skin);
      break;
    case "reactor":
      // Hazard: a stubby hexagonal cell, red with yellow warning bands.
      body = lathe(
        [
          [0, -r],
          [r * 0.8, -r],
          [r * 0.8, -r * 0.4],
          [r * 0.8, r * 0.4],
          [r * 0.8, r],
          [0, r],
        ],
        6,
        (i, j) => (i === 2 ? (j % 2 ? hex("#ffd400") : hex("#1b1b1b")) : skin),
        0.35,
      );
      deco.push({ at: [0, r * 1.05, 0], size: [0.14, 0.14, 0.14], color: hex("#ffea00"), emit: 3, shape: "dot" });
      break;
    case "corrupt":
      body = lathe(
        [
          [0, -r * 1.2],
          [r * 0.85, 0],
          [0, r * 1.2],
        ],
        4,
        (_i, j) => (j % 2 ? skin : hex("#4a1650")),
        0.2,
      );
      break;
    case "sphere":
      body = lathe(round(r, r, 6), 10, (i, j) => ((i + j) % 3 ? skin : hex("#9fe6ff")), 1.1);
      break;
    case "parasite":
      body = lathe(round(r, r * 0.8, 5, 0.85), 9, (i) => (i % 2 ? skin : mix(skin, hex("#c08cff"), 0.4)), 0.3);
      deco.push(
        { at: [-r * 0.32, r * 0.3, r * 0.78], size: [0.11, 0.11, 0.05], color: hex("#f6ffd0"), emit: 1.5, shape: "eye" },
        { at: [r * 0.32, r * 0.3, r * 0.78], size: [0.11, 0.11, 0.05], color: hex("#f6ffd0"), emit: 1.5, shape: "eye" },
      );
      break;
  }
  const s: Shape = { body: body!, deco, flesh, core, coreR: k.coreR };
  cache.set(kind, s);
  return s;
}

/** Centre of a polyhedron's vertices (good enough as the centre of a convex piece). */
export function centroid(p: Poly): V3 {
  let c: V3 = [0, 0, 0],
    n = 0;
  for (const f of p.faces)
    for (const v of f.pts) {
      c = add(c, v);
      n++;
    }
  return n ? mul(c, 1 / n) : c;
}
/**
 * Cut a convex polyhedron by the plane n·x = d. Returns the piece on the + side and the piece on
 * the − side (null if the plane misses), each closed with a cap face in the interior colour.
 */
export function clip(p: Poly, n: V3, d: number, capColor: V3, capEmit = 0): [Poly | null, Poly | null] {
  const front: Face[] = [],
    back: Face[] = [];
  const cut: V3[] = [];
  const eps = 1e-7;
  for (const f of p.faces) {
    const F: V3[] = [],
      B: V3[] = [];
    const pts = f.pts;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i],
        b = pts[(i + 1) % pts.length];
      const da = dot(n, a) - d,
        db = dot(n, b) - d;
      if (da >= -eps) F.push(a);
      if (da <= eps) B.push(a);
      if (Math.abs(da) <= eps) cut.push(a);
      if ((da > eps && db < -eps) || (da < -eps && db > eps)) {
        const t = da / (da - db);
        const x = add(a, mul(sub(b, a), t));
        F.push(x);
        B.push(x);
        cut.push(x);
      }
    }
    if (F.length >= 3) front.push({ ...f, pts: F });
    if (B.length >= 3) back.push({ ...f, pts: B });
  }
  if (!front.length || !back.length) return [front.length ? p : null, back.length ? p : null];
  // Cap: the cut points, deduplicated and ordered round their centre in the plane.
  const uniq: V3[] = [];
  for (const q of cut) if (!uniq.some((u) => Math.hypot(u[0] - q[0], u[1] - q[1], u[2] - q[2]) < 1e-5)) uniq.push(q);
  if (uniq.length >= 3) {
    const c = mul(uniq.reduce(add, [0, 0, 0] as V3), 1 / uniq.length);
    const u = unit(Math.abs(n[0]) < 0.9 ? cross(n, [1, 0, 0]) : cross(n, [0, 1, 0])),
      v = cross(n, u);
    uniq.sort((a, b) => Math.atan2(dot(sub(a, c), v), dot(sub(a, c), u)) - Math.atan2(dot(sub(b, c), v), dot(sub(b, c), u)));
    front.push({ pts: uniq, color: capColor, emit: capEmit, cap: true });
    back.push({ pts: [...uniq].reverse(), color: capColor, emit: capEmit, cap: true });
  }
  return [{ faces: front }, { faces: back }];
}
/** Signed volume (for tests: a cut keeps the total volume). */
export function volume(p: Poly) {
  const c = centroid(p);
  let v = 0;
  for (const f of p.faces)
    for (let i = 1; i < f.pts.length - 1; i++) {
      const a = sub(f.pts[0], c),
        b = sub(f.pts[i], c),
        e = sub(f.pts[i + 1], c);
      v += Math.abs(dot(a, cross(b, e))) / 6;
    }
  return v;
}
/** Translate a polyhedron (used to put a piece's centre at its origin). */
export function moved(p: Poly, by: V3): Poly {
  return { faces: p.faces.map((f) => ({ ...f, pts: f.pts.map((q) => add(q, by)) })) };
}

// ——————————————————————————— rotations ———————————————————————————
/** 3×3 rotation, row-major. */
export type M3 = number[];
export const ident = (): M3 => [1, 0, 0, 0, 1, 0, 0, 0, 1];
export function axisAngle(ax: V3, a: number): M3 {
  const [x, y, z] = unit(ax),
    c = Math.cos(a),
    s = Math.sin(a),
    t = 1 - c;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
}
export function mm(a: M3, b: M3): M3 {
  const o = new Array(9).fill(0);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) o[r * 3 + c] += a[r * 3 + k] * b[k * 3 + c];
  return o;
}
export const mv = (m: M3, v: V3): V3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
export const mtv = (m: M3, v: V3): V3 => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
/** How a flying object of this kind is turned at time t (spin about a seeded tilted axis). */
export function spinAt(kind: KindId, rot: number, t: number): M3 {
  const k = KINDS[kind];
  const axis: V3 = [Math.sin(rot) * 0.6, 1, Math.cos(rot) * 0.6];
  return mm(axisAngle([1, 0, 0], 0.35 * Math.sin(rot * 3)), axisAngle(axis, rot + k.spin * t));
}

/** A piece of a cut object, flying on its own. */
export type Piece = { poly: Poly; deco: Deco[]; pos: V3; vel: V3; rot: M3; axis: V3; spin: number; age: number; scale: number };
/**
 * Slice one object along the blade: plane through the cut line, perpendicular to the screen.
 * Returns the two halves (with momentum away from the blade, spin, and the object's velocity).
 */
export function halves(kind: KindId, at: V3, vel: V3, rot: M3, cutPoint: [number, number], dir: [number, number], strength = 1): Piece[] {
  const s = shapeFor(kind);
  // World plane: contains the blade direction and the view axis (z).
  const nW: V3 = unit([-dir[1], dir[0], 0]);
  const off = nW[0] * (cutPoint[0] - at[0]) + nW[1] * (cutPoint[1] - at[1]);
  // Into the object's own frame.
  const nL = mtv(rot, nW);
  const r = KINDS[kind].r;
  const d = Math.max(-r * 0.6, Math.min(r * 0.6, off));
  const [a, b] = clip(s.body, nL, d, s.flesh, KINDS[kind].hazard ? 1.5 : 0.15);
  const out: Piece[] = [];
  for (const [poly, side] of [
    [a, 1],
    [b, -1],
  ] as [Poly | null, number][]) {
    if (!poly) continue;
    const c = centroid(poly);
    const local = moved(poly, mul(c, -1));
    const deco = s.deco.filter((q) => (dot(nL, q.at) - d) * side >= 0).map((q) => ({ ...q, at: sub(q.at, c) }));
    const sep = 1.6 + strength * 1.6;
    const blade: V3 = [dir[0], dir[1], 0];
    out.push({
      poly: local,
      deco,
      pos: add(at, mv(rot, c)),
      vel: add(add(vel, mul(nW, side * sep)), mul(blade, 1.2 + strength)),
      rot: rot.slice(),
      axis: unit(add(cross(nW, [0, 0, 1]), [0, 0, side * 0.4])),
      spin: side * (3 + strength * 5),
      age: 0,
      scale: 1,
    });
  }
  return out;
}

// ——————————————————————————— particles ———————————————————————————
/**
 * Fixed-size particle pool (structure of arrays). When it's full the oldest particle is
 * reused, so a huge burst never grows memory or the per-frame cost past `cap`.
 */
export class Particles {
  cap: number;
  n = 0;
  next = 0;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  vz: Float32Array;
  life: Float32Array;
  max: Float32Array;
  size: Float32Array;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  /** 0 droplet (falls), 1 spark (fast fade), 2 glitter (floats), 3 bubble (rises), 4 pixel */
  kind: Uint8Array;
  constructor(cap = 1500) {
    this.cap = cap;
    const f = () => new Float32Array(cap);
    this.x = f();
    this.y = f();
    this.z = f();
    this.vx = f();
    this.vy = f();
    this.vz = f();
    this.life = f();
    this.max = f();
    this.size = f();
    this.r = f();
    this.g = f();
    this.b = f();
    this.kind = new Uint8Array(cap);
  }
  /** Lower the live limit (quality); never above the pool size. */
  limit = Infinity;
  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, col: V3, kind = 0) {
    const cap = Math.min(this.cap, this.limit);
    let i: number;
    if (this.n < cap) i = this.n++;
    else {
      i = this.next;
      this.next = (this.next + 1) % cap;
    }
    this.x[i] = x;
    this.y[i] = y;
    this.z[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.life[i] = life;
    this.max[i] = life;
    this.size[i] = size;
    this.r[i] = col[0];
    this.g[i] = col[1];
    this.b[i] = col[2];
    this.kind[i] = kind;
  }
  step(dt: number, gravity = 9) {
    let w = 0;
    for (let i = 0; i < this.n; i++) {
      const life = this.life[i] - dt;
      if (life <= 0) continue;
      const k = this.kind[i];
      const gy = k === 0 ? gravity : k === 3 ? -1.2 : k === 2 ? 0.6 : k === 4 ? gravity * 0.5 : 2;
      const drag = k === 1 ? 0.9 : k === 3 ? 0.97 : 0.99;
      // Compact live particles to the front of the arrays.
      this.x[w] = this.x[i] + this.vx[i] * dt;
      this.y[w] = this.y[i] + this.vy[i] * dt;
      this.z[w] = this.z[i] + this.vz[i] * dt;
      this.vx[w] = this.vx[i] * drag;
      this.vy[w] = this.vy[i] * drag - gy * dt;
      this.vz[w] = this.vz[i] * drag;
      this.life[w] = life;
      this.max[w] = this.max[i];
      this.size[w] = this.size[i];
      this.r[w] = this.r[i];
      this.g[w] = this.g[i];
      this.b[w] = this.b[i];
      this.kind[w] = k;
      w++;
    }
    this.n = w;
    if (this.next >= this.n) this.next = 0;
  }
  clear() {
    this.n = 0;
    this.next = 0;
  }
}

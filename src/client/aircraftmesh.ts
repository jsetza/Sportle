/**
 * Aircraft and ship meshes built from parts (no files, no GL): fuselages lofted from cross
 * sections, wings and fins as thin airfoils, bubble canopies, intakes, nozzles, missiles, and the
 * Sportle carrier and its escorts. Pure data, so Sky Aces and later games (Sportle Bomber Missions)
 * can share it, and node tests can measure it.
 *
 * Local frame: +x forward (nose), +y up, +z right (starboard). Metres.
 *
 * Vertex format (AIR_STRIDE floats): position 3, normal 3, colour 3, roughness, metalness,
 * paint slot, emission. The shader paints slot 1 with the faction body colour, 2 with its darker
 * colour, 3 with the Sportle accent; other slots use the vertex colour as it is.
 * All designs are original (no real aircraft or other games' craft are copied).
 */
import type { JetType } from "../shared/aircraft.ts";

export const AIR_STRIDE = 13;
export const SLOT = { plain: 0, body: 1, dark: 2, accent: 3, glass: 4, metal: 5, light: 6, pilot: 7 } as const;
type V3 = [number, number, number];
type Mat = { col: V3; rough: number; metal: number; slot: number; emit?: number };
const M = {
  body: { col: [1, 1, 1], rough: 0.42, metal: 0.25, slot: SLOT.body } as Mat,
  dark: { col: [1, 1, 1], rough: 0.5, metal: 0.25, slot: SLOT.dark } as Mat,
  accent: { col: [1, 1, 1], rough: 0.35, metal: 0.1, slot: SLOT.accent } as Mat,
  glass: { col: [0.1, 0.13, 0.18], rough: 0.05, metal: 0.0, slot: SLOT.glass } as Mat,
  metal: { col: [0.32, 0.32, 0.34], rough: 0.35, metal: 0.9, slot: SLOT.metal } as Mat,
  burnt: { col: [0.12, 0.11, 0.11], rough: 0.6, metal: 0.7, slot: SLOT.metal } as Mat,
  grey: { col: [0.42, 0.44, 0.47], rough: 0.6, metal: 0.2, slot: SLOT.plain } as Mat,
  white: { col: [0.86, 0.87, 0.88], rough: 0.5, metal: 0.05, slot: SLOT.plain } as Mat,
  red: { col: [1, 0.1, 0.08], rough: 0.4, metal: 0, slot: SLOT.light, emit: 2.5 } as Mat,
  green: { col: [0.1, 1, 0.25], rough: 0.4, metal: 0, slot: SLOT.light, emit: 2.5 } as Mat,
  pilot: { col: [1, 1, 1], rough: 0.5, metal: 0.0, slot: SLOT.pilot } as Mat,
  visor: { col: [0.9, 0.6, 0.15], rough: 0.1, metal: 0.8, slot: SLOT.plain } as Mat,
};
export { M as AIR_MATERIALS };

/** Collects triangles in the AIR vertex format. */
export class MeshBuilder {
  v: number[] = [];
  push(p: V3, n: V3, m: Mat) {
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    this.v.push(p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, m.col[0], m.col[1], m.col[2], m.rough, m.metal, m.slot, m.emit ?? 0);
  }
  /** A flat triangle; wound so its front faces along its normal (given, or from the points). */
  tri(a: V3, b: V3, c: V3, m: Mat, n?: V3) {
    const f = faceNormal(a, b, c);
    const nn = n ?? f;
    if (n && dot(f, n) < 0) [b, c] = [c, b];
    this.push(a, nn, m);
    this.push(b, nn, m);
    this.push(c, nn, m);
  }
  quad(a: V3, b: V3, c: V3, d: V3, m: Mat, n?: V3) {
    const nn = n ?? faceNormal(a, b, c);
    this.tri(a, b, c, m, nn);
    this.tri(a, c, d, m, nn);
  }
  /** A smooth triangle: normals point away from `inside`, and the winding follows them. */
  smooth(p: V3[], n: V3[], m: Mat) {
    const f = faceNormal(p[0], p[1], p[2]);
    const sum: V3 = [n[0][0] + n[1][0] + n[2][0], n[0][1] + n[1][1] + n[2][1], n[0][2] + n[1][2] + n[2][2]];
    const order = dot(f, sum) < 0 ? [0, 2, 1] : [0, 1, 2];
    for (const i of order) this.push(p[i], n[i], m);
  }
  /**
   * A smooth surface from a grid of points (rows × columns), e.g. a loft of cross sections. Normals
   * come from the neighbouring points (so lofts look round) and point away from each row's centre,
   * which is inside the part. `closed` joins the last column to the first.
   */
  grid(rows: V3[][], m: Mat | ((r: number, c: number) => Mat), closed: boolean) {
    const R = rows.length,
      C = rows[0].length;
    const mids = rows.map(centre);
    const at = (r: number, c: number) => rows[Math.max(0, Math.min(R - 1, r))][closed ? (c + C) % C : Math.max(0, Math.min(C - 1, c))];
    const nrm = (r: number, c: number): V3 => {
      let n = cross(sub(at(r, c + 1), at(r, c - 1)), sub(at(r + 1, c), at(r - 1, c)));
      const out = sub(rows[r][c], mids[r]);
      if (Math.hypot(...n) < 1e-9) n = out;
      return dot(n, out) < 0 ? [-n[0], -n[1], -n[2]] : n;
    };
    const mat = typeof m === "function" ? m : () => m;
    const cols = closed ? C : C - 1;
    for (let r = 0; r < R - 1; r++)
      for (let c = 0; c < cols; c++) {
        const c1 = (c + 1) % C;
        const k = mat(r, c);
        const q: [number, number][] = [
          [r, c],
          [r + 1, c],
          [r + 1, c1],
          [r, c1],
        ];
        for (const tri of [
          [0, 1, 2],
          [0, 2, 3],
        ])
          this.smooth(
            tri.map((i) => rows[q[i][0]][q[i][1]]),
            tri.map((i) => nrm(q[i][0], q[i][1])),
            k,
          );
      }
  }
  /** Close a ring of points with a fan to a tip (nose cones, caps), facing away from `inside`. */
  fan(ring: V3[], tip: V3, m: Mat, inside: V3 = centre(ring)) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length];
      let f = faceNormal(a, b, tip);
      const mid = centre([a, b, tip]);
      if (dot(f, sub(mid, inside)) < 0) f = [-f[0], -f[1], -f[2]];
      this.tri(a, b, tip, m, f);
    }
  }
  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, m: Mat, yaw = 0) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const P = (x: number, y: number, z: number): V3 => [cx + x * c - z * s, cy + y, cz + x * s + z * c];
    const N = (x: number, y: number, z: number): V3 => [x * c - z * s, y, x * s + z * c];
    const f = (a: V3, b: V3, cc: V3, d: V3, n: V3) => this.quad(P(...a), P(...b), P(...cc), P(...d), m, N(...n));
    f([hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [hx, -hy, hz], [1, 0, 0]);
    f([-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], [-hx, -hy, -hz], [-1, 0, 0]);
    f([-hx, hy, -hz], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [0, 1, 0]);
    f([-hx, -hy, hz], [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [0, -1, 0]);
    f([-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz], [0, 0, 1]);
    f([hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz], [0, 0, -1]);
  }
  /** A round body along x from x0 to x1 (radius r0 → r1), with end caps. */
  tube(x0: number, x1: number, y: number, z: number, r0: number, r1: number, sides: number, m: Mat, capFront = true, capBack = true) {
    const ring = (x: number, r: number) => Array.from({ length: sides }, (_, i): V3 => [x, y + Math.cos((i / sides) * Math.PI * 2) * r, z + Math.sin((i / sides) * Math.PI * 2) * r]);
    const a = ring(x0, r0),
      b = ring(x1, r1);
    this.grid([a, b], m, true);
    if (capFront) this.fan(b, [x1 + r1 * 0.6, y, z], m, [x0, y, z]);
    if (capBack) this.fan(a, [x0, y, z], m, [x1, y, z]);
  }
  data() {
    return new Float32Array(this.v);
  }
}
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const faceNormal = (a: V3, b: V3, c: V3) => cross(sub(b, a), sub(c, a));
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const centre = (ps: V3[]): V3 => {
  const s: V3 = [0, 0, 0];
  for (const p of ps) for (let i = 0; i < 3; i++) s[i] += p[i] / ps.length;
  return s;
};

/** A fuselage station: x, half-width, half-height, centre height, and squareness (2 = ellipse). */
type Station = { x: number; w: number; h: number; y: number; sq?: number };
/** Superellipse ring (counter-clockwise from the top, seen from the nose). */
function ring(s: Station, sides: number): V3[] {
  const e = 2 / (s.sq ?? 2.4);
  const out: V3[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const c = Math.cos(a),
      sn = Math.sin(a);
    const y = Math.sign(c) * Math.pow(Math.abs(c), e) * s.h,
      z = -Math.sign(sn) * Math.pow(Math.abs(sn), e) * s.w;
    out.push([s.x, s.y + y, z]);
  }
  return out;
}
/** Fuselage from stations (nose last); the nose closes to a point, the tail is left open for the nozzle. */
function loft(b: MeshBuilder, st: Station[], sides: number, m: Mat | ((r: number, c: number) => Mat), nose: V3) {
  const rows = st.map((s) => ring(s, sides));
  b.grid(rows, m, true);
  b.fan(rows[rows.length - 1], nose, typeof m === "function" ? m(rows.length - 1, 0) : m, centre(rows[0]));
  return rows;
}
/**
 * A thin airfoil surface (wing, tailplane or fin) from a root to a tip section. `up` is the
 * thickness direction: [0,1,0] for wings, a sideways vector for fins.
 */
function airfoil(b: MeshBuilder, root: { le: V3; chord: number; t: number }, tip: { le: V3; chord: number; t: number }, up: V3, m: Mat | ((r: number, c: number) => Mat), spanSteps: number, pts: number) {
  const prof: [number, number][] = [];
  // Around the profile: along the top from the trailing edge to the leading edge, then back underneath.
  for (let i = 0; i <= pts; i++) {
    const u = 1 - i / pts;
    prof.push([u, thick(u)]);
  }
  for (let i = 1; i < pts; i++) {
    const u = i / pts;
    prof.push([u, -thick(u)]);
  }
  const rows: V3[][] = [];
  for (let k = 0; k <= spanSteps; k++) {
    const t = k / spanSteps;
    const le: V3 = [lerp(root.le[0], tip.le[0], t), lerp(root.le[1], tip.le[1], t), lerp(root.le[2], tip.le[2], t)];
    const ch = lerp(root.chord, tip.chord, t),
      th = lerp(root.t, tip.t, t);
    rows.push(prof.map(([u, v]): V3 => [le[0] - u * ch, le[1] + up[1] * v * th * ch, le[2] + up[2] * v * th * ch]));
  }
  b.grid(rows, m, true);
  // Tip cap.
  const last = rows[rows.length - 1];
  b.fan(last, centre(last), typeof m === "function" ? m(spanSteps, 0) : m, centre(rows[rows.length - 2]));
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Half-thickness of a symmetric airfoil at chord position u (0 = trailing edge, 1 = leading edge). */
function thick(u: number) {
  const x = 1 - u; // 0 at the leading edge
  return 0.6 * (0.2969 * Math.sqrt(Math.max(0, x)) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4) + 0.004;
}

/** Where things are on each jet (local metres): nozzles, wing tips (contrails), cockpit eye, guns, rails. */
export type JetLayout = {
  length: number;
  span: number;
  nozzles: { x: number; y: number; z: number; r: number }[];
  tips: V3[];
  eye: V3;
  gun: V3;
  rails: V3[];
  /** Canopy frame for the cockpit view: how far the frame bars sit from the eye. */
  canopy: { front: number; top: number };
};
export const LAYOUT: Record<JetType, JetLayout> = {
  swift: {
    length: 14.6,
    span: 9,
    nozzles: [{ x: -7.4, y: 0.05, z: 0, r: 0.52 }],
    tips: [
      [-4.6, 0.05, -4.5],
      [-4.6, 0.05, 4.5],
    ],
    eye: [3.55, 1.05, 0],
    gun: [4.6, 0.2, 0.55],
    rails: [
      [-1.2, -0.45, -2.6],
      [-1.2, -0.45, 2.6],
    ],
    canopy: { front: 1.0, top: 0.42 },
  },
  talon: {
    length: 16.2,
    span: 11,
    nozzles: [
      { x: -8.2, y: 0.05, z: -0.62, r: 0.5 },
      { x: -8.2, y: 0.05, z: 0.62, r: 0.5 },
    ],
    tips: [
      [-3.9, 0.12, -5.5],
      [-3.9, 0.12, 5.5],
    ],
    eye: [4.25, 1.12, 0],
    gun: [5.4, 0.35, -0.7],
    rails: [
      [-1.6, -0.55, -3.3],
      [-1.6, -0.55, 3.3],
      [-0.4, -0.75, -1.9],
      [-0.4, -0.75, 1.9],
    ],
    canopy: { front: 1.05, top: 0.45 },
  },
  bulwark: {
    length: 18.4,
    span: 14,
    nozzles: [
      { x: -9.0, y: 0.1, z: -0.85, r: 0.62 },
      { x: -9.0, y: 0.1, z: 0.85, r: 0.62 },
    ],
    tips: [
      [-1.9, 0.25, -7],
      [-1.9, 0.25, 7],
    ],
    eye: [5.35, 1.38, 0],
    gun: [6.6, 0.3, 0.8],
    rails: [
      [-0.8, -0.6, -5.2],
      [-0.8, -0.6, 5.2],
      [-0.6, -0.7, -3.6],
      [-0.6, -0.7, 3.6],
      [-0.4, -0.85, -2.2],
      [-0.4, -0.85, 2.2],
    ],
    canopy: { front: 1.15, top: 0.5 },
  },
};

/** Detail: 0 = close (smooth), 1 = middle, 2 = far (a few dozen triangles). */
export type Lod = 0 | 1 | 2;
export type JetMesh = { opaque: Float32Array; glass: Float32Array };

/** A jet of one type at one level of detail: the airframe (opaque) and its canopy (see-through). */
export function jetMesh(type: JetType, lod: Lod): JetMesh {
  const b = new MeshBuilder(),
    g = new MeshBuilder();
  const sides = lod === 0 ? 20 : lod === 1 ? 12 : 6;
  const span = lod === 0 ? 4 : lod === 1 ? 2 : 1;
  const pts = lod === 0 ? 8 : lod === 1 ? 5 : 3;
  const L = LAYOUT[type];
  // Belly in the dark colour, top in the body colour, a Sportle accent stripe along the spine.
  const paint = (rows: number, accentRow: (r: number) => boolean) => (r: number, c: number) => {
    const a = (c / sides) * Math.PI * 2;
    if (Math.cos(a) < -0.35) return M.dark;
    if (accentRow(r) && Math.abs(Math.sin(a)) < 0.17 && Math.cos(a) > 0) return M.accent;
    void rows;
    return M.body;
  };
  if (type === "swift") {
    // Slim single-engine dart: delta wing, small canards, one tall fin.
    const st: Station[] = [
      { x: -7.3, w: 0.62, h: 0.6, y: 0.05, sq: 2 },
      { x: -6.4, w: 0.78, h: 0.72, y: 0.08 },
      { x: -3.5, w: 0.95, h: 0.8, y: 0.1, sq: 2.8 },
      { x: 0.0, w: 0.92, h: 0.82, y: 0.12, sq: 2.8 },
      { x: 2.4, w: 0.78, h: 0.78, y: 0.2, sq: 2.5 },
      { x: 4.6, w: 0.52, h: 0.55, y: 0.12, sq: 2.2 },
      { x: 6.4, w: 0.25, h: 0.27, y: 0.02, sq: 2 },
    ];
    loft(b, lod === 2 ? [st[0], st[3], st[5]] : st, sides, paint(st.length, (r) => r >= 2 && r <= 3), [7.4, 0, 0]);
    for (const s of [-1, 1]) {
      airfoil(b, { le: [1.6, 0.05, s * 0.8], chord: 6.2, t: 0.06 }, { le: [-3.6, 0.05, s * 4.5], chord: 1.2, t: 0.05 }, [0, 1, 0], (r) => (r >= span ? M.accent : M.body), span, pts);
      airfoil(b, { le: [3.4, 0.35, s * 0.6], chord: 1.2, t: 0.05 }, { le: [2.8, 0.38, s * 1.6], chord: 0.6, t: 0.05 }, [0, 1, 0], M.dark, 1, pts);
      // Side intake.
      if (lod < 2) b.tube(-0.5, 1.8, -0.15, s * 0.95, 0.42, 0.38, Math.max(6, sides / 2), M.dark, false, false);
    }
    airfoil(b, { le: [-3.8, 0.75, 0], chord: 3.6, t: 0.07 }, { le: [-6.6, 3.2, 0], chord: 1.4, t: 0.06 }, [0, 0, 1], (r) => (r >= span ? M.accent : M.dark), span, pts);
  } else if (type === "talon") {
    // Balanced twin-engine fighter: swept wings, chined nose, twin canted fins.
    const st: Station[] = [
      { x: -8.0, w: 1.3, h: 0.6, y: 0.05, sq: 3 },
      { x: -6.8, w: 1.45, h: 0.68, y: 0.1, sq: 3.2 },
      { x: -3.0, w: 1.55, h: 0.75, y: 0.12, sq: 3.4 },
      { x: 0.5, w: 1.5, h: 0.8, y: 0.14, sq: 3.2 },
      { x: 3.0, w: 0.95, h: 0.82, y: 0.22, sq: 2.6 },
      { x: 5.4, w: 0.6, h: 0.56, y: 0.12, sq: 2.3 },
      { x: 7.3, w: 0.26, h: 0.26, y: 0.02, sq: 2 },
    ];
    loft(b, lod === 2 ? [st[0], st[3], st[5]] : st, sides, paint(st.length, (r) => r >= 2 && r <= 3), [8.2, 0, 0]);
    for (const s of [-1, 1]) {
      airfoil(b, { le: [1.2, 0.12, s * 1.4], chord: 5.4, t: 0.055 }, { le: [-2.9, 0.12, s * 5.5], chord: 1.4, t: 0.045 }, [0, 1, 0], (r) => (r >= span ? M.accent : M.body), span, pts);
      airfoil(b, { le: [-5.4, 0.1, s * 1.3], chord: 2.6, t: 0.05 }, { le: [-7.0, 0.1, s * 3.3], chord: 1.1, t: 0.05 }, [0, 1, 0], M.dark, 1, pts);
      // Fins, canted outward.
      airfoil(b, { le: [-4.4, 0.75, s * 0.95], chord: 3.0, t: 0.06 }, { le: [-6.6, 3.0, s * 1.6], chord: 1.3, t: 0.06 }, [0, 0, 1], (r) => (r >= span ? M.accent : M.dark), span, pts);
      if (lod < 2) b.tube(-1.0, 2.4, -0.35, s * 1.25, 0.5, 0.45, Math.max(6, sides / 2), M.dark, false, false);
    }
  } else {
    // Heavy twin-engine: long high wings with a gentle sweep, big intakes, twin upright fins.
    const st: Station[] = [
      { x: -8.8, w: 1.7, h: 0.75, y: 0.1, sq: 3 },
      { x: -7.4, w: 1.85, h: 0.85, y: 0.15, sq: 3.4 },
      { x: -3.0, w: 1.9, h: 0.95, y: 0.18, sq: 3.6 },
      { x: 1.0, w: 1.8, h: 1.0, y: 0.22, sq: 3.4 },
      { x: 4.0, w: 1.1, h: 1.0, y: 0.35, sq: 2.6 },
      { x: 6.6, w: 0.7, h: 0.66, y: 0.18, sq: 2.3 },
      { x: 8.5, w: 0.3, h: 0.3, y: 0.05, sq: 2 },
    ];
    loft(b, lod === 2 ? [st[0], st[3], st[5]] : st, sides, paint(st.length, (r) => r >= 2 && r <= 3), [9.4, 0, 0]);
    for (const s of [-1, 1]) {
      airfoil(b, { le: [2.0, 0.42, s * 1.7], chord: 5.6, t: 0.06 }, { le: [-0.9, 0.3, s * 7.0], chord: 2.0, t: 0.05 }, [0, 1, 0], (r) => (r >= span ? M.accent : M.body), span, pts);
      airfoil(b, { le: [-6.0, 0.25, s * 1.6], chord: 2.8, t: 0.05 }, { le: [-7.5, 0.25, s * 4.0], chord: 1.4, t: 0.05 }, [0, 1, 0], M.dark, 1, pts);
      airfoil(b, { le: [-5.0, 0.95, s * 1.2], chord: 3.4, t: 0.06 }, { le: [-7.2, 3.6, s * 1.35], chord: 1.6, t: 0.06 }, [0, 0, 1], (r) => (r >= span ? M.accent : M.dark), span, pts);
      if (lod < 2) b.box(0.8, -0.2, s * 1.75, 1.6, 0.55, 0.45, M.dark);
    }
  }
  // Nozzles: a dark metal ring with a hot inner cone.
  if (lod < 2)
    for (const n of L.nozzles) {
      b.tube(n.x - 0.7, n.x + 0.25, n.y, n.z, n.r * 1.02, n.r * 1.08, Math.max(8, sides), M.burnt, false, false);
      b.fan(
        Array.from({ length: Math.max(8, sides) }, (_, i): V3 => [n.x - 0.3, n.y + Math.cos((i / Math.max(8, sides)) * Math.PI * 2) * n.r * 0.9, n.z + Math.sin((i / Math.max(8, sides)) * Math.PI * 2) * n.r * 0.9]),
        [n.x + 0.4, n.y, n.z],
        M.metal,
        [n.x - 2, n.y, n.z],
      );
    }
  // Missiles on the rails (decoration; the real count is on the HUD).
  if (lod === 0)
    for (const r of L.rails) {
      b.tube(r[0] - 1.4, r[0] + 1.3, r[1], r[2], 0.1, 0.1, 6, M.white, true, true);
      b.box(r[0] - 1.3, r[1], r[2], 0.18, 0.2, 0.02, M.white);
    }
  // Nav lights: red to port (left), green to starboard.
  if (lod < 2) {
    b.box(L.tips[0][0], L.tips[0][1], L.tips[0][2] - 0.05, 0.12, 0.06, 0.06, M.red);
    b.box(L.tips[1][0], L.tips[1][1], L.tips[1][2] + 0.05, 0.12, 0.06, 0.06, M.green);
  }
  // Cockpit: the Sportle capsule pilot (round helmet with a gold visor) under a bubble canopy.
  const e = L.eye;
  if (lod < 2) {
    const head = (r: number, cx: number, cy: number) => {
      const rows: V3[][] = [];
      const n = lod === 0 ? 8 : 5;
      for (let i = 0; i <= n; i++) {
        const lat = -Math.PI / 2 + (i / n) * Math.PI;
        rows.push(Array.from({ length: n * 2 }, (_, k): V3 => [cx + Math.sin(lat) * r, cy + Math.cos(lat) * Math.cos((k / (n * 2)) * Math.PI * 2) * r, Math.cos(lat) * Math.sin((k / (n * 2)) * -Math.PI * 2) * r]));
      }
      b.grid(rows, M.pilot, true);
    };
    head(0.34, e[0] - 0.15, e[1] - 0.05);
    b.box(e[0] + 0.12, e[1] - 0.02, 0, 0.06, 0.12, 0.24, M.visor);
    b.box(e[0] - 0.25, e[1] - 0.6, 0, 0.3, 0.3, 0.36, M.pilot);
  }
  {
    const sd = lod === 0 ? 14 : lod === 1 ? 8 : 6;
    const can: Station[] = [
      { x: e[0] - 2.2, w: 0.42, h: 0.18, y: e[1] - 0.5, sq: 2 },
      { x: e[0] - 1.1, w: 0.55, h: 0.55, y: e[1] - 0.45, sq: 2 },
      { x: e[0] + 0.1, w: 0.58, h: 0.62, y: e[1] - 0.45, sq: 2 },
      { x: e[0] + 1.1, w: 0.5, h: 0.45, y: e[1] - 0.48, sq: 2 },
      { x: e[0] + 1.9, w: 0.3, h: 0.15, y: e[1] - 0.52, sq: 2 },
    ];
    // Only the top half of each ring (the lower half is inside the fuselage).
    const rows = can.map((s) => ring(s, sd * 2).slice(sd + sd / 2, sd * 2).concat(ring(s, sd * 2).slice(0, sd / 2 + 1)));
    g.grid(rows, M.glass, false);
    // Canopy frame bars (opaque) at the front bow.
    if (lod === 0) {
      const bow = ring(can[3], sd * 2);
      let last: V3 | null = null;
      for (let k = 0; k < bow.length; k++) {
        const p = bow[k];
        if (p[1] < can[3].y) continue;
        // Cubes never touch (touching faces would share a plane and flicker).
        if (last && Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) < 0.14) continue;
        last = p;
        b.box(p[0], p[1], p[2], 0.05, 0.05, 0.05, M.dark);
      }
    }
  }
  return { opaque: b.data(), glass: g.data() };
}

/** A missile, rocket or bomb body (length ~3.6 m) pointing along +x, for missiles in flight. */
export function missileMesh(kind: "heat" | "radar" | "rocket"): Float32Array {
  const b = new MeshBuilder();
  const r = kind === "rocket" ? 0.09 : kind === "radar" ? 0.14 : 0.11;
  const len = kind === "rocket" ? 1.9 : kind === "radar" ? 3.8 : 3.0;
  b.tube(-len / 2, len / 2 - r * 3, 0, 0, r, r, 8, M.white, false, true);
  b.fan(
    Array.from({ length: 8 }, (_, i): V3 => [len / 2 - r * 3, Math.cos((i / 8) * Math.PI * 2) * r, Math.sin((i / 8) * Math.PI * 2) * r]),
    [len / 2, 0, 0],
    kind === "heat" ? M.grey : M.dark,
    [0, 0, 0],
  );
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    const c = Math.cos(a),
      s = Math.sin(a);
    b.quad([-len / 2, c * r, s * r], [-len / 2 + len * 0.18, c * r, s * r], [-len / 2 + len * 0.08, c * r * 3.4, s * r * 3.4], [-len / 2, c * r * 3.4, s * r * 3.4], M.grey, [0, -s, c]);
    b.quad([-len / 2, c * r, s * r], [-len / 2, c * r * 3.4, s * r * 3.4], [-len / 2 + len * 0.08, c * r * 3.4, s * r * 3.4], [-len / 2 + len * 0.18, c * r, s * r], M.grey, [0, s, -c]);
  }
  return b.data();
}

/** The five letters needed for the deck (5×7 pixels). */
const DECK_GLYPHS: Record<string, string[]> = {
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
};

/** Ship meshes in the ship's own frame (bow toward +x, waterline at y = 0). */
export function shipMesh(kind: "carrier" | "escort", deckY: number, lod: Lod = 0): Float32Array {
  const b = new MeshBuilder();
  const hull = { col: [0.36, 0.38, 0.42] as V3, rough: 0.55, metal: 0.45, slot: SLOT.plain };
  const deck = { col: [0.2, 0.21, 0.23] as V3, rough: 0.85, metal: 0.1, slot: SLOT.plain };
  const paint = { col: [0.92, 0.92, 0.86] as V3, rough: 0.7, metal: 0.0, slot: SLOT.plain };
  const yellow = { col: [0.92, 0.96, 0.22] as V3, rough: 0.6, metal: 0.0, slot: SLOT.accent };
  const red = { col: [0.45, 0.12, 0.1] as V3, rough: 0.7, metal: 0.1, slot: SLOT.plain };
  const glassM = { col: [0.08, 0.1, 0.13] as V3, rough: 0.1, metal: 0.3, slot: SLOT.plain };
  if (kind === "carrier") {
    const L = 135,
      W = 21;
    // Hull: tapered to a bow, flared up to an overhanging flight deck; red below the waterline.
    const stations = [-L, -L * 0.6, 0, L * 0.6, L * 0.85, L].map((x) => {
      const t = x / L;
      const bow = t > 0.5 ? 1 - ((t - 0.5) / 0.5) ** 1.6 * 0.82 : 1;
      return { x, w: W * bow, keel: -8 };
    });
    const rows = stations.map((s) => {
      const out: V3[] = [];
      const pts: [number, number][] = [
        [s.w * 1.0, deckY - 0.6],
        [s.w * 0.86, 6],
        [s.w * 0.74, 0],
        [s.w * 0.5, s.keel],
        [0, s.keel - 1],
        [-s.w * 0.5, s.keel],
        [-s.w * 0.74, 0],
        [-s.w * 0.86, 6],
        [-s.w * 1.0, deckY - 0.6],
      ];
      for (const [z, y] of pts) out.push([s.x, y, z]);
      return out;
    });
    // Columns run starboard → port over the keel; with rows toward +x that faces outward.
    b.grid(rows, (_, c) => (c >= 2 && c <= 5 ? red : hull), false);
    // Transom.
    b.fan(rows[0], [-L, 2, 0], hull, [0, 2, 0]);
    // Flight deck.
    for (let i = 0; i + 1 < stations.length; i++) {
      const a = stations[i],
        c = stations[i + 1];
      b.quad([a.x, deckY, -a.w], [a.x, deckY, a.w], [c.x, deckY, c.w], [c.x, deckY, -c.w], deck, [0, 1, 0]);
    }
    // Deck markings: centre line, catapult tracks (±9 m), the landing area and the SPORTLE name.
    const mark = (x0: number, x1: number, z0: number, z1: number, m: Mat) => b.quad([x0, deckY + 0.05, z0], [x0, deckY + 0.05, z1], [x1, deckY + 0.05, z1], [x1, deckY + 0.05, z0], m, [0, 1, 0]);
    for (let x = -L + 6; x < L * 0.7; x += 14) mark(x, x + 7, -0.4, 0.4, paint);
    for (const z of [-9, 9]) mark(-95, L - 4, z - 0.25, z + 0.25, yellow);
    mark(-L + 4, -L + 6, -W * 0.8, W * 0.8, paint);
    // Big deck letters, read from the stern (so they face planes landing).
    const word = "SPORTLE";
    const px = 2.4;
    let cursor = -((word.length * 6 - 1) * px) / 2;
    for (const ch of word) {
      const gl = DECK_GLYPHS[ch];
      gl.forEach((row, ry) =>
        [...row].forEach((bit, cx) => {
          if (bit !== "1") return;
          const z = cursor + cx * px;
          const x = -60 + (6 - ry) * px;
          b.quad([x, deckY + 0.07, z], [x, deckY + 0.07, z + px * 0.9], [x + px * 0.9, deckY + 0.07, z + px * 0.9], [x + px * 0.9, deckY + 0.07, z], { ...paint, col: [0.95, 0.95, 0.9] }, [0, 1, 0]);
        }),
      );
      cursor += 6 * px;
    }
    // Island on the starboard side, with a mast and a radar dish.
    b.box(10, deckY + 9, 17.5, 14, 9, 3.2, hull);
    b.box(14, deckY + 20, 17.5, 8, 2.2, 2.8, hull);
    if (lod < 2) {
      b.box(21.5, deckY + 16, 17.5, 0.5, 1.4, 2.6, glassM);
      b.box(12, deckY + 27, 17.5, 0.5, 5, 0.5, M.grey);
      b.box(12, deckY + 31.5, 17.5, 0.6, 0.2, 3.2, M.grey);
      b.box(4, deckY + 25, 17.5, 0.2, 2.5, 2.5, M.white);
    }
    // Catapult shuttles (dark blocks at the start of each track).
    for (const z of [-9, 9]) b.box(-35, deckY + 0.25, z, 1.5, 0.25, 0.6, M.dark);
  } else {
    const L = 70,
      W = 9;
    const stations = [-L, -L * 0.4, L * 0.3, L * 0.75, L].map((x) => {
      const t = x / L;
      const bow = t > 0.3 ? 1 - ((t - 0.3) / 0.7) ** 1.5 * 0.92 : 1;
      return { x, w: W * bow };
    });
    const rows = stations.map((s) => {
      const pts: [number, number][] = [
        [s.w, deckY],
        [s.w * 0.9, 0],
        [s.w * 0.45, -5],
        [0, -6],
        [-s.w * 0.45, -5],
        [-s.w * 0.9, 0],
        [-s.w, deckY],
      ];
      return pts.map(([z, y]): V3 => [s.x, y, z]);
    });
    b.grid(rows, (_, c) => (c >= 1 && c <= 4 ? red : hull), false);
    b.fan(rows[0], [-L, 2, 0], hull, [0, 2, 0]);
    for (let i = 0; i + 1 < stations.length; i++) {
      const a = stations[i],
        c = stations[i + 1];
      b.quad([a.x, deckY, -a.w], [a.x, deckY, a.w], [c.x, deckY, c.w], [c.x, deckY, -c.w], deck, [0, 1, 0]);
    }
    b.box(-5, deckY + 5, 0, 16, 5, 5.5, hull);
    b.box(2, deckY + 12, 0, 6, 2.5, 4, hull);
    if (lod < 2) {
      b.box(8.2, deckY + 12.3, 0, 0.3, 1, 3.4, glassM);
      b.box(-2, deckY + 19, 0, 0.4, 5, 0.4, M.grey);
      b.box(-14, deckY + 8, 0, 2.5, 3, 2.5, hull);
      b.box(30, deckY + 1.6, 0, 3, 1.6, 2.4, hull);
      b.tube(32.5, 40, deckY + 2.2, 0, 0.25, 0.22, 6, M.grey, true, false);
    }
  }
  return b.data();
}

/** A cargo crate with glowing edges (the shader adds the glow), about 8 m across. */
export function crateMesh(): Float32Array {
  const b = new MeshBuilder();
  const body = { col: [0.18, 0.2, 0.24] as V3, rough: 0.5, metal: 0.4, slot: SLOT.plain };
  b.box(0, 0, 0, 3.6, 3.6, 3.6, body);
  const glow = { col: [1, 1, 1] as V3, rough: 0.3, metal: 0, slot: SLOT.accent, emit: 1.6 };
  for (const [x, y] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ]) {
    b.box(x * 3.7, y * 3.7, 0, 0.25, 0.25, 3.9, glow);
    b.box(x * 3.7, 0, y * 3.7, 0.25, 3.9, 0.25, glow);
    b.box(0, x * 3.7, y * 3.7, 3.9, 0.25, 0.25, glow);
  }
  return b.data();
}

/** Triangle count of a mesh in this format. */
export const triangles = (d: Float32Array) => d.length / AIR_STRIDE / 3;

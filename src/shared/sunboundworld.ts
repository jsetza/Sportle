/**
 * Veyra: one height function used by the server (walking, collisions), the display (placing
 * things) and, as generated GLSL, the graphics card (the dunes you see). Integer hashing makes
 * the noise the same everywhere. Also the landmarks, what blocks you, and the ride's route.
 */
import { clamp, smooth, wrap, type V3 } from "./sunbound.ts";

const hash = (x: number, z: number, s: number) => {
  let h = (Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(s, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) & 0xffff) / 65535;
};
export function noise(x: number, z: number, s: number) {
  const xi = Math.floor(x),
    zi = Math.floor(z);
  let u = x - xi,
    v = z - zi;
  u = u * u * u * (u * (u * 6 - 15) + 10);
  v = v * v * v * (v * (v * 6 - 15) + 10);
  const a = hash(xi, zi, s),
    b = hash(xi + 1, zi, s),
    c = hash(xi, zi + 1, s),
    d = hash(xi + 1, zi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** One dune, p 0..1 with the wind: a long rise, a knife edge, a steep fall. */
function dune(u: number) {
  const p = u - Math.floor(u);
  const t = Math.min(1.4, p / 0.7),
    v = (1 - p) / 0.3;
  const a = t * t * (1.6 - 0.6 * t),
    b = v * (0.55 + 0.45 * v);
  // The edge is rounded over a few metres: a true cusp would saw-tooth on any grid.
  const k = clamp(0.5 + (b - a) / 0.24, 0, 1);
  return b + (a - b) * k - 0.12 * k * (1 - k);
}
/** Open desert, before landmarks press it flat. */
export function wild(x: number, z: number) {
  const bend = noise(x / 310, z / 310, 1) - 0.5;
  const swell = (noise(x / 900, z / 900, 2) - 0.5) * 50;
  const big = 5 + 21 * noise(x / 420, z / 420, 3);
  const small = 0.5 + 2.4 * noise(x / 130, z / 130, 5);
  return (
    swell +
    big * dune((x * 0.55 + z * 0.835) / 176 + bend * 2.3) +
    small * dune((x * 0.74 + z * 0.673) / 44 + (noise(x / 85, z / 85, 4) - 0.5) * 1.6)
  );
}

// ——— the ride's route: a gently bending line west to the city ———
export const RIDE = { length: 4300, half: 105, x: -1150, z: -1250, dx: -0.966, dz: -0.259, crest: 4030 };
export function ridePoint(s: number, off = 0): { x: number; z: number; h: number } {
  const w = 95 * Math.sin(s / 520),
    slope = (95 / 520) * Math.cos(s / 520);
  const px = -RIDE.dz,
    pz = RIDE.dx;
  // Travel direction and its right-hand side.
  let tx = RIDE.dx + px * slope,
    tz = RIDE.dz + pz * slope;
  const l = Math.hypot(tx, tz);
  tx /= l;
  tz /= l;
  return { x: RIDE.x + RIDE.dx * s + px * w - tz * off, z: RIDE.z + RIDE.dz * s + pz * w + tx * off, h: Math.atan2(tx, -tz) };
}
/** Rocks (s, off, radius), the ravine with its one bridge of sand, and the storm. */
export const RIDE_ROCKS: [number, number, number][] = [
  [620, -34, 15], [700, 40, 17], [860, 4, 14], [1010, -52, 18], [1040, 34, 14], [1190, -8, 16], [1330, 56, 18], [1350, -40, 15],
  [2560, 20, 15], [2640, -46, 17], [2780, 48, 16], [2800, -12, 13],
];
export const RAVINE = { s: 1750, gap: 46, width: 30, depth: 46, bridge: 17 };
export const STORM = { from: 2050, to: 3000 };
export const GUNS = { from: 3120, to: 3850 };

// ——— landmarks ———
export type Site = { id: string; x: number; z: number; r: number; fall: number; level: number };
const site = (id: string, x: number, z: number, r: number, fall: number, lift = 0): Site => ({ id, x, z, r, fall, level: Math.round((wild(x, z) + lift) * 100) / 100 });
const crest = ridePoint(RIDE.crest),
  cityAt = ridePoint(5250);
export const SITES: Site[] = [
  site("wreck", 0, 0, 26, 46, -5),
  site("engine", -44, 30, 8, 14, 0),
  site("arch", 40, -190, 16, 40, 0),
  site("statue", -88, -292, 20, 46, 0),
  site("temple", 30, -430, 34, 56, 4),
  site("karn", 1500, -2300, 330, 420, 16),
  site("yard", -900, 600, 24, 50, 2),
  site("camp", 900, 520, 22, 50, 0),
  site("well", 3290, 1370, 34, 60, -4),
  site("drum", -1000, -1200, 20, 60, 2),
  { id: "crest", x: crest.x, z: crest.z, r: 40, fall: 330, level: 62 },
  { id: "city", x: cityAt.x, z: cityAt.z, r: 520, fall: 620, level: -6 },
];
export const siteAt = (id: string) => SITES.find((s) => s.id === id)!;
/** Long cuts in the ground: the furrow the ship ploughed, and the ravine either side of its bridge. */
export type Cut = { x0: number; z0: number; x1: number; z1: number; w: number; deep: number };
const across = (a: number, b: number): Cut => {
  const p = ridePoint(RAVINE.s, a),
    q = ridePoint(RAVINE.s, b);
  return { x0: p.x, z0: p.z, x1: q.x, z1: q.z, w: RAVINE.width, deep: RAVINE.depth };
};
export const CUTS: Cut[] = [
  { x0: 1, z0: 22, x1: 58, z1: 250, w: 15, deep: 5.5 },
  // A pass through the dunes, so the wreck can be seen from the temple steps.
  { x0: 8, z0: -100, x1: 22, z1: -262, w: 58, deep: 15.5 },
  across(-420, RAVINE.gap - RAVINE.bridge - RAVINE.width),
  across(RAVINE.gap + RAVINE.bridge + RAVINE.width, 460),
];
export function height(x: number, z: number) {
  let h = wild(x, z);
  for (const s of SITES) {
    const d = Math.hypot(x - s.x, z - s.z);
    if (d < s.r + s.fall) h += (s.level - h) * (1 - smooth(s.r, s.r + s.fall, d));
  }
  for (const c of CUTS) {
    const ex = c.x1 - c.x0,
      ez = c.z1 - c.z0,
      t = clamp(((x - c.x0) * ex + (z - c.z0) * ez) / (ex * ex + ez * ez), 0, 1);
    const d = Math.hypot(x - c.x0 - ex * t, z - c.z0 - ez * t);
    if (d < c.w) h -= c.deep * (1 - smooth(c.w * 0.45, c.w, d));
  }
  return h;
}
export function slopeAt(x: number, z: number, e = 0.6): V3 {
  const nx = height(x - e, z) - height(x + e, z),
    nz = height(x, z - e) - height(x, z + e),
    l = Math.hypot(nx, 2 * e, nz);
  return [nx / l, (2 * e) / l, nz / l];
}
const f = (v: number) => (Number.isInteger(v) ? v + ".0" : String(v));
/** The same function for the graphics card. Kept beside the original so they change together. */
export const HEIGHT_GLSL = `
float hs(ivec2 p, int s){
  uint h = uint(p.x)*374761393u + uint(p.y)*668265263u + uint(s)*1274126177u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return float((h ^ (h >> 16)) & 0xffffu) / 65535.0;
}
float ns(vec2 p, int s){
  vec2 i = floor(p), f = p - i; ivec2 c = ivec2(i);
  f = f*f*f*(f*(f*6.0-15.0)+10.0);
  float a = hs(c,s), b = hs(c+ivec2(1,0),s), d = hs(c+ivec2(0,1),s), e = hs(c+ivec2(1,1),s);
  return a + (b-a)*f.x + (d-a)*f.y + (a-b-d+e)*f.x*f.y;
}
float dn(float u){
  float p = u - floor(u);
  float t = min(1.4, p/0.7), v = (1.0-p)/0.3;
  float a = t*t*(1.6-0.6*t), b = v*(0.55+0.45*v), k = clamp(0.5+(b-a)/0.24,0.0,1.0);
  return b + (a-b)*k - 0.12*k*(1.0-k);
}
float wild(vec2 p){
  float bend = ns(p/310.0,1)-0.5;
  return (ns(p/900.0,2)-0.5)*50.0
    + (5.0+21.0*ns(p/420.0,3))*dn((p.x*0.55+p.y*0.835)/176.0+bend*2.3)
    + (0.5+2.4*ns(p/130.0,5))*dn((p.x*0.74+p.y*0.673)/44.0+(ns(p/85.0,4)-0.5)*1.6);
}
float height(vec2 p){
  float h = wild(p), d;
${SITES.map((s) => `  d = distance(p, vec2(${f(s.x)},${f(s.z)})); h += (${f(s.level)}-h)*(1.0-smoothstep(${f(s.r)},${f(s.r + s.fall)},d));`).join("\n")}
  vec2 e, o; float t;
${CUTS.map(
  (c) => `  o = vec2(${f(c.x0)},${f(c.z0)}); e = vec2(${f(c.x1 - c.x0)},${f(c.z1 - c.z0)}); t = clamp(dot(p-o,e)/dot(e,e),0.0,1.0); d = distance(p,o+e*t); h -= ${f(c.deep)}*(1.0-smoothstep(${f(c.w * 0.45)},${f(c.w)},d));`,
).join("\n")}
  return h;
}
`;

// ——— things you can bump into or stand on ———
/** A box turned by `yaw`, from y0 to y1. `id` names one that a cut can clear away. */
export type Box = { x: number; z: number; w: number; d: number; yaw: number; y0: number; y1: number; id?: string };
export type Post = { x: number; z: number; r: number; y0: number; y1: number };
/** A floor turned by `yaw`; its height runs from ya (local -z end) to yb. */
export type Floor = { x: number; z: number; w: number; d: number; yaw: number; ya: number; yb: number };
export const WRECK = { y: siteAt("wreck").level + 0.55, half: 2.5, front: -13, back: 10.5 };
export const TEMPLE = { x: 30, z: -430, y: siteAt("temple").level + 2.4, w: 46, d: 38, stairs: 9, arena: 15 };
export const YARD = { x: -900, z: 600, y: siteAt("yard").level + 0.35, r: 15 };
/** The three things to cut through, in order, and the angle of the strongest strut in each. */
export const OBSTACLES = [
  { id: "cut0", z: 1.2, name: "Hanging cables", need: "any" },
  { id: "cut1", z: -4.6, name: "Fallen strut", need: "down" },
  { id: "cut2", z: -10.4, name: "Hull skin", need: "side" },
] as const;
const wy = WRECK.y,
  ty = TEMPLE.y;
export const COLUMNS: [number, number, number][] = [];
for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) COLUMNS.push([TEMPLE.x + sx * 15.5, TEMPLE.z - 12 + i * 8, [9.5, 11, 5.2, 9][(i + (sx > 0 ? 2 : 0)) % 4]]);
export const BOXES: Box[] = [
  { x: -2.95, z: -1.2, w: 0.7, d: 23.6, yaw: 0, y0: wy - 2, y1: wy + 4 },
  { x: 2.95, z: -1.2, w: 0.7, d: 23.6, yaw: 0, y0: wy - 2, y1: wy + 4 },
  { x: 0, z: 11, w: 6, d: 0.8, yaw: 0, y0: wy - 2, y1: wy + 4 },
  ...OBSTACLES.map((o) => ({ id: o.id, x: 0, z: o.z, w: 5.4, d: 0.5, yaw: 0, y0: wy - 1, y1: wy + 4 })),
  // Consoles inside the hull.
  { x: -1.9, z: 6.4, w: 1.1, d: 2, yaw: 0, y0: wy, y1: wy + 1.2 },
  { x: 1.95, z: -1.6, w: 1, d: 2.4, yaw: 0, y0: wy, y1: wy + 1.5 },
  // Outside: engine, wing root, cargo pod.
  { x: -44, z: 30, w: 9, d: 15, yaw: 0.5, y0: -99, y1: 99 },
  { x: 38, z: -28, w: 22, d: 4, yaw: -0.35, y0: -99, y1: 99 },
  { x: -30, z: -47, w: 5, d: 9, yaw: 0.9, y0: -99, y1: 99 },
  // Temple: back wall and the broken sun's base.
  { x: TEMPLE.x, z: TEMPLE.z - 17.6, w: 34, d: 2.4, yaw: 0, y0: ty - 3, y1: ty + 9 },
];
export const POSTS: Post[] = [
  ...COLUMNS.map(([x, z]) => ({ x, z, r: 1.15, y0: ty - 3, y1: ty + 12 })),
  { x: 27, z: -190, r: 4.6, y0: -99, y1: 99 },
  { x: 53, z: -190, r: 4.6, y0: -99, y1: 99 },
  { x: -88, z: -292, r: 13, y0: -99, y1: 99 },
  { x: -66, z: -276, r: 4.5, y0: -99, y1: 99 },
];
export const FLOORS: Floor[] = [
  { x: 0, z: -1.2, w: 5.6, d: 24.4, yaw: 0, ya: wy, yb: wy },
  { x: 0, z: -15.4, w: 5, d: 4.4, yaw: 0, ya: wy - 0.6, yb: wy },
  { x: TEMPLE.x, z: TEMPLE.z, w: TEMPLE.w, d: TEMPLE.d, yaw: 0, ya: ty, yb: ty },
  { x: TEMPLE.x, z: TEMPLE.z + TEMPLE.d / 2 + TEMPLE.stairs / 2, w: 15, d: TEMPLE.stairs, yaw: 0, ya: ty, yb: ty - 2.5 },
  { x: YARD.x, z: YARD.z, w: 27, d: 27, yaw: 0, ya: YARD.y, yb: YARD.y },
];
const local = (b: { x: number; z: number; yaw: number }, x: number, z: number): [number, number] => {
  const c = Math.cos(b.yaw),
    s = Math.sin(b.yaw),
    dx = x - b.x,
    dz = z - b.z;
  return [dx * c + dz * s, -dx * s + dz * c];
};
/** What is underfoot at (x, z) for someone whose feet are at y: floors only count from above. */
export function ground(x: number, z: number, y: number) {
  let g = height(x, z);
  for (const fl of FLOORS) {
    const [lx, lz] = local(fl, x, z);
    if (Math.abs(lx) > fl.w / 2 || Math.abs(lz) > fl.d / 2) continue;
    const top = fl.ya + (fl.yb - fl.ya) * (lz / fl.d + 0.5);
    if (top > g && top <= y + 0.75) g = top;
  }
  return g;
}
/** Push a standing body out of walls, posts and rocks. `gone` lists cleared obstacles. */
export function collide(p: { x: number; z: number }, y: number, r: number, gone: (id: string) => boolean) {
  for (const b of BOXES) {
    if (y + 1.6 < b.y0 || y + 0.45 > b.y1 || (b.id && gone(b.id))) continue;
    const [lx, lz] = local(b, p.x, p.z),
      hw = b.w / 2 + r,
      hd = b.d / 2 + r;
    if (Math.abs(lx) >= hw || Math.abs(lz) >= hd) continue;
    const ox = hw - Math.abs(lx),
      oz = hd - Math.abs(lz);
    const nx = ox < oz ? (Math.sign(lx) || 1) * hw : lx,
      nz = ox < oz ? lz : (Math.sign(lz) || 1) * hd;
    const c = Math.cos(b.yaw),
      s = Math.sin(b.yaw);
    p.x = b.x + nx * c - nz * s;
    p.z = b.z + nx * s + nz * c;
  }
  for (const c of POSTS) {
    if (y + 1.6 < c.y0 || y + 0.45 > c.y1) continue;
    const dx = p.x - c.x,
      dz = p.z - c.z,
      d = Math.hypot(dx, dz),
      m = c.r + r;
    if (d >= m) continue;
    p.x = c.x + (dx / (d || 1)) * m;
    p.z = c.z + (dz / (d || 1)) * m;
  }
}

// ——— supplies, echoes, the sled's beacons ———
export const SUPPLIES = [
  { id: "water", x: -25.5, z: -42.5, name: "Water skins" },
  { id: "cell", x: -37.5, z: 34.5, name: "Helion cell" },
  { id: "salve", x: 33, z: -21.5, name: "Field salve" },
] as const;
export const ECHOES = [
  { id: "helm", x: -9, z: -21, name: "Courier's helmet" },
  { id: "hand", x: -70, z: -268, name: "Stone hand" },
  { id: "sun", x: 30, z: -444.5, name: "The broken sun" },
] as const;
/** Beacons of The Moving Horizon, from the caravan camp to the well. */
export const GATES: { x: number; z: number; h: number }[] = (() => {
  const out: { x: number; z: number; h: number }[] = [];
  const at = (k: number) => ({ x: 900 + 2390 * k + 60 * Math.sin(k * 9), z: 520 + 850 * k * k + 130 * Math.sin(k * 11) * (1 - k * k) });
  const n = 13;
  for (let i = 1; i <= n; i++) {
    const a = at((i - 0.35) / n),
      b = at(i / n);
    out.push({ x: b.x, z: b.z, h: Math.atan2(b.x - a.x, -(b.z - a.z)) });
  }
  return out;
})();
export const SLED_START = { x: 900, z: 520, h: Math.atan2(GATES[0].x - 900, -(GATES[0].z - 520)) };
/** Standing stones along the sled run (x, z, radius). */
export const STONES: [number, number, number][] = GATES.slice(0, -1).flatMap((g, i) => {
  const n = GATES[i + 1],
    side = i % 2 ? 1 : -1,
    mx = (g.x + n.x) / 2,
    mz = (g.z + n.z) / 2,
    nx = Math.cos(g.h),
    nz = Math.sin(g.h);
  const o = 9 + hash(i, 7, 9) * 16;
  return [[mx + nx * o * side, mz + nz * o * side, 2.6 + hash(i, 3, 2) * 2.4], [g.x - nx * 34 * side, g.z - nz * 34 * side, 3.4]] as [number, number, number][];
});

// ——— the Sahrakai's body ———
export const WORM = { length: 230, joints: 17, half: 9.5 };
/**
 * End of From the Ashes: the creature's path, t seconds after the ground starts to shake. It
 * comes from the south-east, passes the temple, turns, takes the wreck from below and falls
 * back toward the temple.
 */
export function finaleHead(t: number): V3 {
  const path: [number, number, number, number][] = [
    [0, 330, -120, -16], [5, 190, -330, -14], [8, 85, -452, -13.5], [10.5, -40, -430, -14], [14, -110, -230, -15], [17.6, -62, 40, -20],
    [20.5, -6, 40, -22], [22, 0, 4, 26], [23.8, 0, -34, 92], [25.8, -4, -104, 84], [28, -8, -176, 8], [30, -12, -232, -28], [36, -20, -420, -44],
  ];
  let i = 1;
  while (i < path.length - 1 && path[i][0] < t) i++;
  const p0 = path[Math.max(0, i - 2)],
    p1 = path[i - 1],
    p2 = path[i],
    p3 = path[Math.min(path.length - 1, i + 1)];
  const k = clamp((t - p1[0]) / (p2[0] - p1[0]), 0, 1);
  const c = (n: 1 | 2 | 3) => {
    const m1 = ((p2[n] - p0[n]) / Math.max(0.1, p2[0] - p0[0])) * (p2[0] - p1[0]),
      m2 = ((p3[n] - p1[n]) / Math.max(0.1, p3[0] - p1[0])) * (p2[0] - p1[0]);
    const k2 = k * k,
      k3 = k2 * k;
    return (2 * k3 - 3 * k2 + 1) * p1[n] + (k3 - 2 * k2 + k) * m1 + (-2 * k3 + 3 * k2) * p2[n] + (k3 - k2) * m2;
  };
  const x = c(1),
    z = c(2);
  return [x, height(x, z) + c(3), z];
}
/** Joints from head to tail along a path of past head positions (newest first). */
export function trailSpine(trail: V3[], n = WORM.joints, length = WORM.length): V3[] {
  const out: V3[] = [trail[0]];
  const gap = length / (n - 1);
  let need = gap,
    i = 0;
  let a = trail[0];
  while (out.length < n && i < trail.length - 1) {
    const b = trail[i + 1],
      d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (d >= need) {
      const k = need / d;
      a = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
      out.push(a);
      need = gap;
    } else {
      need -= d;
      a = b;
      i++;
    }
  }
  // Not enough past yet: run the tail straight back.
  while (out.length < n) {
    const p = out[out.length - 1],
      q = out.length > 1 ? out[out.length - 2] : ([p[0], p[1], p[2] - 1] as V3);
    const d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) || 1;
    out.push([p[0] + ((p[0] - q[0]) / d) * gap, p[1] + ((p[1] - q[1]) / d) * gap, p[2] + ((p[2] - q[2]) / d) * gap]);
  }
  return out;
}
export function finaleSpine(t: number): V3[] {
  const trail: V3[] = [];
  for (let i = 0; i < 90; i++) trail.push(finaleHead(Math.max(0, t - i * 0.16)));
  // Before its path begins the creature is already long: extend from the start.
  const s: V3 = finaleHead(0);
  const n: V3 = finaleHead(0.4);
  const d = Math.hypot(n[0] - s[0], n[2] - s[2]) || 1;
  for (let i = 1; i < 26; i++) trail.push([s[0] - ((n[0] - s[0]) / d) * i * 10, s[1] - 2, s[2] - ((n[2] - s[2]) / d) * i * 10]);
  return trailSpine(trail);
}
export const headingGap = (a: number, b: number) => Math.abs(wrap(a - b));

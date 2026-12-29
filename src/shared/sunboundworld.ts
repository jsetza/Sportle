/**
 * Veyra: one height function used by the server (walking, collisions), the display (placing
 * things) and, as generated GLSL, the graphics card (the dunes you see). Integer hashing makes
 * the noise the same everywhere. Also the landmarks, what blocks you, and the ride's route.
 */
import { clamp, smooth, wrap, type V3 } from "./sunbound.ts";
import { ALL_MIRRORS, FIELD, GREAT, TOWER, WAGON, WAGONS } from "./sunboundfield.ts";
import { AT, DIVE, PLACES, type Place } from "./sunboundplaces.ts";
import { SHORE, shoreGround } from "./sunboundshore.ts";
import { SPIRE_HERE } from "./sunboundspire.ts";
import { FILLED } from "./sunboundfilled.ts";
import { landAt } from "./sunboundshore.ts";
import { HULL_SOLIDS, WRECK_HIGH, standsThere, wreckedThere } from "./sunboundfleet.ts";
import { TEETH, TOOTH, toothGone } from "./sunboundwrath.ts";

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
  cityAt = ridePoint(5250),
  saelAt = ridePoint(3760, 195);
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
  site("thal", -2100, 760, 26, 70, 3),
  site("toll", 2350, -620, 52, 80, 2),
  { id: "crest", x: crest.x, z: crest.z, r: 40, fall: 330, level: 62 },
  { id: "city", x: cityAt.x, z: cityAt.z, r: 520, fall: 620, level: -6 },
  // After the crest, so its long slope doesn't tilt the battlefield.
  { id: "sael", x: Math.round(saelAt.x), z: Math.round(saelAt.z), r: 62, fall: 60, level: 6 },
  site("field", FIELD.x, FIELD.z, FIELD.r, FIELD.fall, -2),
];
// The later missions' places. The siege is laid on the ground Karn Obol already stands on.
for (const p of PLACES) if (p.r) SITES.push(p.id === "obol" ? { id: p.id, x: p.x, z: p.z, r: p.r, fall: p.fall, level: SITES.find((s) => s.id === "karn")!.level } : site(p.id, p.x, p.z, p.r, p.fall, p.lift));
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
  // Orris has ground of its own. The shader below never draws it, so it has no twin there.
  if (x > SHORE.x - SHORE.hx) {
    const h = shoreGround(x, z);
    if (h !== null) return h;
  }
  let h = wild(x, z);
  for (const s of SITES) {
    const dx = x - s.x,
      dz = z - s.z,
      far = s.r + s.fall;
    if (dx > far || dx < -far || dz > far || dz < -far) continue;
    const d = Math.hypot(dx, dz);
    if (d < far) h += (s.level - h) * (1 - smooth(s.r, s.r + s.fall, d));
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
export type Post = { x: number; z: number; r: number; y0: number; y1: number; id?: string };
/** A floor turned by `yaw`; its height runs from ya (local -z end) to yb. */
export type Floor = { x: number; z: number; w: number; d: number; yaw: number; ya: number; yb: number };
export const WRECK = { y: siteAt("wreck").level + 0.55, half: 2.5, front: -13, back: 10.5 };
export const TEMPLE = { x: 30, z: -430, y: siteAt("temple").level + 2.4, w: 46, d: 38, stairs: 9, arena: 15 };
export const YARD = { x: -900, z: 600, y: siteAt("yard").level + 0.35, r: 15 };
/** The Thalari ring: the same platform the player remembers training on, out among the old stones. */
export const THAL = { x: -2100, z: 760, y: siteAt("thal").level + 0.35, r: 15 };
/** Oath stones on the way to it, and the line each wants cut (radians on screen). */
export const SLABS: { id: string; x: number; z: number; h: number; line: number }[] = [
  { id: "slab0", x: -2046, z: 902, h: 0, line: 0 },
  { id: "slab1", x: -2166, z: 862, h: 0, line: Math.PI / 2 },
  { id: "slab2", x: -2092, z: 806, h: 0, line: Math.PI / 4 },
];
/** Dray's Toll: a walled tollhouse. Everything is [x, z, width, depth, height] from its centre. */
export const TOLL = { x: 2350, z: -620, y: siteAt("toll").level, terrace: 2.4 };
export const TOLL_WALLS: [number, number, number, number, number][] = [
  [-18, 28, 28, 1.6, 5], [18, 28, 28, 1.6, 5], [-32, 0, 1.6, 57.6, 5], [0, -28, 65.6, 1.6, 5], [32, -13, 1.6, 30, 5], [32, 18.8, 1.6, 20, 5],
  // Barracks, the corner tower, cell dividers.
  [-21, 4, 13, 20, 4.6], [-26, -22, 10, 10, 15], [26, -22, 11, 0.9, 3.4], [26, -15, 11, 0.9, 3.4], [26, -8, 11, 0.9, 3.4], [26, -1, 11, 0.9, 3.4],
];
/** Crates and carts to stay behind. */
export const TOLL_COVER: [number, number, number, number, number][] = [[9, 15, 3.4, 2.2, 1.9], [-7, 17, 2.4, 3, 1.9], [13, 3, 2.4, 3.4, 1.9], [-9, 1, 3.2, 2.4, 1.9], [3, -5, 3.6, 2, 1.9], [22, 12, 3, 3, 2.1]];
export const TOLL_LAMPS: [number, number][] = [[6, 22], [-11, 11], [14, -6], [-14, -11]];
export const LAMP_REACH = 9;
/** Chained doors of the three cells. */
export const TOLL_CELLS = [0, 1, 2].map((i) => ({ id: "cell" + i, x: TOLL.x + 20.4, z: TOLL.z - 18.5 + i * 7 }));
export const TERRACE = { x: TOLL.x - 5, z: TOLL.z - 20.5, w: 24, d: 13 };
/** Sael Gate: the Throne's line before the city, and its three banners. */
export const SAEL = { x: siteAt("sael").x, z: siteAt("sael").z, y: siteAt("sael").level, arena: 17 };
export const BANNERS = [
  { id: "ban0", x: SAEL.x + 30, z: SAEL.z + 22 },
  { id: "ban1", x: SAEL.x + 6, z: SAEL.z - 30 },
  { id: "ban2", x: SAEL.x - 26, z: SAEL.z + 6 },
] as const;
export const BANNER_REACH = 8;
export const SAEL_WALLS: [number, number, number, number, number][] = [
  [-52, 26, 5, 38, 13], [-52, -26, 5, 38, 13], [38, 10, 1.4, 9, 1.5], [22, 32, 10, 1.4, 1.5], [16, -20, 1.4, 9, 1.5], [-3, -36, 9, 1.4, 1.5], [-14, 14, 8, 1.4, 1.5], [-20, -8, 1.4, 8, 1.5], [46, -14, 9, 1.4, 1.5],
];
/** On the way there: harpoon pylons to steer round, and the thin part of the wall. */
export const PYLONS: [number, number, number][] = [[3130, 24, 9], [3240, -30, 9], [3330, 44, 9], [3350, -6, 9], [3450, 14, 9], [3470, -52, 9]];
export const LINE = { from: 3010, s: 3600, gap: -34, half: 17 };
/** The Field of Mirrors, stood on the ground: its middle, and the eye on its tower. */
export const FLATS = { x: FIELD.x, z: FIELD.z, y: siteAt("field").level };
export const EYE_AT: V3 = [FIELD.x + TOWER.x, FLATS.y + TOWER.eye, FIELD.z + TOWER.z];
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
/**
 * Things that are only there in some missions carry a name starting with "@"; everything else
 * with a name is gone once the mission has a prop called that. One rule for walking, shots, sight
 * and the camera, so nothing drawn can be walked through and nothing hidden can stop you.
 */
const HERE: Record<string, (mission: string, stage: string, props: Readonly<Record<string, number>>) => boolean> = {
  "@wreck": (m, s, p) => m === "ashes" && !p.gone && s !== "fall",
  "@ashes": (m) => m === "ashes",
  "@campsled": (m, s) => m !== "horizon" || s === "mount",
  "@wellsled": (m, s) => m === "horizon" && s === "arrive",
  "@road": (m) => m === "horizon",
  "@dive": (m) => m === "descent",
  "@drum": (m, _s, p) => m !== "back" || !!p.drum,
  "@war": (m) => m === "banners",
  "@weak": (m, _s, p) => m === "banners" && !p.wall,
  "@karn": (m) => AT[m] !== "obol",
  "@shelves": (m, s) => m === "ashes" && s !== "fall",
  "@teshin": (m) => m === "horizon",
  "@cliffs": (m) => m === "master",
  "@gorge": (m) => m === "shadow",
  "@cart": (m, s) => m === "mirrors" && s !== "dusk",
  "@courts": (m) => m === "banners",
  "@deed": (m, s, p) => m === "r_line" && s === "after" && (p.end ?? 9) < 2,
  "@kidrail": (m) => m === "r_line",
  "@forty": (m, s, p) => m === "r_line" && s === "after" && p.end === 3,
  ...SPIRE_HERE,
};
for (const o of FILLED) if (o[6]) HERE["@in:" + o[6]] = (m) => m === o[6];
for (const n of new Set(HULL_SOLIDS.map((h) => h.n))) (HERE["@hull" + n] = (m, _s, p) => standsThere(n, m, p)), (HERE["@burnt" + n] = (m, _s, p) => wreckedThere(n, m, p));
const landing = (m: string) => m === "r_shore" || m === "r_drop";
TEETH.forEach((_, i) => { HERE["@tooth" + i] = (m, _s, p) => landing(m) && !toothGone(p, i); HERE["@rest" + i] = (m, _s, p) => landing(m) && toothGone(p, i); });
export type Gone = (id: string) => boolean;
export const goneFrom = (g: { mission: string; stage: string; props: Readonly<Record<string, number>> }): Gone => (id) => (id[0] === "@" ? !(HERE[id]?.(g.mission, g.stage, g.props) ?? true) : !!g.props[id]);
/** A thing's own measurements, turned with it, as solids in the world: [x, z, width, depth, height]. */
type Lump = readonly [number, number, number, number, number];
function lumps(x: number, z: number, yaw: number, list: readonly Lump[], id?: string, y = height(x, z)): Box[] {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return list.map(([lx, lz, w, d, h]) => ({ x: x + lx * c - lz * s, z: z + lx * s + lz * c, w, d, yaw, y0: y - 3, y1: y + h, ...(id ? { id } : {}) }));
}
/** A rock as drawn is longer than it is wide, and leans in as it rises. */
const rock = (x: number, z: number, yaw: number, size: number): Box => lumps(x, z, yaw, [[-0.03 * size, 0, 1.86 * size, 1.3 * size, 2.4 * size]])[0];
/** The great dead: how the ribs that still stand come out of the sand. */
export const CARCASSES = [[520, -900, 0.6], [-1500, -300, 2.1], [2100, 200, 1.2], [-300, 1700, 0.2], [2600, 2100, 2.8], [-2600, -2600, 1]] as const;
const RIB_FEET = [[-8, 52], [-14, 38], [-18, 24], [-20.4, 10], [-21.6, -4], [-20.6, -18], [-17.8, -32], [-14, -46], [-8.4, -60]] as const;
export const TENTS = [[-17, 12, 0.3, 1.2], [-25, 2, 1.4, 1], [-12, 22, 2.5, 1.1], [-27, 18, 4, 1.3]] as const;
/** Where people live, on the way through (sunboundlives.ts draws them): the homes round Teshin's well, [x, up, z, width, height, turn], and the flat hills beyond. */
export const TESHIN = { face: (110 * Math.PI) / 180, deep: 6.5 };
export const TESHIN_HOMES: readonly (readonly [number, number, number, number, number, number])[] = [0, 1, 2].flatMap((j) => {
  const n = 11 + j * 3,
    part = (i: number, k: number) => { const v = Math.sin((j * 40 + i) * 12.9 + k * 78.2) * 43758.5453; return v - Math.floor(v); };
  return Array.from({ length: n }, (_, i) => {
    const a = 2 + (i / (n - 1)) * 2.9 + (part(i, 1) - 0.5) * 0.06,
      far = 42 + j * 14;
    return [Math.sin(a) * far, j * 2.9 - 2.2, Math.cos(a) * far, 6 + part(i, 2) * 3.5, 5 + part(i, 3) * 2.4, a] as const;
  });
});
export const MESAS = [[1560, 470, 0.5, 1.1], [1700, 730, 2, 1], [2060, 480, 1.1, 1.3], [1900, 820, 3, 0.9], [2560, 780, 0.2, 1.2], [1330, 860, 4, 1.1]] as const;
export const BOXES: Box[] = [
  { id: "@wreck", x: -2.95, z: -1.2, w: 0.7, d: 23.6, yaw: 0, y0: wy - 2, y1: wy + 4 },
  { id: "@wreck", x: 2.95, z: -1.2, w: 0.7, d: 23.6, yaw: 0, y0: wy - 2, y1: wy + 4 },
  { id: "@wreck", x: 0, z: 11, w: 6, d: 0.8, yaw: 0, y0: wy - 2, y1: wy + 4 },
  ...OBSTACLES.map((o) => ({ id: o.id, x: 0, z: o.z, w: 5.4, d: 0.5, yaw: 0, y0: wy - 1, y1: wy + 4 })),
  // Consoles inside the hull.
  { id: "@wreck", x: -1.9, z: 6.4, w: 1.1, d: 2, yaw: 0, y0: wy, y1: wy + 1.2 },
  { id: "@wreck", x: 1.95, z: -1.6, w: 1, d: 2.4, yaw: 0, y0: wy, y1: wy + 1.5 },
  // Outside: engine, wing root, cargo pod.
  { id: "@ashes", x: -44, z: 30, w: 9, d: 15, yaw: 0.5, y0: -99, y1: 99 },
  { id: "@ashes", x: 39.8, z: -28.7, w: 25.8, d: 3.6, yaw: -0.35, y0: -99, y1: 99 },
  { id: "@ashes", x: -30, z: -47, w: 5, d: 9, yaw: 0.9, y0: -99, y1: 99 },
  ...TOLL_WALLS.map(([x, z, w, d, h]) => ({ x: TOLL.x + x, z: TOLL.z + z, w, d, yaw: 0, y0: TOLL.y - 4, y1: TOLL.y + h })),
  ...TOLL_COVER.map(([x, z, w, d, h]) => ({ x: TOLL.x + x, z: TOLL.z + z, w, d, yaw: 0, y0: TOLL.y - 1, y1: TOLL.y + h })),
  ...TOLL_CELLS.map((c) => ({ id: c.id, x: c.x, z: c.z, w: 0.5, d: 6.2, yaw: 0, y0: TOLL.y - 1, y1: TOLL.y + 3.4 })),
  { ...TERRACE, yaw: 0, y0: TOLL.y - 2, y1: TOLL.y + TOLL.terrace - 0.1 },
  ...SAEL_WALLS.map(([x, z, w, d, h]) => ({ x: SAEL.x + x, z: SAEL.z + z, w, d, yaw: 0, y0: SAEL.y - 4, y1: SAEL.y + h })),
  // Temple: back wall and the broken sun's base.
  { x: TEMPLE.x, z: TEMPLE.z - 17.6, w: 34, d: 2.4, yaw: 0, y0: ty - 3, y1: ty + 9 },
  // The platform itself: from the sand beside it, it is a wall. Then what has fallen on it.
  { x: TEMPLE.x, z: TEMPLE.z, w: TEMPLE.w, d: TEMPLE.d, yaw: 0, y0: ty - 6, y1: ty - 0.5 },
  { x: TEMPLE.x, z: TEMPLE.z + 20.5, w: 15, d: 3, yaw: 0, y0: ty - 6, y1: ty - 1.35 },
  { x: TEMPLE.x, z: TEMPLE.z + 23.5, w: 15, d: 3, yaw: 0, y0: ty - 6, y1: ty - 2.2 },
  ...lumps(TEMPLE.x, TEMPLE.z, 0, [[19.6, 2, 4.4, 8.9, 1.3], [17, -11.3, 7.5, 4.8, 5], [-16.5, 4.3, 4.2, 6.3, 4]], undefined, ty),
  // The gate's fallen blocks.
  ...lumps(40, -190, 0, [[12.6, 0, 8.7, 9.4, 30], [-11.8, 0, 8.7, 9.4, 30], [-0.1, -0.1, 3.2, 4.2, 1.8], [1.3, 11.4, 3.8, 3.6, 2], [1.2, -4.8, 3.8, 3.6, 1.4], [-11.9, 8.1, 3.9, 3.8, 1.9], [-9.7, 11.7, 3.8, 3.2, 2.2], [-2.2, 7.3, 3.6, 3.1, 2], [6.4, 5.4, 1.4, 1.9, 1.2]]),
  // The stone hand, and the colossus it fell from.
  ...lumps(-66, -276, 0, [[-0.6, -0.4, 9.6, 11.4, 4]]),
  ...lumps(-88, -292, Math.PI * 0.86, [[0, 0.4, 22, 17, 40]]),
  // The ring's standing stones.
  ...lumps(THAL.x, THAL.z, 0, [[21.1, 3.2, 1.8, 3.6, 6], [20, -9, 2.3, 3.1, 6], [11.1, -17, 3.4, 2.8, 6], [15.7, 13.8, 2.9, 3.1, 6], [0.1, -22.5, 3.4, 1.3, 6], [-18.8, -8.8, 2.3, 3.4, 6], [-20.5, 2.8, 1.6, 2.8, 6], [-16.2, 13.9, 2.4, 2.6, 6], [-11.8, -18.6, 2.8, 2.4, 6]]),
  // Sael Gate's crates.
  ...lumps(SAEL.x, SAEL.z, 0, [[3.9, 44.1, 4.2, 3.7, 1.4], [26.9, -23.9, 3.8, 4.2, 1.4], [-33.9, 28.1, 4.2, 3.6, 1.4]], undefined, SAEL.y),
  // The caravan camp: tents, crates, the waiting sled.
  ...TENTS.flatMap(([x, z, a, s]) => lumps(siteAt("camp").x + x, siteAt("camp").z + z, -a, [[0, 0.1, 6 * s, 6.2 * s, 3.4 * s]])),
  ...lumps(siteAt("camp").x - 6, siteAt("camp").z + 1, -0.5, [[0, 0, 3.3, 3.3, 1.5]]),
  // The well's shelters.
  ...lumps(siteAt("well").x, siteAt("well").z, 0, [[-20.9, 8.8, 6.4, 5.6, 4], [-9.7, 14.6, 6, 6, 4], [18.2, -10.6, 5.3, 5.6, 4], [14.6, 11.6, 5.4, 5.4, 4], [22, 1.6, 6, 6.6, 4], [-3.7, -23.2, 6.4, 5.8, 4], [-23.1, -5, 7, 7.8, 4], [8.6, -18.1, 7.3, 7, 4], [-11.9, -12.6, 5.6, 5.6, 4]]),
  // Where people live: the shelves by the wreck, the homes round the well, the Stones' cliff, the gorge below the toll, Sael Ombra's courts.
  ...lumps(-95, -120, (142 * Math.PI) / 180, [[-45, 12, 64, 27, 26], [44, 13, 60, 25, 24], [-58, -8, 74, 19, 16]], "@shelves"),
  ...TESHIN_HOMES.flatMap(([x, up, z, w, h, a]) => {
    const { x: X, z: Z } = siteAt("well"),
      c = Math.cos(TESHIN.face),
      s = Math.sin(TESHIN.face),
      y = height(X, Z) + up;
    return { id: "@teshin", x: X + x * c - z * s, z: Z + x * s + z * c, w, d: TESHIN.deep, yaw: TESHIN.face - a, y0: y - 6, y1: y + h };
  }),
  ...MESAS.flatMap(([x, z, a, s]) => lumps(x, z, a, [[0, 0, 88 * s, 46 * s, 30 * s], [0, 0, 52 * s, 66 * s, 30 * s]], "@road")),
  ...lumps(-2110, 690, Math.PI, [[-47.5, 12, 29, 24, 27], [-16.5, 10.5, 25, 23, 27], [13, 12, 26, 24, 27], [45.5, 13, 29, 24, 27]], "@cliffs"),
  ...lumps(TOLL.x, -500, 0, [[0, 10.5, 116, 24, 26]], "@gorge"),
  ...lumps(FIELD.x - 26, FIELD.z + 163, Math.PI / 3, [[0, 0, 1.3, 2.1, 2]], "@cart"),
  ...lumps(SAEL.x - 45, SAEL.z + 30, Math.PI / 3, [[0, 0, 2.5, 2.5, 2.4]], "@courts"),
  ...lumps(SAEL.x + 20, SAEL.z - 52, (200 * Math.PI) / 180, [[0, 0, 3.4, 2.8, 9]], "@courts"),
  ...lumps(SAEL.x + 50, SAEL.z - 20, (250 * Math.PI) / 180, [[0, 2.6, 7, 0.5, 4], [-3.3, 0, 0.5, 5, 3.4], [3.3, 1.2, 0.5, 2.6, 1.8]], "@courts"),
  // Karn Obol from afar, and the city: nobody walks into a painting.
  ...lumps(siteAt("karn").x, siteAt("karn").z, -2.55, [[0, 0, 560, 330, 60]], "@karn"),
  ...lumps(ridePoint(0).x + 1.8, ridePoint(0).z + 1.5, -0.5, [[0, 0, 3, 1.6, 9]]),
  // The Throne's wall across the ride, and the thin part of it.
  ...Array.from({ length: 17 }, (_, i) => i - 8).filter((i) => i).flatMap((i) => {
    const q = ridePoint(LINE.s, LINE.gap + Math.sign(i) * (LINE.half + 12) + (i < 0 ? i + 1 : i) * 24);
    return lumps(q.x, q.z, q.h, [[0, -0.2, 24, 9, 12]], "@war");
  }),
  ...[ridePoint(LINE.s, LINE.gap)].flatMap((q) => lumps(q.x, q.z, q.h, [[0, 0, 34, 5, 9]], "@weak")),
  ...RIDE_ROCKS.map(([s, o, r], i) => {
    const q = ridePoint(s, o);
    return rock(q.x, q.z, -i * 2.3, r * 0.95);
  }),
  // The Field of Mirrors: glass that can be broken, three that can't, burnt wagons, the tower's foot.
  ...[...ALL_MIRRORS, ...GREAT].map((m) => {
    const y = height(FIELD.x + m.x, FIELD.z + m.z);
    return { id: m.id, x: FIELD.x + m.x, z: FIELD.z + m.z, w: m.w, d: 0.5, yaw: m.yaw, y0: y - 1, y1: y + m.h + 0.35 };
  }),
  ...WAGONS.map(([x, z, yaw], i) => {
    const y = height(FIELD.x + x, FIELD.z + z);
    return { id: "wagon" + i, x: FIELD.x + x, z: FIELD.z + z, w: WAGON.w, d: WAGON.d, yaw, y0: y - 2, y1: y + WAGON.h };
  }),
  { x: EYE_AT[0], z: EYE_AT[2], w: TOWER.w, d: TOWER.w, yaw: 0, y0: FLATS.y - 3, y1: FLATS.y + TOWER.h },
];
export const POSTS: Post[] = [
  ...COLUMNS.map(([x, z]) => ({ x, z, r: 1.15, y0: ty - 3, y1: ty + 12 })),
  { x: siteAt("well").x, z: siteAt("well").z, r: 2.7, y0: -99, y1: 99 },
  { x: siteAt("drum").x, z: siteAt("drum").z, r: 0.6, y0: -99, y1: siteAt("drum").level + 1.3, id: "@drum" },
  { x: siteAt("city").x, z: siteAt("city").z, r: 400, y0: -99, y1: 400 },
  // Four pillars at the corners of each training floor, and the lamps by the temple steps.
  ...[YARD, THAL].flatMap((p) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ({ x: p.x + a * 10.05, z: p.z + b * 10.05, r: 0.95, y0: p.y - 2, y1: p.y + 5 }))),
  ...[-9.5, 9.5].map((x) => ({ x: TEMPLE.x + x, z: TEMPLE.z + 14.5, r: 0.95, y0: ty - 3, y1: ty + 1.5 })),
  ...CARCASSES.flatMap(([x, z, a]) => RIB_FEET.map(([u, w]) => ({ x: x + u * Math.cos(a) + w * Math.sin(a), z: z - u * Math.sin(a) + w * Math.cos(a), r: 1.15, y0: -99, y1: 99 }))),
  ...PYLONS.map(([s, o]) => ({ ...(({ x, z }) => ({ x, z }))(ridePoint(s, o)), r: 7.4, y0: -99, y1: 99, id: "@war" })),
  ...SLABS.map((s) => ({ x: s.x, z: s.z, r: 0.95, y0: -99, y1: 99 })),
  ...TOLL_LAMPS.map(([x, z]) => ({ x: TOLL.x + x, z: TOLL.z + z, r: 0.3, y0: TOLL.y - 1, y1: TOLL.y + 4 })),
  ...BANNERS.map((b) => ({ x: b.x, z: b.z, r: 0.5, y0: SAEL.y - 1, y1: SAEL.y + 9 })),
];
export const FLOORS: Floor[] = [
  { x: 0, z: -1.2, w: 5.6, d: 24.4, yaw: 0, ya: wy, yb: wy },
  { x: 0, z: -15.4, w: 5, d: 4.4, yaw: 0, ya: wy - 0.6, yb: wy },
  { x: TEMPLE.x, z: TEMPLE.z, w: TEMPLE.w, d: TEMPLE.d, yaw: 0, ya: ty, yb: ty },
  { x: TEMPLE.x, z: TEMPLE.z + TEMPLE.d / 2 + TEMPLE.stairs / 2, w: 15, d: TEMPLE.stairs, yaw: 0, ya: ty, yb: ty - 2.5 },
  { x: YARD.x, z: YARD.z, w: 27, d: 27, yaw: 0, ya: YARD.y, yb: YARD.y },
  { x: THAL.x, z: THAL.z, w: 27, d: 27, yaw: 0, ya: THAL.y, yb: THAL.y },
  { ...TERRACE, yaw: 0, ya: TOLL.y + TOLL.terrace, yb: TOLL.y + TOLL.terrace },
  { x: TERRACE.x, z: TERRACE.z + TERRACE.d / 2 + 2.5, w: 6, d: 5, yaw: 0, ya: TOLL.y + TOLL.terrace, yb: TOLL.y },
  // The walk along the top of the two great walls at Sael Gate.
  ...SAEL_WALLS.slice(0, 2).map(([x, z, w, d, h]) => ({ x: SAEL.x + x, z: SAEL.z + z, w, d, yaw: 0, ya: SAEL.y + h, yb: SAEL.y + h })),
];
/** Where a later mission's place stands: its middle, and the height everything in it is measured from. */
export type Stand = Place & { gy: number };
const STANDS = new Map<string, Stand>(PLACES.map((p) => [p.id, { ...p, gy: p.gy ?? (p.r ? siteAt(p.id).level : Math.round(wild(p.x, p.z) * 100) / 100) + p.up }]));
export const standAt = (id: string) => STANDS.get(id)!;
/** The place a mission is fought over, or undefined for the first ones. */
export const standOf = (mission: string) => STANDS.get(AT[mission] ?? "");
for (const p of STANDS.values()) {
  // Under a ramp is solid: nobody walks in beneath it.
  if (!p.up) for (const f of p.floors) if (f.y !== f.y2) {
    const n = Math.ceil(f.d);
    for (let i = 0; i < n; i++) {
      const a = f.y + (f.y2 - f.y) * (i / n),
        b = f.y + (f.y2 - f.y) * ((i + 1) / n);
      BOXES.push({ x: p.x + f.x, z: p.z + f.z + f.d * ((i + 0.5) / n - 0.5), w: f.w - 0.1, d: f.d / n, yaw: 0, y0: p.gy - 2, y1: p.gy + Math.min(a, b) - 0.12 });
    }
  }
  for (const b of p.boxes) BOXES.push({ x: p.x + b.x, z: p.z + b.z, w: b.w, d: b.d, yaw: b.yaw, y0: p.gy + b.y - (b.y ? 0 : 2), y1: p.gy + b.y + b.h, ...(b.id ? { id: b.id } : {}) });
  for (const c of p.posts) POSTS.push({ x: p.x + c.x, z: p.z + c.z, r: c.r, y0: p.gy - 2, y1: p.gy + c.h });
  for (const f of p.floors) FLOORS.push({ x: p.x + f.x, z: p.z + f.z, w: f.w, d: f.d, yaw: 0, ya: p.gy + f.y, yb: p.gy + f.y2 });
}
for (const [x, z, w, d, y0, y1, only] of FILLED) BOXES.push({ x, z, w, d, yaw: 0, y0, y1, ...(only ? { id: "@in:" + only } : {}) });
for (const h of HULL_SOLIDS) BOXES.push({ x: SHORE.x + h.x, z: SHORE.z + h.z, w: h.w, d: h.d, yaw: h.yaw, y0: h.y0, y1: h.y1, id: "@hull" + h.n });
// Burnt out, the lower half of her still stands there.
for (const h of HULL_SOLIDS) BOXES.push({ x: SHORE.x + h.x, z: SHORE.z + h.z, w: h.w, d: h.d, yaw: h.yaw, y0: h.y0, y1: Math.min(h.y1, h.y0 + 2 + WRECK_HIGH), id: "@burnt" + h.n });
TEETH.forEach(([x, z, yaw], i) => { const y = landAt(x, z); for (const [id, w, d, h] of [["@tooth", TOOTH.w, TOOTH.d, TOOTH.h], ["@rest", TOOTH.w + 0.5, TOOTH.d + 0.7, TOOTH.rest]] as const) BOXES.push({ x: SHORE.x + x, z: SHORE.z + z, w, d, yaw, y0: y - 2, y1: y + h, id: id + i }); });
/** What is close to a spot, so a step only has to be checked against its neighbours. */
type Near = { boxes: Box[]; posts: Post[]; floors: Floor[] };
const CELL = 24,
  NONE: Near = { boxes: [], posts: [], floors: [] },
  cells = new Map<number, Near>();
const key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
function file<T extends { x: number; z: number }>(list: T[], kind: keyof Near, reach: (o: T) => number) {
  for (const o of list) {
    const q = reach(o) + 1.5;
    for (let i = Math.floor((o.x - q) / CELL); i <= Math.floor((o.x + q) / CELL); i++)
      for (let j = Math.floor((o.z - q) / CELL); j <= Math.floor((o.z + q) / CELL); j++) {
        let c = cells.get(key(i, j));
        if (!c) cells.set(key(i, j), (c = { boxes: [], posts: [], floors: [] }));
        (c[kind] as unknown as T[]).push(o);
      }
  }
}
file(BOXES, "boxes", (b) => Math.hypot(b.w, b.d) / 2);
file(POSTS, "posts", (p) => p.r);
file(FLOORS, "floors", (f) => Math.hypot(f.w, f.d) / 2);
const near = (x: number, z: number) => cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? NONE;
/**
 * The nearest wall or pillar on a short line, or null: what `castWorld` finds, asked only of what
 * is filed close by. For the hundreds of small things that fly about every moment.
 */
export function stoneOn(from: V3, dir: V3, far: number, gone: (id: string) => boolean): number | null {
  let best = far, last: Near | null = null;
  const flat = dir[0] * dir[0] + dir[2] * dir[2];
  for (let s = 0; ; s = Math.min(far, s + CELL / 2)) {
    const c = near(from[0] + dir[0] * s, from[2] + dir[2] * s);
    if (c !== last) {
      last = c;
      for (const b of c.boxes) {
        const r = Math.hypot(b.w, b.d) / 2 + best;
        if (Math.abs(b.x - from[0]) > r || Math.abs(b.z - from[2]) > r || from[1] - best > b.y1 || from[1] + best < b.y0 || (b.id && gone(b.id))) continue;
        const t = boxHit(b, from, dir);
        if (t < best) best = t;
      }
      if (flat > 1e-6) for (const p of c.posts) {
        const ox = from[0] - p.x, oz = from[2] - p.z, b = ox * dir[0] + oz * dir[2], q = b * b - flat * (ox * ox + oz * oz - p.r * p.r);
        if (q < 0) continue;
        const t = (-b - Math.sqrt(q)) / flat, y = from[1] + dir[1] * t;
        if (t > 0 && t < best && y > p.y0 && y < p.y1 && !(p.id && gone(p.id))) best = t;
      }
    }
    if (s >= far) return best < far ? best : null;
  }
}
const local = (b: { x: number; z: number; yaw: number }, x: number, z: number): [number, number] => {
  const c = Math.cos(b.yaw),
    s = Math.sin(b.yaw),
    dx = x - b.x,
    dz = z - b.z;
  return [dx * c + dz * s, -dx * s + dz * c];
};
/** What is underfoot at (x, z) for someone whose feet are at y: floors only count from above. */
/**
 * Feet, one step later. On sand they are on it, never in it: only steps of stone are climbed
 * gradually, and only falling away is eased. Everybody who walks uses this.
 */
export function stand(x: number, z: number, y: number, reach: number, k: number) {
  const g = ground(x, z, y + reach);
  return g > y && g - height(x, z) < 0.01 ? g : y + (g - y) * Math.min(1, k);
}
export function ground(x: number, z: number, y: number) {
  let g = height(x, z);
  for (const fl of near(x, z).floors) {
    const [lx, lz] = local(fl, x, z);
    if (Math.abs(lx) > fl.w / 2 || Math.abs(lz) > fl.d / 2) continue;
    const top = fl.ya + (fl.yb - fl.ya) * (lz / fl.d + 0.5);
    if (top > g && top <= y + 0.75) g = top;
  }
  return g;
}
/** Does a wall stand between two points? Only boxes: dunes are checked by height. */
export function walled(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, gone: (id: string) => boolean) {
  const mx = (x0 + x1) / 2,
    mz = (z0 + z1) / 2,
    reach = Math.hypot(x1 - x0, z1 - z0) / 2;
  for (const b of BOXES) {
    if (Math.hypot(b.x - mx, b.z - mz) > reach + Math.hypot(b.w, b.d) / 2 || (b.id && gone(b.id))) continue;
    // Clip the line against the box in its own frame.
    const [ax, az] = local(b, x0, z0),
      [bx, bz] = local(b, x1, z1);
    let lo = 0,
      hi = 1;
    for (const [p, d, min, max] of [[ax, bx - ax, -b.w / 2, b.w / 2], [az, bz - az, -b.d / 2, b.d / 2], [y0, y1 - y0, b.y0, b.y1]]) {
      if (Math.abs(d) < 1e-6) {
        if (p < min || p > max) hi = -1;
        continue;
      }
      const u = (min - p) / d,
        v = (max - p) / d;
      lo = Math.max(lo, Math.min(u, v));
      hi = Math.min(hi, Math.max(u, v));
    }
    if (lo < hi) return true;
  }
  return false;
}
/**
 * How far a straight line gets before the world stops it (m), and what it met: dunes, or
 * something built. `dir` is a unit vector. Used by shots, thrown things and the aiming mark.
 */
export function castWorld(from: V3, dir: V3, range: number, gone: (id: string) => boolean): { d: number; on: "sand" | "stone" | "" } {
  let best = range,
    on: "sand" | "stone" | "" = "";
  const flat = Math.hypot(dir[0], dir[2]);
  const near = (x: number, z: number, r: number) => {
    // Too far to the side, or behind: skip the exact test.
    const dx = x - from[0],
      dz = z - from[2];
    if (flat < 1e-6) return Math.hypot(dx, dz) < r;
    const t = clamp((dx * dir[0] + dz * dir[2]) / (flat * flat), 0, best);
    return Math.hypot(dx - dir[0] * t, dz - dir[2] * t) < r;
  };
  for (const b of BOXES) {
    if (!near(b.x, b.z, Math.hypot(b.w, b.d) / 2) || (b.id && gone(b.id))) continue;
    // Starting inside one means standing against it: it doesn't count.
    const t = boxHit(b, from, dir);
    if (t < best) {
      best = t;
      on = "stone";
    }
  }
  for (const c of POSTS) {
    if (!near(c.x, c.z, c.r) || flat < 1e-6 || (c.id && gone(c.id))) continue;
    const ox = from[0] - c.x,
      oz = from[2] - c.z,
      a = flat * flat,
      b = ox * dir[0] + oz * dir[2],
      q = b * b - a * (ox * ox + oz * oz - c.r * c.r);
    if (q < 0) continue;
    const t = (-b - Math.sqrt(q)) / a,
      y = from[1] + dir[1] * t;
    if (t > 0 && t < best && y > c.y0 && y < c.y1) {
      best = t;
      on = "stone";
    }
  }
  for (const fl of FLOORS) {
    if (dir[1] > -1e-4 && fl.ya === fl.yb) continue;
    const [ax, az] = local(fl, from[0], from[2]),
      [bx, bz] = local(fl, from[0] + dir[0], from[2] + dir[2]),
      slope = (fl.yb - fl.ya) / fl.d,
      above = from[1] - (fl.ya + (fl.yb - fl.ya) * (az / fl.d + 0.5)),
      fall = dir[1] - slope * (bz - az);
    if (above <= 0 || fall >= 0) continue;
    const t = -above / fall;
    if (t >= best || Math.abs(ax + (bx - ax) * t) > fl.w / 2 || Math.abs(az + (bz - az) * t) > fl.d / 2) continue;
    best = t;
    on = "stone";
  }
  // The dunes: step by how much air there is underneath, then close in on the crossing.
  const clear = (t: number) => from[1] + dir[1] * t - height(from[0] + dir[0] * t, from[2] + dir[2] * t);
  let t = 0,
    c = clear(0);
  if (c <= 0) return { d: best, on };
  while (t < best) {
    const to = Math.min(best, t + clamp(c / (Math.abs(dir[1]) + 1.1), 0.35, 9));
    const next = clear(to);
    if (next <= 0) {
      let lo = t,
        hi = to;
      for (let i = 0; i < 12; i++) {
        const m = (lo + hi) / 2;
        if (clear(m) > 0) lo = m;
        else hi = m;
      }
      return { d: hi, on: "sand" };
    }
    t = to;
    c = next;
  }
  return { d: best, on };
}
// ——— jars of stored sunlight ———
/** The Throne's lamps and field stores: good to fill a Long Noon from, bad to stand beside when one breaks. `when` names a prop that must be done first. */
export type Jar = { id: string; x: number; y: number; z: number; when?: string };
const jar = (id: string, x: number, z: number, y = height(x, z), when?: string): Jar => ({ id, x, y, z, ...(when ? { when } : {}) });
const JARS: Record<string, readonly Jar[]> = {
  ashes: [jar("jar0", 51.5, -84, undefined, "lander"), jar("jar1", 65, -86.5, undefined, "lander")],
  shadow: [jar("jar0", TOLL.x + 0.4, TOLL.z + 36.6), jar("jar1", TOLL.x - 13.2, TOLL.z + 5.6), jar("jar2", TOLL.x + 6.2, TOLL.z - 1.8)],
  banners: ([[20, 15], [34.5, 28], [-0.5, -27], [-9, -19.5], [-31.5, 1.5], [-38, 11]] as const).map(([x, z], i) => jar("jar" + i, SAEL.x + x, SAEL.z + z)),
  training: [jar("jar0", YARD.x + 9, YARD.z - 25)],
};
/** Every jar still whole. `props` is the mission's list of what has been done to it. */
export const jarsIn = (mission: string, props: Readonly<Record<string, number>>) => (JARS[mission] ?? []).filter((j) => !props[j.id] && (!j.when || (props[j.when] ?? 0) >= 0.98));
/** The same with the broken ones, for drawing. */
export const jarsSet = (mission: string, props: Readonly<Record<string, number>>) => (JARS[mission] ?? []).filter((j) => !j.when || (props[j.when] ?? 0) >= 0.98);
export const JAR = { r: 0.34, h: 1.15, burst: 4.4, damage: 62, harm: 26 };
/** Glass discs on poles, past the edge of the training floor: from its centre, and how high. */
export const DISCS: readonly (readonly [number, number, number])[] = [[-9, -20, 2.4], [-3.5, -31, 3.4], [3, -24, 2], [6.5, -42, 4.6], [-14, -52, 5.2]];
export const DISC_R = 0.55;
export const discAt = (i: number): V3 => [YARD.x + DISCS[i][0], height(YARD.x + DISCS[i][0], YARD.z + DISCS[i][1]) + DISCS[i][2], YARD.z + DISCS[i][1]];
/** Clay jugs set out beyond the well: the first thing a Long Noon is pointed at. */
export const JUGS: readonly V3[] = ([[75, 38], [57, 60], [84, 78]] as const).map(([deg, r]) => {
  const w = siteAt("well"),
    x = w.x + Math.sin((deg * Math.PI) / 180) * r,
    z = w.z - Math.cos((deg * Math.PI) / 180) * r;
  return [x, height(x, z) + 1.75, z];
});
/** The gunship over the ride: it holds station ahead, swaying, for as long as the guns stage lasts. */
export function gunshipAt(s: number, off: number, time: number): V3 {
  const p = ridePoint(s + 170 - 55 * smooth(3020, 3200, s), off + 42 * Math.sin(time * 0.5));
  return [p.x, height(p.x, p.z) + 34 + 5 * Math.sin(time * 0.8) + 160 * (1 - smooth(3020, 3180, s)) + 200 * smooth(3850, 3990, s), p.z];
}
/** Does the eye on the tower see someone standing here? Glass, wagons and dunes all give shade. */
export function inLight(x: number, y: number, z: number, gone: (id: string) => boolean) {
  const [ex, ey, ez] = EYE_AT,
    to = y + 1.1;
  if (walled(ex, ey, ez, x, to, z, gone)) return false;
  for (let i = 1; i < 14; i++) {
    const k = i / 14;
    if (height(ex + (x - ex) * k, ez + (z - ez) * k) > ey + (to - ey) * k) return false;
  }
  return true;
}
/** The shade behind everything that gives some, a step out from it, and what gives it. */
export const SHADES: readonly (readonly [number, number, string])[] = [
  ...ALL_MIRRORS.map((m) => [m.x, m.z, 1.5, m.id] as const), ...GREAT.map((m) => [m.x, m.z, 1.9, m.id] as const), ...WAGONS.map(([x, z], i) => [x, z, WAGON.d / 2 + 0.8, "wagon" + i] as const),
].map(([x, z, o, id]) => {
  const n = Math.hypot(x - TOWER.x, z - TOWER.z);
  return [FIELD.x + x + ((x - TOWER.x) / n) * o, FIELD.z + z + ((z - TOWER.z) / n) * o, id] as const;
});
let hops: number[][] | null = null;
const HOP = 34;
/** Nothing in the way of a run, but for the shelter left behind and the one ahead: those are walked round. */
const clearRun = (ax: number, az: number, bx: number, bz: number, a0 = "", b0 = "") => {
  const a = height(ax, az) + 0.8,
    b = height(bx, bz) + 0.8;
  // As wide as a body: both shoulders have to fit.
  const l = Math.hypot(bx - ax, bz - az) || 1,
    ox = (-(bz - az) / l) * 0.45,
    oz = ((bx - ax) / l) * 0.45;
  const own = (id: string) => id === a0 || id === b0;
  return !walled(ax + ox, a, az + oz, bx + ox, b, bz + oz, own) && !walled(ax - ox, a, az - oz, bx - ox, b, bz - oz, own);
};
/** The next place to go to cross the field from shade to shade: short dashes cost less than long ones. */
export function shadeWay(x: number, z: number, tx: number, tz: number): [number, number] {
  const price = (d: number) => d + (d / 7) ** 2;
  hops ??= SHADES.map(([ax, az, a], i) => SHADES.flatMap(([bx, bz, b], j) => (i !== j && Math.hypot(ax - bx, az - bz) < HOP && clearRun(ax, az, bx, bz, a, b) ? [j] : [])));
  const by = (px: number, pz: number) => SHADES.find(([sx, sz]) => Math.hypot(sx - px, sz - pz) < 4.4)?.[2] ?? "",
    here = by(x, z),
    there = by(tx, tz);
  const direct = Math.hypot(tx - x, tz - z);
  if (direct < 9 && clearRun(x, z, tx, tz, here, there)) return [tx, tz];
  const cost = SHADES.map(([sx, sz, id]) => {
    const d = Math.hypot(tx - sx, tz - sz);
    return d < HOP && clearRun(sx, sz, tx, tz, id, there) ? price(d) : Infinity;
  });
  for (let again = true; again; ) {
    again = false;
    for (let i = 0; i < SHADES.length; i++)
      for (const j of hops[i]) {
        const c = cost[j] + price(Math.hypot(SHADES[i][0] - SHADES[j][0], SHADES[i][1] - SHADES[j][1]));
        if (c < cost[i] - 1e-6) {
          cost[i] = c;
          again = true;
        }
      }
  }
  let best = direct < HOP && clearRun(x, z, tx, tz, here, there) ? price(direct) : Infinity,
    to: [number, number] = [tx, tz];
  SHADES.forEach(([sx, sz, id], i) => {
    const d = Math.hypot(sx - x, sz - z);
    if (d < 0.9 || d > HOP * 1.4 || price(d) + cost[i] >= best || !clearRun(x, z, sx, sz, here, id)) return;
    best = price(d) + cost[i];
    to = [sx, sz];
  });
  return to;
}
/** Walking straight at somebody with a wall between: which end of it to go round first. */
export function roundTo(x: number, y: number, z: number, tx: number, tz: number, gone: (id: string) => boolean): [number, number] {
  const from: V3 = [x, y + 0.8, z],
    far = Math.hypot(tx - x, tz - z);
  let near = far,
    wall: Box | null = null;
  for (const b of BOXES) {
    if (y + 1.6 < b.y0 || y + 0.45 > b.y1 || (b.id && gone(b.id)) || Math.hypot(b.x - x, b.z - z) > far + b.w + b.d) continue;
    const t = boxHit(b, from, [(tx - x) / (far || 1), 0, (tz - z) / (far || 1)]);
    if (t < near) {
      near = t;
      wall = b;
    }
  }
  if (!wall) return [tx, tz];
  const c = Math.cos(wall.yaw),
    s = Math.sin(wall.yaw);
  let best = Infinity,
    to: [number, number] = [tx, tz];
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      const lx = i * (wall.w / 2 + 0.75),
        lz = j * (wall.d / 2 + 0.75),
        cx = wall.x + lx * c - lz * s,
        cz = wall.z + lx * s + lz * c,
        d = Math.hypot(cx - x, cz - z);
      // A corner another wall has grown over is no way round.
      if (d < 0.95 || embedded(cx, cz, y, 0.42, gone) || (boxHit(wall, from, [(cx - x) / d, 0, (cz - z) / d]) < d - 0.05)) continue;
      const k = d + Math.hypot(tx - cx, tz - cz);
      if (k < best) {
        best = k;
        to = [cx, cz];
      }
    }
  return to;
}
/** How far along a ray a box is met; Infinity when it isn't, or when the ray starts inside it. */
function boxHit(b: Box, from: V3, dir: V3) {
  const [ax, az] = local(b, from[0], from[2]),
    [bx, bz] = local(b, from[0] + dir[0], from[2] + dir[2]);
  let lo = -Infinity,
    hi = Infinity;
  for (const [p, d, min, max] of [[ax, bx - ax, -b.w / 2, b.w / 2], [az, bz - az, -b.d / 2, b.d / 2], [from[1], dir[1], b.y0, b.y1]]) {
    if (Math.abs(d) < 1e-9) {
      if (p < min || p > max) return Infinity;
      continue;
    }
    const u = (min - p) / d,
      v = (max - p) / d;
    lo = Math.max(lo, Math.min(u, v));
    hi = Math.min(hi, Math.max(u, v));
  }
  return lo > 0 && lo <= hi ? lo : Infinity;
}
/** Places to walk between inside the tollhouse, from its centre; the ramp is the only way up. */
const PATHS: [number, number][] = [[0, 32], [0, 23], [36, 5.5], [28, 5.5], [17.5, 7], [17.5, -4], [17.5, -18], [8, -10], [-5, -8.3], [-5, -17], [-12, 17], [-11.5, -8], [4, 16], [38, 34], [38, -33], [-38, 34], [-38, -33]];
const TERRACE_NODE = 9;
const kept = () => false;
const nodeY = (i: number) => TOLL.y + 0.7 + (i === TERRACE_NODE ? TOLL.terrace : 0);
const open = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => !walled(ax, ay, az, bx, by, bz, kept);
/** Which nodes see each other, worked out once. */
let links: number[][] | null = null;
const linksOf = () =>
  (links ??= PATHS.map(([x, z], i) =>
    PATHS.flatMap(([u, w], j) => {
      if (i === j) return [];
      if (i === TERRACE_NODE || j === TERRACE_NODE) return i + j === TERRACE_NODE + 8 ? [j] : [];
      return open(TOLL.x + x, nodeY(i), TOLL.z + z, TOLL.x + u, nodeY(j), TOLL.z + w) ? [j] : [];
    }),
  ));
/** The next place to walk to, to get from one spot to another round the tollhouse walls. */
export function wayTo(x: number, y: number, z: number, tx: number, ty: number, tz: number): [number, number] {
  // Seeing the terrace from the yard isn't a way onto it.
  const high = (v: number) => v > TOLL.y + 1.2,
    ramp = Math.abs(x - TOLL.x - PATHS[8][0]) < 2 && z - TOLL.z < PATHS[8][1] + 1.3 && z - TOLL.z > PATHS[TERRACE_NODE][1];
  if (Math.abs(x - TOLL.x) > 60 || Math.abs(z - TOLL.z) > 60 || ((high(y) || !high(ty)) && open(x, y + 0.7, z, tx, ty + 0.7, tz))) return [tx, tz];
  const net = linksOf(),
    cost = PATHS.map(([u, w], i) => (high(ty) === (i === TERRACE_NODE) && open(tx, ty + 0.7, tz, TOLL.x + u, nodeY(i), TOLL.z + w) ? Math.hypot(tx - TOLL.x - u, tz - TOLL.z - w) : Infinity));
  // A handful of nodes: relax until nothing changes.
  for (let again = true; again; ) {
    again = false;
    for (let i = 0; i < PATHS.length; i++)
      for (const j of net[i]) {
        const c = cost[j] + Math.hypot(PATHS[i][0] - PATHS[j][0], PATHS[i][1] - PATHS[j][1]);
        if (c < cost[i] - 1e-6) {
          cost[i] = c;
          again = true;
        }
      }
  }
  let best = Infinity,
    to: [number, number] = [tx, tz];
  for (let i = 0; i < PATHS.length; i++) {
    const [u, w] = [TOLL.x + PATHS[i][0], TOLL.z + PATHS[i][1]],
      d = Math.hypot(u - x, w - z);
    if (d < 1.1 || d + cost[i] >= best || (i === TERRACE_NODE ? !high(y) && !ramp : !open(x, y + 0.7, z, u, nodeY(i), w))) continue;
    best = d + cost[i];
    to = [u, w];
  }
  return to;
}
/** Push a standing body out of walls, posts and rocks. `gone` lists cleared obstacles. */
export function collide(p: { x: number; z: number }, y: number, r: number, gone: (id: string) => boolean, slack = 0) {
  // Twice: being pushed out of one thing can push you into its neighbour.
  if (pushOut(p, y, r, gone, slack)) pushOut(p, y, r, gone, slack);
}
/** `slack`: how much of a head or a foot may be in the way without being stopped by it (m). */
function pushOut(p: { x: number; z: number }, y: number, r: number, gone: (id: string) => boolean, slack = 0) {
  const by = near(p.x, p.z);
  let hit = false;
  for (const b of by.boxes) {
    if (y + 1.6 - slack < b.y0 || y + 0.45 + slack > b.y1 || (b.id && gone(b.id))) continue;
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
    hit = true;
  }
  for (const c of by.posts) {
    if (y + 1.6 - slack < c.y0 || y + 0.45 + slack > c.y1 || (c.id && gone(c.id))) continue;
    const dx = p.x - c.x,
      dz = p.z - c.z,
      d = Math.hypot(dx, dz),
      m = c.r + r;
    if (d >= m) continue;
    p.x = c.x + (dx / (d || 1)) * m;
    p.z = c.z + (dz / (d || 1)) * m;
    hit = true;
  }
  return hit;
}

/** How far over a thing a foot has to be to have stepped on it (m). */
export const HALF = 0.15;
/** Whether a body standing here is inside something. */
export function embedded(x: number, z: number, y: number, r: number, gone: Gone, slack = 0) {
  // Asked of each thing by itself: two that overlap can push a body back to where it was.
  return pushOut({ x, z }, y, r - 0.02, gone, slack);
}
/**
 * What holds somebody up who is standing at `y`. A gap narrower than they are is not a way down: with
 * no room for a body below the edge, the edge still carries them.
 */
export function under(x: number, z: number, y: number, r: number, gone: Gone): number {
  const g = ground(x, z, y);
  return g < y - 0.5 && embedded(x, z, y - 0.9, r, gone) ? y : g;
}
/** The nearest place a body fits, out from where it is, no further than a room's width; or null. */
export function freeSpot(x: number, z: number, y: number, r: number, gone: Gone): [number, number] | null {
  if (!embedded(x, z, y, r, gone)) return [x, z];
  for (let d = 0.3; d < 7; d += 0.3) for (let k = 0, n = Math.ceil(d * 8); k < n; k++) {
    const a = (k / n) * Math.PI * 2, u = x + Math.sin(a) * d, w = z - Math.cos(a) * d;
    if (Math.abs(ground(u, w, y) - y) < 0.9 && !embedded(u, w, y, r, gone)) return [u, w];
  }
  return null;
}
/**
 * A body going from one place to another in however long a step: looked at often enough that the
 * thinnest wall cannot be stepped over, stopped by the first thing met and slid along it.
 */
export function walkOn(from: { x: number; z: number }, to: { x: number; z: number }, y: number, r: number, gone: Gone): { x: number; z: number } {
  const dx = to.x - from.x, dz = to.z - from.z, n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (r * 0.6))), p = { x: from.x, z: from.z };
  if (near(p.x, p.z) === NONE && near(to.x, to.z) === NONE && n < 12) return { ...to };
  // Half over something already, and only the ground dipped a little: the step is finished, not taken back.
  const s = embedded(from.x, from.z, y, r, gone) && !embedded(from.x, from.z, y, r, gone, HALF) ? HALF : 0;
  for (let i = 0; i < n; i++) {
    const x = p.x, z = p.z;
    p.x += dx / n;
    p.z += dz / n;
    collide(p, y, r, gone, s);
    // Wedged where two things meet: stay where there was still room. And a wall may stop somebody or
    // turn them along it, never send them back the way they came: that is what shakes.
    if ((embedded(p.x, p.z, y, r, gone, s) || (p.x - x) * dx + (p.z - z) * dz < 0) && !embedded(x, z, y, r, gone, s)) (p.x = x), (p.z = z);
    // Uphill under something low: where they could not stand once they were there, they do not go.
    const up = ground(p.x, p.z, y);
    if (up > y + 0.01 && embedded(p.x, p.z, up, r, gone, HALF) && !embedded(x, z, Math.max(y, ground(x, z, y)), r, gone, s)) (p.x = x), (p.z = z);
  }
  return p;
}

// ——— supplies, echoes, the sled's beacons ———
export const SUPPLIES = [
  { id: "glass", x: 9.5, z: -26.5, name: "Sandglass" },
  { id: "water", x: -25.5, z: -42.5, name: "Water skins" },
  { id: "cell", x: -37.5, z: 34.5, name: "Helion cell" },
  { id: "salve", x: 33, z: -21.5, name: "Field salve" },
] as const;
export const ECHOES = [
  { id: "helm", x: -9, z: -21, name: "Courier's helmet" },
  { id: "hand", x: -70, z: -268, name: "Stone hand" },
  { id: "sun", x: 30, z: -444.5, name: "The broken sun" },
  { id: "slab", x: -2160, z: 880, name: "Worn carving" },
  { id: "tally", x: 2350 - 13, z: -620 + 6, name: "Water tally" },
] as const;
/** Beacons of The Moving Horizon, from the caravan camp to the well. */
export const GATES: { x: number; z: number; h: number }[] = (() => {
  const out: { x: number; z: number; h: number }[] = [];
  const at = (k: number) => ({ x: 900 + 2390 * k + 60 * Math.sin(k * 9), z: 520 + 850 * k * k + 130 * Math.sin(k * 11) * (1 - k * k) });
  const n = 13;
  for (let i = 1; i <= n; i++) {
    const a = at((i - 0.35) / n),
      // The last pair stands before the well's houses, not among them.
      b = at(i === n ? 0.972 : i / n);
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
{
  // Solid like the rest, now that it is known where they stand: the run's rocks, its lamp posts, and the two sleds left standing.
  const w = siteAt("well"),
    boxes = [
      ...STONES.map(([x, z, r], i) => rock(x, z, -i * 1.9, r)),
      ...lumps(SLED_START.x, SLED_START.z, SLED_START.h, [[0, 0.2, 1.4, 6.3, 1.6]], "@campsled"),
      ...lumps(w.x - 17, w.z - 8, 1, [[0, 0.2, 1.4, 6.3, 1.6]], "@wellsled"),
    ],
    posts = GATES.flatMap((g) => [-17, 17].map((o) => ({ x: g.x + Math.cos(g.h) * o, z: g.z + Math.sin(g.h) * o, r: 0.4, y0: -99, y1: 99, id: "@road" })));
  BOXES.push(...boxes);
  POSTS.push(...posts);
  file(boxes, "boxes", (b) => Math.hypot(b.w, b.d) / 2);
  file(posts, "posts", (p) => p.r);
}

/** A sled run: its lamps, where it starts, what to steer round, and how long there is. */
export type Course = { gates: { x: number; z: number; h: number }[]; start: { x: number; z: number; h: number }; stones: [number, number, number][]; time: number };
const dive: Course = (() => {
  const at = (k: number) => ({ x: DIVE.x + DIVE.dx * k + 70 * Math.sin(k * 11), z: DIVE.z + DIVE.dz * k + 150 * Math.sin(k * 9.4) * (1 - k ** 3) }),
    n = DIVE.gates,
    gates = Array.from({ length: n }, (_, i) => {
      const a = at((i + 0.65) / n),
        b = at((i + 1) / n);
      return { x: b.x, z: b.z, h: Math.atan2(b.x - a.x, -(b.z - a.z)) };
    }),
    a = at(0),
    stones = gates.slice(0, -2).flatMap((g, i): [number, number, number][] => {
      const m = gates[i + 1],
        side = i % 2 ? 1 : -1,
        o = 8 + hash(i, 11, 4) * 14,
        k = 0.36 + 0.3 * hash(i, 5, 8);
      return [[g.x + (m.x - g.x) * k + Math.cos(g.h) * o * side, g.z + (m.z - g.z) * k + Math.sin(g.h) * o * side, 2.8 + hash(i, 2, 6) * 2], [g.x + Math.cos(g.h) * 33 * side, g.z + Math.sin(g.h) * 33 * side, 3.2]];
    });
  return { gates, start: { ...a, h: Math.atan2(gates[0].x - a.x, -(gates[0].z - a.z)) }, stones, time: DIVE.time };
})();
{
  // The dive's rocks and lamp posts are solid too, while it is being flown.
  const boxes = dive.stones.map(([x, z, r], i): Box => ({ ...rock(x, z, -i * 1.9, r), id: "@dive" })),
    posts = dive.gates.flatMap((g) => [-17, 17].map((o) => ({ x: g.x + Math.cos(g.h) * o, z: g.z + Math.sin(g.h) * o, r: 0.4, y0: -99, y1: 99, id: "@dive" })));
  BOXES.push(...boxes);
  POSTS.push(...posts);
  file(boxes, "boxes", (b) => Math.hypot(b.w, b.d) / 2);
  file(posts, "posts", (p) => p.r);
}
const horizon: Course = { gates: GATES, start: SLED_START, stones: STONES, time: 98 };
export const courseOf = (mission: string) => (mission === "descent" ? dive : horizon);

// ——— the Sahrakai's body ———
/** Round as a tower and tapering all the way back. `lip`: how far the mouth reaches past the first joint, and how wide it is. */
export const WORM = { length: 230, joints: 17, half: 9.5, lip: 15, mouth: 12.4 };
/** How thick the body is, `back` metres behind the first joint. */
export const girth = (back: number) => WORM.half * Math.max(0.03, (1 - clamp(back / WORM.length, 0, 1) ** 2.2) ** 0.8);
/** Where a ring of hide begins and ends: 0 and 1 are the creases, a little uneven like anything alive. */
export const ringAt = (back: number) => back / 14.5 + 0.2 * Math.sin(back * 0.071) + 0.07 * Math.sin(back * 0.23 + 2);
/**
 * How far the hide bulges between its creases, in metres. `up` is 1 on top and -1 underneath: where
 * riders stand the back is worn nearly level.
 */
export function bulge(back: number, up: number) {
  const u = ringAt(back),
    k = u - Math.floor(u),
    round = 1 - Math.abs(2 * k - 1) ** 2.6,
    worn = 1 - 0.86 * smooth(4, 14, back) * (1 - smooth(44, 58, back)) * smooth(0.35, 0.85, up);
  return (1.9 * round - 1.15) * worn * smooth(0, 8, back) * Math.min(1, girth(back) / 7);
}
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
/** Where the rider stands: metres behind the head. */
export const SADDLE = 27;
/**
 * A spot on the creature's back, from the same curve and the same shell the display draws: feet
 * placed here stand on it. `back` metres from the head, `side` metres to the right.
 */
export function onBack(spine: ArrayLike<number>, back: number, side = 0): { p: V3; h: number; rise: number } {
  const at = (i: number, k: number) => {
    const j = clamp(i, 0, WORM.joints - 1);
    return spine[j * 3 + k];
  };
  const u = (clamp(back, 0, WORM.length * 0.999) / WORM.length) * (WORM.joints - 1),
    i = Math.floor(u),
    k = u - i;
  const P: V3 = [0, 0, 0],
    T: V3 = [0, 0, 0];
  for (let a = 0; a < 3; a++) {
    const b = at(i, a),
      c = at(i + 1, a),
      p = i ? at(i - 1, a) : 2 * b - c,
      d = i >= WORM.joints - 2 ? 2 * c - b : at(i + 2, a);
    P[a] = 0.5 * (2 * b + (c - p) * k + (2 * p - 5 * b + 4 * c - d) * k * k + (3 * b - 3 * c + d - p) * k * k * k);
    T[a] = -0.5 * (c - p + 2 * (2 * p - 5 * b + 4 * c - d) * k + 3 * (3 * b - 3 * c + d - p) * k * k);
  }
  const l = Math.hypot(...T) || 1,
    t: V3 = [T[0] / l, T[1] / l, T[2] / l],
    f = Math.hypot(t[0], t[2]) || 1,
    // Right of travel, and straight out of the shell.
    r: V3 = [-t[2] / f, 0, t[0] / f],
    up: V3 = [r[1] * t[2] - r[2] * t[1], r[2] * t[0] - r[0] * t[2], r[0] * t[1] - r[1] * t[0]],
    g = girth(back),
    wide = Math.sqrt(Math.max(0.1, g * g - side * side)),
    top = wide + bulge(back, wide / g) * (wide / g);
  return { p: [P[0] + r[0] * side + up[0] * top, P[1] + up[1] * top, P[2] + r[2] * side + up[2] * top], h: Math.atan2(t[0], -t[2]), rise: Math.asin(clamp(t[1], -1, 1)) };
}
/** How high the sand is heaped beside a body whose back is `top` metres above it: a mound when it swims deep, banks along its flanks when it shows, never over its back. */
export const heap = (top: number) => (top < 0 ? clamp(6.5 + top * 0.45, 0, 6.5) * smooth(2.5, -1.5, top) : 0) + (top > -1.5 ? smooth(-1.5, 2.5, top) * Math.min(2.6, Math.max(0, top - 1.4)) * (1 - smooth(8, 16, top)) : 0);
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

// ——— finding a way ———
/** Walls, gaps and steps of a later mission's place on a grid of one metre, and the way across it to any spot. */
type Grid = { w: number; h: number; x0: number; z0: number; y: Float32Array; ok: Uint8Array };
const GRIDS = new Map<string, Grid>(),
  FLOWS = new Map<string, Int32Array>();
const keep = <T>(m: Map<string, T>, k: string, most: number, make: () => T): T => {
  let v = m.get(k);
  if (v === undefined) {
    v = make();
    if (m.size >= most) m.delete(m.keys().next().value!);
    m.set(k, v);
  }
  return v;
};
const gridOf = (p: Stand, name: string, gone: (id: string) => boolean): Grid =>
  keep(GRIDS, name, 24, () => {
    const { hw, hd } = p.nav ?? p,
      w = Math.ceil(hw * 2) + 9,
      h = Math.ceil(hd * 2) + 9,
      // A place hung over nothing may have a lower tier: only what is under all of it is a fall.
      least = p.gy + Math.min(0, ...p.floors.map((f) => Math.min(f.y, f.y2))) - 1.5,
      g: Grid = { w, h, x0: p.x - w / 2, z0: p.z - h / 2, y: new Float32Array(w * h), ok: new Uint8Array(w * h) };
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const x = g.x0 + i + 0.5,
          z = g.z0 + j + 0.5,
          y = ground(x, z, p.gy + (p.nav?.top ?? 3.3)),
          // A hair off centre: nothing is pushed out of the exact middle of a post.
          q = { x: x + 0.004, z };
        collide(q, y, 0.42, gone);
        g.y[j * w + i] = y;
        g.ok[j * w + i] = +(Math.hypot(q.x - x, q.z - z) < 0.02 && (!p.up || y > least));
      }
    return g;
  });
/** Whether someone can simply walk it: no wall in the way, no drop, no step too high. */
export function clearWay(x0: number, y0: number, z0: number, x1: number, z1: number, gone: (id: string) => boolean) {
  const d = Math.hypot(x1 - x0, z1 - z0),
    n = Math.ceil(d / 0.6);
  let y = y0;
  for (let i = 1; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n,
      z = z0 + ((z1 - z0) * i) / n,
      q = { x, z },
      gy = ground(x, z, y);
    if (Math.abs(gy - y) > 0.8) return false;
    y = gy;
    collide(q, y, 0.34, gone);
    if (Math.hypot(q.x - x, q.z - z) > 0.03) return false;
  }
  return true;
}
/** Straight there, or along the side of whatever stands in the way: enough for a rock, a cart or a fallen column. `side` (±1) is the way it would rather go round. */
export function skirt(x: number, y: number, z: number, tx: number, tz: number, r: number, gone: Gone, side = 1): [number, number] {
  const d = Math.hypot(tx - x, tz - z);
  // What is being walked to may itself be solid: the last step is not looked at.
  const reach = Math.min(d - 1.5, 4.5),
    a = Math.atan2(tz - z, tx - x);
  if (reach < 0.3 || near(x, z) === NONE) return [tx, tz];
  const free = (b: number) => {
    const c = Math.cos(b),
      s = Math.sin(b),
      q = { x, z };
    for (let u = 0.4; u < reach + 0.2; u += 0.4) {
      const px = x + c * Math.min(u, reach),
        pz = z + s * Math.min(u, reach);
      q.x = px;
      q.z = pz;
      collide(q, y, r, gone);
      if (Math.abs(q.x - px) + Math.abs(q.z - pz) > 0.02) return false;
    }
    return true;
  };
  if (free(a)) return [tx, tz];
  for (const o of [0.35, 0.7, 1.05, 1.4, 1.75, 2.2]) for (const s of [side, -side]) if (free(a + o * s)) return [x + Math.cos(a + o * s) * reach, z + Math.sin(a + o * s) * reach];
  return [tx, tz];
}
/** Where to walk next to get from one spot to another in the place this mission is fought over. */
export function pathTo(mission: string, x: number, y: number, z: number, tx: number, tz: number, gone: (id: string) => boolean): [number, number] {
  const p = standOf(mission);
  if (!p || clearWay(x, y, z, tx, tz, gone)) return [tx, tz];
  // Out past what is mapped the ground is open: they go round what is in front of them.
  if (p.nav && (Math.abs(x - p.x) > p.nav.hw || Math.abs(z - p.z) > p.nav.hd || Math.abs(tx - p.x) > p.nav.hw || Math.abs(tz - p.z) > p.nav.hd)) return skirt(x, y, z, tx, tz, 0.4, gone);
  const name = p.id + p.boxes.filter((b) => b.id && gone(b.id)).map((b) => b.id).join(),
    g = gridOf(p, name, gone),
    cell = (px: number, pz: number, py?: number) => {
      // The nearest cell someone can stand in; for whoever is walking, one on the level they are on, not the terrace over their head.
      const ci = clamp(Math.floor(px - g.x0), 0, g.w - 1),
        cj = clamp(Math.floor(pz - g.z0), 0, g.h - 1);
      let best = -1,
        far = Infinity;
      for (let r = 0; r <= 4 && best < 0; r++)
        for (let j = Math.max(0, cj - r); j <= Math.min(g.h - 1, cj + r); j++)
          for (let i = Math.max(0, ci - r); i <= Math.min(g.w - 1, ci + r); i++) {
            const d = Math.hypot(g.x0 + i + 0.5 - px, g.z0 + j + 0.5 - pz);
            if (g.ok[j * g.w + i] && d < far && (py === undefined || Math.abs(g.y[j * g.w + i] - py) < 0.9)) (far = d), (best = j * g.w + i);
          }
      return best;
    };
  const mine = cell(x, z, y),
    from = mine < 0 ? cell(x, z) : mine,
    to = cell(tx, tz);
  if (from < 0 || to < 0) return [tx, tz];
  const next = keep(FLOWS, name + "|" + to, 60, () => {
    // Out from the end in every direction, each cell remembering the one it was reached from.
    const back = new Int32Array(g.w * g.h).fill(-1),
      list = [to];
    back[to] = to;
    for (let k = 0; k < list.length; k++) {
      const c = list[k],
        i = c % g.w;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const n = c + dx + dz * g.w;
        if (i + dx < 0 || i + dx >= g.w || n < 0 || n >= back.length || back[n] >= 0 || !g.ok[n] || Math.abs(g.y[n] - g.y[c]) > 0.56) continue;
        if (dx && dz && (!g.ok[c + dx] || !g.ok[c + dz * g.w])) continue;
        back[n] = c;
        list.push(n);
      }
    }
    return back;
  });
  if (next[from] < 0) return [tx, tz];
  // As far along as can be walked straight.
  let c = next[from],
    out: [number, number] = [g.x0 + (c % g.w) + 0.5, g.z0 + Math.floor(c / g.w) + 0.5];
  // Pressed against a wall, the first cell can be the one we are already in.
  while (c !== to && Math.hypot(out[0] - x, out[1] - z) < 0.8) {
    c = next[c];
    out = [g.x0 + (c % g.w) + 0.5, g.z0 + Math.floor(c / g.w) + 0.5];
  }
  for (let k = 0; k < 14 && c !== to; k++) {
    c = next[c];
    const n: [number, number] = [g.x0 + (c % g.w) + 0.5, g.z0 + Math.floor(c / g.w) + 0.5];
    if (k % 3 === 2 && !clearWay(x, y, z, n[0], n[1], gone)) break;
    if (k % 3 === 2) out = n;
  }
  return out;
}

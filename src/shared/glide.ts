/**
 * Sportle Sky Glide: shared course data, the voxel world, the racing line, rings and the state
 * types. The server (src/server/glide.ts) uses the world for collisions, rings and checkpoints;
 * the TV (src/client/glidescene.ts) builds the same world from the same seedless code and meshes
 * it. Everything here is deterministic: the same course id always gives the same world.
 *
 * The world is a grid of 2 m blocks (256 × 72 × 256 cells = 512 m × 144 m × 512 m). Each course
 * is a closed racing line through it; a flight tube around the line is always kept clear, so
 * every ring and checkpoint on the line can be reached. All names, shapes and colours are
 * Sportle's own (original block types, no textures).
 */
import { clamp } from "./types.ts";
import type { Gear, Outfit } from "./types.ts";

// ——————————————————————————— World grid ———————————————————————————
/** Block size in metres. */
export const B = 2;
export const NX = 256,
  NY = 72,
  NZ = 256;
/** World-space corner of cell (0, 0, 0). */
export const OX = -256,
  OZ = -256;
export const WORLD_TOP = NY * B;
/** Flight tube kept clear around the racing line: horizontal and vertical radius (m). */
export const TUBE_R = 9,
  TUBE_H = 7;

/** Block kinds. All original Sportle blocks: flat colours, no textures. */
export const AIR = 0,
  GRASS = 1,
  DIRT = 2,
  STONE = 3,
  SAND = 4,
  WATER = 5,
  WOOD = 6,
  LEAVES = 7,
  CRYSTAL = 8,
  CRYSTAL2 = 9,
  RED = 10,
  RED2 = 11,
  SNOW = 12,
  PLANK = 13,
  ROOF = 14,
  ROOF2 = 15,
  LANTERN = 16,
  CLOUD = 17,
  SIGN = 18,
  SIGN2 = 19,
  CAVE = 20,
  WINDOW = 21,
  COBBLE = 22,
  VENT = 23,
  BRICK = 24,
  ICE = 25,
  PINE = 26,
  LAVA = 27,
  FUNGUS = 28,
  /** Falling water (waterfalls): not solid and no splash, so gliders can fly through a curtain. */
  FALLS = 29;
export type Block = {
  name: string;
  color: [number, number, number];
  spec: number;
  /** Glow (bloom) strength; 0 = none. */
  emit: number;
  /** Solid blocks stop a glider; water and cloud don't (water is a splash). */
  solid: boolean;
};
export const BLOCKS: Block[] = [];
const def = (id: number, name: string, color: [number, number, number], solid = true, emit = 0, spec = 0.08) => (BLOCKS[id] = { name, color, spec, emit, solid });
def(AIR, "air", [0, 0, 0], false);
def(GRASS, "meadow", [0.38, 0.74, 0.3]);
def(DIRT, "soil", [0.56, 0.37, 0.23]);
def(STONE, "slate", [0.55, 0.57, 0.64]);
def(SAND, "dune", [0.94, 0.84, 0.6]);
def(WATER, "water", [0.22, 0.58, 0.96], false, 0.12, 0.6);
def(WOOD, "trunk", [0.47, 0.31, 0.18]);
def(LEAVES, "canopy", [0.2, 0.58, 0.32]);
def(CRYSTAL, "glow crystal", [0.3, 0.95, 1], true, 1.5, 0.7);
def(CRYSTAL2, "rose crystal", [1, 0.38, 0.82], true, 1.4, 0.7);
def(RED, "red rock", [0.8, 0.38, 0.23]);
def(RED2, "sun rock", [0.92, 0.58, 0.32]);
def(SNOW, "frost", [0.94, 0.96, 1], true, 0, 0.2);
def(PLANK, "timber", [0.82, 0.62, 0.4]);
def(ROOF, "red roof", [0.86, 0.24, 0.3]);
def(ROOF2, "blue roof", [0.27, 0.5, 0.92]);
def(LANTERN, "lantern", [1, 0.76, 0.32], true, 2.4, 0.3);
def(CLOUD, "cloud", [0.97, 0.97, 1], false, 0.05);
def(SIGN, "Sportle yellow", [0.92, 0.96, 0.22], true, 0.7, 0.4);
def(SIGN2, "Sportle white", [0.97, 0.96, 0.93], true, 0.35, 0.4);
def(CAVE, "cave rock", [0.27, 0.24, 0.38]);
def(WINDOW, "lit window", [1, 0.84, 0.46], true, 1.5, 0.2);
def(COBBLE, "cobble", [0.42, 0.42, 0.48]);
def(VENT, "updraft vent", [1, 0.55, 0.18], true, 1.6, 0.3);
def(BRICK, "dusk brick", [0.32, 0.27, 0.4]);
def(ICE, "glacier ice", [0.62, 0.84, 0.96], true, 0, 0.7);
def(PINE, "pine needles", [0.14, 0.38, 0.3]);
def(LAVA, "ember rock", [1, 0.42, 0.12], true, 2.2, 0.3);
def(FUNGUS, "glow cap", [0.32, 0.95, 0.78], true, 1.3, 0.3);
def(FALLS, "falling water", [0.62, 0.84, 1], false, 0.1, 0.6);
export const SOLID = new Uint8Array(32);
for (let i = 0; i < BLOCKS.length; i++) SOLID[i] = BLOCKS[i]?.solid ? 1 : 0;

export type World = { cells: Uint8Array };
export const cellIndex = (ix: number, iy: number, iz: number) => (iz * NX + ix) * NY + iy;
export const cellOf = (x: number, y: number, z: number): [number, number, number] => [Math.floor((x - OX) / B), Math.floor(y / B), Math.floor((z - OZ) / B)];
/** Block at a cell (outside the grid: air, except below the floor which is solid). */
export function blockAt(w: World, ix: number, iy: number, iz: number) {
  if (iy < 0) return STONE;
  if (ix < 0 || iz < 0 || ix >= NX || iz >= NZ || iy >= NY) return AIR;
  return w.cells[cellIndex(ix, iy, iz)];
}
export const blockAtPos = (w: World, x: number, y: number, z: number) => {
  const [ix, iy, iz] = cellOf(x, y, z);
  return blockAt(w, ix, iy, iz);
};
export const solidAt = (w: World, x: number, y: number, z: number) => SOLID[blockAtPos(w, x, y, z)] === 1;

/** Deterministic hash → [0, 1). */
export function hash3(a: number, b: number, c: number) {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** Seeded random numbers (mulberry32) for anything the server must be able to replay. */
export function rng(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ——————————————————————————— Courses ———————————————————————————
export type CourseId = "islands" | "caverns" | "canyon" | "lantern" | "temple";
export type LightId = "day" | "dusk" | "desert" | "night" | "golden";
type P3 = [number, number, number];
type Island = { x: number; z: number; y: number; r: number; depth: number; trees?: number; falls?: number; top?: number };
type Tower = { f: number; side: number; h: number; w: number };
/** Cave chambers along a cave: centre (fraction of the lap), length (fraction) and kind. */
export type ChamberKind = "squeeze" | "cathedral" | "lake" | "lava" | "fungus";
export type CaveTheme = "ice" | "crystal" | "sand" | "mine" | "sea";
/**
 * The outside → cave → outside stretch of a course: from f0 to f1 (fractions of the lap) the
 * line runs inside a mountain built around it (unless the course already has one), through
 * chambers, and leaves through a waterfall curtain when `falls` is set.
 */
export type CaveDef = {
  f0: number;
  f1: number;
  theme: CaveTheme;
  /** Mountain around the cave: radius (m), extra height of the peak (m), snow line (m); build = false keeps the course's own mountain. */
  R: number;
  peak: number;
  snow: number;
  build: boolean;
  chambers: { f: number; len: number; kind: ChamberKind }[];
  falls: boolean;
};
export type CourseDef = {
  id: CourseId;
  name: string;
  note: string;
  light: LightId;
  /** Closed racing line control points (x, y, z), starting at the start line. */
  pts: P3[];
  /** Water surface height (m); 0 = none. */
  sea: number;
  /** Fractions along the line for blue boost rings, crystals and updrafts (rise in m). */
  boosts: number[];
  crystals: number[];
  updrafts: { f: number; rise: number }[];
  /** Rock or block arches over the line: fraction along it, radius, block. */
  arches: { f: number; r: number; block: number }[];
  islands: Island[];
  /** Crystal Caverns: the mountain. */
  mountain?: { x: number; z: number; r: number; peak: number; flat: number };
  /** Canyon Run: plateau height and canyon half-width. */
  canyon?: { top: number; half: number };
  /** Night Lantern Town: ground height, towers beside the line, bridges between pairs. */
  town?: { ground: number; towers: Tower[]; bridges: number[] };
  /** Sky Temple: a hollow floating temple the line flies through (fraction along the line, half size in m). */
  temple?: { f: number; half: number; below: number; above: number };
  /** Sea stacks beside the line: fraction along it and side (+1 right, -1 left). */
  stacks?: { f: number; side: number }[];
  cave: CaveDef;
  clouds: [number, number, number, number, number][];
};
export const COURSES: CourseDef[] = [
  {
    id: "islands",
    name: "Sky Islands",
    note: "Floating meadows, waterfalls off the edges and arches between them",
    light: "day",
    pts: [
      [-182, 96, -96],
      [-112, 86, -150],
      [-22, 74, -176],
      [70, 64, -160],
      [148, 56, -106],
      [184, 50, -12],
      [160, 44, 84],
      [86, 40, 158],
      [-8, 38, 178],
      [-94, 46, 150],
      [-150, 64, 98],
      [-190, 82, 22],
    ],
    sea: 12,
    cave: {
      f0: 0.3,
      f1: 0.42,
      theme: "ice",
      R: 66,
      peak: 44,
      snow: 92,
      build: true,
      chambers: [
        { f: 0.335, len: 0.02, kind: "squeeze" },
        { f: 0.362, len: 0.032, kind: "cathedral" },
        { f: 0.396, len: 0.028, kind: "lake" },
      ],
      falls: true,
    },
    boosts: [0.17, 0.47, 0.69],
    crystals: [0.33, 0.6, 0.9],
    updrafts: [
      { f: 0.79, rise: 24 },
      { f: 0.87, rise: 22 },
      { f: 0.95, rise: 16 },
    ],
    arches: [
      { f: 0.27, r: 12, block: STONE },
      { f: 0.55, r: 13, block: GRASS },
      { f: 0.83, r: 12, block: STONE },
    ],
    islands: [
      { x: -176, z: -82, y: 86, r: 30, depth: 30, trees: 3, falls: 2 },
      { x: -64, z: -178, y: 62, r: 22, depth: 22, trees: 3, falls: 1 },
      { x: 62, z: -146, y: 50, r: 26, depth: 26, trees: 4, falls: 2 },
      { x: 178, z: -40, y: 38, r: 28, depth: 26, trees: 2, falls: 3 },
      { x: 132, z: 116, y: 28, r: 24, depth: 18, trees: 4, falls: 1 },
      { x: 30, z: 186, y: 26, r: 30, depth: 16, trees: 6, falls: 2 },
      { x: -120, z: 132, y: 30, r: 20, depth: 16, trees: 2 },
      { x: -210, z: 46, y: 62, r: 18, depth: 16, trees: 2, falls: 1 },
      { x: 0, z: 0, y: 70, r: 44, depth: 40, trees: 9, falls: 4 },
      { x: -40, z: 74, y: 100, r: 15, depth: 14, trees: 2, falls: 1 },
      { x: 94, z: 40, y: 86, r: 18, depth: 16, trees: 3, falls: 1 },
      { x: 90, z: -40, y: 30, r: 16, depth: 12, trees: 2 },
      { x: -96, z: -40, y: 44, r: 20, depth: 18, trees: 3, falls: 1 },
    ],
    clouds: [
      [-120, 118, -20, 40, 22],
      [60, 124, 80, 52, 26],
      [150, 116, -150, 34, 18],
      [-30, 128, -110, 46, 20],
      [-190, 122, 150, 40, 24],
      [190, 130, 180, 30, 30],
    ],
  },
  {
    id: "caverns",
    name: "Crystal Caverns",
    note: "Dive into the mountain and weave through glowing crystal tunnels",
    light: "dusk",
    pts: [
      [-200, 98, -40],
      [-152, 80, -16],
      [-112, 62, -4],
      [-58, 54, 6],
      [0, 64, 4],
      [58, 52, -4],
      [116, 58, -28],
      [168, 72, -82],
      [176, 84, -160],
      [92, 92, -212],
      [-40, 98, -220],
      [-150, 100, -178],
      [-226, 100, -100],
    ],
    sea: 0,
    cave: {
      f0: 0.07,
      f1: 0.34,
      theme: "crystal",
      R: 0,
      peak: 0,
      snow: 112,
      build: false,
      chambers: [
        { f: 0.12, len: 0.025, kind: "squeeze" },
        { f: 0.17, len: 0.04, kind: "cathedral" },
        { f: 0.225, len: 0.035, kind: "lake" },
        { f: 0.28, len: 0.03, kind: "lava" },
      ],
      falls: true,
    },
    boosts: [0.12, 0.56, 0.78],
    crystals: [0.28, 0.4, 0.5, 0.88],
    updrafts: [
      { f: 0.62, rise: 18 },
      { f: 0.69, rise: 16 },
    ],
    arches: [
      { f: 0.07, r: 13, block: STONE },
      { f: 0.74, r: 13, block: CRYSTAL },
      { f: 0.9, r: 12, block: STONE },
    ],
    islands: [
      { x: -218, z: -52, y: 88, r: 22, depth: 20, trees: 2 },
      { x: 120, z: -200, y: 60, r: 22, depth: 18, trees: 2 },
      { x: -110, z: -200, y: 70, r: 18, depth: 16, trees: 2 },
    ],
    mountain: { x: 0, z: 0, r: 172, peak: 134, flat: 92 },
    clouds: [
      [-60, 130, -120, 40, 20],
      [120, 126, 120, 40, 26],
      [-180, 132, 160, 30, 30],
    ],
  },
  {
    id: "canyon",
    name: "Canyon Run",
    note: "A narrow red-rock canyon with a river, rock arches and updraft vents",
    light: "desert",
    pts: [
      [-190, 100, -150],
      [-122, 80, -184],
      [-22, 60, -170],
      [70, 48, -190],
      [158, 40, -140],
      [200, 36, -50],
      [192, 34, 40],
      [180, 40, 130],
      [110, 42, 190],
      [20, 38, 152],
      [-60, 50, 186],
      [-150, 66, 160],
      [-200, 82, 80],
      [-196, 92, -10],
      [-206, 98, -84],
    ],
    sea: 0,
    cave: {
      f0: 0.56,
      f1: 0.665,
      theme: "sand",
      R: 58,
      peak: 26,
      snow: 999,
      build: true,
      chambers: [
        { f: 0.585, len: 0.022, kind: "fungus" },
        { f: 0.61, len: 0.026, kind: "lake" },
        { f: 0.637, len: 0.022, kind: "lava" },
      ],
      falls: true,
    },
    boosts: [0.15, 0.4, 0.52],
    crystals: [0.25, 0.52, 0.8],
    updrafts: [
      { f: 0.64, rise: 18 },
      { f: 0.73, rise: 18 },
      { f: 0.82, rise: 16 },
      { f: 0.9, rise: 12 },
    ],
    arches: [
      { f: 0.2, r: 0, block: RED },
      { f: 0.35, r: 0, block: RED2 },
      { f: 0.47, r: 0, block: RED },
      { f: 0.6, r: 0, block: RED2 },
    ],
    islands: [{ x: -198, z: -128, y: 92, r: 22, depth: 18, trees: 1 }],
    canyon: { top: 92, half: 16 },
    clouds: [
      [0, 132, 0, 50, 30],
      [-150, 128, 60, 36, 22],
      [150, 134, -80, 40, 24],
    ],
  },
  {
    id: "lantern",
    name: "Night Lantern Town",
    note: "A blocky town at night: lanterns, through the towers and under the bridges",
    light: "night",
    pts: [
      [-180, 70, -170],
      [-100, 52, -192],
      [-12, 38, -156],
      [62, 30, -172],
      [150, 32, -120],
      [190, 28, -30],
      [160, 24, 50],
      [150, 32, 130],
      [62, 36, 186],
      [-30, 28, 142],
      [-100, 26, 80],
      [-110, 34, 0],
      [-150, 44, -60],
      [-215, 60, -110],
    ],
    sea: 0,
    cave: {
      f0: 0.625,
      f1: 0.72,
      theme: "mine",
      R: 56,
      peak: 30,
      snow: 78,
      build: true,
      chambers: [
        { f: 0.65, len: 0.02, kind: "squeeze" },
        { f: 0.672, len: 0.028, kind: "cathedral" },
        { f: 0.698, len: 0.024, kind: "lake" },
      ],
      falls: true,
    },
    boosts: [0.16, 0.44, 0.77],
    crystals: [0.3, 0.57, 0.86],
    updrafts: [
      { f: 0.88, rise: 14 },
      { f: 0.95, rise: 12 },
    ],
    arches: [],
    islands: [{ x: -196, z: -150, y: 58, r: 24, depth: 20, trees: 2 }],
    town: {
      ground: 10,
      towers: [
        { f: 0.1, side: 1, h: 64, w: 5 },
        { f: 0.1, side: -1, h: 60, w: 5 },
        { f: 0.23, side: 1, h: 52, w: 4 },
        { f: 0.23, side: -1, h: 56, w: 4 },
        { f: 0.36, side: -1, h: 48, w: 5 },
        { f: 0.36, side: 1, h: 46, w: 4 },
        { f: 0.5, side: 1, h: 50, w: 4 },
        { f: 0.5, side: -1, h: 54, w: 5 },
        { f: 0.58, side: -1, h: 58, w: 4 },
        { f: 0.58, side: 1, h: 44, w: 4 },
        { f: 0.74, side: 1, h: 48, w: 5 },
        { f: 0.74, side: -1, h: 50, w: 4 },
        { f: 0.82, side: -1, h: 56, w: 4 },
        { f: 0.82, side: 1, h: 60, w: 5 },
      ],
      bridges: [0.1, 0.23, 0.36, 0.5, 0.58, 0.74, 0.82],
    },
    clouds: [
      [-40, 126, 40, 50, 30],
      [140, 130, -160, 40, 24],
    ],
  },
];
COURSES.push({
  id: "temple",
  name: "Sky Temple",
  note: "Launch off a sky spire, dive through a floating temple, slalom the sea stacks and ride the updrafts home",
  light: "golden",
  pts: [
    [-186, 112, -168],
    [-112, 108, -204],
    [-30, 100, -196],
    [42, 90, -168],
    [104, 82, -134],
    [168, 66, -88],
    [200, 50, -10],
    [176, 36, 74],
    [110, 30, 128],
    [40, 28, 176],
    [-36, 28, 196],
    [-104, 30, 160],
    [-158, 42, 104],
    [-206, 62, 40],
    [-226, 84, -34],
    [-220, 102, -110],
  ],
  sea: 12,
  cave: {
    f0: 0.64,
    f1: 0.745,
    theme: "sea",
    R: 62,
    peak: 46,
    snow: 96,
    build: true,
    chambers: [
      { f: 0.665, len: 0.02, kind: "squeeze" },
      { f: 0.688, len: 0.03, kind: "cathedral" },
      { f: 0.716, len: 0.026, kind: "lake" },
    ],
    falls: true,
  },
  boosts: [0.13, 0.42, 0.6],
  crystals: [0.2, 0.47, 0.71],
  updrafts: [
    { f: 0.79, rise: 22 },
    { f: 0.84, rise: 22 },
    { f: 0.89, rise: 20 },
    { f: 0.94, rise: 16 },
  ],
  arches: [
    { f: 0.38, r: 12, block: STONE },
    { f: 0.56, r: 12, block: SAND },
  ],
  islands: [
    // The launch spire under the start, then islands along the way; the line tunnels through the last.
    { x: -196, z: -150, y: 100, r: 18, depth: 86, trees: 2, falls: 1 },
    { x: -70, z: -150, y: 78, r: 20, depth: 26, trees: 3, falls: 1 },
    { x: 186, z: 40, y: 34, r: 22, depth: 18, trees: 3, falls: 1 },
    { x: -104, z: 160, y: 46, r: 30, depth: 30, trees: 5, falls: 2 },
    { x: 0, z: 40, y: 64, r: 40, depth: 46, trees: 8, falls: 3 },
    { x: -30, z: 120, y: 40, r: 18, depth: 16, trees: 2 },
    { x: 100, z: 40, y: 92, r: 16, depth: 18, trees: 2, falls: 1 },
  ],
  temple: { f: 0.2, half: 24, below: 12, above: 14 },
  stacks: [
    { f: 0.44, side: 1 },
    { f: 0.48, side: -1 },
    { f: 0.52, side: 1 },
    { f: 0.56, side: -1 },
    { f: 0.6, side: 1 },
    { f: 0.64, side: -1 },
  ],
  clouds: [
    [-120, 126, -40, 44, 24],
    [80, 130, -200, 40, 22],
    [160, 124, 160, 46, 28],
    [-200, 132, 180, 34, 26],
  ],
});
export const courseDef = (id: string) => COURSES.find((c) => c.id === id) ?? COURSES[0];

// ——————————————————————————— Racing line ———————————————————————————
export type Line = {
  n: number;
  /** Sample spacing (m) and loop length L (m). */
  ds: number;
  L: number;
  x: Float64Array;
  y: Float64Array;
  z: Float64Array;
  /** Unit tangent. */
  tx: Float64Array;
  ty: Float64Array;
  tz: Float64Array;
};
/** Closed Catmull-Rom through the control points, resampled every ~2 m by arc length. */
export function buildLine(pts: P3[]): Line {
  const fine: P3[] = [];
  const m = pts.length;
  for (let i = 0; i < m; i++) {
    const p0 = pts[(i - 1 + m) % m],
      p1 = pts[i],
      p2 = pts[(i + 1) % m],
      p3 = pts[(i + 2) % m];
    for (let k = 0; k < 80; k++) {
      const t = k / 80,
        t2 = t * t,
        t3 = t2 * t;
      const c = (a: number, b: number, cc: number, d: number) => 0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3);
      fine.push([c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1]), c(p0[2], p1[2], p2[2], p3[2])]);
    }
  }
  const acc = [0];
  for (let i = 1; i <= fine.length; i++) {
    const a = fine[i - 1],
      b = fine[i % fine.length];
    acc.push(acc[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  const L = acc[fine.length];
  const n = Math.round(L / 2);
  const ds = L / n;
  const out = { n, ds, L, x: new Float64Array(n), y: new Float64Array(n), z: new Float64Array(n), tx: new Float64Array(n), ty: new Float64Array(n), tz: new Float64Array(n) };
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = i * ds;
    while (acc[j + 1] < s) j++;
    const f = (s - acc[j]) / (acc[j + 1] - acc[j] || 1);
    const a = fine[j],
      b = fine[(j + 1) % fine.length];
    out.x[i] = a[0] + (b[0] - a[0]) * f;
    out.y[i] = a[1] + (b[1] - a[1]) * f;
    out.z[i] = a[2] + (b[2] - a[2]) * f;
  }
  for (let i = 0; i < n; i++) {
    const a = (i - 1 + n) % n,
      b = (i + 1) % n;
    const dx = out.x[b] - out.x[a],
      dy = out.y[b] - out.y[a],
      dz = out.z[b] - out.z[a];
    const l = Math.hypot(dx, dy, dz) || 1;
    out.tx[i] = dx / l;
    out.ty[i] = dy / l;
    out.tz[i] = dz / l;
  }
  return out;
}
export const wrapS = (line: Line, s: number) => ((s % line.L) + line.L) % line.L;
/** Point and tangent on the line at distance s (wraps), with lateral (right) and vertical offsets. */
export function pointAt(line: Line, s: number, right = 0, up = 0) {
  const u = wrapS(line, s) / line.ds;
  const i = Math.floor(u) % line.n,
    j = (i + 1) % line.n,
    f = u - Math.floor(u);
  const L = (a: Float64Array) => a[i] + (a[j] - a[i]) * f;
  const tx = L(line.tx),
    ty = L(line.ty),
    tz = L(line.tz);
  const h = Math.hypot(tx, tz) || 1;
  // Right = tangent × up, kept horizontal.
  const rx = -tz / h,
    rz = tx / h;
  return { x: L(line.x) + rx * right, y: L(line.y) + up, z: L(line.z) + rz * right, tx, ty, tz, rx, rz, i };
}
/** Nearest line sample to a point: search near `hint` (or everywhere when hint < 0). */
export function nearest(line: Line, x: number, y: number, z: number, hint = -1, window = 40) {
  let best = -1,
    bd = Infinity;
  const test = (i: number) => {
    const d = (line.x[i] - x) ** 2 + ((line.y[i] - y) * 1.5) ** 2 + (line.z[i] - z) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  };
  if (hint < 0) for (let i = 0; i < line.n; i++) test(i);
  else for (let k = -window; k <= window; k++) test((((hint + k) % line.n) + line.n) % line.n);
  return { i: best, s: best * line.ds, d: Math.sqrt(bd) };
}

// ——————————————————————————— Rings, checkpoints, updrafts, crystals ———————————————————————————
export type RingKind = "gold" | "boost" | "check";
export type Ring = { id: number; kind: RingKind; s: number; x: number; y: number; z: number; nx: number; ny: number; nz: number; r: number; cp: number };
export type Updraft = { s: number; x: number; z: number; r: number; y0: number; y1: number; lift: number };
export type Pickup = { id: number; s: number; x: number; y: number; z: number };
export const CHECKS = [0, 0.25, 0.5, 0.75];
export const RING_R = { gold: 4.2, boost: 5, check: 10 } as const;
export type Course = {
  def: CourseDef;
  line: Line;
  world: World;
  rings: Ring[];
  /** Checkpoint rings in order (also inside `rings`). */
  checks: Ring[];
  updrafts: Updraft[];
  pickups: Pickup[];
  /** Grid of nearest line distance per column (m), for the minimap and tests. */
  start: { s: number };
  /** Scenery the screen adds effects and sounds to: the cave stretch (m along the line) and waterfalls (top and foot). */
  features: Features;
};
export type Features = {
  cave: { s0: number; s1: number; mouth: number };
  falls: { x: number; z: number; top: number; foot: number; w: number }[];
  /** Openings in cave roofs that let daylight in (for light shafts). */
  shafts: { x: number; y0: number; y1: number; z: number; r: number }[];
};
function ringAt(line: Line, id: number, kind: RingKind, s: number, right = 0, up = 0, cp = -1): Ring {
  const p = pointAt(line, s, right, up);
  return { id, kind, s: wrapS(line, s), x: p.x, y: p.y, z: p.z, nx: p.tx, ny: p.ty, nz: p.tz, r: RING_R[kind], cp };
}
function placeRings(def: CourseDef, line: Line): Ring[] {
  const rings: Ring[] = [];
  CHECKS.forEach((f, k) => rings.push(ringAt(line, 0, "check", f * line.L, 0, 0, k)));
  for (const f of def.boosts) rings.push(ringAt(line, 0, "boost", f * line.L, 0, 0));
  const busy = rings.map((r) => r.s);
  const near = (s: number) => busy.some((b) => Math.abs(((s - b + line.L * 1.5) % line.L) - line.L / 2) < 22);
  // Gold rings every ~30 m on the racing line, weaving a little left/right and up/down.
  for (let s = 34; s < line.L - 24; s += 30) {
    if (near(s)) continue;
    rings.push(ringAt(line, 0, "gold", s, 3 * Math.sin(s / 85), 1.6 * Math.sin(s / 57)));
  }
  rings.sort((a, b) => a.s - b.s);
  rings.forEach((r, i) => (r.id = i));
  return rings;
}

// ——————————————————————————— World building ———————————————————————————
/** Big 5×7 block letters for the floating SPORTLE sign (original pixel shapes). */
const LETTERS: Record<string, string[]> = {
  S: ["01111", "11000", "11000", "01110", "00011", "00011", "11110"],
  P: ["11110", "11011", "11011", "11110", "11000", "11000", "11000"],
  O: ["01110", "11011", "11011", "11011", "11011", "11011", "01110"],
  R: ["11110", "11011", "11011", "11110", "11100", "11110", "11011"],
  T: ["11111", "11111", "00100", "00100", "00100", "00100", "00100"],
  L: ["11000", "11000", "11000", "11000", "11000", "11111", "11111"],
  E: ["11111", "11000", "11000", "11110", "11000", "11000", "11111"],
};
export const SIGN_AT = 46;
type Gen = {
  def: CourseDef;
  line: Line;
  cells: Uint8Array;
  /** Per column: nearest line sample (2D) and its horizontal distance. */
  nearI: Int32Array;
  nearD: Float32Array;
  /** Cells inside the carved cave (1), and columns that belong to a mountain (1). */
  cave: Uint8Array;
  mount: Uint8Array;
  feat: Features;
};
const colX = (ix: number) => OX + (ix + 0.5) * B,
  colZ = (iz: number) => OZ + (iz + 0.5) * B;
function set(g: Gen, ix: number, iy: number, iz: number, b: number) {
  if (ix < 0 || iz < 0 || ix >= NX || iz >= NZ || iy < 0 || iy >= NY) return;
  g.cells[cellIndex(ix, iy, iz)] = b;
}
function get(g: Gen, ix: number, iy: number, iz: number) {
  if (ix < 0 || iz < 0 || ix >= NX || iz >= NZ || iy >= NY) return AIR;
  if (iy < 0) return STONE;
  return g.cells[cellIndex(ix, iy, iz)];
}
function fillColumn(g: Gen, ix: number, iz: number, y0: number, y1: number, top: number, under: number, core: number) {
  // Cells from height y0 (m) up to y1 (m): top layer, two under layers, then core.
  const a = Math.max(0, Math.floor(y0 / B)),
    b = Math.min(NY, Math.ceil(y1 / B));
  for (let iy = a; iy < b; iy++) set(g, ix, iy, iz, iy === b - 1 ? top : iy >= b - 3 ? under : core);
}
function nearMap(g: Gen) {
  const { line } = g;
  const BIN = 16,
    NB = Math.ceil((NX * B) / BIN);
  const bins: number[][] = Array.from({ length: NB * NB }, () => []);
  for (let i = 0; i < line.n; i++) {
    const bx = Math.floor((line.x[i] - OX) / BIN),
      bz = Math.floor((line.z[i] - OZ) / BIN);
    if (bx >= 0 && bz >= 0 && bx < NB && bz < NB) bins[bz * NB + bx].push(i);
  }
  for (let iz = 0; iz < NZ; iz++)
    for (let ix = 0; ix < NX; ix++) {
      const x = colX(ix),
        z = colZ(iz);
      const bx = Math.floor((x - OX) / BIN),
        bz = Math.floor((z - OZ) / BIN);
      let best = -1,
        bd = Infinity;
      for (let dz = -3; dz <= 3; dz++)
        for (let dx = -3; dx <= 3; dx++) {
          const qx = bx + dx,
            qz = bz + dz;
          if (qx < 0 || qz < 0 || qx >= NB || qz >= NB) continue;
          for (const i of bins[qz * NB + qx]) {
            const d = (line.x[i] - x) ** 2 + (line.z[i] - z) ** 2;
            if (d < bd) {
              bd = d;
              best = i;
            }
          }
        }
      g.nearI[iz * NX + ix] = best;
      g.nearD[iz * NX + ix] = best < 0 ? 1e9 : Math.sqrt(bd);
    }
}
function island(g: Gen, is: Island, seed: number) {
  const r = is.r;
  const i0 = Math.floor((is.x - r - OX) / B) - 1,
    i1 = Math.ceil((is.x + r - OX) / B) + 1,
    k0 = Math.floor((is.z - r - OZ) / B) - 1,
    k1 = Math.ceil((is.z + r - OZ) / B) + 1;
  for (let iz = k0; iz <= k1; iz++)
    for (let ix = i0; ix <= i1; ix++) {
      const dx = colX(ix) - is.x,
        dz = colZ(iz) - is.z;
      const a = Math.atan2(dz, dx);
      // A wobbly outline (never a perfect circle) from a few fixed waves.
      const edge = r * (1 + 0.12 * Math.sin(a * 3 + seed) + 0.07 * Math.sin(a * 5 + seed * 2.3));
      const d = Math.hypot(dx, dz) / edge;
      if (d > 1) continue;
      const bump = hash3(ix, iz, seed) < 0.15 ? B : 0;
      const top = is.y + bump - (d > 0.85 ? B : 0);
      const bottom = is.y - is.depth * Math.pow(1 - d * d, 0.7) - B;
      fillColumn(g, ix, iz, bottom, top, GRASS, DIRT, STONE);
    }
  const R = rng(seed * 7919 + 13);
  for (let t = 0; t < (is.trees ?? 0); t++) {
    const a = R() * Math.PI * 2,
      rr = R() * r * 0.6;
    tree(g, is.x + Math.cos(a) * rr, is.z + Math.sin(a) * rr, R);
  }
  for (let f = 0; f < (is.falls ?? 0); f++) {
    // A waterfall pours off the edge, two blocks wide, down to the sea or onto rock below (never
    // ending in mid-air: with nothing below it, there is no waterfall).
    const a = R() * Math.PI * 2;
    const x = is.x + Math.cos(a) * (r * 1.02 + 1),
      z = is.z + Math.sin(a) * (r * 1.02 + 1);
    const [ix, , iz] = cellOf(x, 0, z);
    let bottom = -1;
    // Stop at the first rock or water below the lip (another island, the sea).
    for (let y = is.y - B; y > 0; y -= B) {
      const [, iy] = cellOf(x, y, z);
      if (get(g, ix, iy, iz) !== AIR) {
        bottom = (iy + 1) * B;
        break;
      }
    }
    if (bottom < 0 && g.def.sea > 0) bottom = g.def.sea;
    if (bottom < 0 || is.y - bottom < 10) continue;
    const side: [number, number] = Math.abs(Math.cos(a)) > 0.7 ? [0, 1] : [1, 0];
    for (let y = bottom; y < is.y; y += B)
      for (const [ox, oz] of [[0, 0], side]) {
        const [, iy] = cellOf(x, y + 0.5, z);
        if (get(g, ix + ox, iy, iz + oz) === AIR) set(g, ix + ox, iy, iz + oz, FALLS);
      }
    g.feat.falls.push({ x: colX(ix) + side[0], z: colZ(iz) + side[1], top: is.y, foot: bottom, w: 4 });
  }
}
function groundTop(g: Gen, ix: number, iz: number) {
  for (let iy = NY - 1; iy >= 0; iy--) if (SOLID[get(g, ix, iy, iz)]) return iy;
  return -1;
}
function tree(g: Gen, x: number, z: number, R: () => number) {
  const [ix, , iz] = cellOf(x, 0, z);
  const top = groundTop(g, ix, iz);
  if (top < 0 || get(g, ix, top, iz) !== GRASS) return;
  const h = 2 + Math.floor(R() * 2);
  for (let k = 1; k <= h; k++) set(g, ix, top + k, iz, WOOD);
  for (let dy = 0; dy < 3; dy++)
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        if (dy === 2 && (dx || dz)) continue;
        if (get(g, ix + dx, top + h + dy, iz + dz) === AIR) set(g, ix + dx, top + h + dy, iz + dz, LEAVES);
      }
}
/** Arch over the line at fraction f: blocks along a half circle across the flight direction. */
function arch(g: Gen, f: number, r: number, block: number) {
  const p = pointAt(g.line, f * g.line.L);
  for (let k = 0; k <= 48; k++) {
    const a = (k / 48) * Math.PI;
    const cx = p.x + p.rx * Math.cos(a) * r,
      cy = p.y - 4 + Math.sin(a) * (r + 2),
      cz = p.z + p.rz * Math.cos(a) * r;
    for (let dy = -1; dy <= 1; dy++)
      for (let dl = -1; dl <= 1; dl++) {
        const [ix, iy, iz] = cellOf(cx + p.tx * dl * B, cy + dy * B, cz + p.tz * dl * B);
        set(g, ix, iy, iz, block);
      }
    // The arch's feet go down to whatever is below (or 24 m).
    if (k === 0 || k === 48)
      for (let y = cy; y > Math.max(0, cy - 24); y -= B) {
        const [ix, iy, iz] = cellOf(cx, y, cz);
        if (SOLID[get(g, ix, iy, iz)]) break;
        set(g, ix, iy, iz, block);
      }
  }
}
function signBlocks(g: Gen) {
  // The SPORTLE wordmark in giant floating blocks over the start: flown under on every lap.
  const p = pointAt(g.line, SIGN_AT);
  // Letters run along the line's "right" vector, snapped to the nearest grid axis.
  const alongX = Math.abs(p.rx) >= Math.abs(p.rz);
  const dir = alongX ? Math.sign(p.rx) : Math.sign(p.rz);
  const word = "SPORTLE";
  const width = word.length * 6 - 1;
  const [cx, cy, cz] = cellOf(p.x, p.y + 10, p.z);
  for (let li = 0; li < word.length; li++) {
    const rows = LETTERS[word[li]];
    for (let row = 0; row < 7; row++)
      for (let col = 0; col < 5; col++) {
        if (rows[row][col] !== "1") continue;
        const u = li * 6 + col - Math.floor(width / 2);
        const ix = alongX ? cx + u * dir : cx,
          iz = alongX ? cz : cz + u * dir;
        set(g, ix, cy + (6 - row), iz, li < 5 ? SIGN : SIGN2);
      }
  }
}
function carveTube(g: Gen) {
  const { line } = g;
  const rx = Math.ceil(TUBE_R / B) + 1,
    ry = Math.ceil(TUBE_H / B) + 1;
  for (let i = 0; i < line.n; i++) {
    const [cx, cy, cz] = cellOf(line.x[i], line.y[i], line.z[i]);
    for (let dz = -rx; dz <= rx; dz++)
      for (let dx = -rx; dx <= rx; dx++) {
        const hx = colX(cx + dx) - line.x[i],
          hz = colZ(cz + dz) - line.z[i];
        const h2 = (hx * hx + hz * hz) / (TUBE_R * TUBE_R);
        if (h2 > 1) continue;
        for (let dy = -ry; dy <= ry; dy++) {
          const vy = ((cy + dy + 0.5) * B - line.y[i]) / TUBE_H;
          if (h2 + vy * vy > 1) continue;
          const b = get(g, cx + dx, cy + dy, cz + dz);
          if (SOLID[b]) set(g, cx + dx, cy + dy, cz + dz, AIR);
        }
      }
  }
}
function mountain(g: Gen, m: NonNullable<CourseDef["mountain"]>) {
  for (let iz = 0; iz < NZ; iz++)
    for (let ix = 0; ix < NX; ix++) {
      const d = Math.hypot(colX(ix) - m.x, colZ(iz) - m.z);
      const ground = 8 + (hash3(ix >> 2, iz >> 2, 5) < 0.3 ? B : 0);
      let h = ground;
      if (d < m.r) {
        const t = clamp((m.r - d) / (m.r - m.flat), 0, 1);
        const cliff = t * t * (3 - 2 * t);
        const dome = d < m.flat ? (1 - d / m.flat) * (m.peak - 96) : 0;
        h = Math.max(ground, 8 + cliff * 88 + dome + (hash3(ix >> 1, iz >> 1, 9) < 0.35 ? B : 0));
      }
      if (d < m.r) g.mount[iz * NX + ix] = 1;
      fillColumn(g, ix, iz, 0, h, h > 112 ? SNOW : GRASS, h > 112 ? STONE : DIRT, STONE);
    }
}
function canyon(g: Gen, c: NonNullable<CourseDef["canyon"]>) {
  const { line } = g;
  for (let iz = 0; iz < NZ; iz++)
    for (let ix = 0; ix < NX; ix++) {
      const k = iz * NX + ix;
      const d = g.nearD[k];
      const i = g.nearI[k];
      // Mesas: the plateau with a few stepped tops.
      let top = c.top + (hash3(ix >> 3, iz >> 3, 4) < 0.25 ? 2 * B : 0) + (hash3(ix >> 4, iz >> 4, 8) < 0.2 ? 4 * B : 0);
      let floor = -1;
      if (i >= 0) {
        const half = c.half + 3 * Math.sin(i * line.ds * 0.02);
        if (d < half) floor = Math.max(4, line.y[i] - 20);
        else if (d < half + B * 1.5) top = Math.min(top, Math.max(line.y[i] - 8, c.top - 2 * B));
      }
      const h = floor >= 0 ? Math.min(top, floor) : top;
      // Rock in layers: red and sun-coloured bands.
      const a = 0,
        b = Math.ceil(h / B);
      for (let iy = a; iy < b; iy++) set(g, ix, iy, iz, iy === b - 1 && floor < 0 ? SAND : Math.floor(iy / 2) % 3 === 1 ? RED2 : RED);
      if (floor >= 0) for (let y = h; y < h + 4; y += B) set(g, ix, Math.floor(y / B), iz, WATER);
    }
  // Rock bridges spanning the canyon (the flight tube runs under them).
  for (const ar of g.def.arches) {
    const p = pointAt(line, ar.f * line.L);
    for (let lat = -c.half - 10; lat <= c.half + 10; lat += B / 2) {
      const sag = (lat / (c.half + 10)) ** 2 * 6;
      for (let dl = -2; dl <= 2; dl++)
        for (let dy = 0; dy < 3; dy++) {
          const [ix, iy, iz] = cellOf(p.x + p.rx * lat + p.tx * dl * B, p.y + 9 - sag + dy * B, p.z + p.rz * lat + p.tz * dl * B);
          set(g, ix, iy, iz, ar.block);
        }
    }
  }
}
function town(g: Gen, t: NonNullable<CourseDef["town"]>) {
  const { line } = g;
  const gy = Math.floor(t.ground / B);
  for (let iz = 0; iz < NZ; iz++)
    for (let ix = 0; ix < NX; ix++) {
      for (let iy = 0; iy < gy; iy++) set(g, ix, iy, iz, iy === gy - 1 ? ((ix % 12 < 2 || iz % 12 < 2) ? COBBLE : GRASS) : DIRT);
    }
  // A river of water through town.
  for (let iz = 0; iz < NZ; iz++) {
    const cx = Math.floor(NX / 2 + Math.sin(iz / 18) * 10);
    for (let ix = cx - 3; ix <= cx + 3; ix++) set(g, ix, gy - 1, iz, WATER);
  }
  // Houses on a loose grid, never in the flight path.
  const R = rng(4242);
  for (let bz = 2; bz < NZ - 8; bz += 12)
    for (let bx = 2; bx < NX - 8; bx += 12) {
      if (R() < 0.18) continue;
      const w = 4 + Math.floor(R() * 3),
        d = 4 + Math.floor(R() * 3),
        h = 3 + Math.floor(R() * 4);
      const ox = bx + 2 + Math.floor(R() * 3),
        oz = bz + 2 + Math.floor(R() * 3);
      let clear = true;
      for (let z = oz - 2; z < oz + d + 2 && clear; z++)
        for (let x = ox - 2; x < ox + w + 2 && clear; x++) {
          const k = z * NX + x;
          const i = g.nearI[k];
          if (get(g, x, gy - 1, z) === WATER) clear = false;
          if (i >= 0 && g.nearD[k] < TUBE_R + 6 && line.y[i] - TUBE_H < t.ground + (h + 4) * B) clear = false;
        }
      if (!clear) continue;
      const roof = R() < 0.5 ? ROOF : ROOF2;
      for (let y = 0; y < h; y++)
        for (let z = 0; z < d; z++)
          for (let x = 0; x < w; x++) {
            const edge = x === 0 || z === 0 || x === w - 1 || z === d - 1;
            if (!edge && y < h - 1) continue;
            const win = edge && y % 2 === 1 && (x + z) % 2 === 1 && hash3(ox + x, gy + y, oz + z) < 0.6;
            set(g, ox + x, gy + y, oz + z, win ? WINDOW : y === 0 ? BRICK : PLANK);
          }
      // Stepped roof.
      for (let k = 0; k <= Math.min(w, d) / 2; k++)
        for (let z = k; z < d - k; z++) for (let x = k; x < w - k; x++) set(g, ox + x, gy + h + k, oz + z, roof);
      if (hash3(ox, oz, 77) < 0.6) set(g, ox - 1, gy + 1, oz - 1, LANTERN);
    }
  // Towers beside the line, with lanterns on top; bridges between each pair (fly under them).
  const tops = new Map<number, number[][]>();
  for (const tw of t.towers) {
    const p = pointAt(line, tw.f * line.L);
    const off = TUBE_R + 4 + tw.w;
    const cx = p.x + p.rx * off * tw.side,
      cz = p.z + p.rz * off * tw.side;
    const [ix, , iz] = cellOf(cx, 0, cz);
    const hcells = Math.floor(tw.h / B);
    const half = Math.floor(tw.w / 2);
    for (let y = gy; y < hcells; y++)
      for (let dz = -half; dz <= half; dz++)
        for (let dx = -half; dx <= half; dx++) {
          const edge = Math.abs(dx) === half || Math.abs(dz) === half;
          if (!edge) continue;
          const win = y % 4 === 2 && (dx === 0 || dz === 0);
          set(g, ix + dx, y, iz + dz, win ? WINDOW : y % 8 === 0 ? BRICK : STONE);
        }
    for (let dz = -half - 1; dz <= half + 1; dz++) for (let dx = -half - 1; dx <= half + 1; dx++) set(g, ix + dx, hcells, iz + dz, ROOF2);
    set(g, ix, hcells + 1, iz, LANTERN);
    set(g, ix, hcells + 2, iz, LANTERN);
    const list = tops.get(tw.f) ?? [];
    list.push([cx, cz]);
    tops.set(tw.f, list);
  }
  for (const f of t.bridges) {
    const pair = tops.get(f);
    if (!pair || pair.length < 2) continue;
    const p = pointAt(line, f * line.L);
    const y = p.y + TUBE_H + 3;
    const [a, b] = pair;
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (B / 2));
    for (let k = 0; k <= n; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / n,
        z = a[1] + ((b[1] - a[1]) * k) / n;
      const [ix, iy, iz] = cellOf(x, y, z);
      set(g, ix, iy, iz, PLANK);
      set(g, ix, iy + 1, iz, k % 6 === 0 ? LANTERN : AIR);
      if (k % 5 === 2) set(g, ix, iy - 1, iz, LANTERN);
    }
  }
}
/** Sky Temple: a hollow stepped temple floating over the sea, flown straight through. */
function temple(g: Gen, t: NonNullable<CourseDef["temple"]>) {
  const p = pointAt(g.line, t.f * g.line.L);
  const [cx, cy, cz] = cellOf(p.x, p.y, p.z);
  const h = Math.round(t.half / B),
    y0 = cy - Math.round(t.below / B),
    y1 = cy + Math.round(t.above / B);
  for (let dz = -h; dz <= h; dz++)
    for (let dx = -h; dx <= h; dx++) {
      const wall = Math.abs(dx) === h || Math.abs(dz) === h;
      const corner = Math.abs(dx) >= h - 1 && Math.abs(dz) >= h - 1;
      // Floor and ceiling: two layers; walls: one, with tall window slots.
      for (let iy = y0 - 1; iy <= y1 + 1; iy++) {
        const slab = iy <= y0 || iy >= y1;
        const slot = wall && !corner && (dx + dz) % 4 === 0 && iy > y0 + 2 && iy < y1 - 2;
        if (slab) set(g, cx + dx, iy, cz + dz, iy === y1 + 1 && wall ? SIGN : (dx + dz) % 2 ? STONE : BRICK);
        else if (wall && !slot) set(g, cx + dx, iy, cz + dz, iy === y1 - 1 ? SIGN : corner ? STONE : BRICK);
      }
      // Underside tapering into a rocky root.
      const d = Math.max(Math.abs(dx), Math.abs(dz)) / h;
      const root = Math.round((1 - d) * 10);
      for (let k = 1; k <= root; k++) set(g, cx + dx, y0 - 1 - k, cz + dz, STONE);
    }
  // Stepped roof.
  for (let k = 0; k < h; k += 2)
    for (let dz = -h + k; dz <= h - k; dz++)
      for (let dx = -h + k; dx <= h - k; dx++) set(g, cx + dx, y1 + 2 + (k >> 1), cz + dz, k % 4 ? ROOF2 : STONE);
  // Columns inside, with lanterns and crystals on them.
  for (const [ax, az] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    const x = cx + ax * (h - 4),
      z = cz + az * (h - 4);
    for (let iy = y0 + 1; iy < y1; iy++) set(g, x, iy, z, iy === y0 + 4 ? LANTERN : STONE);
    set(g, x, y0 + 1, z + az, CRYSTAL);
  }
  // A glowing floor pattern.
  for (let dz = -h + 2; dz <= h - 2; dz++) for (let dx = -h + 2; dx <= h - 2; dx++) if ((Math.abs(dx) + Math.abs(dz)) % 6 === 0) set(g, cx + dx, y0, cz + dz, CRYSTAL2);
}
/** Sea stacks: tall rock columns standing in the water beside the line. */
function stacks(g: Gen, list: NonNullable<CourseDef["stacks"]>) {
  for (const st of list) {
    const p = pointAt(g.line, st.f * g.line.L);
    const off = TUBE_R + 5;
    const [ix, , iz] = cellOf(p.x + p.rx * off * st.side, 0, p.z + p.rz * off * st.side);
    const top = Math.floor((p.y + 18) / B);
    for (let iy = 0; iy <= top; iy++)
      for (let dz = -2; dz <= 2; dz++)
        for (let dx = -2; dx <= 2; dx++) {
          if (Math.abs(dx) + Math.abs(dz) > 3) continue;
          set(g, ix + dx, iy, iz + dz, iy === top ? GRASS : iy % 5 === 0 ? SAND : STONE);
        }
    set(g, ix, top + 1, iz, LANTERN);
  }
}
// ——— Mountains and caves: the outside → cave → outside stretch of every course ———
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Line samples of the cave stretch. */
const caveRange = (g: Gen, cv: CaveDef) => [Math.floor(cv.f0 * g.line.n), Math.min(g.line.n - 1, Math.ceil(cv.f1 * g.line.n))];
/** Is the cell centre within the flight tube (plus a margin) of the racing line? */
function nearTube(g: Gen, ix: number, iy: number, iz: number, margin: number) {
  if (ix < 0 || iz < 0 || ix >= NX || iz >= NZ) return false;
  const k = iz * NX + ix;
  const i = g.nearI[k];
  if (i < 0) return false;
  const h = g.nearD[k] / (TUBE_R + margin),
    v = ((iy + 0.5) * B - g.line.y[i]) / (TUBE_H + margin);
  return h * h + v * v <= 1;
}
/** Top, under-layer and core blocks of a mountain in each theme. */
function themeBlocks(theme: CaveTheme, iy: number): [number, number, number] {
  if (theme === "sand") return [SAND, iy % 3 === 1 ? RED2 : RED, Math.floor(iy / 2) % 3 === 1 ? RED2 : RED];
  return [GRASS, DIRT, STONE];
}
/** A mountain built around the cave stretch: cliffs at the mouths, a peak in the middle, snow on top. */
function caveMountain(g: Gen, cv: CaveDef) {
  const { line } = g;
  const [i0, i1] = caveRange(g, cv);
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (let i = i0; i <= i1; i++) {
    x0 = Math.min(x0, line.x[i]);
    x1 = Math.max(x1, line.x[i]);
    z0 = Math.min(z0, line.z[i]);
    z1 = Math.max(z1, line.z[i]);
  }
  const R = cv.R;
  const a0 = Math.max(0, Math.floor((x0 - R - OX) / B)),
    a1 = Math.min(NX - 1, Math.ceil((x1 + R - OX) / B)),
    b0 = Math.max(0, Math.floor((z0 - R - OZ) / B)),
    b1 = Math.min(NZ - 1, Math.ceil((z1 + R - OZ) / B));
  // Heights first (cells per column), then materials: steep faces are bare rock, not grass steps.
  const tall = new Map<number, number>();
  for (let iz = b0; iz <= b1; iz++)
    for (let ix = a0; ix <= a1; ix++) {
      const x = colX(ix),
        z = colZ(iz);
      let best = i0,
        bd = Infinity;
      for (let i = i0; i <= i1; i++) {
        const d = (line.x[i] - x) ** 2 + (line.z[i] - z) ** 2;
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      const t = (best - i0) / Math.max(1, i1 - i0);
      // Past either end the mountain drops away in a cliff, so the cave mouths sit at f0 and f1.
      let beyond = 0;
      if (best === i0 || best === i1) {
        const sg = best === i0 ? -1 : 1;
        beyond = Math.max(0, ((x - line.x[best]) * line.tx[best] + (z - line.z[best]) * line.tz[best]) * sg);
      }
      // A wobbly outline from a few fixed waves, never a perfect tube.
      const core = 1 - Math.sqrt(bd) / R + 0.07 * Math.sin(x * 0.05 + z * 0.02) + 0.05 * Math.sin(z * 0.07 - x * 0.03 + 1.3);
      if (core <= 0) continue;
      const shape = smooth(0, 0.3, core) * (1 - smooth(2, 14, beyond));
      const ridge = 0.35 + 0.65 * Math.sin(Math.PI * t);
      const top = line.y[best] + TUBE_H + 9 + cv.peak * Math.pow(Math.min(1, core), 1.4) * ridge + (hash3(ix >> 1, iz >> 1, 31) < 0.3 ? B : 0) + 3 * Math.sin(x * 0.11) * Math.sin(z * 0.09);
      const gt = groundTop(g, ix, iz);
      const base = gt < 0 ? 0 : (gt + 1) * B;
      const h = Math.min(WORLD_TOP - B * 2, base + (top - base) * shape);
      if (h <= base + 1) continue;
      tall.set(iz * NX + ix, Math.ceil(h / B));
    }
  const heightAt = (ix: number, iz: number) => tall.get(iz * NX + ix) ?? (ix < 0 || iz < 0 || ix >= NX || iz >= NZ ? 0 : groundTop(g, ix, iz) + 1);
  for (const [col, n] of tall) {
    const ix = col % NX,
      iz = (col - ix) / NX;
    g.mount[col] = 1;
    const low = Math.min(heightAt(ix + 1, iz), heightAt(ix - 1, iz), heightAt(ix, iz + 1), heightAt(ix, iz - 1));
    const steep = n - low > 2;
    {
      for (let iy = 0; iy < n; iy++) {
        const [topB, sub, coreB] = themeBlocks(cv.theme, iy);
        const snow = n * B > cv.snow;
        let b = iy === n - 1 ? (snow ? SNOW : steep ? coreB : topB) : iy >= n - 3 ? (snow || steep ? coreB : sub) : coreB;
        // Ice outcrops just under the snow.
        if (snow && iy >= n - 2 && hash3(ix >> 1, iy, iz >> 1) < 0.07) b = ICE;
        set(g, ix, iy, iz, b);
      }
    }
  }
}
type Dims = [number, number, number];
const CHAMBER: Record<ChamberKind | "passage", Dims> = {
  passage: [11.5, 9.5, 8.5],
  squeeze: [10.2, 8.4, 8],
  cathedral: [22, 26, 11],
  lake: [18, 11, 18],
  lava: [15, 12, 11],
  fungus: [15, 11, 10],
};
/** Chamber weights at fraction f of the lap: [kind, weight 0..1] for the strongest one. */
function chamberAt(cv: CaveDef, f: number): [ChamberKind | "passage", number] {
  let best: [ChamberKind | "passage", number] = ["passage", 0];
  for (const c of cv.chambers) {
    const w = 1 - smooth(c.len * 0.3, c.len * 0.5, Math.abs(f - c.f));
    if (w > best[1]) best = [c.kind, w];
  }
  return best;
}
/** Hollow out the cave: a rough passage around the line, swelling into chambers; lakes get water below the tube. */
function carveCave(g: Gen, cv: CaveDef) {
  const { line } = g;
  const [i0, i1] = caveRange(g, cv);
  // One water level per lake chamber (the lowest tube bottom minus 3 m), so lakes are flat.
  const levels = cv.chambers.map((c) => {
    if (c.kind !== "lake") return -1;
    let lo = Infinity;
    for (let i = Math.floor((c.f - c.len / 2) * line.n); i <= Math.ceil((c.f + c.len / 2) * line.n); i++) lo = Math.min(lo, line.y[(i + line.n) % line.n]);
    return Math.floor((lo - TUBE_H - 3) / B) * B;
  });
  for (let i = i0; i <= i1; i++) {
    const p = pointAt(line, i * line.ds);
    const f = i / line.n;
    const [kind, w] = chamberAt(cv, f);
    // Narrow to a plain passage near the mouths.
    const edge = Math.min(1, (i - i0) / 4, (i1 - i) / 4);
    const k = w * edge;
    const d0 = CHAMBER.passage,
      d1 = CHAMBER[kind];
    const rx = d0[0] + (d1[0] - d0[0]) * k,
      up = d0[1] + (d1[1] - d0[1]) * k,
      down = d0[2] + (d1[2] - d0[2]) * k;
    const hl = Math.hypot(p.tx, p.tz) || 1;
    const ax = p.tx / hl,
      az = p.tz / hl;
    for (let a = -1.5; a <= 1.5; a += 1)
      for (let l = -rx - 1; l <= rx + 1; l += 1)
        for (let v = -down - 1; v <= up + 1; v += 1) {
          const ry = v > 0 ? up : down;
          const x = p.x + p.rx * l + ax * a,
            y = p.y + v,
            z = p.z + p.rz * l + az * a;
          const [ix, iy, iz] = cellOf(x, y, z);
          if (ix < 0 || iz < 0 || ix >= NX || iz >= NZ || iy < 1 || iy >= NY - 1) continue;
          const e = (l / rx) ** 2 + (v / ry) ** 2;
          if (e > 1 + (hash3(ix, iy, iz) - 0.5) * 0.3) continue;
          const idx = cellIndex(ix, iy, iz);
          g.cave[idx] = 1;
          if (SOLID[g.cells[idx]]) g.cells[idx] = AIR;
        }
  }
  // Lakes: flood the chamber below its level (spreading only through carved cave cells).
  cv.chambers.forEach((c, n) => {
    const wl = levels[n];
    if (wl < 0) return;
    const ly = Math.floor(wl / B);
    const q: number[] = [];
    const lo = Math.floor((c.f - c.len / 2) * line.n),
      hi = Math.ceil((c.f + c.len / 2) * line.n);
    for (let i = lo; i <= hi; i++) {
      const [ix, , iz] = cellOf(line.x[i], 0, line.z[i]);
      for (let iy = 1; iy < ly; iy++) {
        const idx = cellIndex(ix, iy, iz);
        if (g.cave[idx] && g.cells[idx] === AIR) {
          g.cells[idx] = WATER;
          q.push(ix, iy, iz);
        }
      }
    }
    while (q.length) {
      const iz = q.pop()!,
        iy = q.pop()!,
        ix = q.pop()!;
      for (const [dx, dy, dz] of [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 0, 1],
        [0, 0, -1],
        [0, -1, 0],
      ]) {
        const jx = ix + dx,
          jy = iy + dy,
          jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= NX || jz >= NZ || jy < 1 || jy >= ly) continue;
        const j = cellIndex(jx, jy, jz);
        if (g.cave[j] && g.cells[j] === AIR) {
          g.cells[j] = WATER;
          q.push(jx, jy, jz);
        }
      }
    }
  });
}
/** Wall materials, crystals, stalactites and stalagmites, crystal columns, timber frames and roof shafts. */
function decorateCave(g: Gen, cv: CaveDef) {
  const { line } = g;
  const [i0, i1] = caveRange(g, cv);
  const N6 = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  const caveAir = (ix: number, iy: number, iz: number) => ix >= 0 && iz >= 0 && ix < NX && iz < NZ && iy >= 0 && iy < NY && g.cave[cellIndex(ix, iy, iz)] === 1 && !SOLID[g.cells[cellIndex(ix, iy, iz)]];
  // Bounding box of the carved cells.
  let a0 = NX,
    a1 = 0,
    b0 = NZ,
    b1 = 0;
  for (let i = i0; i <= i1; i++) {
    const [ix, , iz] = cellOf(line.x[i], 0, line.z[i]);
    a0 = Math.min(a0, ix - 16);
    a1 = Math.max(a1, ix + 16);
    b0 = Math.min(b0, iz - 16);
    b1 = Math.max(b1, iz + 16);
  }
  a0 = Math.max(0, a0);
  b0 = Math.max(0, b0);
  a1 = Math.min(NX - 1, a1);
  b1 = Math.min(NZ - 1, b1);
  const hang: [number, number, number, number, number][] = [];
  for (let iz = b0; iz <= b1; iz++)
    for (let ix = a0; ix <= a1; ix++)
      for (let iy = 1; iy < NY - 1; iy++) {
        const idx = cellIndex(ix, iy, iz);
        const b = g.cells[idx];
        if (!SOLID[b] || b === SIGN || b === SIGN2) continue;
        let open = false;
        for (const [dx, dy, dz] of N6) if (caveAir(ix + dx, iy + dy, iz + dz)) open = true;
        if (!open) continue;
        const floor = caveAir(ix, iy + 1, iz),
          ceiling = caveAir(ix, iy - 1, iz);
        const i = g.nearI[iz * NX + ix];
        const [kind, w] = i >= 0 ? chamberAt(cv, i / line.n) : (["passage", 0] as [ChamberKind | "passage", number]);
        const h = hash3(ix, iy, iz),
          h2 = hash3(iz, ix, iy + 7);
        let m = b;
        if (cv.theme === "ice") m = h < 0.16 ? ICE : h < 0.36 ? (floor ? SNOW : STONE) : h < 0.375 ? CRYSTAL : h < 0.7 ? STONE : CAVE;
        else if (cv.theme === "crystal") m = h < 0.03 ? CRYSTAL : h < 0.05 ? CRYSTAL2 : h < 0.55 ? CAVE : STONE;
        else if (cv.theme === "sand") m = Math.floor(iy / 2) % 3 === 1 ? RED2 : RED;
        else if (cv.theme === "mine") m = h < 0.3 ? CAVE : h < 0.315 ? CRYSTAL : STONE;
        else m = h < 0.025 ? CRYSTAL2 : floor && h < 0.6 ? SAND : h < 0.5 ? CAVE : STONE;
        if (kind === "lava" && w > 0.5 && floor && h2 < 0.35) m = LAVA;
        if (kind === "fungus" && w > 0.5 && (floor || h2 < 0.3) && h2 < 0.16) m = FUNGUS;
        if (cv.theme === "sand" && h2 > 0.97) m = FUNGUS;
        g.cells[idx] = m;
        // Stalactites hang from ceilings and stalagmites rise from floors, never into the tube.
        if (ceiling && h2 < 0.11) hang.push([ix, iy - 1, iz, -1, 1 + Math.floor(hash3(ix, iz, 5) * (kind === "cathedral" ? 6 : 3))]);
        if (floor && h2 > 0.93 && m !== LAVA) hang.push([ix, iy + 1, iz, 1, 1 + Math.floor(hash3(iz, ix, 9) * 3)]);
      }
  for (const [ix, iy0, iz, dir, len] of hang)
    for (let k = 0; k < len; k++) {
      const iy = iy0 + dir * k;
      if (!caveAir(ix, iy, iz) || g.cells[cellIndex(ix, iy, iz)] !== AIR || nearTube(g, ix, iy, iz, 3)) break;
      const tip = k === len - 1;
      set(g, ix, iy, iz, cv.theme === "ice" ? (tip ? ICE : STONE) : cv.theme === "crystal" && tip ? CRYSTAL : cv.theme === "sand" ? RED2 : CAVE);
    }
  // Chamber features along the line.
  for (let i = i0 + 4; i <= i1 - 4; i++) {
    const p = pointAt(line, i * line.ds);
    const [kind, w] = chamberAt(cv, i / line.n);
    if (kind === "cathedral" && w > 0.7 && i % 5 === 0) {
      // Columns of crystal (ice, timber, sandstone) standing beside the flight path.
      for (const side of [-1, 1])
        for (const off of [TUBE_R + 7, TUBE_R + 11.5]) {
          const [ix, iy, iz] = cellOf(p.x + p.rx * off * side, p.y, p.z + p.rz * off * side);
          const col = cv.theme === "mine" ? PLANK : cv.theme === "sand" ? RED2 : cv.theme === "ice" ? ICE : CRYSTAL;
          for (const dir of [1, -1])
            for (let k = dir > 0 ? 0 : 1; k < 20; k++) {
              const y = iy + dir * k;
              if (!caveAir(ix, y, iz) || nearTube(g, ix, y, iz, 2)) break;
              set(g, ix, y, iz, k % 7 === 3 && cv.theme !== "crystal" ? CRYSTAL : col);
            }
        }
    }
    if (kind === "cathedral" && w > 0.95 && i % 9 === 0) {
      // A shaft of daylight through the roof.
      const side = (i >> 1) % 2 ? 1 : -1;
      const cx = p.x + p.rx * (TUBE_R + 2) * side,
        cz = p.z + p.rz * (TUBE_R + 2) * side;
      const [jx, jy, jz] = cellOf(cx, p.y, cz);
      let topY = jy;
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          if (dx * dx + dz * dz > 2) continue;
          for (let iy = jy; iy < NY; iy++) {
            const idx = cellIndex(jx + dx, iy, jz + dz);
            if (!SOLID[g.cells[idx]] && !g.cave[idx] && iy > jy + 4) break;
            if (SOLID[g.cells[idx]]) g.cells[idx] = AIR;
            g.cave[idx] = 1;
            topY = Math.max(topY, iy);
          }
        }
      g.feat.shafts.push({ x: colX(jx), z: colZ(jz), y0: p.y, y1: (topY + 1) * B, r: 3 });
    }
    if (cv.theme === "mine" && kind !== "cathedral" && i % 6 === 0) {
      // Timber frames with lanterns, wider than the tube.
      const off = TUBE_R + 1.6;
      for (let l = -off; l <= off; l += B / 2) {
        const [ix, iy, iz] = cellOf(p.x + p.rx * l, p.y + TUBE_H + 2, p.z + p.rz * l);
        if (caveAir(ix, iy, iz) && !nearTube(g, ix, iy, iz, 0.5)) set(g, ix, iy, iz, PLANK);
      }
      for (const side of [-1, 1])
        for (let v = -TUBE_H - 2; v <= TUBE_H + 2; v += B) {
          const [ix, iy, iz] = cellOf(p.x + p.rx * off * side, p.y + v, p.z + p.rz * off * side);
          if (caveAir(ix, iy, iz) && !nearTube(g, ix, iy, iz, 0.5)) set(g, ix, iy, iz, Math.abs(v) < 1 ? LANTERN : PLANK);
        }
    }
  }
}
/**
 * The cave's way out: the first line sample after the middle that no longer has rock overhead.
 * A curtain of falling water pours over the mouth from the cliff lip (flown straight through),
 * into the sea or a lake dug at the foot.
 */
function exitFalls(g: Gen, cv: CaveDef) {
  const { line } = g;
  const [i0, i1] = caveRange(g, cv);
  let mouth = i1;
  for (let i = Math.floor((i0 + i1) / 2); i < i1 + 40; i++) {
    const k = i % line.n;
    const [ix, iy, iz] = cellOf(line.x[k], line.y[k], line.z[k]);
    // Rock overhead (three or more blocks: a plank bridge does not count).
    let rock = 0;
    for (let y = iy + Math.ceil(TUBE_H / B) + 1; y < NY; y++) if (SOLID[get(g, ix, y, iz)]) rock++;
    if (rock < 3) {
      mouth = k;
      break;
    }
  }
  g.feat.cave = { s0: i0 * line.ds, s1: i1 * line.ds, mouth: mouth * line.ds };
  if (!cv.falls) return;
  const p = pointAt(line, mouth * line.ds);
  const lip = pointAt(line, (mouth - 3) * line.ds);
  let foot = Infinity,
    top = 0;
  const half = CHAMBER.passage[0] + 3;
  const cells: [number, number, number, number][] = [];
  for (let l = -half; l <= half; l += 1) {
    const [lx, , lz] = cellOf(lip.x + lip.rx * l, 0, lip.z + lip.rz * l);
    const lt = groundTop(g, lx, lz);
    const [ix, , iz] = cellOf(p.x + p.rx * l, 0, p.z + p.rz * l);
    if (lt < 0) continue;
    // From the lip down to the first rock or water below the line (only open cells get water).
    let iy = Math.min(lt, Math.floor(p.y / B));
    while (iy > 0 && get(g, ix, iy, iz) === AIR) iy--;
    if (iy * B > p.y) continue;
    cells.push([ix, iz, iy + 1, lt]);
    foot = Math.min(foot, (iy + 1) * B);
    top = Math.max(top, (lt + 1) * B);
  }
  for (const [ix, iz, y0, y1] of cells) for (let iy = y0; iy <= y1; iy++) if (get(g, ix, iy, iz) === AIR) set(g, ix, iy, iz, FALLS);
  g.feat.falls.push({ x: p.x, z: p.z, top, foot, w: half * 2 });
  // A pool at the foot when it lands on ground (the sea catches it otherwise).
  const [fx, , fz] = cellOf(p.x + p.tx * 6, 0, p.z + p.tz * 6);
  const fy = Math.floor(foot / B) - 1;
  if (get(g, fx, fy, fz) !== WATER)
    for (let dz = -9; dz <= 9; dz++)
      for (let dx = -9; dx <= 9; dx++) {
        if (dx * dx + dz * dz > 81 - hash3(fx + dx, fz + dz, 3) * 20) continue;
        const t = groundTop(g, fx + dx, fz + dz);
        if (t < 1 || Math.abs(t - fy) > 2 || nearTube(g, fx + dx, t, fz + dz, 0)) continue;
        set(g, fx + dx, t, fz + dz, WATER);
        if (dx * dx + dz * dz < 30) {
          set(g, fx + dx, t - 1, fz + dz, WATER);
          set(g, fx + dx, t - 2, fz + dz, SAND);
        }
      }
}
/** Pine trees on mountain slopes (snowy ones up high), clear of the flight tube. */
function pines(g: Gen) {
  for (let iz = 2; iz < NZ - 2; iz++)
    for (let ix = 2; ix < NX - 2; ix++) {
      if (!g.mount[iz * NX + ix] || hash3(ix, iz, 101) > 0.022) continue;
      const top = groundTop(g, ix, iz);
      const b = get(g, ix, top, iz);
      if (top < 4 || top > NY - 9 || (b !== GRASS && b !== SNOW)) continue;
      // Not on a cliff edge.
      if ([groundTop(g, ix + 2, iz), groundTop(g, ix - 2, iz), groundTop(g, ix, iz + 2), groundTop(g, ix, iz - 2)].some((t) => Math.abs(t - top) > 2)) continue;
      const h = 2 + Math.floor(hash3(iz, ix, 3) * 2);
      const cells: [number, number, number, number][] = [];
      for (let k = 1; k <= h; k++) cells.push([ix, top + k, iz, WOOD]);
      const layers = [2, 1, 1, 0];
      layers.forEach((r, n) => {
        for (let dz = -r; dz <= r; dz++)
          for (let dx = -r; dx <= r; dx++) {
            if (Math.abs(dx) + Math.abs(dz) > r + (r > 1 ? 1 : 0)) continue;
            cells.push([ix + dx, top + h - 1 + n, iz + dz, n === 3 && b === SNOW ? SNOW : PINE]);
          }
      });
      if (cells.some(([x, y, z]) => nearTube(g, x, y, z, 2.5) || (get(g, x, y, z) !== AIR && !(x === ix && z === iz)))) continue;
      for (const [x, y, z, blk] of cells) if (get(g, x, y, z) === AIR) set(g, x, y, z, blk);
    }
}
function vents(g: Gen, ups: Updraft[]) {
  for (const u of ups) {
    const [ix, , iz] = cellOf(u.x, 0, u.z);
    const top = groundTop(g, ix, iz);
    if (top < 0 || top * B > u.y0 + 10) continue;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) set(g, ix + dx, top, iz + dz, VENT);
  }
}
function generate(def: CourseDef, line: Line, ups: Updraft[]): { world: World; feat: Features } {
  const feat: Features = { cave: { s0: 0, s1: 0, mouth: 0 }, falls: [], shafts: [] };
  const g: Gen = { def, line, cells: new Uint8Array(NX * NY * NZ), nearI: new Int32Array(NX * NZ), nearD: new Float32Array(NX * NZ), cave: new Uint8Array(NX * NY * NZ), mount: new Uint8Array(NX * NZ), feat };
  nearMap(g);
  // Floor everywhere: a sea bed under water (or plain ground) so there is always ground below.
  if (!def.canyon && !def.town && !def.mountain)
    for (let iz = 0; iz < NZ; iz++)
      for (let ix = 0; ix < NX; ix++) {
        set(g, ix, 0, iz, SAND);
        for (let y = B; y < def.sea; y += B) set(g, ix, Math.floor(y / B), iz, WATER);
      }
  if (def.mountain) mountain(g, def.mountain);
  if (def.canyon) canyon(g, def.canyon);
  if (def.town) town(g, def.town);
  def.islands.forEach((is, k) => island(g, is, k * 17 + def.id.length));
  for (const a of def.arches) if (a.r > 0) arch(g, a.f, a.r, a.block);
  if (def.temple) temple(g, def.temple);
  if (def.stacks) stacks(g, def.stacks);
  if (def.cave.build) caveMountain(g, def.cave);
  carveCave(g, def.cave);
  carveTube(g);
  decorateCave(g, def.cave);
  exitFalls(g, def.cave);
  pines(g);
  vents(g, ups);
  signBlocks(g);
  settleFalls(g);
  return { world: { cells: g.cells }, feat };
}
/**
 * Waterfalls built early (off floating islands) can be partly buried by later rock (a mountain):
 * re-measure each one from the finished world (its lowest falling-water cell), drop any that are
 * gone, and record where each really lands.
 */
function settleFalls(g: Gen) {
  g.feat.falls = g.feat.falls.filter((f) => {
    const r = Math.ceil(f.w / 2 / B) + 1;
    const [cx, , cz] = cellOf(f.x, 0, f.z);
    let lo = Infinity,
      hi = -Infinity;
    for (let dz = -r; dz <= r; dz++)
      for (let dx = -r; dx <= r; dx++)
        for (let iy = 0; iy < NY; iy++)
          if (get(g, cx + dx, iy, cz + dz) === FALLS) {
            lo = Math.min(lo, iy);
            hi = Math.max(hi, iy);
          }
    if (!Number.isFinite(lo) || (hi + 1 - lo) * B < 10) return false;
    f.foot = lo * B;
    f.top = Math.max(f.top, (hi + 1) * B);
    return true;
  });
}
const cache = new Map<CourseId, Course>();
const prebuilt = new Map<string, { world: World; feat: Features }>();
/**
 * Hand over a course's block world built elsewhere: the browser builds worlds in a Web Worker so
 * changing course never stalls the screen. Ignored once the course exists here.
 */
export function primeCourse(id: string, built: { world: World; feat: Features }) {
  if (!cache.has(id as CourseId)) prebuilt.set(id, built);
}
/** The full course (built once per process and cached): line, world, rings, updrafts, pickups. */
export function course(id: string): Course {
  const def = courseDef(id);
  const hit = cache.get(def.id);
  if (hit) return hit;
  const line = buildLine(def.pts);
  const rings = placeRings(def, line);
  const updrafts: Updraft[] = def.updrafts.map((u) => {
    const p = pointAt(line, u.f * line.L);
    return { s: u.f * line.L, x: p.x, z: p.z, r: 10, y0: p.y - 40, y1: p.y + u.rise + 8, lift: 13 };
  });
  const pickups: Pickup[] = def.crystals.map((f, i) => {
    const p = pointAt(line, f * line.L, i % 2 ? 3 : -3, 1);
    return { id: i, s: f * line.L, x: p.x, y: p.y, z: p.z };
  });
  const pre = prebuilt.get(def.id);
  prebuilt.delete(def.id);
  const { world, feat } = pre ?? generate(def, line, updrafts);
  clearRings(world, rings);
  const c: Course = { def, line, world, rings, checks: rings.filter((r) => r.kind === "check").sort((a, b) => a.cp - b.cp), updrafts, pickups, start: { s: 0 }, features: feat };
  cache.set(def.id, c);
  return c;
}

/** No ring runs through a block: blocks its tube passes through (a big checkpoint gate grazing a hill) are cleared. */
function clearRings(world: World, rings: Ring[]) {
  for (const r of rings) {
    let ax = -r.nz,
      az = r.nx;
    const al = Math.hypot(ax, az) || 1;
    ax /= al;
    az /= al;
    const bx = r.ny * az,
      by = r.nz * ax - r.nx * az,
      bz = -r.ny * ax;
    const n = Math.ceil((r.r * Math.PI * 2) / 0.5);
    for (let k = 0; k < n; k++) {
      const th = (k / n) * Math.PI * 2;
      const x = r.x + (ax * Math.cos(th) + bx * Math.sin(th)) * r.r,
        y = r.y + by * Math.sin(th) * r.r,
        z = r.z + (az * Math.cos(th) + bz * Math.sin(th)) * r.r;
      // The tube is up to 0.55 m thick: clear every cell within 0.7 m of the circle.
      for (const [dx, dy, dz] of [[0, 0, 0], [0.7, 0, 0], [-0.7, 0, 0], [0, 0.7, 0], [0, -0.7, 0], [0, 0, 0.7], [0, 0, -0.7]]) {
        const ix = Math.floor((x + dx - OX) / B),
          iy = Math.floor((y + dy) / B),
          iz = Math.floor((z + dz - OZ) / B);
        if (ix < 0 || iz < 0 || ix >= NX || iz >= NZ || iy < 0 || iy >= NY) continue;
        const idx = (iz * NX + ix) * NY + iy;
        if (BLOCKS[world.cells[idx]].solid) world.cells[idx] = AIR;
      }
    }
  }
}
// ——————————————————————————— Geometry helpers ———————————————————————————
/**
 * Did the path from p0 to p1 pass through the ring? Tested on the segment between two ticks, so a
 * glider that moves several metres a tick can't skip through. Returns the crossing side (+1
 * forward, -1 backward) or 0.
 */
export function crossRing(r: Pick<Ring, "x" | "y" | "z" | "nx" | "ny" | "nz" | "r">, p0: number[], p1: number[], slack = 0) {
  const d0 = (p0[0] - r.x) * r.nx + (p0[1] - r.y) * r.ny + (p0[2] - r.z) * r.nz;
  const d1 = (p1[0] - r.x) * r.nx + (p1[1] - r.y) * r.ny + (p1[2] - r.z) * r.nz;
  if ((d0 < 0 && d1 < 0) || (d0 > 0 && d1 > 0) || d0 === d1) return 0;
  const t = d0 / (d0 - d1);
  const x = p0[0] + (p1[0] - p0[0]) * t - r.x,
    y = p0[1] + (p1[1] - p0[1]) * t - r.y,
    z = p0[2] + (p1[2] - p0[2]) * t - r.z;
  if (Math.hypot(x, y, z) > r.r + slack) return 0;
  return d1 >= d0 ? 1 : -1;
}
/** Closest distance from a point to the segment p0–p1. */
export function segDist(p0: number[], p1: number[], q: number[]) {
  const vx = p1[0] - p0[0],
    vy = p1[1] - p0[1],
    vz = p1[2] - p0[2];
  const l2 = vx * vx + vy * vy + vz * vz || 1;
  const t = clamp(((q[0] - p0[0]) * vx + (q[1] - p0[1]) * vy + (q[2] - p0[2]) * vz) / l2, 0, 1);
  return Math.hypot(p0[0] + vx * t - q[0], p0[1] + vy * t - q[1], p0[2] + vz * t - q[2]);
}
/**
 * How far (0..1) a camera can go from `from` toward `eye` without entering a solid block (it
 * stops a little short), so chase cameras never clip into the world.
 */
export function clearReach(w: World, from: number[], eye: number[]) {
  const len = Math.hypot(eye[0] - from[0], eye[1] - from[1], eye[2] - from[2]) || 1;
  const steps = Math.ceil(len / 0.5);
  for (let k = 1; k <= steps; k++) {
    const f = k / steps;
    if (solidAt(w, from[0] + (eye[0] - from[0]) * f, from[1] + (eye[1] - from[1]) * f, from[2] + (eye[2] - from[2]) * f)) return Math.max(0, f - 1.2 / len);
  }
  return 1;
}

// ——————————————————————————— Game state (snapshots) ———————————————————————————
export type GlideMode = "race" | "trial" | "challenge";
export type BotLevel = "rookie" | "club" | "pro";
export const BOT_LEVELS: { id: BotLevel; name: string }[] = [
  { id: "rookie", name: "Rookie" },
  { id: "club", name: "Club" },
  { id: "pro", name: "Pro" },
];
export const MODES: { id: GlideMode; name: string; note: string }[] = [
  { id: "race", name: "Race", note: "Race the bots (and friends) through every checkpoint" },
  { id: "trial", name: "Time trial", note: "Just you and the ghost of your best run" },
  { id: "challenge", name: "Ring Challenge", note: "Free flight: as many rings as you can in 90 s" },
];
export const CHALLENGE_TIME = 90;
export const MAX_FLYERS = 8;
export const BOT_NAMES = ["Orbit", "Nova", "Dash", "Pixel", "Comet", "Juno", "Echo", "Zuma", "Blip", "Tango"];
/** Wing colours (Sportle palette). */
export const WINGS: [number, number, number][] = [
  [0.92, 0.96, 0.22],
  [0.33, 0.66, 0.98],
  [1, 0.55, 0.18],
  [0.86, 0.17, 0.27],
  [0.55, 0.36, 0.95],
  [0.2, 0.8, 0.5],
  [0.95, 0.3, 0.62],
  [0.97, 0.96, 0.93],
];
export const WING_NAMES = ["Sportle yellow", "Sky blue", "Sunset orange", "Rally red", "Grape", "Meadow", "Pink", "Snow"];
export type Callout = { who: string; text: string; kind: string; at: number };
export type Flyer = {
  id: string;
  name: string;
  bot: BotLevel | null;
  /** Keyboard flyer on a TV (no phone). */
  kb: boolean;
  display: string;
  outfit: Outfit;
  gear: Gear;
  color: number;
  connected: boolean;
  ready: boolean;
  /** Joined while a race was running: flies from the next race on. */
  waiting: boolean;
  /** Phone away: the glider is on autopilot until it is back. */
  auto: boolean;
  x: number;
  y: number;
  z: number;
  /** Heading (rad, 0 = +x, π/2 = +z), flight-path angle (+ = climbing) and bank (+ = right). */
  h: number;
  p: number;
  b: number;
  v: number;
  /** Steering as the server sees it (smoothed bank and pitch input). */
  bankIn: number;
  pitchIn: number;
  boosts: number;
  boostT: number;
  brake: boolean;
  /** Barrel roll (s left) and crash tumble (s left); respawn countdown (s) after a big crash. */
  roll: number;
  tumble: number;
  respawn: number;
  lift: number;
  lap: number;
  /** Checkpoints passed in total; the next one is cp % checks. */
  cps: number;
  /** Missed the next checkpoint: loop back to it. */
  missed: boolean;
  wrong: boolean;
  /** Progress along the line (m, unwrapped) for placings and the minimap. */
  u: number;
  s: number;
  place: number;
  streak: number;
  bestStreak: number;
  rings: number;
  finished: number;
  best: number;
  laps: number[];
  crashes: number;
  /** In snapshots: is this flyer's phone (or keyboard) live right now? */
  live?: boolean;
};
export type Glide = {
  game: "glide";
  mode: GlideMode;
  course: CourseId;
  laps: number;
  bots: number;
  level: BotLevel;
  phase: "lobby" | "countdown" | "race" | "results";
  /** Race clock (s): negative in the countdown. */
  clock: number;
  paused: boolean;
  message: string;
  event: number;
  callouts: Callout[];
  shared: boolean;
  flyers: Flyer[];
  seed: number;
  /** Ring Challenge: seconds left. */
  left: number;
};
export const ordinal = (n: number) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");

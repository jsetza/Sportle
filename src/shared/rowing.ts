/**
 * Sportle River Rowing: shared rules, courses, boat physics, bot steering and the phone's
 * stroke reader. The server runs the physics (120 Hz, authoritative); the TV's menu preview runs
 * the same step locally for a self-paddling demo boat.
 *
 * World: metres, y up. A heading h points along (cos h, sin h) in (x, z); increasing h turns
 * right. "off" is the sideways distance from the river's centre line, positive to the right of
 * the downstream direction.
 */
export const TITLE = "River Rowing";
export const TUNING = {
  dt: 1 / 120,
  /** Forward push of one full-power stroke (m/s² at the stroke's average). */
  force: 4.0,
  /** Back-paddle push (fraction of force) and its turn (fraction of turn). */
  backForce: 0.75,
  backTurn: 1.3,
  /** Yaw from one stroke (rad/s² average): a full-power kayak stroke turns ~10°. */
  turn: 1.05,
  /** Stroke length on the water (s). */
  strokeDur: 0.42,
  yawDamp: 2.4,
  drag1: 0.15,
  drag2: 0.085,
  /** Keel: sideways motion through the water dies away with this time constant (s). */
  keel: 0.28,
  /** Rudder: turn (rad/s² per m/s of speed at full depth) and the drag it adds (1/s). */
  rudderTurn: 0.5,
  rudderDrag: 0.3,
  /** Rhythm meter (0..1): gained by steady alternating strokes, lost by ragged ones. */
  rhythmGain: 0.17,
  rhythmLoss: 0.22,
  rhythmDecay: 0.07,
  rhythmBonus: 0.28,
  /** Tandem: each seat's push alone, the window for strokes that land together, and its bonus. */
  tandemSeat: 0.58,
  syncWindow: 0.2,
  syncBonus: 1.45,
  /** Extra current on a ribbon (m/s); push from a clean drop landing (m/s², for dropBoost s). */
  ribbon: 1.7,
  dropBoost: 1.3,
  boostForce: 2.6,
  halfBeam: 0.55,
  boatRadius: 0.72,
  gatePenalty: 3,
  countdown: 3,
  /** After the first boat finishes, the others have this long (s). */
  finishWait: 45,
  /** Fastest strokes accepted from one seat (s apart). */
  minStroke: 0.2,
  stale: 400,
  future: 150,
  rate: 70,
  timeout: 4000,
  /** Water surface falls this much per metre downstream (besides drops). */
  slope: 0.003,
  gravity: 9.8,
};
const C = TUNING;
export const LEVELS = ["Rookie", "Club", "Pro"];
export const BOT = {
  power: [0.62, 0.79, 0.93],
  cadence: [0.8, 0.63, 0.53],
  /** Racing-line error (m) and how far ahead they look (s of travel). */
  error: [1.1, 0.55, 0.15],
  look: [1.5, 1.35, 1.25],
};
export const MODES = [
  "Practice lab",
  "Time trial",
  "Race vs bots",
  "Split-screen race",
  "Online race",
  "Co-op tandem",
];
/** Humans needed (min, max) per mode. */
export const SEATS: [number, number][] = [
  [1, 4],
  [1, 1],
  [1, 4],
  [2, 4],
  [2, 8],
  [2, 4],
];
export const CRAFTS = {
  kayak: { name: "Kayak", force: 1, turn: 1.12, drag: 1, stable: 0 },
  canoe: { name: "Canoe", force: 1.04, turn: 0.86, drag: 1.03, stable: 1 },
};
export type Craft = keyof typeof CRAFTS;
export const HOURS = ["Dawn", "Day", "Sunset", "Night"];
export const WEATHERS = ["Clear", "Rain", "Fog", "Snow"];
export const COLORS = [
  "#ff5a36",
  "#2fb8ff",
  "#ffd23f",
  "#7ee05a",
  "#c86bff",
  "#ff7ab8",
  "#33e0c7",
  "#ff9a2e",
];
export const BOT_NAMES = ["Otter", "Heron", "Pike", "Willow", "Moss", "Kestrel", "Brook"];
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// ——— Courses ———
export type Biome = "meadow" | "gorge" | "forest" | "night" | "glacier" | "lagoon";
/** [length m, turn over it in degrees (+ right), width m, flow m/s] */
type Seg = [number, number, number, number];
export type CourseDef = {
  id: string;
  name: string;
  blurb: string;
  biome: Biome;
  hour: number;
  weather: number;
  loop?: boolean;
  segs: Seg[];
  /** [s, off, width] */
  gates: [number, number, number?][];
  /** [s, off, radius] */
  rocks: [number, number, number][];
  /** [s, off, radius] */
  eddies: [number, number, number][];
  /** [s0, s1, strength 0..1] */
  rapids: [number, number, number][];
  /** [s0, s1, off] */
  ribbons: [number, number, number][];
  /** [s, height] */
  drops: [number, number][];
};
export const COURSES: CourseDef[] = [
  {
    id: "willow",
    name: "Willow Bend",
    blurb: "A gentle meadow river at sunrise. Gates, a few rocks and one current ribbon.",
    biome: "meadow",
    hour: 0,
    weather: 0,
    segs: [
      [45, 0, 16, 1.1],
      [60, 40, 15, 1.25],
      [55, -55, 14, 1.35],
      [70, 15, 16, 1.25],
      [60, 55, 14, 1.45],
      [45, 0, 13, 1.7],
      [70, -65, 15, 1.4],
      [60, 20, 16, 1.3],
      [75, -25, 15, 1.35],
      [50, 0, 17, 1.2],
    ],
    gates: [
      [100, -2.5],
      [190, 2.5],
      [290, -2.5],
      [400, 2],
      [505, -1.5],
    ],
    rocks: [
      [150, 4, 1.3],
      [245, -4, 1.5],
      [330, 3.8, 1.1],
      [455, -3.2, 1.4],
      [555, 3.5, 1.2],
    ],
    eddies: [
      [180, -5, 3],
      [470, 5, 3],
    ],
    rapids: [[225, 270, 0.35]],
    ribbons: [
      [350, 395, 0],
      [530, 575, 1],
    ],
    drops: [],
  },
  {
    id: "gorge",
    name: "Foxglove Gorge",
    blurb: "Red rock walls, quick rapids and a small drop.",
    biome: "gorge",
    hour: 1,
    weather: 0,
    segs: [
      [40, 0, 12, 1.6],
      [55, -35, 11, 1.9],
      [50, 45, 10.5, 2.1],
      [60, -20, 11, 2.0],
      [45, 0, 10.5, 2.3],
      [60, 50, 11, 2.1],
      [50, -45, 10.5, 2.2],
      [60, 15, 12, 2.0],
      [55, -30, 11, 2.1],
      [45, 0, 13, 1.8],
    ],
    gates: [
      [80, 2],
      [170, -2],
      [285, 1.5],
      [395, -2],
      [460, 2],
    ],
    rocks: [
      [120, -3, 1.2],
      [150, 2.8, 1.0],
      [262, -2.8, 1.0],
      [330, 3, 1.2],
      [430, -3, 1.1],
      [500, 2.6, 1.1],
    ],
    eddies: [
      [195, 3.6, 2.2],
      [410, -3.8, 2.2],
    ],
    rapids: [
      [110, 160, 0.55],
      [320, 360, 0.6],
      [480, 515, 0.5],
    ],
    ribbons: [
      [215, 250, 0],
      [365, 400, -0.5],
    ],
    drops: [[232, 1.6]],
  },
  {
    id: "cedar",
    name: "Cedar Falls Run",
    blurb: "A forest river with rapids above a big waterfall.",
    biome: "forest",
    hour: 2,
    weather: 0,
    segs: [
      [45, 0, 15, 1.3],
      [60, 45, 14, 1.5],
      [55, -40, 13, 1.7],
      [50, 0, 12, 2.0],
      [40, 0, 13, 2.1],
      [60, -50, 15, 1.5],
      [60, 40, 14, 1.6],
      [50, 0, 13, 1.9],
      [60, -35, 14, 1.7],
      [45, 0, 16, 1.4],
      [50, 25, 15, 1.4],
    ],
    gates: [
      [85, -2],
      [145, 2.5],
      [300, -2.2],
      [350, 2],
      [455, -1.8],
      [545, 2],
    ],
    rocks: [
      [120, 3.5, 1.3],
      [188, -2.6, 1.0],
      [204, 3, 1.0],
      [322, -4, 1.3],
      [395, 3.6, 1.2],
      [500, -3.4, 1.3],
    ],
    eddies: [
      [270, -4.8, 2.6],
      [410, 4.8, 2.5],
    ],
    rapids: [
      [170, 226, 0.6],
      [430, 470, 0.45],
    ],
    ribbons: [
      [255, 288, 0.5],
      [505, 540, 0],
    ],
    drops: [[235, 3.6]],
  },
  {
    id: "lantern",
    name: "Lantern Creek",
    blurb: "A night creek of tight bends, lit by lanterns and fireflies.",
    biome: "night",
    hour: 3,
    weather: 0,
    segs: [
      [35, 0, 12, 1.1],
      [45, 60, 11, 1.3],
      [45, -70, 10.5, 1.4],
      [40, 0, 11, 1.4],
      [45, 75, 10.5, 1.3],
      [45, -60, 11, 1.5],
      [40, 0, 10.5, 1.6],
      [50, -55, 11, 1.3],
      [45, 70, 10.5, 1.4],
      [40, -20, 11, 1.5],
      [45, 0, 12, 1.3],
      [40, 30, 12, 1.2],
    ],
    gates: [
      [60, -1.5],
      [105, 2],
      [145, -2],
      [185, 1.5],
      [230, -2],
      [262, 1.8],
      [320, -1.5],
      [365, 2],
      [410, -1.8],
      [455, 1.5],
      [495, 0],
    ],
    rocks: [
      [90, -3, 1],
      [200, 3, 1.1],
      [300, 3, 1],
      [380, -3, 1.1],
      [440, -3.2, 1],
    ],
    eddies: [
      [160, -3.9, 2],
      [340, 3.8, 2],
    ],
    rapids: [[278, 300, 0.4]],
    ribbons: [
      [165, 182, 0],
      [462, 490, -0.5],
    ],
    drops: [],
  },
  {
    id: "glacier",
    name: "Glacier Chute",
    blurb: "Fast blue meltwater, ice floes, snow and two drops.",
    biome: "glacier",
    hour: 1,
    weather: 3,
    segs: [
      [40, 0, 14, 2.0],
      [55, -30, 13, 2.3],
      [45, 0, 12, 2.6],
      [55, 40, 13, 2.4],
      [50, -35, 12, 2.6],
      [45, 0, 12, 2.8],
      [60, 45, 13, 2.4],
      [50, -20, 12, 2.5],
      [45, 0, 13, 2.7],
      [55, 30, 14, 2.3],
      [45, 0, 15, 2.0],
    ],
    gates: [
      [62, -2],
      [215, 2],
      [275, -1.5],
      [385, 1.8],
      [490, -1.5],
    ],
    rocks: [
      [75, 3, 1.3],
      [165, -3, 1.2],
      [182, 2.6, 1.1],
      [258, 3.2, 1.2],
      [320, -2.8, 1.2],
      [368, 3, 1.1],
      [470, -3.2, 1.3],
      [522, 3.4, 1.2],
    ],
    eddies: [
      [235, -4.1, 2.3],
      [458, 4.4, 2.3],
    ],
    rapids: [
      [148, 190, 0.5],
      [300, 340, 0.55],
    ],
    ribbons: [
      [100, 117, 0],
      [405, 421, 0],
      [525, 545, 0],
    ],
    drops: [
      [118, 1.8],
      [422, 1.4],
    ],
  },
  {
    id: "lab",
    name: "Stroke Lab Lagoon",
    blurb: "A calm loop for learning strokes, turns, back-paddles and the rudder.",
    biome: "lagoon",
    hour: 1,
    weather: 0,
    loop: true,
    segs: [
      [35, 0, 24, 0.12],
      [62, 180, 24, 0.12],
      [35, 0, 24, 0.12],
      [62, 180, 24, 0.12],
    ],
    gates: [
      [18, 0, 6],
      [115, 0, 6],
    ],
    rocks: [],
    eddies: [],
    rapids: [],
    ribbons: [],
    drops: [],
  },
];
/** Race courses (the lab is only for Practice). */
export const RACE_COURSES = COURSES.filter((c) => !c.loop);
export type Course = CourseDef & {
  length: number;
  /** Per-metre samples of the centre line. */
  n: number;
  x: Float64Array;
  z: Float64Array;
  h: Float64Array;
  w: Float64Array;
  flow: Float64Array;
  y: Float64Array;
  rough: Float64Array;
  /** Bots' racing line: offset from the centre per sample. */
  line: Float64Array;
  rockAt: { x: number; z: number; r: number; s: number; off: number }[];
  eddyAt: { x: number; z: number; r: number; s: number; off: number }[];
  gateAt: { x: number; z: number; s: number; off: number; w: number; h: number }[];
  box: [number, number, number, number];
};
const built = new Map<string, Course>();
const smooth = (t: number) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};
export function courseById(id: string) {
  return COURSES.find((c) => c.id === id) ?? COURSES[0];
}
/** Water level at distance s (m): a gentle downhill plus each drop's step. */
function levelAt(def: CourseDef, s: number) {
  let y = def.loop ? 0 : -C.slope * s;
  for (const [ds, dh] of def.drops) y -= dh * smooth((s - ds) / 1.2);
  return y;
}
export function buildCourse(id: string): Course {
  const hit = built.get(id);
  if (hit) return hit;
  const def = courseById(id);
  const length = def.segs.reduce((a, s) => a + s[0], 0);
  const n = Math.round(length) + 1;
  const x = new Float64Array(n),
    z = new Float64Array(n),
    h = new Float64Array(n),
    w = new Float64Array(n),
    flow = new Float64Array(n),
    y = new Float64Array(n),
    rough = new Float64Array(n);
  let px = 0,
    pz = 0,
    ph = 0,
    seg = 0,
    segStart = 0;
  for (let i = 0; i < n; i++) {
    while (seg < def.segs.length - 1 && i >= segStart + def.segs[seg][0]) {
      segStart += def.segs[seg][0];
      seg++;
    }
    const [len, turn, width, fl] = def.segs[seg];
    const prev = def.segs[Math.max(0, seg - 1)];
    const k = seg ? smooth((i - segStart) / 15) : 1;
    w[i] = prev[2] + (width - prev[2]) * k;
    flow[i] = prev[3] + (fl - prev[3]) * k;
    x[i] = px;
    z[i] = pz;
    h[i] = ph;
    y[i] = levelAt(def, i);
    const dh = ((turn * Math.PI) / 180) / len;
    // Step 1 m along the arc: heading at the middle of the step.
    const mid = ph + dh / 2;
    px += Math.cos(mid);
    pz += Math.sin(mid);
    ph += dh;
  }
  for (const [a, b, k] of def.rapids)
    for (let i = Math.max(0, Math.floor(a) - 8); i < Math.min(n, b + 8); i++)
      rough[i] = Math.max(rough[i], k * smooth((i - a + 8) / 8) * smooth((b + 8 - i) / 8));
  for (const [ds] of def.drops)
    for (let i = Math.max(0, Math.floor(ds) - 4); i < Math.min(n, ds + 9); i++)
      rough[i] = Math.max(rough[i], 1 - Math.abs(i - ds - 2) / 8);
  const place = (s: number, off: number) => {
    const i = clamp(Math.round(s), 0, n - 1);
    return { x: x[i] - Math.sin(h[i]) * off, z: z[i] + Math.cos(h[i]) * off };
  };
  const rockAt = def.rocks.map(([s, off, r]) => ({ ...place(s, off), r, s, off }));
  const eddyAt = def.eddies.map(([s, off, r]) => ({ ...place(s, off), r, s, off }));
  const gateAt = def.gates.map(([s, off, gw]) => ({ ...place(s, off), s, off, w: gw ?? 3.6, h: h[Math.round(s)] }));
  let box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) box = [Math.min(box[0], x[i]), Math.min(box[1], z[i]), Math.max(box[2], x[i]), Math.max(box[3], z[i])];
  const c: Course = { ...def, length, n, x, z, h, w, flow, y, rough, line: new Float64Array(n), rockAt, eddyAt, gateAt, box };
  c.line = racingLine(c);
  built.set(id, c);
  return c;
}
/** Bots' line: through each gate, along ribbons, clear of rocks and eddies, smoothed. */
function racingLine(c: Course) {
  const n = c.n,
    line = new Float64Array(n);
  const want = new Float64Array(n),
    weight = new Float64Array(n);
  const pin = (i: number, off: number, k: number) => {
    if (i < 0 || i >= n) return;
    if (k > weight[i]) {
      weight[i] = k;
      want[i] = off;
    }
  };
  for (const [a, b, off] of c.ribbons) for (let i = Math.floor(a); i <= b; i++) pin(i, off, 0.6);
  for (const g of c.gateAt) for (let d = -26; d <= 6; d++) pin(Math.round(g.s) + d, g.off, d >= -6 ? 1 : 0.4 + 0.6 * ((d + 26) / 20));
  for (let i = 0; i < n; i++) line[i] = weight[i] ? want[i] : 0;
  const keepClear = () => {
    for (const o of [...c.rockAt, ...c.eddyAt]) {
      const clear = o.r + 1.7;
      for (let i = Math.max(0, Math.floor(o.s - o.r - 7)); i <= Math.min(n - 1, o.s + o.r + 5); i++) {
        const d = line[i] - o.off;
        if (Math.abs(d) >= clear) continue;
        const half = c.w[i] / 2 - 1.3;
        // Go round the side with more room, unless a gate pins the line here.
        const right = o.off + clear,
          left = o.off - clear;
        const room = (v: number) => half - Math.abs(v);
        let to = d >= 0 ? right : left;
        if (room(to) < 0) to = to === right ? left : right;
        if (weight[i] < 1) line[i] = clamp(to, -half, half);
      }
    }
  };
  for (let pass = 0; pass < 6; pass++) {
    keepClear();
    const copy = Float64Array.from(line);
    for (let i = 0; i < n; i++) {
      if (weight[i] >= 1) continue;
      let sum = 0,
        cnt = 0;
      for (let d = -6; d <= 6; d++) {
        const j = c.loop ? (i + d + n) % n : clamp(i + d, 0, n - 1);
        sum += copy[j];
        cnt++;
      }
      line[i] = sum / cnt;
    }
  }
  keepClear();
  for (let i = 0; i < n; i++) line[i] = clamp(line[i], -(c.w[i] / 2 - 1.3), c.w[i] / 2 - 1.3);
  return line;
}
/** Where a point is along the river: nearest sample near `hint`, s, offset and the local frame. */
export function locate(c: Course, px: number, pz: number, hint = -1) {
  const n = c.n;
  let best = 0,
    bd = Infinity;
  if (hint < 0) {
    for (let i = 0; i < n; i += 2) {
      const d = (c.x[i] - px) ** 2 + (c.z[i] - pz) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    hint = best;
  }
  bd = Infinity;
  for (let k = -14; k <= 14; k++) {
    let i = hint + k;
    if (c.loop) i = ((i % (n - 1)) + (n - 1)) % (n - 1);
    else if (i < 0 || i >= n) continue;
    const d = (c.x[i] - px) ** 2 + (c.z[i] - pz) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  const hh = c.h[best],
    fx = Math.cos(hh),
    fz = Math.sin(hh);
  const dx = px - c.x[best],
    dz = pz - c.z[best];
  const along = dx * fx + dz * fz;
  let s = best + along;
  if (c.loop) s = ((s % (n - 1)) + (n - 1)) % (n - 1);
  const off = -dx * fz + dz * fx;
  return { i: best, s, off, w: c.w[best], h: hh, fx, fz };
}
/** Sample value at s with linear interpolation. */
export function at(c: Course, arr: Float64Array, s: number) {
  const n = c.n;
  if (c.loop) s = ((s % (n - 1)) + (n - 1)) % (n - 1);
  const i = clamp(Math.floor(s), 0, n - 2),
    k = clamp(s - i, 0, 1);
  return arr[i] + (arr[i + 1] - arr[i]) * k;
}
export function waterY(c: Course, s: number) {
  return c.loop ? 0 : levelAt(c, s);
}
/** World point at (s, off) on the surface. */
export function pointAt(c: Course, s: number, off: number) {
  const x = at(c, c.x, s),
    z = at(c, c.z, s),
    h = at(c, c.h, s);
  return { x: x - Math.sin(h) * off, y: waterY(c, s), z: z + Math.cos(h) * off, h };
}
/**
 * The water's velocity at a place (m/s, world x/z): the river's flow (fastest mid-stream),
 * current ribbons, rapids' cross-currents (deterministic in s and t) and eddies' upstream swirl.
 */
export function flowAt(c: Course, loc: ReturnType<typeof locate>, px: number, pz: number, t: number) {
  const s = loc.s,
    half = loc.w / 2,
    q = clamp(Math.abs(loc.off) / half, 0, 1);
  let along = at(c, c.flow, s) * (1 - 0.55 * q * q * q),
    side = 0;
  const k = at(c, c.rough, s);
  if (k > 0.01) {
    along += k * 0.5;
    side += k * 1.15 * Math.sin(0.45 * s + 1.9 * t + 1.3 * Math.sin(0.21 * s - 0.7 * t)) * (0.6 + 0.4 * Math.cos(loc.off * 1.3 + t));
  }
  for (const [a, b, o] of c.ribbons) {
    if (s < a - 3 || s > b + 3) continue;
    const d = Math.abs(loc.off - o);
    if (d < 1.7) along += C.ribbon * (1 - (d / 1.7) ** 2) * smooth((s - a + 3) / 6) * smooth((b + 3 - s) / 6);
  }
  let vx = loc.fx * along - loc.fz * side,
    vz = loc.fz * along + loc.fx * side;
  for (const e of c.eddyAt) {
    const dx = px - e.x,
      dz = pz - e.z,
      d = Math.hypot(dx, dz);
    if (d >= e.r) continue;
    const k2 = 1 - d / e.r,
      spin = e.off > 0 ? 1 : -1;
    // Upstream near the eddy, plus a slow swirl around its centre.
    vx += -loc.fx * at(c, c.flow, s) * 1.25 * k2 + (-dz / (d || 1)) * spin * 0.9 * k2;
    vz += -loc.fz * at(c, c.flow, s) * 1.25 * k2 + (dx / (d || 1)) * spin * 0.9 * k2;
  }
  return { vx, vz };
}

// ——— Snapshot types ———
export type Stroke = { side: number; power: number; back: boolean; t0: number; seat: number; mul: number };
export type Seat = { side: number; power: number; back: boolean; at: number; rudder: number };
export type Boat = {
  id: string;
  craft: Craft;
  color: number;
  name: string;
  crew: string[];
  bot: boolean;
  x: number;
  y: number;
  z: number;
  h: number;
  /** Velocity relative to the water (world x/z). */
  rx: number;
  rz: number;
  /** Ground velocity (world), yaw rate and vertical speed. */
  vx: number;
  vz: number;
  r: number;
  vy: number;
  s: number;
  off: number;
  i: number;
  air: boolean;
  wobble: number;
  boost: number;
  rhythm: number;
  gate: number;
  gates: number;
  missed: number;
  penalty: number;
  finish: number;
  place: number;
  strokes: Stroke[];
  seats: Seat[];
  count: number;
  syncs: number;
  /** Laps of the lab loop (Practice). */
  laps: number;
  lastSide: number;
  lastAt: number;
  lastGap: number;
  bumpAt: number;
  drills: boolean[];
};
export type Paddler = {
  id: string;
  name: string;
  display: string;
  bot: boolean;
  online: boolean;
  ready: boolean;
  boat: string;
  seat: number;
  keys: boolean;
  /** Most recent stroke as read on the phone (Practice readout). */
  last: { side: number; power: number; back: boolean } | null;
};
export type RowEvent = {
  id: number;
  kind: "stroke" | "bump" | "rock" | "gate" | "miss" | "drop" | "splash" | "sync" | "finish" | "go" | "drill" | "start";
  boat: string;
  x: number;
  y: number;
  z: number;
  side: number;
  power: number;
  time: number;
  text?: string;
};
export type Row = {
  mode: number;
  course: string;
  level: number;
  craft: Craft;
  hour: number;
  weather: number;
  phase: "lobby" | "countdown" | "race" | "over";
  paused: boolean;
  away: boolean;
  time: number;
  /** Race clock (s since GO). */
  clock: number;
  firstFinish: number;
  boats: Boat[];
  players: Paddler[];
  events: RowEvent[];
  message: string;
  until: number;
  round: number;
};
export const DRILLS = [
  "Six strokes, alternating sides",
  "One strong stroke",
  "Turn half a circle with strokes",
  "Back-paddle to a stop",
  "Rudder turn while gliding",
];
export function newBoat(id: string, craft: Craft, color: number, name: string, crew: string[], bot: boolean): Boat {
  return {
    id,
    craft,
    color,
    name,
    crew,
    bot,
    x: 0,
    y: 0,
    z: 0,
    h: 0,
    rx: 0,
    rz: 0,
    vx: 0,
    vz: 0,
    r: 0,
    vy: 0,
    s: 0,
    off: 0,
    i: 0,
    air: false,
    wobble: 0,
    boost: 0,
    rhythm: 0,
    gate: 0,
    gates: 0,
    missed: 0,
    penalty: 0,
    finish: -1,
    place: 0,
    strokes: [],
    seats: crew.map(() => ({ side: 0, power: 0, back: false, at: -10, rudder: 0 })),
    count: 0,
    syncs: 0,
    laps: 0,
    lastSide: 0,
    lastAt: -10,
    lastGap: 0,
    bumpAt: -10,
    drills: DRILLS.map(() => false),
  };
}
/** Put a boat at (s, off), facing downstream, still. */
export function placeBoat(c: Course, b: Boat, s: number, off: number) {
  const p = pointAt(c, s, off);
  b.x = p.x;
  b.z = p.z;
  b.y = p.y;
  b.h = p.h;
  b.rx = b.rz = b.vx = b.vz = b.r = b.vy = 0;
  const l = locate(c, b.x, b.z);
  b.i = l.i;
  b.s = l.s;
  b.off = l.off;
  b.air = false;
  b.gate = 0;
  while (b.gate < c.gateAt.length && c.gateAt[b.gate].s < s) b.gate++;
}
/** Start grid: up to five boats abreast, then a second row. */
export function gridSpot(c: Course, i: number, count: number) {
  const row = Math.floor(i / 5),
    inRow = Math.min(5, count - row * 5),
    k = i % 5;
  const s = (c.loop ? 6 : 9) - row * 4;
  const w = at(c, c.w, s) - 3,
    gap = Math.min(2.4, w / Math.max(1, inRow - 1 || 1));
  return { s, off: (k - (inRow - 1) / 2) * gap };
}
export type Hooks = {
  event?: (kind: RowEvent["kind"], b: Boat, x: number, y: number, z: number, side: number, power: number, text?: string) => void;
};
/**
 * Add a stroke to a boat. Rhythm: alternating sides at a steady gap builds it; anything else
 * lets it fall. Tandem: two seats' strokes inside the sync window both get the sync bonus.
 */
export function addStroke(b: Boat, seat: number, side: number, power: number, back: boolean, time: number, hooks?: Hooks) {
  side = side < 0 ? -1 : 1;
  power = clamp(power, 0, 1);
  const tandem = b.seats.length > 1;
  let mul = tandem ? C.tandemSeat : 1;
  if (!back) {
    const gap = time - b.lastAt;
    const steady = b.lastGap > 0 && Math.abs(gap - b.lastGap) < 0.3 * b.lastGap;
    if (!tandem) {
      if (side !== b.lastSide && gap > 0.3 && gap < 1.4 && (steady || b.lastGap === 0)) b.rhythm = Math.min(1, b.rhythm + C.rhythmGain);
      else b.rhythm = Math.max(0, b.rhythm - C.rhythmLoss);
    }
    if (tandem) {
      const other = b.strokes.find((s) => s.seat !== seat && !s.back && Math.abs(s.t0 - time) <= C.syncWindow);
      if (other) {
        mul *= C.syncBonus;
        other.mul *= C.syncBonus;
        b.syncs++;
        b.rhythm = Math.min(1, b.rhythm + 0.2);
        hooks?.event?.("sync", b, b.x, b.y, b.z, 0, 1);
      } else if (b.strokes.every((s) => s.seat === seat || time - s.t0 > C.syncWindow)) b.rhythm = Math.max(0, b.rhythm - 0.05);
    }
    b.lastGap = gap < 1.6 ? gap : 0;
    b.lastSide = side;
    b.lastAt = time;
  }
  b.strokes.push({ side, power, back, t0: time, seat, mul });
  if (b.strokes.length > 6) b.strokes.shift();
  b.seats[seat] = { ...b.seats[seat], side, power, back, at: time };
  b.count++;
  // Where the blade enters the water: beside the boat, a little ahead of the paddler.
  const fx = Math.cos(b.h),
    fz = Math.sin(b.h);
  const seatAhead = tandem ? (seat === 0 ? 0.9 : -0.9) : 0;
  hooks?.event?.("stroke", b, b.x + fx * (0.5 + seatAhead) - fz * side * 1.05, b.y, b.z + fz * (0.5 + seatAhead) + fx * side * 1.05, side, power, back ? "back" : "");
}
/** Advance one boat by dt. Collisions with other boats are separate (see collideBoats). */
export function stepBoat(c: Course, b: Boat, time: number, dt = C.dt, hooks?: Hooks) {
  const craft = CRAFTS[b.craft];
  const fx = Math.cos(b.h),
    fz = Math.sin(b.h);
  let u = b.rx * fx + b.rz * fz,
    v = -b.rx * fz + b.rz * fx;
  let thrust = 0,
    torque = 0;
  const wob = b.wobble > 0 ? 0.55 : 1;
  for (const s of b.strokes) {
    const a = (time - s.t0) / C.strokeDur;
    if (a < 0 || a > 1) continue;
    const shape = Math.sin(Math.PI * a) * (Math.PI / 2);
    const k = s.power * s.mul * shape * wob;
    const rh = 1 + C.rhythmBonus * b.rhythm;
    if (s.back) {
      thrust -= C.force * C.backForce * k * craft.force;
      torque += s.side * C.turn * C.backTurn * k * craft.turn;
    } else {
      thrust += C.force * k * craft.force * rh;
      // A sweep from a slow boat turns it more (as a real sweep stroke spins a still kayak).
      torque -= s.side * C.turn * k * craft.turn * (1 + 0.4 * Math.max(0, 1 - Math.abs(u) / 2));
    }
  }
  b.strokes = b.strokes.filter((s) => time - s.t0 <= C.strokeDur);
  let drag = 0;
  for (const seat of b.seats) {
    if (!seat.rudder) continue;
    const depth = Math.abs(seat.rudder);
    torque += Math.sign(seat.rudder) * C.rudderTurn * depth * Math.max(0, u) * craft.turn;
    drag += C.rudderDrag * depth;
  }
  if (b.boost > 0) {
    thrust += C.boostForce;
    b.boost = Math.max(0, b.boost - dt);
  }
  if (b.wobble > 0) {
    torque += Math.sin(time * 19) * 2.2 * (b.wobble > 0.3 ? 1 : b.wobble / 0.3);
    b.wobble = Math.max(0, b.wobble - dt);
  }
  b.rhythm = Math.max(0, b.rhythm - C.rhythmDecay * dt);
  if (!b.air) {
    u += (thrust - (C.drag1 + drag) * u * craft.drag - C.drag2 * u * Math.abs(u) * craft.drag) * dt;
    v *= Math.exp(-dt / C.keel);
    b.r += (torque - C.yawDamp * b.r) * dt;
  } else b.r *= Math.exp(-dt * 1.5);
  b.h = angle(b.h + b.r * dt);
  const nfx = Math.cos(b.h),
    nfz = Math.sin(b.h);
  b.rx = u * nfx - v * nfz;
  b.rz = u * nfz + v * nfx;
  let loc = locate(c, b.x, b.z, b.i);
  const water = b.air ? { vx: b.vx - b.rx, vz: b.vz - b.rz } : flowAt(c, loc, b.x, b.z, time);
  b.vx = water.vx + b.rx;
  b.vz = water.vz + b.rz;
  const s0 = b.s;
  b.x += b.vx * dt;
  b.z += b.vz * dt;
  loc = locate(c, b.x, b.z, loc.i);
  b.i = loc.i;
  b.s = loc.s;
  b.off = loc.off;
  // Drops: off the edge, a short flight, then judge the landing by the heading.
  const surface = waterY(c, b.s);
  if (!b.air) {
    for (const [ds] of c.drops)
      if (s0 < ds && b.s >= ds) {
        b.air = true;
        b.vy = 1.1;
      }
    if (!b.air) b.y = surface;
  }
  if (b.air) {
    b.vy -= C.gravity * dt;
    b.y += b.vy * dt;
    if (b.y <= surface) {
      b.y = surface;
      b.air = false;
      const tilt = Math.abs(angle(b.h - loc.h));
      const clean = tilt < (craft.stable ? 0.5 : 0.42);
      if (clean) b.boost = C.dropBoost;
      else {
        b.rx *= 0.45;
        b.rz *= 0.45;
        b.wobble = 0.9;
      }
      b.vy = 0;
      hooks?.event?.(clean ? "drop" : "splash", b, b.x, b.y, b.z, 0, clean ? 1 : 0.6, clean ? "CLEAN DROP!" : "SPLASH!");
    }
  }
  // Banks: push back inside and lose some speed.
  const limit = loc.w / 2 - C.halfBeam;
  if (Math.abs(b.off) > limit) {
    const sgn = Math.sign(b.off),
      nx = -loc.fz * sgn,
      nz = loc.fx * sgn,
      over = Math.abs(b.off) - limit;
    b.x -= nx * over;
    b.z -= nz * over;
    b.off = sgn * limit;
    const into = b.vx * nx + b.vz * nz;
    if (into > 0) {
      b.rx -= nx * into * 1.25;
      b.rz -= nz * into * 1.25;
      b.rx *= 0.78;
      b.rz *= 0.78;
      if (into > 0.5 && time - b.bumpAt > 0.4) {
        // A knock off the bank swings the bow away from it (once per bump, not while pressing).
        b.r += -sgn * 0.5 * Math.min(1, into / 2);
        b.bumpAt = time;
        hooks?.event?.("bump", b, b.x + nx * 0.6, b.y, b.z + nz * 0.6, sgn, Math.min(1, into / 3));
      }
    }
  }
  for (const r of c.rockAt) {
    const dx = b.x - r.x,
      dz = b.z - r.z,
      d = Math.hypot(dx, dz),
      min = r.r + C.halfBeam;
    if (d >= min || b.air) continue;
    const nx = dx / (d || 1),
      nz = dz / (d || 1);
    b.x = r.x + nx * min;
    b.z = r.z + nz * min;
    const into = -(b.vx * nx + b.vz * nz);
    if (into > 0) {
      b.rx += nx * into * 1.3;
      b.rz += nz * into * 1.3;
      b.rx *= 0.62;
      b.rz *= 0.62;
      if (into > 0.4 && time - b.bumpAt > 0.35) {
        b.r += (nx * Math.sin(b.h) - nz * Math.cos(b.h) > 0 ? 1 : -1) * 0.6 * Math.min(1, into / 2);
        b.bumpAt = time;
        hooks?.event?.("rock", b, r.x + nx * r.r, b.y, r.z + nz * r.r, 0, Math.min(1, into / 3));
      }
    }
  }
  return { s0 };
}
/** Separate overlapping boats and trade some of their closing speed. */
export function collideBoats(boats: Boat[], time: number, hooks?: Hooks) {
  const R2 = C.boatRadius * 2;
  for (let i = 0; i < boats.length; i++)
    for (let j = i + 1; j < boats.length; j++) {
      const a = boats[i],
        b = boats[j];
      if (a.air || b.air || a.finish >= 0 || b.finish >= 0) continue;
      const dx = b.x - a.x,
        dz = b.z - a.z,
        d = Math.hypot(dx, dz);
      if (d >= R2 || Math.abs(a.y - b.y) > 0.8) continue;
      const nx = d ? dx / d : 1,
        nz = d ? dz / d : 0,
        push = (R2 - d) / 2;
      a.x -= nx * push;
      a.z -= nz * push;
      b.x += nx * push;
      b.z += nz * push;
      const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
      if (closing > 0) {
        const k = closing * 0.6;
        a.rx -= nx * k;
        a.rz -= nz * k;
        b.rx += nx * k;
        b.rz += nz * k;
        if (closing > 0.6 && time - a.bumpAt > 0.4) {
          a.bumpAt = b.bumpAt = time;
          hooks?.event?.("bump", a, (a.x + b.x) / 2, a.y, (a.z + b.z) / 2, 0, Math.min(1, closing / 3));
        }
      }
    }
}
/** Gate crossings between s0 and the boat's new s. Returns gates passed/missed this step. */
export function checkGates(c: Course, b: Boat, s0: number, hooks?: Hooks) {
  if (c.loop) {
    // Lab buoys: count passes, no penalty; laps when s wraps.
    if (s0 > c.length * 0.8 && b.s < c.length * 0.2) b.laps++;
    for (const g of c.gateAt) {
      const crossed = s0 < g.s && b.s >= g.s && b.s - s0 < 5;
      if (crossed && Math.abs(b.off - g.off) <= g.w / 2) {
        b.gates++;
        hooks?.event?.("gate", b, g.x, b.y, g.z, 0, 1, "BUOY!");
      }
    }
    return;
  }
  while (b.gate < c.gateAt.length && b.s >= c.gateAt[b.gate].s) {
    const g = c.gateAt[b.gate];
    // Where the boat crossed the gate line (between this step's two positions).
    const ok = Math.abs(b.off - g.off) <= g.w / 2;
    if (ok) {
      b.gates++;
      hooks?.event?.("gate", b, g.x, b.y, g.z, 0, 1, "GATE " + (b.gate + 1) + "!");
    } else {
      b.missed++;
      b.penalty += C.gatePenalty;
      hooks?.event?.("miss", b, g.x, b.y, g.z, 0, 0, "+" + C.gatePenalty + " s");
    }
    b.gate++;
  }
}

// ——— Bots (and the autopilot for a phone that dropped out) ———
export type BotMind = { next: number; level: number; err: number; errAt: number };
/**
 * One decision: aim at the racing line a little ahead, stroke on the side that turns toward
 * it (or alternate when on course), use the rudder for sharp corrections. Returns the stroke
 * to make now (if any) and the rudder to hold.
 */
export function botDecide(c: Course, b: Boat, m: BotMind, time: number, rnd: () => number) {
  const lv = clamp(m.level, 0, 2);
  if (time >= m.errAt) {
    m.err = (rnd() * 2 - 1) * BOT.error[lv];
    m.errAt = time + 2 + rnd() * 2;
  }
  const speed = Math.hypot(b.vx, b.vz);
  const look = clamp(4 + speed * BOT.look[lv], 5, 13);
  let s = b.s + look;
  if (!c.loop) s = Math.min(s, c.length);
  // Steadier near a gate: the error shrinks as the next gate comes up.
  const gate = c.gateAt.find((g) => g.s > b.s - 1);
  const near = gate ? clamp((gate.s - b.s - 6) / 24, 0.15, 1) : 1;
  const off = at(c, c.line, s) + m.err * near;
  const p = pointAt(c, s, off);
  const want = Math.atan2(p.z - b.z, p.x - b.x);
  const e = angle(want - b.h) - 0.32 * b.r;
  let rudder = 0;
  if (Math.abs(e) > 0.45 && speed > 1.6) rudder = Math.sign(e) * clamp((Math.abs(e) - 0.3) * 2, 0.3, 1);
  if (time < m.next || b.air) return { stroke: null, rudder };
  const cadence = BOT.cadence[lv] * (0.94 + rnd() * 0.12);
  m.next = time + cadence;
  const power = clamp(BOT.power[lv] + (rnd() - 0.5) * 0.12, 0.3, 1);
  if (Math.abs(e) > 0.9) return { stroke: { side: e > 0 ? 1 : -1, power: 0.8, back: true }, rudder: 0 };
  let side: number;
  if (e > 0.06) side = -1;
  else if (e < -0.06) side = 1;
  else side = b.lastSide ? -b.lastSide : 1;
  return { stroke: { side, power: power * (Math.abs(e) > 0.25 ? 1 : 1), back: false }, rudder: Math.abs(e) > 0.6 ? rudder : 0 };
}

// ——— The phone: reading strokes ———
export const READER = {
  /** Tilt (deg) inside which the shaft counts as level: no side, no stroke, no rudder. */
  dead: 6,
  /** Tilt needed to start a stroke (deg). */
  dip: 10,
  /** Sweep rate (°/s) that starts a stroke, and below which it ends (after endHold s). */
  start: 70,
  end: 34,
  endHold: 0.06,
  /** Smallest swept angle (°) and shortest time (s) that count as a stroke; longest stroke (s). */
  minSweep: 10,
  minDur: 0.07,
  maxDur: 1.3,
  cooldown: 0.12,
  /** Rudder: dipped at least this far (°) and this still (°/s) for rudderHold s. */
  rudderTilt: 13,
  rudderStill: 26,
  rudderHold: 0.28,
  /** Time-based smoothing (s) of the tilt and the sweep rate. */
  tiltTau: 0.035,
  rateTau: 0.012,
  /** A default strong stroke (peak °/s, swept °) until the player calibrates. */
  peakRef: 240,
  sweepRef: 60,
};
const RD = READER;
/** A stroke as read from the sensors, before deciding which side is left. */
export type RawStroke = { dip: number; rot: number; peak: number; sweep: number; dur: number };
export type ReadStroke = { side: number; back: boolean; power: number; dur: number };
export type Calibration = { zero: number; leftSign: number; yawSign: number; peakRef: number; sweepRef: number };
/**
 * The paddle-shaft reader. The phone is held sideways in both hands like a shaft. From the
 * orientation it reads which end is dipped (the shaft's tilt against gravity); from the
 * gyroscope it reads how fast the shaft sweeps around the vertical. A stroke is a dipped sweep:
 * its side is the dipped end, back-paddle when it sweeps the other way, and its power comes from
 * the sweep's peak rate and its swept angle. A dipped, still shaft is the rudder.
 * Nothing here adds up acceleration: the phone's position is never estimated.
 */
export class StrokeReader {
  cal: Calibration = { zero: 0, leftSign: 1, yawSign: 1, peakRef: RD.peakRef, sweepRef: RD.sweepRef };
  /** World-up in the phone's frame (from beta/gamma). */
  up: [number, number, number] = [0, 0, 1];
  oriented = false;
  /** Raw tilt (°) of the phone's long axis, + when its +y end is down, before calibration. */
  raw = 0;
  /** Filtered tilt after the level offset (°, raw sense). */
  tilt = 0;
  /** Filtered sweep rate around the vertical (°/s, raw sense). */
  rate = 0;
  at = -1;
  active: { dip: number; rot: number; peak: number; sweep: number; t0: number; quiet: number } | null = null;
  coolUntil = -1;
  still = 0;
  rudder = 0;
  /** Side of the dip after calibration: -1 left, +1 right, 0 level. */
  side = 0;
  orientation(beta: number, gamma: number) {
    const r = Math.PI / 180,
      cB = Math.cos(beta * r),
      sB = Math.sin(beta * r),
      cG = Math.cos(gamma * r),
      sG = Math.sin(gamma * r);
    this.up = [-cB * sG, sB, cB * cG];
    this.raw = (Math.asin(clamp(-this.up[1], -1, 1)) * 180) / Math.PI;
    this.oriented = true;
  }
  /** Hold level: the shaft's current tilt becomes zero. False if it isn't held sideways. */
  level() {
    if (!this.oriented || Math.abs(this.raw) > 35) return false;
    this.cal.zero = this.raw;
    this.tilt = 0;
    return true;
  }
  /** Turn sides from the screen's rotation before calibration (+y end points left at 90°). */
  guessSides(screenAngle: number) {
    this.cal.leftSign = ((screenAngle % 360) + 360) % 360 === 270 ? -1 : 1;
  }
  /**
   * One gyroscope sample (W3C rotationRate: alpha about z, beta about x, gamma about y, °/s) at
   * time t (ms). Returns a finished raw stroke, if this sample ended one.
   */
  sample(ra: number, rb: number, rg: number, t: number): RawStroke | null {
    const dt = this.at < 0 ? 0 : clamp((t - this.at) / 1000, 0, 0.05);
    this.at = t;
    const u = this.up;
    const yaw = u[0] * rb + u[1] * rg + u[2] * ra;
    const kt = dt ? 1 - Math.exp(-dt / RD.tiltTau) : 1,
      kr = dt ? 1 - Math.exp(-dt / RD.rateTau) : 1;
    this.tilt += (this.raw - this.cal.zero - this.tilt) * kt;
    this.rate += (yaw - this.rate) * kr;
    const tilt = this.tilt,
      rate = this.rate,
      dip = Math.abs(tilt);
    this.side = dip < RD.dead ? 0 : Math.sign(tilt) === this.cal.leftSign ? -1 : 1;
    let done: RawStroke | null = null;
    const a = this.active;
    if (a) {
      const dur = (t - a.t0) / 1000;
      const along = rate * a.rot;
      if (along > 0) {
        a.sweep += along * dt;
        a.peak = Math.max(a.peak, along);
      }
      a.quiet = along < RD.end ? a.quiet + dt : 0;
      const reversed = along < -RD.end;
      if (a.quiet >= RD.endHold || reversed || dip < RD.dead || dur > RD.maxDur) {
        if (a.sweep >= RD.minSweep && dur >= RD.minDur) done = { dip: a.dip, rot: a.rot, peak: a.peak, sweep: a.sweep, dur };
        this.active = null;
        this.coolUntil = t + RD.cooldown * 1000;
      }
    } else if (t >= this.coolUntil && dip > RD.dip && Math.abs(rate) > RD.start) {
      this.active = { dip: Math.sign(tilt), rot: Math.sign(rate), peak: Math.abs(rate), sweep: Math.abs(rate) * dt, t0: t, quiet: 0 };
      this.rudder = 0;
      this.still = 0;
    }
    // Rudder: dipped and held still.
    if (!this.active && dip > RD.rudderTilt && Math.abs(rate) < RD.rudderStill) {
      this.still += dt;
      if (this.still >= RD.rudderHold) this.rudder = this.side * clamp((dip - 8) / 28, 0.25, 1);
    } else if (this.active || dip < RD.rudderTilt - 4 || Math.abs(rate) > RD.start) {
      this.still = 0;
      this.rudder = 0;
    }
    return done;
  }
  /** Which side, which way and how hard, using this phone's calibration. */
  read(s: RawStroke): ReadStroke {
    const side = s.dip === this.cal.leftSign ? -1 : 1;
    // A left forward stroke sweeps one way around the vertical (yawSign makes it +), a right one the other.
    const forward = s.rot * this.cal.yawSign * (side === -1 ? 1 : -1) > 0;
    const power = clamp(0.5 * (s.peak / this.cal.peakRef) + 0.5 * (s.sweep / this.cal.sweepRef), 0.05, 1);
    return { side, back: !forward, power, dur: s.dur };
  }
  /** Calibration step: a strong forward stroke on the left teaches left and the gyro's turn. */
  learnLeft(s: RawStroke) {
    this.cal.leftSign = s.dip;
    this.cal.yawSign = s.rot;
    this.cal.peakRef = s.peak;
    this.cal.sweepRef = s.sweep;
  }
  /** Then one on the right: it must read as the other side, and sets the strong-stroke size. */
  learnRight(s: RawStroke, left: RawStroke) {
    if (s.dip === this.cal.leftSign) return "That dipped the same end as your left stroke. Dip the RIGHT end.";
    if (s.rot === this.cal.yawSign) return "That swept the same way as your left stroke. Pull the right end back.";
    this.cal.peakRef = clamp(0.9 * ((s.peak + left.peak) / 2), 120, 700);
    this.cal.sweepRef = clamp(0.9 * ((s.sweep + left.sweep) / 2), 25, 140);
    return "";
  }
}
/** Touch pad: a swipe down a side's pad is a stroke (faster = stronger), up is a back-paddle. */
export function swipeStroke(side: number, dy: number, ms: number): ReadStroke | null {
  if (Math.abs(dy) < 0.08 || ms <= 0) return null;
  const speed = Math.abs(dy) / (ms / 1000);
  return { side: side < 0 ? -1 : 1, back: dy < 0, power: clamp(0.25 + speed * 0.32, 0.2, 1), dur: ms / 1000 };
}

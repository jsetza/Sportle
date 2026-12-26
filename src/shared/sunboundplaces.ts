/**
 * SUNBOUND: the places of the later missions, as plain numbers. Every wall, floor and lamp is
 * measured from the middle of its own place (x east, z south, y up from its ground), and both the
 * server (what stops you) and the display (what you see) are made from these same tables.
 */
export type Style = "wall" | "stone" | "black" | "hull" | "rock" | "crate" | "gold" | "wood" | "ivory" | "glass" | "none";
/** A solid block: middle, width, depth, height. `id` names one that can be cleared away. */
export type PBox = { x: number; z: number; w: number; d: number; h: number; y: number; yaw: number; k: Style; id?: string };
/** Somewhere to stand; `y` at its north end, `y2` at its south end. */
export type PFloor = { x: number; z: number; w: number; d: number; y: number; y2: number; k: Style };
export type PPost = { x: number; z: number; r: number; h: number; k: Style };
export type Place = {
  id: string;
  /** Middle, and how far the ground is levelled round it (0 leaves the dunes alone), and over what distance it blends in. */
  x: number; z: number; r: number; fall: number; lift: number;
  /** Height of the place above that ground: decks and shards hang in the air. */
  up: number;
  /** Half the width and depth of the part people walk about in. */
  hw: number; hd: number;
  boxes: PBox[]; floors: PFloor[]; posts: PPost[];
  /** Lamps, and how far each one's light reaches. Named lamp0, lamp1… */
  lamps: [number, number][];
};
type Opt = { y?: number; yaw?: number; k?: Style; id?: string };
const box = (x: number, z: number, w: number, d: number, h: number, o: Opt = {}): PBox => ({ x, z, w, d, h, y: o.y ?? 0, yaw: o.yaw ?? 0, k: o.k ?? "wall", ...(o.id ? { id: o.id } : {}) });
const deck = (x: number, z: number, w: number, d: number, y: number, k: Style = "stone", y2 = y): PFloor => ({ x, z, w, d, y, y2, k });
const post = (x: number, z: number, r: number, h: number, k: Style = "stone"): PPost => ({ x, z, r, h, k });
const place = (id: string, x: number, z: number, r: number, fall: number, o: Partial<Place>): Place => ({ id, x, z, r, fall, lift: 0, up: 0, hw: 40, hd: 40, boxes: [], floors: [], posts: [], lamps: [], ...o });

// ——— Into the Black Storm: ribs of an old ship, and three masts that feed the wind ———
/** Slabs to stand behind. The wind always comes from the north. */
export const RIBS: [number, number, number][] = [
  [0, 74, 8], [-9, 60, 7], [3, 47, 8], [-7, 34, 7], [6, 21, 8], [-8, 9, 8], [8, -3, 8], [-20, 1, 7], [-33, -9, 8], [22, -8, 7], [35, -17, 8], [-4, -17, 7], [2, -32, 8], [-6, -46, 7], [3, -58, 8],
];
export const MASTS: { id: string; x: number; z: number }[] = [{ id: "mast0", x: -33, z: -15 }, { id: "mast1", x: 35, z: -23 }, { id: "mast2", x: 2, z: -38 }];
/** Where the storm has its middle, and how far its calm reaches. */
export const HOLLOW = { x: 0, z: -78, r: 17 };
/** The wind breathes: a calm, a warning, a blow. */
export const GUST = { calm: 7.5, warn: 1.8, blow: 4.2 };
/** How hard it blows, t seconds in: 0 calm, up to 0.4 while it warns, 1 while it blows. */
export function gustAt(t: number) {
  const all = GUST.calm + GUST.warn + GUST.blow,
    p = (((t + 2) % all) + all) % all;
  if (p < GUST.calm) return 0;
  if (p < GUST.calm + GUST.warn) return 0.4 * ((p - GUST.calm) / GUST.warn);
  return 1;
}
/** Seconds of quiet left before the next blow; 0 while it blows. */
export function calmLeft(t: number) {
  const all = GUST.calm + GUST.warn + GUST.blow,
    p = (((t + 2) % all) + all) % all;
  return Math.max(0, GUST.calm + GUST.warn - p);
}
const storm = place("storm", -900, -2900, 104, 110, {
  hw: 52, hd: 100,
  boxes: RIBS.map(([x, z, w]) => box(x, z, w, 1.6, 3.3, { k: "hull" })),
  posts: MASTS.map((m) => post(m.x, m.z, 0.8, 16, "black")),
});

// ——— Beneath the Sleeping City: the cisterns ———
export const VALVES: { id: string; x: number; z: number }[] = [{ id: "valve0", x: -23.6, z: 18 }, { id: "valve1", x: 23.6, z: 0 }, { id: "valve2", x: -23.6, z: -21 }];
/** Channels of standing water: x, z, width, depth. Wading is loud. */
export const CHANNELS: [number, number, number, number][] = [[0, 0, 5, 60], [-13.5, -3, 22, 4]];
/** The top of the stair out: a landing under the kitchens, and the door from it. */
export const LANDING = { x: 20, z: -40.6, w: 6, d: 6, y: 2.4, door: { x: 20, z: -42.6 } };
const cistern = place("cistern", -7100, -700, 62, 70, {
  hw: 30, hd: 41,
  boxes: [
    box(-28, 0, 1.6, 64, 6), box(28, 0, 1.6, 64, 6), box(-15, 32, 26, 1.6, 6), box(15, 32, 26, 1.6, 6), box(-6, -32, 45, 1.6, 6), box(26, -32, 5.6, 1.6, 6),
    // The stair's two sides, a rail, and the wall it ends at.
    box(16.5, -38.2, 1, 11, 6), box(23.3, -34.8, 0.6, 4.4, 6), box(23.2, -40.4, 0.4, 6.8, 3.4), box(20, -44, 8, 0.8, 6),
    // Halls: each has two ways through.
    box(-19, 10, 16, 1.2, 6), box(17, 10, 14, 1.2, 6), box(-10, -12, 14, 1.2, 6), box(16, -12, 16, 1.2, 6),
    box(0, 0, 58, 66, 1, { y: 5.8, k: "stone" }),
    box(-17, 24, 3, 2.4, 1.7, { k: "crate" }), box(12, 22, 2.4, 3.2, 1.7, { k: "crate" }), box(16, 4, 3.2, 2.2, 1.7, { k: "crate" }), box(-16, 3, 2.4, 3, 1.7, { k: "crate" }), box(10, -21, 3, 2.4, 1.7, { k: "crate" }), box(-14, -24, 2.6, 2.6, 1.7, { k: "crate" }),
  ],
  posts: [[-9, 22], [9, 16], [-9, 3], [9, -4], [-9, -20], [9, -26], [20, 20], [20, -20], [-20, -6]].map(([x, z]) => post(x, z, 0.75, 6)),
  lamps: [[-14, 18], [14, 27], [15, -6], [-15, -17]],
  floors: [deck(20, -35.2, 6, 4.8, LANDING.y, "none", 0), deck(LANDING.x, LANDING.z, LANDING.w, LANDING.d, LANDING.y)],
});

// ——— The Iron Caravan: a road, and what waits beside it ———
export const ROAD: [number, number][] = [[0, 128], [-16, 84], [8, 40], [-4, -6], [16, -52], [2, -96], [0, -132]];
const roadLen = ROAD.map((p, i) => (i ? Math.hypot(p[0] - ROAD[i - 1][0], p[1] - ROAD[i - 1][1]) : 0)),
  roadAt = roadLen.map((_, i) => roadLen.slice(0, i + 1).reduce((a, b) => a + b, 0));
export const ROAD_LENGTH = roadAt.at(-1)!;
/** A point on the road, s metres along it, and which way it heads there. */
export function roadPoint(s: number): { x: number; z: number; h: number } {
  s = Math.max(0, Math.min(ROAD_LENGTH, s));
  let i = 1;
  while (i < ROAD.length - 1 && roadAt[i] < s) i++;
  const k = (s - roadAt[i - 1]) / roadLen[i],
    [ax, az] = ROAD[i - 1],
    [bx, bz] = ROAD[i];
  return { x: ax + (bx - ax) * k, z: az + (bz - az) * k, h: Math.atan2(bx - ax, -(bz - az)) };
}
/** Barricades across it, s metres along. */
export const BARS: { id: string; s: number }[] = [{ id: "bar0", s: 74 }, { id: "bar1", s: 122 }, { id: "bar2", s: 158 }];
/** The hauler: how fast, how long, where it sticks. */
export const HAUL = { speed: 2.5, near: 17, stop: 9, half: 5.6, r: 2.2, stuck: 205, hold: 34 };
const barAt = (i: number) => roadPoint(BARS[i].s);
const road = place("road", 2500, -1750, 152, 120, {
  hw: 46, hd: 146,
  boxes: [
    box(-22, 34, 9, 12, 4.4, { k: "rock" }), box(27, 26, 10, 14, 5, { k: "rock" }), box(-24, -12, 10, 13, 4.4, { k: "rock" }), box(17, -14, 8, 12, 4.4, { k: "rock" }), box(-10, -52, 9, 12, 4.6, { k: "rock" }), box(34, -46, 9, 14, 5, { k: "rock" }),
    box(20, 78, 6, 9, 3.4, { k: "rock" }), box(-36, 96, 8, 7, 4, { k: "rock" }), box(-20, -98, 8, 8, 4, { k: "rock" }), box(22, -104, 8, 9, 4, { k: "rock" }),
    ...BARS.map((b, i) => box(barAt(i).x, barAt(i).z, 9, 1.3, 1.7, { yaw: barAt(i).h, k: "wood", id: b.id })),
  ],
  floors: [deck(-22, 34, 8, 11, 4.4, "none"), deck(17, -14, 7, 11, 4.4, "none"), deck(-10, -52, 8, 11, 4.6, "none")],
});

// ——— The Siege of Veyra: Karn Obol's yard ———
export const WINCHES: { id: string; x: number; z: number }[] = [{ id: "winch0", x: -23, z: 20.5 }, { id: "winch1", x: 23, z: 20.5 }];
export const COURT = { x: 0, z: -30, r: 16.5 };
const obol = place("obol", 1500, -1990, 84, 60, {
  hw: 44, hd: 76,
  boxes: [
    box(-24.5, 14, 35, 3, 9, { k: "black" }), box(24.5, 14, 35, 3, 9, { k: "black" }), box(0, 14, 14, 1.2, 8, { k: "wood", id: "obolGate" }),
    box(-42, -20, 3, 66, 9, { k: "black" }), box(42, -20, 3, 66, 9, { k: "black" }), box(0, -53, 84, 3, 12, { k: "black" }),
    // Trenches and broken carts on the way in.
    box(-14, 58, 9, 1.5, 1.6, { k: "stone" }), box(13, 52, 9, 1.5, 1.6, { k: "stone" }), box(-2, 42, 8, 1.5, 1.6, { k: "stone" }), box(-26, 40, 8, 1.5, 1.6, { k: "stone" }), box(25, 38, 8, 1.5, 1.6, { k: "stone" }), box(-12, 29, 7, 1.5, 1.6, { k: "stone" }), box(12, 29, 7, 1.5, 1.6, { k: "stone" }),
    // Inside.
    box(-24, 0, 7, 3, 1.8, { k: "crate" }), box(24, -2, 7, 3, 1.8, { k: "crate" }), box(-33, -24, 3, 8, 2, { k: "crate" }), box(33, -24, 3, 8, 2, { k: "crate" }),
  ],
  floors: [deck(-24.5, 14, 35, 3, 9, "none"), deck(24.5, 14, 35, 3, 9, "none")],
  posts: [post(-19, -46, 1.2, 12, "black"), post(19, -46, 1.2, 12, "black"), post(-28, -38, 1.2, 12, "black"), post(28, -38, 1.2, 12, "black")],
});

// ——— The First Fleet: a warship's back, four hundred metres up ———
export const ENGINES: { id: string; x: number; z: number }[] = [{ id: "eng0", x: -31, z: 26 }, { id: "eng1", x: 31, z: -2 }, { id: "eng2", x: -31, z: -30 }];
export const HELM = { x: 0, z: -70 };
const fleet = place("fleet", 9000, -6000, 0, 1, {
  up: 420, hw: 40, hd: 84,
  boxes: [
    box(0, 44, 9, 10, 7, { k: "hull" }), box(-7, 22, 5, 7, 3, { k: "hull" }), box(8, 16, 5, 7, 3, { k: "hull" }), box(0, 2, 8, 9, 6, { k: "hull" }), box(-8, -16, 5, 6, 3, { k: "hull" }), box(7, -24, 5, 7, 3, { k: "hull" }), box(0, -78, 12, 3, 8, { k: "hull" }),
    ...ENGINES.map((e) => box(e.x + Math.sign(e.x) * 3.6, e.z, 2.4, 6, 5, { k: "hull" })),
  ],
  floors: [
    deck(0, 0, 27, 160, 0, "hull"),
    ...ENGINES.flatMap((e) => [deck(e.x - Math.sign(e.x) * 11.5, e.z, 13, 4.6, 0, "hull"), deck(e.x, e.z, 11, 13, 0, "hull")]),
  ],
});

// ——— The Furnace King: Korvath's oldest foundry ———
/** Great hammers across the only way in: where, and when in the beat each one falls. */
export const HAMMERS: { z: number; at: number }[] = [{ z: 70, at: 0 }, { z: 57, at: 0.5 }, { z: 44, at: 0.25 }, { z: 31, at: 0.75 }];
export const HAMMER = { beat: 3.6, d: 5, fall: 0.35, harm: 46 };
/** How high hammer i hangs (0 down, 1 up), t seconds in, and how long until it lands. */
export function hammerAt(i: number, t: number): { up: number; left: number } {
  const p = (((t / HAMMER.beat + 1 - HAMMERS[i].at) % 1) + 1) % 1,
    left = (1 - p) * HAMMER.beat;
  // Lands at the start of its beat, rests, climbs, hangs, falls.
  const up = p < 0.16 ? 0 : p < 0.72 ? (p - 0.16) / 0.56 : left < HAMMER.fall ? left / HAMMER.fall : 1;
  return { up, left };
}
export const BELLOWS: { id: string; x: number; z: number }[] = [{ id: "bel0", x: -20, z: 9 }, { id: "bel1", x: 20, z: 3 }, { id: "bel2", x: -20, z: -17 }, { id: "bel3", x: 19, z: -21 }];
export const PIT = { x: 0, z: -58, r: 18 };
/** Quench pipes round the pit: cut one while he stands beside it. */
export const PIPES: { id: string; x: number; z: number }[] = [{ id: "pipe0", x: -13.5, z: -53 }, { id: "pipe1", x: 13.5, z: -55 }, { id: "pipe2", x: -7, z: -72 }, { id: "pipe3", x: 9, z: -71 }];
const foundry = place("foundry", -9000, 7000, 96, 130, {
  hw: 32, hd: 88,
  boxes: [
    box(-6.2, 51, 2.4, 60, 8, { k: "black" }), box(6.2, 51, 2.4, 60, 8, { k: "black" }), box(-16.5, 20.5, 19, 2, 9, { k: "black" }), box(16.5, 20.5, 19, 2, 9, { k: "black" }),
    box(-26, -28, 2, 98, 10, { k: "black" }), box(26, -28, 2, 98, 10, { k: "black" }), box(0, -80, 54, 2, 12, { k: "black" }),
    box(-15.5, -33, 21, 2, 9, { k: "black" }), box(15.5, -33, 21, 2, 9, { k: "black" }), box(0, -33, 10, 1.2, 8, { k: "hull", id: "kdoor" }),
    box(-8, 5, 4, 5, 3, { k: "hull" }), box(9, -8, 5, 4, 3, { k: "hull" }), box(-6, -20, 5, 4, 3, { k: "hull" }), box(7, 13, 4, 4, 2, { k: "hull" }),
  ],
  posts: PIPES.map((p) => post(p.x, p.z, 0.6, 9, "hull")),
  lamps: [],
});

// ——— A Kingdom Beneath Water: terraces the sea comes and goes over ———
export const TIDE = { period: 26, low: -0.5, high: 2.75 };
/** Height of the sea over the lowest streets, t seconds in. It starts on its way out. */
export const seaAt = (t: number) => TIDE.low + (TIDE.high - TIDE.low) * (0.5 + 0.5 * Math.cos(((t + 6) / TIDE.period) * Math.PI * 2));
/** Seconds until the water reaches a height again; 0 while it is over it. */
export function dryFor(t: number, y: number) {
  for (let s = 0; s < TIDE.period; s += 0.25) if (seaAt(t + s) > y) return s;
  return TIDE.period;
}
/** Dry places: middle, size, and the ramp's side (1 south, -1 north). */
export const TERRACES: [number, number, number, number][] = [[0, 78, 15, 11], [-17, 52, 12, 10], [15, 26, 13, 10], [-15, 0, 12, 10], [14, -26, 12, 10]];
export const BELLS: { id: string; x: number; z: number }[] = [{ id: "bell0", x: 14, z: 47 }, { id: "bell1", x: -16, z: 24 }, { id: "bell2", x: 15, z: 1 }];
export const SANCTUM = { x: 0, z: -60, r: 15 };
const T3 = 3;
const drowned = place("drowned", 9000, 7000, 1500, 900, {
  lift: -30, hw: 34, hd: 88,
  floors: [
    ...TERRACES.flatMap(([x, z, w, d]) => [deck(x, z, w, d, T3), deck(x, z + d / 2 + 4, 4.4, 8, T3, "stone", 0), deck(x, z - d / 2 - 4, 4.4, 8, 0, "stone", T3)]),
    deck(SANCTUM.x, SANCTUM.z, 34, 32, T3), deck(SANCTUM.x, SANCTUM.z + 20, 7, 8, T3, "stone", 0),
  ],
  boxes: [
    ...TERRACES.map(([x, z, w, d]) => box(x, z, w - 0.1, d - 0.1, T3 - 0.15, { y: 0, k: "stone" })), box(SANCTUM.x, SANCTUM.z, 33.9, 31.9, T3 - 0.15, { k: "stone" }),
    // Drowned houses: walls between the streets.
    box(-28, 40, 8, 26, 5), box(29, 58, 8, 22, 5), box(28, 12, 7, 20, 5), box(-30, -8, 7, 28, 5), box(-2, 38, 6, 5, 3.6), box(0, 12, 6, 5, 3.6), box(-2, -14, 6, 5, 3.6), box(29, -30, 7, 26, 5), box(-20, -30, 8, 9, 4.4),
    box(0, -77, 34, 1.6, 8),
  ],
  posts: [[-14, -48], [14, -48], [-14, -72], [14, -72]].map(([x, z]) => post(x, z, 0.9, 10, "ivory")),
});

// ——— The Garden of Forgotten Names: a path through mist, and five stones ———
export const WALK: [number, number][] = [[0, 82], [-10, 66], [6, 50], [-7, 34], [9, 18], [2, 2], [0, -8]];
const walkLen = WALK.map((p, i) => (i ? Math.hypot(p[0] - WALK[i - 1][0], p[1] - WALK[i - 1][1]) : 0));
export const WALK_LENGTH = walkLen.reduce((a, b) => a + b, 0);
export function walkPoint(s: number): [number, number] {
  let i = 1;
  while (i < WALK.length - 1 && s > walkLen[i]) s -= walkLen[i++];
  const k = Math.max(0, Math.min(1, s / walkLen[i]));
  return [WALK[i - 1][0] + (WALK[i][0] - WALK[i - 1][0]) * k, WALK[i - 1][1] + (WALK[i][1] - WALK[i - 1][1]) * k];
}
/** The stones, whose they are, the line each wants cut, and their place in the order they were lost. */
export const NAMES: { id: string; x: number; z: number; line: number; order: number; who: string }[] = [
  { id: "name0", x: -12, z: -22, line: 0, order: 2, who: "Sena, the cook, who hid the children" },
  { id: "name1", x: -11, z: -40, line: Math.PI / 2, order: 0, who: "Aru, the doorkeeper, first to hear the key turn" },
  { id: "name2", x: 0, z: -46, line: Math.PI / 4, order: 4, who: "Master Teo, last, with nobody left to stand behind" },
  { id: "name3", x: 12, z: -39, line: 0, order: 3, who: "The three children, found together" },
  { id: "name4", x: 12, z: -21, line: Math.PI / 2, order: 1, who: "Joren, the smith, who went for the hinges" },
];
export const RING = { x: 0, z: -30, r: 15 };
const TREES: [number, number, number][] = [];
for (let i = 0; i < 90; i++) {
  // Trees everywhere but on the path and in the ring.
  const a = i * 2.39996,
    q = 12 + Math.sqrt(i / 90) * 82,
    x = Math.round(Math.cos(a) * q * 0.8 * 10) / 10,
    z = Math.round((22 + Math.sin(a) * q) * 10) / 10;
  let near = Math.hypot(x - RING.x, z - RING.z) - 14;
  for (let s = 0; s <= WALK_LENGTH; s += 3) {
    const [wx, wz] = walkPoint(s);
    near = Math.min(near, Math.hypot(x - wx, z - wz));
  }
  if (near > 5) TREES.push([x, z, 0.45 + (i % 5) * 0.08]);
}
const garden = place("garden", -9500, -7500, 92, 220, {
  hw: 60, hd: 92,
  posts: [...TREES.map(([x, z, r]) => post(x, z, r, 17, "wood")), ...NAMES.map((n) => post(n.x, n.z, 0.8, 2.6))],
});

// ——— A Thousand Blades: the ring under Aurelion ———
export const PITS = { x: 0, z: 0, r: 17 };
const arena = place("arena", 4500, 10500, 46, 90, {
  hw: 22, hd: 22,
  boxes: Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    return box(Math.sin(a) * 21.4, Math.cos(a) * 21.4, 8.8, 1.8, 3.2, { yaw: -a, k: "ivory" });
  }),
});

// ——— The Broken Moon: pieces of a road, a long way over the dust ———
/** Shards to stand on: x, z, width, depth, height. */
export const SHARDS: [number, number, number, number, number][] = [
  [0, 92, 15, 13, 0], [-7, 74, 10, 10, 0.6], [6, 58, 10, 10, 1.4], [-5, 42, 10, 10, 0.8], [3, 26, 11, 10, 0.2], [0, 0, 34, 28, 0],
  [-28, 4, 9, 9, 0.8], [-44, 0, 13, 13, 1.4], [28, -4, 9, 9, 0.9], [44, 0, 13, 13, 1.5], [0, -24, 9, 9, 0.7], [0, -40, 14, 13, 1.4],
];
/** Which shard can be reached from which with one long jump. */
export const LEAPS: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [5, 8], [8, 9], [5, 10], [10, 11]];
export const RELAYS: { id: string; x: number; z: number; on: number }[] = [{ id: "rel0", x: -46, z: 0, on: 7 }, { id: "rel1", x: 46, z: 0, on: 9 }, { id: "rel2", x: 0, z: -42, on: 11 }];
/** The moon barely holds you: how it pulls, how a leap leaves the ground and how fast it goes. */
export const MOON = { gravity: 3.6, jump: 3.7, leap: 5.6 };
const moon = place("moon", -4000, 10500, 190, 260, {
  up: 26, hw: 54, hd: 100,
  floors: SHARDS.map(([x, z, w, d, y]) => deck(x, z, w, d, y, "black")),
  boxes: [box(-9, 3, 5, 1.5, 1.7, { k: "stone" }), box(9, 3, 5, 1.5, 1.7, { k: "stone" }), box(0, -9, 6, 1.5, 1.7, { k: "stone" })],
  posts: [post(0, 0, 1.3, 15, "ivory")],
});

// ——— The Golden Descent: the foot of the palace steps, where the run ends ———
export const STEPS = { x: 0, z: -34 };
const steps = place("steps", 7760, -8530, 62, 110, {
  hw: 34, hd: 48,
  boxes: [
    box(-24, -20, 12, 30, 7, { k: "ivory" }), box(24, -20, 12, 30, 7, { k: "ivory" }), box(0, -46, 60, 3, 16, { k: "ivory" }),
    box(-10, 8, 6, 1.6, 1.6, { k: "ivory" }), box(11, 2, 6, 1.6, 1.6, { k: "ivory" }), box(-4, -8, 6, 1.6, 1.6, { k: "ivory" }),
  ],
  posts: [post(-14, 18, 1.1, 14, "gold"), post(14, 18, 1.1, 14, "gold"), post(-12, -36, 1.1, 14, "gold"), post(12, -36, 1.1, 14, "gold")],
});

// ——— The Last Sovereign: the hall whose doors were locked ———
/** Three doors, one behind the other, each with the line it was sealed along. */
export const DOORS: { id: string; z: number; line: number }[] = [{ id: "door0", z: 52, line: 0 }, { id: "door1", z: 26, line: Math.PI / 2 }, { id: "door2", z: 0, line: Math.PI / 4 }];
export const DAIS = { x: 0, z: -38, r: 18 };
const hall = place("hall", 10500, 400, 96, 220, {
  hw: 26, hd: 84,
  boxes: [
    box(-16, 26, 2, 104, 14, { k: "ivory" }), box(16, 26, 2, 104, 14, { k: "ivory" }), box(-22, -40, 2, 38, 18, { k: "ivory" }), box(22, -40, 2, 38, 18, { k: "ivory" }), box(-19, -22, 6, 2, 18, { k: "ivory" }), box(19, -22, 6, 2, 18, { k: "ivory" }), box(0, -60, 46, 2, 22, { k: "ivory" }),
    ...DOORS.flatMap((d) => [box(-10, d.z, 11, 1.8, 14, { k: "ivory" }), box(10, d.z, 11, 1.8, 14, { k: "ivory" }), box(0, d.z, 9, 0.9, 7.5, { k: "gold", id: d.id })]),
  ],
  posts: [[-10, 64], [10, 64], [-10, 39], [10, 39], [-10, 13], [10, 13], [-17, -30], [17, -30], [-17, -48], [17, -48]].map(([x, z]) => post(x, z, 1, 14, "gold")),
});

export const PLACES: Place[] = [storm, cistern, road, obol, fleet, foundry, drowned, garden, arena, moon, steps, hall];
/** Which mission happens where. */
export const AT: Record<string, string> = {
  tempest: "storm", sleeping: "cistern", caravan: "road", siege: "obol", fleet: "fleet", furnace: "foundry", tide: "drowned", garden: "garden", blades: "arena", moon: "moon", descent: "steps", sovereign: "hall",
};
export const placeOf = (mission: string) => PLACES.find((p) => p.id === AT[mission]);
/** Missions that are not on Veyra: none of its landmarks can be seen from them. */
export const AWAY: ReadonlySet<string> = new Set(["fleet", "furnace", "tide", "garden", "blades", "moon", "descent", "sovereign"]);
/** Lamps to put out, by mission: a guard near one sees you as if by day. */
export const lampsOf = (mission: string): [number, number][] => {
  const p = placeOf(mission);
  return p ? p.lamps : [];
};
/** The Golden Descent's course: from the landing field down to the palace steps. */
export const DIVE = { x: 5000, z: -9500, dx: 2760, dz: 930, gates: 15, time: 92 };

/** SUNBOUND: what a table of a place is made of. Used by sunboundplaces.ts and sunboundorris.ts. */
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
  /** Its height in the world outright, for a place that has ground of its own. */
  gy?: number;
  /** Where people may go, when that isn't the whole of it (west, east, north, south), and the part that is mapped for finding a way. */
  walk?: readonly [number, number, number, number]; nav?: { hw: number; hd: number; /** Floors up to this high over the ground count as the way: stairs and what they lead to. */ top?: number };
  /** Half the width and depth of the part people walk about in. */
  hw: number; hd: number;
  boxes: PBox[]; floors: PFloor[]; posts: PPost[];
  /** Lamps, and how far each one's light reaches. Named lamp0, lamp1… */
  lamps: [number, number][];
};
type Opt = { y?: number; yaw?: number; k?: Style; id?: string };
export const box = (x: number, z: number, w: number, d: number, h: number, o: Opt = {}): PBox => ({ x, z, w, d, h, y: o.y ?? 0, yaw: o.yaw ?? 0, k: o.k ?? "wall", ...(o.id ? { id: o.id } : {}) });
export const deck = (x: number, z: number, w: number, d: number, y: number, k: Style = "stone", y2 = y): PFloor => ({ x, z, w, d, y, y2, k });
export const post = (x: number, z: number, r: number, h: number, k: Style = "stone"): PPost => ({ x, z, r, h, k });
export const place = (id: string, x: number, z: number, r: number, fall: number, o: Partial<Place>): Place => ({ id, x, z, r, fall, lift: 0, up: 0, hw: 40, hd: 40, boxes: [], floors: [], posts: [], lamps: [], ...o });

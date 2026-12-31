/**
 * SUNBOUND, Reenacted: two thousand people on one battlefield. A thousand came in the forty
 * transports and a thousand were waiting for them: on each side forty companies of twenty-five,
 * five teams of five in each. Every one has a number of their own and keeps it.
 *
 * This is the roll: who there is, where each company was sent, what has become of everybody, and
 * where in its company a person stands. The battle itself is worked out by the server
 * (sunboundbattle.ts); what goes to the displays is where the eighty companies are and what has
 * become of each person, never two thousand bodies. Pure functions, used by both ends.
 */
import { clamp, lerp, smooth } from "./sunbound.ts";
import { CAPSULES, seeded } from "./sunboundfleet.ts";
import { CROWN, HIGH, PORT, landAt } from "./sunboundshore.ts";

export const ARMY = { sides: 2, companies: 40, teams: 5, seats: 5, company: 25, side: 1000, all: 2000 } as const;
/** 0 the Free Companies, 1 the Crown of Iron. */
export type SideNo = 0 | 1;
/** What has become of somebody. Everybody is exactly one of these. */
export const FATES = ["fit", "wounded", "captured", "withdrawn", "lost"] as const;
export type Fate = (typeof FATES)[number];
export const FIT = 0, WOUNDED = 1, CAPTURED = 2, WITHDRAWN = 3, LOST = 4;
/** A person's number, from side (0, 1), company (1–40), team (0–4) and seat (0–4). */
export const idOf = (side: number, company: number, team: number, seat: number) => side * 1000 + (company - 1) * 25 + team * 5 + seat;
export type Who = { side: SideNo; company: number; team: number; seat: number };
export const whoIs = (id: number): Who => ({ side: (id >= 1000 ? 1 : 0) as SideNo, company: Math.floor((id % 1000) / 25) + 1, team: Math.floor((id % 25) / 5), seat: id % 5 });
/** "F-07-1-1" and "C-33-1-1": the Free Companies and the Crown, for reports and tests. */
export const nameOf = (id: number) => { const w = whoIs(id); return `${w.side ? "C" : "F"}-${String(w.company).padStart(2, "0")}-${w.team + 1}-${w.seat + 1}`; };
/** People somebody knows. They are in the roll like anybody else, and the battle does not take them. */
export const KNOWN = { tavi: idOf(0, 7, 0, 0), bird: idOf(0, 7, 1, 2), three: idOf(0, 3, 0, 0), valech: idOf(1, 33, 0, 0) } as const;

// ——— where everybody was sent ———
export type Front = {
  id: string; name: string;
  /** The way over the ground, from where the Free Companies start to where the Crown does. */
  path: readonly (readonly [number, number])[];
  /** Half the width it is fought over, and how many companies go side by side. */
  hw: number; lanes: number;
  /** Where along the way the lines first meet (0..1). */
  meet: number;
  free: readonly number[]; crown: readonly number[];
};
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
/** All five are one battle. The last two are the city, and the stairs up to the battery: nobody starts there. */
export const FRONTS: readonly Front[] = [
  { id: "west", name: "West tidal flats", path: [[-480, 176], [-478, 110], [-470, 40], [-450, -40], [-420, -110]], hw: 300, lanes: 8, meet: 0.34, free: range(20, 27), crown: range(21, 26) },
  { id: "yard", name: "Fleet yard", path: [[-120, 172], [-112, 112], [-84, 74], [-68, 40], [-68, 2], [-66, -30]], hw: 24, lanes: 3, meet: 0.42, free: [12, ...range(14, 19)], crown: range(13, 20) },
  { id: "customs", name: "Customs beach", path: [[0, 158], [0, 118], [0, 88], [0, 66], [0, 40], [0, -20], [0, -64]], hw: 60, lanes: 6, meet: 0.35, free: [1, 2, 3, 4, 5, 6, 8, 9, 10, 7, 11, 13], crown: range(1, 12) },
  { id: "cliff", name: "East cliff battery", path: [[326, 118], [318, 74], [306, 30], [280, -20], [190, -30], [92, -18]], hw: 34, lanes: 3, meet: 0.26, free: range(34, 40), crown: range(27, 32) },
  { id: "rail", name: "Rail and high road", path: [[-262, HIGH.z], [0, HIGH.z], [262, HIGH.z]], hw: 3.4, lanes: 1, meet: 0.4, free: range(28, 33), crown: range(33, 40) },
  { id: "city", name: "High Orris", path: [[0, CROWN.z + 90], [0, CROWN.z + 30], [0, CROWN.z - 40]], hw: 22, lanes: 2, meet: 0.5, free: [], crown: [] },
  { id: "steps", name: "Battery steps", path: [[0, 46], [26, 34], [PORT.stairs.x, PORT.stairs.z0], [PORT.stairs.x, PORT.stairs.z1 - 2], [60, -23]], hw: 3.2, lanes: 1, meet: 0.6, free: [], crown: [] },
];
export const FRONT = { west: 0, yard: 1, customs: 2, cliff: 3, rail: 4, city: 5, steps: 6 } as const;
/** How long each way is, and the point and heading `s` metres along it. */
const LEN = FRONTS.map((f) => f.path.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - f.path[i][0], p[1] - f.path[i][1]), 0));
export const lengthOf = (front: number) => LEN[front];
export function along(front: number, s: number): { x: number; z: number; h: number } {
  const p = FRONTS[front].path;
  let left = clamp(s, 0, LEN[front]);
  for (let i = 1; i < p.length; i++) {
    const dx = p[i][0] - p[i - 1][0], dz = p[i][1] - p[i - 1][1], d = Math.hypot(dx, dz);
    if (left <= d || i === p.length - 1) return { x: p[i - 1][0] + (dx * left) / d, z: p[i - 1][1] + (dz * left) / d, h: Math.atan2(dx, -dz) };
    left -= d;
  }
  return { x: 0, z: 0, h: 0 };
}
/** Company number `c` (1–40) of a side: which front it was sent to. */
const SENT: readonly (readonly number[])[] = [0, 1].map((side) => {
  const out: number[] = [];
  FRONTS.forEach((f, i) => { for (const c of side ? f.crown : f.free) out[c] = i; });
  return out;
});
export const sentTo = (side: number, c: number) => SENT[side][c];
/** What each front was given, people on each side: 200 and 150, 175 and 200, 300 and 300, 175 and 150, 150 and 200. */
export const DEPLOYED = FRONTS.map((f) => [f.free.length * 25, f.crown.length * 25] as const);

// ——— a company ———
/** advance, fight, pinned, falling back, regrouping, holding, laid down their shields, not on this field. */
export const MOVES = ["advance", "fight", "pinned", "back", "regroup", "hold", "yield", "away"] as const;
export const ADVANCE = 0, FIGHT = 1, PINNED = 2, BACK = 3, REGROUP = 4, HOLD = 5, YIELD = 6, AWAY = 7;
/** Where a company is: the middle of its front rank (shore coordinates), its heading, front and what it is doing. */
export type Block = { x: number; z: number; h: number; front: number; st: number };
/** Metres across a company's front rank on each front. */
export const breadth = (front: number) => Math.min(24, (FRONTS[front].hw * 2) / FRONTS[front].lanes);
/** The ground under a company: the shore, the viaduct for whoever is on it, or the city's paving. */
export function footing(front: number, x: number, z: number, city: number) {
  if (z < CROWN.z + 140) return city;
  if (front === FRONT.rail && Math.abs(z - HIGH.z) < HIGH.w / 2 + 1 && Math.abs(x) < HIGH.x1) return HIGH.y;
  if (front === FRONT.steps && Math.abs(x - PORT.stairs.x) < 4.4 && z < PORT.stairs.z0) return lerp(PORT.mid, PORT.plateau, clamp((PORT.stairs.z0 - z) / (PORT.stairs.z0 - PORT.stairs.z1), 0, 1));
  return Math.max(-0.35, landAt(x, z));
}

/**
 * Where a person is standing in their company and which way they face, `t` seconds into the
 * battle. In a fight the ranks push into each other and nobody keeps time with their neighbour;
 * on the move they string out; behind the line they gather. `beat` is how far through their own
 * exchange of blows they are, 0..1, always a different place from the people beside them.
 */
export type Stand = { x: number; z: number; h: number; pace: number; beat: number };
export function standing(id: number, b: Block, t: number, out: Stand = { x: 0, z: 0, h: 0, pace: 0, beat: 0 }): Stand {
  const team = Math.floor((id % 25) / 5), seat = id % 5, wide = breadth(b.front),
    a = seeded(id), c = seeded(id, 1), d = seeded(id, 2), rear = team > 2 ? 1 : 0;
  // Teams: three abreast and two behind, each a loose knot and no two the same shape.
  const loose = b.st === ADVANCE || b.st === BACK ? 1.25 : 1, tight = b.st === PINNED ? 0.72 : 1;
  let u = (rear ? (team - 3.5) * 0.52 : (team - 1) * 0.34) * wide + (seat - 2) * (wide / 15) * tight + (a - 0.5) * 1.3,
    back = (rear ? 4.6 : 0.5) * loose + (seat % 2) * 1.3 * loose + (c - 0.5) * 1.5, turn = (d - 0.5) * 0.5, pace = 0, beat = (t * (0.3 + a * 0.16) + c * 7) % 1;
  if (b.st === FIGHT) {
    // Step in, trade blows, step out. The front rank is mixed up with theirs.
    const push = Math.sin(t * (0.5 + a * 0.5) + id) , shove = Math.sin(t * 0.23 + (id % 25 ? Math.floor(id / 25) : 1) * 1.7);
    if (!rear) back = -0.55 - 0.9 * push * (0.4 + c) + shove * 0.7;
    else back += Math.sin(t * 0.4 + id * 1.3) * 0.8;
    u += Math.cos(t * (0.33 + c * 0.3) + id) * 0.55;
    turn += Math.sin(t * (0.6 + d * 0.5) + id * 2) * 0.7;
  } else if (b.st === ADVANCE || b.st === BACK) {
    back += Math.sin(t * 0.7 + id * 0.9) * 0.9;
    u += Math.sin(t * 0.5 + id * 1.7) * 0.5;
    pace = b.st === BACK ? 1.25 : 1;
    turn *= 0.4;
  } else if (b.st === REGROUP || b.st === YIELD) {
    const r = 1.4 + seat * 0.62 + team * 0.8, ang = id * 2.4;
    u = u * 0.35 + Math.cos(ang) * r;
    back = back * 0.4 + 2 + Math.sin(ang) * r;
    turn = (a - 0.5) * 4;
  } else if (b.st === HOLD) {
    back *= 0.6;
  }
  // Whoever falls back turns round where they are: the places stay as they were, or a whole company would change sides with itself.
  const h = b.st === BACK ? b.h + Math.PI : b.h, f = Math.sin(h), g = -Math.cos(h);
  out.x = b.x + Math.cos(h) * u - f * back;
  out.z = b.z + Math.sin(h) * u - g * back;
  // Nobody crosses to the capital except by its bridge, and in under its gatehouse: they close up for it, and spread out again in the square.
  if (b.front === FRONT.city) {
    const s = smooth(12, 26, out.z - CROWN.z);
    // Those from the outside of the line fall in behind; and the ship's ramp is narrower again.
    if (s) (out.z += s * Math.abs(out.x) * 0.55), (out.x = lerp(out.x, (out.x * lerp(3.7, 2.1, smooth(90, 94, out.z - CROWN.z))) / 23, s));
  }
  out.h = b.h + turn;
  out.pace = pace;
  out.beat = beat;
  return out;
}

// ——— the roll, written small ———
const ABC = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";
const VAL = new Map([...ABC].map((c, i) => [c, i]));
/** Five people, five things that can have become of each: 3,125 ways, two letters a team. */
export function writeRoll(fate: Uint8Array, from = 0, people: number = ARMY.all): string {
  let s = "";
  for (let i = from; i < from + people; i += 5) {
    let v = 0;
    for (let k = 4; k >= 0; k--) v = v * 5 + fate[i + k];
    s += ABC[v >> 6] + ABC[v & 63];
  }
  return s;
}
/** The other way. False when it isn't a roll of that many people: nothing is changed then. */
export function readRoll(s: unknown, into: Uint8Array, from = 0, people: number = ARMY.all): boolean {
  if (typeof s !== "string" || s.length !== (people / 5) * 2) return false;
  const got = new Uint8Array(people);
  for (let i = 0; i < people / 5; i++) {
    const a = VAL.get(s[i * 2]), b = VAL.get(s[i * 2 + 1]);
    if (a === undefined || b === undefined) return false;
    let v = a * 64 + b;
    if (v >= 3125) return false;
    for (let k = 0; k < 5; k++) (got[i * 5 + k] = v % 5), (v = Math.floor(v / 5));
  }
  into.set(got, from);
  return true;
}
const three = (v: number) => { const n = clamp(Math.round(v), 0, 262143); return ABC[n >> 12] + ABC[(n >> 6) & 63] + ABC[n & 63]; };
const back3 = (s: string, i: number) => (VAL.get(s[i]) ?? 0) * 4096 + (VAL.get(s[i + 1]) ?? 0) * 64 + (VAL.get(s[i + 2]) ?? 0);
/** A company in eight letters: where it is to 2 cm, its heading to six degrees, its front and its state. */
export const writeBlock = (b: Block) => three((b.x + 1000) * 50) + three((b.z + 2200) * 50) + ABC[Math.round((((b.h % 6.28318) + 6.28318) % 6.28318) / 0.09973) & 63] + ABC[b.front * 8 + b.st];
export function readBlock(s: string, i: number): Block {
  const k = VAL.get(s[i + 7]) ?? 7;
  return { x: back3(s, i) / 50 - 1000, z: back3(s, i + 3) / 50 - 2200, h: (VAL.get(s[i + 6]) ?? 0) * 0.09973, front: k >> 3, st: k & 7 };
}
/** How the displays hear of it: the eighty companies in four parts (b0–b3), the roll in eight (r0–r7), so only the part that changed is sent. */
export type ArmyView = Record<string, string>;
export const PARTS = { blocks: 4, roll: 8 } as const;

// ——— counting ———
export type Count = Record<Fate, number>;
export function countOf(fate: Uint8Array, side: number, from = 0, people = 1000): Count {
  const out: Count = { fit: 0, wounded: 0, captured: 0, withdrawn: 0, lost: 0 };
  for (let i = side * 1000 + from; i < side * 1000 + from + people; i++) out[FATES[fate[i]]]++;
  return out;
}
export const fitIn = (fate: Uint8Array, side: number, company: number) => {
  let n = 0;
  for (let i = idOf(side, company, 0, 0), e = i + 25; i < e; i++) if (!fate[i]) n++;
  return n;
};
/** Whoever carries a company's standard now: the first of them still on their feet. */
export const bearerOf = (fate: Uint8Array, side: number, company: number) => {
  for (let i = idOf(side, company, 0, 0), e = i + 25; i < e; i++) if (!fate[i] && i !== KNOWN.tavi && i !== KNOWN.valech) return i;
  return -1;
};
/** Where the five teams that came down in capsules start, instead of beside a ship that is gone. */
export const capsuleSpot = (team: number) => CAPSULES[team];
/** The customs front, as metres along the way, for a spot on the beach. */
export const customsAt = (z: number) => clamp(158 - z, 0, lengthOf(FRONT.customs));

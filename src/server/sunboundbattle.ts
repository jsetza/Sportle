/**
 * SUNBOUND, Reenacted: the battle for Orris. Eighty companies on one field decide for themselves,
 * eight times a second and not all at once: who to close with, whether they are winning, when to
 * fall back and when to try again. It goes on where nobody is looking. Each person in it is on the
 * roll once (sunboundarmy.ts), and becomes a real fighter, with a blade that can hurt and be
 * parried, only while a player is near enough for that to matter: then the battle leaves them
 * alone until they are given back.
 *
 * Everything is worked out from the seed, so the same seed and the same orders give the same day.
 */
import { ADVANCE, ARMY, AWAY, BACK, CAPTURED, FIGHT, FIT, FRONT, FRONTS, HOLD, KNOWN, LOST, PARTS, PINNED, REGROUP, WITHDRAWN, WOUNDED, YIELD, along, bearerOf, countOf, customsAt, fitIn, footing, idOf, lengthOf, readRoll, standing, whoIs, writeBlock, writeRoll, type ArmyView, type Block, type Count, type Stand } from "../shared/sunboundarmy.ts";
import { clamp } from "../shared/sunbound.ts";
import { BERTHS, hullState, landTime, seeded, type Ledger } from "../shared/sunboundfleet.ts";
import { CROWN, SHORE } from "../shared/sunboundshore.ts";
import { ground } from "../shared/sunboundworld.ts";
import { SPIRE_STAGES } from "../shared/sunboundspire.ts";

export type Company = Block & {
  side: 0 | 1; no: number;
  /** Which file of its front it goes in, metres along the way, and metres to the side of it. */
  lane: number; s: number; u: number;
  /** People still in it, and how much they still want to be (0..1). */
  n: number; morale: number;
  /** The company it is fighting, how long it goes on doing what it is doing, and where it falls back to. */
  foe: number; rest: number; to: number;
  /** How far off its place in the file it still is: it walks there, it is never simply there. */
  dx: number; dz: number;
  /** On its way off the field for good. */
  gone?: boolean;
};
export type Army = {
  seed: number; rng: number; t: number; tick: number;
  fate: Uint8Array;
  cos: Company[];
  /** How far along each front the Free Companies may go, and how far back the Crown will: what is held by walls and orders until somebody takes it. */
  cap: number[]; keep: number[];
  /** What an order or a captured place gives each side of a front. */
  push: [number, number][];
  /** People who are real fighters just now: whose they are. The battle does not touch them. */
  held: Map<number, number>;
  view: ArmyView; dirty: boolean[];
  /** Both lines stand and look at each other until the word is given; and until when each side runs instead of walking. */
  wait: boolean; surge: [number, number];
};
/** Seconds between a company's decisions, and how often in a second somebody goes down in one that is fighting. */
const EVERY = 15, DT = EVERY / 120, HAZARD = 0.026;
const roll = (a: Army) => ((a.rng = (Math.imul(a.rng, 1664525) + 1013904223) >>> 0), a.rng / 4294967296);
const at = (a: Army, side: number, no: number) => a.cos[side * 40 + no - 1];
export const companyOf = at;

/** Farther than this from its place (m) a company is only walking. */
const OFF = 5;
/** Where a company stands for how far along it is. */
export function placed(c: Company) {
  const p = along(c.front, c.s), a = along(c.front, c.s - 10), b = along(c.front, c.s + 10);
  // Round a bend a little at a time: whoever is far out on the wing would be swung across it at once.
  p.h = Math.atan2(b.x - a.x, -(b.z - a.z));
  c.x = p.x + Math.cos(p.h) * c.u + c.dx;
  c.z = p.z + Math.sin(p.h) * c.u + c.dz;
  c.h = Math.hypot(c.dx, c.dz) > OFF ? Math.atan2(-c.dx, c.dz) : p.h + (c.side ? Math.PI : 0) + (c.st === BACK ? Math.PI : 0);
}
/** Put a company in the file of a front, and give it its own piece of the width. */
function file(c: Company, front: number, i: number) {
  const f = FRONTS[front];
  c.front = front;
  c.lane = i % f.lanes;
  c.u = f.lanes === 1 ? 0 : ((c.lane + 0.5) / f.lanes) * 2 * f.hw - f.hw + (seeded(c.no, 40 + c.side) - 0.5) * 3;
}
/** Two thousand people, where they were sent, nobody hurt yet. */
export function muster(seed: number): Army {
  const cos: Company[] = [];
  for (const side of [0, 1] as const)
    for (let no = 1; no <= ARMY.companies; no++) cos.push({ side, no, x: 0, z: 0, h: 0, front: 0, st: ADVANCE, lane: 0, s: 0, u: 0, n: 25, morale: 1, foe: -1, rest: 0, to: 0, dx: 0, dz: 0 });
  const a: Army = { seed, rng: (seed ^ 0x5f3759df) >>> 0, t: 0, tick: 0, fate: new Uint8Array(ARMY.all), cos, cap: FRONTS.map((_, i) => lengthOf(i)), keep: FRONTS.map(() => 0), push: FRONTS.map(() => [0, 0]), held: new Map(), wait: false, surge: [0, 0], view: {}, dirty: Array(PARTS.roll).fill(true) };
  FRONTS.forEach((f, i) => {
    const meet = f.meet * lengthOf(i);
    f.free.forEach((no, k) => { const c = at(a, 0, no); file(c, i, k); c.s = Math.max(0, meet - 2 - Math.floor(k / f.lanes) * 11); });
    f.crown.forEach((no, k) => { const c = at(a, 1, no); file(c, i, k); c.s = Math.min(lengthOf(i), meet + 2 + Math.floor(k / f.lanes) * 11); });
  });
  cos.forEach(placed);
  publish(a, true);
  return a;
}
const active = (c: Company) => c.st !== AWAY && c.st !== YIELD && c.n > 0;
/** Somebody in a company goes down, runs, or is taken. Never anybody a player can see up close, and never anybody with a name. */
function fall(a: Army, c: Company, fate?: number) {
  const base = idOf(c.side, c.no, 0, 0), from = Math.floor(roll(a) * 25);
  for (let k = 0; k < 25; k++) {
    const id = base + ((from + k * 7) % 25);
    if (a.fate[id] !== FIT || a.held.has(id) || id === KNOWN.tavi || id === KNOWN.bird || id === KNOWN.valech) continue;
    const r = roll(a);
    settle(a, id, fate ?? (r < 0.5 ? WOUNDED : r < 0.8 ? LOST : r < 0.93 ? WITHDRAWN : CAPTURED));
    return id;
  }
  return -1;
}
/** What became of somebody. Once: nobody is counted twice, and nobody comes back. */
export function settle(a: Army, id: number, fate: number) {
  a.held.delete(id);
  if (a.fate[id] !== FIT || !fate) return;
  a.fate[id] = fate;
  const w = whoIs(id), c = at(a, w.side, w.company);
  c.n = fitIn(a.fate, w.side, w.company);
  a.dirty[Math.floor(id / (ARMY.all / PARTS.roll))] = true;
}
/** The enemy company it would meet: the nearest along the way, its own file first. */
function against(a: Army, c: Company): Company | null {
  let best: Company | null = null, least = Infinity;
  for (let i = 0; i < 40; i++) {
    const f = a.cos[(c.side ? 0 : 40) + i];
    if (f.front !== c.front || !active(f) || f.st === BACK || f.st === REGROUP || Math.hypot(f.dx, f.dz) > OFF) continue;
    const d = Math.abs(f.s - c.s) + Math.abs(f.u - c.u) * 0.8;
    if (d < least) (least = d), (best = f);
  }
  return best;
}
/** Whether a friend is ahead of it in the same file, and where that friend's back is. */
function behind(a: Army, c: Company, dir: number) {
  let s = Infinity;
  for (let i = 0; i < 40; i++) {
    const f = a.cos[c.side * 40 + i];
    if (f === c || f.front !== c.front || f.lane !== c.lane || !active(f) || f.st === BACK || f.st === REGROUP) continue;
    const ahead = (f.s - c.s) * dir;
    if (ahead > 0 || (ahead === 0 && f.no < c.no)) s = Math.min(s, ahead);
  }
  return s;
}
const might = (a: Army, c: Company, f: Company) =>
  (c.n / 25) * (0.55 + 0.45 * c.morale) + a.push[c.front][c.side] + 0.2 * Math.sin(a.t * 0.043 + c.lane * 2.1 + c.front * 1.3 + (c.side ? 1.9 : 0)) + 0.1 * (seeded(a.seed & 0xffff, c.no * 2 + c.side) - 0.5) - Math.abs(c.u - f.u) * 0.003;
function think(a: Army, c: Company) {
  if (!active(c)) return void (c.n === 0 && c.st !== YIELD && (c.st = AWAY));
  const dir = c.side ? -1 : 1, end = lengthOf(c.front);
  c.rest -= DT;
  const off = Math.hypot(c.dx, c.dz), runs = a.t < a.surge[c.side];
  if (off > 0) {
    const k = Math.max(0, 1 - ((runs ? 5.4 : 3.4) * DT) / off);
    c.dx *= k;
    c.dz *= k;
    if (off > OFF) return (c.st = ADVANCE), (c.foe = -1), placed(c);
  }
  if (a.wait) return (c.st = HOLD), (c.foe = -1), placed(c);
  if (c.st === BACK) {
    c.s += clamp(c.to - c.s, -3.1 * DT, 3.1 * DT);
    if (c.gone && Math.abs(c.s - c.to) < 0.2) return left(a, c);
    if (Math.abs(c.s - c.to) < 0.2) (c.st = REGROUP), (c.rest = 11 + roll(a) * 12);
    return placed(c);
  }
  if (c.st === REGROUP) {
    c.morale = Math.min(0.9, c.morale + DT * 0.05);
    if (c.rest > 0) return placed(c);
    c.st = ADVANCE;
  }
  const f = against(a, c), limit = c.side ? a.keep[c.front] : a.cap[c.front], wait = behind(a, c, dir);
  let go = c.side ? c.s - limit : limit - c.s;
  if (wait < Infinity) go = Math.min(go, wait - 10.5);
  const gap = f ? (f.s - c.s) * dir : Infinity, near = f && gap < 3 && Math.abs(f.u - c.u) < 19;
  if (near) {
    const mine = might(a, c, f), theirs = might(a, f, c), edge = mine - theirs;
    // Closed: the line goes the way the shoving does. Whoever comes off worst of it wants to stop sooner.
    c.foe = a.cos.indexOf(f);
    c.st = edge < -0.34 ? PINNED : FIGHT;
    const step = clamp(edge * 0.75, -0.6, 0.6) * DT * dir;
    if (go > 0 || step * dir < 0) c.s = clamp(c.s + step, 0, end);
    if (gap < 1.6) c.s -= dir * 0.35 * DT;
    c.morale = clamp(c.morale + DT * (edge * 0.012 - 0.006), 0, 1);
    if (roll(a) < HAZARD * DT * (0.35 + 0.65 * (f.n / 25)) * (c.n / 25 + 0.25) * (edge < 0 ? 1.25 : 0.85) * 1.7 * (c.side ? 1.65 : 0.95)) if (fall(a, c) >= 0) c.morale -= 0.03;
    if (c.morale < 0.22 || (c.n < 8 && roll(a) < 0.01)) {
      c.st = BACK;
      c.foe = -1;
      c.to = clamp(c.s - dir * (22 + roll(a) * 16), 0, end);
    }
  } else {
    c.foe = -1;
    const run = runs ? 5.4 : f && gap < 40 ? 3.3 : 2.2, room = Math.min(go, f ? gap - 2.2 : Infinity);
    if (room > 0.15) {
      c.s += dir * Math.min(run * DT, room);
      c.st = ADVANCE;
    } else c.st = HOLD;
    c.morale = Math.min(1, c.morale + DT * 0.01);
  }
  placed(c);
}
/** A player has cut down one of theirs, in front of the rest. Three or four of those and they fall back out of it. */
export function shaken(a: Army, side: 0 | 1, no: number) {
  const c = at(a, side, no);
  if (!active(c) || c.st === BACK || c.st === REGROUP || a.wait) return;
  c.morale = Math.max(0, c.morale - 0.24);
  if (c.morale > 0.3) return;
  c.st = BACK;
  c.foe = -1;
  c.to = clamp(c.s + (side ? 1 : -1) * (24 + roll(a) * 14), 0, lengthOf(c.front));
}
/** One tick of the simulation. Eighty companies, a fifteenth of them at a time. */
export function stepArmy(a: Army, dt: number) {
  a.t += dt;
  a.tick++;
  for (let i = a.tick % EVERY; i < a.cos.length; i += EVERY) think(a, a.cos[i]);
  publish(a, false);
}
/** Let it run on by itself, unwatched. */
export function runOn(a: Army, seconds: number) {
  for (let i = Math.round(seconds * 120); i > 0; i--) stepArmy(a, 1 / 120);
  publish(a, true);
}
function publish(a: Army, all: boolean) {
  const n = a.cos.length / PARTS.blocks, people = ARMY.all / PARTS.roll;
  for (let i = 0; i < PARTS.blocks; i++) if (all || a.tick % 32 === i * 8) a.view["b" + i] = a.cos.slice(i * n, i * n + n).map(writeBlock).join("");
  for (let i = 0; i < PARTS.roll; i++) if (all || (a.dirty[i] && a.tick % 24 === i * 3)) (a.view["r" + i] = writeRoll(a.fate, i * people, people)), (a.dirty[i] = false);
  // Its own clock, so a display has everybody where the server has them.
  if (all || a.tick % 120 === 0) a.view.t = a.t.toFixed(2);
}

// ——— orders: what a taken place changes ———
const send = (a: Army, side: 0 | 1, nos: readonly number[], front: number, s: number, walk = false) =>
  nos.forEach((no, i) => {
    const c = at(a, side, no), x = c.x, z = c.z;
    if (c.st === AWAY || c.st === YIELD) return;
    c.dx = c.dz = 0;
    file(c, front, i);
    c.s = clamp(s - (side ? -1 : 1) * Math.floor(i / FRONTS[front].lanes) * 11, 0, lengthOf(front));
    c.st = ADVANCE;
    c.foe = -1;
    c.morale = Math.max(c.morale, 0.7);
    placed(c);
    if (walk) from(c, x, z);
  });
/** It stands at x, z and has yet to walk to where it belongs. */
function from(c: Company, x: number, z: number) {
  c.dx += x - c.x;
  c.dz += z - c.z;
  placed(c);
}
/** Off this field, all of them still on their feet. */
const aboard = (a: Army, side: 0 | 1, nos: readonly number[]) => nos.forEach((no) => { const c = at(a, side, no); if (c.st !== YIELD) (c.st = AWAY), (c.foe = -1); });
/** A company that has had enough lays its shields down: whoever is still up is taken, and is counted as that. */
export function yieldAll(a: Army, side: 0 | 1, nos: readonly number[]) {
  for (const no of nos) {
    const c = at(a, side, no);
    if (c.st === YIELD) continue;
    const away = c.st === AWAY;
    for (let i = idOf(side, no, 0, 0), e = i + 25; i < e; i++) if (!a.held.has(i)) settle(a, i, CAPTURED);
    if (!away) c.st = YIELD;
    c.foe = -1;
  }
}
/** Off it altogether, whoever is still in it. */
function left(a: Army, c: Company) {
  for (let i = idOf(c.side, c.no, 0, 0), e = i + 25; i < e; i++) if (!a.held.has(i)) settle(a, i, WITHDRAWN);
  c.st = AWAY;
  c.gone = false;
}
/** What is left of a company gets away inland; where that can be watched, on their feet. */
const leaves = (a: Army, nos: readonly number[], walk = false) => {
  for (const no of nos) {
    const c = at(a, 1, no);
    if (!walk || !active(c)) left(a, c);
    else (c.st = BACK), (c.foe = -1), (c.gone = true), (c.to = lengthOf(c.front)), placed(c);
  }
};
/** Kept back for the city: Valech's own company and three more, taken up the rail before the port goes. */
export const RESERVE = [33, 34, 35, 36] as const;
/** The companies that go up in Seven. */
export const BOARDERS = [7, 3] as const;
export type Order = "beach" | "wall" | "customs" | "yard" | "battery" | "rail" | "city" | "gate" | "plaza" | "surrender";
/** Give an order. Each says what the field looks like once it has been obeyed, so a checkpoint can give them all again. `walk`: somebody is there to see it obeyed. */
export function order(a: Army, o: Order, walk = false) {
  const C = FRONT.customs;
  if (o === "beach") {
    a.cap[C] = customsAt(72);
    a.keep[C] = customsAt(86);
    a.cap[FRONT.yard] = 128;
    a.cap[FRONT.cliff] = 92;
    a.cap[FRONT.rail] = 0.52 * lengthOf(FRONT.rail);
    a.keep[FRONT.rail] = 0.3 * lengthOf(FRONT.rail);
  }
  if (o === "wall") (a.cap[C] = customsAt(68)), (a.keep[C] = customsAt(80)), (a.push[C] = [0.12, 0]);
  // Whoever of theirs is out in front of the wall goes back to it.
  if (o === "wall") for (const c of a.cos) if (c.side && c.front === C && active(c) && c.s < a.keep[C] - 4) (c.st = BACK), (c.foe = -1), (c.to = a.keep[C] + 2);
  if (o === "customs") {
    // Through the opening, and apart: some to the yard, some to the stairs. What is left of the Guard goes back through the market.
    a.cap[C] = customsAt(4);
    a.keep[C] = customsAt(22);
    a.push[C] = [0, 0.05];
    send(a, 1, [1, 2, 3, 4, 5, 6, 7, 8], C, customsAt(-2), walk);
    send(a, 1, [9, 10], FRONT.steps, 70, walk);
    send(a, 1, [11, 12], FRONT.yard, lengthOf(FRONT.yard), walk);
    send(a, 0, [1, 2, 3, 4, 7, 11], C, customsAt(40), walk);
    send(a, 0, [5, 6, 8], FRONT.yard, 112, walk);
    send(a, 0, [9, 10, 13], FRONT.steps, 20, walk);
    a.cap[FRONT.yard] = 150;
    a.keep[FRONT.yard] = 126;
    a.cap[FRONT.steps] = 48;
    a.keep[FRONT.steps] = 46;
  }
  if (o === "yard") {
    a.cap[FRONT.yard] = lengthOf(FRONT.yard);
    yieldAll(a, 1, [13, 14, 15, 16]);
    leaves(a, [17, 18, 19, 20, 11, 12], walk);
    a.push[FRONT.west][0] += 0.14;
  }
  if (o === "battery") {
    a.cap[FRONT.steps] = lengthOf(FRONT.steps);
    a.cap[FRONT.cliff] = lengthOf(FRONT.cliff);
    a.push[FRONT.cliff][0] += 0.3;
    yieldAll(a, 1, [9, 10, 27, 28]);
    a.push[FRONT.rail][0] += 0.12;
  }
  if (o === "rail") {
    // Both done: everything the port still has comes together in front of the terminus.
    a.cap[C] = customsAt(-54);
    a.keep[C] = customsAt(-40);
    a.cap[FRONT.rail] = lengthOf(FRONT.rail);
    aboard(a, 1, RESERVE);
  }
  if (o === "city") {
    leaves(a, [1, 2, 3, 4], walk);
    yieldAll(a, 1, [5, 6, 7, 8, 37, 38, 39, 40]);
    a.push[FRONT.west][0] += 0.2;
    aboard(a, 0, BOARDERS);
    aboard(a, 1, RESERVE);
  }
  if (o === "gate" || o === "plaza") {
    const lift = (side: 0 | 1, nos: readonly number[], s: number) => nos.forEach((no) => { if (at(a, side, no).st === AWAY && at(a, side, no).n) (at(a, side, no).st = HOLD); send(a, side, [no], FRONT.city, s); });
    lift(0, BOARDERS, o === "gate" ? 0 : 70);
    lift(1, RESERVE, o === "gate" ? 66 : 128);
    at(a, 0, 3).u = -9;
    at(a, 0, 7).u = 9;
    RESERVE.forEach((no, i) => { const c = at(a, 1, no); c.u = i % 2 ? 11 : -11; c.lane = i % 2; c.s = Math.min(lengthOf(FRONT.city), c.s + Math.floor(i / 2) * 9); placed(c); });
    a.cap[FRONT.city] = o === "gate" ? 20 : 78;
    a.keep[FRONT.city] = o === "gate" ? 24 : 80;
  }
  if (o === "surrender") {
    yieldAll(a, 1, Array.from({ length: 40 }, (_, i) => i + 1));
    for (const c of a.cos) if (!c.side && active(c)) (c.st = HOLD), (c.foe = -1);
  }
  publish(a, true);
}
/** The orders already given by the time each checkpoint is reached. */
export const GIVEN: Readonly<Record<string, readonly Order[]>> = {
  "r_shore.beach": ["beach"], "r_shore.wall": ["beach", "wall"], "r_shore.port": ["beach", "wall", "customs"], "r_shore.return": ["beach", "wall", "customs", "yard", "battery", "rail"],
  ...Object.fromEntries(SPIRE_STAGES.map((s) => ["r_shore." + s, ["beach", "wall", "customs", "yard", "battery", "rail"] as const])),
  "r_crown.climb": ["beach", "wall", "customs", "yard", "battery", "rail", "city"], "r_crown.bridge": ["beach", "wall", "customs", "yard", "battery", "rail", "city", "gate"],
  "r_crown.square": ["beach", "wall", "customs", "yard", "battery", "rail", "city", "plaza"], "r_crown.marshal": ["beach", "wall", "customs", "yard", "battery", "rail", "city", "plaza"], "r_crown.claim": ["beach", "wall", "customs", "yard", "battery", "rail", "city", "plaza"],
  "r_crown.record": ["beach", "wall", "customs", "yard", "battery", "rail", "city", "plaza", "surrender"], "r_crown.passage": ["beach", "wall", "customs", "yard", "battery", "rail", "city", "plaza", "surrender"],
};
/**
 * The field as it is at a checkpoint: the same companies under the same orders, and exactly the
 * people the roll says are left. Without a roll (a mission played by itself) the battle is let run
 * from the start for as long as it would have taken, which with the same seed is always the same.
 */
export function restore(seed: number, key: string, written?: string): Army {
  const a = muster(seed), kept = new Uint8Array(ARMY.all), known = written !== undefined && readRoll(written, kept);
  const list = GIVEN[key] ?? ["beach"];
  list.forEach((o) => {
    order(a, o);
    if (!known) runOn(a, o === "surrender" ? 1 : 14);
  });
  if (known) {
    // Orders settle people too; the roll is what really happened.
    a.fate.set(kept);
    a.dirty.fill(true);
    for (const c of a.cos) c.n = fitIn(a.fate, c.side, c.no);
    runOn(a, 0);
  }
  return a;
}
export const written = (a: Army) => writeRoll(a.fate);
export const totals = (a: Army): [Count, Count] => [countOf(a.fate, 0), countOf(a.fate, 1)];
export const bearer = (a: Army, side: 0 | 1, no: number) => bearerOf(a.fate, side, no);

// ——— the landing: two lines, one word ———
/** Where a company of ours waits for it, metres along its way: at the water's edge, those behind behind. */
function starts(c: Company) {
  const f = FRONTS[c.front], i = Math.max(0, f.free.indexOf(c.no)), row = Math.floor(i / f.lanes);
  return Math.max(2, (c.front === FRONT.customs ? 33 : f.meet * lengthOf(c.front) - 26) - row * 10);
}
/** Everybody to their line, theirs to the wall, and nobody goes before the word. */
export function gather(a: Army, there = false) {
  a.wait = true;
  for (const c of a.cos) {
    // Seven's own are still in her.
    if (!c.side && c.no === 7) { c.st = AWAY; continue; }
    if (!active(c) || c.front > FRONT.rail) continue;
    c.foe = -1;
    if (!c.side && (there || c.st !== HOLD)) (c.s = Math.min(c.s, starts(c))), there && ((c.dx = 0), (c.dz = 0));
    if (c.st !== ADVANCE) c.st = HOLD;
    placed(c);
  }
  if (there) publish(a, true);
}
/** The word: everybody on that whole shore goes, both sides, in the same breath. */
export function signal(a: Army) {
  a.wait = false;
  a.surge = [a.t + 20, a.t + 20];
  a.keep[FRONT.customs] = customsAt(121);
  a.cap[FRONT.customs] = customsAt(72);
  for (const c of a.cos) if (active(c)) (c.morale = 1), c.st === HOLD && (c.st = ADVANCE);
}
/** One side comes on at a run, all of it that is on a front. */
export function surge(a: Army, side: 0 | 1, front: number, seconds: number, to: number) {
  a.surge[side] = a.t + seconds;
  if (side) a.keep[front] = Math.min(a.keep[front], to);
  else a.cap[front] = Math.max(a.cap[front], to);
  for (const c of a.cos) if (c.side === side && c.front === front && active(c)) (c.morale = Math.max(c.morale, 0.75)), (c.st === HOLD || c.st === REGROUP) && (c.st = ADVANCE);
}

// ——— while they are still coming down ———
/** Whose company is on the ground, `fly` into the flight: with its ship, from the capsules, or on foot from the wreck. Others aren't there yet. */
export function landed(a: Army, l: Ledger, fly: number) {
  for (const c of a.cos) {
    if (c.side) continue;
    const st = hullState(c.no, l, fly), down = c.no === 40 ? fly > 160 : c.no === 12 ? st === "grounded" ? fly > 134 : fly > 150 : c.no === 7 ? false : c.no > 20 && c.no <= 30 ? st === "landed" : fly >= landTime(c.no) + 2;
    if (!down && c.st !== AWAY) c.st = AWAY;
    else if (down && c.st === AWAY && c.n) {
      // Off her ramp and up to the line, on their feet.
      c.st = ADVANCE;
      c.dx = c.dz = 0;
      c.s = Math.min(c.s, starts(c));
      placed(c);
      from(c, BERTHS[c.no][0], BERTHS[c.no][1] - 12);
    }
  }
}

// ——— the few who are close enough to matter ———
const spot: Stand = { x: 0, z: 0, h: 0, pace: 0, beat: 0 };
/** Where somebody on the roll is in the world just now. */
export function whereIs(a: Army, id: number, t = a.t): { x: number; y: number; z: number; h: number } {
  const w = whoIs(id), c = at(a, w.side, w.company);
  standing(id, c, t, spot);
  const x = SHORE.x + spot.x, z = SHORE.z + spot.z;
  return { x, z, h: spot.h, y: ground(x, z, footing(c.front, spot.x, spot.z, CROWN.up) + 1) };
}
/** People of one side still in the battle near a spot (shore coordinates), closest first. */
export function around(a: Army, side: 0 | 1, x: number, z: number, r: number, t = a.t): number[] {
  const got: [number, number][] = [];
  for (let i = side * 40, e = i + 40; i < e; i++) {
    const c = a.cos[i];
    if (!active(c) || c.st === BACK || Math.abs(c.x - x) > r + 16 || Math.abs(c.z - z) > r + 16) continue;
    for (let id = idOf(side, c.no, 0, 0), end = id + 25; id < end; id++) {
      if (a.fate[id] || a.held.has(id)) continue;
      standing(id, c, t, spot);
      const d = Math.hypot(spot.x - x, spot.z - z);
      if (d < r) got.push([d, id]);
    }
  }
  return got.sort((p, q) => p[0] - q[0]).map((g) => g[1]);
}

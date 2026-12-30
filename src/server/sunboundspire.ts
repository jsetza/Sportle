/**
 * SUNBOUND, Reenacted: Stormspire. What happens instead of a victory at the rail terminus: a tower
 * with two eyes and a ring of vents that fights the sky and the ground at once, a bomb on a sled
 * that has to be shoved under it by hand, three kinds of machine in the way, and the moment
 * somebody chooses to end it. Its state is the host's (`g.spire` and props); whose hands are on
 * the bar is in props too, so one bar can never be held by two people. Numbers: src/shared/sunboundspire.ts.
 */
import { clamp, lerp, wrap, type V3 } from "../shared/sunbound.ts";
import { KNOWN } from "../shared/sunboundarmy.ts";
import {
  BASIN, BLUE, BREAKS, BUTTRESS, FALL, HIT_SHIPS, HOOK, LUCKY, MACHINE, PACE, RAKE, RETREAT, SLED, SPIRE, SUNS, VAULT,
  eyeAt, handleAt, inStrip, inVault, marked, readSpire, roofed, sledAt, sunsOf, writeSpire, type Machine, type MachineKind, type SpireAttack, type SpireView,
} from "../shared/sunboundspire.ts";
import { clearWay, collide, embedded, freeSpot, goneFrom, ground, walled } from "../shared/sunboundworld.ts";
import { doorButtons } from "./sunbounddoors.ts";
import { ashore, follow, secured } from "./sunboundassault.ts";
import { stepArmy } from "./sunboundbattle.ts";
import { hurt, rise } from "./sunboundfight.ts";
import { heard, once, r3, speak } from "./sunboundhands.ts";
import { barrageFrom, lookingAt, stepBarrage } from "./sunboundbarrage.ts";
import { leanBy, next, type Scene } from "./sunboundmission.ts";
import { walking } from "./sunboundthumb.ts";
import { beside, dismiss, stepRanks } from "./sunboundranks.ts";
import { P, aim, need, out, type Cut } from "./sunboundsaga.ts";
import type { Mark } from "./sunboundguns.ts";
import { event, leadOf, random, say, showCard, standing, together, type Foe, type Sun } from "./sunboundstate.ts";

/** Everything about it that isn't a plain number. `due`: when the next cycle may begin. */
export type SpireState = SpireView & { due: number; hook: number; n: number; ids: number; /** When each machine may take somebody's attention next. */ wind: number; hitAt: Map<number, number>; back: Map<number, number>; struck: Map<number, Set<number>>; seen: Map<number, number> };
const fresh = (): SpireState => ({ hi: 0.4, lo: -0.3, a: [], m: [], due: 0, hook: 0, n: 0, ids: 0, wind: 0, hitAt: new Map(), back: new Map(), struck: new Map(), seen: new Map() });
const state = (g: Sun): SpireState => (leadOf(g).spire ??= fresh());
const drop = (g: Sun, ...keys: string[]) => { for (const k of keys) delete g.props[k]; };
type At = { x: number; z: number };
const local = (g: Sun, q: At): At => ({ x: q.x - P(g).x, z: q.z - P(g).z });
const pace = (g: Sun) => PACE[g.level] ?? PACE.warrior;
/** Written down at once: a wipe or a lost connection comes back to it. */
function keep(g: Sun) {
  const p = g.props;
  if (!g.op) return;
  g.op.k = writeSpire({ clamps: (p.clasp0 ? 1 : 0) | (p.clasp1 ? 2 : 0), catch: clamp(p.catch ?? 0, 0, 2), broken: BREAKS.filter((b) => p[b.id]).map((b) => b.id), ships: p.ships ?? 0, done: !!p.fell });
  if (g.save.at?.m === g.mission) (g.save.at = { ...g.save.at, o: { ...g.op } }), g.saves++;
}
/** The world as it was written down. */
function recall(g: Sun) {
  const m = readSpire(g.op?.k ?? 0), p = g.props;
  if (m.clamps & 1) p.clasp0 = 1;
  if (m.clamps & 2) p.clasp1 = 1;
  if (m.catch) p.catch = m.catch;
  if (m.ships) p.ships = m.ships;
  for (const id of m.broken) p[id] = 1;
  return m;
}
/** One of the things that can be taken apart is hit: cracked the first time, down the second. */
export function smash(g: Sun, id: string, whole = false) {
  const p = g.props, b = BREAKS.find((q) => q.id === id);
  if (!b || p[id]) return;
  if (!whole && !p[id + "_h"]) return void ((p[id + "_h"] = 1), heard(g, "chip", b.at[0], 5, b.at[1]));
  p[id] = r3(g.st) || 0.001;
  heard(g, "breakup", b.at[0], 5, b.at[1]);
  event(g, "quake", null, 0.35);
  // Nobody is left standing inside what it turned into.
  const gone = goneFrom(g);
  for (const q of [...g.party, ...g.allies, ...g.foes]) if (embedded(q.x, q.z, q.y, 0.3, gone)) { const o = freeSpot(q.x, q.z, q.y, 0.36, gone); if (o) [q.x, q.z] = o; }
  keep(g);
}

// ——— who may be aimed at, and whether they could get away ———
const holding = (g: Sun, q: Sun) => [0, 1].find((i) => g.props["grip" + i] === q.seat + 1);
/** Up, in the open, some time back on their feet, and not in the middle of something that can't be put down. */
function targets(g: Sun, s: SpireState): Sun[] {
  for (const q of g.party) if (q.down || q.away) s.back.set(q.seat, g.time);
  if (g.reveal || g.st < 2.6 || g.stage === "spirelock" || g.stage === "spirefall") return [];
  return standing(g).filter((q) => g.time - (s.back.get(q.seat) ?? -9) > 3 && !home(g, local(g, q)));
}
/** Behind the doors, or so near them that being turned back would only be cruel. */
const home = (g: Sun, l: At) => inVault(l.x, l.z) || (g.stage === "spirerun" && Math.hypot(l.x - VAULT.door.x, l.z - VAULT.door.z) < 7);
/** Is there somewhere this person can really get to before any of these land? Someone at the bar needs a moment to let go. */
export function wayOut(g: Sun, q: Sun, all: readonly SpireAttack[]): boolean {
  const l = local(g, q), gone = goneFrom(g), hot = all.filter((a) => a.k !== "hook" && !a.soft), y = q.y;
  if (!hot.length) return true;
  const left = Math.min(...hot.map((a) => a.at + a.warn - g.time)) - 0.6 - (holding(g, q) !== undefined ? 0.2 : 0);
  for (const r of [0, 1.8, 2.8, 4, 5.4, 7]) {
    if (r / 3.3 > Math.max(0, left)) break;
    for (let k = 0; k < (r ? 14 : 1); k++) {
      const a = (k / 14) * Math.PI * 2, x = l.x + Math.sin(a) * r, z = l.z - Math.cos(a) * r;
      if (hot.some((h) => marked(h, x, z))) continue;
      const o = out(g, { x, z });
      if (!r || (pastSled(g, l, { x, z }) && clearWay(q.x, y, q.z, o.x, o.z, gone))) return true;
    }
  }
  return false;
}
/** The sled is as solid as a wall to anybody looking for a way past it. */
function pastSled(g: Sun, a: At, b: At): boolean {
  if (g.props.sled === undefined) return true;
  const o = sledAt(g.props.sled, g.props.sledx ?? 0), hw = SLED.w / 2 + 0.36, hd = SLED.d / 2 + 0.36;
  for (let i = 1; i <= 8; i++) { const x = lerp(a.x, b.x, i / 8), z = lerp(a.z, b.z, i / 8); if (Math.abs(x - o.x) < hw && Math.abs(z - o.z) < hd) return false; }
  return true;
}
/** Whether this person stands in something announced, and the nearest place that is out of all of it. */
export function escape(g: Sun, q: Sun): { k: "rake" | "suns"; at: At } | null {
  const s = g.spire, l = local(g, q);
  if (!s) return null;
  const hot = s.a.filter((a) => a.k !== "hook" && !a.soft && g.time < a.at + a.warn + a.run), on = hot.find((a) => marked(a, l.x, l.z, 0.5) && !(a.k === "suns" ? roofed(l.x, l.z, g.props) : false));
  if (!on || inVault(l.x, l.z)) return null;
  const gone = goneFrom(g);
  for (let r = 0.6; r < 9; r += 0.6) for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2, x = l.x + Math.sin(a) * r, z = l.z - Math.cos(a) * r, o = out(g, { x, z });
    if (!hot.some((h) => marked(h, x, z, 0.7)) && pastSled(g, l, { x, z }) && clearWay(q.x, q.y, q.z, o.x, o.z, gone)) return { k: on.k as "rake", at: { x, z } };
  }
  return { k: on.k as "rake", at: l };
}
/** Is anything about to land there? */
export const hotAt = (g: Sun, x: number, z: number, wide = 0.6) => !!g.spire?.a.some((a) => a.k !== "hook" && !a.soft && g.time < a.at + a.warn + a.run && marked(a, x, z, wide) && !(a.k === "suns" && roofed(x, z, g.props)));
/** Announce it, unless somebody would have nowhere to go: then it waits for the next time round. */
export function announce(g: Sun, a: Omit<SpireAttack, "id">): SpireAttack | null {
  const s = state(g), q = { ...a, id: ++s.ids, p: a.p.map((v) => Math.round(v * 100) / 100), at: r3(a.at) };
  if (g.stage === "spirerun" && a.k !== "hook" && [0, 2, 4].some((d) => marked(q, VAULT.door.x + d, VAULT.door.z, 1) || marked(q, VAULT.door.x + 1, VAULT.door.z - d, 1))) return null;
  if (a.k !== "hook" && !a.soft && !standing(g).filter((t) => !home(g, local(g, t))).every((t) => wayOut(g, t, [...s.a, q]))) return null;
  s.a.push(q);
  if (a.k === "rake") heard(g, "scrape", (a.p[0] + a.p[2]) / 2, 4, (a.p[1] + a.p[3]) / 2);
  if (a.k === "suns") heard(g, "intake", SPIRE.x, SPIRE.vents, SPIRE.z);
  if (a.k === "hook") heard(g, "ticks", SPIRE.x, SPIRE.upper.y, SPIRE.z);
  return q;
}
/** A strip through where they are now, more across the way they came than along it. */
function rakeOver(g: Sun, at: At, turn: number, soft = false, late = 0): Omit<SpireAttack, "id"> {
  const a = Math.atan2(at.x - SPIRE.x, at.z - SPIRE.z) + Math.PI / 2 + turn, u = 0.4 + random(g) * 0.3, flip = random(g) < 0.5 ? -1 : 1, dx = Math.sin(a) * flip, dz = Math.cos(a) * flip;
  return { k: "rake", at: g.time + late, warn: RAKE.warn * pace(g).warn, run: RAKE.run, p: [at.x - dx * RAKE.len * u, at.z - dz * RAKE.len * u, at.x + dx * RAKE.len * (1 - u), at.z + dz * RAKE.len * (1 - u)], ...(soft ? { soft } : {}) };
}
/** One for a ship and two for the ground, well apart. */
function sunsOver(g: Sun, at: At): Omit<SpireAttack, "id"> {
  const a = random(g) * 6.283, b = a + 2 + random(g) * 1.6, r = 0.6 + random(g) * 0.6;
  return { k: "suns", at: g.time, warn: SUNS.warn * pace(g).warn, run: SUNS.burst, p: [(random(g) - 0.5) * 120, -60 - random(g) * 70, at.x + Math.sin(a) * r, at.z + Math.cos(a) * r, at.x + Math.sin(b) * 8.6, clamp(at.z + Math.cos(b) * 8.6, BASIN.z0, -62)] };
}
/** Is there something solid between the lower eye and this body? What is broken or gone doesn't count. */
export function shielded(g: Sun, q: { x: number; y: number; z: number }, lo = state(g).lo): boolean {
  const e = eyeAt("lower", lo), p = P(g), gone = goneFrom(g);
  return walled(p.x + e[0], p.gy + e[1], p.z + e[2], q.x, q.y + 1.15, q.z, (id) => id === "@spire" || gone(id));
}
type Plan = { rake?: boolean; suns?: boolean; hook?: boolean; /** All of it at once. */ all?: boolean };
/** The tower's turn: what it announces, what is due, and who is standing in it. */
export function stepTower(g: Sun, dt: number, plan: Plan) {
  const s = state(g), up = targets(g, s), p = g.props, own = pace(g);
  // The eyes turn by themselves: the upper after a ship, the lower after somebody on the ground.
  const live = s.a.find((a) => a.k === "rake" && g.time < a.at + a.warn + a.run), prey = up[s.n % Math.max(1, up.length)], hook = s.a.find((a) => a.k === "hook");
  const mark = live ? { x: lerp(live.p[0], live.p[2], clamp((g.time - live.at - live.warn) / live.run, 0, 1)), z: lerp(live.p[1], live.p[3], clamp((g.time - live.at - live.warn) / live.run, 0, 1)) } : prey ? local(g, prey) : { x: 0, z: -72 };
  stepBarrage(g, dt);
  const ship = lookingAt(g), at = Math.atan2(mark.x - SPIRE.x, mark.z - SPIRE.z), sky = ship !== null ? ship : hook ? 0.9 * Math.sin(hook.id * 2.1) : 0.8 * Math.sin(g.time * 0.31);
  s.lo = r3(wrap(s.lo + clamp(wrap(at - s.lo), -1.7 * dt, 1.7 * dt)));
  s.hi = r3(wrap(s.hi + clamp(wrap(sky - s.hi), (ship === null ? -0.9 : -2.6) * dt, (ship === null ? 0.9 : 2.6) * dt)));
  if (plan.hook && ship === null && g.time > s.hook && !hook) {
    const n = p.ships ?? 0, k = s.ids % 2 === 0 && n < HIT_SHIPS.length ? 1 : 0;
    if (announce(g, { k: "hook", at: g.time, warn: HOOK.warn * own.warn, run: HOOK.run, p: [LUCKY[s.ids % LUCKY.length], HIT_SHIPS[Math.min(n, HIT_SHIPS.length - 1)], k] })) s.hook = g.time + 7.5 * own.rest;
  }
  const ground2 = s.a.filter((a) => a.k !== "hook" && !a.soft);
  if (up.length && g.time > s.due && (!ground2.length || (plan.all && ground2.length < 2))) {
    const q = up[s.n++ % up.length], l = local(g, q), spotted = p.spot && up.find((o) => o.seat + 1 === p.spot), safe = plan.rake && shielded(g, q);
    // Somebody dug in behind a real wall is safe from the eye, so what comes is what goes over it.
    const lob = !!plan.suns && (!plan.rake || !!spotted || safe || s.n % 2 === 0), aimed = lob && spotted ? local(g, spotted) : l;
    const a = lob ? announce(g, sunsOver(g, aimed)) : plan.rake ? announce(g, rakeOver(g, aimed, (random(g) - 0.5) * 1.1)) : null;
    if (a && lob) delete p.spot;
    if (a && g.level === "master" && a.k === "rake" && random(g) < 0.45) announce(g, rakeOver(g, l, 1.1, false, 1));
    if (a && plan.all && g.level !== "story") s.due = g.time + 1.5 * own.rest;
    else s.due = g.time + (a ? a.warn + a.run + 2.3 * own.rest : 0.7);
  }
  for (const a of s.a) {
    const t = g.time - a.at - a.warn;
    if (t < 0) continue;
    if (a.k === "rake") raked(g, s, a, dt);
    else if (a.k === "suns" && !s.struck.has(a.id)) burst(g, s, a);
    else if (a.k === "hook" && !s.struck.has(a.id)) {
      s.struck.set(a.id, new Set());
      heard(g, "hooked", 40, 120, -60);
      if (a.p[2]) (p.ships = Math.min(HIT_SHIPS.length, (p.ships ?? 0) + 1)), keep(g);
    }
  }
  const over = s.a.filter((a) => g.time > a.at + a.warn + a.run + 0.6);
  if (over.length) (s.a = s.a.filter((a) => !over.includes(a))), over.forEach((a) => s.struck.delete(a.id));
}
/** Not twice in one breath, whatever else is falling. */
function strike(g: Sun, s: SpireState, q: Sun, harm: number, from: V3) {
  if (g.time - (s.hitAt.get(q.seat) ?? -9) < 1.3) return;
  s.hitAt.set(q.seat, g.time);
  letGo(g, q);
  q.stun = Math.max(q.stun, 0.25);
  hurt(q, harm, { x: from[0], z: from[2] });
}
function raked(g: Sun, s: SpireState, a: SpireAttack, dt: number) {
  const u1 = (g.time - a.at - a.warn) / a.run, u0 = u1 - dt / a.run;
  if (u0 > 1) return;
  const hit = s.struck.get(a.id) ?? s.struck.set(a.id, new Set()).get(a.id)!;
  if (!hit.size) hit.add(-1), heard(g, "raked", a.p[0], 4, a.p[1]);
  const x = lerp(a.p[0], a.p[2], clamp(u1, 0, 1)), z = lerp(a.p[1], a.p[3], clamp(u1, 0, 1)), e = eyeAt("lower", s.lo), eye: V3 = [P(g).x + e[0], P(g).gy + e[1], P(g).z + e[2]];
  for (const b of BREAKS) if (!hit.has(-10 - b.bit) && b.id !== "butt" && Math.hypot(b.at[0] - x, b.at[1] - z) < 2.8) hit.add(-10 - b.bit), smash(g, b.id, !!a.soft);
  if (a.soft) return;
  for (const q of standing(g)) {
    if (hit.has(q.seat)) continue;
    const l = local(g, q), on = inStrip(a, l.x, l.z);
    if (!on || on.u < u0 - 0.05 || on.u > u1 + 0.05) continue;
    hit.add(q.seat);
    if (shielded(g, q)) { event(q, "block", [q.x, q.y + 2, q.z], 0.4, "far"); continue; }
    if (q.dodge && q.dodge.t < q.dodge.safe + 0.1) { threaded(g, q); continue; }
    strike(g, s, q, RAKE.harm, eye);
  }
  // A dodge that has just carried somebody out of the strip as it passed counts as well.
  for (const q of standing(g)) if (!hit.has(q.seat) && q.dodge?.clean !== undefined && q.dodge.t < q.dodge.dur) {
    const f = local(g, { x: q.dodge.fx, z: q.dodge.fz }), was = inStrip(a, f.x, f.z);
    if (was && was.u > u0 - 0.12 && was.u < u1 + 0.12) hit.add(q.seat), threaded(g, q);
  }
}
/** Out of it at the last moment, under the line itself. The first time it is worth looking at. */
function threaded(g: Sun, q: Sun) {
  event(q, "evade", [q.x, q.y + 0.8, q.z], 1, "thread");
  q.sta = Math.min(100, q.sta + 14);
  q.evade = Math.max(q.evade, 0.3);
  g.props.dodged = (g.props.dodged ?? 0) + 1;
  if (!g.props["thread" + q.seat]) g.props["thread" + q.seat] = r3(g.time);
}
function burst(g: Sun, s: SpireState, a: SpireAttack) {
  s.struck.set(a.id, new Set());
  sunsOf(a).forEach(([x, z], i) => {
    if (!i) return heard(g, "airburst", x, 90, z);
    const o = out(g, { x, z }), y = ground(o.x, o.z, P(g).gy + 30);
    heard(g, "sunfall", x, y - P(g).gy, z);
    for (const b of BREAKS) if (Math.hypot(b.at[0] - x, b.at[1] - z) < SUNS.r + 0.8) smash(g, b.id);
    if (a.soft) return;
    for (const q of standing(g)) {
      const l = local(g, q), d = Math.hypot(l.x - x, l.z - z);
      if (d > SUNS.r || roofed(l.x, l.z, g.props) || inVault(l.x, l.z)) continue;
      if (q.dodge && q.dodge.t < q.dodge.safe) { event(q, "evade", null, 0.6); continue; }
      strike(g, s, q, SUNS.harm * (d < 1.6 ? 1 : 0.7), [o.x, y, o.z]);
    }
    for (const m of s.m) if (m.k !== "kite" && m.s !== "dead" && Math.hypot(m.x - x, m.z - z) < SUNS.r) harm(g, m, 1);
  });
}

// ——— the machines ———
const put = (m: Machine, st: Machine["s"], span = 0) => { m.s = st; m.a = 0; m.span = span; };
export const awake = (g: Sun, k?: MachineKind) => state(g).m.filter((m) => m.s !== "dead" && (!k || m.k === k));
export function bring(g: Sun, k: MachineKind, x: number, z: number, side = 1, latched = false): Machine | null {
  const s = state(g);
  if (awake(g).length >= MACHINE.most) return null;
  const m: Machine = { id: ++s.ids, k, x, z, y: BASIN.floor + (k === "kite" ? MACHINE.kite.high : 0), h: Math.PI, s: latched ? "latch" : k === "kite" ? "hang" : "walk", a: 0, span: 0, hp: MACHINE[k].hp, side };
  s.m.push(m);
  heard(g, k + "in", x, 5, z);
  return m;
}
function harm(g: Sun, m: Machine, n: number) {
  if (m.s === "dead") return;
  m.hp -= n;
  heard(g, m.hp > 0 ? "plate" : m.k + "down", m.x, m.y - P(g).gy + 0.6, m.z);
  if (m.hp > 0) {
    // Hurt where it clings, it jumps.
    if (m.k === "crab" && m.s === "latch") put(m, "click", MACHINE.crab.click * pace(g).warn), heard(g, "click2", m.x, 4, m.z);
    return;
  }
  put(m, "dead");
  // The next one doesn't come at once.
  g.props.rest = r3(g.time + (m.k === "kite" ? 26 : 16));
}
/** Is it open just now, and where? */
export const bare = (m: Machine): { y: number; r: number } | null =>
  m.k === "crab" ? (m.s === "bite" && m.a > 0.12 ? { y: 0.1, r: 0.75 } : m.s === "latch" && m.a > 4 && m.a % 3.4 > 1.7 ? { y: 0.1, r: 0.6 } : null) : m.k === "kite" ? (m.s === "open" ? { y: 0.9, r: 0.9 } : null) : m.s === "stuck" ? { y: 0.3, r: 0.95 } : m.s === "charge" && m.a > 0.2 ? { y: 0.3, r: 1 } : null;
/** The parts of them a blade can do something about. */
export function machineCuts(g: Sun): Cut[] {
  const s = g.spire;
  if (!s || !g.stage.startsWith("spire")) return [];
  const p = P(g);
  return s.m.flatMap((m) => {
    const b = bare(m);
    if (!b) return [];
    // The ram's vent is at its back; the crab's soft side is wherever you are.
    const back = m.k === "ram" ? 1.3 : 0, id = "m" + m.id + "_" + m.hp;
    return [{ id, x: p.x + m.x - Math.sin(m.h) * back, z: p.z + m.z + Math.cos(m.h) * back, y: m.y - (m.k === "kite" ? 0 : 0.2) + (m.k === "kite" ? -0.6 : 0), half: 0, r: b.r, line: null, stab: true, go: () => {
      delete g.props[id];
      const w = cutter(g, m), quick = w?.swing?.style === "draw" || w?.swing?.charged === 1;
      const passing = m.s === "charge";
      harm(g, m, quick ? 3 : 1);
      if (passing && (m.s as string) === "dead") m.span = 1;
      if (w && m.k === "ram" && m.s === "dead" && w.swing?.style === "draw") (g.props["silent" + w.seat] = r3(g.time)), event(w, "whoosh", [w.x, w.y + 1, w.z], 0.4, "silent");
    } }];
  });
}
/** What a shot can do to them: the same soft places, one at a time. */
export const machineMarks = (g: Sun): Mark[] => machineCuts(g).filter((c) => !g.props[c.id]).map((c) => ({ id: c.id, at: [c.x, c.y + 1, c.z] as V3, r: Math.min(0.7, c.r), hit: () => (c.go?.(), true) }));
const cutter = (g: Sun, m: Machine) => standing(g).filter((q) => q.swing).sort((a, b) => Math.hypot(a.x - P(g).x - m.x, a.z - P(g).z - m.z) - Math.hypot(b.x - P(g).x - m.x, b.z - P(g).z - m.z))[0];
/** Turned by at most so much. */
const swivel = (m: Machine, to: number, rate: number, dt: number) => (m.h = wrap(m.h + clamp(wrap(to - m.h), -rate * dt, rate * dt)));
/** Over the ground, round what stands there. True when something stopped it. */
function crawl(g: Sun, m: Machine, v: number, dt: number, r: number): boolean {
  const p = P(g), x = p.x + m.x + Math.sin(m.h) * v * dt, z = p.z + m.z - Math.cos(m.h) * v * dt, q = { x, z };
  collide(q, BASIN.floor + p.gy, r, goneFrom(g));
  const shoved = Math.hypot(q.x - x, q.z - z) > v * dt * 0.5;
  m.x = q.x - p.x; m.z = q.z - p.z;
  m.y = m.k === "kite" ? m.y : ground(q.x, q.z, p.gy + 6);
  return shoved;
}
function reach(g: Sun, s: SpireState, m: Machine, r: number, hurts: number, once: Set<number>) {
  for (const q of standing(g)) {
    const l = local(g, q);
    if (once.has(q.seat) || Math.hypot(l.x - m.x, l.z - m.z) > r || Math.abs(q.y - m.y) > 1.6) continue;
    once.add(q.seat);
    if (q.dodge && q.dodge.t < q.dodge.safe) { event(q, "evade", [q.x, q.y + 1, q.z], 0.8); continue; }
    strike(g, s, q, hurts, [P(g).x + m.x, m.y, P(g).z + m.z]);
  }
}
export function stepMachines(g: Sun, dt: number) {
  const s = state(g), p = g.props, own = pace(g), all = standing(g);
  for (const m of s.m) {
    m.a += dt;
    // Killed in the middle of its charge, it goes on without itself for a while.
    if (m.s === "dead" && m.span && m.a < 0.9) crawl(g, m, MACHINE.ram.charge * (1 - m.a / 0.9) ** 1.5, dt, MACHINE.ram.r * 0.75);
    if (m.s === "dead") { if (m.k === "kite" && m.y > BASIN.floor) m.y = Math.max(BASIN.floor, m.y - 7 * dt); continue; }
    const q = all.reduce<Sun | null>((b, o) => { const l = local(g, o), c = b && local(g, b); return !c || Math.hypot(l.x - m.x, l.z - m.z) < Math.hypot(c.x - m.x, c.z - m.z) ? o : b; }, null);
    if (!q) continue;
    const l = local(g, q), d = Math.hypot(l.x - m.x, l.z - m.z), to = Math.atan2(l.x - m.x, -(l.z - m.z));
    // One of them winds up at a time, and never on top of what the tower is about to do.
    const free = g.time > s.wind && !s.a.some((a) => a.k !== "hook" && !a.soft && Math.abs(a.at + a.warn - g.time - 1.1) < 0.9) && g.time - (s.hitAt.get(q.seat) ?? -9) > 2;
    const hit = s.struck.get(-m.id) ?? s.struck.set(-m.id, new Set()).get(-m.id)!;
    if (m.k === "crab") {
      const K = MACHINE.crab;
      if (m.s === "latch") { if (d < K.near && m.a > 2.4 * own.rest && free) put(m, "click", K.click * own.warn), (s.wind = g.time + 2.6), heard(g, "click2", m.x, 4, m.z); }
      else if (m.s === "walk") {
        swivel(m, to, 4, dt);
        if (d > K.near - 1.2) crawl(g, m, K.walk, dt, K.r * 0.7);
        else if (free) put(m, "click", K.click * own.warn), (s.wind = g.time + 2.6), heard(g, "click2", m.x, 4, m.z);
      } else if (m.s === "click") {
        // Where they were as it finishes clicking is where it goes.
        if (m.a < m.span * 0.7) swivel(m, to, 7, dt);
        if (m.a >= m.span) put(m, "pounce", clamp((d + 1.2) / K.leap, 0.3, 0.75)), hit.clear();
      } else if (m.s === "pounce") {
        crawl(g, m, K.leap, dt, 0.3);
        reach(g, s, m, K.reach, K.harm, hit);
        if (m.a >= m.span) put(m, "bite", K.bite * (hit.size ? 0.6 : 1)), heard(g, "bite", m.x, 4, m.z);
      } else if (m.a >= m.span) {
        const n = p.sled ?? 0, o = sledAt(n), on = g.stage === "spirebase" || (g.stage === "spirepush" && Math.hypot(m.x - o.x, m.z - o.z) < 6 && !s.m.some((c) => c !== m && c.s === "latch"));
        if (on) (m.x = o.x + m.side * (SLED.w / 2 + 0.35)), (m.z = o.z), (m.h = m.side > 0 ? -Math.PI / 2 : Math.PI / 2), put(m, "latch"), heard(g, "latch", m.x, 4, m.z);
        else put(m, "walk");
      }
    } else if (m.k === "kite") {
      const K = MACHINE.kite, low = m.s === "scan" || m.s === "open", y = BASIN.floor + (low ? K.y : K.high);
      m.y += clamp(y - m.y, -4 * dt, 3 * dt);
      if (m.s === "hang") {
        // It drifts to a place in front of them, out over the lane.
        const want = { x: l.x + m.side * 6, z: l.z - 9 }, w = Math.hypot(want.x - m.x, want.z - m.z);
        if (w > 0.6) (m.x += ((want.x - m.x) / w) * K.drift * 2.4 * dt), (m.z += ((want.z - m.z) / w) * K.drift * 2.4 * dt);
        swivel(m, to, 2, dt);
        if (m.a > 2.2 * own.rest && w < 5 && free) put(m, "buzz", K.buzz * own.warn), (s.wind = g.time + 2), heard(g, "flutter", m.x, 8, m.z);
      } else if (m.s === "buzz") { swivel(m, to, 3, dt); if (m.a >= m.span) put(m, "scan", K.scan), s.seen.delete(m.id), (m.span = K.scan); }
      else if (m.s === "scan") {
        // A narrow cone that swings from side to side; a roof, a wall or a few steps are enough.
        const turn = 0.62 * Math.sin((m.a / m.span) * Math.PI * 2 - 1.2), look = to + turn * m.side;
        swivel(m, look, 1.5, dt);
        const pq = P(g), inside = d < K.far && Math.abs(wrap(to - m.h)) < K.half / 2 && !roofed(l.x, l.z, p) && !walled(pq.x + m.x, m.y + 0.5, pq.z + m.z, q.x, q.y + 1.2, q.z, goneFrom(g)), t = (s.seen.get(m.id) ?? 0) + (inside ? dt : 0);
        s.seen.set(m.id, t);
        if (t > 0.45 && !p.spot) (p.spot = q.seat + 1), (s.due = Math.min(s.due, g.time + 0.6)), heard(g, "spotted", m.x, 7, m.z), once(g, "hintKite", true, () => say(g, "TAVI: It's seen you! Move!"));
        if (m.a >= m.span) put(m, "open", K.open * own.warn), heard(g, "hinge", m.x, 6, m.z);
      } else if (m.a >= m.span) (m.side = -m.side), put(m, "hang");
    } else {
      const K = MACHINE.ram;
      if (m.s === "walk") {
        swivel(m, to, 1.5, dt);
        if (d > 13) crawl(g, m, K.pace, dt, K.r * 0.8);
        else if (d < 6) (m.h = wrap(m.h + Math.PI)), crawl(g, m, K.pace, dt, K.r * 0.8), (m.h = wrap(m.h + Math.PI));
        if (free && d < 17 && m.a > 1.6 * own.rest && Math.abs(wrap(to - m.h)) < 0.3) put(m, "scrape", K.scrape * own.warn), (s.wind = g.time + 3.4), heard(g, "hooves", m.x, 4, m.z);
      } else if (m.s === "scrape") { if (m.a < m.span * 0.65) swivel(m, to, 2.6, dt); if (m.a >= m.span) put(m, "charge", K.len / K.charge), hit.clear(), heard(g, "charge", m.x, 4, m.z); }
      else if (m.s === "charge") {
        const o = sledAt(p.sled ?? 0), stop = crawl(g, m, K.charge, dt, K.r * 0.75) || (Math.abs(m.x - o.x) < SLED.w / 2 + 0.9 && Math.abs(m.z - o.z) < SLED.d / 2 + 0.9);
        reach(g, s, m, K.r + 0.35, K.harm, hit);
        if (stop) {
          const b = !p.butt && Math.hypot(m.x - BUTTRESS.x, m.z - BUTTRESS.z) < 5;
          if (b) smash(g, "butt", true);
          put(m, "stuck", K.stuck);
          heard(g, "slam", m.x, 4, m.z);
          event(g, "quake", null, 0.3);
        } else if (m.a >= m.span) put(m, "stuck", K.stuck * 0.55);
      } else if (m.a >= m.span) put(m, "walk");
    }
  }
  s.m = s.m.filter((m) => m.s !== "dead" || m.a < 14);
}

// ——— the sled ———
const HOLD = 2.3;
export function letGo(g: Sun, q: Sun) {
  const i = holding(g, q);
  if (i === undefined) return;
  delete g.props["grip" + i];
  g.props.looseAt = r3(g.st);
}
/** Whoever has hold of the bar, in their two places, if they still can. */
function hands(g: Sun): (Sun | null)[] {
  const p = g.props, s = p.sled ?? 0;
  return [0, 1].map((i) => {
    const q = p["grip" + i] ? g.party.find((o) => o.seat + 1 === p["grip" + i]) : undefined;
    if (!p["grip" + i]) return null;
    const h = out(g, handleAt(s, i, p.sledx ?? 0));
    // Letting go is anything at all that needs the hands or the feet, and it is at once.
    if (!q || q.down || q.away || q.dodge || q.swing || q.stun > 0 || q.guard || Math.hypot(q.x - h.x, q.z - h.z) > HOLD) { delete p["grip" + i]; p.looseAt = r3(g.st); return null; }
    return q;
  });
}
/** With both hands on the bar forward is along the rails, wherever the eyes are: whoever looks up at the tower goes on pushing. */
const wish = (q: Sun): [number, number] => (q.cinema || walking(q) ? [0, 1] : leanBy(q));
/** Solid to everybody: whoever is in the way of it is set down beside it. */
function sledBody(g: Sun) {
  const p = g.props, o = out(g, sledAt(p.sled ?? 0, p.sledx ?? 0)), hw = SLED.w / 2 + 0.32, hd = SLED.d / 2 + 0.32;
  for (const q of [...g.party, ...g.foes, ...g.allies]) {
    if ("party" in q && holding(g, q as Sun) !== undefined) continue;
    if (!("party" in q) && (q as Foe).tag === "tavi" && p.tgrip) continue;
    const dx = q.x - o.x, dz = q.z - o.z;
    if (Math.abs(dx) >= hw || Math.abs(dz) >= hd || q.y > P(g).gy + BASIN.floor + 1.7) continue;
    if (hw - Math.abs(dx) < hd - Math.abs(dz)) q.x = o.x + (dx < 0 ? -hw : hw);
    else q.z = o.z + (dz < 0 ? -hd : hd);
  }
}
/** `far`: how far along the rails it may go. Returns how hard it is being pushed, 0..1, and by how many. */
export function stepSled(g: Sun, dt: number, far: number, tavi: Foe | null): { push: number; n: number } {
  const p = g.props, st = state(g);
  p.sled ??= 0;
  const h = hands(g), who = h.filter((q): q is Sun => !!q), want = who.map(wish), n = want.filter((w) => w[1] > 0.3).length, latched = st.m.some((m) => m.s === "latch"), was = p.sled;
  let v = p.sledv ?? 0, x = p.sledx ?? 0;
  const steer = want.length ? clamp(want.reduce((s, w) => s + w[0], 0) / want.length, -1, 1) : 0;
  // Nobody at it: Tavi takes the bar, holds it, and moves it a little. She doesn't finish anybody's work for them.
  const alone = !who.length && !!p.pushed && !latched && far > was && !standing(g).some((q) => q !== g && Math.hypot(q.x - out(g, handleAt(was, 0)).x, q.z - out(g, handleAt(was, 0)).z) < 3);
  const hot = st.a.some((a) => a.k !== "hook" && !a.soft && g.time < a.at + a.warn + a.run);
  if (tavi) {
    if (alone && g.st - (p.looseAt ?? g.st) > 0.7) {
      const o = out(g, handleAt(was, 1, x)), d = Math.hypot(tavi.x - o.x, tavi.z - o.z);
      if (d < 0.7) (p.tgrip = 1), Object.assign(tavi, { x: o.x, z: o.z, h: 0, s: "idle", a: 0, route: [[o.x, o.z]], mark: 0 });
      else tavi.route = [[o.x, o.z]];
      if (!hot && p.tgrip && g.st - (p.looseAt ?? 0) > 5 && g.time > (p.callAt ?? 0)) (p.callAt = r3(g.time + 22)), speak(g, [[0, "TAVI: Ren. I can't push this thing alone."]]);
    } else if (p.tgrip || !alone) {
      delete p.tgrip;
      // Beside it and a little ahead, with the sled between her and the tower: one place until this is over.
      const o = out(g, { x: (p.side ?? 1) * 2.6, z: sledAt(was).z + 2.6 });
      tavi.route = [[o.x, o.z]];
    }
  }
  if (who.length) (p.pushed = 1), (p.alone = 0);
  const slow = Math.abs(x) > SLED.rub ? 0.5 : 1, top = latched || was >= far ? 0 : n ? (n > 1 ? SLED.two : SLED.speed) * slow * (st.m.some((m) => m.k === "ram" && m.s === "charge") ? 0.9 : 1) : p.tgrip && !hot && (p.alone ?? 0) < SLED.most ? SLED.alone : 0;
  if (v < top) v = Math.min(top, v + (SLED.speed / SLED.gain) * (n > 1 ? 1.7 : 1) * dt);
  else v = Math.max(top, v - (n || p.tgrip ? 3 : 2.2) * dt);
  let s = was + v * dt;
  // The next catch takes it, whoever is pushing: it has to be pushed off again.
  const i = SLED.catches.findIndex((c) => was < c && s >= c && (p.catch ?? 0) < SLED.catches.indexOf(c) + 1);
  if (i >= 0) {
    s = SLED.catches[i];
    v = 0;
    p.catch = i + 1;
    p.catchAt = r3(g.st);
    heard(g, "pawl", 0, 4, sledAt(s).z);
    for (const q of g.party) if (!q.down) q.hp = Math.max(q.hp, 60);
    keep(g);
  }
  if (p.catchAt !== undefined && g.st - p.catchAt < 0.8) v = 0, (s = Math.min(s, SLED.catches[(p.catch ?? 1) - 1] ?? s));
  if (s >= far) (s = far), (v = Math.min(v, 0));
  if (p.tgrip) p.alone = r3((p.alone ?? 0) + (s - was));
  // It wanders on the rails, and a hand on the bar brings it back.
  const easy = g.level === "story" || g.cinema;
  if (v > 0.05) x += (0.26 * Math.sin(s * 0.8 + 0.7) * (easy ? 0.4 : 1) * v + steer * 0.6 - x * (easy || !n ? 0.9 : 0.16)) * dt;
  x = clamp(x, -SLED.guide, SLED.guide);
  p.sled = r3(s); p.sledv = r3(v); p.sledx = r3(x);
  if (s > was + 1e-4) p.idle = r3(g.st);
  if (Math.abs(x) > SLED.rub && v > 0.2 && g.time > (p.rubAt ?? 0)) (p.rubAt = r3(g.time + 0.7)), heard(g, "rub", 0, 4, sledAt(s).z);
  h.forEach((q, k) => {
    if (!q) return;
    const o = out(g, handleAt(s, k, x));
    q.x = o.x; q.z = o.z; q.vx = 0; q.vz = -v;
    if (g.time > (st.back.get(20 + q.seat) ?? 0) && v > 0.3) st.back.set(20 + q.seat, g.time + 0.62), event(q, "step", [q.x, q.y, q.z], 0.9);
  });
  if (p.tgrip && tavi) { const o = out(g, handleAt(s, 1, x)); (tavi.x = o.x), (tavi.z = o.z), (tavi.route = [[o.x, o.z]]); }
  sledBody(g);
  return { push: want.reduce((m, w) => Math.max(m, w[1]), 0), n };
}
/** Take the bar, or let it go. The place on it is given out here and nowhere else. */
const bar = (words = "Take the handle"): NonNullable<Scene["things"]> => (g) => {
  const p = g.props, mine = holding(g, g), s = p.sled ?? 0;
  if (mine !== undefined) { const h = handleAt(s, mine, p.sledx ?? 0); if (g.time - (p["heldBy" + mine] ?? 0) < 0.5) return (g.press.interact = 0), []; return g.cinema ? [] : [need(h.x, h.z, "Let go", 2, () => letGo(g, g))(g)]; }
  // Not while still reeling: it would only be dropped again.
  if (g.stun > 0 || g.dodge || g.swing) return [];
  const i = [0, 1].sort((a, b) => { const l = local(g, g), f = (k: number) => Math.hypot(l.x - handleAt(s, k).x, l.z - handleAt(s, k).z); return f(a) - f(b); }).find((k) => !p["grip" + k] && !(k === 1 && p.tgrip && together(g))) ?? -1;
  if (i < 0) return [];
  const h = handleAt(s, i, p.sledx ?? 0);
  return [need(h.x, h.z, words, 1.9, () => {
    if (p["grip" + i]) return;
    // Hands off the sword; Tavi gives up the bar to whoever takes it.
    if (i === 1) delete p.tgrip;
    p["grip" + i] = g.seat + 1;
    p["heldBy" + i] = r3(g.time);
    g.drawn = true;
    g.guard = false;
    g.press = {};
    const o = out(g, h);
    if (Math.hypot(g.x - o.x, g.z - o.z) < HOLD) (g.x = o.x), (g.z = o.z);
    heard(g, "grip", h.x, 4.8, h.z);
  })(g)];
};

// ——— the stages ———
const LOOSE = ["grip0", "grip1", "tgrip", "pushed", "looseAt", "alone", "callAt", "spot", "sledv", "sledx", "rubAt", "catchAt", "seated", "locked", "boom", "trigger", "allin", "rest", "idle"];
function arena(g: Sun, resumed: boolean, x: number, z: number, yaw = 0) {
  ashore(g, resumed, x, z, yaw, 4);
  const m = recall(g), p = g.props;
  drop(g, ...LOOSE);
  p.wake = -1;
  g.wrath = null;
  Object.assign(p, { standard: 1, stdAt: -1, held: 3, runner: -1, yard: -1, battery: -1, shutter: 1, skim: 1, clamp0: 1, clamp1: 1, turned: 1, up: 1 });
  drop(g, "train", "stopped", "push", "mixed", "hold", "block", "empty", "won", "wonAt", "heldAt");
  barrageFrom(g, resumed);
  if (g.op) g.op.p = g.op.p.length === 2 ? g.op.p : "yb";
  leadOf(g).spire = { ...fresh(), due: g.time + 3, hook: g.time + 1 };
  dismiss(g, 1);
  return m;
}
const tavi = (g: Sun, x: number, z: number) => beside(g, KNOWN.tavi, "tavi", x, z);
const bird = (g: Sun, x: number, z: number) => beside(g, KNOWN.bird, "bird", x, z);
/** After a while with nothing done, one thing said about it. */
const stuckFor = (g: Sun) => g.st - (g.props.idle ?? 0);
export const SPIRE_SCENES: Record<string, Scene> = {
  "r_shore.spirewake": {
    enter(g, resumed) {
      arena(g, resumed, 0, -70);
      tavi(g, 2.4, -69);
      bird(g, -3, -66);
      // Over the block they held, and only at things: the first time, it is to be looked at.
      g.spire!.due = g.time + 6.4 * pace(g).warn;
      heard(g, "towerturn", 0, 60, SPIRE.z);
    },
    step(g, dt) {
      const p = g.props, t = g.st;
      stepArmy(g.army!, dt);
      stepRanks(g, -1);
      aim(g, BLUE);
      once(g, "practice", t > 0.9, () => { announce(g, { k: "rake", at: g.time, warn: RAKE.warn, run: RAKE.run, p: [20, -78.6, -4, -77.4], soft: true }); });
      once(g, "watch", t > 0.4, () => speak(g, [[0, "TAVI: Watch the water. It tells you where it's going to hit."], [4.6, "TAVI: The blue arch! Round the sheds, either side!"]]));
      // Down the west of the sheds or the east: whichever of the two they lean to first is hers as well.
      if (!p.side && Math.abs(g.x - P(g).x) > 4) p.side = g.x > P(g).x ? 1 : -1;
      const w = p.side ?? -1;
      follow(g, tavi(g, 2, -70), [[4 * w, -72], [8.8 * w, -80], [8.8 * w, -89], [2.2 * w, -95.4]]);
      stepTower(g, dt, { rake: true, hook: true });
      // Not before they have seen what the stripes on the water mean.
      if (t > 4.4 && standing(g).some((q) => { const l = local(g, q); return Math.hypot(l.x - BLUE.x, l.z - BLUE.z) < BLUE.near; })) next(g);
    },
  },
  "r_shore.spirebase": {
    enter(g, resumed) {
      arena(g, resumed, -1.6, -94.6);
      tavi(g, 2.6, -95);
      bird(g, -4, -93);
      const p = g.props;
      p.sled = 0;
      if (!p.clasp0) bring(g, "crab", -(SLED.w / 2 + 0.35), SLED.z0, -1, true)!.h = Math.PI / 2;
      if (!p.clasp1) bring(g, "crab", SLED.w / 2 + 0.35, SLED.z0, 1, true)!.h = -Math.PI / 2;
      if (!resumed) speak(g, [[0.5, "TAVI: That's it. That's the sun bomb. …They pulled that out of the harbour. It works?"], [4.4, "MARO, radio: It works. Please don't knock on it."], [7.6, "TAVI: Two of those things have it by the rails. When it clicks twice, step sideways."]]);
    },
    step(g, dt) {
      const p = g.props, s = g.spire!;
      stepArmy(g.army!, dt);
      stepRanks(g, -1);
      aim(g, SLED.x === 0 ? sledAt(0) : BLUE);
      const f = tavi(g, 2.6, -95), o = out(g, { x: 2.9, z: -95.6 });
      f.route = [[o.x, o.z]];
      stepTower(g, dt, { rake: g.st > 7, hook: true });
      stepMachines(g, dt);
      sledBody(g);
      for (const [i, side] of [[0, -1], [1, 1]] as const) if (!p["clasp" + i] && !s.m.some((m) => m.k === "crab" && m.side === side && m.s !== "dead")) (p["clasp" + i] = 1), (p.idle = r3(g.st)), heard(g, "unlatch", side * 1.4, 4, SLED.z0), keep(g);
      if (p.clasp0 && p.clasp1) next(g);
    },
  },
  "r_shore.spirepush": {
    enter(g, resumed) {
      const m = readSpire(g.op?.k ?? 0), s = [0, ...SLED.catches][m.catch] ?? 0, h = handleAt(s, 0);
      arena(g, resumed, h.x, h.z + 0.6);
      Object.assign(g.props, { sled: s, clasp0: 1, clasp1: 1, catch: m.catch });
      g.props.rest = r3(g.time + 7);
      tavi(g, 2.6, sledAt(s).z + 2.6);
      if (!resumed) speak(g, [[0.4, "TAVI: Brake's off. Ren, grab the bar. Thirty metres. We put it under that thing and we leave."]]);
    },
    step(g, dt) {
      const p = g.props, s = p.sled ?? 0, t = tavi(g, 2.6, sledAt(s).z + 2.6), m = awake(g);
      stepArmy(g.army!, dt);
      stepRanks(g, -1);
      const k = stepSled(g, dt, SLED.run, t), last = s >= 20;
      aim(g, holding(g, g) === undefined ? handleAt(s, 0) : sledAt(SLED.catches.find((c) => c > s) ?? SLED.run));
      // One new thing in each ten metres, and all of it at once in the last.
      stepTower(g, dt, { hook: true, rake: s < 3 || s >= 6, suns: s >= 3, all: last });
      stepMachines(g, dt);
      once(g, "suns1", s >= 3, () => ((g.spire!.due = g.time), speak(g, [[0.1, "TAVI: Above! Get out from under the rings!"]])));
      once(g, "lane", s >= 6, () => { bring(g, "crab", 9, sledAt(s).z - 5, 1); });
      once(g, "kite1", (p.catch ?? 0) >= 1 && s > 10.3, () => { bring(g, "kite", 12, -122, 1); speak(g, [[0.2, "TAVI: What is… Don't let it look at you. Get under something!"], [5, "TAVI: When it folds open, hit the hinge!"]]); });
      once(g, "ram1", (p.catch ?? 0) >= 2 && s > 20.2, () => { bring(g, "ram", -3, -147, -1); speak(g, [[0.2, "MARO, radio: Something big, low, coming at you."], [2.4, "TAVI: It's scraping its feet. Sideways! Let it hit the stone!"]]); });
      if (p.rest && g.time > p.rest && m.length < (last ? 2 : 1) && s > 7) { p.rest = 0; const left = !m.some((q) => q.k === "crab"); if (last && !m.some((q) => q.k === "ram")) bring(g, "ram", random(g) < 0.5 ? -9 : 9, -147, -1); else if (left) bring(g, "crab", (random(g) < 0.5 ? -1 : 1) * 14, sledAt(s).z - 9, random(g) < 0.5 ? -1 : 1); }
      if (k.n && !p.first) (p.first = 1), speak(g, [[0.6, "TAVI: It moves! It actually moves!"]]);
      if (stuckFor(g) > 8 && g.time > (p.hintAt ?? 0)) (p.hintAt = r3(g.time + 24)), (p.hint = 1);
      if (s >= SLED.run) next(g);
    },
    things: bar(),
  },
  "r_shore.spirelock": {
    enter(g, resumed) {
      const h = handleAt(SLED.run, 0), grip = [g.props.grip0, g.props.grip1];
      arena(g, resumed, h.x, h.z);
      Object.assign(g.props, { sled: SLED.run, clasp0: 1, clasp1: 1, catch: 2, seated: 0 });
      // Whoever was pushing still is: nobody has to take hold of it again to finish.
      if (!resumed) grip.forEach((v, i) => { if (v) g.props["grip" + i] = v; });
      tavi(g, 1.6, h.z + 1);
      heard(g, "settle", 0, 4, sledAt(SLED.run).z);
      speak(g, [[0.2, "TAVI: That's it. It has to go in. All the way in. On three."]]);
    },
    step(g, dt) {
      const p = g.props, t = tavi(g, 1.6, handleAt(SLED.run, 0).z + 1);
      stepArmy(g.army!, dt);
      stepTower(g, dt, { hook: true });
      stepMachines(g, dt);
      const h = hands(g), who = h.filter((q): q is Sun => !!q), want = Math.max(0, ...who.map((q) => wish(q)[1])), second = who.length > 1;
      aim(g, handleAt(SLED.run, 0));
      // Her shoulder under the frame, where there is room for one.
      const i = h[1] ? 0 : 1, o = out(g, { x: second ? 2.2 : handleAt(SLED.run, i).x, z: handleAt(SLED.run, 0).z });
      if (Math.hypot(t.x - o.x, t.z - o.z) < 0.8) (t.x = o.x), (t.z = o.z), (t.h = 0), (t.s = "idle"), (p.tgrip = 1);
      t.route = [[o.x, o.z]];
      if (p.locked === undefined) {
        const k = (p.seated ?? 0) / SLED.seat;
        if (want > 0.3) {
          // It goes, it sticks, everybody leans on the same count, it goes home.
          if (k >= SLED.sticks && !p.stuckAt) (p.stuckAt = r3(g.st)), heard(g, "jam", 0, 4, -130), speak(g, [[0.1, "TAVI: It's stuck. …Again. Two, three—"]]);
          if (!(p.stuckAt && g.st - p.stuckAt < 1.7)) p.seated = r3(Math.min(SLED.seat, (p.seated ?? 0) + dt * (second ? 1.2 : 1)));
          p.idle = r3(g.st);
        } else if (k < SLED.sticks) p.seated = r3(Math.max(0, (p.seated ?? 0) - dt * 0.5));
        who.forEach((q) => { const a = out(g, handleAt(SLED.run, holding(g, q)!)); (q.x = a.x), (q.z = a.z - 0.35 * k), (q.vx = q.vz = 0); });
        sledBody(g);
        if ((p.seated ?? 0) >= SLED.seat) {
          p.locked = r3(g.st);
          drop(g, "grip0", "grip1", "tgrip");
          heard(g, "seatbell", 0, 8, SPIRE.z);
          event(g, "quake", null, 0.7);
          speak(g, [[2.3, "ESKA, radio: Two taps. Yours is in."], [4.2, "TAVI: Ren. It's looking down."]]);
        }
        return;
      }
      sledBody(g);
      once(g, "taps2", g.st > p.locked + 1.4, () => heard(g, "twotaps", 0, 5, -128));
      if (g.st > p.locked + 5) next(g);
    },
    things: (g) => (g.props.locked === undefined ? bar("Get your shoulder to it")(g) : []),
  },
  "r_shore.spirerun": {
    enter(g, resumed) {
      const h = handleAt(SLED.run, 0);
      arena(g, resumed, h.x, h.z + 1.4, Math.PI);
      Object.assign(g.props, { sled: SLED.run, clasp0: 1, clasp1: 1, catch: 2, locked: -1, seated: SLED.seat, blastdoor: 1 });
      if (!resumed) for (const q of g.party) q.yaw = q.yaw;
      tavi(g, 2, h.z + 1);
      bird(g, -10, -78);
      speak(g, [[0.3, "MARO, radio: Doors at the west shed. Follow the lights under the rail. Go!"]]);
    },
    step(g, dt) {
      const p = g.props, f = tavi(g, 2, -124), b = bird(g, -10, -78), all = standing(g), out2 = all.filter((q) => !inVault(local(g, q).x, local(g, q).z));
      stepArmy(g.army!, dt);
      aim(g, VAULT.door);
      const inn = out(g, { x: VAULT.x + 1, z: VAULT.z + 1.6 }), nook = out(g, { x: VAULT.x + 1.6, z: VAULT.z - 1.4 });
      if (out2.length === all.length) follow(g, f, RETREAT); else f.route = lineTo(g, f, inn);
      b.route = lineTo(g, b, nook);
      // It still sweeps the way behind them, and gives them longer to see it.
      stepTower(g, dt, { rake: out2.length > 0 && g.st > 3, hook: true });
      const down = g.party.filter((q) => q.down || q.away);
      if (out2.length === 0 && all.length) {
        p.allin ??= r3(g.st);
        const l = local(g, f);
        // Tavi doesn't leave anybody, and nobody leaves her; but nobody waits for ever either.
        if (!inVault(l.x, l.z) && g.st > p.allin + 5) (f.x = inn.x), (f.z = inn.z), (f.y = g.y);
        if (down.length && g.st > p.allin + 9) for (const q of down) { rise(q, 60); (q.x = nook.x), (q.z = nook.z), (q.y = g.y), (q.vx = q.vz = 0); }
        if (inVault(local(g, f).x, local(g, f).z) && (!down.length || g.st > p.allin + 9)) next(g);
      } else delete p.allin;
    },
  },
  "r_shore.spirefall": {
    enter(g, resumed) {
      const was = readSpire(g.op?.k ?? 0);
      arena(g, resumed, VAULT.x, VAULT.z + 2);
      Object.assign(g.props, { sled: SLED.run, clasp0: 1, clasp1: 1, catch: 2, locked: -1, seated: SLED.seat });
      const p = g.props;
      if (was.done) {
        // It has been done. Nobody has to do it twice.
        Object.assign(p, { boom: -1, fell: 1, blastdoor: 1 });
        return secured(g);
      }
      g.party.forEach((q, i) => { const l = local(g, q); if (inVault(l.x, l.z) && !resumed) return; const o = out(g, { x: VAULT.x - 1.4 + (i % 2) * 2.6, z: VAULT.z + 2 + Math.floor(i / 2) * 1.6 }); (q.x = o.x), (q.z = o.z), (q.vx = q.vz = 0); q.y = ground(o.x, o.z, P(g).gy + 5); });
      const a = tavi(g, VAULT.x + 2.4, VAULT.z - 2.2), b = bird(g, VAULT.x + 2.2, VAULT.z + 2.4);
      for (const [f, x, z] of [[a, VAULT.x + 2.4, VAULT.z - 2.2], [b, VAULT.x + 2.2, VAULT.z + 2.4]] as const) { const o = out(g, { x, z }); Object.assign(f, { x: o.x, z: o.z, y: g.y, route: [[o.x, o.z]] }); }
      heard(g, "doorshut", VAULT.door.x, 5, VAULT.door.z);
      speak(g, [[0.6, "TAVI: Everybody. That's everybody. …It's you, Ren."]]);
    },
    step(g, dt) {
      const p = g.props, s = g.spire!;
      stepArmy(g.army!, dt);
      if (p.boom === undefined) return aim(g, VAULT.trigger);
      if (p.won) { aim(g, { x: -64, z: 14 }); p.up = r3(g.st - p.won); return; }
      const t = g.st - p.boom, at = (n: number) => t >= n && t - dt < n;
      s.a = [];
      if (at(FALL.front)) heard(g, "sunbomb", 0, 6, SPIRE.z);
      if (at(FALL.front + 0.5)) (heard(g, "pressure", VAULT.x, 5, VAULT.z - 7), event(g, "quake", null, 1)), BREAKS.forEach((b) => b.id !== "butt" && smash(g, b.id, true));
      if (at(2.4)) heard(g, "laststreak", 0, 90, SPIRE.z);
      if (at(3)) heard(g, "shell", -20, 5, -142);
      if (at(3.6)) heard(g, "shell", 19, 5, -140);
      if (at(4.4)) heard(g, "shell", 0, 5, -168), event(g, "quake", null, 0.8);
      if (at(FALL.folds)) (p.fell = 1), clearRuin(g), keep(g);
      if (at(6.4)) heard(g, "twotaps", VAULT.x, 5, VAULT.z), speak(g, [[1, "Eska? Do that again."], [2.4, "ESKA, radio: Still here."], [4.4, "TAVI: You want this back?"], [6.6, "MARO, radio: Depends where you found it."]]);
      if (at(8.3)) heard(g, "twotaps", VAULT.x, 5, VAULT.z);
      // It is quiet enough to go out: the button by the doors is live, and outside is whatever is left.
      if (!p.blastdoor) { if (t >= FALL.doors) aim(g, VAULT.door); return; }
      if (t >= FALL.won && g.st > (p.doorAt ?? 0) + (FALL.won - FALL.doors) * 0.6) secured(g);
    },
    things: (g) => {
      const p = g.props;
      if (p.won) return g.st > p.won + 1 ? [need(-64, 14, "Run aboard Seven", 3.4, () => next(g))(g)] : [];
      if (p.boom !== undefined) return g.st - p.boom < FALL.doors ? [] : doorButtons(g, undefined, undefined, () => ((g.props.doorAt = r3(g.st)), heard(g, "dooropen", VAULT.door.x, 5, VAULT.door.z)));
      if (g.st < 1.2) return [];
      return [need(VAULT.trigger.x, VAULT.trigger.z, "Trigger the sun bomb", 2.6, () => {
        // One trigger, one press: whoever is second finds it already pressed.
        if (g.props.boom !== undefined) return;
        g.props.boom = r3(g.st);
        heard(g, "trigger", VAULT.trigger.x, 5, VAULT.trigger.z);
        const k = g.op;
        // From here on it has happened, whatever becomes of the connection.
        if (k) { k.k = (k.k ?? 0) | 4096; if (leadOf(g).save.at) (leadOf(g).save.at = { ...leadOf(g).save.at!, o: { ...k } }), leadOf(g).saves++; }
      })(g)];
    },
  },
};
function clearRuin(g: Sun) {
  const gone = goneFrom(g);
  for (const q of [...g.party, ...g.allies]) if (embedded(q.x, q.z, q.y, 0.3, gone)) { const o = freeSpot(q.x, q.z, q.y, 0.36, gone); if (o) [q.x, q.z] = o; }
}
/** To a place in the shed: by its door, whichever side of the wall they are on. */
const lineTo = (g: Sun, f: Foe, to: At): [number, number][] => {
  const t: [number, number] = [to.x, to.z], l = local(g, f);
  if (inVault(l.x, l.z)) return [t];
  const d = out(g, { x: VAULT.door.x + 0.8, z: VAULT.door.z });
  return [Math.hypot(f.x - d.x, f.z - d.z) < 1.6 ? t : [d.x, d.z]];
};
export { stuckFor, holding as gripOf };
/** What everybody is shown of it. */
export const spireView = (g: Sun): SpireView | null => {
  const s = g.spire;
  if (!s || !g.stage.startsWith("spire")) return null;
  const r = (v: number) => Math.round(v * 100) / 100;
  return { hi: s.hi, lo: s.lo, a: s.a, m: s.m.map((m) => ({ ...m, x: r(m.x), y: r(m.y - P(g).gy), z: r(m.z), h: r(m.h), a: r(m.a), span: r(m.span) })) };
};

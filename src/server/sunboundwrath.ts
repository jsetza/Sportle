/**
 * SUNBOUND, Reenacted: Stormspire over the landing. It decides what is burnt next and who was
 * standing there; and it lets the ships that are left thin out the Crown's lines in return. The
 * places are always where the armies really are and never on top of a player: what is aimed at a
 * player is announced on the ground first, like every other blast (`g.blasts`). Whoever dies of it
 * is settled on the roll, so nobody is counted twice. Numbers: src/shared/sunboundwrath.ts.
 */
import { KNOWN, LOST, WOUNDED, whoIs } from "../shared/sunboundarmy.ts";
import { RAZED } from "../shared/sunboundfleet.ts";
import { BODY, PIT, RISE, midEye, wokenFor } from "../shared/sunboundspire.ts";
import { DOWN, RAIN, RAY, RUN, SALVO, SUN_FLIGHT, TEETH, mouthOf, besideRay, lands, lastRun, onSand, rayAt, razedAt, toothGone, type Strike } from "../shared/sunboundwrath.ts";
import { clamp, forward } from "../shared/sunbound.ts";
import { flight } from "../shared/sunboundflight.ts";
import { landAt } from "../shared/sunboundshore.ts";
import { embedded, freeSpot, goneFrom, walled } from "../shared/sunboundworld.ts";
import { around, settle, shaken, whereIs } from "./sunboundbattle.ts";
import { hurt } from "./sunboundfight.ts";
import { heard, r3 } from "./sunboundhands.ts";
import { P } from "./sunboundsaga.ts";
import { stepBarks } from "./sunboundbarks.ts";
import { event, foeAlive, leadOf, random, standing, type Sun } from "./sunboundstate.ts";

export type Wrath = { a: Strike[]; ids: number; /** When it does something next, when our ships do, and what each of them has done so far. */ due: number; ours: number; runs: number; n: number; m: number; /** Which parts of each have been dealt with. */ done: Map<number, Set<number>> };
export const newWrath = (): Wrath => ({ a: [], ids: 0, due: 0, ours: 0, runs: 0, n: 0, m: 0, done: new Map() });
const state = (g: Sun): Wrath => (leadOf(g).wrath ??= newWrath());
type At = { x: number; z: number };
const far = (g: Sun, x: number, z: number) => Math.min(...standing(g).map((q) => Math.hypot(q.x - P(g).x - x, q.z - P(g).z - z)), 999);
/** How near to a player any of it may be aimed on purpose (m). */
const CLEAR = 8.5;

/** The ground begins to shake. */
export function wake(g: Sun) {
  if (g.props.wake !== undefined) return;
  g.props.wake = r3(g.time);
  const w = state(g);
  w.due = g.time + RISE.fire;
  w.ours = g.time + 2.2;
  w.runs = g.time + 5;
  heard(g, "earthopen", PIT.x, 0, PIT.z);
  event(g, "quake", null, 0.8);
}
/** It has been standing there for a long time already. */
export function awakeSince(g: Sun, soon = 4) {
  g.props.wake = -1;
  g.props.razed = g.op?.z ?? g.props.razed ?? 0;
  const w = state(g);
  w.a = [];
  w.done.clear();
  w.due = g.time + soon;
  w.ours = g.time + 1.5;
  w.runs = g.time + 4;
}
function begin(g: Sun, s: Omit<Strike, "id" | "at">, late = 0) {
  const w = state(g), q: Strike = { ...s, id: ++w.ids, at: r3(g.time + late), p: s.p.map((v) => Math.round(v * 10) / 10) };
  w.a.push(q);
  w.done.set(q.id, new Set());
  return q;
}
/** One more of the hundred is gone, and it is written down at once. */
function raze(g: Sun, n: number) {
  const i = RAZED.indexOf(n as (typeof RAZED)[number]), lead = leadOf(g);
  if (i < 0 || (g.props.razed ?? 0) > i) return;
  g.props.razed = i + 1;
  if (!g.op) return;
  g.op.z = i + 1;
  if (lead.save.at?.m === g.mission) (lead.save.at = { ...lead.save.at, o: { ...g.op } }), lead.saves++;
}
/** Everybody on the roll within `r` of a spot, from the nearest: `share` of them don't get up. */
export function strew(g: Sun, side: 0 | 1, x: number, z: number, r: number, share: number, most = 9): number {
  const a = g.army;
  if (!a) return 0;
  let n = 0;
  for (const id of around(a, side, x, z, r)) {
    if (n >= most) break;
    if (id === KNOWN.tavi || id === KNOWN.bird || id === KNOWN.valech || random(g) > share) continue;
    settle(a, id, random(g) < 0.6 ? LOST : WOUNDED);
    n++;
  }
  if (n && side) for (const c of new Set(around(a, 1, x, z, r * 1.6).map((id) => whoIs(id).company))) if (n > 2) shaken(a, 1, c);
  // Whoever is a fighter of their own just now goes the same way, but for the ones with a name.
  for (const f of side ? g.foes : g.allies) {
    if (f.tag !== "rank" && f.tag !== "cast" || !foeAlive(f) || Math.hypot(f.x - P(g).x - x, f.z - P(g).z - z) > r * 0.7) continue;
    if (f.tag === "cast") { f.hp = Math.max(1, f.hp - 40); continue; }
    if (f.man >= 0) settle(a, f.man, random(g) < 0.6 ? LOST : WOUNDED);
    f.man = -1;
    f.s = "dead";
    f.a = 99;
    n++;
  }
  return n;
}
/** Where one side's people are thickest between `near` and `most` metres of whoever plays, if possible where they are looking. */
function crowd(g: Sun, side: 0 | 1, near: number, most: number): At | null {
  const a = g.army!, up = standing(g), q = up[Math.floor(random(g) * up.length)] ?? g, x = q.x - P(g).x, z = q.z - P(g).z, f = forward(q.yaw);
  const list = around(a, side, x, z, most).filter((_, i) => i % 3 === 0).map((id) => { const w = whereIs(a, id); return { x: w.x - P(g).x, z: w.z - P(g).z }; }).filter((p) => far(g, p.x, p.z) > near);
  if (!list.length) return null;
  const seen = list.filter((p) => ((p.x - x) * f[0] + (p.z - z) * f[2]) / Math.hypot(p.x - x, p.z - z) > 0.45), from = seen.length ? seen : list;
  return from[Math.floor(random(g) * from.length)];
}
/** A few places near one, none on a player. */
function handful(g: Sun, at: At, n: number, wide: number): number[] {
  const p: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = random(g) * 6.283, r = i ? wide * (0.35 + 0.65 * random(g)) : 0, x = at.x + Math.sin(a) * r, z = at.z + Math.cos(a) * r;
    // Nothing is aimed through a roof: what is over a place has to be open sky.
    if (far(g, x, z) > CLEAR && !flight([P(g).x + x, P(g).gy + 60, P(g).z + z + 8], [P(g).x + x, P(g).gy + Math.max(0, landAt(x, z)) + 0.6, P(g).z + z], 0, goneFrom(g), 1).on) p.push(x, z);
  }
  return p;
}
export type Fury = { /** Seconds between one thing and the next. */ every: number; /** One of our ships goes low over them, seconds apart. */ runs?: number; /** The next ship in the list may go from now on. */ ships?: number; /** Our own ships fire on them, seconds apart. */ ours?: number };
/** Nobody of its own is near enough to a spot to be hurt there: Stormspire does not fire on the Crown. */
function theirsClear(g: Sun, x: number, z: number, r: number) {
  return !around(g.army!, 1, x, z, r).length && !g.foes.some((f) => foeAlive(f) && Math.hypot(f.x - P(g).x - x, f.z - P(g).z - z) < r);
}
/** The same for the whole length of the ray. */
const lineClear = (g: Sun, p: readonly number[], r: number) => { const l = Math.hypot(p[2] - p[0], p[3] - p[1]), n = Math.ceil(l / 3); for (let i = 0; i <= n; i++) if (!theirsClear(g, p[0] + ((p[2] - p[0]) * i) / n, p[1] + ((p[3] - p[1]) * i) / n, r)) return false; return true; };
/** Somewhere our people stand and none of theirs do: near whoever plays if there is such a place, or a company of ours further off. */
function mark(g: Sun, r: number): At | null {
  for (let i = 0; i < 7; i++) { const at = crowd(g, 0, 11, i < 5 ? 44 : 80); if (at && theirsClear(g, at.x, at.z, r)) return at; }
  const a = g.army!, up = standing(g), list = a.cos.filter((c) => !c.side && c.n > 3 && c.st < 6 && up.some((q) => Math.hypot(q.x - P(g).x - c.x, q.z - P(g).z - c.z) < 170) && far(g, c.x, c.z) > 12 && theirsClear(g, c.x, c.z, r + 5));
  const c = list[Math.floor(random(g) * list.length)];
  return c ? { x: c.x, z: c.z } : null;
}
/** A company of theirs that can be bombed: there are enough of them left, and none of ours among them. The one most in front of whoever plays. */
function prey(g: Sun, near: number, most: number) {
  const a = g.army!, up = standing(g), q = up[Math.floor(random(g) * up.length)] ?? g, x = q.x - P(g).x, z = q.z - P(g).z, f = forward(q.yaw), left = new Map<number, number>();
  for (const c of a.cos) if (c.side && c.st < 6) left.set(c.front, (left.get(c.front) ?? 0) + c.n);
  let best: (typeof a.cos)[number] | null = null, top = -Infinity;
  for (const c of a.cos) {
    const d = Math.hypot(c.x - x, c.z - z);
    // Some of them have to be left to be fought.
    if (!c.side || c.st > 5 || c.n < 5 || (left.get(c.front) ?? 0) < 45 || d < near || d > most || far(g, c.x, c.z) < near || around(a, 0, c.x, c.z, 9).length) continue;
    const v = ((c.x - x) * f[0] + (c.z - z) * f[2]) / Math.max(1, d) + c.n / 25 - d / 160 + random(g) * 0.5;
    if (v > top) (top = v), (best = c);
  }
  return best;
}
/** Its turn, and theirs. Called by every stage on the shore before the tower walks. */
export function stepWrath(g: Sun, dt: number, f: Fury) {
  const w = state(g), up = wokenFor(g.props, g.stage, g.time);
  if (up === null || !g.army) return;
  if (up < 20) rising(g, up, dt);
  if (!g.reveal || g.reveal.live) {
    if (g.time > w.due && up > RISE.fire - 0.5) next(g, w, f);
    if (f.ours && g.time > w.ours) {
      // On those behind the ones being fought, or where they stand thick by themselves.
      const c = prey(g, 15, 95), at = c ?? crowd(g, 1, 13, 46), p = at ? handful(g, at, 6, 8) : [];
      w.ours = g.time + (p.length ? f.ours * (0.8 + 0.4 * random(g)) : 1.2);
      if (p.length) begin(g, { k: "salvo", warn: SALVO.warn, run: SALVO.gap * 6, p });
    }
    if (f.runs && g.time > w.runs) {
      const c = prey(g, 24, 190);
      w.runs = g.time + (c ? f.runs * (0.8 + 0.4 * random(g)) : 2);
      if (c) {
        // Along their front, from one end of the company through whoever is beside it.
        const a = c.h + (random(g) < 0.5 ? 0 : Math.PI) + (random(g) - 0.5) * 0.7, u = [Math.cos(a), Math.sin(a)], l = ((RUN.n - 1) / 2) * RUN.step, p: number[] = [];
        for (let i = 0; i < RUN.n; i++) p.push(c.x + u[0] * (i * RUN.step - l) + (random(g) - 0.5) * 2.4, c.z + u[1] * (i * RUN.step - l) + (random(g) - 0.5) * 2.4);
        const safe = p.every((_, i) => i % 2 || (far(g, p[i], p[i + 1]) > CLEAR + 3 && !around(g.army!, 0, p[i], p[i + 1], 5).length));
        if (safe) begin(g, { k: "run", warn: RUN.warn, run: RUN.gap * RUN.n + 2.6, p }), heard(g, "divebomb", p[0], 40, p[1]);
        else w.runs = g.time + 0.7;
      }
    }
  }
  for (const s of w.a) work(g, w, s, dt);
  stepBarks(g, w.a);
  if (w.a.some((s) => g.time > s.at + s.warn + s.run + 1.2)) w.a = w.a.filter((s) => g.time <= s.at + s.warn + s.run + 1.2 || (w.done.delete(s.id), false));
}
/** What is heard and felt while it comes up. */
function rising(g: Sun, t: number, dt: number) {
  const at = (n: number) => t >= n && t - dt < n;
  if (at(RISE.head)) heard(g, "towerup", PIT.x, 30, PIT.z), event(g, "quake", null, 1);
  for (const n of [2.3, 3.4, 4.5, 5.7, 6.9]) if (at(n)) event(g, "quake", null, 0.55);
  if (at(RISE.up - 0.2)) heard(g, "towerset", PIT.x, 0, PIT.z), event(g, "quake", null, 1);
  for (const i of [0, 1, 2]) if (at(RISE.arms + 0.75 * i)) heard(g, "armsopen", PIT.x, 220 + 180 * i, PIT.z), event(g, "quake", null, 0.4);
  if (at(RISE.eye)) heard(g, "eyeopen", PIT.x, BODY.mid.y * 5, PIT.z);
}
function next(g: Sun, w: Wrath, f: Fury) {
  const own = g.level === "story" ? 1.3 : g.level === "master" ? 0.82 : 1, wait = (k: number) => (w.due = g.time + f.every * k * own * (0.85 + 0.3 * random(g)));
  const i = g.props.razed ?? 0, ship = i < Math.min(RAZED.length, f.ships ?? 0) && !w.a.some((s) => s.n) ? razedAt(i) : null, turn = w.n++;
  if (ship && (turn % 3 === 0 || !turn)) {
    if (!onSand(ship.n)) { begin(g, { k: "down", warn: DOWN.warn, run: DOWN.run, p: [0, 0], n: ship.n }); return void wait(1); }
    if (far(g, ship.x, ship.z) > 14) {
      // Along the sand, through whoever is there, and into her side.
      const a = Math.atan2(PIT.x - ship.x, PIT.z - ship.z) + (random(g) - 0.5) * 0.9, l = 30, p = [ship.x + Math.sin(a) * l, ship.z + Math.cos(a) * l, ship.x, ship.z];
      if (lineClear(g, p, RAY.kill + 1) && standing(g).every((q) => besideRay(p, q.x - P(g).x, q.z - P(g).z).off > CLEAR)) { begin(g, { k: "ray", warn: RAY.warn, run: RAY.run, p, n: ship.n }); heard(g, "raygather", ...midEye(0)); return void wait(1.1); }
    }
  }
  // Now and then it is you: out in the open, with nobody of theirs beside you, and time to get out from under it.
  if (turn % 4 === 3 && g.level !== "story") {
    const q = standing(g).find((o) => theirsClear(g, o.x - P(g).x, o.z - P(g).z, RAIN.kill + 2.5));
    if (q) {
      const f = [Math.sin(q.yaw), -Math.cos(q.yaw)], x = q.x - P(g).x, z = q.z - P(g).z, p = [x, z, x + f[0] * 4.6 + f[1] * 1.6, z + f[1] * 4.6 - f[0] * 1.6, x - f[1] * 4.4, z + f[0] * 4.4].filter((_, i, l) => { const k = i - (i % 2); return theirsClear(g, l[k], l[k + 1], RAIN.kill) && !flight([P(g).x + l[k], P(g).gy + 60, P(g).z + l[k + 1] + 8], [P(g).x + l[k], P(g).gy + Math.max(0, landAt(l[k], l[k + 1])) + 0.6, P(g).z + l[k + 1]], 0, goneFrom(g), 1).on; });
      if (p.length) { begin(g, { k: "rain", warn: RAIN.warn + 0.4, run: RAIN.gap * 3, p }); heard(g, "intake", PIT.x, 160, PIT.z); return void wait(1.1); }
    }
  }
  const at = mark(g, RAIN.kill + 2);
  if (!at) return void (w.due = g.time + 0.8);
  if (turn % 2) {
    const a = random(g) * 6.283, l = 13 + 8 * random(g), p = [at.x - Math.sin(a) * l, at.z - Math.cos(a) * l, at.x + Math.sin(a) * l, at.z + Math.cos(a) * l];
    if (lineClear(g, p, RAY.kill + 1.4) && standing(g).every((q) => besideRay(p, q.x - P(g).x, q.z - P(g).z).off > CLEAR)) { begin(g, { k: "ray", warn: RAY.warn, run: RAY.run, p }); heard(g, "raygather", ...midEye(0)); return void wait(1); }
  }
  const all = handful(g, at, 7, 9), p = all.filter((_, i) => { const k = i - (i % 2); return theirsClear(g, all[k], all[k + 1], RAIN.kill + 1.2); });
  if (p.length) begin(g, { k: "rain", warn: RAIN.warn, run: (RAIN.gap * p.length) / 2, p }), heard(g, "intake", PIT.x, 160, PIT.z);
  wait(1);
}
/** What of a strike is happening in this very tick. */
function work(g: Sun, w: Wrath, s: Strike, dt: number) {
  const t = g.time - s.at, done = w.done.get(s.id) ?? w.done.set(s.id, new Set()).get(s.id)!, once = (n: number) => !done.has(n) && !!done.add(n);
  if (s.k === "ray") {
    const now = rayAt(s, g.time);
    if (t >= s.warn && once(-1)) heard(g, "rayfire", s.p[0], 4, s.p[1]), event(g, "quake", null, 0.35);
    if (now) {
      const step = Math.floor(now.u * 9);
      const eye = midEye(Math.atan2(now.x - PIT.x, now.z - PIT.z)), met = once(step) ? flight([P(g).x + eye[0], P(g).gy + eye[1], P(g).z + eye[2]], [P(g).x + now.x, P(g).gy + Math.max(0, landAt(now.x, now.z)) + 0.8, P(g).z + now.z], 0, goneFrom(g), 1) : null;
      if (met && (met.u > 0.985 || met.on === "sand")) strew(g, 0, now.x, now.z, RAY.kill, 0.75, 5), crack(g, now.x, now.z, RAY.half + 1);
      for (const q of standing(g)) {
        const x = q.x - P(g).x, z = q.z - P(g).z;
        if (done.has(100 + q.seat) || Math.hypot(x - now.x, z - now.z) > RAY.half + 0.4) continue;
        done.add(100 + q.seat);
        const e = midEye(Math.atan2(now.x - PIT.x, now.z - PIT.z));
        if (walled(P(g).x + e[0], P(g).gy + e[1], P(g).z + e[2], q.x, q.y + 1.1, q.z, goneFrom(g)) || (q.dodge && q.dodge.t < q.dodge.safe + 0.1)) continue;
        q.stun = Math.max(q.stun, 0.3);
        hurt(q, RAY.harm, { x: P(g).x + now.x, z: P(g).z + now.z });
      }
    }
    if (s.n && t >= s.warn + s.run && once(-2)) {
      const at = razedAt(RAZED.indexOf(s.n as (typeof RAZED)[number]))!;
      raze(g, s.n);
      strew(g, 0, at.x, at.z, 15, 0.7, 14);
      heard(g, "shipburst", at.x, 6, at.z);
      event(g, "quake", null, 1);
    }
    return;
  }
  if (s.k === "down") {
    if (t >= s.warn && once(-1)) raze(g, s.n!), heard(g, "airkill", ...lastRun(s.n!, s.warn).p), event(g, "quake", null, 0.3);
    if (t >= s.warn && lastRun(s.n!, t).down && once(-2)) { const p = lastRun(s.n!, t).p; heard(g, "shipburst", p[0], 4, p[2]), event(g, "quake", null, 0.5); }
    return;
  }
  const ours = s.k === "salvo" || s.k === "run";
  if (s.k === "rain" && t >= s.warn - SUN_FLIGHT && once(-3)) heard(g, "armfire", ...mouthOf(s, 0));
  for (let i = 0; i < s.p.length / 2; i++) {
    if (t < lands(s, i) || !once(i)) continue;
    const x = s.p[i * 2], z = s.p[i * 2 + 1], d = far(g, x, z);
    heard(g, ours ? "shellburst" : "sunburst", x, 1, z);
    if (d < 45) event(g, "quake", null, clamp(0.75 - d / 60, 0.1, 0.6));
    if (ours) strew(g, 1, x, z, s.k === "run" ? RUN.kill : SALVO.kill, 0.85, 7);
    else strew(g, 0, x, z, RAIN.kill, 0.7, 5);
    crack(g, x, z, 3.2);
    if (!ours) for (const q of standing(g)) {
      const e = Math.hypot(q.x - P(g).x - x, q.z - P(g).z - z);
      if (e > RAIN.r + 0.6 || (q.dodge && q.dodge.t < q.dodge.safe)) continue;
      q.stun = Math.max(q.stun, 0.25);
      hurt(q, RAIN.harm * (e < 1.6 ? 1 : 0.6), { x: P(g).x + x, z: P(g).z + z });
    }
  }
}
/** Stone near a blast doesn't stay whole. Nobody is left standing inside what it turned into. */
export function crack(g: Sun, x: number, z: number, r: number) {
  let any = false;
  TEETH.forEach(([tx, tz], i) => {
    if (toothGone(g.props, i) || Math.hypot(tx - x, tz - z) > r + 1.4) return;
    g.props.teeth = (g.props.teeth ?? 0) | (1 << i);
    any = true;
    heard(g, "breakup", tx, 1, tz);
  });
  if (!any) return;
  const gone = goneFrom(g);
  for (const q of [...g.party, ...g.allies, ...g.foes]) if (embedded(q.x, q.z, q.y, 0.3, gone)) { const o = freeSpot(q.x, q.z, q.y, 0.36, gone); if (o) [q.x, q.z] = o; }
}
/**
 * Enemies near a player whom nobody has picked out as an opponent don't wait about: the friends round
 * them deal with them, one every little while. What is left for a player is the ones in front of them.
 */
export function thin(g: Sun) {
  const a = g.army;
  if (!a || a.tick % 24) return;
  for (const q of standing(g)) {
    const x = q.x - P(g).x, z = q.z - P(g).z, list = around(a, 1, x, z, 17);
    if (list.length < 3 || random(g) > 0.3 + 0.05 * list.length) continue;
    const id = list[Math.floor(random(g) * Math.min(6, list.length))];
    if (id === KNOWN.valech) continue;
    settle(a, id, random(g) < 0.55 ? LOST : WOUNDED);
    // And now and then one of theirs gets there first.
    if (random(g) < 0.5) { const mine = around(a, 0, x, z, 20); if (mine.length > 6) { const m = mine[Math.floor(random(g) * mine.length)]; if (m !== KNOWN.tavi && m !== KNOWN.bird) settle(a, m, random(g) < 0.5 ? LOST : WOUNDED); } }
  }
}
export const wrathView = (g: Sun): Strike[] | undefined => (g.wrath?.a.length && g.mission.startsWith("r_") ? g.wrath.a : undefined);

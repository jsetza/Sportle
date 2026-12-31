/**
 * SUNBOUND: the second half of the campaign. Twelve missions from the Black Storm to the Meridian
 * Throne, each built on one idea of its own: wind, silence, a hauler, a siege, a clock, hammers,
 * a tide, names, a ring's rules, no weight, a fall, and three locked doors.
 */
import { clamp, forward, lerp, smooth, yawTo, type FoeKind } from "../shared/sunbound.ts";
import {
  BARS, BELLOWS, BELLS, COURT, DAIS, DOORS, ENGINES, GUST, HAMMER, HAMMERS, HAUL, HELM, HOLLOW, LEAPS, MASTS, NAMES, PIPES, PIT, PITS, RELAYS, RIBS, RING, ROAD_LENGTH, SANCTUM, SHARDS, STEPS, TERRACES, VALVES, WALK_LENGTH, WINCHES,
  calmLeft, dryFor, gustAt, hammerAt, roadPoint, seaAt, walkPoint, MOON,
  LANDING,
} from "../shared/sunboundplaces.ts";
import { DAWN, DAWN_START, DAWN_STEPS, endingId, type Ending } from "../shared/sunbounddawn.ts";
import { ground, pathTo, standOf, type Stand, goneFrom } from "../shared/sunboundworld.ts";
import { missionOf } from "../shared/sunboundstory.ts";
import { breakFoe, die, fell, hurt } from "./sunboundfight.ts";
import { at, next, put, sledFrom, stepSled, type Scene } from "./sunboundmission.ts";
import { longer } from "./sunboundcallbacks.ts";
import { talk } from "../shared/sunboundscript.ts";
import { ask, duel, lifts, muster, type Ask } from "./sunboundscenes.ts";
import { aimDoor, doorButtons } from "./sunbounddoors.ts";
import { SPECS, converse, event, foeAlive, gapTo, nearest, quiet, say, showCard, spawn, standing, type Foe, type Sun } from "./sunboundstate.ts";

// ——— what every place shares ———
export const P = (g: Sun): Stand => standOf(g.mission)!;
export type Spot = { x: number; z: number };
/** From a place's own numbers to the world's. */
export const out = (g: Sun, q: Spot): Spot => ({ x: P(g).x + q.x, z: P(g).z + q.z });
export const from = (g: Sun, p: Sun, q: Spot) => Math.hypot(p.x - P(g).x - q.x, p.z - P(g).z - q.z);
/** How close the nearest of us is to a spot. */
export const close = (g: Sun, q: Spot) => Math.min(...(standing(g).length ? standing(g) : [g]).map((p) => from(g, p, q)));
export const aim = (g: Sun, q: Spot, n = "") => Object.assign(g.goal!, out(g, q), { n });
export const put2 = (g: Sun, x: number, z: number, yaw = 0, y = 3.3) => put(g, P(g).x + x, P(g).z + z, yaw, P(g).gy + y);
/** Someone who can be cut, shot or picked up, in a place's own numbers. */
export const need = (x: number, z: number, t: string, r: number, go: () => void) => (g: Sun) => {
  const o = out(g, { x, z });
  return { x: o.x, z: o.z, y: ground(o.x, o.z, P(g).gy + 3.3) + 1, t, r, go };
};
export type Cast = [FoeKind, number, number, Partial<Foe>?][];
export function bringIn(g: Sun, list: Cast, seen = true) {
  const p = P(g);
  return list.map(([k, x, z, o]) => {
    const n = nearest(g, p.x + x, p.z + z);
    return spawn(g, k, p.x + x, p.z + z, { h: yawTo(p.x + x, p.z + z, n.x, n.z), y: p.gy + 3.3, seen, notice: seen ? 1 : 0, s: seen ? "chase" : "patrol", tag: "w", ...o, route: (o?.route ?? []).map(([a, b]) => [p.x + a, p.z + b]) });
  });
}
export const alive = (g: Sun, tag?: string) => g.foes.filter((f) => foeAlive(f) && (!tag || f.tag === tag)).length;
/** Bands that arrive one after another, each when the last is nearly spent. True once all are down. */
export function bands(g: Sun, list: Cast[], key = "band", spare = 1, where?: () => Spot) {
  const i = g.props[key] ?? 0;
  if (i < list.length && alive(g) <= (i ? spare : 0) && g.st > (g.props[key + "At"] ?? 0)) {
    g.props[key] = i + 1;
    g.props[key + "At"] = g.st + 2.5;
    const o = where?.() ?? { x: 0, z: 0 };
    bringIn(g, list[i].map(([k, x, z, q]) => [k, x + o.x, z + o.z, q]));
    if (i) event(g, "alarm", null, 0.5, "far");
    return false;
  }
  return i >= list.length && !alive(g);
}
/** Dark, a breath, and on. */
export function leave(g: Sun, line?: string) {
  if (!g.props.leaving) {
    g.props.leaving = g.st || 0.01;
    if (line) say(g, line, 4.5);
  }
  const t = g.st - g.props.leaving;
  g.fade = smooth(0.6, 2.4, t);
  if (t > 2.9) next(g);
}
/** What earlier stages have already done, for anyone who begins later. */
export function already(g: Sun, stage: string, ids: string[]) {
  if (at(g, g.stage) > at(g, stage)) for (const id of ids) g.props[id] = 1;
}
export const count = (g: Sun, list: { id: string }[]) => list.filter((o) => g.props[o.id]).length;
export const leftOf = <T extends Spot & { id: string }>(g: Sun, list: T[]) => list.filter((o) => !g.props[o.id]).sort((a, b) => from(g, g, a) - from(g, g, b));
type Base = { tod: number; start: [number, number, number, number?]; keep?: (g: Sun) => void; card?: boolean; hp?: boolean; hush?: boolean };
/** Every stage opens the same way: the light, the ground under your feet, what was already done. */
export function open(b: Base, more?: (g: Sun, resumed: boolean) => void): Scene["enter"] {
  return (g, resumed) => {
    const first = at(g, g.stage) === 0;
    g.mode = "walk";
    g.tod = b.tod;
    g.arena = null;
    g.hush = !!b.hush;
    for (const k of ["leaving", "sworn", "answer", "band", "bandAt", "yield", "yieldAt", "asking", "told", "landing"]) delete g.props[k];
    b.keep?.(g);
    if (resumed || first) {
      put2(g, ...b.start);
      g.fade = 1;
    }
    if (b.hp) g.hp = 100;
    if (first) showCard(g, missionOf(g.mission)!.place, 6);
    more?.(g, resumed);
  };
}
function bossIn(g: Sun, k: FoeKind, ring: { x: number; z: number; r: number }, x: number, z: number, card: string[], o: Partial<Foe> = {}) {
  g.arena = { ...out(g, ring), r: ring.r };
  g.hp = 100;
  bringIn(g, [[k, x, z, { s: "idle", seen: false, notice: 0, tag: "boss", vAt: g.time, ...o }]], false);
  showCard(g, card, 4.5);
  event(g, "roar", null, 0.6, k);
}
/** The end of a duel with someone who gives up. */
function yields(g: Sun, line: string, wait = 3.6) {
  if (!g.props.yield) return;
  g.props.yieldAt ??= g.st;
  if (g.st - g.props.yieldAt < 0.05) say(g, line, 4);
  for (const f of g.foes) if (foeAlive(f) && f.tag !== "boss") fell(g, f);
  if (g.st - g.props.yieldAt > wait) next(g);
}
/** Someone on their knees, waiting to hear. */
function kneels(g: Sun, k: FoeKind, x: number, z: number) {
  g.props.yield = 1;
  const f = g.foes.find((q) => q.k === k) ?? bringIn(g, [[k, x, z]])[0];
  Object.assign(f, { s: "broken", span: 1e6, hp: 1, seen: true, notice: 1, tag: "boss" });
  g.foes = [f];
}
/** `first`: what is said before the question; `then`: what is said once it is answered. */
const asks = (c: Ask, o: { first?: string; from?: number; then?: string } = {}): Scene["step"] => (g) => {
  const f = g.foes.find((q) => q.tag === "boss");
  if (f) Object.assign(g.goal!, { x: f.x, z: f.z, n: "" });
  const first = o.first && talk(o.first, g.save).length > 0;
  if (first && !g.props.asking && g.st > (o.from ?? 0.6)) (g.props.asking = 1), converse(g, o.first!);
  if (g.st < 2.2 || (first && !g.choice && !g.props.sworn && !(g.props.asking && quiet(g)))) return;
  const t = ask(g, c);
  if (t && o.then && !g.props.told) (g.props.told = 1), converse(g, o.then, 5);
  if (t > 6 && (g.props.leaving || !o.then || quiet(g))) leave(g);
};
/** Mercy travels, and so does the lack of it. */
const band2 = (g: Sun, n: number, x: number, z: number) => {
  for (let i = 0; i < n; i++) {
    const o = out(g, { x: x + 2.6 * (i - (n - 1) / 2), z: z + 2 + (i % 2) * 1.6 });
    spawn(g, "ally", o.x, o.z, { h: 0, s: "idle", y: P(g).gy + 3.3, phase: 1 + (i % 2) });
  }
};

// ——— the player, held to the place ———
const SAFE = new WeakMap<Sun, [number, number, number]>();
/** Off the edge of a deck or a shard: it costs you, and you begin again from where you last stood well. */
export function caught(g: Sun) {
  const p = standOf(g.mission);
  if (!p?.up || g.mode !== "walk") return;
  const ok = (x: number, z: number) => ground(x, z, g.y + 0.6) > g.y - 1;
  if (g.floor && g.y > p.gy - 1) {
    if (ok(g.x + 1.3, g.z) && ok(g.x - 1.3, g.z) && ok(g.x, g.z + 1.3) && ok(g.x, g.z - 1.3)) SAFE.set(g, [g.x, g.z, g.y]);
    return;
  }
  if (g.y > p.gy - 9) return;
  const s = SAFE.get(g) ?? [g.x, g.z, p.gy];
  g.x = s[0];
  g.z = s[1];
  g.y = ground(s[0], s[1], s[2] + 0.6);
  g.vx = g.vy = g.vz = 0;
  g.floor = true;
  g.dodge = null;
  event(g, "impact", null, 0.5, "land");
  hurt(g, 16);
  if (g.hp > 0 && !g.sub) say(g, g.mission === "moon" ? "The dust lets go of you slowly. Back to the last stone." : "A tether line catches. Back onto the deck.", 3);
}
/** Water to the knees slows; to the chest, it holds. */
export function wade(g: Sun) {
  const p = standOf("tide")!,
    d = p.gy + seaAt(g.time) - g.y;
  return clamp(1 - d * 0.42, 0.42, 1);
}
/** In the lee of a slab: something solid just to the north. */
export function sheltered(p: Stand, x: number, z: number) {
  return RIBS.some(([rx, rz, w]) => Math.abs(x - p.x - rx) < w / 2 + 0.3 && z - p.z > rz && z - p.z < rz + 5.8);
}
/** Seconds a blow of the storm has been felt, and the breath spent under water, for each of us. */
const TICK = new WeakMap<Sun, number>();
/** What the place itself does to whoever is in it. */
export function stepSaga(g: Sun, dt: number) {
  const p = standOf(g.mission);
  if (!p || g.phase !== "play") return;
  for (const s of g.party) {
    if (s.down || s.away || g.mode !== "walk") continue;
    // Nobody walks out of the story.
    const [w, e, n, so] = p.walk ?? [-p.hw - 3, p.hw + 3, -p.hd - 3, p.hd + 3];
    s.x = clamp(s.x, p.x + w, p.x + e);
    s.z = clamp(s.z, p.z + n, p.z + so);
    if (g.mission === "tempest" && !g.props.calmed) blown(g, s, p, dt);
    if (g.mission === "furnace") {
      HAMMERS.forEach((h, i) => {
        const was = hammerAt(i, g.time - dt).left,
          now = hammerAt(i, g.time).left;
        if (now <= was) return;
        if (s === g && from(g, s, { x: 0, z: h.z }) < 60) event(g, "impact", [p.x, p.gy, p.z + h.z], 0.7, "hammer");
        if (Math.abs(s.x - p.x) < 5 && Math.abs(s.z - p.z - h.z) < HAMMER.d / 2 && s.y < p.gy + 1) {
          hurt(s, HAMMER.harm);
          s.vz = 7;
          s.stun = Math.max(s.stun, 0.5);
        }
      });
    }
    if (g.mission === "tide") {
      const deep = p.gy + seaAt(g.time) - s.y;
      s.lit = deep > 1.5;
      s.burn = clamp(s.burn + (deep > 1.5 ? dt / 7 : -dt / 2), 0, 1);
      if (s.burn >= 1 && tick(s, dt, 0.7)) hurt(s, 11);
    }
  }
}
/** The wind is on somebody this moment, with nothing in front of them. */
export const blownAbout = (g: Sun) => { const p = standOf(g.mission)!; return gustAt(g.time) >= 1 && !sheltered(p, g.x, g.z) && Math.hypot(g.x - p.x - HOLLOW.x, g.z - p.z - HOLLOW.z) >= HOLLOW.r; };
const tick = (s: Sun, dt: number, every: number) => {
  const t = (TICK.get(s) ?? 0) + dt;
  TICK.set(s, t > every ? 0 : t);
  return t > every;
};
function blown(g: Sun, s: Sun, p: Stand, dt: number) {
  const safe = sheltered(p, s.x, s.z) || Math.hypot(s.x - p.x - HOLLOW.x, s.z - p.z - HOLLOW.z) < HOLLOW.r;
  if (safe || gustAt(g.time) < 1) return;
  const set = s.guard || s.cinema;
  s.vz += (set ? 0 : 34) * dt;
  if (s.guard) s.sta = Math.max(0, s.sta - 16 * dt);
  if (tick(s, dt, 0.6) && !(s.guard && s.sta > 1)) {
    hurt(s, s.cinema ? 3 : 6);
    if (!g.props.hintLee) {
      g.props.hintLee = 1;
      say(g, "Get behind something, or brace the sword and hold.", 4);
    }
  }
}

// ——— finding the way, for one-handed play ———
type Way = { x: number; z: number; run: boolean; hold?: boolean; jump?: boolean };
const lee = (p: Stand, [x, z]: readonly [number, number, number]) => ({ x: p.x + x, z: p.z + z + 2 });
export const shardAt = (p: Stand, x: number, z: number) => SHARDS.findIndex(([sx, sz, w, d]) => Math.abs(x - p.x - sx) <= w / 2 + 0.3 && Math.abs(z - p.z - sz) <= d / 2 + 0.3);
/** Which shard to leap to next on the way to another. */
export function leapTo(a: number, b: number) {
  const back = new Map([[b, b]]),
    list = [b];
  for (const c of list) for (const [i, j] of LEAPS) for (const [u, v] of [[i, j], [j, i]]) if (u === c && !back.has(v)) (back.set(v, c), list.push(v));
  return back.get(a) ?? b;
}
/** How to get to the goal without being blown, crushed, drowned or dropped. Null: there is nothing to add. */
export function sagaWish(g: Sun, to: Spot | null = g.goal): Way | null {
  const p = standOf(g.mission);
  if (!p || !to || g.mode !== "walk") return null;
  if (g.arena && g.foes.some((f) => f.tag === "boss" && foeAlive(f))) return { x: g.x, z: g.z, run: false, hold: true };
  const stay: Way = { x: g.x, z: g.z, run: false, hold: true },
    walk = (x: number, z: number, run = true): Way => {
      const [wx, wz] = pathTo(g.mission, g.x, g.y, g.z, x, z, goneFrom(g));
      return { x: wx, z: wz, run: run && g.sta > 12 };
    },
    far = Math.hypot(to.x - g.x, to.z - g.z);
  if (g.mission === "tempest" && !g.props.calmed) {
    const left = calmLeft(g.time) - 0.4,
      safe = sheltered(p, g.x, g.z),
      pace = g.sta > 30 ? 5 : 3.2;
    if (Math.hypot(g.x - p.x - HOLLOW.x, g.z - p.z - HOLLOW.z) < HOLLOW.r) return walk(to.x, to.z);
    if (left <= 0) {
      if (safe) return stay;
      // Caught in the open: whatever is closest, not where they happen to stand.
      const q = RIBS.map((r) => lee(p, r)).sort((a, b) => Math.hypot(a.x - g.x, a.z - g.z) - Math.hypot(b.x - g.x, b.z - g.z))[0];
      return walk(q.x, q.z);
    }
    if (far < left * pace * 0.75) return walk(to.x, to.z);
    const spots = RIBS.map((r) => lee(p, r)).map((q) => ({ ...q, d: Math.hypot(q.x - g.x, q.z - g.z), e: Math.hypot(q.x - to.x, q.z - to.z) }));
    // As far on as this calm allows; out in the open with too little of it, whatever is closest.
    // The whole way is thought of, not only what is nearer: from the furthest rib the way on begins by going back.
    const hop = (GUST.calm - 0.4) * 5 * 0.85, on = spots.map((q) => (q.e < hop * 0.88 ? q.e : Infinity));
    for (let again = true; again; ) {
      again = false;
      spots.forEach((a, i) => spots.forEach((b, j) => {
        const l = Math.hypot(a.x - b.x, a.z - b.z);
        // Each stop costs a blow to wait through.
        if (l < hop && on[j] + l + 12 < on[i] - 1e-6) (on[i] = on[j] + l + 12), (again = true);
      }));
    }
    const here = Math.min(Infinity, ...on.filter((_, i) => spots[i].d <= 3)),
      n = spots.map((q, i) => ({ ...q, on: on[i] })).filter((q) => q.d > 2 && q.d < left * pace * 0.85 && (Number.isFinite(q.on) ? q.on < here - 2 || !safe : q.e < far - 2)).sort((a, b) => a.on + a.d - b.on - b.d || a.e - b.e)[0];
    if (!safe) {
      const q = n ?? spots.sort((a, b) => a.d - b.d)[0];
      return walk(q.x, q.z);
    }
    // A long calm is worth waiting for.
    return n && (left > GUST.calm * 0.6 || g.vx ** 2 + g.vz ** 2 > 4) ? walk(n.x, n.z) : stay;
  }
  if (g.mission === "furnace" && g.z - p.z > 26) {
    const z = g.z - p.z,
      i = HAMMERS.findIndex((h) => z > h.z + 2.4 && z < h.z + 5.2);
    if (i >= 0) {
      const h = hammerAt(i, g.time);
      if (h.up < 0.25 || h.left < 2) return stay;
    }
    return walk(to.x, to.z);
  }
  if (g.mission === "tide") {
    const y = g.y - p.gy,
      near = pathTo(g.mission, g.x, g.y, g.z, to.x, to.z, goneFrom(g)),
      dry = dryFor(g.time, 1.1);
    if (y > 2.6) {
      // Leave high ground only with time to reach the next.
      const down = ground(near[0], near[1], g.y) < p.gy + 2.4 || far > 9;
      return down && dry < Math.min(9, 2 + far / 4.5) ? stay : walk(to.x, to.z);
    }
    if (dry > 2.5) return walk(to.x, to.z);
    const t = [...TERRACES, [SANCTUM.x, SANCTUM.z + 4, 34, 32] as const].map(([x, z]) => ({ x: p.x + x, z: p.z + z })).sort((a, b) => Math.hypot(a.x - g.x, a.z - g.z) - Math.hypot(b.x - g.x, b.z - g.z))[0];
    return walk(t.x, t.z);
  }
  if (g.mission === "moon") {
    const a = shardAt(p, g.x, g.z),
      b = shardAt(p, to.x, to.z);
    if (!g.floor) {
      // Steer for the stone this leap comes down nearest to.
      const t = Math.max(0, (g.vy + Math.sqrt(Math.max(0, g.vy ** 2 + 2 * MOON.gravity * (g.y - p.gy - 0.7)))) / MOON.gravity),
        q = SHARDS.map(([x, z, w, d]) => ({ x: p.x + x, z: p.z + z, d: Math.max(Math.abs(g.x + g.vx * t - p.x - x) - w / 2, Math.abs(g.z + g.vz * t - p.z - z) - d / 2) })).sort((m, n) => m.d - n.d)[0];
      return { x: q.x, z: q.z, run: false };
    }
    if (a < 0 || b < 0 || a === b) return walk(to.x, to.z, false);
    const n = SHARDS[leapTo(a, b)],
      s = SHARDS[a],
      dx = n[0] - s[0],
      dz = n[1] - s[1],
      // Where the straight way from middle to middle leaves this shard.
      k = Math.min((s[2] / 2 - 0.6) / (Math.abs(dx) || 1e-6), (s[3] / 2 - 0.6) / (Math.abs(dz) || 1e-6)),
      e = { x: p.x + s[0] + dx * k, z: p.z + s[1] + dz * k };
    if (Math.hypot(e.x - g.x, e.z - g.z) > 0.8) return walk(e.x, e.z, false);
    return { x: p.x + n[0], z: p.z + n[1], run: false, jump: g.floor };
  }
  if (g.mission === "caravan" && g.props.haul !== undefined && far < 2.4) return stay;
  return walk(to.x, to.z, far > 14 && !g.hush);
}

// ——— things to cut ———
export type Cut = { id: string; x: number; y: number; z: number; half: number; r: number; line: number | null; go?: () => void; stab?: boolean };
const CUTS: Record<string, (g: Sun) => (Spot & { id: string; line?: number; r?: number; go?: () => void })[]> = {
  "tempest.masts": () => MASTS.map((m) => ({ ...m, r: 1.1 })),
  "tempest.hollow": (g) => (g.props.bare ? [{ id: "heart", ...HOLLOW, r: 1 }] : []),
  "caravan.haul": () => BARS.map((b) => ({ id: b.id, ...roadPoint(b.s), r: 1.3 })),
  "fleet.engines": () => ENGINES.map((e) => ({ ...e, r: 1 })),
  "furnace.bellows": () => BELLOWS.map((b) => ({ ...b, r: 0.9 })),
  "furnace.king": (g) => PIPES.filter((q) => !g.props[q.id]).map((q) => ({ ...q, r: 0.9, go: () => quench(g, q) })),
  "garden.names": (g) => NAMES.filter((n) => !g.props[n.id]).map((n) => ({ ...n, r: 1, go: () => named(g, n) })),
  "moon.relays": () => RELAYS.map((r) => ({ ...r, r: 1 })),
};
const LAMPED: ReadonlySet<string> = new Set(["sleeping"]);
export function sagaCuts(g: Sun): Cut[] {
  const p = standOf(g.mission);
  if (!p) return [];
  const list = [...(CUTS[g.mission + "." + g.stage]?.(g) ?? []), ...(LAMPED.has(g.mission) ? p.lamps.map(([x, z], i) => ({ id: "lamp" + i, x, z, r: 0.5 })) : [])];
  return list.map((c: Spot & { id: string; line?: number; r?: number; go?: () => void }) => {
    const x = p.x + c.x,
      z = p.z + c.z;
    return { id: c.id, x, z, y: ground(x, z, p.gy + 3.3), half: 0, r: c.r ?? 0.8, line: c.line ?? null, go: c.go };
  });
}
/** The next thing on a list: point at it, and say what to do once it is in reach. */
function toCut(g: Sun, list: (Spot & { id: string })[], t: string) {
  const left = leftOf(g, list);
  if (left.length) {
    aim(g, left[0], count(g, list) + " of " + list.length);
    if (from(g, g, left[0]) < 3.6) g.prompt = { ...out(g, left[0]), y: g.y + 1.5, t, act: "slash" };
  }
  return left.length;
}

// ——— The Furnace King's one weakness ———
function quench(g: Sun, q: { id: string; x: number; z: number }) {
  const f = g.foes.find((o) => o.k === "furnace" && foeAlive(o)),
    o = out(g, q);
  g.props[q.id + "At"] = g.st;
  event(g, "impact", [o.x, P(g).gy + 2, o.z], 1, "steam");
  if (!f || Math.hypot(f.x - o.x, f.z - o.z) > 8.5) return say(g, "Steam, and nobody in it. Draw him closer first.", 3);
  g.props.quenched = g.time + 9;
  breakFoe(g, f, 4.4);
  say(g, "Black iron. Now it cuts!", 3);
}
// ——— The names, in the order they were lost ———
function named(g: Sun, n: (typeof NAMES)[number]) {
  const k = g.props.spoken ?? 0;
  if (n.order === k) {
    g.props.spoken = k + 1;
    say(g, n.who + ".", 4.4);
    // For a moment, an ordinary sound from that day. Written as well as heard.
    const o = out(g, n);
    event(g, "cue", [o.x, P(g).gy + 1.6, o.z], 1, ["keys", "pins", "dough", "stool", "breath"][n.order]);
    g.queue.push({ t: g.time + 4.6, s: ["Keys, on a ring.", "Hinge pins, dropped into a tin.", "Dough, on a board.", "Three of them, arguing over a stool.", "One long breath."][n.order] });
    return;
  }
  for (const o of NAMES) delete g.props[o.id];
  // The cut that was just made is written after this returns, so it is taken back on the next step.
  g.props.unsay = 1;
  g.props.spoken = 0;
  say(g, "The mist closes over it. Not in that order. Listen again.", 4);
  bringIn(g, [["stalker", n.x + 7, n.z + 6]]);
}

const VERDICT: Ask = {
  id: "governor", q: "Oren Vashkar kneels in his own yard.", a: "Hand him to the wells", an: "Let the people he taxed decide. Veyra will stand with you.", b: "End it here", bn: "No trial, no doubt. The Throne will be afraid, and so will others.",
  values: ["trial", "blade"], said: ["GOVERNOR VASHKAR: To them? No. No, finish it yourself!", "Nobody in the yard cheers. Nobody looks away either."],
};
const LANTERNS: Ask = {
  id: "names", q: "Five names, and you are the only one left who knows them.", a: "Keep them", an: "Carry them. The Hollow Sun goes on, as one person.", b: "Let them go", bn: "Set the lanterns on the water. They were people before they were an order.",
  values: ["keep", "release"], said: ["Aru. Joren. Sena. The children. Teo. …I have you.", "Go on, then. All of you. I will be along."],
};
const TEACHER: Ask = {
  id: "teacher", q: "Ilsabet Orrin puts down her sword.", a: "Let her live", an: "She knows the hall, the doors, and what the Sovereign is afraid of.", b: "Finish it", bn: "For everyone behind those doors.",
  values: ["spare", "end"], said: ["ILSABET ORRIN: That is a harder cut than any I taught you.", "ILSABET ORRIN: …Good. That was clean."],
};
const CROWN: Ask = {
  id: "crown", q: "The Meridian Throne is empty.", a: "Break it", an: "Nobody sits there again.", b: "Sit down", bn: "Someone must hold five worlds together. It could be you.",
  values: ["break", "take"], said: ["The gold is thin. There is only stone under it.", "It is colder than you would think."],
};
const PEOPLE: Ask = {
  id: "people", q: "Five worlds are listening. What do you tell them?", a: "Choose for yourselves", an: "Every world its own way, even the wrong one.", b: "Follow me", bn: "One light, one road, and you ahead of them on it.",
  values: ["free", "bind"], said: ["For a while nobody answers. Then everybody does.", "They kneel. You did not ask them to. You did not tell them not to."],
};
/** How it ends, from the last two answers. */
export const endingOf = (crown?: string, people?: string): [string, string] =>
  crown === "take"
    ? people === "bind" ? ["THE NEW SUN", "One throne, one law, one blade. The worlds are quiet again."] : ["THE CROWNED EXILE", "You hold the chair so that no one worse can. Every morning you ask if that is still true."]
    : people === "bind" ? ["THE HOLLOW FLAME", "No throne. A path, and thousands who walk it because you did."] : ["THE OPEN SKY", "No throne, no master. Five worlds, arguing, awake."];

// ——— the hauler ———
function haul(g: Sun, dt: number) {
  const s = g.props.haul,
    p = roadPoint(s),
    bar = BARS.find((b) => !g.props[b.id] && b.s > s),
    o = out(g, p),
    foes = g.foes.filter((f) => foeAlive(f) && Math.hypot(f.x - o.x, f.z - o.z) < 9).length,
    guns = g.foes.filter((f) => foeAlive(f) && f.k === "marksman").length,
    here = close(g, p) < HAUL.near,
    held = (bar && bar.s - s < HAUL.stop + 1) || s >= g.props.end;
  g.props.hull = Math.max(0, g.props.hull - (foes * 0.0105 + guns * 0.005) * dt);
  g.props.moving = +(here && !held);
  if (here && !held) g.props.haul = Math.min(g.props.end, s + HAUL.speed * (foes > 1 ? 0.5 : 1) * dt);
  g.goal!.n = "Hauler " + Math.round(g.props.hull * 100) + "%";
  // It is as solid as it looks.
  const f = forward(p.h);
  for (const w of [...g.party, ...g.foes, ...g.allies]) {
    const along = clamp((w.x - o.x) * f[0] + (w.z - o.z) * f[2], -HAUL.half, HAUL.half),
      dx = w.x - o.x - f[0] * along,
      dz = w.z - o.z - f[2] * along,
      d = Math.hypot(dx, dz);
    if (d >= HAUL.r + 0.4) continue;
    w.x += (dx / (d || 1)) * (HAUL.r + 0.4 - d);
    w.z += (dz / (d || 1)) * (HAUL.r + 0.4 - d);
  }
  if (!g.props.warned && g.props.hull < 0.4) {
    g.props.warned = 1;
    say(g, "CARAVAN MASTER: She won't take much more of that! Keep them off her!");
  }
  if (g.props.hull <= 0) die(g, "The hauler burns. Nine wells go dry with it.");
  return { p, bar, here };
}
/** Beside it, a little ahead, out from under its wheels. */
const beside = (s: number, ahead = 4) => {
  const p = roadPoint(s + ahead);
  return { x: p.x + Math.cos(p.h) * 4.4, z: p.z + Math.sin(p.h) * 4.4 };
};
const RAIDS: [number, Cast][] = [
  [26, [["infantry", -14, -16], ["infantry", 12, -18], ["infantry", 15, -12]]],
  [66, [["marksman", -22, -10], ["duelist", 13, -13], ["infantry", -12, -14]]],
  [108, [["stalker", 16, -8], ["stalker", -16, -10], ["infantry", 10, -16], ["infantry", -9, -17]]],
  [150, [["warden", -9, -16], ["warden", 9, -16], ["marksman", 18, -20]]],
];
const later = (g: Sun, n: string) => g.save.picks?.[n as "oath"];

export const SAGA: Record<string, Scene> = {
  // ——— Into the Black Storm ———
  "tempest.shelter": {
    enter: open({ tod: 0.44, start: [0, 91, 0] }),
    step(g) {
      aim(g, { x: -8, z: 11 }, calmLeft(g.time) ? "Calm for " + Math.ceil(calmLeft(g.time)) + " s" : "Take cover!");
      if (close(g, { x: -8, z: 11 }) < 3) next(g);
    },
  },
  "tempest.masts": {
    enter: open({ tod: 0.44, start: [-8, 11.5, 0] }, (g) => void bringIn(g, [["infantry", -29, -11], ["infantry", 31, -19]], false)),
    step(g) {
      const n = count(g, MASTS);
      if (toCut(g, MASTS, "Cut the mast's stays")) {
        if (n > (g.props.cutMasts ?? 0)) {
          g.props.cutMasts = n;
          const [x, z] = [g.x - P(g).x, g.z - P(g).z];
          bringIn(g, n === 1 ? [["stalker", x + 9, z + 7], ["stalker", x - 9, z + 8]] : [["stalker", x + 8, z + 8], ["duelist", x - 4, z + 11]]);
          say(g, n === 1 ? "One. The wind dropped a note." : "Two. It is starting to sound like weather.", 4);
        }
        return;
      }
      g.goal!.n = "";
      g.goal!.t = "Finish them";
      if (!alive(g, "w")) next(g);
    },
  },
  "tempest.hollow": {
    enter: open({ tod: 0.43, start: [2, -55, 0], keep: (g) => already(g, "masts", MASTS.map((m) => m.id)), hp: true }, (g) => {
      bringIn(g, [["sentinel", -5, -82], ["sentinel", 6, -84]], false);
    }),
    step(g) {
      if (g.props.heart) {
        g.props.calmed ??= g.st || 0.01;
        g.goal!.t = "Listen";
        if (g.st - g.props.calmed > 3) next(g);
        return;
      }
      aim(g, HOLLOW);
      const inside = close(g, HOLLOW) < HOLLOW.r;
      if (inside && !g.props.guarded) {
        g.props.guarded = 1;
        say(g, "No wind at all in here. Only the machine that makes it.", 4);
        for (const f of g.foes) Object.assign(f, { seen: true, notice: 1, s: "chase" });
      }
      if (g.props.guarded && !alive(g) && !g.props.bare) {
        g.props.bare = 1;
        event(g, "gate", null, 1, "The heart is open");
      }
      g.goal!.t = g.props.bare ? "Cut out the storm's heart" : inside ? "Break its keepers" : "Get inside the storm";
      if (g.props.bare && close(g, HOLLOW) < 3.6) g.prompt = { ...out(g, HOLLOW), y: g.y + 1.5, t: "Cut the heart", act: "slash" };
    },
  },
  "tempest.clearing": {
    enter: open({ tod: 0.5, start: [0, -70, 0.4], keep: (g) => { already(g, "hollow", ["heart", ...MASTS.map((m) => m.id)]); g.props.calmed = 1; } }, (g) => { g.foes = []; g.goal!.n = ""; }),
    step(g) {
      aim(g, { x: 0, z: -92 });
      if (g.st > 14.6 || g.props.leaving || (g.st > 9 && close(g, { x: 0, z: -92 }) < 3)) leave(g);
    },
  },

  // ——— Beneath the Sleeping City ———
  "sleeping.descend": {
    enter: open({ tod: 0.9, start: [0, 34, 0], hush: true }, (g) => {
      g.drawn = false;
      bringIn(g, [["infantry", 14, 27, { route: [[14, 27], [18, 14], [10, 26]], tag: "t" }], ["infantry", -12, 16, { route: [[-12, 16], [-22, 26], [-8, 27]], tag: "t" }]], false);
    }),
    step(g, dt) {
      aim(g, { x: -6, z: 14 }, "Sheathed, and slow");
      wary(g, dt);
      if (close(g, { x: -6, z: 14 }) < 5) next(g);
    },
  },
  "sleeping.valves": {
    enter: open({ tod: 0.9, start: [-1, 21, 0], hush: true }, (g, resumed) => {
      if (resumed) {
        g.drawn = false;
        bringIn(g, [["infantry", -14, 14, { route: [[-14, 14], [-22, 26], [-14, 20]], tag: "t" }]], false);
      }
      bringIn(g, [["infantry", 14, 5, { route: [[14, 6], [22, -8], [12, -8]], tag: "t" }], ["marksman", 6, -17, { route: [[6, -17], [6, 6]], tag: "t" }], ["infantry", -18, -16, { route: [[-18, -16], [-6, -26], [-20, -28]], tag: "t" }]], false);
    }),
    step(g, dt) {
      const left = leftOf(g, VALVES),
        n = VALVES.length - left.length;
      wary(g, dt);
      if (left.length) aim(g, left[0], n + " of 3");
      if (n > (g.props.opened ?? 0)) {
        g.props.opened = n;
        say(g, ["Water, in the dark. Somewhere above, a pipe coughs.", "A child laughs, two floors up. They heard it.", "All three. Let them count the taps tomorrow."][n - 1], 4);
      }
      if (!left.length) next(g);
    },
    things: (g) => leftOf(g, VALVES).map((v) => need(v.x, v.z, "Open the valve", 2.3, () => {
      g.props[v.id] = 1;
      event(g, "lever", [P(g).x + v.x, P(g).gy + 1.2, P(g).z + v.z], 1, "valve");
      // The collar ticks as a tap opens, a long way up.
      event(g, "cue", [P(g).x + v.x, P(g).gy + 3.4, P(g).z + v.z], 1, "tap");
      // Iron complains. Whoever is close comes to look.
      for (const f of g.foes) if (foeAlive(f) && !f.seen && Math.hypot(f.x - P(g).x - v.x, f.z - P(g).z - v.z) < 17) Object.assign(f, { look: out(g, v), notice: Math.max(f.notice, 0.6), s: "alert", a: 0 });
    })(g)),
  },
  "sleeping.captain": {
    enter: open({ tod: 0.9, start: [-20, -15, 1.2], hush: true, keep: (g) => already(g, "valves", VALVES.map((v) => v.id)) }, (g, resumed) => {
      if (resumed) g.drawn = false;
      bringIn(g, [["duelist", 10, -26, { route: [[10, -26], [22, -17], [2, -18]], tag: "captain" }], ["warden", 21, -26, { route: [], tag: "t", h: Math.PI }]], false);
    }),
    step(g, dt) {
      wary(g, dt);
      const f = g.foes.find((q) => q.tag === "captain");
      if (f && foeAlive(f)) return void Object.assign(g.goal!, { x: f.x, z: f.z, n: f.seen ? "" : "From behind: one cut" });
      g.props.keyAt ??= g.st;
      if (g.st - g.props.keyAt < 0.05) say(g, "The key to every cistern in Sael Ombra. It weighs almost nothing.", 4);
      if (g.st - g.props.keyAt > 2) next(g);
    },
  },
  "sleeping.stair": {
    enter: open({ tod: 0.9, start: [10, -24, 1.2], hush: true, keep: (g) => already(g, "valves", VALVES.map((v) => v.id)) }),
    step(g, dt) {
      // Up the steps to a landing among the kitchens. The way out is open the whole time.
      const up = standing(g).some((p) => p.z - P(g).z < LANDING.z + LANDING.d / 2 && Math.abs(p.x - P(g).x - LANDING.x) < LANDING.w / 2 && p.y > P(g).gy + 1.6);
      if (up && !g.props.landing) {
        g.props.landing = g.st;
        for (const f of g.foes) Object.assign(f, { seen: false, notice: 0, s: f.s === "dead" ? "dead" : "patrol" });
        converse(g, "hook", 0.6);
      }
      if (!g.props.landing) {
        aim(g, close(g, { x: 20, z: -33 }) < 3.5 || g.z - P(g).z < -33 ? LANDING : { x: 20, z: -33 });
        wary(g, dt);
        return;
      }
      aimDoor(g);
      if (g.props.leaving || g.props.wayout) leave(g);
    },
    things: (g) => (g.props.landing ? doorButtons(g) : []),
  },

  // ——— The Iron Caravan ———
  "caravan.depart": {
    enter: open({ tod: 0.36, start: [6, 134, 0], keep: (g) => Object.assign(g.props, { haul: 4, hull: 1, end: ROAD_LENGTH }) }),
    step(g) {
      const q = beside(g.props.haul, 0);
      aim(g, q);
      if (close(g, q) < 3.2) next(g);
    },
  },
  "caravan.haul": {
    enter: open({ tod: 0.4, start: [5, 122, 0], keep: (g) => Object.assign(g.props, { haul: Math.max(4, g.props.haul ?? 4), hull: 1, end: HAUL.stuck, raids: 0 }) }),
    step(g, dt) {
      const { bar } = haul(g, dt);
      if (g.phase !== "play") return;
      const s = g.props.haul,
        r = RAIDS[g.props.raids];
      if (r && s >= r[0]) {
        g.props.raids++;
        const o = roadPoint(s);
        bringIn(g, r[1].map(([k, x, z]) => [k, o.x + x, o.z + z]));
        event(g, "alarm", null, 0.6, "far");
        say(g, ["CARAVAN MASTER: Riders! Both sides!", "CARAVAN MASTER: Rifle on the left! Mind the rocks!", "CARAVAN MASTER: Something in the sand, and it isn't ours!", "CARAVAN MASTER: Shields ahead. They mean to stop us here."][g.props.raids - 1]);
      }
      if (bar && bar.s - s < 26) {
        const q = roadPoint(bar.s - 2);
        g.goal!.t = "Cut the barricade";
        Object.assign(g.goal!, out(g, q));
        if (from(g, g, roadPoint(bar.s)) < 3.8) g.prompt = { ...out(g, roadPoint(bar.s)), y: g.y + 1.3, t: "Cut it apart", act: "slash" };
      } else {
        g.goal!.t = "Walk with the hauler";
        Object.assign(g.goal!, out(g, beside(s)));
      }
      if (s >= HAUL.stuck && !alive(g)) next(g);
    },
  },
  "caravan.stuck": {
    enter: open({ tod: 0.44, start: [2, -62, 0], hp: true, keep: (g) => { already(g, "haul", BARS.map((b) => b.id)); Object.assign(g.props, { haul: HAUL.stuck, hull: Math.max(0.7, g.props.hull ?? 1), end: HAUL.stuck, mend: 0 }); } }),
    step(g, dt) {
      const { p, here } = haul(g, dt);
      if (g.phase !== "play") return;
      if (here) g.props.mend = Math.min(1, g.props.mend + dt / HAUL.hold);
      g.goal!.t = "Hold while they mend the axle";
      Object.assign(g.goal!, out(g, beside(HAUL.stuck, 2)));
      g.goal!.n = Math.round(g.props.mend * 100) + "%  ·  Hauler " + Math.round(g.props.hull * 100) + "%";
      const done = bands(g, [[["infantry", -15, -10], ["infantry", -12, -14], ["marksman", 19, -14]], [["duelist", 15, 10], ["infantry", 12, 14]], [["sentinel", -4, -19], ["infantry", 8, -18], ["infantry", -14, 9]]], "band", 1, () => p);
      if (g.props.mend > 0.16 && !g.props.pin) (g.props.pin = 1), converse(g, "pin");
      if (g.props.mend >= 1 && done) next(g);
    },
  },
  "caravan.home": {
    enter: open({ tod: 0.5, start: [0, -70, 0], keep: (g) => { already(g, "haul", BARS.map((b) => b.id)); Object.assign(g.props, { haul: HAUL.stuck, hull: Math.max(0.6, g.props.hull ?? 1), end: ROAD_LENGTH }); } }),
    step(g, dt) {
      haul(g, dt);
      Object.assign(g.goal!, out(g, beside(g.props.haul, Math.min(4, ROAD_LENGTH - g.props.haul))));
      if (g.props.leaving || g.props.haul >= ROAD_LENGTH - 14) leave(g, "CARAVAN MASTER: Every ship on this road will know your name by morning.");
    },
  },

  // ——— The Siege of Veyra ———
  "siege.field": {
    enter: open({ tod: 0.3, start: [0, 72, 0] }, (g) => {
      band2(g, muster(g), 0, 72);
      bringIn(g, [["infantry", -3, 38], ["infantry", 5, 36], ["warden", 0, 30], ["infantry", -16, 34]], false);
      wallGuns(g);
    }),
    step(g) {
      aim(g, { x: 0, z: 26 });
      if (close(g, { x: 0, z: 26 }) < 7 && alive(g, "w") <= 1) next(g);
    },
    things: (g) => lifts(g),
  },
  "siege.winches": {
    enter: open({ tod: 0.32, start: [0, 33, 0] }, (g, resumed) => {
      if (!g.allies.length) band2(g, muster(g), 0, 34);
      if (resumed) wallGuns(g);
      bringIn(g, [["warden", -20, 24], ["infantry", -16, 25], ["duelist", 20, 24], ["infantry", 17, 26]], false);
    }),
    step(g) {
      if (aimDoor(g, count(g, WINCHES) + " of " + WINCHES.length)) return;
      g.goal!.t = "The gate is coming down";
      if (!g.props.obolGate) {
        g.props.obolGate = 1;
        g.props.felled = g.st;
        event(g, "breach", [P(g).x, P(g).gy + 3, P(g).z + 14], 1, "gate");
        event(g, "impact", [P(g).x, P(g).gy + 1, P(g).z + 14], 1, "crash");
      }
      if (g.st - g.props.felled > 2.4) next(g);
    },
    things: (g) => [...lifts(g), ...doorButtons(g)],
  },
  "siege.yard": {
    enter: open({ tod: 0.34, start: [0, 19, 0], hp: true, keep: (g) => already(g, "winches", ["obolGate", ...WINCHES.map((w) => w.id)]) }, (g) => {
      if (g.allies.filter((a) => a.s !== "dead").length < 2) band2(g, muster(g), 0, 20);
      for (const a of g.allies) if (a.s !== "dead") Object.assign(a, { hp: SPECS.ally.hp, s: "idle", a: 0 });
      // The rifles on the wall are behind you now.
      g.foes = g.foes.filter((f) => f.tag !== "post");
    }),
    step(g) {
      const f = g.foes.find((q) => foeAlive(q));
      aim(g, f ? { x: f.x - P(g).x, z: f.z - P(g).z } : { x: 0, z: -12 }, "Wave " + Math.min(3, g.props.band ?? 1) + " of 3");
      if (close(g, { x: 0, z: 0 }) > 24) return;
      if (bands(g, [[["infantry", -10, -18], ["infantry", 8, -20], ["warden", 0, -22]], [["duelist", -14, -24], ["marksman", 22, -30], ["infantry", 12, -22]], [["sentinel", 0, -28], ["warden", -9, -24], ["infantry", 11, -26]]])) next(g);
    },
    things: (g) => lifts(g),
  },
  "siege.vashkar": {
    enter: open({ tod: 0.36, start: [0, -17, 0], keep: (g) => already(g, "winches", ["obolGate", ...WINCHES.map((w) => w.id)]) }, (g) => {
      g.allies = [];
      bossIn(g, "governor", COURT, 0, -40, ["OREN VASHKAR", "GOVERNOR OF VEYRA"]);
    }),
    step(g) {
      duel(g, "governor", (f) => {
        if (f.phase === 2 && !g.props.called) {
          g.props.called = 1;
          bringIn(g, [["infantry", -14, -42], ["infantry", 14, -42]]);
        }
      });
      yields(g, "GOVERNOR VASHKAR: Stop. Stop! I can be useful. Everyone can be useful.");
    },
  },
  "siege.verdict": {
    enter: open({ tod: 0.38, start: [0, -28, 0], keep: (g) => already(g, "winches", ["obolGate", ...WINCHES.map((w) => w.id)]) }, (g) => kneels(g, "governor", 0, -32)),
    step: asks(VERDICT, { first: "receipt", then: "record" }),
  },

  // ——— The First Fleet ———
  "fleet.boarding": {
    enter: open({ tod: 0.62, start: [0, 76, 0] }, (g) => void bringIn(g, [["infantry", -5, 56], ["infantry", 5, 54], ["marksman", 6, 32]], false)),
    step(g) {
      const f = g.foes.find((q) => foeAlive(q)),
        here = close(g, { x: -7, z: 32 }) < 5;
      if (here) g.props.held = 1;
      // Whoever is left on this deck hears that it has been taken.
      if (g.props.held) for (const q of g.foes) if (foeAlive(q) && !q.seen) Object.assign(q, { seen: true, notice: 1, s: "chase" });
      if (g.props.held && f) aim(g, { x: f.x - P(g).x, z: f.z - P(g).z });
      else aim(g, { x: -7, z: 32 });
      if (here && !f) next(g);
    },
  },
  "fleet.engines": {
    enter: open({ tod: 0.63, start: [-7, 34, 0] }, (g) => {
      g.props.clock = 190;
      bringIn(g, [["infantry", -29, 23], ["duelist", 28, 1], ["infantry", 29, -5], ["warden", -20, -30], ["marksman", -31, -34], ["infantry", 6, 8], ["infantry", -4, -14]], false);
    }),
    step(g, dt) {
      g.props.clock -= dt;
      if (g.props.clock <= 0) return die(g, "The First Fleet is away. Veyra will be glass by morning.");
      const n = count(g, ENGINES);
      if (n > (g.props.dark ?? 0)) {
        g.props.dark = n;
        event(g, "quake", null, 0.7);
        say(g, ["One engine. The deck is leaning.", "Two. She is losing the others.", "Three. Listen to her fall quiet."][n - 1], 3.5);
      }
      if (!toCut(g, ENGINES, "Cut the engine's heart")) return next(g);
      const s = Math.max(0, Math.ceil(g.props.clock));
      g.goal!.n = n + " of 3  ·  " + Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
    },
  },
  "fleet.bridge": {
    enter: open({ tod: 0.64, start: [0, -30, 0], hp: true, keep: (g) => already(g, "engines", ENGINES.map((e) => e.id)) }, (g) => { // Whoever is on their heels comes along. One left behind on another deck would hold the bridge shut for good.
      g.foes = g.foes.filter((f) => foeAlive(f) && f.seen && gapTo(g, f) < 18); }),
    step(g) {
      aim(g, { x: 0, z: -56 }, "");
      if (close(g, { x: 0, z: -52 }) > 14 && !g.props.band) return;
      if (bands(g, [[["infantry", -6, -66], ["infantry", 6, -66], ["duelist", 0, -70]], [["sentinel", -4, -72], ["marksman", 8, -72], ["warden", 5, -68]]])) next(g);
    },
  },
  "fleet.helm": {
    enter: open({ tod: 0.65, start: [0, -58, 0], keep: (g) => already(g, "engines", ENGINES.map((e) => e.id)) }),
    step(g) {
      aim(g, HELM);
      if (g.props.turned) leave(g);
    },
    things: (g) => g.props.turned ? [] : [need(HELM.x, HELM.z, "Turn the flagship", 2.8, () => {
      g.props.turned = 1;
      event(g, "lever", null, 1, "helm");
      event(g, "quake", null, 1);
      // Nothing else is said over it.
      g.queue = [];
      g.line = 99;
      say(g, "PALE HERON, an old recording: All hands, brace. And thank you.", 4);
    })(g)],
  },

  // ——— The Furnace King ———
  "furnace.hammers": {
    enter: open({ tod: 0.72, start: [0, 82, 0] }),
    step(g) {
      aim(g, { x: 0, z: 24 }, "Between the blows");
      if (close(g, { x: 0, z: 24 }) < 4) next(g);
    },
  },
  "furnace.bellows": {
    enter: open({ tod: 0.72, start: [0, 22, 0] }, (g) => void bringIn(g, [["infantry", -14, 6], ["warden", 13, 4], ["duelist", -14, -14], ["sentinel", 12, -18], ["infantry", 2, -12]], false)),
    step(g) {
      const n = count(g, BELLOWS);
      if (n > (g.props.cold ?? 0)) {
        g.props.cold = n;
        event(g, "gate", null, 0.7, "");
        if (n === 2) bringIn(g, [["stalker", -6, 14], ["infantry", 6, 17]]);
      }
      if (toCut(g, BELLOWS, "Cut the bellows")) return;
      aim(g, { x: 0, z: -31 }, "");
      // All four are cold: the door down to him can be opened. The first to press it opens it for everybody.
      if (aimDoor(g)) return void (g.goal!.t = "Open the pit door");
      g.goal!.t = "Go down to him";
      if (g.st > (g.props.kdoorAt ?? 0) + 1.2 && close(g, { x: 0, z: -33 }) < 5) next(g);
    },
    things: (g) => doorButtons(g, () => !leftOf(g, BELLOWS).length, undefined, () => ((g.props.kdoorAt = g.st), event(g, "impact", [P(g).x, P(g).gy + 2, P(g).z - 33], 1, "door"))),
  },
  "furnace.king": {
    enter: open({ tod: 0.74, start: [0, -40, 0], keep: (g) => { already(g, "bellows", ["kdoor", ...BELLOWS.map((b) => b.id)]); for (const q of PIPES) delete g.props[q.id]; delete g.props.quenched; } }, (g) => {
      g.foes = [];
      bossIn(g, "furnace", PIT, 0, -68, ["THE FURNACE KING", "FIRST AND LAST OF THE CHOIR OF ASH"]);
    }),
    step(g) {
      for (const q of PIPES) if (g.props[q.id] && g.st - (g.props[q.id + "At"] ?? 0) > 22) delete g.props[q.id];
      duel(g, "furnace", (f) => {
        const wet = (g.props.quenched ?? 0) > g.time,
          left = PIPES.filter((q) => !g.props[q.id]).sort((a, b) => from(g, g, a) - from(g, g, b))[0];
        g.goal!.t = wet ? "Strike while he is cold" : "Lure him to a pipe, then cut it";
        if (!wet && left && f.s !== "dead") {
          Object.assign(g.goal!, out(g, left));
          if (from(g, g, left) < 3.4) g.prompt = { ...out(g, left), y: g.y + 1.5, t: Math.hypot(f.x - P(g).x - left.x, f.z - P(g).z - left.z) < 8.5 ? "Cut it now!" : "Wait for him", act: "slash" };
        }
        if (f.s === "dead" && f.a > 2.8) next(g);
      });
    },
  },
  "furnace.choir": {
    enter: open({ tod: 0.76, start: [0, -50, 0], keep: (g) => already(g, "bellows", ["kdoor", ...BELLOWS.map((b) => b.id)]) }, (g) => { g.goal!.n = ""; Object.assign(g.props, { ashes: 1 }); }),
    step(g) {
      aim(g, { x: 0, z: -58 });
      if (g.st > 20 + longer(g, 13, "r_crown")) leave(g);
    },
  },

  // ——— A Kingdom Beneath Water ———
  "tide.landing": {
    enter: open({ tod: 0.46, start: [0, 80, 0] }, (g) => void bringIn(g, [["infantry", -17, 53]], false)),
    step(g) {
      aim(g, { x: -17, z: 52 }, sea(g));
      if (close(g, { x: -17, z: 52 }) < 5) next(g);
    },
  },
  "tide.bells": {
    enter: open({ tod: 0.47, start: [-17, 52, 0.6] }, (g) => void bringIn(g, [["infantry", 15, 27], ["marksman", 17, 24], ["duelist", -15, 1], ["infantry", 12, -26]], false)),
    step(g) {
      const left = leftOf(g, BELLS);
      if (left.length) aim(g, left[0], BELLS.length - left.length + " of 3  ·  " + sea(g));
      else next(g);
    },
    things: (g) => leftOf(g, BELLS).map((b) => need(b.x, b.z, "Ring the drowned bell", 2.4, () => {
      g.props[b.id] = 1;
      event(g, "drum", [P(g).x + b.x, P(g).gy + 2, P(g).z + b.z], 1, "bell");
      const n = count(g, BELLS);
      say(g, ["Under the water, something answers.", "Lights, far down. Windows.", "All of them. The whole city is listening."][n - 1], 4);
    })(g)),
  },
  "tide.sanctum": {
    enter: open({ tod: 0.5, start: [14, -26, 0], hp: true, keep: (g) => already(g, "bells", BELLS.map((b) => b.id)) }),
    step(g) {
      const inside = close(g, { x: 0, z: -56 }) < 14 && standing(g).some((p) => p.y > P(g).gy + 2.4);
      if (!inside && !g.props.band) return void aim(g, { x: 0, z: -52 }, sea(g));
      // Whoever was left behind among the drowned houses: the sea has them. They would hold the next ones back.
      if (!g.props.band) for (const f of g.foes) if (foeAlive(f) && standing(g).every((p) => gapTo(p, f) > 18)) (f.s = "dead"), (f.a = 0), (f.hp = 0);
      aim(g, { x: 0, z: -58 }, "");
      g.goal!.t = "Break the Throne's hold on the sluice";
      if (bands(g, [[["infantry", -10, -66], ["infantry", 10, -66], ["marksman", 0, -72]], [["guardian", 0, -70], ["duelist", 9, -64]]])) next(g);
    },
  },
  "tide.surface": {
    enter: open({ tod: 0.55, start: [0, -52, 0], keep: (g) => already(g, "bells", BELLS.map((b) => b.id)) }),
    step(g) {
      aim(g, { x: 0, z: -70 });
      if (g.props.opened2) leave(g);
    },
    things: (g) => g.props.opened2 ? [] : [need(0, -70, "Open the sluice", 2.8, () => {
      g.props.opened2 = 1;
      event(g, "lever", null, 1, "sluice");
      event(g, "quake", null, 0.8);
      g.line = 99;
      say(g, "TIDEBOUND: We had forgotten there was an up.", 4);
    })(g)],
  },

  // ——— The Garden of Forgotten Names ———
  "garden.path": {
    enter: open({ tod: 0.8, start: [0, 85, 0], keep: (g) => void (g.props.lantern = 5) }),
    step(g, dt) {
      const [x, z] = walkPoint(g.props.lantern),
        d = close(g, { x, z });
      // It waits for you, and never goes back.
      if (d < 7) g.props.lantern = Math.min(WALK_LENGTH, g.props.lantern + 2.7 * dt);
      aim(g, { x, z }, d > 11 ? "The mist is closing" : "");
      if (d > 13 && tick(g, dt, 0.8)) {
        for (const p of g.party) if (from(g, p, { x, z }) > 13) hurt(p, 7);
        if (!g.sub) say(g, "Do not lose the light.", 2.5);
      }
      const n = Math.floor((g.props.lantern / WALK_LENGTH) * 3);
      if (n > (g.props.met ?? 0) && n < 3) {
        g.props.met = n;
        bringIn(g, [["stalker", x + 9, z - 4], ["stalker", x - 9, z - 3]]);
      }
      if (g.props.lantern >= WALK_LENGTH && d < 6 && !alive(g)) next(g);
    },
  },
  "garden.names": {
    enter: open({ tod: 0.82, start: [0, -9, 0] }, (g) => { for (const n of NAMES) delete g.props[n.id]; g.props.spoken = 0; }),
    step(g) {
      if (g.props.unsay) {
        delete g.props.unsay;
        for (const o of NAMES) delete g.props[o.id];
      }
      const k = g.props.spoken ?? 0;
      if (k >= NAMES.length) {
        g.props.allSaid ??= g.st;
        g.goal!.t = "Somebody is standing in the ring";
        aim(g, RING, "");
        if (g.st - g.props.allSaid > 4) next(g);
        return;
      }
      const n = NAMES.find((q) => q.order === k)!;
      // Whose turn it is can be heard; one-handed play and a long pause are told.
      g.goal!.t = "Cut the names in the order they were lost";
      g.goal!.n = k + " of " + NAMES.length;
      Object.assign(g.goal!, out(g, g.cinema || g.st - (g.props.heard ?? 0) > 18 ? n : RING));
      if (g.props.told !== k + 1) {
        g.props.told = k + 1;
        g.props.heard = g.st;
        if (k) g.queue.push({ t: g.time + 4.6, s: CLUES[k] });
        else g.queue.push({ t: g.time + 7, s: CLUES[0] });
      }
      if (alive(g)) return;
      const by = NAMES.filter((q) => !g.props[q.id] && from(g, g, q) < 3.6)[0];
      if (by) g.prompt = { ...out(g, by), y: g.y + 1.6, t: "Cut along the line: " + by.who.split(",")[0], act: "slash" };
    },
  },
  "garden.self": {
    enter: open({ tod: 0.84, start: [0, -21, 0], keep: (g) => already(g, "names", NAMES.map((n) => n.id)) }, (g) => {
      g.foes = [];
      bossIn(g, "reflection", RING, 0, -37, ["REN KAELOR", "THE ONE WHO STAYED"]);
    }),
    step(g) {
      duel(g, "reflection", (f) => {
        // Once, between attacks, it turns to a knock that only one of them stayed for.
        if (!g.props.knock && g.st > 12 && f.s === "idle" && !f.atk) {
          g.props.knock = 1;
          event(g, "cue", [P(g).x, P(g).gy + 1.5, P(g).z - 58], 1, "knock");
          say(g, "A knock. On a door that isn't here.", 3);
          f.h = 0;
        }
      });
      yields(g, "THE OTHER REN: …I would have opened the doors. If I could have.");
    },
  },
  "garden.lanterns": {
    enter: open({ tod: 0.86, start: [0, -26, 0], keep: (g) => already(g, "names", NAMES.map((n) => n.id)) }, (g) => kneels(g, "reflection", 0, -31)),
    step: asks(LANTERNS, { first: "key" }),
  },

  // ——— A Thousand Blades ———
  "blades.pair": bout(0.6, [["duelist", -5, -8], ["duelist", 5, -8]], "Two against one. The ring does not count."),
  "blades.shields": bout(0.61, [["warden", -6, -8], ["warden", 0, -10], ["warden", 6, -8]], "Three doors, no handles. Open them or go round."),
  "blades.ruin": bout(0.62, [["champion", 0, -9, { phase: 1 }]], "Brannoc the Unblocked. No guard will hold. Do not be there."),
  "blades.closing": bout(0.63, [["champion", 0, -9, { phase: 2 }]], "Isk the Unresting. And the floor is on fire, from the outside in.", true),
  "blades.teacher": {
    enter: open({ tod: 0.64, start: [0, 9, 0] }, (g) => {
      delete g.props.edge;
      g.foes = [];
      bossIn(g, "ilsabet", { ...PITS, r: 15 }, 0, -8, ["ILSABET ORRIN", "WHO TAUGHT YOU"]);
    }),
    step(g) {
      duel(g, "ilsabet", () => {});
      yields(g, "ILSABET ORRIN: There. That is the lesson. It was always the only one.");
    },
  },
  "blades.debt": {
    enter: open({ tod: 0.65, start: [0, 3, 0] }, (g) => kneels(g, "ilsabet", 0, -1)),
    step: asks(TEACHER, { first: "named", from: 5.4 }),
  },

  // ——— The Broken Moon ———
  "moon.drift": {
    enter: open({ tod: 0.92, start: [0, 94, 0] }, (g) => void bringIn(g, [["marksman", 5, 57], ["infantry", 2, 26], ["infantry", 5, 24]], false)),
    step(g) {
      aim(g, { x: 0, z: 8 });
      if (!g.props.leapt && g.st > 4 && close(g, { x: 0, z: 86 }) < 4 && !g.sub) say(g, "Run, and press {dodge} at the edge. You will come down. Eventually.", 5);
      if (g.z - P(g).z < 80) g.props.leapt = 1;
      if (close(g, { x: 0, z: 8 }) < 5) next(g);
    },
  },
  "moon.relays": {
    enter: open({ tod: 0.93, start: [0, 9, 0] }, (g) => void bringIn(g, [["duelist", -43, 2], ["marksman", 45, 4], ["infantry", 42, -3], ["warden", 2, -39]], false)),
    step(g) {
      const n = count(g, RELAYS);
      if (n > (g.props.cutRelays ?? 0)) {
        g.props.cutRelays = n;
        say(g, ["One voice fewer.", "Two. They are asking each other what is wrong.", "Silence. For the first time in two hundred years."][n - 1], 4);
      }
      if (!toCut(g, RELAYS, "Cut the relay")) next(g);
    },
  },
  "moon.beacon": {
    enter: open({ tod: 0.94, start: [0, -36, Math.PI], hp: true, keep: (g) => already(g, "relays", RELAYS.map((r) => r.id)) }, (g) => void (g.props.call = 0)),
    step(g, dt) {
      const c = { x: 0, z: 4 },
        here = close(g, c) < 14;
      aim(g, c, Math.round(g.props.call * 100) + "%");
      if (!here) return;
      g.goal!.t = "Hold while the message goes out";
      g.props.call = Math.min(1, g.props.call + dt / 36);
      const done = bands(g, [[["infantry", -10, -8], ["infantry", 11, -7]], [["stalker", 12, 9], ["stalker", -12, 9], ["marksman", 13, -10]], [["duelist", -12, -8], ["warden", 10, -9]]]);
      if (g.props.call >= 1 && done) next(g);
    },
  },
  "moon.answer": {
    enter: open({ tod: 0.95, start: [0, 8, 0], keep: (g) => { already(g, "relays", RELAYS.map((r) => r.id)); g.props.call = 1; } }, (g) => void (g.goal!.n = "")),
    step(g) {
      aim(g, { x: 0, z: 5 });
      if (g.st > 13 + longer(g, 6, "r_drop")) leave(g);
    },
  },

  // ——— The Golden Descent ———
  "descent.dive": {
    enter(g) {
      g.tod = 0.58;
      sledFrom(g);
      g.fade = 1;
      showCard(g, missionOf("descent")!.place, 6);
    },
    step(g, dt) {
      g.fade = Math.max(0, g.fade - dt);
      for (const p of [...g.party]) if (!p.away && p.sled && g.stage === "dive" && g.phase === "play") stepSled(p, dt);
    },
  },
  "descent.steps": {
    enter: open({ tod: 0.6, start: [0, 40, 0], hp: true }, (g) => {
      for (const p of g.party) p.sled = null;
      put2(g, 0, 40);
      g.fade = 1;
      band2(g, muster(g), 0, 42);
    }),
    step(g) {
      const f = g.foes.find((q) => foeAlive(q));
      aim(g, f ? { x: f.x - P(g).x, z: f.z - P(g).z } : { x: 0, z: 4 }, "");
      if (close(g, { x: 0, z: 0 }) > 28) return;
      if (bands(g, [[["infantry", -7, -6], ["infantry", 8, -8], ["marksman", -14, -30]], [["warden", -5, -22], ["warden", 5, -22], ["duelist", 0, -26]], [["sentinel", -6, -28], ["sentinel", 6, -28], ["marksman", 12, -30]]])) next(g);
    },
    things: (g) => lifts(g),
  },
  "descent.threshold": {
    enter: open({ tod: 0.62, start: [0, -8, 0] }),
    step(g) {
      aimDoor(g);
      // The outside of it, first: a palace that never thought anybody would knock.
      if (g.props.leaving || g.props.palace) leave(g, later(g, "teacher") === "spare" ? "ILSABET ORRIN: Three doors. I sealed them from out here. The buttons still know my hand. Try yours." : "The same doors. The same carving. Nobody even changed the locks.");
    },
    things: (g) => doorButtons(g),
  },

  // ——— The Last Sovereign ———
  "sovereign.seals": {
    enter: open({ tod: 0.66, start: [0, 74, 0] }, (g) => void bringIn(g, [["duelist", -5, 58], ["duelist", 5, 58]], false)),
    step(g) {
      const n = count(g, DOORS);
      if (n > (g.props.broken ?? 0)) {
        g.props.broken = n;
        event(g, "impact", null, 0.8, "door");
        if (n < 3) bringIn(g, n === 1 ? [["warden", -5, 32], ["duelist", 5, 32], ["infantry", 0, 34]] : [["sentinel", -5, 6], ["champion", 5, 6, { phase: 2 }]]);
        say(g, ["The outer door. Aru heard this one close.", "The second. Joren went for the hinges of this one.", "The last. Nobody ever reached it from the inside."][n - 1], 4.5);
      }
      const d = DOORS[n];
      if (d) {
        aimDoor(g, n + " of 3", (q) => q.id === d.id);
      } else {
        aim(g, { x: 0, z: -20 }, "");
        g.goal!.t = "Go in";
        if (close(g, { x: 0, z: -18 }) < 5) next(g);
      }
    },
    // One at a time: the next one's lamp comes on when this one is open.
    things: (g) => doorButtons(g, (d) => d.id === DOORS[count(g, DOORS)]?.id),
  },
  "sovereign.throne": {
    enter: open({ tod: 0.68, start: [0, -23, 0], keep: (g) => already(g, "seals", DOORS.map((d) => d.id)) }, (g) => {
      g.foes = [];
      delete g.props.edict;
      bossIn(g, "sovereign", DAIS, 0, -50, ["THE SOVEREIGN", "WHO HOLDS THE MERIDIAN THRONE"]);
    }),
    step(g) {
      duel(g, "sovereign", (f) => {
        if (f.s !== "dead") edict(g, f);
        if (f.s === "dead" && f.a > 3.2) next(g);
      });
    },
  },
  "sovereign.crown": {
    enter: open({ tod: 0.7, start: [0, -46, 0], keep: (g) => { already(g, "seals", DOORS.map((d) => d.id)); delete g.props.edict; } }, (g) => { g.foes = g.foes.filter((f) => !foeAlive(f)); aim(g, { x: 0, z: -54 }); }),
    step: (g) => {
      // The third stone's question first, and a breath after it.
      if (g.st > 14.4 + longer(g, 9.4, "r_crown") && ask(g, CROWN) > 5) next(g);
    },
  },
  "sovereign.people": {
    enter: open({ tod: 0.72, start: [0, -46, Math.PI], keep: (g) => already(g, "seals", DOORS.map((d) => d.id)) }, (g) => aim(g, { x: 0, z: -30 })),
    step: (g) => {
      if (g.st > 3 && ask(g, PEOPLE) > 5.5) next(g);
    },
  },
  "sovereign.dawn": {
    enter: (g, resumed) => open({ tod: 0.24, start: DAWN_START[lastOf(g)] as [number, number, number], keep: (g) => already(g, "seals", DOORS.map((d) => d.id)) }, (g) => {
      const p = g.save.picks ?? {},
        e = lastOf(g);
      put2(g, ...DAWN_START[e]);
      showCard(g, ["SUNBOUND", ...endingOf(p.crown, p.people)], e === "sun" ? 12.6 : 14);
      aim(g, { x: 0, z: 40 });
      g.foes = [];
      for (const k of ["walked", "cues", "pulling"]) delete g.props[k];
      if (e === "exile") g.props.pulling = 1;
      // It is over: the sword is away. It still comes out for whoever wants it.
      for (const q of g.party) q.drawn = false;
      event(g, "sheathe", null, 0);
      const said = [
        p.names === "release" ? "Somewhere on Ishara, five lights reach the sea." : "Aru. Joren. Sena. The children. Teo. You would have hated the ceremony.",
        p.teacher === "spare" ? "ILSABET ORRIN: Class is over, Ren." : "The Hollow Sun is not a symbol. It is a warning. I remember.",
      ];
      const own: Partial<Record<Ending, [number, string]>> = { open: [2, (g.save.done.horizon ? "SELI" : "A WOMAN") + ": Give me some room?"], exile: [5.6, "It's bolted to the floor."] };
      if (own[e]) g.queue.push({ t: g.time + own[e][0], s: own[e][1] });
      said.forEach((s, i) => g.queue.push({ t: g.time + (e === "exile" ? 8.4 : e === "sun" ? 4.8 : 5.8) + i * 5, s }));
    })!(g, resumed),
    step(g, dt) {
      const e = lastOf(g);
      dawnSteps(g, dt, e);
      const cues = DAWN_CUES[e];
      for (let n = g.props.cues ?? 0; n < cues.length && g.st >= cues[n][0]; n++) {
        g.props.cues = n + 1;
        cues[n][1](g);
      }
      // The new sun ends on the sound of the cup.
      if (e === "sun" && g.st > DAWN.touch + 0.15) g.fade = 1;
      if (g.st > 18) leave(g);
      if (e === "sun" && g.props.leaving) g.fade = 1;
    },
  },
};
const lastOf = (g: Sun) => endingId(g.save.picks?.crown, g.save.picks?.people);
/** What is heard in each of the four, and when. */
const DAWN_CUES: Record<Ending, [number, (g: Sun) => void][]> = {
  open: [[DAWN.bench + 0.65, (g) => event(g, "click", [P(g).x - 1.2, P(g).gy, P(g).z - 37], 0.6)]],
  hollow: [],
  exile: [...DAWN.pull.map((t): [number, (g: Sun) => void] => [t, (g) => event(g, "guard", null, 0.6)]), [DAWN.slide + 0.2, (g) => event(g, "step", null, 0.5)]],
  sun: [[DAWN.shutters, (g) => event(g, "lever", null, 0.6, "shutter")], [DAWN.bell, (g) => { event(g, "drum", [P(g).x, P(g).gy + 6, P(g).z + 30], 0.7, "bell"); say(g, "A bell.", 1.4); }], [DAWN.touch, (g) => event(g, "click", null, 1)]],
};
/** Ren's own few steps, for as long as nobody is steering them. */
function dawnSteps(g: Sun, dt: number, e: Ending) {
  if (Math.hypot(...g.tv.mv) > 0.2 || Math.hypot(...g.phone.mv) > 0.2) g.props.walked = 1;
  if (g.props.walked) return;
  for (const [a, b, dz] of DAWN_STEPS[e]) {
    const k = smooth(a, b, g.st) - smooth(a, b, g.st - dt);
    if (k > 0) g.z += dz * k;
  }
}
const CLUES = [
  "THE STONES: Who first heard the key turn?",
  "THE STONES: Who ran for the hinges?",
  "THE STONES: Who hid the little ones?",
  "THE STONES: Who was found together?",
  "THE STONES: Who was last?",
];
const sea = (g: Sun) => {
  const d = dryFor(g.time, 1.1);
  return d ? "Low water for " + Math.ceil(d) + " s" : "High water";
};
/** Rifles along Karn Obol's wall. */
function wallGuns(g: Sun) {
  const p = P(g);
  for (const x of [-15, 16]) spawn(g, "marksman", p.x + x, p.z + 14, { h: Math.PI, y: p.gy + 9.5, tag: "post", fromX: Math.PI });
}
/** The watch hears a fight that lasts, and comes. */
function wary(g: Sun, dt: number) {
  if (g.props.alarm) return;
  const awake = g.foes.some((f) => foeAlive(f) && f.seen);
  g.props.heard = Math.max(0, (g.props.heard ?? 0) + (awake ? dt : -dt * 2));
  if (g.props.heard < 7) return;
  g.props.alarm = 1;
  event(g, "alarm");
  say(g, "SOLDIER: Someone's down in the wells! Get the shields!");
  bringIn(g, [["warden", 20, -29], ["infantry", 0, 30]]);
}
/** One bout in the ring: who, what is said, and whether the floor burns inward. */
function bout(tod: number, cast: Cast, rule: string, burns = false): Scene {
  return {
    enter: open({ tod, start: [0, 10, 0], hp: true }, (g) => {
      delete g.props.edge;
      g.foes = [];
      const p = P(g);
      put(g, p.x, p.z + 10, 0);
      // The ring lets nobody start early.
      bringIn(g, cast.map(([k, x, z, o]) => [k, x, z, { seen: false, notice: 0, s: "idle", ...o }]), false);
      showCard(g, ["BOUT " + (at(g, g.stage) + 1), rule.split(".")[0].toUpperCase()], 3.6);
      say(g, "THE RINGMASTER: " + rule, 4.5);
    }),
    step(g, dt) {
      const f = g.foes.find((q) => foeAlive(q));
      if (g.st < 3) {
        for (const q of g.foes) Object.assign(q, { s: "idle", notice: 0, seen: false });
        return;
      }
      for (const q of g.foes) if (foeAlive(q) && !q.seen) Object.assign(q, { seen: true, notice: 1, s: "chase", next: g.time + 0.5 });
      if (f) Object.assign(g.goal!, { x: f.x, z: f.z });
      if (burns) {
        g.props.edge = lerp(PITS.r, 6.5, smooth(4, 70, g.st));
        for (const p of g.party) if (!p.down && from(g, p, PITS) > g.props.edge && tick(p, dt, 0.5)) hurt(p, 6);
        for (const q of g.foes) {
          const d = Math.hypot(q.x - P(g).x, q.z - P(g).z);
          if (d > g.props.edge - 1) {
            q.x = P(g).x + ((q.x - P(g).x) / d) * (g.props.edge - 1);
            q.z = P(g).z + ((q.z - P(g).z) / d) * (g.props.edge - 1);
          }
        }
        g.goal!.n = Math.round(g.props.edge) + " m";
      }
      if (f) return;
      g.props.wonAt ??= g.st;
      if (g.st - g.props.wonAt < 0.05) event(g, "banner", null, 1, "up");
      if (g.st - g.props.wonAt > 3) {
        delete g.props.wonAt;
        next(g);
      }
    },
  };
}
/** The Sovereign's light: a pillar or a raised blade between you and it, or it finds you. */
export const EDICT = { every: 15, warn: 2.6, harm: 34 };
function edict(g: Sun, f: Foe) {
  if (f.phase < 2) return;
  if (g.props.edict === undefined) g.props.edict = g.st + 6;
  const left = g.props.edict - g.st;
  if (left < EDICT.warn && !g.props.lifting) {
    g.props.lifting = 1;
    event(g, "bolt", [f.x, f.y + 2.6, f.z], 1, "charge");
    if (!g.props.hintEdict) {
      g.props.hintEdict = 1;
      say(g, "His hand is up. A pillar between you, or your blade in the light!", 3.5);
    }
  }
  if (left > 0) return;
  g.props.edict = g.st + EDICT.every - 3 * (f.phase - 2);
  g.props.lifting = 0;
  event(g, "impact", [f.x, f.y + 2.4, f.z], 1, "noon");
  for (const p of standing(g)) {
    const dx = p.x - f.x,
      dz = p.z - f.z,
      d = Math.hypot(dx, dz) || 1;
    const hid = P(g).posts.some((c) => {
      const along = ((P(g).x + c.x - f.x) * dx + (P(g).z + c.z - f.z) * dz) / d;
      return along > 0 && along < d && Math.abs((P(g).x + c.x - f.x) * dz - (P(g).z + c.z - f.z) * dx) / d < c.r + 0.2;
    });
    if (hid) continue;
    if (p.guard) {
      event(p, "parry", [p.x, p.y + 1.6, p.z], 1, "bolt");
      p.riposte = g.time + 1.8;
      p.focus = 1;
      if (g.time - p.guardAt < 0.55 && f.s !== "broken") {
        breakFoe(g, f, 2.6);
        say(g, "Back up your own light!", 2.5);
      } else p.sta = Math.max(0, p.sta - 45);
    } else hurt(p, EDICT.harm, f);
  }
}

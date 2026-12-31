/**
 * SUNBOUND: the Helion guide. For each player it answers one question: what is the next thing to
 * do, and where is the next place they can really get to? It reads the same conditions the scenes
 * use to decide that a thing is done, and it only reads: nothing here moves a player, takes a
 * press or changes the world. What is shown of it is the display's business.
 */
import { clamp } from "../shared/sunbound.ts";
import {
  BANNERS, BANNER_REACH, EYE_AT, JUGS, LINE, OBSTACLES, PYLONS, RAVINE, RIDE, RIDE_ROCKS, SADDLE, SHADES, SLABS, SLED_START, SUPPLIES, TEMPLE, TERRACE, THAL, TOLL, TOLL_CELLS, WRECK, YARD,
  clearWay, courseOf, discAt, goneFrom, ground, height, inLight, pathTo, ridePoint, roundTo, siteAt, skirt, standOf, wayTo,
} from "../shared/sunboundworld.ts";
import { FIELD, TIES } from "../shared/sunboundfield.ts";
import {
  BARS, BELLOWS, BELLS, DOORS, ENGINES, GUST, HAMMERS, HAUL, HELM, HOLLOW, MASTS, NAMES, PIPES, PITS, RELAYS, SANCTUM, SHARDS, STEPS, TERRACES, VALVES, WALK_LENGTH, WINCHES,
  calmLeft, dryFor, hammerAt, roadPoint, seaAt, walkPoint,
  LANDING,
} from "../shared/sunboundplaces.ts";
import { CITY, deedAt, GATE, HOME, PORT, SEVEN, skimmerAt } from "../shared/sunboundshore.ts";
import { DOWN, DRUMS, LOCK, faceOf, showing } from "../shared/sunboundfleet.ts";
import { doorsOf, type Door } from "../shared/sunbounddoors.ts";
import { DIALS, DOCK, MARKET, PULSE, cartAt, padAt } from "../shared/sunboundafter.ts";
import { endingOf } from "./sunboundafter.ts";
import { asked } from "./sunboundoccupation.ts";
import { flightMarks, wanted } from "./sunboundassault.ts";
import { bare, escape, gripOf, hotAt, stuckFor } from "./sunboundspire.ts";
import { BLUE, FALL, RETREAT, SLED, VAULT, handleAt, inVault, sledAt } from "../shared/sunboundspire.ts";
import { STEPS as WORDS, type Guide, type GuideKind } from "../shared/sunboundguide.ts";
import { BEAT } from "./sunboundmission.ts";
import { crossing } from "./sunboundlight.ts";
import { leapTo, blownAbout, sagaWish, shardAt } from "./sunboundsaga.ts";
import { LESSON_NEED } from "./sunboundscenes.ts";
import { SPECS, foeAlive, gapTo, leadOf, standing, type Foe, type Sun } from "./sunboundstate.ts";

type Spot = { x: number; z: number; y?: number };
/** One step as a scene describes it; routing and rounding come after. */
type Step = Partial<Omit<Guide, "at" | "id" | "k" | "t">> & {
  k: GuideKind;
  /** Which of the stage's lines (sunboundguide.ts), or a line of its own. */
  t?: number | string;
  /** What it is about, so the same thing keeps the same mark. */
  what?: string;
  /** Where it is in the end. `lift`: how far above the ground there. */
  spot?: Spot | null;
  lift?: number;
  /** Already a place that can be walked to: no way round is looked for. */
  near?: boolean;
};

// ——— small questions ———
const nearestFoe = (g: Sun, ok: (f: Foe) => boolean = () => true) => g.foes.filter((f) => foeAlive(f) && f.k !== "dummy" && f.k !== "partner" && ok(f)).sort((a, b) => gapTo(g, a) - gapTo(g, b))[0] as Foe | undefined;
const alive = (g: Sun, ok: (f: Foe) => boolean = () => true) => g.foes.filter((f) => foeAlive(f) && ok(f)).length;
const lead = (g: Sun) => leadOf(g);
/** From a later place's own numbers to the world's, and back. */
const at = (g: Sun, q: Spot): Spot => ({ x: standOf(g.mission)!.x + q.x, z: standOf(g.mission)!.z + q.z });
const own = (g: Sun): Spot => ({ x: g.x - standOf(g.mission)!.x, z: g.z - standOf(g.mission)!.z });
const off = (g: Sun, q: Spot) => gapTo(g, at(g, q));
/** Two needles and what they lean toward: the opening's trim, and every tow after it. */
const needles = (g: Sun): Step => {
  const p = lead(g).props, gap = (p.pull ?? 0) - (p.mark ?? 0), inside = Math.abs(gap) < (p.band ?? 0.2);
  return { k: "steer", t: inside && p.hold ? 1 : 0, what: "trim" + (p.wave ?? 0), lean: inside ? 0 : Math.round(gap * 40), n: p.wave ?? 0, of: 3, ...(inside && p.hold ? { pct: Math.min(100, Math.round((p.hold / 1.5) * 100)) } : {}) };
};
/** A pair of wheels with raised marks: take one, turn it, let it go. */
const wheel = (g: Sun, w: readonly Spot[], meet: readonly number[], name: string, desk: Spot, y?: number): Step => {
  const p = lead(g).props, spot = (s: Spot) => ({ ...at(g, s), ...(y === undefined ? {} : { y }) }),
    mine = [0, 1].find((i) => p["hands" + i] === g.seat + 1), bad = [0, 1].filter((i) => p["ring" + i] !== meet[i]);
  if (mine !== undefined) {
    const gap = meet[mine] - p["ring" + mine];
    return gap ? { k: "steer", t: 1, what: "ring" + mine, lean: gap, near: true, spot: spot(w[mine]), lift: 1.3 } : { k: "act", t: 2, what: "let" + mine, spot: spot(w[mine]), lift: 1.3, near: true };
  }
  if ((p.tries ?? 0) >= 2) return { k: "act", t: name === "dial" ? 3 : 4, what: "desk", spot: spot(desk), lift: 1.1, near: true };
  const i = bad.find((k) => !p["hands" + k]) ?? bad[0] ?? [0, 1].find((k) => p["hands" + k]) ?? 0;
  return { k: "act", t: 0, what: "wheel" + i, spot: spot(w[i]), lift: 1.3, n: 2 - bad.length, of: 2, name: (i ? "the right-hand " : "the left-hand ") + name + (name === "wheel" ? " at the desk" : " under the meter") };
};
/** What was marked last, so two that are as good as each other don't take turns. */
const HELD = new WeakMap<Sun, { key: string; id: string }>();
function choose<T extends { id: string } & Spot>(g: Sun, list: readonly T[], key: string, far: (o: T) => number): T | undefined {
  if (!list.length) return undefined;
  const best = list.reduce((a, b) => (far(b) < far(a) ? b : a)),
    was = HELD.get(g),
    old = was?.key === key ? list.find((o) => o.id === was.id) : undefined;
  // Something in reach wins at once; otherwise a new one has to be clearly nearer.
  const pick = old && far(best) > 4 && far(best) > far(old) - 5 ? old : best;
  HELD.set(g, { key, id: pick.id });
  return pick;
}
const left = <T extends { id: string }>(g: Sun, list: readonly T[]) => list.filter((o) => !g.props[o.id]);
/** The nearest thing still to be done on a list in a place's own numbers. */
const todo = <T extends { id: string } & Spot>(g: Sun, list: readonly T[]) => choose(g, left(g, list), g.mission + "." + g.stage, (o) => off(g, o));
const cutStep = (g: Sun, list: readonly ({ id: string } & Spot)[], t = 0, more: Partial<Step> = {}): Step | null => {
  const o = todo(g, list);
  return o ? { k: "cut", t, what: o.id, spot: at(g, o), n: list.length - left(g, list).length, of: list.length, ...more } : null;
};
/** The button of the nearest door of this stage that is still shut. */
const doorStep = (g: Sun, t: number, more: Partial<Step> = {}, ok: (d: Door) => boolean = () => true): Step | null => {
  const all = doorsOf(g.mission, g.stage), d = choose(g, left(g, all).filter(ok), "doors." + g.mission + "." + g.stage, (o) => gapTo(g, { x: o.sx, z: o.sz }));
  return d ? { k: "act", t, what: d.id, spot: { x: d.sx, z: d.sz, y: d.y - 1.35 }, lift: 1.4, ...(all.length > 1 ? { n: all.length - left(g, all).length, of: all.length } : {}), ...more } : null;
};
const fight = (g: Sun, t: number | string, ok?: (f: Foe) => boolean, more: Partial<Step> = {}): Step => {
  const f = nearestFoe(g, ok);
  return { k: "fight", t, what: "foes", spot: f ? { x: f.x, z: f.z, y: f.y } : null, lift: f ? SPECS[f.k].h : 1, near: !f || reach(g, f), n: undefined, ...more };
};
/** Can they be walked straight up to? Otherwise the way to them is what is shown. */
const reach = (g: Sun, f: Spot & { y: number }) => (g.mission === "shadow" ? wayTo(g.x, g.y, g.z, f.x, f.y, f.z)[0] === f.x : !standOf(g.mission) || clearWay(g.x, g.y, g.z, f.x, f.z, goneFrom(g)));
const duel = (g: Sun): Step => ({ k: "duel", t: 0 });
const choice = (): Step => ({ k: "choice", t: 0 });
/** The question once it has been put; until then, and after, nothing is asked. */
const answer = (g: Sun): Step => (g.choice ? choice() : auto(g.props.sworn ? "It is done" : "Listen"));
const auto = (t: number | string = 0): Step => ({ k: "auto", t });
/** Whoever the scene itself has put in the way. */
const casts = (g: Sun) => alive(g, (f) => f.tag === "cast");
/** A ground to be held: who is in the way of it, or how long it still has to be. */
const circle = (g: Sun, q: Spot, r: number, need: number, hold: number, clear: number, name: string): Step => {
  const p = lead(g).props, spot = at(g, q), inside = gapTo(g, spot) < r, here = standing(g).some((s) => gapTo(s, spot) < r), left = Math.ceil(need - (p.hold ?? 0)), f = p.block ? g.foes.find((o) => o.id === p.block) : undefined;
  if (f && foeAlive(f)) return { ...fight(g, clear, (o) => o === f), ring: r, left, why: (f.k === "warden" ? "A shield-bearer" : f.k === "duelist" ? "A duelist" : "One of the Guard") + " is inside the circle" };
  // Held long enough, and somebody still about: that is who it waits for.
  if (!left && casts(g)) return fight(g, "Finish the last of them", (o) => o.tag === "cast");
  return { k: here ? "hold" : "route", t: hold, what: "ring", spot, ring: r, left, near: inside, name, ...(here ? {} : { why: "It slips while nobody is there" }) };
};

// ——— Stormspire ———
/** Standing in something that is about to land: out of it, whatever else there is to do. */
const under = (g: Sun, rake: number | string, suns: number | string): Step | null => {
  const e = escape(g, g), l = own(g);
  if (!e && (g.stage === "spirewake" || g.stage === "spirerun") && hotAt(g, l.x, l.z, 1.2)) return { k: "wait", t: "Let it pass", what: "pass", quiet: true };
  return e && { k: "danger", t: e.k === "suns" ? suns : rake, what: "out", spot: at(g, e.at), lift: 0.4, near: true, to: "out of it" };
};

/** Out of the stripes, with the way on straight back through them: stand still until they are done. */
function passing(g: Sun, to: { x: number; z: number }): Step | null {
  const l = own(g), d = Math.hypot(to.x - l.x, to.z - l.z), far = Math.min(d, 7);
  for (let r = 0.4; r <= far + 0.4; r += 0.5) { const u = Math.min(r, far) / Math.max(0.01, d); if (hotAt(g, l.x + (to.x - l.x) * u, l.z + (to.z - l.z) * u, 0.45)) return { k: "wait", t: "Let it pass", what: "pass", spot: at(g, to), lift: 1, near: true }; }
  return null;
}

/** From in front of the sled to the bar behind it is round one side, not through the bomb. */
const roundSled = (g: Sun, h: { x: number; z: number }): Partial<Step> | null => {
  const l = own(g), s = l.x < 0 ? -1 : 1, side = SLED.w / 2 + 1.15;
  return l.z > h.z - 0.6 ? null : { spot: at(g, { x: s * side, z: Math.abs(l.x) < side - 0.5 ? l.z : h.z + 0.4 }), to: "to the way round" };
};

// ——— riding and gliding ———
/** How far to lean, and the point ahead it would bring you to. */
const lane = (g: Sun, s: number, want: number, t: number, more: Partial<Step> = {}): Step => ({ k: "steer", t, what: "lane", spot: ridePoint(s, want), lift: 9, near: true, lean: Math.round(want - g.ride!.off), ...more });
/** The next rock in the way, and the nearer side of it. On the way across to `goal`, one that stands between is passed on this side first. */
function openLane(g: Sun, rocks: readonly (readonly [number, number, number])[], goal?: number) {
  const r = g.ride!;
  for (const [s, o, w] of [...rocks].sort((a, b) => a[0] - b[0])) {
    const d = s - r.s - SADDLE,
      R = w + 11;
    if (d < -4 || d > 170) continue;
    if (Math.abs(r.off - o) > R) {
      if (goal === undefined || (Math.sign(goal - o) === Math.sign(r.off - o) && Math.abs(goal - o) > R)) continue;
      return { s, off: o + Math.sign(r.off - o) * (R + 2) };
    }
    // The side with room: not into the next one, and not off the edge.
    const sides = [o - R - 2, o + R + 2].filter((v) => Math.abs(v) < RIDE.half && !rocks.some(([s2, o2, w2]) => (s2 !== s || o2 !== o) && Math.abs(s2 - s) < 40 && Math.abs(v - o2) < w2 + 9));
    if (sides.length) return { s, off: sides.sort((a, b) => Math.abs(a - r.off) - Math.abs(b - r.off))[0] };
  }
  return null;
}
const lamps = (g: Sun): Step => {
  const c = courseOf(g.mission),
    s = g.sled;
  if (!s) return auto();
  const n = c.gates[Math.min(s.gate, s.of - 1)];
  return { k: "steer", t: 0, what: "gate" + s.gate, spot: n, lift: 4, near: true, n: s.gate, of: s.of, left: Math.max(0, Math.ceil(lead(g).sled!.left)) };
};

// ——— shade ———
const shaded = (g: Sun) => !inLight(g.x, g.y, g.z, goneFrom(g));
const shadeNear = (g: Sun): Spot => {
  const [x, z] = SHADES.reduce((a, b) => (Math.hypot(b[0] - g.x, b[1] - g.z) < Math.hypot(a[0] - g.x, a[1] - g.z) ? b : a));
  const [wx, wz] = roundTo(g.x, g.y, g.z, x, z, goneFrom(g));
  return { x: wx, z: wz };
};

/** The next stop on the way over open salt, or null when the last stretch is clear. */
function cross(g: Sun, to: Spot, t: number, name: string): Step | null {
  const w = crossing(g, to.x, to.z);
  if (!w.go) return { k: "wait", t, what: "beam", quiet: true, why: "Wait: the light is on the way across", name };
  if (Math.hypot(w.x - to.x, w.z - to.z) < 1) return null;
  return { k: shaded(g) ? "route" : "danger", t, what: "shade" + Math.round(w.x) + "," + Math.round(w.z), spot: w, near: true, to: "to cover", name };
}

// ——— the later places ———
/** Across the Black Storm: rib to rib, and only in a calm. */
function storm(g: Sun, to: Spot, then: Step, waitT: number): Step {
  const w = sagaWish(g, at(g, to));
  if (!w) return then;
  if (blownAbout(g)) return { k: "danger", t: "Raise your guard and hold it", what: "brace", spot: { x: w.x, z: w.z }, near: true, to: "to cover", why: "The wind has you" };
  // Already within a blade's reach of it: nothing to walk round.
  if (then.k === "cut" && then.spot && gapTo(g, then.spot) < 2.4) return then;
  if (w.hold && gapTo(g, at(g, to)) > 3) {
    // Until the wind has blown itself out and the next calm begins.
    const all = GUST.calm + GUST.warn + GUST.blow,
      wait = all - ((g.time + 2) % all);
    return { k: "wait", t: waitT, what: "lee", quiet: true, left: Math.max(1, Math.ceil(wait)), why: "The next blow is coming", name: then.name };
  }
  const direct = Math.hypot(w.x - at(g, to).x, w.z - at(g, to).z) < 2;
  return { ...then, spot: { x: w.x, z: w.z }, near: true, ...(direct ? {} : { to: "to cover" }) };
}
/** Over drowned streets: high ground, and the time there is. */
function tide(g: Sun, to: Spot, then: Step, waitT: number, airT: number): Step {
  const p = standOf(g.mission)!,
    y = g.y - p.gy,
    dry = dryFor(g.time, 1.1),
    deep = seaAt(g.time) - y;
  if (y < 2.6 && (deep > 1.2 || g.burn > 0.25 || (dry < 2.5 && off(g, to) > 4.5))) {
    // The nearest dry top, by its own ramp.
    const t = [...TERRACES, [SANCTUM.x, SANCTUM.z + 4, 34, 32] as const].map(([x, z]) => ({ x, z })).sort((a, b) => off(g, a) - off(g, b))[0];
    return { k: "danger", t: airT, what: "air", spot: at(g, t), left: g.burn > 0 ? Math.max(1, Math.ceil((1 - g.burn) * 7)) : undefined, to: "to high ground" };
  }
  const w = sagaWish(g, at(g, to));
  if (w?.hold && y > 2.6 && off(g, to) > 4) return { k: "wait", t: waitT, what: "ebb", quiet: true, left: ebb(g.time), why: "The streets are under water", name: then.name };
  return dry > 0 && y < 2.6 ? { ...then, why: "Dry for " + Math.ceil(dry) + " s" } : then;
}
const ebb = (t: number) => {
  for (let s = 0; s < 26; s++) if (seaAt(t + s) < 0.6) return s;
  return 26;
};
/** From shard to shard over nothing. */
function leaps(g: Sun, to: Spot, then: Step, edgeT: number, airT: number): Step {
  const p = standOf(g.mission)!,
    goal = at(g, to),
    b = shardAt(p, goal.x, goal.z),
    a = shardAt(p, g.x, g.z);
  if (!g.floor) {
    const w = sagaWish(g, goal);
    return { ...then, k: "route", t: airT, what: "land" + (w ? shardAt(p, w.x, w.z) : ""), spot: w && { x: w.x, z: w.z }, near: true, to: "to the shard" };
  }
  if (a < 0 || b < 0 || a === b) return then;
  const n = leapTo(a, b),
    [x, z] = SHARDS[n],
    w = sagaWish(g, goal);
  // The take-off edge first, then the landing.
  return w && !w.jump ? { ...then, k: "route", t: edgeT, what: "edge" + a + "-" + n, spot: { x: w.x, z: w.z }, near: true, to: "to the edge" } : { ...then, k: "route", t: airT, what: "land" + n, spot: { x: p.x + x, z: p.z + z }, near: true, to: "to the next shard" };
}
/** A dark corner to stand in while they look: behind something solid, away from the lamps. */
function corner(g: Sun, from: Spot): Spot | null {
  const p = standOf(g.mission)!;
  const spots = [...p.posts.map((q) => ({ x: q.x, z: q.z, r: q.r })), ...p.boxes.filter((b) => b.k === "crate").map((b) => ({ x: b.x, z: b.z, r: Math.max(b.w, b.d) / 2 }))].map((q) => {
    const x = p.x + q.x,
      z = p.z + q.z,
      d = Math.hypot(x - from.x, z - from.z) || 1;
    return { x: x + ((x - from.x) / d) * (q.r + 0.7), z: z + ((z - from.z) / d) * (q.r + 0.7) };
  });
  const lit = (q: Spot) => p.lamps.some(([x, z], i) => !g.props["lamp" + i] && Math.hypot(p.x + x - q.x, p.z + z - q.z) < 8);
  return spots.filter((q) => gapTo(g, q) < 13 && gapTo(g, q) > 1.2 && !lit(q)).sort((a, b) => gapTo(g, a) - gapTo(g, b))[0] ?? null;
}
const wave = (g: Sun, of: number): Partial<Step> => ({ n: Math.min(of, g.props.band ?? 1), of });
/** Beside the hauler, out from under its wheels. */
const flank = (g: Sun, ahead: number): Spot => {
  const p = roadPoint((g.props.haul ?? 4) + ahead);
  return at(g, { x: p.x + Math.cos(p.h) * 4.4, z: p.z + Math.sin(p.h) * 4.4 });
};
const byWheel = (g: Sun) => standing(g).some((p) => gapTo(p, at(g, roadPoint(g.props.haul ?? 4))) < HAUL.near);
/** How the hauler is, and how many are at it. */
const hull = (g: Sun) => {
  const o = at(g, roadPoint(g.props.haul ?? 4)),
    n = alive(g, (f) => Math.hypot(f.x - o.x, f.z - o.z) < 9);
  return "Hauler " + Math.round((g.props.hull ?? 1) * 100) + "%" + (n ? " · " + n + " at her" : "");
};
/** Behind which pillar the Sovereign's light can't reach: only ones that really stand between. */
function pillar(g: Sun, f: Foe): Spot | null {
  const p = standOf(g.mission)!;
  return p.posts.map((c) => {
    const x = p.x + c.x,
      z = p.z + c.z,
      d = Math.hypot(x - f.x, z - f.z) || 1;
    return { x: x + ((x - f.x) / d) * (c.r + 1), z: z + ((z - f.z) / d) * (c.r + 1) };
  }).filter((q) => gapTo(g, q) < 13 && clearWay(g.x, g.y, g.z, q.x, q.z, goneFrom(g))).sort((a, b) => gapTo(g, a) - gapTo(g, b))[0] ?? null;
}
const bout = (g: Sun, t: number, done: number): Step => {
  const n = alive(g);
  return n ? { ...fight(g, t), why: n > 1 ? n + " still standing" : undefined } : auto(done);
};

function banner(g: Sun, i: number): Step {
  const b = BANNERS[i],
    spot = { x: b.x, z: b.z },
    names = ["the bread oven", "the rope lift", "the unfinished house"];
  if (g.props.raised) return auto(2);
  if (g.props.standard) return { k: "cut", t: 0, what: "standard", spot, name: "the standard by " + names[i] };
  const inside = gapTo(g, b) < BANNER_REACH,
    held = standing(g).some((p) => gapTo(p, b) < BANNER_REACH),
    near = g.foes.filter((f) => foeAlive(f) && Math.hypot(f.x - b.x, f.z - b.z) < BANNER_REACH),
    pct = Math.round(clamp(g.props.hold ?? 0, 0, 1) * 100),
    up = g.allies.filter((a) => a.s !== "dead" && a.s !== "broken").length,
    warn = up === 1 && g.allies.length > 1 ? "One ally left standing" : undefined;
  if (near.length && held) return { ...fight(g, "Clear the cloth ring", (f) => near.includes(f)), pct, ring: BANNER_REACH, why: near.length + " inside the ring" };
  return { k: inside ? "hold" : "route", t: held || inside ? 1 : "Return to the cloth ring", what: "ring", spot, pct, ring: BANNER_REACH, name: names[i], why: held ? warn : "It slips while nobody is there" };
}

const AT_TOLL = (x: number, z: number, y = TOLL.y): Spot => ({ x: TOLL.x + x, z: TOLL.z + z, y });
const within = (g: Sun) => Math.abs(g.x - TOLL.x) < 31 && Math.abs(g.z - TOLL.z) < 27;
/** From the gun: whatever there is to hit next, wherever it has flown to. */
const prey = (g: Sun): Partial<Step> => { const m = flightMarks(g, 0)[0]; return m ? { spot: { x: m.at[0], z: m.at[2], y: m.at[1] }, lift: 0, near: true } : {}; };
const PLACED: Record<string, (g: Sun) => Step> = {
  // ——— Act I ———
  // ——— Reenacted: the assault on Orris ———
  "r_drop.contact": (g) => (lead(g).props.shard === undefined ? { k: "aim", t: 0, what: "shard", ...prey(g) } : auto(1)),
  "r_drop.screen": (g) => {
    const p = lead(g).props, n = [0, 1].filter((i) => p["rd" + i] !== undefined).length;
    return n > 1 ? auto(1) : { k: "aim", t: 0, what: "raiders", n, of: 2, ...prey(g) };
  },
  "r_drop.breach": (g) => {
    const p = lead(g).props, n = p.jn ?? 0;
    return n >= LOCK.joints ? auto(2) : { k: showing(g.st, p.jc) > 0.25 ? "aim" : "wait", t: showing(g.st, p.jc) > 0.25 ? 0 : 1, what: "joint" + n, n, of: 3, quiet: true, ...prey(g) };
  },
  "r_drop.storm": (g) => ((lead(g).props.wave ?? 0) > 2 ? auto(3) : (lead(g).props.waveAt ?? 9e9) > g.st ? { ...auto(2), n: lead(g).props.wave ?? 0, of: 3 } : needles(g)),
  "r_drop.guns": (g) => {
    const p = lead(g).props, left = DRUMS.map((d, i) => i).filter((i) => p[DRUMS[i].id] === undefined), any = left.some((i) => faceOf(i, g.time) > 0.25);
    return left.length ? { k: any ? "aim" : "wait", t: any ? 0 : 1, what: "drums", n: 2 - left.length, of: 2, quiet: true, ...prey(g) } : auto(2);
  },
  "r_drop.land": (g) => {
    const p = lead(g).props, spot = { x: g.x, z: g.z + 0.4, y: g.y };
    if (!p.bar && !p.green) return { k: "act", t: 0, what: "bar", spot, lift: 0.9, near: true };
    return p.green ? (p.bar ? { k: "act", t: 2, what: "release", spot, lift: 0.9, near: true } : auto(2)) : auto(p.fly >= DOWN ? 3 : 1);
  },
  "r_drop.exit": (g) => {
    const d = doorStep(g, 0, { near: true, name: "the button by the side hatch" });
    if (d) return d;
    return casts(g) ? fight(g, 1, (f) => f.tag === "cast") : { k: "route", t: 2, what: "arch", spot: at(g, PORT.arch), name: "the basalt arch" };
  },
  "r_shore.beach": (g) => {
    const p = lead(g).props, shelter = p.bellAt !== undefined && g.st - p.bellAt < 1.9, side = p.right ? PORT.right : PORT.left, me = own(g);
    // Round the broken landing foot, on the side that is open, and then the wall.
    const spot = me.z > 94 ? side : me.z > 78 && Math.abs(me.x) < 9 ? { x: side.x, z: 76 } : { x: 0, z: 67 };
    return { k: "route", t: 0, what: "wall", spot: at(g, spot), near: true, name: "the opening by the white standard", ...(shelter ? { why: "The bell: get behind something" } : {}) };
  },
  "r_shore.wall": (g) => {
    const p = lead(g).props;
    if (p.held) return auto(4);
    if (!p.shield) return fight(g, 0, (f) => f.tag === "cast");
    if (!p.standard) return { k: "cut", t: 1, what: "standard", spot: at(g, { x: PORT.standard.x + 3.4, z: PORT.standard.z }), lift: 1.4, name: "the iron standard" };
    return circle(g, PORT.standard, PORT.ring, PORT.hold, 2, 3, "the customs wall");
  },
  "r_shore.port": (g) => {
    const p = lead(g).props, me = own(g), base = standOf(g.mission)!.gy, more = { n: p.held ?? 1, of: 3 };
    if (p.yard && p.battery) return { ...auto(10), ...more };
    if (wanted(g) === "yard") {
      if (me.x > -34) return { k: "route", t: 0, what: "yard", spot: at(g, PORT.yardGate), ...more, name: "the way down to the fleet yard" };
      const c = choose(g, PORT.clamps.filter((q) => !p[q.id]), "clamps", (q) => off(g, q));
      if (c) return { k: "act", t: 1, what: c.id, spot: { ...at(g, c), y: base + PORT.low }, lift: 1.3, ...more, name: "a red clamp on the grey skimmer" };
      const s = { x: PORT.skimmer.x + 5.2, z: skimmerAt(p.skim ?? 0) };
      return (p.skim ?? 0) < 1 ? { k: "hold", t: 2, what: "skimmer", spot: at(g, s), ring: 5, near: true, pct: Math.round((p.skim ?? 0) * 100), name: "beside the skimmer" } : fight(g, 3, (f) => f.tag === "cast");
    }
    const top = base + PORT.plateau;
    if (p.spinBy) return p.spinBy === g.seat + 1 ? { ...needles(g), t: Math.abs((p.pull ?? 0) - (p.mark ?? 0)) < p.band && p.hold ? 8 : 7, n: (p.wave ?? 1) - 1, of: 2 } : auto("Cover the spindle");
    if (g.y < top - 2) return { k: "route", t: 4, what: "stairs", spot: Math.abs(me.x - PORT.stairs.x) < 4.4 && me.z < PORT.stairs.z0 + 3 && me.z > PORT.incline.z0 - 2 ? { ...at(g, { x: PORT.stairs.x, z: me.z < -30 ? PORT.incline.z1 : PORT.stairs.z1 }), y: top } : me.z < -30 ? at(g, { x: PORT.incline.x, z: PORT.incline.z0 + 1 }) : at(g, { x: PORT.stairs.x, z: PORT.stairs.z0 + 1 }), ...more, name: "the stairs up from the market" };
    if (p.capDown === undefined) return p.captain ? { ...fight(g, 5, (f) => f.tag === "cast"), ...more } : { k: "route", t: 4, what: "slab", spot: { ...at(g, { x: 57, z: -23 }), y: top }, ...more, name: "through the slab" };
    return { k: "act", t: 6, what: "spindle", spot: { ...at(g, { x: PORT.spindle.x - 1.9, z: PORT.spindle.z + 0.6 }), y: top }, lift: 1.2, ...more, name: "the rotating spindle" };
  },
  "r_shore.return": (g) => {
    const p = lead(g).props;
    if ((p.hold ?? 0) >= PORT.railHold) return fight(g, 2, (f) => f.tag === "cast");
    return circle(g, PORT.rail, PORT.railRing, PORT.railHold, 0, 1, "the rail terminus");
  },
  "r_shore.spirewake": (g) => under(g, 1, 1) ?? passing(g, { x: 0, z: BLUE.z + 2.4 }) ?? { k: "route", t: 0, what: "arch", spot: at(g, { x: 0, z: BLUE.z + 2.4 }), lift: 2, name: "the blue arch", ...(stuckFor(g) > 14 ? { why: "Go round either shed, and stop behind it when the stripes appear" } : {}) },
  "r_shore.spirebase": (g) => {
    const p = lead(g).props, d = under(g, 9, 9), n = (p.clasp0 ? 1 : 0) + (p.clasp1 ? 1 : 0);
    if (d) return { ...d, t: "Get out of the marked strip" };
    const list = (g.spire?.m ?? []).filter((m) => m.k === "crab" && m.s !== "dead"), m = choose(g, list.map((q) => ({ ...q, id: "crab" + q.id })), "crabs", (q) => off(g, q));
    if (!m) return auto(0);
    const real = list.find((q) => "crab" + q.id === m.id)!, open = bare(real);
    if (m.s === "click" || m.s === "pounce") return { k: "wait", t: 1, what: m.id + "c", spot: at(g, m), lift: 0.7, near: true, n, of: 2 };
    return { k: "cut", t: open ? 2 : 0, what: m.id, spot: at(g, m), lift: 0.7, near: off(g, m) < 6, n, of: 2, name: "a clamp on the sled", ...(stuckFor(g) > 8 ? { why: "Sidestep its leap: it bites the ground and shows its light" } : {}) };
  },
  "r_shore.spirepush": (g) => {
    const p = lead(g).props, s = p.sled ?? 0, mine = gripOf(lead(g), g), d = under(g, mine === undefined ? 3 : 5, mine === undefined ? 4 : 5), m = { n: Math.floor(s), of: SLED.run, unit: "m" as const };
    if (d) return { ...d, ...m };
    const on = (g.spire?.m ?? []).find((q) => q.k === "crab" && q.s === "latch");
    if (on) return { k: "cut", t: 2, what: "crab" + on.id, spot: at(g, on), lift: 0.7, near: true, ...m, why: "It holds the sled" };
    // Something of theirs, open, within reach.
    const soft = (g.spire?.m ?? []).find((q) => bare(q) && off(g, q) < 6.5);
    if (soft && mine === undefined) {
      // Open, but under a mark: nobody is sent in after it.
      const to = soft.k === "ram" ? { x: soft.x - Math.sin(soft.h) * 2.2, z: soft.z + Math.cos(soft.h) * 2.2 } : soft, hot = passing(g, to);
      return hot ? { ...hot, ...m } : { k: "cut", t: soft.k === "kite" ? "Hit the open hinge" : soft.k === "ram" ? "Strike the vent at its back" : "Strike its lit underside", what: "soft" + soft.id, spot: at(g, to), lift: soft.k === "kite" ? 2.4 : 0.8, near: true, ...m };
    }
    if (mine !== undefined) {
      const to = SLED.catches.find((c) => c > s) ?? SLED.run;
      return { k: "steer", t: 1, what: "catch" + to, spot: at(g, sledAt(to)), lift: 1.6, near: true, lean: Math.abs(p.sledx ?? 0) > 0.2 ? Math.round(-(p.sledx ?? 0) * 40) : 0, ...m, name: to === SLED.run ? "the lit cradle" : "the next brake catch" };
    }
    const i = p.grip0 && !p.grip1 ? 1 : 0, h = handleAt(s, i, p.sledx ?? 0);
    if (p.grip0 && p.grip1) return { k: "free", t: "Cover them", what: "cover", ...m };
    const wait = passing(g, h);
    if (wait) return { ...wait, ...m };
    return { k: "act", t: p.grip0 && standing(g).length > 1 ? "Push with them, or cover them" : 0, what: "handle", spot: at(g, h), lift: 1, name: "the sled's handle", ...m, ...(lead(g).props.hint && stuckFor(g) > 8 ? { why: "Let go and dodge when the water stripes appear, then take it again" } : {}), ...roundSled(g, h) };
  },
  "r_shore.spirelock": (g) => {
    const p = lead(g).props, mine = gripOf(lead(g), g), pct = Math.round(((p.seated ?? 0) / SLED.seat) * 100);
    if (p.locked !== undefined) return auto(2);
    if (mine !== undefined) return { k: "steer", t: 1, what: "seat", spot: at(g, sledAt(SLED.run + 1)), lift: 1.6, near: true, lean: 0, pct };
    if (p.grip0 && p.grip1) return { k: "free", t: "Cover them", what: "cover", pct };
    return { k: "act", t: 0, what: "handle", spot: at(g, handleAt(SLED.run, p.grip0 ? 1 : 0)), lift: 1, near: true, name: "the sled's handle", pct, ...roundSled(g, handleAt(SLED.run, 0)) };
  },
  "r_shore.spirerun": (g) => {
    const l = own(g), d = under(g, "Get out of the marked strip", "Get out of the rings"), all = lead(g).party, n = all.filter((q) => inVault(own(q).x, own(q).z)).length, many = all.length > 1 ? { n, of: all.length } : {};
    if (d) return { ...d, ...many };
    const hurt = all.find((q) => q.down && !q.away && q !== g);
    if (hurt && gapTo(g, hurt) < 40) return { k: "act", t: 2, what: "lift" + hurt.seat, spot: { x: hurt.x, z: hurt.z, y: hurt.y }, lift: 1, ...many, name: hurt.name };
    if (inVault(l.x, l.z)) return { ...auto(1), ...many };
    // Along the lights, one after another, and then in.
    const i = RETREAT.reduce((b, [x, z], k) => (Math.hypot(x - l.x, z - l.z) < Math.hypot(RETREAT[b][0] - l.x, RETREAT[b][1] - l.z) ? k : b), 0), to = i >= RETREAT.length - 1 ? [VAULT.x + 1, VAULT.z + 2] : RETREAT[i + 1];
    const next = i >= RETREAT.length - 2 ? { x: VAULT.x + 1, z: VAULT.z + 2.4 } : { x: to[0], z: to[1] }, wait = passing(g, next);
    if (wait) return { ...wait, ...many };
    return { k: "route", t: 0, what: "door", spot: at(g, next), lift: 1.8, ...many, name: "the blast doors in the west shed" };
  },
  "r_shore.spirefall": (g) => {
    const p = lead(g).props;
    if (p.won) return { k: "act", t: 2, what: "seven", spot: at(g, { x: -64, z: 14 }), lift: 1.4, near: true, name: "Seven's open door" };
    if (p.boom !== undefined && !p.blastdoor && g.st - p.boom >= FALL.doors) return doorStep(g, 3, { near: true, name: "the button inside the doors" })!;
    return p.boom !== undefined ? auto(1) : { k: "act", t: 0, what: "trigger", spot: at(g, { x: VAULT.trigger.x, z: VAULT.trigger.z + 0.9 }), lift: 0.6, near: true, name: "the trigger under the window" };
  },
  "r_crown.climb": (g) => {
    const p = lead(g).props, n = [0, 1, 2].filter((i) => p["rd" + i] !== undefined).length;
    if (n < 3) return p.ra0 === undefined ? auto(1) : { k: "aim", t: 0, what: "escorts", n, of: 3, ...prey(g) };
    if (p.locked) return auto(1);
    if ((p.wave ?? 1) < 3) return (p.waveAt ?? 9e9) > g.st ? auto(1) : { ...needles(g), t: Math.abs((p.pull ?? 0) - (p.mark ?? 0)) < p.band && p.hold ? 3 : 2, n: (p.wave ?? 1) - 1, of: 2 };
    return p.fist ? { k: "act", t: 5, what: "lock", spot: { x: g.x, z: g.z - 0.8, y: g.y }, lift: 1, near: true } : { k: "wait", t: 4, what: "fist", quiet: true };
  },
  "r_crown.bridge": (g) => {
    const p = lead(g).props;
    if (!p.barrier) return casts(g) ? { ...fight(g, 0, (f) => f.tag === "cast"), pct: Math.min(99, Math.round((p.liftAt ?? 0) * 12.5)) } : { k: "route", t: 0, what: "barrier", spot: at(g, { x: 0, z: CITY.barrier.z + 6 }), name: "the jammed barrier" };
    if (p.arch) return { k: "route", t: 6, what: "arch", spot: at(g, { x: 0, z: 20 }), name: "the fallen arch" };
    if (casts(g)) return fight(g, 2, (f) => f.tag === "cast");
    if (own(g).z > 46) return { k: "route", t: 1, what: "gatehouse", spot: at(g, { x: 0, z: 36 }), name: "the gatehouse" };
    const w = wheel(g, CITY.wheels, GATE.meet, "wheel", { x: 0, z: 34 });
    return { ...w, t: typeof w.t === "number" ? 3 + Math.min(2, w.t) : w.t };
  },
  "r_crown.square": (g) => {
    const p = lead(g).props, left = CITY.standards.filter((s) => !p[s.id]), s = choose(g, left, "standards", (q) => off(g, q));
    if (!s) return auto(2);
    return { k: "cut", t: off(g, s) < 3.4 ? 1 : 0, what: s.id, spot: at(g, s), lift: 1.4, n: 2 - left.length, of: 2, name: "the red flag" };
  },
  "r_crown.marshal": (g) => (lead(g).props.yield ? auto("It is over") : duel(g)),
  "r_crown.claim": (g) => {
    const p = lead(g).props;
    if (!p.sealed) return { k: "act", t: 0, what: "seal", spot: at(g, CITY.seal), lift: 0.4, name: "the command seal on the stones" };
    if (!p.slot) return { k: "act", t: 1, what: "column", spot: at(g, { x: 0, z: CITY.column.z + 1.9 }), lift: 1.2, name: "the black column" };
    if (!p.push) return { k: "act", t: 2, what: "handle", spot: at(g, { x: CITY.handles[1].x + 0.8, z: CITY.handles[1].z }), lift: 1.1, name: "the handle on the right" };
    return { k: "auto", t: 3, what: "cities", n: p.cities ?? 0, of: 6 };
  },
  "r_crown.record": (g) => (g.choice ? { ...choice(), t: 1 } : auto(0)),
  "r_crown.passage": (g) => {
    const p = lead(g).props;
    if (p.off) return auto(2);
    return p.sabre ? { k: "act", t: 1, what: "heron", spot: at(g, { x: CITY.heron.x + 6, z: CITY.heron.z }), lift: 1.3, name: "the Pale Heron" } : { k: "act", t: 0, what: "sabre", spot: at(g, { x: CITY.heron.x, z: CITY.heron.z + 2.4 }), lift: 1.2, name: "Eska, by the rail" };
  },
  "r_market.paper": (g) => {
    const p = lead(g).props, left = MARKET.stalls.filter((s) => p[s.id] === undefined), more = { n: 3 - left.length, of: 3 };
    if (p.held) return { ...auto(1), ...more };
    const s = choose(g, left, "stalls", (o) => off(g, o));
    return s ? { k: "act", t: 0, what: s.id, spot: at(g, { x: s.x + Math.sign(s.x) * 1.4, z: s.z }), lift: 1.3, ...more, name: "the stall with the open hand on its slips" } : { k: "route", t: 2, what: "ramp", spot: at(g, { x: 0, z: 9 }), name: "the ramp down to the yard" };
  },
  "r_market.queue": (g) => {
    const p = lead(g).props, floor = standOf(g.mission)!.gy + MARKET.low, left = MARKET.shades.filter((s) => !p[s.id]);
    if (left.length && g.y > floor + 0.9 && own(g).x > 15 && own(g).z < 1) return { k: "act", t: 1, what: "weight", spot: { ...at(g, MARKET.weight), y: floor - MARKET.low + MARKET.roof }, lift: 1.2, near: true, name: "the public counterweight on the roof" };
    if (left.length) return { k: "act", t: 0, what: left[0].id, spot: { ...at(g, { x: left[0].x, z: left[0].z + 0.9 }), y: floor }, lift: 1.4, n: 2 - left.length, of: 2, name: "the shade standing in the lane" };
    return { k: "route", t: 2, what: "cart", spot: { ...at(g, { x: 1.9, z: Math.max(-44, cartAt(p.cart ?? 0) + 3) }), y: floor }, near: (p.cart ?? 0) < 0.6, name: "the well court" };
  },
  "r_market.audit": (g) => {
    const p = lead(g).props, y = standOf(g.mission)!.gy + MARKET.low;
    if (p.plateUp) return auto(5);
    if (p.matched !== undefined && g.st - p.matched < 8) return auto("Listen");
    if (p.matched !== undefined) return { k: "act", t: 4, what: "plate", spot: { ...at(g, MARKET.plate), y }, lift: 0.7, name: "the plate under the meter" };
    return wheel(g, MARKET.dials, DIALS.meet, "dial", { x: 0, z: MARKET.plate.z + 0.6 }, y);
  },
  "r_market.hour": (g) => (g.choice ? { ...choice(), t: 1 } : lead(g).props.sworn || g.st < 4 ? auto(2) : { k: "route", t: 0, what: "booth", spot: { ...at(g, { x: MARKET.booth.x, z: MARKET.booth.z + 0.6 }), y: standOf(g.mission)!.gy + MARKET.low }, name: "the speaking booth" }),
  "r_return.cross": (g) => {
    // Somebody left behind on an earlier platform is told about their own next leap.
    const me = own(g), here = g.floor ? padAt(me.x, me.z) : -1, n = here >= 0 ? Math.min(3, here + 1) : (lead(g).props.pad ?? 1), o = DOCK.pads[n], land = at(g, { x: o.x, z: n > 2 ? -7 : o.z }),
      more = { n: Math.max(0, n - 1), of: 3, name: n > 2 ? "the cabin floor" : "the lit platform" };
    if (here === 3) return { k: "route", t: 2, what: "cabin", spot: at(g, { x: 0, z: -14 }), near: true, name: "the middle of the cabin" };
    const a = DOCK.pads[Math.max(0, here)], tz = a.z - a.d / 2 + 0.7, k = (tz - a.z) / ((n > 2 ? -7 : o.z) - a.z), ex = a.x + (o.x - a.x) * k;
    if (g.floor && Math.hypot(me.x - ex, me.z - tz) > 0.85) return { k: "route", t: 0, what: "edge" + n, spot: at(g, { x: ex, z: tz }), near: true, to: "to the edge", ...more };
    return { k: "route", t: 1, what: "pad" + n, spot: land, near: true, to: g.floor ? "to the next platform" : "to the platform", ...more };
  },
  "r_return.tow": (g) => (!lead(g).props.atBay ? { k: "route", t: 3, what: "bay", spot: at(g, { x: DOCK.bay.x - 0.4, z: DOCK.bay.z }), name: "the two needles beside the opening" } : (lead(g).props.wave ?? 0) > 2 ? auto("She's through. Let it settle") : lead(g).props.waveAt > g.st ? auto(2) : needles(g)),
  "r_return.test": (g) => {
    const p = lead(g).props, left = DOCK.prompts.filter((q) => !p[q.id]), n = 3 - left.length;
    if (n > 1) return auto(2);
    if (!p.tapNew || g.st < 1.6 || (p.lastAsk && g.st - p.lastAsk < 3.6)) return { ...auto(1), n, of: 2 };
    const q = choose(g, left, "prompts", (o) => off(g, o))!;
    return { k: "act", t: 0, what: q.id, spot: at(g, q), lift: 1.2, n, of: 2, name: "the console" };
  },
  "r_return.refuse": (g) => {
    const p = lead(g).props, n = [0, 1, 2].filter((i) => p["dead" + i]).length;
    if (p.plateOut) return auto(3);
    if (p.still2) return g.st - p.still2 > 1 ? { k: "act", t: 2, what: "plate", spot: at(g, DOCK.plate), lift: 1.1, name: "the plate on the console" } : auto(3);
    const t = g.st - (p.pAt ?? 1e9), here = off(g, DOCK.stand) < 6;
    return { k: "hold", t: t > 0 ? 0 : 1, what: "pulse", spot: at(g, DOCK.stand), ring: 6, near: here, n, of: 3, ...(t > 0 ? { pct: Math.min(100, Math.round((t / (PULSE.warn + PULSE.fly)) * 100)) } : {}), name: "the middle of the cabin" };
  },
  "r_line.inspect": (g) => {
    const p = lead(g).props;
    if (!p.stood) return g.st < 9 ? auto(0) : { k: "act", t: 1, what: "rise", spot: { x: g.x, z: g.z + 0.4, y: g.y }, lift: 0.9, near: true };
    const s = asked(lead(g)), y = standOf(g.mission)!.gy;
    if (!s) return auto(4);
    if (g.st - (p.siteAt ?? -9) <= 3) return { ...auto(4), n: s.n, of: 3 };
    return { k: "act", t: s.id === "site2" ? 3 : 2, what: s.id, spot: { ...at(g, s.at), y: y + s.y }, lift: 1.5, n: s.n, of: 3, name: { site0: "the yard keeper at the gate", site1: "the pump keeper at the foot of the stairs", site2: "the plate on the leg of the arch" }[s.id] };
  },
  "r_line.cutoff": (g) => {
    const p = lead(g).props;
    if (p.revoked) return alive(g) ? fight(g, 0) : auto(4);
    if (alive(g)) return fight(g, 0);
    if (g.st < 4) return { k: "route", t: 0, what: "wall", spot: at(g, { x: 0, z: 66 }), name: "the customs wall" };
    const w = wheel(g, HOME.wheels, HOME.meet, "wheel", { x: 0, z: 50 });
    return { ...w, t: typeof w.t === "number" ? 1 + Math.min(2, w.t) : w.t };
  },
  "r_line.vote": (g) => {
    const p = lead(g).props, k = lead(g).save.picks;
    if (p.polled) return { ...auto(3), n: p.n ?? 0, of: 6 };
    const t = k?.witness === "sealed" && !p.packet ? 0 : k?.market === "ren" && !p.taught ? 1 : 2;
    return { k: "act", t, what: "table" + t, spot: at(g, HOME.table), lift: 1.2, name: "the table in the market" };
  },
  "r_line.descent": (g) => ((lead(g).props.wave ?? 0) > 2 ? auto(3) : (lead(g).props.waveAt ?? 9e9) > g.st ? { ...auto(2), n: lead(g).props.wave ?? 0, of: 3 } : needles(g)),
  "r_line.after": (g) => {
    const p = lead(g).props;
    if (p.whistle) return auto(5);
    if (p.did) return { k: "route", t: 4, what: "arch", spot: at(g, { x: 0, z: 99 }), name: "the basalt arch" };
    return { k: "act", t: ["open", "exile", "hollow", "sun"].indexOf(endingOf(g)), what: "deed", spot: at(g, deedAt(g.props.end)), lift: 1.3, name: "the people waiting by the landing foot" };
  },
  "ashes.fall": (g) => (g.st > 17.5 && g.st < 25.5 && !g.props.lever ? { k: "act", t: 1, what: "lever", left: Math.ceil(25.5 - g.st) } : auto()),
  "ashes.wake": (g) => (g.st > 5 ? { k: "act", t: 0, what: "blade", spot: { x: 0.95, z: 3.4, y: WRECK.y }, near: true, name: "Mourning Star, by the console" } : auto("Wake")),
  "ashes.blade": (g) => (g.props.katana ? auto("Match your grip") : { k: "act", t: 0, what: "grip" }),
  "ashes.cut": (g) => {
    const i = OBSTACLES.findIndex((o) => !g.props[o.id]),
      o = OBSTACLES[i];
    if (!o) return { k: "route", t: 3, what: "out", spot: { x: 0, z: -16 }, near: true, name: "the way out of the hull" };
    return { k: "cut", t: i, what: o.id, spot: { x: 0, z: o.z, y: WRECK.y }, near: true, lift: 1.5, n: i, of: 3, line: o.need === "down" ? Math.PI / 2 : o.need === "side" ? 0 : undefined, name: o.name.toLowerCase() };
  },
  "ashes.supplies": (g) => {
    const o = choose(g, left(g, SUPPLIES), "supplies", (s) => gapTo(g, s));
    return o ? { k: "act", t: 0, what: o.id, spot: o, lift: 0.5, n: SUPPLIES.length - left(g, SUPPLIES).length, of: SUPPLIES.length, name: "the " + o.name.toLowerCase() } : auto("All four. Look up");
  },
  "ashes.patrol": (g) => ({ ...fight(g, g.props.wave2 ? 1 : 0), why: !g.props.wave1 ? "They are still landing" : alive(g) ? alive(g) + " left" : undefined }),
  "ashes.cross": (g) => {
    if (g.z > -188) return { k: "route", t: 0, what: "gate", spot: { x: g.x < 40 ? 35.4 : 44.4, z: -190 }, name: "the stone arch" };
    const up = g.y > TEMPLE.y - 0.3,
      foot = { x: TEMPLE.x, z: TEMPLE.z + TEMPLE.d / 2 + TEMPLE.stairs + 1.5 };
    if (up && Math.hypot(g.x - TEMPLE.x, g.z - TEMPLE.z) < 15) return { ...fight(g, 2, (f) => f.seen && gapTo(g, f) < 16), why: "Nobody may follow you onto the stone" };
    const lane = Math.abs(g.x - TEMPLE.x) < 6.5 && g.z < foot.z + 1.5;
    return up || lane ? { k: "route", t: 1, what: "temple", spot: { x: TEMPLE.x, z: TEMPLE.z + 12, y: TEMPLE.y }, near: true, name: "the temple platform" } : { k: "route", t: 1, what: "temple", spot: foot, to: "to the steps", name: "the temple steps" };
  },
  "ashes.boss": duel,
  "ashes.swallow": (g) => (g.st < 24 ? { k: "danger", t: 0, what: "stone", spot: g.y < TEMPLE.y - 1.2 ? { x: TEMPLE.x, z: TEMPLE.z + 12, y: TEMPLE.y } : null, quiet: true, name: "the temple platform" } : auto(1)),

  "horizon.mount": () => ({ k: "act", t: 0, what: "sled", spot: SLED_START, name: "the Drift Sled" }),
  "horizon.run": lamps,
  "horizon.arrive": (g) => {
    const w = siteAt("well");
    if (!g.props.given) return { k: "act", t: 0, what: "well", spot: w, name: "Seli, at the well" };
    if (!g.props.noon || g.props.shot) return auto(2);
    const i = choose(g, JUGS.flatMap((j, k) => (g.props["jug" + k] ? [] : [{ id: "jug" + k, x: j[0], z: j[2], y: j[1] - 1.75 }])), "jugs", (j) => gapTo(g, j));
    return { k: "aim", t: 1, what: i?.id ?? "well", spot: i ?? w, lift: i ? 1.75 : 1, near: true, soft: true, n: JUGS.filter((_, k) => g.props["jug" + k]).length, of: JUGS.length, why: g.st - g.props.given > 12.5 ? "Optional. Seli is by the well" : "Optional" };
  },

  "master.stones": (g) => {
    const s = choose(g, left(g, SLABS), "slabs", (o) => gapTo(g, o));
    return s ? { k: "cut", t: 0, what: s.id, spot: s, lift: 1.9, line: s.line, n: 3 - left(g, SLABS).length, of: 3, name: ["the lintel stone", "the needle stone", "the split stone"][SLABS.indexOf(s)] } : auto(1);
  },
  "master.circle": (g) => {
    const d = Math.hypot(g.x - THAL.x, g.z - THAL.z);
    // The middle of a side: the corners have pillars.
    return d > 19 ? { k: "route", t: 0, what: "ring", spot: { x: THAL.x + clamp(g.x - THAL.x, -6, 6), z: THAL.z + 14 }, to: "to the entrance", name: "Nahl's ring" } : { k: "route", t: 0, what: "ring", spot: { x: THAL.x, z: THAL.z + 6, y: THAL.y }, name: "the middle of the ring" };
  },
  "master.nahl": duel,
  "master.oath": answer,

  "shadow.watch": (g) => ({ k: "route", t: 0, what: "gap", spot: AT_TOLL(28, 5.5), quiet: true, name: "the broken east wall", ...(g.drawn && !alive(g, (f) => f.seen) ? { why: "Sheathe with {sheathe}: a bare blade is seen" } : {}) }),
  "shadow.cells": (g) => {
    return doorStep(g, 0, { quiet: true, name: "the cells on the east side" }) ?? auto("All three. Go");
  },
  "shadow.mark": (g) => {
    const f = g.foes.find((q) => q.k === "castellan");
    if (!f || !foeAlive(f)) return auto(2);
    if (f.seen) return { ...fight(g, 1, (q) => q === f), what: "dray" };
    const near = gapTo(g, f) < 9 && g.y > TOLL.y + 1.2;
    return { k: "aim", t: near ? 1 : 0, what: "dray", spot: { x: f.x, z: f.z, y: f.y }, lift: near ? SPECS.castellan.h : 0.9, quiet: true, name: "the terrace, up the ramp", ...(near && !g.drawn ? { why: "From behind, sheathed: one cut" } : {}) };
  },
  "shadow.ledger": (g) => (!g.props.readAt ? { k: "act", t: 0, what: "order", spot: { x: TERRACE.x + 7, z: TERRACE.z - 2.5, y: TOLL.y + TOLL.terrace }, quiet: true, name: "the desk on the terrace" } : g.choice ? { k: "choice", t: 1 } : auto(g.props.sworn ? "It is done" : "Read on")),
  "shadow.out": (g) => {
    if (g.props.leaving) return auto(2);
    const inn = within(g);
    return { k: "route", t: inn ? 0 : 1, what: inn ? "gap" : "rocks", spot: inn ? AT_TOLL(33, 5.5) : AT_TOLL(96, 30), name: inn ? "the broken east wall" : "the rocks beyond the wall" };
  },

  // ——— Act II ———
  "mirrors.ridge": (g) => {
    const posts = g.foes.filter((f) => foeAlive(f) && f.tag === "post"),
      f = choose(g, posts.map((q) => ({ id: "post" + q.id, x: q.x, z: q.z, y: q.y })), "posts", (q) => gapTo(g, q)),
      n = { n: 4 - posts.length, of: 4 };
    // Once it is awake they are reached the way everything else out there is: shade to shade.
    if (f && g.props.alarm && (g.beam?.on ?? 0) > 0.3) {
      const c = cross(g, f, 1, "the next lookout");
      if (c) return { ...c, ...n };
    }
    return f ? { k: "aim", t: 0, what: f.id, spot: f, lift: 2.2, near: true, quiet: !g.props.alarm, name: "the next lookout", ...n } : auto("All four are out");
  },
  "mirrors.glare": (g) => {
    const t = choose(g, left(g, TIES).map((o) => ({ ...o, x: FIELD.x + o.x, z: FIELD.z + o.z })), "ties", (o) => gapTo(g, o)),
      n = { n: 3 - left(g, TIES).length, of: 3 };
    if (!t) return auto("All three are loose");
    return { ...(cross(g, t, 0, "the next shade") ?? { k: "cut", t: 1, what: t.id, spot: { x: t.x, z: t.z }, near: true, lift: 1.2, name: "the rope behind the great mirror" }), ...n };
  },
  "mirrors.eye": (g) => {
    const b = g.beam;
    if (!b || b.lens >= 3) return auto(2);
    const n = { n: b.lens, of: 3 };
    if (b.open > 0.4) return { k: "aim", t: 1, what: "eye", spot: { x: EYE_AT[0], z: EYE_AT[2], y: EYE_AT[1] }, lift: 0, near: true, why: shaded(g) ? "Step out: it can only be hurt from its own light" : "Glass, a noon, or its own light off a raised blade", ...n };
    return shaded(g) ? { k: "wait", t: 0, what: "eye", quiet: true, why: "Stay alive until it opens", ...n } : { k: "danger", t: 0, what: "shade", spot: shadeNear(g), near: true, to: "to cover", ...n };
  },
  "mirrors.dusk": () => auto(),

  "back.prepare": () => ({ k: "act", t: 0, what: "drum", spot: siteAt("drum"), name: "the flat stone" }),
  "back.call": (g) => ({ k: "beat", t: 0, n: g.ride?.hits ?? 0, of: BEAT.need, what: "drum" }),
  "back.sprint": (g) => ({ k: "route", t: 0, what: "stone", spot: ridePoint(0), near: true, left: Math.max(0, Math.ceil(38 - g.st)), name: "the tall standing stone" }),
  "back.board": (g) => (g.props.up ? auto("Up") : { k: "beat", t: 0, n: g.ride?.anchors ?? 0, of: 2, what: "anchor" }),
  "back.rocks": (g) => {
    const o = g.ride && openLane(g, RIDE_ROCKS);
    return o ? lane(g, o.s, o.off, 0, { what: "fin" + o.s }) : { k: "steer", t: 0, what: "open", lean: 0 };
  },
  "back.ravine": (g) => {
    if (!g.ride || g.props.over) return { k: "steer", t: 0, what: "over", lean: 0, why: "Across" };
    return lane(g, RAVINE.s, RAVINE.gap, 0, { what: "bridge", why: "The bridge is right of the middle" });
  },
  "back.storm": (g) => {
    const w = g.ride?.warn ?? 0;
    return { k: "steer", t: 0, what: "wind", lean: Math.abs(w) > 0.2 ? -Math.round(w * 20) || 0 : 0 };
  },
  "back.guns": (g) => ((g.ride?.bolt ?? 0) > 0 ? { k: "danger", t: 0, what: "bolt" } : { k: "steer", t: 0, what: "guns", lean: 0, why: g.props.blind ? "It is blind" : undefined }),
  "back.crest": (g) => ({ k: "steer", t: 0, what: "crest", spot: ridePoint(RIDE.crest + 30), lift: 9, near: true, lean: 0, pct: undefined }),
  "back.arrive": () => auto(),

  "banners.saddle": (g) => (g.props.wall || !g.ride ? auto(1) : g.ride.bolt > 0.35 ? { k: "danger", t: 2, what: "bolt" } : (() => {
    const o = openLane(g, PYLONS, LINE.gap);
    return o && LINE.s - g.ride.s > 130 ? lane(g, o.s, o.off, 0, { what: "pylon" + o.s }) : lane(g, LINE.s, LINE.gap, 0, { what: "lamps", name: "the two red lamps" });
  })()),
  "banners.first": (g) => banner(g, 0),
  "banners.second": (g) => banner(g, 1),
  "banners.third": (g) => banner(g, 2),
  "banners.marshal": duel,
  "banners.garrison": answer,

  "tempest.shelter": (g) => storm(g, { x: -8, z: 11 }, { k: "route", t: 1, what: "rib", spot: at(g, { x: -8, z: 11 }), name: "the last rib before the masts", left: Math.ceil(calmLeft(g.time)) || undefined }, 0),
  "tempest.masts": (g) => {
    const m = todo(g, MASTS);
    if (!m) return { ...fight(g, 1, (f) => f.tag === "w"), why: alive(g, (f) => f.tag === "w") + " left" };
    return storm(g, { x: m.x, z: m.z + 1.4 }, { k: "cut", t: 0, what: m.id, spot: at(g, m), n: 3 - left(g, MASTS).length, of: 3, name: "the next mast" }, 2);
  },
  "tempest.hollow": (g) => {
    if (g.props.heart) return auto(3);
    if (g.props.bare) return { k: "cut", t: 2, what: "heart", spot: at(g, HOLLOW), name: "the storm's heart" };
    if (off(g, HOLLOW) < HOLLOW.r || (g.props.guarded && off(g, HOLLOW) < HOLLOW.r + 8)) return { ...fight(g, 1), why: alive(g) + " left" };
    return storm(g, { x: 0, z: HOLLOW.z + HOLLOW.r - 2 }, { k: "route", t: 0, what: "edge", spot: at(g, { x: 0, z: HOLLOW.z + HOLLOW.r - 2 }), name: "the still centre" }, 4);
  },
  "tempest.clearing": (g) => ({ k: "route", t: 0, what: "outlook", spot: at(g, { x: 0, z: -92 }), soft: true, name: "the overlook" }),

  "sleeping.descend": (g) => ({ k: "route", t: 0, what: "entry", spot: at(g, { x: -6, z: 14 }), quiet: true, name: "the lower walkway" }),
  "sleeping.valves": (g) => {
    const v = todo(g, VALVES),
      n = { n: 3 - left(g, VALVES).length, of: 3 };
    if (!v) return auto("All three are running");
    const f = nearestFoe(g, (q) => !q.seen && q.notice > 0.3);
    // Advice, never an order: the wheel stays where it is.
    if (f && gapTo(g, f) < 17 && !alive(g, (q) => q.seen)) {
      const c = corner(g, f);
      if (c) return { k: "route", t: 1, what: "cover", spot: c, to: "to cover", quiet: true, soft: true, why: "Someone heard the iron", ...n };
    }
    return { k: "act", t: 0, what: v.id, spot: at(g, v), quiet: true, name: ["the wheel marked with a hand", "the wheel marked with a grain stalk", "the wheel marked with a fish"][VALVES.indexOf(v)], ...n };
  },
  "sleeping.captain": (g) => {
    const f = g.foes.find((q) => q.tag === "captain");
    if (!f || !foeAlive(f)) return auto(1);
    if (f.seen) return { ...fight(g, 0, (q) => q === f), what: "captain" };
    // Up behind them, not at them.
    return { k: "aim", t: 0, what: "captain", spot: { x: f.x - Math.sin(f.h) * 1.8, z: f.z + Math.cos(f.h) * 1.8, y: f.y }, lift: gapTo(g, f) < 9 ? SPECS[f.k].h : 0.9, quiet: true, name: "the captain's round, by the north wall", ...(gapTo(g, f) < 9 && !g.drawn ? { why: "From behind: one cut" } : {}) };
  },
  "sleeping.stair": (g) => (g.props.leaving ? auto(1) : g.props.landing ? doorStep(g, 2, { quiet: true, name: "the way out" })! : { k: "route", t: 0, what: "stair", spot: at(g, off(g, { x: 20, z: -33 }) < 3.5 || g.y > standOf(g.mission)!.gy + 0.4 ? LANDING : { x: 20, z: -33 }), quiet: true, name: "the exit stair" }),

  "caravan.depart": (g) => ({ k: "route", t: 0, what: "board", spot: flank(g, 0), name: "the running board" }),
  "caravan.haul": (g) => {
    const s = g.props.haul ?? 4,
      bar = BARS.find((b) => !g.props[b.id] && b.s > s);
    if (s >= HAUL.stuck && alive(g)) return { ...fight(g, 3), why: alive(g) + " left · " + hull(g) };
    if (bar && bar.s - s < 26) return { k: "cut", t: 1, what: bar.id, spot: at(g, roadPoint(bar.s - 2)), why: hull(g), name: "the barricade across the road" };
    return byWheel(g) ? { k: "hold", t: 0, what: "wheel", spot: flank(g, 4), near: gapTo(g, flank(g, 4)) < 4, why: hull(g), name: "the hauler" } : { k: "route", t: 2, what: "wheel", spot: flank(g, 0), why: "It only rolls while you are beside it", name: "the hauler" };
  },
  "caravan.stuck": (g) => {
    const pct = Math.round((g.props.mend ?? 0) * 100);
    if (pct >= 100) return { ...fight(g, 2), why: alive(g) ? alive(g) + " left · " + hull(g) : hull(g) };
    return byWheel(g) ? { k: "hold", t: 0, what: "axle", spot: flank(g, 2), near: gapTo(g, flank(g, 2)) < 4, pct, why: hull(g), name: "the hauler" } : { k: "route", t: 1, what: "axle", spot: flank(g, 2), pct, why: "The work stops while nobody is near", name: "the hauler" };
  },
  "caravan.home": (g) => (g.props.leaving ? auto(2) : byWheel(g) ? { k: "hold", t: 0, what: "wheel", spot: flank(g, 4), near: gapTo(g, flank(g, 4)) < 4, why: hull(g), name: "the hauler" } : { k: "route", t: 1, what: "wheel", spot: flank(g, 0), why: "It only rolls while you are beside it", name: "the hauler" }),

  "siege.field": (g) => {
    const n = alive(g, (f) => f.tag === "w");
    if (standing(g).some((p) => off(p, { x: 0, z: 26 }) < 7) && n > 1) return { ...fight(g, 1, (f) => f.tag === "w"), why: n - 1 + (n > 2 ? " more must fall" : " more must fall") };
    return { k: "route", t: 0, what: "approach", spot: at(g, { x: 0, z: 26 }), name: "the ground before the gate", why: alive(g, (f) => f.tag === "post" && f.seen) ? "Rifles on the wall: keep moving" : undefined };
  },
  "siege.winches": (g) => doorStep(g, 0, { name: "the pale chain housing" }) ?? auto(1),
  "siege.yard": (g) => {
    if (!standing(g).some((p) => off(p, { x: 0, z: 0 }) <= 24) && (!g.props.band || !alive(g))) return { k: "route", t: 0, what: "yard", spot: at(g, { x: 0, z: 6 }), name: "the yard behind the gate" };
    return { ...fight(g, 1), ...wave(g, 3) };
  },
  "siege.vashkar": (g) => ({ ...duel(g), why: alive(g, (f) => f.tag !== "boss") ? "His guards are only in the way" : undefined }),
  "siege.verdict": answer,

  "fleet.boarding": (g) => (g.props.held && alive(g) ? { ...fight(g, 1), why: alive(g) + " left" } : { k: "route", t: g.props.held ? 1 : 0, what: "mark", spot: at(g, { x: -7, z: 32 }), name: "the painted mark on the port side" }),
  "fleet.engines": (g) => cutStep(g, ENGINES, 0, { left: Math.max(0, Math.ceil(g.props.clock ?? 0)), name: "the next engine, out on the wing" }) ?? auto("She is falling quiet"),
  "fleet.bridge": (g) => (g.props.band ? { ...fight(g, 1), ...wave(g, 2) } : { k: "route", t: 0, what: "bridge", spot: at(g, { x: 0, z: -50 }), name: "the bridge, forward" }),
  "fleet.helm": (g) => (g.props.turned ? auto(1) : { k: "act", t: 0, what: "helm", spot: at(g, HELM), name: "the helm" }),

  // ——— Act III ———
  "furnace.hammers": (g) => {
    const goal = { x: 0, z: 24 },
      w = sagaWish(g, at(g, goal)),
      z = own(g).z,
      i = HAMMERS.findIndex((h) => z > h.z + 2.4 && z < h.z + 5.2),
      n = HAMMERS.find((h) => h.z + 2.4 < z - 2.6);
    if (w?.hold && i >= 0) {
      // Until it has landed and is on its way up again.
      const h = hammerAt(i, g.time);
      return { k: "wait", t: 0, what: "stripe" + i, quiet: true, left: Math.max(1, Math.ceil(h.left < 2 ? h.left + 1 : 1)), why: "Go as it rises", name: "the far side" };
    }
    // Next stripe on this side of the next hammer, or the way out.
    const stop = n && (i >= 0 || z > n.z + 5.2) ? { x: 0, z: n.z + 3.6 } : null;
    return stop ? { k: "route", t: i >= 0 ? 1 : "Go to the stripe", what: "stripe" + HAMMERS.indexOf(n!), spot: at(g, stop), to: "to the stripe", name: "the far side" } : { k: "route", t: 1, what: "exit", spot: at(g, goal), name: "the forge floor" };
  },
  "furnace.bellows": (g) => cutStep(g, BELLOWS, 0, { name: "the next bellows" }) ?? doorStep(g, 2, { name: "the door to the pit" }) ?? { k: "route", t: 1, what: "pit", spot: at(g, { x: 0, z: -35 }), name: "the open door to the pit" },
  "furnace.king": (g) => {
    const f = g.foes.find((q) => q.k === "furnace" && foeAlive(q));
    if (!f) return auto("Listen to it cool");
    const cold = (g.props.quenched ?? 0) - g.time;
    if (cold > 0) return { ...fight(g, 2, (q) => q === f), k: "duel", left: Math.ceil(cold) };
    const ready = left(g, PIPES);
    // One he is already beside is worth more than the closest one.
    // It has to be well inside to be called, and right out to be called off.
    const said = HELD.get(g),
      by = ready.filter((q) => Math.hypot(f.x - at(g, q).x, f.z - at(g, q).z) < (said?.key === "pipe now" && said.id === q.id ? 8.5 : 7.6)),
      q = choose(g, by.length ? by : ready, by.length ? "pipe now" : "pipe", (o) => off(g, o));
    if (!q) {
      const back = Math.min(...PIPES.map((o) => 22 - (g.st - (g.props[o.id + "At"] ?? 0))));
      return { k: "wait", t: 3, what: "refill", left: Math.max(1, Math.ceil(back)) };
    }
    return by.length ? { k: "cut", t: 1, what: q.id, spot: at(g, q), ring: 8.5 } : { k: "aim", t: 0, what: q.id, spot: at(g, q), ring: 8.5, lift: 0.2, why: "He has to stand inside the ring" };
  },
  "furnace.choir": () => auto(),

  "tide.landing": (g) => tide(g, { x: -17, z: 52 }, { k: "route", t: 0, what: "terrace", spot: at(g, { x: -17, z: 52 }), name: "the pale terrace with the ladder" }, 1, 2),
  "tide.bells": (g) => {
    const b = todo(g, BELLS);
    return b ? tide(g, b, { k: "act", t: 0, what: b.id, spot: at(g, b), n: 3 - left(g, BELLS).length, of: 3, name: "the next bell" }, 1, 2) : auto("All of them");
  },
  "tide.sanctum": (g) => (g.props.band ? { ...fight(g, 1), ...wave(g, 2) } : tide(g, { x: 0, z: -52 }, { k: "route", t: 0, what: "sanctum", spot: at(g, { x: 0, z: -52 }), name: "the high hall at the end" }, 2, 3)),
  "tide.surface": (g) => (g.props.opened2 ? auto(1) : { k: "act", t: 0, what: "sluice", spot: at(g, { x: 0, z: -70 }), name: "the sluice wheel" }),

  "garden.path": (g) => {
    const [x, z] = walkPoint(g.props.lantern ?? 5),
      d = off(g, { x, z });
    if ((g.props.lantern ?? 0) >= WALK_LENGTH && d < 6 && alive(g)) return { ...fight(g, 1), why: alive(g) + " left" };
    return d > 10 ? { k: "danger", t: 2, what: "light", spot: at(g, { x, z }), why: "The mist is closing" } : { k: "hold", t: 0, what: "light", spot: at(g, { x, z }), ring: 7, name: "the lantern" };
  },
  "garden.names": (g) => {
    const k = g.props.spoken ?? 0,
      n = NAMES.find((q) => q.order === k);
    if (!n) return auto(1);
    const who = n.who.split(",")[0].replace(/^The /, "the ");
    return { k: "cut", t: who.startsWith("the ") ? "Trace the three children's carving" : "Trace the carving for " + who, what: n.id, spot: at(g, n), lift: 1.5, line: n.line, n: k, of: NAMES.length, clue: true, why: alive(g) ? "Something is in the mist" : undefined, name: "the stone of " + who };
  },
  "garden.self": duel,
  "garden.lanterns": answer,

  "blades.pair": (g) => bout(g, 0, 1),
  "blades.shields": (g) => bout(g, 0, 1),
  "blades.ruin": (g) => bout(g, 0, 1),
  "blades.closing": (g) => {
    const edge = g.props.edge ?? PITS.r;
    if (!alive(g)) return auto(2);
    return off(g, PITS) > edge - 1.8 ? { k: "danger", t: 0, what: "fire", spot: at(g, PITS), ring: edge, to: "to safe ground" } : { ...bout(g, 1, 2), ring: Math.round(edge * 10) / 10 };
  },
  "blades.teacher": duel,
  "blades.debt": answer,

  "moon.drift": (g) => leaps(g, { x: 0, z: 8 }, { k: "route", t: 2, what: "hub", spot: at(g, { x: 0, z: 8 }), name: "the hub, by the beacon" }, 0, 1),
  "moon.relays": (g) => {
    const r = todo(g, RELAYS);
    return r ? leaps(g, r, { k: "cut", t: 0, what: r.id, spot: at(g, r), n: 3 - left(g, RELAYS).length, of: 3, name: "the next relay" }, 1, 2) : auto("Silence");
  },
  "moon.beacon": (g) => {
    const c = { x: 0, z: 4 },
      pct = Math.round((g.props.call ?? 0) * 100),
      here = standing(g).some((p) => off(p, c) < 14);
    if (pct >= 100 && here) return { ...fight(g, 1), pct, why: alive(g) + " left" };
    return here ? { k: "hold", t: 0, what: "beacon", spot: at(g, c), near: off(g, c) < 14, ring: 14, pct, why: alive(g) ? alive(g) + " around you" : undefined } : leaps(g, c, { k: "route", t: 2, what: "beacon", spot: at(g, c), pct, why: "The message stops while nobody is near", name: "the beacon" }, 2, 2);
  },
  "moon.answer": () => auto(),

  // ——— Act IV ———
  "descent.dive": lamps,
  "descent.steps": (g) => (!g.props.band ? { k: "route", t: 0, what: "stair", spot: at(g, { x: 0, z: 14 }), name: "the main stair" } : { ...fight(g, 1), ...wave(g, 3) }),
  "descent.threshold": (g) => (g.props.leaving ? auto(1) : doorStep(g, 0, { name: "the palace door" }) ?? auto(1)),
  "sovereign.seals": (g) => {
    const n = 3 - left(g, DOORS).length,
      d = DOORS[n];
    return d ? doorStep(g, 0, { name: ["the outer door", "the second door", "the last door"][n] }, (o) => o.id === d.id)! : g.st < 1 ? auto() : { k: "route", t: 1, what: "hall", spot: at(g, { x: 0, z: -18 }), name: "the hall" };
  },
  "sovereign.throne": (g) => {
    const f = g.foes.find((q) => q.k === "sovereign" && foeAlive(q));
    if (!f || !g.props.lifting) return duel(g);
    const c = pillar(g, f);
    return { k: "danger", t: 1, what: "edict", left: Math.max(1, Math.ceil(g.props.edict - g.st)), ...(c ? { spot: c, near: true, to: "to cover" } : {}) };
  },
  "sovereign.crown": answer,
  "sovereign.people": answer,
  "sovereign.dawn": () => auto(),

  // ——— the training grounds ———
  "lessons.walk": (g) => {
    const i = Math.min(1, g.props.n ?? 0),
      [x, z] = ([[-6.5, 2], [6.5, -3]] as const)[i];
    return { k: "route", t: 0, what: "light" + i, spot: { x: YARD.x + x, z: YARD.z + z, y: YARD.y }, near: true, n: g.props.n ?? 0, of: 2, name: "the light" };
  },
  "lessons.across": (g) => lesson(g, "across", { line: 0, lean: g.props.left && !g.props.right ? 1 : g.props.right && !g.props.left ? -1 : undefined, why: g.props.left && !g.props.right ? "Now to the right" : g.props.right && !g.props.left ? "Now to the left" : undefined }),
  "lessons.along": (g) => lesson(g, "along", { line: g.foes[0]?.g ?? 0, lift: 1.3, why: ["Level", "Upright", "Diagonal"][(g.props.n ?? 0) % 3] }),
  "lessons.guard": (g) => lesson(g, "guard", { k: "duel" }),
  "lessons.parry": (g) => lesson(g, "parry", { k: "duel", why: g.props.blocks ? "Later: as it falls, not before" : undefined }),
  "lessons.dodge": (g) => lesson(g, "dodge", { k: "duel", why: "Aside, left or right" }),
  "lessons.still": (g) => lesson(g, "still", g.focus >= 1 ? { why: "Lit. Strike now" } : { k: "hold", pct: Math.round(g.focus * 100), why: "Not lit yet" }),
  "training.ring": (g) => ({ k: "free", t: 0, what: "disc", spot: { x: discAt(0)[0], z: discAt(0)[2], y: discAt(0)[1] }, near: true, lift: 0, name: "the nearest disc" }),
};
const lesson = (g: Sun, id: string, more: Partial<Step>): Step => ({ k: "cut", t: 0, what: "post", spot: { x: YARD.x, z: YARD.z - 3, y: YARD.y }, near: true, lift: 1.3, n: Math.min(LESSON_NEED[id], g.props.n ?? 0), of: LESSON_NEED[id], ...more });

// ——— from a step to something that can be drawn ———
/** The next place on the way that can really be stood on. */
function way(g: Sun, s: Spot): { x: number; z: number; to?: string } {
  if (g.mission === "shadow") {
    const high = (s.y ?? TOLL.y) > TOLL.y + 1.2,
      [x, z] = wayTo(g.x, g.y, g.z, s.x, s.y ?? TOLL.y, s.z);
    return x === s.x && z === s.z ? { x, z } : { x, z, to: high && g.y < TOLL.y + 1.2 && z - TOLL.z < -7 ? "to the ramp" : "to the way round" };
  }
  if (standOf(g.mission)) {
    const [x, z] = pathTo(g.mission, g.x, g.y, g.z, s.x, s.z, goneFrom(g));
    return Math.hypot(x - s.x, z - s.z) < 2.4 ? { x: s.x, z: s.z } : { x, z, to: "to the way round" };
  }
  // Things to use have bodies of their own: stopping just short of one is being there.
  const d = Math.hypot(s.x - g.x, s.z - g.z) || 1,
    k = Math.max(0, d - 2.2) / d,
    tx = g.x + (s.x - g.x) * k,
    tz = g.z + (s.z - g.z) * k,
    // Among the temple's stones two walls can send somebody back and forth between their corners: along the side of what is in front, then.
    [x, z] = g.mission === "ashes" ? skirt(g.x, g.y, g.z, tx, tz, 0.42, goneFrom(g)) : roundTo(g.x, g.y, g.z, tx, tz, goneFrom(g));
  return x === tx && z === tz ? { x: s.x, z: s.z } : { x, z, to: "to the way round" };
}
const r1 = (v: number) => Math.round(v * 10) / 10;
/** The guide for one player, worked out now. */
export function guide(g: Sun): Guide | null {
  if (g.phase !== "play" || !g.mission) return null;
  const key = g.mission + "." + g.stage;
  if (g.down) return { id: key + ":down", k: "down", t: standing(g).length ? "A friend can lift you up" : "Hold on" };
  const s = PLACED[key]?.(g);
  if (!s) return null;
  const t = typeof s.t === "string" ? s.t : WORDS[key][s.t ?? 0],
    out: Guide = { id: key + ":" + (s.what ?? s.k), k: s.k, t };
  const copy = <K extends keyof Guide>(k: K, v: Guide[K] | undefined) => void (v !== undefined && v !== false && (out[k] = v));
  for (const k of ["why", "n", "of", "unit", "pct", "left", "name", "ring", "lean", "soft", "clue", "quiet", "to"] as const) copy(k, s[k] as never);
  if (s.line !== undefined) out.line = Math.round(s.line * 1000) / 1000;
  // One opponent is never a place to travel to.
  if (!s.spot || s.k === "duel") return out;
  const w = s.near || g.mode !== "walk" ? { x: s.spot.x, z: s.spot.z, to: undefined } : way(g, s.spot),
    round = !!w.to,
    base = round || s.spot.y === undefined ? ground(w.x, w.z, g.mode === "walk" ? (round ? g.y + 1.2 : Math.max(g.y + 3.3, height(w.x, w.z) + 1)) : 1e4) : s.spot.y;
  out.at = [r1(w.x), r1(base + (round ? 0.9 : (s.lift ?? 0.9))), r1(w.z)];
  if (w.to && !out.to) out.to = w.to;
  return out;
}
type Kept = { at: number; key: string; g: Guide | null };
const KEPT = new WeakMap<Sun, Kept>();
/** The same, at most ten times a second unless something has changed: finding a way costs a little. */
export function guideFor(g: Sun): Guide | null {
  const key = [g.phase, g.mission, g.stage, g.down > 0, g.mode, g.prompt?.t, g.choice?.id, g.choice?.sworn, g.lit, g.sled?.gate].join("|"),
    old = KEPT.get(g);
  if (old && old.key === key && g.time >= old.at && g.time - old.at < 0.1) return old.g;
  const now = { at: g.time, key, g: guide(g) };
  KEPT.set(g, now);
  return now.g;
}
export const guided = (key: string) => key in PLACED;

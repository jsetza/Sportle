/**
 * SUNBOUND: what each player had best do this moment, and the few slow seconds in which it is first
 * taught. It reads the same clocks and the same shapes the blows are judged by, so what it says is
 * true: a spot it sends somebody to is a spot where nothing is about to land. It moves nobody.
 */
import { DODGE, clamp, forward, lerp } from "../shared/sunbound.ts";
import { LESSONS, TEACH, lessonOf, type Advice, type Lesson } from "../shared/sunboundadvice.ts";
import { SUNS, inStrip, marked } from "../shared/sunboundspire.ts";
import { RAIN, RAY, besideRay, lands } from "../shared/sunboundwrath.ts";
import { BLAST } from "./sunboundcrowd.ts";
import { away, landsIn, threatTo } from "./sunbounddodge.ts";
import { hasFlask, solid } from "./sunboundguns.ts";
import { held } from "./sunboundreveal.ts";
import { P } from "./sunboundsaga.ts";
import { shielded } from "./sunboundspire.ts";
import { foeAlive, gapTo, leadOf, together, type Foe, type Sun } from "./sunboundstate.ts";

/** Something about to land on the ground: when it gets to a spot (seconds), or null when it never does. */
type Falling = (x: number, z: number) => number | null;
/** Everything on its way down near here, in the world's metres. */
function falling(g: Sun): Falling[] {
  const out: Falling[] = [], px = P(g)?.x ?? 0, pz = P(g)?.z ?? 0;
  for (const b of g.blasts) if (!b.done && Math.abs(b.x - g.x) < 24 && Math.abs(b.z - g.z) < 24) out.push((x, z) => (Math.hypot(x - b.x, z - b.z) < b.r + 0.45 ? BLAST.wait - b.t : null));
  for (const s of g.wrath?.a ?? []) {
    const t = g.time - s.at;
    if (s.k === "ray") out.push((x, z) => { const b = besideRay(s.p, x - px, z - pz), w = s.warn + b.u * s.run - t; return b.off < RAY.half + 0.8 && w > -0.15 ? w : null; });
    else if (s.k === "rain") for (let i = 0; i < s.p.length / 2; i++) { const w = lands(s, i) - t; if (w > -0.05) out.push((x, z) => (Math.hypot(x - px - s.p[i * 2], z - pz - s.p[i * 2 + 1]) < RAIN.r + 0.9 ? w : null)); }
  }
  for (const a of g.spire?.a ?? []) {
    if (a.k === "hook") continue;
    const t = g.time - a.at;
    out.push((x, z) => {
      if (!marked(a, x - px, z - pz, 0.7)) return null;
      const w = a.k === "suns" ? a.warn + SUNS.burst * 0.5 - t : a.warn + (inStrip(a, x - px, z - pz, 0.7)?.u ?? 0) * a.run - t;
      return w < -0.1 || (a.k === "rake" && shielded(g, { x, y: g.y, z })) ? null : w;
    });
  }
  return out;
}
const soonest = (all: readonly Falling[], x: number, z: number) => { let n: number | null = null; for (const f of all) { const t = f(x, z); if (t !== null && (n === null || t < n)) n = t; } return n; };
/** The nearest spot that can be walked to and where nothing lands: the direction and how far. */
function clearOf(g: Sun, all: readonly Falling[]): { x: number; z: number; d: number } | null {
  const f = forward(g.yaw);
  for (const d of [1.6, 2.7, 4.2, 6.2, 9]) {
    let best: { x: number; z: number; d: number } | null = null, score = -9;
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8, x = Math.sin(a), z = -Math.cos(a);
      if (soonest(all, g.x + x * d, g.z + z * d) !== null) continue;
      const p = { x: g.x, z: g.z }, n = Math.ceil(d / 0.8);
      for (let k = 0; k < n; k++) { p.x += (x * d) / n; p.z += (z * d) / n; solid(g, p, g.y, 0.36); }
      if (Math.hypot(p.x - g.x - x * d, p.z - g.z - z * d) > 0.7) continue;
      // Of several, the one that is easiest to understand: straight to a side or on, soonest out of it, and not into anybody.
      const on = f[0] * x + f[2] * z, s = Math.max(Math.abs(on), Math.sqrt(1 - Math.min(1, on * on))) + (on > 0.3 ? 0.12 : 0) + (soonest(all, g.x + x * d * 0.6, g.z + z * d * 0.6) === null ? 0.35 : 0) - (g.foes.some((o) => foeAlive(o) && Math.hypot(o.x - p.x, o.z - p.z) < 2) ? 0.5 : 0);
      if (s > score) (score = s), (best = { x, z, d });
    }
    if (best) return best;
  }
  return null;
}
const foes = (g: Sun) => g.foes.filter((f) => foeAlive(f) && f.seen && f.s !== "under" && f.k !== "dummy" && f.k !== "partner");
/** Away from all of them at once. */
function clearOfFoes(g: Sun, near: readonly Foe[]): { x: number; z: number } {
  let x = 0, z = 0;
  for (const f of near) { const d = gapTo(g, f) || 1; (x += (g.x - f.x) / (d * d)), (z += (g.z - f.z) / (d * d)); }
  const l = Math.hypot(x, z), f = forward(g.yaw);
  return l > 0.01 ? { x: x / l, z: z / l } : { x: -f[0], z: -f[2] };
}
const breath = (g: Sun) => g.sta >= DODGE.cost * 0.5;
/** The one thing to do now, or nothing. */
export function best(g: Sun): Advice | null {
  if (g.mode !== "walk" || g.down || g.choice || g.stun > 0.4 || g.dodge) return null;
  const all = falling(g), mark = all.length ? soonest(all, g.x, g.z) : null, blow = g.guard ? null : threatTo(g), hit = blow ? landsIn(blow)! : 9;
  if (mark !== null && mark < 2.4 && mark < hit + 0.35) {
    const to = clearOf(g, all), late = Math.max(0, mark);
    // With time to walk there, walk. Without, a dodge goes through it.
    if (to && late > to.d / 5.6 + 0.2) return { k: "run", why: "mark", x: to.x, z: to.z, t: late };
    if (breath(g)) return { k: "dodge", why: "mark", ...(to ? { x: to.x, z: to.z } : {}), t: late };
    return to ? { k: "run", why: "mark", x: to.x, z: to.z, t: late } : null;
  }
  if (blow && hit < 1.15) {
    const a = blow.atk!, f = forward(g.yaw), d = gapTo(g, blow) || 1, faced = (f[0] * (blow.x - g.x) + f[2] * (blow.z - g.z)) / d > 0.25,
      also = g.foes.filter((o) => o !== blow && foeAlive(o) && o.prey === g.seat && (landsIn(o) ?? 9) < hit + 0.5 && gapTo(g, o) < 4).length;
    const must = !!a.raw || !!a.ring, sword = g.kit.arm === "blade" && g.drawn, can = !must && faced && sword && !also && g.sta > (a.heavy ? 40 : 18);
    if (can) return { k: "guard", why: a.heavy ? "heavy" : a.shot ? "shot" : "blow", t: hit };
    if (breath(g)) { const w = away(g); return { k: "dodge", why: a.ring ? "ring" : a.raw ? "red" : a.shot ? "shot" : "blow", x: w[0], z: w[1], t: hit }; }
  }
  const near = foes(g).sort((a, b) => gapTo(g, a) - gapTo(g, b)), one = near[0], gap = one ? gapTo(g, one) : 99, k = g.kit;
  const open = near.find((f) => (f.s === "broken" || f.s === "stagger" || (f.reel ?? 0) > 0 || g.counter > g.time || g.riposte > g.time) && gapTo(g, f) < 3.3);
  if (open && k.arm === "blade" && !g.swing) return { k: "cut", why: "open" };
  const thirsty = hasFlask(g) && k.sips > 0 && !k.drink;
  if (g.hp < 50 && !k.drink) {
    if (thirsty && gap > 5.5) return { k: "drink", why: "low" };
    if (g.hp < 34 && gap < 7) return { k: "back", why: "low", ...clearOfFoes(g, near.filter((f) => gapTo(g, f) < 9)) };
  }
  if (g.sta < 14 && gap < 5) return { k: "back", why: "worn", ...clearOfFoes(g, near.filter((f) => gapTo(g, f) < 7)) };
  if (k.arm === "glass" && !k.mags.glass && !k.load) return { k: "refill", why: "empty" };
  if (one && gap < 2.7 && k.arm === "blade" && g.drawn && !g.swing && !g.guard && g.time - g.swingAt > 1.5) return { k: "cut", why: "near" };
  return null;
}
/** Have they done what was asked? */
function heeded(g: Sun, l: Lesson) {
  if (g.dodge) return true;
  if (l === "low") return g.kit.drink > 0;
  if (l === "blow") return g.guard || !!g.swing;
  return l === "mark" && soonest(falling(g), g.x, g.z) === null;
}
const learn = (g: Sun, l: Lesson) => { if ((g.save.tips ?? 0) & LESSONS[l]) return; g.save.tips = (g.save.tips ?? 0) | LESSONS[l]; g.saves++; };
/** Once a tick, before anything moves: how fast the world goes for the length of it (1 is as always). `dt` is the room's own. */
export function tempo(g: Sun, dt: number): number {
  const lead = leadOf(g), c = lead.coach, many = together(g);
  if (g.phase !== "play" || held(g) || g.reveal) { for (const p of g.party) p.coach.tip = null; c.teach = null; c.slow = 0; return 1; }
  for (const p of g.party) {
    const o = p.coach;
    if (!p.hints || p.away) { o.tip = null; continue; }
    // Twenty times a second is soon enough for a hint, and they don't all fall on one tick.
    if ((o.n++ + p.seat * 2) % 6) continue;
    const was = o.tip, now = best(p);
    o.tip = now && was && was.k === now.k && was.why === now.why && was.first ? { ...now, first: true } : now;
    const l = now && lessonOf(now);
    if (!l || p.hints < 2 || c.teach || c.rest > 0 || (p.save.tips ?? 0) & LESSONS[l] || (now.t !== undefined && (now.t < 0.3 || now.t > (l === "mark" ? 1.7 : 0.8)))) continue;
    c.teach = { seat: p.seat, l, t: 0 };
    o.tip = { ...now, first: true };
  }
  const q = c.teach;
  if (q) {
    q.t += dt;
    const p = lead.party.find((o) => o.seat === q.seat), done = !p || p.down > 0 || heeded(p, q.l), over = q.t > (many ? TEACH.mostParty : TEACH.most) || (p && q.t > 0.4 && !p.coach.tip);
    // Done, or missed for the second time: it isn't slowed again.
    if (done || over) {
      if (p && (done || p.coach.tries & LESSONS[q.l])) learn(p, q.l);
      if (p) (p.coach.tries |= LESSONS[q.l]), p.coach.tip && delete p.coach.tip.first;
      c.teach = null;
      c.rest = TEACH.rest;
    }
  } else c.rest = Math.max(0, c.rest - dt);
  c.slow = clamp(c.slow + (c.teach ? dt : -dt) * TEACH.ease, 0, 1);
  return lerp(1, many ? TEACH.party : TEACH.alone, c.slow * c.slow * (3 - 2 * c.slow));
}
/** What the pictures carry of it. */
export function adviceView(g: Sun): Advice | null {
  const a = g.coach.tip, r = (v: number) => Math.round(v * 100) / 100;
  return a && !g.dodge ? { k: a.k, why: a.why, ...(a.x !== undefined ? { x: r(a.x), z: r(a.z!) } : {}), ...(a.t !== undefined ? { t: r(Math.max(0, a.t)) } : {}), ...(a.first ? { first: true as const } : {}) } : null;
}
export const slowed = (g: Sun) => { const c = leadOf(g).coach, k = c.slow * c.slow * (3 - 2 * c.slow); return lerp(1, together(g) ? TEACH.party : TEACH.alone, k); };

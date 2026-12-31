/**
 * SUNBOUND: getting out of the way. Which way a dodge goes, what it costs, when it can't be done
 * (and says so), and what a dodge at the very last moment is worth. All of it is per player.
 */
import { DODGE, clamp, forward, wrap, type DodgeKind } from "../shared/sunbound.ts";
import { solid } from "./sunboundguns.ts";
import { BOSSES, SPECS, event, foeAlive, gapTo, levelOf, skilled, type Attack, type Foe, type Sun } from "./sunboundstate.ts";

/** Seconds until a blow lands, or null when none is on its way. */
export function landsIn(f: Foe): number | null {
  if (!f.atk || f.done) return null;
  if (f.s === "wind") return Math.max(0, f.span - f.a) + f.atk.strike * 0.5;
  return f.s === "strike" ? Math.max(0, f.atk.strike * 0.5 - f.a) : null;
}
/** How far out a blow can still touch someone, counting the ground it covers on the way. */
export const danger = (a: Attack) => a.reach + (a.lunge ?? 0) * 0.5;
/** Half the angle a blow covers in front of whoever swings it: a stab is narrow, a level sweep wide. What is drawn on the ground is what is tested. */
export const spread = (a: Attack) => (a.ring ? Math.PI : a.line === 0 ? 1.37 : a.line === null ? 0.55 : 0.78);
/** A boss's blow that will catch this player too, whoever it was meant for. */
export const inPath = (g: Sun, f: Foe) => !!f.atk && !!BOSSES[f.k] && !f.atk.shot && gapTo(g, f) <= danger(f.atk) + 0.4 && Math.abs(wrap(Math.atan2(g.x - f.x, -(g.z - f.z)) - f.h)) <= spread(f.atk) + 0.15;
/** The next blow that could reach this player: the one a dodge should answer. */
export function threatTo(g: Sun): Foe | null {
  let best: Foe | null = null,
    soon = 1.6;
  for (const f of g.foes) {
    const t = foeAlive(f) ? landsIn(f) : null;
    if (t === null || t >= soon || f.mark || (g.party.length > 1 && f.prey !== g.seat && !inPath(g, f)) || gapTo(g, f) > danger(f.atk!) + 1.6) continue;
    best = f;
    soon = t;
  }
  return best;
}
/** How much of `far` metres that way is really open: walls, rocks and bodies stop a dodge. */
function open(g: Sun, x: number, z: number, far: number) {
  let px = g.x,
    pz = g.z;
  for (let i = 0; i < 4; i++) {
    const p = { x: px + (x * far) / 4, z: pz + (z * far) / 4 };
    solid(g, p, g.y, 0.36);
    px = p.x;
    pz = p.z;
  }
  const went = (px - g.x) * x + (pz - g.z) * z;
  const body = g.foes.some((f) => {
    if (!foeAlive(f) || f.s === "under") return false;
    const along = (f.x - g.x) * x + (f.z - g.z) * z;
    return along > 0 && along < far && Math.abs((f.x - g.x) * z - (f.z - g.z) * x) < SPECS[f.k].r + 0.4;
  });
  return clamp(went / far, 0, 1) * (body ? 0.4 : 1);
}
/** Standing still: step out of the line of what is coming, to whichever side has room. */
export function away(g: Sun): [number, number] {
  const f = threatTo(g) ?? g.foes.filter((o) => foeAlive(o) && o.seen && o.s !== "under").sort((a, b) => gapTo(g, a) - gapTo(g, b))[0];
  const d = f ? gapTo(g, f) || 1 : 1;
  const bx = f ? (g.x - f.x) / d : -forward(g.yaw)[0],
    bz = f ? (g.z - f.z) / d : -forward(g.yaw)[2];
  const a = f?.atk ?? null;
  // A blow that falls or stabs misses to the side. One that sweeps, or runs out along the ground, misses behind.
  const side = !!a && !a.ring && (a.line === null || Math.abs(Math.sin(a.line)) > 0.6);
  const s = f ? f.side : 1;
  const ways: [number, number, number][] = [
    [bx, bz, side ? 0.75 : 1],
    [-bz * s, bx * s, side ? 1 : 0.7],
    [bz * s, -bx * s, side ? 0.96 : 0.68],
    [(bx - bz * s) * 0.7071, (bz + bx * s) * 0.7071, 0.8],
    [(bx + bz * s) * 0.7071, (bz - bx * s) * 0.7071, 0.78],
  ];
  const best = ways.map(([x, z, w]) => ({ x, z, n: w * open(g, x, z, 2.6) })).reduce((p, q) => (q.n > p.n ? q : p));
  return [best.x, best.z];
}
/** Which of the five dodges this is, from the way it goes against the way they are looking. */
export function kindOf(yaw: number, x: number, z: number, sprint: boolean): DodgeKind {
  const f = forward(yaw),
    ahead = f[0] * x + f[2] * z,
    right = -f[2] * x + f[0] * z;
  if (Math.abs(right) > Math.abs(ahead)) return right > 0 ? "right" : "left";
  return ahead < 0 ? "back" : sprint ? "slide" : "roll";
}
const cost = (g: Sun) => DODGE.cost * (skilled(g, "sandstep") ? 0.7 : 1);
/** Why not, in a word the display and the phone both understand. */
function refuse(g: Sun, why: "wait" | "breath" | "hurt" | "air") {
  g.dodgeAsk = -9;
  event(g, "refuse", null, 1, why);
}
/** The button went down. A press a moment early waits its turn; one that can't be kept says so. */
export function askDodge(g: Sun) {
  g.dodgeAsk = g.time;
}
/** Start a dodge that was asked for, if it can be done now. */
export function tryDodge(g: Sun, mv: [number, number], sprint: boolean) {
  if (g.dodgeAsk < -1) return;
  const left = Math.max(g.dodgeAt - g.time, g.stun, g.dodge ? g.dodge.dur - g.dodge.t : 0),
    waited = g.time - g.dodgeAsk;
  if (left > 0 || !g.floor) {
    // Long enough to forgive an eager thumb, too short to go off as a surprise.
    if (waited > DODGE.buffer || left > DODGE.buffer - waited + 0.02) refuse(g, g.stun > 0 ? "hurt" : g.floor ? "wait" : "air");
    return;
  }
  if (g.sta < cost(g) * 0.5) return refuse(g, "breath");
  g.dodgeAsk = -9;
  const wish = Math.hypot(mv[0], mv[1]);
  const [x, z] = wish > 0.25 ? [mv[0] / wish, mv[1] / wish] : away(g);
  const k = kindOf(g.yaw, x, z, sprint && wish > 0.25),
    w = DODGE.kinds[k];
  g.dodge = { t: 0, x, z, k, safe: DODGE.safe + (skilled(g, "sandstep") ? 0.03 : 0), dur: w.dur, speed: w.speed, fx: g.x, fz: g.z, clean: false };
  g.dodgeAt = g.time + DODGE.cool;
  g.sta = Math.max(0, g.sta - cost(g));
  g.staAt = g.time;
  g.swing = null;
  event(g, "dodge", null, 1, k);
}
/** How late a dodge may start and still be perfect: wider with help, and by half the phone's delay. */
export const fine = (g: Sun) => DODGE.perfect * [1, 1.3, 1.75][g.assist] * Math.min(1.25, levelOf(g).parry) + clamp(g.phone.lag / 2000, 0, 0.05);
/**
 * A blow has just gone past someone who was dodging. Left to the last moment, it is a perfect
 * dodge: breath back, light gathered, and an opening for a counter.
 */
export function slipped(g: Sun, f: Foe) {
  const d = g.dodge;
  if (!d || d.clean) return;
  g.props.dodged = (g.props.dodged ?? 0) + 1;
  if (d.t > fine(g)) return;
  d.clean = true;
  g.evade = DODGE.slow;
  g.counter = g.time + DODGE.counter;
  g.readyAt = Math.min(g.readyAt, g.time);
  g.sta = Math.min(100, g.sta + DODGE.reward);
  g.focus = Math.min(1, g.focus + 0.35);
  // The next dodge is ready at once, and whoever swung has overreached.
  g.dodgeAt = Math.min(g.dodgeAt, g.time + (d.dur - d.t));
  if (f.k !== "partner") f.reel = 0.45;
  g.props.perfect = (g.props.perfect ?? 0) + 1;
  event(g, "evade", [f.x, f.y + SPECS[f.k].h * 0.7, f.z], 1, d.k);
}
/** It missed by distance alone: was that because of a dodge begun in time, from where it would have hit? */
export function nearMiss(g: Sun, f: Foe, a: Attack) {
  const d = g.dodge;
  if (!d || d.t > d.safe) return;
  const x = d.fx - f.x,
    z = d.fz - f.z,
    r = Math.hypot(x, z);
  if (r <= a.reach + 0.25 && Math.abs(wrap(Math.atan2(x, -z) - f.h)) <= spread(a) + 0.1) slipped(g, f);
}

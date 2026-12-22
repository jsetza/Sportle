/**
 * SUNBOUND: how a fighter carries themselves. Sheathing when it is over, the stance before a quick
 * draw, bows and salutes, and the last cut on a beaten boss. Everything here gives way at once to
 * anything the player does: none of it ever takes the sword out of their hand.
 */
import { clamp, type PoseKind, POSES } from "../shared/sunbound.ts";
import { toBlade } from "./sunboundguns.ts";
import { event, foeAlive, gapTo, leadOf, random, standing, together, type Foe, type Sun } from "./sunboundstate.ts";

export const IAI = { time: 0.75, walk: 0.42, power: 0.28 };
export const FINISH = { wait: 5, auto: 0.9 };

export const calm = (g: Sun, r = 26) => !g.foes.some((f) => foeAlive(f) && f.seen && !f.last && f.k !== "dummy" && f.k !== "partner" && gapTo(g, f) < r);
/** Take up a pose. False if this isn't the time for it. */
export function askPose(g: Sun, k: PoseKind): boolean {
  const p = POSES[k],
    ride = g.mode === "ride";
  if (g.phase !== "play" || g.down || g.swing || g.dodge || g.stun > 0 || g.guard || g.choice || !g.armed || g.kit.drink) return false;
  if (g.mode !== "walk" && !(ride && p.ride)) return false;
  if (g.mode === "walk" && !g.floor) return false;
  // The same one again puts it away.
  if (g.pose?.k === k) {
    g.pose = null;
    return true;
  }
  toBlade(g);
  if (p.blade !== "any" && g.drawn !== (p.blade === "out")) {
    g.drawn = p.blade === "out";
    event(g, "sheathe", null, g.drawn ? 1 : 0);
  }
  g.pose = { k, t: 0, at: g.time };
  if (k === "challenge" || k === "raise") event(g, "salute", [g.x, g.y + 1.5, g.z], k === "raise" ? 0.7 : 1, k);
  if (k === "challenge")
    // Whoever hears it comes for the one who called.
    for (const f of g.foes) if (foeAlive(f) && f.seen && gapTo(g, f) < 18) f.grudge[g.seat] = Math.min(6, (f.grudge[g.seat] ?? 0) + 2);
  if (k === "victory" && together(g))
    // Friends standing by with nothing to do fall in beside whoever began, in time with them.
    for (const p2 of standing(leadOf(g))) if (p2 !== g && Math.hypot(p2.x - g.x, p2.z - g.z) < 9 && Math.hypot(p2.vx, p2.vz) < 0.4 && calm(p2) && askable(p2)) {
      if (!p2.drawn) event(p2, "sheathe", null, 1);
      p2.drawn = true;
      p2.pose = { k, t: 0, at: p2.time };
    }
  return true;
}
const askable = (g: Sun) => !g.down && !g.swing && !g.dodge && !g.guard && !g.pose && g.mode === "walk" && g.floor && g.kit.arm === "blade" && g.armed;
export function stepPose(g: Sun, dt: number) {
  const o = g.pose;
  if (!o) return;
  const p = POSES[o.k],
    was = o.t;
  o.t += dt;
  // The guard meets the scabbard.
  if (o.k === "sheathe" && was < p.click! && o.t >= p.click!) event(g, "click", [g.x, g.y + 1, g.z], 1);
  const moving = Math.hypot(...g.tv.mv) > 0.3 || Math.hypot(...g.phone.mv) > 0.3;
  if ((p.dur && o.t >= p.dur) || g.swing || g.dodge || g.guard || g.tv.guard || g.phone.guard || g.stun > 0 || g.hurtAt > o.at || g.down || g.kit.arm !== "blade" || g.kit.drink || (moving && !p.move && g.mode === "walk") || (o.k === "walk" && (g.tv.sprint || g.phone.sprint)) || (g.mode !== "walk" && !p.ride) || (p.blade === "in" && g.drawn) || (p.blade === "out" && !g.drawn)) g.pose = null;
}
/** Sword sheathed, hand on it, waiting: gathers, and the draw carries it. */
export function stepIai(g: Sun, dt: number, asks: boolean) {
  const on = asks && g.armed && !g.drawn && g.kit.arm === "blade" && !g.swing && !g.dodge && g.stun <= 0 && g.mode === "walk" && !g.kit.drink;
  const was = g.iai;
  g.iai = on ? Math.min(1, g.iai + dt / IAI.time) : Math.max(0, g.iai - dt * 3);
  if (was < 1 && g.iai >= 1) event(g, "ready");
}
/** Beaten, but still on its knees: the last cut is somebody's to make. True if it should wait. */
export function kneels(g: Sun, f: Foe): boolean {
  if (f.last) {
    const s = g.swing;
    f.fin = s ? [s.k === "thrust" ? 0 : s.dx, s.k === "thrust" ? 0 : s.dy, s.k === "thrust" ? 1 : 0] : [random(g) < 0.5 ? 1 : -1, -0.4, 0];
    f.finBy = s ? g.seat : -1;
    return false;
  }
  f.last = Math.max(0.01, g.time);
  f.hp = 1;
  f.s = "broken";
  f.a = 0;
  f.span = g.party.some((p) => p.auto) ? FINISH.auto : FINISH.wait;
  f.atk = null;
  f.v = f.g = null;
  f.ward = 0;
  return true;
}
export const drawn = (g: Sun, p: number) => clamp(p + IAI.power * g.iai, 0, 1);

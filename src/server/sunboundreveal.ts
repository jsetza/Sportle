/**
 * SUNBOUND: the look at a place before it begins. Before the first tick of a fresh mission the
 * world is held exactly as it is while the display shows where it happens: no time passes for
 * anyone, no enemy sees, nothing is said and nothing is worn down. It has a clock of its own, so
 * a frozen game can still finish it, and it ends by itself if nobody does.
 */
import { TUNING as C } from "../shared/sunbound.ts";
import { CUES, LINGER, REVEALS, cuesOf } from "../shared/sunboundguide.ts";
import { leadOf, say, type Sun } from "./sunboundstate.ts";

/** Keys held since before it began must be let go before they can end it; a deliberate push is this far and this long. */
const PUSH = { far: 0.5, time: 0.2, grace: 0.35 };
/** Is there one for this stage, and does the leader want to see it? Called when a stage begins. */
export function offerReveal(g: Sun, resumed: boolean) {
  // Reenacted's: those that open the stage, unless they come back to it.
  const own = resumed ? undefined : cuesOf(g.mission).find((c) => CUES[c].stage === g.stage && !CUES[c].mid);
  if (own) {
    if (!offerCue(g, own)) unsaid(g, own, -1);
    return;
  }
  const r = REVEALS[g.mission];
  if (!r || resumed || !g.show || r.stage !== g.stage || g.reveal) return;
  // Once each time a mission is begun, whatever happens after.
  g.show = false;
  g.reveal = { id: g.mission + "." + g.stage, n: ++g.reveals, t: 0, of: r.time, over: !!r.over, push: 0, free: false, rush: false, ...(r.over ? {} : { pace: LINGER }) };
}
/** Show one of the named ones, if the leader still wants it. True when it will be. */
export function offerCue(g: Sun, id: string) {
  const c = CUES[id];
  if (!c || g.reveal || !g.cues.includes(id)) return false;
  g.cues = g.cues.filter((q) => q !== id);
  g.sub = "";
  g.reveal = { id, n: ++g.reveals, t: 0, of: c.time, over: !!c.over, push: 0, free: false, rush: false, ...(c.live ? { live: true } : c.over ? {} : { pace: LINGER }) };
  return true;
}
/** What was to be said over a picture nobody watched to the end, if it matters. */
function unsaid(g: Sun, id: string, from: number) {
  let t = g.time + 0.5;
  for (const [at, s, must] of CUES[id]?.lines ?? [])
    if (must && at > from) {
      g.queue.push({ t, s });
      t += 1.2 + s.length * 0.055;
    }
}
/** How dark the picture is: not at all once its opening has been shown. */
export const dimmed = (g: Sun) => (g.reveal || (g.opened === g.mission + "." + g.stage && g.st < 4) ? 0 : g.fade);
/** The world stands still for it. */
export const held = (g: Sun) => !!g.reveal && !g.reveal.over && !g.reveal.live;
/** One tick of its own clock. True while the world must wait. */
export function stepReveal(g: Sun): boolean {
  const r = g.reveal;
  if (!r) return false;
  if (r.over) {
    // It plays over a scene that is moving anyway, and keeps that scene's time.
    r.t = g.st;
    if (g.mission + "." + g.stage !== r.id || r.t >= r.of) g.reveal = null;
    return false;
  }
  const was = r.t;
  r.t += C.dt / (r.pace ?? 1);
  // The world's clock is stopped, so whatever is said stays up until the next thing is.
  for (const [at, s] of CUES[r.id]?.lines ?? []) if (at > was && at <= r.t) say(g, s);
  if (r.t < r.of) return !r.live;
  endReveal(g);
  // This tick was still the reveal's: the first one of the game is the next.
  return true;
}
/** Back to play. Whatever was pressed to get here is spent: it is not a cut, a step or an answer. */
export function endReveal(g: Sun) {
  g = leadOf(g);
  const r = g.reveal;
  if (!r) return;
  // Over a moving scene: the same seconds, only faster, so the ride arrives where it would have.
  if (r.over) r.rush = true;
  else {
    g.reveal = null;
    if (CUES[r.id] && r.t < r.of) {
      g.sub = "";
      unsaid(g, r.id, r.t);
    }
    // The picture has already come up out of the dark: it does not go back into it.
    g.opened = g.mission + "." + g.stage;
    if (g.card) g.cardUntil = g.time + 2;
  }
  for (const p of g.party) p.press = {};
}
/** The leader is trying to get on with it: a push of the stick, not a tremble. */
export function pushed(g: Sun, mv: readonly [number, number], ms: number) {
  const r = g.reveal;
  // On a ride, a push is how it is steered.
  if (!r || r.over || g.seat) return;
  const far = Math.hypot(mv[0], mv[1]);
  if (far < PUSH.far) {
    r.free = true;
    r.push = 0;
    return;
  }
  if (!r.free || r.t < PUSH.grace) return;
  r.push += Math.min(100, ms) / 1000;
  if (r.push >= PUSH.time) endReveal(g);
}
/** A press or a cut from the leader ends it. True when it was used up doing that. */
export function dismissed(g: Sun): boolean {
  const r = g.reveal;
  if (!r) return false;
  if (!g.seat && r.t >= PUSH.grace) endReveal(g);
  return true;
}

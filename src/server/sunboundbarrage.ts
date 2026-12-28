/**
 * SUNBOUND, Reenacted: when each thing in the battle over Stormspire happens. One beam at a time,
 * each at its own part of the fight on the ground, and each answered by the ships that are left.
 * It says when, writes down what was lost, and makes it heard; places, shapes and the length of
 * everything are in src/shared/sunboundbarrage.ts. It never harms anybody on the ground.
 */
import { ANSWER, KEEPS, LANCE, LINE, fellAt, lanceNow, strikesAt } from "../shared/sunboundbarrage.ts";
import { FELLED } from "../shared/sunboundfleet.ts";
import { SPIRE, SPIRE_STAGES } from "../shared/sunboundspire.ts";
import { heard, r3, speak } from "./sunboundhands.ts";
import { event, leadOf, type Sun } from "./sunboundstate.ts";

/** The part of the fight each belongs to, and what has to have happened in it. */
const WHEN: readonly (readonly [string, (g: Sun) => boolean])[] = [
  ["spirewake", (g) => g.st > 2.6], ["spirebase", (g) => g.st > 8], ["spirepush", (g) => (g.props.sled ?? 0) > 11], ["spirerun", (g) => g.st > 1],
];
/** What is said about it, seconds after the beam is lit: as she breaks, as they answer, and when a keep has gone. */
const SAID: readonly (readonly (readonly [number, string])[])[] = [
  [[LANCE.crack + 0.4, "MARO, radio: Seventy-three is hit! She's coming apart!"], [ANSWER.from, "COMMAND: All siege ships. The city's gun keeps. Everything you have."]],
  [[LANCE.crack + 0.4, "MARO, radio: Seventy-nine! Get out from under her!"], [ANSWER.hit + 0.8, "COMMAND: Second keep is down. Keep firing."]],
  [[LANCE.crack + 0.6, "MARO, radio: That's Seventy-six. Ren, hurry."], [ANSWER.hit + 0.8, "COMMAND: High Orris is burning. Hold the line."]],
  [[LANCE.crack + 0.4, "MARO, radio: Eighty-eight's hit, over the harbour! Don't look, run!"]],
];
const order = (stage: string) => (SPIRE_STAGES as readonly string[]).indexOf(stage);
/** Coming in at the start of a part, or back to it: what was lost is lost, and what is falling goes on falling. */
export function barrageFrom(g: Sun, resumed: boolean) {
  const p = g.props;
  if (resumed) {
    p.felled = g.op?.f ?? 0;
    for (let i = 0; i < FELLED.length; i++) if (i < p.felled) p["lance" + i] = -1; else delete p["lance" + i];
  }
  // Behind the doors nobody sees the rest of it happen.
  if (g.stage === "spirefall") for (let i = p.felled ?? 0; i < FELLED.length; i++) lose(g, i, -1);
}
function lose(g: Sun, i: number, at: number) {
  g.props["lance" + i] = at;
  g.props.felled = i + 1;
  const o = g.op, lead = leadOf(g);
  if (!o || (o.f ?? 0) > i) return;
  o.f = i + 1;
  if (lead.save.at?.m === g.mission) (lead.save.at = { ...lead.save.at, o: { ...o } }), lead.saves++;
}
export function stepBarrage(g: Sun, dt: number) {
  const i = g.props.felled ?? 0, now = lanceNow(g.props, g.time);
  if (now) sounds(g, now.i, now.t, dt);
  else if (i < FELLED.length && !g.reveal) {
    const [stage, ready] = WHEN[i], past = order(g.stage) - order(stage);
    if ((past > 0 && g.st > 2) || (past === 0 && ready(g))) {
      lose(g, i, r3(g.time));
      heard(g, "lancecharge", SPIRE.x, SPIRE.upper.y, SPIRE.z);
      speak(g, SAID[i]);
    }
  }
}
function sounds(g: Sun, i: number, t: number, dt: number) {
  const at = (n: number) => t >= n && t - dt < n, [x, y, z] = LINE[i].p;
  if (at(LANCE.charge)) heard(g, "lancefire", x * 0.5, y, z * 0.5), event(g, "quake", null, 0.3);
  if (at(LANCE.crack)) heard(g, "hullbreak", x, y, z), event(g, "quake", null, 0.5);
  for (const h of [0, 1] as const) if (at(strikesAt(i, h))) heard(g, "wreckfall", x, 10, z), event(g, "quake", null, h ? 0.45 : 0.7);
  if (at(ANSWER.from)) heard(g, "broadside", x, y, z);
  KEEPS.forEach((k, j) => { if (k.for === i && at(fellAt(j))) heard(g, "keepfall", k.x, 60, k.z), event(g, "quake", null, 0.4); });
}
/** Which way the upper eye has to look while it is burning a ship, or null when it is its own master. */
export function lookingAt(g: Sun): number | null {
  const now = lanceNow(g.props, g.time);
  if (!now || now.t > LANCE.charge + LANCE.sweep + 0.4) return null;
  const [x, , z] = LINE[now.i].p;
  return Math.atan2(x - SPIRE.x, z - SPIRE.z);
}

/**
 * SUNBOUND, Reenacted: what people shout while it is going on. When nothing the story needs is being
 * said, somebody beside Ren says something about what is happening just now: what is coming down, who
 * is running, what has been hit. Never the same thing again until everything else has been said, and
 * never over anybody. It only reads the battle; it changes nothing but the words.
 */
import { wokenFor } from "../shared/sunboundspire.ts";
import { isSpire } from "../shared/sunboundspire.ts";
import type { Strike } from "../shared/sunboundwrath.ts";
import { foeAlive, quiet, random, say, type Sun } from "./sunboundstate.ts";

const LINES = {
  charge: ["TAVI: This is it! With them, Ren, with all of them!", "SOLDIER: Nobody stops on the sand! Nobody stops!", "COMMAND: Every company, forward. Every company."],
  run: ["TAVI: Ours! Coming in low, get down!", "SOLDIER: Heron's rolling in! Heads down!", "MARO, radio: Two passes left in her. Make them count for something.", "SOLDIER WITH THE BIRD: Did you see that? Did you see it go?", "COMMAND: Guns on their second line. Watch the smoke, then go."],
  hit: ["SOLDIER: They're breaking! Their left is breaking!", "TAVI: That's half of them down. Go, before they stand up!", "MARO, radio: Good hit. Good hit. I can see daylight through them."],
  suns: ["TAVI: Arms are coming down! Move!", "SOLDIER: Suns! Suns! Get off the light!", "MARO, radio: It's throwing again, straight at you.", "TAVI: It never throws at its own. Get in close to them!"],
  ray: ["TAVI: The eye's open! Don't stand in a line!", "SOLDIER: It's looking at us. It's looking right at us.", "MARO, radio: Beam! Behind stone, now!"],
  ship: ["MARO, radio: We've lost another one. Keep going. Keep going.", "TAVI: There were twenty-five people in that.", "COMMAND: Do not go back for her. Take the wall."],
  low: ["TAVI: You're bleeding. Drink something, I've got this side.", "TAVI: Ren! Behind me, one breath, then back in."],
  won: ["TAVI: That one's done. Who's next?", "SOLDIER: Did you see what Ren just did?", "TAVI: Remind me never to spar with you."],
  close: ["SOLDIER: Shields! They've got shields up front!", "TAVI: Left side, left side, they're coming round!", "SOLDIER WITH THE BIRD: I'm still here. I'm still here.", "SOLDIER: Hold together! Shoulder to shoulder!"],
  tower: ["SOLDIER: Fourteen arms. I counted. Fourteen.", "TAVI: Don't look at it. Look at the next ten steps.", "MARO, radio: Nothing we fire at that thing even marks it.", "COMMAND: The tower is not your problem yet. The port is."],
} as const;
export type Bark = keyof typeof LINES;
export const BARKS: Readonly<Record<Bark, readonly string[]>> = LINES;
/** Kept beside the world and not in a save: who said what, and what has been noticed already. */
type Mouth = { next: number; said: Set<string>; seen: number; razed: number; word: boolean; slain: number; hit: number };
const MOUTHS = new WeakMap<Sun, Mouth>();
/** What there is to shout about just now, the most urgent first. */
function about(g: Sun, m: Mouth, strikes: readonly Strike[]): Bark | null {
  const p = g.props;
  if (p.word && !m.word) { m.word = true; return "charge"; }
  if ((p.razed ?? 0) > m.razed) { m.razed = p.razed!; return "ship"; }
  const fresh = strikes.filter((s) => s.id > m.seen);
  if (fresh.length) {
    m.seen = Math.max(...fresh.map((s) => s.id));
    const s = fresh.find((q) => q.k === "run") ?? fresh.find((q) => q.k === "rain" || q.k === "ray");
    if (s?.k === "run") { m.hit = g.time + s.warn + 2.4; return "run"; }
    if (s && random(g) < 0.5) return s.k === "ray" ? "ray" : "suns";
  }
  if (m.hit && g.time > m.hit) { m.hit = 0; return "hit"; }
  if (g.hp < 34) return "low";
  const near = g.foes.filter((f) => foeAlive(f) && Math.hypot(f.x - g.x, f.z - g.z) < 9).length, slain = g.foes.filter((f) => f.s === "dead" && f.a < 1.6 && Math.hypot(f.x - g.x, f.z - g.z) < 5).length;
  if (slain && random(g) < 0.4) return "won";
  if (near && random(g) < 0.3) return "close";
  return wokenFor(p, g.stage, g.time) !== null && random(g) < 0.12 ? "tower" : null;
}
export function stepBarks(g: Sun, strikes: readonly Strike[]) {
  if (g.reveal || g.phase !== "play" || !g.army || isSpire(g.stage)) return;
  const m = MOUTHS.get(g) ?? MOUTHS.set(g, { next: g.time + 3, said: new Set(), seen: 0, razed: g.props.razed ?? 0, word: false, slain: 0, hit: 0 }).get(g)!;
  if (g.time < m.next) return;
  m.next = g.time + 0.5;
  if (!quiet(g)) { m.next = g.time + 1.2; return; }
  const k = about(g, m, strikes);
  if (!k) return;
  let left = LINES[k].filter((s) => !m.said.has(s));
  if (!left.length) { if (k === "tower" || k === "ship") return; for (const s of LINES[k]) m.said.delete(s); left = [...LINES[k]]; }
  const s = left[Math.floor(random(g) * left.length)];
  m.said.add(s);
  say(g, s);
  m.next = g.time + 7 + 4 * random(g);
}

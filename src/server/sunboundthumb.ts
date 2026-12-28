/**
 * SUNBOUND: what makes a phone enough to play every stage with. One hand swings and points, one
 * thumb walks: nobody has a hand left to aim a camera with. So for a phone that asks for it the
 * view finds the nearest danger, Aim finds a target, the Cut button finds the line, a near enough
 * cut of the hand counts as the one that was needed, and Walk goes to the next step by itself.
 * Riding, it leans a little toward the way through. It never blocks, dodges, fires or cuts for anybody. And what the hand does with the phone never
 * turns the view: the view answers to enemies, to the Aim button and to the look pad.
 */
import { clamp, crosses, forward, lineGap, wrap, yawTo, type Slash, type V3 } from "../shared/sunbound.ts";
import { GUN, isGun } from "../shared/sunboundarms.ts";
import { OBSTACLES, castWorld, goneFrom, pathTo, skirt, standOf } from "../shared/sunboundworld.ts";
import { cuttable, targetOf } from "./sunboundfight.ts";
import { guideFor } from "./sunboundguide.ts";
import { marksOf } from "./sunboundguns.ts";
import { sagaWish } from "./sunboundsaga.ts";
import { byPhone, eyeOf, foeAlive, gapTo, midOf, type Foe, type Sun } from "./sunboundstate.ts";

/** Radians a cut of the hand may be off a line and still count as along it; the same for a guard to get past; how near an enemy has to be to be faced; how fast the view turns; how much of the steering is done for it. */
export const THUMB = { snap: 0.72, past: 1.05, near: 8.5, turn: 2.7, aim: 4.4, wait: 0.75, cone: 0.95, steady: 0.5, mouse: 20, still: 0.42 } as const;
/** Playing on a phone that wants help. */
export const eased = (g: Sun, now?: number) => g.phone.ease && byPhone(g, now);
/** On its way to the next step by itself: asked for, and no thumb on the stick. */
export const walking = (g: Sun, now?: number) => g.phone.go && Math.hypot(...g.phone.mv) < 0.05 && byPhone(g, now);

type Eye = { /** On its way round to somebody. */ coming?: boolean; /** Who the view is on, and since when. */ on: number; /** The look pad was used, or the view was sent somewhere: until when. */ hands: number; to: V3 | null; until: number; /** Aim took this lock, so letting go of Aim gives it back. */ took: boolean; side: number; /** The Cut button was pressed at this one: until when it is turned to. */ cut: number; cutBy: number; /** Walking, and getting nowhere: for how long, and which way it tries next. */ stuck: number; way: number; x: number; z: number; aside: number };
const eyes = new WeakMap<Sun, Eye>();
const eye = (g: Sun) => { let e = eyes.get(g); if (!e) eyes.set(g, (e = { on: 0, hands: -9, to: null, until: -9, took: false, side: 1, cut: 0, cutBy: -9, stuck: 0, way: 1, x: 0, z: 0, aside: -9 })); return e; };
/** A thumb on the look pad: the view is theirs, now and for a moment after. */
export const looked = (g: Sun) => { const e = eye(g); e.hands = g.time; e.to = null; };
/** A mouse turned it: whoever has one looks where they like, and nothing turns the view for them until it has lain still for a long while. */
export const steered = (g: Sun) => { const e = eye(g); e.hands = Math.max(e.hands, g.time + THUMB.mouse); e.to = null; e.cutBy = -9; };
/** Is somebody turning the view themselves just now? */
export const ownEyes = (g: Sun) => g.time - eye(g).hands < THUMB.wait;
/** "Show me": the view turns to a place, once. */
export const lookTo = (g: Sun, at: V3) => { const e = eye(g); e.to = at; e.until = g.time + 1.1; e.hands = -9; };

const LINES = [Math.PI, -0.62, 0, -2.52, -Math.PI / 2] as const;
/** The line that would do something here: along the carving, past the guard, or simply not the last one again. */
export function lineFor(g: Sun): { line: number | null; sure: boolean; /** What is to be cut, when it is a thing. */ at?: { x: number; z: number } } | null {
  const f0 = forward(g.yaw), ahead = (x: number, z: number, d: number) => d < (g.phone.ease ? 2.6 : 1) || (f0[0] * (x - g.x) + f0[2] * (z - g.z)) / d > 0.2;
  if (g.stage === "cut" && g.mission === "ashes") {
    const o = OBSTACLES.filter((q) => !g.props[q.id] && Math.abs(q.z - g.z) < 3.4).sort((a, b) => Math.abs(a.z - g.z) - Math.abs(b.z - g.z))[0];
    if (o) return { line: o.need === "down" ? -Math.PI / 2 : 0, sure: o.need !== "any", at: { x: g.x, z: o.z } };
  }
  const f = targetOf(g, 4.6, 0.1), o = cuttable(g).filter((c) => !g.props[c.id] && Math.hypot(c.x - g.x, clamp(g.z, c.z - c.half, c.z + c.half) - g.z) < 3.8 && ahead(c.x, c.z, Math.hypot(c.x - g.x, c.z - g.z)))
    .sort((a, b) => Math.hypot(a.x - g.x, a.z - g.z) - Math.hypot(b.x - g.x, b.z - g.z))[0];
  if (o && !(f && foeAlive(f) && f.k !== "dummy" && f.seen && gapTo(g, f) < 3)) return { line: o.line, sure: o.line !== null, at: { x: o.x, z: clamp(g.z, o.z - o.half, o.z + o.half) } };
  if (f?.g !== null && f?.g !== undefined) return { line: f.g, sure: true };
  return null;
}
/** A line across the screen as a cut: level ones to the side the last didn't go, all others downward. */
function along(g: Sun, line: number): [number, number] {
  let x = Math.cos(line), y = Math.sin(line);
  if (Math.abs(y) < 0.2) { const e = eye(g); e.side = -e.side; if (Math.sign(x) !== e.side) x = -x, y = -y; }
  else if (y > 0) x = -x, y = -y;
  return [x, y];
}
/** The Cut button: which way is the game's business, whether and when is the player's. */
export function chosen(g: Sun, s: Slash): Slash {
  const e = eye(g), near = g.foes.filter((f) => foeAlive(f) && f.s !== "under" && f.k !== "dummy" && gapTo(g, f) < 4.2).sort((a, b) => gapTo(g, a) + 2 * Math.abs(wrap(yawTo(g.x, g.z, a.x, a.z) - g.yaw)) - gapTo(g, b) - 2 * Math.abs(wrap(yawTo(g.x, g.z, b.x, b.z) - g.yaw)))[0];
  if (near && g.phone.ease) (e.cut = near.id), (e.cutBy = g.time + 0.32);
  const want = lineFor(g);
  // A chain or a barricade a step out of reach: the cut takes that step, as it does toward an enemy.
  if (want?.at && g.phone.ease && g.mode === "walk") {
    const d = Math.hypot(want.at.x - g.x, want.at.z - g.z), step = clamp(d - 1.5, 0, 1.6);
    if (d > 0.1) (g.vx += ((want.at.x - g.x) / d) * step * 5.2), (g.vz += ((want.at.z - g.z) / d) * step * 5.2);
    if (Math.abs(wrap(yawTo(g.x, g.z, want.at.x, want.at.z) - g.yaw)) > 0.5) lookTo(g, [want.at.x, g.y + 1, want.at.z]);
  }
  let line = want?.line ?? null;
  if (line === null) {
    // Nothing asks for one line: go round them, and never the same twice running.
    const last = g.cuts[g.cuts.length - 1]?.line ?? null, n = LINES.findIndex((l) => last !== null && lineGap(l, last) < 0.1 && Math.abs(wrap(l - last)) < 0.2);
    line = LINES[(n + 1) % LINES.length];
    return { ...s, k: "slash", dx: Math.cos(line), dy: Math.sin(line) };
  }
  const [dx, dy] = along(g, line);
  return { ...s, k: "slash", dx, dy };
}
/** A cut of the hand that was nearly the one needed becomes it, the way it was going. */
export function nearly(g: Sun, s: Slash): Slash {
  if (s.k !== "slash" || g.choice) return s;
  const want = lineFor(g), line = Math.atan2(s.dy, s.dx);
  if (!want?.sure || want.line === null) return s;
  // Past a guard anything that clears it already does; only what would just be stopped is turned.
  const gap = lineGap(line, want.line);
  if (gap > (want.at ? THUMB.snap : THUMB.past) || (!want.at && !crosses(want.line, line))) return s;
  const x = Math.cos(want.line), y = Math.sin(want.line), way = x * s.dx + y * s.dy < 0 ? -1 : 1;
  return { ...s, dx: x * way, dy: y * way };
}

/** Where when to go matters as much as where: gusts, hammers, tides and gaps have a walk of their own. */
const TIMED: ReadonlySet<string> = new Set(["tempest", "furnace", "tide", "moon", "r_return"]);
const WALKED: ReadonlySet<string> = new Set(["route", "act", "cut", "hold", "aim", "danger", "fight", "duel"]);
/** The Walk button goes where the guide points: the same marks everybody is shown, round the same corners. Null where the place has a way of its own. */
export function walkWish(g: Sun): { mv: [number, number]; run: boolean } | null {
  const s = guideFor(g), fight = s?.k === "fight" || s?.k === "duel";
  if (!s?.at || !WALKED.has(s.k) || g.foes.some((f) => foeAlive(f) && f.seen && f.k !== "dummy" && gapTo(g, f) < 16)) return null;
  if (!fight && TIMED.has(g.mission) && sagaWish(g)) return null;
  let [x, , z] = s.at;
  if (standOf(g.mission)) [x, z] = pathTo(g.mission, g.x, g.y, g.z, x, z, goneFrom(g));
  else [x, z] = skirt(g.x, g.y, g.z, x, z, 0.42, goneFrom(g));
  const d = Math.hypot(x - g.x, z - g.z), there = Math.hypot(s.at[0] - g.x, s.at[2] - g.z) < (s.k === "cut" ? 0.95 : fight ? 2 : s.k === "aim" ? 1.6 : 0.5);
  if (there || d < 0.3 || (s.k === "hold" && d < 1.2)) return { mv: [0, 0], run: false };
  // The view comes round with the walk, but for a thumb that is looking at something.
  if (g.time - eye(g).hands > THUMB.wait) turn(g, [x, g.y + 1.6, z], 2.4, 1 / 120, true);
  const e = eye(g), u = (x - g.x) / d, w = (z - g.z) / d;
  // Pressed against a corner: a step to one side, and next time to the other.
  e.stuck = Math.hypot(g.vx, g.vz) < 0.5 || Math.hypot(g.x - e.x, g.z - e.z) < 0.004 ? e.stuck + 1 / 120 : Math.max(0, e.stuck - 1 / 60);
  [e.x, e.z] = [g.x, g.z];
  if (e.stuck > 0.9) (e.stuck = 0), (e.way = -e.way), (e.aside = g.time + 0.5);
  if (g.time < e.aside) return { mv: [u * 0.3 - w * e.way, w * 0.3 + u * e.way], run: false };
  return { mv: [u, w], run: !s.quiet && (s.left !== undefined ? g.sta > 2 : d > 9 && g.sta > 25) };
}
/** Steering what carries you: a phone that wants help leans a little toward the way through, less the more its own hand leans. */
export function steadied(g: Sun, own: number): number {
  const s = g.ride && eased(g) ? guideFor(g) : null;
  if (s?.k !== "steer" || s.lean === undefined) return own;
  return clamp(own + clamp(s.lean / 26 - g.ride!.vOff / 24, -THUMB.steady, THUMB.steady) * (1 - Math.abs(own) * 0.6), -1, 1);
}
const clear = (g: Sun, at: V3) => { const e = eyeOf(g), v: V3 = [at[0] - e[0], at[1] - e[1], at[2] - e[2]], d = Math.hypot(...v) || 1; return castWorld(e, [v[0] / d, v[1] / d, v[2] / d], d, goneFrom(g)).d > d - 0.6; };
/** How far something is from the middle of the view, whatever the phone is pointing at. */
const aside = (g: Sun, at: V3) => { const e = eyeOf(g), d = Math.hypot(at[0] - e[0], at[2] - e[2]); return Math.hypot(wrap(yawTo(e[0], e[2], at[0], at[2]) - g.yaw), (Math.atan2(at[1] - e[1], d) - g.pitch) * 0.7); };
/** The enemy Aim would take: nearest the middle, near ones first, nothing behind a wall. */
export function preyOf(g: Sun, cone: number = THUMB.cone): Foe | null {
  const gun = isGun(g.kit.arm) ? g.kit.arm : null, far = gun ? Math.min(75, GUN[gun].range) : 16;
  let best: Foe | null = null, score = Infinity;
  for (const f of g.foes) {
    if (!foeAlive(f) || f.s === "under" || f.k === "partner") continue;
    const d = gapTo(g, f), a = aside(g, midOf(f)), s = a + d * 0.012 - (f.s === "wind" || f.s === "strike" ? 0.25 : 0);
    if (d > far || a > cone || s >= score || !clear(g, midOf(f))) continue;
    score = s;
    best = f;
  }
  return best;
}
/** The same for lamps, ropes, chains, glass and whatever is flying at the ship. */
function markFor(g: Sun, cone: number): V3 | null {
  let best: V3 | null = null, score = cone;
  for (const m of marksOf(g)) {
    const at: V3 = m.to ? [(m.at[0] + m.to[0]) / 2, (m.at[1] + m.to[1]) / 2, (m.at[2] + m.to[2]) / 2] : m.at, d = Math.hypot(at[0] - g.x, at[2] - g.z), far = isGun(g.kit.arm) ? GUN[g.kit.arm].range : 0, a = aside(g, at) + (d / (far || 1)) * 0.08;
    if (a < score && d < far * 1.1) (score = a), (best = at);
  }
  return best;
}
function turn(g: Sun, at: V3, rate: number, dt: number, level = false) {
  const e = eyeOf(g), d = Math.hypot(at[0] - e[0], at[2] - e[2]);
  g.yaw = wrap(g.yaw + clamp(wrap(yawTo(e[0], e[2], at[0], at[2]) - g.yaw) * 6, -rate, rate) * dt);
  if (!level) g.pitch = clamp(g.pitch + clamp((clamp(Math.atan2(at[1] - e[1], d), -0.7, 1.1) - g.pitch) * 6, -rate, rate) * dt, -1.25, 1.2);
}
/** One tick of the view for a thumb. Runs before the lock and the movement are worked out. */
export function stepThumb(g: Sun, dt: number, now: number) {
  const e = eye(g);
  if (!byPhone(g, now)) return;
  if (e.to && g.time < e.until) turn(g, e.to, 5, dt, true);
  if (!eased(g, now) || g.cinema) return;
  const gun = isGun(g.kit.arm) ? g.kit.arm : null, mine = g.time - e.hands < THUMB.wait, held = g.phone.guard || g.phone.hold;
  if (gun) {
    if (!held) { if (e.took) (g.lock = 0), (e.took = false); return; }
    // A body first, and the next one when it falls; then whatever else is there to be shot.
    if (gun !== "helion" && !g.lock) { const f = preyOf(g, e.took ? 1.3 : THUMB.cone); if (f) (g.lock = f.id), (e.took = true); }
    if (g.lock || mine) return;
    const at = markFor(g, gun === "helion" ? 0.42 : 0.8);
    if (at) turn(g, at, gun === "helion" ? 1.5 : THUMB.aim, dt);
    return;
  }
  if (e.took) (g.lock = 0), (e.took = false);
  // With a mouse in the other hand the view is nobody else's.
  if (e.hands > g.time) return;
  // Guard and Cut are buttons that mean somebody: the one whose blow lands next, or the one it was pressed at.
  if (g.mode === "walk" && !g.lock) {
    const struck = g.phone.guard ? g.foes.filter((f) => foeAlive(f) && (f.s === "wind" || f.s === "strike") && !f.done && gapTo(g, f) < 7).sort((a, b) => b.a / (b.span || 1) - a.a / (a.span || 1))[0] : g.time < e.cutBy ? g.foes.find((f) => f.id === e.cut && foeAlive(f)) : undefined;
    if (struck) return turn(g, midOf(struck), 9, dt, true);
  }
  // Sword out and somebody close: the view stays on them, unless a thumb says otherwise.
  if (g.lock || mine || g.mode !== "walk" || !g.armed || g.hush || g.choice) return;
  const old = g.foes.find((f) => f.id === e.on), good = (f: Foe) => foeAlive(f) && f.s !== "under" && f.seen && gapTo(g, f) < THUMB.near && Math.abs(f.y - g.y) < 3, blow = (f: Foe) => (f.s === "wind" || f.s === "strike") && !f.done;
  const f = old && good(old) && !g.foes.some((q) => q !== old && good(q) && blow(q) && !blow(old)) ? old : g.foes.filter(good).sort((a, b) => gapTo(g, a) - (blow(a) ? 4 : 0) - gapTo(g, b) + (blow(b) ? 4 : 0))[0];
  e.on = f?.id ?? 0;
  // Somebody already well in view is left there: it only comes round to who isn't, and stops when they are.
  const off = f ? Math.abs(wrap(yawTo(g.x, g.z, f.x, f.z) - g.yaw)) : 0;
  e.coming = off > THUMB.still || (e.coming && off > 0.08);
  if (f && e.coming) turn(g, midOf(f), blow(f) ? THUMB.turn * 1.8 : THUMB.turn, dt, true);
}

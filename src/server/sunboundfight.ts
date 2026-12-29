/**
 * SUNBOUND: the player on the server. Movement, the blade's real path through the world, cuts,
 * guards, parries, stamina and the disciplines. Phones and keyboards only say what they want.
 */
import {
  DISCIPLINES, DODGE, NEUTRAL, REST, THRUST_POSE, TUNING as C, add, arcPose, bladeFrom, clamp, crosses, damageOf, dirOf, forward, guardLine, lineGap, mul, qaxis, qmul, qrot, rightOf,
  slerp, smooth, swingStyle, sweepBlade, swingReach, viewRotation, wrap, yawTo, type Q4, type Slash, type V3, stride } from "../shared/sunbound.ts";
import { guarding } from "../shared/sunboundblade.ts";
import { FIELD, TIES } from "../shared/sunboundfield.ts";
import { HALF, OBSTACLES, SLABS, TOLL, TOLL_CELLS, TOLL_LAMPS, clearWay, embedded, freeSpot, goneFrom, ground, height, jarsIn, stand, standOf, slopeAt, under, walkOn } from "../shared/sunboundworld.ts";
import { GUN, isGun } from "../shared/sunboundarms.ts";
import { burst, mire, jarred, sighted, stepKit, toBlade } from "./sunboundguns.ts";
import { IAI, askPose, calm, drawn, kneels, stepIai, stepPose } from "./sunboundaura.ts";
import { balance, grudge, scaled, tough, warded } from "./sunboundcrowd.ts";
import { askDodge, slipped, tryDodge } from "./sunbounddodge.ts";
import { fieldWish, lookHere } from "./sunboundlight.ts";
import { caught, sagaCuts, sagaWish, wade } from "./sunboundsaga.ts";
import { assaultCuts } from "./sunboundassault.ts";
import { cutRanks } from "./sunboundranks.ts";
import { eased, ownEyes, stepThumb, walkWish, walking } from "./sunboundthumb.ts";
import { MOON } from "../shared/sunboundplaces.ts";
import { BOSSES, SPECS, byPhone, event, eyeOf, foeAlive, gapTo, leadOf, levelOf, midOf, phoneLive, pressed, random, say, shielded, skilled, standing, sword, together, YIELDS, type Attack, type Foe, type Sun } from "./sunboundstate.ts";

const SHEATHED: Q4 = bladeFrom([0.55, -0.8, 0.25], [0.3, 0.2, 1]);
const LEVEL: Q4 = bladeFrom([-0.96, 0.2, -0.22], [0, 0.35, -0.94]);
const UPRIGHT: Q4 = bladeFrom([-0.1, 0.98, -0.14], [-0.2, 0, -0.98]);

/** Who a cut or the camera should help toward: the locked foe, else the closest one in front. */
export function targetOf(g: Sun, reach: number, cone = 0.55): Foe | null {
  const l = g.lock ? g.foes.find((f) => f.id === g.lock && foeAlive(f)) : undefined;
  if (l && gapTo(g, l) < reach * 1.6) return l;
  let best: Foe | null = null,
    score = Infinity;
  const f0 = forward(g.yaw);
  for (const f of g.foes) {
    if (!foeAlive(f) || f.s === "under") continue;
    const d = gapTo(g, f);
    if (d > reach) continue;
    const a = (f0[0] * (f.x - g.x) + f0[2] * (f.z - g.z)) / (d || 1);
    if (a < cone && d > 0.9) continue;
    const s = d - a * 1.5;
    if (s < score) {
      score = s;
      best = f;
    }
  }
  return best;
}
export function startSwing(g: Sun, s: Slash, now = Date.now()) {
  if (g.phase !== "play" || g.paused || !g.armed || g.mode === "fall" || (g.mode === "still" && !g.ride) || g.stun > 0 || g.down) return false;
  // The leader's sword answers for the party.
  const ask = g.choice;
  if (ask && !g.seat && !ask.sworn && s.k === "slash" && Math.abs(s.dx) > 0.5 && g.st > 1.5) {
    // An answer: the first cut picks, the same cut again swears it. Hurried cuts pick, however fast
    // they come, but only one with a breath before it swears.
    const side = s.dx < 0 ? -1 : 1,
      since = g.time - ask.at;
    if (ask.on !== side) {
      // From a phone, straight after a pick, only a clearly harder cut changes it: that was the
      // wind-up, or the hand coming back. A key means what it says.
      if (since > 0.4 || s.p > ask.p + 0.12 || !byPhone(g, now)) {
        Object.assign(ask, { on: side, at: g.time, p: s.p });
        event(g, "ready");
      }
    } else if (since > 0.4 && g.time - g.swingAt > 0.4) {
      ask.sworn = true;
      event(g, "swear");
    }
  }
  // A brisk wind-up can look like a soft cut the other way. The real cut, clearly harder and
  // reversed, takes its place as long as nothing was struck.
  const old = g.swing,
    windup = !!old && !old.hit.size && !old.stopped && old.k === "slash" && s.k === "slash" && old.p < 0.35 && s.p > old.p + 0.12 && old.dx * s.dx + old.dy * s.dy < -0.3;
  if (windup) g.cuts.pop();
  else if (g.time - g.swingAt < C.gap * sword(g).gap || (old && old.t < old.dur * 0.5)) return false;
  // A cut always answers. Drawing from the sheath is quick; dropping a gun for the sword is not.
  const quick = !g.drawn && g.kit.arm === "blade";
  toBlade(g);
  g.kit.drink = 0;
  g.pose = null;
  // From the stance, the draw carries everything that was gathered.
  const iai = quick ? g.iai : 0;
  if (iai) s = { ...s, p: drawn(g, s.p) };
  g.iai = 0;
  const line = s.k === "thrust" ? null : Math.atan2(s.dy, s.dx);
  let repeat = 0;
  for (let i = g.cuts.length - 1; i >= 0; i--) {
    const c = g.cuts[i];
    if (g.time - c.t > 2.4 || (c.line === null) !== (line === null) || (line !== null && lineGap(c.line!, line) > 0.45)) break;
    repeat++;
  }
  const cost = C.swingCost * (0.75 + 0.6 * s.p) * sword(g).cost;
  const tired = g.sta < cost;
  g.sta = Math.max(0, g.sta - cost);
  g.staAt = g.time;
  const phone = byPhone(g, now);
  g.swing = { ...s, t: phone ? C.swing * 0.16 : 0, dur: C.swing, hit: new Set(), charged: g.focus >= 1 || iai >= 1 ? 1 : 0, style: swingStyle(s, { counter: g.time < g.counter, quick, charged: g.focus >= 1, dodge: g.dodge?.k ?? null, floor: g.floor, speed: Math.hypot(g.vx, g.vz) }), quick, tired, repeat, stopped: false };
  g.swingAt = g.time;
  if (g.focus >= 1) event(g, "charge");
  g.focus = 0;
  g.drawn = true;
  g.guard = false;
  g.cuts.push({ line, t: g.time });
  if (g.cuts.length > 6) g.cuts.shift();
  g.lastDir = s.k === "thrust" ? "thrust" : dirOf(s.dx, s.dy);
  event(g, quick ? "draw" : "swing", null, s.p, g.lastDir);
  if (tired) event(g, "tired");
  // Close the last step to a foe just out of reach.
  if (g.mode === "walk") {
    const f = targetOf(g, C.lunge + 0.8);
    if (f) {
      const want = clamp(gapTo(g, f) - 1.75, 0, 1.4),
        d = gapTo(g, f) || 1;
      g.vx += ((f.x - g.x) / d) * want * 5.2;
      g.vz += ((f.z - g.z) / d) * want * 5.2;
    }
  }
  return true;
}
/** Where the blade is in the world: from just above the guard to the tip. */
export function bladeWorld(g: Sun, bq = g.bq, bp = g.bp): [V3, V3] {
  const v = viewRotation(g.yaw, g.pitch),
    eye = eyeOf(g);
  const a = qrot(bq, [0, C.hilt, 0]),
    b = qrot(bq, [0, C.hilt + C.blade, 0]);
  return [add(eye, qrot(v, add(bp, a))), add(eye, qrot(v, add(bp, b)))];
}
function poseBlade(g: Sun, dt: number, now: number) {
  const phone = byPhone(g, now);
  let want: Q4;
  if (!g.drawn) want = SHEATHED;
  else if (phone && g.phone.q) want = g.phone.q;
  else if (g.guard) want = g.guardLine !== null && lineGap(g.guardLine, Math.PI / 2) < 0.6 ? UPRIGHT : LEVEL;
  else want = NEUTRAL;
  g.base = slerp(g.base, want, 1 - Math.exp(-dt / (phone ? 0.014 : 0.055)));
  let q = g.base,
    p: V3 = [REST[0] * g.hand, REST[1], REST[2]];
  if (phone) p = add(p, g.phone.off);
  if (g.guard && !phone) p = add(p, [-0.1 * g.hand, 0.15, -0.06]);
  if (!g.drawn) p = add(p, [0.1 * g.hand, -0.24, 0.1]);
  const s = g.swing;
  if (s) {
    const k = clamp(s.t / s.dur, 0, 1);
    let arc = s.k === "thrust" ? THRUST_POSE : arcPose(s.dx, s.dy, k);
    // Aim the arc at the target's body, so a level cut still meets something low or tall.
    const f = targetOf(g, 4.2);
    if (f) {
      const c = midOf(f),
        e = eyeOf(g),
        d = Math.hypot(c[0] - e[0], c[2] - e[2]) || 1;
      const dy = clamp(wrap(yawTo(e[0], e[2], c[0], c[2]) - g.yaw), -0.6, 0.6),
        dp = clamp(Math.atan2(c[1] - e[1] + 0.12, d) - g.pitch, -0.7, 0.5);
      arc = qmul(qmul(qaxis([0, 1, 0], -dy), qaxis([1, 0, 0], dp)), arc);
    }
    const w = (phone ? C.arcAssist : 1) * smooth(0, 0.16, k + (phone ? 0 : 0.1)) * (1 - smooth(0.78, 1, k));
    q = slerp(g.base, arc, w);
    p = add(p, swingReach(s.k, s.dx, s.dy, k));
  }
  g.bq = q;
  g.bp = p;
}
export const GAIN = { blockedPoise: 0.4 };
/** A blow lands on a foe. Decides guard, armour, damage, stagger and death. */
export const READERS: ReadonlySet<string> = new Set(["duelist", "castellan", "executioner", "nahl", "marshal", "governor", "reflection", "champion", "valech", "ilsabet", "sovereign"]);
export function strikeFoe(g: Sun, f: Foe, s: { dx: number; dy: number; p: number; k: "slash" | "thrust"; charged: number; quick: boolean; tired: boolean; repeat: number }, at: V3, high = 0.6) {
  const spec = SPECS[f.k];
  const line = s.k === "thrust" ? null : Math.atan2(s.dy, s.dx);
  const open = f.s === "broken" || f.s === "stagger" || f.s === "recover";
  const blade = sword(g),
    boss = !!BOSSES[f.k];
  // How squarely it faces the player: 1 looking at you, -1 looking away.
  const front = (forward(f.h)[0] * (g.x - f.x) + forward(f.h)[2] * (g.z - f.z)) / (gapTo(g, f) || 1);
  let unseen = 1,
    fatal = false;
  if ((f.s === "patrol" || f.s === "alert" || f.s === "idle") && f.k !== "dummy" && f.k !== "partner") {
    // Struck unseen; from behind, one good cut is usually enough.
    if (!f.seen && !boss) unseen = (front < 0.35 ? 3 : 1.4) * blade.unseen;
    // From behind, a real cut ends it for anyone made of flesh. A twitch of the wrist doesn't.
    fatal = !f.seen && front < 0.35 && s.p >= 0.35 && ["infantry", "duelist", "marksman", "warden", "castellan"].includes(f.k);
    s = { ...s, charged: Math.max(s.charged, 1) };
  }
  f.seen = true;
  f.notice = 1;
  f.mark = 0;
  // It turns on whoever hurts it, often enough that friends can draw it off each other.
  if (together(g) && f.prey !== g.seat && f.s !== "wind" && f.s !== "strike" && random(g) < 0.35) {
    f.prey = g.seat;
    f.preyAt = g.time;
  }
  // Anyone who knows a sword reads a flurry: swing without a pause and the blade is turned aside
  // and answered. Openings, gathered light and cuts with a breath between them are never punished.
  let run = 1;
  for (let i = g.cuts.length - 1; i > 0 && g.cuts[i].t - g.cuts[i - 1].t < 0.52; i--) run++;
  const hasty = run >= (g.level === "story" ? 5 : 4);
  if (hasty && !open && g.time >= g.counter && f.s !== "strike" && s.charged < 1 && unseen === 1 && READERS.has(f.k)) {
    event(g, "block", at, 1);
    if (g.swing) g.swing.stopped = true;
    g.stop = Math.max(g.stop, 0.06);
    g.stun = Math.max(g.stun, 0.3);
    g.sta = Math.max(0, g.sta - 12);
    g.cuts = [];
    if (f.s !== "wind") f.next = g.time;
    if (!g.props.hintHaste) {
      g.props.hintHaste = 1;
      say(g, f.k === "nahl" ? "NAHL SEFANE: You are cutting the wind. Stop. Wait for me." : "Too many cuts, too fast: it turns them aside. Wait for the opening.");
    }
    return;
  }
  // A tower shield covers everything ahead of it. A gathered cut throws it wide.
  if (shielded(f) && !open && f.s !== "strike" && front > 0.25 && unseen === 1) {
    event(g, "block", at, 0.8, "shield");
    if (g.swing) g.swing.stopped = true;
    g.stop = Math.max(g.stop, 0.05);
    f.poise += 9 * blade.poise;
    if (s.charged >= 1 || f.poise >= balance(g, f)) breakFoe(g, f);
    else if (!g.props.hintShield) {
      g.props.hintShield = 1;
      say(g, f.k === "mirror" ? "The mirror takes everything from the front. Shatter it with glass, parry it, or go round." : "The shield takes everything from the front. Parry it, strike with gathered light, or go round.");
    }
    return;
  }
  // Its guard: a blade across the cut stops it; a stab is stopped by an upright guard.
  if (f.g !== null && !open && f.s !== "strike" && s.charged < 1 && g.time >= g.counter) {
    const stopped = line === null ? lineGap(f.g, Math.PI / 2) < 0.5 : crosses(f.g, line);
    if (stopped) {
      f.poise += damageOf({ power: s.p, kind: s.k, charged: 0, quick: s.quick, repeat: s.repeat, tired: s.tired }, { armour: 0, open: false, weak: false, reinforced: false }).stagger * GAIN.blockedPoise * blade.poise;
      event(g, "block", at, s.p);
      if (g.swing) g.swing.stopped = true;
      g.stop = Math.max(g.stop, 0.045);
      if (f.poise >= balance(g, f)) breakFoe(g, f);
      else if (f.k !== "dummy" && f.s !== "wind") f.next = Math.min(f.next, g.time + 0.15);
      return;
    }
  }
  // Vector Armor hardens on the line it was last hit; thrusts count as their own line.
  let reinforced = false;
  const vector = f.k === "sentinel" || (f.k === "executioner" && f.phase === 2) || ((f.k === "marshal" || f.k === "sovereign") && f.phase === 3);
  if (vector && !open) {
    const mine = line === null ? 9 : ((line % Math.PI) + Math.PI) % Math.PI;
    reinforced = f.v !== null && g.time - f.vAt < 5 && (f.v === 9 || mine === 9 ? f.v === mine : lineGap(f.v, mine) < 0.5);
    f.v = mine;
    f.vAt = g.time;
  }
  // Weak points: a guardian's core (a stab while it is open), a stalker's belly mid-leap.
  const weak = (f.k === "guardian" && s.k === "thrust" && (open || g.slow > 0)) || (f.k === "stalker" && f.s === "strike") || (f.k !== "guardian" && high > 0.82 && s.k === "thrust");
  const d = damageOf({ power: s.p, kind: s.k, charged: s.charged, quick: s.quick, repeat: s.repeat, tired: s.tired }, { armour: spec.armour, open, weak, reinforced });
  if (reinforced && f.k === "sentinel" && !g.props.hintVector) {
    g.props.hintVector = 1;
    say(g, "Its armour hardened there. Cut along a different line.");
  }
  let k = blade.damage * unseen;
  if (g.time < g.riposte && skilled(g, "riposte")) k *= 1.5;
  // The answer to a perfect dodge: one cut, harder than any other.
  if (g.time < g.counter) k *= DODGE.bonus;
  g.counter = -9;
  // White-hot iron: the blade slides off until water has been thrown on him.
  if (f.k === "furnace" && !((g.props.quenched ?? 0) > g.time)) {
    k *= 0.3;
    if (!g.props.hintQuench) {
      g.props.hintQuench = 1;
      say(g, "He is too hot to cut. Bring him to a pipe, and cut the pipe.");
    }
  }
  g.riposte = -9;
  const hard = together(g) ? tough(g, f.k) / warded(g, f) : 1;
  const dealt = fatal ? Math.max(f.hp, d.damage * k) : d.damage * k;
  f.hp -= fatal ? dealt : dealt / hard;
  if (boss) grudge(g, f, dealt);
  f.poise += d.stagger * blade.poise * (f.ward > 0 ? 0.3 : 1);
  if (line !== null) f.lines = [...f.lines, line].slice(-3);
  event(g, "hit", at, reinforced ? 0.15 : clamp(dealt / 46, 0.16, 1), reinforced ? "hard" : weak ? "weak" : open ? "open" : "");
  // The world holds its breath for as long as the blow deserves, and no longer.
  g.stop = Math.max(g.stop, C.hitstop + C.hitstopHard * clamp(dealt / 46, 0, 1) * (reinforced ? 0.2 : 1));
  if (f.k === "dummy" || f.k === "partner") {
    f.hp = spec.hp;
    if (f.k === "dummy") {
      f.s = "stagger";
      f.a = 0;
      f.span = 0.5;
      f.poise = 0;
    }
    return;
  }
  if (f.hp <= 0) {
    // A boss can't be skipped past a phase it hasn't fought yet.
    if (f.phase <= (BOSSES[f.k]?.at.length ?? 0)) {
      f.hp = 1;
      return;
    }
    if (unseen > 1) g.props.silent = (g.props.silent ?? 0) + 1;
    g.stop += C.hitstopKill;
    fell(g, f);
    // The last one left falls a little slower than the rest.
    if (!g.foes.some((o) => o !== f && foeAlive(o) && o.seen)) g.stop += 0.1;
    return;
  }
  if (f.poise >= balance(g, f)) breakFoe(g, f);
  else if (d.stagger > 14 && f.s !== "strike" && !reinforced && f.k !== "guardian" && !boss && !(f.k === "sentinel" && f.s === "wind")) {
    f.s = "stagger";
    f.a = 0;
    f.span = 0.34;
    f.atk = null;
    const n = Math.hypot(f.x - g.x, f.z - g.z) || 1;
    f.x += ((f.x - g.x) / n) * 0.18;
    f.z += ((f.z - g.z) / n) * 0.18;
  }
}
/** Someone goes down for good. */
export function fell(g: Sun, f: Foe) {
  if (BOSSES[f.k] && !YIELDS.has(f.k) && kneels(g, f)) {
    event(g, "break", midOf(f), 1, "last");
    return;
  }
  f.hp = 0;
  f.a = 0;
  f.atk = null;
  f.g = null;
  event(g, "down", midOf(f), 1, f.k);
  if (skilled(g, "harvest")) g.sta = Math.min(C.stamina, g.sta + 24);
  if (g.lock === f.id) g.lock = 0;
  if (YIELDS.has(f.k)) {
    // They yield; what comes next is not decided by the last cut.
    f.hp = 1;
    f.s = "broken";
    f.span = 1e6;
    g.props.yield = 1;
  } else f.s = "dead";
}
export function breakFoe(g: Sun, f: Foe, span = 1.9) {
  f.s = "broken";
  f.a = 0;
  f.span = BOSSES[f.k] ? span * 0.85 : span;
  f.poise = 0;
  f.g = null;
  f.atk = null;
  f.v = null;
  event(g, "break", midOf(f), 1, "foe");
}
function sweep(g: Sun, before: [V3, V3], after: [V3, V3]) {
  const s = g.swing!;
  const k = s.t / s.dur;
  if (s.stopped || k < 0.14 || k > 0.9 || g.choice) return;
  for (const f of g.foes) {
    if (!foeAlive(f) || f.s === "under" || s.hit.has(f.id)) continue;
    const spec = SPECS[f.k];
    if (gapTo(g, f) > 4.6) continue;
    const c = sweepBlade(before[0], before[1], after[0], after[1], [f.x, f.y + spec.r * 0.6, f.z], [f.x, f.y + spec.h - spec.r * 0.5, f.z], spec.r + C.assist);
    if (!c) continue;
    s.hit.add(f.id);
    strikeFoe(g, f, s, c.at, c.t);
    if (s.stopped) return;
  }
  // The rest of the Crown's line is as solid as whoever has picked you out.
  if (g.army && cutRanks(g, before, after, s.hit, 3.6)) g.stop = Math.max(g.stop, 0.045);
  for (const o of cuttable(g)) {
    if (g.props[o.id] || s.hit.has(o.id) || Math.hypot(o.x - g.x, o.z - g.z) > 4) continue;
    const oz = clamp(g.z, o.z - o.half, o.z + o.half);
    const c = sweepBlade(before[0], before[1], after[0], after[1], [o.x, o.y + 0.4, oz], [o.x, o.y + 2.1, oz], o.r);
    if (!c) continue;
    s.hit.add(o.id);
    const line = s.k === "thrust" ? null : Math.atan2(s.dy, s.dx);
    if (o.stab && line === null ? true : line !== null && (o.line === null || lineGap(line, o.line) < 0.5)) {
      g.props[o.id] = 1;
      event(g, "cut", c.at, 1, o.id);
      g.stop = 0.06;
      o.go?.();
    } else {
      s.stopped = true;
      event(g, "block", c.at, 0.7);
      say(g, g.mission.startsWith("r_") ? (o.line ? "It gives sideways. Cut straight down." : "It holds. Cut straight across.") : "The stone does not answer. Cut along the line carved in it.");
    }
    return;
  }
  // The wreck's obstructions.
  if (g.stage === "cut")
    for (const o of OBSTACLES) {
      if (g.props[o.id] || s.hit.has(o.id)) continue;
      const c = sweepBlade(before[0], before[1], after[0], after[1], [-2.2, g.y + 1.25, o.z], [2.2, g.y + 1.25, o.z], 0.75);
      if (!c) continue;
      s.hit.add(o.id);
      const line = s.k === "thrust" ? null : Math.atan2(s.dy, s.dx);
      const ok = o.need === "any" ? line !== null : line !== null && lineGap(line, o.need === "down" ? Math.PI / 2 : 0) < 0.62;
      if (ok) {
        g.props[o.id] = 1;
        event(g, "cut", c.at, 1, o.id);
        g.stop = 0.06;
      } else {
        s.stopped = true;
        event(g, "block", c.at, 0.7);
        say(g, o.need === "down" ? "It holds from the side. Cut straight down." : o.need === "side" ? "The skin is ribbed upright. Cut across it." : "Cut it, don't poke it.");
      }
      return;
    }
}
type Cuttable = { id: string; x: number; y: number; z: number; half: number; r: number; line: number | null; go?: () => void; /** A point does as well as an edge. */ stab?: boolean };
/** Things the sword can change: jars of light, and whatever the stage adds. */
export const cuttable = (g: Sun): Cuttable[] => [...jarsIn(g.mission, g.props).map((j) => ({ ...j, half: 0, r: 0.4, line: null, go: () => burst(g, j) })), ...staged(g)];
function staged(g: Sun): Cuttable[] {
  if (g.mission === "master" && g.stage === "stones") return SLABS.map((s) => ({ id: s.id, x: s.x, y: height(s.x, s.z), z: s.z, half: 0, r: 0.95, line: s.line }));
  if (g.mission === "shadow")
    return [
      ...TOLL_LAMPS.map(([x, z], i) => ({ id: "lamp" + i, x: TOLL.x + x, y: TOLL.y, z: TOLL.z + z, half: 0, r: 0.45, line: null })),
      ...(g.stage === "cells" ? TOLL_CELLS.map((c) => ({ id: c.id, x: c.x, y: TOLL.y, z: c.z, half: 2.6, r: 0.8, line: null })) : []),
    ];
  // The ropes that hold the great mirrors.
  if (g.mission === "mirrors" && g.stage === "glare") return TIES.map((t) => ({ id: t.id, x: FIELD.x + t.x, y: height(FIELD.x + t.x, FIELD.z + t.z), z: FIELD.z + t.z, half: 0, r: 0.6, line: null }));
  if (g.mission === "banners" && g.goal && g.props.standard) return [{ id: "standard" + g.props.standard, x: g.goal.x, y: g.y, z: g.goal.z, half: 0, r: 0.7, line: null }];
  return g.mission.startsWith("r_") ? assaultCuts(g) : sagaCuts(g);
}
/** A foe's blow reaches the player: clash, parry, block, or hurt. Returns what happened. */
export function strikePlayer(g: Sun, f: Foe, a: Attack): "miss" | "parry" | "block" | "hurt" {
  if (g.dodge && g.dodge.t < g.dodge.safe) {
    slipped(g, f);
    return "miss";
  }
  const lv = levelOf(g);
  // A shock through the ground passes under anyone who has left it.
  if (a.ring && !g.floor) return "miss";
  if (together(g)) a = { ...a, damage: a.damage * scaled(g, f.k, "damage") };
  const at: V3 = add(eyeOf(g), add(mul(forward(g.yaw), 0.8), [0, -0.25, 0]));
  const soft = f.k === "partner";
  const good = (kind: "parry" | "clash") => {
    event(g, kind, at, 1);
    g.stop = Math.max(g.stop, 0.12);
    g.sta = Math.min(C.stamina, g.sta + 14);
    g.focus = Math.min(1, g.focus + 0.5);
    g.riposte = g.time + 1.8;
    if (skilled(g, "mending")) g.hp = Math.min(C.health, g.hp + 6);
    if (a.shot) {
      // Sent back down its own line.
      f.hp -= 60;
      event(g, "shot", at, 1, "back");
      if (f.hp <= 0) {
        fell(g, f);
        g.props.parries = (g.props.parries ?? 0) + 1;
        return "parry" as const;
      }
    }
    f.poise += SPECS[f.k].poise * (a.heavy ? 0.42 : 0.5);
    f.atk = null;
    if (f.poise >= balance(g, f) || soft) breakFoe(g, f, soft ? 1.1 : 2.1);
    else {
      f.s = "stagger";
      f.a = 0;
      f.span = 0.95;
    }
    g.props.parries = (g.props.parries ?? 0) + 1;
    return "parry" as const;
  };
  const faced = forward(g.yaw)[0] * (f.x - g.x) + forward(g.yaw)[2] * (f.z - g.z) > 0;
  if (!a.raw && faced && g.stun <= 0) {
    const s = g.swing;
    if (s && !a.shot && s.t < C.clash * lv.parry + 0.1 && !s.stopped && (a.line === null || s.k === "slash") && (a.line === null || crosses(Math.atan2(s.dy, s.dx), a.line))) {
      s.stopped = true;
      return good("clash");
    }
    if (g.guard) {
      const covered = a.line === null || g.guardLine === null || crosses(g.guardLine, a.line);
      if (covered && g.time - g.guardAt <= C.parry * lv.parry * (g.slow > 0 ? 1.5 : 1)) return good("parry");
      const cost = (a.heavy ? 36 : 15) * (covered ? 1 : 1.5);
      g.sta -= cost;
      g.staAt = g.time;
      if (g.sta <= 0) {
        g.sta = 0;
        g.stun = 0.9;
        g.guard = false;
        event(g, "break", at, 1, "you");
        if (!soft) hurt(g, a.damage * 0.55, f);
        return "hurt";
      }
      event(g, "guard", at, a.heavy ? 1 : 0.6);
      if (covered) g.props.blocks = (g.props.blocks ?? 0) + 1;
      if (!covered && !soft) hurt(g, a.damage * 0.45, f);
      g.vx += Math.sin(f.h) * (a.heavy ? 3 : 1.6);
      g.vz -= Math.cos(f.h) * (a.heavy ? 3 : 1.6);
      return "block";
    }
  }
  if (soft) {
    event(g, "hurt", at, 0.2, "touch");
    return "hurt";
  }
  hurt(g, a.damage, f);
  if (a.heavy) g.stun = Math.max(g.stun, 0.35);
  return "hurt";
}
const MERCY = 0.45;
export function hurt(g: Sun, d: number, from?: { x: number; z: number }) {
  if (g.phase !== "play" || d <= 0) return;
  d *= levelOf(g).hurt;
  if (g.down) return;
  // Against a crowd scaled up for several, one wound buys a moment: nobody is juggled to the ground.
  if (d > 4 && together(g) && g.time - g.hurtAt < MERCY) return;
  if (g.mission === "training" || g.mission === "lessons" || (g.sled && together(g))) d = Math.min(d, g.hp - 1);
  g.hp -= d;
  g.hurtAt = g.time;
  g.focus = 0;
  // Struck while drinking, the rest of it goes on the sand.
  g.kit.drink = 0;
  event(g, "hurt", from ? [from.x, g.y + 1.4, from.z] : null, clamp(d / 30, 0.2, 1));
  if (g.hp > 0) return;
  g.hp = 0;
  if (g.mode !== "walk" || !standing(g).some((p) => p !== g)) return die(g, "");
  // Friends are still up: down, not dead. Any of them can lift you.
  g.down = 0.001;
  g.swing = g.dodge = null;
  g.guard = false;
  g.lock = g.focus = 0;
  g.press = {};
  event(g, "down", [g.x, g.y + 1, g.z], 1, "friend");
  say(g, g.name + " is down. Stand over them and lift them up.", 4);
}
/** Back on their feet, by a friend's hand or when the fighting is over. */
export function rise(g: Sun, hp: number) {
  g.down = 0;
  g.hp = Math.max(g.hp, hp);
  g.sta = C.stamina;
  g.stun = 0.2;
  g.press = {};
}
/** The attempt is over, for everyone. */
export function die(g: Sun, why: string) {
  if (g.phase !== "play") return;
  g = leadOf(g);
  for (const p of g.party) {
    p.swing = null;
    p.press = {};
  }
  g.hp = 0;
  g.phase = "dead";
  g.deaths++;
  g.swing = null;
  g.st = 0;
  g.press = {};
  event(g, "fail", null, 1);
  say(g, why || "The sand is patient.", 9);
}
/** Disciplines, 1 to 3. */
function useAbility(g: Sun) {
  const i = g.ab,
    d = DISCIPLINES[i];
  if (!g.armed || g.mode !== "walk") return;
  if (g.cool[i] > 0 || g.sta < d.cost * 0.6) {
    event(g, "tired");
    return;
  }
  g.sta = Math.max(0, g.sta - d.cost);
  g.staAt = g.time;
  g.cool[i] = d.cool;
  event(g, "ability", null, 1, d.id);
  g.props["used_" + d.id] = 1;
  if (d.id === "sight") g.slow = 5;
  else if (d.id === "step") {
    const f = targetOf(g, 13, 0.4);
    const mv = moveWish(g);
    let dx: number, dz: number, far: number;
    if (f) {
      const n = gapTo(g, f) || 1;
      dx = (f.x - g.x) / n;
      dz = (f.z - g.z) / n;
      far = clamp(n - 1.7, 0.5, 9);
    } else {
      const fwd = Math.hypot(mv[0], mv[1]) > 0.2 ? mv : ([forward(g.yaw)[0], forward(g.yaw)[2]] as [number, number]);
      const n = Math.hypot(fwd[0], fwd[1]) || 1;
      dx = fwd[0] / n;
      dz = fwd[1] / n;
      far = 6.5;
    }
    g.dodge = { t: 0, x: dx, z: dz, k: "roll", safe: 0.3, dur: 0.24, speed: far / 0.24, fx: g.x, fz: g.z, clean: true };
  } else {
    for (const f of g.foes) {
      const n = gapTo(g, f);
      if (!foeAlive(f) || n > 6.5) continue;
      if (f.k === "dummy") continue;
      const k = 1 - n / 9;
      f.seen = true;
      if (f.s === "under") f.s = "chase";
      f.poise += SPECS[f.k].poise * 0.6 * k + 14;
      f.x += ((f.x - g.x) / (n || 1)) * 2.2 * k;
      f.z += ((f.z - g.z) / (n || 1)) * 2.2 * k;
      if (f.poise >= balance(g, f)) breakFoe(g, f);
      else if (!BOSSES[f.k] && f.k !== "guardian") {
        f.s = "stagger";
        f.a = 0;
        f.span = 0.9;
        f.atk = null;
      }
    }
  }
}
/** Movement asked for, in world axes. Whichever source is pushing wins. */
export function moveWish(g: Sun): [number, number] {
  const a = Math.hypot(...g.tv.mv) > 0.05 ? g.tv.mv : phoneLive(g) ? g.phone.mv : ([0, 0] as [number, number]);
  const f = forward(g.yaw),
    r = rightOf(g.yaw);
  return [f[0] * a[1] + r[0] * a[0], f[2] * a[1] + r[2] * a[0]];
}
/** Cinematic mode: the game walks and turns; the player only fights. */
function cinemaWish(g: Sun): { mv: [number, number]; run: boolean } {
  const gun = isGun(g.kit.arm) ? g.kit.arm : null,
    f = targetOf(g, gun ? 60 : 16, -1.1);
  if (g.mission === "mirrors") {
    const w = fieldWish(g, gun, !!f?.seen);
    if (w) return w;
  }
  // On a deck or a shard, whoever is across the gap has to wait until there is a way to them.
  if (f && f.seen && !(standOf(g.mission)?.up && !gun && gapTo(g, f) > 2.6 && !clearWay(g.x, g.y, g.z, f.x, f.z, goneFrom(g)))) {
    const d = gapTo(g, f) || 1,
      n: [number, number] = [(f.x - g.x) / d, (f.z - g.z) / d];
    turnToward(g, f.x, f.z, 3.4);
    // Give ground to a heavy blow that can't be blocked; otherwise hold sword distance.
    if (f.s === "wind" && f.atk?.raw && f.a > f.span * 0.55) return { mv: [-n[0], -n[1]], run: true };
    // With a gun in hand, stand off and let it work.
    const far = gun ? (gun === "noon" ? 18 : 8) : 2.05,
      k = clamp((d - far) / (gun ? 3 : 0.8), -1, 1);
    return { mv: Math.abs(k) < (gun ? 0.5 : 0.15) ? [0, 0] : [n[0] * k, n[1] * k], run: d > (gun ? far + 14 : 5) };
  }
  const way = sagaWish(g);
  if (way) {
    if (way.jump) g.press.dodge = 1;
    const d = Math.hypot(way.x - g.x, way.z - g.z);
    if (way.hold || d < 0.4) return { mv: [0, 0], run: false };
    turnToward(g, way.x, way.z, 2.2);
    return { mv: [(way.x - g.x) / d, (way.z - g.z) / d], run: way.run };
  }
  if (g.goal && !["ring", "boss", "nahl", "marshal", "oath", "garrison", "eye"].includes(g.stage) && g.mission !== "lessons") {
    const d = Math.hypot(g.goal.x - g.x, g.goal.z - g.z);
    if (d > 1.1) {
      turnToward(g, g.goal.x, g.goal.z, 1.5);
      return { mv: [(g.goal.x - g.x) / d, (g.goal.z - g.z) / d], run: d > 30 };
    }
  }
  return { mv: [0, 0], run: false };
}
export function turnToward(g: Sun, x: number, z: number, rate: number) {
  const e = wrap(yawTo(g.x, g.z, x, z) - g.yaw);
  g.yaw = wrap(g.yaw + clamp(e * 5, -rate, rate) * C.dt);
}
/** Keys can't tilt a blade, so their guard turns to meet the blow; the timing is still yours. */
function keysLine(g: Sun) {
  const f = g.foes.filter((o) => (o.s === "wind" || o.s === "strike") && !o.mark && !o.done && o.atk?.line !== null && gapTo(g, o) < 5.5).sort((a, b) => b.a / (b.span || 1) - a.a / (a.span || 1))[0];
  return f ? wrap(f.atk!.line! + Math.PI / 2) : 0;
}
/** What a slope does to someone on it: a steep dune face carries you down a little, and a wall of sand can't be climbed. */
function footing(g: Sun, p: { x: number; z: number }, wish: number, dt: number) {
  const n = slopeAt(p.x, p.z),
    rise = Math.hypot(n[0], n[2]) / n[1];
  // Only sand that is under their feet: past the edge of a floor it can be a long way down. Down a steep one they fall a little behind.
  if (rise < 0.6 || g.y - height(p.x, p.z) > (rise > 1.6 ? 1 : 0.35) || ground(p.x, p.z, g.y) - height(p.x, p.z) > 0.05) return;
  const l = Math.hypot(n[0], n[2]),
    dx = n[0] / l,
    dz = n[2] / l,
    wall = rise > 1.6;
  // Too steep to set foot on, from ground that isn't: along the bottom of it, or not at all. Sliding down is for whoever is on it.
  const at = slopeAt(g.x, g.z);
  if (wall && Math.hypot(at[0], at[2]) / at[1] <= 1.6) {
    const up = -((p.x - g.x) * dx + (p.z - g.z) * dz);
    if (up > 0) (p.x += dx * up), (p.z += dz * up);
    const s = slopeAt(p.x, p.z);
    if (Math.hypot(s[0], s[2]) / s[1] > 1.6) (p.x = g.x), (p.z = g.z);
    return;
  }
  if (wall) {
    const up = -((p.x - g.x) * dx + (p.z - g.z) * dz);
    if (up > 0) {
      p.x += dx * up;
      p.z += dz * up;
    }
  }
  // Going down or along it, some of the sand comes too. A stance holds, and climbing is already slow.
  const down = g.vx * dx + g.vz * dz,
    run = wall ? 4 : (wish > 0.1 || g.dodge) && down > -0.5 ? Math.min(1.3, (rise - 0.6) * 3) : 0;
  p.x += dx * run * dt;
  p.z += dz * run * dt;
}
export function stepPlayer(g: Sun, dt: number, now = Date.now()) {
  if (g.down || g.away) {
    if (g.down) g.down += dt;
    g.swing = null;
    g.guard = false;
    g.vx = g.vz = 0;
    if (g.mode === "walk") g.y = stand(g.x, g.z, g.y, 0, dt * 14);
    poseBlade(g, dt, now);
    return;
  }
  stepKit(g, dt, now);
  const gun = isGun(g.kit.arm) ? g.kit.arm : null;
  const fighting = g.foes.some((f) => foeAlive(f) && f.seen && f.k !== "dummy" && f.k !== "partner" && gapTo(g, f) < 22);
  const walk = g.mode === "walk";
  // ——— stamina, focus, cooldowns ———
  for (let i = 0; i < 3; i++) g.cool[i] = Math.max(0, g.cool[i] - dt);
  g.slow = Math.max(0, g.slow - dt);
  g.evade = Math.max(0, g.evade - dt);
  g.stun = Math.max(0, g.stun - dt);
  if (g.time - g.staAt > C.staminaDelay) g.sta = Math.min(C.stamina, g.sta + C.staminaRegen * (skilled(g, "breath") ? 1.25 : 1) * (g.guard ? (skilled(g, "steady") ? 0.85 : 0.45) : 1) * dt);
  if (!fighting && g.time - g.hurtAt > 6 && walk) g.hp = Math.min(C.health, g.hp + 5 * dt);
  const phone = byPhone(g, now);
  const src = phone ? g.phone : g.tv;
  // ——— guard ———
  const free = g.armed && g.drawn && !gun && !g.kit.drink && !g.swing && g.stun <= 0 && !g.dodge && (walk || g.mode === "ride");
  let guard = false;
  if (free) guard = src.guard || (phone && !!g.phone.q && guarding(g.phone.q, 0) && g.time - g.swingAt > 0.45);
  if (guard && !g.guard) g.guardAt = g.time;
  g.guard = guard;
  g.guardLine = guard ? (eased(g, now) && src.guard ? keysLine(g) : phone && g.phone.q ? guardLine(g.phone.q) : g.props.upright ? Math.PI / 2 : keysLine(g)) : null;
  // On a phone, sheathed and held still says it too: the draw itself is the hand's.
  stepIai(g, dt, src.guard || (phone && !g.drawn && src.still));
  stepPose(g, dt);
  // ——— focus: hold steady, out of guard ———
  const steady = free && !guard && src.still && g.sta > 5;
  if (steady) {
    const was = g.focus;
    g.focus = Math.min(1, g.focus + dt / (C.focusTime * (skilled(g, "stillness") ? 0.67 : 1)));
    if (was < 1 && g.focus >= 1) event(g, "ready");
  } else if (!g.swing) g.focus = Math.max(0, g.focus - dt * 0.35);
  // ——— buttons ———
  if (pressed(g, "sheathe") && g.armed && !g.swing) {
    // With a gun out: put it away, and leave the sword where it is.
    if (gun) toBlade(g);
    if (g.drawn && calm(g) && walk && g.floor) askPose(g, "sheathe");
    else {
      g.drawn = !g.drawn;
      event(g, "sheathe", null, g.drawn ? 1 : 0);
    }
  }
  if (g.pick) {
    if (g.pick <= DISCIPLINES.length) g.ab = g.pick - 1;
    g.pick = 0;
  }
  if (pressed(g, "select")) g.ab = (g.ab + 1) % DISCIPLINES.length;
  if (pressed(g, "ability")) useAbility(g);
  if (pressed(g, "lock")) {
    if (g.lock) {
      // Next foe round to the right, else let go.
      const list = g.foes.filter((f) => foeAlive(f) && f.id !== g.lock && gapTo(g, f) < (gun ? 60 : 18) && f.s !== "under");
      const n = list.sort((a, b) => wrap(yawTo(g.x, g.z, a.x, a.z) - g.yaw) - wrap(yawTo(g.x, g.z, b.x, b.z) - g.yaw)).find((f) => wrap(yawTo(g.x, g.z, f.x, f.z) - g.yaw) > 0.05);
      g.lock = n ? n.id : 0;
    } else g.lock = ((gun && sighted(g)) || targetOf(g, 20, 0.2))?.id ?? 0;
  }
  stepThumb(g, dt, now);
  const locked = g.lock ? g.foes.find((f) => f.id === g.lock) : undefined;
  if (g.lock && (!locked || !foeAlive(locked) || gapTo(g, locked) > (gun ? 90 : 26))) g.lock = 0;
  // ——— movement ———
  if (walk) {
    let mv = moveWish(g),
      sprint = g.tv.sprint || (phoneLive(g, now) && g.phone.sprint);
    if ((g.cinema || walking(g, now)) && Math.hypot(...mv) < 0.05) {
      const c = (g.cinema ? null : walkWish(g)) ?? cinemaWish(g);
      mv = c.mv;
      sprint = c.run;
    }
    if (locked && !g.cinema) {
      turnToward(g, locked.x, locked.z, 5);
      const d = gapTo(g, locked);
      g.pitch += clamp(Math.atan2(midOf(locked)[1] - g.y - C.eye + (gun ? 0 : 0.1), d) - g.pitch, -1, 1) * Math.min(1, dt * (gun ? 9 : 4));
    } else if (g.cinema || (phone && !ownEyes(g))) {
      // Phones have no fine pitch control: ease the view back to level.
      const e = lookHere(g),
        eye = e && (g.cinema || (forward(g.yaw)[0] * (e[0] - g.x) + forward(g.yaw)[2] * (e[2] - g.z)) / (Math.hypot(e[0] - g.x, e[2] - g.z) || 1) > 0.8) ? e : null;
      const f = eye ? null : gun ? (g.cinema ? targetOf(g, 60, 0.2) : sighted(g, 0.93)) : targetOf(g, 6);
      const want = eye ? clamp(Math.atan2(eye[1] - g.y - C.eye, Math.hypot(eye[0] - g.x, eye[2] - g.z)), -0.5, gun ? 1 : 0.35) : f ? clamp(Math.atan2(midOf(f)[1] - g.y - C.eye + (gun ? 0 : 0.15), gapTo(g, f)), -0.5, gun ? 0.5 : 0.25) : 0;
      if (f || eye || g.cinema) g.pitch += (want - g.pitch) * Math.min(1, dt * (gun && g.cinema ? 8 : 2));
    }
    const wish = Math.hypot(mv[0], mv[1]),
      moon = g.mission === "moon" || (g.mission === "r_return" && g.stage === "cross");
    const jump = pressed(g, "dodge");
    if (jump && g.stun <= 0 && !g.dodge && g.floor) {
      if (moon && wish > 0.25) {
        // Hardly any weight: a step becomes a leap.
        g.vy = MOON.jump;
        g.vx = (mv[0] / wish) * MOON.leap;
        g.vz = (mv[1] / wish) * MOON.leap;
        g.floor = false;
        g.fallFrom = g.y;
        event(g, "whoosh", null, 0.5);
      } else if (wish > 0.25 || fighting || g.lock) askDodge(g);
      else {
        g.vy = C.jump;
        g.floor = false;
        event(g, "whoosh", null, 0.3);
      }
    } else if (jump) askDodge(g);
    tryDodge(g, mv, sprint || Math.hypot(g.vx, g.vz) > C.walk + 1);
    if (g.dodge) {
      g.dodge.t += dt;
      const k = g.dodge.t / g.dodge.dur,
        v = g.dodge.speed * (k < 0.6 ? 1 : 1 - (k - 0.6) * 1.6);
      g.vx = g.dodge.x * v;
      g.vz = g.dodge.z * v;
      if (k >= 1) g.dodge = null;
    } else {
      sprint &&= g.sta > 1 && wish > 0.3 && !guard && !g.kit.drink && !(gun && (src.guard || g.kit.aim > 0.3));
      if (sprint) {
        g.sta = Math.max(0, g.sta - C.sprintCost * dt);
        g.staAt = Math.max(g.staAt, g.time - C.staminaDelay + 0.2);
      }
      let top = (sprint ? C.sprint : g.hush && !g.drawn && !gun ? 2.3 : C.walk) * (guard ? 0.55 : g.stun > 0 ? 0.25 : g.swing ? 0.7 : 1);
      if (gun) top *= 1 - (1 - GUN[gun].walk) * g.kit.aim;
      if (g.kit.drink) top *= 0.55;
      if (g.iai > 0) top *= 1 - (1 - IAI.walk) * g.iai;
      if (g.pose) top = Math.min(top, g.pose.k === "walk" ? 1.75 : g.pose.k === "shoulder" ? 2.6 : 2.1);
      if (moon && !g.floor && wish > 0.1) top = MOON.leap;
      if (g.mission === "tide") top *= wade(g);
      if (g.pools.length) top *= 1 - 0.55 * mire(g, g.x, g.z);
      // Climbing soft sand is slow.
      if (g.floor && wish > 0.1) {
        const rise = height(g.x + (mv[0] / wish) * 0.8, g.z + (mv[1] / wish) * 0.8) - height(g.x, g.z);
        top *= clamp(1 - rise * (rise > 0 ? 0.62 : 0.4), 0.45, 1.22);
      }
      const tx = mv[0] * top,
        tz = mv[1] * top,
        ex = tx - g.vx,
        ez = tz - g.vz,
        e = Math.hypot(ex, ez),
        lim = C.accel * (g.floor ? 1 : 0.25) * dt;
      const a = e > lim ? lim / e : 1;
      g.vx += ex * a;
      g.vz += ez * a;
    }
    const p = { x: g.x + g.vx * dt, z: g.z + g.vz * dt };
    for (const f of g.foes) {
      if (!foeAlive(f) || f.s === "under" || (f.s === "strike" && !g.dodge)) continue;
      const dx = p.x - f.x,
        dz = p.z - f.z,
        d = Math.hypot(dx, dz),
        m = SPECS[f.k].r + C.radius + 0.25;
      if (d < m && Math.abs(f.y - g.y) < 2) {
        p.x = f.x + (dx / (d || 1)) * m;
        p.z = f.z + (dz / (d || 1)) * m;
      }
    }
    const gone = goneFrom(g), way = walkOn(g, p, g.y, C.radius, gone);
    p.x = way.x;
    p.z = way.z;
    jarred(g, p, g.y, C.radius);
    if (g.floor) {
      const q = { ...p };
      footing(g, q, wish, dt);
      // Sand that carries somebody along does not carry them into a wall.
      if (q.x !== p.x || q.z !== p.z) { const o = walkOn(p, q, g.y, C.radius, gone); (p.x = o.x), (p.z = o.z); }
    }
    // Something came down or closed where they stood: out to the nearest place there is room.
    if (embedded(p.x, p.z, g.y, C.radius, gone, HALF)) {
      const out = embedded(g.x, g.z, g.y, C.radius, gone) ? freeSpot(p.x, p.z, g.y, C.radius, gone) : [g.x, g.z];
      if (out) [p.x, p.z] = out;
    }
    // Out of the way of something, as fast as anybody could be; nobody is ever somewhere else at once.
    const far = Math.hypot(p.x - g.x, p.z - g.z), most = Math.max(Math.hypot(g.vx, g.vz) * dt * 1.6, 0) + 0.08;
    if (g.floor && far > most) (p.x = g.x + ((p.x - g.x) * most) / far), (p.z = g.z + ((p.z - g.z) * most) / far);
    g.x = p.x;
    g.z = p.z;
    const gr = g.floor ? under(g.x, g.z, g.y, C.radius, gone) : ground(g.x, g.z, g.y);
    if (g.floor) {
      if (gr < g.y - 0.5) {
        g.floor = false;
        g.fallFrom = g.y;
      } else {
        // Over a crack: on its edge.
        if (gr !== g.y) g.y = stand(g.x, g.z, g.y, 0, dt * 18);
        g.vy = 0;
      }
    } else {
      g.vy -= (moon ? MOON.gravity : C.gravity) * dt;
      g.y += g.vy * dt;
      if (g.y <= gr) {
        g.y = gr;
        g.floor = true;
        event(g, "land", null, clamp(-g.vy / 9, 0.1, 1));
        if (g.vy < -11) hurt(g, (-g.vy - 11) * 7);
        g.vy = 0;
      }
    }
    caught(g);
    const v = Math.hypot(g.vx, g.vz);
    if (g.floor && !g.dodge) {
      g.stepFoot += v * dt;
      if (g.stepFoot > stride(v)) {
        g.stepFoot = 0;
        event(g, "step", [g.x, g.y, g.z], v / C.sprint, gr > height(g.x, g.z) + 0.1 ? "stone" : "sand");
      }
    }
  }
  // ——— blade ———
  const before = bladeWorld(g);
  if (g.swing) {
    g.swing.t += dt * (g.swing.stopped ? 1.6 : 1);
    if (g.swing.t >= g.swing.dur) g.swing = null;
  }
  poseBlade(g, dt, now);
  if (g.swing) sweep(g, before, bladeWorld(g));
}

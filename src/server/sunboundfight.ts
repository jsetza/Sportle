/**
 * SUNBOUND: the player on the server. Movement, the blade's real path through the world, cuts,
 * guards, parries, stamina and the disciplines. Phones and keyboards only say what they want.
 */
import {
  DISCIPLINES, NEUTRAL, REST, THRUST_POSE, TUNING as C, add, arcPose, bladeFrom, clamp, crosses, damageOf, dirOf, forward, guardLine, lineGap, mul, qaxis, qmul, qrot, rightOf,
  slerp, smooth, sweepBlade, swingReach, viewRotation, wrap, yawTo, type Q4, type Slash, type V3,
} from "../shared/sunbound.ts";
import { guarding } from "../shared/sunboundblade.ts";
import { OBSTACLES, collide, ground, height } from "../shared/sunboundworld.ts";
import { SPECS, byPhone, event, eyeOf, foeAlive, gapTo, midOf, phoneLive, pressed, say, type Attack, type Foe, type Sun } from "./sunboundstate.ts";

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
  if (g.phase !== "play" || g.paused || !g.armed || g.mode === "fall" || (g.mode === "still" && !g.ride) || g.stun > 0) return false;
  // A brisk wind-up can look like a soft cut the other way. The real cut, clearly harder and
  // reversed, takes its place as long as nothing was struck.
  const old = g.swing,
    windup = !!old && !old.hit.size && !old.stopped && old.k === "slash" && s.k === "slash" && old.p < 0.35 && s.p > old.p + 0.12 && old.dx * s.dx + old.dy * s.dy < -0.3;
  if (windup) g.cuts.pop();
  else if (g.time - g.swingAt < C.gap || (old && old.t < old.dur * 0.5)) return false;
  const quick = !g.drawn;
  const line = s.k === "thrust" ? null : Math.atan2(s.dy, s.dx);
  let repeat = 0;
  for (let i = g.cuts.length - 1; i >= 0; i--) {
    const c = g.cuts[i];
    if (g.time - c.t > 2.4 || (c.line === null) !== (line === null) || (line !== null && lineGap(c.line!, line) > 0.45)) break;
    repeat++;
  }
  const cost = C.swingCost * (0.75 + 0.6 * s.p);
  const tired = g.sta < cost;
  g.sta = Math.max(0, g.sta - cost);
  g.staAt = g.time;
  const phone = byPhone(g, now);
  g.swing = { ...s, t: phone ? C.swing * 0.16 : 0, dur: C.swing, hit: new Set(), charged: g.focus >= 1 ? 1 : 0, quick, tired, repeat, stopped: false };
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
export function strikeFoe(g: Sun, f: Foe, s: { dx: number; dy: number; p: number; k: "slash" | "thrust"; charged: number; quick: boolean; tired: boolean; repeat: number }, at: V3, high = 0.6) {
  const spec = SPECS[f.k];
  const line = s.k === "thrust" ? null : Math.atan2(s.dy, s.dx);
  const open = f.s === "broken" || f.s === "stagger" || f.s === "recover";
  if (f.s === "patrol" || f.s === "alert" || f.s === "idle") {
    // Struck unseen.
    if (f.k !== "dummy" && f.k !== "partner") s = { ...s, charged: Math.max(s.charged, 1) };
  }
  f.seen = true;
  f.notice = 1;
  // Its guard: a blade across the cut stops it; a stab is stopped by an upright guard.
  if (f.g !== null && !open && f.s !== "strike" && s.charged < 1) {
    const stopped = line === null ? lineGap(f.g, Math.PI / 2) < 0.5 : crosses(f.g, line);
    if (stopped) {
      f.poise += damageOf({ power: s.p, kind: s.k, charged: 0, quick: s.quick, repeat: s.repeat, tired: s.tired }, { armour: 0, open: false, weak: false, reinforced: false }).stagger * GAIN.blockedPoise;
      event(g, "block", at, s.p);
      if (g.swing) g.swing.stopped = true;
      g.stop = Math.max(g.stop, 0.045);
      if (f.poise >= spec.poise) breakFoe(g, f);
      else if (f.k !== "dummy" && f.s !== "wind") f.next = Math.min(f.next, g.time + 0.15);
      return;
    }
  }
  // Vector Armor hardens on the line it was last hit; thrusts count as their own line.
  let reinforced = false;
  const vector = f.k === "sentinel" || (f.k === "executioner" && f.phase === 2);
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
  f.hp -= d.damage;
  f.poise += d.stagger;
  if (line !== null) f.lines = [...f.lines, line].slice(-3);
  event(g, "hit", at, reinforced ? 0.15 : clamp(d.damage / 40, 0.25, 1), reinforced ? "hard" : weak ? "weak" : open ? "open" : "");
  g.stop = Math.max(g.stop, C.hitstop * (reinforced ? 0.5 : 0.6 + 0.6 * s.p));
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
    if (f.k === "executioner" && f.phase === 1) {
      f.hp = 1;
      return;
    }
    f.hp = 0;
    f.s = "dead";
    f.a = 0;
    event(g, "down", midOf(f), 1, f.k);
    if (g.lock === f.id) g.lock = 0;
    return;
  }
  if (f.poise >= spec.poise) breakFoe(g, f);
  else if (d.stagger > 14 && f.s !== "strike" && !reinforced && f.k !== "guardian" && f.k !== "executioner" && !(f.k === "sentinel" && f.s === "wind")) {
    f.s = "stagger";
    f.a = 0;
    f.span = 0.34;
    f.atk = null;
    const n = Math.hypot(f.x - g.x, f.z - g.z) || 1;
    f.x += ((f.x - g.x) / n) * 0.18;
    f.z += ((f.z - g.z) / n) * 0.18;
  }
}
export function breakFoe(g: Sun, f: Foe, span = 1.9) {
  f.s = "broken";
  f.a = 0;
  f.span = f.k === "executioner" ? span * 0.85 : span;
  f.poise = 0;
  f.g = null;
  f.atk = null;
  f.v = null;
  event(g, "break", midOf(f), 1, "foe");
}
function sweep(g: Sun, before: [V3, V3], after: [V3, V3]) {
  const s = g.swing!;
  const k = s.t / s.dur;
  if (s.stopped || k < 0.14 || k > 0.9) return;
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
/** A foe's blow reaches the player: clash, parry, block, or hurt. Returns what happened. */
export function strikePlayer(g: Sun, f: Foe, a: Attack): "miss" | "parry" | "block" | "hurt" {
  if (g.dodge && g.dodge.t < g.dodge.safe) return "miss";
  const at: V3 = add(eyeOf(g), add(mul(forward(g.yaw), 0.8), [0, -0.25, 0]));
  const soft = f.k === "partner";
  const good = (kind: "parry" | "clash") => {
    event(g, kind, at, 1);
    g.stop = Math.max(g.stop, 0.12);
    g.sta = Math.min(C.stamina, g.sta + 14);
    g.focus = Math.min(1, g.focus + 0.5);
    f.poise += SPECS[f.k].poise * (a.heavy ? 0.34 : 0.5);
    f.atk = null;
    if (f.poise >= SPECS[f.k].poise || soft) breakFoe(g, f, soft ? 1.1 : 2.1);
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
    if (s && s.t < C.clash + 0.1 && !s.stopped && (a.line === null || s.k === "slash") && (a.line === null || crosses(Math.atan2(s.dy, s.dx), a.line))) {
      s.stopped = true;
      return good("clash");
    }
    if (g.guard) {
      const covered = a.line === null || g.guardLine === null || crosses(g.guardLine, a.line);
      if (covered && g.time - g.guardAt <= C.parry * (g.slow > 0 ? 1.5 : 1)) return good("parry");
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
export function hurt(g: Sun, d: number, from?: { x: number; z: number }) {
  if (g.phase !== "play" || d <= 0) return;
  if (g.mission === "training") d = Math.min(d, g.hp - 1);
  g.hp -= d;
  g.hurtAt = g.time;
  g.focus = 0;
  event(g, "hurt", from ? [from.x, g.y + 1.4, from.z] : null, clamp(d / 30, 0.2, 1));
  if (g.hp <= 0) die(g, "");
}
export function die(g: Sun, why: string) {
  if (g.phase !== "play") return;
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
    g.dodge = { t: 0, x: dx, z: dz, safe: 0.3, dur: 0.24, speed: far / 0.24 };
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
      if (f.poise >= SPECS[f.k].poise) breakFoe(g, f);
      else if (f.k !== "executioner" && f.k !== "guardian") {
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
  const f = targetOf(g, 16, -1.1);
  if (f && f.seen) {
    const d = gapTo(g, f) || 1,
      n: [number, number] = [(f.x - g.x) / d, (f.z - g.z) / d];
    turnToward(g, f.x, f.z, 3.4);
    // Give ground to a heavy blow that can't be blocked; otherwise hold sword distance.
    if (f.s === "wind" && f.atk?.raw && f.a > f.span * 0.55) return { mv: [-n[0], -n[1]], run: true };
    const k = clamp((d - 2.05) / 0.8, -1, 1);
    return { mv: Math.abs(k) < 0.15 ? [0, 0] : [n[0] * k, n[1] * k], run: d > 5 };
  }
  if (g.goal && g.stage !== "ring" && g.stage !== "boss") {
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
export function stepPlayer(g: Sun, dt: number, now = Date.now()) {
  const fighting = g.foes.some((f) => foeAlive(f) && f.seen && f.k !== "dummy" && f.k !== "partner" && gapTo(g, f) < 22);
  const walk = g.mode === "walk";
  // ——— stamina, focus, cooldowns ———
  for (let i = 0; i < 3; i++) g.cool[i] = Math.max(0, g.cool[i] - dt);
  g.slow = Math.max(0, g.slow - dt);
  g.stun = Math.max(0, g.stun - dt);
  if (g.time - g.staAt > C.staminaDelay) g.sta = Math.min(C.stamina, g.sta + C.staminaRegen * (g.guard ? 0.45 : 1) * dt);
  if (!fighting && g.time - g.hurtAt > 6 && walk) g.hp = Math.min(C.health, g.hp + 5 * dt);
  const phone = byPhone(g, now);
  const src = phone ? g.phone : g.tv;
  // ——— guard ———
  const free = g.armed && g.drawn && !g.swing && g.stun <= 0 && !g.dodge && (walk || g.mode === "ride");
  let guard = false;
  if (free) guard = src.guard || (phone && !!g.phone.q && guarding(g.phone.q, 0) && g.time - g.swingAt > 0.45);
  if (guard && !g.guard) g.guardAt = g.time;
  g.guard = guard;
  g.guardLine = guard ? (phone && g.phone.q ? guardLine(g.phone.q) : g.props.upright ? Math.PI / 2 : 0) : null;
  // ——— focus: hold steady, out of guard ———
  const steady = free && !guard && src.still && g.sta > 5;
  if (steady) {
    const was = g.focus;
    g.focus = Math.min(1, g.focus + dt / C.focusTime);
    if (was < 1 && g.focus >= 1) event(g, "ready");
  } else if (!g.swing) g.focus = Math.max(0, g.focus - dt * 0.35);
  // ——— buttons ———
  if (pressed(g, "sheathe") && g.armed && !g.swing) {
    g.drawn = !g.drawn;
    event(g, "sheathe", null, g.drawn ? 1 : 0);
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
      const list = g.foes.filter((f) => foeAlive(f) && f.id !== g.lock && gapTo(g, f) < 18 && f.s !== "under");
      const n = list.sort((a, b) => wrap(yawTo(g.x, g.z, a.x, a.z) - g.yaw) - wrap(yawTo(g.x, g.z, b.x, b.z) - g.yaw)).find((f) => wrap(yawTo(g.x, g.z, f.x, f.z) - g.yaw) > 0.05);
      g.lock = n ? n.id : 0;
    } else g.lock = targetOf(g, 20, 0.2)?.id ?? 0;
  }
  const locked = g.lock ? g.foes.find((f) => f.id === g.lock) : undefined;
  if (g.lock && (!locked || !foeAlive(locked) || gapTo(g, locked) > 26)) g.lock = 0;
  // ——— movement ———
  if (walk) {
    let mv = moveWish(g),
      sprint = g.tv.sprint || (phoneLive(g, now) && g.phone.sprint);
    if (g.cinema && Math.hypot(...mv) < 0.05) {
      const c = cinemaWish(g);
      mv = c.mv;
      sprint = c.run;
    }
    if (locked && !g.cinema) {
      turnToward(g, locked.x, locked.z, 5);
      const d = gapTo(g, locked);
      g.pitch += clamp(Math.atan2(midOf(locked)[1] - g.y - C.eye + 0.1, d) - g.pitch, -1, 1) * Math.min(1, dt * 4);
    } else if (g.cinema || phone) {
      // Phones have no fine pitch control: ease the view back to level.
      const f = targetOf(g, 6);
      const want = f ? clamp(Math.atan2(midOf(f)[1] - g.y - C.eye + 0.15, gapTo(g, f)), -0.5, 0.25) : 0;
      if (f || g.cinema) g.pitch += (want - g.pitch) * Math.min(1, dt * 2);
    }
    const wish = Math.hypot(mv[0], mv[1]);
    const jump = pressed(g, "dodge");
    if (jump && g.stun <= 0 && !g.dodge && g.floor) {
      if (wish > 0.25 || fighting || g.lock) {
        if (g.sta >= C.dodgeCost * 0.5) {
          const b: [number, number] = wish > 0.25 ? [mv[0] / wish, mv[1] / wish] : [-forward(g.yaw)[0], -forward(g.yaw)[2]];
          g.dodge = { t: 0, x: b[0], z: b[1], safe: C.dodgeSafe, dur: C.dodgeTime, speed: C.dodgeSpeed };
          g.sta = Math.max(0, g.sta - C.dodgeCost);
          g.staAt = g.time;
          g.swing = null;
          event(g, "dodge");
        } else event(g, "tired");
      } else {
        g.vy = C.jump;
        g.floor = false;
        event(g, "whoosh", null, 0.3);
      }
    }
    if (g.dodge) {
      g.dodge.t += dt;
      const k = g.dodge.t / g.dodge.dur,
        v = g.dodge.speed * (k < 0.6 ? 1 : 1 - (k - 0.6) * 1.6);
      g.vx = g.dodge.x * v;
      g.vz = g.dodge.z * v;
      if (k >= 1) g.dodge = null;
    } else {
      sprint &&= g.sta > 1 && wish > 0.3 && !guard;
      if (sprint) {
        g.sta = Math.max(0, g.sta - C.sprintCost * dt);
        g.staAt = Math.max(g.staAt, g.time - C.staminaDelay + 0.2);
      }
      let top = (sprint ? C.sprint : C.walk) * (guard ? 0.55 : g.stun > 0 ? 0.25 : g.swing ? 0.7 : 1);
      // Climbing soft sand is slow.
      if (g.floor && wish > 0.1) {
        const rise = height(g.x + (mv[0] / wish) * 0.8, g.z + (mv[1] / wish) * 0.8) - height(g.x, g.z);
        top *= clamp(1 - rise * 0.55, 0.45, 1.15);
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
      if (!foeAlive(f) || f.s === "under" || f.s === "strike") continue;
      const dx = p.x - f.x,
        dz = p.z - f.z,
        d = Math.hypot(dx, dz),
        m = SPECS[f.k].r + C.radius + 0.25;
      if (d < m && Math.abs(f.y - g.y) < 2) {
        p.x = f.x + (dx / (d || 1)) * m;
        p.z = f.z + (dz / (d || 1)) * m;
      }
    }
    collide(p, g.y, C.radius, (id) => !!g.props[id]);
    g.x = p.x;
    g.z = p.z;
    const gr = ground(g.x, g.z, g.y);
    if (g.floor) {
      if (gr < g.y - 0.5) {
        g.floor = false;
        g.fallFrom = g.y;
      } else {
        g.y += (gr - g.y) * Math.min(1, dt * 18);
        g.vy = 0;
      }
    } else {
      g.vy -= C.gravity * dt;
      g.y += g.vy * dt;
      if (g.y <= gr) {
        g.y = gr;
        g.floor = true;
        event(g, "land", null, clamp(-g.vy / 9, 0.1, 1));
        if (g.vy < -11) hurt(g, (-g.vy - 11) * 7);
        g.vy = 0;
      }
    }
    const v = Math.hypot(g.vx, g.vz);
    if (g.floor && !g.dodge) {
      g.stepFoot += v * dt;
      if (g.stepFoot > (v > 4.5 ? 1.35 : 0.95)) {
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

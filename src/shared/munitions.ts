/**
 * Shared weapons code (Sportle Sky Aces now, Sportle Bomber Missions next): cannon rounds with
 * heat, guided missiles with locks, flares that decoy heat-seekers, radar locks that hard turns
 * break, dumb-fire rocket bursts, pulse mines, gravity bombs and blasts.
 *
 * Every hit is tested along the path between two ticks, in the target's own moving frame
 * (`sweptHit`), so fast rounds and missiles can't skip through a jet between ticks. The numbers
 * live in the game's TUNING table and are passed in as specs; nothing here is game-specific.
 */
import { clamp, forward, velocity, wrapAngle } from "./aircraft.ts";
import type { Craft } from "./aircraft.ts";

export type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/**
 * Did a point moving a0→a1 pass within r of a point moving b0→b1 during the same tick? Tested in
 * b's frame (relative motion), so a round and a jet closing at 1500 m/s can't miss each other
 * between ticks. Returns the fraction of the tick at closest approach, or -1.
 */
export function sweptHit(a0: V3, a1: V3, b0: V3, b1: V3, r: number) {
  const d0 = sub(a0, b0),
    d1 = sub(a1, b1);
  const m = sub(d1, d0);
  const mm = dot(m, m);
  const t = mm > 1e-9 ? clamp(-dot(d0, m) / mm, 0, 1) : 0;
  const c: V3 = [d0[0] + m[0] * t, d0[1] + m[1] * t, d0[2] + m[2] * t];
  return dot(c, c) <= r * r ? t : -1;
}
/** A target for hit tests: where it was at the start of the tick and where it is now. */
export type HitBody = { id: string; team: number; from: V3; to: V3; r: number };

// ——————————————————————————— Cannon ———————————————————————————
export type GunSpec = { rate: number; speed: number; life: number; damage: number; spread: number; heatPerSec: number; cool: number; overheatAt: number; resumeAt: number; range: number };
export type GunState = { heat: number; over: boolean; acc: number };
export const newGun = (): GunState => ({ heat: 0, over: false, acc: 0 });
export type Round = { owner: string; team: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; damage: number };
/**
 * Trigger held for one tick: heat builds while firing and cools otherwise; past the limit the gun
 * overheats and stays locked until it has cooled to `resumeAt`. Returns how many rounds leave
 * the barrel this tick (fractional rates accumulate).
 */
export function gunTick(g: GunState, spec: GunSpec, firing: boolean, dt: number, rateMul = 1) {
  if (g.over) {
    g.heat = Math.max(0, g.heat - spec.cool * dt);
    if (g.heat <= spec.resumeAt) g.over = false;
    g.acc = 0;
    return 0;
  }
  if (!firing) {
    g.heat = Math.max(0, g.heat - spec.cool * dt);
    g.acc = Math.min(g.acc, 0.999);
    return 0;
  }
  g.heat += spec.heatPerSec * dt;
  if (g.heat >= spec.overheatAt) {
    g.heat = spec.overheatAt;
    g.over = true;
    return 0;
  }
  g.acc += spec.rate * rateMul * dt;
  const n = Math.floor(g.acc);
  g.acc -= n;
  return n;
}
/** A round leaves the nose at muzzle speed plus the jet's own velocity, with a little spread. */
export function fireRound(owner: string, team: number, c: Craft, spec: GunSpec, rnd: () => number, damageMul = 1): Round {
  const f = forward(c);
  const sp = spec.spread;
  const dir = norm([f[0] + (rnd() - 0.5) * sp, f[1] + (rnd() - 0.5) * sp, f[2] + (rnd() - 0.5) * sp]);
  const v = velocity(c);
  return { owner, team, x: c.x + f[0] * 9, y: c.y + f[1] * 9 - 0.6, z: c.z + f[2] * 9, vx: v[0] + dir[0] * spec.speed, vy: v[1] + dir[1] * spec.speed, vz: v[2] + dir[2] * spec.speed, t: 0, life: spec.life, damage: spec.damage * damageMul };
}
/**
 * Move every round one tick and test it against the bodies along its path. Rounds that hit or
 * expire are removed. `ground` stops rounds at the terrain. `friendly` false skips teammates.
 */
export function stepRounds(rounds: Round[], bodies: HitBody[], dt: number, ground: (x: number, z: number) => number, friendly: boolean) {
  const hits: { round: Round; target: string; t: number }[] = [];
  let w = 0;
  for (const r of rounds) {
    const a0: V3 = [r.x, r.y, r.z];
    r.vy -= 9.81 * 0.3 * dt;
    r.x += r.vx * dt;
    r.y += r.vy * dt;
    r.z += r.vz * dt;
    r.t += dt;
    const a1: V3 = [r.x, r.y, r.z];
    let hit: { target: string; t: number } | null = null;
    for (const b of bodies) {
      if (b.id === r.owner || (!friendly && b.team === r.team && r.team >= 0)) continue;
      const t = sweptHit(a0, a1, b.from, b.to, b.r);
      if (t >= 0 && (!hit || t < hit.t)) hit = { target: b.id, t };
    }
    if (hit) {
      hits.push({ round: r, ...hit });
      continue;
    }
    if (r.t >= r.life || r.y < ground(r.x, r.z)) continue;
    rounds[w++] = r;
  }
  rounds.length = w;
  return hits;
}
/**
 * Where to aim the guns to hit a target flying straight (the pipper): the target's position
 * after the rounds' flight time. Returns the lead point and the time of flight.
 */
export function leadPoint(shooter: Pick<Craft, "x" | "y" | "z" | "h" | "p" | "v">, target: { x: number; y: number; z: number; vx: number; vy: number; vz: number }, muzzle: number) {
  const sv = velocity(shooter);
  let t = 0;
  let p: V3 = [target.x, target.y, target.z];
  for (let i = 0; i < 4; i++) {
    const d = len(sub(p, [shooter.x, shooter.y, shooter.z]));
    const closing = muzzle + dot(sv, norm(sub(p, [shooter.x, shooter.y, shooter.z])));
    t = d / Math.max(100, closing);
    p = [target.x + target.vx * t, target.y + target.vy * t, target.z + target.vz * t];
  }
  return { point: p, t };
}

// ——————————————————————————— Missiles and locks ———————————————————————————
export type SeekerKind = "heat" | "radar";
export type MissileSpec = {
  speed: number;
  /** Launch speed boost over the shooter's own and the motor's acceleration (m/s²). */
  accel: number;
  /** Turn rate (rad/s): limited, so a well-timed break turn or flares really dodge it. */
  turn: number;
  life: number;
  damage: number;
  /** Proximity fuse (m). */
  fuse: number;
  lockTime: number;
  /** Seeker cone (rad, off the shooter's nose) and lock range (m). */
  cone: number;
  range: number;
  /** Heat-seekers need a shot from behind: the shooter within this angle of the target's tail (rad). */
  rear: number;
  /** Chance a flare batch in the seeker's view pulls it off (heat), 0 for radar. */
  flareChance: number;
  /** Radar: lock quality lost per second while the target pulls at least this many G. */
  notchG: number;
  notchRate: number;
};
export type Missile = {
  id: number;
  kind: SeekerKind | "rocket";
  owner: string;
  team: number;
  target: string | null;
  /** A flare it has turned to (heat-seekers fooled by flares). */
  flare: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  v: number;
  t: number;
  life: number;
  /** Radar lock quality 1 → 0 (lost). */
  quality: number;
  lost: boolean;
  /** Flare batches already rolled against (each batch is one chance). */
  rolled: number[];
  /** Closest it came to its target (m), for "MISSILE DODGED!". */
  closest: number;
  damage: number;
  fuse: number;
};
export type Aim = { x: number; y: number; z: number; vx: number; vy: number; vz: number };
/** Angle (rad) between the shooter's nose and a point. */
export function offBoresight(c: Pick<Craft, "x" | "y" | "z" | "h" | "p">, p: { x: number; y: number; z: number }) {
  const f = forward(c);
  const d = norm([p.x - c.x, p.y - c.y, p.z - c.z]);
  return Math.acos(clamp(dot(f, d), -1, 1));
}
/** Is the shooter behind the target (within `rear` of its tail)? */
export function fromBehind(shooter: Pick<Craft, "x" | "y" | "z">, target: Pick<Craft, "x" | "y" | "z" | "h" | "p">, rear: number) {
  const tf = forward(target);
  const d = norm([target.x - shooter.x, target.y - shooter.y, target.z - shooter.z]);
  return Math.acos(clamp(dot(tf, d), -1, 1)) <= rear;
}
/** Can this seeker lock that target right now (cone, range and, for heat, from behind)? */
export function canLock(spec: MissileSpec, shooter: Craft, target: Craft) {
  const d = Math.hypot(target.x - shooter.x, target.y - shooter.y, target.z - shooter.z);
  if (d > spec.range || d < 60) return false;
  if (offBoresight(shooter, target) > spec.cone) return false;
  if (spec.rear < Math.PI && !fromBehind(shooter, target, spec.rear)) return false;
  return true;
}
export type Lock = { target: string | null; t: number; locked: boolean };
export const newLock = (): Lock => ({ target: null, t: 0, locked: false });
/**
 * One tick of the seeker: hold the current target while it stays lockable (the lock builds over
 * `lockTime`), else pick the lockable candidate nearest the nose and start again. Returns true
 * on the tick the lock completes.
 */
export function updateLock(l: Lock, spec: MissileSpec, shooter: Craft, candidates: { id: string; c: Craft }[], dt: number) {
  const cur = l.target ? candidates.find((q) => q.id === l.target) : undefined;
  if (cur && canLock(spec, shooter, cur.c)) {
    const was = l.locked;
    l.t = Math.min(spec.lockTime, l.t + dt);
    l.locked = l.t >= spec.lockTime;
    return l.locked && !was;
  }
  let best: { id: string; a: number } | null = null;
  for (const q of candidates) {
    if (!canLock(spec, shooter, q.c)) continue;
    const a = offBoresight(shooter, q.c);
    if (!best || a < best.a) best = { id: q.id, a };
  }
  l.target = best?.id ?? null;
  l.t = 0;
  l.locked = false;
  return false;
}
/** Launch a missile from the shooter toward its locked target (or straight ahead for rockets). */
export function launchMissile(id: number, kind: Missile["kind"], owner: string, team: number, c: Craft, spec: { speed: number; life: number; damage: number; fuse: number }, target: string | null, side = 0): Missile {
  const f = forward(c);
  const v = velocity(c);
  const rx = -Math.sin(c.h),
    rz = Math.cos(c.h);
  const sp = Math.max(c.v + 40, spec.speed * 0.6);
  return {
    id,
    kind,
    owner,
    team,
    target,
    flare: -1,
    x: c.x + rx * side * 2.5 + f[0] * 4,
    y: c.y - 1.5,
    z: c.z + rz * side * 2.5 + f[2] * 4,
    vx: kind === "rocket" ? f[0] * spec.speed + v[0] * 0.2 : f[0] * sp,
    vy: kind === "rocket" ? f[1] * spec.speed + v[1] * 0.2 : f[1] * sp,
    vz: kind === "rocket" ? f[2] * spec.speed + v[2] * 0.2 : f[2] * sp,
    v: kind === "rocket" ? spec.speed : sp,
    t: 0,
    life: spec.life,
    quality: 1,
    lost: false,
    rolled: [],
    closest: Infinity,
    damage: spec.damage,
    fuse: spec.fuse,
  };
}
/**
 * Steer a guided missile one tick toward an intercept point (lead pursuit), turning at most
 * `turn` rad/s, while the motor brings it up to speed. A lost or unguided missile flies straight.
 */
export function steerMissile(m: Missile, spec: Pick<MissileSpec, "speed" | "accel" | "turn">, aim: Aim | null, dt: number) {
  m.v = Math.min(spec.speed, m.v + spec.accel * dt);
  let dir = norm([m.vx, m.vy, m.vz]);
  if (aim && !m.lost) {
    const to: V3 = [aim.x - m.x, aim.y - m.y, aim.z - m.z];
    const d = len(to);
    const rel: V3 = [aim.vx - dir[0] * m.v, aim.vy - dir[1] * m.v, aim.vz - dir[2] * m.v];
    const closing = Math.max(60, -dot(rel, norm(to)));
    const t = clamp(d / closing, 0, 3);
    const want = norm([to[0] + aim.vx * t, to[1] + aim.vy * t, to[2] + aim.vz * t]);
    const ang = Math.acos(clamp(dot(dir, want), -1, 1));
    const maxT = spec.turn * dt;
    if (ang > 1e-6) {
      const k = Math.min(1, maxT / ang);
      // Slerp-ish: blend and renormalise (small steps).
      dir = norm([dir[0] + (want[0] - dir[0]) * k, dir[1] + (want[1] - dir[1]) * k, dir[2] + (want[2] - dir[2]) * k]);
    }
  }
  m.vx = dir[0] * m.v;
  m.vy = dir[1] * m.v;
  m.vz = dir[2] * m.v;
  m.x += m.vx * dt;
  m.y += m.vy * dt;
  m.z += m.vz * dt;
  m.t += dt;
}
/**
 * Radar lock: hard turns (at least `notchG`) wear the lock down; once it reaches zero the
 * missile goes dumb. Gentle flying lets it recover. Returns true on the tick the lock breaks.
 */
export function radarTrack(m: Missile, spec: MissileSpec, targetG: number, dt: number) {
  if (m.lost) return false;
  if (targetG >= spec.notchG) m.quality -= spec.notchRate * dt;
  else m.quality = Math.min(1, m.quality + 0.35 * dt);
  if (m.quality <= 0) {
    m.quality = 0;
    m.lost = true;
    return true;
  }
  return false;
}

// ——————————————————————————— Flares ———————————————————————————
export type FlareSpec = { per: number; life: number; recharge: number; max: number };
export type Flare = { id: number; batch: number; owner: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number };
/** A batch of flares thrown out behind and below the jet, fanning to the sides. */
export function dropFlares(owner: string, c: Craft, spec: FlareSpec, batch: number, firstId: number): Flare[] {
  const v = velocity(c);
  const rx = -Math.sin(c.h),
    rz = Math.cos(c.h);
  const out: Flare[] = [];
  for (let i = 0; i < spec.per; i++) {
    const side = (i - (spec.per - 1) / 2) * 18;
    out.push({ id: firstId + i, batch, owner, x: c.x, y: c.y - 1, z: c.z, vx: v[0] * 0.55 + rx * side, vy: v[1] * 0.55 - 12, vz: v[2] * 0.55 + rz * side, t: 0, life: spec.life });
  }
  return out;
}
export function stepFlares(flares: Flare[], dt: number) {
  let w = 0;
  for (const f of flares) {
    f.vx *= 1 - dt * 0.9;
    f.vz *= 1 - dt * 0.9;
    f.vy += (-9.81 * 0.6 - f.vy * 0.4) * dt;
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.z += f.vz * dt;
    f.t += dt;
    if (f.t < f.life) flares[w++] = f;
  }
  flares.length = w;
}
/**
 * A heat-seeker looks for new flare batches in its view (within its cone of its own heading and
 * nearer than its target). Each batch gets one roll at `flareChance`; a success turns it to
 * that flare for good. Returns the flare it now follows, or null.
 */
export function flareDecoy(m: Missile, spec: MissileSpec, flares: Flare[], targetPos: V3 | null, rnd: () => number): Flare | null {
  if (m.kind !== "heat") return null;
  if (m.flare >= 0) return flares.find((f) => f.id === m.flare) ?? null;
  const dir = norm([m.vx, m.vy, m.vz]);
  const td = targetPos ? len(sub(targetPos, [m.x, m.y, m.z])) : Infinity;
  for (const f of flares) {
    if (m.rolled.includes(f.batch) || f.t > 2.2) continue;
    const to: V3 = [f.x - m.x, f.y - m.y, f.z - m.z];
    const d = len(to);
    if (d > td + 40 || d > 2500) continue;
    const ang = Math.acos(clamp(dot(dir, norm(to)), -1, 1));
    if (ang > spec.cone * 1.6) continue;
    m.rolled.push(f.batch);
    if (rnd() < spec.flareChance) {
      m.flare = f.id;
      m.target = null;
      return f;
    }
  }
  return null;
}

// ——————————————————————————— Rockets, mines, bombs, blasts ———————————————————————————
export type RocketSpec = { speed: number; life: number; damage: number; burst: number; spread: number; splash: number; fuse: number; gap: number };
export type MineSpec = { life: number; arm: number; trigger: number; radius: number; emp: number; damage: number };
export type Mine = { id: number; owner: string; team: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number };
/** A pulse mine dropped behind the jet; it drifts to a stop and arms after `arm` seconds. */
export function dropMine(id: number, owner: string, team: number, c: Craft): Mine {
  const v = velocity(c);
  const f = forward(c);
  return { id, owner, team, x: c.x - f[0] * 12, y: c.y - 3, z: c.z - f[2] * 12, vx: v[0] * 0.15, vy: -4, vz: v[2] * 0.15, t: 0 };
}
export function stepMine(m: Mine, dt: number) {
  m.vx *= 1 - dt * 1.5;
  m.vy *= 1 - dt * 1.5;
  m.vz *= 1 - dt * 1.5;
  m.x += m.vx * dt;
  m.y += m.vy * dt;
  m.z += m.vz * dt;
  m.t += dt;
}
/** Is a body (moving this tick) inside a mine's trigger sphere? Swept, like every other test. */
export function mineTriggered(m: Mine, spec: MineSpec, b: HitBody) {
  if (m.t < spec.arm || b.id === m.owner) return false;
  const p: V3 = [m.x, m.y, m.z];
  return sweptHit(p, p, b.from, b.to, spec.trigger) >= 0;
}
export type BombSpec = { drag: number; damage: number; radius: number };
export type Bomb = { id: number; owner: string; team: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number };
/** A gravity bomb released with the aircraft's velocity (for the bomber game). */
export function dropBomb(id: number, owner: string, team: number, c: Craft): Bomb {
  const v = velocity(c);
  return { id, owner, team, x: c.x, y: c.y - 2, z: c.z, vx: v[0], vy: v[1], vz: v[2], t: 0 };
}
/** One tick of a falling bomb; returns true when it reached the ground (then call blast). */
export function stepBomb(b: Bomb, spec: BombSpec, ground: (x: number, z: number) => number, dt: number, wind: readonly [number, number] = [0, 0]) {
  // Air drag works on the bomb's speed through the air (the wind carries it along).
  b.vx += (wind[0] - b.vx) * spec.drag * dt;
  b.vz += (wind[1] - b.vz) * spec.drag * dt;
  b.vy -= 9.81 * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
  b.t += dt;
  return b.y <= Math.max(0, ground(b.x, b.z));
}
/** Damage falling off with distance inside a blast radius (1 at the centre, 0 at the edge). */
export function blastFalloff(d: number, radius: number) {
  return d >= radius ? 0 : 1 - (d / radius) ** 2 * 0.7 - (d / radius) * 0.3;
}
/** Bearing (rad, + = to the right) of a point from a craft's nose, flat on the ground. */
export function bearing(c: Pick<Craft, "x" | "z" | "h">, p: { x: number; z: number }) {
  return wrapAngle(Math.atan2(p.z - c.z, p.x - c.x) - c.h);
}

// ——————————————————————————— Bomber weapons (Sportle Bomber Missions) ———————————————————————————
/**
 * The bombsight: where a bomb released now would land. It runs the very same steps as a real
 * falling bomb (same drag, wind and tick), so the marker and the impact agree.
 */
export function predictImpact(from: { x: number; y: number; z: number; vx: number; vy: number; vz: number }, spec: BombSpec, ground: (x: number, z: number) => number, wind: readonly [number, number] = [0, 0], dt = 1 / 120, maxT = 40) {
  const b: Bomb = { id: 0, owner: "", team: 0, x: from.x, y: from.y - 2, z: from.z, vx: from.vx, vy: from.vy, vz: from.vz, t: 0 };
  while (b.t < maxT) if (stepBomb(b, spec, ground, dt, wind)) break;
  return { x: b.x, y: Math.max(0, ground(b.x, b.z)), z: b.z, t: b.t };
}
/** Where a bomb released from this craft would land (velocity from its heading, pitch and speed). */
export function sightPoint(c: Pick<Craft, "x" | "y" | "z" | "h" | "p" | "v">, spec: BombSpec, ground: (x: number, z: number) => number, wind: readonly [number, number] = [0, 0]) {
  const v = velocity(c);
  return predictImpact({ x: c.x, y: c.y, z: c.z, vx: v[0], vy: v[1], vz: v[2] }, spec, ground, wind);
}
/**
 * Torpedoes need a low, slow, level drop: above `maxAlt`, faster than `maxSpeed` or steeper than
 * `maxPitch` they break up on the water. In the window they run straight along the surface.
 */
export type TorpedoSpec = { maxAlt: number; maxSpeed: number; maxPitch: number; run: number; life: number; damage: number; radius: number };
export function torpedoWindow(alt: number, speed: number, pitch: number, spec: TorpedoSpec): { ok: boolean; why: "" | "HIGH" | "FAST" | "STEEP" } {
  if (alt > spec.maxAlt) return { ok: false, why: "HIGH" };
  if (speed > spec.maxSpeed) return { ok: false, why: "FAST" };
  if (Math.abs(pitch) > spec.maxPitch) return { ok: false, why: "STEEP" };
  return { ok: true, why: "" };
}
export type Torpedo = { id: number; owner: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; h: number; t: number; running: boolean; good: boolean; dead: boolean };
export function dropTorpedo(id: number, owner: string, c: Craft, alt: number, spec: TorpedoSpec): Torpedo {
  const v = velocity(c);
  return { id, owner, x: c.x, y: c.y - 2, z: c.z, vx: v[0], vy: v[1], vz: v[2], h: c.h, t: 0, running: false, good: torpedoWindow(alt, c.v, c.p, spec).ok, dead: false };
}
/**
 * One tick of a torpedo: it falls to the water, then (if dropped in the window) runs straight at
 * `run` m/s just under the surface for `life` seconds. Returns "water" on the tick it lands
 * (good or broken), "end" when its run is over, else null.
 */
export function stepTorpedo(t: Torpedo, spec: TorpedoSpec, dt: number): "water" | "end" | null {
  t.t += dt;
  if (!t.running) {
    t.vy -= 9.81 * dt;
    t.x += t.vx * dt;
    t.y += t.vy * dt;
    t.z += t.vz * dt;
    if (t.y <= 0) {
      t.y = -1;
      if (!t.good) {
        t.dead = true;
        return "water";
      }
      t.running = true;
      t.t = 0;
      t.vx = Math.cos(t.h) * spec.run;
      t.vz = Math.sin(t.h) * spec.run;
      t.vy = 0;
      return "water";
    }
    return null;
  }
  t.x += t.vx * dt;
  t.z += t.vz * dt;
  if (t.t >= spec.life) {
    t.dead = true;
    return "end";
  }
  return null;
}
/**
 * Skip-bombs bounce across water when they meet it at a shallow angle with enough speed (the
 * right release height and speed), losing some speed with every skip. Steeper or slower, they
 * sink. Tested along the path like every other weapon.
 */
export type SkipSpec = { maxAngle: number; minSpeed: number; keep: number; bounce: number; maxSkips: number; drag: number; damage: number; radius: number };
export type Skip = { id: number; owner: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; skips: number; dead: boolean };
export function dropSkip(id: number, owner: string, c: Craft): Skip {
  const v = velocity(c);
  return { id, owner, x: c.x, y: c.y - 2, z: c.z, vx: v[0], vy: v[1], vz: v[2], t: 0, skips: 0, dead: false };
}
/** Angle (rad, below level) and speed a skip-bomb would meet the water at, released from this height and velocity. */
export function skipContact(alt: number, vh: number, vy: number) {
  const fall = Math.sqrt(Math.max(0, vy * vy + 2 * 9.81 * Math.max(0, alt)));
  return { angle: Math.atan2(fall, Math.max(0.1, vh)), speed: vh };
}
/** Would a release now bounce? (The same test the water applies at the first contact.) */
export function skipWindow(alt: number, speed: number, pitch: number, spec: SkipSpec) {
  const vh = speed * Math.cos(pitch),
    vy = speed * Math.sin(pitch);
  const k = skipContact(alt, vh, vy);
  return { ok: k.angle <= spec.maxAngle && k.speed >= spec.minSpeed, angle: k.angle, low: k.angle <= spec.maxAngle, fast: k.speed >= spec.minSpeed };
}
/** One tick of a skip-bomb over water at height 0. Returns "skip" on a bounce, "sink" when it goes under, else null. */
export function stepSkip(s: Skip, spec: SkipSpec, ground: (x: number, z: number) => number, dt: number): "skip" | "sink" | "ground" | null {
  s.t += dt;
  s.vy -= 9.81 * dt;
  s.vx *= 1 - spec.drag * dt;
  s.vz *= 1 - spec.drag * dt;
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  s.z += s.vz * dt;
  const g = ground(s.x, s.z);
  if (g > 0.5 && s.y <= g) {
    s.dead = true;
    return "ground";
  }
  if (s.y > 0) return null;
  const vh = Math.hypot(s.vx, s.vz);
  const angle = Math.atan2(-s.vy, Math.max(0.1, vh));
  if (s.skips < spec.maxSkips && angle <= spec.maxAngle && vh >= spec.minSpeed) {
    s.skips++;
    s.y = 0.01;
    s.vy = -s.vy * spec.bounce;
    s.vx *= spec.keep;
    s.vz *= spec.keep;
    return "skip";
  }
  s.dead = true;
  s.y = 0;
  return "sink";
}
/**
 * Dive-bombing: release in a steep dive between two heights. Returns the cue for the HUD:
 * "DIVE" (not steep enough), "HOLD" (too high), "RELEASE" (in the window), "PULL UP" (too low).
 */
export type DiveSpec = { minAngle: number; high: number; low: number };
export function diveCue(alt: number, pitch: number, spec: DiveSpec): "DIVE" | "HOLD" | "RELEASE" | "PULL UP" {
  if (alt < spec.low) return "PULL UP";
  if (-pitch < spec.minAngle) return "DIVE";
  if (alt > spec.high) return "HOLD";
  return "RELEASE";
}
/**
 * Flak: a burst of anti-aircraft shells near a target, farther off the higher it flies (aimed
 * fire is harder high up). Area damage falls off from the burst's centre.
 */
export type FlakSpec = { radius: number; damage: number; spreadPerM: number; minSpread: number; lead: number };
export function flakBurst(target: Pick<Craft, "x" | "y" | "z" | "h" | "p" | "v">, alt: number, spec: FlakSpec, rnd: () => number, accuracy = 1): V3 {
  const v = velocity(target);
  const spread = Math.max(spec.minSpread, alt * spec.spreadPerM) / Math.max(0.25, accuracy);
  const r = () => (rnd() + rnd() + rnd() - 1.5) * spread;
  return [target.x + v[0] * spec.lead + r(), target.y + v[1] * spec.lead + r() * 0.6, target.z + v[2] * spec.lead + r()];
}
/** Damage a flak burst does at a distance (area damage, nothing past its radius). */
export const flakDamage = (d: number, spec: FlakSpec) => spec.damage * blastFalloff(d, spec.radius);
/** A round fired in a set direction (turrets, gunners) with the shooter's own velocity added. */
export function fireRoundDir(owner: string, team: number, from: V3, vel: V3, dir: V3, spec: GunSpec, rnd: () => number, damageMul = 1): Round {
  const sp = spec.spread;
  const d = norm([dir[0] + (rnd() - 0.5) * sp, dir[1] + (rnd() - 0.5) * sp, dir[2] + (rnd() - 0.5) * sp]);
  return { owner, team, x: from[0] + d[0] * 3, y: from[1] + d[1] * 3, z: from[2] + d[2] * 3, vx: vel[0] + d[0] * spec.speed, vy: vel[1] + d[1] * spec.speed, vz: vel[2] + d[2] * spec.speed, t: 0, life: spec.life, damage: spec.damage * damageMul };
}

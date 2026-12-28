/**
 * SUNBOUND on the server: guns, thrown things and the flask. The display and the phone only say
 * "trigger" and "aim"; where a shot goes, what stops it and what it does are decided here.
 *
 * Guns share the field with the sword instead of replacing it: shields stop glass, a trained blade
 * turns it aside, shots are heard, and closing in is always quicker than refilling.
 */
import { TUNING as C, add, clamp, dot, forward, len, lerp, mul, qinv, qmul, qrot, segmentGap, sub, wrap, type Q4, type V3 } from "../shared/sunbound.ts";
import {
  ARMS, CHARGE, FLASK, GEAR, GEAR_IDS, GUN, HELD, HELP, MIRAGE, POINT, POOL, REFILL, SWAP, THROW, aimDir, bladesOnly, isGun, owns, reachOf, scatter, spreadOf, sunlight, thrown,
  type ArmId, type GearId, type GunId, type KitView,
} from "../shared/sunboundarms.ts";
import { DISCS, DISC_R, GUNS, JAR, JUGS, TOLL, TOLL_CELLS, TOLL_LAMPS, castWorld, collide, discAt, ground, gunshipAt, height, jarsIn, walled, type Jar, goneFrom } from "../shared/sunboundworld.ts";
import { HEAT } from "../shared/sunboundfleet.ts";
import { READERS, breakFoe, fell, hurt, targetOf } from "./sunboundfight.ts";
import { fieldMarks, lookHere } from "./sunboundlight.ts";
import { flightMarks } from "./sunboundassault.ts";
import { sagaCuts } from "./sunboundsaga.ts";
import { rankShots } from "./sunboundranks.ts";
import { letGo, machineMarks } from "./sunboundspire.ts";
import { eased } from "./sunboundthumb.ts";
import { balance, tough, warded } from "./sunboundcrowd.ts";
import { BOSSES, SPECS, byPhone, event, eyeOf, foeAlive, gapTo, pressed, random, say, shielded, standing, together, type Foe, type Kit, type Sun } from "./sunboundstate.ts";

const saves = (g: Sun) => g.party.map((p) => p.save);
/** Sitting at one of the ship's guns. */
export const mounted = (g: Sun) => !!g.props.mount;
export const hasGun = (g: Sun, id: GunId) => id === "helion" ? mounted(g) : g.armed && !bladesOnly(g.mission) && owns(saves(g), GUN[id].from, id, g.props, g.mission);
export const hasGear = (g: Sun, id: GearId) => g.armed && !bladesOnly(g.mission) && owns(saves(g), GEAR[id].from, id, g.props, g.mission);
export const hasFlask = (g: Sun) => g.armed && g.mission !== "lessons" && owns(saves(g), "ashes", "water", g.props, g.mission);
/** Hands empty: the sword away and no gun out. Quiet, and quick to draw. */
export const bare = (g: Sun) => !g.drawn && g.kit.arm === "blade";
/** Somewhere a gun can be out at all: on foot or riding, and not while a question waits for the blade. */
const gunsOut = (g: Sun) => mounted(g) || (g.mode === "walk" || g.mode === "ride") && !g.choice;
/** Push a standing body out of walls, posts and jars. */
export function solid(g: Sun, p: { x: number; z: number }, y: number, r: number) {
  collide(p, y, r, goneFrom(g));
  jarred(g, p, y, r);
}
/** Only the jars: for whoever has already been walked round everything else. */
export function jarred(g: Sun, p: { x: number; z: number }, y: number, r: number) {
  for (const j of jarsIn(g.mission, g.props)) {
    const dx = p.x - j.x,
      dz = p.z - j.z,
      d = Math.hypot(dx, dz),
      m = JAR.r + r;
    if (d >= m || Math.abs(y - j.y) > 2) continue;
    p.x = j.x + (dx / (d || 1)) * m;
    p.z = j.z + (dz / (d || 1)) * m;
  }
}
const gearOf = (g: Sun): GearId | "" => (hasGear(g, g.kit.gear) ? g.kit.gear : (GEAR_IDS.find((i) => hasGear(g, i)) ?? ""));

/** Everything full, as at a checkpoint. */
export function refill(g: Sun) {
  const k = g.kit;
  k.mags = { glass: GUN.glass.mag, noon: GUN.noon.mag, helion: GUN.helion.mag };
  k.heat = 0;
  k.vent = false;
  k.stock = { sink: GEAR.sink.most, mirage: GEAR.mirage.most };
  k.more = { sink: 0, mirage: 0 };
  k.sips = FLASK.sips;
  k.load = k.charge = k.trickle = k.drink = k.swap = k.aim = k.bloom = 0;
  k.fired = k.trig = k.dry = -9;
  k.arm = "blade";
  k.want = null;
  level(k);
}
/** Forget where a phone was pointing: the next reading is the new middle. */
function level(k: Kit) {
  k.off = [0, 0];
  k.to = [0, 0];
  k.base = k.raw = null;
}
/** Take something else in hand. False: not yet, the arm is still in the middle of a cut. */
export function take(g: Sun, arm: ArmId): boolean {
  const k = g.kit;
  if (k.arm === arm) {
    // Asking for the sword while it is sheathed draws it.
    if (arm === "blade" && !g.drawn && g.armed && !g.swing) {
      g.drawn = true;
      event(g, "sheathe", null, 1);
    }
    return true;
  }
  if (isGun(arm) && !hasGun(g, arm)) {
    if (bladesOnly(g.mission) && g.mission === "master" && g.time > (g.props.shutAt ?? 0)) {
      g.props.shutAt = g.time + 12;
      say(g, "Only steel is welcome among the stones.");
    }
    event(g, "empty", null, 0.4, "none");
    return true;
  }
  if (isGun(arm) && !gunsOut(g)) return true;
  if (g.swing && g.swing.t < g.swing.dur * 0.6) return false;
  k.arm = arm;
  k.swap = SWAP;
  k.load = k.drink = 0;
  // Each gun keeps its own time: a slow shot from one doesn't hold up the other.
  k.trig = k.fired = -9;
  level(k);
  g.guard = false;
  g.focus = 0;
  if (arm === "blade") g.drawn = true;
  event(g, "swap", null, 1, arm);
  return true;
}
/** A real cut always answers: whatever is in the hand gives way to the sword. */
export function toBlade(g: Sun) {
  const k = g.kit;
  k.want = null;
  if (k.arm === "blade") return;
  k.arm = "blade";
  k.swap = k.load = k.aim = 0;
  k.trig = -9;
  level(k);
  g.drawn = true;
}
/**
 * Where a phone points, as an offset from the middle of the view. It is measured from how the
 * phone was held when the gun came out, so any comfortable grip works, and it never turns the view.
 */
function point(g: Sun, q: Q4, dt: number, lens: number) {
  const k = g.kit;
  k.base ??= [...q];
  const d = qrot(qmul(q, qinv(k.base)), [0, 0, -1]),
    raw: [number, number] = [Math.atan2(d[0], -d[2]), Math.asin(clamp(d[1], -1, 1))],
    was = k.raw ?? raw,
    // Through the lens everything is nearer, so the hand moves the aim less.
    fine = lerp(1, GUN.noon.zoom, lens);
  k.raw = raw;
  // Past the edge the middle follows, so turning back moves the aim at once.
  k.to = [clamp(k.to[0] + wrap(raw[0] - was[0]) * POINT.gain * fine, -POINT.x * fine, POINT.x * fine), clamp(k.to[1] + (raw[1] - was[1]) * POINT.gain * fine, -POINT.y * fine, POINT.y * fine)];
  const e = 1 - Math.exp(-dt / 0.028);
  k.off = [k.off[0] + (k.to[0] - k.off[0]) * e, k.off[1] + (k.to[1] - k.off[1]) * e];
}
/** The lens comes up on what the phone was pointing at: the Aim button turns the view, the phone never does. */
function bring(g: Sun, share: number) {
  const k = g.kit;
  g.yaw = wrap(g.yaw + k.off[0] * share);
  g.pitch = clamp(g.pitch + k.off[1] * share, -1.25, 1.2);
  k.off = [k.off[0] * (1 - share), k.off[1] * (1 - share)];
  k.to = [k.to[0] * (1 - share), k.to[1] * (1 - share)];
}
const onSand = (g: Sun) => g.mode === "ride" || g.y <= height(g.x, g.z) + 0.12;

/** One tick of what a player carries. Runs before their guard and movement are worked out. */
export function stepKit(g: Sun, dt: number, now: number) {
  const k = g.kit,
    phone = byPhone(g, now),
    src = phone ? g.phone : g.tv,
    free = gunsOut(g) && g.stun <= 0,
    braced = k.braced;
  k.braced = src.guard;
  k.swap = Math.max(0, k.swap - dt);
  k.bloom = Math.max(0, k.bloom - dt * 0.055);
  // ——— what is in the hand ———
  if (mounted(g)) {
    // Both hands are on it. There is nothing else to take up until the gun folds away.
    g.press.arm = g.press.gear = g.press.throw = g.press.drink = g.press.reload = g.press.sheathe = 0;
    k.want = null;
    k.mags.helion = GUN.helion.mag;
    if (k.arm !== "helion") Object.assign(k, { arm: "helion", swap: 0, load: 0, trig: -9, fired: -9 }), level(k);
  } else if (k.arm === "helion") toBlade(g);
  k.heat = Math.max(0, k.heat - HEAT.cool * dt * (g.time - k.fired > 0.2 ? 1 : 0.25));
  if (k.vent && k.heat < HEAT.clear) k.vent = false;
  if (pressed(g, "arm")) {
    const list = ARMS.filter((a) => a !== "helion" && (!isGun(a) || hasGun(g, a)));
    if (list.length > 1) k.want = list[(list.indexOf(k.want ?? k.arm) + 1) % list.length];
  }
  if (k.want && take(g, k.want)) k.want = null;
  if (isGun(k.arm) && (!gunsOut(g) || !hasGun(g, k.arm))) toBlade(g);
  // Guard pressed as a blow comes down means guard, whatever is in the hand.
  if (isGun(k.arm) && !mounted(g) && src.guard && !braced && threatened(g)) toBlade(g);
  // ——— everything that comes back by itself ———
  const glass = GUN.glass.mag,
    noon = GUN.noon.mag;
  if (k.arm !== "glass" && k.mags.glass < glass) {
    // In its holster it drinks what the wind brings.
    k.trickle += dt / 0.9;
    if (k.trickle >= 1) {
      k.trickle = 0;
      k.mags.glass++;
    }
  }
  if (k.mags.noon < noon) {
    // A jar of the stuff close by is as good as midday, and better.
    const jar = jarsIn(g.mission, g.props).some((j) => gapTo(g, j) < 3.2);
    // The Order's glass, taken back from the tower, drinks twice as fast.
    k.charge += ((dt * Math.max(sunlight(g.tod), jar ? 1.6 : 0)) / CHARGE) * (saves(g).some((s) => s.done.mirrors) ? 2 : 1);
    if (k.charge >= 1) {
      k.charge = 0;
      k.mags.noon++;
      if (k.arm === "noon") event(g, "load", null, k.mags.noon / noon, "noon");
    }
  } else k.charge = 0;
  for (const id of GEAR_IDS) {
    if (k.stock[id] >= GEAR[id].most) k.more[id] = 0;
    else if ((k.more[id] += dt / GEAR[id].every) >= 1) {
      k.more[id] = 0;
      k.stock[id]++;
    }
  }
  // ——— the flask ———
  if (pressed(g, "drink")) {
    if (hasFlask(g) && k.sips > 0 && g.hp < C.health - 1 && !k.drink && !g.swing && g.mode === "walk") {
      k.sips--;
      k.drink = FLASK.time;
      k.load = 0;
      event(g, "sip");
    } else event(g, "tired");
  }
  if (k.drink > 0) {
    const d = Math.min(dt, k.drink);
    k.drink -= d;
    g.hp = Math.min(C.health, g.hp + (FLASK.heal * d) / FLASK.time);
  }
  // ——— gear ———
  if (pressed(g, "gear")) {
    const list = GEAR_IDS.filter((i) => hasGear(g, i));
    if (list.length) k.gear = list[(list.indexOf(gearOf(g) as GearId) + 1) % list.length];
  }
  if (pressed(g, "throw")) toss(g);
  // ——— the gun ———
  const gun = isGun(k.arm) ? k.arm : null;
  const still = !!gun && free && k.swap <= 0 && !k.drink && !g.dodge;
  // For a thumb the trigger raises the gun as well, and it stays up between shots.
  const aiming = still && (src.guard || (eased(g, now) && gun !== "helion" && (src.hold || g.time - k.trig < 0.3 || g.time - k.fired < 0.9)) || (g.cinema && gun !== "helion" && (!!targetOf(g, GUN[gun!].range > 60 ? 60 : 30, 0.2) || !!lookHere(g))));
  const low = k.aim;
  k.aim = clamp(k.aim + (aiming ? dt * 7.5 : -dt * 7.5), 0, 1);
  if (!gun) {
    level(k);
    if (pressed(g, "reload")) g.press.recentre = Math.min(3, (g.press.recentre ?? 0) + 1);
    // A shot asked for while the gun waits for a cut to end is kept for it.
    if (!k.want) g.press.fire = 0;
    return;
  }
  if (phone && g.phone.q && k.swap <= 0) {
    if (gun === "noon" && k.aim > low) bring(g, (k.aim - low) / (1 - low));
    point(g, g.phone.q, dt, gun === "noon" ? k.aim : 0);
  } else if (!phone) level(k);
  if (pressed(g, "recentre")) {
    k.to = [0, 0];
    k.base = k.raw = null;
  }
  if (pressed(g, "reload") && gun === "glass" && k.mags.glass < glass && !k.load) k.load = 1e-4;
  // Asked for while the gun is still coming up: it fires the moment it is there.
  if (pressed(g, "fire")) k.trig = g.time + k.swap;
  const def = GUN[gun],
    asked = g.time - k.trig < 0.22,
    due = g.time - k.fired >= def.every * (asked ? 1 : HELD);
  if (still && due && (asked || src.hold)) {
    if (gun === "helion") {
      // Held down it runs hot, and stops by itself until it has breathed out.
      if (!k.vent) {
        shoot(g, gun, phone);
        k.heat += HEAT.shot;
        if (k.heat >= HEAT.vent) (k.vent = true), event(g, "load", null, 1, "vent");
      }
    } else if (k.mags[gun] > 0) shoot(g, gun, phone);
    else if (asked || g.time - k.dry > 0.6) {
      k.trig = -9;
      k.dry = g.time;
      event(g, "empty", null, 1, gun);
      if (gun === "glass" && !k.load) k.load = 1e-4;
      else if (gun === "noon" && !g.props.hintNoon) {
        g.props.hintNoon = 1;
        say(g, sunlight(g.tod) > 0.3 ? "Empty. The suns will fill it: give it a moment." : "Empty, and no sun to fill it. Three shots a night.");
      }
    }
  }
  if (gun === "glass" && !k.mags.glass && !k.load && g.time - k.fired > 0.32) k.load = 1e-4;
  if (k.load > 0 && gun === "glass" && k.swap <= 0) {
    if (k.load < 1e-3) event(g, "load", null, 0, "glass");
    k.load += dt / (onSand(g) ? REFILL.sand : REFILL.stone);
    if (k.load >= 1) {
      k.load = 0;
      k.mags.glass = glass;
      event(g, "load", null, 1, "glass");
    }
  }
}

/** A blade is on its way down, close enough to matter. */
const threatened = (g: Sun) => g.foes.some((f) => (f.s === "wind" || f.s === "strike") && !f.done && !f.mark && !f.atk?.shot && !f.atk?.raw && gapTo(g, f) < f.atk!.reach + (f.atk!.lunge ?? 0) + 0.8);
/** The body nearest the middle of the view with nothing in the way: what "lock on" means at range. */
export function sighted(g: Sun, cone = 0.9): Foe | null {
  const eye = eyeOf(g),
    dir = aimDir(g.yaw, g.pitch, g.kit.off);
  let best: Foe | null = null,
    score = cone;
  for (const f of g.foes) {
    if (!shootable(f)) continue;
    const v = sub([f.x, f.y + SPECS[f.k].h * 0.6, f.z], eye),
      d = len(v) || 1,
      a = dot(v, dir) / d - d * 0.0006;
    if (d > 85 || a <= score || walled(eye[0], eye[1], eye[2], f.x, f.y + SPECS[f.k].h * 0.6, f.z, goneFrom(g))) continue;
    score = a;
    best = f;
  }
  return best;
}

// ——— where everyone was: a shot is judged by what the shooter saw ———
/** Remember where each enemy is, forty times a second. */
export function remember(g: Sun) {
  for (const f of g.foes) {
    if (f.was.length && g.time - f.was[f.was.length - 4] < 0.024) continue;
    f.was.push(g.time, f.x, f.y, f.z);
    if (f.was.length > 72) f.was.splice(0, 4);
  }
}
function whereWas(f: Foe, t: number): V3 {
  const w = f.was;
  for (let i = w.length - 4; i >= 0; i -= 4) {
    if (w[i] > t) continue;
    const j = i + 4;
    if (j >= w.length) break;
    const k = clamp((t - w[i]) / (w[j] - w[i] || 1), 0, 1);
    return [w[i + 1] + (w[j + 1] - w[i + 1]) * k, w[i + 2] + (w[j + 2] - w[i + 2]) * k, w[i + 3] + (w[j + 3] - w[i + 3]) * k];
  }
  return [f.x, f.y, f.z];
}
/** What a shot can hit on a body: its trunk, and its head. */
export function bodyOf(f: Foe, at: V3 = [f.x, f.y, f.z]) {
  const s = SPECS[f.k],
    d = forward(f.h),
    k = s.h / 1.78;
  if (f.k === "stalker") {
    const mid = add(at, [0, 0.55, 0]);
    return { a: add(mid, mul(d, -0.75)), b: add(mid, mul(d, 0.6)), r: 0.34, head: add(mid, add(mul(d, 0.95), [0, 0.08, 0])), hr: 0.24 };
  }
  // Kneeling or broken, it is lower than it stands.
  const low = f.s === "broken" ? 0.3 * k : 0;
  return { a: add(at, [0, s.r * 0.9, 0]), b: add(at, [0, s.h * 0.78 - low, 0]), r: s.r * 0.86, head: add(at, add(mul(d, 0.05 * k), [0, s.h * 0.915 - low, 0])), hr: 0.15 * k };
}
const shootable = (f: Foe) => foeAlive(f) && f.s !== "under";
/** Bend a shot a little toward the body it nearly touches. */
function helped(g: Sun, from: V3, dir: V3, help: number, range: number, t: number): V3 {
  let best: V3 | null = null,
    least = help;
  for (const f of g.foes) {
    if (!shootable(f)) continue;
    const b = bodyOf(f, whereWas(f, t));
    const c = segmentGap(from, add(from, mul(dir, range)), b.a, b.b),
      p = add(b.a, mul(sub(b.b, b.a), c.t)),
      v = sub(p, from),
      d = len(v);
    if (d < 0.5 || d > range) continue;
    const n = mul(v, 1 / d),
      off = Math.acos(clamp(dot(n, dir), -1, 1)) - Math.asin(clamp(b.r / d, 0, 1));
    // Already on the body: nothing to help with, and the head stays the shooter's own work.
    if (off <= 0) return dir;
    if (off < least && !walled(from[0], from[1], from[2], p[0], p[1], p[2], goneFrom(g))) {
      least = off;
      best = n;
    }
  }
  for (const m of marksOf(g, g.time - t)) {
    const c = segmentGap(from, add(from, mul(dir, range)), m.at, m.to ?? m.at),
      p = add(m.at, mul(sub(m.to ?? m.at, m.at), c.t)),
      v = sub(p, from),
      d = len(v);
    if (d < 0.5 || d > range || dot(v, dir) <= 0) continue;
    const off = Math.acos(clamp(dot(mul(v, 1 / d), dir), -1, 1)) - Math.asin(clamp(m.r / d, 0, 1));
    if (off <= 0) return dir;
    if (off < least * 0.7) {
      least = off;
      best = mul(v, 1 / d);
    }
  }
  return best ?? dir;
}
/** Things a shot can break: where (a point, or a line to `to`), how thick, and what happens. False lets the shot fly on. */
export type Mark = { id: string; at: V3; to?: V3; r: number; hit: (gun: GunId) => boolean };
/** Set a prop once, and let the display and the phone know. */
const done = (g: Sun, id: string, at: V3, p = 1) => {
  g.props[id] = 1;
  event(g, "cut", at, p, id);
  return true;
};
/** What can be shot to pieces in each mission. `back` is how old the shooter's picture is. */
export const MARKS: Record<string, (g: Sun, back: number) => Mark[]> = {
  mirrors: (g) => fieldMarks(g),
  r_drop: (g, back) => flightMarks(g, back),
  r_crown: (g, back) => (g.stage === "climb" ? flightMarks(g, back) : []),
  r_shore: () => [],
  shadow: (g) => [
    ...TOLL_LAMPS.flatMap(([x, z], i) => {
      const at: V3 = [TOLL.x + x + 0.56, TOLL.y + 2.75, TOLL.z + z];
      return g.props["lamp" + i] ? [] : [{ id: "lamp" + i, at, r: 0.42, hit: () => done(g, "lamp" + i, at, 0.4) }];
    }),
    // A chain is a chain. This is the loud way.
    ...(g.stage === "cells" ? TOLL_CELLS.filter((c) => !g.props[c.id]).map((c) => ({ id: c.id, at: [c.x - 0.25, TOLL.y + 1.35, c.z] as V3, r: 0.6, hit: () => done(g, c.id, [c.x, TOLL.y + 1.35, c.z]) })) : []),
  ],
  banners(g) {
    const n = g.props.standard;
    if (!n || !g.goal || g.props["standard" + n]) return [];
    const y = ground(g.goal.x, g.goal.z, 1e4),
      at: V3 = [g.goal.x, y + 1, g.goal.z];
    return [{ id: "standard" + n, at, to: [at[0], y + 6.5, at[2]], r: 0.55, hit(gun) {
      // A noon goes through the pole. Glass has to chew.
      g.props["chewed" + n] = (g.props["chewed" + n] ?? 0) + (gun === "noon" ? 4 : 1);
      return g.props["chewed" + n] < 4 || done(g, "standard" + n, [at[0], y + 2, at[2]]);
    } }];
  },
  back(g, back) {
    const r = g.ride;
    if (!r || g.props.blind || r.s < GUNS.from - 60 || r.s > GUNS.to) return [];
    const s = r.s - r.sp * back,
      at = gunshipAt(s, r.off, g.time - back);
    return [{ id: "eye", at, r: 3.4, hit(gun) {
      if (gun !== "noon") return true;
      g.props.eye = (g.props.eye ?? 0) + 1;
      event(g, "impact", at, 1, "eye");
      // Struck while it gathers its shot, the shot is lost.
      if (r.boltAt && g.props.charging) {
        r.boltAt = 0;
        g.props.charging = 0;
        r.bolt = 0;
      }
      if (g.props.eye >= 3) {
        g.props.blind = g.time;
        say(g, "NAHL SEFANE: Blind! It is turning away. …Three noons. My grandmother needed five.");
      } else if (g.props.eye === 1) say(g, "NAHL SEFANE: Its eye! Again, before it blinks.");
      return true;
    } }];
  },
  horizon: (g) =>
    !g.props.noon ? [] : JUGS.flatMap((at, i) => (g.props["jug" + i] ? [] : [{ id: "jug" + i, at, r: 0.42, hit: () => done(g, "jug" + i, at, 0.6) }])),
  training: (g) =>
    DISCS.flatMap((_, i) => {
      const at = discAt(i);
      return g.props["disc" + i] ? [] : [{ id: "disc" + i, at, r: DISC_R, hit: () => {
        g.props["disc" + i] = g.time;
        event(g, "cut", at, 0.5, "disc" + i);
        return true;
      } }];
    }),
};
const jarMark = (g: Sun, j: Jar): Mark => ({ id: j.id, at: [j.x, j.y + 0.35, j.z], to: [j.x, j.y + 0.95, j.z], r: JAR.r, hit: () => {
  g.props[j.id] = 1;
  burst(g, j);
  return true;
} });
/** The later missions' chains, ropes and glass: whatever a blade cuts there, a shot can break. */
const others = (g: Sun): Mark[] =>
  sagaCuts(g).filter((c) => c.line === null && !g.props[c.id]).map((c) => {
    const at: V3 = [c.x, c.y + 1.3, c.z];
    return { id: c.id, at, r: 0.55, hit: () => (c.go?.(), done(g, c.id, at)) };
  });
export const marksOf = (g: Sun, back = 0) => [...(MARKS[g.mission]?.(g, back) ?? others(g)), ...jarsIn(g.mission, g.props).map((j) => jarMark(g, j)), ...machineMarks(g)];
/** A jar lets go of its light all at once. */
export function burst(g: Sun, j: { id: string; x: number; y: number; z: number }) {
  const at: V3 = [j.x, j.y + 0.7, j.z];
  g.props[j.id] = 1;
  event(g, "impact", at, 1, "jar");
  for (const f of g.foes) {
    if (!foeAlive(f) || f.k === "dummy" || f.k === "partner" || Math.abs(f.y - j.y) > 3) continue;
    const d = Math.max(0, Math.hypot(f.x - j.x, f.z - j.z) - SPECS[f.k].r);
    if (d > JAR.burst) continue;
    const k = 1 - (0.65 * d) / JAR.burst,
      boss = !!BOSSES[f.k];
    f.seen = true;
    f.notice = 1;
    f.hp -= (JAR.damage * k * (boss ? 0.4 : 1) * (1 - SPECS[f.k].armour)) / (together(g) ? tough(g, f.k) / warded(g, f) : 1);
    f.poise += 90 * k;
    if (f.s === "under") Object.assign(f, { s: "circle", a: 0 });
    if (f.hp <= 0) {
      if (f.phase <= (BOSSES[f.k]?.at.length ?? 0)) f.hp = 1;
      else {
        fell(g, f);
        continue;
      }
    }
    if (f.poise >= balance(g, f)) breakFoe(g, f);
    else if (!boss && f.k !== "guardian") Object.assign(f, { s: "stagger", a: 0, span: 0.8, atk: null });
  }
  for (const p of standing(g)) {
    const d = Math.hypot(p.x - j.x, p.z - j.z);
    if (d < JAR.burst && Math.abs(p.y - j.y) < 3 && p.mode === "walk" && !(p.dodge && p.dodge.t < p.dodge.safe)) hurt(p, JAR.harm * (1 - (0.6 * d) / JAR.burst), j);
  }
  heard(g, j.x, j.z, 55, false);
  // One lights the next.
  for (const o of jarsIn(g.mission, g.props)) if (Math.hypot(o.x - j.x, o.z - j.z) < 3.6) burst(g, o);
}
/** Pull the trigger once. */
function shoot(g: Sun, id: GunId, phone: boolean) {
  letGo(g, g);
  const k = g.kit,
    def = GUN[id],
    from = eyeOf(g),
    seen = g.time - k.back;
  k.mags[id]--;
  k.fired = g.time;
  k.trig = -9;
  k.load = 0;
  const speed = Math.hypot(g.vx, g.vz),
    spread = spreadOf(id, k.aim, speed, k.bloom) * (phone ? 0.6 : 1);
  k.bloom = Math.min(0.05, k.bloom + def.bloom);
  let dir = aimDir(g.yaw, g.pitch, k.off);
  dir = helped(g, from, dir, id === "helion" ? HELP.mount * (g.cinema || eased(g) ? 5 : phone ? 3 : 1) : eased(g) ? HELP.ease : g.cinema || g.lock ? HELP.lock : phone ? HELP.phone : HELP.mouse, def.range, seen);
  dir = scatter(dir, spread, random(g), random(g));
  const wall = id === "helion" ? { d: def.range, on: undefined } : castWorld(from, dir, def.range, goneFrom(g));
  const end = add(from, mul(dir, wall.d));
  // Everything on the way, nearest first.
  type Got = { d: number; f?: Foe; m?: Mark; one?: () => void; head: boolean; at: V3 };
  const got: Got[] = rankShots(g, from, dir, wall.d).map((r) => ({ d: r.d, head: r.head, at: r.at, one: r.hit }));
  for (const f of g.foes) {
    if (!shootable(f)) continue;
    const b = bodyOf(f, whereWas(f, seen)),
      h = segmentGap(from, end, b.head, b.head),
      c = segmentGap(from, end, b.a, b.b),
      head = h.gap <= b.hr;
    if (!head && c.gap > b.r) continue;
    const s = head ? h : c;
    got.push({ d: s.s * wall.d - (head ? b.hr : b.r) * 0.6, f, head, at: s.at });
  }
  for (const m of marksOf(g, k.back)) {
    const c = segmentGap(from, add(from, mul(dir, def.range)), m.at, m.to ?? m.at);
    // A mark may stand on the very wall that would stop the shot.
    if (c.gap <= m.r && c.s * def.range <= wall.d + m.r + 0.3) got.push({ d: c.s * def.range, m, head: false, at: c.at });
  }
  got.sort((a, b) => a.d - b.d);
  let left = def.pierce,
    stop: V3 = end,
    hit = false;
  for (const q of got) {
    if (left <= 0) break;
    if (q.m) {
      if (!q.m.hit(id)) continue;
      hit = true;
      stop = q.at;
      left--;
      event(g, "struck", q.at, 0.6, "mark");
      continue;
    }
    if (q.one) {
      hit = true;
      stop = q.at;
      left--;
      q.one();
      event(g, "struck", q.at, 1, q.head ? "head" : "body");
      continue;
    }
    hit = true;
    stop = q.at;
    const through = shootFoe(g, q.f!, id, Math.max(0, q.d), q.head, q.at);
    left = through ? left - 1 : 0;
  }
  if (left > 0) stop = end;
  event(g, "fire", stop, hit ? 1 : 0.5, left > 0 && wall.on ? id + ":" + wall.on : id);
  heard(g, g.x, g.z, def.loud, id === "noon");
}
/** A shot carries: whoever hears it comes to look, and whoever is close knows at once. */
function heard(g: Sun, x: number, z: number, far: number, bright: boolean) {
  for (const f of g.foes) {
    if (!foeAlive(f) || f.seen || f.k === "dummy" || f.k === "partner") continue;
    const d = Math.hypot(f.x - x, f.z - z);
    if (d < far) {
      f.look = { x, z };
      f.notice = Math.max(f.notice, d < far * 0.45 ? 1 : 0.85);
    } else if (bright && g.hush && d < 60) {
      // At night a line of noon is seen by anyone looking.
      const dir = forward(f.h);
      if ((dir[0] * (g.x - f.x) + dir[2] * (g.z - f.z)) / (d || 1) > 0.3) {
        f.notice = Math.min(0.9, f.notice + 0.45);
        f.look = { x: g.x, z: g.z };
      }
    }
    if (f.look && f.notice > 0.45 && (f.s === "patrol" || f.s === "idle")) Object.assign(f, { s: "alert", a: 0, span: 9 });
  }
}
/** What a shot does to a body. True when it goes on through. */
export function shootFoe(g: Sun, f: Foe, id: GunId, dist: number, head: boolean, at: V3): boolean {
  const spec = SPECS[f.k],
    def = GUN[id],
    noon = id === "noon",
    boss = !!BOSSES[f.k],
    open = f.s === "broken" || f.s === "stagger" || f.s === "recover",
    front = (forward(f.h)[0] * (g.x - f.x) + forward(f.h)[2] * (g.z - f.z)) / (gapTo(g, f) || 1),
    unaware = !f.seen && !boss && f.k !== "dummy" && f.k !== "partner";
  if (f.k === "partner") {
    event(g, "struck", at, 0.3, "turned");
    return false;
  }
  f.seen = true;
  f.notice = 1;
  f.mark = 0;
  if (together(g) && f.prey !== g.seat && f.s !== "wind" && f.s !== "strike" && random(g) < 0.35) {
    f.prey = g.seat;
    f.preyAt = g.time;
  }
  const hint = (key: string, s: string) => {
    if (g.props[key]) return;
    g.props[key] = 1;
    say(g, s);
  };
  // A mirror sends a stored noon back where it came from, and cracks under glass.
  if (f.k === "mirror" && f.phase === 1 && !open && front > 0.2) {
    if (noon) {
      event(g, "struck", at, 0.8, "mirror");
      event(g, "shot", at, 1);
      if (!g.dodge || g.dodge.t > g.dodge.safe) hurt(g, 14, f);
      hint("hintMirror", "The mirror throws it back. Shatter it with glass first.");
      return false;
    }
    f.chips++;
    event(g, "struck", at, f.chips > 2 ? 1 : 0.5, f.chips > 2 ? "shatter" : "crack");
    if (f.chips > 2) {
      f.phase = 2;
      breakFoe(g, f, 1.2);
    }
    return false;
  }
  // A tower shield is thicker than glass. A stored noon throws it wide.
  if (f.k !== "mirror" && shielded(f) && !open && f.s !== "strike" && front > 0.25 && !unaware) {
    event(g, "struck", at, noon ? 1 : 0.4, "shield");
    if (noon && !boss) breakFoe(g, f, 1.7);
    else {
      f.poise += noon ? 46 : 4;
      if (f.poise >= balance(g, f)) breakFoe(g, f);
      else if (!noon) hint("hintGlass", "Glass breaks on the shield. Go round it, or open it with a stored noon.");
    }
    return false;
  }
  // Someone who has trained for it cuts the shot out of the air, until their guard is worn down.
  if (READERS.has(f.k) && !open && f.s !== "strike" && !unaware && (boss || !noon)) {
    event(g, "struck", at, noon ? 0.8 : 0.4, "turned");
    f.poise += def.poise * (boss ? 0.3 : 0.85);
    if (f.poise >= balance(g, f)) breakFoe(g, f);
    else hint("hintTurned", "Its blade turns the shots aside. Parry it, break its guard, then shoot.");
    return false;
  }
  // Vector armour takes every shot for a stab.
  let hard = false;
  if ((f.k === "sentinel" || (f.k === "executioner" && f.phase === 2) || (f.k === "marshal" && f.phase === 3)) && !open) {
    hard = f.v === 9 && g.time - f.vAt < 5;
    f.v = 9;
    f.vAt = g.time;
    if (hard) hint("hintVector", "Its armour hardened there. Cut it along a different line.");
  }
  const weak = (f.k === "stalker" && f.s === "strike") || (f.k === "guardian" && open);
  const dealt = def.damage * reachOf(id, dist) * (head ? def.head : 1) * (unaware ? 2.2 : 1) * (open ? 1.3 : 1) * (weak ? 1.6 : 1) * (hard ? 0.12 : 1) * (boss ? 0.6 : 1) * (1 - spec.armour * (noon ? 0.5 : 1));
  event(g, "struck", at, clamp(dealt / 60, 0.12, 1), hard ? "hard" : head ? "head" : id);
  if (f.k === "dummy") {
    Object.assign(f, { s: "stagger", a: 0, span: 0.5, poise: 0 });
    return noon;
  }
  f.hp -= dealt / (together(g) ? tough(g, f.k) / warded(g, f) : 1);
  f.poise += def.poise * (head ? 1.5 : 1) * (hard ? 0.3 : 1);
  if (f.hp <= 0) {
    if (f.phase <= (BOSSES[f.k]?.at.length ?? 0)) {
      f.hp = 1;
      return false;
    }
    if (unaware) g.props.silent = (g.props.silent ?? 0) + 1;
    fell(g, f);
    return noon;
  }
  const flesh = !boss && f.k !== "guardian" && f.k !== "sentinel";
  if (f.poise >= balance(g, f)) breakFoe(g, f);
  else if (flesh && f.s !== "strike" && (head || noon || (f.k === "marksman" && f.s === "wind") || f.k === "stalker")) Object.assign(f, { s: "stagger", a: 0, span: noon ? 0.6 : 0.36, atk: null });
  return noon;
}

// ——— thrown things, soft ground and doubles ———
function toss(g: Sun) {
  const k = g.kit,
    id = gearOf(g);
  if (!id || g.mode !== "walk" || g.stun > 0 || k.drink) return;
  if (!k.stock[id]) return event(g, "empty", null, 0.4, id);
  k.stock[id]--;
  k.load = 0;
  g.stones.push({ id: ++g.foeId, k: id, eye: eyeOf(g), yaw: g.yaw + k.off[0], pitch: g.pitch + k.off[1], t: 0, p: eyeOf(g), h: g.yaw, seat: g.seat });
  event(g, "throw", null, 1, id);
}
/** Stones in flight, pools closing, doubles fading. Once a tick for the whole world. */
export function stepGear(w: Sun, dt: number) {
  remember(w);
  if (w.stones.length) {
    const left: Sun["stones"] = [];
    for (const s of w.stones) {
      const from = s.p;
      s.t += dt;
      s.p = thrown(s.eye, s.yaw, s.pitch, s.t);
      const [x, y, z] = s.p,
        floor = ground(x, z, y + 0.5),
        near = w.foes.find((f) => shootable(f) && Math.hypot(f.x - x, f.z - z) < SPECS[f.k].r + 0.25 && y > f.y && y < f.y + SPECS[f.k].h);
      const wall = walled(from[0], from[1], from[2], x, y, z, goneFrom(w));
      if (y > floor && !near && !wall && s.t < THROW.fuse) {
        left.push(s);
        continue;
      }
      const at: V3 = wall ? [from[0], ground(from[0], from[2], from[1]), from[2]] : [x, ground(x, z, Math.max(y, floor) + 0.5), z];
      land(w, s.k, at, s.h, s.seat);
    }
    w.stones = left;
  }
  if (w.pools.length) {
    for (const p of w.pools) p.t += dt;
    w.pools = w.pools.filter((p) => p.t < POOL.life);
  }
  if (w.mirages.length) {
    for (const m of w.mirages) {
      m.t += dt;
      if (m.hits <= 0 && m.t < MIRAGE.life) m.t = MIRAGE.life;
      if (m.t >= MIRAGE.life) event(w, "mirage", [m.x, m.y + 1, m.z], 0.5, "out");
    }
    w.mirages = w.mirages.filter((m) => m.t < MIRAGE.life);
  }
}
function land(w: Sun, k: GearId, at: V3, h: number, seat: number) {
  const g = w.party.find((p) => p.seat === seat) ?? w;
  if (k === "mirage") {
    w.mirages = w.mirages.filter((m) => m.seat !== seat);
    w.mirages.push({ id: ++w.foeId, x: at[0], y: at[1], z: at[2], h, t: 0, hits: MIRAGE.hits, seat });
    event(w, "mirage", [at[0], at[1] + 1, at[2]], 1, "in");
    return;
  }
  if (at[1] <= height(at[0], at[2]) + 0.2) {
    w.pools.push({ id: ++w.foeId, x: at[0], y: at[1], z: at[2], t: 0 });
    if (w.pools.length > 6) w.pools.shift();
    event(w, "pool", at, 1, "sand");
    return;
  }
  // Nothing to sink into: the shock goes into whoever stands there.
  event(w, "pool", at, 1, "stone");
  for (const f of w.foes) {
    if (!foeAlive(f) || f.k === "dummy" || f.k === "partner" || Math.hypot(f.x - at[0], f.z - at[2]) > POOL.shock + SPECS[f.k].r || Math.abs(f.y - at[1]) > 2) continue;
    f.seen = true;
    f.notice = 1;
    f.poise += SPECS[f.k].poise * (BOSSES[f.k] ? 0.2 : 0.55);
    if (f.poise >= balance(g, f)) breakFoe(g, f);
    else if (!BOSSES[f.k] && f.k !== "guardian") Object.assign(f, { s: "stagger", a: 0, span: 0.8, atk: null });
  }
}
/** How soft the ground is here: 0 firm, 1 the middle of a pool. */
export function mire(w: Sun, x: number, z: number) {
  let k = 0;
  for (const p of w.pools) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < POOL.r) k = Math.max(k, clamp((POOL.r - d) / 0.7, 0, 1) * clamp((POOL.life - p.t) / 0.8, 0, 1) * clamp(p.t / 0.25, 0, 1));
  }
  return k;
}
/** The double an enemy has fallen for, if any. A master is only fooled for a moment. */
export function lureOf(w: Sun, f: Foe) {
  if (!w.mirages.length || f.k === "dummy" || f.k === "partner") return undefined;
  const boss = !!BOSSES[f.k];
  let best: Sun["mirages"][number] | undefined,
    least = MIRAGE.call;
  for (const m of w.mirages) {
    const d = Math.hypot(m.x - f.x, m.z - f.z);
    if (m.hits <= 0 || (boss && m.t > 1.5) || d > least || Math.abs(m.y - f.y) > 6) continue;
    least = d;
    best = m;
  }
  return best;
}
/** A blow goes through heat. The third one scatters it. */
export function hitLure(w: Sun, m: Sun["mirages"][number]) {
  m.hits--;
  event(w, "mirage", [m.x, m.y + 1.2, m.z], 0.3, "hit");
}

const r2 = (v: number) => Math.round(v * 100) / 100,
  r4 = (v: number) => Math.round(v * 1e4) / 1e4;
export function kitView(g: Sun): KitView {
  const k = g.kit,
    gear = gearOf(g),
    gun = isGun(k.arm) ? k.arm : null;
  return {
    arm: k.arm, want: k.want ?? "", has: (["glass", "noon"] as const).filter((i) => hasGun(g, i)), gears: GEAR_IDS.filter((i) => hasGear(g, i)),
    n: gun ? k.mags[gun] : 0, next: gun === "noon" ? r2(k.charge) : 0, load: r2(gun === "helion" ? Math.min(1, k.heat) : k.load), ...(k.vent ? { vent: true } : {}), swap: r2(k.swap / SWAP), aim: r2(k.aim),
    sp: gun ? r4(spreadOf(gun, k.aim, Math.hypot(g.vx, g.vz), k.bloom)) : 0, off: [r4(k.off[0]), r4(k.off[1])],
    gear, left: gear ? k.stock[gear] : 0, more: gear ? r2(k.more[gear]) : 0, sips: hasFlask(g) ? k.sips : 0, drink: k.drink > 0 ? r2(1 - k.drink / FLASK.time) || 0.01 : 0, shut: bladesOnly(g.mission),
    arc: g.phone.lob && g.phone.ready && !!gear && k.stock[gear] > 0 && g.mode === "walk",
  };
}

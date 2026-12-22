/**
 * SUNBOUND: enemies. They patrol, see and hear, investigate, close in, circle for an opening and
 * attack one or two at a time through a shared token. Every blow has a wind-up you can read.
 */
import { TUNING as C, clamp, crosses, forward, lineGap, wrap, yawTo } from "../shared/sunbound.ts";
import { TEMPLE, collide, ground, height } from "../shared/sunboundworld.ts";
import { strikePlayer } from "./sunboundfight.ts";
import { SPECS, event, foeAlive, gapTo, midOf, random, say, type Attack, type Foe, type Sun } from "./sunboundstate.ts";

const state = (f: Foe, s: Foe["s"], span = 0) => {
  f.s = s;
  f.a = 0;
  f.span = span;
};
const turn = (f: Foe, to: number, rate: number, dt: number) => {
  const e = wrap(to - f.h);
  f.h = wrap(f.h + clamp(e, -rate * dt, rate * dt));
};
/** Ground between a foe and the player hides them from each other. */
export function sees(g: Sun, f: Foe) {
  const s = SPECS[f.k],
    d = gapTo(g, f);
  if (d > s.sight) return false;
  const dir = forward(f.h),
    cos = (dir[0] * (g.x - f.x) + dir[2] * (g.z - f.z)) / (d || 1);
  if (cos < (d < 6 ? -0.2 : 0.35)) return false;
  const a = f.y + s.h * 0.9,
    b = g.y + C.eye;
  for (let i = 1; i < 6; i++) {
    const k = i / 6;
    if (height(f.x + (g.x - f.x) * k, f.z + (g.z - f.z) * k) > a + (b - a) * k + 0.1) return false;
  }
  return true;
}
/** Noise the player makes: how far it carries (m). */
const loudness = (g: Sun) => {
  const v = Math.hypot(g.vx, g.vz);
  return g.swing && g.stop > 0 ? 24 : v > 4.6 ? 13 : v > 1.2 ? 6 : 1.5;
};
function go(g: Sun, f: Foe, x: number, z: number, speed: number, dt: number, face = true) {
  const d = Math.hypot(x - f.x, z - f.z);
  if (d < 0.05) return d;
  const k = Math.min(1, (speed * dt) / d);
  const p = { x: f.x + (x - f.x) * k, z: f.z + (z - f.z) * k };
  // Keep apart from the others.
  for (const o of g.foes) {
    if (o === f || !foeAlive(o)) continue;
    const dx = p.x - o.x,
      dz = p.z - o.z,
      n = Math.hypot(dx, dz),
      m = SPECS[f.k].r + SPECS[o.k].r + 0.45;
    if (n < m && n > 0.001) {
      p.x += (dx / n) * (m - n) * 0.3;
      p.z += (dz / n) * (m - n) * 0.3;
    }
  }
  collide(p, f.y, SPECS[f.k].r, (id) => !!g.props[id]);
  if (f.k === "executioner") {
    // The duel stays on the temple floor.
    const dx = p.x - TEMPLE.x,
      dz = p.z - TEMPLE.z;
    p.x = TEMPLE.x + clamp(dx, -TEMPLE.arena, TEMPLE.arena);
    p.z = TEMPLE.z + clamp(dz, -TEMPLE.arena, TEMPLE.arena);
  }
  f.x = p.x;
  f.z = p.z;
  if (face) turn(f, yawTo(f.x, f.z, x, z), 6, dt);
  return d;
}
const attacking = (f: Foe) => f.s === "wind" || f.s === "strike" || f.s === "leap";
function choose(g: Sun, f: Foe): Attack {
  const list = SPECS[f.k].attacks,
    d = gapTo(g, f);
  if (f.k === "stalker") return d > 2.6 ? list[0] : list[1];
  if (f.k === "executioner") {
    const pool = f.phase === 2 ? [0, 1, 1, 3, 4] : [0, 1, 1, 3];
    return list[pool[Math.floor(random(g) * pool.length)]];
  }
  // Second hits of a chain are only chained into, never opened with.
  const pool = list.filter((a) => !list.some((b) => b.then === a.name));
  return pool[Math.floor(random(g) * pool.length)];
}
function wind(g: Sun, f: Foe, a: Attack) {
  f.atk = a;
  f.done = false;
  f.g = null;
  f.feinted = !!a.feint && random(g) < 0.35;
  state(f, "wind", a.wind * (f.k === "executioner" && f.phase === 2 ? 0.86 : 1));
  g.tokenAt = g.time;
  event(g, "whoosh", midOf(f), a.raw ? 1 : 0.5, a.raw ? "raw" : a.heavy ? "heavy" : "");
}
function pickGuard(g: Sun, f: Foe) {
  const own = f.k === "duelist" || f.k === "executioner";
  // Better fighters cover the line you keep using.
  const [a, b] = f.lines.slice(-2);
  if (own && a !== undefined && b !== undefined && lineGap(a, b) < 0.5) f.g = wrap(b + Math.PI / 2);
  else f.g = [0, Math.PI / 2, own ? Math.PI / 4 : 0, own ? -Math.PI / 4 : Math.PI / 2][Math.floor(random(g) * 4)];
  f.guardAt = g.time + 1.8 + random(g) * 1.8;
}
/** One foe raises the alarm for those near it. */
function alarm(g: Sun, f: Foe) {
  for (const o of g.foes)
    if (o !== f && foeAlive(o) && !o.seen && o.k !== "dummy" && o.k !== "partner" && o.k !== "stalker" && Math.hypot(o.x - f.x, o.z - f.z) < 28) {
      o.look = { x: g.x, z: g.z };
      o.notice = Math.max(o.notice, 0.75);
      if (o.s === "patrol" || o.s === "idle") state(o, "alert", 6);
    }
}
export function stepFoes(g: Sun, dt: number) {
  const alive = g.foes.filter(foeAlive),
    busy = alive.filter((f) => f.seen).length;
  const tokens = busy >= 4 ? 2 : 1;
  for (const f of g.foes) {
    const spec = SPECS[f.k];
    f.a += dt;
    if (f.s !== "dead" && f.k !== "dummy") f.poise = Math.max(0, f.poise - spec.poise * 0.06 * dt);
    // Feet on the ground (or falling to it).
    if (f.s !== "leap" && !(f.s === "strike" && f.atk?.name === "leap")) f.y += (ground(f.x, f.z, f.y + 0.6) - f.y) * Math.min(1, dt * 14);
    if (f.s === "dead") continue;
    if (f.k === "dummy") {
      if (f.s === "stagger" && f.a > f.span) state(f, "idle");
      if (g.time > f.guardAt) {
        f.guardAt = g.time + 3.2;
        // Posts that never guard have tag "open"; the others turn their bar.
        f.g = f.tag === "open" ? null : f.g === null ? 0 : f.g === 0 ? Math.PI / 2 : f.g === Math.PI / 2 ? Math.PI / 4 : null;
      }
      continue;
    }
    const d = gapTo(g, f),
      toMe = yawTo(f.x, f.z, g.x, g.z);
    const alert = g.phase === "play" && g.mode === "walk";
    // ——— timed states ———
    if (f.s === "stagger" || f.s === "broken" || f.s === "recover") {
      if (f.a >= f.span) {
        const chain = f.s === "recover" && f.atk?.then && d < 4.2 && random(g) < (f.k === "executioner" ? 0.65 : 0.6) ? spec.attacks.find((a) => a.name === f.atk!.then) : undefined;
        if (chain) wind(g, f, chain);
        else {
          f.atk = null;
          state(f, "circle");
          f.next = g.time + spec.tempo[0] + random(g) * (spec.tempo[1] - spec.tempo[0]);
          if (spec.guards) pickGuard(g, f);
          // Hurt soldiers step back and let another come forward.
          if (f.k === "infantry" && f.hp < spec.hp * 0.45 && busy > 1 && random(g) < 0.6) state(f, "retreat", 2.2);
        }
      }
      continue;
    }
    if (f.s === "wind") {
      const a = f.atk!;
      turn(f, toMe, f.a < f.span * 0.7 ? 4.5 : 1.2, dt);
      if (d > a.reach - 0.3 + (a.lunge ?? 0) * 0.4 && f.k !== "stalker") go(g, f, g.x, g.z, spec.run * 0.6, dt, false);
      if (f.feinted && f.a > f.span * 0.8) {
        f.feinted = false;
        const real = spec.attacks[0];
        f.atk = real;
        state(f, "wind", real.wind * 0.8);
        continue;
      }
      if (f.a >= f.span) {
        state(f, "strike", a.strike);
        f.fromX = f.x;
        f.fromZ = f.z;
        f.vy = a.name === "leap" ? 3.4 : 0;
      }
      continue;
    }
    if (f.s === "strike") {
      const a = f.atk!;
      const dir = forward(f.h);
      const near = d < 1.5;
      if (!near) {
        const p = { x: f.x + dir[0] * ((a.lunge ?? 0) / a.strike) * dt, z: f.z + dir[2] * ((a.lunge ?? 0) / a.strike) * dt };
        collide(p, f.y, spec.r, (id) => !!g.props[id]);
        f.x = p.x;
        f.z = p.z;
      }
      if (a.name === "leap") {
        f.vy -= 19 * dt;
        f.y = Math.max(ground(f.x, f.z, f.y + 0.5), f.y + f.vy * dt);
      }
      if (!f.done && f.a >= a.strike * 0.5) {
        f.done = true;
        const cos = Math.cos(wrap(toMe - f.h));
        if (d <= a.reach && cos > (a.line === 0 ? 0.2 : 0.55) && Math.abs(f.y - g.y) < 2.4 && alert) {
          if (strikePlayer(g, f, a) === "parry") continue;
        }
        if (a.heavy) event(g, "impact", [f.x + dir[0] * 1.8, f.y + 0.1, f.z + dir[2] * 1.8], a.raw ? 1 : 0.6);
      }
      if (f.s === "strike" && f.a >= f.span) state(f, "recover", a.rest);
      continue;
    }
    // ——— noticing ———
    if (!f.seen && alert && f.k !== "partner") {
      const look = sees(g, f),
        hear = d < loudness(g);
      f.notice = clamp(f.notice + (look ? (1.5 - d / spec.sight) * 1.7 : hear ? 0.9 : -0.25) * dt, 0, 1);
      if ((look || hear) && f.notice > 0.3) f.look = { x: g.x, z: g.z };
      if (f.notice >= 1) {
        f.seen = true;
        state(f, "chase");
        f.next = g.time + 0.8 + random(g);
        alarm(g, f);
        event(g, "roar", midOf(f), f.k === "stalker" ? 0.8 : 0.4, f.k);
      } else if (f.notice > 0.45 && f.s === "patrol") state(f, "alert", 6);
    }
    if (!f.seen) {
      if (f.s === "alert" && f.look) {
        const n = go(g, f, f.look.x, f.look.z, spec.walk * 1.25, dt);
        if (n < 1.5 || f.a > 9) {
          f.look = null;
          f.notice = 0.2;
          state(f, "patrol");
        }
      } else if (f.route.length) {
        const [x, z] = f.route[f.leg % f.route.length];
        if (go(g, f, x, z, f.k === "partner" ? 0 : spec.walk, dt) < 1) f.leg++;
      } else if (f.k === "partner") {
        turn(f, toMe, 3, dt);
        if (alert && d < 6) {
          f.seen = true;
          state(f, "circle");
          f.next = g.time + 1.5;
        }
      }
      continue;
    }
    if (!alert) {
      state(f, "circle");
      continue;
    }
    // ——— fighting ———
    if (f.k === "partner" && d > 9) {
      f.seen = false;
      state(f, "patrol");
      f.look = null;
      continue;
    }
    if (f.s === "retreat") {
      turn(f, toMe, 5, dt);
      const dir = forward(toMe);
      go(g, f, f.x - dir[0], f.z - dir[2], spec.walk * 1.4, dt, false);
      if (f.a > f.span) state(f, "circle");
      continue;
    }
    if (f.k === "stalker") {
      stalk(g, f, d, toMe, dt, tokens);
      continue;
    }
    if (spec.guards && g.time > f.guardAt) pickGuard(g, f);
    // A duelist beaten to the punch slips the line it is being cut on.
    if (f.k === "duelist" && g.swing && g.swing.t < 0.05 && f.g !== null && g.swing.k === "slash" && !crosses(f.g, Math.atan2(g.swing.dy, g.swing.dx)) && random(g) < 0.22) f.g = wrap(f.g + Math.PI / 2);
    const ring = spec.ring;
    if (d > ring + 2.2) {
      if (f.s !== "chase") state(f, "chase");
      go(g, f, g.x, g.z, spec.run, dt);
      continue;
    }
    if (f.s !== "circle") state(f, "circle");
    turn(f, toMe, 5, dt);
    // Circle: those without the token drift round to the flanks.
    const lead = g.foes.filter((o) => foeAlive(o) && o.seen).sort((a, b) => a.id - b.id)[0] === f;
    const back = wrap(yawTo(g.x, g.z, f.x, f.z));
    const swing = (lead ? 0.12 : 0.34) * f.side;
    const r = ring + (g.time < f.next ? 0.35 : -0.5);
    const a = back + swing;
    go(g, f, g.x + Math.sin(a) * r, g.z - Math.cos(a) * r, spec.walk * (d > ring + 0.6 ? 1.7 : 1), dt, false);
    if (random(g) < dt * 0.14) f.side = -f.side;
    if (g.time > f.next && alive.filter(attacking).length < tokens && g.time - g.tokenAt > (busy > 1 ? 0.65 : 0.2)) wind(g, f, choose(g, f));
  }
  // The dead lie a while, then the sand takes them.
  g.foes = g.foes.filter((f) => f.s !== "dead" || f.a < 14 || f.k === "executioner");
}
/** Dune Stalkers: circle wide, dive under the sand, come up close and leap. */
function stalk(g: Sun, f: Foe, d: number, toMe: number, dt: number, tokens: number) {
  const spec = SPECS.stalker;
  const onStone = ground(g.x, g.z, g.y) > height(g.x, g.z) + 0.3;
  if (f.s === "under") {
    const a = yawTo(g.x, g.z, f.x, f.z) + f.side * 0.9 * dt;
    const r = Math.max(4.2, d - 6 * dt);
    f.x = g.x + Math.sin(a) * r;
    f.z = g.z - Math.cos(a) * r;
    turn(f, toMe, 8, dt);
    if (f.a > f.span) {
      state(f, "circle");
      event(g, "breach", [f.x, f.y, f.z], 0.35, "stalker");
      f.next = g.time + 0.25;
    }
    return;
  }
  if (d > 11) {
    if (f.s !== "chase") state(f, "chase");
    go(g, f, g.x, g.z, spec.run, dt);
    return;
  }
  if (f.s !== "circle") state(f, "circle");
  const a = yawTo(g.x, g.z, f.x, f.z) + f.side * 0.5;
  go(g, f, g.x + Math.sin(a) * spec.ring, g.z - Math.cos(a) * spec.ring, spec.run * 0.62, dt, false);
  turn(f, wrap(toMe - f.side * 0.5), 8, dt);
  if (g.time <= f.next) return;
  if (!onStone && f.a > 1.6 && random(g) < 0.012) {
    state(f, "under", 1.6 + random(g) * 1.2);
    event(g, "breach", [f.x, f.y, f.z], 0.25, "stalker");
    return;
  }
  if (d < 6.8 && g.foes.filter((o) => foeAlive(o) && attacking(o)).length < tokens && g.time - g.tokenAt > 0.5) {
    f.h = toMe;
    wind(g, f, choose(g, f));
  }
}
/** The Executioner's second wind: he drops the act, and his armour wakes. */
export function bossPhase(g: Sun, f: Foe) {
  if (f.phase !== 1 || f.hp > SPECS.executioner.hp * 0.5) return;
  f.phase = 2;
  f.hp = SPECS.executioner.hp * 0.5;
  f.poise = 0;
  f.v = null;
  state(f, "stagger", 2.2);
  f.atk = null;
  g.slow = 0;
  event(g, "roar", midOf(f), 1, "executioner");
  say(g, "HARROW VEIL: Then I will write it again. Slower.");
  g.props.phase2 = 1;
}

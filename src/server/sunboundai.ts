/**
 * SUNBOUND: enemies. They patrol, see and hear, investigate, close in, circle for an opening and
 * attack one or two at a time through a shared token. Every blow has a wind-up you can read.
 */
import { TUNING as C, clamp, crosses, forward, lineGap, tellOf, wrap, yawTo } from "../shared/sunbound.ts";
import { LAMP_REACH, TEMPLE, TOLL, TOLL_LAMPS, ground, height, pathTo, roundTo, standOf, walkOn, walled, wayTo, goneFrom, stand, skirt } from "../shared/sunboundworld.ts";
import { POOL } from "../shared/sunboundarms.ts";
import { alsoStruck, crowdBlow, crowdPhase, grown, haste, quarry, scaled, scatter, special, stepBlasts, stepBoss } from "./sunboundcrowd.ts";
import { nearMiss, spread } from "./sunbounddodge.ts";
import { breakFoe, fell, strikePlayer } from "./sunboundfight.ts";
import { bare, hitLure, jarred, lureOf, mire, solid, stepGear } from "./sunboundguns.ts";
import { BOSSES, SPECS, event, foeAlive, gapTo, levelOf, midOf, random, say, shielded, skilled, standing, together, YIELDS, type Attack, type Foe, type Sun } from "./sunboundstate.ts";

const state = (f: Foe, s: Foe["s"], span = 0) => {
  f.s = s;
  f.a = 0;
  f.span = span;
};
const turn = (f: Foe, to: number, rate: number, dt: number) => {
  const e = wrap(to - f.h);
  f.h = wrap(f.h + clamp(e, -rate * dt, rate * dt));
};
/** Where to walk next to reach a place: through doorways, and round the ends of mirrors. */
const toward = (g: Sun, f: Foe, x: number, y: number, z: number): [number, number] =>
  g.mission === "shadow" ? wayTo(f.x, f.y, f.z, x, y, z) : g.mission === "mirrors" ? roundTo(f.x, f.y, f.z, x, z, goneFrom(g)) : standOf(g.mission) ? pathTo(g.mission, f.x, f.y, f.z, x, z, goneFrom(g)) : skirt(f.x, f.y, f.z, x, z, SPECS[f.k].r + 0.05, goneFrom(g), f.id % 2 ? 1 : -1);
/** Places with enough walls that nobody should walk in a straight line. */
const mazy = (g: Sun) => g.mission === "mirrors" || !!standOf(g.mission);
/** On a deck or a shard with nothing under the next step. */
const brink = (g: Sun, f: Foe, x: number, z: number) => !!standOf(g.mission)?.up && ground(x, z, f.y) < f.y - 1.2;
/** In the light of a lamp nobody has cut down yet. */
export const lit = (g: Sun) => {
  const p = standOf(g.mission);
  if (p) return p.lamps.some(([x, z], i) => !g.props["lamp" + i] && Math.hypot(g.x - p.x - x, g.z - p.z - z) < LAMP_REACH);
  return TOLL_LAMPS.some(([x, z], i) => !g.props["lamp" + i] && Math.hypot(g.x - TOLL.x - x, g.z - TOLL.z - z) < LAMP_REACH);
};
/** How far away the player can be made out, as a share of the usual distance. */
export function showing(g: Sun) {
  let k = 1;
  if (g.hush && !lit(g)) k *= bare(g) ? 0.38 : 0.6;
  if (skilled(g, "unseen")) k *= 0.5;
  return k;
}
/** Ground and walls between a foe and the player hide them from each other. */
export function sees(g: Sun, f: Foe) {
  const s = SPECS[f.k],
    d = gapTo(g, f);
  if (d > s.sight * showing(g)) return false;
  const dir = forward(f.h),
    cos = (dir[0] * (g.x - f.x) + dir[2] * (g.z - f.z)) / (d || 1);
  if (cos < (d < 6 ? -0.2 : 0.35)) return false;
  const a = f.y + s.h * 0.9,
    b = g.y + C.eye;
  for (let i = 1; i < 6; i++) {
    const k = i / 6;
    if (height(f.x + (g.x - f.x) * k, f.z + (g.z - f.z) * k) > a + (b - a) * k + 0.1) return false;
  }
  return !walled(f.x, a, f.z, g.x, b, g.z, goneFrom(g));
}
/** Noise the player makes: how far it carries (m). */
const loudness = (g: Sun) => {
  const v = Math.hypot(g.vx, g.vz);
  // Sheathed and walking at night is close to silent.
  const soft = (g.hush && bare(g) ? 0.3 : 1) * (skilled(g, "unseen") ? 0.5 : 1);
  return g.swing && g.stop > 0 ? (g.hush ? 9 : 24) : v > 4.6 ? 13 * (skilled(g, "unseen") ? 0.5 : 1) : v > 1.2 ? 6 * soft : 1.5 * soft;
};
/** Too big to sink past the ankle. */
const HEAVY: ReadonlySet<string> = new Set(["sentinel", "guardian", "executioner", "marshal", "furnace", "sovereign"]);
/** What loose sand leaves of someone's stride. */
const stride = (g: Sun, f: Foe) => (g.pools.length ? 1 - (HEAVY.has(f.k) ? 0.5 : 0.92) * mire(g, f.x, f.z) : 1);
function go(g: Sun, f: Foe, x: number, z: number, speed: number, dt: number, face = true) {
  const d = Math.hypot(x - f.x, z - f.z);
  if (d < 0.05 || g.time < (f.wait ?? 0)) return d;
  // Caught on a corner: a few steps to one side of it, then on.
  if (g.time < (f.round ?? 0) && d > 1 && f.aside) (x = f.x + f.aside[0] * d), (z = f.z + f.aside[1] * d);
  speed *= stride(g, f) * scaled(g, f.k, "speed");
  const k = Math.min(1, (speed * dt) / d);
  const p = { x: f.x + (x - f.x) * k, z: f.z + (z - f.z) * k };
  // Keep apart from the others.
  let deep = 0;
  for (const o of g.allies.length ? [...g.foes, ...g.allies] : g.foes) {
    if (o === f || !foeAlive(o)) continue;
    const dx = p.x - o.x,
      dz = p.z - o.z,
      n = Math.hypot(dx, dz),
      m = SPECS[f.k].r + SPECS[o.k].r + 0.45;
    if (n < m && n > 0.001) {
      // Our own who stand about make way for somebody with something to do: a ring of them once shut Tavi in for good.
      if (f.route.length && f.tag !== "rank" && o.tag === "rank" && o.k === f.k && o.s === "idle") {
        const s = Math.min(m - n, 1.8 * dt) / n, u = walkOn(o, { x: o.x - dx * s, z: o.z - dz * s }, o.y, SPECS[o.k].r, goneFrom(g));
        if (!brink(g, o, u.x, u.z)) (o.x = u.x), (o.z = u.z);
        if (n > m * 0.55) continue;
      }
      deep = Math.max(deep, m - n);
      p.x += (dx / n) * (m - n) * 0.3;
      p.z += (dz / n) * (m - n) * 0.3;
    }
  }
  // A crowd that leaves no room to get on: they stand and wait, sooner than be nudged to and fro. Not those with somewhere to be.
  if (f.tag === "rank" && !f.route.length && deep > 0 && deep < 0.3 && ((p.x - f.x) * (x - f.x) + (p.z - f.z) * (z - f.z)) / d < speed * dt * 0.3) {
    f.wait = g.time + 0.35;
    return d;
  }
  // In steps, as a player walks: two walls never hand anybody back and forth.
  const o = walkOn(f, p, f.y, SPECS[f.k].r, goneFrom(g));
  (p.x = o.x), (p.z = o.z);
  // A wall stops them; it doesn't send them back (unless they were in it).
  if (!deep && (p.x - f.x) * (x - f.x) + (p.z - f.z) * (z - f.z) < 0 && Math.hypot(p.x - f.x, p.z - f.z) < speed * dt * 2) (p.x = f.x), (p.z = f.z);
  jarred(g, p, f.y, SPECS[f.k].r);
  if (d > 1 && Math.hypot(p.x - f.x, p.z - f.z) < speed * dt * 0.25) f.jam = (f.jam ?? 0) + dt;
  else f.jam = (f.jam ?? 0) < 0 ? f.jam : Math.max(0, (f.jam ?? 0) - dt * 0.5);
  // The other side only when this one was no better, and with a wait between: nobody paces at a wall.
  if (f.jam! > 0.45) {
    f.jam = 0;
    // Tried a moment ago and here again: the other side, and further.
    f.tries = g.time < (f.round ?? 0) + 3 ? (f.tries ?? 1) + 1 : 1;
    if (f.tries > 1) f.past = -(f.past ?? 1);
    if (f.tries > 5) (f.tries = 0), (f.jam = -3);
    f.round = g.time + (1.4 * f.tries) / Math.max(0.6, speed);
    // Settled now, not every step: the way they were given may change its mind while they are at it.
    const u = (x - f.x) / d, w = (z - f.z) / d, s = f.past ?? 1;
    f.aside = [u * 0.2 - w * s, w * 0.2 + u * s];
  }
  if (f.k === "executioner") {
    // The duel stays on the temple floor.
    const dx = p.x - TEMPLE.x,
      dz = p.z - TEMPLE.z;
    p.x = TEMPLE.x + clamp(dx, -TEMPLE.arena, TEMPLE.arena);
    p.z = TEMPLE.z + clamp(dz, -TEMPLE.arena, TEMPLE.arena);
  }
  if (g.arena && BOSSES[f.k]) {
    const dx = p.x - g.arena.x,
      dz = p.z - g.arena.z,
      l = Math.hypot(dx, dz);
    if (l > g.arena.r) {
      p.x = g.arena.x + (dx / l) * g.arena.r;
      p.z = g.arena.z + (dz / l) * g.arena.r;
    }
  }
  // At an edge: along it, whichever way gets on, sooner than standing there for good.
  if (brink(g, f, p.x, p.z)) {
    const s = speed * dt, ways = ([[f.x + clamp(x - f.x, -s, s), f.z], [f.x, f.z + clamp(z - f.z, -s, s)]] as const).filter(([u, w]) => Math.hypot(u - f.x, w - f.z) > 1e-4 && !brink(g, f, u, w)).sort((a, b) => Math.hypot(x - a[0], z - a[1]) - Math.hypot(x - b[0], z - b[1]));
    if (!ways.length) return d;
    (p.x = ways[0][0]), (p.z = ways[0][1]);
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
  // Second hits of a chain are only chained into, never opened with.
  const pool = list.filter((a) => !list.some((b) => b.then === a.name) && (a.phase ?? 1) <= f.phase && (a.until ?? 9) >= f.phase).flatMap((a) => Array<Attack>(a.weight ?? 1).fill(a));
  // Your own reflection answers with the line you last cut.
  const mine = f.k === "reflection" ? f.lines.at(-1) : undefined,
    same = mine === undefined ? undefined : pool.find((a) => a.line !== null && !a.raw && lineGap(a.line, mine) < 0.4);
  if (same && random(g) < 0.75) return same;
  // Against several, the ones that cover ground come up more often.
  const more = scaled(g, f.k, "special") - 1;
  if (more > 0 && random(g) < more * 0.5) {
    const big = pool.filter(special);
    if (big.length) return big[Math.floor(random(g) * big.length)];
  }
  // A shot is for when you stand off.
  const fit = pool.filter((a) => !a.shot || d > 6);
  return fit[Math.floor(random(g) * fit.length)];
}
export function wind(g: Sun, f: Foe, a: Attack) {
  if (together(g) && BOSSES[f.k]) {
    a = grown(g, f, a);
    if (!f.mark) f.turns[g.seat] = (f.turns[g.seat] ?? 0) + 1;
  }
  f.atk = a;
  f.done = false;
  f.g = null;
  f.feinted = !!a.feint && random(g) < 0.35;
  // Late phases press harder, but the shortest tell stays readable.
  // No two are drawn back for quite as long, so the blade has to be watched and not counted.
  const drag = BOSSES[f.k] ? 0.93 + 0.24 * random(g) : 0.96 + 0.12 * random(g);
  state(f, "wind", Math.max(0.34, a.wind * drag * levelOf(g).wind * (BOSSES[f.k] ? 1 - 0.1 * (f.phase - 1) : 1)));
  const tell = tellOf(a);
  // Said once, to whoever it is for: a sound, a light on the blade, and a pulse in the hand.
  if (tell && !f.mark) event(g, "warn", midOf(f), a.raw ? 1 : 0.6, String(tell));
  if (!f.mark) g.tokenAt = g.time;
  event(g, "whoosh", midOf(f), a.raw ? 1 : 0.5, a.raw ? "raw" : a.heavy ? "heavy" : "");
}
function pickGuard(g: Sun, f: Foe) {
  const own = f.k === "duelist" || f.k === "castellan" || !!BOSSES[f.k];
  if ((f.k === "marshal" || f.k === "valech") && f.phase === 1) return void (f.g = null);
  // Nobody keeps a guard up while the ground is taking them.
  if (g.pools.length && mire(g, f.x, f.z) > 0.5) {
    f.guardAt = g.time + 0.4;
    return void (f.g = null);
  }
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
/** Whose blood it is after: the one it can see, then whoever is close and not already crowded. */
function hunted(w: Sun, f: Foe): Sun {
  const up = standing(w);
  // A lesson is for the one taking it.
  if (w.mission === "lessons") return w;
  if (up.length < 2) return up[0] ?? w;
  const now = up.find((p) => p.seat === f.prey);
  // Never change its mind halfway through a blow.
  if (now && (f.s === "wind" || f.s === "strike" || f.s === "recover" || f.s === "under" || f.s === "broken" || f.s === "stagger")) return now;
  if (now && f.seen && w.time - f.preyAt < 2.5) return now;
  if (BOSSES[f.k] && f.seen) {
    const pick = quarry(w, f);
    f.preyAt = w.time;
    f.prey = pick.seat;
    return pick;
  }
  const cost = (p: Sun) => gapTo(p, f) + 2.4 * w.foes.filter((o) => o !== f && foeAlive(o) && o.seen && o.prey === p.seat).length - (p === now ? 2 : 0);
  const near = up.reduce((b, p) => (cost(p) < cost(b) ? p : b));
  const pick = f.seen ? near : (up.find((p) => sees(p, f)) ?? up.reduce((b, p) => (gapTo(p, f) < gapTo(b, f) ? p : b)));
  if (pick !== now || f.seen) f.preyAt = w.time;
  f.prey = pick.seat;
  return pick;
}
export function stepFoes(w: Sun, dt: number) {
  stepGear(w, dt);
  if (w.blasts.length) stepBlasts(w, dt);
  const alive = w.foes.filter(foeAlive),
    busy = alive.filter((f) => f.seen).length,
    many = together(w);
  // Each extra sword draws one more attacker, so friends never leave you waiting your turn.
  const tokens = (busy >= 4 ? 2 : 1) + (busy > 1 ? levelOf(w).tokens : 0) + (many && busy > 1 ? standing(w).length - 1 : 0),
    tempo = levelOf(w).tempo,
    high = standOf(w.mission),
    edge = high?.up ? high.gy - 5 : undefined;
  for (const f of w.foes) {
    const g = many ? hunted(w, f) : w;
    const spec = SPECS[f.k];
    f.a += dt;
    if (f.s !== "dead" && f.k !== "dummy") f.poise = Math.max(0, f.poise - spec.poise * 0.06 * dt);
    // Feet on the ground (or falling to it).
    const soft = w.pools.length ? mire(w, f.x, f.z) : 0;
    if (f.s !== "leap" && !(f.s === "strike" && f.atk?.name === "leap")) f.y = soft ? f.y + (ground(f.x, f.z, f.y + 0.6) - soft * POOL.deep * (HEAVY.has(f.k) ? 0.4 : 1) - f.y) * Math.min(1, dt * 5) : stand(f.x, f.z, f.y, 0.6, dt * 14);
    if (f.s === "dead") continue;
    // Off the edge of a deck or a shard, and a long way down.
    if (edge !== undefined && f.y < edge) {
      fell(w, f);
      continue;
    }
    if (many && BOSSES[f.k]) stepBoss(w, f, dt);
    // Nobody made the last cut: it falls by itself.
    if (f.last && f.s === "broken" && f.a > f.span) {
      fell(w, f);
      continue;
    }
    if (soft > 0.4 && f.s === "under" && f.k === "stalker") {
      // Loose sand won't hold a burrow: up it comes, on its side.
      event(w, "breach", [f.x, f.y, f.z], 0.5, "stalker");
      state(f, "broken", 1.7);
      continue;
    }
    if (f.k === "dummy") {
      if (f.s === "stagger" && f.a > f.span) state(f, "idle");
      if (g.time > f.guardAt) {
        f.guardAt = g.time + 3.2;
        // Posts that never guard have tag "open"; the others turn their bar.
        f.g = f.tag === "open" ? null : f.g === null ? 0 : f.g === 0 ? Math.PI / 2 : f.g === Math.PI / 2 ? Math.PI / 4 : null;
      }
      continue;
    }
    // Whoever it is fighting: the player, or an ally who has taken its eye.
    const ally = f.mark ? g.allies.find((o) => o.id === f.mark && o.s !== "dead" && o.s !== "broken") : undefined;
    if (!ally) f.mark = 0;
    // A double takes the eye of anyone near it.
    const lure = ally || !w.mirages.length ? undefined : lureOf(w, f);
    const T = ally ?? lure ?? g,
      d = Math.hypot(T.x - f.x, T.z - f.z),
      toMe = yawTo(f.x, f.z, T.x, T.z);
    const alert = g.phase === "play" && g.mode === "walk" && !g.choice;
    if (YIELDS.has(f.k) && g.props.yield) {
      turn(f, toMe, 2, dt);
      continue;
    }
    // ——— timed states ———
    if (f.s === "stagger" || f.s === "broken" || f.s === "recover") {
      if (f.a >= f.span) {
        const chain = f.s === "recover" && f.atk?.then && d < 4.2 && random(g) < (f.k === "nahl" && f.phase === 3 ? 0.85 : BOSSES[f.k] ? Math.min(0.9, 0.65 + (scaled(w, f.k, "special") - 1) * 0.3) : 0.6) ? spec.attacks.find((a) => a.name === f.atk!.then && (a.phase ?? 1) <= f.phase) : undefined;
        if (chain) wind(g, f, chain);
        else {
          f.atk = null;
          state(f, "circle");
          f.next = g.time + ((spec.tempo[0] + random(g) * (spec.tempo[1] - spec.tempo[0])) * tempo) / haste(w, f);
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
      if (d > a.reach - 0.3 + (a.lunge ?? 0) * 0.4 && f.k !== "stalker" && !a.shot && !a.ring) go(g, f, T.x, T.z, spec.run * 0.6, dt, false);
      if (f.feinted && f.a > f.span * 0.8) {
        f.feinted = false;
        const real = spec.attacks[0];
        f.atk = real;
        state(f, "wind", real.wind * 0.8 * levelOf(g).wind);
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
        const k = ((a.lunge ?? 0) / a.strike) * stride(w, f) * dt;
        const p = { x: f.x + dir[0] * k, z: f.z + dir[2] * k };
        solid(g, p, f.y, spec.r);
        if (!brink(g, f, p.x, p.z)) {
          f.x = p.x;
          f.z = p.z;
        }
      }
      if (a.name === "leap") {
        f.vy -= 19 * dt;
        f.y = Math.max(ground(f.x, f.z, f.y + 0.5), f.y + f.vy * dt);
      }
      if (!f.done && f.a >= a.strike * 0.5) {
        f.done = true;
        const off = Math.abs(wrap(toMe - f.h));
        if (many && alert) {
          if (a.name === "scatter") {
            scatter(w, f);
            continue;
          }
          for (const p of alsoStruck(w, g, f, a)) if (f.s === "strike") strikePlayer(p, f, a);
          if (f.s !== "strike") continue;
        }
        const clear = !a.shot || !walled(f.x, f.y + 1.4, f.z, T.x, T.y + 1.2, T.z, goneFrom(g));
        if (a.shot) event(g, "shot", [f.x + dir[0] * 0.9, f.y + 1.42, f.z + dir[2] * 0.9], ally || lure ? 0.4 : 1, ally || lure ? "ally" : clear ? "" : "wall");
        if (a.heavy) event(g, "impact", [f.x + dir[0] * 1.8, f.y + 0.1, f.z + dir[2] * 1.8], a.raw ? 1 : 0.6, a.ring ? "ring" : undefined);
        if (d <= a.reach && off <= spread(a) && Math.abs(f.y - T.y) < (a.shot ? 9 : 2.4) && alert && clear) {
          if (ally) hitAlly(g, f, ally, a);
          else if (lure) hitLure(w, lure);
          else if (strikePlayer(g, f, a) === "parry") continue;
        } else if (!ally && !lure && alert && clear) nearMiss(g, f, a);
      }
      if (f.s === "strike" && f.a >= f.span) {
        // Slipped at the last moment, it takes longer to find its feet.
        state(f, "recover", a.rest + f.reel);
        f.reel = 0;
      }
      continue;
    }
    // ——— noticing ———
    if (!f.seen && lure && alert && d < 22 && f.notice < 0.6) {
      // Someone is standing there. Go and see who.
      f.notice = 0.6;
      f.look = { x: lure.x, z: lure.z };
      if (f.s === "patrol" || f.s === "idle") state(f, "alert", 9);
    }
    if (!f.seen && alert && f.k !== "partner") {
      const look = sees(g, f),
        hear = d < loudness(g);
      if (g.hush) findBody(g, f);
      f.notice = clamp(f.notice + (look ? (1.5 - d / (spec.sight * showing(g))) * (g.hush ? 0.9 : 1.7) : hear ? 0.9 : -0.25) * dt, 0, 1);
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
      if (f.k === "marksman" && f.tag === "post") {
        // A lookout: stays put and sweeps the ground below.
        f.h = wrap(f.fromX + Math.sin(g.time * 0.35 + f.id) * 1.1);
        continue;
      }
      if (f.s === "alert" && f.look) {
        const [wx, wz] = mazy(g) ? toward(g, f, f.look.x, f.y, f.look.z) : [f.look.x, f.look.z];
        go(g, f, wx, wz, spec.walk * 1.25, dt);
        if (Math.hypot(f.look.x - f.x, f.look.z - f.z) < 1.5 || f.a > 9) {
          f.look = null;
          f.notice = 0.2;
          state(f, "patrol");
        }
      } else if (f.route.length) {
        const [x, z] = f.route[f.leg % f.route.length];
        const [wx, wz] = f.k !== "partner" && standOf(g.mission) ? toward(g, f, x, f.y, z) : [x, z];
        if (go(g, f, wx, wz, f.k === "partner" ? 0 : spec.walk, dt) < 1 && wx === x && wz === z) f.leg++;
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
      stalk(g, f, T, d, toMe, dt, tokens);
      continue;
    }
    if (f.k === "marksman") {
      aim(g, f, T, d, toMe, dt);
      continue;
    }
    if (f.k === "nahl" && f.phase >= 2 && veil(g, f, d, dt)) continue;
    // Whoever the story sent for the player comes for the player: from far off, none of ours turns them aside for good.
    const sent = !!g.army && f.tag === "cast" && Math.hypot(g.x - f.x, g.z - f.z) > 10;
    if (sent && f.mark && !attacking(f)) f.mark = 0;
    if (!f.mark && !sent && !lure && g.allies.length && !BOSSES[f.k] && random(g) < dt * 0.5) {
      // With you out of reach, it takes on whoever is nearer.
      const near = g.allies.filter((o) => foeAlive(o) && o.s !== "broken").sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z))[0];
      if (near && Math.hypot(near.x - f.x, near.z - f.z) < d - 2) f.mark = near.id;
    }
    if (spec.guards && g.time > f.guardAt) pickGuard(g, f);
    // A duelist beaten to the punch slips the line it is being cut on.
    if (f.k === "duelist" && g.swing && g.swing.t < 0.05 && f.g !== null && g.swing.k === "slash" && !crosses(f.g, Math.atan2(g.swing.dy, g.swing.dx)) && random(g) < 0.22) f.g = wrap(f.g + Math.PI / 2);
    const ring = spec.ring;
    if (d > ring + 2.2) {
      if (f.s !== "chase") state(f, "chase");
      const [wx, wz] = toward(g, f, T.x, T.y, T.z);
      go(g, f, wx, wz, spec.run, dt);
      continue;
    }
    if (f.s !== "circle") state(f, "circle");
    // A shield turns slowly: quick feet get round it.
    turn(f, toMe, shielded(f) ? (f.k === "marshal" || f.k === "valech" ? 2.1 : f.k === "mirror" ? 2.4 : 1.7) : 5, dt);
    // Circle: those without the token drift round to the flanks.
    const lead = g.foes.filter((o) => foeAlive(o) && o.seen).sort((a, b) => a.id - b.id)[0] === f;
    const back = wrap(yawTo(T.x, T.z, f.x, f.z));
    const swing = (lead ? 0.12 : 0.34) * f.side;
    const r = ring + (g.time < f.next ? 0.35 : -0.5);
    const a = back + swing;
    go(g, f, T.x + Math.sin(a) * r, T.z - Math.cos(a) * r, spec.walk * (d > ring + 0.6 ? 1.7 : 1), dt, false);
    if (random(g) < dt * 0.14) f.side = -f.side;
    // Kept turning by someone at its back, a boss sweeps all round rather than chase them for ever.
    const facing = Math.abs(wrap(toMe - f.h)) < 0.7,
      spun = !facing && many && !!BOSSES[f.k] && g.time > f.next + 0.6 && d < 4.4;
    if (g.time > f.next && (facing || spun) && (f.mark || (alive.filter((o) => attacking(o) && !o.mark && o.k !== "marksman").length < tokens && g.time - g.tokenAt > (busy > 1 ? 0.65 : 0.2)))) wind(g, f, crowdBlow(g, f, spun) ?? choose(g, f));
  }
  // The dead lie a while, then the sand takes them.
  w.foes = w.foes.filter((f) => f.s !== "dead" || f.a < 22 || !!BOSSES[f.k] || f.tag === "keep");
  if (w.allies.length) stepAllies(w, dt);
}
/** A foe's blow meets an ally. They hold their own for a while; a downed one can be lifted. */
function hitAlly(g: Sun, f: Foe, o: Foe, a: Attack) {
  if (random(g) < 0.35) return event(g, "block", midOf(o), 0.4, "far");
  o.hp -= a.damage * 0.55 * (0.6 + 0.4 * levelOf(g).hurt);
  event(g, "hit", midOf(o), 0.3, "ally");
  if (o.hp <= 0) {
    o.hp = 0;
    state(o, "broken", 26);
    o.atk = null;
    f.mark = 0;
    event(g, "down", midOf(o), 0.6, "ally");
    if (!g.props.hintLift) {
      g.props.hintLift = 1;
      say(g, "One of yours is down. Get to them and lift them up.");
    }
  } else if (random(g) < 0.4) state(o, "stagger", 0.4);
}
/** Allies: pick someone, close, trade blows. They wear enemies down; they don't win it for you. */
function stepAllies(g: Sun, dt: number) {
  const spec = SPECS.ally,
    foes = g.foes.filter((f) => foeAlive(f) && f.seen && f.s !== "under");
  for (const o of g.allies) {
    o.a += dt;
    o.y = stand(o.x, o.z, o.y, 0.6, dt * 14);
    if (o.s === "dead") continue;
    if (o.s === "broken") {
      if (o.a > o.span) {
        state(o, "dead");
        g.props.lost = (g.props.lost ?? 0) + 1;
      }
      continue;
    }
    if (o.s === "stagger" || o.s === "recover") {
      if (o.a >= o.span) state(o, "circle");
      continue;
    }
    let f = foes.find((q) => q.id === o.mark);
    if (!f || random(g) < dt * 0.12) {
      f = foes.filter((q) => Math.hypot(q.x - o.x, q.z - o.z) < 24).sort((a, b) => Math.hypot(a.x - o.x, a.z - o.z) - Math.hypot(b.x - o.x, b.z - o.z))[0];
      o.mark = f?.id ?? 0;
    }
    if (o.s === "wind" || o.s === "strike") {
      if (f) turn(o, yawTo(o.x, o.z, f.x, f.z), 5, dt);
      if (o.a < o.span) continue;
      if (o.s === "wind") {
        state(o, "strike", o.atk!.strike);
        continue;
      }
      const a = o.atk!;
      if (f && Math.hypot(f.x - o.x, f.z - o.z) < a.reach) {
        if ((f.k === "warden" || (f.k === "mirror" && f.phase === 1)) && f.s !== "broken" && f.s !== "stagger") event(g, "block", midOf(f), 0.3, "far");
        else {
          f.hp -= BOSSES[f.k] ? 0 : a.damage;
          f.poise += 8;
          event(g, "hit", midOf(f), 0.25, "far");
          if (f.hp <= 0) fell(g, f);
          else if (f.poise >= SPECS[f.k].poise) breakFoe(g, f);
        }
      }
      state(o, "recover", a.rest);
      continue;
    }
    if (!f) {
      // Nothing to fight: stay by the player, or at the place they were told to hold.
      const [x, z] = o.route[0] ?? [g.x, g.z];
      // Once they set off they come all the way: nobody rocks at the edge of being near enough.
      if (Math.hypot(x - o.x, z - o.z) > (o.route.length ? (g.army && o.s !== "chase" ? 2 : 1.2) : g.army ? (o.s === "chase" ? 2.6 : 5.6) : 5)) {
        if (o.s !== "chase") state(o, "chase");
        go(g, o, ...(mazy(g) ? toward(g, o, x, o.y, z) : ([x, z] as const)), spec.run * 0.8, dt);
      } else if (o.s !== "idle") state(o, "idle");
      continue;
    }
    const d = Math.hypot(f.x - o.x, f.z - o.z);
    if (d > spec.ring + 0.4) {
      if (o.s !== "chase") state(o, "chase");
      go(g, o, ...(mazy(g) ? toward(g, o, f.x, f.y, f.z) : ([f.x, f.z] as const)), spec.run, dt);
      continue;
    }
    if (o.s !== "circle") state(o, "circle");
    turn(o, yawTo(o.x, o.z, f.x, f.z), 6, dt);
    const a = yawTo(f.x, f.z, o.x, o.z) + 0.2 * o.side;
    go(g, o, f.x + Math.sin(a) * spec.ring, f.z - Math.cos(a) * spec.ring, spec.walk * 0.6, dt, false);
    if (g.time > o.next) {
      o.next = g.time + spec.tempo[0] + random(g) * (spec.tempo[1] - spec.tempo[0]);
      o.atk = spec.attacks[Math.floor(random(g) * spec.attacks.length)];
      state(o, "wind", o.atk.wind);
    }
  }
}
/** Marksmen keep their distance and draw a line you can see. */
function aim(g: Sun, f: Foe, T: { x: number; y: number; z: number }, d: number, toMe: number, dt: number) {
  const spec = SPECS.marksman,
    clear = !walled(f.x, f.y + 1.4, f.z, T.x, T.y + 1.2, T.z, goneFrom(g));
  turn(f, toMe, 5, dt);
  if (f.s !== "circle" && f.s !== "chase") state(f, "circle");
  if (f.tag !== "post") {
    const dir = forward(toMe);
    if (d < 6) go(g, f, f.x - dir[0] * 2, f.z - dir[2] * 2, spec.walk * 1.5, dt, false);
    else if (d > 20 || !clear) go(g, f, ...(mazy(g) ? toward(g, f, T.x, T.y, T.z) : ([T.x, T.z] as const)), spec.run, dt);
  }
  // One aimed shot in the air at a time, whatever the swords are doing.
  if (g.time > f.next && clear && d < 27 && !g.foes.some((o) => o !== f && o.k === "marksman" && attacking(o))) {
    f.h = toMe;
    wind(g, f, spec.attacks[0]);
  }
}
/** Nahl under the sand: down in front of you, up at your side. A raised ridge gives her away. */
function veil(g: Sun, f: Foe, d: number, dt: number) {
  if (f.s === "under") {
    const a = yawTo(g.x, g.z, f.x, f.z) + f.side * 2.1 * dt,
      r = Math.max(2.9, d - 5 * dt);
    f.x = g.x + Math.sin(a) * r;
    f.z = g.z - Math.cos(a) * r;
    turn(f, yawTo(f.x, f.z, g.x, g.z), 9, dt);
    if (f.a > f.span) {
      event(g, "breach", [f.x, f.y, f.z], 0.35, "stalker");
      f.h = yawTo(f.x, f.z, g.x, g.z);
      f.vAt = g.time;
      const spec = SPECS.nahl.attacks;
      wind(g, f, spec[random(g) < 0.5 ? 0 : 4]);
    }
    return true;
  }
  if (f.s === "circle" && g.time > f.next && g.time - f.vAt > 7 && random(g) < 0.5) {
    f.vAt = g.time;
    f.g = null;
    state(f, "under", 1.15 * levelOf(g).wind);
    event(g, "breach", [f.x, f.y, f.z], 0.3, "stalker");
    return true;
  }
  return false;
}
/** A patrol that comes across one of its own knows someone is here. */
function findBody(g: Sun, f: Foe) {
  if (f.notice > 0.7) return;
  for (const o of g.foes) {
    if (o.s !== "dead" || o.tag === "found" || o.a < 1.5 || Math.hypot(o.x - f.x, o.z - f.z) > 7.5) continue;
    if (walled(f.x, f.y + 1.6, f.z, o.x, o.y + 0.4, o.z, goneFrom(g))) continue;
    o.tag = "found";
    f.look = { x: o.x, z: o.z };
    f.notice = 0.7;
    state(f, "alert", 8);
    event(g, "roar", midOf(f), 0.4, "found");
    say(g, "SOLDIER: Someone's down here! Look sharp!");
    return;
  }
}
/** Dune Stalkers: circle wide, dive under the sand, come up close and leap. */
function stalk(g: Sun, f: Foe, T: { x: number; y: number; z: number }, d: number, toMe: number, dt: number, tokens: number) {
  const spec = SPECS.stalker;
  const onStone = ground(T.x, T.z, T.y) > height(T.x, T.z) + 0.3;
  if (f.s === "under") {
    const a = yawTo(T.x, T.z, f.x, f.z) + f.side * 0.9 * dt;
    const r = Math.max(4.2, d - 6 * dt);
    f.x = T.x + Math.sin(a) * r;
    f.z = T.z - Math.cos(a) * r;
    turn(f, toMe, 8, dt);
    if (f.a > f.span) {
      state(f, "circle");
      event(g, "breach", [f.x, f.y, f.z], 0.35, "stalker");
      f.next = g.time + 0.25;
    }
    return;
  }
  // Somebody at the edge of near enough does not change its mind every step.
  if (d > (f.s === "circle" ? 13 : 11)) {
    if (f.s !== "chase") state(f, "chase");
    go(g, f, T.x, T.z, spec.run, dt);
    return;
  }
  if (f.s !== "circle") state(f, "circle");
  const a = yawTo(T.x, T.z, f.x, f.z) + f.side * 0.5;
  go(g, f, T.x + Math.sin(a) * spec.ring, T.z - Math.cos(a) * spec.ring, spec.run * 0.62, dt, false);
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
/** A boss passes one of its marks: it staggers, says so, and comes back fighting differently. */
export function bossPhase(g: Sun, f: Foe) {
  const b = BOSSES[f.k];
  const mark = b?.at[f.phase - 1];
  if (!b || mark === undefined || f.hp > SPECS[f.k].hp * mark) return;
  f.phase++;
  f.hp = SPECS[f.k].hp * mark;
  f.poise = 0;
  f.v = null;
  state(f, "stagger", 2.2);
  f.atk = null;
  for (const p of g.party) p.slow = 0;
  event(g, "roar", midOf(f), 1, f.k);
  // Some of them say nothing in a fight.
  if (b.say[f.phase - 2]) say(g, b.say[f.phase - 2]);
  g.props["phase" + f.phase] = 1;
  if (together(g)) crowdPhase(g, f);
}

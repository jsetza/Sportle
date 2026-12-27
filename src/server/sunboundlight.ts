/**
 * SUNBOUND: the Field of Mirrors. A tower burns whatever it sees, and everything solid gives
 * shade. The light, what it does to whoever it finds, and the four stages of putting it out.
 */
import { add, clamp, forward, len, mul, smooth, sub, wrap, yawTo, type FoeKind, type V3 } from "../shared/sunbound.ts";
import { GUN, type GunId } from "../shared/sunboundarms.ts";
import { ALL_MIRRORS, BEAM, CART, EYE, FALL, FIELD, GREAT, LOOKOUTS, RIDGE, TIES, TOWER_GATE, WAGONS, cartRun } from "../shared/sunboundfield.ts";
import { EYE_AT, FLATS, SHADES, castWorld, height, inLight, roundTo, shadeWay, goneFrom } from "../shared/sunboundworld.ts";
import { missionOf } from "../shared/sunboundstory.ts";
import { die, fell, hurt, turnToward } from "./sunboundfight.ts";
import type { Mark } from "./sunboundguns.ts";
import { next, put, type Scene } from "./sunboundmission.ts";
import { longer } from "./sunboundcallbacks.ts";
import { muster } from "./sunboundscenes.ts";
import { SPECS, converse, event, eyeOf, foeAlive, gapTo, levelOf, random, say, shielded, showCard, spawn, standing, type Beam, type Foe, type Sun } from "./sunboundstate.ts";

const X = (x: number) => FIELD.x + x,
  Z = (z: number) => FIELD.z + z;
const loose = (g: Sun) => TIES.filter((t) => g.props[t.id]).length;
export const newBeam = (mode: Beam["mode"]): Beam => ({ x: X(0), z: Z(0), to: [X(0), Z(0)], mode, t: 0, on: 0, open: mode === "shut" ? 0 : 1, seen: 0, lens: 0, chips: 0, back: 0, prey: 0 });
/** Everyone the tower can see. */
function bare(g: Sun) {
  for (const p of g.party) p.lit = !p.down && !p.away && p.mode === "walk" && inLight(p.x, p.y, p.z, goneFrom(g));
  return g.party.filter((p) => p.lit);
}
/** Gentler on Story, and when one hand is doing everything. */
const pace = (g: Sun) => ({ story: 0.82, warrior: 1, master: 1.1 })[g.level] * (g.cinema ? 0.6 : 1);

// ——— what the light does ———
function shine(g: Sun, dt: number, seen: Sun[]) {
  const b = g.beam!;
  let thrown = false;
  for (const p of g.party) {
    const inside = b.on > 0.5 && seen.includes(p) && Math.hypot(p.x - b.x, p.z - b.z) < BEAM.r + 0.3;
    const f = forward(p.yaw),
      far = Math.hypot(EYE_AT[0] - p.x, EYE_AT[2] - p.z) || 1,
      turned = inside && p.guard && (f[0] * (EYE_AT[0] - p.x) + f[2] * (EYE_AT[2] - p.z)) / far > 0.15;
    if (turned) {
      // A raised blade throws it back, for as long as the arm behind it lasts.
      thrown = true;
      p.sta -= BEAM.turn * dt;
      p.staAt = g.time;
      if (p.sta <= 0) {
        p.sta = 0;
        p.stun = 0.8;
        p.guard = false;
        event(p, "break", null, 1, "you");
      }
    }
    p.burn = Math.max(0, p.burn + (inside ? (dt / BEAM.catch) * (turned ? BEAM.turned : 1) * (g.cinema ? 0.6 : 1) : -dt / BEAM.cool));
    if (p.burn < 1.25) continue;
    p.burn = 1;
    if (!g.props.hintShade) {
      g.props.hintShade = 1;
      say(g, "It burns whatever it sees. Get something solid between you and the tower.");
    }
    const d = BEAM.burn * 0.25;
    if (p.hp <= d * levelOf(g).hurt && !standing(g).some((o) => o !== p)) return die(g, "The light found you. Go from shade to shade.");
    hurt(p, d, { x: EYE_AT[0], z: EYE_AT[2] });
  }
  b.back = thrown ? b.back + dt : Math.max(0, b.back - dt);
  if (b.on < 0.5) return;
  // It has no friends.
  for (const f of g.foes) {
    if (!foeAlive(f) || shielded(f) || Math.hypot(f.x - b.x, f.z - b.z) > BEAM.r || !inLight(f.x, f.y, f.z, goneFrom(g))) continue;
    f.hp -= BEAM.foes * dt;
    if (f.hp <= 0) {
      fell(g, f);
      if (!g.props.hintOwn) {
        g.props.hintOwn = 1;
        say(g, "It burned its own man. It does not care who is standing in it.");
      }
    } else if (f.s !== "stagger" && f.s !== "broken" && random(g) < dt * 2.5) Object.assign(f, { s: "stagger", a: 0, span: 0.5, atk: null });
  }
}
function prowl(g: Sun) {
  const b = g.beam!,
    up = standing(g),
    p = up[Math.floor(random(g) * up.length)] ?? g,
    a = random(g) * Math.PI * 2,
    r = 9 + random(g) * 13;
  b.mode = "prowl";
  b.t = 0;
  b.to = [clamp(p.x + Math.sin(a) * r, X(-85), X(85)), clamp(p.z + Math.cos(a) * r, Z(-40), Z(165))];
}
function slide(b: Beam, v: number, dt: number) {
  const dx = b.to[0] - b.x,
    dz = b.to[1] - b.z,
    d = Math.hypot(dx, dz),
    k = d ? Math.min(1, (v * dt) / d) : 0;
  b.x += dx * k;
  b.z += dz * k;
  return d;
}
/** Out on the flats: it prowls, and it hunts whoever leaves the shade. */
function hunt(g: Sun, dt: number) {
  const b = g.beam!,
    seen = bare(g);
  b.t += dt;
  if (b.mode === "wince") {
    b.on = Math.max(0, b.on - dt * 6);
    b.open = b.on;
    if (b.t > BEAM.wince) {
      // It finds its feet at the tower and comes looking again.
      [b.x, b.z] = [X(0), Z(-30)];
      prowl(g);
      event(g, "bolt", EYE_AT, 0.5, "open");
    }
    return shine(g, dt, seen);
  }
  b.on = Math.min(1, b.on + dt * 0.9);
  b.open = 1;
  const prey = seen.reduce<Sun | null>((n, p) => (!n || Math.hypot(p.x - b.x, p.z - b.z) < Math.hypot(n.x - b.x, n.z - b.z) ? p : n), null);
  b.seen = prey ? b.seen + dt : 0;
  if (prey && b.seen > BEAM.notice) {
    if (b.mode !== "hunt") event(g, "bolt", [prey.x, prey.y + 1, prey.z], 0.5, "hunt");
    b.mode = "hunt";
    b.prey = prey.seat;
    b.to = [prey.x, prey.z];
  } else if (b.mode === "hunt") {
    b.mode = "linger";
    b.t = 0;
  } else if (b.mode === "linger" && b.t > BEAM.linger) prowl(g);
  const far = Math.hypot(b.to[0] - b.x, b.to[1] - b.z),
    v = (b.mode === "hunt" ? BEAM.seek + Math.max(0, far - 20) * 0.4 : BEAM.prowl) * (1 - BEAM.dazzle * loose(g)) * pace(g);
  if (slide(b, v, dt) < 1 && b.mode === "prowl") prowl(g);
  shine(g, dt, seen);
}
/** A lens goes. What is left of the eye flinches shut, and help comes out of the gate. */
function crack(g: Sun, how: string) {
  const b = g.beam!;
  b.lens++;
  b.chips = b.back = b.on = 0;
  b.mode = b.lens >= EYE.lenses ? "dark" : "shut";
  // Time enough to meet whoever comes out of the gate.
  b.t = -4;
  g.props.lens = b.lens;
  g.props["lens" + b.lens] = g.time;
  event(g, "impact", EYE_AT, 1, "lens");
  if (b.lens >= EYE.lenses) return void say(g, "NAHL SEFANE: That was the last of it. Look at them. Look at them look at it.", 5);
  say(g, how === "back" ? "NAHL SEFANE: Its own light! Again, before it learns." : b.lens === 1 ? "NAHL SEFANE: One! It has two left, and it knows where you are." : "NAHL SEFANE: Two! One more and it is only a tower.");
  sally(g, b.lens);
}
/** Who comes out of the gate, each time worse. */
const SALLY: readonly (readonly FoeKind[])[] = [["infantry", "infantry"], ["mirror", "infantry"], ["warden", "duelist"]];
function sally(g: Sun, n: number) {
  event(g, "alarm", [X(TOWER_GATE.x), FLATS.y + 3, Z(TOWER_GATE.z)], 0.6, "far");
  // One more for every friend.
  [...SALLY[n], ...g.party.slice(1).map((): FoeKind => (n === 1 ? "marksman" : "infantry"))].forEach((k, i) => {
    const x = X(TOWER_GATE.x + (i - 1) * 2.6),
      z = Z(TOWER_GATE.z + (i % 2));
    const f = spawn(g, k, x, z, { h: Math.PI, seen: true, notice: 1, s: "chase", tag: "w" });
    const o = g.allies.filter((a) => foeAlive(a) && a.s !== "broken");
    if (o.length && f.id % 2) f.mark = o[f.id % o.length].id;
  });
}
/** At the foot of the tower: shut, opening, burning. It can only be hurt while it is open. */
function stare(g: Sun, dt: number) {
  const b = g.beam!,
    seen = bare(g);
  b.t += dt;
  const up = standing(g),
    prey = up.find((p) => p.seat === b.prey) ?? up[0] ?? g;
  if (b.mode === "shut") {
    b.on = Math.max(0, b.on - dt * 5);
    b.open = Math.max(0, b.open - dt * 4);
    if (b.t > EYE.shut / pace(g)) {
      b.mode = "open";
      b.t = 0;
      b.prey = up[Math.floor(random(g) * up.length)]?.seat ?? 0;
      event(g, "bolt", EYE_AT, 1, "open");
    }
  } else if (b.mode === "open") {
    b.open = Math.min(1, b.open + dt * 2.6);
    // Where it is about to burn: a thread of light that keeps up with you until the last moment.
    if (b.t < EYE.open - 0.35) [b.x, b.z] = b.to = [prey.x, prey.z];
    if (b.t > EYE.open) {
      b.mode = "burn";
      b.t = 0;
      event(g, "bolt", [b.x, height(b.x, b.z) + 1, b.z], 1, "burn");
    }
  } else if (b.mode === "burn") {
    b.on = Math.min(1, b.on + dt * 6);
    if (seen.includes(prey)) b.to = [prey.x, prey.z];
    slide(b, EYE.follow * pace(g), dt);
    if (b.t > EYE.burn) {
      b.mode = "shut";
      b.t = 0;
    }
  } else {
    b.on = Math.max(0, b.on - dt * 5);
    b.open = 1;
  }
  shine(g, dt, seen);
  if (g.phase === "play" && b.back > EYE.back && b.mode === "burn") {
    for (const p of g.party) if (p.guard) event(p, "parry", [p.x + forward(p.yaw)[0], p.y + 1.6, p.z + forward(p.yaw)[2]], 1, "light");
    crack(g, "back");
  }
}
/** Things here that a shot can break. */
export function fieldMarks(g: Sun): Mark[] {
  const out: Mark[] = [],
    b = g.beam;
  if (g.stage === "eye" && b && b.lens < EYE.lenses)
    out.push({ id: "eye", at: EYE_AT, r: 1.75, hit(gun: GunId) {
      if (b.open < 0.4) event(g, "struck", EYE_AT, 0.6, "hard");
      else if (gun === "noon" || ++b.chips >= EYE.chips) crack(g, gun);
      else event(g, "struck", EYE_AT, 0.7, "crack");
      return true;
    } });
  const cut = (id: string, at: V3, p: number) => {
    g.props[id] = 1;
    event(g, "cut", at, p, id);
    return true;
  };
  if (g.stage === "glare")
    TIES.forEach((t, i) => {
      if (g.props[t.id]) return;
      const y = height(X(t.x), Z(t.z)),
        m = GREAT[i];
      out.push({ id: t.id, at: [X(t.x), y + 0.5, Z(t.z)], to: [X(m.x + (t.x - m.x) * 0.25), height(X(m.x), Z(m.z)) + 4.3, Z(m.z + (t.z - m.z) * 0.25)], r: 0.34, hit: () => cut(t.id, [X(t.x), y + 1, Z(t.z)], 1) });
    });
  for (const m of ALL_MIRRORS) {
    if (g.props[m.id] || Math.hypot(X(m.x) - g.x, Z(m.z) - g.z) > 130) continue;
    const y = height(X(m.x), Z(m.z)) + 2,
      c = Math.cos(m.yaw) * m.w * 0.3,
      s = Math.sin(m.yaw) * m.w * 0.3;
    out.push({ id: m.id, at: [X(m.x) - c, y, Z(m.z) - s], to: [X(m.x) + c, y, Z(m.z) + s], r: 1.25, hit(gun: GunId) {
      const k = "chip" + m.id;
      g.props[k] = (g.props[k] ?? 0) + (gun === "noon" ? 3 : 1);
      if (g.props[k] < 3) return event(g, "struck", [X(m.x), y, Z(m.z)], 0.4, "crack"), true;
      delete g.props[k];
      return cut(m.id, [X(m.x), y, Z(m.z)], 0.6);
    } });
  }
  return out;
}

// ——— one-handed play: what to look at, and how to cross ———
const looks = new WeakMap<Sun, { t: number; at: V3 | null }>();
export function lookHere(g: Sun): V3 | null {
  if (g.mission !== "mirrors") return null;
  if (g.stage === "eye") return g.beam && g.beam.lens < EYE.lenses && (g.beam.open > 0.3 || !g.foes.some((f) => foeAlive(f) && gapTo(g, f) < 14)) ? EYE_AT : null;
  if (g.stage !== "ridge") return null;
  // Five looks a second are plenty: each walks a line of sight over the dunes.
  const old = looks.get(g);
  if (old && g.time >= old.t && g.time - old.t < 0.2) return old.at;
  const e = eyeOf(g);
  let at: V3 | null = null;
  for (const f of g.foes.filter((q) => foeAlive(q) && q.tag === "post").sort((a, b) => gapTo(g, a) - gapTo(g, b))) {
    const v = sub([f.x, f.y + SPECS[f.k].h * 0.6, f.z], e),
      d = len(v);
    if (castWorld(e, mul(v, 1 / d), d, goneFrom(g)).d < d - 0.4) continue;
    at = add(e, v);
    break;
  }
  looks.set(g, { t: g.time, at });
  return at;
}
/** Shade to shade, and only while it is looking somewhere else. */
export function crossing(g: Sun, tx: number, tz: number): { x: number; z: number; go: boolean } {
  const [x, z] = shadeWay(g.x, g.z, tx, tz),
    d = Math.hypot(x - g.x, z - g.z),
    b = g.beam;
  let go = true;
  if (b && b.on > 0.3 && d > 5 && !inLight(g.x, g.y, g.z, goneFrom(g))) {
    // How near the light is to the way across.
    const k = clamp(((b.x - g.x) * (x - g.x) + (b.z - g.z) * (z - g.z)) / (d * d), 0, 1);
    if (Math.hypot(b.x - g.x - (x - g.x) * k, b.z - g.z - (z - g.z) * k) < 9.5) go = false;
  }
  const [wx, wz] = roundTo(g.x, g.y, g.z, x, z, goneFrom(g));
  return { x: wx, z: wz, go };
}

/** Where one-handed play walks out here. Null leaves it to the ordinary fighting. */
export function fieldWish(g: Sun, gun: GunId | null, fight: boolean): { mv: [number, number]; run: boolean } | null {
  const here = { mv: [0, 0] as [number, number], run: false },
    walk = (x: number, z: number, run: boolean) => {
      const d = Math.hypot(x - g.x, z - g.z);
      if (d < 0.6) return here;
      turnToward(g, x, z, 2.6);
      return { mv: [(x - g.x) / d, (z - g.z) / d] as [number, number], run };
    },
    eye = lookHere(g);
  if (g.stage === "eye") {
    if (!eye) return fight ? null : here;
    // Out where it can be hurt: a shot, or its own light on a raised blade.
    if (!inLight(g.x, g.y, g.z, goneFrom(g))) return walk(...roundTo(g.x, g.y, g.z, EYE_AT[0] + 9, EYE_AT[2] + 34, goneFrom(g)), true);
    if (fight && !gun && g.beam!.mode !== "burn") return null;
    turnToward(g, eye[0], eye[2], 3.4);
    return here;
  }
  // The light comes before everything else: a fight can wait for shade.
  if (fight && g.burn < 0.35) return null;
  if (eye && gun && Math.hypot(eye[0] - g.x, eye[2] - g.z) < GUN[gun].range * 0.9) {
    turnToward(g, eye[0], eye[2], 3.4);
    return here;
  }
  if (!g.goal || g.stage === "dusk") return here;
  const w = crossing(g, g.goal.x, g.goal.z);
  if (Math.hypot(w.x - g.x, w.z - g.z) < 1) turnToward(g, g.goal.x, g.goal.z, 2.6);
  return w.go ? walk(w.x, w.z, g.stage === "glare") : here;
}

// ——— the stages ———
const heading = (x: number, z: number) => yawTo(x, z, X(0), Z(-20));
function friends(g: Sun, at: [number, number], hold: boolean) {
  for (let i = 0; i < muster(g); i++) {
    const x = X(at[0]) + 2.2 * Math.cos(i * 1.9 + 0.4),
      z = Z(at[1]) + 2.2 * Math.sin(i * 1.9 + 0.4);
    const a = spawn(g, "ally", x, z, { h: heading(x, z), s: "idle", phase: g.save.picks?.water === "caravan" ? 1 + (i % 2) : i === 2 ? 2 : 1 });
    if (hold) a.route = [[x, z]];
  }
}
const patrol = (g: Sun, k: FoeKind, legs: [number, number][], o: Partial<Foe> = {}) => spawn(g, k, X(legs[0][0]), Z(legs[0][1]), { h: Math.PI, route: legs.map(([x, z]) => [X(x), Z(z)] as [number, number]), tag: "w", ...o });
/** Men among the mirrors, walking where the shade is. */
function keepers(g: Sun) {
  patrol(g, "infantry", [[-34, 24], [-52, 18], [-40, 12]]);
  patrol(g, "infantry", [[-37, 16], [-30, 26]]);
  patrol(g, "mirror", [[42, 4], [30, 10], [30, -2]]);
  patrol(g, "infantry", [[34, 8], [46, 2]]);
  patrol(g, "infantry", [[-4, 2], [8, 6], [-14, 4]]);
  patrol(g, "marksman", [[4, -10], [-6, 0]]);
}
const wake = (g: Sun) => {
  g.beam = newBeam("prowl");
  g.beam.z = Z(-20);
  prowl(g);
  event(g, "bolt", EYE_AT, 1, "open");
};
export const FIELD_SCENES: Record<string, Scene> = {
  "mirrors.ridge": {
    enter(g) {
      const [x, z] = RIDGE.start;
      g.mode = "walk";
      g.tod = 0.46;
      put(g, X(x), Z(z), heading(X(x), Z(z)));
      g.beam = newBeam("dark");
      friends(g, [RIDGE.x + 5, RIDGE.z + 3], true);
      for (const [lx, lz, h] of LOOKOUTS) spawn(g, "marksman", X(lx), Z(lz), { h, tag: "post", fromX: h });
      patrol(g, "infantry", [[-30, 55], [24, 58], [50, 48], [24, 58]]);
      patrol(g, "infantry", [[-33, 57], [21, 60], [47, 50], [21, 60]]);
      showCard(g, missionOf("mirrors")!.place, 6);
    },
    step(g, dt) {
      const left = g.foes.filter((f) => foeAlive(f) && f.tag === "post").sort((a, b) => gapTo(g, a) - gapTo(g, b));
      g.goal!.n = LOOKOUTS.length - left.length + " of " + LOOKOUTS.length;
      if (left[0]) Object.assign(g.goal!, { x: left[0].x, z: left[0].z });
      if (!g.props.alarm) {
        // A dead man on the sand says as much as a shout.
        const found = g.foes.some((f) => foeAlive(f) && f.tag === "w" && g.foes.some((o) => o.s === "dead" && o.a > 1.6 && Math.hypot(o.x - f.x, o.z - f.z) < 12));
        if (found || g.foes.some((f) => foeAlive(f) && f.seen)) {
          g.props.alarm = 1;
          event(g, "alarm", [X(0), FLATS.y + 4, Z(50)], 1, "far");
          say(g, "SOLDIER: On the ridge! Turn it! Turn it!");
          // What was still to be said was about doing this quietly.
          g.line = 99;
          for (const f of g.foes) if (foeAlive(f) && f.tag === "w") Object.assign(f, { seen: true, notice: 1, s: "chase", a: 0 });
          wake(g);
        }
      } else if (g.beam!.mode !== "dark") hunt(g, dt);
      if (left.length) return;
      g.props.quietAt ??= g.st;
      if (!g.props.alarm && g.st - g.props.quietAt < 0.1) say(g, "NAHL SEFANE: Four, and not one of them shouted. Now it only knows that it is lonely.");
      if (g.st - g.props.quietAt > (g.props.alarm ? 0.6 : 3)) next(g);
    },
  },
  "mirrors.glare": {
    enter(g, resumed) {
      g.mode = "walk";
      g.tod = 0.52;
      for (const t of TIES) delete g.props[t.id];
      if (resumed) {
        const i = SHADES.length - WAGONS.length,
          [x, z] = SHADES[i];
        put(g, x, z, heading(x, z));
        friends(g, [RIDGE.x + 5, RIDGE.z + 3], true);
      }
      keepers(g);
      if (!g.beam || g.beam.mode === "dark") wake(g);
    },
    step(g, dt) {
      const left = TIES.filter((t) => !g.props[t.id]).sort((a, b) => Math.hypot(X(a.x) - g.x, Z(a.z) - g.z) - Math.hypot(X(b.x) - g.x, Z(b.z) - g.z));
      g.goal!.n = 3 - left.length + " of 3";
      if (left.length) {
        const t = left[0];
        Object.assign(g.goal!, { x: X(t.x), z: Z(t.z) });
        if (Math.hypot(X(t.x) - g.x, Z(t.z) - g.z) < 3.4) g.prompt = { x: X(t.x), y: height(X(t.x), Z(t.z)) + 1.2, z: Z(t.z), t: "Cut the rope", act: "slash" };
      }
      TIES.forEach((t, i) => {
        if (!g.props[t.id] || g.props["loose" + i]) return;
        g.props["loose" + i] = g.time;
        Object.assign(g.beam!, { mode: "wince", t: 0 });
        event(g, "impact", [X(GREAT[i].x), height(X(GREAT[i].x), Z(GREAT[i].z)) + 3, Z(GREAT[i].z)], 1, "mirror");
        say(g, ["NAHL SEFANE: It is blinking! Run, while it can't see!", "NAHL SEFANE: Two. It is squinting now. Move!", "NAHL SEFANE: Three! It can't look away from its own mirrors."][loose(g) - 1], 4);
      });
      hunt(g, dt);
      if (g.phase === "play" && !left.length) {
        g.props.looseAt ??= g.st;
        if (g.st - g.props.looseAt > 3.2) next(g);
      }
    },
  },
  "mirrors.eye": {
    enter(g, resumed) {
      g.mode = "walk";
      g.tod = 0.6;
      TIES.forEach((t, i) => {
        g.props[t.id] = 1;
        g.props["loose" + i] ??= g.time - 9;
      });
      for (let i = 1; i <= EYE.lenses; i++) delete g.props["lens" + i];
      g.props.lens = 0;
      g.beam = newBeam("shut");
      const [x, z] = SHADES[ALL_MIRRORS.length + 2];
      if (resumed) {
        put(g, x, z, heading(x, z));
        g.allies = [];
      }
      g.hp = Math.max(g.hp, 70);
      // They came down while it was looking at you.
      const at: [number, number] = [GREAT[2].x + 7, GREAT[2].z + 12];
      if (!g.allies.some(foeAlive)) friends(g, at, false);
      else
        g.allies.forEach((a, i) => {
          a.route = [];
          if (gapTo(g, a) > 45) Object.assign(a, { x: X(at[0]) + 2 * Math.cos(i * 2), z: Z(at[1]) + 2 * Math.sin(i * 2), y: height(X(at[0]), Z(at[1])) });
        });
      sally(g, 0);
      showCard(g, ["THE EYE", "EVERY MIRROR ON THE FLATS"], 4.5);
    },
    step(g, dt) {
      const b = g.beam!;
      stare(g, dt);
      if (g.phase !== "play") return;
      const open = b.open > 0.4;
      Object.assign(g.goal!, { t: b.lens >= EYE.lenses ? "It is only a tower" : open ? "Break the eye while it is open" : "Stay alive until it opens", x: EYE_AT[0], z: EYE_AT[2], n: b.lens + " of " + EYE.lenses });
      if (b.lens < EYE.lenses) return;
      g.props.outAt ??= g.st;
      if (g.st - g.props.outAt > 2.6) next(g);
    },
  },
  "mirrors.dusk": {
    enter(g) {
      g.mode = "still";
      g.goal!.n = "";
      g.beam ??= newBeam("dark");
      g.beam.mode = "dark";
      g.props.lens = EYE.lenses;
      g.props.outAt = g.time;
      for (const p of g.party) p.lit = false;
      for (const f of g.foes) if (foeAlive(f)) Object.assign(f, { atk: null, g: null, mark: 0, s: "idle", a: 0 });
      for (const a of g.allies) if (a.s !== "dead") Object.assign(a, { atk: null, mark: 0, s: "idle", a: 0, hp: SPECS.ally.hp });
    },
    step(g, dt) {
      g.beam!.on = 0;
      g.tod = 0.6 + 0.135 * smooth(1, 13, g.st);
      g.bars = smooth(0, 1.5, g.st) * 0.8;
      // Whoever is left looks at the dark glass, puts the spear down, and goes home.
      for (const f of g.foes) {
        if (!foeAlive(f)) continue;
        const away = Math.atan2(f.x - X(0), -(f.z - Z(90)));
        f.h = wrap(f.h + clamp(wrap(away - f.h), -1.6 * dt, 1.6 * dt));
        if (g.st > 1.5) [f.x, f.z] = [f.x + Math.sin(f.h) * 1.3 * dt, f.z - Math.cos(f.h) * 1.3 * dt];
      }
      if (g.st > FALL.at + FALL.time && !g.props.ringDown) {
        g.props.ringDown = 1;
        event(g, "quake", [X(0), FLATS.y, Z(TOWER_GATE.z + FALL.out)], 0.8);
      }
      // First the ring coming down, then the mirrors turning to the sky.
      const field = g.st > 7.5,
        cart = cartRun(g.st),
        to: V3 = g.st > 12.5 ? [X(CART.x + CART.dx * cart - 1), FLATS.y + 1.2, Z(CART.z + CART.dz * cart)] : field ? [X(4), FLATS.y + 3, Z(34)] : [EYE_AT[0], EYE_AT[1] - 5 * smooth(1, 4, g.st), EYE_AT[2]],
        k = Math.min(1, dt * (field ? 0.9 : 2));
      for (const p of g.party) {
        p.yaw = wrap(p.yaw + wrap(yawTo(p.x, p.z, to[0], to[2]) - p.yaw) * k);
        p.pitch += (Math.atan2(to[1] - p.y - 1.66, Math.hypot(to[0] - p.x, to[2] - p.z)) - p.pitch) * k;
      }
      if (g.st > 11 && !g.props.taken) {
        g.props.taken = 1;
        event(g, "pickup", [g.x, g.y + 1, g.z], 1, "A piece of the eye");
        showCard(g, ["A PIECE OF THE EYE", "THE LONG NOON FILLS TWICE AS FAST"], 6);
      }
      // Somebody pushes a cart out into the road, and somebody smaller goes ahead of it.
      if (g.st > 14.6 && !g.props.crossed) (g.props.crossed = 1), converse(g, "crossing", 1.4);
      const more = g.save.picks?.witness ? longer(g, 7, "r_witness") : 0;
      g.fade = smooth(26 + more, 28.5 + more, g.st);
      if (g.st > 29 + more) next(g);
    },
  },
};

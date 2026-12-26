/**
 * SUNBOUND: the lessons, and the missions about people. A Blade Without a Master, The Governor's
 * Shadow and The Three Banners. Same shape as sunboundmission.ts: enter a stage, watch it, move on.
 */
import { clamp, smooth, yawTo, type FoeKind } from "../shared/sunbound.ts";
import { BANNERS, BANNER_REACH, LINE, SAEL, SLABS, TERRACE, THAL, TOLL, TOLL_CELLS, YARD, height, ridePoint } from "../shared/sunboundworld.ts";
import { missionOf } from "../shared/sunboundstory.ts";
import type { ChoiceId } from "../shared/sunboundwar.ts";
import { bossPhase } from "./sunboundai.ts";
import { die } from "./sunboundfight.ts";
import { at, echoes, next, put, rideFrom, stepRide, thing, type Scene } from "./sunboundmission.ts";
import { SPECS, converse, byPhone, event, foeAlive, gapTo, nearest, quiet, say, showCard, spawn, standing, type Foe, type Sun } from "./sunboundstate.ts";

// ——— lessons ———
/** What to do, for a phone and for keys. */
const TEACH: Record<string, [string, string]> = {
  walk: ["Left thumb walks. Right thumb looks. Go to the light.", "{move} walks. The mouse looks. Go to the light."],
  across: ["Cut with your wrist, left and then right. Small and quick is enough.", "Flick the mouse left as you click {attack}, then right. The blade goes the way your hand goes."],
  along: ["The bar is its guard. Cut along the bar and the blade slides past.", "The bar is its guard. Flick along the bar as you click and the blade slides past."],
  guard: ["Hold the phone across the line of the blow, and keep it there.", "Hold {guard} before the blow lands."],
  parry: ["This time wait. Bring the guard up just as the blow falls.", "This time wait. Press {guard} just as the blow falls."],
  dodge: ["Red light means no guard will hold. Push the stick aside and press Dodge.", "Red light means no guard will hold. Hold {sides} and press {dodge}."],
  still: ["Hold the phone quite still until the ring closes. Then cut.", "Hold {focus} until the ring closes. Then cut."],
};
const PRAISE = ["Good.", "That is the way of it.", "Again, and it is yours."];
const LIGHTS: [number, number][] = [[-6.5, 2], [6.5, -3]];
/** How many times each lesson has to go right. */
export const LESSON_NEED: Record<string, number> = { walk: 2, across: 2, along: 3, guard: 2, parry: 2, dodge: 2, still: 2 };
function lesson(id: string, set: (g: Sun) => void, count: (g: Sun, fresh: Sun["events"]) => number): Scene {
  return {
    enter(g, resumed) {
      g.mode = "walk";
      g.tod = 0.56;
      if (resumed || g.stage === "walk") {
        put(g, YARD.x, YARD.z + 10, 0, YARD.y);
        g.fade = 1;
      }
      g.foes = [];
      g.lock = 0;
      g.hp = 100;
      for (const k of ["n", "over", "parries", "blocks", "dodged", "left", "right"]) delete g.props[k];
      g.props.from = g.eventId;
      set(g);
      say(g, TEACH[id][byPhone(g) ? 0 : 1], 14);
      if (g.stage === "walk") showCard(g, missionOf("lessons")!.place, 4);
      if (g.stage !== "walk") Object.assign(g.goal!, { x: YARD.x, z: YARD.z - 3 });
    },
    step(g, dt) {
      const from = g.props.from;
      const fresh = g.events.filter((e) => e.id > from);
      g.props.from = g.eventId;
      const n = Math.min(LESSON_NEED[id], count(g, fresh));
      if (n > (g.props.n ?? 0)) event(g, "gate", null, 1, "");
      g.props.n = n;
      g.goal!.n = n + " of " + LESSON_NEED[id];
      // Say it again for anyone who missed it.
      if (g.st > 16 && !g.sub && !g.props.over && Math.floor(g.st / 16) !== Math.floor((g.st - dt) / 16)) say(g, TEACH[id][byPhone(g) ? 0 : 1], 9);
      for (const p of g.party) if (p.y < YARD.y - 6 || Math.hypot(p.x - YARD.x, p.z - YARD.z) > 30) put(p, YARD.x, YARD.z + 10, 0, YARD.y);
      if (n >= LESSON_NEED[id] && !g.props.over) {
        g.props.over = g.st;
        event(g, "lesson");
        if (id === "still") (g.sub = ""), converse(g, "elbow");
        else say(g, PRAISE[at(g, g.stage) % 3], 2.2);
      }
      if (g.props.over && g.st - g.props.over > 1.5 && (id !== "still" || quiet(g))) next(g);
    },
  };
}
const post = (g: Sun, tag: string) => spawn(g, "dummy", YARD.x, YARD.z - 3, { h: Math.PI, s: "idle", tag, y: YARD.y, guardAt: tag === "open" ? 0 : g.time + 9 });
const teacher = (g: Sun, phase: number) => spawn(g, "partner", YARD.x, YARD.z - 4, { h: Math.PI, s: "patrol", y: YARD.y, phase });
const hits = (list: Sun["events"]) => list.filter((e) => e.k === "hit");

// ——— answering with the blade ———
export type Ask = { id: ChoiceId; q: string; a: string; an: string; b: string; bn: string; values: [string, string]; said: [string, string] };
export function ask(g: Sun, c: Ask) {
  if (!g.choice && !g.props.sworn) g.choice = { id: c.id, q: c.q, a: c.a, an: c.an, b: c.b, bn: c.bn, on: 0, sworn: false, at: -9, p: 0 };
  if (g.choice?.sworn) {
    const k = g.choice.on < 0 ? 0 : 1;
    (g.save.picks ??= {})[c.id] = c.values[k];
    // A friend who has never faced this one remembers it the way it went today.
    for (const p of g.party) {
      (p.save.picks ??= {})[c.id] ??= c.values[k];
      p.saves++;
    }
    g.choice = null;
    g.props.sworn = g.st;
    g.props.answer = k;
    say(g, c.said[k], 6);
  }
  return g.props.sworn ? g.st - g.props.sworn : 0;
}
const OATH: Ask = {
  id: "oath", q: "Nahl Sefane kneels. Her blade lies between you.", a: "Return it", an: "The Thalari are your friends. One more of them fights beside you.", b: "Claim the ring", bn: "Yours by right: one more skill point. Fewer will follow you.",
  values: ["return", "claim"], said: ["NAHL SEFANE: Then tomorrow you teach. You are not what they said. There is a tollhouse you should see.", "NAHL SEFANE: Then tomorrow you teach yourself, master of an empty ring. There is a tollhouse. Start there."],
};
const WATER: Ask = {
  id: "water", q: "The keys to nine wells. Someone has to hold them.", a: "The Thalari", an: "They share it. One more Thalari fighter answers your call.", b: "The Iron Caravan", bn: "They sell it, fairly. Their healers follow your banner.",
  values: ["thalari", "caravan"], said: ["Water to the ones who never charged for it.", "Water to the ones who can carry it."],
};
const GARRISON: Ask = {
  id: "garrison", q: "Two hundred of Orune's soldiers have put down their spears.", a: "Let them go home", an: "Some will not want to go. One more fighter beside you.", b: "Make them an example", bn: "Word travels. Throne soldiers lose their footing sooner.",
  values: ["mercy", "fear"], said: ["ORUNE'S SERGEANT: Home. …Which of us still has one? Give me a spear, and point.", "ORUNE'S SERGEANT: Then they will hear of it in every barracks on this world."],
};

// ——— bosses ———
/** The shape every duel shares: an entrance, phases, and what comes after. */
export function duel(g: Sun, k: FoeKind, after: (f: Foe) => void) {
  const f = g.foes.find((q) => q.k === k);
  g.bars = g.st < 4.5 ? 0.8 : Math.max(0, g.bars - 0.02);
  if (!f) return;
  if (g.st < 4.5 && f.hp >= SPECS[k].hp) f.s = "idle";
  else if (!f.seen) {
    f.seen = true;
    f.notice = 1;
    f.s = "chase";
    f.next = g.time + 0.6;
  }
  bossPhase(g, f);
  Object.assign(g.goal!, { x: f.x, z: f.z });
  after(f);
}

// ——— Dray's Toll ———
const tx = (x: number) => TOLL.x + x,
  tz = (z: number) => TOLL.z + z;
const route = (list: [number, number][]) => list.map(([x, z]) => [tx(x), tz(z)] as [number, number]);
/** Who is on duty. Reloading a checkpoint puts them back, less the part of the yard already passed. */
function garrison(g: Sun, stage: string) {
  const i = at(g, stage);
  const post = (k: FoeKind, x: number, z: number, legs: [number, number][], o: Partial<Foe> = {}) => spawn(g, k, tx(x), tz(z), { h: Math.PI, route: route(legs), tag: "t", ...o });
  if (i === 0) {
    post("infantry", -2.5, 33, [[-2.5, 33], [-14, 34]]);
    post("infantry", 2.5, 34, [[2.5, 34], [16, 35]]);
    post("infantry", 44, -16, [[42, -20], [43, 22]]);
  }
  if (i <= 1) post("infantry", 15, 9, [[16, 9], [15, -12], [7, -11], [7, 8]]);
  if (i <= 2) {
    post("infantry", -8, 13, [[-4, 22], [-11, 13], [-12, -7], [1, -7]]);
    post("marksman", -13.5, -16.5, [], { tag: "post", fromX: Math.PI + 0.85, y: TOLL.y + 9 });
    post("castellan", -10, -20, [[-13, -20.5], [3, -20.5]], { tag: "keep", y: TOLL.y + 9 });
  }
}
const inside = (g: Sun) => standing(g).some((p) => Math.abs(p.x - TOLL.x) < 31 && Math.abs(p.z - TOLL.z) < 27);
/** Someone has shouted long enough for the barracks to hear. */
function watchAlarm(g: Sun, dt: number) {
  if (g.props.alarm) return;
  const awake = g.foes.some((f) => foeAlive(f) && f.seen);
  g.props.heard = Math.max(0, (g.props.heard ?? 0) + (awake ? dt : -dt * 2));
  if (g.props.heard > 6) raise(g, 2);
}
function raise(g: Sun, n: number) {
  g.props.alarm = 1;
  event(g, "alarm");
  say(g, "SOLDIER: To the yard! Someone is inside!");
  for (let i = 0; i < n; i++) spawn(g, "infantry", tx(-12.4), tz(-3 + i * 3), { h: Math.PI / 2, seen: true, notice: 1, s: "chase" });
  spawn(g, "warden", tx(-12.4), tz(8), { h: Math.PI / 2, seen: true, notice: 1, s: "chase" });
}
function night(g: Sun, resumed: boolean, x: number, z: number, yaw: number, y = 1e4) {
  g.mode = "walk";
  g.tod = 0.9;
  g.hush = true;
  if (resumed) {
    put(g, tx(x), tz(z), yaw, y);
    for (let i = 0; i < at(g, g.stage) && i < 4; i++) if (i < 2 || g.stage !== "mark") g.props["lamp" + i] = i < 2 ? 1 : 0;
    if (at(g, g.stage) > 1) for (const c of TOLL_CELLS) g.props[c.id] = 1;
    garrison(g, g.stage);
  }
}

// ——— Sael Gate ———
const sx = (x: number) => SAEL.x + x,
  sz = (z: number) => SAEL.z + z;
/** Who came: it depends on what was promised, and to whom. */
export function muster(g: Sun) {
  const p = g.save.picks ?? {};
  // Every friend you bring is one fewer the Thalari need to send.
  return Math.max(2, 4 - g.party.length + (p.oath === "return" ? 1 : 0) + (p.oath === "claim" ? -1 : 0) + (p.water === "thalari" ? 1 : 0) + (p.garrison === "mercy" ? 1 : 0));
}
export type Wave = [FoeKind, number, number][];
const WAVES: { hold: number; guard: Wave; more: [number, Wave][] }[] = [
  { hold: 13, guard: [["infantry", -5, -3], ["infantry", 3, -5], ["infantry", 5, 3]], more: [[0.25, [["infantry", -24, -8], ["infantry", -22, -12]]], [0.6, [["duelist", -24, -10]]]] },
  { hold: 14, guard: [["warden", -3, 5], ["warden", 4, 4], ["marksman", -8, -3]], more: [[0.3, [["infantry", -20, 14], ["marksman", -26, 6]]], [0.65, [["infantry", -22, 10], ["infantry", -18, 16]]]] },
  { hold: 17, guard: [["infantry", 3, 5], ["sentinel", -3, -2]], more: [[0.2, [["infantry", -14, -16], ["infantry", -16, 12]]], [0.5, [["warden", -18, -8], ["marksman", -20, 8]]], [0.8, [["duelist", -16, 2]]]] },
];
export function bring(g: Sun, list: Wave, x: number, z: number, seen: boolean) {
  for (const [k, dx, dz] of list) {
    const f = spawn(g, k, x + dx, z + dz, { h: yawTo(x + dx, z + dz, g.x, g.z), seen, notice: seen ? 1 : 0, s: seen ? "chase" : "patrol", tag: "w" });
    // Half of them have eyes for the banner-bearers rather than you.
    const o = g.allies.filter((a) => foeAlive(a) && a.s !== "broken");
    if (o.length && f.id % 2) f.mark = o[f.id % o.length].id;
  }
}
function bannerScene(i: number): Scene {
  const b = BANNERS[i],
    w = WAVES[i];
  return {
    enter(g, resumed) {
      g.mode = "walk";
      g.tod = 0.34 + i * 0.02;
      g.ride = null;
      g.worm = null;
      for (let k = 0; k < i; k++) g.props["flag" + k] = 1;
      g.props.wall = 1;
      delete g.props.raised;
      g.props.hold = 0;
      g.props.wave = 0;
      g.props.standard = i + 1;
      // Past the last banner, on the way to this one, so its pole isn't the first thing you see.
      const p = BANNERS[i - 1],
        k = p ? 6 / Math.hypot(b.x - p.x, b.z - p.z) : 0;
      const from: [number, number] = p ? [p.x + (b.x - p.x) * k, p.z + (b.z - p.z) * k] : [sx(50), sz(36)];
      if (resumed || !i) {
        put(g, from[0], from[1], yawTo(from[0], from[1], b.x, b.z));
        g.fade = 1;
        g.allies = [];
        for (let k = 0; k < muster(g); k++) spawn(g, "ally", from[0] + 2.4 * Math.cos(k * 1.3 + 0.6), from[1] + 2 + 2.4 * Math.sin(k * 1.3 + 0.6), { h: g.yaw, s: "idle", phase: g.save.picks?.water === "caravan" ? 1 + (k % 2) : k === 2 ? 2 : 1 });
      }
      // Anyone lifted, carried or lost before this banner starts it on their feet.
      for (const a of g.allies) if (a.s !== "dead") Object.assign(a, { hp: SPECS.ally.hp, s: "idle", a: 0, route: [] });
      if (g.save.picks?.water === "caravan" && i) g.hp = 100;
      bring(g, w.guard, b.x, b.z, false);
      // Rifles along the top of the great wall, over the last banner.
      if (i === 2) for (const z of [18, -14]) spawn(g, "marksman", sx(-51), sz(z), { h: Math.PI / 2, y: SAEL.y + 13.2, tag: "post", fromX: Math.PI / 2 });
      if (!i) showCard(g, missionOf("banners")!.place, 6);
    },
    step(g, dt) {
      Object.assign(g.goal!, { x: b.x, z: b.z });
      const n = nearest(g, b.x, b.z),
        d = Math.hypot(n.x - b.x, n.z - b.z);
      const up = g.allies.filter((a) => a.s !== "dead" && a.s !== "broken");
      if (!up.length) return die(g, "No one is left to hold the banner.");
      if (g.props.standard) {
        g.goal!.n = "";
        g.goal!.t = "Cut down the Throne's standard";
        if (g.props["standard" + (i + 1)]) {
          g.props.standard = 0;
          event(g, "banner", [b.x, b.z ? height(b.x, b.z) + 6 : 6, b.z], 1, "down");
          say(g, "Theirs is down. Stay close while they raise yours.");
          for (const a of g.allies) a.route = [[b.x + 3.5 * Math.cos(a.id * 1.7), b.z + 3.5 * Math.sin(a.id * 1.7)]];
        }
        return;
      }
      if (g.props.raised) {
        g.goal!.t = "The banner stands";
        g.goal!.n = "";
        if (g.st - g.props.raised > 2.6) next(g);
        return;
      }
      const near = g.foes.filter((f) => foeAlive(f) && Math.hypot(f.x - b.x, f.z - b.z) < BANNER_REACH).length;
      const held = d < BANNER_REACH;
      g.props.contest = near;
      // You being there raises it; enemies under it stop it; left alone it slips a little.
      if (held && !near) g.props.hold += dt / w.hold;
      else if (!held) g.props.hold = Math.max(0, g.props.hold - dt * 0.02);
      g.goal!.t = near ? "Clear the banner" : held ? "Hold the banner" : "Return to the banner";
      g.goal!.n = Math.round(clamp(g.props.hold, 0, 1) * 100) + "%";
      const m = w.more[g.props.wave];
      // The next wave comes when the last is nearly spent, so standing still never strands you.
      if (m && g.props.hold >= m[0]) {
        g.props.wave++;
        bring(g, m[1], b.x, b.z, true);
        event(g, "alarm", [b.x - 20, height(b.x - 20, b.z) + 2, b.z], 0.5, "far");
      }
      if (g.props.hold >= 1) {
        g.props.raised = g.st;
        g.props["flag" + i] = 1;
        event(g, "banner", [b.x, height(b.x, b.z) + 6, b.z], 1, "up");
      }
    },
    things: (g) => lifts(g),
  };
}
export const lifts = (g: Sun) =>
  g.allies.filter((a) => a.s === "broken" && a.a > 0.8).map((a) =>
    thing(a.x, a.z, "Lift them up", 2.4, () => {
      Object.assign(a, { hp: SPECS.ally.hp * 0.6, s: "idle", a: 0, mark: 0 });
      g.props.lifted = (g.props.lifted ?? 0) + 1;
      event(g, "pickup", [a.x, a.y + 1, a.z], 1, "ally");
    }),
  );

export const MORE: Record<string, Scene> = {
  "lessons.walk": lesson("walk", () => {}, (g) => {
    const i = Math.min(1, g.props.n ?? 0),
      [x, z] = LIGHTS[i];
    Object.assign(g.goal!, { x: YARD.x + x, z: YARD.z + z });
    return (g.props.n ?? 0) + (g.st > 1.2 && standing(g).some((p) => Math.hypot(p.x - YARD.x - x, p.z - YARD.z - z) < 1.7) ? 1 : 0);
  }),
  "lessons.across": lesson("across", (g) => post(g, "open"), (g, e) => {
    if (hits(e).length) {
      const by = g.party.find((p) => p.seat === hits(e)[0].w) ?? g;
      if (/left$/.test(by.lastDir)) g.props.left = 1;
      if (/right$/.test(by.lastDir)) g.props.right = 1;
    }
    return (g.props.left ?? 0) + (g.props.right ?? 0);
  }),
  "lessons.along": lesson("along", (g) => (post(g, "bar").g = 0), (g, e) => {
    const f = g.foes[0];
    const got = hits(e).filter((q) => q.t !== "open").length;
    const n = (g.props.n ?? 0) + got;
    // The bar turns after each good cut: level, upright, slanted.
    if (f && got) f.g = [0, Math.PI / 2, Math.PI / 4][n % 3];
    if (f) f.guardAt = g.time + 9;
    return n;
  }),
  "lessons.guard": lesson("guard", (g) => teacher(g, 1), (g) => (g.props.blocks ?? 0) + (g.props.parries ?? 0)),
  "lessons.parry": lesson("parry", (g) => teacher(g, 1), (g) => g.props.parries ?? 0),
  "lessons.dodge": lesson("dodge", (g) => teacher(g, 2), (g) => g.props.dodged ?? 0),
  "lessons.still": lesson("still", (g) => post(g, "open"), (g, e) => {
    if (e.some((q) => q.k === "charge")) g.props.lit = 1;
    if (!hits(e).length || !g.props.lit) return g.props.n ?? 0;
    g.props.lit = 0;
    return (g.props.n ?? 0) + 1;
  }),

  // ——— A Blade Without a Master ———
  "master.stones": {
    enter(g) {
      g.mode = "walk";
      g.tod = 0.6;
      put(g, -2084, 966, 0.35);
      showCard(g, missionOf("master")!.place, 6);
    },
    step(g) {
      const left = SLABS.filter((s) => !g.props[s.id]),
        s = left[0];
      g.goal!.n = SLABS.length - left.length + " of " + SLABS.length;
      if (s) {
        Object.assign(g.goal!, { x: s.x, z: s.z });
        const n = left.find((q) => gapTo(g, q) < 4);
        if (n) g.prompt = { x: n.x, y: height(n.x, n.z) + 2.2, z: n.z, t: "Cut along the carved line", act: "slash" };
      } else g.props.answered ??= g.st;
      const k = 3 - left.length;
      if (k > (g.props.asked ?? 0)) {
        g.props.asked = k;
        say(g, ["THE STONES: Who taught you?  …Someone who is gone.", "THE STONES: Who do you serve?  …No one, now.", "THE STONES: What do you want?  …To be asked that again, later."][k - 1], 5.5);
      }
      if (g.props.answered && g.st - g.props.answered > 4) next(g);
    },
    things: (g) => echoes(g, ["slab"]),
  },
  "master.circle": {
    enter(g, resumed) {
      g.mode = "walk";
      g.tod = 0.63;
      for (const s of SLABS) g.props[s.id] = 1;
      if (resumed) put(g, THAL.x + 5, THAL.z + 36, -0.15);
      Object.assign(g.goal!, { x: THAL.x, z: THAL.z + 6 });
    },
    step(g) {
      const n = nearest(g, THAL.x, THAL.z);
      if (Math.hypot(n.x - THAL.x, n.z - THAL.z) < 10 && n.y > THAL.y - 0.4) next(g);
    },
  },
  "master.nahl": {
    enter(g, resumed) {
      g.mode = "walk";
      g.tod = 0.65;
      for (const s of SLABS) g.props[s.id] = 1;
      if (resumed) put(g, THAL.x, THAL.z + 9, 0, THAL.y);
      g.hp = 100;
      g.arena = { x: THAL.x, z: THAL.z, r: 13 };
      spawn(g, "nahl", THAL.x, THAL.z - 7, { h: Math.PI, s: "idle", y: THAL.y, tag: "boss", vAt: g.time });
      showCard(g, ["NAHL SEFANE", "BLADE-SPEAKER OF THE THALARI"], 4.5);
    },
    step(g) {
      duel(g, "nahl", (f) => {
        if (!g.props.yield) return;
        g.props.yieldAt ??= g.st;
        f.g = null;
        if (g.st - g.props.yieldAt < 0.1) say(g, "NAHL SEFANE: Enough. …Enough. I have my answer.");
        if (g.st - g.props.yieldAt > 3.4) next(g);
      });
    },
  },
  "master.oath": {
    enter(g, resumed) {
      g.mode = "walk";
      g.tod = 0.66;
      g.props.yield = 1;
      delete g.props.sworn;
      if (resumed) put(g, THAL.x, THAL.z + 2.4, 0, THAL.y);
      let f = g.foes.find((q) => q.k === "nahl");
      f ??= spawn(g, "nahl", THAL.x, THAL.z - 0.4, { h: Math.PI, y: THAL.y });
      Object.assign(f, { s: "broken", span: 1e6, hp: 1, seen: true, notice: 1 });
      g.goal!.n = "";
    },
    step(g) {
      const f = g.foes.find((q) => q.k === "nahl");
      if (f) Object.assign(g.goal!, { x: f.x, z: f.z });
      if (!g.props.talked) (g.props.talked = 1), converse(g, "taught", 0.5);
      if (!g.choice && !g.props.sworn && !quiet(g)) return;
      const t = ask(g, OATH);
      if (t > 6.6 && !g.props.sinks) {
        g.props.sinks = 1;
        event(g, "pickup", [g.x, g.y + 1, g.z], 1, "Sinkstones");
        say(g, "NAHL SEFANE: And carry these. Where one lands, the sand forgets how to hold a man up.", 5);
      }
      if (t > 11) {
        g.props.leaving = 1;
        g.fade = smooth(11, 12.7, t);
      }
      if (t > 13.1) next(g);
    },
  },

  // ——— The Governor's Shadow ———
  "shadow.watch": {
    enter(g) {
      night(g, true, 88, 46, 0);
      g.yaw = yawTo(g.x, g.z, tx(20), tz(0));
      g.drawn = false;
      showCard(g, missionOf("shadow")!.place, 6);
    },
    step(g, dt) {
      Object.assign(g.goal!, { x: tx(28), z: tz(5.5), n: "The broken east wall" });
      watchAlarm(g, dt);
      if (inside(g)) next(g);
    },
  },
  "shadow.cells": {
    enter(g, resumed) {
      night(g, resumed, 28.5, 5.5, -1.2);
      if (resumed) g.drawn = false;
    },
    step(g, dt) {
      const left = TOLL_CELLS.filter((c) => !g.props[c.id]).sort((a, b) => gapTo(g, a) - gapTo(g, b));
      g.goal!.n = 3 - left.length + " of 3";
      watchAlarm(g, dt);
      if (left.length) {
        Object.assign(g.goal!, { x: left[0].x - 1, z: left[0].z });
        if (gapTo(g, left[0]) < 3.6) g.prompt = { x: left[0].x, y: TOLL.y + 1.6, z: left[0].z, t: "Cut the chains", act: "slash" };
      }
      const k = 3 - left.length;
      if (k > (g.props.freed ?? 0)) {
        g.props.freed = k;
        // It drops, and the next one still shut answers with a little light.
        if (left.length) event(g, "cue", [left[0].x - 0.3, TOLL.y + 1.7, left[0].z], 1, "chain");
        // The last of them to speak is Iven, whichever cell was last (sunboundscript.ts).
        if (k < 3) say(g, ["WELL-KEEPER: You're no toll clerk.", "WELL-KEEPER: The wall's open? Then go, go."][k - 1]);
      }
      if (!left.length) next(g);
    },
    things: (g) => echoes(g, ["tally"]),
  },
  "shadow.mark": {
    enter(g, resumed) {
      // Out of the lamplight, with a crate between you and the lookout: time to watch before moving.
      night(g, resumed, 17.5, 7, -0.95);
      if (resumed) g.drawn = false;
    },
    step(g, dt) {
      watchAlarm(g, dt);
      const f = g.foes.find((q) => q.k === "castellan");
      if (f && foeAlive(f)) {
        Object.assign(g.goal!, { x: f.x, z: f.z, n: f.seen ? "" : "From behind, sheathed: one cut" });
        if (f.seen && !g.props.met) {
          g.props.met = 1;
          say(g, "CASTELLAN DRAY: The dead heir. Do you know how much paper you have cost me?");
        }
        return;
      }
      g.props.markAt ??= g.st;
      if (!g.props.met && !g.props.alarm && g.st - g.props.markAt < 0.1) say(g, "Not a sound. The horn is still on its hook.");
      if (g.st - g.props.markAt > 2.2) next(g);
    },
    things: (g) => echoes(g, ["tally"]),
  },
  "shadow.ledger": {
    enter(g, resumed) {
      night(g, resumed, -5, -16, 0, TOLL.y + 9);
      delete g.props.sworn;
      Object.assign(g.goal!, { x: TERRACE.x + 7, z: TERRACE.z - 2.5 });
    },
    step(g, dt) {
      watchAlarm(g, dt);
      if (!g.props.readAt) return;
      const t = g.st - g.props.readAt;
      g.goal!.t = "Answer with the blade";
      // The keys come after the name has had time to land.
      if (t < 12.5) return;
      const s = ask(g, WATER);
      if (s && !g.props.talked) (g.props.talked = 1), converse(g, "signed", 3.6);
      if (s > 3.6 && quiet(g)) next(g);
    },
    things: (g) => [
      ...(g.props.mirage ? [] : [{ x: TERRACE.x - 1.5, y: TOLL.y + TOLL.terrace + 1, z: TERRACE.z - 3.2, t: "Take the Mirage seeds", r: 2, go: () => {
        g.props.mirage = 1;
        event(g, "pickup", [TERRACE.x - 1.5, TOLL.y + 3.2, TERRACE.z - 3.2], 1, "Mirage seeds");
        g.queue.push({ t: g.time + 0.3, s: "Mirage seeds. Throw one, and they will chase what stands up out of it. {throw} throws, {gear} changes." });
      } }]),
      ...(g.props.readAt
        ? []
        : [{ x: TERRACE.x + 7, y: TOLL.y + TOLL.terrace + 1, z: TERRACE.z - 2.5, t: "Read the signed order", r: 2.4, go: () => {
            g.props.readAt = g.st;
            event(g, "echo", [TERRACE.x + 7, TOLL.y + 3.4, TERRACE.z - 2.5], 1, "order");
            ["The Order of the Hollow Sun, to be ended at the signing. All doors to be locked from outside.", "Countersigned, for the Order: I. Orrin.", "Ilsabet. …You taught me to hold a sword."].forEach((s, i) => g.queue.push({ t: g.time + 0.4 + i * 4.4, s }));
          } }]),
    ],
  },
  "shadow.out": {
    enter(g, resumed) {
      const quiet = !g.props.alarm && !resumed;
      night(g, resumed, -5, -16, Math.PI * 0.75, TOLL.y + 9);
      g.goal!.n = "";
      if (!g.props.alarm) {
        // Nobody knew until now: fewer are awake to stop you.
        raise(g, quiet ? 1 : 2);
      }
      spawn(g, "duelist", tx(6), tz(6), { h: Math.PI, seen: true, notice: 1, s: "chase" });
    },
    step(g) {
      const x = tx(96),
        z = tz(30);
      Object.assign(g.goal!, inside(g) ? { x: tx(33), z: tz(5.5) } : { x, z });
      if (g.props.leaving) {
        g.fade = smooth(0, 1.6, g.st - g.props.leaving);
        if (g.st - g.props.leaving > 2) next(g);
      } else if (standing(g).some((p) => Math.hypot(p.x - x, p.z - z) < 14)) {
        g.props.leaving = g.st;
        say(g, "Three free. One dead. One name.", 5);
      }
    },
  },

  // ——— The Three Banners ———
  "banners.saddle": {
    enter(g) {
      rideFrom(g, true, LINE.from, 0.3);
      g.ride!.trust = 0.85;
      showCard(g, ["VEYRA", "THE DEEP SAND, BEFORE DAWN", "71 DAYS AFTER THE FALL OF THE ORDER"], 6);
    },
    step(g, dt) {
      const r = g.ride!;
      if (g.props.wall) {
        // Through the wall: dust, dark, then feet on sand.
        const t = g.st - g.props.wallAt;
        stepRide(g, dt * 0.6, 9999);
        g.fade = smooth(0.5, 1.7, t);
        if (t > 2) next(g);
        return;
      }
      stepRide(g, dt, 9999);
      const p = ridePoint(LINE.s, LINE.gap);
      Object.assign(g.goal!, { x: p.x, z: p.z, n: Math.max(0, Math.round(LINE.s - r.s)) + " m" });
      r.lane = LINE.gap;
      if (g.phase !== "play" || r.s < LINE.s - 30) return;
      const off = Math.abs(r.off - LINE.gap);
      if (off > LINE.half + 6) return die(g, "The wall is thick there. Aim for the red lamps.");
      g.props.wall = 1;
      g.props.wallAt = g.st;
      event(g, "breach", [p.x, height(p.x, p.z) + 4, p.z], 1, "sahrakai");
      event(g, "impact", [p.x, height(p.x, p.z) + 8, p.z], 1, "crash");
      event(g, "roar", null, 1, "sahrakai");
    },
  },
  "banners.first": bannerScene(0),
  "banners.second": bannerScene(1),
  "banners.third": bannerScene(2),
  "banners.marshal": {
    enter(g, resumed) {
      g.mode = "walk";
      g.tod = 0.42;
      g.props.wall = 1;
      for (let k = 0; k < 3; k++) g.props["flag" + k] = 1;
      g.arena = { x: SAEL.x, z: SAEL.z, r: SAEL.arena };
      if (resumed) put(g, sx(10), sz(3), -Math.PI / 2);
      g.hp = 100;
      g.foes = g.foes.filter((f) => !foeAlive(f));
      if (resumed || !g.allies.length) for (let k = 0; k < muster(g); k++) spawn(g, "ally", sx(16), sz(-6 + k * 3), { h: -Math.PI / 2, s: "idle" });
      // They stand round the ring. This one is yours.
      g.allies = g.allies.filter((a) => a.s !== "dead");
      g.allies.forEach((a, k) => Object.assign(a, { s: "idle", a: 0, hp: SPECS.ally.hp, route: [[sx(19 * Math.cos(k * 0.55 - 0.9)), sz(19 * Math.sin(k * 0.55 - 0.9))]] }));
      spawn(g, "marshal", sx(-12), sz(0), { h: Math.PI / 2, s: "idle", tag: "boss" });
      showCard(g, ["MARSHAL CASS ORUNE", "KEEPER OF GATES"], 4.5);
      event(g, "roar", [sx(-12), SAEL.y + 2, sz(0)], 0.6, "marshal");
    },
    step(g) {
      duel(g, "marshal", (f) => {
        if (f.phase === 3 && !g.props.called) {
          g.props.called = 1;
          for (const s of [-1, 1]) {
            const o = spawn(g, "infantry", sx(-17), sz(9 * s), { h: Math.PI / 2, seen: true, notice: 1, s: "chase" });
            o.mark = g.allies[s > 0 ? 0 : g.allies.length - 1]?.id ?? 0;
          }
        }
        if (f.s === "dead" && f.a > 2.8) next(g);
      });
    },
    things: (g) => lifts(g),
  },
  "banners.garrison": {
    enter(g, resumed) {
      g.mode = "walk";
      g.tod = 0.46;
      g.props.wall = 1;
      for (let k = 0; k < 3; k++) g.props["flag" + k] = 1;
      delete g.props.sworn;
      g.foes = g.foes.filter((f) => !foeAlive(f));
      if (resumed) put(g, sx(2), sz(2), -Math.PI / 2);
      if (!g.allies.length) for (let k = 0; k < muster(g); k++) spawn(g, "ally", sx(8), sz(-4 + k * 2.5), { h: -Math.PI / 2, s: "idle" });
      Object.assign(g.goal!, { x: sx(-20), z: sz(0), n: "" });
      say(g, "It is quiet enough to hear the banners.", 3);
    },
    step(g) {
      // First the sergeant finds his own door; then the question.
      if (g.st < 6.8) return;
      const t = ask(g, GARRISON);
      if (t && !g.props.talked) (g.props.talked = 1), converse(g, "doors", 5);
      if (t > 9.4) {
        g.props.leaving = 1;
        g.fade = smooth(9.4, 11.4, t);
      }
      if (t > 11.8) next(g);
    },
  },
};

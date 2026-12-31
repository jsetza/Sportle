/**
 * SUNBOUND, Reenacted: the assault on Orris, as one evening. Seven's gun, the storm, the harbour
 * guns and the landing; the black shore and the port behind it; the capital, its marshal, and the
 * six cities. The battle round all of it runs by itself (sunboundbattle.ts), and what each scene
 * asks for is done by somebody's hands: no clock ever does it for them.
 */
import { clamp, forward, smooth, yawTo, type V3 } from "../shared/sunbound.ts";
import { FRONT, KNOWN, customsAt } from "../shared/sunboundarmy.ts";
import { doorButtons } from "./sunbounddoors.ts";
import { CITIES, CITY, GATE, PORT, SEVEN, skimmerAt } from "../shared/sunboundshore.ts";
import { CLIMBING, DOWN, DRUM, DRUMS, EXTRA, FLY, FORTY, LAST_PASS, LOCK, MOUNTS, RAIDER, SEATED, SHARD, aboard, carried, faceOf, jointAt, ledgerOf, paceAt, raiderAt, shardAt, showing, turnOf, type FlightStage } from "../shared/sunboundfleet.ts";
import { counted, shipsLeft } from "../shared/sunboundoperation.ts";
import { ground } from "../shared/sunboundworld.ts";
import { die, hurt } from "./sunboundfight.ts";
import { anyPressed, next, type Scene } from "./sunboundmission.ts";
import { gather, landed, muster, order, placed, signal, surge, restore, settle, stepArmy, totals, yieldAll, type Order } from "./sunboundbattle.ts";
import { P, aim, close, need, out, put2, type Cut, type Spot } from "./sunboundsaga.ts";
import { ask, duel, type Ask } from "./sunboundscenes.ts";
import { bandOf, heard, holds, once, pullAt, r3, speak, trimmed, turning } from "./sunboundhands.ts";
import { beside, call, cast, dismiss, draft, layDown, post, rouse, stepRanks } from "./sunboundranks.ts";
import { offerCue } from "./sunboundreveal.ts";
import { event, foeAlive, quiet, say, showCard, standing, together, type Foe, type Sun } from "./sunboundstate.ts";
import { machineCuts } from "./sunboundspire.ts";
import { awakeSince, stepWrath, thin, wake } from "./sunboundwrath.ts";
import { RISE } from "../shared/sunboundspire.ts";
import type { Mark } from "./sunboundguns.ts";

const drop = (g: Sun, ...keys: string[]) => { for (const k of keys) delete g.props[k]; };
/** Everybody in the party, and what came of the ships so far, as the ledger wants it. */
const known = (g: Sun) => { g.props.twelve = g.op?.t ?? 0; g.props.passes = g.op?.x ?? 0; g.props.felled = g.op?.f ?? 0; g.props.razed = g.op?.z ?? 0; if (g.op?.c) g.props.scrape = -1; };
/** The army as it stands at this door, the first time anybody asks. */
const field = (g: Sun) => { g.army ??= restore(g.op?.s ?? 7, g.mission + "." + g.stage, g.op?.r); };
/** Something to press while sitting down: there is nothing else in reach. */
function button(g: Sun, t: string, at: V3, go: () => void) {
  g.prompt = { x: at[0], y: at[1], z: at[2], t, act: "interact" };
  if (!anyPressed(g, "interact")) return;
  g.prompt = null;
  go();
}

// ——— in the air ———
/** Where a gun is in this place's cabin: High Orris has the same one, lower and further along. */
const shift = (g: Sun) => (g.mission === "r_crown" ? { y: -SEVEN.deck, z: CITY.dock.z + 8 - SEVEN.z } : { y: 0, z: 0 });
/** Everyone where they sit. Friends take the wings and the tail. */
function seats(g: Sun, at: (seat: number) => { x: number; y: number; z: number } = (n) => MOUNTS[n]) {
  const p = P(g), s = shift(g);
  for (const q of g.party) {
    const m = at(q.seat);
    q.x = p.x + m.x;
    q.y = p.gy + m.y + s.y;
    q.z = p.z + m.z + s.z;
    q.vx = q.vz = q.vy = 0;
    q.floor = true;
  }
}
function sit(g: Sun, gun: boolean) {
  g.mode = "still";
  g.props.seat = 1;
  if (gun) g.props.mount = 1;
  else delete g.props.mount;
  g.arena = null;
  g.hush = false;
  g.fade = 0;
  g.bars = 0;
  for (const p of g.party) (p.armed = false), (p.drawn = false), (p.hp = Math.max(p.hp, 60));
}
/** The gun's own eye: what everything thrown at her is measured from. */
const gunEye = (g: Sun): V3 => { const p = P(g), s = shift(g); return [p.x, p.gy + SEVEN.gun.y + SEATED + s.y, p.z + SEVEN.gun.z + s.z]; };
const from = (g: Sun, q: V3): V3 => { const e = gunEye(g); return [e[0] + q[0], e[1] + q[1], e[2] + q[2]]; };
/** Something in the world outside, where somebody in the cabin has it. */
export const seen = (g: Sun, q: V3): V3 | null => {
  const c = carried(g.mission, g.stage, g.props), p = P(g);
  if (!c) return null;
  const r = aboard(c, q);
  return [p.x + r[0], p.gy + r[1], p.z + r[2]];
};
/** How a clock that waits is kept: it goes no further than `to` until what is asked for is done, and any circling is over first. */
function clock(g: Sun, key: "fly" | "rise", from: number, to: number, ok: boolean, dt: number, home = 3, pace = ok && to - (g.props[key] ?? from) > 5 ? 2.6 : 1) {
  const p = g.props;
  p[key] ??= from;
  // Once it is done there is no reason to make anybody wait for the hour.
  if (p[key] < to) p[key] = r3(Math.min(to, p[key] + dt * pace));
  if (p[key] < to) return false;
  if (!ok) {
    p.wait = r3((p.wait ?? 0) + dt);
    delete p.loose;
    return false;
  }
  if (p.wait) {
    p.loose = r3(Math.max(0, (p.loose ?? 1) - dt / home));
    if (p.loose > 0) return false;
  }
  drop(g, "wait", "loose");
  return true;
}
/** Every stage of the flight begins on its own second, wherever the player comes in. */
const flight = (gun: boolean, more?: (g: Sun, resumed: boolean) => void): Scene["enter"] => (g, resumed) => {
  const s = g.stage as FlightStage;
  sit(g, gun);
  g.tod = 0.79;
  known(g);
  drop(g, "wait", "loose");
  if (resumed || g.props.fly === undefined) {
    g.props.fly = FLY[s][0];
    delete g.props.pace;
    for (const p of g.party) (p.yaw = (s === "land" ? Math.PI : 0) + MOUNTS[p.seat].yaw), (p.pitch = 0);
  }
  more?.(g, resumed);
  seats(g);
};
function fly(g: Sun, ok: boolean, dt: number, home?: number) {
  const s = g.stage as FlightStage, p = g.props, want = paceAt(s, p.fly ?? FLY[s][0], ok);
  // She gathers speed and loses it; the clock never jumps.
  p.pace = r3((p.pace ?? 1) + (want - (p.pace ?? 1)) * Math.min(1, dt * 2.2));
  return clock(g, "fly", FLY[s][0], FLY[s][1], ok, dt, home, p.pace);
}
/** Something flying at her that has to be hit so many times. */
const raider = (g: Sun, i: number, back: number): Mark[] => {
  const p = g.props;
  if (p["ra" + i] === undefined || p["rd" + i] !== undefined) return [];
  const at = from(g, raiderAt(i, Math.max(0, g.st - p["ra" + i] - back)));
  return [{ id: "raider" + i, at, r: 6.5, hit() {
    p["rh" + i] = (p["rh" + i] ?? 0) + 1;
    event(g, "impact", at, 0.4, "hull");
    if (p["rh" + i] >= RAIDER.hits) (p["rd" + i] = r3(g.st)), event(g, "impact", at, 1, "raider");
    return true;
  } }];
};
/** Everything the ship's guns can hit. */
export function flightMarks(g: Sun, back: number): Mark[] {
  const p = g.props;
  if (!p.mount) return [];
  switch (g.mission + "." + g.stage) {
    case "r_drop.contact": {
      if (p.shard !== undefined) return [];
      const d = shardAt(Math.max(0, g.st - back)), at = from(g, [0.03 * d, 0.02 * d, -d]);
      return [{ id: "shard", at, r: SHARD.r + d * 0.05, hit() {
        p.sh = (p.sh ?? 0) + 1;
        event(g, "impact", at, 0.6, "hull");
        if (p.sh >= 2) (p.shard = r3(Math.max(0.01, g.st))), event(g, "impact", at, 1, "shard");
        return true;
      } }];
    }
    case "r_drop.screen": return [...raider(g, 0, back), ...raider(g, 1, back)];
    case "r_crown.climb": return [0, 1, 2].flatMap((i) => raider(g, i, back));
    case "r_drop.breach": {
      const i = p.jn ?? 0, t = Math.max(0, g.st - back);
      if (i >= LOCK.joints || showing(t, p.jc) < 0.25) return [];
      const at = from(g, jointAt(i, t));
      return [{ id: "joint" + i, at, r: 7.5, hit() {
        p.jh = (p.jh ?? 0) + 1;
        event(g, "impact", at, 0.5, "hull");
        if (p.jh >= LOCK.hits) (p.jh = 0), (p.jn = i + 1), (p.jc = turnOf(g.st)), (p["joint" + i] = r3(g.st)), event(g, "impact", at, 1, "joint");
        return true;
      } }];
    }
    case "r_drop.guns":
      return DRUMS.flatMap((d, i) => {
        if (p[d.id] !== undefined) return [];
        const at = seen(g, [d.x, d.y, d.z])!, open = faceOf(i, g.time - back) > 0.25;
        return [{ id: d.id, at, r: DRUM.r, hit() {
          // A closed face only sheds sparks.
          if (!open) return event(g, "impact", at, 0.3, "stone"), true;
          p["dh" + i] = (p["dh" + i] ?? 0) + 1;
          event(g, "impact", at, 0.6, "drumface");
          if (p["dh" + i] === DRUM.crack) event(g, "impact", at, 0.9, "ring");
          if (p["dh" + i] >= DRUM.hits) (p[d.id] = r3(g.st)), event(g, "impact", at, 1, "drum");
          return true;
        } }];
      });
    default: return [];
  }
}

const AIR: Record<string, Scene> = {
  "r_drop.contact": {
    enter: flight(true, (g) => { drop(g, "shard", "sh", "bolt"); delete g.props.scrape; }),
    step(g, dt) {
      const p = g.props, t = g.st;
      seats(g);
      once(g, "called", t > 0.05, () => say(g, "TAVI: Seven! Shoot it!", 3));
      if (p.shard === undefined && t >= SHARD.time) {
        p.shard = -1;
        p.scrape = r3(t);
        if (g.op) g.op.c = 1;
        event(g, "quake", null, 0.8);
        heard(g, "scrape", 0, 2, SEVEN.gun.z);
        speak(g, [[0.7, "MARO: Still got a window. Use it."]]);
      }
      once(g, "gap", (p.shard ?? 0) > 0, () => { p.bolt = r3(t); heard(g, "boltfall", -0.6, 2.4, SEVEN.gun.z - 0.6); g.queue = []; speak(g, [[0.9, "MARO: Good. Now tell me why it's still shaking."]]); });
      if (fly(g, p.shard !== undefined, dt)) next(g);
    },
  },
  "r_drop.screen": {
    enter: flight(true, (g) => { drop(g, "ra0", "ra1", "rd0", "rd1", "rh0", "rh1", "twelve", "named"); if (g.op) g.op.t = 0; }),
    step(g, dt) {
      const p = g.props, t = g.st;
      seats(g);
      once(g, "orders", t > 0.4, () => speak(g, [[0, "COMMAND: All ten flights, cross the line. Take Orris."], [4.4, "TAVI: Seven to first wave. Follow my light."]]));
      if (p.ra0 === undefined && t > 1.6) (p.ra0 = r3(t)), heard(g, "raider", -30, 4, 100);
      if (p.ra1 === undefined && (t > 8 || (p.rd0 !== undefined && t > p.rd0 + 1.5))) (p.ra1 = r3(t)), heard(g, "raider", 30, 14, 100), speak(g, [[0.4, "TAVI: He's on Twelve! Ren!"]]);
      if (!p.twelve && p.ra1 !== undefined) {
        const saved = p.rd1 !== undefined;
        if (saved || t - p.ra1 > LAST_PASS) {
          p.twelve = saved ? 1 : 2;
          if (g.op) g.op.t = p.twelve as 1;
          if (!saved) event(g, "impact", from(g, [-100, 18, -330]), 1, "engine");
          speak(g, [[0.8, saved ? "TWELVE, radio: Seven, I can see your roof. I'm staying right here." : "TWELVE, radio: Taking her down. Tell the others to leave us a gap."]]);
        }
      }
      const clear = p.rd0 !== undefined && p.rd1 !== undefined;
      once(g, "saw", clear, () => (p.named = r3(t + 0.9)));
      if (fly(g, clear && t > (p.named ?? 0) + 2.4, dt)) next(g);
    },
  },
  "r_drop.breach": {
    enter: flight(true, (g) => { drop(g, "jn", "jh", "jc", "joint0", "joint1", "joint2", "taps"); }),
    step(g, dt) {
      const p = g.props, t = g.st, n = p.jn ?? 0;
      seats(g);
      once(g, "lockseen", t > 0.5, () => speak(g, [[0, "TAVI: White joints. When they show, hit them."]]));
      once(g, "heron", n >= 2, () => {
        p.taps = r3(t);
        heard(g, "tapped", 14, 2, 136);
        g.queue = [];
        speak(g, [[1, "ESKA, radio: Two taps. Means I've got you."], [4.4, "TAVI: Make a hole, Seven."]]);
      });
      once(g, "answered", !!p.taps && t > p.taps + 3, () => heard(g, "tapped", 0, 1.4, 133.4, 0.6));
      once(g, "through", n >= 3, () => event(g, "quake", null, 0.4));
      if (fly(g, n >= LOCK.joints && t > (p.taps ?? 0) + 5, dt)) next(g);
    },
  },
  "r_drop.storm": {
    enter: flight(false, (g) => { drop(g, "pull", "mark", "hold", "miss", "wave", "waveAt", "help", "tryAt", "lean"); g.props.jn = 3; }),
    step(g, dt) {
      const p = g.props, t = g.st;
      seats(g);
      p.pull ??= p.mark ??= p.hold ??= p.miss ??= p.wave ??= 0;
      p.band = r3(bandOf(g));
      p.waveAt ??= 3;
      once(g, "folded", t > 0.1, () => heard(g, "gunfold", 0, 1.4, 132));
      once(g, "lost", t > 4.2, () => speak(g, [[0, "MARO: I've lost the ground."], [2.4, "TAVI: You've got an army behind you. Find it."]]));
      once(g, "fortycalls", p.fly > FORTY.hit - 2.6, () => { g.queue = []; say(g, "FORTY, radio: Seven, this is Forty. We're holding at two thou—", 2.7); });
      once(g, "forty", p.fly >= FORTY.hit, () => { g.sub = ""; g.queue = []; p.fortyAt = r3(t); heard(g, "thunder", -300, 120, -900); heard(g, "hushed", 0, 2, 138); });
      // Nobody talks. Then he counts the lights he can see, and has to wait for one of them.
      once(g, "capsules", p.fly > FORTY.clear, () => { g.queue = []; say(g, "MARO: One, two, three, four …", FORTY.last - FORTY.clear + 0.3); });
      once(g, "five", p.fly > FORTY.last + 0.2, () => { g.queue = []; say(g, "MARO: Five. Five out.", 2.2); speak(g, [[3, "TAVI: I was holding my breath for somebody I've never met."]]); });
      const w = t - p.waveAt, was = p.miss, wave = p.wave;
      if (p.wave >= 3) (p.pull = r3(p.pull * Math.exp(-dt * 0.8))), (p.mark = r3(p.mark * Math.exp(-dt * 0.8)));
      else {
        once(g, "sw" + p.wave, w >= 0, () => heard(g, ["gust", "scrapeby", "wake"][p.wave], 20, 6, 120));
        p.pull = r3(w < 0 ? p.pull * Math.exp(-dt * 0.7) : p.help ? p.pull + (p.help - p.pull) * Math.min(1, dt * 1.5) : pullAt(p.wave, w, 0));
        trimmed(g, dt, w, p.wave === 0 ? 1.4 : 2.6, "MARO: I have the weight. Bring the needles together.", p.fly < FORTY.hit - 3 ? "MARO: There. That's our lane." : "");
        // The next is on them as soon as they have her level.
        if (p.wave !== wave && p.wave < 3) p.waveAt = r3(p.waveAt - 2.4);
        // Too far over: something on the outside of her finds out first.
        if (p.miss > was) event(g, "quake", null, 0.45), heard(g, "scrape", p.pull > 0 ? 5 : -5, 3, 140, 0.6);
      }
      p.lean = r3(clamp(p.pull - p.mark, -1, 1));
      if (fly(g, p.wave >= 3, dt)) next(g);
    },
  },
  "r_drop.guns": {
    enter: flight(true, (g, resumed) => {
      drop(g, "drum0", "drum1", "dh0", "dh1", "freed", "lean", "pull", "mark");
      if (resumed || !g.army) (g.army = muster(g.op?.s ?? 7)), order(g.army, "beach");
      // Nobody goes before everybody goes.
      gather(g.army!);
      if (g.op) g.props.passes = g.op.x;
      if (resumed) for (const p of g.party) p.hp = 100;
    }),
    step(g, dt) {
      const p = g.props, t = g.st, n = DRUMS.filter((d) => p[d.id] !== undefined).length;
      seats(g);
      once(g, "unfolded", t > 0.05, () => heard(g, "gunlock", 0, 1.4, 132));
      once(g, "coast", t > 1.6, () => speak(g, [[0, "MARO: There's the coast. There's all of it."], [3.6, "TAVI: Two harbour guns. Hit them when the fire shows."]]));
      if (n && !p.freed) {
        // The third flight has been waiting for exactly this.
        p.freed = r3(g.time);
        speak(g, [[1.2, "MARO: Third flight's coming in under it. Look at them go."], [5.2, "TAVI: Look down, Ren. Those are ours getting through."]]);
      }
      const loop = Math.floor((p.wait ?? 0) / 26);
      if (loop > (p.loops ?? 0)) {
        p.loops = loop;
        // Every pass they are left turning is paid for by somebody else.
        if (p.passes < EXTRA.length) {
          p.passes++;
          if (g.op) g.op.x = p.passes;
          speak(g, [[0.3, `COMMAND: ${EXTRA[p.passes - 1] === 78 ? "Seventy-eight" : "Eighty-four"} is gone. Silence those guns.`]]);
        }
        const harm = g.cinema || g.assist === 2 ? 0 : 17 * (2 - n);
        for (const q of standing(g)) if (harm) hurt(q, harm);
        event(g, "quake", null, 0.7);
        if (standing(g).every((q) => q.hp <= 0)) return die(g, "The harbour guns found Seven.");
      }
      landed(g.army!, ledgerOf(p, p.fly, g.time), p.fly);
      stepArmy(g.army!, dt);
      if (fly(g, n >= 2, dt, 7)) next(g);
    },
  },
  "r_drop.land": {
    enter: flight(false, (g) => {
      drop(g, "bar", "green", "standup");
      field(g);
      gather(g.army!);
      g.props.freed ??= r3(g.time - 40 || -40);
      g.props.drum0 ??= g.props.drum1 ??= -1;
    }),
    step(g, dt) {
      const p = g.props, t = g.st, k = smooth(0.2, 2.8, t), s = SEVEN.bar;
      // The seat runs back on its rails, out of the glass and into the bay.
      // Friends come in by their bubble's own hatch: their slide starts inside the wall, not through it.
      seats(g, (n) => { const m = n ? { x: [0, -2, 2, 0][n], y: SEVEN.deck, z: SEVEN.z - (n < 3 ? 4.6 : -1) } : MOUNTS[0], to = [[0, s.z], [-1.15, s.z + 1.2], [1.15, s.z + 1.2], [0, s.z + 1.6]][n]; return { x: m.x + (to[0] - m.x) * k, y: m.y + (SEVEN.deck - m.y) * k, z: m.z + (to[1] - m.z) * k }; });
      const bar: V3 = [g.x, g.y + 0.9, g.z + 0.4];
      const latch = () => ((p.bar = r3(t)), heard(g, "clip", 0, 3, s.z));
      if (!p.bar && !p.green) {
        if (t > 1.4) button(g, "Lock your harness", bar, latch);
        if (!p.bar && t > (g.cinema ? 3 : 6)) latch();
      }
      once(g, "checks", t > 3.4, () => speak(g, [[0, "TAVI: Check the one beside you. Down the line."], [4, "SOLDIER WITH THE BIRD: Checked."]]));
      const ended = fly(g, !!p.green && !p.bar, dt);
      landed(g.army!, ledgerOf(p, p.fly, g.time), p.fly);
      stepArmy(g.army!, dt);
      once(g, "jets", p.fly > 168, () => heard(g, "jets", 0, 0, SEVEN.z));
      once(g, "foot", p.fly > 180, () => (event(g, "quake", null, 0.9), heard(g, "foot", 6, 0, 137)));
      once(g, "buckles", p.fly > 184, () => heard(g, "buckles", 0, SEVEN.deck, 147));
      if (p.fly < DOWN) return;
      p.standup ??= r3(t);
      if (!p.green && t > p.standup + 0.8) (p.green = r3(t)), heard(g, "green", 0, 4, 140), speak(g, [[0.1, "MARO: Ramp's buried."], [2, "TAVI: Then we go sideways."]]);
      if (p.green && p.bar) {
        const off = () => { p.bar = 0; heard(g, "clip", 0, 3, s.z); };
        button(g, "Release the bar", bar, off);
        if (p.bar && g.cinema && t > p.green + 1.5) off();
      }
      if (ended) next(g);
    },
  },
  "r_drop.exit": {
    enter(g, resumed) {
      ashore(g, resumed, SEVEN.bar.x, SEVEN.bar.z, Math.PI, SEVEN.deck);
      drop(g, "catch0", "catch1", "hatch", "hatchAt", "birdAt", "word");
      g.props.fly = DOWN;
      g.props.drum0 ??= g.props.drum1 ??= -1;
      g.props.freed ??= r3(g.time - 40 || -40);
      beside(g, KNOWN.tavi, "tavi", SEVEN.tavi.x - 0.9, SEVEN.tavi.z + 4.4);
      // The whole shore is standing at its lines, and waits for this one door.
      // Whoever is still on the way up the sand is there by the time this door opens.
      gather(g.army!, true);
    },
    step(g, dt) {
      const p = g.props, a = g.army!;
      stepArmy(a, dt);
      aim(g, p.hatch ? PORT.arch : SEVEN.hatch);
      const tavi = beside(g, KNOWN.tavi, "tavi", 0, SEVEN.tavi.z);
      if (p.hatchAt === undefined) {
        const o = out(g, SEVEN.hatch);
        tavi.route = [[o.x - 1.7, o.z + 2.6]];
        if (p.hatch) {
          // The button lets both catches go, and she drops.
          for (const q of SEVEN.catches) p[q.id] = 1;
          p.hatchAt = r3(g.st);
          heard(g, "hatch", SEVEN.hatch.x, 2, SEVEN.hatch.z);
          event(g, "quake", null, 0.4);
          // The army has one more company in it from here on.
          landed(a, { twelve: 1, forty: true, extra: 0, free: 999, felled: 0 }, 999);
          disembark(g);
        }
        return;
      }
      const t = g.st - p.hatchAt;
      // The first of them are running up the sand when the ground behind the port opens.
      once(g, "rise", t > 1.5, () => { wake(g); offerCue(g, "r_shore.rise"); });
      stepWrath(g, dt, { every: 5, ships: 2, ours: 3.6, runs: 7 });
      if (g.reveal) return;
      // The word. Ren is out of her with everybody else, and nobody has taken a step before now.
      once(g, "word", !!p.rise && t > 1.6, () => { signal(a); heard(g, "allgo", 0, 2, 118); heard(g, "theircharge", 0, 4, 60); event(g, "quake", null, 0.3); });
      once(g, "told", !!p.rise && g.time > p.wake + RISE.up, () => showCard(g, ["STORMSPIRE", "BRING IT DOWN", "The port has the only bomb that will do it"], 4.5));
      once(g, "line", p.rise > 0 && g.st > p.rise + 1.2, () => { call(g, [1, 2, 3], [[4, 118, "infantry"], [-4, 116, "infantry"], ...(together(g) ? [[9, 117, "infantry"] as const] : [])]); speak(g, [[0.4, "TAVI: Down! …Up. Go, go."]]); });
      if (!p.birdAt && (g.events.some((e) => (e.k === "guard" || e.k === "parry" || e.k === "clash") && e.at > g.time - 0.2) || t > 22 || (p.line && g.st > p.line + 1 && !cast(g).length))) {
        p.birdAt = r3(g.st);
        speak(g, [[0.2, "SOLDIER WITH THE BIRD: I'm going. I'm going."]]);
      }
      follow(g, tavi, [[10, 149], [6, 128], [0, 106], [0, 96]]);
      stepRanks(g, 3);
      thin(g);
      if (p.line && t > 3 && standing(g).some((q) => q.z - P(g).z < 101)) {
        // It has begun: whoever goes on from here finds it standing.
        if (g.op) g.op.z = Math.max(1, g.op.z ?? 0);
        next(g);
      }
    },
    things: (g) => doorButtons(g),
  },
};
/** Company Seven, on its feet in the shallows beside her. */
function disembark(g: Sun) {
  const c = g.army!.cos[6];
  c.front = FRONT.customs;
  c.s = 22;
  c.u = 6;
  c.st = 0;
  placed(c);
}

// ——— on foot ———
/** On your own two feet with the issued sabre, on the same field as everyone else. */
export function ashore(g: Sun, resumed: boolean, x: number, z: number, yaw: number, y = 0) {
  g.mode = "walk";
  g.tod = 0.79;
  g.arena = null;
  g.hush = false;
  drop(g, "seat", "mount", "lean", "wait", "loose", "band", "bandAt", "yield", "felled", "calm");
  known(g);
  for (const p of g.party) (p.armed = true), (p.drawn = true);
  field(g);
  if (resumed) {
    put2(g, x, z, yaw, y);
    g.fade = 0.4;
    g.hp = 100;
  }
}
/** Tavi goes ahead along a way, and waits where she can be seen. */
export function follow(g: Sun, f: Foe, way: readonly (readonly [number, number])[]) {
  const p = P(g), near = charge(g, f);
  // The next of them that is still ahead of whoever is with her.
  const list = way.map(([x, z]) => [p.x + x, p.z + z] as [number, number]), me = list.reduce((b, q, i) => (Math.hypot(q[0] - near.x, q[1] - near.z) < Math.hypot(list[b][0] - near.x, list[b][1] - near.z) ? i : b), 0);
  const gap = Math.hypot(f.x - near.x, f.z - near.z);
  // Left behind: she stops where she is, looks back and shows the way. Only when they are really gone does she go and get them.
  g.props.tvWait = gap > (g.props.tvWait ? 7 : 11) ? 1 : 0;
  if (gap > 26) f.route = [[near.x, near.z]];
  else if (g.props.tvWait) (f.route = [[f.x, f.z]]), (f.h = yawTo(f.x, f.z, near.x, near.z));
  else f.route = [list[Math.min(list.length - 1, me + 1)]];
}
/** Whose side somebody is at: they stay with that one until another has been a good deal nearer for a while, or the first is gone. */
export function charge(g: Sun, f: Foe): Sun {
  const all = standing(g), off = (q: Sun) => Math.hypot(q.x - f.x, q.z - f.z), key = "with" + f.tag, p = g.props;
  let mine = all.find((q) => q.seat + 1 === p[key]);
  const best = all.reduce<Sun | undefined>((b, q) => (!b || off(q) < off(b) ? q : b), undefined);
  if (!best) return g;
  if (!mine || (mine !== best && off(mine) > off(best) + 6 && g.time > (p[key + "At"] ?? 0) + 5)) (mine = best), (p[key] = best.seat + 1), (p[key + "At"] = r3(g.time));
  return mine;
}
/** A volley from the wall: a bell, a breath, and then where it falls. Nothing falls on anybody with something solid between them and it. */
const SHELTER: readonly (readonly [number, number, number])[] = [[-11.5, 105.4, 4], [11.5, 105.4, 4], [0, 88, 4.6], [-7.4, 88, 3], [8.6, 78, 2.6], [PORT.right.x, 82, 2]];
function volley(g: Sun, every: number, bell: Spot, hidden: (p: Sun) => boolean) {
  const p = g.props;
  p.volley ??= r3(g.st + 6);
  if (g.st < p.volley) return;
  p.volley = r3(g.st + every);
  p.bellAt = r3(g.st);
  heard(g, "seabell", bell.x, 9, bell.z);
  for (const q of standing(g)) {
    if (hidden(q)) continue;
    const f = forward(q.yaw);
    for (const [k, w] of [[1.5, 0], [6, 2.6], [5, -3.4]]) {
      const x = q.x + f[0] * k - f[2] * w, z = q.z + f[2] * k + f[0] * w;
      g.blasts.push({ id: ++g.foeId, x, z, y: ground(x, z, q.y + 1), r: 2.5, t: 0, done: false });
    }
  }
}
const inShelter = (g: Sun) => (q: Sun) => SHELTER.some(([x, z, r]) => Math.hypot(q.x - P(g).x - x, q.z - P(g).z - z) < r);
const WAY = [[0, 100], [-14, 92], [-17, 82], [-10, 72], [0, 66]] as const, OTHER = [[0, 100], [15, 97], [17, 84], [14, 72], [0, 66]] as const;
/** A ground to be held: seconds of it, stopped by anyone of theirs inside, and lost slowly when nobody is there. */
function holding(g: Sun, at: Spot, r: number, need: number, dt: number) {
  const p = g.props, o = out(g, at), into = (q: { x: number; z: number }) => Math.hypot(q.x - o.x, q.z - o.z) < r,
    foe = g.foes.find((f) => foeAlive(f) && f.s !== "broken" && into(f)), here = standing(g).some(into);
  p.hold ??= 0;
  p.block = foe ? foe.id : 0;
  p.empty = here ? 0 : r3((p.empty ?? 0) + dt);
  if (here && !foe) p.hold = r3(Math.min(need, p.hold + dt));
  else if (!here && p.empty > 3) p.hold = r3(Math.max(0, p.hold - dt * 0.6));
  if (!here && p.empty > 0.8) once(g, "hintHold", true, () => say(g, "TAVI: Ren! Don't leave it empty!"));
  return p.hold >= need;
}
const taken = (g: Sun, n: number, where: string) => { g.props.held = n; g.props.heldAt = r3(g.st); showCard(g, ["BREAKWATER", where, n + " / 3"], 2.4); event(g, "banner", null, 1, "up"); };
const give = (g: Sun, o: Order) => { dismiss(g); order(g.army!, o, true); };

/** Nobody here has seen it come up yet: a stage reached some other way than on foot. */
const p0 = (g: Sun) => g.props.wake === undefined;
const SHORELINE: Record<string, Scene> = {
  "r_shore.beach": {
    enter(g, resumed) {
      ashore(g, resumed, 0, 103, 0);
      drop(g, "volley", "bellAt");
      // Straight here, without the landing: then it comes up now.
      if (!resumed) g.army!.keep[FRONT.customs] = Math.max(g.army!.keep[FRONT.customs], customsAt(108));
      if (!resumed && !g.op?.z) wake(g), offerCue(g, "r_shore.rise");
      else awakeSince(g);
      beside(g, KNOWN.tavi, "tavi", -2.4, 101);
      beside(g, KNOWN.bird, "bird", 2.8, 102);
    },
    step(g, dt) {
      const p = g.props;
      stepArmy(g.army!, dt);
      stepWrath(g, dt, { every: 4.6, ships: 4, ours: 3.4, runs: 7.5 });
      if (g.reveal) return;
      stepRanks(g);
      thin(g);
      aim(g, PORT.standard);
      const tavi = beside(g, KNOWN.tavi, "tavi", 0, 100);
      beside(g, KNOWN.bird, "bird", 2, 101);
      p.wide ??= r3(g.st);
      once(g, "flag", g.st > 0.6, () => {
        heard(g, "seawave", -60, 6, 90);
        speak(g, [[0.4, "TAVI: The bomb's in the port. We take the port, we take that thing down."], [4.6, "TAVI: See the white flag folding in on itself? That's where we go."], [9.5, "TAVI: From here to that wall, stay with me."], [14, "SOLDIER WITH THE BIRD: I thought we'd be taller than them."], [22, "VALECH, on our channel: Let them see who holds the shore."]]);
      });
      // When Three buckles before anybody gets there, the way goes round the other side.
      const three = g.army!.cos[2];
      p.right = three.st === 3 || three.st === 4 ? 1 : 0;
      follow(g, tavi, p.right ? OTHER : WAY);
      volley(g, 11, PORT.customs, inShelter(g));
      if (standing(g).some((q) => q.z - P(g).z < 71 && Math.abs(q.x - P(g).x) < 32)) next(g);
    },
  },
  "r_shore.wall": {
    enter(g, resumed) {
      ashore(g, resumed, 0, 74, 0);
      drop(g, "volley", "bellAt", "standard", "stdAt", "hold", "empty", "block", "shield", "held", "heldAt", "wave1", "wave2", "right");
      dismiss(g, 1);
      if (resumed || p0(g)) awakeSince(g);
      order(g.army!, "wall");
      beside(g, KNOWN.tavi, "tavi", -3, 75);
      beside(g, KNOWN.bird, "bird", 4, 76);
      call(g, [1, 2, 3, 4], [[0, 67, "warden"]]);
    },
    step(g, dt) {
      const p = g.props, t = g.st;
      stepArmy(g.army!, dt);
      stepWrath(g, dt, { every: 5.4, ships: 5, ours: 3.8, runs: 8 });
      stepRanks(g, 2);
      thin(g);
      aim(g, PORT.standard);
      beside(g, KNOWN.tavi, "tavi", -3, 70);
      beside(g, KNOWN.bird, "bird", 3, 72);
      // One, who plants a shield in the mud; and two behind it who have to wait for him.
      once(g, "second", !cast(g).length || cast(g).some((f) => f.hp < 45), () => call(g, [1, 2, 3, 4], [[-4, 62, "infantry"], [4.4, 61, "infantry"]]));
      if (p.second && !p.shield && !cast(g).length) (p.shield = r3(t)), speak(g, [[0.2, "TAVI: Now the iron. Bring it down!"]]);
      if (p.standard && !p.stdAt) {
        p.stdAt = r3(t);
        // Their iron is down: all of them come for it at once.
        surge(g.army!, 1, FRONT.customs, 14, customsAt(76));
        heard(g, "theircharge", 0, 4, 44);
        heard(g, "cloth", PORT.standard.x + 3.4, 6, PORT.standard.z);
        speak(g, [[1.6, "TAVI: Hold it. Until they're standing where we were."]]);
      }
      if (p.stdAt && !p.held) {
        once(g, "wave1", t > p.stdAt + 2.4, () => call(g, [5, 6], [[-3, 50, "infantry"], [3, 48, "infantry"]]));
        once(g, "wave2", (p.hold ?? 0) > 6, () => call(g, [5, 6], [[0, 48, "infantry"], ...(together(g) || g.level === "master" ? [[3, 50, "warden"] as const] : [])]));
        if (holding(g, PORT.standard, PORT.ring, PORT.hold, dt) && !cast(g).length) {
          p.runner = r3(t);
          taken(g, 1, "CUSTOMS WALL HELD");
          give(g, "customs");
        }
      }
      if (p.held && t > p.heldAt + 5.5) next(g);
    },
  },
  "r_shore.port": {
    enter(g, resumed) {
      ashore(g, resumed, 0, 60, 0);
      drop(g, "volley", "bellAt", "standard", "hold", "empty", "block", "heldAt", "skim", "clamp0", "clamp1", "captain", "spin", "spinBy", "pull", "mark", "wave", "waveAt", "miss", "tryAt", "help");
      Object.assign(g.props, { standard: 1, stdAt: -1, held: 1, runner: -1 });
      if (resumed || p0(g)) awakeSince(g);
      beside(g, KNOWN.tavi, "tavi", 2, 58);
      if (g.op) for (const c of g.op.p) (g.props[c === "y" ? "yard" : "battery"] = -1), order(g.army!, c === "y" ? "yard" : "battery");
      if (g.op) g.props.held = 1 + g.op.p.length;
      // The battery's own people have been up there all along.
      if (!g.props.battery) post(g, "slab", [9, 10, 27], [[44, -21, "infantry", { y: PORT.plateau }], [54, -25, "infantry", { y: PORT.plateau }]]), post(g, "captain", [28, 27], [[PORT.captain.x, PORT.captain.z + 4, "duelist", { y: PORT.plateau, hp: 150 }]]);
      speak(g, [[0.6, "TAVI: Two left. The yard's below us, the battery's up those stairs. You pick. I'll be where you are."], [7.2, "SOLDIER WITH THE BIRD: And the tower?"], [9.2, "TAVI: They feed it from both. Cut both, and the rail's ours. The bomb rides in on the rail."]]);
    },
    step(g, dt) {
      const p = g.props, t = g.st, me = P(g), a = g.army!;
      stepArmy(a, dt);
      // Each of the two it is fed from slows it.
      stepWrath(g, dt, { every: 6.4 + (p.yard ? 1.8 : 0) + (p.battery ? 1.8 : 0), ships: 7, ours: 4, runs: 8.5 });
      thin(g);
      const at = (q: Sun) => ({ x: q.x - me.x, z: q.z - me.z }), up = standing(g),
        inYard = up.some((q) => at(q).x < -36 && at(q).z < 37), onTop = up.some((q) => q.y > me.gy + PORT.plateau - 3);
      stepRanks(g, 4);
      const tavi = beside(g, KNOWN.tavi, "tavi", 0, 50);
      tavi.route = [];
      // ——— the yard ———
      if (!p.yard) {
        once(g, "crew", inYard, () => { call(g, [13, 14, 15], [[-68, 4, "infantry"], [-60, 0, "infantry"], [-74, -4, "infantry", { y: 0 }]]); say(g, "MARO, radio: See the grey one on the floor? Two red clamps. I'll drive."); });
        const freed = PORT.clamps.every((c) => p[c.id]);
        if (freed) {
          p.skim ??= 0;
          once(g, "drives", true, () => { heard(g, "skimmer", -68, 1, 13); speak(g, [[0.3, "MARO, radio: Got it. Stay beside it, it's all the wall you've got."]]); });
          const z = skimmerAt(p.skim), beside2 = up.some((q) => Math.hypot(at(q).x - PORT.skimmer.x, at(q).z - z) < 6.5);
          p.beside = beside2 ? 1 : 0;
          if (beside2 && p.skim < 1) p.skim = Math.min(1, Math.round((p.skim + dt / 24) * 1e5) / 1e5);
          once(g, "second2", p.skim > 0.35, () => call(g, [14, 15, 16, 17], [[-72, -11, "warden"], [-63, -10, "infantry"]]));
          if (!p.shutter && p.skim > 0.74) {
            p.shutter = 1;
            p.shutterAt = r3(t);
            heard(g, "shutter", -68, 2, -17);
            event(g, "quake", null, 0.6);
            // Twelve, one way or the other, and the same voice.
            speak(g, [[1, g.op?.t === 2 ? "TWELVE'S PILOT, dripping: Sorry we're late. We walked." : "TWELVE, radio: Sorry we're late. Mind your heads."]]);
          }
          if (p.skim >= 1 && !cast(g).length) {
            p.yard = r3(t);
            if (g.op) g.op.p = (g.op.p + "y") as "y";
            taken(g, (p.held ?? 1) + 1, "FLEET YARD HELD");
            give(g, "yard");
            keep(g);
          }
        }
        // Until the battery is taken it reaches in here every so often.
        if (inYard && !p.battery) volley(g, 13, PORT.battery, (q) => !!p.skim && Math.hypot(at(q).x + 68, at(q).z - skimmerAt(p.skim)) < 5.5);
      }
      // ——— the battery ———
      if (!p.battery) {
        const climbing = up.some((q) => at(q).x > 33 && q.y > me.gy + 4 && !onTop);
        // With the yard's skimmer on the incline there is something to walk behind.
        if (climbing && !p.yard) volley(g, 10, PORT.battery, () => false);
        once(g, "slab", onTop, () => void rouse(g, "slab"));
        once(g, "captain", onTop && up.some((q) => at(q).x > 49), () => {
          const f = rouse(g, "captain")[0];
          if (!f) return;
          p.capId = f.id;
          say(g, "BATTERY CAPTAIN: Not one more step toward that wheel.");
        });
        const cap = g.foes.find((f) => f.id === p.capId);
        if (p.captain && (!cap || !foeAlive(cap)) && p.capDown === undefined) p.capDown = r3(t);
        if (p.spinBy) {
          const s = g.party.find((q) => q.seat + 1 === p.spinBy), o = out(g, { x: PORT.spindle.x - 1.9, z: PORT.spindle.z + 0.6 });
          if (!s || s.down || s.away) delete p.spinBy;
          else {
            [s.x, s.z] = [o.x, o.z];
            s.vx = s.vz = 0;
            p.pull ??= p.mark ??= p.hold ??= p.miss ??= 0;
            p.wave ??= 1;
            p.band = r3(bandOf(g));
            p.waveAt ??= r3(t + 1);
            const w = t - p.waveAt;
            if (p.wave < 3) {
              p.pull = r3(w < 0 ? p.pull * Math.exp(-dt * 0.7) : p.help ? p.pull + (p.help - p.pull) * Math.min(1, dt * 1.5) : pullAt(p.wave, w, 0));
              trimmed(g, dt, w, 2.4, "TAVI: I've got the other end. Bring them level.", "TAVI: It's coming round. It's facing them.", leanOf(s));
              p.turned = r3((p.wave - 1 + clamp(p.hold / 1.5, 0, 1)) / 2);
            } else {
              delete p.spinBy;
              p.turned = 1;
              p.battery = r3(t);
              if (g.op) g.op.p = (g.op.p + "b") as "b";
              taken(g, (p.held ?? 1) + 1, "CLIFF BATTERY HELD");
              give(g, "battery");
              keep(g);
              speak(g, [[1.4, "MARO, radio: They've stopped shooting at us. That's nice. Who did that?"]]);
            }
          }
        }
      }
      aim(g, wanted(g) === "yard" ? PORT.yard : PORT.battery);
      if (p.yard && p.battery && t > Math.max(p.yard, p.battery) + 4 && quiet(g)) next(g);
    },
    things(g) {
      const p = g.props, list = [], high = (q: ReturnType<ReturnType<typeof need>>) => ({ ...q, y: P(g).gy + PORT.plateau + 1.1 });
      if (!p.yard) for (const c of PORT.clamps) if (!p[c.id]) list.push(need(c.x, c.z, "Release the red clamp", 2.6, () => ((p[c.id] = 1), heard(g, "clampOff", c.x, 1.4, c.z)))(g));
      if (!p.battery && p.capDown !== undefined && !p.spinBy) list.push(high(need(PORT.spindle.x - 1.9, PORT.spindle.z + 0.6, "Take the command spindle", 2.4, () => {
        const s = standing(g).sort((a, b) => close({ ...g, x: a.x, z: a.z } as Sun, PORT.spindle) - close({ ...g, x: b.x, z: b.z } as Sun, PORT.spindle))[0] ?? g;
        p.spinBy = s.seat + 1;
      })(g)));
      return list;
    },
  },
  "r_shore.return": {
    enter(g, resumed) {
      ashore(g, resumed, 0, -58, 0, PORT.mid);
      drop(g, "volley", "hold", "empty", "block", "train", "stopped", "push", "mixed", "won", "wonAt", "heldAt", "aboardAt");
      if (resumed || p0(g)) awakeSince(g);
      if (g.op) delete g.op.k, delete g.op.f;
      drop(g, "felled", "lance0", "lance1", "lance2", "lance3");
      Object.assign(g.props, { standard: 1, stdAt: -1, held: 3, runner: -1, yard: -1, battery: -1, shutter: 1, skim: 1, clamp0: 1, clamp1: 1, turned: 1 });
      if (g.op) g.op.p ||= "yb";
      if (g.op && g.op.p.length < 2) g.op.p = "yb";
      if (!resumed) give(g, "rail");
      beside(g, KNOWN.tavi, "tavi", 2, -60);
      beside(g, KNOWN.bird, "bird", -3, -60);
      speak(g, [[0.8, "TAVI: The rail. The bomb goes in under it on that. Thirty seconds, Ren, till ours are dug in."]]);
    },
    step(g, dt) {
      const p = g.props, t = g.st;
      stepArmy(g.army!, dt);
      stepWrath(g, dt, { every: 6.5, ships: 8, ours: 3.8, runs: 8 });
      {
        stepRanks(g, 2);
        thin(g);
        aim(g, PORT.rail);
        beside(g, KNOWN.tavi, "tavi", 2, -66);
        beside(g, KNOWN.bird, "bird", -3, -66);
        // The light comes first, in a perfectly straight line; it arrives with nobody aboard.
        const there = standing(g).some((q) => Math.hypot(q.x - P(g).x - PORT.rail.x, q.z - P(g).z - PORT.rail.z) < 24);
        if (!p.train && there) (p.train = r3(t)), heard(g, "train", 0, 5, -300);
        // It is a thing in the way once it has stopped.
        if (p.train && t > p.train + 7.4) p.stopped ??= 1;
        once(g, "empty1", !!p.train && t > p.train + 8, () => speak(g, [[0, "TAVI: It's empty. …Behind it! They're behind it!"]]));
        once(g, "push", !!p.train && t > p.train + 9.5, () => call(g, [5, 6, 7, 8], [[-6, -88, "warden"], [6, -89, "warden"], [0, -90, "infantry"], ...(together(g) ? [[-9, -86, "infantry"] as const] : [])]));
        once(g, "mixed", !!p.push && (p.hold ?? 0) > 13 && cast(g).length < 2, () => call(g, [5, 6, 7, 8], [[0, -90, "duelist"], [-8, -88, "infantry"], [8, -88, "infantry"], ...(g.party.length > 2 || g.level === "master" ? [[10, -82, "marksman"] as const] : [])]));
        const done = holding(g, PORT.rail, PORT.railRing, PORT.railHold, dt);
        if (!p.mixed || !done || cast(g).length) return;
        // The rail is theirs, and somebody has begun to cheer. Nothing else is given yet: see sunboundspire.ts.
        heard(g, "cheer", 0, 5, -66);
        next(g);
      }
    },
  },
};
/** The port is really won: only once the tower is down. The city begins to climb, and Seven comes round for them. */
export function secured(g: Sun) {
  const p = g.props;
  if (p.won) return;
  p.won = r3(g.st) || 0.001;
  // Whatever button somebody was still hammering at the trigger doesn't put them aboard as well.
  for (const q of g.party) q.press = {};
  give(g, "city");
  speak(g, [[0.5, "MARO, radio: They're taking the whole city up."], [3.6, "TAVI: How high can you get us?"], [5.8, "MARO, radio: Get on."]]);
  offerCue(g, "r_shore.victory");
  // Seven has come round to the captured yard, and her door is open.
  for (const f of g.allies) if (f.tag === "bird") f.route = [];
  p.sevenYard = 1;
  const at = [[-61.6, 14], [-60.2, 15.4], [-61.8, 16.6], [-59.4, 13]] as const;
  g.party.forEach((q, i) => { const o = out(g, { x: at[i][0], z: at[i][1] }); q.x = o.x; q.z = o.z; q.y = ground(o.x, o.z, P(g).gy + 2.5); q.vx = q.vz = 0; q.yaw = -Math.PI / 2; q.pitch = 0.12; });
  const tavi = g.allies.find((f) => f.tag === "tavi");
  if (tavi) { const o = out(g, { x: -63.4, z: 12.4 }); Object.assign(tavi, { x: o.x, z: o.z, y: g.y, route: [[o.x, o.z]] }); }
}
/** Which of the two districts to be led to: the one somebody is already in, or the nearer. */
export function wanted(g: Sun): "yard" | "battery" {
  const p = g.props, x = g.x - P(g).x;
  if (p.yard) return "battery";
  if (p.battery) return "yard";
  if (x < -9) p.picked = 1;
  if (x > 9) p.picked = 2;
  return p.picked === 2 ? "battery" : "yard";
}
/** The people with names are still there when everybody else has gone back to their companies. */
const keep = (g: Sun) => void beside(g, KNOWN.tavi, "tavi", 0, 50);
const leanOf = (s: Sun) => clamp(s.tv.mv[0] || s.phone.mv[0] || (s.cinema ? 0 : phoneLean(s)), -1, 1);
const phoneLean = (s: Sun) => (s.phone.q ? clamp(2 * (s.phone.q[3] * s.phone.q[2] + s.phone.q[0] * s.phone.q[1]) * -1.6, -1, 1) : 0);

// ——— the capital ———
const WITNESS: Ask = {
  id: "witness", q: "Six refusals, and one invitation in your voice.", a: "Broadcast the true record", an: "Every council hears who said no, and who said yes for them. Orris stays taken. It will be argued with.",
  b: "Seal the record", bn: "The six who refused are safe from whoever did this. The Companies' account of today stands.",
  values: ["public", "sealed"], said: ["TAVI: Then everyone's going to know what they gave me to believe.", "TAVI: Then it's you, me, and six people who can't sleep."],
};
const crowned = (g: Sun, resumed: boolean, x: number, z: number, yaw: number) => {
  ashore(g, resumed, x, z, yaw);
  g.tod = 0.84;
  g.props.rise = CLIMBING.on;
};
const HIGH: Record<string, Scene> = {
  "r_crown.climb": {
    enter(g, resumed) {
      field(g);
      if (!resumed) order(g.army!, "city");
      dismiss(g);
      g.allies = [];
      sit(g, true);
      g.tod = 0.82;
      known(g);
      drop(g, "wait", "loose", "ra0", "ra1", "ra2", "rd0", "rd1", "rd2", "rh0", "rh1", "rh2", "wave", "waveAt", "pull", "mark", "hold", "miss", "fist", "locked", "help", "tryAt");
      g.props.rise = 0;
      for (const p of g.party) (p.yaw = 0), (p.pitch = 0.1);
      seats(g);
    },
    step(g, dt) {
      const p = g.props, t = g.st;
      seats(g);
      stepArmy(g.army!, dt);
      once(g, "lift", t > 0.4, () => (heard(g, "jets", 0, -2, 112), speak(g, [[0.4, "MARO: That needle doesn't go any further round."], [4.4, "TAVI: Look down. Three flags."]])));
      if (p.ra0 === undefined && t > 8) (p.ra0 = r3(t)), (p.ra1 = r3(t + 4)), heard(g, "raider", 30, 14, 70), speak(g, [[0.3, "MARO: That tower. That's not a tower."]]);
      if (p.ra2 === undefined && p.rd0 !== undefined && p.rd1 !== undefined) (p.ra2 = r3(t + 0.8)), heard(g, "raider", -30, 14, 70);
      const clear = [0, 1, 2].every((i) => p["rd" + i] !== undefined);
      if (!clear) return void clock(g, "rise", 0, CLIMBING.escorts, false, dt);
      if (p.mount) (delete p.mount), heard(g, "gunfold", 0, -0.8, 99), (p.waveAt = r3(t + 5));
      p.pull ??= p.mark ??= p.hold ??= p.miss ??= 0;
      p.wave ??= 1;
      p.band = r3(bandOf(g));
      if (!p.locked) {
        const w = t - p.waveAt;
        if (p.wave < 3) {
          p.pull = r3(w < 0 ? p.pull * Math.exp(-dt * 0.7) : p.help ? p.pull + (p.help - p.pull) * Math.min(1, dt * 1.5) : pullAt(p.wave, w, 0));
          trimmed(g, dt, w, 2.2, "MARO: I have her. Just touch it level.", "MARO: Alongside. Tavi?");
        } else if (p.rise >= CLIMBING.bridge - 0.1) {
          // The arm goes out, bounces once, and bites. Then it is a matter of a raised fist.
          p.arm ??= r3(t);
          if (!p.fist && t > p.arm + 2.4) (p.fist = r3(t)), heard(g, "armbite", 0, 0, 92);
          if (p.fist) {
            button(g, "Lock the bridge", [g.x, g.y + 1, g.z - 0.8], () => ((p.locked = r3(t)), heard(g, "armlock", 0, 0, 92), event(g, "quake", null, 0.5)));
            if (!p.locked && t > p.fist + (g.cinema ? 1 : 5.5)) {
              if (g.cinema) p.locked = r3(t);
              else (p.wave = 2), (p.waveAt = r3(t + 3)), drop(g, "fist", "arm"), say(g, "MARO: Slipped it. Coming round again.");
            }
          }
        }
        p.lean = r3(clamp((p.pull - p.mark) * 0.8, -1, 1));
      }
      if (clock(g, "rise", 0, p.locked ? CLIMBING.on : CLIMBING.bridge, !!p.locked, dt)) next(g);
    },
  },
  "r_crown.bridge": {
    enter(g, resumed) {
      crowned(g, resumed, 0, 103.4, 0);
      if (!resumed) g.party.forEach((p, i) => { const o = out(g, { x: (i % 2 ? 1 : -1) * (i ? 0.9 : 0), z: 103.4 - i * 0.8 }); p.x = o.x; p.z = o.z; p.y = P(g).gy; p.yaw = 0; });
      // From the gun to the hatch: the length of a blink.
      g.fade = 1;
      give(g, "gate");
      drop(g, "barrier", "arch", "liftAt", "hands0", "hands1", "tries", "archAt");
      g.props.ring0 = GATE.start[0];
      g.props.ring1 = GATE.start[1];
      beside(g, KNOWN.tavi, "tavi", 1.4, 99);
      speak(g, [[0.4, "TAVI: The barrier's jammed. Give me ten seconds under it."]]);
    },
    step(g, dt) {
      const p = g.props, t = g.st;
      stepArmy(g.army!, dt);
      // Packed in under the gatehouse, whoever is touched is a fight already: nobody else need be fetched.
      stepRanks(g, p.barrier ? 0 : 1);
      const tavi = beside(g, KNOWN.tavi, "tavi", 0, 80);
      if (!p.barrier) {
        aim(g, CITY.barrier);
        const o = out(g, { x: 0, z: CITY.barrier.z + 1.3 });
        tavi.route = [[o.x, o.z]];
        once(g, "firstguard", standing(g).some((q) => q.z - P(g).z < 84), () => call(g, [33, 34], [[-2, 63, "infantry"], [2.4, 64, "infantry"], ...(together(g) ? [[0, 62, "warden"] as const] : [])]));
        if (Math.hypot(tavi.x - o.x, tavi.z - o.z) < 2.4 && p.firstguard) p.liftAt = r3((p.liftAt ?? 0) + dt);
        if ((p.liftAt ?? 0) > 8 && !cast(g).length) (p.barrier = 1), (p.barrierAt = r3(t)), heard(g, "barrier", 0, 2, CITY.barrier.z), say(g, "TAVI: It's up! Under, under!");
        return;
      }
      tavi.route = [];
      once(g, "gatehouse", standing(g).some((q) => q.z - P(g).z < 52), () => { call(g, [34, 35], [[-5, 35, "infantry"], [5, 35, "duelist"]]); say(g, "TAVI: Two wheels. Match the raised ticks and that arch comes down."); });
      aim(g, CITY.gate);
      turning(g, CITY.wheels, GATE.meet, GATE.stops);
      const met = [0, 1].every((i) => p["ring" + i] === GATE.meet[i] && !p["hands" + i]);
      if (met && !p.arch) {
        p.arch = 1;
        p.archAt = r3(t);
        heard(g, "archfall", 0, 4, CITY.gate.z);
        event(g, "quake", null, 0.8);
        give(g, "plaza");
        keep(g);
        speak(g, [[1.4, "TAVI: You've let us in. All of us."]]);
      }
      if (p.arch && t > p.archAt + 3.5 && standing(g).some((q) => q.z - P(g).z < 24)) next(g);
    },
    things: (g) => (g.props.barrier && !g.props.arch && !cast(g).length ? holds(g, CITY.wheels, GATE.meet, GATE.start, "the gate wheel") : []),
  },
  "r_crown.square": {
    enter(g, resumed) {
      crowned(g, resumed, 0, 20, 0);
      Object.assign(g.props, { barrier: 1, arch: 1, archAt: g.props.archAt ?? -9 });
      drop(g, "std0", "std1", "drain", "guard0", "guard1", "voice", "flags", "oneflag");
      beside(g, KNOWN.tavi, "tavi", 2, 19);
    },
    step(g, dt) {
      const p = g.props, t = g.st;
      stepArmy(g.army!, dt);
      stepRanks(g, 3);
      beside(g, KNOWN.tavi, "tavi", 2, 16).route = [];
      const left = CITY.standards.filter((s) => !p[s.id]);
      aim(g, left[0] ?? CITY.seal);
      once(g, "flags", t > 0.6 && t < 5, () => say(g, "TAVI: Now the iron. Bring it down!", 4));
      left.forEach((s) => { if (close(g, s) < 3.4) { const o = out(g, s); g.prompt = { x: o.x, y: P(g).gy + 1.5, z: o.z, t: "Cut the flagpole", act: "slash" }; } });
      if (left.length === 1) once(g, "oneflag", true, () => say(g, "TAVI: That one's done. Who's next?", 4));
      once(g, "voice", t > 7, () => { heard(g, "relayvoice", CITY.relay.x, 3, CITY.relay.z); speak(g, [[0.4, "YOUR VOICE, from the guard relay: I stood before the six councils. Each asked us to come."], [6.4, "Tavi. When was I supposed to have done that?"], [10.4, "TAVI: …Before we sailed."]]); });
      CITY.standards.forEach((s, i) => once(g, "guard" + i, close(g, s) < 14, () => call(g, [33, 34, 35, 36], [[s.x - 2.4, s.z - 2, i ? "warden" : "infantry"], [s.x + 2.2, s.z - 1.4, "infantry"], ...(together(g) ? [[s.x, s.z - 3.6, "infantry"] as const] : [])])));
      if (left.length || p.drain) {
        if (p.drain && t > p.drain + 6 && quiet(g)) next(g);
        return;
      }
      p.drain = r3(t);
      heard(g, "drain", 0, 0, -20);
      speak(g, [[1, "TAVI: That's the last of their iron. The stairs are open."]]);
    },
  },
  "r_crown.marshal": {
    enter(g, resumed) {
      crowned(g, true, 0, -4, 0);
      void resumed;
      dismiss(g);
      Object.assign(g.props, { barrier: 1, arch: 1, archAt: -9, std0: 1, std1: 1, drain: -9 });
      drop(g, "phase2", "phase3", "yieldAt", "tilt", "rush", "silent", "sealAt");
      g.fade = 0.5;
      g.arena = { ...out(g, CITY.arena), r: CITY.arena.r };
      const o = out(g, { x: 0, z: -24 });
      const f = draft(g, 1, [], [[0, -24, "valech", { s: "idle", seen: false, notice: 0, tag: "boss" }]])[0];
      Object.assign(f, { x: o.x, z: o.z, h: Math.PI });
      if (f.man >= 0) g.army!.held.delete(f.man);
      f.man = KNOWN.valech;
      g.army!.held.set(KNOWN.valech, 1);
      showCard(g, ["EDRIN VALECH", "MARSHAL OF THE CROWN OF IRON"], 4);
      speak(g, [[0.6, "VALECH: Which council spoke first?"], [3, "I don't know."], [4.8, "VALECH: I was in that room."]]);
      const tavi = beside(g, KNOWN.tavi, "tavi", 13, 2), q = out(g, { x: 14, z: 1 });
      Object.assign(tavi, { x: q.x, z: q.z, route: [[q.x, q.z]] });
    },
    step(g, dt) {
      const p = g.props, t = g.st;
      if (!p.silent) stepArmy(g.army!, dt);
      const tavi = g.allies.find((f) => f.tag === "tavi");
      if (tavi) (tavi.mark = 0), (tavi.hp = 90);
      duel(g, "valech", (f) => {
        if (f.phase >= 2 && !p.tilt) {
          p.tilt = r3(t);
          p.rush = r3(t + 3.4);
          event(g, "quake", null, 1);
          heard(g, "engineburst", 40, -20, 0);
        }
        // An ally finds the seal he dropped, and sends it over the stones.
        if (f.phase >= 2 && !p.sealAt && t > p.tilt + 6) (p.sealAt = r3(t)), heard(g, "sealslide", 8, 0, -20);
        if (f.phase >= 3 && !p.silent) {
          p.silent = r3(t);
          delete p.rush;
          heard(g, "enginedie", 40, -20, 0);
          for (const c of g.army!.cos) if (c.front === FRONT.city) c.st = 5;
        }
        // The deck throws its loose stone in lanes, and one of them is left clear.
        if (p.rush && t > p.rush && f.phase === 2) {
          p.rush = r3(t + (g.level === "story" ? 17 : 12));
          const o = out(g, CITY.arena), along = yawTo(f.x, f.z, g.x, g.z), clear = (g.foeId % 3) - 1;
          p.lane = clear;
          for (let lane = -1; lane <= 1; lane++) if (lane !== clear) for (let k = -2; k <= 2; k++) {
            const x = g.x + Math.cos(along) * lane * 5 + Math.sin(along) * k * 4.4, z = g.z + Math.sin(along) * lane * 5 - Math.cos(along) * k * 4.4;
            if (Math.hypot(x - o.x, z - o.z) < CITY.arena.r) g.blasts.push({ id: ++g.foeId, x, z, y: g.y, r: 2.5, t: -0.12 * (k + 2), done: false });
          }
          if (!p.hintLane) (p.hintLane = 1), say(g, "TAVI: The floor! There's a lane, stay in it!");
        }
      });
      if (!p.yield) return;
      const f = g.foes.find((q) => q.k === "valech");
      once(g, "yieldAt", true, () => { p.yieldAt = r3(t); g.queue = []; if (f) heard(g, "ceramic", f.x - P(g).x, 1.2, f.z - P(g).z); speak(g, [[2.2, "VALECH: Enough. …Enough. Don't make them do any more."]]); });
      if (t > p.yieldAt + 6 && quiet(g)) next(g);
    },
  },
  "r_crown.claim": {
    enter(g, resumed) {
      crowned(g, resumed, 0, -14, 0);
      calmed(g);
      Object.assign(g.props, { tilt: -9, silent: -9, sealAt: g.props.sealAt ?? -9 });
      drop(g, "sealed", "slot", "push", "rises", "cities", "cityAt", "took");
      defeated(g);
      beside(g, KNOWN.tavi, "tavi", -3.4, -30).route = [[out(g, { x: -3.2, z: -34 }).x, out(g, { x: -3.2, z: -34 }).z]];
    },
    step(g, dt) {
      const p = g.props, t = g.st;
      stepArmy(g.army!, dt);
      aim(g, p.sealed ? CITY.column : CITY.seal);
      const tavi = beside(g, KNOWN.tavi, "tavi", -3.2, -34);
      tavi.h = Math.PI / 2;
      if (p.push && !p.rises && t > p.push + 2.6) {
        p.rises = r3(t);
        p.cities = 0;
        p.cityAt = r3(t + 8);
        heard(g, "column", 0, 3, CITY.column.z);
        speak(g, [[3.6, "VALECH, on the open channel: All stations. This is Valech. Lower the iron."]]);
      }
      if (p.rises && p.cities < 6 && t > p.cityAt) {
        const c = CITIES[p.cities];
        heard(g, "citybell" + p.cities, Math.sin(c.a) * 60, 6, -20 - Math.cos(c.a) * 60);
        p["city" + p.cities] = r3(t);
        p.cities++;
        if (g.op) g.op.n = p.cities;
        event(g, "banner", null, 0.4, "city");
        // The one that has to answer from the coast takes its time about it.
        p.cityAt = r3(t + (p.cities === 5 ? 7.5 : 3));
        if (p.cities === 6) say(g, "SIXTH CITY, a tired voice: Received. We're putting them down.", 4.4);
        else say(g, c.name.toUpperCase() + ", on the open channel: " + ["Brine. Lowering.", "Leth hears you, Marshal.", "Old Stair. It's done.", "Coil. Coil. Yes.", "Varo. We've stopped."][p.cities - 1], 2.6);
        // The fighting stops one direction at a time.
        const fronts = [[21, 22, 23, 24, 25, 26], [27, 28, 29, 30, 31, 32], [33, 34, 35, 36], [37, 38, 39, 40], [13, 14, 15, 16, 17, 18, 19, 20], []][p.cities - 1];
        yieldAll(g.army!, 1, fronts);
      }
      if (p.cities === 6 && !p.took && t > p.city5 + 4.6) {
        p.took = r3(t);
        layDown(g);
        order(g.army!, "surrender");
        conquered(g);
        offerCue(g, "r_crown.victory");
      }
      if (p.took && t > p.took + 1.5) next(g);
    },
    things(g) {
      const p = g.props;
      if (!p.sealed) return [need(CITY.seal.x, CITY.seal.z, "Take the command seal", 2.6, () => ((p.sealed = r3(g.st)), heard(g, "sealtake", 0, 0.4, CITY.seal.z)))(g)];
      if (!p.slot) return [need(CITY.column.x, CITY.column.z + 1.9, "Plant the fleet seal", 2.6, () => ((p.slot = r3(g.st)), heard(g, "sealslot", 0, 1.2, CITY.column.z), speak(g, [[0.2, "TAVI: Both handles. On me."]])))(g)];
      return p.push || g.st < p.slot + 0.8 ? [] : [need(CITY.handles[1].x + 0.8, CITY.handles[1].z, "Push the handle", 3.4, () => ((p.push = r3(g.st)), heard(g, "gears", 0, 0, CITY.column.z)))(g)];
    },
  },
  "r_crown.record": {
    enter(g, resumed) {
      crowned(g, resumed, 0, -26, 0);
      calmed(g);
      settledDown(g);
      Object.assign(g.props, { rises: -9, cities: 6, took: -9 });
      drop(g, "sworn", "answer", "asking", "receipt", "crowd");
      defeated(g);
      const o = out(g, { x: 2.1, z: -29.6 });
      beside(g, KNOWN.tavi, "tavi", 2.1, -29.6).route = [[o.x, o.z]];
      speak(g, [[1, "YOUR VOICE, from the column: Each asked us to come."], [5.6, "That's a witness exercise. I was twelve."], [9.4, "TAVI: They played us your voice before we left."], [12.6, "You were sitting right behind me."], [15.4, "TAVI: I thought you knew."]]);
    },
    step(g, dt) {
      const p = g.props, t = g.st, tavi = beside(g, KNOWN.tavi, "tavi", 2.1, -29.6);
      stepArmy(g.army!, dt);
      aim(g, CITY.column);
      tavi.h = yawTo(tavi.x, tavi.z, g.x, g.z);
      // The same small cough, twice, exactly as far apart.
      once(g, "cough1", t > 3.4, () => heard(g, "throat", 0, 2, CITY.column.z));
      once(g, "cough2", t > 4.6, () => heard(g, "throat", 0, 2, CITY.column.z));
      once(g, "receipt", t > 10.6, () => ((p.receipt = r3(t)), heard(g, "paper", 2, 1.3, -29.6)));
      if (t < 17.5) return;
      const s = ask(g, WITNESS);
      if (!s) return;
      const open2 = leader(g).save.picks?.witness === "public";
      once(g, "crowd", s > 4.5, () => { p.crowd = open2 ? 1 : 2; heard(g, open2 ? "crowdvote" : "crowdwait", 0, 1, 10); speak(g, open2 ? [[0.6, "A WOMAN BY THE ARCH: Then ask us again. Ask us now. Out loud."], [5, "TAVI: They want a vote. We've been here nine hours."]] : [[0.6, "A WOMAN BY THE ARCH: Quiet. They're going to say something."], [5, "I haven't got anything to say to them."]]); });
      if (s > 13 && quiet(g)) next(g);
    },
  },
  "r_crown.passage": {
    enter(g, resumed) {
      crowned(g, resumed, 6, -34, 0.9);
      calmed(g);
      settledDown(g);
      Object.assign(g.props, { rises: -9, cities: 6, took: -9, receipt: -9, heronAt: r3(g.st || 0.01) });
      drop(g, "sabre", "off");
      beside(g, KNOWN.tavi, "tavi", 3, -34).route = [];
      g.props.crowd ??= leader(g).save.picks?.witness === "sealed" ? 2 : 1;
      speak(g, [[0.8, "TAVI: I'm staying. Somebody has to. Maro's keeping Seven."], [5, "ESKA: You've got your crossing."], [8, "What did we just buy it with?"]]);
    },
    step(g, dt) {
      stepArmy(g.army!, dt);
      aim(g, CITY.heron);
      if (g.props.off && g.st > g.props.off + 1) next(g);
    },
    things: (g) => (g.props.off ? [] : g.props.sabre ? [need(CITY.heron.x + 6, CITY.heron.z, "Board the Pale Heron", 3.6, () => ((g.props.off = r3(g.st)), offerCue(g, "r_crown.launch")))(g)]
      : [need(CITY.heron.x, CITY.heron.z + 2.4, "Give back the boarding sabre", 3, () => { g.props.sabre = r3(g.st); g.armed = false; g.drawn = false; heard(g, "clip", CITY.heron.x, 1, CITY.heron.z); })(g)]),
  },
};
const leader = (g: Sun) => g.party[0];
const calmed = (g: Sun) => { Object.assign(g.props, { barrier: 1, arch: 1, archAt: -9, std0: 1, std1: 1, drain: -9 }); g.arena = null; g.foes = g.foes.filter((f) => f.k === "valech"); };
/** He is still there, on one knee, without the white shoulder. */
function defeated(g: Sun) {
  let f = g.foes.find((q) => q.k === "valech");
  if (!f) {
    f = draft(g, 1, [], [[-7, -26, "valech"]])[0];
    if (f.man >= 0 && f.man !== KNOWN.valech) g.army!.held.delete(f.man);
  }
  Object.assign(f, { s: "broken", span: 1e6, hp: 1, seen: true, notice: 1, tag: "boss", phase: 3, man: KNOWN.valech });
  g.props.yield = 1;
}
const settledDown = (g: Sun) => { if (g.army!.cos.some((c) => c.side && c.st !== 6 && c.st !== 7)) order(g.army!, "surrender"); };
/** It is theirs now, and it stays theirs. Written down before anything else is decided. */
function conquered(g: Sun) {
  const op = g.op, a = g.army!;
  if (!op) return;
  settle(a, KNOWN.valech, 2);
  op.n = 6;
  op.o = 1;
  op.p = op.p.length === 2 ? op.p : "yb";
  op.a = counted(totals(a));
  const kept = { ...op };
  delete kept.r;
  for (const p of g.party) if (p.save.c === "reenacted") (p.save.war = { ...kept, a: [...op.a] }), p.saves++;
  g.props.ships = shipsLeft(op);
}
/** Things to be cut in these three missions. */
export function assaultCuts(g: Sun): Cut[] {
  if (g.spire && g.stage.startsWith("spire")) return machineCuts(g);
  const p = P(g), at = (q: Spot & { id: string }, y: number, r: number, line: number | null = null, half = 0): Cut => ({ id: q.id, x: p.x + q.x, z: p.z + q.z, y: p.gy + y, half, r, line });
  if (g.mission === "r_shore" && g.stage === "wall" && g.props.shield && !g.props.standard) return [at({ id: "standard", x: PORT.standard.x + 3.4, z: PORT.standard.z }, ground(p.x + 3.4, p.z + PORT.standard.z, 9) - p.gy, 1.3)];
  if (g.stage === "square") return CITY.standards.filter((s) => !g.props[s.id]).map((s) => at(s, 0, 1.3));
  return [];
}
export const ASSAULT: Record<string, Scene> = { ...AIR, ...SHORELINE, ...HIGH };

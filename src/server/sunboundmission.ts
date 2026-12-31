/**
 * SUNBOUND: what happens, in order. Each stage sets its scene when entered, watches for its end,
 * and hands over to the next. Riding the Sahrakai and driving the Drift Sled live here too.
 */
import { NEUTRAL, TUNING as C, clamp, forward, rightOf, smooth, wrap, yawTo, type V3 } from "../shared/sunbound.ts";
import { leanOf } from "../shared/sunboundblade.ts";
import {
  DISCS, ECHOES, GUNS, JUGS, OBSTACLES, PYLONS, RAVINE, RIDE, RIDE_ROCKS, SLED_START, STORM, SUPPLIES, TEMPLE, WRECK, YARD, courseOf, finaleSpine, ground, height, ridePoint, siteAt, trailSpine, SADDLE, collide, goneFrom, onBack,
} from "../shared/sunboundworld.ts";
import { FLOWS, campaignOf, checkpointFor, missionOf, stageOf, unlocked } from "../shared/sunboundstory.ts";
import { die, hurt, rise } from "./sunboundfight.ts";
import { refill } from "./sunboundguns.ts";
import { bossPhase } from "./sunboundai.ts";
import { MORE } from "./sunboundscenes.ts";
import { FIELD_SCENES } from "./sunboundlight.ts";
import { SAGA, stepSaga } from "./sunboundsaga.ts";
import { AFTER_SCENES } from "./sunboundafter.ts";
import { OCCUPATION } from "./sunboundoccupation.ts";
import { ASSAULT } from "./sunboundassault.ts";
import { SPIRE_SCENES } from "./sunboundspire.ts";
import { written } from "./sunboundbattle.ts";
import { newOperation, type Operation } from "../shared/sunboundoperation.ts";
import { FELLED } from "../shared/sunboundfleet.ts";
import { callbacks } from "./sunboundcallbacks.ts";
import { offerReveal } from "./sunboundreveal.ts";
import { fallen, gather, lift } from "./sunboundparty.ts";
import { steadied } from "./sunboundthumb.ts";
import { echoLines, stageLines } from "../shared/sunboundscript.ts";
import { SPECS, converse, byPhone, event, foeAlive, gapTo, leadOf, nearest, quiet, pressed, random, say, showCard, spawn, standing, together, type Sun } from "./sunboundstate.ts";

export const put = (g: Sun, x: number, z: number, yaw: number, y = 1e4) => {
  g.x = x;
  g.z = z;
  g.y = ground(x, z, y);
  g.vx = g.vy = g.vz = 0;
  g.yaw = yaw;
  g.pitch = 0;
  g.floor = true;
  g.dodge = null;
};
const order = (g: Sun) => missionOf(g.mission)!.stages.map((s) => s.id);
export const at = (g: Sun, s: string) => order(g).indexOf(s);
export function startMission(g: Sun, m: string, s?: string) {
  const def = missionOf(m);
  if (!def) throw Error("No such mission");
  if (!unlocked(g.save, m)) throw Error("Finish the mission before this one first");
  g.mission = m;
  g.run = s && g.save.at?.m === m ? g.save.at.t : 0;
  g.deaths = s && g.save.at?.m === m ? g.save.at.d : 0;
  g.phase = "play";
  g.paused = g.lost = false;
  g.props = {};
  g.army = null;
  g.wrath = null;
  g.op = assault(m) ? operationFor(g, m, !!s) : null;
  resume(g, s ? checkpointFor(m, s) : def.stages[0].id);
}
/** The three missions that are one assault on Orris, and the state of it they hand on to each other. */
const assault = (m: string) => m === "r_drop" || m === "r_shore" || m === "r_crown";
function operationFor(g: Sun, m: string, back: boolean): Operation {
  const at = g.save.at;
  // Where it was left; straight on from the mission before; as it once went; or a new day.
  if (back && at?.m === m && at.o) return { ...at.o };
  if (m !== "r_drop" && g.op && !(m === "r_shore" ? g.op.p : g.op.p.length < 2)) return g.op;
  const was = g.save.war;
  if (m !== "r_drop" && was) return { ...was, p: m === "r_shore" ? "" : was.p, n: 0, o: 0, a: undefined, r: undefined, ...(m === "r_shore" ? { z: undefined, k: undefined, f: undefined } : {}) };
  return { ...newOperation(Math.floor(random(g) * 0xffffffff)), t: m === "r_drop" ? 0 : 1, p: m === "r_crown" ? "yb" : "", ...(m === "r_crown" ? { f: FELLED.length } : {}) };
}
/** Begin at a checkpoint: a clean slate, then the stage's own scene. */
export function resume(g: Sun, s: string) {
  g.phase = "play";
  g.paused = false;
  g.foes = [];
  g.allies = [];
  g.choice = null;
  g.arena = null;
  g.hush = false;
  for (const p of g.party) {
    p.riposte = -9;
    p.press = {};
    p.hp = C.health;
    p.sta = C.stamina;
    p.focus = p.stun = p.slow = p.stop = p.down = p.burn = 0;
    p.lit = false;
    p.cool = [0, 0, 0];
    p.swing = p.dodge = null;
    p.cuts = [];
    p.lock = 0;
    p.guard = false;
    p.drawn = true;
    p.base = NEUTRAL;
    p.sled = null;
    refill(p);
  }
  g.pools = [];
  g.blasts = [];
  g.mirages = [];
  g.stones = [];
  g.beam = null;
  g.queue = [];
  g.sub = "";
  g.worm = null;
  g.trail = [];
  g.ride = null;
  g.armed = true;
  g.fade = 1;
  g.bars = 0;
  g.card = null;
  g.time += 0.001;
  const keep = g.props;
  g.props = {};
  for (const k of ["hintShield", "hintLift", "hintVector", "hintGlass", "hintTurned", "hintNoon", "hintMirror", "hintShade", "hintOwn", "used_sight", "used_step", "used_resonance"]) if (keep[k]) g.props[k] = keep[k];
  enter(g, s, true);
}
export function retry(g: Sun) {
  if (g.phase !== "dead") return;
  g = leadOf(g);
  resume(g, checkpointFor(g.mission, g.stage));
}
export function next(g: Sun) {
  g = leadOf(g);
  for (const p of g.party) if (p.down) rise(p, 60);
  const list = order(g),
    i = list.indexOf(g.stage);
  if (i + 1 < list.length) return enter(g, list[i + 1], false);
  const on = campaignOf(g.save) === "reenacted" ? FLOWS[g.mission] : undefined;
  finish(g);
  // Reenacted's opening is one evening: a door, a lift, a fall, and no screen between them.
  if (on && unlocked(g.save, on)) startMission(g, on);
}
export function finish(g: Sun) {
  g.phase = "done";
  g.st = 0;
  for (const p of g.party) {
    // Friends take the mission home too. Their own campaign's checkpoint is left where it was.
    const old = p.save.done[g.mission];
    if (g.mission === "lessons") p.save.taught = true;
    else if (g.mission !== "training") p.save.done[g.mission] = { t: old ? Math.min(old.t, g.run) : g.run, d: old ? Math.min(old.d, g.deaths) : g.deaths };
    if (g.mission !== "lessons" && (p === g || p.save.at?.m === g.mission)) p.save.at = null;
    p.saves++;
    p.press = {};
  }
  event(g, "checkpoint", null, 1, "done");
}
function enter(g: Sun, s: string, resumed: boolean) {
  g.stage = s;
  g.st = 0;
  g.line = 0;
  for (const p of g.party) p.prompt = null;
  const def = stageOf(g.mission, s)!;
  g.goal = { t: def.goal, x: g.x, z: g.z };
  if (def.cp && g.mission !== "training" && g.mission !== "lessons") {
    if (g.op && g.army && !resumed) g.op.r = written(g.army);
    g.save.at = { m: g.mission, s, t: Math.round(g.run), d: g.deaths, ...(g.op ? { o: { ...g.op } } : {}) };
    g.saves++;
    if (!resumed) event(g, "checkpoint");
  }
  const was = [g.x, g.z],
    mode = g.mode;
  sceneOf(g)?.enter?.(g, resumed);
  offerReveal(g, resumed && order(g)[0] !== s);
  if (!together(g)) return;
  // Friends follow when the scene moves its leader, changes how they travel, or leaves them far behind.
  const moved = Math.hypot(g.x - was[0], g.z - was[1]) > 4;
  for (const p of g.party) if (p !== g && (resumed || moved || mode !== g.mode || gapTo(g, p) > 60)) gather(g, p);
  if (g.sled) for (const p of g.party) if (p !== g) startSled(g, p);
  if (g.mode === "ride") seatRiders(g, true);
}
type Thing = { x: number; y: number; z: number; t: string; r: number; go: () => void; act?: "interact" | "slash" | "hold"; door?: boolean };
export type Scene = { enter?: (g: Sun, resumed: boolean) => void; step?: (g: Sun, dt: number) => void; things?: (g: Sun) => Thing[] };
/** Missions live in several files; which one makes no difference to play. */
const sceneOf = (g: Sun): Scene | undefined => SCENES[g.mission + "." + g.stage] ?? MORE[g.mission + "." + g.stage] ?? FIELD_SCENES[g.mission + "." + g.stage] ?? SAGA[g.mission + "." + g.stage] ?? ASSAULT[g.mission + "." + g.stage] ?? SPIRE_SCENES[g.mission + "." + g.stage] ?? OCCUPATION[g.mission + "." + g.stage] ?? AFTER_SCENES[g.mission + "." + g.stage];
export const thing = (x: number, z: number, t: string, r: number, go: () => void, lift = 0.9): Thing => ({ x, z, y: height(x, z) + lift, t, r, go });
export const echoes = (g: Sun, ids: string[]): Thing[] =>
  ECHOES.filter((e) => ids.includes(e.id) && !g.props["echo_" + e.id]).map((e) =>
    thing(e.x, e.z, "Read the echo: " + e.name, 2.6, () => {
      g.props["echo_" + e.id] = 1;
      for (const p of g.party)
        if (!p.save.echoes.includes(e.id)) {
          p.save.echoes.push(e.id);
          p.saves++;
        }
      event(g, "echo", [e.x, height(e.x, e.z) + 1, e.z], 1, e.id);
      echoLines(e.id, g.save).forEach((s, i) => g.queue.push({ t: g.time + 0.5 + i * 5, s }));
    }, e.id === "sun" ? TEMPLE.y - siteAt("temple").level + 1 : 0.9),
  );

// ——— From the Ashes ———
/** The Pale Heron's fall: a long slant out of the southern sky. */
export function fallAt(t: number): V3 {
  const k = clamp(t / 31, 0, 1),
    e = 1 - (1 - k) ** 1.7;
  return [1900 * (1 - e), 21 + 6200 * (1 - k) ** 1.55, 9800 * (1 - e) + 6];
}
const ashesProps = (g: Sun, s: string) => {
  const i = at(g, s);
  if (i > 2) g.props.katana = 1;
  if (i > 3) for (const o of OBSTACLES) g.props[o.id] = 1;
  if (i > 4) for (const o of SUPPLIES) g.props[o.id] = 1;
  if (i > 5) g.props.lander = 1;
  if (i < 3) g.armed = false;
};
/** What is heard on the way down in Reenacted: metal letting go, a buckle, a clasp, and the case. */
const FALLING = [["peel", 0.5], ["buckle", 5], ["buckle2", 8.4], ["clasp", 11.2], ["crest", 25.6], ["crack", 26.4], ["grit", 31.3]] as const;
const SCENES: Record<string, Scene> = {
  "ashes.fall": {
    enter(g) {
      ashesProps(g, "fall");
      g.mode = "fall";
      g.tod = 0.3;
      g.yaw = 0.18;
      g.pitch = -0.25;
      [g.x, g.y, g.z] = fallAt(0);
      // In Reenacted nobody has just woken up in it: the picture goes straight on from the door.
      if (campaignOf(g.save) === "reenacted") g.props.again = 1;
    },
    step(g, dt) {
      [g.x, g.y, g.z] = fallAt(g.st);
      const ahead = fallAt(g.st + 0.4);
      const yaw = yawTo(g.x, g.z, ahead[0], ahead[2]);
      g.yaw += wrap(yaw - g.yaw) * Math.min(1, dt * 0.6);
      const again = !!g.props.again;
      g.fade = (again ? 0 : 1 - smooth(0, 2.5, g.st)) + smooth(again ? 30.7 : 30.4, 31, g.st);
      // Somebody who skips the picture still gets the lever, after a blink.
      if (g.props.blink !== undefined) g.fade = Math.max(g.fade, 1 - smooth(0.1, 0.7, g.st - g.props.blink));
      if (again) for (const [id, t] of FALLING) if (g.st > t && !g.props["_" + id]) (g.props["_" + id] = 1), event(g, "cue", null, 0.8, id);
      g.bars = 0.6;
      if (g.st > 17.5 && g.st < 25.5 && !g.props.lever) g.prompt = { x: g.x, y: g.y + 1, z: g.z - 1, t: "Pull the ballast lever", act: "interact" };
      else g.prompt = null;
      for (const p of g.party)
        if (p !== g) {
          // Everyone falls together, and may look where they like.
          [p.x, p.y, p.z] = [g.x, g.y, g.z];
          p.yaw += wrap(yaw - p.yaw) * Math.min(1, dt * 0.6);
          p.prompt = g.prompt;
        }
      if (g.prompt && anyPressed(g, "interact")) {
        g.props.lever = 1;
        event(g, "lever");
        if (g.props.again) event(g, "cue", null, 1, "clunk");
        else say(g, "PALE HERON: Nose rising. That may be enough.");
      }
      if (g.st >= 31 && !g.props.crashed) {
        g.props.crashed = 1;
        event(g, "impact", null, 1, "crash");
      }
      if (g.st > 34) next(g);
    },
  },
  "ashes.wake": {
    enter(g, resumed) {
      const soft = g.props.lever || resumed;
      ashesProps(g, "wake");
      put(g, -0.4, 8.6, 0.12, WRECK.y);
      g.y = WRECK.y;
      g.mode = "still";
      g.pitch = 0.5;
      g.fade = 1;
      g.hp = soft ? 80 : 55;
      g.tod = 0.33;
      if (!soft) g.queue.push({ t: g.time + 10, s: "The nose took the ground first. Nothing broken. Nothing that matters." });
    },
    step(g, dt) {
      g.fade = 1 - smooth(1, 4.5, g.st);
      if (g.st < 5) for (const p of g.party) p.pitch += (0 - p.pitch) * Math.min(1, dt * (g.st > 2.5 ? 1.6 : 0));
      else g.mode = "walk";
      g.goal!.x = 0.95;
      g.goal!.z = 3.4;
    },
    things: (g) => (g.st > 5 ? [{ x: 0.95, y: WRECK.y + 1, z: 3.4, t: "Take Mourning Star", r: 2.1, go: () => next(g) }] : []),
  },
  "ashes.blade": {
    enter(g) {
      ashesProps(g, "blade");
      put(g, 0.6, 5.1, 0.16, WRECK.y);
      g.y = WRECK.y;
      g.mode = "still";
      g.fade = 0;
      g.press.recentre = 0;
    },
    step(g) {
      g.bars = 0.5;
      const phone = byPhone(g);
      g.prompt = { x: g.x, y: g.y + 1.2, z: g.z - 1, t: phone ? "Hold the phone like the blade, then press RECENTRE" : "Steady your grip", act: "hold" };
      if (g.props.katana) {
        if (g.st - g.props.bladeAt > 1.5) next(g);
        g.prompt = null;
      } else if (anyPressed(g, "recentre") || anyPressed(g, "interact")) {
        g.props.katana = 1;
        g.props.bladeAt = g.st;
        for (const p of g.party) p.base = NEUTRAL;
        event(g, "wake");
      }
    },
  },
  "ashes.cut": {
    enter(g, resumed) {
      ashesProps(g, "cut");
      g.armed = g.drawn = true;
      g.mode = "walk";
      g.tod = 0.33;
      if (resumed) {
        put(g, 0.3, 5, 0, WRECK.y);
        g.y = WRECK.y;
      }
    },
    step(g) {
      const o = OBSTACLES.find((q) => !g.props[q.id]);
      g.goal!.x = 0;
      g.goal!.z = o ? o.z : -16;
      g.goal!.n = o ? OBSTACLES.indexOf(o) + " of 3" : "";
      if (o && Math.abs(g.z - o.z) < 3.4) g.prompt = { x: 0, y: WRECK.y + 1.5, z: o.z, t: o.need === "down" ? "Cut downward" : o.need === "side" ? "Cut sideways" : "Slash the " + o.name.toLowerCase(), act: "slash" };
      if (standing(g).some((p) => p.z < -14.5)) next(g);
    },
  },
  "ashes.supplies": {
    enter(g, resumed) {
      ashesProps(g, "supplies");
      g.mode = "walk";
      g.tod = 0.35;
      if (resumed) put(g, 0, -17, 0);
      showCard(g, missionOf("ashes")!.place, 7);
    },
    step(g) {
      const left = SUPPLIES.filter((s) => !g.props[s.id]);
      const n = left.sort((a, b) => gapTo(g, a) - gapTo(g, b))[0];
      g.goal!.n = SUPPLIES.length - left.length + " of " + SUPPLIES.length;
      if (n) Object.assign(g.goal!, { x: n.x, z: n.z });
      else if (g.st > 1) next(g);
    },
    things: (g) => [
      ...SUPPLIES.filter((s) => !g.props[s.id]).map((s) =>
        thing(s.x, s.z, s.name, 2.6, () => {
          g.props[s.id] = 1;
          event(g, "pickup", [s.x, height(s.x, s.z) + 0.5, s.z], 1, s.name);
          if (s.id === "salve") g.hp = Math.min(C.health, g.hp + 40);
          if (s.id === "cell") g.focus = 1;
          if (s.id === "glass") g.queue.push({ t: g.time + 0.3, s: "A Sandglass. It drinks sand and spits glass. {glass} takes it out, {attack} fires, {guard} aims." });
          if (s.id === "water") g.queue.push({ t: g.time + 0.3, s: "Three good mouthfuls. {drink} to drink when it hurts." });
        }, 0.5),
      ),
      ...echoes(g, ["helm"]),
    ],
  },
  "ashes.patrol": {
    enter(g, resumed) {
      ashesProps(g, "patrol");
      g.mode = "walk";
      g.tod = 0.38;
      if (resumed) put(g, 2, -18, 0.4);
      g.props.lander = 0;
      event(g, "ship");
    },
    step(g) {
      const LX = 58,
        LZ = -96;
      g.props.lander = clamp(g.st / 9, 0, 1);
      if (g.st > 7.5 && !g.props.wave1) {
        g.props.wave1 = 1;
        // The last of the three hangs back with a rifle: something to shoot at, or to close on.
        [[-3, 2], [0, 0], [3, 2.5]].forEach(([dx, dz], i) =>
          spawn(g, i === 2 ? "marksman" : "infantry", LX + dx, LZ + 9 + dz, { h: Math.PI, route: [[30 + dx, -52 + dz], [6 + dx * 1.4, -28 + dz], [-22 + dx, -40], [24 + i * 3, -60]], tag: "p" }),
        );
      }
      const left = g.foes.filter(foeAlive).length;
      if (g.props.wave1 && !left && !g.props.wave2) {
        g.props.wave2 = 1;
        g.props.wave2At = g.st;
        say(g, "DUELIST: The heir lives. Good. I was promised a lesson.");
      }
      if (g.props.wave2 && !g.props.duelist && g.st - g.props.wave2At > 1.8) {
        g.props.duelist = 1;
        spawn(g, "duelist", LX - 6, LZ + 14, { h: Math.PI, seen: true, notice: 1, s: "chase" });
        spawn(g, "infantry", LX - 2, LZ + 12, { h: Math.PI, seen: true, notice: 1, s: "chase" });
      }
      const f = g.foes.filter(foeAlive).sort((a, b) => gapTo(g, a) - gapTo(g, b))[0];
      g.goal!.n = g.props.wave1 ? left + " left" : "";
      Object.assign(g.goal!, f ? { x: f.x, z: f.z } : { x: LX, z: LZ });
      if (g.props.duelist && !left && g.st - g.props.wave2At > 3) next(g);
    },
    things: (g) => echoes(g, ["helm"]),
  },
  "ashes.cross": {
    enter(g, resumed) {
      ashesProps(g, "cross");
      g.mode = "walk";
      if (resumed) put(g, 14, -60, 0.05);
      g.hp = Math.max(g.hp, 70);
      spawn(g, "guardian", 40, -196, { h: Math.PI, s: "idle", tag: "gate" });
      for (const [k, x, z] of [["infantry", 24, -396], ["infantry", 37, -399], ["sentinel", 30, -404]] as const) spawn(g, k, x, z, { h: Math.PI, route: [[x, z], [x + 4, z - 3]], tag: "t" });
    },
    step(g, dt) {
      g.tod = Math.min(0.6, g.tod + dt * 0.0016);
      const gate = g.z > -188,
        far = nearest(g, TEMPLE.x, TEMPLE.z);
      Object.assign(g.goal!, gate ? { x: 40, z: -190, n: "Through the gate" } : { x: TEMPLE.x, z: TEMPLE.z + 12, n: "" });
      if (far.z < -108 && !g.props.stalkers) {
        g.props.stalkers = 1;
        event(g, "quake", null, 0.4);
        say(g, "Fins in the sand. Two of them.");
        for (const s of [-1, 1]) spawn(g, "stalker", far.x + s * 22, far.z - 20, { s: "under", span: 1.6, seen: true, notice: 1, side: s });
      }
      if (far.z < -300 && !g.props.third) {
        g.props.third = 1;
        spawn(g, "stalker", far.x - 24, far.z + 6, { s: "under", span: 1.4, seen: true, notice: 1, side: 1 });
      }
      if (Math.hypot(far.x - TEMPLE.x, far.z - TEMPLE.z) < 15 && far.y > TEMPLE.y - 0.3 && !g.foes.some((f) => foeAlive(f) && f.seen && gapTo(far, f) < 16)) next(g);
    },
    things: (g) => echoes(g, ["helm", "hand"]),
  },
  "ashes.boss": {
    enter(g, resumed) {
      ashesProps(g, "boss");
      g.mode = "walk";
      g.tod = 0.62;
      if (resumed) put(g, TEMPLE.x, TEMPLE.z + 11, 0, TEMPLE.y);
      g.hp = C.health;
      g.foes = g.foes.filter((f) => foeAlive(f) && f.z < TEMPLE.z);
      spawn(g, "executioner", TEMPLE.x, TEMPLE.z - 11, { h: Math.PI, s: "idle", y: TEMPLE.y, tag: "boss" });
      showCard(g, ["HARROW VEIL", "EXECUTIONER OF THE MERIDIAN THRONE"], 5);
      event(g, "roar", [TEMPLE.x, TEMPLE.y + 1.8, TEMPLE.z - 11], 0.5, "executioner");
    },
    step(g) {
      const f = g.foes.find((q) => q.k === "executioner");
      g.bars = g.st < 5 ? 0.8 : 0;
      if (!f) return;
      if (g.st < 5 && f.hp >= SPECS.executioner.hp) f.s = "idle";
      else if (!f.seen) {
        f.seen = true;
        f.notice = 1;
        f.s = "chase";
        f.next = g.time + 0.6;
      }
      bossPhase(g, f);
      Object.assign(g.goal!, { x: f.x, z: f.z });
      if (f.s === "dead" && f.a > 2.6) next(g);
    },
  },
  "ashes.swallow": {
    enter(g) {
      g.tod = 0.68;
      g.mode = "walk";
      event(g, "quake", null, 0.7);
    },
    step(g, dt) {
      const t = g.st - 1.5;
      if (t > 0) g.worm = finaleSpine(t);
      Object.assign(g.goal!, { t: g.st < 22 ? "Stay on the stone" : "", x: 0, z: 0 });
      if (Math.floor(g.st * 1.4) !== Math.floor((g.st - dt) * 1.4) && g.st < 30) event(g, "quake", null, g.st < 11 ? 0.75 : 0.5);
      if (t > 21.6 && !g.props.breach) {
        g.props.breach = 1;
        event(g, "breach", [2, height(0, 0), 0], 1, "sahrakai");
        event(g, "roar", [2, height(0, 0) + 30, 0], 1, "sahrakai");
      }
      if (t > 22.3 && !g.props.gone) {
        g.props.gone = 1;
        event(g, "swallow", [0, height(0, 0), 0], 1);
      }
      if (t > 27 && !g.props.dive) {
        g.props.dive = 1;
        event(g, "breach", [-8, height(-8, -176), -176], 1, "sahrakai");
      }
      // The eye follows what the ground is doing, unless the player looks elsewhere.
      if (t > 0 && g.worm && g.st < 34) {
        const w = g.st > 17 ? ([0, height(0, 0) + (g.st > 23.2 ? 48 : 14), 0] as V3) : g.worm[0],
          k = Math.min(1, dt * (g.st > 17 ? 2.2 : 0.7));
        for (const p of g.party) {
          p.yaw += wrap(yawTo(p.x, p.z, w[0], w[2]) - p.yaw) * k;
          p.pitch += (Math.atan2(w[1] + 6 - p.y - 1.6, Math.hypot(w[0] - p.x, w[2] - p.z)) * (g.st > 17 ? 1 : 0.3) - p.pitch) * k;
        }
      }
      // A friend who steps off is hauled back; the leader's fall is everyone's.
      if (g.st > 3 && g.st < 24) for (const p of g.party) if (p !== g && !p.away && p.floor && p.y < TEMPLE.y - 1.2) gather(g, p);
      // Off the stone while it is under you.
      if (g.st > 3 && g.st < 24 && g.floor && g.y < TEMPLE.y - 1.2) {
        g.props.off = (g.props.off ?? 0) + dt;
        if (g.props.off > 1.3) die(g, "The sand opened. Stay on the stone.");
      } else g.props.off = 0;
      g.bars = smooth(18, 20, g.st);
      g.fade = smooth(35, 37.5, g.st);
      if (g.st > 38) next(g);
    },
    things: (g) => echoes(g, ["sun"]),
  },
  // ——— Training ———
  "training.ring": {
    enter(g) {
      g.mode = "walk";
      g.tod = 0.56;
      put(g, YARD.x, YARD.z + 9, 0, YARD.y);
      showCard(g, missionOf("training")!.place, 4);
      const d: [number, number, string][] = [[-7, -5, "open"], [-2.6, -8, "turn"], [2.6, -8, "turn"]];
      for (const [x, z, tag] of d) spawn(g, "dummy", YARD.x + x, YARD.z + z, { h: yawTo(YARD.x + x, YARD.z + z, YARD.x, YARD.z + 4), s: "idle", tag, guardAt: g.time + 2 + random(g) * 3, y: YARD.y });
      spawn(g, "partner", YARD.x + 8.5, YARD.z - 1, { h: -Math.PI / 2, s: "patrol", y: YARD.y });
      g.goal = null;
      say(g, "Left post: anything lands. Middle posts: cut along the bar, not across it.", 9);
      g.queue.push({ t: g.time + 9.5, s: "The sparring partner on the right only teaches. Raise a guard as the blow falls to parry." });
      g.queue.push({ t: g.time + 17, s: "Glass discs stand out on the sand. {arm} changes weapon, {attack} fires, {guard} aims, {throw} throws." });
    },
    step(g) {
      g.fade = Math.max(0, 1 - g.st);
      for (const p of g.party) if (p.y < YARD.y - 6 || Math.hypot(p.x - YARD.x, p.z - YARD.z) > 40) put(p, YARD.x, YARD.z + 9, 0, YARD.y);
      // Broken discs come back, and so does the jar.
      for (let i = 0; i < DISCS.length; i++) if (g.props["disc" + i] && g.time - g.props["disc" + i] > 4) delete g.props["disc" + i];
      if (!g.props.jar0) delete g.props.jarAt;
      else if (g.time - (g.props.jarAt ??= g.time) > 7) delete g.props.jar0;
    },
  },
  // ——— The Moving Horizon ———
  "horizon.mount": {
    enter(g) {
      g.mode = "walk";
      g.tod = 0.47;
      put(g, SLED_START.x - 9, SLED_START.z + 9, 0.7);
      showCard(g, missionOf("horizon")!.place, 6);
      Object.assign(g.goal!, { x: SLED_START.x, z: SLED_START.z });
    },
    step(g) {
      g.fade = Math.max(0, 1 - g.st);
    },
    things: (g) => [thing(SLED_START.x, SLED_START.z, "Mount the Drift Sled", 3.4, () => next(g))],
  },
  "horizon.run": {
    enter(g) {
      g.tod = 0.5;
      sledFrom(g);
      g.fade = 0;
    },
    step(g, dt) {
      g.fade = Math.max(0, g.fade - dt);
      for (const p of [...g.party]) if (!p.away && p.sled && g.stage === "run" && g.phase === "play") stepSled(p, dt);
    },
  },
  "horizon.arrive": {
    enter(g) {
      const w = siteAt("well");
      g.mode = "walk";
      for (const p of g.party) p.sled = null;
      put(g, w.x - 14, w.z - 6, yawTo(w.x - 14, w.z - 6, w.x, w.z));
      g.fade = 1;
      Object.assign(g.goal!, { x: w.x, z: w.z });
    },
    step(g) {
      g.fade = Math.max(0, 1 - g.st * 0.8);
      if (!g.props.given) return;
      const t = g.st - g.props.given,
        left = JUGS.flatMap((_, i) => (g.props["jug" + i] ? [] : [i]));
      if (t > 11 && !g.props.noon) {
        g.props.noon = 1;
        event(g, "pickup", [g.x, g.y + 1.1, g.z], 1, "Long Noon");
        showCard(g, ["LONG NOON", "THREE MIDDAYS IN A LENS. THE SUNS REFILL IT."], 5);
        say(g, "SELI: Three jugs, out past the wall. {noon} takes it out, {guard} steadies it.", 8);
      }
      if (!g.props.noon) return;
      Object.assign(g.goal!, { t: "Try the Long Noon", n: JUGS.length - left.length + " of " + JUGS.length, x: JUGS[left[0] ?? 2][0], z: JUGS[left[0] ?? 2][2] });
      if (!left.length && !g.props.shot) {
        g.props.shot = g.st;
        say(g, "SELI: My mother needed five for that. It is yours.", 4);
      }
      // The one cup still turned over. She says whose it is when there is room to say it.
      if (!g.props.cup && (t > 19.5 || g.props.shot)) (g.props.cup = 1), converse(g, "cup");
      if ((g.props.shot && g.st - g.props.shot > 4 && quiet(g)) || t > 100) next(g);
    },
    things: (g) => {
      const w = siteAt("well");
      if (g.props.noon) return g.st - g.props.given > 14.5 ? [thing(w.x, w.z, "Say goodbye", 4.2, () => next(g))] : [];
      return g.props.given
        ? []
        : [thing(w.x, w.z, "Give the medicine", 4.2, () => {
            g.props.given = g.st;
            event(g, "pickup", [w.x, height(w.x, w.z) + 1, w.z], 1, "Delivered");
            converse(g, "handoff", 0.8);
          })];
    },
  },
  // ——— The Back of a God ———
  "back.prepare": {
    enter(g) {
      const d = siteAt("drum");
      g.mode = "walk";
      g.tod = 0.55;
      put(g, d.x + 12, d.z + 13, yawTo(d.x + 12, d.z + 13, d.x, d.z));
      showCard(g, missionOf("back")!.place, 6);
      Object.assign(g.goal!, { x: d.x, z: d.z });
    },
    step(g) {
      g.fade = Math.max(0, 1 - g.st);
    },
    things: (g) => [thing(siteAt("drum").x, siteAt("drum").z, "Set the pulse drum", 2.8, () => next(g))],
  },
  "back.call": {
    enter(g, resumed) {
      const d = siteAt("drum");
      g.props.drum = 1;
      if (resumed) put(g, d.x + 1.4, d.z + 1.6, yawTo(d.x + 1.4, d.z + 1.6, d.x, d.z));
      g.mode = "still";
      g.tod = 0.56;
      g.fade = 0;
      g.ride = newRide();
      event(g, "drum", null, 0.4);
      Object.assign(g.goal!, { x: d.x, z: d.z });
    },
    step: stepDrum,
  },
  "back.sprint": {
    enter(g, resumed) {
      g.props.drum = 1;
      g.mode = "walk";
      const d = siteAt("drum");
      if (resumed) put(g, d.x - 1.8, d.z - 0.6, -1.6);
      g.sta = C.stamina;
      g.ride = null;
      const p = ridePoint(0);
      Object.assign(g.goal!, { x: p.x, z: p.z });
      event(g, "roar", [d.x + 260, height(d.x + 260, d.z), d.z], 0.7, "sahrakai");
    },
    step(g, dt) {
      const limit = 38,
        p = ridePoint(0);
      g.goal!.n = Math.max(0, Math.ceil(limit - g.st)) + " s";
      const s = -30 - (limit - g.st) * 13;
      const spine: V3[] = [];
      for (let i = 0; i < 17; i++) {
        const q = ridePoint(s - i * 14.4, 16);
        spine.push([q.x, height(q.x, q.z) - 8.4 + 2.2 * Math.sin(i * 0.8 - g.st * 2), q.z]);
      }
      g.worm = spine;
      if (Math.floor(g.st) !== Math.floor(g.st - dt)) event(g, "quake", spine[0], clamp(1 - Math.hypot(spine[0][0] - g.x, spine[0][2] - g.z) / 420, 0.15, 0.9));
      if (standing(g).some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 4)) next(g);
      else if (g.st > limit) die(g, "It passed the stone without you.");
    },
  },
  "back.board": {
    enter(g) {
      const p = ridePoint(0);
      g.props.drum = 1;
      put(g, p.x, p.z, p.h);
      g.mode = "still";
      g.fade = 0;
      g.ride = newRide();
      g.ride.off = 0;
      g.ride.next = 1.6;
      g.trail = [];
    },
    step: stepBoard,
  },
  "back.rocks": { enter: (g, r) => rideFrom(g, r, 470, 0.58), step: (g, dt) => stepRide(g, dt, 1450) },
  "back.ravine": { enter: (g, r) => rideFrom(g, r, 1440, 0.6), step: (g, dt) => stepRide(g, dt, 1960) },
  "back.storm": { enter: (g, r) => rideFrom(g, r, 1950, 0.62), step: (g, dt) => stepRide(g, dt, STORM.to + 40) },
  "back.guns": { enter: (g, r) => rideFrom(g, r, STORM.to + 40, 0.66), step: (g, dt) => stepRide(g, dt, GUNS.to) },
  "back.crest": { enter: (g, r) => rideFrom(g, r, GUNS.to, 0.7), step: (g, dt) => stepRide(g, dt, RIDE.crest + 30) },
  "back.arrive": {
    enter(g) {
      showCard(g, ["SAEL OMBRA", "THE CITY UNDER THE THRONE", "40,000 SOULS"], 9);
      stageLines("back", "arrive_back", g.save).forEach(([t, s]) => g.queue.push({ t: g.time + t, s }));
    },
    step(g, dt) {
      if (g.st < 9) {
        if (!g.ride) rideFrom(g, true, RIDE.length - 110, 0.7);
        g.fade = Math.max(0, g.fade - dt);
        g.ride!.sp += (6 - g.ride!.sp) * dt;
        moveRide(g, dt, 0);
        g.bars = smooth(0, 1.5, g.st);
        return;
      }
      if (g.mode === "ride") {
        const p = ridePoint(g.ride!.s, g.ride!.off + 13);
        put(g, p.x, p.z, p.h);
        g.mode = "walk";
        g.ride = null;
        gather(g);
        event(g, "land", null, 0.6);
      }
      // It sinks away, unhurried.
      if (g.worm) g.worm = g.worm.map((q) => [q[0], q[1] - dt * 2.4, q[2]] as V3);
      g.bars = 0.6;
      if (!g.props.spoke) (g.props.spoke = 1), converse(g, "window", 1.2), converse(g, "afraid", 0.8);
      g.fade = smooth(21.5, 24, g.st);
      if (g.st > 24.5) next(g);
    },
  },
};

// ——— the drum: strike as the ring closes ———
export const BEAT = { every: 1.5, window: 0.24, need: 4, most: 14 };
const newRide = (): NonNullable<Sun["ride"]> => ({ s: 0, of: RIDE.length, steer: 0, sp: 18, trust: 0.55, bal: 1, off: 0, lane: 0, bolt: 0, anchors: 0, beat: 0, hits: 0, vOff: 0, vS: 0, next: 1.2, boltAt: 0, boltLane: 0, beats: 0, miss: 0, warn: 0 });
/** Take a press of this button from anyone in the party. */
export const anyPressed = (g: Sun, b: string) => g.party.reduce((got, p) => pressed(p, b) || got, false);
/** Someone struck in time with the ring. Two friends striking the same beat count once. */
function struck(g: Sun) {
  const hit = g.party.reduce((got, p) => struckBy(p) || got, false);
  if (!hit || g.st < (g.props.quiet ?? 0)) return false;
  if (together(g)) g.props.quiet = g.st + 0.45;
  return true;
}
/** A cut, a stab or the interact button, whichever comes: "strike now". */
function struckBy(g: Sun) {
  if (pressed(g, "interact") || pressed(g, "dodge")) return true;
  if (g.swing && !g.swing.hit.has("beat")) {
    g.swing.hit.add("beat");
    return true;
  }
  return false;
}
function stepDrum(g: Sun) {
  const r = g.ride!;
  r.of = BEAT.need;
  r.beat = clamp((r.next - g.st) / BEAT.every, 0, 1);
  g.prompt = { x: g.x, y: g.y + 1, z: g.z, t: "Strike as the ring closes", act: "slash" };
  g.goal!.n = r.hits + " of " + BEAT.need;
  if (struck(g)) {
    const e = Math.abs(g.st - r.next);
    if (e < BEAT.window) {
      r.hits++;
      event(g, "drum", null, 1);
      event(g, "quake", null, 0.15 + r.hits * 0.12);
      r.next += BEAT.every;
    } else {
      r.hits = Math.max(0, r.hits - 1);
      event(g, "drum", null, 0.3, "off");
    }
  }
  if (g.st > r.next + BEAT.window) {
    r.next += BEAT.every;
    r.beats++;
    if (r.hits > 0) r.hits--;
  }
  if (r.hits >= BEAT.need) next(g);
  else if (r.beats > BEAT.most) die(g, "Something else heard the drum first.");
}
/** Boarding: it comes with its head up, then the rings slide past; two anchors go in as each gap opens. */
function stepBoard(g: Sun, dt: number) {
  const r = g.ride!;
  r.of = 2;
  const s = clamp(g.st * 11, 0, 60) - 26 + g.st * 1.5;
  const p = ridePoint(s, 15);
  g.trail = [];
  for (let i = 0; i < 90; i++) {
    const q = ridePoint(s + 26 - i * 3, 15);
    g.trail.push([q.x, height(q.x, q.z) + 0.2 + 1.2 * Math.sin((s - i * 3) / 17) + 8 * Math.max(0, 1 - i / 14) ** 2, q.z]);
  }
  g.worm = trailSpine(g.trail);
  g.yaw += wrap(yawTo(g.x, g.z, p.x, p.z) - g.yaw) * Math.min(1, dt * 1.2);
  if (Math.floor(g.st * 2) !== Math.floor((g.st - dt) * 2)) event(g, "quake", null, 0.55);
  r.beat = clamp((r.next - g.st) / 1.4, 0, 1);
  g.prompt = { x: g.x, y: g.y + 1.2, z: g.z, t: r.anchors ? "Second anchor: strike as it closes" : "First anchor: strike as the ring closes", act: "slash" };
  g.goal!.n = r.anchors + " of 2";
  if (g.props.up) {
    g.prompt = null;
    g.fade = smooth(0, 0.8, g.st - g.props.up);
    if (g.st - g.props.up > 1) next(g);
    return;
  }
  if (struck(g)) {
    if (Math.abs(g.st - r.next) < 0.3) {
      r.anchors++;
      event(g, "anchor", null, 1);
      r.next = g.st + 1.9;
      if (r.anchors >= 2) g.props.up = g.st;
    } else {
      event(g, "block", [g.x, g.y + 1.2, g.z], 0.6);
      r.miss++;
    }
  }
  if (g.st > r.next + 0.32) {
    r.next += 1.7;
    r.miss++;
  }
  if (r.miss > 4) die(g, "The fold closed. It is gone.");
}

// ——— riding ———
export function rideFrom(g: Sun, resumed: boolean, s: number, tod: number) {
  g.mode = "ride";
  g.props.drum = 1;
  g.tod = tod;
  if (!g.ride || resumed || g.ride.s < 1) {
    g.ride = newRide();
    g.ride.anchors = 2;
    g.ride.s = s;
    g.ride.sp = 22;
    g.trail = [];
    g.fade = 1;
  }
  layTrail(g);
  g.ride.of = RIDE.length;
}
/** Friends stand behind the leader on its back, and are carried with it. */
function seatRiders(g: Sun, placed = false, dt = 0) {
  for (const p of g.party) {
    if (p === g) continue;
    [p.x, p.y, p.z] = onBack(g.worm!.flat(), SADDLE + 3.4 * p.seat, p.seat % 2 ? 1.5 : -1.5).p;
    p.vx = p.vz = 0;
    if (placed) [p.yaw, p.pitch] = [g.yaw, g.pitch];
    else {
      p.yaw = wrap(p.yaw + wrap((g.props.rideYaw ?? g.yaw) - p.yaw) * Math.min(1, dt * 1.4));
      p.pitch += (-0.06 - p.pitch) * Math.min(1, dt * 0.7);
    }
  }
}
/** Everyone who is leaning steers it: pull together and it answers, pull apart and it doesn't. */
export function leaning(g: Sun): [number, number] {
  if (!together(g)) return leanBy(g);
  const all = standing(g).map(leanBy).filter((l) => Math.hypot(l[0], l[1]) > 0.08);
  const n = all.length || 1;
  return [all.reduce((s, l) => s + l[0], 0) / n, all.reduce((s, l) => s + l[1], 0) / n];
}
/** How one player leans: right and forward, from the blade or the keys. */
export function leanBy(g: Sun): [number, number] {
  const k = g.tv.mv;
  if (Math.hypot(k[0], k[1]) > 0.05) return [k[0], k[1]];
  if (byPhone(g)) {
    const m = g.phone.mv;
    if (Math.hypot(m[0], m[1]) > 0.15) return [m[0], m[1]];
    if (g.phone.q) return leanOf(g.phone.q);
  }
  return [0, 0];
}
/** How high the middle of its body runs over the ground here. Half of it is under the sand and its back 9.5 m above, so a rider is always clear. */
export function backHeight(s: number, off: number) {
  const p = ridePoint(s, off);
  let h = 0;
  for (const o of [-14, 0, 14, 28]) {
    const q = ridePoint(s + o, off);
    h += height(q.x, q.z);
  }
  // It swims through a dip rather than following every ripple.
  return { p, y: Math.max(h / 4, height(p.x, p.z) - 3.2) + 0.15 + 1.1 * Math.sin(s / 17) };
}
const rocksOn = (g: Sun) => (g.mission === "banners" ? PYLONS : RIDE_ROCKS);
/** Clear of a rock's middle by this much, the body slides past. */
const berth = (rr: number) => rr + 7.5;
/** It sees rock coming and leans away, more willingly the more it trusts you; what it can't avoid it goes round, never through. The whole body follows the head's path. */
function roundRocks(g: Sun, dt: number, moved: boolean) {
  const r = g.ride!;
  for (const [i, [rs, ro, rr]] of rocksOn(g).entries()) {
    const R = berth(rr),
      ds = rs - (r.s + SADDLE),
      da = r.off - ro;
    if (ds < -R || ds > 75 || Math.abs(da) > R + 3) continue;
    const side = Math.abs(da) > 1.5 ? Math.sign(da) : Math.sign(r.vOff || r.steer || 1);
    if (!moved) {
      r.vOff += side * (4 + 9 * r.trust) * (1 - Math.max(0, ds) / 75) * (1 - Math.abs(da) / (R + 3)) * dt;
      continue;
    }
    if (Math.hypot(ds, da) >= R) continue;
    const need = Math.sqrt(R * R - ds * ds) - Math.abs(da),
      step = Math.min(need, 34 * dt);
    r.off += side * step;
    r.vOff = side * Math.max(3, r.vOff * side);
    // Not round it yet: it waits against the rock rather than sinking in.
    if (need > step && ds > 0) r.s = Math.min(r.s, rs - SADDLE - Math.sqrt(Math.max(0, R * R - (Math.abs(da) + step) ** 2)));
    if (g.props["rock" + i] || Math.abs(da) > R * 0.9 || ds < 0) continue;
    g.props["rock" + i] = g.time;
    r.bal -= 0.42;
    r.trust = Math.max(0, r.trust - 0.2);
    r.vOff += side * 10;
    r.sp *= 0.65;
    const p = ridePoint(rs - rr, ro);
    event(g, "impact", [p.x, g.y, p.z], 1, "rock");
    hurt(g, 14);
  }
}
/** Before it has gone anywhere: the body lies straight back along the road, and its rider is on it. */
function layTrail(g: Sun) {
  const r = g.ride!;
  g.trail = [];
  for (let i = 0; i < 90; i++) {
    const b = backHeight(r.s + SADDLE - i * 3, r.off);
    g.trail.push([b.p.x, b.y, b.p.z]);
  }
  g.worm = trailSpine(g.trail);
  [g.x, g.y, g.z] = onBack(g.worm.flat(), SADDLE).p;
}
function moveRide(g: Sun, dt: number, steer: number) {
  const r = g.ride!;
  r.steer += (steer - r.steer) * (1 - Math.exp(-dt / (0.34 + 0.5 * (1 - r.trust))));
  // Its own will: it wanders more when it doesn't trust you.
  const will = (1 - r.trust) * 7 * Math.sin(r.s / 61 + 1.3 * Math.sin(r.s / 143));
  r.vOff += (r.steer * 25 + will - r.vOff * 1.05) * dt;
  roundRocks(g, dt, false);
  r.off += r.vOff * dt;
  if (Math.abs(r.off) > RIDE.half) {
    r.off = clamp(r.off, -RIDE.half, RIDE.half);
    r.vOff *= 0.5;
  }
  r.s += r.sp * dt;
  roundRocks(g, dt, true);
  const head = backHeight(r.s + SADDLE, r.off + r.vOff * 0.4);
  const tip: V3 = [head.p.x, head.y, head.p.z];
  const last = g.trail[0];
  if (!last) layTrail(g);
  else if (Math.hypot(tip[0] - last[0], tip[2] - last[2]) > 2.4) {
    g.trail.unshift(tip);
    if (g.trail.length > 110) g.trail.pop();
  }
  g.worm = trailSpine([tip, ...g.trail]);
  // Standing on the body that is drawn, wherever the head has led it.
  [g.x, g.y, g.z] = onBack(g.worm.flat(), SADDLE).p;
  const to = ridePoint(r.s + SADDLE + 14, r.off + r.vOff * 0.8);
  const yaw = yawTo(g.x, g.z, to.x, to.z);
  // The body carries the view round; looking about is free on top of it.
  g.props.rideYaw = g.props.rideYaw === undefined ? yaw : g.props.rideYaw + wrap(yaw - g.props.rideYaw) * Math.min(1, dt * 1.6);
  if (g.st < 0.1) g.yaw = yaw;
  g.yaw = wrap(g.yaw + wrap(g.props.rideYaw - g.yaw) * Math.min(1, dt * 1.4));
  g.pitch += (-0.06 - g.pitch) * Math.min(1, dt * 0.7);
  if (together(g)) seatRiders(g, false, dt);
}
export function stepRide(g: Sun, dt: number, until: number) {
  const r = g.ride!;
  g.fade = Math.max(0, g.fade - dt * 1.2);
  const [lx, sy] = leaning(g),
    sx = steadied(g, lx);
  const before = r.steer;
  const want = 23 + (sy > 0 ? 13 : 9) * sy;
  r.sp += (want - r.sp) * dt * 0.7;
  let gust = 0;
  r.warn = 0;
  if (r.s > STORM.from && r.s < STORM.to) {
    // Long gusts; the lean that answers them is shown a moment early.
    const k = smooth(STORM.from, STORM.from + 120, r.s) * (1 - smooth(STORM.to - 100, STORM.to, r.s));
    const w = (at: number) => Math.sin(at / 1.9) + 0.5 * Math.sin(at / 0.83);
    gust = k * clamp(w(g.st) * 1.2, -1, 1);
    r.warn = k * clamp(w(g.st + 0.7) * 1.2, -1, 1);
    r.vOff += gust * 17 * dt;
    const against = -Math.sign(gust) * sx;
    if (Math.abs(gust) > 0.35) r.bal -= dt * (against > 0.15 ? -0.05 : 0.13) * Math.abs(gust);
  }
  moveRide(g, dt, sx);
  // Trust grows with steady hands and shrinks when hauled about.
  const jerk = Math.abs(r.steer - before) / dt;
  r.trust = clamp(r.trust + dt * (jerk > 2.4 ? -0.16 : 0.022), 0, 1);
  r.bal = clamp(r.bal + dt * (Math.abs(r.vOff) > 19 ? -0.12 : 0.07 + (sy < -0.2 ? 0.08 : 0)), 0, 1);
  // ——— ravine ———
  if (g.stage === "ravine" && r.s + SADDLE > RAVINE.s - 4 && r.s + SADDLE < RAVINE.s + 14 && !g.props.over) {
    if (Math.abs(r.off - RAVINE.gap) <= RAVINE.bridge + 9) {
      g.props.over = 1;
      event(g, "gate", null, 1, "The bridge holds");
    } else die(g, "The ravine took you both. The bridge of sand lies right of the middle.");
  }
  r.lane = g.stage === "ravine" && !g.props.over ? RAVINE.gap : 0;
  // ——— the gunship ———
  r.bolt = 0;
  if (r.s > GUNS.from && r.s < GUNS.to - 40 && !g.props.blind) {
    if (!r.boltAt) {
      r.boltAt = g.st + (g.props.shots ? 2.2 : 1.6) + random(g) * 0.7;
      g.props.shots = (g.props.shots ?? 0) + 1;
    }
    const left = r.boltAt - g.st;
    if (left < 1.25 && !g.props.charging) {
      g.props.charging = 1;
      r.boltLane = r.off + r.vOff * 0.8;
      event(g, "bolt", null, 0.4, "charge");
    }
    if (left < 1.25) r.bolt = 1 - Math.max(0, left) / 1.25;
    if (left <= 0) {
      r.boltAt = 0;
      g.props.charging = 0;
      const miss = Math.abs(r.off - r.boltLane) > 13;
      const by = standing(g).find((p) => p.guard);
      if (by && !miss) {
        event(by, "parry", [by.x + forward(by.yaw)[0], by.y + 1.6, by.z + forward(by.yaw)[2]], 1, "bolt");
        by.stop = 0.08;
        g.props.turned = (g.props.turned ?? 0) + 1;
      } else if (miss) event(g, "impact", [g.x + 14, g.y - 4, g.z], 0.7, "bolt");
      else {
        event(g, "impact", [g.x, g.y, g.z], 1, "bolt");
        r.bal -= 0.28;
        hurt(g, 22);
      }
    }
  }
  Object.assign(g.goal!, (() => { const p = ridePoint(until, r.lane); return { x: p.x, z: p.z, n: Math.max(0, Math.round(until - r.s)) + " m" }; })());
  if (r.bal <= 0) die(g, "Shaken loose. The sand is a long way down.");
  if (g.phase === "play" && r.s >= until) next(g);
}

// ——— the Drift Sled ———
export const SLED = { top: 42, slow: 15, accel: 17, turn: 1.45, grip: 3.4, slip: 0.85, hover: 1.15, gate: 17 };
const NOSE = 2.4,
  TAIL = 1.9;
/** How a sled lies on the dune: held up by whichever of its middle, sides, or the line from nose to tail is highest. */
function lieOf(x: number, z: number, h: number) {
  const f = forward(h),
    nose = height(x + f[0] * NOSE, z + f[2] * NOSE),
    tail = height(x - f[0] * TAIL, z - f[2] * TAIL),
    slope = (nose - tail) / (NOSE + TAIL);
  return { nose, slope, y: Math.max(height(x, z), tail + slope * TAIL, height(x - f[2] * 0.75, z + f[0] * 0.75), height(x + f[2] * 0.75, z - f[0] * 0.75)) };
}
/** The leader's sled at the start of this mission's course. */
export function sledFrom(g: Sun) {
  const c = courseOf(g.mission);
  put(g, c.start.x, c.start.z, c.start.h);
  g.sled = { h: c.start.h, pit: 0, rol: 0, sp: 0, gate: 0, of: c.gates.length, left: c.time, drift: 0, air: false, boost: 0, hull: 1, vx: 0, vz: 0, vy: 0, y: g.y + SLED.hover, storm: 0 };
  g.mode = "sled";
}
/** A sled each, side by side at the start. */
function startSled(g: Sun, p: Sun) {
  p.sled = { ...g.sled! };
  const r = rightOf(p.sled.h),
    o = [0, 7, -7, 14][p.seat] ?? 14;
  p.x = g.x + r[0] * o;
  p.z = g.z + r[2] * o;
  p.sled.y = p.y = height(p.x, p.z) + SLED.hover;
  p.yaw = p.sled.h;
}
/** With friends, a wreck costs time, not the run: back to the last lamps, and off again. */
function wrecked(g: Sun, why: string) {
  if (!together(g)) return die(g, why);
  const s = g.sled!,
    c = courseOf(g.mission),
    n = s.gate ? c.gates[s.gate - 1] : c.start;
  g.x = n.x;
  g.z = n.z;
  Object.assign(s, { h: n.h, sp: 0, vx: 0, vz: 0, vy: 0, drift: 0, boost: 0, hull: 1, air: false, y: height(n.x, n.z) + SLED.hover });
  g.yaw = n.h;
  leadOf(g).sled!.left -= g.seat ? 0 : 4;
  event(g, "gate", null, 0.2, "Wrecked: back to the last lamps");
}
export function stepSled(g: Sun, dt: number) {
  const s = g.sled!,
    { gates: GATES, stones: STONES, time } = courseOf(g.mission),
    lead = leadOf(g);
  const [sx, sy] = leanBy(g);
  // One storm for everybody: the leader's sled carries the clock.
  if (g !== lead) s.left = lead.sled!.left;
  const drifting = (g.tv.sprint || g.phone.sprint) && !s.air && s.sp > 12;
  const jump = pressed(g, "dodge");
  s.boost = Math.max(0, s.boost - dt);
  const top = (sy >= -0.1 ? SLED.top - 9 + 9 * Math.max(0, sy) : SLED.slow + (SLED.top - 9 - SLED.slow) * (1 + sy)) + (s.boost > 0 ? 15 : 0);
  const steer = clamp(sx, -1, 1);
  s.h = wrap(s.h + steer * SLED.turn * (drifting ? 1.45 : 1) * (s.air ? 0.35 : 1) * dt);
  const f = forward(s.h);
  let sp = Math.hypot(s.vx, s.vz);
  if (!s.air) {
    const push = sp < top ? SLED.accel * (s.boost > 0 ? 2.2 : 1) : -SLED.accel * 0.8;
    // Slope helps or hinders.
    const rise = (height(g.x + f[0] * 3, g.z + f[2] * 3) - height(g.x - f[0] * 3, g.z - f[2] * 3)) / 6;
    s.vx += f[0] * (push - rise * 9) * dt;
    s.vz += f[2] * (push - rise * 9) * dt;
    sp = Math.hypot(s.vx, s.vz);
    // Grip pulls travel onto the nose; drifting lets it slide.
    const k = 1 - Math.exp(-dt * (drifting ? SLED.slip : SLED.grip));
    s.vx += (f[0] * sp - s.vx) * k;
    s.vz += (f[2] * sp - s.vz) * k;
    const slide = Math.abs(wrap(Math.atan2(s.vx, -s.vz) - s.h));
    if (drifting && slide > 0.12) s.drift = Math.min(1, s.drift + dt * (0.45 + slide));
    else if (!drifting && s.drift > 0) {
      if (s.drift > 0.45) {
        s.boost = 0.7 + s.drift * 1.1;
        event(g, "boost", null, s.drift);
      }
      s.drift = 0;
    }
  }
  g.x += s.vx * dt;
  g.z += s.vz * dt;
  const lie = lieOf(g.x, g.z, s.h),
    floor = Math.max(lie.y, lie.nose - Math.tan(s.pit) * NOSE - 0.1) + SLED.hover;
  if (jump && !s.air) {
    s.vy = Math.max(s.vy, 0) + 7.5;
    s.y += 0.3;
    s.air = true;
    event(g, "whoosh", null, 0.8);
  }
  if (s.air) {
    s.vy -= 19 * dt;
    s.y += s.vy * dt;
    if (s.y <= floor) {
      if (s.vy < -24) {
        s.hull -= clamp((-s.vy - 24) * 0.01, 0, 0.12);
        event(g, "impact", null, 0.5, "land");
      } else event(g, "land", null, 0.5);
      s.y = floor;
      s.vy = 0;
      s.air = false;
    }
  } else {
    const climb = (floor - s.y) / dt;
    // The dune drops away faster than the sled can fall: airborne.
    if (climb < s.vy - 7 && climb < 1 && sp > 20) {
      s.air = true;
      s.vy = clamp(s.vy * 0.7, 0.5, 8);
    } else {
      s.vy += (clamp(climb, -40, 40) - s.vy) * Math.min(1, dt * 14);
      // Up at once, so the runners never cut into the dune; down as its weight settles.
      s.y = Math.max(floor, s.y + (floor - s.y) * Math.min(1, dt * 22));
    }
  }
  for (const [x, z, r] of STONES) {
    const d = Math.hypot(g.x - x, g.z - z);
    if (d > r + 1.3 || s.y > height(x, z) + r * 2.6) continue;
    const nx = (g.x - x) / (d || 1),
      nz = (g.z - z) / (d || 1),
      into = -(s.vx * nx + s.vz * nz);
    g.x = x + nx * (r + 1.35);
    g.z = z + nz * (r + 1.35);
    if (into > 4) {
      s.hull -= clamp(into / 95, 0.05, 0.42);
      event(g, "impact", [g.x, s.y, g.z], clamp(into / 30, 0.3, 1), "rock");
      hurt(g, into * 0.25);
    }
    s.vx = (s.vx + nx * Math.max(0, into) * 1.45) * 0.72;
    s.vz = (s.vz + nz * Math.max(0, into) * 1.45) * 0.72;
  }
  // Everything else that stands in the way.
  const q = { x: g.x, z: g.z };
  collide(q, s.y - SLED.hover, 1.2, goneFrom(g));
  const out = Math.hypot(q.x - g.x, q.z - g.z);
  if (out > 1e-4) {
    const nx = (q.x - g.x) / out,
      nz = (q.z - g.z) / out,
      into = Math.max(0, -(s.vx * nx + s.vz * nz));
    g.x = q.x;
    g.z = q.z;
    if (into > 4) {
      s.hull -= clamp(into / 95, 0.05, 0.42);
      event(g, "impact", [g.x, s.y, g.z], clamp(into / 30, 0.3, 1), "rock");
      hurt(g, into * 0.25);
    }
    s.vx += nx * into * 1.35;
    s.vz += nz * into * 1.35;
  }
  s.sp = Math.hypot(s.vx, s.vz);
  s.rol += (steer * (drifting ? 0.52 : 0.34) - s.rol) * Math.min(1, dt * 6);
  s.pit += (clamp(s.air ? s.vy * 0.02 : Math.atan(lie.slope), -0.6, 0.6) - s.pit) * Math.min(1, dt * (s.air ? 5 : 15));
  g.y = s.y;
  // The view follows the nose, a touch toward where the sled is really going.
  const way = sp > 6 ? Math.atan2(s.vx, -s.vz) : s.h;
  g.yaw = wrap(g.yaw + wrap(s.h + clamp(wrap(way - s.h), -0.4, 0.4) * 0.35 - g.yaw) * Math.min(1, dt * 5));
  g.pitch += (s.pit * 0.35 - 0.05 - g.pitch) * Math.min(1, dt * 3);
  // ——— lamps ———
  const n = GATES[s.gate];
  const dx = g.x - n.x,
    dz = g.z - n.z,
    nf = forward(n.h),
    past = dx * nf[0] + dz * nf[2],
    side = Math.abs(dx * -nf[2] + dz * nf[0]);
  if (past > 0 && Math.hypot(dx, dz) < 90) {
    const good = side < SLED.gate;
    s.gate++;
    if (good) {
      s.left += 0.6;
      event(g, "gate", [n.x, height(n.x, n.z) + 4, n.z], 1, "");
    } else {
      s.left -= 3;
      event(g, "gate", null, 0.2, "Missed the lamps: −3 s");
    }
  }
  if (g === lead) s.left -= dt;
  s.storm = clamp(1 - s.left / time, 0, 1);
  if (s.gate >= GATES.length) {
    g.props.left = Math.round(s.left);
    return next(g);
  }
  if (g === lead) Object.assign(g.goal!, { x: GATES[s.gate].x, z: GATES[s.gate].z, n: s.gate + " of " + GATES.length });
  if (Math.hypot(dx, dz) > 700) wrecked(g, g.mission === "descent" ? "Off the golden road. Follow the lamps." : "Lost in the open sand. Follow the lamps.");
  else if (lead.sled!.left <= 0) die(g, g.mission === "descent" ? "The palace guns found their range." : "The storm took the road.");
  else if (s.hull <= 0) wrecked(g, "The sled is scrap.");
}

export function stepMission(g: Sun, dt: number) {
  const scene = sceneOf(g);
  if (!scene) return;
  if ((g.mode === "walk" || (g.mode === "still" && g.mission.startsWith("r_"))) && g.stage !== "swallow" && g.stage !== "arrive" && !g.props.leaving && g.fade > 0 && g.stage !== "wake") g.fade = Math.max(0, g.fade - dt * 1.1);
  if (g.bars > 0 && !g.arena && SAGA[g.mission + "." + g.stage]) g.bars = Math.max(0, g.bars - dt);
  if (g.bars > 0 && ["cut", "supplies", "patrol", "cross", "ring", "circle", "oath", "garrison", "first"].includes(g.stage)) g.bars = Math.max(0, g.bars - dt);
  // Spoken lines.
  const lines = stageLines(g.mission, g.stage, g.save);
  while (g.line < lines.length && g.st >= lines[g.line][0]) say(g, lines[g.line++][1]);
  if (g.queue.length > 1) g.queue.sort((a, b) => a.t - b.t);
  if (g.queue.length && g.time >= g.queue[0].t) say(g, g.queue.shift()!.s);
  if (g.sub && g.time > g.subUntil) g.sub = "";
  if (g.card && g.time > g.cardUntil) g.card = null;
  // Things in reach, for each of us.
  const stage = g.stage,
    phase = g.phase;
  for (const p of together(g) ? [...g.party] : g.party) {
    if (p.down || p.away) p.prompt = null;
    else inReach(p, scene);
    if (g.stage !== stage || g.phase !== phase) return;
  }
  stepSaga(g, dt);
  if (g.stage !== stage || g.phase !== phase) return;
  scene.step?.(g, dt);
  if (g.stage !== stage) return;
  callbacks(g);
  if (!together(g)) return;
  // What the scene asks of the leader, it asks of anyone standing in the same place.
  if (g.prompt) for (const p of g.party) if (p !== g && !p.prompt && !p.down && (g.mode !== "walk" || gapTo(p, g.prompt) < 4)) p.prompt = g.prompt;
}
function inReach(g: Sun, scene: Scene) {
  g.prompt = null;
  const list = g.mode === "walk" ? [...(scene.things?.(g) ?? []), ...fallen(g).map((p) => ({ x: p.x, y: p.y + 0.9, z: p.z, t: "Lift " + p.name + " up", r: 2.5, go: () => lift(g, p) }) as Thing)] : [];
  let best: Thing | null = null;
  for (const t of list) {
    const d = Math.hypot(t.x - g.x, t.z - g.z);
    if (d < t.r && (!best || d < Math.hypot(best.x - g.x, best.z - g.z))) best = t;
  }
  if (best) {
    g.prompt = { x: best.x, y: best.y, z: best.z, t: best.t, act: best.act ?? "interact", ...(best.door ? { door: true } : {}) };
    // One-handed play takes what it walks up to.
    if (pressed(g, "interact") || (g.cinema && Math.hypot(best.x - g.x, best.z - g.z) < 1.6 && g.st > 1)) {
      best.go();
      g.prompt = null;
    }
  }
}

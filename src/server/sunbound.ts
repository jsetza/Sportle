/**
 * SUNBOUND — The Shattered Dominion, on the server: one player per room, or up to four friends in
 * one world (sunboundparty.ts). Each has two ways to play at the same time (a phone katana and
 * their display's keyboard and mouse). Input is checked here, the
 * world steps at 120 Hz, and the display and the phone each get their own snapshot.
 */
import { adviceView, slowed, tempo } from "./sunboundadvice.ts";
import { MOST_TURN, PITCH, TUNE, BUTTONS, DODGE, TUNING as C, clamp, forward, parseInput, tellOf, wrap, type FoeView, type SunPhone, type SunView, isPose, POSE_LIST } from "../shared/sunbound.ts";
import { ARMS, GUN, MIRAGE, POOL, isGun, meant } from "../shared/sunboundarms.ts";
import { campaignOf, checkpointFor, emptySave, isCampaign, missionOf, readSave, routeOf, stageOf } from "../shared/sunboundstory.ts";
import { CUES, REVEALS } from "../shared/sunboundguide.ts";
import { isLevel } from "../shared/sunboundwar.ts";
import { courseOf, ground } from "../shared/sunboundworld.ts";
import { stepFoes } from "./sunboundai.ts";
import { BLAST, WARD } from "./sunboundcrowd.ts";
import { askPose } from "./sunboundaura.ts";
import { danger, inPath, landsIn, spread } from "./sunbounddodge.ts";
import { readyIn, startSwing, stepPlayer } from "./sunboundfight.ts";
import { hasFlask, kitView } from "./sunboundguns.ts";
import { chosen, lookTo, looked, nearly, steered } from "./sunboundthumb.ts";
import { guideFor } from "./sunboundguide.ts";
import { announce, bring, smash, spireView } from "./sunboundspire.ts";
import { wake, wrathView } from "./sunboundwrath.ts";
import type { Machine, MachineKind, SpireAttack } from "../shared/sunboundspire.ts";
import { next, resume, retry, startMission, stepMission } from "./sunboundmission.ts";
import { dimmed, dismissed, endReveal, held, offerCue, offerReveal, pushed, stepReveal } from "./sunboundreveal.ts";
import { apart, crewOf, dodgeOf, friendsOf, gather, joinParty, cleanName, leaveParty, minded, phoneState, recover, poseOf } from "./sunboundparty.ts";
import { SPECS, byPhone, event, leadOf, newControl, newSun, sameCampaign, spawn, together, useSave, type Control, type Sun } from "./sunboundstate.ts";
export { joinParty, leaveParty, leadOf, newSun, type Sun };

/** A phone took the katana (again). Presses it made before the drop are not replayed. */
export function phoneJoins(g: Sun, hand: unknown) {
  const old = g.phone;
  g.phone = { ...newControl(), seq: old.seq, last: old.last, slash: old.slash, seen: Date.now() };
  g.hand = hand === "left" ? -1 : 1;
  g.phoneSeen = true;

  return { seq: old.seq, slash: old.slash };
}
/** The phone says it is going: its screen locked, or its page was shut. The world waits at once. */
export function phoneLeaves(g: Sun, now = Date.now()) {
  g.phone.mv = [0, 0];
  if (!g.phone.seen) return;
  // In a fight it is missed: seen long ago, but not never. Put away between missions, it isn't.
  g.phone.seen = g.phase === "play" ? 1 : 0;
  // Anything it sent before this and that is still on its way comes too late.
  g.phone.last = Math.max(g.phone.last, now);
  missing(leadOf(g), now);
}
/**
 * A katana that drops out mid-fight pauses the world until it comes back or someone resumes.
 * With friends the world goes on: that player falls back to their keys until it returns.
 */
function missing(g: Sun, now: number) {
  const out = (p: Sun) => p.phone.seen > 0 && now - p.phone.seen > C.timeout,
    drop = (p: Sun) => Object.assign(p.phone, { seen: 0, ready: false });
  if (together(g)) return void g.party.filter(out).forEach(drop);
  if (!g.phoneSeen || !out(g) || g.phase !== "play" || g.paused) return;
  drop(g);
  if (now - g.tv.seen < C.timeout && g.time - g.lastKeys < 8) return;
  g.paused = g.lost = true;
}
/** The display's page (re)opened: forget its old counters. */
export function displayJoins(g: Sun) {
  g.tv = { ...newControl(), seq: g.tv.seq, last: g.tv.last, slash: g.tv.slash, seen: Date.now() };
  return { seq: g.tv.seq, slash: g.tv.slash };
}
export function sunInput(g: Sun, from: "phone" | "tv", a: Record<string, unknown>, now = Date.now()) {
  const c: Control = g[from];
  const was = c.seen;
  const i = parseInput(a);
  if (!i || i.seq <= c.seq || i.t <= c.last || i.t > now + C.future || now - i.t > C.stale) return false;
  if (now - c.window >= 1000) {
    c.window = now;
    c.count = 0;
  }
  if (++c.count > C.rate) return false;
  c.seq = i.seq;
  c.last = i.t;
  c.seen = now;
  if (from === "phone") {
    c.ready = i.ready;
    c.hz = i.hz;
    c.tip = i.tip;
    c.lag = i.lag;
    if (i.q) c.q = i.q;
    if (i.off) c.off = i.off;
    if (g.lost && i.ready) {
      g.lost = false;
      g.paused = false;
    }
  }
  c.mv = i.mv;
  c.sprint = i.sprint;
  c.guard = i.guard;
  c.still = i.still;
  c.hold = i.hold;
  c.lob = i.lob;
  c.ease = i.ease;
  c.go = i.go;
  // A look at the place is playing: nothing reaches the game but the wish to get on with it.
  const wait = !!g.reveal;
  if (g.reveal && g.phase === "play" && !g.paused) pushed(g, i.mv, now - was);
  // How old the picture was that they were looking at. A phone's owner watches the same display.
  if (from === "tv" && i.view) g.kit.back = clamp(g.time - i.view, 0, 0.35);
  // Looking is sent as running totals; apply what is new. The view on the display already turned.
  if (c.look && g.phase === "play" && !g.paused && !wait) {
    const dx = clamp(i.look[0] - c.look[0], -MOST_TURN, MOST_TURN),
      dy = clamp(i.look[1] - c.look[1], -3, 3);
    if (Math.hypot(dx, dy) > 0.002) from === "phone" ? looked(g) : steered(g);
    // Turned away from whoever was locked: that is letting go of them, not something to be pulled back from.
    if (g.lock && from === "tv" && Math.abs(dx) + Math.abs(dy) > 0.001) {
      g.aside = g.time - g.lookedAt > 0.5 ? dx : g.aside + dx;
      g.lookedAt = g.time;
      if (Math.abs(g.aside) > 0.55) (g.lock = 0), (g.aside = 0);
    }
    g.yaw = wrap(g.yaw + dx);
    g.pitch = clamp(g.pitch + dy, PITCH[0], PITCH[1]);
  }
  c.look = i.look;
  c.ack = i.look;
  const live = g.phase === "play" && !g.paused && !wait;
  if (c.btn)
    BUTTONS.forEach((b, k) => {
      const n = clamp(i.btn[k] - c.btn![k], 0, 3);
      if (!n) return;
      if (b === "route") {
        const to = g.phase === "play" && from === "phone" && live ? guideFor(g)?.at : null;
        if (to) lookTo(g, to);
        return void (g.phase === "play" && event(g, "route"));
      }
      if (b !== "recentre" && !g.paused && g.phase === "play" && wait) return void dismissed(g);
      if (g.phase === "dead" && (b === "interact" || b === "dodge") && g.st > 1.2) retry(g);
      else if (live) g.press[b] = Math.min(3, (g.press[b] ?? 0) + n);
      if (from === "tv" && b !== "recentre" && b !== "interact") touchKeys(g);
    });
  c.btn = i.btn;
  if (i.pick && live) g.pick = i.pick;
  if (i.pose && i.pose[0] > g.poseAsk) {
    g.poseAsk = i.pose[0];
    if (live) askPose(g, POSE_LIST[i.pose[1]]);
  }
  if (from === "tv" && (i.guard || i.hold)) touchKeys(g);
  if (i.slash && i.slash.id > c.slash) {
    c.slash = i.slash.id;
    // A weapon asked for after this cut is a new wish, even if it is the same weapon as before it.
    c.arm = 0;
    if (wait && !g.paused) dismissed(g);
    if (live && (from === "tv" || meant(g.kit.arm, i.hold, i.slash.p))) {
      if (from === "tv") touchKeys(g);
      const { auto, ...cut } = i.slash;
      // A question is answered by a side the player names, never by one that was picked for them.
      if (!auto || !g.choice) startSwing(g, auto ? chosen(g, cut) : from === "phone" && c.ease ? nearly(g, cut) : cut, now);
    }
  }
  // Sent with a few packets in a row, so a lost one doesn't matter; it counts once. In a message
  // that has a cut as well, the cut came first.
  if (i.arm && i.arm !== c.arm && live) {
    g.kit.want = ARMS[i.arm - 1];
    if (from === "tv") touchKeys(g);
  }
  c.arm = i.arm;
  return true;
}
/** The keyboard or mouse took the sword; the phone gets it back a moment after they stop. */
function touchKeys(g: Sun) {
  g.lastKeys = g.time;
}
/** The save a page starts from, in the campaign it says it is for. Nothing is written if the two don't agree. */
function take(g: Sun, a: Record<string, unknown>) {
  if (a.campaign !== undefined && !isCampaign(a.campaign)) throw Error("Unknown campaign");
  const s = a.save === undefined ? (isCampaign(a.campaign) ? g.slots[a.campaign] : g.save) : readSave(a.save);
  if (isCampaign(a.campaign) && campaignOf(s) !== a.campaign) throw Error("That save belongs to the other campaign");
  useSave(g, s);
  sameCampaign(g);
}
/** Which of Reenacted's pictures the leader hasn't seen yet, or wants every time. */
const cuesIn = (v: unknown) => Object.keys(CUES).filter((c) => Array.isArray(v) && v.includes(c));
export function sunAct(g: Sun, a: Record<string, unknown>) {
  const act = String(a.do ?? "");
  if (act === "start" || act === "continue" || act === "restart" || act === "menu") {
    g.soon = "";
    g.show = false;
    g.cues = [];
    g.reveal = null;
  }
  if (act === "start") {
    take(g, a);
    g.show = a.reveal === true;
    g.cues = cuesIn(a.cues);
    startMission(g, String(a.mission ?? routeOf(g.save.c)[0].id));
  } else if (act === "continue") {
    take(g, a);
    g.cues = cuesIn(a.cues);
    if (!g.save.at) throw Error("No checkpoint saved yet");
    // Only one that is still ahead: coming back to a place is not arriving there.
    const stages = missionOf(g.save.at.m)!.stages.map((s) => s.id);
    g.show = a.reveal === true && stages.indexOf(REVEALS[g.save.at.m]?.stage) > stages.indexOf(g.save.at.s);
    startMission(g, g.save.at.m, g.save.at.s);
  } else if (act === "retry") {
    if (g.phase === "dead") retry(g);
  } else if (act === "restart") {
    if (!g.mission) throw Error("Nothing to restart");
    startMission(g, g.mission);
  } else if (act === "menu") {
    g.phase = "menu";
    g.paused = false;
    g.lost = false;
    g.foes = [];
    g.allies = [];
    g.choice = null;
    g.hush = false;
    g.worm = null;
    g.ride = null;
    for (const p of g.party) {
      p.sled = p.prompt = null;
      p.down = 0;
    }
    g.sub = "";
    g.card = null;
    g.queue = [];
  } else if (act === "skip") {
    // Only scenes with nothing to do can be skipped, and a look at the place is one of them.
    if (g.reveal && g.phase === "play") {
      if (!g.seat) endReveal(g);
    } else if (g.phase === "play" && g.stage === "fall" && g.st < 30) {
      // In Reenacted what is skipped is the picture, never the lever in the middle of it.
      const to = !g.props.again || g.props.lever || g.st >= 25.5 ? 30 : 17.4;
      if (g.st < to) (g.st = to), g.props.again && (g.props.blink = to);
    }
    else if (g.phase === "play" && g.mission === "lessons") next(g);
  } else if (act === "pause" || act === "resume") {
    if (g.phase === "play") {
      g.paused = act === "pause";
      g.lost = false;
    }
  } else if (act === "party") {
    // Friends may join by the room's code only while this is on.
    g.open = a.open === true;
    g.viewed = Date.now();
    if (typeof a.name === "string") g.name = cleanName(a.name) || g.name;
  } else if (act === "pose") {
    if (isPose(a.k) && !g.paused) askPose(g, a.k);
  } else if (act === "prepare") {
    // The host is about to start: everyone's page gets the models ready meanwhile.
    g.soon = typeof a.mission === "string" && missionOf(a.mission) ? a.mission : "";
    for (const p of g.party) p.ready = "";
  } else if (act === "ready") {
    g.ready = typeof a.mission === "string" ? a.mission.slice(0, 20) : "";
  } else if (act === "tune") {
    const now = { ...g.tune };
    for (const k of Object.keys(TUNE) as (keyof typeof TUNE)[]) if (typeof a[k] === "number" && Number.isFinite(a[k])) now[k] = clamp(a[k] as number, ...TUNE[k]);
    if (a.again === true) now.again++;
    now.n++;
    now.by = a.by === "phone" ? "phone" : "tv";
    g.tune = now;
  } else if (act === "regroup") {
    if (g.phase === "play" && g.seat && !g.down && g.mode === "walk") gather(g, g);
  } else if (act === "options") {
    if (typeof a.cinema === "boolean") g.cinema = a.cinema;
    if (a.assist === 0 || a.assist === 1 || a.assist === 2) g.assist = a.assist;
    if (typeof a.auto === "boolean") g.auto = a.auto;
    if (a.hints === 0 || a.hints === 1 || a.hints === 2) g.hints = a.hints;
    if (isLevel(a.level) && !g.seat) g.level = a.level;
    if (a.hand === "left" || a.hand === "right") g.hand = a.hand === "left" ? -1 : 1;
    if (typeof a.upright === "boolean") g.props.upright = a.upright ? 1 : 0;
    if (typeof a.all === "boolean") {
      if (a.all) g.save.all = true;
      else delete g.save.all;
      g.saves++;
    }
  } else if (act === "test" && process.env.SPORTLE_TEST === "1") testAid(g, a);
  else throw Error("Unknown action");
}
/** Tests and screenshots only (SPORTLE_TEST=1): jump to a stage, or set a few numbers. */
function testAid(g: Sun, a: Record<string, unknown>) {
  if (typeof a.seed === "number") g.seed = a.seed >>> 0;
  if (typeof a.mission === "string" || isCampaign(a.campaign)) {
    const c = isCampaign(a.campaign) ? a.campaign : routeOf(g.save.c).some((m) => m.id === a.mission) || !routeOf("reenacted").some((m) => m.id === a.mission) ? campaignOf(g.save) : "reenacted";
    if (c !== campaignOf(g.save)) useSave(g, g.slots[c] ?? emptySave(c)), sameCampaign(g);
  }
  // What the run is to remember, before the mission reads it.
  if (a.picks && typeof a.picks === "object") g.save.picks = { ...(a.picks as Record<string, string>) };
  if (Array.isArray(a.done)) g.save.done = Object.fromEntries((a.done as string[]).map((m) => [m, g.save.done[m] ?? { t: 1, d: 0 }])) as Sun["save"]["done"];
  if (typeof a.mission === "string") {
    g.save.all = true;
    startMission(g, a.mission);
    g.reveal = null;
    if (typeof a.stage === "string" && stageOf(a.mission, a.stage)) {
      g.save.at = { m: a.mission, s: a.stage, t: 0, d: 0 };
      startMission(g, a.mission, a.stage);
      // Scenes between checkpoints too, exactly as asked.
      if (g.stage !== a.stage) resume(g, a.stage);
    }
  }
  // The opening pictures, held at one moment of them.
  if (typeof a.look === "number") {
    if (!g.reveal) (g.show = true), (g.cues = cuesIn(Object.keys(CUES))), offerReveal(g, false);
    const mid = Object.keys(CUES).find((c) => CUES[c].mid && CUES[c].mission === g.mission && CUES[c].stage === g.stage);
    if (!g.reveal && mid) offerCue(g, mid);
    if (g.reveal) g.reveal.t = a.look;
    // One that shows what is really happening: from its first moment, as the world does it.
    if (g.reveal?.live) { delete g.props.wake; g.props.razed = 0; g.wrath = null; wake(g); }
  }
  if (Array.isArray(a.at)) {
    g.x = Number(a.at[0]);
    g.z = Number(a.at[1]);
    g.y = a.at[2] === undefined ? ground(g.x, g.z, 1e4) : Number(a.at[2]);
  }
  if (typeof a.yaw === "number") g.yaw = a.yaw;
  if (typeof a.pitch === "number") g.pitch = a.pitch;
  if (typeof a.st === "number") g.st = a.st;
  if (typeof a.hp === "number") g.hp = a.hp;
  if (typeof a.arm === "string" && ARMS.includes(a.arm as "blade")) Object.assign(g.kit, { arm: a.arm, swap: 0 });
  if (Array.isArray(a.party))
    for (const o of a.party as Record<string, unknown>[]) {
      const p = g.party.find((q) => q.seat === o.seat);
      if (!p || p === g) continue;
      testAid(p, { at: o.at, yaw: o.yaw, pitch: o.pitch, hp: o.hp, arm: o.arm });
      if (typeof o.down === "number") Object.assign(p, { down: o.down, hp: 0 });
    }
  if (a.props && typeof a.props === "object") Object.assign(g.props, a.props);
  // One enemy, a chosen way through a chosen blow, and the world almost still: to look at.
  if (a.foe && typeof a.foe === "object") {
    const o = a.foe as { k: Sun["foes"][number]["k"]; d?: number; side?: number; atk: string; f: number; hp?: number },
      d = o.d ?? 2.8,
      h = g.yaw + (o.side ?? 0),
      f = spawn(g, o.k, g.x + Math.sin(h) * d, g.z - Math.cos(h) * d, { h: h + Math.PI, y: g.y, seen: true, notice: 1, s: "wind", next: 1e9, prey: g.seat });
    f.atk = SPECS[o.k].attacks.find((x) => x.name === o.atk) ?? SPECS[o.k].attacks[0];
    f.span = f.atk.wind;
    f.a = f.span * (o.f ?? 0);
    if (typeof o.hp === "number") f.hp = o.hp;
    if (a.ward) f.ward = WARD.time;
  }
  // Stormspire: machines in a chosen moment of a chosen state, something announced, something broken.
  if (a.tower && typeof a.tower === "object" && g.spire) {
    const o = a.tower as { m?: { k: MachineKind; x: number; z: number; h?: number; s?: Machine["s"]; a?: number; span?: number }[]; a?: Omit<SpireAttack, "id" | "at">; smash?: string[]; quiet?: boolean };
    if (o.quiet) g.spire.due = g.spire.hook = 1e9, (g.spire.a = []), (g.spire.m = []), (g.props.rest = 0);
    for (const q of o.m ?? []) { const m = bring(g, q.k, q.x, q.z); if (m) Object.assign(m, { h: q.h ?? 0, s: q.s ?? m.s, a: q.a ?? 0, span: q.span ?? 9e3 }); }
    if (o.a) announce(g, { ...o.a, at: g.time });
    for (const id of o.smash ?? []) smash(g, id, true);
  }
  if (Array.isArray(a.blasts)) for (const [x, z, t] of a.blasts as number[][]) g.blasts.push({ id: ++g.foeId, x: g.x + x, z: g.z + z, y: ground(g.x + x, g.z + z, g.y + 1), r: BLAST.r, t: t * BLAST.wait, done: false });
  if (typeof a.stop === "number") g.stop = a.stop;
  if (typeof a.dodge === "string") g.dodge = { t: DODGE.kinds[a.dodge as "left"].dur * 0.35, x: -forward(g.yaw)[2], z: forward(g.yaw)[0], k: a.dodge as "left", safe: 0.2, dur: DODGE.kinds[a.dodge as "left"].dur, speed: 0, fx: g.x, fz: g.z, clean: false };
  // A deed just done: so many seconds ago.
  if (typeof a.thread === "number") g.props["thread" + g.seat] = g.time - a.thread;
  if (typeof a.silent === "number") g.props["silent" + g.seat] = g.time - a.silent;
  if (g.beam && a.beam && typeof a.beam === "object") Object.assign(g.beam, a.beam);
  if (a.kill === true) for (const f of g.foes) if (f.s !== "dead" && f.k !== "dummy" && f.k !== "partner") Object.assign(f, { hp: 0, s: "dead", a: 0, phase: 2 });
}
/** What a friend's own screen may ask for: their settings, and a way back to the others. */
export const FRIEND_ACTS: readonly string[] = ["options", "retry", "regroup", "ready", "tune"];
export function stepSun(g: Sun, now = Date.now()) {
  stepOnce(g, now);
  // Someone skipped a look that plays over a moving scene: its last seconds, all at once.
  while (g.reveal?.rush && g.phase === "play" && !g.paused) stepOnce(g, now);
}
function stepOnce(g: Sun, now: number) {
  const many = together(g);
  if (many) minded(g, now);
  missing(g, now);
  if (g.paused || g.phase === "menu" || g.phase === "done") return;
  if (stepReveal(g)) return;
  // The first of each danger is met in slow time.
  const whole = C.dt * tempo(g, C.dt);
  let dt: number = whole;
  g.time += dt;
  g.st += dt;
  // Something is being shown that is really happening: everybody holds still for it, and the war doesn't.
  if (g.reveal?.live) {
    if (g.phase === "play") stepMission(g, whole);
    return;
  }
  if (g.phase === "dead") {
    g.bars = Math.min(1, g.bars + dt);
    stepFoes(g, dt * 0.35);
    return;
  }
  g.run += dt;
  if (many) {
    // Hit-stop is felt by the one who struck; it can't hold the world still for the others.
    for (const p of g.party) {
      let own = dt;
      if (p.stop > 0) {
        p.stop -= dt;
        own *= 0.06;
      }
      stepPlayer(p, own * (p.slow > 0 ? 0.8 : 1), now);
    }
    apart(g, dt);
    stepFoes(g, dt * (g.party.some((p) => p.slow > 0) ? 0.32 : 1));
    if (g.phase === "play") stepMission(g, whole);
    recover(g);
    return;
  }
  // Hit-stop: a heartbeat where steel meets steel.
  if (g.stop > 0) {
    g.stop -= dt;
    dt *= 0.06;
  }
  stepPlayer(g, dt * (g.slow > 0 ? 0.8 : 1), now);
  // Alone, the moment after a perfect dodge really does stretch. With friends it only looks that way.
  stepFoes(g, dt * (g.slow > 0 ? 0.32 : g.evade > 0 ? 0.34 : 1));
  if (g.phase === "play") stepMission(g, whole);
}

const r2 = (v: number) => Math.round(v * 100) / 100,
  r3 = (v: number) => Math.round(v * 1000) / 1000,
  r4 = (v: number) => Math.round(v * 10000) / 10000;
function round<T extends object>(o: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) out[k] = typeof v === "number" ? r3(v) : v;
  return out as T;
}
export function sunView(g: Sun, now = Date.now()): SunView {
  g.viewed = now;
  const phone = phoneState(g, now),
    many = together(g),
    pace = (g.stop > 0 ? 0.06 : 1) * (g.slow > 0 ? 0.8 : 1) * slowed(g),
    tip = adviceView(g);
  // A friend's sled has its own next pair of lamps.
  const gate = g.seat && g.sled && g.goal ? courseOf(g.mission).gates[Math.min(g.sled.gate, g.sled.of - 1)] : null;
  const s = g.swing;
  const ride = g.ride;
  const signal = (f: Sun["foes"][number]): Partial<FoeView> => {
    const t = landsIn(f),
      a = f.atk;
    if (t === null || !a) return {};
    return { tell: tellOf(a), at: f.mark ? -1 : many && inPath(g, f) ? g.seat : f.prey, in: r3(t), ...(a.ring || a.raw ? { area: r2(a.ring ?? danger(a)), wide: r2(spread(a)) } : {}) };
  };
  const foe = (f: Sun["foes"][number]): FoeView => ({
    id: f.id, ...(f.man >= 0 ? { man: f.man } : {}), k: f.k, x: r2(f.x), y: r2(f.y), z: r2(f.z), h: r3(f.h), s: f.s, f: r3(f.span ? Math.min(1, f.a / f.span) : 0), a: r2(f.a),
    hp: r3(clamp(f.hp / SPECS[f.k].hp, 0, 1)), g: f.g === null ? null : r2(f.g), c: r2(f.atk?.line ?? 9), heavy: !!f.atk?.raw, seen: f.seen, v: f.v === null || g.time - f.vAt > 5 ? null : r2(f.v),
    sp: r2(f.poise / SPECS[f.k].poise), phase: f.phase, n: r2(f.seen ? 1 : f.notice), ...signal(f), ...(f.ward > 0 ? { ward: r2(f.ward / WARD.time) } : {}), ...(f.rage ? { rage: true } : {}), ...(f.last && f.s === "broken" ? { last: true } : {}), ...(f.fin ? { fin: f.fin.map(r2) as [number, number, number], finBy: f.finBy } : {}),
  });
  return {
    phase: g.phase, paused: g.paused, lost: g.lost, time: r3(g.time), campaign: campaignOf(leadOf(g).save), mission: g.mission, stage: g.stage, st: r3(g.st), ...(pace < 1 ? { pace: r2(pace) } : {}),
    x: r3(g.x), y: r3(g.y), z: r3(g.z), yaw: r4(g.yaw), pitch: r4(g.pitch), ack: g.tv.ack, seq: g.tv.seq,
    // Before a mission the display shows the phone's blade straight away, to calibrate against.
    bq: (g.phase === "menu" && g.phone.q ? g.phone.q : g.bq).map(r4) as SunView["bq"], bp: g.bp.map(r3) as SunView["bp"], speed: r2(Math.hypot(g.vx, g.vz)),
    pose: poseOf(g), iai: r2(g.iai), hp: r2(Math.max(0, g.hp)), sta: r2(g.sta), focus: r2(g.focus), guard: g.guard, drawn: g.drawn,
    sw: s ? { id: s.id, f: r3(s.t / s.dur), dx: r3(s.dx), dy: r3(s.dy), k: s.k, p: r2(s.p), c: s.charged >= 1, s: s.style } : null,
    dodge: dodgeOf(g), wait: r2(Math.max(0, g.dodgeAt - g.time)), evade: r2(g.evade), counter: r2(Math.max(0, g.counter - g.time)),
    edge: g.readyAt > g.time ? [r2(g.readyAt - g.time), r2(readyIn(g))] : null,
    lock: g.lock, slow: r2(g.slow), ab: g.ab, cool: g.cool.map(r2),
    foes: g.foes.map(foe), allies: g.allies.map(foe), choice: g.choice ? { id: g.choice.id, q: g.choice.q, a: g.choice.a, an: g.choice.an, b: g.choice.b, bn: g.choice.bn, on: g.choice.on } : null, level: g.level, blade: g.save.blade ?? "star", lag: Math.round(g.phone.lag),
    props: g.props, goal: gate ? { t: g.goal!.t, x: gate.x, z: gate.z, n: g.sled!.gate + " of " + g.sled!.of } : g.goal, prompt: g.prompt, guide: held(g) ? null : guideFor(g), reveal: g.reveal ? { id: g.reveal.id, n: g.reveal.n, t: r3(g.reveal.t), of: g.reveal.of, over: g.reveal.over, ...(g.reveal.pace ? { pace: g.reveal.pace } : {}), ...(ahead(g) ?? {}) } : null, fade: r3(dimmed(leadOf(g))), bars: r3(g.bars), sub: held(g) && !CUES[g.reveal!.id] ? "" : g.sub, card: g.card, events: g.events,
    worm: g.worm ? g.worm.flatMap((p) => p.map((v) => Math.round(v * 20) / 20)) : null,
    ride: ride ? (round({ s: ride.s, of: ride.of, steer: ride.steer, sp: ride.sp, trust: ride.trust, bal: ride.bal, off: ride.off, lane: ride.lane, bolt: ride.bolt, anchors: ride.anchors, beat: ride.beat, hits: ride.hits, warn: ride.warn }) as SunView["ride"]) : null,
    sled: g.sled ? (round({ ...g.sled }) as SunView["sled"]) : null,
    cinema: g.cinema, phone, input: byPhone(g, now) ? "phone" : "keys", lastDir: g.lastDir, save: g.saves + "|" + JSON.stringify(g.save), past: pastOf(leadOf(g)), hand: g.hand, tod: r4(g.tod), count: g.deaths, hz: Math.round(g.phone.hz), tip: r2(g.phone.tip),
    soon: g.soon, tune: g.tune, seat: g.seat, open: g.open, down: r2(g.down), crew: g.open || many ? crewOf(g, now) : [], friends: many && g.phase !== "menu" ? friendsOf(g) : [],
    kit: kitView(g), pools: g.pools.map((p) => ({ id: p.id, x: r2(p.x), y: r2(p.y), z: r2(p.z), f: r3(1 - p.t / POOL.life) })),
    blasts: g.blasts.filter((b) => b.t > 0 && !b.done).map((b) => ({ id: b.id, x: r2(b.x), y: r2(b.y), z: r2(b.z), r: r2(b.r), f: r3(Math.min(1, b.t / BLAST.wait)) })),
    mirages: g.mirages.map((m) => ({ id: m.id, x: r2(m.x), y: r2(m.y), z: r2(m.z), h: r2(m.h), f: r3(Math.max(0, 1 - m.t / MIRAGE.life)), seat: m.seat })),
    stones: g.stones.map((s) => ({ id: s.id, k: s.k, x: r2(s.p[0]), y: r2(s.p[1]), z: r2(s.p[2]) })),
    beam: g.beam ? { x: r2(g.beam.x), z: r2(g.beam.z), on: r2(g.beam.on), open: r2(g.beam.open), k: g.beam.mode, t: r2(Math.max(0, g.beam.t)), lens: g.beam.lens, chips: g.beam.chips } : null, burn: r2(g.burn), lit: g.lit, army: g.army?.view ?? null, spire: spireView(g), ...(g.wrath?.a.length ? { wrath: wrathView(g) } : {}), ...(tip ? { advice: tip } : {}),
  };
}
const pastOf = (g: Sun) => [...Object.keys(g.save.done), ...Object.entries(g.save.picks ?? {}).map(([k, v]) => k + "=" + v)].join();
const ahead = (g: Sun) => { const to = guideFor(g)?.at; return to ? { to: to.map(r2) as [number, number, number] } : null; };
const near = (g: Sun) => { const at = held(g) ? null : guideFor(g)?.at; return !!at && Math.hypot(at[0] - g.x, at[2] - g.z) < 4; };
/** The next step on a phone's small screen: the words and the count. */
function said(g: Sun) {
  const s = held(g) ? null : guideFor(g);
  return !s ? "" : s.t + (s.of ? "  ·  " + (s.n ?? 0) + " of " + s.of : "") + (s.pct !== undefined ? "  ·  " + s.pct + "%" : "") + (s.left !== undefined ? "  ·  " + s.left + " s" : "");
}
/** Stages where a hand on something is steered by leaning, apart from riding and the sled. */
const STEERS: ReadonlySet<string> = new Set(["r_shore.spirepush", "r_crown.climb", "r_crown.bridge"]);
export function sunPhone(g: Sun): SunPhone {
  const k = kitView(g), tip = adviceView(g);
  const mode = g.mode === "ride" ? "ride" : g.mode === "sled" ? "sled" : "blade";
  return {
    ...(g.readyAt > g.time ? { edge: r2(g.readyAt - g.time) } : {}),
    seat: g.seat, down: g.down > 0, phase: g.phase, paused: g.paused, mission: missionOf(g.mission)?.name ?? "", stage: g.stage, hp: Math.round(g.hp), sta: Math.round(g.sta), wait: r2(Math.max(0, g.dodgeAt - g.time)), breath: g.sta >= DODGE.cost * 0.5, counter: g.counter > g.time, focus: r2(g.focus), ab: g.ab, cool: g.cool.map((c) => Math.ceil(c)),
    prompt: g.prompt?.t ?? "", ...(g.prompt?.act === "slash" ? { act: "slash" as const } : {}), ...(g.mode === "ride" || g.mode === "sled" || STEERS.has(g.mission + "." + g.stage) || guideFor(g)?.k === "steer" ? { steer: true as const } : {}), goal: said(g) ? "" : (g.goal?.t ?? ""), guide: said(g), reveal: !!g.reveal, near: near(g), buzz: g.buzz, lock: !!g.lock, drawn: g.drawn, cinema: g.cinema, mode, sub: held(g) && !CUES[g.reveal!.id] ? "" : g.sub, choice: g.choice && !g.seat ? [g.choice.a, g.choice.b] : null, handSet: g.hand, tune: g.tune,
    arm: k.arm, guns: k.has, n: k.n, load: isGun(k.arm) ? r2(k.arm === "glass" ? k.load || k.n / GUN.glass.mag : k.next) : 0, gear: k.gear, gears: k.gears.length, flask: hasFlask(g), left: k.left, sips: k.sips, drink: k.drink > 0, ...(tip ? { tip: tip.k } : {}),
  };
}

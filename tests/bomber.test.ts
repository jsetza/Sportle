/**
 * Sportle Bomber Missions: bomb ballistics and the bombsight, torpedo and skip-bomb windows,
 * dive-bombing cues, engines (damage, yaw, fire, extinguisher), fuel and the RTB warning, flak,
 * the trigger system, every mission flown to at least one star by the scripted planner, spawn and
 * target placement, unlock order, saved progress, the gunner's turret from phone orientation, the
 * AI gunner, phones that aren't in the mission, and drop → autopilot → rejoin. All randomness is
 * seeded; sensor input is synthetic.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { HEAVY, burnEngine, extinguish, fuelUse, heavyStep, hurtEngine, newCraft, newEngines, thrust } from "../src/shared/aircraft.ts";
import type { FlightEnv, HeavyControls } from "../src/shared/aircraft.ts";
import { diveCue, dropBomb, dropSkip, dropTorpedo, flakBurst, flakDamage, sightPoint, skipWindow, stepBomb, stepSkip, stepTorpedo, torpedoWindow } from "../src/shared/munitions.ts";
import { TARGET_INFO, TUNING, buildWorld, cleanProgress, condMet, dueTriggers, emptyProgress, groundAt, heightAt, inSolid, record, rng, starsFor, turretAim, turretDir, turretFrom, unlocked } from "../src/shared/bomber.ts";
import type { Bomber, TriggerCtx, TriggerDef } from "../src/shared/bomber.ts";
import { CHAPTERS, MISSIONS, ORDER, instantMission } from "../src/shared/bombermissions.ts";
import {
  addSeat,
  aimAngles,
  bomberAway,
  bomberInput,
  bomberKeyboard,
  debugBombs,
  debugDrop,
  debugFighter,
  debugHurt,
  debugRun,
  debugSet,
  newBomber,
  resetStore,
  retry,
  selectInstant,
  selectMission,
  setOwner,
  setPlanner,
  skipIntro,
  startMission,
  stepBomber,
} from "../src/server/bomber.ts";
import { acceptInput, createBomberRoom, joinBomber } from "../src/server/rooms.ts";
import type { Input } from "../src/shared/types.ts";

const DT = 1 / 120;
const RAD = Math.PI / 180;
const flat: FlightEnv = { ground: () => 0, cx: 0, cz: 0, radius: 1e6, ceiling: 5000 };
const ALL = { stars: Object.fromEntries(ORDER.map((m) => [m, 1])) };
const fly = (b: Bomber, secs: number) => {
  for (let t = 0; t < secs - 1e-9; t += DT) stepBomber(b, DT);
};
/** A mission already flying (intro skipped), with any crew phones seated before the start. */
function flying(id: string, seed = 7, progress: unknown = ALL, crew: [string, "pilot" | "gunner" | "nav"][] = []) {
  const b = newBomber(progress, false, seed);
  for (const [name, role] of crew) addSeat(b, name.toLowerCase(), name, role, "tv");
  assert.ok(selectMission(b, id), `can select ${id}`);
  startMission(b, seed);
  skipIntro(b);
  return b;
}
const pkt = (o: Record<string, unknown> = {}) => ({ seq: 0, t: Date.now(), pitch: 0, roll: 0, yaw: 0, strength: 0, direction: 0, swing: false, sensors: true, calibrated: true, mx: 0, mz: 0, ...o }) as Input & Record<string, any>;

// ——————————————————————————— Weapons ———————————————————————————
test("bombsight: the predicted impact is exactly where a dropped bomb lands, wind included", () => {
  const ground = (x: number, z: number) => 20 + Math.sin(x / 300) * 15;
  const wind: [number, number] = [4, -2.5];
  for (const [y, v, h, p] of [
    [400, 90, 0.3, 0],
    [900, 150, -1.2, -0.1],
    [180, 55, 2.5, 0.05],
  ]) {
    const c = { ...newCraft(0, y, 0, h, v), p };
    const aim = sightPoint(c, TUNING.bomb, ground, wind);
    const bomb = dropBomb(1, "p", 0, c);
    while (!stepBomb(bomb, TUNING.bomb, ground, DT, wind));
    assert.ok(Math.hypot(bomb.x - aim.x, bomb.z - aim.z) < 1e-9, "identical steps");
    // Wind moves it: the same drop with no wind lands elsewhere.
    const still = sightPoint(c, TUNING.bomb, ground, [0, 0]);
    assert.ok(Math.hypot(still.x - aim.x, still.z - aim.z) > 1, "wind drift is real");
  }
});
test("bombsight on the server: the HUD marker matches the real impact", () => {
  const b = flying("long-run");
  fly(b, 2);
  const aim = { ...b.plane!.aim! };
  const bomb = debugDrop(b)!;
  assert.ok(bomb, "a bomb left the bay");
  let last = { x: bomb.x, z: bomb.z };
  for (let k = 0; k < 120 * 30 && debugBombs(b).some((q) => q.id === bomb.id); k++) {
    last = { x: bomb.x, z: bomb.z };
    stepBomber(b, DT);
  }
  assert.ok(Math.hypot(last.x - aim.x, last.z - aim.z) < 2, `marker ${aim.x.toFixed(1)},${aim.z.toFixed(1)} vs impact ${last.x.toFixed(1)},${last.z.toFixed(1)}`);
});
test("torpedoes: only a low, slow, level drop runs; outside the window it breaks up", () => {
  const T = TUNING.torpedo;
  assert.deepEqual(torpedoWindow(40, 80, 0, T), { ok: true, why: "" });
  assert.equal(torpedoWindow(120, 80, 0, T).why, "HIGH");
  assert.equal(torpedoWindow(40, 120, 0, T).why, "FAST");
  assert.equal(torpedoWindow(40, 80, -20 * RAD, T).why, "STEEP");
  const good = dropTorpedo(1, "p", newCraft(0, 40, 0, 0, 80), 40, T);
  let landed = false;
  for (let k = 0; k < 120 * 10; k++) if (stepTorpedo(good, T, DT) === "water") landed = true;
  assert.ok(landed && good.running && !good.dead, "runs along the surface");
  assert.ok(good.x > 200, "and keeps going");
  const bad = dropTorpedo(2, "p", newCraft(0, 200, 0, 0, 80), 200, T);
  for (let k = 0; k < 120 * 10 && !bad.dead; k++) stepTorpedo(bad, T, DT);
  assert.ok(bad.dead && !bad.running, "breaks up");
});
test("skip-bombs bounce only from the right height and speed", () => {
  const S = TUNING.skip;
  assert.ok(skipWindow(20, 90, 0, S).ok, "low and fast");
  assert.ok(!skipWindow(120, 90, 0, S).ok && !skipWindow(120, 90, 0, S).low, "too high");
  assert.ok(!skipWindow(20, 40, 0, S).ok && !skipWindow(20, 40, 0, S).fast, "too slow");
  const water = () => -10;
  const run = (alt: number, v: number) => {
    const s = dropSkip(1, "p", newCraft(0, alt + 2, 0, 0, v));
    let skips = 0;
    for (let k = 0; k < 120 * 20 && !s.dead; k++) if (stepSkip(s, S, water, DT) === "skip") skips++;
    return { skips, x: s.x };
  };
  const good = run(20, 90);
  assert.ok(good.skips >= 2, `bounces (${good.skips})`);
  assert.ok(good.x > 400, "travels across the water");
  assert.equal(run(140, 90).skips, 0, "sinks from too high");
});
test("dive-bombing: the HUD cue reads DIVE, HOLD, RELEASE, PULL UP", () => {
  const D = TUNING.dive;
  assert.equal(diveCue(600, -10 * RAD, D), "DIVE");
  assert.equal(diveCue(1200, -50 * RAD, D), "HOLD");
  assert.equal(diveCue(500, -50 * RAD, D), "RELEASE");
  assert.equal(diveCue(150, -50 * RAD, D), "PULL UP");
  // On the server the window shows in a steep dive on a dive mission.
  const b = flying("carrier-strike");
  debugSet(b, { x: 0, y: 700, z: 2600, h: 0 });
  b.seats.length || addSeat(b, "kbp", "Keys", "pilot", "tv", "", true);
  for (let k = 0; k < 600; k++) {
    bomberKeyboard(b, { seq: k + 1, mx: 0, mz: 1, throttle: 0.5 });
    stepBomber(b, DT);
    if (b.plane!.window.kind === "dive") break;
  }
  assert.equal(b.plane!.window.kind, "dive");
});

// ——————————————————————————— Engines, fuel, flak ———————————————————————————
test("engines: damage weakens them; a dead engine on one side yaws the nose toward it", () => {
  const f = HEAVY.thunderhead;
  const e = newEngines(f);
  assert.equal(thrust(e).total, 1);
  hurtEngine(e[0], 50, 0.9);
  assert.ok(thrust(e).total < 1 && thrust(e).skew > 0, "right side pushes harder");
  hurtEngine(e[0], 100, 0.9);
  hurtEngine(e[1], 200, 0.9);
  assert.ok(e[0].out && e[1].out);
  const ctl: HeavyControls = { bank: 0, pitch: 0, burner: false, brake: false, assist: false, autoLevel: false, throttle: 1, bay: false, diveBrake: false };
  const c = newCraft(0, 800, 0, 0, f.cruise);
  for (let k = 0; k < 120 * 5; k++) heavyStep(c, f, ctl, e, 1, flat, DT);
  assert.ok(c.h < -0.2, `turned left toward the dead engines (h ${c.h.toFixed(2)})`);
  assert.ok(Number.isFinite(c.v) && Number.isFinite(c.y));
  // Every engine out: a slow glide down, never NaN.
  const all = newEngines(HEAVY.kite);
  all[0].out = true;
  const k2 = newCraft(0, 500, 0, 0, 50);
  for (let k = 0; k < 120 * 10; k++) heavyStep(k2, HEAVY.kite, ctl, all, 1, flat, DT);
  assert.ok(Number.isFinite(k2.y) && k2.y < 500, "glides down");
});
test("engine fire burns the hull until the extinguisher puts it out", () => {
  const e = newEngines(HEAVY.pelican);
  hurtEngine(e[0], 70, 0.1);
  assert.ok(e[0].fire > 0, "on fire");
  let hull = 0;
  for (let k = 0; k < 120; k++) hull += burnEngine(e[0], DT);
  assert.ok(hull > 1, "fire hurts the hull");
  assert.equal(extinguish(e), 1);
  assert.equal(e[0].fire, 0);
  // On the server: the EXTINGUISHER press uses one of two and puts it out.
  const b = flying("typhoon-convoy", 7, ALL, [["Ava", "pilot"]]);
  const s = b.seats[0];
  const run = debugRun(b)!;
  run.engines[0].hp = 30;
  run.engines[0].fire = 5;
  bomberInput(b, s, pkt({ extId: 1 }));
  assert.equal(run.engines[0].fire, 0);
  assert.equal(b.plane!.extinguishers, TUNING.extinguishers - 1);
  bomberInput(b, s, pkt({ extId: 1 }));
  assert.equal(b.plane!.extinguishers, TUNING.extinguishers - 1, "a repeated press id is applied once");
});
test("fuel: burns faster with a leak; low fuel far from home warns RTB", () => {
  const f = HEAVY.thunderhead;
  assert.ok(fuelUse(f, 1, 1, true) > fuelUse(f, 1, 1, false) * 2);
  assert.ok(fuelUse(f, 0.2, 1, false) < fuelUse(f, 1, 1, false));
  const b = flying("long-run");
  fly(b, 1);
  assert.equal(b.plane!.rtb, false);
  debugSet(b, { fuel: 0.05, x: 3000, z: 0 });
  fly(b, 0.5);
  assert.equal(b.plane!.rtb, true);
  assert.ok(b.callouts.some((c) => c.text.includes("RETURN TO BASE")));
});
test("flak: area damage falls off from the burst and spreads more the higher you fly", () => {
  const F = TUNING.flak;
  assert.equal(flakDamage(0, F), F.damage);
  assert.equal(flakDamage(F.radius + 1, F), 0);
  assert.ok(flakDamage(F.radius / 2, F) < F.damage && flakDamage(F.radius / 2, F) > 0);
  const c = newCraft(0, 0, 0, 0, 0);
  const spread = (alt: number) => {
    const R = rng(3);
    let s = 0;
    for (let k = 0; k < 400; k++) {
      const p = flakBurst({ ...c, y: alt }, alt, F, R);
      s += Math.hypot(p[0], p[1] - alt, p[2]);
    }
    return s / 400;
  };
  assert.ok(spread(2000) > spread(300) * 2);
  // On the server a flak hit hurts the bomber.
  const b = flying("long-run");
  const hp = b.plane!.hp;
  debugHurt(b, 10, "flak");
  fly(b, DT);
  assert.ok(b.plane!.hp < hp);
});

// ——————————————————————————— Triggers ———————————————————————————
test("triggers: conditions fire once, in order, and drive the mission", () => {
  const ctx = (o: Partial<TriggerCtx>): TriggerCtx => ({ clock: 0, group: () => ({ dead: 0, total: 3 }), inZone: () => false, reached: () => false, done: () => false, hp: 1, ...o });
  assert.ok(condMet({ on: "time", t: 5 }, ctx({ clock: 6 })));
  assert.ok(!condMet({ on: "destroyed", group: "a" }, ctx({})));
  assert.ok(condMet({ on: "destroyed", group: "a", count: 2 }, ctx({ group: () => ({ dead: 2, total: 3 }) })));
  assert.ok(condMet({ on: "hp", below: 0.5 }, ctx({ hp: 0.4 })));
  const defs: TriggerDef[] = [
    { id: "a", when: { on: "start" }, then: [] },
    { id: "b", when: { on: "time", t: 10 }, then: [] },
  ];
  const fired = new Set<string>();
  assert.deepEqual(dueTriggers(defs, fired, ctx({})).map((t) => t.id), ["a"]);
  assert.deepEqual(dueTriggers(defs, fired, ctx({ clock: 11 })).map((t) => t.id), ["b"]);
  assert.equal(dueTriggers(defs, fired, ctx({ clock: 12 })).length, 0);
  // On the server: Supply Line's train starts rolling at 5 s and its radio line plays at start.
  const b = flying("supply-line");
  fly(b, 0.1);
  assert.ok(b.radio.some((r) => r.text.includes("Depots")));
  const x0 = b.targets.find((t) => t.kind === "railcar")!.x;
  fly(b, 8);
  assert.ok(b.targets.find((t) => t.kind === "railcar")!.x > x0 + 5, "train moving");
  // Carrier Strike: the hidden fleet shows when the bomber reaches the zone.
  const c = flying("carrier-strike");
  assert.ok(c.targets.filter((t) => t.group === "carriers").every((t) => t.hidden));
  debugSet(c, { x: 1600, y: 400, z: 900 });
  fly(c, 0.1);
  assert.ok(c.targets.filter((t) => t.group === "carriers").every((t) => !t.hidden), "fleet shown");
  assert.ok(debugRun(c)!.fighters.some((f) => f.v.side === 1), "enemy fighters launched");
  assert.ok(c.checkpoint, "a checkpoint was saved");
});

// ——————————————————————————— The campaign ———————————————————————————
for (const m of MISSIONS)
  test(`planner flies "${m.title}" to at least one star`, () => {
    const b = flying(m.id);
    setPlanner(b, true);
    for (let k = 0; k < 120 * 900 && b.phase === "play"; k++) stepBomber(b, DT);
    assert.equal(b.phase, "debrief", "mission ended");
    assert.ok(b.result!.ok, b.result!.why);
    assert.ok(b.result!.stars >= 1);
  });
test("missions: spawns are clear of the ground and every target is placed where it can be reached", () => {
  for (const m of MISSIONS) {
    const w = buildWorld(m.id, m.terrain, m.solids ?? []);
    const g = groundAt(w, m.start.x, m.start.z);
    if (m.start.ground === "runway") assert.ok(Math.abs(m.start.y - g) < 4, `${m.id}: runway start on the ground (${m.start.y} vs ${g.toFixed(1)})`);
    else if (m.start.ground === "deck") assert.ok(g <= 0.01 && m.start.y > 15, `${m.id}: deck start over water`);
    else assert.ok(m.start.y > g + 120, `${m.id}: air start ${m.start.y} well above ground ${g.toFixed(1)}`);
    for (const o of w.solids) assert.ok(!inSolid(o, m.start.x, m.start.y, m.start.z, 30), `${m.id}: start not inside a solid`);
    for (const t of m.targets) {
      const info = TARGET_INFO[t.kind];
      const pts = t.path ?? [[t.x, t.z]];
      for (const [x, z] of pts) {
        // (Points on a bridge deck are on the bridge, not in the river.)
        if (w.solids.some((o) => o.kind === "bridge" && inSolid(o, x, o.y, z, 25))) continue;
        assert.ok(Math.abs(x) <= 4400 && Math.abs(z) <= 4400, `${m.id}: ${t.kind} inside the arena`);
        const h = heightAt(w, x, z);
        if (info.ship) assert.ok(h < -2, `${m.id}: ${t.kind} at ${x},${z} on water (${h.toFixed(1)})`);
        else if (t.kind !== "dam" && t.kind !== "bridge") assert.ok(h > 0.5, `${m.id}: ${t.kind} at ${x},${z} on land (${h.toFixed(1)})`);
        assert.ok(h < 2400, `${m.id}: under the flak ceiling`);
      }
      if (info.air) assert.ok((t.y ?? 0) > 100, `${m.id}: ${t.kind} up in the air`);
    }
    for (const r of m.rings ?? []) assert.ok(r[1] > groundAt(w, r[0], r[2]) + TUNING.ring, `${m.id}: ring above ground`);
  }
});
test("unlock order: each mission opens when the one before has a star", () => {
  const p = emptyProgress();
  assert.ok(unlocked(p, ORDER, ORDER[0]));
  assert.ok(!unlocked(p, ORDER, ORDER[1]));
  const b = newBomber(null);
  assert.ok(!selectMission(b, ORDER[1]), "locked mission refused");
  assert.ok(selectMission(b, ORDER[0]));
  startMission(b);
  skipIntro(b);
  setPlanner(b, true);
  for (let k = 0; k < 120 * 600 && b.phase === "play"; k++) stepBomber(b, DT);
  assert.ok(b.result!.ok);
  assert.equal(b.result!.unlocked, ORDER[1], "next mission unlocks");
  assert.ok(unlocked(b.progress, ORDER, ORDER[1]));
  assert.ok(!unlocked(b.progress, ORDER, ORDER[2]));
  assert.ok(starsFor({ ok: true, bonusDone: 2, bonusOf: 2, precision: 1, crewOk: true, time: 10, par: 100 }) === 3);
  assert.ok(starsFor({ ok: true, bonusDone: 1, bonusOf: 2, precision: 1, crewOk: true, time: 10, par: 100 }) === 1);
  assert.ok(starsFor({ ok: false, bonusDone: 2, bonusOf: 2, precision: 1, crewOk: true, time: 10, par: 100 }) === 0);
});
test("progress: stars and medals save per account and load back; junk is cleaned", () => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "bomber-"));
  resetStore();
  const b = newBomber(null);
  setOwner(b, "acct-1", { stars: { "first-flight": 2 }, medals: ["pin", "nope"] });
  assert.equal(b.progress.stars["first-flight"], 2, "browser progress merged into the account");
  selectMission(b, "supply-line");
  startMission(b);
  skipIntro(b);
  setPlanner(b, true);
  for (let k = 0; k < 120 * 600 && b.phase === "play"; k++) stepBomber(b, DT);
  assert.ok(b.result!.ok);
  const file = JSON.parse(readFileSync(join(process.env.DATA_DIR, "bomber-progress.json"), "utf8"));
  assert.ok(file["acct-1"].stars["supply-line"] >= 1);
  resetStore();
  const again = newBomber(null);
  setOwner(again, "acct-1");
  assert.ok(again.progress.stars["supply-line"] >= 1 && again.progress.stars["first-flight"] === 2);
  assert.ok(again.signedIn);
  const clean = cleanProgress({ stars: { "first-flight": 9, bogus: 3, "supply-line": 2 }, best: { "supply-line": -4 }, medals: ["gold", 3] }, ORDER);
  assert.deepEqual(clean, { stars: { "supply-line": 2 }, best: {}, medals: ["gold"] });
  // Medals: chapter ribbon when a chapter is done.
  const p = emptyProgress();
  const ch = CHAPTERS.map((c) => c.missions);
  for (const id of ch[0]) record(p, ch, id, { stars: 1, score: 100, precision: 1, drops: 1, hits: 1, avoidKept: false, engineOut: false, skipHit: false });
  assert.ok(p.medals.includes("canvas"));
});
test("instant action builds a playable mission on an unlocked map", () => {
  const m = instantMission({ map: "carrier-strike", era: "1942", target: "ships" }, 3);
  assert.equal(m.plane, "pelican");
  assert.ok(m.targets.length >= 3 && m.targets.every((t) => TARGET_INFO[t.kind].ship));
  const b = newBomber(ALL);
  assert.ok(selectInstant(b, { map: "first-flight", era: "1950", target: "depot" }));
  startMission(b);
  skipIntro(b);
  assert.equal(b.plane!.type, "arrowhead");
});

// ——————————————————————————— Crew phones ———————————————————————————
test("gunner: the turret follows where the phone points, relative to the centre set in setup", () => {
  // Phone held upright (beta 90), pointing at compass alpha.
  const centre = { yaw: 0, pitch: 0 };
  const c0 = turretAim(0, 90, 0, centre);
  const p0 = { yaw: c0.yaw, pitch: c0.pitch };
  const right = turretAim(-30, 90, 0, p0);
  const left = turretAim(30, 90, 0, p0);
  assert.ok(Math.abs(right.yaw - 30 * RAD) < 0.05, `turning right gives + yaw (${right.yaw.toFixed(3)})`);
  assert.ok(Math.abs(left.yaw + 30 * RAD) < 0.05);
  const up = turretAim(0, 110, 0, p0);
  assert.ok(up.pitch > 15 * RAD, `tilting up raises the guns (${up.pitch.toFixed(3)})`);
  assert.ok(Math.abs(turretAim(-170, 90, 0, p0).yaw) <= TUNING.turret.yaw + 1e-9, "clamped to the turret's swing");
  const back = turretFrom(right.mx, right.mz);
  assert.ok(Math.abs(back.yaw - right.yaw) < 1e-9 && Math.abs(back.pitch - right.pitch) < 1e-9);
  // Yaw 0 shoots straight back out of the tail; aimAngles is its inverse.
  const d = turretDir(0, 0, 0, 0);
  assert.ok(d[0] < -0.99);
  const a = aimAngles({ x: 0, y: 0, z: 0, h: 0.4, p: 0 }, { x: -100 * Math.cos(0.4) + 30, y: 20, z: -100 * Math.sin(0.4) - 10 });
  const dir = turretDir(0.4, 0, a.yaw, a.pitch);
  const want = [-100 * Math.cos(0.4) + 30, 20, -100 * Math.sin(0.4) - 10];
  const l = Math.hypot(...want);
  assert.ok(Math.abs(dir[0] - want[0] / l) < 1e-6 && Math.abs(dir[1] - want[1] / l) < 1e-6 && Math.abs(dir[2] - want[2] / l) < 1e-6, "turretDir(aimAngles) points at the target");
  // On the server a live gunner phone sets the turret.
  const b = flying("long-run", 7, ALL, [["Ben", "gunner"]]);
  const g = b.seats[0];
  bomberInput(b, g, pkt({ mx: 0.5, mz: -0.4, fire: true }));
  fly(b, 0.2);
  assert.ok(b.plane!.turret.human);
  assert.ok(Math.abs(b.plane!.turret.yaw - 0.5 * TUNING.turret.yaw) < 1e-9);
  assert.ok(b.plane!.turret.firing);
});
test("AI gunner: with no gunner phone it tracks and shoots enemy fighters", () => {
  const b = flying("long-run");
  const run = debugRun(b)!;
  const foe = debugFighter(b, "gadfly", -450, 60, 40);
  let fired = false;
  for (let k = 0; k < 120 * 20 && !foe.down; k++) {
    stepBomber(b, DT);
    fired ||= b.plane!.turret.firing;
  }
  assert.equal(b.plane!.turret.human, false);
  assert.ok(fired, "the AI gunner fired");
  assert.ok(foe.hp < HEAVY.gadfly.hp, "and hit the fighter");
  assert.ok(run.fighters.length >= 0);
});
test("phones: a phone that joins mid-mission is ignored until the next start", () => {
  const r = createBomberRoom(ALL);
  const b = r.bomber!;
  const pilot = joinBomber(r, "Ava", undefined, "host", "pilot");
  selectMission(b, "long-run");
  startMission(b);
  skipIntro(b);
  const late = joinBomber(r, "Late", undefined, "host", "gunner");
  const s = r.sessions.get(late.credential)!;
  assert.equal(late.player.role, "gunner");
  assert.equal(late.player.ready, false, "shown as joining the next mission");
  assert.equal(acceptInput(r, s, pkt({ seq: 1, mx: 1, mz: 1, fire: true }), Date.now()), false);
  fly(b, 0.2);
  assert.equal(b.plane!.turret.human, false, "AI gunner still has the turret");
  // Next start: the late phone is in.
  retry(b, false);
  skipIntro(b);
  assert.ok(acceptInput(r, s, pkt({ seq: 2, mx: 1, mz: 0, fire: false }), Date.now() + 100), "in the new mission");
  fly(b, 0.1);
  assert.ok(b.plane!.turret.human, "the gunner phone has the turret");
  // Bad packets are refused.
  const ps = r.sessions.get(pilot.credential)!;
  assert.equal(acceptInput(r, ps, pkt({ seq: 5, mx: 2 }), Date.now()), false, "stick out of range");
  assert.equal(acceptInput(r, ps, pkt({ seq: 6, throttle: 3 }), Date.now() + 50), false, "throttle out of range");
  assert.equal(acceptInput(r, ps, pkt({ seq: 7, dropId: -1 }), Date.now() + 100), false, "bad press id");
});
test("drop → autopilot holds course → the phone rejoins and flies again", () => {
  const r = createBomberRoom(ALL);
  const b = r.bomber!;
  const j = joinBomber(r, "Ava", undefined, "host", "pilot");
  selectMission(b, "long-run");
  startMission(b);
  skipIntro(b);
  const s = r.sessions.get(j.credential)!;
  let now = Date.now();
  assert.ok(acceptInput(r, s, pkt({ seq: 1, t: now, mx: 0.6, throttle: 0.8 }), now));
  fly(b, 1);
  assert.ok(b.plane!.b > 0.2, "banking under the phone");
  // The phone goes quiet.
  now += TUNING.awayMs + 600;
  bomberAway(b, now);
  assert.equal(j.player.auto, true);
  const h0 = b.plane!.h;
  for (let k = 0; k < 120 * 8; k++) stepBomber(b, DT);
  assert.ok(b.plane!.auto, "autopilot flying");
  assert.ok(Math.abs(b.plane!.b) < 0.1, "wings level");
  assert.ok(Math.abs(b.plane!.h - h0) < 0.6, "holding course");
  // Rejoin with the same credential and fly again.
  const back = joinBomber(r, "Ava", j.credential, "host", "auto");
  assert.equal(back.player.id, j.player.id);
  now = Date.now();
  assert.ok(acceptInput(r, s, pkt({ seq: 50, t: now, mx: -0.7, throttle: 0.8 }), now));
  bomberAway(b, now);
  fly(b, 1);
  assert.equal(b.plane!.auto, false);
  assert.ok(b.plane!.b < -0.2, "banking left under the phone again");
});

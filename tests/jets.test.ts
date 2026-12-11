/**
 * Sportle Sky Aces: flight model, guns, missiles, flares, radar notching, pulse mines, damage and
 * ejection, shields, the storm, endings (last jet flying, Duel best-of-N), pickups on open sky,
 * bots, server-side input checks and drop → autopilot → rejoin, and the renderer isolation of the
 * new material path. All randomness is seeded; sensor input is synthetic.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { AIRFRAMES, FLIGHT, applyDamage, flyStep, newCraft, newHull, turnRate } from "../src/shared/aircraft.ts";
import type { Controls, FlightEnv } from "../src/shared/aircraft.ts";
import { canLock, dropFlares, flareDecoy, gunTick, launchMissile, newGun, newLock, radarTrack, stepRounds, sweptHit, updateLock, fireRound } from "../src/shared/munitions.ts";
import type { Round } from "../src/shared/munitions.ts";
import { MAPS, TUNING, groundAt, solidAt, terrain } from "../src/shared/jets.ts";
import type { Aces, Jet } from "../src/shared/jets.ts";
import { addPilot, jetsAway, jetsInput, newAces, openSky, physOf, startAces, stepAces, worldOf } from "../src/server/jets.ts";
import { acceptInput, createJetsRoom, joinPilot } from "../src/server/rooms.ts";
import type { Room } from "../src/server/rooms.ts";
import { DEFAULT_GEAR } from "../src/shared/types.ts";
import type { Input } from "../src/shared/types.ts";

const DT = 1 / 120;
const flat: FlightEnv = { ground: () => 0, cx: 0, cz: 0, radius: 1e6, ceiling: 5000 };
const stick = (o: Partial<Controls> = {}): Controls => ({ bank: 0, pitch: 0, burner: false, brake: false, assist: true, autoLevel: false, ...o });
const run = (a: Aces, secs: number) => {
  for (let t = 0; t < secs - 1e-9; t += DT) stepAces(a, DT);
};
const input = (a: Aces, j: Jet, o: Record<string, unknown> = {}) =>
  jetsInput(a, j, { seq: 0, t: Date.now(), pitch: 0, roll: 0, yaw: 0, strength: 0, direction: 0, swing: false, sensors: true, calibrated: true, mx: 0, mz: 0, ...o } as Input & Record<string, any>);
/** A match with humans only (no bots), already flying. */
function match(mode: Aces["mode"] = "free", n = 1, extra: Record<string, unknown> = {}) {
  const a = newAces({ mode, map: "archipelago", bots: 0, ...extra }, 1234);
  const js = Array.from({ length: n }, (_, i) => addPilot(a, "p" + i, "P" + i, "classic", { ...DEFAULT_GEAR }, i, "talon", "host"));
  for (const j of js) input(a, j);
  startAces(a);
  run(a, 3.01);
  assert.equal(a.phase, "play");
  return { a, js };
}
/** Put a jet somewhere, level, at a speed (tests only), and let it skip the catapult. */
function put(j: Jet, x: number, y: number, z: number, h: number, v = 130) {
  Object.assign(j, { x, y, z, h, p: 0, b: 0, v, launch: 0, safe: 0 });
  physOf(j).prev = [x, y, z];
}

// ——————————————————————————— Flight model ———————————————————————————
test("flight: turn rate falls with speed past corner (the G limit), full bank turns the right way", () => {
  const f = AIRFRAMES.talon;
  const slow = turnRate(f, FLIGHT.maxBank, f.corner),
    fast = turnRate(f, FLIGHT.maxBank, f.burnMax);
  assert.ok(slow > fast * 1.3, `corner ${slow.toFixed(2)} rad/s vs top speed ${fast.toFixed(2)} rad/s`);
  assert.ok(1 + (f.burnMax * fast) / 9.81 <= f.gMax + 0.01, "never past the G comfort limit");
  const c = newCraft(0, 500, 0, 0, 130);
  for (let i = 0; i < 120; i++) flyStep(c, f, stick({ bank: 1 }), flat, DT);
  assert.ok(c.b > 1 && c.h > 0.3, `banked right (${c.b.toFixed(2)}) and turned right (${c.h.toFixed(2)})`);
  // Swift out-turns Bulwark.
  assert.ok(turnRate(AIRFRAMES.swift, FLIGHT.maxBank, 120) > turnRate(AIRFRAMES.bulwark, FLIGHT.maxBank, 120));
});
test("flight: hard turns bleed speed, afterburner restores it and drains boost, air brake slows and tightens", () => {
  const f = AIRFRAMES.talon;
  const turn = newCraft(0, 600, 0, 0, 160),
    level = newCraft(0, 600, 0, 0, 160);
  for (let i = 0; i < 360; i++) {
    flyStep(turn, f, stick({ bank: 1 }), flat, DT);
    flyStep(level, f, stick(), flat, DT);
  }
  assert.ok(turn.v < level.v - 8, `turning ${turn.v.toFixed(0)} m/s vs level ${level.v.toFixed(0)} m/s`);
  const burn = newCraft(0, 600, 0, 0, f.cruise);
  for (let i = 0; i < 360; i++) flyStep(burn, f, stick({ burner: true }), flat, DT);
  assert.ok(burn.v > f.max + 10, "afterburner past the dry top speed: " + burn.v.toFixed(0));
  assert.ok(burn.boost < 0.5, "boost meter used: " + burn.boost.toFixed(2));
  const a = newCraft(0, 600, 0, 0, 150),
    b = newCraft(0, 600, 0, 0, 150);
  for (let i = 0; i < 240; i++) {
    flyStep(a, f, stick({ bank: 1 }), flat, DT);
    flyStep(b, f, stick({ bank: 1, brake: true }), flat, DT);
  }
  assert.ok(b.v < a.v - 20, "air brake slows");
  assert.ok(b.h > a.h, `air brake turns tighter (${b.h.toFixed(2)} > ${a.h.toFixed(2)} rad)`);
});
test("flight: the terrain nudge keeps a diving jet out of the ground; without it the jet hits", () => {
  const f = AIRFRAMES.talon;
  const hill: FlightEnv = { ...flat, ground: (x) => (x > 800 ? 400 : 0) };
  const c = newCraft(0, 200, 0, 0, 150);
  let low = Infinity;
  for (let i = 0; i < 1200; i++) {
    const r = flyStep(c, f, stick({ pitch: 0.6 }), hill, DT);
    assert.notEqual(r, "ground");
    low = Math.min(low, c.y - hill.ground(c.x, c.z));
  }
  assert.ok(low >= 11.9, "kept clear of the ground and the cliff: " + low.toFixed(1));
  const d = newCraft(0, 200, 0, 0, 150);
  let hit = false;
  for (let i = 0; i < 1200 && !hit; i++) hit = flyStep(d, f, stick({ pitch: 0.6, assist: false }), hill, DT) === "ground";
  assert.ok(hit, "with the nudge off, a dive reaches the ground");
});
test("flight: leaving the arena edge turns the jet back toward the middle", () => {
  const f = AIRFRAMES.talon;
  const env = { ...flat, radius: 1000 };
  const c = newCraft(980, 500, 0, 0, 140);
  let edge = false;
  for (let i = 0; i < 120 * 12; i++) edge = flyStep(c, f, stick(), env, DT) === "edge" || edge;
  assert.ok(edge);
  assert.ok(Math.hypot(c.x, c.z) < 1250, "came back inside: " + Math.hypot(c.x, c.z).toFixed(0));
});

// ——————————————————————————— Guns ———————————————————————————
test("guns: rounds hit between ticks even at high closing speed; misses miss", () => {
  // Head-on: a round at ~1100 m/s and a jet at 250 m/s close ~11 m per tick; no tick lands inside.
  const r0: [number, number, number] = [0, 0, 0],
    r1: [number, number, number] = [1100 * DT, 0, 0];
  const j0: [number, number, number] = [5, 0.5, 0],
    j1: [number, number, number] = [5 - 250 * DT, 0.5, 0];
  assert.ok(sweptHit(r0, r1, j0, j1, 3) >= 0, "swept test catches it");
  const d0 = Math.hypot(r0[0] - j0[0], 0.5),
    d1 = Math.hypot(r1[0] - j1[0], 0.5);
  assert.ok(d0 > 3 && d1 > 3, "neither end of the tick is inside the jet");
  assert.equal(sweptHit(r0, r1, [5, 9, 0], [5 - 250 * DT, 9, 0], 3), -1);
  // Through the real round stepping: a stream of rounds at a jet flying head-on.
  const shooter = newCraft(0, 500, 0, 0, 200);
  const rounds: Round[] = [];
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 20; i++) rounds.push(fireRound("me", 0, shooter, TUNING.cannon, rnd));
  let tx = 700,
    hits = 0;
  for (let k = 0; k < 120 && rounds.length; k++) {
    const from: [number, number, number] = [tx, 500, 0];
    tx -= 250 * DT;
    hits += stepRounds(rounds, [{ id: "foe", team: 1, from, to: [tx, 500, 0], r: 8 }], DT, () => 0, false).length;
  }
  assert.ok(hits >= 15, "most of a burst hits a jet closing head-on: " + hits);
});
test("guns: holding the trigger too long overheats; they work again once cooled", () => {
  const g = newGun();
  let shots = 0,
    t = 0;
  while (!g.over && t < 10) {
    shots += gunTick(g, TUNING.cannon, true, DT);
    t += DT;
  }
  assert.ok(g.over, "overheated");
  assert.ok(t > 3 && t < 5, "after about four seconds of fire: " + t.toFixed(2));
  assert.ok(Math.abs(shots - TUNING.cannon.rate * t) <= 2, `fired at the set rate (${shots} rounds)`);
  assert.equal(gunTick(g, TUNING.cannon, true, DT), 0, "no rounds while overheated");
  for (let i = 0; i < 120 * 3; i++) gunTick(g, TUNING.cannon, false, DT);
  assert.ok(!g.over, "cooled");
  let again = 0;
  for (let i = 0; i < 12; i++) again += gunTick(g, TUNING.cannon, true, DT);
  assert.ok(again >= 1);
});

// ——————————————————————————— Missiles ———————————————————————————
test("missiles: a heat-seeker locks from behind (not head-on) and flares decoy it", () => {
  const shooter = newCraft(0, 500, 0, 0, 150),
    tail = newCraft(800, 500, 0, 0, 150),
    head = newCraft(800, 500, 0, Math.PI, 150);
  assert.ok(canLock(TUNING.heat, shooter, tail));
  assert.ok(!canLock(TUNING.heat, shooter, head), "a heat-seeker needs a shot from behind");
  assert.ok(canLock(TUNING.radar, shooter, head), "radar locks from any angle");
  const l = newLock();
  let got = false,
    t = 0;
  while (!got && t < 3) {
    got = updateLock(l, TUNING.heat, shooter, [{ id: "t", c: tail }], DT);
    t += DT;
  }
  assert.ok(got && l.locked && l.target === "t");
  assert.ok(Math.abs(t - TUNING.heat.lockTime) < 0.05, "locks after the set time");
  // Flares: a batch right behind the target pulls the missile off (seeded roll → success).
  const m = launchMissile(1, "heat", "me", 0, shooter, TUNING.heat, "t");
  const flares = dropFlares("t", tail, TUNING.flares, 1, 1);
  const fl = flareDecoy(m, TUNING.heat, flares, [tail.x, tail.y, tail.z], () => 0.1);
  assert.ok(fl, "decoyed");
  assert.equal(m.target, null);
  assert.ok(m.flare >= 0);
  // A batch gets one chance only.
  const m2 = launchMissile(2, "heat", "me", 0, shooter, TUNING.heat, "t");
  assert.equal(flareDecoy(m2, TUNING.heat, flares, [tail.x, tail.y, tail.z], () => 0.99), null);
  assert.equal(flareDecoy(m2, TUNING.heat, flares, [tail.x, tail.y, tail.z], () => 0.1), null, "same batch, no second roll");
});
test("missiles: a radar lock is broken by a hard turn, kept through gentle flying", () => {
  const shooter = newCraft(0, 500, 0, 0, 150);
  const m = launchMissile(1, "radar", "me", 0, shooter, TUNING.radar, "t");
  for (let i = 0; i < 240; i++) radarTrack(m, TUNING.radar, 3, DT);
  assert.ok(!m.lost, "gentle flying keeps the lock");
  let broke = false,
    t = 0;
  while (!broke && t < 5) {
    broke = radarTrack(m, TUNING.radar, 8, DT);
    t += DT;
  }
  assert.ok(broke && m.lost, "a sustained hard turn breaks it");
  assert.ok(t > 0.8 && t < 2, "after about a second of hard turning: " + t.toFixed(2));
  // In a real chase: a Talon pulling its hardest turn reaches the notch G.
  const c = newCraft(0, 500, 0, 0, 150);
  for (let i = 0; i < 120; i++) flyStep(c, AIRFRAMES.talon, stick({ bank: 1 }), flat, DT);
  assert.ok(c.g >= TUNING.radar.notchG, "a full-bank turn pulls " + c.g.toFixed(1) + " G");
});
test("missiles in a match: fired on lock, a break turn or flares dodge it, a hit takes armour and health", () => {
  const { a, js } = match("team", 2, { teamSize: 2 });
  const [me, foe] = js;
  assert.notEqual(me.team, foe.team);
  put(me, 0, 800, 0, 0, 150);
  put(foe, 900, 800, 0, 0, 150);
  me.ammo.heat = 2;
  me.weapon = "heat";
  let t = 0;
  while (!me.lock.locked && t < 3) {
    input(a, me);
    input(a, foe);
    run(a, 0.1);
    t += 0.1;
  }
  assert.ok(me.lock.locked && me.lock.target === foe.id, "locked on");
  assert.ok(foe.lockedBy >= 1, "the target knows it is being locked");
  input(a, me, { missileId: 1 });
  input(a, me, { missileId: 1 });
  assert.equal(me.ammo.heat, 1, "one missile fired (the repeated press id is applied once)");
  run(a, 0.3);
  assert.ok(foe.warn !== null, "missile warning on the target");
  assert.ok(Math.abs(foe.warn!) > 2.5, "it comes from behind (bearing ~180°): " + foe.warn);
  const before = foe.armor + foe.hp;
  run(a, 6);
  assert.ok(foe.armor + foe.hp < before, "it hit");
  assert.ok(foe.hurt > 0);
  // Second shot: this time the target pops flares and breaks.
  put(me, 0, 800, 0, 0, 150);
  put(foe, 900, 800, 0, 0, 150);
  run(a, TUNING.heat.lockTime + 0.3);
  assert.ok(me.lock.locked);
  input(a, me, { missileId: 2 });
  run(a, 0.5);
  const hp = foe.armor + foe.hp;
  input(a, foe, { flareId: 1, mx: 1 });
  for (let i = 0; i < 40; i++) {
    input(a, foe, { flareId: 1 + Math.floor(i / 12), mx: 1 });
    run(a, 0.1);
  }
  assert.equal(foe.armor + foe.hp, hp, "flares and a break turn: no hit");
  assert.ok(a.callouts.some((c) => c.who === foe.id && c.text === "MISSILE DODGED!"), "MISSILE DODGED!");
});
test("pulse mine: an EMP slows the jets near it and scrambles their locks", () => {
  const { a, js } = match("team", 2, { teamSize: 2 });
  const [me, foe] = js;
  put(foe, 0, 800, 0, 0, 150);
  put(me, 600, 800, 0, 0, 150);
  me.ammo = { heat: 0, radar: 0, swarm: 0, mine: 1 };
  me.weapon = "mine";
  foe.ammo.heat = 2;
  foe.weapon = "heat";
  run(a, 0.2);
  input(a, me, { missileId: 1 });
  assert.equal(worldOf(a).mines.length, 1);
  let t = 0;
  while (foe.emp <= 0 && t < 8) {
    input(a, me);
    input(a, foe);
    run(a, 0.05);
    t += 0.05;
  }
  assert.ok(foe.emp > 0, "EMP hit the chaser");
  assert.equal(foe.lock.target, null, "its lock is scrambled");
  const v0 = foe.v;
  input(a, foe, { burner: true });
  run(a, 1.5);
  assert.ok(foe.v <= AIRFRAMES.talon.burnMax * TUNING.emp.slow + 5, `slowed (${v0.toFixed(0)} → ${foe.v.toFixed(0)} m/s)`);
});

// ——————————————————————————— Damage ———————————————————————————
test("damage: armour first, then health; at zero the jet goes down and the pilot always ejects", () => {
  const h = newHull(AIRFRAMES.talon);
  const r1 = applyDamage(h, 30);
  assert.equal(h.armor, 10);
  assert.equal(h.hp, 100);
  assert.equal(r1.dealt, 30);
  applyDamage(h, 50);
  assert.equal(h.armor, 0);
  assert.equal(h.hp, 60);
  h.shield = 1;
  const s = applyDamage(h, 55, true);
  assert.ok(s.shielded && h.hp === 60 && h.shield === 0, "a shield absorbs one missile");
  assert.ok(!applyDamage(h, 5, true).shielded, "only one");
  // In a match: guns until down.
  const { a, js } = match("team", 2, { teamSize: 2 });
  const [me, foe] = js;
  put(foe, 400, 800, 0, 0, 130);
  put(me, 0, 800, 0, 0, 130);
  let t = 0;
  while (!foe.down && t < 20) {
    input(a, me, { fire: t % 3 < 2 });
    input(a, foe);
    // Keep the shooter lined up behind its target (a test rig, not flying skill).
    put(me, foe.x - 350, foe.y, foe.z, foe.h, foe.v);
    run(a, 0.1);
    t += 0.1;
  }
  assert.ok(foe.down, "went down");
  assert.ok(a.chutes.some((c) => c.id === foe.id), "the pilot ejected with a parachute");
  assert.ok(a.booms.some((b) => b.kind === "jet"), "the jet burst");
  assert.equal(me.kills, 1);
  assert.ok(a.feed.some((f) => /splashed P1 · parachute open/.test(f.text)), "friendly kill feed: " + a.feed.map((f) => f.text).join(" | "));
  assert.ok(a.callouts.some((c) => c.who === me.id && c.text === "SPLASH ONE!"));
  assert.ok(me.hits > 0 && me.damage > 0);
  // Team Dogfight: back in after the respawn time.
  run(a, TUNING.respawn + 0.2);
  assert.ok(!foe.down && foe.hp === AIRFRAMES.talon.hp, "respawned");
  assert.equal(a.teamScore[me.team as 0 | 1], 1);
  // The parachute comes down gently and lands.
  const c = a.chutes.find((q) => q.id === foe.id)!;
  run(a, 3);
  assert.ok(c.open && c.vy > -9, "under an open canopy, sinking gently: " + c.vy.toFixed(1));
});

// ——————————————————————————— Storm ———————————————————————————
test("storm: the zone waits, shrinks in stages, and hurts jets outside it", () => {
  // Two idle pilots and no bots, so nobody wins before the storm moves.
  const a = newAces({ mode: "royale", map: "archipelago", bots: 0 }, 77);
  const me = addPilot(a, "me", "Me", "classic", { ...DEFAULT_GEAR }, 0, "talon", "host");
  const other = addPilot(a, "o", "Oz", "classic", { ...DEFAULT_GEAR }, 1, "talon", "host");
  input(a, me);
  input(a, other);
  startAces(a);
  run(a, 3.01);
  const z = a.zone!;
  const r0 = z.r;
  assert.ok(r0 > 3000 && z.stage === 0 && !z.shrinking);
  const st = TUNING.storm.stages[0];
  run(a, st.wait + 0.2);
  assert.ok(z.shrinking, "shrinking after the wait");
  assert.ok(a.callouts.some((c) => c.text === "ZONE CLOSING"));
  run(a, st.shrink);
  assert.equal(z.stage, 1);
  assert.ok(Math.abs(z.r - r0 * st.frac) < 1, `radius ${z.r.toFixed(0)} = ${st.frac} × ${r0.toFixed(0)}`);
  // Outside: damage over time.
  input(a, me);
  put(me, z.x + z.r + 600, 900, z.z, 0, 130);
  const hp = me.armor + me.hp;
  run(a, 2);
  input(a, me);
  assert.ok(me.armor + me.hp < hp - z.dps * 1.5, "storm damage outside the zone");
  assert.ok(a.callouts.some((c) => c.who === me.id && /STORM/.test(c.text)));
});

// ——————————————————————————— Endings ———————————————————————————
test("battle royale: the last jet flying wins; the downed pilot gets 2nd and spectates", () => {
  const a = newAces({ mode: "royale", map: "archipelago", bots: 0 }, 5);
  const p1 = addPilot(a, "a", "Ava", "classic", { ...DEFAULT_GEAR }, 0, "talon", "host");
  const p2 = addPilot(a, "b", "Ben", "classic", { ...DEFAULT_GEAR }, 1, "swift", "host");
  input(a, p1);
  input(a, p2);
  startAces(a);
  run(a, 3.01);
  run(a, 8); // off the catapults
  input(a, p1);
  input(a, p2);
  put(p1, 0, 900, 0, 0, 130);
  put(p2, 2000, 900, 0, Math.PI, 130);
  p2.armor = 0;
  p2.hp = 1;
  physOf(p1).fire = true;
  for (let t = 0; t < 30 && a.phase === "play"; t += 0.1) {
    input(a, p1, { fire: true });
    input(a, p2);
    put(p1, p2.x - 300 * Math.cos(p2.h), p2.y, p2.z - 300 * Math.sin(p2.h), p2.h, p2.v);
    run(a, 0.1);
  }
  assert.equal(a.phase, "results");
  assert.equal(p1.place, 1);
  assert.equal(p2.place, 2);
  assert.ok(p2.out && p2.down);
  assert.equal(a.winner, "Ava");
  assert.ok(a.callouts.some((c) => c.who === p1.id && c.text === "CHAMPION!"));
});
test("duel: best of 3 rounds, head-on start, rounds reset, results after two wins", () => {
  const { a, js } = match("duel", 2, { best: 3 });
  const [me, foe] = js;
  assert.ok(Math.abs(me.x - foe.x) > 2000, "head-on start, far apart");
  assert.ok(Math.abs(Math.abs(me.h - foe.h) - Math.PI) < 0.01, "facing each other");
  assert.equal(a.crates.length, 0, "no pickups by default");
  for (let round = 1; round <= 2; round++) {
    assert.equal(a.round, round);
    input(a, me);
    input(a, foe);
    foe.armor = 0;
    foe.hp = 1;
    for (let t = 0; t < 20 && !foe.down; t += 0.1) {
      input(a, me, { fire: true });
      input(a, foe);
      put(me, foe.x - 300 * Math.cos(foe.h), foe.y, foe.z - 300 * Math.sin(foe.h), foe.h, foe.v);
      run(a, 0.1);
    }
    assert.ok(foe.down, "round " + round + " won");
    if (round === 1) {
      assert.equal(a.phase, "round");
      assert.equal(me.wins, 1);
      run(a, TUNING.duel.gap + 0.1);
      assert.equal(a.phase, "play");
      assert.ok(!foe.down && foe.hp > 1, "both jets back for round 2");
    }
  }
  assert.equal(a.phase, "results");
  assert.equal(me.wins, 2);
  assert.equal(me.place, 1);
});

// ——————————————————————————— Pickups ———————————————————————————
test("pickups: crates float in open sky, never inside terrain, on every map; taking one applies it", () => {
  for (const m of MAPS) {
    const a = newAces({ mode: "royale", map: m.id, bots: 5 }, 99);
    const me = addPilot(a, "me", "Me", "classic", { ...DEFAULT_GEAR }, 0, "talon", "host");
    input(a, me);
    startAces(a);
    assert.ok(a.crates.length >= 15, `${m.id}: ${a.crates.length} crates`);
    const t = terrain(m.id);
    for (const c of a.crates) {
      assert.ok(!solidAt(t, c.x, c.y, c.z), `${m.id}: crate ${c.id} not inside terrain`);
      assert.ok(c.y - groundAt(t, c.x, c.z) >= TUNING.crates.minClear, `${m.id}: crate ${c.id} well clear of the ground`);
      assert.ok(openSky(t, c.x, c.y, c.z, TUNING.crates.minClear - 1));
      assert.ok(Math.hypot(c.x - a.cx, c.z - a.cz) < a.radius, "inside the arena");
    }
  }
  const { a, js } = match("team", 1, { teamSize: 2 });
  const me = js[0];
  a.crates = [{ id: 1, x: 500, y: 900, z: 0, kind: "shield", drop: false, until: 0 }];
  put(me, 0, 900, 0, 0, 150);
  run(a, 5);
  assert.equal(me.shield, 1, "shield picked up");
  assert.ok(a.crates[0].until > a.clock, "the crate respawns later");
});

// ——————————————————————————— Bots ———————————————————————————
test("bots: fight, use pickups, stay in the zone and never fly into the ground", () => {
  let botCrates = 0;
  for (const m of MAPS) {
    const a = newAces({ mode: "royale", map: m.id, bots: 11, level: "veteran" }, 2024);
    startAces(a);
    assert.equal(a.jets.length, 11);
    const t = terrain(m.id);
    let low = Infinity,
      inZone = 0,
      samples = 0;
    const taken = new Set<number>();
    for (let k = 0; k < 120 * 150 && a.phase !== "results"; k++) {
      stepAces(a, DT);
      for (const c of a.crates) if (c.until > a.clock && !taken.has(c.id)) taken.add(c.id);
      if (k % 60) continue;
      for (const j of a.jets) {
        if (j.down || j.out || j.launch > 0) continue;
        low = Math.min(low, j.y - groundAt(t, j.x, j.z));
        samples++;
        if (a.zone && Math.hypot(j.x - a.zone.x, j.z - a.zone.z) <= a.zone.r) inZone++;
      }
    }
    const shots = a.jets.reduce((s, j) => s + j.shots, 0),
      hits = a.jets.reduce((s, j) => s + j.hits, 0),
      downs = a.jets.reduce((s, j) => s + j.deaths, 0);
    assert.ok(shots > 500 && hits > 50 && downs >= 3, `${m.id}: bots fight (${shots} shots, ${hits} hits, ${downs} downs)`);
    botCrates += taken.size; // only bots fly here, so every crate taken was a bot's
    assert.ok(low >= 10, `${m.id}: lowest a bot flew over the ground: ${low.toFixed(0)} m`);
    assert.ok(!a.feed.some((f) => /clipped the ground/.test(f.text)), `${m.id}: no bot flew into the ground`);
    assert.ok(inZone / samples > 0.9, `${m.id}: bots stay in the zone (${((inZone / samples) * 100).toFixed(0)}%)`);
  }
  assert.ok(botCrates >= 2, "bots took crates: " + botCrates);
});

// ——————————————————————————— Inputs and connection ———————————————————————————
function room(): { r: Room; key: string; id: string } {
  const r = createJetsRoom({ mode: "free", map: "archipelago" });
  const j = joinPilot(r, "Ava", undefined, "host", "classic", { ...DEFAULT_GEAR }, 0, "talon");
  return { r, key: j.credential, id: j.player.id };
}
const pkt = (seq: number, o: Record<string, unknown> = {}) => ({ seq, t: Date.now(), pitch: 0, roll: 0, yaw: 0, strength: 0, direction: 0, swing: false, sensors: true, calibrated: true, mx: 0, mz: 0, ...o }) as unknown as Input;
test("inputs: sequence and timestamp checks; a phone not in the match is ignored; presses apply once", () => {
  const { r, key, id } = room();
  const s = r.sessions.get(key)!;
  assert.ok(acceptInput(r, s, pkt(1), Date.now()));
  assert.ok(!acceptInput(r, s, pkt(1), Date.now() + 100), "repeated sequence rejected");
  assert.ok(!acceptInput(r, s, { ...pkt(2), t: Date.now() - 5000 } as Input, Date.now() + 200), "stale timestamp rejected");
  assert.ok(!acceptInput(r, s, pkt(3, { mx: 3 }), Date.now() + 300), "out-of-range stick rejected");
  assert.ok(!acceptInput(r, s, pkt(4, { fire: "yes" }), Date.now() + 400), "bad field rejected");
  // A phone that joins mid-match waits for the next one: its stick is ignored.
  const a = r.jets!;
  startAces(a);
  const late = joinPilot(r, "Late", undefined, "host", "classic", { ...DEFAULT_GEAR }, 1, "swift");
  assert.ok(late.player.waiting);
  const ls = r.sessions.get(late.credential)!;
  assert.equal(acceptInput(r, ls, pkt(1, { mx: 1 }), Date.now() + 500), false);
  // A controller session for someone not in this room's match.
  const ghost = { role: "controller" as const, playerId: "nobody", expires: Date.now() + 1e6, lastSeq: -1, lastInput: 0 };
  assert.equal(acceptInput(r, ghost, pkt(1), Date.now() + 600), false);
  void id;
});
test("connection: a dropped phone flies on autopilot, then takes over again when it is back", () => {
  const { a, js } = match("free", 1);
  const me = js[0];
  run(a, 8);
  const t0 = Date.now();
  input(a, me);
  jetsAway(a, t0 + 1000);
  assert.ok(!me.auto);
  jetsAway(a, t0 + TUNING.awayMs + 500);
  assert.ok(me.auto && !me.connected, "autopilot while the phone is away");
  const x0 = me.x;
  run(a, 3);
  assert.ok(!me.down && Math.abs(me.x - x0) > 100, "the autopilot keeps flying it");
  input(a, me, { mx: 0.5 });
  assert.ok(!me.auto && me.connected, "back in control");
});

// ——————————————————————————— Rendering isolation ———————————————————————————
test("isolation: the new material path (jetgfx) is off for every other game", () => {
  const renderer = readFileSync("src/client/renderer.ts", "utf8");
  assert.match(renderer, /hooks: RenderHooks \| null = null/, "no hooks unless a game sets them");
  assert.ok(!/jetgfx|aircraftmesh|jetscene/.test(renderer), "the shared renderer doesn't know the Sky Aces passes");
  const users: string[] = [];
  for (const f of readdirSync("src/client")) {
    if (!f.endsWith(".ts")) continue;
    const src = readFileSync("src/client/" + f, "utf8");
    if (/from "\.\/jetgfx\.ts"/.test(src)) users.push(f);
  }
  assert.deepEqual(users.sort(), ["bomberscene.ts", "jetscene.ts"], "only the flight scenes (Sky Aces, and Bomber Missions which reuses it) install the new material path");
  const hub = readFileSync("src/client/hub.ts", "utf8");
  assert.match(hub, /JetScene/, "the hub previews Sky Aces with its own scene");
});

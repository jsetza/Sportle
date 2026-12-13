import test from "node:test";
import assert from "node:assert/strict";
import { angler, fish, RodReader, cast, bag } from "../src/shared/fishing.ts";
import {
  lake,
  start,
  stepFishing,
  add,
  input,
  pick,
  fight,
  weight,
  windowMs,
} from "../src/server/fishing.ts";
import { createFishingRoom, joinFishing, rooms } from "../src/server/rooms.ts";
import { attachDaily, completeDaily, attemptFor } from "../src/server/daily.ts";
import { dailyFor, DAY, LAUNCH } from "../src/shared/daily.ts";
function setup(opts = {}) {
  const g = lake(opts);
  g.seed = 22;
  const p = add(g, "x", "Joe");
  p.ready = true;
  start(g);
  let now = 1000,
    seq = 0;
  const tick = (n: number) => {
    for (let i = 0; i < n; i++) {
      p.lastSeen = now;
      stepFishing(g, (now += 1000 / 120));
    }
  };
  const send = (key: string, more = {}) =>
    input(
      g,
      p,
      {
        seq: ++seq,
        action: seq,
        key,
        t: now,
        reel: 0,
        lean: 0,
        dip: false,
        power: 0.5,
        aim: 0,
        lag: 80,
        ...more,
      },
      now,
    );
  return { g, p, tick, send };
}
test("RodReader synthetic still, cast peak, timing, aim, twitch, yank and gyro circles", () => {
  const r = new RodReader();
  for (let i = 0; i < 100; i++) assert.equal(r.sample(i * 16, 0, 0), "");
  r.start(1600);
  assert.equal(r.release(1601), null);
  r.filter.angle.yaw = -17.5;
  r.filter.angle.roll = -30;
  assert.equal(r.lean, -1);
  r.start(1700);
  r.sample(1710, 130, 0);
  r.sample(1760, -240, 0);
  r.sample(1790, -80, 0);
  const a = r.release(1820)!;
  assert.equal(a.aim, 0.5);
  assert.equal(a.lag, 60);
  assert.equal(a.power, 240 / 330);
  assert.ok(cast(a.power, 0, 60).range > cast(0.2, 0, 60).range);
  for (const lag of [-5, 170]) assert.ok(!cast(0.5, 0, lag).perfect);
  assert.equal(r.sample(2000, 85, 0), "twitch");
  assert.equal(r.sample(2460, 205, 0), "hook");
  for (let j = 0; j < 50; j++)
    r.sample(3000 + j * 16, 120 * Math.sin(j * 0.23), 120 * Math.cos(j * 0.23));
  assert.ok(r.reel > 0.5);
});
test("arc, current, depth and timestamped early, valid and late hooks", () => {
  for (const result of ["early", "valid", "late"]) {
    const { p, send, tick } = setup({ spot: 1 });
    send("cast");
    tick(60);
    assert.ok(p.y > 2 && p.z < p.range);
    tick(120);
    assert.ok(p.y < 0 && p.x > 0);
    for (let i = 0; i < 500 && p.stage === "wait"; i++) tick(1);
    assert.equal(p.stage, "nibble");
    if (result === "early") {
      send("hook");
      assert.match(p.message, /Spooked/);
      continue;
    }
    tick(84);
    assert.equal(p.stage, "bite");
    tick(103);
    send("hook", {
      t: p.biteAt + (result === "valid" ? 300 : windowMs(p) + 10),
    });
    assert.equal(String(p.stage), result === "valid" ? "fight" : "lost");
  }
});
test("run counter, red and slack timers, jump dip", () => {
  const { p, g, tick } = setup();
  Object.assign(p, {
    stage: "fight",
    kind: 1,
    kg: 3,
    line: 22,
    age: 1.6,
    reel: 1,
  });
  tick(12);
  assert.equal(p.energy, 1);
  assert.ok(p.tension > 0.4);
  p.lean = 1;
  tick(12);
  assert.ok(p.energy < 1);
  tick(209);
  assert.match(p.message, /SNAP/);
  Object.assign(p, {
    stage: "fight",
    age: 0,
    tension: 0,
    reel: 0,
    run: 0,
    red: 0,
    kind: 0,
  });
  tick(350);
  assert.match(p.message, /slack/);
  for (const dip of [true, false]) {
    Object.assign(p, {
      stage: "fight",
      kind: 1,
      age: 3.9,
      tension: 0.72,
      slack: 0,
      dip,
      dipped: false,
    });
    fight(g, p);
    p.age = 4;
    fight(g, p);
    assert.equal(p.stage, dip ? "fight" : "lost");
  }
});
test("seeded habitat, lure, rarity and weight limits", () => {
  const { g, p } = setup({ time: 1 });
  let rare = 0;
  for (let i = 0; i < 5000; i++) {
    const k = pick(g, p),
      f = fish[k];
    assert.ok(f.spots.includes(0) && f.hour !== 3 && !f.active);
    if (f.rare) rare++;
    assert.ok(weight(k, i / 5000) >= f.min && weight(k, i / 5000) <= f.max);
  }
  assert.ok(rare > 0 && rare < 400);
  g.spot = 3;
  assert.equal(pick(g, p), -1);
  p.worked = 1;
  assert.equal(pick(g, p), 8);
});
test("best three, tournament tie, hunt, bots", () => {
  const { g, p, tick } = setup({ mode: 1, bots: 1 });
  p.bag = [6, 5, 3];
  Object.assign(p, { stage: "fight", kind: 0, line: 0, energy: 0, kg: 4 });
  tick(1);
  assert.equal(bag(p), 15);
  g.players[1].bag = [15];
  g.seconds = 0;
  tick(1);
  assert.match(g.winner, /Joe & Patient/);
  const h = setup({ mode: 2 });
  Object.assign(h.p, { stage: "fight", kind: 3, line: 0, energy: 0, kg: 6 });
  h.tick(1);
  assert.equal(h.g.winner, "Joe");
  const b = setup({ bots: 3, level: 1 });
  b.tick(36000);
  for (const q of b.g.players.slice(1))
    assert.ok(q.landed > 0 && q.landed < 25);
});
test("credential reconnect, foreign player, stale and duplicate input, background hold", () => {
  const r = createFishingRoom({}),
    g = r.fishing!;
  try {
    const { player: p, credential } = joinFishing(r, "One", undefined);
    p.ready = true;
    start(g);
    const a = {
      seq: 1,
      t: 1000,
      action: 1,
      key: "cast",
      reel: 0,
      lean: 0,
      dip: false,
      power: 0.5,
      aim: 0,
      lag: 0,
    };
    assert.ok(!input(g, angler("x", "X"), a, 1000));
    assert.ok(!input(g, p, a, 4000));
    assert.ok(input(g, p, a, 1000));
    assert.ok(!input(g, p, a, 1000));
    p.stage = "idle";
    input(g, p, { ...a, seq: 2 }, 1000);
    assert.equal(p.stage, "idle");
    p.connected = false;
    p.stage = "fight";
    p.tension = 1;
    for (let i = 0; i < 600; i++) stepFishing(g);
    assert.equal(p.stage, "fight");
    assert.equal(joinFishing(r, "Other", credential).player, p);
  } finally {
    rooms.delete(r.code);
  }
});
test("all three fishing Daily goals accept only earned results", () => {
  const goals = new Set();
  for (let i = 0; i < 40; i++) {
    const c = dailyFor(
      new Date(Date.parse(LAUNCH) + i * DAY).toISOString().slice(0, 10),
    );
    if (c.game !== "fishing") continue;
    goals.add(c.id);
    for (const success of [true, false]) {
      const r = createFishingRoom(c.setup, true);
      try {
        attachDaily(r, c);
        const p = add(r.fishing!, "a", "A");
        p[c.id === "fishing-2" ? "casts" : "landed"] =
          c.target - Number(!success);
        r.fishing!.phase = "over";
        completeDaily(r);
        assert.equal(attemptFor(r)?.result?.solved, success);
      } finally {
        rooms.delete(r.code);
      }
    }
  }
  assert.equal(goals.size, 3);
});

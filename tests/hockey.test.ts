import test from "node:test";
import assert from "node:assert/strict";
import {
  TUNING as C,
  body,
  stepPuck,
  moveBat,
  L,
  W,
  G,
  R,
  M,
  sign,
} from "../src/shared/hockey.ts";

test("Hockey · maximum speed across all rail quadrants and corners never tunnels or gains energy", () => {
  const faces = new Set<string>();
  for (let i = 0; i < 1440; i++) {
    const angle = (i * Math.PI) / 720;
    const p = body(0, 0, 11 * Math.cos(angle), 11 * Math.sin(angle));
    for (let j = 0; j < 180; j++) {
      const speed = Math.hypot(p.vx, p.vy);
      if (stepPuck(p, C.dt, [], (id) => faces.add(id)) !== -1) break;
      assert.ok(Math.hypot(p.vx, p.vy) <= speed + 1e-8);
      assert.ok(Math.abs(p.y) <= W - R + 1e-6, JSON.stringify(p));
      assert.ok(Math.abs(p.x) <= L + R + 1e-6);
      if (Math.abs(p.y) > G) assert.ok(Math.abs(p.x) <= L - R + 1e-6);
      if (Math.abs(p.x) > L - C.corner && Math.abs(p.y) > W - C.corner)
        assert.ok(
          Math.hypot(
            Math.abs(p.x) - L + C.corner,
            Math.abs(p.y) - W + C.corner,
          ) <=
            C.corner - R + 1e-6,
        );
    }
  }
  assert.deepEqual(
    faces,
    new Set(["north", "south", "east", "west", "corner", "post"]),
  );
});
test("Hockey · both goal lines require full clearance, grazing the round post deflects", () => {
  for (const d of [-1, 1])
    for (const f of [-1, 1]) {
      const p = body(d * (L - R), f * (G - R - C.post - 0.001), d * 6, 0);
      assert.equal(stepPuck(p), -1);
      assert.equal(stepPuck(p), d > 0 ? 0 : 1);
      const q = body(d * 0.943, f * (G - 0.001), d * 11, 0);
      assert.equal(stepPuck(q), -1);
      assert.ok(q.vx * d < 0);
    }
});
test("Hockey · relative sweep catches head-on and oblique moving mallets", () => {
  for (let i = 0; i < 360; i++) {
    const x = Math.cos((i * Math.PI) / 180),
      y = Math.sin((i * Math.PI) / 180);
    for (const offset of [-0.075, 0, 0.075]) {
      const b = {
        id: "b",
        team: 0,
        ...body(-0.5 - 0.05 * x, -0.05 * y, -6 * x, -6 * y),
      };
      const p = body(
        -0.5 - 0.105 * x - offset * y,
        -0.105 * y + offset * x,
        11 * x,
        11 * y,
      );
      let collisions = 0;
      stepPuck(p, C.dt, [b], () => collisions++);
      assert.ok(collisions > 0);
      assert.ok(Math.hypot(p.x - b.x, p.y - b.y) >= M + R - 1e-6);
      assert.ok(Math.hypot(p.vx, p.vy) <= 11.000001);
    }
  }
});
test("Hockey · legal halves, acceleration, braking and speed bounds", () => {
  for (const team of [0, 1]) {
    const b = { ...body(-0.65 * sign(team)), team, id: "h" };
    for (let i = 0; i < 1200; i++) {
      const { vx, vy } = b;
      moveBat(b, { x: Math.sin(i / 33) * 1.8, y: 0.9 * Math.cos(i / 31) });
      assert.ok(Math.hypot(b.vx, b.vy) <= C.maxMallet + 0.00001);
      assert.ok(
        Math.hypot(b.vx - vx, b.vy - vy) <= C.dt * C.acceleration + 0.00001,
        `${i} ${JSON.stringify(b)} ${vx},${vy}`,
      );
      assert.ok(
        -b.x * sign(team) >= M &&
          Math.abs(b.x) <= L - M &&
          Math.abs(b.y) <= W - M,
      );
    }
  }
});
import {
  addHockey,
  newHockey,
  hockeyInput,
  startHockey,
  stepHockey,
  disconnect,
} from "../src/server/hockey.ts";
import { createHockeyRoom, joinHockey, rooms } from "../src/server/rooms.ts";
function match(limit = false) {
  const g = newHockey({ mode: 2, limit }, 1);
  for (const id of ["a", "b"]) addHockey(g, id, id).ready = true;
  startHockey(g);
  return g;
}
test("Hockey · 7 seconds, dead puck, and rail trap trigger fresh serves", () => {
  const g = match(true);
  for (let i = 0; i < 842; i++) stepHockey(g);
  assert.equal(g.serve, 1);
  assert.ok(g.puck.x > 0);
  g.puck = body();
  for (let i = 0; i < 362; i++) stepHockey(g);
  assert.match(g.message, /DEAD/);
  const p = g.players[0];
  hockeyInput(g, p, { x: -0.5, y: W - 2 * R - M, seq: 1, t: Date.now() });
  g.puck = body(-0.5, W - R);
  for (let i = 0; i < 430; i++) stepHockey(g);
  assert.match(g.message, /TRAPPED/);
  assert.equal(g.serve, 1);
});
test("Hockey · possession after a goal, match and rematch", () => {
  const g = match();
  for (let i = 1; i <= 7; i++) {
    g.puck = body(0.99, 0, 10);
    stepHockey(g);
    assert.equal(g.score[0], i);
    for (let j = 0; j < 280; j++) stepHockey(g);
    assert.equal(g.serve, 1);
    if (i < 7) assert.ok(g.puck.x > 0);
  }
  assert.equal(g.winner, 0);
  startHockey(g);
  assert.deepEqual(g.score, [0, 0]);
});
test("Hockey · reject stale, future, out of order and flooded inputs, clamp target", () => {
  const g = match(),
    p = g.players[0],
    t = Date.now();
  const send = (seq: number, time = t + seq, x = 55) =>
    hockeyInput(g, p, { t: time, seq, x, y: -99 }, t);
  assert.ok(!send(1, t - 400) && !send(1, t + 125) && !send(1, t, NaN));
  assert.ok(send(1) && !send(1) && !send(0) && !send(2, t - 1));
  for (let i = 2; i < 80; i++) send(i);
  assert.ok(!send(80));
  for (let i = 0; i < 100; i++) stepHockey(g, t);
  assert.ok(Math.abs(p.x + M) < 0.003 && Math.abs(p.y + W - M) < 0.003);
});
test("Hockey · household readiness, credentials, offline pause and rejoin", () => {
  const r = createHockeyRoom({ mode: 3 }),
    g = r.hockey!;
  try {
    const a = joinHockey(r, "A", "host");
    assert.throws(() => startHockey(g));
    assert.throws(() => joinHockey(r, "B", "host"));
    const b = joinHockey(r, "B", "away");
    a.player.ready = b.player.ready = true;
    startHockey(g);
    disconnect(b.player);
    stepHockey(g);
    assert.ok(g.away);
    assert.throws(() => joinHockey(r, "A", "away", "bad"));
    assert.equal(joinHockey(r, "B", "away", b.credential).player, b.player);
    stepHockey(g);
    assert.ok(g.away, "a fresh page cannot unpause while selecting a grip");
    const t = Date.now();
    assert.ok(hockeyInput(g, b.player, { seq: 1, t, ready: false }, t));
    stepHockey(g, t);
    assert.ok(g.away);
    assert.ok(
      hockeyInput(g, b.player, { seq: 2, t: t + 1, ready: true }, t + 1),
    );
    stepHockey(g, t + 1);
    assert.ok(!g.away);
    assert.ok(!JSON.stringify(g).includes("account"));
  } finally {
    rooms.delete(r.code);
  }
});
import { MalletReader, fromPad, hostMallet } from "../src/shared/hockey.ts";
test("Hockey · filtered tilt, pointing, drift, flick gating and rotated halves", () => {
  const results = [];
  for (const rate of [60, 120]) {
    const r = new MalletReader();
    r.orientation(180, 0, 0, 0, 0, false);
    r.center(0);
    r.orientation(180, 0.7, -1, 0, 1, false);
    assert.equal(Math.abs(r.x) + Math.abs(r.y), 0);
    for (let i = 1; i <= rate; i++)
      r.orientation(180, 0, 16, 0, (i * 1000) / rate, false);
    results.push(r.x);
    assert.ok(r.x > 0.5);
    assert.ok(
      !r.rotation(80, 1000) && r.rotation(560, 1020) && !r.rotation(650, 1040),
    );
    r.rotation(0, 1050);
    assert.ok(!r.rotation(620, 1180));
    r.orientation(180, 0, 0, 0, 1300, true);
    r.center(1300);
    for (let i = 1; i <= rate; i++)
      r.orientation(166, 0, 0, 0, 1300 + (i * 400) / rate, true);
    assert.ok(r.x > 0.2);
  }
  assert.ok(Math.abs(results[0] - results[1]) < 0.025);
  assert.equal(fromPad(0, 0.3, 0.4).x, -fromPad(1, 0.3, 0.4).x);
});

test("Hockey · seeded Pro duels finish to seven with no five-second stall", () => {
  for (const seed of [1, 2, 3]) {
    const g = newHockey({ mode: 2, level: 2, style: seed % 3 }, seed);
    for (const id of ["a", "b"]) addHockey(g, id, id).ready = true;
    startHockey(g);
    for (const p of g.players) p.bot = true;
    let still = 0;
    for (let i = 0; i < 120 * 200 && g.phase !== "over"; i++) {
      stepHockey(g);
      still =
        g.phase === "playing" && Math.hypot(g.puck.vx, g.puck.vy) < 0.05
          ? still + 1
          : 0;
      assert.ok(still < 600);
    }
    assert.equal(g.phase, "over");
    assert.equal(Math.max(...g.score), 7);
  }
});
test("Hockey · ranked rules, timed overtime, best of three and feeder", () => {
  const ranked = newHockey({ mode: 6, to: 11, best: 5, limit: false });
  assert.deepEqual([ranked.to, ranked.best, ranked.limit], [7, 1, true]);
  const g = match();
  g.best = 3;
  g.to = 0;
  g.remain = 0.006;
  stepHockey(g);
  assert.equal(g.phase, "playing");
  g.puck = body(0.99, 0, 10);
  stepHockey(g);
  assert.equal(g.wins[0], 1);
  for (let i = 0; i < 300; i++) stepHockey(g);
  assert.equal(g.game, 2);
  const lab = newHockey({ mode: 0 });
  addHockey(lab, "a", "A").ready = true;
  startHockey(lab);
  lab.puck = body(0.99, 0, 10);
  stepHockey(lab);
  assert.deepEqual(lab.score, [0, 0]);
  assert.ok(lab.puck.vx < 0);
});

test("Hockey · host pause follows the display even when away pairs first", () => {
  const g = newHockey({ mode: 3 });
  const away = addHockey(g, "a", "A", "away");
  assert.equal(hostMallet(g), undefined);
  const local = addHockey(g, "b", "B", "host");
  assert.equal(hostMallet(g), local);
  assert.notEqual(hostMallet(g), away);
});

/**
 * Sportle Bowling consistency and flow (owner request, 2026-11-30: "make the game more consistent
 * and playable"). Measured with scripts/bowling-measure.mjs before and after; each test pins one
 * change. Server logic and synthetic releases only — NOT a physical phone test.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { freshPins, launch, moveBall, pathAt, simulate, trace } from "../src/server/bowlphysics.ts";
import {
  addBowler,
  bowler,
  newBowl,
  phoneLaunch,
  release,
  startBowl,
  stepBowl,
} from "../src/server/bowling.ts";
import {
  BOT_AIM_TIME,
  LANE,
  RESULT_QUICK,
  RESULT_TIME,
  SWEEP_TIME,
  resultTime,
  scoreSheet,
} from "../src/shared/bowling.ts";
import type { BotLevel, Bowl } from "../src/shared/bowling.ts";
import { DEFAULT_GEAR } from "../src/shared/types.ts";
import type { Input } from "../src/shared/types.ts";

const phone = (board: number, strength: number, hook: number, side = 0) =>
  phoneLaunch({ ...bowler("a", "A"), board }, { strength, side, hook } as Input);

test("the same pocket release, 50 times, always leaves 8 or more pins down and mostly strikes", () => {
  // Before: the same ball left 4 to 10 pins (random scatter of ±6.3° and ±10% on each contact).
  const l = { x: 0.065, speed: 8, angle: 0, hook: 0 };
  const downs = Array.from({ length: 50 }, (_, s) => simulate(l, freshPins(), { seed: (s + 1) * 977 }).down);
  assert.ok(Math.min(...downs) >= 8, `fewest pins: ${Math.min(...downs)}`);
  const strikes = downs.filter((d) => d === 10).length;
  assert.ok(strikes >= 30, `strikes: ${strikes}/50`);
});

test("the predicted trail matches the real path within a board at every effort", () => {
  // The trail is drawn for a normal (0.6) bowl. Before, a gentle hook crossed up to 14 boards
  // from it (and into the gutter): the hook was set per second, so slow balls hooked more.
  for (const [board, hook] of [
    [0, 0],
    [0.5, -0.5],
    [0.5, -1],
    [-0.5, 0.8],
    [1, -1],
  ]) {
    const t = trace(phone(board, 0.6, hook));
    const predicted = t[t.length - 2];
    for (const strength of [0, 0.15, 0.35, 0.6, 0.85, 1]) {
      const real = pathAt(phone(board, strength, hook));
      assert.ok(!real.gutter, `board ${board} hook ${hook} effort ${strength}: no gutter`);
      const miss = Math.abs(real.x - predicted) / LANE.board;
      assert.ok(miss < 1, `board ${board} hook ${hook} effort ${strength}: ${miss.toFixed(1)} boards off`);
    }
  }
});

test("a normal-speed ball hooks exactly as before; only slow and fast balls changed", () => {
  // The hook model was reworked to depend on distance, with the normal bowl (8 m/s) as the
  // reference, so the familiar normal-speed break is unchanged (old crossings at 8 m/s: full hook
  // -0.234 m, half hook -0.066 m; now within half a board of those).
  const full = pathAt({ x: 0.3, speed: 8, angle: 0, hook: -1 }).x;
  const half = pathAt({ x: 0.3, speed: 8, angle: 0, hook: -0.5 }).x;
  assert.ok(Math.abs(full - -0.234) < 0.02, `full hook crosses ${full.toFixed(3)}`);
  assert.ok(Math.abs(half - -0.066) < 0.02, `half hook crosses ${half.toFixed(3)}`);
});

test("gentle bowls still reach the pins and knock them down", () => {
  for (const strength of [0, 0.1]) {
    const l = phone(0, strength, 0);
    const b = launch(l);
    let t = 0;
    while (b.d < LANE.length && t < 10) {
      moveBall(b, 1 / 240);
      t += 1 / 240;
    }
    assert.ok(b.d >= LANE.length, `effort ${strength}: reached the pins`);
    assert.ok(t < 4.5, `effort ${strength}: in ${t.toFixed(1)} s`);
    const downs = [1, 2, 3, 4, 5].map((s) => simulate(phone(0.16, strength, 0), freshPins(), { seed: s }).down);
    assert.ok(downs.every((d) => d >= 5), `effort ${strength}: pins down ${downs}`);
  }
});

/** Bot-only games at one level: average score. */
function botAverage(level: Exclude<BotLevel, "">, games: number) {
  const scores: number[] = [];
  for (let g = 0; g < games; g++) {
    const b = newBowl("game", "neon", level, 6);
    b.seed = g * 7919 + 1;
    const h = addBowler(b, "h", "H", "right", "classic", { ...DEFAULT_GEAR });
    Object.assign(h, { ready: true, sensors: true, calibrated: true, lastSeen: Date.now() });
    startBowl(b);
    b.players = b.players.filter((p) => p.bot);
    b.turn = 0;
    for (let i = 0; i < 120 * 600 && b.phase !== "over"; i++) stepBowl(b);
    assert.equal(b.phase, "over");
    scores.push(scoreSheet(b.players[0].rolls).total);
  }
  return scores.reduce((a, n) => a + n, 0) / games;
}

test("bot levels are clearly apart: Rookie < Club < Pro", () => {
  // Before: Rookie 170, Club 200, Pro 214 (40 games each).
  const easy = botAverage("easy", 30),
    medium = botAverage("medium", 30),
    hard = botAverage("hard", 30);
  assert.ok(easy > 90 && easy < 150, `Rookie ${easy}`);
  assert.ok(medium > 145 && medium < 195, `Club ${medium}`);
  assert.ok(hard > 185 && hard < 240, `Pro ${hard}`);
  assert.ok(medium - easy > 25 && hard - medium > 20, `${easy} / ${medium} / ${hard}`);
});

function liveGame() {
  const b = newBowl("game", "neon", "", 6);
  const p = addBowler(b, "a", "A", "right", "classic", { ...DEFAULT_GEAR });
  Object.assign(p, { ready: true, sensors: true, calibrated: true, lastSeen: Date.now() });
  startBowl(b);
  return { b, p };
}
/** Step until the phase changes; returns the seconds it took. */
function timePhase(b: Bowl, p: { lastSeen: number }) {
  const from = b.phase;
  let t = 0;
  while (b.phase === from && t < 20) {
    p.lastSeen = Date.now();
    stepBowl(b);
    t += 1 / 120;
  }
  return t;
}

test("flow: a plain count moves on quicker than a strike or spare (which keep the replay)", () => {
  assert.equal(resultTime({ callout: "STRIKE" }), RESULT_TIME);
  assert.equal(resultTime({ callout: "SPARE" }), RESULT_TIME);
  assert.equal(resultTime({ callout: "" }), RESULT_QUICK);
  assert.equal(resultTime({ callout: "GUTTER" }), RESULT_QUICK);
  const { b, p } = liveGame();
  release(b, p, { x: 0.4, speed: 7, angle: 0.05, hook: 0 }); // gutter ball
  timePhase(b, p); // rolling
  assert.equal(b.phase, "result");
  const shown = timePhase(b, p);
  assert.ok(Math.abs(shown - RESULT_QUICK) < 0.05, `result shown ${shown.toFixed(2)} s`);
  assert.ok(Math.abs(timePhase(b, p) - SWEEP_TIME) < 0.05);
  assert.equal(b.phase, "aim");
});

test("flow: the roll ends soon after the ball drops into the pit, even if a pin keeps sliding", () => {
  const { b, p } = liveGame();
  release(b, p, { x: 0, speed: 8, angle: 0, hook: 0 });
  // A pin that never stops sliding (kept moving by hand) used to hold the ball open for 9 s.
  let t = 0;
  while (b.phase === "rolling" && t < 12) {
    const q = b.pins.find((x) => x.down && !x.gone);
    if (q && b.ball?.phase === "pit") q.vd = 0.05;
    p.lastSeen = Date.now();
    stepBowl(b);
    t += 1 / 120;
  }
  assert.equal(b.phase, "result");
  assert.ok(t < 5.5, `rolled for ${t.toFixed(1)} s`);
});

test("flow: a bot lines up for BOT_AIM_TIME, not longer", () => {
  const b = newBowl("practice", "neon", "medium", 6);
  b.players.push(Object.assign(bowler("bot", "Club"), { bot: "medium" as const, ready: true }));
  b.phase = "lobby";
  const h = addBowler(b, "h", "H", "right", "classic", { ...DEFAULT_GEAR });
  Object.assign(h, { ready: true, sensors: true, calibrated: true, lastSeen: Date.now() });
  startBowl(b);
  b.turn = b.players.findIndex((q) => q.bot);
  const waited = timePhase(b, h);
  assert.equal(b.phase, "rolling");
  assert.ok(Math.abs(waited - BOT_AIM_TIME) < 0.05, `bot waited ${waited.toFixed(2)} s`);
});

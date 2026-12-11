import assert from "node:assert/strict";
import test from "node:test";
import {
  allowedDate,
  dailyFor,
  DAY,
  dayIndex,
  GAMES,
  LAUNCH,
  metGoal,
  streaks,
} from "../src/shared/daily.ts";
import { attachDaily, attemptFor, completeDaily } from "../src/server/daily.ts";
import { createDerbyRoom, rooms } from "../src/server/rooms.ts";

test("Daily selection is deterministic, rotates through all sports and respects repeat windows", () => {
  const last = new Map<string, number>();
  const games = new Set();
  let previous = "";
  for (let i = 0; i < 730; i++) {
    const date = new Date((dayIndex(LAUNCH) + i) * DAY)
      .toISOString()
      .slice(0, 10);
    const c = dailyFor(date);
    assert.deepEqual(c, dailyFor(date));
    assert.notEqual(c.game, previous);
    assert.ok(i - (last.get(c.id) ?? -100) > 30);
    assert.ok(c.title.length <= 60);
    assert.equal(metGoal(c, c.target), true);
    assert.equal(metGoal(c, c.target + (c.atMost ? 1 : -1)), false);
    last.set(c.id, i);
    previous = c.game;
    games.add(c.game);
  }
  assert.equal(last.size, 40);
  assert.equal(games.size, GAMES.length);
});
test("Date guard validates calendar days and accepts both sides of local midnight", () => {
  const now = Date.parse("2026-12-13T00:01:00Z");
  assert.ok(allowedDate("2026-12-12", now));
  assert.ok(allowedDate("2026-12-14", now));
  assert.ok(!allowedDate("2026-12-15", now));
  assert.ok(!allowedDate("2027-02-29", now));
});
test("Streak survives until today's window closes and a missed day breaks it", () => {
  const history = {
    "2026-12-10": { tries: 1, solved: true },
    "2026-12-11": { tries: 2, solved: true },
  };
  assert.deepEqual(streaks(history, "2026-12-12"), { best: 2, current: 2 });
  assert.deepEqual(streaks(history, "2026-12-13"), { best: 2, current: 0 });
});
test("Daily result waits for an authoritative game result and records it once", () => {
  const r = createDerbyRoom("solo", []);
  try {
    let day = dayIndex(LAUNCH);
    let c = dailyFor(LAUNCH);
    while (c.game !== "derby")
      c = dailyFor(new Date(++day * DAY).toISOString().slice(0, 10));
    attachDaily(r, c);
    completeDaily(r);
    assert.equal(attemptFor(r)?.result, undefined);
    r.derby!.batters[0].hrs = c.target;
    r.derby!.phase = "over";
    completeDaily(r);
    r.derby!.batters[0].hrs = 0;
    completeDaily(r);
    assert.deepEqual(attemptFor(r)?.result, { value: c.target, solved: true });
  } finally {
    rooms.delete(r.code);
  }
});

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
import { createDerbyRoom, createSliceRoom, rooms } from "../src/server/rooms.ts";
import { SLICE_FROM } from "../src/shared/daily.ts";
import { addSlicer, endSlice, startSlice, stepSlice } from "../src/server/slice.ts";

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
  assert.equal(last.size, 51);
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
test("Slice joins on SLICE_FROM without changing any earlier day", () => {
  // The rotation before Slice, written out independently.
  const hash = (text: string) => {
    let h = 2166136261;
    for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return h >>> 0;
  };
  const twelve = GAMES.filter((g) => g !== "slice").sort((a, b) =>
    a === b ? 0 : a === "pulse" ? 1 : b === "pulse" ? -1 : a === "fishing" ? 1 : b === "fishing" ? -1 : hash("sportle-v1:" + a) - hash("sportle-v1:" + b),
  );
  const start = dayIndex(LAUNCH),
    from = dayIndex(SLICE_FROM);
  assert.equal((from - start) % 12, 0, "Slice starts a fresh cycle");
  for (let d = start; d < from; d++) {
    const date = new Date(d * DAY).toISOString().slice(0, 10);
    assert.equal(dailyFor(date).game, twelve[(d - start) % 12], date);
  }
  assert.equal(dailyFor(SLICE_FROM).game, "slice");
  const ids = new Set<string>();
  for (let d = from; d < from + 13 * 4; d++) {
    const c = dailyFor(new Date(d * DAY).toISOString().slice(0, 10));
    if (c.game === "slice") ids.add(c.id);
  }
  assert.deepEqual([...ids].sort(), ["slice-0", "slice-1", "slice-2", "slice-3"]);
});
test("Slice daily results come from the server's own counts, with the day's seed", () => {
  let day = dayIndex(SLICE_FROM);
  const byId = new Map<string, ReturnType<typeof dailyFor>>();
  while (byId.size < 4) {
    const c = dailyFor(new Date(day++ * DAY).toISOString().slice(0, 10));
    if (c.game === "slice") byId.set(c.id, c);
  }
  for (const [id, c] of byId) {
    const r = createSliceRoom({ ...c.setup }, c.seed, true);
    try {
      attachDaily(r, c);
      const g = r.slice!;
      assert.equal(g.seed >>> 0, c.seed >>> 0, "the day's seed");
      if (id === "slice-0") assert.equal(g.duration, 60);
      if (id === "slice-3") assert.equal(g.mode, "precision");
      const p = addSlicer(g, "a", "A", "right");
      p.calibrated = p.ready = true;
      startSlice(g);
      let now = Date.now();
      for (let i = 0; i < 400; i++) stepSlice(g, (now += 8));
      completeDaily(r);
      assert.equal(attemptFor(r)?.result, undefined, id + " waits for the round");
      if (id === "slice-0") p.slices = c.target;
      if (id === "slice-1") p.bestStroke = c.target;
      if (id === "slice-2") {
        p.score = c.target;
        completeDaily(r);
        assert.equal(attemptFor(r)?.result, undefined, "no-hazard score is judged at the end");
        p.hazards = 1;
        endSlice(g);
      }
      if (id === "slice-3") p.cores = c.target;
      completeDaily(r);
      const result = attemptFor(r)?.result;
      assert.ok(result, id);
      assert.equal(result.solved, id !== "slice-2", id);
    } finally {
      rooms.delete(r.code);
    }
  }
});

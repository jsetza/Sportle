import test from "node:test";
import assert from "node:assert/strict";
import {
  chart,
  pointAt,
  lengthMs,
  windows,
  kinds,
} from "../src/shared/pulsecharts.ts";
import { tracks, beatMs, arrange } from "../src/shared/pulsetracks.ts";
import {
  PulseReader,
  judge,
  median,
  bias,
  empty,
  score,
  profile,
  award,
  type Sample,
} from "../src/shared/pulse.ts";
import {
  pulse,
  attach,
  pulseInput,
  stepPulse,
  startPulse,
} from "../src/server/pulse.ts";
import { dailyFor, LAUNCH, DAY } from "../src/shared/daily.ts";
import { createPulseRoom, joinPulse, rooms } from "../src/server/rooms.ts";
import { attachDaily, completeDaily, attemptFor } from "../src/server/daily.ts";
const config = pulse({}),
  ring = chart(config)[0];
const line = (at = 0, x = ring.x, y = ring.y) => [
  { t: at - 30, x: x - 0.2, y, roll: 0 },
  { t: at + 30, x: x + 0.2, y, roll: 0 },
];
test("Pulse | tempo, arrangements, reach and hand recovery across all songs", () => {
  const seen = new Set();
  for (let song = 0; song < tracks.length; song++)
    for (let level = 0; level < 4; level++)
      for (const dual of [true, false]) {
        const s = pulse({ song, level, dual }),
          ns = chart(s);
        assert.deepEqual(ns, chart(s));
        assert.ok(ns.length > 40);
        const prev = new Map<number, number>();
        for (const n of ns) {
          seen.add(n.kind);
          assert.ok(n.t + n.duration < lengthMs(s));
          assert.ok(n.show < n.t);
          assert.ok(n.t - (prev.get(n.hand) ?? -10000) > 155);
          prev.set(n.hand, n.t + n.duration);
          for (let i = 0; i <= 10; i++) {
            const q = pointAt(n, i / 10);
            assert.ok(Math.max(Math.abs(q.x), Math.abs(q.y)) < 1);
          }
        }
        assert.equal(lengthMs(s), beatMs(song) * 128);
        assert.notDeepEqual(arrange(song, 16 * 12), arrange(song, 0));
      }
  assert.equal(seen.size, kinds.length);
});
test("Pulse | relative yaw wrap, calibration, movement range and metronome bias", () => {
  const r = new PulseReader();
  r.sample(359, 20, 0, 0, 1);
  r.center();
  for (let i = 1; i <= 20; i++) r.sample(1, 20, 0, 0, i * 16);
  assert.ok(Math.abs(r.filter.angle.yaw) < 3);
  const p = r.sample(325, 45, 30, 0, 600);
  assert.ok(p.x > 0.8 && p.y < -0.7 && p.roll > 0.25);
  r.train();
  assert.ok(r.range >= 10 && r.range <= 42);
  assert.equal(median([bias(690), bias(1345), bias(300)]), 45);
  assert.equal(bias(630), -20);
});
test("Pulse | interpolated crossings, stationary rejection, timing grades and direction", () => {
  for (const [i, t] of [0, 75, 130, 240].entries())
    assert.equal(judge(ring, line(t), 1).grade, i);
  assert.deepEqual(windows(1), [45, 90, 145]);
  assert.equal(
    judge(
      ring,
      line().map((p) => ({ ...p, x: ring.x })),
      0,
    ).grade,
    3,
  );
  assert.equal(judge({ ...ring, kind: "Burst", dx: -1 }, line(), 0).grade, 3);
  assert.equal(
    judge(
      ring,
      line().map((p) => ({ ...p, t: p.t * 6 })),
      0,
    ).grade,
    3,
  );
  const s = empty();
  for (let i = 0; i < 12; i++) score(s, judge(ring, line(), 1), ring, 10);
  assert.equal(s.max, 12);
  assert.equal(s.score, 1500);
  score(s, judge(ring, [], 1), ring, 11);
  assert.equal(s.combo, 0);
});
test("Pulse | following flow, orbit, sustain and silence requires coverage", () => {
  for (const drill of [1, 2, 4, 7]) {
    const n = chart(pulse({ mode: 3, drill }))[0],
      path: Sample[] = [];
    for (let t = 0; t <= n.duration; t += 25)
      path.push({ ...pointAt(n, t / n.duration), roll: 0, t });
    assert.equal(judge(n, path, 1).grade, 0);
    assert.equal(judge(n, path.slice(0, 6), 1).grade, 3);
    if (drill === 2)
      assert.equal(
        judge(
          n,
          path.map((p) => ({ ...p, y: 2 * n.y - p.y })),
          1,
        ).grade,
        3,
      );
  }
});
test("Pulse | correct pairing, wrong credential, ready gates and rejoining the same hand", () => {
  const r = createPulseRoom({ dual: true }),
    g = r.pulse!;
  try {
    const a = joinPulse(r, "A", { hand: 1 });
    assert.throws(() => joinPulse(r, "duplicate", { hand: 1 }));
    assert.throws(() => joinPulse(r, "intruder", { credential: "bad" }));
    assert.throws(() => startPulse(g));
    const b = joinPulse(r, "B", { hand: 0 });
    a.pad.ready = b.pad.ready = true;
    startPulse(g);
    a.pad.connected = false;
    assert.equal(
      joinPulse(r, "rejoin", { credential: a.credential }).pad,
      a.pad,
    );
    assert.equal(g.players.length, 1);
  } finally {
    rooms.delete(r.code);
  }
});
test("Pulse | server grades by sample time, rejects replay, invalid ranges and out-of-room inputs", () => {
  const g = pulse({}),
    p = attach(g, "p", "one", 0),
    foreign = attach(pulse({}), "q", "two", 0);
  p.ready = true;
  startPulse(g);
  const t = g.start;
  let seq = 0;
  for (const a of line()) {
    const msg = { ...a, seq: ++seq, t: t + a.t };
    assert.ok(!pulseInput(g, foreign, msg, t + 200));
    assert.ok(!pulseInput(g, p, { ...msg, x: 2 }, t + 200));
    assert.ok(!pulseInput(g, p, msg, t + 600));
    assert.ok(pulseInput(g, p, msg, t + 200));
    assert.ok(!pulseInput(g, p, msg, t + 200));
  }
  stepPulse(g, t + 600);
  stepPulse(g, t + 650);
  assert.equal(g.players[0].stats.counts[0], 1);
  stepPulse(g, t + lengthMs(g) + 900);
  assert.equal(g.phase, "over");
  assert.equal(g.players[0].stats.judged, chart(g).length);
});
test("Pulse | co-op parts, shared competitive charts, endless and progression", () => {
  const g = pulse({ mode: 5 });
  assert.notDeepEqual(chart(g, 0), chart(g, 1));
  const v = pulse({ mode: 6 });
  assert.deepEqual(chart(v), chart(v, 0));
  const s = pulse({ mode: 2 }),
    p = attach(s, "id", "A", 0);
  p.ready = true;
  startPulse(s);
  p.seen = s.start + lengthMs(s) + 900;
  stepPulse(s, p.seen);
  assert.equal(s.round, 2);
  assert.equal(s.level, 1);
  const b = profile();
  s.players[0].stats.accuracy = 70;
  award(b, pulse({ mode: 1 }), s.players[0]);
  assert.equal(b.unlocked, 1);
});
test("Pulse | all four solo Daily goals use completed server stats", () => {
  const seen = new Set();
  for (let i = 0; i < 48; i++) {
    const c = dailyFor(
      new Date(Date.parse(LAUNCH) + i * DAY).toISOString().slice(0, 10),
    );
    if (c.game !== "pulse") continue;
    seen.add(c.id);
    for (const pass of [true, false]) {
      const r = createPulseRoom(c.setup, true),
        g = r.pulse!;
      try {
        attachDaily(r, c);
        attach(g, "p", "A", 0);
        assert.throws(() => attach(g, "q", "B", 1));
        const st = g.players[0].stats;
        st.max = st.accuracy = st.counts[0] = c.target - Number(!pass);
        completeDaily(r);
        assert.equal(attemptFor(r)?.result, undefined);
        g.phase = "over";
        completeDaily(r);
        assert.equal(attemptFor(r)?.result?.solved, pass);
      } finally {
        rooms.delete(r.code);
      }
    }
  }
  assert.equal(seen.size, 4);
});

import { atBeat, phraseTime } from "../src/shared/pulsetracks.ts";
test("Pulse | chart time follows the audio timeline across a tempo change and phrase offsets", () => {
  const map = {
    offsetMs: 25,
    tempo: [
      { beat: 0, bpm: 120 },
      { beat: 4, bpm: 60 },
    ],
  };
  assert.equal(atBeat(map, 5), 3025);
  assert.equal(atBeat(map, 5, 0.5), 6050);
  for (const speed of [0.55, 0.75, 0.9, 1]) {
    const g = pulse({ song: 4, mode: 3, section: 5, level: 3, speed });
    assert.equal(phraseTime(g.song, 5, 0, speed), 0);
    for (const n of chart(g)) {
      const tick = Math.round((n.t / beatMs(g.song, speed)) * 4);
      assert.ok(Math.abs(phraseTime(g.song, 5, tick / 4, speed) - n.t) < 0.001);
    }
  }
});
test("Pulse | Harmony requires two timely hands", () => {
  for (const together of [true, false]) {
    const g = pulse({ mode: 3, drill: 6, dual: true, level: 1 });
    const left = attach(g, "left", "Alex", 0),
      right = attach(g, "right", "Alex", 1);
    left.ready = right.ready = true;
    startPulse(g);
    const notes = chart(g);
    for (const pad of together ? [left, right] : [left]) {
      const n = notes[pad.hand];
      for (const [seq, a] of line(0, n.x, n.y).entries())
        pulseInput(g, pad, { ...a, t: g.start + a.t, seq }, g.start + 60);
    }
    stepPulse(g, g.start + 600);
    assert.equal(g.players[0].stats.counts[together ? 0 : 3], 2);
  }
});
test("Pulse | four online players complete a dense chart together, co-op chords resolve", () => {
  for (const mode of [5, 6]) {
    const g = pulse({ song: 5, mode, level: 3 });
    for (let i = 0; i < 4; i++) attach(g, "p" + i, "p" + i, 0).ready = true;
    startPulse(g);
    for (let t = 0; t < lengthMs(g) + 950; t += 28) {
      for (const {
        pads: [q],
      } of g.players)
        pulseInput(
          g,
          q,
          {
            seq: t,
            x: Math.sin(t / 100),
            y: Math.cos(t / 200),
            roll: 0,
            t: g.start + t,
          },
          g.start + t,
        );
      stepPulse(g, g.start + t);
    }
    assert.equal(g.phase, "over");
    for (const [i, p] of g.players.entries()) {
      assert.equal(p.stats.judged, chart(g, mode === 5 ? i : 0).length);
      if (mode === 6) assert.deepEqual(g.players[0].stats, p.stats);
    }
  }
});

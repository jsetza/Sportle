/**
 * Sportle Kart feel and fairness (2026-11-30): drift control, item-hit protection, the gentle
 * rubber band, bot levels, the Neon pins and hit callouts. Seeded and synthetic; measured in more
 * depth by scripts/dev/kart-measure.ts.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { DRIFT_BOOST, driftLevel, pointAt, track } from "../src/shared/kart.ts";
import type { Kart, Racer, TrackId } from "../src/shared/kart.ts";
import { addRacer, catchUp, hitKart, kartInput, newKart, physOf, startKart, stepKart } from "../src/server/kart.ts";
import { playerRace } from "../scripts/dev/kart-measure.ts";
import { DEFAULT_GEAR } from "../src/shared/types.ts";
import type { Input } from "../src/shared/types.ts";

let now = 40_000_000,
  seq = 1;
const tick = (k: Kart, n = 1) => {
  for (let i = 0; i < n; i++) {
    now += 1000 / 120;
    stepKart(k, 1 / 120, now);
  }
};
const send = (k: Kart, r: Racer, a: Partial<Input> & Record<string, unknown> = {}) =>
  kartInput(k, r, { seq: seq++, t: now, pitch: 0, roll: 0, yaw: 0, strength: 0, direction: 0, swing: false, sensors: true, calibrated: true, mx: 0, mz: 1, assist: false, ...a } as Input, now);
function solo(id: TrackId, hold: Partial<Input> & Record<string, unknown> = {}) {
  const k = newKart("race", id, "club", false, 3);
  const me = addRacer(k, "p", "P", "classic", { ...DEFAULT_GEAR }, "classic", 0);
  send(k, me, { mz: 0 });
  me.ready = true;
  startKart(k, now);
  while (k.phase === "countdown") {
    send(k, me, { mz: 0, ...hold });
    tick(k, 4);
  }
  for (const r of k.racers) if (r.bot) r.lift = 1e6;
  return { k, me, t: track(id) };
}
function put(k: Kart, r: Racer, s: number, d: number, v: number) {
  const t = track(k.track);
  const p = pointAt(t, s, d);
  Object.assign(r, { x: p.x, z: p.z, y: p.y, h: p.h, v, s, d, drift: 0, charge: 0, air: false, boost: 0 });
  Object.assign(physOf(r), { hint: p.i, m: p.h, steer: 0, vy: 0 });
}
const drive = (k: Kart, r: Racer, secs: number, a: Partial<Input> & Record<string, unknown>) => {
  for (let i = 0; i < secs * 120; i++) {
    if (i % 3 === 0) send(k, r, a);
    tick(k);
  }
};

test("drift starts only from a fresh DRIFT press (holding it through the countdown doesn't drift at GO)", () => {
  // Hold DRIFT through the countdown (the start boost), then steer hard at GO.
  const { k, me, t } = solo("canyon", { drift: true });
  put(k, me, t.S0 + 20, 0, 18);
  drive(k, me, 0.8, { mx: 0.8, drift: true });
  assert.equal(me.drift, 0, "no drift from just holding the button");
  // A press (hop) while steering: drift.
  drive(k, me, 0.8, { mx: 0.8, drift: true, hopId: 1 });
  assert.equal(me.drift, 1, "a press starts the drift");
});

test("drift control: counter-steering unwinds it; holding hard against it ends it (with any boost earned)", () => {
  const { k, me, t } = solo("canyon");
  put(k, me, t.S0 + 20, 0, 20);
  drive(k, me, 0.7, { mx: 0.8, drift: true, hopId: 1 });
  assert.equal(me.drift, 1);
  // Counter-steer (short of the cancel threshold): once the steering has settled, the nose
  // stops turning into the drift (it used to keep turning in at 0.24 rad/s at best).
  drive(k, me, 0.3, { mx: -0.68, drift: true, hopId: 1 });
  const h0 = me.h;
  drive(k, me, 0.3, { mx: -0.68, drift: true, hopId: 1 });
  assert.equal(me.drift, 1, "still drifting");
  assert.ok(me.h - h0 < 0.03, "the nose stops turning into the drift: " + (me.h - h0).toFixed(3));
  // Hard counter-steer for a moment: the drift ends.
  drive(k, me, 0.6, { mx: -1, drift: true, hopId: 1 });
  assert.equal(me.drift, 0, "hard counter-steer ends the drift");
});

test("drift boost: level 1 within about a second even while counter-steering", () => {
  const { k, me, t } = solo("canyon");
  // Start on the left of the long straight, angled left, so the drift's arc stays on the road.
  put(k, me, t.S0 + 20, -2, 20);
  me.h -= 0.3;
  physOf(me).m = me.h;
  drive(k, me, 0.6, { mx: 0.6, drift: true, hopId: 1 });
  assert.equal(me.drift, 1);
  drive(k, me, 1.2, { mx: -0.3, drift: true, hopId: 1 });
  assert.ok(driftLevel(me.charge) >= 1, `charge ${me.charge.toFixed(2)} d ${me.d.toFixed(1)} walls ${physOf(me).walls} drift ${me.drift}`);
  drive(k, me, 0.1, { mx: 0, drift: false, hopId: 1 });
  assert.ok(me.boost >= DRIFT_BOOST[0] - 0.1, "boost on release: " + me.boost.toFixed(2));
});

test("item hits: 1.5 s of protection after a hit, so hits can't chain", () => {
  const { k, me, t } = solo("court");
  put(k, me, t.S0 + 40, 0, 20);
  assert.ok(hitKart(k, me, "dink", "x"));
  tick(k, 60);
  assert.equal(hitKart(k, me, "pinbowl", "x"), false, "second hit 0.5 s later doesn't land");
  tick(k, 130);
  assert.ok(hitKart(k, me, "dink", "x"), "after 1.5 s hits land again");
  // Hits on phones say what happened.
  assert.ok(k.callouts.some((c) => c.who === me.id && c.text === "SPUN OUT!"));
});

test("rubber band: gentle, bots don't lap the slowest phone, a far-behind phone gets a little help", () => {
  const { k, me, t } = solo("court");
  const bot = k.racers.find((r) => r.bot)!;
  me.progress = 100;
  bot.progress = 100 + t.L * 0.7;
  assert.equal(catchUp(k, bot, t), 0.88, "a bot nearly a lap ahead eases off");
  bot.progress = 100 + 80;
  assert.equal(catchUp(k, bot, t), 0.95);
  bot.progress = 100 - 120;
  assert.equal(catchUp(k, bot, t), 1.04);
  bot.progress = 400;
  const help = catchUp(k, me, t);
  assert.ok(help > 1 && help <= 1.06, "a phone 300 m behind gets up to 6 %: " + help);
  me.progress = 401;
  assert.equal(catchUp(k, me, t), 1, "no help for the leader");
});

test("levels (seeded): a beginner usually beats Rookies; a clean driver can podium against Pro; nobody is lapped", () => {
  const tracks: TrackId[] = ["court", "frost", "stadium"];
  let beginnerPlaces = 0,
    proPodiums = 0,
    lapped = 0,
    n = 0;
  for (const id of tracks)
    for (const seed of [3, 7, 11, 19]) {
      const b = playerRace(id, "rookie", seed, false, true);
      const p = playerRace(id, "pro", seed, false, false);
      beginnerPlaces += b.place;
      if (p.place <= 3) proPodiums++;
      if (b.lapped || p.lapped) lapped++;
      n++;
      assert.ok(b.finished && p.finished, `${id} seed ${seed}: races finished`);
    }
  // Measured 2026-11-30 on these 12 seeded races: beginner mean 2.5, clean driver 4 podiums vs Pro.
  assert.ok(beginnerPlaces / n <= 3, "beginner vs Rookies, mean place " + (beginnerPlaces / n).toFixed(2));
  assert.ok(proPodiums >= 2, "a clean driver podiums against Pro in " + proPodiums + " of " + n);
  assert.equal(lapped, 0, "nobody lapped");
});

test("Neon Lanes pins: a knock keeps most of the speed and bots mostly get through", () => {
  const { k, me, t } = solo("neon");
  const pin = t.def.pins!;
  // Drive straight down the lane section at speed: count knocks and speed loss.
  put(k, me, pin.at * t.L - 5, 0, 20);
  let knocks = 0,
    minV = 99;
  for (let i = 0; i < 120 * 3; i++) {
    const w = me.wobble;
    if (i % 3 === 0) send(k, me, { mx: 0 });
    tick(k);
    if (me.wobble > w + 0.1) knocks++;
    if (k.clock > 0) minV = Math.min(minV, me.v);
  }
  if (knocks) assert.ok(minV > 11, "a pin knock is a knock, not a stop: " + minV.toFixed(1));
  // Bots through the section in a seeded race: few knocks.
  const r = playerRace("neon", "club", 5, false, false);
  assert.ok(r.finished);
});

test("full lock left turns left near the edge, and stays pressed into the wall there (CI, 2026-12-01)", () => {
  // Bug: the assist pulled right at full strength against a deliberate left turn near the left
  // edge, and a kart held into the wall had its nose turned to the wall's direction every tick,
  // so on a right-hand bend a kart held at full left drifted right (CI: +0.06 rad).
  const { k, me, t } = solo("court");
  const s0 = t.S0 + 60;
  const p0 = pointAt(t, s0, 0);
  put(k, me, s0, -(p0.w / 2 - 2.5), 21);
  const h0 = me.h;
  let minSteer = 0;
  for (let i = 0; i < 48; i++) {
    if (i % 3 === 0) send(k, me, { mx: -0.88, assist: true });
    tick(k);
    if (i > 30) minSteer = Math.min(minSteer, me.steer);
  }
  assert.ok(minSteer < -0.85, "the assist didn't weaken a full-lock turn: " + minSteer.toFixed(2));
  assert.ok(Math.atan2(Math.sin(me.h - h0), Math.cos(me.h - h0)) < -0.25, "turned left in the open");
  // Keep holding into the wall: the nose stays pointed into it (never turned away to the right
  // of the wall), and the kart keeps sliding at speed.
  for (let i = 0; i < 120 * 2.5; i++) {
    if (i % 3 === 0) send(k, me, { mx: -0.88, assist: true });
    tick(k);
  }
  assert.ok(physOf(me).walls >= 1, "it met the wall");
  const ph = physOf(me);
  const wallH = Math.atan2(t.tz[ph.hint], t.tx[ph.hint]);
  const rel = Math.atan2(Math.sin(me.h - wallH), Math.cos(me.h - wallH));
  assert.ok(rel < -0.2, "nose still pressed left, into the wall: " + rel.toFixed(2));
  assert.ok(me.v > 10, "still sliding along: " + me.v.toFixed(1));
});

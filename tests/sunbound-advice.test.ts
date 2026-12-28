import assert from "node:assert/strict";
import test from "node:test";
import { TUNING as C, forward } from "../src/shared/sunbound.ts";
import { ALL_LESSONS, LESSONS, TAUGHT, TEACH, lessonOf, readLessons, sideOf, wordsOf, type Advice, type Move, type Why } from "../src/shared/sunboundadvice.ts";
import { emptySave, readSave } from "../src/shared/sunboundstory.ts";
import { adviceView, best, slowed } from "../src/server/sunboundadvice.ts";
import { BLAST } from "../src/server/sunboundcrowd.ts";
import { sunAct, stepSun, sunPhone, sunView } from "../src/server/sunbound.ts";
import { newSun, spawn, type Foe, type Sun } from "../src/server/sunboundstate.ts";

process.env.SPORTLE_TEST = "1";
/** Somebody on their feet in the training ring, with nobody else there yet. */
function ring(): Sun {
  const g = newSun(null, 7);
  sunAct(g, { do: "test", mission: "training", stage: "ring" });
  for (let i = 0; i < 40; i++) stepSun(g);
  g.reveal = null;
  g.foes = [];
  g.mission = "ashes";
  return g;
}
const RING = { atk: null as Foe["atk"] };
function foe(g: Sun, how: Partial<NonNullable<Foe["atk"]>> | null, left = 0.6, d = 2.2): Foe {
  const f = forward(g.yaw), e = spawn(g, "infantry", g.x + f[0] * d, g.z + f[2] * d);
  e.seen = true;
  e.h = Math.atan2(g.x - e.x, -(g.z - e.z));
  e.prey = g.seat;
  if (how) {
    e.atk = { ...(RING.atk ?? {}), name: "chop", wind: 1, strike: 0.2, rest: 0.6, reach: 3, damage: 12, line: 1.57, ...how } as NonNullable<Foe["atk"]>;
    e.s = "wind";
    e.span = 1;
    e.a = 1 - left + 0.1;
  }
  return e;
}
test("what is glowing on the ground is left by the nearest way out, and there is one", () => {
  const g = ring();
  assert.equal(best(g), null, "nothing going on: nothing said");
  g.blasts.push({ id: 1, x: g.x + 1.2, z: g.z, y: g.y, r: 2.5, t: 0.1, done: false });
  const a = best(g)!;
  assert.equal(a.k, "run");
  assert.ok(a.x! < 0.1, "not across its middle: " + a.x);
  assert.ok(Math.abs(Math.hypot(a.x!, a.z!) - 1) < 1e-6);
  // Too late to walk: through it instead.
  g.blasts[0].t = BLAST.wait - 0.2;
  assert.equal(best(g)!.k, "dodge");
  g.x -= 6;
  assert.equal(best(g), null, "already out of it");
});
test("two of them side by side: it never sends anybody from one into the other", () => {
  const g = ring();
  for (const dx of [-2.6, 0, 2.6]) g.blasts.push({ id: 9 + dx, x: g.x + dx, z: g.z, y: g.y, r: 2.5, t: 0, done: false });
  const a = best(g)!;
  assert.ok(Math.abs(a.z!) > 0.75, "along the only way there is");
});
test("a blow: guard what can be guarded, dodge what can't, and never guard with no breath left", () => {
  const g = ring();
  foe(g, {});
  assert.equal(best(g)!.k, "guard");
  g.foes[0].atk!.heavy = true;
  assert.equal(best(g)!.why, "heavy");
  g.sta = 25;
  assert.equal(best(g)!.k, "dodge", "a heavy one would break the guard");
  g.sta = 100;
  g.foes[0].atk!.raw = true;
  const a = best(g)!;
  assert.deepEqual([a.k, a.why], ["dodge", "red"]);
  assert.ok(a.x !== undefined, "and which way");
  // Two at once can't both be guarded.
  g.foes[0].atk!.raw = g.foes[0].atk!.heavy = false;
  foe(g, {}, 0.7, 2.6);
  assert.equal(best(g)!.k, "dodge");
});
test("openings, wounds and breath", () => {
  const g = ring(), e = foe(g, null);
  e.s = "broken";
  assert.deepEqual(best(g), { k: "cut", why: "open" });
  g.foes = [];
  g.hp = 40;
  g.save.done.ashes = { t: 1, d: 0 };
  g.mission = "horizon";
  assert.equal(best(g)?.k, "drink");
  foe(g, null, 0, 4);
  g.hp = 20;
  const a = best(g)!;
  assert.equal(a.k, "back", "not with one of them that near");
  assert.equal(sideOf(g.yaw, a.x!, a.z!), 2);
});
test("the first time the world slows until it is done, and never again for the same thing", () => {
  const g = ring();
  g.hints = 2;
  const danger = () => { g.blasts = [{ id: 1, x: g.x + 1, z: g.z, y: g.y, r: 2.5, t: 0.35, done: false }]; };
  danger();
  let least = 1, ticks = 0;
  const from = g.time;
  while (g.blasts.length && !g.blasts[0].done && ticks < 3000) { stepSun(g); least = Math.min(least, slowed(g)); ticks++; }
  assert.ok(least < TEACH.alone + 0.02, "slowed to " + least);
  assert.ok(ticks * C.dt > (g.time - from) * 1.8, "there was time to read it: " + (ticks * C.dt).toFixed(2) + " s for " + (g.time - from).toFixed(2));
  assert.ok(ticks * C.dt < 6, "and it didn't take for ever");
  for (let i = 0; i < 900; i++) stepSun(g);
  assert.equal(slowed(g), 1);
  // Missed once, so it is explained once more; then it is known.
  g.hp = 100;
  danger();
  for (let i = 0; i < 700; i++) stepSun(g);
  assert.equal((g.save.tips ?? 0) & LESSONS.mark, LESSONS.mark);
  g.hp = 100;
  danger();
  for (let i = 0, was = g.time; i < 100; i++, was = g.time) { stepSun(g); assert.ok(g.time - was > C.dt * 0.99 || g.stop > 0, "no more waiting"); if (i === 30) assert.ok(adviceView(g), "but it is still said"); }
});
test("doing it ends the lesson at once", () => {
  const g = ring();
  g.hints = 2;
  g.blasts = [{ id: 1, x: g.x + 1, z: g.z, y: g.y, r: 2.5, t: 0.35, done: false }];
  for (let i = 0; i < 40; i++) stepSun(g);
  assert.ok(sunView(g).advice?.first && slowed(g) < 0.4);
  g.x -= 5;
  for (let i = 0; i < 24; i++) stepSun(g);
  assert.equal(slowed(g), 1);
  assert.equal(readSave(JSON.stringify(g.save)).tips, LESSONS.mark, "and the save knows");
});
test("switched off it says nothing, and the pictures say how fast the world is going", () => {
  const g = ring();
  g.blasts = [{ id: 1, x: g.x + 1, z: g.z, y: g.y, r: 2.5, t: 0.2, done: false }];
  sunAct(g, { do: "options", hints: 0 });
  for (let i = 0; i < 20; i++) stepSun(g);
  assert.equal(sunView(g).advice, undefined);
  sunAct(g, { do: "options", hints: 7 });
  assert.equal(g.hints, 0);
  sunAct(g, { do: "options", hints: 2 });
  for (let i = 0; i < 40; i++) stepSun(g);
  const v = sunView(g);
  assert.ok(v.advice && v.pace! < 0.5);
  const p = sunPhone(g);
  assert.ok(p.tip === "run" || p.tip === "dodge");
  assert.ok(JSON.stringify(p).length < 640, String(JSON.stringify(p).length));
});
test("every move has short words, every lesson has both hands' words, and saves from before still open", () => {
  for (const k of ["dodge", "run", "guard", "cut", "drink", "back", "refill"] as Move[])
    for (const why of ["mark", "red", "blow", "heavy", "ring", "shot", "open", "near", "low", "worn", "empty"] as Why[])
      for (const [x, z] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { const w = wordsOf({ k, why, x, z }, 0); assert.ok(w && w.split(" ").length <= 4, w); }
  assert.equal(wordsOf({ k: "dodge", why: "red", x: 1, z: 0 }, 0), "Dodge right");
  assert.equal(wordsOf({ k: "run", why: "mark", x: 0, z: 1 }, 0), "Run back");
  for (const l of Object.keys(LESSONS) as (keyof typeof LESSONS)[]) assert.ok(TAUGHT[l].keys.length < 110 && TAUGHT[l].phone.length < 110 && !TAUGHT[l].phone.includes("{"));
  assert.equal(Object.values(LESSONS).reduce((a, b) => a | b, 0), ALL_LESSONS);
  assert.equal(lessonOf({ k: "cut", why: "near" } as Advice), null);
  assert.deepEqual([readLessons(3), readLessons("3"), readLessons(1e9 + 0.5), readLessons(undefined)], [3, 0, 0, 0]);
  assert.equal(readSave(JSON.stringify(emptySave())).tips, undefined);
});

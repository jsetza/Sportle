/** Stormspire over the landing: what it burns, what it may do to a player, what is written down, and who wins the beach. */
import test from "node:test";
process.env.SPORTLE_TEST = "1";
import assert from "node:assert/strict";
import { emptySave, readSave, type Save } from "../src/shared/sunboundstory.ts";
import { SHORE } from "../src/shared/sunboundshore.ts";
import { SPIRE, WALK, risen, strideAt, wokenFor } from "../src/shared/sunboundspire.ts";
import { RAY, TEETH, besideRay, lands, toothGone, type Strike } from "../src/shared/sunboundwrath.ts";
import { RAZED, ledgerOf, shipAt, sevenAt, tally } from "../src/shared/sunboundfleet.ts";
import { countOf } from "../src/shared/sunboundarmy.ts";
import { embedded, goneFrom } from "../src/shared/sunboundworld.ts";
import { crack } from "../src/server/sunboundwrath.ts";
import { joinParty, newSun, stepSun, sunAct, sunView, type Sun } from "../src/server/sunbound.ts";

const T0 = 1_700_000_000_000;
const shore = (stage: string, seed = 5, friends = 0) => {
  const g = newSun({ ...emptySave(), c: "reenacted", all: true } as Save, seed);
  sunAct(g, { do: "test", campaign: "reenacted", mission: "r_shore", stage });
  g.open = true;
  for (let i = 0; i < friends; i++) joinParty(g, "f" + i, "Friend" + i, null, T0);
  return g;
};
const run = (g: Sun, s: number, each?: () => void) => { let now = T0 + g.time * 1000; for (let i = 0; i < s * 120; i++) { now += 1000 / 120; for (const q of g.party) q.viewed = now; stepSun(g, now); each?.(); } };

test("it comes up once, all of it, and it is 5.2 times the size it was", () => {
  assert.ok(Math.abs(SPIRE.high / 5.2 - 172) < 1);
  assert.equal(risen(0), 0);
  assert.equal(risen(30), 1);
  let was = 0;
  for (let t = 0; t < 10; t += 0.05) { assert.ok(risen(t) >= was - 1e-9); was = risen(t); }
  assert.equal(wokenFor({}, "land", 50), null, "nobody has seen it before the landing");
  assert.ok(wokenFor({ wake: -1 }, "wall", 50)! > 100, "anybody who begins later finds it standing");
});
test("it walks: a foot that is down doesn't slide, and at the end it stands over the basin", () => {
  const at = (t: number, i: number) => { const s = strideAt(t); return [s.x + s.feet[i][0], s.feet[i][1], s.z + s.feet[i][2]]; };
  for (let i = 0; i < 4; i++) for (let t = 0; t < WALK.over; t += 0.05) {
    const a = at(t, i), b = at(t + 0.05, i);
    if (a[1] < 0.01 && b[1] < 0.01) assert.ok(Math.hypot(a[0] - b[0], a[2] - b[2]) < 0.4, `foot ${i} slides at ${t.toFixed(2)}`);
  }
  const end = strideAt(WALK.over + 2);
  assert.ok(Math.abs(end.x - SPIRE.x) < 0.01 && Math.abs(end.z - SPIRE.z) < 0.01);
});
test("a hundred ships, however many of them it has taken, and the save remembers which", () => {
  for (let n = 0; n <= RAZED.length; n++) {
    const l = { ...ledgerOf({ razed: n }, 999, 50), razed: n };
    assert.equal(Object.values(tally(l)).reduce((a: number, b) => a + (b as number), 0), 100);
    for (let k = 1; k <= 100; k++) if (k !== 7) shipAt(k, 999, 50, l, sevenAt(999));
  }
  const g = shore("beach");
  run(g, 45);
  const z = g.op!.z ?? 0;
  assert.ok(z > 0, "somebody has been lost by now");
  assert.equal(readSave(JSON.parse(JSON.stringify(g.save))).at?.o?.z, z);
});
test("nothing of it is aimed at somebody who plays without the ground saying so first", () => {
  for (const seed of [2, 9, 31]) {
    const g = shore("wall", seed), seen = new Map<number, Strike>();
    run(g, 40, () => {
      g.hp = Math.max(g.hp, 60);
      for (const s of g.wrath?.a ?? []) {
        if (seen.has(s.id)) continue;
        seen.set(s.id, s);
        const x = g.x - SHORE.x, z = g.z - SHORE.z;
        assert.ok(s.warn >= RAY.warn);
        if (s.k === "ray") assert.ok(besideRay(s.p, x, z).off > 8, "a ray through a player");
        if (s.k === "rain" || s.k === "salvo") for (let i = 0; i < s.p.length / 2; i++) assert.ok(Math.hypot(s.p[i * 2] - x, s.p[i * 2 + 1] - z) > 8 && lands(s, i) >= 1.9);
      }
    });
    assert.ok(seen.size >= 4, "it doesn't stand about: " + seen.size);
    assert.ok(JSON.stringify(sunView(g).wrath ?? []).length < 1500);
  }
});
test("the companies are winning: more of the Crown fall than of ours, and plenty of both do", () => {
  for (const stage of ["beach", "wall"]) for (const seed of [4, 17]) {
    const g = shore(stage, seed), of = (side: 0 | 1) => { const c = countOf(g.army!.fate, side) as Record<string, number>; return 1000 - (Object.entries(c).find(([k]) => /fit|up|stand/i.test(k))?.[1] ?? Math.max(...Object.values(c))); }, a = [of(0), of(1)];
    run(g, 60, () => { g.hp = 100; });
    const ours = of(0) - a[0], theirs = of(1) - a[1];
    assert.ok(ours > 15 && theirs > ours, `${stage}/${seed}: ${ours} of ours, ${theirs} of theirs`);
  }
});
test("a low wall that is hit breaks, stays broken, and nobody is left inside what remains", () => {
  const g = shore("beach"), [x, z] = TEETH[4];
  assert.ok(embedded(SHORE.x + x, SHORE.z + z, g.y, 0.3, goneFrom(g)), "it is solid while it stands");
  g.x = SHORE.x + x; g.z = SHORE.z + z + 1.2;
  crack(g, x, z, 3);
  assert.ok(toothGone(g.props, 4));
  assert.ok(!embedded(g.x, g.z, g.y, 0.3, goneFrom(g)));
});

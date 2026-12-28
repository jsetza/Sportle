/** The battle over Stormspire: who is lost and when, that everybody counts the same, and that none of it reaches the ground people stand on. */
import test from "node:test";
process.env.SPORTLE_TEST = "1";
import assert from "node:assert/strict";
import { qrot, sub, type V3 } from "../src/shared/sunbound.ts";
import { ANSWER, KEEPS, LANCE, LINE, RIM, STREETS, cutAt, fellAt, halfAt, keepAge, lanceAge, lanceNow, stationOf, strikesAt } from "../src/shared/sunboundbarrage.ts";
import { EXTRA, FELLED, LENGTH, ledgerOf, roleOf, sevenAt, shipAt, tally } from "../src/shared/sunboundfleet.ts";
import { newOperation, readOperation, shipsLeft } from "../src/shared/sunboundoperation.ts";
import { SPIRE, SPIRE_STAGES } from "../src/shared/sunboundspire.ts";
import { TOWN, landAt } from "../src/shared/sunboundshore.ts";
import { emptySave, readSave, type Save } from "../src/shared/sunboundstory.ts";
import { newSun, stepSun, sunAct, sunView, type Sun } from "../src/server/sunbound.ts";

const T0 = 1_700_000_000_000;
const at = (stage: string, save?: Save) => {
  const g = newSun(save ?? { ...emptySave(), c: "reenacted", all: true } as Save, 3);
  sunAct(g, save ? { do: "continue" } : { do: "test", campaign: "reenacted", mission: "r_shore", stage });
  return g;
};
/** Stands there being kept alive; the tower leaves the ground alone. */
function watch(g: Sun, seconds: number, from: number, each?: () => void) {
  for (let i = 0; i < seconds * 120; i++) { g.hp = 100; if (g.spire) g.spire.due = g.spire.hook = 1e9, (g.spire.m = []); g.props.rest = 0; g.viewed = from + i * (1000 / 120); stepSun(g, from + i * (1000 / 120)); each?.(); }
  return from + seconds * 1000;
}
const whole = (p: Record<string, number>) => Object.values(tally(ledgerOf(p, 999), 999)).reduce((a, b) => a + b, 0);

test("the line is siege ships of the hundred, and nobody is lost twice", () => {
  assert.deepEqual(LINE.slice(0, 4).map((s) => s.n), [...FELLED]);
  assert.equal(new Set(LINE.map((s) => s.n)).size, LINE.length);
  for (const s of LINE) assert.equal(roleOf(s.n), "siege", "ship " + s.n);
  for (const n of [...EXTRA, 7, 40]) assert.ok(!LINE.some((s) => s.n === n), n + " is somewhere else");
  assert.equal(whole({ felled: 4, twelve: 1, passes: 2 }), 100);
  const before = tally(ledgerOf({ twelve: 1 }, 999), 999).lost;
  for (let f = 0; f <= 4; f++) assert.equal(tally(ledgerOf({ twelve: 1, felled: f }, 999), 999).lost, before + f);
});
test("a save from before there was a battle has lost nobody to it, and one from after keeps the number", () => {
  const o = { ...newOperation(5), t: 1 as const, p: "yb" as const }, now = shipsLeft(o);
  assert.equal(readOperation(JSON.parse(JSON.stringify(o)))!.f, undefined);
  for (const [f, want] of [[2, 2], [4, 4], [9, undefined], [-1, undefined], ["3", undefined], [1.5, undefined]] as const) {
    const back = readOperation({ ...o, f } as never)!;
    assert.ok(back.f === want || (want === undefined && (back.f ?? 0) <= 4), "f " + f + " → " + back.f);
  }
  assert.equal(shipsLeft(readOperation({ ...o, f: 4 })!), now - 4);
});
test("nothing that falls or stands there comes anywhere near where people can walk", () => {
  const out = (p: V3) => p[0] < -800 || p[0] > 560 || p[2] < -152 || p[2] > 178;
  for (let i = 0; i < 4; i++) for (const half of [0, 1] as const) {
    let last = Infinity;
    for (let t = LANCE.crack; t < 60; t += 0.25) {
      const h = halfAt(i, half, t, 100);
      assert.ok(h.at[1] <= last + 1e-6, "it only goes down"); last = h.at[1];
      for (const x of [-46, 46]) for (const y of [-19, 48]) for (const z of half ? [0, 76] : [-76, 0]) {
        const c = h.p.map((v, k) => v + qrot(h.q, [x, y, z])[k]) as V3;
        assert.ok(out(c) || c[1] > 60, `ship ${i} half ${half} at ${t}: ${c.map(Math.round)}`);
      }
    }
    assert.ok(strikesAt(i, half) > 9 && strikesAt(i, half) < 16, "it takes a while: " + strikesAt(i, half));
    assert.ok(halfAt(i, half, 60, 0).down > 0);
  }
  for (const k of KEEPS) { assert.ok(out([k.x - 30, 0, k.z + 30]) && out([k.x + 30, 0, k.z + 30])); assert.ok(landAt(k.x, k.z) > 5, "on land"); assert.ok(TOWN.every((b) => Math.abs(b.x - k.x) > b.w / 2 + 19 * k.h / 100 || Math.abs(b.z - k.z) > b.d / 2 + 19 * k.h / 100), "in a house"); }
  for (let i = 0; i < KEEPS.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(KEEPS[i].x - KEEPS[j].x, KEEPS[i].z - KEEPS[j].z) > 40, `${i} in ${j}`);
  assert.equal(STREETS.length, 8);
});
test("no ship of the invasion flies through a gun keep, and the line hangs clear of them, of the tower and of each other", () => {
  const near = (p: readonly number[], r: number) => KEEPS.some((k) => { const s = k.h / 100, y = landAt(k.x, k.z); return p[1] - r < y + 124 * s && Math.hypot(p[0] - k.x, p[2] - k.z) < 18 * s + r; });
  for (let t = 95; t < 200; t += 0.5) {
    const me = sevenAt(t), l = ledgerOf({ twelve: 1 }, t, t);
    assert.ok(!near(me.p, 12), "Seven at " + t);
    for (let n = 1; n <= 100; n++) { const s = n === 7 ? null : shipAt(n, t, t, l, me); if (s && s.seen >= 0.3) assert.ok(!near(s.p, 12), n + " at " + t); }
  }
  // Along each hull, a point every ten metres, against everything else.
  const spine = (i: number, t: number) => { const s = stationOf(i, t); return Array.from({ length: 16 }, (_, k) => s.p.map((v, a) => v + qrot(s.q, [0, 15, -75 + k * 10])[a]) as V3); };
  for (let t = 0; t < 120; t += 3) {
    const all = LINE.map((_, i) => spine(i, t));
    all.forEach((a, i) => {
      for (const p of a) {
        assert.ok(!near(p, 42), `the line's ${i} and a keep`);
        assert.ok(Math.hypot(p[0] - SPIRE.x, p[2] - SPIRE.z) > 60, `the line's ${i} and the tower`);
        for (let j = 0; j < i; j++) for (const q of all[j]) assert.ok(Math.hypot(...sub(p, q)) > 72, `${i} and ${j} at ${t}: ${Math.hypot(...sub(p, q))}`);
      }
    });
  }
});
test("the beam crosses her, she breaks, the others answer, and it is over before the next can begin", () => {
  assert.equal(cutAt(LANCE.charge - 0.01), null);
  assert.ok(cutAt(LANCE.charge + 0.01)! < -55 && cutAt(LANCE.charge + LANCE.sweep - 0.01)! > 55);
  assert.ok(LANCE.charge > 1.5, "there is time to look up");
  for (let i = 0; i < 4; i++) assert.ok(KEEPS.some((k) => k.for === i), "nobody answers for " + i);
  for (const [j, k] of KEEPS.entries()) {
    const p = { felled: k.for + 1, ["lance" + k.for]: 50 };
    assert.equal(keepAge(p, j, 50 + fellAt(j) - 0.1), null);
    assert.ok(keepAge(p, j, 50 + fellAt(j) + 0.1)! > 0);
    assert.ok(fellAt(j) < ANSWER.over);
  }
  assert.equal(lanceAge({}, 0, 9), null);
  assert.equal(lanceAge({ felled: 2 }, 1, 9), 999);
  assert.equal(lanceNow({ felled: 4, lance0: -1, lance1: -1, lance2: -1, lance3: -1 }, 9), null);
  for (const r of RIM) assert.ok(r.for >= 0 && r.for < 4);
});
test("one at a time, all the way through; it is written down as it happens, and a closed page neither loses nor repeats one", () => {
  const g = at("spirewake"); let now = watch(g, 2, T0);
  assert.equal(g.props.felled ?? 0, 0);
  const seen: number[] = [];
  for (const [i, stage] of [[0, "spirewake"], [1, "spirebase"], [2, "spirepush"], [3, "spirerun"]] as const) {
    if (i) { sunAct(g, { do: "test", campaign: "reenacted", mission: "r_shore", stage }); g.op!.f = g.props.felled = i; for (let j = 0; j < i; j++) g.props["lance" + j] = -1; if (stage === "spirepush") g.props.sled = 12; }
    now = watch(g, 14, now, () => { const n = lanceNow(g.props, g.time); if (n && seen.at(-1) !== n.i) seen.push(n.i); });
    assert.equal(g.props.felled, i + 1, stage);
    assert.equal(g.op!.f, i + 1);
    assert.equal(whole(g.props), 100);
    const back = at(stage, readSave(JSON.parse(JSON.stringify(g.save)))!);
    stepSun(back, now);
    assert.equal(back.props.felled, i + 1, "after closing the page in " + stage);
    assert.equal(lanceNow(back.props, back.time), null);
  }
  assert.deepEqual(seen, [0, 1, 2, 3]);
  // Hurrying through it doesn't save a ship: whoever goes straight to the end finds the same number gone.
  const h = at("spirefall");
  watch(h, 1, T0);
  assert.equal(h.props.felled, 4);
  assert.equal(h.op!.f, 4);
});
test("beginning again at the rail gives them all back, and the display is told only numbers", () => {
  const g = at("spirebase");
  watch(g, 12, T0);
  assert.ok((g.op!.f ?? 0) > 0);
  const v = sunView(g);
  assert.equal(typeof v.props.lance0, "number");
  assert.ok(v.props.felled >= 1);
  sunAct(g, { do: "test", campaign: "reenacted", mission: "r_shore", stage: "return" });
  assert.equal(g.op!.f, undefined);
  assert.equal(g.props.felled ?? 0, 0);
  assert.equal(g.props.lance0, undefined);
  assert.equal(SPIRE_STAGES[0], "spirewake");
});

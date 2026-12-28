import assert from "node:assert/strict";
import test from "node:test";
import { ARMY, AWAY, BACK, CAPTURED, DEPLOYED, FATES, FIGHT, FIT, FRONT, FRONTS, KNOWN, LOST, YIELD, countOf, idOf, nameOf, readBlock, readRoll, sentTo, standing, whoIs, writeBlock, writeRoll } from "../src/shared/sunboundarmy.ts";
import { BERTHS, CAPSULES, DOWN, EXTRA, FLEET, FORTY, HULLS, NAMED, hullState, landTime, ledgerOf, roleOf, sevenAt, shipAt, slotAt, statesOf, surviving, tally } from "../src/shared/sunboundfleet.ts";
import { CROWN, HOMES, PORT, SEVEN, SHORE, landAt } from "../src/shared/sunboundshore.ts";
import { ground, pathTo, standOf } from "../src/shared/sunboundworld.ts";
import { GIVEN, RESERVE, around, muster, order, restore, runOn, settle, stepArmy, totals, whereIs, written, type Army } from "../src/server/sunboundbattle.ts";

const all = (a: Army, side: 0 | 1) => Object.values(countOf(a.fate, side)).reduce((n, v) => n + v, 0);
const whole = (a: Army) => {
  assert.equal(all(a, 0), 1000);
  assert.equal(all(a, 1), 1000);
  for (const c of a.cos) assert.equal(c.n, Array.from({ length: 25 }, (_, i) => a.fate[idOf(c.side, c.no, 0, 0) + i]).filter((f) => f === FIT).length);
};

test("a hundred hulls, each with one number, one place and one state", () => {
  assert.equal(HULLS.length, FLEET);
  assert.equal(new Set(HULLS.map((h) => h.n)).size, 100);
  const by = (r: string) => HULLS.filter((h) => h.role === r).length;
  assert.deepEqual([by("transport"), by("interceptor"), by("siege"), by("command"), by("courier")], [40, 30, 20, 9, 1]);
  for (let f = 0; f < 10; f++) assert.equal(HULLS.filter((h) => h.flight === f).length, 10);
  assert.equal(HULLS[NAMED.seven - 1].flight, 0);
  assert.equal(roleOf(100), "courier");
  for (const twelve of [0, 1, 2]) for (const passes of [0, 1, 2, 9]) for (const fly of [0, 8, 25, 55, FORTY.hit - 0.1, FORTY.hit, 110, 145, DOWN, 999]) {
    const l = ledgerOf({ twelve, passes }, fly), t = tally(l, fly);
    assert.equal(Object.values(t).reduce((a, b) => a + b, 0), 100);
    assert.equal(hullState(40, l, fly), fly >= FORTY.hit ? "lost" : "flying");
    assert.equal(hullState(12, l, fly), twelve === 2 ? "grounded" : "flying");
  }
  // Forty always, the two that stayed to answer the guns only when they had to; Twelve can be mended.
  assert.equal(surviving(ledgerOf({ twelve: 2 })), 99);
  assert.equal(surviving(ledgerOf({ twelve: 1, passes: 1 })), 98);
  assert.equal(surviving(ledgerOf({ twelve: 1, passes: 7 })), 100 - 1 - EXTRA.length);
  assert.equal(statesOf(ledgerOf({}, 999), 999).filter((s) => s === "landed").length, 38);
});

test("the formation is staggered, nobody is inside anybody, and a ship that is gone stays gone", () => {
  const me = sevenAt(0), l = ledgerOf({}, 0);
  const at = HULLS.map((h) => shipAt(h.n, 0, 0, l, me)!);
  assert.ok(at.every(Boolean));
  for (const a of at) for (const b of at) if (a.n < b.n && a.n !== 74 && b.n !== 74) assert.ok(Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]) > 14, `${a.n} and ${b.n}`);
  const deep = HULLS.map((h) => slotAt(h.n)[2]);
  assert.ok(Math.max(...deep) - Math.min(...deep) > 2000);
  for (let fly = FORTY.hit + 0.2; fly < 400; fly += 3) assert.equal(shipAt(40, fly, fly, ledgerOf({}, fly), sevenAt(fly)), null);
  assert.equal(shipAt(78, 120, 0, ledgerOf({ passes: 1 }, 120), sevenAt(120)), null);
  assert.ok(shipAt(84, 120, 0, ledgerOf({ passes: 1 }, 120), sevenAt(120)));
});

test("Seven's flight has no jumps, and ends exactly where her cabin stands", () => {
  let was = sevenAt(0);
  for (let t = 0.05; t < DOWN + 2; t += 0.05) {
    const s = sevenAt(t), d = Math.hypot(s.p[0] - was.p[0], s.p[1] - was.p[1], s.p[2] - was.p[2]);
    assert.ok(d < 60, `${t.toFixed(2)}: ${d}`);
    assert.ok(Math.hypot(...[0, 1, 2, 3].map((i) => s.q[i] - was.q[i])) < 0.05, `turn at ${t.toFixed(2)}`);
    if (t > 60) assert.ok(s.p[1] >= -0.01);
    was = s;
  }
  assert.deepEqual(sevenAt(DOWN), { p: [0, 0, SEVEN.z], q: [0, 0, 0, 1] });
  // In front of the guns she comes round again to where she was.
  const a = sevenAt(145, "guns", 0), b = sevenAt(145, "guns", 26);
  assert.ok(Math.hypot(a.p[0] - b.p[0], a.p[2] - b.p[2]) < 1);
});

test("a thousand on each side: 40 companies of five teams of five, on the five fronts as deployed", () => {
  const ids = new Set<number>(), names = new Set<string>();
  for (const side of [0, 1]) for (let c = 1; c <= 40; c++) for (let t = 0; t < 5; t++) for (let s = 0; s < 5; s++) {
    const id = idOf(side, c, t, s);
    ids.add(id);
    names.add(nameOf(id));
    assert.deepEqual(whoIs(id), { side, company: c, team: t, seat: s });
  }
  assert.equal(ids.size, ARMY.all);
  assert.equal(names.size, ARMY.all);
  assert.equal([...ids].filter((i) => i < 1000).length, 1000);
  assert.deepEqual(DEPLOYED.slice(0, 5), [[200, 150], [175, 200], [300, 300], [175, 150], [150, 200]]);
  for (const side of [0, 1]) {
    const sent = FRONTS.flatMap((f) => (side ? f.crown : f.free));
    assert.deepEqual([...sent].sort((a, b) => a - b), Array.from({ length: 40 }, (_, i) => i + 1));
  }
  // Seven and Three are at customs, Forty's people come down by the eastern ridge, Twelve's are for the yard.
  assert.deepEqual([sentTo(0, 7), sentTo(0, 3), sentTo(0, 40), sentTo(0, 12)], [FRONT.customs, FRONT.customs, FRONT.cliff, FRONT.yard]);
  assert.equal(CAPSULES.length, 5);
  for (let n = 1; n <= 40; n++) assert.ok(BERTHS[n], "berth " + n);
  for (let n = 1; n <= 40; n++) if (n !== 40) assert.ok(landTime(n) <= DOWN);
});

test("the roll and the companies survive being written small", () => {
  const f = new Uint8Array(ARMY.all).map((_, i) => (i * 7919) % FATES.length), got = new Uint8Array(ARMY.all);
  const s = writeRoll(f);
  assert.equal(s.length, 800);
  assert.ok(readRoll(s, got));
  assert.deepEqual(got, f);
  for (const bad of [undefined, 5, "", s.slice(1), s + "0", "!" + s.slice(1), "__" + s.slice(2)]) {
    const was = got.slice();
    assert.equal(readRoll(bad, got), false);
    assert.deepEqual(got, was);
  }
  const b = { x: -512.34, z: -1571.2, h: 3.3, front: 5, st: 7 }, r = readBlock(writeBlock(b), 0);
  assert.ok(Math.abs(r.x - b.x) < 0.02 && Math.abs(r.z - b.z) < 0.02 && Math.abs(r.h - b.h) < 0.06);
  assert.deepEqual([r.front, r.st], [5, 7]);
});

test("a quarter of an hour of battle, with nobody watching: everybody is still accounted for", () => {
  const a = muster(77), before = a.cos.map((c) => [c.x, c.z]);
  whole(a);
  order(a, "beach");
  for (let m = 0; m < 15; m++) {
    runOn(a, 60);
    whole(a);
  }
  const [f, c] = totals(a);
  // It costs both sides a great many people, the Crown more of them, and neither is wiped out.
  assert.ok(f.fit > 450 && f.fit < 850, "free " + JSON.stringify(f));
  assert.ok(c.fit > 220 && c.fit < f.fit, "crown " + JSON.stringify(c));
  assert.ok(f.lost > 20 && f.wounded > 40 && c.lost > 20);
  assert.ok(a.cos.filter((k, i) => Math.hypot(k.x - before[i][0], k.z - before[i][1]) > 8).length > 40);
  for (const id of [KNOWN.tavi, KNOWN.bird, KNOWN.valech]) assert.equal(a.fate[id], FIT);
});

test("left to themselves some companies are pushed back, come again, and others hold", () => {
  const a = muster(5), seen = new Set<number>(), fell = new Map<number, number>();
  order(a, "beach");
  for (let i = 0; i < 120 * 240; i++) {
    stepArmy(a, 1 / 120);
    if (i % 60 === 0) a.cos.forEach((c, k) => { seen.add(c.st); if (c.st === BACK) fell.set(k, (fell.get(k) ?? 0) + 1); });
  }
  for (const st of [FIGHT, BACK]) assert.ok(seen.has(st));
  assert.ok(fell.size > 5 && fell.size < 75, String(fell.size));
  for (const front of [0, 1, 2, 3, 4]) assert.ok(a.cos.some((c) => c.front === front && c.st === FIGHT), "front " + front);
});

test("the same seed and the same orders give the same day; another seed another one", () => {
  const go = (seed: number) => { const a = muster(seed); order(a, "beach"); runOn(a, 90); order(a, "wall"); runOn(a, 30); return written(a) + [0, 1, 2, 3].map((i) => a.view["b" + i]).join(""); };
  assert.equal(go(9), go(9));
  assert.notEqual(go(9), go(10));
});

test("a checkpoint brings back exactly who was left, whichever one it is", () => {
  for (const key of Object.keys(GIVEN)) {
    const a = restore(31, key);
    whole(a);
    const s = written(a), b = restore(31, key, s);
    assert.equal(written(b), s, key);
    assert.deepEqual(totals(a), totals(b));
    whole(b);
    // Played by itself, with nothing written: the same again.
    assert.equal(written(restore(31, key)), s, key);
  }
});

test("orders move people and never make or lose any; nobody is in two places", () => {
  const a = muster(3);
  for (const o of ["beach", "wall", "customs", "yard", "battery", "rail", "city", "gate", "plaza", "surrender"] as const) {
    order(a, o);
    whole(a);
    runOn(a, 8);
    whole(a);
    if (o === "rail") for (const no of RESERVE) assert.equal(a.cos[39 + no].st, AWAY);
    if (o === "gate") {
      const up = a.cos.filter((c) => c.front === FRONT.city);
      assert.deepEqual(up.map((c) => c.no).sort((x, y) => x - y), [3, 7, 33, 34, 35, 36]);
    }
  }
  const [, crown] = totals(a);
  assert.equal(crown.fit, 0);
  assert.ok(crown.captured > 200);
  assert.ok(a.cos.every((c) => !c.side || c.st === YIELD || c.n === 0));
});

test("somebody a player is fighting is left alone by the battle until they are given back", () => {
  const a = muster(12);
  order(a, "beach");
  const mine = Array.from({ length: 24 }, (_, i) => idOf(i % 2, 3, Math.floor(i / 5) % 5, i % 5));
  mine.forEach((id, i) => a.held.set(id, i + 1));
  runOn(a, 600);
  for (const id of mine) assert.equal(a.fate[id], FIT);
  settle(a, mine[0], LOST);
  settle(a, mine[0], CAPTURED);
  assert.equal(a.fate[mine[0]], LOST);
  assert.ok(!a.held.has(mine[0]));
  whole(a);
});

test("the ground: ankle deep at Seven, up to the wall, and the battery eighteen metres over the yard", () => {
  assert.ok(landAt(SEVEN.foot.x, SEVEN.foot.z) < 0 && landAt(SEVEN.foot.x, SEVEN.foot.z) > -0.45);
  assert.ok(landAt(0, 66) > 1);
  assert.ok(Math.abs(landAt(PORT.battery.x, PORT.battery.z) - landAt(PORT.yard.x, PORT.yard.z) - 18.1) < 0.4);
  const s = standOf("r_shore")!;
  assert.equal(s.gy, 0);
  assert.equal(ground(SHORE.x + 3, SHORE.z + 40, 100), landAt(3, 40));
  assert.equal(standOf("r_crown")!.gy, CROWN.up);
  assert.ok(HOMES.length > 4);
});

test("every place in the port can be walked to from Seven's hatch", () => {
  const at = (x: number, z: number) => [SHORE.x + x, SHORE.z + z] as const;
  const walk = (from: readonly [number, number], to: readonly [number, number], gone: (id: string) => boolean) => {
    let [x, z] = at(...from), y = ground(x, z, 1e4);
    const [tx, tz] = at(...to);
    for (let i = 0; i < 4000; i++) {
      if (Math.hypot(tx - x, tz - z) < 1.6) return i;
      const [nx, nz] = pathTo("r_shore", x, y, z, tx, tz, gone), d = Math.hypot(nx - x, nz - z) || 1, k = Math.min(0.4, d);
      x += ((nx - x) / d) * k;
      z += ((nz - z) / d) * k;
      y = ground(x, z, y + 0.4);
    }
    return -1;
  };
  const gone = (id: string) => id === "hatch" || id === "shutter";
  const hatch = [SEVEN.foot.x, SEVEN.foot.z] as const;
  for (const [name, to] of Object.entries({ arch: [0, 100], left: [PORT.left.x, PORT.left.z], right: [PORT.right.x, 82], customs: [0, 60], inside: [0, 48], yard: [-68, 6], shutter: [-68, -24], stairs: [38, 16], slab: [47, -23], battery: [62, -14], rail: [0, -72] } as Record<string, [number, number]>)) assert.ok(walk(hatch, to, gone) > 0, "to the " + name);
});

test("people of the roll can be found near a spot, and stand on the ground there", () => {
  const a = muster(8);
  order(a, "beach");
  runOn(a, 5);
  const near = around(a, 1, 0, 90, 40);
  assert.ok(near.length > 20);
  for (const id of near.slice(0, 40)) {
    const w = whereIs(a, id), l = landAt(w.x - SHORE.x, w.z - SHORE.z);
    assert.ok(Math.abs(w.y - l) < 3.2 && whoIs(id).side === 1);
  }
  const p = standing(near[0], a.cos[40], 3);
  assert.ok(Number.isFinite(p.x + p.z + p.h));
});

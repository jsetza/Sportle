// SUNBOUND: bosses against one, two, three and four players.
import test from "node:test";
import assert from "node:assert/strict";
import { emptySave } from "../src/shared/sunboundstory.ts";
import { joinParty, leaveParty, newSun, stepSun, sunAct, sunView, type Sun } from "../src/server/sunbound.ts";
import { SPECS, spawn, type Foe } from "../src/server/sunboundstate.ts";
import { BLAST, SCALE, WARD, balance, heads, quarry, scaled, scatter, tough, warded } from "../src/server/sunboundcrowd.ts";
import { bossPhase } from "../src/server/sunboundai.ts";
import { startSwing } from "../src/server/sunboundfight.ts";

const T = 1 / 120,
  NOW = 1e12;
function party(n: number, k: Foe["k"] = "marshal", seed = 3) {
  const g = newSun({ ...emptySave(), all: true }, seed);
  sunAct(g, { do: "start", mission: "training" });
  g.open = true;
  for (let i = 1; i < n; i++) joinParty(g, "p" + i, "P" + i, null, NOW);
  run(g, 1.3);
  g.foes = [];
  g.party.forEach((p, i) => Object.assign(p, { x: -884 + Math.sin(i * 1.57) * 3, z: 588 + Math.cos(i * 1.57) * 3, hp: 100 }));
  const f = spawn(g, k, -884, 588, { y: g.y + 1, seen: true, notice: 1, s: "circle", next: 1e9, guardAt: 1e9 });
  return { g, f, all: g.party };
}
function run(g: Sun, s: number, each?: () => void) {
  for (let i = 0; i < Math.round(s / T); i++) {
    // Somebody is at every screen.
    for (const p of g.party) p.viewed = NOW;
    stepSun(g, NOW);
    each?.();
  }
}
test("the table: 1 to 4 players, for health, damage, pace, balance, speed, ground and help", () => {
  assert.deepEqual([SCALE.health, SCALE.damage, SCALE.pace, SCALE.stagger], [[1, 1.8, 2.6, 3.5], [1, 1.1, 1.2, 1.3], [1, 1.15, 1.3, 1.45], [1, 1.35, 1.65, 2]]);
  for (let n = 1; n <= 4; n++) {
    const { g, f } = party(n);
    assert.equal(heads(g), n);
    assert.equal(tough(g, "marshal"), SCALE.health[n - 1]);
    assert.equal(balance(g, f), SPECS.marshal.poise * SCALE.stagger[n - 1]);
    assert.equal(scaled(g, "marshal", "help"), n - 1);
    assert.equal(scaled(g, "nahl", "help"), 0, "a duel of honour stays one");
    assert.equal(scaled(g, "infantry", "damage"), 1, "soldiers are not bosses");
  }
});
test("the share of health left survives anyone joining, dropping out, coming back or leaving", () => {
  const { g, f, all } = party(3);
  f.hp *= 0.4;
  const share = () => sunView(g, NOW).foes[0].hp;
  const was = share();
  joinParty(g, "late", "Late", null, NOW);
  assert.equal(heads(g), 4);
  assert.equal(share(), was);
  all[1].away = true;
  assert.equal(heads(g), 3, "someone who dropped out doesn't count");
  assert.equal(tough(g, "marshal"), SCALE.health[2]);
  assert.equal(share(), was);
  all[1].away = false;
  leaveParty(g, "p2");
  assert.equal(share(), was);
});
test("one blow strikes each player once, however many it reaches", () => {
  const { g, f, all } = party(4);
  f.phase = 2;
  const a = { ...SPECS.marshal.attacks.find((o) => o.name === "quake")! };
  for (const p of all) p.floor = true;
  Object.assign(f, { atk: a, s: "wind", span: 0.2, a: 0, done: false });
  let hits = 0,
    seen = g.eventId;
  run(g, 0.8, () => {
    for (const e of g.events) if (e.id > seen) {
      if (e.k === "hurt") hits++;
      seen = e.id;
    }
  });
  assert.equal(hits, 4);
  for (const p of all) assert.ok(p.hp < 75 && p.hp > 40, "hp " + p.hp);
});
test("it never settles on one player, and leaves the one it just struck alone", () => {
  const { g, f, all } = party(4);
  const picks = [0, 0, 0, 0];
  for (let i = 0; i < 60; i++) {
    const p = quarry(g, f);
    picks[p.seat]++;
    f.turns[p.seat] = (f.turns[p.seat] ?? 0) + 1;
    for (let s = 0; s < 4; s++) f.turns[s] = (f.turns[s] ?? 0) * 0.8;
  }
  assert.ok(Math.min(...picks) >= 6, picks.join());
  const q = party(2);
  const first = quarry(q.g, q.f);
  first.hurtAt = q.g.time;
  assert.notEqual(quarry(q.g, q.f), first);
  assert.equal(heads(q.g), 2);
  void all;
});
test("marked ground: one under each, time to leave it, and only those who stay are hurt", () => {
  const { g, f, all } = party(3);
  scatter(g, f);
  assert.equal(g.blasts.length, 3);
  run(g, 0.3);
  assert.equal(sunView(g, NOW).blasts.length, 3, "everyone can see all of it");
  assert.ok(BLAST.wait > 1.5);
  all[1].x += 9;
  run(g, BLAST.wait + 0.6);
  assert.ok(all[0].hp < 100 && all[2].hp < 100);
  assert.equal(all[1].hp, 100);
  assert.equal(g.blasts.length, 0);
});
test("a ward holds against one sword and breaks for two together", () => {
  const { g, f, all } = party(3);
  f.ward = WARD.time;
  assert.equal(warded(g, f), WARD.held);
  assert.equal(warded(g, f), WARD.held, "the same sword twice is still one");
  assert.equal(warded(all[1], f), 1);
  assert.equal(f.ward, 0);
  f.ward = WARD.time;
  run(g, WARD.time + 0.2);
  assert.equal(f.ward, 0, "and it doesn't last");
});
test("with two, whoever stands behind it is answered", () => {
  const { g, f, all } = party(2);
  f.next = 0;
  const names = new Set<string>();
  run(g, 40, () => {
    for (const p of all) p.hp = 100;
    // One keeps its eye, the other keeps to its back.
    const at = (p: Sun, a: number) => Object.assign(p, { x: f.x + Math.sin(a) * 2.6, z: f.z - Math.cos(a) * 2.6 });
    at(all[0], f.h);
    at(all[1], f.h + Math.PI);
    if (f.atk) names.add(f.atk.name);
  });
  assert.ok(names.has("wheel"), [...names].join());
});
test("alone nothing changes: no ward, no help, no blows for a crowd", () => {
  const { g, f } = party(1);
  f.next = 0;
  f.hp = SPECS.marshal.hp * 0.1;
  f.phase = 3;
  const names = new Set<string>();
  run(g, 25, () => {
    g.hp = 100;
    if (f.atk) names.add(f.atk.name);
  });
  assert.ok(names.size > 1);
  for (const n of ["wheel", "shock", "scatter"]) assert.ok(!names.has(n));
  assert.ok(!f.rage && f.ward === 0 && g.foes.length === 1);
});
test("a whole fight with 2, 3 and 4: everyone is fought, nobody is pinned, and it ends", () => {
  for (const n of [2, 3, 4]) {
    const { g, f, all } = party(n, "marshal", 10 + n);
    f.next = 0;
    f.guardAt = 0;
    const at = all.map(() => [] as number[]),
      aimed = new Set<number>(),
      blows = new Set<string>();
    let helped = 0,
      hp = all.map(() => 100),
      t = 0,
      id = 1;
    while (t < 240 && f.s !== "dead") {
      run(g, T, () => {
        // What the mission's own scene does.
        bossPhase(g, f);
        all.forEach((p, i) => {
          if (p.hp < hp[i] - 0.5) at[i].push(g.time);
          p.hp = Math.max(p.hp, 60);
          hp[i] = p.hp;
          p.sta = 100;
        });
        if (f.s === "wind") aimed.add(f.prey), blows.add(f.atk!.name);
      });
      t += T;
      if (Math.round(t / T) % 150 === 0)
        for (const p of all) {
          const near = g.foes.filter((o) => o.s !== "dead").sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
          if (!near) continue;
          const o = p.seat % 2 ? f : near,
            d = Math.hypot(o.x - p.x, o.z - p.z) || 1;
          p.yaw = Math.atan2(o.x - p.x, -(o.z - p.z));
          if (d > 2) Object.assign(p, { x: p.x + ((o.x - p.x) / d) * Math.min(1.6, d - 1.7), z: p.z + ((o.z - p.z) / d) * Math.min(1.6, d - 1.7) });
          startSwing(p, { id: id++, dx: id % 3 ? 1 : 0.2, dy: id % 2 ? -1 : 0.1, p: 0.8, k: "slash" }, NOW);
        }
      helped = Math.max(helped, g.foes.filter((o) => o.tag === "help").length);
    }
    assert.equal(f.s, "dead", n + " players: still standing with " + Math.round(f.hp) + " after " + Math.round(t) + " s");
    assert.equal(aimed.size, n, "everyone was fought");
    assert.ok(helped >= 1, "help came");
    if (n > 2) assert.ok([...blows].some((b) => ["wheel", "shock", "scatter"].includes(b)), [...blows].join());
    // Never three wounds inside a second.
    for (const a of at) for (let i = 2; i < a.length; i++) assert.ok(a[i] - a[i - 2] > 0.6, n + ": " + (a[i] - a[i - 2]).toFixed(2));
  }
});

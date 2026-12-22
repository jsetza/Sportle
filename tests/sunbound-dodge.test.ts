// SUNBOUND: getting out of the way. Five dodges, what stops one, the last moment, and what an attack says before it lands.
import test from "node:test";
import assert from "node:assert/strict";
import { DODGE, forward, rightOf, tellOf, type DodgeKind } from "../src/shared/sunbound.ts";
import { emptySave } from "../src/shared/sunboundstory.ts";
import { joinParty, newSun, stepSun, sunAct, sunPhone, sunView, type Sun } from "../src/server/sunbound.ts";
import { SPECS, spawn, type Foe } from "../src/server/sunboundstate.ts";
import { askDodge, kindOf, landsIn, tryDodge } from "../src/server/sunbounddodge.ts";
import { startSwing } from "../src/server/sunboundfight.ts";
import { collide, goneFrom } from "../src/shared/sunboundworld.ts";

const T = 1 / 120;
function arena(seed = 1) {
  const g = newSun({ ...emptySave(), all: true }, seed);
  sunAct(g, { do: "start", mission: "training" });
  for (let i = 0; i < 150; i++) stepSun(g, 1e12);
  g.foes = [];
  g.events.length = 0;
  g.level = "warrior";
  return g;
}
const put = (g: Sun, k: Foe["k"], d = 2, o: Partial<Foe> = {}) => spawn(g, k, g.x + Math.sin(g.yaw) * d, g.z - Math.cos(g.yaw) * d, { h: g.yaw + Math.PI, y: g.y, seen: true, notice: 1, s: "circle", next: 1e9, guardAt: 1e9, ...o });
/** Winds up a named attack that will land in `left` seconds. */
function blow(g: Sun, f: Foe, name: string, left: number) {
  f.atk = SPECS[f.k].attacks.find((a) => a.name === name)!;
  assert.ok(f.atk, name);
  const half = f.atk.strike * 0.5;
  f.done = false;
  f.s = left >= half ? "wind" : "strike";
  f.span = left >= half ? 1 : f.atk.strike;
  f.a = left >= half ? 1 - (left - half) : half - left;
  assert.ok(Math.abs(landsIn(f)! - left) < 1e-9);
}
const run = (g: Sun, s: number, each?: () => void) => {
  for (let i = 0; i < Math.round(s / T); i++) {
    stepSun(g, 1e12);
    each?.();
  }
};
const said = (g: Sun, k: string) => g.events.filter((e) => e.k === k);

test("five dodges: each goes its own way, by the stick and by how fast you were going", () => {
  const f = forward(0.7),
    r = rightOf(0.7);
  const ways: [DodgeKind, number, number, boolean][] = [["left", -r[0], -r[2], false], ["right", r[0], r[2], false], ["back", -f[0], -f[2], false], ["roll", f[0], f[2], false], ["slide", f[0], f[2], true]];
  for (const [k, x, z, sprint] of ways) {
    assert.equal(kindOf(0.7, x, z, sprint), k);
    const g = arena();
    g.yaw = 0.7;
    askDodge(g);
    tryDodge(g, [x, z], sprint);
    assert.equal(g.dodge?.k, k);
    assert.equal(said(g, "dodge")[0].t, k);
    const from = [g.x, g.z];
    run(g, DODGE.kinds[k].dur + 0.05);
    assert.equal(g.dodge, null, "over in under half a second");
    const went = (g.x - from[0]) * x + (g.z - from[1]) * z;
    assert.ok(went > 2.2 && went < 4.3, k + " went " + went.toFixed(2));
  }
  assert.equal(new Set(ways.map(([k]) => DODGE.kinds[k])).size, 5);
});
test("a press always answers: a dodge, a dodge a moment later, or a reason why not", () => {
  const g = arena();
  g.sta = 100;
  g.lock = put(g, "dummy", 6).id;
  g.press.dodge = 1;
  run(g, T);
  assert.equal(said(g, "dodge").length, 1);
  const first = g.time;
  // Much too soon: refused, out loud.
  run(g, 0.2);
  g.press.dodge = 1;
  run(g, 0.05);
  assert.equal(said(g, "refuse").at(-1)?.t, "wait");
  assert.equal(g.buzz?.k, "refuse", "the phone feels it");
  assert.ok(sunPhone(g).wait > 0.3);
  // A little too soon: kept, and it goes the instant it can.
  while (g.time - first < DODGE.cool - 0.1) run(g, T);
  const no = said(g, "refuse").length;
  g.press.dodge = 1;
  run(g, 0.16);
  assert.equal(said(g, "refuse").length, no);
  assert.ok(g.dodge && g.time - first > DODGE.cool, "held until it was ready");
  // Out of breath, and stunned.
  run(g, 1);
  g.sta = 2;
  g.staAt = g.time + 5;
  g.press.dodge = 1;
  run(g, T * 2);
  assert.equal(said(g, "refuse").at(-1)?.t, "breath");
  g.sta = 100;
  g.stun = 0.9;
  g.press.dodge = 1;
  run(g, 0.05);
  assert.equal(said(g, "refuse").at(-1)?.t, "hurt");
  run(g, 1);
  assert.equal(g.dodge, null, "a refused press never goes off later");
});
test("mashing the button is still one dodge at a time, and breath runs out", () => {
  const g = arena();
  g.lock = put(g, "dummy", 6).id;
  let began = 0,
    was = false;
  run(g, 6, () => {
    g.press.dodge = 1;
    if (g.dodge && !was) began++;
    was = !!g.dodge;
  });
  assert.ok(began >= 4 && began <= 6 / DODGE.cool + 1, began + " dodges in six seconds");
  assert.ok(g.sta < 60, "breath " + g.sta);
});
test("standing still, you step out of the way of what is coming", () => {
  // A falling blow misses to the side; a level one misses behind.
  for (const [name, sideways] of [["chop", true], ["stab", true], ["sweep", false]] as const) {
    const g = arena(),
      f = put(g, "infantry", 2);
    blow(g, f, name, 0.3);
    f.prey = g.seat;
    g.press.dodge = 1;
    run(g, T);
    assert.ok(g.dodge, name);
    const away = (g.dodge.x * (g.x - f.x) + g.dodge.z * (g.z - f.z)) / Math.hypot(g.x - f.x, g.z - f.z);
    assert.ok(sideways ? Math.abs(away) < 0.3 : away > 0.7, name + " " + away.toFixed(2));
    run(g, 0.6);
    assert.equal(g.hp, 100, name + " missed");
  }
});
test("a dodge never ends inside a rock, a wall or a body", () => {
  const g = arena();
  let bumped = 0;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    g.foes = [];
    const f = put(g, "sentinel", 1.6);
    g.lock = f.id;
    g.sta = 100;
    g.dodgeAt = -9;
    askDodge(g);
    tryDodge(g, [Math.sin(a), -Math.cos(a)], i % 2 === 0);
    assert.ok(g.dodge);
    run(g, 0.55, () => {
      const d = Math.hypot(g.x - f.x, g.z - f.z);
      if (d < 1.2) bumped++;
      assert.ok(d > SPECS.sentinel.r + 0.3, "through a body: " + d.toFixed(2));
      const p = { x: g.x, z: g.z };
      collide(p, g.y, 0.3, goneFrom(g));
      assert.ok(Math.hypot(p.x - g.x, p.z - g.z) < 0.12, "in the stone");
    });
  }
  assert.ok(bumped > 0, "some of them did run into it");
});
test("left to the last moment, a dodge stretches time and opens a counter", () => {
  const g = arena(),
    f = put(g, "infantry", 1.9);
  blow(g, f, "chop", 0.1);
  f.prey = 0;
  g.sta = 60;
  g.press.dodge = 1;
  run(g, 0.16);
  assert.equal(g.props.perfect, 1);
  assert.equal(g.hp, 100);
  assert.equal(said(g, "evade").length, 1);
  assert.ok(g.sta > 60, "breath comes back: " + g.sta);
  assert.ok(sunView(g, 1e12).counter > 1 && sunPhone(g).counter);
  // Alone, the enemy really is slowed.
  const a0 = f.a,
    s0 = f.s;
  run(g, 0.2);
  assert.ok(f.s !== s0 || f.a - a0 < 0.12, "slowed");
  while (f.s === "strike") run(g, T);
  assert.ok(f.s === "recover" && f.span > SPECS.infantry.attacks[2].rest + 0.3, "it overreached");
  // The answer hits harder than the same cut without it.
  const hit = (counter: boolean) => {
    const w = arena(),
      o = put(w, "sentinel", 1.6, { hp: 150 });
    if (counter) w.counter = w.time + 1;
    startSwing(w, { id: 1, dx: 1, dy: 0, p: 0.8, k: "slash" }, 1e12);
    assert.equal(w.swing?.style, counter ? "counter" : "flat");
    run(w, 0.4);
    return 150 - o.hp;
  };
  const plain = hit(false),
    back = hit(true);
  assert.ok(plain > 0 && back > plain * 1.4, plain.toFixed(1) + " then " + back.toFixed(1));
});
test("early is safe but not perfect, too early is hit, and help widens the moment", () => {
  const tried = (left: number, assist: 0 | 1 | 2) => {
    const g = arena(),
      f = put(g, "infantry", 1.2);
    g.assist = assist;
    blow(g, f, "sweep", left);
    f.prey = 0;
    // Straight past it, so only timing saves you.
    askDodge(g);
    tryDodge(g, [0, 0], false);
    g.dodge!.speed = 0;
    run(g, left + 0.15);
    return { hurt: g.hp < 100, perfect: !!g.props.perfect };
  };
  assert.deepEqual(tried(0.08, 0), { hurt: false, perfect: true });
  assert.deepEqual(tried(0.19, 0), { hurt: false, perfect: false });
  assert.deepEqual(tried(0.34, 0), { hurt: true, perfect: false });
  assert.deepEqual(tried(0.2, 2), { hurt: false, perfect: true });
});
test("every wind-up says what it is, when it lands, and what ground it covers", () => {
  assert.deepEqual([tellOf({}), tellOf({ heavy: true }), tellOf({ heavy: true, raw: true }), tellOf({ feint: true }), tellOf({ shot: true }), tellOf({ ring: 4, raw: true })], [0, 1, 2, 3, 3, 2]);
  const g = arena(),
    f = put(g, "marshal", 3, { phase: 2 });
  blow(g, f, "quake", 0.8);
  const v = sunView(g, 1e12).foes[0];
  assert.equal(v.tell, 2);
  assert.ok(Math.abs(v.in! - 0.8) < 0.01);
  assert.equal(v.area, 5.4);
  assert.ok(v.wide! > 3, "all round");
  f.s = "circle";
  f.atk = null;
  assert.equal(sunView(g, 1e12).foes[0].tell, undefined, "nothing when nothing is coming");
  // And it is said once, aloud and to the hand.
  const g2 = arena();
  put(g2, "guardian", 2.6, { next: 0 });
  run(g2, 1.2);
  assert.ok(said(g2, "warn").length === 1);
});
test("friends: each has their own dodge, breath and moment, and nobody slows the world", () => {
  const g = arena(),
    b = ((g.open = true), joinParty(g, "friend", "Bo", null, 1e12));
  run(g, 0.1);
  Object.assign(b, { x: g.x + 3, z: g.z, y: g.y });
  const f = put(g, "infantry", 1.9);
  blow(g, f, "chop", 0.1);
  f.prey = 0;
  g.press.dodge = 1;
  run(g, 0.16);
  assert.ok(g.evade > 0 && b.evade === 0 && b.counter < g.time && !b.dodge);
  assert.equal(b.sta, 100);
  const a0 = f.a,
    s0 = f.s;
  run(g, 0.1);
  if (f.s === s0) assert.ok(Math.abs(f.a - a0 - 0.1) < 0.012, "the enemy moves at its own pace");
  assert.ok(sunView(b, 1e12).friends[0].dodge, "and is seen dodging");
});
test("help with dodging is a setting, and only takes values it knows", () => {
  const g = arena();
  sunAct(g, { do: "options", assist: 2 });
  assert.equal(g.assist, 2);
  for (const bad of [3, -1, "2", NaN, null]) sunAct(g, { do: "options", assist: bad });
  assert.equal(g.assist, 2);
});

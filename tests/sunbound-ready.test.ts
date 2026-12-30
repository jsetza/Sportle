// SUNBOUND's katana takes a moment to be ready again after a cut. Clicking faster gains nothing,
// a click just too soon still counts, and an answer to a parry or a perfect dodge never waits.
import test from "node:test";
import assert from "node:assert/strict";
import { BUTTONS, NEUTRAL, TUNING as C, damageOf } from "../src/shared/sunbound.ts";
import { emptySave } from "../src/shared/sunboundstory.ts";
import { BLADES } from "../src/shared/sunboundwar.ts";
import { joinParty, newSun, stepSun, sunAct, sunInput, sunPhone, sunView } from "../src/server/sunbound.ts";
import { readyIn } from "../src/server/sunboundfight.ts";
import { slipped } from "../src/server/sunbounddodge.ts";
import { SPECS, spawn, type Foe, type Sun } from "../src/server/sunboundstate.ts";
import { Player } from "../scripts/sunbound-player.ts";

function arena(seed = 1) {
  const g = newSun({ ...emptySave(), all: true }, seed);
  sunAct(g, { do: "start", mission: "training" });
  g.foes = [];
  const p = new Player(g);
  p.run(1.2);
  g.queue = [];
  return { g, p };
}
const put = (g: Sun, k: Foe["k"], d = 1.7, o: Partial<Foe> = {}) =>
  spawn(g, k, g.x + Math.sin(g.yaw) * d, g.z - Math.cos(g.yaw) * d, { h: g.yaw + Math.PI, y: g.y, seen: true, notice: 1, s: "circle", next: 1e9, guardAt: 1e9, ...o });
/** Different lines, so no two cuts in a row are read. */
const line = (i: number): [number, number] => [Math.cos(i * 1.1), Math.sin(i * 1.1)];

/** Six seconds of asking for a cut every `every` seconds: how many were made, and what they did. */
function clicking(every: number, from: "tv" | "phone" = "tv", k: Foe["k"] = "nahl") {
  const { g, p } = arena(8), f = put(g, k, 1.7, { hp: 1e6 });
  let id = 0, seq = 0, next = 0, made = 0, at = g.swingAt;
  for (let i = 0; i < 6 * 120; i++) {
    p.now += 1000 / 120;
    // Held within reach, off guard but not thrown open.
    Object.assign(f, { g: null, s: "circle", poise: 0, x: g.x + Math.sin(g.yaw) * 1.7, z: g.z - Math.cos(g.yaw) * 1.7 });
    g.sta = 100;
    if (i % 2 === 0) {
      const due = i / 120 >= next - 1e-6, [dx, dy] = line(id);
      if (due) next += every;
      sunInput(g, from, { seq: from === "tv" ? ++p.seq : ++seq, t: p.now, mv: [0, 0], look: from === "tv" ? p.look : [0, 0], btn: BUTTONS.map(() => 0), ready: true, ...(from === "phone" ? { q: NEUTRAL } : {}), ...(due ? { slash: { id: ++id, dx, dy, p: 0.7, k: "slash" } } : {}) }, p.now);
    }
    stepSun(g, p.now);
    if (g.swingAt !== at) (at = g.swingAt), made++;
  }
  return { made, lost: 1e6 - f.hp };
}

test("the numbers: a longer wait, and a harder cut to make up for it", () => {
  assert.equal(C.ready, 0.6);
  assert.ok(C.ready > C.swing + 0.2, "longer than the cut itself");
  const plain = damageOf({ power: 0.6, kind: "slash", charged: 0, quick: false, repeat: 0, tired: false }, { armour: SPECS.infantry.armour, open: false, weak: false, reinforced: false });
  // Two ordinary clicks fell a soldier; it took three.
  assert.ok(plain.damage < SPECS.infantry.hp && plain.damage * 2 > SPECS.infantry.hp, String(plain.damage));
  for (const b of BLADES) assert.ok(C.ready * b.gap > 0.45 && C.ready * b.gap < 0.8, b.name);
});
test("clicking as fast as can be gains nothing over cutting as the blade comes ready, by mouse or by phone", () => {
  for (const from of ["tv", "phone"] as const) {
    const fast = clicking(0.1, from), steady = clicking(C.ready + 0.02, from), most = 6 / C.ready + 1;
    assert.ok(fast.made <= most && steady.made <= most, `${from}: ${fast.made} and ${steady.made} cuts in six seconds`);
    assert.ok(steady.made >= 9, `${from}: ${steady.made}`);
    assert.ok(fast.lost < steady.lost * 1.12, `${from}: fast ${fast.lost.toFixed(0)}, steady ${steady.lost.toFixed(0)}`);
  }
});
test("a cut asked for just too soon is made as the blade comes ready; one far too soon is nothing", () => {
  const { g, p } = arena();
  p.cut(1, 0);
  const first = g.swingAt;
  assert.ok(first > 0);
  p.run(C.ready - C.early * 0.6);
  p.cut(-1, 0);
  assert.equal(g.swingAt, first, "not yet");
  p.run(C.early);
  const second = g.swingAt;
  assert.ok(second >= first + C.ready - 1e-6 && second < first + C.ready + 0.03, "made on time: " + (second - first));
  p.run(0.2);
  p.cut(1, 0);
  p.run(1);
  assert.equal(g.swingAt, second, "far too soon");
  p.now += 9;
  p.cut(1, 0);
  assert.ok(g.swingAt > second, "and ready again");
});
test("each blade keeps its own time, and the screen and the phone are told", () => {
  for (const b of BLADES) {
    const { g, p } = arena();
    g.save.blade = b.id;
    p.cut(1, 0);
    p.run(0.05);
    const v = sunView(g);
    assert.ok(Math.abs(v.edge![1] - C.ready * b.gap) < 0.006, b.name);
    assert.ok(v.edge![0] > 0.3 && v.edge![0] < v.edge![1]);
    assert.ok(Math.abs(sunPhone(g).edge! - v.edge![0]) < 0.011);
    p.run(readyIn(g));
    assert.equal(sunView(g).edge, null);
    assert.equal(sunPhone(g).edge, undefined);
  }
});
test("after a perfect dodge the answer is never kept waiting", () => {
  const { g, p } = arena(), f = put(g, "infantry", 1.7);
  p.cut(1, 0);
  const at = g.swingAt;
  p.run(0.1);
  p.press("dodge");
  p.run(0.05);
  assert.ok(g.dodge && g.readyAt > g.time);
  slipped(g, f);
  assert.ok(g.counter > g.time);
  p.cut(-1, 0);
  assert.ok(g.swingAt > at, "the counter came at once");
});
test("a twitch of the wrist that touched nothing does not hold up the real cut", () => {
  const { g, p } = arena();
  p.cut(1, 0, 0.2);
  p.run(C.swing + 0.03);
  const at = g.swingAt;
  p.cut(-1, 0, 0.8);
  assert.ok(g.swingAt > at);
  // The real one takes its time.
  const real = g.swingAt;
  p.run(C.swing + 0.03);
  p.cut(1, 0, 0.8);
  assert.equal(g.swingAt, real);
});
test("friends each have their own blade to wait for", () => {
  const { g, p } = arena();
  g.open = true;
  joinParty(g, "f1", "Ash", null, p.now);
  const ash = g.party[1], q = new Player(ash);
  q.now = p.now;
  p.cut(1, 0);
  assert.ok(g.readyAt > g.time);
  assert.ok(ash.readyAt <= g.time);
  q.cut(1, 0);
  assert.ok(ash.swingAt > 0);
});

// SUNBOUND: how a fighter carries themselves. Poses that give way, the quick draw, and the last cut on a beaten boss.
import test from "node:test";
import assert from "node:assert/strict";
import { POSES, POSE_LIST, parseInput, type PoseKind } from "../src/shared/sunbound.ts";
import { emptySave } from "../src/shared/sunboundstory.ts";
import { joinParty, newSun, stepSun, sunAct, sunInput, sunView, type Sun } from "../src/server/sunbound.ts";
import { spawn, type Foe } from "../src/server/sunboundstate.ts";
import { startSwing } from "../src/server/sunboundfight.ts";
import { FINISH, IAI } from "../src/server/sunboundaura.ts";

const T = 1 / 120;
const run = (g: Sun, s: number, each?: () => void) => {
  for (let i = 0; i < Math.round(s / T); i++) stepSun(g, 1e12), each?.();
};
function arena() {
  const g = newSun({ ...emptySave(), all: true }, 3);
  g.open = true;
  sunAct(g, { do: "start", mission: "training" });
  run(g, 1.3);
  g.foes = [];
  g.events.length = 0;
  g.level = "warrior";
  return g;
}
const put = (g: Sun, k: Foe["k"], d = 2, o: Partial<Foe> = {}) => spawn(g, k, g.x + Math.sin(g.yaw) * d, g.z - Math.cos(g.yaw) * d, { h: g.yaw + Math.PI, y: g.y, seen: true, notice: 1, s: "circle", next: 1e9, guardAt: 1e9, ...o });
const said = (g: Sun, k: string) => g.events.filter((e) => e.k === k).length;
const pose = (g: Sun, k: PoseKind) => sunAct(g, { do: "pose", k });
let cuts = 0;
const slash = (dx = 1) => ({ id: ++cuts, k: "slash" as const, dx, dy: 0, p: 0.7 });

test("every pose on the wheel can be taken up, and the sword is where it says", () => {
  assert.ok(POSE_LIST.length >= 10);
  for (const k of POSE_LIST) {
    const g = arena();
    pose(g, k);
    run(g, 0.2);
    assert.equal(g.pose?.k, k, k);
    if (POSES[k].blade === "in") assert.equal(g.drawn, false, k);
    if (POSES[k].blade === "out") assert.equal(g.drawn, true, k);
    assert.equal(sunView(g).pose?.k, k);
  }
});
test("nothing in a pose ever costs a move: a cut, a dodge, a guard and a blow all end it at once", () => {
  for (const k of POSE_LIST) {
    const g = arena();
    pose(g, k);
    run(g, 0.2);
    startSwing(g, slash());
    run(g, 0.02);
    assert.equal(g.pose, null, k);
    assert.ok(g.swing, k + ": the cut goes ahead");
    const h = arena();
    pose(h, k);
    run(h, 0.2);
    h.tv.guard = true;
    run(h, 0.05);
    assert.equal(h.pose, null, k);
  }
});
test("a pose can’t be struck in the middle of a fight's movements, and odd names are refused", () => {
  const g = arena();
  startSwing(g, slash());
  pose(g, "bow");
  assert.equal(g.pose, null);
  run(g, 1.5);
  sunAct(g, { do: "pose", k: "constructor" });
  sunAct(g, { do: "pose", k: 7 });
  assert.equal(g.pose, null);
});
test("sheathing takes its time and ends in one click", () => {
  const g = arena();
  let clicks = 0;
  pose(g, "sheathe");
  run(g, 3, () => (clicks += said(g, "click"), (g.events = g.events.filter((e) => e.k !== "click"))));
  assert.equal(clicks, 1);
  assert.equal(g.drawn, false);
  assert.equal(g.pose, null);
});
test("the phone asks for a pose by number: once each, and nonsense is thrown out", () => {
  const base = { seq: 1, t: 1, mv: [0, 0], look: [0, 0] };
  assert.deepEqual(parseInput({ ...base, pose: [5, 0] })?.pose, [5, 0]);
  for (const bad of [[1], [1, 99], [1.5, 0], [-1, 0], "sit", [1, "0"]]) assert.equal(parseInput({ ...base, pose: bad }), null);
  const g = arena(),
    i = POSE_LIST.indexOf("bow");
  let now = 1e6,
    seq = 0;
  const say = (n: number) => sunInput(g, "tv", { seq: ++seq, t: ++now, mv: [0, 0], look: [0, 0], ready: true, pose: [n, i] }, now);
  say(10);
  assert.equal(g.pose?.k, "bow");
  run(g, 0.1);
  say(10);
  assert.equal(g.pose?.k, "bow", "the same message again changes nothing");
  say(11);
  assert.equal(g.pose, null, "asked again, it is put away");
});
test("the quick draw gathers with the hand on the hilt, and hits harder for it", () => {
  const hit = (wait: number) => {
    const g = arena(),
      f = put(g, "guardian", 2);
    f.hp = 1000;
    g.drawn = false;
    g.tv.guard = true;
    run(g, wait);
    const iai = g.iai;
    g.tv.guard = false;
    startSwing(g, slash());
    run(g, 0.6);
    return { iai, hurt: 1000 - f.hp };
  };
  const cold = hit(0.02),
    full = hit(IAI.time + 0.2);
  assert.equal(full.iai, 1);
  assert.ok(cold.hurt > 0 && full.hurt > cold.hurt * 1.1, cold.hurt + " → " + full.hurt);
});
test("a beaten boss kneels, waits for one last cut, and falls the way it was cut", () => {
  const g = arena(),
    f = put(g, "champion", 2);
  f.hp = 1;
  startSwing(g, slash(-1));
  run(g, 0.5);
  assert.ok(f.last && !f.fin && f.s === "broken", "on its knees");
  assert.ok(sunView(g).foes.find((x) => x.id === f.id)?.last);
  run(g, 0.8);
  startSwing(g, slash(1));
  run(g, 0.5);
  assert.equal(f.s, "dead");
  assert.ok(f.fin![0] > 0.5, "cut from left to right");
  assert.equal(f.finBy, 0);
});
test("left alone it falls by itself; with the setting on, almost at once", () => {
  for (const auto of [false, true]) {
    const g = arena(),
      f = put(g, "champion", 2);
    sunAct(g, { do: "options", auto });
    f.hp = 1;
    startSwing(g, slash());
    run(g, 0.5);
    let t = 0;
    while (f.s !== "dead" && t < 9) run(g, 0.1), (t += 0.1);
    const want = auto ? FINISH.auto : FINISH.wait;
    assert.ok(Math.abs(t - want) < 0.8, auto + " fell after " + t.toFixed(1));
  }
});
test("friends fall in for a victory, see each other's poses, and either may give the last cut", () => {
  const g = arena(),
    p = joinParty(g, "ito", "Ito", null, 1e12);
  assert.ok(p);
  run(g, 0.5);
  p.x = g.x + 2;
  p.z = g.z;
  p.y = g.y;
  run(g, 0.3);
  pose(g, "victory");
  assert.equal(p.pose?.k, "victory");
  assert.equal(sunView(g).friends[0].pose?.k, "victory");
  const f = put(g, "champion", 2);
  f.hp = 1;
  startSwing(g, slash());
  run(g, 0.5);
  assert.ok(f.last);
  run(g, 0.7);
  p.x = f.x + 1.6;
  p.z = f.z;
  p.yaw = Math.atan2(f.x - p.x, -(f.z - p.z));
  startSwing(p, slash());
  run(g, 0.5);
  assert.equal(f.s, "dead");
  assert.equal(f.finBy, p.seat);
});

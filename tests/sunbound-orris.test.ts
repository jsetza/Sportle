// SUNBOUND, Reenacted: the three missions before the fall, played by input alone from a fresh
// slot, slowly and badly as well as well.
import test from "node:test";
import assert from "node:assert/strict";
import { emptySave } from "../src/shared/sunboundstory.ts";
import { HERON, PASS, jawAt } from "../src/shared/sunboundorris.ts";
import { newSun, sunAct, type Sun } from "../src/server/sunbound.ts";
import { guide } from "../src/server/sunboundguide.ts";
import { Player } from "../scripts/sunbound-player.ts";

const fresh = (cues: string[] = []) => {
  const g = newSun(emptySave("reenacted"), 5, "reenacted");
  sunAct(g, { do: "start", campaign: "reenacted", cues });
  return g;
};
/** Everything said, in order. */
const heard = (g: Sun, into: string[]) => { if (g.sub && into.at(-1) !== g.sub) into.push(g.sub); };

test("a fresh Reenacted slot begins aboard the Pale Heron and flows into the quay", () => {
  const g = fresh(["r_lift.open", "r_lift.survey"]);
  assert.equal(g.mission + "." + g.stage, "r_lift.brake");
  assert.equal(g.reveal?.id, "r_lift.open");
  const p = new Player(g), said: string[] = [], at: Record<string, number> = {};
  const done = p.run(420, () => { heard(g, said); at[g.stage] ??= g.run; p.follow(); }, () => g.mission !== "r_lift");
  assert.ok(done, "stuck at " + g.stage + " " + g.st.toFixed(1) + " " + JSON.stringify(g.props));
  assert.equal(g.mission, "r_quay");
  assert.ok(g.save.done.r_lift, "the landing is remembered");
  assert.equal(g.phase, "play");
  for (const s of ["Seven's gone slack", "Keep that cage", "Who's got us", "owe them a window", "That was our berth", "Tell them to sit", "Hold someone's hand", "The white one's us", "found no one there", "never been here", "come downstairs"])
    assert.ok(said.some((l) => l.includes(s)), "never heard: " + s + "\n" + said.join("\n"));
  assert.ok(g.save.done.r_lift.t < 330 && g.save.done.r_lift.t > 90, "took " + g.save.done.r_lift.t);
});

test("skipping the pictures loses no line that matters", () => {
  const g = fresh(["r_lift.open", "r_lift.survey"]), p = new Player(g), said: string[] = [];
  p.run(1);
  sunAct(g, { do: "skip" });
  assert.equal(g.reveal, null);
  p.run(4, () => heard(g, said));
  assert.ok(said.some((l) => l.includes("Keep that cage")));
});

test("no hurry on the brake: Eska taps it, and nobody is lost", () => {
  const g = fresh(), p = new Player(g);
  p.run(40);
  assert.equal(g.phase, "play");
  assert.equal(g.stage, "brake");
  assert.ok(g.props.taps >= 5);
  assert.equal(guide(g)!.k, "act");
  p.press("interact");
  p.run(20);
  assert.equal(g.stage, "trim");
});

test("the tow forgives: pushing the wrong way is caught, and the last touch is still the player's", () => {
  const g = fresh(), p = new Player(g);
  p.run(1);
  p.press("interact");
  p.run(20);
  assert.equal(g.stage, "trim");
  p.run(16, () => { p.mv = [-1, 0]; });
  assert.ok(g.props.help, "Eska has the weight of it");
  assert.equal(g.props.wave, 0);
  const yaw = g.yaw;
  p.run(8, () => { const gap = g.props.pull - g.props.mark; p.mv = [Math.abs(gap) > 0.05 ? Math.sign(gap) : 0, 0]; }, () => g.props.wave > 0);
  assert.equal(g.props.wave, 1);
  assert.equal(g.yaw, yaw, "leaning never turns the view");
});

test("the wrong line doesn't part a wrap, and only the red ones can be cut", () => {
  const g = fresh(), p = new Player(g);
  process.env.SPORTLE_TEST = "1";
  sunAct(g, { do: "test", mission: "r_lift", stage: "fork" });
  p.run(12, () => p.walkTo(16000 + 1.3, -14000 + HERON.wraps[0].z, 0.4), () => Math.abs(g.z + 14000 - HERON.wraps[0].z) < 0.45);
  p.mv = [0, 0];
  p.run(3, () => p.faceTo(16000 + 2.3, -14000 + HERON.wraps[0].z));
  p.now += 9;
  p.cut(0, -1);
  p.run(1);
  assert.ok(!g.props.red0);
  p.now += 9;
  p.cut(1, 0);
  p.run(1);
  assert.ok(g.props.red0);
  assert.ok(!g.props.red1, "one stroke, one wrap");
});

test("a missed berth comes round again, slower, and in the end by itself", () => {
  process.env.SPORTLE_TEST = "1";
  const g = fresh(), p = new Player(g);
  sunAct(g, { do: "test", mission: "r_lift", stage: "berth" });
  p.run(90, undefined, () => g.props.latched !== undefined);
  assert.ok(g.props.latched !== undefined && g.props.pass === 3, JSON.stringify(g.props));
  const open = (i: number) => { let n = 0; for (let t = 0; t < PASS[i].half * 2; t += 0.01) if (Math.abs(jawAt(i, t)) < PASS[i].ok) n += 0.01; return n; };
  assert.ok(open(0) > 3 && open(1) > open(0) && open(2) > open(1), [open(0), open(1), open(2)].join());
});

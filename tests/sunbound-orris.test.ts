// SUNBOUND, Reenacted: the three missions before the fall, played by input alone from a fresh
// slot, slowly and badly as well as well.
import test from "node:test";
import assert from "node:assert/strict";
import { emptySave } from "../src/shared/sunboundstory.ts";
import { BELLS_OF, BRIDGE, HERON, PASS, RAILS, jawAt } from "../src/shared/sunboundorris.ts";
import { collide, goneFrom, ground, standOf } from "../src/shared/sunboundworld.ts";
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

const quay = (stage: string) => {
  process.env.SPORTLE_TEST = "1";
  const g = fresh();
  sunAct(g, { do: "test", mission: "r_quay", stage });
  return { g, p: new Player(g), s: standOf("r_quay")! };
};
test("Everybody Downstairs is played from the bridge to the lift", () => {
  const { g, p } = quay("step");
  const said: string[] = [], at: string[] = [];
  const done = p.run(420, () => { heard(g, said); if (at.at(-1) !== g.stage) at.push(g.stage); p.follow(); }, () => g.mission !== "r_quay");
  assert.ok(done, "stuck at " + g.stage + " " + g.st.toFixed(1) + " " + JSON.stringify(g.props));
  assert.equal(g.mission, "r_witness");
  assert.deepEqual(at.slice(0, 5), ["step", "shutters", "count", "stay", "lift"]);
  for (const s of ["You tie down the kettle?", "It goes up halfway", "My pace", "I'll have yours", "ASSESSOR: Zero", "I measure doors", "I was twelve", "telling the truth", "It's tied down"])
    assert.ok(said.some((l) => l.includes(s)), "never heard: " + s + "\n" + said.join("\n"));
});
test("nobody can walk out onto the bridge before its far end is in the stone", () => {
  const { g, p, s } = quay("step");
  const mid = () => p.walkTo(s.x, s.z + 72);
  p.run(BRIDGE.ready - 0.4, mid);
  assert.ok(g.z - s.z > 79.7, "through the gate at " + (g.z - s.z));
  p.run(5, mid);
  assert.ok(g.z - s.z < 75 && Math.abs(g.y - s.gy) < 0.1);
});
test("a railing is a railing: leaning on every one of them, nobody goes over", () => {
  const { g, p, s } = quay("count");
  let tried = 0;
  for (const [x0, z0, x1, z1, y0, y1] of RAILS) {
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, my = (y0 + y1) / 2, l = Math.hypot(x1 - x0, z1 - z0);
    for (const side of [1, -1]) {
      const nx = (-(z1 - z0) / l) * side, nz = ((x1 - x0) / l) * side, x = s.x + mx + nx, z = s.z + mz + nz;
      if (Math.abs(ground(x, z, s.gy + my + 0.5) - s.gy - my) > 0.4) continue;
      // Only from where somebody can stand.
      const q = { x, z };
      collide(q, s.gy + my, 0.36, goneFrom(g));
      if (Math.hypot(q.x - x, q.z - z) > 0.02) continue;
      tried++;
      sunAct(g, { do: "test", at: [x, z, s.gy + my + 0.1] });
      p.run(1.2, () => { p.faceTo(g.x - nx, g.z - nz); p.mv = [0, 1]; });
      assert.ok((g.x - s.x - mx) * nx + (g.z - s.z - mz) * nz > 0.1, "over the rail at " + [mx, mz, side]);
    }
  }
  assert.ok(tried > 12, "tried " + tried);
});
test("a parry takes the first inspector's weapon, and he is not killed for it", () => {
  const { g, p } = quay("shutters");
  p.run(60, () => p.follow(), () => g.props.ph === 2);
  assert.equal(g.props.ph, 2);
  assert.equal(g.props.tool, 2);
  assert.ok(g.hp > 30);
});
test("three bells in any order, and the count survives a wander", () => {
  const { g, p, s } = quay("count");
  sunAct(g, { do: "test", at: [s.x + 26.5, s.z - 9, s.gy + 0.1] });
  const order: string[] = [];
  p.run(200, () => { for (const b of BELLS_OF) if (g.props[b.id] && !order.includes(b.id)) order.push(b.id); p.follow(); }, () => g.stage === "stay");
  assert.equal(g.stage, "stay", JSON.stringify(g.props));
  assert.notEqual(order[0], "bell0");
  assert.equal(order.length, 3);
});
test("a loose clamp stops the clock but loses nothing", () => {
  const { g, p, s } = quay("stay");
  p.run(60, () => { g.hp = 100; sunAct(g, { do: "test", at: [s.x + 30, s.z + 6, s.gy + 0.1] }); }, () => g.props.loose > 0);
  const kept = g.props.sent;
  assert.ok(kept > 3);
  p.run(3, () => { g.hp = 100; });
  assert.equal(g.props.sent, kept);
  p.run(60, () => { g.hp = 100; p.follow(); }, () => g.props.done2 !== undefined);
  assert.ok(g.props.done2 !== undefined);
});

const archive = (stage: string, cues: string[] = []) => {
  process.env.SPORTLE_TEST = "1";
  const g = fresh(cues);
  g.save.picks = {};
  sunAct(g, { do: "test", mission: "r_witness", stage });
  return { g, p: new Player(g), s: standOf("r_witness")! };
};
test("In My Name is played from the lift to the fall, and the old opening is not", () => {
  const { g, p } = archive("listen", ["r_witness.token", "r_witness.public", "r_witness.sealed", "r_witness.launch"]);
  const said: string[] = [], shown: string[] = [];
  const done = p.run(420, () => { heard(g, said); if (g.reveal && shown.at(-1) !== g.reveal.id) shown.push(g.reveal.id); p.follow(); }, () => g.mission !== "r_witness");
  assert.ok(done, "stuck at " + g.stage + " " + g.st.toFixed(1) + " " + JSON.stringify(g.props));
  assert.equal(g.mission + "." + g.stage, "ashes.fall");
  assert.ok(g.save.done.r_witness, "the escape is remembered");
  assert.deepEqual(shown, ["r_witness.token", "r_witness.public", "r_witness.launch"]);
  assert.equal(g.save.picks?.witness, "public");
  for (const s of ["Can I say I haven't", "I counted the chairs", "Again. As if you had", "Every time I land", "how many plates", "Six.", "They'll believe you", "how they did it", "Six thumbs", "Wait for my hand", "two taps means", "I've got you"])
    assert.ok(said.some((l) => l.includes(s)), "never heard: " + s + "\n" + said.join("\n"));
});
test("either cylinder may be heard first", () => {
  const { g, p, s } = archive("listen");
  sunAct(g, { do: "test", at: [s.x + 15.6, s.z + 8, s.gy + 0.1] });
  p.run(12, () => p.follow(), () => g.props.playing > 0);
  assert.equal(g.props.playing, 2);
  p.run(90, () => p.follow(), () => g.stage === "compare");
  assert.equal(g.stage, "compare");
});
test("two wrong tries and the desk offers to line the marks up itself", () => {
  const { g, p, s } = archive("compare");
  sunAct(g, { do: "test", props: { tries: 2 } });
  p.run(12, () => p.walkTo(s.x, s.z - 10.6, 0.6), () => !!g.prompt?.t.includes("line them up"));
  assert.ok(g.prompt?.t.includes("line them up"));
  p.run(0.3, () => { p.mv = [0, 0]; });
  p.press("interact");
  p.run(1);
  assert.ok(g.props.matched);
});
test("turning a wheel never turns the view, and it stops at its ends", () => {
  const { g, p } = archive("compare");
  p.run(20, () => p.follow(), () => g.props.hands0 === 1);
  const yaw = g.yaw;
  p.run(5, () => { p.mv = [-1, 0]; });
  assert.equal(g.props.ring0, 0);
  p.run(5, () => { p.mv = [1, 0]; });
  assert.equal(g.props.ring0, 4);
  assert.equal(g.yaw, yaw);
});
test("the second lock will not move until her hand closes", () => {
  const { g, p, s } = archive("depart");
  p.run(60, () => p.follow(), () => !!g.props.lock0);
  sunAct(g, { do: "test", at: [s.x + 4.2, s.z - 57.6, s.gy + 0.05] });
  p.run(2, () => { p.mv = [0, 0]; });
  p.press("interact");
  p.run(0.5);
  assert.ok(!g.props.lock1 && g.props.early);
  p.run(12, undefined, () => !!g.props.fist);
  p.press("interact");
  p.run(0.5);
  assert.ok(g.props.lock1);
});
test("sealed or public: it is the save that remembers, and the old game never asks", () => {
  const { g, p } = archive("publish");
  p.answer = 1;
  p.run(60, () => p.follow(), () => g.stage === "depart");
  assert.equal(g.save.picks?.witness, "sealed");
  assert.equal(g.props.sealed, 1);
});

// ——— the fall, as the second campaign has it ———
const falling = (c?: "reenacted") => {
  const g = newSun(c ? { ...emptySave(c), done: { r_lift: { t: 1, d: 0 }, r_quay: { t: 1, d: 0 }, r_witness: { t: 1, d: 0 } } } : emptySave(), 5, c);
  sunAct(g, { do: "start", mission: "ashes", ...(c ? { campaign: c } : {}) });
  return { g, p: new Player(g) };
};
test("in the new fall a skip stops at the lever, and the lever still decides 80 or 55", () => {
  for (const pull of [true, false]) {
    const { g, p } = falling("reenacted");
    assert.equal(g.mission + "." + g.stage, "ashes.fall");
    p.run(2);
    sunAct(g, { do: "skip" });
    assert.ok(g.st > 17 && g.st < 17.5, "stopped at " + g.st);
    p.run(1);
    if (pull) p.press("interact"), p.run(0.5);
    assert.equal(!!g.props.lever, pull);
    // Before the window has shut, and nothing pulled, a second skip can't jump it either.
    if (!pull) { sunAct(g, { do: "skip" }); assert.ok(g.st < 25.5); }
    const said: string[] = [], cues = new Map<string, number>();
    p.run(30, () => { heard(g, said); for (const e of g.events) if (e.k === "cue") cues.set(String(e.t) + e.id, e.id); }, () => g.stage === "wake");
    assert.equal(g.stage, "wake");
    assert.equal(g.hp, pull ? 80 : 55);
    assert.ok(!said.some((l) => /honour to carry/.test(l)), "no line from the old fall");
  }
});
test("the original fall is as it was: its words, its skip to the end, its health", () => {
  const { g, p } = falling(), said: string[] = [];
  p.run(12, () => heard(g, said));
  assert.ok(said.some((l) => /Hull breach/.test(l)) && !g.props.again);
  sunAct(g, { do: "skip" });
  assert.equal(g.st, 30);
  p.run(8, undefined, () => g.stage === "wake");
  assert.equal(g.hp, 55);
});

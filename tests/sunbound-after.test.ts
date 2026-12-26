// SUNBOUND, Reenacted: the three missions after the throne, played by a script that only follows
// the guide, with every answer a campaign can bring to them.
import test from "node:test";
import assert from "node:assert/strict";
import { DIALS, DOCK, LAND, LATCHES, MARKET, PULSE, draught, lowered, padAt } from "../src/shared/sunboundafter.ts";
import { AFTER, emptySave } from "../src/shared/sunboundstory.ts";
import { ground, pathTo, standOf } from "../src/shared/sunboundworld.ts";
import { joinParty, newSun, sunAct, type Sun } from "../src/server/sunbound.ts";
import { waiting } from "../src/server/sunboundafter.ts";
import { Player } from "../scripts/sunbound-player.ts";

process.env.SPORTLE_TEST = "1";
const at = (mission: string, stage: string, picks: Record<string, string> = {}) => {
  const g = newSun(emptySave("reenacted"), 5, "reenacted");
  sunAct(g, { do: "start", campaign: "reenacted" });
  sunAct(g, { do: "test", mission, stage, picks });
  return { g, p: new Player(g), s: standOf(mission)! };
};
const play = (g: Sun, p: Player, secs = 300) => {
  const m = g.mission, said: string[] = [], stages: string[] = [];
  const done = p.run(secs, () => {
    if (g.sub && said.at(-1) !== g.sub) said.push(g.sub);
    if (stages.at(-1) !== g.stage) stages.push(g.stage);
    p.follow();
  }, () => g.phase === "done" || g.mission !== m);
  assert.ok(done, `stuck at ${m}.${g.stage} ${g.st.toFixed(1)} ${JSON.stringify(g.props)}`);
  return { said: said.join("\n"), stages };
};
const has = (said: string, list: string[]) => { for (const l of list) assert.ok(said.includes(l), `never said: ${l}\n${said}`); };
const hasnt = (said: string, list: string[]) => { for (const l of list) assert.ok(!said.includes(l), "said: " + l); };

test("The Tomorrow Market is played through, and the hour is remembered", () => {
  const a = at("r_market", "paper", { witness: "public" });
  const one = play(a.g, a.p);
  assert.deepEqual(one.stages, AFTER[0].stages.map((s) => s.id));
  has(one.said, ["Cut from the recording", "never once written it the same way twice", "They match", "Because of tomorrow", "We'll do it by streets"]);
  hasnt(one.said, ["Nobody's opened the envelope"]);
  assert.equal(a.g.save.picks?.market, "crews");
  assert.ok(a.g.save.done.r_market);
  const b = at("r_market", "paper", { witness: "sealed" });
  b.p.answer = 1;
  const two = play(b.g, b.p);
  has(two.said, ["Nobody's opened the envelope", "I haven't closed anything", "Outside the palace"]);
  assert.equal(b.g.save.picks?.market, "ren");
});
test("the water cart has two ways through, and either is enough", () => {
  const { g, p, s } = at("r_market", "queue");
  p.run(1);
  const go = (x: number, z: number, near = 0.7) => p.run(30, () => {
    const [wx, wz] = pathTo("r_market", g.x, g.y, g.z, s.x + x, s.z + z, (id) => !!g.props[id]);
    p.faceTo(wx, wz);
    p.mv = [0, 1];
  }, () => Math.hypot(g.x - s.x - x, g.z - s.z - z) < near);
  assert.ok(go(MARKET.ramp.x, MARKET.ramp.z), "the foot of the ramp " + [g.x - s.x, g.z - s.z]);
  assert.ok(go(MARKET.weight.x, MARKET.weight.z + 1), "along the roofs " + [g.x - s.x, g.z - s.z, g.y - s.gy]);
  assert.ok(g.y - s.gy > MARKET.roof - 0.2, "on the roof");
  p.mv = [0, 0];
  p.press("interact");
  p.run(0.3);
  assert.equal(g.props.way, 2);
  assert.ok(g.props.shade0 && g.props.shade1 && g.props.wellgate, "the same rope lifts all three");
  p.run(16, () => { p.mv = [0, 0]; });
  assert.equal(g.props.cart, 1);
  assert.ok(ground(s.x + MARKET.weight.x, s.z + MARKET.weight.z, g.y + 1) > s.gy + MARKET.roof - 0.1);
});
test("two people take a dial each, and it comes out the same", () => {
  const { g, p, s } = at("r_market", "audit");
  sunAct(g, { do: "party", open: true });
  const b = joinParty(g, "b", "Bo", null);
  p.run(1);
  [g, b].forEach((q, i) => { q.x = s.x + MARKET.dials[i].x; q.z = s.z + MARKET.dials[i].z + 0.8; });
  g.props.hands0 = 1;
  g.props.hands1 = b.seat + 1;
  g.props.ring1 = DIALS.meet[1];
  p.run(6, () => { p.mv = [Math.sign(DIALS.meet[0] - g.props.ring0), 0]; });
  assert.deepEqual([g.props.ring0, g.props.ring1], [...DIALS.meet]);
});

test("A Voice With No Lungs is played through; the market decides how many are aboard", () => {
  for (const [market, line] of [["ren", "Thirty-one aboard"], ["crews", "Nine aboard"]] as const) {
    const { g, p } = at("r_return", "cross", { market });
    assert.equal(waiting(g), market === "ren" ? 31 : 9);
    const { said, stages } = play(g, p);
    assert.deepEqual(stages, ["cross", "tow", "test", "refuse"]);
    has(said, [line, "Nobody touch that line", "It hasn't got one she didn't", "Release—", "Passenger. Where are we going?", "You get to stay."]);
  }
});
test("the platforms are leaps apart, a fall costs little, and only the crossing is light", () => {
  for (let i = 1; i < DOCK.pads.length; i++) {
    const a = DOCK.pads[i - 1], b = DOCK.pads[i], gap = a.z - a.d / 2 - (b.z + b.d / 2);
    assert.ok(gap > 5 && gap < 9, "gap " + gap);
  }
  const { g, p, s } = at("r_return", "cross");
  assert.ok(p.run(20, () => p.follow(), () => g.props.best === 1));
  p.run(0.8, () => { p.mv = [0, 0]; });
  const hp = g.hp;
  g.x = s.x + DOCK.pads[1].x + DOCK.pads[1].w / 2 + 2;
  g.floor = false;
  p.run(6, () => { p.mv = [0, 0]; });
  assert.equal(padAt(g.x - s.x, g.z - s.z), 1, "back on the last sound footing");
  assert.ok(g.hp > 0 && g.hp < hp + 1 && g.phase === "play");
  const fly = (stage: string) => {
    const q = at("r_return", stage);
    q.p.run(1);
    let top = 0;
    q.p.mv = [0, 1];
    q.p.press("dodge");
    q.p.run(1, undefined, () => ((top = Math.max(top, q.g.y - q.s.gy)), false));
    return top;
  };
  assert.ok(fly("cross") > 1.2 && fly("test") < 0.9);
});
test("a pulse is turned by a guard that arrives with it, and there is another way", () => {
  const { g, p } = at("r_return", "refuse");
  const lands = () => g.props.pAt + PULSE.warn + PULSE.fly - g.st;
  // Held up from the start, the first is only stopped.
  p.run(7, () => { p.guard = true; }, () => g.props.pMiss === 1);
  assert.equal(g.props.pMiss, 1);
  assert.equal(g.props.dead0, undefined);
  p.run(8, () => { p.guard = g.props.pAt !== undefined && lands() < 0.12 && lands() > -0.1; }, () => g.props.dead0 !== undefined);
  assert.ok(g.props.dead0, "turned");
  // Somebody who can't get the timing is not kept here: a guard held up is enough after three.
  g.props.pMiss = 3;
  p.run(8, () => { p.guard = true; }, () => g.props.dead1 !== undefined);
  assert.ok(g.props.dead1);
  const b = at("r_return", "refuse");
  b.p.run(1);
  b.g.x = b.s.x + DOCK.breaker.x;
  b.g.z = b.s.z + DOCK.breaker.z + 0.8;
  b.p.run(0.2);
  b.p.press("interact");
  b.p.run(0.4);
  assert.ok(b.g.props.breaker && b.g.props.still2 !== undefined, "the breaker does all of it");
  assert.ok(b.g.save.done.r_return === undefined);
});

const ENDS = [["break", "free", ["Clinic there", "come and see the bridge"]], ["take", "free", ["It's meant to be", "I'm drawing the road"]], ["break", "bind", ["…Like this?"]], ["take", "bind", ["A seventh bell", "It's the same cloth"]]] as const;
test("The Eighth Line ends four ways, and the kettle boils in all of them", () => {
  for (const [crown, people, lines] of ENDS) {
    const { g, p } = at("r_line", "descent", { crown, people, market: "crews" });
    const { said, stages } = play(g, p);
    assert.deepEqual(stages, ["descent", "after"]);
    has(said, ["The kettle's not swinging", ...lines]);
    assert.ok(g.save.done.r_line, crown + people);
    assert.deepEqual([g.save.picks?.crown, g.save.picks?.people], [crown, people], "no new throne decision");
  }
});
test("the city is asked: three proposals, two latches, and a vote that remembers the market", () => {
  for (const market of ["crews", "ren"]) {
    const { g, p } = at("r_line", "inspect", { market, crown: "break", people: "free" });
    const said: string[] = [];
    const done = p.run(300, () => { if (g.sub && said.at(-1) !== g.sub) said.push(g.sub); p.follow(); }, () => g.stage === "descent");
    assert.ok(done, "stuck at " + g.stage + " " + JSON.stringify(g.props));
    has(said.join("\n"), ["It floods", "So could soldiers", "There's no shade", "She's mine", "Bring trees", "Nobody's first choice", market === "crews" ? "One bell a street" : "That's a question?"]);
    if (market === "crews") hasnt(said.join("\n"), ["That's a question?"]);
  }
  const { g, p, s } = at("r_line", "cutoff");
  sunAct(g, { do: "party", open: true });
  const b = joinParty(g, "b", "Bo", null);
  p.run(1);
  [g, b].forEach((q, i) => { q.x = s.x + LATCHES[i].x; q.z = s.z + LATCHES[i].z + 0.8; });
  assert.ok(Math.hypot(LATCHES[0].x - LATCHES[1].x, LATCHES[0].z - LATCHES[1].z) > 20, "far enough apart to be worth splitting up");
  p.run(0.3);
  assert.ok(g.prompt && b.prompt, "each has their own to drop");
});
test("nothing lets go before Tavi's hand closes", () => {
  const { g, p } = at("r_line", "descent");
  assert.ok(p.run(80, () => p.follow(), () => g.props.level !== undefined));
  p.run(1, () => { p.mv = [0, 0]; });
  g.x = standOf("r_line")!.x + LAND.winch.x;
  g.z = standOf("r_line")!.z + LAND.winch.z;
  p.press("interact");
  p.run(0.4);
  assert.equal(g.props.let, undefined, "held");
  assert.ok(g.sub.includes("Not yet"), g.sub);
  p.run(8);
  assert.ok(g.props.fist);
  p.press("interact");
  p.run(0.3);
  assert.ok(g.props.let !== undefined);
  assert.ok(lowered(0).up > 80 && lowered(30).up < 15 && lowered(30).shade === 0 && lowered(0).shade === 1);
  assert.ok(draught(10) > 0.9 && draught(28) < -0.9, "the paper turns round when a carrier goes by");
});

// SUNBOUND's doors: each one opens when somebody presses its button, never by a cut, for anybody
// in the party, from a checkpoint as well, and the guide leads to it.
import test from "node:test";
import assert from "node:assert/strict";
import { DOORWAYS, type Door } from "../src/shared/sunbounddoors.ts";
import { FALL } from "../src/shared/sunboundspire.ts";
import { BELLOWS } from "../src/shared/sunboundplaces.ts";
import { ALL_MISSIONS, emptySave } from "../src/shared/sunboundstory.ts";
import { castWorld, embedded, ground, standOf } from "../src/shared/sunboundworld.ts";
import { joinParty, newSun, sunAct, sunView, type Sun } from "../src/server/sunbound.ts";
import { guide } from "../src/server/sunboundguide.ts";
import { Player } from "../scripts/sunbound-player.ts";

process.env.SPORTLE_TEST = "1";
const none = () => false;
/** Beside one door, with whatever has to be done first done, and nobody about. */
function beside(d: Door) {
  const [mission, stage] = d.at.split("."), g = newSun({ ...emptySave(), all: true }, 5);
  sunAct(g, { do: "test", mission, stage });
  const p = new Player(g);
  p.run(0.2);
  for (const b of BELLOWS) if (d.id === "kdoor") g.props[b.id] = 1;
  if (d.id === "wayout") g.props.landing = 1;
  if (d.id === "blastdoor") (g.props.boom = 0), (g.st = FALL.doors + 0.2);
  // The doors before it.
  for (const o of DOORWAYS) if (o.at === d.at && o.id.startsWith("door") && o.id < d.id) g.props[o.id] = 1;
  const clear = (q: Sun = g) => {
    g.foes = [];
    if (g.goal) g.reveal = null;
    [q.x, q.z, q.y, q.vx, q.vz] = [d.sx, d.sz, d.y - 1.35, 0, 0];
    q.yaw = d.h + Math.PI;
  };
  clear();
  return { g, p, clear };
}

test("the siege yard: with nobody left and everybody outside, the way back in is shown", () => {
  const g = newSun({ ...emptySave(), all: true }, 5);
  sunAct(g, { do: "test", mission: "siege", stage: "yard" });
  const p = new Player(g), z = standOf("siege")!.z + 32;
  p.run(1.5, () => { g.hp = 100; });
  g.props.band = 3;
  p.run(0.5, () => { g.foes = []; g.z = z; g.hp = 100; });
  assert.equal(guide(g)!.t, "Enter the yard");
  assert.ok(p.run(20, () => { g.hp = 100; p.follow(); }, () => g.stage === "vashkar"), "and it goes on from there");
});
test("every door's button is on a wall, in reach of a floor somebody can stand on", () => {
  assert.equal(DOORWAYS.length, 13);
  for (const d of DOORWAYS) {
    const [m, s] = d.at.split(".");
    assert.ok(ALL_MISSIONS.find((q) => q.id === m)?.stages.some((q) => q.id === s), d.at);
    const f = ground(d.sx, d.sz, d.y);
    assert.ok(Math.abs(d.y - 1.35 - f) < 0.3, `${d.id}: the floor is ${(d.y - f).toFixed(2)} below`);
    assert.ok(!embedded(d.sx, d.sz, f + 0.1, 0.3, none), d.id + " is stood in a wall");
    const wall = castWorld([d.sx, d.y, d.sz], [-Math.sin(d.h), 0, Math.cos(d.h)], 6, none).d, plate = Math.hypot(d.x - d.sx, d.z - d.sz);
    assert.ok(wall > plate - 0.1 && wall < plate + 0.25, `${d.id}: button at ${plate.toFixed(2)}, wall at ${wall.toFixed(2)}`);
  }
});

for (const d of DOORWAYS)
  test(`${d.at} ${d.id}: cutting does nothing, the button opens it, a friend's hand too`, () => {
    const { g, p, clear } = beside(d);
    p.run(2.4, () => (clear(), p.chop(0, -1)));
    assert.ok(p.g.swingAt > 0, "nothing was swung");
    assert.ok(!g.props[d.id], "a cut opened it");
    // The blade is still for a breath, and there is a button to press.
    p.run(0.6, () => clear());
    const v = sunView(g);
    assert.equal(v.prompt?.t, d.t);
    assert.equal(v.prompt?.door, true);
    const s = guide(g)!;
    assert.equal(s.k, "act", "the guide says " + s.t);
    assert.ok(Math.hypot(s.at![0] - d.sx, s.at![2] - d.sz) < 0.1, "the guide points elsewhere");
    p.run(1, () => (clear(), p.press("interact")), () => !!g.props[d.id]);
    assert.ok(g.props[d.id], "the button did nothing");
    assert.ok(g.events.some((e) => e.k === "lever"), "no sound of it");

    const two = beside(d);
    two.g.open = true;
    joinParty(two.g, "f1", "Ash", null, two.p.now);
    const ash = two.g.party[1], q = new Player(ash);
    q.now = two.p.now;
    // The host stands off; it is the friend's hand.
    q.run(1, () => (two.clear(ash), (two.g.x = d.sx + Math.sin(d.h) * 4), q.press("interact")), () => !!two.g.props[d.id]);
    assert.ok(two.g.props[d.id], "a friend could not open it");
  });

test("somebody carrying on from a checkpoint at a door gets through it by following the guide", () => {
  for (const at of new Set(DOORWAYS.map((d) => d.at))) {
    const [m, s] = at.split(".");
    // Only where a save can be; the runs through every mission cover the rest.
    if (!ALL_MISSIONS.find((q) => q.id === m)!.stages.find((q) => q.id === s)!.cp) continue;
    const g = newSun({ ...emptySave(m.startsWith("r_") ? "reenacted" : "original"), all: true, at: { m, s, t: 5, d: 0 } }, 5);
    g.level = "story";
    sunAct(g, { do: "continue" });
    const p = new Player(g), first = g.stage, went = () => g.stage !== first || g.mission !== m;
    assert.equal(first, s);
    p.run(200, () => ((g.hp = 100), p.follow()), went);
    assert.ok(went(), at + " held them");
  }
});

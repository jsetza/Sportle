// SUNBOUND's four endings: that each is its own picture, plays by itself and finishes, gives way to
// a player who walks, and says nothing the save doesn't know.
import test from "node:test";
import assert from "node:assert/strict";
import { DAWN, DAWN_START, DAWN_STEPS, endingId } from "../src/shared/sunbounddawn.ts";
import { MISSIONS, emptySave } from "../src/shared/sunboundstory.ts";
import { standOf } from "../src/shared/sunboundworld.ts";
import type { SunView } from "../src/shared/sunbound.ts";
import { newSun, sunAct, sunView } from "../src/server/sunbound.ts";
import { endingOf } from "../src/server/sunboundsaga.ts";
import { dawnShot } from "../src/client/sunbounddawn.ts";
import { lastPicture, lifeOf } from "../src/client/sunboundlives.ts";
import { Player } from "../scripts/sunbound-player.ts";

process.env.SPORTLE_TEST = "1";
const PAIRS = [["break", "free"], ["break", "bind"], ["take", "free"], ["take", "bind"]] as const;
const begin = (crown: string, people: string, done: string[] = [], more: Record<string, string> = {}) => {
  const g = newSun({ ...emptySave(), all: true }, 5);
  sunAct(g, { do: "test", mission: "sovereign", stage: "dawn", done, picks: { crown, people, ...more } });
  return { g, p: new Player(g), at: standOf("sovereign")! };
};
const see = (g: Parameters<typeof sunView>[0]) => sunView(g, 0) as SunView;

test("four endings, four pictures: none of them shares its people with another", () => {
  assert.equal(new Set(PAIRS.map((a) => endingId(...a))).size, 4);
  assert.equal(new Set(PAIRS.map((a) => endingOf(...a)[0])).size, 4);
  const life = lifeOf("sovereign")!,
    seen = new Map<number, string>();
  for (const [crown, people] of PAIRS) {
    const { g } = begin(crown, people),
      e = endingId(crown, people),
      v = see(g);
    let folk = 0;
    for (const st of [0.5, 5, 9, 12, 17])
      life.souls.forEach((s, i) => {
        if (s.when?.({ ...v, st })) {
          folk++;
          assert.ok((seen.get(i) ?? e) === e, "somebody is in two endings");
          seen.set(i, e);
        }
      });
    assert.ok(folk > 20, e + " is empty");
  }
});
test("each plays by itself, walks Ren only as far as it says, and ends", () => {
  for (const [crown, people] of PAIRS) {
    const { g, p, at } = begin(crown, people),
      e = endingId(crown, people),
      [x, z] = DAWN_START[e],
      far = DAWN_STEPS[e].reduce((a, s) => a + s[2], 0);
    p.run(0.2);
    assert.equal(g.drawn, false, "the sword is away");
    assert.ok(Math.hypot(g.x - at.x - x, g.z - at.z - z) < 0.4, e);
    p.run(16, undefined, () => g.st > 15);
    assert.ok(Math.abs(g.z - at.z - z - far) < 0.35 && Math.abs(g.x - at.x - x) < 0.35, `${e}: ${(g.z - at.z - z).toFixed(2)} of ${far}`);
    p.run(12, undefined, () => !!g.save.done.sovereign);
    assert.ok(g.save.done.sovereign, e + " never finishes");
  }
});
test("a player who walks is left alone", () => {
  for (const [crown, people] of PAIRS) {
    const { g, p, at } = begin(crown, people);
    p.run(0.6);
    p.walkTo(at.x - 1.5, at.z - 44);
    p.run(3, () => p.walkTo(at.x - 1.5, at.z - 44));
    p.mv = [0, 0];
    p.run(0.6);
    const [x, z] = [g.x, g.z];
    p.run(8, undefined, () => g.st > 12);
    assert.ok(Math.hypot(g.x - x, g.z - z) < 0.6, endingId(crown, people) + " pulled them about");
  }
});
test("the names and the teacher are remembered at dawn, and Seli only by whoever met them", () => {
  const heard = (done: string[], more: Record<string, string>) => {
    const { g, p } = begin("break", "free", done, more),
      l = new Set<string>();
    p.run(17, () => void l.add(g.sub));
    return [...l].join(" | ");
  };
  const all = MISSIONS.map((m) => m.id);
  assert.match(heard(all, { names: "release", teacher: "spare" }), /SELI.*five lights reach the sea.*ILSABET/s);
  const none = heard([], { names: "keep", teacher: "end" });
  assert.match(none, /A WOMAN.*Aru\. Joren\. Sena/s);
  assert.doesNotMatch(none, /SELI|ILSABET ORRIN/);
});
test("only the new sun takes the view, and only for the cup", () => {
  for (const [crown, people] of PAIRS) {
    const v = see(begin(crown, people).g),
      sun = endingId(crown, people) === "sun";
    assert.equal(dawnShot({ ...v, st: DAWN.insert - 0.1 }), null);
    assert.equal(!!lastPicture({ ...v, st: DAWN.touch }), sun);
  }
  assert.ok(DAWN.bell < DAWN.turn && DAWN.turn < DAWN.touch && DAWN.touch < 18);
});

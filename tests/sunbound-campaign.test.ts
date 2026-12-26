// SUNBOUND from an empty save to all four endings, in campaign order, by input alone,
// with nothing unlocked by hand, and the save written out and read back between missions.
import test from "node:test";
import assert from "node:assert/strict";
import { MISSIONS, emptySave, readSave, unlocked, type Save } from "../src/shared/sunboundstory.ts";
import { CHOICES } from "../src/shared/sunboundwar.ts";
import { newSun, sunAct, sunView } from "../src/server/sunbound.ts";
import { endingOf } from "../src/server/sunboundsaga.ts";
import { Player } from "../scripts/sunbound-player.ts";

const ORDER = MISSIONS.filter((m) => !["lessons", "training"].includes(m.id));
const kept = (g: ReturnType<typeof newSun>) => {
  const raw = sunView(g).save.split("|").slice(1).join("|");
  assert.ok(raw.length < 4000, "the save outgrew its limit: " + raw.length);
  return readSave(raw);
};
/** One mission from a save, with every question answered one way; `reload` leaves and comes back between the last two. */
function play(save: Save, mission: string, answer: (stage: string) => -1 | 1, reload = false) {
  assert.ok(unlocked(save, mission), mission + " is still locked");
  let g = newSun(save, 5);
  sunAct(g, { do: "start", mission });
  g.level = "story";
  let p = new Player(g);
  const cards = new Set<string>();
  for (let i = 0; i < 2; i++) {
    const again = p.run(900, () => { p.answer = answer(g.stage); p.guns = true; p.play(); if (g.phase === "dead" && g.st > 1.4) p.press("interact"); }, () => {
      if (g.card) cards.add(g.card.join("|"));
      return g.phase === "done" || (reload && !i && g.stage === "people");
    });
    assert.ok(again, `${mission} stopped at ${g.stage} ${g.st.toFixed(0)} s, ${g.deaths} deaths: ${g.sub}`);
    if (g.phase === "done") break;
    g = newSun(kept(g), 6);
    sunAct(g, { do: "continue" });
    g.level = "story";
    assert.equal(g.stage, "people");
    p = new Player(g);
  }
  assert.equal(g.phase, "done", mission + " at " + g.stage + ": " + g.sub);
  return { save: kept(g), cards: [...cards] };
}
function campaign(answer: -1 | 1, without: string[] = []) {
  let save: Save = emptySave();
  for (const m of ORDER.filter((q) => !without.includes(q.id) && q.id !== "sovereign")) {
    assert.ok(!save.all);
    save = play(save, m.id, () => answer).save;
  }
  return save;
}
for (const [name, answer, without] of [["the first answer every time", -1, []], ["the second answer every time, and never The Field of Mirrors", 1, ["mirrors"]]] as const)
  test(`the whole campaign in order: ${name}`, () => {
    const save = campaign(answer, [...without]),
      i = answer < 0 ? 0 : 1;
    for (const [id, values] of Object.entries(CHOICES)) if (!["crown", "people"].includes(id)) assert.equal(save.picks?.[id as "oath"], values[i], id);
    assert.equal(!!save.done.mirrors, !without.length);
    // Two of the four endings from each, once straight through and once coming back between the two questions.
    for (const people of [-1, 1] as const) {
      const end = play(save, "sovereign", (s) => (s === "people" ? people : answer), people > 0),
        want = endingOf(CHOICES.crown[i], CHOICES.people[people < 0 ? 0 : 1]);
      assert.ok(end.cards.some((c) => c.includes(want[0])), want[0] + " not shown: " + end.cards.join(" / "));
      assert.equal(end.save.picks?.crown, CHOICES.crown[i]);
      assert.equal(end.save.picks?.people, CHOICES.people[people < 0 ? 0 : 1]);
      assert.ok(ORDER.every((m) => end.save.done[m.id] || without.includes(m.id as never)));
    }
  });

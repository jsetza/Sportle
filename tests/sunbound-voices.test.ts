// Who speaks how, what is shouted in the battle, and how the music follows it. None of it is heard here.
import test from "node:test";
import assert from "node:assert/strict";
import { choir, mannerOf } from "../src/client/sunboundvoice.ts";
import { blockOf, tier } from "../src/client/sunboundscore.ts";
import { BARKS } from "../src/server/sunboundbarks.ts";

test("everybody keeps one voice, and the radio, stage directions and quotation marks are not read out", () => {
  const a = mannerOf("MARO, radio: That is not a harbour light."), b = mannerOf("MARO: It isn't.");
  assert.deepEqual([a.who, a.far, a.words], ["MARO", true, "That is not a harbour light."]);
  assert.deepEqual(a.how, b.how);
  assert.equal(mannerOf("I haven't even seen the well.").who, "REN");
  assert.equal(mannerOf("TAVI: Down! …Up. Go, go.").words, "Down! , Up. Go, go.");
  assert.notDeepEqual(mannerOf("TAVI: x").how, mannerOf("COMMAND: x").how);
  assert.deepEqual(mannerOf("BAKER: x").how, mannerOf("BAKER: y").how);
});
test("only voices on this computer are used, toys never, the best first", () => {
  const v = (name: string, lang = "en-US", localService = true) => ({ name, lang, localService });
  const c = choir([v("Zarvox"), v("Samantha"), v("Daniel (Enhanced)", "en-GB"), v("Google US English", "en-US", false), v("Amelie", "fr-CA"), v("Ava (Premium)"), v("Microsoft David")]);
  assert.deepEqual(c.any.map((q) => q.name), ["Ava (Premium)", "Daniel (Enhanced)", "Microsoft David", "Samantha"]);
  assert.deepEqual(c.low.map((q) => q.name), ["Daniel (Enhanced)", "Microsoft David"]);
  assert.deepEqual(c.high.map((q) => q.name), ["Ava (Premium)", "Samantha"]);
  assert.deepEqual(choir([]).any, []);
});
test("every shout has somebody to shout it and can be read at a glance", () => {
  for (const [k, list] of Object.entries(BARKS)) for (const s of list) assert.ok(/^[A-Z][A-Z' ]+(, radio)?: /.test(s) && s.length < 90, k + ": " + s);
});
test("the music grows with the fight and doesn't stay on one thing", () => {
  assert.deepEqual([0, 0.2, 0.5, 0.7, 0.95].map(tier), [0, 1, 2, 3, 4]);
  for (const l of [2, 4]) assert.ok(new Set([0, 1, 2, 3].map((n) => blockOf(n, l))).size >= 3);
});

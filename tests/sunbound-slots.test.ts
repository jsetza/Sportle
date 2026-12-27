import assert from "node:assert/strict";
import test from "node:test";
import { AFTER, ALL_MISSIONS, CAMPAIGN, ECHO_LINES, MISSIONS, OPENING, afterOf, campaignOf, emptySave, missionOf, readSave, readSlot, routeOf, unlocked, type Save } from "../src/shared/sunboundstory.ts";
import { CHOICES, MORE_CHOICES, SKILLS, BLADES, marksEarned } from "../src/shared/sunboundwar.ts";
import { joinParty, newSun, sunAct, sunView } from "../src/server/sunbound.ts";

const all = (c?: "reenacted"): Save => ({
  ...emptySave(c),
  done: Object.fromEntries(routeOf(c).map((m) => [m.id, { t: 999999, d: 9999 }])),
  at: { m: "sovereign", s: "seals", t: 999999, d: 9999 },
  echoes: Object.keys(ECHO_LINES),
  picks: Object.fromEntries(Object.entries({ ...CHOICES, ...(c ? MORE_CHOICES : {}) }).map(([k, v]) => [k, [...(v as readonly string[])].sort((a, b) => b.length - a.length)[0]])),
  skills: SKILLS.map((s) => s.id).slice(0, 19),
  blade: BLADES.at(-1)!.id,
  taught: true,
  all: true,
});

test("the original nineteen are as they were, and Reenacted has twenty-five", () => {
  assert.equal(CAMPAIGN.length, 19);
  assert.equal(routeOf("original"), CAMPAIGN);
  assert.equal(routeOf("reenacted").length, 25);
  assert.deepEqual(routeOf("reenacted").map((m) => m.id), ["r_drop", "r_shore", "r_crown", ...CAMPAIGN.map((m) => m.id), "r_market", "r_return", "r_line"]);
  assert.equal(new Set(ALL_MISSIONS.map((m) => m.id)).size, ALL_MISSIONS.length);
  for (const m of [...OPENING, ...AFTER]) assert.ok(!MISSIONS.includes(m) && missionOf(m.id) === m);
});
test("a save without a name is the original's, and stays exactly what it was", () => {
  const old = JSON.stringify({ v: 1, done: { ashes: { t: 400, d: 2 } }, at: { m: "horizon", s: "mount", t: 5, d: 0 }, echoes: [], picks: { oath: "return" } });
  assert.deepEqual(readSave(old), JSON.parse(old));
  assert.equal(campaignOf(readSave(old)), "original");
  assert.equal("c" in readSave(old), false);
  // Nothing of the other campaign can be brought in by hand.
  const forged = readSave({ v: 1, done: { ashes: { t: 1, d: 0 }, r_drop: { t: 1, d: 0 } }, at: { m: "r_shore", s: "beach" }, picks: { witness: "public", market: "ren", oath: "claim" } });
  assert.deepEqual([Object.keys(forged.done), forged.at, forged.picks], [["ashes"], null, { oath: "claim" }]);
});
test("a save says which campaign it is, and a slot takes no other", () => {
  const s = { v: 1, c: "reenacted", done: { r_drop: { t: 200, d: 1 } }, at: { m: "r_shore", s: "wall", t: 3, d: 0 }, picks: { witness: "sealed", market: "nobody" } };
  const r = readSave(s);
  assert.equal(r.c, "reenacted");
  assert.deepEqual([r.done.r_drop, r.at?.m, r.at?.s, r.picks], [{ t: 200, d: 1 }, "r_shore", "wall", { witness: "sealed" }]);
  assert.deepEqual(readSlot(s, "original"), emptySave());
  assert.deepEqual(readSlot(s, "reenacted"), r);
  assert.deepEqual(readSlot({ v: 1, done: { ashes: { t: 1, d: 0 } } }, "reenacted"), emptySave("reenacted"));
  // One from a later version is nobody's.
  assert.deepEqual(readSave({ v: 1, c: "third", done: { ashes: { t: 1, d: 0 } } }), emptySave());
});
test("what opens what, on each road", () => {
  const o = emptySave(),
    r = emptySave("reenacted");
  assert.ok(unlocked(o, "ashes") && !unlocked(o, "r_drop") && !unlocked({ ...o, all: true }, "r_shore"));
  assert.ok(unlocked(r, "r_drop") && !unlocked(r, "r_shore") && !unlocked(r, "ashes"));
  // Finishing each opens the next, all the way.
  for (const m of routeOf("reenacted")) {
    assert.ok(unlocked(r, m.id), m.id + " after " + afterOf("reenacted", m.id));
    r.done[m.id] = { t: 1, d: 0 };
  }
  // The toll still opens both ways on.
  const s = emptySave("reenacted");
  s.done.shadow = { t: 1, d: 0 };
  assert.ok(unlocked(s, "mirrors") && unlocked(s, "back"));
  assert.ok(unlocked(emptySave("reenacted"), "lessons") && unlocked(emptySave("reenacted"), "training"));
});
test("the six new missions give no skill points", () => {
  const r = emptySave("reenacted");
  for (const m of [...OPENING, ...AFTER]) r.done[m.id] = { t: 1, d: 0 };
  assert.equal(marksEarned(r), 0);
  r.done.ashes = { t: 1, d: 0 };
  assert.equal(marksEarned(r), 1);
  assert.equal(readSave({ ...r, skills: SKILLS.map((s) => s.id) }).skills?.length, 1);
});
test("the largest save of each kind fits the reader, and both fit one request", () => {
  for (const c of [undefined, "reenacted"] as const) {
    const s = all(c),
      text = JSON.stringify(s);
    assert.ok(text.length < 4000, String(text.length));
    assert.deepEqual(readSave(text), s);
  }
  const ask = JSON.stringify({ role: "display", name: "Sixteen letters!", save: { slots: { original: all(), reenacted: all("reenacted") } } });
  assert.ok(ask.length < 8192, String(ask.length));
});
test("a room holds both slots, and starts the campaign that was chosen", () => {
  const mine = { ...emptySave(), done: { ashes: { t: 5, d: 0 } } };
  const g = newSun({ slots: { original: mine, reenacted: emptySave("reenacted") } }, 1);
  assert.equal(campaignOf(g.save), "original");
  sunAct(g, { do: "start", mission: "r_drop", campaign: "reenacted", save: emptySave("reenacted") });
  assert.deepEqual([g.mission, sunView(g).campaign, g.save.at?.m], ["r_drop", "reenacted", "r_drop"]);
  assert.deepEqual(g.slots.original.done, mine.done);
  // Not with the other's save, and not a mission from the other road.
  assert.throws(() => sunAct(g, { do: "start", mission: "ashes", campaign: "reenacted", save: mine }));
  assert.throws(() => sunAct(g, { do: "start", mission: "r_drop", campaign: "original", save: mine }));
  // A page from before there were two sends neither name.
  sunAct(g, { do: "start", mission: "horizon", save: mine });
  assert.deepEqual([g.mission, sunView(g).campaign], ["horizon", "original"]);
  assert.equal(g.slots.reenacted.at?.m, "r_drop");
});
test("a friend plays the host's campaign from their own slot of it", () => {
  const g = newSun({ slots: { reenacted: emptySave("reenacted") } }, 1);
  sunAct(g, { do: "start", mission: "r_drop", campaign: "reenacted", save: emptySave("reenacted") });
  g.open = true;
  const theirs = { ...emptySave(), done: { ashes: { t: 77, d: 0 } } },
    f = joinParty(g, "f", "Friend", { slots: { original: theirs } });
  assert.equal(campaignOf(f.save), "reenacted");
  assert.deepEqual(f.slots.original.done, theirs.done);
  assert.equal(sunView(f).campaign, "reenacted");
  assert.ok(sunView(f).save.includes('"c":"reenacted"'));
  // The host changes campaign: so does everybody, and nothing crosses over.
  sunAct(g, { do: "start", mission: "ashes", campaign: "original", save: emptySave() });
  assert.deepEqual([campaignOf(f.save), f.save.done], ["original", theirs.done]);
  assert.deepEqual(f.slots.reenacted.done, {});
});

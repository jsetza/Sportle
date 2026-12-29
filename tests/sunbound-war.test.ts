// SUNBOUND, Reenacted: The Hundred-Ship War. The drop, the shore and the capital, played by a script
// that only follows the guide, and each rule of them asked about on its own.
import test from "node:test";
import assert from "node:assert/strict";
import { ALL_MISSIONS, OPENING, emptySave, readSave } from "../src/shared/sunboundstory.ts";
import { MORE_CHOICES } from "../src/shared/sunboundwar.ts";
import { EXTRA, FORTY, LAST_PASS, MOUNTS, SHARD } from "../src/shared/sunboundfleet.ts";
import { shipTally, shipsLeft } from "../src/shared/sunboundoperation.ts";
import { ARMY } from "../src/shared/sunboundarmy.ts";
import { CITIES, PORT, SEVEN } from "../src/shared/sunboundshore.ts";
import { standOf } from "../src/shared/sunboundworld.ts";
import { joinParty, leaveParty, newSun, sunAct, sunView, type Sun } from "../src/server/sunbound.ts";
import { totals } from "../src/server/sunboundbattle.ts";
import { guide } from "../src/server/sunboundguide.ts";
import { Player } from "../scripts/sunbound-player.ts";

process.env.SPORTLE_TEST = "1";
const fresh = () => {
  const g = newSun(emptySave("reenacted"), 5, "reenacted");
  sunAct(g, { do: "start", campaign: "reenacted" });
  return { g, p: new Player(g) };
};
const at = (mission: string, stage: string, more: Record<string, unknown> = {}) => {
  const { g, p } = fresh();
  sunAct(g, { do: "test", mission, stage, ...more });
  return { g, p, s: standOf(mission)! };
};
const heard = (g: Sun, into: string[]) => { if (g.sub && into.at(-1) !== g.sub) into.push(g.sub); };
/** Everybody on the roll, whoever they are and whatever has become of them. */
const everybody = (g: Sun) => totals(g.army!).map((c) => c.fit + c.wounded + c.captured + c.withdrawn + c.lost);
const known = (g: Sun) => assert.deepEqual(everybody(g), [ARMY.side, ARMY.side]);

test("a blank save starts at the gun: no title, no wait, and the first shot is fired at once", () => {
  const { g, p } = fresh();
  assert.deepEqual([g.mission, g.stage, g.phase, !!g.props.mount], ["r_drop", "contact", "play", true]);
  assert.equal(g.save.done.r_drop, undefined);
  let first = -1;
  p.run(1.5, () => p.press("fire"), () => (g.events.some((e) => e.k === "fire" && String(e.t).startsWith("helion")) ? ((first = g.st), true) : false));
  assert.ok(first >= 0 && first < 0.2, "fired after " + first);
  assert.ok(!sunView(g).reveal, "nothing holds the world still");
});
test("the first piece may be hit or missed: a miss marks the canopy and the drop goes on", () => {
  const hit = fresh();
  assert.ok(hit.p.run(20, () => hit.p.follow(), () => hit.g.props.shard > 0), "the guide leads to it");
  assert.equal(hit.g.props.scrape, undefined);
  const missed = fresh();
  assert.ok(missed.p.run(30, undefined, () => missed.g.stage === "screen"), "nobody has to hit anything to go on");
  assert.equal(missed.g.op!.c, 1);
  assert.ok(missed.g.hp > 0 && SHARD.time >= 5);
  // It is a mark, not a wound, and it is still there afterwards.
  assert.equal(readSave(JSON.parse(JSON.stringify(missed.g.save))).at?.o?.c, 1);
});
test("Twelve flies on, or comes down and is still counted: neither ends the run", () => {
  const good = at("r_drop", "screen");
  assert.ok(good.p.run(60, () => good.p.follow(), () => good.g.stage === "breach"));
  assert.equal(good.g.op!.t, 1);
  const bad = at("r_drop", "screen");
  bad.p.run(9 + LAST_PASS + 2);
  assert.deepEqual([bad.g.props.twelve, bad.g.op!.t, bad.g.stage], [2, 2, "screen"]);
  // She is down, not gone: a hundred is still made of the same hundred.
  const a = shipTally({ ...good.g.op!, n: 6, o: 1, p: "yb" }), b = shipTally({ ...bad.g.op!, n: 6, o: 1, p: "yb" }), sum = (t: Record<string, number>) => Object.values(t).reduce((n, v) => n + v, 0);
  assert.equal(sum(a), 100);
  assert.equal(sum(b), 100);
  assert.notDeepEqual(a, b);
  assert.ok(bad.p.run(60, () => bad.p.follow(), () => bad.g.stage === "breach"), "and the way on is still there");
});
test("the twin gun runs hot, shuts, and comes back by itself", () => {
  const { g, p } = at("r_drop", "guns");
  let vented = -1, back = -1;
  p.run(20, () => { if (!g.kit.vent && vented < 0) p.press("fire"); if (g.kit.vent && vented < 0) vented = g.time; if (vented >= 0 && !g.kit.vent && back < 0) back = g.time; });
  assert.ok(vented > 0, "it can be overheated");
  assert.ok(back - vented > 0.5 && back - vented < 6, "shut for " + (back - vented));
});
test("Forty is lost on her own second whatever anybody does, and her people are counted", () => {
  const { g, p } = at("r_drop", "storm"), said: string[] = [];
  let when = -1;
  assert.ok(p.run(90, () => { p.follow(); heard(g, said); if (g.props.fortyAt && when < 0) when = g.props.fly; }, () => g.stage === "guns"));
  assert.ok(Math.abs(when - FORTY.hit) < 0.1, "at " + when);
  assert.ok(said.some((l) => /this is Forty/.test(l)) && said.some((l) => /Five out/.test(l)));
});
test("leaning the wrong way loses the lane, not the ship: the pilot takes the weight", () => {
  const { g, p } = at("r_drop", "storm");
  assert.ok(p.run(120, () => { const gap = g.props.pull - g.props.mark; p.mv = [g.props.help ? (Math.abs(gap) > 0.04 ? Math.sign(gap) : 0) : -Math.sign(gap || 1), 0]; }, () => g.stage === "guns"), "stuck " + JSON.stringify(g.props));
  assert.ok(g.hp > 0);
});
test("guns left alone cost ships, one at a time and never more than two", () => {
  const { g, p } = at("r_drop", "guns");
  const before = shipsLeft({ ...g.op!, n: 6, o: 1, p: "yb" });
  p.run(140);
  assert.equal(g.op!.x, EXTRA.length);
  assert.deepEqual([g.stage, g.phase], ["guns", "dead"], "it waits for the drums, and at the third pass they find Seven");
  sunAct(g, { do: "retry" });
  assert.equal(before - shipsLeft({ ...g.op!, n: 6, o: 1, p: "yb" }), EXTRA.length);
  assert.ok(p.run(90, () => p.follow(), () => g.stage === "land"), "and the way back in is still there");
  assert.equal(g.op!.x, EXTRA.length, "a ship that is gone stays gone");
});
test("from the storm to the open bay is short, the count is not hurried, and the shore is in its lines", () => {
  const { g, p } = at("r_drop", "storm"), said: string[] = [], when: Record<string, number> = {};
  const from = g.time;
  let was = g.props.fly, stage = g.stage, step = 0, most = 0;
  assert.ok(p.run(120, () => {
    p.follow();
    if (g.sub && said.at(-1) !== g.sub) said.push(g.sub), (when[g.sub.slice(0, 11)] = g.time);
    if (g.stage !== stage) step = 0;
    const now = g.stage === "exit" ? was : g.props.fly - was;
    // How suddenly she speeds up or slows down, not how fast she is.
    if (g.stage !== "exit" && g.props.fly < 186) (most = Math.max(most, step ? Math.abs(now - step) : 0)), (step = now), (was = g.props.fly);
    if (g.stage !== stage) (stage = g.stage), (step = 0);
  }, () => g.stage === "exit"), "stuck at " + g.stage);
  assert.ok(g.time - from < 80, "took " + (g.time - from));
  assert.ok(most < 0.008, "the clock jumped by " + most);
  const i = said.findIndex((l) => l.startsWith("MARO: One, two"));
  assert.match(said[i + 1], /^MARO: Five/, "nobody talks over the count");
  assert.ok(when["MARO: Five."] - when["MARO: One, "] > 3, "four lights and a wait");
  p.run(0.1);
  for (const c of g.army!.cos) if (!c.side && c.no !== 7 && c.n && c.front <= 3) assert.ok(Math.hypot(c.dx, c.dz) < 3, "company " + c.no + " is still " + Math.hypot(c.dx, c.dz) + " m short");
});
test("The Drop is played from the first shot to the open hatch, and nothing is won for it", () => {
  const { g, p } = fresh(), said: string[] = [], stages: string[] = [];
  assert.ok(p.run(420, () => { p.follow(); heard(g, said); if (stages.at(-1) !== g.stage) stages.push(g.stage); }, () => g.mission === "r_shore"), "stuck at " + g.stage + " " + JSON.stringify(g.props));
  assert.deepEqual(stages.slice(0, 7), ["contact", "screen", "breach", "storm", "guns", "land", "exit"]);
  assert.ok(g.save.done.r_drop);
  const l = sunView(g);
  assert.deepEqual([g.save.skills ?? [], g.save.blade ?? null, l.kit.has], [[], null, l.kit.has]);
  assert.ok(!/longnoon|noon/.test(JSON.stringify(l.kit.has)), "no gun to keep");
});

for (const first of ["yard", "battery"] as const)
  test(`the port may be taken ${first} first, and the save remembers which`, () => {
    const { g, p, s } = at("r_shore", "port");
    let turned = false;
    // Two steps to one side say which: from there the guide follows.
    assert.ok(p.run(420, () => { if (!turned && !g.foes.some((f) => f.seen && f.s !== "dead" && Math.hypot(f.x - g.x, f.z - g.z) < 7)) { p.walkTo(s.x + (first === "yard" ? -14 : 14), s.z - 18, 1); if (Math.abs(g.x - s.x) > 9.5) turned = true; } else p.follow(); }, () => g.stage === "return"), "stuck " + JSON.stringify(g.props));
    assert.equal(g.op!.p, first === "yard" ? "yb" : "by");
    known(g);
    assert.equal(readSave(JSON.parse(JSON.stringify(g.save))).at?.o?.p, g.op!.p);
  });
test("a hold is interrupted by anybody inside it, and drains only when it is left empty", () => {
  const { g, p, s } = at("r_shore", "return");
  g.x = s.x + PORT.rail.x; g.z = s.z + PORT.rail.z;
  p.run(5);
  const had = g.props.hold;
  assert.ok(had > 3.5, "held " + had);
  // One of theirs walks in: it stops where it is.
  p.run(12, undefined, () => !!g.foes.length);
  const f = g.foes[0];
  assert.ok(f, "they come");
  const held = g.props.hold;
  for (let i = 0; i < 20; i++) { f.x = g.x + 2; f.z = g.z; f.y = g.y; f.s = "stagger"; g.hp = 100; p.run(0.05); }
  assert.ok(g.props.block === f.id && g.props.hold - held < 0.2, "blocked at " + g.props.hold);
  // Everybody goes away: a few seconds' grace, and then it is lost slowly.
  const before = g.props.hold;
  for (let i = 0; i < 80; i++) { g.x = s.x; g.z = s.z - 40; g.hp = 100; p.run(0.05); }
  assert.ok(g.props.hold < before && g.props.hold > before - 2, before + " to " + g.props.hold);
});
test("The Shore is played from the arch to Seven, and all two thousand are accounted for at every step", () => {
  const { g, p } = at("r_shore", "beach"), stages: string[] = [];
  assert.ok(p.run(600, () => { p.follow(); if (stages.at(-1) !== g.stage) stages.push(g.stage), known(g); }, () => g.mission === "r_crown"), "stuck at " + g.stage + " " + JSON.stringify(g.props));
  assert.deepEqual(stages.slice(0, 4), ["beach", "wall", "port", "return"]);
  known(g);
});
test("six cities answer one after another, each once, and only then is the planet theirs", () => {
  const { g, p } = at("r_crown", "claim"), order: number[] = [], bells: string[] = [];
  let early = false;
  assert.ok(p.run(120, () => { p.follow(); }, () => {
    for (const e of g.events) if (e.k === "cue" && /^citybell/.test(String(e.t)) && !bells.includes(String(e.t))) bells.push(String(e.t));
    if (g.props.cities && order.at(-1) !== g.props.cities) order.push(g.props.cities);
    if ((g.props.cities ?? 0) < 6 && g.save.war) early = true;
    return g.stage === "record";
  }), "stuck " + JSON.stringify(g.props));
  assert.deepEqual(order, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(bells, CITIES.map((_, i) => "citybell" + i));
  assert.equal(early, false);
  assert.equal(g.save.war!.o, 1);
  assert.equal(g.save.war!.r, undefined, "the roll is not kept once it is over");
  assert.deepEqual([0, 5].map((i) => g.save.war!.a!.slice(i, i + 5).reduce((a, b) => a + b, 0)), [ARMY.side, ARMY.side]);
  known(g);
});
test("the record may be opened or sealed, and either way Orris stays taken", () => {
  for (const [answer, word] of [[-1, 0], [1, 1]] as const) {
    const { g, p } = at("r_crown", "claim");
    p.answer = answer;
    assert.ok(p.run(260, () => p.follow(), () => g.mission === "ashes" || g.stage === "passage"), "stuck at " + g.stage);
    assert.equal(g.save.picks?.witness, MORE_CHOICES.witness[word]);
    assert.equal(g.save.war!.o, 1);
  }
});
test("The Crown is played from the climb to the fall", () => {
  const { g, p } = at("r_crown", "climb"), stages: string[] = [];
  assert.ok(p.run(900, () => { p.follow(); if (stages.at(-1) !== g.stage) stages.push(g.stage); }, () => g.mission === "ashes"), "stuck at " + g.stage + " " + JSON.stringify(g.props));
  assert.deepEqual(stages.slice(0, 7), ["climb", "bridge", "square", "marshal", "claim", "record", "passage"]);
  assert.ok(["r_crown"].every((m) => g.save.done[m]) && g.save.war);
  assert.ok(p.run(90, () => p.follow(), () => g.stage !== "fall" && g.armed), "the katana is in hand again when the desert is: " + g.stage);
});
test("every part begins again from its own checkpoint with the same ships and the same people", () => {
  for (const m of OPENING) for (const st of m.stages) {
    const { g, p } = at(m.id, st.id);
    p.run(1.2);
    const kept = JSON.parse(JSON.stringify(g.save)), text = JSON.stringify(kept);
    assert.ok(text.length < 4000, m.id + "." + st.id + " " + text.length);
    const again = newSun(readSave(kept), 9, "reenacted");
    sunAct(again, { do: "continue", campaign: "reenacted" });
    const q = new Player(again);
    q.run(0.3);
    if (!kept.at) continue;
    assert.equal(again.mission + "." + again.stage, kept.at.m + "." + kept.at.s);
    // The very first moment is a new day; from the second on it is the same one.
    if (st.id === "contact") continue;
    assert.deepEqual([again.op?.s, again.op?.p, again.op?.x, again.op?.n], [g.op?.s, g.op?.p, g.op?.x, g.op?.n]);
    if (again.army) known(again);
    assert.ok(guide(again) || again.phase !== "play", "a way on at " + st.id);
  }
  assert.ok(ALL_MISSIONS.length > 24);
});
test("falling on the beach costs the stage, and never the count", () => {
  const { g, p } = at("r_shore", "beach");
  p.run(4, () => p.follow());
  g.hp = 0.5;
  assert.ok(p.run(60, undefined, () => g.phase === "dead"), "standing still under fire");
  known(g);
  sunAct(g, { do: "retry" });
  p.run(0.5);
  assert.deepEqual([g.mission, g.phase, g.hp > 50], ["r_shore", "play", true]);
  known(g);
});

// ——— more than one aboard ———
const four = (stage: string, mission = "r_drop") => {
  const { g, p } = at(mission, stage);
  sunAct(g, { do: "party", open: true });
  const all = [p, ...["Bo", "Cy", "Di"].map((n, i) => new Player(joinParty(g, "f" + i, n, null)))];
  /** Everybody thinks, then the world moves once. */
  const run = (secs: number, until?: () => boolean, think: (q: Player) => void = (q) => q.follow()) => p.run(secs, () => { for (const q of all) { think(q); if (q !== p) (q.now = p.now), q.send(); } }, until);
  return { g, all, run };
};
test("four people have four guns, and the needles belong to one of them by name", () => {
  const { g, all, run } = four("screen");
  run(0.5);
  assert.equal(new Set(g.party.map((q) => q.props.mount && [q.x, q.y, q.z].map((v) => v.toFixed(1)).join())).size, 4, "a seat each");
  assert.ok(run(60, () => g.stage === "breach"), "stuck");
  assert.ok(run(90, () => g.stage === "storm"), "stuck in the lock " + JSON.stringify(g.props));
  run(3);
  assert.ok(g.party.some((q) => sunView(q).guide), "somebody is told what to do");
  assert.ok(run(120, () => g.stage === "guns"), "stuck in the storm " + JSON.stringify(g.props));
  assert.ok(all.length === 4);
});
test("every gun sits outside the hull with sky before it, and everybody is inside once she is down", () => {
  for (const m of MOUNTS.slice(1)) assert.ok(Math.abs(m.x) > 3.2 || m.y > SEVEN.deck + 2.8, m.name + " is behind a wall");
  const { g, p, s } = at("r_drop", "land");
  sunAct(g, { do: "party", open: true });
  ["a", "b", "c"].forEach((k) => joinParty(g, k, k, null));
  p.run(120, () => { if (g.stage === "land") p.follow(); }, () => g.stage === "exit" && g.st > 3);
  assert.equal(g.stage, "exit");
  for (const q of g.party) assert.ok(Math.abs(q.x - s.x) < 2.7 && Math.abs(q.y - s.gy - SEVEN.deck) < 0.3, "seat " + q.seat + " is in the bay, not at " + [q.x - s.x, q.y - s.gy]);
});
test("one of four leaving takes only their seat, and somebody joining late is put aboard", () => {
  const { g, run } = four("guns");
  run(1);
  leaveParty(g, "f1");
  assert.equal(g.party.length, 3);
  const late = joinParty(g, "z", "Zed", null);
  run(0.5);
  assert.ok(late.props.mount !== undefined && Math.abs(late.y - g.y) < 6, "aboard");
  assert.ok(run(140, () => g.stage === "land"), "stuck " + JSON.stringify(g.props));
});
test("four on the shore are four on the roll's side, and nobody is counted twice", () => {
  const { g, run } = four("beach", "r_shore");
  assert.ok(run(260, () => g.stage === "wall"), "stuck " + JSON.stringify(g.props));
  known(g);
  const men = g.foes.map((f) => f.man).filter((m) => m !== undefined && m >= 0);
  assert.equal(new Set(men).size, men.length);
});

// ——— the fall, as the second campaign has it ———
const falling = (c?: "reenacted") => {
  const g = newSun(c ? { ...emptySave(c), done: { r_drop: { t: 1, d: 0 }, r_shore: { t: 1, d: 0 }, r_crown: { t: 1, d: 0 } } } : emptySave(), 5, c);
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

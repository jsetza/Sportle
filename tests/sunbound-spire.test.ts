/** Stormspire: what the tower may and may not do to people, whose hands are on the bar, and that it ends once. */
import test from "node:test";
process.env.SPORTLE_TEST = "1";
import assert from "node:assert/strict";
import { emptySave, readSave, type Save } from "../src/shared/sunboundstory.ts";
import { PORT, SHORE, landAt } from "../src/shared/sunboundshore.ts";
import { BASIN, FALL, RAKE, SLED, SPIRE, SPIRE_BOXES, SPIRE_MOST, SUNS, VAULT, handleAt, inVault, marked, readSpire, roofed, sledAt, writeSpire } from "../src/shared/sunboundspire.ts";
import { goneFrom, embedded } from "../src/shared/sunboundworld.ts";
import { guide } from "../src/server/sunboundguide.ts";
import { joinParty, leaveParty, newSun, stepSun, sunAct, sunView, type Sun } from "../src/server/sunbound.ts";
import { announce, bring, gripOf, letGo, shielded, smash } from "../src/server/sunboundspire.ts";
import { countOf } from "../src/shared/sunboundarmy.ts";
import { LENGTH, ledgerOf, roleOf, sevenAt, shipAt, tally } from "../src/shared/sunboundfleet.ts";
import { Player } from "../scripts/sunbound-player.ts";

const T0 = 1_700_000_000_000;
type Rig = { g: Sun; all: Player[]; now: number; n: number };
function rig(stage: string, friends = 0, seed = 3, save: Partial<Save> = {}): Rig {
  const g = newSun({ ...emptySave(), c: "reenacted", all: true, ...save } as Save, seed);
  sunAct(g, { do: "test", campaign: "reenacted", mission: "r_shore", stage });
  g.open = true;
  for (let i = 0; i < friends; i++) joinParty(g, "f" + i, "Friend" + i, null, T0);
  return { g, all: g.party.map((q) => new Player(q)), now: T0, n: 0 };
}
/** Everybody on one clock. `think` returns false for somebody who only stands there. */
function run(r: Rig, seconds: number, think: (p: Player, i: number) => unknown, until?: () => boolean): boolean {
  for (let i = 0; i < seconds * 120; i++) {
    r.now += 1000 / 120;
    r.n++;
    r.all.forEach((p, k) => { p.now = r.now; p.g.viewed = r.now; if ((r.n + k) % 3) return; think(p, k); p.send(); });
    stepSun(r.g, r.now);
    if (until?.()) return true;
  }
  return !until;
}
const idle = (p: Player) => { p.mv = [0, 0]; p.guard = p.sprint = false; };
const put = (q: Sun, x: number, z: number) => { q.x = SHORE.x + x; q.z = SHORE.z + z; q.vx = q.vz = 0; };
const quiet = (g: Sun) => { g.spire!.due = g.spire!.hook = 1e9; g.spire!.m = []; g.props.rest = 0; };

test("the numbers it is saved as can be read back, and nothing else can", () => {
  const m = { clamps: 3, catch: 2, broken: ["awning", "butt"], ships: 2, done: true } as const;
  const back = readSpire(writeSpire({ ...m, broken: [...m.broken] }));
  assert.deepEqual([back.clamps, back.catch, [...back.broken].sort(), back.ships, back.done], [3, 2, ["awning", "butt"], 2, true]);
  assert.ok(writeSpire({ ...m, broken: [...m.broken] }) <= SPIRE_MOST);
});
test("standing where the stripes are, or under a ring, always hurts; walking out of it never does", () => {
  for (const k of ["rake", "suns"] as const) for (const move of [false, true]) {
    const r = rig("spirepush"), g = r.g;
    run(r, 0.3, idle);
    quiet(g);
    put(g, 0, -113.7);
    g.hp = 100;
    const a = announce(g, k === "rake" ? { k, at: g.time, warn: RAKE.warn, run: RAKE.run, p: [-9, -115, 11, -112] } : { k, at: g.time, warn: SUNS.warn, run: SUNS.burst, p: [80, -100, 0, -113.7, 12, -120] });
    assert.ok(a, k);
    run(r, a.warn + a.run + 0.6, (p) => { idle(p); quiet(g); if (move) p.follow(); });
    const l = { x: g.x - SHORE.x, z: g.z - SHORE.z };
    if (move) assert.equal(g.hp, 100, `${k}: whoever followed the mark out is unhurt (${l.x.toFixed(1)}, ${l.z.toFixed(1)})`);
    else assert.ok(g.hp < 85, `${k}: whoever stood still is hurt (${g.hp})`);
  }
});
test("a strip is committed when it is announced: it doesn't follow anybody", () => {
  const r = rig("spirepush"), g = r.g;
  run(r, 0.3, idle);
  quiet(g);
  put(g, 0, -113.7);
  const a = announce(g, { k: "rake", at: g.time, warn: RAKE.warn, run: RAKE.run, p: [-9, -115, 11, -112] })!, was = [...a.p];
  put(g, 0, -120);
  run(r, 2, (p) => { idle(p); quiet(g); });
  assert.deepEqual(a.p, was);
  assert.equal(g.hp, 100);
});
test("real cover stops the eye until it is broken; a roof stops what falls", () => {
  const r = rig("spirepush"), g = r.g;
  run(r, 0.2, idle);
  const box = SPIRE_BOXES.find((b) => b.id?.startsWith("par0"))!;
  assert.ok(box, "there is a parapet");
  put(g, box.x, box.z + 1.4);
  run(r, 0.4, (p) => { idle(p); quiet(g); });
  g.spire!.lo = Math.atan2(g.x - SHORE.x, g.z - SHORE.z + 134);
  assert.ok(shielded(g, { x: g.x, y: g.y, z: g.z }), "behind the parapet");
  smash(g, "par0");
  assert.ok(!g.props.par0, "cracked, not down");
  smash(g, "par0");
  assert.ok(g.props.par0, "down");
  assert.ok(!shielded(g, { x: g.x, y: g.y, z: g.z }), "nothing left to stand behind");
  assert.ok(!embedded(g.x, g.z, g.y, 0.3, goneFrom(g)), "and nobody is left inside the rest of it");
  assert.ok(roofed(0, -108, {}) && !roofed(0, -116, {}), "the viaduct is a roof, the lane beyond it isn’t");
});
test("nothing is aimed at somebody who has only just got up, at the doors, or behind them", () => {
  const r = rig("spirerun"), g = r.g;
  put(g, VAULT.x, VAULT.z);
  run(r, 9, idle, () => g.stage === "spirefall");
  assert.equal(g.hp, 100);
  const s = rig("spirepush"), h = s.g;
  run(s, 2, idle);
  assert.equal(h.spire!.a.filter((a) => a.k !== "hook").length, 0, "a fresh start is left alone");
});
test("an attack nobody could get out of is not made", () => {
  const r = rig("spirepush"), g = r.g;
  run(r, 0.3, idle);
  quiet(g);
  put(g, 0, -113.7);
  assert.equal(announce(g, { k: "rake", at: g.time, warn: 0.5, run: RAKE.run, p: [-9, -115, 11, -112] }), null, "too short a warning");
  assert.ok(announce(g, { k: "rake", at: g.time, warn: RAKE.warn, run: RAKE.run, p: [-9, -115, 11, -112] }));
});
test("one bar, two places, one pair of hands in each; anything that needs hands lets go at once", () => {
  const r = rig("spirepush", 2), g = r.g, [a, b, c] = g.party;
  run(r, 0.4, idle);
  quiet(g);
  const h0 = handleAt(0, 0), h1 = handleAt(0, 1);
  put(a, h0.x, h0.z); put(b, h0.x + 0.1, h0.z + 0.1); put(c, h1.x, h1.z + 0.2);
  run(r, 0.2, (p) => { idle(p); quiet(g); p.press("interact"); });
  const seats = [g.props.grip0, g.props.grip1].filter(Boolean);
  assert.equal(new Set(seats).size, seats.length, "nobody has both");
  assert.equal(seats.length, 2);
  const held = g.party.filter((q) => gripOf(g, q) !== undefined);
  assert.equal(held.length, 2, "and the third has neither");
  const q = held.find((o) => o !== g) ?? held[0], i = gripOf(g, q)!;
  q.stun = 0.4;
  run(r, 0.05, idle);
  assert.notEqual(g.props["grip" + i], q.seat + 1, "a blow takes them off it");
  const other = held.find((o) => o !== q)!;
  letGo(g, other);
  assert.equal(gripOf(g, other), undefined);
  if (other !== g) leaveParty(g, "f" + (other.seat - 1));
  run(r, 0.2, idle);
  assert.ok(![g.props.grip0, g.props.grip1].includes(other === g ? -1 : other.seat + 1));
});
test("it rolls on half a metre at most, and two people are quicker off the mark but no faster than the sled can go", () => {
  const go = (n: number) => {
    const r = rig("spirepush", 1), g = r.g;
    run(r, 0.4, idle);
    g.party.forEach((q, i) => { const h = handleAt(0, i); put(q, h.x, h.z); q.yaw = 0; });
    run(r, 0.05, (p, i) => { idle(p); if (i < n) p.press("interact"); });
    let half = 0;
    run(r, 1.4, (p) => { idle(p); quiet(g); p.faceTo(p.g.x, p.g.z - 10); p.mv = [0, 1]; if (!half && (g.props.sledv ?? 0) > SLED.speed * 0.5) half = r.n; });
    const s = g.props.sled, v = g.props.sledv;
    g.party.forEach((q) => letGo(g, q));
    run(r, 0.6, (p) => { idle(p); quiet(g); });
    return { s, v, half, coast: g.props.sled - s };
  };
  const one = go(1), two = go(2);
  assert.ok(one.s > 1, "it moves: " + one.s);
  assert.ok(two.half < one.half, "two get it going sooner");
  assert.ok(two.v <= SLED.two + 1e-6 && two.s < one.s * 1.7, `distance isn't multiplied by hands (${one.s} / ${two.s})`);
  for (const o of [one, two]) assert.ok(o.coast <= 0.5, "coasts " + o.coast);
});
test("a wipe goes back to the last catch, not to the start", () => {
  const r = rig("spirepush"), g = r.g;
  run(r, 90, (p) => { p.follow(); quiet(g); }, () => (g.props.catch ?? 0) >= 1 && g.props.sled > 11);
  assert.equal(readSpire(g.save.at!.o!.k!).catch, 1);
  g.hp = 0; g.phase = "dead";
  sunAct(g, { do: "retry" });
  run(r, 0.2, idle);
  assert.equal(g.stage, "spirepush");
  assert.equal(g.props.sled, SLED.catches[0]);
  // And so does a player who closed the page.
  const back = newSun(readSave(JSON.parse(JSON.stringify(g.save))), 3);
  sunAct(back, { do: "continue" });
  stepSun(back, r.now + 9);
  assert.equal(back.stage, "spirepush");
  assert.equal(back.props.sled, SLED.catches[0]);
});
test("never more than three machines, and each can be got round", () => {
  const r = rig("spirepush"), g = r.g;
  run(r, 0.3, idle);
  g.spire!.m = [];
  for (let i = 0; i < 6; i++) bring(g, "crab", -8 + i * 3, -110);
  assert.equal(g.spire!.m.length, 3);
});
for (const [friends, level] of [[0, "warrior"], [0, "story"], [1, "warrior"], [2, "warrior"], [3, "warrior"]] as const) test(`it can be finished by ${friends + 1} on ${level}`, () => {
  const r = rig("spirewake", friends, 5), g = r.g;
  g.level = level;
  const seen = new Set<string>();
  const ok = run(r, 420, (p) => {
    seen.add(g.stage);
    if (p.g === g && g.phase === "dead") return void sunAct(g, { do: "retry" });
    const down = g.party.find((q) => q.down && q !== p.g);
    if (down && !p.g.down && !g.spire?.a.some((a) => a.k !== "hook" && marked(a, down.x - SHORE.x, down.z - SHORE.z))) { idle(p); p.walkTo(down.x, down.z, 1); if (p.g.prompt) p.press("interact"); return; }
    p.follow();
  }, () => g.mission === "r_crown");
  assert.ok(ok, `stuck in ${g.stage} ${JSON.stringify(guide(g))} sled ${g.props.sled}`);
  for (const s of ["spirewake", "spirebase", "spirepush", "spirelock", "spirerun", "spirefall"]) assert.ok(seen.has(s), s);
  assert.equal(g.stage, "climb");
});
test("the trigger is one trigger: two presses, a skip or a lost connection come to the same end", () => {
  const r = rig("spirefall", 1), g = r.g, before = g.saves;
  run(r, 1.4, idle);
  assert.ok(g.party.every((q) => inVault(q.x - SHORE.x, q.z - SHORE.z)), "everybody is inside");
  assert.equal(g.props.won, undefined, "nothing is given before it has fallen");
  g.party.forEach((q, i) => put(q, VAULT.trigger.x + i * 0.3, VAULT.trigger.z + 0.8));
  run(r, 0.1, (p) => { idle(p); p.press("interact"); });
  const at = g.props.boom;
  assert.ok(at !== undefined);
  run(r, 0.5, (p) => { idle(p); p.press("interact"); });
  assert.equal(g.props.boom, at, "the second press changes nothing");
  assert.ok(g.saves > before && readSpire(g.save.at!.o!.k!).done, "it is written down at once");
  // The connection drops a moment later: nobody has to do it again, and it hasn't come undone.
  const back = newSun(readSave(JSON.parse(JSON.stringify(g.save))), 9);
  sunAct(back, { do: "continue" });
  stepSun(back, r.now + 9);
  assert.equal(back.stage, "spirefall");
  assert.ok(back.props.fell && back.props.won);
  for (const p of r.all) p.g.press = {};
  // Nobody is let out before it is quiet, and the doors wait for a hand on their button.
  run(r, FALL.won, idle);
  assert.ok(g.props.fell && !g.props.won && !g.props.blastdoor);
  assert.ok(run(r, 20, (p) => p.follow(), () => !!g.props.won), "the doors were never opened");
  assert.ok(sunView(g).spire);
});
test("the sled never stands in anything, all the way along", () => {
  const r = rig("spirepush"), g = r.g;
  for (let s = 0; s <= SLED.run; s += 0.5) for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) {
    const o = sledAt(s);
    assert.ok(!embedded(SHORE.x + o.x + dx * SLED.w * 0.5, SHORE.z + o.z + dz * SLED.d * 0.5, g.y, 0.1, (id) => id === "@spire" || goneFrom(g)(id)), `at ${s} m`);
  }
});
/** Both sides whole, and a hundred ships, whatever has happened to them. */
const counted = (g: Sun) => {
  for (const side of [0, 1] as const) assert.equal(Object.values(countOf(g.army!.fate, side)).reduce((a, b) => a + b, 0), 1000, g.stage + " side " + side);
  assert.equal(Object.values(tally(ledgerOf(g.props, 999), 999)).reduce((a, b) => a + b, 0), 100);
};
const again = (g: Sun, now: number) => { const back = newSun(readSave(JSON.parse(JSON.stringify(g.save))), 21); sunAct(back, { do: "continue" }); stepSun(back, now); return back; };
test("closing the page at any part of it goes on from there, with the same people and something to do", () => {
  for (const order of ["yb", "by"] as const) for (const twelve of [1, 2] as const) for (const stage of ["spirewake", "spirebase", "spirepush", "spirelock", "spirerun", "spirefall"]) {
    const r = rig(stage, 0, 3), g = r.g;
    g.op!.p = order; g.props.twelve = twelve; if (g.op!.t !== undefined) g.op!.t = twelve;
    run(r, 1.2, idle);
    sunAct(g, { do: "test", mission: "r_shore", stage });
    run(r, 0.6, idle);
    counted(g);
    const fate = countOf(again(g, r.now + 9).army!.fate, 0), back = again(g, r.now + 900);
    assert.equal(back.stage, stage);
    assert.equal(back.op!.p, g.op!.p, "which district came first");
    assert.deepEqual(countOf(back.army!.fate, 0), fate, "nobody's fate is thrown for again in " + stage);
    counted(back);
    for (let i = 0; i < 90; i++) stepSun(back, r.now + 9 + i * 9);
    assert.ok(guide(back)?.t !== undefined, "something to do in " + stage);
    assert.equal(back.props.won, undefined);
  }
});
test("whoever is already past it isn't sent back to it, and a save from before it walks in", () => {
  const r = rig("return"), g = r.g;
  run(r, 0.5, idle);
  const old = JSON.parse(JSON.stringify(g.save)) as Save;
  delete old.at!.o!.k;
  const back = newSun(readSave(old), 4);
  sunAct(back, { do: "continue" });
  stepSun(back, r.now + 9);
  assert.equal(back.stage, "return", "the rail first, as it was");
  const done = newSun({ ...emptySave(), c: "reenacted" } as Save, 4);
  sunAct(done, { do: "test", campaign: "reenacted", mission: "r_crown", stage: "climb" });
  stepSun(done, T0);
  const past = again(done, T0 + 9);
  assert.deepEqual([past.mission, past.stage], ["r_crown", "climb"]);
});
test("somebody dropped in the middle of the last shove, somebody who leaves, and somebody who comes late", () => {
  const r = rig("spirelock", 1), g = r.g, b = g.party[1];
  run(r, 0.3, idle);
  g.party.forEach((q, i) => { const h = handleAt(g.props.sled, i); put(q, h.x, h.z); q.yaw = 0; });
  run(r, 0.1, (p) => { idle(p); p.press("interact"); });
  run(r, 0.8, (p) => { idle(p); quiet(g); p.mv = [0, 1]; });
  // Blown off it: the bar is free, and what was pushed is still pushed.
  const had = g.props.seated ?? 0;
  b.hp = 0; b.stun = 1; letGo(g, b);
  run(r, 0.3, (p, i) => { idle(p); quiet(g); if (!i) p.mv = [0, 1]; });
  assert.ok((g.props.seated ?? 0) >= had - 0.6 || g.props.locked, "it doesn't start over: " + had + " to " + g.props.seated);
  leaveParty(g, "f0");
  r.all.length = 1;
  const late = joinParty(g, "late", "Late", null, r.now);
  assert.ok(late, "a door that is still open");
  const c = g.party.at(-1)!;
  r.all.push(new Player(c));
  run(r, 0.5, idle);
  assert.ok(Math.hypot(c.x - g.x, c.z - g.z) < 14, "beside the others, not back at the beach");
  assert.ok(!embedded(c.x, c.z, c.y, 0.2, goneFrom(g)));
  assert.ok(run(r, 90, (p) => { quiet(g); if (g.phase === "dead") sunAct(g, { do: "retry" }); p.follow(); }, () => g.stage === "spirefall"), "and it can be finished: " + g.stage);
});
test("a skip in the middle of it all coming down gives the same end, once", () => {
  const r = rig("spirefall"), g = r.g;
  run(r, 1.2, idle);
  put(g, VAULT.trigger.x, VAULT.trigger.z + 0.8);
  run(r, 0.1, (p) => { idle(p); p.press("interact"); });
  run(r, 3, idle);
  let landed = 0;
  const did = () => { if (g.mission === "r_crown") landed++; };
  run(r, 26, (p) => { if (g.props.won || g.st - g.props.boom < FALL.doors) idle(p); else p.follow(); did(); if (g.reveal) sunAct(g, { do: "skip" }); });
  assert.ok(g.props.fell && g.props.won);
  counted(g);
  // Boarding is asked for, and happens once.
  assert.ok(run(r, 60, (p) => p.follow(), () => g.mission === "r_crown"), "stuck in " + g.stage);
  assert.equal(g.stage, "climb");
  assert.ok(g.save.done.r_shore);
  assert.equal(landed, 0);
});
test("somebody at the bar goes on pushing while they look at something else", () => {
  for (const yaw of [0, -1.4, 2.6]) {
    const r = rig("spirepush"), g = r.g, h = handleAt(0, 0);
    run(r, 0.4, idle);
    put(g, h.x, h.z);
    g.yaw = 0;
    run(r, 0.05, (p) => { idle(p); p.press("interact"); });
    run(r, 2, (p) => { idle(p); quiet(g); p.faceTo(g.x + Math.sin(yaw) * 9, g.z - Math.cos(yaw) * 9); p.mv = [0, 1]; });
    assert.ok(g.props.sled > 1.4, "looking " + yaw + ": " + g.props.sled);
  }
});
test("it stands over the harbour all through the mission, and nothing goes through it: not the train, not a ship", () => {
  // The carrier is 5 m wide and under 6 high, and it comes in between the legs.
  const gap = Math.min(...SPIRE.legs.map(([x]) => Math.abs(x))) - SPIRE.leg / 2 * 1.12;
  assert.ok(gap > 2.8, "between the legs: " + gap);
  assert.equal(PORT.train.x, SPIRE.x);
  // Its lowest edge is 0.4 under the skirt; the carrier's roof is 5 over the ground it runs on.
  const under = BASIN.floor + SPIRE.skirt - 0.4, roof = landAt(0, SPIRE.z) + 0.05 + 5;
  assert.ok(under - roof > 1, "over the roof: " + (under - roof));
  const near = (n: number, p: readonly number[]) => p[1] < SPIRE.high && Math.hypot(p[0] - SPIRE.x, p[2] - SPIRE.z) < 11 + LENGTH[roleOf(n)] / 2;
  for (const flying of [true, false]) for (let t = flying ? 95 : 0; t < (flying ? 200 : 300); t += 0.5) {
    const fly = flying ? t : 999, me = sevenAt(fly), l = ledgerOf({ twelve: 1 }, fly, t);
    assert.ok(!near(7, me.p), "Seven at " + t);
    for (let n = 1; n <= 100; n++) { const s = n === 7 ? null : shipAt(n, fly, t, l, me); assert.ok(!s || s.seen < 0.3 || !near(n, s.p), n + " at " + t); }
  }
});

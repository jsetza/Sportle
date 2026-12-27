/** Stormspire: what the tower may and may not do to people, whose hands are on the bar, and that it ends once. */
import test from "node:test";
process.env.SPORTLE_TEST = "1";
import assert from "node:assert/strict";
import { emptySave, readSave, type Save } from "../src/shared/sunboundstory.ts";
import { SHORE } from "../src/shared/sunboundshore.ts";
import { RAKE, SLED, SPIRE_BOXES, SPIRE_MOST, SUNS, VAULT, handleAt, inVault, marked, readSpire, roofed, sledAt, writeSpire } from "../src/shared/sunboundspire.ts";
import { goneFrom, embedded } from "../src/shared/sunboundworld.ts";
import { guide } from "../src/server/sunboundguide.ts";
import { joinParty, leaveParty, newSun, stepSun, sunAct, sunView, type Sun } from "../src/server/sunbound.ts";
import { announce, bring, gripOf, letGo, shielded, smash } from "../src/server/sunboundspire.ts";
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
for (const [friends, level] of [[0, "warrior"], [0, "story"], [3, "warrior"]] as const) test(`it can be finished by ${friends + 1} on ${level}`, () => {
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
  run(r, 16.4, idle);
  assert.ok(g.props.fell && g.props.won);
  assert.ok(sunView(g).spire);
});
test("the sled never stands in anything, all the way along", () => {
  const r = rig("spirepush"), g = r.g;
  for (let s = 0; s <= SLED.run; s += 0.5) for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) {
    const o = sledAt(s);
    assert.ok(!embedded(SHORE.x + o.x + dx * SLED.w * 0.5, SHORE.z + o.z + dz * SLED.d * 0.5, g.y, 0.1, (id) => id === "@spire" || goneFrom(g)(id)), `at ${s} m`);
  }
});

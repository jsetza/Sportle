// SUNBOUND on the server: input checks, the blade's path, guards, enemies, missions, saves.
import test from "node:test";
import assert from "node:assert/strict";
import {
  BUTTONS, NEUTRAL, TUNING as C, arcPose, bladeFrom, crosses, damageOf, dirOf, guardLine, parseInput, qangle, qbasis, qrot, segmentGap, slerp, sweepBlade, type V3,
} from "../src/shared/sunbound.ts";
import { HEIGHT_GLSL, SITES, TEMPLE, TOLL, WRECK, collide, finaleSpine, ground, height, ridePoint, trailSpine, walled, wayTo, goneFrom } from "../src/shared/sunboundworld.ts";
import { CAMPAIGN, LINES, MISSIONS, checkpointFor, emptySave, readSave, stageOf, unlocked } from "../src/shared/sunboundstory.ts";
import { REGIONS, freed, holderOf, marksLeft, standing } from "../src/shared/sunboundwar.ts";
import { displayJoins, newSun, phoneJoins, phoneLeaves, stepSun, sunAct, sunInput, sunPhone, sunView, type Sun } from "../src/server/sunbound.ts";
import { SPECS, spawn, type Foe } from "../src/server/sunboundstate.ts";
import { startSwing, strikePlayer } from "../src/server/sunboundfight.ts";
import { createSunRoom, joinSun } from "../src/server/rooms.ts";
import { Player } from "../scripts/sunbound-player.ts";

const all = () => ({ ...emptySave(), all: true });
/** An empty stretch of the training floor with the player on it. */
function arena(seed = 1) {
  const g = newSun(all(), seed);
  sunAct(g, { do: "start", mission: "training" });
  g.foes = [];
  const p = new Player(g);
  p.run(1.2);
  g.queue = [];
  return { g, p };
}
const put = (g: Sun, k: Foe["k"], d = 2, o: Partial<Foe> = {}) =>
  spawn(g, k, g.x + Math.sin(g.yaw) * d, g.z - Math.cos(g.yaw) * d, { h: g.yaw + Math.PI, y: g.y, seen: true, notice: 1, s: "circle", next: 1e9, guardAt: 1e9, ...o });
const kinds = (g: Sun) => g.events.map((e) => e.k);

test("input packets: bad, old, stale, future and repeated ones are refused", () => {
  const g = newSun(null, 1),
    now = 1e12;
  const ok = { seq: 1, t: now, mv: [0, 1], look: [0, 0], btn: BUTTONS.map(() => 0), ready: true };
  assert.equal(sunInput(g, "phone", ok, now), true);
  assert.equal(sunInput(g, "phone", ok, now), false, "same sequence");
  for (const bad of [
    { seq: 2.5 }, { seq: -1 }, { t: NaN }, { t: now - 5000 }, { t: now + 5000 }, { q: [0, 0, 0] }, { q: [0, 0, 0, 0] }, { q: [0, 0, 0, "1"] }, { q: [2, 0, 0, 0] }, { mv: [3, 0] }, { mv: "x" },
    { look: [0, Infinity] }, { btn: [1] }, { btn: BUTTONS.map(() => -1) }, { btn: BUTTONS.map(() => 0.5) }, { off: [5, 0, 0] }, { pick: 9 },
    { slash: { id: 1, dx: 0, dy: 0, p: 0.5, k: "slash" } }, { slash: { id: 1, dx: 1, dy: 0, p: 4, k: "slash" } }, { slash: { id: 1, dx: 1, dy: 0, p: 1, k: "nuke" } }, { slash: 7 },
  ])
    assert.equal(sunInput(g, "phone", { ...ok, seq: 9, t: now + 1, ...bad }, now + 1), false, JSON.stringify(bad));
  let taken = 0;
  for (let i = 0; i < 400; i++) if (sunInput(g, "phone", { ...ok, seq: 100 + i, t: now + 10 + i }, now + 10 + i)) taken++;
  assert.ok(taken <= C.rate + 1, "rate limited: " + taken);
  assert.ok(parseInput({ ...ok, slash: { id: 3, dx: 0.6, dy: 0.6, p: 1, k: "slash" } })!.slash!.dx > 0.7, "directions are made unit length");
});
test("quaternion helpers and blade arcs", () => {
  const q = bladeFrom([0, 0, -1], [0, -1, 0]);
  qrot(q, [0, 1, 0]).forEach((v, i) => assert.ok(Math.abs(v - [0, 0, -1][i]) < 1e-9));
  qrot(q, [0, 0, -1]).forEach((v, i) => assert.ok(Math.abs(v - [0, -1, 0][i]) < 1e-9));
  assert.ok(qangle(slerp(NEUTRAL, q, 1), q) < 1e-6);
  assert.ok(Math.abs(Math.hypot(...qbasis([1, 0, 0], [0, 1, 0], [0, 0, 1])) - 1) < 1e-9);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [-0.7, -0.7]]) {
    const a = qrot(arcPose(dx, dy, 0.1), [0, 1, 0]),
      b = qrot(arcPose(dx, dy, 0.9), [0, 1, 0]);
    assert.ok((b[0] - a[0]) * dx + (b[1] - a[1]) * dy > 1.2, "the arc travels the way the slash goes");
    assert.equal(dirOf(dx, dy), dirOf(b[0] - a[0], b[1] - a[1]));
  }
  assert.ok(guardLine(NEUTRAL) !== null);
});
test("swept blade: a fast tip can't pass through a body between ticks", () => {
  const hilt: V3 = [0, 1.4, 0];
  const body: [V3, V3] = [[0, 0.2, -1.4], [0, 1.6, -1.4]];
  // A quarter turn in one tick: neither end pose touches.
  const a: V3 = [1.7, 1.4, 0],
    b: V3 = [-1.7, 1.4, -0.1];
  assert.equal(sweepBlade(hilt, a, hilt, a, ...body, 0.3), null);
  assert.equal(sweepBlade(hilt, b, hilt, b, ...body, 0.3), null);
  assert.ok(sweepBlade(hilt, [1.2, 1.4, -1.3], hilt, [-1.2, 1.4, -1.3], ...body, 0.3));
  assert.ok(segmentGap([0, 0, 0], [1, 0, 0], [0.5, 1, -1], [0.5, 1, 1]).gap - 1 < 1e-9);
});
test("one cut hurts one enemy once, and lands from a keyboard or a phone", () => {
  for (const from of ["tv", "phone"] as const) {
    const { g, p } = arena();
    if (from === "phone") phoneJoins(g, "right");
    const f = put(g, "infantry", 1.9);
    const hits: number[] = [];
    let last = 0,
      seq = 0;
    const packet = (extra = {}) => sunInput(g, from, { seq: from === "tv" ? ++p.seq : ++seq, t: p.now, mv: [0, 0], look: from === "tv" ? p.look : [0, 0], btn: BUTTONS.map(() => 0), ready: true, q: NEUTRAL, ...extra }, p.now);
    const go = (s: number) => {
      for (let i = 0; i < s * 120; i++) {
        p.now += 1000 / 120;
        if (i % 2 === 0) packet();
        stepSun(g, p.now);
        for (const e of g.events) if (e.id > last) { last = e.id; if (e.k === "hit") hits.push(e.p); }
      }
    };
    go(0.3);
    p.now += 1;
    assert.ok(packet({ slash: { id: 1, dx: -1, dy: 0, p: 0.8, k: "slash" } }));
    go(0.6);
    assert.equal(hits.length, 1, from + " hit once");
    assert.ok(f.hp < SPECS.infantry.hp);
    // The same slash sent again (a repeated packet) does nothing.
    packet({ slash: { id: 1, dx: -1, dy: 0, p: 0.8, k: "slash" } });
    go(0.5);
    assert.equal(hits.length, 1);
  }
});
test("every slash direction can reach an enemy in front, tall or low", () => {
  for (const k of ["infantry", "stalker", "sentinel"] as const)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]]) {
      const { g, p } = arena();
      const f = put(g, k, 2.1, { s: "broken", span: 9 });
      p.cut(dx, dy);
      p.run(0.5);
      assert.ok(f.hp < SPECS[k].hp || f.s === "dead", `${k} ${dx},${dy}`);
    }
});
test("an enemy behind or out of reach is not hit", () => {
  const { g, p } = arena();
  const back = put(g, "infantry", -2.2),
    far = put(g, "infantry", 6);
  p.cut(1, 0);
  p.run(0.5);
  assert.equal(back.hp, SPECS.infantry.hp);
  assert.equal(far.hp, SPECS.infantry.hp);
});
test("directional guards: cuts across the blade are stopped, cuts along it land", () => {
  assert.equal(crosses(0, Math.PI / 2), true);
  assert.equal(crosses(0, Math.PI), false);
  for (const [dx, dy, lands] of [[1, 0, true], [0, -1, false]] as const) {
    const { g, p } = arena();
    const f = put(g, "infantry", 1.9, { g: 0 });
    p.cut(dx, dy);
    p.run(0.5);
    assert.equal(f.hp < SPECS.infantry.hp, lands);
    assert.equal(g.events.some((e) => e.k === "block"), !lands);
  }
});
test("damage: speed helps within limits, repeats fade, tiredness and armour matter", () => {
  const d = (c = {}, v = {}) => damageOf({ power: 0.6, kind: "slash", charged: 0, quick: false, repeat: 0, tired: false, ...c }, { armour: 0, open: false, weak: false, reinforced: false, ...v }).damage;
  assert.ok(d({ power: 1 }) > d({ power: 0.1 }) && d({ power: 1 }) < d({ power: 0.1 }) * 2);
  assert.ok(d({ repeat: 3 }) < d() * 0.5);
  assert.ok(d({ tired: true }) < d() * 0.5);
  assert.ok(d({}, { reinforced: true }) < d() * 0.2);
  assert.ok(d({ charged: 1 }) > d() * 1.5 && d({ quick: true }) > d() * 1.4 && d({}, { open: true }) > d());
});
test("shaking does not win: frantic same-line cuts do far less than varied ones", () => {
  const total = (pick: (i: number) => [number, number], gap: number) => {
    const { g, p } = arena();
    const f = put(g, "sentinel", 2);
    const start = f.hp;
    for (let i = 0; i * gap < 4; i++) {
      const [x, y] = pick(i);
      p.cut(x, y, 1);
      p.run(gap);
      f.poise = 0;
      if (f.s === "stagger") f.s = "circle";
    }
    return start - f.hp;
  };
  const shake = total((i) => [i % 2 ? 1 : -1, 0], 0.1),
    skill = total((i) => ([[1, 0], [0, -1], [1, 1], [-1, 1]] as [number, number][])[i % 4], 0.5);
  assert.ok(skill > shake * 1.6, `skill ${skill} shake ${shake}`);
});
test("Vector Armor hardens on the line it was hit, and gives way to another", () => {
  const { g, p } = arena();
  const f = put(g, "sentinel", 2);
  const cut = (x: number, y: number) => {
    const before = f.hp;
    f.s = "circle";
    p.cut(x, y);
    p.run(0.55);
    return before - f.hp;
  };
  const first = cut(1, 0),
    second = cut(-1, 0),
    third = cut(0, -1);
  assert.ok(second < first * 0.25, `${first} ${second}`);
  assert.ok(third > first * 0.7, `${third}`);
});
test("guard, parry, wrong line, guard break and dodge", () => {
  const blow = (name: string, setup: (g: Sun, p: Player) => void) => {
    const { g, p } = arena();
    g.mission = "ashes"; // damage counts outside the training ground
    const f = put(g, "duelist", 2);
    setup(g, p);
    const a = SPECS.duelist.attacks.find((q) => q.name === name) ?? SPECS.guardian.attacks[0];
    const r = strikePlayer(g, f, a);
    return { r, g, f };
  };
  const guard = (upright: boolean, held: number) => (g: Sun, p: Player) => {
    g.props.upright = upright ? 1 : 0;
    g.mission = "training";
    p.guard = true;
    p.run(held);
    assert.equal(g.guard, true);
    g.mission = "ashes";
  };
  let b = blow("fall", guard(false, 0.1));
  assert.equal(b.r, "parry");
  assert.ok(["stagger", "broken"].includes(b.f.s), "a parry opens the attacker");
  assert.equal(b.g.hp, 100);
  b = blow("fall", guard(false, 0.8));
  assert.equal(b.r, "block");
  assert.equal(b.g.hp, 100);
  assert.ok(b.g.sta < 90);
  b = blow("fall", guard(true, 0.1));
  assert.equal(b.r, "block");
  assert.ok(b.g.hp < 100, "the wrong line only softens it");
  b = blow("fall", (g, p) => (guard(false, 0.8)(g, p), (g.sta = 5)));
  assert.equal(b.r, "hurt");
  assert.ok(b.g.stun > 0 && kinds(b.g).includes("break"));
  b = blow("fall", () => {});
  assert.equal(b.r, "hurt");
  assert.ok(b.g.hp < 85);
  b = blow("slam", guard(false, 0.1));
  assert.equal(b.r, "hurt", "a red blow can't be guarded");
  b = blow("slam", (g, p) => {
    p.mv = [1, 0];
    p.press("dodge");
    p.run(0.06);
  });
  assert.equal(b.r, "miss");
  // Cutting across an incoming blade as it lands is a clash.
  b = blow("fall", (_g, p) => {
    p.cut(1, 0);
    p.run(0.05);
  });
  assert.equal(b.r, "parry");
});
test("focus builds while held steady and the next cut spends it", () => {
  const { g, p } = arena();
  p.still = true;
  p.run(C.focusTime + 0.2);
  assert.equal(g.focus, 1);
  const f = put(g, "infantry", 1.9);
  p.still = false;
  p.cut(1, 0);
  p.run(0.4);
  assert.ok(SPECS.infantry.hp - f.hp > 30);
  assert.ok(g.focus < 0.2);
});
test("disciplines cost stamina, cool down, and do what they say", () => {
  const { g, p } = arena();
  const f = put(g, "infantry", 3);
  const use = (n: number) => {
    p.send({ pick: n });
    p.now++;
    p.press("ability");
    p.run(0.1);
  };
  use(1);
  assert.ok(g.slow > 4 && g.sta < 80 && g.cool[0] > 0);
  const left = g.slow;
  use(1);
  assert.ok(g.slow < left, "still cooling down");
  g.sta = 100;
  use(3);
  assert.ok(["stagger", "broken"].includes(f.s) && Math.hypot(f.x - g.x, f.z - g.z) > 3.5);
  g.sta = 100;
  const x = g.x,
    z = g.z;
  use(2);
  p.run(0.3);
  assert.ok(Math.hypot(g.x - x, g.z - z) > 1);
});
test("enemies notice, attack, hurt and can be beaten", () => {
  const { g, p } = arena();
  g.mission = "ashes";
  g.stage = "none";
  const f = put(g, "infantry", 9, { seen: false, notice: 0, s: "patrol", next: 0, guardAt: 0 });
  p.run(12);
  assert.equal(f.seen, true);
  assert.ok(g.hp < 100, "standing still gets you hurt");
  g.hp = 100;
  p.run(20, () => p.fight(), () => f.s === "dead" || !g.foes.includes(f));
  assert.ok(f.hp <= 0);
});
test("only one enemy attacks at a time in a small group", () => {
  const { g, p } = arena();
  g.mission = "ashes";
  g.stage = "none";
  for (const d of [3, 4, 5]) put(g, "infantry", d, { next: 0 });
  let most = 0;
  p.run(14, undefined, () => {
    g.hp = 100;
    most = Math.max(most, g.foes.filter((f) => f.s === "wind" || f.s === "strike").length);
    return false;
  });
  assert.equal(most, 1);
});
test("moving the sword never turns the view; looking does, once per amount", () => {
  const { g, p } = arena();
  phoneJoins(g, "right");
  const yaw = g.yaw;
  for (let i = 0; i < 120; i++) {
    p.now += 9;
    sunInput(g, "phone", { seq: i + 1, t: p.now, mv: [0, 0], look: [0, 0], btn: BUTTONS.map(() => 0), ready: true, q: arcPose(1, 0, (i % 20) / 20), slash: i % 40 === 0 ? { id: i + 1, dx: 1, dy: 0, p: 1, k: "slash" } : undefined }, p.now);
    stepSun(g, p.now);
  }
  assert.equal(g.yaw, yaw);
  p.look = [p.look[0] + 0.5, 0];
  p.send();
  p.now++;
  p.send();
  assert.ok(Math.abs(g.yaw - yaw - 0.5) < 1e-9);
});
test("the drawn blade follows the phone between attacks", () => {
  const { g, p } = arena();
  phoneJoins(g, "right");
  const want = bladeFrom([0.7, 0.6, -0.3], [0.2, -0.4, -0.8]);
  for (let i = 0; i < 40; i++) {
    p.now += 9;
    sunInput(g, "phone", { seq: i + 1, t: p.now, mv: [0, 0], look: [0, 0], btn: BUTTONS.map(() => 0), ready: true, q: want }, p.now);
    stepSun(g, p.now);
  }
  assert.ok(qangle(g.bq, want) < 0.03);
  assert.equal(sunView(g, p.now).input, "phone");
});
test("a phone that drops out pauses the fight and picks it up again", () => {
  const { g, p } = arena();
  const r = phoneJoins(g, "left");
  assert.equal(g.hand, -1);
  assert.equal(r.seq, -1);
  const send = (seq: number, btn = BUTTONS.map(() => 0)) => sunInput(g, "phone", { seq, t: p.now, mv: [0, 0], look: [0, 0], btn, ready: true, q: NEUTRAL }, p.now);
  g.phone.seen = p.now;
  send(1);
  g.phone.seen = p.now;
  const step = (s: number) => {
    for (let i = 0; i < s * 120; i++) stepSun(g, (p.now += 1000 / 120));
  };
  step(1);
  assert.equal(g.paused, false);
  // It says goodbye: its screen locked, or its page was shut.
  phoneLeaves(g, p.now);
  assert.equal(g.paused && g.lost, true, "the game waits at once");
  assert.equal(send(2), false, "and nothing it sent just before wakes it");
  assert.equal(phoneJoins(g, "left").seq, 1, "a reload carries the sequence on");
  p.now += 5;
  assert.equal(send(2, BUTTONS.map(() => 4)), true);
  assert.equal(g.paused, false, "back in the fight");
  assert.deepEqual(Object.values(g.press).filter(Boolean), [], "old presses are not replayed");
  // Or it says nothing and just goes quiet.
  g.phone.seen = p.now;
  step(C.timeout / 1000 - 0.2);
  assert.equal(g.paused, false);
  step(0.4);
  assert.equal(g.paused && g.lost, true);
  assert.ok(!g.phone.ready);
  // Whoever has their hands on the keys plays on. So does everyone, when friends are there.
  sunAct(g, { do: "resume" });
  Object.assign(g.phone, { seen: p.now, ready: true });
  g.lastKeys = g.time;
  g.tv.seen = p.now;
  phoneLeaves(g, p.now);
  assert.equal(g.paused, false);
  step(1);
  assert.equal(g.paused, false, "and it is not missed twice");
  phoneLeaves(g, p.now);
  assert.equal(g.paused, false);
  // Put away between missions, nobody waits for it.
  Object.assign(g.phone, { seen: p.now, ready: true });
  sunAct(g, { do: "menu" });
  phoneLeaves(g, p.now);
  sunAct(g, { do: "start", mission: "training" });
  g.lastKeys = -99;
  step(1);
  assert.equal(g.paused, false);
});
test("the display's page can reload mid-mission and carry on", () => {
  const { g, p } = arena();
  const r = displayJoins(g);
  assert.equal(r.seq, p.seq);
  const fresh = new Player(g);
  fresh.now = p.now + 10;
  fresh.seq = r.seq;
  const yaw = g.yaw;
  fresh.look = [40, 3];
  assert.equal(fresh.send(), true);
  assert.equal(g.yaw, yaw, "the first look total is a starting point, not a turn");
});
test("walls hold, floors carry, and the desert is solid", () => {
  const at = { x: 2.4, z: 0 };
  collide(at, WRECK.y, 0.36, goneFrom({ mission: "ashes", stage: "cut", props: { cut0: 1, cut1: 1, cut2: 1 } }));
  assert.ok(at.x < 2.3, "the hull stops you");
  const o = { x: 0, z: 1.3 };
  collide(o, WRECK.y, 0.36, () => false);
  assert.ok(Math.abs(o.z - 1.2) > 0.5, "an uncut obstruction stops you");
  assert.equal(ground(TEMPLE.x, TEMPLE.z, TEMPLE.y), TEMPLE.y);
  assert.ok(ground(TEMPLE.x, TEMPLE.z, TEMPLE.y - 3) < TEMPLE.y, "floors only count from above");
  for (const s of SITES) assert.ok(HEIGHT_GLSL.includes(String(s.x)));
  assert.ok(Number.isFinite(height(-5e4, 3e4)));
});
test("the Sahrakai's body keeps its length and passes under the temple's edge", () => {
  for (const t of [0, 6, 12, 22, 25, 30]) {
    const s = finaleSpine(t);
    assert.equal(s.length, 17);
    for (let i = 1; i < s.length; i++) {
      const d = Math.hypot(...s[i].map((v, k) => v - s[i - 1][k]));
      assert.ok(d > 5 && d < 15.5, `t ${t} joint ${i} ${d}`);
    }
  }
  const up = finaleSpine(23.6)[0];
  assert.ok(up[1] - height(up[0], up[2]) > 25, "it rises over the wreck");
  assert.equal(trailSpine([[0, 0, 0]]).length, 17);
  const a = ridePoint(100),
    b = ridePoint(101);
  assert.ok(Math.abs(Math.hypot(a.x - b.x, a.z - b.z) - 1) < 0.03);
});
test("missions: words, checkpoints and unlocking hang together", () => {
  for (const m of MISSIONS) {
    assert.equal(m.stages[0].cp, true);
    assert.equal(checkpointFor(m.id, m.stages.at(-1)!.id) !== "", true);
  }
  assert.equal(checkpointFor("ashes", "blade"), "fall");
  assert.equal(checkpointFor("ashes", "swallow"), "boss");
  assert.ok(Object.values(LINES).flat().every(([, s]) => s.length < 110));
  const s = emptySave();
  assert.deepEqual(CAMPAIGN.map((m) => unlocked(s, m.id)), CAMPAIGN.map((_, i) => i === 0));
  s.done.ashes = { t: 1, d: 0 };
  assert.deepEqual(CAMPAIGN.map((m) => unlocked(s, m.id)), CAMPAIGN.map((_, i) => i < 2));
  const g = newSun(null, 1);
  assert.throws(() => sunAct(g, { do: "start", mission: "back" }), /before this one/);
  assert.throws(() => sunAct(g, { do: "continue" }), /No checkpoint/);
  assert.throws(() => sunAct(g, { do: "nope" }), /Unknown/);
  assert.ok(stageOf("ashes", "boss"));
});
test("saves from the browser are checked piece by piece", () => {
  assert.deepEqual(readSave("not json"), emptySave());
  assert.deepEqual(readSave({ v: 2, done: { ashes: { t: 1 } } }), emptySave());
  const s = readSave(JSON.stringify({ v: 1, done: { ashes: { t: -5, d: "x" }, cheat: { t: 1 } }, at: { m: "ashes", s: "blade", t: 12, d: 1 }, echoes: ["helm", "helm", 7, "nope"], extra: 1 }));
  assert.deepEqual(s, { v: 1, done: { ashes: { t: 0, d: 0 } }, at: { m: "ashes", s: "fall", t: 12, d: 1 }, echoes: ["helm"] });
  assert.equal(readSave({ v: 1, at: { m: "ashes", s: "zzz" } }).at, null);
  assert.deepEqual(readSave("x".repeat(5000)), emptySave());
});
/** Play a mission to its end through the input path. */
function playThrough(mission: string, seconds: number, seed = 5) {
  const g = newSun(all(), seed);
  sunAct(g, { do: "start", mission });
  const p = new Player(g);
  const seen: string[] = [];
  p.run(seconds, () => p.play(), () => {
    if (seen.at(-1) !== g.stage) seen.push(g.stage);
    return g.phase !== "play";
  });
  return { g, p, seen };
}
for (const [m, s] of [["ashes", 420], ["horizon", 160], ["master", 240], ["shadow", 260], ["back", 320], ["banners", 400]] as const)
  test(`${m}: every stage can be played through to the end by input alone`, () => {
    const { g, seen } = playThrough(m, s);
    assert.equal(g.phase, "done", `${g.stage} ${g.sub}`);
    assert.deepEqual(seen, MISSIONS.find((q) => q.id === m)!.stages.map((q) => q.id));
    const save = readSave(sunView(g).save.split("|").slice(1).join("|"));
    assert.ok(save.done[m].t > 30);
    assert.equal(save.at, null);
  });
test("the first lessons can be finished, and any of them skipped", () => {
  const { g, seen } = playThrough("lessons", 160);
  assert.equal(g.phase, "done", g.stage + " " + g.sub);
  assert.deepEqual(seen, MISSIONS.find((q) => q.id === "lessons")!.stages.map((q) => q.id));
  assert.equal(g.save.taught, true);
  const h = newSun(null, 2);
  sunAct(h, { do: "start", mission: "lessons" });
  const p = new Player(h);
  p.run(1);
  const first = h.stage;
  sunAct(h, { do: "skip" });
  p.run(0.2);
  assert.notEqual(h.stage, first);
});
test("skills, blades and picks in a save are limited to what was earned", () => {
  const cheat = { v: 1, done: { ashes: { t: 1, d: 0 } }, at: null, echoes: [], skills: ["riposte", "riposte", "breath", "sandstep", "nope"], blade: "breaker", picks: { oath: "steal", water: "caravan", other: "x" } };
  const s = readSave(cheat);
  assert.deepEqual(s.skills, ["riposte"], "one mission, one skill");
  assert.equal(s.blade, undefined, "a blade that was never won");
  assert.deepEqual(s.picks, { water: "caravan" });
  const more = readSave({ ...cheat, done: { ...cheat.done, banners: { t: 1, d: 0 } }, picks: { oath: "claim" } });
  assert.deepEqual(more.skills, ["riposte", "breath", "sandstep"]);
  assert.equal(more.blade, "breaker");
  assert.equal(marksLeft(more), 0);
  assert.equal(holderOf(emptySave(), REGIONS[0]), "throne");
  assert.equal(freed(more), 2);
  assert.equal(standing(more).thalari, -1);
});
test("difficulty changes what a blow costs, never whether it can be stopped", () => {
  const loss = (level: string) => {
    const { g } = arena(4);
    sunAct(g, { do: "options", level });
    strikePlayer(g, put(g, "infantry", 1.6), SPECS.infantry.attacks[0]);
    return 100 - g.hp;
  };
  const [a, b, c] = ["story", "warrior", "master"].map(loss);
  assert.ok(a > 0 && a < b && b < c, [a, b, c].join(" "));
  const { g } = arena(5);
  sunAct(g, { do: "options", level: "story" });
  sunAct(g, { do: "options", level: "godlike" });
  assert.equal(g.level, "story", "an unknown level is ignored");
});
test("an unseen cut from behind is worth three, and one fells the castellan", () => {
  const behind = (seen: boolean) => {
    const { g, p } = arena(6);
    const f = put(g, "castellan", 1.6, { h: g.yaw, seen, notice: seen ? 1 : 0, s: seen ? "circle" : "patrol", route: [] });
    const was = f.hp;
    p.cut(-1, 0, 0.9);
    p.run(0.5);
    return { lost: was - f.hp, dead: f.s === "dead" };
  };
  const quiet = behind(false),
    loud = behind(true);
  assert.ok(quiet.dead, "one cut: " + quiet.lost);
  assert.ok(loud.lost > 0 && !loud.dead, "but not once he has seen you: " + loud.lost);
});
test("swinging without a pause is answered; the same cuts with a breath between them land", () => {
  const fight = (gap: number) => {
    const { g, p } = arena(8);
    const f = put(g, "nahl", 1.7, { hp: 1e6 });
    const was = f.hp;
    let turned = 0;
    for (let i = 0; i < 8; i++) {
      f.g = null;
      f.s = "circle";
      // Held within reach: left alone she simply steps out of it.
      f.x = g.x + Math.sin(g.yaw) * 1.7;
      f.z = g.z - Math.cos(g.yaw) * 1.7;
      g.sta = 100;
      p.cut(Math.cos(i * 1.9), Math.sin(i * 1.9), 0.8);
      p.run(gap);
      if (!g.cuts.length) turned++;
    }
    return { turned, lost: was - f.hp };
  };
  const hasty = fight(0.42),
    patient = fight(0.62);
  assert.ok(hasty.turned > 0, "a flurry is turned aside");
  assert.equal(patient.turned, 0);
  assert.ok(patient.lost > hasty.lost);
});
test("the castellan can be reached and felled without raising the alarm", () => {
  const g = newSun({ ...all(), at: { m: "shadow", s: "mark", t: 0, d: 0 } }, 3);
  sunAct(g, { do: "continue" });
  const p = new Player(g),
    of = (k: string) => g.foes.find((f) => f.k === k && f.s !== "dead");
  // The checkpoint is a safe place to stand and think.
  p.run(20);
  assert.equal(Math.max(...g.foes.map((f) => f.notice)), 0);
  let step = 0,
    cutAt = -9;
  const go = (x: number, y: number, z: number, near: number) => {
    const [a, b] = wayTo(g.x, g.y, g.z, x, y, z);
    p.walkTo(a, b, 0.3);
    p.sprint = false;
    if (Math.hypot(g.x - x, g.z - z) > near) return false;
    p.mv = [0, 0];
    return true;
  };
  const strike = (f: Foe) => {
    const d = Math.hypot(f.x - g.x, f.z - g.z);
    if (d > 2.2 || Math.abs(f.y - g.y) > 0.6) return void go(f.x, f.y, f.z, 1.3);
    p.faceTo(f.x, f.z);
    p.mv = d > 1.5 ? [0, 1] : [0, 0];
    if (d < 1.9 && g.time - cutAt > 1) p.cut(-1, 0, 0.9), (cutAt = g.time);
  };
  p.run(160, () => {
    const guard = of("infantry"),
      eye = of("marksman"),
      dray = of("castellan");
    p.mv = [0, 0];
    if (!dray) return;
    // The patrol first, from behind, as it turns at the gate.
    if (step === 0 && guard && guard.z - TOLL.z > 17 && Math.sin(guard.h) < -0.4) step = 1;
    else if (step === 1) guard ? strike(guard) : (step = 2);
    else if (step === 2 && g.time - cutAt > 1.2) p.press("sheathe"), (step = 3);
    else if (step === 3 && go(TOLL.x - 1.5, TOLL.y, TOLL.z + 1, 0.8)) step = 4;
    // Then wait until the lookout and the castellan both have their backs to the ramp.
    else if (step === 4 && Math.sin(dray.h) < -0.5 && dray.x - TOLL.x < 3 && dray.x - TOLL.x > -3 && Math.sin(eye!.h) < -0.35) step = 5;
    else if (step === 5) strike(dray);
  }, () => g.stage !== "mark" || g.phase !== "play" || !!g.props.alarm);
  assert.equal(g.props.alarm ?? 0, 0, "nobody blew the horn");
  assert.equal(g.stage, "ledger");
  assert.equal(g.props.silent, 2);
});
test("walls hide you, and paths go round them", () => {
  assert.ok(walled(TOLL.x + 50, TOLL.y + 1.6, TOLL.z - 15, TOLL.x + 10, TOLL.y + 1.6, TOLL.z - 15, () => false), "the east wall stands between");
  assert.ok(!walled(TOLL.x + 40, TOLL.y + 1.6, TOLL.z + 5.5, TOLL.x + 26, TOLL.y + 1.6, TOLL.z + 5.5, () => false), "the gap in it does not");
});
test("a choice is cut twice: once to pick, once to swear", () => {
  const g = newSun(all(), 7);
  g.save.at = { m: "master", s: "oath", t: 0, d: 0 };
  sunAct(g, { do: "continue" });
  const p = new Player(g);
  p.run(1.8);
  assert.ok(!g.choice && g.sub, "what is said first is heard first");
  p.run(12, undefined, () => !!g.choice);
  assert.ok(g.choice);
  p.cut(1, 0);
  p.run(1);
  assert.equal(sunView(g).choice?.on, 1);
  p.cut(-1, 0);
  p.run(1);
  assert.equal(sunView(g).choice?.on, -1, "changing your mind costs nothing");
  assert.equal(g.save.picks?.oath, undefined);
  p.cut(-1, 0);
  p.run(1);
  assert.equal(g.save.picks?.oath, "return");
  p.run(16, undefined, () => g.phase === "done");
  assert.equal(g.phase, "done");
});
test("a hurried answer picks at once, and never swears by accident", () => {
  const ask = () => {
    const g = newSun(all(), 7);
    g.save.at = { m: "master", s: "oath", t: 0, d: 0 };
    sunAct(g, { do: "continue" });
    const p = new Player(g);
    p.run(12, undefined, () => !!g.choice);
    return { g, p };
  };
  // Still cutting from the fight when the question comes, and going on cutting.
  const { g, p } = ask();
  for (let i = 0; i < 12; i++) p.cut(1, 0), p.run(0.25);
  assert.equal(g.choice?.on, 1, "picked");
  assert.ok(!g.choice?.sworn && !g.save.picks?.oath, "and not sworn");
  p.run(0.5);
  p.cut(1, 0);
  p.run(1);
  assert.equal(g.save.picks?.oath, "claim");
  // A key pressed straight after another is a change of mind.
  const k = ask();
  k.p.run(2);
  k.p.cut(1, 0);
  k.p.run(0.15);
  k.p.cut(-1, 0);
  k.p.run(0.05);
  assert.equal(k.g.choice?.on, -1);
  // From a phone: a soft wind-up one way, then the cut the other way. The cut is the answer.
  const w = ask().g;
  let now = 1_700_000_500_000,
    seq = 0;
  const phone = (s: number, slash?: object) => {
    for (let i = 0; i < s * 120; i++) {
      now += 1000 / 120;
      if (i % 2 === 0) sunInput(w, "phone", { seq: ++seq, t: now, mv: [0, 0], look: [0, 0], btn: BUTTONS.map(() => 0), ready: true, q: NEUTRAL, ...(slash ? { slash } : {}) }, now);
      stepSun(w, now);
    }
  };
  w.lastKeys = -99;
  phone(2);
  phone(0.2, { id: 1, dx: 1, dy: 0, p: 0.2, k: "slash" });
  assert.equal(w.choice?.on, 1);
  phone(0.15, { id: 2, dx: -1, dy: 0, p: 0.7, k: "slash" });
  assert.equal(w.choice?.on, -1);
  // And the hand coming back softly doesn't undo it.
  phone(0.1, { id: 3, dx: 1, dy: 0, p: 0.3, k: "slash" });
  assert.equal(w.choice?.on, -1);
});
test("the phone says how long its messages take, and nonsense is refused quietly", () => {
  const base = { seq: 1, t: 1, mv: [0, 0], look: [0, 0], btn: BUTTONS.map(() => 0) };
  assert.equal(parseInput({ ...base, lag: 48 })!.lag, 48);
  assert.equal(parseInput({ ...base, lag: -4 })!.lag, 0);
  assert.equal(parseInput({ ...base, lag: "x" })!.lag, 0);
  assert.equal(parseInput(base)!.lag, 0);
});
test("death returns to the last checkpoint with the world as it was", () => {
  const g = newSun(all(), 3);
  sunAct(g, { do: "start", mission: "ashes" });
  const p = new Player(g);
  p.run(400, () => p.play(), () => g.stage === "patrol" && g.foes.length > 0);
  assert.equal(g.save.at!.s, "patrol");
  p.mv = [0, 0];
  g.hp = 1;
  p.guard = false;
  p.run(60, () => { p.guard = false; p.mv = [0, 0]; g.hp = Math.min(g.hp, 1); }, () => g.phase === "dead");
  assert.equal(g.phase, "dead");
  assert.equal(g.deaths, 1);
  p.run(1.6);
  p.press("interact");
  p.run(0.2);
  assert.equal(g.phase, "play");
  assert.equal(g.stage, "patrol");
  assert.equal(g.hp, 100);
  assert.deepEqual(["cut0", "cut1", "cut2", "water", "cell", "salve", "katana"].map((k) => g.props[k]), Array(7).fill(1));
  // Continue in a new room from the saved text alone.
  const h = newSun(sunView(g).save.split("|").slice(1).join("|"), 4);
  sunAct(h, { do: "continue" });
  assert.equal(h.stage, "patrol");
  assert.equal(h.deaths, 1);
});
test("each set piece can really be lost", () => {
  const lose = (mission: string, stage: string, hold: (p: Player) => void, seconds: number) => {
    const g = newSun({ ...all(), at: { m: mission, s: stage, t: 0, d: 0 } }, 2);
    sunAct(g, { do: "continue" });
    assert.equal(g.stage, stage);
    const p = new Player(g);
    p.run(seconds, () => hold(p), () => g.phase === "dead");
    assert.equal(g.phase, "dead", stage + " can be failed");
  };
  lose("back", "call", () => {}, 40);
  lose("back", "sprint", () => {}, 45);
  lose("back", "board", () => {}, 20);
  lose("back", "rocks", (p) => (p.mv = [Math.sin(p.g.time * 1.4) > 0 ? 1 : -1, 1]), 60);
  lose("back", "ravine", (p) => (p.mv = [-0.5, 0]), 40);
  lose("horizon", "run", () => {}, 110);
});
test("From the Ashes ends badly off the stone", () => {
  const { g, p } = arena();
  sunAct(g, { do: "start", mission: "ashes" });
  g.save.at = { m: "ashes", s: "boss", t: 0, d: 0 };
  sunAct(g, { do: "continue" });
  p.run(6);
  const f = g.foes.find((q) => q.k === "executioner")!;
  Object.assign(f, { phase: 2, hp: 0, s: "dead", a: 0 });
  p.run(4, undefined, () => g.stage === "swallow");
  assert.equal(g.stage, "swallow");
  g.x = TEMPLE.x;
  g.z = TEMPLE.z + 45;
  g.y = height(g.x, g.z);
  p.run(8, undefined, () => g.phase === "dead");
  assert.equal(g.phase, "dead");
  assert.match(g.sub, /stone/);
});
test("cinematic mode walks and faces on its own, but never fights for you", () => {
  const g = newSun(all(), 1);
  sunAct(g, { do: "options", cinema: true });
  sunAct(g, { do: "start", mission: "ashes" });
  g.save.at = { m: "ashes", s: "supplies", t: 0, d: 0 };
  sunAct(g, { do: "continue" });
  const p = new Player(g);
  p.run(60, undefined, () => g.stage === "patrol");
  assert.equal(g.stage, "patrol", "it reaches and takes the supplies");
  p.run(60, undefined, () => g.phase === "dead" || g.hp < 60);
  assert.ok(g.hp < 60);
  assert.equal(g.swing, null);
});
test("snapshots are small, plain and different for the phone", () => {
  const { g } = playThrough("ashes", 130);
  const tv = JSON.stringify(sunView(g)),
    phone = JSON.stringify(sunPhone(g));
  assert.ok(tv.length < 5200, "display " + tv.length);
  assert.ok(phone.length < 600, "phone " + phone.length);
  assert.ok(!/NaN|Infinity/.test(tv));
});
test("rooms: one katana; a new phone replaces the old, a saved credential returns", () => {
  const r = createSunRoom({ save: { v: 1, done: { ashes: { t: 9, d: 0 } } } });
  assert.ok(r.sun!.save.done.ashes);
  const a = joinSun(r, "host", "right");
  assert.equal(joinSun(r, "", "right", a.credential).credential, a.credential);
  const b = joinSun(r, "host", "left");
  assert.notEqual(a.credential, b.credential);
  assert.throws(() => joinSun(r, "", "right", a.credential), /Pairing expired/);
});
test("a brisk wind-up gives way to the harder cut that follows, but a hard cut does not", () => {
  const soft = { id: 1, dx: 1, dy: 0, p: 0.12, k: "slash" as const },
    hard = { id: 2, dx: -1, dy: 0, p: 0.7, k: "slash" as const };
  for (const [first, taken] of [[soft, true], [{ ...soft, p: 0.8 }, false]] as const) {
    const { g, p } = arena();
    assert.ok(startSwing(g, first));
    p.run(0.08);
    assert.equal(startSwing(g, hard), taken);
    assert.equal(g.lastDir, taken ? "left" : "right");
  }
});
test("every built mission can be finished from its first stage to its last", () => {
  for (const m of CAMPAIGN) {
    const g = newSun(all(), 1);
    sunAct(g, { do: "start", mission: m.id });
    const p = new Player(g);
    for (let i = 0; i < 2400 && g.phase !== "done"; i++) {
      p.run(0.25, () => p.play());
      assert.ok(g.deaths < 6, m.id + " is stuck at " + g.stage);
      if (g.phase === "dead") p.run(1.5), p.press("interact"), p.run(0.1);
    }
    assert.equal(g.phase, "done", m.id + " stopped at " + g.stage);
    assert.ok(g.save.done[m.id], "and it is saved as finished");
  }
});

// SUNBOUND's guns, thrown gear and flask: what a shot hits, what stops it, what it costs, and that
// none of it replaces the sword.
import test from "node:test";
import assert from "node:assert/strict";
import { BUTTONS, NEUTRAL, TUNING as C, parseInput, qaxis, qmul, wrap, type V3 } from "../src/shared/sunbound.ts";
import { ARMS, CHARGE, FLASK, GEAR, GUN, MIRAGE, POOL, aimDir, arcOf, owns, reachOf, scatter, spreadOf, sunlight, thrown } from "../src/shared/sunboundarms.ts";
import { BOXES, DISCS, JAR, SAEL, TEMPLE, TOLL, TOLL_CELLS, TOLL_LAMPS, castWorld, discAt, ground, height, jarsIn, siteAt, walled } from "../src/shared/sunboundworld.ts";
import { emptySave, stageOf } from "../src/shared/sunboundstory.ts";
import { joinParty, newSun, stepSun, sunAct, sunInput, sunPhone, sunView, type Sun } from "../src/server/sunbound.ts";
import { SPECS, spawn, type Foe } from "../src/server/sunboundstate.ts";
import { bodyOf, hasFlask, hasGear, hasGun, refill } from "../src/server/sunboundguns.ts";
import { startSwing } from "../src/server/sunboundfight.ts";
import { Player } from "../scripts/sunbound-player.ts";

const all = () => ({ ...emptySave(), all: true });
/** The open sand north of the wreck, on foot, with everything carried and nobody about. */
function field(o: { stage?: string; mission?: string; save?: ReturnType<typeof emptySave>; at?: [number, number]; yaw?: number } = {}) {
  const m = o.mission ?? "ashes",
    s = o.stage ?? "patrol";
  const g = newSun({ ...(o.save ?? all()), at: { m, s, t: 0, d: 0 } }, 7);
  sunAct(g, { do: "continue" });
  g.foes = [];
  const p = new Player(g);
  if (o.at) Object.assign(g, { x: o.at[0], z: o.at[1], y: ground(o.at[0], o.at[1], 1e4) });
  if (o.yaw !== undefined) g.yaw = o.yaw;
  if (m === "ashes") g.props.wave1 = g.props.wave2 = g.props.duelist = 1;
  // The scene mustn't end for want of enemies.
  g.stage = m === "ashes" ? "cross" : g.stage;
  g.props.stalkers = g.props.third = 1;
  g.foes = [];
  p.run(0.4);
  return { g, p };
}
const put = (g: Sun, k: Foe["k"], d: number, o: Partial<Foe> = {}, side = 0) =>
  spawn(g, k, g.x + Math.sin(g.yaw) * d + Math.cos(g.yaw) * side, g.z - Math.cos(g.yaw) * d + Math.sin(g.yaw) * side, { h: g.yaw + Math.PI, y: g.y + 2, seen: true, notice: 1, s: "circle", next: 1e9, guardAt: 1e9, ...o });
const kinds = (g: Sun) => g.events.map((e) => e.k + (e.t ? ":" + e.t : ""));
/** Point at a height on a foe, standing still, and fire once. */
function hit(p: Player, f: Foe, id: "glass" | "noon", high = 0.5) {
  const g = p.g;
  let done = false;
  const n = g.eventId;
  p.run(2, () => {
    f.next = 1e9;
    if (!done) done = p.shoot([f.x, f.y + SPECS[f.k].h * high, f.z], id, 0.004);
    p.mv = [0, 0];
  }, () => done && g.kit.fired > g.time - 0.1 && g.kit.trig < 0);
  p.guard = false;
  p.run(0.06);
  return g.events.filter((e) => e.id > n);
}
const still = (f: Foe) => (f.route = []);

test("a line through the world stops where the ground and the walls are", () => {
  const no = () => false;
  let sand = 0,
    stone = 0;
  let seed = 9;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 400; i++) {
    const place = [siteAt("wreck"), TOLL, SAEL, TEMPLE, { x: 700, z: -900 }][i % 5];
    const x = place.x + (rnd() - 0.5) * 70,
      z = place.z + (rnd() - 0.5) * 70,
      from: V3 = [x, ground(x, z, 1e4) + 1.66, z],
      dir = aimDir(rnd() * 7, (rnd() - 0.6) * 0.7);
    if (BOXES.some((b) => Math.hypot(b.x - x, b.z - z) < Math.hypot(b.w, b.d) / 2 + 0.5)) continue;
    const c = castWorld(from, dir, 160, no);
    const at = (t: number): V3 => [from[0] + dir[0] * t, from[1] + dir[1] * t, from[2] + dir[2] * t];
    // Nothing stood in the way before it stopped.
    for (let t = 1; t < c.d - 0.3; t += 1.7) {
      const q = at(t);
      assert.ok(q[1] > height(q[0], q[2]) - 0.35, "a dune at " + t + " of " + c.d);
    }
    if (c.d > 1) assert.ok(!walled(...from, ...at(c.d - 0.4), no) || c.d < 1.5, "a wall before " + c.d);
    if (c.on === "sand") {
      sand++;
      const q = at(c.d);
      assert.ok(Math.abs(q[1] - height(q[0], q[2])) < 0.2, "on the sand");
    } else if (c.on === "stone") stone++;
  }
  assert.ok(sand > 60 && stone > 15, "met both: " + sand + ", " + stone);
  // Straight down on the temple floor, and through a door that has been cut away.
  assert.ok(Math.abs(castWorld([TEMPLE.x, TEMPLE.y + 2, TEMPLE.z], [0, -1, 0], 9, no).d - 2) < 1e-6);
  const c0 = TOLL_CELLS[0],
    eye: V3 = [c0.x - 4, TOLL.y + 1.6, c0.z];
  assert.ok(castWorld(eye, [1, 0, 0], 8, no).d < 4);
  assert.ok(castWorld(eye, [1, 0, 0], 8, (id) => id === c0.id).d > 6);
});
test("spread, reach and sunlight behave", () => {
  assert.ok(spreadOf("glass", 1, 0, 0) < spreadOf("glass", 0, 0, 0) / 4, "aiming steadies it");
  assert.ok(spreadOf("glass", 0, C.sprint, 0) > spreadOf("glass", 0, 0, 0) * 1.5, "running does not");
  assert.equal(spreadOf("noon", 1, 0, 0), 0);
  assert.equal(reachOf("glass", 5), 1);
  assert.ok(reachOf("glass", 40) < 0.7 && reachOf("glass", 49) === 0 && reachOf("noon", 150) === 1);
  assert.ok(sunlight(0.5) === 1 && sunlight(0.9) < 0.1 && sunlight(0.7) < 0.7);
  for (let i = 0; i < 50; i++) {
    const d = scatter([0, 0, -1], 0.05, (i * 0.37) % 1, (i * 0.71) % 1);
    assert.ok(Math.abs(Math.hypot(...d) - 1) < 1e-9 && Math.acos(-d[2]) <= 0.0501);
  }
});
test("a gun is in hand at once, fires on a press, runs dry and drinks sand", () => {
  const { g, p } = field();
  const f = put(g, "infantry", 9);
  p.arm = 2;
  p.run(0.05);
  assert.equal(g.kit.arm, "glass");
  assert.ok(sunView(g).kit.swap > 0);
  p.run(0.35);
  p.arm = 0;
  const got = hit(p, f, "glass");
  assert.ok(got.some((e) => e.k === "fire") && got.some((e) => e.k === "struck"), "struck: " + kinds(g).join(" "));
  assert.equal(g.kit.mags.glass, 5);
  assert.ok(f.hp < SPECS.infantry.hp);
  // Held down, it goes on firing until it is empty, then fills itself.
  f.s = "dead";
  p.hold = true;
  p.run(2.2, undefined, () => g.kit.load > 0);
  assert.ok(g.kit.load > 0 && !g.kit.mags.glass, "refilling when empty");
  p.hold = false;
  p.run(1.1);
  assert.equal(g.kit.mags.glass, GUN.glass.mag, "full again in a second on sand");
  // On stone there is less to drink.
  const s = field({ at: [TEMPLE.x, TEMPLE.z] });
  s.p.arm = 2;
  s.p.run(0.4);
  s.g.kit.mags.glass = 1;
  s.p.press("reload");
  s.p.run(1.2);
  assert.ok(s.g.kit.load > 0.5 && s.g.kit.mags.glass === 1, "slower on stone");
});
test("the holstered Sandglass and the suns do their own refilling", () => {
  const { g, p } = field();
  g.kit.mags = { glass: 0, noon: 0, helion: 99 };
  g.tod = 0.5;
  p.run(CHARGE + 0.2);
  assert.equal(g.kit.mags.noon, 1, "one noon in " + CHARGE + " s of midday");
  assert.ok(g.kit.mags.glass >= 5);
  g.tod = 0.9;
  g.kit.mags.noon = 0;
  g.kit.charge = 0;
  p.run(CHARGE);
  assert.equal(g.kit.mags.noon, 0, "nothing to drink at night");
  // Unless someone has left a jar of it standing about.
  const s = field({ mission: "shadow", stage: "watch" });
  const j = jarsIn("shadow", s.g.props)[0];
  Object.assign(s.g, { x: j.x + 1.4, z: j.z + 1.4, y: j.y });
  s.g.kit.mags.noon = 0;
  s.p.run(CHARGE / 1.6 + 0.2);
  assert.equal(s.g.kit.mags.noon, 1, "a jar will do");
});
test("the head is worth aiming for, distance costs glass its strength, dunes and walls stop it", () => {
  const near = field(),
    a = put(near.g, "infantry", 7);
  hit(near.p, a, "glass", 0.5);
  const body = SPECS.infantry.hp - a.hp;
  const b = put(near.g, "infantry", 7);
  a.s = "dead";
  hit(near.p, b, "glass", 0.915);
  const head = SPECS.infantry.hp - b.hp;
  assert.ok(head > body * 1.9, `head ${head} body ${body}`);
  b.s = "dead";
  const c = put(near.g, "infantry", 38);
  hit(near.p, c, "glass", 0.55);
  assert.ok(SPECS.infantry.hp - c.hp < body * 0.75, "weaker far off");
  // A wall between: nothing gets through.
  const t = field({ mission: "shadow", stage: "mark" });
  Object.assign(t.g, { x: TOLL.x + 36, z: TOLL.z - 13, y: TOLL.y, yaw: -Math.PI / 2 });
  const d = spawn(t.g, "infantry", TOLL.x + 29, TOLL.z - 11.5, { h: Math.PI / 2, seen: true, notice: 1, s: "circle", next: 1e9 });
  const got = hit(t.p, d, "glass");
  assert.equal(d.hp, SPECS.infantry.hp, "through the wall");
  assert.ok(got.some((e) => e.k === "fire" && e.t === "glass:stone"), kinds(t.g).join(" "));
});
test("one stored noon goes through a line of men", () => {
  // Flat ground, so that one line can meet them all.
  const { g, p } = field({ mission: "banners", stage: "first" });
  Object.assign(g, { x: SAEL.x + 28, z: SAEL.z - 2, y: SAEL.y, yaw: -Math.PI / 2 - 0.15 });
  g.foes = [];
  const line = [18, 24, 31, 37].map((d) => put(g, "infantry", d));
  hit(p, line[0], "noon", 0.6);
  const hurt = line.map((f) => f.hp < SPECS.infantry.hp);
  assert.deepEqual(hurt, [true, true, true, false], "three, and no more");
  assert.equal(g.kit.mags.noon, 2);
});
test("shields stop glass; a noon throws them wide; from behind anything lands", () => {
  const { g, p } = field();
  const f = put(g, "warden", 9);
  const got = hit(p, f, "glass");
  assert.equal(f.hp, SPECS.warden.hp);
  assert.ok(got.some((e) => e.k === "struck" && e.t === "shield"));
  hit(p, f, "noon");
  assert.equal(f.hp, SPECS.warden.hp, "it opens the shield, it doesn't go through");
  assert.equal(f.s, "broken");
  hit(p, f, "glass");
  assert.ok(f.hp < SPECS.warden.hp, "open now");
  f.s = "dead";
  const b = put(g, "warden", 8, { h: g.yaw });
  hit(p, b, "glass");
  assert.ok(b.hp < SPECS.warden.hp, "from behind");
});
test("a mirror throws the light back and breaks under glass", () => {
  const { g, p } = field();
  const f = put(g, "mirror", 14);
  const hp = g.hp;
  hit(p, f, "noon");
  assert.ok(g.hp < hp && f.hp === SPECS.mirror.hp, "it came back");
  assert.ok(/mirror/i.test(g.sub));
  for (let i = 0; i < 3; i++) {
    assert.equal(f.phase, 1);
    hit(p, f, "glass");
  }
  assert.equal(f.phase, 2, "three shots of glass");
  assert.ok(kinds(g).includes("struck:shatter"));
  hit(p, f, "noon");
  assert.ok(f.hp < SPECS.mirror.hp, "nothing to hide behind now");
  // The sword's way: it blocks from the front, and a parry or the back is open.
  const s = field();
  const m = put(s.g, "mirror", 1.9);
  startSwing(s.g, { id: 1, dx: 1, dy: 0, p: 0.7, k: "slash" }, s.p.now);
  s.p.run(0.5);
  assert.equal(m.hp, SPECS.mirror.hp);
});
test("trained blades turn shots aside until they are opened, and bosses keep their phases", () => {
  const { g, p } = field();
  const d = put(g, "duelist", 9);
  const got = hit(p, d, "glass");
  assert.equal(d.hp, SPECS.duelist.hp);
  assert.ok(got.some((e) => e.k === "struck" && e.t === "turned"));
  Object.assign(d, { s: "broken", a: 0, span: 5 });
  hit(p, d, "glass");
  assert.ok(d.hp < SPECS.duelist.hp);
  d.s = "dead";
  const n = put(g, "nahl", 9, { s: "broken", a: 0, span: 60, hp: 5 });
  hit(p, n, "noon");
  assert.ok(n.hp >= 1 && n.s === "broken", "no skipping what she hasn't shown yet");
});
test("vector armour hardens to shots as it does to stabs", () => {
  const { g, p } = field();
  const f = put(g, "sentinel", 9);
  hit(p, f, "glass");
  const first = SPECS.sentinel.hp - f.hp,
    was = f.hp;
  hit(p, f, "glass");
  assert.ok(first > 5 && was - f.hp < first * 0.25, `${first} then ${was - f.hp}`);
  assert.equal(f.v, 9);
});
test("an unaware man falls to one good shot, and everyone near hears the Sandglass", () => {
  const { g, p } = field();
  const quiet = { seen: false, notice: 0, s: "idle" as const, h: g.yaw };
  const a = put(g, "infantry", 12, quiet),
    b = put(g, "infantry", 22, quiet, 14);
  hit(p, a, "glass", 0.915);
  assert.equal(a.s, "dead");
  assert.ok(b.notice > 0.4 || b.seen, "that was loud");
  const s = field();
  const c = put(s.g, "infantry", 40, quiet),
    d = put(s.g, "infantry", 48, quiet, 20);
  hit(s.p, c, "noon", 0.6);
  assert.equal(c.s, "dead");
  assert.ok(!d.seen && d.notice < 0.1, "the Long Noon hardly makes a sound");
});
test("any cut puts the sword back in the hand, and never as a quick draw", () => {
  const { g, p } = field();
  const f = put(g, "infantry", 1.9);
  p.arm = 2;
  p.run(0.4);
  p.arm = 0;
  assert.equal(g.kit.arm, "glass");
  p.cut(1, 0, 0.7);
  assert.equal(g.kit.arm, "blade");
  assert.ok(g.swing && !g.swing.quick && g.drawn);
  p.run(0.4);
  assert.ok(f.hp < SPECS.infantry.hp);
  // Guard pressed as a blow falls is a guard, whatever was in the hand.
  p.arm = 2;
  p.run(0.5);
  p.arm = 0;
  assert.equal(g.kit.arm as string, "glass");
  Object.assign(f, { s: "wind", a: 0.6, span: 0.8, atk: SPECS.infantry.attacks[1], done: false, h: g.yaw + Math.PI });
  p.guard = true;
  p.run(0.05);
  assert.ok((g.kit.arm as string) === "blade" && g.guard, "the sword came up");
  // Away from any blade, it aims.
  f.s = "dead";
  p.guard = false;
  p.arm = 2;
  p.run(0.5);
  p.arm = 0;
  p.guard = true;
  p.run(0.3);
  assert.ok((g.kit.arm as string) === "glass" && !g.guard && g.kit.aim > 0.9);
});
test("guns are earned, shared with friends, and left at the edge of the ring", () => {
  const none = field({ save: emptySave() as never });
  assert.ok(!hasGun(none.g, "noon") && !hasGear(none.g, "sink"));
  assert.ok(hasGun(none.g, "glass") && hasFlask(none.g), "found in the wreck, just now");
  none.p.arm = 3;
  none.p.run(0.2);
  assert.equal(none.g.kit.arm, "blade", "you can't draw what you don't have");
  assert.deepEqual(sunView(none.g).kit.has, ["glass"]);
  const done = { ...emptySave(), done: { ashes: { t: 1, d: 0 }, horizon: { t: 1, d: 0 } } };
  assert.ok(owns([emptySave(), done], "horizon", "noon", {}, "banners"), "one of you is enough");
  assert.ok(!owns([emptySave()], "horizon", "noon", {}, "banners"));
  const ring = field({ mission: "master", stage: "stones" });
  ring.p.arm = 2;
  ring.p.run(0.2);
  assert.equal(ring.g.kit.arm, "blade");
  assert.ok(sunView(ring.g).kit.shut && /steel/.test(ring.g.sub));
  // A friend brings theirs.
  const g = newSun({ ...emptySave(), at: null }, 3);
  g.open = true;
  sunAct(g, { do: "start", mission: "ashes" });
  joinParty(g, "f0", "Ash", { ...emptySave(), done: { ashes: { t: 1, d: 0 }, horizon: { t: 1, d: 0 } } }, Date.now());
  g.armed = true;
  assert.ok(hasGun(g, "noon") && hasGun(g.party[1], "noon"));
});
test("where the picture is behind, a shot is judged by the picture", () => {
  const { g, p } = field();
  const f = put(g, "infantry", 16);
  still(f);
  p.arm = 2;
  p.run(0.4);
  p.arm = 0;
  // It sidesteps; the display still shows it where it was a sixth of a second ago.
  p.run(0.3, () => p.shoot([f.x, f.y + 0.9, f.z], "glass", -1));
  const was: V3 = [f.x, f.y + 0.9, f.z],
    seen = g.time;
  for (let i = 0; i < 18; i++) {
    f.x += Math.cos(g.yaw) * 0.09;
    f.z += Math.sin(g.yaw) * 0.09;
    p.now += 1000 / 120;
    stepSun(g, p.now);
  }
  p.shoot(was, "glass", -1);
  p.press("fire");
  p.now += 9;
  p.send({ view: seen });
  stepSun(g, p.now);
  assert.ok(f.hp < SPECS.infantry.hp, "hit where it was seen");
  assert.ok(g.kit.back > 0.1 && g.kit.back <= 0.35);
  p.now += 9;
  p.send({ view: 1e-3 });
  assert.equal(g.kit.back, 0.35, "no further back than that");
  assert.equal(bodyOf(f).r > 0.2, true);
});
test("a phone points the gun and never turns the view", () => {
  const { g } = field();
  let now = 1_700_000_100_000,
    seq = 0;
  const send = (o: Record<string, unknown>) => sunInput(g, "phone", { seq: ++seq, t: now, mv: [0, 0], look: [0, 0], btn: BUTTONS.map(() => 0), ready: true, q: NEUTRAL, ...o }, now);
  const run = (s: number, o: Record<string, unknown> = {}) => {
    for (let i = 0; i < s * 120; i++) {
      now += 1000 / 120;
      if (i % 2 === 0) send(o);
      stepSun(g, now);
    }
  };
  g.lastKeys = -99;
  run(0.2);
  run(0.5, { arm: 2 });
  assert.equal(g.kit.arm, "glass");
  const yaw = g.yaw;
  const right = qmul(qaxis([0, 1, 0], -0.25), NEUTRAL);
  run(0.4, { q: right });
  assert.equal(g.yaw, yaw, "the view stayed put");
  assert.ok(g.kit.off[0] > 0.15, "the aim moved right: " + g.kit.off);
  const far = qmul(qaxis([0, 1, 0], -1.4), NEUTRAL);
  run(0.4, { q: far });
  assert.ok(g.kit.off[0] <= 0.34, "and stops at the edge");
  run(0.3, { q: qmul(qaxis([0, 1, 0], -1.2), NEUTRAL) });
  assert.ok(g.kit.off[0] < 0.25, "coming back answers at once");
  const s = sunPhone(g);
  assert.ok(s.arm === "glass" && s.n === 6 && s.guns.length === 2 && s.sips === FLASK.sips);
});
test("a phone: the lens comes up on what it pointed at, only a real cut drops the gun, and Throw shows its arc", () => {
  const { g } = field();
  let now = 1_700_000_100_000,
    seq = 0,
    id = 0;
  const btn = BUTTONS.map(() => 0),
    turned = (right: number, up = 0) => qmul(qaxis([1, 0, 0], up), qmul(qaxis([0, 1, 0], -right), NEUTRAL));
  const send = (o: Record<string, unknown>) => sunInput(g, "phone", { seq: ++seq, t: now, mv: [0, 0], look: [0, 0], btn: [...btn], ready: true, q: NEUTRAL, ...o }, now);
  const run = (s: number, o: Record<string, unknown> = {}) => {
    for (let i = 0; i < s * 120; i++) {
      now += 1000 / 120;
      if (i % 2 === 0) send(o);
      stepSun(g, now);
    }
  };
  g.lastKeys = -99;
  run(0.2);
  run(0.5, { arm: 3 });
  assert.equal(g.kit.arm, "noon");
  const pose = { q: turned(0.26, 0.12) },
    line = () => aimDir(g.yaw, g.pitch, g.kit.off);
  run(0.5, pose);
  const before = line(),
    yaw = g.yaw;
  assert.ok(g.kit.off[0] > 0.2 && g.kit.off[1] > 0.08, "pointing up and to the right: " + g.kit.off);
  run(0.6, { ...pose, guard: true });
  assert.ok(g.kit.aim > 0.99);
  const after = line();
  assert.ok(before[0] * after[0] + before[1] * after[1] + before[2] * after[2] > Math.cos(0.012), "the same spot is still in the middle of it");
  assert.ok(g.yaw > yaw + 0.18 && Math.hypot(...g.kit.off) < 0.02, "because the Aim button turned the view there");
  // Raised, the phone still only moves the aim: finely, and never past the edge of the lens.
  const up = [g.yaw, g.pitch];
  run(0.5, { q: turned(0.36, 0.12), guard: true });
  assert.deepEqual([g.yaw, g.pitch], up, "the view stayed put");
  assert.ok(g.kit.off[0] > 0.02 && g.kit.off[0] < 0.06, "a tenth of a turn, much finer: " + g.kit.off[0]);
  run(0.5, { q: turned(1.4, 0.12), guard: true });
  assert.ok(g.kit.off[0] <= 0.33 * GUN.noon.zoom + 1e-6);
  // Waving a gun about is not a cut; neither is a jerk on the trigger; a real one is.
  const swing = (p: number, o: Record<string, unknown> = {}) => run(0.2, { slash: { id: ++id, dx: 1, dy: 0, p, k: "slash" }, ...o });
  swing(0.3);
  assert.ok(g.kit.arm === "noon" && !g.swing, "a wave");
  swing(0.9, { hold: true });
  assert.ok(g.kit.arm === "noon" && !g.swing, "a jerk");
  swing(0.7);
  assert.ok((g.kit.arm as string) === "blade" && g.swing, "a cut");
  run(0.7);
  swing(0.2);
  assert.ok(g.swing, "with the sword in hand, soft cuts count as before");
  // Throw: held it shows where, let go it flies.
  run(0.7);
  assert.ok(!sunView(g).kit.arc);
  run(0.3, { lob: true });
  assert.ok(sunView(g).kit.arc, "the display draws the arc");
  assert.equal(g.kit.stock.sink, GEAR.sink.most, "nothing thrown yet");
  btn[BUTTONS.indexOf("throw")]++;
  run(0.1);
  assert.ok(!sunView(g).kit.arc && g.kit.stock.sink === GEAR.sink.most - 1);
  const s = sunPhone(g);
  assert.ok(s.flask && s.gears === 2 && s.gear === "sink");
  const none = newSun(emptySave(), 1);
  sunAct(none, { do: "start", mission: "ashes" });
  const first = sunPhone(none);
  assert.ok(!first.flask && !first.gears && !first.guns.length && !first.gear, "nothing to show before anything is found");
});
test("one-handed play aims by itself, and still only fires when told", () => {
  const { g, p } = field();
  g.cinema = true;
  const f = put(g, "infantry", 16, { s: "circle" }, 4);
  p.arm = 2;
  p.run(1.6);
  p.arm = 0;
  assert.equal(g.kit.mags.glass, 6);
  assert.ok(g.kit.aim > 0.9 && Math.abs(wrap(Math.atan2(f.x - g.x, -(f.z - g.z)) - g.yaw)) < 0.06, "facing it");
  p.press("fire");
  p.run(0.1);
  assert.ok(f.hp < SPECS.infantry.hp);
});
test("the flask heals, slows, and spills when you are struck", () => {
  const { g, p } = field();
  g.hp = 30;
  g.hurtAt = g.time;
  p.press("drink");
  p.run(FLASK.time + 0.1);
  assert.ok(Math.abs(g.hp - 30 - FLASK.heal) < 1, "healed: " + g.hp);
  assert.equal(g.kit.sips, 2);
  g.hp = 30;
  p.press("drink");
  p.run(0.3);
  const f = put(g, "infantry", 1.8);
  Object.assign(f, { s: "strike", a: 0.05, span: 0.2, atk: SPECS.infantry.attacks[1], done: false });
  p.run(0.2);
  assert.ok(g.hp < 45 && !g.kit.drink, "spilled");
  f.s = "dead";
  g.hp = 100;
  p.press("drink");
  p.run(0.2);
  assert.equal(g.kit.sips, 1, "never wasted when nothing hurts");
  refill(g);
  assert.equal(g.kit.sips, FLASK.sips);
});
test("a Sinkstone drags down whoever stands there, on sand; on stone it shakes them", () => {
  const { g, p } = field();
  const f = put(g, "infantry", 6, { s: "chase" }, 4);
  g.pitch = -0.32;
  const arc = arcOf([g.x, g.y + 1.66, g.z], g.yaw, g.pitch, (x, z, y) => ground(x, z, y));
  p.press("throw");
  p.run(1.4, undefined, () => g.pools.length > 0);
  assert.equal(g.pools.length, 1);
  const q = g.pools[0],
    end = arc[arc.length - 1];
  assert.ok(Math.hypot(q.x - end[0], q.z - end[2]) < 0.6, "it lands where the arc said");
  assert.equal(g.kit.stock.sink, GEAR.sink.most - 1);
  Object.assign(f, { x: q.x, z: q.z, s: "chase", next: 1e9 });
  p.run(0.6);
  const x = f.x,
    z = f.z;
  p.run(1.2);
  assert.ok(Math.hypot(f.x - x, f.z - z) < 0.7, "held");
  assert.ok(f.y < height(f.x, f.z) - 0.25, "to the knee");
  p.run(POOL.life);
  assert.equal(g.pools.length, 0);
  p.run(0.5);
  assert.ok(Math.abs(f.y - height(f.x, f.z)) < 0.1, "and up again");
  // On stone.
  const s = field({ at: [TEMPLE.x, TEMPLE.z + 6], yaw: 0 });
  const d = put(s.g, "infantry", 5);
  s.g.pitch = -0.5;
  s.p.press("throw");
  s.p.run(1.4, () => (d.next = 1e9), () => kinds(s.g).includes("pool:stone"));
  assert.equal(s.g.pools.length, 0);
  Object.assign(d, { x: d.x, z: d.z });
  assert.ok(["stagger", "broken"].includes(d.s), d.s);
});
test("they go for the double, for a while; a master is not fooled for long", () => {
  const { g, p } = field();
  g.kit.gear = "mirage";
  const f = put(g, "infantry", 12, { next: 0 });
  g.pitch = 0.1;
  g.yaw = wrap(g.yaw + 0.7);
  p.press("throw");
  p.run(2.4, undefined, () => g.mirages.length > 0);
  assert.equal(g.mirages.length, 1);
  const m = g.mirages[0],
    hp = g.hp;
  p.run(3.4);
  assert.ok(Math.hypot(f.x - m.x, f.z - m.z) < 5, "it went to the double");
  assert.equal(g.hp, hp);
  p.run(MIRAGE.life);
  assert.equal(g.mirages.length, 0);
  assert.ok(kinds(g).length > 0);
});
test("a jar of light bursts for a shot or a cut, and hurts whoever is beside it", () => {
  const { g, p } = field();
  g.props.lander = 1;
  const j = jarsIn("ashes", g.props)[0];
  Object.assign(g, { x: j.x - 15, z: j.z + 4, y: ground(j.x - 15, j.z + 4, 1e4) });
  const f = spawn(g, "infantry", j.x + 1.2, j.z, { seen: true, notice: 1, s: "circle", next: 1e9, h: 0 }),
    far = spawn(g, "infantry", j.x + JAR.burst + 2.5, j.z, { seen: true, notice: 1, s: "circle", next: 1e9, h: 0 });
  p.run(0.1);
  let done = false;
  p.run(3, () => {
    f.next = far.next = 1e9;
    Object.assign(f, { x: j.x + 1.2, z: j.z });
    Object.assign(far, { x: j.x + JAR.burst + 2.5, z: j.z });
    if (!done) done = p.shoot([j.x, j.y + 0.7, j.z], "glass", 0.004);
  }, () => !!g.props[j.id]);
  p.run(0.05);
  assert.ok(g.props[j.id], "broken");
  assert.ok(f.hp < SPECS.infantry.hp * 0.3 || f.s === "dead", "beside it: " + f.hp);
  assert.equal(far.hp, SPECS.infantry.hp);
  assert.equal(jarsIn("ashes", g.props).length, 1);
  // Up close with the sword it is your own problem.
  const s = field();
  s.g.props.lander = 1;
  const k = jarsIn("ashes", s.g.props)[1];
  Object.assign(s.g, { x: k.x, z: k.z + 1.7, y: ground(k.x, k.z + 1.7, 1e4), yaw: 0, pitch: -0.35 });
  s.p.run(0.05);
  s.p.cut(1, -0.2, 0.8);
  s.p.run(0.5);
  assert.ok(s.g.props[k.id] && s.g.hp < 95, "hp " + s.g.hp);
});
test("lamps, chains and standards can be shot as well as cut", () => {
  const t = field({ mission: "shadow", stage: "cells" });
  const [lx, lz] = TOLL_LAMPS[1];
  Object.assign(t.g, { x: TOLL.x + lx + 7, z: TOLL.z + lz + 6, y: TOLL.y });
  let done = false;
  t.p.run(2, () => void (done ||= t.p.shoot([TOLL.x + lx + 0.56, TOLL.y + 2.75, TOLL.z + lz], "noon", 0.004)), () => !!t.g.props.lamp1);
  t.p.run(0.05);
  assert.ok(t.g.props.lamp1, "the lamp is out");
  const c = TOLL_CELLS[1];
  t.g.foes = [];
  Object.assign(t.g, { x: c.x - 9, z: c.z, y: TOLL.y });
  t.g.kit.mags.glass = 6;
  done = false;
  t.p.run(2, () => void (done ||= t.p.shoot([c.x - 0.25, TOLL.y + 1.35, c.z], "glass", 0.004)), () => !!t.g.props[c.id]);
  t.p.run(0.05);
  assert.ok(t.g.props[c.id], "the chain is off");
  const b = field({ mission: "banners", stage: "first" });
  b.g.foes = [];
  const goal = b.g.goal!;
  Object.assign(b.g, { x: goal.x + 12, z: goal.z + 3, y: ground(goal.x + 12, goal.z + 3, 1e4) });
  done = false;
  b.p.run(2, () => void (done ||= b.p.shoot([goal.x, ground(goal.x, goal.z, 1e4) + 3, goal.z], "noon", 0.004)), () => !b.g.props.standard);
  assert.ok(b.g.props.standard1 && !b.g.props.standard, "their standard is down");
});
test("training: the discs come back, and nothing runs out for long", () => {
  const g = newSun(all(), 3);
  sunAct(g, { do: "start", mission: "training" });
  const p = new Player(g);
  p.run(0.5);
  for (let i = 0; i < DISCS.length; i++) {
    let done = false;
    const ok = p.run(4, () => void (done ||= p.shoot(discAt(i), "noon", 0.003)), () => !!g.props["disc" + i]);
    assert.ok(ok, "disc " + i);
    g.kit.mags.noon = 3;
  }
  assert.ok(sunView(g).props.disc4 > 0);
  p.run(4.3);
  assert.ok(!g.props.disc4);
});
test("a gun asked for in the middle of a cut comes up as the cut ends, with the shot asked for", () => {
  const { g, p } = field();
  p.cut(1, 0, 0.7);
  p.run(0.05);
  p.arm = 2;
  p.press("fire");
  p.run(0.03);
  assert.ok(g.swing && g.kit.arm === "blade", "the cut is finished first");
  assert.equal(sunView(g, p.now).kit.want, "glass", "and the page knows what comes next");
  p.arm = 0;
  p.run(0.9);
  assert.deepEqual([g.kit.arm, g.kit.want, g.kit.mags.glass], ["glass", null, GUN.glass.mag - 1]);
  // One message with both: the cut came first.
  p.arm = 2;
  p.now += 9;
  assert.ok(p.cut(-1, 0, 0.7));
  assert.deepEqual([g.kit.arm, g.kit.want], ["blade", "glass"]);
  p.arm = 0;
  // Another cut while it waits, and the sword stays.
  Object.assign(g.swing!, { t: g.swing!.dur * 0.55 });
  g.swingAt -= 1;
  g.readyAt = 0;
  assert.ok(startSwing(g, { id: 99, dx: 1, dy: 0, p: 0.7, k: "slash" }, p.now));
  p.run(0.8);
  assert.deepEqual([g.kit.arm, g.kit.want], ["blade", null]);
  // The Weapon button on a phone waits its turn as well.
  p.now += 9;
  assert.ok(p.cut(1, 0, 0.7));
  p.press("arm");
  p.run(0.03);
  assert.deepEqual([g.kit.arm, g.kit.want], ["blade", "glass"]);
  p.run(0.7);
  assert.equal(g.kit.arm, "glass");
});
test("packets: old pages still work, nonsense is refused, a weapon key counts once", () => {
  const ok = { seq: 1, t: 1, mv: [0, 0], look: [0, 0], ready: true };
  assert.equal(parseInput({ ...ok, btn: [1, 0, 0, 0, 0, 0, 2] })!.btn.length, BUTTONS.length);
  assert.equal(parseInput({ ...ok, btn: [1, 0, 0, 0, 0, 0, 2] })!.btn[7], 0);
  for (const bad of [{ btn: Array(BUTTONS.length + 1).fill(0) }, { arm: 4 }, { arm: 1.5 }, { arm: "2" }]) assert.equal(parseInput({ ...ok, ...bad }), null, JSON.stringify(bad));
  assert.equal(parseInput({ ...ok, view: "x" })!.view, 0);
  const { g, p } = field();
  p.arm = 2;
  p.run(0.5);
  p.arm = 0;
  p.run(0.1);
  assert.equal(g.kit.arm, "glass");
  p.arm = 1;
  p.run(0.5);
  assert.ok((g.kit.arm as string) === "blade" && g.drawn);
  p.arm = 0;
  p.press("arm");
  p.run(0.5);
  assert.equal(g.kit.arm, "glass", "and the wheel goes round");
  assert.equal(ARMS.length, 4);
});
for (const [m, seconds] of [["horizon", 260], ["ashes", 700], ["mirrors", 420], ["back", 420], ["banners", 700]] as const)
  test("with guns in hand: " + m + " can be finished", () => {
    const g = newSun(all(), 5);
    sunAct(g, { do: "start", mission: m });
    g.level = "story";
    const p = new Player(g);
    p.guns = true;
    let shots = 0,
      fired = -9;
    const ok = p.run(seconds, () => {
      p.play();
      if (g.kit.fired > fired) {
        fired = g.kit.fired;
        shots++;
      }
      if (g.phase === "dead" && g.st > 1.4) p.press("interact");
    }, () => g.phase === "done");
    assert.ok(ok, `${g.stage} ${g.st.toFixed(0)} s, hp ${g.hp.toFixed(0)}, ${g.deaths} deaths`);
    assert.ok(shots >= 3, "shots: " + shots);
    if (m === "back") assert.ok(g.props.blind, "the gunship turned away");
    assert.ok(stageOf(m, g.stage));
  });

// SUNBOUND's Field of Mirrors: a light that burns whatever it sees. What gives shade, what the
// light does to people and to its own side, the ropes, the eye, friends, and one-handed play.
import test from "node:test";
import assert from "node:assert/strict";
import { TUNING as C, wrap, yawTo } from "../src/shared/sunbound.ts";
import { ALL_MIRRORS, BEAM, EYE, FIELD, GREAT, LOOKOUTS, MIRRORS, RIDGE, TIES, WAGONS } from "../src/shared/sunboundfield.ts";
import { CAMPAIGN, LINES, emptySave, readSave, stageOf, unlocked, type Save } from "../src/shared/sunboundstory.ts";
import { REGIONS, holderOf } from "../src/shared/sunboundwar.ts";
import { EYE_AT, SHADES, ground, inLight, shadeWay } from "../src/shared/sunboundworld.ts";
import { joinParty, newSun, sunAct, sunPhone, sunView, stepSun, type Sun } from "../src/server/sunbound.ts";
import { SPECS, spawn, type Foe } from "../src/server/sunboundstate.ts";
import { Player } from "../scripts/sunbound-player.ts";

const X = (x: number) => FIELD.x + x,
  Z = (z: number) => FIELD.z + z;
const all = () => ({ ...emptySave(), all: true });
const whole = () => false;
/** On the field at one of its stages, with nobody about unless a test puts them there. */
function field(stage: string, o: { empty?: boolean; seed?: number; save?: Save } = {}) {
  const g = newSun({ ...(o.save ?? all()), at: { m: "mirrors", s: stage, t: 0, d: 0 } }, o.seed ?? 7);
  sunAct(g, { do: "continue" });
  const p = new Player(g);
  if (o.empty !== false) g.foes = g.allies = [];
  return { g, p };
}
/** Somewhere on the field, in metres from its middle, looking at the tower. */
function put(g: Sun, x: number, z: number) {
  Object.assign(g, { x: X(x), z: Z(z), y: ground(X(x), Z(z), 1e4), vx: 0, vz: 0, vy: 0 });
  g.yaw = yawTo(g.x, g.z, EYE_AT[0], EYE_AT[2]);
}
/** The light, wherever this player is. */
const upon = (g: Sun, on = g) => () => void Object.assign(g.beam!, { mode: g.beam!.mode === "burn" ? "burn" : "hunt", x: on.x, z: on.z, to: [on.x, on.z], on: 1 });
const kinds = (g: Sun) => g.events.map((e) => e.k + (e.t ? ":" + e.t : ""));
/** Bare sand with nothing between it and the tower. */
const OPEN: [number, number] = [10, 47];

test("everything that should give shade does, and there is a way across from shade to shade", () => {
  assert.equal(SHADES.length, ALL_MIRRORS.length + GREAT.length + WAGONS.length);
  for (const [x, z, id] of SHADES) {
    const y = ground(x, z, 1e4);
    assert.ok(!inLight(x, y, z, whole), "shade behind " + id);
    assert.ok(inLight(x, y, z, () => true), "and none once everything is down: " + id);
  }
  assert.ok(inLight(X(OPEN[0]), ground(X(OPEN[0]), Z(OPEN[1]), 1e4), Z(OPEN[1]), whole), "the open is the open");
  // The mirrors with a rope to cut never break: the mission can't be spoiled.
  assert.equal(new Set([...ALL_MIRRORS, ...GREAT, ...TIES].map((m) => m.id)).size, ALL_MIRRORS.length + GREAT.length + TIES.length);
  assert.equal(MIRRORS.flat().length, ALL_MIRRORS.length);
  for (const t of TIES) {
    let x = X(RIDGE.x),
      z = Z(RIDGE.z),
      longest = 0,
      n = 0;
    for (; n < 30 && Math.hypot(x - X(t.x), z - Z(t.z)) > 0.5; n++) {
      const [nx, nz] = shadeWay(x, z, X(t.x), Z(t.z));
      longest = Math.max(longest, Math.hypot(nx - x, nz - z));
      [x, z] = [nx, nz];
    }
    assert.ok(n < 30, "a way to " + t.id);
    assert.ok(longest < 48, "no run longer than a breath: " + longest.toFixed(0) + " m to " + t.id);
  }
});

test("the light burns whoever it finds in the open, after a warning, and nobody in the shade", () => {
  const { g, p } = field("glare");
  put(g, ...OPEN);
  p.run(0.85, upon(g));
  assert.ok(g.lit && sunView(g).lit, "it can see you, and the display knows");
  assert.ok(g.burn > 0.6 && g.hp === C.health, "a moment to get out of it: " + g.burn.toFixed(2));
  p.run(1.4, upon(g));
  assert.ok(g.hp < C.health && g.hp > 50, "then it hurts: " + g.hp.toFixed(0));
  assert.match(g.sub, /solid/);
  assert.ok(kinds(g).includes("hurt"));
  const [x, z, id] = SHADES[ALL_MIRRORS.length + GREAT.length + 1];
  Object.assign(g, { x, z, y: ground(x, z, 1e4), hp: 60, burn: 0.9 });
  p.run(2, upon(g));
  assert.ok(!g.lit && !g.burn && g.hp >= 60, "safe behind " + id);
  // Left standing in it, it kills, and says why.
  put(g, ...OPEN);
  g.hp = 20;
  p.run(6, upon(g), () => g.phase === "dead");
  assert.equal(g.phase, "dead");
  assert.match(g.sub, /shade/);
});

test("a raised blade throws it back, but not for ever", () => {
  const { g, p } = field("glare");
  put(g, ...OPEN);
  p.guard = true;
  p.run(3, upon(g));
  assert.equal(g.hp, C.health, "held off");
  assert.ok(g.sta < 70, "and it costs: " + g.sta.toFixed(0));
  g.sta = 4;
  p.run(0.6, upon(g));
  assert.ok(g.stun > 0 || kinds(g).includes("break:you"), "until the arm gives");
  // Only a blade between you and the tower counts.
  const b = field("glare");
  put(b.g, ...OPEN);
  b.g.yaw = wrap(b.g.yaw + Math.PI);
  b.p.guard = true;
  b.p.run(3, upon(b.g));
  assert.ok(b.g.hp < C.health, "facing away it burns you all the same");
});

test("it has no friends: its own men burn in it, but a good shield is shade", () => {
  const { g, p } = field("glare");
  const [x, z] = SHADES[ALL_MIRRORS.length + GREAT.length + 1];
  Object.assign(g, { x, z, y: ground(x, z, 1e4) });
  const at = (k: Foe["k"], dx: number) => spawn(g, k, X(OPEN[0] + dx), Z(OPEN[1]), { h: Math.PI, s: "idle", next: 1e9, guardAt: 1e9 });
  const man = at("infantry", 0),
    shield = at("warden", 1.5);
  p.run(SPECS.infantry.hp / BEAM.foes + 1, () => {
    Object.assign(g.beam!, { mode: "linger", t: 0, x: X(OPEN[0]), z: Z(OPEN[1]), to: [X(OPEN[0]), Z(OPEN[1])], on: 1 });
    for (const f of [man, shield]) if (f.s !== "dead" && f.s !== "stagger") Object.assign(f, { s: "idle", x: X(OPEN[0]) + (f === man ? 0 : 1.5), z: Z(OPEN[1]) });
  }, () => man.s === "dead");
  assert.equal(man.s, "dead");
  assert.equal(shield.hp, SPECS.warden.hp);
  assert.match(g.sub, /its own/);
});

test("a cut rope makes it blink, and slows it for good", () => {
  const { g, p } = field("glare");
  /** How fast it comes for somebody it has seen. */
  const speed = () => {
    put(g, ...OPEN);
    g.hp = C.health;
    Object.assign(g.beam!, { mode: "hunt", x: g.x + 16, z: g.z, to: [g.x, g.z], on: 1, seen: 9, t: 0 });
    p.run(0.1);
    const from = g.beam!.x;
    p.run(0.5);
    return (from - g.beam!.x) / 0.5;
  };
  const fresh = speed();
  assert.ok(fresh > 3 && fresh < C.sprint * 0.9, "it can be outrun: " + fresh.toFixed(2));
  // By hand: stand at the stake and cut.
  put(g, TIES[2].x + 0.3, TIES[2].z + 1.7);
  g.yaw = yawTo(g.x, g.z, X(TIES[2].x), Z(TIES[2].z));
  p.run(0.3);
  assert.equal(g.prompt?.act, "slash", "the game says so");
  p.cut(1, -1);
  p.run(0.5);
  assert.ok(g.props.tie2 && g.props.loose2, "cut");
  assert.equal(g.beam!.mode, "wince");
  assert.ok(kinds(g).includes("impact:mirror"));
  p.run(0.5);
  assert.equal(g.beam!.on, 0, "dark");
  put(g, ...OPEN);
  p.run(BEAM.wince - 1.6);
  assert.ok(!g.burn && g.beam!.on === 0, "time to run");
  p.run(1.5);
  assert.notEqual(g.beam!.mode, "wince");
  const slower = speed();
  assert.ok(Math.abs(slower / fresh - (1 - BEAM.dazzle)) < 0.03, "slower by a seventh: " + (slower / fresh).toFixed(3));
  assert.equal(sunView(g).goal!.n, "1 of 3");
  // By gun: a noon from forty metres.
  put(g, TIES[0].x + 6, TIES[0].z + 34);
  const y = ground(X(TIES[0].x), Z(TIES[0].z), 1e4);
  p.run(5, () => void p.shoot([X(TIES[0].x), y + 0.6, Z(TIES[0].z)], "noon", 0.004), () => !!g.props.tie0);
  assert.ok(g.props.tie0, "shot through");
});

test("glass breaks a mirror, and its shade goes with it; the great ones only turn", () => {
  const { g, p } = field("glare");
  const i = ALL_MIRRORS.findIndex((m) => m.z > 10 && m.z < 40),
    m = ALL_MIRRORS[i],
    [x, z] = SHADES[i],
    y = ground(x, z, 1e4);
  Object.assign(g.beam!, { mode: "wince", t: -99 });
  Object.assign(g, { x: x + 0.4, z: z + 9, y: ground(x + 0.4, z + 9, 1e4) });
  const mid = ground(X(m.x), Z(m.z), 1e4) + 2;
  p.run(8, () => void p.shoot([X(m.x), mid, Z(m.z)], "glass", 0.01), () => !!g.props[m.id]);
  assert.ok(g.props[m.id], "three grains and it is gone");
  assert.ok(kinds(g).includes("cut:" + m.id));
  assert.ok(inLight(x, y, z, (id) => !!g.props[id]), "no shade there any more");
  assert.ok(JSON.stringify(sunView(g).props).includes(m.id), "everyone sees it gone");
  const big = GREAT[2];
  Object.assign(g, { x: X(big.x), z: Z(big.z + 14), y: ground(X(big.x), Z(big.z + 14), 1e4) });
  g.kit.mags.glass = 6;
  p.run(3, () => void p.shoot([X(big.x) + 2, ground(X(big.x), Z(big.z), 1e4) + 2, Z(big.z)], "glass", 0.01));
  assert.ok(!g.props[big.id], "the great mirror stands");
});

test("the eye: hard while it is shut; open, three ways to break a lens", () => {
  const set = (g: Sun, mode: "shut" | "open" | "burn") => Object.assign(g.beam!, { mode, t: 0, open: mode === "shut" ? 0 : 1, on: mode === "burn" ? 1 : 0, back: 0 });
  const { g, p } = field("eye");
  put(g, 9, -22);
  const once = (id: "noon" | "glass", mode: "shut" | "open", done: () => boolean) => {
    g.kit.mags = { glass: 6, noon: 3, helion: 99 };
    return p.run(4, () => {
      g.foes = [];
      set(g, mode);
      p.shoot(EYE_AT, id, 0.004);
    }, done);
  };
  once("noon", "shut", () => kinds(g).includes("struck:hard"));
  assert.equal(g.beam!.lens, 0, "shut, it turns even that");
  assert.ok(once("noon", "open", () => g.beam!.lens === 1), "one noon, one lens");
  assert.ok(g.beam!.mode === "shut" && g.beam!.t < 0, "it flinches, for longer than usual");
  assert.ok(g.foes.length >= 2, "and sends men");
  assert.ok(kinds(g).includes("impact:lens"));
  assert.ok(once("glass", "open", () => g.beam!.lens === 2), "six grains");
  // Its own light, on a blade.
  g.foes = [];
  put(g, 9, -12);
  g.sta = 100;
  p.arm = 1;
  p.run(0.3);
  p.arm = 0;
  set(g, "burn");
  p.guard = true;
  const ok = p.run(3, () => {
    g.foes = [];
    if (g.beam!.mode === "burn") Object.assign(g.beam!, { x: g.x, z: g.z, to: [g.x, g.z] });
  }, () => g.beam!.lens === 3);
  p.guard = false;
  assert.ok(ok, "a second of its own light, thrown back");
  assert.ok(kinds(g).includes("parry:light"));
  assert.equal(g.beam!.mode, "dark");
  p.run(3.2);
  assert.equal(g.stage, "dusk");
  g.foes = [];
  p.run(30, undefined, () => g.phase === "done");
  assert.ok(g.save.done.mirrors, "finished");
});

test("left alone the eye opens, warns, burns and shuts, over and over", () => {
  const { g, p } = field("eye");
  const [x, z] = SHADES[ALL_MIRRORS.length + 2];
  Object.assign(g, { x, z, y: ground(x, z, 1e4) });
  const seen: string[] = [];
  p.run((EYE.shut + EYE.open + EYE.burn) * 2 + 2, () => {
    g.foes = [];
    if (seen.at(-1) !== g.beam!.mode) seen.push(g.beam!.mode);
  });
  assert.deepEqual(seen.slice(0, 6), ["shut", "open", "burn", "shut", "open", "burn"]);
  assert.equal(g.hp, C.health, "behind the great mirror it is only a noise");
});

test("friends: each has their own heat, it hunts whoever it can see, and more come out of the gate", () => {
  const { g } = field("glare");
  g.open = true;
  joinParty(g, "f", "Ash", null, 1_700_000_000_000);
  const f = g.party[1],
    [x, z] = SHADES[ALL_MIRRORS.length + GREAT.length + 1];
  put(g, ...OPEN);
  let now = 1_700_000_000_000;
  const run = (s: number) => {
    for (let i = 0; i < s * 120; i++) {
      now += 1000 / 120;
      for (const p of g.party) p.viewed = now;
      Object.assign(f, { x, z, y: ground(x, z, 1e4) });
      if (g.beam!.on < 1 || g.beam!.mode !== "hunt") Object.assign(g.beam!, { on: 1, x: g.x, z: g.z });
      stepSun(g, now);
    }
  };
  run(0.9);
  assert.ok(g.burn > 0.5 && !f.burn, "only the one in the open burns");
  assert.ok(g.lit && !f.lit && g.beam!.prey === g.seat);
  assert.ok(sunView(f).burn === 0 && sunView(f).beam, "and both screens show the light");
  const n = (friends: number) => {
    const { g } = field("eye", { empty: false });
    g.open = true;
    for (let i = 0; i < friends; i++) joinParty(g, "f" + i, "Ash" + i, null, now);
    g.foes = [];
    g.beam!.mode = "open";
    g.beam!.open = 1;
    g.beam!.lens = 0;
    // A lens goes, and the gate opens.
    const p = new Player(g);
    put(g, 9, -22);
    p.run(4, () => {
      for (const q of g.party) q.viewed = p.now;
      Object.assign(g.beam!, { mode: "open", t: 0, open: 1 });
      p.shoot(EYE_AT, "noon", 0.004);
    }, () => g.beam!.lens === 1);
    return g.foes.length;
  };
  assert.equal(n(2) - n(0), 2, "one more for each friend");
});

test("the ridge: four quiet shots leave it asleep; a body found wakes it", () => {
  const down = (f: Foe) => Object.assign(f, { hp: 0, s: "dead", a: 0, atk: null });
  const a = field("ridge", { empty: false });
  assert.equal(a.g.beam!.mode, "dark");
  a.g.queue = [];
  a.p.run(15);
  assert.ok(!a.g.props.alarm && a.g.beam!.mode === "dark", "nobody looks up at the ridge by themselves");
  assert.equal(a.g.foes.filter((f) => f.tag === "post").length, LOOKOUTS.length);
  a.g.foes = a.g.foes.filter((f) => f.tag === "post");
  a.g.foes.forEach(down);
  a.p.run(0.5);
  assert.match(a.g.sub, /not one of them shouted/);
  assert.ok(!a.g.props.alarm && a.g.beam!.mode === "dark");
  a.p.run(4);
  assert.equal(a.g.stage, "glare");
  assert.notEqual(a.g.beam!.mode, "dark", "then it wakes all the same");
  const b = field("ridge", { empty: false });
  b.p.run(0.5);
  // The second lookout, right on the way the patrol goes.
  down(b.g.foes.find((f) => f.tag === "post" && Math.hypot(f.x - X(LOOKOUTS[1][0]), f.z - Z(LOOKOUTS[1][1])) < 2)!);
  b.p.run(45, undefined, () => !!b.g.props.alarm);
  assert.ok(b.g.props.alarm, "found");
  b.p.run(16);
  assert.ok(!/from up here/.test(b.g.sub), "nobody talks of doing it quietly any more");
  assert.notEqual(b.g.beam!.mode, "dark");
});

test("a piece of the eye fills the Long Noon twice as fast, for the whole party", () => {
  const time = (mirrors: boolean) => {
    const save = all();
    if (mirrors) save.done = { mirrors: { t: 1, d: 0 } };
    const { g, p } = field("ridge", { save });
    g.tod = 0.46;
    g.kit.mags.noon = 0;
    const from = g.time;
    p.run(20, () => (g.foes = []), () => g.kit.mags.noon === 1);
    return g.time - from;
  };
  const slow = time(false),
    fast = time(true);
  assert.ok(Math.abs(slow / fast - 2) < 0.1, slow.toFixed(1) + " s, then " + fast.toFixed(1) + " s");
});

test("the mission fits the campaign: earned, on the map, spoken for, and nobody who was past it is locked out", () => {
  const i = CAMPAIGN.findIndex((m) => m.id === "mirrors"),
    m = CAMPAIGN[i];
  assert.equal(CAMPAIGN[i - 1].id, "shadow");
  assert.ok(REGIONS.some((r) => r.by === "mirrors"));
  for (const s of m.stages) {
    assert.ok(stageOf("mirrors", s.id) && LINES[s.id]?.length, "words for " + s.id);
    // Lines are found by the name of the stage alone, so no other mission may use it.
    assert.ok(CAMPAIGN.every((q) => q === m || q.stages.every((o) => o.id !== s.id)), s.id + " is its own");
  }
  const old = readSave({ v: 1, done: { ashes: { t: 1, d: 0 }, horizon: { t: 1, d: 0 }, master: { t: 1, d: 0 }, shadow: { t: 1, d: 0 }, back: { t: 1, d: 0 } }, at: null, echoes: [] });
  for (const id of ["mirrors", "back", "banners"]) assert.ok(unlocked(old, id), id + " stays open to a save from before");
  assert.equal(holderOf(old, REGIONS.find((r) => r.by === "mirrors")!), "throne");
});

for (const guns of [false, true])
  test("one-handed, with " + (guns ? "guns" : "the sword") + ": the field can be finished", () => {
    const save = { ...emptySave(), done: Object.fromEntries(["ashes", "horizon", "master", "shadow"].map((m) => [m, { t: 1, d: 0 }])) };
    const g = newSun(save, 3),
      p = new Player(g);
    sunAct(g, { do: "options", cinema: true });
    sunAct(g, { do: "start", mission: "mirrors" });
    let cut = -9,
      fired = -9;
    // The game walks and turns. All this player does is cut, guard, change weapon and fire.
    const ok = p.run(420, () => {
      if (g.phase === "dead" && g.st > 1.4) p.press("interact");
      p.guard = false;
      p.arm = 0;
      const near = g.foes.filter((f) => f.s !== "dead" && f.seen && Math.hypot(f.x - g.x, f.z - g.z) < 3),
        blow = near.some((f) => (f.s === "wind" || f.s === "strike") && f.a > f.span * 0.7 && !f.atk?.raw),
        shone = g.stage === "eye" && (g.beam!.mode === "burn" || (g.beam!.mode === "open" && g.beam!.t > 1.5));
      const want = guns && (g.stage === "ridge" || (g.stage === "eye" && g.beam!.open > 0.3)) && !near.length ? "noon" : "blade";
      if (g.kit.arm !== want) p.arm = want === "noon" ? 3 : 1;
      if (want === "noon") {
        if (g.kit.arm === "noon" && g.kit.aim > 0.95 && g.kit.mags.noon && g.time - fired > 1.1) (fired = g.time), p.press("fire");
      } else if (blow || shone) p.guard = true;
      else if ((near.length || g.prompt?.act === "slash") && g.time - cut > 0.6) (cut = g.time), p.cut([1, -1, 0][Math.floor(g.time * 3) % 3], -0.4, 0.8);
    }, () => g.phase === "done");
    assert.ok(ok, `${g.stage} ${g.st.toFixed(0)} s, ${g.deaths} deaths`);
    assert.ok(g.deaths < 4, g.deaths + " deaths");
    assert.ok(!sunPhone(g).down);
  });

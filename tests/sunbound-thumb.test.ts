/** SUNBOUND by thumb: the help a phone may ask for, what it must never do, and whole missions with a stick and buttons alone. */
process.env.SPORTLE_TEST = "1";
import test from "node:test";
import assert from "node:assert/strict";
import { BUTTONS, NEUTRAL, crosses, parseInput, qaxis, qmul, wrap, yawTo } from "../src/shared/sunbound.ts";
import { emptySave } from "../src/shared/sunboundstory.ts";
import { newSun, sunAct, sunInput, stepSun, type Sun } from "../src/server/sunbound.ts";
import { Thumb } from "../scripts/sunbound-player.ts";

/** A phone on the training ground, or wherever else, saying only what it is told to. */
function held(mission: string, stage?: string, done: string[] = []) {
  const g = newSun({ ...emptySave(), all: true } as never, 5);
  sunAct(g, { do: "test", mission, stage, done });
  let seq = 0, now = Date.now(), slash = 0;
  const btn = BUTTONS.map(() => 0);
  const send = (o: Record<string, unknown> = {}) => sunInput(g, "phone", { seq: ++seq, t: now, mv: [0, 0], look: [0, 0], btn: [...btn], ready: true, ease: true, ...o }, now);
  const run = (s: number, o: Record<string, unknown> = {}) => { for (let i = 0; i < s * 120; i++) { now += 1000 / 120; if (i % 3 === 0) send(o); stepSun(g, now); } };
  const mouse = (seq: number, x: number) => sunInput(g, "tv", { seq, t: now, mv: [0, 0], look: [x, 0], btn: BUTTONS.map(() => 0), ready: true }, now);
  return { g, run, mouse, press: (b: (typeof BUTTONS)[number]) => btn[BUTTONS.indexOf(b)]++, cut: (o: object = {}) => send({ slash: { id: ++slash, dx: 1, dy: 0, p: 0.62, k: "slash", auto: true, ...o } }) };
}
const foe = (g: Sun, x: number, z: number, more: object = {}) => {
  g.foes = [];
  sunAct(g, { do: "test", foe: { k: "infantry", d: Math.hypot(x, z), side: Math.atan2(x, -z), atk: "", f: 0 } });
  const f = g.foes.at(-1)!;
  Object.assign(f, { s: "idle", a: 0, atk: null, span: 1e6, seen: true, g: null, next: 1e9, ...more });
  return f;
};
const off = (g: Sun, f: { x: number; z: number }) => Math.abs(wrap(yawTo(g.x, g.z, f.x, f.z) - g.yaw));

test("the phone's new wishes are read, and an older page simply has none", () => {
  const p = parseInput({ seq: 1, t: 1, ease: true, go: true, slash: { id: 1, dx: 1, dy: 0, p: 0.5, k: "slash", auto: true } })!;
  assert.deepEqual([p.ease, p.go, p.slash!.auto], [true, true, true]);
  const old = parseInput({ seq: 1, t: 1, slash: { id: 1, dx: 1, dy: 0, p: 0.5, k: "slash" } })!;
  assert.deepEqual([old.ease, old.go, old.slash!.auto], [false, false, undefined]);
});
test("the Cut button finds the way past a guard, and turns to whoever is close", () => {
  for (const guard of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) {
    const { g, run, cut } = held("training");
    run(0.3);
    const f = foe(g, 0.6, -2, { g: guard, guardAt: 1e9 });
    cut();
    assert.ok(g.swing, "it cuts");
    assert.ok(!crosses(f.g ?? guard, Math.atan2(g.swing!.dy, g.swing!.dx)), "along the guard, not across it: " + guard);
  }
  const { g, run, cut } = held("training");
  run(0.3);
  const f = foe(g, 2.4, 0.4);
  const was = off(g, f);
  cut();
  run(0.3);
  assert.ok(was > 1.2 && off(g, f) < 0.4, `from ${was.toFixed(2)} to ${off(g, f).toFixed(2)}`);
});
test("Aim finds a target and lets go of it; pointing or cutting with the phone never turns the view", () => {
  const { g, run, press } = held("training", undefined, ["ashes", "horizon", "master", "shadow"]);
  run(0.3);
  press("arm");
  run(1.2);
  assert.notEqual(g.kit.arm, "blade");
  const f = foe(g, 5, -12), was = off(g, f);
  run(0.8, { guard: true });
  assert.ok(was > 0.3 && off(g, f) < 0.06, "it is on the target");
  assert.equal(g.lock, f.id);
  run(0.2);
  assert.equal(g.lock, 0, "and free again when Aim is let go");
  g.foes = [];
  const yaw = g.yaw;
  for (let i = 0; i < 20; i++) run(0.05, { q: qmul(qaxis([0, 1, 0], 0.5 * Math.sin(i)), NEUTRAL), off: [0, 0, 0] });
  assert.equal(g.yaw, yaw, "the hand points; the view stays");
});
test("a thumb on the look pad has the view to itself", () => {
  const { g, run } = held("training");
  run(0.3);
  foe(g, 3, -3);
  for (let i = 1; i < 30; i++) run(0.05, { look: [-0.01 * i, 0] });
  assert.ok(Math.abs(g.yaw + 0.29) < 0.002, "looking away stays looking away: " + g.yaw.toFixed(2));
});
test("without asking for help nothing helps", () => {
  const { g, run } = held("training");
  run(0.3, { ease: false });
  foe(g, 3, -3);
  const yaw = g.yaw;
  run(1, { ease: false });
  assert.equal(g.yaw, yaw);
});
// One of each kind of place: open ground, chains, terraces under water, decks, an army, a tower.
for (const [id, go] of [["ashes", false], ["shadow", true], ["tide", true], ["fleet", true], ["r_drop", false], ["r_shore", false]] as const)
  test(`${id} can be played to its end with a stick and buttons${go ? ", walking by itself" : ""}`, () => {
    const c = id.startsWith("r_") ? "reenacted" : "original", g = newSun({ ...emptySave(c), all: true }, 7);
    sunAct(g, { do: "test", campaign: c, mission: id });
    g.level = "story";
    const p = new Thumb(g);
    p.go = go;
    assert.ok(p.run(1200, () => p.follow(), () => { if (g.phase === "dead" && g.st > 1.3) sunAct(g, { do: "retry" }); return g.phase === "done" || g.mission !== id; }), `${g.stage} at ${g.x.toFixed(0)} ${g.z.toFixed(0)}`);
  });
test("with a mouse turning the view, no phone help and no lock ever pulls it back", () => {
  const { g, run, mouse: say } = held("training");
  run(0.3);
  foe(g, 3, -3);
  let seq = 0, x = 0;
  const mouse = (dx: number) => { x += dx; assert.ok(say(++seq, x), "taken in"); };
  mouse(0);
  run(0.03);
  for (let i = 0; i < 40; i++) { mouse(-0.08); run(0.025); }
  const yaw = g.yaw;
  run(3);
  assert.equal(g.yaw, yaw, "turned away with the mouse, it stays turned away");
  run(0.5, { guard: true });
  assert.equal(g.yaw, yaw, "and Guard on the phone doesn't fetch it back either");
  const f = foe(g, 0, -6);
  g.yaw = 0;
  g.lock = f.id;
  for (let i = 0; i < 4; i++) { mouse(0.04); run(0.025); }
  assert.equal(g.lock, f.id, "a small movement keeps the lock");
  for (let i = 0; i < 14; i++) { mouse(0.08); run(0.025); }
  assert.equal(g.lock, 0, "turning well away lets go of it");
});

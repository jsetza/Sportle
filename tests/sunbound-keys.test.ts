// SUNBOUND from a keyboard and mouse: which key does what, how a click becomes a cut, the taking
// and giving back of the mouse, and the words that name keys. A clock and a page are made up here;
// what the controls send goes through the real server.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { BUTTONS, type SunView } from "../src/shared/sunbound.ts";
import { GUN } from "../src/shared/sunboundarms.ts";
import { emptySave } from "../src/shared/sunboundstory.ts";
import { REGIONS } from "../src/shared/sunboundwar.ts";
import { newSun, stepSun, sunAct, sunInput, sunView } from "../src/server/sunbound.ts";
import { ACTIONS, Bindings, CLICK, CUTS, FLOW, GROUPS, clickCut, nameOf, plain, usable, words, type Action } from "../src/client/sunboundkeys.ts";
import { Controls, Doubt, type HandOptions } from "../src/client/sunboundinput.ts";
import { TIPS, Tips } from "../src/client/sunboundhud.ts";
import { namePlaces } from "../src/client/sunboundwarmap.ts";

let clock = 1000;
mock.method(performance, "now", () => clock);
const page = { pointerLockElement: null as unknown, hasFocus: () => true };
Object.assign(globalThis, { document: page });

const USUAL: HandOptions = { mouse: 1, aimSpeed: 0.7, invert: false, raw: false, sprintTap: false, guardTap: false, draw: false };
/** A page with SUNBOUND on it, and hands on the desk. */
function desk(o: { opt?: Partial<HandOptions>; keys?: Bindings; mission?: string; stage?: string; locked?: boolean; late?: number } = {}) {
  const g = newSun({ ...emptySave(), all: true, at: { m: o.mission ?? "ashes", s: o.stage ?? "cross", t: 0, d: 0 } }, 5);
  sunAct(g, { do: "continue" });
  g.foes = [];
  Object.assign(g.props, { stalkers: 1, third: 1, wave1: 1, wave2: 1, duelist: 1 });
  let v: SunView = sunView(g),
    now = 1_700_000_000_000,
    seq = 0;
  const state = { playing: true, turning: false, asked: 0, paused: 0, map: 0, look: [0, 0] as [number, number] };
  const canvas = { requestPointerLock: () => (state.asked++, Promise.resolve()) } as unknown as HTMLCanvasElement;
  page.pointerLockElement = o.locked === false ? null : canvas;
  // A slow line or a slow computer: `late` ms go by between doing something and seeing it.
  const half = (o.late ?? 0) / 2,
    up: [number, Record<string, unknown>][] = [],
    down: [number, SunView][] = [];
  const send = () => {
    const m = { seq: ++seq, t: now, look: state.look, ready: true, view: half ? v.time : g.time, ...c.packet(seq) };
    if (half) up.push([clock + half, structuredClone(m)]);
    else sunInput(g, "tv", m, now);
  };
  const c: Controls = new Controls(
    {
      canvas, opt: { ...USUAL, ...o.opt }, view: () => v, playing: () => state.playing, turning: () => state.turning,
      turn: (x, y) => {
        state.look[0] += x;
        state.look[1] += y;
      },
      send, skip: () => {}, pause: () => void state.paused++, map: () => void state.map++, camera: () => {}, photo: () => {}, route: () => {}, pose: () => {},
    },
    o.keys ?? new Bindings(),
  );
  const d = {
    g, c, canvas, state,
    get v() {
      return v;
    },
    /** Frames of the page and ticks of the server, on one clock. */
    wait(ms: number) {
      for (let left = ms; left > 0; left -= 8) {
        const dt = Math.min(8, left);
        clock += dt;
        now += dt;
        c.frame(clock, dt / 1000);
        send();
        while (up.length && up[0][0] <= clock) sunInput(g, "tv", up.shift()![1], now);
        g.foes = [];
        stepSun(g, now);
        down.push([clock + half, sunView(g)]);
        while (down.length && down[0][0] <= clock) v = down.shift()![1];
      }
    },
    mouse(x: number, y: number, target: unknown = canvas) {
      c.mousemove({ movementX: x, movementY: y, target } as unknown as MouseEvent);
    },
    down: (button = 0, ctrlKey = false) => c.mousedown({ button, ctrlKey, preventDefault() {} } as unknown as MouseEvent),
    up: (button = 0) => c.mouseup({ button, preventDefault() {} } as unknown as MouseEvent),
    wheel: (deltaY: number, deltaMode = 0) => c.wheelTurn({ deltaY, deltaMode, preventDefault() {} } as unknown as WheelEvent),
    tap(code: string, ms = 60) {
      assert.ok(c.press(code), code + " does something");
      d.wait(ms);
      c.lift(code);
    },
    slash: () => c.packet().slash,
  };
  d.wait(700);
  g.queue = [];
  return d;
}
const near = (a: number, b: number, by = 0.02) => Math.abs(a - b) <= by;

test("every action has a key to start with, no key has two, and none belongs to the browser", () => {
  const codes = ACTIONS.flatMap((a) => [...a.keys]);
  assert.equal(new Set(codes).size, codes.length);
  for (const c of codes) assert.ok(usable(c), c);
  for (const a of ACTIONS) assert.ok(a.keys.length >= 1 && a.keys.length <= 2 && GROUPS.includes(a.group), a.id);
  for (const c of ["Escape", "MetaLeft", "ControlLeft", "AltRight", "F5", "CapsLock", "", "Key W", "<b>"]) assert.ok(!usable(c), c);
  // All eight ways to cut are there.
  assert.equal(new Set(Object.values(CUTS).map((c) => c!.join())).size, 8);
});

test("keys can be changed, are remembered, and never do two things", () => {
  const k = new Bindings();
  assert.equal(k.save(), "{}");
  assert.ok(!k.changed);
  assert.equal(k.bind("dodge", 1, "Period"), null, "nothing used that one");
  assert.equal(k.bind("dodge", 0, "KeyE"), "interact", "and it says who lost it");
  assert.deepEqual([k.of("KeyE"), k.of("Space"), k.key("interact")], ["dodge", null, ""]);
  assert.equal(k.bind("dodge", 0, "Period"), null, "from one place to the other");
  assert.deepEqual(k.map.dodge, ["Period", ""]);
  assert.equal(k.bind("dodge", 0, "Escape"), null);
  assert.equal(k.key("dodge"), "Period", "Escape always pauses");
  const again = new Bindings(k.save());
  assert.deepEqual(again.map, k.map);
  assert.ok(again.changed);
  // A key the player gave away stays given away, even where something new would start with it.
  const old = new Bindings(JSON.stringify({ sprint: ["KeyG", ""] }));
  assert.deepEqual([old.of("KeyG"), old.key("throw")], ["sprint", ""]);
  k.reset();
  assert.ok(!k.changed && k.of("Space") === "dodge");
  for (const bad of ["", "{", "[]", "7", "null", '{"dodge":"Space"}', '{"dodge":["Escape",""]}', '{"dodge":[1,2]}', '{"nope":["KeyA",""]}', '{"__proto__":["KeyA",""]}'])
    assert.equal(new Bindings(bad).save(), "{}", bad);
  const twice = new Bindings('{"dodge":["KeyB","KeyB"],"lock":["KeyB",""]}');
  assert.equal([...Object.values(twice.map)].flat().filter((c) => c === "KeyB").length, 1);
});

test("keys are called what is printed on them", () => {
  const k = new Bindings();
  assert.equal(k.name("attack"), "Left click or Enter");
  assert.equal(k.name("sprint"), "Shift or Right Shift");
  // A French keyboard: the key where W is types Z.
  k.learn("KeyW", "z");
  k.learn("Digit1", "&");
  k.learn("Space", " ");
  k.learn("Enter", "Enter");
  assert.deepEqual([k.label("KeyW"), k.label("Digit1"), k.label("Space"), k.label("Enter")], ["Z", "&", "Space", "Enter"]);
  assert.equal(plain("{move} walks.", k), "Z A S D walks.");
  assert.equal(plain("{throw} throws.", null), "Throw throws.");
  k.clear("drink", 0);
  assert.equal(plain("{drink}", k), "(no key)");
  assert.deepEqual(words("Press {act} now {what}", k), [{ t: "Press ", key: false }, { t: "E", key: true }, { t: " now {what}", key: false }]);
  assert.equal(nameOf("drink"), "Drink");
});

test("a click goes the way the hand was going, or the feet, or flows on from the last one", () => {
  const flick = clickCut([30, -30, Math.hypot(30, 30)], 60, [0, 0], 0);
  assert.ok(flick.how === "flick" && near(flick.dx, Math.SQRT1_2) && near(flick.dy, -Math.SQRT1_2));
  assert.ok(clickCut([200, 0, 200], 60, [0, 0], 0).p > clickCut([20, 0, 20], 60, [0, 0], 0).p, "faster is harder");
  assert.equal(clickCut([3, 4, 5], 60, [0, 0], 0).how, "flow", "a tremble is not a direction");
  assert.deepEqual([clickCut([0, 0, 0], 60, [1, 1], 0).dx > 0.9, clickCut([0, 0, 0], 60, [-1, 0], 0).dx < -0.9, clickCut([0, 0, 0], 60, [0, -1], 0).dy < -0.9], [true, true, true]);
  // Clicking on and on never cuts the same line twice running: a guard along one line can't stop it.
  for (let n = 0; n < FLOW.length * 2; n++) {
    const a = clickCut([0, 0, 0], 60, [0, 0], n),
      b = clickCut([0, 0, 0], 60, [0, 0], n + 1);
    assert.ok(Math.abs(a.dx * b.dx + a.dy * b.dy) < 0.93, "cuts " + n + " and " + (n + 1));
    assert.ok(near(Math.hypot(a.dx, a.dy), 1));
  }
});

test("a click cuts by itself, at once, with no dragging and no letting go", () => {
  const d = desk();
  assert.equal(d.v.kit.arm, "blade");
  d.down();
  assert.ok(!d.slash(), "a moment to see where the hand is going");
  d.wait(CLICK.after + 9);
  assert.ok(d.slash(), "still held down, and it has cut");
  assert.ok(d.g.swing, "the server swings");
  d.up();
  const first = d.slash()!;
  d.wait(400);
  assert.equal(d.c.packet().slash, undefined, "sent for long enough to arrive, then no more");
  d.down();
  d.wait(CLICK.after + 9);
  d.up();
  const second = d.slash()!;
  assert.ok(second.id > first.id && Math.abs(second.dx * first.dx + second.dy * first.dy) < 0.93, "another line");
});

test("a flick just before or just after the click aims the cut, and the mouse turns the view as it always does", () => {
  // Before.
  let d = desk();
  for (let i = 0; i < 5; i++) d.wait(8), d.mouse(-12, 0);
  const turned = d.state.look[0];
  d.down();
  assert.ok(d.slash() && d.slash()!.dx < -0.99, "known already: it cuts at once");
  d.up();
  d.mouse(-40, 0);
  assert.ok(near((d.state.look[0] - turned) / (-40 * 0.0021), 1), "the same movement turns it as far, cutting or not");
  // After.
  d = desk();
  d.down();
  d.wait(16);
  d.mouse(2, 24);
  assert.ok(d.slash() && d.slash()!.dy < -0.98, "down");
  // Long before: that was looking round.
  d = desk();
  for (let i = 0; i < 5; i++) d.wait(8), d.mouse(-12, 0);
  d.wait(CLICK.before + 20);
  d.down();
  d.wait(CLICK.after + 9);
  assert.ok(d.slash()!.dx > 0, "the first of the cuts that flow");
  // Upside down, for those who fly.
  d = desk({ opt: { invert: true, mouse: 2 } });
  d.mouse(10, 10);
  assert.ok(near(d.state.look[0], 0.042, 1e-6) && near(d.state.look[1], 0.042, 1e-6));
});

test("held, the click gathers light, and letting go strikes with it", () => {
  const d = desk();
  d.down();
  d.wait(CLICK.after + 9);
  const id = d.slash()!.id;
  assert.ok(!d.c.packet().still);
  d.wait(CLICK.hold * 2);
  assert.ok(d.c.packet().still, "gathering");
  d.wait(1200);
  assert.ok(d.g.focus > 0.5, "the server counts it: " + d.g.focus.toFixed(2));
  d.up();
  assert.ok(d.slash()!.id > id && d.slash()!.p === 1, "all of it");
  d.wait(60);
  assert.ok(!d.c.packet().still);
});

test("the older way still works: hold the button and draw the cut", () => {
  const d = desk({ opt: { draw: true } });
  d.down();
  d.wait(30);
  const look = d.state.look[0];
  d.mouse(30, 0), d.wait(10), d.mouse(30, 0);
  assert.ok(!d.slash() && d.state.look[0] === look, "the view holds still while the line is drawn");
  d.mouse(40, 0);
  assert.ok(d.slash()!.dx > 0.99, "it goes as soon as the line is clear");
  d.up();
  d.wait(500);
  d.down();
  d.wait(30);
  d.up();
  assert.ok(d.slash(), "and a plain click is a cut here too");
});

test("cutting keys, and arrow keys to look: the whole game without a mouse", () => {
  const d = desk({ locked: false });
  for (const [a, [x, y]] of Object.entries(CUTS) as [Action, [number, number]][]) {
    d.tap(d.c.keys.key(a));
    const s = d.slash()!,
      l = Math.hypot(x, y);
    assert.ok(near(s.dx, x / l) && near(s.dy, y / l), nameOf(a));
    d.wait(420);
  }
  d.tap("KeyC");
  assert.equal(d.slash()!.k, "thrust");
  const [x, y] = d.state.look;
  d.c.press("ArrowRight"), d.c.press("ArrowUp");
  d.wait(500);
  d.c.lift("ArrowRight"), d.c.lift("ArrowUp");
  assert.ok(near(d.state.look[0] - x, 0.95, 0.05) && d.state.look[1] - y > 0.5);
  d.c.press("Enter");
  d.wait(CLICK.after + 9);
  assert.ok(d.slash(), "Enter cuts as a click does");
});

test("weapons by key and by wheel; a click fires, held it fires on, a cut brings the sword back", () => {
  const d = desk();
  d.tap("Digit2");
  assert.equal(d.c.holding, "glass", "the page knows before the server says so");
  d.wait(500);
  assert.equal(d.g.kit.arm, "glass");
  assert.equal(d.c.trigger(clock), null);
  const slash = d.c.slashId;
  d.down();
  assert.equal(d.c.trigger(clock), "glass", "the flash doesn't wait for the server");
  assert.ok(d.c.packet().hold);
  d.wait(60);
  assert.equal(d.g.kit.mags.glass, GUN.glass.mag - 1);
  assert.ok(d.c.confirm() && !d.c.confirm(), "one shot shown, one answered");
  d.wait(1000);
  assert.ok(d.g.kit.mags.glass <= GUN.glass.mag - 4, "it fires on: " + d.g.kit.mags.glass);
  d.up();
  assert.equal(d.c.slashId, slash, "and none of it was a cut");
  const left = d.g.kit.mags.glass;
  d.tap("KeyR");
  d.wait(2600);
  assert.ok(d.g.kit.mags.glass > left, "refilled");
  d.down(2);
  d.wait(400);
  assert.ok(d.g.kit.aim > 0.95, "right click aims");
  const look = d.state.look[0];
  d.mouse(100, 0);
  assert.ok(near((d.state.look[0] - look) / 0.21, GUN.glass.zoom * USUAL.aimSpeed, 0.03), "finer through the sights");
  d.up(2);
  d.wait(300);
  d.tap("KeyJ");
  assert.equal(d.c.holding, "blade");
  d.wait(400);
  assert.equal(d.g.kit.arm, "blade");
  // The wheel: one notch, one weapon, round and round.
  const seen: string[] = [];
  for (let i = 0; i < 4; i++) {
    d.wheel(100);
    d.wheel(20);
    seen.push(d.c.holding);
    d.wait(500);
    assert.equal(d.g.kit.arm, seen.at(-1));
  }
  assert.deepEqual(seen, ["glass", "noon", "blade", "glass"]);
  d.wheel(-3, 1);
  d.wait(500);
  assert.equal(d.g.kit.arm, "blade", "a wheel that counts in lines, the other way");
});

test("however late the picture is, a click uses what was asked for last", () => {
  const d = desk({ late: 1000 });
  const click = () => (d.down(), d.wait(70), d.up());
  d.wait(1100);
  const cuts = d.c.slashId;
  d.tap("Digit2");
  d.wait(500);
  assert.equal(d.v.kit.arm, "blade", "the picture hasn't heard of the gun");
  click();
  d.wait(1200);
  assert.equal(d.c.slashId, cuts, "the click was a shot, not a cut");
  assert.deepEqual([d.g.kit.arm, d.v.kit.arm, d.g.kit.mags.glass], ["glass", "glass", GUN.glass.mag - 1]);
  d.tap("KeyJ");
  d.wait(500);
  assert.equal(d.v.kit.arm, "glass", "nor of the cut that put it away");
  click();
  d.wait(1200);
  assert.deepEqual([d.c.slashId, d.g.kit.arm], [cuts + 2, "blade"], "so the next click cuts as well");
  // A click still waiting for the hand, then a weapon key: both happen, in that order.
  d.down();
  d.c.press("Digit3");
  d.up(), d.c.lift("Digit3");
  assert.deepEqual([d.c.slashId, d.c.holding], [cuts + 3, "noon"]);
  d.wait(1600);
  assert.deepEqual([d.g.kit.arm, d.g.kit.mags.noon], ["noon", GUN.noon.mag]);
  // Asking for what isn't carried changes nothing.
  d.tap("Digit1");
  d.g.save = emptySave();
  d.wait(1200);
  assert.ok(!d.v.kit.has.includes("noon"));
  d.tap("Digit3");
  assert.equal(d.c.holding, "blade");
  const q = desk({ mission: "master", stage: "oath", late: 900 });
  for (let i = 0; i < 12 && !q.g.choice; i++) q.wait(1000);
  q.wait(1400);
  q.tap("ArrowLeft", 20);
  q.tap("Enter", 40);
  q.wait(2400);
  assert.equal(q.g.save.picks?.oath, "return", "and an answer given in a hurry is still an answer");
});
test("a throw is aimed while the key is down, thrown when it comes up, and can be thought better of", () => {
  const d = desk();
  const most = d.g.kit.stock.sink;
  d.c.press("KeyG");
  d.wait(300);
  assert.ok(d.c.throwing && d.g.kit.stock.sink === most, "only the arc so far");
  d.c.lift("KeyG");
  d.wait(100);
  assert.ok(!d.c.throwing && d.g.kit.stock.sink === most - 1);
  d.wait(600);
  d.c.press("KeyG");
  d.wait(100);
  d.down(2);
  d.up(2);
  d.c.lift("KeyG");
  d.wait(200);
  assert.equal(d.g.kit.stock.sink, most - 1, "right click takes it back");
  d.tap("Digit4");
  d.wait(100);
  assert.equal(d.v.kit.gear, "mirage");
  d.g.hp = 40;
  d.tap("KeyH");
  d.wait(1600);
  assert.ok(d.g.hp > 40, "and a drink");
});

test("sprint and guard: held, or pressed once", () => {
  let d = desk();
  d.c.press("KeyW"), d.c.press("ShiftLeft");
  assert.ok(d.c.packet().sprint && d.c.packet().mv[1] === 1);
  d.c.lift("ShiftLeft");
  assert.ok(!d.c.packet().sprint);
  d.down(2);
  d.wait(60);
  assert.ok(d.v.guard);
  d.up(2);
  d.wait(60);
  assert.ok(!d.v.guard);
  // Control and click is a right click on a Mac, however it is let go.
  d.down(0, true);
  assert.ok(d.c.packet().guard && !d.slash());
  d.up(0);
  assert.ok(!d.c.packet().guard);
  d = desk({ opt: { sprintTap: true, guardTap: true } });
  d.c.press("KeyW");
  d.tap("ShiftLeft", 16);
  assert.ok(d.c.packet().sprint, "on, with the key let go");
  d.c.lift("KeyW");
  d.c.packet();
  d.c.press("KeyW");
  assert.ok(!d.c.packet().sprint, "standing still ends it");
  d.tap("KeyZ", 16);
  assert.ok(d.c.packet().guard);
  d.tap("KeyZ", 16);
  assert.ok(!d.c.packet().guard);
});

test("the mouse is taken with a click that does nothing else, and given back by pausing", () => {
  const d = desk({ locked: false });
  d.wait(2000);
  assert.ok(d.c.freeSince > 0, "the page can say that the mouse is loose");
  d.mouse(50, 0, {});
  assert.equal(d.state.look[0], 0, "moving over a button turns nothing");
  d.down();
  assert.equal(d.state.asked, 1);
  page.pointerLockElement = d.canvas;
  d.c.lockChanged();
  d.up();
  d.wait(CLICK.after + 20);
  assert.ok(!d.slash() && d.c.freeSince === 0, "that click only took the mouse");
  d.down();
  d.wait(CLICK.after + 20);
  d.up();
  assert.ok(d.slash(), "the next one cuts");
  // Escape gives the mouse back without telling anyone: the game pauses.
  page.pointerLockElement = null;
  d.c.lockChanged();
  assert.equal(d.state.paused, 1);
  d.c.press("KeyW"), d.c.press("KeyZ"), d.c.press("KeyG");
  d.state.playing = false;
  d.c.release();
  const p = d.c.packet();
  assert.ok(!p.guard && !p.sprint && !p.hold && !p.still && !d.c.throwing && p.mv.join() === "0,0", "nothing stays held down");
  const gone = d.g.kit.stock.sink;
  d.c.lift("KeyG");
  assert.equal(d.c.packet().btn[BUTTONS.indexOf("throw")], 0);
  assert.equal(d.g.kit.stock.sink, gone);
  d.state.playing = true;
  d.tap("KeyM");
  assert.equal(d.state.map, 1);
});

test("a browser that won't give the mouse up is played by cursor and keys", async () => {
  const d = desk({ locked: false });
  (d.canvas as unknown as { requestPointerLock: () => Promise<void> }).requestPointerLock = () => Promise.reject(Error("no"));
  // The page's timer is asked for once, for one more try.
  Object.assign(globalThis, { window: { setTimeout: () => 0 } });
  for (let i = 0; i < 2; i++) {
    d.down(), d.up();
    await Promise.resolve(), await Promise.resolve(), await Promise.resolve();
  }
  d.wait(2500);
  assert.equal(d.c.freeSince, 0, "no use in asking again and again");
  const id = d.c.slashId;
  d.mouse(20, 0);
  assert.ok(d.state.look[0] > 0, "over the picture, the cursor turns the view");
  d.wait(200);
  d.down();
  d.wait(CLICK.after + 9);
  d.up();
  assert.ok(d.c.slashId > id, "and clicks cut");
});

test("a press while the browser is still answering about the mouse counts, and never pauses the game", async () => {
  const d = desk({ locked: false }),
    mouse = d.canvas as unknown as { requestPointerLock: () => Promise<void> },
    turn = async () => { for (let i = 0; i < 4; i++) await Promise.resolve(); };
  mouse.requestPointerLock = () => Promise.reject(Error("no"));
  Object.assign(globalThis, { window: { setTimeout: () => 0 } });
  for (let i = 0; i < 2; i++) {
    d.down(), d.up();
    await turn();
  }
  let asked = 0,
    refuse = (_: Error) => {};
  mouse.requestPointerLock = () => (asked++, new Promise<void>((_, no) => (refuse = no)));
  d.down(), d.up();
  d.down(2);
  assert.equal(asked, 1, "one request at a time");
  // Asked twice, Chromium reports a change although nobody has the mouse: that is not Escape.
  d.c.lockChanged();
  assert.equal(d.state.paused, 0);
  assert.ok(d.c.packet().guard, "the right button guards");
  d.up(2);
  refuse(Error("no"));
  await turn();
  d.down();
  assert.equal(asked, 2, "answered: it can be asked again");
  // Taken after all, and then lost: that is Escape.
  page.pointerLockElement = d.canvas;
  d.c.lockChanged();
  page.pointerLockElement = null;
  d.c.lockChanged();
  assert.equal(d.state.paused, 1);
});

test("a question is answered by a flick, by the arrow keys, or by the feet, never by accident", () => {
  const d = desk({ mission: "master", stage: "oath" });
  for (let i = 0; i < 12 && !d.g.choice; i++) d.wait(1000);
  d.wait(300);
  const on = () => sunView(d.g).choice?.on;
  assert.equal(on(), 0, "it is asked");
  assert.equal(d.c.holding, "blade");
  d.down();
  d.wait(180);
  d.up();
  assert.ok(!d.slash() && clock - d.c.nudge < 400, "a click that goes nowhere answers nothing, and says so");
  d.tap("Enter");
  d.wait(300);
  assert.equal(on(), 0, "nor does Enter with nothing picked");
  d.down();
  d.mouse(-25, 3);
  d.wait(60);
  d.up();
  d.wait(700);
  assert.equal(on(), -1, "a flick picks");
  const look = d.state.look[0];
  d.tap("ArrowRight", 300);
  d.wait(500);
  assert.equal(on(), 1, "so do the arrow keys, and minds can be changed");
  assert.equal(d.state.look[0], look, "which turn nothing meanwhile");
  d.c.press("KeyA");
  d.down();
  d.wait(180);
  d.up(), d.c.lift("KeyA");
  d.wait(600);
  assert.equal(on(), -1, "or a step to the side with the click");
  assert.equal(d.g.save.picks?.oath, undefined);
  d.tap("Enter");
  d.wait(900);
  assert.equal(d.g.save.picks?.oath, "return", "Enter swears to what is picked");
  // All of it in a hurry: the pick, and Enter over and over straight after.
  const h = desk({ mission: "master", stage: "oath" });
  for (let i = 0; i < 12 && !h.g.choice; i++) h.wait(1000);
  h.wait(200);
  h.tap("ArrowRight", 20);
  for (let i = 0; i < 6; i++) h.tap("Enter", 40), h.wait(60);
  h.wait(700);
  assert.equal(h.g.save.picks?.oath, "claim");
});

test("tips: said once each, about what is in the hand, and never over anything else", () => {
  const keys = new Bindings();
  for (const t of TIPS) {
    for (const s of [t.keys, t.phone]) {
      if (!s) continue;
      for (const k of [keys, null]) assert.ok(!/[{}]/.test(plain(s, k)), t.id + ": " + plain(s, k));
      assert.ok(plain(s, keys).length < 150, t.id + " is too long to read in a fight");
    }
    assert.ok(!t.phone || !/\{/.test(t.phone), t.id + ": the phone's words name the phone's own buttons");
  }
  const d = desk();
  d.wait(5200);
  const tips = new Tips(null),
    v = { ...d.v, card: null, bars: 0 } as SunView;
  assert.equal(tips.step(v, 0, false), "", "nobody near, nothing to say");
  const foe = { id: 1, k: "infantry", s: "circle", x: v.x + 3, z: v.z, seen: true, g: null, heavy: false } as unknown as SunView["foes"][number];
  const busy = { ...v, foes: [foe] };
  assert.match(tips.step(busy, 10, false), /Flick the mouse/);
  assert.match(tips.step(busy, 11300, false), /Flick the mouse/);
  assert.equal(tips.step(busy, 11700, false), "", "it leaves, and there is a rest before the next");
  assert.notEqual(tips.step({ ...busy, foes: [foe, { ...foe, id: 2 }] }, 20000, false), "");
  assert.ok(tips.save().split(" ").includes("cut"));
  const later = new Tips(tips.save() + " made-up");
  assert.doesNotMatch(later.step(busy, 0, false), /Flick/);
  assert.ok(!later.save().includes("made-up"));
  // Put away before it could be read: it may be said again.
  const gun = { ...v, kit: { ...v.kit, arm: "glass" as const } },
    t = new Tips(null);
  assert.match(t.step(gun, 0, false), /fires/);
  assert.equal(t.step(v, 500, false), "");
  assert.match(t.step(gun, 1500, true), /Point with the phone/);
  assert.equal(new Tips(null).step({ ...gun, card: ["A card"] }, 0, false), "");
});

test("names on the war map stay clear of one another at every size", () => {
  for (const [w, h] of [[1300, 800], [900, 554], [650, 400]]) {
    const at = (r: (typeof REGIONS)[number]): [number, number] => [((r.x + 7300) / 10400) * w, ((r.z + 4100) / 6400) * h],
      half = (s: string) => s.length * 5.6 * Math.max(0.55, w / 1300);
    const places = namePlaces(at, half, w, h);
    assert.equal(places.length, REGIONS.length);
    if (w < 1000) continue;
    REGIONS.forEach((a, i) =>
      REGIONS.forEach((b, j) => {
        if (j <= i) return;
        const apart = Math.abs(places[i][0] - places[j][0]) >= half(a.name) + half(b.name) || Math.abs(places[i][1] - places[j][1]) >= 26;
        assert.ok(apart, a.name + " runs into " + b.name);
      }),
    );
  }
});

test("a false jump of the mouse is dropped, a real flick is kept whole", () => {
  const steady = new Doubt();
  let sum = 0;
  for (let i = 0; i < 40; i++) {
    // Turning gently to the right; the browser throws in one huge step the other way.
    const got = steady.take(i === 20 ? -640 : 6, 0, i * 8);
    if (got) sum += got[0];
  }
  assert.equal(sum, 39 * 6);
  // Out of a standing start, as hard as a hand can: nothing of it is lost.
  const hard = new Doubt();
  sum = 0;
  [180, 420, 610, 380, 90, 10].forEach((x, i) => (sum += hard.take(x, 0, 1000 + i * 16)?.[0] ?? 0));
  assert.equal(sum, 1690);
  // Alone, out of nowhere, and then stillness.
  const alone = new Doubt();
  assert.equal(alone.take(820, 310, 5000), null);
  assert.deepEqual(alone.take(2, 0, 5300), [2, 0]);
});

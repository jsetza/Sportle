// SUNBOUND's guide and opening looks: every stage says what to do next and where, somebody who
// only follows it can finish every mission, and a look at a place costs nobody anything.
import test from "node:test";
import assert from "node:assert/strict";
import { TUNING as C } from "../src/shared/sunbound.ts";
import { GUIDE_KINDS, LINGER, REVEALS, STEPS, cuesOf, type Guide } from "../src/shared/sunboundguide.ts";
import { ALL_MISSIONS, MISSIONS, emptySave, routeOf } from "../src/shared/sunboundstory.ts";
import { ground, height } from "../src/shared/sunboundworld.ts";
import { joinParty, newSun, stepSun, sunAct, sunInput, sunPhone, sunView, type Sun } from "../src/server/sunbound.ts";
import { guide, guided } from "../src/server/sunboundguide.ts";
import { Player } from "../scripts/sunbound-player.ts";

const all = () => ({ ...emptySave(), all: true });
const STAGES = ALL_MISSIONS.flatMap((m) => m.stages.map((s) => m.id + "." + s.id));

test("every stage of every mission has its words and its reader, and nothing else does", () => {
  for (const k of STAGES) {
    assert.ok(STEPS[k]?.length, "no words for " + k);
    assert.ok(guided(k), "nothing reads " + k);
  }
  for (const k of Object.keys(STEPS)) assert.ok(STAGES.includes(k), "words for a stage that isn't there: " + k);
  for (const l of Object.values(STEPS).flat()) assert.ok(l.length <= 48 && !/[{}]|→|\d of/.test(l), l);
  for (const m of MISSIONS) assert.ok(m.stages.some((s) => s.id === REVEALS[m.id]?.stage), "no look at " + m.id);
});

/** What must always hold of a step, wherever the player is. */
function sound(g: Sun, s: Guide | null) {
  const where = g.mission + "." + g.stage + " " + g.st.toFixed(1);
  assert.ok(s, "nothing to do at " + where);
  assert.ok(GUIDE_KINDS.includes(s.k), where);
  assert.ok(s.id.startsWith(g.mission + "." + g.stage + ":"), s.id);
  assert.ok(s.t && !/undefined|NaN|\{(?!sheathe\})/.test(s.t + (s.why ?? "")), where + " " + s.t);
  if (["route", "act", "cut", "hold", "aim"].includes(s.k) && s.id !== "ashes.fall:lever" && s.id !== "ashes.blade:grip") assert.ok(s.at, where + " " + s.t + " is nowhere");
  if (s.k === "duel") assert.equal(s.at, undefined, "a travel mark on one opponent");
  if (s.k === "choice" || s.k === "auto" || s.k === "wait") assert.equal(s.at, undefined, where);
  if (s.of !== undefined) assert.ok(s.n! >= 0 && s.n! <= s.of, where + " " + s.n + " of " + s.of);
  if (s.pct !== undefined) assert.ok(s.pct >= 0 && s.pct <= 100, where);
  if (s.left !== undefined) assert.ok(s.left >= 0 && s.left < 200, where + " " + s.left);
  if (!s.at) return;
  assert.ok(s.at.every(Number.isFinite), where);
  if (g.mode === "walk" && (s.k === "route" || s.k === "hold")) {
    const f = ground(s.at[0], s.at[2], s.at[1] + 0.5);
    assert.ok(s.at[1] > f - 0.6 && s.at[1] < f + 3.2, `${where} ${s.t}: mark ${s.at[1]} over ${f}`);
  }
}
/** Somebody who has never played: only the guide, and the way it points. */
function followed(mission: string, seconds: number, seed = 7) {
  const g = newSun(all(), seed);
  g.level = "story";
  sunAct(g, { do: "start", mission });
  const p = new Player(g);
  const seen: string[] = [];
  let flips = 0,
    last = "",
    before = "",
    at = -9;
  p.run(seconds, () => {
    g.hp = 100;
    const s = guide(g);
    if (g.phase === "play") {
      sound(g, s);
      if (s!.id !== last) {
        // Back to what it was half a second ago: it can't make up its mind.
        if (s!.id === before && g.time - at < 0.5) flips++;
        before = last;
        last = s!.id;
        at = g.time;
      }
    }
    p.follow();
  }, () => {
    if (seen.at(-1) !== g.stage) seen.push(g.stage);
    return g.phase !== "play";
  });
  return { g, seen, flips };
}
for (const m of MISSIONS.filter((q) => q.id !== "training"))
  test(`${m.id}: a player who only follows the guide gets to the end`, () => {
    const { g, seen, flips } = followed(m.id, 460);
    assert.equal(g.phase, "done", `${g.stage} at ${[g.x, g.y, g.z].map((v) => v.toFixed(1))}: ${JSON.stringify(guide(g))} ${g.sub}`);
    assert.deepEqual(seen, m.stages.map((q) => q.id));
    // The display waits a moment before it believes a change, so a blink like this is never seen.
    assert.ok(flips <= 8, flips + " changes of mind");
  });

// ——— what it says when something is in the way ———
const put = (mission: string, stage: string) => {
  process.env.SPORTLE_TEST = "1";
  const g = newSun(all(), 3);
  sunAct(g, { do: "test", mission, stage });
  const p = new Player(g);
  p.run(0.2);
  return { g, p };
};
test("a guide only reads: asking for it changes nothing", () => {
  for (const k of STAGES) {
    const [m, s] = k.split("."),
      { g } = put(m, s),
      was = JSON.stringify([g.props, g.x, g.y, g.z, g.events.length, g.foes, g.goal, g.queue, g.sub]);
    for (let i = 0; i < 3; i++) guide(g);
    assert.equal(JSON.stringify([g.props, g.x, g.y, g.z, g.events.length, g.foes, g.goal, g.queue, g.sub]), was, k);
  }
});
test("what is already done is never asked for again, and the count follows", () => {
  const { g } = put("sleeping", "valves");
  const a = guide(g)!;
  assert.equal(a.n, 0);
  g.props[a.id.split(":")[1]] = 1;
  const b = guide(g)!;
  assert.equal(b.n, 1);
  assert.notEqual(b.id, a.id);
});
test("a stair that has to be climbed first is what is marked, by name", () => {
  const { g } = put("shadow", "ledger");
  g.foes = [];
  Object.assign(g, { x: 2360, z: -600 });
  g.y = height(g.x, g.z);
  const s = guide(g)!;
  assert.equal(s.k, "act");
  assert.match(s.to ?? "", /^to the /);
  assert.equal(s.name, "the desk on the terrace");
});
test("falling and danger come before any errand; a question has no mark", () => {
  const { g } = put("mirrors", "eye");
  g.beam!.open = 0;
  g.x -= 14;
  const s = guide(g)!;
  assert.ok(s.k === "danger" || s.k === "wait");
  g.down = 5;
  assert.equal(guide(g)!.k, "down");
  g.down = 0;
  const { g: q, p } = put("master", "oath");
  assert.equal(guide(q)!.k, "auto", "nothing is asked while they are still talking");
  p.run(12, undefined, () => !!q.choice);
  assert.equal(guide(q)!.k, "choice");
});
test("two players each have their own way, and the same count", () => {
  const { g } = put("sleeping", "valves");
  g.open = true;
  joinParty(g, "f", "Ash", null, 1);
  const f = g.party[1];
  Object.assign(f, { x: g.x + 25, z: g.z - 25 });
  const a = guide(g)!,
    b = guide(f)!;
  assert.equal(a.of, b.of);
  assert.equal(a.n, b.n);
  g.props.v0 = g.props[a.id.split(":")[1]] = 1;
  assert.equal(guide(f)!.n, guide(g)!.n);
});
test("the picture and the phone both carry it", () => {
  const { g } = put("horizon", "mount");
  assert.equal(sunView(g).guide!.t, "Mount the medicine sled");
  assert.match(sunPhone(g).guide, /^Mount the medicine sled/);
});
test("asking to be shown the way is a message to that player and nothing else", () => {
  const { g, p } = put("horizon", "mount");
  const at = [g.x, g.z, g.stage];
  p.press("route");
  p.send();
  assert.ok(g.events.some((e) => e.k === "route"));
  assert.deepEqual([g.x, g.z, g.stage], at);
});

// ——— the look at a place ———
const T0 = 1_700_000_000_000;
const begin = (mission: string, reveal = true) => {
  const g = newSun(all(), 5);
  sunAct(g, { do: "start", mission, reveal });
  return { g, p: new Player(g) };
};
/** Everything the game is, without the clock on the wall and what the player's hands last sent. */
const state = (g: Sun) => JSON.stringify([g.time, g.st, g.run, g.x, g.y, g.z, g.vx, g.vy, g.vz, g.yaw, g.hp, g.sta, g.props, g.foes, g.allies, g.goal, g.prompt, g.queue, g.sub, g.save, g.stage, g.swing, g.guard, g.ride, g.sled, g.card, g.cardUntil, g.fade, g.bars]);
test("the world is held still for it, and starts the same whether it was watched or skipped", () => {
  for (const m of MISSIONS) {
    const def = REVEALS[m.id];
    if (def.over || def.stage !== m.stages[0].id) continue;
    const watched = begin(m.id),
      skipped = begin(m.id),
      was = JSON.stringify([watched.g.time, watched.g.st, watched.g.run, watched.g.x, watched.g.hp, watched.g.foes, watched.g.props]);
    assert.ok(watched.g.reveal, m.id);
    watched.p.run(def.time * LINGER - 0.1);
    assert.ok(watched.g.reveal, m.id + " ended early");
    assert.equal(JSON.stringify([watched.g.time, watched.g.st, watched.g.run, watched.g.x, watched.g.hp, watched.g.foes, watched.g.props]), was, m.id + ": something moved");
    watched.p.run(1, undefined, () => !watched.g.reveal);
    skipped.p.run(1);
    sunAct(skipped.g, { do: "skip" });
    assert.equal(skipped.g.reveal, null);
    assert.equal(skipped.g.stage, m.stages[0].id, "one press, one thing skipped");
    assert.equal(state(watched.g), state(skipped.g), m.id);
    watched.p.run(0.5);
    skipped.p.run(0.5);
    assert.equal(state(watched.g), state(skipped.g), m.id + " half a second in");
  }
});
test("a cut ends it and is spent doing so; a tremor or a stick held since before does not", () => {
  const { g, p } = begin("shadow");
  p.mv = [0, 1];
  p.run(1.2);
  assert.ok(g.reveal, "held since before");
  p.mv = [0.2, 0.1];
  p.run(0.5);
  assert.ok(g.reveal, "a tremor");
  p.cut(1, 0);
  assert.equal(g.reveal, null);
  assert.equal(g.swing, null);
  p.run(0.3);
  assert.equal(g.swing, null, "the cut was used up");
  const b = begin("shadow");
  b.p.run(0.5);
  b.p.mv = [0, 1];
  b.p.run(0.5);
  assert.equal(b.g.reveal, null, "a deliberate step");
});
test("a pause stops its clock too, and a friend can't end it for the others", () => {
  const { g, p } = begin("sleeping");
  g.open = true;
  joinParty(g, "f", "Ash", null, T0);
  const f = new Player(g.party[1]);
  p.run(1, () => {
    f.now = p.now;
    f.mv = g.reveal!.t > 0.5 ? [0, 1] : [0, 0];
    f.send();
    f.cut(1, 0);
  });
  assert.ok(g.reveal);
  assert.ok(sunView(g.party[1]).reveal, "a friend sees the same one, wherever it has got to");
  const t = g.reveal!.t;
  sunAct(g, { do: "pause" });
  p.run(3);
  assert.equal(g.reveal!.t, t);
});
test("it is only for arriving: not after a death, a checkpoint, or when it was not asked for", () => {
  assert.equal(begin("shadow", false).g.reveal, null);
  const { g, p } = begin("shadow");
  sunAct(g, { do: "skip" });
  p.run(0.5);
  g.hp = 0;
  g.phase = "dead";
  sunAct(g, { do: "retry" });
  assert.equal(g.reveal, null);
  const c = newSun({ ...all(), at: { m: "shadow", s: "cells", t: 5, d: 0 } }, 5);
  sunAct(c, { do: "continue", reveal: true });
  assert.equal(c.stage, "cells");
  assert.equal(c.reveal, null);
});
test("the ride's own look never holds it, and skipping arrives exactly where watching does", () => {
  const go = (skip: boolean) => {
    const { g, p } = put("back", "crest");
    g.show = true;
    p.run(60, () => p.follow(), () => g.stage === "arrive");
    assert.ok(g.reveal?.over);
    p.mv = [0, 0];
    p.guard = false;
    p.run(1);
    assert.ok(g.st > 0.9, "it keeps moving");
    if (skip) sunAct(g, { do: "skip" });
    p.run(10, undefined, () => !g.reveal);
    return g;
  };
  const a = go(false),
    b = go(true);
  assert.equal(a.stage, "arrive");
  assert.ok(a.st >= REVEALS.back.time - 1e-6 && a.st < REVEALS.back.time + 2 * C.dt, String(a.st));
  assert.equal(b.st, a.st);
  assert.deepEqual([b.x, b.y, b.z, b.mode, b.props, b.ride], [a.x, a.y, a.z, a.mode, a.props, a.ride]);
});
void [stepSun, sunInput];

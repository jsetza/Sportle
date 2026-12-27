// SUNBOUND's dialogue: chosen from what a run remembers, neutral where it remembers nothing, and
// never faster than it can be read.
import test from "node:test";
import assert from "node:assert/strict";
import { TALKS, echoLines, reading, stageLines, talk, type Past } from "../src/shared/sunboundscript.ts";
import { ECHO_LINES, LINES, MISSIONS, emptySave } from "../src/shared/sunboundstory.ts";
import { CHOICES } from "../src/shared/sunboundwar.ts";
import { converse, quiet } from "../src/server/sunboundstate.ts";
import { newSun, sunAct } from "../src/server/sunbound.ts";
import { Player } from "../scripts/sunbound-player.ts";

process.env.SPORTLE_TEST = "1";
const none: Past = emptySave();
const done = (...m: string[]): Past => ({ ...emptySave(), done: Object.fromEntries(m.map((k) => [k, { t: 1, d: 0 }])) });
const everything = done(...MISSIONS.map((m) => m.id));
/** Every pair of answers there can be to one question, and none. */
const PASTS: Past[] = [none, everything, ...Object.entries(CHOICES).flatMap(([id, vs]) => (vs as readonly string[]).map((v) => ({ ...everything, picks: { [id]: v } }))), { ...everything, echoes: Object.keys(ECHO_LINES) }];
const said = (w: Past) => [...MISSIONS.flatMap((m) => m.stages.flatMap((s) => stageLines(m.id, s.id, w).map((l) => l[1]))), ...TALKS.flatMap((id) => talk(id, w))];

test("whatever a run remembers, every line is whole, short and in plain words", () => {
  for (const w of PASTS)
    for (const l of said(w)) {
      assert.ok(l && !/undefined|null|NaN/.test(l), l);
      assert.ok(l.length <= 132, l.length + ": " + l);
    }
});
test("a scene's new lines leave time to read the one before", () => {
  for (const w of PASTS)
    for (const m of MISSIONS)
      for (const s of m.stages) {
        const now = stageLines(m.id, s.id, w);
        if (now === LINES[s.id]) continue;
        for (let i = 1; i < now.length; i++) {
          const need = reading(now[i - 1][1]);
          assert.ok(now[i][0] - now[i - 1][0] >= Math.min(need, 5) - 0.35, `${m.id}.${s.id}: "${now[i - 1][1]}" has ${(now[i][0] - now[i - 1][0]).toFixed(1)} s of ${need.toFixed(1)}`);
        }
      }
});
test("nobody is remembered who was never met, and the dead don't speak", () => {
  assert.ok(!said(none).some((l) => /Seli still saves|It was on your|on your wrist/.test(l)));
  assert.ok(stageLines("shadow", "mark", done("horizon"))[0][1].includes("Seli still saves me a cup"));
  assert.ok(stageLines("shadow", "mark", none)[0][1].endsWith("I'm Iven. Dray's on the terrace."));
  assert.deepEqual(talk("pin", none), []);
  assert.equal(talk("pin", done("shadow")).length, 3);
  assert.deepEqual(stageLines("moon", "answer", none), LINES.answer);
  assert.equal(stageLines("moon", "answer", everything).filter((l, i) => l[1] !== LINES.answer[i][1] && l[0] === LINES.answer[i][0]).length, 4);
  // One world answered: the other three still do, as they always did.
  assert.equal(stageLines("moon", "answer", done("tide")).filter((l, i) => l[1] !== LINES.answer[i][1]).length, 1);
  assert.notDeepEqual(stageLines("ashes", "swallow", { ...none, echoes: ["helm"] }), stageLines("ashes", "swallow", none));
  assert.equal(stageLines("ashes", "swallow", none).at(-1)![1], "Then I am the proof.");
});
test("every answer is remembered where the story says it is", () => {
  const lines = (m: string, s: string, picks: Past["picks"]) => stageLines(m, s, { ...everything, picks }).map((l) => l[1]).join("|");
  assert.notEqual(lines("descent", "threshold", { oath: "return" }), lines("descent", "threshold", { oath: "claim" }));
  assert.notEqual(lines("fleet", "helm", { governor: "trial" }), lines("fleet", "helm", { governor: "blade" }));
  assert.equal(stageLines("fleet", "helm", everything).length, LINES.helm.length, "no verdict: nobody asks");
  assert.notEqual(talk("doors", { ...everything, picks: { garrison: "mercy" } })[0], talk("doors", { ...everything, picks: { garrison: "fear" } })[0]);
});
test("an exchange waits its turn, and none of it is cut short", () => {
  const g = newSun({ ...emptySave(), all: true }, 3);
  sunAct(g, { do: "test", mission: "training", stage: "ring" });
  const p = new Player(g);
  p.run(1);
  g.sub = "", (g.queue = []);
  converse(g, "crossing");
  converse(g, "afraid");
  const at: [string, number][] = [];
  p.run(30, undefined, () => {
    if (g.sub && at.at(-1)?.[0] !== g.sub) at.push([g.sub, g.time]);
    return at.length > 3 && quiet(g);
  });
  assert.deepEqual(at.map((a) => a[0]), [...talk("crossing", none), ...talk("afraid", none)]);
  for (let i = 1; i < at.length; i++) assert.ok(at[i][1] - at[i - 1][1] >= reading(at[i - 1][0]) - 0.05, at[i - 1][0]);
});

// ——— the second campaign ———
const again = (w: Past): Past => ({ ...w, c: "reenacted" });
const LIVED = ["r_lift", "r_quay", "r_witness"];
const lived = (witness?: string): Past => again({ ...done(...LIVED, ...MISSIONS.map((m) => m.id)), ...(witness ? { picks: { witness } } : {}) });
test("Reenacted: the nineteen keep their words until the first three missions have been lived", () => {
  // Jumping ahead assumes nothing: only the new fall and Seli's counting are there, and they lean on nothing.
  const fresh = again(everything);
  for (const m of MISSIONS)
    for (const s of m.stages) if (m.id + "." + s.id !== "ashes.fall") assert.deepEqual(stageLines(m.id, s.id, fresh), stageLines(m.id, s.id, everything), m.id + "." + s.id);
  for (const t of TALKS) if (!["handoff", "own"].includes(t)) assert.deepEqual(talk(t, fresh), talk(t, everything), t);
  assert.deepEqual(echoLines("helm", fresh), ECHO_LINES.helm);
  // And an original run that somehow remembers them says nothing of it.
  assert.deepEqual(stageLines("moon", "answer", { ...everything, done: { ...everything.done, r_lift: { t: 1, d: 0 } } }), stageLines("moon", "answer", everything));
});
test("Reenacted: what is remembered is said whole, in time to be read, and tells the two answers apart", () => {
  for (const w of [lived(), lived("public"), lived("sealed")])
    for (const m of MISSIONS)
      for (const s of m.stages) {
        const now = stageLines(m.id, s.id, w);
        now.forEach((l, i) => {
          assert.ok(l[1] && l[1].length <= 132 && !/undefined|null/.test(l[1]), l[1]);
          if (i && now !== LINES[s.id]) assert.ok(l[0] - now[i - 1][0] >= Math.min(reading(now[i - 1][1]), 5) - 0.35, `${m.id}.${s.id}: ${now[i - 1][1]}`);
        });
      }
  const at = (m: string, s: string, w: Past) => stageLines(m, s, w).map((l) => l[1]).join("|");
  assert.notEqual(at("banners", "first", lived("public")), at("banners", "first", lived("sealed")));
  assert.notDeepEqual(talk("crossing", lived("public")), talk("crossing", lived("sealed")));
  assert.match(talk("receipt", lived("sealed"))[0], /told the witness had been there/);
  assert.match(talk("named", lived())[1], /I kept every mistake/);
  assert.match(at("moon", "answer", lived()), /Two quiet knocks/);
  assert.match(at("back", "crest", lived()), /never learned to land/);
  assert.equal(echoLines("helm", lived()).at(-1), "[Ren taps the helmet twice]");
});
test("Reenacted: the stages that say more stay long enough, and the choice at the chair waits for the sentence to be finished", () => {
  const play = (mission: string, stage: string, w: Past, secs: number, until: (g: ReturnType<typeof newSun>) => boolean) => {
    const g = newSun({ ...emptySave("reenacted"), all: true }, 3);
    sunAct(g, { do: "test", campaign: "reenacted", mission, stage, done: Object.keys(w.done), picks: w.picks ?? {} });
    const p = new Player(g), heard: string[] = [];
    p.run(secs, undefined, () => { if (g.sub && heard.at(-1) !== g.sub) heard.push(g.sub); return until(g); });
    return { g, heard };
  };
  const chair = play("sovereign", "crown", lived(), 40, (g) => !!g.choice);
  assert.ok(chair.g.choice && chair.heard.some((l) => /I'll finish it/.test(l)), chair.heard.join("|"));
  assert.ok(chair.heard.includes("It is only a chair.") && chair.g.props.cb0, "the cylinder came out");
  const gov = play("siege", "verdict", lived("public"), 40, (g) => !!g.choice);
  assert.ok(gov.heard.some((l) => /Any of you/.test(l)), gov.heard.join("|"));
  for (const [m, s, last] of [["moon", "answer", /knocks/], ["furnace", "choir", /An open one/]] as const) {
    const r = play(m, s, lived(), 45, (g) => g.mission !== m || g.stage !== s || !!g.props.leaving);
    assert.ok(r.heard.some((l) => last.test(l)), m + ": " + r.heard.join("|"));
  }
  const dusk = play("mirrors", "dusk", lived("sealed"), 45, (g) => g.stage !== "dusk" || g.phase !== "play");
  assert.ok(dusk.heard.some((l) => /stamped my own letter/.test(l)), dusk.heard.join("|"));
});

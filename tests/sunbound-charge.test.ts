// The landing as a battle between two armies: one word starts both, everybody walks to where they
// are, Stormspire spares its own, and our ships' bombs thin theirs.
process.env.SPORTLE_TEST = "1";
import test from "node:test";
import assert from "node:assert/strict";
import { ADVANCE, AWAY, BACK, FIGHT, FIT, FRONT, HOLD } from "../src/shared/sunboundarmy.ts";
import { RAIN, RAY, RUN, SALVO, bomberAt, lands, rayAt } from "../src/shared/sunboundwrath.ts";
import { emptySave } from "../src/shared/sunboundstory.ts";
import { DOWN } from "../src/shared/sunboundfleet.ts";
import { newSun, sunAct, stepSun, type Sun } from "../src/server/sunbound.ts";
import { around, landed, muster, order, whereIs } from "../src/server/sunboundbattle.ts";
import { P } from "../src/server/sunboundsaga.ts";

function begin(stage: string, mission = "r_shore", seed = 11): { g: Sun; go: (s: number, each?: () => void) => void } {
  const g = newSun({ ...emptySave(), all: true, c: "reenacted" } as never, seed);
  sunAct(g, { do: "test", campaign: "reenacted", mission, stage });
  let now = Date.now();
  return { g, go(s, each) { for (let i = 0; i < s * 120; i++) { stepSun(g, (now += 1000 / 120)); g.hp = 100; g.paused = g.lost = false; each?.(); } } };
}
/** Everybody's company, and how far any of them got in one tick. */
function strides(g: Sun) {
  const was = g.army!.cos.map((c) => ({ x: c.x, z: c.z, st: c.st }));
  return () => {
    let worst = 0;
    g.army!.cos.forEach((c, i) => { if (was[i].st !== AWAY && c.st !== AWAY && Math.abs(c.u) < 90) worst = Math.max(worst, Math.hypot(c.x - was[i].x, c.z - was[i].z)); Object.assign(was[i], { x: c.x, z: c.z, st: c.st }); });
    return worst;
  };
}
test("both lines wait for one door, and then everybody on the shore goes at once", () => {
  const { g, go } = begin("exit", "r_drop");
  go(4);
  const a = g.army!, on = (side: number) => a.cos.filter((c) => c.side === side && c.st !== AWAY && c.front === FRONT.customs);
  assert.ok(on(0).length >= 9 && on(1).length >= 10, "both are there: " + on(0).length + ", " + on(1).length);
  for (const c of [...on(0), ...on(1)]) assert.ok(c.st === HOLD || c.st === ADVANCE, "nobody is fighting yet");
  const gap = Math.min(...on(1).map((c) => c.s)) - Math.max(...on(0).map((c) => c.s));
  assert.ok(gap > 20, "with the whole beach between them: " + gap.toFixed(0));
  const from = a.cos.map((c) => c.s), step = strides(g);
  g.props.catch0 = g.props.catch1 = 1;
  let worst = 0;
  go(5, () => (worst = Math.max(worst, step())));
  const went = (side: 0 | 1) => a.cos.filter((c, i) => c.side === side && c.front === FRONT.customs && c.st !== AWAY && Math.abs(c.s - from[i]) > 5).length;
  assert.ok(went(0) >= 9, "ours went together: " + went(0));
  assert.ok(went(1) >= 9, "and so did theirs: " + went(1));
  assert.ok(worst < 1.3, "running, not jumping: " + worst.toFixed(2) + " m in an eighth of a second");
  go(9);
  assert.ok(a.cos.some((c) => c.side === 0 && c.st === FIGHT && c.front === FRONT.customs), "they have met");
});
test("no company is ever suddenly somewhere else, whatever is taken", () => {
  const a = muster(5);
  order(a, "beach");
  for (const o of ["wall", "customs", "yard", "battery", "rail"] as const) {
    const was = a.cos.map((c) => [c.x, c.z, c.st]);
    order(a, o, true);
    a.cos.forEach((c, i) => { if (c.st !== AWAY && c.st !== 6) assert.ok(Math.hypot(c.x - (was[i][0] as number), c.z - (was[i][1] as number)) < 0.6, `${o}: company ${c.side}/${c.no} is still where it was`); });
  }
  // A ship that has only just come down: whoever is in her comes off her own ramp.
  const b = muster(5);
  landed(b, { twelve: 1, forty: true, extra: 0, free: -1, felled: 0 }, 0);
  assert.equal(b.cos[0].st, AWAY);
  landed(b, { twelve: 1, forty: true, extra: 0, free: 999, felled: 0 }, 999);
  assert.ok(b.cos[0].x < -200, "beside her ship, not on the line: " + b.cos[0].x.toFixed(0));
});
test("an opponent the story asks for was standing there already, or comes from where nobody sees", () => {
  for (const [stage, key] of [["wall", "second"], ["wall", "wave1"]] as const) {
    const { g, go } = begin(stage);
    go(3);
    const places = new Map<number, [number, number]>();
    const note = () => { for (const id of around(g.army!, 1, g.x - P(g).x, g.z - P(g).z, 60)) { const w = whereIs(g.army!, id); places.set(id, [w.x, w.z]); } };
    if (key === "wave1") { for (const f of g.foes) f.hp = 0, (f.s = "dead"); Object.assign(g.props, { second: 1, shield: 1, standard: 1 }); }
    let old = new Set(g.foes.map((f) => f.id)), checked = 0;
    note();
    go(key === "wave1" ? 6 : 1, () => {
      if (key === "second" && !g.props.second) for (const f of g.foes) if (f.tag === "cast") f.hp = Math.min(f.hp, 20);
      for (const f of g.foes) if (!old.has(f.id) && f.man >= 1000) {
        const p = places.get(f.man);
        if (p) assert.ok(Math.hypot(f.x - p[0], f.z - p[1]) < 3.2, `${stage}: ${f.k} stepped out from where they stood`), checked++;
      }
      old = new Set(g.foes.map((f) => f.id));
      if (g.army!.tick % 12 === 0) note();
    });
    assert.ok(checked > 0, stage + "." + key + " brought somebody");
  }
  const { g, go } = begin("port");
  go(1);
  assert.equal(g.foes.filter((f) => f.tag.startsWith("post.")).length, 3, "the battery's people are at their posts from the start");
});
test("Stormspire kills none of its own, and our ships kill a great many of them", () => {
  let theirs = 0, bombs = 0, runs = 0;
  for (const [seed, stage] of [[11, "beach"], [4, "wall"], [8, "beach"]] as const) {
    const { g, go } = begin(stage, "r_shore", seed), a = g.army!, fit = () => { let n = 0; for (let i = 1000; i < 2000; i++) if (a.fate[i] === FIT) n++; return n; };
    const seen = new Set<string>(), first = fit();
    let was = first;
    go(45, () => {
      const now = fit();
      // Whoever of theirs went down in this tick: not under anything of the tower's.
      for (const s of g.wrath!.a) {
        if (s.k === "run") runs += seen.has("r" + s.id) ? 0 : (seen.add("r" + s.id), 1);
        for (let i = 0; i < s.p.length / 2 && s.k !== "ray" && s.k !== "down"; i++) {
          if (g.time < lands(s, i) + s.at || seen.has(s.id + "." + i)) continue;
          seen.add(s.id + "." + i);
          if (s.k === "rain") assert.equal(around(a, 1, s.p[i * 2], s.p[i * 2 + 1], RAIN.kill - 1.5).length, 0, "nobody of theirs under a sun");
          else bombs++;
        }
      }
      was = now;
    });
    void was;
    theirs += first - fit();
  }
  assert.ok(runs >= 6, "runs over their lines: " + runs);
  assert.ok(theirs > 150, `in a little over two minutes ${theirs} of them, by ${bombs} bombs`);
});
test("a ship on her run is over each place when its bomb is let go, and away again at the end", () => {
  const p = Array.from({ length: RUN.n }, (_, i) => [i * RUN.step, 40]).flat(), s = { id: 3, k: "run" as const, at: 0, warn: RUN.warn, run: RUN.gap * RUN.n + 2.6, p };
  assert.ok(bomberAt(s, 0).p[1] > bomberAt(s, RUN.warn - RUN.fall).p[1] + 20, "she comes down to it");
  assert.ok(bomberAt(s, s.warn + s.run).p[1] > RUN.high + 30, "and climbs away");
  for (let t = 0; t < 7; t += 0.05) { const a = bomberAt(s, t).p, b = bomberAt(s, t + 0.05).p; assert.ok(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) < 6.5, "never a jump, at " + t.toFixed(2)); }
  assert.ok(SALVO.kill && RAY.kill && BACK && DOWN && rayAt({ ...s, k: "ray" }, 1) === null);
});

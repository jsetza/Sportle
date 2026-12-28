import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { newSun, sunAct } from "../src/server/sunbound.ts";
import { emptySave } from "../src/shared/sunboundstory.ts";
import { standOf } from "../src/shared/sunboundworld.ts";
import { blownAbout } from "../src/server/sunboundsaga.ts";
import { guide } from "../src/server/sunboundguide.ts";
import { Thumb } from "../scripts/sunbound-player.ts";

process.env.SPORTLE_TEST = "1";
test("walking about the invasion shakes nobody, holds nobody fast and throws nobody", () => {
  const r = spawnSync(process.execPath, ["scripts/dev/sunbound-shakes.ts", "r_shore,r_line,r_crown,ashes", "150"], { encoding: "utf8", timeout: 60000 });
  assert.doesNotMatch(r.stdout, /BAD/, r.stdout);
  assert.equal(r.stdout.match(/^ok/gm)?.length, 4, r.stdout + r.stderr);
});

test("the storm has a way on from behind every rib, for whoever only follows the guide", () => {
  for (const [x, z] of [[38.6, -15.4], [-33, -5], [-22, 5], [24, -4], [8, 25]]) {
    const g = newSun({ ...emptySave("original"), all: true }, 7);
    sunAct(g, { do: "test", campaign: "original", mission: "tempest", stage: "hollow" });
    const p = new Thumb(g), s = standOf("tempest")!;
    p.go = true;
    g.x = s.x + x; g.z = s.z + z;
    assert.ok(p.run(150, () => p.follow(), () => g.stage !== "hollow" || Math.hypot(g.x - s.x, g.z - s.z + 78) < 14), `stood at ${(g.x - s.x).toFixed(1)}, ${(g.z - s.z).toFixed(1)} from ${x}, ${z}`);
  }
});

test("an opponent at the corner of a deck or behind a crate comes on", () => {
  for (const [mission, stage] of [["fleet", "engines"], ["mirrors", "eye"], ["shadow", "mark"]] as const) {
    const g = newSun({ ...emptySave("original"), all: true }, 7);
    sunAct(g, { do: "test", campaign: "original", mission, stage });
    const p = new Thumb(g), last = new Map<number, [number, number, number]>();
    p.go = true;
    p.run(60, () => p.follow(), () => {
      g.hp = 100;
      for (const f of g.foes) {
        const o = last.get(f.id), busy = f.s === "chase" && Math.hypot(f.x - g.x, f.z - g.z) > 5 && f.k !== "marksman";
        if (!busy || !o || Math.hypot(f.x - o[0], f.z - o[1]) > 0.6) last.set(f.id, [f.x, f.z, g.time]);
        else assert.ok(g.time - o[2] < 12, `${mission}.${stage}: ${f.k} stands at ${f.x.toFixed(1)}, ${f.z.toFixed(1)}`);
      }
      return g.mission !== mission;
    });
  }
});

test("our own soldiers make way for Tavi: a ring of them at the barrier doesn't hold the mission up", () => {
  // This very playing of it once stood still for ever at the bridge, with Tavi shut in by five of ours.
  const r = spawnSync(process.execPath, ["scripts/dev/sunbound-thumb.ts", "--one", "r_crown", "warrior", "go"], { encoding: "utf8", timeout: 90000 });
  assert.match(r.stdout, /^ok/m, r.stdout + r.stderr);
});

test("in the open while the storm blows, nobody is told to wait where they stand", () => {
  const g = newSun({ ...emptySave("original"), all: true }, 7);
  sunAct(g, { do: "test", campaign: "original", mission: "tempest", stage: "masts" });
  const p = new Thumb(g), s = standOf("tempest")!;
  let blown = 0;
  p.run(30, () => {}, () => {
    Object.assign(g, { x: s.x - 27, z: s.z + 4, vx: 0, vz: 0, hp: 100 });
    if (blownAbout(g) && g.phase === "play") blown++, assert.match(guide(g)!.t, /^Raise your guard/);
    return false;
  });
  assert.ok(blown > 200, "the wind blew: " + blown);
});

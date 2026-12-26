// SUNBOUND's places and people: the opening pictures are timed, framed and clear of walls, every
// model they name can be built, and nobody who lives there stands in the way of the story.
import test from "node:test";
import assert from "node:assert/strict";
import { lifeNeeds, lifeOf, picture, spot } from "../src/client/sunboundlives.ts";
import { STYLES, makeModel } from "../src/client/sunboundmake.ts";
import { REVEALS } from "../src/shared/sunboundguide.ts";
import { MISSIONS, emptySave } from "../src/shared/sunboundstory.ts";
import { collide, goneFrom, ground, height } from "../src/shared/sunboundworld.ts";
import type { V3 } from "../src/shared/sunbound.ts";
import { guide } from "../src/server/sunboundguide.ts";
import { newSun, sunAct, sunView } from "../src/server/sunbound.ts";
import { Player } from "../scripts/sunbound-player.ts";

process.env.SPORTLE_TEST = "1";
const start = (mission: string, stage?: string) => {
  const g = newSun({ ...emptySave(), all: true }, 5);
  if (stage) sunAct(g, { do: "test", mission, stage });
  else sunAct(g, { do: "start", mission });
  return g;
};
/** Under water, inside the ride's back, or in a room made only for the picture. */
const LOW = new Set(["tide"]);

test("every mission opens on somebody, then the land, then what to do", () => {
  for (const m of MISSIONS) {
    const l = lifeOf(m.id),
      { time } = REVEALS[m.id];
    assert.ok(l, m.id + " has no people");
    // Nobody has lived on the Broken Moon since it broke; its receivers are still on.
    assert.ok(l!.things.length && (l!.souls.length || m.id === "moon" || m.id === "sovereign"), m.id);
    assert.ok(l!.shots.length >= 3, m.id + " has " + l!.shots.length + " pictures");
    let t = 0;
    for (const [i, s] of l!.shots.entries()) {
      if (i === l!.shots.length - 1) {
        assert.ok(time - t >= 0.7 && time - t <= time * 0.45, `${m.id}: the last picture has ${(time - t).toFixed(2)} s of ${time}`);
        if (!s.ren && !s.ride) {
          // Its own picture, then: the first thing to reach is in it.
          const p = picture(m.id, time - 0.01) as { eye: V3; at: V3 },
            to = guide(start(m.id, REVEALS[m.id].stage))!.at!,
            way = (q: V3) => Math.atan2(q[0] - p.eye[0], q[2] - p.eye[2]);
          assert.ok(Math.abs(Math.sin(way(to) - way(p.at))) < 0.5 && Math.cos(way(to) - way(p.at)) > 0, m.id + " does not end on what to do");
        }
      } else {
        assert.ok(s.till - t >= 0.6, `${m.id}: picture ${i + 1} is over in ${(s.till - t).toFixed(2)} s`);
        assert.ok(s.from && s.at, m.id);
        t = s.till;
      }
    }
    assert.ok(l!.shots[0].till >= time * 0.18 && l!.shots[0].till <= time * 0.4, m.id + " first picture " + l!.shots[0].till);
  }
});
test("no picture is taken from under the sand or inside a wall, and none tilts at the sky", () => {
  for (const m of MISSIONS) {
    const { time, stage } = REVEALS[m.id],
      gone = goneFrom(start(m.id, stage));
    for (let r = 0.02; r < time; r += time / 60) {
      const p = picture(m.id, r)!;
      if ("ren" in p || "ride" in p) continue;
      const [x, y, z] = p.eye,
        who = `${m.id} ${p.n + 1} at ${r.toFixed(2)}`,
        q = { x, z };
      if (!LOW.has(m.id)) assert.ok(y > ground(x, z, y) + 0.25, `${who}: eye ${y.toFixed(1)}, ground ${ground(x, z, y).toFixed(1)}`);
      collide(q, y - 1, 0.2, gone);
      assert.ok(Math.hypot(q.x - x, q.z - z) < 0.01, who + ": in a wall");
      assert.ok(Math.abs(p.at[1] - y) < 0.9 * Math.hypot(p.at[0] - x, p.at[2] - z), who + ": too steep");
      assert.ok(p.fov >= 20 && p.fov <= 75, who);
    }
  }
});
test("every model the places need can be built, and is made of numbers", () => {
  const names = new Set(MISSIONS.flatMap((m) => lifeNeeds(m.id)));
  for (const n of names) {
    if (n.startsWith("person:")) assert.ok(STYLES.includes(n.slice(7)), n);
    else {
      const d = makeModel(n);
      assert.ok(d.length > 0 && d.every(Number.isFinite), n);
    }
  }
});
test("nobody lives inside a wall or under the sand", () => {
  for (const m of MISSIONS) {
    const g = start(m.id, REVEALS[m.id].stage),
      gone = goneFrom(g);
    for (const s of lifeOf(m.id)!.souls) {
      if (s.shot || s.far || s.move) continue;
      const [x, y, z] = spot(m.id, s.at),
        q = { x, z };
      assert.ok(y > height(x, z) - 0.4 || y > ground(x, z, y + 0.4) - 0.4, `${m.id} ${s.style} ${s.at}`);
      collide(q, y, 0.15, gone);
      assert.ok(Math.hypot(q.x - x, q.z - z) < 0.3, `${m.id} ${s.style} ${s.at} is in a wall`);
    }
  }
});
test("nobody stands where the story walks", async (t) => {
  for (const m of MISSIONS)
    await t.test(m.id, () => {
      const g = start(m.id),
        p = new Player(g);
      let n = 0,
        near = 99,
        who = "";
      p.run(150, () => {
        g.hp = 100;
        if (n++ % 20 === 0 && g.phase === "play" && g.mode === "walk") {
          const v = sunView(g);
          for (const s of lifeOf(m.id)!.souls) {
            if (s.shot || s.move || (s.when && !s.when(v))) continue;
            const [x, y, z] = spot(m.id, s.at),
              d = Math.hypot(x - g.x, z - g.z);
            if (Math.abs(y - g.y) < 2 && d < near) (near = d), (who = `${s.style} ${s.at} at ${g.stage}`);
          }
        }
        p.follow();
      }, () => g.phase !== "play");
      assert.ok(near > 0.75, `${who}: ${near.toFixed(2)} m from the way`);
    });
});

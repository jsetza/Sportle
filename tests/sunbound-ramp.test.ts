// SUNBOUND, Take the Sky Throne: Seven's boarding ramp onto the bridge at High Orris. What is drawn
// and what is stood on are one table; and the square after its two gate wheels says what to do.
import test from "node:test";
import assert from "node:assert/strict";
import { boardramp } from "../src/client/sunboundcitymesh.ts";
import { FRONT_WANT } from "../src/client/sunboundfront.ts";
import { TUNING as C } from "../src/shared/sunbound.ts";
import { CITY, CROWN } from "../src/shared/sunboundshore.ts";
import { FRONT, standing as place } from "../src/shared/sunboundarmy.ts";
import { emptySave } from "../src/shared/sunboundstory.ts";
import { ground, standOf } from "../src/shared/sunboundworld.ts";
import { newSun, sunAct, sunPhone, sunView } from "../src/server/sunbound.ts";
import { guide } from "../src/server/sunboundguide.ts";
import { Player } from "../scripts/sunbound-player.ts";

process.env.SPORTLE_TEST = "1";
const P = standOf("r_crown")!, R = CITY.ramp;
const at = (mission: string, stage: string) => {
  const g = newSun({ ...emptySave("reenacted"), all: true }, 5);
  g.level = "story";
  sunAct(g, { do: "test", campaign: "reenacted", mission, stage });
  const p = new Player(g);
  p.run(0.3);
  return { g, p };
};
/** The highest surface of a model drawn over a spot that a boot could stand on. */
function drawn(m: Float32Array, x: number, z: number) {
  let best = -99;
  for (let o = 0; o < m.length; o += 42) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [m[o], m[o + 1], m[o + 2], m[o + 14], m[o + 15], m[o + 16], m[o + 28], m[o + 29], m[o + 30]],
      d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-9) continue;
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
    if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
    const y = u * ay + v * by + (1 - u - v) * cy;
    if (y < 0.4) best = Math.max(best, y);
  }
  return best;
}

test("every part of the ramp that can be stood on is drawn, at the height it is stood on", () => {
  const m = boardramp();
  for (let z = R.z1 + 0.2; z < R.z0; z += 0.31)
    for (let x = -R.w / 2 + 0.1; x <= R.w / 2 - 0.1; x += 0.25) {
      const f = ground(P.x + x, P.z + z, P.gy + 0.3) - P.gy;
      assert.ok(Math.abs(f) < 0.05, `no floor at ${x.toFixed(1)} ${z.toFixed(1)}: ${f}`);
      // Between two treads there is a finger's width; a boot spans it.
      const y = Math.max(drawn(m, x, z), drawn(m, x, z + 0.07));
      assert.ok(Math.abs(y - f) < 0.12, `nothing under a boot at ${x.toFixed(1)} ${z.toFixed(1)}: ${y.toFixed(2)}`);
    }
  assert.ok(FRONT_WANT.r_crown.includes("boardramp"), "and it is made before it is needed");
});
test("walking straight down it reaches the bridge, and its rails keep everybody on", () => {
  for (const x of [-1.8, 0, 1.8]) {
    const { g, p } = at("r_crown", "bridge");
    [g.x, g.z, g.y, g.yaw] = [P.x + x, P.z + 103.4, P.gy, 0];
    p.run(6, () => { g.hp = 100; g.foes = []; p.mv = [0, 1]; });
    assert.ok(g.z - P.z < R.z1 - 2, `stopped at ${(g.z - P.z).toFixed(1)}`);
    assert.ok(Math.abs(g.y - P.gy) < 0.1);
  }
  for (const side of [-1, 1]) for (const z of [R.z0 - 1, 98, R.z1 + 0.5]) {
    const { g, p } = at("r_crown", "bridge");
    [g.x, g.z, g.y, g.yaw] = [P.x, P.z + z, P.gy, (side * Math.PI) / 2];
    p.run(3, () => { g.hp = 100; g.foes = []; p.mv = [0, 1]; p.sprint = true; p.press("dodge"); });
    assert.ok(g.y > P.gy - 0.2 && Math.abs(g.x - P.x) < 4.8, `off the side at ${z}: ${(g.x - P.x).toFixed(1)}`);
  }
});
test("the companies going in keep to the bridge and the ramp, not the air beside them", () => {
  let on = 0, wide = 0;
  // A company anywhere along the way in, marching, fighting or held.
  for (const st of [0, 1, 2, 3, 4, 5]) for (let z = 30; z < 104; z += 5) for (let id = 0; id < 25; id++) for (let t = 0; t < 30; t += 7) {
    const s = place(id, { x: 0, z: CROWN.z + z, h: 0, front: FRONT.city, st }, t), d = s.z - CROWN.z;
    if (d < 27 || d > R.z0) continue;
    on++;
    wide = Math.max(wide, Math.abs(s.x));
    assert.ok(Math.abs(s.x) < (d > R.z1 + 2 ? R.w / 2 : 4.6), `${id} at ${s.x.toFixed(1)} ${d.toFixed(1)}`);
  }
  assert.ok(on > 5000 && wide > 1.5, on + " " + wide);
});
test("the square after the two gate wheels: two red flags, a prompt at each, and both down is the end of it", () => {
  const { g, p } = at("r_crown", "square");
  assert.equal(guide(g)!.t, "Cut down the two red flags");
  p.run(2, () => { g.hp = 100; });
  assert.match(g.sub, /Bring it down/);
  CITY.standards.forEach((s, i) => {
    const clear = () => { g.foes = []; g.hp = g.sta = 100; [g.x, g.z, g.y, g.yaw] = [P.x + s.x, P.z + s.z + 1.9, P.gy, 0]; };
    p.run(C.ready + 0.1, clear);
    assert.deepEqual([sunView(g).prompt?.t, sunView(g).prompt?.act], ["Cut the flagpole", "slash"]);
    assert.equal(guide(g)!.t, "Cut the flagpole");
    assert.equal(guide(g)!.n, i);
    p.run(1.5, () => { clear(); if (g.time >= g.readyAt) p.chop(1, 0); }, () => !!g.props[s.id]);
    assert.ok(g.props[s.id], "a cut at the lit band brings it down");
    // Let the swing finish here before going across.
    p.run(C.swing + 0.05, clear);
  });
  assert.equal(guide(g)!.t, "Both flags are down");
  assert.ok(p.run(20, () => { g.hp = 100; g.foes = []; }, () => g.stage === "marshal"), "and Valech comes");
});
test("whatever is turned or balanced, the phone is told it can be tilted, on every stage that asks for it", () => {
  for (const [m, s, props] of [["r_market", "audit", { hands0: 1 }], ["r_line", "cutoff", { hands0: 1 }], ["r_return", "tow", { atBay: 0.1, waveAt: 0.2 }], ["r_line", "descent", { waveAt: 0.2 }]] as const) {
    const { g, p } = at(m, s);
    p.run(5, () => { g.hp = 100; g.foes = []; });
    Object.assign(g.props, props);
    p.run(1, () => { g.foes = []; });
    assert.equal(guide(g)?.k, "steer", m + "." + s + " " + guide(g)?.t);
    assert.equal(sunPhone(g).steer, true, m + "." + s);
  }
});

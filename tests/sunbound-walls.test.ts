/** SUNBOUND, Reenacted: what stands on the shore and in the city stops you, everything that is drawn and nothing that isn't. */
import test from "node:test";
import assert from "node:assert/strict";
import { SHORE, PORT } from "../src/shared/sunboundshore.ts";
import { TUNING } from "../src/shared/sunbound.ts";
import { HALF, BOXES, collide, embedded, freeSpot, goneFrom, ground, height, walkOn, walled, castWorld, standAt } from "../src/shared/sunboundworld.ts";
import { audit } from "../scripts/dev/sunbound-ghosts.ts";
const R = TUNING.radius, open = goneFrom({ mission: "r_shore", stage: "port", props: { hatch: 1 } });
for (const [id, most] of [["shore", 80], ["crown", 16]] as const)
  test(id + ": nothing standing there can be walked through", () => {
    const a = audit(id);
    assert.ok(a.reached > 50000, "it was walked: " + a.reached);
    assert.ok(a.spots <= most, a.spots + " spots, first at " + JSON.stringify(a.ghosts[0]));
    // What is left is the edge of a boulder or a buttress, never a whole wall.
    assert.ok(!a.ghosts.some((g) => g.n > 10), JSON.stringify(a.ghosts[0]));
  });
test("no speed and no long frame takes a body through a wall, from any side", () => {
  const walls = BOXES.filter((b) => Math.abs(b.x - SHORE.x) < 130 && b.z - SHORE.z < 130 && b.z - SHORE.z > -120 && !(b.id && open(b.id)) && !(b.y0 === standAt("shore").gy - 2 && b.y1 < 19 && b.z < SHORE.z + 22 && Math.abs(b.x - SHORE.x - 38) < 1));
  assert.ok(walls.length > 80);
  let tried = 0;
  // Walking, sprinting, a dodge, a knock-back and a frame that took a quarter of a second.
  for (const b of walls) for (let k = 0; k < 16; k++) for (const step of [TUNING.walk / 30, TUNING.sprint / 30, 9.5 / 30, 7 / 60, 9.5 / 4]) {
    const a = (k / 16) * Math.PI * 2 + 0.11, far = Math.hypot(b.w, b.d) / 2 + 1.1, dx = -Math.sin(a), dz = Math.cos(a), y0 = Math.max(b.y0 + 0.1, ground(b.x + Math.sin(a) * far, b.z - Math.cos(a) * far, b.y1));
    if (y0 + 0.45 > b.y1) continue;
    let y = y0;
    let p = { x: b.x + Math.sin(a) * far, z: b.z - Math.cos(a) * far };
    if (embedded(p.x, p.z, y, R, open)) continue;
    tried++;

    for (let i = 0; i < Math.ceil(2.4 / step); i++) {
      p = walkOn(p, { x: p.x + dx * step, z: p.z + dz * step }, y, R, open);
      y = ground(p.x, p.z, y);
      // Up the ramp that is over it, on top of it, or with a foot already over something knee high.
      if (y + 0.45 + HALF > b.y1 || y + 1.6 < b.y0) break;
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw), u = (p.x - b.x) * c + (p.z - b.z) * s, w = -(p.x - b.x) * s + (p.z - b.z) * c;
      assert.ok(Math.abs(u) > b.w / 2 + R - 0.03 || Math.abs(w) > b.d / 2 + R - 0.03, `inside ${JSON.stringify(b)} at step ${step.toFixed(2)}: ${u.toFixed(2)}, ${w.toFixed(2)}, up ${y.toFixed(2)}, going ${dx.toFixed(2)}, ${dz.toFixed(2)}`);
    }
  }
  assert.ok(tried > 3000, "tried " + tried);
});
test("somebody a wall came down on is put where there is room, close by", () => {
  const x = SHORE.x - 24, z = SHORE.z + 34, y = PORT.mid;
  assert.ok(embedded(x, z, y, R, open));
  const q = freeSpot(x, z, y, R, open)!;
  assert.ok(q && !embedded(q[0], q[1], y, R, open) && Math.hypot(q[0] - x, q[1] - z) < 7);
});
test("the ways through stay open: arch, customs gate, market, both ramps, the yard and its shutter", () => {
  const P = standAt("shore"), ways: [number, number][][] = [[[0, 112], [0, 96], [-17, 90], [-17, 74], [0, 66], [0, 62], [0, 30], [0, -58]], [[-17, 92], [-17, 72]], [[17, 92], [17, 72]], [[-34, 8], [-60, 8], [-68, 2], [-68, -25]], [[38, 24], [38, -20], [47, -23], [60, -20]], [[38, -68], [38, -28]]];
  const g = goneFrom({ mission: "r_shore", stage: "port", props: { hatch: 1, shutter: 1 } });
  for (const w of ways) {
    let p = { x: P.x + w[0][0], z: P.z + w[0][1] }, y = ground(p.x, p.z, P.gy + 5);
    for (const [u, v] of w.slice(1)) for (let i = 0; i < 900 && Math.hypot(P.x + u - p.x, P.z + v - p.z) > 0.8; i++) {
      const d = Math.hypot(P.x + u - p.x, P.z + v - p.z);
      p = walkOn(p, { x: p.x + ((P.x + u - p.x) / d) * 0.1, z: p.z + ((P.z + v - p.z) / d) * 0.1 }, y, R, g);
      y = ground(p.x, p.z, y);
      assert.ok(i < 890, "stuck at " + (p.x - P.x).toFixed(1) + ", " + (p.z - P.z).toFixed(1) + " on the way to " + [u, v]);
    }
  }
});
test("what stops a body stops a shot and a look", () => {
  const P = standAt("shore"), y = P.gy + PORT.mid + 1.3;
  assert.ok(walled(P.x - 24, y, P.z + 60, P.x - 24, y, P.z + 20, open));
  assert.equal(castWorld([P.x - 200, 3 + height(P.x - 200, P.z + 60), P.z + 60], [0, 0, -1], 80, open).on, "stone", "the sea wall out west");
  const q = { x: P.x - 210, z: P.z + 26 + 5 * Math.sin(-210 * 0.02) };
  const z0 = q.z;
  collide(q, ground(q.x, q.z, 9), R, open);
  assert.ok(Math.abs(q.z - z0) > 0.5, "and it stops a body");
});

import assert from "node:assert/strict";
import test from "node:test";
import { BURSTS, sortLights, strongest } from "../src/client/sunboundlights.ts";
import { Motes } from "../src/client/sunboundmotes.ts";
import { pock } from "../src/client/sunboundblastmesh.ts";
import { facing, flight } from "../src/shared/sunboundflight.ts";
import { goneFrom, ground, standOf, under } from "../src/shared/sunboundworld.ts";
import { SHORE } from "../src/shared/sunboundshore.ts";

test("lamps and explosions travel together and come apart again", () => {
  const { lamps, bursts } = sortLights([1, 2, 3, 4, 5, 6, 7, 30 + BURSTS]);
  assert.deepEqual([lamps, bursts], [[1, 2, 3, 4], [5, 6, 7, 30]]);
});
test("the four strongest from here are drawn, and one that is about to lose its place has faded first", () => {
  const all = Array.from({ length: 6 }, (_, i) => [0, 0, 10 + i * 4, 100]).flat(), four = strongest(all);
  assert.equal(four.length, 16);
  assert.ok(four[3] > four[7] && four[7] > four[11] && four[11] > four[15], "nearest most");
  // The fourth and the fifth change places: neither is worth anything at that moment.
  const near = strongest([0, 0, 5, 100, 0, 0, 6, 100, 0, 0, 7, 100, 0, 0, 20, 100, 0, 0, 20.01, 100]);
  assert.ok(near[15] < 0.3, "no light is switched: " + near[15]);
  assert.equal(strongest([1, 1, 1, 9])[3], 9, "alone it is itself");
});
test("what flies stops at the first solid thing, and in the open it arrives", () => {
  const p = standOf("r_shore")!, none = goneFrom({ mission: "r_shore", stage: "beach", props: {} } as never), wall = [p.x - 30, p.gy + 1.2, p.z + 66] as [number, number, number];
  // Through the customs wall from the beach into the port.
  const hit = flight([p.x - 30, p.gy + 1.5, p.z + 92], [p.x - 30, p.gy + 1.5, p.z + 40], 0, none, 1);
  assert.ok(hit.u < 0.99 && hit.on, "stopped by the wall at " + hit.u.toFixed(2));
  assert.ok(hit.p[2] > wall[2] - 14);
  const n = facing([p.x - 30, p.gy + 1.5, p.z + 92], [0, 0, -1], 60, none);
  assert.ok(n[2] > 0.7, "the mark faces the way it came from: " + n);
  const free = flight([p.x, p.gy + 60, p.z + 160], [p.x, p.gy + 40, p.z + 110], 6, none, 12);
  assert.equal(free.on, "");
});
test("the smallest mark is a flat one, and a full block of motes never grows", () => {
  const m = pock(), W = 14;
  assert.ok(m.length / W < 700, "vertices " + m.length / W);
  for (let i = 0; i < m.length; i += W) assert.ok(Math.abs(m[i + 1]) < 0.06, "lies on the wall");
  const q = new Motes(50);
  for (let i = 0; i < 400; i++) q.add({ x: 0, y: 0, z: -3 });
  assert.equal(q.n, 50);
  assert.ok(SHORE);
});
test("nobody falls into a gap narrower than they are, and a real edge is still an edge", () => {
  const p = standOf("r_shore")!, none = goneFrom({ mission: "r_shore", stage: "port", props: {} } as never);
  // Between the top of the harbour stairs and the rock beside them there are fourteen centimetres of nothing.
  assert.equal(under(p.x + 42.3, p.z - 19.5, p.gy + 18.8, 0.36, none), p.gy + 18.8);
  // In the open there is only the ground, however high somebody is over it.
  for (const [x, z] of [[0, 150], [10, 130], [-20, 120]]) assert.equal(under(p.x + x, p.z + z, p.gy + 9, 0.36, none), ground(p.x + x, p.z + z, p.gy + 9));
});

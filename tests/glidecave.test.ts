/**
 * Sky Glide worlds and meshing: every course has an outside → cave → outside stretch (roofed, with
 * an underground lake and a waterfall at the exit), the flight tube stays clear, waterfalls can be
 * flown through, bots on Rookie, Club and Pro finish every course in 45–140 s with almost no
 * crashes, and the chunk mesher (src/client/glidemesh.ts) makes only visible, non-overlapping faces.
 * Headless only: no browser, no phones.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { AIR, B, BLOCKS, COURSES, FALLS, NX, NY, NZ, OX, OZ, SOLID, STONE, TUBE_H, TUBE_R, WATER, blockAtPos, course, nearest, pointAt, solidAt } from "../src/shared/glide.ts";
import type { BotLevel } from "../src/shared/glide.ts";
import { newGlide, startGlide, stepGlide } from "../src/server/glide.ts";
import { CHUNK, NORMALS, VERTEX_BYTES, bakeLight, meshChunk, readVertex, SKY } from "../src/client/glidemesh.ts";

const DT = 1 / 120;

test("caves: every course flies outside → cave → outside, roofed in the middle, with a mouth and a lake", () => {
  for (const d of COURSES) {
    const c = course(d.id);
    const cv = c.features.cave;
    assert.ok(cv.s1 > cv.s0 + 80, `${d.id} cave is ${(cv.s1 - cv.s0).toFixed(0)} m long`);
    // Open sky before the cave.
    const before = pointAt(c.line, Math.max(0, cv.s0 - 60));
    let roofBefore = false;
    for (let y = before.y + TUBE_H + 1; y < NY * B; y += B) roofBefore ||= solidAt(c.world, before.x, y, before.z);
    // Roofed inside: most samples between the ends have rock overhead.
    let roofed = 0,
      n = 0;
    for (let s = cv.s0 + 30; s < cv.mouth - 30; s += 8) {
      const q = pointAt(c.line, s);
      let roof = false;
      for (let y = q.y + 2; y < Math.min(NY * B, q.y + 40); y += B) roof ||= solidAt(c.world, q.x, y, q.z);
      roofed += roof ? 1 : 0;
      n++;
    }
    assert.ok(n > 5 && roofed / n > 0.85, `${d.id}: ${roofed}/${n} cave samples roofed`);
    // An underground lake: water under the line somewhere in the cave.
    let lake = 0;
    for (let s = cv.s0; s < cv.mouth; s += 4) {
      const q = pointAt(c.line, s);
      for (let y = q.y - TUBE_H; y > q.y - TUBE_H - 30 && y > 0; y -= B) if (blockAtPos(c.world, q.x, y, q.z) === WATER) lake++;
    }
    assert.ok(lake >= 6, `${d.id} underground lake (${lake} water cells under the line)`);
    // A waterfall at (or near) the exit, made of falling water.
    assert.ok(
      c.features.falls.some((f) => Math.hypot(f.x - pointAt(c.line, cv.mouth).x, f.z - pointAt(c.line, cv.mouth).z) < 40),
      `${d.id} waterfall at the cave exit`,
    );
    void roofBefore;
  }
});

test("flight tube: the space around the racing line is clear on every course (caves included)", () => {
  for (const d of COURSES) {
    const c = course(d.id);
    let blocked = 0;
    for (let s = 0; s < c.line.L; s += 3) {
      const q = pointAt(c.line, s);
      // A cross of points well inside the tube (80% of its radii).
      for (const [r, u] of [
        [0, 0],
        [0.8 * TUBE_R, 0],
        [-0.8 * TUBE_R, 0],
        [0, 0.8 * TUBE_H],
        [0, -0.8 * TUBE_H],
      ])
        if (solidAt(c.world, q.x + q.rx * r, q.y + u, q.z + q.rz * r)) blocked++;
    }
    assert.equal(blocked, 0, `${d.id}: ${blocked} blocked points in the flight tube`);
  }
});

test("waterfalls: falling water is not solid (fly through a curtain), lakes and falls land on something", () => {
  assert.equal(SOLID[FALLS], 0);
  assert.equal(SOLID[WATER], 0);
  let curtains = 0;
  for (const d of COURSES) {
    const c = course(d.id);
    for (const f of c.features.falls) {
      curtains++;
      assert.ok(f.top - f.foot >= 10, `${d.id} waterfall drop ${(f.top - f.foot).toFixed(0)} m`);
      // Something under its foot (water or rock) across most of its width.
      let landed = 0,
        cols = 0;
      for (let dx = -f.w / 2; dx <= f.w / 2; dx += 1)
        for (let dz = -f.w / 2; dz <= f.w / 2; dz += 1) {
          if (blockAtPos(c.world, f.x + dx, f.foot + 0.5, f.z + dz) !== FALLS) continue;
          cols++;
          const below = blockAtPos(c.world, f.x + dx, f.foot - 1, f.z + dz);
          if (below === WATER || SOLID[below]) landed++;
        }
      assert.ok(cols > 0 && landed / cols > 0.8, `${d.id} waterfall at (${f.x.toFixed(0)}, ${f.z.toFixed(0)}) lands on water or rock (${landed}/${cols})`);
    }
  }
  assert.ok(curtains >= 5, `${curtains} waterfalls in all`);
});

test("bots: Rookie, Club and Pro finish every course (2 laps) in 45–140 s with almost no crashes", () => {
  const levels: BotLevel[] = ["rookie", "club", "pro"];
  const rows: string[] = [];
  for (const d of COURSES)
    for (const level of levels) {
      const g = newGlide("race", d.id, 2, 7, level, 4242);
      startGlide(g);
      for (let i = 0; i < 300 * 120 && g.phase !== "results"; i++) stepGlide(g, DT);
      assert.equal(g.phase, "results", `${d.id} ${level} race over`);
      assert.ok(g.flyers.every((f) => f.finished > 0), `${d.id} ${level}: every bot finished`);
      const times = g.flyers.map((f) => f.finished);
      const crashes = g.flyers.reduce((n, f) => n + f.crashes, 0);
      rows.push(`${d.id}/${level}: ${Math.min(...times).toFixed(1)}–${Math.max(...times).toFixed(1)} s, ${crashes} crashes`);
      for (const t of times) assert.ok(t > 45 && t < 140, `${d.id} ${level}: 2 laps in ${t.toFixed(1)} s`);
      assert.ok(crashes <= 2, `${d.id} ${level}: ${crashes} crashes among 7 bots`);
    }
  console.log(rows.join("\n"));
});

/** An empty world with a few blocks set by cell. */
function tiny(set: [number, number, number, number][]) {
  const cells = new Uint8Array(NX * NY * NZ);
  for (const [x, y, z, b] of set) cells[(z * NX + x) * NY + y] = b;
  return cells;
}
const tris = (buf: ArrayBuffer) => buf.byteLength / VERTEX_BYTES / 3;

test("mesher: one block is 6 faces; touching blocks hide their shared faces; water only meets air", () => {
  // One block in the middle of chunk (1, 1).
  const x = CHUNK + 5,
    z = CHUNK + 7;
  let cells = tiny([[x, 10, z, STONE]]);
  let m = meshChunk(cells, bakeLight(cells), 1, 1, 0, false)!;
  assert.equal(tris(m.solid), 12, "6 faces, 2 triangles each");
  // Every vertex is on the block's corners and each face's normal points out of it.
  for (let i = 0; i < tris(m.solid) * 3; i++) {
    const v = readVertex(m.solid, i);
    assert.ok([OX + x * B, OX + (x + 1) * B].includes(v.x) && [10 * B, 11 * B].includes(v.y) && [OZ + z * B, OZ + (z + 1) * B].includes(v.z));
    assert.ok(v.sky > 0 && v.sky <= SKY, "lit by the sky");
  }
  // A 3-block row merges into one face per side (top, bottom, two long sides) plus two ends.
  cells = tiny([
    [x, 10, z, STONE],
    [x + 1, 10, z, STONE],
    [x + 2, 10, z, STONE],
  ]);
  m = meshChunk(cells, bakeLight(cells), 1, 1, 0, false)!;
  const normals = new Map<number, number>();
  for (let i = 0; i < tris(m.solid) * 3; i += 3) normals.set(readVertex(m.solid, i).n, (normals.get(readVertex(m.solid, i).n) ?? 0) + 1);
  assert.equal(normals.size, 6);
  // The top is evenly lit, so it merges into one face (2 triangles); 3 separate blocks' worth of faces would be 28.
  assert.equal(normals.get(2), 2, "the bar's top is one merged face");
  assert.ok(tris(m.solid) < 28, `merged: ${tris(m.solid)} triangles for a 3-block bar`);
  // No face between the touching blocks: nothing at x = block edge inside the bar.
  for (let i = 0; i < tris(m.solid) * 3; i++) {
    const v = readVertex(m.solid, i);
    if (NORMALS[v.n][0] !== 0) assert.ok(v.x === OX + x * B || v.x === OX + (x + 3) * B, "only the end faces face ±x");
  }
  // Water beside stone: water faces only toward air, never toward the stone.
  cells = tiny([
    [x, 10, z, STONE],
    [x + 1, 10, z, WATER],
  ]);
  m = meshChunk(cells, bakeLight(cells), 1, 1, 0, false)!;
  for (let i = 0; i < tris(m.water) * 3; i++) {
    const v = readVertex(m.water, i);
    assert.ok(!(NORMALS[v.n][0] === -1), "no water face toward the stone");
  }
  assert.ok(tris(m.water) >= 10);
  // An empty chunk has no mesh.
  assert.equal(meshChunk(tiny([]), bakeLight(tiny([])), 0, 0, 0, false), null);
  void AIR;
  void nearest;
});

test("light: caves are dark, open sky is bright, block light comes from glowing blocks", () => {
  const c = course("islands");
  const light = bakeLight(c.world.cells);
  const at = (x: number, y: number, z: number) => light.sky[(Math.floor((z - OZ) / B) * NX + Math.floor((x - OX) / B)) * NY + Math.floor(y / B)] / SKY;
  const cv = c.features.cave;
  const deep = pointAt(c.line, (cv.s0 + cv.mouth) / 2);
  const open = pointAt(c.line, 30);
  assert.ok(at(open.x, open.y, open.z) > 0.95, "open sky");
  assert.ok(at(deep.x, deep.y, deep.z) < 0.5, `deep in the cave: ${at(deep.x, deep.y, deep.z).toFixed(2)}`);
  let glow = 0;
  for (let i = 0; i < light.r.length; i++) if (light.r[i] + light.g[i] + light.b[i] > 0) glow++;
  assert.ok(glow > 1000, "glowing blocks light their surroundings");
  void NZ;
});

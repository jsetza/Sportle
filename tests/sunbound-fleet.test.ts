import assert from "node:assert/strict";
import test from "node:test";
import { qinv, qrot, sub, type V3 } from "../src/shared/sunbound.ts";
import { DRUMS, FLY, HINGE, HULLS, LOCK, MOUNTS, NAMED, RAIDER, SEATED, SHARD, jointAt, ledgerOf, raiderAt, sevenAt, shardAt, shipAt } from "../src/shared/sunboundfleet.ts";
import { SEVEN, SHORE } from "../src/shared/sunboundshore.ts";
import { makeModel } from "../src/client/sunboundmake.ts";

/** Triangles of a model, as nine numbers each. */
const solid = (name: string) => { const m = makeModel(name), out: number[][] = []; for (let i = 0; i < m.length; i += 42) out.push([...m.subarray(i, i + 3), ...m.subarray(i + 14, i + 17), ...m.subarray(i + 28, i + 31)]); return out; };
/** How far along a line something is hit, or infinity. */
function hit(tris: number[][], o: V3, d: V3, from: number): number {
  let best = Infinity;
  for (const t of tris) {
    const ax = t[3] - t[0], ay = t[4] - t[1], az = t[5] - t[2], bx = t[6] - t[0], by = t[7] - t[1], bz = t[8] - t[2],
      px = d[1] * bz - d[2] * by, py = d[2] * bx - d[0] * bz, pz = d[0] * by - d[1] * bx, det = ax * px + ay * py + az * pz;
    if (Math.abs(det) < 1e-9) continue;
    const sx = o[0] - t[0], sy = o[1] - t[1], sz = o[2] - t[2], u = (sx * px + sy * py + sz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
    if (v < 0 || u + v > 1) continue;
    const w = (bx * qx + by * qy + bz * qz) / det;
    if (w > from && w < best) best = w;
  }
  return best;
}
const eyes = MOUNTS.map((m): V3 => [m.x, m.y + SEATED, m.z - SEVEN.z]);
/** Everything there is to shoot at on the way in, measured from the forward gun, with the second of the flight it is there. */
const prey: { fly: number; at: V3 }[] = [];
for (let t = 0; t < SHARD.time; t += 0.5) { const d = shardAt(t); prey.push({ fly: Math.min(8, t), at: [0.03 * d, 0.02 * d, -d] }); }
for (const i of [0, 1]) for (let t = 0; t < RAIDER.lap; t += 0.5) prey.push({ fly: Math.min(25, 9 + t), at: raiderAt(i, t) });
for (let i = 0; i < LOCK.joints; i++) for (let t = 0; t < 30; t += 1) prey.push({ fly: 25 + t, at: jointAt(i, t) });

test("nothing of Seven's own stands between any of her four guns and what they are asked to hit", () => {
  const hull = solid("sevenout");
  eyes.forEach((e, n) => {
    let shut = 0;
    for (const p of prey) {
      // The two on her shoulders have her roof beside them: what is far round on the other side is for the other three.
      if ((n === 1 || n === 2) && p.at[0] * (n === 1 ? 1 : -1) > 0.5 * -p.at[2]) continue;
      const to: V3 = [eyes[0][0] + p.at[0], eyes[0][1] + p.at[1], eyes[0][2] + p.at[2]], d = sub(to, e), l = Math.hypot(...d);
      // The frame of her own glass doesn't count: it is there to look through.
      if (hit(hull, e, [d[0] / l, d[1] / l, d[2] / l], 1.9) < l - 4) shut++;
    }
    assert.equal(shut, 0, `${MOUNTS[n].name}: ${shut} of ${prey.length} behind her own hull`);
  });
});
test("in every bank, no other ship flies between a gun and its target", () => {
  const size = { transport: [6, 4, 21], interceptor: [8, 2, 7], siege: [46, 34, 77], command: [14, 22, 46], courier: [8, 4, 22] } as const, middle = { transport: 4, interceptor: 2, siege: 14, command: 19, courier: 1 } as const;
  const bad: string[] = [];
  let looked = 0;
  for (const p of prey) {
    const me = sevenAt(p.fly), l = ledgerOf({}, p.fly), inv = qinv(me.q);
    for (const h of HULLS) {
      if (h.n === NAMED.seven || h.n === NAMED.twelve) continue;
      const s = shipAt(h.n, p.fly, p.fly, l, me);
      if (!s || s.seen < 0.3) continue;
      const off = qrot(inv, sub(s.p, me.p)), far = Math.hypot(...off);
      if (far > 420) continue;
      const turn = qinv(s.q), [w, t, d] = size[h.role], y0 = middle[h.role];
      eyes.forEach((e, n) => {
        looked++;
        const to: V3 = [eyes[0][0] + p.at[0], eyes[0][1] + p.at[1], eyes[0][2] + p.at[2]],
          a = qrot(turn, sub(qrot(me.q, e), sub(s.p, me.p))), b = qrot(turn, sub(qrot(me.q, to), sub(s.p, me.p)));
        let t0 = 0, t1 = 0.97;
        [w, t, d].forEach((half, i) => { const c = i === 1 ? y0 : 0, v = b[i] - a[i], lo = (c - half - a[i]) / v, hi = (c + half - a[i]) / v; t0 = Math.max(t0, Math.min(lo, hi)); t1 = Math.min(t1, Math.max(lo, hi)); });
        if (t0 < t1) bad.push(`${h.n} (${h.role}) in front of the ${MOUNTS[n].name} at ${p.fly.toFixed(1)}`);
      });
    }
  }
  assert.ok(looked > 1000);
  assert.ok(bad.length <= looked * 0.002, `${bad.length} of ${looked}: ${[...new Set(bad)].slice(0, 12).join("; ")}`);
});
test("the harbour guns can be seen from the forward gun all the way in, over her own nose", () => {
  const hull = solid("sevenout");
  for (let fly = FLY.guns[0] + 2; fly < FLY.guns[1]; fly += 1) for (const d of DRUMS) {
    const me = sevenAt(fly), at = qrot(qinv(me.q), sub([d.x, d.y, d.z], me.p)), v = sub(at, eyes[0]), l = Math.hypot(...v);
    // Where they are is worked out in the shore's own frame, and so is she.
    if (v[2] > -l * 0.7) continue;
    assert.ok(hit(hull, eyes[0], [v[0] / l, v[1] / l, v[2] / l], 1.9) > l - 40, `${d.id} at ${fly}`);
  }
  assert.ok(SHORE.x > 0);
});
test("each kind of ship has an outline of its own, and what moves on it is made about its hinge", () => {
  const box = (n: string) => { const m = makeModel(n), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < m.length; i += 14) for (let k = 0; k < 3; k++) { assert.ok(Number.isFinite(m[i + k])); lo[k] = Math.min(lo[k], m[i + k]); hi[k] = Math.max(hi[k], m[i + k]); } return { lo, hi, tris: m.length / 42 }; };
  const t = box("hull:transport"), i = box("hull:interceptor"), s = box("hull:siege"), c = box("hull:command"), h = box("hull:courier");
  assert.ok(s.hi[1] - s.lo[1] > 60 && s.hi[2] - s.lo[2] > 140 && s.hi[2] - s.lo[2] < 160);
  assert.ok(c.hi[1] > 36 && Math.abs(c.hi[2] - c.lo[2] - 88) < 8);
  assert.ok(t.hi[2] - t.lo[2] > 38 && t.hi[2] - t.lo[2] < 48 && i.hi[2] - i.lo[2] < 16 && h.hi[1] < 6);
  // Forty of the first kind are drawn at once.
  assert.ok(t.tris < 3400 && i.tris < 1200 && s.tris < 9000 && c.tris < 2600, [t.tris, i.tris, s.tris, c.tris].join());
  for (const n of ["icblade:l", "icblade:r", "brakevane:l", "brakevane:r", "siegeshutter", "heronleaf:l", "heronleaf:r"]) { const b = box(n); assert.ok(b.lo.every((v, k) => v <= 0.25 && b.hi[k] >= -0.25), n); }
  assert.ok(box("icblade:l").lo[0] < -7 && box("icblade:r").hi[0] > 7);
  assert.equal(new Set(HINGE.shutters).size, HINGE.shutters.length);
});

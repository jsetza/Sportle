/** SUNBOUND: how far something thrown or fired really gets before there is something in its way, and which way the surface it struck faces. One table of solids for people, shots and shells. */
import { add, mul as times, norm, sub, type V3 } from "./sunbound.ts";
import { castWorld, type Gone } from "./sunboundworld.ts";

export type Landing = { /** How much of the way it got, 0..1. */ u: number; p: V3; on: "sand" | "stone" | "" };
/** Along an arc from `a` to `b`, `high` metres over the straight line in the middle. World coordinates. */
export function flight(a: V3, b: V3, high: number, gone: Gone, parts = 9): Landing {
  const at = (u: number): V3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u + high * 4 * u * (1 - u), a[2] + (b[2] - a[2]) * u];
  let p = a;
  for (let i = 1; i <= parts; i++) {
    const q = at(i / parts), d = sub(q, p), l = Math.hypot(...d);
    if (l > 1e-6) {
      const n = times(d, 1 / l), c = castWorld(p, n, l, gone);
      if (c.on && c.d < l - 1e-4) return { u: (i - 1 + c.d / l) / parts, p: add(p, times(n, c.d)), on: c.on };
    }
    p = q;
  }
  return { u: 1, p: b, on: "" };
}
/** Which way a surface faces where a line from `from` along `dir` meets it, `d` metres off: found by two more lines beside it. */
export function facing(from: V3, dir: V3, d: number, gone: Gone): V3 {
  const back = times(dir, -1), side = norm(Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [-dir[2], 0, dir[0]]), up = norm([side[1] * dir[2] - side[2] * dir[1], side[2] * dir[0] - side[0] * dir[2], side[0] * dir[1] - side[1] * dir[0]]), e = 0.05;
  const hit = (o: V3): V3 | null => { const s = add(from, o), c = castWorld(s, dir, d + 0.6, gone); return c.on && Math.abs(c.d - d) < 0.4 ? add(s, times(dir, c.d)) : null; };
  const p = add(from, times(dir, d)), u = hit(times(side, e)), v = hit(times(up, e));
  if (!u || !v) return back;
  const s = sub(u, p), t = sub(v, p), n = norm([s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]]);
  if (!Number.isFinite(n[0])) return back;
  return n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2] > 0 ? times(n, -1) : n;
}

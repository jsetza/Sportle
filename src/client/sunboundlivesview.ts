/** SUNBOUND: draws the people and neighbourhoods of sunboundlives.ts. No rules, no solids. */
import { type Q4, type SunView, type V3 } from "../shared/sunbound.ts";
import type { Item, Mesh } from "./sunboundgfx.ts";
import { doing, facing, foot, lifeOf, spot, type Now, type Soul, type Thing } from "./sunboundlives.ts";
import { single, type Body } from "./sunboundpose.ts";

export type LiveCtx = {
  eye: V3; t: number; draw: number;
  /** The eased look: far bustle goes first. */
  low: boolean;
  age: (id: string) => number;
  mesh: (n: string) => Mesh;
  seen: (p: V3, r: number, max: number) => boolean;
  person: (style: string, x: number, y: number, z: number, h: number, o: Partial<Body>) => void;
};
type Placed<T> = { o: T; p: V3 };
export class LivesView {
  private of = "";
  private things: Placed<Thing>[] = [];
  private souls: Placed<Soul>[] = [];
  private walk: { x: number; z: number; t: number; v: number; f: number }[] = [];
  /** `reveal`: seconds into the opening pictures, or null. */
  items(items: Item[], c: LiveCtx, v: SunView, reveal: number | null) {
    if (this.of !== v.mission) {
      this.of = v.mission;
      this.walk = [];
      const l = lifeOf(v.mission),
        put = <T extends { at: V3 }>(o: T, at = spot): Placed<T> => ({ o, p: at(v.mission, o.at) });
      this.things = l?.things.map((o) => put(o)) ?? [];
      this.souls = l?.souls.map((o) => put(o, foot)) ?? [];
    }
    const now: Now = { t: c.t, r: reveal ?? 99, v, age: c.age };
    for (const { o, p } of this.things) {
      if ((o.shot && reveal === null) || (o.when && !o.when(v))) continue;
      const m = o.move ? o.move(now) : {};
      if (!m) continue;
      const at: V3 = [p[0] + (m.x ?? 0) - c.eye[0], p[1] + (m.y ?? 0) - c.eye[1], p[2] + (m.z ?? 0) - c.eye[2]];
      if (!c.seen(at, (o.r ?? 2) * (o.s ?? 1), (o.max ?? 600) * c.draw)) continue;
      const q: Q4 = facing((o.face ?? 0) + ((m.turn ?? 0) * 180) / Math.PI, (o.tip ?? 0) + (m.tip ?? 0), (o.roll ?? 0) + (m.roll ?? 0));
      items.push({ mesh: c.mesh(o.mesh), bones: (o.bones ?? single)(q, at, (o.s ?? 1) * (m.s ?? 1)), sand: o.sand ?? 0, far: o.far });
    }
    for (const [i, { o, p }] of this.souls.entries()) {
      if ((o.shot && reveal === null) || (o.when && !o.when(v))) continue;
      if (o.far && c.low && reveal === null) continue;
      const m = o.move ? o.move(now) : {};
      if (!m) continue;
      const x = p[0] + (m.x ?? 0),
        y = p[1] + (m.y ?? 0),
        z = p[2] + (m.z ?? 0);
      if (!c.seen([x - c.eye[0], y - c.eye[1], z - c.eye[2]], 1.4, (o.far ? 260 : 150) * c.draw)) continue;
      const h = (o.face === "ren" ? Math.atan2(v.x - x, -(v.z - z)) : (o.face * Math.PI) / 180) + (m.turn ?? 0);
      // Whoever is on the move walks at the pace they move.
      const w = (this.walk[i] ??= { x, z, t: c.t, v: 0, f: i }),
        dt = c.t - w.t;
      if (dt > 0.001) {
        const d = Math.hypot(x - w.x, z - w.z),
          v2 = dt < 0.5 && d / dt < 6 ? d / dt : 0;
        w.v += (v2 - w.v) * Math.min(1, dt * 10);
        w.f += Math.min(d, 0.5) * 2.6;
        w.x = x; w.z = z; w.t = c.t;
      }
      const body = doing(o.act, c.t + i * 1.7);
      if (m.hand) body.hand = { p: m.hand, q: [0, 0, 0, 1] };
      if (w.v > 0.12) body.pace = Math.min(1.4, w.v * 0.5), (body.phase = w.f);
      c.person(o.style, x, y, z, h, { ...body, scale: o.s ?? 1 });
    }
  }
}

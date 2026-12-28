/**
 * SUNBOUND: what shots and explosions do to a place, in every mission. A pit where a shot struck
 * stone, glass where it struck sand, holes, scorched walls and pieces lying about. World
 * coordinates; the war's own strikes (sunboundwrathview.ts) keep theirs in the shore's.
 */
import { add, clamp, mul as times, norm, sub, type SunView, type V3 } from "../shared/sunbound.ts";
import { facing } from "../shared/sunboundflight.ts";
import { castWorld, goneFrom, ground } from "../shared/sunboundworld.ts";
import { BLAST_WANT, Blasts, type Kind } from "./sunboundblast.ts";
import type { Kit } from "./sunboundfront.ts";
import type { Host, Mesh } from "./sunboundgfx.ts";
import { Hosts } from "./sunboundranksview.ts";

type Ctx = { eye: V3; fwd: V3; t: number; dt: number; low: boolean; busy: number; mesh: (n: string) => Mesh; puff: Kit["puff"]; burst: (x: number, y: number, z: number, w: number) => void; lamp: (x: number, y: number, z: number, w: number) => void };
export class Havoc {
  readonly blasts = new Blasts();
  private hosts: Hosts | null = null;
  private due: { p: V3; s: number; o: Kind }[] = [];
  private was = "";
  /** Something has gone off. */
  boom(p: V3, s: number, o: Kind = {}) { if (this.due.length < 8) this.due.push({ p, s, o }); }
  /** A shot from `from` struck at `at`. `s`: how wide the mark is (m). */
  shot(v: SunView, from: V3, at: V3, s: number, on: string) {
    const d = sub(at, from), l = Math.hypot(...d);
    if (l < 0.2 || l > 140) return;
    const dir = norm(d), n = facing(from, dir, l, goneFrom(v));
    this.blasts.pock(at, n, s, this.t, on === "sand");
    this.blasts.shed(add(at, times(n, 0.05)), s * 0.55, on === "sand" ? 1 : 3, "earth", 0.5);
  }
  private t = 0;
  draw(v: SunView, c: Ctx): Host[] {
    const h = (this.hosts ??= new Hosts(c.mesh)), E = c.eye;
    this.t = c.t;
    if (this.was !== v.mission) (this.was = v.mission), this.blasts.clear(), (this.due.length = 0);
    const gone = goneFrom(v);
    this.blasts.floor = (x, z) => ground(x, z, v.y + 2.5);
    this.blasts.walls = (p, dir, far) => { const q = castWorld(p, dir, far, gone); return q.on === "stone" ? { d: q.d, n: facing(p, dir, q.d, gone) } : null; };
    h.begin();
    const k = {
      v, t: c.t, dt: c.dt, low: c.low, c: { busy: c.busy },
      rel: (x: number, y: number, z: number): V3 => [x - E[0], y - E[1], z - E[2]],
      vis: (o: V3, r: number, max = 900) => { const d = Math.hypot(...o); return d - r < max && (d < r + 20 || o[0] * c.fwd[0] + o[1] * c.fwd[1] + o[2] * c.fwd[2] > d * 0.2 - r); },
      host: (mesh: string, o: V3, q: number[], s = 1, light = 1, tone = 1) => h.add(mesh, o[0], o[1], o[2], s, q[0], q[1], q[2], q[3], -1, light, tone, { shadow: false }),
      puff: c.puff, ring: () => {}, lamp: (x: number, y: number, z: number, w: number) => c.lamp(x - E[0], y - E[1], z - E[2], w), burst: (x: number, y: number, z: number, w: number) => c.burst(x - E[0], y - E[1], z - E[2], w),
    } as unknown as Kit;
    for (const b of this.due.splice(0)) this.blasts.go(k, b.p, b.s, b.o);
    this.blasts.step(k);
    return h.list();
  }
  /** How bright whatever has gone off makes everything, 0..1. */
  get flash() { return clamp(this.blasts.flash, 0, 0.6); }
}
export const HAVOC_WANT = BLAST_WANT.filter((n) => /^(chunk|blasthole|pock)/.test(n));

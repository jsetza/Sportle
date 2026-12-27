/**
 * SUNBOUND, Reenacted: how a soldier in the ranks behaves when a real body comes near. Each keeps
 * the place their company gives them. Only when somebody is about to walk into them do they take a
 * planted half-step to one side, and they finish it and step back once the way is clear; nobody
 * further off moves at all. A threat close by is turned to and faced. Whoever stops being a full
 * fighter walks back to their company from where they were standing. Pictures only: no server state.
 */
import { clamp, wrap } from "../shared/sunbound.ts";

/** Somebody to make room for (shore coordinates): where they are, how fast they are going, and the room they need (m). */
export type Passer = { x: number; z: number; y: number; vx: number; vz: number; r: number; /** The player: enemies face them. */ live: boolean };
export type Own = { x: number; z: number; vx: number; vz: number; /** Which way they are stepping, and until when they stick to it. */ side: number; until: number; h: number; seen: number; /** Where they were drawn last, and how far they have walked: feet keep time with the ground. */ lx: number; lz: number; walked: number; pace: number };
export const MANNERS = { /** Seconds ahead that are looked at. */ ahead: 0.65, /** The most anyone steps aside (m). */ most: 1, /** Side steps: speed and how quickly it is gained. */ speed: 1.7, gain: 9, /** Walking back to the ranks. */ home: 2.5, /** Before they change their mind (s). */ keep: 1.3, /** Who faces a threat (m), and how fast they turn (rad/s). */ face: 6.5, turn: 3.4 } as const;
const M = MANNERS;

export class Manners {
  private own = new Map<number, Own>();
  private lent = new Map<number, [number, number]>();
  private tick = 0;
  clear() { this.own.clear(); this.lent.clear(); }
  get size() { return this.own.size; }
  /** Before anybody is asked about: who the server has as real fighters just now, and where. */
  begin(fighters: readonly { man?: number; x: number; z: number; s: string }[], ox: number, oz: number) {
    this.tick++;
    for (const f of fighters) if (f.man !== undefined && f.man >= 0) { const at = this.lent.get(f.man); at ? ((at[0] = f.x - ox), (at[1] = f.z - oz)) : this.lent.set(f.man, [f.x - ox, f.z - oz]); }
  }
  /** Those nobody has asked about for a while are forgotten. */
  end(out: ReadonlySet<number>) {
    if (this.tick % 30) return;
    for (const [id, o] of this.own) if (this.tick - o.seen > 40) this.own.delete(id);
    if (this.lent.size > 60) for (const id of this.lent.keys()) if (!out.has(id)) this.lent.delete(id);
  }
  /** What is left of a step aside when the server makes a fighter of somebody: they come from where they were seen. */
  taken(id: number): [number, number] | null { const o = this.own.get(id); return o && this.tick - o.seen < 4 ? [o.x, o.z] : null; }
  /**
   * Where person `id` is, given their own place and heading. Null: exactly there, and nothing to remember.
   * `foe`: they face the player; `room` moves a spot out of walls.
   */
  step(id: number, x: number, z: number, y: number, h: number, passers: readonly Passer[], foe: boolean, now: number, dt: number, room: (p: { x: number; z: number }, y: number) => void): Own | null {
    let o = this.own.get(id);
    const back = this.lent.get(id);
    if (back) {
      // Back from the fight: from where they stood, on foot.
      this.lent.delete(id);
      const dx = back[0] - x, dz = back[1] - z;
      if (Math.hypot(dx, dz) < 40) this.own.set(id, (o = { x: dx, z: dz, vx: 0, vz: 0, side: 0, until: 0, h: 0, seen: this.tick, lx: back[0], lz: back[1], walked: 0, pace: 0 }));
    }
    let wx = 0, wz = 0, near = Infinity, face = 0, any = false;
    for (const p of passers) {
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
      if (d > 9 || Math.abs(p.y - y) > 3) continue;
      if (p.live && d < near) (near = d), (face = Math.atan2(-dx, dz));
      const v = Math.hypot(p.vx, p.vz), t = v > 0.2 ? clamp((dx * p.vx + dz * p.vz) / (v * v), 0, M.ahead) : 0, qx = p.x + p.vx * t, qz = p.z + p.vz * t, ex = x - qx, ez = z - qz, e = Math.hypot(ex, ez);
      if (e >= p.r) continue;
      any = true;
      o ??= this.fresh(id, x, z);
      if (v > 0.2) {
        // Across their way, to whichever side is shorter; and that is the side it stays.
        const nx = -p.vz / v, nz = p.vx / v, off = ex * nx + ez * nz;
        if (!o.side || now > o.until) o.side = Math.abs(off) > 0.06 ? Math.sign(off) : id % 2 ? 1 : -1;
        o.until = now + M.keep;
        const need = p.r - off * o.side;
        wx += nx * o.side * need;
        wz += nz * o.side * need;
      } else {
        const k = (p.r - e) / Math.max(0.05, e), a = id * 2.4;
        wx += e > 0.05 ? ex * k : Math.sin(a) * p.r;
        wz += e > 0.05 ? ez * k : Math.cos(a) * p.r;
        o.until = now + M.keep * 0.5;
      }
    }
    const looks = foe && near < M.face;
    if (!o) { if (!looks) return null; o = this.fresh(id, x, z); }
    if (this.tick - o.seen > 3) { o.lx = x + o.x; o.lz = z + o.z; }
    o.seen = this.tick;
    const far = Math.hypot(o.x, o.z), w = Math.hypot(wx, wz);
    if (w > M.most) (wx *= M.most / w), (wz *= M.most / w);
    // Not back at once: the step is finished first, so nobody rocks to and fro.
    if (!any && now < o.until && far < M.most + 0.2) (wx = o.x), (wz = o.z);
    const ex = wx - o.x, ez = wz - o.z, e = Math.hypot(ex, ez), top = Math.min(far > M.most + 0.3 ? M.home : any ? M.speed : 0.9, Math.sqrt(2 * M.gain * 0.5 * e)),
      gx = e > 0.004 ? (ex / e) * top - o.vx : -o.vx, gz = e > 0.004 ? (ez / e) * top - o.vz : -o.vz, g = Math.hypot(gx, gz), a = g > M.gain * dt ? (M.gain * dt) / g : 1;
    o.vx += gx * a; o.vz += gz * a;
    o.x += o.vx * dt; o.z += o.vz * dt;
    const at = { x: x + o.x, z: z + o.z };
    if (far > 0.01 || any) { room(at, y); (o.x = at.x - x), (o.z = at.z - z); }
    // Turned to, never snapped to.
    const walks = Math.hypot(o.vx, o.vz) > 1.3 && far > M.most + 0.3, to = wrap((walks ? Math.atan2(o.vx, -o.vz) : looks ? face : h) - h);
    o.h += clamp(wrap(to - o.h), -M.turn * dt, M.turn * dt);
    if (!any && !looks && far < 0.02 && Math.abs(o.h) < 0.02) { this.own.delete(id); return null; }
    return o;
  }
  private fresh(id: number, x: number, z: number): Own {
    const o = { x: 0, z: 0, vx: 0, vz: 0, side: 0, until: 0, h: 0, seen: this.tick, lx: x, lz: z, walked: 0, pace: 0 };
    this.own.set(id, o);
    return o;
  }
}

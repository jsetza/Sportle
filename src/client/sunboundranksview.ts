/**
 * SUNBOUND, Reenacted: two thousand soldiers on one shore, as they are seen. The server sends
 * eighty companies and what has become of everybody; where each person stands follows from those
 * and the battle's clock (sunboundarmy.ts), so nobody is sent one by one and everyone sees the same.
 *
 * Each person is one model at a time: whole when close, plain in the middle distance, an outline
 * far off. Whoever the server has turned into a real opponent or friend is left out here, and
 * nobody stands on top of a player.
 */
import { clamp, lerp, smooth, type SunView } from "../shared/sunbound.ts";
import { ADVANCE, ARMY, AWAY, BACK, CAPTURED, FIGHT, FRONT, HOLD, LOST, PARTS, PINNED, REGROUP, WITHDRAWN, WOUNDED, YIELD, bearerOf, footing, idOf, readBlock, readRoll, standing, whoIs, type Block, type Stand, countOf, type Count } from "../shared/sunboundarmy.ts";
import { seeded } from "../shared/sunboundfleet.ts";
import { CROWN, SHORE, landAt } from "../shared/sunboundshore.ts";
import { HOST_STRIDE, type Host, type Mesh } from "./sunboundgfx.ts";
import { frameAt, type ClipName } from "./sunboundrankmesh.ts";

/** Many of the same model, gathered through a frame. */
export class Hosts {
  private all = new Map<string, Host & { room: number }>();
  private mesh: (n: string) => Mesh;
  constructor(mesh: (n: string) => Mesh) { this.mesh = mesh; }
  begin() { for (const h of this.all.values()) h.n = 0; }
  /** One more of `name`: from the eye, its size, how it is turned, and how it looks. */
  add(name: string, x: number, y: number, z: number, size: number, qx: number, qy: number, qz: number, qw: number, row = -1, light = 1, tone = 1, o?: Pick<Host, "shadow" | "far" | "still">) {
    let h = this.all.get(name);
    if (!h) this.all.set(name, (h = { mesh: this.mesh(name), n: 0, data: new Float32Array(HOST_STRIDE * 32), room: 32, ...o }));
    if (h.n === h.room) { const d = new Float32Array((h.room *= 2) * HOST_STRIDE); d.set(h.data); h.data = d; }
    const d = h.data, i = h.n++ * HOST_STRIDE;
    d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = size;
    d[i + 4] = qx; d[i + 5] = qy; d[i + 6] = qz; d[i + 7] = qw;
    d[i + 8] = row; d[i + 9] = light; d[i + 10] = tone; d[i + 11] = 0;
  }
  /** Those there are any of. A model that has only just been built takes the place of its stand-in. */
  list(): Host[] { const out: Host[] = []; for (const [n, h] of this.all) if (h.n) (h.mesh = this.mesh(n)), (h.cast = n.startsWith("trooper:") ? this.mesh(n.includes("guard") ? "rank:guard" : "rank:free") : undefined), out.push(h); return out; }
}

/** The ground, remembered on a grid as it is asked for: two thousand people ask every frame. */
class Ground {
  private static readonly W = 1100;
  private at = new Float32Array(1100 * 560).fill(NaN);
  private one(i: number, j: number) {
    const k = j * Ground.W + i;
    if (k < 0 || k >= this.at.length) return 0;
    const v = this.at[k];
    return v === v ? v : (this.at[k] = Math.max(-0.35, landAt(i * 2 - 1100, j * 2 - 620)));
  }
  y(x: number, z: number) {
    const u = (x + 1100) / 2, w = (z + 620) / 2, i = Math.floor(u), j = Math.floor(w), a = u - i, b = w - j;
    return lerp(lerp(this.one(i, j), this.one(i + 1, j), a), lerp(this.one(i, j + 1), this.one(i + 1, j + 1), a), b);
  }
}
type Smooth = Block & { seen: boolean; bearer: number };
/** Somebody who has just gone down: where, since when, and what became of them. */
type Down = { id: number; x: number; y: number; z: number; h: number; t: number; fate: number };
const LOOKS = [["trooper:free", "trooper:free2", "trooper:bareheaded"], ["trooper:guard", "trooper:guard2"]] as const;
/** How many whole people at once, and where plain ones take over from outlines (m), by how much a machine can do. */
const LIMITS = [[10, 26, 80], [18, 34, 130], [30, 42, 190]] as const;
export type Ranked = { x: number; y: number; z: number; h: number; side: number; st: number; d: number };

export class RanksView {
  private blocks: Smooth[] = Array.from({ length: ARMY.all / 25 }, () => ({ x: 0, z: 0, h: 0, front: 0, st: AWAY, seen: false, bearer: -1 }));
  private want: Block[] = this.blocks.map((b) => ({ ...b }));
  private fate = new Uint8Array(ARMY.all);
  private last: Record<string, string> = {};
  private down: Down[] = [];
  private ground = new Ground();
  private clock = 0;
  private known = false;
  private near: { id: number; d: number; x: number; y: number; z: number; h: number; pace: number; beat: number; st: number }[] = [];
  /** How many were drawn at each level in the last frame, for the performance display and for tests. */
  readonly shown = { whole: 0, plain: 0, outline: 0 };
  /** Whoever is close, for sound and for people who look at each other. */
  readonly around: Ranked[] = [];
  /** How many of the closest thirty are fighting: what the battle sounds like from here (0..1). */
  heat = 0;
  /** Companies whose shields have only just met somebody else's: whoever plays the sounds empties this. */
  readonly met: { x: number; z: number }[] = [];
  /** Where the Crown's companies are fighting, in the world. */
  fights(): { x: number; z: number }[] {
    return this.blocks.filter((b, i) => i >= this.blocks.length / 2 && b.seen && b.st === FIGHT).map((b) => ({ x: SHORE.x + b.x, z: SHORE.z + b.z }));
  }

  private read(v: SunView, dt: number) {
    const a = v.army!;
    const t = Number(a.t ?? 0), off = t - this.clock;
    this.clock = Math.abs(off) > 2.5 ? t : this.clock + dt * clamp(1 + (off - 0.5) * 0.2, 0.7, 1.3);
    const n = this.want.length / PARTS.blocks, people = ARMY.all / PARTS.roll;
    for (let i = 0; i < PARTS.blocks; i++) {
      const s = a["b" + i];
      if (!s || this.last["b" + i] === s) continue;
      this.last["b" + i] = s;
      for (let k = 0; k < n; k++) this.want[i * n + k] = readBlock(s, k * 8);
    }
    for (let i = 0; i < PARTS.roll; i++) {
      const s = a["r" + i];
      if (!s || this.last["r" + i] === s) continue;
      const was = this.known ? this.fate.slice(i * people, i * people + people) : null;
      this.last["r" + i] = s;
      if (!readRoll(s, this.fate, i * people, people) || !was) continue;
      for (let k = 0; k < people; k++) if (!was[k] && this.fate[i * people + k]) this.fell(i * people + k);
      for (let c = Math.floor((i * people) / 25); c < ((i + 1) * people) / 25; c++) this.blocks[c].bearer = -1;
    }
    this.known = true;
    const e = 1 - Math.exp(-dt * 3.2);
    this.blocks.forEach((b, i) => {
      const w = this.want[i];
      if (!b.seen || w.front !== b.front || Math.hypot(w.x - b.x, w.z - b.z) > 30) Object.assign(b, w, { seen: true });
      else {
        b.x += (w.x - b.x) * e;
        b.z += (w.z - b.z) * e;
        b.h += Math.atan2(Math.sin(w.h - b.h), Math.cos(w.h - b.h)) * e;
        if (w.st === FIGHT && b.st !== FIGHT && b.st !== PINNED && this.met.length < 6) this.met.push({ x: SHORE.x + b.x, z: SHORE.z + b.z });
        b.st = w.st;
      }
    });
  }
  /** Both sides as this page last heard: standing, wounded, captured, withdrawn, lost. */
  count(): [Count, Count] | null { return this.known ? [countOf(this.fate, 0), countOf(this.fate, 1)] : null; }
  private spot: Stand = { x: 0, z: 0, h: 0, pace: 0, beat: 0 };
  private y(front: number, x: number, z: number) { return z < CROWN.z + 140 || front === FRONT.rail || front === FRONT.steps ? footing(front, x, z, CROWN.up) : this.ground.y(x, z); }
  private fell(id: number) {
    const f = this.fate[id], w = whoIs(id), b = this.blocks[w.side * 40 + w.company - 1];
    // Whoever left the field walked off it, and whoever gave up is sitting with the rest.
    if (!b.seen || b.st === AWAY || f === WITHDRAWN) return;
    const s = standing(id, b, this.clock, this.spot);
    this.down.push({ id, x: s.x, z: s.z, h: s.h, y: this.y(b.front, s.x, s.z), t: 0, fate: f });
    if (this.down.length > 90) this.down.shift();
  }
  /**
   * Everybody, for this frame. `eye` in the world; `clear` are the players, whom nobody stands on;
   * `ahead` the way the camera looks; `up` how high High Orris is just now over where its people stand.
   */
  draw(h: Hosts, v: SunView, eye: readonly [number, number, number], ahead: readonly [number, number, number], dt: number, level: 0 | 1 | 2, seen: (x: number, y: number, z: number, r: number) => boolean) {
    const n = this.shown;
    n.whole = n.plain = n.outline = 0;
    this.around.length = 0;
    this.heat = 0;
    if (!v.army) { this.known = false; this.last = {}; this.down.length = 0; for (const b of this.blocks) b.seen = false; return; }
    this.read(v, dt);
    const [most, whole, plain] = LIMITS[level], out = new Set<number>(), ex = eye[0] - SHORE.x, ez = eye[2] - SHORE.z;
    for (const f of [...v.foes, ...v.allies]) if (f.man !== undefined && f.man >= 0) out.add(f.man);
    const clear = [v, ...v.friends.filter((f) => !f.away)].map((p) => [p.x - SHORE.x, p.z - SHORE.z, p.y] as const), close = v.foes.filter((f) => f.s !== "dead").map((f) => [f.x - SHORE.x, f.z - SHORE.z] as const);
    this.near.length = 0;
    this.blocks.forEach((b, i) => {
      if (b.st === AWAY || !b.seen) return;
      const side = i >= 40 ? 1 : 0, no = (i % 40) + 1, cy = this.y(b.front, b.x, b.z), far = Math.hypot(b.x - ex, b.z - ez);
      if (far > 40 && !seen(SHORE.x + b.x - eye[0], cy - eye[1], SHORE.z + b.z - eye[2], 30)) return;
      if (b.bearer < 0) b.bearer = bearerOf(this.fate, side, no);
      for (let q = 0; q < 25; q++) {
        const id = idOf(side, no, Math.floor(q / 5), q % 5), f = this.fate[id];
        if (f !== 0 && f !== CAPTURED) continue;
        if (out.has(id)) continue;
        const s = standing(id, b, this.clock, this.spot);
        let x = s.x, z = s.z;
        // Room round whoever is playing: the fight they are in is theirs.
        for (const [cx, cz, cy2] of clear) {
          const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz), r = side ? 6.6 : 3.4;
          if (d < r && Math.abs(cy2 - cy) < 5) { const k = r / Math.max(0.2, d); x = cx + dx * k; z = cz + dz * k; }
        }
        for (const [cx, cz] of close) { const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz); if (d < 1.7) { const k = 1.7 / Math.max(0.1, d); x = cx + dx * k; z = cz + dz * k; } }
        const y = this.y(b.front, x, z), d = Math.hypot(x - ex, y - eye[1], z - ez);
        this.near.push({ id, d, x, y, z, h: s.h, pace: s.pace, beat: s.beat, st: f === CAPTURED ? YIELD : b.st });
        if (id === b.bearer && b.st !== YIELD) {
          const sway = 0.06 * Math.sin(this.clock * 1.3 + id), a = -s.h / 2;
          h.add(side ? "standard:guard" : no === 3 ? "standard:white" : "standard:free", SHORE.x + x + Math.cos(s.h) * 0.34 - eye[0], y + (b.st === PINNED ? -0.5 : 0) - eye[1], SHORE.z + z + Math.sin(s.h) * 0.34 - eye[2], 1, sway * 0.5, Math.sin(a), sway * 0.4, Math.cos(a), -1, 1, 1, { shadow: false, still: false });
        }
      }
    });
    // The whole ones are whoever is nearest, and in front of the glass before behind it.
    const rate = (p: { d: number; x: number; z: number }) => p.d + ((p.x - ex) * ahead[0] + (p.z - ez) * ahead[2] < -1 ? 12 : 0);
    const first = this.near.filter((p) => p.d < whole).sort((p, q) => rate(p) - rate(q)), cut = first.length > most ? rate(first[most]) : 1e9;
    let busy = 0, count = 0;
    for (const p of this.near) {
      const side = p.id >= 1000 ? 1 : 0, a = seeded(p.id, 20), u = this.clock * (0.55 + a * 0.35) + a * 9;
      let clip: ClipName = "idle", k = u * 0.4;
      if (p.st === ADVANCE || p.st === BACK) (clip = p.st === BACK || a > 0.35 ? "run" : "march"), (k = this.clock * (clip === "run" ? 1.45 : 0.95) * (0.92 + a * 0.16) + a);
      else if (p.st === FIGHT) {
        // An exchange of blows: guard, strike, step out. Nobody keeps their neighbour's time.
        const turn = Math.floor(this.clock * (0.3 + seeded(p.id) * 0.16) + seeded(p.id, 1) * 7), r = seeded(p.id, turn % 97);
        clip = r < 0.36 ? "cut" : r < 0.6 ? "sweep" : r < 0.85 ? "guard" : r < 0.95 ? "stagger" : "idle";
        k = p.beat;
      } else if (p.st === PINNED) (clip = a < 0.6 ? "kneel" : "guard"), (k = u * 0.5);
      else if (p.st === YIELD) clip = a < 0.7 ? "sit" : "kneel", (k = u * 0.15);
      else if (p.st === REGROUP) clip = a < 0.3 ? "kneel" : a < 0.42 ? "drag" : "idle";
      else if (p.st === HOLD) clip = side || a < 0.72 ? "idle" : "cheer", (k = clip === "cheer" ? u * 0.5 : u * 0.3);
      const row = frameAt(side, clip, k), q = -p.h / 2, size = 0.95 + 0.11 * seeded(p.id, 21), tone = 0.78 + 0.42 * seeded(p.id, 22), wx = SHORE.x + p.x - eye[0], wy = p.y - eye[1], wz = SHORE.z + p.z - eye[2];
      const put = (name: string, shadow: boolean) => h.add(name, wx, wy, wz, size, 0, Math.sin(q), 0, Math.cos(q), row, 1, tone, { shadow, still: false });
      if (p.d < whole && rate(p) < cut) put(LOOKS[side][Math.floor(seeded(p.id, 23) * LOOKS[side].length)], true), n.whole++;
      else if (p.d < plain) put(side ? "rank:guard" : "rank:free", true), n.plain++;
      else put(side ? "dot:guard" : "dot:free", false), n.outline++;
      if (p.d < 46) { count++; if (p.st === FIGHT) busy++; if (this.around.length < 24) this.around.push({ x: p.x, y: p.y, z: p.z, h: p.h, side, st: p.st, d: p.d }); }
    }
    this.heat = count ? clamp((busy / count) * smooth(0, 14, count), 0, 1) : 0;
    // Those who have just gone down. The wounded are pulled back out of it; the rest stay where they are a while.
    this.down = this.down.filter((d) => (d.t += dt) < (d.fate === WOUNDED ? 11 : 34));
    for (const d of this.down) {
      const side = d.id >= 1000 ? 1 : 0, back = d.fate === WOUNDED ? smooth(5, 11, d.t) * 5 : 0, x = d.x - Math.sin(d.h) * back, z = d.z + Math.cos(d.h) * back,
        wx = SHORE.x + x - eye[0], wz = SHORE.z + z - eye[2], y = d.y - eye[1] - (d.fate === LOST ? 0.35 * smooth(26, 34, d.t) : 0), dist = Math.hypot(wx, y, wz);
      if (dist > plain * 1.5 || !seen(wx, y, wz, 3)) continue;
      const q = -d.h / 2, row = frameAt(side, d.fate === CAPTURED ? "kneel" : d.id % 2 ? "fall" : "back", d.t / 0.9);
      h.add(dist < whole ? LOOKS[side][d.id % LOOKS[side].length] : side ? "rank:guard" : "rank:free", wx, y, wz, 1, 0, Math.sin(q), 0, Math.cos(q), row, 1, 0.9, { shadow: true, still: false });
      if (back > 0 && dist < whole * 1.5) { const r = q + Math.PI / 2 * 0; h.add(side ? "rank:guard" : "rank:free", wx - Math.sin(d.h) * 1.3, y, wz + Math.cos(d.h) * 1.3, 1, 0, Math.sin(r), 0, Math.cos(r), frameAt(side, "drag", d.t * 0.8), 1, 0.9, { shadow: true, still: false }); }
    }
  }
  /** Where a company's standard is, from the middle of the shore, or null when nobody is left to hold it. */
  flag(side: 0 | 1, no: number): { x: number; y: number; z: number } | null {
    const b = this.blocks[side * 40 + no - 1];
    if (!b.seen || b.st === AWAY || b.bearer < 0) return null;
    const s = standing(b.bearer, b, this.clock, this.spot);
    return { x: s.x, y: this.y(b.front, s.x, s.z), z: s.z };
  }
}
/** What every place with an army in it has to have ready. */
export const RANKS_WANT = [...LOOKS[0], ...LOOKS[1], "rank:free", "rank:guard", "dot:free", "dot:guard", "standard:free", "standard:guard", "standard:white", "laid"];

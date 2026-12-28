/**
 * SUNBOUND, Reenacted: two thousand soldiers on one shore, as they are seen. The server sends
 * eighty companies and what has become of everybody; where each person stands follows from those
 * and the battle's clock (sunboundarmy.ts), so nobody is sent one by one and everyone sees the same.
 *
 * Each person is one model at a time: whole when close, plain in the middle distance, an outline
 * far off. Whoever the server has turned into a real opponent or friend is left out here. How the
 * rest make room, face a threat and walk home again is in sunboundmanners.ts.
 */
import { clamp, lerp, smooth, type SunView, type V3 } from "../shared/sunbound.ts";
import { ADVANCE, ARMY, AWAY, BACK, CAPTURED, FIGHT, FIT, FRONT, HOLD, LOST, PARTS, PINNED, REGROUP, WITHDRAWN, WOUNDED, YIELD, bearerOf, footing, idOf, readBlock, readRoll, standing, whoIs, type Block, type Stand, countOf, type Count } from "../shared/sunboundarmy.ts";
import { seeded } from "../shared/sunboundfleet.ts";
import { CROWN, SHORE, landAt } from "../shared/sunboundshore.ts";
import { HOST_STRIDE, type Host, type Mesh } from "./sunboundgfx.ts";
import { collide, goneFrom } from "../shared/sunboundworld.ts";
import { Bodies, fly, flung, pitched, type Flung } from "./sunboundbodies.ts";
import { Manners, type Own, type Passer } from "./sunboundmanners.ts";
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
  list(): Host[] { const out: Host[] = []; for (const [n, h] of this.all) if (h.n) (h.mesh = this.mesh(n)), (h.cast = /^(mid:)?trooper:/.test(n) ? this.mesh(n.includes("guard") ? "rank:guard" : "rank:free") : undefined), out.push(h); return out; }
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
type Down = { id: number; x: number; y: number; z: number; h: number; t: number; fate: number; fly: Flung | null };
const LOOKS = [["trooper:free", "trooper:free2", "trooper:bareheaded"], ["trooper:guard", "trooper:guard2"]] as const;
/** How many whole people at once, and where plain ones take over from outlines (m), by how much a machine can do. */
const LIMITS = [[8, 18, 80], [14, 21, 120], [18, 22, 170]] as const;
/** Beyond this (m) a whole soldier is made of fewer faces, and nobody can tell. */
export const NEARBY = 8.5;
/** The same for somebody in the ranks, whom nobody is looking in the eye. */
const CLOSEBY = 5.5;
const whom = (side: number, n: number, d: number) => (d < CLOSEBY ? "" : "mid:") + LOOKS[side][n % LOOKS[side].length];
type Near = { id: number; d: number; x: number; y: number; z: number; h: number; st: number; beat: number; /** Nearest first, in front of the glass before behind it. */ rate: number; own: Own | null };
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
  /** Everybody drawn this frame: the same objects every time, the first `count` of them in use. */
  private near: Near[] = [];
  private used = 0;
  private first: Near[] = [];
  readonly manners = new Manners();
  readonly bodies = new Bodies();
  /** What threw somebody who fell at a spot just now, if anything did; and what to do where they land. */
  threw: (x: number, z: number) => { x: number; z: number; s: number } | null = () => null;
  landed: (x: number, y: number, z: number, hard: number) => void = () => {};
  /** Something they carried, leaving their hands. */
  lost: (p: V3, v: V3, gear: string) => void = () => {};
  private eyeAt: [number, number] = [0, 0];
  /** Where people were drawn last, for those the server makes fighters of. */
  private drawn = new Map<number, { x: number; z: number; at: number }>();
  /** How far off the server's own place for them somebody was drawn when they became a fighter (shore coordinates). */
  taken(id: number, x: number, z: number): [number, number] | null { const d = this.drawn.get(id); if (!d || this.frame - d.at > 5) return null; const o: [number, number] = [d.x - x, d.z - z]; return Math.hypot(...o) < 5 ? o : null; }
  /** Where whoever plays was last, to know which way they are going. */
  private went = new Map<number, { x: number; z: number; vx: number; vz: number }>();
  /** How far people near enough to be whole have walked, so their feet keep time with the ground. */
  private feet = new Map<number, { x: number; z: number; walked: number; pace: number; seen: number }>();
  private frame = 0;
  /** Everybody as drawn this frame, for tests and the measuring script. */
  placed(): readonly Near[] { return this.near.slice(0, this.used); }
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
        // Turning about is something each of them does, not the company.
        if ((w.st === BACK) !== (b.st === BACK)) b.h += Math.PI;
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
    const f = this.fate[id], who = whoIs(id), b = this.blocks[who.side * 40 + who.company - 1];
    // Whoever left the field walked off it, and whoever gave up is sitting with the rest.
    if (!b.seen || b.st === AWAY || f === WITHDRAWN) return;
    const s = standing(id, b, this.clock, this.spot);
    const o = this.drawn.get(id), at = o && this.frame - o.at < 8 ? o : s, by = this.threw(at.x, at.z);
    this.down.push({ id, x: at.x, z: at.z, h: this.bodies.get(id)?.h ?? s.h, y: this.y(b.front, at.x, at.z), t: 0, fate: f, fly: by ? flung(id, at.x - by.x, at.z - by.z, by.s) : null });
    // What they carried goes its own way.
    const d = this.down[this.down.length - 1], v = d.fly;
    if ((v || seeded(id, 77) < 0.55) && Math.hypot(at.x - this.eyeAt[0], at.z - this.eyeAt[1]) < 70) {
      const a = seeded(id, 78) * 6.283, w = v ? 1 : 0.28, go = (k: number): V3 => [(v?.vx ?? 0) * (0.7 + k) + Math.cos(a + k * 3) * 3 * w, (v ? v.vy * (0.8 + 0.5 * k) : 1.6), (v?.vz ?? 0) * (0.7 + k) + Math.sin(a + k * 3) * 3 * w];
      this.lost([at.x, d.y + 1.1, at.z], go(0.1), who.side ? "loose:1" : "loose:0");
      if (who.side && (v || seeded(id, 79) < 0.7)) this.lost([at.x, d.y + 1, at.z], go(0.5), "loose:2");
      if (v && who.side && seeded(id, 80) < 0.6) this.lost([at.x, d.y + 1.6, at.z], go(0.9), "loose:3");
    }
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
    if (!v.army) { this.manners.clear(); this.bodies.clear(); this.drawn.clear(); this.went.clear(); this.feet.clear(); this.used = 0; this.known = false; this.last = {}; this.down.length = 0; for (const b of this.blocks) b.seen = false; return; }
    this.read(v, dt);
    const [most, whole, plain] = LIMITS[level], out = new Set<number>(), ex = eye[0] - SHORE.x, ez = eye[2] - SHORE.z;
    for (const f of v.foes) if (f.man !== undefined && f.man >= 0) out.add(f.man);
    for (const f of v.allies) if (f.man !== undefined && f.man >= 0) out.add(f.man);
    const passers: Passer[] = [], gone = goneFrom(v), room = (p: { x: number; z: number }, y: number) => { const q = { x: SHORE.x + p.x, z: SHORE.z + p.z }; collide(q, y, 0.28, gone); p.x = q.x - SHORE.x; p.z = q.z - SHORE.z; };
    const pass = (key: number, x: number, z: number, y: number, r: number, live: boolean) => {
      const w = this.went.get(key), u = x - SHORE.x, q = z - SHORE.z;
      if (!w || Math.hypot(u - w.x, q - w.z) > 3) this.went.set(key, { x: u, z: q, vx: 0, vz: 0 });
      else if (dt > 0) { const e = 1 - Math.exp(-dt / 0.08); w.vx += ((u - w.x) / dt - w.vx) * e; w.vz += ((q - w.z) / dt - w.vz) * e; w.x = u; w.z = q; }
      const n = this.went.get(key)!;
      passers.push({ x: u, z: q, y, vx: n.vx, vz: n.vz, r, live });
    };
    pass(-1, v.x, v.z, v.y, 0.86, true);
    for (const f of v.friends) if (!f.away) pass(-2 - f.seat, f.x, f.z, f.y, 0.86, true);
    for (const f of v.foes) if (f.s !== "dead") pass(f.id, f.x, f.z, f.y, 0.8, false);
    for (const f of v.allies) if (f.s !== "dead") pass(f.id, f.x, f.z, f.y, 0.7, false);
    if (this.went.size > 60) this.went.clear();
    this.manners.begin(v.foes, SHORE.x, SHORE.z);
    this.manners.begin(v.allies, SHORE.x, SHORE.z);
    this.frame++;
    this.used = 0;
    this.first.length = 0;
    // Whoever is near enough to be looked at has a body, and walks to where their company wants them.
    const reach = whole * 1.7;
    this.bodies.begin();
    this.blocks.forEach((b, i) => {
      if (b.st === AWAY || !b.seen || Math.hypot(b.x - ex, b.z - ez) > reach + 18) return;
      for (let q = 0; q < 25; q++) {
        const id = i * 25 + q, f = this.fate[id];
        if ((f !== FIT && f !== CAPTURED) || out.has(id)) continue;
        const s = standing(id, b, this.clock, this.spot);
        if (Math.hypot(s.x - ex, s.z - ez) < reach) this.bodies.want(id, s.x, s.z, s.h, f === FIT && (b.st === FIGHT || b.st === PINNED));
      }
    });
    this.bodies.step(dt);
    this.eyeAt = [ex, ez];
    this.blocks.forEach((b, i) => {
      if (b.st === AWAY || !b.seen) return;
      const side = i >= 40 ? 1 : 0, no = (i % 40) + 1, cy = this.y(b.front, b.x, b.z), far = Math.hypot(b.x - ex, b.z - ez);
      if (far > 40 && !seen(SHORE.x + b.x - eye[0], cy - eye[1], SHORE.z + b.z - eye[2], 30)) return;
      if (b.bearer < 0) b.bearer = bearerOf(this.fate, side, no);
      const close = passers.some((p) => Math.hypot(p.x - b.x, p.z - b.z) < 30);
      for (let q = 0; q < 25; q++) {
        const id = idOf(side, no, Math.floor(q / 5), q % 5), f = this.fate[id];
        if (f !== 0 && f !== CAPTURED) continue;
        if (out.has(id)) continue;
        const s = standing(id, b, this.clock, this.spot);
        const body = this.bodies.get(id), own0 = body && Math.hypot(body.tx - s.x, body.tz - s.z) < 0.001 ? body : null;
        let x = own0 ? own0.x : s.x, z = own0 ? own0.z : s.z, hd = own0 ? own0.h : s.h, own: Own | null = null;
        // Nobody in the ranks stands inside a house. Only looked at where it can be seen.
        if (far < 70) { const q = { x, z }; room(q, cy); if (Math.hypot(q.x - x, q.z - z) < 7) (x = q.x), (z = q.z); }
        if (close) {
          own = this.manners.step(id, x, z, cy, hd, passers, side === 1 && f === FIT && b.st !== YIELD && b.st !== BACK, this.clock, dt, room);
          if (own) (x += own.x), (z += own.z), (hd += own.h);
        }
        const y = this.y(b.front, x, z), d = Math.hypot(x - ex, y - eye[1], z - ez), n2 = (this.near[this.used] ??= { id: 0, d: 0, x: 0, y: 0, z: 0, h: 0, st: 0, beat: 0, rate: 0, own: null });
        this.used++;
        if (own0) { const o = this.drawn.get(id); o ? ((o.x = x), (o.z = z), (o.at = this.frame)) : this.drawn.set(id, { x, z, at: this.frame }); }
        n2.id = id; n2.d = d; n2.x = x; n2.y = y; n2.z = z; n2.h = hd; n2.beat = s.beat; n2.st = f === CAPTURED ? YIELD : b.st; n2.own = own;
        n2.rate = d + ((x - ex) * ahead[0] + (z - ez) * ahead[2] < -1 ? 12 : 0);
        if (d < whole) this.first.push(n2);
        if (id === b.bearer && b.st !== YIELD) {
          const sway = 0.06 * Math.sin(this.clock * 1.3 + id), a = -hd / 2;
          h.add(side ? "standard:guard" : no === 3 ? "standard:white" : "standard:free", SHORE.x + x + Math.cos(hd) * 0.34 - eye[0], y + (b.st === PINNED ? -0.5 : 0) - eye[1], SHORE.z + z + Math.sin(hd) * 0.34 - eye[2], 1, sway * 0.5, Math.sin(a), sway * 0.4, Math.cos(a), -1, 1, 1, { shadow: false, still: false });
        }
      }
    });
    // The whole ones are whoever is nearest, and in front of the glass before behind it.
    this.manners.end(out);
    if (this.frame % 90 === 0) for (const [id, o] of this.drawn) if (this.frame - o.at > 60) this.drawn.delete(id);
    const cut = this.first.length > most ? this.first.sort((p, q) => p.rate - q.rate)[most].rate : 1e9;
    let busy = 0, count = 0;
    for (let i = 0; i < this.used; i++) {
      const p = this.near[i];
      const side = p.id >= 1000 ? 1 : 0, a = seeded(p.id, 20), u = this.clock * (0.55 + a * 0.35) + a * 9;
      let clip: ClipName = "idle", k = u * 0.4;
      if (p.st === ADVANCE || p.st === BACK) (clip = p.st === BACK || a > 0.35 ? "run" : "march"), (k = this.clock * (clip === "run" ? 1.45 : 0.95) * (0.92 + a * 0.16) + a);
      else if (p.st === FIGHT) {
        // An exchange of blows: guard, strike, step out. Nobody keeps their neighbour's time.
        const turn = Math.floor(this.clock * (0.3 + seeded(p.id) * 0.16) + seeded(p.id, 1) * 7), r = seeded(p.id, turn % 97);
        const body = this.bodies.get(p.id), blow = body ? this.bodies.blow(body, this.clock) : null;
        clip = r < 0.36 ? "cut" : r < 0.6 ? "sweep" : r < 0.85 ? "guard" : r < 0.95 ? "stagger" : "idle";
        k = p.beat;
        // Two people in one fight: what one does is what the other answers.
        if (blow) (clip = blow.strikes ? (blow.sweep ? "sweep" : "cut") : blow.lands && blow.u > 0.42 ? "stagger" : "guard"), (k = clip === "stagger" ? (blow.u - 0.42) / 0.58 : blow.u);
        else if (body) (clip = r < 0.3 ? "cut" : "guard"), (k = p.beat);
      } else if (p.st === PINNED) (clip = a < 0.6 ? "kneel" : "guard"), (k = u * 0.5);
      else if (p.st === YIELD) clip = a < 0.7 ? "sit" : "kneel", (k = u * 0.15);
      else if (p.st === REGROUP) clip = a < 0.3 ? "kneel" : a < 0.42 ? "drag" : "idle";
      else if (p.st === HOLD) clip = side || a < 0.72 ? "idle" : "cheer", (k = clip === "cheer" ? u * 0.5 : u * 0.3);
      // Close enough to see their boots: a foot goes down where the ground is, whoever is moving them.
      if (p.d < whole) {
        let w = this.feet.get(p.id);
        if (!w || this.frame - w.seen > 2) this.feet.set(p.id, (w = { x: p.x, z: p.z, walked: a * 3, pace: 0, seen: this.frame }));
        const went = Math.hypot(p.x - w.x, p.z - w.z);
        if (dt > 0 && went < 2) (w.walked += went), (w.pace += (went / dt - w.pace) * (1 - Math.exp(-dt / 0.1)));
        w.x = p.x; w.z = p.z; w.seen = this.frame;
        if (clip === "run" || clip === "march" ? w.pace > 0.3 : w.pace > (p.st === FIGHT ? 1.2 : 0.4)) (clip = w.pace > 2.3 ? "run" : "march"), (k = w.walked / (clip === "run" ? 2.5 : 1.5));
        else if (clip === "run" || clip === "march") (clip = "idle"), (k = u * 0.4);
        // Braced, and looking at what is coming.
        else if (p.own && side && p.st !== FIGHT && p.st !== YIELD && Math.abs(p.own.h) > 0.05) (clip = "guard"), (k = u * 0.5);
      }
      // Knocked back by something that went off beside them.
      const reel = this.bodies.get(p.id)?.reel ?? 0;
      if (reel > 0.12 && p.st !== YIELD) (clip = "stagger"), (k = clamp(1 - reel / 1.5, 0, 0.98));
      const row = frameAt(side, clip, k), q = -p.h / 2, size = 0.95 + 0.11 * seeded(p.id, 21), tone = 0.78 + 0.42 * seeded(p.id, 22), wx = SHORE.x + p.x - eye[0], wy = p.y - eye[1], wz = SHORE.z + p.z - eye[2];
      const put = (name: string, shadow: boolean) => h.add(name, wx, wy, wz, size, 0, Math.sin(q), 0, Math.cos(q), row, 1, tone, { shadow, still: false });
      if (p.d < whole && p.rate < cut) put(whom(side, Math.floor(seeded(p.id, 23) * LOOKS[side].length), p.d), true), n.whole++;
      else if (p.d < plain) put(side ? "rank:guard" : "rank:free", true), n.plain++;
      else put(side ? "dot:guard" : "dot:free", false), n.outline++;
      if (p.d < 46) { count++; if (p.st === FIGHT) busy++; if (this.around.length < 24) this.around.push({ x: p.x, y: p.y, z: p.z, h: p.h, side, st: p.st, d: p.d }); }
    }
    this.heat = count ? clamp((busy / count) * smooth(0, 14, count), 0, 1) : 0;
    // Those who have just gone down. The wounded are pulled back out of it; the rest stay where they are a while.
    this.down = this.down.filter((d) => (d.t += dt) < (d.fate === WOUNDED ? 11 : 34));
    for (const d of this.down) {
      if (d.fly && (!d.fly.down || Math.hypot(d.fly.vx, d.fly.vz) > 0.05)) {
        const hard = -d.fly.vy, was = { x: d.x, z: d.z };
        if (fly(d.fly, d, dt)) this.landed(d.x, d.y, d.z, hard);
        // A wall stops them; the ground is wherever they come down.
        room(d, d.y + 0.4);
        if (Math.hypot(d.x - was.x, d.z - was.z) > 1.5) (d.x = was.x), (d.z = was.z);
        const g = this.ground.y(d.x, d.z);
        if (Math.abs(g - d.y) < 3 && d.y < 20) d.y = g;
      }
      const side = d.id >= 1000 ? 1 : 0, back = d.fate === WOUNDED && !d.fly ? smooth(5, 11, d.t) * 5 : 0, x = d.x - Math.sin(d.h) * back, z = d.z + Math.cos(d.h) * back,
        wx = SHORE.x + x - eye[0], wz = SHORE.z + z - eye[2], y = d.y - eye[1] - (d.fate === LOST ? 0.35 * smooth(26, 34, d.t) : 0), dist = Math.hypot(wx, y, wz);
      if (dist > plain * 1.5 || !seen(wx, y, wz, 3)) continue;
      const q = -d.h / 2, a = d.fly, row = frameAt(side, d.fate === CAPTURED ? "kneel" : d.id % 2 ? "fall" : "back", a ? (a.down ? 1 : 0.55 + 0.1 * Math.sin(d.t * 9)) : d.t / 0.9), pose = a ? pitched(a, [0, Math.sin(q), 0, Math.cos(q)]) : null, w = pose?.q ?? [0, Math.sin(q), 0, Math.cos(q)], o = pose?.o ?? [0, 0, 0];
      h.add(dist < whole * 0.6 ? whom(side, d.id, dist) : side ? "rank:guard" : "rank:free", wx + o[0], y + (a?.up ?? 0) + o[1], wz + o[2], 1, w[0], w[1], w[2], w[3], row, 1, 0.9, { shadow: true, still: false });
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

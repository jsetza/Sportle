/**
 * SUNBOUND, Reenacted: the assault as it is seen. The world outside is one place, the shore and
 * the city over it, with a hundred ships and two thousand people in it; the cabin of Seven is
 * another, with its own steady floor. While she flies, everything drawn aboard is turned into the
 * world just before it goes to the card, so whoever sits in her really banks past the thing they
 * are looking at. All of it follows from the server's numbers and clocks. No rules here.
 */
import { add, clamp, lerp, mul as times, norm, qmul, qrot, smooth, sub, viewRotation, type Q4, type SunView, type V3 } from "../shared/sunbound.ts";
import { CITIES, CITY, CROWN, SEVEN, SHORE, BENCH, cityUp, HIGH } from "../shared/sunboundshore.ts";
import {
  CLIMBING, DOWN, FORTY, HINGE, LOCK, MOUNTS, NAMED, SEATED, SHARD, capsuleAt, carried, isFlight, jointAt, ledgerOf, outside, raiderAt, seeded, sevenAt, shardAt, shipAt, showing, slotAt, statesOf,
  type Carried, type Ledger, type Pose, type Role, type ShipView,
} from "../shared/sunboundfleet.ts";
import { standOf } from "../shared/sunboundworld.ts";
import { Motes } from "./sunboundmotes.ts";
import { HOST_STRIDE, type Frame, type Item, type Look } from "./sunboundgfx.ts";
import type { OrrisCtx } from "./sunboundorris.ts";
import { UNDER } from "./sunboundarchive.ts";
import { Hosts, RANKS_WANT, RanksView } from "./sunboundranksview.ts";
import { frameAt } from "./sunboundrankmesh.ts";
import { Strips } from "./sunboundgunview.ts";
import { ENGINES } from "./sunboundcitymesh.ts";
import { approach } from "./sunboundwarsky.ts";
import { matrix, rx, ry, rz, single } from "./sunboundpose.ts";
import { GROUND_WANT, drawCity, drawShore, spray } from "./sunboundground.ts";
import type { Call } from "./sunboundspiresound.ts";
import { BARRAGE_WANT } from "./sunboundbarrage.ts";
import { BLAST_WANT, type Blasts } from "./sunboundblast.ts";
import { SPIRE_WANT, SpireShow } from "./sunboundspireview.ts";
import { BURSTS, sortLights } from "./sunboundlights.ts";
import { AWNING, BASIN, FALL, VAULT } from "../shared/sunboundspire.ts";

const QI: Q4 = [0, 0, 0, 1];
const WAR = new Set(["r_drop", "r_shore", "r_crown", "r_line"]);
export const atWar = (mission: string) => WAR.has(mission);
/** The shore's middle in the world, at the height of the sea. */
const S: V3 = [SHORE.x, 0, SHORE.z];
/** The matrix for a turn, and for a thing in a place, with a stretch of its own along each way. */
export function stretched(q: Q4, p: V3, x: number, y: number, z: number): Float32Array {
  const m = single(q, p);
  for (let i = 0; i < 3; i++) (m[i] *= x), (m[4 + i] *= y), (m[8 + i] *= z);
  return m;
}
/** The turn that takes "ahead" (-z) to a direction. */
export function toward(d: V3, roll = 0): Q4 {
  const n = norm(d);
  return qmul(viewRotation(Math.atan2(n[0], -n[2]), Math.asin(clamp(n[1], -1, 1))), rz(-roll));
}
/** Everything a scene of the war is drawn with. Places are in the shore's own numbers unless they say otherwise. */
export type Kit = {
  v: SunView; c: OrrisCtx; st: number; t: number; dt: number; low: boolean;
  /** The picture that is on, and how far in; -1 without one. */
  cue: string; r: number;
  num: (key: string) => number;
  /** From the eye, as the world outside has it. */
  rel: (x: number, y: number, z: number) => V3;
  put: (mesh: string, q: Q4, o: V3, s?: number, more?: Partial<Item>) => void;
  two: (mesh: string, q0: Q4, p0: V3, q1: Q4, p1: V3, more?: Partial<Item>) => void;
  host: (mesh: string, o: V3, q: Q4, s?: number, light?: number, tone?: number) => void;
  vis: (o: V3, r: number, max?: number) => boolean;
  lamp: (x: number, y: number, z: number, w: number) => void;
  /** The light of something going off: it reaches as far as it is strong. */
  burst: (x: number, y: number, z: number, w: number) => void;
  /** One matrix; and the middle of the shore in the world. */
  one: (q: Q4, o: V3, s?: number) => Float32Array; at: V3; /** Everything that goes off, and what it leaves. */ havoc: Blasts;
  /** Something with parts of its own, already placed. */
  raw: (item: Item) => void;
  puff: (p: Parameters<OrrisCtx["puff"]>[0]) => void;
  /** A blow through the air: smoke and dust within `r` metres go with it. */
  gust?: (x: number, y: number, z: number, r: number, v: number) => void;
  line: (a: V3, b: V3, wa: number, wb: number, ca: V3, cb: V3) => void;
  person: (style: string, x: number, y: number, z: number, h: number, o?: Parameters<OrrisCtx["person"]>[5]) => void;
  /** Rings on the water: where, and when they began. */
  ring: (x: number, z: number) => void;
  /** Something goes up: fire, then smoke. */
  blow: (p: V3, s: number, /** How much black smoke comes of it, 0..1. */ soot?: number) => void;
  ranks: RanksView;
};
/** How often something bright happens in the cloud, 0..1: the same for everybody at the same moment. It swells and dies away over several pictures, never a strobe. */
export function lightning(t: number, rate = 1): number {
  let f = 0;
  for (let i = 0; i < 2; i++) {
    const w = (i ? 3.7 : 5.9) / rate, n = Math.floor(t / w + i * 0.37), at = seeded(n, 51 + i) * 0.7, u = t / w + i * 0.37 - n - at;
    if (u > 0 && seeded(n, 61 + i) < 0.72) f = Math.max(f, smooth(0, 0.11, u * w) * (Math.exp(-u * w * 3.4) + 0.35 * Math.exp(-(((u * w - 0.42) / 0.11) ** 2))) * (0.4 + 0.6 * seeded(n, 71 + i)));
  }
  return clamp(f, 0, 1);
}
type Shell = { p: V3; v: V3; q: V3; age: number };

export type Noise = { out: number; aboard: boolean; gale: number; rain: boolean; sea: number; fights: { x: number; z: number }[]; met: { x: number; z: number }[]; heat: number; /** What ships near enough to be told apart are doing, from the ear. */ calls: Call[] };
export class FrontView {
  readonly ranks = new RanksView();
  readonly spire = new SpireShow();
  /** How much of a flash whoever is watching wants to see, 0..1. */
  bright = 1;
  /** Where the player's own two hands are asked to be on the grips, in the cabin. */
  hands: { at: V3; axis: V3 }[] = [];
  private v: SunView | null = null;
  private c: Carried | null = null;
  private P: V3 = [0, 0, 0];
  private cue = "";
  private r = -1;
  private st = 0;
  private soft: Record<string, number> = {};
  private T = 0;
  private led: Ledger = { twelve: 1, forty: true, extra: 0, free: 999, felled: 0 };
  private me: Pose = { p: [0, 0, SEVEN.z], q: QI };
  /** The eye in the cabin, and in the world. */
  private eye: V3 = [0, 0, 0];
  private out: V3 = [0, 0, 0];
  /** What the gun is wanted for, exactly where it is drawn, and how big it is. */
  prey: { at: V3; r: number } | null = null;
  private items: Item[] = [];
  private crowd: Hosts | null = null;
  private seated: Hosts | null = null;
  private motes = new Motes(1500);
  private strips: Strips | null = null;
  private own: Strips | null = null;
  private lampsOut: number[] = [];
  private rings: { x: number; z: number; t: number }[] = [];
  private shells: Shell[] = [];
  private kick = [0, 0];
  private barrel = 1;
  private fold = 0;
  private flash = 0;
  private met = 0;
  private known = "";
  private last = new Map<string, number>();
  private boom: { p: V3; t: number; s: number; soot: number }[] = [];

  /** Said before anything is asked for. `num` reads a value between the two snapshots being shown. */
  begin(v: SunView, cue: string, r: number | null, num: (key: string) => number, st: number, time: number) {
    this.v = v;
    this.cue = cue;
    this.r = cue ? (r ?? 0) : -1;
    this.st = st;
    this.T = time;
    this.hands = [];
    const q = (this.soft = { ...v.props });
    for (const k of ["fly", "rise", "wait", "lean", "loose", "aloft", "pull", "mark", "skim", "turned", "sled", "sledx", "seated"]) if (q[k] !== undefined) q[k] = num(k);
    const p = standOf(v.mission);
    this.P = p ? [p.x, p.gy, p.z] : [0, 0, 0];
    this.c = cue ? null : carried(v.mission, v.stage, q);
    const fly = v.mission === "r_drop" && isFlight(v.stage) ? (q.fly ?? 0) : 999;
    this.led = ledgerOf(q, fly, time);
    this.me = fly < DOWN ? sevenAt(fly, v.stage, q.wait ?? 0, q.lean ?? 0, q.loose ?? 1) : { p: [0, 0, SEVEN.z], q: QI };
    if (this.known !== v.mission) (this.known = v.mission), (this.fold = q.mount ? 1 : 0), (this.shells.length = 0), (this.boom.length = 0), (this.rings.length = 0), this.last.clear(), this.motes.clear();
  }
  get flying() { return !!this.c; }
  /** How far the picture goes to night colours, and how wet the ground is from the rain. */
  get night() { const v = this.v; return !v || this.leaving ? 0 : v.mission === "r_line" ? 0 : this.space ? 0.35 : this.calmed ? 0.45 : 1; }
  get wetness() { const v = this.v; return !v || this.space || this.c || v.mission === "r_line" ? 0 : this.calmed ? 0.55 : 1; }
  private get calmed() { const v = this.v!; return v.mission === "r_crown" && (!!v.props.took || v.stage === "record" || v.stage === "passage"); }
  /** What there is to hear of the war: how much of the outside gets in, and where people are fighting. */
  get noise(): Noise | null {
    const v = this.v;
    if (!v || !WAR.has(v.mission) || this.leaving) return null;
    const space = this.space, fly = this.fly;
    return {
      out: space ? 0 : this.c ? 0.32 : 1, aboard: !!this.c && !this.cue, gale: this.c && fly > 55 && fly < 100 ? 1 : 0, rain: !space && !this.cue && v.mission !== "r_line" && !(v.mission === "r_crown" && v.props.took),
      sea: this.c || v.mission === "r_crown" ? 0 : smooth(20, 90, v.z - this.P[2]), fights: v.army && !space ? this.ranks.fights() : [], met: this.ranks.met, calls: this.calls, heat: v.army && !this.c ? this.ranks.heat : 0,
    };
  }
  /** Seconds of the flight, or 999 once she is down. */
  private get fly() { return this.v?.mission === "r_drop" ? (this.soft.fly ?? 999) : 999; }
  /** Looking back at it all from the courier's window. */
  private get leaving() { return this.cue === "r_crown.launch" && this.r < UNDER; }
  private get space() { return this.fly < 57 || this.leaving || (this.cue === "r_crown.victory" && this.r > 2.6); }
  /** A place in the cabin, given in the numbers she has on the beach, in the world the cabin is drawn in. */
  private cab(x: number, y: number, z: number): V3 {
    const up = this.v?.mission === "r_crown";
    return [this.P[0] + x, this.P[1] + y - (up ? SEVEN.deck : 0), this.P[2] + z + (up ? CITY.dock.z + 8 - SEVEN.z : 0)];
  }
  private seatEye(n: number) { const m = MOUNTS[n] ?? MOUNTS[0]; return this.cab(m.x, m.y + SEATED, m.z); }
  /** How high the city's streets are over the sea. */
  cityY() {
    const v = this.v!;
    if (v.mission === "r_crown" || v.mission === "r_line") return CROWN.up;
    if (v.mission !== "r_shore" || v.stage !== "spirefall") return CROWN.low;
    // It is already on its way when the steam first opens.
    const b = v.props.boom, early = b === undefined ? CROWN.low : cityUp(b < 0 ? 4 : Math.min(9, this.st - b - FALL.folds + 1.6));
    return Math.max(early, this.cue === "r_shore.victory" ? cityUp(this.r + 7) : v.props.won ? cityUp(13 + this.st - v.props.won) : CROWN.low);
  }

  // ——— light and air ———
  /** Orris's own light, over whatever the hour says. Returns what else the frame needs. */
  sky(look: Look, eye: V3, t: number, low: boolean): Partial<Frame> {
    const v = this.v!, c = this.c;
    this.eye = [...eye];
    this.out = c ? add(this.P, outside(c, sub(eye, this.P))) : [...eye];
    this.strips = new Strips(this.out, 1.5);
    this.own = new Strips(this.eye, 1.5);
    this.items = [];
    this.lampsOut = [];
    const y = this.out[1], fly = this.fly, year = v.mission === "r_line", flash = fly > 55 && fly < 100 ? lightning(this.T, 1.5) : year ? 0 : lightning(this.T, 0.5) * 0.4;
    this.flash = flash;
    // Under weather and over water: no moons, and below the edge of the world is sea, not sand.
    look.stars = -1;
    if (this.space) {
      const win = this.cue === "r_crown.victory", k = smooth(0, 55, fly);
      look.sunA = norm([-0.5, 0.115, -0.86]);
      look.sunB = norm([0.86, 0.3, 0.42]);
      look.colA = [3.3, 2.95, 2.55];
      look.colB = [0.35, 0.5, 0.72];
      look.ambSky = [0.05, 0.062, 0.085];
      look.ambGround = [0.125, 0.135, 0.15];
      look.zenith = [0.002, 0.003, 0.004];
      look.horizon = [0.105, 0.12, 0.14];
      look.haze = 0;
      look.exposure = 1.05;
      const from: V3 = this.leaving ? times(norm([0.13, 1, -0.4]), lerp(1.5, 2.25, smooth(0, 7.4, this.r))) : win ? times(norm([0.16, 1, 0.34]), lerp(1.09, 1.42, smooth(2.6, 8, this.r))) : approach(fly);
      return {
        planet: { eye: from, t: this.T, cities: CITIES.map((_, i) => (this.leaving ? 1 : win ? smooth(3.2 + i * 0.45, 3.7 + i * 0.45, this.r) : 0.8 + 0.2 * Math.sin(this.T * 0.7 + i * 2))), air: this.leaving ? smooth(6.6, 8.2, this.r) : win ? 0 : smooth(50, 57, fly), flash: lightning(this.T, 1.8), threads: this.leaving ? 1 : win ? smooth(3.4, 7, this.r) : 0 },
        lampTint: v.stage === "land" && v.props.green ? [0.16, 1, 0.4] : this.c || this.v?.mission === "r_drop" ? [1, 0.27, 0.16] : [1, 0.6, 0.3], terrain: false, clouds: undefined, veil: undefined, ...(k ? {} : {}),
      };
    }
    // Under the weather: a pale sun low behind it over the sea to the west, and a colder one at your back.
    const cloud = y > SKYBASE ? smooth(SKYBASE - 40, SKYBASE + 160, y) * (v.mission === "r_drop" ? 1 : 0) : 0, high = v.mission === "r_crown" ? smooth(300, 700, y) : 0, calm = year ? 1 : v.mission === "r_crown" && (v.props.took || v.stage === "record" || v.stage === "passage") ? 0.6 : 0;
    look.sunA = norm(year ? [0.62, 0.3, 0.72] : [-0.72, 0.2 + 0.06 * high, -0.66]);
    look.sunB = norm(year ? [0.8, 0.16, -0.5] : [0.52, 0.5, 0.69]);
    const mixed = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
    look.colA = mixed([0.74, 1.02, 1.12], [2.6, 1.95, 1.35], calm);
    look.colB = mixed([0.3, 0.37, 0.46], [0.6, 0.62, 0.66], calm);
    look.zenith = mixed([0.010, 0.021, 0.028], [0.16, 0.2, 0.23], calm);
    look.horizon = mixed([0.044, 0.08, 0.094], [0.62, 0.56, 0.48], calm);
    look.ambSky = mixed([0.092, 0.136, 0.158], [0.34, 0.36, 0.37], calm);
    look.ambGround = mixed([0.044, 0.049, 0.055], [0.14, 0.125, 0.11], calm);
    look.haze = lerp(0.0006, 0.0004, calm) * lerp(1, 0.55, high);
    look.exposure = lerp(1.36, 0.86, calm);
    if (fly < DOWN && v.mission === "r_drop") {
      // The storm closes on the glass and lets go again: that is where the others can be seen.
      const thin = 0.5 + 0.5 * Math.sin(this.T * 0.62) * Math.sin(this.T * 0.23 + 1), into = smooth(55, 62, fly);
      look.haze = lerp(look.haze, lerp(0.015, 0.0042, thin * thin), cloud * into);
      for (const k of [look.colA, look.colB]) for (let i = 0; i < 3; i++) k[i] *= 1 - 0.86 * cloud;
      const dark: V3 = [0.034, 0.042, 0.058];
      look.horizon = mixed(look.horizon, dark, cloud * 0.94);
      look.zenith = mixed(look.zenith, [0.014, 0.018, 0.027], cloud);
      look.ambSky = mixed(look.ambSky, [0.05, 0.062, 0.084], cloud);
    }
    if (flash > 0.01) {
      const f = flash * lerp(0.5, 1, cloud);
      for (let i = 0; i < 3; i++) { const w = [0.7, 0.85, 1.12][i]; look.horizon[i] += 0.55 * f * w; look.ambSky[i] += 0.75 * f * w; look.zenith[i] += 0.2 * f * w; look.ambGround[i] += 0.2 * f * w; }
    }
    const f: Partial<Frame> = { lampTint: v.stage === "land" && v.props.green ? [0.16, 1, 0.4] : this.c || this.v?.mission === "r_drop" ? [1, 0.27, 0.16] : [1, 0.6, 0.3], terrain: false }, gx = S[0] - this.out[0], gz = S[2] + CROWN.z - this.out[2], drift = t * 11;
    if (cloud < 0.9) {
      const layers: [number, number, number, number][] = high > 0.4 || year ? [[SKYBASE - y, year ? 0.3 : 0.62, 0.95, 1], [SKYBASE - 40 - y, year ? 0.2 : 0.5, 0.7, 1.02], [2300 - y, year ? 0.42 : 0.74, 0.92, 4]] : [[SKYBASE - y, 0.86, 1, 1], [SKYBASE + 60 - y, 0.7, 0.8, 1.02]];
      const wakes = new Float32Array(32);
      f.clouds = { layers: low ? layers.slice(0, 2) : layers, go: [drift, -drift * 0.4], wakes, gap: [gx, gz, high > 0.4 ? 430 : 520, 190] };
      if (y < SKYBASE && !low) f.veil = { at: [SKYBASE - y, year ? 0.4 : 0.72, year ? 0.4 : 0.6, 1], go: [drift, -drift * 0.4], gap: [gx, gz, 520, 190] };
    }
    if (!SpireShow.here(v)) {
      // Whatever has just gone off, on everybody's face and on the underside of the cloud.
      const b = this.spire.wrath.blasts.flash * this.bright;
      if (b > 0.01) for (let i = 0; i < 3; i++) { const w = [1.35, 0.72, 0.34][i]; look.horizon[i] += 0.07 * b * w; look.ambSky[i] += 0.16 * b * w; look.ambGround[i] += 0.3 * b * w; look.zenith[i] += 0.02 * b * w; }
    }
    if (y < 170 && y > 0.1) {
      const now = this.rings.filter((o) => this.T - o.t < 6 && this.T >= o.t).slice(-6);
      f.pool = { box: [S[0] - 1700 - this.out[0], S[0] + 1700 - this.out[0], S[2] + 24 - this.out[2], S[2] + 2600 - this.out[2]], y: 0.02 - y, rings: new Float32Array(now.flatMap((o) => [S[0] + o.x - this.out[0], S[2] + o.z - this.out[2], this.T - o.t])), tint: [0.1, 0.15, 0.155], depth: 0.95, shake: 0, lit: 0.15, swell: year ? 0.5 : 1 };
    }
    // Behind the terminus the water that matters is the basin's: black, still, and doubling everything bright.
    if ((SpireShow.here(v) || v.mission === "r_line") && this.out[2] - S[2] < (SpireShow.here(v) ? 30 : -48) && y < 60) {
      const now = this.rings.filter((o) => this.T - o.t < 6 && this.T >= o.t).slice(-6);
      f.pool = { box: [S[0] - BASIN.x - this.out[0], S[0] + BASIN.x - this.out[0], S[2] + BASIN.z0 - this.out[2], S[2] + BASIN.z1 - this.out[2]], y: S[1] + BASIN.water - y, rings: new Float32Array(now.flatMap((o) => [S[0] + o.x - this.out[0], S[2] + o.z - this.out[2], this.T - o.t])), tint: [0.035, 0.05, 0.055], depth: 0.6, shake: 0.06, lit: 0.5 };
      const b = Math.min(1, this.spire.flash + this.spire.war.flash + this.spire.wrath.blasts.flash) * this.bright;
      if (b > 0.01) for (let i = 0; i < 3; i++) { const w = [1.3, 0.8, 0.42][i]; look.horizon[i] += 0.22 * b * w; look.ambSky[i] += 0.24 * b * w; look.ambGround[i] += 0.4 * b * w; look.zenith[i] += 0.06 * b * w; }
    }
    if (v.mission === "r_crown" && !c && !this.cue) {
      // The plaza is flooded to the ankle until the last of the iron is down.
      const d = v.props.drain, k = d === undefined ? 0 : smooth(0, 5, this.st - d), pl = CITY.plaza;
      if (k < 1) {
        const now = this.rings.filter((o) => this.T - o.t < 6 && this.T >= o.t).slice(-6);
        f.pool = { box: [this.P[0] - pl.hw - this.out[0], this.P[0] + pl.hw - this.out[0], this.P[2] - 41 - this.out[2], this.P[2] + 21 - this.out[2]], y: this.P[1] + 0.07 - 0.16 * k - y, rings: new Float32Array(now.flatMap((o) => [S[0] + o.x - this.out[0], S[2] + o.z - this.out[2], this.T - o.t])), tint: [0.08, 0.12, 0.13], depth: 0.9, shake: 0.2 * k, lit: 0.4 };
      }
    }
    return f;
  }

  // ——— what there is to see ———
  draw(items: Item[], ctx: OrrisCtx, lamps: number[]) {
    const v = this.v!, dt = ctx.dt, c = this.c, fwd = this.ahead(ctx), P = this.P;
    this.crowd ??= new Hosts(ctx.mesh);
    this.seated ??= new Hosts(ctx.mesh);
    this.crowd.begin();
    this.seated.begin();
    const out = this.out, crowd = this.crowd, strips = this.strips!,
      vis = (o: V3, r: number, max = 13000) => {
        const d = Math.hypot(o[0], o[1], o[2]);
        if (d - r > max) return false;
        if (d < r + 40) return true;
        const along = o[0] * fwd[0] + o[1] * fwd[1] + o[2] * fwd[2];
        return along > -r && Math.sqrt(Math.max(0, d * d - along * along)) < along * 1.6 + r * 1.9;
      };
    const kit: Kit = {
      v, c: ctx, st: this.st, t: this.T, dt, low: ctx.low, cue: this.cue, r: this.r, ranks: this.ranks,
      num: (k) => this.soft[k] ?? 0,
      rel: (x, y, z) => [S[0] + x - out[0], S[1] + y - out[1], S[2] + z - out[2]],
      put: (mesh, q, o, s = 1, more = {}) => void this.items.push({ mesh: ctx.mesh(mesh), bones: single(q, o, s), ...more }),
      two: (mesh, q0, p0, q1, p1, more = {}) => { const m = new Float32Array(32); matrix(m, 0, q0, p0); matrix(m, 1, q1, p1); this.items.push({ mesh: ctx.mesh(mesh), bones: m, ...more }); },
      raw: (item) => void this.items.push(item), one: single, at: S, havoc: this.spire.wrath.blasts,
      host: (mesh, o, q, s = 1, light = 1, tone = 1) => crowd.add(mesh, o[0], o[1], o[2], s, q[0], q[1], q[2], q[3], -1, light, tone, { shadow: true }),
      vis,
      lamp: (x, y, z, w) => { if (c) this.lampsOut.push(S[0] + x - out[0], S[1] + y - out[1], S[2] + z - out[2], w); else lamps.push(S[0] + x - out[0], S[1] + y - out[1], S[2] + z - out[2], w); },
      burst: (x, y, z, w) => void (c ? this.lampsOut : lamps).push(S[0] + x - out[0], S[1] + y - out[1], S[2] + z - out[2], w + BURSTS),
      gust: (x, y, z, r, w) => { if (!c) ctx.gust?.(S[0] + x, S[1] + y, S[2] + z, r, w); },
      puff: (p) => { const q = { ...p, x: S[0] + p.x, y: S[1] + p.y, z: S[2] + p.z }; if (c) this.motes.add(q); else ctx.puff(q); },
      line: (a, b, wa, wb, ca, cb) => strips.line(add(S, a), add(S, b), wa, wb, ca, cb),
      person: (style, x, y, z, h, o) => { if (!c) ctx.person(style, S[0] + x, S[1] + y, S[2] + z, h, o); },
      ring: (x, z) => { this.rings.push({ x, z, t: this.T }); if (this.rings.length > 24) this.rings.shift(); },
      blow: (p, s, soot) => this.blow(p, s, soot),
    };
    const up = this.space;
    this.spire.wrath.begin(kit);
    if (!up) this.country(kit);
    this.fleet(kit);
    if (!up) {
      if (v.mission === "r_crown") drawCity(kit, P);
      else if (v.army || v.mission === "r_line") drawShore(kit), this.spire.wrath.wrecks(kit, this.led, this.me), this.spire.draw(kit);
      this.spire.wrath.draw(kit);
      if (v.mission !== "r_drop" || this.fly > 100) this.spire.war.draw(kit);
    }
    const hit = this.spire.wrath.blasts;
    this.ranks.threw = (x, z) => hit.threw(x, z, kit.t);
    this.ranks.lost = (p, v, gear) => hit.toss(p, v, gear);
    hit.push = (x, z, s) => this.ranks.bodies.blast(x, z, s);
    this.ranks.landed = (x, y, z, hard) => { for (let i = 0; i < 5; i++) { const a = Math.random() * 6.28; kit.puff({ x, y: y + 0.1, z, vx: Math.cos(a) * hard * 0.3, vy: 0.5, vz: Math.sin(a) * hard * 0.3, life: 0.9, s0: 0.25, s1: 1.2, r: 0.17, g: 0.16, b: 0.15, a: 0.3, drag: 2 }); } };
    // Whoever has picked somebody out: a small mark over them, so it is plain who the fight is with.
    if (v.army && !this.c) for (const f of v.foes) if (f.man !== undefined && f.s !== "dead") {
      const x = f.x - S[0], z = f.z - S[2], d = Math.hypot(f.x - v.x, f.z - v.z);
      if (d > 26) continue;
      const y = f.y - S[1] + 2.18 + 0.05 * Math.sin(kit.t * 5 + f.id), w = 0.11 + d * 0.006, sx = -Math.cos(v.yaw) * w, sz = -Math.sin(v.yaw) * w, hot = f.s === "wind" || f.s === "strike" ? 2.4 : 1, c: V3 = [3.4 * hot, 1.15 * hot, 0.3];
      kit.line([x - sx, y + w, z - sz], [x, y, z], 0.018 + d * 0.0016, 0.018 + d * 0.0016, c, c);
      kit.line([x, y, z], [x + sx, y + w, z + sz], 0.018 + d * 0.0016, 0.018 + d * 0.0016, c, c);
    }
    if (v.army && !up) this.ranks.draw(crowd, v, out, fwd, dt, ctx.low ? 0 : ctx.level ?? 1, (x, y, z, r) => vis([x, y, z], r, 2600));
    else this.ranks.draw(crowd, { ...v, army: null } as SunView, out, fwd, dt, 0, () => false);
    const wet = !up && v.mission !== "r_line" && !(v.mission === "r_crown" && (v.props.took || v.stage === "record" || v.stage === "passage")) && (this.fly > 55);
    if (wet) this.rain(kit);
    if (wet && !ctx.low && v.mission === "r_shore") this.embers(kit);
    if (v.mission === "r_drop") this.rags(kit);
    this.seven(items, ctx, kit, lamps);
    // In the open it is one thing with weight; from a cabin, only what can be seen through the glass.
    if (!this.c && !up) { for (const b of this.boom) this.spire.wrath.blasts.go(kit, b.p, b.s, { soot: b.soot, of: b.s > 1.5 ? "ship" : "none" }); this.boom.length = 0; }
    for (const b of this.boom) this.burst(kit, b);
    this.boom = this.boom.filter((b) => (b.t += dt) < 5);
  }
  private ahead(ctx: OrrisCtx): V3 { const f = ctx.fwd ?? [0, 0, -1]; return this.c ? qrot(this.c.q, f as V3) : ([...f] as V3); }
  /** Something goes up: fire, then smoke. In the shore's own numbers. */
  blow(p: V3, s: number, soot = 1) { this.boom.push({ p, t: 0, s, soot }); if (this.boom.length > 12) this.boom.shift(); }
  private burst(k: Kit, b: { p: V3; t: number; s: number; soot: number }) {
    // From inside one there would be nothing but white: the nearer the eye, the thinner its light and its smoke.
    const { p, s, t } = b, near = clamp(Math.hypot(...k.rel(...p)) / (12 * s), 0.12, 1) ** 1.6;
    if (t < k.dt * 1.5) for (let i = 0; i < (k.low ? 8 : 20); i++) {
      const a = Math.random() * 6.28, e = Math.random() * 2 - 0.6, w = s * (2 + Math.random() * 7);
      k.puff({ x: p[0], y: p[1], z: p[2], vx: Math.cos(a) * w, vy: e * w * 0.7, vz: Math.sin(a) * w, life: 0.5 + Math.random() * 0.9, s0: s * 0.9, s1: s * (1 + 2 * near), r: 5, g: 1.9 + Math.random(), b: 0.5, a: -0.7 * near, drag: 2.2 });
      k.puff({ x: p[0], y: p[1], z: p[2], vx: Math.cos(a) * w * 0.8, vy: e * w * 0.5 + s, vz: Math.sin(a) * w * 0.8, life: 2 + Math.random() * 2.6, s0: s * 1.4, s1: s * (2 + 4 * b.soot), r: 0.05, g: 0.05, b: 0.055, a: 0.55 * b.soot * Math.sqrt(near), drag: 1.4 });
      k.puff({ x: p[0], y: p[1], z: p[2], vx: Math.cos(a) * w * 4, vy: e * w * 4, vz: Math.sin(a) * w * 4, life: 0.8 + Math.random(), s0: s * 0.07, s1: s * 0.03, r: 9, g: 4, b: 1.4, a: -1, drag: 0.7, stretch: 0.05, fall: 5 });
    }
  }

  /** The country itself: the shore, the sea, the crater inland, and the city over it. */
  private country(k: Kit) {
    const y = this.out[1], up = this.cityY(), v = k.v, far = this.fly < 100;
    if (y > 170 && !(v.mission === "r_drop" && this.fly > 62 && y > SKYBASE + 150)) k.put("farsea", QI, k.rel(0, 0, 0), 1, { shadow: false, far: true });
    if (far && y > 1400) return;
    // In the thick of the storm there is no country to see, only its edge through the cloud.
    if (v.mission === "r_drop" && this.fly > 62 && y > SKYBASE + 150) return;
    k.put("shoreland", QI, k.rel(0, 0, 0), 1, { shadow: y < 60, far: true });
    k.put("farshore", QI, k.rel(0, 0, 0), 1, { shadow: y < 60, far: true });
    if (y < 500 || v.mission !== "r_crown") k.put("place:shore", QI, k.rel(0, 0, 0), 1, { shadow: y < 200, far: true });
    // The crater, and a light for each city that is still speaking to us.
    const m = new Float32Array(16 * 7), at = k.rel(CROWN.x, 0, CROWN.z);
    for (let i = 0; i < 7; i++) {
      const lit = !i || v.mission !== "r_crown" ? 1 : v.stage === "record" || v.stage === "passage" || v.props["city" + (i - 1)] !== undefined ? 1 : v.stage === "claim" ? 0 : 1;
      if (lit) matrix(m, i, QI, at);
    }
    this.items.push({ mesh: k.c.mesh("crater"), bones: m, shadow: false, far: true });
    const here = v.mission === "r_crown" && !this.c && this.cue !== "r_crown.launch", o = k.rel(CROWN.x, up, CROWN.z);
    const tilt = here && v.stage === "marshal" && v.props.tilt !== undefined ? 0.03 * Math.sin(Math.min(3, k.st - v.props.tilt)) * Math.exp(-(k.st - v.props.tilt) * 0.25) : 0;
    k.put("highorris", tilt ? rz(tilt) : QI, o, 1, { shadow: false, far: true });
    if (v.mission === "r_crown") k.put("place:crown", QI, o, 1);
    // Seven's ramp stays where it was let down; once she is off, its far end is shut.
    if (v.mission === "r_crown" && v.stage !== "climb") k.put("boardramp", QI, o, 1), v.stage !== "bridge" && k.put("boardgate", QI, o, 1);
    // What holds it up. The one that broke goes out, and the others take the weight.
    const rising = this.cue === "r_shore.victory" ? 1 + smooth(1.6, 3, this.r) * 2 : v.mission === "r_shore" && v.props.won ? 2.6 : 1;
    ENGINES.forEach((e, i) => {
      const out = i === 3 && v.mission === "r_crown" && (v.props.silent || ["claim", "record", "passage"].includes(v.stage)) ? 0 : i === 3 && v.stage === "marshal" && v.props.tilt ? 0.25 + 0.75 * Math.random() : 1, w = rising * out * (0.92 + 0.08 * Math.sin(k.t * 23 + i * 2));
      if (w > 0.05) this.items.push({ mesh: k.c.mesh("liftfire"), bones: stretched(QI, add(o, e), 1, Math.max(0.3, 0.7 * w), 1), glow: w, shadow: false, far: true });
    });
    if (y < 260 && v.mission !== "r_line") spray(k, this.last);
  }

  // ——— the hundred ———
  private fleet(k: Kit) {
    const v = k.v, st = v.stage, fly = this.fly, up = this.space;
    if (this.cue === "r_crown.launch" && !up) return;
    if (this.leaving) k.put("heronship", QI, [4.9, -2.6, 4], 1, { shadow: false });
    if (v.mission === "r_line") return this.reserve(k);
    const me = this.me, win = up && !!this.cue;
    this.wakes = [];
    if (!win) for (let n = 91; n < 100; n++) { const c = shipAt(n, fly, k.t, this.led, me); if (c && c.seen >= 0.3) this.wakes.push(c.p); }
    for (let n = 1; n <= 100; n++) {
      if (n === NAMED.seven && !this.cue) continue;
      if (n === NAMED.heron && v.mission === "r_crown" && !this.c && !win) continue;
      let s: ShipView | null = win ? this.stationed(n) : shipAt(n, fly, k.t, this.led, me);
      // A ship that had gone home may be back for the tower: that is asked before where the invasion left her.
      const last = this.spire.wrath.sky(k, n), mine = last === undefined ? this.spire.sky(k, n) : last, o = mine === undefined ? this.spire.war.sky(k, n) : mine;
      if (!o && (!s || s.seen < 0.3)) continue;
      if (v.mission === "r_shore" && st === "spirefall" && v.props.won && n === NAMED.seven) s = null;
      if (o === null) s = null;
      else if (o) s = { n, p: o.p, q: o.q, burn: o.burn, open: "open" in o ? (o.open as number) : 0, state: "flying", seen: 1 };
      if (s) this.ship(k, s, up);
    }
    if (up && !win) this.battle(k);
    // Forty: her engines, then nothing but five lights.
    if (fly >= FORTY.hit && fly < 200) {
      const slot = slotAt(NAMED.forty), at = add([me.p[0], me.p[1], me.p[2]], slot), t = fly - FORTY.hit;
      if (t < 5) {
        if (this.once("forty")) this.blow(at, 26);
        const g = Math.exp(-t * 1.1) * 60;
        k.puff({ x: at[0], y: at[1], z: at[2], life: k.dt * 1.5, s0: g * 1.6, s1: g * 1.6, r: 5, g: 1.7, b: 0.5, a: -0.8, drag: 0 });
        for (let i = 0; i < k.dt * 50; i++) k.puff({ x: at[0] + (Math.random() - 0.5) * 30, y: at[1] - t * 20, z: at[2] + (Math.random() - 0.5) * 30, vx: (Math.random() - 0.5) * 20, vy: 10, vz: (Math.random() - 0.5) * 20, life: 2, s0: 8, s1: 24, r: 1.6, g: 0.55, b: 0.16, a: 0.5, drag: 1 });
      }
      for (let i = 0; i < 5; i++) {
        const p = capsuleAt(i, fly, me);
        if (!p) continue;
        const on = (k.t * 1.1 + i * 0.2) % 1 < 0.3 ? 1 : 0;
        k.host("capsule", k.rel(...p), rz(0.1 * Math.sin(k.t + i)), 1, on ? 3 : 0.1);
        if (on) k.puff({ x: p[0], y: p[1] + 4.4, z: p[2], life: k.dt * 1.4, s0: Math.max(3, 0.022 * Math.hypot(...k.rel(...p))), s1: Math.max(3, 0.03 * Math.hypot(...k.rel(...p))), r: 7, g: 3.2, b: 0.5, a: -1, drag: 0 });
      }
    }
  }
  private once(id: string) { if (this.last.has(id)) return false; this.last.set(id, this.T); return true; }
  /** Those that are left, holding station over the world they took. Nobody is put back for the picture. */
  private stationed(n: number): ShipView | null {
    const all = statesOf(this.led, 999), s = all[n - 1];
    if (s === "lost" || s === "landed" || s === "grounded") return null;
    const a = slotAt(n), r = this.r;
    // Going away from them: the whole company drawn up over the world it took, with one place left as it was.
    if (this.leaving) return { n, p: [this.out[0] - S[0] + a[0] * 0.8 - 80, this.out[1] - S[1] + a[1] * 0.6 - 640 - 34 * r, this.out[2] - S[2] + 330 - a[2] * 0.4 + 12 * r], q: toward([0.3, 0.02, -1], 0.03 * Math.sin(n)), burn: 0.3, open: 0, state: s, seen: 1 };
    return { n, p: [this.out[0] - S[0] + a[0] * 1.2 + 60, this.out[1] - S[1] + a[1] * 0.8 - 60 + 26 * (r - 2.6), this.out[2] - S[2] + a[2] * 1.1 - 260], q: toward([0.2, 0.02, -1], 0.03 * Math.sin(n)), burn: 0.4, open: 0, state: s, seen: 1 };
  }
  private ship(k: Kit, s: ShipView, space: boolean) {
    const role: Role = s.n <= 40 ? "transport" : s.n <= 70 ? "interceptor" : s.n <= 90 ? "siege" : s.n < 100 ? "command" : "courier", r = { transport: 26, interceptor: 9, siege: 85, command: 52, courier: 18 }[role];
    let o = k.rel(...s.p);
    const d = Math.hypot(...o);
    if (!space) this.listen(s, role, o, d, k.dt);
    if (!k.vis(o, r) || d > (space ? 9000 : 5200) * (k.low ? 0.7 : 1)) return;
    const near = d < (k.low ? 420 : 900), side = (l: string, w: number) => l + (w < 0 ? ":l" : ":r");
    // She answers to her own size: a siege ship gives with the shot, a command ship is never quite on her heading.
    if (role === "siege" && s.open > 0.3) o = add(o, qrot(s.q, [0, 0, 1.7 * smooth(0.55, 1, s.open)]));
    if (role === "command") s = { ...s, q: qmul(s.q, ry(0.028 * Math.sin(k.t * 0.31 + s.n) + 0.012 * Math.sin(k.t * 0.83 + s.n * 2))) };
    // Whoever flies close to one of those leans on the air she has already used.
    if (role === "interceptor") for (const c of this.wakes) { const e = sub(s.p, c), w = Math.hypot(...e); if (w < 260) s = { ...s, q: qmul(s.q, rz(-Math.sign(e[0] || 1) * 0.5 * (1 - w / 260) * (0.8 + 0.2 * Math.sin(k.t * 7 + s.n)))) }; }
    const at = (p: V3) => add(o, qrot(s.q, p)), part = (mesh: string, p: V3, q: Q4, light = 1) => k.host(mesh, at(p), qmul(s.q, q), 1, light);
    this.parts(k, s, role, d, near, part, side, space);
    k.host("hull:" + role, o, s.q, 1, s.state === "grounded" ? 0.15 : 0.25 + s.burn * 1.1);
    if (role === "transport") {
      if (!near && (s.open > 0.02 || s.state === "landed" || s.state === "grounded")) k.host("hullfeet", at([0, 1.6 * (1 - s.open), 0]), s.q);
      if (d < 420) k.host("digit:" + (s.n % 10), at([3.45, 3.0, -3.6]), qmul(s.q, ry(Math.PI / 2)), 2.2), s.n > 9 && k.host("digit:" + Math.floor(s.n / 10), at([3.45, 3.0, -2]), qmul(s.q, ry(Math.PI / 2)), 2.2);
      // The water knows about her before anybody aboard does.
      if (!space && s.p[1] > 1 && s.p[1] < 70 && s.p[2] > 60 && s.burn > 0.1) this.wash(k, s);
    }
    if (role === "siege") k.host("siegecells", o, s.q, 1, s.open * 1.6);
    // What the engines leave.
    if (s.burn > 0.15 && d > 30) {
      const w = { transport: 1.5, interceptor: 0.8, siege: 5, command: 3, courier: 0.9 }[role] * Math.max(1, d / 700), l = { transport: 34, interceptor: 46, siege: 90, command: 60, courier: 24 }[role] * s.burn, back = { transport: 23, interceptor: 6, siege: 76, command: 42, courier: 22 }[role];
      for (const e of role === "transport" ? [-4.35, 4.35] : role === "siege" ? [-24, 24] : [0]) {
        const a = sub(add(at([e, role === "siege" ? 8 : 3.4, back]), this.out), S), b = sub(add(at([e, role === "siege" ? 8 : 3.4, back + l]), this.out), S), f = space ? 1 : 0.7;
        k.line(a, b, w, w * 0.3, [5 * f, 2.6 * f, 0.9 * f], [0.5 * f, 0.16 * f, 0.03 * f]);
      }
    }
  }
  private calls: Call[] = [];
  /** By ship: how far off it was, and the earliest it can be heard again. The rest is when any of its kind can be. */
  private ear = new Map<number, { d: number; next: number; open: number }>();
  private hush = { cough: 0, flyby: 0, siege: 0, pulse: 0, heron: 0, deck: 0 };
  /** What can be told about her with your eyes shut. */
  private listen(s: ShipView, role: Role, o: V3, d: number, dt: number) {
    const T = this.T;
    let e = this.ear.get(s.n);
    if (!e) this.ear.set(s.n, (e = { d, next: 0, open: s.open }));
    // (Every clock here is the game's own, and it goes back when a stage is played again.)
    if (e.next > T + 12) e.next = 0;
    const call = (k: Exclude<Call["k"], "deck">, p: number, own: number, all: number) => { if (this.hush[k] > T + 12) this.hush[k] = 0; if (T < e.next || T < this.hush[k]) return; e.next = T + own; this.hush[k] = T + all; if (this.calls.length < 6) this.calls.push({ k, at: [...o], p }); };
    const near = (e.d - d) / Math.max(0.004, dt);
    if (role === "interceptor") { if (d < 240 && near > 22 && d / near < 1.1) call("flyby", 1, 4, 0.8); }
    else if (role === "siege") { if (e.open < 0.72 && s.open >= 0.72 && d < 2600) call("siege", 1, 2, 0.5); }
    else if (role === "command") { if (d < 1100 && s.burn > 0.1) call("pulse", 0.8 + 0.2 * Math.sin(s.n + T), 1, 1.15 + 0.8 * seeded(Math.floor(T), s.n)); }
    else if (role === "courier") { if (d < 700 && s.burn > 0.15) call("heron", 1, 2.1, 2.1); }
    else if (d < 95 && s.burn > 0.1) call("cough", 0.8, 2.4 + 2 * seeded(s.n, Math.floor(T)), 0.7);
    e.d = d;
    e.open = s.open;
  }
  /** Something has touched the water here (world). */
  ripple(x: number, z: number) { this.rings.push({ x: x - S[0], z: z - S[2], t: this.T }); if (this.rings.length > 24) this.rings.shift(); }
  /** Command ships in the air this frame, whose wake the small ones feel. */
  private wakes: V3[] = [];
  private settled = -1;
  /** When each ship first stood on the ground, for what swings and settles after it. */
  private stood = new Map<number, number>();
  /** Everything on her that moves by itself, about its own hinge. */
  private parts(k: Kit, s: ShipView, role: Role, d: number, near: boolean, part: (mesh: string, p: V3, q: Q4, light?: number) => void, side: (l: string, w: number) => string, space: boolean) {
    const T = k.t, down = s.state === "landed" || s.state === "grounded";
    if (role === "interceptor") {
      // The blade on the inside of the turn folds; the outside one keeps the air, and leaves some of it behind.
      const lean = clamp(-qrot(s.q, [1, 0, 0])[1] * 1.25, -1, 1), B = HINGE.blade;
      for (const w of [-1, 1]) { const fold = 0.95 * Math.max(0, lean * w); part(side("icblade", w), [w * B.x, B.y, B.z], qmul(rz(w * (0.06 + fold)), ry(w * -0.5 * fold))); }
      if (near && !space && Math.abs(lean) > 0.35) { const w = lean > 0 ? -1 : 1, tip = add(s.p, qrot(s.q, [w * 8.2, 2.6, 4])), tail = add(tip, qrot(s.q, [0, 0, 26])), g = 0.5 * (Math.abs(lean) - 0.35); k.line(tip, tail, 0.16, 0.9, [g, g * 1.1, g * 1.15], [0, 0, 0]); }
      return;
    }
    if (role === "siege") {
      if (d > (k.low ? 700 : 1700)) return;
      const H = HINGE.shutter, n = HINGE.shutters.length;
      HINGE.shutters.forEach((z, i) => {
        // From the stern to the nose, one after another, and shut again in the same order.
        const a = smooth(i / (n + 3), (i + 3) / (n + 3), s.open * 1.05);
        for (const w of [-1, 1]) { part("siegeshutter", [w * H.x, H.y, z], qmul(w < 0 ? ry(Math.PI) : QI, rz(1.35 * a))); if (a > 0.05) part("siegelight", [w * (H.x - 3.6), H.y, z], QI, a); }
      });
      return;
    }
    if (role === "command") {
      part("commandvanes", [4, 40.8, 4.6], ry(T * 0.35 + s.n));
      if (!space && near) for (const [x, y, z0, z1] of HINGE.lips) for (const w of [-1, 1]) { const h = 4.6 + 0.5 * Math.sin(T * 3 + x), m = k.rel(...add(s.p, qrot(s.q, [w * (x + 0.06), y - 0.2, (z0 + z1) / 2]))); this.items.push({ mesh: k.c.mesh("lipsheet"), bones: stretched(s.q, m, 1, h, z1 - z0), shadow: false, glow: 0.7 + 0.3 * Math.sin(T * 31 + w + x) }); }
      return;
    }
    if (role === "courier") {
      const open = Math.max(s.open, smooth(70, 34, s.p[1]) * (space ? 0 : 1)), L = HINGE.shell;
      for (const w of [-1, 1]) part(side("heronleaf", w), [w * L.x * (0.02 + 0.66), L.y - 0.32, 0], rz(w * -1.05 * smooth(0, 0.5, open)));
      if (open > 0.4) part("heronlegs", [0, 1.5 * (1 - smooth(0.4, 1, open)), 0], QI);
      return;
    }
    if (!near) return;
    if (down && !this.stood.has(s.n)) this.stood.set(s.n, this.fly < 200 && s.burn > 0.02 ? T : T - 30);
    if (!down) this.stood.delete(s.n);
    this.ferry(s.n, down ? T - (this.stood.get(s.n) ?? -99) : -1, down ? 1 : s.open, s.state === "grounded" ? 0.6 : s.burn, T, part, side);
  }
  /** A transport's own: vanes that open one after another, straps, and four legs that never take the weight together. */
  private ferry(n: number, since: number, open: number, burn: number, T: number, part: (mesh: string, p: V3, q: Q4) => void, side: (l: string, w: number) => string) {
    HINGE.vanes.forEach((z, i) => {
      const a = since >= 0 ? 0.35 * Math.exp(-since * 0.8) + 0.12 : 1.05 * smooth(i * 0.2, 0.5 + i * 0.2, open) + 0.02 * burn * Math.sin(T * 37 + i * 2);
      for (const w of [-1, 1]) part(side("brakevane", w), [w * HINGE.vane.x, HINGE.vane.y, z], ry(w * a));
    });
    const kick = since >= 0 ? 0.75 * Math.exp(-since * 0.9) * Math.sin(since * 3.1) : 0;
    HINGE.straps.forEach((z, i) => { for (const w of [-1, 1]) part("roofstrap", [w * HINGE.strap.x * 2.02, HINGE.strap.y - 0.5, z], qmul(rz(w * 0.16 + kick * 0.3), rx(kick + 0.12 * burn * (since < 0 ? 1 : 0) + 0.04 * Math.sin(T * 2.3 + n + i)))); });
    if (open > 0.02) HINGE.legs.forEach((z, i) => { for (const w of [-1, 1]) { const slot = i * 2 + (w + 1) / 2, dip = since >= 0 ? 0.3 * Math.exp(-since * 1.6) * Math.sin(since * 7 + slot * 1.7) * (0.5 + seeded(n, slot)) : 0; part("hullfoot", [0, 1.6 * (1 - smooth(slot * 0.08, 0.7 + slot * 0.1, open)) + dip * 0.4 + 0.14 * (seeded(n, 20 + slot) - 0.5), z], w < 0 ? ry(Math.PI) : QI); } });
  }
  /** Water pushed out from under her engines, in the shore's own numbers. */
  private wash(k: Kit, s: ShipView) {
    const f = smooth(70, 6, s.p[1]) * s.burn, n = k.dt * 60 * f * (k.low ? 0.35 : 1);
    if (Math.hypot(s.p[0] + S[0] - this.out[0], s.p[2] + S[2] - this.out[2]) > 700) return;
    for (let i = 0; i < n || Math.random() < n - i; i++) {
      const a = Math.random() * 6.28, r = 4 + Math.random() * 12;
      k.puff({ x: s.p[0] + Math.cos(a) * r, y: Math.max(0, s.p[1] - 40) + 0.3, z: s.p[2] + Math.sin(a) * r, vx: Math.cos(a) * 17 * f, vy: 1.5 + Math.random() * 4 * f, vz: Math.sin(a) * 17 * f, life: 1.4 + Math.random(), s0: 1.2, s1: 7, r: 0.6, g: 0.68, b: 0.7, a: 0.34 * f, drag: 1.3 });
    }
    if (Math.random() < k.dt * 2.4) k.ring(s.p[0] + (Math.random() - 0.5) * 8, s.p[2] + (Math.random() - 0.5) * 8);
  }
  /** A year on: grey hulls in tidy rows, waiting to be told. */
  private reserve(k: Kit) {
    const v = k.v, turn = v.stage === "cutoff" && !v.props.revoked ? smooth(3, 16, k.st) : 0, sun = v.stage === "after" && v.props.end === 3;
    for (let n = 1; n <= 40; n++) {
      if (n === 7 || (n === 40 && !sun)) continue;
      const row = Math.floor((n - 1) / 10), i = (n - 1) % 10, home = v.stage === "descent" && n > 20, u = home ? smooth(4 + (n - 20) * 0.9, 16 + (n - 20) * 0.9, k.st) : 1,
        p: V3 = home ? [lerp((n - 30) * 60, -420 + (n - 20) * 40, u), lerp(260 + n * 3, 0, u), lerp(1500, 190 + (n % 3) * 30, u)] : [(i - 4.5) * 150 + row * 40, 210 + row * 34 + 3 * Math.sin(k.t * 0.3 + n), 900 + row * 170 - turn * 260];
      this.ship(k, { n, p, q: toward([0, 0, -1], 0), burn: home ? 1 - u : 0.35 + turn * 0.6, open: home ? smooth(0.6, 0.9, u) : 0, state: home && u >= 1 ? "landed" : "flying", seen: 1 }, false);
    }
  }
  /** Out there: two streams of engines a long way ahead, guns, and fire coming up through the gap from below. */
  private battle(k: Kit) {
    const m = this.me.p, t = k.t, fly = this.fly, at = (x: number, y: number, z: number): V3 => [m[0] + x, m[1] + y, m[2] + z], near = 1 + smooth(0, 55, fly) * 0.6;
    for (let i = 0; i < 90; i++) {
      const s = i % 2 ? 1 : -1, u = (seeded(i, 81) + t * 0.006) % 1, z = -900 - 5200 * u, p = at(s * (190 + 520 * (1 - u) + 120 * seeded(i, 82)), 60 - 640 * u + 150 * seeded(i, 83) * s, z), o = k.rel(...p);
      if (!k.vis(o, 20)) continue;
      const w = 2.2 + 5 * u, l = 26 + 50 * u;
      k.line(p, add(p, [s * l * 0.16, l * 0.14, l]), w, w * 0.2, [4.4, 2.5, 1.1], [0.3, 0.1, 0.02]);
    }
    // White fire, straight up out of the weather below, through the hole nobody is flying in.
    for (let i = 0; i < 16; i++) {
      const life = 1.5 + seeded(i, 84), n = Math.floor(t / life + i * 0.31), u = t / life + i * 0.31 - n, x = (seeded(n, 85 + i) - 0.5) * 260, z = -2300 * near - 900 * seeded(n, 95 + i), y = lerp(-2100, 900, u), l = 190;
      const f = smooth(0, 0.1, u) * (1 - smooth(0.7, 1, u));
      k.line(at(x + 60, y - l, z), at(x + 60 + 8 * (seeded(n, 3) - 0.5), y, z), 2.5, 7, [0.6 * f, 0.7 * f, 0.9 * f], [8 * f, 8.6 * f, 9 * f]);
      if (u > 0.68 && u < 0.72 && Math.random() < k.dt * 14) k.puff({ x: m[0] + x + 60, y: m[1] + y, z: m[2] + z, life: 0.32, s0: 46, s1: 16, r: 1.7, g: 1.8, b: 2, a: -0.5, drag: 0 });
    }
    // Our own guns: the siege line's cells empty themselves at the lock.
    for (let n = 71; n <= 90; n++) {
      const s = shipAt(n, fly, t, this.led, this.me);
      if (!s || s.open < 0.55) continue;
      const a = add(s.p, qrot(s.q, [0, 12, -80])), b = at((n - 80) * 40, -200 + (n % 5) * 60, -4200), f = (s.open - 0.55) * 2.2;
      if (k.vis(k.rel(...a), 60)) k.line(a, add(a, times(sub(b, a), 0.6)), 1.6, 5, [6 * f, 3.4 * f, 1.4 * f], [0.8 * f, 0.4 * f, 0.1 * f]);
    }
  }

  // ——— Seven, and whoever is in her ———
  private seven(items: Item[], ctx: OrrisCtx, k: Kit, lamps: number[]) {
    // Her own pump, up through the soles of your boots, in the dark as well.
    if (this.c && !this.cue && this.v!.mission === "r_drop" && this.fly < 184) { if (this.hush.deck > this.T + 12) this.hush.deck = 0; if (this.T > this.hush.deck) { this.hush.deck = this.T + 2.6 + 1.9 * seeded(Math.floor(this.T * 3), 7); this.calls.push({ k: "deck", at: [0.6, -1.4, 3], p: 1 }); } }
    const v = k.v, p = v.props, st = v.stage, up = v.mission === "r_crown", c = this.c, dt = k.dt, fly = this.fly, T = k.t;
    if (this.cue === "r_crown.launch" || this.space && this.cue) return;
    // Where she is, when she is a thing that stands or hangs somewhere.
    let O: V3 = add(this.P, [0, up ? -SEVEN.deck : 0, up ? CITY.dock.z + 8 : SEVEN.z]), Q: Q4 = QI, hover = 0;
    const docked = up && !c && st === "bridge";
    // Side on, with the hatch let down along the arm.
    if (docked) (O = add(this.P, [-4, -SEVEN.deck, CITY.dock.z + 6.4])), (Q = ry(Math.PI / 2));
    const away = up && !c && !["climb", "bridge"].includes(st), yard = v.mission === "r_shore" && st === "spirefall" && !!p.won;
    if (away) {
      const s = Math.sin(T * 0.4);
      (O = add(this.P, [6 + s * 2, 40 + Math.sin(T * 0.7), 10])), (Q = toward([0.2, 0, -1], 0.03 * s)), (hover = 1);
    } else if (yard) O = add(this.P, [-69.5, 0.95 + (this.cue ? 6 * (1 - smooth(1, 4, this.r)) : 0), 10]);
    const rel = (q: V3): V3 => sub(q, this.eye), at = (x: number, y: number, z: number): V3 => rel(add(O, qrot(Q, [x, y, z - SEVEN.z]))),
      put = (mesh: string, q: Q4, o: V3, s = 1, more: Partial<Item> = {}) => void items.push({ mesh: ctx.mesh(mesh), bones: single(q, o, s), ...more }),
      two = (mesh: string, q0: Q4, p0: V3, q1: Q4, p1: V3, more: Partial<Item> = {}) => { const m = new Float32Array(32); matrix(m, 0, q0, p0); matrix(m, 1, q1, p1); items.push({ mesh: ctx.mesh(mesh), bones: m, ...more }); };
    const off = Math.hypot(...at(0, 2, SEVEN.z)), lx = this.eye[0] - O[0], lz = this.eye[2] - O[2], ly = this.eye[1] - O[1], inside = !away && !docked && Math.abs(lx) < 2.9 && lz > -13.5 && lz < 10.6 && ly > 0.6 && ly < 5.4;
    if (off > 900) return;
    put("sevenout", Q, at(0, 0, SEVEN.z), 1, { glow: c ? 1 : hover ? 1.2 : 0.12 });
    if (off < 90 || inside) put("sevenin", Q, at(0, 0, SEVEN.z));
    if (!inside) put("blister", Q, at(0, 0, SEVEN.z), 1, { shadow: false });
    const feet = up ? 0 : c ? smooth(150, 168, fly) : 1;
    if (off < 260) {
      if (c || up) this.settled = -1;
      else if (this.settled < 0) this.settled = v.mission === "r_drop" && st === "exit" && this.st < 3 ? T : T - 30;
      this.ferry(7, this.settled < 0 ? (c && fly > DOWN ? 0 : -1) : T - this.settled, hover ? 0 : feet, c ? 1 - smooth(181, 186, fly) : 0, T, (mesh, p2, q2) => put(mesh, qmul(Q, q2), at(p2[0], p2[1] - (c ? 0 : 0.25) * (mesh === "hullfoot" ? 1 : 0), p2[2] + SEVEN.z)), (l, w) => l + (w < 0 ? ":l" : ":r"));
    } else if (feet > 0 && !hover) put("hullfeet", Q, at(0, 1.6 * (1 - feet) - (c ? 0 : 0.25), SEVEN.z));
    // The hatch and what holds it.
    const open = p.hatchAt !== undefined && st === "exit" ? this.st - p.hatchAt : v.mission === "r_shore" || p.hatch ? 99 : -1, drop = open < 0 ? 0 : Math.min(1, (open / 0.75) ** 2), bounce = open > 0.75 && open < 2 ? 0.05 * Math.sin((open - 0.75) * 16) * Math.exp(-(open - 0.75) * 4) : 0;
    if (!up) put("sevenhatch", rz(-(Math.PI / 2 + 0.372) * drop + bounce), at(SEVEN.hatch.x + 0.1, SEVEN.deck, SEVEN.hatch.z));
    if (docked) put("sevenhatch", qmul(Q, rz(-Math.PI / 2)), at(SEVEN.hatch.x + 0.1, SEVEN.deck, SEVEN.hatch.z));
    if (!up && open < 0) SEVEN.catches.forEach((q, i) => {
      const age = p[q.id] ? ctx.age(q.id) : -1, e = age < 0 ? 0 : Math.min(1, age / 0.45) ** 2, o = at(q.x + 0.05, SEVEN.deck + 1.3, q.z);
      if (age < 3) two("hatchcatch:" + i, QI, o, i ? rz(-0.8 * e) : rx(0.8 * e), add(o, [-0.35 * e, -1.25 * e, 0.1 * e]), { glow: age < 0 ? 1.2 + 0.4 * Math.sin(T * 4) : 0.3 });
    });
    const boomed = open >= 0 && open < 2.4 && open > 0.7;
    if (boomed && !up) for (let i = 0; i < dt * 130; i++) ctx.puff({ x: O[0] + 4 + Math.random() * 6, y: O[1] + 0.2, z: O[2] + 4 + (Math.random() - 0.5) * 7, vx: 2 + Math.random() * 5, vy: 3 + Math.random() * 6, vz: (Math.random() - 0.5) * 6, life: 1.2, s0: 0.3, s1: 1.8, r: 0.62, g: 0.7, b: 0.72, a: 0.5, drag: 0.8, fall: 8 });

    // ——— the gun ———
    const want = p.mount ? 1 : 0;
    this.fold += clamp(want - this.fold, -dt / 1.3, dt / 1.1);
    this.kick[0] *= Math.exp(-dt * 11);
    this.kick[1] *= Math.exp(-dt * 11);
    const E = add(O, [0, SEVEN.gun.y + SEATED, SEVEN.gun.z - SEVEN.z]), f = smooth(0, 1, this.fold);
    // Everybody aboard has one like it: yours goes where you look, a friend's where they do.
    for (const n of off < 60 && !hover && !docked ? [0, ...(p.mount ? v.friends.filter((o) => !o.away && o.seat).map((o) => o.seat) : []), ...(v.seat && p.mount ? [v.seat] : [])] : []) {
      const M = MOUNTS[n], mate = v.friends.find((o) => o.seat === n), own = n === v.seat, E = add(O, [M.x, M.y + SEATED, M.z - SEVEN.z]);
      const yaw = own ? (ctx.aim?.[0] ?? 0) : (mate?.yaw ?? 0), pitch = own ? (ctx.aim?.[1] ?? 0) : (mate?.pitch ?? 0), mq = viewRotation(yaw * f, pitch * f), mine = own && (p.mount || this.fold > 0.02);
      if (n) put("turret", QI, at(M.x, M.y, M.z), 1, { shadow: false });
      if (n && !own) put("blister", QI, at(M.x, M.y - SEVEN.gun.y, M.z - SEVEN.gun.z + SEVEN.z), 1, { shadow: false });
      const m = new Float32Array(64), o = add(rel(E), qrot(mq, [0, -0.62 - 0.55 * (1 - f), -0.36 + 1.05 * (1 - f)]));
      matrix(m, 0, mq, o);
      for (let i = 0; i < 2; i++) matrix(m, i + 1, mq, add(o, qrot(mq, [0, 0, own ? 0.26 * this.kick[i] : 0])));
      const g = add(rel(E), qrot(mq, [0, -0.4 - 0.6 * (1 - f), -0.5 + 0.2 * (1 - f)]));
      matrix(m, 3, mq, g);
      items.push({ mesh: ctx.mesh("helionmount"), bones: m, shadow: false, glow: 0.02 + 3 * (this.met = v.kit.arm === "helion" ? v.kit.load : 0) ** 2 });
      if (mine && f > 0.5) for (const s of [-1, 1]) this.hands.push({ at: add(add(this.eye, g), qrot(mq, [s * 0.235, 0.075, 0.025])), axis: qrot(mq, norm([s * 0.2, 0.97, 0.25])) });
      if (own && v.kit.vent) for (let i = 0; i < dt * 90; i++) {
        // Stopped to breathe: vapour runs back along the barrels.
        const s = Math.random() < 0.5 ? -1 : 1, q = add(add(this.eye, o), qrot(mq, [s * 0.92, 0.1, -1 - Math.random() * 1.8]));
        const w = qrot(mq, [s * 0.4, 0.8, 7]);
        ctx.puff({ x: q[0], y: q[1], z: q[2], vx: w[0], vy: w[1], vz: w[2], life: 0.5, s0: 0.05, s1: 0.34, r: 0.75, g: 0.8, b: 0.85, a: 0.3, drag: 1.2 });
      }
    }
    // Cases: out, over, and into the tray.
    for (const s of this.shells) {
      s.age += dt;
      if (s.age < 0.9) {
        s.v[1] -= 9.8 * dt;
        for (let i = 0; i < 3; i++) (s.p[i] += s.v[i] * dt), (s.q[i] += (5 + i * 3) * dt);
        const floor = SEVEN.gun.y + 0.09;
        if (s.p[1] < floor) (s.p[1] = floor), (s.v[1] *= -0.3), (s.v[0] *= 0.4), (s.v[2] *= 0.4);
      }
      put("casing", qmul(ry(s.q[1]), rz(s.q[2] + 1.2)), rel(add(O, [s.p[0], s.p[1], s.p[2] - SEVEN.z])), 1, { glow: Math.max(0.05, 1.6 - s.age * 1.4), shadow: false });
    }
    if (this.shells.length > 12) this.shells.splice(0, this.shells.length - 12);
    if (p.scrape && off < 30) put("canopyseam", QI, at(0, 0, SEVEN.z), 1, { glow: Math.max(0.35, 5 * Math.exp(-Math.max(0, st === "contact" ? this.st - p.scrape : 9) * 0.8)), shadow: false });

    if (!inside && off > 34) return;
    // ——— the plate by the knee: a light for every ship ———
    const states = statesOf(this.led, fly), tilt = rx(0.62), seat = this.seated!, L = at(-0.62, SEVEN.gun.y + 0.5, SEVEN.gun.z - 0.42);
    for (let i = 0; i < 100; i++) {
      const s = states[i], o = add(L, qrot(tilt, [((i % 10) - 4.5) * 0.036, 0.022, (Math.floor(i / 10) - 4.5) * 0.0262])), w = s === "flying" ? 1 : s === "landed" ? 0.42 : s === "grounded" ? (T * 1.5) % 1 < 0.5 ? 0.6 : 0.05 : 0.02;
      seat.add("pip", o[0], o[1], o[2], 0.02, tilt[0], tilt[1], tilt[2], tilt[3], -1, i === 6 ? w * 2.4 : w, s === "lost" ? 0.1 : 1, { shadow: false });
    }

    // ——— the cabin's own light, and the others aboard ———
    const landing = v.mission === "r_drop" && (st === "land" || st === "exit"), green = landing && (p.green !== undefined || st === "exit"), dark = v.mission === "r_drop" && st === "storm" && this.st > 1.2 ? 1 : 0;
    if (!(v.mission === "r_shore") && !hover && v.mission !== "r_line") {
      put(green ? "cabinlight:green" : "cabinlight:red", Q, at(0, 0, SEVEN.z), 1, { glow: dark ? 0.05 : 1, shadow: false });
      if (!dark) for (const z of [140.6, 145, 149.4]) lamps.push(...at(0, SEVEN.deck + 2.45, z), green ? 0.75 : 0.95);
    }
    lamps.push(...at(-0.4, SEVEN.gun.y + 0.7, SEVEN.gun.z - 0.2), 0.32);
    if (yard || v.mission === "r_shore" || (v.mission === "r_line" && !p.seat && !c) || hover || (up && !c)) return;
    // Maro over the way through, tapping it out on whatever is nearest.
    const M = add(O, [SEVEN.maro.x, SEVEN.maro.y + 0.02, SEVEN.maro.z - SEVEN.z + 0.26]), lean = p.lean ?? 0;
    ctx.person("maro", M[0], M[1], M[2], 0, { sit: 0.95, lean: 0.12, nod: 0.1 + 0.03 * Math.sin(T * 5.2), side: lean * 0.2, turn: 0.1 * Math.sin(T * 0.7), left: [-0.24, 1.0 + 0.05 * lean, -0.5], hand: { p: [0.24, 1.0 - 0.05 * lean, -0.5], q: rx(-1.2) } });
    if (st !== "exit" && v.mission !== "r_line") {
      const buckling = st === "storm" || st === "land", t = O;
      ctx.person("tavi", t[0] + (buckling ? 0.75 : 0.2), t[1] + SEVEN.deck, t[2] + (buckling ? 0.6 : SEVEN.tavi.z - SEVEN.z), buckling ? Math.PI / 2 : 0, buckling ? { lean: 0.5, crouch: 0.24, nod: 0.3, left: [-0.16, 0.98 + 0.03 * Math.sin(T * 6), -0.62], hand: { p: [0.14, 0.96, -0.64], q: rx(-1.2) } } : { lean: 0.1, nod: 0.12, stance: 0.7, left: [-0.32, 1.86, -0.1], hand: { p: [0.22, 1.05, -0.3], q: rx(-1.2) }, side: lean * 0.2 });
    }
    // The bolt: loose at the first hit, down the inside of the glass, and into her hand against the frame. Kept to the edge of the sight.
    const fell = st === "contact" && p.bolt !== undefined ? this.st - p.bolt : -1;
    if (fell > 0.25 && fell < 4.4 && c) {
      const hold = smooth(0.8, 1.15, fell) * (1 - smooth(3.1, 3.7, fell)), tremble = 0.004 * Math.sin(T * 47) + 0.003 * Math.sin(T * 61), G: V3 = [-0.62, 0.03 - 0.17 * smooth(3.1, 3.9, fell), -0.74], slide = clamp((fell - 0.35) / 0.8, 0, 1);
      const b: V3 = slide < 1 ? [-0.5 - 0.12 * slide, 0.52 - 0.49 * slide * slide + 0.012 * Math.abs(Math.sin(fell * 38)), -0.8 + 0.06 * slide] : [G[0] + 0.03 + tremble, G[1] + 0.035 + tremble, G[2] - 0.02];
      if (fell < 3.7) put("framebolt", qmul(rz(slide < 1 ? fell * 13 : 1.3), rx(fell < 1.15 ? fell * 9 : 0.4)), rel(add(E, b)), 1, { shadow: false });
      if (hold > 0.02) ctx.person("tavi", E[0] - 0.98, E[1] - 1.5, E[2] - 0.12 + 0.5 * (1 - hold), 0.24, { lean: 0.16, twist: 0.2, hand: { p: [0.24 + tremble * 2, 1.5 + G[1] + 0.02 + tremble, -0.62], q: rx(-1.2) }, turn: 0.4 * smooth(1.6, 2.4, fell), nod: 0.05 });
    }
    const gone = st === "exit" && p.hatchAt !== undefined ? this.st - p.hatchAt : -9;
    BENCH.forEach((b, i) => {
      if (gone > 0.6 + i * 0.07) return;
      const o = add(O, [b.x, SEVEN.deck, b.z - SEVEN.z]), h = b.side > 0 ? -Math.PI / 2 : Math.PI / 2, rise = st === "exit" ? 1 : 0, shake = (c ? 0.02 : 0.004) * Math.sin(T * 9 + i * 2.1);
      // They hear the same thing at different moments.
      const n = Math.floor(T / 7.3), when = seeded(n, 31) * 4 + seeded(i, 32) * 1.1, u = T - n * 7.3 - when, turn = 0.9 * smooth(0, 0.4, u) * (1 - smooth(1.7, 2.6, u)) * (seeded(n, 33) < 0.5 ? -1 : 1);
      const tell = i < 6;
      if (tell || Math.hypot(...rel(o)) < 5.5) {
        const base = { sit: rise ? 0 : 0.93, side: shake + lean * 0.18, turn, nod: 0.12 + 0.05 * Math.sin(T * 0.8 + i), stance: 0.4, phase: i, left: [-0.2, 0.95, -0.34] as V3, hand: { p: [0.2, 0.95, -0.34] as V3, q: rx(-1.2) } };
        const o2 = i === 0 ? { ...base, left: [-0.05, 1.12 + 0.01 * Math.sin(T * 3), -0.24] as V3, nod: 0.5, turn: turn * 0.3 }
          : i === 1 ? { ...base, turn: -0.9, twist: -0.5, left: [-0.62, 1.42, -0.16] as V3, hand: { p: [-0.42, 1.36 + 0.02 * Math.sin(T * 4), -0.3] as V3, q: rx(-1.2) } }
          : i === 4 ? { ...base, lean: 0.75, nod: 0.95, turn: 0, left: [-0.12, 1.02, -0.52] as V3, hand: { p: [0.12, 1.02, -0.52] as V3, q: rx(-1.2) } }
          : i === 5 ? { ...base, left: [-0.12 + 0.012 * Math.sin(T * 41), 1.0 + 0.014 * Math.sin(T * 37), -0.42] as V3, nod: 0.45 } : base;
        ctx.person((["bareheaded", "free", "bareheaded", "free2", "free2", "bareheaded"][i] ?? (["free", "free2", "bareheaded"] as const)[i % 3]) + ":bare", o[0], o[1], o[2], h, o2);
        if (i === 0) put("claybird", ry(h + 0.6), rel(add(o, qrot(ry(-h), [-0.02, 1.16, -0.27]))), 0.16, { shadow: false });
        if (i === 2) { const q = (T * 0.8) % 1, w = rel(add(o, qrot(ry(-h), [0.2 + 0.03 * Math.cos(q * 6.28), 1.02 + 0.02 * Math.abs(Math.sin(q * 6.28)), -0.42]))); put("coin", qmul(ry(-h), rx(q * 6.28)), w, 1, { shadow: false }); }
      } else {
        const q = ry(-h), r = rel(o);
        this.seated!.add((["trooper:free", "trooper:free2", "trooper:bareheaded"] as const)[i % 3], r[0], r[1] + shake * 0.1, r[2], 1, q[0], q[1], q[2], q[3], frameAt(0, rise ? "idle" : "sit", T * 0.12 + seeded(i, 34)), 1, 0.9 + 0.2 * seeded(i, 35), { shadow: false });
      }
    });
    if (st === "land" || (st === "exit" && gone < 0)) {
      const shut = p.bar && p.bar !== 0 ? smooth(0, 0.3, st === "land" ? this.st - p.bar : 9) : p.green !== undefined ? 0 : 0, me = [v.x, v.y, v.z] as V3;
      if (st === "land" && (shut > 0 || this.st > 1)) put("chestbar", qmul(ry(Math.PI), rx(-1.7 * (1 - shut))), rel(add(me, [0, 1.02 - 0.45 + 0.5 * (1 - shut), -0.02])), 1, { shadow: false });
    }
    this.prey = null;
    if (c && !up && v.mission === "r_drop") this.thrown(items, ctx, k, E);
    if (c && up) this.escorts(items, ctx, k, E);
    if (c && (fly > 58 || up)) this.wetGlass(k, E);
  }
  /** Rain that has got as far as the glass, and is blown back over it. */
  private wetGlass(k: Kit, E: V3) {
    const n = k.low ? 10 : 26, s = this.own!, c = add(E, [0, -0.13, 0]);
    for (let i = 0; i < n; i++) {
      const life = 0.5 + seeded(i, 41) * 0.9, m = Math.floor(k.t / life + seeded(i, 42)), u = k.t / life + seeded(i, 42) - m, a = seeded(m, 43 + i) * 6.28, b0 = 0.25 + seeded(m, 73 + i) * 0.7, on = (w: number): V3 => { const b = b0 + w; return add(c, [Math.cos(a) * Math.sin(b) * 1.36, Math.sin(a) * Math.sin(b) * 1.27, 0.33 - Math.cos(b) * 1.36]); };
      const g = 0.1 * smooth(0, 0.2, u) * (1 - u);
      s.line(on(u * 0.7), on(u * 0.7 + 0.16), 0.002, 0.005, [g * 0.4, g * 0.45, g * 0.5], [g, g * 1.1, g * 1.2]);
    }
  }
  /** What is thrown at her on the way in: all of it measured from the gun, in the cabin's own frame. */
  private thrown(items: Item[], ctx: OrrisCtx, k: Kit, E: V3) {
    const p = k.v.props, st = this.st, stage = k.v.stage, T = k.t, rel = (q: V3): V3 => sub(add(E, q), this.eye),
      puff = (q: V3, o: Omit<Parameters<OrrisCtx["puff"]>[0], "x" | "y" | "z">) => ctx.puff({ x: E[0] + q[0], y: E[1] + q[1], z: E[2] + q[2], ...o }),
      two = (mesh: string, q0: Q4, p0: V3, q1: Q4, p1: V3, more: Partial<Item> = {}) => { const m = new Float32Array(32); matrix(m, 0, q0, p0); matrix(m, 1, q1, p1); items.push({ mesh: ctx.mesh(mesh), bones: m, ...more }); };
    if (stage === "contact") {
      const hit = p.shard ?? 0, broke = hit > 0 ? st - hit : -1, d = shardAt(hit > 0 ? hit : Math.min(st, SHARD.time)), over = hit < 0 ? st - (p.scrape ?? SHARD.time) : 0;
      if (broke < 2.4 && over < 0.9) {
        const q = qmul(ry(0.7 * st + 0.4), qmul(rx(0.9 * st), rz(0.5 * st))), w = Math.max(0, broke), z = -d + (w > 0 ? 0 : 0) + over * 60 + w * (30 + 26 * w), c: V3 = [0.03 * d + over * 3, 0.02 * d + over * 9, z], apart = w * (9 + 5 * w);
        const l = rel(add(c, [-apart, apart * 0.3, 0])), r = rel(add(c, [apart, -apart * 0.2, w * 6]));
        if (broke < 0 && !over) this.prey = { at: add(E, c), r: 5 };
        two("shard", qmul(q, rz(w * 2.2)), l, qmul(q, rz(-w * 2.6)), broke < 0 ? l : r, { glow: 1.4 + 2 * Math.exp(-w * 3) });
        // Molten pieces follow it in.
        for (let i = 0; i < k.dt * (k.low ? 40 : 120); i++) puff([c[0] + (Math.random() - 0.5) * 4, c[1] + (Math.random() - 0.5) * 4, c[2] - 1], { vx: (Math.random() - 0.5) * 8, vy: (Math.random() - 0.5) * 8, vz: -20 - Math.random() * 30, life: 0.5 + Math.random() * 0.7, s0: 0.12 + d * 0.0012, s1: 0.03, r: 8, g: 3, b: 0.9, a: -1, drag: 0, stretch: 0.03 });
        if (broke > 0 && broke < 0.12) for (let i = 0; i < 40; i++) puff(c, { vx: (Math.random() - 0.5) * 50, vy: (Math.random() - 0.5) * 50, vz: (Math.random() - 0.2) * 60, life: 0.9, s0: 0.5, s1: 0.05, r: 9, g: 4, b: 1.4, a: -1, drag: 0.4, stretch: 0.05 });
      }
      if (over > 0 && over < 0.5) for (let i = 0; i < 6; i++) puff([0.5 + Math.random() * 0.5, 0.5 + Math.random() * 0.5, -1 + over * 2], { vx: 3, vy: 3, vz: 14, life: 0.5, s0: 0.03, s1: 0.01, r: 9, g: 5, b: 2, a: -1, drag: 0, stretch: 0.03 });
    }
    if (stage === "screen") for (const i of [0, 1]) this.raider(items, ctx, k, E, i);
    if (stage === "breach" || (stage === "storm" && this.fly < 58)) {
      // The lock: a wheel with three plates on it, and one white joint in each.
      const n = p.jn ?? 0, t = stage === "breach" ? st : 40 + this.fly, done = stage === "storm" ? 9 : p.joint2 !== undefined ? st - p.joint2 : -1, come = done > 0 ? 34 * done * done : 0, w = T * 0 + t * 0.1, H: V3 = [0, 14, LOCK.z + come];
      if (come < 420) {
        items.push({ mesh: ctx.mesh("lockhub"), bones: stretched(rz(-w), rel([H[0], H[1] - come * 0.2, H[2] - 6]), 1, 1, 1), shadow: false, glow: 1.2 });
        for (let i = 0; i < 3; i++) {
          const j = jointAt(i, t), off = p["joint" + i] !== undefined ? (stage === "breach" ? st - p["joint" + i] : 9) : -1, a = Math.atan2((14 - j[1]) / 0.62, j[0]), f = off < 0 ? 0 : off, dir: V3 = [Math.cos(a), -Math.sin(a) * 0.62, 0], o = rel(add([j[0], j[1], j[2] + come], add(times(dir, f * f * 5), [0, 0, f * 8])));
          items.push({ mesh: ctx.mesh("lockplate"), bones: stretched(qmul(rz(-a - 0.02 * f * f), rx(0.1 * f)), o, 1, 0.8, 1), shadow: false });
          if (off >= 0.5) continue;
          const bare = i === n && off < 0 ? showing(t, p.jc) : 0;
          if (bare > 0.25) this.prey = { at: add(E, j), r: 8 };
          items.push({ mesh: ctx.mesh("lockjoint"), bones: single(rz(-a), o), shadow: false, glow: 0.15 + bare * 3.4 });
          two("lockshutter", rz(-a), add(o, qrot(rz(-a), [-5.2 * bare, 0, 0])), rz(-a), add(o, qrot(rz(-a), [5.2 * bare, 0, 0])), { shadow: false });
          if (bare > 0.2) puff([j[0], j[1], j[2] + come + 9], { life: k.dt * 1.5, s0: 9 * bare, s1: 9 * bare, r: 2.6, g: 3, b: 3.4, a: -0.34, drag: 0 });
        }
      }
    }
    if (stage === "guns" || stage === "land") return;
    void slotAt;
  }
  private raider(items: Item[], ctx: OrrisCtx, k: Kit, E: V3, i: number) {
    const p = k.v.props, came = p["ra" + i];
    if (came === undefined) return;
    const dead = p["rd" + i] !== undefined ? this.st - p["rd" + i] : -1, t = (dead >= 0 ? p["rd" + i] : this.st) - came, a = raiderAt(i, Math.max(0, t)), b = raiderAt(i, Math.max(0, t) + 0.12), dir = sub(b, a), jump = Math.hypot(...dir) > 40, d: V3 = jump ? [0, 0, -1] : dir;
    if (t < 0 || dead > 2.4) return;
    const fall: V3 = dead > 0 ? [d[0] * dead * 4, d[1] * dead * 4 - 12 * dead * dead, d[2] * dead * 4] : [0, 0, 0], at = add(a, fall), o = sub(add(E, at), this.eye);
    items.push({ mesh: ctx.mesh("raider"), bones: single(toward(d, dead > 0 ? dead * 7 : clamp(d[0] * 0.4, -0.9, 0.9)), o, 1.25), shadow: false, glow: dead > 0 ? 0.2 : 1 });
    const w = add(E, at);
    if (dead < 0) this.prey ??= { at: w, r: 8 };
    if (dead > 0) for (let j = 0; j < k.dt * 60; j++) ctx.puff({ x: w[0], y: w[1], z: w[2], vx: (Math.random() - 0.5) * 9, vy: (Math.random() - 0.5) * 9, vz: (Math.random() - 0.5) * 9, life: 0.8, s0: 1.4, s1: 5, r: 3.6, g: 1.2, b: 0.35, a: -0.5, drag: 1 });
    else {
      ctx.puff({ x: w[0] - norm(d)[0] * 7, y: w[1] - norm(d)[1] * 7, z: w[2] - norm(d)[2] * 7, life: 0.35, s0: 1.3, s1: 0.2, r: 0.8, g: 1.8, b: 4, a: -0.7, drag: 0 });
      // Fire of their own, crossing the glass.
      if (!jump && (T01(k.t * 2.2 + i) < 0.5)) { const to: V3 = i === 1 ? slotAt(NAMED.twelve) : [6 * Math.sin(k.t * 3), 5, 10], u = (k.t * 6) % 1, s = add(at, times(sub(to, at), u)), e = add(at, times(sub(to, at), Math.min(1, u + 0.12))); this.own!.line(add(E, s), add(E, e), 0.14, 0.3, [0.6, 1.6, 3], [2.6, 5, 8]); }
    }
    if (dead >= 0 && this.once("rd" + i + ":" + p["rd" + i])) for (let j = 0; j < 26; j++) ctx.puff({ x: w[0], y: w[1], z: w[2], vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60, vz: (Math.random() - 0.5) * 60, life: 0.4 + Math.random() * 0.8, s0: 3.4, s1: 9, r: 6, g: 2.4, b: 0.7, a: -0.8, drag: 2.4 });
  }
  private escorts(items: Item[], ctx: OrrisCtx, k: Kit, E: V3) {
    for (const i of [0, 1, 2]) this.raider(items, ctx, k, E, i);
    const p = k.v.props, rise = p.rise ?? 0;
    // The arm goes out, bounces once, and bites.
    if (rise > 44) {
      const out = p.arm !== undefined ? smooth(0, 1.4, this.st - p.arm) + 0.05 * Math.sin(Math.max(0, this.st - p.arm - 1.4) * 14) * Math.exp(-Math.max(0, this.st - p.arm - 1.4) * 3) : 0, bite = p.locked !== undefined ? 1 : 0, o = sub(this.cab(0, SEVEN.deck - 0.6, 132.4), this.eye), m = new Float32Array(48);
      matrix(m, 0, QI, o);
      matrix(m, 1, QI, add(o, [0, 0, -1.5 - 5 * out + 5]));
      matrix(m, 2, QI, add(o, [0, bite ? -0.1 : 0.3, -3 - 5.2 * out]));
      items.push({ mesh: ctx.mesh("boardarm"), bones: m });
    }
    if (rise >= CLIMBING.bridge - 1 && p.fist !== undefined) { const t = this.cab(1.1, SEVEN.deck, SEVEN.tavi.z - 6); void t; }
  }

  // ——— rain ———
  /** Cloud going past the glass: torn, close, and never the same twice. It hides the others and lets them go again. */
  private rags(k: Kit) {
    const fly = this.fly, thick = smooth(56, 61, fly) * (1 - smooth(91, 97, fly));
    if (thick < 0.02) return;
    const o = this.out;
    for (let i = 0; i < k.dt * (k.low ? 26 : 70) * thick; i++) {
      const a = Math.random() * 6.283, far = 260 + Math.random() * 420, wide = 26 + Math.random() * 190;
      k.puff({ x: o[0] + Math.cos(a) * wide, y: o[1] + Math.sin(a) * wide * 0.7 - 20, z: o[2] - far, vx: Math.cos(a) * 6, vy: 14, vz: 190 + Math.random() * 90, life: 2.2, s0: 34 + Math.random() * 40, s1: 60 + Math.random() * 50, r: 0.8, g: 0.88, b: 1, a: 0.2, drag: 0 });
    }
  }
  /** What the fires send over the whole beach: a few glowing specks near whoever looks, always on their way somewhere else. */
  private embers(k: Kit) {
    const E = this.out, S = k.at;
    if (Math.random() > k.dt * 26 || (k.c.busy ?? 0) > 0.8) return;
    const a = Math.random() * 6.283, d = 3 + 17 * Math.sqrt(Math.random());
    k.puff({ x: E[0] - S[0] + Math.cos(a) * d - 2, y: E[1] - S[1] + 5 * Math.random() - 1, z: E[2] - S[2] + Math.sin(a) * d - 1, vx: 1.2 + 1.4 * Math.random(), vy: 0.7 * (Math.random() - 0.35), vz: 0.4 + Math.random() * 0.7, life: 2.2 + 2.4 * Math.random(), s0: 0.014 + 0.012 * Math.random(), s1: 0.006, r: 7, g: 2.4, b: 0.5, a: -0.95, drag: 0.1, stretch: 0.02, fall: 0.12 });
  }
  private rain(k: Kit) {
    const n = k.low ? 90 : 240, c = this.c, fly = this.fly, fast = fly < DOWN ? smooth(180, 120, fly) : 0, T = k.t, out = this.out, s = this.strips!, B = 26, W: V3 = [7 + 3 * Math.sin(T * 0.3), -17, 3 + fast * 60];
    const inside = !c && this.under();
    if (inside) return;
    for (let i = 0; i < n; i++) {
      const wrap = (a: number, b: number) => { const m = (a - b) % B; return b - B / 2 + (m < 0 ? m + B : m); };
      const p: V3 = [wrap(seeded(i, 1) * B + W[0] * T, out[0]), wrap(seeded(i, 2) * B + W[1] * T * (0.9 + 0.2 * seeded(i, 4)), out[1]), wrap(seeded(i, 3) * B + W[2] * T, out[2])];
      // Nothing falls inside the glass.
      const near = Math.hypot(p[0] - out[0], p[1] - out[1], p[2] - out[2]);
      if ((!c && this.dry(p)) || near < (c ? 4.5 : 1.4) || p[1] < (k.v.mission === "r_crown" && !c ? this.P[1] : 0)) continue;
      const g = 0.16 + 0.5 * this.flash, l = 0.035 + fast * 0.012;
      s.line(p, add(p, [W[0] * l, W[1] * l, W[2] * l]), 0.0006 * near, 0.0011 * near, [0.2 * g, 0.24 * g, 0.27 * g], [0.62 * g, 0.72 * g, 0.8 * g]);
    }
    // Where it lands.
    if (!c) for (let i = 0; i < k.dt * (k.low ? 30 : 90); i++) {
      const a = Math.random() * 6.28, r = 1 + Math.random() * 13, x = out[0] + Math.cos(a) * r, z = out[2] + Math.sin(a) * r;
      if (this.dry([x, k.v.y + 0.5, z])) continue;
      k.c.puff({ x, y: k.v.y + 0.03, z, vy: 0.9, life: 0.18, s0: 0.02, s1: 0.09, r: 0.6, g: 0.7, b: 0.75, a: 0.4, drag: 0 });
    }
  }
  /** Whether a drop would have had to come through a roof at the rail terminus: the viaduct, the shed, the awning while it stands. */
  private dry(p: V3) {
    const v = this.v!, x = p[0] - S[0], y = p[1] - S[1], z = p[2] - S[2];
    if (v.mission === "r_crown" || z > -70) return false;
    return (Math.abs(z - HIGH.z) < HIGH.w / 2 && y < HIGH.y) || (Math.abs(x - VAULT.x) < VAULT.w / 2 && Math.abs(z - VAULT.z) < VAULT.d / 2 && y < 3 + VAULT.h) || (!v.props.awning && Math.abs(x - AWNING.x) < AWNING.w / 2 && Math.abs(z - AWNING.z) < AWNING.d / 2 && y < 4 + AWNING.y);
  }
  /** Whether the eye is under something solid: the arch, Seven, the slab. */
  private under() {
    const x = this.out[0] - S[0], z = this.out[2] - S[2], y = this.out[1];
    if (this.v!.mission === "r_crown") return false;
    return (Math.abs(x) < 2.9 && z > 131 && z < 156 && y > 1 && y < 5.4) || (Math.abs(x) < 9 && Math.abs(z - 100) < 4.5) || (x > 44 && x < 57 && Math.abs(z + 23) < 4.6 && y > 18);
  }

  // ——— the player's own shots ———
  /** The next barrel's mouth, in the world the cabin is drawn in. */
  muzzle(yaw: number, pitch: number, seat = 0): V3 {
    const q = viewRotation(yaw, pitch);
    return add(this.seatEye(seat), qrot(q, [this.barrel ? 0.92 : -0.92, -0.62, -3.3]));
  }
  fired(puff: OrrisCtx["puff"], from: V3) {
    this.kick[this.barrel] = 1;
    const s = this.barrel ? 1 : -1;
    for (let i = 0; i < 2; i++) this.shells.push({ p: [0.62 * s, SEVEN.gun.y + 0.62, SEVEN.gun.z - 0.1 + i * 0.12], v: [(0.55 - 0.62 * s) * 1.6, 0.9 + Math.random() * 0.5, -0.5 - Math.random() * 0.4], q: [0, Math.random() * 6, 0], age: 0 });
    for (let i = 0; i < 5; i++) puff({ x: from[0], y: from[1], z: from[2], vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 3, vz: -4, life: 0.12, s0: 0.3, s1: 0.8, r: 9, g: 5, b: 2, a: -0.8, drag: 0 });
    this.barrel = 1 - this.barrel;
  }

  // ——— and into the world with it ———
  /** The finished frame: whatever was drawn aboard is turned the way she is, and the world goes in with it. */
  turn(f: Frame, dt: number, cam: (view: Q4) => Pick<Frame, "vp" | "handVP" | "invVP">, view: Q4): Frame {
    const c = this.c, glow = this.strips?.out ?? [], own = this.own?.out ?? [], aboard = this.seated?.list() ?? [], hosts = [...(this.crowd?.list() ?? [])];
    let marks = f.marks, trail = f.trail;
    if (own.length) { const m = new Float32Array(marks.length + own.length); m.set(marks); m.set(own, marks.length); marks = m; }
    if (!c) {
      const all = new Float32Array(marks.length + glow.length);
      all.set(marks);
      all.set(glow, marks.length);
      return { ...f, items: f.items.concat(this.items), hosts: hosts.concat(aboard, f.hosts ?? []), marks: all };
    }
    const q = c.q, m = single(q, [0, 0, 0]), spin = (a: ArrayLike<number> & { [i: number]: number }, i: number) => { const x = a[i], y = a[i + 1], z = a[i + 2]; a[i] = m[0] * x + m[4] * y + m[8] * z; a[i + 1] = m[1] * x + m[5] * y + m[9] * z; a[i + 2] = m[2] * x + m[6] * y + m[10] * z; };
    const items = f.items.map((it) => {
      if (it.spine) return it;
      const b = new Float32Array(it.bones);
      for (let i = 0; i < b.length; i += 4) spin(b, i);
      return { ...it, bones: b };
    });
    for (const h of aboard) for (let i = 0; i < h.n * HOST_STRIDE; i += HOST_STRIDE) {
      spin(h.data, i);
      const t = qmul(q, [h.data[i + 4], h.data[i + 5], h.data[i + 6], h.data[i + 7]]);
      h.data.set(t, i + 4);
    }
    const strip = (a: Float32Array) => { const o = new Float32Array(a); for (let i = 0; i < o.length; i += 7) spin(o, i); return o; };
    marks = strip(marks);
    trail = trail.length ? strip(trail) : trail;
    const all = new Float32Array(marks.length + glow.length);
    all.set(glow);
    all.set(marks, glow.length);
    let lamps = f.lamps;
    if (lamps) { lamps = new Float32Array(lamps); for (let i = 0; i < lamps.length; i += 4) spin(lamps, i); }
    let bursts = f.bursts;
    if (bursts) { bursts = new Float32Array(bursts); for (let i = 0; i < bursts.length; i += 4) spin(bursts, i); }
    if (this.lampsOut.length) { const s = sortLights(this.lampsOut); lamps = new Float32Array([...(lamps ?? []), ...s.lamps].slice(0, 24)), (bursts = new Float32Array([...s.bursts, ...(bursts ?? [])].slice(0, 16))); }
    // Her own dust turns with her; the world's was in the world all along.
    const n = this.motes.step(dt, this.out, qrot(qmul(q, view), [0, 0, -1])), puffs = new Float32Array((n + f.puffCount) * 12);
    puffs.set(this.motes.data.subarray(0, n * 12));
    puffs.set(f.puffs.subarray(0, f.puffCount * 12), n * 12);
    for (let i = n * 12; i < puffs.length; i += 12) spin(puffs, i), spin(puffs, i + 8);
    return { ...f, ...cam(qmul(q, view)), carry: { r: 8, q }, eye: this.out, items: items.concat(this.items), hosts: hosts.concat(aboard, f.hosts ?? []), marks: all, trail, lamps, bursts, puffs, puffCount: n + f.puffCount, bumps: new Float32Array(0) };
  }
}
const T01 = (x: number) => x - Math.floor(x), SKYBASE = 620;
const HULLS = ["hull:transport", "hull:interceptor", "hull:siege", "hull:command", "hull:courier", "hullfeet", "siegecells", "commandvanes", "icblade:l", "icblade:r", "brakevane:l", "brakevane:r", "roofstrap", "hullfoot", "siegeshutter", "siegelight", "lipsheet", "heronleaf:l", "heronleaf:r", "heronlegs", "capsule", ...Array.from({ length: 10 }, (_, i) => "digit:" + i)];
const CABIN = ["hullfoot", "roofstrap", "brakevane:l", "brakevane:r", "framebolt", "sevenin", "sevenout", "blister", "turret", "helionmount", "casing", "cabinlight:red", "cabinlight:green", "sevenhatch", "hatchcatch:0", "hatchcatch:1", "chestbar", "canopyseam", "pip", "claybird", "coin", "raider", "valech", "valech:bare", "person:ren:bare", "person:maro", "person:tavi", "person:tavisabre", "trooper:captain", "trooper:bareheaded:bare", "trooper:free:bare", "trooper:free2:bare"];
const LANDS = ["shoreland", "farshore", "crater", "farsea", "highorris", "liftfire", "place:shore"];
/** What of the terminus stands there before and after the tower. */
const PIECES = ["spireparapet", "spirebuttress", "spiregantry", "spireawning", "blastdoors"];
export const FRONT_WANT: Record<string, string[]> = {
  r_drop: [...HULLS, ...CABIN, "shard", "lockplate", "lockjoint", "lockshutter", "lockhub", "stormspire", "spirearm", "spireeye", "spirevent", "spirepit", "warnring", "gunkeep", ...BLAST_WANT, ...LANDS, ...RANKS_WANT, ...GROUND_WANT.r_drop, ...PIECES],
  r_shore: [...HULLS, ...CABIN, ...LANDS, ...RANKS_WANT, ...GROUND_WANT.r_shore, ...SPIRE_WANT, ...BARRAGE_WANT, ...BLAST_WANT],
  r_crown: ["loose:0", "loose:1", "loose:2", "loose:3", ...HULLS, ...CABIN, "boardarm", "boardramp", "boardgate", ...LANDS, "place:crown", "gunkeep", "siegehalf:0", "siegehalf:1", ...RANKS_WANT, ...GROUND_WANT.r_crown],
  r_line: ["rank:free", ...HULLS, ...CABIN, ...LANDS, "trooper:free", "trooper:free2", "trooper:bareheaded", "trooper:guard", "trooper:guard2", ...GROUND_WANT.r_line, ...PIECES, "stormspire", "spirestub", "spirepit", "spirestump", "spireshell", "patchroof", "gunkeep"],
};

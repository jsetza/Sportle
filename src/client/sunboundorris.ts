/**
 * SUNBOUND, Reenacted: which view draws what, in the missions only the second campaign has. The
 * war is in sunboundfront.ts, the passage out of it in sunboundarchive.ts, the market and the
 * dock in sunboundafter.ts. Everything is worked out from the server's numbers and the clock of
 * the picture on the screen, so it looks the same to every friend and after a skipped picture.
 */
import { lerp, smooth, type SunView, type V3 } from "../shared/sunbound.ts";
import { CITY, CROWN, PORT, SEVEN, cityUp } from "../shared/sunboundshore.ts";
import { PIT, SPIRE, WALK, risen, strideAt } from "../shared/sunboundspire.ts";
import { standOf } from "../shared/sunboundworld.ts";
import type { PlaceCtx } from "./sunboundplacesview.ts";
import type { Frame, Item, Look } from "./sunboundgfx.ts";
import { ArchiveView, LAUNCH_WANT, UNDER, archiveDark, archiveShot } from "./sunboundarchive.ts";
import { AFTER_WANT, AfterView, afterDark, afterShot, afterSky } from "./sunboundafter.ts";
import { FRONT_WANT, FrontView, atWar } from "./sunboundfront.ts";
import type { Body } from "./sunboundpose.ts";

export type OrrisCtx = Omit<PlaceCtx, "person"> & {
  person: (style: string, x: number, y: number, z: number, h: number, body?: Partial<Body>) => void;
  /** Which way the camera looks; where the gun looks (yaw, pitch); and how much of a crowd this machine can draw. */
  fwd?: readonly number[]; aim?: readonly [number, number]; level?: 0 | 1 | 2;
  /** How full the particles are, 0 to 1. */
  busy?: number;
};
/** A camera for a moment of a picture: in the place's own numbers. `own`: how much of the player's own eyes is in it. */
export type OrrisShot = { eye: V3; at: V3; fov: number; roll?: number; own?: number };
const mix = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

/** Cameras of the war's own pictures. */
function frontShot(cue: string, r: number, calm: boolean): OrrisShot | null {
  const k = (a: number, b: number) => (calm ? (r < (a + b) / 2 ? 0 : 1) : smooth(a, b, r));
  if (cue === "r_shore.spire") {
    // Whoever wants a still picture sees it from where they are standing.
    if (calm) return { eye: [-24, 6, -52], at: [0, 62, -134], fov: 78, own: 1 };
    // Their own eyes; then low over wet stone while it comes across the harbour a leg at a time; one foot comes down beside us; its belly, and what is let down out of it; the blue arch; and back.
    const a = smooth(0.2, 0.9, r), g = strideAt(r), c = smooth(4.7, 5.9, r), d = smooth(6.9, 7.7, r), eye = mix(mix([-25, 5.6, -50], [-21, 6.2, -60], smooth(0.5, 5, r)), [-1.6, 6.4, -89.5], d), slam = Math.max(...WALK.steps.map(([, z]) => (r > z ? Math.exp(-(r - z) * 5) : 0)));
    return { eye: [eye[0], eye[1] + 0.35 * slam * Math.sin(r * 60), eye[2]], at: mix(mix([g.x * 0.8 - 4, lerp(150, 84, smooth(1, 5, r)), g.z], [0, 44, -134], c), [0, 5, -100], d), fov: lerp(lerp(76, 82, c), 56, d), roll: 0.02 * Math.sin(r * 1.3) + 0.012 * slam, own: 1 - a * (1 - smooth(7.7, 8.4, r)) };
  }
  if (cue === "r_shore.rise") {
    // From the edge of the water behind Seven: the ground going, the head of it, all the rest of it, and then what it does to the ship beside us.
    if (calm) return { eye: [8, 5.4, 192], at: [70, 130, -200], fov: 84, own: 1 };
    // One lens all the way up: it is the head that has to go back, and it still doesn't get all of it in.
    const a = smooth(0, 0.8, r), up = risen(r) * SPIRE.high, b = smooth(10, 11.2, r), shake = 0.2 * smooth(0.2, 1, r) * (1 - smooth(9, 10, r)) + 0.6 * (r > 13.8 ? Math.exp(-(r - 13.8) * 3) : 0), back = smooth(5.4, 7.2, r);
    const eye = mix(mix([26, 2.5, 112], [21, 2.2, 124], smooth(0.6, 6.5, r)), [17, 5, 188], b), at = mix([PIT.x - 14, lerp(lerp(70, 10 + Math.min(up * 0.8, 520), smooth(1.4, 4.6, r)), 372, back), PIT.z], [62, 58, -20], b);
    return { eye: [eye[0] + shake * Math.sin(r * 41), eye[1] + shake * Math.sin(r * 53), eye[2]], at, fov: lerp(lerp(64, 72, back), 76, b), roll: 0.02 * shake * Math.sin(r * 37), own: 1 - a * (1 - smooth(16, 17, r)) };
  }
  if (cue === "r_shore.victory") {
    const s = PORT.standard, up = cityUp(r - 2);
    if (calm) return r < 1.6 ? { eye: [9.5, 2.6, 70], at: [2.6, 5.4, 62], fov: 50 } : r < 3.4 ? { eye: [250, 92, 230], at: [-260, 0, 96], fov: 56 } : { eye: [60, 96, 190], at: [0, up * 0.62, CROWN.z], fov: 52 };
    // Beside the cloth, up the wet face of the cliff, along every light on the coast, and then the rail, straight up.
    const a = k(0.5, 3), b = k(3, 5);
    return { eye: mix(mix([9.5, 2.6, 70], [172, 88, 172], a), [44, 104, 196], b), at: mix(mix([s.x + 2.6, 5.4, s.z - 1.5], [-330, -10, 84], a), [0, up * 0.66, CROWN.z], b), fov: lerp(lerp(50, 58, a), 50, b) };
  }
  if (cue === "r_crown.victory") {
    if (r < 2.6) { const u = calm ? 0.4 : (r / 2.6) ** 1.6; return { eye: mix([17, 5, 12], [31, 78, 58], u), at: mix([CITY.column.x, 9, CITY.column.z], [4, 40, 8], calm ? 0 : smooth(0, 1.4, r)), fov: 52 }; }
    return { eye: [0, 4000, 0], at: [lerp(-70, -40, k(2.6, 8)), 4000 - 118, -100], fov: 58 };
  }
  if (cue === "r_line.kettle") {
    const z = PORT.arch.z;
    return { eye: mix([4.6, 1.8, z + 10], [1.2, 3.4, z + 2.6], k(0.4, 7)), at: mix([0, 4.6, z], [0, 4.55, z], k(0, 6)), fov: lerp(52, 30, k(1, 7)) };
  }
  return null;
}
/** From outside, along the water, while everybody is safe behind the doors: the whole of it going over. */
export function awayShot(t: number): OrrisShot | null {
  if (t < 2 || t > 9.9) return null;
  const u = smooth(2, 9.9, t);
  return { eye: mix([196, 34, 96], [168, 58, 60], u), at: mix([-8, 330, -230], [-20, 40, -520], smooth(3.6, 9.3, t)), fov: lerp(82, 70, u), roll: t > 9.3 ? 0.01 * Math.sin(t * 60) * Math.exp(-(t - 9.3) * 3) : 0 };
}
const frontDark = (cue: string, r: number) =>
  cue === "r_crown.victory" ? smooth(2.3, 2.58, r) * (1 - smooth(2.62, 3.1, r)) : cue === "r_line.kettle" ? smooth(7.6, 9, r) : cue === "r_shore.victory" ? smooth(5.7, 6, r) : 0;

export class OrrisView {
  readonly front = new FrontView();
  private archive = new ArchiveView();
  private after = new AfterView();
  /** Where the player's own hand is asked to be, in the world, and the way what it holds points. */
  grip: { at: V3; axis: V3; w: number } | null = null;
  private lampsNow: number[] = [];
  get lamps() { return this.lampsNow; }
  /** The one of Reenacted's pictures that is on, and how far in (s). */
  private cue = "";
  private r = 0;
  /** Said by the scene before anything else is asked for: `num` reads a value between two snapshots. */
  begin(v: SunView, r: number | null, num: (key: string) => number, st: number, time: number) {
    this.cue = v.mission.startsWith("r_") && r !== null && v.reveal ? v.reveal.id : "";
    this.r = r ?? 0;
    this.grip = null;
    if (atWar(v.mission)) this.front.begin(v, this.cue, r, num, st, time);
  }
  /** The camera of the picture that is on, if it is one of these. */
  shot(_v: SunView, calm: boolean): OrrisShot | null { return frontShot(this.cue, this.r, calm) ?? archiveShot(this.cue, this.r, calm) ?? afterShot(this.cue, this.r, calm); }
  /** How dark the picture is over and above the game's own fade. */
  dark() { return frontDark(this.cue, this.r) || archiveDark(this.cue, this.r) || afterDark(this.cue, this.r); }
  /** Whether the picture on the screen is somewhere else altogether. */
  get away() { return this.out; }
  private get out() { return this.cue === "r_crown.launch" && this.r >= UNDER; }
  /** Light, cloud, water and the planet. Changes `look`. */
  sky(v: SunView, look: Look, eye: V3, t: number, low: boolean): Partial<Frame> {
    if (!v.mission.startsWith("r_")) return {};
    const P = standOf(v.mission)!, f = this.out ? this.archive.sky(P, look, eye, t, low, this.r) : atWar(v.mission) ? this.front.sky(look, eye, t, low) : afterSky(v, P, look, eye, t, low);
    f.floor ??= v.y - eye[1];
    if (f.pool && f.pool.lit === undefined) f.pool.lit = 0.6;
    // Weather over the open places. Where there is a sheet to be seen overhead, it is that sheet's own shadow.
    const top = f.clouds?.layers[0];
    if (atWar(v.mission)) return f;
    if (top && top[0] > 0) f.veil = { at: [top[0], top[1], 0.55, top[3]], go: f.clouds!.go, gap: f.clouds!.gap };
    else if (v.mission === "r_market") f.veil = { at: [420, 0.5, 0.3, 11], go: [t * 13, t * 5], gap: [1e5, 1e5, 1, 1] };
    return f;
  }
  items(items: Item[], c: OrrisCtx, v: SunView) {
    this.lampsNow = [];
    const P = standOf(v.mission);
    if (!P || !v.mission.startsWith("r_")) return;
    if (this.out) return void (this.grip = this.archive.launch(items, c, P, this.r, this.lampsNow));
    if (atWar(v.mission)) return this.front.draw(items, c, this.lampsNow);
    this.after.draw(items, c, v, P, this.cue, this.r, this.lampsNow);
  }
}
void SEVEN;
/** Every model each of these missions may show. */
export const ORRIS_WANT: Record<string, string[]> = { ...AFTER_WANT, ...FRONT_WANT, r_crown: [...FRONT_WANT.r_crown, ...LAUNCH_WANT] };

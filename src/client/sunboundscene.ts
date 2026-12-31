/**
 * SUNBOUND's display scene: plays the server's snapshots back on its clock, holds the camera,
 * and says what to draw. All drawing is in sunboundgfx.ts, bodies move in sunboundpose.ts.
 *
 * The blade is drawn from the newest snapshot in view space (it must feel attached to the hand);
 * everything else is played a moment behind so it moves evenly. Looking around is applied here
 * at once and settled with the server's totals, so the mouse never waits for the network.
 */
import { SHORE } from "../shared/sunboundshore.ts";
import { MOST_TURN, NEUTRAL, PITCH, RADII, REST, TUNING, add, clamp, dot, lerp, mix3, mul as scale3, norm, qangle, qinv, qmul, qnorm, qrot, rightOf, forward, slerp, smooth, sub, viewRotation, wrap, type FoeView, type FriendView, type Q4, type SunEvent, type SunView, type V3, stride, type PoseKind } from "../shared/sunbound.ts";
import { Director, HIP, Stance, angle, armOf, iaiBody, poseInHand, type Angle, type Shot, type View, aim } from "./sunboundcine.ts";
import { COMFORT, Gait, type Comfort } from "./sunboundwalk.ts";
import { Tracks } from "./sunboundsand.ts";
import { GEAR, GUN, POOL, aimDir, arcOf, isGun, type ArmId, type GunId } from "../shared/sunboundarms.ts";
import { walkOn, standOf, BANNERS, BANNER_REACH, BOXES, courseOf, DISCS, ECHOES, GATES, JUGS, castWorld, discAt, gunshipAt, jarsIn, jarsSet, LINE, OBSTACLES, POSTS, PYLONS, RIDE_ROCKS, SAEL, SITES, SLABS, SLED_START, STONES, SUPPLIES, TEMPLE, TERRACE, THAL, TOLL, TOLL_CELLS, TOLL_LAMPS, WRECK, YARD, ground, height, ridePoint, siteAt, goneFrom, girth, heap, onBack, SADDLE, CARCASSES, TENTS } from "../shared/sunboundworld.ts";
import { AT, AWAY, BELLOWS } from "../shared/sunboundplaces.ts";
import { FALL } from "../shared/sunboundspire.ts";
import { Renderer, type Lighting, type ViewDraw } from "./renderer.ts";
import { SnapClock, lean } from "./snapclock.ts";
import { Motes, type Mote } from "./sunboundmotes.ts";
import { Flex, Governor, PRESETS, canvasPixels, pixels, relieve, type Gfx, type Preset } from "./sunboundquality.ts";
import { HOST_STRIDE, SunGfx, type Item, type Look, type Mesh, type Frame } from "./sunboundgfx.ts";
import { Steps } from "./sunboundstep.ts";
import { makeModel } from "./sunboundmake.ts";
import { FieldView } from "./sunboundfieldview.ts";
import { PlacesView } from "./sunboundplacesview.ts";
import { LivesView } from "./sunboundlivesview.ts";
import { ArchiveView, FALL_WANT } from "./sunboundarchive.ts";
import { BURSTS, sortLights, strongest } from "./sunboundlights.ts";
import { doorsOf } from "../shared/sunbounddoors.ts";
import { HAVOC_WANT, Havoc } from "./sunboundhavoc.ts";
import { ORRIS_WANT, OrrisView, awayShot } from "./sunboundorris.ts";
import { atWar } from "./sunboundfront.ts";
import { NEARBY } from "./sunboundranksview.ts";
import { CLIP_WIDE, clips } from "./sunboundrankmesh.ts";
import { KNOWN } from "../shared/sunboundarmy.ts";
import { lastPicture, lifeNeeds, picture } from "./sunboundlives.ts";
import type { Look as Sight } from "./sunboundguide.ts";
import { GunHand, LASTS, PARTS, Strips, gunBones, gunHold, gunOn, poseOf, tumble, type Thread } from "./sunboundgunview.ts";
import { BONE, BONES } from "./sunboundmesh.ts";
import { Deeds, barHands, deedBody, deedLook, type Deed } from "./sunboundhero.ts";
import { Idle, cutLight, cutLook, dodgeBody, dodgeLook, Cloth } from "./sunboundmove.ts";
import { tellLight } from "./sunboundwarn.ts";
import { Closely, Elbow, Fighter, bestView, inTheWay, movers, overFloor, roomFor } from "./sunboundbody.ts";
import { LONG, angleLerp, foeHand, matrix, poseArm, poseBody, poseStalker, reach, restBody, rx, ry, rz, single, type Body } from "./sunboundpose.ts";
void reach;

const GEAR_UP = ["sandglass", "longnoon", "sinkstone", "seed", "flask", "jar", "jarBroken"],
  SOLDIERS = ["infantry", "duelist", "warden", "marksman"].map((s) => "person:" + s);
/** Models each of the later missions needs ready before it starts. */
const PLACE_WANT: Record<string, string[]> = Object.fromEntries(Object.entries({
  tempest: ["mastTop", "stormHeart", "stalker", "person:sentinel"],
  sleeping: ["doorleaf:2.3x3.2", "lantern", "valve", "person:folk", "person:folk2"],
  caravan: ["hauler", "barricade", "stalker", "person:sentinel", "person:folk", "person:folk2"],
  siege: ["obolGate", "winch", "person:sentinel", "person:governor", "person:ally", "person:ally2"],
  fleet: ["engineCore", "warship", "person:sentinel"],
  furnace: ["hammer", "hammerFrame", "bellows", "kingDoor", "kingFire", "person:sentinel", "stalker", "person:furnace", "person:furnace2", "person:folk", "person:folk2"],
  tide: ["seaPlane", "bell", "valve", "person:guardian", "person:folk", "person:folk2"],
  garden: ["pathLight", "name:0", "name:1", "name:2", "name:3", "name:4", "stalker", "person:reflection"],
  blades: ["person:champion", "person:champion2", "person:ilsabet"],
  moon: ["relay", "stalker"],
  descent: ["doorleaf:4.2x6.2", "sled", "lamps", "warship", "rock:3", "rock:4", "rock:5", "rock:6", "person:sentinel", "person:ally", "person:ally2"],
  sovereign: ["seal:0", "seal:1", "seal:2", "throne", "person:sentinel", "person:champion2", "person:sovereign", "person:folk", "person:folk2", "person:ally", "person:ally2", "person:nahl"],
}).map(([m, l]) => [m, ["place:" + AT[m], ...l, ...SOLDIERS, ...GEAR_UP]]));

type Prop = { mesh: string; x: number; z: number; y?: number; q?: Q4; s?: number; r: number; sand?: number; far?: boolean; max?: number; lift?: number; when?: (v: SunView) => boolean };
/** Lit dust in the air of a closed place, by how closed it is. */
function indoors(v: SunView): number {
  if (v.mission === "ashes" && !v.props.gone && ["wake", "blade", "cut"].includes(v.stage)) return 0.03;
  return ({ r_market: 0.0035, sleeping: 0.007, sovereign: 0.006, furnace: 0.004 } as Record<string, number>)[v.mission] ?? 0;
}
/** Suns, sky and air through the day. Angles in degrees: heading from north, height. */
type Hour = { t: number; a: [number, number]; b: [number, number]; look: Omit<Look, "sunA" | "sunB"> };
const HOURS: Hour[] = [
  { t: 0.3, a: [98, 15], b: [126, 8], look: { colA: [3.1, 1.85, 0.95], colB: [1, 0.5, 0.26], zenith: [0.2, 0.165, 0.155], horizon: [0.8, 0.47, 0.26], ambSky: [0.36, 0.285, 0.235], ambGround: [0.23, 0.13, 0.07], haze: 0.0003, stars: 0.12, exposure: 0.78 } },
  { t: 0.4, a: [122, 26], b: [151, 16], look: { colA: [3.5, 2.12, 1.12], colB: [1.15, 0.68, 0.4], zenith: [0.26, 0.225, 0.205], horizon: [0.9, 0.6, 0.375], ambSky: [0.42, 0.345, 0.285], ambGround: [0.28, 0.165, 0.09], haze: 0.00025, stars: 0, exposure: 0.7 } },
  { t: 0.5, a: [205, 33], b: [234, 20], look: { colA: [3.6, 2.2, 1.2], colB: [1.2, 0.74, 0.46], zenith: [0.28, 0.25, 0.23], horizon: [0.94, 0.66, 0.43], ambSky: [0.45, 0.38, 0.31], ambGround: [0.3, 0.18, 0.1], haze: 0.00028, stars: 0, exposure: 0.66 } },
  { t: 0.6, a: [246, 20], b: [274, 11], look: { colA: [3.4, 1.85, 0.86], colB: [1.15, 0.5, 0.24], zenith: [0.19, 0.14, 0.125], horizon: [0.88, 0.46, 0.225], ambSky: [0.35, 0.255, 0.2], ambGround: [0.24, 0.125, 0.06], haze: 0.00031, stars: 0.05, exposure: 0.8 } },
  { t: 0.7, a: [257, 8], b: [282, 4], look: { colA: [3.2, 1.36, 0.5], colB: [1.1, 0.34, 0.14], zenith: [0.105, 0.075, 0.08], horizon: [0.78, 0.31, 0.125], ambSky: [0.27, 0.175, 0.145], ambGround: [0.17, 0.08, 0.04], haze: 0.00034, stars: 0.5, exposure: 1 } },
  // Night: one pale moon, and lamps.
  { t: 0.8, a: [158, 40], b: [300, 18], look: { colA: [0.34, 0.43, 0.66], colB: [0.12, 0.1, 0.16], zenith: [0.012, 0.017, 0.036], horizon: [0.07, 0.068, 0.1], ambSky: [0.075, 0.09, 0.145], ambGround: [0.045, 0.036, 0.04], haze: 0.0005, stars: 1, exposure: 1.12 } },
  { t: 1, a: [158, 40], b: [300, 18], look: { colA: [0.34, 0.43, 0.66], colB: [0.12, 0.1, 0.16], zenith: [0.012, 0.017, 0.036], horizon: [0.07, 0.068, 0.1], ambSky: [0.075, 0.09, 0.145], ambGround: [0.045, 0.036, 0.04], haze: 0.0005, stars: 1, exposure: 1.12 } },
];
const RAD = Math.PI / 180;
const skyDir = (h: number, e: number): V3 => [Math.sin(h * RAD) * Math.cos(e * RAD), Math.sin(e * RAD), -Math.cos(h * RAD) * Math.cos(e * RAD)];
export function lookAt(t: number): Look {
  let i = 0;
  while (i < HOURS.length - 2 && t > HOURS[i + 1].t) i++;
  const a = HOURS[i],
    b = HOURS[i + 1],
    k = clamp((t - a.t) / (b.t - a.t), 0, 1);
  const m = (x: V3, y: V3) => mix3(x, y, k),
    A = a.look,
    B = b.look;
  return {
    sunA: skyDir(lerp(a.a[0], b.a[0], k), lerp(a.a[1], b.a[1], k)), sunB: skyDir(lerp(a.b[0], b.b[0], k), lerp(a.b[1], b.b[1], k)),
    colA: m(A.colA, B.colA), colB: m(A.colB, B.colB), zenith: m(A.zenith, B.zenith), horizon: m(A.horizon, B.horizon), ambSky: m(A.ambSky, B.ambSky), ambGround: m(A.ambGround, B.ambGround),
    haze: lerp(A.haze, B.haze, k), stars: lerp(A.stars, B.stars, k), exposure: lerp(A.exposure, B.exposure, k),
  };
}
const rnd = (i: number, s = 0) => {
  const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
/** Down on one knee, held up by the sword; `s` seconds since falling. */
const kneeling = (s: number): Partial<Body> => ({ crouch: 0.42 * smooth(0, 0.5, s), lean: 0.4, nod: -0.55, stance: 0.7, hand: { p: [0.3, 0.72, -0.4], q: rx(Math.PI - 0.12) }, cape: [0.05, 0.1] });
type Sweep = { a: V3; b: V3; t: number; hot: number };
/** A blade goes round a tenth of a turn between two pictures: the points between, on the curve. */
const rounded = (s: Sweep[]): Sweep[] => {
  const out: Sweep[] = [], at = (i: number) => s[clamp(i, 0, s.length - 1)];
  for (let i = 0; i < s.length - 1; i++)
    for (let j = 0; j < 4; j++) {
      const u = j / 4, w = [-u + 2 * u * u - u ** 3, 2 - 5 * u * u + 3 * u ** 3, u + 4 * u * u - 3 * u ** 3, -u * u + u ** 3], q = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      const on = (k: "a" | "b") => [0, 1, 2].map((c) => w.reduce((n, v, m) => n + v * q[m][k][c], 0) / 2) as V3;
      out.push({ a: on("a"), b: on("b"), t: lerp(q[1].t, q[2].t, u), hot: lerp(q[1].hot, q[2].hot, u) });
    }
  if (s.length) out.push(s[s.length - 1]);
  return out;
};
/** `shake` and `flash` run from 0 (none) to 1; `widen` lets the view open up in a crowd; `calm` keeps the camera steadier. */
/** What stands in the desert whatever the mission, seen from almost anywhere in it. */
const LAND = [...HAVOC_WANT, "doorbutton", "doorlamp", "gateway", "colossus", "stoneHand", "temple", "fortress", "city", "carcass", "standingStone", "thalStones", "yard", "toll", "tent", "well", "sael", "mirrors", "greatMirror", "sunTower", "sunEye", "sunRing", "scrub", "rock:3", "rock:4", "rock:5", "rock:6"];
export type SceneOptions = { /** Film-like camera moves, 0..1; easing of the look; bumps taken out on the creature and the sled. */ cine: number; smooth: number; steadyWorm: number; steadySled: number; fov: number; calm: boolean; shake: number; flash: number; widen: boolean; /** Where the camera stands, and how often it takes a shot of its own (0 never, 1 great moments, 2 often). */ view: View; often: number; /** Cloaks that swing, or simply hang. */ cloth: boolean; /** How much the world smears when the head turns. */ blur: number; /** How much the body's own movement shows. */ move: Comfort; /** Sand in the air and marks left in it, 0.25 to 1. */ sand: number; /** Attack signals: 2 all, 1 only those that must be dodged, 0 none; and the set of colours. */ warn: number; palette: string };
type Actor = { ease?: [number, number] | null; bones?: Float32Array; from?: V3; skip?: boolean; phase: number; pace: number; go: [number, number]; x: number; z: number; q: Q4; p: V3; cape: [number, number]; capeV: number; flash: number; glint: number; seen: number; /** Knocked by a blow: sideways, back, and how fast each is settling. */ knock: [number, number, number, number]; /** Reach of the great blow on its way (minus: all round). */ heavy: number; cloth?: Cloth; stance?: Stance; fighter?: Fighter; to?: number };

/** How far the camera keeps from sand and stone: more than its near plane reaches, even in the corners of a wide view. */
const CLEAR = 0.34;
/** A little light of the hero's own. */
const SEEN: [number, number, number, number] = [1, 0.93, 0.84, -0.16];

export class SunScene {
  canvas: HTMLCanvasElement;
  r: Renderer;
  gfx: SunGfx;
  clock = new SnapClock<SunView>(30, 135, 0.9985);
  opt: SceneOptions = { cine: 1, smooth: 0, steadyWorm: 0.4, steadySled: 0.4, fov: 60, calm: false, shake: 1, flash: 1, widen: true, view: "auto", often: 1, cloth: true, blur: 0, warn: 2, palette: "usual", move: { ...COMFORT }, sand: 1 };
  /** Look totals from the mouse and keys on this page (radians, right and up). */
  look: [number, number] = [0, 0];
  /** The hand turned the view. Never further up or down than there is to see: what is over would come off again as a jump. */
  turn(x: number, y: number) {
    this.look[0] += x;
    this.look[1] += clamp(this.pitch + this.owed + y, PITCH[0], PITCH[1]) - (this.pitch + this.owed);
    this.owed = clamp(this.pitch + this.owed + y, PITCH[0], PITCH[1]) - this.pitch;
  }
  /** Turned since the last frame, not in `pitch` yet. */
  private owed = 0;
  view: SunView | null = null;
  eye: V3 = [0, 0, 0];
  yaw = 0;
  pitch = 0;
  fps = 60;
  /** Milliseconds between frames, smoothed, and the resolution step in use. */
  ms = 16;
  step = 0;
  w = 1;
  h = 1;
  onEvent: (e: SunEvent, v: SunView, early: boolean) => void = () => {};
  /** The player's gun went off on the server: was it already shown here? */
  confirm: () => boolean = () => false;
  /** Show where a throw would land. */
  arc = false;
  /** The game's time in the picture on the screen: a shot is judged by it. */
  shownAt = 0;
  menu = true;
  /** Show the katana over the opening scene, to match the phone against. */
  calib = false;
  windNow = 0.6;
  private vp: number[] = [];
  private meshes = new Map<string, Mesh>();
  private props: Prop[] = [];
  private actors = new Map<number, Actor>();
  readonly motes = new Motes();
  private last = 0;
  private t = 0;
  private lastEvent = -1;
  private shakeAmt = 0;
  private kick: V3 = [0, 0, 0];
  private hurt = 0;
  private flash: [number, number, number, number] = [0, 0, 0, 0];
  private bq: Q4 = NEUTRAL;
  private bp: V3 = [...REST];
  private trail: { a: V3; b: V3; t: number; hot: number }[] = [];
  /** The same for a blade seen from outside, where it went in the world. */
  private streak: { a: V3; b: V3; t: number; hot: number }[] = [];
  /** The hero as others see them, the view that suits the moment, and the point the camera hangs behind. */
  private hero = new Fighter();
  private elbow = new Elbow();
  private askedFor = 0;
  /** Which shoulder the camera is over: 1 the sword's, -1 the other. */
  private flank = 1;
  private closely = new Closely();
  private outer: Exclude<View, "auto"> = "follow";
  private pivot: V3 = [0, 0, 0];
  private large = 0;
  private tracks = new Tracks();
  readonly dir = new Director();
  private stance = new Stance();
  private cloth = new Cloth();
  private posed: string | null = null;
  private begun = "";
  private ended = new Set<number>();
  private cutId = 0;
  /** A camera held by the player: photographs and replays. */
  over: { shot: Shot; body: boolean; pose: PoseKind | null } | null = null;
  /** The picture stands still, whatever the world does. */
  still = false;
  private held: { a: SunView; b: SunView; k: number; ahead: number } | null = null;
  /** The last seconds of play, and how they are being looked at again. */
  readonly film: { s: SunView; st: number }[] = [];
  reel: { from: number; to: number; at: number; speed: number; angle: Angle; playing: boolean } | null = null;
  private reelEvent = 0;
  /** Exposure, colour, warmth for a photograph. */
  tone = { exposure: 1, sat: 1, warm: 0 };
  /** Where on the lens this picture is taken from (metres right and up), and the distance that stays sharp. */
  nudge: [number, number] = [0, 0];
  focus = 4;
  /** Down, and watching a friend: their seat. */
  watch: number | null = null;
  private gait = new Gait();
  private foot = 1;
  private eyeH = 1.66;
  private roll = 0;
  private fovK = 1;
  private bob = 0;
  private cutAt: Record<string, number> = {};
  private hands = new GunHand();
  private threads: Thread[] = [];
  /** Where the gun's mouth is in view space, and how the view was turned when it was drawn. */
  private tip: V3 | null = null;
  private viewQ: Q4 = QI;
  /** A gun's flash lights what is near it for an instant. */
  private flare: { p: V3; w: number } | null = null;
  private sharp = 0;
  private charm = 0;
  private charmV = 0;
  private lost = false;
  private crest: { x: number; z: number; y: number; h: number };
  /** Longest frame gaps, for the performance script. */
  times: number[] = [];
  onLost = () => location.reload();
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.r = new Renderer(canvas);
    this.gfx = new SunGfx(this.r);
    this.setQuality(this.r.pref);
    this.gfx.setClips(clips(), CLIP_WIDE);
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.lost = true;
      this.onLost();
    });
    this.place();
    this.crest = this.findCrest();
  }
  /** A model by name, built the first time it is wanted. */
  mesh(name: string): Mesh {
    let m = this.meshes.get(name);
    if (!m) {
      // Not made ready before: better one late picture than a missing thing.
      this.missed.push(name);
      this.meshes.set(name, (m = this.gfx.mesh(makeModel(name))));
    }
    return m;
  }
  /** Models that had to be built in the middle of play. Should stay empty: see `needs`. */
  readonly missed: string[] = [];
  /** Every model a mission may show, so none has to be built once it is running. */
  needs(mission: string): string[] {
    const want: Record<string, string[]> = {
      title: ["yard", "city", "carcass", "scrub", "rock:3", "rock:4", "rock:5", "rock:6", "warship", "sahrakai", "gateway", "colossus", "stoneHand", "temple", "fortress", "thalStones"],
      ashes: ["katana", "arm:r", "arm:l", "wreck", "cables", "strut", "plating", "cockpit", "engine", "wing", "pod", "supply:water", "supply:cell", "supply:salve", "supply:glass", "sandglass", "jar", "jarBroken", "person:marksman", "helmet", "gateway", "colossus", "stoneHand", "temple", "lander", "person:infantry", "person:duelist", "person:sentinel", "person:guardian", "person:executioner", "person:ren", "stalker", "sahrakai", "fortress", "scrub", "warship"],
      horizon: ["sled", "lamps", "tent", "crates", "well", "person:nahl", "person:folk", "person:folk2", "rock:3", "rock:5", "carcass", "sandglass", "longnoon", "jug"],
      back: ["sandglass", "longnoon", "drum", "standingStone", "sahrakai", "person:nahl", "city", "warship", "anchor", "rock:3", "rock:5", "lander"],
      training: ["yard", "dummy", "person:partner", "sandglass", "longnoon", "sinkstone", "seed", "flask", "disc", "jar", "jarBroken"],
      lessons: ["yard", "dummy", "person:partner"],
      master: ["yard", "thalStones", "slab:0", "slab:1", "slab:2", "sinkstone", "person:nahlduel", "person:folk", "person:folk2", "person:ally"],
      shadow: ["armCloth", "sandglass", "longnoon", "sinkstone", "seed", "flask", "jar", "jarBroken", "toll", "lantern", "cell", "person:infantry", "person:warden", "person:marksman", "person:castellan", "person:duelist", "person:folk", "person:folk2"],
      banners: ["sandglass", "longnoon", "sinkstone", "seed", "flask", "jar", "jarBroken", "sahrakai", "anchor", "line", "lineWeak", "pylon", "sael", "throneFlag", "freeFlag", "person:ally", "person:ally2", "person:nahl", "person:infantry", "person:warden", "person:marksman", "person:duelist", "person:sentinel", "person:marshal", "person:marshal2", "city", "warship"],
      mirrors: ["sunTower", "sunEye", "sunRing", "mirrors", "mirrorTeeth", "greatMirror", "burntWagon", "sandglass", "longnoon", "sinkstone", "seed", "flask", "person:infantry", "person:marksman", "person:mirror", "person:mirror2", "person:warden", "person:duelist", "person:ally", "person:ally2"],
      ...PLACE_WANT,
      ...ORRIS_WANT,
      menu: ["person:ren", "sahrakai", "warship"],
    };
    const all = [...(mission === "ashes" ? FALL_WANT : []), "katana", "arm:r", "arm:l", "person:ren", "person:ren:bare", ...(want[mission] ?? []), ...lifeNeeds(mission), ...(mission === "title" ? [] : LAND)];
    // Everybody twice: as they are up close, and as they are from further off.
    return [...new Set(all.flatMap((n) => (/^(person|trooper):/.test(n) ? [n, "mid:" + n] : [n])))];
  }
  /** The second campaign's own missions: what moves in them, and their cameras. */
  readonly orris = new OrrisView();
  /** A borrowed tool in the hand where the sword would be: 1 a hook cutter, 2 a dock baton. */
  private tool = 0;
  private works: Worker | null | undefined;
  private orders = new Map<string, (() => void)[]>();
  /** Have the models built in the background. Resolves when all are on the card; `step` hears how many are, of how many. */
  async load(mission: string, step: (done: number, of: number) => void = () => {}, draw = true) {
    const all = this.needs(mission),
      want = all.filter((n) => !this.meshes.has(n));
    // Built, then drawn once: both take time, both are counted.
    let done = all.length * 2 - want.length * 2;
    const tell = () => step(++done, all.length * 2);
    step(done, all.length * 2);
    if (this.works === undefined)
      try {
        const w = (this.works = new Worker("/sunboundworks.js", { type: "module" }));
        w.onmessage = (e: MessageEvent<{ name: string; data: Float32Array | null; r: number; parts?: Float32Array | null }>) => {
          const { name, data, r, parts } = e.data;
          if (!this.meshes.has(name)) this.meshes.set(name, this.gfx.mesh(data ?? makeModel(name), data ? r : undefined, parts));
          for (const f of this.orders.get(name) ?? []) f();
          this.orders.delete(name);
        };
        // No workers here: build what was ordered on the page after all.
        w.onerror = () => {
          this.works = null;
          for (const [n, fs] of [...this.orders]) this.mesh(n), fs.forEach((f) => f());
          this.orders.clear();
        };
      } catch {
        this.works = null;
      }
    if (this.works)
      await Promise.all(
        want.map(
          (n) =>
            new Promise<void>((ok) => {
              const l = this.orders.get(n);
              const f = () => (tell(), ok());
              if (l) return void l.push(f);
              this.orders.set(n, [f]);
              this.works!.postMessage(n);
            }),
        ),
      );
    else
      for (const n of want) {
        if (!this.meshes.has(n)) this.meshes.set(n, this.gfx.mesh(makeModel(n)));
        tell();
        await new Promise((r) => setTimeout(r, 0));
      }
    if (draw) await this.prime(want, tell);
  }
  private primes: { n: string; f: () => void }[] = [];
  /** Draw each model once, a speck in the middle of the view: the card takes it in now, not at first sight. */
  private prime(names: string[], tell: () => void) {
    if (!names.length || document.hidden) return names.forEach(tell), Promise.resolve();
    return new Promise<void>((ok) => {
      let left = names.length,
        over = false;
      const end = () => over || ((over = true), ok());
      for (const n of names)
        this.primes.push({ n, f: () => {
          if (over) return;
          tell();
          if (!--left) end();
        } });
      // A page that isn't being drawn must still get on.
      setTimeout(end, 4000);
    });
  }
  private specks(items: Item[]) {
    if (!this.primes.length) return;
    const f = qrot(this.viewQ, [0, 0, -20]),
      bones = new Float32Array(BONES * 16);
    for (let i = 0; i < BONES; i++) matrix(bones, i, QI, f, 1e-4);
    const now = this.primes.splice(0, 8);
    for (const { n } of now) {
      const mesh = this.mesh(n),
        spine = n === "sahrakai" ? Float32Array.from({ length: 51 }, (_, i) => f[i % 3] + i * 1e-5) : undefined;
      items.push({ mesh, bones, ...(spine ? { spine } : {}), shadow: false });
      if (!spine && n.startsWith("person:")) items.push({ mesh, bones, gone: 0.5, shadow: false });
    }
    requestAnimationFrame(() => now.forEach((p) => p.f()));
  }
  private place() {
    const P = this.props,
      face = (yaw: number) => ry(-yaw);
    const ashes = (v: SunView) => v.mission === "ashes" && !v.props.gone,
      landed = (v: SunView) => ashes(v) && v.stage !== "fall";
    P.push({ mesh: "wreck", x: 0, z: 0, y: WRECK.y, r: 22, sand: 0.75, max: 2600, when: landed });
    P.push({ mesh: "engine", x: -44, z: 30, q: face(0.5), r: 12, sand: 0.8, when: (v) => v.mission === "ashes" && v.stage !== "fall" });
    P.push({ mesh: "wing", x: 38, z: -28, q: face(-0.35), r: 18, sand: 0.8, when: (v) => v.mission === "ashes" && v.stage !== "fall" });
    P.push({ mesh: "pod", x: -30, z: -47, q: face(0.9), r: 7, sand: 0.8, when: (v) => v.mission === "ashes" && v.stage !== "fall" });
    for (const s of SUPPLIES) P.push({ mesh: "supply:" + s.id, x: s.x, z: s.z, r: 1, max: 160, when: (v) => v.mission === "ashes" && !v.props[s.id] && v.stage !== "fall" });
    P.push({ mesh: "helmet", x: ECHOES[0].x, z: ECHOES[0].z, r: 1, sand: 0.5, max: 160, when: (v) => v.mission === "ashes" && v.stage !== "fall" });
    P.push({ mesh: "gateway", x: 40, z: -190, r: 40, sand: 0.7, far: true, max: 9000 });
    P.push({ mesh: "colossus", x: -88, z: -292, q: face(Math.PI * 0.86), r: 48, sand: 0.6, far: true, max: 9000 });
    P.push({ mesh: "stoneHand", x: -66, z: -276, r: 9, sand: 0.8, max: 3000 });
    P.push({ mesh: "temple", x: TEMPLE.x, z: TEMPLE.z, y: TEMPLE.y, r: 36, sand: 0.55, far: true, max: 5000 });
    P.push({ mesh: "yard", x: YARD.x, z: YARD.z, y: YARD.y, r: 20, sand: 0.4, max: 3000 });
    const karn = siteAt("karn"),
      city = SITES.find((s) => s.id === "city")!,
      crest = siteAt("crest");
    P.push({ mesh: "fortress", x: karn.x, z: karn.z, q: ry(2.55), r: 420, far: true, max: 12000, when: (v) => v.mission !== "siege" && !AWAY.has(v.mission) });
    courseOf("descent").stones.forEach(([x, z, r], i) => P.push({ mesh: "rock:" + (3 + (i % 4)), x, z, q: ry(i * 1.9), s: r, r: r * 3, max: 3000, when: (v) => v.mission === "descent" }));
    P.push({ mesh: "city", x: city.x, z: city.z, q: ry(Math.atan2(crest.x - city.x, crest.z - city.z)), r: 620, sand: 0.35, far: true, max: 12000, lift: 0 });
    for (const [x, z, a] of CARCASSES) P.push({ mesh: "carcass", x, z, q: qmul(ry(a), rz(0.2)), r: 70, sand: 0.8, far: true, max: 9000, lift: 4 });
    P.push({ mesh: "yard", x: THAL.x, z: THAL.z, y: THAL.y, r: 20, sand: 0.5, max: 3000 });
    P.push({ mesh: "thalStones", x: THAL.x, z: THAL.z, y: THAL.y, r: 30, sand: 0.5, max: 4000 });
    P.push({ mesh: "toll", x: TOLL.x, z: TOLL.z, y: TOLL.y, r: 48, sand: 0.4, max: 4000 });
    P.push({ mesh: "sael", x: SAEL.x, z: SAEL.z, y: SAEL.y, r: 62, sand: 0.45, max: 4000 });
    const war = (v: SunView) => v.mission === "banners";
    for (let i = -8; i <= 8; i++) {
      const off = LINE.gap + (i < 0 ? -1 : 1) * (LINE.half + 12) + (i < 0 ? i + 1 : i) * 24;
      const q = ridePoint(LINE.s, off);
      P.push({ mesh: "line", x: q.x, z: q.z, q: face(q.h), r: 18, sand: 0.35, max: 5000, when: war });
    }
    const weak = ridePoint(LINE.s, LINE.gap);
    P.push({ mesh: "lineWeak", x: weak.x, z: weak.z, q: face(weak.h), r: 20, sand: 0.3, max: 5000, when: (v) => war(v) && !v.props.wall });
    for (const [s, o] of PYLONS) {
      const q = ridePoint(s, o);
      P.push({ mesh: "pylon", x: q.x, z: q.z, q: face(q.h + Math.PI), r: 24, sand: 0.3, max: 5000, when: war });
    }
    // The caravan road.
    const camp = siteAt("camp"),
      road = (v: SunView) => v.mission === "horizon";
    for (const [x, z, a, s] of TENTS) P.push({ mesh: "tent", x: camp.x + x, z: camp.z + z, q: ry(a), s, r: 6, sand: 0.4, max: 1800 });
    P.push({ mesh: "crates", x: camp.x - 6, z: camp.z + 1, q: ry(0.5), r: 3, sand: 0.5, max: 900 });
    P.push({ mesh: "sled", x: SLED_START.x, z: SLED_START.z, lift: 1.02, q: face(SLED_START.h), r: 4, max: 900, when: (v) => !road(v) || v.stage === "mount" });
    const w = siteAt("well");
    P.push({ mesh: "well", x: w.x, z: w.z, r: 30, sand: 0.45, max: 4000 });
    P.push({ mesh: "sled", x: w.x - 17, z: w.z - 8, lift: 0.95, q: face(1), r: 4, max: 500, when: (v) => road(v) && v.stage === "arrive" });
    STONES.forEach(([x, z, r], i) => P.push({ mesh: "rock:" + (3 + (i % 4)), x, z, q: ry(i * 1.9), s: r, r: r * 3, sand: 0.8, max: 2600 }));
    // The deep sand.
    const d = siteAt("drum"),
      p0 = ridePoint(0);
    P.push({ mesh: "drum", x: d.x, z: d.z, r: 3, sand: 0.4, max: 900, when: (v) => v.mission !== "back" || !!v.props.drum });
    P.push({ mesh: "standingStone", x: p0.x + 1.8, z: p0.z + 1.5, q: ry(0.5), r: 12, sand: 0.5, max: 3000 });
    RIDE_ROCKS.forEach(([s, o, r], i) => {
      const q = ridePoint(s, o);
      P.push({ mesh: "rock:" + (3 + (i % 4)), x: q.x, z: q.z, q: ry(i * 2.3), s: r * 0.95, r: r * 3, sand: 0.7, max: 4000 });
    });
  }
  /** Somewhere high with a long view toward the setting suns, for the opening. */
  private findCrest() {
    let best = { x: 0, z: 0, y: -1e9, h: 0 },
      top = -1e9;
    for (let i = 0; i < 420; i++) {
      const x = 380 + rnd(i, 1) * 700,
        z = 980 + rnd(i, 2) * 700,
        y = height(x, z);
      // Falls away westward, toward the suns, and behind the camera too.
      const s = y * 1.4 - height(x - 60, z + 14) - 0.4 * height(x - 160, z + 34) - Math.abs(height(x + 7, z - 1) - y) * 2.5;
      if (s > top) {
        top = s;
        best = { x, z, y, h: -1.79 };
      }
    }
    return best;
  }
  push(v: SunView, serverTime: number) {
    const old = this.view;
    if (old && (old.phase !== v.phase || old.mission !== v.mission)) {
      this.actors.clear();
      this.tracks.clear();
      this.trail = [];
      this.threads = [];
      this.field.reset();
      if (v.time < old.time) this.lastEvent = -1;
    }
    this.view = v;
    this.clock.push(v, serverTime);
    if (v.phase === "play" && !v.paused && !this.reel) {
      if (this.film.length && this.film[this.film.length - 1].s.mission !== v.mission) this.film.length = 0;
      this.film.push({ s: v, st: serverTime });
      while (this.film.length && serverTime - this.film[0].st > 20000) this.film.shift();
    }
    this.menu = v.phase === "menu";
    const first = this.lastEvent < 0;
    for (const e of v.events) {
      if (e.id <= this.lastEvent) continue;
      this.lastEvent = e.id;
      // Joining midway: don't replay what already happened.
      if (first && e.at < v.time - 0.25) continue;
      if (this.reel || this.still) continue;
      const early = e.k === "fire" && (e.w === undefined || e.w === v.seat) && this.confirm();
      this.happen(e, v, early);
      this.onEvent(e, v, early);
    }
  }
  /** The look the player chose; Auto Optimize may take a little off it. */
  look0: { preset: Preset; over: Partial<Gfx>; auto: boolean; autoScale: boolean; limit: number } = { preset: "high", over: {}, auto: true, autoScale: true, limit: 0 };
  readonly governor = new Governor();
  readonly flex = new Flex();
  /** The size the world is drawn at: the canvas's own, or a share of it. */
  drawnAt: [number, number] = [8, 8];
  /** The size the world would be drawn at with nothing given up. */
  whole: [number, number] = [8, 8];
  /** Few particles and plain effects: set by the look in force. */
  private lean = false;
  /** How much sand is thrown up: the look's share of what the player asked for. */
  private thrown = 1;
  setLook(o: Partial<SunScene["look0"]>) {
    const was = this.look0;
    this.look0 = { ...was, ...o };
    const g = this.governor;
    if (o.limit !== undefined && o.limit !== g.limit) g.reset();
    g.limit = this.look0.limit;
    if (o.preset !== undefined && (o.preset !== was.preset || JSON.stringify(o.over ?? {}) !== JSON.stringify(was.over))) g.reset();
    if (g.auto !== this.look0.auto) g.reset();
    g.auto = this.look0.auto;
    g.quick = this.look0.autoScale;
    this.applyLook();
  }
  /** The chosen look, less what has been given up to keep the pace. */
  applyLook() {
    const l = this.look0;
    this.gfx.apply(relieve({ ...PRESETS[l.preset], ...l.over }, this.governor.level, false));
    this.lean = this.gfx.q.sand < 0.55;
    this.step = this.governor.level;
  }
  /** By one word, as the shared quality setting has it: "auto" is High that eases itself. */
  setQuality(q: "auto" | Preset) {
    this.governor.reset();
    this.flex.reset();
    this.setLook({ preset: q === "auto" ? "high" : q, over: {}, auto: q === "auto" });
  }
  // ——— particles ———
  private puff(p: Partial<Mote> & { x: number; y: number; z: number }) {
    this.motes.add(p);
  }
  dust(x: number, y: number, z: number, n: number, size: number, speed: number, a = 0.45, life = 1.4) {
    n = Math.ceil(n * this.thrown);
    for (let i = 0; i < n; i++) {
      const h = Math.random() * 6.283,
        v = speed * (0.3 + Math.random() * 0.7);
      this.puff({ x, y, z, vx: Math.cos(h) * v + 0.5, vy: v * (0.25 + Math.random() * 0.6), vz: Math.sin(h) * v + 0.7, life: life * (0.6 + Math.random() * 0.8), s0: size * 0.35, s1: size * (0.8 + Math.random()), a, drag: 2.2, fall: 0.5 });
    }
  }
  private sparks(x: number, y: number, z: number, n: number, speed: number, c: V3, life = 0.45) {
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 6.283,
        e = Math.random() * 1.8 - 0.5,
        v = speed * (0.3 + Math.random());
      this.puff({ x, y, z, vx: Math.cos(u) * v, vy: e * v, vz: Math.sin(u) * v, life: life * (0.4 + Math.random()), s0: 0.011, s1: 0.004, r: c[0], g: c[1], b: c[2], a: -1, drag: 1.4, fall: 9, stretch: 0.055 });
    }
  }
  private glow(x: number, y: number, z: number, size: number, c: V3, life = 0.16) {
    this.puff({ x, y, z, life, s0: size, s1: size * 1.5, r: c[0], g: c[1], b: c[2], a: -1, drag: 0 });
  }
  /** A big flash. It is drawn nearer and smaller, which looks the same, so the ground doesn't cut a straight line through it. */
  private blaze(x: number, y: number, z: number, size: number, c: V3, life: number) {
    const k = Math.min(1, 0.85 / size),
      e = this.eye;
    this.glow(e[0] + (x - e[0]) * k, e[1] + (y - e[1]) * k, e[2] + (z - e[2]) * k, size * k, c, life);
  }
  /** Whether the event being shown happened to this player, or to a friend in front of them. */
  private mine = true;
  private bright(c: [number, number, number, number]) {
    if (!this.mine) return;
    if (c[3] * this.opt.flash >= this.flash[3]) this.flash = [c[0], c[1], c[2], c[3] * this.opt.flash];
  }
  private jolt(k: number, from?: V3) {
    if (!this.mine) return;
    // Many at once are one shaking, not a sum: only what is stronger than what is going on adds much.
    const more = k * this.opt.shake * (this.opt.calm ? 0.25 : 1);
    this.shakeAmt = Math.min(1.1, Math.max(this.shakeAmt, more) + 0.25 * Math.min(this.shakeAmt, more));
    if (from) this.kick = add(this.kick, scale3(from, k * this.opt.shake * (this.opt.calm ? 0.2 : 1)));
  }
  private happen(e: SunEvent, v: SunView, early = false) {
    this.mine = e.w === undefined || e.w === v.seat;
    // Whose cut, step or wound it was.
    const who = this.mine ? v : v.friends.find((f) => f.seat === e.w);
    if (!who) return;
    const at: V3 = [e.x, e.y, e.z],
      GOLD: V3 = [9, 5, 1.8],
      WHITE: V3 = [10, 8, 5];
    const near = Math.hypot(e.x - v.x, e.z - v.z);
    const foe = v.foes.reduce<FoeView | null>((b, f) => (!b || Math.hypot(f.x - e.x, f.z - e.z) < Math.hypot(b.x - e.x, b.z - e.z) ? f : b), null);
    if ((e.k === "hit" || e.k === "block") && (e.t === "far" || e.t === "ally")) {
      // Somebody else's fight: seen and heard, never felt.
      this.sparks(...at, 5, 3, GOLD);
      if (e.t === "far" && foe) this.actor(foe).flash = 0.6;
    } else if (e.k === "hit") {
      if (foe) {
        const a = this.actor(foe),
          c = Math.cos(foe.h),
          s = Math.sin(foe.h);
        a.flash = 0.35 + 0.65 * e.p;
        // It is thrown the way the blade was going, as seen by the one who swung it.
        const r = rightOf(who.yaw),
          f = forward(who.yaw),
          sx = who.sw?.dx ?? 0,
          k = e.t === "hard" ? 0.5 : 1.5 + 5 * e.p;
        const wx = r[0] * sx + f[0] * 0.6,
          wz = r[2] * sx + f[2] * 0.6;
        a.knock[2] += (wx * c + wz * s) * k;
        a.knock[3] += -(wx * s - wz * c) * k + (who.sw ? -who.sw.dy * 0.8 * e.p : 0);
      }
      if (e.t === "hard") this.sparks(...at, 10, 4, GOLD);
      else {
        this.sparks(...at, 3 + e.p * 20, 3 + e.p * 3, [4, 2.2, 1]);
        for (let i = 0; i < 3 + e.p * 9; i++) this.puff({ x: at[0], y: at[1], z: at[2], vx: (Math.random() - 0.5) * 3, vy: Math.random() * 2, vz: (Math.random() - 0.5) * 3, life: 0.5, s0: 0.05, s1: 0.2, r: 0.2, g: 0.07, b: 0.05, a: 0.7, fall: 5, drag: 2 });
      }
      this.glow(...at, 0.08 + e.p * 0.24, [5, 3, 1.5], 0.1);
      this.jolt(0.03 + e.p * e.p * 0.3);
    } else if (e.k === "block" || e.k === "guard") {
      this.sparks(...at, 14, 5, GOLD);
      this.glow(...at, 0.22, GOLD, 0.12);
      this.jolt(e.k === "guard" ? 0.3 * e.p : 0.1);
      if (e.t === "shield" && foe) this.actor(foe).knock[3] += 1.2;
    } else if (e.k === "parry" || e.k === "clash") {
      this.sparks(...at, 46, 8, WHITE, 0.7);
      this.glow(...at, 0.5, WHITE, 0.2);
      this.glow(...at, 1.3, [1.6, 0.9, 0.35], 0.32);
      this.jolt(0.42);
      this.bright([1, 0.86, 0.6, 0.16]);
    } else if (e.k === "evade") {
      // The blade goes by: a streak of light where it passed, the air it pushed, and sand that hangs.
      const r = rightOf(who.yaw),
        f = forward(who.yaw),
        sd = e.t === "left" ? -1 : 1;
      this.lately = e.t === "left" || e.t === "right" ? sd : 0;
      const p: V3 = [who.x - r[0] * 0.5 * sd + f[0] * 0.8, who.y + 1.45, who.z - r[2] * 0.5 * sd + f[2] * 0.8];
      this.sparks(...p, 18, 7, WHITE, 0.35);
      if (this.mine) this.glow(...p, 0.7, [1.5, 1.8, 2.2], 0.18);
      for (let i = 0; i < 16; i++) {
        const s = (Math.random() - 0.5) * 2.4;
        this.puff({ x: who.x + r[0] * s + f[0], y: who.y + 0.6 + Math.random() * 1.3, z: who.z + r[2] * s + f[2], vx: -f[0] * 5 - r[0] * sd * 3, vy: 0.25, vz: -f[2] * 5 - r[2] * sd * 3, life: 0.5, s0: 0.05, s1: 0.5, a: 0.18, drag: 3 });
      }
      this.dust(who.x, who.y + 0.08, who.z, 10, 0.6, 1.2, 0.4);
      if (this.mine) this.jolt(0.12);
    } else if (e.k === "break") {
      this.sparks(...at, 26, 6, [8, 3, 1]);
      this.jolt(0.35);
    } else if (e.k === "hurt") {
      if (this.mine) this.hurt = Math.min(1, this.hurt + 0.35 + e.p * 0.6);
      else this.dust(who.x, who.y + 1.2, who.z, 4, 0.3, 1.4, 0.35, 0.6);
      this.jolt(0.35 + e.p * 0.5, [0, -0.02, 0.05]);
    } else if (this.armed(e, v, who, foe, near, early)) {
      // Guns and gear: all of it is in armed().
    } else if (e.k === "impact") {
      const big = e.t === "crash" ? 5 : e.t === "bolt" ? 2 : 1;
      if (e.t === "blast") this.havoc.boom([e.x, e.y + 0.1, e.z], 1.9, { ground: true });
      else if (e.t === "crash") this.havoc.boom([e.x, e.y + 0.4, e.z], 4.5, { of: "ship", ground: true, soot: 1 });
      if (e.t === "blast")
        // The ground stands up, and comes down again.
        for (let i = 0; i < 26; i++) {
          const h = Math.random() * 6.283,
            q = Math.random() * 1.9;
          this.puff({ x: e.x + Math.cos(h) * q, y: e.y, z: e.z + Math.sin(h) * q, vx: Math.cos(h) * 1.6, vy: 5 + Math.random() * 5, vz: Math.sin(h) * 1.6, life: 1.1, s0: 0.25, s1: 1.1, a: 0.6, drag: 0.8, fall: 11 });
        }
      if (e.t === "hammer" || e.t === "noon") this.sparks(...at, e.t === "noon" ? 50 : 24, 9, GOLD, 0.7);
      if (e.t === "noon") this.glow(...at, 5, [9, 7, 3], 0.45), this.bright([1, 0.9, 0.65, 0.35]);
      if (e.t === "ring")
        for (let i = 0; i < 64; i++) {
          // The shock itself: a low wall of sand that runs out as far as the blow reaches.
          const h = (i / 64) * 6.283;
          this.puff({ x: e.x + Math.cos(h) * 0.6, y: e.y + 0.15, z: e.z + Math.sin(h) * 0.6, vx: Math.cos(h) * 15, vy: 1.6, vz: Math.sin(h) * 15, life: 0.62, s0: 0.35, s1: 1.1, a: 0.6, drag: 2.6, fall: 3 });
        }
      this.dust(...at, 14 * big, 0.8 * big * (0.6 + e.p), 3 + 2 * big, 0.55);
      if (e.t === "bolt" || e.t === "crash") {
        this.sparks(...at, 60, 14, [10, 4, 1.4], 0.9);
        this.glow(...at, 4, [10, 5, 2], 0.3);
      }
      this.jolt((e.p * (big > 1 ? 1.2 : 0.7)) / (1 + near / 9));
    } else if (e.k === "quake") this.jolt(e.p * 0.55);
    else if (e.k === "breach") {
      const big = e.t === "stalker" ? 1 : 14;
      for (let i = 0; i < (big > 1 ? 90 : 9); i++) {
        const h = Math.random() * 6.283,
          r0 = Math.random() * big * 0.9;
        this.puff({ x: e.x + Math.cos(h) * r0, y: e.y + Math.random() * big * 0.8, z: e.z + Math.sin(h) * r0, vx: Math.cos(h) * big * 0.75, vy: (0.6 + Math.random()) * big * 1.1, vz: Math.sin(h) * big * 0.75, life: big > 1 ? 4 + Math.random() * 3 : 1, s0: big * 0.35, s1: big * (0.9 + Math.random() * 0.8), a: 0.62, drag: 0.5, fall: big > 1 ? 8 : 6 });
      }
      this.jolt(big > 1 ? 1.2 / (1 + near / 260) : 0.05);
    } else if (e.k === "shot") {
      // A bolt: a bright thread for an instant, from the lens to whatever stopped it.
      const back = e.t === "back" && foe,
        to: V3 = back ? [foe.x, foe.y + 1.3, foe.z] : e.t === "ally" || e.t === "wall" ? add(at, scale3(forward(foe?.h ?? 0), 9)) : [who.x, who.y + 1.35, who.z];
      this.threads.push({ a: at, b: to, t: this.t, k: "bolt" });
      this.glow(...at, 0.2, [9, 4, 1.4], 0.12);
      this.sparks(...(back ? to : at), 10, 4, GOLD);
    } else if (e.k === "cue") {
      if (e.t === "chain") this.glow(e.x, e.y, e.z, 0.55, [1.6, 1.2, 0.7], 0.6), this.sparks(e.x, e.y, e.z, 5, 1.2, [3, 2.4, 1.6], 0.6);
      if (e.t === "tap") for (let i = 0; i < 5; i++) this.sparks(e.x, e.y, e.z, 2, 0.8, [0.7, 1.6, 1.9], 0.8);
    } else if (e.k === "banner") {
      this.dust(e.x, e.y - 5, e.z, 16, 0.9, 3, 0.45);
      if (e.t === "up") this.bright([1, 0.8, 0.5, 0.2]);
    } else if (e.k === "swear") {
      this.jolt(0.3);
      this.bright([1, 0.85, 0.6, 0.3]);
    } else if (e.k === "swallow") {
      this.dust(e.x, e.y + 4, e.z, 60, 16, 22, 0.6, 5);
      this.jolt(0.8);
    } else if (e.k === "cut") {
      this.cutAt[e.t ?? ""] = this.t;
      this.sparks(...at, 40, 6, WHITE, 0.7);
      this.dust(...at, 8, 0.6, 1.6, 0.4);
      this.jolt(0.3);
      if (e.t === "cut2") this.bright([1, 0.8, 0.5, 0.5]);
    } else if (e.k === "down" && foe) this.dust(e.x, foe.y + 0.1, e.z, 10, 0.7, 1.4, 0.4);
    else if (e.k === "land" || e.k === "step" || e.k === "dodge") {
      const y = who.y + 0.05;
      if (v.mission !== "horizon" || v.stage !== "run") this.dust(who.x, y, who.z, e.k === "land" ? 4 + e.p * 12 : e.k === "dodge" ? 8 : e.t === "sand" ? 2 : 0, e.k === "step" ? 0.22 : 0.5, e.k === "step" ? 0.5 + e.p : 1.7, 0.32, 0.9);
      if (e.k === "dodge" && (e.t === "slide" || e.t === "back") && ground(who.x, who.z, who.y + 0.3) < height(who.x, who.z) + 0.06) {
        // Two grooves where the feet went.
        const d = who.dodge;
        if (d) for (const s of [-0.12, 0.12]) this.tracks.scar(who.x + d.x * 1.2 - d.z * s, who.z + d.z * 1.2 + d.x * s, Math.atan2(d.x, -d.z), 2.6, 0.07, this.t);
      }
      if (e.k === "land") {
        this.jolt(e.p * 0.2);
        if (!e.w || e.w === v.seat) this.gait.land(e.p);
        if (e.p > 0.35 && who.y < height(who.x, who.z) + 0.1) {
          // Both feet at once: a ring of sand goes out and settles.
          this.tracks.scar(who.x, who.z, 0, 0.32 + e.p * 0.3, 0.2, this.t, true);
          for (let i = 0; i < 14 * this.thrown; i++) {
            const h = Math.random() * 6.283;
            this.puff({ x: who.x + Math.cos(h) * 0.3, y, z: who.z + Math.sin(h) * 0.3, vx: Math.cos(h) * 3, vy: 0.9 + Math.random(), vz: Math.sin(h) * 3, life: 0.7, s0: 0.12, s1: 0.7 + e.p, a: 0.35, drag: 3, fall: 3 });
          }
        }
      }
      if (e.k === "step" && e.t === "sand") {
        this.foot = -this.foot;
        // Facing the way they went, whichever way they were looking.
        const go = who === v && v.speed > 0.5 ? this.heading : who.yaw;
        this.tracks.print(who.x, who.z, go, this.foot, this.t);
        if (e.p > 0.7) this.kickUp(who.x, y, who.z, go, 5);
      }
      if (e.k === "step" && who === v) this.gait.beat();
    } else if (e.k === "wake" || e.k === "ready" || e.k === "charge") {
      this.bright([1, 0.7, 0.35, e.k === "wake" ? 0.4 : 0.07]);
      if (e.k === "wake") this.jolt(0.25);
    } else if (e.k === "ability") {
      if (e.t === "resonance") {
        for (let i = 0; i < 70; i++) {
          const h = (i / 70) * 6.283;
          this.puff({ x: who.x + Math.cos(h), y: who.y + 0.4 + Math.random() * 0.9, z: who.z + Math.sin(h), vx: Math.cos(h) * 17, vy: 0.8, vz: Math.sin(h) * 17, life: 0.8, s0: 0.4, s1: 1.7, a: 0.5, drag: 3.4 });
        }
        this.jolt(0.7);
        this.bright([1, 0.8, 0.5, 0.22]);
      } else if (e.t === "step") {
        this.dust(who.x, who.y + 0.5, who.z, 22, 0.8, 3, 0.4);
        this.bright([1, 0.75, 0.4, 0.2]);
      } else this.bright([1, 0.85, 0.6, 0.18]);
    } else if (e.k === "gate") {
      if (e.p > 0.5) this.bright([1, 0.75, 0.4, 0.09]);
    } else if (e.k === "anchor" || e.k === "drum") {
      this.jolt(0.25 * e.p);
      const f = forward(v.yaw);
      this.sparks(v.x + f[0], v.y + 0.9, v.z + f[2], e.k === "anchor" ? 34 : 0, 5, GOLD, 0.6);
      this.dust(v.x + f[0] * 1.2, v.y + 0.6, v.z + f[2] * 1.2, 7, 0.5, 1.6, 0.35);
    } else if (e.k === "boost") {
      this.jolt(0.2);
      this.bright([1, 0.6, 0.25, 0.1]);
    } else if (e.k === "whoosh" && foe && (e.t === "raw" || e.t === "heavy")) this.actor(foe).glint = e.t === "raw" ? 2 : 1;
    else if (e.k === "warn" && foe) this.actor(foe).glint = Math.max(1, this.actor(foe).glint);
    else if (e.k === "bolt" && !["open", "hunt", "burn"].includes(e.t ?? "")) this.glow(e.x, e.y, e.z, 1, [8, 2, 0.8], 0.4);
  }
  // ——— guns and gear ———
  /** Where the player's own eyes are, whatever the camera does. */
  private viewer: V3 = [0, 0, 0];
  /** Everything to do with guns, gear and what they break. True when the event was one of those. */
  private armed(e: SunEvent, v: SunView, who: SunView | FriendView, foe: FoeView | null, near: number, early: boolean): boolean {
    const at: V3 = [e.x, e.y, e.z],
      AMBER: V3 = [8, 3.8, 1.1],
      PALE: V3 = [6, 6.4, 6],
      WHITE: V3 = [10, 8, 5];
    const shove = (k: number) => {
      if (!foe) return;
      const a = this.actor(foe),
        f = forward(who.yaw),
        c = Math.cos(foe.h),
        s = Math.sin(foe.h);
      a.knock[2] += (f[0] * c + f[2] * s) * k;
      a.knock[3] += -(f[0] * s - f[2] * c) * k;
      a.flash = Math.max(a.flash, Math.min(1, 0.3 + k * 0.12));
    };
    /** Bits of glass or clay, thrown out and falling. */
    const bits = (n: number, speed: number, c: V3, size = 0.02) => {
      for (let i = 0; i < n; i++) {
        const u = Math.random() * 6.283,
          w = speed * (0.3 + Math.random());
        this.puff({ x: at[0], y: at[1], z: at[2], vx: Math.cos(u) * w, vy: (Math.random() * 1.5 - 0.3) * w, vz: Math.sin(u) * w, life: 0.6 + Math.random() * 0.7, s0: size * (0.6 + Math.random()), s1: size * 0.6, r: c[0], g: c[1], b: c[2], a: c[0] > 1 ? -0.9 : 0.95, drag: 0.8, fall: 11 });
      }
    };
    switch (e.k) {
      case "fire": {
        const [id, on] = (e.t ?? "glass").split(":") as [GunId, string | undefined],
          noon = id === "noon";
        if (this.mine) {
          if (!early) this.report(id, at);
        } else {
          const f = who as FriendView,
            from = add([f.x, f.y + TUNING.eye, f.z], qrot(viewRotation(f.yaw + f.off[0], f.pitch + f.off[1]), [0.16, -0.2, noon ? -1.2 : -0.72]));
          if (id === "helion") from.splice(0, 3, ...this.orris.front.muzzle(f.yaw, f.pitch, f.seat));
          this.threads.push({ a: from, b: at, t: this.t, k: id });
          this.glow(...from, id === "helion" ? 0.9 : noon ? 0.34 : 0.15, WHITE, 0.07);
          if (v.tod > 0.74) this.flare = { p: from, w: noon ? 6 : 3.4 };
        }
        if (on && id !== "helion") this.havoc.shot(v, this.mine ? this.eye : [(who as FriendView).x, (who as FriendView).y + TUNING.eye, (who as FriendView).z], at, noon ? 0.55 : id === "glass" ? 0.16 : 0.22, on);
        if (on === "sand") {
          this.dust(...at, noon ? 12 : 5, noon ? 0.55 : 0.3, noon ? 3 : 2, 0.5, 0.9);
          // The sand it struck is glass now, and still hot.
          this.puff({ x: at[0], y: at[1] + 0.03, z: at[2], life: noon ? 2.6 : 0.9, s0: noon ? 0.2 : 0.07, s1: noon ? 0.13 : 0.04, r: 5, g: 1.7, b: 0.35, a: -0.9, drag: 0 });
        } else if (on) {
          this.sparks(...at, noon ? 18 : 7, noon ? 6 : 4, AMBER);
          this.dust(...at, noon ? 5 : 2, 0.24, 1, 0.35, 0.7);
        }
        if (noon && on) this.glow(...at, 0.5, WHITE, 0.24);
        return true;
      }
      case "struck": {
        const noon = ("kit" in who ? who.kit.arm : who.arm) === "noon";
        if (e.t === "turned") {
          // Cut out of the air: the shot goes to pieces on steel.
          this.sparks(...at, 20, 7, AMBER, 0.6);
          this.glow(...at, 0.26, WHITE, 0.12);
          if (foe) this.actor(foe).glint = 0.4;
        } else if (e.t === "mirror") {
          this.sparks(...at, 26, 8, WHITE, 0.6);
          this.glow(...at, 0.9, WHITE, 0.22);
          this.bright([1, 0.95, 0.8, 0.2]);
        } else if (e.t === "crack") {
          bits(16, 3.4, PALE);
          this.glow(...at, 0.2, PALE, 0.1);
        } else if (e.t === "shatter") {
          bits(80, 5.5, PALE, 0.03);
          this.glow(...at, 1, WHITE, 0.24);
          this.jolt(0.16 / (1 + near / 12));
        } else if (e.t === "shield") {
          this.sparks(...at, noon ? 30 : 10, noon ? 7 : 4, AMBER);
          if (e.p > 0.9) this.glow(...at, 0.7, WHITE, 0.2);
          shove(e.p > 0.9 ? 5 : 0.8);
        } else if (e.t === "hard") this.sparks(...at, 12, 4, AMBER);
        else if (e.t === "mark") this.sparks(...at, 9, 4, WHITE);
        else {
          const big = e.t === "head" || e.t === "noon" || e.p > 0.7;
          this.sparks(...at, big ? 22 : 7, big ? 5 : 3.4, [5, 2.6, 1]);
          for (let i = 0; i < (big ? 9 : 4); i++) this.puff({ x: at[0], y: at[1], z: at[2], vx: (Math.random() - 0.5) * 3, vy: Math.random() * 2, vz: (Math.random() - 0.5) * 3, life: 0.5, s0: 0.045, s1: 0.18, r: 0.2, g: 0.07, b: 0.05, a: 0.7, fall: 5, drag: 2 });
          this.glow(...at, big ? 0.3 : 0.12, [6, 3.4, 1.4], 0.12);
          shove(e.t === "noon" ? 6.5 : big ? 3 : 1.3);
        }
        return true;
      }
      case "load":
        if (this.mine && e.p >= 1) this.hands.glint = 0.8;
        return true;
      case "throw":
        if (this.mine) this.hands.fling = 1;
        return true;
      case "empty":
      case "swap":
      case "sip":
        return true;
      case "pool":
        if (e.t === "sand")
          for (let i = 0; i < 46; i++) {
            const h = (i / 46) * 6.283,
              r = 0.4 + Math.random() * 2.8;
            this.puff({ x: at[0] + Math.cos(h) * r, y: at[1] + 0.1, z: at[2] + Math.sin(h) * r, vx: Math.cos(h) * 1.4, vy: 1.2 + Math.random() * 1.7, vz: Math.sin(h) * 1.4, life: 0.8 + Math.random() * 0.5, s0: 0.2, s1: 0.8, a: 0.55, drag: 2, fall: 4 });
          }
        else {
          this.sparks(...at, 26, 6, AMBER);
          for (let i = 0; i < 40; i++) {
            const h = (i / 40) * 6.283;
            this.puff({ x: at[0] + Math.cos(h) * 0.3, y: at[1] + 0.12, z: at[2] + Math.sin(h) * 0.3, vx: Math.cos(h) * 9, vy: 0.9, vz: Math.sin(h) * 9, life: 0.4, s0: 0.2, s1: 0.6, a: 0.5, drag: 3, fall: 2 });
          }
        }
        this.jolt(0.3 / (1 + near / 5));
        return true;
      case "mirage": {
        const n = e.t === "hit" ? 12 : 44;
        for (let i = 0; i < n; i++) {
          const h = Math.random() * 6.283,
            r = 0.12 + Math.random() * 0.24,
            warm = Math.random() < 0.6;
          this.puff({ x: at[0] + Math.cos(h) * r, y: at[1] + (Math.random() * 1.8 - 0.9), z: at[2] + Math.sin(h) * r, vx: Math.cos(h) * (e.t === "out" ? 1.6 : 0.4), vy: 0.6 + Math.random(), vz: Math.sin(h) * (e.t === "out" ? 1.6 : 0.4), life: 0.5 + Math.random() * 0.6, s0: 0.03, s1: 0.008, r: warm ? 5 : 1.4, g: warm ? 2.8 : 3.4, b: warm ? 1 : 3, a: -0.9, drag: 1 });
        }
        if (e.t !== "hit") this.dust(at[0], at[1] - 0.9, at[2], 10, 0.5, 1.4, 0.4);
        return true;
      }
      case "impact":
        if (e.t === "jar") {
          // A day's worth of light, let go at once.
          this.havoc.boom(at, 1.6, { ground: true, soot: 0.6 });
          this.blaze(...at, 2.9, [9, 4.6, 1.5], 0.3);
          this.blaze(...at, 1.2, [15, 12, 8], 0.18);
          this.sparks(...at, 90, 12, AMBER, 0.9);
          bits(40, 7, [7, 4, 1.4], 0.03);
          for (let i = 0; i < 52; i++) {
            const h = (i / 52) * 6.283;
            this.puff({ x: at[0] + Math.cos(h) * 0.5, y: at[1] - 0.4, z: at[2] + Math.sin(h) * 0.5, vx: Math.cos(h) * 13, vy: 1.4, vz: Math.sin(h) * 13, life: 0.6, s0: 0.35, s1: 1.2, a: 0.55, drag: 3, fall: 3 });
          }
          this.dust(...at, 12, 1, 4, 0.5, 2);
          this.jolt(0.95 / (1 + near / 7));
          this.bright([1, 0.9, 0.62, 0.42 / (1 + (near / 14) ** 2)]);
          if (v.tod > 0.74) this.flare = { p: at, w: 14 };
          return true;
        }
        if (e.t === "lens") {
          // A third of the tower's eye, all the way down.
          this.blaze(...at, 7, [10, 5.4, 2], 0.4);
          this.sparks(...at, 90, 15, AMBER, 1.6);
          for (let i = 0; i < 90; i++) this.puff({ x: at[0] + (Math.random() - 0.5) * 2, y: at[1] + (Math.random() - 0.5) * 2, z: at[2] + 1.5, vx: (Math.random() - 0.5) * 8, vy: Math.random() * 5, vz: 2 + Math.random() * 7, life: 1.4 + Math.random() * 1.2, s0: 0.05 + Math.random() * 0.09, s1: 0.03, r: 5, g: 3, b: 1.1, a: -0.6, drag: 0.25, fall: 9.8, stretch: 0.03 });
          this.bright([1, 0.88, 0.6, 0.3]);
          this.jolt(0.35);
          return true;
        }
        if (e.t === "mirror") {
          this.dust(...at, 16, 1.4, 3, 0.5, 2);
          this.blaze(...at, 3.4, [8, 6, 3.4], 0.35);
          this.jolt(0.25);
          return true;
        }
        if (e.t !== "eye") return false;
        this.glow(...at, 6, [12, 6, 2], 0.4);
        this.sparks(...at, 70, 26, AMBER, 1.1);
        this.dust(...at, 14, 3, 6, 0.5, 3);
        return true;
      case "cut": {
        if (e.t?.startsWith("mir")) {
          // A whole mirror goes, in pieces as long as an arm.
          this.cutAt[e.t] = this.t;
          for (let i = 0; i < 80; i++) this.puff({ x: at[0] + (Math.random() - 0.5) * 4.6, y: at[1] + (Math.random() - 0.5) * 2.8, z: at[2] + (Math.random() - 0.5) * 1.2, vx: (Math.random() - 0.5) * 4, vy: Math.random() * 3, vz: (Math.random() - 0.5) * 4, life: 0.8 + Math.random() * 0.8, s0: 0.03 + Math.random() * 0.1, s1: 0.03, r: 2.2, g: 2, b: 1.7, a: -0.4, drag: 0.3, fall: 9.8, stretch: 0.02 });
          this.dust(...at, 10, 0.8, 2, 0.4, 1.6);
          this.jolt(0.25 / (1 + near / 8));
          return true;
        }
        const glass = e.t?.startsWith("disc"),
          clay = e.t?.startsWith("jug");
        if (!glass && !clay) return false;
        this.cutAt[e.t!] = this.t;
        if (glass) bits(46, 4.4, [7, 4, 1.4], 0.035);
        else {
          bits(34, 3.8, [0.42, 0.2, 0.12], 0.06);
          // The water in it, shining for a moment.
          bits(22, 3, [2.4, 2.8, 2.8], 0.02);
        }
        this.glow(...at, 0.5, glass ? AMBER : PALE, 0.16);
        return true;
      }
      default:
        return false;
    }
  }
  /** The player's gun goes off on this page, before the server has said so: flash, kick, and a thread to where it points. */
  shoot(id: GunId) {
    const v = this.view;
    if (!v) return;
    const d = aimDir(this.yaw, this.pitch, v.kit.off),
      from = this.viewer;
    this.report(id, add(from, scale3(d, this.sees(v, from, d, GUN[id].range))));
  }
  /** How far a line goes before the world or somebody stops it. */
  private sees(v: SunView, from: V3, d: V3, range: number) {
    let far = castWorld(from, d, range, goneFrom(v)).d;
    for (const f of v.foes) {
      if (f.s === "dead" || f.s === "under") continue;
      const c = sub([f.x, f.y + 1.1, f.z], from),
        along = dot(c, d);
      if (along <= 0 || along > far) continue;
      const off = sub(c, scale3(d, along));
      if (Math.hypot(off[0], off[2]) < 0.4 && Math.abs(off[1]) < 0.9) far = along;
    }
    return far;
  }
  private report(id: GunId, to: V3) {
    const noon = id === "noon",
      from = this.muzzle(),
      f = norm(sub(to, from));
    if (id === "helion") {
      // One barrel, then the other: it goes back on its slide, and two cases come out over your shoulder.
      this.orris.front.fired((p) => this.puff(p), from);
      this.threads.push({ a: from, b: to, t: this.t, k: id });
      this.glow(...from, 1.1, [10, 7, 3.4], 0.05);
      this.jolt(0.05);
      this.flare = { p: from, w: 5 };
      return;
    }
    this.hands.fire(id);
    this.threads.push({ a: from, b: to, t: this.t, k: id, own: true });
    this.glow(...from, noon ? 0.3 : 0.1, [10, 7, 3.4], noon ? 0.11 : 0.05);
    this.jolt(noon ? 0.13 : 0.035);
    if ((this.view?.tod ?? 0) > 0.74) this.flare = { p: from, w: noon ? 7 : 3.6 };
    const low = this.lean;
    if (noon) {
      this.bright([1, 0.92, 0.7, 0.12]);
      // Dust all along the line, lit and drifting.
      const l = Math.min(60, Math.hypot(...sub(to, from)));
      for (let i = 0; i < (low ? 8 : 30); i++) {
        const p = add(from, scale3(f, 1 + Math.random() * l));
        this.puff({ x: p[0], y: p[1], z: p[2], vx: (Math.random() - 0.4) * 0.5, vy: Math.random() * 0.4, vz: (Math.random() - 0.4) * 0.5, life: 0.5 + Math.random() * 0.9, s0: 0.014, s1: 0.004, r: 7, g: 4.4, b: 1.8, a: -0.9, drag: 1 });
      }
    } else {
      this.sparks(...from, low ? 2 : 4, 2, [8, 4, 1.2], 0.2);
      for (let i = 0; i < (low ? 1 : 3); i++) this.puff({ x: from[0], y: from[1], z: from[2], vx: f[0] * (3 + Math.random() * 4), vy: f[1] * 4 + 0.3, vz: f[2] * (3 + Math.random() * 4), life: 0.35 + Math.random() * 0.3, s0: 0.03, s1: 0.22, a: 0.3, drag: 5 });
    }
  }
  /** The mouth of the player's gun in the world: hands are drawn through a lens of their own, so it is moved to where it is seen. */
  private muzzle(): V3 {
    if (this.view?.kit.arm === "helion") return this.orris.front.muzzle(this.yaw, this.pitch, this.view.seat);
    if (this.base3) return add(this.viewer, qrot(viewRotation(this.yaw, this.pitch), [0.17, -0.25, -0.8]));
    const p = this.tip ?? [0.1, -0.15, -0.8],
      k = Math.tan((this.fovNow * RAD) / 2) / Math.tan((55 * RAD) / 2);
    return add(this.eye, qrot(this.viewQ, [p[0] * k, p[1] * k, p[2]]));
  }
  /** Where a shot would go, on the screen (0..1), and how much of its height one radian covers there. */
  aimAt(v: SunView): { x: number; y: number; per: number } | null {
    if (!isGun(v.kit.arm)) return null;
    const d = aimDir(this.yaw, this.pitch, v.kit.off);
    // From behind the shoulder the line starts beside the camera: show where it ends.
    const p = this.base3 ? add(this.viewer, scale3(d, Math.min(140, this.sees(v, this.viewer, d, 140)))) : add(this.eye, scale3(d, 60));
    const s = this.project(...p);
    return s && { x: s.x, y: s.y, per: 0.5 / Math.tan((this.fovNow * RAD) / 2) };
  }
  /** What has been thrown, what it did to the ground, and what there is to shoot at. */
  private gear(items: Item[], a: SunView, b: SunView, k: number, v: SunView, dt: number) {
    const close = (x: number, z: number, d: number) => Math.hypot(x - this.eye[0], z - this.eye[2]) < d;
    const pair = (mesh: string, q: Q4, p: V3, whole: boolean, o: Partial<Item> = {}) => {
      const m = new Float32Array(32);
      matrix(m, 0, q, p);
      matrix(m, 1, q, p, whole ? 1 : 0);
      items.push({ mesh: this.mesh(mesh), bones: m, ...o });
    };
    for (const s of b.stones) {
      const o = a.stones.find((q) => q.id === s.id),
        p: V3 = o ? mix3([o.x, o.y, o.z], [s.x, s.y, s.z], k) : [s.x, s.y, s.z],
        c: V3 = s.k === "sink" ? [6, 2.6, 0.8] : [1.8, 3.8, 3.4];
      items.push({ mesh: this.mesh(s.k === "sink" ? "sinkstone" : "seed"), bones: single(tumble(this.t, s.id), this.rel(...p), 1.3), glow: 1.6 });
      this.puff({ x: p[0], y: p[1], z: p[2], life: 0.34, s0: 0.05, s1: 0.012, r: c[0], g: c[1], b: c[2], a: -0.7, drag: 0 });
    }
    for (const p of b.pools)
      if (Math.random() < dt * 30 * Math.min(1, p.f * 4)) {
        const h = Math.random() * 6.283,
          r = 0.6 + Math.random() * 2.6;
        this.puff({ x: p.x + Math.cos(h) * r, y: p.y + 0.06, z: p.z + Math.sin(h) * r, vx: -Math.cos(h) * 0.7, vy: 0.5, vz: -Math.sin(h) * 0.7, life: 0.9, s0: 0.12, s1: 0.45, a: 0.35, drag: 1 });
      }
    for (const m of b.mirages) {
      // You, made of heat: it never quite holds together.
      const old = 1 - m.f,
        thin = 0.24 + 0.09 * Math.sin(this.t * 8.3 + m.id) + 0.05 * Math.sin(this.t * 21) + 0.55 * smooth(0.12, 0, m.f) + 0.5 * smooth(0.035, 0, old);
      this.person(items, m.seat ? "blade" + m.seat : "ren", m.x + 0.012 * Math.sin(this.t * 13), m.y, m.z, m.h, { hand: { p: add([0, 1.56, 0], REST), q: NEUTRAL }, two: true, stance: 0.8, crouch: 0.04, cape: [0.3 + 0.1 * Math.sin(this.t * 2), 0.55 + 0.2 * Math.sin(this.t * 2.6)] }, { gone: thin, flash: [0.95, 0.44, 0.13, 0.62], glow: 1.4, shadow: false });
      if (Math.random() < dt * 34) this.puff({ x: m.x + (Math.random() - 0.5) * 0.6, y: m.y + Math.random() * 1.7, z: m.z + (Math.random() - 0.5) * 0.6, vy: 0.9, life: 0.7, s0: 0.022, s1: 0.006, r: 5, g: 2.9, b: 1.1, a: -0.8, drag: 0.4 });
    }
    for (const j of jarsSet(v.mission, v.props)) {
      if (!close(j.x, j.z, 460)) continue;
      const broken = !!v.props[j.id];
      items.push({ mesh: this.mesh(broken ? "jarBroken" : "jar"), bones: single(ry(j.x * 1.7), this.rel(j.x, j.y - 0.03, j.z)), sand: broken ? 0.4 : 0.12, glow: 1 + 0.12 * Math.sin(this.t * 2.2 + j.z) });
      if (!broken) this.puff({ x: j.x, y: j.y + 0.52, z: j.z, life: 0.05, s0: 0.62, s1: 0.62, r: 1.3, g: 0.66, b: 0.2, a: v.tod > 0.74 ? -0.75 : -0.4, drag: 0 });
    }
    if (v.mission === "training")
      DISCS.forEach((_, i) => {
        const p = discAt(i);
        if (close(p[0], p[2], 200)) pair("disc", qmul(ry(-Math.atan2(YARD.x - p[0], -(YARD.z - p[2]))), rz(0.03 * Math.sin(this.t * 1.1 + i))), this.rel(...p), !v.props["disc" + i]);
      });
    if (v.mission === "horizon" && v.stage === "arrive" && v.props.noon) JUGS.forEach((p, i) => pair("jug", ry(i * 2), this.rel(...p), !v.props["jug" + i]));
  }
  /** Lines and stains in the world: footprints, soft ground, shots, the path of a throw. */
  private lines(b: SunView, v: SunView): Float32Array {
    const s = new Strips(this.eye, 1.5),
      prints = this.prints();
    for (const p of b.pools) if (Math.hypot(p.x - this.eye[0], p.z - this.eye[2]) < 90) s.pool([p.x, p.y, p.z], p.f, this.t, height);
    this.field.strips(s, { eye: this.eye, t: this.t, age: (id) => this.cutAge(v, id) }, v);
    if (this.opt.warn > 0)
      for (const f of b.foes)
        if (f.area && f.tell !== undefined && (f.tell === 2 || this.opt.warn > 1) && (f.s === "wind" || f.s === "strike") && Math.hypot(f.x - this.eye[0], f.z - this.eye[2]) < 40) s.reachOf([f.x, f.y, f.z], f.area, f.h, f.wide ?? 3.2, f.s === "strike" ? 1 : f.f, tellLight(this.opt.palette, f.tell, 1.9), (x, z) => ground(x, z, f.y + 0.6));
    // Marked ground is drawn whatever the settings say: it is the only warning there is.
    for (const q of b.blasts) if (Math.hypot(q.x - this.eye[0], q.z - this.eye[2]) < 60) s.reachOf([q.x, q.y, q.z], q.r, 0, 3.2, q.f, tellLight(this.opt.palette, 2, 2.2), (x, z) => ground(x, z, q.y + 0.6));
    this.threads = this.threads.filter((q) => this.t - q.t < LASTS[q.k]);
    for (const q of this.threads) {
      if (q.own && this.hands.shown === q.k) q.a = this.muzzle();
      s.thread(q, this.t);
    }
    if (this.arc && v.kit.gear && v.kit.left > 0 && !v.sled) {
      const path = arcOf(this.viewer, this.yaw + v.kit.off[0], this.pitch + v.kit.off[1], ground),
        y = path[path.length - 1]?.[1] ?? 0;
      s.arc(path, GEAR[v.kit.gear].most > 1 ? POOL.r : 0.5, this.t, (x, z) => ground(x, z, y + 0.5));
    }
    if (!s.out.length) return prints;
    const all = new Float32Array(prints.length + s.out.length);
    all.set(prints);
    all.set(s.out, prints.length);
    return all;
  }
  private actor(f: { id: number; x: number; z: number }): Actor {
    let a = this.actors.get(f.id);
    if (!a) this.actors.set(f.id, (a = { phase: Math.random() * 6, pace: 0, go: [0, -1], x: f.x, z: f.z, q: NEUTRAL, p: [0.17, 1.2, -0.4], cape: [0.1, 0.12], capeV: 0, flash: 0, glint: 0, seen: 0, knock: [0, 0, 0, 0], heavy: 0 }));
    return a;
  }
  // ——— one frame ———
  frame(now = performance.now()) {
    if (this.lost) return;
    const gap = this.last ? now - this.last : 16;
    const dt = this.still ? 1e-5 : clamp(gap / 1000, 0.001, 0.1) * (this.reel ? (this.reel.playing ? this.reel.speed : 0.0001) : 1);
    this.last = now;
    this.t += dt;
    if (gap < 250) {
      this.ms += (gap - this.ms) * 0.06;
      this.fps = 1000 / this.ms;
      this.times.push(gap);
      if (this.times.length > 1200) this.times.shift();
    }
    this.size(gap);
    this.gfx.count.calls = this.gfx.count.tris = 0;
    // Never nearer than one of the server's pictures and a little: closer, there is at times nothing to move towards.
    const wait = this.clock.time(now, dt) + Math.min(0, this.clock.delay - 21);
    this.playAt = lean(this.playAt, wait, gap);
    let br = this.clock.bracket(this.playAt),
      v = this.view;
    if (this.reel) {
      const r = this.roll2(dt);
      if (r) (br = { ...r, ahead: 0 }), (v = r.b);
    } else if (this.still) {
      if (br) this.held ??= br;
      br = this.held;
      if (br) v = br.b;
    } else this.held = null;
    const f = this.menu || !br || !v ? this.menuFrame(dt) : this.playFrame(br.a, br.b, br.k, v, dt);
    this.specks(f.items);
    this.gfx.clock = this.t;
    this.gfx.frame = f;
    this.windNow = f.wind;
    const light: Lighting = { sunDir: f.look.sunA, sunColor: [0, 0, 0], skyAmb: [0, 0, 0], groundAmb: [0, 0, 0], spots: [], sky: [0, 0, 0], fogNear: 1, fogFar: 2, exposure: f.look.exposure * this.tone.exposure, bloom: 0.055 } as unknown as Lighting;
    const draw: ViewDraw = { rect: [0, 0, ...this.drawnAt], vp: f.vp, eye: [0, 0, 0], dynamic: NONE, fx: NONE } as unknown as ViewDraw;
    if (this.gfx.q.aa) {
      // Drawn part of a pixel aside, somewhere else each time: together the frames hold more than any one of them.
      const k = this.gfx.resolve.aim(f.vp, f.handVP, f.invVP, f.eye, ...this.drawnAt, f.carry ?? (v?.sled ? { r: 2.6, q: [0, 0, 0, 1] } : null));
      f.vp = k.vp, f.handVP = k.hand, f.invVP = k.inv;
    }
    this.gfx.timer.begin();
    this.r.frame(...this.drawnAt, light, [draw], { rgbSplit: 0, speedLines: 0, flash: 0, vignette: 0.28, focus: [0.5, 0.5] }, this.t);
    this.gfx.timer.end();
  }
  /** The next moment of a replay: its two snapshots, with what happened between them happening again. */
  private roll2(dt: number): { a: SunView; b: SunView; k: number } | null {
    const r = this.reel!,
      f = this.film;
    if (f.length < 2) return null;
    if (r.playing) r.at += dt * 1000;
    if (r.at >= r.to) r.at = r.from;
    let i = f.findIndex((o) => o.st > r.at);
    if (i < 1) i = i === 0 ? 1 : f.length - 1;
    const a = f[i - 1],
      b = f[i];
    if (r.at < this.reelEvent) this.motes.clear();
    for (const e of b.s.events) {
      const at = b.st - (b.s.time - e.at) * 1000;
      if (at > this.reelEvent && at <= r.at && r.at - at < 400 && r.playing) this.happen(e, b.s, false);
    }
    this.reelEvent = r.at;
    return { a: a.s, b: b.s, k: clamp((r.at - a.st) / Math.max(1, b.st - a.st), 0, 1) };
  }
  startReel(): boolean {
    const f = this.film;
    if (f.length < 40) return false;
    this.actors.clear();
    this.trail = [];
    this.motes.clear();
    this.reel = { from: f[0].st, to: f[f.length - 1].st, at: Math.max(f[0].st, f[f.length - 1].st - 12000), speed: 1, angle: "side", playing: true };
    this.reelEvent = this.reel.at;
    return true;
  }
  stopReel() {
    this.reel = null;
    this.actors.clear();
    this.trail = [];
    this.motes.clear();
  }
  /** The display's beat, seen at every refresh. Answers whether this one should be drawn. */
  due(now: number) {
    if (this.beatAt) this.governor.beat(now - this.beatAt);
    this.beatAt = now;
    return this.governor.due(now);
  }
  private beatAt = 0;
  /** How long ago the phone's newest pose came, ms, or null without one. */
  get handAge() {
    const a = this.hand1 ? performance.now() - this.hand1.at : null;
    return a !== null && a < 5000 ? a : null;
  }
  /** Milliseconds of the page's own work in the last picture (all of it: set by the page). */
  work = 0;
  private size(gap: number) {
    if (!document.hidden && !this.still && this.governor.frame(gap, this.work, this.gfx.timer.ms, this.flex.share)) this.applyLook();
    this.thrown = this.opt.sand * this.gfx.q.sand;
    const box = [this.gfx.q, this.canvas.clientWidth || 1, this.canvas.clientHeight || 1, devicePixelRatio || 1] as const,
      [w, h] = canvasPixels(...box),
      world = pixels(...box);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.w = w;
    this.h = h;
    this.whole = world;
    const quick = this.look0.auto && this.look0.autoScale && !document.hidden,
      s = quick && !this.still ? this.flex.frame(gap, this.gfx.timer.last, this.governor.want(), this.governor.level >= 6 ? undefined : Flex.SHARP) : quick ? this.flex.share : 1;
    this.drawnAt = s === 1 ? world : [Math.round((world[0] * s) / 8) * 8, Math.round((world[1] * s) / 8) * 8];
    this.gfx.hooks.out = [w, h];
  }
  private camera(eye: V3, view: Q4, fov: number) {
    const c = this.lens(view, fov);
    this.eye = eye;
    this.vp = c.vp;
    return c;
  }
  /** What a view through a lens comes to, from the eye. */
  private lens(view: Q4, fov: number) {
    const a = this.w / this.h,
      t = 1 / Math.tan((fov * RAD) / 2);
    const R = matOf(qinv(view));
    const proj = (t2: number, n: number, far: number) => [t2 / a, 0, 0, 0, 0, t2, 0, 0, 0, 0, -(far + n) / (far - n), -1, 0, 0, (-2 * far * n) / (far - n), 0];
    const vp = mul4(proj(t, 0.16, 14000), R);
    const hand = mul4(proj(1 / Math.tan((55 * RAD) / 2), 0.03, 12), R);
    // Inverse for the sky: only directions matter.
    const inv = mul4(matOf(view), [a / t, 0, 0, 0, 0, 1 / t, 0, 0, 0, 0, 0, 0, 0, 0, -1, 1]);
    return { vp, handVP: hand, invVP: inv };
  }
  /** World point to screen fractions (0..1, from the top left), or null when behind. */
  project(x: number, y: number, z: number): { x: number; y: number; d: number } | null {
    const m = this.vp,
      a = x - this.eye[0],
      b = y - this.eye[1],
      c = z - this.eye[2];
    const w = m[3] * a + m[7] * b + m[11] * c + m[15];
    if (!(w > 0.05)) return null;
    return { x: (m[0] * a + m[4] * b + m[8] * c + m[12]) / w / 2 + 0.5, y: 0.5 - (m[1] * a + m[5] * b + m[9] * c + m[13]) / w / 2, d: Math.hypot(a, b, c) };
  }
  private rel(x: number, y: number, z: number): V3 {
    return [x - this.eye[0], y - this.eye[1], z - this.eye[2]];
  }
  /** Skip what can neither be seen nor throw a shadow into view. */
  private seen(p: V3, r: number, max: number, fwd: V3) {
    const d = Math.hypot(...p);
    if (d - r > max) return false;
    if (d < 70 + r) return true;
    const along = dot(p, fwd);
    return along > -r && Math.sqrt(Math.max(0, d * d - along * along)) < along * 1.55 + r * 1.9;
  }
  private world(items: Item[], v: SunView | null, fwd: V3) {
    const away = !!v && AWAY.has(v.mission);
    for (const p of this.props) {
      if (away && !p.when) continue;
      if (v ? p.when && !p.when(v) : !!p.when) continue;
      const max = (p.max ?? 1500) * this.gfx.q.draw;
      if (Math.abs(p.x - this.eye[0]) > max + p.r || Math.abs(p.z - this.eye[2]) > max + p.r) continue;
      const y = p.y ?? (p.y = height(p.x, p.z) + (p.lift ?? 0));
      const at = this.rel(p.x, y, p.z);
      if (!this.seen(at, p.r, max, fwd)) continue;
      items.push({ mesh: this.mesh(p.mesh), bones: single(p.q ?? QI, at, p.s ?? 1), sand: p.sand ?? 0, far: p.far });
    }
    // Scrub and small stones, the same ones every visit, only near the eye.
    if (this.eye[1] < 400 && !away && this.gfx.q.detail > 0) {
      const C = 13,
        cx = Math.floor(this.eye[0] / C),
        cz = Math.floor(this.eye[2] / C);
      for (let i = -5; i <= 5; i++)
        for (let j = -5; j <= 5; j++) {
          const id = (cx + i) * 7919 + (cz + j) * 104729;
          if (rnd(id, 3) > 0.2) continue;
          const x = (cx + i + rnd(id, 4)) * C,
            z = (cz + j + rnd(id, 5)) * C;
          const y = height(x, z);
          if (ground(x, z, y + 9) > y + 0.02 || Math.abs(height(x + 0.5, z) - height(x - 0.5, z)) > 0.42) continue;
          const at = this.rel(x, y, z);
          if (!this.seen(at, 1, 70, fwd)) continue;
          const stone = rnd(id, 6) < 0.35;
          items.push({ mesh: this.mesh(stone ? "rock:" + (3 + (Math.abs(id) % 4)) : "scrub"), bones: single(ry(rnd(id, 7) * 6), at, stone ? 0.12 + rnd(id, 8) * 0.2 : 0.8 + rnd(id, 8) * 0.8), sand: stone ? 0.5 : 0, shadow: Math.hypot(...at) < 30 });
        }
    }
  }
  /** Somebody's model at so many metres: every button up close, the same person in fewer faces from further off, and for shadows and reflections. */
  private figure(name: string, d: number): { mesh: Mesh; low?: Mesh } {
    if (!/^(person|trooper):/.test(name)) return { mesh: this.mesh(name) };
    const low = this.mesh("mid:" + name);
    return { mesh: d > NEARBY * (/executioner|marshal|furnace|sovereign/.test(name) ? 2 : 1) ? low : this.mesh(name), low };
  }
  private person(items: Item[], style: string, x: number, y: number, z: number, h: number, o: Partial<Body> = {}, extra: Partial<Item> = {}, arm: ArmId = "blade"): Float32Array {
    const wind = Math.sin(this.t * 0.9 + x) * 0.05 + Math.sin(this.t * 2.3 + z) * 0.025;
    const b: Body = { ...restBody(), p: this.rel(x, y, z), h, time: this.t + x, cape: [0.12 + wind, 0.2 + wind * 1.8], ...o };
    const bones = poseBody(b);
    if (!this.menu && !this.view?.ride && !this.view?.sled && Math.abs(y - ground(x, z, y + 0.5)) < 0.3) this.stood.push(x, y, z, 0.62);
    // Close enough to count their buttons, or the same person made of fewer faces: also for shadows and reflections.
    items.push({ ...this.figure((FIGHTS.test(style) ? "trooper:" : "person:") + style + (isGun(arm) ? ":bare" : ""), this.menu ? 0 : Math.hypot(b.p[0], b.p[1], b.p[2])), bones, sand: 0.12, ...extra });
    if (this.tool && this.tool < 3 && style.endsWith(":bare") && !isGun(arm)) items.push({ mesh: this.mesh(this.tool === 1 ? "hookcutter" : "baton"), bones: bones.slice(BONE.weapon * 16, BONE.weapon * 16 + 16), ...extra });
    // The twin gun stands on its own mounting: nobody holds it.
    if (isGun(arm) && arm !== "helion") items.push({ mesh: this.mesh(arm === "glass" ? "sandglass" : "longnoon"), bones: gunOn(arm, bones.subarray(BONE.weapon * 16, BONE.weapon * 16 + 16)), ...extra, glow: extra.glow ?? 1 });
    return bones;
  }
  private base(look: Look, yaw: number, pitch: number, fov: number): Omit<Frame, "vp" | "handVP" | "invVP" | "items"> {
    return {
      eye: this.eye, look, puffs: this.motes.data, puffCount: 0, trail: NONE, marks: NONE, wind: 0.42, storm: [-0.6, -0.8, 0.055, 0.45], bumps: NONE, terrain: true, soil: [0, 0, 0, 0],
      grade: { sight: this.sharp, hurt: this.hurt, fade: 0, bars: 0, warm: 0, move: [0, 0], heat: this.gfx.q.air ? 0.75 : 0, horizon: 0.5 - Math.tan(pitch) / Math.tan((fov * RAD) / 2) / 2, grain: 0.002, sat: 1.04, blade: this.seg, flash: this.flash },
    };
  }
  // ——— the opening ———
  private menuFrame(dt: number): Frame {
    const c = this.crest,
      look = lookAt(0.7);
    look.sunA = skyDir(257, 6.2);
    look.sunB = skyDir(278, 3.1);
    // A slow drift behind the figure's shoulder.
    const s = Math.sin(this.t * 0.045),
      yaw = c.h + 0.1 * s - 0.02,
      back = 6.4 + 0.5 * Math.sin(this.t * 0.031);
    const f = forward(yaw),
      r = rightOf(yaw);
    const ex = c.x - f[0] * back - r[0] * 2.3,
      ez = c.z - f[2] * back - r[2] * 2.3;
    const eye: V3 = [ex, Math.max(height(ex, ez) + 0.8, c.y + 1.25 + 0.12 * Math.sin(this.t * 0.05)), ez];
    const pitch = 0.035;
    this.yaw = yaw;
    this.pitch = pitch;
    this.viewQ = viewRotation(yaw, pitch);
    const cam = this.camera(eye, this.viewQ, 46);
    const items: Item[] = [];
    const fwd = forward(yaw);
    this.world(items, null, fwd);
    const gust = 0.5 + 0.35 * Math.sin(this.t * 0.7) + 0.25 * Math.sin(this.t * 1.9 + 1);
    this.person(items, "ren", c.x, c.y - 0.03, c.z, c.h + 0.12, { stance: 0.8, cape: [0.35 + 0.22 * gust, 0.75 + 0.5 * gust], lean: 0.03, hand: { p: [0.27, 0.93, 0.02], q: qmul(rx(-2.55), rz(-0.1)) }, turn: 0.12 * Math.sin(this.t * 0.11) });
    // A Throne warship crosses, low and enormous.
    const k = ((this.t * 0.0042 + 0.6) % 1) * 2 - 1;
    const sx = c.x + f[0] * 1500 + r[0] * k * 1500,
      sz = c.z + f[2] * 1500 + r[2] * k * 1500;
    items.push({ mesh: this.mesh("warship"), bones: single(qmul(ry(-(yaw + Math.PI / 2)), rz(0.03)), this.rel(sx, c.y + 262, sz), 1.25), shadow: false });
    // Far off, something swims under the dunes.
    const spine = new Float32Array(17 * 3),
      bumps = new Float32Array(17 * 4);
    for (let i = 0; i < 17; i++) {
      const q = -140 + this.t * 5.5 - i * 14.4,
        x = c.x + f[0] * 520 + r[0] * q + f[0] * 30 * Math.sin(q / 70),
        z = c.z + f[2] * 520 + r[2] * q + f[2] * 30 * Math.sin(q / 70);
      const g = height(x, z),
        y = g - 4.2 + 3 * Math.sin(q / 26);
      spine.set(this.rel(x, y, z), i * 3);
      bumps.set([x - eye[0], z - eye[2], clamp(6 + (y - g), 0, 3), 15], i * 4);
      if (Math.random() < 0.05) this.puff({ x, y: g + 2, z, vy: 1.5, life: 5, s0: 5, s1: 14, a: 0.22, drag: 0.4 });
    }
    items.push({ mesh: this.mesh("sahrakai"), bones: single(QI, [0, 0, 0]), spine, sand: 0.5, gape: 0.62 + 0.2 * Math.sin(this.t * 0.4) });
    if (this.calib && this.view) this.katana(items, { ...this.view, speed: 0, sled: null, cinema: true, stage: "", bp: REST }, viewRotation(yaw, pitch), dt, false, false);
    this.ambient(dt, eye, yaw, 0.75);
    const b = this.base(look, yaw, pitch, 46);
    const count = this.stepPuffs(dt, fwd);
    this.sharp = this.hurt = 0;
    return { ...b, ...cam, eye, items, puffCount: count, wind: 0.8, bumps, storm: [f[0] * 0.8 - r[0] * 0.6, f[2] * 0.8 - r[2] * 0.6, 0.035, 0.5], grade: { ...b.grade, fade: smooth(1.6, 0, this.t), flash: [0, 0, 0, 0], horizon: 0.46 } };
  }
  // ——— the game ———
  /** The server's moment on show: the clock's, without its little steps. */
  private playAt = 0;
  private lead: V3 = [0, 0, 0];
  /** What this page's own keys ask of the feet, and how long the server's answer takes (ms). Set by the page. */
  feet: { mv: [number, number]; sprint: boolean; guard: boolean; lag: number } = { mv: [0, 0], sprint: false, guard: false, lag: 0 };
  private steps = new Steps();
  /** Walking by this page's keys, ahead of the server's answer. */
  private stepped(v: SunView, dt: number, same: boolean, still: boolean, base: readonly [number, number]): readonly [number, number] {
    const f = this.feet,
      c = this.clock.snaps,
      n = c.length;
    if (!same || still || n < 4) return this.steps.clear(), base;
    const w = Math.hypot(...f.mv),
      k = w > 1 ? 1 / w : 1,
      a = forward(this.yaw),
      r = rightOf(this.yaw),
      mx = (a[0] * f.mv[1] + r[0] * f.mv[0]) * k,
      mz = (a[2] * f.mv[1] + r[2] * f.mv[0]) * k,
      p = c[n - 1].s,
      plain = !v.dodge && !v.choice && !v.cinema && !v.pose && v.mission !== "moon" && !v.foes.some((o) => o.s === "strike" && Math.hypot(o.x - p.x, o.z - p.z) < 1.1) && p.y - height(p.x, p.z) > -0.3;
    const gun = isGun(v.kit.arm) ? v.kit.arm : null;
    let top = (f.sprint && w > 0.3 && !f.guard && v.sta > 1 && !v.kit.drink ? TUNING.sprint : TUNING.walk) * (f.guard && !gun ? 0.55 : v.sw ? 0.7 : 1);
    if (gun) top *= 1 - (1 - GUN[gun].walk) * v.kit.aim;
    if (v.kit.drink) top *= 0.55;
    if (w > 0.1) {
      const rise = height(p.x + mx * 0.8, p.z + mz * 0.8) - height(p.x, p.z);
      if (p.y - height(p.x, p.z) < 0.15) top *= clamp(1 - rise * (rise > 0 ? 0.62 : 0.4), 0.45, 1.22);
    }
    // The moment the newest picture answers for: its own time by the server's clock, less the way there and back.
    const lag = this.steps.even(f.lag, dt) + 8, gone = goneFrom(v);
    return this.steps.step(performance.now(), dt * (v.pace ?? 1), [mx * top, mz * top], { x: p.x, z: p.z, t: c[n - 1].st + (this.clock.offset ?? 0) - lag }, base, plain, (from, to) => {
      const q = { ...to };
      // People are in the way here as they are there.
      for (const o of p.foes) {
        if (o.s === "dead" || o.s === "under" || o.s === "strike") continue;
        const ox = q.x - o.x, oz = q.z - o.z, d = Math.hypot(ox, oz), m = RADII[o.k] + TUNING.radius + 0.25;
        if (d < m && Math.abs(o.y - p.y) < 2) (q.x = o.x + (ox / (d || 1)) * m), (q.z = o.z + (oz / (d || 1)) * m);
      }
      return walkOn(from, q, p.y, TUNING.radius, gone);
    });
  }
  /**
   * Your own feet answer sooner than the rest of the world can be shown: others are drawn a little
   * late so they move evenly, you are drawn where the newest pictures say you are by now. What it
   * adds is eased, so a wrong guess glides back instead of jumping.
   */
  private ahead(v: SunView, dt: number, same: boolean, shown: V3): V3 {
    const o: V3 = [0, 0, 0],
      c = this.clock,
      n = c.snaps.length;
    if (same && n > 2 && !this.reel && !this.still && !(v.reveal && !v.reveal.over) && v.phase === "play" && !v.paused && !v.ride && !v.sled && !v.down && v.stage !== "fall") {
      const now = this.playAt + Math.max(21, c.delay),
        then = c.bracket(this.playAt),
        near = c.bracket(now - Math.min(c.delay, 6), 0.07);
      if (then && near && near.b.stage === then.a.stage) {
        const p = (["x", "y", "z"] as const).map((i) => lerp(near.a[i], near.b[i], near.k)) as V3;
        if (near.ahead > 0) {
          // Past the newest: on as they were going, over the ground there.
          const q = c.snaps[n - 3],
            l = c.snaps[n - 1],
            s = near.ahead / Math.max(0.008, (l.st - q.st) / 1000);
          const dx = (l.s.x - q.s.x) * s,
            dz = (l.s.z - q.s.z) * s;
          if (Math.hypot(dx, dz) < 0.9) {
            if (p[1] < height(p[0], p[2]) + 0.06) p[1] += height(p[0] + dx, p[2] + dz) - height(p[0], p[2]);
            p[0] += dx;
            p[2] += dz;
          }
        }
        (["x", "y", "z"] as const).forEach((i, j) => (o[j] = p[j] - lerp(then.a[i], then.b[i], then.k)));
        const l = Math.hypot(...o);
        if (l > 1.2) o.fill(0);
      }
    }
    const e = same ? 1 - Math.exp(-dt / 0.045) : 1;
    for (let i = 0; i < 3; i++) this.lead[i] += (o[i] - this.lead[i]) * e;
    const [x, , z] = this.lead, bx = shown[0] + x, bz = shown[2] + z,
      s = this.stepped(v, dt, same, !!(this.reel || this.still || (v.reveal && !v.reveal.over) || v.phase !== "play" || v.paused || v.ride || v.sled || v.down), [bx, bz]);
    if (s[0] === bx && s[1] === bz) return this.lead;
    // Up and down with the ground under the steps, unless in the air.
    const y = shown[1] + this.lead[1], from = ground(bx, bz, y + 0.4), up = Math.abs(y - from) < 0.12 ? clamp(ground(s[0], s[1], y + 0.4) - from, -0.5, 0.5) : 0;
    return [s[0] - shown[0], this.lead[1] + up, s[1] - shown[2]];
  }
  private wasOut: { eye: V3; q: Q4; fov: number } | null = null;
  private home: { eye: V3; q: Q4; fov: number; t: number } | null = null;
  private calmY = 0;
  private calmAt: [number, number] = [0, 0];
  /** On the creature or the sled, bumps shorter than a breath are taken out of the view, as far as the settings ask. */
  private steady(v: SunView, x: number, y: number, z: number, dt: number) {
    const on = v.ride && (v.mission === "back" || v.mission === "banners") && !["call", "board"].includes(v.stage) ? this.opt.steadyWorm : v.sled ? this.opt.steadySled : 0,
      far = Math.hypot(x - this.calmAt[0], z - this.calmAt[1]) > 12;
    this.calmAt = [x, z];
    if (on <= 0 || far) return (this.calmY = y);
    this.calmY += (y - this.calmY) * (1 - Math.exp(-dt / (0.02 + 0.2 * on)));
    // Never so far that the seat leaves the saddle.
    return (this.calmY = clamp(this.calmY, y - 0.3 * on, y + 0.3 * on));
  }
  private playFrame(a: SunView, b: SunView, k: number, v: SunView, dt: number): Frame {
    const same = a.stage === b.stage && a.mission === b.mission && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 14;
    if (!same) k = 1;
    const sx = lerp(a.x, b.x, k), sz = lerp(a.z, b.z, k), lead = this.ahead(v, dt, same, [sx, lerp(a.y, b.y, k), sz]),
      // Shown ahead of the server's answer, but never into what the server will stop you at.
      { x, z } = (lead[0] || lead[2]) && !v.ride && !v.sled ? walkOn({ x: sx, z: sz }, { x: sx + lead[0], z: sz + lead[2] }, lerp(a.y, b.y, k), TUNING.radius, goneFrom(v)) : { x: sx + lead[0], z: sz + lead[2] },
      steady = this.steady(v, x, lerp(a.y, b.y, k) + lead[1], z, dt),
      y = steady;
    const slip = (i: 0 | 1) => clamp(this.look[i] - lerp(a.ack[i], b.ack[i], k), -MOST_TURN, MOST_TURN);
    const free = v.phase === "play" && !v.paused;
    if (!free) this.look = [...v.ack];
    this.shownAt = lerp(a.time, b.time, k);
    this.hands.step(v, dt);
    const gun = isGun(this.hands.shown) ? this.hands.shown : null;
    let yaw = wrap(angleLerp(a.yaw, b.yaw, k) + (free ? slip(0) : 0)),
      pitch = clamp(lerp(a.pitch, b.pitch, k) + (free ? slip(1) : 0), PITCH[0], PITCH[1]);
    // Easing of the look is for those who ask for it; never while a gun is aimed.
    if (this.opt.smooth > 0 && same && free && !gun) {
      const e = 1 - Math.exp(-dt / (0.006 + 0.07 * this.opt.smooth));
      yaw = wrap(this.yaw + wrap(yaw - this.yaw) * e);
      pitch = this.pitch + (pitch - this.pitch) * e;
    }
    this.yaw = yaw;
    this.pitch = pitch;
    this.owed = 0;
    const riding = !!v.ride && (v.mission === "back" || v.mission === "banners") && !["call", "board"].includes(v.stage),
      sled = b.sled,
      falling = v.stage === "fall",
      calm = this.opt.calm ? 0.2 : 1,
      film = calm * this.opt.cine;
    // ——— camera ———
    const lying = v.stage === "wake" ? smooth(2.4, 5.2, v.st) : 1;
    const wantH = sled ? 0.78 : riding ? 1.42 : falling ? 1.2 : v.down ? 0.92 : v.phase === "dead" ? lerp(1.66, 0.35, smooth(0, 0.8, 1 - Math.exp(-v.bars * 3))) : lerp(0.34, 1.66, lying);
    this.eyeH += (wantH - this.eyeH) * (1 - Math.exp(-dt / (lying < 1 || sled ? 0.03 : 0.14)));
    const walking = !riding && !sled && !falling;
    const pace = walking ? clamp(v.speed / TUNING.walk, 0, 1.7) : 0;
    // The way they are really going, and what the ground does under it.
    const goX = b.x - a.x,
      goZ = b.z - a.z,
      went = Math.hypot(goX, goZ);
    if (went > 0.004) this.heading = Math.atan2(goX, -goZ);
    const wish = this.opt.move,
      keep = this.opt.calm ? 0.2 : 1;
    const sandy = walking && y < height(x, z) + 0.1,
      hf = forward(this.heading);
    this.gait.step(dt, walking && !v.dodge && v.phase === "play" && !v.down, v.speed, sandy && v.speed > 0.4 ? (height(x + hf[0] * 0.8, z + hf[2] * 0.8) - height(x - hf[0] * 0.4, z - hf[2] * 0.4)) / 1.2 : 0, v.speed * Math.sin(this.heading - yaw), pace > 1.2, { bob: wish.bob * keep, breath: wish.breath * keep, sway: wish.sway * (keep < 1 ? 0.4 : 1), landing: wish.landing * keep, rush: wish.rush * keep, tilt: wish.tilt * keep });
    this.bob = this.gait.phase;
    const bobY = this.gait.y,
      bobX = this.gait.x;
    this.shakeAmt *= Math.exp(-dt * 3.4);
    this.kick = scale3(this.kick, Math.exp(-dt * 9));
    let sh = this.shakeAmt;
    if (falling) sh += (0.12 + 0.5 * smooth(12, 30, v.st)) * calm;
    const S = (s: number) => Math.sin(this.t * 21 + s * 7) * 0.65 + Math.sin(this.t * 34 + s * 13) * 0.35;
    const right = rightOf(yaw);
    this.viewer = [x, y + (riding ? 1.42 : TUNING.eye), z];
    const eye: V3 = [x + right[0] * bobX + S(1) * sh * 0.045, y + this.eyeH + bobY + S(2) * sh * 0.055, z + right[2] * bobX + S(3) * sh * 0.045];
    if (riding) eye[1] += 0.06 * Math.sin(this.t * 2.6);
    let rollTo = sled ? -sled.rol * 0.5 * calm * (1 - 0.6 * this.opt.steadySled) : riding ? -v.ride!.steer * 0.08 * calm * (1 - 0.6 * this.opt.steadyWorm) : 0;
    if (falling) rollTo = 0.1 * Math.sin(v.st * 0.7) * calm;
    if (v.stage === "wake") rollTo = 0.5 * (1 - lying);
    if (v.phase === "dead") rollTo = 0.5;
    this.roll += (rollTo - this.roll) * (1 - Math.exp(-dt * 6));
    // Each dodge has its own way of moving the head, and each cut leans into its line.
    const dg = b.dodge && walking ? dodgeLook(b.dodge.k, a.dodge && a.dodge.k === b.dodge.k && a.dodge.f <= b.dodge.f ? lerp(a.dodge.f, b.dodge.f, k) : b.dodge.f, v.hand) : null,
      ct = v.sw && walking ? cutLook(v.sw.s, v.sw.dx, v.sw.dy, v.sw.f, v.hand) : null,
      lean = film * this.opt.shake;
    this.near += ((v.evade > 0 ? 1 : 0) - this.near) * (1 - Math.exp(-dt * (v.evade > 0 ? 22 : 5)));
    this.deed = walking ? this.deeds.read(v, { seat: v.seat, busy: !!v.sw || v.guard || !!v.dodge || !!v.pose || v.kit.arm !== "blade", dodge: b.dodge }, this.still ? 0.3 : dt) : null;
    const did = this.deed ? deedLook(this.deed, v, v.hand) : null;
    if (did) eye[2] += did.back;
    if (this.deed && this.deed.slide > 0.4 && Math.random() < dt * 60 * this.thrown) {
      // The glove opens the water, and it closes again behind the fingers.
      const r0 = rightOf(yaw), f0 = forward(yaw), hx = x - r0[0] * v.hand * 0.55 + f0[0] * 0.7, hz = z - r0[2] * v.hand * 0.55 + f0[2] * 0.7, gy = ground(hx, hz, y + 0.5);
      for (let i = 0; i < 3; i++) this.puff({ x: hx, y: gy + 0.12, z: hz, vx: -r0[0] * v.hand * (0.6 + Math.random()) - f0[0] * Math.random() * 2, vy: 0.8 + Math.random() * 1.4, vz: -r0[2] * v.hand * (0.6 + Math.random()) - f0[2] * Math.random() * 2, life: 0.45, s0: 0.03, s1: 0.16, r: 0.95, g: 0.7, b: 0.5, a: 0.5, drag: 0.6, fall: 7 });
      if (Math.random() < 0.3) this.orris.front.ripple(hx, hz);
    }
    if (dg || did) eye[1] -= ((dg?.drop ?? 0) + (did?.drop ?? 0)) * (this.opt.calm ? 0.45 : 1);
    const fast = sled ? clamp((sled.sp - 20) / 35, 0, 1) * 0.2 + (sled.boost > 0 ? 0.08 : 0) : riding ? clamp((v.ride!.sp - 24) / 14, 0, 1) * 0.13 : 0;
    // Several blades close by: the view opens a little, slowly, and closes again after.
    const close = v.foes.filter((f) => f.seen && f.s !== "dead" && f.k !== "dummy" && Math.hypot(f.x - x, f.z - z) < 10).length;
    const crowd = this.opt.widen && walking ? clamp((close - 1) * 0.055, 0, 0.17) : 0;
    this.crowd += (crowd - this.crowd) * (1 - Math.exp(-dt * 1.6));
    this.fovK += (1 + fast * calm - this.fovK) * (1 - Math.exp(-dt * 5));
    // Far-off giants get a long lens: the finale is watched, not played.
    const lens = v.stage === "swallow" ? 1 - 0.34 * smooth(17.5, 21, v.st) * (1 - smooth(31, 34, v.st)) : 1;
    const fov = Math.min(105, this.opt.fov * (this.fovK + this.crowd + this.gait.fov + (dg ? dg.fov * film : 0) - 0.07 * this.near * film) * (falling ? 1.08 : 1) * lens * (gun ? lerp(1, GUN[gun].zoom, smooth(0, 1, this.hands.aim)) : 1));
    this.fovNow = fov;
    // What a head does (steps, dodges, the lean into a cut) is not what a camera behind it does.
    const inHead = walking ? 1 - this.behind : 1;
    const view = qmul(viewRotation(yaw + (ct ? ct.yaw * lean * inHead : 0), pitch + this.gait.pitch * inHead + S(4) * sh * 0.009 + this.kick[1] + this.hands.climb * this.opt.shake * calm + ((dg ? dg.pitch * film : 0) + (did ? did.pitch * film : 0) + (ct ? ct.pitch * lean : 0)) * inHead), rz((this.roll + this.gait.roll + (did ? did.roll * film : 0)) * inHead + S(5) * sh * 0.008 - ((dg ? dg.roll * calm : 0) + (ct ? ct.roll * lean : 0)) * inHead + this.near * this.lately * 0.035 * calm));
    // Outside the body, if that is how they like it: never through scenery.
    const upright: V3 = [x, y + (v.down || v.phase === "dead" ? 0.95 : 1.52), z];
    if (!same || Math.hypot(...sub(upright, this.pivot)) > 3) this.pivot = upright;
    else {
      // It hangs a little behind: a sprint pulls away from it, a step up does not jolt it.
      const e = 1 - Math.exp(-dt * 15), u = 1 - Math.exp(-dt * 9);
      this.pivot = [lerp(this.pivot[0], x, e), lerp(this.pivot[1], upright[1], u), lerp(this.pivot[2], z, e)];
    }
    if (this.opt.view !== "auto" || !walking) this.elbow.tight = false;
    else if (free && (this.askedFor += this.still ? 0 : dt) > 0.08) {
      // Over the other shoulder before giving up on being outside.
      const turn = viewRotation(yaw, pitch * 0.8), [r, u, w] = armOf("follow", false, false), over = (side: number) => this.room(this.pivot, overFloor(this.pivot, qrot(turn, [r * side, u, w])));
      const now = over(this.flank * v.hand), other = now < 0.75 || this.flank < 0 ? over(-this.flank * v.hand) : 0;
      if ((now < 0.55 && other > now + 0.25) || (this.flank < 0 && other > 0.95 && now < 0.99)) this.flank *= -1;
      this.elbow.step(Math.max(now, other), this.askedFor);
      this.askedFor = 0;
    }
    if (this.t - this.lidAt > 0.2) (this.lidAt = this.t), (this.lid = walking ? this.under(x, y, z) : 1e9);
    const bent = this.closely.step(v, [x, y, z], pitch, dt);
    const suits = this.opt.view === "auto" ? bestView(v, { aim: this.hands.aim, tight: this.elbow.tight, close: bent }) : this.opt.view;
    const third = suits !== "first" && !this.over && !this.reel && !falling && (!sled || v.stage === "run" || v.stage === "dive") && lying >= 1 && (v.phase === "play" || (v.phase === "dead" && this.behind > 0.5)) && v.stage !== "swallow" && v.stage !== "blade";
    if (third) this.outer = suits;
    // Somebody twice a man's size needs more of the picture.
    const giants = walking && v.foes.some((f) => f.seen && f.s !== "dead" && (LONG[f.k] ?? 1) > 1.15 && Math.hypot(f.x - x, f.z - z) < 13);
    this.large += ((giants ? 1.3 : 0) - this.large) * (1 - Math.exp(-dt * 1.8));
    this.behind += ((third ? 1 : 0) - this.behind) * (1 - Math.exp(-dt * 7));
    if (!third && this.behind < 0.02) this.behind = 0;
    const body: V3 = [...eye];
    if (this.behind > 0) {
      const reach = armOf(this.outer, riding, !!sled);
      if (walking) for (let i = 0; i < 3; i++) eye[i] = lerp(eye[i], this.pivot[i] + S(i + 1) * sh * 0.035, this.behind);
      this.reach = mix3(this.reach, [reach[0] * v.hand * (riding || sled ? 1 : this.flank), reach[1], reach[2] + this.crowd * 7 + this.large], 1 - Math.exp(-dt * (this.behind < 0.1 ? 1000 : 6)));
      const arm = walking ? overFloor(eye, qrot(viewRotation(yaw, pitch * 0.8), this.reach)) : qrot(viewRotation(yaw, pitch * 0.8), this.reach);
      const free = this.room(eye, arm);
      // In at once when something is in the way; back out gently.
      this.boom = free < this.boom ? free : this.boom + (free - this.boom) * (1 - Math.exp(-dt * 3));
      const k2 = this.boom * this.behind;
      for (let i = 0; i < 3; i++) eye[i] += arm[i] * k2;
    } else this.boom = 1;
    this.glance(v, dt);
    const at2 = (key: string) => { const p = a.mission === b.mission ? a.props[key] : undefined, q = b.props[key] ?? 0; return p === undefined || Math.abs(q - p) > 40 ? q : lerp(p, q, k); };
    this.orris.begin(v, this.shown0, at2, a.stage === b.stage ? lerp(a.st, b.st, k) : b.st, this.shownAt);
    this.tool = v.mission.startsWith("r_") ? (v.props.tool ?? 0) : 0;
    const got = this.shot(v, { x, y, z, yaw }, dt);
    let look2 = view,
      lens2 = fov;
    const outside = !!got && got.w > 0.5;
    if (got) {
      const { shot, w } = got,
        q = qmul(viewRotation(shot.yaw, shot.pitch), rz(shot.roll));
      // Nothing between the camera and what it is looking at.
      const arm = sub(shot.eye, body),
        free = this.over || got.set ? 1 : Math.max(0.25, this.room(body, arm));
      for (let i = 0; i < 3; i++) eye[i] = lerp(eye[i], body[i] + arm[i] * free, w);
      look2 = slerp(view, q, w);
      lens2 = lerp(fov, shot.fov, w);
    }
    // Out of a picture and back into their own eyes the camera travels: it is never simply somewhere else.
    if (this.wasOut && !outside && !this.reel && same) this.home = { eye: sub(this.wasOut.eye, body), q: this.wasOut.q, fov: this.wasOut.fov, t: 0 };
    this.wasOut = outside && !this.over && !this.reel ? { eye: [...eye], q: look2, fov: lens2 } : null;
    if (outside || !same || this.reel || this.over) this.home = null;
    if (this.home) {
      const h = this.home, far = Math.hypot(...h.eye);
      h.t += dt / clamp(0.35 + far / 160, 0.4, 0.85);
      if (h.t >= 1) this.home = null;
      else {
        const u = 1 - smooth(0, 1, h.t);
        for (let i = 0; i < 3; i++) eye[i] += h.eye[i] * u;
        look2 = slerp(look2, h.q, u);
        lens2 = lerp(lens2, h.fov, u);
      }
    }
    // Wherever it is, never in the sand: over the highest of what is under and just around it, as drawn.
    let sand = -1e9;
    for (const [u, w] of [[0, 0], [CLEAR, 0], [-CLEAR, 0], [0, CLEAR], [0, -CLEAR]]) sand = Math.max(sand, height(eye[0] + u, eye[2] + w) + this.heaped(eye[0] + u, eye[2] + w));
    if (!falling && v.stage !== "swallow") eye[1] = Math.max(eye[1], sand + CLEAR);
    const shown = (this.behind > 0.35 && this.boom > 0.3) || (!!got && got.w > 0.12) || (!!this.home && this.home.t < 0.8);
    this.base3 = shown ? sub(body, eye) : null;
    this.viewQ = look2;
    const cam = this.camera(eye, look2, lens2);
    const fwd = qrot(look2, [0, 0, -1]);
    // ——— light and air ———
    const look = lookAt(lerp(a.tod, b.tod, k));
    const gr = this.base(look, yaw, pitch, fov);
    let wind = 0.42;
    const storm: Frame["storm"] = [...gr.storm];
    if (v.mission === "horizon") {
      // The wall comes up the road behind you.
      const s = sled ? 1 - sled.left / 98 : 0.15;
      storm[0] = -0.94;
      storm[1] = -0.34;
      storm[2] = 0.06 + 0.4 * s;
      storm[3] = v.stage === "arrive" ? 0.5 : 0.65 + 0.35 * s;
      wind = 0.5 + 0.5 * s;
    }
    if (v.stage === "storm" || (v.mission === "back" && v.ride && v.ride.s > 1960 && v.ride.s < 3040)) {
      const s = v.ride ? smooth(1960, 2180, v.ride.s) * (1 - smooth(2900, 3040, v.ride.s)) : 0;
      look.haze = lerp(look.haze, 0.0115, s);
      for (const c of [look.colA, look.colB]) for (let i = 0; i < 3; i++) c[i] *= 1 - 0.78 * s;
      for (let i = 0; i < 3; i++) look.horizon[i] *= 1 - 0.45 * s;
      storm[3] = lerp(storm[3], 1, s);
      storm[2] = lerp(storm[2], 0.9, s);
      wind = lerp(wind, 1, s);
    }
    if (falling) look.haze *= 0.32;
    // Two suns, so the same rock goes over the glass twice.
    if (falling && v.campaign === "reenacted") {
      const band = (t: number, w: number) => Math.exp(-(((v.st - t) / w) ** 4)), one = band(12.4, 0.55), two = band(14.3, 0.8);
      for (let i = 0; i < 3; i++) look.colA[i] *= 1 - 0.92 * one - 0.2 * two, look.colB[i] *= 1 - 0.92 * two - 0.2 * one, look.ambSky[i] *= 1 - 0.4 * Math.max(one, two);
    }
    const land = this.places.air(v, look, storm, eye, this.shownAt);
    if (land) wind = land.wind;
    this.orris.front.bright = this.opt.flash;
    const sky = this.orris.sky(v, look, eye, this.t, this.lean);
    // ——— things ———
    const items: Item[] = [];
    const bumps = this.worm(items, a, b, k, riding, dt);
    this.heaps = bumps;
    this.heapEye = [eye[0], eye[2]];
    this.world(items, v, fwd);
    this.setpieces(items, a, b, k, v, x, y, z, yaw, dt);
    this.places.items(items, { eye, t: this.t, dt, time: this.shownAt, mesh: (n) => this.mesh(n), age: (id) => this.cutAge(v, id), seen: (p, r, max) => this.seen(p, r, max, fwd), puff: (p) => this.puff(p), gust: (px, py, pz, r, w) => this.motes.gust(px, py, pz, r, w), low: this.lean, person: (s, px, py, pz, h) => this.person(items, s, px, ground(px, pz, py + 1), pz, h, { stance: 0.2 }) }, a, b, k, v, x, z);
    this.field.items(items, { eye, t: this.t, dt, mesh: (n) => this.mesh(n), age: (id) => this.cutAge(v, id), seen: (p, r, max) => this.seen(p, r, max, fwd), puff: (p) => this.puff(p), low: this.lean }, a, b, k, v);
    this.people(items, v, dt);
    if (!falling) this.lives.items(items, { eye, t: this.t, draw: this.gfx.q.draw, low: this.lean, age: (id) => this.cutAge(v, id), mesh: (n) => this.mesh(n), seen: (p, r, max) => this.seen(p, r, max, fwd), person: (s, px, py, pz, h, o) => this.person(items, s, px, py, pz, h, o) }, v, this.shown0);
    this.orris.items(items, { fwd, busy: this.motes.n / this.motes.cap, aim: [yaw, pitch], level: this.gfx.q.draw < 0.8 ? 0 : this.gfx.q.draw < 1 ? 1 : 2, eye, t: this.t, dt, time: this.shownAt, mesh: (n) => this.mesh(n), age: (id) => this.cutAge(v, id), seen: (p, r, max) => this.seen(p, r, max, fwd), puff: (p) => this.puff(p), gust: (px, py, pz, r, w) => this.motes.gust(px, py, pz, r, w), low: this.lean, person: (s, px, py, pz, h, o) => this.person(items, s, px, py, pz, h, o) }, v);
    this.brakeHand(items, v, eye, look2);
    for (const f of b.foes) this.foe(items, a.foes.find((o) => o.id === f.id) ?? f, f, k, v, dt);
    for (const f of b.allies) this.foe(items, a.allies.find((o) => o.id === f.id) ?? f, f, k, v, dt);
    for (const f of b.friends) if (!falling && !f.away) this.friend(items, a.friends.find((o) => o.seat === f.seat) ?? f, f, k, riding, dt);
    for (const id of this.actors.keys()) if (id > 0 && !b.foes.some((f) => f.id === id) && !b.allies.some((f) => f.id === id)) this.actors.delete(id);
    this.stalkerBumps(b, bumps);
    this.gear(items, a, b, k, v, dt);
    this.katana(items, v, view, dt, riding, falling);
    const held = gun ? gunHold(gun, this.hands.aim, pitch, v.kit.off, this.hands.kick) : null;
    this.stance.step(this.over?.pose !== undefined && this.over?.pose !== null ? { k: this.over.pose, t: 1.2 } : v.pose, this.still ? 0.3 : dt);
    const vf = Math.cos(wrap(this.heading - yaw)) * v.speed,
      vs = Math.sin(wrap(this.heading - yaw)) * v.speed;
    const near = v.foes.some((f) => f.seen && f.s !== "dead" && f.k !== "dummy" && Math.hypot(f.x - x, f.z - z) < 8);
    const stands = walking && (v.phase === "play" || v.phase === "dead" || !!this.over) ? this.hero.step(this.still ? 0.3 : dt, {
      yaw, pitch, to: this.heading, speed: v.speed, phase: this.bob, sw: v.sw, guard: v.guard, drawn: v.drawn, iai: v.iai, dodge: v.dodge, bq: this.bq, bp: this.bp, live: v.input === "phone" && v.drawn && !v.cinema,
      square: !shown || !!gun || near || !!v.lock || !!v.pose || !!this.over || (this.deed?.grip ?? 0) > 0.05, air: y - ground(x, z, y + 0.4) > 0.3, hurt: this.hurt,
    }) : null, h = stands ? this.hero.h : yaw, limp = stands ? this.hero.fall(dt, v.phase !== "dead") : null;
    const turned = wrap(this.heading - h);
    this.cloth.step(dt, riding ? 7 : sled ? Math.min(9, sled.sp * 0.25) : stands ? Math.cos(turned) * v.speed + (v.dodge ? 3 : 0) : vf, stands ? Math.sin(turned) * v.speed : vs, h, this.gust(x, z, h, wind), v.pose?.k === "raise" ? 0.5 : 0);
    const style = (v.seat ? "blade" + v.seat : "ren") + (this.unarmed(v) || this.tool ? ":bare" : "");
    if ((riding || sled) && shown && v.phase === "play") {
      if (sled) {
        const q = qmul(ry(-sled.h), qmul(rx(sled.pit), rz(-sled.rol))),
          seat = qrot(q, [0, -0.2, 0.25]);
        this.person(items, style, x + seat[0], y + seat[1] - 0.12, z + seat[2], sled.h, { crouch: 0.46, lean: 0.75, nod: -0.5, side: -sled.rol * 0.4, stance: 0.8, cape: this.cloth.cape, blow: this.cloth.blow, hand: { p: [0.3, 0.72, -0.62], q: rx(-1.2) } });
      } else this.person(items, style, x, y, z, yaw, this.stance.over({ crouch: 0.34, lean: 0.26 + 0.1 * clamp((v.ride!.sp - 24) / 14, 0, 1), side: -v.ride!.steer * 0.14, stance: 1, cape: this.cloth.cape, blow: this.cloth.blow, hand: v.drawn ? { p: add([0, 1.5, 0], this.bp), q: this.bq } : null, ...(v.drawn ? {} : { sheath: HIP }) }, this.t));
    }
    const me0 = items.length;
    if (stands && limp && shown && !this.over) this.person(items, style, x, y, z, h, { ...limp, p: add(this.rel(x, y, z), limp.p!), cape: this.cloth.cape, blow: this.cloth.blow });
    else if (stands && (this.gfx.q.shadow > 0 || shown) && (v.phase === "play" || this.over) && lying >= 1 && (!this.over || this.over.body)) {
      const bones = this.person(items, style, x, y, z, h, v.down ? kneeling(v.down) : this.dared(v, {
        pace: Math.min(1, pace), phase: this.bob, slope: this.lay(x, y, z, h), ...stands, lean: stands.lean! + 0.16 * Math.max(0, this.gait.rise), ...(held ? { hand: held.hand, two: true, turn: 0, run: 0, twist: held.twist, stance: 0.7 } : {}), ...(this.opt.cloth && this.gfx.q.cloth ? { cape: this.cloth.cape, blow: this.cloth.blow } : { cape: [0.15 + pace * 0.25, 0.3 + pace * 0.4] as [number, number] }),
        ...(!held && !v.drawn ? { sheath: HIP } : {}),
        ...(held ? { fore: held.fore } : {}),
        ...(v.iai > 0.05 && !v.drawn && !v.sw ? iaiBody(smooth(0, 1, v.iai)) : {}),
        ...(v.dodge ? this.tumble(v.dodge, x, y, z, h) : {}),
      }, this.t), { ghost: !shown, shadow: this.gfx.q.shadow > 0 }, this.hands.shown);
      this.follow(bones, shown && !gun && !this.tool && !this.unarmed(v) ? this.hero.hot : -1);
    }
    // Whoever is looked after all day long can be seen in the dark too.
    if (shown && stands) for (let i = me0; i < items.length; i++) items[i].flash ??= SEEN;
    // ——— weather and particles ———
    if (!land?.away && !atWar(v.mission)) this.ambient(dt, eye, yaw, wind);
    if (sled && !sled.air) this.wake(v, sled, dt);
    if (b.sled && !b.sled.air) this.ruts("s", b.x, b.z, b.sled.h, b.sled.drift);
    if (went > 0.1 && pace > 1.2 && sandy && Math.random() < dt * 9 * this.thrown) this.kickUp(x, y, z, this.heading, 1);
    if (falling) this.reentry(v, eye, view, dt);
    this.hurt *= Math.exp(-dt * 1.8);
    this.flash = [this.flash[0], this.flash[1], this.flash[2], this.flash[3] * Math.exp(-dt * 7)];
    this.sharp += ((v.slow > 0 ? 1 : v.evade > 0 ? 0.7 : v.advice?.first ? 0.4 : 0) - this.sharp) * (1 - Math.exp(-dt * (v.evade > 0 ? 18 : 8)));
    this.havocLamps.length = 0;
    const hosts = this.havoc.draw(v, { eye, fwd, t: this.t, dt, low: this.lean, busy: this.motes.n / this.motes.cap, mesh: (n) => this.mesh(n), puff: (p) => this.puff(p), lamp: (px, py, pz, w) => this.havocLamps.push(px, py, pz, w), burst: (px, py, pz, w) => this.havocLamps.push(px, py, pz, w + BURSTS) });
    const count = this.stepPuffs(dt, fwd), war = atWar(v.mission);
    const low = v.hp < 35 && v.phase !== "menu" ? (0.22 + 0.08 * Math.sin(this.t * 5)) * (1 - v.hp / 35) + 0.1 : 0;
    const done: Frame = {
      ...gr, ...cam, ...sky, eye, look, items, hosts, terrain: land?.terrain ?? true, soil: land?.ground ?? gr.soil, ...this.lights(v, dt), wet: war && !this.orris.away && !indoors(v) ? this.orris.front.wetness : 0, shafts: indoors(v), ...(v.mission === "tide" ? { sea: this.places.sea } : {}), wind, storm, bumps, puffCount: count, trail: this.ribbon(view, v), marks: this.lines(b, v),
      grade: { ...gr.grade, sight: this.sharp, hurt: Math.min(1, Math.max(this.hurt, low, v.down ? 0.45 : 0, v.phase === "dead" ? 0.8 : 0)), fade: Math.max(clamp(lerp(a.fade, b.fade, k), 0, 1), this.orris.dark(), this.shown0 !== null && !v.reveal!.over && v.time < 1 ? 1 - smooth(0, 0.45, this.shown0) : 0), bars: lerp(a.bars, b.bars, k), sat: (v.phase === "dead" ? 0.35 : 1.04) * this.tone.sat, warm: this.tone.warm, cool: war && !this.orris.away ? this.orris.front.night : 0, move: this.smear(fwd, lens2), blade: this.seg, heat: gr.grade.heat * (falling ? 0 : 1 - smooth(0.0006, 0.004, look.haze)) },
    };
    const all = war && !this.orris.away ? this.orris.front.turn(done, dt, (q) => this.lens(q, lens2), look2) : done;
    if (this.base3 && walking && this.behind > 0.35 && !outside) this.clear(all, this.base3);
    return all;
  }
  /** Whether the hero is in the picture, so words can keep out of their way. */
  get outside() { return this.behind > 0.5 && !!this.base3; }
  /** Nobody stands between the camera and the hero: whoever does is there only as a shadow. */
  private clear(f: Frame, hero: V3) {
    for (const it of f.items) {
      const b = it.bones;
      if (!it.view && !it.ghost && b && b.length >= BONES * 16 && inTheWay(b[12], b[14], hero)) it.ghost = true;
    }
    for (const h of f.hosts ?? []) {
      for (let i = 0; i < h.n; i++) { const o = i * HOST_STRIDE; if (h.data[o + 8] >= 0 && Math.abs(h.data[o]) < 6 && inTheWay(h.data[o], h.data[o + 2], hero)) h.data[o + 3] = 0; }
    }
  }
  private crowd = 0;
  /** What shots and explosions leave behind them. */
  readonly havoc = new Havoc();
  private havocLamps: number[] = [];
  /** How much of a perfect dodge's moment is on the screen, and the side it went. */
  private near = 0;
  private lately = 0;
  private idle = new Idle();
  private deeds = new Deeds();
  private deed: Deed | null = null;
  /** A dodge, on a whole body. */
  private tumble(d: NonNullable<SunView["dodge"]>, x: number, y: number, z: number, yaw: number): Partial<Body> {
    const t = dodgeBody(d.k, d.f);
    return { ...t.body, p: add(this.rel(x, y, z), qrot(ry(-yaw), t.lift)) };
  }
  /** However they stand, and whatever they have just done over it. */
  private dared(v: SunView, b: Partial<Body>, now: number): Partial<Body> {
    const o = this.stance.over(b, now);
    return this.deed ? deedBody(this.deed, v, o) : o;
  }
  /** The wind on a cloak, in its wearer's own frame: pushing it back, and to the right. */
  private gust(x: number, z: number, yaw: number, wind: number): [number, number] {
    const g = wind * (0.75 + 0.45 * Math.sin(this.t * 1.1 + x * 0.3) + 0.3 * Math.sin(this.t * 2.7 + z)),
      wx = 0.55 * g,
      wz = 0.835 * g,
      f = forward(yaw),
      r = rightOf(yaw);
    return [Math.max(0, -(wx * f[0] + wz * f[2])), wx * r[0] + wz * r[2]];
  }
  /** Whether some camera other than the player's own has the picture now. */
  /** They moved while it was falling: they stay in their own eyes for the rest of it. */
  private stay = false;
  private shot(v: SunView, me: { x: number; y: number; z: number; yaw: number }, dt: number): { shot: Shot; w: number; set?: boolean } | null {
    if (this.over) {
      const s = this.over.shot,
        [u, w] = this.nudge;
      if (!u && !w) return { shot: s, w: 1 };
      const q = viewRotation(s.yaw, s.pitch),
        eye = add(s.eye, qrot(q, [u, w, 0])),
        d = sub(add(s.eye, qrot(q, [0, 0, -this.focus])), eye);
      return { shot: { ...s, eye, yaw: Math.atan2(d[0], -d[2]), pitch: Math.atan2(d[1], Math.hypot(d[0], d[2])) }, w: 1 };
    }
    const pal = v.down && this.watch !== null ? v.friends.find((f) => f.seat === this.watch && !f.away) : null;
    if (pal) return { shot: angle("shoulder", { x: pal.x, y: pal.y, z: pal.z, yaw: pal.yaw }, null, this.t), w: 1 };
    const boss = v.foes.filter((f) => f.fin || f.last).sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0],
      foe: V3 | null = boss ? [boss.x, boss.y + (boss.s === "dead" ? 0.8 : 1.2), boss.z] : null;
    if (this.reel) {
      if (this.reel.angle === "eyes") return null;
      const near = v.foes.filter((f) => f.s !== "dead" && f.k !== "dummy").sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0],
        at: V3 | null = foe ?? (near && Math.hypot(near.x - me.x, near.z - me.z) < 14 ? [near.x, near.y + 1.2, near.z] : null);
      return { shot: angle(this.reel.angle, me, at, this.t), w: 1 };
    }
    const first = this.opening(v, me);
    if (first) return first;
    // The tower goes over: seen once from the water, unless they move, look away or would rather stay where they are.
    const fell = v.stage === "spirefall" && (v.props.boom ?? -1) > 0 ? v.st - v.props.boom : -1;
    if (fell < 0) this.stay = false;
    else if (fell > 1.2 && (v.speed > 0.5 || !!v.dodge || v.guard || !!v.sw)) this.stay = true;
    const aside = fell > 0 && !this.stay && !this.opt.calm && this.opt.cine > 0.05 && !this.still ? awayShot(fell) : null, pl = aside && standOf(v.mission);
    if (aside && pl) return { shot: aim([pl.x + aside.eye[0], pl.gy + aside.eye[1], pl.z + aside.eye[2]], [pl.x + aside.at[0], pl.gy + aside.at[1], pl.z + aside.at[2]], aside.fov), w: 1, set: true };
    const last = lastPicture(v);
    if (last) return { shot: aim(last.eye, last.at, last.fov), w: 1, set: true };
    for (const f of v.foes)
      if (f.fin && !this.ended.has(f.id)) {
        this.ended.add(f.id);
        // Only for a cut just made, by somebody close enough to be in the picture.
        if (f.a < 0.5 && Math.hypot(f.x - me.x, f.z - me.z) < 9 && !v.sled) this.dir.start("finish", 2.5, f.id, f.fin[0] < 0 ? -1 : 1, v.sw?.id ?? 0);
      }
    // From the side the whole creature is the picture, so the camera looks at it, not where the rider looks.
    if (v.ride && this.opt.view === "wide" && !isGun(v.kit.arm) && this.behind > 0.02) {
      const f = forward(me.yaw),
        r = rightOf(me.yaw);
      return { shot: aim([me.x + r[0] * 38 + f[0] * 76, me.y + 7, me.z + r[2] * 38 + f[2] * 76], [me.x + f[0] * 20, me.y - 4, me.z + f[2] * 20], 54), w: smooth(0, 1, this.behind) };
    }
    if (this.begun !== v.mission) {
      this.begun = v.mission;
      if (v.mission !== "ashes" && v.mission !== "lessons" && v.mission !== "training" && v.st < 3 && !v.reveal) this.dir.start("entrance", 4.5, 0, 1);
    }
    const k = v.pose?.k ?? null;
    if (k !== this.posed) {
      this.posed = k;
      const quiet = k === "sheathe" || k === "inspect" || k === "walk";
      if (k && k !== "lift" && (!quiet || this.opt.often > 1) && (this.opt.view === "first" || this.opt.view === "auto")) this.dir.start("pose", 1e6, 0, v.hand);
      else if (this.dir.now?.kind === "pose") this.dir.stop();
    }
    this.dir.often = this.opt.calm ? Math.min(1, this.opt.often) : this.opt.often;
    const c = this.dir.now,
      cut = !!v.sw && v.sw.id !== this.cutId && (c?.kind !== "finish" || v.sw.id !== c.sw);
    if (v.sw) this.cutId = v.sw.id;
    const busy = v.phase !== "play" || !!v.down || v.guard || !!v.dodge || cut || (c?.kind === "finish" ? v.speed > 1.4 && c.t > 0.5 : c?.kind === "pose" ? !v.pose : v.speed > 0.5);
    return this.dir.step(dt, me, foe, boss?.fin ?? null, busy);
  }
  // ——— the look at a place before it begins ———
  private lives = new LivesView();
  /** Which reveal is running here, and how far it has got by this page's own even clock. */
  readonly showing = { n: -1, t: 0 };
  private shown0: number | null = null;
  private dropped = -1;
  /** A friend has seen enough of it: their own screen goes back to their own eyes, and waits. */
  pass(n: number) {
    this.dropped = n;
  }
  passed(n: number) {
    return this.dropped === n;
  }
  private glance(v: SunView, dt: number) {
    const r = v.reveal;
    if (!r || v.phase !== "play") return void (this.shown0 = null);
    const s = this.showing;
    if (s.n !== r.n) (s.n = r.n), (s.t = r.t);
    else if (!v.paused && !this.still) {
      s.t += dt / (r.pace ?? 1);
      // The server's clock is right; ours is even. Drift is taken out gently, a jump at once.
      const off = r.t - s.t;
      s.t = Math.abs(off) > 0.5 ? r.t : s.t + off * Math.min(1, dt * 3);
    }
    this.shown0 = this.dropped === r.n ? null : s.t;
  }
  private opening(v: SunView, me: { x: number; y: number; z: number; yaw: number }): { shot: Shot; w: number; set?: boolean } | null {
    const r = this.shown0;
    if (r === null || !v.reveal) return null;
    const o = this.orris.shot(v, this.opt.calm),
      pl = o && standOf(v.mission);
    if (o && pl) {
      const s = aim([pl.x + o.eye[0], pl.gy + o.eye[1], pl.z + o.eye[2]], [pl.x + o.at[0], pl.gy + o.at[1], pl.z + o.at[2]], o.fov);
      return { shot: { ...s, roll: s.roll + (o.roll ?? 0) }, w: 1 - (o.own ?? 0), set: true };
    }
    const p = picture(v.mission, r, this.opt.calm);
    if (!p) return null;
    if (!("ren" in p) && !("ride" in p)) return { shot: aim(p.eye, p.at, p.fov), w: 1, set: true };
    const f = forward(me.yaw),
      s = rightOf(me.yaw),
      off = (o: V3): V3 => [me.x + s[0] * o[0] + f[0] * o[2], me.y + o[1], me.z + s[2] * o[0] + f[2] * o[2]];
    if ("ride" in p) return { shot: aim(off(p.eye), off(p.at), p.fov), w: 1, set: true };
    // Over the shoulder, onto the first thing there is to reach, and then into their own eyes.
    const [bx, by, bz] = v.ride ? [1.8, 3.2, -8] : v.sled ? [1, 2.5, -5.4] : [0.75 * v.hand, 1.95, -2.9],
      far = v.reveal.to ?? v.guide?.at,
      own = add([me.x, me.y + 1.6, me.z], [f[0] * 14, 0, f[2] * 14]),
      aimed: V3 = far && Math.hypot(far[0] - me.x, far[2] - me.z) > 4 && Math.abs(wrap(Math.atan2(far[0] - me.x, -(far[2] - me.z)) - me.yaw)) < 1.1 ? [lerp(own[0], far[0], 0.6), lerp(own[1], far[1], 0.5), lerp(own[2], far[2], 0.6)] : own;
    const left = (v.reveal.of - r) * (v.reveal.pace ?? 1);
    return { shot: aim(off([bx, by, bz]), aimed, p.fov ?? this.opt.fov), w: this.opt.calm ? (left > 0.05 ? 1 : 0) : smooth(0, 0.6, left) };
  }
  /** What the guide's mark needs to know about the picture on the screen. */
  sight(s: SunView, calm: boolean, foes: boolean): Sight {
    const gone = goneFrom(s),
      from = this.viewer;
    return {
      flown: !!s.props.mount && (s.mission === "r_drop" || s.stage === "climb"),
      project: (x, y, z) => this.project(x, y, z),
      floor: (x, y, z) => ground(x, z, y + 0.4),
      hidden: (p) => {
        const d = sub(p, from),
          l = Math.hypot(...d);
        return l > 1.5 && l < 160 && castWorld(from, scale3(d, 1 / l), l - 0.9, gone).on !== "";
      },
      yaw: this.yaw, calm, foes,
    };
  }
  private faced: [number, number] | null = null;
  /** How far the picture turned since the last frame, as a share of the screen. */
  private smear(f: V3, fov: number): [number, number] {
    const yaw = Math.atan2(f[0], -f[2]),
      pitch = Math.asin(clamp(f[1], -1, 1)),
      was = this.faced;
    this.faced = [yaw, pitch];
    if (!was || !this.opt.blur || this.over || this.still) return [0, 0];
    const tall = 2 * Math.tan((fov * RAD) / 2),
      x = (wrap(yaw - was[0]) / (tall * (this.w / Math.max(1, this.h)))) * this.opt.blur,
      y = ((pitch - was[1]) / tall) * this.opt.blur,
      l = Math.hypot(x, y);
    // A cut to another camera is not a movement.
    return l > 0.2 ? [0, 0] : l > 0.05 ? [(x / l) * 0.05, (y / l) * 0.05] : [x, y];
  }
  private behind = 0;
  /** The camera's arm as it is now: right, up, back. */
  private reach: V3 = [0.48, 0.56, 3.65];
  private boom = 1;
  /** Where the player's own eyes are from the camera, when the camera is not behind them. */
  private base3: V3 | null = null;
  /** Between walls there is most likely a roof, which nothing solid tells of: how high a camera may go here. */
  private lid = 1e9;
  private lidAt = -9;
  private under(x: number, y: number, z: number): number {
    const gone = this.view ? goneFrom(this.view) : () => false;
    let walls = 0;
    for (let i = 0; i < 8; i++) if (castWorld([x, y + 2.1, z], [Math.sin(i * 0.7854), 0, Math.cos(i * 0.7854)], 9, gone).on === "stone") walls++;
    return walls >= 6 ? y + 2.6 : 1e9;
  }
  private room = (from: V3, arm: V3): number => roomFor(from, arm, this.view ? goneFrom(this.view) : () => false, this.lid, this.view ? movers(this.view) : []);
  /** Small lamps and whatever is going off are kept apart: the second reach much further. */
  private lights(v: SunView, dt: number): Pick<Frame, "lamps" | "bursts"> {
    const own = v.mission.startsWith("r_") ? this.orris.lamps : this.places.lamps, a = sortLights(own), b = sortLights(this.havocLamps);
    this.havocLamps = b.lamps;
    return { lamps: this.lampList(v, dt, a.lamps), bursts: a.bursts.length + b.bursts.length ? new Float32Array(strongest([...a.bursts, ...b.bursts])) : undefined };
  }
  private lampList(v: SunView, dt: number, own: number[]): Float32Array | undefined {
    const out: number[] = [];
    if (this.flare) {
      out.push(...this.rel(...this.flare.p), this.flare.w);
      this.flare.w *= Math.exp(-dt * 26);
      if (this.flare.w < 0.05) this.flare = null;
    }
    const ray = this.field.now;
    if (ray && ray.on > 0.05) out.push(...this.rel(ray.x, ray.y + 2.6, ray.z), ray.on * (9 + Math.sin(this.t * 31)));
    out.push(...this.havocLamps);
    if (own.length) {
      // In the war it is the ones that light the most from here; anywhere else the nearest.
      const war = v.mission.startsWith("r_"), far = (p: number) => { const d = Math.hypot(all[p * 4], all[p * 4 + 2]); return war ? (d * d + Math.abs(all[p * 4 + 1]) ** 2 + 6) / Math.max(0.01, Math.abs(all[p * 4 + 3])) : d; };
      const all = [...out, ...own],
        near = Array.from({ length: all.length / 4 }, (_, i) => i).sort((p, q) => far(p) - far(q));
      return new Float32Array(near.slice(0, 6).flatMap((i) => all.slice(i * 4, i * 4 + 4)));
    }
    if (v.tod < 0.74) return out.length ? new Float32Array(out) : undefined;
    // By night every jar of day is a lamp too.
    for (const j of jarsIn(v.mission, v.props)) if (Math.hypot(j.x - this.eye[0], j.z - this.eye[2]) < 90) out.push(...this.rel(j.x, j.y + 0.8, j.z), 2.1 + 0.15 * Math.sin(this.t * 3 + j.x));
    if (v.mission !== "shadow" || Math.hypot(TOLL.x - this.eye[0], TOLL.z - this.eye[2]) > 160) return out.length ? new Float32Array(out.slice(0, 24)) : undefined;
    TOLL_LAMPS.forEach(([x, z], i) => {
      const at = this.cutAt["lamp" + i],
        left = v.props["lamp" + i] ? (at === undefined ? 0 : Math.max(0, 1 - (this.t - at) * 2.5)) : 1;
      if (left > 0) out.push(...this.rel(TOLL.x + x + 0.55, TOLL.y + 2.75, TOLL.z + z), left * (2.5 + 0.25 * Math.sin(this.t * 9 + i * 2) * Math.sin(this.t * 5.3 + i)));
    });
    out.push(...this.rel(TERRACE.x + 6, TOLL.y + TOLL.terrace + 2.7, TERRACE.z - 1), 1.9);
    // Six at a time, the nearest first.
    const at = Array.from({ length: out.length / 4 }, (_, i) => i).sort((p, q) => Math.hypot(out[p * 4], out[p * 4 + 2]) - Math.hypot(out[q * 4], out[q * 4 + 2]));
    return new Float32Array(at.slice(0, 6).flatMap((i) => out.slice(i * 4, i * 4 + 4)));
  }
  /** Something cut in two or cut down: seconds since, 99 if it was like that already, -1 if whole. */
  private cutAge(v: SunView, id: string) {
    const at = this.cutAt[id];
    return v.props[id] ? (at === undefined ? 99 : this.t - at) : -1;
  }
  private forts(items: Item[], v: SunView, x: number, y: number, z: number, dt: number) {
    const two = (mesh: string, q0: Q4, p0: V3, q1: Q4, p1: V3, o: Partial<Item> = {}) => {
      const m = new Float32Array(32);
      matrix(m, 0, q0, p0);
      matrix(m, 1, q1, p1);
      items.push({ mesh: this.mesh(mesh), bones: m, ...o });
    };
    if (v.mission === "master") {
      SLABS.forEach((s, i) => {
        // The stones turn to face whoever is asking, until they have been answered.
        const age = this.cutAge(v, s.id),
          to = Math.atan2(x - s.x, z - s.z);
        this.turned[i] = age < 0 ? angleLerp(this.turned[i] ?? to, to, 1 - Math.exp(-dt * 1.1)) : (this.turned[i] ?? to);
        const q = ry(this.turned[i]),
          p = this.rel(s.x, height(s.x, s.z), s.z),
          e = age < 0 ? 0 : smooth(0, 1.6, age);
        const slide: V3 = [Math.cos(s.line) * 0.62 * e, Math.sin(s.line) * 0.62 * e - 0.35 * e * (s.line > 1.2 ? 1 : 0.5), 0.1 * e];
        two("slab:" + i, q, p, qmul(q, rz(-0.12 * e)), add(p, qrot(q, slide)), { sand: 0.35, glow: age < 0 ? 0.75 + 0.35 * Math.sin(this.t * 1.6 + i) : 0.25 });
      });
      if (["circle", "nahl", "oath"].includes(v.stage))
        for (let i = 0; i < 9; i++) {
          // They have come to watch, and to be able to say they were there.
          const a = -2.5 + i * 0.62,
            px = THAL.x + Math.sin(a) * 18.2,
            pz = THAL.z + Math.cos(a) * 18.2;
          if (a > 2.6) continue;
          const bow = v.stage === "oath" && v.props.sworn ? smooth(0.4, 2.2, v.st - v.props.sworn - i * 0.14) : 0;
          this.person(items, ["folk", "ally", "folk2"][i % 3], px, Math.max(height(px, pz), ground(px, pz, THAL.y + 1)), pz, Math.atan2(v.x - px, -(v.z - pz)), { stance: 0.2, lean: 0.4 * bow, nod: -0.4 * bow, hand: i % 3 === 1 ? { p: [0.27, 0.95, 0], q: qmul(rx(-2.6), rz(-0.1)) } : null });
        }
    }
    // The lit button beside every door there is to open here. It stays green for a breath, and goes with the door.
    const shutDoors = doorsOf(v.mission, v.stage), nextDoor = v.mission === "sovereign" ? shutDoors.find((d) => this.cutAge(v, d.id) < 0) : null;
    for (const d of shutDoors) {
      const age = this.cutAge(v, d.id), q = ry(Math.PI - d.h), o = this.rel(d.x, d.y, d.z), far = Math.hypot(...o);
      if (d.leaf && far < 160) {
        const [lx, w, h] = d.leaf, turn = age < 0 ? 0 : 1.25 * smooth(0, 1.1, age), at = this.rel(lx, d.y - 1.35, d.z), m = new Float32Array(48);
        matrix(m, 0, q, at);
        for (const s of [-1, 1]) { const hinge: V3 = [(s * w) / 2, 0, 0], t = qmul(q, ry(-s * turn)); matrix(m, s < 0 ? 1 : 2, t, add(at, sub(qrot(q, hinge), qrot(t, hinge)))); }
        items.push({ mesh: this.mesh("doorleaf:" + w + "x" + h), bones: m });
      }
      if (far > 60 || age > 0.5) continue;
      const live = d.id === "kdoor" ? BELLOWS.every((b) => v.props[b.id]) : d.id === "blastdoor" ? v.props.boom !== undefined && v.st - v.props.boom >= FALL.doors : !nextDoor || nextDoor === d, beat = 0.75 + 0.35 * Math.sin(this.t * 4);
      two("doorbutton", q, o, q, age < 0 ? o : [0, -900, 0], { glow: live ? beat : 0.12 });
      if (age >= 0) items.push({ mesh: this.mesh("doorlamp"), bones: single(q, o, 1), glow: 1.4 });
      if (live) this.puff({ x: d.x + Math.sin(d.h) * 0.16, y: d.y + 0.04, z: d.z - Math.cos(d.h) * 0.16, life: 0.05, s0: Math.min(0.8, 0.3 + far * 0.03), s1: Math.min(0.8, 0.3 + far * 0.03), ...(age < 0 ? { r: 0.7 * beat, g: 0.36 * beat, b: 0.1 } : { r: 0.12, g: 0.8, b: 0.35 }), a: -0.45, drag: 0 });
    }
    if (v.mission === "shadow") {
      TOLL_LAMPS.forEach(([lx, lz], i) => {
        const age = this.cutAge(v, "lamp" + i),
          e = age < 0 ? 0 : Math.min(1, age / 0.55) ** 2,
          p = this.rel(TOLL.x + lx, TOLL.y, TOLL.z + lz);
        two("lantern", QI, p, qmul(rz(1.4 * e), rx(age < 0 ? 0.05 * Math.sin(this.t * 1.7 + i) : 0)), add(p, [0.56 + 0.2 * e, 3.02 - 2.72 * e, 0]), { glow: age < 0 ? 1 : Math.max(0.02, 1 - age * 2.5), sand: 0.1 });
        if (age < 0) this.puff({ x: TOLL.x + lx + 0.56, y: TOLL.y + 2.7, z: TOLL.z + lz, life: 0.05, s0: Math.min(1.5, Math.hypot(...p) * 0.22), s1: Math.min(1.5, Math.hypot(...p) * 0.22), r: 0.7, g: 0.33, b: 0.1, a: -0.5, drag: 0 });
      });
      TOLL_CELLS.forEach((c, i) => {
        const age = this.cutAge(v, c.id),
          e = age < 0 ? 0 : smooth(0.15, 1.3, age),
          p = this.rel(c.x, TOLL.y, c.z),
          hinge: V3 = [0, 0, -3.05];
        const q = ry(e * 1.35);
        two("cell", q, add(p, sub(hinge, qrot(q, hinge))), qmul(q, rz(0)), add(p, [-0.25 * e, -2.4 * smooth(0, 0.5, age < 0 ? 0 : age), 0]), { glow: age < 0 ? 1 : 0.1, gone: age > 0 ? smooth(4, 6, age) : 0 });
        // Whoever is inside waits, then goes the way you came.
        if (age > 26) return;
        // Iven, the last one out, turns to the next chain first, finds nobody left on it, and then runs.
        const iven = i === 2,
          run = Math.max(0, age - (iven ? 3.6 : 1.1)) * 3.1,
          legs: V3[] = [[c.x + 5, 0, c.z], [c.x - 2.4, 0, c.z], [TOLL.x + 18.4, 0, TOLL.z + 5], [TOLL.x + 38, 0, TOLL.z + 5.6], [TOLL.x + 70, 0, TOLL.z + 26]];
        let left = run,
          at = legs[0],
          h = -Math.PI / 2;
        for (let j = 1; j < legs.length; j++) {
          const l = Math.hypot(...sub(legs[j], legs[j - 1]));
          h = Math.atan2(legs[j][0] - legs[j - 1][0], -(legs[j][2] - legs[j - 1][2]));
          at = mix3(legs[j - 1], legs[j], Math.min(1, left / l));
          if (left < l) break;
          left -= l;
        }
        const going = run > 0 ? 1 : 0;
        const look = -Math.PI / 2 + (iven && age > 0 ? 1.9 * smooth(1, 1.7, age) : 0),
          facing = going ? h : look,
          gy = ground(at[0], at[2], TOLL.y + 1);
        // A strip of the blue cloth from Teshin, on the arm.
        if (iven) items.push({ mesh: this.mesh("armCloth"), bones: single(ry(-facing), this.rel(at[0] - Math.cos(facing) * 0.24 + (going ? Math.sin(facing) * 0.1 : 0), gy + (going ? 1.28 : 1.0), at[2] - Math.sin(facing) * 0.24 - (going ? Math.cos(facing) * 0.1 : 0)), 1) });
        this.person(items, i === 1 ? "folk2" : "folk", at[0], gy, at[2], facing, going ? { pace: 1.3, phase: this.t * 8 + i, lean: 0.2 } : { crouch: 0.34, lean: 0.3, nod: age < 0 ? -0.3 : 0.1 });
      });
    }
    if (v.mission === "banners" && v.stage !== "saddle") {
      BANNERS.forEach((b, i) => {
        const p = this.rel(b.x, height(b.x, b.z), b.z),
          mine = v.stage === ["first", "second", "third"][i],
          age = mine ? this.cutAge(v, "standard" + (i + 1)) : -1;
        const ours = v.props["flag" + i] || age >= 0;
        const q = ry(0.5 + i);
        if (!ours) two("throneFlag", q, p, q, add(p, [0, 8.4, 0]));
        else {
          const up = v.props["flag" + i] ? 1 : clamp(v.props.hold ?? 0, 0, 1);
          this.flagUp[i] = lerp(this.flagUp[i] ?? up, up, 1 - Math.exp(-dt * 4));
          // The first one goes up the wrong way round. Somebody puts it right once Ren has gone on.
          const wrong = i ? 0 : v.stage === "first" ? 1 : v.stage === "second" ? 1 - smooth(4, 5, v.st) : 0;
          two("freeFlag", q, p, qmul(q, rz(Math.PI * wrong)), add(p, [0, lerp(5.2, 8.4, this.flagUp[i]) - 3.6 * wrong, 0]));
          if (age >= 0 && age < 3) two("throneFlag", q, add(p, [0, -40, 0]), qmul(q, rx(-1.3 * smooth(0, 1.2, age))), add(p, [0.6 * age, 8.4 - 7.6 * Math.min(1, age / 1.1) ** 2, 0]), { gone: smooth(1.8, 3, age) });
        }
        // The ground that has to be held, drawn in dust.
        if (mine && age >= 0 && !v.props.raised)
          for (let j = 0; j < 2; j++) {
            if (Math.random() > dt * 40) continue;
            const a = Math.random() * 6.283,
              gx = b.x + Math.cos(a) * BANNER_REACH,
              gz = b.z + Math.sin(a) * BANNER_REACH;
            this.puff({ x: gx, y: height(gx, gz) + 0.1, z: gz, vy: 0.7, life: 1, s0: 0.06, s1: 0.02, r: 6, g: v.props.contest ? 1.2 : 3.4, b: v.props.contest ? 0.4 : 1.2, a: -0.8, drag: 0 });
          }
      });
      if (v.stage === "garrison")
        for (let i = 0; i < 24; i++) {
          // Those who gave up: on their knees with their spears laid down, until they are told.
          const gx = SAEL.x - 23 - Math.floor(i / 8) * 3.2 + 0.5 * Math.sin(i * 7),
            gz = SAEL.z - 10.5 + (i % 8) * 3 + 0.5 * Math.cos(i * 5),
            up = v.props.sworn && v.props.answer === 0 ? smooth(0.8, 2.6, v.st - v.props.sworn - (i % 5) * 0.25) : 0;
          this.person(items, "infantry", gx, height(gx, gz), gz, Math.atan2(v.x - gx, -(v.z - gz)), { crouch: 0.44 * (1 - up), lean: 0.35 * (1 - up), nod: -0.35 * (1 - up), stance: 0.5, hand: { p: mix3([0.34, 0.16, -0.5], [0.3, 0.86, -0.1], up), q: up > 0.5 ? QI : qmul(ry(-1.2), rx(-1.52)) }, twist: -0.1 }, { shadow: this.r.quality === "high" });
        }
      // The rest of the war, further off: nobody you can reach.
      if (!this.lean)
        for (let i = 0; i < 6; i++) {
          const a = 0.5 + i * 0.95,
            R = 62 + (i % 3) * 9,
            cx = SAEL.x + Math.sin(a) * R,
            cz = SAEL.z - Math.cos(a) * R;
          if (Math.hypot(cx - x, cz - z) < 24 || cx < SAEL.x - 44) continue;
          const beat = (this.t * 0.7 + i * 0.37) % 2;
          for (const sd of [-1, 1] as const) {
            const h = a + (sd > 0 ? Math.PI / 2 : -Math.PI / 2),
              f = forward(h),
              px = cx - f[0] * 1.25,
              pz = cz - f[2] * 1.25,
              mine = beat < 1 === sd > 0,
              t = beat % 1;
            const done = v.stage === "garrison" || v.stage === "marshal";
            const pose = foeHand("infantry", done ? "patrol" : mine ? (t < 0.6 ? "wind" : "strike") : "circle", t < 0.6 ? t / 0.6 : (t - 0.6) / 0.4, i % 2 ? 0 : Math.PI / 2, null, false);
            this.person(items, sd > 0 ? (i % 2 ? "ally" : "ally2") : "infantry", px, height(px, pz), pz, h, { hand: { p: pose.p, q: pose.q }, twist: pose.twist, lean: pose.lean, crouch: pose.crouch, stance: 0.9 }, { shadow: false });
          }
          if (Math.random() < dt * 2.5) this.dust(cx, height(cx, cz) + 0.3, cz, 1, 2.4, 1.5, 0.3, 2.2);
        }
    }
    if (v.mission === "banners") {
      const c = siteAt("city");
      items.push({ mesh: this.mesh("warship"), bones: single(ry(0.8 + this.t * 0.002), this.rel(c.x + 160, c.level + 560, c.z - 60), 1.5), shadow: false });
      if (v.stage === "saddle" && v.ride) {
        const f = forward(this.yaw),
          r = rightOf(this.yaw),
          q = ry(-this.yaw);
        for (const sd of [-1, 1]) items.push({ mesh: this.mesh("anchor"), bones: single(qmul(q, qmul(rx(0.25), rz(sd * 0.12))), this.rel(x + f[0] * 1.05 + r[0] * 0.46 * sd, y + 0.02, z + f[2] * 1.05 + r[2] * 0.46 * sd)) });
        ["nahl", "ally", "ally2"].forEach((s, i) => this.person(items, s, ...onBack(this.spine, SADDLE - 4.4 - i * 1.9, [1.9, -1.8, 1.2][i]).p, this.yaw + 0.1, { crouch: 0.42, lean: 0.35, stance: 0.9, cape: [0.7 + 0.2 * Math.sin(this.t * 3 + i), 1.1 + 0.3 * Math.sin(this.t * 3.7 + i)], side: -v.ride!.steer * 0.15 }));
      }
    }
  }
  /** The Field of Mirrors, and the light on it. */
  field = new FieldView();
  places = new PlacesView();
  private turned: number[] = [];
  private flagUp: number[] = [];
  /** Mission props that move or change. */
  private setpieces(items: Item[], a: SunView, b: SunView, k: number, v: SunView, x: number, y: number, z: number, yaw: number, dt: number) {
    const put = (mesh: string, q: Q4, p: V3, s = 1, o: Partial<Item> = {}) => items.push({ mesh: this.mesh(mesh), bones: single(q, p, s), ...o });
    if (v.mission === "ashes" && v.stage === "fall") {
      // The ship around you, and the lever between your knees.
      const view = viewRotation(this.yaw * 1, this.pitch);
      void view;
      const lean = viewRotation(this.yaw, clamp(this.pitch, -0.4, 0.2) * 0.35);
      const m = new Float32Array(32);
      matrix(m, 0, lean, qrot(lean, [0, -0.06, 0]));
      const lever = v.props.lever ? 0.75 : -0.25;
      this.charm += (lever - this.charm) * Math.min(1, dt * 7);
      matrix(m, 1, qmul(lean, rx(this.charm)), qrot(lean, [0.62, -0.74, -1]));
      items.push({ mesh: this.mesh("cockpit"), bones: m, view: false, shadow: false });
      if (v.campaign === "reenacted") this.orris.grip = ArchiveView.fall(items, { mesh: (n) => this.mesh(n), t: this.t, dt, low: this.lean, puff: (p) => this.puff(p), eye: [this.eye[0], this.eye[1], this.eye[2]] }, v, lean, m);
    }
    if (v.mission === "ashes" && v.stage !== "fall" && !v.props.gone) {
      if (!v.props.katana && v.stage !== "blade") {
        const q = qmul(rx(-0.18), rz(0.1));
        const m = new Float32Array(32);
        matrix(m, 0, q, this.rel(0.95, WRECK.y + 0.86, 3.4));
        matrix(m, 1, QI, this.rel(0.96, WRECK.y + 0.69, 3.43));
        items.push({ mesh: this.mesh("katana"), bones: m, glow: 1.2 + 0.5 * Math.sin(this.t * 2) });
      }
      OBSTACLES.forEach((o, i) => {
        const at = this.cutAt[o.id];
        const age = v.props[o.id] ? (at === undefined ? 99 : this.t - at) : -1;
        if (age > 9) return;
        const m = new Float32Array(48),
          p: V3 = this.rel(0, WRECK.y, o.z);
        matrix(m, 0, QI, p);
        const e = age < 0 ? 0 : Math.min(1, age / 0.75) ** 2;
        const swing = Math.sin(this.t * 1.3 + i) * (i === 0 ? 0.02 : 0);
        if (i === 0) {
          matrix(m, 1, rx(swing + (age > 0 ? 0.35 * Math.exp(-age) * Math.sin(age * 5) : 0)), add(p, [0, 0, 0]));
          matrix(m, 2, qmul(rx(-e * 1.45), rz(0)), add(p, [0, 0.03 - e * 0.01, -e * 0.4]));
        } else if (i === 1) {
          matrix(m, 1, rz(e * 0.34), add(p, [-0.16 * e, -0.55 * e, 0]));
          matrix(m, 2, rz(-e * 0.34), add(p, [0.16 * e, -0.55 * e, 0]));
        } else {
          matrix(m, 1, rx(-e * 0.2), add(p, [0, e * 0.5, -e * 0.9]));
          matrix(m, 2, rx(e * 1.5), add(p, [0, 0.04 * e, -e * 0.2]));
        }
        items.push({ mesh: this.mesh(["cables", "strut", "plating"][i]), bones: m });
      });
    }
    const l = lerp(a.props.lander ?? 0, b.props.lander ?? 0, k);
    if (v.mission === "ashes" && (l > 0 || v.stage === "patrol") && v.stage !== "fall") {
      const e = 1 - (1 - l) ** 2.2,
        lx = lerp(330, 58, e),
        lz = lerp(-420, -96, e),
        gy = height(58, -96);
      const ly = gy + 0.35 + (1 - e) * 130;
      const q = qmul(ry(-lerp(-2.4, Math.PI, smooth(0.3, 1, l))), rx((1 - l) * 0.22 * Math.sin(l * 5)));
      put("lander", q, this.rel(lx, ly, lz), 1, { sand: l >= 1 ? 0.35 : 0 });
      if (l < 1) {
        for (const sx of [-1, 1]) {
          const w = add([lx, ly, lz], qrot(q, [sx * 5.7, 4, 5.3]));
          this.puff({ x: w[0], y: w[1], z: w[2], life: 0.12, s0: 0.8, s1: 0.4, r: 6, g: 2.6, b: 0.9, a: -0.8, drag: 0 });
        }
        if (ly < gy + 40 && Math.random() < dt * 60) this.dust(lx, gy + 0.5, lz, 3, 3.2, 11, 0.4, 2);
      }
    }
    if (b.sled) {
      const s = b.sled,
        s0 = a.sled ?? s;
      const h = angleLerp(s0.h, s.h, k);
      const q = qmul(ry(-h), qmul(rx(lerp(s0.pit, s.pit, k)), rz(-lerp(s0.rol, s.rol, k))));
      put("sled", q, add(this.rel(x, y, z), qrot(q, [0, 0, -0.42])));
      // Hands on the bar.
      if (!this.base3) for (const sd of [1, -1] as const) {
        const grip = add(this.rel(x, y, z), qrot(q, [sd * 0.33, 0.045, -1.14]));
        const iv = qinv(viewRotation(yaw, this.pitch));
        const g2 = qrot(iv, grip);
        items.push({ mesh: this.mesh(sd > 0 ? "arm:r" : "arm:l"), bones: poseArm(g2, norm(add([sd, 0.16 * sd * -1, 0], [0, 0, 0])), [sd * 0.42, -0.62, 0.16], sd, viewRotation(yaw, this.pitch)), glow: 1 });
      }
    }
    if (v.mission === "horizon" || v.stage === "dive")
      courseOf(v.mission).gates.forEach((g, i) => {
        const n = b.sled ? b.sled.gate : v.stage === "arrive" ? 99 : 0;
        if (Math.hypot(g.x - x, g.z - z) > 1400) return;
        const at = this.rel(g.x, height(g.x, g.z), g.z),
          m = new Float32Array(32);
        matrix(m, 0, ry(-g.h), at);
        matrix(m, 1, ry(-g.h), at, 1);
        items.push({ mesh: this.mesh("lamps"), bones: m, glow: i < n ? 0.12 : i === n ? 2.6 + Math.sin(this.t * 7) * 0.5 : 1 });
        if (i === n)
          for (const sd of [-1, 1]) {
            const r = rightOf(g.h),
              gx = g.x + r[0] * 17 * sd,
              gz = g.z + r[2] * 17 * sd;
            const top = height(g.x, g.z) + 16.2;
            this.puff({ x: gx, y: top, z: gz, life: 0.05, s0: 4.4, s1: 4.4, r: 1.6, g: 0.8, b: 0.28, a: -1, drag: 0 });
            // Signal smoke from the next pair, seen from two dunes away.
            if (Math.random() < dt * 9) this.puff({ x: gx, y: top + 1.5, z: gz, vx: 1.6 + Math.random(), vy: 6.5 + Math.random() * 2.5, vz: 1, life: 7, s0: 1.1, s1: 7.5, r: 0.2, g: 0.07, b: 0.055, a: 0.6, drag: 0.12, fall: 0 });
          }
      });
    this.forts(items, v, x, y, z, dt);
    if (v.mission === "back") {
      // The Throne's gunship, and the ships over the city.
      const rd = v.ride;
      const c = siteAt("city");
      put("warship", ry(0.8 + this.t * 0.002), this.rel(c.x + 160, c.level + 560, c.z - 60), 1.5, { shadow: false });
      if (rd && rd.s > 3020 && rd.s < 4000) {
        const rs = a.ride && Math.abs(a.ride.s - rd.s) < 60 ? lerp(a.ride.s, rd.s, k) : rd.s,
          lost = v.props.blind ? Math.max(0, this.shownAt - v.props.blind) : 0;
        const at = gunshipAt(rs, rd.off, this.shownAt),
          h0 = Math.atan2(x - at[0], -(z - at[2]));
        // Blinded, it staggers, trails smoke, and turns for home.
        const away = rightOf(h0),
          run = lost * lost * 2.6,
          p: V3 = [at[0] + away[0] * run, at[1] + Math.min(90, lost * lost * 1.1) - 5 * Math.sin(Math.min(3.14, lost * 2.2)), at[2] + away[2] * run],
          h = h0 - smooth(0.3, 2.6, lost) * 1.5;
        if (lost < 14) put("lander", qmul(ry(-h), qmul(rx(-0.2), rz(lost ? 0.35 * smooth(0, 1.2, lost) + 0.12 * Math.sin(lost * 9) * Math.exp(-lost) : 0))), this.rel(...p), 1.7, { shadow: false });
        if (lost && lost < 12 && Math.random() < dt * 40) this.puff({ x: p[0], y: p[1] + 1, z: p[2], vy: 2, life: 3.2, s0: 1.6, s1: 6, r: 0.1, g: 0.075, b: 0.06, a: 0.55, drag: 0.6 });
        // Its engines press down on the desert: sand runs out from under it in a ring.
        const under = height(p[0], p[2]),
          low = p[1] - under;
        if (low < 70 && lost < 6)
          for (let i = 0, n = dt * 46 * (1 - low / 70) * this.thrown; i < n || Math.random() < n - i; i++) {
            const u = Math.random() * 6.283,
              q = 4 + Math.random() * 7;
            this.puff({ x: p[0] + Math.cos(u) * q, y: under + 0.5, z: p[2] + Math.sin(u) * q, vx: Math.cos(u) * 15, vy: 1 + Math.random() * 2, vz: Math.sin(u) * 15, life: 1.5, s0: 1.2, s1: 4.5, a: 0.34, drag: 1.3 });
          }
        if (!lost) {
          // Its eye: always lit, brighter as it gathers. It is what a stored noon is for.
          const f = norm(sub([x, y + 1.6, z], p)),
            q = add(p, scale3(f, 6)),
            sz = 1.1 + 1.9 * rd.bolt;
          this.puff({ x: q[0], y: q[1], z: q[2], life: 0.05, s0: sz, s1: sz, r: 8, g: 1.6 + 1.4 * (1 - rd.bolt), b: 0.5, a: -(0.45 + 0.55 * rd.bolt), drag: 0 });
          if (rd.bolt > 0.9) this.threads.push({ a: q, b: [x, y + 1.6, z], t: this.t - 0.12, k: "bolt" });
        }
      }
      if (rd && !["call", "board", "sprint", "prepare"].includes(v.stage)) {
        // Two anchors and their ropes, under your hands.
        const f = forward(yaw),
          q = ry(-yaw),
          r = rightOf(yaw);
        for (const sd of [-1, 1]) put("anchor", qmul(q, qmul(rx(0.25), rz(sd * 0.12))), this.rel(x + f[0] * 1.05 + r[0] * 0.46 * sd, y + 0.02, z + f[2] * 1.05 + r[2] * 0.46 * sd));
        const [nx, ny, nz] = onBack(this.spine, SADDLE - 4.4, 1.9).p;
        this.person(items, "nahl", nx, ny, nz, yaw + 0.1, { crouch: 0.42, lean: 0.35, stance: 0.9, cape: [0.7 + 0.2 * Math.sin(this.t * 3), 1.1 + 0.3 * Math.sin(this.t * 3.7)], side: -rd.steer * 0.15 });
      }
      if (v.stage === "board" && rd) {
        const f = forward(yaw);
        const e = v.props.up ? 1 : 0;
        put("anchor", qmul(ry(-yaw), rx(-0.6 + e)), this.rel(x + f[0] * 1.1, y + 0.9, z + f[2] * 1.1));
      }
    }
  }
  private people(items: Item[], v: SunView, _dt: number) {
    if (v.mission === "horizon" && v.stage === "mount") {
      const c = SLED_START;
      this.person(items, "folk2", c.x - 3.4, height(c.x - 3.4, c.z + 2.6), c.z + 2.6, Math.atan2(v.x - c.x + 3.4, -(v.z - c.z - 2.6)), {});
      this.person(items, "folk", c.x - 14, height(c.x - 14, c.z + 7), c.z + 7, 2.2, { crouch: 0.02 });
      this.person(items, "folk", c.x - 16.5, height(c.x - 16.5, c.z + 5.4), c.z + 5.4, 1.1);
    }
    if (v.mission === "horizon" && v.stage === "arrive") {
      const w = siteAt("well");
      const list: [number, number, string][] = [[-4, -1.5, "folk2"], [-5.2, 1.6, "folk"], [2.4, 4.6, "folk"], [-1, 5.2, "folk2"], [5.6, -3, "folk"], [-7.5, 5, "folk"]];
      list.forEach(([x, z, s], i) => {
        const px = w.x + x,
          pz = w.z + z;
        this.person(items, s, px, height(px, pz), pz, i < 3 ? Math.atan2(v.x - px, -(v.z - pz)) : i * 1.7, { nod: v.props.given && i < 3 ? -0.45 * smooth(0, 1, v.st - v.props.given) : 0, lean: v.props.given && i < 3 ? 0.35 * smooth(0, 1.4, v.st - v.props.given) : 0 });
      });
    }
    if (v.mission === "back" && ["prepare", "call"].includes(v.stage)) {
      const d = siteAt("drum"),
        px = d.x + 2.6,
        pz = d.z - 3.2;
      this.person(items, "nahl", px, height(px, pz), pz, Math.atan2(v.x - px, -(v.z - pz)), { stance: 0.4 });
    }
  }
  /** A friend: the same body and the very blade pose their phone or keys are giving the server. */
  private friend(items: Item[], a: FriendView, b: FriendView, k: number, riding: boolean, dt: number) {
    if (Math.hypot(a.x - b.x, a.z - b.z) > 12) k = 1;
    const x = lerp(a.x, b.x, k),
      y = lerp(a.y, b.y, k),
      z = lerp(a.z, b.z, k),
      yaw = angleLerp(a.yaw, b.yaw, k),
      style = b.seat ? "blade" + b.seat : "ren";
    const at = this.actor({ id: -1 - b.seat, x, z });
    const dx = x - at.x,
      dz = z - at.z,
      gone = Math.hypot(dx, dz);
    at.x = x;
    at.z = z;
    if (b.sled) {
      const s = b.sled,
        s0 = a.sled ?? s,
        q = qmul(ry(-angleLerp(s0.h, s.h, k)), qmul(rx(lerp(s0.pit, s.pit, k)), rz(-lerp(s0.rol, s.rol, k))));
      items.push({ mesh: this.mesh("sled"), bones: single(q, add(this.rel(x, y, z), qrot(q, [0, 0, -0.42]))) });
      const seat = qrot(q, [0, -0.2, 0.25]);
      this.person(items, style, x + seat[0], y + seat[1] - 0.12, z + seat[2], angleLerp(s0.h, s.h, k), { crouch: 0.46, lean: 0.75, nod: -0.5, side: -s.rol * 0.4, stance: 0.8, cape: [0.8 + 0.15 * Math.sin(this.t * 9), 1.3], hand: { p: [0.3, 0.72, -0.62], q: rx(-1.2) } });
      if (!s.air) this.ruts("s" + b.seat, x, z, s.h, s.drift);
      if (!s.air && s.sp > 8 && Math.random() < dt * 40) this.dust(x, y - 0.6, z, 2, 1.1, 4, 0.4);
      return;
    }
    const go = dt > 0 && gone < 6 ? clamp(gone / dt / 2.6, 0, 1.2) : 0;
    at.pace += (go - at.pace) * Math.min(1, dt * 8);
    if (gone < 6) at.phase += gone * (Math.PI / stride(gone / Math.max(dt, 1e-3)));
    if (gone > 0.004) {
      const c = Math.cos(yaw),
        s = Math.sin(yaw);
      at.go = [lerp(at.go[0], (dx * c + dz * s) / gone, Math.min(1, dt * 8)), lerp(at.go[1], -(dx * s - dz * c) / gone, Math.min(1, dt * 8))];
    }
    const cl = (at.cloth ??= new Cloth()),
      sp2 = gone < 6 ? gone / Math.max(dt, 1e-3) : 0;
    cl.step(dt, riding ? 7 : -at.go[1] * sp2 + (b.dodge ? 3 : 0), at.go[0] * sp2, yaw, this.gust(x, z, yaw, this.windNow));
    const blow = this.opt.cloth ? cl.blow : 0;
    const cape: [number, number] = this.opt.cloth ? cl.cape : riding ? [0.7 + 0.2 * Math.sin(this.t * 3 + x), 1.1 + 0.3 * Math.sin(this.t * 3.7 + z)] : [0.15 + at.pace * 0.25, 0.3 + at.pace * 0.4];
    if (b.down) return this.person(items, style, x, y, z, yaw, kneeling(b.down));
    const q = slerp(a.bq, b.bq, k),
      p = mix3(a.bp, b.bp, k),
      gun = isGun(b.arm) ? gunHold(b.arm, lerp(a.aim, b.aim, k), lerp(a.pitch, b.pitch, k), b.off) : null;
    const st = (at.stance ??= new Stance());
    st.step(b.pose, dt);
    const now = this.held?.b ?? null, own = now ? this.deeds.read(now, { seat: b.seat, busy: !!b.sw || b.guard || !!b.dodge || !!b.pose || b.arm !== "blade", dodge: b.dodge }, dt) : null,
      laid = (o: Partial<Body>) => (own && now ? deedBody(own, now, o) : o);
    if (!riding) {
      // The same body as the player's own, moved by the same rules.
      const me = (at.fighter ??= new Fighter()), sw = b.sw ?? null, foe = (this.view?.foes ?? []).some((f) => f.seen && f.s !== "dead" && f.k !== "dummy" && Math.hypot(f.x - x, f.z - z) < 8);
      if (gone > 0.004 && gone < 6) at.to = angleLerp(at.to ?? yaw, Math.atan2(dx, -dz), Math.min(1, dt * 10));
      const o = me.step(dt, { yaw, pitch: lerp(a.pitch, b.pitch, k), to: at.to ?? yaw, speed: at.pace * 2.6 * (sp2 > 3.2 ? sp2 / 3.2 : 1), phase: at.phase, sw, guard: b.guard, drawn: b.drawn, iai: b.iai, dodge: b.dodge, bq: q, bp: p, live: b.drawn && Math.hypot(...sub(p, REST)) > 0.06, square: !!gun || foe || !!b.pose, air: y - ground(x, z, y + 0.4) > 0.3, hurt: 0 });
      this.person(items, style, x, y, z, me.h, laid(st.over({
        pace: Math.min(1, at.pace), phase: at.phase, slope: this.lay(x, y, z, me.h), ...o, cape, blow,
        ...(gun ? { hand: gun.hand, two: b.two, fore: gun.fore, twist: gun.twist, stance: 0.7, turn: 0, run: 0 } : {}), ...(!gun && !b.drawn ? { sheath: HIP } : {}),
        ...(b.iai > 0.05 && !b.drawn && !sw ? iaiBody(smooth(0, 1, b.iai)) : {}),
        ...(b.dodge ? this.tumble(b.dodge, x, y, z, me.h) : {}),
      }, this.t)), {}, b.arm);
      return;
    }
    this.person(items, style, x, y, z, yaw, laid(st.over({
      pace: riding ? 0 : Math.min(1, at.pace), phase: at.phase, go: at.go, cape, blow, lean: riding ? 0.3 : 0.06, crouch: riding ? 0.38 : b.guard ? 0.05 : 0.02, stance: riding ? 0.9 : b.guard || b.sw ? 0.7 : 0.3,
      twist: b.sw ? 0.3 * b.sw.dx * (b.sw.f - 0.4) : 0, nod: lerp(a.pitch, b.pitch, k) * 0.5, hand: gun ? gun.hand : b.drawn ? { p: add([0, 1.56, 0], p), q } : null, ...(!gun && !b.drawn ? { sheath: HIP } : {}), two: gun ? b.two : b.two && b.drawn && !riding, ...(gun ? { fore: gun.fore, twist: gun.twist, stance: 0.7 } : {}),
      ...(riding ? {} : { slope: this.lay(x, y, z, yaw) }),
      ...(b.iai > 0.05 && !b.drawn && !b.sw ? iaiBody(smooth(0, 1, b.iai)) : {}),
      ...(b.dodge ? this.tumble(b.dodge, x, y, z, yaw) : {}),
    }, this.t)), {}, b.arm);
  }
  /** A body's bones. Far off, every other picture moves the last pose along instead of working out a new one. */
  private bonesOf(at: Actor, body: Body, near: number): Float32Array {
    const far = [25, 60, 1e9][this.gfx.q.people],
      m = at.bones;
    if (m && at.from && near > far && (at.skip = !at.skip)) {
      const d = sub(body.p, at.from);
      for (let i = 12; i < m.length; i += 16) (m[i] += d[0]), (m[i + 1] += d[1]), (m[i + 2] += d[2]);
      at.from = [...body.p];
      return m;
    }
    at.from = [...body.p];
    return (at.bones = poseBody(body));
  }
  private foe(items: Item[], a: FoeView, b: FoeView, k: number, v: SunView, dt: number) {
    // Somebody off the war's roll, one picture after it: they stayed behind on Orris.
    if (b.man !== undefined && !atWar(v.mission)) return;
    const at = this.actor(b),
      far = Math.hypot(a.x - b.x, a.z - b.z) > 6;
    // Out of the ranks a moment ago: from where they were seen standing, not from where the roll has them.
    if (at.ease === undefined) at.ease = b.man !== undefined && b.man >= 0 ? this.orris.front.ranks.taken(b.man, b.x - SHORE.x, b.z - SHORE.z) : null;
    if (at.ease && Math.hypot(...at.ease) < 0.01) at.ease = null;
    const eased = at.ease;
    if (eased) (eased[0] *= Math.exp(-dt / 0.4)), (eased[1] *= Math.exp(-dt / 0.4));
    const x = (far ? b.x : lerp(a.x, b.x, k)) + (eased?.[0] ?? 0),
      y = far ? b.y : lerp(a.y, b.y, k),
      z = (far ? b.z : lerp(a.z, b.z, k)) + (eased?.[1] ?? 0),
      h = angleLerp(a.h, b.h, k);
    // Steps come from distance really covered.
    const dx = x - at.x,
      dz = z - at.z,
      sp = Math.hypot(dx, dz) / dt;
    at.x = x;
    at.z = z;
    const go = clamp(sp / 2.2, 0, 1);
    at.pace += (go - at.pace) * Math.min(1, dt * 8);
    const c = Math.cos(h),
      s = Math.sin(h);
    if (sp > 0.25) {
      const l = Math.hypot(dx, dz);
      const r = (dx * c + dz * s) / l,
        bk = -(dx * s - dz * c) / l;
      at.go = [lerp(at.go[0], r, Math.min(1, dt * 8)), lerp(at.go[1], bk, Math.min(1, dt * 8))];
    }
    at.phase += Math.hypot(dx, dz) * (b.k === "stalker" ? 3.6 : 3.3 / LONG[b.k]);
    const near = Math.hypot(x - this.eye[0], z - this.eye[2]);
    if (near < 26 && b.k !== "stalker" && b.s !== "under" && b.s !== "dead" && y < height(x, z) + 0.08) {
      const big = LONG[b.k];
      if (this.tracks.walked(b.id, x, z, sp > 0.4 ? Math.atan2(dx, -dz) : h, at.phase, this.t, big) && (sp > 3 || big > 1.3)) this.dust(x, y + 0.05, z, Math.ceil(2 * big * this.thrown), 0.25 * big, 0.7 * big, 0.3, 0.8);
    }
    // Where a great blow comes down, the sand remembers it.
    if (b.s === "wind") at.heavy = b.area && ((b.tell ?? 0) > 0 || b.wide === Math.PI) ? (b.wide! > 3 ? -b.area : b.area) : 0;
    else if (b.s === "strike" && at.heavy && b.f > 0.45) {
      const m = Math.abs(at.heavy),
        fw = forward(h),
        ring = at.heavy < 0;
      at.heavy = 0;
      const px = x + (ring ? 0 : fw[0] * m * 0.72),
        pz = z + (ring ? 0 : fw[2] * m * 0.72);
      if (near < 40 && ground(px, pz, y + 0.5) < height(px, pz) + 0.05) {
        if (ring) this.tracks.scar(px, pz, h, m * 0.9, 0.5, this.t, true);
        else this.tracks.scar(px, pz, h, 1.9 * LONG[b.k], 0.13 * LONG[b.k], this.t);
        for (let i = 0; i < (ring ? 40 : 16) * this.thrown; i++) {
          const u = ring ? Math.random() * 6.283 : h + (Math.random() - 0.5) * 1.4,
            q = ring ? m * (0.5 + 0.45 * Math.random()) : Math.random() * 0.7;
          this.puff({ x: px + Math.sin(u) * q, y: y + 0.08, z: pz - Math.cos(u) * q, vx: Math.sin(u) * 2.4, vy: 2 + Math.random() * 3.4, vz: -Math.cos(u) * 2.4, life: 0.9, s0: 0.14, s1: 0.8, a: 0.5, drag: 1.2, fall: 8 });
        }
      }
    }
    at.flash = Math.max(0, at.flash - dt * 7);
    at.glint = Math.max(0, at.glint - dt * 1.6);
    // A blow knocks the body along its line; a stiff spring brings it back.
    const kn = at.knock;
    for (const i of [0, 1] as const) {
      kn[i + 2] += (-kn[i] * 190 - kn[i + 2] * 17) * dt;
      kn[i] = clamp(kn[i] + kn[i + 2] * dt, -0.6, 0.6);
    }
    if (b.k === "nahl" && b.s === "under") {
      // Under the sand: only what she pushes up.
      if (Math.random() < dt * 60) this.dust(x, y + 0.12, z, 2, 0.6, 1.3, 0.55, 0.9);
      return;
    }
    const gone = b.s === "dead" && (!v.mission.startsWith("r_") || atWar(v.mission)) && !BIG.has(b.k) && b.k !== "castellan" ? smooth(16, 21.5, b.a) : 0;
    const flash: Item["flash"] = at.flash > 0 ? [2.6, 1.6, 0.8, at.flash * 0.4] : [0, 0, 0, 0];
    const f = a.s === b.s ? lerp(a.f, b.f, k) : b.f;
    if (b.k === "stalker") {
      const under = b.s === "under";
      const p = this.rel(x, y - (under ? 0.86 : 0) - gone * 0.4, z);
      items.push({ mesh: this.mesh("stalker"), bones: poseStalker(p, h, b.s, f, b.a, at.phase, at.pace, this.t), sand: 0.5, flash, gone });
      if (under || sp > 3) this.dust(x, y + 0.1, z, Math.random() < dt * (under ? 34 : 12) ? 1 : 0, 0.7, 1.2, 0.5, 1.1);
      return;
    }
    if (b.k === "dummy") {
      const m = new Float32Array(32),
        root = ry(-h),
        p = this.rel(x, y, z);
      const wob = b.s === "stagger" ? 0.16 * Math.sin(b.a * 26) * Math.exp(-b.a * 6) : 0;
      matrix(m, 0, qmul(root, rx(-wob)), p);
      const g = b.g ?? 9;
      const want = g > 8 ? Math.PI / 2 : Math.atan2(Math.sin(g), -Math.cos(g)) - Math.PI / 2;
      at.pace = lerp(at.pace, want, 1);
      at.cape[0] += Math.atan2(Math.sin(2 * (want - at.cape[0])), Math.cos(2 * (want - at.cape[0]))) * 0.5 * Math.min(1, dt * 9);
      at.cape[1] += ((g > 8 ? 0.62 : 1.24) - at.cape[1]) * Math.min(1, dt * 7);
      matrix(m, 1, qmul(root, rz(at.cape[0])), add(p, qrot(root, [0, at.cape[1], -0.3])));
      items.push({ mesh: this.mesh("dummy"), bones: m, flash });
      return;
    }
    const thrust = b.c > 8;
    const pose = foeHand(b.k, b.s, f, b.c, b.g, thrust);
    // Follow the pose closely in a blow, loosely otherwise.
    const tau = b.s === "strike" ? 0.018 : b.s === "wind" ? 0.06 : b.s === "stagger" ? 0.045 : 0.12;
    const e = 1 - Math.exp(-dt / tau);
    at.q = slerp(at.q, pose.q, e);
    at.p = mix3(at.p, pose.p, e);
    const size = LONG[b.k];
    const run = clamp(sp / 4, 0, 1);
    if (this.opt.cloth && near < [0, 18, 45][this.gfx.q.cloth]) {
      const cl = (at.cloth ??= new Cloth());
      cl.step(dt, -at.go[1] * Math.min(sp, 9) + (b.s === "strike" ? 2 : 0), at.go[0] * Math.min(sp, 9), h + (kn[0] * 0.4), this.gust(x, z, h, this.windNow));
      at.cape = cl.cape;
    } else {
      at.cape[0] += (0.1 + run * 0.5 - at.cape[0]) * Math.min(1, dt * 5);
      at.cape[1] += (0.16 + run * 0.95 + 0.06 * Math.sin(this.t * 2.1) - at.cape[1]) * Math.min(1, dt * 3.4);
    }
    const body: Body = {
      ...restBody(), p: this.rel(x, y, z), h, scale: size, crouch: pose.crouch, lean: pose.lean + run * 0.12 - kn[1], twist: pose.twist - kn[0] * 1.3, time: this.t + b.id, hand: b.k === "guardian" ? { p: add(at.p, [0.06, 0, 0]), q: at.q } : { p: at.p, q: at.q },
      side: kn[0] * 0.8, ...(guarded(b) ? { shield: b.s === "broken" || b.s === "stagger" || b.s === "dead" ? 0 : b.s === "patrol" || b.s === "idle" ? 0.45 : thrust ? 1.15 : b.s === "wind" || b.s === "strike" ? 0.55 : 1 } : {}),
      two: !["duelist", "partner", "guardian", "warden", "castellan", "ally", "mirror", "governor"].includes(b.k), phase: at.phase, pace: at.pace, slope: near < 30 ? this.lay(x, y, z, h) : undefined, go: at.go, stance: b.s === "patrol" || b.s === "idle" ? 0 : 1 - at.pace * 0.6, cape: [...at.cape], blow: this.opt.cloth ? (at.cloth?.blow ?? 0) : 0, turn: 0,
    };
    if (b.k === "guardian" && !b.seen) {
      // Waiting, kneeling, taken for a statue.
      body.crouch = 0.4;
      body.lean = 0.35;
      body.nod = -0.5;
      body.hand = { p: [0.24, 0.5, -0.32], q: at.q };
    }
    // Tavi, two fingers on the plate of her other arm, and not a step missed.
    if (b.man === KNOWN.tavi && v.props.kidback > 0 && v.stage === "inspect") { const u = v.st - v.props.kidback, up = smooth(-0.1, 0.15, u) * (1 - smooth(0.7, 1.2, u)); if (up > 0.01) body.left = mix3(body.left ?? [-0.26, 0.86, -0.1], [0.12, 1.12 + 0.05 * Math.abs(Math.sin((u / 0.3) * Math.PI)), -0.36], up); }
    // An inspector who has had enough puts it down and kneels. Nobody is killed over a slip of paper.
    const war = atWar(v.mission), quit = v.mission.startsWith("r_") && !war && b.k === "infantry";
    if (b.s === "dead" && quit) {
      const down = smooth(0.2, 1.1, b.a);
      body.crouch = 0.46 * down;
      body.lean = 0.12 * down;
      body.nod = 0.3 * down;
      body.pace = 0;
      body.two = false;
      body.hand = { p: [0.3, lerp(1, 0.72, down), -0.3], q: rx(-1.2) };
      body.left = [-0.3, lerp(1, 0.72, down), -0.3];
    } else if (b.s === "dead") {
      const down = smooth(0.35, 1.05, b.a);
      body.crouch = 0.42 * smooth(0, 0.4, b.a) * (1 - down * 0.8);
      body.stance = 0.6;
      body.pace = 0;
      if (BIG.has(b.k)) {
        body.crouch = 0.46 * smooth(0, 0.8, b.a);
        body.lean = 0.5 * smooth(0.2, 1.4, b.a);
        body.nod = -0.6 * smooth(0.4, 1.4, b.a);
      } else {
        body.tilt = qmul(rz((b.id % 2 ? 0.3 : -0.3) * down), rx((b.id % 3 ? 1 : -1) * 1.48 * down));
        body.p[1] += 0.13 * down - gone * 0.3;
      }
    }
    items.push({ ...this.figure(war ? soldier(b, v) : "person:" + (b.k === "furnace" && (b.s === "dead" || (v.props.quenched ?? 0) > this.shownAt) ? "furnace2" : quit ? (b.s === "dead" && b.a > 0.25 ? "inspector:bare" : "inspector") : styleOf(b)), near), bones: this.bonesOf(at, body, near), sand: 0.15 + gone * 0.8, flash, gone, glow: (b.k === "executioner" && b.phase === 2 ? 2.4 : b.phase === 3 ? 2.2 : 1) * (b.v !== null ? 1.8 : 1) });
    if (b.k === "marksman" && b.s === "wind") {
      // Its line of aim, thin at first, then bright: step off it, or meet it.
      const from = add([x, y + 1.42, z], scale3(forward(h), 0.95)),
        to: V3 = [v.x, v.y + 1.35, v.z],
        d = Math.hypot(...sub(to, from));
      if (Math.abs(wrap(Math.atan2(v.x - x, -(v.z - z)) - h)) < 0.12)
        for (let i = 0; i < d * 1.6; i++) {
          const q = mix3(from, to, (i + ((this.t * 5) % 1)) / (d * 1.6));
          this.puff({ x: q[0], y: q[1], z: q[2], life: 0.03, s0: 0.012 + 0.03 * f * f, s1: 0.012, r: 8, g: 2, b: 0.6, a: -(0.2 + 0.8 * f), drag: 0 });
        }
    }
    // The blow gathers light on the weapon, in the colour that says what it is.
    if (b.s === "wind" && b.tell !== undefined && (b.tell > 0 || at.glint > 0) && (this.opt.warn > 1 || (this.opt.warn > 0 && b.tell === 2))) {
      const root = qmul(ry(-h), QI),
        tip = add(at.p, qrot(at.q, [0, b.k === "guardian" ? 0.1 : 1, 0]));
      const w = add([x, y, z], qrot(root, scale3(tip, size)));
      const s2 = 0.05 + 0.15 * f,
        c = tellLight(this.opt.palette, b.tell, 2.6);
      // A small hot heart inside it, so it still reads as light and not as paint.
      this.puff({ x: w[0], y: w[1], z: w[2], life: 0.05, s0: s2 * 0.4, s1: s2 * 0.4, r: 5, g: 4.4, b: 3.6, a: -(0.3 + 0.7 * f), drag: 0 });
      this.puff({ x: w[0], y: w[1], z: w[2], life: 0.05, s0: s2, s1: s2, r: c[0], g: c[1], b: c[2], a: -(0.35 + 0.65 * f), drag: 0 });
      // Weight going into the back foot moves the sand under it.
      if (b.tell !== 3 && ground(x, z, y + 0.3) - height(x, z) < 0.06 && Math.random() < dt * (b.tell === 2 ? 26 : 12)) this.dust(x - forward(h)[0] * 0.3, y + 0.05, z - forward(h)[2] * 0.3, 1, 0.45, 0.9, 0.35, 0.8);
    }
    if (at.pace > 0.3 && Math.random() < dt * 5) this.dust(x, y + 0.05, z, 1, 0.35, 0.6, 0.25, 0.8);
    if (gone < 0.4 && !this.view?.ride) this.stood.push(x, ground(x, z, y + 0.5), z, 0.66 * size);
  }
  /** The Sahrakai, and the sand it pushes up. */
  /** The creature's joints in the world, as drawn this frame, and the sand heaped beside it last frame. */
  private spine = new Float64Array(51);
  private heaps: Float32Array = NONE;
  private heapEye: [number, number] = [0, 0];
  private heaped(x: number, z: number) {
    let h = 0;
    const b = this.heaps;
    for (let i = 0; i < b.length; i += 4) if (b[i + 2]) h = Math.max(h, b[i + 2] * Math.exp(-((x - this.heapEye[0] - b[i]) ** 2 + (z - this.heapEye[1] - b[i + 1]) ** 2) / (b[i + 3] * b[i + 3])));
    return h;
  }
  private worm(items: Item[], a: SunView, b: SunView, k: number, riding: boolean, dt: number) {
    if (!b.worm) return NONE;
    const same = !!a.worm && Math.hypot(a.worm[0] - b.worm[0], a.worm[2] - b.worm[2]) < 40;
    const spine = new Float32Array(51),
      bumps = new Float32Array(17 * 4);
    const slow = this.gfx.q.vehicle;
    for (let i = 0; i < 17; i++) {
      const g = (j: number) => (same ? lerp(a.worm![i * 3 + j], b.worm![i * 3 + j], k) : b.worm![i * 3 + j]);
      const x = g(0),
        y = g(1),
        z = g(2);
      spine.set(this.rel(x, y, z), i * 3);
      this.spine.set([x, y, z], i * 3);
      const h = height(x, z),
        top = y + girth(i * 14.4) - h,
        wide = i > 9 ? 1 - (i - 9) * 0.1 : 1;
      // Deep: a travelling mound. Near the surface: banks along its flanks.
      const lift = heap(top);
      bumps.set([x - this.eye[0], z - this.eye[2], lift * wide, 15], i * 4);
      const near = Math.hypot(x - this.eye[0], z - this.eye[2]);
      // Not between the eye and the hide when it passes an arm's length away.
      if (top > -14 && top < 15 && near < 420 && (riding || near > 26) && Math.random() < dt * 9 * slow) {
        const s = Math.random() < 0.5 ? -1 : 1,
          o = riding ? 10 : 9 * Math.random();
        const j = Math.min(i, 15),
          tx = b.worm[j * 3] - b.worm[j * 3 + 3],
          tz = b.worm[j * 3 + 2] - b.worm[j * 3 + 5],
          l = Math.hypot(tx, tz) || 1;
        this.puff({ x: x - (tz / l) * o * s, y: h + lift + 0.6, z: z + (tx / l) * o * s, vx: (-tz / l) * s * 6, vy: 3 + Math.random() * 4, vz: (tx / l) * s * 6, life: 2 + Math.random() * 1.6, s0: 2.2, s1: 6 + Math.random() * 4, a: riding ? 0.26 : 0.5, drag: 1.1, fall: 3 });
      }
    }
    // The mouth: wide as it comes up under something, drawn shut going down, and in between slowly working.
    const S = this.spine,
      rise = (S[1] - S[7]) / (Math.hypot(S[0] - S[6], S[1] - S[7], S[2] - S[8]) || 1),
      clear = S[1] - height(S[0], S[2]),
      want = rise > 0.45 ? 1 : rise < -0.35 && clear > 4 ? 0.12 : clear < -6 ? 0.2 : 0.58 + 0.2 * Math.sin(this.t * 0.55) + 0.16 * Math.sin(this.t * 1.37 + 1);
    this.gape += (want - this.gape) * (1 - Math.exp(-dt * (rise > 0.45 ? 3.4 : 1.5)));
    // From outside its head comes up and swings a little. From its back it stays down, out of the rider's way.
    const up = riding ? this.behind * (7.5 + 2 * Math.sin(this.t * 0.8)) : Math.abs(rise) < 0.35 && clear > -4 ? 4 + 2 * Math.sin(this.t * 0.8) : 0;
    this.rear += (up - this.rear) * (1 - Math.exp(-dt * 1.2));
    this.shed(dt * slow);
    items.push({ mesh: this.mesh("sahrakai"), bones: single(QI, [0, 0, 0]), spine, sand: riding ? 0.4 : 0.6, gape: this.gape, rear: this.rear, glow: 1, far: true });
    return bumps;
  }
  /** Sand still pouring off its back and flanks, and off the lip when the head is up. */
  private shed(dt: number) {
    const near = this.spine;
    for (let n = dt * 46; n > 0; n--) {
      if (n < 1 && Math.random() > n) break;
      const back = Math.random() ** 1.4 * 150,
        g = girth(back),
        side = (Math.random() < 0.5 ? -1 : 1) * g * (0.45 + 0.5 * Math.random()),
        { p, h } = onBack(near, back, side);
      const up = p[1] - height(p[0], p[2]);
      if (up < 1.5 || Math.hypot(p[0] - this.eye[0], p[2] - this.eye[2]) > 380) continue;
      const r = rightOf(h),
        out = Math.sign(side) * (1.2 + 2 * Math.random()),
        high = clamp(up / 30, 0, 1);
      this.puff({ x: p[0], y: p[1] - 0.3, z: p[2], vx: r[0] * out, vy: 0.6 - 3 * high, vz: r[2] * out, life: 0.9 + 1.5 * high, s0: 0.5 + high, s1: 1.7 + 3.4 * high, a: 0.42, drag: 0.5, fall: 7 });
    }
  }
  /** How far its mouth is open, 0 to 1, eased. */
  private gape = 0.7;
  private rear = 0;
  private stalkerBumps(b: SunView, bumps: Float32Array) {
    if (bumps.length) return;
    void b;
  }
  /** The blade on screen, guard to tip, 0..1: heat haze leaves it alone. */
  private seg: [number, number, number, number] = [9, 9, 9, 9];
  /** A gun in the hands, with the same two arms that hold the sword. */
  private gunInHand(items: Item[], v: SunView, view: Q4, dt: number, riding: boolean) {
    const id = this.hands.shown as GunId,
      part = PARTS[id],
      hd = v.hand,
      e = 1 - Math.exp(-dt / 0.013);
    // The sword goes on being held where it should be, ready to come back.
    this.bq = slerp(this.bq, v.bq, e);
    this.bp = mix3(this.bp, v.bp, e);
    this.trail.length = 0;
    const
      sway: V3 = [this.gait.hand[0] * 0.8, this.gait.hand[1] * 0.8, riding ? 0.01 * Math.sin(this.t * 2.6) : 0];
    const { at, q } = this.hands.place(v, hd, sway, this.t),
      world = (p: V3) => qrot(view, p);
    this.tip = add(at, qrot(q, part.muzzle));
    if (v.kit.load > 0 && id === "glass" && Math.random() < dt * 110) {
      // Sand running up into it, wherever the one holding it is seen from.
      const own = this.base3,
        flat = viewRotation(this.yaw, 0),
        turn = (p: V3) => (own ? qrot(flat, p) : world(p)),
        p = add(add(this.eye, own ?? [0, 0, 0]), turn([at[0] + (Math.random() - 0.5) * 0.3, -1 + Math.random() * 0.3, -0.75 + (Math.random() - 0.5) * 0.3])),
        w = turn([-at[0] * 0.2, 1.9, 0.1]);
      this.puff({ x: p[0], y: p[1], z: p[2], vx: w[0], vy: w[1], vz: w[2], life: 0.4, s0: 0.016, s1: 0.008, r: 2.4, g: 1.4, b: 0.6, a: -0.8, drag: 0, stretch: 0.03 });
    }
    if (this.base3) return;
    if (id === "noon" && this.hands.aim > 0.78) {
      // Looking through the lens: the gun itself would only be in the way.
      this.tip = [0, -0.05, -0.6];
      return;
    }
    const bones = gunBones(id, qmul(view, q), world(at), v.kit.load > 0 ? Math.floor(v.kit.load * GUN[id].mag) : v.kit.n);
    items.push({ mesh: this.mesh(id === "glass" ? "sandglass" : "longnoon"), bones, view: true, glow: 0.85 + this.hands.glint * 2 + (v.kit.load > 0 ? 0.6 : 0), shadow: false });
    const { axis, along } = poseOf(id, q);
    items.push({ mesh: this.mesh(hd > 0 ? "arm:r" : "arm:l"), bones: poseArm(add(at, scale3(axis, -0.024)), axis, [hd * (0.33 + at[0] * hd * 0.3), -0.6, 0.04 + (at[2] + 0.4) * 0.6], hd, view), view: true, shadow: false });
    if (!this.offHand(items, v, view, hd) && !v.cinema) items.push({ mesh: this.mesh(hd > 0 ? "arm:l" : "arm:r"), bones: poseArm(add(at, qrot(q, part.fore)), along, [hd * (-0.3 + at[0] * hd * 0.3), -0.64, -0.16 + (at[2] + 0.4) * 0.6], hd > 0 ? -1 : 1, view), view: true, shadow: false });
    const T = Math.tan((this.fovNow * RAD) / 2),
      on = (p: V3) => [0.5 + p[0] / Math.max(0.05, -p[2]) / T / 2 / (this.w / this.h), 0.5 + p[1] / Math.max(0.05, -p[2]) / T / 2];
    const g0 = on(at),
      g1 = on(this.tip);
    this.seg = [g0[0], g0[1], g1[0], g1[1]];
  }
  /** Both hands on the twin gun: it is bolted to the ship, so they follow it and not the other way round. */
  private grips(items: Item[], v: SunView, view: Q4) {
    this.trail.length = 0;
    if (this.base3) return;
    const inv = qinv(view), h = this.orris.front.hands;
    for (let i = 0; i < h.length; i++) {
      const s = i ? 1 : -1, at = qrot(inv, sub(h[i].at, this.eye));
      items.push({ mesh: this.mesh(s > 0 ? "arm:r" : "arm:l"), bones: poseArm(at, qrot(inv, h[i].axis), [s * 0.36, -0.74, 0.06], s as 1 | -1, view), view: true, shadow: false });
    }
    void v;
  }
  /** The other hand when it is busy: the flask at the lips, a stone leaving the fingers. True when it has let go of the weapon. */
  private offHand(items: Item[], v: SunView, view: Q4, hd: 1 | -1): boolean {
    const s = smooth(0, 1, this.hands.sip),
      f = this.hands.fling;
    if (s < 0.03 && !f) return false;
    if (this.base3) return true;
    const sd = hd > 0 ? -1 : 1;
    let at: V3, q: Q4;
    if (s >= 0.03) {
      const tip = smooth(0.12, 0.42, v.kit.drink) * (v.kit.drink > 0 ? 1 : 0);
      at = mix3([sd * 0.3, -0.52, -0.34], [sd * 0.075, -0.17 + 0.045 * tip, -0.3], s);
      q = qmul(rz(sd * -0.2), rx(0.2 + 0.95 * tip + 0.04 * Math.sin(this.t * 14) * tip));
      items.push({ mesh: this.mesh("flask"), bones: single(qmul(view, q), qrot(view, add(at, qrot(q, [0, 0.02, 0])))), view: true, shadow: false });
    } else {
      // Over the shoulder and out: quick, and gone below again.
      const k = 1 - f,
        out = smooth(0, 0.35, k),
        off = smooth(0.4, 1, k);
      at = add(mix3([sd * 0.36, 0.04, -0.2], [sd * 0.12, -0.06, -0.62], out), [sd * 0.12 * off, -0.6 * off, 0.16 * off]);
      q = rx(0.9 - 2.1 * out);
    }
    items.push({ mesh: this.mesh(sd > 0 ? "arm:r" : "arm:l"), bones: poseArm(at, qrot(q, [0, 1, 0]), [sd * 0.38, -0.6, -0.02], sd, view), view: true, shadow: false });
    return true;
  }
  /** 1 when the sword hangs at the side, out of the way of a view worth having. */
  private low = 0;
  private fovNow = 60;
  /** The phone's last two poses: its own time (ms), when each came, and the hand's small shift. */
  private hand0: { t: number; at: number; q: Q4; p: V3 } | null = null;
  private hand1: { t: number; at: number; q: Q4; p: V3 } | null = null;
  /** A pose straight from the phone: [its time, quaternion, hand offset]. */
  held2(d: number[]) {
    if (!Array.isArray(d) || d.length < 8 || (this.hand1 && d[0] <= this.hand1.t && this.hand1.t - d[0] < 5000)) return;
    this.hand0 = this.hand1;
    this.hand1 = { t: d[0], at: performance.now(), q: d.slice(1, 5) as unknown as Q4, p: d.slice(5, 8) as unknown as V3 };
  }
  /** Where the phone's blade is by now: its last pose, carried on for a few hundredths of a second while it is really turning. */
  private handNow(): { q: Q4; p: V3 } | null {
    const b = this.hand1,
      a = this.hand0,
      v = this.view;
    if (!b || !v) return null;
    const age = performance.now() - b.at;
    if (age > 250) return null;
    const p = add([REST[0] * v.hand, REST[1], REST[2]], b.p),
      gap = a ? b.t - a.t : 0;
    let q = b.q;
    if (a && gap >= 5 && gap < 60) {
      const turn = qangle(a.q, b.q),
        rate = (turn / gap) * 1000,
        // Slow movement is left alone: there it would only make a steady hand look unsteady.
        w = smooth(0.4, 1.6, rate),
        lead = Math.min(age + 6, 26) * w;
      if (lead > 0 && turn > 1e-4) q = qnorm(slerp(b.q, qmul(qmul(b.q, qinv(a.q)), b.q), Math.min(lead / gap, 0.16 / turn)));
    }
    return { q, p };
  }
  /** In the first missions of the second campaign there is no sword yet. */
  private unarmed(v: SunView) {
    return v.mission.startsWith("r_") && v.props.tool === 0;
  }
  /** The player's own hand on something in the world, drawn where that thing is. */
  private brakeHand(items: Item[], v: SunView, eye: V3, view: Q4) {
    const g = this.orris.grip;
    if (!g || this.base3 && !this.shown0) return;
    const inv = qinv(view),
      at = qrot(inv, sub(g.at, eye)),
      from: V3 = [v.hand * 0.42, -0.72, -0.1],
      p = mix3([v.hand * 0.3, -0.75, -0.35], at, g.w);
    if (Math.hypot(...at) > 1.6) return;
    items.push({ mesh: this.mesh(v.hand > 0 ? "arm:r" : "arm:l"), bones: poseArm(p, qrot(inv, g.axis), from, v.hand, view), shadow: false });
  }
  private katana(items: Item[], v: SunView, view: Q4, dt: number, riding: boolean, falling: boolean) {
    this.seg = [9, 9, 9, 9];
    this.low += ((v.stage === "swallow" && v.st > 17 ? 1 : v.down ? 0.24 : 0) - this.low) * (1 - Math.exp(-dt * 2.4));
    this.tip = null;
    if (this.unarmed(v) || this.tool === 3) return void (this.trail.length = 0);
    if (falling || v.sled || v.stage === "wake" || v.phase === "dead" && v.bars > 0.7) return;
    if (this.hands.shown === "helion" || v.props.seat) return this.grips(items, v, view);
    if (this.deed && this.deed.grip > 0.02 && !this.base3) {
      // Hands off the sword and on the bar, wherever the eyes are.
      const inv = qinv(view), b = barHands(v, this.deed), axis = qrot(inv, b.axis);
      this.trail.length = 0;
      b.at.forEach((w, i) => {
        const s = i ? 1 : -1, at = mix3([s * 0.3, -0.8, -0.3], qrot(inv, sub(w, this.eye)), this.deed!.grip);
        if (Math.hypot(...at) < 1.7) items.push({ mesh: this.mesh(s > 0 ? "arm:r" : "arm:l"), bones: poseArm(at, axis, [s * 0.4, -0.72, 0.1], s as 1 | -1, view), view: true, shadow: false });
      });
      return;
    }
    if (this.hands.shown !== "blade") return this.gunInHand(items, v, view, dt, riding);
    // Seen from behind, the sword is in the figure's hand, not ours.
    const outside = !!this.base3;
    if (this.reel || this.over) this.trail.length = 0;
    // The newest pose, with just enough smoothing to hide the gaps between packets. The phone's
    // own message is newer than the world's picture; in a cut or a draw the picture leads.
    const live = v.input === "phone" && !v.sw && (v.drawn || v.phase === "menu") && !this.reel && !this.still ? this.handNow() : null,
      e = 1 - Math.exp(-dt / (live ? 0.007 : 0.013));
    this.bq = slerp(this.bq, live?.q ?? v.bq, e);
    this.bp = mix3(this.bp, live && v.phase !== "menu" ? live.p : v.bp, e);
    const sway: V3 = [...this.gait.hand];
    // Going away, or coming back up from the hip.
    const put = 1 - smooth(0, 1, this.hands.up),
      drink = this.hands.sip * 0.35;
    this.idle.step(v, dt);
    const rest = this.idle.look(v.hand),
      dg = v.dodge && !v.sw ? dodgeLook(v.dodge.k, v.dodge.f, v.hand) : null,
      ct = v.sw ? cutLook(v.sw.s, v.sw.dx, v.sw.dy, v.sw.f, v.hand) : null;
    // Eased, so a dodge that turns into a cut carries the sword across instead of jumping.
    const ease = 1 - Math.exp(-dt / 0.03);
    this.offP = mix3(this.offP, add(add(dg?.p ?? [0, 0, 0], ct?.p ?? [0, 0, 0]), rest.p), ease);
    this.offQ = slerp(this.offQ, qmul(qmul(dg?.q ?? QI, ct?.q ?? QI), rest.q), ease);
    const at = add(add(add(this.bp, sway), this.offP), [0.05, 0.1 - 1.3 * this.low - 0.5 * put - 0.3 * drink, -0.13 + 0.1 * put]);
    let q = qmul(this.offQ, put || drink ? qmul(rx(-0.9 * put - 0.3 * drink), this.bq) : this.bq);
    const world = (p: V3) => qrot(view, p);
    // A pose in the player's own hands, or the stance before a quick draw.
    const own = this.stance.k ? poseInHand(this.stance.k, this.stance.t, v.hand) : null,
      home = !v.drawn && v.iai > 0 ? poseInHand("sheathe", 9, v.hand) : null;
    const lay2 = own ?? home;
    if (lay2 && !v.sw && !riding) {
      const w = own ? smooth(0, 1, this.stance.w) : smooth(0, 1, v.iai);
      at.splice(0, 3, ...mix3(at, add(lay2.p, sway), w));
      q = slerp(q, lay2.q, w);
    }
    const did = this.deed ? deedLook(this.deed, v, v.hand) : null;
    if (did?.w && !v.sw) at.splice(0, 3, ...mix3(at, did.p, did.w)), (q = slerp(q, did.q, did.w));
    // Ornament: a small pendulum driven by the pommel.
    const pommel = add(at, qrot(q, [0, -0.178, 0]));
    this.charmV += (-(this.charm - v.speed * 0.02) * 60 - this.charmV * 3.2) * dt + (v.sw ? v.sw.dx * dt * 26 : 0);
    this.charm = clamp(this.charm + this.charmV * dt, -1.1, 1.1);
    const m = new Float32Array(32);
    matrix(m, 0, qmul(view, q), world(at));
    matrix(m, 1, qmul(ry(-this.yaw), qmul(rz(this.charm), rx(0.12 * Math.sin(this.t * 2.2)))), world(pommel));
    if (!outside) items.push({ mesh: this.mesh(this.tool ? (this.tool === 1 ? "hookcutter" : "baton") : v.blade && v.blade !== "star" ? "katana:" + v.blade : "katana"), bones: m, view: true, glow: 0.7 + 0.35 * Math.sin(this.t * 1.7) + v.focus * 3 + (v.sw?.c ? 3 : 0), shadow: false });
    const axis = qrot(q, [0, 1, 0]);
    const T = Math.tan((this.fovNow * RAD) / 2),
      onScreen = (p: V3) => [0.5 + p[0] / Math.max(0.05, -p[2]) / T / 2 / (this.w / this.h), 0.5 + p[1] / Math.max(0.05, -p[2]) / T / 2];
    const g0 = onScreen(at),
      g1 = onScreen(add(at, qrot(q, [0, 1.17, 0.045])));
    if (!outside) this.seg = [g0[0], g0[1], g1[0], g1[1]];
    const hd = v.hand;
    const skim = did?.skim ?? null,
      two = !v.cinema && !riding && !this.offHand(items, v, view, hd) && !skim && !(did && did.w > 0.3);
    if (skim && !outside) items.push({ mesh: this.mesh(hd > 0 ? "arm:l" : "arm:r"), bones: poseArm(skim, norm([-hd * 0.9, -0.1, -0.4]), [-hd * 0.36, -0.6, 0.05], hd > 0 ? -1 : 1, view), view: true, shadow: false });
    if (!outside) items.push({ mesh: this.mesh(hd > 0 ? "arm:r" : "arm:l"), bones: poseArm(add(at, qrot(q, [0, 0.045, 0])), axis, [hd * (0.34 + at[0] * hd * 0.25), -0.66, -0.06 + (at[2] + 0.46) * 0.5], hd, view), view: true, shadow: false });
    if (two && !outside) items.push({ mesh: this.mesh(hd > 0 ? "arm:l" : "arm:r"), bones: poseArm(add(at, qrot(q, [0, -0.095, 0.002])), axis, [hd * (-0.24 + at[0] * hd * 0.3), -0.68, -0.08 + (at[2] + 0.46) * 0.5], hd > 0 ? -1 : 1, view), view: true, shadow: false });
    // Remember the blade's path for its trail.
    const hot = v.sw ? (v.sw.f > 0.03 && v.sw.f < 0.9 ? 0.55 + v.sw.p * 0.45 + (v.sw.c ? 0.7 : 0) : 0) : 0;
    this.trail.push({ a: add(at, qrot(q, [0, this.tool ? 0.5 : 0.62, -0.004])), b: add(at, qrot(q, [0, this.tool ? 0.86 : 1.17, 0.045])), t: this.t, hot: this.tool ? hot * 0.55 : hot });
    while (this.trail.length && this.t - this.trail[0].t > 0.2) this.trail.shift();
    // The point drawn through the sand throws some of it, and leaves a line.
    if (v.sw && hot && !outside) {
      const w = add(this.eye, world(add(at, qrot(q, [0, 1.17, 0.045])))),
        g = height(w[0], w[2]);
      if (w[1] < g + 0.1 && w[1] > g - 0.9 && ground(w[0], w[2], w[1] + 0.6) < g + 0.05 && this.t - this.scuffAt > 0.05) {
        this.scuffAt = this.t;
        const r = rightOf(this.yaw);
        this.tracks.scar(w[0], w[2], this.yaw + Math.atan2(v.sw.dx, 0.35), 0.7, 0.045, this.t);
        for (let i = 0; i < 6 * this.thrown; i++) this.puff({ x: w[0], y: g + 0.04, z: w[2], vx: r[0] * v.sw.dx * 3 + (Math.random() - 0.5) * 1.5, vy: 1.4 + Math.random() * 2, vz: r[2] * v.sw.dx * 3 + (Math.random() - 0.5) * 1.5, life: 0.5, s0: 0.05, s1: 0.3, a: 0.5, drag: 1.5, fall: 8 });
      }
    }
  }
  private scuffAt = -9;
  private heading = 0;
  /** The lie of the sand under somebody, in their own frame. Built floors are level. */
  private lay(x: number, y: number, z: number, h: number): [number, number] | undefined {
    if (y > height(x, z) + 0.12) return undefined;
    const f = forward(h),
      r = rightOf(h),
      e = 0.35;
    return [clamp((height(x + r[0] * e, z + r[2] * e) - height(x - r[0] * e, z - r[2] * e)) / (2 * e), -0.9, 0.9), clamp((height(x - f[0] * e, z - f[2] * e) - height(x + f[0] * e, z + f[2] * e)) / (2 * e), -0.9, 0.9)];
  }
  /** Sand off the heels of someone running. */
  private kickUp(x: number, y: number, z: number, h: number, n: number) {
    const f = forward(h);
    for (let i = 0; i < n * this.thrown; i++) this.puff({ x: x - f[0] * 0.2, y: y + 0.03, z: z - f[2] * 0.2, vx: -f[0] * (1 + Math.random() * 1.6) + (Math.random() - 0.5), vy: 0.9 + Math.random() * 1.5, vz: -f[2] * (1 + Math.random() * 1.6) + (Math.random() - 0.5), life: 0.55, s0: 0.05, s1: 0.42, a: 0.4, drag: 1.4, fall: 6 });
  }
  private ruts(id: string, x: number, z: number, h: number, drift: number) {
    const r = rightOf(h);
    for (const s of [-1, 1]) this.tracks.rut(id + s, x + r[0] * 1.05 * s, z + r[2] * 1.05 * s, h, this.t, 0.26 + drift * 0.4, 0.75 + drift * 0.25);
  }
  /** Where the blade in the hero's hand has just been. */
  private follow(bones: Float32Array, hot: number) {
    if (hot < 0) return void (this.streak.length = 0);
    const o = BONE.weapon * 16, to = (y: number): V3 => [0, 1, 2].map((i) => this.eye[i] + bones[o + 12 + i] + bones[o + 4 + i] * y) as V3;
    this.streak.push({ a: to(0.55), b: to(1.17), t: this.t, hot });
    while (this.streak.length && this.t - this.streak[0].t > 0.24) this.streak.shift();
  }
  private offP: V3 = [0, 0, 0];
  private offQ: Q4 = QI;
  private light = cutLight("flat", false);
  private ribbon(view: Q4, v: SunView): Float32Array {
    const own = !!this.base3, path = own ? rounded(this.streak) : this.trail, n = path.length;
    if (n < 2) return NONE;
    const out: number[] = [];
    const hdr = 1.5;
    if (v.sw) this.light = cutLight(v.sw.s, v.sw.c);
    const { c, life } = this.light;
    const put = (p: V3, a: number, edge: number) => {
      const w = own ? sub(p, this.eye) : qrot(view, p);
      out.push(w[0], w[1], w[2], c[0] * a * hdr * edge, c[1] * a * hdr * edge, c[2] * a * hdr * edge, a * 0.18 * edge);
    };
    for (let i = 1; i < n; i++) {
      const p = path[i - 1],
        q = path[i];
      const al = (t: (typeof this.trail)[number]) => t.hot * clamp(1 - (this.t - t.t) / life, 0, 1) ** 1.6 * (own ? 0.8 : 0.42) * this.light.wide;
      const x = al(p),
        y = al(q);
      if (x + y < 0.004) continue;
      put(p.a, x, 0.05), put(p.b, x, 1), put(q.b, y, 1);
      put(p.a, x, 0.05), put(q.b, y, 1), put(q.a, y, 0.05);
    }
    return out.length ? new Float32Array(out) : NONE;
  }
  /** Who stood where in this frame: x, y, z and how wide. */
  private stood: number[] = [];
  /** A soft dark patch under everyone near, for what no shadow map can show. */
  private contact(out: number[]) {
    const f = this.stood;
    for (let i = 0; i < f.length; i += 4) {
      const [x, y, z, r] = f.slice(i, i + 4),
        far = Math.hypot(x - this.eye[0], z - this.eye[2]);
      if (far > 42) continue;
      const a = 0.34 * smooth(42, 26, far),
        N = far < 14 ? 10 : 6,
        on = (u: number, w: number) => { const g = ground(u, w, y + 0.5); return (Math.abs(g - y) < 0.6 ? g : y) + 0.012 - this.eye[1]; },
        X = x - this.eye[0], Y = on(x, z), Z = z - this.eye[2],
        // The rim follows the ground; what is inside it lies between the rim and the middle.
        rim = Array.from({ length: N }, (_, k) => { const p = (k / N) * Math.PI * 2, s = Math.sin(p) * r, c = Math.cos(p) * r; return [s, on(x + s, z + c) - Y, c]; }),
        put = (v: number[], k: number, dark: number) => out.push(X + v[0] * k, Y + v[1] * k, Z + v[2] * k, 0, 0, 0, dark);
      for (let k = 0; k < N; k++) {
        const p = rim[k], q = rim[(k + 1) % N];
        put(p, 0, a), put(p, 0.45, a * 0.6), put(q, 0.45, a * 0.6);
        put(p, 0.45, a * 0.6), put(p, 1, 0), put(q, 1, 0);
        put(p, 0.45, a * 0.6), put(q, 1, 0), put(q, 0.45, a * 0.6);
      }
    }
    f.length = 0;
  }
  private prints(): Float32Array {
    const out: number[] = [];
    if (this.gfx.q.surface > 0) this.contact(out);
    this.stood.length = 0;
    this.tracks.draw(out, this.eye, this.t);
    return out.length ? new Float32Array(out) : NONE;
  }
  // ——— air full of sand ———
  private ambient(dt: number, eye: V3, yaw: number, wind: number) {
    if (this.motes.n > this.motes.cap * 0.74) return;
    const low = this.lean;
    const n = dt * (low ? 5 : 20) * wind;
    const f = forward(yaw),
      r = rightOf(yaw);
    for (let i = 0; i < n || Math.random() < n - i; i++) {
      const d = 6 + Math.random() * 46,
        o = (Math.random() - 0.5) * d * 1.6;
      const x = eye[0] + f[0] * d + r[0] * o,
        z = eye[2] + f[2] * d + r[2] * o,
        y = height(x, z);
      if (Math.abs(y - eye[1]) > 60) break;
      this.puff({ x, y: y + 0.12 + Math.random() * 0.4, z, vx: 3.2 * wind + 1, vy: 0.25, vz: 4.8 * wind + 1.4, life: 1.6 + Math.random() * 1.6, s0: 0.35, s1: 1.4 + Math.random() * 2.4, a: 0.1 + 0.13 * wind, drag: 0.1 });
    }
    // Single grains near the eye, catching the light.
    const m = dt * (low ? 8 : 46) * (0.4 + wind);
    for (let i = 0; i < m || Math.random() < m - i; i++) {
      const p = add(eye, [(Math.random() - 0.7) * 9, (Math.random() - 0.5) * 4, (Math.random() - 0.7) * 9]);
      this.puff({ x: p[0], y: p[1], z: p[2], vx: 3 * wind + 0.4, vy: (Math.random() - 0.4) * 0.6, vz: 4.4 * wind + 0.6, life: 1.6, s0: 0.006, s1: 0.006, r: 1.5, g: 0.95, b: 0.5, a: -0.5, drag: 0.1, stretch: wind > 0.8 ? 0.03 : 0 });
    }
    if (wind > 0.9 && !low)
      for (let i = 0; i < 3; i++) {
        const p = add(eye, [f[0] * 14 + (Math.random() - 0.5) * 26 - 8, (Math.random() - 0.3) * 9, f[2] * 14 + (Math.random() - 0.5) * 26 - 10]);
        this.puff({ x: p[0], y: p[1], z: p[2], vx: 17, vy: 0.6, vz: 21, life: 1, s0: 2.5, s1: 5, a: 0.13, drag: 0 });
      }
  }
  /** Sand thrown up by the sled's runners. */
  private wake(v: SunView, s: NonNullable<SunView["sled"]>, dt: number) {
    const f = forward(s.h),
      r = rightOf(s.h);
    const n = dt * s.sp * (s.drift > 0 ? 3.4 : 1.5) * this.gfx.q.vehicle;
    for (let i = 0; i < n || Math.random() < n - i; i++) {
      const sd = Math.random() < 0.5 ? -1 : 1,
        b = 1.4 + Math.random();
      this.puff({ x: v.x - f[0] * b + r[0] * 1.1 * sd, y: v.y - 0.95, z: v.z - f[2] * b + r[2] * 1.1 * sd, vx: f[0] * s.sp * 0.35 + r[0] * sd * 3, vy: 1.4 + Math.random() * 2.4, vz: f[2] * s.sp * 0.35 + r[2] * sd * 3, life: 0.7 + Math.random() * 0.7, s0: 0.35, s1: 1.8 + s.drift * 1.6, a: 0.4, drag: 1.8, fall: 3 });
    }
    // Runner spray either side of the nose, in view.
    if (Math.random() < dt * s.sp * 1.1)
      for (const sd of [-1, 1]) this.puff({ x: v.x + f[0] * 3 + r[0] * 1.2 * sd, y: v.y - 0.8, z: v.z + f[2] * 3 + r[2] * 1.2 * sd, vx: f[0] * s.sp * 0.75 + r[0] * sd * 4, vy: 1.6 + Math.random() * 1.6, vz: f[2] * s.sp * 0.75 + r[2] * sd * 4, life: 0.5, s0: 0.12, s1: 0.8, a: 0.4, drag: 1, fall: 6 });
  }
  /** Fire and torn plate streaming past the falling ship. */
  private reentry(v: SunView, eye: V3, view: Q4, dt: number) {
    const heat = smooth(1, 9, v.st) * (1 - smooth(23, 29, v.st));
    const n = dt * (20 + 90 * heat) * Math.min(1, this.gfx.q.sand);
    for (let i = 0; i < n || Math.random() < n - i; i++) {
      const u = Math.random() * 6.283,
        q = 2.6 + Math.random() * 3;
      const p = add(eye, qrot(view, [Math.cos(u) * q * 1.3, Math.sin(u) * q, -16])),
        d = qrot(view, [Math.cos(u) * 1.4, Math.sin(u) * 1.4, 46]);
      const smoke = Math.random() < 0.3;
      if (smoke) this.puff({ x: p[0], y: p[1], z: p[2], vx: d[0], vy: d[1], vz: d[2], life: 0.5, s0: 0.5, s1: 1.7, r: 0.16, g: 0.12, b: 0.1, a: 0.3, drag: 0 });
      else this.puff({ x: p[0], y: p[1], z: p[2], vx: d[0], vy: d[1], vz: d[2], life: 0.45, s0: 0.02 + Math.random() * 0.05, s1: 0.02, r: 9, g: 3.4, b: 1, a: -(0.25 + 0.75 * heat), drag: 0, stretch: 0.06 });
    }
    if (heat > 0.1)
      for (let i = 0; i < 2; i++) {
        const u = Math.random() * 6.283,
          p = add(eye, qrot(view, [Math.cos(u) * 2.7, Math.sin(u) * 1.9 - 0.3, -3.6]));
        this.puff({ x: p[0], y: p[1], z: p[2], vx: 0, vy: 0, vz: 0, life: 0.12, s0: 0.7, s1: 1.3, r: 2, g: 0.6, b: 0.14, a: -0.3 * heat, drag: 0 });
      }
  }
  private stepPuffs(dt: number, fwd: V3) {
    this.motes.cap = this.gfx.q.motes;
    return this.motes.step(dt, this.eye, fwd);
  }
}
const guarded = (f: FoeView) => f.k === "warden" || ((f.k === "marshal" || f.k === "mirror") && f.phase === 1);
/** Those who fall to their knees and stay there. */
const BIG: ReadonlySet<string> = new Set(["executioner", "marshal", "furnace", "sovereign"]);
const styleOf = (f: FoeView) => (f.k === "champion" && f.phase > 1 ? "champion2" : f.k === "nahl" ? "nahlduel" : f.k === "mirror" && f.phase > 1 ? "mirror2" : f.k === "marshal" && f.phase > 1 ? "marshal2" : f.k === "ally" && f.phase === 2 ? "ally2" : f.k);
/** Soldiers of the two armies are whole people of their own, with their shields and their coat tails. */
const FIGHTS = /^(free2?|bareheaded|guard2?|captain)(:|$)/,
  soldier = (f: FoeView, v: SunView) => {
    if (f.k === "valech") return v.props.yield ? "valech:bare" : "valech";
    if (f.k !== "ally") return "trooper:" + (f.k === "duelist" ? "captain" : f.k === "warden" ? "guard2" : "guard");
    if (f.man === KNOWN.tavi) return v.mission === "r_line" || (v.mission === "r_crown" && !!["claim", "record", "passage"].includes(v.stage)) ? "person:tavi" : "person:tavisabre";
    return "trooper:" + (f.man === KNOWN.bird ? "bareheaded" : f.id % 2 ? "free" : "free2");
  };
const NONE = new Float32Array(0),
  QI: Q4 = [0, 0, 0, 1];
const matOf = (q: Q4) => {
  const m = new Float32Array(16);
  matrix(m, 0, q, [0, 0, 0]);
  return [...m];
};
const mul4 = (a: number[], b: number[]) => {
  const o = new Array<number>(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
};
export { sub, BONES };

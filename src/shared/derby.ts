/**
 * Sportle Home Run Derby: the parts the server, the TV and the phone share.
 *
 * Everything that sets how the game feels lives in TUNING below: pitch speeds, timing windows,
 * the phone's swing sensitivity, ball flight and scoring. Distances are the game's feet on an
 * original ballpark (home plate at the origin, x toward right field, y toward center field,
 * h up). They are not measurements of a real swing, and the phone never measures bat speed:
 * its rotation rate only tells the game that a swing happened, when, and how hard relative to
 * the player's own calibration swing.
 */
import { deviceAxes } from "./motion.ts";

// ——————————————————————— Tuning (one place) ———————————————————————
export const TUNING = {
  /** Official pitches per batter, practice pitches before the round. */
  pitches: 10,
  practice: 3,
  /** Pitch speed in game mph: practice, the first few "learn the timing" pitches, later range. */
  practiceMph: 46,
  easyMph: [55, 58] as [number, number],
  laterMph: [54, 70] as [number, number],
  easyPitches: 3,
  /** Pitch location spread (feet from the middle of the zone) for the easy and later pitches. */
  easySpread: 0.15,
  laterSpread: 0.55,
  /**
   * Timing. A swing is judged by when it happens against when the ball reaches the contact
   * point. `edgeMs` is the furthest from perfect that still makes contact; inside `perfectMs`
   * is perfect timing. Practice and the first `easyPitches` widen both by `forgive`.
   */
  edgeMs: 110,
  perfectMs: 17,
  forgive: 1.35,
  /** Network: a swing's own timestamp is trusted up to this much delay (bounded tolerance). */
  lagMaxMs: 250,
  /** Spray: degrees of spray angle per unit of timing (−1 = early edge … +1 = late edge). */
  sprayPerK: 52,
  /** Exit speed (game mph) = base + quality × (span × (powerBase + powerGain × power)) + pitchShare × pitch mph. */
  evBase: 52,
  evSpan: 50,
  powerBase: 0.8,
  powerGain: 0.28,
  pitchShare: 0.14,
  /** Space, the on-screen Swing button and the phone's Tap to Swing all use this power. */
  fallbackPower: 0.75,
  /** Ball flight: gravity (ft/s²) and a simple drag (+ backspin lift folded in) per foot. */
  gravity: 32.17,
  drag: 0.00128,
  /** Phone swing: the forward swing must turn at least this fraction of the calibration swing's peak … */
  triggerOfNormal: 0.4,
  /** … within these bounds (rad/s about the vertical), and well above the resting noise. */
  triggerMin: 3.2,
  triggerMax: 8,
  noiseFactor: 5,
  /** A swing reaching this fraction of the calibration swing's peak is full power (compact swings count). */
  fullOfNormal: 0.8,
  /** The swing is sent at its peak, or this long after it crossed the trigger, whichever is first. */
  captureMs: 120,
  /** No second swing for this long, and not until the phone has nearly stopped turning. */
  refractoryMs: 700,
  rearmRad: 1.5,
  /** Default calibration (rad/s) when the player skips the practice swing. */
  defaultNormal: 12,
  /** Seconds: ready card, pitcher's windup, and how long each result stays up. */
  readyTime: 1.3,
  windupTime: 1.15,
  result: { hr: 3.6, inplay: 2.4, foul: 1.7, miss: 1.3, taken: 1.2 } as Record<Outcome, number>,
  /** The batted ball is shown this much faster than its simulated flight (arcade pacing). */
  flightSpeed: 1.4,
  /** Players may skip a result this long after it is known. */
  skipAfter: 0.6,
  /** Phones silent this long are away. */
  awayMs: 2500,
};
/** Points (configurable). Fair hits don't stack on top of a home run's base score. */
export const SCORING = {
  inPlay: 25,
  homeRun: 100,
  target: 50,
  longBall: 25,
  longBallFt: 425,
  miss: 0,
};

// ——————————————————————— Ballpark ———————————————————————
/** Spray angle in degrees: 0 = straight to center field, − = left field, + = right field. */
export const FOUL_ANGLE = 45;
/** Outfield wall: distance (ft) at spray angles −45 … 45. */
export const WALL_POINTS: [number, number][] = [
  [-45, 330],
  [-22.5, 372],
  [0, 405],
  [22.5, 372],
  [45, 330],
];
export const WALL_H = 10;
export function wallDist(angle: number) {
  const a = Math.max(-FOUL_ANGLE, Math.min(FOUL_ANGLE, angle));
  for (let i = 0; i + 1 < WALL_POINTS.length; i++) {
    const [a0, d0] = WALL_POINTS[i],
      [a1, d1] = WALL_POINTS[i + 1];
    if (a <= a1) {
      const t = (a - a0) / (a1 - a0);
      const s = (1 - Math.cos(Math.PI * t)) / 2;
      return d0 + (d1 - d0) * s;
    }
  }
  return WALL_POINTS[WALL_POINTS.length - 1][1];
}
export const sprayOf = (x: number, y: number) => (Math.atan2(x, y) * 180) / Math.PI;
export type Target = { name: string; angle: number; dist: number; h: number; r: number };
/** Floating targets beyond the wall in left, center and right field. */
export const TARGETS: Target[] = [
  { name: "LEFT", angle: -19, dist: 398, h: 40, r: 17 },
  { name: "CENTER", angle: 0, dist: 440, h: 42, r: 17 },
  { name: "RIGHT", angle: 19, dist: 398, h: 40, r: 17 },
];
export const targetPos = (t: Target) => {
  const a = (t.angle * Math.PI) / 180;
  return { x: Math.sin(a) * t.dist, y: Math.cos(a) * t.dist, h: t.h };
};
/** Pitcher's release point and the contact point (just in front of the plate). */
export const RELEASE = { x: 0.9, y: 54, h: 5.8 };
export const CONTACT_Y = 1.2;
export const CATCHER_Y = -3.2;

// ——————————————————————— Pitches ———————————————————————
export type Pitch = { mph: number; x: number; h: number; target: number };
/** Seeded random numbers (mulberry32). */
export function mulberry(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** The round's pitch sequence (everyone in pass-and-play sees the same one). */
export function pitchList(seed: number, n = TUNING.pitches): Pitch[] {
  const r = mulberry(seed);
  const out: Pitch[] = [];
  let target = Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const easy = i < TUNING.easyPitches;
    const [lo, hi] = easy ? TUNING.easyMph : TUNING.laterMph;
    const spread = easy ? TUNING.easySpread : TUNING.laterSpread;
    // The active target changes between pitches.
    if (i) target = (target + 1 + Math.floor(r() * 2)) % 3;
    out.push({ mph: Math.round(lo + (hi - lo) * r()), x: +((r() * 2 - 1) * spread).toFixed(2), h: +(2.6 + (r() * 2 - 1) * spread * 1.1).toFixed(2), target });
  }
  return out;
}
export const practicePitch = (i: number): Pitch => ({ mph: TUNING.practiceMph, x: 0, h: 2.6, target: (i + 1) % 3 });
/** Seconds from release to the contact point. */
export const flightTime = (mph: number) => (RELEASE.y - CONTACT_Y) / (mph * 1.4667);
/** The pitched ball at progress p (0 = release, 1 = contact point, a little past to the catcher). */
export function pitchAt(p: { x: number; h: number }, k: number) {
  const y = RELEASE.y + (CONTACT_Y - RELEASE.y) * k;
  const x = RELEASE.x + (p.x - RELEASE.x) * k;
  const h = RELEASE.h + (p.h - RELEASE.h) * k + 0.9 * Math.sin(Math.PI * Math.min(1, k)) * (1 - k * 0.4);
  return { x, y, h };
}

// ——————————————————————— Timing → contact ———————————————————————
export type Outcome = "hr" | "inplay" | "foul" | "miss" | "taken";
export type Hand = "left" | "right";
/** Timing as a number: −1 = earliest edge of contact, 0 = perfect, +1 = latest edge. */
export function timingK(errMs: number, forgiving: boolean) {
  const edge = TUNING.edgeMs * (forgiving ? TUNING.forgive : 1);
  return errMs / edge;
}
export function timingWord(k: number, forgiving = false) {
  const perfect = (TUNING.perfectMs * (forgiving ? TUNING.forgive : 1)) / (TUNING.edgeMs * (forgiving ? TUNING.forgive : 1));
  const a = Math.abs(k);
  if (a <= perfect) return "Perfect timing";
  const side = k < 0 ? "early" : "late";
  if (a <= 0.45) return "Slightly " + side;
  if (a <= 1) return side[0].toUpperCase() + side.slice(1);
  return "Very " + side;
}
/** Contact quality 0..1 from the timing: 1 inside the perfect window, falling toward the edges. */
export function quality(k: number, forgiving = false) {
  const perfect = TUNING.perfectMs / TUNING.edgeMs;
  void forgiving;
  const a = Math.abs(k);
  if (a <= perfect) return 1;
  return Math.max(0.2, 1 - 0.78 * Math.pow((a - perfect) / (1 - perfect), 1.25));
}
/** A deterministic 0..1 number from a few integers (the same swing on the same pitch hits the same ball). */
export function hash01(...n: number[]) {
  let h = 2166136261;
  for (const v of n) {
    h ^= v | 0;
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
  }
  return mulberry(h)();
}
export type Launch = { ev: number; launch: number; spray: number; q: number; k: number };
/**
 * Turn a swing into a batted ball: timing sets the direction (early pulls, late goes the other
 * way; mirrored for left-handed batters), contact quality sets the exit speed, and the swing's
 * relative power adds a capped amount. Launch angle varies (line drives to towering flies),
 * deterministically from the pitch and the timing.
 */
export function launchFor(k: number, power: number, hand: Hand, pitch: Pitch, salt: number, forgiving: boolean): Launch {
  const q = quality(k, forgiving);
  const u = hash01(salt, Math.round(k * 1000), 7),
    u2 = hash01(salt, Math.round(k * 1000), 13);
  const pull = hand === "right" ? -1 : 1;
  const spray = pull * -k * TUNING.sprayPerK + (u2 - 0.5) * 6;
  const pw = Math.max(0, Math.min(1, power));
  const ev = TUNING.evBase + q * TUNING.evSpan * (TUNING.powerBase + TUNING.powerGain * pw) + TUNING.pitchShare * pitch.mph;
  const a = Math.abs(k);
  let launch: number;
  if (a <= 0.35) launch = 20 + 18 * u;
  else if (a <= 0.75) launch = 8 + 30 * u;
  else launch = u < 0.5 ? -8 + 14 * u * 2 : 46 + 18 * (u - 0.5) * 2;
  // A higher pitch is hit a little flatter, a lower one a little higher.
  launch += (2.6 - pitch.h) * 3;
  return { ev, launch, spray, q, k };
}

// ——————————————————————— Ball flight ———————————————————————
export type P3 = { x: number; y: number; h: number };
export type Flight = {
  outcome: Exclude<Outcome, "miss" | "taken">;
  /** Path points every `step` seconds from contact. */
  path: P3[];
  step: number;
  /** Seconds after contact when the result is known (clears the wall, lands, goes foul). */
  knownAt: number;
  /** Feet from home plate to the projected landing point (where it would come down at field level). */
  distance: number;
  spray: number;
  offWall: boolean;
  target: boolean;
  /** Launch angle family, for the words. */
  kind: "grounder" | "line drive" | "fly ball" | "pop-up";
};
const kindOf = (launch: number): Flight["kind"] => (launch < 10 ? "grounder" : launch < 24 ? "line drive" : launch < 48 ? "fly ball" : "pop-up");
/**
 * Fly a batted ball (3D, gravity and drag, fixed small steps) and resolve it from the actual
 * trajectory: crossings between steps are checked so a fast ball can't skip the wall or a target.
 * A fair airborne ball over the top of the wall is a home run; under the top it stays in play.
 */
export function fly(l: Launch, activeTarget: number | null): Flight {
  const dt = 1 / 240;
  const v0 = l.ev * 1.4667;
  const la = (l.launch * Math.PI) / 180,
    sa = (l.spray * Math.PI) / 180;
  let x = 0,
    y = CONTACT_Y,
    h = 3,
    vx = v0 * Math.cos(la) * Math.sin(sa),
    vy = v0 * Math.cos(la) * Math.cos(sa),
    vh = v0 * Math.sin(la);
  const path: P3[] = [{ x, y, h }];
  // Coarse, rounded points: the path rides in every snapshot while the ball flies.
  const step = 1 / 15;
  const rnd = (v: number) => Math.round(v * 10) / 10;
  let t = 0,
    nextSample = step;
  let outcome: Flight["outcome"] | null = null,
    knownAt = 0,
    distance = 0,
    offWall = false,
    target = false,
    cleared = false,
    landed = false,
    bounces = 0;
  const tp = activeTarget === null ? null : targetPos(TARGETS[activeTarget]);
  const tr = activeTarget === null ? 0 : TARGETS[activeTarget].r;
  const fairAt = (px: number, py: number) => Math.abs(sprayOf(px, py)) <= FOUL_ANGLE;
  for (let i = 0; i < 240 * 9; i++) {
    const sp = Math.hypot(vx, vy, vh);
    const k = TUNING.drag * sp;
    const nx = x + vx * dt,
      ny = y + vy * dt,
      nh = h + vh * dt;
    vx -= k * vx * dt;
    vy -= k * vy * dt;
    vh -= (TUNING.gravity + k * vh) * dt;
    const r0 = Math.hypot(x, y),
      r1 = Math.hypot(nx, ny);
    // The wall (only reached by balls going out over fair territory, or foul past the poles).
    if (!cleared && !offWall && !landed && ny > 0) {
      const w1 = wallDist(sprayOf(nx, ny));
      if (r0 < wallDist(sprayOf(x, y)) && r1 >= w1) {
        const f = (w1 - r0) / Math.max(1e-6, r1 - r0);
        const hc = h + (nh - h) * f;
        const xc = x + (nx - x) * f,
          yc = y + (ny - y) * f;
        if (!fairAt(xc, yc)) {
          if (outcome === null) {
            outcome = "foul";
            knownAt = t + dt * f;
          }
        } else if (hc > WALL_H) {
          cleared = true;
          if (outcome === null) {
            outcome = "hr";
            knownAt = t + dt * f;
          }
        } else {
          // Off the wall below the top: it stays in play and drops back.
          offWall = true;
          vx *= -0.28;
          vy *= -0.28;
          if (outcome === null) {
            outcome = "inplay";
            knownAt = t + dt * f + 0.25;
          }
        }
      }
    }
    // The active target: does this step's segment pass through it? (A valid home run only.)
    if (tp && cleared && !target) {
      const sx = nx - x,
        sy = ny - y,
        sh = nh - h;
      const len2 = sx * sx + sy * sy + sh * sh || 1;
      const u = Math.max(0, Math.min(1, ((tp.x - x) * sx + (tp.y - y) * sy + (tp.h - h) * sh) / len2));
      const d = Math.hypot(x + sx * u - tp.x, y + sy * u - tp.y, h + sh * u - tp.h);
      if (d <= tr) target = true;
    }
    x = nx;
    y = ny;
    h = nh;
    t += dt;
    if (h <= 0 && !landed) {
      landed = true;
      distance = Math.hypot(x, y);
      if (outcome === null) {
        outcome = fairAt(x, y) && y > 0 ? "inplay" : "foul";
        knownAt = t;
      }
      if (outcome !== "hr") {
        // Bounce and roll a little so the ball doesn't stop dead.
        h = 0;
        vh = Math.abs(vh) * 0.3;
        vx *= 0.55;
        vy *= 0.55;
      }
    } else if (h <= 0 && landed && outcome !== "hr") {
      h = 0;
      if (++bounces > 3 || Math.abs(vh) < 3) {
        vh = 0;
        vx *= 0.97;
        vy *= 0.97;
      } else vh = Math.abs(vh) * 0.3;
    }
    if (t >= nextSample) {
      path.push({ x: rnd(x), y: rnd(y), h: rnd(Math.max(0, h)) });
      nextSample += step;
    }
    // A home run's flight ends where it comes down (the projected landing point); others roll a bit.
    if (outcome === "hr" && landed) break;
    if (landed && outcome !== "hr" && t > knownAt + 1.6) break;
  }
  if (outcome === null) {
    outcome = "inplay";
    knownAt = t;
  }
  if (!distance) distance = Math.hypot(x, y);
  return { outcome, path, step, knownAt, distance: Math.round(distance), spray: l.spray, offWall, target: outcome === "hr" && target, kind: kindOf(l.launch) };
}
/** Ball position along a flight at `t` seconds after contact. */
export function flightAt(f: Pick<Flight, "path" | "step">, t: number): P3 {
  const i = Math.max(0, t / f.step);
  const a = Math.min(f.path.length - 1, Math.floor(i)),
    b = Math.min(f.path.length - 1, a + 1);
  const k = Math.min(1, i - a);
  const p = f.path[a],
    q = f.path[b];
  return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, h: p.h + (q.h - p.h) * k };
}
export const flightEnd = (f: Pick<Flight, "path" | "step">) => (f.path.length - 1) * f.step;

// ——————————————————————— Scoring ———————————————————————
export type Award = { label: string; pts: number };
/** Points for one pitch, each bonus once. A 430 ft home run that hits the target: 100 + 50 + 25 = 175. */
export function awardsFor(outcome: Outcome, distance: number, target: boolean): Award[] {
  if (outcome === "hr") {
    const out: Award[] = [{ label: "Home run", pts: SCORING.homeRun }];
    if (target) out.push({ label: "Target", pts: SCORING.target });
    if (distance >= SCORING.longBallFt) out.push({ label: `${SCORING.longBallFt}+ ft`, pts: SCORING.longBall });
    return out;
  }
  if (outcome === "inplay") return [{ label: "Fair hit", pts: SCORING.inPlay }];
  return [];
}
export const pointsOf = (a: Award[]) => a.reduce((s, x) => s + x.pts, 0);
/** Feedback words, e.g. "Early · Pulled foul", "Perfect timing · 412 ft home run". */
export function resultWords(outcome: Outcome, k: number, f: Flight | null, hand: Hand, forgiving = false) {
  const t = timingWord(k, forgiving);
  if (outcome === "taken") return "Taken pitch";
  if (outcome === "miss") return `${t} · Swing and miss`;
  if (!f) return t;
  const pull = hand === "right" ? f.spray < -12 : f.spray > 12,
    oppo = hand === "right" ? f.spray > 12 : f.spray < -12;
  const field = pull ? "Pull-side" : oppo ? "Opposite-field" : "Up the middle:";
  if (outcome === "foul") return `${t} · ${pull ? "Pulled foul" : oppo ? "Opposite-field foul" : "Foul"}`;
  if (outcome === "hr") return `${t} · ${f.distance} ft home run${f.target ? " · TARGET!" : ""}`;
  return `${t} · ${field === "Up the middle:" ? "Up the middle," : field} ${f.kind}${f.offWall ? " off the wall" : ""} · ${f.distance} ft`;
}

// ——————————————————————— Round state (sent in snapshots) ———————————————————————
export type Batter = {
  id: string;
  name: string;
  hand: Hand;
  score: number;
  hrs: number;
  longest: number;
  streak: number;
  bestStreak: number;
  /** One code per official pitch: H home run, T target home run, F fair hit, X foul, M miss, K taken. */
  log: string[];
};
export type DerbyPhone = {
  id: string;
  name: string;
  hand: Hand;
  connected: boolean;
  lastSeen: number;
  sensors: boolean;
  calibrated: boolean;
  ready: boolean;
  lagMs: number;
};
export type DerbyPhase = "lobby" | "ready" | "windup" | "pitch" | "inplay" | "result" | "over";
export type DerbyMode = "solo" | "pass";
export type PitchNow = Pitch & {
  /** Increases every pitch (practice too): swings carry it so a late one can't count for the next pitch. */
  id: number;
  practice: boolean;
  /** Sim time of release and of reaching the contact point. */
  releaseAt: number;
  contactAt: number;
  /** Server wall-clock ms of the contact point (for test helpers). */
  contactMs: number;
  dur: number;
};
export type Play = {
  pitchId: number;
  practice: boolean;
  batter: string;
  outcome: Outcome;
  words: string;
  timing: string;
  /** Timing error (ms, − early) and its −1..1 form. */
  errMs: number;
  k: number;
  power: number;
  src: "phone" | "tap" | "keyboard" | "none";
  /** Contact sim time (flight starts here), and when the result is known. */
  at: number;
  knownAt: number;
  flight: Flight | null;
  awards: Award[];
  points: number;
  distance: number;
  target: boolean;
  /** Set once the result is scored (keeps repeated snapshots and messages from scoring twice). */
  scored: boolean;
};
export type Derby = {
  game: "derby";
  mode: DerbyMode;
  phase: DerbyPhase;
  phaseAt: number;
  time: number;
  paused: boolean;
  /** Wall-clock time the derby was paused (keeps the pitch's contact time in step). */
  pausedMs?: number;
  batters: Batter[];
  turn: number;
  /** Official pitch index for the batter who is up (0..9). */
  pitchNo: number;
  /** Practice pitches left (only before the first batter's first official pitch). */
  practiceLeft: number;
  seed: number;
  pitches: Pitch[];
  pitch: PitchNow | null;
  pitchSeq: number;
  play: Play | null;
  /** Ball position now (pitch or batted ball). */
  ball: P3 | null;
  activeTarget: number;
  phones: DerbyPhone[];
  /** A phone was used this round: wait for it between pitches (unless the player chose keyboard). */
  usedPhone: boolean;
  fallback: boolean;
  waiting: boolean;
  message: string;
  event: number;
  /** Personal best of the signed-in account on the TV (null = not signed in), and a new one. */
  best: number | null;
  signedIn: boolean;
  newBest: boolean;
  /** Final ranking (batter ids, best first) and places (shared when all three stats tie). */
  ranking: { id: string; place: number }[];
};
export const MAX_BATTERS = 4;
export const forgivingFor = (d: Pick<Derby, "pitchNo">, practice: boolean) => practice || d.pitchNo < TUNING.easyPitches;
/** Rank by total score, then home runs, then longest home run; equal on all three share a place. */
export function rank(batters: Batter[]) {
  const sorted = [...batters].sort((a, b) => b.score - a.score || b.hrs - a.hrs || b.longest - a.longest);
  const out: { id: string; place: number }[] = [];
  sorted.forEach((b, i) => {
    const prev = sorted[i - 1];
    const same = prev && prev.score === b.score && prev.hrs === b.hrs && prev.longest === b.longest;
    out.push({ id: b.id, place: same ? out[i - 1].place : i + 1 });
  });
  return out;
}

// ——————————————————————— Phone: the bat swing reader ———————————————————————
export type BatSample = {
  /** ms */
  t: number;
  alpha: number;
  beta: number;
  gamma: number;
  /** rotationRate (deg/s, W3C: alpha about the screen normal, beta about x, gamma about y). */
  ra: number;
  rb: number;
  rg: number;
};
export type BatSwing = {
  /** Phone time (ms) the swing is judged at: its peak, or `captureMs` after it qualified. */
  t: number;
  /** Peak forward turn rate (rad/s about the vertical). */
  peak: number;
  /** Relative power 0..1 (1 = this player's full swing). */
  power: number;
};
/**
 * Reads a bat swing from the phone's rotation rate. The phone is held in the batting hand; the
 * swing is the phone turning about the vertical (gravity) axis, so it works whatever way the
 * phone sits in the hand. The calibration swing sets which way is "forward" and the player's
 * normal peak; resting noise sets a floor. A backswing (turning the other way) is ignored, so
 * backswing + swing is one action. The swing is sent near the qualifying forward motion (its
 * peak, at most `captureMs` after it crossed the trigger), not after the follow-through.
 */
export class BatReader {
  /** +1 / −1: the vertical-turn direction of a forward swing (learned from calibration). */
  dir = 1;
  /** Calibration swing peak (rad/s). */
  normal = TUNING.defaultNormal;
  /** Resting noise (rad/s) from holding still. */
  noise = 0.3;
  private armedAt = 0;
  private lastSwing = -1e9;
  private rearmed = true;
  private start = -1;
  private peak = 0;
  private peakAt = 0;
  private prevF = 0;
  /** Latest forward turn rate (rad/s), for meters. */
  live = 0;
  trigger() {
    return Math.max(TUNING.triggerMin, Math.min(TUNING.triggerMax, this.normal * TUNING.triggerOfNormal), this.noise * TUNING.noiseFactor);
  }
  /** Signed turn rate about the vertical (rad/s) and the total rate. */
  static vertical(s: BatSample) {
    const { X, Y, Z } = deviceAxes(s.alpha, s.beta, s.gamma);
    const r = Math.PI / 180;
    const wx = s.rb * r,
      wy = s.rg * r,
      wz = s.ra * r;
    const w = [X[0] * wx + Y[0] * wy + Z[0] * wz, X[1] * wx + Y[1] * wy + Z[1] * wz, X[2] * wx + Y[2] * wy + Z[2] * wz];
    return { v: w[2], total: Math.hypot(wx, wy, wz) };
  }
  reset() {
    this.start = -1;
    this.peak = 0;
    this.prevF = 0;
  }
  /** Feed one sample; returns a swing once per real swing. */
  feed(s: BatSample): BatSwing | null {
    const { v, total } = BatReader.vertical(s);
    const f = v * this.dir;
    this.live = f;
    if (!this.rearmed) {
      if (Math.abs(f) < TUNING.rearmRad && s.t - this.lastSwing > TUNING.refractoryMs) this.rearmed = true;
      this.prevF = f;
      return null;
    }
    const trig = this.trigger();
    // Mostly a turn about the vertical (not a flick of the wrist in another plane).
    const flat = total > 0 && Math.abs(v) / total > 0.5;
    if (this.start < 0) {
      if (f >= trig && flat) {
        this.start = s.t;
        this.peak = f;
        this.peakAt = s.t;
      }
      this.prevF = f;
      return null;
    }
    if (f > this.peak) {
      this.peak = f;
      this.peakAt = s.t;
    }
    const slowing = f < this.peak * 0.93;
    const out = slowing || s.t - this.start >= TUNING.captureMs;
    this.prevF = f;
    if (!out) return null;
    const peak = this.peak;
    const at = slowing ? this.peakAt : s.t;
    this.start = -1;
    this.lastSwing = s.t;
    this.rearmed = false;
    void this.armedAt;
    return { t: at, peak, power: powerOf(peak, this.normal) };
  }
}
/** Relative swing power: a compact swing at `fullOfNormal` of the calibration peak is full power. */
export function powerOf(peak: number, normal: number) {
  if (!Number.isFinite(peak) || !Number.isFinite(normal) || normal <= 0) return TUNING.fallbackPower;
  return Math.max(0, Math.min(1, peak / (normal * TUNING.fullOfNormal)));
}
/**
 * Calibration: resting noise from samples held still, and the forward direction and normal peak
 * from one comfortable practice swing (its strongest turn about the vertical).
 */
export function calibrate(still: BatSample[], swing: BatSample[]): { ok: true; noise: number; dir: number; normal: number } | { ok: false; reason: string } {
  const rates = still.map((s) => BatReader.vertical(s).total);
  if (rates.length < 10) return { ok: false, reason: "Hold still a moment longer" };
  const mean = rates.reduce((a, b) => a + b, 0) / rates.length;
  const sd = Math.sqrt(rates.reduce((a, b) => a + (b - mean) ** 2, 0) / rates.length);
  const noise = Math.max(0.15, mean + 3 * sd);
  if (noise > 1.2) return { ok: false, reason: "Too much movement: hold the phone still" };
  let best = 0;
  for (const s of swing) {
    const v = BatReader.vertical(s).v;
    if (Math.abs(v) > Math.abs(best)) best = v;
  }
  if (Math.abs(best) < TUNING.triggerMin * 1.1) return { ok: false, reason: "That swing was too gentle: swing through like a bat" };
  return { ok: true, noise, dir: best > 0 ? 1 : -1, normal: Math.min(30, Math.abs(best)) };
}

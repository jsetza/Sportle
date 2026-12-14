import { MotionFilter, wrap } from "./motion.ts";
import {
  pointAt,
  windows,
  radius,
  type Note,
  type Point,
  type Config,
} from "./pulsecharts.ts";
export const clamp = (v: number, min = -1, max = 1) =>
  Math.max(min, Math.min(max, v));
export const ranks = [
  "Bronze",
  "Silver",
  "Gold",
  "Platinum",
  "Diamond",
  "Radiant",
];
export const rank = (a: number) =>
  ranks[[50, 70, 82, 92, 98].filter((x) => a >= x).length];
export const grades = ["Perfect", "Great", "Good", "Miss"];
export const hue = ["#71ffe1", "#d7a4ff", "#ffd778", "#ff86ac"];
export type Sample = Point & { t: number; roll: number };
export class PulseReader {
  filter = new MotionFilter();
  sensitivity = 1;
  range = 24;
  peak = 0;
  gyro = 0;
  still = 0;
  sample(a: number, b: number, g: number, screen: number, t: number) {
    const f = this.filter;
    f.orientation(a, b, g, screen, t);
    const { yaw, pitch, roll } = f.angle;
    this.peak = Math.max(this.peak, Math.abs(yaw), Math.abs(pitch));
    // Suppress slow sensor creep only inside the neutral dead zone.
    if (this.gyro < 2 && Math.abs(yaw) < 2 && Math.abs(pitch) < 2) {
      if (!this.still) this.still = t;
      if (t - this.still > 1200)
        f.neutral.yaw += wrap(a - f.neutral.yaw) * 0.012;
    } else this.still = 0;
    const axis = (n: number) =>
      clamp(
        (Math.sign(n) * Math.max(0, Math.abs(n) - 1.6) * this.sensitivity) /
          this.range,
      );
    return { x: axis(-yaw), y: axis(-pitch), roll: clamp(roll / 60) };
  }
  center() {
    this.filter.calibrate();
    this.peak = 0;
  }
  train() {
    this.range = clamp(this.peak * 0.83, 10, 42);
    this.center();
  }
}
export function median(samples: number[]) {
  const a = [...samples].sort((a, b) => a - b);
  return a.length ? a[Math.floor(a.length / 2)] : 0;
}
export const bias = (ms: number) => ((((ms + 325) % 650) + 650) % 650) - 325;
export const empty = () => ({
  score: 0,
  combo: 0,
  max: 0,
  points: 0,
  counts: [0, 0, 0, 0],
  early: 0,
  late: 0,
  hist: Array(11).fill(0) as number[],
  judged: 0,
  accuracy: 0,
  last: -1,
  delta: 0,
  at: 0,
  sustainMiss: 0,
  perfectRun: 0,
  longestPerfect: 0,
});
export type Stats = ReturnType<typeof empty>;
export type Pad = Sample & {
  id: string;
  ready: boolean;
  connected: boolean;
  seq: number;
  seen: number;
  hand: number;
  intensity: number;
};
export type Performer = {
  name: string;
  pads: Pad[];
  stats: Stats;
  skin: number;
  previous: number;
};
export type State = Config & {
  phase: "lobby" | "play" | "over";
  syncAt?: number;
  start: number;
  players: Performer[];
  round: number;
  daily: boolean;
};
export type Profile = {
  best: Record<string, number>;
  stars: number;
  unlocked: number;
};
export const profile = (): Profile => ({ best: {}, stars: 0, unlocked: 0 });
export const recordKey = (s: Config) =>
  [s.song, s.level, s.dual ? 2 : 1, s.mode].join("-");
export function award(book: Profile, s: Config, p: Performer) {
  if (s.mode === 3) return;
  const k = recordKey(s);
  book.best[k] = Math.max(book.best[k] || 0, p.stats.score);
  if (p.stats.accuracy >= 50) book.stars++;
  if (s.mode === 1 && p.stats.accuracy >= 60 && s.song === book.unlocked)
    book.unlocked = Math.min(6, book.unlocked + 1);
}
export type Result = { grade: number; points: number; delta: number };
const miss = { grade: 3, points: 0, delta: 0 };
// All times here are relative to the song epoch. A broken stream never draws a long phantom slash.
export function judge(n: Note, history: Sample[], level: number): Result {
  const [perfect, great, good] = windows(level),
    r = radius(level);
  const samples = history.filter(
    (p) => p.t >= n.t - good - 110 && p.t <= n.t + n.duration + good + 110,
  );
  let best = miss;
  if (n.duration) {
    let coverage = 0,
      quality = 0,
      path = 0,
      turn = 0;
    const hits = new Set<number>();
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1],
        b = samples[i],
        dt = b.t - a.t;
      if (dt <= 0 || dt > 110 || b.t < n.t || b.t > n.t + n.duration) continue;
      const u = (b.t - n.t) / n.duration,
        q = pointAt(n, u),
        dist = Math.hypot(q.x - b.x, q.y - b.y),
        travel = Math.hypot(b.x - a.x, b.y - a.y);
      const ok =
        n.kind === "Silence"
          ? travel / dt < 0.00085
          : n.kind === "Freestyle"
            ? travel / dt < 0.011
            : dist < r;
      if (!ok) continue;
      coverage += dt;
      quality +=
        dt *
        (n.kind === "Silence" || n.kind === "Freestyle"
          ? 1
          : 1 - (dist / r) * 0.45);
      path += travel;
      if (travel > 0.025 && Math.abs(u * 3 - Math.round(u * 3)) < 0.25)
        hits.add(Math.round(u * 3));
      if (n.kind === "Orbit")
        turn +=
          wrap(
            ((Math.atan2(b.y - n.y, b.x - n.x) -
              Math.atan2(a.y - n.y, a.x - n.x)) *
              180) /
              Math.PI,
          ) * n.dy;
    }
    if (
      coverage < n.duration * 0.52 ||
      (n.kind === "Orbit" && turn < 190) ||
      (n.kind === "Flow" && path < 0.35) ||
      (n.kind === "Freestyle" && (hits.size < 3 || path < 0.75 || path > 7))
    )
      return miss;
    const points = Math.min(100, Math.round((quality / n.duration) * 105));
    return { points, grade: points >= 90 ? 0 : points >= 72 ? 1 : 2, delta: 0 };
  }
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1],
      b = samples[i],
      dx = b.x - a.x,
      dy = b.y - a.y,
      len = Math.hypot(dx, dy),
      dt = b.t - a.t;
    if (dt <= 0 || dt > 110 || len < 0.018 || len / dt < 0.00125) continue;
    const u = clamp(((n.x - a.x) * dx + (n.y - a.y) * dy) / len ** 2, 0, 1);
    const delta = Math.round(a.t + u * dt - n.t),
      err = Math.abs(delta);
    const distance = Math.hypot(a.x + dx * u - n.x, a.y + dy * u - n.y);
    if (err > good || distance > r) continue;
    const align = n.kind === "Burst" ? (dx * n.dx) / len : 1;
    if (align < 0.35) continue;
    const points = Math.round(
      60 -
        (35 * err) / good +
        20 * (1 - distance / r) +
        15 * align +
        5 * Math.min(1, len / 0.14),
    );
    if (points > best.points)
      best = {
        points,
        delta,
        grade: err <= perfect ? 0 : err <= great ? 1 : 2,
      };
  }
  return best;
}
export function score(s: Stats, res: Result, n: Note, now: number) {
  s.last = res.grade;
  s.at = now;
  s.delta = res.delta;
  s.counts[res.grade]++;
  s.judged++;
  s.perfectRun = res.grade === 0 ? s.perfectRun + 1 : 0;
  s.longestPerfect = Math.max(s.longestPerfect, s.perfectRun);
  if (res.grade === 3) {
    s.combo = 0;
    if (n.kind === "Sustain") s.sustainMiss++;
  } else {
    s.max = Math.max(s.max, ++s.combo);
    s.points += res.points;
    s.score += res.points * Math.min(4, 1 + Math.floor(s.combo / 10));
    if (!n.duration) {
      s.hist[clamp(5 + Math.round(res.delta / 35), 0, 10)]++;
      if (res.delta < 0) s.early++;
      if (res.delta > 0) s.late++;
    }
  }
  s.accuracy = Math.round(s.points / s.judged);
}

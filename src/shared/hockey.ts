export const TITLE = "Air Hockey";
export const TUNING = {
  length: 2,
  width: 1,
  corner: 0.08,
  goal: 0.26,
  post: 0.007,
  puck: 0.032,
  mallet: 0.048,
  maxPuck: 11,
  maxMallet: 6,
  acceleration: 60,
  drag: 0.12,
  wallBounce: 0.9,
  malletBounce: 0.85,
  friction: 0.012,
  dt: 1 / 120,
  impacts: 4,
  eps: 1e-7,
  deadSpeed: 0.05,
  deadTime: 3,
  trapTime: 3,
  limit: 7,
  flick: 0.06,
  flickTime: 0.12,
  cooldown: 0.6,
  flickRate: 510,
  timeout: 4000,
  stale: 350,
  future: 100,
  rate: 80,
  serve: 0.56,
  pause: 1.45,
  timed: 180,
  botDelay: [0.26, 0.16, 0.09],
  horizon: [0.65, 1, 1.5],
  error: [0.12, 0.061, 0.022],
  attack: [0.43, 0.67, 0.91],
};
const C = TUNING;
export const L = C.length / 2,
  W = C.width / 2,
  G = C.goal / 2,
  R = C.puck,
  M = C.mallet;
export const clamp = (v: number, l: number, h: number) =>
  Math.max(l, Math.min(h, v));
export const sign = (team: number) => (team === 0 ? 1 : -1);
export type XY = { x: number; y: number };
export type Body = XY & { vx: number; vy: number };
export const body = (x = 0, y = 0, vx = 0, vy = 0): Body => ({ x, y, vx, vy });
export type Bat = Body & { id: string; team: number };
export type Impact = (
  surface: string,
  x: number,
  y: number,
  force: number,
) => void;
export const tables = ["Midnight Arcade", "Ultraviolet", "Ice Lab", "Solar"];
export const colors = [
  ["#2cf6ff", "#ff429f"],
  ["#bc70ff", "#adff48"],
  ["#fffafa", "#4aabff"],
  ["#ffc438", "#ff4334"],
];
export const modes = [
  "Warm-up lab",
  "You vs bot",
  "Local 1v1",
  "Online 1v1",
  "Co-op doubles",
  "Four-human doubles",
  "Ranked",
];
export const levels = ["Rookie", "Club", "Pro"],
  styles = ["Wall", "Striker", "Banker"];
export type Player = Bat & {
  name: string;
  display: string;
  bot: boolean;
  ready: boolean;
  online: boolean;
  hits: number;
  speed: number;
  goals: number;
  rating: number;
};
export type Event = XY & {
  id: number;
  kind: string;
  power: number;
  team: number;
  time: number;
};
export type Game = {
  mode: number;
  level: number;
  style: number;
  table: number;
  to: number;
  best: number;
  limit: boolean;
  phase: "lobby" | "playing" | "goal" | "over";
  paused: boolean;
  away: boolean;
  players: Player[];
  puck: Body;
  score: number[];
  wins: number[];
  game: number;
  remain: number;
  serve: number;
  side: number;
  held: number;
  time: number;
  wait: number;
  events: Event[];
  message: string;
  until: number;
  target: number;
  winner: number;
  round: number;
};
// Only the first mallet at the host display has phone pause privileges.
// A second household may have scanned its QR first.
export function hostMallet(g: Game) {
  return g.players.find((p) => !p.bot && p.display === "host");
}
export function target(team: number, x: number, y: number) {
  const d = sign(team);
  return { x: -d * clamp(-d * x, M, L - M), y: clamp(y, M - W, W - M) };
}
function cap(p: Body, max: number) {
  const s = Math.hypot(p.vx, p.vy);
  if (s > max) {
    p.vx *= max / s;
    p.vy *= max / s;
  }
}
// Move toward the target with a braking envelope. The returned velocity is the
// displacement of this tick divided by dt, also used for the relative sweep.
export function moveBat(b: Bat, q: XY, dt = C.dt) {
  const t = target(b.team, q.x, q.y);
  // Reserve equal braking authority on both axes even if a new target reverses one axis.
  const a = C.acceleration / Math.SQRT2,
    dv = a * dt;
  function chase(delta: number, v: number) {
    const dist = Math.abs(delta);
    const desired =
      Math.sign(delta) *
      Math.min(
        dist / dt,
        dist < dv * dt ? dist / dt : Math.sqrt(2 * a * dist) - dv,
      );
    return v + clamp(desired - v, -dv, dv);
  }
  b.vx = chase(t.x - b.x, b.vx);
  b.vy = chase(t.y - b.y, b.vy);
  cap(b, C.maxMallet);
  const next = target(b.team, b.x + b.vx * dt, b.y + b.vy * dt);
  b.vx = (next.x - b.x) / dt;
  b.vy = (next.y - b.y) / dt;
  b.x = next.x;
  b.y = next.y;
}
// Earliest contact with the outside of a post or a moving mallet.
function circle(x: number, y: number, u: number, v: number, r: number) {
  const a = u * u + v * v,
    b = x * u + y * v,
    c = x * x + y * y - r * r;
  if (c < -C.eps) return 0;
  const disc = b * b - a * c;
  if (!a || disc < 0 || b >= 0) return Infinity;
  return (-b - Math.sqrt(disc)) / a;
}
const ends = [-1, 1];
const flatX = L - C.corner,
  flatY = W - C.corner,
  arc = C.corner - R,
  throat = G - C.post;
// Bat positions are supplied at the END of this step. Return the scoring side, or -1.
export function stepPuck(
  p: Body,
  dt = C.dt,
  bats: readonly Bat[] = [],
  hit?: Impact,
) {
  cap(p, C.maxPuck);
  let left = dt;
  for (let i = 0; i < C.impacts && left > 1e-9; i++) {
    let best = left + 1,
      nx = 0,
      ny = 0,
      push = 0,
      kind = "",
      mx = 0,
      my = 0;
    function choose(
      t: number,
      a: number,
      b: number,
      id: string,
      penetration = 0,
      u = 0,
      v = 0,
    ) {
      if (!Number.isFinite(t) || t < -C.eps || t > left + C.eps || t >= best)
        return;
      if (penetration <= C.eps && (p.vx - u) * a + (p.vy - v) * b >= -1e-10)
        return;
      best = Math.max(0, t);
      nx = a;
      ny = b;
      kind = id;
      push = Math.max(0, penetration);
      mx = u;
      my = v;
    }
    for (const sx of ends) {
      const x = p.x * sx,
        vx = p.vx * sx;
      const y = p.y * sx,
        vy = p.vy * sx;
      let t = y > W - R ? 0 : (W - R - y) / vy;
      if (Math.abs(p.x + p.vx * t) <= flatX + C.eps)
        choose(t, 0, -sx, sx > 0 ? "south" : "north", y - W + R);
      t = x > L - R ? 0 : (L - R - x) / vx;
      const along = Math.abs(p.y + p.vy * t);
      if (along >= G - C.eps && along <= flatY + C.eps && x <= L)
        choose(t, -sx, 0, sx > 0 ? "east" : "west", x - L + R);
      // Side walls behind the post keep a grazing shot in the slot until fully over the line.
      t = y > throat - R ? 0 : (throat - R - y) / vy;
      if (Math.abs(p.x + p.vx * t) >= L && y <= G)
        choose(t, 0, -sx, "post", y - throat + R);
      if (vx > 0) {
        t = (L + R - x) / vx;
        if (Math.abs(p.y + t * p.vy) <= G - R + C.eps)
          choose(t, -sx, 0, "goal");
      }
      for (const sy of ends) {
        const dy = p.y * sy,
          w = p.vy * sy;
        const ax = x - flatX,
          ay = dy - flatY;
        // Outside the arc's quadrant only an eventual exit through its quadrant counts.
        const qx = ax + vx * left,
          qy = ay + w * left;
        if (
          (qx >= 0 && qy >= 0) ||
          (ax >= 0 && ay >= 0) ||
          (Math.max(ax, qx) >= 0 && Math.max(ay, qy) >= 0)
        ) {
          const a = vx * vx + w * w,
            b = ax * vx + ay * w,
            c = ax * ax + ay * ay - arc * arc;
          t =
            ax >= 0 && ay >= 0 && c > C.eps
              ? 0
              : (Math.sqrt(b * b - a * c) - b) / a;
          const zx = ax + t * vx,
            zy = ay + t * w,
            len = Math.hypot(zx, zy);
          if (zx >= -C.eps && zy >= -C.eps && len)
            choose(t, (-sx * zx) / len, (-sy * zy) / len, "corner", len - arc);
        }
        const px = x - L,
          py = dy - G;
        if (
          Math.abs(px) > C.maxPuck * left + R + C.post ||
          Math.abs(py) > C.maxPuck * left + R + C.post
        )
          continue;
        t = circle(px, py, vx, w, R + C.post);
        const tx = px + vx * t,
          ty = py + w * t,
          l = Math.hypot(tx, ty);
        choose(
          t,
          l ? (sx * tx) / l : -sx,
          l ? (sy * ty) / l : 0,
          "post",
          R + C.post - l,
        );
      }
    }
    for (const b of bats) {
      const ax = p.x - b.x + b.vx * left,
        ay = p.y - b.y + b.vy * left,
        u = p.vx - b.vx,
        v = p.vy - b.vy;
      const t = circle(ax, ay, u, v, R + M);
      if (t > left || !isFinite(t)) continue;
      const x = ax + t * u,
        y = ay + t * v,
        l = Math.hypot(x, y);
      choose(
        t,
        l ? x / l : sign(b.team),
        l ? y / l : 0,
        b.id,
        R + M - l,
        b.vx,
        b.vy,
      );
    }
    if (!kind) {
      p.x += left * p.vx;
      p.y += left * p.vy;
      break;
    }
    p.x += best * p.vx;
    p.y += best * p.vy;
    left -= best;
    if (kind === "goal") return p.x > 0 ? 0 : 1;
    const bat = bats.some((b) => b.id === kind);
    const normal = (p.vx - mx) * nx + (p.vy - my) * ny;
    p.x += nx * (push + C.eps);
    p.y += ny * (push + C.eps);
    if (normal < 0) {
      const tan = (p.vy - my) * nx - (p.vx - mx) * ny;
      const impulse = (1 + (bat ? C.malletBounce : C.wallBounce)) * normal;
      p.vx += -impulse * nx + C.friction * tan * ny;
      p.vy += -impulse * ny - C.friction * tan * nx;
      cap(p, C.maxPuck);
      hit?.(kind, p.x, p.y, -normal);
    }
    // A pinch is a sliding constraint. Do not bounce repeatedly between coincident surfaces.
    if (bat) {
      if (Math.abs(p.y) > W - R) {
        p.y = clamp(p.y, R - W, W - R);
        p.vy = 0;
      }
      if (Math.abs(p.x) > L - R && Math.abs(p.y) > G) {
        p.x = clamp(p.x, R - L, L - R);
        p.vx = 0;
      }
    }
  }
  const f = Math.exp(-C.drag * dt);
  p.vx *= f;
  p.vy *= f;
  return -1;
}

import { OneEuro, SliceReader } from "./slice.ts";
export class MalletReader {
  pointer = new SliceReader();
  fx = new OneEuro(2.7, 0.065);
  fy = new OneEuro(2.7, 0.065);
  x = 0;
  y = 0;
  tiltX = 0;
  tiltY = 0;
  centerX = 0;
  centerY = 0;
  at = -1;
  rate = 0;
  lastFlick = -1000;
  armed = true;
  steady = 0;
  lastX = 0;
  lastY = 0;
  center(now: number) {
    this.centerX = this.tiltX;
    this.centerY = this.tiltY;
    this.x = this.y = 0;
    this.fx.reset();
    this.fy.reset();
    this.steady = now;
    this.lastX = this.lastY = 0;
    return this.pointer.calibrate();
  }
  rotation(rate: number, t: number) {
    this.rate = rate;
    this.pointer.rad = (rate * Math.PI) / 180;
    if (rate < 100) this.armed = true;
    if (rate < C.flickRate || !this.armed) return false;
    this.armed = false;
    if (t - this.lastFlick < 1000 * C.cooldown) return false;
    this.lastFlick = t;
    return true;
  }
  orientation(
    a: number,
    b: number,
    g: number,
    angle: number,
    t: number,
    point: boolean,
  ) {
    const theta = (angle * Math.PI) / 180;
    this.tiltX = g * Math.cos(theta) - b * Math.sin(theta);
    this.tiltY = b * Math.cos(theta) + g * Math.sin(theta);
    this.pointer.orientation(a, b, g, t);
    const curve = (n: number) =>
      Math.sign(n) * clamp((Math.abs(n) - 1.4) / 21, 0, 1) ** 1.18;
    this.at = t;
    if (point) {
      this.x = this.pointer.x;
      this.y = -this.pointer.y;
      if (
        this.rate > 6 ||
        Math.hypot(this.x - this.lastX, this.y - this.lastY) > 0.026
      ) {
        this.steady = t;
        this.lastX = this.x;
        this.lastY = this.y;
      }
      if (t - this.steady >= 1000 && Math.hypot(this.x, this.y) > 0.05)
        this.center(t);
    } else {
      this.x = curve(this.fx.filter(this.tiltX - this.centerX, t));
      this.y = curve(this.fy.filter(this.tiltY - this.centerY, t));
    }
  }
}
// Screen space always faces the other goal. North is the centre line.
export function fromPad(team: number, u: number, v: number) {
  return target(team, -sign(team) * v * L, sign(team) * (u - 0.5) * 2 * W);
}

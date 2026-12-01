/**
 * Sportle Golf ball physics (server-authoritative, stepped inside the 120 Hz loop).
 * Flight: gravity, air drag and spin lift (backspin keeps it up, sidespin curves it), with the
 * wind blowing through the air. Landing: bounce and check-up by surface and backspin. Roll: the
 * surface's slow-down plus the slope of the ground (greens are tilted and rolling). The cup takes
 * a ball that reaches it slowly enough; a fast one lips out. Game physics, not a measured flight.
 */
import { CUP_R, CUP_SPEED, SURF, heightAt, pastCliff, slopeAt, surfaceAt } from "../shared/golf.ts";
import type { Flight, Hole, P } from "../shared/golf.ts";

export const G = 9.81;
/** Air drag (per metre) and spin lift coefficients, tuned so full swings go the clubs' distances. */
export const DRAG = 0.0048;
export const LIFT = 0.00048;
/** How much each rad/s of backspin takes off the forward speed when the ball lands, by surface. */
const BITE: Record<string, number> = { green: 0.012, fairway: 0.007, tee: 0.007, rough: 0.003, sand: 0, ob: 0.003 };
export type Launch = {
  x: number;
  y: number;
  /** Degrees from +y (straight down the hole), + = right. */
  heading: number;
  speed: number;
  /** Launch angle (degrees above the ground). */
  launch: number;
  back: number;
  /** Sidespin (rad/s): + curves the ball right. */
  side: number;
};
export function launchBall(h: Hole, l: Launch): Flight {
  const r = (l.heading * Math.PI) / 180,
    up = (l.launch * Math.PI) / 180;
  const fx = Math.sin(r),
    fy = Math.cos(r);
  const flat = Math.cos(up) * l.speed;
  // Spin axis: backspin about the shot's right-hand side; a curve to the right is spin about "down".
  const right = [fy, -fx];
  return {
    x: l.x,
    y: l.y,
    h: heightAt(h, l.x, l.y),
    vx: fx * flat,
    vy: fy * flat,
    vh: Math.sin(up) * l.speed,
    spin: [right[0] * l.back, right[1] * l.back, -l.side],
    back: l.back,
    phase: l.launch > 0.5 ? "air" : "roll",
    bounces: 0,
    tree: 0,
    land: l.launch > 0.5 ? null : { x: l.x, y: l.y },
    t: 0,
  };
}
const done = (b: Flight) => b.phase === "rest" || b.phase === "holed" || b.phase === "water" || b.phase === "ob";
/** Advance the ball by dt (s). `pin` is the cup. */
export function stepBall(b: Flight, h: Hole, pin: P, wind: { x: number; y: number }, dt: number) {
  if (done(b)) return;
  const n = b.phase === "air" ? 4 : 6;
  for (let i = 0; i < n && !done(b); i++) sub(b, h, pin, wind, dt / n);
}
function sub(b: Flight, h: Hole, pin: P, wind: { x: number; y: number }, dt: number) {
  b.t += dt;
  if (b.t > 40) {
    b.phase = "rest";
    return;
  }
  if (b.phase === "air") {
    // Wind is weaker near the ground and stronger up high.
    const wk = Math.min(1.25, 0.45 + Math.max(0, b.h) / 30);
    const rx = b.vx - wind.x * wk,
      ry = b.vy - wind.y * wk,
      rz = b.vh;
    const s = Math.hypot(rx, ry, rz);
    const [wx, wy, wz] = b.spin;
    // Magnus: spin × relative velocity.
    const mx = wy * rz - wz * ry,
      my = wz * rx - wx * rz,
      mz = wx * ry - wy * rx;
    b.vx += (-DRAG * s * rx + LIFT * mx) * dt;
    b.vy += (-DRAG * s * ry + LIFT * my) * dt;
    b.vh += (-DRAG * s * rz + LIFT * mz - G) * dt;
    const k = 1 - 0.05 * dt;
    b.spin = [wx * k, wy * k, wz * k];
    b.back *= k;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.h += b.vh * dt;
    // Trees: a ball through a canopy drops nearly dead, knocked back a little.
    for (const t of h.trees) {
      const dx = b.x - t.x,
        dy = b.y - t.y,
        d = Math.hypot(dx, dy);
      if (d < t.r && b.h < t.h && b.h > 1.5) {
        const sp = Math.hypot(b.vx, b.vy);
        b.vx = (dx / (d || 1)) * sp * 0.18;
        b.vy = (dy / (d || 1)) * sp * 0.18;
        b.vh = Math.min(b.vh, 0) * 0.3;
        b.spin = [0, 0, 0];
        b.back = 0;
        b.tree++;
        b.x = t.x + (dx / (d || 1)) * (t.r + 0.05);
        b.y = t.y + (dy / (d || 1)) * (t.r + 0.05);
        break;
      }
    }
    const ground = heightAt(h, b.x, b.y);
    if (b.h <= ground && b.vh < 0) land(b, h, pin, ground);
    return;
  }
  // Rolling.
  const surf = surfaceAt(h, b.x, b.y);
  if (surf === "water" || pastCliff(h, b.x, b.y) > 0) {
    b.phase = "water";
    return;
  }
  if (surf === "ob") {
    b.phase = "ob";
    return;
  }
  const [gx, gy] = slopeAt(h, b.x, b.y);
  // A ball rolling down a slope gains 5/7 of g·slope.
  const ax = (-5 / 7) * G * gx,
    ay = (-5 / 7) * G * gy;
  let s = Math.hypot(b.vx, b.vy);
  // Off the green, grass also drags more the faster the ball runs (keeps roll-outs short).
  const dec = SURF[surf].roll + (surf === "green" ? 0 : 0.09 * s);
  if (s < 0.025 && Math.hypot(ax, ay) < dec * 0.92) {
    // A ball that dies over the cup drops in rather than resting on its edge.
    cup(b, pin);
    if (b.phase === "holed") return;
    b.vx = b.vy = 0;
    b.phase = "rest";
    b.h = heightAt(h, b.x, b.y);
    return;
  }
  b.vx += ax * dt;
  b.vy += ay * dt;
  s = Math.hypot(b.vx, b.vy);
  const cut = Math.min(s, dec * dt);
  if (s > 0) {
    b.vx -= (b.vx / s) * cut;
    b.vy -= (b.vy / s) * cut;
  }
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.h = heightAt(h, b.x, b.y);
  cup(b, pin);
}
/** The cup: slow enough drops in; too fast clips the edge and carries on, slowed and turned. */
function cup(b: Flight, pin: P) {
  const dx = b.x - pin.x,
    dy = b.y - pin.y;
  if (dx * dx + dy * dy > CUP_R * CUP_R) return;
  const s = Math.hypot(b.vx, b.vy);
  if (s < CUP_SPEED) {
    b.phase = "holed";
    b.x = pin.x;
    b.y = pin.y;
    b.vx = b.vy = b.vh = 0;
    return;
  }
  // Lip-out: turn away from the centre a little and lose a third of the speed.
  const cross = dx * b.vy - dy * b.vx;
  const turn = (cross > 0 ? 1 : -1) * 0.45;
  const c = Math.cos(turn),
    sn = Math.sin(turn);
  const vx = (b.vx * c - b.vy * sn) * 0.66,
    vy = (b.vx * sn + b.vy * c) * 0.66;
  b.vx = vx;
  b.vy = vy;
  b.x = pin.x + (vx / s) * CUP_R * 1.05;
  b.y = pin.y + (vy / s) * CUP_R * 1.05;
  b.bounces += 100; // marks a lip-out for the callout
}
function land(b: Flight, h: Hole, pin: P, ground: number) {
  b.h = ground;
  if (!b.land) b.land = { x: b.x, y: b.y };
  const surf = surfaceAt(h, b.x, b.y);
  if (surf === "water") {
    b.phase = "water";
    return;
  }
  if (surf === "ob") {
    b.phase = "ob";
    return;
  }
  // Straight into the cup (rare, and only when it isn't flying past).
  if (Math.hypot(b.x - pin.x, b.y - pin.y) < CUP_R * 1.4 && Math.hypot(b.vx, b.vy) < 9) {
    b.phase = "holed";
    b.x = pin.x;
    b.y = pin.y;
    b.vx = b.vy = b.vh = 0;
    return;
  }
  const S = SURF[surf];
  const s = Math.hypot(b.vx, b.vy);
  // Backspin checks the ball up; on a green a lot of spin can even pull it back a touch.
  let ns = s * S.keep - b.back * (BITE[surf] ?? 0) * (0.4 + 0.6 * Math.min(1, -b.vh / 12));
  ns = Math.max(surf === "green" ? -1.2 : 0, ns);
  const k = s > 0 ? ns / s : 0;
  b.vx *= k;
  b.vy *= k;
  b.vh = -b.vh * S.bounce;
  b.back *= 0.35;
  b.spin = [b.spin[0] * 0.35, b.spin[1] * 0.35, b.spin[2] * 0.2];
  b.bounces++;
  if (b.vh < 1.1 || surf === "sand") {
    b.vh = 0;
    b.phase = "roll";
  }
}
/** Run a shot to the end (bots' planning, aim preview, tests). */
export function simulate(h: Hole, l: Launch, pin: P, wind = { x: 0, y: 0 }, dt = 1 / 120) {
  const b = launchBall(h, l);
  let top = 0;
  for (let i = 0; i < 40 * 120 && !done(b); i++) {
    stepBall(b, h, pin, wind, dt);
    top = Math.max(top, b.h - heightAt(h, l.x, l.y));
  }
  return { ball: b, carry: b.land ? Math.hypot(b.land.x - l.x, b.land.y - l.y) : 0, total: Math.hypot(b.x - l.x, b.y - l.y), top };
}
export { done as ballDone };

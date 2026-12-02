/**
 * SYNTHETIC bat swings for tests (not a physical phone): the phone held upright in the batting
 * hand like a bat handle (top edge up, screen toward the batter). A swing turns it about the
 * vertical: an optional slow backswing one way, then a fast forward swing the other way and a
 * follow-through. Samples are W3C DeviceOrientation angles plus rotationRate, at any rate (Hz).
 * Also drives the derby phone page in the browser smoke test.
 */
import { slow } from "./patient.mjs";

const R2D = 180 / Math.PI;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (...vs) => vs.reduce((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]);
const mul = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
const norm = (v) => mul(v, 1 / Math.hypot(...v));
const rot = (v, k, a) => add(mul(v, Math.cos(a)), mul(cross(k, v), Math.sin(a)), mul(k, dot(k, v) * (1 - Math.cos(a))));
export function euler(Y, Z) {
  const X = cross(Y, Z);
  const beta = Math.asin(Math.max(-1, Math.min(1, Y[2]))) * R2D;
  const alpha = Math.atan2(-Y[0], Y[1]) * R2D;
  const gamma = Math.atan2(-X[2], Z[2]) * R2D;
  return { alpha, beta, gamma };
}
/** Held like a bat: top edge up (tilted back a little), screen toward the batter. */
const Y0 = norm([0, -0.25, 0.97]);
const Z0 = norm([0, -0.97, -0.25]);
export const GRIP = euler(Y0, Z0);
const UP = [0, 0, 1];
/** A sample at turn angle th (about the vertical), turn rate thd (rad/s) and a small wobble about the phone's x axis. */
function sample(t, th, thd, wob = 0, wobd = 0) {
  const X0 = cross(Y0, Z0);
  const Y1 = rot(Y0, X0, wob),
    Z1 = rot(Z0, X0, wob);
  const Y = rot(Y1, UP, th),
    Z = rot(Z1, UP, th),
    X = cross(Y, Z);
  const w = add(mul(UP, thd), mul(rot(X0, UP, th), wobd));
  return { t: Math.round(t * 100000) / 100, o: euler(Y, Z), r: { alpha: dot(w, Z) * R2D, beta: dot(w, X) * R2D, gamma: dot(w, Y) * R2D } };
}
/**
 * One swing. peak = forward turn speed (rad/s); dir = +1 / −1 which way forward turns;
 * back = backswing angle (0 = none). Returns { samples, peakAt (ms) }.
 */
export function swingSamples({ hz = 60, peak = 12, dir = 1, back = 0.5, still = 0.25, backTime = 0.45, through = 2.6 } = {}) {
  const out = [];
  const dt = 1 / hz;
  let t = 0;
  for (; t < still; t += dt) out.push(sample(t, 0, 0));
  const t0 = t;
  if (back > 0)
    for (; t < t0 + backTime; t += dt) {
      const k = (t - t0) / backTime;
      out.push(sample(t, (-dir * back * (1 - Math.cos(Math.PI * k))) / 2, ((-dir * back * Math.PI) / (2 * backTime)) * Math.sin(Math.PI * k)));
    }
  const t1 = t;
  const total = back + through;
  const Td = (total * Math.PI) / (2 * peak);
  for (; t < t1 + Td; t += dt) {
    const k = (t - t1) / Td;
    out.push(sample(t, dir * (-back + (total * (1 - Math.cos(Math.PI * k))) / 2), dir * peak * Math.sin(Math.PI * k)));
  }
  for (const end = t + 0.35; t < end; t += dt) out.push(sample(t, dir * through, 0));
  return { samples: out, peakAt: (t1 + Td / 2) * 1000 };
}
/** Only a backswing (turning the other way), then holding. */
export function backswingOnly({ hz = 60, dir = 1, back = 0.9, time = 0.25 } = {}) {
  const out = [];
  for (let t = 0; t < 0.2 + time + 0.4; t += 1 / hz) {
    const k = Math.max(0, Math.min(1, (t - 0.2) / time));
    out.push(sample(t, (-dir * back * (1 - Math.cos(Math.PI * k))) / 2, t >= 0.2 && t <= 0.2 + time ? ((-dir * back * Math.PI) / (2 * time)) * Math.sin(Math.PI * k) : 0));
  }
  return out;
}
/** Holding the phone: small grip shuffles and a wobble (never a swing). */
export function gripSamples({ hz = 60, secs = 3, amp = 0.12, freq = 1.4 } = {}) {
  const out = [];
  for (let t = 0; t < secs; t += 1 / hz) {
    const w = 2 * Math.PI * freq;
    out.push(sample(t, amp * Math.sin(w * t), amp * w * Math.cos(w * t), 0.1 * Math.sin(w * 1.7 * t), 0.1 * w * 1.7 * Math.cos(w * 1.7 * t)));
  }
  return out;
}
/** A tap on the screen: a jolt about the phone's own x axis (not a turn about the vertical). */
export function tapSamples({ hz = 60 } = {}) {
  const out = [];
  for (let t = 0; t < 0.6; t += 1 / hz) {
    const k = t > 0.2 && t < 0.25 ? Math.sin(((t - 0.2) / 0.05) * Math.PI) : 0;
    out.push(sample(t, 0, 0, 0.03 * k, 6 * k));
  }
  return out;
}
/** Holding still with sensor noise. */
export function stillSamples({ hz = 60, secs = 1, noise = 0.05, seed = 1 } = {}) {
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const out = [];
  for (let t = 0; t < secs; t += 1 / hz) {
    const x = sample(t, 0, 0);
    x.r = { alpha: x.r.alpha + r() * noise * R2D, beta: x.r.beta + r() * noise * R2D, gamma: x.r.gamma + r() * noise * R2D };
    out.push(x);
  }
  return out;
}
export const toBat = (s) => ({ t: s.t, alpha: s.o.alpha, beta: s.o.beta, gamma: s.o.gamma, ra: s.r.alpha, rb: s.r.beta, rg: s.r.gamma });
/** Feed samples to a BatReader; returns every swing it reads. */
export function readAll(reader, samples, t0 = 0) {
  const out = [];
  for (const s of samples) {
    const sw = reader.feed(toBat({ ...s, t: s.t + t0 }));
    if (sw) out.push(sw);
  }
  return out;
}

// ——— Browser page helpers (synthetic sensors on the real derby phone page) ———
/** Start 60 Hz synthetic sensors: orientation = window.testPose; motion from window.testQueue. */
export async function sensors(page, pose = GRIP) {
  await page.evaluate((pose) => {
    window.testPose = pose;
    window.testQueue = [];
    clearInterval(window.testSensors);
    window.testSensors = setInterval(() => {
      const s = window.testQueue.shift();
      const o = s ? s.o : window.testPose;
      window.dispatchEvent(new DeviceOrientationEvent("deviceorientation", o));
      const r = s ? s.r : { alpha: 0.3, beta: -0.2, gamma: 0.2 };
      window.dispatchEvent(
        new DeviceMotionEvent("devicemotion", {
          acceleration: { x: 0, y: 0, z: 0 },
          accelerationIncludingGravity: { x: 0, y: 0, z: 9.8 },
          rotationRate: r,
          interval: 16,
        }),
      );
    }, 16);
  }, pose);
}
export const play = (page, samples) => page.evaluate((s) => window.testQueue.push(...s), samples);
export const drained = (page) => page.waitForFunction(() => !window.testQueue.length, null, { polling: 50, timeout: slow(10000) });

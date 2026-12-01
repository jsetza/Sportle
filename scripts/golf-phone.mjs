/**
 * SYNTHETIC golf swings for tests (not a physical phone): the phone held like a club grip, screen
 * facing the golfer, top edge pointing down at the ball. A swing turns the phone about the swing
 * plane's axis: a slow backswing away from the target, then a faster downswing through the ball.
 * `path` tilts the plane (+ = in-to-out), `face` turns the phone about its long axis at impact
 * (+ = open). Samples are W3C DeviceOrientation angles plus rotationRate, at any rate (Hz).
 * Also drives the golf phone page in the browser smoke test.
 */
import { deviceAxes } from "../src/shared/motion.ts";
import { slow } from "./patient.mjs";

const R2D = 180 / Math.PI;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (...vs) => vs.reduce((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]);
const mul = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
const norm = (v) => mul(v, 1 / Math.hypot(...v));
/** Rodrigues rotation of v about unit axis k by angle a. */
const rot = (v, k, a) => add(mul(v, Math.cos(a)), mul(cross(k, v), Math.sin(a)), mul(k, dot(k, v) * (1 - Math.cos(a))));
/** Euler angles (W3C DeviceOrientation) for a phone whose top edge is Y and screen normal Z. */
export function euler(Y, Z) {
  const X = cross(Y, Z);
  const beta = Math.asin(Math.max(-1, Math.min(1, Y[2]))) * R2D;
  const alpha = Math.atan2(-Y[0], Y[1]) * R2D;
  const gamma = Math.atan2(-X[2], Z[2]) * R2D;
  return { alpha, beta, gamma };
}
/** The golfer faces north (+y); the address pose is the same grip for both hands. */
const Y0 = norm([0, 0.17, -0.985]);
const Z0 = norm([0, -0.985, -0.17]);
export const ADDRESS = euler(Y0, Z0);
/** Phone held up in front, screen to the face (not at address: top edge isn't pointing down). */
export const UPRIGHT = euler([0, 0, 1], [0, -1, 0]);
const F = [0, 1, 0];
/**
 * One swing as samples. peak: head turn speed at the strike (rad/s); path/face in degrees.
 * Returns [{ t (ms), o: {alpha, beta, gamma}, r: {alpha, beta, gamma} (deg/s, device frame) }].
 */
export function swingSamples({ hand = "right", hz = 60, peak = 13, path = 0, face = 0, back = 2.3, through = 2.2, backTime = 0.9, putt = false } = {}) {
  if (putt) {
    back = 0.32;
    through = 0.36;
    backTime = 0.55;
  }
  const T = hand === "left" ? [1, 0, 0] : [-1, 0, 0];
  const p = (path * Math.PI) / 180;
  const v = norm(add(mul(T, Math.cos(p)), mul(F, Math.sin(p))));
  const A = norm(cross(Y0, v));
  // Face: turn about the phone's long axis; pick the sign that opens the face (toward F) for this hand.
  const X0 = cross(Y0, Z0);
  const hs = hand === "left" ? -1 : 1;
  const sgn = dot(mul(rot(X0, Y0, 0.1), hs), F) > 0 ? 1 : -1;
  const phi = (face * Math.PI) / 180 * sgn;
  const dt = 1 / hz;
  const out = [];
  const push = (t, th, thd, ph) => {
    const Y = rot(rot(Y0, Y0, ph), A, th),
      Z = rot(rot(Z0, Y0, ph), A, th);
    const X = cross(Y, Z);
    const w = mul(A, thd);
    out.push({ t: Math.round(t * 1000 * 100) / 100, o: euler(Y, Z), r: { alpha: dot(w, Z) * R2D, beta: dot(w, X) * R2D, gamma: dot(w, Y) * R2D } });
  };
  let t = 0;
  for (; t < 0.15; t += dt) push(t, 0, 0, 0);
  const t0 = t;
  for (; t < t0 + backTime; t += dt) {
    const k = (t - t0) / backTime;
    push(t, (-back * (1 - Math.cos(Math.PI * k))) / 2, ((-back * Math.PI) / (2 * backTime)) * Math.sin(Math.PI * k), 0);
  }
  const t1 = t;
  for (; t < t1 + 0.08; t += dt) push(t, -back, 0, phi);
  const t2 = t;
  const Td = ((back + through) * Math.PI) / (2 * peak);
  for (; t < t2 + Td; t += dt) {
    const k = (t - t2) / Td;
    push(t, -back + ((back + through) * (1 - Math.cos(Math.PI * k))) / 2, peak * Math.sin(Math.PI * k), phi);
  }
  for (const end = t + 0.3; t < end; t += dt) push(t, through, 0, phi);
  return out;
}
/** A gentle wave or waggle at address: small turns back and forth (should never hit). */
export function waveSamples({ hz = 60, secs = 3, amp = 0.22, freq = 1.1 } = {}) {
  const out = [];
  const A = norm(cross(Y0, [-1, 0, 0]));
  for (let t = 0; t < secs; t += 1 / hz) {
    const th = amp * Math.sin(2 * Math.PI * freq * t),
      thd = amp * 2 * Math.PI * freq * Math.cos(2 * Math.PI * freq * t);
    const Y = rot(Y0, A, th),
      Z = rot(Z0, A, th),
      X = cross(Y, Z),
      w = mul(A, thd);
    out.push({ t: t * 1000, o: euler(Y, Z), r: { alpha: dot(w, Z) * R2D, beta: dot(w, X) * R2D, gamma: dot(w, Y) * R2D } });
  }
  return out;
}
/** Walking with the phone held loosely: a bob and sway, no swing. */
export function walkSamples({ hz = 60, secs = 3 } = {}) {
  const out = [];
  for (let t = 0; t < secs; t += 1 / hz) {
    const a = 0.12 * Math.sin(2 * Math.PI * 1.8 * t),
      b = 0.08 * Math.sin(2 * Math.PI * 0.9 * t + 1);
    const Y = rot(rot(Y0, [1, 0, 0], a), [0, 0, 1], b),
      Z = rot(rot(Z0, [1, 0, 0], a), [0, 0, 1], b),
      X = cross(Y, Z);
    const w = add(mul([1, 0, 0], 0.12 * 2 * Math.PI * 1.8 * Math.cos(2 * Math.PI * 1.8 * t)), mul([0, 0, 1], 0.08 * 2 * Math.PI * 0.9 * Math.cos(2 * Math.PI * 0.9 * t + 1)));
    out.push({ t: t * 1000, o: euler(Y, Z), r: { alpha: dot(w, Z) * R2D, beta: dot(w, X) * R2D, gamma: dot(w, Y) * R2D } });
  }
  return out;
}
/** Feed samples to a ClubReader (taking the address from the first one); returns the shot or null. */
export function readSwing(reader, samples) {
  const s0 = samples[0];
  if (!reader.address(s0.o.alpha, s0.o.beta, s0.o.gamma)) return null;
  for (const s of samples) {
    const out = reader.feed({ t: s.t, alpha: s.o.alpha, beta: s.o.beta, gamma: s.o.gamma, ra: s.r.alpha, rb: s.r.beta, rg: s.r.gamma });
    if (out) return out;
  }
  reader.cancel();
  return null;
}
void deviceAxes;

// ——— Browser page helpers (synthetic sensors on the real golf phone page) ———

/** Start 60 Hz synthetic sensors: orientation = window.testPose; motion from window.testQueue (samples above). */
export async function sensors(page, pose = ADDRESS) {
  await page.evaluate((pose) => {
    window.testPose = pose;
    window.testQueue = [];
    clearInterval(window.testSensors);
    window.testSensors = setInterval(() => {
      const s = window.testQueue.shift();
      const o = s ? s.o : window.testPose;
      window.dispatchEvent(new DeviceOrientationEvent("deviceorientation", o));
      const r = s ? s.r : { alpha: 0, beta: 0, gamma: 0 };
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
export const pose = (page, p) => page.evaluate((p) => (window.testPose = p), p);
export const play = (page, samples) => page.evaluate((s) => window.testQueue.push(...s), samples);
export const drained = (page) => page.waitForFunction(() => !window.testQueue.length, null, { polling: 50, timeout: slow(10000) });
/** Press and hold SWING, play a swing, let go. */
export async function swing(page, opts = {}) {
  const btn = page.locator("#swingBtn");
  const box = await btn.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await play(page, swingSamples({ hz: 62.5, ...opts }));
  await drained(page);
  await page.waitForTimeout(120);
  await page.mouse.up();
}
/** Join a golf room from the phone page and finish the whole setup (motion, hand, address, two practice swings). */
export async function joinPhone(page, base, room, name, { hand = "right", normal = 13 } = {}) {
  await page.goto(`${base}/golf/phone?room=${room}#test`);
  await page.locator("#nickname").fill(name);
  await page.locator("#connect").click();
  await page.locator("#hold").waitFor({ state: "visible" });
  await page.locator("#hold").click(); // 01: motion on
  await sensors(page, ADDRESS);
  await page.locator("#stepTag", { hasText: "HAND" }).waitFor();
  await page.locator(`#handPick button[data-hand=${hand}]`).click();
  await page.locator("#stepTag", { hasText: "ADDRESS" }).waitFor();
  // 03: hold the button with the phone at address, still.
  const hold = page.locator("#hold");
  const hb = await hold.boundingBox();
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down();
  await page.locator("#stepTag", { hasText: /PRACTICE|SAVED/ }).waitFor({ timeout: slow(8000) });
  await page.mouse.up();
  if (await page.locator("#stepTag", { hasText: "PRACTICE" }).isVisible()) {
    for (let i = 0; i < 2; i++) {
      await swing(page, { hand, peak: normal * (i ? 1.04 : 0.96) });
      await page
        .waitForFunction((n) => window.__golfPhone.practice >= n || window.__golfPhone.step === "done", i + 1, { polling: 50, timeout: slow(5000) })
        .catch(async (e) => {
          throw Error(`practice swing ${i + 1} not read: ${await page.locator("#gText").textContent()} · ${e.message}`);
        });
    }
  }
  await page.locator("#ingame").waitFor({ state: "visible", timeout: slow(8000) });
}

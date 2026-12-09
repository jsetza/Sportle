/**
 * Drives the Sportle Sky Glide phone page with SYNTHETIC sensor events (tests only — not a
 * physical phone): join → 01 motion → 02 centre (tap, held level like a yoke) → 03 bank full
 * left, full right → 04 tip forward, tip back → flying. The phone is in landscape with its +x
 * edge up (`grip` -1 flips to the other side). Shared by the glide smoke test and screenshots.
 */
import { slow } from "./patient.mjs";
import assert from "node:assert/strict";
import { upOf } from "../src/shared/glideyoke.ts";

/** World-up in the phone's axes: banked `turn`° left (like a wheel), top edge `lean`° away. */
function upFor(turn, lean, grip) {
  const th = ((grip > 0 ? 90 : -90) + turn) * (Math.PI / 180),
    l = lean * (Math.PI / 180);
  return [Math.cos(l) * Math.sin(th), Math.cos(l) * Math.cos(th), Math.sin(l)];
}
const cache = new Map();
/**
 * A deviceorientation reading (alpha, beta, gamma) for that pose: found by searching the angles
 * whose world-up matches (the browser's own angle conventions, W3C), so the page's real sensor
 * code reads it exactly as a phone held that way.
 */
export function yoke(turn = 0, lean = 0, grip = 1) {
  const key = `${turn.toFixed(1)},${lean.toFixed(1)},${grip}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const want = upFor(turn, lean, grip);
  const err = (b, g) => {
    const u = upOf(0, b, g);
    return (u[0] - want[0]) ** 2 + (u[1] - want[1]) ** 2 + (u[2] - want[2]) ** 2;
  };
  let best = { b: 0, g: 0, e: Infinity };
  for (let b = -180; b < 180; b += 5) for (let g = -89.9; g < 90; g += 5) {
    const e = err(b, g);
    if (e < best.e) best = { b, g, e };
  }
  for (const step of [1, 0.2, 0.04, 0.008]) {
    const c = best;
    for (let i = -6; i <= 6; i++)
      for (let j = -6; j <= 6; j++) {
        const b = c.b + i * step,
          g = Math.max(-89.99, Math.min(89.99, c.g + j * step));
        const e = err(b, g);
        if (e < best.e) best = { b, g, e };
      }
  }
  const pose = { alpha: 0, beta: ((best.b + 540) % 360) - 180, gamma: best.g };
  if (cache.size > 5000) cache.clear();
  cache.set(key, pose);
  return pose;
}
/** 60 Hz orientation + quiet motion (acceleration without gravity). */
export async function sensors(page, pose = yoke(0, 0)) {
  await page.evaluate((pose) => {
    window.testPose = pose;
    window.testAcc = { x: 0, y: 0, z: 0 };
    clearInterval(window.testSensors);
    window.testSensors = setInterval(() => {
      window.dispatchEvent(new DeviceOrientationEvent("deviceorientation", window.testPose));
      window.dispatchEvent(
        new DeviceMotionEvent("devicemotion", {
          acceleration: window.testAcc,
          accelerationIncludingGravity: { x: 9.8, y: 0, z: 0 },
          rotationRate: { alpha: 0, beta: 0, gamma: 0 },
        }),
      );
    }, 16);
  }, pose);
}
export const pose = (page, p) => page.evaluate((p) => (window.testPose = p), p);
/** Join a Sky Glide room from the phone page and finish the yoke setup. */
export async function joinPhone(page, base, room, name, { grip = 1, wing = 0 } = {}) {
  await page.goto(`${base}/glide/phone?room=${room}#test`);
  await page.locator("#nickname").fill(name);
  await page.locator("#wing").selectOption(String(wing));
  await page.locator("#connect").click();
  await page.locator("#hold").waitFor({ state: "visible" });
  assert.equal(await page.locator("#nickname").count(), 0);
  await page.locator("#hold").click(); // 01: turns motion on
  await sensors(page, yoke(0, 0, grip));
  await page.locator("#stepTag", { hasText: "CENTRE" }).waitFor();
  await page.locator("#hold").click(); // 02: one tap, then hold still
  // 03–04: bank full left and right, tip forward and back (skipped once a yoke is saved).
  const tag = page.locator("#stepTag", { hasText: "BANK" });
  await Promise.race([tag.waitFor({ timeout: slow(8000) }), page.locator("#race").waitFor({ state: "visible", timeout: slow(8000) })]);
  if (await tag.isVisible()) {
    await pose(page, yoke(38, 0, grip));
    await page.locator("#stepTitle", { hasText: "right" }).waitFor({ timeout: slow(6000) });
    await pose(page, yoke(-38, 0, grip));
    await page.locator("#stepTitle", { hasText: "away" }).waitFor({ timeout: slow(6000) });
    await pose(page, yoke(0, 25, grip));
    await page.locator("#stepTitle", { hasText: "toward you" }).waitFor({ timeout: slow(6000) });
    await pose(page, yoke(0, -25, grip));
  }
  await page.locator("#race").waitFor({ state: "visible", timeout: slow(8000) });
  await pose(page, yoke(0, 0, grip));
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("sportle-glide") || "null"));
  assert.ok(saved && saved.left > 30 && saved.right > 30 && saved.fwd > 18 && saved.back > 18, "setup learned the yoke's range: " + JSON.stringify(saved));
}
/** Yoke pose (degrees) that gives bank/pitch `v` (-1..1) with the range learned above. */
export function angleFor(v, range) {
  const a = Math.min(1, Math.abs(v));
  if (a < 0.005) return 0;
  const u = (-0.35 + Math.sqrt(0.35 * 0.35 + 4 * 0.65 * a)) / (2 * 0.65);
  const x = 0.07 + u * (1 - 0.07);
  return Math.sign(v) * x * range * 0.85;
}

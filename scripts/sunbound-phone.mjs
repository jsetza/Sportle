// Synthetic katana sensors for browser tests ONLY (never in the game): a phone held like a hilt
// whose poses come from scripts/sunbound-motion.mjs. Real phones are untested here; see
// docs/DEVICE_TESTS.md.
import { CUTS, hold, move } from "./sunbound-motion.mjs";

/** Start a 60 Hz stream of orientation and motion events; poses are queued on window.sbQueue. */
export async function installKatana(page, heading = 70) {
  await page.evaluate((rest) => {
    window.sbPose = rest;
    window.sbQueue ??= [];
    if (window.sbOn) return;
    window.sbOn = true;
    setInterval(() => {
      if (window.sbStop) return;
      const p = (window.sbPose = window.sbQueue.shift() ?? window.sbPose);
      dispatchEvent(new DeviceOrientationEvent("deviceorientation", p));
      dispatchEvent(new DeviceMotionEvent("devicemotion", { acceleration: { x: 0, y: 0, z: 0 }, accelerationIncludingGravity: { x: 0, y: 9.8, z: 0 }, interval: 16 }));
    }, 16);
  }, hold({ heading }));
}
/** Move to a pose (offsets in degrees from neutral) and stay there. */
export async function aim(page, to, { from = {}, ms = 250, heading = 70 } = {}) {
  const poses = [...move({ heading, ...from }, { heading, ...to }, ms)];
  await page.evaluate((p) => void window.sbQueue.push(...p), poses);
  await page.waitForFunction(() => !window.sbQueue.length);
}
/** One compact cut: wind up, cut, come back to neutral. */
export async function cut(page, dir, { ms = 190, heading = 70 } = {}) {
  const [a, b] = CUTS[dir].map((p) => ({ heading, ...p })),
    rest = { heading };
  const poses = [...move(rest, a, 360), ...move(a, b, ms), ...Array(8).fill(hold(b)), ...move(b, rest, 380)];
  await page.evaluate((p) => void window.sbQueue.push(...p), poses);
  await page.waitForFunction(() => !window.sbQueue.length);
}
/** Open the pairing link, accept safety, allow motion, match the blade. Leaves the test panel up. */
export async function pairKatana(browser, base, code, token, onPage) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  onPage?.(page);
  await page.goto(base + "/sunbound/phone?room=" + code + "#pair=" + token);
  await page.click("#pConnect");
  await calibrate(page);
  return page;
}
/** From the safety panel to the motion test. */
export async function calibrate(page) {
  await page.click("#pSafe");
  await installKatana(page);
  if (await page.locator("#pAllow").isVisible()) await page.click("#pAllow");
  await page.waitForSelector("#pNeutral:visible");
  await page.waitForTimeout(500);
  await page.click("#pHold");
  await page.waitForSelector("#pTest:visible");
}

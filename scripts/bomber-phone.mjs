/**
 * Drives the Sportle Bomber Missions phone page with SYNTHETIC sensor events (tests only — not a
 * physical phone). Pilot: join → 01 motion → 02 centre → 03 bank left/right → 04 tip forward/back
 * → flying (the Sky Glide yoke reader and pose search). Gunner: join → motion → point at the
 * screen (phone upright) → guns ready. Shared by the smoke test and the screenshots.
 */
import { slow } from "./patient.mjs";
import assert from "node:assert/strict";
import { yoke, sensors, pose, angleFor } from "./glide-phone.mjs";
export { yoke, sensors, pose, angleFor };

/** Join a Bomber room as the pilot and finish the yoke setup. */
export async function joinPilot(page, base, room, name, grip = 1) {
  await page.goto(`${base}/bomber/phone?room=${room}#test`);
  await page.locator("#nickname").fill(name);
  await page.locator("#seat").selectOption("pilot");
  await page.locator("#connect").click();
  await page.locator("#hold").waitFor({ state: "visible" });
  await page.locator("#hold").click(); // 01: motion on
  await sensors(page, yoke(0, 0, grip));
  await page.locator("#stepTag", { hasText: "CENTRE" }).waitFor();
  await page.locator("#hold").click(); // 02: one tap, then hold still
  const tag = page.locator("#stepTag", { hasText: "RANGE" });
  await Promise.race([tag.waitFor({ timeout: slow(8000) }), page.locator("#fly").waitFor({ state: "visible", timeout: slow(8000) })]);
  if (await tag.isVisible()) {
    await pose(page, yoke(38, 0, grip));
    await page.locator("#stepTitle", { hasText: "right" }).waitFor({ timeout: slow(6000) });
    await pose(page, yoke(-38, 0, grip));
    await page.locator("#stepTitle", { hasText: "away" }).waitFor({ timeout: slow(6000) });
    await pose(page, yoke(0, 25, grip));
    await page.locator("#stepTitle", { hasText: "toward you" }).waitFor({ timeout: slow(6000) });
    await pose(page, yoke(0, -25, grip));
    await page.locator("#savedCard").waitFor({ state: "visible", timeout: slow(6000) });
  }
  await page.locator("#fly").waitFor({ state: "visible", timeout: slow(8000) });
  await pose(page, yoke(0, 0, grip));
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("sportle-bomber-yoke") || "null"));
  assert.ok(saved && saved.left > 30 && saved.right > 30 && saved.fwd > 18 && saved.back > 18, "setup learned the yoke's range: " + JSON.stringify(saved));
}
/** Yoke pose for bank/pitch -1..1 (pitch + = dive) with the range learned above. */
export const stick = (bank, pitch, grip = 1) => yoke(-angleFor(bank, 38), angleFor(pitch, 25), grip);
/** The gunner's phone held upright pointing at compass `alpha` (degrees) and tilted up by `up`. */
export const point = (alpha = 0, up = 0) => ({ alpha, beta: 90 + up, gamma: 0 });
/** Join as the tail gunner: motion on, point at the screen, guns ready. */
export async function joinGunner(page, base, room, name) {
  await page.goto(`${base}/bomber/phone?room=${room}#test`);
  await page.locator("#nickname").fill(name);
  await page.locator("#seat").selectOption("gunner");
  await page.locator("#connect").click();
  await page.locator("#hold").waitFor({ state: "visible" });
  await page.locator("#hold").click();
  await sensors(page, point(0, 0));
  await page.locator("#stepTag", { hasText: "CENTRE" }).waitFor();
  await page.locator("#hold").click();
  await page.locator("#fly").waitFor({ state: "visible", timeout: slow(8000) });
  assert.equal(await page.evaluate(() => window.__bomberPhone.role), "gunner");
}

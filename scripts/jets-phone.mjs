/**
 * Drives the Sportle Sky Aces phone page with SYNTHETIC sensor events (tests only — not a
 * physical phone): join → 01 motion → 02 centre → 03 bank full left/right → 04 tip forward/back
 * → flying. Reuses Sky Glide's pose search (same yoke reader). Shared by the smoke test and the
 * screenshots.
 */
import { slow } from "./patient.mjs";
import assert from "node:assert/strict";
import { yoke, sensors, pose, angleFor } from "./glide-phone.mjs";
export { yoke, sensors, pose, angleFor };

/** Join a Sky Aces room from the phone page and finish the stick setup. */
export async function joinPhone(page, base, room, name, { grip = 1, jet = "talon", paint = 0 } = {}) {
  await page.goto(`${base}/jets/phone?room=${room}#test`);
  await page.locator("#nickname").fill(name);
  await page.locator("#jet").selectOption(jet);
  await page.locator("#paint").selectOption(String(paint));
  await page.locator("#connect").click();
  await page.locator("#hold").waitFor({ state: "visible" });
  assert.equal(await page.locator("#nickname").count(), 0);
  await page.locator("#hold").click(); // 01: turns motion on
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
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("sportle-jets") || "null"));
  assert.ok(saved && saved.left > 30 && saved.right > 30 && saved.fwd > 18 && saved.back > 18, "setup learned the stick's range: " + JSON.stringify(saved));
}
/** Stick pose for bank/pitch -1..1 (pitch + = dive) with the range learned above. */
export const stick = (bank, pitch, grip = 1) => yoke(-angleFor(bank, 38), angleFor(pitch, 25), grip);

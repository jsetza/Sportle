// Test-only sensor and pointer driver. Each controller uses a separate browser context.
export async function pair(page, url, name, tilt) {
  await page.goto(url);
  page.setDefaultTimeout(25000);
  await page.fill("#name", name);
  await page.click("#join");
  await page.waitForSelector("#setup");
  if (tilt) {
    await page.selectOption("#control", "tilt");
    await page.click("#allow");
    await page.waitForSelector("#hold");
    await page.evaluate(() => {
      window.hk = setInterval(
        () =>
          dispatchEvent(
            new DeviceOrientationEvent("deviceorientation", {
              alpha: 180,
              beta: 0,
              gamma: 0,
            }),
          ),
        20,
      );
    });
    const rect = await page.locator("#hold").boundingBox();
    await page.mouse.move(rect.x + 10, rect.y + 15);
    await page.mouse.down();
    await page.waitForSelector("#skip:enabled");
    await page.mouse.up();
    await page.evaluate(() => clearInterval(window.hk));
    await page.selectOption("#control", "touch");
  }
  // Move the phone is the default grip; synthetic play uses the touch pad.
  await page.selectOption("#control", "touch");
  await page.click("#test");
  await page.waitForSelector("#pad");
  await page.click("#ready");
}
export async function aim(page, team, depth, y) {
  const rect = await page.locator("#pad").boundingBox();
  const x = rect.x + rect.width * (0.5 + (team ? -y : y));
  const v = rect.y + 45 + (depth * rect.height * 6) / 7;
  await page.mouse.move(x, v);
  await page.mouse.down();
}

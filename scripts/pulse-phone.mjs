// Browser-only test driver. The actual controller still needs permission, calibration and SSE.
export function install() {
  window.tilt = (a = 180, b = 0) =>
    window.dispatchEvent(
      new DeviceOrientationEvent("deviceorientation", {
        alpha: a,
        beta: b,
        gamma: 0,
      }),
    );
}
export async function pair(page, base, code, hand) {
  await page.addInitScript(install);
  await page.goto(base + "/pulse/phone?room=" + code);
  await page.fill("#name", "Nova");
  await page.selectOption("#hand", String(hand));
  await page.click("#join");
  await page.click("#enable");
  await page.waitForSelector("#center");
  await page.evaluate(() => window.tilt());
  await page.click("#center");
  await page.waitForSelector("#learn");
  await page.evaluate(async () => {
    for (let i = 0; i < 18; i++) {
      window.tilt(180, 30);
      await new Promise((r) => setTimeout(r, 16));
    }
  });
  await page.click("#learn");
  await page.evaluate(() => window.tilt());
  await page.click("#ready");
  await page.waitForSelector("#pad");
}
export function sweep({ notes, start }) {
  const angle = (x) =>
    Math.sign(x) *
    (Math.abs(x) * Number(localStorage.getItem("pulse-range")) + 1.6);
  setInterval(() => {
    const t = Date.now() - start;
    const n = notes.find((n) => n.t + 400 > t);
    if (!n) return;
    const x = n.x + Math.min(0.36, Math.max(-0.36, (t - n.t + 45) / 280));
    window.tilt(180 - angle(x), -angle(n.y));
  }, 16);
}

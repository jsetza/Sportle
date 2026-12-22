// Synthetic paddle sensors for browser tests ONLY (never in the game): a phone held sideways
// (gamma −90°) whose long axis tilts (beta) and turns about the vertical (the gyroscope's rate
// along world up). Real phones are untested here; see docs/DEVICE_TESTS.md.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Start a 60 Hz stream of orientation and motion events driven by window.rwPose. */
export async function installPaddle(page) {
  await page.evaluate(() => {
    if (window.rwPose) return;
    const pose = (window.rwPose = { tilt: 0, yaw: 0 });
    setInterval(() => {
      const beta = -pose.tilt,
        gamma = -90,
        r = Math.PI / 180;
      dispatchEvent(new DeviceOrientationEvent("deviceorientation", { alpha: 0, beta, gamma }));
      const up = [-Math.cos(beta * r) * Math.sin(gamma * r), Math.sin(beta * r), Math.cos(beta * r) * Math.cos(gamma * r)];
      dispatchEvent(
        new DeviceMotionEvent("devicemotion", {
          rotationRate: { alpha: pose.yaw * up[2], beta: pose.yaw * up[0], gamma: pose.yaw * up[1] },
          interval: 16,
        }),
      );
    }, 16);
  });
}

/**
 * One paddle stroke: dip one end of the phone (end +1 = its top edge down), sweep it around the
 * vertical (rot ±1), lift it level again. Calibration teaches which end is left.
 */
export async function stroke(page, end, rot, { tilt = 24, rate = 280, ms = 380 } = {}) {
  await page.evaluate(
    async ([end, rot, tilt, rate, ms]) => {
      const p = window.rwPose,
        wait = (t) => new Promise((r) => setTimeout(r, t));
      p.tilt = end * tilt * 0.5;
      await wait(40);
      p.tilt = end * tilt;
      await wait(60);
      p.yaw = rot * rate;
      await wait(ms);
      p.yaw = 0;
      await wait(90);
      p.tilt = 0;
      await wait(150);
    },
    [end, rot, tilt, rate, ms],
  );
}
/** After calibration with calibrate(): a forward stroke on the left (side −1) or right (+1). */
export const paddle = (page, side, opts) => stroke(page, side < 0 ? 1 : -1, side < 0 ? 1 : -1, opts);
/** A back-paddle on a side: the same dip, swept the other way. */
export const backPaddle = (page, side, opts) => stroke(page, side < 0 ? 1 : -1, side < 0 ? -1 : 1, opts);

/** Hold a button for `ms` with the mouse (the "Hold level" button needs a steady press). */
async function hold(page, selector, ms) {
  const box = await page.locator(selector).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await sleep(ms);
  await page.mouse.up();
}

/** Join a room as a phone, enable the synthetic sensors, level and calibrate, press Ready. */
export async function pairPhone(browser, base, code, token, name) {
  const ph = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await ph.goto(base + "/rowing/phone?room=" + code + "#pair=" + token);
  await ph.fill("#name", name);
  await ph.click("#join");
  await ph.waitForSelector("#setup:visible");
  await calibrate(ph);
  await ph.click("#ready");
  await ph.waitForSelector("#padPanel:visible");
  return ph;
}
/** From the setup panel: enable motion, hold level, one left and one right stroke. */
export async function calibrate(ph) {
  await installPaddle(ph);
  if (await ph.locator("#allow").isVisible()) await ph.click("#allow");
  await ph.waitForSelector("#levelBtn:visible");
  await hold(ph, "#levelBtn", 900);
  if (await ph.locator("#saved").isVisible()) return;
  await ph.waitForFunction(() => document.getElementById("guide").textContent.includes("LEFT"));
  await stroke(ph, 1, 1);
  await ph.waitForFunction(() => document.getElementById("guide").textContent.includes("RIGHT end"));
  await stroke(ph, -1, -1);
  await ph.waitForSelector("#saved:visible");
}

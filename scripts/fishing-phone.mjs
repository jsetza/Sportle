// Synthetic portrait gyroscope only. Browser events drive the same reader as a physical phone.
export function install() {
  window.events = [];
  window.sample = (beta, gamma = 0) =>
    window.dispatchEvent(
      new DeviceMotionEvent("devicemotion", {
        rotationRate: { alpha: 0, beta, gamma },
      }),
    );
  window.fight = (snap) => {
    let phase = 0,
      last = "";
    const run = () => {
      const stage = document.getElementById("state").textContent;
      const msg = document.getElementById("call").textContent;
      if (last !== stage + msg) {
        window.events.push({
          stage,
          msg,
          time: Date.now(),
          line: document.getElementById("meters").textContent,
        });
        last = stage + msg;
        if (stage === "BITE") {
          window.sample(240);
        }
      }
      if (stage === "FIGHT") {
        const wind = snap || document.getElementById("stress").value < 0.55;
        phase += 0.32;
        window.sample(
          wind ? 130 * Math.cos(phase) : 0,
          wind ? 130 * Math.sin(phase) : 0,
        );
        const tilt = msg.includes("right")
          ? 38
          : msg.includes("left")
            ? -38
            : 0;
        window.dispatchEvent(
          new DeviceOrientationEvent("deviceorientation", {
            alpha: 0,
            beta: -25,
            gamma: tilt,
          }),
        );
      }
    };
    setInterval(run, 16);
  };
}
export async function flick(page, id) {
  const control = page.locator("#" + id);
  await control.waitFor({ state: "visible" });
  await control.scrollIntoViewIfNeeded();
  const b = await control.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.evaluate(async () => {
    window.sample(120);
    window.sample(-245);
    window.sample(-55);
    await new Promise((r) => setTimeout(r, 40));
  });
  await page.mouse.up();
}

// Synthetic phone sensors for Sportle Slice tests only. Browser events drive the same SliceReader
// as a physical phone; nothing here is a measurement of a real device.
export function install() {
  // Remote grip: top edge toward the TV, tilted ~20° up. alpha is the compass heading.
  const base = { alpha: 30, beta: 20, gamma: 0 };
  window.sliceSensor = { ...base, sweeps: 0 };
  window.pose = (alpha, beta, gamma = 0) => {
    window.sliceSensor.alpha = alpha;
    window.sliceSensor.beta = beta;
    window.dispatchEvent(new DeviceOrientationEvent("deviceorientation", { alpha, beta, gamma }));
  };
  window.spin = (alpha, beta, gamma = 0) =>
    window.dispatchEvent(
      new DeviceMotionEvent("devicemotion", {
        acceleration: { x: 0, y: 0, z: 0 },
        rotationRate: { alpha, beta, gamma },
      }),
    );
  /** Hold still at the centre for `ms` (readings every 16 ms). */
  window.still = async (ms = 300) => {
    const end = performance.now() + ms;
    while (performance.now() < end) {
      window.spin(0, 0, 0);
      window.pose(base.alpha, base.beta);
      await new Promise((r) => setTimeout(r, 16));
    }
  };
  /** One quick wrist flick: yaw from `a0` to `a1` degrees (relative to centre) at pitch `b`. */
  window.flick = async (a0, a1, b = 0, ms = 160) => {
    const n = Math.max(4, Math.round(ms / 16));
    const rate = ((a1 - a0) / ms) * 1000; // deg/s
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      window.spin(-rate, 0, 0);
      window.pose(base.alpha - (a0 + (a1 - a0) * k), base.beta + b);
      await new Promise((r) => setTimeout(r, 16));
    }
    window.spin(0, 0, 0);
    window.sliceSensor.sweeps++;
  };
  /** Keep flicking left↔right across the screen at changing heights until stopped. */
  window.slasher = () => {
    let on = true;
    (async () => {
      let k = 0;
      while (on) {
        const b = [-8, -3, 2, 7, 11][k % 5];
        await window.flick(k % 2 ? 17 : -15, k % 2 ? -15 : 17, b, 150);
        await new Promise((r) => setTimeout(r, 60));
        k++;
      }
    })();
    return () => (on = false);
  };
}

// Run against a dev server or pass a public Hockey origin as the first argument.
// Measures display frame intervals and CPU submission separately on the live warm-up page.
import { chromium } from "playwright";
const base = process.argv[2] || "http://127.0.0.1:3000";
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: [
    "--enable-gpu",
    "--disable-frame-rate-limit",
    "--disable-gpu-vsync",
    ...(process.platform === "darwin" ? ["--use-angle=metal"] : []),
  ],
});
try {
  const tv = await browser.newPage({
    viewport: { width: 1280, height: 760 },
    deviceScaleFactor: 2,
  });
  tv.on("pageerror", console.error);
  await tv.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    window.hkFrames = [];
    window.hkCost = [];
    window.requestAnimationFrame = (fn) =>
      raf((t) => {
        const a = performance.now();
        fn(t);
        if (fn.name === "render") {
          window.hkFrames.push(a);
          window.hkCost.push(performance.now() - a);
        }
      });
  });
  await tv.goto(base + "/hockey");
  await tv.selectOption("#mode", "0");
  await tv.click("#create");
  await tv.click("#mouse");
  await tv.click("#start");
  await tv.waitForSelector("#hud");
  for (const tier of ["High", "Low"]) {
    for (let i = 0; i < 4 && (await tv.innerText("#quality")) !== tier; i++)
      await tv.click("#quality");
    await tv.waitForTimeout(1300);
    const result = await tv.evaluate(async () => {
      const gl = document.getElementById("rink").getContext("webgl2");
      const ext = gl?.getExtension("WEBGL_debug_renderer_info");
      const renderer = ext
        ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
        : "unavailable";
      window.hkFrames.length = window.hkCost.length = 0;
      await new Promise((r) => setTimeout(r, 6000));
      function dist(series) {
        series.sort((a, b) => a - b);
        return {
          n: series.length,
          p50: series[Math.floor(series.length * 0.5)],
          p95: series[Math.floor(series.length * 0.95)],
        };
      }
      const f = window.hkFrames;
      if (f.length < 2) throw Error("No frame samples");
      return {
        renderer,
        intervalMs: dist(f.slice(1).map((t, i) => t - f[i])),
        submissionMs: dist(window.hkCost),
        fps: (1000 * (f.length - 1)) / (f.at(-1) - f[0]),
      };
    });
    console.log(tier, result);
  }
} finally {
  await browser.close();
}

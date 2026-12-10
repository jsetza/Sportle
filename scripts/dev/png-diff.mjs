// Developer helper: pixel difference between two folders of same-named PNGs (no dependencies:
// decoded in a headless browser canvas). Prints, per file, how many pixels differ by more than
// 2/255 in any channel and the largest difference.
// Run: node scripts/dev/png-diff.mjs <dir-a> <dir-b>
import { chromium } from "playwright";
import fs from "node:fs";
const [a, b] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage();
let worst = 0;
for (const f of fs.readdirSync(a).filter((x) => x.endsWith(".png"))) {
  if (!fs.existsSync(`${b}/${f}`)) continue;
  const r = await page.evaluate(
    async ([x, y]) => {
      const load = async (s) => {
        const img = new Image();
        img.src = "data:image/png;base64," + s;
        await img.decode();
        const c = new OffscreenCanvas(img.width, img.height);
        const g = c.getContext("2d");
        g.drawImage(img, 0, 0);
        return g.getImageData(0, 0, img.width, img.height).data;
      };
      const p = await load(x),
        q = await load(y);
      if (p.length !== q.length) return { size: true };
      let n = 0,
        max = 0;
      for (let i = 0; i < p.length; i += 4) {
        const d = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2]));
        if (d > 2) n++;
        if (d > max) max = d;
      }
      return { n, max, total: p.length / 4 };
    },
    [fs.readFileSync(`${a}/${f}`).toString("base64"), fs.readFileSync(`${b}/${f}`).toString("base64")],
  );
  const pct = r.size ? 100 : (100 * r.n) / r.total;
  worst = Math.max(worst, pct);
  console.log(`${f}: ${r.size ? "different size" : `${r.n} px differ (${pct.toFixed(3)}%), max ${r.max}`}`);
}
console.log(`worst ${worst.toFixed(3)}%`);
await browser.close();

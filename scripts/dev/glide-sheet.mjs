// Developer helper: one contact sheet per Sky Glide course from glide-shots.mjs output.
// Run: node scripts/dev/glide-sheet.mjs <shots-dir> <prefix> <out-dir>
import { chromium } from "playwright";
import fs from "node:fs";
const [dir, prefix, out] = process.argv.slice(2);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1500, height: 560 } });
for (const c of ["islands", "caverns", "canyon", "lantern", "temple"]) {
  const imgs = ["open", "cave", "exit", "water", "snow", "split"].map((k) => `${dir}/${prefix}-${c}-${k}.png`).filter((f) => fs.existsSync(f));
  const html = `<body style="margin:0;background:#111;display:flex;flex-wrap:wrap">${imgs.map((f) => `<div style="position:relative"><img src="data:image/png;base64,${fs.readFileSync(f).toString("base64")}" style="width:500px;height:280px;display:block"><b style="position:absolute;left:6px;top:4px;color:#fff;font:14px sans-serif;text-shadow:0 0 3px #000">${c} ${f.split("-").pop()}</b></div>`).join("")}</body>`;
  await p.setContent(html);
  await p.screenshot({ path: `${out}/sheet-${c}.png` });
}
await b.close();

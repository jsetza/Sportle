/**
 * After a deploy: ask for every page and every file once, so that the CDN in front of the server
 * has them before the first visitor does. Tries again when the line drops.
 *   node scripts/warm.mjs https://play.sportle.online
 */
const base = (process.argv[2] || process.env.PUBLIC_ORIGIN || "").replace(/\/$/, "");
if (!/^https?:\/\//.test(base)) throw Error("Give the site's address: node scripts/warm.mjs https://…");
const PAGES = ["", "unlimited", "bowling", "kart", "boxing", "golf", "derby", "poker", "glide", "jets", "bomber", "fishing", "pulse", "slice", "hockey", "rowing", "sunbound"];
const seen = new Set(PAGES.map((p) => base + "/" + p));
const todo = [...seen],
  count = {},
  lost = [];
let again = 0;
async function ask(url) {
  for (let n = 0; n < 5; n++) {
    try {
      const r = await fetch(url, { headers: { "accept-encoding": "br, gzip" }, signal: AbortSignal.timeout(15000) });
      const text = await r.text();
      if (r.status === 200) return { text, cache: r.headers.get("cf-cache-status") ?? "no CDN" };
      if (r.status === 404) return null;
    } catch {}
    again++;
    await new Promise((ok) => setTimeout(ok, 400 * 2 ** n));
  }
  return null;
}
async function work() {
  for (let url = todo.pop(); url; url = todo.pop()) {
    const got = await ask(url);
    if (!got) {
      lost.push(url);
      continue;
    }
    count[got.cache] = (count[got.cache] ?? 0) + 1;
    if (/\.(jpg|css)(\?|$)/.test(url)) continue;
    for (const [, a] of got.text.matchAll(/['"(]((?:\.{1,2})?\/[\w./-]+\.(?:js|css|jpg)\?v=[\w]+)['")]/g)) {
      const next = new URL(a, url).href;
      if (!seen.has(next)) seen.add(next), todo.push(next);
    }
  }
}
// The pages first: they name nearly everything.
await Promise.all(PAGES.slice(0, 8).map(work));
await Promise.all(Array.from({ length: 8 }, work));
console.log(`${seen.size} addresses, asked again ${again} times. CDN:`, count);
if (lost.length) {
  console.error("Not reached:", lost.slice(0, 10));
  process.exitCode = 1;
}

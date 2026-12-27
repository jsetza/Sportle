// Every sound of the Hundred-Ship War played into memory, not out loud: that each one runs, how loud it
// is and how long it lasts. A private server; nothing is recorded or sent. node scripts/dev/sunbound-sounds.mjs
import { spawn } from "node:child_process";
import { chromium } from "playwright";
const port = 20000 + Math.floor(Math.random() * 20000);
const server = spawn(process.execPath, ["src/server/index.ts"], { env: { ...process.env, PORT: String(port), SPORTLE_TEST: "1", PUBLIC_ORIGIN: "https://sand.example" }, stdio: "ignore" });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let bad = 0;
try {
  for (let i = 0; i < 60; i++) { try { await fetch(`http://localhost:${port}/sunbound`); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
  const page = await browser.newPage();
  await page.goto(`http://localhost:${port}/sunbound`);
  const rows = await page.evaluate(async () => {
    const { SunAudio } = await import("/sunboundaudio.js");
    const NAMES = "tapped gunfold gunlock thunder scrapeby wake jets foot buckles green hatch seabell seawave cloth clampOff skimmer shutter train armbite armlock barrier archfall relayvoice drain engineburst enginedie sealslide ceramic column citybell0 citybell1 citybell2 citybell3 citybell4 citybell5 sealtake sealslot gears throat paper crowdvote crowdwait birdwhistle relayed stampdown palm sheets chalk stop lifting cables hullhum faint0 faint5 gust charge clip scrape".split(" ");
    const events = [["fire", "helion"], ["load", "vent"], ...["shard", "joint", "raider", "drum", "engine", "drumface", "ring", "hull"].map((t) => ["impact", t])];
    const out = [];
    const play = async (label, go) => {
      const own = window.AudioContext;
      let a;
      try {
        window.AudioContext = function () { const c = new OfflineAudioContext(2, 44100 * 7, 44100); Object.defineProperty(c, "state", { get: () => "running" }); c.resume = async () => {}; return c; };
        a = new SunAudio();
        a.wake();
        const c = a.ctx;
        go(a);
        const b = await OfflineAudioContext.prototype.startRendering.call(c), d = b.getChannelData(0);
        let peak = 0, sum = 0, last = 0;
        for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); peak = Math.max(peak, v); sum += v * v; if (v > 0.004) last = i; }
        out.push([label, +peak.toFixed(3), +Math.sqrt(sum / d.length).toFixed(4), +(last / 44100).toFixed(1), Number.isFinite(sum) ? "" : "NOT A NUMBER"]);
      } catch (e) { out.push([label, 0, 0, 0, String(e)]); }
      window.AudioContext = own;
    };
    for (const n of NAMES) await play(n, (a) => a.orris(n, a.fx, a.fx, 1));
    const v = { x: 0, y: 0, z: 0, seat: 0, foes: [], props: {}, mission: "r_drop", stage: "contact", phase: "play" };
    for (const [k, t] of events) await play(k + ":" + t, (a) => a.event({ k, t, id: 1, x: 4, y: 1, z: -6, p: 1, w: 0 }, v, false));
    const war = { out: 1, aboard: false, gale: 0, rain: true, sea: 1, fights: [{ x: 10, z: -20 }, { x: -30, z: -40 }], met: [{ x: 0, z: -12 }], heat: 0.7 };
    await play("battle bed", (a) => { a.war = war; for (let i = 0; i < 240; i++) a.battle(1 / 60, false); });
    return out;
  });
  for (const [n, peak, rms, secs, err] of rows) {
    const wrong = err || peak < 0.01 ? " <- " + (err || "silent") : "";
    if (wrong) bad++;
    console.log(n.padEnd(18), String(peak).padStart(6), String(rms).padStart(7), secs + " s" + wrong);
  }
  console.log(rows.length + " sounds, " + bad + " wrong");
} finally {
  await browser.close();
  server.kill();
}
process.exit(bad ? 1 : 0);

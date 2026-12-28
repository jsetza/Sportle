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
  // Four pages, a quarter of them each: nothing here is timed.
  const parts = await Promise.all([0, 1, 2, 3].map(async (part) => {
  const page = await browser.newPage();
  await page.goto(`http://localhost:${port}/sunbound`);
  return page.evaluate(async ([part, only]) => {
    let nth = 0;
    const { SunAudio } = await import("/sunboundaudio.js");
    const NAMES = "tapped gunfold gunlock thunder scrapeby wake jets foot buckles green hatch seabell seawave cloth clampOff skimmer shutter train armbite armlock barrier archfall relayvoice drain engineburst enginedie sealslide ceramic column citybell0 citybell1 citybell2 citybell3 citybell4 citybell5 sealtake sealslot gears throat paper crowdvote crowdwait birdwhistle relayed stampdown palm sheets chalk stop lifting cables hullhum faint0 faint5 gust charge clip scrape earthopen towerup towerset eyeopen raygather rayfire shipburst airkill shellburst sunburst tread stride stoops armsopen armfire divebomb allgo theircharge chord".split(" ");
    const events = [["fire", "helion"], ["fire", "glass"], ["fire", "noon"], ["shot", ""], ["shot", "ally"], ["warn", "0"], ["warn", "1"], ["warn", "2"], ["swing", ""], ["hit", ""], ["clash", ""], ["load", "vent"], ...["bolt", "crash", "blast", "jar", "lens", "shard", "joint", "raider", "drum", "engine", "drumface", "ring", "hull"].map((t) => ["impact", t])];
    const out = [];
    const play = async (label, go) => {
      if (only && !label.startsWith(only)) return;
      const place = nth++;
      if (place % 4 !== part) return;
      const own = window.AudioContext;
      let a;
      try {
        window.AudioContext = function () { const c = new OfflineAudioContext(2, 44100 * 7, 44100); Object.defineProperty(c, "state", { get: () => "running" }); c.resume = async () => {}; return c; };
        a = new SunAudio();
        a.wake();
        const c = a.ctx;
        await go(a);
        const b = await OfflineAudioContext.prototype.startRendering.call(c), d = b.getChannelData(0);
        d2 = b.getChannelData(1);
        let peak = 0, sum = 0, last = 0, mono = 0, small = 0, lp = 0, dark = 0, dark2 = 0, bright = 0;
        // What is left on one speaker, and on one too small for anything under 300 Hz.
        for (let i = 0; i < d.length; i++) { const m = (d[i] + d2[i]) / 2; mono += m * m; lp += (m - lp) * 0.042; small += (m - lp) ** 2; dark += (m - dark) * 0.3; dark2 += (dark - dark2) * 0.3; bright += (m - dark2) ** 2; }
        for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); peak = Math.max(peak, v); sum += v * v; if (v > 0.004) last = i; }
        out.push([label, +peak.toFixed(3), +Math.sqrt(sum / d.length).toFixed(4), +(last / 44100).toFixed(1), Math.round(100 * Math.sqrt(small / Math.max(1e-12, mono))) , Math.round(100 * Math.sqrt(bright / Math.max(1e-12, mono))), Number.isFinite(sum) ? "" : "NOT A NUMBER"]);
      } catch (e) { out.push([label, 0, 0, 0, 0, 0, String(e)]); }
      window.AudioContext = own;
    };
    for (const n of NAMES) await play(n, (a) => a.orris(n, a.fx, a.fx, 1));
    const v = { x: 0, y: 0, z: 0, seat: 0, foes: [], props: {}, mission: "r_drop", stage: "contact", phase: "play" };
    for (const [k, t] of events) await play(k + ":" + t, (a) => a.event({ k, t, id: 1, x: 4, y: 1, z: -6, p: 1, w: 0 }, v, false));
    // Stormspire, by name, from beside the sled.
    const TOWER = "chip breakup scrape intake ticks hooked raked airburst sunfall crabin kitein ramin plate crabdown kitedown ramdown click2 bite latch unlatch flutter spotted hinge hooves charge slam pawl rub grip settle jam seatbell twotaps towerturn doorshut dooropen trigger sunbomb pressure laststreak shell cheer railtap platetap lancecharge lancefire hullbreak wreckfall broadside keepfall".split(" ");
    const spire = { ...v, mission: "r_shore", stage: "spirepush", spire: { hi: 0, lo: 0, m: [], a: [{ id: 1, k: "rake", at: 0, warn: 1.6, run: 1.2, p: [-10, -112, 12, -110] }, { id: 2, k: "suns", at: 0, warn: 2.6, run: 0.5, p: [30, -90, 4, -110, -6, -116] }] } };
    for (const t of TOWER) await play("tower " + t, (a) => { a.ear = { x: 30000, y: 5, z: -14000 - 109, yaw: 0 }; a.event({ k: "cue", t, id: 1, x: 30003, y: 4, z: -14000 - 116, p: 1, w: 0 }, spire, false); });
    for (const t of ["rise", "passing", "roofoff", "cheer"]) await play("reveal " + t, (a) => a.orris(t, a.fx, a.fx, 1));
    // The guns: once, for two seconds, and all four seats at it together.
    const shot = (a, at, to) => { a.late = at; a.gun("helion", to); a.late = 0; a.live.clear(); };
    await play("helion once", (a) => shot(a, 0, a.fx));
    await play("helion two seconds", (a) => { for (let i = 0; i < 18; i++) shot(a, i * 0.11, a.fx); a.late = 2.3; a.released(); });
    await play("helion four seats", (a) => { for (let i = 0; i < 18; i++) { shot(a, i * 0.11, a.fx); for (let j = 1; j < 4; j++) shot(a, i * 0.11 + j * 0.027, a.place([j, 0, -1], 12).to); } });
    // The five kinds of ship, a hundred metres off.
    const { shipSound } = await import("/sunboundspiresound.js");
    for (const k of ["cough", "deck", "flyby", "siege", "pulse", "heron"]) await play("ship " + k, (a) => shipSound(a, { k, at: [0, 0, 0], p: 1 }, a.fx, 0.3));
    const war = { out: 1, aboard: false, gale: 0, rain: true, sea: 1, fights: [{ x: 10, z: -20 }, { x: -30, z: -40 }], met: [{ x: 0, z: -12 }], heat: 0.7, calls: [] };
    // The score at three heights: two bars, and the heart under them.
    for (const n of [0.25, 0.6, 1]) await play("score " + n, (a) => { const d = a.dread; if (!d) return; d.now = n; d.step(n, 0); for (let i = 0; i < 28; i++) d.bar(a, a.score, i % 16, i >> 4, i * 0.25, 0.25, 73.42); for (let i = 0; i < 8; i++) { a.late = i * 0.8; d.nextHeart = 0.01; d.heart(a, a.score); } a.late = 0; });
    // The orchestra: three bars from the middle of a block, by how hard the fight is.
    for (const [n, heat, bars, alone] of [["pulse", 0.25, 1, false], ["build", 0.5, 1, false], ["tune", 0.7, 1, false], ["everybody", 0.95, 9, false], ["drums", 0.95, 17, false], ["one opponent", 0.9, 9, true]]) await play("band " + n, async (a) => { const b = a.band; for (let i = 0; i < 200 && !b.ready; i++) await new Promise((r) => setTimeout(r, 50)); if (!b.ready) throw new Error("never ready"); a.heat = heat; b.level = heat < 0.38 ? 1 : heat < 0.58 ? 2 : heat < 0.76 ? 3 : 4; b.block = bars - 1; for (let i = 0; i < 48; i++) b.step(i % 16, 1 + (i >> 4), i * 0.14, 0.14, heat, alone); });
    await play("band strike", async (a) => { for (let i = 0; i < 200 && !a.band.ready; i++) await new Promise((r) => setTimeout(r, 50)); a.band.strike(0.8); });
    await play("battle bed", (a) => { a.war = war; for (let i = 0; i < 240; i++) a.battle(1 / 60, false); });
    return out;
  }, [part, process.env.ONLY ?? ""]);
  }));
  const rows = Array.from({ length: Math.max(...parts.map((p) => p.length)) * 4 }, (_, i) => parts[i % 4][i >> 2]).filter(Boolean);
  for (const [n, peak, rms, secs, small, bright, err] of rows) {
    const wrong = err || peak < 0.01 || peak > 1.4 ? " <- " + (err || (peak < 0.01 ? "silent" : "too loud")) : "";
    if (wrong) bad++;
    console.log(n.padEnd(18), String(peak).padStart(6), String(rms).padStart(7), secs + " s", String(small).padStart(4) + "% on a small speaker" + String(bright).padStart(4) + "% above 2.5 kHz" + wrong);
  }
  console.log(rows.length + " sounds, " + bad + " wrong");
} finally {
  await browser.close();
  server.kill();
}
process.exit(bad ? 1 : 0);

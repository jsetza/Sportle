// Bowling feel measurements (synthetic, server logic only; no phone hardware).
// Run: node --experimental-strip-types scripts/bowling-measure.mjs
import { simulate, pathAt, trace, freshPins, sweepDeadwood } from "../src/server/bowlphysics.ts";
import { phoneLaunch, bowler, newBowl, addBowler, startBowl, stepBowl, release, botLaunch } from "../src/server/bowling.ts";
import { LANE, scoreSheet, framePos } from "../src/shared/bowling.ts";
import { DEFAULT_GEAR } from "../src/shared/types.ts";

const pct = (n, d) => ((100 * n) / d).toFixed(0) + "%";
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += rnd(); return (s - 3) / Math.sqrt(0.5); };

// 1. Consistency: the identical release on 50 seeds.
console.log("== Same release, 50 seeds (pins down: min/mean/max, strikes) ==");
for (const [name, l] of [
  ["pocket hook", { x: 0.3, speed: 7.6, angle: 0, hook: -0.5 }],
  ["straight head-on", { x: 0, speed: 8, angle: 0, hook: 0 }],
  ["straight 1-3", { x: 0.065, speed: 8, angle: 0, hook: 0 }],
]) {
  // aim angle so it crosses the pocket
  const downs = [];
  for (let s = 1; s <= 50; s++) downs.push(simulate(l, freshPins(), { seed: s * 977 }).down);
  const at = pathAt(l).x;
  console.log(`${name.padEnd(18)} crosses ${at.toFixed(3)}  min ${Math.min(...downs)} mean ${(downs.reduce((a, b) => a + b) / 50).toFixed(1)} max ${Math.max(...downs)} strikes ${pct(downs.filter((d) => d === 10).length, 50)}`);
}

// 2. Fairness by effort: a phone bowl from the middle with a human-ish spread.
console.log("\n== Phone bowls by effort (board 0, aim straight; human spread: strength ±0.08, line ±0.15, hook ±0.1) ==");
for (const [name, strength, hook, board] of [
  ["gentle straight", 0.15, 0, 0], ["normal straight", 0.6, 0, 0], ["hard straight", 0.95, 0, 0],
  ["gentle hook", 0.15, -0.5, 0.5], ["normal hook", 0.6, -0.5, 0.5], ["hard hook", 0.95, -0.5, 0.5],
]) {
  let strikes = 0, gut = 0, sum = 0, crossSpread = [];
  const N = 200;
  for (let i = 0; i < N; i++) {
    const p = { ...bowler("a", "A"), board };
    const a = { strength: Math.min(1, Math.max(0, strength + gauss() * 0.08)), side: gauss() * 0.15, hook: hook + gauss() * 0.1 };
    const l = phoneLaunch(p, a);
    const r = simulate(l, freshPins(), { seed: i * 31 + 5 });
    sum += r.down; if (r.down === 10) strikes++; if (pathAt(l).gutter) gut++;
    crossSpread.push(pathAt(l).x);
  }
  const m = crossSpread.reduce((a, b) => a + b) / N, sd = Math.sqrt(crossSpread.reduce((a, b) => a + (b - m) ** 2, 0) / N);
  console.log(`${name.padEnd(16)} mean ${(sum / N).toFixed(1)} strikes ${pct(strikes, N)} gutter ${pct(gut, N)}  cross ${m.toFixed(2)}±${sd.toFixed(2)} m`);
}

// 3. Predicted trail vs the real path for different efforts.
console.log("\n== Predicted trail (made at strength 0.6) vs real crossing at the pins ==");
for (const [board, hook] of [[0, 0], [0.5, -0.5], [0.5, -1], [-0.5, 0.8]]) {
  const row = [];
  for (const strength of [0.1, 0.35, 0.6, 0.85, 1]) {
    const p = { ...bowler("a", "A"), board };
    const t = trace(phoneLaunch(p, { strength: 0.6, side: 0, hook }));
    const real = pathAt(phoneLaunch(p, { strength, side: 0, hook }));
    row.push(`${strength}:${((real.x - t[t.length - 2]) / LANE.board).toFixed(1)}b${real.gutter ? "G" : ""}`);
  }
  console.log(`board ${board} hook ${hook}: miss in boards at effort ${row.join("  ")}`);
}

// 4. Gentle bowl: time to pins and pinfall on a pocket line.
console.log("\n== Ball time to pins by effort ==");
for (const strength of [0, 0.15, 0.6, 1]) {
  const l = phoneLaunch({ ...bowler("a", "A"), board: 0 }, { strength, side: 0, hook: 0 });
  const r = simulate(l, freshPins(), { seed: 3 });
  console.log(`effort ${strength}: ${(l.speed).toFixed(1)} m/s, settled after ${r.time.toFixed(1)} s, down ${r.down}`);
}

// 5. Bots and flow: full games.
console.log("\n== Bot games (40 each) and flow ==");
for (const level of ["easy", "medium", "hard"]) {
  const scores = [], times = [], balls = [];
  let st = 0, sp = 0, frames = 0;
  for (let g = 0; g < 40; g++) {
    const b = newBowl("game", "neon", level, 6);
    b.seed = g * 7919 + 1;
    const h = addBowler(b, "h", "H", "right", "classic", { ...DEFAULT_GEAR });
    Object.assign(h, { ready: true, sensors: true, calibrated: true, lastSeen: Date.now() });
    startBowl(b);
    b.players = b.players.filter((p) => p.bot); b.turn = 0; // bot only
    stepBowl(b);
    let rollT = 0, n = 0;
    while (b.phase !== "over" && b.time < 2000) {
      const was = b.phase, t0 = b.time;
      stepBowl(b);
      if (b.phase === "rolling") rollT += 1 / 120;
      if (was === "rolling" && b.phase !== "rolling") n++;
    }
    const bot = b.players[0];
    scores.push(scoreSheet(bot.rolls).total); times.push(b.time); balls.push(rollT / n);
    // strikes/spares
    const fr = scoreSheet(bot.rolls).frames; for (const f of fr) { frames++; if (f.marks.includes("X")) st++; else if (f.marks.includes("/")) sp++; }
  }
  const avg = (a) => (a.reduce((x, y) => x + y) / a.length);
  console.log(`${level.padEnd(6)} score ${avg(scores).toFixed(0)} (${Math.min(...scores)}–${Math.max(...scores)})  strike frames ${pct(st, frames)} spares ${pct(sp, frames)}  game ${avg(times).toFixed(0)} s, ball rolls ${avg(balls).toFixed(1)} s`);
}

// 6. Synthetic phone player, full games: stands where the predicted trail reaches the 1-3 pocket
// with a slight hook, then bowls with a human spread (effort ±0.08, line ±0.15, hook ±0.1).
// On spares, moves to line the trail up with the middle of what's standing.
console.log("\n== Synthetic phone player, 60 full games per effort ==");
for (const [name, effort] of [["gentle", 0.15], ["normal", 0.6], ["hard", 0.95]]) {
  const scores = [];
  for (let g = 0; g < 60; g++) {
    const b = newBowl("game", "neon", "", 6);
    b.seed = g * 104729 + 3;
    const p = addBowler(b, "h", "H", "right", "classic", { ...DEFAULT_GEAR });
    Object.assign(p, { ready: true, sensors: true, calibrated: true, lastSeen: Date.now() });
    startBowl(b);
    while (b.phase !== "over") {
      p.lastSeen = Date.now();
      if (b.phase === "aim") {
        const up = b.pins.filter((q) => !q.gone && !q.down);
        const target = up.length && up.length < 10 ? up.reduce((s, q) => s + q.x, 0) / up.length : 0.065;
        // Pick the board whose predicted trail (normal effort) crosses the target.
        let lo = -1, hi = 1;
        for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; const t = trace(phoneLaunch({ ...p, board: m }, { strength: 0.6, side: 0, hook: -0.3 })); if (t[t.length - 2] < target) lo = m; else hi = m; }
        p.board = (lo + hi) / 2;
        const a = { strength: Math.min(1, Math.max(0, effort + gauss() * 0.08)), side: gauss() * 0.15, hook: -0.3 + gauss() * 0.1 };
        release(b, p, phoneLaunch(p, a));
      }
      stepBowl(b);
    }
    scores.push(scoreSheet(p.rolls).total);
  }
  const avg = scores.reduce((x, y) => x + y) / scores.length;
  console.log(`${name.padEnd(7)} avg ${avg.toFixed(0)} (${Math.min(...scores)}–${Math.max(...scores)})`);
}

/**
 * Kart feel measurements (developer tool): seeded races with a synthetic phone player against
 * bots on every track. The player steers like a phone (150 ms reaction delay, a little noise,
 * automatic gas, steering assist on, items used a second after they arrive). "drifter" also holds
 * DRIFT through bends. Reports places, lapping, time lost to items and walls, drift success,
 * lap times and slow spots per track, and steering response per track and speed.
 * Run: node scripts/dev/kart-measure.ts [races per track/level=6] [player=plain|drifter] [tracks=all]
 */
import { newKart, addRacer, kartInput, startKart, stepKart, physOf, PHYS } from "../../src/server/kart.ts";
import { TRACKS, track, pointAt, driftLevel } from "../../src/shared/kart.ts";
import type { BotLevel, Kart, Racer, TrackId } from "../../src/shared/kart.ts";
import { DEFAULT_GEAR } from "../../src/shared/types.ts";
import type { Input } from "../../src/shared/types.ts";

const N = Number(process.argv[2] || 6),
  style = process.argv[3] || "plain";
const ids = (process.argv[4] && process.argv[4] !== "all" ? process.argv[4].split(",") : TRACKS.map((t) => t.id)) as TrackId[];
const LEVELS: BotLevel[] = ["rookie", "club", "pro"];
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Player styles: "plain" (decent line, no drift), "drifter" (also drifts), "beginner" (late, sloppy, under-steers). */
export function playerRace(id: TrackId, level: BotLevel, seed: number, drifter: boolean, beginner = false, trial = false) {
  const t = track(id);
  const k = newKart(trial ? "trial" : "race", id, level, !trial, 3);
  k.seed = seed;
  let now = 7_000_000,
    seq = 1,
    rs = seed * 7919 + 1;
  const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
  const me = addRacer(k, "p", "Player", "classic", { ...DEFAULT_GEAR }, "classic", 0);
  const send = (a: Partial<Input> & Record<string, unknown>) =>
    kartInput(k, me, { seq: seq++, t: now, pitch: 0, roll: 0, yaw: 0, strength: 0, direction: 0, swing: false, sensors: true, calibrated: true, mx: 0, mz: 1, ...a } as Input, now);
  send({ mz: 0 });
  me.ready = true;
  startKart(k, now);
  const hist: number[] = [];
  let itemAt = 0,
    itemId = 0,
    drifting = false,
    driftFor = 0,
    drifts = 0,
    driftBoosts = 0,
    hitTime = 0,
    lastCharge = 0;
  const speedBins = new Float64Array(24),
    speedN = new Float64Array(24);
  let leaderDone = -1;
  for (let i = 0; i < 120 * 260 && k.phase !== "results"; i++) {
    now += 1000 / 120;
    if (i % 3 === 0) {
      if (k.phase === "countdown") send({ mz: k.clock > -0.6 ? 1 : 0, drift: false });
      else {
        // Steer toward the centre line ahead, 150 ms late, with a little noise.
        const look = pointAt(t, me.s + 8 + Math.max(0, me.v) * 0.3, 0);
        // Aim with where the kart is actually going (in a drift the nose points further in).
        const heading = drifting || me.drift ? physOf(me).m : me.h;
        const err = angle(Math.atan2(look.z - me.z, look.x - me.x) - heading);
        const gain = beginner ? 1.3 : 2.2,
          noise = beginner ? 0.5 : 0.16,
          lag = beginner ? 12 : 6;
        hist.push(Math.max(-1, Math.min(1, err * gain + (rnd() - 0.5) * noise)));
        const steer = hist.length > lag ? hist[hist.length - lag - 1] : 0;
        let drift = false;
        if (drifter) {
          const bend = t.k[pointAt(t, me.s + 12).i];
          if (!drifting && Math.abs(bend) > 0.018 && me.v > 14 && !me.air) {
            drifting = true;
            driftFor = 0;
            drifts++;
          }
          if (drifting) {
            driftFor += 0.025;
            // Let go at level 2, or when the bend straightens out (or after 2.5 s).
            if ((me.drift && driftLevel(me.charge) >= 2) || driftFor > 2.5 || (Math.abs(bend) < 0.006 && driftFor > 0.5)) drifting = false;
          }
          drift = drifting;
        }
        if (me.item && !itemAt) itemAt = k.clock + 1;
        if (itemAt && k.clock > itemAt) {
          itemId++;
          itemAt = 0;
        }
        // Into the bend only to start the drift; then follow the road like any other time.
        const kick = drifting && !me.drift && driftFor < 0.7 ? Math.sign(t.k[pointAt(t, me.s + 10).i]) * 0.6 : 0;
        send({ mx: Math.max(-1, Math.min(1, steer + kick)), drift, hopId: drifts, itemId });
      }
    }
    const lvl = driftLevel(me.charge);
    stepKart(k, 1 / 120, now);
    if (k.phase !== "race") continue;
    if (lastCharge > 0 && me.charge === 0 && lvl > 0) driftBoosts++;
    lastCharge = me.charge;
    if (me.spin > 0 || me.net > 0 || me.wobble > 0) hitTime += 1 / 120;
    // Speed profile of the bots along the lap (slow spots, bunching).
    for (const r of k.racers)
      if (r.bot && !r.spin && !r.lift) {
        const b = Math.min(23, Math.floor((((r.s - t.S0) % t.L) + t.L) % t.L / (t.L / 24)));
        speedBins[b] += r.v;
        speedN[b]++;
      }
    const leader = k.racers.reduce((a, r) => (r.progress > a.progress ? r : a));
    if (leaderDone < 0 && leader.finished) leaderDone = me.progress;
    void leaderDone;
  }
  const winner = [...k.racers].sort((a, b) => a.place - b.place)[0];
  const lapped = k.racers.some((r) => r.bot && r.progress - me.progress >= t.L);
  const botLaps = k.racers.filter((r) => r.bot).flatMap((r) => r.laps);
  return {
    place: me.place,
    laps: me.laps.slice(),
    walls2: physOf(me).walls,
    behind: me.finished - winner.finished,
    lapped,
    hitTime,
    hits: me.hits,
    walls: physOf(me).walls,
    drifts,
    driftBoosts,
    botLap: botLaps.reduce((a, b) => a + b, 0) / Math.max(1, botLaps.length),
    speed: Array.from(speedBins).map((v, j) => v / Math.max(1, speedN[j])),
    finished: k.phase === "results",
  };
}
/** Steering response: heading change of the travel direction for a fixed steer, per speed. */
function steering(id: TrackId) {
  const out: string[] = [];
  for (const v of [10, 18, 23]) {
    const k = newKart("race", id, "club", false, 3);
    const me = addRacer(k, "p", "P", "classic", { ...DEFAULT_GEAR }, "classic", 0);
    let now = 1e6,
      seq = 1;
    const send = (mx: number) => kartInput(k, me, { seq: seq++, t: now, pitch: 0, roll: 0, yaw: 0, strength: 0, direction: 0, swing: false, sensors: true, calibrated: true, mx, mz: 0, assist: false } as Input, now);
    send(0);
    me.ready = true;
    startKart(k, now);
    while (k.phase === "countdown") {
      now += 8.33;
      stepKart(k, 1 / 120, now);
    }
    for (const r of k.racers) if (r.bot) r.lift = 1e6;
    const t = track(id);
    const p = pointAt(t, t.S0 + 30, -3);
    Object.assign(me, { x: p.x, z: p.z, y: p.y, h: p.h, v });
    Object.assign(physOf(me), { hint: p.i, m: p.h, steer: 0 });
    let m0 = 0;
    for (let i = 0; i < 120 * 0.8; i++) {
      now += 1000 / 120;
      if (i % 3 === 0) send(0.5);
      if (i === 48) m0 = physOf(me).m;
      me.v = v; // hold the speed for the measurement
      stepKart(k, 1 / 120, now);
    }
    out.push(`${v}m/s ${(angle(physOf(me).m - m0) / 0.4).toFixed(2)}`);
  }
  return out.join(" ");
}
if (import.meta.url === `file://${process.argv[1]}` && style === "solo") {
  // Empty track (time trial): lap times of the plain driver vs the drifter.
  for (const id of ids) {
    const a = playerRace(id, "club", 1, false, false, true),
      b = playerRace(id, "club", 1, true, false, true);
    const avg = (l: number[]) => (l.slice(1).reduce((x, y) => x + y, 0) / Math.max(1, l.length - 1)).toFixed(2);
    console.log(`${id.padEnd(8)} plain ${avg(a.laps)} s (walls ${a.walls2})  drifter ${avg(b.laps)} s (walls ${b.walls2}, drifts ${b.drifts}, boosts ${b.driftBoosts})`);
  }
  process.exit(0);
}
if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(`player: ${style}, ${N} races per track and bot level, 3 laps, items on. PHYS turn ${PHYS.turn} grip ${PHYS.grip}`);
  const all: Record<string, number[]> = { rookie: [], club: [], pro: [] };
  const lappedN: Record<string, number> = { rookie: 0, club: 0, pro: 0 };
  let hit = 0,
    races = 0,
    ruined = 0,
    walls = 0,
    drifts = 0,
    boosts = 0;
  for (const id of ids) {
    const row: string[] = [];
    let lap = 0,
      speed = new Array(24).fill(0);
    for (const level of LEVELS)
      for (let s = 1; s <= N; s++) {
        const r = playerRace(id, level, s * 101 + LEVELS.indexOf(level), style === "drifter", style === "beginner");
        all[level].push(r.place);
        if (r.lapped) lappedN[level]++;
        hit += r.hitTime;
        races++;
        if (r.hitTime > 6) ruined++;
        walls += r.walls;
        drifts += r.drifts;
        boosts += r.driftBoosts;
        lap += r.botLap / (N * 3);
        speed = speed.map((v, j) => v + r.speed[j] / (N * 3));
        if (!r.finished) row.push("UNFINISHED " + level + " " + s);
      }
    const avg = speed.reduce((a, b) => a + b, 0) / 24;
    const slow = speed.map((v, j) => (v < avg * 0.72 ? `${(j / 24).toFixed(2)}:${v.toFixed(0)}` : "")).filter(Boolean);
    console.log(`${id.padEnd(8)} bot lap ${lap.toFixed(1)} s | slow spots (<72% of ${avg.toFixed(1)} m/s): ${slow.join(" ") || "none"} | steer 0.5 → rad/s ${steering(id)} ${row.join(" ")}`);
  }
  const mean = (a: number[]) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(2);
  const dist = (a: number[]) => [1, 2, 3, 4, 5, 6, 7, 8].map((p) => a.filter((x) => x === p).length).join("/");
  for (const l of LEVELS) console.log(`vs ${l.padEnd(6)}: mean place ${mean(all[l])}, places 1..8 ${dist(all[l])}, lapped in ${lappedN[l]} of ${all[l].length}`);
  console.log(`player time lost to hits: ${(hit / races).toFixed(1)} s per race; races with >6 s of hits: ${ruined}/${races}; wall hits per race ${(walls / races).toFixed(1)}`);
  if (style === "drifter") console.log(`drifts ${drifts}, drift boosts ${boosts} (${((boosts / Math.max(1, drifts)) * 100).toFixed(0)}% of drifts gave a boost)`);
}

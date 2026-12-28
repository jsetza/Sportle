/**
 * Walks a player about every place with nobody in it, by the same input as a keyboard, and says where
 * the ground treats them badly: held fast with nothing to see, shaken to and fro, or thrown further in
 * one step than legs could go. node scripts/dev/sunbound-shakes.ts [mission,mission…] [seconds a stage]
 */
process.env.SPORTLE_TEST = "1";
import { spawn } from "node:child_process";
import { availableParallelism } from "node:os";
import { emptySave, routeOf } from "../../src/shared/sunboundstory.ts";
import { embedded, goneFrom, height } from "../../src/shared/sunboundworld.ts";
import { newSun, sunAct } from "../../src/server/sunbound.ts";
import { stepPlayer } from "../../src/server/sunboundfight.ts";
import { Player } from "../sunbound-player.ts";

const args = process.argv.slice(2), one = args.indexOf("--one"), all = [...new Set([...routeOf("original"), ...routeOf("reenacted")].map((m) => m.id))], DT = 1 / 120;
function walk(id: string, secs: number) {
  const c = routeOf("reenacted").some((m) => m.id === id) ? "reenacted" : "original", m = routeOf(c).find((q) => q.id === id)!, found = new Map<string, { n: number; line: string }>();
  let bad = 0, steps = 0;
  for (const st of m.stages) {
    const g = newSun({ ...emptySave(c), all: true }, 7);
    sunAct(g, { do: "test", campaign: c, mission: id, stage: st.id });
    const p = new Player(g);
    p.run(0.3);
    if (g.mode !== "walk" || g.stage !== st.id) continue;
    let seed = 11;
    const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647), gone = goneFrom(g), been: [number, number, number][] = [[g.x, g.y, g.z]];
    const tell = (k: string, more = "") => { const at = `${st.id} ${k}`, key = `${at} ${Math.round(g.x / 3)} ${Math.round(g.z / 3)}`, was = found.get(key); if (was) was.n++; else found.set(key, { n: 1, line: `${id}.${at} at ${g.x.toFixed(1)}, ${g.y.toFixed(1)}, ${g.z.toFixed(1)} ${more}` }); };
    let yaw = 0, turn = 0, hist: [number, number, number][] = [], still = 0, tried = 0, anchor: [number, number] = [g.x, g.z];
    for (let i = 0; i < secs * 120; i++) {
      if (i % 1800 === 0) {
        // From somewhere it has been before, on its own feet: the newest and the oddest as often as the rest.
        const o = been[rnd() < 0.4 ? Math.max(0, been.length - 1 - Math.floor(rnd() * 8)) : Math.floor(rnd() * been.length)];
        [g.x, g.y, g.z] = o; g.floor = true; g.vx = g.vz = g.vy = 0;
        hist = []; tried = 0; anchor = [g.x, g.z]; still = i;
      }
      if (i >= turn) { turn = i + (tried ? 60 : 60 + Math.floor(rnd() * 200)); yaw = tried ? yaw + 0.79 : rnd() * 6.28; hist = []; }
      g.hp = 100; g.sta = 100; g.stun = 0; g.dodge = null; g.foes = []; g.allies = []; g.cinema = null; g.yaw = yaw; p.mv = [0, 1]; p.sprint = !tried; p.now += 1000 / 120;
      if (i % 3 === 0) p.send();
      const x = g.x, y = g.y, z = g.z, on = g.floor;
      g.yaw = yaw;
      g.time += DT;
      stepPlayer(g, DT, p.now);
      steps++;
      if (i % 90 === 0 && g.floor && on && !been.some((q) => Math.hypot(q[0] - g.x, q[1] - g.y, q[2] - g.z) < 3)) been.push([g.x, g.y, g.z]);
      // Whoever goes over the side is caught and put back: that is meant.
      if (g.y - y > 6 || g.y < been[0][1] - 40) { hist = []; anchor = [g.x, g.z]; still = i; continue; }
      const d = Math.hypot(g.x - x, g.z - z), v = Math.hypot(g.vx, g.vz);
      if (on && d > Math.max(v, 6) * DT * 1.6 + 0.14) tell("thrown", d.toFixed(2) + " m in one step");
      if (g.y - y > 0.8 && on) tell("lifted", (g.y - y).toFixed(2) + " m in one step");
      hist.push([g.x - x, g.y - y, g.z - z]);
      if (hist.length > 60) hist.shift();
      if (hist.length === 60 && i % 30 === 0) {
        for (const [k, axis, least] of [["shaken", 0, 0.004], ["shaken", 2, 0.004], ["bounced", 1, 0.012]] as const) {
          let flips = 0, last = 0;
          for (const h of hist) if (Math.abs(h[axis]) > least) { const s = Math.sign(h[axis]); if (last && s !== last) flips++; last = s; }
          if (flips >= 8) { tell(k, flips + " turns in half a second"); hist = []; break; }
        }
      }
      if (Math.hypot(g.x - anchor[0], g.z - anchor[1]) > 0.6) { anchor = [g.x, g.z]; still = i; tried = 0; }
      else if (i - still > 60 && i >= turn - 1) { tried++; if (tried > 9) { tell("held", (embedded(g.x, g.z, g.y, 0.36, gone) ? "inside something, " : "") + "over the sand by " + (g.y - height(g.x, g.z)).toFixed(1)); tried = 0; still = i; i += 1800 - (i % 1800) - 1; } }
    }
  }
  const list = [...found.values()].sort((a, b) => b.n - a.n);
  bad = list.length;
  console.log(`${bad ? "BAD " : "ok  "} ${id}: ${(steps / 120 / 60).toFixed(0)} min walked, ${bad} places`);
  for (const f of list.slice(0, 14)) console.log("      " + f.line + (f.n > 1 ? "  ×" + f.n : ""));
  return bad;
}
if (one >= 0) { walk(args[one + 1], Number(args[one + 2])); process.exit(0); }
const todo = args[0] && args[0] !== "all" ? args[0].split(",") : all, secs = Number(args[1]) || 240;
await Promise.all(Array.from({ length: Math.max(1, Math.min(6, availableParallelism() - 3)) }, async () => {
  for (let id = todo.shift(); id; id = todo.shift()) await new Promise((done) => spawn(process.execPath, [import.meta.filename, "--one", id!, String(secs)], { stdio: "inherit" }).on("exit", done));
}));

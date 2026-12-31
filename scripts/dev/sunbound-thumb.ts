/**
 * Plays whole missions on a phone with nothing but its stick and buttons, and says where a thumb
 * gets stuck. Test-only input through the same checked path as a real phone; a real one is still
 * a real hand's to try. node scripts/dev/sunbound-thumb.ts [mission,mission…] [level] [go|keys] [-v]
 */
process.env.SPORTLE_TEST = "1";
import { spawn } from "node:child_process";
import { availableParallelism } from "node:os";
import { emptySave, routeOf } from "../../src/shared/sunboundstory.ts";
import { isLevel } from "../../src/shared/sunboundwar.ts";
import { newSun, sunAct } from "../../src/server/sunbound.ts";
import { guide } from "../../src/server/sunboundguide.ts";
import { Player, Thumb } from "../sunbound-player.ts";

const args = process.argv.slice(2), one = args.indexOf("--one"), all = [...new Set([...routeOf("original"), ...routeOf("reenacted")].map((m) => m.id))];
/** `keys`: the same player on a keyboard, to tell a hard stage from one a thumb is stuck in. */
const HOW = ["stick", "go", "keys"] as const, how = HOW.find((h) => args.includes(h)) ?? "stick";
function play(id: string, level: string, how: string, loud: boolean) {
  const c = routeOf("reenacted").some((m) => m.id === id) ? "reenacted" : "original", g = newSun({ ...emptySave(c), all: true }, +(process.env.SEED ?? 7)), m = routeOf(c).find((q) => q.id === id)!;
  // Everything a player would be carrying by now.
  sunAct(g, { do: "test", campaign: c, done: routeOf(c).slice(0, routeOf(c).indexOf(m)).map((q) => q.id), mission: id });
  if (isLevel(level)) g.level = level;
  const p = how === "keys" ? new Player(g) : new Thumb(g), out: string[] = [];
  if (p instanceof Thumb) p.go = how === "go";
  p.guns = true;
  let stage = "", from = 0, deaths = 0, dead = 0;
  const note = () => stage && out.push(`${stage} ${(g.time - from).toFixed(0)}s${deaths ? ` (${deaths} lost)` : ""}`);
  const ok = p.run(1500, () => p.follow(), () => {
    if (g.stage !== stage && g.mission === id) note(), (stage = g.stage), (from = g.time), (deaths = 0);
    if (g.phase === "dead" && g.st > 1.3) { deaths++; dead++; if (loud) console.log(`${id} ${stage} lost at ${g.time.toFixed(0)}: ${g.card?.b ?? g.card?.a ?? g.sub} | ${guide(g)?.t} | hp ${g.hp.toFixed(0)} y ${g.y.toFixed(1)}`, JSON.stringify(g.foes.filter((f) => f.s !== "dead" && f.seen).slice(0, 5).map((f) => [f.k, f.s, +(f.x - g.x).toFixed(1), +(f.z - g.z).toFixed(1)]))); sunAct(g, { do: "retry" }); }
    return g.phase === "done" || g.mission !== id || g.time - from > 300 || deaths > 5;
  });
  note();
  const won = ok && (g.phase === "done" || g.mission !== id);
  console.log(`${won ? "ok   " : "STUCK"} ${id}: ${out.join(", ")}`);
  if (!won) console.log("      ", JSON.stringify(guide(g)), "at", g.x.toFixed(1), g.z.toFixed(1), "yaw", g.yaw.toFixed(2), JSON.stringify(g.foes.filter((f) => f.s !== "dead").slice(0, 4).map((f) => [f.k, f.s, +(f.x - g.x).toFixed(1), +(f.z - g.z).toFixed(1), f.seen])));
  return won;
}
if (one >= 0) process.exitCode = play(args[one + 1], args[one + 2], args[one + 3], args.includes("-v")) ? 0 : 1;
else {
  const free = args.filter((a) => a !== "-v" && !(HOW as readonly string[]).includes(a)), list = free[0] && free[0] !== "all" ? free[0].split(",") : all, level = free[1] ?? "story", todo = [...list];
  let bad = 0;
  await Promise.all(Array.from({ length: Math.max(1, Math.min(5, availableParallelism() - 3)) }, async () => {
    for (let id = todo.shift(); id; id = todo.shift()) { const lost = await new Promise<number>((done) => spawn(process.execPath, [import.meta.filename, "--one", id!, level, how, ...(args.includes("-v") ? ["-v"] : [])], { stdio: "inherit" }).on("exit", (c) => done(c ? 1 : 0))); bad += lost; }
  }));
  console.log(bad ? `${bad} of ${list.length} not finished` : `all ${list.length} finished by thumb`);
  process.exitCode = bad ? 1 : 0;
}

/**
 * SUNBOUND, Reenacted: what a standing company does when somebody walks at it. The real server and
 * the real picture of the ranks, without a screen: every soldier near the player has the place the
 * company gives them (intended) and the place they are drawn in (shown).
 *   node scripts/dev/sunbound-crowd.ts [guard|free]
 */
process.env.SPORTLE_TEST = "1";
import { emptySave } from "../../src/shared/sunboundstory.ts";
import { HOLD, idOf, standing, whoIs } from "../../src/shared/sunboundarmy.ts";
import { SHORE } from "../../src/shared/sunboundshore.ts";
import { yawTo } from "../../src/shared/sunbound.ts";
import { ground } from "../../src/shared/sunboundworld.ts";
import { newSun, sunAct, sunView } from "../../src/server/sunbound.ts";
import { Player } from "../sunbound-player.ts";
import { Hosts, RanksView } from "../../src/client/sunboundranksview.ts";
const quiet = process.argv.includes("--json");
export function crowd(side: 0 | 1, friend: boolean) {
  const g = newSun({ ...emptySave(), c: "reenacted", all: true } as never, 3);
  sunAct(g, { do: "test", campaign: "reenacted", mission: "r_shore", stage: "port" });
  const p = new Player(g), a = g.army!;
  p.run(0.5, () => {});
  // One company, standing on open sand with nobody else about.
  for (const c of a.cos) if (c.side !== side || c.no !== 5) c.st = 7;
  const c = a.cos[side * 40 + 4];
  const X = -45, Z = 96;
  a.fate.fill(0, side * 1000 + 100, side * 1000 + 125);
  // Nothing burns them and nobody thins them out: this is about manners.
  const hold = () => { g.wrath = null; delete g.props.wake; a.fate.fill(0, side * 1000 + 100, side * 1000 + 125); Object.assign(c, { x: X, z: Z, h: side ? Math.PI : 0, front: 2, st: HOLD, s: 158 - Z, u: X, n: 25, foe: -1 }); a.cap[2] = a.keep[2] = 158 - Z; for (const o of a.cos) if (o !== c) (o.st = 7), (o.rest = 99); };
  hold();
  g.foes = []; g.allies = [];
  g.x = SHORE.x + X; g.z = SHORE.z + Z + (side ? 15 : -15); g.y = ground(g.x, g.z, 9);
  const view = new RanksView(), hosts = new Hosts((() => ({})) as never), out = { t: 0, near: 0, farthest: 0, moved: 0, gone: 0, slide: 0, touching: 0, frames: 0, ring: 0, jump: 0 };
  const was = new Map<number, [number, number]>(), dt = 1 / 60;
  let shown0: SunShown[] = [];
  type SunShown = { id: number; x: number; z: number };
  const seen: { id: number; x: number; z: number }[][] = [];
  for (let i = 0; i < 60 * 22; i++) {
    const t = i / 60, back = t > 11;
    // Walk in, stop among them, turn round and walk out again.
    const target = { x: SHORE.x + X, z: SHORE.z + Z + (side ? -3 : 3) };
    p.run(dt, () => {
      hold(); g.hp = 100; g.sta = 100; g.time > 0;
      const far = Math.hypot(target.x - g.x, target.z - g.z);
      p.faceTo(target.x, target.z); p.mv = back ? [0, -0.34] : far > 0.4 ? [0, 0.34] : [0, 0];
    });
    const v = sunView(g, 0);
    if (friend) v.friends = [{ ...(v.friends[0] ?? {}), x: SHORE.x + X + 0.9, z: SHORE.z + Z - 12 * Math.min(1, t / 8) * -1 * (side ? 1 : -1) + (side ? -12 : 12) , y: v.y, away: false } as never];
    hosts.begin();
    view.draw(hosts, v, [v.x, v.y + 1.66, v.z], [Math.sin(v.yaw), 0, -Math.cos(v.yaw)], dt, 2, () => true);
    const near = view.placed(), px = v.x - SHORE.x, pz = v.z - SHORE.z;
    if (t < 1) { shown0 = near.map((q) => ({ ...q })); continue; }
    out.frames++;
    let least = 99, off = 0;
    for (const q of near) {
      const s = standing(q.id, { ...c, h: c.h }, Number((view as unknown as { clock: number }).clock)), d = Math.hypot(q.x - px, q.z - pz), o = Math.hypot(q.x - s.x, q.z - s.z), w = was.get(q.id);
      least = Math.min(least, d);
      if (d < 9) { out.farthest = Math.max(out.farthest, o); if (o > 0.9) off++; }
      if (w && d < 12) { const step = Math.hypot(q.x - w[0], q.z - w[1]); out.slide = Math.max(out.slide, step / dt); if (step > 0.35) out.jump++; }
      if (d < 0.6) out.touching++;
      was.set(q.id, [q.x, q.z]);
    }
    out.moved = Math.max(out.moved, off);
    const foes = [...v.foes, ...v.allies].filter((f) => f.s !== "dead").map((f) => Math.hypot(f.x - v.x, f.z - v.z));
    if (t > 7 && t < 11) out.ring = Math.max(out.ring, Math.min(least, ...foes));
  }
  void idOf; void whoIs; void shown0; void seen;
  return { side: side ? "guard" : "free", friend, "most moved aside at once": out.moved, "farthest from own place (m)": +out.farthest.toFixed(2), "fastest slide (m/s)": +out.slide.toFixed(1), "jumps over 35 cm": out.jump, "drawn inside the player": out.touching, "emptiest ring standing among them (m)": +out.ring.toFixed(2) };
}
if (process.argv[1]?.endsWith("sunbound-crowd.ts")) { const r = [crowd(1, false), crowd(0, false), crowd(1, true)]; quiet ? console.log(JSON.stringify(r)) : console.table(r); }

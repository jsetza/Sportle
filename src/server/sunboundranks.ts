/**
 * SUNBOUND, Reenacted: the edge between two thousand people and the few in front of you. Whoever
 * is close enough to a player to touch them stops being a figure in a company and becomes a
 * fighter with a blade of their own, still the same person on the same roll. Whatever happens to
 * them then is what happened; walk away and they go back to their company.
 */
import { CAPTURED, FIT, KNOWN, LOST, WOUNDED, idOf, whoIs } from "../shared/sunboundarmy.ts";
import { CROWN, SHORE } from "../shared/sunboundshore.ts";
import { yawTo, type FoeKind } from "../shared/sunbound.ts";
import { around, companyOf, settle, shaken, whereIs } from "./sunboundbattle.ts";
import { P } from "./sunboundsaga.ts";
import { event, foeAlive, midOf, nearest, random, spawn, standing, type Foe, type Sun } from "./sunboundstate.ts";

/** How near somebody has to be to matter, and how far off they are let go again (m). */
export const NEAR = { foe: 10.5, ally: 9, off: 23, allies: 5 } as const;
/** How many of the Guard one player has round them at once; when three have gone down nobody new comes for a while (s). */
const ROUND = { story: 2, warrior: 3, master: 4 } as const, BREATH = 9;
/** Within a sword's length (m) of a player they are always somebody, up to this many over the usual count. */
export const TOUCH = { near: 2.7, over: 3 } as const;
/** What a soldier of the Guard fights like. One in nine carries the long door; a company's first is its best blade. */
export const kindOf = (id: number): FoeKind => (id < 1000 ? "ally" : id % 25 === 0 ? "duelist" : id % 9 === 4 ? "warden" : "infantry");
/** World to the shore's own map. High Orris hangs over the same country. */
const map = (g: Sun, p: { x: number; z: number }) => ({ x: p.x - SHORE.x, z: p.z - SHORE.z, up: g.mission === "r_crown" ? CROWN.up : 0 });
/** Make somebody on the roll a fighter. */
export function step(g: Sun, id: number, o: Partial<Foe> = {}): Foe {
  const w = whereIs(g.army!, id), side = whoIs(id).side, near = nearest(g, w.x, w.z);
  g.army!.held.set(id, 1);
  return spawn(g, kindOf(id), o.x ?? w.x, o.z ?? w.z, { h: side ? yawTo(w.x, w.z, near.x, near.z) : w.h, y: w.y + 0.5, seen: !!side, notice: 1, s: side ? "chase" : "idle", tag: "rank", man: id, next: g.time + 0.6 + random(g) * 1.2, ...o });
}
/** People of these companies for a fight the story asks for: whoever is left, each from the roll, put where they are wanted. */
export function draft(g: Sun, side: 0 | 1, from: readonly number[], cast: readonly (readonly [number, number, FoeKind?, Partial<Foe>?])[]): Foe[] {
  const a = g.army!, p = P(g), free: number[] = [];
  const add = (no: number) => { for (let i = idOf(side, no, 0, 0), e = i + 25; i < e; i++) if (a.fate[i] === FIT && !a.held.has(i) && i !== KNOWN.valech && i !== KNOWN.tavi && i !== KNOWN.bird) free.push(i); };
  from.forEach(add);
  // A company that has nobody left to send is answered for by whoever is nearest to them on the roll.
  for (let no = 40; free.length < cast.length && no > 0; no--) if (!from.includes(no)) add(no);
  return cast.map(([x, z, k, o], i) => {
    const id = free[i] ?? -1, wx = p.x + x, wz = p.z + z, n = nearest(g, wx, wz);
    if (id >= 0) a.held.set(id, 1);
    return spawn(g, k ?? (id < 0 ? "infantry" : kindOf(id)), wx, wz, { h: yawTo(wx, wz, n.x, n.z), y: (o?.y ?? p.gy) + 3, seen: true, notice: 1, s: "chase", tag: "cast", man: id, ...o });
  });
}
export const cast = (g: Sun) => g.foes.filter((f) => foeAlive(f) && f.tag === "cast");
/** Put everybody back: the scene is over, or the ground they stood on is somebody else's now. */
export function dismiss(g: Sun, side?: 0 | 1) {
  if (!g.army) return;
  const back = (f: Foe) => { if (f.man >= 0 && foeAlive(f)) g.army!.held.delete(f.man); };
  if (side !== 0) (g.foes.forEach(back), (g.foes = g.foes.filter((f) => !foeAlive(f) || !!f.tag && f.tag !== "rank" && f.tag !== "cast")));
  if (side !== 1) (g.allies.filter((f) => f.tag === "rank").forEach(back), (g.allies = g.allies.filter((f) => f.tag !== "rank")));
}
/** Those who are still up lay their arms down where they stand. */
export function layDown(g: Sun) {
  for (const f of g.foes) if (foeAlive(f) && f.tag !== "boss") {
    if (f.man >= 0) settle(g.army!, f.man, CAPTURED);
    f.man = -1;
    f.s = "dead";
    f.a = 14;
  }
  g.foes = g.foes.filter((f) => f.tag === "boss");
}
/** `most`: under nothing, theirs keep out of it altogether (the machines' ground). Otherwise how many of theirs may be round you at once, over what a scene has brought itself. */
export function stepRanks(g: Sun, most: number = ROUND[g.level]) {
  const a = g.army, q = g.props;
  if (!a || g.mode !== "walk") return;
  for (const f of [...g.foes, ...g.allies]) {
    if (f.man < 0 || f.tag === "tavi" || f.tag === "boss") continue;
    if (f.s === "dead" && a.held.has(f.man)) {
      // Cut down is not always killed. Whatever it was, it is settled now.
      settle(a, f.man, random(g) < 0.55 ? WOUNDED : LOST);
      if (f.man >= 1000) {
        shaken(a, 1, whoIs(f.man).company);
        q.felled = (q.felled ?? 0) + 1;
        // The longer it goes on, the less anybody wants to be next.
        if (q.felled % 3 === 0) q.calm = Math.round(g.time * 10) / 10 + BREATH + Math.min(24, q.felled);
      }
    }
  }
  if (a.tick % 12) return;
  if (most < 0) return void (g.foes.some((f) => f.tag === "rank" && foeAlive(f)) && dismiss(g, 1));
  const up = standing(g), all = up.length ? up : [g];
  // Close enough to touch: a body of their own, whatever the count and however tired everybody is.
  if (g.foes.filter(foeAlive).length < most + TOUCH.over + 2 * (all.length - 1)) for (const p of all) {
    const m = map(g, p), id = around(a, 1, m.x, m.z, TOUCH.near)[0];
    if (id !== undefined && id !== KNOWN.valech && Math.abs(whereIs(a, id).y - p.y) < 2.5) step(g, id);
  }
  if (a.tick % 48) return;
  const off = (f: Foe) => Math.min(...all.map((p) => Math.hypot(f.x - p.x, f.z - p.z)));
  const gone = (f: Foe) => f.tag === "rank" && foeAlive(f) && f.s !== "wind" && f.s !== "strike" && f.s !== "broken" && (off(f) > NEAR.off || companyOf(a, whoIs(f.man).side, whoIs(f.man).company).st > 5);
  for (const f of [...g.foes, ...g.allies]) if (gone(f)) a.held.delete(f.man);
  g.foes = g.foes.filter((f) => !gone(f));
  g.allies = g.allies.filter((f) => !gone(f));
  const now = g.foes.filter(foeAlive).length, room = most + 2 * (all.length - 1) - now, ours = NEAR.allies - g.allies.filter((f) => f.tag === "rank" && f.s !== "dead").length;
  for (const p of all) {
    const m = map(g, p);
    if (room > 0 && g.time > (q.calm ?? 0)) for (const id of around(a, 1, m.x, m.z, NEAR.foe).slice(0, 1)) if (id !== KNOWN.valech && Math.abs(whereIs(a, id).y - p.y) < 2.5) step(g, id);
    if (ours > 0) for (const id of around(a, 0, m.x, m.z, NEAR.ally).slice(0, Math.min(2, ours))) if (id !== KNOWN.tavi && id !== KNOWN.bird && Math.abs(whereIs(a, id).y - p.y) < 2.5) step(g, id);
  }
}
/** Tavi, and anybody else with a name, beside you: they fight, they are hit, and they do not fall. */
export function beside(g: Sun, id: number, tag: string, x: number, z: number): Foe {
  let f = g.allies.find((o) => o.tag === tag);
  if (!f) {
    const p = P(g);
    g.army?.held.set(id, 1);
    f = spawn(g, "ally", p.x + x, p.z + z, { h: 0, y: g.y + 1.5, s: "idle", tag, man: id });
  }
  f.hp = 90;
  if (f.s === "broken" && f.a > 2.5) (f.s = "idle"), (f.a = 0), event(g, "whoosh", midOf(f), 0.3);
  return f;
}

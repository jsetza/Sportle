/**
 * SUNBOUND with friends: who is here, bringing them together, and getting the fallen back up.
 * One world, up to four bodies in it (see newFriend in sunboundstate.ts). The leader's campaign is
 * the one being played; everyone keeps the missions they finish.
 */
import { PARTY_MAX, forward, rightOf, type CrewView, type FriendView, type SunView } from "../shared/sunbound.ts";
import { TUNING as C } from "../shared/sunbound.ts";
import { collide, ground, goneFrom } from "../shared/sunboundworld.ts";
import { rise } from "./sunboundfight.ts";
import { event, foeAlive, gapTo, leadOf, newFriend, say, standing, together, type Sun } from "./sunboundstate.ts";

/** A name fit to show other people: letters, digits and a few marks, never markup or control codes. */
export const cleanName = (v: unknown) =>
  (typeof v === "string" ? v : "").normalize("NFC").replace(/[^\p{L}\p{M}\p{N} ._'’-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 16);
/** No picture asked for in this long: their screen is gone. */
export const GONE = 4000;

export function joinParty(g: Sun, id: string, name: unknown, save: unknown, now = Date.now()): Sun {
  if (!g.open) throw Error("This game isn’t open to friends. Ask the host to choose Play with friends.");
  if (g.party.length >= PARTY_MAX) throw Error("This party is full");
  const said = cleanName(name) || "Blade";
  let n = said;
  for (let i = 2; g.party.some((p) => p.name.toLowerCase() === n.toLowerCase()); i++) n = said.slice(0, 13) + " " + i;
  const p = newFriend(g, id, n, save);
  p.viewed = leadOf(g).viewed = now;
  if (g.phase === "play") {
    say(g, n + " has joined you.", 3);
    gather(g, p);
  }
  return p;
}
export function leaveParty(g: Sun, id: string) {
  const lead = leadOf(g),
    p = lead.party.find((q) => q.id === id);
  if (!p || p === lead) return;
  // In place: every friend's object looks at this same list.
  lead.party.splice(lead.party.indexOf(p), 1);
  for (const f of lead.foes) if (f.prey === p.seat) f.prey = 0;
  if (lead.phase === "play") {
    say(lead, p.name + " has left.", 3);
    if (!standing(lead).length) rise(lead, 45);
  }
}
/** Bring friends to the leader's side: all of them, or one. */
export function gather(g: Sun, only?: Sun) {
  const lead = leadOf(g),
    f = forward(lead.yaw),
    r = rightOf(lead.yaw);
  for (const p of lead.party) {
    if (p === lead || (only && p !== only)) continue;
    const [sx, sb] = [[0, 0], [1.3, 0.7], [-1.3, 0.7], [0, 1.9]][p.seat] ?? [0, 1.9];
    const at = { x: lead.x + r[0] * sx - f[0] * sb, z: lead.z + r[2] * sx - f[2] * sb };
    collide(at, lead.y, C.radius, goneFrom(lead));
    const y = ground(at.x, at.z, lead.y + 0.3);
    // Beside a drop or behind a wall is worse than standing close.
    const bad = lead.mode === "walk" && lead.floor && Math.abs(y - lead.y) > 0.9;
    p.x = bad ? lead.x : at.x;
    p.z = bad ? lead.z : at.z;
    p.y = bad || lead.mode === "fall" ? lead.y : lead.mode === "still" && Math.abs(y - lead.y) > 0.9 ? lead.y : y;
    p.vx = p.vy = p.vz = 0;
    p.yaw = lead.yaw;
    p.pitch = lead.pitch;
    p.floor = true;
    p.dodge = null;
  }
}
/** Who has stopped looking, and who is back on their feet. Runs once a tick, only with friends. */
export function minded(g: Sun, now: number) {
  for (const p of g.party) {
    const was = p.away;
    p.away = now - p.viewed > GONE;
    if (was && !p.away && p !== g && gapTo(g, p) > 30) gather(g, p);
  }
  // The leader's screen runs the campaign: without it, everyone waits.
  if (g.away && g.phase === "play" && !g.paused) g.paused = true;
}
/** Two friends can't stand in the same spot: they ease each other aside, never through a wall. */
export function apart(g: Sun, dt: number) {
  if (g.mode !== "walk") return;
  for (const [i, a] of g.party.entries())
    for (const b of g.party.slice(i + 1)) {
      if (a.down || b.down || a.away || b.away || a.dodge || b.dodge || Math.abs(a.y - b.y) > 1.5) continue;
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (d >= ROOM) continue;
      const h = d > 0.02 ? Math.atan2(b.z - a.z, b.x - a.x) : a.seat * 2.4 + b.seat,
        k = Math.min(1, dt * 7) * (ROOM - d) * 0.5;
      for (const [p, s] of [[a, -1], [b, 1]] as const) {
        const at = { x: p.x + Math.cos(h) * k * s, z: p.z + Math.sin(h) * k * s };
        collide(at, p.y, C.radius, goneFrom(g));
        // Not off a ledge either.
        if (p.floor && ground(at.x, at.z, p.y) < p.y - 0.5) continue;
        p.x = at.x;
        p.z = at.z;
      }
    }
}
const ROOM = 1.2;
export function recover(g: Sun) {
  if (g.phase !== "play") return;
  const hot = g.foes.some((f) => foeAlive(f) && f.seen && f.k !== "dummy" && f.k !== "partner");
  for (const p of g.party) if (p.down && !hot && p.down > 5) rise(p, 40);
}
/** Friends on the ground that this one could lift. */
export const fallen = (g: Sun) => (together(g) ? g.party.filter((p) => p !== g && p.down > 0.8 && Math.abs(p.y - g.y) < 2) : []);
export function lift(g: Sun, p: Sun) {
  rise(p, 45);
  if (!g.swing && !g.dodge) g.pose = { k: "lift", t: 0, at: g.time };
  g.props.lifted = (g.props.lifted ?? 0) + 1;
  event(g, "pickup", [p.x, p.y + 1, p.z], 1, "ally");
}

const r2 = (v: number) => Math.round(v * 100) / 100,
  r3 = (v: number) => Math.round(v * 1000) / 1000;
export const phoneState = (g: Sun, now: number): CrewView["phone"] => (!g.phoneSeen ? "none" : now - g.phone.seen > C.timeout ? "away" : g.phone.ready ? "ready" : "setup");
export const crewOf = (g: Sun, now: number): CrewView[] => g.party.map((p) => ({ seat: p.seat, n: p.name, phone: phoneState(p, now), away: p.away, ...(g.soon ? { set: p.ready === g.soon } : {}) }));
export const poseOf = (g: Sun): SunView["pose"] => (g.pose ? { k: g.pose.k, t: r2(g.pose.t) } : null);
export const dodgeOf = (g: Sun): SunView["dodge"] => (g.dodge ? { k: g.dodge.k, f: r3(Math.min(1, g.dodge.t / g.dodge.dur)), x: r3(g.dodge.x), z: r3(g.dodge.z), clean: g.dodge.clean && g.evade > 0 } : null);
export const friendsOf = (g: Sun): FriendView[] =>
  g.party.filter((p) => p !== g).map((p) => ({
    seat: p.seat, n: p.name, x: r3(p.x), y: r3(p.y), z: r3(p.z), yaw: r3(p.yaw), pitch: r3(p.pitch), bq: p.bq.map(r3) as FriendView["bq"], bp: p.bp.map(r3) as FriendView["bp"], speed: r2(Math.hypot(p.vx, p.vz)),
    pose: poseOf(p), iai: r2(p.iai), hp: Math.round(p.hp), guard: p.guard, drawn: p.drawn, two: !p.cinema, down: r2(p.down), away: p.away, blade: p.save.blade ?? "star",
    arm: p.kit.arm, aim: r2(p.kit.aim), off: [r3(p.kit.off[0]), r3(p.kit.off[1])],
    sw: p.swing ? { id: p.swing.id, f: r3(p.swing.t / p.swing.dur), dx: r3(p.swing.dx), dy: r3(p.swing.dy), k: p.swing.k, p: r2(p.swing.p), c: p.swing.charged >= 1, s: p.swing.style } : null, dodge: dodgeOf(p),
    sled: p.sled ? { h: r3(p.sled.h), pit: r3(p.sled.pit), rol: r3(p.sled.rol), sp: r2(p.sled.sp), gate: p.sled.gate, of: p.sled.of, left: r2(p.sled.left), drift: r2(p.sled.drift), air: p.sled.air, boost: r2(p.sled.boost), hull: r2(p.sled.hull) } : null,
  }));

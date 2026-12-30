/**
 * SUNBOUND: opening doors. Where they are and what their buttons say is one shared table
 * (src/shared/sunbounddoors.ts); this offers the button of each door that is still shut to whoever
 * is beside it, and opens it when they press. Anybody in the party can; the door is everybody's.
 */
import { doorsOf, type Door } from "../shared/sunbounddoors.ts";
import { event, foeAlive, gapTo, say, type Sun } from "./sunboundstate.ts";

/** Somebody near enough to be cut: a click is for them, and only the Act key is for the door. */
const beset = (g: Sun) => g.foes.some((f) => foeAlive(f) && f.seen && f.k !== "dummy" && gapTo(g, f) < 5.5);
export function openDoor(g: Sun, d: Door, how = "door") {
  if (g.props[d.id]) return;
  g.props[d.id] = 1;
  event(g, "lever", [d.x, d.y, d.z], 1, how);
}
/** The buttons in reach of a stage: every door in it that is shut, or only those named. `why`: said instead of opening, when it cannot yet. */
export const doorButtons = (g: Sun, only?: (d: Door) => boolean, why?: (d: Door) => string, then?: (d: Door) => void) =>
  doorsOf(g.mission, g.stage).filter((d) => !g.props[d.id] && (!only || only(d))).map((d) => ({
    x: d.sx, y: d.y, z: d.sz, t: d.t, r: d.r, door: !beset(g),
    go: () => {
      const no = why?.(d);
      if (no) return say(g, no, 3);
      openDoor(g, d);
      then?.(d);
    },
  }));
/** Point the mission at the nearest door still shut (or the first of those named). False when there is none. */
export function aimDoor(g: Sun, n = "", only: (d: Door) => boolean = () => true) {
  const d = doorsOf(g.mission, g.stage).filter((q) => !g.props[q.id] && only(q)).sort((a, b) => gapTo(g, { x: a.sx, z: a.sz }) - gapTo(g, { x: b.sx, z: b.sz }))[0];
  if (d) Object.assign(g.goal!, { x: d.sx, z: d.sz, n });
  return !!d;
}

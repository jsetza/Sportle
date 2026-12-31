/**
 * SUNBOUND: every door somebody opens, and the lit button that opens it. One table for all of it:
 * the server offers the button and opens the door (sunbounddoors.ts there), the guide leads to it,
 * and the pictures put a glowing plate where it is. A door opens when somebody presses Act beside
 * it, or clicks when there is nobody near enough to be cut instead. Never by a cut.
 */
import { SEVEN } from "./sunboundshore.ts";
import { DOORS, LANDING, STEPS, WINCHES } from "./sunboundplaces.ts";
import { VAULT } from "./sunboundspire.ts";
import { TOLL, TOLL_CELLS, standOf } from "./sunboundworld.ts";

/** What a door's button says of itself: which stage it belongs to, the prop it sets, and where it is in the world. `h`: which way it faces (0 is north, clockwise). */
export type Door = { id: string; at: string; t: string; x: number; y: number; z: number; h: number; /** Where to stand, and how near. */ sx: number; sz: number; r: number; /** A door the place's own picture lacks: its middle, width and height, in the same wall as the button. */ leaf?: readonly [number, number, number] };
type Own = Omit<Door, "sx" | "sz" | "r"> & { r?: number; /** How far in front of it to stand. */ off?: number };
const door = ({ r = 2.6, off = 1.1, ...d }: Own): Door => ({ ...d, r, sx: d.x + Math.sin(d.h) * off, sz: d.z - Math.cos(d.h) * off });
/** The same in a later place's own numbers. */
const inside = (m: string, d: Own) => { const p = standOf(m)!; return door({ ...d, ...(d.leaf ? { leaf: [d.leaf[0] + p.x, d.leaf[1], d.leaf[2]] as const } : {}), x: d.x + p.x, y: d.y + p.gy, z: d.z + p.z }); };
const S = Math.PI, W = -Math.PI / 2;
export const DOORWAYS: readonly Door[] = [
  ...TOLL_CELLS.map((c) => door({ id: c.id, at: "shadow.cells", t: "Open the cell", x: c.x - 0.3, y: TOLL.y + 1.35, z: c.z + 1.1, h: W, off: 0.9 })),
  inside("sleeping", { id: "wayout", at: "sleeping.stair", t: "Open the door", x: LANDING.door.x + 1.75, y: LANDING.y + 1.35, z: LANDING.door.z - 0.92, h: S, leaf: [LANDING.door.x, 2.3, 3.2] }),
  ...WINCHES.map((w) => inside("siege", { id: w.id, at: "siege.winches", t: "Release the gate chain", x: w.x, y: 1.35, z: w.z + 0.95, h: S })),
  inside("furnace", { id: "kdoor", at: "furnace.bellows", t: "Open the pit door", x: 1.7, y: 1.35, z: -32.3, h: S }),
  inside("descent", { id: "palace", at: "descent.threshold", t: "Open the palace door", x: STEPS.x + 2.75, y: 1.35, z: STEPS.door, h: S, leaf: [STEPS.x, 4.2, 6.2] }),
  ...DOORS.map((d, i) => inside("sovereign", { id: d.id, at: "sovereign.seals", t: "Open the " + ["outer", "second", "last"][i] + " door", x: 1.7, y: 1.35, z: d.z + 0.48, h: S })),
  inside("r_drop", { id: "hatch", at: "r_drop.exit", t: "Open the hatch", x: 2.3, y: SEVEN.deck + 1.3, z: SEVEN.hatch.z - 2, h: W, off: 0.8 }),
  inside("r_shore", { id: "blastdoor", at: "r_shore.spirefall", t: "Open the blast doors", x: VAULT.x + VAULT.w / 2 - VAULT.t - 0.05, y: 5.35, z: VAULT.door.z - VAULT.door.w / 2 - 0.5, h: W }),
];
/** The doors of one stage, shut or open. */
export const doorsOf = (mission: string, stage: string) => DOORWAYS.filter((d) => d.at === mission + "." + stage);

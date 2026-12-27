/**
 * A model by its name, as plain numbers: "temple", "person:ren", "rock:3". Building one can take
 * longer than a frame, so sunboundworks.ts does it away from the page. No DOM and no WebGL.
 */
import * as BODIES from "./sunboundmesh.ts";
import * as FORTS from "./sunboundforts.ts";
import * as GUNS from "./sunboundgunmesh.ts";
import * as FIELDS from "./sunboundfieldmesh.ts";
import { sahrakai } from "./sunboundworm.ts";
import { shade } from "./sunboundshade.ts";
import * as PLACED from "./sunboundplacesmesh.ts";
import * as LIVED from "./sunboundlivesmesh.ts";
import * as ORRIS from "./sunboundorrismesh.ts";
import * as ON_QUAY from "./sunboundquaymesh.ts";
import * as IN_ARCHIVE from "./sunboundarchivemesh.ts";
import * as AFTER from "./sunboundaftermesh.ts";
import * as AGAIN from "./sunboundagainmesh.ts";
Object.assign(BODIES.STYLES, ORRIS.ORRIS_STYLES);
const M = { ...BODIES, ...FORTS, ...GUNS, ...FIELDS, ...PLACED, ...LIVED, ...ORRIS, ...ON_QUAY, ...IN_ARCHIVE, ...AGAIN, ...AFTER, sahrakai };
const make = M as unknown as Record<string, (a?: unknown) => Float32Array>;
function made(name: string): Float32Array {
  const [k, v, w] = name.split(":");
  return k === "person" ? M.person(w === "bare" ? { ...M.STYLES[v as keyof typeof M.STYLES], weapon: "away" } : M.STYLES[v as keyof typeof M.STYLES]) : k === "arm" ? M.arm(v === "r" ? 1 : -1) : k === "rock" ? M.rock(Number(v)) : k === "slab" ? M.slab(Number(v)) : k === "katana" ? M.katana(v) : k === "place" ? M.placeMesh(v) : k === "name" ? M.nameStone(Number(v)) : k === "seal" ? M.sealDoor(Number(v)) : k === "supply" ? (v === "glass" ? M.glassSupply() : M.supply(v)) : v === undefined ? make[k]() : make[k](Number(v));
}
/** What stands on the sand, so the ground closes in its foot; and what is big and flat enough to divide. */
const STANDS = /^(wreck|engine|wing|pod|gateway|colossus|stoneHand|temple|yard|thalStones|toll|fortress|city|sael|carcass|rock|slab|standingStone|tent|crates|well|line|lineWeak|pylon|sunTower|mirrors|greatMirror|burntWagon|place|cell|cables|cockpit|jar|jug|drum|supply|cart|stool|bench|oven|halfHouse|cupTable|waterBowl|teachRail)$/;
export function makeModel(name: string): Float32Array {
  const [k] = name.split(":");
  // The Sahrakai says for itself how closed in it is.
  if (k === "sahrakai") return made(name);
  const foot = STANDS.test(k);
  return shade(made(name), { foot, cut: foot || k === "warship" || k === "lander" });
}
export const STYLES = Object.keys(M.STYLES);

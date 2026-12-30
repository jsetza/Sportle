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
import * as FLEET from "./sunboundfleetmesh.ts";
import * as SHORE from "./sunboundshoremesh.ts";
import * as SPIRED from "./sunboundspiremesh.ts";
import * as BARRAGE from "./sunboundbarragemesh.ts";
import * as BLASTED from "./sunboundblastmesh.ts";
import * as CAPITAL from "./sunboundcitymesh.ts";
import * as RANKS from "./sunboundrankmesh.ts";
import * as ORRIS from "./sunboundorrismesh.ts";
import * as ON_QUAY from "./sunboundquaymesh.ts";
import * as IN_ARCHIVE from "./sunboundarchivemesh.ts";
import * as AFTER from "./sunboundaftermesh.ts";
import * as AGAIN from "./sunboundagainmesh.ts";
Object.assign(BODIES.STYLES, ORRIS.ORRIS_STYLES, RANKS.WAR_STYLES);
const M = { ...BODIES, ...FORTS, ...GUNS, ...FIELDS, ...PLACED, ...LIVED, ...ORRIS, ...ON_QUAY, ...IN_ARCHIVE, ...AGAIN, ...AFTER, ...FLEET, ...SHORE, ...SPIRED, ...BARRAGE, ...BLASTED, ...CAPITAL, ...RANKS, sahrakai };
const make = M as unknown as Record<string, (a?: unknown) => Float32Array>;
/** Those whose second name is a word, or is read as one. */
const WORDS = new Set(["doorleaf", "beachwall", "icblade", "brakevane", "heronleaf", "hull", "cabinlight", "hatchcatch", "wreckage", "slunghull", "rank", "dot", "standard", "valech"]);
function made(name: string): Float32Array {
  if (name.startsWith("mid:")) return BODIES.coarsely(() => made(name.slice(4)));
  const [k, v, w] = name.split(":");
  return k === "person" ? M.person(w === "bare" ? { ...M.STYLES[v as keyof typeof M.STYLES], weapon: "away" } : M.STYLES[v as keyof typeof M.STYLES]) : k === "arm" ? M.arm(v === "r" ? 1 : -1) : k === "rock" ? M.rock(Number(v)) : k === "slab" ? M.slab(Number(v)) : k === "katana" ? M.katana(v) : k === "place" ? M.placeMesh(v) : k === "name" ? M.nameStone(Number(v)) : k === "seal" ? M.sealDoor(Number(v)) : k === "supply" ? (v === "glass" ? M.glassSupply() : M.supply(v)) : k === "trooper" ? M.trooper(v, w === "bare") : v === undefined ? make[k]() : make[k](WORDS.has(k) ? v : Number(v));
}
/** What stands on the sand, so the ground closes in its foot; and what is big and flat enough to divide. */
const STANDS = /^(wreck|engine|wing|pod|gateway|colossus|stoneHand|temple|yard|thalStones|toll|fortress|city|sael|carcass|rock|slab|standingStone|tent|crates|well|line|lineWeak|pylon|sunTower|mirrors|greatMirror|burntWagon|place|cell|cables|cockpit|jar|jug|drum|supply|cart|stool|bench|oven|halfHouse|cupTable|waterBowl|teachRail)$/;
/** Whole countries, and lights: nothing stands close enough over them to be worth working out. */
const OPEN = new Set(["blasthole", "pock", "melt", "shoreland", "farshore", "crater", "farsea", "highorris", "liftfire", "streak", "pip", "siegecells", "lipsheet", "holdring", "trimframe", "dot", "cabinlight", "columnband", "warnring"]);
export function makeModel(name: string): Float32Array {
  const [k] = name.split(":");
  // The Sahrakai says for itself how closed in it is.
  if (k === "sahrakai" || OPEN.has(k)) return made(name);
  const foot = STANDS.test(k);
  return shade(made(name), { foot, cut: foot || k === "warship" || k === "lander" });
}
export const STYLES = Object.keys(M.STYLES);

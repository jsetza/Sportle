/**
 * A model by its name, as plain numbers: "temple", "person:ren", "rock:3". Building one can take
 * longer than a frame, so sunboundworks.ts does it away from the page. No DOM and no WebGL.
 */
import * as BODIES from "./sunboundmesh.ts";
import * as FORTS from "./sunboundforts.ts";
import * as GUNS from "./sunboundgunmesh.ts";
import * as FIELDS from "./sunboundfieldmesh.ts";
import * as PLACED from "./sunboundplacesmesh.ts";
const M = { ...BODIES, ...FORTS, ...GUNS, ...FIELDS, ...PLACED };
const make = M as unknown as Record<string, (a?: unknown) => Float32Array>;
export function makeModel(name: string): Float32Array {
  const [k, v, w] = name.split(":");
  return k === "person" ? M.person(w === "bare" ? { ...M.STYLES[v as keyof typeof M.STYLES], weapon: "away" } : M.STYLES[v as keyof typeof M.STYLES]) : k === "arm" ? M.arm(v === "r" ? 1 : -1) : k === "rock" ? M.rock(Number(v)) : k === "slab" ? M.slab(Number(v)) : k === "katana" ? M.katana(v) : k === "place" ? M.placeMesh(v) : k === "name" ? M.nameStone(Number(v)) : k === "seal" ? M.sealDoor(Number(v)) : k === "supply" ? (v === "glass" ? M.glassSupply() : M.supply(v)) : make[k]();
}
export const STYLES = Object.keys(M.STYLES);

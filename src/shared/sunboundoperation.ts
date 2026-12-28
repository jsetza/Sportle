/**
 * SUNBOUND, Reenacted: what a run remembers of the assault on Orris, small enough to live in a
 * save. Which ships came through, whose port it is, what became of each army, how many cities
 * have answered. The battle itself is worked out again from the seed and, while the operation is
 * still going on, from the roll: one of five fates for each of two thousand people.
 */
import { EXTRA, FELLED, RAZED, ledgerOf, surviving, tally, type HullState, type Ledger } from "./sunboundfleet.ts";
import { ARMY, readRoll, type Count } from "./sunboundarmy.ts";
import { SPIRE_MOST } from "./sunboundspire.ts";

export type Operation = {
  /** The battle's seed. */
  s: number;
  /** Twelve: 1 flying, 2 on the ground. Siege ships lost to the harbour guns. A scraped canopy. */
  t: 0 | 1 | 2; x: number; c: 0 | 1;
  /** The port, in the order it was taken: "yb", "by", one of them, or neither yet. */
  p: "" | "y" | "b" | "yb" | "by";
  /** Cities that have answered (0–6), and whether the planet is the Free Companies'. */
  n: number; o: 0 | 1;
  /** Both armies when they were last counted: fit, wounded, captured, withdrawn, lost, theirs after ours. */
  a?: number[];
  /** Stormspire, while it is being fought: one whole number, read by `readSpire`. */
  k?: number;
  /** How many of the siege line it brought down before it fell. */
  f?: number;
  /** How many of the landing it had burnt before that: transports on the sand and interceptors over it. */
  z?: number;
  /** Everybody's fate, only while it is still being decided. */
  r?: string;
};
export const newOperation = (seed: number): Operation => ({ s: seed >>> 0, t: 0, x: 0, c: 0, p: "", n: 0, o: 0 });
const whole = (v: unknown, hi: number) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= hi ? v : null);
const PORTS = ["", "y", "b", "yb", "by"] as const;
/** From a save. Anything that could not have happened, and the whole of it is dropped. */
export function readOperation(raw: unknown): Operation | null {
  if (!raw || typeof raw !== "object") return null;
  const q = raw as Record<string, unknown>, s = whole(q.s, 0xffffffff), t = whole(q.t, 2), x = whole(q.x, EXTRA.length), c = whole(q.c, 1), n = whole(q.n, 6), o = whole(q.o, 1);
  if (s === null || t === null || x === null || c === null || n === null || o === null || !PORTS.includes(q.p as "")) return null;
  if (o && (n < 6 || (q.p as string).length < 2)) return null;
  const out: Operation = { s, t: t as 0, x, c: c as 0, p: q.p as "", n, o: o as 0 };
  const k = whole(q.k, SPIRE_MOST);
  if (k) out.k = k;
  const f = whole(q.f, FELLED.length);
  if (f) out.f = f;
  const z = whole(q.z, RAZED.length);
  if (z) out.z = z;
  if (Array.isArray(q.a) && q.a.length === 10 && q.a.every((v) => whole(v, ARMY.side) !== null)) {
    const a = q.a as number[], sum = (i: number) => a.slice(i, i + 5).reduce((m, v) => m + v, 0);
    if (sum(0) === ARMY.side && sum(5) === ARMY.side) out.a = [...a];
  }
  if (typeof q.r === "string" && readRoll(q.r, new Uint8Array(ARMY.all))) out.r = q.r;
  return out;
}
export const counted = ([a, b]: readonly [Count, Count]) => [a, b].flatMap((c) => [c.fit, c.wounded, c.captured, c.withdrawn, c.lost]);
/** The ships, once the flight is over. */
export const ledgerIn = (o: Operation): Ledger => ({ ...ledgerOf({ twelve: o.t || 1, passes: o.x, felled: o.f ?? 0, razed: o.z ?? 0 }), free: 999 });
export const shipsLeft = (o: Operation) => surviving(ledgerIn(o));
export const shipTally = (o: Operation): Record<HullState, number> => tally(ledgerIn(o), 999);

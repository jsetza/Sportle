/**
 * SUNBOUND, Reenacted: the three places after the throne. The Tomorrow Market on its shaded cliff,
 * the repair dock over the dark side of Veyra, and the ground Orris comes down on. Measured from
 * the middle of each place (x east, z south, y up), like sunboundorris.ts.
 */
import { clamp, smooth } from "./sunbound.ts";
import { box, deck, place, post, type PBox, type PFloor, type PPost, type Place } from "./sunboundplacekit.ts";

// ——— the Tomorrow Market ———
export const MARKET = {
  low: -5, roof: -1.6,
  press: { x: 0, z: 43 },
  /** The three stalls the same mark is followed through: where a slip is taken, and which way its counter faces. */
  stalls: [{ id: "slip0", x: -9.4, z: 33 }, { id: "slip1", x: 9.4, z: 25 }, { id: "slip2", x: -9.4, z: 17 }],
  /** Two shades on wheels, stood in the one lane wide enough for a cart; each rolls to its own side. */
  shades: [{ id: "shade0", x: 0, z: -9, to: -6.4 }, { id: "shade1", x: 0, z: -21, to: 6.4 }],
  weight: { x: 18, z: -30.4 }, ramp: { x: 18, z: 1.4 },
  gate: { x: 0, z: -36 }, cart: { z0: -2.6, z1: -44 },
  meter: { x: 0, z: -53.4 }, dials: [{ x: -3, z: -52 }, { x: 3, z: -52 }], plate: { x: 0, z: -51.6 },
  foreman: { x: -5.6, z: -50.4 }, booth: { x: 9.6, z: -46 }, printer: { x: 12.8, z: -48.6 },
} as const;
/** Where the two dials start, and where the raised ticks meet. */
export const DIALS = { start: [4, 1], meet: [1, 3], stops: 5 } as const;
const rail = (x: number, z: number, w: number, d: number, y = 0): PBox => box(x, z, w, d, 1.1, { y, k: "none" });
const wall = (x: number, z: number, w: number, d: number, h: number, y = 0, id?: string): PBox => box(x, z, w, d, h, { y, k: "none", id });
const L = MARKET.low;
const market = place("market", 22000, -14000, 0, 1, {
  up: 1200, hw: 24, hd: 64,
  boxes: [
    // The upper street: the cliff on one side, a parapet and a long way down on the other.
    wall(-16.2, 28, 0.4, 36, 7), rail(16.2, 28, 0.3, 36), wall(0, 46.2, 32.8, 0.4, 7), rail(-9.6, 9.8, 13.2, 0.3), rail(9.6, 9.8, 13.2, 0.3), wall(-3.2, 5.8, 0.3, 7.6, 4.6, L), wall(3.2, 5.8, 0.3, 7.6, 4.6, L),
    ...MARKET.stalls.map((s) => wall(s.x + Math.sign(s.x) * 2, s.z, 1.1, 4.6, 1.05)), wall(0, 44.4, 5, 1.6, 1.3),
    // The yard under it, and the lane down the middle of the stalls.
    wall(-22.2, -17, 0.4, 38, 9, L), rail(22.2, -17, 0.3, 38, L), wall(-12.6, 2.2, 19, 0.4, 5, L), wall(9.4, 2.2, 12.6, 0.4, 5, L), wall(-12.6, -36.2, 19, 0.5, 5, L), wall(12.6, -36.2, 19, 0.5, 5, L),
    wall(0, -36.2, 6.2, 0.4, 3.4, L, "wellgate"),
    ...MARKET.shades.map((s) => wall(s.x, s.z, 5.4, 0.7, 2.4, L, s.id)),
    ...[-9, -21].flatMap((z) => [wall(-10.8, z, 4.2, 5, 2.6, L), wall(9.6, z, 3.4, 5, 2.6, L)]),
    // The roofs the weight hangs from, and the ramp up to them.
    wall(18, -21, 5, 24, 3.2, L), rail(15.4, -4, 0.2, 9.6, L), rail(20.6, -4, 0.2, 9.6, L), rail(20.6, -21, 0.2, 24, MARKET.roof), rail(18, -33.1, 5, 0.2, MARKET.roof),
    // The well court.
    wall(-18.2, -49, 0.4, 26, 8, L), wall(18.2, -49, 0.4, 26, 8, L), wall(0, -62.2, 36.8, 0.4, 10, L), wall(0, MARKET.meter.z - 1, 4.4, 1.6, 1.1, L), wall(12.8, -49.6, 3.4, 1.6, 1.1, L),
  ],
  floors: [
    deck(0, 28, 32.4, 36.4, 0, "none"), deck(0, 5.9, 6.2, 8, L, "none", 0), deck(0, -17, 44.4, 38.4, L, "none"), deck(0, -49, 36.4, 26, L, "none"),
    deck(18, -4, 5, 10.2, MARKET.roof, "none", L), deck(18, -21, 5, 24.2, MARKET.roof, "none"),
  ],
  posts: [...MARKET.dials.map((d) => post(d.x, d.z - 0.5, 0.42, 1.2, "wood")), post(MARKET.booth.x, MARKET.booth.z - 0.9, 0.3, 2.4, "wood")],
});
/** How far the cart has come and where that puts it. */
export const cartAt = (k: number) => MARKET.cart.z0 + (MARKET.cart.z1 - MARKET.cart.z0) * k;
/** The draught in the shaft, -1..1: down the street, and back up it whenever a carrier goes by. */
export function draught(t: number) {
  const c = t % 34;
  return 1 - 2 * smooth(24, 25.4, c) * (1 - smooth(30, 32, c));
}

// ——— the repair dock ———
export const DOCK = {
  /** Four things to stand on, each a leap from the last: middle, and how wide and deep. */
  pads: [{ x: 0, z: 43, w: 12, d: 12 }, { x: 0, z: 25, w: 10, d: 10 }, { x: 7, z: 9, w: 10, d: 10 }, { x: 0, z: -18.5, w: 28, d: 31 }],
  /** The wall that isn't there, looking east, and where the tow hangs outside it. */
  bay: { x: 11.4, z: -12 }, hulk: { x: 60, y: 4, z: -12 },
  prompts: [{ id: "flight", x: -3.4, z: -25.6 }, { id: "glove", x: 0, z: -25.6 }, { id: "taps", x: 3.4, z: -25.6 }],
  speaker: { x: 0, z: -29.4 }, plate: { x: 0, z: -26.2 },
  /** Where the pulses come from, the three receivers with nobody on the end of them, and the breaker behind its screen. */
  horn: { x: 0, z: -30, y: 2.4 }, dead: [{ x: -9, z: -20.4 }, { x: 9.6, z: -23 }, { x: -6.4, z: -9 }], breaker: { x: -12, z: -31 }, stand: { x: 0, z: -18 },
} as const;
const dock = place("dock", 24000, -14000, 0, 1, {
  up: 1200, hw: 16, hd: 50,
  boxes: [
    wall(-14.1, -18.5, 0.4, 31, 5), wall(0, -34.1, 28.4, 0.4, 5), wall(14.1, -28, 0.4, 12, 5), wall(14.1, -5.6, 0.4, 5.2, 5), rail(14, -12.2, 0.2, 8),
    wall(0, -27.4, 9.4, 1.2, 1.1), wall(-9.4, -29.6, 0.3, 8.6, 2.6),
  ],
  floors: DOCK.pads.map((p) => deck(p.x, p.z, p.w, p.d, 0, "none")),
  posts: DOCK.dead.map((d) => post(d.x, d.z, 0.4, 1.9, "wood")),
});
export const padAt = (x: number, z: number) => DOCK.pads.findIndex((p) => Math.abs(x - p.x) <= p.w / 2 + 0.3 && Math.abs(z - p.z) <= p.d / 2 + 0.3);
/** Seconds a pulse takes to cross the cabin. */
export const PULSE = { warn: 1.5, fly: 0.75, gap: 2.6 } as const;

// ——— where Orris comes down ———
/** North of the quay's own numbers: the valley floor is another part of the same place, and only one of the two is ever drawn. */
export const LAND = {
  z: -140, winch: { x: 0, z: -122 }, tavi: { x: -4.6, z: -127 },
  /** Things the landed city asks of whoever is walking in it. Where each is depends on the ending. */
  bells: [{ id: "berth0", x: -16, z: -139 }, { id: "berth1", x: 0, z: -144 }, { id: "berth2", x: 16, z: -139 }],
  bridge: { x: 0, z0: -158, z1: -176 }, far: { x: 0, z: -184 }, map: { x: 0, z: -140 }, crews: { x: 0, z: -142 }, receiver: { x: 6, z: -146 }, home: { x: -10, z: -152 },
} as const;
/** What the quay's place gains: the valley floor, a gap in it, and the residents' own footbridge. */
export const LAND_FLOORS: PFloor[] = [deck(0, -136, 60, 44, 0, "none"), deck(0, -167, 3.4, 18.4, 0, "none"), deck(0, -187, 60, 22, 0, "none")];
export const LAND_BOXES: PBox[] = [
  wall(-30, -148, 0.4, 100, 3), wall(30, -148, 0.4, 100, 3), wall(0, -114, 60, 0.4, 3), wall(0, -198, 60, 0.4, 3), wall(LAND.winch.x, LAND.winch.z - 1.6, 2.6, 1.2, 1.1),
  rail(-1.8, -167, 0.2, 18), rail(1.8, -167, 0.2, 18), rail(-16, -157.8, 28, 0.2), rail(16, -157.8, 28, 0.2), rail(-16, -176, 28, 0.2), rail(16, -176, 28, 0.2),
];
export const LAND_POSTS: PPost[] = [post(LAND.receiver.x, LAND.receiver.z - 1, 0.4, 2, "wood")];
/** What each district wants, where it is said, and what it admits. */
export const SITES = [
  { id: "site0", at: { x: -29, z: 6 }, y: 0, who: "LAUNDRY KEEPER", says: ["The south shelf. There's a wind there that would dry a sheet in an hour.", "It floods. One year in nine. I looked it up."] },
  { id: "site1", at: { x: 32, z: 2.4 }, y: 0, who: "MEDIC", says: ["By the old road. People could get to me without a rope.", "So could soldiers. I know."] },
  { id: "site2", at: { x: 2.3, z: -21.6 }, y: -6, who: "TAVI'S NIECE", says: ["The flat bit in the middle. There's room to run in a straight line.", "There's no shade. I counted. None."] },
] as const;
/** The two mechanical disconnects on the old receiver's line. */
export const LATCHES = [{ id: "latch0", x: -9.4, z: 27 }, { id: "latch1", x: 13.6, z: 16 }] as const;
/** The city over the valley: how high it still is, and how far it has gone from over the winch, t seconds after the fist. */
export const lowered = (t: number) => ({ up: 92 - 78 * smooth(2, 21, t), out: 150 * smooth(1, 17, t), shade: clamp(1 - smooth(10, 15, t), 0, 1) });

export const AFTER_PLACES: Place[] = [market, dock];

/**
 * SUNBOUND, Reenacted: the hundred ships that go to Orris, and Seven's flight among them.
 *
 * There are exactly a hundred hulls and they are all here from the first moment. Nothing about
 * them is sent ship by ship: where each one is follows from its number, the operation's clock
 * (`fly`, seconds of flight, kept by the server) and the few things that really happened to it.
 * A friend in another seat, a replay and a test all work out the same sky.
 *
 * Two frames: `deck` is the cabin, where people stand (the shore's own coordinates, Seven where she
 * comes to rest); `out` is the world outside. `sevenAt` is the way from one to the other, and it is
 * nothing at all once she is down. Pure functions and tables: no DOM, no server state.
 */
import { clamp, lerp, qaxis, qinv, qmul, qrot, smooth, viewRotation, type Q4, type V3 } from "./sunbound.ts";
import { CITY, SEVEN, landAt } from "./sunboundshore.ts";

export const FLEET = 100;
export type Role = "transport" | "interceptor" | "siege" | "command" | "courier";
export type Hull = { n: number; role: Role; flight: number; slot: number; /** What its flight is there to do. */ task: string };
export const HULL_STATES = ["flying", "landed", "grounded", "lost", "withdrawn"] as const;
export type HullState = (typeof HULL_STATES)[number];
const TASKS = [
  "Lead the landing on the customs beach", "Land behind the lead", "Circle until the harbour guns stop", "Land the east companies",
  "Clear the lane for Seven", "Screen the western flats", "Hold the high cloud", "Break the orbital lock", "Fire on the headlands", "Carry the orders",
];
export const roleOf = (n: number): Role => (n <= 40 ? "transport" : n <= 70 ? "interceptor" : n <= 90 ? "siege" : n < 100 ? "command" : "courier");
/** Ten flights of ten, in the order of their numbers. */
export const HULLS: readonly Hull[] = Array.from({ length: FLEET }, (_, i) => ({ n: i + 1, role: roleOf(i + 1), flight: Math.floor(i / 10), slot: i % 10, task: TASKS[Math.floor(i / 10)] }));
/** Ships somebody knows by name. */
export const NAMED = { seven: 7, three: 3, twelve: 12, forty: 40, dark: 74, heron: 100 } as const;
/** Metres from nose to tail. */
export const LENGTH: Record<Role, number> = { transport: 40, interceptor: 15, siege: 150, command: 92, courier: 27 };
/** Siege ships that pay for it when the harbour guns are left turning for another pass, in order. */
export const EXTRA = [78, 84] as const;
/** Siege ships Stormspire brings down, in order (sunboundbarrage.ts). */
export const FELLED = [73, 79, 76, 88] as const;
/** And before that, while the harbour is fought over: transports it burns where they stand on the sand, and interceptors it swats out of the air, in order (sunboundwrath.ts). */
export const RAZED = [8, 43, 6, 47, 9, 45, 5, 2] as const;

// ——— the operation's clock ———
/** Where each stage of the flight starts and where its clock waits until the thing it asks for is done (s). */
export const FLY = {
  contact: [0, 8], screen: [8, 25], breach: [25, 55], storm: [55, 95], guns: [95, 145], land: [145, 186],
} as const;
export type FlightStage = keyof typeof FLY;
/**
 * How fast that clock runs from the storm down: [clock, seconds of flight to a second]. Everything seen
 * and heard is told by the clock, so all of it stays together. Slower only where somebody is speaking
 * (Forty's last words, and the count) or can shoot (the drums are out of reach until 117), and where her feet meet the ground.
 */
const PACE: readonly (readonly [number, number])[] = [[55, 1], [57, 1.9], [75, 1.9], [77, 1], [89, 1], [91, 1.4], [95, 1.8], [98, 2.2], [113, 2.2], [118, 1.2], [145, 1.2]];
/** The last of it, with nothing left to do but hold on. */
const HOME: readonly (readonly [number, number])[] = [[145, 3.4], [165, 3.4], [179, 1.6], [186, 1.3]];
/** `ok`: what this stage asks for is done. */
export function paceAt(stage: FlightStage, fly: number, ok: boolean) {
  if (stage === "contact" || stage === "screen" || stage === "breach") return ok && FLY[stage][1] - fly > 5 ? 2.6 : 1;
  if (stage === "guns" && ok) return 3.4;
  const list = stage === "land" ? HOME : PACE;
  let i = 0;
  while (i < list.length - 2 && list[i + 1][0] < fly) i++;
  return lerp(list[i][1], list[i + 1][1], clamp((fly - list[i][0]) / (list[i + 1][0] - list[i][0]), 0, 1));
}
export const isFlight = (stage: string): stage is FlightStage => Object.hasOwn(FLY, stage);
export const DOWN = FLY.land[1];
/** Forty stops answering this far into the flight, halfway through a word; her capsules are out six seconds later. */
/** Forty is hit; the count of her capsules begins; and the fifth light is seen, which nobody was sure of. */
export const FORTY = { hit: 80, clear: 85, last: 88.6 } as const;

type Props = Readonly<Record<string, number>>;
/** What the record of a run remembers of the ships. */
export type Ledger = { /** 0 not decided, 1 flying, 2 grounded. */ twelve: 0 | 1 | 2; forty: boolean; extra: number; /** Seconds since the first harbour gun stopped, which is what the third flight circles for; -1 while both turn. */ free: number; /** How many of `RAZED` are gone. */ razed?: number; /** How many Stormspire has brought down. */ felled: number };
/** From a mission's own numbers. `fly` past the end means the flight is over. */
export const ledgerOf = (p: Props, fly = 999, time = 0): Ledger => ({ twelve: (p.twelve ?? 0) as Ledger["twelve"], forty: fly >= FORTY.hit, extra: clamp(p.passes ?? 0, 0, EXTRA.length), razed: clamp(p.razed ?? 0, 0, RAZED.length), free: fly > DOWN ? 999 : p.freed ? Math.max(0, time - p.freed) : -1, felled: fly > DOWN ? clamp(p.felled ?? 0, 0, FELLED.length) : 0 });
/** How long the third flight takes from its circle to the shore (s). */
export const FREED = 15;
/** One state each, and only one. After the landing: transports are on the shore, the siege line has gone up again. */
export function hullState(n: number, l: Ledger, fly: number): HullState {
  if (n === NAMED.forty && l.forty) return "lost";
  const e = EXTRA.indexOf(n as (typeof EXTRA)[number]);
  if (e >= 0 && e < l.extra) return "lost";
  const f = FELLED.indexOf(n as (typeof FELLED)[number]);
  if (f >= 0 && f < l.felled) return "lost";
  const z = RAZED.indexOf(n as (typeof RAZED)[number]);
  if (z >= 0 && z < (l.razed ?? 0)) return "lost";
  if (n === NAMED.twelve && l.twelve === 2) return "grounded";
  const role = roleOf(n);
  if (role === "transport") return n === NAMED.twelve ? "flying" : (waits(n) ? l.free >= FREED : fly >= landTime(n)) ? "landed" : "flying";
  if (role === "siege") return fly > 150 ? "withdrawn" : "flying";
  return "flying";
}
/** The third flight of transports, which cannot come in under both guns. */
const waits = (n: number) => n > 20 && n <= 30;
export const statesOf = (l: Ledger, fly: number) => HULLS.map((h) => hullState(h.n, l, fly));
export function tally(l: Ledger, fly: number): Record<HullState, number> {
  const t: Record<HullState, number> = { flying: 0, landed: 0, grounded: 0, lost: 0, withdrawn: 0 };
  for (const s of statesOf(l, fly)) t[s]++;
  return t;
}
/** What the end of the war counts: a hundred less the ones that are gone. A grounded ship can be mended. */
export const surviving = (l: Ledger) => FLEET - tally(l, 999).lost;

// ——— a number that is always the same for the same ship ———
export const seeded = (a: number, b = 0) => {
  let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

// ——— Seven ———
export type Pose = { p: V3; q: Q4 };
/** The cloud base over the sea, and the top of the storm (m over the water). Above it is space, for our purposes. */
export const SKY = { base: 620, top: 5200, space: 21000 } as const;
/** Down through the weather and in over the water: [clock, east, up, south]. */
const DIVE: readonly (readonly [number, number, number, number])[] = [
  [55, 900, 21000, 9400], [66, 700, 11200, 8200], [78, 420, 5000, 6900], [90, 160, 1500, 5600], [97, 40, 640, 4700], [106, -120, 330, 3700], [118, 40, 250, 2650], [132, 90, 210, 1750], [145, 30, 150, 1020], [158, 0, 74, 480], [170, 0, 26, 236], [180, 0, 6, SEVEN.z + 4], [DOWN, 0, 0, SEVEN.z],
];
const curve = (list: readonly (readonly number[])[], t: number, k: number) => {
  const n = list.length - 1;
  if (t <= list[0][0]) return list[0][k];
  if (t >= list[n][0]) return list[n][k];
  let i = 0;
  while (list[i + 1][0] < t) i++;
  const a = list[Math.max(0, i - 1)], b = list[i], c = list[i + 1], d = list[Math.min(n, i + 2)],
    span = c[0] - b[0],
    u = (t - b[0]) / span,
    m0 = ((c[k] - a[k]) / Math.max(1e-6, c[0] - a[0])) * span,
    m1 = ((d[k] - b[k]) / Math.max(1e-6, d[0] - b[0])) * span,
    u2 = u * u,
    u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * b[k] + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * c[k] + (u3 - u2) * m1;
};
/**
 * How she turns while the clock waits for somebody (`wait`, seconds): a slow weave out in the
 * open, and a wide circle round the stacks in front of the guns. Comes back to nothing by itself.
 */
const weave = (stage: string, wait: number) => (stage === "guns" ? 0 : wait > 0 ? Math.sin(wait * 0.5) * smooth(0, 4, wait) : 0);
/** Seven in the world outside. `lean` is what the player's hands are doing to her (-1..1), `wait` how long the clock has been waiting, and `loose` how much of the waiting's own turns is left (it goes to nothing before she flies on). */
export function sevenAt(fly: number, stage = "", wait = 0, lean = 0, loose = 1): Pose {
  const x = curve(DIVE, fly, 1), y = curve(DIVE, fly, 2), z = curve(DIVE, fly, 3);
  // Space: her own small movements. She is the middle of the formation, so only which way she points matters.
  const bank = (t0: number, t1: number, k: number) => k * smooth(t0, t0 + 1.6, fly) * (1 - smooth(t1 - 1.8, t1, fly));
  let yaw = bank(8.4, 14.6, -0.24) + bank(27, 38, 0.13) + bank(100, 112, 0.1),
    pitch = lerp(0, -0.62, smooth(52, 60, fly)) * (1 - smooth(86, 97, fly)) - 0.1 * smooth(96, 102, fly) * (1 - smooth(150, 172, fly)),
    roll = bank(8.4, 14.6, -0.52) + bank(27, 38, 0.2) + bank(60, 66, 0.16) + bank(100, 112, 0.24) + bank(120, 130, -0.2);
  const w = weave(stage, wait) * loose;
  yaw += w * 0.05;
  roll += w * 0.09 - lean * 0.3 * (1 - smooth(168, 178, fly));
  const p: V3 = [x, y, z];
  if (stage === "guns" && wait > 0) {
    // Out round the stacks and back in to the same line: the same view of the drums comes round again.
    const a = (wait / 26) * Math.PI * 2, k = smooth(0, 3, wait) * loose;
    p[0] += Math.sin(a) * 190 * k;
    p[2] += (1 - Math.cos(a)) * 130 * k;
    yaw += -Math.sin(a) * 0.12 * k;
    roll += Math.sin(a) * 0.24 * k;
  }
  // The feet: one touches and sinks, she leans, comes level, and settles again.
  if (fly > 178) {
    const t = fly - 180;
    roll += (t > 0 ? 0.085 * Math.exp(-t * 0.9) * Math.sin(Math.min(t, 3.2) * 1.9) : 0) * (1 - smooth(4.6, 6, t));
    pitch += t > 0 ? 0.03 * Math.exp(-t * 1.2) * Math.sin(t * 2.6) * (1 - smooth(4.6, 6, t)) : 0;
  }
  if (fly >= DOWN) return { p: [0, 0, SEVEN.z], q: [0, 0, 0, 1] };
  return { p, q: qmul(viewRotation(yaw, pitch), qaxis([0, 0, 1], -roll)) };
}
/** High Orris's own frame: the same cabin, its deck level with the bridge. From the shore's to it. */
export const ALOFT = { y: -SEVEN.deck, z: CITY.dock.z + 8 - SEVEN.z } as const;
/** Up from the yard to the bridge: [clock, east, up, south], from where she locks on. The city climbs too: this is only what is between them. */
const RISE: readonly (readonly [number, number, number, number])[] = [[0, -68, -880, 1500], [5, -64, -850, 1440], [15, 90, -620, 1080], [26, 260, -330, 640], [38, 150, -120, 330], [50, 30, -16, 118], [58, 4, -1, 19], [64, 0, 0, 0]];
/** Where the climb's clock waits: for the lane to be clear, and for the bridge to be locked. */
export const CLIMBING = { escorts: 38, bridge: 58, on: 64 } as const;
export function climbAt(rise: number, wait = 0, lean = 0, loose = 1): Pose {
  if (rise >= CLIMBING.on) return { p: [0, 0, 0], q: [0, 0, 0, 1] };
  const p: V3 = [curve(RISE, rise, 1), curve(RISE, rise, 2), curve(RISE, rise, 3)], sway = weave("rise", wait) * loose,
    pitch = 0.34 * smooth(2, 9, rise) * (1 - smooth(30, 46, rise)), yaw = 0.16 * smooth(5, 14, rise) * (1 - smooth(20, 34, rise)) - 0.12 * smooth(26, 34, rise) * (1 - smooth(40, 52, rise)) + sway * 0.05;
  p[0] += sway * 5;
  return { p, q: qmul(viewRotation(yaw, pitch), qaxis([0, 0, 1], sway * 0.1 + lean * 0.16 * (1 - smooth(56, 63, rise)) - 0.2 * smooth(7, 14, rise) * (1 - smooth(20, 34, rise)))) };
}
export type Carried = Pose & { /** What she turns about, in the place's own numbers. */ hub: V3; city: boolean };
/** Seven as she is flying, or null while her deck is simply where it is. `p` is how far she is from where she comes to rest. */
export function carried(mission: string, stage: string, q: Readonly<Record<string, number>>): Carried | null {
  if (mission === "r_drop" && (q.fly ?? 0) < DOWN && stage !== "exit") {
    const s = sevenAt(q.fly ?? 0, stage, q.wait ?? 0, q.lean ?? 0, q.loose ?? 1);
    return { p: [s.p[0], s.p[1], s.p[2] - SEVEN.z], q: s.q, hub: HUB, city: false };
  }
  if (mission === "r_crown" && stage === "climb" && (q.rise ?? 0) < CLIMBING.on) return { ...climbAt(q.rise ?? 0, q.wait ?? 0, q.lean ?? 0, q.loose ?? 1), hub: [0, 0, HUB[2] + ALOFT.z], city: true };
  // A year on: up between the ships that are coming home and the ones that are waiting to be told.
  if (mission === "r_line" && stage === "descent" && (q.aloft ?? 0) > 0) {
    const k = q.aloft;
    return { p: [0, 96 * k, 330 * k], q: qmul(viewRotation(0, -0.05 * k), qaxis([0, 0, 1], (q.lean ?? 0) * 0.16 * k)), hub: HUB, city: false };
  }
  return null;
}
/** From the world outside to the cabin's still air, and back, in the place's own numbers. */
export const aboard = (s: Carried, p: V3): V3 => {
  const r = qrot(qinv(s.q), [p[0] - s.p[0] - s.hub[0], p[1] - s.p[1] - s.hub[1], p[2] - s.p[2] - s.hub[2]]);
  return [r[0] + s.hub[0], r[1] + s.hub[1], r[2] + s.hub[2]];
};
export const outside = (s: Carried, p: V3): V3 => {
  const r = qrot(s.q, [p[0] - s.hub[0], p[1] - s.hub[1], p[2] - s.hub[2]]);
  return [r[0] + s.p[0] + s.hub[0], r[1] + s.p[1] + s.hub[1], r[2] + s.p[2] + s.hub[2]];
};
/** A point outside, as somebody in the cabin has it, in the shore's own coordinates; and the other way. Seven turns about her middle. */
export const HUB: V3 = [0, SEVEN.deck, SEVEN.z];
export const inward = (s: Pose, p: V3): V3 => {
  const r = qrot(qinv(s.q), [p[0] - s.p[0], p[1] - s.p[1] - HUB[1], p[2] - s.p[2]]);
  return [r[0] + HUB[0], r[1] + HUB[1], r[2] + HUB[2]];
};
export const outward = (s: Pose, p: V3): V3 => {
  const r = qrot(s.q, [p[0] - HUB[0], p[1] - HUB[1], p[2] - HUB[2]]);
  return [r[0] + s.p[0], r[1] + s.p[1] + HUB[1], r[2] + s.p[2]];
};

// ——— where everybody else is ———
/** Where a transport puts its company down (east, south): the fronts it was sent to, forty hulls along 1.6 km. */
export const BERTHS: readonly (readonly [number, number])[] = (() => {
  const out: [number, number][] = [];
  const row = (from: number, to: number, x0: number, x1: number, z: number) => {
    for (let n = from; n <= to; n++) out[n] = [lerp(x0, x1, to === from ? 0.5 : (n - from) / (to - from)) + (seeded(n) - 0.5) * 16, z + seeded(n, 1) * 34];
  };
  // Customs: 1–11 and 13, with Seven in the middle. The yard's come down on its western side.
  const beach = [-232, -206, -26, -176, -148, -58, 0, 52, 84, 120, 152];
  beach.forEach((x, i) => (out[i + 1] = [x, 150 + seeded(i + 1, 1) * 30]));
  out[3] = [-40, 128];
  out[7] = [0, SEVEN.z];
  out[13] = [184, 162];
  row(14, 19, -150, -92, 206);
  out[12] = [-150, 118];
  row(20, 27, -770, -300, 168);
  row(28, 33, -330, -262, 232);
  row(34, 39, 262, 470, 150);
  out[40] = [330, 176];
  return out;
})();
/** When each comes down (s of flight): the first are unloading before Seven is through the cloud. */
export const landTime = (n: number) => (n === 7 ? DOWN : n <= 13 ? 112 + seeded(n, 3) * 26 : 118 + seeded(n, 3) * 44);
const ANCHORS: readonly V3[] = [[0, 0, 0], [-60, 118, -330], [210, -560, -980], [-520, -90, -860], [150, 34, 40], [-360, 72, -560], [620, 170, -1450], [250, 300, -720], [-820, -210, -1750], [120, 520, -2300]];
/** Hand-placed neighbours: what is framed when the gun looks straight ahead. */
const SLOTS: Readonly<Record<number, V3>> = { 1: [-92, 10, -205], 2: [118, -14, -300], 3: [34, 40, -470], 4: [-190, -46, -120], 5: [205, 60, -90], 6: [-60, -88, -40], 8: [96, 6, 84], 9: [-110, 26, 130], 10: [20, 86, 170], 12: [-128, 20, -350], 74: [40, -30, -560], 100: [900, 240, -900] };
/** A ship's place in the formation, from Seven, while they are all still up there. Staggered in depth, never a grid. */
export function slotAt(n: number): V3 {
  if (SLOTS[n]) return SLOTS[n];
  const h = HULLS[n - 1], a = ANCHORS[h.flight], wide = { transport: 105, interceptor: 90, siege: 330, command: 300, courier: 100 }[h.role];
  const i = h.slot - 4.5;
  return [a[0] + i * wide * 0.62 + (seeded(n, 2) - 0.5) * wide, a[1] + (seeded(n, 4) - 0.5) * wide * 1.1, a[2] - Math.abs(i) * wide * 0.4 + (seeded(n, 5) - 0.5) * wide * 1.4];
}
export type ShipView = { n: number; p: V3; q: Q4; /** How hard the engines burn, how open the feet or the firing edge, 0..1. */ burn: number; open: number; state: HullState; /** Fewer than one while it goes behind cloud. */ seen: number };
/** A turn that starts with the engines: the body follows them a little later. */
const banked = (yaw: number, pitch: number, roll: number): Q4 => qmul(viewRotation(yaw, pitch), qaxis([0, 0, 1], -roll));
/**
 * One of the hundred, in the world outside, at `fly` (and `time`, which runs on while the clock
 * waits). Null when it is not there to be seen: lost, or withdrawn above the weather.
 */
export function shipAt(n: number, fly: number, time: number, l: Ledger, me: Pose): ShipView | null {
  const h = HULLS[n - 1], state = hullState(n, l, fly), slot = slotAt(n), role = h.role;
  if (n === NAMED.seven) return { n, p: me.p, q: me.q, burn: 1 - smooth(181, 186, fly), open: smooth(150, 168, fly), state, seen: 1 };
  const bob = Math.sin(time * (0.22 + seeded(n, 6) * 0.2) + n) , sway = Math.cos(time * (0.17 + seeded(n, 7) * 0.2) + n * 2);
  // The formation's own frame: Seven's place without her turns.
  const at = (s: V3): V3 => [me.p[0] + s[0], me.p[1] + s[1], me.p[2] + s[2]];
  let p: V3 = at([slot[0] + bob * 4, slot[1] + sway * 3, slot[2]]), yaw = 0, pitch = 0, roll = bob * 0.05, burn = 0.8, open = 0, seen = 1;
  if (role === "interceptor") {
    // Pairs that overtake, bank together and are gone into the cloud; and come round again.
    const pair = Math.floor(h.slot / 2), side = h.slot % 2 ? 1 : -1, base = slotAt(n - (h.slot % 2)), lap = 15 + pair * 2.3 + h.flight, u = ((time + pair * 3.1 + h.flight * 5) % lap) / lap;
    p = at([base[0] + side * 11 + Math.sin(u * 5 + pair) * 120, base[1] + Math.sin(u * 7 + pair) * 60, 420 - u * 2700 + side * 6]);
    roll = Math.cos(u * 5 + pair) * 0.95;
    yaw = Math.cos(u * 5 + pair) * 0.22;
    burn = 1;
    seen = smooth(0, 0.06, u) * (1 - smooth(0.9, 1, u));
  }
  if (role === "siege") {
    // They fire on the lock, and go up together when it breaks.
    open = Math.max(0, Math.sin(time * 0.55 + seeded(n, 8) * 6.28)) ** 3 * (fly < 60 ? 1 : 0);
    const up = smooth(51, 62, fly);
    p[1] += up * up * 2600;
    pitch = 0.5 * up;
    if (n === NAMED.dark) {
      // Taken for the horizon, until it moves.
      const k = smooth(8, 24, fly);
      p = at([lerp(-30, 230, k), lerp(-86, 150, k) + up * 2400, lerp(-430, -250, k)]);
      roll = -0.12 * k;
    }
    const e = EXTRA.indexOf(n as 78);
    if (e >= 0 && fly > 95 && state !== "lost") {
      // The two that stay to answer the headlands.
      const s = e ? 1 : -1;
      return { n, p: [s * 980 + bob * 12, 470 + sway * 10, 2300], q: banked(-s * 0.5, 0, s * 0.05), burn: 0.7, open: Math.max(0, Math.sin(time * 0.7 + e * 2)) ** 3, state, seen: 1 - smooth(148, 156, fly) };
    }
    if (fly > 66) return null;
  }
  if (state === "lost" && n !== NAMED.forty) return null;
  if (n === NAMED.forty) {
    if (fly > FORTY.hit) return null;
  }
  if (role === "courier") {
    // She crosses close beside us as the second joint goes, and then keeps her distance.
    const c = smooth(33, 38.5, fly) * (1 - smooth(45, 53, fly));
    p = at([lerp(slot[0], 15.5, c), lerp(slot[1], 1.2, c) + bob * lerp(4, 0.3, c), lerp(slot[2], -3.5, c)]);
    roll = -0.3 * smooth(33, 36, fly) * (1 - smooth(36, 39, fly)) + 0.4 * smooth(45, 49, fly) * (1 - smooth(51, 55, fly));
  }
  if (role === "transport" && n !== NAMED.seven) {
    const berth = BERTHS[n], tl = landTime(n), ground = Math.max(-0.35, landAt(berth[0], berth[1]));
    const down = state === "grounded" ? 128 : n === NAMED.twelve ? 999 : tl;
    if (fly > 96) {
      if (n === NAMED.twelve && l.twelve !== 2) {
        // Still up: she holds over the yard until she is asked for.
        const a = time * 0.16;
        return { n, p: [-210 + Math.cos(a) * 130, 150 + bob * 3, 150 + Math.sin(a) * 110], q: banked(a + Math.PI, 0, 0.18), burn: 0.9, open: 0, state, seen: 1 };
      }
      // From somewhere under the cloud to its own piece of the shore.
      const from: V3 = [berth[0] * 1.7 + (seeded(n, 9) - 0.5) * 300, 430 + seeded(n, 10) * 170, 3000 + seeded(n, 11) * 900],
        t = clamp((fly - 96) / Math.max(1, down - 96), 0, 1);
      // The third flight waits over the water until a drum stops.
      if (waits(n)) {
        const a = time * 0.21 + h.slot * 0.63, k = l.free < 0 ? 0 : smooth(0, FREED, l.free), y = 300 + h.slot * 14;
        return { n, p: [lerp(Math.sin(a) * 420 - 200, berth[0], k), lerp(y, ground, k ** 0.8), lerp(1500 + Math.cos(a) * 380, berth[1], k)], q: banked(-a * (1 - k) - (Math.PI / 2) * (1 - k), 0, -0.3 * (1 - k)), burn: 0.9 * (1 - k), open: smooth(0.7, 0.95, k), state, seen: 1 };
      }
      const u = 1 - (1 - t) ** 1.7, settle = smooth(0, 5, fly - down);
      p = [lerp(from[0], berth[0], u), lerp(from[1], ground, 1 - (1 - t) ** 1.35), lerp(from[2], berth[1], u)];
      const crash = state === "grounded";
      return { n, p: [p[0], p[1] - (crash ? 1.3 : 0.25) * settle, p[2]], q: banked((seeded(n, 12) - 0.5) * 0.5 + (crash ? 0.8 * settle : 0), (1 - t) * -0.16, (crash ? 0.24 : (seeded(n, 13) - 0.5) * 0.06) * settle + (1 - t) * bob * 0.12), burn: (1 - settle) * (0.6 + 0.4 * smooth(0.6, 0.95, t)), open: smooth(0.7, 0.95, t), state, seen: 1 };
    }
    // Out of formation when her engine goes, before the ring.
    if (state === "grounded" && fly > 24 && fly < 96) {
      const k = smooth(24, 50, fly);
      p = at([slot[0] - 160 * k, slot[1] - 260 * k * k, slot[2] + 340 * k]);
      yaw = -0.7 * k;
      roll = 0.8 * k;
      burn = 0.3;
    }
    if (fly > 52) pitch = lerp(0, -0.55, smooth(52, 60, fly));
  }
  if (fly > 60 && fly <= 96) {
    // In the storm they keep their places until each goes out behind the rain.
    seen = Math.min(seen, 1 - smooth(260, 900, Math.hypot(slot[0], slot[1], slot[2])) * smooth(60, 70, fly));
  }
  if (role === "command" && fly > 60) {
    if (fly < 118) return null;
    p = [slot[0] * 1.6, 560 + bob * 6, 3600 + slot[2] * 0.2];
    seen = smooth(118, 130, fly);
  }
  if (role === "courier" && fly > 60) {
    if (fly < 130) return null;
    p = [-430 + bob * 6, 420 + sway * 5, 1900];
    seen = smooth(130, 140, fly);
  }
  if (role === "interceptor" && fly > 96) {
    const lap = 21 + h.slot, u = ((time + n * 1.7) % lap) / lap, s = n % 2 ? 1 : -1, y = 150 + seeded(n, 14) * 260, x = s * (1100 - u * 2200), wob = Math.sin(u * 9 + n) * 90;
    p = [x, y + Math.sin(u * 6 + n) * 40, 420 + (seeded(n, 15) - 0.3) * 900 + wob];
    yaw = -s * Math.PI / 2 + Math.cos(u * 9 + n) * 0.3;
    roll = Math.cos(u * 9 + n) * 0.8;
    seen = smooth(0, 0.08, u) * (1 - smooth(0.92, 1, u));
  }
  return { n, p, q: banked(yaw, pitch, roll), burn, open, state, seen };
}
/** Forty's five troop capsules: out of the wreck, down through the cloud, to the flats east of the ridge. */
export const CAPSULES: readonly (readonly [number, number])[] = [[306, 92], [322, 104], [340, 96], [356, 108], [372, 98]];
export function capsuleAt(i: number, fly: number, me: Pose): V3 | null {
  const t0 = FORTY.hit + 1.2 + i * 0.5;
  if (fly < (i === 4 ? FORTY.last : t0)) return null;
  const [x, z] = CAPSULES[i], land = 150 + i * 1.6;
  // Ahead of the glass and a little to the right, one after another, where whoever is flying can count them.
  if (fly < 97) return [me.p[0] + 34 + (i - 2) * 24 + (fly - t0) * 1.4 * (i - 2), me.p[1] + 4 - (fly - FORTY.hit - 1.2 - i * 1.1) * 8, me.p[2] - 210 - i * 9];
  const k = clamp((fly - 97) / (land - 97), 0, 1);
  return [lerp(x * 1.4, x, k), lerp(600, Math.max(0, landAt(x, z)), 1 - (1 - k) ** 1.2), lerp(2300, z, k)];
}

// ——— what is thrown at them ———
/** The splinter of armour in the first picture: outside, ahead of the gun, coming straight at the glass. */
export const SHARD = { near: 9, far: 330, time: 6, r: 3.4 } as const;
/** Metres ahead of the glass, `t` seconds into the war. */
export const shardAt = (t: number) => lerp(SHARD.far, SHARD.near, clamp(t / SHARD.time, 0, 1) ** 1.25);
/** Two defenders cut across the formation. Each comes round until it has had enough; `t` seconds since it came. In the cabin's frame, from the gun. */
export const RAIDER = { hits: 8, lap: 9, aim: 6 } as const;
export function raiderAt(i: number, t: number): V3 {
  const u = ((t % RAIDER.lap) / RAIDER.lap), s = i ? -1 : 1;
  // The first a long readable pass from side to side; the second dives on Twelve.
  if (i === 2) return [70 * Math.sin(u * 6.28), 46 - 60 * u, lerp(-260, -96, Math.sin(u * Math.PI))];
  if (!i) return [lerp(-150, 170, u) * s, 26 * Math.sin(u * Math.PI) - 4, -150 + 46 * Math.sin(u * Math.PI)];
  return [lerp(120, -118, smooth(0, 1, u)), lerp(74, 12, smooth(0, 0.8, u)), lerp(-120, -300, u)];
}
/** Twelve is finished if the second is still there on this pass (s since it came). */
export const LAST_PASS = 21;
/** The lock across the corridor: three plates on a slow wheel, one white joint each, bared in turn. */
export const LOCK = { r: 58, z: -300, every: 5.4, open: 3.6, joints: 3, hits: 3 } as const;
export const exposed = (t: number) => { const c = (t + 2.9) % LOCK.every; return c < LOCK.open ? smooth(0, 0.5, c) * (1 - smooth(LOCK.open - 0.5, LOCK.open, c)) : 0; };
/** One plate to a turn: whichever is next stays shut until the wheel has come round again. */
export const showing = (t: number, last: number | undefined) => (last !== undefined && turnOf(t) <= last ? 0 : exposed(t));
export const turnOf = (t: number) => Math.floor((t + 2.9) / LOCK.every);
/** A joint, from the gun: the wheel turns, and each stays readable. */
export function jointAt(i: number, t: number): V3 {
  const a = -Math.PI / 2 + (i * Math.PI * 2) / 3 + t * 0.1;
  return [Math.cos(a) * LOCK.r, -Math.sin(a) * LOCK.r * 0.62 + 14, LOCK.z];
}
/** The two stone drums on the headlands, in the world outside. A ring cracks, then the drive goes. */
export const DRUMS: readonly { id: string; x: number; z: number; y: number }[] = [{ id: "drum0", x: -610, z: 250, y: 64 }, { id: "drum1", x: 560, z: 210, y: 78 }];
export const DRUM = { hits: 8, crack: 4, every: 7.2, open: 4.1, r: 24 } as const;
/** How far a drum's burning face is turned to the sea (0..1), and its angle. */
export const faceOf = (i: number, t: number) => { const c = (t + i * 3.4) % DRUM.every; return c < DRUM.open ? smooth(0, 0.7, c) * (1 - smooth(DRUM.open - 0.6, DRUM.open, c)) : 0; };
/** Heat of the twin gun: what a shot adds, what a second takes off, and where it has to stop and breathe. */
export const HEAT = { shot: 0.05, cool: 0.42, vent: 1, clear: 0.45 } as const;
/** How high the eyes of somebody sitting are over the deck. */
export const SEATED = 1.18;
/** Where each seat's gun is, in the cabin, and the way it faces at first: the nose, then bubbles outside her on both shoulders and on the roof, where there is a sky to shoot at. */
export const MOUNTS: readonly { x: number; z: number; y: number; yaw: number; name: string }[] = [
  { x: 0, z: SEVEN.gun.z, y: SEVEN.gun.y, yaw: 0, name: "forward gun" },
  { x: -4.5, z: SEVEN.z - 5.4, y: SEVEN.deck + 1.5, yaw: -0.3, name: "port gun" },
  { x: 4.5, z: SEVEN.z - 5.4, y: SEVEN.deck + 1.5, yaw: 0.3, name: "starboard gun" },
  { x: 0, z: SEVEN.z + 1, y: SEVEN.deck + 3.65, yaw: 0, name: "roof gun" },
];

// ——— the parts of a ship that move ———
/** Where the moving parts hang, in the ship's own metres. */
export const HINGE = {
  /** Three brake vanes a side along a transport's flanks, front edge first; and the straps on her roof. */
  vanes: [12.2, 15, 17.8], vane: { x: 3.9, y: 4.9 }, straps: [-3.4, 3.2, 8.4], strap: { x: 1.5, y: 6.35 },
  legs: [-8, 10.6],
  /** The root of an interceptor's blade. */
  blade: { x: 0.95, y: 1.9, z: 0.6 },
  /** Shutters along a siege ship's galleries, from the stern forward, and how high. */
  shutters: Array.from({ length: 11 }, (_, i) => 52 - i * 10.4), shutter: { x: 33.5, y: 21 },
  /** The lips of a command ship's slabs that the rain runs off: [how far out, how high, from, to]. */
  lips: [[13, 6.4, -40, 34], [9.6, 11.4, -30, 30], [6.4, 16.4, -20, 26]] as const,
  /** The two leaves under the Heron. */
  shell: { x: 1.9, y: -0.35 },
} as const;

/**
 * What of a landed transport stops a body, a shot and the eye: the bay from the keel up, the nose, the
 * tail, and four feet. Written once from the hull's own shape (sunboundfleetmesh.ts): [x, z, width, length, bottom, top].
 */
const FERRY: readonly (readonly [number, number, number, number, number, number])[] = [
  [0, 0.4, 6.3, 21.4, -2, 6.2], [0, -11.8, 4.4, 3.4, -2, 4.6], [0, 14, 6, 6, -2, 6],
  ...[-1, 1].flatMap((s) => [-8, 10.6].flatMap((z) => [[s * 6.4, z, 2.2, 3.1, -2, 0.75], [s * 4.7, z + 0.3, 1.9, 1.8, -2, 1.9]] as const)),
];
/** The solids of all that came down but Seven, whose own are in the shore's table, from the middle of the shore. */
export const HULL_SOLIDS: readonly { n: number; x: number; z: number; w: number; d: number; yaw: number; y0: number; y1: number }[] = BERTHS.flatMap((_, n) => {
  if (!n || n === 7) return [];
  const l: Ledger = { twelve: 2, forty: false, extra: 0, free: 999, felled: 0 }, s = shipAt(n, 999, 0, l, { p: [0, 0, 0], q: [0, 0, 0, 1] });
  if (!s || (s.state !== "landed" && s.state !== "grounded")) return [];
  const e = qrot(s.q, [1, 0, 0]), yaw = Math.atan2(e[2], e[0]), c = Math.cos(yaw), k = Math.sin(yaw);
  return FERRY.map(([x, z, w, d, y0, y1]) => ({ n, x: s.p[0] + x * c - z * k, z: s.p[2] + x * k + z * c, w, d, yaw, y0: s.p[1] + y0, y1: s.p[1] + y1 }));
});
/** Whether a transport is standing on the shore, by what the mission remembers. */
export const standsThere = (n: number, mission: string, p: Props) => {
  if (mission !== "r_shore" && !(mission === "r_drop" && (p.fly ?? 0) >= DOWN)) return false;
  const s = hullState(n, ledgerOf(p), 999);
  return s === "landed" || s === "grounded";
};
/** Whether what is standing there is only what the tower left of one. */
export const wreckedThere = (n: number, mission: string, p: Props) => {
  const z = RAZED.indexOf(n as (typeof RAZED)[number]);
  return z >= 0 && roleOf(n) === "transport" && z < (p.razed ?? 0) && (mission === "r_shore" || (mission === "r_drop" && (p.fly ?? 0) >= DOWN));
};
/** Metres of a burnt hull that are still standing, over its keel. */
export const WRECK_HIGH = 3.1;

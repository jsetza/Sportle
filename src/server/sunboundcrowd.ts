/**
 * SUNBOUND: bosses against more than one sword. How each grows with the number of players, whom it
 * goes for, and the blows it only has for a crowd. Alone, nothing in this file applies.
 */
import { clamp, wrap, yawTo, type FoeKind } from "../shared/sunbound.ts";
import { ground } from "../shared/sunboundworld.ts";
import { hurt } from "./sunboundfight.ts";
import { spread } from "./sunbounddodge.ts";
import { BOSSES, SPECS, event, gapTo, midOf, random, say, spawn, standing, type Attack, type Foe, type Sun } from "./sunboundstate.ts";

/** One value for each party size, 1 to 4. */
export type Scale = {
  health: readonly number[];
  damage: readonly number[];
  /** Blows in the same time. */
  pace: readonly number[];
  /** What it takes to break its balance. */
  stagger: readonly number[];
  speed: readonly number[];
  /** Ground covered by the blows that cover ground. */
  area: readonly number[];
  /** How often it reaches for its special blows. */
  special: readonly number[];
  /** Soldiers who come with each new phase. */
  help: readonly number[];
};
export const SCALE: Scale = {
  health: [1, 1.8, 2.6, 3.5],
  damage: [1, 1.1, 1.2, 1.3],
  pace: [1, 1.15, 1.3, 1.45],
  stagger: [1, 1.35, 1.65, 2],
  speed: [1, 1.05, 1.1, 1.15],
  area: [1, 1.15, 1.3, 1.45],
  special: [1, 1.2, 1.45, 1.7],
  help: [0, 1, 2, 3],
};
/** Where one boss should grow differently. Anything left out follows the table above. */
export const SCALE_OF: Partial<Record<FoeKind, Partial<Scale>>> = {
  // Duels of honour: nobody comes to help.
  nahl: { help: [0, 0, 0, 0], health: [1, 1.85, 2.75, 3.7] },
  valech: { help: [0, 0, 0, 0], health: [1, 1.85, 2.75, 3.7] },
  ilsabet: { help: [0, 0, 0, 0], health: [1, 1.85, 2.75, 3.7] },
  reflection: { help: [0, 0, 0, 0] },
  // One of three in the ring, and there are already two more.
  champion: { help: [0, 0, 0, 0], health: [1, 1.5, 2, 2.6] },
  // Already as big as a house.
  furnace: { speed: [1, 1.05, 1.1, 1.1], area: [1, 1.1, 1.2, 1.3] },
};
/** Players who count: at their screens, standing or down. Someone who dropped out doesn't. */
export const heads = (g: Sun) => clamp(g.party.filter((p) => !p.away).length, 1, 4);
export const scaled = (g: Sun, k: FoeKind, what: keyof Scale): number => (BOSSES[k] ? (SCALE_OF[k]?.[what] ?? SCALE[what])[heads(g) - 1] : what === "help" ? 0 : 1);
/**
 * Enemies hold out longer against several swords. Their health is kept as a share and the blows
 * against it are made lighter, so when a friend joins or drops out the share left is what it was.
 */
export const tough = (g: Sun, k: FoeKind) => (BOSSES[k] ? scaled(g, k, "health") : 1 + (heads(g) - 1) * 0.25);
export const balance = (g: Sun, f: Foe) => SPECS[f.k].poise * scaled(g, f.k, "stagger");

// ——— whom it goes for ———
/** Somebody hurt it. Remembered for a while, by seat. */
export function grudge(g: Sun, f: Foe, dealt: number) {
  f.grudge[g.seat] = Math.min(6, (f.grudge[g.seat] ?? 0) + dealt / 30);
}
export function forget(f: Foe, dt: number) {
  for (let i = 0; i < 4; i++) {
    f.grudge[i] = (f.grudge[i] ?? 0) * Math.exp(-dt * 0.14);
    f.turns[i] = (f.turns[i] ?? 0) * Math.exp(-dt * 0.1);
  }
}
/** How much it wants this one next. Everything counts a little, and having just been chosen counts against. */
export function wants(w: Sun, f: Foe, p: Sun) {
  const others = standing(w).filter((o) => o !== p),
    d = gapTo(p, f);
  const behind = Math.abs(wrap(yawTo(f.x, f.z, p.x, p.z) - f.h)) > 2.1 && d < 5 ? 1.1 : 0,
    lifting = w.party.some((o) => o.down > 0 && Math.hypot(o.x - p.x, o.z - p.z) < 2) ? 0.9 : 0,
    grouped = others.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 2.6) ? 0.4 : 0;
  // Someone just struck is left alone long enough to stand up and get clear, if there is anybody else.
  const mercy = w.time - p.hurtAt < 2.2 ? 3.2 : 0;
  return (f.grudge[p.seat] ?? 0) * 0.55 - d * 0.28 + behind + lifting + grouped - (f.turns[p.seat] ?? 0) * 1.15 - mercy;
}
export function quarry(w: Sun, f: Foe): Sun {
  const up = standing(w);
  if (up.length < 2) return up[0] ?? w;
  return up.reduce((b, p) => (wants(w, f, p) > wants(w, f, b) ? p : b));
}

// ——— blows for a crowd ———
const WHEEL: Attack = { name: "wheel", line: 0, wind: 1.05, strike: 0.3, rest: 1.05, damage: 19, reach: 3.5, ring: 3.5 },
  SHOCK: Attack = { name: "shock", line: Math.PI / 2, wind: 1.4, strike: 0.24, rest: 1.4, damage: 25, reach: 5.2, ring: 5.2, raw: true, heavy: true },
  FALL: Attack = { name: "scatter", line: Math.PI / 2, wind: 1.1, strike: 0.24, rest: 1.5, damage: 0, reach: 40, ring: 0.1, heavy: true };
export const CROWD: readonly Attack[] = [WHEEL, SHOCK, FALL];
/** The same blow, grown to the size of the party. What the ground shows grows with it. */
export function grown(g: Sun, f: Foe, a: Attack): Attack {
  const k = scaled(g, f.k, "area");
  if (k === 1 || (!a.ring && !a.raw) || a === FALL) return a;
  return a.ring ? { ...a, ring: a.ring * k, reach: a.reach * k } : { ...a, reach: a.reach * (1 + (k - 1) * 0.4) };
}
/** Before it picks an ordinary blow: is this a moment for one of these? */
export function crowdBlow(g: Sun, f: Foe, spun = false): Attack | null {
  const n = heads(g);
  if (spun) return WHEEL;
  if (n < 2 || !BOSSES[f.k] || g.time < f.crowdAt) return null;
  const up = standing(g),
    near = up.filter((p) => gapTo(p, f) < 4.4),
    rear = near.some((p) => Math.abs(wrap(yawTo(f.x, f.z, p.x, p.z) - f.h)) > 1.9),
    close = up.some((p) => up.some((o) => o !== p && Math.hypot(o.x - p.x, o.z - p.z) < 3));
  const k = scaled(g, f.k, "special");
  const pick = rear && random(g) < 0.5 * k ? WHEEL : n > 2 && near.length > 1 && random(g) < 0.24 * k ? SHOCK : n > 2 && (close || n > 3) && !g.blasts.length && random(g) < 0.26 * k ? FALL : null;
  // Never two in a row: the ordinary fight has to breathe in between.
  if (pick) f.crowdAt = g.time + (pick === WHEEL ? 5 : 11) / k;
  return pick;
}
export const special = (a: Attack) => !!a.raw || !!a.ring;

/** Everyone else the blow reaches: friends behind the one it was meant for are not safe there. Each is struck at most once. */
export function alsoStruck(g: Sun, prey: Sun, f: Foe, a: Attack): Sun[] {
  if (!BOSSES[f.k] || a.shot || a.name === "scatter") return [];
  return standing(g).filter((p) => p !== prey && p.mode === "walk" && gapTo(p, f) <= a.reach && Math.abs(p.y - f.y) < 2.4 && Math.abs(wrap(yawTo(f.x, f.z, p.x, p.z) - f.h)) <= spread(a));
}

// ——— marked ground ———
export const BLAST = { wait: 1.75, r: 2.5, damage: 24, linger: 0.35 };
/** One under each player, so they have to part; and against four, more of them across the whole floor. */
export function scatter(g: Sun, f: Foe) {
  const n = heads(g),
    r = BLAST.r * (n > 3 ? 1.1 : 1),
    put = (x: number, z: number, late: number) => g.blasts.push({ id: ++g.foeId, x, z, y: ground(x, z, f.y + 1), r, t: -late, done: false });
  standing(g).forEach((p, i) => put(p.x + p.vx * 0.25, p.z + p.vz * 0.25, i * 0.12));
  if (n > 3) {
    const c = g.arena ?? { x: f.x, z: f.z, r: 11 },
      a0 = random(g) * 6.283;
    for (let i = 0; i < 6; i++) put(c.x + Math.sin(a0 + i * 1.047) * c.r * 0.62, c.z - Math.cos(a0 + i * 1.047) * c.r * 0.62, 0.55 + (i % 2) * 0.5);
  }
  event(g, "quake", midOf(f), 0.5);
}
export function stepBlasts(g: Sun, dt: number) {
  for (const b of g.blasts) {
    b.t += dt;
    if (b.done || b.t < BLAST.wait) continue;
    b.done = true;
    event(g, "impact", [b.x, b.y + 0.1, b.z], 0.8, "blast");
    for (const p of standing(g)) {
      if (Math.hypot(p.x - b.x, p.z - b.z) > b.r || Math.abs(p.y - b.y) > 2) continue;
      if (p.dodge && p.dodge.t < p.dodge.safe) p.props.dodged = (p.props.dodged ?? 0) + 1;
      else hurt(p, BLAST.damage * scaled(g, "marshal", "damage"), b);
    }
  }
  if (g.blasts.length) g.blasts = g.blasts.filter((b) => b.t < BLAST.wait + BLAST.linger);
}

// ——— help, shelter and rage ———
/** A new phase, against several: soldiers come in from the edge, and against three it takes cover. */
export function crowdPhase(g: Sun, f: Foe) {
  const n = heads(g);
  if (n < 2) return;
  call(g, f, scaled(g, f.k, "help"));
  if (n > 2) {
    f.ward = WARD.time;
    f.wardBy = [];
    say(g, "A ward closes over it. Two of you, together: strike as one.", 4);
  }
}
function call(g: Sun, f: Foe, n: number) {
  const c = g.arena ?? { x: f.x, z: f.z, r: 11 };
  for (let i = 0; i < n; i++) {
    const a = f.h + Math.PI + (i - (n - 1) / 2) * 0.8;
    spawn(g, i === 2 ? "duelist" : "infantry", c.x + Math.sin(a) * c.r * 0.86, c.z - Math.cos(a) * c.r * 0.86, { seen: true, notice: 1, s: "chase", next: g.time + 1.6 + i * 0.7, y: f.y + 1, tag: "help" });
  }
  if (n) event(g, "alarm", midOf(f), 0.7);
}
export const WARD = { time: 9, held: 0.3, together: 2.2 };
/** What is left of a blow against a ward. Two players landing theirs close together break it. */
export function warded(g: Sun, f: Foe): number {
  if (f.ward <= 0) return 1;
  f.wardBy = f.wardBy.filter((w) => g.time - w.at < WARD.together && w.seat !== g.seat);
  f.wardBy.push({ seat: g.seat, at: g.time });
  if (f.wardBy.length < 2) return WARD.held;
  f.ward = 0;
  f.wardBy = [];
  event(g, "break", midOf(f), 1, "foe");
  return 1;
}
export function stepBoss(g: Sun, f: Foe, dt: number) {
  f.ward = Math.max(0, f.ward - dt);
  forget(f, dt);
  // Nearly beaten by four, it stops holding anything back. Once.
  if (heads(g) > 3 && !f.rage && f.hp < SPECS[f.k].hp * 0.17 && f.phase > (BOSSES[f.k]?.at.length ?? 0) && f.s !== "broken") {
    f.rage = true;
    f.crowdAt = g.time;
    event(g, "roar", midOf(f), 1, f.k);
    say(g, "It has nothing left to save. Stay on your feet.", 3.5);
    call(g, f, Math.min(2, scaled(g, f.k, "help")));
  }
}
/** Blows come this much sooner. */
export const haste = (g: Sun, f: Foe) => scaled(g, f.k, "pace") * (f.rage ? 1.2 : 1);

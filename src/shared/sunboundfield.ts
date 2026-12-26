/**
 * SUNBOUND: the Field of Mirrors. One tower that burns whatever it sees, the mirrors that feed it,
 * and the shade behind them. Layout and tuning only, in metres from the middle of the field;
 * sunboundworld.ts stands it on the ground, the server runs the light, the display draws both.
 */
export const FIELD = { x: 1700, z: -620, r: 76, fall: 62 };
/** The tower: a square foot, and the eye above it. */
export const TOWER = { x: 0, z: -60, w: 10, h: 18, eye: 26, ring: 5.4 };
/** A mirror. It faces the tower, so its shade is on the far side of it. */
export type Glass = { id: string; x: number; z: number; yaw: number; w: number; h: number };
const polar = (r: number, deg: number): [number, number] => [TOWER.x + r * Math.sin((deg * Math.PI) / 180), TOWER.z + r * Math.cos((deg * Math.PI) / 180)];
const glass = (id: string, r: number, deg: number, w: number, h: number): Glass => {
  const [x, z] = polar(r, deg);
  return { id, x, z, yaw: (-deg * Math.PI) / 180, w, h };
};
/** The three great mirrors, tied down because loose they would be too much for the eye. */
export const GREAT: Glass[] = [glass("great0", 82, -33, 8, 5.6), glass("great1", 66, 34, 8, 5.6), glass("great2", 50, -9, 8, 5.6)];
/** Rows of ordinary ones: how far from the tower (m), how many, and how far round they reach (degrees). */
const ROWS: readonly (readonly [number, number, number])[] = [[35, 5, 52], [51, 6, 50], [67, 7, 47], [83, 8, 44], [99, 7, 36]];
export const MIRRORS: Glass[][] = (() => {
  let n = 0;
  return ROWS.map(([r, many, reach]) =>
    Array.from({ length: many }, (_, i) => glass("", r + 2.2 * Math.sin(i * 2.7 + r), -reach + (2 * reach * i) / (many - 1), 5.4, 3.3))
      .filter((m) => GREAT.every((g) => Math.hypot(g.x - m.x, g.z - m.z) > 9.5))
      .map((m) => ({ ...m, id: "mir" + n++ })),
  );
})();
export const ALL_MIRRORS: Glass[] = MIRRORS.flat();
/** Where the ropes of the great mirrors are staked: behind them, in their own shade. */
export const TIES = GREAT.map((g, i) => {
  const s = Math.sin(-g.yaw),
    c = Math.cos(-g.yaw);
  return { id: "tie" + i, x: g.x + s * 3.8 + c * 2.4, z: g.z + c * 3.8 - s * 2.4 };
});
/** Wagons that tried to cross by day: [x, z, yaw]. */
export const WAGONS: readonly (readonly [number, number, number])[] = [[-14, 120, 0.3], [6, 99, -0.35], [-13, 77, 0.15], [15, 60, -0.3], [-36, 60, 0.4], [42, 72, -0.5]];
export const WAGON = { w: 5, d: 2.2, h: 2.45 };
/** Along the crest that looks down on it. */
export const RIDGE = { x: -12, z: 149, start: [-15, 158] as const };
/** Four lookouts with rifles, and which way each faces. */
export const LOOKOUTS: readonly (readonly [number, number, number])[] = [[-44, 47, 2.9], [-6, 55, 3.3], [30, 50, 3], [62, 38, 3.5]];
/** The gate in the tower's foot, where help comes out. */
export const TOWER_GATE = { x: 0, z: TOWER.z + TOWER.w / 2 + 3 };

/** When the eye is dead its ring comes down: when it lets go (s into the last scene), how long it falls, and how far out it lands. */
export const FALL = { at: 1.6, time: 1.95, out: 4 };
/** The glazier's cart, crossing by daylight once the eye is out: how far along (0..1), and its place in the field. */
export const CART = { x: 14.6, z: -2.4, dx: -9, dz: -15 };
const ease = (a: number, b: number, t: number) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
export const cartRun = (st: number) => 0.35 * ease(11, 16, st) + 0.65 * ease(21, 28, st);
/** The burning spot: how wide, how fast it hunts and prowls (m/s), and how long until it burns (s). A walk is 3.5, a run 6.2. */
export const BEAM = {
  r: 3.2, seek: 4.7, prowl: 6.4, notice: 0.4, linger: 1.5, wince: 5.5,
  catch: 0.95, cool: 1.5,
  /** Damage a second: to you, and to its own men. */
  burn: 24, foes: 24,
  /** Each great mirror let loose slows it by this share. */
  dazzle: 0.15,
  /** Turning it on a blade: stamina a second, and how much slower the heat builds. */
  turn: 15, turned: 0.12,
};
/** Up close: shut, opening, burning (s), how fast it follows, glass shots to crack a lens, and how long a blade must hold its light. */
export const EYE = { shut: 5, open: 1.7, burn: 3.6, follow: 2.6, chips: 6, back: 1, lenses: 3 };

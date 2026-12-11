/**
 * Shared aircraft code (Sportle Sky Aces now, Sportle Bomber Missions next): airframes, the arcade
 * flight model, damage with armour and shields, and the pilot's ejection and parachute.
 *
 * Flight is arcade, not simulation. A craft has a speed, a heading, a flight-path angle (pitch)
 * and a bank. Banking turns it; the turn rate is capped by a G "comfort" limit so fast jets turn
 * wider; hard turns bleed speed; the afterburner restores it from a boost meter; the air brake
 * slows and tightens the turn. A soft terrain nudge (on by default) keeps it out of the ground
 * and the arena edge turns it back. Nothing here knows about weapons, rooms or players.
 *
 * Frame: y is up; heading h is in the x-z plane, forward = (cos h, 0, sin h), right =
 * (-sin h, 0, cos h). Positive bank = right wing down = turning right (h increases).
 */
const G0 = 9.81;
const RAD = Math.PI / 180;
export const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** One aircraft design: every number the flight model and damage model need. */
export type Airframe = {
  id: string;
  name: string;
  /** One line for menus: the honest trade-off. */
  note: string;
  /** Speeds (m/s): level cruise, the floor it never drops under, top dry speed, top with afterburner. */
  cruise: number;
  min: number;
  max: number;
  burnMax: number;
  /** Afterburner push (m/s²) and boost meter use per second of burner (meter is 0..1). */
  burnAccel: number;
  burnUse: number;
  /** Turn rate at full bank and corner speed (rad/s), corner speed (m/s) and the G comfort limit. */
  turn: number;
  corner: number;
  gMax: number;
  /** Roll rate (rad/s) and pitch rate (rad/s) toward the stick. */
  roll: number;
  pitchRate: number;
  /** Speed lost per (rad/s of turn × m/s of speed) each second: hard turns bleed speed. */
  bleed: number;
  /** Armour (soaks damage first) and health. */
  armor: number;
  hp: number;
  /** Secondary-weapon slots (missiles, rockets, mines) it can carry. */
  slots: number;
  /** Hit-test radius (m): arcade-generous, the size of the whole jet. */
  radius: number;
  /** Visual size (wingspan, m) for the meshes. */
  span: number;
};

export type JetType = "swift" | "talon" | "bulwark";
/** Original designs (no real aircraft): light and agile, balanced, heavy and tough. */
export const AIRFRAMES: Record<JetType, Airframe> = {
  swift: { id: "swift", name: "Swift", note: "Fast and agile, but fragile", cruise: 138, min: 78, max: 210, burnMax: 270, burnAccel: 38, burnUse: 0.2, turn: 1.2, corner: 125, gMax: 12, roll: 4.2, pitchRate: 1.7, bleed: 0.085, armor: 20, hp: 75, slots: 4, radius: 7, span: 9 },
  talon: { id: "talon", name: "Talon", note: "Balanced all-rounder", cruise: 130, min: 75, max: 200, burnMax: 255, burnAccel: 32, burnUse: 0.18, turn: 1.04, corner: 120, gMax: 11, roll: 3.6, pitchRate: 1.5, bleed: 0.08, armor: 40, hp: 100, slots: 6, radius: 8, span: 11 },
  bulwark: { id: "bulwark", name: "Bulwark", note: "Slow, tough, more missile slots", cruise: 118, min: 72, max: 182, burnMax: 232, burnAccel: 26, burnUse: 0.16, turn: 0.86, corner: 112, gMax: 9, roll: 2.8, pitchRate: 1.25, bleed: 0.075, armor: 75, hp: 125, slots: 9, radius: 9, span: 14 },
};
export const JET_TYPES: JetType[] = ["swift", "talon", "bulwark"];

/** Flight state: position, attitude and speed. G is the load the last tick pulled (for contrails and radar notching). */
export type Craft = { x: number; y: number; z: number; h: number; p: number; b: number; v: number; g: number; boost: number };
/** What the pilot asks for: bank -1..1 (+ right), pitch -1..1 (+ dive), afterburner, air brake. */
export type Controls = { bank: number; pitch: number; burner: boolean; brake: boolean; assist: boolean; autoLevel: boolean };
/** The world as the flight model needs it: ground height, an arena circle and a ceiling. */
export type FlightEnv = {
  ground: (x: number, z: number) => number;
  /** Arena centre and radius (m): past the radius the craft is turned back. */
  cx: number;
  cz: number;
  radius: number;
  ceiling: number;
  /** Speed multiplier (1 = normal; an EMP pulse slows a jet). */
  slow?: number;
};
export const FLIGHT = {
  maxBank: 80 * RAD,
  /** Past this much stick the roll rate goes up (snappy dogfighting). */
  snapAt: 0.85,
  snapRoll: 1.6,
  maxClimb: 55 * RAD,
  maxDive: 60 * RAD,
  /** Speed settles toward cruise at this rate (1/s) and gravity acts along the path (×). */
  drag: 0.55,
  gravity: 0.65,
  brakeDecel: 38,
  brakeTurn: 1.3,
  /** Boost meter refill per second when the burner is off. */
  boostRegen: 0.055,
  /** Terrain nudge: clearance kept (m) and how far ahead it looks (s). */
  assistClear: 70,
  assistAhead: 2.4,
  /** Below this clearance without the nudge, the craft hits the ground. */
  crashClear: 3,
  edgeTurn: 0.9,
} as const;

export function newCraft(x = 0, y = 500, z = 0, h = 0, v = 130): Craft {
  return { x, y, z, h, p: 0, b: 0, v, g: 1, boost: 1 };
}
/** Unit vector the craft flies along. */
export function forward(c: Pick<Craft, "h" | "p">): [number, number, number] {
  const cp = Math.cos(c.p);
  return [Math.cos(c.h) * cp, Math.sin(c.p), Math.sin(c.h) * cp];
}
export function velocity(c: Pick<Craft, "h" | "p" | "v">): [number, number, number] {
  const f = forward(c);
  return [f[0] * c.v, f[1] * c.v, f[2] * c.v];
}
/** Lowest clearance (m) over the ground along the next `ahead` seconds of flight. */
export function clearanceAhead(c: Craft, env: FlightEnv, ahead: number) {
  const f = forward(c);
  let worst = Infinity;
  for (let k = 0; k <= 4; k++) {
    const t = (ahead * k) / 4;
    const x = c.x + f[0] * c.v * t,
      y = c.y + f[1] * c.v * t,
      z = c.z + f[2] * c.v * t;
    worst = Math.min(worst, y - env.ground(x, z));
  }
  return worst;
}
/**
 * The turn rate a bank gives at a speed: full bank turns at `turn` near corner speed, slower
 * below it, and never past the G comfort limit (so faster = wider).
 */
export function turnRate(f: Airframe, bank: number, v: number, brake = false) {
  const lift = Math.sin(bank) / Math.sin(FLIGHT.maxBank);
  let w = f.turn * lift * Math.min(1, v / f.corner) * (brake ? FLIGHT.brakeTurn : 1);
  const cap = ((f.gMax - 1) * G0) / Math.max(30, v);
  w = clamp(w, -cap, cap);
  return w;
}
/**
 * One tick of flight. Returns "ground" when the craft flew into the ground (only possible with
 * the nudge off), "edge" while the arena edge is turning it back, else null.
 */
export function flyStep(c: Craft, f: Airframe, ctl: Controls, env: FlightEnv, dt: number): "ground" | "edge" | null {
  const slow = env.slow ?? 1;
  // Roll: toward the stick, snappier past the threshold; auto-level returns quicker to level.
  const stick = clamp(ctl.bank, -1, 1);
  let goal = stick * FLIGHT.maxBank;
  let rate = f.roll * (Math.abs(stick) > FLIGHT.snapAt ? FLIGHT.snapRoll : 1);
  if (ctl.autoLevel && Math.abs(stick) < 0.12) {
    goal = 0;
    rate *= 1.4;
  }
  c.b += clamp(goal - c.b, -rate * dt, rate * dt);
  // Turn from the bank, capped by the G comfort limit.
  const w = turnRate(f, c.b, c.v, ctl.brake);
  c.h = wrapAngle(c.h + w * dt);
  // Pitch: the flight-path angle eases toward the stick (+ = dive).
  const pin = clamp(ctl.pitch, -1, 1);
  let pGoal = -pin * (pin > 0 ? FLIGHT.maxDive : FLIGHT.maxClimb);
  // Soft climb limit at low speed: the nose won't go higher, it never stalls and falls.
  const climbCap = FLIGHT.maxClimb * clamp((c.v - f.min) / (f.cruise - f.min), 0.15, 1);
  pGoal = Math.min(pGoal, climbCap);
  let edge = false;
  if (ctl.assist) {
    const clear = clearanceAhead(c, env, FLIGHT.assistAhead);
    if (clear < FLIGHT.assistClear) {
      // Nudge the nose up: more the closer the ground is.
      const need = clamp((FLIGHT.assistClear - clear) / FLIGHT.assistClear, 0, 1);
      pGoal = Math.max(pGoal, (8 + need * 30) * RAD);
    }
  }
  if (c.y > env.ceiling - 60) pGoal = Math.min(pGoal, -5 * RAD);
  c.p += clamp(pGoal - c.p, -f.pitchRate * dt, f.pitchRate * dt);
  // Arena edge: turn back toward the middle.
  const dx = c.x - env.cx,
    dz = c.z - env.cz;
  if (Math.hypot(dx, dz) > env.radius) {
    edge = true;
    const home = Math.atan2(-dz, -dx);
    const d = wrapAngle(home - c.h);
    c.h = wrapAngle(c.h + clamp(d, -FLIGHT.edgeTurn * dt, FLIGHT.edgeTurn * dt));
    c.b += clamp(Math.sign(d) * 0.9 - c.b, -f.roll * dt, f.roll * dt);
  }
  // Speed: toward cruise, gravity along the path, turn bleed, burner, brake.
  const burning = ctl.burner && c.boost > 0.001;
  let a = FLIGHT.drag * (f.cruise - c.v) - G0 * FLIGHT.gravity * Math.sin(c.p) - f.bleed * Math.abs(w) * c.v;
  if (burning) {
    a += f.burnAccel - FLIGHT.drag * (f.cruise - c.v); // the burner cancels drag: full push to its top speed
    c.boost = Math.max(0, c.boost - f.burnUse * dt);
  } else c.boost = Math.min(1, c.boost + FLIGHT.boostRegen * dt);
  if (ctl.brake) a -= FLIGHT.brakeDecel;
  c.v += a * dt;
  const top = (burning ? f.burnMax : f.max) * slow;
  if (c.v > top) c.v -= (c.v - top) * Math.min(1, dt * 2);
  c.v = Math.max(f.min * Math.min(1, slow + 0.15), c.v);
  c.g = 1 + (c.v * Math.abs(w)) / G0;
  // Move.
  const fw = forward(c);
  c.x += fw[0] * c.v * dt;
  c.y += fw[1] * c.v * dt;
  c.z += fw[2] * c.v * dt;
  const ground = env.ground(c.x, c.z);
  if (ctl.assist && c.y < ground + 12) {
    // The nudge never lets it touch: a last-moment lift.
    c.y = ground + 12;
    c.p = Math.max(c.p, 12 * RAD);
  }
  if (c.y > env.ceiling) c.y = env.ceiling;
  if (c.y < ground + FLIGHT.crashClear) return "ground";
  return edge ? "edge" : null;
}

// ——————————————————————————— Damage ———————————————————————————
export type Hull = { armor: number; hp: number; shield: number };
export function newHull(f: Airframe): Hull {
  return { armor: f.armor, hp: f.hp, shield: 0 };
}
/**
 * Apply damage: a shield absorbs one missile completely; armour soaks the rest first, then
 * health. Returns what happened.
 */
export function applyDamage(h: Hull, amount: number, missile = false): { dealt: number; shielded: boolean; down: boolean } {
  if (h.hp <= 0) return { dealt: 0, shielded: false, down: false };
  if (missile && h.shield > 0) {
    h.shield--;
    return { dealt: 0, shielded: true, down: false };
  }
  let left = Math.max(0, amount);
  const soak = Math.min(h.armor, left);
  h.armor -= soak;
  left -= soak;
  const before = h.hp;
  h.hp = Math.max(0, h.hp - left);
  return { dealt: soak + (before - h.hp), shielded: false, down: h.hp <= 0 };
}
/** Health 0..1 left (armour counted), for smoke and HUD bars. */
export const condition = (h: Hull, f: Airframe) => (h.armor + h.hp) / (f.armor + f.hp);

// ——————————————————————————— Ejection ———————————————————————————
/** The pilot after ejecting: thrown up and clear, then down slowly under a parachute. Always. */
export type Chute = { id: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; open: boolean; landed: number; color: number };
export const CHUTE = { kick: 34, openAfter: 1.1, sink: 7, drift: 0.25, landStay: 4 } as const;
export function eject(id: string, c: Craft, color = 0): Chute {
  const [fx, fy, fz] = velocity(c);
  return { id, x: c.x, y: c.y + 2, z: c.z, vx: fx * 0.25, vy: fy * 0.25 + CHUTE.kick, vz: fz * 0.25, t: 0, open: false, landed: 0, color };
}
/** One tick of the pilot: arc up and out, then a gentle parachute descent with a little drift. Returns true while it should still be shown. */
export function stepChute(p: Chute, ground: (x: number, z: number) => number, dt: number, wind: [number, number] = [2, 1]) {
  p.t += dt;
  const g = ground(p.x, p.z);
  if (p.landed) {
    p.landed += dt;
    return p.landed < CHUTE.landStay;
  }
  if (!p.open && p.t >= CHUTE.openAfter) p.open = true;
  if (p.open) {
    p.vx += (wind[0] - p.vx) * Math.min(1, dt * 1.5);
    p.vz += (wind[1] - p.vz) * Math.min(1, dt * 1.5);
    p.vy += (-CHUTE.sink - p.vy) * Math.min(1, dt * 2.5);
  } else {
    p.vy -= G0 * dt;
    p.vx *= 1 - dt * 0.4;
    p.vz *= 1 - dt * 0.4;
  }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.z += p.vz * dt;
  if (p.y <= Math.max(g, 0) + 0.5) {
    p.y = Math.max(g, 0) + 0.5;
    p.landed = dt;
  }
  return true;
}

// ——————————————————————————— Heavy aircraft (Sportle Bomber Missions) ———————————————————————————
/**
 * Bombers and their era fighters: the same arcade flight model with heavier, slower handling, a
 * throttle that matters, separate engines that can be damaged or catch fire, fuel and a bomb bay
 * that adds drag when open. All designs are original (no real aircraft names or shapes).
 */
export type Era = "1918" | "1942" | "1944" | "1950";
export type HeavyType = "kite" | "pelican" | "thunderhead" | "arrowhead" | "hornet" | "gadfly" | "dart";
export type HeavyFrame = Airframe & {
  id: HeavyType;
  era: Era;
  /** Engines, left to right (1, 2 or 4); each pushes an equal share. */
  engines: number;
  /** Engine body: "prop" (biplanes and props) or "jet". */
  power: "prop" | "jet";
  /** Fuel (seconds at full throttle) and the yaw rate (rad/s) one dead engine's missing push makes. */
  fuel: number;
  yawOut: number;
  /** Speed (m/s) the open bomb bay costs, and the dive brake's top speed in a dive. */
  bayDrag: number;
  diveMax: number;
  /** Crew aboard (pilot, gunner, navigator…) and a load (bombs, specials). */
  crew: number;
  bombs: number;
  /** Bomber (player) or a fighter (escorts and enemies). */
  role: "bomber" | "fighter";
};
const heavy = (f: Omit<HeavyFrame, "burnMax" | "burnAccel" | "burnUse" | "slots" | "armor"> & { armor?: number }): HeavyFrame => ({ burnMax: f.max, burnAccel: 0, burnUse: 1, slots: 0, armor: f.armor ?? 0, ...f });
/** Original designs: a 1918 canvas biplane, a 1942 carrier bomber, a four-engine heavy and an early jet bomber, plus three fighters. */
export const HEAVY: Record<HeavyType, HeavyFrame> = {
  kite: heavy({ id: "kite", name: "Canvas Kite", note: "1918 biplane bomber: slow, gentle, forgiving", era: "1918", cruise: 52, min: 30, max: 66, turn: 0.55, corner: 48, gMax: 3.5, roll: 1.25, pitchRate: 0.65, bleed: 0.04, hp: 90, radius: 9, span: 15, engines: 1, power: "prop", fuel: 900, yawOut: 0, bayDrag: 4, diveMax: 70, crew: 2, bombs: 8, role: "bomber" }),
  pelican: heavy({ id: "pelican", name: "Pelican", note: "1942 carrier bomber: dives, torpedoes, one engine", era: "1942", cruise: 88, min: 50, max: 112, turn: 0.6, corner: 85, gMax: 5, roll: 1.4, pitchRate: 0.75, bleed: 0.05, hp: 110, radius: 9, span: 14, engines: 1, power: "prop", fuel: 900, yawOut: 0, bayDrag: 6, diveMax: 115, crew: 2, bombs: 6, role: "bomber" }),
  thunderhead: heavy({ id: "thunderhead", name: "Thunderhead", note: "1943 four-engine heavy: wide turns, big load, a tail turret", era: "1944", cruise: 92, min: 58, max: 118, turn: 0.32, corner: 92, gMax: 3, roll: 0.75, pitchRate: 0.45, bleed: 0.03, hp: 220, radius: 16, span: 31, engines: 4, power: "prop", fuel: 1100, yawOut: 0.07, bayDrag: 7, diveMax: 125, crew: 6, bombs: 12, role: "bomber" }),
  arrowhead: heavy({ id: "arrowhead", name: "Arrowhead", note: "1950s twin-jet bomber: fast, rockets and flares", era: "1950", cruise: 150, min: 85, max: 195, turn: 0.42, corner: 150, gMax: 4, roll: 1.1, pitchRate: 0.6, bleed: 0.035, hp: 170, radius: 14, span: 22, engines: 2, power: "jet", fuel: 900, yawOut: 0.09, bayDrag: 10, diveMax: 210, crew: 3, bombs: 8, role: "bomber" }),
  hornet: heavy({ id: "hornet", name: "Hornet", note: "1918 biplane fighter", era: "1918", cruise: 58, min: 32, max: 72, turn: 0.95, corner: 50, gMax: 5, roll: 2.4, pitchRate: 1.1, bleed: 0.05, hp: 26, radius: 6, span: 9, engines: 1, power: "prop", fuel: 9999, yawOut: 0, bayDrag: 0, diveMax: 90, crew: 1, bombs: 0, role: "fighter" }),
  gadfly: heavy({ id: "gadfly", name: "Gadfly", note: "1940s prop fighter", era: "1942", cruise: 112, min: 60, max: 140, turn: 0.85, corner: 105, gMax: 7, roll: 2.6, pitchRate: 1.1, bleed: 0.055, hp: 34, radius: 6, span: 11, engines: 1, power: "prop", fuel: 9999, yawOut: 0, bayDrag: 0, diveMax: 160, crew: 1, bombs: 0, role: "fighter" }),
  dart: heavy({ id: "dart", name: "Dart", note: "early jet fighter", era: "1950", cruise: 175, min: 95, max: 225, turn: 0.75, corner: 170, gMax: 7, roll: 2.8, pitchRate: 1.2, bleed: 0.05, hp: 40, radius: 7, span: 10, engines: 1, power: "jet", fuel: 9999, yawOut: 0, bayDrag: 0, diveMax: 240, crew: 1, bombs: 0, role: "fighter" }),
};
export const BOMBER_TYPES: HeavyType[] = ["kite", "pelican", "thunderhead", "arrowhead"];
/** One engine: health 0..100, burning (seconds left before it burns out unless put out), out. */
export type Engine = { hp: number; fire: number; out: boolean };
export const HEAVY_TUNING = {
  /** An engine under this health may catch fire when hit; a fire burns the engine and the hull. */
  fireBelow: 45,
  fireBurn: 6,
  fireHull: 1.5,
  /** Engine power left by health: full above 60, then less, nothing when out. */
  weakAt: 60,
  /** Fuel burn: idle share and the leak multiplier. */
  idle: 0.35,
  leak: 3,
  /** Out of fuel: the craft sinks at this rate (m/s) and glides at its slowest. */
  glideSink: 5,
  /** Where the throttle sits on take-off and a new mission. */
  startThrottle: 0.7,
} as const;
export const newEngines = (f: HeavyFrame): Engine[] => Array.from({ length: f.engines }, () => ({ hp: 100, fire: 0, out: false }));
/** Push (0..1) one engine gives: full when healthy, weaker when damaged, none when out or burning out. */
export const enginePower = (e: Engine) => (e.out || e.hp <= 0 ? 0 : e.hp >= HEAVY_TUNING.weakAt ? 1 : 0.45 + (0.55 * e.hp) / HEAVY_TUNING.weakAt);
/** Total push (0..1) and the left/right imbalance (−1..1, + = the right side pushes harder). */
export function thrust(engines: Engine[]) {
  if (!engines.length) return { total: 0, skew: 0 };
  let total = 0,
    skew = 0;
  const n = engines.length;
  engines.forEach((e, i) => {
    const p = enginePower(e);
    total += p / n;
    const side = n === 1 ? 0 : i < n / 2 ? -1 : 1;
    skew += (side * p) / (n / 2 || 1);
  });
  return { total, skew: n === 1 ? 0 : clamp(skew, -1, 1) };
}
/** What a heavy pilot asks for on top of the stick: throttle 0..1, bay open, dive brake. */
export type HeavyControls = Controls & { throttle: number; bay: boolean; diveBrake: boolean };
/** Fuel use per second (fraction of a full tank) at a throttle and push. */
export const fuelUse = (f: HeavyFrame, throttle: number, push: number, leak: boolean) => ((HEAVY_TUNING.idle + (1 - HEAVY_TUNING.idle) * clamp(throttle, 0, 1)) * Math.max(0.2, push) * (leak ? HEAVY_TUNING.leak : 1)) / f.fuel;
/** The speed (m/s) the craft settles at for a throttle, push and bay (what cruise means this tick). */
export function settleSpeed(f: HeavyFrame, throttle: number, push: number, bay: boolean) {
  const t = clamp(throttle, 0, 1) * push;
  return Math.max(f.min, f.min + (f.max - f.min) * t - (bay ? f.bayDrag : 0));
}
/**
 * One tick of heavy flight: the shared arcade model with the cruise speed set by throttle, push
 * and bay drag; a dead engine on one side yaws the nose toward it; the dive brake caps the speed
 * in a dive; out of fuel, the craft glides down slowly. Returns flyStep's result.
 */
export function heavyStep(c: Craft, f: HeavyFrame, ctl: HeavyControls, engines: Engine[], fuel: number, env: FlightEnv, dt: number) {
  const { total, skew } = thrust(engines);
  const push = fuel > 0 ? total : 0;
  // Kept a little above the floor so the climb limit never divides by zero with every engine out.
  const cruise = Math.max(f.min + 1, settleSpeed(f, ctl.throttle, push, ctl.bay));
  const frame: Airframe = { ...f, cruise, max: f.diveMax, burnMax: f.diveMax };
  const hit = flyStep(c, frame, { ...ctl, burner: false, brake: false }, env, dt);
  // Asymmetric push yaws toward the dead side (right side pushing harder turns the nose left).
  if (skew) c.h = wrapAngle(c.h - skew * f.yawOut * dt);
  // Dive brake: holds the speed down in a dive (and a little drag level).
  if (ctl.diveBrake && c.v > f.diveMax * 0.6) c.v -= Math.min(c.v - f.diveMax * 0.6, (c.p < 0 ? 30 : 8) * dt);
  if (c.v > f.diveMax) c.v -= (c.v - f.diveMax) * Math.min(1, dt * 2);
  // No push at all: a slow glide down (never a stall).
  if (push <= 0.001) {
    c.v = Math.max(f.min, c.v - 4 * dt);
    c.y -= HEAVY_TUNING.glideSink * dt;
  }
  return hit;
}
/**
 * Damage one engine: health drops; a badly hurt engine can catch fire (`roll` 0..1 from the
 * game's seeded random). Returns true when this hit started a fire.
 */
export function hurtEngine(e: Engine, amount: number, roll: number) {
  if (e.out) return false;
  e.hp = Math.max(0, e.hp - amount);
  if (e.hp <= 0) {
    e.out = true;
    e.fire = 0;
    return false;
  }
  if (!e.fire && e.hp < HEAVY_TUNING.fireBelow && roll < 0.5) {
    e.fire = HEAVY_TUNING.fireBurn;
    return true;
  }
  return false;
}
/** A burning engine loses health until it is put out or burns out. Returns hull damage this tick. */
export function burnEngine(e: Engine, dt: number) {
  if (!e.fire) return 0;
  e.fire = Math.max(0, e.fire - dt);
  e.hp = Math.max(0, e.hp - (100 / HEAVY_TUNING.fireBurn) * dt * 0.6);
  if (e.fire <= 0 || e.hp <= 0) {
    e.fire = 0;
    e.out = true;
  }
  return HEAVY_TUNING.fireHull * dt;
}
/** The extinguisher puts out every fire (the engines stay weak). Returns how many fires it put out. */
export function extinguish(engines: Engine[]) {
  let n = 0;
  for (const e of engines)
    if (e.fire > 0) {
      e.fire = 0;
      e.hp = Math.max(e.hp, 15);
      n++;
    }
  return n;
}

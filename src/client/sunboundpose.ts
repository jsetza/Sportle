/**
 * SUNBOUND: how bodies move. Pure maths from a few numbers (where someone stands, what they are
 * doing, how far through it) to the joint matrices the graphics card bends the meshes with.
 * Attacks reuse the player's own cut arcs, so an enemy's blow travels along the line it threatens.
 */
import { REST, THRUST_POSE, add, arcPose, bladeFrom, clamp, cross, dot, len, lerp, mul, norm, qaxis, qbasis, qmul, qrot, slerp, smooth, sub, swingReach, wrap, type FoeKind, type FoeState, type Q4, type V3 } from "../shared/sunbound.ts";
import { BONE, BONES, SHAPE } from "./sunboundmesh.ts";

const X: V3 = [1, 0, 0],
  Y: V3 = [0, 1, 0],
  Z: V3 = [0, 0, 1];
export const rx = (a: number) => qaxis(X, a),
  ry = (a: number) => qaxis(Y, a),
  rz = (a: number) => qaxis(Z, a);
/** Write one column-major matrix: turn, move, size. */
export function matrix(out: Float32Array, i: number, q: Q4, p: V3, s = 1) {
  const [x, y, z, w] = q,
    o = i * 16;
  out[o] = (1 - 2 * (y * y + z * z)) * s;
  out[o + 1] = 2 * (x * y + z * w) * s;
  out[o + 2] = 2 * (x * z - y * w) * s;
  out[o + 3] = 0;
  out[o + 4] = 2 * (x * y - z * w) * s;
  out[o + 5] = (1 - 2 * (x * x + z * z)) * s;
  out[o + 6] = 2 * (y * z + x * w) * s;
  out[o + 7] = 0;
  out[o + 8] = 2 * (x * z + y * w) * s;
  out[o + 9] = 2 * (y * z - x * w) * s;
  out[o + 10] = (1 - 2 * (x * x + y * y)) * s;
  out[o + 11] = 0;
  out[o + 12] = p[0];
  out[o + 13] = p[1];
  out[o + 14] = p[2];
  out[o + 15] = 1;
}
export const single = (q: Q4, p: V3, s = 1) => {
  const m = new Float32Array(16);
  matrix(m, 0, q, p, s);
  return m;
};
/** Two bones from `s` to `t` bending toward `pole`; returns the middle joint and both turns. */
export function reach(s: V3, t: V3, a: number, b: number, pole: V3) {
  let d = sub(t, s),
    l = len(d);
  const most = (a + b) * 0.998;
  if (l > most) {
    d = mul(d, most / l);
    l = most;
    t = add(s, d);
  }
  l = Math.max(l, Math.abs(a - b) + 0.02, 0.05);
  const n = norm(d);
  let p = sub(pole, mul(n, dot(pole, n)));
  p = len(p) < 1e-4 ? norm(cross(n, X)) : norm(p);
  const c = clamp((a * a + l * l - b * b) / (2 * a * l), -1, 1),
    e = add(s, add(mul(n, a * c), mul(p, a * Math.sqrt(1 - c * c))));
  const turn = (from: V3, to: V3): Q4 => {
    // The limb hangs along -y; +z is its back, away from the bend.
    const y = norm(sub(from, to));
    let z = mul(p, -1);
    z = sub(z, mul(y, dot(z, y)));
    z = len(z) < 1e-4 ? norm(cross(X, y)) : norm(z);
    return qbasis(cross(y, z), y, z);
  };
  return { mid: e, end: t, upper: turn(s, e), lower: turn(e, t) };
}
export type Body = {
  /** Root position (feet) relative to the camera, heading, and size. */
  p: V3;
  h: number;
  scale: number;
  /** Tilt of the whole body about the feet (falling). */
  tilt: Q4;
  crouch: number;
  lean: number;
  side: number;
  twist: number;
  nod: number;
  turn: number;
  /** Right-hand grip in the body's own frame (feet at the origin, facing -z), or null to hang. */
  hand: { p: V3; q: Q4 } | null;
  two: boolean;
  /** Where along the weapon the left hand goes, from the right one. */
  fore?: number;
  /** A shield on the left arm: 1 held up in front, 0 dropped; undefined when there is none. */
  shield?: number;
  /** Walk cycle: phase (radians), 0..1 speed, and the way it moves (right, back). */
  phase: number;
  pace: number;
  go: [number, number];
  stance: number;
  cape: [number, number];
  time: number;
  /** The slope underfoot, rise per metre to the right and behind: each foot finds its own height. */
  slope?: [number, number];
  /** Running rather than walking (0..1): longer strides, heels up behind, both feet off the ground between them. */
  run?: number;
  /** Stepped into a blow, the right foot leading (0..1). */
  feet?: number;
  /** Where the left hand goes when it isn't on the sword; a sword hung at the hip instead of held; and how far down they are sitting. */
  left?: V3;
  sheath?: { p: V3; q: Q4 };
  sit?: number;
  /** The cloak pushed to one side. */
  blow?: number;
};
const LEVEL_FOOT: Q4 = [0, 0, 0, 1];
export const restBody = (): Body => ({ p: [0, 0, 0], h: 0, scale: 1, tilt: [0, 0, 0, 1], crouch: 0, lean: 0, side: 0, twist: 0, nod: 0, turn: 0, hand: null, two: false, phase: 0, pace: 0, go: [0, -1], stance: 0, cape: [0.1, 0.12], time: 0 });
export function poseBody(b: Body, out = new Float32Array(BONES * 16)) {
  const S = SHAPE,
    root = qmul(ry(-b.h), b.tilt);
  const set = (i: number, q: Q4, p: V3) => matrix(out, i, qmul(root, q), add(b.p, mul(qrot(root, p), b.scale)), b.scale);
  const breath = Math.sin(b.time * 1.7) * 0.006,
    run = b.run ?? 0,
    bob = Math.abs(Math.sin(b.phase)) * (0.035 + 0.045 * run) * b.pace - 0.05 * run;
  // On a slope the lower foot decides how far the hips can stand up.
  const low = b.slope ? Math.min(0.16, (Math.abs(b.slope[0]) * S.width + Math.abs(b.slope[1]) * (0.13 * b.stance + 0.2 * b.pace)) * 0.7) : 0;
  const hips: V3 = [0, S.hip - low - b.crouch - 0.02 + bob + breath * 0.5, b.lean * -0.12 + b.crouch * 0.12];
  const hq = qmul(ry(b.twist * 0.35), qmul(rx(-b.lean * 0.35), rz(b.side * 0.4)));
  set(BONE.hips, hq, hips);
  set(BONE.skirt, qmul(hq, rx(-b.cape[0] * 0.35 + 0.06 * b.pace * Math.sin(b.phase * 2))), hips);
  const cq = qmul(ry(b.twist), qmul(rx(-b.lean), rz(b.side))),
    chest = add(hips, qrot(hq, [0, S.spine, 0]));
  set(BONE.chest, cq, chest);
  const neck = add(chest, qrot(cq, [0, S.neck + 0.035 + breath, 0.005]));
  set(BONE.head, qmul(ry(b.turn + b.twist * 0.4), rx(-b.lean * 0.3 + b.nod)), neck);
  // Arms.
  const sh = (sd: number): V3 => add(chest, qrot(cq, [sd * S.shoulder, 0.235 + breath, 0]));
  const R = sh(1),
    L = sh(-1);
  const sway = Math.sin(b.phase) * 0.22 * b.pace;
  const hang = (sd: number): V3 => add(sd > 0 ? R : L, [sd * 0.07, -0.5 + b.crouch * 0.12, -0.08 + sway * sd]);
  const gripQ: Q4 = b.hand ? b.hand.q : qmul(rx(-1.9), rz(0.1));
  const rt = b.hand ? b.hand.p : hang(1);
  const ra = reach(R, rt, S.arm, S.fore, [0.55, -0.75, 0.35]);
  set(BONE.armR, ra.upper, R);
  set(BONE.foreR, ra.lower, ra.mid);
  if (b.sheath) set(BONE.weapon, qmul(hq, b.sheath.q), add(b.sheath.p, [hips[0], hips[1] - S.hip, hips[2]]));
  else set(BONE.weapon, gripQ, ra.end);
  const lt: V3 = b.shield !== undefined ? add(hips, qrot(cq, [lerp(-0.42, -0.1, b.shield), lerp(-0.16, 0.24, b.shield), lerp(-0.08, -0.44, b.shield)])) : b.two && b.hand ? add(ra.end, qrot(gripQ, [0, b.fore ?? -0.13, 0])) : b.left ?? hang(-1);
  const la = reach(L, lt, S.arm, S.fore, [-0.55, -0.75, 0.3]);
  set(BONE.armL, la.upper, L);
  set(BONE.foreL, la.lower, la.mid);
  set(BONE.handL, b.shield !== undefined ? qmul(cq, qmul(rz((1 - b.shield) * 0.5), rx(b.lean * 0.8))) : b.two && b.hand ? gripQ : la.lower, la.end);
  // Legs: each foot has a place on the ground and lifts on its own half of the stride.
  for (const [sd, T, K, F] of [[1, BONE.legR, BONE.shinR, BONE.footR], [-1, BONE.legL, BONE.shinL, BONE.footL]] as const) {
    const top = add(hips, qrot(hq, [sd * S.width, -0.03, 0]));
    const f = b.phase + (sd > 0 ? 0 : Math.PI),
      along = Math.sin(f) * (0.34 + 0.2 * run) * b.pace,
      // A runner's heel comes up behind before the knee drives through.
      up = Math.max(0, Math.cos(f)) * (0.15 + run * (0.08 + 0.36 * (0.5 - 0.5 * Math.sin(f)))) * b.pace,
      into = (b.feet ?? 0) * (sd > 0 ? -0.36 : 0.3);
    const foot: V3 = [sd * (S.width + 0.03 + b.stance * 0.07 - run * 0.06) + b.go[0] * along, 0.075 + up, b.go[1] * along + sd * -0.13 * b.stance + 0.02 + into];
    if (b.sit) {
      // Cross-legged: each foot tucked in front of the other knee.
      foot[0] = lerp(foot[0], sd * -0.1, b.sit);
      foot[1] = lerp(foot[1], 0.08, b.sit);
      foot[2] = lerp(foot[2], sd > 0 ? -0.34 : -0.24, b.sit);
    }
    if (b.slope) foot[1] += clamp(b.slope[0] * foot[0] + b.slope[1] * foot[2], -0.3, 0.3);
    const l = reach(top, foot, S.thigh, S.shin, [sd * (0.18 + 1.6 * (b.sit ?? 0)), 0, -1]);
    set(T, l.upper, top);
    set(K, l.lower, l.mid);
    set(F, qmul(qmul(ry(sd * -0.14 - b.stance * (sd > 0 ? 0 : 0.35)), rx(-up * 2.2 - (sd < 0 ? 0.5 * (b.feet ?? 0) : 0))), b.slope ? qmul(rx(-Math.atan(b.slope[1]) * (1 - Math.min(1, up * 6))), rz(Math.atan(b.slope[0]) * (1 - Math.min(1, up * 6)))) : LEVEL_FOOT), l.end);
  }
  // The cloak trails from the shoulders on two joints.
  const top = add(chest, qrot(cq, [0, 0.3, 0.045])),
    c0 = qmul(cq, qmul(rz((b.blow ?? 0) * 0.6), rx(-b.cape[0])));
  set(BONE.cape, c0, top);
  set(BONE.capeLow, qmul(cq, qmul(rz(b.blow ?? 0), rx(-b.cape[1]))), add(top, qrot(c0, [0, -0.62, 0])));
  return out;
}

// ——— enemies ———
export const LONG: Record<FoeKind, number> = { infantry: 1, duelist: 1, sentinel: 1.14, stalker: 1, guardian: 1.5, executioner: 1.18, dummy: 1, partner: 1, warden: 1.07, mirror: 1.05, marksman: 1, nahl: 1, castellan: 1.03, marshal: 1.22, governor: 1.05, furnace: 1.6, reflection: 1, champion: 1.1, ilsabet: 0.99, sovereign: 1.18, ally: 1, valech: 1.04 };
/** The line of an attack on the player's screen, as the way the foe itself swings. */
export function foeCut(line: number): [number, number] {
  let x = -Math.cos(line),
    y = Math.sin(line);
  // Blows fall or sweep; they never rise.
  if (y > 0.05) {
    x = -x;
    y = -y;
  }
  return [x, y];
}
const EYE: V3 = [0, 1.56, 0];
const hold = (q: Q4, off: V3 = [0, 0, 0]) => ({ p: add(add(EYE, [REST[0], REST[1] + 0.02, REST[2] + 0.06]), off), q });
const IDLE: Record<string, Q4> = {
  infantry: bladeFrom([-0.12, 0.95, -0.3], [0, -0.3, -1]),
  duelist: bladeFrom([0.35, -0.72, -0.6], [0, -0.7, -0.7]),
  sentinel: bladeFrom([0.1, 0.96, 0.25], [0, 0, -1]),
  guardian: bladeFrom([0, -1, -0.1], [0, 0, -1]),
  executioner: bladeFrom([0.28, -0.86, -0.42], [0, -0.5, -0.86]),
  partner: bladeFrom([-0.1, 0.8, -0.6], [0, -0.6, -0.8]),
  warden: bladeFrom([0.3, 0.8, 0.3], [0, 0, -1]),
  mirror: bladeFrom([0.3, 0.8, 0.3], [0, 0, -1]),
  marksman: bladeFrom([-0.35, -0.55, -0.75], [0, -0.8, 0.6]),
  nahl: bladeFrom([0.3, -0.75, 0.5], [0, -0.5, -0.8]),
  castellan: bladeFrom([0.35, -0.72, -0.6], [0, -0.7, -0.7]),
  marshal: bladeFrom([0.08, 0.97, 0.2], [0, 0, -1]),
  governor: bladeFrom([0.35, -0.72, -0.6], [0, -0.7, -0.7]),
  furnace: bladeFrom([0.1, 0.96, 0.25], [0, 0, -1]),
  reflection: bladeFrom([0.3, -0.75, -0.55], [0, -0.7, -0.7]),
  champion: bladeFrom([0.25, -0.8, -0.5], [0, -0.6, -0.8]),
  ilsabet: bladeFrom([0.3, -0.78, -0.5], [0, -0.6, -0.8]),
  sovereign: bladeFrom([0.24, -0.86, -0.42], [0, -0.5, -0.86]),
  ally: bladeFrom([0.2, -0.7, -0.6], [0, -0.7, -0.7]),
  valech: bladeFrom([0.3, -0.8, -0.42], [0, -0.6, -0.8]),
};
/** They wait with the blade held low. */
const LOW: ReadonlySet<string> = new Set(["duelist", "executioner", "castellan", "ally", "nahl", "governor", "reflection", "champion", "ilsabet", "sovereign", "valech"]);
const LEVEL: Q4 = bladeFrom([0, 0.02, -1], [0, -1, 0]);
const READY: Q4 = bladeFrom([-0.12, 0.74, -0.66], [0, -0.66, -0.75]);
/** Hand and weapon for a foe in a state, `f` through it. */
export function foeHand(k: FoeKind, s: FoeState, f: number, line: number, guard: number | null, thrust: boolean): { p: V3; q: Q4; twist: number; lean: number; crouch: number } {
  const calm = { ...hold(IDLE[k] ?? READY, LOW.has(k) ? [0.16, -0.42, 0.16] : [0.1, -0.1, 0.05]), twist: 0, lean: 0, crouch: 0 };
  if (s === "patrol" || s === "idle") return calm;
  if (s === "alert") return { ...hold(slerp(calm.q, READY, 0.5), [0.08, -0.06, 0]), twist: 0, lean: 0.06, crouch: 0.03 };
  if (s === "dead") return { ...hold(IDLE.duelist, [0.18, -0.5, 0.1]), twist: 0.2, lean: 0.3, crouch: 0.1 };
  if (s === "stagger" || s === "broken") {
    const b = s === "broken" ? 1 : Math.sin(Math.min(1, f * 2.2) * Math.PI * 0.5) * (1 - f * 0.7);
    return { ...hold(slerp(READY, bladeFrom([0.7, -0.35, 0.3], [0, -1, 0]), b), [0.16 * b, -0.24 * b, 0.12 * b]), twist: -0.35 * b, lean: s === "broken" ? 0.42 : -0.3 * b, crouch: s === "broken" ? 0.26 : 0.08 * b };
  }
  if (k === "marksman") {
    // Shouldered, and lined up on you long before it goes off.
    const up = s === "wind" ? smooth(0, 0.35, f) : s === "strike" ? 1 : s === "recover" ? 1 - smooth(0.2, 0.9, f) : 0.35,
      kick = s === "strike" ? Math.sin(Math.min(1, f * 1.4) * Math.PI) : 0;
    return { ...hold(slerp(IDLE.marksman, LEVEL, up), [0.02, lerp(-0.2, 0.02, up), lerp(0.05, -0.02, up) + kick * 0.12]), twist: -0.4 * up, lean: 0.06 - kick * 0.12, crouch: 0.12 * up };
  }
  if (s === "wind" || s === "strike" || s === "recover") {
    if (thrust) {
      const back = s === "wind" ? smooth(0, 0.8, f) : s === "strike" ? 1 - smooth(0, 0.55, f) : 0,
        out = s === "strike" ? smooth(0, 0.55, f) : s === "recover" ? 1 - smooth(0.1, 0.8, f) : 0;
      return { ...hold(slerp(READY, THRUST_POSE, Math.max(back, out)), add([0.06 * back, 0.02, 0.3 * back], mul(swingReach("thrust", 0, 0, 0.5), out))), twist: -0.55 * back + 0.35 * out, lean: 0.28 * out - 0.08 * back, crouch: 0.1 * Math.max(back, out) };
    }
    const [dx, dy] = foeCut(line);
    const raised = arcPose(dx, dy, 0.02);
    const up = add(mul([dx, dy, 0], -0.24), [0.02, 0.2, 0.16]);
    if (s === "wind") {
      const e = smooth(0, 0.62, f);
      return { ...hold(slerp(READY, raised, e), mul(up, e)), twist: 0.6 * dx * -e * -1 * -1, lean: -0.13 * e, crouch: 0.05 * e };
    }
    const kk = s === "strike" ? f : 1,
      settle = s === "recover" ? smooth(0.25, 0.9, f) : 0;
    const q = slerp(arcPose(dx, dy, kk), READY, settle),
      off = mul(add(mul(up, 1 - smooth(0, 0.35, kk)), add(swingReach("slash", dx, dy, clamp(kk, 0, 0.86)), kk > 0.6 ? [dx * 0.12, dy * 0.22, 0] : [0, 0, 0])), 1 - settle);
    return { ...hold(q, off), twist: lerp(-0.6 * dx, 0.55 * dx, smooth(0.05, 0.8, kk)) * -1 * (1 - settle), lean: lerp(-0.13, 0.32, smooth(0, 0.6, kk)) * (1 - settle), crouch: 0.12 * smooth(0, 0.6, kk) * (1 - settle) };
  }
  if (guard !== null) {
    // The bar the player sees: the weapon held along that line, across the body.
    const q = bladeFrom([-Math.cos(guard), Math.abs(Math.sin(guard)), -0.16], [0, 0.1, -1]);
    const level = Math.abs(Math.cos(guard));
    return { ...hold(q, [0.2 * level - 0.02, 0.08 - 0.22 * (1 - level), -0.02]), twist: 0, lean: 0.07, crouch: 0.07 };
  }
  return { ...hold(READY), twist: 0, lean: 0.08, crouch: 0.06 };
}

/** Dune Stalker joints: see `stalker` in sunboundmesh.ts. */
export function poseStalker(p: V3, h: number, s: FoeState, f: number, a: number, phase: number, pace: number, time: number) {
  const out = new Float32Array(14 * 16);
  const dead = s === "dead" ? smooth(0, 0.5, a) : 0,
    wind = s === "wind" ? smooth(0, 0.8, f) : 0,
    fly = s === "strike" ? Math.sin(clamp(f, 0, 1) * Math.PI) : 0;
  const root = qmul(ry(-h), rz(dead * 1.45));
  const y = 0.62 - wind * 0.24 - dead * 0.32 + Math.sin(phase * 2) * 0.03 * pace;
  const set = (i: number, q: Q4, o: V3) => matrix(out, i, qmul(root, q), add(p, qrot(root, o)));
  const pitch = wind * -0.16 + fly * 0.34;
  const wave = (k: number) => Math.sin(phase - k) * 0.12 * pace + Math.sin(time * 1.4 - k) * 0.02;
  const cq = qmul(ry(wave(0)), rx(pitch)),
    c: V3 = [0, y, 0];
  set(0, cq, c);
  const hq = qmul(ry(-wave(0.8)), rx(pitch * 0.4)),
    hp = add(c, qrot(cq, [0, -0.02, 0.44]));
  set(1, hq, hp);
  const nq = qmul(ry(wave(-0.7) * 1.4), rx(pitch * 0.5 - 0.12 + wind * 0.3 - fly * 0.2)),
    np = add(c, qrot(cq, [0, 0.03, -0.36]));
  set(2, nq, np);
  set(3, qmul(nq, rx(-0.12 - fly * 0.75 - wind * 0.35)), add(np, qrot(nq, [0, -0.05, -0.12])));
  let q = qmul(ry(wave(1.5) * 1.8), rx(-0.16)),
    t = add(hp, qrot(hq, [0, 0, 0.3]));
  set(4, q, t);
  t = add(t, qrot(q, [0, 0, 0.42]));
  q = qmul(ry(wave(2.4) * 3), rx(0.05));
  set(5, q, t);
  for (let i = 0; i < 4; i++) {
    const front = i < 2,
      sd = i % 2 ? -1 : 1;
    const base = front ? add(c, qrot(cq, [sd * 0.2, -0.04, -0.16])) : add(hp, qrot(hq, [sd * 0.17, -0.03, 0.02]));
    const ph = phase + (front ? 0 : Math.PI * 0.8) + (sd > 0 ? 0 : Math.PI * 0.55);
    const along = Math.sin(ph) * 0.26 * pace,
      up = Math.max(0, Math.cos(ph)) * 0.16 * pace;
    const foot: V3 = [sd * 0.3, 0.05 + up + fly * (front ? 0.35 : 0.1), (front ? -0.3 : 0.55) - along + fly * (front ? -0.45 : 0.4)];
    const l = reach(base, dead ? add(base, [sd * 0.1, -0.5, front ? -0.3 : 0.3]) : foot, 0.34, 0.4, [sd * 0.4, 0.3, front ? 0.8 : -0.8]);
    set(6 + i * 2, l.upper, base);
    set(7 + i * 2, l.lower, l.mid);
  }
  return out;
}
/** Hands and forearms in view space, for a grip at `at` along `axis`, reaching from `elbow`. */
export function poseArm(at: V3, axis: V3, elbow: V3, side: 1 | -1, view: Q4): Float32Array {
  const y = norm(axis);
  let z = sub(elbow, at);
  z = sub(z, mul(y, dot(z, y)));
  z = len(z) < 1e-3 ? [0, 0, 1] : norm(z);
  const hq = qbasis(cross(y, z), y, z);
  const wrist = add(at, qrot(hq, [side * 0.014, -0.006, 0.05]));
  const fy = norm(sub(wrist, elbow));
  // The lacquered side of the guard faces up and out.
  let fz: V3 = [side * 0.5, 0.85, -0.1];
  fz = norm(sub(fz, mul(fy, dot(fz, fy))));
  const fq = qbasis(cross(fy, fz), fy, fz);
  const out = new Float32Array(48),
    el = add(wrist, mul(fy, -0.3));
  matrix(out, 0, qmul(view, hq), qrot(view, at));
  matrix(out, 1, qmul(view, fq), qrot(view, wrist));
  matrix(out, 2, qmul(view, fq), qrot(view, el));
  return out;
}
export const angleLerp = (a: number, b: number, k: number) => a + wrap(b - a) * k;

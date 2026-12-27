/**
 * SUNBOUND, Reenacted: the passage out of Orris and the fall that follows, as they are seen. All
 * of it comes from the server's numbers and the clock of the picture on the screen, so everybody
 * sees the same and a skipped picture leaves nothing behind. No rules here.
 */
import { add, clamp, forward, lerp, qmul, qrot, smooth, type Q4, type SunView, type V3 } from "../shared/sunbound.ts";
import type { Frame, Item, Look } from "./sunboundgfx.ts";
import { matrix, rx, ry, rz, single } from "./sunboundpose.ts";
import type { OrrisCtx, OrrisShot } from "./sunboundorris.ts";

const QI: Q4 = [0, 0, 0, 1];
type Spot3 = { x: number; z: number; gy: number };
type Grip = { at: V3; axis: V3; w: number };
const mix = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
/** The sky over Veyra, for a picture that is not at Orris at all: far enough off never to be seen from it. */
const FAR: V3 = [0, 900, -9000],
  STRIKE = 15.6, INSIDE = 16.1;
/** When one world's ring has become the other's dawn. */
export const UNDER = 8.4;

/** The ship on her way down: where, and how she lies. r: seconds into the picture. */
function falling(r: number): { p: V3; q: Q4 } {
  if (r < UNDER) {
    const nose = -1.3 * smooth(0, 1.6, r) + 0.75 * smooth(4, 7, r), roll = 1.5 * smooth(3.4, 5, r);
    return { p: add(FAR, [0, -40 - 26 * r - 9 * r * r, -30 - 30 * r - 11 * Math.max(0, r - 3) ** 2]), q: qmul(rx(nose), rz(roll)) };
  }
  // Under the cloud: level, going north, and then hard over behind the rock.
  const t = r - UNDER, nose = -0.5 * (1 - smooth(0, 2.4, t)) + 0.04 * Math.sin(t), roll = 1.5 * (1 - smooth(0.2, 2.6, t)) - 1.25 * smooth(4.7, 5.5, t) * (1 - 0.4 * smooth(6.4, 7.2, t));
  return { p: add(FAR, [4000 - 70 * smooth(4.7, 7.4, t), -120 - 34 * smooth(0, 2.4, t), -t * 74]), q: qmul(rx(nose), rz(roll)) };
}
/** Cameras for this mission's pictures, in the place's own numbers. */
export function archiveShot(cue: string, r: number, calm: boolean): OrrisShot | null {
  const k = (a: number, b: number) => (calm ? (r < (a + b) / 2 ? 0 : 1) : smooth(a, b, r));
  if (cue !== "r_crown.launch") return null;
  // Out of the passenger's window, back along her side: the world that was taken, and the ships over it.
  if (r < UNDER) return { eye: FAR, at: add(FAR, mix([-2.2, -8.2, 5.6], [-0.9, -7.6, 5.4], k(0.5, 7))), fov: lerp(56, 44, k(3, UNDER)) };
  const cabin = (x: number, y: number, z: number): V3 => add(FAR, [x, y - 400, z]);
  if (r >= 10.3 && r < 11.7) return { eye: cabin(0.75, 1.5, 3.2), at: cabin(-0.3, 1.34, 1.3), fov: 38 };
  if (r < INSIDE) {
    // Bolted to the bent radiator, looking along her back. Nothing about this camera is steady but the bolt.
    const s = falling(r), shake = calm ? 0 : 0.03 * (1 + 5 * Math.exp(-Math.abs(r - STRIKE) * 5)), j = (n: number) => shake * Math.sin(r * (37 + n * 11) + n);
    const eye = add(s.p, qrot(s.q, [-6.2 + j(0), 6.4 + j(1), 23])), up = qrot(s.q, [0, 1, 0]), at = add(s.p, qrot(s.q, [1.8 + j(2), 2.2 + j(3), -12]));
    const d: V3 = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]], yaw = Math.atan2(d[0], -d[2]), side: V3 = [Math.cos(yaw), 0, Math.sin(yaw)];
    const over = up[0] * side[0] + up[1] * side[1] + up[2] * side[2], l = Math.hypot(...d), rise: V3 = [-Math.sin(yaw) * (d[1] / l), Math.hypot(d[0], d[2]) / l, Math.cos(yaw) * (d[1] / l)];
    return { eye, at, fov: 62, roll: calm ? 0 : Math.atan2(-over, up[0] * rise[0] + up[1] * rise[1] + up[2] * rise[2]) };
  }
  const close = k(24.5, 30), in2 = k(16.1, 18.4);
  return { eye: cabin(lerp(0.34, 0.06, close), 1.62, lerp(lerp(2.25, 1.75, in2), 1.36, close)), at: cabin(lerp(0.1, 0.02, close), 1.5, 0.2), fov: lerp(54, 46, close), roll: calm || r > 17.4 ? 0 : 0.07 * Math.exp(-(r - INSIDE) * 3) * Math.sin((r - INSIDE) * 24) };
}
/** How dark a picture is over and above the game's own fade. */
export const archiveDark = (cue: string, r: number) =>
  cue === "r_crown.launch" ? Math.max(1 - smooth(0, 0.5, r), smooth(STRIKE + 0.2, INSIDE - 0.02, r) * (1 - smooth(INSIDE, INSIDE + 0.35, r))) : 0;

export class ArchiveView {
  sky(P: Spot3, look: Look, eye: V3, t: number, low: boolean, r: number): Partial<Frame> {
    look.stars = 0;
    const veil = Math.exp(-(((r - UNDER) / 0.75) ** 2)), y = eye[1] - P.gy - FAR[1], go = t * 40;
    look.haze = lerp(look.haze * 0.8, 0.12, veil);
    if (r >= INSIDE || (r >= 10.3 && r < 11.7)) return { terrain: false };
    return { terrain: false, clouds: { layers: ([[190 - y, 0.86, 1, 7], [260 - y, 0.7, 1, 7.02]] as [number, number, number, number][]).slice(0, low ? 1 : 2), go: [go, 0], wakes: new Float32Array(32).fill(1e5), gap: [1e5, 1e5, 1, 1] } };
  }
  launch(items: Item[], c: OrrisCtx, P: Spot3, r: number, lampsNow: number[]): Grip | null {
    const rel = (x: number, y: number, z: number): V3 => [P.x + x - c.eye[0], P.gy + y - c.eye[1], P.z + z - c.eye[2]],
      put = (mesh: string, q: Q4, o: V3, s = 1, more: Partial<Item> = {}) => void items.push({ mesh: c.mesh(mesh), bones: single(q, o, s), ...more }),
      vast = (mesh: string, q: Q4, o: V3, s = 1, more: Partial<Item> = {}) => put(mesh, q, o, s, { far: true, ...more }),
      lamp = (x: number, y: number, z: number, w: number) => void lampsNow.push(...rel(x, y, z), w),
      mist = (x: number, y: number, z: number, vx: number, vy: number, vz: number, s: number, a: number, life = 1.4, col: V3 = [0.74, 0.84, 0.88]) => c.puff({ x: P.x + x, y: P.gy + y, z: P.z + z, vx, vy, vz, life, s0: s, s1: s * 2.4, r: col[0], g: col[1], b: col[2], a, drag: 0.5 }),
      glow = (x: number, y: number, z: number, s: number, col: V3, a: number) => c.puff({ x: P.x + x, y: P.gy + y, z: P.z + z, life: c.dt * 1.6, s0: s, s1: s, r: col[0], g: col[1], b: col[2], a: -a, drag: 0 }),
      n = (rate: number) => { const w = c.dt * rate * (c.low ? 0.4 : 1); return Math.floor(w) + (Math.random() < w % 1 ? 1 : 0); };
    const o = { lamp }, T = c.t, room: V3 = add(FAR, [0, -400, 0]), cabin = (x: number, y: number, z: number): V3 => rel(room[0] + x, room[1] + y, room[2] + z);
    if (r >= 10.3 && r < 11.7) {
      // The ship has turned over and come back, and the kettle has not moved at all.
      items.push({ mesh: c.mesh("place:heron"), bones: single(QI, cabin(0, 0, 0), 1) });
      put("kettle", ry(0.5), cabin(-0.3, 1.16, 1.3), 1);
      items.push({ mesh: c.mesh("line7"), bones: tall(cabin(-0.3, 1.62, 1.3), 1, 0.012) });
      lamp(room[0] + 0.6, room[1] + 2.2, room[2] + 2.2, 2.4);
      return null;
    }
    if (r < INSIDE) {
      const s = falling(r), over = (l: V3): V3 => add(s.p, qrot(s.q, l));
      vast("heronship", s.q, rel(...s.p), 1);
      {
        const g: V3 = add(FAR, [4000, 0, 0]);
        vast("plateau", ry(0.4), rel(g[0] - 60, g[1] - 330, g[2] - 3000), 1, { shadow: false });
        vast("rockneedle", QI, rel(g[0] + 74, g[1] - 190, g[2] - 455), 1.25, { shadow: false });
        vast("rockneedle", ry(2), rel(g[0] - 190, g[1] - 260, g[2] - 820), 1.4, { shadow: false });
        // The patrol: three of them, going the other way, with one light down.
        const e = r - 11.7;
        if (e > 0) for (let i = 0; i < 3; i++) {
          const m = new Float32Array(16 * 9), q = ry(-Math.PI / 2 + 0.3), p = rel(g[0] - 190 + e * 62 + (i % 2) * 30, g[1] + 70 + i * 9, g[2] - 430 + i * 34);
          for (let b = 0; b < 9; b++) matrix(m, b, q, p);
          items.push({ mesh: c.mesh("inspector24"), bones: m, far: true });
          if (i === 0 && e < 3.9) {
            const src = add(p, [0, -3, 0]), k = smooth(0.4, 1.5, e), aim = rel(...over([-3, 1.4, 6])), to = mix(add(aim, [-60, -20, -40]), aim, k);
            for (let j = 1; j <= (c.low ? 9 : 18); j++) { const u = j / (c.low ? 9 : 18), w = mix(src, to, u); c.puff({ x: w[0] + c.eye[0], y: w[1] + c.eye[1], z: w[2] + c.eye[2], life: c.dt * 1.6, s0: 2 + 9 * u, s1: 2 + 9 * u, r: 0.9, g: 0.94, b: 1, a: -0.07, drag: 0 }); }
            if (k > 0.9) lampAt(o, over([-4.4, 3, 6]), 5);
          }
        }
      }
      // Everything that comes off her comes off backwards.
      const back = over([-4.6, 3.4, 13]);
      for (let i = 0; i < n(22); i++) mist(back[0] + Math.random(), back[1], back[2], 0, 6, 20, 0.5, 0.12, 0.9, [0.3, 0.28, 0.27]);
      const hit = r - STRIKE + 0.12;
      if (hit > 0) {
        const h = over([-3.4, 3, 12]);
        glow(h[0], h[1], h[2], 9 * Math.exp(-hit * 5) + 1, [1, 0.8, 0.5], 0.9);
        lampAt(o, h, 12 * Math.exp(-hit * 4));
        for (let i = 0; i < n(420); i++) c.puff({ x: P.x + h[0], y: P.gy + h[1], z: P.z + h[2], vx: (Math.random() - 0.5) * 34, vy: (Math.random() - 0.3) * 26, vz: Math.random() * 30, life: 0.6, s0: 0.24, s1: 0.04, r: 3, g: 1.3, b: 0.4, a: -0.9, drag: 0.6 });
        for (let i = 0; i < 4; i++) put("whitepanel", qmul(rx(hit * 9 + i), rz(hit * 7)), rel(...add(h, [(i - 1.5) * 9 * hit, 12 * hit, 26 * hit + i])), 1.4);
      }
      return null;
    }
    // ——— two sides of one door ———
    const e = r - INSIDE, shut = smooth(0.5, 1.75, e), knock = (t: number) => Math.max(0, 1 - Math.abs(r - t) * 9), jolt = 0.006 * Math.sin(T * 37);
    items.push({ mesh: c.mesh("place:heron"), bones: single(QI, cabin(0, jolt, 0), 1) });
    put("bulkhead", QI, cabin(0, jolt, 0.5)), put("cabindoor", QI, cabin(lerp(-1.62, 0, shut), jolt, 0.5));
    lamp(room[0] + 0.5, room[1] + 2.3, room[2] + 1.9, 1.7 + 0.4 * Math.sin(T * 23) * (e < 2 ? 1 : 0.15)), lamp(room[0] - 0.5, room[1] + 2.1, room[2] - 1.2, 2.2);
    for (let i = 0; i < n(e < 3 ? 26 : 5); i++) mist(room[0] + (Math.random() - 0.5) * 2, room[1] + 2.4, room[2] + 0.7 + Math.random(), 0, -0.4, 0.3, 0.14, 0.12, 1.4, [0.4, 0.38, 0.36]);
    // Her side. Two taps, with the finger that has no glove on the end of it; and then she has to go and fly.
    const tap = Math.max(knock(18.6), knock(19), 0), go = smooth(26, 27.6, r), hx = 0.1;
    c.person("eska", P.x + room[0] + lerp(0.02, -0.45, go), P.gy + room[1], P.z + room[2] + lerp(-0.02, -1, go), lerp(Math.PI, 0.35, go), { hand: go < 0.5 ? { p: [-hx, 1.52, lerp(-0.36, -0.47, tap)], q: rx(-1.2) } : { p: [0.24, 1.16, -0.5], q: rx(-1.2) }, nod: 0.05, lean: 0.04 + 0.12 * go, stance: 0.5 });
    // His or hers or theirs: Ren's hand, a little too late, and then flat on the pane.
    const reach = smooth(0.2, 0.9, e) * (1 - smooth(1.25, 1.6, e)), flat = smooth(2.2, 3, e), mine = Math.max(knock(22.7), knock(23.1)), z = lerp(lerp(1.05, 0.5, reach), 0.64 - 0.05 * mine, flat);
    return { at: add([P.x, P.gy, P.z], add(room, [0.16, lerp(1.42, 1.5, flat), z])), axis: [0, 1, 0], w: Math.max(reach, flat) };
  }
  /** What is still aboard when the front of the ship has gone. Everything here is from the eye. */
  static fall(items: Item[], c: { mesh: (n: string) => Item["mesh"]; t: number; dt: number; low: boolean; puff: OrrisCtx["puff"]; eye: V3 }, v: SunView, lean: Q4, lever: Float32Array): Grip | null {
    const st = v.st, T = c.t, at = (l: V3): V3 => qrot(lean, l), put = (m: string, q: Q4, l: V3, s = 1, more: Partial<Item> = {}) => void items.push({ mesh: c.mesh(m), bones: single(qmul(lean, q), at(l), s), shadow: false, ...more });
    // The lever has the brake's own knob on it.
    const bone = lever.slice(16, 32), k: V3 = [0, 0.42, 0], knob: V3 = [0, 1, 2].map((i) => bone[i] * k[0] + bone[4 + i] * k[1] + bone[8 + i] * k[2] + bone[12 + i]) as V3;
    items.push({ mesh: c.mesh("amberknob"), bones: single(lean, knob, 1), shadow: false, glow: st > 17.5 && st < 25.5 && !v.props.lever ? 1.1 + 0.4 * Math.sin(T * 6) : 0.22 });
    // The forward cabin, going: a panel of it turns over once in the light.
    if (st < 5.4) {
      const e = Math.max(0, st - 0.5);
      put("whitepanel", qmul(rx(e * 1.7), rz(0.6 + e * 1.1)), [0.5 + e * 1.1, 0.3 + e * 0.75, -3 - e * 5.5], 1.7);
      if (e > 0) put("whitepanel", qmul(rx(-e * 2.3), ry(e)), [-1.2 - e * 1.6, 0.6 + e * 1.5, -3.6 - e * 7.4], 1.3);
    }
    for (let i = 0; i < 5; i++) put("warnlight", QI, [-0.62 + i * 0.31, 0.47 + 0.05 * (2 - Math.abs(i - 2)), -1.66], 1.2, { glow: st < 0.9 + i * 0.8 ? 1 : 0 });
    // It is only a buckle. It does it twice, and then it does it twice again.
    const beat = (st - 5) % 1.7, knock = st > 5 && st < 17 ? Math.max(0, 1 - Math.abs(beat - 0.2) * 10, 1 - Math.abs(beat - 0.52) * 10) : 0;
    put("buckle", rz(-0.12 + 0.2 * knock + 0.02 * Math.sin(T * 9)), [-0.6, 0.2, -1.12], 1);
    const open = smooth(11, 17.2, st) * 0.7 + (st > 26.4 ? 0.9 * smooth(26.4, 26.5, st) : 0), m = new Float32Array(32), cq = qmul(lean, ry(0.5)), o: V3 = [-0.34, -0.6, -1.02];
    matrix(m, 0, cq, at(o)), matrix(m, 1, qmul(cq, rx(-open)), at(add(o, qrot(ry(0.5), [0.13, 0.05, 0.1]))));
    items.push({ mesh: c.mesh("swordcase"), bones: m, shadow: false });
    // The ground, all at once.
    if (st > 26 && st < 31.2) for (let i = 0; i < c.dt * (c.low ? 60 : 190) * smooth(26, 29, st); i++) {
      const p = at([(Math.random() - 0.5) * 4, -1.4 + Math.random() * 0.6, -3.4]), d = at([0, 3.2, 3.4]);
      c.puff({ x: c.eye[0] + p[0], y: c.eye[1] + p[1], z: c.eye[2] + p[2], vx: d[0], vy: d[1] + 34 * 0, vz: d[2], life: 0.5, s0: 0.5, s1: 1.5, r: 0.78, g: 0.56, b: 0.36, a: 0.4, drag: 0 });
    }
    // The hand is where it was, on the glass, until there is no reason for it.
    const w = 1 - smooth(3.6, 5, st);
    return w > 0.01 ? { at: add(c.eye, at([0.16, -0.12, -0.72])), axis: [0, 1, 0], w } : null;
  }
}
const lampAt = (o: { lamp: (x: number, y: number, z: number, w: number) => void }, p: V3, w: number) => o.lamp(p[0], p[1], p[2], w);
/** A model one metre long, stood up and made very long. */
const tall = (o: V3, h: number, thick: number) => new Float32Array([thick, 0, 0, 0, 0, h, 0, 0, 0, 0, thick, 0, ...o, 1]);

export const FALL_WANT = ["whitepanel", "warnlight", "buckle", "swordcase", "amberknob"];
export const LAUNCH_WANT = ["place:heron", "bulkhead", "cabindoor", "rockneedle", "heronship", "kettle", "inspector24", "line7", "plateau", "person:eska", "person:ren:bare", "person:blade1:bare", "person:blade2:bare", "person:blade3:bare", ...FALL_WANT];

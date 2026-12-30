/**
 * SUNBOUND, Reenacted: what moves on the shore and in High Orris: standards that come down, guns
 * that are turned round, a barrier somebody is holding up, water leaving a square, a column that
 * opens. Called by sunboundfront.ts with a kit of things to draw with. Positions are from the
 * middle of the shore; the city's own are moved to where it hangs. No rules here.
 */
import { add, clamp, lerp, qmul, qrot, smooth, type Q4, type V3 } from "../shared/sunbound.ts";
import { CITIES, CITY, CROWN, GATE, HOME, KIDRAIL, NEWFORTY, PORT, SEVEN, landAt, skimmerAt } from "../shared/sunboundshore.ts";
import { DRUM, DRUMS, faceOf, seeded } from "../shared/sunboundfleet.ts";
import { rx, ry, rz } from "./sunboundpose.ts";
import { cityAt } from "./sunboundshoremesh.ts";
import { ENGINES } from "./sunboundcitymesh.ts";
import { isSpire } from "../shared/sunboundspire.ts";
import { flight } from "../shared/sunboundflight.ts";
import { goneFrom } from "../shared/sunboundworld.ts";
import type { Kit } from "./sunboundfront.ts";

const QI: Q4 = [0, 0, 0, 1], TAU = Math.PI * 2;
/** Seconds since the moment a number in the snapshot names, in the stage as it is shown. Long ago for -1 and -9; null when it hasn't happened. */
const since = (k: Kit, key: string): number | null => { const a = k.v.props[key]; return a === undefined || a === 0 ? null : a < 0 ? 99 : Math.max(0, k.st - a); };
/** Smoke going up from something that has stopped working. */
function smoke(k: Kit, x: number, y: number, z: number, s: number, dark = 1) {
  if (Math.random() > k.dt * (k.low ? 3 : 8)) return;
  k.puff({ x: x + (Math.random() - 0.5) * s, y, z: z + (Math.random() - 0.5) * s, vx: 2.4, vy: 2.6 + Math.random() * 1.6, vz: 1, life: 5 + Math.random() * 3, s0: s * 0.7, s1: s * 4, r: 0.09 * dark, g: 0.095 * dark, b: 0.105 * dark, a: 0.42, drag: 0.1 });
}
/** Surf along the beach, and whatever the feet of all those people do to the shallows. */
export function spray(k: Kit, last: Map<string, number>) {
  const e = k.rel(0, 0, 0), x0 = -e[0], z0 = -e[2];
  if (k.v.mission === "r_crown" || Math.abs(z0 - 130) > 260) return;
  for (let i = 0; i < k.dt * (k.low ? 8 : 26); i++) {
    const x = x0 + (Math.random() - 0.5) * 120, z = 118 + Math.random() * 60;
    k.puff({ x, y: 0.12, z, vx: 0.4, vy: 0.7 + Math.random(), vz: -1.6, life: 1.1, s0: 0.3, s1: 1.5, r: 0.55, g: 0.62, b: 0.64, a: 0.2, drag: 0.8, fall: 2 });
  }
  for (const p of k.ranks.around) if (p.z > 84 && p.y < 0.5 && Math.random() < k.dt * 3) {
    k.puff({ x: p.x, y: 0.1, z: p.z, vx: (Math.random() - 0.5) * 2, vy: 1.6, vz: -1, life: 0.5, s0: 0.1, s1: 0.4, r: 0.6, g: 0.67, b: 0.69, a: 0.4, drag: 0.6, fall: 7 });
    if (Math.random() < 0.3) k.ring(p.x, p.z);
  }
  const step = Math.floor(k.v.time * 2.3), v = k.v;
  if (v.speed > 1 && landAt(v.x + e[0] - 0, 0) !== undefined && last.get("step") !== step) {
    last.set("step", step);
    const x = v.x - 30000, z = v.z + 14000;
    if (z > 88 && z < 200) k.ring(x, z);
  }
}
/** A cloth on a pole that has just been cut: over it goes, and the top edge lets go before the rest. */
function standardDown(k: Kit, x: number, z: number, y: number, t: number | null) {
  const o = k.rel(x, y, z), wind = 0.06 * Math.sin(k.t * 1.9);
  const m = new Float32Array(48), set = (i: number, q: Q4, p: V3) => { const e = [q[0], q[1], q[2], q[3]] as Q4, a = qrot(e, [1, 0, 0]), b = qrot(e, [0, 1, 0]), c = qrot(e, [0, 0, 1]); m.set([...a, 0, ...b, 0, ...c, 0, ...p, 1], i * 16); };
  const f = t === null ? 0 : smooth(0.25, 1.9, t), g = t === null ? 0 : smooth(1.1, 3.1, t), h = t === null ? 0 : Math.min(1, Math.max(0, (t - 1.6) / 1.6) ** 2);
  set(0, rz(0.02 * Math.sin(k.t)), o);
  // First the yoke's far end drops and the cloth swings down off it; then the whole sheet slides to the ground.
  const q1 = qmul(rz(0.95 * f + wind * 0.3), rx(0.2 * f)), p1 = add(o, [-0.6 * f, -5.6 * h, 0.6 * f]);
  set(1, q1, p1);
  set(2, qmul(rz(1.25 * f + 0.1 * g), rx(wind + 0.5 * g)), add(o, [-0.4 * f, -6.3 * h, 1.2 * g]));
  k.raw({ mesh: k.c.mesh("ironstandard"), bones: m });
}

export function drawShore(k: Kit) {
  const v = k.v, p = v.props, st = v.stage, T = k.t, year = v.mission === "r_line", won = since(k, "won"), y0 = landAt(PORT.standard.x + 3.4, PORT.standard.z);
  if (v.mission === "r_drop") drums(k);
  // The customs wall: their cloth, or a small one of yours tied to what is left of the pole.
  const cut = year ? 99 : p.standard ? (since(k, "stdAt") ?? 0) : null;
  if (k.vis(k.rel(3.4, 5, 63.5), 12, 900)) {
    if (cut === null || cut < 40) standardDown(k, PORT.standard.x + 3.4, PORT.standard.z, y0, cut);
    else k.put("ironpole", QI, k.rel(PORT.standard.x + 3.4, y0, PORT.standard.z));
    const run = since(k, "runner");
    if (run !== null && run > 1.4) {
      // A year on it comes down, in every ending but one: when the desk is handed over, when the order is signed, when a hand is opened.
      const did = st === "after" && p.end !== undefined && p.end < 3 ? since(k, "did") : null, down = did === null ? 0 : smooth([6.5, 5, 2.4][p.end], [12, 11, 8][p.end], did);
      if (down < 1) k.put("standard:free", qmul(ry(0.4), rz(0.1 + 0.03 * Math.sin(T * 1.7))), k.rel(PORT.standard.x + 3.1, y0 + 2.6 * smooth(1.4, 3, run) * (1 - down) - 1.2 * down, PORT.standard.z + 0.2), 1 - 0.75 * smooth(0.8, 1, down));
    }
  }
  // Rings that have to be held, drawn on the ground itself: brighter with nobody of theirs in them.
  if (st === "wall" && p.stdAt && !p.held) ring(k, PORT.standard, PORT.ring, (p.hold ?? 0) / PORT.hold, !!p.block);
  if (st === "return" && !p.won && v.mission === "r_shore") ring(k, PORT.rail, PORT.railRing, (p.hold ?? 0) / PORT.railHold, !!p.block);
  // Bells along the wall, and what a volley looks like before it is one.
  const bell = since(k, "bellAt"), swing = bell !== null && bell < 4 ? 0.5 * Math.sin(bell * 9) * Math.exp(-bell) : 0;
  for (const x of [-22, 22, -60]) k.put("wallbell", rx(swing), k.rel(x, 6.5, PORT.customs.z));
  k.put("wallbell", rx(swing), k.rel(PORT.battery.x - 14, PORT.plateau, 24));
  if (bell !== null && bell < 1.6 && !year) {
    const f = smooth(0, 0.3, bell) * (1 - smooth(1, 1.6, bell));
    for (let i = 0; i < 7; i++) { const x = -40 + i * 13.4; if (Math.abs(x) > 7) k.line([x - 2.6, 4.6, 58.1], [x + 2.6, 4.6, 58.1], 0.24, 0.24, [6 * f, 3.4 * f, 1.4 * f], [6 * f, 3.4 * f, 1.4 * f]), k.line([x, 0.12, 60], [x + 1, 0.12, 78], 0.4, 1.7, [1.3 * f, 0.7 * f, 0.3 * f], [0.1 * f, 0.05 * f, 0.02 * f]); }
  }
  // ——— the yard ———
  if (!year) {
    const s = p.skim ?? 0, sz = skimmerAt(s), run = !!(p.clamp0 && p.clamp1), up = run ? 0.42 + 0.05 * Math.sin(T * 2.2) : 0;
    k.two("skimmercar", QI, k.rel(PORT.skimmer.x, PORT.low + up, sz), QI, k.rel(PORT.skimmer.x, PORT.low + up, sz));
    if (run) { k.lamp(PORT.skimmer.x, PORT.low + 1.3, sz - 6, 1.2); if (s > 0 && s < 1) for (const w of [-1, 1]) k.puff({ x: PORT.skimmer.x + w * 2.6, y: PORT.low + 0.1, z: sz + Math.random() * 3, vx: w * 4, vy: 0.5, vz: 0, life: 0.7, s0: 0.3, s1: 1.3, r: 0.5, g: 0.56, b: 0.58, a: 0.22, drag: 2 }); }
    for (const c of PORT.clamps) {
      const age = p[c.id] ? k.c.age(c.id) : -1, e = age < 0 ? 0 : Math.min(1, age / 0.5) ** 2, w = c.x < PORT.skimmer.x ? Math.PI / 2 : -Math.PI / 2, o = k.rel(c.x, PORT.low, c.z), q = ry(-w + Math.PI);
      k.two("redclamp", q, o, qmul(q, rx(-1.2 * e)), add(o, [0, -0.5 * e, 0]), { glow: age < 0 ? 1 + 0.5 * Math.sin(T * 4) : 0.15 });
    }
    const sh = since(k, "shutterAt"), d = p.shutter ? smooth(0, 1.2, sh ?? 99) * 4.5 : 0, w = k.rel(PORT.shutter.x, PORT.low, PORT.shutter.z);
    k.two("yardshutter", ry(-0.5 * d * 0.2), add(w, [-d, 0, -d * 0.1]), ry(0.5 * d * 0.2), add(w, [d, 0, -d * 0.1]));
    if (sh !== null && sh < 1.5) for (let i = 0; i < k.dt * 60; i++) k.puff({ x: PORT.shutter.x + (Math.random() - 0.5) * 9, y: 2 + Math.random() * 3, z: PORT.shutter.z, vx: (Math.random() - 0.5) * 5, vy: 1, vz: -6, life: 1.4, s0: 0.5, s1: 2.4, r: 0.25, g: 0.25, b: 0.26, a: 0.35, drag: 1 });
  } else for (let i = 0; i < 3; i++) k.put("slunghull:" + i, ry(0.2 * i), k.rel(-86 + i * 18, 4.6 + 0.05 * Math.sin(T + i), 6 + (i % 2) * 7), 0.62);
  // ——— the battery ———
  const turned = year ? 1 : p.battery ? 1 : (p.turned ?? 0), top = k.rel(PORT.battery.x, PORT.plateau, PORT.battery.z);
  if (k.vis(top, 24, 2400)) {
    k.put("longguns", ry(Math.PI * smooth(0, 1, turned) + (year ? 0.4 : 0)), top);
    k.put("spindle", ry((p.pull ?? 0) * 0.9 + turned * 6), k.rel(PORT.spindle.x, PORT.plateau, PORT.spindle.z));
    // Until they are turned round they fire at the ships; afterwards the other way.
    if (!year && st !== "return" && !isSpire(st) && v.mission === "r_shore") {
      const w = 4.4, n = Math.floor(T / w), u = T - n * w, back = turned >= 1;
      if (u < 1.4 && (!back || seeded(n, 7) < 0.6)) {
        const s = back ? -1 : 1, from: V3 = [PORT.battery.x + (n % 2 ? 1.5 : -1.5), PORT.plateau + 11, PORT.battery.z + 16 * s], to: V3 = back ? [-120 + 240 * seeded(n, 8), 40, -420] : [-300 + 600 * seeded(n, 8), 160, 900];
        shot(k, from, to, u / 1.4, 70);
        if (u < 0.16) k.burst(from[0], from[1], from[2], 22), k.puff({ x: from[0], y: from[1], z: from[2], vz: 12 * s, life: 0.3, s0: 2.4, s1: 6, r: 6, g: 3, b: 1.2, a: -0.8, drag: 1 });
      }
    }
  }
  // ——— the rail ———
  if (st === "return" && v.mission === "r_shore") {
    const t = since(k, "train");
    if (t !== null) {
      const u = 1 - (1 - clamp(t / 7.4, 0, 1)) ** 2, z = lerp(PORT.train.z0, PORT.train.z1 - 14, u), y = landAt(0, z) + 0.05;
      k.put("landcarrier", ry(Math.PI), k.rel(0, y, z));
      // When the rail is nearly held its lights go out, one length after another, toward the sea.
      const dark = clamp(((p.hold ?? 0) / PORT.railHold - 0.8) * 5, 0, 1) * 3.4;
      for (let i = 0; i < 3; i++) if (dark < i + 1) for (const s of [-1, 1]) k.line([s * 2.46, y + 3.5, z + 10 - i * 8], [s * 2.46, y + 3.5, z + 4 - i * 8], 0.06, 0.06, [2.2, 2, 1.5], [2.2, 2, 1.5]);
      k.lamp(0, y + 3, z + 16, (9 + 12 * (1 - u)) * (dark > 0.4 ? 0.05 : 1));
      const f = dark > 0.4 ? 0.02 : t < 9 ? 1 : 0.5;
      // One straight bar of light down the line, and the lamp itself.
      const far = Math.min(150, k.v.z - k.rel(0, 0, 0)[2] - k.c.eye[2] - z - 22);
      if (far > 8) k.line([0, y + 2.6, z + 13.4], [0, 2, z + 13.4 + far], 0.2, 0.5, [0.34 * f, 0.37 * f, 0.42 * f], [0, 0, 0]);
      k.puff({ x: 0, y: y + 2.6, z: z + 13.6, life: k.dt * 1.5, s0: 2.2, s1: 2.2, r: 5, g: 5.3, b: 5.8, a: -0.9 * f, drag: 0 });
      for (let i = 0; i < k.dt * 40; i++) k.puff({ x: (Math.random() - 0.5) * 5, y: y + 0.3, z: z + 10 - Math.random() * 24, vx: (Math.random() - 0.5) * 4, vy: 0.6, vz: u < 1 ? 10 : 1, life: 1, s0: 0.4, s1: 1.8, r: 0.5, g: 0.55, b: 0.58, a: 0.16, drag: 1.4 });
    }
  }
  // Shells going over, and fires that are still burning behind the wall. Not on you: over you.
  if (v.army && won === null && v.mission === "r_shore" && !["r_crown"].includes(v.mission)) {
    for (let i = 0; i < (k.low ? 3 : 6); i++) {
      const w = 2.2 + 1.7 * seeded(i, 11), n = Math.floor(T / w + i * 0.3), u = T / w + i * 0.3 - n, ours = i % 2 === 0, x = -220 + 440 * seeded(n, 12 + i), a: V3 = ours ? [x * 1.4, 34, 420] : [x, 18, -20], b: V3 = ours ? [x + 30, 5, -30 - 60 * seeded(n, 14 + i)] : [x * 1.3, 0, 150 + 90 * seeded(n, 15 + i)];
      const high = ours ? 46 : 60, id = i * 100003 + n, end = landing(k, id, a, b, high), near = Math.hypot(end.p[0] - (v.x - k.at[0]), end.p[2] - (v.z - k.at[2])) < 16;
      // Nothing that is only a picture comes down on a player.
      if (near) continue;
      if (u < end.u) shot(k, a, b, u, high, ours ? [1.5, 2.6, 3.4] : [4, 2, 0.8]);
      else if (!end.done) { end.done = true; if (u < end.u + 0.2) k.havoc.go(k, end.p, 2.3, { ground: end.on !== "stone", of: "earth", soot: 0.7 }); }
    }
    for (const [x, z, s] of [[-24, 34, 2], [30, -4, 1.6], [-52, 48, 1.7], [88, 20, 2.4], [-150, 46, 2.6]] as const) smoke(k, x, landAt(x, z) + 6, z, s);
  }
  if (year) yearOn(k);
  if (k.cue === "r_shore.victory") for (let i = 0; i < 34; i++) {
    // The whole coast, lit by the lamps of ships that are down.
    const x = -820 + i * 50, z = 104 + 26 * seeded(i, 21);
    k.puff({ x, y: 4, z, life: k.dt * 1.5, s0: 3.4, s1: 3.4, r: 2.6, g: 1.7, b: 0.9, a: -0.4, drag: 0 });
  }
}
type End = { u: number; p: V3; on: string; done: boolean };
const ends = new Map<number, End>();
/** Where a shell really comes down: the first thing in its way. Worked out once for each. */
function landing(k: Kit, id: number, a: V3, b: V3, high: number): End {
  let e = ends.get(id);
  if (!e) {
    const f = flight([k.at[0] + a[0], k.at[1] + a[1], k.at[2] + a[2]], [k.at[0] + b[0], k.at[1] + Math.max(0, landAt(b[0], b[2])), k.at[2] + b[2]], high, goneFrom(k.v));
    ends.set(id, (e = { u: f.u, p: [f.p[0] - k.at[0], f.p[1] - k.at[1], f.p[2] - k.at[2]], on: f.on, done: false }));
    if (ends.size > 40) ends.delete(ends.keys().next().value!);
  }
  return e;
}
/** A line of fire on its way over, k of the way there, as high as its arc. */
function shot(k: Kit, a: V3, b: V3, u: number, high: number, c: V3 = [5, 2.7, 1.1]) {
  if (u < 0 || u > 1) return;
  const at = (q: number): V3 => [lerp(a[0], b[0], q), lerp(a[1], b[1], q) + high * 4 * q * (1 - q), lerp(a[2], b[2], q)], s = Math.max(0, u - 0.07);
  k.line(at(s), at(u), 0.12, 0.42, [c[0] * 0.06, c[1] * 0.06, c[2] * 0.06], c);
}
function ring(k: Kit, at: { x: number; z: number }, r: number, done: number, block: boolean) {
  const y = Math.max(0.06, landAt(at.x, at.z)) + 0.07, o = k.rel(at.x, y, at.z), glow = block ? 0.35 + 0.3 * Math.sin(k.t * 7) : 1;
  k.put("holdring", ry(k.t * 0.03), o, r, { shadow: false, glow });
  // How much of it is done runs round the inside.
  const n = 40, on = Math.floor(clamp(done, 0, 1) * n);
  for (let i = 0; i < on; i++) { const a = (i / n) * TAU - Math.PI / 2, b = ((i + 0.8) / n) * TAU - Math.PI / 2, q = r * 0.955; k.line([at.x + Math.cos(a) * q, y + 0.03, at.z + Math.sin(a) * q], [at.x + Math.cos(b) * q, y + 0.03, at.z + Math.sin(b) * q], 0.07, 0.07, [1.6, 1.25, 0.6], [1.6, 1.25, 0.6]); }
}
/** The two harbour guns on their headlands, and what is let through once they stop. */
function drums(k: Kit) {
  const p = k.v.props, T = k.t, fly = p.fly ?? 999;
  if (k.v.stage !== "exit" && fly < 88) return;
  DRUMS.forEach((d, i) => {
    const o = k.rel(d.x, d.y, d.z);
    if (!k.vis(o, 60, 3200)) return;
    const dead = since(k, d.id), hits = p["dh" + i] ?? 0, open = dead === null ? faceOf(i, T) : 0, spin = dead === null ? (1 - open) * (hits >= DRUM.crack ? 1.5 : 2.6) : 1.9 + Math.min(dead, 3) * 0.5, sag = dead === null ? 0 : smooth(0.5, 3.4, dead) * 9, q = ry(d.x < 0 ? -0.35 : 0.35);
    k.put("drumbase", q, o, 1, { far: true });
    k.two("drumwheel", qmul(q, rx(-spin)), add(o, [0, -sag, 0]), qmul(q, qmul(rx(spin * (hits >= DRUM.crack ? 0.5 : 1)), rz(hits >= DRUM.crack ? 0.07 : 0))), add(o, [0, -sag * 1.2, 0]), { glow: dead === null ? 0.25 + 1.5 * open : 0.12, far: true });
    if (dead !== null) {
      k.put("drumknot", qmul(q, rx(Math.min(dead, 4) * 2)), add(o, [0, -8 - sag, 14]), 1.6, { glow: 3 * Math.exp(-dead * 0.25) + 0.2 });
      smoke(k, d.x, d.y + 10, d.z, 9);
      if (dead < 0.9) for (let j = 0; j < 8; j++) k.puff({ x: d.x, y: d.y, z: d.z + 16, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.2) * 40, vz: Math.random() * 40, life: 1.4, s0: 5, s1: 16, r: 6, g: 2.4, b: 0.7, a: -0.6, drag: 1.4 });
      return;
    }
    if (open > 0.15) {
      k.burst(d.x, d.y, d.z + 34, 60 * open);
      k.puff({ x: d.x, y: d.y, z: d.z + 25, life: k.dt * 1.5, s0: 36 * open, s1: 36 * open, r: 3, g: 1.3, b: 0.4, a: -0.5, drag: 0 });
      // Slow falling arcs, out over the ships.
      for (let j = 0; j < 7; j++) { const u = (T * 0.55 + j / 7) % 1, n = Math.floor(T * 0.55 + j / 7); shot(k, [d.x, d.y, d.z + 22], [d.x * 0.2 + (seeded(n, 31 + j) - 0.5) * 700, 6, 900 + 500 * seeded(n, 41 + j)], u, 90, [5 * open, 2.4 * open, 0.8 * open]); }
    }
  });
  // One line of light along the sea.
  if (fly > 104 && fly < 150) { const x = lerp(520, -760, (fly - 104) / 46), z = 330 + 40 * Math.sin(x * 0.01); k.put("seaskimmer", ry(Math.PI / 2), k.rel(x, 0.4, z)); k.line([x + 3, 0.5, z], [x + 90, 0.2, z], 0.5, 3.5, [2.6, 2.8, 2.9], [0.05, 0.06, 0.06]); }
}
/** What each ending leaves by the arch. */
function lastThing(k: Kit, did: number | null) {
  const end = k.v.props.end, dz = HOME.deed.z - 0.2, y = landAt(-1.9, dz), on = (x: number, h: number, z: number): V3 => k.rel(x, y + h, z);
  if (end === 0 || end === 1) k.put("postdesk", QI, on(-1.9, 0, dz));
  if (end === 0) {
    // The book goes to whoever is first in line.
    const u = did === null ? 0 : smooth(2.6, 5.4, did);
    k.put("customsbook", qmul(ry(1.4 + 1.5 * u), rx(-0.5 * u)), k.rel(lerp(-1.9, 2.36, u), lerp(y + 0.92, landAt(2.4, 92) + 1.06, u) + 0.35 * Math.sin(Math.PI * u), lerp(dz, 91.7, u)));
  }
  if (end === 1) {
    const u = did === null ? 0 : smooth(0, 0.7, did);
    k.put("receipt", rx(-Math.PI / 2), on(-1.9, 0.935, dz), 1.5);
    k.put("commandseal", QI, on(-1.9 + 0.12 * u, 0.94 + 0.2 * Math.sin(Math.PI * u), dz - 0.05 + 0.52 * u), 0.9);
  }
  if (end === 3) {
    const q = ry(-Math.PI / 2), o = k.rel(NEWFORTY.x, landAt(NEWFORTY.x, NEWFORTY.z), NEWFORTY.z), at = (p: V3) => add(o, qrot(q, p));
    k.host("hull:transport", o, q, 1, 0.2);
    k.host("hullfeet", o, q);
    k.host("digit:4", at([3.34, 3.7, -4]), qmul(q, ry(Math.PI / 2)), 2.2);
    k.host("digit:0", at([3.34, 3.7, -5.6]), qmul(q, ry(Math.PI / 2)), 2.2);
    k.put("crewnames", qmul(q, ry(Math.PI / 2)), at([3.42, 2.05, 3.4]));
  }
}
/** A year on. */
function yearOn(k: Kit) {
  const v = k.v, p = v.props, st = v.stage, near = (x: number, z: number, r = 70) => { const e = k.rel(x, 0, z); return Math.hypot(e[0], e[2]) < r; };
  if (st === "cutoff") HOME.wheels.forEach((w, i) => {
    const o = k.rel(w.x, 1.5 + 1.55, w.z - 0.2);
    k.put("wheelring", QI, o);
    k.put("gatewheel", rz(-((p["ring" + i] ?? HOME.start[i]) / 5) * TAU), add(o, [0, 0, 0.04]));
  });
  if (near(HOME.table.x, HOME.table.z)) for (let i = 0; i < 6; i++) if (p["city" + i] !== undefined && st === "vote") { const x = HOME.table.x + (i - 2.5) * 2; k.puff({ x, y: PORT.mid + 2.9, z: HOME.table.z - 5, life: k.dt * 1.5, s0: 0.7, s1: 0.7, r: 3, g: 1.9, b: 0.8, a: -0.8, drag: 0 }); }
  const folk = ["folk", "folk2", "dockhand", "teacher"];
  // People about their day: they look round at whoever is passing, and go on with it.
  const spots: [number, number, number][] = st === "after" ? Array.from({ length: 14 }, (_, i) => [2.4 + (i % 2) * 1.1, 92 + i * 1.25, 0]) : st === "vote" ? Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * TAU; return [HOME.table.x + Math.cos(a) * 5.4, HOME.table.z + Math.sin(a) * 3.8, Math.atan2(-Math.cos(a), Math.sin(a))]; }) : [[-31.8, 6.6, 1.2], [-9, 26, 0.2], [9.6, 20.4, 2.8], [-8, 5.4, -0.6], [31.8, 21.6, -1], [8, -4, 1.7], [-19, 38, 2], [5.2, 99.4, 1.2]];
  const did = st === "after" ? since(k, "did") : null, hollow = p.end === 2 && did !== null;
  spots.forEach(([x, z, h], i) => {
    if (!near(x, z)) return;
    const e = k.rel(x, 0, z), d = Math.hypot(e[0], e[2]), to = Math.atan2(-e[0], e[2]), off = Math.atan2(Math.sin(to - h), Math.cos(to - h)), look = d < 7 ? clamp(off, -1.2, 1.2) : 0.25 * Math.sin(k.t * 0.5 + i);
    k.person(folk[i % 4], x, Math.max(0, landAt(x, z)), z, h, { turn: look, nod: 0.08 + 0.05 * Math.sin(k.t * 0.9 + i), lean: 0.03, stance: 0.4, left: hollow && did > 1.4 + (i ? 2.4 + i * 0.35 : 0) ? [-0.34, 1.5, -0.36] : i % 3 ? undefined : [-0.18, 1.06, -0.3] });
  });
  // A child leaning on the rail by the street, who has learned something from the people that came.
  if (st === "inspect" && near(KIDRAIL.x, KIDRAIL.z)) {
    const y = PORT.mid, a = KIDRAIL.z - KIDRAIL.w / 2, b = KIDRAIL.z + KIDRAIL.w / 2, iron: V3 = [0.05, 0.045, 0.04], u = since(k, "kid");
    for (const h of [KIDRAIL.h, 0.5]) k.put("railbar", QI, k.rel(KIDRAIL.x, y + h, KIDRAIL.z));
    for (let i = 0; i < 4; i++) k.put("railpost", QI, k.rel(KIDRAIL.x, y, lerp(a, b, i / 3)));
    const e = k.rel(KIDRAIL.kid.x, 0, KIDRAIL.kid.z), to = Math.atan2(-e[0], e[2]), h = -Math.PI / 2, off = clamp(Math.atan2(Math.sin(to - h), Math.cos(to - h)), -1.2, 1.2);
    // Two knocks, then still, listening for the answer; and a wave once it has come.
    const knock = u === null || u > 0.7 ? 0 : 0.09 * Math.abs(Math.sin((u / 0.3) * Math.PI)), got = u === null ? 0 : smooth(1.5, 1.9, u) * (1 - smooth(4.2, 4.8, u));
    k.person("folk2", KIDRAIL.kid.x, y, KIDRAIL.kid.z, h, { scale: 0.68, turn: off, nod: 0.05, lean: 0.1, stance: 0.3, left: [-0.2, 1.36, -0.46], hand: { p: [0.2 + 0.1 * got, 1.38 + knock + 0.5 * got, -0.46 + 0.2 * got + 0.05 * got * Math.sin(k.t * 9)], q: rx(-1.2) } });
  }
  if (st === "after") lastThing(k, did);
  const w = p.whistle ? since(k, "whistle") : null;
  if (st === "after") k.put("claybird", ry(k.t * 0.2), k.rel(0, 4.4 + 0.04 * Math.sin(k.t), PORT.arch.z), w !== null ? 0.4 : 0.34);
}

// ——— High Orris ———
export function drawCity(k: Kit, P: V3) {
  const v = k.v, p = v.props, st = v.stage, T = k.t, Y = CROWN.up, Z = CROWN.z, rel = (x: number, y: number, z: number) => k.rel(x, Y + y, z + Z), puff: Kit["puff"] = (q) => k.puff({ ...q, y: q.y + Y, z: q.z + Z }), line = (a: V3, b: V3, wa: number, wb: number, ca: V3, cb: V3) => k.line([a[0], a[1] + Y, a[2] + Z], [b[0], b[1] + Y, b[2] + Z], wa, wb, ca, cb),
    after = ["marshal", "claim", "record", "passage"].includes(st), claimed = st === "record" || st === "passage";
  void P;
  // The barrier, with Tavi under it, and the arch that lies down in the street.
  const up = p.barrier ? smooth(0, 0.8, since(k, "barrierAt") ?? 99) * 2.6 : st === "bridge" ? 0.35 * smooth(0, 8, p.liftAt ?? 0) + 0.03 * Math.sin(T * 13) * (p.liftAt ? 1 : 0) : 0;
  if (up < 2.55) k.put("barrier", QI, rel(CITY.barrier.x, up, CITY.barrier.z));
  const fell = p.arch ? (since(k, "archAt") ?? 99) : null, e = fell === null ? 0 : Math.min(1, (fell / 1.3) ** 2.4), rock = fell !== null && fell > 1.3 && fell < 3 ? 0.03 * Math.sin((fell - 1.3) * 18) * Math.exp(-(fell - 1.3) * 4) : 0, a = rx(-(Math.PI / 2 - 0.02) * e + rock);
  k.two("greatarch", a, rel(0, 0, CITY.gate.z), a, rel(0, 0, CITY.gate.z));
  if (fell !== null && fell > 1.2 && fell < 2) for (let i = 0; i < k.dt * 160; i++) puff({ x: (Math.random() - 0.5) * 14, y: 0.3, z: CITY.gate.z - 9 + Math.random() * 9, vx: (Math.random() - 0.5) * 12, vy: 1 + Math.random() * 2, vz: (Math.random() - 0.5) * 6, life: 1.8, s0: 0.6, s1: 3.4, r: 0.4, g: 0.42, b: 0.44, a: 0.4, drag: 1.5 });
  if (["bridge", "square"].includes(st)) CITY.wheels.forEach((w, i) => {
    const o = rel(w.x, 1.55, w.z - 0.2), n = p.arch ? GATE.meet[i] : (p["ring" + i] ?? GATE.start[i]);
    k.put("wheelring", QI, o);
    k.put("gatewheel", rz(-(n / GATE.stops) * TAU), add(o, [0, 0, 0.04]));
  });
  // The two last standards.
  CITY.standards.forEach((s) => {
    const age = p[s.id] ? (after ? 99 : k.c.age(s.id)) : -1, f = age < 0 ? 0 : Math.min(1, (age / 1.5) ** 2), o = rel(s.x, 0, s.z);
    k.two("laststandard", QI, o, qmul(ry(s.x < 0 ? 0.5 : -0.4), rx(f * 1.5)), add(o, qrot(rx(f * 1.5), [0, 0, 0])), { shadow: true });
    // A red lamp on top and a warm one at the cut, until it is cut.
    if (age < 0) k.lamp(s.x, Y + 1.3, s.z + 0.5 + Z, 1.1 + 0.3 * Math.sin(T * 4));
    if (age > 1.3 && age < 1.6) for (let i = 0; i < 6; i++) puff({ x: s.x, y: 0.1, z: s.z + 3 + Math.random() * 4, vx: (Math.random() - 0.5) * 6, vy: 3, vz: (Math.random() - 0.5) * 6, life: 0.7, s0: 0.2, s1: 0.8, r: 0.6, g: 0.66, b: 0.7, a: 0.5, drag: 0.8, fall: 8 });
  });
  // Six streams running to the middle as the square empties.
  const dr = since(k, "drain");
  if (dr !== null && dr < 7) for (let i = 0; i < 6; i++) {
    const g = (i / 6) * TAU + 0.26, f = smooth(0, 0.8, dr) * (1 - smooth(4.6, 7, dr)), at = (r: number): V3 => [CITY.column.x + Math.sin(g) * r, 0.09, CITY.column.z + Math.cos(g) * r];
    for (let j = 0; j < 5; j++) { const u = 1 - ((T * 0.7 + j / 5 + i * 0.13) % 1); line(at(2 + 26 * u), at(2 + 26 * Math.min(1, u + 0.12)), 0.05, 0.12, [0.5 * f, 0.62 * f, 0.68 * f], [0.04 * f, 0.05 * f, 0.05 * f]); }
  }
  // ——— the column ———
  const slot = since(k, "slot"), push = since(k, "push"), rises = since(k, "rises"), r = rises === null ? 0 : smooth(0, 3.4, rises), turn = push === null ? 0 : claimed ? 2 : smooth(0, 2.6, push) * 2, o = rel(CITY.column.x, 2.4 * r, CITY.column.z);
  k.two("signalcolumn", QI, o, ry(turn), claimed || r ? rel(CITY.column.x, 0, CITY.column.z) : o);
  if (slot !== null || claimed) k.put("fleetseal", QI, add(o, [0, 1.72, 1.16]));
  if (st === "claim" && !p.sealed) k.put("commandseal", ry(T * 0.1), rel(CITY.seal.x, 0.03, CITY.seal.z), 1.5);
  const slide = since(k, "sealAt");
  if (st === "marshal" && slide !== null) { const u = 1 - (1 - clamp(slide / 1.8, 0, 1)) ** 3; k.put("commandseal", ry(u * 14), rel(lerp(12, CITY.seal.x, u), 0.03, lerp(-6, CITY.seal.z, u)), 1.5); }
  const cities = claimed ? 6 : (p.cities ?? 0);
  if (r > 0.05) {
    for (let i = 0; i < 6; i++) {
      const at = since(k, "city" + i), lit = claimed ? 1 : at === null ? 0 : smooth(0, 0.4, at), hit = at === null || claimed ? 0 : Math.exp(-at * 1.6);
      if (lit) k.put("columnband", QI, add(o, [0, 2.1 + i * 1.04, 0]), 1 - i * 0.045, { shadow: false, glow: lit * (0.4 + 2.4 * hit) });
      relief(k, i, r, i < cities, hit);
      // Each answer comes in from where it lives: a line of light over the roofs.
      if (hit > 0.05) { const c = cityAt(i), b: V3 = [CITY.column.x, 2.4 * r + 2.6 + i * 1.04, CITY.column.z], from: V3 = [c[0], c[1] + 40 - Y, c[2] - Z]; line(from, b, 5 * hit, 0.12, [1.4 * hit, 0.8 * hit, 0.3 * hit], [6 * hit, 4 * hit, 1.6 * hit]); }
    }
    k.lamp(CITY.column.x, Y + 5.6 + 2.4 * r, CITY.column.z + 2.4 + Z, 0.8 + cities * 0.7);
  }
  // The iron relay that has been saying it in your voice.
  if (st === "square" || st === "bridge") k.lamp(CITY.relay.x + 1.6, Y + 2.6, CITY.relay.z + Z, 1.5 + 0.8 * Math.sin(T * 11) * Math.sin(T * 3.1));
  // The square leans, an engine is burning, and the lanes of loose stone are on their way.
  if (st === "marshal" && p.tilt && !p.silent) { const g = ENGINES[3]; for (let i = 0; i < k.dt * 30; i++) puff({ x: g[0] * 0.4, y: -10, z: g[2] * 0.4, vx: (Math.random() - 0.5) * 14, vy: 16 + Math.random() * 12, vz: (Math.random() - 0.5) * 14, life: 2.4, s0: 4, s1: 15, r: 1.6, g: 0.5, b: 0.12, a: 0.34, drag: 0.6 }); }
  if (["bridge", "square", "marshal"].includes(st) && !p.silent) for (let i = 0; i < (k.low ? 2 : 5); i++) {
    const w = 1.9 + seeded(i, 51), n = Math.floor(T / w + i * 0.4), u = T / w + i * 0.4 - n, g = seeded(n, 52 + i) * TAU, h = g + 2.4 + seeded(n, 53 + i);
    k.line([Math.sin(g) * 170, Y + 24, Z + Math.cos(g) * 170], [Math.sin(g) * 170 + (Math.sin(h) - Math.sin(g)) * 170 * Math.min(1, u + 0.05), Y + 24 + 30 * u * (1 - u), Z + Math.cos(g) * 170 + (Math.cos(h) - Math.cos(g)) * 170 * Math.min(1, u + 0.05)], 0.02, 0.22, [0, 0, 0], i % 2 ? [1.2, 2.2, 3] : [3.4, 1.7, 0.7]);
  }
  // People who live here, under the arches with what they could carry.
  if (st !== "climb") residents(k, claimed);
  if (st === "record") {
    const t = since(k, "receipt");
    if (t !== null && t < 24) k.put("receipt", qmul(ry(0.2), rx(-0.5)), rel(1.62, lerp(1.9, 1.28, smooth(0, 1.4, t)), -30.1), 1.25, { shadow: false });
  }
  // The Pale Heron on her ledge, with nowhere to be proud of going.
  if (st === "passage" || k.cue === "r_crown.launch" || p.heronAt) {
    const off = k.cue === "r_crown.launch" ? smooth(1, 12, k.r) : 0;
    if (k.cue !== "r_crown.launch") k.put("heronship", ry(Math.PI / 2), rel(CITY.heron.x + 17.5, -1.2 + 0.06 * Math.sin(T * 0.8) + off, CITY.heron.z));
    if (v.props.sabre) k.put("swordcase", ry(0.3), rel(CITY.heron.x + 9, 0.5, CITY.heron.z + 1.2));
  }
}
/** The world, unfolded over the column: a disc of the sea with six places standing up out of it. */
function relief(k: Kit, i: number, r: number, on: boolean, hit: number) {
  const a = CITIES[i].a, c: V3 = [CITY.column.x, CROWN.up + 11.8 * r, CITY.column.z + CROWN.z], q = (rad: number, g: number, y = 0): V3 => [c[0] + Math.sin(g) * rad, c[1] + y, c[2] - Math.cos(g) * rad], w = r * r;
  const f = (on ? 1.5 : 0.35) + 3 * hit;
  for (let j = 0; j < 6; j++) { const g0 = a - 0.5 + j * 0.17; k.line(q(3.6 * w, g0), q(3.6 * w, g0 + 0.15), 0.02, 0.02, [0.5 * f, 0.36 * f, 0.18 * f], [0.5 * f, 0.36 * f, 0.18 * f]); }
  k.line(q(2.6 * w, a), q(2.6 * w, a, 0.35 + (on ? 0.6 : 0)), 0.05, 0.02, [1.5 * f, 0.95 * f, 0.4 * f], [2 * f, 1.3 * f, 0.6 * f]);
  if (on) k.line(c, q(2.6 * w, a), 0.015, 0.03, [0.7 * f, 0.45 * f, 0.2 * f], [1.6 * f, 1 * f, 0.4 * f]);
  if (hit > 0.02) for (let j = 0; j < 14; j++) { const g0 = (j / 14) * TAU, s = (1 - hit) * 1.2; const p0 = q(2.6 * w, a), u = (g: number): V3 => [p0[0] + Math.sin(g) * s, p0[1], p0[2] + Math.cos(g) * s]; k.line(u(g0), u(g0 + 0.4), 0.02, 0.02, [2 * hit, 1.3 * hit, 0.5 * hit], [2 * hit, 1.3 * hit, 0.5 * hit]); }
}
const HOMELESS: readonly (readonly [number, number, number])[] = [[-31, -2, 1.5], [-31.4, 3, 1.4], [-30.6, 6.4, 1.8], [30.8, -14, -1.5], [31.2, -10.6, -1.4], [30.4, 2.4, -1.7], [31, 6, -1.5], [-30.8, -20, 1.4], [-31.2, -23.4, 1.7], [30.9, -20, -1.4], [-20, 21.4, 0.1], [18, 21.6, -0.1]];
function residents(k: Kit, open: boolean) {
  const v = k.v, crowd = v.props.crowd ?? 0, styles = ["folk", "folk2", "teacher", "dockhand"], up = v.stage === "marshal" && !v.props.silent;
  HOMELESS.forEach(([x, z, h], i) => {
    // Once they are asked, they come out from under the arches; once they are not, they wait where they are.
    const out = open && crowd === 1 ? 0.55 : open && crowd === 2 ? 0.12 : 0, px = lerp(x, x * 0.25, out), pz = lerp(z, -26 + (z + 26) * 0.35, out), to = Math.atan2(CITY.column.x - px, -(CITY.column.z - pz)), e = k.rel(px, CROWN.up, pz + CROWN.z), d = Math.hypot(e[0], e[2]);
    if (d > 60) return;
    const face = out > 0.3 ? to : h, eye = Math.atan2(-e[0], e[2]), look = d < 8 ? clamp(Math.atan2(Math.sin(eye - face), Math.cos(eye - face)), -1.1, 1.1) : 0.3 * Math.sin(k.t * 0.4 + i * 2);
    k.person(styles[i % 4], px, CROWN.up, pz + CROWN.z, face, { turn: look, crouch: up ? 0.34 : 0, lean: up ? 0.24 : 0.04, nod: up ? 0.35 : 0.1, stance: 0.4, left: [-0.14, 1.04, -0.3], hand: { p: [0.14, 1.04, -0.3], q: rx(-1.2) } });
    if (i % 2 === 0 && out < 0.3) k.put("satchel", ry(h + i), k.rel(px + Math.sin(h) * 0.1, CROWN.up, pz + 0.7 + CROWN.z));
  });
}
void SEVEN;
const SHARED = ["ironstandard", "ironpole", "standard:free", "wallbell", "skimmercar", "redclamp", "yardshutter", "longguns", "spindle", "landcarrier", "holdring"];
export const GROUND_WANT: Record<string, string[]> = {
  r_drop: [...SHARED, "drumbase", "drumwheel", "drumknot", "seaskimmer"],
  r_shore: SHARED,
  r_crown: ["barrier", "greatarch", "gatewheel", "wheelring", "laststandard", "signalcolumn", "columnband", "commandseal", "fleetseal", "receipt", "heronship", "swordcase", "satchel", ...["folk", "folk2", "teacher", "dockhand", "eska", "valech"].map((s) => "person:" + s)],
  r_line: ["railbar", "railpost", "ironpole", "standard:free", "wallbell", "longguns", "postdesk", "customsbook", "crewnames", "receipt", "commandseal", "spindle", "gatewheel", "wheelring", "claybird", "slunghull:0", "slunghull:1", "slunghull:2", ...["folk", "folk2", "teacher", "dockhand", "tavi"].map((s) => "person:" + s)],
};

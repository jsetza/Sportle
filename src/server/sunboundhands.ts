/**
 * SUNBOUND, Reenacted: the few things a pair of hands learns to do there, and does again later
 * with somebody else's weight on them. Trimming a tow with two needles, turning a wheel to a
 * raised mark, and following somebody who waits. No scene of its own.
 */
import { clamp, lerp, smooth } from "../shared/sunbound.ts";
import { along, pathLength } from "../shared/sunboundorris.ts";
import { leanBy, leaning } from "./sunboundmission.ts";
import { P, close, need, out, type Spot } from "./sunboundsaga.ts";
import { event, say, type Sun } from "./sunboundstate.ts";

/** Kept short on the wire: nobody sees a thousandth of a needle. */
export const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** Lines, each so many seconds from now. */
export const speak = (g: Sun, list: readonly (readonly [number, string])[]) => list.forEach(([t, s]) => g.queue.push({ t: g.time + t, s }));
/** Once, when its moment comes. */
export function once(g: Sun, key: string, when: boolean, go: () => void) {
  if (!when || g.props[key]) return;
  g.props[key] = 1;
  go();
}
/** A sound with a place, in the place's own numbers. */
export const heard = (g: Sun, t: string, x: number, y: number, z: number, p = 1) => event(g, "cue", [P(g).x + x, P(g).gy + y, P(g).z + z], p, t);


// ——— a tow with two needles ———
/** Three things that happen to the tow: how hard each pulls, and the uneasy part of it. */
export const WAVES = [{ pull: 0.55, sway: 0.07 }, { pull: -0.62, sway: 0.09 }, { pull: 0.88, sway: 0.05 }] as const;
export const TRIM = { band: 0.22, kind: 0.07, hold: 1.5, miss: 4, help: 8, rate: 0.8 } as const;
/** How far apart the marks may be and still count, kinder after each miss. */
export const bandOf = (g: Sun) => TRIM.band + TRIM.kind * Math.min(3, g.props.miss ?? 0);
/** What the load does at the disturbance's own time, before anyone answers it. */
export function pullAt(wave: number, t: number, sat: number) {
  const w = WAVES[wave],
    from = wave === 2 ? 1.5 : 0,
    full = w.pull * smooth(from, from + (wave === 2 ? 0.9 : 1.8), t);
  // Three rooms of people sit down, and the needles feel it.
  return lerp(full, w.pull * 0.4, sat) + w.sway * (1 - sat) * Math.sin(t * 1.7) * smooth(from, from + 2, t);
}
/** The player's side of it: the mark follows the lean, and being level long enough is one pull answered. `t`: seconds into the pull; `ready`: when it can first be over. */
export function trimmed(g: Sun, dt: number, t: number, ready: number, helped: string, done: string, hands?: number) {
  const p = g.props;
  // The trim itself: held over, it goes on moving; let go, it stays.
  const lean = clamp(hands ?? leaning(g)[0], -1, 1),
  gap = p.pull - p.mark,
  right = Math.sign(lean) === Math.sign(gap),
  eager = (p.miss >= 2 || g.assist === 2) && right ? 1.35 : 1;
  if (Math.abs(lean) > 0.08) p.mark = r3(clamp(p.mark + lean * TRIM.rate * eager * dt, -1.1, 1.1));
  else if (g.cinema && Math.abs(gap) > 0.02) p.mark = r3(p.mark + Math.sign(gap) * Math.min(Math.abs(gap), 0.5 * dt));
  if (t < 0) return;
  const inside = Math.abs(p.pull - p.mark) < p.band;
  if (t <= ready) return;
  p.tryAt ??= r3(g.st);
  if (inside) p.hold = r3(p.hold + dt);
  else {
  if (p.hold > 0.4) p.miss++;
  p.hold = 0;
  if (g.st - p.tryAt > TRIM.miss * (1 + p.miss)) p.miss++;
  if (!p.help && g.st - p.tryAt > TRIM.help) {
    // Eska takes the weight of it and leaves the last touch to whoever is at the glass.
    p.help = r3(clamp(p.mark + Math.sign(gap || 1) * (p.band + 0.16), -1, 1)) || 0.01;
    say(g, helped);
  }
  }
  if (p.hold < TRIM.hold) return;
  event(g, "lesson", null, 1, "trim");
  p.wave++;
  p.hold = p.miss = 0;
  p.waveAt = r3(g.st + (p.wave === 3 ? 0 : 5));
  delete p.help;
  delete p.tryAt;
  if (p.wave === 3 && done) say(g, done);
}

// ——— a wheel and a raised mark ———
/** `at`: where the wheels are; `meet`: the stop each belongs at, of `stops`. */
export function turning(g: Sun, at: readonly Spot[], meet: readonly number[], stops: number) {
  const p = g.props;
  // Holding a wheel is a thing you do with your whole weight: whoever has it stays at it, and it turns the way they lean.
  g.party.forEach((s) => {
    const i = [0, 1].find((k) => p["hands" + k] === s.seat + 1);
    if (i === undefined) return;
    const w = at[i];
    if (s.down || s.away) return void delete p["hands" + i];
    const o = out(g, w);
    [s.x, s.z] = [o.x, o.z + 0.75];
    s.vx = s.vz = 0;
    // One-handed play turns by itself, and lets go by itself when it is there.
    const l = g.cinema ? meet[i] - p["ring" + i] : leanBy(s)[0], way = l > 0.45 ? 1 : l < -0.45 ? -1 : 0;
    if (!way) return void delete p["turnAt" + i];
    if (g.st - (p["turnAt" + i] ?? -9) < 0.42) return;
    p["turnAt" + i] = r3(g.st);
    const n = clamp(p["ring" + i] + way, 0, stops - 1);
    if (n !== p["ring" + i]) (p["ring" + i] = n), heard(g, "detent", w.x, 1, w.z);
    else heard(g, "stop", w.x, 1, w.z);
  });
}
/** Taking hold of one, and letting go. */
export function holds(g: Sun, at: readonly Spot[], meet: readonly number[], start: readonly number[], name: string) {
  const p = g.props;
  return at.flatMap((w, i) => {
    if (g.cinema && !!p["hands" + i] !== (p["ring" + i] === meet[i])) return [];
    const who = p["hands" + i], o = out(g, w);
    return need(w.x, w.z, who ? "Let go of " + name : "Take hold of " + name, 1.7, () => {
      if (who) {
        delete p["hands" + i];
        heard(g, "clip", w.x, 1, w.z);
        if (!([0, 1] as const).every((k) => p["ring" + k] === meet[k]) && [0, 1].every((k) => p["ring" + k] !== start[k])) p.tries = (p.tries ?? 0) + 1;
        return;
      }
      // Whoever is nearest and has their hands free.
      const s = g.party.filter((q) => !q.down && !q.away && ![0, 1].some((k) => p["hands" + k] === q.seat + 1)).sort((a, b) => Math.hypot(a.x - o.x, a.z - o.z) - Math.hypot(b.x - o.x, b.z - o.z))[0];
      if (s) p["hands" + i] = s.seat + 1;
    })(g);
  });
}

// ——— somebody to follow ———
/** Somebody who keeps a few steps ahead, and waits to be caught up with. */
export function lead(g: Sun, key: string, path: readonly (readonly [number, number])[], dt: number) {
  const s = g.props[key] ?? 0,
    q = along(path, s);
  if (s < pathLength(path) && close(g, q) < 6.5) g.props[key] = r3(s + dt * (close(g, q) < 3.5 ? 4.4 : 3));
  return q;
}

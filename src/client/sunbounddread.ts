/**
 * SUNBOUND: what is heavy, and what is frightening. One explosion for the whole game, made the way a
 * real one arrives: a crack, a blow in the chest, a roar that rolls away, and what it threw coming
 * down. And the score of being hunted: a slow heart, low strings a semitone apart that never settle,
 * a short figure that will not stop, and one great low chord when something terrible is let loose.
 * Nothing in here is bright, and nothing whistles.
 */
import { clamp } from "../shared/sunbound.ts";
import type { Desk } from "./sunboundspiresound.ts";

export type Boom = { /** 0.4 a jar, 1 a shell, 2.4 a ship. */ s: number; /** Metres to it: the crack is the first thing lost. */ far?: number; /** Seconds until it is heard. */ at?: number; of?: "earth" | "ship" | "stone"; /** One of many in the same moment: only its body. */ plain?: boolean };
export function boom(d: Desk, to: AudioNode, o: Boom) {
  const s = o.s, at = o.at ?? 0, near = 1 / (1 + (o.far ?? 0) / 55), big = Math.sqrt(s), r = 0.92 + Math.random() * 0.16, hot = d.grit(to, 2.4);
  // The air breaks.
  if (near > 0.3) d.burst(to, { f: 4300 * r, f1: 700, q: 0.3, t: 0.07 + 0.03 * s, g: 1.1 * near, at, type: "lowpass", rise: 0.001 });
  // The blow.
  d.tone(hot, { f: 118 * r / big, f1: 31, t: 0.26 + 0.16 * s, g: 0.95, at: at + 0.004 });
  d.burst(hot, { f: 1250 * r, f1: 85, q: 0.35, t: 0.42 + 0.42 * s, g: 1.05, at, type: "lowpass", rise: 0.002 });
  if (o.plain) return;
  d.tone(to, { f: 49 * r / big, f1: 21, t: 1 + 0.8 * s, g: 0.9, at: at + 0.02, rise: 0.02 });
  // It rolls away over the ground, and comes back from the walls.
  d.burst(to, { f: 460, f1: 55, q: 0.4, t: 1.5 + 1.5 * s, g: 0.85, at: at + 0.05, type: "lowpass", rise: 0.09 });
  d.burst(to, { f: 240, f1: 60, q: 0.6, t: 1.6 + 1.1 * s, g: 0.42, at: at + 0.38 + 0.2 * Math.random(), type: "lowpass", rise: 0.25 });
  if (o.of === "ship") {
    // Plates a man could stand on, bending.
    d.steel(to, 41 * r, 0.8, 3.4, 5);
    for (const [f, w] of [[93, 0.35], [131, 0.8]] as const) d.burst(to, { f: f * 2.4 * r, f1: f * 1.3, q: 9, t: 1.5, g: 0.8, at: at + w, rise: 0.35 });
  }
  // What went up.
  const n = near < 0.12 ? 0 : Math.round(clamp(3 + 3 * s, 3, 9) * (0.4 + 0.6 * near)), stone = o.of !== "earth";
  for (let i = 0; i < n; i++) { const w = Math.random(); d.burst(to, { f: (stone ? 250 : 170) + 480 * w * w, f1: 110, q: 1.1, t: 0.07 + 0.09 * Math.random(), g: (0.5 - 0.3 * i / n) * (0.5 + near), at: at + 0.45 + (0.7 + 0.5 * s) * Math.random() ** 0.8 }); }
}
/** A gun going off: the same thing, short. `w` 1 a heavy gun. */
export function report(d: Desk, to: AudioNode, w: number, k = 1) {
  d.burst(to, { f: 4600 * k, f1: 420, q: 0.35, t: 0.06 + 0.04 * w, g: 0.95, type: "lowpass", rise: 0.001 });
  d.tone(to, { f: 142 * k, f1: 37, t: 0.13 + 0.07 * w, g: 0.7 + 0.25 * w, at: 0.003 });
  d.burst(to, { f: 300 * k, f1: 120, q: 0.9, t: 0.13 + 0.1 * w, g: 0.6 + 0.2 * w, at: 0.012 });
}
/** The first landing, by name: the tower comes up, and what it does. True when the name was one of these. */
export function wrathSound(d: Desk, n: string, here: (reach?: number) => AudioNode, self: AudioNode, far: number, busy: boolean): boolean {
  const late = Math.min(0.8, far / 340);
  switch (n) {
    case "earthopen":
      d.burst(self, { f: 90, f1: 210, q: 0.5, t: 7.4, g: 0.55, type: "lowpass", rise: 3 });
      d.tone(self, { f: 24, f1: 33, t: 6.6, g: 0.4, rise: 2.4 });
      for (let i = 0; i < 9; i++) d.burst(self, { f: 420 - i * 22, f1: 120, q: 0.8, t: 0.22, g: 0.5 + 0.05 * i, at: 0.15 + i * 0.24 + 0.12 * Math.random() });
      d.rumble(0.5, 6); break;
    case "towerup":
      boom(d, self, { s: 2, far: far * 0.4, of: "stone" });
      // Stone on stone, the whole height of it.
      d.burst(self, { f: 210, f1: 120, q: 3.2, t: 6, g: 1, at: 0.4, rise: 1 }); d.burst(self, { f: 460, f1: 250, q: 6, t: 5.4, g: 0.42, at: 0.7, rise: 1.4 });
      for (let i = 0; i < 10; i++) d.burst(self, { f: 300 + 200 * Math.random(), f1: 100, q: 1.2, t: 0.2, g: 0.6, at: 1 + i * 0.5 + 0.3 * Math.random() });
      d.rumble(0.6, 6); break;
    case "towerset": boom(d, self, { s: 2.6, far: far * 0.3, of: "ship" }); d.rumble(1.2, 3.4); break;
    case "eyeopen": d.steel(self, 37, 0.9, 4, 5); for (let i = 0; i < 5; i++) d.burst(self, { f: 330 - 30 * i, f1: 140, q: 2.4, t: 0.3, g: 0.9, at: i * 0.21 }); d.burst(self, { f: 170, f1: 480, q: 1.6, t: 1.7, g: 0.7, rise: 1.2 }); break;
    // Everything is drawn in; and then, for a moment, there is nothing.
    case "raygather": { const hot = d.grit(self, 2); d.tone(hot, { f: 34, f1: 74, t: 1.46, g: 0.5, type: "sawtooth", rise: 1.3 }); d.tone(hot, { f: 36, f1: 78.4, t: 1.46, g: 0.4, type: "sawtooth", rise: 1.3 }); d.burst(self, { f: 130, f1: 820, q: 0.8, t: 1.5, g: 0.8, rise: 1.36 }); break; }
    case "rayfire": {
      const hot = d.grit(here(150), 3);
      boom(d, here(150), { s: 1.4, far: far * 0.5, plain: busy });
      d.burst(hot, { f: 1500, f1: 520, q: 0.4, t: 1.7, g: 0.95, type: "lowpass", rise: 0.03 }); d.tone(hot, { f: 43, f1: 37, t: 1.7, g: 0.6, type: "sawtooth", rise: 0.02 });
      // The ground tears, a length at a time.
      for (let i = 0; i < 8; i++) d.burst(here(90), { f: 560 - 40 * (i % 3), f1: 110, q: 0.6, t: 0.26, g: 0.8, at: 0.1 + i * 0.18 });
      d.rumble(0.7, 2); break;
    }
    case "shipburst": boom(d, here(190), { s: 2.4, far, at: late, of: "ship" }); if (!busy) for (const at of [0.45, 1.15, 2.1]) boom(d, here(120), { s: 0.8, far, at: late + at, plain: true }); d.rumble(1, 3); break;
    case "airkill": boom(d, here(260), { s: 1.6, far, at: late, of: "ship" }); break;
    case "shellburst": boom(d, here(80), { s: 0.95, far, at: late, of: "earth", plain: busy }); break;
    case "sunburst": boom(d, here(95), { s: 1.25, far, at: late, of: "earth", plain: busy }); if (far < 40) d.rumble(0.6, 1.4); break;
    // Iron longer than a street, let out of its bed: teeth running, sleeve after sleeve, and the end of it.
    case "armsopen": for (let i = 0; i < 13; i++) d.burst(self, { f: 240 + 90 * (i % 3), f1: 110, q: 2.2, t: 0.13, g: 0.75, at: i * 0.075 }); d.burst(self, { f: 130, f1: 420, q: 4, t: 1.5, g: 0.9, rise: 0.9 }); for (let i = 0; i < 4; i++) d.steel(self, 41 + 5 * i, 0.55, 1.6, 5); boom(d, self, { s: 1.5, far: far * 0.4, of: "ship", at: 1.35 }); d.rumble(0.6, 2); break;
    case "armfire": { const hot = d.grit(self, 3); d.burst(hot, { f: 900, f1: 120, q: 0.5, t: 0.9, g: 1, type: "lowpass", rise: 0.01 }); d.tone(hot, { f: 92, f1: 30, t: 1, g: 0.6, type: "sawtooth" }); boom(d, self, { s: 0.9, far: far * 0.5, plain: busy }); break; }
    // One of ours, low and coming: engines leaning into it, and then right over the top of everybody.
    case "divebomb": { const hot = d.grit(here(160), 2); d.tone(hot, { f: 62, f1: 148, t: 3, g: 0.34, type: "sawtooth", rise: 2.6 }); d.tone(hot, { f: 65, f1: 156, t: 3, g: 0.26, type: "sawtooth", rise: 2.6 }); d.burst(here(160), { f: 260, f1: 1500, q: 0.6, t: 3.2, g: 0.8, rise: 2.7 }); d.burst(here(160), { f: 1400, f1: 190, q: 0.5, t: 2.6, g: 0.9, at: 3, rise: 0.08 }); break; }
    // The word is given, and a whole shore takes it up.
    case "allgo": case "theircharge": {
      const to = here(170), ours = n === "allgo", root = ours ? 87.3 : 55, hot = d.grit(to, ours ? 1 : 2);
      for (const [k, at, t] of (ours ? [[1, 0, 0.9], [1.5, 0.8, 2.2]] : [[1, 0, 2.8], [1.06, 0, 2.8], [0.5, 0.1, 2.9]]) as [number, number, number][]) d.tone(hot, { f: root * k, f1: root * k * 1.02, t, g: 0.34, at, type: "sawtooth", rise: 0.16 });
      for (let i = 0; i < (busy ? 14 : 34); i++) { const f = (ours ? 128 : 92) + Math.random() * 120, at = 0.7 + Math.random() * 0.9; d.tone(to, { f, f1: f * (1.2 + 0.3 * Math.random()), t: 1.6 + 1.6 * Math.random(), g: 0.034, at, type: "sawtooth", rise: 0.35 }); }
      for (const f of [520, 880, 1250]) d.burst(to, { f, f1: f * 1.18, q: 1.5, t: 3.6, g: 0.42, at: 0.7, rise: 0.7 });
      // Boots, hundreds of them, and not in step.
      for (let i = 0; i < 22; i++) d.burst(self, { f: 95 + 70 * Math.random(), f1: 60, q: 0.8, t: 0.16, g: 0.32, at: 1 + i * 0.14 + 0.09 * Math.random() });
      d.rumble(0.6, 4); break;
    }
    // It walks: the foot, and then the ground passing it on.
    case "tread": boom(d, self, { s: 2.2, far: 45, of: "stone" }); d.steel(self, 33, 0.7, 2.6, 5); d.rumble(1.2, 2); break;
    case "stride": d.burst(self, { f: 190, f1: 330, q: 5, t: 1.2, g: 1, rise: 0.6 }); d.burst(self, { f: 90, f1: 170, q: 0.7, t: 1.2, g: 0.8, rise: 0.8 }); break;
    case "stoops": d.burst(self, { f: 150, f1: 95, q: 5, t: 2.6, g: 1, rise: 0.8 }); d.steel(self, 39, 0.7, 3, 5); d.tone(self, { f: 31, f1: 27, t: 2.6, g: 0.6, rise: 0.6 }); break;
    default: return false;
  }
  return true;
}

/** How frightened the music is, 0..1, from what is going on. No sound of its own: easy to test. */
export function fear(o: { heat: number; hp: number; war: boolean; /** Something is being gathered, or let go. */ strike: number; /** One blow or blast is about to land on whoever is listening. */ close: boolean }): number {
  if (o.heat <= 0.02 && !o.strike) return 0;
  const hurt = clamp((45 - o.hp) / 45, 0, 1), base = clamp((o.heat - 0.3) * (o.war ? 1.35 : 1.05), 0, 0.85);
  return clamp(base + 0.22 * hurt * (o.heat > 0.2 ? 1 : 0) + 0.22 * o.strike + (o.close ? 0.1 : 0), 0, 1);
}
/** Steps of the figure that will not stop, in semitones over the root: it leans on the one beside it and never goes home. */
const FIGURE = [0, 0, 1, 0, 0, -1, 0, 0, 1, 0, 0, 6, 0, 1, 0, -1] as const;
type Loops = { g: GainNode; f: BiquadFilterNode };
export class Dread {
  /** Where it is now. */
  now = 0;
  private c: AudioContext;
  private score: AudioNode;
  private out: GainNode;
  private deep: Loops;
  private high: Loops;
  private shake: OscillatorNode;
  private low: AudioNode;
  private hall: AudioNode;
  private nextHeart = 0;
  private said = -99;
  constructor(c: AudioContext, score: AudioNode, hall: AudioNode, root: number) {
    this.c = c;
    this.hall = hall;
    this.score = score;
    this.out = c.createGain();
    this.out.connect(score);
    const warm = c.createBiquadFilter();
    warm.type = "lowpass";
    warm.frequency.value = 1500;
    warm.connect(this.out);
    this.low = warm;
    const choir = (notes: readonly number[], f: number, q: number, type: BiquadFilterType, hz: number): Loops => {
      const g = c.createGain(), lp = c.createBiquadFilter();
      g.gain.value = 0;
      lp.type = type; lp.frequency.value = f; lp.Q.value = q;
      lp.connect(g).connect(this.out);
      const send = c.createGain(); send.gain.value = 0.35; g.connect(send).connect(hall);
      notes.forEach((n, i) => {
        const o = c.createOscillator(), a = c.createGain(), v = c.createOscillator(), vg = c.createGain();
        o.type = "sawtooth"; o.frequency.value = root * 2 ** (n / 12); a.gain.value = 0.16;
        // Players, not machines: each drifts by itself.
        v.frequency.value = hz * (0.7 + 0.13 * i); vg.gain.value = o.frequency.value * 0.006;
        v.connect(vg).connect(o.frequency); o.connect(a).connect(lp); v.start(); o.start();
      });
      return { g, f: lp };
    };
    this.deep = choir([-12, -11.02, -5, -3.95, 0.04], 170, 0.6, "lowpass", 0.11);
    this.high = choir([12, 13, 14.05, 18, 19.03], 620, 0.7, "bandpass", 0.23);
    // Bows shivering.
    this.shake = c.createOscillator();
    const depth = c.createGain();
    this.shake.frequency.value = 6.6; depth.gain.value = 0.02;
    this.shake.connect(depth).connect(this.high.g.gain); this.shake.start();
  }
  step(want: number, dt: number) {
    const t = this.c.currentTime;
    this.now += (want - this.now) * (1 - Math.exp(-dt / (want > this.now ? 0.7 : 2.8)));
    const n = this.now;
    this.out.gain.setTargetAtTime(n > 0.015 ? 1 : 0, t, 0.2);
    this.deep.g.gain.setTargetAtTime(0.75 * n ** 0.8, t, 0.3);
    this.deep.f.frequency.setTargetAtTime(110 + 330 * n * n, t, 0.4);
    this.high.g.gain.setTargetAtTime(0.42 * clamp((n - 0.42) / 0.58, 0, 1), t, 0.4);
    this.high.f.frequency.setTargetAtTime(420 + 520 * n, t, 0.6);
    this.shake.frequency.setTargetAtTime(5 + 4 * n, t, 0.5);
  }
  /** A heart, faster the worse it is. Called with a desk so that it counts among the voices. */
  heart(d: Desk, score: AudioNode) {
    const t = this.c.currentTime, n = this.now;
    if (n < 0.12) { this.nextHeart = 0; return; }
    if (this.nextHeart < t - 0.4) this.nextHeart = t + 0.05;
    if (this.nextHeart > t + 0.16) return;
    const at = Math.max(0, this.nextHeart - t), every = 60 / (52 + 46 * n), g = 0.3 + 0.42 * n;
    d.tone(score, { f: 58, f1: 33, t: 0.24, g, at }); d.burst(score, { f: 130, f1: 60, q: 0.7, t: 0.12, g: g * 0.7, at, type: "lowpass" });
    d.tone(score, { f: 51, f1: 30, t: 0.27, g: g * 0.66, at: at + every * 0.27 });
    this.nextHeart += every;
  }
  /** One short stroke of the low strings. */
  private stroke(f: number, at: number, t: number, g: number) {
    const c = this.c, t0 = c.currentTime + at, a = c.createGain(), lp = c.createBiquadFilter();
    lp.type = "lowpass"; lp.Q.value = 1.1;
    lp.frequency.setValueAtTime(f * 8, t0); lp.frequency.exponentialRampToValueAtTime(f * 2.2, t0 + t);
    a.gain.setValueAtTime(0.0001, t0); a.gain.linearRampToValueAtTime(g, t0 + 0.012); a.gain.exponentialRampToValueAtTime(0.0001, t0 + t);
    for (const k of [1, 1.007]) { const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = f * k; o.connect(lp); o.start(t0); o.stop(t0 + t + 0.03); }
    lp.connect(a).connect(this.low);
  }
  /** Sixteen to the bar, driven by whoever keeps the beat. */
  bar(d: Desk, score: AudioNode, s: number, bar: number, at: number, beat: number, root: number) {
    const n = this.now;
    if (n > 0.3 && (n > 0.62 || s % 2 === 0)) {
      const up = bar % 8 >= 6 ? 1 : bar % 8 >= 4 ? -2 : 0, loud = s % 8 === 0 ? 1 : s % 4 === 0 ? 0.75 : FIGURE[s] ? 0.7 : 0.45;
      this.stroke(root * 2 ** ((FIGURE[s] + up) / 12), at, beat * (loud > 0.7 ? 1.1 : 0.7), (0.1 + 0.17 * n) * loud);
    }
    // The biggest skins there are, and seldom where they are expected.
    if (n > 0.35 && (s === 0 || (s === 11 && bar % 2) || (n > 0.7 && (s === 6 || s === 14)))) d.drum(score, s === 0 ? 31 : 36, (0.45 + 0.4 * n) * (s === 0 ? 1 : 0.7), at, 0.16);
    if (n > 0.55 && s === 8 && bar % 4 === 2) d.burst(score, { f: 310, f1: 190, q: 7, t: beat * 7, g: 0.5 * n, at, rise: beat * 5 });
  }
  /** The great chord: a whole section of low brass and the root with its neighbour. Not more than one every few seconds. */
  chord(root: number, g: number, t = 3.4, soon = 3.2) {
    const c = this.c, t0 = c.currentTime + 0.01;
    if (t0 - this.said < soon) return;
    this.said = t0;
    const lp = c.createBiquadFilter(), a = c.createGain();
    lp.type = "lowpass"; lp.Q.value = 0.8;
    lp.frequency.setValueAtTime(90, t0); lp.frequency.exponentialRampToValueAtTime(880, t0 + 0.28); lp.frequency.exponentialRampToValueAtTime(130, t0 + t);
    a.gain.setValueAtTime(0.0001, t0); a.gain.linearRampToValueAtTime(g, t0 + 0.09); a.gain.setTargetAtTime(g * 0.6, t0 + 0.3, 0.5); a.gain.setTargetAtTime(0.0001, t0 + t * 0.55, t * 0.14);
    for (const [k, w] of [[0.5, 1], [0.5035, 1], [1, 0.8], [1.006, 0.8], [1.0595, 0.5], [1.498, 0.4], [0.25, 0.9]] as const) {
      const o = c.createOscillator(), w1 = c.createGain();
      o.type = k === 0.25 ? "sine" : "sawtooth"; w1.gain.value = w * 0.3;
      o.frequency.setValueAtTime(root * k * 0.94, t0); o.frequency.exponentialRampToValueAtTime(root * k, t0 + 0.16); o.frequency.setTargetAtTime(root * k * 0.985, t0 + t * 0.5, t * 0.3);
      o.connect(w1).connect(lp); o.start(t0); o.stop(t0 + t + 0.6);
    }
    lp.connect(a); a.connect(this.score); a.connect(this.hall);
  }
}

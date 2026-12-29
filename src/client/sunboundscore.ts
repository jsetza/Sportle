/**
 * SUNBOUND: the music of a fight. A small orchestra, each of its instruments played once into
 * memory when the game first makes a sound (short strings, long strings, low brass, a choir, great
 * drums, struck iron) and after that only replayed at other pitches, so that forty players cost
 * less than four oscillators did. What is played follows how hard things are going: a pulse, then
 * strings that will not stop, then drums, then a tune in the brass with a choir over it, in blocks
 * of eight bars that build, open, break off and begin again. All of it is this game's own.
 */
import { clamp, lerp, smooth } from "../shared/sunbound.ts";

const RATE = 44100, D2 = 73.42;
type Name = "short" | "long" | "brass" | "choir" | "low" | "mid" | "rim" | "iron" | "swell" | "crash" | "sub";
/** Where the harmony stands, bar by bar, in semitones from D; and what the short strings lean on there. */
const ROADS = {
  /** An army on its way: minor, down, and round again. */
  march: { root: [0, 0, -4, -4, -7, -7, -5, -2], third: [3, 3, 4, 4, 3, 3, 4, 4] },
  /** One opponent, or the tower: it never leaves home, and home isn't safe. */
  hold: { root: [0, 0, 1, 0, 0, 0, 1, -2], third: [3, 3, 4, 3, 3, 3, 4, 4] },
} as const;
/** The tune, two notes of silence longer than anybody expects. Step in a block of eight bars (sixteen to the bar), semitones over D, length in steps. */
const TUNE: readonly (readonly [number, number, number])[] = [
  [0, 0, 10], [10, 7, 4], [14, 8, 2], [16, 7, 14], [32, 3, 8], [40, 8, 6], [46, 7, 2], [48, 3, 8], [56, 2, 8],
  [64, 0, 8], [72, 5, 6], [78, 7, 2], [80, 8, 12], [92, 10, 4], [96, 11, 10], [106, 7, 4], [110, 11, 2], [112, 14, 10], [122, 11, 6],
];
/** How the short strings run, sixteen to the bar: which note of the chord (0 root, 1 third, 2 fifth, 3 the one beside the root), and how hard. */
const RUN: readonly (readonly [number, number])[] = [[0, 1], [0, 0.45], [0, 0.6], [2, 0.8], [0, 0.5], [0, 0.45], [1, 0.9], [0, 0.45], [0, 0.85], [0, 0.45], [3, 0.75], [0, 0.45], [2, 0.9], [0, 0.45], [1, 0.75], [3, 0.6]];
const DRUMS = {
  a: { low: [0, 10], mid: [6, 14], rim: [] },
  b: { low: [0, 3, 8, 11], mid: [6, 12, 14, 15], rim: [4, 12] },
  c: { low: [0, 3, 6, 8, 11], mid: [2, 5, 10, 13, 14, 15], rim: [4, 7, 12, 15] },
} as const;

/** One instrument, played once: a second context works faster than sound does. */
async function played(seconds: number, how: (c: OfflineAudioContext, out: AudioNode, hiss: AudioBuffer) => void): Promise<AudioBuffer | null> {
  try {
    const c = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE), hiss = c.createBuffer(1, RATE * 2, RATE), d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    how(c, c.destination, hiss);
    return await c.startRendering();
  } catch { return null; }
}
/** A section: so many players on one note, spread across the stage, none of them quite with the others. */
function section(c: OfflineAudioContext, to: AudioNode, f: number, o: { n: number; t: number; g: number; off?: number; late?: number; shake?: number; type?: OscillatorType; wide?: number }) {
  for (let i = 0; i < o.n; i++) {
    const s = c.createOscillator(), a = c.createGain(), p = c.createStereoPanner(), at = (o.late ?? 0.02) * Math.random();
    s.type = o.type ?? "sawtooth";
    s.frequency.value = f * 2 ** (((Math.random() - 0.5) * (o.off ?? 0.16)) / 12);
    if (o.shake) { const v = c.createOscillator(), vg = c.createGain(); v.frequency.value = 4.6 + 1.4 * Math.random(); vg.gain.setValueAtTime(0, 0); vg.gain.linearRampToValueAtTime(f * o.shake, 0.5); v.connect(vg).connect(s.frequency); v.start(at); }
    a.gain.value = o.g / Math.sqrt(o.n);
    p.pan.value = (o.wide ?? 0.8) * ((i / Math.max(1, o.n - 1)) * 2 - 1);
    s.connect(a).connect(p).connect(to);
    s.start(at); s.stop(o.t);
  }
}
const shape = (c: OfflineAudioContext, to: AudioNode, list: readonly [number, number][]) => { const g = c.createGain(); g.gain.setValueAtTime(0.0001, 0); for (const [t, v] of list) g.gain.exponentialRampToValueAtTime(Math.max(0.0001, v), t); g.connect(to); return g; };
const filter = (c: OfflineAudioContext, to: AudioNode, type: BiquadFilterType, f: number, q = 0.7, gain = 0) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain; b.connect(to); return b; };
const noise = (c: OfflineAudioContext, hiss: AudioBuffer, to: AudioNode, rate = 1) => { const s = c.createBufferSource(); s.buffer = hiss; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(); return s; };
/** A skin the size of a door. */
function skin(c: OfflineAudioContext, out: AudioNode, hiss: AudioBuffer, f: number, t: number, slap: number) {
  for (const [k, g, l] of [[1, 1, 1], [1.59, 0.4, 0.5], [2.14, 0.26, 0.36]] as const) {
    const o = c.createOscillator(), a = shape(c, out, [[0.003, 0.85 * g], [t * l, 0.0001]]);
    o.frequency.setValueAtTime(f * k * 2.1, 0); o.frequency.exponentialRampToValueAtTime(f * k, 0.05); o.frequency.exponentialRampToValueAtTime(f * k * 0.88, t);
    o.connect(a); o.start(); o.stop(t + 0.1);
  }
  noise(c, hiss, filter(c, shape(c, out, [[0.002, slap], [0.05, slap * 0.3], [0.22, 0.0001]]), "lowpass", f * 22, 0.8));
}
const MAKE: Record<Name, { s: number; f: number; how: (c: OfflineAudioContext, out: AudioNode, hiss: AudioBuffer) => void }> = {
  short: { s: 0.6, f: D2 * 2, how(c, out, hiss) {
    const body = filter(c, filter(c, out, "peaking", 320, 1.4, 5), "peaking", 1150, 1.2, 4), a = shape(c, body, [[0.012, 0.8], [0.09, 0.42], [0.42, 0.0001]]), lp = filter(c, a, "lowpass", 3400, 0.6);
    lp.frequency.exponentialRampToValueAtTime(900, 0.35);
    section(c, lp, D2 * 2, { n: 10, t: 0.5, g: 0.62, off: 0.2, late: 0.012 });
    // The hair on the string.
    noise(c, hiss, filter(c, shape(c, out, [[0.004, 0.16], [0.05, 0.0001]]), "bandpass", 2600, 0.9));
  } },
  long: { s: 5.4, f: D2 * 2, how(c, out) {
    const a = shape(c, filter(c, out, "peaking", 420, 1, 4), [[0.35, 0.6], [3.6, 0.55], [5.3, 0.0001]]), lp = filter(c, a, "lowpass", 1700, 0.5);
    section(c, lp, D2 * 2, { n: 12, t: 5.3, g: 0.55, off: 0.2, late: 0.1, shake: 0.004 });
  } },
  brass: { s: 4.4, f: D2 * 2, how(c, out) {
    // It opens as it is blown: bright only while it is loud.
    const a = shape(c, out, [[0.07, 0.95], [0.35, 0.62], [2.6, 0.66], [4.3, 0.0001]]), lp = filter(c, a, "lowpass", 260, 1.1);
    lp.frequency.exponentialRampToValueAtTime(2300, 0.1); lp.frequency.exponentialRampToValueAtTime(1050, 0.5); lp.frequency.linearRampToValueAtTime(1300, 2.5); lp.frequency.exponentialRampToValueAtTime(240, 4.3);
    section(c, lp, D2 * 2, { n: 6, t: 4.3, g: 0.62, off: 0.1, late: 0.02, shake: 0.0022, wide: 0.5 });
    section(c, lp, D2, { n: 3, t: 4.3, g: 0.4, off: 0.08, late: 0.02, wide: 0.3 });
  } },
  choir: { s: 6, f: D2 * 4, how(c, out, hiss) {
    const a = shape(c, out, [[0.5, 0.75], [4, 0.7], [5.9, 0.0001]]);
    // "Ah", by the four places a mouth makes louder.
    for (const [f, q, g] of [[640, 7, 1], [1090, 9, 0.6], [2450, 12, 0.22], [3300, 12, 0.12]] as const) { const v = c.createGain(); v.gain.value = g; v.connect(a); section(c, filter(c, v, "bandpass", f, q), D2 * 4, { n: 9, t: 5.9, g: 2.2, off: 0.34, late: 0.16, shake: 0.009 }); }
    noise(c, hiss, filter(c, shape(c, a, [[0.4, 0.03], [5.5, 0.0001]]), "bandpass", 1500, 1));
  } },
  low: { s: 2.4, f: 1, how: (c, out, hiss) => skin(c, out, hiss, 41, 2, 0.6) },
  mid: { s: 1.1, f: 1, how: (c, out, hiss) => skin(c, out, hiss, 92, 0.75, 0.5) },
  rim: { s: 0.4, f: 1, how(c, out, hiss) { noise(c, hiss, filter(c, shape(c, out, [[0.002, 0.7], [0.12, 0.0001]]), "bandpass", 1500, 2.2)); skin(c, out, hiss, 190, 0.16, 0.2); } },
  iron: { s: 2.8, f: 1, how(c, out) { for (const [f, g, t] of [[311, 0.4, 2.6], [742, 0.32, 1.9], [1187, 0.24, 1.3], [1913, 0.18, 0.8], [2741, 0.12, 0.5]] as const) { const o = c.createOscillator(); o.frequency.value = f; o.connect(shape(c, out, [[0.002, g], [t, 0.0001]])); o.start(); } } },
  swell: { s: 3.2, f: 1, how(c, out, hiss) { const a = shape(c, out, [[2.9, 0.75], [3.1, 0.0001]]), h = filter(c, a, "highpass", 2600, 0.5); h.frequency.exponentialRampToValueAtTime(900, 2.9); noise(c, hiss, h); section(c, filter(c, a, "bandpass", 1700, 0.7), 233, { n: 5, t: 3.1, g: 0.18, off: 9 }); } },
  crash: { s: 4, f: 1, how(c, out, hiss) { noise(c, hiss, filter(c, shape(c, out, [[0.004, 0.85], [0.3, 0.3], [3.8, 0.0001]]), "highpass", 2400, 0.4)); noise(c, hiss, filter(c, shape(c, out, [[0.003, 0.5], [0.5, 0.0001]]), "bandpass", 620, 0.7)); } },
  sub: { s: 3.4, f: 1, how(c, out, hiss) { const o = c.createOscillator(); o.frequency.setValueAtTime(76, 0); o.frequency.exponentialRampToValueAtTime(27, 1.2); o.connect(shape(c, out, [[0.01, 1], [3.2, 0.0001]])); o.start(); skin(c, out, hiss, 33, 2.4, 0.4); } },
};
/** How hard it is to play for a fight of this heat, 0 none to 4 everything. */
export const tier = (heat: number) => (heat < 0.14 ? 0 : heat < 0.38 ? 1 : heat < 0.58 ? 2 : heat < 0.76 ? 3 : 4);
/** What eight bars are for: they build, say the tune, say it with everybody, and break off to begin again. */
export type Block = "build" | "tune" | "full" | "drums";
export const blockOf = (n: number, level: number): Block => (level < 2 ? "build" : level === 2 ? (["build", "tune", "build", "drums"] as const)[n % 4] : (["tune", "full", "drums", "full"] as const)[n % 4]);

export class Score {
  private kit: Partial<Record<Name, AudioBuffer>> = {};
  private c: AudioContext;
  private out: GainNode;
  private lid: BiquadFilterNode;
  private level = 0;
  private block = 0;
  private bars = -1;
  private asked: number | null = null;
  ready = false;
  constructor(c: AudioContext, to: AudioNode, hall: AudioNode) {
    this.c = c;
    this.out = c.createGain();
    this.lid = c.createBiquadFilter();
    this.lid.type = "lowpass";
    this.lid.frequency.value = 6500;
    this.out.gain.value = 0.62;
    this.out.connect(this.lid).connect(to);
    const wet = c.createGain();
    wet.gain.value = 0.3;
    this.lid.connect(wet).connect(hall);
    void this.make();
  }
  /** One after another, so that the machine is never asked for all of it at once. */
  private async make() {
    if (typeof OfflineAudioContext === "undefined") return;
    for (const n of Object.keys(MAKE) as Name[]) { const b = await played(MAKE[n].s, MAKE[n].how); if (b) this.kit[n] = b; }
    this.ready = true;
  }
  private hit(n: Name, at: number, g: number, semis = 0, len = 0) {
    const b = this.kit[n];
    if (!b || g < 0.004) return;
    const c = this.c, s = c.createBufferSource(), a = c.createGain(), t = c.currentTime + Math.max(0, at);
    s.buffer = b;
    s.playbackRate.value = 2 ** (semis / 12);
    a.gain.setValueAtTime(g, t);
    if (len) { a.gain.setValueAtTime(g, t + len); a.gain.setTargetAtTime(0.0001, t + len, 0.09); }
    s.connect(a).connect(this.out);
    s.start(t);
    if (len) s.stop(t + len + 0.6);
    s.onended = () => { s.disconnect(); a.disconnect(); };
  }
  /** Something great has happened: the whole orchestra on one chord, now. */
  strike(g = 1) { this.hit("sub", 0, 0.9 * g); this.hit("brass", 0, 0.6 * g, -12, 1.6); this.hit("brass", 0, 0.34 * g, -5, 1.4); this.hit("crash", 0, 0.3 * g); }
  /** One step of sixteen, `at` seconds from now and `step` long. `heat`: how hard the fight is. `alone`: one opponent, or something that stands still. */
  step(s: number, bar: number, at: number, step: number, heat: number, alone: boolean) {
    if (!this.ready) return;
    if (s === 0 && bar !== this.bars) {
      this.bars = bar;
      const want = tier(heat);
      // Louder at the next bar; quieter only when it has been so for the whole of one.
      if (want > this.level) { if (this.level < 2 && want >= 2) (this.asked = null), (this.block = 0), this.hit("crash", at, 0.28), this.hit("sub", at, 0.6); this.level = want; }
      else if (want < this.level) { if (this.asked !== null && this.asked <= want) (this.level = this.level - 1), (this.asked = null); else this.asked = want; }
      else this.asked = null;
      if (this.level) this.block++;
    }
    const l = this.level;
    if (!l) { this.block = 0; return; }
    const k = this.block - 1, b8 = k % 8, kind = blockOf(k >> 3, l), road = ROADS[alone ? "hold" : "march"], root = road.root[b8], third = road.third[b8], h = clamp(heat, 0, 1), all = b8 * 16 + s, last = b8 === 7, bang = kind === "full" || kind === "drums";
    this.lid.frequency.setTargetAtTime(lerp(2600, 9500, h), this.c.currentTime + at, 0.6);
    // The ground it stands on: one bow, one bar.
    if (s === 0) {
      this.hit("long", at, 0.24 + 0.1 * h, root - 12, step * 15.5);
      if (l > 1) this.hit("long", at, 0.13 + 0.05 * h, root + 7 - 12, step * 15.5);
      if (l > 2 && kind !== "drums") this.hit("long", at, 0.1, root + third, step * 15.5);
    }
    // Strings that will not stop.
    if (l > 1 || s % 4 === 0) {
      const [n, w] = RUN[s], note = root + (n === 1 ? third : n === 2 ? 7 : n === 3 ? 1 : 0), g = (0.15 + 0.2 * h) * w * (kind === "drums" ? 0.75 : 1);
      this.hit("short", at, g, note - 12);
      if (l > 2) this.hit("short", at, g * 0.62, note);
      if (l > 3 && s % 2 === 0) this.hit("short", at, g * 0.36, note + 12);
    }
    // Drums.
    if (l === 1) { if (s === 0 || (s === 10 && b8 % 2)) this.hit("low", at, 0.42); }
    else {
      const d = DRUMS[l === 2 ? "a" : bang ? "c" : "b"], has = (q: readonly number[]) => q.includes(s), human = 0.88 + 0.24 * Math.random();
      if (has(d.low)) this.hit("low", at, (s === 0 ? 0.85 : 0.6) * (0.55 + 0.45 * h) * human);
      if (has(d.mid)) this.hit("mid", at, 0.46 * (0.5 + 0.5 * h) * human, s % 3 === 0 ? -3 : s % 5 === 0 ? 2 : 0);
      if (has(d.rim)) this.hit("rim", at, 0.2 * human);
      if (kind === "drums" && s % 8 === 4) this.hit("iron", at, 0.13, -7);
      // The last bar of eight runs at the next one.
      if (last && s >= 8) this.hit(s % 2 ? "rim" : "mid", at, 0.16 + 0.05 * (s - 8), s - 12);
    }
    if (all === 0 && l > 1) this.hit("crash", at, kind === "full" ? 0.34 : 0.2), kind === "full" && this.hit("sub", at, 0.7);
    if (last && s === 0 && l > 1) this.hit("swell", at + Math.max(0, step * 16 - 2.95), 0.22 + 0.12 * h);
    // The tune: horns, and then everybody. Alone with somebody, their own line is played instead: see THEMES.
    if (!alone && l > 1 && (kind === "tune" || kind === "full")) for (const [when, n, len] of TUNE) if (when === all) {
      this.hit("brass", at, kind === "full" ? 0.36 : 0.26, n, step * len * 0.96);
      if (kind === "full") this.hit("brass", at, 0.24, n - 12, step * len * 0.96), this.hit("choir", at, 0.2, n, step * len);
    }
    if (kind === "drums" && s === 0 && b8 % 2 === 0) this.hit("brass", at, 0.42, root - 12, step * 7), this.hit("brass", at, 0.2, root - 5, step * 7);
    if (l > 3 && s === 0 && b8 % 2 === 0) this.hit("choir", at, alone ? 0.16 : 0.1, root + (b8 % 4 ? third : 7), step * 30);
  }
  /** What share of it is heard: it steps back under somebody hunted, whose own music is louder. */
  mix(v: number) { this.out.gain.setTargetAtTime(0.62 * v, this.c.currentTime, 0.4); }
  /** How far into its loudest it is, 0..1: for tests and for the picture of it. */
  get now() { return smooth(0, 4, this.level); }
}

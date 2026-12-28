/**
 * SUNBOUND's sound, all synthesised here: wind, blades, footsteps, engines, the creature's low
 * voice, and a score of skin drums, bowed drones and a breathy flute that only builds when steel
 * is drawn. Sounds are placed around the listener. Nothing is loaded from a file.
 */
import type { Noise } from "./sunboundfront.ts";
import { CITIES } from "../shared/sunboundshore.ts";
import { clamp, type SunEvent, type SunView, type V3 } from "../shared/sunbound.ts";
import type { GunId } from "../shared/sunboundarms.ts";
import { BASIN } from "../shared/sunboundspire.ts";
import { SHORE } from "../shared/sunboundshore.ts";
import { Score } from "./sunboundscore.ts";
import { SpireBed, WARNINGS, shipSound, spireSound } from "./sunboundspiresound.ts";
import { Dread, boom, fear, report, wrathSound } from "./sunbounddread.ts";

type Ear = { x: number; y: number; z: number; yaw: number };
/** Hirajoshi-like steps in semitones: open, unresolved. */
const SCALE = [0, 2, 3, 7, 8, 12, 14, 15];
const ROOT = 73.42;
/** Short lines that belong to someone: semitones above the root, null for a rest. */
const THEMES: Record<string, { voice: "bow" | "horn" | "flute"; every: number; notes: (number | null)[] } | undefined> = {
  executioner: { voice: "bow", every: 8, notes: [0, 1, 0, -4, 0, 1, 3, 1] },
  nahl: { voice: "flute", every: 4, notes: [12, null, 14, 15, null, 14, 8, 7, null, 7, 8, 3, 2, null, null, null] },
  marshal: { voice: "horn", every: 8, notes: [0, 7, 0, 8, 7, 3, 2, 0] },
  governor: { voice: "bow", every: 4, notes: [0, null, 6, 5, 3, null, 1, 0, null, 0, 6, 8, 7, null, 6, null] },
  furnace: { voice: "horn", every: 8, notes: [-12, null, -12, -11, -12, null, -9, -8] },
  reflection: { voice: "flute", every: 8, notes: [14, 12, null, 8, 7, null, 3, 2] },
  champion: { voice: "horn", every: 4, notes: [0, 0, 7, null, 0, 0, 8, null, 0, 0, 10, 8, 7, null, 3, null] },
  ilsabet: { voice: "flute", every: 4, notes: [7, null, 8, 7, 3, null, 2, null, 0, null, 2, 3, 7, null, null, null] },
  sovereign: { voice: "horn", every: 8, notes: [0, 7, 12, 8, 7, 3, 8, 7, 0, 7, 14, 12, 8, 7, 3, 1] },
  castellan: { voice: "bow", every: 4, notes: [0, null, 3, null, 2, null, -1, null] },
  tower: { voice: "bow", every: 8, notes: [0, null, 1, null, 0, null, 6, 5, 0, null, 1, null, 3, null, 1, -4] },
  valech: { voice: "bow", every: 4, notes: [0, null, 0, 1, 0, null, -4, null, 0, null, 3, 2, 0, null, -5, -4] },
  war: { voice: "horn", every: 8, notes: [0, null, null, null, 3, 2, 0, null, 7, null, null, null, 8, 7, 3, null] },
};
/** How hard the drums go in each part of the war when nobody has a line of their own. */
const WAR: Record<string, number> = {
  "r_drop.contact": 0.62, "r_drop.screen": 0.76, "r_drop.breach": 0.5, "r_drop.storm": 0.55, "r_drop.guns": 0.84, "r_drop.land": 0.5, "r_drop.exit": 0.34,
  "r_shore.beach": 0.6, "r_shore.wall": 0.76, "r_shore.port": 0.62, "r_shore.return": 0.78, "r_shore.spirewake": 0.7, "r_shore.spirebase": 0.76, "r_shore.spirepush": 0.88, "r_shore.spirelock": 0.7, "r_shore.spirerun": 0.9, "r_shore.spirefall": 0.12, "r_crown.climb": 0.6, "r_crown.bridge": 0.64, "r_crown.square": 0.72, "r_crown.claim": 0, "r_crown.record": 0, "r_crown.passage": 0.1,
  "r_line.inspect": 0, "r_line.vote": 0, "r_line.descent": 0.16, "r_line.after": 0,
};
/** How many sounds may be made at once: the small ones stop being added first, warnings never. */
const VOICES = { small: 64, most: 104, ever: 150 };
const PICTURES: Record<string, [number, string][]> = {
  "r_shore.spire": [[0.05, "chord"], [0.6, "stride"], [1.7, "tread"], [1.75, "stride"], [2.8, "tread"], [2.85, "stride"], [3.9, "tread"], [3.95, "stride"], [5, "tread"], [5.1, "stoops"], [6.9, "chord"]],
  "r_shore.victory": [[0.15, "cloth"], [2.1, "lifting"], [4.2, "cables"]],
  "r_crown.victory": [[0.1, "engineburst"], [2.45, "hullhum"], [3.3, "faint0"], [3.75, "faint1"], [4.2, "faint2"], [4.65, "faint3"], [5.1, "faint4"], [5.55, "faint5"]],
  "r_crown.launch": [[0.1, "letgo"], [4, "lines"], [8, "cloudIn"], [12.2, "craft"], [13.4, "hardover"], [15.5, "struck"], [16.6, "pressure"], [18.6, "tapped"], [22.7, "tapped"], [26.4, "bite"]],
  "r_market.paper": [[0.05, "press"], [2.9, "slip"], [6, "crowd"]],
  "r_market.strip": [[0.1, "press"], [4.9, "slip"], [5.4, "palm"]],
  "r_return.open": [[0.4, "slack"], [4.4, "speaker"]],
  "r_return.tap": [[1.2, "finger"], [1.55, "finger"], [3.2, "finger"]],
  "r_line.kettle": [[0.1, "gust"], [5.2, "birdwhistle"]],
};
export class SunAudio {
  ctx: AudioContext | null = null;
  sfx = 0.9;
  music = 0.7;
  /** Voices, the radio and Eska's taps; wind, rain, the sea and the crowd. */
  talk = 0.9;
  amb = 0.8;
  private out!: GainNode;
  private fx!: GainNode;
  /** Everything that steps back for a warning or somebody speaking; and what doesn't. */
  private body!: GainNode;
  private clear!: GainNode;
  speech!: GainNode;
  private air!: GainNode;
  private live = new Set<AudioScheduledSourceNode>();
  /** Most sounds at once since this was last read. */
  peak = 0;
  private vital = false;
  private late = 0;
  private warnedTo = 0;
  private spokenTo = 0;
  private stillTo = 0;
  private bed = new SpireBed();
  private tower!: { breath: { g: GainNode; f: BiquadFilterNode }; groan: { g: GainNode; f: BiquadFilterNode }; sled: { g: GainNode; f: BiquadFilterNode } };
  private feetAt = 0;
  /** The score of being hunted, and which of the tower's strikes it has already heard about. */
  private dread!: Dread;
  private band!: Score;
  private struckAt = -9;
  private boomAt = -9;
  private curve = new Map<number, Float32Array<ArrayBuffer>>();
  /** The Helion guns: when the last shot was, how many in this burst, which barrel, and the bed under them. */
  private burstOf = { at: -9, n: 0, side: 0 };
  private roll!: { g: GainNode; f: BiquadFilterNode };
  private hitAt = new Map<string, number>();
  private ran = "";
  private score!: GainNode;
  private hall!: ConvolverNode;
  private noise!: AudioBuffer;
  private wind!: { g: GainNode; f: BiquadFilterNode; g2: GainNode };
  private drone!: { g: GainNode; f: BiquadFilterNode };
  private engine!: { g: GainNode; o: OscillatorNode; o2: OscillatorNode; f: BiquadFilterNode };
  private deep!: { g: GainNode; f: BiquadFilterNode };
  /** The tower's light: a hum you feel, and what it does to sand. */
  private ray!: { g: GainNode; o: OscillatorNode; o2: OscillatorNode; hiss: GainNode; f: BiquadFilterNode };
  /** The war's own beds: rain on whatever is overhead, the sea, and a great many people. */
  private beds!: { rain: { g: GainNode; f: BiquadFilterNode }; sea: { g: GainNode; f: BiquadFilterNode }; crowd: { g: GainNode; f: BiquadFilterNode } };
  /** What there is to hear of a battle, or nothing. Set by the page every frame. */
  war: Noise | null = null;
  private beatAt = 0;
  private step = 0;
  private heat = 0;
  private phraseAt = 0;
  private ear: Ear = { x: 0, y: 0, z: 0, yaw: 0 };
  /** Browsers allow sound only after a tap or key. */
  wake() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return;
    const c = (this.ctx = new C());
    const press = c.createDynamicsCompressor();
    press.threshold.value = -14;
    press.ratio.value = 5;
    press.release.value = 0.22;
    this.out = c.createGain();
    // Nothing leaves here past full scale: what is too loud is bent over, not cut off flat.
    const room = c.createGain(), lid = c.createWaveShaper(), bend = new Float32Array(1025);
    for (let i = 0; i < 1025; i++) { const x = (i / 512 - 1) * 4, a = Math.abs(x); bend[i] = Math.sign(x) * (a < 0.55 ? a : 0.55 + 0.4 * Math.tanh((a - 0.55) / 0.55)); }
    room.gain.value = 0.25;
    lid.curve = bend;
    this.out.connect(press).connect(room).connect(lid).connect(c.destination);
    this.fx = c.createGain();
    this.score = c.createGain();
    this.body = c.createGain();
    this.clear = c.createGain();
    this.speech = c.createGain();
    this.air = c.createGain();
    this.body.connect(this.out);
    // Everything is made of heavier stuff than a speaker's: the weight is brought up, and whatever is bright steps back.
    const weight = c.createBiquadFilter(), dull = c.createBiquadFilter();
    weight.type = "lowshelf"; weight.frequency.value = 130; weight.gain.value = 3.5;
    dull.type = "highshelf"; dull.frequency.value = 3000; dull.gain.value = -8;
    this.fx.connect(weight).connect(dull).connect(this.body);
    this.score.connect(this.body);
    this.air.connect(this.body);
    this.clear.connect(this.out);
    this.speech.connect(this.out);
    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const d = this.noise.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      brown = (brown + 0.03 * w) / 1.03;
      d[i] = w * 0.55 + brown * 5;
    }
    // An open, stony space.
    const len = c.sampleRate * 2.8,
      ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const a = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const k = i / len;
        lp += ((Math.random() * 2 - 1) * (1 - k) ** 3.2 - lp) * (0.55 - 0.42 * k);
        a[i] = lp;
      }
    }
    this.hall = c.createConvolver();
    this.hall.buffer = ir;
    const wet = c.createGain();
    wet.gain.value = 0.5;
    this.hall.connect(wet).connect(this.out);
    const loop = (type: BiquadFilterType, freq: number, q: number, to: AudioNode, rate = 1) => {
      const s = c.createBufferSource(),
        f = c.createBiquadFilter(),
        g = c.createGain();
      s.buffer = this.noise;
      s.loop = true;
      s.playbackRate.value = rate;
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      g.gain.value = 0;
      s.connect(f).connect(g).connect(to);
      s.start();
      return { f, g };
    };
    const low = loop("bandpass", 240, 0.5, this.air),
      high = loop("bandpass", 1700, 1.6, this.air, 0.8);
    this.roll = loop("bandpass", 135, 0.8, this.fx, 0.55);
    this.tower = { breath: loop("bandpass", 170, 5, this.air, 0.4), groan: loop("bandpass", 430, 11, this.fx, 0.5), sled: loop("bandpass", 1500, 0.6, this.fx, 0.9) };
    this.wind = { g: low.g, f: low.f, g2: high.g };
    this.deep = loop("lowpass", 70, 1, this.fx, 0.35);
    // Drone: five detuned strings and a sub, opened by a filter as the fight heats up.
    const dg = c.createGain(),
      df = c.createBiquadFilter();
    dg.gain.value = 0;
    df.type = "lowpass";
    df.frequency.value = 260;
    df.connect(dg);
    dg.connect(this.score);
    dg.connect(this.hall);
    [0.5, 1, 1.004, 1.498, 2.003].forEach((k, i) => {
      const o = c.createOscillator(),
        g = c.createGain();
      o.type = i ? "sawtooth" : "sine";
      o.frequency.value = ROOT * k;
      g.gain.value = i ? 0.05 : 0.2;
      const v = c.createOscillator(),
        vg = c.createGain();
      v.frequency.value = 0.09 + i * 0.043;
      vg.gain.value = ROOT * k * 0.0035;
      v.connect(vg).connect(o.frequency);
      v.start();
      o.connect(g).connect(df);
      o.start();
    });
    this.drone = { g: dg, f: df };
    const eg = c.createGain(),
      ef = c.createBiquadFilter(),
      o = c.createOscillator(),
      o2 = c.createOscillator();
    eg.gain.value = 0;
    ef.type = "lowpass";
    ef.frequency.value = 500;
    o.type = "sawtooth";
    o2.type = "square";
    o.connect(ef);
    o2.connect(ef);
    ef.connect(eg).connect(this.fx);
    o.start();
    o2.start();
    this.engine = { g: eg, o, o2, f: ef };
    const rg = c.createGain(),
      rf = c.createBiquadFilter(),
      r1 = c.createOscillator(),
      r2 = c.createOscillator(),
      sizzle = loop("bandpass", 2600, 0.7, this.fx, 1.3);
    rg.gain.value = 0;
    rf.type = "lowpass";
    rf.frequency.value = 420;
    r1.type = r2.type = "sawtooth";
    r1.connect(rf);
    r2.connect(rf);
    rf.connect(rg).connect(this.fx);
    r1.start();
    r2.start();
    this.beds = { rain: loop("highpass", 3400, 0.4, this.air, 1.15), sea: loop("bandpass", 420, 0.35, this.air, 0.55), crowd: loop("bandpass", 620, 0.7, this.air, 0.7) };
    this.ray = { g: rg, o: r1, o2: r2, hiss: sizzle.g, f: sizzle.f };
    this.dread = new Dread(c, this.score, this.hall, ROOT);
    this.band = new Score(c, this.score, this.hall);
    this.beatAt = c.currentTime + 0.3;
    this.phraseAt = c.currentTime + 6;
    this.levels();
  }
  levels(sfx = this.sfx, music = this.music, talk = this.talk, amb = this.amb) {
    this.sfx = sfx;
    this.music = music;
    this.talk = talk;
    this.amb = amb;
    if (!this.ctx) return;
    for (const n of [this.fx, this.clear]) n.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.05);
    this.speech.gain.setTargetAtTime(talk, this.ctx.currentTime, 0.05);
    this.air.gain.setTargetAtTime(amb, this.ctx.currentTime, 0.05);
    this.score.gain.setTargetAtTime(music, this.ctx.currentTime, 0.05);
  }
  hush(on: boolean) {
    if (this.ctx) this.out.gain.setTargetAtTime(on ? 0.0001 : 1, this.ctx.currentTime, 0.12);
  }
  /** A place in the world: quieter with distance, left or right of where you look, duller behind. */
  private place(at: V3 | null, reach = 14): { to: AudioNode; far: number } {
    const c = this.ctx!;
    const bus = this.vital ? this.clear : this.fx;
    if (!at) return { to: bus, far: 0 };
    const dx = at[0] - this.ear.x,
      dz = at[2] - this.ear.z,
      d = Math.hypot(dx, dz, at[1] - this.ear.y - 1.5);
    const g = c.createGain(),
      p = c.createStereoPanner(),
      f = c.createBiquadFilter();
    const a = Math.atan2(dx, -dz) - this.ear.yaw;
    p.pan.value = d < 0.8 ? 0 : clamp(Math.sin(a) * 0.85, -1, 1);
    g.gain.value = 1 / (1 + (d / reach) ** 1.4);
    f.type = "lowpass";
    f.frequency.value = clamp(16000 / (1 + d / 40) * (Math.cos(a) < -0.2 && d > 1 ? 0.45 : 1), 300, 18000);
    f.connect(g).connect(p).connect(bus);
    const w = c.createGain();
    w.gain.value = clamp(0.12 + d / 160, 0, 0.7);
    p.connect(w).connect(this.hall);
    return { to: f, far: d };
  }
  /** Is there room for one more? The quiet ones give way first. */
  private room(g: number) {
    const n = this.live.size;
    return n < VOICES.small || (n < VOICES.most && g >= 0.09) || (n < VOICES.ever && this.vital);
  }
  private keep(s: AudioScheduledSourceNode) {
    this.live.add(s);
    this.peak = Math.max(this.peak, this.live.size);
    s.onended = () => { this.live.delete(s); s.disconnect(); };
  }
  /** Begun again somewhere else: whatever was still ringing is let down in a moment and thrown away. */
  private sweep() {
    const c = this.ctx!, t = c.currentTime;
    for (const n of [this.body, this.clear, this.speech]) { const g = n === this.body ? 1 : n === this.clear ? this.sfx : this.talk; n.gain.cancelScheduledValues(t); n.gain.setTargetAtTime(0, t, 0.015); n.gain.setTargetAtTime(g, t + 0.09, 0.05); }
    for (const s of this.live) try { s.stop(t + 0.08); } catch { /* it had not begun */ }
    this.warnedTo = this.spokenTo = 0;
    this.stillTo = t + 0.1;
    this.burstOf.n = 0;
  }
  across(from: number, to: number, t: number): AudioNode {
    const c = this.ctx!, p = c.createStereoPanner(), g = c.createGain();
    p.pan.setValueAtTime(clamp(from, -1, 1), c.currentTime);
    p.pan.linearRampToValueAtTime(clamp(to, -1, 1), c.currentTime + t);
    g.gain.value = 0.9;
    g.connect(p).connect(this.vital ? this.clear : this.fx);
    return g;
  }
  still(t: number) {
    const now = this.ctx!.currentTime;
    this.stillTo = now + t;
    this.body.gain.cancelScheduledValues(now);
    this.body.gain.setTargetAtTime(t ? 0.015 : 1, now, 0.02);
  }
  /** A line has begun: the radio opens before it, and what matters is not shouted over. Nobody's voice is recorded; there are only the words. */
  line(words: string, radio: boolean, aloud = 0) {
    const c = this.ctx;
    if (!c || c.state !== "running" || !words) return;
    if (/[!…]|\bRen\b/.test(words)) this.spokenTo = c.currentTime + Math.min(3.2, 0.8 + words.length * 0.045);
    // Said out loud, everything else makes room for as long as it takes.
    if (aloud) this.spokenTo = Math.max(this.spokenTo, c.currentTime + aloud);
    if (!radio) return;
    this.burst(this.speech, { f: 1900, q: 3, t: 0.05, g: 0.16 });
    this.burst(this.speech, { f: 2300, f1: 1700, q: 0.9, t: Math.min(2.4, 0.4 + words.length * 0.035), g: 0.022, rise: 0.05 });
    this.burst(this.speech, { f: 1500, q: 4, t: 0.04, g: 0.1, at: Math.min(2.4, 0.4 + words.length * 0.035) });
  }
  burst(to: AudioNode, o: { f: number; f1?: number; q?: number; t: number; g: number; at?: number; type?: BiquadFilterType; rise?: number; rate?: number }) {
    if (!this.room(o.g)) return;
    const c = this.ctx!,
      t = c.currentTime + (o.at ?? 0) + this.late,
      s = c.createBufferSource(),
      f = c.createBiquadFilter(),
      g = c.createGain();
    s.buffer = this.noise;
    s.playbackRate.value = o.rate ?? 1;
    f.type = o.type ?? "bandpass";
    f.Q.value = o.q ?? 1;
    f.frequency.setValueAtTime(o.f, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + o.t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.g, t + (o.rise ?? 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.t);
    s.connect(f).connect(g).connect(to);
    this.keep(s);
    s.start(t, Math.random() * 2);
    s.stop(t + o.t + 0.05);
  }
  tone(to: AudioNode, o: { f: number; f1?: number; t: number; g: number; at?: number; type?: OscillatorType; rise?: number }) {
    if (!this.room(o.g * 1.6)) return;
    const c = this.ctx!,
      t = c.currentTime + (o.at ?? 0) + this.late,
      s = c.createOscillator(),
      g = c.createGain();
    s.type = o.type ?? "sine";
    const off = 0.988 + Math.random() * 0.024;
    s.frequency.setValueAtTime(o.f * off, t);
    if (o.f1) s.frequency.exponentialRampToValueAtTime(o.f1 * off, t + o.t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.g, t + (o.rise ?? 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.t);
    if (s.type === "sawtooth" || s.type === "square") {
      // An oscillator's bare edge is a machine's voice: it goes through a throat first.
      const lp = c.createBiquadFilter();
      lp.type = "lowpass"; lp.frequency.value = clamp(Math.max(o.f, o.f1 ?? 0) * 3.2, 190, 1500);
      s.connect(lp).connect(g).connect(to);
    } else s.connect(g).connect(to);
    this.keep(s);
    s.start(t);
    s.stop(t + o.t + 0.05);
  }
  /** Driven until it breaks up: one more node, thrown away with what was played into it. */
  grit(to: AudioNode, drive: number): AudioNode {
    const c = this.ctx!, s = c.createWaveShaper(), g = c.createGain();
    let k = this.curve.get(drive);
    if (!k) { k = new Float32Array(257); for (let i = 0; i < 257; i++) k[i] = Math.tanh((i / 128 - 1) * drive) * 0.92; this.curve.set(drive, k); }
    s.curve = k;
    s.connect(g).connect(to);
    return s;
  }
  /** Struck steel: inharmonic partials over a hard transient. */
  steel(to: AudioNode, base: number, g: number, ring: number, n = 6) {
    const R = [1, 1.483, 2.09, 2.756, 3.79, 5.404, 6.85];
    for (let i = 0; i < n; i++) this.tone(to, { f: base * R[i] * (1 + (Math.random() - 0.5) * 0.012), t: ring / (1 + i * 0.42), g: (g * 0.24) / (1 + i * 0.35), type: i > 3 ? "triangle" : "sine" });
    this.burst(to, { f: 2600, q: 0.6, t: 0.045, g: g * 0.8 });
    this.burst(to, { f: 420, q: 1.2, t: 0.09, g: g * 0.8 });
    this.tone(to, { f: 170, f1: 70, t: 0.13, g: g * 0.7 });
  }
  drum(to: AudioNode, f: number, g: number, at = 0, skin = 0.3) {
    this.tone(to, { f: f * 1.7, f1: f, t: 0.62, g, at });
    this.tone(to, { f: f * 2.9, f1: f * 2.2, t: 0.2, g: g * 0.3, at });
    this.burst(to, { f: 900, f1: 200, q: 0.8, t: 0.09, g: g * skin, at });
  }
  /** Glass coming down: `n` bits over `over` seconds. */
  private shards(to: AudioNode, g: number, n: number, over: number, low = 2100) {
    for (let i = 0; i < n; i++) this.tone(to, { f: low * (1 + Math.random() * 2.1), t: 0.07 + Math.random() * 0.2, g: g * (0.4 + Math.random() * 0.6), at: Math.random() ** 1.6 * over });
    this.burst(to, { f: 6400, f1: 3000, q: 0.8, t: Math.min(0.4, 0.08 + over * 0.5), g: g * 2.4, type: "highpass" });
  }
  /** The two guns. One is sand forced through a narrow place, with glass ringing after it. The other hardly breathes. */
  private gun(id: GunId, to: AudioNode) {
    if (id === "helion") {
      // Two mechanisms, one after the other, each with a pitch of its own, so a long burst can be followed.
      const b = this.burstOf, now = this.ctx!.currentTime, own = to === this.fx, gap = now - b.at, side = own ? (b.side ^= 1) : Math.random() < 0.5 ? 1 : 0, k = side ? 1.09 : 0.94, p = Math.random() * 0.04, fast = own && gap < 0.3;
      if (own) (b.n = gap < 0.4 ? b.n + 1 : 1), (b.at = now);
      // The first thirty-five thousandths: a dry latch, and a short hard crack.
      this.burst(to, { f: 900 * k, q: 3, t: 0.018, g: 0.5, rise: 0.001 });
      this.burst(to, { f: 4200 * k, f1: 420, q: 0.35, t: 0.085, g: 1.1, at: 0.005, rise: 0.001, type: "lowpass" });
      // Then the weight: the chest, and a knock on the hull that a small speaker can still make.
      this.tone(to, { f: 126 * k, f1: 36, t: 0.2, g: 0.95, at: 0.012 });
      this.burst(to, { f: 330 * k, f1: 210, q: 1.7, t: 0.12, g: 0.62, at: 0.03 });
      this.tone(to, { f: 262 * k, f1: 185, t: 0.09, g: 0.26, at: 0.03, type: "triangle" });
      if (!own) return;
      // What it puts back: every shot when they are slow, shared between them when they aren't.
      if (!fast || b.n % 3 === 0) for (const at of [0.19 + p, 0.25 + p]) { this.burst(to, { f: 1050 * k, q: 4, t: 0.035, g: 0.3, at }); this.tone(to, { f: 410 * k, t: 0.05, g: 0.06, at, type: "triangle" }); }
      this.burst(to, { f: 760, f1: 420, q: 0.9, t: 0.13, g: 0.17, at: 0.085, rise: 0.02 });
      if (!fast || b.n % 4 === 1) this.burst(this.hall, { f: 430, f1: 170, q: 0.7, t: 0.46, g: 0.34, at: 0.24, rise: 0.06 });
      return;
    }
    if (id === "glass") {
      report(this, to, 0.6, 0.95 + Math.random() * 0.12);
      // Sand, falling out of the air after it.
      this.burst(to, { f: 1700, f1: 700, q: 0.6, t: 0.34, g: 0.13, at: 0.07, rise: 0.04 });
      this.burst(this.hall, { f: 700, f1: 160, q: 0.5, t: 0.4, g: 0.5, at: 0.03 });
      return;
    }
    boom(this, to, { s: 0.75, far: 14, plain: true });
    this.tone(to, { f: 71, f1: 29, t: 0.9, g: 0.7, at: 0.02 });
    for (const [k, g] of [[1, 0.2], [1.483, 0.1], [2.09, 0.06]]) this.tone(to, { f: 98 * k, t: 2.4 / k, g, at: 0.03, rise: 0.02 });
    this.burst(this.hall, { f: 620, f1: 90, q: 0.5, t: 1.6, g: 0.7, at: 0.05, rise: 0.05 });
  }
  /** The player's own gun, the instant the trigger is pulled. */
  shot(id: GunId) {
    if (this.ctx?.state === "running") this.gun(id, this.fx);
  }
  /** The trigger is let go: something spinning runs down, a valve breathes out, and the last case rolls across the deck. */
  private released() {
    const b = this.burstOf, long = b.n >= 5, to = this.fx;
    b.n = 0;
    this.tone(to, { f: long ? 210 : 150, f1: 38, t: long ? 1.15 : 0.6, g: 0.075, type: "sawtooth" });
    if (!long) return;
    this.burst(to, { f: 5200, f1: 1500, q: 0.6, t: 0.75, g: 0.17, at: 0.12, rise: 0.05 });
    const roll = this.across(0.5, -0.6, 1.3);
    for (let i = 0; i < 6; i++) this.tone(roll, { f: 940 + (i % 2) * 130, t: 0.06, g: 0.05 * (1 - i / 8), at: 0.3 + 0.09 * i + 0.022 * i * i, type: "triangle" });
    this.burst(this.hall, { f: 340, f1: 130, q: 0.6, t: 1.1, g: 0.4, at: 0.1, rise: 0.15 });
  }
  /** `early`: this shot was already heard. */
  event(e: SunEvent, v: SunView, early = false) {
    if (!this.ctx || this.ctx.state !== "running") return;
    const t = this.ctx.currentTime, d = Math.hypot(e.x - this.ear.x, e.y - this.ear.y, e.z - this.ear.z);
    if (e.k === "impact" || e.k === "struck") {
      // Ten things hit in the same instant are one sound; and from a long way off it takes its time.
      const id = e.k + e.t, far = clamp((d - 60) / 343, 0, 1.2);
      if (t - (this.hitAt.get(id) ?? -9) < 0.045) return;
      this.hitAt.set(id, t);
      this.late = far;
    }
    this.vital = e.k === "warn" || (e.k === "cue" && !!v.spire && WARNINGS.has(e.t ?? ""));
    if (this.vital) this.warnedTo = Math.max(this.warnedTo, t + (e.k === "warn" ? 0.45 : 1.1));
    try { this.heard(e, v, early); } finally { this.vital = false; this.late = 0; }
  }
  private heard(e: SunEvent, v: SunView, early: boolean) {
    const at: V3 = [e.x, e.y, e.z],
      // A friend's own sounds come from where the friend is, and some only they would hear.
      theirs = e.w !== undefined && e.w !== v.seat,
      self = this.place(theirs ? at : null, e.k === "step" || e.k === "land" ? 4 : 9).to;
    if (theirs && ["ready", "charge", "tired", "sheathe", "load", "swap", "empty"].includes(e.k)) return;
    const p = clamp(e.p, 0, 1.5);
    const here = (reach?: number) => this.place(at, reach).to;
    switch (e.k) {
      case "swing": case "draw": {
        // The air says how fast it went and which way: higher and shorter for quick cuts, falling for ones that fall.
        const st = v.sw?.s ?? "flat",
          down = st === "fall" || st === "heavy" || st === "air";
        this.burst(self, { f: (down ? 1050 : 330) + p * 260, f1: (down ? 290 : 1150) + p * 620, q: 1 + 0.6 * p, t: 0.23 - p * 0.07, g: 0.24 + p * 0.4, rise: 0.05 });
        if (st === "heavy") { this.burst(self, { f: 220, f1: 90, q: 0.8, t: 0.32, g: 0.4, rise: 0.08 }); this.tone(self, { f: 588, f1: 294, t: 0.5, g: 0.06 }); }
        else if (st === "counter") { this.steel(self, 1320, 0.2, 0.9, 4); this.burst(self, { f: 3800, f1: 7000, q: 3, t: 0.12, g: 0.2 }); }
        else if (st === "slide" || st === "run") this.burst(self, { f: 1900, f1: 700, q: 0.5, t: 0.24, g: 0.12 });
        else if (st === "thrust") this.burst(self, { f: 3200, f1: 5200, q: 4, t: 0.1, g: 0.12 });
        if (e.k === "draw") { this.burst(self, { f: 2200, f1: 6500, q: 3, t: 0.3, g: 0.3, rise: 0.12 }); this.steel(self, 900, 0.22, 1.2, 4); }
        break;
      }
      case "whoosh": {
        const to = here(9);
        if (e.t === "raw") { this.tone(to, { f: 62, f1: 124, t: 1, g: 0.5, type: "sawtooth", rise: 0.6 }); this.burst(to, { f: 200, f1: 1500, q: 2, t: 1.1, g: 0.35, rise: 0.8 }); }
        else this.burst(to, { f: 320, f1: 900, q: 1, t: 0.32, g: e.t === "heavy" ? 0.35 : 0.13, rise: 0.12 });
        break;
      }
      case "hit": {
        if (e.t === "far" || e.t === "ally") { this.burst(here(9), { f: 1300, f1: 400, q: 0.8, t: 0.1, g: 0.25 }); break; }
        const to = here();
        // A light cut only hisses; a heavy one lands in three layers, the last of them low.
        if (e.t !== "hard" && p > 0.5) { this.tone(to, { f: 92, f1: 30, t: 0.34, g: 0.55 + p * 0.4, at: 0.012 }); this.burst(to, { f: 620, f1: 120, q: 0.5, t: 0.24, g: 0.3 + p * 0.45, at: 0.01 }); this.burst(this.hall, { f: 900, f1: 200, q: 0.5, t: 0.2, g: p * 0.3 }); }
        if (e.t === "hard") this.steel(to, 260, 0.6, 0.5, 5);
        else { this.burst(to, { f: 1500, f1: 260, q: 0.7, t: 0.13, g: 0.35 + p * 0.45 }); this.tone(to, { f: 150, f1: 48, t: 0.2, g: 0.3 + p * 0.55 }); this.burst(to, { f: 3600, q: 2, t: 0.06, g: 0.3 }); if (e.t === "weak" || e.t === "open") this.steel(to, 700, 0.18, 0.4, 3); }
        break;
      }
      case "block":
        if (e.t === "far") this.steel(here(8), 520, 0.2, 0.3, 4);
        else if (e.t === "shield") { this.steel(here(), 150, 0.6, 0.7, 5); this.tone(here(), { f: 88, f1: 52, t: 0.3, g: 0.7 }); }
        else this.steel(here(), 430, 0.55, 0.45);
        break;
      case "fire": {
        const [id, on] = (e.t ?? "glass").split(":") as [GunId, string | undefined];
        if (!early) this.gun(id, theirs ? here(id === "glass" ? 26 : 12) : self);
        if (on === "sand") this.burst(here(), { f: 900, f1: 190, q: 0.6, t: 0.2, g: 0.36, at: 0.03 });
        else if (on) { this.burst(here(), { f: 3000, f1: 700, q: 0.8, t: 0.09, g: 0.36, at: 0.02 }); this.shards(here(), 0.035, id === "glass" ? 5 : 2, 0.16); }
        break;
      }
      case "struck": {
        const to = here(18);
        if (e.t === "turned") this.steel(to, 720, 0.6, 0.7, 5);
        else if (e.t === "mirror") { this.steel(to, 1180, 0.7, 2.2, 5); this.tone(to, { f: 2360, f1: 590, t: 0.5, g: 0.12 }); }
        else if (e.t === "crack") this.shards(to, 0.07, 9, 0.22, 2600);
        else if (e.t === "shatter") { this.shards(to, 0.12, 26, 0.9, 1900); this.steel(to, 330, 0.6, 1.2, 5); }
        else if (e.t === "shield") { this.steel(to, 165, 0.5 + p * 0.3, 0.6, 5); if (p < 0.8) this.shards(to, 0.035, 4, 0.14); }
        else if (e.t === "hard") this.steel(to, 290, 0.5, 0.4, 5);
        else if (e.t === "mark") this.steel(to, 880, 0.2, 0.3, 3);
        else {
          this.burst(to, { f: 1300, f1: 240, q: 0.7, t: 0.11, g: 0.3 + p * 0.4 });
          this.tone(to, { f: 150, f1: 50, t: 0.18, g: 0.25 + p * 0.45 });
          // A small dry knock close to the ear: that one landed.
          if (!theirs) { this.tone(self, { f: e.t === "head" ? 1240 : 700, t: 0.05, g: 0.13, type: "triangle" }); if (e.t === "head") this.tone(self, { f: 1860, t: 0.09, g: 0.09, at: 0.035, type: "triangle" }); }
        }
        break;
      }
      case "empty":
        if (e.t === "none") break;
        this.burst(self, { f: 2500, q: 4, t: 0.03, g: 0.3 });
        this.tone(self, { f: 190, f1: 140, t: 0.05, g: 0.16, type: "triangle" });
        break;
      case "load":
        if (e.t === "vent") { this.burst(self, { f: 1900, f1: 520, q: 0.5, t: 1.5, g: 0.55, rise: 0.03 }); this.steel(self, 165, 0.35, 0.6, 4); break; }
        if (e.t === "noon") { this.tone(self, { f: 1176, t: 0.9, g: 0.05, rise: 0.02 }); this.tone(self, { f: 1764, t: 0.7, g: 0.03, at: 0.05, rise: 0.02 }); }
        else if (p < 0.5) this.burst(self, { f: 3000, f1: 5400, q: 1.1, t: 1, g: 0.17, rise: 0.22 });
        else { this.burst(self, { f: 1800, q: 3, t: 0.04, g: 0.35 }); this.tone(self, { f: 1568, t: 0.35, g: 0.06, at: 0.02 }); this.tone(self, { f: 130, f1: 90, t: 0.07, g: 0.2 }); }
        break;
      case "swap":
        if (e.t === "blade") { this.burst(self, { f: 2200, f1: 6000, q: 3, t: 0.22, g: 0.2, rise: 0.1 }); this.steel(self, 900, 0.14, 0.8, 4); }
        else { this.burst(self, { f: 700, f1: 1500, q: 0.8, t: 0.16, g: 0.2, rise: 0.05 }); this.burst(self, { f: 1500, q: 3, t: 0.04, g: 0.3, at: 0.17 }); this.tone(self, { f: e.t === "noon" ? 588 : 1470, t: 0.4, g: 0.05, at: 0.18 }); }
        break;
      case "throw": this.burst(self, { f: 420, f1: 1300, q: 0.9, t: 0.24, g: 0.32, rise: 0.08 }); break;
      case "sip": for (const at of [0.12, 0.42, 0.74]) { this.tone(self, { f: 210, f1: 330, t: 0.09, g: 0.13, at }); this.burst(self, { f: 620, f1: 340, q: 3, t: 0.13, g: 0.17, at }); } break;
      case "pool":
        this.tone(here(20), { f: 74, f1: 30, t: 0.8, g: 0.9 });
        if (e.t === "sand") { this.burst(here(20), { f: 1700, f1: 380, q: 0.5, t: 1.9, g: 0.5, rise: 0.1 }); this.rumble(0.4, 1.4); }
        else { this.burst(here(20), { f: 2600, f1: 260, q: 0.5, t: 0.4, g: 0.7 }); this.steel(here(20), 140, 0.4, 0.8, 4); }
        break;
      case "mirage":
        if (e.t === "hit") { this.burst(here(), { f: 1900, f1: 700, q: 0.8, t: 0.24, g: 0.24, rise: 0.05 }); break; }
        [0, 3, 4, 6].forEach((n, i) => this.tone(here(20), { f: ROOT * 8 * 2 ** (SCALE[e.t === "in" ? n : 6 - n] / 12), t: 0.9, g: 0.06, at: i * 0.07, rise: 0.05 }));
        this.burst(here(20), { f: e.t === "in" ? 500 : 2600, f1: e.t === "in" ? 2600 : 500, q: 1, t: 0.6, g: 0.2, rise: 0.2 });
        break;
      case "shot": { const to = here(24); if (e.t === "ally") { this.burst(to, { f: 1900, f1: 200, q: 0.5, t: 0.22, g: 0.4, type: "lowpass" }); this.tone(to, { f: 130, f1: 42, t: 0.16, g: 0.3 }); } else report(this, to, 0.8, 0.9 + Math.random() * 0.1); if (e.t === "back") this.steel(self, 760, 0.7, 1.2, 6); break; }
      case "alarm": for (const k of [0, 1, 2]) this.horn(e.t === "far" ? here(60) : self, ROOT * (k === 2 ? 2 : 1.5), 0.75, k * 0.62, e.t === "far" ? 0.16 : 0.3); break;
      case "banner": if (e.t === "up") { this.drum(self, 40, 1.1); this.horn(self, ROOT * 1.5, 0.5, 0.1, 0.25); this.horn(self, ROOT * 2, 1.8, 0.62, 0.3); this.horn(self, ROOT * 3, 1.8, 0.62, 0.16); } else { this.drum(self, 38, 1); this.burst(here(), { f: 500, f1: 120, q: 0.6, t: 0.9, g: 0.6, at: 0.5 }); } break;
      case "swear": this.steel(self, 220, 0.8, 3.4, 7); this.drum(self, 41, 1.1); this.tone(self, { f: ROOT, t: 3.2, g: 0.3, rise: 0.1 }); break;
      case "lesson": this.tone(self, { f: ROOT * 6, t: 0.7, g: 0.1 }); this.tone(self, { f: ROOT * 8, t: 0.9, g: 0.08, at: 0.12 }); this.drum(self, 55, 0.45); break;
      case "guard": this.steel(here(), 360, 0.55 + p * 0.25, 0.5); break;
      case "parry":
      case "clash": this.steel(here(20), 610, 1, 1.9, 7); this.tone(self, { f: 1830, t: 1.6, g: 0.07 }); this.drum(self, 52, 0.7); break;
      case "break": this.steel(here(), 210, 0.9, 0.9); this.drum(self, 46, 0.9); this.burst(here(), { f: 2600, f1: 300, q: 0.6, t: 0.5, g: 0.5 }); break;
      case "hurt": this.tone(self, { f: 120, f1: 42, t: 0.32, g: 0.8 }); this.burst(self, { f: 700, f1: 150, q: 0.7, t: 0.22, g: 0.5 }); break;
      case "down": this.burst(here(), { f: 260, f1: 90, q: 0.7, t: 0.45, g: 0.7, at: 0.45 }); this.burst(here(), { f: 1900, q: 2, t: 0.3, g: 0.14, at: 0.5 }); break;
      case "step": {
        if (e.t === "stone") { this.burst(self, { f: 1100, q: 1, t: 0.05, g: 0.1 + p * 0.1 }); this.tone(self, { f: 95, f1: 60, t: 0.07, g: 0.14 }); }
        else { this.burst(self, { f: 2300, f1: 900, q: 0.5, t: 0.15, g: 0.07 + p * 0.09, rise: 0.03 }); this.burst(self, { f: 240, q: 0.8, t: 0.1, g: 0.12 }); }
        this.burst(self, { f: 5200, q: 3, t: 0.04, g: 0.025, at: 0.05 });
        // Ankle deep: the boot goes in, and comes out again.
        if (v.spire && !theirs && e.z - SHORE.z < BASIN.z1 && Math.abs(e.x - SHORE.x) < BASIN.x && e.y < BASIN.water + 0.2) { this.burst(self, { f: 700, f1: 1700, q: 0.9, t: 0.16, g: 0.2 + p * 0.1, rise: 0.02 }); this.burst(self, { f: 2900, f1: 1500, q: 1.4, t: 0.18, g: 0.09, at: 0.13, rise: 0.05 }); }
        break;
      }
      case "land": this.burst(self, { f: 500, f1: 120, q: 0.6, t: 0.25, g: 0.2 + p * 0.5 }); this.tone(self, { f: 80, f1: 40, t: 0.2, g: 0.2 + p * 0.4 }); break;
      case "dodge":
        if (e.t === "slide") { this.burst(self, { f: 2600, f1: 700, q: 0.5, t: 0.55, g: 0.36, rise: 0.04 }); this.burst(self, { f: 300, q: 0.7, t: 0.4, g: 0.2 }); }
        else if (e.t === "roll") { this.burst(self, { f: 700, f1: 240, q: 0.7, t: 0.26, g: 0.34, rise: 0.05 }); this.tone(self, { f: 92, f1: 48, t: 0.14, g: 0.32, at: 0.12 }); this.burst(self, { f: 1500, f1: 500, q: 0.5, t: 0.2, g: 0.18, at: 0.3 }); }
        else if (e.t === "back") { this.burst(self, { f: 420, f1: 950, q: 0.8, t: 0.2, g: 0.3, rise: 0.03 }); this.burst(self, { f: 2200, f1: 800, q: 0.5, t: 0.16, g: 0.16, at: 0.24 }); }
        else { this.burst(self, { f: 900, f1: 300, q: 0.7, t: 0.24, g: 0.34, rise: 0.04 }); this.burst(self, { f: 2400, f1: 1100, q: 0.5, t: 0.12, g: 0.12, at: 0.2 }); }
        break;
      // No: a dry double knock, close to the ear.
      case "refuse": for (const at of [0, 0.07]) this.tone(self, { f: e.t === "breath" ? 150 : 190, f1: 120, t: 0.05, g: 0.2, at, type: "triangle" }); if (e.t === "breath") this.burst(self, { f: 700, f1: 420, q: 2, t: 0.4, g: 0.14, rise: 0.12 }); break;
      // It goes by. Everything low, then the breath let go.
      case "evade": this.burst(self, { f: 3600, f1: 500, q: 1, t: 0.34, g: 0.5 }); this.tone(self, { f: 98, f1: 41, t: 0.9, g: 0.55 }); this.burst(self, { f: 300, f1: 700, q: 0.7, t: 0.6, g: 0.12, at: 0.35, rise: 0.2 }); break;
      // Metal gathering itself: each signal has its own voice, so it can be told apart with eyes elsewhere.
      case "warn": {
        const to = here(14);
        if (e.t === "2") { for (const f of [98, 103.8]) this.tone(to, { f, f1: f * 1.6, t: 0.66, g: 0.3, rise: 0.46, type: "sawtooth" }); this.steel(to, 147, 0.5, 0.9, 5); this.burst(to, { f: 320, f1: 1500, q: 1.6, t: 0.62, g: 0.42, rise: 0.48 }); }
        else if (e.t === "1") { this.steel(to, 311, 0.7, 0.8, 5); this.tone(to, { f: 156, f1: 185, t: 0.34, g: 0.22, rise: 0.2, type: "sawtooth" }); this.burst(to, { f: 600, f1: 1300, q: 1.6, t: 0.3, g: 0.5, rise: 0.22 }); }
        else { this.tone(to, { f: 233, f1: 262, t: 0.4, g: 0.17, rise: 0.12, type: "triangle" }); this.tone(to, { f: 247, f1: 220, t: 0.4, g: 0.13, rise: 0.12, type: "triangle" }); }
        break;
      }
      case "tired": this.burst(self, { f: 700, f1: 420, q: 2, t: 0.45, g: 0.14, rise: 0.15 }); break;
      case "sheathe": this.burst(self, { f: 5000, f1: 1500, q: 3, t: 0.35, g: 0.18, rise: 0.05 }); this.burst(self, { f: 500, q: 1, t: 0.05, g: 0.3, at: 0.33 }); break;
      case "click": this.steel(self, 1480, 0.2, 0.25, 4); this.burst(self, { f: 420, q: 1.2, t: 0.06, g: 0.34 }); break;
      case "salute": this.steel(here(12), e.t === "raise" ? 392 : 294, 0.34, 2.2, 5); break;
      case "wake": this.steel(self, 294, 0.5, 3.6, 6); this.tone(self, { f: 73, f1: 147, t: 3, g: 0.35, rise: 1.2 }); this.drum(self, 44, 0.8, 0.1); break;
      case "ready": this.tone(self, { f: 588, t: 1.1, g: 0.1, rise: 0.05 }); this.tone(self, { f: 882, t: 0.9, g: 0.05, rise: 0.05 }); break;
      case "charge": this.steel(self, 294, 0.5, 1.6, 5); this.drum(self, 50, 0.8); break;
      case "ability":
        if (e.t === "sight") { this.tone(self, { f: 294, f1: 73, t: 1.6, g: 0.3, rise: 0.02 }); this.burst(self, { f: 3000, f1: 200, q: 0.8, t: 1.3, g: 0.22 }); }
        else if (e.t === "step") this.burst(self, { f: 300, f1: 5000, q: 0.8, t: 0.34, g: 0.55, rise: 0.12 });
        else { this.drum(self, 34, 1.2); this.burst(self, { f: 1600, f1: 70, q: 0.4, t: 1, g: 0.9 }); }
        break;
      case "cut":
        if (e.t?.startsWith("disc")) { this.shards(here(60), 0.16, 18, 0.6); break; }
        if (e.t?.startsWith("mir")) { this.shards(here(60), 0.2, 34, 1.2, 1500); this.steel(here(60), 140, 0.35, 0.9, 5); this.burst(here(60), { f: 5200, f1: 1100, q: 0.5, t: 0.5, g: 0.6 }); break; }
        if (e.t?.startsWith("tie")) { this.burst(self, { f: 1500, f1: 260, q: 0.8, t: 0.18, g: 0.7 }); this.tone(self, { f: 190, f1: 74, t: 0.5, g: 0.4, type: "triangle" }); for (let i = 0; i < 5; i++) this.burst(self, { f: 340 - i * 30, q: 9, t: 0.14, g: 0.3, at: 0.2 + i * 0.13 }); break; }
        if (e.t?.startsWith("jug")) { this.burst(here(60), { f: 1100, f1: 420, q: 1, t: 0.14, g: 1 }); this.tone(here(60), { f: 310, f1: 170, t: 0.12, g: 0.6, type: "triangle" }); this.burst(here(60), { f: 2400, f1: 900, q: 0.7, t: 0.5, g: 0.35, at: 0.05 }); break; }
        this.steel(here(), 240, 0.8, 1, 6); this.burst(here(), { f: 1800, f1: 300, q: 0.6, t: 0.7, g: 0.5 }); this.burst(here(), { f: 200, q: 0.7, t: 0.4, g: 0.8, at: 0.55 }); break;
      case "impact": {
        if (e.t === "jar") { boom(this, here(44), { s: 1, far: Math.hypot(e.x - this.ear.x, e.z - this.ear.z), of: "earth" }); this.shards(here(40), 0.07, 10, 1, 1300); break; }
        if (e.t === "eye") { this.shards(here(160), 0.2, 24, 0.8, 1500); this.steel(here(160), 96, 0.9, 1.8, 6); this.burst(here(160), { f: 1600, f1: 90, q: 0.4, t: 1.2, g: 1 }); break; }
        if (e.t === "lens") { this.shards(here(90), 0.24, 46, 1.9, 1100); this.steel(here(90), 74, 1, 3.4, 7); this.tone(self, { f: 98, f1: 24, t: 1.6, g: 0.9 }); this.burst(here(90), { f: 3600, f1: 160, q: 0.4, t: 1.3, g: 1 }); break; }
        if (e.t === "mirror") { this.steel(here(40), 131, 0.9, 3.2, 7); this.tone(self, { f: 262, f1: 524, t: 1.8, g: 0.13, rise: 0.3 }); this.tone(self, { f: 393, f1: 786, t: 1.8, g: 0.08, rise: 0.5 }); this.drum(self, 42, 0.9, 0.12); break; }
        if (e.t === "hammer") { const to = here(26); this.drum(to, 30, 1.1); this.steel(to, 88, 0.7, 1.6, 6); this.burst(to, { f: 900, f1: 90, q: 0.5, t: 0.5, g: 0.8 }); break; }
        if (e.t === "steam") { this.burst(here(40), { f: 5200, f1: 1800, q: 0.4, t: 3.6, g: 0.9, rise: 0.05 }); this.tone(here(40), { f: 70, f1: 30, t: 1, g: 0.8 }); break; }
        if (e.t === "door") { this.steel(self, 62, 0.8, 3, 7); this.burst(self, { f: 260, f1: 90, q: 0.7, t: 2.4, g: 0.8, rise: 0.3 }); this.rumble(0.6, 2.4); break; }
        if (e.t === "noon") { this.steel(self, 588, 0.5, 2.6, 6); this.tone(self, { f: 1176, f1: 294, t: 1.6, g: 0.2, rise: 0.01 }); this.drum(self, 34, 1.2); break; }
        // What the drop is made of: glass by the ear, plates that come apart, and things a long way off that are not small.
        if (e.t === "shard") { this.steel(here(60), 96, 0.9, 1.6, 6); this.shards(here(60), 0.1, 22, 0.8, 1800); this.rumble(0.7, 1.2); break; }
        if (e.t === "joint") { this.steel(here(200), 128, 1, 2.4, 7); this.burst(here(200), { f: 1900, f1: 160, q: 0.4, t: 0.9, g: 1 }); this.rumble(0.8, 1.6); break; }
        if (e.t === "raider") { boom(this, here(90), { s: 1.1, far: 30, of: "ship" }); break; }
        if (e.t === "drum" || e.t === "engine") { boom(this, here(300), { s: 2.4, far: 40, of: "ship" }); for (let i = 0; i < 6; i++) this.steel(here(300), 70 + i * 23, 0.4, 2, 5); this.rumble(1, 3); break; }
        if (e.t === "drumface" || e.t === "ring") { this.steel(here(160), e.t === "ring" ? 210 : 150, 0.5, 0.7, 5); break; }
        const big = e.t === "crash" ? 1.4 : e.t === "bolt" ? 1 : 0.55;
        const to = here(30);
        // Many at once are one, with the others' bodies under it.
        const now = this.ctx!.currentTime, crowd = now - this.boomAt < 0.14;
        if (!crowd) this.boomAt = now;
        boom(this, to, { s: big * (0.6 + 0.4 * p), far: Math.hypot(e.x - this.ear.x, e.z - this.ear.z), of: "earth", plain: crowd || p < 0.3 });
        if (e.t === "crash") for (let i = 0; i < 7; i++) this.steel(self, 90 + Math.random() * 160, 0.4, 1.4, 4);
        break;
      }
      case "quake": this.rumble(p * 0.9, 1.6); break;
      case "breach": {
        const s = e.t === "stalker";
        const to = here(s ? 8 : 160);
        this.burst(to, { f: s ? 1400 : 600, f1: s ? 400 : 60, q: 0.4, t: s ? 0.5 : 4.5, g: s ? 0.4 : 1.1, rise: s ? 0.03 : 0.25 });
        if (!s) this.rumble(1.2, 5);
        break;
      }
      case "swallow": this.rumble(1.3, 4); for (let i = 0; i < 6; i++) this.steel(here(140), 70 + Math.random() * 90, 0.5, 2, 4); break;
      case "roar": {
        if (e.t === "sahrakai") this.voice(here(240), 1);
        else if (e.t === "stalker") { const to = here(12); for (let i = 0; i < 9; i++) this.burst(to, { f: 1300 + i * 60, q: 7, t: 0.04, g: 0.35, at: i * 0.045 }); }
        else if (e.t === "executioner" || e.t === "nahl" || e.t === "marshal") { this.drum(self, e.t === "nahl" ? 58 : 41, 1); this.steel(here(), e.t === "nahl" ? 340 : 180, 0.4, 2.4, 5); if (e.t === "marshal") this.horn(here(30), ROOT, 1.6, 0, 0.35); }
        else if (e.t === "guardian") { this.burst(here(), { f: 300, f1: 90, q: 1.5, t: 1, g: 0.6, rise: 0.2 }); }
        else this.burst(here(), { f: 900, f1: 700, q: 6, t: 0.16, g: 0.16 });
        break;
      }
      case "drum":
        if (e.t === "bell") { const to = here(120); this.steel(to, 98, 1, 7, 7); this.tone(to, { f: 98, t: 6, g: 0.4, rise: 0.01 }); this.tone(to, { f: 235, t: 3.5, g: 0.14, rise: 0.01 }); break; }
        this.drum(self, 38, e.t === "off" ? 0.35 : 0.75 + p * 0.5, 0, 0.5); if (e.t !== "off") this.rumble(0.35, 1); break;
      case "anchor": this.steel(self, 200, 0.8, 0.8, 5); this.drum(self, 48, 0.8); this.voice(self, 0.25); break;
      case "pickup": this.burst(self, { f: 1400, q: 0.8, t: 0.14, g: 0.22, rise: 0.04 }); this.tone(self, { f: 440, t: 0.5, g: 0.06 }); break;
      case "cue": {
        if (e.t === "rayfire" || e.t === "shipburst" || e.t === "towerup") this.dread.chord(ROOT, e.t === "towerup" ? 0.85 : 0.5, e.t === "towerup" ? 5.5 : 3.2, e.t === "towerup" ? 0 : 5);
        if (e.t) {
          const now = this.ctx!.currentTime, many = now - this.boomAt < 0.2;
          if (wrathSound(this, e.t, here, self, Math.hypot(e.x - this.ear.x, e.z - this.ear.z), many)) { if (!many) this.boomAt = now; if (["shipburst", "towerset", "armsopen"].includes(e.t) && now > this.struckAt + 6) (this.struckAt = now), this.band.strike(0.8); break; }
        }
        if (e.t && (v.spire || /^(railtap|platetap|breakup|intake)$/.test(e.t)) && spireSound(this, e.t, here, this.vital ? this.clear : self, v, this.ear)) break;
        const to = here(30);
        if (e.t === "chain") { for (const at of [0, 0.06, 0.13, 0.24]) this.tone(to, { f: 900 + at * 900, t: 0.3, g: 0.16 * 0.5, type: "triangle", at: at }); this.tone(to, { f: 1760, t: 0.9, g: 0.05, at: 0.35 }); }
        if (e.t === "tap") { for (let i = 0; i < 5; i++) this.tone(to, { f: 1500, t: 0.08, g: 0.08 * 0.5, type: "triangle", at: 0.4 + i * 0.16 }); this.burst(to, { f: 2400, f1: 1500, q: 0.7, t: 2.6, g: 0.1, rise: 0.5, at: 1.2 }); }
        if (e.t === "keys") for (let i = 0; i < 7; i++) this.tone(to, { f: 1900 + (i % 3) * 420, t: 0.25, g: 0.1 * 0.5, type: "triangle", at: 0.3 + i * 0.09 });
        if (e.t === "pins") for (let i = 0; i < 4; i++) this.tone(to, { f: 640 + (i % 2) * 90, t: 0.3, g: 0.18 * 0.5, type: "triangle", at: 0.3 + i * 0.32 });
        if (e.t === "dough") for (let i = 0; i < 3; i++) this.burst(to, { f: 260, f1: 110, q: 1, t: 0.16, g: 0.5, at: 0.3 + i * 0.5 });
        if (e.t === "stool") for (let i = 0; i < 4; i++) this.burst(to, { f: 520 + (i % 2) * 160, f1: 380, q: 5, t: 0.14, g: 0.3, at: 0.3 + i * 0.22 });
        if (e.t === "breath") { this.burst(to, { f: 620, f1: 900, q: 0.8, t: 1.6, g: 0.16, rise: 1, at: 0.3 }); this.burst(to, { f: 800, f1: 380, q: 0.8, t: 2.2, g: 0.2, rise: 0.3, at: 2 }); }
        if (e.t) this.orris(e.t, to, self, p);
        if (e.t === "knock") for (const at of [0, 0.3, 0.6]) this.burst(to, { f: 300, f1: 130, q: 1.6, t: 0.12, g: 0.9, at });
        break;
      }
      case "echo": [0, 3, 1].forEach((n, i) => this.flute(SCALE[n] + 24, 1.6, i * 0.7, 0.13)); break;
      case "checkpoint": this.drum(self, 55, 0.5); this.tone(self, { f: ROOT * 4, t: 2.2, g: 0.06, rise: 0.3 }); this.tone(self, { f: ROOT * 6, t: 2.2, g: 0.04, rise: 0.5 }); break;
      case "gate": if (p > 0.5) { this.tone(self, { f: ROOT * 6, t: 0.5, g: 0.1 }); this.tone(self, { f: ROOT * 9, t: 0.6, g: 0.07, at: 0.08 }); } else this.tone(self, { f: 160, f1: 110, t: 0.4, g: 0.2, type: "triangle" }); break;
      case "boost": this.burst(self, { f: 300, f1: 2600, q: 0.6, t: 0.8, g: 0.6, rise: 0.05 }); this.tone(self, { f: 70, f1: 200, t: 0.6, g: 0.3, type: "sawtooth" }); break;
      case "bolt":
        // Shutters, one after another; then the light finding somebody; then the light.
        if (e.t === "open") { for (let i = 0; i < 8; i++) { this.burst(here(120), { f: 900 + i * 90, q: 5, t: 0.05, g: 0.6, at: i * 0.055 }); this.steel(here(120), 190 + i * 16, 0.12, 0.3, 3); } this.tone(self, { f: 110, f1: 330, t: 1.5, g: 0.16, type: "sawtooth", rise: 1.2 }); break; }
        if (e.t === "hunt") { this.horn(self, ROOT * 1.06, 0.42, 0, 0.26); this.horn(self, ROOT * 1.5, 0.7, 0.34, 0.26); break; }
        if (e.t === "burn") { this.burst(self, { f: 500, f1: 3800, q: 0.5, t: 0.7, g: 0.7, rise: 0.05 }); this.tone(self, { f: 62, t: 0.8, g: 0.5 }); break; }
        this.tone(here(60), { f: 49, f1: 98, t: 1.2, g: 0.6, type: "sawtooth", rise: 1 }); this.burst(here(60), { f: 180, f1: 900, q: 1, t: 1.2, g: 0.6, rise: 1.05 }); break;
      case "ship": this.burst(this.fx, { f: 140, f1: 420, q: 0.6, t: 7, g: 0.5, rise: 4 }); break;
      case "lever":
        if (e.t === "brake") { this.steel(self, 118, 0.7, 0.9, 5); this.burst(self, { f: 1900, f1: 500, q: 1.2, t: 0.9, g: 0.35, at: 0.06 }); this.tone(self, { f: 74, f1: 46, t: 1.1, g: 0.4, at: 0.1 }); break; }
        if (e.t === "latch") { this.steel(self, 92, 1, 2.2, 7); this.drum(self, 34, 1.1); this.rumble(0.8, 2.4); break; }
        if (e.t === "valve" || e.t === "sluice") { for (let i = 0; i < 6; i++) this.steel(here(30), 210 + (i % 3) * 34, 0.22, 0.5, 4); this.burst(here(30), { f: 700, f1: 1500, q: 0.4, t: 4, g: e.t === "sluice" ? 1 : 0.6, rise: 0.8 }); if (e.t === "sluice") this.rumble(1, 4); }
        if (e.t === "helm") this.rumble(0.9, 4);
        this.burst(self, { f: 500, q: 1.4, t: 0.12, g: 0.6 }); this.steel(self, 150, 0.35, 0.7, 4); break;
      case "fail": this.drum(self, 36, 1); this.tone(self, { f: ROOT, f1: ROOT * 0.75, t: 3.5, g: 0.3, rise: 0.1 }); break;
    }
  }
  /** The Hundred-Ship War, by name. True when the name was one of these. */
  private assault(n: string, to: AudioNode, self: AudioNode): boolean {
    const bell = /^(citybell|faint)([0-5])$/.exec(n);
    if (bell) {
      // Six bells, one for each city: the same six wherever they are heard.
      const f = CITIES[+bell[2]].bell, far = bell[1] === "faint";
      this.bronze(far ? this.hall : to, f * (far ? 2 : 1), far ? 0.18 : 0.8, far ? 2.2 : 4.6, 0);
      return true;
    }
    switch (n) {
      case "gunfold": for (let i = 0; i < 5; i++) this.burst(self, { f: 700 + i * 90, q: 4, t: 0.05, g: 0.5, at: i * 0.12 }); this.tone(self, { f: 90, f1: 61, t: 0.9, g: 0.4, type: "sawtooth", rise: 0.15 }); this.steel(self, 118, 0.6, 0.9, 5); break;
      case "gunlock": this.tone(self, { f: 61, f1: 90, t: 0.7, g: 0.4, type: "sawtooth", rise: 0.15 }); this.steel(self, 142, 0.8, 1, 5); this.drum(self, 36, 0.9, 0.02); break;
      case "thunder": this.burst(self, { f: 1100, f1: 130, q: 0.4, t: 0.5, g: 0.5, at: 0.25 }); this.burst(self, { f: 150, f1: 50, q: 0.6, t: 4.5, g: 0.9, at: 0.4, rise: 0.4 }); this.rumble(0.8, 3.4); break;
      case "scrapeby": this.burst(self, { f: 700, f1: 260, q: 2.4, t: 1.6, g: 0.9, rise: 0.2 }); this.burst(self, { f: 2900, f1: 1300, q: 5, t: 1.1, g: 0.35, rise: 0.1 }); this.steel(self, 87, 0.8, 2, 6); this.rumble(0.9, 1.8); break;
      case "wake": this.burst(self, { f: 130, f1: 420, q: 0.6, t: 1.8, g: 0.8, rise: 0.6 }); this.tone(self, { f: 44, f1: 36, t: 2, g: 0.5, rise: 0.5 }); break;
      case "jets": this.burst(self, { f: 260, f1: 900, q: 0.4, t: 4.4, g: 0.85, rise: 1.6 }); this.tone(self, { f: 52, f1: 74, t: 4, g: 0.4, type: "sawtooth", rise: 1.4 }); break;
      // The foot takes it, sinks, and is caught.
      // A bolt down the inside of the glass, and a hand; and what is left in a cabin when everybody stops talking.
      case "boltfall": for (let i = 0; i < 9; i++) this.tone(self, { f: 2300 + (i % 3) * 410, t: 0.05, g: 0.13, at: 0.35 + i * 0.075 + (i % 2) * 0.02, type: "triangle" }); this.burst(self, { f: 700, f1: 420, q: 1.4, t: 0.09, g: 0.7, at: 1.14 }); break;
      case "hushed": { const now = this.ctx!.currentTime; this.stillTo = now + 5.2; this.body.gain.cancelScheduledValues(now); this.body.gain.setTargetAtTime(0.28, now + 0.9, 0.5); for (let i = 0; i < 3; i++) { this.burst(this.speech, { f: 760, f1: 1100, q: 0.9, t: 0.7, g: 0.12, at: 1.2 + i * 1.5, rise: 0.4 }); this.burst(this.speech, { f: 900, f1: 420, q: 0.9, t: 0.8, g: 0.14, at: 1.95 + i * 1.5, rise: 0.15 }); } for (let i = 0; i < 9; i++) this.burst(this.speech, { f: 2700 + (i % 2) * 300, q: 7, t: 0.03, g: 0.22, at: 1 + i * 0.5 + Math.random() * 0.12 }); break; }
      case "foot": this.drum(self, 28, 0.9); this.burst(self, { f: 420, f1: 110, q: 0.6, t: 0.9, g: 0.9 }); this.steel(self, 74, 0.8, 1.8, 6); this.burst(self, { f: 240, f1: 90, q: 1.2, t: 1.4, g: 0.5, at: 0.5, rise: 0.3 }); this.drum(self, 32, 0.8, 1.6); this.rumble(1, 2.4); break;
      case "buckles": for (let i = 0; i < 22; i++) this.burst(self, { f: 2300 + (i % 5) * 260, q: 7, t: 0.03, g: 0.2 + 0.25 * Math.random(), at: i * 0.045 + Math.random() * 0.03 }); break;
      case "green": this.tone(self, { f: 880, t: 0.35, g: 0.14 }); this.tone(self, { f: 1320, t: 0.6, g: 0.1, at: 0.14 }); this.burst(self, { f: 1900, q: 5, t: 0.03, g: 0.4 }); break;
      case "hatch": this.steel(self, 92, 0.7, 2.6, 7); this.drum(self, 30, 0.8, 0.5); this.burst(self, { f: 300, f1: 2400, q: 0.35, t: 2.4, g: 0.9, rise: 0.25, at: 0.45 }); this.rumble(0.8, 1.8); break;
      // Three strokes, high and cracked: there is time to get behind something.
      case "seabell": for (const at of [0, 0.42, 0.84]) this.bronze(to, 466, 0.8, 1.1, at); break;
      case "seawave": this.burst(to, { f: 240, f1: 700, q: 0.4, t: 3.4, g: 1, rise: 1.4 }); this.burst(to, { f: 2600, f1: 900, q: 0.5, t: 2.6, g: 0.5, at: 1.5, rise: 0.2 }); this.rumble(0.7, 2.6); break;
      case "cloth": this.burst(self, { f: 380, f1: 900, q: 0.6, t: 1.4, g: 0.8, rise: 0.3 }); for (let i = 0; i < 8; i++) this.burst(self, { f: 620 + Math.random() * 500, q: 0.9, t: 0.14, g: 0.4, at: 0.2 + i * 0.16 }); this.drum(self, 40, 0.5, 1.6); break;
      case "skimmer": this.tone(to, { f: 58, f1: 164, t: 3.4, g: 0.5, type: "sawtooth", rise: 1.6 }); this.burst(to, { f: 300, f1: 2200, q: 0.5, t: 3.4, g: 0.6, rise: 1.8 }); break;
      case "shutter": this.drum(self, 32, 1.1); this.steel(to, 104, 1, 2, 7); for (let i = 0; i < 9; i++) this.steel(to, 220 + Math.random() * 400, 0.2, 0.5, 3); this.burst(to, { f: 2000, f1: 200, q: 0.4, t: 1, g: 1 }); break;
      case "train": for (let i = 0; i < 16; i++) this.burst(to, { f: 210 + (i % 2) * 90, q: 3, t: 0.08, g: 0.3 + i * 0.04, at: i * 0.21 }); this.tone(to, { f: 41, f1: 58, t: 4.2, g: 0.7, type: "sawtooth", rise: 2.4 }); this.horn(to, 196, 1.4, 0.5, 0.3); this.horn(to, 247, 1.4, 0.5, 0.2); break;
      case "armbite": this.steel(self, 96, 0.8, 1, 6); this.steel(self, 101, 0.6, 1, 6); this.drum(self, 32, 0.9, 0.18); this.drum(self, 30, 1, 0.5); break;
      case "armlock": for (let i = 0; i < 4; i++) this.steel(self, 128 + i * 9, 0.5, 0.6, 5); this.drum(self, 29, 1.1); this.rumble(0.6, 1.2); break;
      case "barrier": for (let i = 0; i < 8; i++) this.burst(to, { f: 540, q: 5, t: 0.05, g: 0.5, at: i * 0.1 }); this.steel(to, 134, 0.8, 1.6, 6); break;
      case "archfall": this.burst(to, { f: 260, f1: 90, q: 0.7, t: 2.4, g: 0.7, rise: 0.5 }); this.drum(self, 26, 0.8, 2); this.burst(to, { f: 1500, f1: 120, q: 0.4, t: 1.6, g: 0.6, at: 2 }); this.rumble(0.7, 3.6); break;
      // The thing in the harbour, and what goes by over everybody's head.
      case "rise": this.burst(self, { f: 60, f1: 210, q: 0.7, t: 3.4, g: 1, rise: 1.6 }); this.steel(self, 41, 0.9, 4, 7); this.tone(self, { f: 27, f1: 41, t: 3.6, g: 0.6, rise: 1.2 }); this.rumble(0.5, 2.6); break;
      case "towerturn": this.burst(self, { f: 150, f1: 420, q: 4, t: 3.2, g: 0.9, rise: 1.4 }); this.burst(self, { f: 620, f1: 230, q: 9, t: 3, g: 0.35, rise: 1 }); break;
      case "passing": for (let i = 0; i < 16; i++) this.burst(this.across(-0.8 + i * 0.1, -0.6 + i * 0.1, 0.1), { f: 2500, f1: 360, q: 0.8, t: 0.09, g: 0.6, at: i * 0.075 }); this.burst(self, { f: 200, f1: 90, q: 0.8, t: 1.6, g: 0.7, at: 0.5, rise: 0.5 }); break;
      case "roofoff": this.steel(self, 87, 0.9, 1.6, 6); this.burst(self, { f: 900, f1: 220, q: 0.6, t: 1.1, g: 0.9 }); break;
      case "cheer": this.burst(this.speech, { f: 850, f1: 1250, q: 1.3, t: 0.95, g: 0.34, rise: 0.3 }); for (let i = 0; i < 12; i++) { const f = 160 + Math.random() * 190; this.tone(this.speech, { f, f1: f * 1.2, t: 0.7, g: 0.05, at: Math.random() * 0.3, type: "sawtooth", rise: 0.15 }); } break;
      case "relayvoice": this.burst(to, { f: 1500, q: 4, t: 0.05, g: 0.6 }); this.throat(to, 0.1); break;
      case "drain": this.burst(to, { f: 900, f1: 240, q: 0.6, t: 6, g: 0.9, rise: 0.5 }); this.burst(to, { f: 170, f1: 70, q: 2, t: 6, g: 0.7, rise: 1 }); for (let i = 0; i < 12; i++) this.tone(to, { f: 260 - i * 9, f1: 120, t: 0.12, g: 0.16, at: 1.4 + i * 0.34 }); break;
      case "engineburst": this.burst(self, { f: 130, f1: 760, q: 0.45, t: 2.4, g: 0.7, rise: 0.5 }); this.tone(self, { f: 40, f1: 66, t: 2.4, g: 0.45, type: "sawtooth", rise: 0.5 }); this.rumble(0.8, 2); break;
      case "enginedie": this.tone(self, { f: 74, f1: 21, t: 4.6, g: 0.5, type: "sawtooth" }); this.burst(self, { f: 700, f1: 70, q: 0.5, t: 4.2, g: 0.7 }); this.rumble(0.7, 3.4); break;
      case "sealslide": this.burst(to, { f: 2400, f1: 1500, q: 4, t: 1.1, g: 0.4, rise: 0.05 }); for (const at of [0.2, 0.55, 0.8]) this.tone(to, { f: 1760, t: 0.2, g: 0.06, at, type: "triangle" }); break;
      case "ceramic": this.tone(to, { f: 1420, t: 0.4, g: 0.16, type: "triangle" }); this.tone(to, { f: 2130, t: 0.25, g: 0.08, at: 0.01, type: "triangle" }); this.shards(to, 0.05, 5, 0.3); break;
      case "column": this.burst(to, { f: 230, f1: 420, q: 1.2, t: 5, g: 0.8, rise: 1 }); this.tone(to, { f: 55, f1: 82, t: 5.4, g: 0.45, type: "sawtooth", rise: 1.6 }); this.bow(0, 5, 0.4, 0.14); this.bow(7, 4.6, 1.4, 0.1); this.rumble(0.6, 3.4); break;
      case "sealtake": this.steel(to, 523, 0.3, 1.4, 5); this.burst(to, { f: 900, q: 2, t: 0.08, g: 0.3 }); break;
      case "sealslot": this.burst(to, { f: 640, q: 2.4, t: 0.09, g: 0.9 }); this.steel(to, 98, 0.6, 1.6, 6); this.drum(self, 38, 0.8, 0.1); break;
      case "gears": for (let i = 0; i < 18; i++) this.burst(to, { f: 330 + (i % 3) * 110, q: 5, t: 0.05, g: 0.4, at: i * 0.16 }); this.tone(to, { f: 49, f1: 61, t: 3.2, g: 0.4, type: "sawtooth", rise: 0.8 }); break;
      case "paper": this.burst(to, { f: 3100, f1: 2100, q: 1.2, t: 0.34, g: 0.3, rise: 0.06 }); this.burst(to, { f: 2300, f1: 3600, q: 1.4, t: 0.2, g: 0.2, at: 0.36, rise: 0.05 }); break;
      // Many people who have been asked something; and many people who are waiting to be.
      case "crowdvote": case "crowdwait": { const loud = n === "crowdvote", c = loud ? 26 : 9; for (let i = 0; i < c; i++) { const f = 120 + Math.random() * 190, at = 0.2 + Math.random() * 3; this.tone(to, { f, f1: f * (loud ? 1.14 : 0.86), t: 0.24 + Math.random() * 0.3, g: loud ? 0.07 : 0.04, at, type: "sawtooth", rise: 0.06 }); } this.burst(to, { f: 640, f1: 520, q: 0.7, t: 3.8, g: loud ? 0.5 : 0.2, rise: 1 }); break; }
      // Wind across clay: breath first, the note leaning up into itself, and the breath again.
      case "birdwhistle": this.burst(to, { f: 1900, f1: 2300, q: 1.5, t: 2.6, g: 0.12, rise: 0.8 }); for (const [f, f1, at, t] of [[1175, 1245, 0.5, 0.8], [1397, 1319, 1.35, 1.5]] as const) { this.tone(to, { f, f1, t, g: 0.16, at, rise: 0.2 }); this.tone(this.hall, { f, f1, t, g: 0.1, at, rise: 0.2 }); this.burst(to, { f: f * 2, q: 9, t, g: 0.05, at, rise: 0.2 }); } break;
      case "lifting": this.burst(self, { f: 90, f1: 380, q: 0.4, t: 3.8, g: 0.6, rise: 1.6 }); this.tone(self, { f: 32, f1: 55, t: 3.8, g: 0.45, type: "sawtooth", rise: 1.4 }); this.rumble(0.6, 3); break;
      case "cables": for (let i = 0; i < 6; i++) this.steel(this.hall, 58 + i * 7, 0.4, 1.4, 6); this.burst(self, { f: 2400, f1: 600, q: 0.8, t: 1.4, g: 0.3 }); break;
      // Outside there is nothing to carry a sound. One note, through the hull.
      case "hullhum": this.tone(self, { f: 49, t: 5.2, g: 0.6, rise: 0.05 }); this.tone(self, { f: 98.4, t: 4.6, g: 0.12, rise: 0.4 }); break;
      default: return false;
    }
    return true;
  }
  /** A battle, from wherever the ear is: blades and voices where companies are fighting, later the further off they are. */
  private battle(dt: number, quiet: boolean) {
    const w = this.war, c = this.ctx!, t = c.currentTime, on = w && !quiet ? 1 : 0, out = on ? w!.out : 0,
      swell = 0.6 + 0.4 * Math.sin(t * 0.62) * Math.sin(t * 0.21 + 1);
    this.beds.rain.g.gain.setTargetAtTime(on && w!.rain ? 0.035 * (w!.aboard ? 0.7 + w!.gale : 1) : 0, t, 0.35);
    this.beds.rain.f.frequency.setTargetAtTime(w?.aboard ? 1500 : 3600, t, 0.4);
    this.beds.sea.g.gain.setTargetAtTime(on ? 0.22 * w!.sea * swell * out : 0, t, 0.4);
    // Ships, each with its own voice. In the dark over the planet there is no air to bring any: only what comes up through the deck.
    for (const q of w ? w.calls.splice(0) : []) {
      if (!on || (q.k !== "deck" && out < 0.1)) continue;
      const reach = { deck: 14, cough: 24, flyby: 60, siege: 420, pulse: 210, heron: 110 }[q.k], { to, far } = this.place([this.ear.x + q.at[0], this.ear.y + 1.5 + q.at[1], this.ear.z + q.at[2]], reach);
      shipSound(this, { ...q, p: q.p * (q.k === "deck" ? 1 : Math.sqrt(out)) }, to, Math.min(5, far / 340));
    }
    if (!on) { this.beds.crowd.g.gain.setTargetAtTime(0, t, 0.6); if (w) w.met.length = 0; return; }
    const near = w!.fights.map((f) => ({ x: f.x, z: f.z, d: Math.hypot(f.x - this.ear.x, f.z - this.ear.z) })).filter((f) => f.d < 420).sort((a, b) => a.d - b.d).slice(0, 6),
      mass = near.reduce((a, f) => a + 1 / (1 + f.d / 45), 0);
    this.beds.crowd.g.gain.setTargetAtTime(Math.min(0.2, 0.05 * mass + 0.1 * w!.heat) * out, t, 0.9);
    this.beds.crowd.f.frequency.setTargetAtTime(out < 1 ? 240 : 620, t, 0.5);
    if (out > 0.5) for (const f of near) {
      if (Math.random() > dt * 1.7) continue;
      const a = Math.random() * 6.28, r = Math.random() * 9, { to, far } = this.place([f.x + Math.cos(a) * r, this.ear.y + 1, f.z + Math.sin(a) * r], 26), at = far / 340, k = Math.random();
      if (k < 0.5) this.burst(to, { f: 1150 + 900 * Math.random(), q: 5, t: 0.16, g: 0.5, at }), this.tone(to, { f: 520 + 380 * Math.random(), t: 0.26, g: 0.09, at, type: "triangle" });
      else if (k < 0.76) this.burst(to, { f: 330, f1: 170, q: 1.4, t: 0.13, g: 0.9, at });
      else { const h = 135 + 110 * Math.random(); this.tone(to, { f: h, f1: h * (0.8 + 0.5 * Math.random()), t: 0.2 + 0.3 * Math.random(), g: 0.13, at, type: "sawtooth", rise: 0.04 }); this.burst(to, { f: h * 5, q: 4, t: 0.26, g: 0.24, at, rise: 0.04 }); }
    }
    // Shields meeting: it starts where they touch, and runs out along the line both ways.
    for (const m of w!.met.splice(0, 2)) {
      const d = Math.hypot(m.x - this.ear.x, m.z - this.ear.z);
      if (d > 300 || out < 0.5) continue;
      for (let i = 0; i < 9; i++) { const side = i % 2 ? 1 : -1, off = Math.ceil(i / 2) * 1.6, { to, far } = this.place([m.x + side * off, this.ear.y + 1, m.z], 34), at = far / 340 + Math.ceil(i / 2) * 0.085; this.burst(to, { f: 520 + i * 30, f1: 160, q: 0.9, t: 0.2, g: 1 - i * 0.07, at }); this.steel(to, 190 + i * 13, 0.2, 0.5, 3); }
    }
  }
  /** The sounds of Orris, by name: where they are is already in `to`. */
  private orris(n: string, to: AudioNode, self: AudioNode, p: number) {
    if (n === "chord") return this.dread.chord(ROOT, 0.7, 4, 0);
    if (wrathSound(this, n, () => to, self, 30, false)) return;
    if (this.assault(n, to, self)) return;
    const drip = (at: number, g: number) => { this.tone(to, { f: 900 + Math.random() * 500, f1: 1900, t: 0.07, g, at }); };
    switch (n) {
      // Metal that wants to move and can't: six small teeth.
      case "chatter": for (let i = 0; i < 7; i++) this.burst(to, { f: 1500 + (i % 2) * 500, q: 7, t: 0.03, g: 0.28 * p * (1 - i * 0.1), at: i * 0.045 }); break;
      case "tapped": for (const at of [0, 0.19]) { this.burst(this.speech, { f: 2600, q: 6, t: 0.03, g: 0.5, at }); this.tone(this.speech, { f: 620, t: 0.12, g: 0.12, at, type: "triangle" }); } break;
      case "winch": for (let i = 0; i < 9; i++) this.burst(to, { f: 240 + (i % 3) * 40, q: 5, t: 0.09, g: 0.5, at: i * 0.17 * (1 + i * 0.05) }); this.tone(to, { f: 64, f1: 41, t: 2.6, g: 0.5, type: "sawtooth", rise: 0.3 }); this.tone(to, { f: 311, f1: 196, t: 2.2, g: 0.05, rise: 0.4 }); break;
      case "palm": this.burst(to, { f: 210, f1: 120, q: 1.6, t: 0.14, g: 0.6 }); this.burst(to, { f: 900, q: 2, t: 0.05, g: 0.15 }); break;
      case "gust": this.burst(to, { f: 220, f1: 900, q: 0.8, t: 3.4, g: 0.7, rise: 1.2 }); this.tone(self, { f: 47, f1: 38, t: 2.6, g: 0.16, rise: 0.8 }); break;
      case "carrier": this.tone(to, { f: 41, f1: 34, t: 9, g: 0.75, type: "sawtooth", rise: 3.6 }); this.tone(to, { f: 61.7, f1: 52, t: 8, g: 0.35, rise: 3.2 }); this.burst(to, { f: 150, f1: 90, q: 0.7, t: 9, g: 0.7, rise: 3.6 }); break;
      // Far off and very large: the low part first, what falls off it afterwards.
      case "vane": this.drum(self, 27, 1.1); this.rumble(1, 3); this.steel(to, 68, 1.1, 4.5, 7); this.burst(to, { f: 420, f1: 90, q: 0.5, t: 2.6, g: 0.8 }); for (let i = 0; i < 6; i++) this.steel(to, 150 + i * 37, 0.16, 0.5, 3); break;
      case "fairing": this.steel(to, 132, 0.6, 1.1, 5); this.burst(self, { f: 500, f1: 2300, q: 0.5, t: 2.6, g: 0.4, rise: 0.1 }); break;
      case "clear": this.steel(to, 96, 0.8, 1.8, 6); this.burst(self, { f: 380, f1: 1700, q: 0.5, t: 3.4, g: 0.5, rise: 0.12 }); break;
      case "scrape": this.burst(to, { f: 820, f1: 340, q: 3, t: 1.2, g: 0.8, rise: 0.1 }); this.burst(to, { f: 2700, f1: 1500, q: 5, t: 0.9, g: 0.35, rise: 0.05 }); this.rumble(0.7, 1.4); break;
      case "bite": this.drum(self, 31, 1); this.steel(to, 84, 0.7, 1.6, 6); this.burst(to, { f: 300, f1: 120, q: 0.6, t: 0.8, g: 0.6 }); break;
      // Clay on a gutter, clay in the air, clay a long way down.
      case "tiles": for (let i = 0; i < 12; i++) { const at = i * 0.36 + 0.1 * Math.sin(i * 2.3); this.burst(to, { f: 1500 + (i % 4) * 230, q: 6, t: 0.07, g: 0.5, at: Math.max(0, at) }); this.tone(to, { f: 760 + (i % 5) * 70, t: 0.09, g: 0.09, type: "triangle", at: Math.max(0, at) }); this.shards(to, 0.012, 2, 0.1, 1200); this.burst(to, { f: 1100, f1: 500, q: 2, t: 0.1, g: 0.06, at: at + 2.6 }); } break;
      // An old public speaker clearing its own throat.
      case "speaker": this.burst(to, { f: 1300, q: 4, t: 0.05, g: 0.6 }); this.burst(to, { f: 1700, f1: 1500, q: 3, t: 1.4, g: 0.12, rise: 0.1 }); this.throat(to, 0.4); break;
      case "splash": this.burst(to, { f: 1500, f1: 500, q: 0.8, t: 0.25, g: 0.5 }); this.tone(to, { f: 190, f1: 90, t: 0.12, g: 0.25 }); for (let i = 0; i < 6; i++) drip(0.12 + i * 0.09, 0.05); break;
      case "slack": for (let i = 0; i < 6; i++) { this.burst(to, { f: 3400 + Math.random() * 1600, q: 1.4, t: 0.24, g: 0.35, at: i * 0.29, rise: 0.05 }); this.steel(to, 210 + i * 9, 0.13, 0.5, 4); } break;
      case "relay": this.burst(to, { f: 2100, q: 5, t: 0.03, g: 0.5 }); this.tone(to, { f: 240, f1: 170, t: 0.06, g: 0.25 }); break;
      case "drop": this.tone(to, { f: 120, f1: 40, t: 0.5, g: 0.9 }); this.steel(to, 104, 1, 1.4, 7); this.rumble(0.8, 1.2); break;
      case "load": this.tone(to, { f: 37, t: 3.2, g: 0.5, type: "sawtooth", rise: 0.5 }); this.tone(to, { f: 55.6, t: 3, g: 0.25, rise: 0.4 }); for (let i = 0; i < 16; i++) this.burst(to, { f: 190, q: 6, t: 0.05, g: 0.22, at: 0.2 + i * 0.17 }); break;
      case "catch": this.burst(self, { f: 420, f1: 160, q: 0.8, t: 0.16, g: 0.6 }); this.burst(self, { f: 1700, f1: 900, q: 1, t: 0.2, g: 0.18, at: 0.05 }); break;
      case "wheel": this.tone(self, { f: 52, f1: 73, t: 1.6, g: 0.5, type: "sawtooth", rise: 0.7 }); for (let i = 0; i < 8; i++) this.steel(self, 71, 0.16, 0.4, 3); this.burst(self, { f: 180, f1: 420, q: 0.8, t: 1.6, g: 0.7, rise: 0.8 }); break;
      case "above": this.burst(self, { f: 300, f1: 1300, q: 0.4, t: 5, g: 0.35, rise: 1.2 }); this.bow(0, 5.4, 0, 0.12); this.bow(7, 5, 0.5, 0.09); break;
      case "orbit": this.bow(-12, 6.4, 0, 0.16); this.bow(3, 5.6, 0.5, 0.07); this.flute(14, 2.2, 1.2, 0.1); this.flute(12, 2.6, 3.2, 0.09); break;
      // Three lengths of bridge, each running out of the one before it; then two feet asking the stone if it is there.
      case "bridge": for (let i = 0; i < 3; i++) { this.burst(to, { f: 320, f1: 760, q: 1.4, t: 0.85, g: 0.5, at: 0.5 + i * 1.1, rise: 0.1 }); this.tone(to, { f: 82 + i * 9, f1: 96 + i * 9, t: 0.8, g: 0.2, type: "sawtooth", at: 0.5 + i * 1.1, rise: 0.1 }); this.burst(to, { f: 640, q: 5, t: 0.07, g: 0.8, at: 1.38 + i * 1.1 }); } for (const at of [5.15, 5.32]) this.burst(to, { f: 190, f1: 110, q: 1.4, t: 0.12, g: 0.7, at }); break;
      case "craft": this.burst(to, { f: 140, f1: 620, q: 0.6, t: 2.4, g: 0.7, rise: 1.4 }); this.tone(to, { f: 58, f1: 93, t: 3.4, g: 0.34, type: "sawtooth", rise: 1.2 }); this.burst(to, { f: 2100, f1: 700, q: 0.8, t: 1.4, g: 0.4, at: 1.4, rise: 0.1 }); for (let i = 0; i < 4; i++) this.steel(to, 220 + i * 31, 0.12, 0.3, 3); break;
      // One person, trying not to. Then somebody else.
      case "laugh": for (const [k, f] of [[0, 330], [0.17, 370], [0.31, 320], [0.6, 250], [0.74, 236]] as const) this.voice(to, 0.1), this.tone(to, { f, f1: f * 0.86, t: 0.11, g: 0.06, at: k, type: "sawtooth", rise: 0.02 }); break;
      case "slid": this.burst(to, { f: 700, f1: 420, q: 2, t: 0.62, g: 0.34, rise: 0.03 }); this.burst(to, { f: 1100, q: 4, t: 0.05, g: 0.4, at: 0.6 }); this.tone(to, { f: 340, t: 0.09, g: 0.1, at: 0.6, type: "triangle" }); break;
      case "crank": for (let i = 0; i < 13; i++) { this.burst(to, { f: 900 + (i % 2) * 260, q: 6, t: 0.035, g: 0.4, at: 0.4 + i * 0.13 }); this.burst(to, { f: 260, q: 2, t: 0.09, g: 0.25, at: 0.44 + i * 0.13 }); } break;
      case "roller": for (let i = 0; i < 16; i++) this.burst(to, { f: 420 + i * 24, q: 2.4, t: 0.06, g: 0.5, at: i * 0.06 }); this.steel(to, 118, 0.6, 1, 5); this.rumble(0.4, 0.8); break;
      case "sheets": this.burst(to, { f: 420, f1: 1300, q: 0.6, t: 0.9, g: 0.7, rise: 0.2 }); for (let i = 0; i < 7; i++) this.burst(to, { f: 700 + Math.random() * 500, q: 0.9, t: 0.12, g: 0.34, at: 0.2 + i * 0.13 + Math.random() * 0.05 }); break;
      case "clip": this.burst(to, { f: 2300, q: 6, t: 0.04, g: 0.6 }); this.tone(to, { f: 980, t: 0.18, g: 0.1, type: "triangle" }); break;
      // The desk has thought about it, and it says none.
      case "zero": for (let i = 0; i < 3; i++) this.burst(to, { f: 1900, q: 5, t: 0.03, g: 0.4, at: i * 0.09 }); this.tone(to, { f: 233, t: 0.9, g: 0.16, at: 0.4, type: "square" }); this.tone(to, { f: 220, t: 0.9, g: 0.12, at: 0.4, type: "square" }); break;
      case "clampOff": this.steel(to, 260, 0.5, 0.5, 4); for (let i = 0; i < 5; i++) this.burst(to, { f: 3000 + Math.random() * 2000, q: 1, t: 0.08, g: 0.3, at: 0.1 + i * 0.11 }); break;
      case "clampOn": this.burst(to, { f: 1200, q: 4, t: 0.05, g: 0.7 }); this.steel(to, 330, 0.4, 0.4, 4); this.tone(to, { f: 440, t: 1.2, g: 0.07, at: 0.12, rise: 0.2 }); break;
      case "relayed": for (const [f, at] of [[440, 0], [554, 0.12], [659, 0.26]] as const) this.tone(to, { f, t: 1.6, g: 0.12, at, type: "triangle", rise: 0.02 }); break;
      case "throat": this.throat(to, 0); break;
      case "doors": this.burst(to, { f: 380, f1: 260, q: 1.4, t: 1.3, g: 0.6, rise: 0.1 }); this.steel(to, 92, 0.7, 1.1, 5); this.tone(self, { f: 46, f1: 58, t: 12, g: 0.22, type: "sawtooth", at: 2.4, rise: 1.4 }); for (let i = 0; i < 9; i++) this.burst(self, { f: 210, q: 4, t: 0.07, g: 0.3, at: 3 + i * 1.1 }); break;
      // Three bells nobody could mistake for each other: two short, one long, three quick.
      case "bell0": for (const at of [0, 0.32]) this.bronze(to, 392, 0.5 * p, 1.5, at); break;
      case "bell1": this.bronze(to, 262, 0.62 * p, 4.4, 0); break;
      case "bell2": for (const at of [0, 0.2, 0.4]) this.bronze(to, 587, 0.42 * p, 1.1, at); break;
      // ——— what comes back in the nineteen after ———
      // Half a sentence, let out of a mast by somebody cutting its stays: a voice's shape and none of its words.
      case "fragment0": case "fragment1": case "fragment2": { const i0 = +n.at(-1)!, f = [150, 205, 176][i0]; for (let i = 0; i < 9; i++) { const at = 0.1 + i * 0.21 + (i % 3) * 0.05; this.tone(to, { f: f * [1, 1.12, 0.94, 1.06, 0.9][(i + i0) % 5], f1: f * 0.92, t: 0.17, g: 0.2 * (1 - i / 13), type: "sawtooth", at, rise: 0.02 }); this.burst(to, { f: 900 + ((i * 37) % 5) * 260, q: 5, t: 0.13, g: 0.3 * (1 - i / 13), at }); } this.burst(to, { f: 3000, f1: 160, q: 1, t: 0.25, g: 0.4, at: 2.1 }); break; }
      case "breathclean": this.burst(to, { f: 700, f1: 1000, q: 0.9, t: 1.3, g: 0.3, rise: 0.8 }); this.burst(to, { f: 2600, q: 1.2, t: 1.4, g: 0.04 }); break;
      case "breathrag": for (const [at, d, a] of [[0, 0.4, 0.4], [0.46, 0.22, 0.3], [0.74, 0.7, 0.42], [1.7, 1.5, 0.34]]) this.burst(to, { f: at > 1.5 ? 760 : 560, f1: at > 1.5 ? 340 : 980, q: 0.7, t: d, g: a, rise: d * 0.4, at }); break;
      case "cylout": this.steel(to, 420, 0.4, 0.3, 0); this.burst(to, { f: 1500, f1: 300, q: 2, t: 0.5, g: 0.4, at: 0.1 }); this.burst(to, { f: 240, q: 2, t: 0.12, g: 0.8, at: 1.5 }); break;
      // ——— the archive ———
      case "cylinder": this.tone(to, { f: 86, f1: 118, t: 2.2, g: 0.3, type: "sawtooth", rise: 0.8 }); this.burst(to, { f: 2400, q: 1.2, t: 10, g: 0.05, rise: 0.4 }); for (let i = 0; i < 16; i++) this.burst(to, { f: 3100, q: 7, t: 0.02, g: 0.09, at: 0.6 + i * 0.6 }); break;
      case "chair": this.burst(to, { f: 760, f1: 520, q: 4, t: 0.42, g: 0.6, rise: 0.03 }); this.burst(to, { f: 1900, f1: 1500, q: 7, t: 0.36, g: 0.22, at: 0.04, rise: 0.03 }); this.burst(to, { f: 190, q: 2, t: 0.09, g: 0.4, at: 0.44 }); break;
      case "detent": this.burst(to, { f: 1700, q: 7, t: 0.03, g: 0.8 }); this.tone(to, { f: 330, t: 0.09, g: 0.16, type: "triangle" }); this.burst(to, { f: 300, q: 2, t: 0.05, g: 0.4, at: 0.02 }); break;
      case "stop": this.burst(to, { f: 230, q: 2, t: 0.12, g: 0.7 }); this.steel(to, 142, 0.24, 0.3, 4); break;
      case "aligned": for (const [f, at] of [[330, 0], [495, 0.08], [660, 0.2]] as const) this.tone(to, { f, t: 1.5, g: 0.14, at, rise: 0.01 }); this.burst(to, { f: 1500, q: 6, t: 0.04, g: 0.6 }); break;
      case "drawer": this.burst(to, { f: 420, f1: 640, q: 2, t: 0.7, g: 0.5, rise: 0.04 }); this.burst(to, { f: 210, q: 2, t: 0.1, g: 0.6, at: 0.72 }); for (let i = 0; i < 6; i++) this.steel(to, 420 + i * 53, 0.09, 0.3, 4); break;
      case "heel": this.burst(to, { f: 1300, f1: 400, q: 0.8, t: 0.3, g: 0.8 }); this.tone(to, { f: 150, f1: 70, t: 0.16, g: 0.5 }); this.burst(to, { f: 520, f1: 900, q: 2, t: 0.7, g: 0.3, at: 0.2, rise: 0.4 }); break;
      case "burst": this.steel(to, 96, 0.9, 1.4, 6); this.burst(to, { f: 900, f1: 420, q: 0.5, t: 7, g: 0.9, rise: 0.04 }); this.burst(to, { f: 3200, f1: 1800, q: 0.7, t: 3, g: 0.4, rise: 0.02 }); this.rumble(0.5, 1.6); for (let i = 0; i < 9; i++) drip(7 + i * 0.5, 0.05); break;
      case "trolley": for (let i = 0; i < 12; i++) this.burst(to, { f: 640 + (i % 3) * 180, q: 3, t: 0.05, g: 0.3, at: i * 0.13 }); this.tone(to, { f: 1480, f1: 1380, t: 0.5, g: 0.04, at: 0.4, rise: 0.1 }); this.tone(to, { f: 1500, f1: 1400, t: 0.4, g: 0.04, at: 1.1, rise: 0.1 }); break;
      case "pressure": this.burst(to, { f: 1800, f1: 600, q: 0.6, t: 1, g: 0.6, rise: 0.02 }); this.tone(to, { f: 52, f1: 66, t: 1.4, g: 0.5, type: "sawtooth", rise: 0.1 }); this.steel(to, 74, 0.8, 1.1, 5); break;
      case "lock": this.burst(to, { f: 900, q: 4, t: 0.05, g: 0.8 }); this.steel(to, 88, 0.9, 1.3, 6); this.tone(to, { f: 60, f1: 34, t: 0.5, g: 0.8 }); break;
      case "tail": this.rumble(0.9, 2.2); this.steel(to, 58, 1, 3.4, 7); this.burst(to, { f: 1500, f1: 2100, q: 9, t: 3.4, g: 0.35, at: 0.3, rise: 0.3 }); this.burst(to, { f: 2300, f1: 1900, q: 11, t: 3, g: 0.2, at: 0.5, rise: 0.4 }); break;
      // Quite soft. Everything else has stopped, so it is enough.
      case "fist": this.burst(self, { f: 1400, q: 6, t: 0.03, g: 0.55 }); this.tone(self, { f: 520, t: 0.12, g: 0.12, type: "triangle" }); this.burst(self, { f: 1900, q: 6, t: 0.03, g: 0.35, at: 0.09 }); break;
      case "tokenRoll": for (let i = 0; i < 15; i++) this.burst(self, { f: 900 + (i % 2) * 160, q: 5, t: 0.04, g: 0.16 + i * 0.006, at: i * 0.2 }); this.burst(self, { f: 430, q: 2, t: 3, g: 0.12, rise: 0.3 }); break;
      case "tokenDown": for (let i = 0; i < 9; i++) this.burst(self, { f: 1100, q: 5, t: 0.03, g: 0.4 * 0.8 ** i, at: 0.24 * (1 - 0.8 ** i) / 0.2 * 0.5 }); break;
      case "channel0": case "channel1": case "channel2": { const k = Number(n[7]); this.burst(to, { f: 900 + k * 420, f1: 760 + k * 380, q: 3, t: 2.6, g: 0.2, rise: 0.06 }); for (let i = 0; i < 9; i++) this.tone(to, { f: 130 + k * 21 + (i % 4) * 9, t: 0.16, g: 0.08, at: 0.1 + i * 0.24, type: "sawtooth", rise: 0.03 }); break; }
      case "allLights": this.burst(self, { f: 190, q: 1.4, t: 0.2, g: 0.9 }); this.tone(self, { f: 58, t: 3.4, g: 0.3, rise: 0.02 }); this.tone(self, { f: 116.5, t: 3, g: 0.12, rise: 0.02 }); break;
      // ——— after the throne ———
      // Paper coming off rollers faster than anybody can read it.
      case "press": for (let i = 0; i < 14; i++) this.burst(to, { f: 520 + (i % 2) * 260, q: 3, t: 0.06, g: 0.3, at: i * 0.19 }), this.burst(to, { f: 3600, q: 1, t: 0.12, g: 0.08, at: i * 0.19 + 0.06 }); this.tone(to, { f: 58, t: 2.6, g: 0.2, type: "sawtooth", rise: 0.2 }); break;
      case "slip": for (let i = 0; i < 4; i++) this.burst(to, { f: 2600 + i * 700, q: 1.1, t: 0.09, g: 0.26, at: i * 0.07 }); break;
      case "crowd": for (let i = 0; i < 9; i++) this.voice(to, 0.05 + (i % 3) * 0.02); this.burst(to, { f: 520, f1: 700, q: 0.9, t: 2.2, g: 0.22, rise: 0.4 }); break;
      case "shade": for (let i = 0; i < 9; i++) this.burst(to, { f: 700 + (i % 3) * 140, q: 4, t: 0.05, g: 0.3, at: i * 0.12 }); this.burst(to, { f: 380, f1: 800, q: 0.8, t: 0.7, g: 0.35, at: 0.3, rise: 0.2 }); this.burst(to, { f: 220, q: 2, t: 0.1, g: 0.6, at: 1.2 }); break;
      case "weight": for (let i = 0; i < 12; i++) this.burst(to, { f: 1500 + (i % 2) * 300, q: 8, t: 0.05, g: 0.3, at: i * 0.1 }); this.tone(to, { f: 70, f1: 44, t: 1.4, g: 0.5, type: "sawtooth", rise: 0.1 }); this.burst(to, { f: 160, q: 1.4, t: 0.24, g: 0.9, at: 1.4 }); break;
      case "gate2": for (let i = 0; i < 12; i++) this.burst(to, { f: 1050 + (i % 2) * 180, q: 6, t: 0.04, g: 0.36, at: i * 0.12 }); this.steel(to, 110, 0.6, 1.4, 5); break;
      case "plate": this.steel(to, 196, 0.6, 0.9, 5); this.burst(to, { f: 520, f1: 900, q: 2, t: 0.8, g: 0.35, rise: 0.05 }); break;
      // ——— the dock: everything arrives through your boots ———
      case "padlit": this.tone(to, { f: 294, t: 0.9, g: 0.13, type: "triangle", rise: 0.02 }); this.tone(to, { f: 441, t: 1.1, g: 0.09, at: 0.09, type: "triangle", rise: 0.02 }); break;
      case "key": this.burst(to, { f: 1900, q: 6, t: 0.03, g: 0.5 }); this.tone(to, { f: 392, t: 0.16, g: 0.12, at: 0.02, type: "triangle" }); break;
      case "charge": this.tone(to, { f: 110, f1: 660, t: 1.5, g: 0.34, type: "sawtooth", rise: 1.3 }); this.tone(to, { f: 111.5, f1: 668, t: 1.5, g: 0.2, rise: 1.3 }); break;
      case "pulse": this.drum(self, 44, 0.8); this.tone(to, { f: 900, f1: 120, t: 0.7, g: 0.5, type: "sawtooth" }); this.burst(to, { f: 2400, f1: 500, q: 0.8, t: 0.6, g: 0.5 }); break;
      case "receiver": this.bronze(to, 330, 0.6, 2.4, 0); this.burst(to, { f: 3000, f1: 700, q: 1.4, t: 1.2, g: 0.35 }); break;
      case "breaker": this.burst(to, { f: 700, q: 3, t: 0.07, g: 1 }); this.steel(to, 126, 0.7, 0.8, 5); this.tone(self, { f: 118, f1: 29, t: 2.4, g: 0.5, type: "sawtooth" }); break;
      // ——— the landing ———
      case "chalk": for (let i = 0; i < 5; i++) this.burst(to, { f: 2300 + (i % 2) * 500, q: 2.4, t: 0.13, g: 0.22, at: i * 0.17, rise: 0.03 }); break;
      case "stampdown": this.burst(to, { f: 240, q: 1.6, t: 0.12, g: 0.8 }); this.burst(to, { f: 1500, q: 4, t: 0.04, g: 0.3 }); break;
      // A bell with a hand put on it.
      case "bellcut": this.bronze(to, 262, 0.6, 0.24, 0); this.burst(to, { f: 420, q: 2, t: 0.09, g: 0.5, at: 0.2 }); break;
      // Water in a dented kettle: small bubbles, then a roll, then the lid. Nothing under it any more.
      case "kettle":
        this.burst(self, { f: 420, f1: 1100, q: 0.9, t: 8.6, g: 0.16, rise: 5 });
        for (let i = 0; i < 70; i++) { const k = i / 70; this.tone(self, { f: 300 + Math.random() * 260 + 200 * k, f1: 700 + 300 * k, t: 0.06, g: 0.02 + 0.045 * k, at: 8.4 * k ** 0.62 }); }
        for (let i = 0; i < 16; i++) this.burst(self, { f: 1900 + (i % 3) * 260, q: 9, t: 0.05, g: 0.05 + i * 0.008, at: 4.9 + i * 0.22 }); break;
      // ——— out of the city, and down ———
      case "letgo": this.drum(self, 30, 1); this.steel(self, 66, 0.9, 2, 6); this.burst(self, { f: 260, f1: 1700, q: 0.4, t: 5, g: 0.6, rise: 2.4 }); break;
      case "lines": for (const at of [0.5, 1.5]) this.tone(self, { f: 74, f1: 46, t: 1.3, g: 0.5, at, type: "sawtooth", rise: 0.4 }); this.burst(self, { f: 1200, f1: 500, q: 0.5, t: 3, g: 0.4, rise: 0.6 }); break;
      case "cloudIn": this.burst(self, { f: 700, f1: 240, q: 0.4, t: 2.6, g: 0.6, rise: 0.3 }); break;
      case "hardover": this.steel(self, 82, 0.6, 1.8, 6); this.burst(self, { f: 340, f1: 1500, q: 0.6, t: 2, g: 0.6, rise: 0.5 }); break;
      case "struck": this.drum(self, 26, 1.1); this.burst(self, { f: 2600, f1: 200, q: 0.4, t: 0.7, g: 1 }); this.steel(self, 120, 1, 1, 5); this.rumble(1, 1.4); break;
      case "peel": this.steel(self, 176, 0.5, 1.1, 5); this.burst(self, { f: 900, f1: 2600, q: 0.6, t: 1.6, g: 0.4, rise: 0.2 }); for (let i = 0; i < 5; i++) this.burst(self, { f: 2100, q: 5, t: 0.03, g: 0.3, at: 0.4 + i * 0.8 }), this.tone(self, { f: 440 - i * 40, t: 0.12, g: 0.06, at: 0.4 + i * 0.8, type: "square" }); break;
      case "buckle": case "buckle2": for (let i = 0; i < 2; i++) for (const k of [0.2, 0.52]) this.burst(self, { f: 3300, q: 8, t: 0.025, g: 0.4, at: i * 1.7 + k }), this.tone(self, { f: 1240, t: 0.09, g: 0.06, at: i * 1.7 + k, type: "triangle" }); break;
      case "clasp": for (let i = 0; i < 7; i++) this.burst(self, { f: 2700 + i * 60, q: 8, t: 0.02, g: 0.14 + i * 0.02, at: i * 0.72 }); break;
      case "clunk": this.tone(self, { f: 92, f1: 44, t: 0.3, g: 1 }); this.burst(self, { f: 520, q: 2.4, t: 0.08, g: 1 }); this.steel(self, 104, 0.6, 0.8, 5); break;
      case "crest": this.burst(self, { f: 380, f1: 900, q: 0.4, t: 5.4, g: 0.9, rise: 2.6 }); this.rumble(0.7, 2); break;
      case "crack": this.burst(self, { f: 1900, q: 3, t: 0.05, g: 0.9 }); this.tone(self, { f: 700, t: 0.7, g: 0.08, rise: 0.01 }); break;
      case "grit": for (let i = 0; i < 26; i++) this.burst(self, { f: 3000 + Math.random() * 2600, q: 4, t: 0.02, g: 0.3 * (1 - i / 34), at: i * 0.09 + Math.random() * 0.06 }); break;
      case "finger": this.burst(self, { f: 900, f1: 1500, q: 8, t: 0.55, g: 0.24, rise: 0.12 }); this.tone(self, { f: 1250, f1: 1700, t: 0.4, g: 0.02, rise: 0.1 }); break;
    }
  }
  /** A cast bell: a hum an octave under, a minor third in it, and a strike that is gone at once. */
  private bronze(to: AudioNode, f: number, g: number, ring: number, at: number) {
    for (const [k, a, l] of [[0.5, 0.5, 1.2], [1, 0.8, 1], [1.19, 0.4, 0.8], [1.5, 0.28, 0.6], [2, 0.5, 0.55], [2.67, 0.2, 0.3], [4.1, 0.12, 0.16]] as const) this.tone(to, { f: f * k, t: ring * l, g: g * a * 0.5, at });
    this.burst(to, { f: f * 6, q: 1.2, t: 0.04, g: g * 0.7, at });
  }
  /** Two notes low in the throat, the second a little late: the way somebody clears it who is about to lie. */
  private throat(to: AudioNode, at: number) {
    for (const [k, d] of [[0, 1], [0.24, 0.8]] as const) {
      this.burst(to, { f: 520, f1: 380, q: 3, t: 0.16, g: 0.5 * d, at: at + k, rise: 0.02 });
      this.tone(to, { f: 128, f1: 104, t: 0.15, g: 0.16 * d, at: at + k, type: "sawtooth", rise: 0.015 });
    }
  }
  /** What is heard in a picture that holds the world still: the server is waiting, so it is timed here. */
  private pic = { id: "", r: 0 };
  picture(id: string, r: number) {
    const was = this.pic.id === id ? this.pic.r : r > 0.6 ? r : -1;
    this.pic = { id, r };
    if (!this.ctx || this.ctx.state !== "running" || !PICTURES[id]) return;
    for (const [at, n] of PICTURES[id]) if (at > was && at <= r) this.orris(n, n === "relay" || n === "slack" || n === "drop" ? this.hall : this.fx, this.fx, 1);
  }
  rumble(g: number, t: number) {
    const c = this.ctx!,
      n = this.deep.g.gain;
    n.cancelScheduledValues(c.currentTime);
    n.setTargetAtTime(g * 0.95, c.currentTime, 0.1);
    n.setTargetAtTime(0, c.currentTime + t * 0.4, t * 0.35);
  }
  /** The creature: several slow throats, a groan sliding through them. */
  private voice(to: AudioNode, g: number) {
    for (const [f, f1, t] of [[52, 31, 4.4], [79, 44, 3.8], [118, 57, 3.2], [31, 24, 5]]) this.tone(to, { f, f1, t, g: g * 0.42, type: "sawtooth", rise: 0.5 });
    this.burst(to, { f: 420, f1: 110, q: 3, t: 4, g: g * 0.8, rise: 0.7 });
    this.burst(to, { f: 1100, f1: 300, q: 5, t: 2.6, g: g * 0.25, rise: 0.9 });
  }
  /** A war horn: brass opening as it swells. */
  private horn(to: AudioNode, f: number, t: number, at: number, g: number) {
    const c = this.ctx!,
      t0 = c.currentTime + at,
      lp = c.createBiquadFilter(),
      a = c.createGain();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(f * 1.5, t0);
    lp.frequency.linearRampToValueAtTime(f * 7, t0 + t * 0.35);
    lp.frequency.linearRampToValueAtTime(f * 2.5, t0 + t);
    a.gain.setValueAtTime(0.0001, t0);
    a.gain.linearRampToValueAtTime(g, t0 + Math.min(0.12, t * 0.25));
    a.gain.setTargetAtTime(0.0001, t0 + t * 0.75, t * 0.1);
    for (const k of [1, 1.006, 0.5]) {
      const o = c.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(f * k * 0.97, t0);
      o.frequency.exponentialRampToValueAtTime(f * k, t0 + 0.09);
      o.connect(lp);
      o.start(t0);
      o.stop(t0 + t + 0.3);
    }
    lp.connect(a);
    a.connect(to);
    a.connect(this.hall);
  }
  /** A bowed line under a duel: two strings leaning on each other. */
  private bow(semi: number, t: number, at: number, g: number) {
    const c = this.ctx!,
      t0 = c.currentTime + at,
      f = ROOT * 2 ** (semi / 12),
      lp = c.createBiquadFilter(),
      a = c.createGain();
    lp.type = "bandpass";
    lp.frequency.value = f * 3;
    lp.Q.value = 0.5;
    a.gain.setValueAtTime(0.0001, t0);
    a.gain.linearRampToValueAtTime(g, t0 + t * 0.3);
    a.gain.linearRampToValueAtTime(0.0001, t0 + t);
    for (const k of [1, 1.004, 2.002]) {
      const o = c.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f * k;
      o.connect(lp);
      o.start(t0);
      o.stop(t0 + t + 0.05);
    }
    lp.connect(a);
    a.connect(this.score);
    a.connect(this.hall);
  }
  private flute(semi: number, t: number, at: number, g: number) {
    const c = this.ctx!,
      t0 = c.currentTime + at,
      f = ROOT * 2 ** (semi / 12);
    const o = c.createOscillator(),
      a = c.createGain(),
      v = c.createOscillator(),
      vg = c.createGain();
    o.type = "triangle";
    // Notes are approached from below and shaken at the end, as breath does.
    o.frequency.setValueAtTime(f * 0.955, t0);
    o.frequency.exponentialRampToValueAtTime(f, t0 + 0.14);
    v.frequency.value = 5.2;
    vg.gain.setValueAtTime(0, t0);
    vg.gain.linearRampToValueAtTime(f * 0.011, t0 + t * 0.8);
    v.connect(vg).connect(o.frequency);
    a.gain.setValueAtTime(0.0001, t0);
    a.gain.linearRampToValueAtTime(g, t0 + 0.16);
    a.gain.setTargetAtTime(0.0001, t0 + t * 0.7, t * 0.12);
    o.connect(a);
    a.connect(this.score);
    a.connect(this.hall);
    o.start(t0);
    v.start(t0);
    o.stop(t0 + t + 0.4);
    v.stop(t0 + t + 0.4);
    this.burst(this.score, { f: f * 2, q: 6, t: t * 0.9, g: g * 0.35, at, rise: 0.12 });
  }
  /** Called every frame: moves the ear, the wind and the score with the game. */
  update(v: SunView | null, ear: Ear, wind: number, dt: number) {
    this.ear = ear;
    const c = this.ctx;
    if (!c || c.state !== "running") return;
    const t = c.currentTime;
    // Another run, another mission, or up again after falling: nothing of the last one goes on sounding.
    const run = v ? v.mission + (v.phase === "dead" ? "-" : "") : "";
    if (run !== this.ran) { if (this.ran && (this.ran.endsWith("-") || !run.startsWith(this.ran.replace("-", "")))) this.sweep(); this.ran = run; }
    if (t > this.stillTo) this.body.gain.setTargetAtTime((t < this.warnedTo ? 0.58 : 1) * (t < this.spokenTo ? 0.76 : 1), t, 0.06);
    if (this.burstOf.n && t - this.burstOf.at > 0.32) this.released();
    this.roll.g.gain.setTargetAtTime(this.burstOf.n > 2 ? 0.34 : 0, t, this.burstOf.n > 2 ? 0.06 : 0.22);
    const near2 = this.bed.read(v, [ear.x, ear.y, ear.z], dt), sigh = 0.55 + 0.45 * Math.sin(t * 0.7);
    this.tower.breath.g.gain.setTargetAtTime(0.75 * near2.breath * sigh, t, 0.4);
    this.tower.breath.f.frequency.setTargetAtTime(130 + 90 * sigh, t, 0.4);
    this.tower.groan.g.gain.setTargetAtTime(0.5 * Math.min(1, near2.groan) * near2.breath, t, 0.12);
    this.tower.groan.f.frequency.setTargetAtTime(330 + 190 * near2.groan, t, 0.2);
    this.tower.sled.g.gain.setTargetAtTime(0.16 * Math.min(1.4, near2.sled), t, 0.08);
    if (near2.feet && t > this.feetAt) { this.feetAt = t + 0.11 + Math.random() * 0.04; this.burst(this.fx, { f: 1500 + Math.random() * 500, q: 6, t: 0.03, g: 0.13 }); }
    const menu = !v || v.phase === "menu",
      quiet = !!v && (v.paused || v.phase === "dead" || ["sheathe", "sit", "meditate", "horizon"].includes(v.pose?.k ?? ""));
    const foes = v && !quiet ? v.foes.filter((f) => f.seen && f.s !== "dead" && f.k !== "dummy" && f.k !== "partner") : [];
    const near = foes.filter((f) => Math.hypot(f.x - ear.x, f.z - ear.z) < 26).length,
      lead = foes.find((f) => THEMES[f.k]),
      boss = !!lead && lead.k !== "castellan",
      theme = lead ? THEMES[lead.k]! : v?.mission === "banners" ? THEMES.war! : v?.beam && v.beam.k !== "dark" ? THEMES.tower! : null,
      hushed = v?.mission === "shadow" && !foes.length && !quiet && !menu;
    let want = near ? clamp(0.45 + near * 0.13, 0, 0.8) : 0;
    if (boss) want = lead!.phase >= 2 ? 1 : 0.8;
    if (v?.sled) want = 0.55 + 0.3 * clamp(1 - v.sled.left / 40, 0, 1);
    if (v?.mission === "banners" && !boss && v.phase === "play") want = v.stage === "garrison" ? 0 : Math.max(want, v.stage === "saddle" ? 0.6 : 0.5);
    if (v?.ride && v.mission === "back" && v.ride.s > 1) want = v.stage === "guns" || v.stage === "storm" ? 0.8 : v.stage === "crest" || v.stage === "arrive" ? 0.3 : 0.55;
    if (v?.stage === "sprint") want = 0.7;
    // The war has a shape of its own: it lets go when a front does.
    if (v && !boss && WAR[v.mission + "." + v.stage] !== undefined) want = v.props.won || v.props.took ? 0 : WAR[v.mission + "." + v.stage];
    // The word has been given, or it is all coming down round your ears.
    if (v?.stage === "exit" && v.props.word) want = 0.95;
    if (want > 0.4 && v && v.mission.startsWith("r_")) want = Math.min(1, want + 0.05 * Math.min(4, near) + ((v.wrath?.length ?? 0) > 1 ? 0.06 : 0) + (v.hp < 35 ? 0.08 : 0));
    const ray = v?.beam && !quiet ? v.beam : null;
    if (ray && ray.k !== "dark") want = Math.max(want, v!.stage === "eye" ? 0.85 : v!.lit && ray.k === "hunt" ? 0.8 : 0.56);
    if (v?.stage === "dusk") want = 0;
    if (v?.mission === "training" || menu || quiet) want = 0;
    this.heat += (want - this.heat) * (1 - Math.exp(-dt / (want > this.heat ? 1.2 : 3.2)));
    const strikes = v?.wrath ?? [], soon = strikes.some((s) => s.k !== "salvo" && v!.time > s.at && v!.time < s.at + s.warn + (s.run || 0.8)) || (v?.spire?.a.length ?? 0) > 0,
      close = !!v && (v.blasts.some((b) => Math.hypot(b.x - v.x, b.z - v.z) < b.r + 2) || foes.some((f) => (f.s === "wind" || f.s === "strike") && Math.hypot(f.x - v.x, f.z - v.z) < 4)),
      war = !!v && v.mission.startsWith("r_");
    this.dread.step(menu || quiet || v?.mission === "training" || !v || v.props.won || v.props.took ? 0 : fear({ heat: this.heat, hp: v.hp, war, strike: soon ? 1 : 0, close }), dt);
    this.dread.heart(this, this.score);
    const gust = 0.6 + 0.4 * Math.sin(t * 0.31) * Math.sin(t * 0.13 + 2);
    // There is no wind to hear in orbit, and only some of it through a hull. A picture from up there has none either.
    const w = this.war, aloft = w?.aboard && !quiet && !menu ? 1 + w.gale : 0;
    if (w && !menu) wind = w.out === 0 ? 0 : w.aboard ? 0.5 + 0.9 * w.gale : wind;
    this.battle(dt, quiet || menu);
    this.wind.g.gain.setTargetAtTime((0.05 + 0.2 * wind) * gust, t, 0.3);
    this.wind.f.frequency.setTargetAtTime(200 + 420 * wind * gust, t, 0.3);
    this.wind.g2.gain.setTargetAtTime((0.006 + 0.05 * wind * wind) * gust, t, 0.4);
    this.drone.g.gain.setTargetAtTime(menu ? 0.3 : quiet ? 0.08 : 0.09 + this.heat * 0.34, t, 0.8);
    this.drone.f.frequency.setTargetAtTime(menu ? 330 : 190 + this.heat * 900, t, 0.8);
    const sp = v?.sled ? v.sled.sp : v?.stage === "fall" ? 34 : 0;
    this.engine.g.gain.setTargetAtTime(quiet || menu ? 0 : v?.sled ? 0.045 + sp * 0.0011 : v?.stage === "fall" && v.st < 31 ? 0.075 : aloft * 0.04, t, 0.12);
    this.engine.o.frequency.setTargetAtTime(36 + sp * 1.9 + (v?.sled?.boost ? 26 : 0), t, 0.1);
    this.engine.o2.frequency.setTargetAtTime(24.3 + sp * 1.27, t, 0.1);
    this.engine.f.frequency.setTargetAtTime(240 + sp * 22, t, 0.1);
    const rayD = ray ? Math.hypot(ray.x - ear.x, ray.z - ear.z) : 999,
      rayNear = 1 / (1 + (rayD / 11) ** 2),
      burn = quiet ? 0 : (v?.burn ?? 0);
    this.ray.g.gain.setTargetAtTime(ray ? ray.on * (0.035 + 0.17 * rayNear) + ray.open * 0.018 : 0, t, 0.09);
    this.ray.o.frequency.setTargetAtTime(55 + 34 * rayNear + 30 * burn, t, 0.12);
    this.ray.o2.frequency.setTargetAtTime(82.9 + 52 * rayNear + 44 * burn, t, 0.12);
    this.ray.hiss.gain.setTargetAtTime(ray ? ray.on * rayNear * 0.24 + burn * 0.26 : 0, t, 0.07);
    this.ray.f.frequency.setTargetAtTime(760 + 700 * burn, t, 0.1);
    // Drums: patterns thicken with heat. Scheduled a little ahead so frames can't make them stumble.
    const beat = 60 / (94 + this.heat * 34) / 2;
    if (this.beatAt < t - 0.5) this.beatAt = t + 0.1;
    while (this.beatAt < t + 0.18) {
      const at = this.beatAt - t,
        s = this.step++ % 16,
        h = this.heat;
      // Two steps of the orchestra to each of these: it has sixteen to a bar of four.
      const alone = boss || (theme !== null && !war), q = (this.step - 1) * 2;
      if (!hushed) for (const i of [0, 1]) this.band.step((q + i) % 16, (q + i) >> 4, at + (i * beat) / 2, beat / 2, h, alone);
      if (!this.band.ready || this.dread.now > 0.75) this.dread.bar(this, this.score, s, (this.step - 1) >> 4, at, beat, ROOT);
      // Creeping about: a pulse, and nothing else.
      if (hushed && h < 0.18) {
        if (s === 0) this.drum(this.score, 38, 0.2, at, 0.1);
        if (s === 2) this.drum(this.score, 36, 0.12, at, 0.1);
        if (s === 8 && this.step % 64 > 40) this.bow([0, 1, 3, 1][(this.step >> 6) % 4], 3, at, 0.05);
      }
      // Whoever you are fighting has a line of their own, plainer when the drums are quiet.
      if (theme && h > 0.4 && s % theme.every === 0) {
        const n = theme.notes[Math.floor((this.step - 1) / theme.every) % theme.notes.length];
        if (n !== null) {
          if (theme.voice === "horn") this.horn(this.score, ROOT * 2 ** (n / 12), beat * theme.every * 0.95, at, 0.1 + 0.08 * h);
          else if (theme.voice === "flute") this.flute(n + 12, beat * theme.every * 1.1, at, 0.09);
          else this.bow(n, beat * theme.every * 1.05, at, 0.16 + 0.12 * h);
        }
      }
      // In the war there is only the one score: nothing in it that could be marched to.
      if (h > 0.18 && !war && !this.band.ready) {
        if (s === 0 || (s === 10 && h > 0.4)) this.drum(this.score, 43, 0.42 + h * 0.4, at);
        if (h > 0.45 && (s === 6 || s === 3)) this.drum(this.score, 64, 0.2 + h * 0.2, at);
        if (h > 0.6 && s % 2 === 1 && s !== 9) this.burst(this.score, { f: 2100, q: 2.5, t: 0.045, g: 0.1 + (s % 4 === 1 ? 0.07 : 0), at });
        if (h > 0.75 && (s === 13 || s === 14 || s === 15)) this.drum(this.score, 78, 0.3, at);
        if (h > 0.5 && s === 8 && this.step % 64 > 32) this.tone(this.score, { f: ROOT * 2 ** (SCALE[(this.step >> 4) % 5] / 12), t: 1.4, g: 0.1, at, type: "sawtooth", rise: 0.12 });
      }
      this.beatAt += beat;
    }
    // A flute, seldom: long gaps are the point.
    if (t > this.phraseAt && !quiet) {
      this.phraseAt = t + (menu ? 11 : 26) + Math.random() * 14;
      if (this.heat < 0.15 && v?.stage !== "fall") {
        const n = 3 + Math.floor(Math.random() * 3);
        let at = 0,
          k = 3 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) {
          const long = i === n - 1 ? 2.6 : 0.7 + Math.random() * 1.1;
          this.flute(24 + SCALE[k], long, at, 0.085);
          at += long * 0.92;
          k = clamp(k + (Math.random() < 0.6 ? -1 : 1), 0, 7);
        }
      }
    }
  }
}

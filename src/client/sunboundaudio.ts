/**
 * SUNBOUND's sound, all synthesised here: wind, blades, footsteps, engines, the creature's low
 * voice, and a score of skin drums, bowed drones and a breathy flute that only builds when steel
 * is drawn. Sounds are placed around the listener. Nothing is loaded from a file.
 */
import { clamp, type SunEvent, type SunView, type V3 } from "../shared/sunbound.ts";

type Ear = { x: number; y: number; z: number; yaw: number };
/** Hirajoshi-like steps in semitones: open, unresolved. */
const SCALE = [0, 2, 3, 7, 8, 12, 14, 15];
const ROOT = 73.42;
/** Short lines that belong to someone: semitones above the root, null for a rest. */
const THEMES: Record<string, { voice: "bow" | "horn" | "flute"; every: number; notes: (number | null)[] } | undefined> = {
  executioner: { voice: "bow", every: 8, notes: [0, 1, 0, -4, 0, 1, 3, 1] },
  nahl: { voice: "flute", every: 4, notes: [12, null, 14, 15, null, 14, 8, 7, null, 7, 8, 3, 2, null, null, null] },
  marshal: { voice: "horn", every: 8, notes: [0, 7, 0, 8, 7, 3, 2, 0] },
  castellan: { voice: "bow", every: 4, notes: [0, null, 3, null, 2, null, -1, null] },
  war: { voice: "horn", every: 8, notes: [0, null, null, null, 3, 2, 0, null, 7, null, null, null, 8, 7, 3, null] },
};
export class SunAudio {
  ctx: AudioContext | null = null;
  sfx = 0.9;
  music = 0.7;
  private out!: GainNode;
  private fx!: GainNode;
  private score!: GainNode;
  private hall!: ConvolverNode;
  private noise!: AudioBuffer;
  private wind!: { g: GainNode; f: BiquadFilterNode; g2: GainNode };
  private drone!: { g: GainNode; f: BiquadFilterNode };
  private engine!: { g: GainNode; o: OscillatorNode; o2: OscillatorNode; f: BiquadFilterNode };
  private deep!: { g: GainNode; f: BiquadFilterNode };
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
    this.out.connect(press).connect(c.destination);
    this.fx = c.createGain();
    this.score = c.createGain();
    this.fx.connect(this.out);
    this.score.connect(this.out);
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
    const low = loop("bandpass", 240, 0.5, this.score),
      high = loop("bandpass", 1700, 1.6, this.score, 0.8);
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
    this.beatAt = c.currentTime + 0.3;
    this.phraseAt = c.currentTime + 6;
    this.levels();
  }
  levels(sfx = this.sfx, music = this.music) {
    this.sfx = sfx;
    this.music = music;
    if (!this.ctx) return;
    this.fx.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.05);
    this.score.gain.setTargetAtTime(music, this.ctx.currentTime, 0.05);
  }
  hush(on: boolean) {
    if (this.ctx) this.out.gain.setTargetAtTime(on ? 0.0001 : 1, this.ctx.currentTime, 0.12);
  }
  /** A place in the world: quieter with distance, left or right of where you look, duller behind. */
  private place(at: V3 | null, reach = 14): { to: AudioNode; far: number } {
    const c = this.ctx!;
    if (!at) return { to: this.fx, far: 0 };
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
    f.connect(g).connect(p).connect(this.fx);
    const w = c.createGain();
    w.gain.value = clamp(0.12 + d / 160, 0, 0.7);
    p.connect(w).connect(this.hall);
    return { to: f, far: d };
  }
  private burst(to: AudioNode, o: { f: number; f1?: number; q?: number; t: number; g: number; at?: number; type?: BiquadFilterType; rise?: number; rate?: number }) {
    const c = this.ctx!,
      t = c.currentTime + (o.at ?? 0),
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
    s.start(t, Math.random() * 2);
    s.stop(t + o.t + 0.05);
  }
  private tone(to: AudioNode, o: { f: number; f1?: number; t: number; g: number; at?: number; type?: OscillatorType; rise?: number }) {
    const c = this.ctx!,
      t = c.currentTime + (o.at ?? 0),
      s = c.createOscillator(),
      g = c.createGain();
    s.type = o.type ?? "sine";
    s.frequency.setValueAtTime(o.f, t);
    if (o.f1) s.frequency.exponentialRampToValueAtTime(o.f1, t + o.t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.g, t + (o.rise ?? 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.t);
    s.connect(g).connect(to);
    s.start(t);
    s.stop(t + o.t + 0.05);
  }
  /** Struck steel: inharmonic partials over a hard transient. */
  private steel(to: AudioNode, base: number, g: number, ring: number, n = 6) {
    const R = [1, 1.483, 2.09, 2.756, 3.79, 5.404, 6.85];
    for (let i = 0; i < n; i++) this.tone(to, { f: base * R[i] * (1 + (Math.random() - 0.5) * 0.012), t: ring / (1 + i * 0.42), g: (g * 0.24) / (1 + i * 0.35), type: i > 3 ? "triangle" : "sine" });
    this.burst(to, { f: 5200, q: 0.7, t: 0.05, g: g * 0.8, type: "highpass" });
    this.burst(to, { f: 420, q: 1.2, t: 0.09, g: g * 0.8 });
    this.tone(to, { f: 170, f1: 70, t: 0.13, g: g * 0.7 });
  }
  private drum(to: AudioNode, f: number, g: number, at = 0, skin = 0.3) {
    this.tone(to, { f: f * 1.7, f1: f, t: 0.62, g, at });
    this.tone(to, { f: f * 2.9, f1: f * 2.2, t: 0.2, g: g * 0.3, at });
    this.burst(to, { f: 900, f1: 200, q: 0.8, t: 0.09, g: g * skin, at });
  }
  event(e: SunEvent, v: SunView) {
    if (!this.ctx || this.ctx.state !== "running") return;
    const at: V3 = [e.x, e.y, e.z],
      // A friend's own sounds come from where the friend is, and some only they would hear.
      theirs = e.w !== undefined && e.w !== v.seat,
      self = this.place(theirs ? at : null, e.k === "step" || e.k === "land" ? 4 : 9).to;
    if (theirs && ["ready", "charge", "tired", "sheathe"].includes(e.k)) return;
    const p = clamp(e.p, 0, 1.5);
    const here = (reach?: number) => this.place(at, reach).to;
    switch (e.k) {
      case "swing": this.burst(self, { f: 500 + p * 500, f1: 2400 + p * 1500, q: 1.3, t: 0.17, g: 0.16 + p * 0.2, rise: 0.06 }); break;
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
      case "shot": { const to = here(24); this.burst(to, { f: 3400, f1: 240, q: 0.7, t: 0.32, g: e.t === "ally" ? 0.3 : 0.8 }); this.tone(to, { f: 520, f1: 60, t: 0.28, g: 0.4, type: "sawtooth" }); if (e.t === "back") this.steel(self, 760, 0.7, 1.2, 6); break; }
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
        break;
      }
      case "land": this.burst(self, { f: 500, f1: 120, q: 0.6, t: 0.25, g: 0.2 + p * 0.5 }); this.tone(self, { f: 80, f1: 40, t: 0.2, g: 0.2 + p * 0.4 }); break;
      case "dodge": this.burst(self, { f: 800, f1: 260, q: 0.7, t: 0.3, g: 0.34, rise: 0.05 }); break;
      case "tired": this.burst(self, { f: 700, f1: 420, q: 2, t: 0.45, g: 0.14, rise: 0.15 }); break;
      case "draw": this.burst(self, { f: 2200, f1: 6500, q: 3, t: 0.3, g: 0.3, rise: 0.12 }); this.steel(self, 900, 0.22, 1.2, 4); break;
      case "sheathe": this.burst(self, { f: 5000, f1: 1500, q: 3, t: 0.35, g: 0.18, rise: 0.05 }); this.burst(self, { f: 500, q: 1, t: 0.05, g: 0.3, at: 0.33 }); break;
      case "wake": this.steel(self, 294, 0.5, 3.6, 6); this.tone(self, { f: 73, f1: 147, t: 3, g: 0.35, rise: 1.2 }); this.drum(self, 44, 0.8, 0.1); break;
      case "ready": this.tone(self, { f: 588, t: 1.1, g: 0.1, rise: 0.05 }); this.tone(self, { f: 882, t: 0.9, g: 0.05, rise: 0.05 }); break;
      case "charge": this.steel(self, 294, 0.5, 1.6, 5); this.drum(self, 50, 0.8); break;
      case "ability":
        if (e.t === "sight") { this.tone(self, { f: 294, f1: 73, t: 1.6, g: 0.3, rise: 0.02 }); this.burst(self, { f: 3000, f1: 200, q: 0.8, t: 1.3, g: 0.22 }); }
        else if (e.t === "step") this.burst(self, { f: 300, f1: 5000, q: 0.8, t: 0.34, g: 0.55, rise: 0.12 });
        else { this.drum(self, 34, 1.2); this.burst(self, { f: 1600, f1: 70, q: 0.4, t: 1, g: 0.9 }); }
        break;
      case "cut": this.steel(here(), 240, 0.8, 1, 6); this.burst(here(), { f: 1800, f1: 300, q: 0.6, t: 0.7, g: 0.5 }); this.burst(here(), { f: 200, q: 0.7, t: 0.4, g: 0.8, at: 0.55 }); break;
      case "impact": {
        const big = e.t === "crash" ? 1.4 : e.t === "bolt" ? 1 : 0.55;
        const to = here(30);
        this.tone(to, { f: 90, f1: 24, t: 0.5 + big, g: Math.min(1.2, big * p) });
        this.burst(to, { f: 1400, f1: 80, q: 0.4, t: 0.5 + big, g: big * p });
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
      case "drum": this.drum(self, 38, e.t === "off" ? 0.35 : 0.75 + p * 0.5, 0, 0.5); if (e.t !== "off") this.rumble(0.35, 1); break;
      case "anchor": this.steel(self, 200, 0.8, 0.8, 5); this.drum(self, 48, 0.8); this.voice(self, 0.25); break;
      case "pickup": this.burst(self, { f: 1400, q: 0.8, t: 0.14, g: 0.22, rise: 0.04 }); this.tone(self, { f: 440, t: 0.5, g: 0.06 }); break;
      case "echo": [0, 3, 1].forEach((n, i) => this.flute(SCALE[n] + 24, 1.6, i * 0.7, 0.13)); break;
      case "checkpoint": this.drum(self, 55, 0.5); this.tone(self, { f: ROOT * 4, t: 2.2, g: 0.06, rise: 0.3 }); this.tone(self, { f: ROOT * 6, t: 2.2, g: 0.04, rise: 0.5 }); break;
      case "gate": if (p > 0.5) { this.tone(self, { f: ROOT * 6, t: 0.5, g: 0.1 }); this.tone(self, { f: ROOT * 9, t: 0.6, g: 0.07, at: 0.08 }); } else this.tone(self, { f: 160, f1: 110, t: 0.4, g: 0.2, type: "triangle" }); break;
      case "boost": this.burst(self, { f: 300, f1: 2600, q: 0.6, t: 0.8, g: 0.6, rise: 0.05 }); this.tone(self, { f: 70, f1: 200, t: 0.6, g: 0.3, type: "sawtooth" }); break;
      case "bolt": this.tone(here(60), { f: 220, f1: 1500, t: 1.2, g: 0.22, type: "sawtooth", rise: 1 }); break;
      case "ship": this.burst(this.fx, { f: 140, f1: 420, q: 0.6, t: 7, g: 0.5, rise: 4 }); break;
      case "lever": this.burst(self, { f: 500, q: 1.4, t: 0.12, g: 0.6 }); this.steel(self, 150, 0.35, 0.7, 4); break;
      case "fail": this.drum(self, 36, 1); this.tone(self, { f: ROOT, f1: ROOT * 0.75, t: 3.5, g: 0.3, rise: 0.1 }); break;
    }
  }
  private rumble(g: number, t: number) {
    const c = this.ctx!,
      n = this.deep.g.gain;
    n.cancelScheduledValues(c.currentTime);
    n.setTargetAtTime(g * 1.5, c.currentTime, 0.1);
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
    const menu = !v || v.phase === "menu",
      quiet = !!v && (v.paused || v.phase === "dead");
    const foes = v && !quiet ? v.foes.filter((f) => f.seen && f.s !== "dead" && f.k !== "dummy" && f.k !== "partner") : [];
    const near = foes.filter((f) => Math.hypot(f.x - ear.x, f.z - ear.z) < 26).length,
      lead = foes.find((f) => THEMES[f.k]),
      boss = !!lead && lead.k !== "castellan",
      theme = lead ? THEMES[lead.k]! : v?.mission === "banners" ? THEMES.war! : null,
      hushed = v?.mission === "shadow" && !foes.length && !quiet && !menu;
    let want = near ? clamp(0.45 + near * 0.13, 0, 0.8) : 0;
    if (boss) want = lead!.phase >= 2 ? 1 : 0.8;
    if (v?.sled) want = 0.55 + 0.3 * clamp(1 - v.sled.left / 40, 0, 1);
    if (v?.mission === "banners" && !boss && v.phase === "play") want = v.stage === "garrison" ? 0 : Math.max(want, v.stage === "saddle" ? 0.6 : 0.5);
    if (v?.ride && v.mission === "back" && v.ride.s > 1) want = v.stage === "guns" || v.stage === "storm" ? 0.8 : v.stage === "crest" || v.stage === "arrive" ? 0.3 : 0.55;
    if (v?.stage === "sprint") want = 0.7;
    if (v?.mission === "training" || menu || quiet) want = 0;
    this.heat += (want - this.heat) * (1 - Math.exp(-dt / (want > this.heat ? 1.2 : 3.2)));
    const gust = 0.6 + 0.4 * Math.sin(t * 0.31) * Math.sin(t * 0.13 + 2);
    this.wind.g.gain.setTargetAtTime((0.05 + 0.2 * wind) * gust, t, 0.3);
    this.wind.f.frequency.setTargetAtTime(200 + 420 * wind * gust, t, 0.3);
    this.wind.g2.gain.setTargetAtTime((0.006 + 0.05 * wind * wind) * gust, t, 0.4);
    this.drone.g.gain.setTargetAtTime(menu ? 0.3 : quiet ? 0.08 : 0.09 + this.heat * 0.34, t, 0.8);
    this.drone.f.frequency.setTargetAtTime(menu ? 330 : 190 + this.heat * 900, t, 0.8);
    const sp = v?.sled ? v.sled.sp : v?.stage === "fall" ? 34 : 0;
    this.engine.g.gain.setTargetAtTime(quiet || menu ? 0 : v?.sled ? 0.045 + sp * 0.0011 : v?.stage === "fall" && v.st < 31 ? 0.075 : 0, t, 0.12);
    this.engine.o.frequency.setTargetAtTime(36 + sp * 1.9 + (v?.sled?.boost ? 26 : 0), t, 0.1);
    this.engine.o2.frequency.setTargetAtTime(24.3 + sp * 1.27, t, 0.1);
    this.engine.f.frequency.setTargetAtTime(240 + sp * 22, t, 0.1);
    // Drums: patterns thicken with heat. Scheduled a little ahead so frames can't make them stumble.
    const beat = 60 / (92 + this.heat * 26) / 2;
    if (this.beatAt < t - 0.5) this.beatAt = t + 0.1;
    while (this.beatAt < t + 0.18) {
      const at = this.beatAt - t,
        s = this.step++ % 16,
        h = this.heat;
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
      if (h > 0.18) {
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

/**
 * SUNBOUND's sound, all synthesised here: wind, blades, footsteps, engines, the creature's low
 * voice, and a score of skin drums, bowed drones and a breathy flute that only builds when steel
 * is drawn. Sounds are placed around the listener. Nothing is loaded from a file.
 */
import { clamp, type SunEvent, type SunView, type V3 } from "../shared/sunbound.ts";
import type { GunId } from "../shared/sunboundarms.ts";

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
  war: { voice: "horn", every: 8, notes: [0, null, null, null, 3, 2, 0, null, 7, null, null, null, 8, 7, 3, null] },
};
const PICTURES: Record<string, [number, string][]> = {
  "r_lift.open": [[1.9, "relay"], [2.05, "load"], [4.18, "splash"], [4.62, "splash"], [6.25, "slack"], [8.7, "relay"], [9.15, "relay"], [9.6, "relay"], [10.15, "drop"], [11, "catch"], [11.3, "chatter"]],
  "r_witness.token": [[0.1, "tokenRoll"], [3.4, "tokenDown"]],
  "r_witness.public": [[1.1, "channel0"], [1.7, "channel1"], [2.2, "channel2"], [2.8, "channel0"], [3.4, "channel1"], [4.3, "channel2"]],
  "r_witness.sealed": [[1.4, "relayed"], [3, "allLights"]],
  "r_witness.launch": [[0.1, "letgo"], [4, "lines"], [8, "cloudIn"], [12.2, "craft"], [13.4, "hardover"], [15.5, "struck"], [16.6, "pressure"], [18.6, "tapped"], [22.7, "tapped"], [26.4, "bite"]],
  "r_market.paper": [[0.05, "press"], [2.9, "slip"], [6, "crowd"]],
  "r_market.strip": [[0.1, "press"], [4.9, "slip"], [5.4, "palm"]],
  "r_return.open": [[0.4, "slack"], [4.4, "speaker"]],
  "r_return.tap": [[1.2, "finger"], [1.55, "finger"], [3.2, "finger"]],
  "r_line.open": [[0.1, "relay"], [2, "splash"], [4, "palm"], [6.9, "bell0"]],
  "r_line.kettle": [[0.1, "kettle"]],
  "r_lift.survey": [[0.1, "winch"], [2.7, "wheel"], [4.6, "above"], [10.05, "orbit"], [16.3, "finger"], [17.9, "finger"]],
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
  /** The tower's light: a hum you feel, and what it does to sand. */
  private ray!: { g: GainNode; o: OscillatorNode; o2: OscillatorNode; hiss: GainNode; f: BiquadFilterNode };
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
    this.ray = { g: rg, o: r1, o2: r2, hiss: sizzle.g, f: sizzle.f };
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
  /** Glass coming down: `n` bits over `over` seconds. */
  private shards(to: AudioNode, g: number, n: number, over: number, low = 2100) {
    for (let i = 0; i < n; i++) this.tone(to, { f: low * (1 + Math.random() * 2.1), t: 0.07 + Math.random() * 0.2, g: g * (0.4 + Math.random() * 0.6), at: Math.random() ** 1.6 * over });
    this.burst(to, { f: 6400, f1: 3000, q: 0.8, t: Math.min(0.4, 0.08 + over * 0.5), g: g * 2.4, type: "highpass" });
  }
  /** The two guns. One is sand forced through a narrow place, with glass ringing after it. The other hardly breathes. */
  private gun(id: GunId, to: AudioNode) {
    if (id === "glass") {
      const p = 1850 + Math.random() * 320;
      this.burst(to, { f: 2700, f1: 620, q: 0.55, t: 0.12, g: 0.7 });
      this.burst(to, { f: 7000, f1: 3300, q: 1.1, t: 0.055, g: 0.34 });
      this.tone(to, { f: 250, f1: 58, t: 0.14, g: 0.5 });
      this.tone(to, { f: p, t: 0.17, g: 0.05, at: 0.012 });
      this.tone(to, { f: p * 1.52, t: 0.11, g: 0.03, at: 0.014 });
      this.burst(this.hall, { f: 1300, f1: 380, q: 0.5, t: 0.16, g: 0.32 });
      return;
    }
    this.burst(to, { f: 800, f1: 3800, q: 2.2, t: 0.1, g: 0.2, rise: 0.07 });
    this.tone(to, { f: 200, f1: 46, t: 0.6, g: 0.5, at: 0.03 });
    for (const [k, g] of [[1, 0.13], [2.01, 0.075], [3.03, 0.04], [4.92, 0.022]]) this.tone(to, { f: 392 * k, t: 2 / (1 + k * 0.22), g, at: 0.035, rise: 0.012 });
    this.burst(this.hall, { f: 2500, f1: 420, q: 0.8, t: 0.6, g: 0.26, at: 0.03 });
  }
  /** The player's own gun, the instant the trigger is pulled. */
  shot(id: GunId) {
    if (this.ctx?.state === "running") this.gun(id, this.fx);
  }
  /** `early`: this shot was already heard. */
  event(e: SunEvent, v: SunView, early = false) {
    if (!this.ctx || this.ctx.state !== "running") return;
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
        this.burst(self, { f: (down ? 1500 : 480) + p * 500, f1: (down ? 420 : 2300) + p * 1600, q: 1.1 + p, t: 0.21 - p * 0.07, g: 0.13 + p * 0.24, rise: 0.05 });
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
      case "dodge":
        if (e.t === "slide") { this.burst(self, { f: 2600, f1: 700, q: 0.5, t: 0.55, g: 0.36, rise: 0.04 }); this.burst(self, { f: 300, q: 0.7, t: 0.4, g: 0.2 }); }
        else if (e.t === "roll") { this.burst(self, { f: 700, f1: 240, q: 0.7, t: 0.26, g: 0.34, rise: 0.05 }); this.tone(self, { f: 92, f1: 48, t: 0.14, g: 0.32, at: 0.12 }); this.burst(self, { f: 1500, f1: 500, q: 0.5, t: 0.2, g: 0.18, at: 0.3 }); }
        else if (e.t === "back") { this.burst(self, { f: 420, f1: 950, q: 0.8, t: 0.2, g: 0.3, rise: 0.03 }); this.burst(self, { f: 2200, f1: 800, q: 0.5, t: 0.16, g: 0.16, at: 0.24 }); }
        else { this.burst(self, { f: 900, f1: 300, q: 0.7, t: 0.24, g: 0.34, rise: 0.04 }); this.burst(self, { f: 2400, f1: 1100, q: 0.5, t: 0.12, g: 0.12, at: 0.2 }); }
        break;
      // No: a dry double knock, close to the ear.
      case "refuse": for (const at of [0, 0.07]) this.tone(self, { f: e.t === "breath" ? 150 : 190, f1: 120, t: 0.05, g: 0.2, at, type: "triangle" }); if (e.t === "breath") this.burst(self, { f: 700, f1: 420, q: 2, t: 0.4, g: 0.14, rise: 0.12 }); break;
      // It goes by. Everything low, then the breath let go.
      case "evade": this.burst(self, { f: 3600, f1: 500, q: 1, t: 0.34, g: 0.5 }); this.tone(self, { f: 98, f1: 41, t: 0.9, g: 0.55 }); this.tone(self, { f: 1176, t: 1.1, g: 0.05, rise: 0.04 }); this.burst(self, { f: 300, f1: 700, q: 0.7, t: 0.6, g: 0.12, at: 0.35, rise: 0.2 }); break;
      // Metal gathering itself: each signal has its own voice, so it can be told apart with eyes elsewhere.
      case "warn": {
        const to = here(14);
        if (e.t === "2") { this.tone(to, { f: 220, f1: 494, t: 0.62, g: 0.2, rise: 0.4, type: "sawtooth" }); this.steel(to, 233, 0.4, 0.9, 5); this.burst(to, { f: 700, f1: 4200, q: 2.4, t: 0.6, g: 0.2, rise: 0.45 }); }
        else if (e.t === "1") { this.steel(to, 740, 0.24, 0.8, 4); this.burst(to, { f: 1600, f1: 4200, q: 3, t: 0.3, g: 0.12, rise: 0.2 }); }
        else { this.tone(to, { f: 392, f1: 466, t: 0.4, g: 0.1, rise: 0.12 }); this.tone(to, { f: 415, f1: 370, t: 0.4, g: 0.08, rise: 0.12 }); }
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
        if (e.t === "jar") { this.shards(here(40), 0.16, 30, 1); this.tone(here(40), { f: 130, f1: 26, t: 1.1, g: 1.2 }); this.burst(here(40), { f: 3200, f1: 110, q: 0.35, t: 1, g: 1.1 }); this.tone(here(40), { f: 1176, f1: 588, t: 1.3, g: 0.1 }); break; }
        if (e.t === "eye") { this.shards(here(160), 0.2, 24, 0.8, 1500); this.steel(here(160), 96, 0.9, 1.8, 6); this.burst(here(160), { f: 1600, f1: 90, q: 0.4, t: 1.2, g: 1 }); break; }
        if (e.t === "lens") { this.shards(here(90), 0.24, 46, 1.9, 1100); this.steel(here(90), 74, 1, 3.4, 7); this.tone(self, { f: 98, f1: 24, t: 1.6, g: 0.9 }); this.burst(here(90), { f: 3600, f1: 160, q: 0.4, t: 1.3, g: 1 }); break; }
        if (e.t === "mirror") { this.steel(here(40), 131, 0.9, 3.2, 7); this.tone(self, { f: 262, f1: 524, t: 1.8, g: 0.13, rise: 0.3 }); this.tone(self, { f: 393, f1: 786, t: 1.8, g: 0.08, rise: 0.5 }); this.drum(self, 42, 0.9, 0.12); break; }
        if (e.t === "hammer") { const to = here(26); this.drum(to, 30, 1.1); this.steel(to, 88, 0.7, 1.6, 6); this.burst(to, { f: 900, f1: 90, q: 0.5, t: 0.5, g: 0.8 }); break; }
        if (e.t === "steam") { this.burst(here(40), { f: 5200, f1: 1800, q: 0.4, t: 3.6, g: 0.9, rise: 0.05 }); this.tone(here(40), { f: 70, f1: 30, t: 1, g: 0.8 }); break; }
        if (e.t === "door") { this.steel(self, 62, 0.8, 3, 7); this.burst(self, { f: 260, f1: 90, q: 0.7, t: 2.4, g: 0.8, rise: 0.3 }); this.rumble(0.6, 2.4); break; }
        if (e.t === "noon") { this.steel(self, 588, 0.5, 2.6, 6); this.tone(self, { f: 1176, f1: 294, t: 1.6, g: 0.2, rise: 0.01 }); this.drum(self, 34, 1.2); break; }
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
      case "drum":
        if (e.t === "bell") { const to = here(120); this.steel(to, 98, 1, 7, 7); this.tone(to, { f: 98, t: 6, g: 0.4, rise: 0.01 }); this.tone(to, { f: 235, t: 3.5, g: 0.14, rise: 0.01 }); break; }
        this.drum(self, 38, e.t === "off" ? 0.35 : 0.75 + p * 0.5, 0, 0.5); if (e.t !== "off") this.rumble(0.35, 1); break;
      case "anchor": this.steel(self, 200, 0.8, 0.8, 5); this.drum(self, 48, 0.8); this.voice(self, 0.25); break;
      case "pickup": this.burst(self, { f: 1400, q: 0.8, t: 0.14, g: 0.22, rise: 0.04 }); this.tone(self, { f: 440, t: 0.5, g: 0.06 }); break;
      case "cue": {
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
        this.tone(here(60), { f: 220, f1: 1500, t: 1.2, g: 0.22, type: "sawtooth", rise: 1 }); break;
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
  /** The sounds of Orris, by name: where they are is already in `to`. */
  private orris(n: string, to: AudioNode, self: AudioNode, p: number) {
    const drip = (at: number, g: number) => { this.tone(to, { f: 900 + Math.random() * 500, f1: 1900, t: 0.07, g, at }); };
    switch (n) {
      // Metal that wants to move and can't: six small teeth.
      case "chatter": for (let i = 0; i < 7; i++) this.burst(to, { f: 1500 + (i % 2) * 500, q: 7, t: 0.03, g: 0.28 * p * (1 - i * 0.1), at: i * 0.045 }); break;
      case "tapped": for (const at of [0, 0.19]) { this.burst(to, { f: 2600, q: 6, t: 0.03, g: 0.5, at }); this.tone(to, { f: 620, t: 0.12, g: 0.12, at, type: "triangle" }); } break;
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
    const ray = v?.beam && !quiet ? v.beam : null;
    if (ray && ray.k !== "dark") want = Math.max(want, v!.stage === "eye" ? 0.85 : v!.lit && ray.k === "hunt" ? 0.8 : 0.56);
    if (v?.stage === "dusk") want = 0;
    if (v?.mission === "training" || menu || quiet) want = 0;
    this.heat += (want - this.heat) * (1 - Math.exp(-dt / (want > this.heat ? 1.2 : 3.2)));
    const gust = 0.6 + 0.4 * Math.sin(t * 0.31) * Math.sin(t * 0.13 + 2);
    // Before anybody has said anything there is only water and a town asleep.
    const still = this.pic.id === "r_lift.open" && !!v?.reveal && v.reveal.id === "r_lift.open" && this.pic.r < 4 ? 0.15 : 1,
      aloft = v?.mission === "r_lift" && !quiet && !menu ? (v.props.latched !== undefined ? Math.max(0, 1 - (v.st - v.props.latched) * 0.22) : still < 1 ? 0 : 1) : 0;
    wind *= still * (v?.mission === "r_lift" ? 0.35 + 0.65 * aloft : 1);
    this.wind.g.gain.setTargetAtTime((0.05 + 0.2 * wind) * gust, t, 0.3);
    this.wind.f.frequency.setTargetAtTime(200 + 420 * wind * gust, t, 0.3);
    this.wind.g2.gain.setTargetAtTime((0.006 + 0.05 * wind * wind) * gust, t, 0.4);
    this.drone.g.gain.setTargetAtTime(menu ? 0.3 : quiet ? 0.08 : still < 1 ? 0 : 0.09 + this.heat * 0.34, t, 0.8);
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
    this.ray.f.frequency.setTargetAtTime(2100 + 2600 * burn, t, 0.1);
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

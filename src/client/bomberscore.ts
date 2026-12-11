/**
 * Sportle Bomber Missions' own era score, played live with WebAudio (no music files): a brass-band
 * march for 1918, a big-band swing for the Pacific, a slow night theme for Europe, a sparse bell
 * theme for the Arctic and a driving finale. All tunes are original, built from short motifs on a
 * scale with a seeded pattern, so they loop without repeating exactly.
 */
type Style = "march" | "swing" | "night" | "arctic" | "finale";
const NOTE = (n: number) => 220 * 2 ** (n / 12);
/** Scale steps (semitones from A) and tempo per style. */
const STYLES: Record<Style, { scale: number[]; bpm: number; swing: number; lead: OscillatorType; bass: OscillatorType; drum: "snare" | "brush" | "none" | "tom"; motif: number[][]; chords: number[] }> = {
  march: { scale: [3, 5, 7, 8, 10, 12, 14, 15], bpm: 112, swing: 0, lead: "square", bass: "triangle", drum: "snare", motif: [[0, 2, 4, 2], [4, 5, 7, 4], [3, 2, 1, 0], [0, 4, 7, 7]], chords: [3, 8, 10, 3] },
  swing: { scale: [0, 2, 3, 5, 7, 9, 10, 12], bpm: 132, swing: 0.33, lead: "sawtooth", bass: "triangle", drum: "brush", motif: [[0, 2, 4, 6], [7, 6, 4, 2], [3, 4, 2, 0], [4, 5, 7, 5]], chords: [0, 5, 7, 0] },
  night: { scale: [0, 2, 3, 5, 7, 8, 10, 12], bpm: 76, swing: 0, lead: "sine", bass: "sine", drum: "none", motif: [[0, -1, 2, -1], [4, -1, 3, 2], [0, -1, -1, 1], [2, -1, 0, -1]], chords: [0, 8, 3, 10] },
  arctic: { scale: [0, 2, 4, 7, 9, 12, 14, 16], bpm: 84, swing: 0, lead: "triangle", bass: "sine", drum: "none", motif: [[5, -1, 3, -1], [4, -1, -1, 2], [3, -1, 1, -1], [0, -1, -1, -1]], chords: [0, 9, 5, 7] },
  finale: { scale: [0, 2, 3, 5, 7, 8, 11, 12], bpm: 144, swing: 0, lead: "sawtooth", bass: "square", drum: "tom", motif: [[0, 0, 2, 3], [4, 3, 2, 0], [5, 4, 3, 4], [6, 6, 7, -1]], chords: [0, 8, 5, 7] },
};
export class EraScore {
  ctx: AudioContext | null = null;
  out: GainNode | null = null;
  style: Style = "march";
  playing = false;
  volume = 0.6;
  private next = 0;
  private beat = 0;
  private timer = 0;
  private seed = 1;
  private noise: AudioBuffer | null = null;
  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.out && this.ctx) this.out.gain.setTargetAtTime(this.volume * 0.32, this.ctx.currentTime, 0.1);
  }
  setStyle(s: string) {
    if (!(s in STYLES) || s === this.style) return;
    this.style = s as Style;
    this.beat = 0;
  }
  start() {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return;
      }
      this.out = this.ctx.createGain();
      this.out.gain.value = this.volume * 0.32;
      this.out.connect(this.ctx.destination);
      const n = Math.floor(this.ctx.sampleRate * 0.25);
      this.noise = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    }
    this.ctx.resume().catch(() => {});
    if (this.playing) return;
    this.playing = true;
    this.next = this.ctx.currentTime + 0.1;
    clearInterval(this.timer);
    this.timer = window.setInterval(() => this.schedule(), 100);
  }
  stop() {
    this.playing = false;
    clearInterval(this.timer);
  }
  private rand() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }
  private schedule() {
    const a = this.ctx;
    if (!a || !this.playing) return;
    const S = STYLES[this.style];
    const step = 60 / S.bpm / 2;
    while (this.next < a.currentTime + 0.4) {
      const k = this.beat % 32;
      const bar = Math.floor(k / 8);
      const t = this.next + (this.beat % 2 ? S.swing * step : 0);
      const chord = S.chords[bar % S.chords.length];
      // Bass on the beats; a walking line in swing.
      if (k % 2 === 0) {
        const walk = this.style === "swing" ? [0, 4, 7, 9][(k / 2) % 4] : (k / 2) % 2 ? 7 : 0;
        this.voice(NOTE(chord + walk - 24), t, step * 1.6, 0.22, S.bass, 600);
      }
      // Lead: the bar's motif, with a little variation each time round.
      if (k % 2 === 0) {
        const m = S.motif[bar % S.motif.length];
        let deg = m[(k / 2) % 4];
        if (deg >= 0) {
          if (this.rand() < 0.15) deg = Math.max(0, deg + (this.rand() < 0.5 ? -1 : 1));
          const f = NOTE(S.scale[Math.min(S.scale.length - 1, deg)] + (this.style === "arctic" ? 12 : 0));
          this.voice(f, t, step * (this.style === "night" || this.style === "arctic" ? 3.5 : 1.7), this.style === "arctic" ? 0.1 : 0.12, S.lead, this.style === "night" ? 900 : 2200);
        }
      }
      // A soft pad on each bar.
      if (k % 8 === 0) for (const iv of [0, 3, 7]) this.voice(NOTE(chord + iv - 12), t, step * 7.5, 0.045, "triangle", 1200);
      // Drums.
      if (S.drum === "snare" && (k % 4 === 2 || (k % 8 === 7 && this.rand() < 0.6))) this.hit(t, 1800, 0.18, 0.12);
      if (S.drum === "snare" && k % 4 === 0) this.voice(70, t, 0.18, 0.3, "sine", 300);
      if (S.drum === "brush") this.hit(t, 5000, k % 2 ? 0.05 : 0.08, 0.09);
      if (S.drum === "tom" && k % 2 === 0) this.voice(k % 4 ? 110 : 80, t, 0.2, 0.25, "sine", 400);
      if (S.drum === "tom" && k % 8 === 4) this.hit(t, 2200, 0.2, 0.14);
      this.next += step;
      this.beat++;
    }
  }
  private voice(f: number, t: number, dur: number, peak: number, type: OscillatorType, cutoff: number) {
    const a = this.ctx!;
    const o = a.createOscillator(),
      g = a.createGain(),
      lp = a.createBiquadFilter();
    o.type = type;
    o.frequency.value = f;
    lp.type = "lowpass";
    lp.frequency.value = cutoff;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp).connect(g).connect(this.out!);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  private hit(t: number, freq: number, dur: number, peak: number) {
    const a = this.ctx!;
    const s = a.createBufferSource(),
      f = a.createBiquadFilter(),
      g = a.createGain();
    s.buffer = this.noise;
    f.type = "bandpass";
    f.frequency.value = freq;
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.out!);
    s.start(t);
    s.stop(t + dur + 0.02);
  }
}

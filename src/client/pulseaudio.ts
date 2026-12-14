import { tracks, arrange, hz, phraseTime } from "../shared/pulsetracks.ts";
// Schedule on the hardware audio timeline. Drawing a slow WebGL frame never advances the song.
export class PulseAudio {
  ctx?: AudioContext;
  out?: GainNode;
  bus?: GainNode;
  noise?: AudioBuffer;
  next = 0;
  origin = 0;
  epoch = 0;
  clickAt = 0;
  shimmerAt = 0;
  volume = Number(localStorage.getItem("pov-music-vol") ?? 65) / 100;
  async enable() {
    if (!this.ctx) {
      const c = (this.ctx = new AudioContext({ latencyHint: "interactive" }));
      const master = (this.out = c.createGain());
      master.gain.value = this.volume;
      master.connect(c.createDynamicsCompressor()).connect(c.destination);
      this.noise = c.createBuffer(1, c.sampleRate * 0.25, c.sampleRate);
      const a = this.noise.getChannelData(0);
      for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
    }
    await this.ctx.resume();
  }
  volumeTo(v: number) {
    this.volume = v;
    if (this.out) this.out.gain.value = v;
    localStorage.setItem("pov-music-vol", String(Math.round(v * 100)));
  }
  stop() {
    this.bus?.disconnect();
    this.bus = undefined;
    this.epoch = 0;
  }
  voice(
    t: number,
    f: number,
    d: number,
    v: number,
    type: OscillatorType | "noise",
    end = 0,
    master = false,
  ) {
    const c = this.ctx,
      dest = master ? this.out : this.bus;
    if (!c || !dest || t < c.currentTime - 0.05) return;
    const env = c.createGain(),
      filter = c.createBiquadFilter();
    filter.type = type === "noise" ? "highpass" : "lowpass";
    filter.frequency.value =
      type === "noise"
        ? f
        : type === "sawtooth" || type === "square"
          ? 1200
          : 4600;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(v, t + 0.009);
    env.gain.exponentialRampToValueAtTime(0.0001, t + d);
    filter.connect(env).connect(dest);
    if (type === "noise") {
      const n = c.createBufferSource();
      n.buffer = this.noise!;
      n.connect(filter);
      n.start(t);
      n.stop(t + d);
    } else {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      if (end) o.frequency.exponentialRampToValueAtTime(end, t + d * 0.6);
      o.connect(filter);
      o.start(t);
      o.stop(t + d + 0.01);
    }
  }
  accent(good = true) {
    if (this.ctx && localStorage.getItem("visual-sound") !== "off")
      this.voice(
        this.ctx.currentTime,
        good ? 880 : 120,
        0.14,
        0.055,
        "sine",
        good ? 1320 : 65,
        true,
      );
  }
  // Positive compensation advances audio for slow TVs and Bluetooth speakers.
  tick(
    now: number,
    start: number,
    song: number,
    speed: number,
    section: number,
    beats: number,
    advance: number,
    layers: number[],
  ) {
    const c = this.ctx;
    if (!c || c.state !== "running") return;
    const when = (i: number) =>
      this.origin + phraseTime(song, section, i / 4, speed) / 1000;
    const target = c.currentTime + (start - now - advance) / 1000;
    if (this.epoch !== start || Math.abs(this.origin - target) > 0.12) {
      this.stop();
      this.bus = c.createGain();
      this.bus.connect(this.out!);
      this.origin = target;
      this.epoch = start;
      this.next = 0;
      while (this.next < beats * 4 && when(this.next) < c.currentTime - 0.04)
        this.next++;
    }
    if (layers[3] > 1 && c.currentTime >= this.shimmerAt) {
      this.shimmerAt = c.currentTime + 0.15;
      this.voice(
        c.currentTime,
        hz(tracks[song].key + 19),
        0.32,
        0.055,
        "triangle",
      );
    }
    while (this.next < beats * 4 && when(this.next) < c.currentTime + 0.38) {
      const i = this.next++,
        t = when(i),
        step = when(i + 1) - t;
      const { notes, kick, snare, hat } = arrange(song, i + section * 64);
      for (const n of notes)
        this.voice(
          t,
          hz(n.m),
          n.d * step * 4,
          n.gain * (layers[n.part] ?? 1),
          n.part === 1 ? tracks[song].wave : n.part === 2 ? "triangle" : "sine",
        );
      const v = layers[0] ?? 1;
      if (kick) this.voice(t, 155, 0.27, 0.44 * v, "sine", 39);
      if (snare) {
        this.voice(t, 1400, 0.16, 0.22 * v, "noise");
        this.voice(t, 218, 0.13, 0.09 * v, "triangle", 117);
      }
      if (hat) this.voice(t, 6550, 0.065, 0.072 * v, "noise");
    }
  }
  metronome(delay = 0.65) {
    const c = this.ctx!;
    this.stop();
    this.bus = c.createGain();
    this.bus.connect(this.out!);
    this.clickAt = c.currentTime + delay;
    for (let i = 0; i < 12; i++)
      this.voice(
        this.clickAt + i * 0.65,
        i % 4 ? 800 : 1200,
        0.13,
        0.22,
        "sine",
      );
  }
}

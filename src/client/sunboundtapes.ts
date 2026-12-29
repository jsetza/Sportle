/**
 * SUNBOUND: the recorded voices. A line that has a recording (src/client/voices/, made with
 * scripts/dev/sunbound-record.mjs) is played from it, in the game's own sound: over the radio it is
 * thin and a little torn, face to face it has the open air round it. Which file belongs to a line
 * follows from who says it and what they say (sunboundsaid.ts).
 */
import { saidId, speaker } from "../shared/sunboundsaid.ts";

const WIRED = /radio|channel|speaker|wire|relay|column/, BOXED = new Set(["ESKA'S VOICE", "COMMAND", "FORTY", "TWELVE", "PALE HERON"]);
type Now = { s: AudioBufferSourceNode; g: GainNode; end: number };
export class Tapes {
  private list: Record<string, number> = {};
  private asked: Promise<void> | null = null;
  private kept = new Map<string, Promise<ArrayBuffer | null>>();
  private now: Now | null = null;
  /** Which line was asked for last: one that arrives late is not played over the next. */
  private turn = 0;
  private bend: Float32Array<ArrayBuffer> | null = null;
  ready() { return (this.asked ??= fetch("/voices/list.json").then((r) => (r.ok ? r.json() : {})).then((l) => void (this.list = l as Record<string, number>), () => {})); }
  /** How long the recording of this line is (s), or 0. */
  has(sub: string) { return this.list[saidId(sub)] ?? 0; }
  private get(id: string) {
    let p = this.kept.get(id);
    if (!p) this.kept.set(id, (p = fetch("/voices/" + id + ".mp3").then((r) => (r.ok ? r.arrayBuffer() : null), () => null).then((b) => (b || this.kept.delete(id), b))));
    return p;
  }
  /** Fetch them ahead, two at a time, so nobody speaks late. Kept as they are sent: a few MB for all of it. */
  async ahead(still: () => boolean) {
    await this.ready();
    const l = Object.keys(this.list).filter((id) => !this.kept.has(id));
    await Promise.all([0, 1].map(async () => { while (l.length && still()) await this.get(l.shift()!); }));
  }
  /** Say it. Seconds it takes, or 0 when there is no recording. */
  say(c: AudioContext, to: AudioNode, sub: string): number {
    const id = saidId(sub), secs = this.list[id], me = ++this.turn;
    if (!secs || c.state !== "running") return 0;
    void this.get(id).then((b) => b && c.decodeAudioData(b.slice(0))).then((buf) => {
      if (!buf || me !== this.turn) return;
      // Somebody nearly done is let finish; anybody else gives way.
      const left = this.now ? this.now.end - c.currentTime : 0, at = c.currentTime + (left > 0 && left < 0.8 ? left : 0);
      if (left >= 0.8) this.hush(0.12, c);
      const { who, how } = speaker(sub), s = c.createBufferSource(), g = c.createGain();
      s.buffer = buf;
      if (WIRED.test(how) || BOXED.has(who)) {
        const lo = c.createBiquadFilter(), hi = c.createBiquadFilter(), tear = c.createWaveShaper();
        if (!this.bend) { this.bend = new Float32Array(257); for (let i = 0; i < 257; i++) this.bend[i] = Math.tanh((i / 128 - 1) * 2.6) * 0.72; }
        lo.type = "highpass"; lo.frequency.value = 420; lo.Q.value = 0.9; hi.type = "lowpass"; hi.frequency.value = 3300; hi.Q.value = 1.1; tear.curve = this.bend;
        s.connect(lo).connect(tear).connect(hi).connect(g);
      } else {
        // Out of doors: what comes back is late, dull and quiet.
        s.connect(g);
        const far = how.includes("far") || how.includes("outside");
        for (const [t, v] of far ? [[0.07, 0.4], [0.19, 0.28]] : [[0.045, 0.1], [0.13, 0.07]]) { const d = c.createDelay(0.3), f = c.createBiquadFilter(), v2 = c.createGain(); d.delayTime.value = t; f.type = "lowpass"; f.frequency.value = 1700; v2.gain.value = v; s.connect(d).connect(f).connect(v2).connect(g); }
        g.gain.value = far ? 0.55 : 1;
      }
      g.gain.value *= 1.2;
      g.connect(to);
      const mine: Now = { s, g, end: at + buf.duration };
      s.onended = () => { setTimeout(() => g.disconnect(), 400); if (this.now === mine) this.now = null; };
      this.now = mine;
      s.start(at);
    }).catch(() => {});
    return secs;
  }
  hush(t = 0.1, c?: BaseAudioContext) {
    const n = this.now;
    if (!c) this.turn++;
    this.now = null;
    if (!n) return;
    const at = n.g.context.currentTime;
    n.g.gain.setTargetAtTime(0, at, t / 3);
    try { n.s.stop(at + t); } catch { /* it had not begun */ }
  }
  /** The game stands still, and so does whoever is speaking. */
  hold(on: boolean) { const n = this.now; if (!n) return; const r = on ? 0 : 1; if (n.s.playbackRate.value !== r) n.s.playbackRate.value = r, on || (n.end = n.s.context.currentTime + 1); }
}

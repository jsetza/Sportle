/**
 * SUNBOUND: people speaking aloud who have no recording (sunboundtapes.ts). Their lines are read by a
 * voice the player's own computer already has: nothing is downloaded, nothing is recorded, and no
 * line leaves the machine. Each person keeps the same voice, as low, quick or tired as they are.
 * Without any voices installed there are still the words. No DOM but the speech interface.
 */
import { clamp } from "../shared/sunbound.ts";

type Manner = { /** Which kind of voice, if there is a choice. */ v: "low" | "high" | "any"; /** Which of that kind: people who are often together don't share one. */ n: number; pitch: number; rate: number };
const CAST: Record<string, Manner> = {
  TAVI: { v: "any", n: 1, pitch: 1.08, rate: 1.1 }, MARO: { v: "low", n: 1, pitch: 0.98, rate: 1.06 }, ESKA: { v: "high", n: 0, pitch: 0.92, rate: 0.98 }, "ESKA'S VOICE": { v: "high", n: 0, pitch: 0.9, rate: 0.94 },
  COMMAND: { v: "low", n: 2, pitch: 0.78, rate: 1.02 }, "NAHL SEFANE": { v: "high", n: 1, pitch: 0.82, rate: 0.92 }, "ILSABET ORRIN": { v: "high", n: 2, pitch: 0.86, rate: 0.95 }, ILSABET: { v: "high", n: 2, pitch: 0.86, rate: 0.95 },
  VALECH: { v: "low", n: 0, pitch: 0.55, rate: 0.86 }, "THE SOVEREIGN": { v: "low", n: 0, pitch: 0.5, rate: 0.82 }, "GOVERNOR VASHKAR": { v: "low", n: 2, pitch: 0.72, rate: 0.92 }, "MARSHAL ORUNE": { v: "low", n: 0, pitch: 0.66, rate: 0.9 },
  "THE STONES": { v: "any", n: 5, pitch: 0.45, rate: 0.78 }, "A CHILD": { v: "high", n: 3, pitch: 1.55, rate: 1.05 }, SELI: { v: "high", n: 3, pitch: 1.3, rate: 1.05 }, "THE FURNACE KING": { v: "low", n: 1, pitch: 0.4, rate: 0.8 },
  // Whoever plays, and whoever wears that face.
  REN: { v: "any", n: 0, pitch: 0.94, rate: 0.98 }, "YOUR VOICE": { v: "any", n: 0, pitch: 0.9, rate: 0.95 }, "THE OTHER REN": { v: "any", n: 0, pitch: 0.74, rate: 0.9 },
};
/** Voices that are toys, or that nobody should have to hear in a war. */
const TOYS = /albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|junior|ralph|kathy|fred|grandma|grandpa|novelty|compact/i;
const HIGH = /female|samantha|karen|moira|tessa|ava|zoe|allison|susan|joelle|noelle|serena|kate|stephanie|fiona|martha|catherine|flo\b|sandy|shelley|zira|hazel|aria|jenny|michelle|libby|sonia|natasha|isha|nicky|heera/i;
const LOW = /\bmale|daniel|alex\b|tom\b|evan|nathan|oliver|jamie|rishi|arthur|gordon|aaron|lee\b|eddy|reed|rocko|david|mark\b|george|guy\b|ryan|william|christopher|eric|roger|steffan|ravi/i;
export type Said = { name: string; lang: string; localService: boolean };
/** The voices worth having, best first: only those on this computer, only ones that can read the lines. */
export function choir<T extends Said>(all: readonly T[]): { low: T[]; high: T[]; any: T[] } {
  const worth = (v: T) => (/premium/i.test(v.name) ? 4 : /enhanced|natural/i.test(v.name) ? 3 : 0) + (/eddy|flo\b|reed|rocko|sandy|shelley/i.test(v.name) ? -1 : 0.5) + (/US|GB/.test(v.lang) ? 0.2 : 0);
  const any = all.filter((v) => /^en\b/i.test(v.lang) && v.localService && !TOYS.test(v.name)).sort((a, b) => worth(b) - worth(a) || a.name.localeCompare(b.name));
  return { any, high: any.filter((v) => HIGH.test(v.name)), low: any.filter((v) => LOW.test(v.name) && !HIGH.test(v.name)) };
}
const sum = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
/** Who is speaking, how they sound, and the words as they are said. */
export function mannerOf(sub: string): { who: string; how: Manner; words: string; far: boolean } {
  const m = /^([^a-z:{]{3,})(, [a-z ]+)?: (.*)$/s.exec(sub), who = m ? m[1].trim() : "REN", h = sum(who);
  const how = CAST[who] ?? { v: h % 5 < 3 ? "low" : "high", n: 2 + (h % 4), pitch: 0.86 + ((h >> 3) % 30) / 100, rate: 1 + ((h >> 6) % 12) / 100 };
  return { who, how, words: (m ? m[3] : sub).replace(/[{}“”"]/g, "").replace(/…/g, ", ").replace(/\s*[–—]\s*/g, ", ").trim(), far: !!m?.[2] };
}
export class Voices {
  on = true;
  private set: ReturnType<typeof choir<SpeechSynthesisVoice>> | null = null;
  private now: { u: SpeechSynthesisUtterance; until: number } | null = null;
  private next: { sub: string; loud: number } | null = null;
  private get synth() { return typeof speechSynthesis === "undefined" ? null : speechSynthesis; }
  private list() {
    if (this.set?.any.length) return this.set;
    try { this.set = choir(this.synth?.getVoices() ?? []); } catch { this.set = null; }
    return this.set;
  }
  get talking() { return !!this.now && performance.now() < this.now.until; }
  /** Say it. A line cut short by the next one is let finish its word if it is nearly done; anything else gives way. Seconds it will take, or 0. */
  say(sub: string, loud: number): number {
    const s = this.synth, set = this.list();
    if (!s || !this.on || loud < 0.02 || !sub || !set?.any.length) return 0;
    if (this.now && this.now.until - performance.now() > 0 && this.now.until - performance.now() < 900) { this.next = { sub, loud }; return 0; }
    this.next = null;
    const { how, words, far } = mannerOf(sub);
    if (!/\p{L}/u.test(words)) return 0;
    const from = how.v === "any" || !set[how.v].length ? set.any : set[how.v], u = new SpeechSynthesisUtterance(words), shout = /!/.test(words);
    u.voice = from[how.n % from.length];
    u.lang = u.voice.lang;
    u.pitch = clamp(how.pitch + (shout ? 0.08 : 0), 0.1, 2);
    u.rate = clamp(how.rate * (shout ? 1.1 : 1), 0.5, 1.6);
    // A browser run by a test says it without a sound: the system's own voice isn't covered by the browser's mute.
    u.volume = navigator.webdriver ? 0 : clamp(loud * (far ? 0.85 : 1), 0, 1);
    const took = 0.35 + (words.length * 0.066) / u.rate, me = { u, until: performance.now() + took * 1500 };
    const over = () => { if (this.now !== me) return; this.now = null; const n = this.next; this.next = null; if (n) this.say(n.sub, n.loud); };
    u.onend = u.onerror = over;
    try { if (s.speaking || s.pending) s.cancel(); this.now = me; s.speak(u); } catch { this.now = null; return 0; }
    return took;
  }
  hush() { this.next = null; this.now = null; try { this.synth?.cancel(); } catch { /* there was nobody */ } }
  /** The game stands still, and so does whoever is speaking. */
  hold(on: boolean) { const s = this.synth; if (!s || !this.now) return; try { if (on && !s.paused) s.pause(); else if (!on && s.paused) s.resume(); } catch { /* as it is */ } }
}

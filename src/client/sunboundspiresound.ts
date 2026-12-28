/**
 * SUNBOUND, Reenacted: what Stormspire sounds like. The tower is one long metallic breath; the
 * thing that ends it is known by how quiet everything goes. Every machine says what it is going to
 * do in a sound of its own before it does it. Each is made here from noise, tones and struck steel.
 */
import { clamp, type SunView, type V3 } from "../shared/sunbound.ts";
import { RAKE, SPIRE, SUNS, inStrip } from "../shared/sunboundspire.ts";
import { SHORE } from "../shared/sunboundshore.ts";
import { boom, report } from "./sunbounddread.ts";

type Noise = { f: number; f1?: number; q?: number; t: number; g: number; at?: number; type?: BiquadFilterType; rise?: number; rate?: number };
type Tone = { f: number; f1?: number; t: number; g: number; at?: number; type?: OscillatorType; rise?: number };
/** What a sound can be made with. */
export type Desk = {
  burst(to: AudioNode, o: Noise): void;
  tone(to: AudioNode, o: Tone): void;
  steel(to: AudioNode, base: number, g: number, ring: number, n?: number): void;
  drum(to: AudioNode, f: number, g: number, at?: number, skin?: number): void;
  rumble(g: number, t: number): void;
  /** The same place, driven until it breaks up: what makes a thing sound too loud for the air. */
  grit(to: AudioNode, drive: number): AudioNode;
  /** A place for something that crosses from one side to the other. */
  across(from: number, to: number, t: number): AudioNode;
  /** Everything else goes quiet for this long (s). */
  still(t: number): void;
  /** Where voices and the radio are heard. */
  speech: GainNode;
};
/** The ones that say what is about to happen: nothing may cover them. */
export const WARNINGS: ReadonlySet<string> = new Set(["scrape", "intake", "ticks", "click2", "flutter", "spotted", "hooves", "towerturn"]);

/** Narrow bands of noise come out faint: these are brought up to where they were meant to be. Measured by scripts/dev/sunbound-sounds.mjs. */
const LIFT: Record<string, number> = { railtap: 3, platetap: 3, chip: 3, crabin: 2.6, plate: 3, hinge: 3, rub: 3, latch: 2.4, crabdown: 1.6, bite: 1.8, unlatch: 1.7, scrape: 2.1, flutter: 2.6, click2: 1.8, ticks: 1.5, hooves: 1.3, sunfall: 1.5, slam: 1.5, breakup: 1.4, shell: 1.4, laststreak: 1.8, sunbomb: 0.82, trigger: 1.6 };
export function spireSound(desk: Desk, n: string, here: (reach?: number) => AudioNode, self: AudioNode, v: SunView, ear: { x: number; z: number; yaw: number }): boolean {
  const up = LIFT[n] ?? 1, d: Desk = up === 1 ? desk : {
    burst: (to, o) => desk.burst(to, { ...o, g: o.g * up }), tone: (to, o) => desk.tone(to, { ...o, g: o.g * up }), steel: (to, f, g, r, k) => desk.steel(to, f, g * up, r, k), drum: (to, f, g, at, skin) => desk.drum(to, f, g * up, at, skin),
    rumble: (g, t) => desk.rumble(g, t), grit: (to, k) => desk.grit(to, k), across: (a, b, t) => desk.across(a, b, t), still: (t) => desk.still(t), speech: desk.speech,
  };
  const s = v.spire, side = (x: number, z: number) => clamp(Math.sin(Math.atan2(SHORE.x + x - ear.x, -(SHORE.z + z - ear.z)) - ear.yaw), -1, 1) * 0.85;
  const teeth = (to: AudioNode, k: number, gap: number, f: number, g: number, at = 0) => { for (let i = 0; i < k; i++) d.burst(to, { f: f * (1 + (i % 3) * 0.13), q: 6, t: 0.035, g, at: at + i * gap }); };
  switch (n) {
    // ——— what it is about to do ———
    case "towerturn": d.burst(self, { f: 150, f1: 420, q: 4, t: 3.2, g: 0.9, rise: 1.4 }); d.burst(self, { f: 620, f1: 230, q: 9, t: 3, g: 0.35, rise: 1 }); d.tone(self, { f: 41, f1: 55, t: 3.4, g: 0.45, rise: 1.2, type: "triangle" }); break;
    case "scrape": {
      // It goes the way the fire will go.
      const a = s?.a.findLast((q) => q.k === "rake"), to = a ? d.across(side(a.p[0], a.p[1]), side(a.p[2], a.p[3]), a.warn) : self, t = a?.warn ?? RAKE.warn;
      d.burst(to, { f: 640, f1: 1350, q: 5, t, g: 0.7, rise: 0.12 }); d.burst(to, { f: 1500, f1: 2300, q: 7, t, g: 0.26, rise: 0.3 }); for (const f of [92, 97.5]) d.tone(to, { f, f1: f * 1.6, t, g: 0.17, type: "sawtooth", rise: 0.2 });
      break;
    }
    case "intake": {
      const a = s?.a.findLast((q) => q.k === "suns"), t = a?.warn ?? SUNS.warn;
      d.burst(self, { f: 90, f1: 260, q: 1.6, t: 0.9, g: 0.8, rise: 0.7 });
      // One whistle for each, coming down.
      for (let i = 0; i < 3; i++) { const to = a ? d.across(side(a.p[i * 2], a.p[i * 2 + 1]) * 0.4, side(a.p[i * 2], a.p[i * 2 + 1]), t) : self; d.burst(to, { f: 760 + i * 90, f1: 170, q: 3.4, t: t - 0.7, g: 0.6, at: 0.7 + i * 0.06, rise: 0.6 }); d.tone(to, { f: 330 + i * 27, f1: 74, t: t - 0.75, g: 0.13, at: 0.7 + i * 0.06, rise: 0.5, type: "triangle" }); }
      break;
    }
    case "ticks": for (let i = 0; i < 3; i++) { d.tone(self, { f: 294 * 2 ** (i / 12), t: 0.16, g: 0.3, at: i * 0.62, type: "triangle" }); d.burst(self, { f: 1250, q: 4, t: 0.045, g: 0.7, at: i * 0.62 }); d.drum(self, 46, 0.4, i * 0.62); } break;
    case "click2": for (const at of [0, 0.17]) { d.burst(here(16), { f: 2100, q: 5, t: 0.035, g: 1.3, at }); d.tone(here(16), { f: 340, f1: 210, t: 0.07, g: 0.6, at, type: "triangle" }); } break;
    case "flutter": { const to = here(24); for (let i = 0; i < 20; i++) d.burst(to, { f: 460 + (i % 2) * 190, q: 2.6, t: 0.035, g: 0.35 + i * 0.03, at: i * 0.043 }); break; }
    case "spotted": for (const [f, at] of [[196, 0], [185, 0.15], [196, 0.3]]) { d.tone(self, { f, t: 0.2, g: 0.34, at, type: "sawtooth" }); d.burst(self, { f: 900, f1: 500, q: 2, t: 0.09, g: 0.5, at }); } break;
    case "hooves": { const to = here(22); for (const at of [0, 0.42, 0.84]) { d.burst(to, { f: 330, f1: 150, q: 1.4, t: 0.32, g: 1.3, at, rise: 0.04 }); d.burst(to, { f: 1700, f1: 900, q: 5, t: 0.26, g: 0.4, at, rise: 0.05 }); } break; }
    // ——— and what it does ———
    case "raked": {
      const a = s?.a.findLast((q) => q.k === "rake"), run = a?.run ?? RAKE.run, to = a ? d.across(side(a.p[0], a.p[1]), side(a.p[2], a.p[3]), run) : self;
      for (let i = 0; i < 17; i++) { d.burst(to, { f: 2100 - (i % 3) * 400, f1: 210, q: 0.5, t: 0.11, g: 0.7, at: (i / 17) * run }); if (i % 2) d.tone(to, { f: 170, f1: 52, t: 0.13, g: 0.5, at: (i / 17) * run }); }
      d.burst(to, { f: 420, f1: 160, q: 0.6, t: run + 0.4, g: 0.6, rise: 0.1 });
      // One of them goes past over the left ear.
      const near = a && inStrip(a, ear.x - SHORE.x, ear.z - SHORE.z, 3.6);
      if (near) { const by = d.across(-0.95, -0.7, 0.4), at = run * 0.5; d.burst(by, { f: 2300, f1: 420, q: 1, t: 0.2, g: 1.2, at, rise: 0.03 }); d.tone(by, { f: 240, f1: 70, t: 0.21, g: 0.4, at }); }
      break;
    }
    case "hooked": report(d, self, 1); d.burst(self, { f: 1500, f1: 190, q: 1.6, t: 0.5, g: 0.6 }); d.burst(here(170), { f: 800, f1: 90, q: 0.5, t: 1.4, g: 1, at: 0.4 }); d.burst(here(170), { f: 2600, f1: 900, q: 1.6, t: 2.6, g: 0.3, at: 0.6, rise: 0.2 }); break;
    case "airburst": boom(d, here(150), { s: 1, far: 40 }); break;
    case "sunfall": { const to = here(34); boom(d, to, { s: 1.2, far: 12, of: "earth" }); break; }
    // ——— the battle over it: every one of these is a long way off, and very large ———
    case "lancecharge": { const hot = d.grit(self, 2); d.tone(hot, { f: 31, f1: 73, t: 2.4, g: 0.5, type: "sawtooth", rise: 2.1 }); d.tone(hot, { f: 33, f1: 77.5, t: 2.4, g: 0.4, type: "sawtooth", rise: 2.1 }); d.burst(self, { f: 140, f1: 760, q: 0.8, t: 2.4, g: 0.9, rise: 2.2 }); break; }
    case "lancefire": boom(d, self, { s: 1.3, far: 40 }); d.tone(d.grit(self, 3), { f: 46, f1: 38, t: 1.7, g: 0.6, type: "sawtooth", rise: 0.02 }); d.burst(d.grit(self, 3), { f: 1400, f1: 500, q: 0.4, t: 1.6, g: 0.8, rise: 0.02, type: "lowpass" }); for (let i = 0; i < 9; i++) d.burst(here(420), { f: 700, f1: 80, q: 0.5, t: 0.8, g: 0.75, at: 0.1 + i * 0.17 }); break;
    case "hullbreak": { const to = here(420); d.tone(self, { f: 66, f1: 18, t: 2.6, g: 1 }); d.burst(to, { f: 1300, f1: 60, q: 0.4, t: 2.2, g: 1.2 }); d.steel(to, 47, 1, 4.5, 7); for (const at of [0.5, 1.2, 2, 2.9]) d.burst(to, { f: 600, f1: 70, q: 0.5, t: 1.1, g: 0.9, at }); d.burst(to, { f: 240, f1: 700, q: 7, t: 3.4, g: 0.7, at: 0.7, rise: 1.4 }); d.rumble(0.5, 3); break; }
    case "wreckfall": { const to = here(420); d.drum(to, 22, 1.4); d.tone(self, { f: 48, f1: 17, t: 3.2, g: 1 }); d.burst(to, { f: 800, f1: 50, q: 0.4, t: 3, g: 1.2 }); d.steel(to, 39, 0.8, 4, 7); d.burst(to, { f: 170, f1: 70, q: 0.6, t: 5, g: 0.7, at: 0.5, rise: 0.7 }); d.rumble(0.7, 4); break; }
    case "broadside": for (let i = 0; i < 9; i++) { d.drum(self, 34 + (i % 3) * 4, 0.42, i * 0.09); d.burst(self, { f: 1100, f1: 90, q: 0.5, t: 0.7, g: 0.36, at: i * 0.09 }); } d.burst(self, { f: 700, f1: 2100, q: 2, t: 1.5, g: 0.35, at: 0.7, rise: 1 }); break;
    case "keepfall": { const to = here(520); d.tone(self, { f: 58, f1: 20, t: 2.6, g: 0.9 }); d.burst(to, { f: 1200, f1: 70, q: 0.4, t: 1.8, g: 1.2 }); for (let i = 0; i < 12; i++) d.burst(to, { f: 200 + Math.random() * 600, f1: 70, q: 1, t: 0.4, g: 0.7, at: 0.9 + i * 0.27 }); d.burst(to, { f: 150, f1: 60, q: 0.6, t: 5, g: 0.8, at: 1, rise: 1.4 }); d.rumble(0.5, 4); break; }
    // ——— stone, and what stands on it ———
    case "chip": { const to = here(26); d.burst(to, { f: 1300, f1: 380, q: 1, t: 0.14, g: 0.9 }); teeth(to, 5, 0.07, 760, 0.3, 0.14); break; }
    case "breakup": { const to = here(40); d.steel(to, 71, 0.7, 2.2, 6); d.burst(to, { f: 560, f1: 100, q: 0.6, t: 1.5, g: 1.2, rise: 0.03 }); for (let i = 0; i < 9; i++) d.burst(to, { f: 300 + Math.random() * 900, q: 2, t: 0.12, g: 0.6 * (1 - i / 11), at: 0.15 + i * 0.09 + Math.random() * 0.05 }); d.burst(to, { f: 3100, f1: 1900, q: 0.7, t: 1.2, g: 0.18, at: 0.4, rise: 0.3 }); break; }
    // ——— machines ———
    case "crabin": teeth(here(24), 12, 0.07, 880, 0.5); break;
    case "latch": { const to = here(20); teeth(to, 6, 0.045, 1300, 0.55); d.steel(to, 330, 0.55, 0.5, 5); break; }
    case "bite": d.steel(here(20), 410, 0.8, 0.8, 5); d.burst(here(20), { f: 3400, f1: 1200, q: 2, t: 0.3, g: 0.6 }); break;
    case "unlatch": d.steel(here(22), 262, 0.7, 1.1, 5); d.burst(here(22), { f: 3600, f1: 900, q: 0.7, t: 0.6, g: 0.4, at: 0.05 }); break;
    case "plate": { const to = here(20); d.tone(to, { f: 520, t: 0.24, g: 0.26, type: "triangle" }); d.tone(to, { f: 771, t: 0.14, g: 0.15, at: 0.008, type: "triangle" }); d.burst(to, { f: 1500, q: 1.2, t: 0.05, g: 0.8 }); break; }
    case "crabdown": { const to = here(24); teeth(to, 7, 0.06, 900, 0.5); d.tone(to, { f: 190, f1: 48, t: 0.7, g: 0.4, type: "sawtooth" }); d.burst(to, { f: 800, f1: 200, q: 1, t: 0.2, g: 0.8, at: 0.42 }); break; }
    case "kitein": d.burst(here(40), { f: 500, f1: 1300, q: 1.3, t: 1.4, g: 0.5, rise: 0.8 }); d.steel(here(40), 610, 0.2, 1.4, 4); break;
    case "hinge": d.burst(here(26), { f: 520, f1: 980, q: 8, t: 0.5, g: 0.9, rise: 0.12 }); d.tone(here(26), { f: 330, t: 0.5, g: 0.1, at: 0.3 }); break;
    case "kitedown": { const to = here(30); d.tone(to, { f: 900, f1: 130, t: 1, g: 0.22, type: "triangle" }); d.burst(to, { f: 1500, f1: 400, q: 1, t: 0.8, g: 0.5 }); d.steel(to, 520, 0.6, 0.8, 5); break; }
    case "ramin": d.drum(here(50), 31, 1); d.drum(here(50), 31, 1, 0.5); d.tone(here(50), { f: 38, f1: 61, t: 1.8, g: 0.5, type: "sawtooth", rise: 0.7 }); break;
    case "charge": { const to = here(34); for (let i = 0; i < 9; i++) d.drum(to, 46 + i * 2, 0.75, i * 0.13); d.tone(to, { f: 52, f1: 118, t: 1.3, g: 0.45, type: "sawtooth", rise: 0.2 }); break; }
    case "slam": { const to = here(40); d.drum(to, 28, 1.3); d.steel(to, 82, 1, 1.9, 7); d.burst(to, { f: 1300, f1: 120, q: 0.5, t: 0.7, g: 1.1 }); d.burst(to, { f: 700, f1: 190, q: 0.6, t: 1.8, g: 0.5, at: 0.2, rise: 0.1 }); break; }
    case "ramdown": { const to = here(40); d.tone(to, { f: 118, f1: 26, t: 1.6, g: 0.5, type: "sawtooth" }); for (const at of [0.62, 1.08]) { d.drum(to, 36, 1, at); d.burst(to, { f: 700, f1: 160, q: 1, t: 0.4, g: 0.9, at }); } break; }
    // ——— the sled ———
    case "grip": d.burst(self, { f: 640, f1: 420, q: 2.4, t: 0.12, g: 0.5 }); d.burst(self, { f: 1900, f1: 700, q: 1, t: 0.22, g: 0.3, at: 0.16, rise: 0.05 }); d.tone(self, { f: 92, f1: 70, t: 0.14, g: 0.3, at: 0.02 }); break;
    case "rub": d.burst(here(20), { f: 820, f1: 1090, q: 9, t: 0.6, g: 0.9, rise: 0.05 }); break;
    case "pawl": { const to = here(26); teeth(to, 5, 0.075, 720, 0.8); d.steel(to, 175, 0.9, 1.1, 6); d.drum(to, 44, 0.8, 0.4); break; }
    case "settle": d.steel(self, 98, 0.9, 1.4, 6); d.drum(self, 34, 1); break;
    case "jam": d.steel(self, 131, 0.8, 0.5, 5); d.burst(self, { f: 420, f1: 900, q: 9, t: 0.9, g: 0.7, rise: 0.2, at: 0.1 }); break;
    // The whole of the tower, struck once from underneath.
    case "seatbell": d.steel(self, 110, 1, 0.8, 6); for (const at of [0.16, 0.3]) d.steel(self, 147, 0.7, 0.5, 5), d.burst(self, { f: 500, q: 3, t: 0.08, g: 0.8, at }); for (const [f, g, t] of [[55, 0.6, 7], [82.6, 0.34, 6], [131, 0.2, 5], [207, 0.12, 4], [331, 0.06, 3]]) d.tone(self, { f, t, g, at: 0.32, rise: 0.02 }); break;
    // ——— the end ———
    case "doorshut": d.steel(here(20), 73, 1, 1.6, 6); d.drum(here(20), 31, 1.1); d.burst(here(20), { f: 300, f1: 120, q: 1, t: 0.7, g: 0.8 }); break;
    case "dooropen": d.burst(here(20), { f: 240, f1: 420, q: 2, t: 1.8, g: 0.8, rise: 0.3 }); d.steel(here(20), 104, 0.6, 1.4, 5); break;
    case "trigger": d.still(1); d.burst(d.speech, { f: 2300, q: 5, t: 0.03, g: 0.6 }); d.tone(d.speech, { f: 720, f1: 610, t: 0.05, g: 0.15, type: "triangle" }); break;
    case "sunbomb": d.still(0); boom(d, self, { s: 2.6, far: 30, of: "stone" }); d.tone(self, { f: 74, f1: 19, t: 2.8, g: 1.25 }); d.burst(self, { f: 1500, f1: 60, q: 0.35, t: 1.5, g: 0.9, rise: 0.02 }); d.burst(self, { f: 130, f1: 40, q: 0.5, t: 5.5, g: 1, at: 0.4, rise: 0.8 }); d.rumble(0.7, 4); break;
    // Two things and not one: the slats against the frame, and then the weather behind it.
    case "pressure": if (!s) return false; d.steel(self, 121, 1, 0.5, 6); teeth(self, 11, 0.05, 1100, 0.6, 0.03); d.burst(self, { f: 420, f1: 2600, q: 0.5, t: 0.9, g: 0.8, rise: 0.12 }); d.burst(self, { f: 95, f1: 42, q: 0.8, t: 3.8, g: 1.1, at: 0.35, rise: 0.4 }); d.rumble(0.6, 2.6); break;
    case "laststreak": d.burst(here(200), { f: 900, f1: 190, q: 2, t: 0.8, g: 0.8 }); d.burst(here(200), { f: 420, f1: 180, q: 5, t: 2.8, g: 0.9, at: 0.3, rise: 0.8 }); d.steel(here(200), 58, 0.8, 3.4, 7); break;
    case "shell": { const to = here(120); d.drum(to, 24, 1.3); d.steel(to, 49, 0.9, 2.8, 7); d.burst(to, { f: 900, f1: 90, q: 0.4, t: 1.8, g: 1.2 }); d.burst(to, { f: 600, f1: 220, q: 0.5, t: 2.2, g: 0.5, at: 0.3, rise: 0.4 }); break; }
    // A knuckle on a wet iron rail, and one on an armoured glove.
    case "railtap": for (const at of [0, 0.3]) { d.steel(here(12), 520, 0.34, 0.5, 4); d.burst(here(12), { f: 2100, q: 4, t: 0.03, g: 0.9, at }); d.tone(here(12), { f: 780, t: 0.3, g: 0.2, at, type: "triangle" }); } break;
    case "platetap": for (const at of [0, 0.3]) { d.burst(here(12), { f: 1300, q: 5, t: 0.035, g: 1, at }); d.tone(here(12), { f: 330, t: 0.1, g: 0.3, at, type: "triangle" }); } break;
    case "twotaps": for (const at of [0, 0.34]) { d.burst(d.speech, { f: 2400, q: 5, t: 0.035, g: 0.8, at }); d.tone(d.speech, { f: 560, t: 0.13, g: 0.24, at, type: "triangle" }); } break;
    // It starts, and it does not finish.
    case "cheer": for (let i = 0; i < 16; i++) { const f = 150 + Math.random() * 210; d.tone(d.speech, { f, f1: f * 1.25, t: 0.5 + Math.random() * 0.5, g: 0.02, at: Math.random() * 0.35, type: "sawtooth", rise: 0.12 }); } d.burst(d.speech, { f: 900, f1: 1300, q: 1.4, t: 1, g: 0.3, rise: 0.3 }); break;
    default: return false;
  }
  return true;
}
/** What each kind of ship is known by, from wherever it is: the air brings it late, and only the thin note of a small one gets here before it. */
export type Call = { k: "cough" | "deck" | "flyby" | "siege" | "pulse" | "heron"; at: V3; p: number };
export function shipSound(d: Desk, c: Call, to: AudioNode, late: number) {
  const r = Math.random();
  switch (c.k) {
    case "deck": case "cough": {
      const g = c.p * (c.k === "deck" ? 0.34 : 0.8);
      for (const [at, w] of [[0, 1], [0.17 + 0.05 * r, 0.6]] as const) { d.burst(to, { f: 168, f1: 88, q: 2.4, t: 0.13, g: 0.9 * g * w, at: late + at }); d.tone(to, { f: 66, f1: 49, t: 0.19, g: 0.5 * g * w, at: late + at }); d.burst(to, { f: 620, q: 3, t: 0.07, g: 0.3 * g * w, at: late + at + 0.02 }); }
      break;
    }
    case "flyby":
      d.burst(to, { f: 520, f1: 900, q: 3, t: 1.05, g: 0.9 * c.p, rise: 0.6 }); d.tone(to, { f: 116, f1: 131, t: 0.95, g: 0.22 * c.p, rise: 0.5, type: "sawtooth" });
      d.burst(to, { f: 1500, f1: 210, q: 0.5, t: 1, g: 1.2 * c.p, at: 0.82, rise: 0.05 }); d.burst(to, { f: 420, f1: 110, q: 0.8, t: 1.5, g: 0.9 * c.p, at: 0.86, rise: 0.08 });
      break;
    case "siege":
      d.drum(to, 27, 1 * c.p, late); d.burst(to, { f: 620, f1: 70, q: 0.45, t: 0.8, g: 0.9 * c.p, at: late }); d.burst(to, { f: 110, f1: 38, q: 0.6, t: 3.6, g: 0.8 * c.p, at: late + 0.12, rise: 0.3 }); d.burst(to, { f: 240, f1: 90, q: 0.8, t: 1.8, g: 0.4 * c.p, at: late + 0.9, rise: 0.4 });
      break;
    case "pulse": d.tone(to, { f: 41, f1: 34, t: 0.95, g: 0.9 * c.p, at: late, rise: 0.12 }); d.tone(to, { f: 123, f1: 104, t: 0.7, g: 0.24 * c.p, at: late, rise: 0.1, type: "triangle" }); d.burst(to, { f: 210, f1: 130, q: 3, t: 0.8, g: 0.5 * c.p, at: late, rise: 0.15 }); break;
    case "heron": for (const [f, g] of [[880, 0.12], [1318.5, 0.06], [1762, 0.03]] as const) d.tone(to, { f, f1: f * 1.004, t: 2.8, g: g * c.p, at: Math.min(0.6, late), rise: 0.9 }); break;
  }
}
/** What it is doing all the time: how loud its breath is, how hard it is turning, and the runners under the sled. */
export class SpireBed {
  private hi = 0;
  private lo = 0;
  private turn = 0;
  read(v: SunView | null, ear: V3, dt: number): { breath: number; groan: number; sled: number; feet: number } {
    const s = v?.spire, p = v?.props;
    if (!s || !p || v.phase !== "play" || v.paused) return { breath: 0, groan: 0, sled: 0, feet: 0 };
    const w = (Math.abs(s.hi - this.hi) + Math.abs(s.lo - this.lo)) / Math.max(0.004, dt), gone = !!p.boom;
    this.hi = s.hi; this.lo = s.lo;
    this.turn += (clamp(w, 0, 2) - this.turn) * (1 - Math.exp(-dt * 5));
    const far = Math.hypot(ear[0] - SHORE.x - SPIRE.x, ear[2] - SHORE.z - SPIRE.z);
    return { breath: gone ? 0 : 1 / (1 + (far / 90) ** 2), groan: gone ? 0 : this.turn, sled: Math.abs(p.sledv ?? 0), feet: s.m.filter((m) => m.k === "crab" && m.s === "walk" && Math.hypot(m.x + SHORE.x - ear[0], m.z + SHORE.z - ear[2]) < 14).length };
  }
}

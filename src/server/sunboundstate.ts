/** SUNBOUND on the server: the game's state and the small helpers every part of it uses. */
import type { Advice, Hints, Lesson } from "../shared/sunboundadvice.ts";
import { NEUTRAL, REST, TUNING as C, clamp, forward, type DodgeKind, type FoeKind, type FoeState, type Q4, type Tune, type RideView, type SledView, type Slash, type SunEvent, type SwingStyle, type V3, type PoseKind } from "../shared/sunbound.ts";
import { BOSS_BAR, campaignOf, emptySave, readSave, type CampaignId, type Save, type Slots } from "../shared/sunboundstory.ts";
import { reading, talk } from "../shared/sunboundscript.ts";
import { FLASK, GEAR, GUN, type ArmId, type GearId, type GunId } from "../shared/sunboundarms.ts";
import type { Reveal } from "../shared/sunboundguide.ts";
import { LEVELS, bladeOf, has, type Level, type SkillId } from "../shared/sunboundwar.ts";
import { ground } from "../shared/sunboundworld.ts";
import { SEATED } from "../shared/sunboundfleet.ts";
import type { Operation } from "../shared/sunboundoperation.ts";
import type { Army } from "./sunboundbattle.ts";
import type { SpireState } from "./sunboundspire.ts";
import type { Wrath } from "./sunboundwrath.ts";

export type Attack = {
  name: string;
  /** Line on the player's screen (radians), or null for a stab. */
  line: number | null;
  wind: number;
  strike: number;
  rest: number;
  damage: number;
  reach: number;
  /** Drains the guard; `raw` can only be dodged. */
  heavy?: boolean;
  raw?: boolean;
  /** Ground covered during the strike (m). */
  lunge?: number;
  /** Follow with this attack (by name) at the given chance. */
  then?: string;
  /** Draw back once without striking, to pull out an early guard. */
  feint?: boolean;
  /** Runs out along the ground this far, all round: be off the floor, or dodging. */
  ring?: number;
  /** A shot from range; a timed guard sends it back. */
  shot?: boolean;
  /** Bosses: the first and last phase that uses it, and how often it is picked. */
  phase?: number;
  until?: number;
  weight?: number;
};
export type Spec = {
  hp: number;
  armour: number;
  poise: number;
  r: number;
  h: number;
  walk: number;
  run: number;
  /** Distance it likes to keep while waiting its turn, and strikes from. */
  ring: number;
  sight: number;
  guards: boolean;
  /** Seconds between its own attacks. */
  tempo: [number, number];
  attacks: Attack[];
};
const H = 0,
  V = Math.PI / 2,
  A = Math.PI / 4,
  B = -Math.PI / 4;
export const SPECS: Record<FoeKind, Spec> = {
  infantry: {
    hp: 52, armour: 0.08, poise: 46, r: 0.34, h: 1.78, walk: 1.5, run: 3.5, ring: 3.6, sight: 34, guards: true, tempo: [1.6, 3],
    attacks: [
      { name: "stab", line: null, wind: 0.72, strike: 0.2, rest: 0.75, damage: 13, reach: 2.7, lunge: 0.9 },
      { name: "sweep", line: H, wind: 0.8, strike: 0.24, rest: 0.8, damage: 15, reach: 2.5, lunge: 0.4 },
      { name: "chop", line: V, wind: 0.85, strike: 0.22, rest: 0.85, damage: 17, reach: 2.4, lunge: 0.5 },
    ],
  },
  duelist: {
    hp: 96, armour: 0.05, poise: 70, r: 0.32, h: 1.8, walk: 1.7, run: 4.2, ring: 3.1, sight: 40, guards: true, tempo: [1.1, 2.2],
    attacks: [
      { name: "cut", line: B, wind: 0.55, strike: 0.18, rest: 0.4, damage: 15, reach: 2.6, lunge: 0.7, then: "back" },
      { name: "back", line: H, wind: 0.38, strike: 0.18, rest: 0.75, damage: 14, reach: 2.6, lunge: 0.5 },
      { name: "fall", line: V, wind: 0.62, strike: 0.18, rest: 0.8, damage: 19, reach: 2.6, lunge: 0.8, feint: true },
      { name: "stab", line: null, wind: 0.5, strike: 0.16, rest: 0.8, damage: 17, reach: 3, lunge: 1.3 },
    ],
  },
  sentinel: {
    hp: 150, armour: 0.3, poise: 120, r: 0.46, h: 2.05, walk: 1.2, run: 2.3, ring: 2.9, sight: 30, guards: false, tempo: [1.8, 3],
    attacks: [
      { name: "hammer", line: V, wind: 1.05, strike: 0.24, rest: 1.1, damage: 27, reach: 2.8, heavy: true, lunge: 0.6 },
      { name: "sweep", line: H, wind: 0.95, strike: 0.28, rest: 1, damage: 22, reach: 2.9, heavy: true, lunge: 0.3 },
    ],
  },
  stalker: {
    hp: 44, armour: 0, poise: 26, r: 0.42, h: 1.05, walk: 2, run: 6.4, ring: 6, sight: 46, guards: false, tempo: [1.2, 2.6],
    attacks: [
      { name: "leap", line: V, wind: 0.62, strike: 0.36, rest: 1, damage: 15, reach: 2, lunge: 5.2 },
      { name: "rake", line: A, wind: 0.5, strike: 0.2, rest: 0.8, damage: 12, reach: 1.9, lunge: 0.6 },
    ],
  },
  guardian: {
    hp: 190, armour: 0.42, poise: 150, r: 0.62, h: 2.7, walk: 1.1, run: 2, ring: 3, sight: 16, guards: false, tempo: [1.8, 2.8],
    attacks: [
      { name: "slam", line: V, wind: 1.15, strike: 0.24, rest: 1.7, damage: 32, reach: 3.3, heavy: true, raw: true, lunge: 0.4 },
      { name: "turn", line: H, wind: 0.95, strike: 0.3, rest: 1.4, damage: 24, reach: 3.3, heavy: true },
    ],
  },
  executioner: {
    hp: 600, armour: 0.12, poise: 150, r: 0.44, h: 2.12, walk: 1.5, run: 3.7, ring: 3.3, sight: 60, guards: true, tempo: [0.9, 1.9],
    attacks: [
      { name: "verdict", line: V, wind: 0.95, strike: 0.2, rest: 1.05, damage: 30, reach: 3.2, heavy: true, lunge: 1.1 },
      { name: "sentence", line: H, wind: 0.8, strike: 0.24, rest: 0.55, damage: 23, reach: 3.2, lunge: 0.7, then: "appeal", weight: 2 },
      { name: "appeal", line: B, wind: 0.42, strike: 0.2, rest: 0.95, damage: 21, reach: 3.1, lunge: 0.7 },
      { name: "stab", line: null, wind: 0.62, strike: 0.18, rest: 0.9, damage: 22, reach: 3.5, lunge: 1.9 },
      { name: "silence", line: H, wind: 1.35, strike: 0.26, rest: 1.35, damage: 42, reach: 3.7, raw: true, heavy: true, lunge: 1.4, phase: 2 },
    ],
  },
  // A tower shield: nothing gets through from the front until it is opened.
  warden: {
    hp: 90, armour: 0.12, poise: 90, r: 0.42, h: 1.86, walk: 1.2, run: 2.6, ring: 2.9, sight: 32, guards: false, tempo: [1.5, 2.6],
    attacks: [
      { name: "shove", line: null, wind: 0.78, strike: 0.22, rest: 1.05, damage: 13, reach: 2.7, lunge: 1.4 },
      { name: "chop", line: V, wind: 0.95, strike: 0.22, rest: 1.15, damage: 19, reach: 2.5, lunge: 0.5 },
    ],
  },
  // A polished door: it sends stored light back where it came from. Glass breaks it.
  mirror: {
    hp: 74, armour: 0.1, poise: 80, r: 0.4, h: 1.84, walk: 1.3, run: 2.8, ring: 2.9, sight: 36, guards: false, tempo: [1.5, 2.7],
    attacks: [
      { name: "shove", line: null, wind: 0.78, strike: 0.22, rest: 1, damage: 12, reach: 2.7, lunge: 1.3 },
      { name: "sweep", line: H, wind: 0.86, strike: 0.24, rest: 1, damage: 16, reach: 2.5, lunge: 0.4 },
    ],
  },
  // Keeps its distance. The line of its shot can be seen, and turned.
  marksman: {
    hp: 40, armour: 0, poise: 30, r: 0.33, h: 1.76, walk: 1.4, run: 3.2, ring: 13, sight: 42, guards: false, tempo: [2.2, 3.8],
    attacks: [{ name: "bolt", line: null, wind: 1.35, strike: 0.16, rest: 1.1, damage: 16, reach: 30, shot: true }],
  },
  nahl: {
    hp: 820, armour: 0.06, poise: 120, r: 0.33, h: 1.78, walk: 2, run: 4.6, ring: 3.1, sight: 60, guards: true, tempo: [0.95, 1.9],
    attacks: [
      { name: "wind", line: H, wind: 0.7, strike: 0.2, rest: 0.7, damage: 19, reach: 2.8, lunge: 0.7, then: "rain" },
      { name: "rain", line: V, wind: 0.46, strike: 0.18, rest: 0.95, damage: 21, reach: 2.8, lunge: 0.6, then: "tide" },
      { name: "tide", line: A, wind: 0.4, strike: 0.18, rest: 1.1, damage: 22, reach: 2.8, lunge: 0.8 },
      { name: "fall", line: V, wind: 0.78, strike: 0.18, rest: 0.9, damage: 24, reach: 2.8, lunge: 0.9, feint: true },
      { name: "sting", line: null, wind: 0.6, strike: 0.16, rest: 0.95, damage: 22, reach: 3.2, lunge: 1.6 },
      { name: "sun", line: H, wind: 1.3, strike: 0.24, rest: 1.35, damage: 34, reach: 3.5, raw: true, heavy: true, lunge: 1.2, phase: 3 },
    ],
  },
  castellan: {
    hp: 170, armour: 0.05, poise: 80, r: 0.33, h: 1.8, walk: 1.05, run: 3.6, ring: 3.1, sight: 30, guards: true, tempo: [1.2, 2.3],
    attacks: [
      { name: "cut", line: B, wind: 0.6, strike: 0.18, rest: 0.45, damage: 16, reach: 2.6, lunge: 0.7, then: "back" },
      { name: "back", line: H, wind: 0.42, strike: 0.18, rest: 0.8, damage: 15, reach: 2.6, lunge: 0.5 },
      { name: "stab", line: null, wind: 0.58, strike: 0.16, rest: 0.9, damage: 18, reach: 3, lunge: 1.3 },
    ],
  },
  marshal: {
    hp: 980, armour: 0.14, poise: 160, r: 0.48, h: 2.2, walk: 1.4, run: 3.3, ring: 3.3, sight: 60, guards: true, tempo: [1.1, 2.1],
    attacks: [
      { name: "gate", line: null, wind: 0.8, strike: 0.22, rest: 1.05, damage: 20, reach: 3, lunge: 1.9, heavy: true, until: 1 },
      { name: "keep", line: V, wind: 0.95, strike: 0.22, rest: 1.15, damage: 26, reach: 3, lunge: 0.7, heavy: true, until: 1 },
      { name: "reap", line: H, wind: 0.82, strike: 0.24, rest: 0.6, damage: 22, reach: 3.4, lunge: 0.7, phase: 2, then: "sow", weight: 2 },
      { name: "sow", line: B, wind: 0.46, strike: 0.2, rest: 0.95, damage: 21, reach: 3.3, lunge: 0.8, phase: 2, then: "toll" },
      { name: "toll", line: V, wind: 0.5, strike: 0.2, rest: 1.2, damage: 24, reach: 3.2, lunge: 0.7, heavy: true, phase: 3 },
      { name: "lance", line: null, wind: 0.66, strike: 0.18, rest: 1, damage: 22, reach: 3.8, lunge: 2.2, phase: 2 },
      { name: "quake", line: V, wind: 1.3, strike: 0.22, rest: 1.5, damage: 30, reach: 5.4, raw: true, heavy: true, ring: 5.4, phase: 2 },
    ],
  },
  // Never fights alone if he can help it, and cheats with his off hand.
  governor: {
    hp: 880, armour: 0.14, poise: 140, r: 0.38, h: 1.92, walk: 1.5, run: 3.8, ring: 3.2, sight: 60, guards: true, tempo: [1, 2],
    attacks: [
      { name: "writ", line: B, wind: 0.62, strike: 0.18, rest: 0.55, damage: 20, reach: 2.9, lunge: 0.8, then: "seal", weight: 2 },
      { name: "seal", line: H, wind: 0.44, strike: 0.18, rest: 0.95, damage: 20, reach: 2.9, lunge: 0.7, then: "tax" },
      { name: "tax", line: V, wind: 0.42, strike: 0.18, rest: 1.1, damage: 23, reach: 2.9, lunge: 0.8, phase: 2 },
      { name: "levy", line: null, wind: 0.62, strike: 0.18, rest: 1, damage: 22, reach: 3.5, lunge: 2 },
      { name: "pistol", line: null, wind: 1.15, strike: 0.16, rest: 1.1, damage: 24, reach: 24, shot: true, phase: 2 },
      { name: "decree", line: H, wind: 1.3, strike: 0.24, rest: 1.4, damage: 34, reach: 3.7, raw: true, heavy: true, lunge: 1.4, phase: 3 },
    ],
  },
  // White hot: a sword does little to him until he has been quenched.
  furnace: {
    hp: 980, armour: 0.2, poise: 210, r: 0.7, h: 2.9, walk: 1.5, run: 2.9, ring: 3.7, sight: 60, guards: false, tempo: [1.2, 2.2],
    attacks: [
      { name: "anvil", line: V, wind: 1.15, strike: 0.24, rest: 1.25, damage: 32, reach: 3.9, heavy: true, lunge: 0.9 },
      { name: "slag", line: H, wind: 1, strike: 0.28, rest: 1.1, damage: 26, reach: 3.9, heavy: true, lunge: 0.6, weight: 2 },
      { name: "ram", line: null, wind: 0.95, strike: 0.26, rest: 1.3, damage: 26, reach: 4.4, heavy: true, lunge: 3 },
      { name: "pour", line: V, wind: 1.4, strike: 0.24, rest: 1.5, damage: 32, reach: 6.2, raw: true, heavy: true, ring: 6.2 },
    ],
  },
  // It learned from you, and answers along the line you last used.
  reflection: {
    hp: 700, armour: 0.03, poise: 110, r: 0.33, h: 1.78, walk: 2, run: 4.6, ring: 3, sight: 60, guards: true, tempo: [0.95, 1.8],
    attacks: [
      { name: "across", line: H, wind: 0.62, strike: 0.18, rest: 0.75, damage: 19, reach: 2.8, lunge: 0.7 },
      { name: "down", line: V, wind: 0.62, strike: 0.18, rest: 0.8, damage: 20, reach: 2.8, lunge: 0.7 },
      { name: "slant", line: A, wind: 0.6, strike: 0.18, rest: 0.75, damage: 19, reach: 2.8, lunge: 0.7 },
      { name: "against", line: B, wind: 0.6, strike: 0.18, rest: 0.75, damage: 19, reach: 2.8, lunge: 0.7 },
      { name: "sting", line: null, wind: 0.56, strike: 0.16, rest: 0.95, damage: 21, reach: 3.2, lunge: 1.6 },
      { name: "sun", line: H, wind: 1.25, strike: 0.24, rest: 1.35, damage: 32, reach: 3.5, raw: true, heavy: true, lunge: 1.2, phase: 2 },
    ],
  },
  // Two of the ring's champions: one who cannot be blocked, one who never stops.
  champion: {
    hp: 330, armour: 0.08, poise: 110, r: 0.38, h: 1.95, walk: 1.7, run: 4, ring: 3.1, sight: 60, guards: true, tempo: [1, 1.9],
    attacks: [
      { name: "ruin", line: H, wind: 1.05, strike: 0.24, rest: 1.15, damage: 28, reach: 3.3, raw: true, heavy: true, lunge: 1.1, until: 1 },
      { name: "fall", line: V, wind: 1.15, strike: 0.24, rest: 1.25, damage: 30, reach: 3.3, raw: true, heavy: true, lunge: 1.2, until: 1 },
      { name: "one", line: B, wind: 0.55, strike: 0.17, rest: 0.4, damage: 15, reach: 2.7, lunge: 0.7, then: "two", phase: 2, weight: 2 },
      { name: "two", line: H, wind: 0.38, strike: 0.17, rest: 0.4, damage: 15, reach: 2.7, lunge: 0.6, then: "three", phase: 2 },
      { name: "three", line: V, wind: 0.4, strike: 0.17, rest: 1.05, damage: 18, reach: 2.7, lunge: 0.7, phase: 2 },
      { name: "stab", line: null, wind: 0.5, strike: 0.16, rest: 0.85, damage: 18, reach: 3.1, lunge: 1.5, phase: 2 },
    ],
  },
  ilsabet: {
    hp: 860, armour: 0.05, poise: 130, r: 0.33, h: 1.76, walk: 1.7, run: 4.2, ring: 3, sight: 60, guards: true, tempo: [1, 2],
    attacks: [
      { name: "first", line: H, wind: 0.68, strike: 0.18, rest: 0.65, damage: 19, reach: 2.8, lunge: 0.7, then: "second", weight: 2 },
      { name: "second", line: V, wind: 0.44, strike: 0.18, rest: 0.9, damage: 21, reach: 2.8, lunge: 0.7, then: "third" },
      { name: "third", line: null, wind: 0.42, strike: 0.16, rest: 1.05, damage: 21, reach: 3.2, lunge: 1.4, phase: 2 },
      { name: "patience", line: V, wind: 0.8, strike: 0.18, rest: 0.9, damage: 24, reach: 2.8, lunge: 0.9, feint: true, weight: 2 },
      { name: "slant", line: B, wind: 0.6, strike: 0.18, rest: 0.8, damage: 20, reach: 2.8, lunge: 0.7 },
      { name: "hollow", line: H, wind: 1.3, strike: 0.24, rest: 1.35, damage: 33, reach: 3.5, raw: true, heavy: true, lunge: 1.2, phase: 3 },
    ],
  },
  sovereign: {
    hp: 1180, armour: 0.15, poise: 170, r: 0.42, h: 2.15, walk: 1.5, run: 3.9, ring: 3.3, sight: 80, guards: true, tempo: [0.95, 1.9],
    attacks: [
      { name: "crown", line: V, wind: 0.85, strike: 0.2, rest: 1, damage: 26, reach: 3.2, lunge: 1, heavy: true },
      { name: "orbit", line: H, wind: 0.74, strike: 0.2, rest: 0.55, damage: 21, reach: 3.2, lunge: 0.7, then: "return", weight: 2 },
      { name: "return", line: A, wind: 0.44, strike: 0.18, rest: 0.9, damage: 21, reach: 3.2, lunge: 0.8, then: "zenith" },
      { name: "zenith", line: V, wind: 0.42, strike: 0.18, rest: 1.15, damage: 23, reach: 3.2, lunge: 0.8, phase: 3 },
      { name: "ray", line: null, wind: 0.62, strike: 0.18, rest: 1, damage: 23, reach: 3.7, lunge: 2.1 },
      { name: "eclipse", line: H, wind: 1.3, strike: 0.24, rest: 1.4, damage: 36, reach: 3.8, raw: true, heavy: true, lunge: 1.4, phase: 2 },
      { name: "gravity", line: V, wind: 1.35, strike: 0.22, rest: 1.5, damage: 32, reach: 6, raw: true, heavy: true, ring: 6, phase: 3 },
    ],
  },
  // A long ceremonial shield and deliberate thrusts; then the shield comes apart into two blades.
  valech: {
    hp: 620, armour: 0.1, poise: 130, r: 0.36, h: 1.9, walk: 1.5, run: 3.9, ring: 3.2, sight: 60, guards: true, tempo: [1, 2],
    attacks: [
      { name: "measure", line: null, wind: 0.82, strike: 0.2, rest: 1, damage: 18, reach: 3.3, lunge: 1.8, until: 1, weight: 2 },
      { name: "kerb", line: V, wind: 0.95, strike: 0.22, rest: 1.15, damage: 22, reach: 2.8, lunge: 0.7, heavy: true, until: 1 },
      { name: "left", line: B, wind: 0.6, strike: 0.18, rest: 0.45, damage: 17, reach: 2.8, lunge: 0.8, then: "right", phase: 2, weight: 2 },
      { name: "right", line: A, wind: 0.42, strike: 0.18, rest: 0.85, damage: 17, reach: 2.8, lunge: 0.7, phase: 2, then: "both" },
      { name: "both", line: H, wind: 0.5, strike: 0.2, rest: 1.15, damage: 21, reach: 2.9, lunge: 0.9, phase: 3 },
      { name: "cross", line: H, wind: 1.3, strike: 0.24, rest: 1.35, damage: 31, reach: 3.5, raw: true, heavy: true, lunge: 1.5, phase: 2 },
    ],
  },
  ally: {
    hp: 90, armour: 0.05, poise: 60, r: 0.33, h: 1.78, walk: 1.7, run: 4.1, ring: 2.3, sight: 60, guards: false, tempo: [1.5, 2.9],
    attacks: [
      { name: "chop", line: V, wind: 0.6, strike: 0.2, rest: 0.6, damage: 9, reach: 2.6, lunge: 0.4 },
      { name: "sweep", line: H, wind: 0.6, strike: 0.2, rest: 0.6, damage: 9, reach: 2.6, lunge: 0.4 },
      { name: "stab", line: null, wind: 0.55, strike: 0.18, rest: 0.6, damage: 10, reach: 2.8, lunge: 0.6 },
    ],
  },
  dummy: { hp: 1e9, armour: 0, poise: 1e9, r: 0.36, h: 1.8, walk: 0, run: 0, ring: 3, sight: 0, guards: true, tempo: [9, 9], attacks: [] },
  partner: {
    hp: 1e9, armour: 0, poise: 60, r: 0.33, h: 1.8, walk: 1.3, run: 2.4, ring: 2.5, sight: 12, guards: false, tempo: [1.5, 2.3],
    attacks: [
      { name: "sweep", line: H, wind: 1, strike: 0.22, rest: 0.8, damage: 0, reach: 2.7, lunge: 0.4, until: 1 },
      { name: "chop", line: V, wind: 1, strike: 0.22, rest: 0.8, damage: 0, reach: 2.7, lunge: 0.4, until: 1 },
      { name: "slant", line: A, wind: 0.95, strike: 0.22, rest: 0.8, damage: 0, reach: 2.7, lunge: 0.4, until: 1 },
      { name: "stab", line: null, wind: 0.9, strike: 0.2, rest: 0.8, damage: 0, reach: 2.9, lunge: 0.6, until: 1 },
      // The lesson about dodging.
      { name: "press", line: H, wind: 1.35, strike: 0.24, rest: 1, damage: 0, reach: 3, lunge: 0.6, raw: true, phase: 2 },
    ],
  },
};
/** Bosses change at these shares of their health. Words are theirs; the last entry never ends one. */
export const BOSSES: Partial<Record<FoeKind, { at: number[]; say: string[] }>> = {
  executioner: { at: BOSS_BAR.executioner.at, say: ["HARROW VEIL: Then I will write it again. Slower."] },
  nahl: { at: BOSS_BAR.nahl.at, say: ["NAHL SEFANE: Good. Now fight me where I live.", "NAHL SEFANE: Once more. Everything, this time."] },
  marshal: { at: BOSS_BAR.marshal.at, say: ["MARSHAL ORUNE: Take the shield, then. It was slowing me down.", "MARSHAL ORUNE: To me! Whoever still stands!"] },
  governor: { at: BOSS_BAR.governor.at, say: ["GOVERNOR VASHKAR: Enough manners.", "GOVERNOR VASHKAR: Guards! …Guards?"] },
  furnace: { at: BOSS_BAR.furnace.at, say: ["THE FURNACE KING: COLD. YOU BRING ME COLD."] },
  reflection: { at: BOSS_BAR.reflection.at, say: ["THE OTHER REN: You lived. Say what that cost. Say it."] },
  champion: { at: [], say: [] },
  ilsabet: { at: BOSS_BAR.ilsabet.at, say: ["ILSABET ORRIN: Better. You always rushed the third cut.", "ILSABET ORRIN: I locked the doors, Ren. Do not go easy on me."] },
  valech: { at: BOSS_BAR.valech.at, say: ["", ""] },
  sovereign: { at: BOSS_BAR.sovereign.at, say: ["THE SOVEREIGN: Five worlds stand still because I hold them. Feel it.", "THE SOVEREIGN: Then let it all fall, and see what you have freed."] },
};
/** They give up rather than die: what happens to them is somebody's decision. */
export const YIELDS: ReadonlySet<FoeKind> = new Set<FoeKind>(["nahl", "governor", "ilsabet", "reflection", "valech"]);
export type Foe = {
  id: number;
  k: FoeKind;
  x: number;
  y: number;
  z: number;
  vy: number;
  h: number;
  s: FoeState;
  a: number;
  /** Length of the current state (s), when it has one. */
  span: number;
  hp: number;
  poise: number;
  g: number | null;
  guardAt: number;
  atk: Attack | null;
  /** This strike has already been resolved against the player. */
  done: boolean;
  feinted: boolean;
  next: number;
  seen: boolean;
  /** How much it has noticed (0..1) before it knows. */
  notice: number;
  look: { x: number; z: number } | null;
  route: [number, number][];
  leg: number;
  side: number;
  /** Held up by a corner: for how long, until when they step round it, and to which side. */
  jam?: number;
  round?: number;
  past?: number;
  aside?: [number, number];
  tries?: number;
  /** Standing until then: the crowd in front leaves no room. */
  wait?: number;
  v: number | null;
  vAt: number;
  phase: number;
  /** Lines the player has cut it with lately (duelists learn). */
  lines: number[];
  tag: string;
  /** The ally this one is fighting, or 0 for the player. Allies: the foe they are after. */
  mark: number;
  /** Cracks in the mirror it carries. */
  chips: number;
  /** Extra time it needs to find its feet, after swinging at someone who was no longer there. */
  reel: number;
  /** Against several players (bosses): what each seat has done to it lately, how often each has been its target, when it may next use a blow meant for a crowd, a ward and who has struck it, and whether it has stopped holding back. */
  grudge: number[];
  turns: number[];
  crowdAt: number;
  ward: number;
  wardBy: { seat: number; at: number }[];
  rage: boolean;
  /** When it was beaten (0: not yet), and how it ended: the line, and who. */
  last: number;
  fin: [number, number, number] | null;
  finBy: number;
  /** Which of the two thousand this is, when it is one of them; -1 when it isn't. */
  man: number;
  /** Where it was these last few moments (time, x, y, z, over and over), so a shot is judged by what the shooter saw. */
  was: number[];
  /** The seat of the player it has its eye on, and since when. Only matters with friends. */
  prey: number;
  preyAt: number;
  fromX: number;
  fromZ: number;
};
export type Swing = Slash & {
  t: number;
  dur: number;
  hit: Set<number | string>;
  charged: number;
  style: SwingStyle;
  quick: boolean;
  tired: boolean;
  repeat: number;
  stopped: boolean;
};
export type Control = {
  seq: number;
  last: number;
  seen: number;
  window: number;
  count: number;
  btn: number[] | null;
  look: [number, number] | null;
  ack: [number, number];
  slash: number;
  mv: [number, number];
  sprint: boolean;
  guard: boolean;
  still: boolean;
  hold: boolean;
  lob: boolean;
  ease: boolean;
  go: boolean;
  arm: number;
  q: Q4 | null;
  off: V3;
  ready: boolean;
  hz: number;
  tip: number;
  lag: number;
};
export const newControl = (): Control => ({
  seq: -1, last: 0, seen: 0, window: 0, count: 0, btn: null, look: null, ack: [0, 0], slash: 0, mv: [0, 0], sprint: false, guard: false, still: false, hold: false, lob: false, ease: false, go: false, arm: 0, q: null, off: [0, 0, 0], ready: false, hz: 0, tip: 0, lag: 0,
});
/** Everything one player carries besides the sword. Rules in sunboundguns.ts. */
export type Kit = {
  arm: ArmId;
  /** Asked for by its own key, taken on the next tick. */
  want: ArmId | null;
  /** Seconds until the thing just taken in hand is ready. */
  swap: number;
  mags: Record<GunId, number>;
  /** How far the Long Noon's next shot has come, and the holstered Sandglass's. */
  charge: number;
  trickle: number;
  /** Refilling the Sandglass by hand: 0 not, else 0..1. */
  load: number;
  /** Game times: last shot, last pull of the trigger, last dry click. */
  fired: number;
  trig: number;
  dry: number;
  bloom: number;
  aim: number;
  /** Whether guard was down on the last tick: a fresh press near a falling blow raises the sword. */
  braced: boolean;
  /** Where a phone points from the middle of the view, where it is heading, the grip it is measured from, and its last reading. */
  off: [number, number];
  to: [number, number];
  base: Q4 | null;
  raw: [number, number] | null;
  gear: GearId;
  stock: Record<GearId, number>;
  more: Record<GearId, number>;
  sips: number;
  /** The twin gun: how hot, and whether it is breathing. */
  heat: number;
  vent: boolean;
  /** Seconds of the sip still to go. */
  drink: number;
  /** How far behind the world the player's picture is (s). */
  back: number;
};
export const newKit = (): Kit => ({
  arm: "blade", want: null, swap: 0, mags: { glass: GUN.glass.mag, noon: GUN.noon.mag, helion: GUN.helion.mag }, heat: 0, vent: false, charge: 0, trickle: 0, load: 0, fired: -9, trig: -9, dry: -9, bloom: 0, aim: 0, braced: false,
  off: [0, 0], to: [0, 0], base: null, raw: null, gear: "sink", stock: { sink: GEAR.sink.most, mirage: GEAR.mirage.most }, more: { sink: 0, mirage: 0 }, sips: FLASK.sips, drink: 0, back: 0,
});
/** The tower's light in the Field of Mirrors. Rules in sunboundlight.ts. */
export type Beam = {
  /** The burning spot, and where it is heading. */
  x: number;
  z: number;
  to: [number, number];
  mode: "dark" | "prowl" | "hunt" | "linger" | "wince" | "shut" | "open" | "burn";
  t: number;
  /** How bright it burns, and how far the eye is open (0..1). */
  on: number;
  open: number;
  /** Seconds it has had someone in view, lenses broken, chips in this one, seconds its light has been thrown back, and whose. */
  seen: number;
  lens: number;
  chips: number;
  back: number;
  prey: number;
};
export type Mode = "walk" | "fall" | "ride" | "sled" | "still";
/** What is being said to one player, and (the leader's) what is being taught and how far the world has slowed for it. */
export type Coach = { tip: Advice | null; n: number; /** Taught once and missed. */ tries: number; teach: { seat: number; l: Lesson; t: number } | null; slow: number; rest: number };
export type Sun = {
  /** Everyone playing, the leader first. Alone, it holds just the one. */
  party: Sun[];
  /** Whether a friend with the code may join. */
  open: boolean;
  seat: number;
  id: string;
  name: string;
  /** Seconds since this one fell while others still stood; 0 is up. */
  down: number;
  /** When this one's screen last took a picture, and whether it has stopped. */
  viewed: number;
  away: boolean;
  phase: "menu" | "play" | "dead" | "done";
  paused: boolean;
  lost: boolean;
  time: number;
  mission: string;
  stage: string;
  st: number;
  mode: Mode;
  /** Seconds this run has taken, and deaths in it. */
  run: number;
  deaths: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  floor: boolean;
  fallFrom: number;
  bq: Q4;
  tune: Tune;
  /** The mission about to start, while pages get ready, and the one this player's page is ready for. */
  soon: string;
  ready: string;
  bp: V3;
  base: Q4;
  hp: number;
  /** Heat from the tower's light: at 1 it hurts. And whether the tower could see this one just now. */
  burn: number;
  lit: boolean;
  sta: number;
  staAt: number;
  hurtAt: number;
  focus: number;
  guard: boolean;
  guardAt: number;
  guardLine: number | null;
  drawn: boolean;
  pose: { k: PoseKind; t: number; at: number } | null;
  iai: number;
  /** The last asking for a pose that was answered. */
  poseAsk: number;
  /** Finish a beaten boss without waiting for the cut. */
  auto: boolean;
  armed: boolean;
  swing: Swing | null;
  swingAt: number;
  /** When the blade is ready for its next cut, and a cut asked for a moment before that. */
  readyAt: number;
  early: { s: Slash; now: number } | null;
  /** Lines and times of recent cuts, newest last. */
  cuts: { line: number | null; t: number }[];
  dodge: { t: number; x: number; z: number; k: DodgeKind; safe: number; speed: number; dur: number; /** Where it began, and whether it has already been a perfect one. */ fx: number; fz: number; clean: boolean } | null;
  /** When the button was pressed (-9 when it wasn't), when the next may start, how much is left of the moment after a perfect one, and until when its counter lasts. */
  dodgeAsk: number;
  dodgeAt: number;
  evade: number;
  counter: number;
  /** Help with dodging: 0 none, 1 a little, 2 a lot. */
  assist: 0 | 1 | 2;
  /** How much is said about the best move, and what is being said (sunboundadvice.ts). */
  hints: Hints;
  coach: Coach;
  stun: number;
  lock: number;
  /** How far the view has been turned from whoever is locked, and when last. */
  aside: number;
  lookedAt: number;
  stop: number;
  slow: number;
  ab: number;
  cool: number[];
  foes: Foe[];
  allies: Foe[];
  kit: Kit;
  /** Ground a Sinkstone has loosened, doubles made of heat, and things in the air. */
  pools: { id: number; x: number; y: number; z: number; t: number }[];
  mirages: { id: number; x: number; y: number; z: number; h: number; t: number; hits: number; seat: number }[];
  stones: { id: number; k: GearId; eye: V3; yaw: number; pitch: number; t: number; p: V3; h: number; seat: number }[];
  beam: Beam | null;
  /** The two thousand, while they are on the field, and what this run remembers of the assault. */
  army: Army | null;
  /** Stormspire, while it stands. */
  spire: SpireState | null;
  /** What it does to the landing before it comes across. */
  wrath: Wrath | null;
  op: Operation | null;
  /** Marked ground about to go up. */
  blasts: { id: number; x: number; y: number; z: number; r: number; t: number; done: boolean }[];
  tokenAt: number;
  level: Level;
  /** Until when a parry's opening lasts (Returning Edge). */
  riposte: number;
  /** Night work: enemies see less, walking with the sword sheathed is quiet. */
  hush: boolean;
  /** Bosses stay inside this circle. */
  arena: { x: number; z: number; r: number } | null;
  choice: { id: string; q: string; a: string; an: string; b: string; bn: string; on: -1 | 0 | 1; sworn: boolean; /** When the last pick was made, and how hard that cut was. */ at: number; p: number; /** When a side was last asked for, whether it counted or not. */ asked: number } | null;
  props: Record<string, number>;
  goal: { t: string; x: number; z: number; n?: string } | null;
  prompt: { x: number; y: number; z: number; t: string; act: "interact" | "slash" | "hold" | "" } | null;
  fade: number;
  bars: number;
  sub: string;
  subUntil: number;
  /** Echo and one-off lines waiting to be shown. */
  queue: { t: number; s: string }[];
  line: number;
  card: string[] | null;
  cardUntil: number;
  events: SunEvent[];
  eventId: number;
  worm: V3[] | null;
  trail: V3[];
  ride: (RideView & { vOff: number; vS: number; next: number; boltAt: number; boltLane: number; beats: number; miss: number; warn: number }) | null;
  sled: (SledView & { vx: number; vz: number; vy: number; y: number; storm: number }) | null;
  cinema: boolean;
  hand: 1 | -1;
  lastDir: string;
  lastKeys: number;
  phone: Control;
  tv: Control;
  phoneSeen: boolean;
  press: Record<string, number>;
  pick: number;
  save: Save;
  /** This player's save in each campaign. `save` is always one of the two. */
  slots: Slots;
  seed: number;
  foeId: number;
  tod: number;
  stepFoot: number;
  buzz: { id: number; k: string; t?: string } | null;
  saves: number;
  /** A look at the place is wanted before this mission begins; the one playing; how many there have been. */
  show: boolean;
  /** The same for Reenacted's, by name. */
  cues: string[];
  reveal: (Reveal & { push: number; free: boolean; rush: boolean; /** The world goes on while it is shown, and nobody can be hurt. */ live?: boolean }) | null;
  reveals: number;
  /** The stage whose opening has been shown: it doesn't come up out of the dark a second time. */
  opened: string;
};
/** What a page sends of its campaigns: both slots, or one save alone. */
export function readSlots(raw: unknown): Slots {
  const o = raw && typeof raw === "object" && "slots" in raw ? (raw as { slots: unknown }).slots : null,
    out: Slots = { original: emptySave(), reenacted: emptySave("reenacted") };
  for (const r of o && typeof o === "object" ? [(o as Slots).original, (o as Slots).reenacted] : [raw]) {
    if (!r) continue;
    const s = readSave(r);
    out[campaignOf(s)] = s;
  }
  return out;
}
/** Put a save in its own slot and play from it. */
export function useSave(g: Sun, s: Save) {
  g.slots[campaignOf(s)] = s;
  g.save = s;
}
/** Everybody plays the leader's campaign, each from their own slot of it. */
export function sameCampaign(g: Sun) {
  const c = campaignOf(leadOf(g).save);
  for (const p of g.party) if (campaignOf(p.save) !== c) (p.save = p.slots[c]), p.saves++;
}
export function newSun(save: unknown, seed: number, c?: CampaignId): Sun {
  const slots = readSlots(save),
    // Alone, whichever slot was sent; a friend starts in the leader's.
    first = c ?? (save && typeof save === "object" && !("slots" in save) ? campaignOf(readSave(save)) : "original");
  const g: Sun = {
    party: [], open: false, seat: 0, id: "ren", name: "Ren", down: 0, viewed: 0, away: false,
    phase: "menu", paused: false, lost: false, time: 0, mission: "", stage: "", st: 0, mode: "still", run: 0, deaths: 0,
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, floor: true, fallFrom: 0,
    tune: { n: 0, by: "", sens: 1.15, smooth: 1, slash: 1, buzz: 1, again: 0 }, soon: "", ready: "",
    bq: NEUTRAL, bp: [...REST], base: NEUTRAL, hp: C.health, burn: 0, lit: false, sta: C.stamina, staAt: -9, hurtAt: -9, focus: 0,
    hints: 1, coach: { tip: null, n: 0, tries: 0, teach: null, slow: 0, rest: 0 },
    guard: false, guardAt: -9, guardLine: null, pose: null, iai: 0, poseAsk: 0, auto: false, drawn: true, armed: true, swing: null, swingAt: -9, readyAt: -9, early: null, cuts: [], dodge: null, dodgeAsk: -9, dodgeAt: -9, evade: 0, counter: -9, assist: 1, stun: 0,
    lock: 0, aside: 0, lookedAt: -9, stop: 0, slow: 0, ab: 0, cool: [0, 0, 0], foes: [], allies: [], kit: newKit(), pools: [], mirages: [], stones: [], beam: null, army: null, spire: null, wrath: null, op: null, blasts: [], tokenAt: 0, level: "warrior", riposte: -9, hush: false, arena: null, choice: null, props: {}, goal: null, prompt: null,
    fade: 0, bars: 0, sub: "", subUntil: 0, queue: [], line: 0, card: null, cardUntil: 0, events: [], eventId: 0,
    worm: null, trail: [], ride: null, sled: null, cinema: false, hand: 1, lastDir: "", lastKeys: -99,
    phone: newControl(), tv: newControl(), phoneSeen: false, press: {}, pick: 0, save: slots[first], slots, seed: seed >>> 0, foeId: 0, tod: 0.4, stepFoot: 0, buzz: null, saves: 0, show: false, cues: [], reveal: null, reveals: 0, opened: "",
  };
  g.party.push(g);
  return g;
}
/**
 * What belongs to one player. Everything else (enemies, the mission, the weather) is the world's,
 * and a friend's object reads and writes the leader's copy of it. So every rule written for one
 * player works on any of them, and playing alone is exactly what it was.
 */
const OWN: ReadonlySet<keyof Sun> = new Set<keyof Sun>([
  "tune", "ready", "seat", "id", "name", "down", "viewed", "away", "x", "y", "z", "vx", "vy", "vz", "yaw", "pitch", "floor", "fallFrom", "bq", "bp", "base", "hp", "burn", "lit", "sta", "staAt", "hurtAt", "focus", "guard", "guardAt", "guardLine",
  "drawn", "pose", "iai", "poseAsk", "auto", "swing", "swingAt", "readyAt", "early", "cuts", "dodge", "dodgeAsk", "dodgeAt", "evade", "counter", "assist", "hints", "coach", "stun", "lock", "aside", "lookedAt", "stop", "slow", "ab", "cool", "riposte", "prompt", "sled", "cinema", "hand", "lastDir", "lastKeys", "phone", "tv", "phoneSeen", "press", "pick", "save", "slots", "stepFoot", "buzz", "saves", "kit",
]);
export function newFriend(lead: Sun, id: string, name: string, save: unknown): Sun {
  const g = newSun(save, 0, campaignOf(lead.save));
  for (const k of Object.keys(g) as (keyof Sun)[])
    if (!OWN.has(k)) Object.defineProperty(g, k, { enumerable: true, get: () => lead[k], set: (v) => void ((lead as Record<string, unknown>)[k] = v) });
  g.id = id;
  g.name = name;
  g.seat = [1, 2, 3].find((n) => !lead.party.some((p) => p.seat === n)) ?? 3;
  lead.party.push(g);
  return g;
}
export const leadOf = (g: Sun) => g.party[0];
export const together = (g: Sun) => g.party.length > 1;
/** Up, and at their screen. */
export const standing = (g: Sun) => g.party.filter((p) => !p.down && !p.away);
/** The one closest to a place, of those still up; the leader when nobody is. */
export function nearest(g: Sun, x: number, z: number) {
  if (!together(g)) return g;
  return standing(g).reduce<Sun | null>((b, p) => (!b || Math.hypot(p.x - x, p.z - z) < Math.hypot(b.x - x, b.z - z) ? p : b), null) ?? leadOf(g);
}
/** Things felt by one player only. The rest of the party sees and hears them from where they are. */
const PERSONAL: ReadonlySet<string> = new Set(["swing", "hit", "block", "parry", "clash", "guard", "hurt", "break", "dodge", "refuse", "evade", "warn", "ability", "step", "ready", "charge", "sheathe", "draw", "tired", "land", "boost", "shot", "fire", "struck", "empty", "load", "swap", "throw", "sip"]);
export function random(g: Sun) {
  g.seed = (Math.imul(g.seed, 1664525) + 1013904223) >>> 0;
  return g.seed / 4294967296;
}
/** What a phone in the hand feels. */
const FELT: ReadonlySet<string> = new Set(["dodge", "refuse", "evade", "warn", "hit", "parry", "clash", "guard", "hurt", "break", "impact", "cut", "anchor", "drum", "gate", "draw", "alarm", "banner", "swear", "lesson", "fire", "empty", "load", "swap", "throw", "sip", "struck"]);
export function event(g: Sun, k: SunEvent["k"], at: V3 | null = null, p = 1, t?: string) {
  const [x, y, z] = at ?? [g.x, g.y + 1.2, g.z];
  const r = (v: number) => Math.round(v * 100) / 100;
  const mine = together(g) && (PERSONAL.has(k) || (!!g.sled && k !== "quake"));
  g.events.push({ id: ++g.eventId, k, x: r(x), y: r(y), z: r(z), p: r(p), ...(t ? { t } : {}), at: r(g.time), ...(mine ? { w: g.seat } : {}) });
  // Enough history for a slow poll or a late packet, no more.
  while (g.events.length > 24 * Math.min(2, g.party.length) || (g.events.length && g.events[0].at < g.time - 1)) g.events.shift();
  if (FELT.has(k)) for (const p of mine ? [g] : g.party) p.buzz = { id: g.eventId, k, ...(t && (k === "refuse" || k === "warn") ? { t } : {}) };
}
export function say(g: Sun, s: string, hold = 0) {
  g.sub = s;
  g.subUntil = g.time + (hold ? hold * 1.25 : 2.7 + s.length * 0.07);
}
/** People talking: each line once the one before it has been read, and none over another. */
export function converse(g: Sun, id: string, delay = 0) {
  let t = Math.max(g.time + delay, g.sub ? g.subUntil : 0, ...g.queue.map((q) => q.t + reading(q.s) + 0.4));
  for (const s of talk(id, g.save)) {
    g.queue.push({ t, s });
    t += reading(s) + 0.6;
  }
}
/** Nobody is speaking, and nobody is about to. */
export const quiet = (g: Sun) => !g.sub && !g.queue.length;
export function showCard(g: Sun, lines: string[], seconds = 5.5) {
  g.card = lines;
  // Long enough to be read twice.
  g.cardUntil = g.time + seconds * 1.5;
}
export const eyeOf = (g: Sun): V3 => [g.x, g.y + (g.mode === "ride" ? 1.42 : g.mode === "still" && g.props.seat ? SEATED : C.eye), g.z];
export const midOf = (f: Foe): V3 => [f.x, f.y + SPECS[f.k].h * 0.62, f.z];
export const gapTo = (g: Sun, f: { x: number; z: number }) => Math.hypot(f.x - g.x, f.z - g.z);
/** How squarely a spot is being faced: 1 dead ahead. */
export const forwardish = (g: Sun, p: { x: number; z: number }) => Math.cos(Math.atan2(p.x - g.x, g.z - p.z) - g.yaw);
export const foeAlive = (f: Foe) => f.s !== "dead";
export const levelOf = (g: Sun) => LEVELS[g.level];
export const skilled = (g: Sun, id: SkillId) => has(g.save, id);
export const sword = (g: Sun) => bladeOf(g.save.blade);
export function spawn(g: Sun, k: FoeKind, x: number, z: number, o: Partial<Foe> = {}): Foe {
  const s = SPECS[k];
  const f: Foe = {
    id: ++g.foeId, k, x, y: ground(x, z, (o.y ?? 1e4)), z, vy: 0, h: 0, s: "patrol", a: 0, span: 0, hp: s.hp, poise: 0, g: null, guardAt: 0, atk: null, done: false,
    feinted: false, next: g.time + 1 + random(g), seen: false, notice: 0, look: null, route: [], leg: 0, side: random(g) < 0.5 ? -1 : 1, v: null, vAt: -9, phase: 1, lines: [], tag: "", mark: 0, chips: 0, reel: 0, man: -1, grudge: [], turns: [], crowdAt: g.time + 6, ward: 0, wardBy: [], rage: false, last: 0, fin: null, finBy: -1, was: [], prey: 0, preyAt: -9, fromX: x, fromZ: z, ...o,
  };
  // Word of an example made travels ahead of you.
  if (g.save.picks?.garrison === "fear" && (k === "infantry" || k === "warden" || k === "marksman")) f.poise = s.poise * 0.25;
  f.y = ground(x, z, o.y ?? 1e4);
  (k === "ally" ? g.allies : g.foes).push(f);
  return f;
}
/** A door carried in front of the body: nothing gets past it from there until it is opened. */
export const shielded = (f: Foe) => f.k === "warden" || ((f.k === "marshal" || f.k === "mirror" || f.k === "valech") && f.phase === 1);
/** Take a press if there is one. */
export function pressed(g: Sun, b: string) {
  if (!g.press[b]) return false;
  g.press[b]--;
  return true;
}
export function facing(g: Sun, x: number, z: number) {
  const f = forward(g.yaw),
    d = Math.hypot(x - g.x, z - g.z) || 1;
  return (f[0] * (x - g.x) + f[2] * (z - g.z)) / d;
}
/** Phone in charge of the blade: connected, set up, and the keyboard hasn't just been used. */
export const phoneLive = (g: Sun, now = Date.now()) => g.phone.ready && now - g.phone.seen < C.timeout;
export const byPhone = (g: Sun, now = Date.now()) => phoneLive(g, now) && g.time - g.lastKeys > 2.5;
export const clamp01 = (v: number) => clamp(v, 0, 1);

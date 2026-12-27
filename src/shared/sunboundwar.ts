/**
 * SUNBOUND: the war and what the player carries through it. Difficulty, skills, blades, factions
 * and who holds which part of Veyra. Tables and small pure functions only; the server applies them.
 */
import { CAMPAIGN, type Save } from "./sunboundstory.ts";

// ——— difficulty ———
export type Level = "story" | "warrior" | "master";
export type LevelDef = { name: string; note: string; /** Damage taken. */ hurt: number; /** Parry and clash windows. */ parry: number; /** Length of enemy wind-ups. */ wind: number; /** Time enemies leave between attacks. */ tempo: number; /** Extra enemies allowed to attack at once. */ tokens: number };
export const LEVELS: Record<Level, LevelDef> = {
  story: { name: "Story", note: "Blows hurt half as much, tells are longer, parries forgive more.", hurt: 0.5, parry: 1.5, wind: 1.2, tempo: 1.35, tokens: 0 },
  warrior: { name: "Warrior", note: "The way it was meant to be played.", hurt: 1, parry: 1, wind: 1, tempo: 1, tokens: 0 },
  master: { name: "Master", note: "Quicker enemies, less mercy. The rules stay the same.", hurt: 1.45, parry: 0.8, wind: 0.88, tempo: 0.75, tokens: 1 },
};
export const isLevel = (v: unknown): v is Level => typeof v === "string" && Object.hasOwn(LEVELS, v);

// ——— skills: each one changes how the sword is used, never replaces using it ———
export const SKILLS = [
  { id: "riposte", name: "Returning Edge", note: "The first cut after a parry lands half again as hard." },
  { id: "breath", name: "Long Breath", note: "Stamina comes back a quarter faster." },
  { id: "sandstep", name: "Sand Step", note: "Dodges cost less and keep you safe a little longer." },
  { id: "stillness", name: "Second Sun", note: "Light gathers a third faster when you stand still." },
  { id: "mending", name: "Hollow Heart", note: "Every parry gives back a little health." },
  { id: "unseen", name: "No Footprints", note: "You are heard and seen from half as far." },
  { id: "steady", name: "Stone Wrist", note: "Breath comes back almost as fast behind a raised guard." },
  { id: "harvest", name: "No Breath Wasted", note: "Every enemy you put down gives some of your stamina back." },
] as const;
export type SkillId = (typeof SKILLS)[number]["id"];
export const isSkill = (v: unknown): v is SkillId => SKILLS.some((s) => s.id === v);

// ——— blades: rewards with a trade, so none is simply better ———
export type BladeDef = { id: string; name: string; note: string; damage: number; poise: number; cost: number; gap: number; unseen: number; /** Mission that gives it, or null for the first. */ from: string | null };
export const BLADES: BladeDef[] = [
  { id: "star", name: "Mourning Star", note: "Your order's sword. Balanced.", damage: 1, poise: 1, cost: 1, gap: 1, unseen: 1, from: null },
  { id: "dusk", name: "Dusk Fang", note: "Light and quick. Cruel to the unsuspecting, weak against armour.", damage: 0.88, poise: 0.8, cost: 0.75, gap: 0.8, unseen: 1.35, from: "shadow" },
  { id: "breaker", name: "Sunbreaker", note: "Heavy. Breaks guards and bearing, and your breath with them.", damage: 1.06, poise: 1.4, cost: 1.35, gap: 1.25, unseen: 1, from: "banners" },
  { id: "ember", name: "Twin Ember", note: "Forged in the King's last fire. Bites deep, and does not forgive a wasted swing.", damage: 1.14, poise: 0.9, cost: 1.25, gap: 1, unseen: 1, from: "furnace" },
  { id: "moon", name: "Hollow Moon", note: "Almost weightless. Easy on the breath, light on armour, silent from behind.", damage: 0.94, poise: 0.85, cost: 0.65, gap: 0.92, unseen: 1.2, from: "moon" },
  { id: "edge", name: "The Sovereign's Edge", note: "It opens any guard. It is tiring to be that certain.", damage: 1.1, poise: 1.25, cost: 1.3, gap: 1.12, unseen: 0.85, from: "sovereign" },
];
export const bladeOf = (id: string | undefined) => BLADES.find((b) => b.id === id) ?? BLADES[0];
export const ownsBlade = (s: Save, id: string) => {
  const b = BLADES.find((q) => q.id === id);
  return !!b && (!b.from || !!s.done[b.from]);
};

// ——— choices, and what they change ———
/** Every choice in the game: which answers it takes. Left is cut left, right is cut right. */
export const CHOICES = {
  oath: ["return", "claim"],
  water: ["thalari", "caravan"],
  garrison: ["mercy", "fear"],
  governor: ["trial", "blade"],
  names: ["keep", "release"],
  teacher: ["spare", "end"],
  crown: ["break", "take"],
  people: ["free", "bind"],
} as const;
/** Asked only in Reenacted: who holds the evidence, and who gets the hour. */
export const MORE_CHOICES = {
  witness: ["public", "sealed"],
  market: ["crews", "ren"],
} as const;
export type ChoiceId = keyof typeof CHOICES | keyof typeof MORE_CHOICES;
export type FactionId = "thalari" | "caravan" | "throne";
export const FACTIONS: Record<FactionId, { name: string; line: string }> = {
  thalari: { name: "Thalari", line: "The desert people, who read the sand." },
  caravan: { name: "Iron Caravan", line: "Haulers, smugglers and honest thieves." },
  throne: { name: "Meridian Throne", line: "Order, by way of Helion." },
};
/** Standing, -2 to 3 or so, worked out from what was done; never stored, so it can't drift. */
export function standing(s: Save): Record<FactionId, number> {
  const p = s.picks ?? {},
    out = { thalari: 0, caravan: 0, throne: 0 };
  if (s.done.horizon) out.caravan++;
  if (s.done.back) out.thalari++;
  if (p.oath === "return") out.thalari++;
  if (p.oath === "claim") out.thalari--;
  if (p.water === "thalari") out.thalari++;
  if (p.water === "caravan") out.caravan++;
  if (p.garrison === "mercy") out.throne++;
  if (p.garrison === "fear") out.throne--;
  if (s.done.caravan) out.caravan++;
  if (p.governor === "trial") out.thalari++;
  if (p.governor === "blade") out.throne--;
  if (p.teacher === "spare") out.throne++;
  return out;
}
/** Skill points: one for each of the nineteen missions finished, and one more for taking the ring by right. The six that only Reenacted has give none. */
export const marksEarned = (s: Save) => CAMPAIGN.filter((m) => s.done[m.id]).length + (s.picks?.oath === "claim" ? 1 : 0);
export const marksLeft = (s: Save) => Math.max(0, Math.min(SKILLS.length, marksEarned(s)) - (s.skills?.length ?? 0));
export const has = (s: Save, id: SkillId) => !!s.skills?.includes(id);

// ——— Veyra: who holds what ———
export type Region = { id: string; name: string; note: string; x: number; z: number; /** Finishing this mission takes it from the Throne; null means it can't be taken yet. */ by: string | null };
export const REGIONS: Region[] = [
  { id: "south", name: "Southern Sand Ocean", note: "Where the Pale Heron fell.", x: 30, z: -330, by: "ashes" },
  { id: "road", name: "The Caravan Road", note: "Every litre and every letter on Veyra goes by it.", x: 2000, z: 900, by: "horizon" },
  { id: "ring", name: "Thalari Stones", note: "Older than the Throne. Older than the well.", x: -2100, z: 760, by: "master" },
  { id: "toll", name: "Dray's Toll", note: "The Throne's hand on the water.", x: 2350, z: -620, by: "shadow" },
  { id: "flats", name: "The Field of Mirrors", note: "A road, until they lit it.", x: 1100, z: -420, by: "mirrors" },
  { id: "deep", name: "The Deep Sand", note: "Nobody holds it. It lets some people pass.", x: -2300, z: -1500, by: "back" },
  { id: "gate", name: "Sael Gate", note: "The line before the city.", x: -4692, z: -2480, by: "banners" },
  { id: "karn", name: "Karn Obol", note: "Governor Vashkar's black fortress.", x: 1500, z: -2300, by: "siege" },
  { id: "city", name: "Sael Ombra", note: "Forty thousand people under one roof of ships.", x: -6300, z: -2500, by: "sleeping" },
];
export type Holder = "throne" | "free";
export const holderOf = (s: Save, r: Region): Holder => (r.by && s.done[r.by] ? "free" : "throne");
export const freed = (s: Save) => REGIONS.filter((r) => holderOf(s, r) === "free").length;
/** The five worlds, and the mission that takes you to each. */
export const WORLDS = [
  { id: "veyra", name: "Veyra", line: "Desert. Two suns, one well-kept lie.", by: "ashes" },
  { id: "korvath", name: "Korvath", line: "Furnaces that never go out.", by: "furnace" },
  { id: "nahara", name: "Nahara", line: "A sea with cities under it.", by: "tide" },
  { id: "ishara", name: "Ishara", line: "Forest, mist and forgotten names.", by: "garden" },
  { id: "aurelion", name: "Aurelion", line: "The golden capital.", by: "descent" },
] as const;

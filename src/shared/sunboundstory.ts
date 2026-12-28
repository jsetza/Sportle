/** SUNBOUND: missions, stages, spoken lines and saves. Words and order only; no simulation. */
import { readLessons } from "./sunboundadvice.ts";
import { BLADES, CHOICES, MORE_CHOICES, isSkill, marksEarned, ownsBlade, type ChoiceId, type SkillId } from "./sunboundwar.ts";
import { readOperation, type Operation } from "./sunboundoperation.ts";
/** Two ways through the same war. A save without a name is the first one's. */
export type CampaignId = "original" | "reenacted";
export const isCampaign = (v: unknown): v is CampaignId => v === "original" || v === "reenacted";
export const CAMPAIGNS: Record<CampaignId, { name: string; title: string; line: string }> = {
  original: { name: "Original", title: "The Shattered Dominion", line: "Survive the fall of the Pale Heron. Find Mourning Star." },
  reenacted: { name: "Reenacted", title: "The Hundred-Ship War", line: "Break through the storm. Land the army. Take Orris." },
};
export type StageDef = { id: string; goal: string; /** Dying or continuing comes back to here. */ cp?: boolean };
/** What a mission mostly asks of you, shown on the war map. */
export type MissionDef = { id: string; act: string; name: string; line: string; kind: string; place: string[]; after: string | null; stages: StageDef[] };
export const MISSIONS: MissionDef[] = [
  {
    id: "ashes",
    act: "ACT I · EXILE",
    name: "From the Ashes",
    line: "Fall. Wake. Find the blade. Learn who was sent to make sure.",
    kind: "Survival and a duel",
    place: ["VEYRA", "THE SOUTHERN SAND OCEAN", "17 DAYS AFTER THE FALL OF THE ORDER"],
    after: null,
    stages: [
      { id: "fall", goal: "Brace for impact", cp: true },
      { id: "wake", goal: "Take Mourning Star" },
      { id: "blade", goal: "Match your grip" },
      { id: "cut", goal: "Cut your way out", cp: true },
      { id: "supplies", goal: "Collect the four supplies", cp: true },
      { id: "patrol", goal: "Survive the landing party", cp: true },
      { id: "cross", goal: "Reach the ruined temple", cp: true },
      { id: "boss", goal: "Defeat Harrow Veil", cp: true },
      { id: "swallow", goal: "Stay on the temple stone" },
    ],
  },
  {
    id: "horizon",
    act: "ACT I · EXILE",
    name: "The Moving Horizon",
    line: "Medicine for a cut-off well. A Drift Sled. A storm that does not care.",
    kind: "A race",
    place: ["VEYRA", "THE CARAVAN ROAD", "21 DAYS AFTER THE FALL OF THE ORDER"],
    after: "ashes",
    stages: [
      { id: "mount", goal: "Mount the medicine sled", cp: true },
      { id: "run", goal: "Steer between the lamps", cp: true },
      { id: "arrive", goal: "Give Seli the medicine" },
    ],
  },
  {
    id: "master",
    act: "ACT I · EXILE",
    name: "A Blade Without a Master",
    line: "The Thalari have heard of you. They would like to know if it is true.",
    kind: "Exploration, a duel, an oath",
    place: ["VEYRA", "THE THALARI STONES", "33 DAYS AFTER THE FALL OF THE ORDER"],
    after: "horizon",
    stages: [
      { id: "stones", goal: "Cut along each carved line", cp: true },
      { id: "circle", goal: "Enter Nahl's ring", cp: true },
      { id: "nahl", goal: "Defeat Nahl with the blade", cp: true },
      { id: "oath", goal: "Return Nahl's blade or claim the ring", cp: true },
    ],
  },
  {
    id: "shadow",
    act: "ACT I · EXILE",
    name: "The Governor's Shadow",
    line: "One tollhouse, one castellan, one signature. Go in quietly.",
    kind: "Stealth, a rescue, an assassination",
    place: ["VEYRA", "DRAY'S TOLL", "47 DAYS AFTER THE FALL OF THE ORDER"],
    after: "master",
    stages: [
      { id: "watch", goal: "Slip through the broken east wall", cp: true },
      { id: "cells", goal: "Cut the three sets of chains", cp: true },
      { id: "mark", goal: "Defeat Castellan Dray", cp: true },
      { id: "ledger", goal: "Read the signed order", cp: true },
      { id: "out", goal: "Leave the compound", cp: true },
    ],
  },
  {
    id: "mirrors",
    act: "ACT II · UPRISING",
    name: "The Field of Mirrors",
    line: "A tower that burns whatever crosses the road by day. Its glass was stolen from your order.",
    kind: "Marksmanship, shade to shade, a giant eye",
    place: ["VEYRA", "THE FIELD OF MIRRORS", "55 DAYS AFTER THE FALL OF THE ORDER"],
    after: "shadow",
    stages: [
      { id: "ridge", goal: "Eliminate the four lookouts", cp: true },
      { id: "glare", goal: "Cut the three mirror ropes", cp: true },
      { id: "eye", goal: "Hit the open eye three times", cp: true },
      { id: "dusk", goal: "Watch the road reopen" },
    ],
  },
  {
    id: "back",
    act: "ACT II · UPRISING",
    name: "The Back of a God",
    line: "No army crosses the deep sand. So do not cross it as an army.",
    kind: "Taming and riding the Sahrakai",
    place: ["VEYRA", "THE DEEP SAND", "63 DAYS AFTER THE FALL OF THE ORDER"],
    after: "shadow",
    stages: [
      { id: "prepare", goal: "Set the pulse drum on the stone", cp: true },
      { id: "call", goal: "Strike the drum as each ring closes", cp: true },
      { id: "sprint", goal: "Sprint to the standing stone", cp: true },
      { id: "board", goal: "Set both anchors", cp: true },
      { id: "rocks", goal: "Steer through the black fins", cp: true },
      { id: "ravine", goal: "Cross the narrow sand bridge", cp: true },
      { id: "storm", goal: "Lean against the wind", cp: true },
      { id: "guns", goal: "Guard when the gunship flashes", cp: true },
      { id: "crest", goal: "Ride over the last dune", cp: true },
      { id: "arrive", goal: "Let the Sahrakai go" },
    ],
  },
  {
    id: "banners",
    act: "ACT II · UPRISING",
    name: "The Three Banners",
    line: "It carries you now. Land behind their line, and take the gate before the city.",
    kind: "A ride to battle, allies, a warlord",
    place: ["VEYRA", "SAEL GATE", "71 DAYS AFTER THE FALL OF THE ORDER"],
    after: "back",
    stages: [
      { id: "saddle", goal: "Ride through the Throne's line", cp: true },
      { id: "first", goal: "Raise the first banner", cp: true },
      { id: "second", goal: "Raise the second banner", cp: true },
      { id: "third", goal: "Raise the third banner", cp: true },
      { id: "marshal", goal: "Defeat Marshal Orune", cp: true },
      { id: "garrison", goal: "Release the soldiers or make an example of them", cp: true },
    ],
  },
  {
    id: "tempest",
    act: "ACT II · UPRISING",
    name: "Into the Black Storm",
    line: "The storm between you and the city never moves. Somebody built it.",
    kind: "Shelter to shelter, a machine to unmake",
    place: ["VEYRA","THE BLACK STORM","78 DAYS AFTER THE FALL OF THE ORDER"],
    after: "banners",
    stages: [
      { id: "shelter", goal: "Cross to the first mast between blows", cp: true },
      { id: "masts", goal: "Cut the three mast stays", cp: true },
      { id: "hollow", goal: "Cut the storm's heart", cp: true },
      { id: "clearing", goal: "Look toward the city" },
    ],
  },
  {
    id: "sleeping",
    act: "ACT II · UPRISING",
    name: "Beneath the Sleeping City",
    line: "Forty thousand people are thirsty over a full cistern. Go in under them.",
    kind: "Stealth in the dark, three valves",
    place: ["VEYRA","THE CISTERNS OF SAEL OMBRA","84 DAYS AFTER THE FALL OF THE ORDER"],
    after: "tempest",
    stages: [
      { id: "descend", goal: "Enter the lower cistern", cp: true },
      { id: "valves", goal: "Open the three valves", cp: true },
      { id: "captain", goal: "Defeat the watch captain", cp: true },
      { id: "stair", goal: "Climb the exit stair" },
    ],
  },
  {
    id: "caravan",
    act: "ACT II · UPRISING",
    name: "The Iron Caravan",
    line: "One hauler, nine wells of water, one road. Everybody wants it stopped.",
    kind: "Walk with the hauler and keep it alive",
    place: ["VEYRA","THE LONG ROAD NORTH","91 DAYS AFTER THE FALL OF THE ORDER"],
    after: "sleeping",
    stages: [
      { id: "depart", goal: "Meet the driver at the hauler", cp: true },
      { id: "haul", goal: "Walk beside the hauler", cp: true },
      { id: "stuck", goal: "Stay close while they mend the axle", cp: true },
      { id: "home", goal: "Escort the hauler into Spindle Row", cp: true },
    ],
  },
  {
    id: "siege",
    act: "ACT II · UPRISING",
    name: "The Siege of Veyra",
    line: "Karn Obol has never been taken. It has never been asked by everyone at once.",
    kind: "A siege, a governor, a verdict",
    place: ["VEYRA","KARN OBOL","98 DAYS AFTER THE FALL OF THE ORDER"],
    after: "caravan",
    stages: [
      { id: "field", goal: "Reach the gate approach", cp: true },
      { id: "winches", goal: "Cut both gate chains", cp: true },
      { id: "yard", goal: "Hold the yard", cp: true },
      { id: "vashkar", goal: "Defeat Governor Vashkar", cp: true },
      { id: "verdict", goal: "Send Vashkar to the wells or end it here", cp: true },
    ],
  },
  {
    id: "fleet",
    act: "ACT II · UPRISING",
    name: "The First Fleet",
    line: "Helion's answer is already in the air. It will be over the city by morning.",
    kind: "Boarding a flagship against the clock",
    place: ["THE SKY OVER VEYRA","THE FLAGSHIP MERIDIAN DAWN","99 DAYS AFTER THE FALL OF THE ORDER"],
    after: "siege",
    stages: [
      { id: "boarding", goal: "Take the forward deck", cp: true },
      { id: "engines", goal: "Cut the three engine cores", cp: true },
      { id: "bridge", goal: "Take the bridge", cp: true },
      { id: "helm", goal: "Turn the flagship away from the city" },
    ],
  },
  {
    id: "furnace",
    act: "ACT III · FIVE WORLDS",
    name: "The Furnace King",
    line: "The Throne's blades come from one forge. Its master has not put down his hammer in sixty years.",
    kind: "A forge, great hammers, a burning giant",
    place: ["KORVATH","THE CHOIR OF ASH","112 DAYS AFTER THE FALL OF THE ORDER"],
    after: "fleet",
    stages: [
      { id: "hammers", goal: "Cross beneath the hammers", cp: true },
      { id: "bellows", goal: "Cut the four bellows", cp: true },
      { id: "king", goal: "Quench and defeat the Furnace King", cp: true },
      { id: "choir", goal: "Watch the forge cool" },
    ],
  },
  {
    id: "tide",
    act: "ACT III · FIVE WORLDS",
    name: "A Kingdom Beneath Water",
    line: "The Throne drowned a city and kept its hand on the drain.",
    kind: "Rising water, three bells",
    place: ["NAHARA","THE DROWNED TERRACES","126 DAYS AFTER THE FALL OF THE ORDER"],
    after: "furnace",
    stages: [
      { id: "landing", goal: "Climb to the high terrace", cp: true },
      { id: "bells", goal: "Ring the drowned bells", cp: true },
      { id: "sanctum", goal: "Take the sanctum", cp: true },
      { id: "surface", goal: "Turn the sluice wheel" },
    ],
  },
  {
    id: "garden",
    act: "ACT III · FIVE WORLDS",
    name: "The Garden of Forgotten Names",
    line: "The Order buried its dead here. Someone has been waiting among them.",
    kind: "A lantern, five names, yourself",
    place: ["ISHARA","THE GARDEN OF FORGOTTEN NAMES","140 DAYS AFTER THE FALL OF THE ORDER"],
    after: "tide",
    stages: [
      { id: "path", goal: "Stay beside the lantern", cp: true },
      { id: "names", goal: "Trace the five carvings in the order they were lost", cp: true },
      { id: "self", goal: "Face the Other Ren", cp: true },
      { id: "lanterns", goal: "Carry the names or release the lanterns", cp: true },
    ],
  },
  {
    id: "blades",
    act: "ACT III · FIVE WORLDS",
    name: "A Thousand Blades",
    line: "Win the ring and the ring's fighters are yours. The last of them taught you.",
    kind: "Five bouts, one old teacher",
    place: ["KORVATH","THE THOUSAND PITS","151 DAYS AFTER THE FALL OF THE ORDER"],
    after: "garden",
    stages: [
      { id: "pair", goal: "Defeat both duelists", cp: true },
      { id: "shields", goal: "Flank or open the three shield guards", cp: true },
      { id: "ruin", goal: "Dodge Brannoc's blows, then counter", cp: true },
      { id: "closing", goal: "Defeat Isk before the ring closes", cp: true },
      { id: "teacher", goal: "Defeat Ilsabet Orrin", cp: true },
      { id: "debt", goal: "Spare Ilsabet or end her life", cp: true },
    ],
  },
  {
    id: "moon",
    act: "ACT III · FIVE WORLDS",
    name: "The Broken Moon",
    line: "One old beacon can speak to every world. It is on a moon that came apart.",
    kind: "Long leaps, low weight, a message",
    place: ["ABOVE VEYRA","THE BROKEN MOON","163 DAYS AFTER THE FALL OF THE ORDER"],
    after: "blades",
    stages: [
      { id: "drift", goal: "Cross the shards to the hub", cp: true },
      { id: "relays", goal: "Cut the three relays", cp: true },
      { id: "beacon", goal: "Stay by the beacon", cp: true },
      { id: "answer", goal: "Listen to the four replies" },
    ],
  },
  {
    id: "descent",
    act: "ACT IV · THE HOLLOW SUN",
    name: "The Golden Descent",
    line: "Five worlds answered. Now somebody has to open the door.",
    kind: "A dive, then the palace steps",
    place: ["AURELION","THE GOLDEN CAPITAL","170 DAYS AFTER THE FALL OF THE ORDER"],
    after: "moon",
    stages: [
      { id: "dive", goal: "Fly between the lamps", cp: true },
      { id: "steps", goal: "Take the palace steps", cp: true },
      { id: "threshold", goal: "Reach the open palace door" },
    ],
  },
  {
    id: "sovereign",
    act: "ACT IV · THE HOLLOW SUN",
    name: "The Last Sovereign",
    line: "Three doors, locked from the outside. You know whose hand that was.",
    kind: "The last duel, and what comes after",
    place: ["AURELION","THE MERIDIAN THRONE","170 DAYS AFTER THE FALL OF THE ORDER"],
    after: "descent",
    stages: [
      { id: "seals", goal: "Cut the three seals", cp: true },
      { id: "throne", goal: "Defeat the Sovereign", cp: true },
      { id: "crown", goal: "Break the throne or take it", cp: true },
      { id: "people", goal: "Let the worlds choose or ask them to follow", cp: true },
      { id: "dawn", goal: "Look out through the doors" },
    ],
  },
  {
    id: "lessons",
    act: "TRAINING GROUNDS",
    name: "First Lessons",
    line: "Seven short lessons, sword in hand. About three minutes.",
    kind: "Learning",
    place: ["VEYRA", "THE HOLLOW RING", "A MEMORY OF BEING TAUGHT"],
    after: null,
    stages: [
      { id: "walk", goal: "Walk through both lights", cp: true },
      { id: "across", goal: "Land one left cut and one right cut", cp: true },
      { id: "along", goal: "Match the bar", cp: true },
      { id: "guard", goal: "Block two blows", cp: true },
      { id: "parry", goal: "Raise guard just before impact", cp: true },
      { id: "dodge", goal: "Dodge two unblockable attacks", cp: true },
      { id: "still", goal: "Gather light, then hit the post", cp: true },
    ],
  },
  {
    id: "training",
    act: "TRAINING GROUNDS",
    name: "The Hollow Ring",
    line: "Cuts, guards, parries and disciplines. Nothing here can kill you.",
    kind: "Practice",
    place: ["VEYRA", "THE HOLLOW RING", "A MEMORY"],
    after: null,
    stages: [{ id: "ring", goal: "Practise freely", cp: true }],
  },
];
/** Names over the long bars. The marks on them are where each changes how they fight. */
export const BOSS_BAR: Record<string, { name: string; at: number[] }> = {
  executioner: { name: "Harrow Veil", at: [0.5] },
  nahl: { name: "Nahl Sefane", at: [0.66, 0.33] },
  marshal: { name: "Marshal Orune", at: [0.66, 0.33] },
  castellan: { name: "Castellan Dray", at: [] },
  governor: { name: "Oren Vashkar", at: [0.66, 0.33] },
  furnace: { name: "The Furnace King", at: [0.5] },
  reflection: { name: "The Other Ren", at: [0.5] },
  champion: { name: "The Ring's Champion", at: [] },
  ilsabet: { name: "Ilsabet Orrin", at: [0.66, 0.33] },
  sovereign: { name: "The Sovereign", at: [0.66, 0.33] },
  valech: { name: "Edrin Valech", at: [0.66, 0.33] },
};
/** Only in Reenacted: three before the fall, and three after the throne. The first three are one operation, flown, landed and fought without a screen between. */
export const OPENING: MissionDef[] = [
  {
    id: "r_drop",
    act: "PROLOGUE · THE HUNDRED-SHIP WAR",
    name: "A Hundred Going In",
    line: "A hundred ships, one storm. Yours is the seventh in.",
    kind: "A gun, a dive and a landing",
    place: ["ORRIS", "THE CROSSING", "16 DAYS AFTER THE FALL OF THE ORDER"],
    after: null,
    stages: [
      { id: "contact", goal: "Shoot the incoming shard", cp: true },
      { id: "screen", goal: "Drive off the two interceptors", cp: true },
      { id: "breach", goal: "Break the orbital lock", cp: true },
      { id: "storm", goal: "Keep Seven in the descent lane", cp: true },
      { id: "guns", goal: "Silence the two harbour guns", cp: true },
      { id: "land", goal: "Lock your harness", cp: true },
      { id: "exit", goal: "Cut both hatch catches", cp: true },
    ],
  },
  {
    id: "r_shore",
    act: "PROLOGUE · THE HUNDRED-SHIP WAR",
    name: "The Black Shore",
    line: "It came up out of the ground behind the port. Bring it down.",
    kind: "A charge, a port, and Stormspire",
    place: ["ORRIS", "BREAKWATER PORT", "16 DAYS AFTER THE FALL OF THE ORDER"],
    after: "r_drop",
    stages: [
      { id: "beach", goal: "Get off the beach: reach the customs wall", cp: true },
      { id: "wall", goal: "Break the shield line", cp: true },
      { id: "port", goal: "Take the fleet yard and the cliff battery", cp: true },
      { id: "return", goal: "Hold the rail for the bomb", cp: true },
      { id: "spirewake", goal: "Reach the blue arch", cp: true },
      { id: "spirebase", goal: "Break the two clamps", cp: true },
      { id: "spirepush", goal: "Push the bomb under the tower", cp: true },
      { id: "spirelock", goal: "Lock the bomb into the cradle", cp: true },
      { id: "spirerun", goal: "Get behind the blast doors", cp: true },
      { id: "spirefall", goal: "Trigger the sun bomb", cp: true },
    ],
  },
  {
    id: "r_crown",
    act: "PROLOGUE · THE HUNDRED-SHIP WAR",
    name: "Take the Sky Throne",
    line: "The capital is climbing out of reach. Get on.",
    kind: "A boarding, a duel, a surrender",
    place: ["HIGH ORRIS", "OVER THE CRATER", "THE NIGHT OF DAY 16"],
    after: "r_shore",
    stages: [
      { id: "climb", goal: "Clear the boarding lane", cp: true },
      { id: "bridge", goal: "Cross the bridge", cp: true },
      { id: "square", goal: "Raise the command seal at the Hall of Tides", cp: true },
      { id: "marshal", goal: "Defeat Marshal Valech", cp: true },
      { id: "claim", goal: "Plant the fleet seal", cp: true },
      { id: "record", goal: "Broadcast the true record or seal it", cp: true },
      { id: "passage", goal: "Board the Pale Heron", cp: true },
    ],
  },
];
export const AFTER: MissionDef[] = [
  {
    id: "r_market",
    act: "AFTER THE THRONE",
    name: "The Tomorrow Market",
    line: "They sell what you will decide tomorrow. You have not decided yet.",
    kind: "Three slips, a queue, two dials",
    place: ["AURELION", "THE TOMORROW MARKET", "FORTY DAYS AFTER THE THRONE"],
    after: "sovereign",
    stages: [
      { id: "paper", goal: "Hold the three slips to the light", cp: true },
      { id: "queue", goal: "Open a way for the water cart", cp: true },
      { id: "audit", goal: "Compare the meter with the slip", cp: true },
      { id: "hour", goal: "Give up the hour or use it", cp: true },
    ],
  },
  {
    id: "r_return",
    act: "AFTER THE THRONE",
    name: "A Voice With No Lungs",
    line: "Eska's voice is asking you to bring the ship in. There is nobody in the cabin.",
    kind: "Long leaps, a tow, three questions",
    place: ["ABOVE VEYRA", "THE REPAIR DOCK", "THE DARK SIDE"],
    after: "r_market",
    stages: [
      { id: "cross", goal: "Cross the three platforms", cp: true },
      { id: "tow", goal: "Balance the courier's tow", cp: true },
      { id: "test", goal: "Ask the voice two questions", cp: true },
      { id: "refuse", goal: "Take away its authority to command", cp: true },
    ],
  },
  {
    id: "r_line",
    act: "AFTER THE THRONE",
    name: "The Occupation",
    line: "A year ago you took this port. They would like it back.",
    kind: "A walk back, a tower, a vote, a landing",
    place: ["ORRIS", "BREAKWATER PORT", "A YEAR AFTER THE LANDING"],
    after: "r_return",
    stages: [
      { id: "inspect", goal: "Walk the old charge back to the beach", cp: true },
      { id: "cutoff", goal: "Turn off the old invitation", cp: true },
      { id: "vote", goal: "Hear the six councils", cp: true },
      { id: "descent", goal: "Guide the ships home", cp: true },
      { id: "after", goal: "Walk out to the arch" },
    ],
  },
];
/** Every mission there is, in either campaign, and the two places for practice. */
export const ALL_MISSIONS: MissionDef[] = [...OPENING, ...MISSIONS, ...AFTER];
const BY_ID = new Map(ALL_MISSIONS.map((m) => [m.id, m]));
export const missionOf = (id: string) => BY_ID.get(id);
export const stageOf = (m: string, s: string) => missionOf(m)?.stages.find((x) => x.id === s);
/** The checkpoint a stage falls back to: itself, or the nearest one before it. */
export function checkpointFor(m: string, s: string) {
  const list = missionOf(m)?.stages ?? [];
  let k = list.findIndex((x) => x.id === s);
  while (k > 0 && !list[k].cp) k--;
  return list[Math.max(0, k)]?.id ?? s;
}
/** The original nineteen, which both campaigns share. */
export const CAMPAIGN = MISSIONS.filter((m) => m.id !== "training" && m.id !== "lessons");
const ROUTES: Record<CampaignId, MissionDef[]> = { original: CAMPAIGN, reenacted: [...OPENING, ...CAMPAIGN, ...AFTER] };
/** A campaign's missions in order. */
/** Reenacted: what follows straight on, with no screen between. */
export const FLOWS: Readonly<Record<string, string>> = { r_drop: "r_shore", r_shore: "r_crown", r_crown: "ashes" };
export const routeOf = (c: CampaignId | undefined) => ROUTES[c ?? "original"];
export const campaignOf = (s: Pick<Save, "c">): CampaignId => s.c ?? "original";
/** What has to be finished before a mission, on this campaign's road. */
export const afterOf = (c: CampaignId | undefined, id: string) => (c === "reenacted" && id === "ashes" ? "r_crown" : (missionOf(id)?.after ?? null));

export type Save = {
  v: 1;
  /** Which campaign it belongs to. Left out for the original, so a save from before there were two is one of its. */
  c?: "reenacted";
  /** Finished missions: best time (s) and deaths in that run. */
  done: Record<string, { t: number; d: number }>;
  at: { m: string; s: string; t: number; d: number; /** The assault on Orris as it stood here. */ o?: Operation } | null;
  echoes: string[];
  /** Answers given with the blade. */
  picks?: Partial<Record<ChoiceId, string>>;
  skills?: SkillId[];
  /** What became of the assault on Orris: kept once the planet is taken, whatever is played again afterwards. */
  war?: Operation;
  /** Blade in hand, when it isn't the first one. */
  blade?: string;
  /** First Lessons finished. */
  taught?: boolean;
  /** Which dangers the world has already slowed for (sunboundadvice.ts). */
  tips?: number;
  /** Test aid the player can switch on: every mission open. */
  all?: boolean;
};
export const emptySave = (c?: CampaignId): Save => ({ v: 1, ...(c === "reenacted" ? { c } : {}), done: {}, at: null, echoes: [] });
const count = (v: unknown, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(0, v)) : 0);
/** Two saves of a player, one for each campaign. Neither is ever written over the other. */
export type Slots = Record<CampaignId, Save>;
/** The save for one campaign: something that belongs to the other one is not it. */
export function readSlot(raw: unknown, c: CampaignId): Save {
  const s = readSave(raw);
  return campaignOf(s) === c ? s : emptySave(c);
}
/** Reenacted's first opening was another story. Whoever finished some of it has finished as much of this one, and begins again at a door that is always open. */
const WAS: Readonly<Record<string, [string, string]>> = { r_lift: ["r_drop", "contact"], r_quay: ["r_shore", "beach"], r_witness: ["r_crown", "climb"] };
function renamed(s: Record<string, unknown>) {
  const done = s.done && typeof s.done === "object" ? { ...(s.done as Record<string, unknown>) } : s.done, at = s.at as Save["at"];
  if (done) for (const k of Object.keys(WAS)) if (Object.hasOwn(done as object, k)) (done as Record<string, unknown>)[WAS[k][0]] ??= (done as Record<string, unknown>)[k];
  return { ...s, done, at: at && typeof at === "object" && Object.hasOwn(WAS, String(at.m)) ? { ...at, m: WAS[at.m][0], s: WAS[at.m][1] } : at } as Record<string, unknown>;
}
/** A save from the browser, checked piece by piece: anything unknown is dropped. */
export function readSave(raw: unknown): Save {
  let out = emptySave();
  let a: unknown = raw;
  if (typeof raw === "string") {
    if (raw.length > 4000) return out;
    try {
      a = JSON.parse(raw);
    } catch {
      return out;
    }
  }
  if (!a || typeof a !== "object" || (a as Save).v !== 1) return out;
  const s = (a as Save).c === "reenacted" ? renamed(a as Record<string, unknown>) : (a as Record<string, unknown>);
  // A campaign this version doesn't know is not the original.
  if (s.c !== undefined && !isCampaign(s.c)) return out;
  const c: CampaignId = s.c ?? "original",
    route = routeOf(c);
  out = emptySave(c);
  if (s.done && typeof s.done === "object")
    for (const m of route) {
      const d = (s.done as Record<string, { t?: unknown; d?: unknown }>)[m.id];
      if (d && typeof d === "object") out.done[m.id] = { t: count(d.t, 1e6), d: count(d.d, 9999) };
    }
  const at = s.at as Save["at"];
  if (at && typeof at === "object" && route.some((m) => m.id === at.m) && stageOf(String(at.m), String(at.s))) out.at = { m: at.m, s: checkpointFor(at.m, at.s), t: count(at.t, 1e6), d: count(at.d, 9999) };
  if (c === "reenacted") {
    const war = readOperation(s.war), kept = out.at && OPENING.some((m) => m.id === out.at!.m) ? readOperation(at?.o) : null;
    if (war) out.war = war;
    if (kept) out.at!.o = kept;
  }
  if (Array.isArray(s.echoes)) out.echoes = [...new Set(s.echoes.filter((e): e is string => Object.hasOwn(ECHO_LINES, e as string)))];
  const asked: Partial<Record<ChoiceId, readonly unknown[]>> = c === "reenacted" ? { ...CHOICES, ...MORE_CHOICES } : CHOICES;
  if (s.picks && typeof s.picks === "object")
    for (const k of Object.keys(asked) as ChoiceId[]) {
      const v = (s.picks as Record<string, unknown>)[k];
      if (asked[k]!.includes(v)) (out.picks ??= {})[k] = v as string;
    }
  if (Array.isArray(s.skills)) {
    // Never more than were earned, so an edited save can't hold them all.
    const list = [...new Set(s.skills.filter(isSkill))].slice(0, marksEarned(out));
    if (list.length) out.skills = list;
  }
  if (typeof s.blade === "string" && s.blade !== BLADES[0].id && ownsBlade(out, s.blade)) out.blade = s.blade;
  if (s.taught === true) out.taught = true;
  if (readLessons(s.tips)) out.tips = readLessons(s.tips);
  if (s.all === true) out.all = true;
  return out;
}
export const unlocked = (s: Save, id: string) => {
  const m = missionOf(id);
  if (!m || (!routeOf(s.c).includes(m) && id !== "lessons" && id !== "training")) return false;
  const first = afterOf(s.c, id);
  return !first || !!s.all || !!s.done[first] || !!s.done[id];
};

/** Lines: [seconds into the stage, words]. Ren's teacher is Ilsabet; the hunter is Harrow Veil. */
export const LINES: Record<string, [number, string][]> = {
  fall: [
    [0.6, "PALE HERON: Hull breach, decks two through five."],
    [5, "PALE HERON: There are no other survivors aboard."],
    [10.5, "ILSABET, remembered: They locked the doors from outside, Ren. Ask who held the key."],
    [17.5, "PALE HERON: Pull the ballast lever, or we strike nose first."],
    [25, "PALE HERON: It has been an honour to carry the last of you."],
  ],
  wake: [[2.4, "The fire has burned out. How long…?"], [6.5, "Mourning Star. Still lit."]],
  cut: [[0.8, "The way out is forward. Cut it open."]],
  supplies: [[1.2, "Two suns. No towers, no roads. The south, then."], [6, "Water first. Then anything that still holds a charge."]],
  patrol: [[0.6, "A Meridian lander. They came to count the bodies."], [4.5, "SOLDIER: One missing. Find the heir."], [10, "Sun jars by their ramp: glass, full of daylight. One crack, and it all comes out at once."]],
  cross: [[1, "There is a temple north, past the gate. Stone does not leave tracks."], [40, "Something is moving under the sand. Keep walking."]],
  boss: [[1.5, "HARROW VEIL: The Order of the Hollow Sun. I closed that book myself."], [6, "HARROW VEIL: You are a line someone forgot to cross out."]],
  swallow: [
    [1.6, "The sand is shaking."],
    [6, "THE STONES, in an old hand: Stand on rock when the Sahrakai walks."],
    [20, "The Pale Heron…"],
    [27, "It took everything. The ship, the dead, the proof."],
    [32, "Then I am the proof."],
  ],
  mount: [[1, "CARAVAN MASTER: The well at Teshin has nine days of fever and no healer."], [6, "CARAVAN MASTER: Lean, don't pull. She drifts when you ask her nicely."]],
  run: [[0.5, "CARAVAN MASTER: Follow the lamps. The storm eats the slow."]],
  stones: [[1, "THE STONES, in an old hand: Come as you are. Leave as you answered."], [6.5, "Each stone wants a cut along its own line."]],
  circle: [[0.8, "NAHL SEFANE: Three stones, three answers. Someone taught you well."], [6, "NAHL SEFANE: Then they died, and you did not. Come and tell me why."]],
  nahl: [[1.2, "NAHL SEFANE: No armour. No army. Only what your hands know."]],
  watch: [[1, "Dray's Toll. Every litre of water on the caravan road pays here."], [6.5, "A sheathed sword throws no light. Walk, and they will not hear."], [13, "The east wall is broken. The lamps can be cut."]],
  cells: [[0.8, "Three well-keepers, chained for giving water away."]],
  mark: [[0.8, "WELL-KEEPER: The castellan walks the terrace at night. He signs things there."]],
  ledger: [[0.6, "He kept the order. Of course he kept it."]],
  out: [[0.6, "The horn. No more quiet, then."]],
  ridge: [
    [1.2, "NAHL SEFANE: The Throne could not hold this road by night. So it burns it by day."],
    [7, "NAHL SEFANE: Thirty mirrors to wake it, one eye to aim it. The glass in that eye was your order's."],
    [13.5, "NAHL SEFANE: Four lookouts. Put them out from up here, before they turn it on us."],
  ],
  glare: [
    [0.8, "NAHL SEFANE: Now it is awake, and it sees everything but the backs of its own mirrors."],
    [6.5, "NAHL SEFANE: Go from shade to shade, when it looks away. Cut the three great ones loose."],
  ],
  eye: [
    [1, "NAHL SEFANE: Under it now! It has to open to burn. Hit it while it is open!"],
    [8, "A noon would crack that glass. So would its own light, sent back up from a blade."],
  ],
  dusk: [
    [1.4, "NAHL SEFANE: Listen. It has stopped humming."],
    [5.2, "NAHL SEFANE: Eleven years since anyone crossed here with the suns up."],
    [11.4, "NAHL SEFANE: Keep a piece of it. It was yours before it was theirs."],
  ],
  prepare: [[1, "NAHL SEFANE: It is not a beast you ride. It is a decision it makes."], [6.5, "NAHL SEFANE: Set the drum on the stone, and strike when the ring closes."]],
  call: [[0.6, "NAHL SEFANE: Four slow, and mean it."]],
  sprint: [[0.4, "NAHL SEFANE: It heard you. Run. The tall stone, before the ridge gets there."]],
  board: [[0.4, "NAHL SEFANE: Now! Both hooks in the fold!"]],
  rocks: [[0.6, "NAHL SEFANE: Lean where you want it to look. Do not fight it."]],
  ravine: [[0.6, "NAHL SEFANE: The old ravine. Only one bridge of sand still holds. Right of the middle."]],
  storm: [[0.6, "NAHL SEFANE: The wind will push. Lean against it, gently."]],
  guns: [[0.6, "NAHL SEFANE: Throne gunship! Raise your blade when it lights up."], [7, "NAHL SEFANE: Or put a noon through its eye. It has only the one."]],
  crest: [[0.6, "NAHL SEFANE: One more dune. Then look."]],
  saddle: [[0.8, "NAHL SEFANE: It came when you called. That is not taming. That is an answer."], [7, "NAHL SEFANE: Their wall is thin where the red lamps hang. Put its head there."]],
  first: [[0.8, "NAHL SEFANE: Cut their standard down. Then stay beside ours until it stands."]],
  second: [[0.6, "NAHL SEFANE: Shields. Do not chop at a door. Make it open, or go round."]],
  third: [[0.6, "NAHL SEFANE: They want this one back. If one of ours goes down, lift them up."], [7, "NAHL SEFANE: Rifles on the wall. Reach them, or send their own light back."]],
  shelter: [[1.2,"It roars, then it breathes. Move when it breathes."],[6.5,"The old ribs still stand. Get behind one before the next gust."]],
  masts: [[0.8,"Three masts, humming together. That is not weather. That is a wall."],[7,"Cut the stays and they fall."]],
  hollow: [[0.8,"It is turning faster. Whatever is in the middle knows."]],
  clearing: [[1.4,"Oh. There are stars there."],[5,"NAHL SEFANE, far off: We can see the city, Ren. We can see all of it."]],
  descend: [[1.2,"WELL-KEEPER: It was never dry down there. They only turned the wheels."],[7,"WELL-KEEPER: Walk with the sword away. And the lamps can be cut."]],
  valves: [[0.8,"Three wheels. The iron will complain, so do not stay beside it."]],
  captain: [[0.8,"The watch captain wears the key. He looks at the water when he thinks nobody sees."]],
  stair: [[0.6,"Voices. Hundreds of them. They are awake."]],
  depart: [[1,"CARAVAN MASTER: She's slow, she's ugly and she's carrying nine wells. Stay close to her."]],
  haul: [[0.8,"CARAVAN MASTER: She only rolls while you're beside her. The drivers aren't stupid."],[8,"CARAVAN MASTER: They'll have the road blocked. Cut whatever you find across it."]],
  stuck: [[0.6,"CARAVAN MASTER: Axle! Give me one minute and nobody shooting at me!"]],
  home: [[0.8,"CARAVAN MASTER: That's her. That's my girl. Nearly in."]],
  field: [[1,"NAHL SEFANE: Every well sent someone. Look behind you."],[6.5,"NAHL SEFANE: Rifles on the wall. Do not stand still in the open."]],
  winches: [[0.8,"NAHL SEFANE: Two chains hold that gate up. Take them both."]],
  yard: [[0.8,"NAHL SEFANE: In! In, before they think to shut it with their hands!"]],
  vashkar: [[1.4,"GOVERNOR VASHKAR: Do you know what water costs? I do. I set the price."]],
  verdict: [[0.6,"GOVERNOR VASHKAR: I signed what Helion sent me. Anyone would have."]],
  boarding: [[1,"NAHL SEFANE: Three minutes to climb it, three to break it. I will hold the lander."],[6.5,"NAHL SEFANE: And do not look over the side."]],
  engines: [[0.8,"NAHL SEFANE: Out on the wings, both sides. Kill all three before she reaches the city."]],
  bridge: [[0.8,"She is falling behind her own fleet. Now the bridge."]],
  helm: [[0.6,"The same wheel as the Heron had. The same maker's mark."]],
  hammers: [[1,"Four hammers, one after another. Count them."],[6.5,"They rise slowly and fall all at once. Go as they rise."]],
  bellows: [[0.8,"SMITH: He never stops. If the breath stopped, maybe he would."]],
  king: [[1.4,"THE FURNACE KING: SIXTY YEARS. EVERY BLADE THAT CUT YOU. MINE."],[7,"White-hot, nothing bites. The quench pipes, then. Bring him under one."]],
  choir: [[1.4,"It is ticking as it cools, like rain."],[5.4,"SMITH: What do we make now?"],[8.6,"SMITH: …I would like to make a gate. One that opens."]],
  landing: [[1,"TIDEBOUND: You have as long as the sea lets you. Then you climb."]],
  bells: [[0.8,"TIDEBOUND: Three bells. They were how we said we are still here."]],
  sanctum: [[0.8,"TIDEBOUND: The Throne keeps its hand on the sluice. Take its hand off."]],
  surface: [[0.8,"One wheel. A whole sea behind it."]],
  path: [[1.2,"The lantern moves by itself. Of course it does."],[6,"Stay in its light."]],
  names: [[0.8,"I know these. I cut one of them myself."]],
  self: [[1.4,"THE OTHER REN: You heard them at the doors. So did I. Only one of us left."]],
  pair: [[8,"THE RINGMASTER: Look at that! The dead still move!"]],
  teacher: [[1.4,"ILSABET ORRIN: Your elbow is still too high."],[6,"ILSABET ORRIN: Yes. I closed the doors. Come and ask me properly."]],
  debt: [[0.8,"ILSABET ORRIN: They said one of you would live if I turned the key. I chose which."]],
  drift: [[1,"You weigh about as much as a coat up here."]],
  relays: [[0.8,"Three relays, talking over every world at once. Cut them off."]],
  beacon: [[0.8,"The beacon still works. It needs time, and they know it."]],
  answer: [[1,"Veyra: We hear you."],[3.8,"Korvath: We hear you."],[6.4,"Nahara: We hear you."],[9,"Ishara: We have always heard you."]],
  dive: [[0.6,"NAHL SEFANE: Follow the lamps down! Under their guns, not through them!"]],
  steps: [[0.8,"NAHL SEFANE: Everybody who ever paid their toll is on this stair. Go!"]],
  threshold: [[0.8,"NAHL SEFANE: This part is yours. We will hold the door. The outside of it."]],
  seals: [[1,"Each seal is one long line. Cut along it."]],
  throne: [[1.6,"THE SOVEREIGN: Five worlds, and not one war in two hundred years. You call that a crime."],[8,"THE SOVEREIGN: Come up into the light, last of the Hollow Sun."]],
  crown: [[0.8,"It is only a chair."]],
  people: [[0.8,"The doors are open. All of them are looking in."]],
  marshal: [[1.4, "MARSHAL ORUNE: Forty years I have held gates. You are the first to come from underneath."]],
  arrive_back: [[2.4, "NAHL SEFANE: Forty thousand people. I used to know which window was ours."]],
};
export const ECHO_LINES: Record<string, string[]> = {
  helm: ["ECHO — THE COURIER: They paid me for one passenger.", "ECHO — THE COURIER: I would have done it for nothing. Tell someone that.", "I thought you were taking me somewhere safe."],
  hand: ["ECHO — A STONECUTTER: We carved him with an open hand.", "ECHO — A STONECUTTER: The governor had the face removed. The hand was too heavy."],
  slab: ["ECHO — A THALARI SPEAKER: We asked the first governor three questions here.", "ECHO — A THALARI SPEAKER: He brought a surveyor. The stones did not answer him."],
  tally: ["ECHO — A TOLL CLERK: Nine jars short. I wrote ten, so no one would be sent.", "ECHO — A TOLL CLERK: He counted them himself. He always counts."],
  sun: ["ECHO — ILSABET ORRIN: The Hollow Sun is not a symbol, child. It is a warning.", "ECHO — ILSABET ORRIN: Everything that burns is empty in the middle."],
};

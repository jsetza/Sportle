/** SUNBOUND: missions, stages, spoken lines and saves. Words and order only; no simulation. */
import { BLADES, CHOICES, isSkill, marksEarned, ownsBlade, type ChoiceId, type SkillId } from "./sunboundwar.ts";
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
      { id: "fall", goal: "Hold on", cp: true },
      { id: "wake", goal: "Find Mourning Star" },
      { id: "blade", goal: "Match the blade" },
      { id: "cut", goal: "Cut a way out", cp: true },
      { id: "supplies", goal: "Search the wreckage", cp: true },
      { id: "patrol", goal: "Survive the search party", cp: true },
      { id: "cross", goal: "Reach the ruined temple", cp: true },
      { id: "boss", goal: "Defeat Harrow Veil", cp: true },
      { id: "swallow", goal: "Do not move" },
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
      { id: "mount", goal: "Take the Drift Sled", cp: true },
      { id: "run", goal: "Reach the well before the storm", cp: true },
      { id: "arrive", goal: "Deliver the medicine" },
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
      { id: "stones", goal: "Answer the three stones", cp: true },
      { id: "circle", goal: "Enter the ring", cp: true },
      { id: "nahl", goal: "Stand against Nahl Sefane", cp: true },
      { id: "oath", goal: "Answer with the blade", cp: true },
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
      { id: "watch", goal: "Find a way into the tollhouse", cp: true },
      { id: "cells", goal: "Cut the well-keepers free", cp: true },
      { id: "mark", goal: "End Castellan Dray", cp: true },
      { id: "ledger", goal: "Take the signed order", cp: true },
      { id: "out", goal: "Get clear of the walls", cp: true },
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
      { id: "ridge", goal: "Put out the lookouts", cp: true },
      { id: "glare", goal: "Turn its mirrors on the tower", cp: true },
      { id: "eye", goal: "Break the eye", cp: true },
      { id: "dusk", goal: "Watch it go dark" },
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
      { id: "prepare", goal: "Set the pulse drum", cp: true },
      { id: "call", goal: "Strike the drum on the pulse", cp: true },
      { id: "sprint", goal: "Run to the standing stone", cp: true },
      { id: "board", goal: "Place both anchors", cp: true },
      { id: "rocks", goal: "Steer between the black rocks", cp: true },
      { id: "ravine", goal: "Cross where the sand still holds", cp: true },
      { id: "storm", goal: "Hold the creature through the storm", cp: true },
      { id: "guns", goal: "Turn aside the gunship's fire", cp: true },
      { id: "crest", goal: "Ride to the crest", cp: true },
      { id: "arrive", goal: "Let it go" },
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
      { id: "saddle", goal: "Ride to the Throne's line", cp: true },
      { id: "first", goal: "Take the first banner", cp: true },
      { id: "second", goal: "Take the second banner", cp: true },
      { id: "third", goal: "Hold the third banner", cp: true },
      { id: "marshal", goal: "Defeat Marshal Orune", cp: true },
      { id: "garrison", goal: "Answer with the blade", cp: true },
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
      { id: "walk", goal: "Walk to the light", cp: true },
      { id: "across", goal: "Cut across, both ways", cp: true },
      { id: "along", goal: "Cut along the bar, not across it", cp: true },
      { id: "guard", goal: "Hold a guard across the blow", cp: true },
      { id: "parry", goal: "Raise the guard as the blow falls", cp: true },
      { id: "dodge", goal: "Dodge what cannot be blocked", cp: true },
      { id: "still", goal: "Stand still, then strike", cp: true },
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
};
export const missionOf = (id: string) => MISSIONS.find((m) => m.id === id);
export const stageOf = (m: string, s: string) => missionOf(m)?.stages.find((x) => x.id === s);
/** The checkpoint a stage falls back to: itself, or the nearest one before it. */
export function checkpointFor(m: string, s: string) {
  const list = missionOf(m)?.stages ?? [];
  let k = list.findIndex((x) => x.id === s);
  while (k > 0 && !list[k].cp) k--;
  return list[Math.max(0, k)]?.id ?? s;
}
export const CAMPAIGN = MISSIONS.filter((m) => m.id !== "training" && m.id !== "lessons");

export type Save = {
  v: 1;
  /** Finished missions: best time (s) and deaths in that run. */
  done: Record<string, { t: number; d: number }>;
  at: { m: string; s: string; t: number; d: number } | null;
  echoes: string[];
  /** Answers given with the blade. */
  picks?: Partial<Record<ChoiceId, string>>;
  skills?: SkillId[];
  /** Blade in hand, when it isn't the first one. */
  blade?: string;
  /** First Lessons finished. */
  taught?: boolean;
  /** Test aid the player can switch on: every mission open. */
  all?: boolean;
};
export const emptySave = (): Save => ({ v: 1, done: {}, at: null, echoes: [] });
const count = (v: unknown, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(0, v)) : 0);
/** A save from the browser, checked piece by piece: anything unknown is dropped. */
export function readSave(raw: unknown): Save {
  const out = emptySave();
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
  const s = a as Record<string, unknown>;
  if (s.done && typeof s.done === "object")
    for (const m of CAMPAIGN) {
      const d = (s.done as Record<string, { t?: unknown; d?: unknown }>)[m.id];
      if (d && typeof d === "object") out.done[m.id] = { t: count(d.t, 1e6), d: count(d.d, 9999) };
    }
  const at = s.at as Save["at"];
  if (at && typeof at === "object" && CAMPAIGN.some((m) => m.id === at.m) && stageOf(String(at.m), String(at.s))) out.at = { m: at.m, s: checkpointFor(at.m, at.s), t: count(at.t, 1e6), d: count(at.d, 9999) };
  if (Array.isArray(s.echoes)) out.echoes = [...new Set(s.echoes.filter((e): e is string => Object.hasOwn(ECHO_LINES, e as string)))];
  if (s.picks && typeof s.picks === "object")
    for (const k of Object.keys(CHOICES) as ChoiceId[]) {
      const v = (s.picks as Record<string, unknown>)[k];
      if ((CHOICES[k] as readonly unknown[]).includes(v)) (out.picks ??= {})[k] = v as string;
    }
  if (Array.isArray(s.skills)) {
    // Never more than were earned, so an edited save can't hold them all.
    const list = [...new Set(s.skills.filter(isSkill))].slice(0, marksEarned(out));
    if (list.length) out.skills = list;
  }
  if (typeof s.blade === "string" && s.blade !== BLADES[0].id && ownsBlade(out, s.blade)) out.blade = s.blade;
  if (s.taught === true) out.taught = true;
  if (s.all === true) out.all = true;
  return out;
}
export const unlocked = (s: Save, id: string) => {
  const m = missionOf(id);
  return !!m && (!m.after || !!s.all || !!s.done[m.after] || !!s.done[m.id]);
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
  arrive_horizon: [[0.8, "WELL-KEEPER: You came through that? For us?"], [4.4, "WELL-KEEPER: My mother held this well with a lens and a steady hand. Take it."], [30, "WELL-KEEPER: The Thalari will want to meet whoever does such things."]],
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
  board: [[0.4, "NAHL SEFANE: Now! Both hooks under the plate!"]],
  rocks: [[0.6, "NAHL SEFANE: Lean where you want it to look. Do not fight it."]],
  ravine: [[0.6, "NAHL SEFANE: The old ravine. Only one bridge of sand still holds. Right of the middle."]],
  storm: [[0.6, "NAHL SEFANE: The wind will push. Lean against it, gently."]],
  guns: [[0.6, "NAHL SEFANE: Throne gunship! Raise your blade when it lights up."], [7, "NAHL SEFANE: Or put a noon through its eye. It has only the one."]],
  crest: [[0.6, "NAHL SEFANE: One more dune. Then look."]],
  saddle: [[0.8, "NAHL SEFANE: It came when you called. That is not taming. That is an answer."], [7, "NAHL SEFANE: Their wall is thin where the red lamps hang. Put its head there."]],
  first: [[0.8, "NAHL SEFANE: Cut their standard down. Then stay beside ours until it stands."]],
  second: [[0.6, "NAHL SEFANE: Shields. Do not chop at a door. Make it open, or go round."]],
  third: [[0.6, "NAHL SEFANE: They want this one back. If one of ours goes down, lift them up."], [7, "NAHL SEFANE: Rifles on the wall. Reach them, or send their own light back."]],
  marshal: [[1.4, "MARSHAL ORUNE: Forty years I have held gates. You are the first to come from underneath."]],
  arrive_back: [[1, "NAHL SEFANE: Sael Ombra. Forty thousand people who still believe you are dead."], [7, "NAHL SEFANE: Shall we correct them?"]],
};
export const ECHO_LINES: Record<string, string[]> = {
  helm: ["ECHO — THE COURIER: They paid me for one passenger.", "ECHO — THE COURIER: I would have done it for nothing. Tell someone that."],
  hand: ["ECHO — A STONECUTTER: We carved him with an open hand.", "ECHO — A STONECUTTER: The governor had the face removed. The hand was too heavy."],
  slab: ["ECHO — A THALARI SPEAKER: We asked the first governor three questions here.", "ECHO — A THALARI SPEAKER: He brought a surveyor. The stones did not answer him."],
  tally: ["ECHO — A TOLL CLERK: Nine jars short. I wrote ten, so no one would be sent.", "ECHO — A TOLL CLERK: He counted them himself. He always counts."],
  sun: ["ECHO — ILSABET ORRIN: The Hollow Sun is not a symbol, child. It is a warning.", "ECHO — ILSABET ORRIN: Everything that burns is empty in the middle."],
};

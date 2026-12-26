/**
 * SUNBOUND: what people say to each other, chosen from what this run remembers. Everything here is
 * a reading of the save (finished missions, answers, echoes): nothing new is stored, and whatever
 * was never played has a neutral line or none. Lines without a name are Ren's.
 */
import { LINES, campaignOf, type Save } from "./sunboundstory.ts";

export type Past = Pick<Save, "done" | "picks" | "echoes" | "c">;
export type Line = [number, string];
/** How long a line needs on the screen: a second to notice it, and one for every three words. */
export const reading = (s: string) => 1 + s.replace(/^[^:]{2,40}: /, "").split(/\s+/).length / 3;

const met = (w: Past, mission: string) => !!w.done[mission];
/** Stages whose lines depend on what came before. Seconds from the stage's start, as in LINES. */
const again = (w: Past) => campaignOf(w) === "reenacted";
const STAGED: Record<string, (w: Past) => Line[]> = {
  "ashes.fall": (w) => (again(w) ? [[1.2, "PALE HERON: Forward cabin lost."], [6.4, "PALE HERON: One survivor aboard."], [11.6, "Eska?"], [17.6, "PALE HERON: Pull the ballast lever."]] : LINES.fall),
  "ashes.swallow": (w) => (w.echoes.includes("helm") ? [...LINES.swallow.slice(0, -1), [32, "I'll tell them you came back for me."]] : LINES.swallow),
  "shadow.mark": (w) => [
    [0.2, met(w, "horizon") ? "IVEN, WELL-KEEPER: Seli still saves me a cup? …Dray's on the terrace." : "IVEN, WELL-KEEPER: I'm Iven. Dray's on the terrace."],
    [5.4, "IVEN: He walks it at night. He signs things there."],
  ],
  "banners.garrison": () => [[3.4, "ORUNE'S SERGEANT: That last mark was mine."]],
  "tempest.clearing": () => [
    [1.2, "Oh. There are stars there."],
    [4, "NAHL SEFANE, far off: We'd race home before the high one stopped ringing."],
    [9.4, "Which way?"],
    [11.2, "NAHL SEFANE: I can see it from here."],
  ],
  "fleet.helm": (w) => {
    const v = w.picks?.governor;
    return [
      ...LINES.helm,
      ...(v ? [[5.4, v === "trial" ? "CLERK, on the wire: Keep the log intact. We'll need it." : "CLERK, on the wire: Send the names. All the names."] as Line, [9.6, "Anyone standing, hold on to someone who isn't."] as Line] : []),
    ];
  },
  "furnace.choir": () => [
    [1.4, "It is ticking as it cools, like rain."],
    [5.2, "SMITH: Put your hand here."],
    [8.2, "It's hot."],
    [10, "SMITH: I know. Feel how still it is."],
    [14.2, "SMITH: What do we make now? …I would like to make a gate. One that opens."],
  ],
  "tide.surface": () => [
    [0.8, "One wheel. A whole sea behind it. How long has it been under?"],
    [6, "BAKER: Six years."],
    [8.2, "And you kept the key?"],
    [11, "BAKER: I owe a man two loaves."],
  ],
  // The open line: whoever Ren has met answers for their world.
  "moon.answer": (w) => [
    [1, met(w, "horizon") ? "SELI: Two cups on the table, Ren." : LINES.answer[0][1]],
    [3.8, met(w, "furnace") ? "SMITH: Got your hinges made." : LINES.answer[1][1]],
    [6.4, met(w, "tide") ? "BAKER: We're open early." : LINES.answer[2][1]],
    [9, met(w, "garden") ? "GARDENER: Stay on the line a little longer." : LINES.answer[3][1]],
  ],
  "descent.threshold": (w) => {
    const o = w.picks?.oath;
    return [
      [0.6, "NAHL SEFANE: Them first. The spears can wait."],
      [4.2, o === "return" ? "NAHL SEFANE: I'll hold it. You choose when to come back." : o === "claim" ? "NAHL SEFANE: You can order me inside. I'll still hold this door." : "NAHL SEFANE: This part is yours. We will hold the door. The outside of it."],
      [9.4, "Leave it wide."],
    ];
  },
  "sovereign.crown": () => [
    [0.6, "NAHL SEFANE, outside: What do you want?"],
    [3.4, "I wanted her to tell me I'd done it right."],
    [8, "NAHL SEFANE: I know."],
    [12, "It is only a chair."],
  ],
};
export const stageLines = (mission: string, stage: string, w: Past): Line[] => STAGED[mission + "." + stage]?.(w) ?? (mission.startsWith("r_") ? [] : (LINES[stage] ?? []));

/** Exchanges that start when something happens. Said one after another, each once the last has been read. */
const TALK: Record<string, (w: Past) => string[]> = {
  handoff: () => ["SELI, WELL-KEEPER: Eight. Nine. You kept every bottle whole.", "SELI: My mother held this well with a lens and a steady hand. Take it."],
  cup: () => ["That cup?", "SELI: My brother's. They took him to Dray's.", "SELI: The Thalari will want to meet whoever does such things."],
  taught: () => ["NAHL SEFANE: You waited for me to say you'd done it right.", "I still do that."],
  signed: () => ["I signed things for her too."],
  crossing: () => ["GLAZIER: Back in the shade!", "DAUGHTER: How far can I go?", "GLAZIER: I don't know. Let's see."],
  window: () => ["Used to?", "NAHL SEFANE: They moved us when they shut the water off."],
  afraid: () => ["NAHL SEFANE: I was afraid of it. The whole way across."],
  doors: (w) => [w.picks?.garrison === "fear" ? "NAHL SEFANE: They've started painting over the names." : "NAHL SEFANE: Show us which doors are homes."],
  hook: () => ["NAHL SEFANE: My father put that hook up too high. Had to stand on a pan.", "Shall I knock?", "NAHL SEFANE: No. They've just got the little one down."],
  // Iven, if it was Ren who cut him loose; otherwise a driver and an ordinary pin, and nothing said.
  pin: (w) => (met(w, "shadow") ? ["IVEN: Hold this end.", "That was on your wrist.", "IVEN: Fits better here."] : []),
  record: () => ["CLERK: I'll need his name.", "Everyone knows his name.", "CLERK: So did everyone who erased yours."],
  key: () => ["THE OTHER REN: You remember the key turning.", "I remember being glad it wasn't my door.", "THE OTHER REN: There. That's the part you leave out."],
  named: () => ["Did you say my name?", "ILSABET ORRIN: Yes.", "While they could hear?", "ILSABET ORRIN: Yes."],
  elbow: () => ["ILSABET ORRIN: Lower your elbow. There. Now you can change your mind.", "That is all of it. The rest is practice, and people trying to kill you."],
};
export type TalkId = keyof typeof TALK & string;
export const talk = (id: string, w: Past): string[] => TALK[id]?.(w) ?? [];
export const TALKS = Object.keys(TALK);

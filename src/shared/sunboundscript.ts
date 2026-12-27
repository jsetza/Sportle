/**
 * SUNBOUND: what people say to each other, chosen from what this run remembers. Everything here is
 * a reading of the save (finished missions, answers, echoes): nothing new is stored, and whatever
 * was never played has a neutral line or none. Lines without a name are Ren's.
 */
import { ECHO_LINES, LINES, campaignOf, type Save } from "./sunboundstory.ts";

export type Past = Pick<Save, "done" | "picks" | "echoes" | "c">;
export type Line = [number, string];
/** How long a line needs on the screen: a second to notice it, and one for every three words. */
export const reading = (s: string) => 1 + s.replace(/^[^:]{2,40}: /, "").split(/\s+/).length / 3;

const met = (w: Past, mission: string) => !!w.done[mission];
/** Stages whose lines depend on what came before. Seconds from the stage's start, as in LINES. */
const again = (w: Past) => campaignOf(w) === "reenacted";
/** Whether a Reenacted run remembers that: a mission of its own, finished before this one. */
export const heardOf = (w: Past, mission: string) => again(w) && met(w, mission);
const witness = (w: Past) => (again(w) ? w.picks?.witness : undefined);
const STAGED: Record<string, (w: Past) => Line[]> = {
  "ashes.fall": (w) => (again(w) ? [[1.2, "PALE HERON: Forward cabin lost."], [6.4, "PALE HERON: One survivor aboard."], [11.6, "Eska?"], [17.6, "PALE HERON: Pull the ballast lever."]] : LINES.fall),
  "ashes.swallow": (w) => (w.echoes.includes("helm") ? [...LINES.swallow.slice(0, -1), [32, "I'll tell them you came back for me."]] : LINES.swallow),
  "master.circle": (w) => (heardOf(w, "r_quay") ? [[0.8, "NAHL SEFANE: You started the first answer twice. The second one was yours."], [6, "NAHL SEFANE: Come and tell me the rest of it like that."]] : LINES.circle),
  "back.crest": (w) => (heardOf(w, "r_lift") ? [...LINES.crest, [4.2, "Roofs like Orris. All of them, on the ground."], [8.4, "NAHL SEFANE: Those ones never learned to land."]] : LINES.crest),
  "banners.first": (w) => [
    ...LINES.first,
    ...(witness(w) === "public" ? [[6.6, "FIGHTER: I know that voice. Is it you this time? Say something nobody wrote down."], [13, "My feet hurt."], [15.2, "FIGHTER: …That's you."]] as Line[]
      : witness(w) === "sealed" ? [[6.6, "FIGHTER: Ready for the order."], [9.4, "I haven't given one."]] as Line[] : []),
  ],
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
      // Before Ren has a hand on it, somebody who knows every word she ever said gives an order.
      ...(heardOf(w, "r_lift") ? [[0.4, "ESKA'S VOICE: Flagship, come about. Two-seven-zero. You're clear."], [4.6, "Two-seven-zero is the city. She'd have said which way the wind was."]] as Line[] : LINES.helm),
      ...(v ? [[heardOf(w, "r_lift") ? 10 : 5.4, v === "trial" ? "CLERK, on the wire: Keep the log intact. We'll need it." : "CLERK, on the wire: Send the names. All the names."] as Line, [heardOf(w, "r_lift") ? 14.2 : 9.6, "Anyone standing, hold on to someone who isn't."] as Line] : []),
    ];
  },
  "furnace.choir": (w) => [
    [1.4, "It is ticking as it cools, like rain."],
    [5.2, "SMITH: Put your hand here."],
    [8.2, "It's hot."],
    [10, "SMITH: I know. Feel how still it is."],
    [14.2, "SMITH: What do we make now? …I would like to make a gate. One that opens."],
    ...(heardOf(w, "r_witness") ? [[21, "SMITH: And this, first. Out of the King's own stock. For your Seven's tail."], [27, "You put a hand on it."], [30, "SMITH: An open one."]] as Line[] : []),
  ],
  "tide.bells": (w) => (heardOf(w, "r_lift") ? [...LINES.bells, [5.2, "BAKER: Two knocks, on the glass. That's a boat's way of saying still here."], [10.6, "BAKER: …That second one wasn't me."]] : LINES.bells),
  "garden.self": (w) => (heardOf(w, "r_quay")
    ? [...LINES.self, [7.4, "THE OTHER REN: Hear that? One breath, off a cylinder. They'll keep that one."], [13.4, "THE OTHER REN: Nobody will want yours. It catches."]]
    : LINES.self),
  "descent.steps": (w) => (heardOf(w, "r_witness") ? [...LINES.steps, [7, "MARO, on the wire: Six ships, six lines, one street. I'm the one with the bent tail."]] : LINES.steps),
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
    ...(heardOf(w, "r_lift") ? [[14.6, "[Two quiet knocks, on the empty channel]"] as Line] : []),
  ],
  "descent.threshold": (w) => {
    const o = w.picks?.oath;
    return [
      [0.6, "NAHL SEFANE: Them first. The spears can wait."],
      [4.2, o === "return" ? "NAHL SEFANE: I'll hold it. You choose when to come back." : o === "claim" ? "NAHL SEFANE: You can order me inside. I'll still hold this door." : "NAHL SEFANE: This part is yours. We will hold the door. The outside of it."],
      [9.4, "Leave it wide."],
    ];
  },
  "sovereign.crown": (w) => heardOf(w, "r_witness") ? [
    [0.6, "NAHL SEFANE, outside: What do you want?"],
    [3.4, "I wanted her to—"],
    [5.8, "THE CHAIR, in your voice: —be proud of all of you. Shall I go on?"],
    [11.2, "No. I'll finish it."],
    [14, "I wanted her to tell me I'd done it right."],
    [19, "NAHL SEFANE: I know."],
    [21.4, "It is only a chair."],
  ] : [
    [0.6, "NAHL SEFANE, outside: What do you want?"],
    [3.4, "I wanted her to tell me I'd done it right."],
    [8, "NAHL SEFANE: I know."],
    [12, "It is only a chair."],
  ],
};
export const stageLines = (mission: string, stage: string, w: Past): Line[] => STAGED[mission + "." + stage]?.(w) ?? (mission.startsWith("r_") ? [] : (LINES[stage] ?? []));

/** What a found recording says. Whoever has met her knows who she was, and answers her with two taps instead of a word. */
export const echoLines = (id: string, w: Past): string[] =>
  id === "helm" && heardOf(w, "r_lift") ? ["ECHO — ESKA VALE: They paid me for one passenger.", "ECHO — ESKA VALE: I would have done it for nothing. Tell someone that.", "[Ren taps the helmet twice]"] : ECHO_LINES[id];

/** Exchanges that start when something happens. Said one after another, each once the last has been read. */
const TALK: Record<string, (w: Past) => string[]> = {
  handoff: (w) => [...(again(w) ? ["SELI, WELL-KEEPER: No name on that receipt. Not till I've counted.", "SELI: Eight. Nine. Every bottle whole. Now I'll sign for it."] : ["SELI, WELL-KEEPER: Eight. Nine. You kept every bottle whole."]), "SELI: My mother held this well with a lens and a steady hand. Take it."],
  cup: () => ["That cup?", "SELI: My brother's. They took him to Dray's.", "SELI: The Thalari will want to meet whoever does such things."],
  taught: () => ["NAHL SEFANE: You waited for me to say you'd done it right.", "I still do that."],
  signed: (w) => [...(heardOf(w, "r_quay") ? ["Six holes down the edge. It's the paper we learned to fold on."] : []), "I signed things for her too."],
  crossing: (w) => ["GLAZIER: Back in the shade!", "DAUGHTER: How far can I go?", "GLAZIER: I don't know. Let's see.",
    ...(witness(w) === "public" ? ["GLAZIER: I painted my number out. Anyone who wants me can use my name."] : witness(w) === "sealed" ? ["GLAZIER: I asked to hear what they've got locked up. They stamped my own letter and sent it back."] : [])],
  // The taught answer, started and stopped; then one that nobody wrote for them.
  own: () => ["THE STONES: Who taught you?", "I am the lawful heir of the Order of the— No.", "Somebody who made me do it again until she was the one who was tired."],
  // The eighth line: what is said once Ren has done the one thing each ending leaves to do.
  mapheld: () => ["CLERK: That isn't what it's for.", "TAVI: It is now. Hold still, I'm drawing the road."],
  copied: () => ["A CHILD: Like this?", "You don't have to do it because I did.", "A CHILD: …Like this?"],
  folded: () => ["It's the same cloth.", "TAVI: Somebody keeps folding it. Every morning. I've asked who."],
  // He knows the paper. He would like somebody else to say what he should have done about it.
  receipt: (w) => (heardOf(w, "r_witness") ? ["GOVERNOR VASHKAR: That receipt. I was told the witness had been there.", "GOVERNOR VASHKAR: You. Any of you. Was I meant to go and look?"] : []),
  window: () => ["Used to?", "NAHL SEFANE: They moved us when they shut the water off."],
  afraid: () => ["NAHL SEFANE: I was afraid of it. The whole way across."],
  doors: (w) => [w.picks?.garrison === "fear" ? "NAHL SEFANE: They've started painting over the names." : "NAHL SEFANE: Show us which doors are homes."],
  hook: () => ["NAHL SEFANE: My father put that hook up too high. Had to stand on a pan.", "Shall I knock?", "NAHL SEFANE: No. They've just got the little one down."],
  // Iven, if it was Ren who cut him loose; otherwise a driver and an ordinary pin, and nothing said.
  pin: (w) => (met(w, "shadow") ? [...(heardOf(w, "r_lift") ? ["IVEN: One finger. If it's going to shake, it shakes there first.", "Esk— Hold it there."] : []), "IVEN: Hold this end.", "That was on your wrist.", "IVEN: Fits better here."] : []),
  record: () => ["CLERK: I'll need his name.", "Everyone knows his name.", "CLERK: So did everyone who erased yours."],
  key: () => ["THE OTHER REN: You remember the key turning.", "I remember being glad it wasn't my door.", "THE OTHER REN: There. That's the part you leave out."],
  named: (w) => [...(heardOf(w, "r_quay") ? ["Did you keep the practice cylinders?", "ILSABET ORRIN: I kept every mistake. You were so proud when you fixed one."] : []), "Did you say my name?", "ILSABET ORRIN: Yes.", "While they could hear?", "ILSABET ORRIN: Yes."],
  elbow: () => ["ILSABET ORRIN: Lower your elbow. There. Now you can change your mind.", "That is all of it. The rest is practice, and people trying to kill you."],
};
export type TalkId = keyof typeof TALK & string;
export const talk = (id: string, w: Past): string[] => TALK[id]?.(w) ?? [];
export const TALKS = Object.keys(TALK);

/**
 * SUNBOUND: what to do next, in words. The server decides which of these applies and where it is
 * (sunboundguide.ts there); the display draws the crystal and the line. Also which missions open
 * with a look at where they happen. Words and small tables only; no simulation, no DOM.
 */
/**
 * What sort of step it is, which decides how it is shown:
 * route: go there. act: a button. cut: a line to trace. aim: something to shoot or draw out.
 * hold: stay inside a circle. steer: lean the ride or the sled. beat: strike as a ring closes.
 * fight: enemies, never a travel mark. duel: one opponent; the long bar says the rest.
 * danger: do this now. wait: not yet. choice: two answers. auto: nothing to do. free: practice.
 * down: waiting to be lifted.
 */
export type GuideKind = "route" | "act" | "cut" | "aim" | "hold" | "steer" | "beat" | "fight" | "duel" | "danger" | "wait" | "choice" | "auto" | "free" | "down";
export const GUIDE_KINDS: readonly GuideKind[] = ["route", "act", "cut", "aim", "hold", "steer", "beat", "fight", "duel", "danger", "wait", "choice", "auto", "free", "down"];
export type Guide = {
  /** The same as long as the same thing is asked for: mission.stage:target. */
  id: string;
  k: GuideKind;
  /** One short line. May hold {slots} for keys, never a counter. */
  t: string;
  /** Why it can't be done yet, or a second read-out. */
  why?: string;
  /** Done so far, and how many there are. */
  n?: number;
  of?: number;
  /** Per cent, or whole seconds left. */
  pct?: number;
  left?: number;
  /** The next place that can really be reached, on the ground there, and what it is on the way to. */
  at?: [number, number, number];
  to?: string;
  /** What the place is called, for someone who has been looking for a while. */
  name?: string;
  /** The line to cut along (radians on screen; 0 is level), and the radius of a circle to stay in. */
  line?: number;
  ring?: number;
  /** Which way to lean, metres, or which way a cut should go: right is positive. */
  lean?: number;
  /** Worth doing, not required. */
  soft?: boolean;
  /** The clue comes first for those who asked for less help. */
  clue?: boolean;
  /** Someone is hiding, or a hazard is being waited out: no nagging. */
  quiet?: boolean;
};
/** How much help the player wants. */
export type GuideMode = "guided" | "subtle" | "off";
export const GUIDE_MODES: readonly GuideMode[] = ["guided", "subtle", "off"];
/** Seconds without getting nearer before the place is named, and before the mark calls out. */
export const NUDGE = { name: 12, turn: 25, asked: 7 };

/** Every stage's steps in order, keyed mission.stage. The server picks one; tests check that none is missing. */
export const STEPS: Readonly<Record<string, readonly string[]>> = {
  "r_lift.brake": ["Pull the yellow brake", "Watch the cage"],
  "r_lift.trim": ["Keep the two white marks together", "Hold them there"],
  "r_lift.fork": ["Cut straight across the upright wrap", "Cut straight down through the level wrap", "Step on the docking pedal"],
  "r_lift.berth": ["Wait for the jaws to meet", "Lock the fork", "It is down. Look at them"],

  "r_quay.step": ["Wait for the bridge to be tested", "Cross to the quay", "Follow Tavi to the customs shed"],
  "r_quay.shutters": ["Take the dock baton", "Guard the first blow", "Hold the customs shed", "Cut straight down through the strap", "Go in and see them"],
  "r_quay.count": ["Release the striped clips", "Pull the bell rope", "Take the other handle of the cart", "Walk with the medic", "Ask for the bell's clapper", "Hang the clapper and ring", "Go back to the bell court", "Remove the cloth at the receiver", "Listen to all three"],
  "r_quay.stay": ["Keep the receiver connected", "Put the clamp back", "Listen to the receiver"],
  "r_quay.lift": ["Follow Tavi down to the freight lift", "Step into the lift", "Going down"],

  "r_witness.listen": ["Follow the light to a brass cylinder", "Listen", "Take what you heard to the desk"],
  "r_witness.compare": ["Take hold of a wheel", "Turn it until the raised marks meet", "Let go of the wheel", "Listen to them together", "Let the desk line them up"],
  "r_witness.assessor": ["Someone is coming down the stair", "Get the cylinder past the guard", "Go round him behind the fish pillar", "Count the plates"],
  "r_witness.publish": ["Listen", "Give every district a copy or send it under seal"],
  "r_witness.depart": ["Go back to the Pale Heron", "Release the port lock", "Wait for Eska's hand", "Release the last lock", "Hold on"],

  "r_market.paper": ["Hold the slip to the low sun", "Read the mark", "Follow Tavi to the ramp"],
  "r_market.queue": ["Roll the shade aside", "Pull the public counterweight", "Walk down with the water cart"],
  "r_market.audit": ["Take hold of a dial", "Turn it until the raised ticks meet", "Let go of the dial", "Let the foreman set them", "Lift the plate under the meter", "Listen to the foreman"],
  "r_market.hour": ["Go to the speaking booth", "Give the hour away or use it", "Listen"],

  "r_return.cross": ["Run and dodge at the edge", "Land on the lit platform", "Cross to the cabin"],
  "r_return.tow": ["Bring the two needles together", "Hold them level", "Steady. Wait for the next pull", "Go to the needles beside the opening"],
  "r_return.test": ["Ask it something", "Listen", "Think about what it said"],
  "r_return.refuse": ["Guard as the pulse reaches you", "Wait for the next pulse", "Lift out the plate that gives orders", "Listen"],

  "r_line.inspect": ["Ask where Orris should land", "Listen", "Go to the bell court"],
  "r_line.cutoff": ["Drop the latch by hand", "Hold the bell court", "Go to the bell court"],
  "r_line.vote": ["Ring the question on the laundry bell", "Ask every street", "Watch the bells answer"],
  "r_line.descent": ["Bring the two needles together", "Hold them level", "Steady. Wait for the next pull", "Wait for Tavi's closed fist", "Release the winch", "Let the line run"],
  "r_line.after": ["Ring a berth", "Cross the footbridge", "Take the veto stamp", "Set the stamp on the map", "Open your hand to the crews", "Lift the cloth on the receiver", "Walk to the house"],

  "ashes.fall": ["Brace for impact", "Pull the ballast lever"],
  "ashes.wake": ["Take Mourning Star"],
  "ashes.blade": ["Match your grip"],
  "ashes.cut": ["Slash the cables", "Cut down through the strut", "Cut sideways through the hull", "Step outside"],
  "ashes.supplies": ["Collect the four supplies"],
  "ashes.patrol": ["Survive the landing party", "Defeat the duelist and remaining troops"],
  "ashes.cross": ["Pass under the arch", "Climb the temple steps", "Clear nearby pursuers"],
  "ashes.boss": ["Defeat Harrow Veil"],
  "ashes.swallow": ["Stay on the temple stone", "It is over. Watch the sand settle"],

  "horizon.mount": ["Mount the medicine sled"],
  "horizon.run": ["Steer between the lamps"],
  "horizon.arrive": ["Give Seli the medicine", "Try Long Noon or say goodbye", "Listen"],

  "master.stones": ["Cut along each carved line", "Listen"],
  "master.circle": ["Enter Nahl's ring"],
  "master.nahl": ["Defeat Nahl with the blade"],
  "master.oath": ["Return Nahl's blade or claim the ring"],

  "shadow.watch": ["Slip through the broken east wall"],
  "shadow.cells": ["Cut the three sets of chains"],
  "shadow.mark": ["Find Dray on the terrace", "Defeat Dray", "Listen"],
  "shadow.ledger": ["Read the signed order", "Choose who holds the wells"],
  "shadow.out": ["Leave the compound", "Reach the rocks beyond the wall", "Clear of the walls"],

  "mirrors.ridge": ["Eliminate the four lookouts", "Get into shade"],
  "mirrors.glare": ["Reach shade", "Cut a great mirror's rope"],
  "mirrors.eye": ["Take cover", "Hit the open eye", "It is only a tower"],
  "mirrors.dusk": ["Watch the road reopen"],

  "back.prepare": ["Set the pulse drum on the stone"],
  "back.call": ["Strike as the ring closes"],
  "back.sprint": ["Sprint to the standing stone"],
  "back.board": ["Strike on each closing ring"],
  "back.rocks": ["Steer through the black fins"],
  "back.ravine": ["Cross the narrow sand bridge"],
  "back.storm": ["Lean against the wind"],
  "back.guns": ["Guard when the gunship flashes"],
  "back.crest": ["Ride over the last dune"],
  "back.arrive": ["Let the Sahrakai go"],

  "banners.saddle": ["Steer between the red lamps", "Hold on"],
  "banners.first": ["Cut the standard", "Stay inside the cloth ring", "The banner stands"],
  "banners.second": ["Take the lift court: cut the standard", "Stay inside the cloth ring", "The banner stands"],
  "banners.third": ["Take the unfinished house: cut the standard", "Stay inside the cloth ring", "The banner stands"],
  "banners.marshal": ["Defeat Marshal Orune"],
  "banners.garrison": ["Release the soldiers or make an example of them"],

  "tempest.shelter": ["Wait behind the rib", "Cross to the next shelter"],
  "tempest.masts": ["Cut the three mast stays", "Clear the remaining guards", "Wait behind the rib"],
  "tempest.hollow": ["Enter the still centre", "Defeat both keepers", "Cut the heart", "Listen", "Wait behind the rib"],
  "tempest.clearing": ["Look toward the city"],

  "sleeping.descend": ["Enter the lower cistern"],
  "sleeping.valves": ["Open a valve", "Slip into cover"],
  "sleeping.captain": ["Defeat the watch captain", "Key secured"],
  "sleeping.stair": ["Climb the exit stair", "The stair is yours"],

  "caravan.depart": ["Meet the driver at the hauler"],
  "caravan.haul": ["Walk beside the hauler", "Cut the roadblock", "Return to the wheel", "Clear the attackers"],
  "caravan.stuck": ["Stay close for repairs", "Return to the wheel", "Finish the attackers"],
  "caravan.home": ["Escort the hauler into Spindle Row", "Return to the wheel", "She is in"],

  "siege.field": ["Reach the gate approach", "Thin the field guard"],
  "siege.winches": ["Cut both gate chains", "The gate is falling"],
  "siege.yard": ["Enter the yard", "Survive the assault"],
  "siege.vashkar": ["Defeat Governor Vashkar"],
  "siege.verdict": ["Send Vashkar to the wells or end it here"],

  "fleet.boarding": ["Take the forward deck", "Clear it, then stand on the mark"],
  "fleet.engines": ["Cut the three engine cores"],
  "fleet.bridge": ["Reach the bridge", "Defeat its defenders"],
  "fleet.helm": ["Turn the flagship away from the city", "Hold on"],

  "furnace.hammers": ["Wait at the stripe", "Cross as the hammer rises"],
  "furnace.bellows": ["Cut the four bellows", "Enter the pit"],
  "furnace.king": ["Lure him to a pipe", "Cut the pipe now", "Strike cold iron", "Every pipe is spent: stay clear"],
  "furnace.choir": ["Watch the forge cool"],

  "tide.landing": ["Climb to the high terrace", "Wait for low water", "Climb for air"],
  "tide.bells": ["Ring the drowned bells", "Wait for low water", "Climb for air"],
  "tide.sanctum": ["Climb onto the sanctum", "Clear the sluice guards", "Wait for low water", "Climb for air"],
  "tide.surface": ["Turn the sluice wheel", "Let the water answer"],

  "garden.path": ["Stay beside the lantern", "Clear the stalkers at the ring", "Get back into the light"],
  "garden.names": ["Trace the carving", "Somebody is standing in the ring"],
  "garden.self": ["Face the Other Ren"],
  "garden.lanterns": ["Carry the names or release the lanterns"],

  "blades.pair": ["Defeat both duelists", "The ring is yours"],
  "blades.shields": ["Flank or open the three shield guards", "The ring is yours"],
  "blades.ruin": ["Dodge Brannoc's blows, then counter", "The ring is yours"],
  "blades.closing": ["Stay inside the fire", "Defeat Isk", "The ring is yours"],
  "blades.teacher": ["Defeat Ilsabet Orrin"],
  "blades.debt": ["Spare Ilsabet or end her life"],

  "moon.drift": ["Run and dodge at the edge", "Land on the lit shard", "Reach the hub"],
  "moon.relays": ["Cut the three relays", "Run and dodge at the edge", "Land on the lit shard"],
  "moon.beacon": ["Stay by the beacon", "Clear the last wave", "Return to the beacon"],
  "moon.answer": ["Listen to the four replies"],

  "descent.dive": ["Fly between the lamps"],
  "descent.steps": ["Reach the main stair", "Break the defence"],
  "descent.threshold": ["Reach the open palace door", "Go in"],

  "sovereign.seals": ["Cut along the seal", "Enter the hall"],
  "sovereign.throne": ["Defeat the Sovereign", "Guard, or get behind a pillar"],
  "sovereign.crown": ["Break the throne or take it"],
  "sovereign.people": ["Let the worlds choose or ask them to follow"],
  "sovereign.dawn": ["Look out through the doors"],

  "lessons.walk": ["Walk through both lights"],
  "lessons.across": ["Land one left cut and one right cut"],
  "lessons.along": ["Match the bar"],
  "lessons.guard": ["Block two blows"],
  "lessons.parry": ["Raise guard just before impact"],
  "lessons.dodge": ["Dodge two unblockable attacks"],
  "lessons.still": ["Gather light, then hit the post"],
  "training.ring": ["Practise freely"],
};

/**
 * A look at the place before it begins: which stage it belongs to and how long it lasts (s).
 * `over` plays over a scene that is already moving and never holds it still.
 */
export type RevealDef = { stage: string; time: number; over?: boolean };
export const REVEALS: Readonly<Record<string, RevealDef>> = {
  ashes: { stage: "supplies", time: 6 },
  horizon: { stage: "mount", time: 6 },
  master: { stage: "stones", time: 5 },
  shadow: { stage: "watch", time: 7 },
  mirrors: { stage: "ridge", time: 6 },
  back: { stage: "arrive", time: 9, over: true },
  banners: { stage: "saddle", time: 5 },
  tempest: { stage: "shelter", time: 5 },
  sleeping: { stage: "descend", time: 7 },
  caravan: { stage: "depart", time: 6 },
  siege: { stage: "field", time: 7 },
  fleet: { stage: "boarding", time: 6 },
  furnace: { stage: "hammers", time: 6 },
  tide: { stage: "landing", time: 6 },
  garden: { stage: "path", time: 5 },
  blades: { stage: "pair", time: 6 },
  moon: { stage: "drift", time: 6 },
  descent: { stage: "dive", time: 7 },
  sovereign: { stage: "seals", time: 6 },
  lessons: { stage: "walk", time: 3 },
  training: { stage: "ring", time: 3 },
};
/**
 * Reenacted's own, each by its name and each seen or not seen for itself: a mission may have
 * several, and one may come in the middle of a stage, when its scene asks for it.
 */
export const CUES: Readonly<Record<string, RevealDef & { mission: string; /** Not at the start of its stage: the scene says when. */ mid?: boolean; lines?: readonly CueLine[] }>> = {
  "r_lift.open": {
    mission: "r_lift", stage: "brake", time: 14,
    lines: [[5.6, "TAVI ORR: Seven's gone slack."], [12.2, "ESKA VALE: Keep that cage out of the water.", true]],
  },
  "r_lift.survey": {
    mission: "r_lift", stage: "trim", time: 22,
    lines: [[17.4, "ESKA: That was our berth.", true], [19, "Can you turn us?", true], [20.5, "ESKA: Already did.", true]],
  },
  // Halfway over: the crossing from outside, with the whole depth of the place under it.
  "r_quay.look": { mission: "r_quay", stage: "step", time: 6, mid: true },
  // What the water shows when it holds still: a token on its edge, and then a hand that is grown.
  "r_witness.token": { mission: "r_witness", stage: "listen", time: 6, mid: true },
  "r_witness.public": { mission: "r_witness", stage: "publish", time: 8, mid: true },
  "r_witness.sealed": { mission: "r_witness", stage: "publish", time: 7, mid: true },
  "r_witness.launch": {
    mission: "r_witness", stage: "depart", time: 31, mid: true,
    lines: [[17, "ESKA: Ren. You know what two taps means?", true], [20, "I've got you.", true], [21.8, "ESKA: Good.", true]],
  },
  // The first thing the market makes is a piece of paper, and it already has a name on it.
  "r_market.paper": { mission: "r_market", stage: "paper", time: 8, lines: [[3.6, "TAVI: You haven't decided yet?"], [5.6, "I haven't even seen the well."]] },
  "r_market.strip": { mission: "r_market", stage: "hour", time: 7, mid: true },
  "r_return.open": { mission: "r_return", stage: "cross", time: 9, lines: [[1.2, "ESKA'S VOICE: Passenger. Bring the ship in. I've got the dock."], [6.4, "MARO, radio: That's… No. That's a speaker."]] },
  "r_return.tap": { mission: "r_return", stage: "refuse", time: 8, mid: true },
  "r_line.open": {
    mission: "r_line", stage: "inspect", time: 9,
    lines: [[1.4, "TAVI: They want you to tell us where to land."], [3.8, "And you?"], [5, "TAVI: I'd like to learn how to be wrong without taking a city with me.", true]],
  },
  "r_line.kettle": { mission: "r_line", stage: "after", time: 9, mid: true },
  // Behind the shutter somebody laughs. He heard it.
  "r_quay.face": { mission: "r_quay", stage: "shutters", time: 6, mid: true, lines: [[4.4, "ASSESSOR: Close it.", true]] },
};
/** What is said over a picture: when, what, and whether it is said afterwards to someone who didn't watch. */
export type CueLine = readonly [number, string, true?];
export const cuesOf = (mission: string) => Object.keys(CUES).filter((c) => CUES[c].mission === mission);
/** On its way: which one, which showing of it, how far it has got and how long it is (s). */
export type Reveal = { id: string; n: number; t: number; of: number; over: boolean; /** The first thing there will be to reach, for the last picture to look at. */ to?: [number, number, number] };

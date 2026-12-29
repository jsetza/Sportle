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
  /** Counted in metres, not in things. */
  unit?: "m";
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
  "r_drop.contact": ["Shoot the incoming shard", "Hold on"],
  "r_drop.screen": ["Drive off the two interceptors", "Orris"],
  "r_drop.breach": ["Break the orbital lock", "Wait for the white joint", "Through"],
  "r_drop.storm": ["Keep Seven in the descent lane", "Hold them there", "Steady. Wait for the next pull", "Level. Hold her there"],
  "r_drop.guns": ["Silence the two harbour guns", "Wait for the drum to turn", "Hold on"],
  "r_drop.land": ["Lock your harness", "Brace", "Release on green", "Wait for the green light"],
  "r_drop.exit": ["Cut straight across the catch", "Cut straight down through the catch", "Drive them off the ramp", "Get up the beach to the basalt arch"],

  "r_shore.beach": ["Get off the beach: reach the customs wall", "Get behind something"],
  "r_shore.wall": ["Break the shield line", "Cut down the iron standard", "Hold the customs wall", "Drive them out of the circle", "The wall is yours"],
  "r_shore.port": ["Take the fleet yard", "Release the red clamp", "Walk beside the skimmer", "Drive out the yard's guard", "Take the cliff battery", "Defeat the battery captain", "Take the command spindle", "Keep the two white marks together", "Hold them there", "Two of three. Catch your breath", "All three are yours"],
  "r_shore.return": ["Hold the rail for the bomb", "Drive them out of the circle", "Defeat the remaining Guard", "Run aboard Seven", "Go to the rail terminus"],
  "r_shore.spirewake": ["Reach the blue arch", "Get out of the marked strip"],
  "r_shore.spirebase": ["Break the two clamps", "Sidestep when it clicks", "Strike its lit underside"],
  "r_shore.spirepush": ["Take the handle", "Push the bomb under the tower", "Strike the crab off the sled", "Get out of the marked strip", "Get out of the rings", "Let go and dodge out of it"],
  "r_shore.spirelock": ["Get your shoulder to it", "Lock the bomb into the cradle", "Listen"],
  "r_shore.spirerun": ["Get behind the blast doors", "Wait for the others", "Lift them up"],
  "r_shore.spirefall": ["Trigger the sun bomb", "Stay behind the doors", "Board Seven"],

  "r_crown.climb": ["Clear the boarding lane", "Hold on", "Keep the two white marks together", "Hold them there", "Wait for Tavi's fist", "Lock the bridge"],
  "r_crown.bridge": ["Hold the guard off while Tavi lifts the barrier", "Cross the bridge", "Clear the gatehouse", "Take hold of a gate wheel", "Turn it until the raised ticks meet", "Let go of the wheel", "Go in under the arch"],
  "r_crown.square": ["Break the iron standard", "Fight through to the standard", "The stairs are open"],
  "r_crown.marshal": ["Defeat Marshal Valech"],
  "r_crown.claim": ["Take the command seal", "Plant the fleet seal", "Push the handle", "Hold command until six cities answer"],
  "r_crown.record": ["Listen", "Broadcast the true record or seal it"],
  "r_crown.passage": ["Give back the boarding sabre", "Board the Pale Heron", "Hold on"],

  "r_market.paper": ["Hold the slip to the low sun", "Read the mark", "Follow Tavi to the ramp"],
  "r_market.queue": ["Roll the shade aside", "Pull the public counterweight", "Walk down with the water cart"],
  "r_market.audit": ["Take hold of a dial", "Turn it until the raised ticks meet", "Let go of the dial", "Let the foreman set them", "Lift the plate under the meter", "Listen to the foreman"],
  "r_market.hour": ["Go to the speaking booth", "Give the hour away or use it", "Listen"],

  "r_return.cross": ["Run and dodge at the edge", "Land on the lit platform", "Cross to the cabin"],
  "r_return.tow": ["Bring the two needles together", "Hold them level", "Steady. Wait for the next pull", "Go to the needles beside the opening"],
  "r_return.test": ["Ask it something", "Listen", "Think about what it said"],
  "r_return.refuse": ["Guard as the pulse reaches you", "Wait for the next pulse", "Lift out the plate that gives orders", "Listen"],

  "r_line.inspect": ["Look down the old sight", "Leave the gun", "Ask how it is", "Read the plate under the arch", "Listen"],
  "r_line.cutoff": ["Clear the officers from the wall", "Take hold of a wheel", "Turn it until the raised ticks meet", "Let go of the wheel", "It is withdrawn"],
  "r_line.vote": ["Open the packet in front of them", "Show them: one bell, one answer", "Ask all six", "Hear the six councils"],
  "r_line.descent": ["Keep the two white marks together", "Hold them there", "Steady. Wait for the next pull", "That's everybody home"],
  "r_line.after": ["Give back the customs book", "Take your seal off the order", "Open your hand", "Read the names under the windows", "Walk out to the arch", "Listen"],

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

  "banners.saddle": ["Steer between the red lamps", "Hold on", "Raise your guard"],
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
export const CUES: Readonly<Record<string, RevealDef & { mission: string; /** Not at the start of its stage: the scene says when. */ mid?: boolean; /** The world goes on while it is shown: what it shows is really happening. */ live?: boolean; lines?: readonly CueLine[] }>> = {
  // The first soldiers are on the sand, and the ground behind the port begins to open.
  "r_shore.rise": { mission: "r_drop", stage: "exit", time: 17, mid: true, live: true, lines: [[0.6, "TAVI: The ground. The ground's moving!"], [3.6, "MARO, radio: That is not a harbour light."], [6.6, "TAVI: Those aren't walls. Those are arms."], [10.2, "TAVI: It's looking at the ships."], [14.2, "COMMAND: All companies. That tower is the objective. Bring it down.", true]] },
  // The port is safe: along the wall, up the cliff, and out over everything they have taken, to the city climbing away from it.
  "r_shore.spire": { mission: "r_shore", stage: "spirewake", time: 8.4, lines: [[0.7, "TAVI: It's walking. Ren, it's walking!", true], [3.9, "MARO, radio: It's standing right over you. Do not look up.", true]] },
  "r_shore.victory": { mission: "r_shore", stage: "spirefall", time: 6, mid: true, lines: [[0.4, "MARO, radio: They're taking the whole city up."], [2.8, "TAVI: How high can you get us?"], [4.6, "MARO, radio: Get on.", true]] },
  // The sixth city has answered. Up past Seven to what is left of the hundred.
  "r_crown.victory": { mission: "r_crown", stage: "claim", time: 8, mid: true },
  "r_crown.launch": {
    mission: "r_crown", stage: "passage", time: 31, mid: true,
    lines: [[3.4, "ESKA: That gap's where Forty flew."], [17, "ESKA: Ren. Two taps. You know what it means.", true], [20.4, "You've got me.", true], [22, "ESKA: I've got you.", true]],
  },
  // The first thing the market makes is a piece of paper, and it already has a name on it.
  "r_market.paper": { mission: "r_market", stage: "paper", time: 8, lines: [[3.6, "TAVI: You haven't decided yet?"], [5.6, "I haven't even seen the well."]] },
  "r_market.strip": { mission: "r_market", stage: "hour", time: 7, mid: true },
  "r_return.open": { mission: "r_return", stage: "cross", time: 9, lines: [[1.2, "ESKA'S VOICE: Passenger. Bring the ship in. I've got the dock."], [6.4, "MARO, radio: That's… No. That's a speaker."]] },
  "r_return.tap": { mission: "r_return", stage: "refuse", time: 8, mid: true },
  // Out under the arch, and the wind through it.
  "r_line.kettle": { mission: "r_line", stage: "after", time: 9, mid: true },
};
/** What is said over a picture: when, what, and whether it is said afterwards to someone who didn't watch. */
export type CueLine = readonly [number, string, true?];
export const cuesOf = (mission: string) => Object.keys(CUES).filter((c) => CUES[c].mission === mission);
/** On its way: which one, which showing of it, how far it has got and how long it is (s). */
export type Reveal = { id: string; n: number; t: number; of: number; over: boolean; /** The first thing there will be to reach, for the last picture to look at. */ to?: [number, number, number]; /** How many times as long it takes as its own seconds say: a look at a place is given time. */ pace?: number };
/** Openings that hold the world are shown this much slower than they were drawn up. Those that play over something that is really happening keep its time. */
export const LINGER = 1.4;
/** How far along a step is, in the words the display uses: "12 m / 30 m", or "2 of 3". */
export const amount = (n: { n?: number; of?: number; unit?: "m" }) => (n.unit === "m" ? (n.n ?? 0) + " m / " + n.of + " m" : (n.n ?? 0) + " of " + n.of);

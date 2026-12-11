/**
 * Sportle Bomber Missions: the campaign as data. Four chapters, twelve missions. A new mission is
 * a new entry here (terrain recipe, weather and time of day, start, targets, places to leave
 * alone, objectives, triggers, enemy waves, flak, radio lines and the briefing card); the server
 * runs any mission from its data and the trigger system (bomber.ts) does the scripting.
 *
 * Every place, side, plane and name is fictional and only inspired by real eras and theatres. The
 * "From history" facts are short, general and kid-friendly; the Iron Fortress is made up.
 */
import type { Era, HeavyType } from "./aircraft.ts";
import type { InstantOpts, MissionDef, ObjectiveDef, Palette, Recipe, TargetDef, TargetKind, TriggerDef } from "./bomber.ts";
import { HEAVY, groundAt, buildWorld, rng } from "./bomber.ts";

const P = Math.PI;
const FIELDS: Palette = { low: [0.55, 0.5, 0.32], mid: [0.36, 0.45, 0.24], high: [0.42, 0.4, 0.3], rock: [0.45, 0.42, 0.38], snow: 9999 };
const ISLES: Palette = { low: [0.86, 0.8, 0.6], mid: [0.22, 0.46, 0.2], high: [0.3, 0.38, 0.22], rock: [0.42, 0.38, 0.33], snow: 9999 };
const EUROPE: Palette = { low: [0.46, 0.5, 0.32], mid: [0.3, 0.4, 0.22], high: [0.4, 0.4, 0.32], rock: [0.44, 0.42, 0.4], snow: 9999 };
const ARCTIC: Palette = { low: [0.36, 0.38, 0.35], mid: [0.3, 0.34, 0.31], high: [0.52, 0.52, 0.54], rock: [0.38, 0.38, 0.4], snow: 230 };

const say = (id: string, when: TriggerDef["when"], who: string, text: string, ...more: TriggerDef["then"]): TriggerDef => ({ id, when, then: [{ do: "radio", who, text }, ...more] });

export const MISSIONS: MissionDef[] = [
  // ——————————————————————————— Chapter 1 · Canvas Wings (1918) ———————————————————————————
  {
    id: "first-flight",
    chapter: 1,
    title: "First Flight",
    place: "Training field, the Western Front",
    year: "1918",
    plane: "kite",
    foe: "hornet",
    time: "noon",
    weather: { wind: [1.5, 0.5], cover: 0.25, base: 700 },
    terrain: { seed: 1101, base: 40, hills: 22, scale: 900, flats: [{ x: -2500, z: 0, r: 320, y: 40 }, { x: 1550, z: 560, r: 460, y: 38 }], palette: FIELDS, style: 0 },
    start: { x: -2700, y: 40, z: 0, h: 0, v: 0, ground: "runway" },
    home: { x: -2500, z: 0, r: 500 },
    load: { bombs: 8, practice: true },
    targets: [
      { kind: "practice", x: 1350, z: 470, group: "practice" },
      { kind: "practice", x: 1580, z: 650, group: "practice" },
      { kind: "practice", x: 1800, z: 500, group: "practice" },
    ],
    avoid: [{ kind: "farm", x: 1550, z: 1180, r: 140 }],
    rings: [
      [-1700, 130, 0],
      [-900, 170, 220],
      [-100, 190, 520],
      [600, 160, 520],
    ],
    objectives: [
      { id: "takeoff", text: "Throttle up and take off", primary: true, kind: "takeoff" },
      { id: "rings", text: "Fly through the four yellow rings", primary: true, kind: "rings" },
      { id: "bomb", text: "Hit two practice targets", primary: true, kind: "destroy", group: "practice", count: 2 },
      { id: "all", text: "Bonus: hit all three targets", primary: false, kind: "destroy", group: "practice" },
      { id: "farm", text: "Bonus: leave the farm alone", primary: false, kind: "avoid" },
    ],
    triggers: [
      say("hello", { on: "start" }, "Instructor", "Welcome aboard, rookie! Push the throttle up and roll down the runway."),
      say("up", { on: "objective", id: "takeoff" }, "Instructor", "Lovely lift-off! Now fly through the yellow rings."),
      say("rings", { on: "objective", id: "rings" }, "Instructor", "Open the BOMB BAY, then hold BOMBSIGHT to look down. Drop when the marker sits on a ring."),
      say("one", { on: "destroyed", group: "practice", count: 1 }, "Observer", "Smoke on the ring! One more."),
    ],
    waves: {},
    flak: [],
    par: 260,
    briefing: "Your first flight in a canvas biplane. Taxi, take off, fly the ring course, then drop practice bombs (flour sacks!) on the painted rings.",
    history: "In 1918 bomber crews trained in open cockpits, dropping practice bombs on painted rings while the observer aimed by eye through a simple sight.",
    music: "march",
    intro: "Spring 1918 · a grass airfield behind the lines",
    special: "none",
  },
  {
    id: "supply-line",
    chapter: 1,
    title: "Supply Line",
    place: "Rail junction, the Western Front",
    year: "1918",
    plane: "kite",
    foe: "hornet",
    time: "dawn",
    weather: { wind: [-2, 1], cover: 0.35, base: 650 },
    terrain: { seed: 1203, base: 50, hills: 30, scale: 800, flats: [{ x: 1800, z: -400, r: 380, y: 48 }, { x: 1700, z: -1150, r: 300, y: 48 }], palette: FIELDS, style: 0 },
    start: { x: -3200, y: 380, z: -500, h: 0, v: 52 },
    home: { x: -3200, z: -500, r: 700 },
    load: { bombs: 10 },
    targets: [
      { kind: "depot", x: 1700, z: -460, group: "depot" },
      { kind: "depot", x: 1880, z: -330, group: "depot" },
      { kind: "depot", x: 1960, z: -520, group: "depot" },
      { kind: "railcar", x: 700, z: -1150, group: "train", path: [[700, -1150], [2900, -1150]], speed: 5 },
      { kind: "railcar", x: 670, z: -1150, group: "train", path: [[670, -1150], [2870, -1150]], speed: 5 },
      { kind: "railcar", x: 640, z: -1150, group: "train", path: [[640, -1150], [2840, -1150]], speed: 5 },
      { kind: "railcar", x: 610, z: -1150, group: "train", path: [[610, -1150], [2810, -1150]], speed: 5 },
    ],
    avoid: [{ kind: "village", x: 2050, z: 380, r: 220 }],
    objectives: [
      { id: "depot", text: "Destroy the three supply depots", primary: true, kind: "destroy", group: "depot" },
      { id: "train", text: "Bonus: stop all four rail cars", primary: false, kind: "destroy", group: "train" },
      { id: "village", text: "Bonus: leave the village alone", primary: false, kind: "avoid" },
    ],
    triggers: [
      say("hello", { on: "start" }, "Observer", "Depots by the junction, dead ahead. Mind the village to the north."),
      { id: "move", when: { on: "time", t: 5 }, then: [{ do: "move", group: "train" }] },
      say("fighters", { on: "zone", x: 1800, z: -400, r: 1700 }, "Observer", "Two Hornets above us! Gunner, watch the tail!", { do: "spawn", wave: "hornets" }),
      say("train", { on: "time", t: 30 }, "Observer", "A supply train is rolling along the line to the south."),
      say("done", { on: "destroyed", group: "depot" }, "Observer", "Depots are dust! Grand work.", { do: "checkpoint" }),
    ],
    waves: { hornets: { fighters: [{ type: "hornet", n: 2, from: "ahead", dist: 900 }] } },
    flak: [{ x: 1800, z: -400, r: 650, power: 0.4 }],
    par: 300,
    briefing: "The Iron Pact keeps its front supplied from depots at a rail junction. Bomb the depots, and the train if you can. Two Hornet fighters guard the junction.",
    history: "Early bombers carried small bombs in racks under the wings; the observer let them go by pulling a cable.",
    music: "march",
    intro: "Dawn · the rail junction",
    special: "none",
  },
  {
    id: "balloons",
    chapter: 1,
    title: "The Observation Balloons",
    place: "Balloon line, the Western Front",
    year: "1918",
    plane: "kite",
    foe: "hornet",
    time: "noon",
    weather: { wind: [2, 0], cover: 0.4, base: 800 },
    terrain: { seed: 1307, base: 60, hills: 35, scale: 700, palette: FIELDS, style: 0 },
    start: { x: -3000, y: 300, z: 0, h: 0, v: 52 },
    home: { x: -3000, z: 0, r: 700 },
    load: { bombs: 2, rockets: 12 },
    targets: [
      { kind: "balloon", x: 900, z: -700, y: 260, group: "balloons" },
      { kind: "balloon", x: 1800, z: 150, y: 300, group: "balloons" },
      { kind: "balloon", x: 2700, z: 900, y: 260, group: "balloons" },
    ],
    avoid: [{ kind: "farm", x: 1900, z: -700, r: 140 }],
    objectives: [
      { id: "balloons", text: "Bring down all three balloons with rockets", primary: true, kind: "destroy", group: "balloons" },
      { id: "quick", text: "Bonus: within 4 minutes", primary: false, kind: "time", t: 240 },
      { id: "farm", text: "Bonus: leave the farm alone", primary: false, kind: "avoid" },
    ],
    triggers: [
      say("hello", { on: "start" }, "Observer", "Three balloons are spotting our troops. Fly at their height, line up, and fire ROCKETS."),
      say("fighters", { on: "destroyed", group: "balloons", count: 1 }, "Observer", "One down, and they've noticed! Hornets coming.", { do: "spawn", wave: "hornets" }),
      say("two", { on: "destroyed", group: "balloons", count: 2 }, "Observer", "Two down! The last one is north-east.", { do: "checkpoint" }),
    ],
    waves: { hornets: { fighters: [{ type: "hornet", n: 2, from: "behind", dist: 800 }] } },
    flak: [{ x: 1800, z: 150, r: 500, power: 0.25 }],
    par: 260,
    briefing: "Tethered balloons let Iron Pact spotters watch our lines. Bring all three down with the wing rockets before they spot the troops. The balloon crews have parachutes.",
    history: "Tethered observation balloons let spotters see for miles. Some 1918 planes carried early rockets to use against them.",
    music: "march",
    intro: "Noon · the balloon line",
    special: "rockets",
  },
  // ——————————————————————————— Chapter 2 · Pacific Thunder (1942) ———————————————————————————
  {
    id: "carrier-strike",
    chapter: 2,
    title: "Carrier Strike",
    place: "Open ocean, the Pacific",
    year: "1942",
    plane: "pelican",
    foe: "gadfly",
    time: "noon",
    weather: { wind: [3, -1], cover: 0.6, base: 520 },
    terrain: { seed: 2101, base: -80, hills: 15, scale: 900, islands: [{ x: 600, z: -2400, r: 500, top: 140 }, { x: -1200, z: 2600, r: 380, top: 90 }], palette: ISLES, style: 0 },
    start: { x: -3300, y: 22.5, z: 0, h: 0, v: 0, ground: "deck" },
    home: { x: -3200, z: 0, r: 500 },
    load: { bombs: 4, torpedoes: 1 },
    targets: [
      { kind: "carrier", x: -3200, z: 0, h: 0, group: "home", friendly: true },
      { kind: "carrier", x: 2300, z: 1100, h: -0.2, group: "carriers", hidden: true, path: [[2300, 1100], [3600, 850]], speed: 5 },
      { kind: "carrier", x: 2700, z: 1600, h: -0.2, group: "carriers", hidden: true, path: [[2700, 1600], [4000, 1350]], speed: 5 },
      { kind: "cruiser", x: 2000, z: 1500, h: -0.2, group: "escorts", hidden: true, path: [[2000, 1500], [3300, 1250]], speed: 5 },
      { kind: "cruiser", x: 2900, z: 900, h: -0.2, group: "escorts", hidden: true, path: [[2900, 900], [4200, 650]], speed: 5 },
    ],
    avoid: [{ kind: "hospital", x: 1500, z: 400, r: 180 }],
    objectives: [
      { id: "takeoff", text: "Launch from your carrier", primary: true, kind: "takeoff" },
      { id: "find", text: "Find the Iron Pact fleet in the clouds", primary: true, kind: "reach", zone: { x: 1700, z: 1000, r: 1500 } },
      { id: "carrier", text: "Sink an Iron Pact carrier (dive-bomb or torpedo)", primary: true, kind: "destroy", group: "carriers", count: 1 },
      { id: "home", text: "Return to your carrier", primary: true, kind: "rtb" },
      { id: "both", text: "Bonus: sink both carriers", primary: false, kind: "destroy", group: "carriers" },
      { id: "hospital", text: "Bonus: leave the hospital ship alone", primary: false, kind: "avoid" },
    ],
    triggers: [
      say("hello", { on: "start" }, "Deck chief", "Throttle up, Pelican! You're clear to launch."),
      say("up", { on: "objective", id: "takeoff" }, "Navigator", "Scouts saw the fleet east-north-east, under the clouds. Watch for the white hospital ship."),
      say("found", { on: "zone", x: 1700, z: 1000, r: 1500 }, "Navigator", "Fleet spotted through the clouds! Two carriers, two cruisers.", { do: "show", group: "carriers" }, { do: "show", group: "escorts" }, { do: "move", group: "carriers" }, { do: "move", group: "escorts" }, { do: "spawn", wave: "cap" }, { do: "checkpoint" }),
      say("sunk", { on: "destroyed", group: "carriers", count: 1 }, "Gunner", "She's listing! Her crew are into the boats. Let's head home.", { do: "checkpoint" }),
    ],
    waves: { cap: { fighters: [{ type: "gadfly", n: 2, from: "ahead", dist: 1100 }], escorts: 1 } },
    flak: [],
    par: 330,
    briefing: "Launch from your carrier, find the Iron Pact fleet hiding in the clouds, and sink a carrier: a steep dive with bombs, or a low, slow, level torpedo run. Then fly home to the deck.",
    history: "In 1942 aircraft carriers turned the ocean into the biggest battlefield. Fleets searched for each other through clouds and squalls, guided by scouts and radio.",
    music: "swing",
    intro: "1942 · the flight deck at noon",
    special: "torpedo",
    dive: true,
  },
  {
    id: "island-airfield",
    chapter: 2,
    title: "Island Airfield",
    place: "Coral island, the Pacific",
    year: "1942",
    plane: "pelican",
    foe: "gadfly",
    time: "dawn",
    weather: { wind: [-2, -2], cover: 0.4, base: 700 },
    terrain: { seed: 2203, base: -70, hills: 12, scale: 900, islands: [{ x: 1500, z: 0, r: 1150, top: 110 }, { x: -2000, z: -2400, r: 400, top: 80 }], flats: [{ x: 1500, z: 0, r: 480, y: 22 }], palette: ISLES, style: 0 },
    start: { x: -3300, y: 450, z: -300, h: 0.08, v: 88 },
    home: { x: -3300, z: -300, r: 700 },
    load: { bombs: 8 },
    targets: [
      { kind: "runway", x: 1250, z: 0, h: 0, group: "runway" },
      { kind: "runway", x: 1500, z: 0, h: 0, group: "runway" },
      { kind: "runway", x: 1750, z: 0, h: 0, group: "runway" },
      { kind: "parked", x: 1350, z: 160, h: P / 2, group: "planes" },
      { kind: "parked", x: 1450, z: 170, h: P / 2, group: "planes" },
      { kind: "parked", x: 1550, z: 165, h: P / 2, group: "planes" },
      { kind: "parked", x: 1650, z: 175, h: P / 2, group: "planes" },
      { kind: "hangar", x: 1500, z: 280, h: 0, group: "hangar" },
      { kind: "battery", x: 1150, z: -260, group: "guns" },
      { kind: "battery", x: 1850, z: 260, group: "guns" },
    ],
    avoid: [{ kind: "lighthouse", x: 2600, z: -650, r: 110 }],
    objectives: [
      { id: "runway", text: "Crater all three runway sections", primary: true, kind: "destroy", group: "runway" },
      { id: "planes", text: "Bonus: wreck the four parked planes before they launch", primary: false, kind: "destroy", group: "planes" },
      { id: "light", text: "Bonus: leave the lighthouse alone", primary: false, kind: "avoid" },
    ],
    triggers: [
      say("hello", { on: "start" }, "Navigator", "Island dead ahead. The runway runs east to west: fly along it and drop a stick."),
      say("seen", { on: "zone", x: 1500, z: 0, r: 2000 }, "Gunner", "They've spotted us: pilots are running to their planes!"),
      say("launch", { on: "time", t: 75 }, "Gunner", "The parked planes are taking off!", { do: "launch", group: "planes", type: "gadfly" }),
      say("done", { on: "destroyed", group: "runway" }, "Navigator", "Runway's out of action! Nobody's landing there today.", { do: "checkpoint" }),
    ],
    waves: {},
    flak: [{ x: 1500, z: 0, r: 800, power: 0.5 }],
    par: 260,
    briefing: "An Iron Pact airfield on a coral island. Crater the runway, and wreck the parked planes before their pilots can launch. Leave the lighthouse on the point alone.",
    history: "Island airstrips were often built from crushed coral. Crews could fill bomb craters within hours, so a quick, accurate strike mattered.",
    music: "swing",
    intro: "Dawn · a coral island",
    special: "none",
  },
  {
    id: "typhoon-convoy",
    chapter: 2,
    title: "Typhoon Convoy",
    place: "Stormy sea, the Pacific",
    year: "1942",
    plane: "pelican",
    foe: "gadfly",
    time: "dusk",
    weather: { wind: [6, 2.5], cover: 0.75, base: 380, storm: true },
    terrain: { seed: 2307, base: -90, hills: 10, scale: 900, islands: [{ x: -2600, z: 2200, r: 450, top: 120 }], palette: ISLES, style: 0 },
    start: { x: -3200, y: 300, z: 300, h: 0, v: 88 },
    home: { x: -3200, z: 300, r: 700 },
    load: { bombs: 4, torpedoes: 2 },
    targets: [
      { kind: "cargo", x: 300, z: -700, h: 0, group: "convoy", path: [[300, -700], [3800, -700]], speed: 6 },
      { kind: "cargo", x: 600, z: -450, h: 0, group: "convoy", path: [[600, -450], [4100, -450]], speed: 6 },
      { kind: "cargo", x: 100, z: -300, h: 0, group: "convoy", path: [[100, -300], [3600, -300]], speed: 6 },
      { kind: "cargo", x: 450, z: -100, h: 0, group: "convoy", path: [[450, -100], [3950, -100]], speed: 6 },
      { kind: "cruiser", x: 800, z: -900, h: 0, group: "escort", path: [[800, -900], [4300, -900]], speed: 6 },
    ],
    avoid: [{ kind: "hospital", x: -200, z: 350, r: 170 }],
    objectives: [
      { id: "sink", text: "Sink two supply ships", primary: true, kind: "destroy", group: "convoy", count: 2 },
      { id: "all", text: "Bonus: sink all four supply ships", primary: false, kind: "destroy", group: "convoy" },
      { id: "hospital", text: "Bonus: leave the hospital ship alone", primary: false, kind: "avoid" },
    ],
    triggers: [
      say("hello", { on: "start" }, "Navigator", "Typhoon weather! The convoy is south-east. Torpedoes: low, slow and level, or they break up."),
      { id: "move", when: { on: "start" }, then: [{ do: "move", group: "convoy" }, { do: "move", group: "escort" }] },
      say("fighters", { on: "time", t: 70 }, "Gunner", "Fighters dropping out of the storm clouds!", { do: "spawn", wave: "storm" }),
      say("one", { on: "destroyed", group: "convoy", count: 1 }, "Gunner", "One supply ship is listing. Her crew are safe in the boats.", { do: "checkpoint" }),
    ],
    waves: { storm: { fighters: [{ type: "gadfly", n: 2, from: "behind", dist: 900 }] } },
    flak: [],
    par: 300,
    briefing: "A supply convoy is running through a typhoon at dusk. Sink two supply ships with torpedoes or bombs. A hospital ship sails nearby: leave it alone.",
    history: "Torpedo bombers had to fly low, slow and level for the torpedo to enter the water cleanly and run true.",
    music: "swing",
    intro: "Dusk · a typhoon at sea",
    special: "torpedo",
  },
  // ——————————————————————————— Chapter 3 · Fortress Europe (1943–44) ———————————————————————————
  {
    id: "long-run",
    chapter: 3,
    title: "The Long Run",
    place: "Factory valley, Europe",
    year: "1943",
    plane: "thunderhead",
    foe: "gadfly",
    time: "noon",
    weather: { wind: [4, 1], cover: 0.35, base: 1700 },
    terrain: { seed: 3101, base: 90, hills: 60, scale: 1000, flats: [{ x: 2400, z: 0, r: 450, y: 80 }, { x: -3600, z: 0, r: 400, y: 80 }], palette: EUROPE, style: 0 },
    start: { x: -3600, y: 1100, z: 0, h: 0, v: 92 },
    home: { x: -3500, z: 0, r: 800 },
    load: { bombs: 12 },
    targets: [
      { kind: "factory", x: 2300, z: -120, h: 0, group: "factory" },
      { kind: "factory", x: 2450, z: 60, h: 0, group: "factory" },
      { kind: "factory", x: 2600, z: -60, h: 0, group: "factory" },
    ],
    avoid: [{ kind: "village", x: 2400, z: 950, r: 260 }],
    objectives: [
      { id: "factory", text: "Bomb the three factory halls", primary: true, kind: "destroy", group: "factory" },
      { id: "home", text: "Fly home", primary: true, kind: "rtb" },
      { id: "wings", text: "Bonus: bring the whole formation home", primary: false, kind: "wings" },
      { id: "village", text: "Bonus: leave the village alone", primary: false, kind: "avoid" },
    ],
    triggers: [
      say("hello", { on: "start" }, "Navigator", "Formation's tight, escorts on station. Factory halls are 6 kilometres east."),
      say("bandits", { on: "time", t: 35 }, "Tail gunner", "Bandits, six o'clock high!", { do: "spawn", wave: "first" }),
      say("flak", { on: "zone", x: 2400, z: 0, r: 1700 }, "Navigator", "Flak ahead. Hold steady, bay open, eyes on the sight.", { do: "checkpoint" }),
      say("home", { on: "destroyed", group: "factory" }, "Navigator", "Bombs on target! Turn for home.", { do: "spawn", wave: "second" }, { do: "checkpoint" }),
    ],
    waves: { start: { escorts: 2, wings: 2 }, first: { fighters: [{ type: "gadfly", n: 2, from: "behind", dist: 1000 }] }, second: { fighters: [{ type: "gadfly", n: 2, from: "left", dist: 1100 }] } },
    flak: [{ x: 2450, z: 0, r: 1200, power: 1 }],
    par: 330,
    briefing: "A long formation run to a tank factory. Hold the formation, survive the flak, bomb the three halls and fly everyone home. A second phone can join as your tail gunner.",
    history: "Heavy bombers flew in tight 'box' formations so their gunners could help protect each other.",
    music: "night",
    intro: "1943 · a bomber formation over the clouds",
    special: "none",
  },
  {
    id: "bouncing-bomb",
    chapter: 3,
    title: "Bouncing Bomb",
    place: "Reservoir valley, Europe",
    year: "1943",
    plane: "thunderhead",
    foe: "gadfly",
    time: "night",
    weather: { wind: [0.5, 0], cover: 0.2, base: 1400 },
    terrain: { seed: 3203, base: 150, hills: 50, scale: 800, rivers: [{ pts: [[-4800, 0], [-1500, 0], [1500, 0], [4800, 200]], w: 330, depth: 25 }], palette: EUROPE, style: 0 },
    solids: [{ kind: "dam", x: 1500, y: 32, z: 0, hx: 14, hy: 32, hz: 380, yaw: 0 }],
    start: { x: -3600, y: 260, z: 0, h: 0, v: 85 },
    home: { x: -3600, z: 0, r: 800 },
    load: { bombs: 0, skips: 3 },
    targets: [
      { kind: "dam", x: 1500, z: 0, y: 6, group: "dam" },
      { kind: "battery", x: 1650, z: -820, group: "guns" },
      { kind: "battery", x: 1650, z: 820, group: "guns" },
      { kind: "searchlight", x: 1250, z: -800, group: "lights" },
      { kind: "searchlight", x: 1250, z: 800, group: "lights" },
    ],
    avoid: [{ kind: "village", x: 2900, z: 650, r: 230 }],
    objectives: [
      { id: "dam", text: "Breach the dam with skip-bombs", primary: true, kind: "destroy", group: "dam" },
      { id: "guns", text: "Bonus: silence both gun batteries", primary: false, kind: "destroy", group: "guns" },
      { id: "village", text: "Bonus: leave the village below the dam alone", primary: false, kind: "avoid" },
    ],
    triggers: [
      say("hello", { on: "start" }, "Bomb aimer", "Down to the lake, skipper. The window light turns green at the right height and speed: then SKIP BOMB."),
      say("lake", { on: "zone", x: -400, z: 0, r: 900 }, "Bomb aimer", "Steady… lower… hold it there.", { do: "checkpoint" }),
      say("hit", { on: "destroyed", group: "guns", count: 1 }, "Tail gunner", "One gun battery quiet!"),
      say("breach", { on: "destroyed", group: "dam" }, "Bomb aimer", "She's breached! Water's pouring through the empty spillway. Climb away!"),
    ],
    waves: { late: { fighters: [{ type: "gadfly", n: 1, from: "behind", dist: 900 }] } },
    flak: [{ x: 1500, z: 0, r: 700, power: 0.5 }],
    lights: [
      { x: 1250, z: -800 },
      { x: 1250, z: 800 },
    ],
    par: 300,
    briefing: "A night raid on a reservoir dam. Fly down the lake at exactly the right height and speed, and the skip-bomb bounces across the water into the dam. The valley below was cleared of people long before.",
    history: "A bouncing bomb skipped across water like a flat stone. It only worked dropped at an exact low height and speed, so crews practised for weeks.",
    music: "night",
    intro: "Night · a reservoir under the moon",
    special: "skip",
  },
  {
    id: "bridge",
    chapter: 3,
    title: "Bridge Too Far",
    place: "River crossing, Europe",
    year: "1944",
    plane: "thunderhead",
    foe: "gadfly",
    time: "dusk",
    weather: { wind: [-3, 2], cover: 0.45, base: 900 },
    terrain: { seed: 3307, base: 80, hills: 30, scale: 900, rivers: [{ pts: [[1500, -4800], [1500, -1000], [1520, 1000], [1450, 4800]], w: 110, depth: 15 }], palette: EUROPE, style: 0 },
    solids: [{ kind: "bridge", x: 1500, y: 77, z: 0, hx: 9, hy: 3, hz: 170, yaw: P / 2 }],
    start: { x: -3200, y: 300, z: 0, h: 0, v: 92 },
    home: { x: -3200, z: 0, r: 800 },
    load: { bombs: 12 },
    targets: [
      { kind: "bridge", x: 1500, z: 0, y: 80, h: P / 2, group: "bridge" },
      ...[0, 1, 2, 3, 4, 5].map((k): TargetDef => ({ kind: "tank", x: 3600 + k * 45, z: 8, h: P, group: "column", path: [[3600 + k * 45, 8], [1500 + 200 + k * 45, 8], [1500 - 300 + k * 45, 8], [-1000, 8]], speed: 6 })),
      { kind: "battery", x: 1700, z: -250, group: "guns" },
      { kind: "battery", x: 1300, z: 250, group: "guns" },
    ],
    avoid: [{ kind: "village", x: 1250, z: 950, r: 240 }],
    objectives: [
      { id: "bridge", text: "Destroy the bridge before the armoured column crosses", primary: true, kind: "destroy", group: "bridge" },
      { id: "tanks", text: "Bonus: stop three tanks", primary: false, kind: "destroy", group: "column", count: 3 },
      { id: "village", text: "Bonus: leave the village alone", primary: false, kind: "avoid" },
    ],
    triggers: [
      say("hello", { on: "start" }, "Navigator", "An armoured column is heading for the bridge. Go in low and drop across it, then stop the tanks."),
      { id: "roll", when: { on: "start" }, then: [{ do: "move", group: "column" }] },
      say("down", { on: "destroyed", group: "bridge" }, "Navigator", "Bridge is down! The column's stuck on the far bank.", { do: "halt", group: "column" }, { do: "checkpoint" }),
      say("near", { on: "reached", group: "column", x: 2200, z: 0, r: 120 }, "Navigator", "Tanks are nearly at the bridge! Hurry!"),
      { id: "crossed", when: { on: "reached", group: "column", x: 1300, z: 0, r: 120 }, then: [{ do: "fail", why: "The column crossed the bridge" }] },
      say("fighters", { on: "time", t: 60 }, "Tail gunner", "Fighters from the south!", { do: "spawn", wave: "south" }),
    ],
    waves: { south: { fighters: [{ type: "gadfly", n: 2, from: "right", dist: 1000 }] } },
    flak: [{ x: 1500, z: 0, r: 650, power: 0.6 }],
    par: 240,
    briefing: "An Iron Pact armoured column is racing for the only bridge over the river. Destroy the bridge before the tanks cross, then stop as many as you can.",
    history: "Bridges were hard targets: narrow, strong and often defended. Low attacks were more accurate but riskier.",
    music: "night",
    intro: "Dusk · the river crossing",
    special: "none",
  },
  // ——————————————————————————— Chapter 4 · Northern Lights (1944–1950s) ———————————————————————————
  {
    id: "arctic-convoy",
    chapter: 4,
    title: "Arctic Convoy",
    place: "Northern sea",
    year: "1944",
    plane: "pelican",
    foe: "gadfly",
    time: "dawn",
    weather: { wind: [-4, -1], cover: 0.5, base: 600 },
    terrain: { seed: 4101, base: 120, hills: 80, scale: 900, ridges: 300, coast: { nx: 0, nz: -1, at: 1200, width: 400 }, palette: ARCTIC, style: 2 },
    start: { x: -3200, y: 400, z: -2000, h: 0, v: 88 },
    home: { x: -3200, z: -2000, r: 700 },
    load: { bombs: 10 },
    targets: [
      { kind: "convoy", x: -800, z: -2600, h: 0, group: "convoy", friendly: true, path: [[-800, -2600], [4000, -2600]], speed: 5 },
      { kind: "convoy", x: -500, z: -2350, h: 0, group: "convoy", friendly: true, path: [[-500, -2350], [4300, -2350]], speed: 5 },
      { kind: "convoy", x: -1100, z: -2300, h: 0, group: "convoy", friendly: true, path: [[-1100, -2300], [3700, -2300]], speed: 5 },
      { kind: "convoy", x: -700, z: -2050, h: 0, group: "convoy", friendly: true, path: [[-700, -2050], [4100, -2050]], speed: 5 },
      { kind: "sub", x: 300, z: -3100, h: 0.4, group: "subs", tag: "sub1", hidden: true },
      { kind: "sub", x: 1100, z: -1750, h: -0.6, group: "subs", tag: "sub2", hidden: true },
      { kind: "sub", x: 1900, z: -3000, h: 2.6, group: "subs", tag: "sub3", hidden: true },
    ],
    avoid: [{ kind: "lighthouse", x: 1500, z: -1150, r: 110 }],
    objectives: [
      { id: "subs", text: "Sink the three submarines as they surface", primary: true, kind: "destroy", group: "subs" },
      { id: "keep", text: "Keep at least three convoy ships afloat", primary: true, kind: "protect", group: "convoy", count: 3 },
      { id: "all", text: "Bonus: lose no convoy ships", primary: false, kind: "protect", group: "convoy", count: 4 },
      { id: "light", text: "Bonus: leave the lighthouse alone", primary: false, kind: "avoid" },
    ],
    triggers: [
      say("hello", { on: "start" }, "Navigator", "Four of our supply ships are sailing east. Submarines will surface to aim at them: sink them fast."),
      { id: "move", when: { on: "start" }, then: [{ do: "move", group: "convoy" }] },
      say("s1", { on: "time", t: 20 }, "Gunner", "Periscope! A submarine is surfacing south of the convoy!", { do: "show", group: "sub1" }),
      say("s2", { on: "time", t: 80 }, "Gunner", "Another one, north of the convoy, near the coast!", { do: "show", group: "sub2" }, { do: "checkpoint" }),
      say("s3", { on: "time", t: 140 }, "Gunner", "The last submarine is surfacing ahead of the convoy!", { do: "show", group: "sub3" }, { do: "checkpoint" }),
      say("fighters", { on: "time", t: 100 }, "Gunner", "Fighters from the coast!", { do: "spawn", wave: "coast" }),
    ],
    waves: { coast: { fighters: [{ type: "gadfly", n: 2, from: "left", dist: 1000 }] } },
    flak: [],
    par: 300,
    briefing: "Escort a supply convoy through icy northern seas. Iron Pact submarines will surface one after another to aim at the ships: sink each one before it can attack.",
    history: "Supply convoys sailed through icy northern seas, and aircraft hunted the submarines that surfaced to recharge their batteries.",
    music: "arctic",
    intro: "1944 · dawn over the northern sea",
    special: "none",
  },
  {
    id: "radar-shield",
    chapter: 4,
    title: "Radar Shield",
    place: "Fjord, the far north",
    year: "1950s",
    plane: "arrowhead",
    foe: "dart",
    time: "night",
    weather: { wind: [1, -2], cover: 0.3, base: 1300 },
    terrain: { seed: 4203, base: 260, hills: 90, scale: 900, ridges: 420, rivers: [{ pts: [[-4800, 300], [-2000, 0], [0, 300], [2000, -100], [4800, 200]], w: 260, depth: 40 }], flats: [{ x: -1500, z: 520, r: 70, y: 170 }, { x: 0, z: -190, r: 70, y: 160 }, { x: 1300, z: 430, r: 70, y: 180 }, { x: 2800, z: -260, r: 70, y: 170 }], palette: ARCTIC, style: 2 },
    start: { x: -3800, y: 700, z: 300, h: 0, v: 150 },
    home: { x: -3800, z: 300, r: 800 },
    load: { bombs: 8, rockets: 12 },
    targets: [
      { kind: "radar", x: -1500, z: 520, group: "radar" },
      { kind: "radar", x: 0, z: -190, group: "radar" },
      { kind: "radar", x: 1300, z: 430, group: "radar" },
      { kind: "radar", x: 2800, z: -260, group: "radar" },
      { kind: "searchlight", x: -600, z: -220, group: "lights" },
      { kind: "searchlight", x: 700, z: 760, group: "lights" },
      { kind: "searchlight", x: 2100, z: -720, group: "lights" },
      { kind: "battery", x: 800, z: -200, group: "guns" },
    ],
    avoid: [{ kind: "village", x: -2400, z: -560, r: 200 }],
    objectives: [
      { id: "radar", text: "Knock out the four radar towers", primary: true, kind: "destroy", group: "radar" },
      { id: "lights", text: "Bonus: put out the three searchlights", primary: false, kind: "destroy", group: "lights" },
      { id: "village", text: "Bonus: leave the fishing village alone", primary: false, kind: "avoid" },
    ],
    triggers: [
      say("hello", { on: "start" }, "Navigator", "Four radar towers along the fjord. Stay low between the cliffs: rockets or bombs. FLARES if a fighter gets on our tail."),
      say("lights", { on: "zone", x: -600, z: 0, r: 1300 }, "Navigator", "Searchlights! While they hold us, the flak is sharper.", { do: "checkpoint" }),
      say("jets", { on: "destroyed", group: "radar", count: 2 }, "Gunner", "Two jets scrambling from the north!", { do: "spawn", wave: "jets" }, { do: "checkpoint" }),
    ],
    waves: { jets: { fighters: [{ type: "dart", n: 2, from: "behind", dist: 1300 }] } },
    flak: [{ x: 600, z: 100, r: 1600, power: 0.5 }],
    lights: [
      { x: -600, z: -220 },
      { x: 700, z: 760 },
      { x: 2100, z: -720 },
    ],
    par: 260,
    briefing: "A chain of radar towers watches over a long fjord. Fly the fjord at night under the searchlights and knock out all four towers in your Arrowhead jet bomber.",
    history: "Early radar stations could spot aircraft from far away, so crews flew low through valleys and fjords to stay hidden.",
    music: "arctic",
    intro: "1950s · night over the fjord",
    special: "rockets",
  },
  {
    id: "iron-fortress",
    chapter: 4,
    title: "The Iron Fortress",
    place: "Mountain fortress (made up!)",
    year: "1950s",
    plane: "arrowhead",
    foe: "dart",
    time: "dusk",
    weather: { wind: [2, 1], cover: 0.4, base: 1500 },
    terrain: { seed: 4307, base: 160, hills: 90, scale: 1000, ridges: 250, peaks: [{ x: 2000, z: 0, r: 1000, top: 720 }], flats: [{ x: 2000, z: 0, r: 260, y: 720 }, { x: 600, z: -900, r: 120, y: 200 }, { x: 700, z: 900, r: 120, y: 200 }], palette: ARCTIC, style: 2 },
    start: { x: -3600, y: 900, z: 0, h: 0, v: 150 },
    home: { x: -3600, z: 0, r: 800 },
    load: { bombs: 12, rockets: 16 },
    targets: [
      { kind: "radar", x: 600, z: -900, group: "radar" },
      { kind: "radar", x: 700, z: 900, group: "radar" },
      { kind: "tower", x: 1880, z: -150, group: "towers", hidden: true },
      { kind: "tower", x: 2120, z: 150, group: "towers", hidden: true },
      { kind: "battery", x: 1800, z: 180, group: "guns" },
      { kind: "battery", x: 2200, z: -180, group: "guns" },
      { kind: "battery", x: 2000, z: 330, group: "guns" },
      { kind: "core", x: 2000, z: 0, group: "core", shield: true },
    ],
    avoid: [{ kind: "village", x: -500, z: 1700, r: 240 }],
    objectives: [
      { id: "radar", text: "Stage 1: knock out the two radar dishes", primary: true, kind: "destroy", group: "radar" },
      { id: "towers", text: "Stage 2: destroy the shield towers", primary: true, kind: "destroy", group: "towers", hidden: true },
      { id: "core", text: "Stage 3: destroy the prototype core", primary: true, kind: "destroy", group: "core", hidden: true },
      { id: "guns", text: "Bonus: silence the three gun batteries", primary: false, kind: "destroy", group: "guns" },
      { id: "village", text: "Bonus: leave the valley village alone", primary: false, kind: "avoid" },
    ],
    triggers: [
      say("hello", { on: "start" }, "Command", "The Iron Pact's giant prototype sits on that mountain. Radar first, then the shield towers, then the core. Sportle squadron, go!"),
      say("cap", { on: "time", t: 40 }, "Gunner", "Jets climbing off the mountain!", { do: "spawn", wave: "cap" }),
      say("stage2", { on: "destroyed", group: "radar" }, "Command", "Radar's blind! Shield towers are on the summit.", { do: "show", group: "towers" }, { do: "objective", id: "towers" }, { do: "checkpoint" }),
      say("stage3", { on: "destroyed", group: "towers" }, "Command", "Shield's down! Hit the core with everything!", { do: "unshield", group: "core" }, { do: "objective", id: "core" }, { do: "spawn", wave: "last" }, { do: "checkpoint" }),
      { id: "boom", when: { on: "destroyed", group: "core" }, then: [{ do: "callout", text: "THE IRON FORTRESS FALLS!" }, { do: "radio", who: "Command", text: "Prototype destroyed! The crew got clear in time. Bring it home, Sportle squadron." }] },
    ],
    waves: { start: { escorts: 2 }, cap: { fighters: [{ type: "dart", n: 2, from: "ahead", dist: 1400 }] }, last: { fighters: [{ type: "dart", n: 2, from: "behind", dist: 1300 }] } },
    flak: [{ x: 2000, z: 0, r: 1100, power: 0.7 }],
    par: 330,
    briefing: "The finale. The Iron Pact has built a giant (and quite silly) prototype weapon inside a mountain fortress. Take it down in stages: radar, then the shield towers, then the core.",
    history: "Early jet bombers of the 1950s flew far faster than the propeller bombers of just ten years before. (The Iron Fortress itself is made up!)",
    music: "finale",
    intro: "Dusk · the Iron Fortress",
    special: "rockets",
  },
];
export const CHAPTERS: { n: 1 | 2 | 3 | 4; title: string; years: string; missions: string[] }[] = [
  { n: 1, title: "Canvas Wings", years: "1918", missions: ["first-flight", "supply-line", "balloons"] },
  { n: 2, title: "Pacific Thunder", years: "1942", missions: ["carrier-strike", "island-airfield", "typhoon-convoy"] },
  { n: 3, title: "Fortress Europe", years: "1943–44", missions: ["long-run", "bouncing-bomb", "bridge"] },
  { n: 4, title: "Northern Lights", years: "1944–1950s", missions: ["arctic-convoy", "radar-shield", "iron-fortress"] },
];
export const ORDER = CHAPTERS.flatMap((c) => c.missions);
export const missionById = (id: string) => MISSIONS.find((m) => m.id === id);

// ——————————————————————————— Instant Action ———————————————————————————
export const ERA_PLANES: Record<Era, { plane: HeavyType; foe: HeavyType; year: string; music: MissionDef["music"] }> = {
  "1918": { plane: "kite", foe: "hornet", year: "1918", music: "march" },
  "1942": { plane: "pelican", foe: "gadfly", year: "1942", music: "swing" },
  "1944": { plane: "thunderhead", foe: "gadfly", year: "1944", music: "night" },
  "1950": { plane: "arrowhead", foe: "dart", year: "1950s", music: "arctic" },
};
export const INSTANT_TARGETS: { id: InstantOpts["target"]; name: string }[] = [
  { id: "ships", name: "Ships" },
  { id: "bridge", name: "Bridge" },
  { id: "depot", name: "Supply depots" },
  { id: "radar", name: "Radar towers" },
  { id: "airfield", name: "Airfield" },
];
/**
 * Instant Action: any unlocked mission's map, any era's plane, any target type. Targets are placed
 * near the map's own target area (ships on the nearest open water). Seeded, so a replay matches.
 */
export function instantMission(o: InstantOpts, seed = 1): MissionDef {
  const base = missionById(o.map) ?? MISSIONS[0];
  const era = ERA_PLANES[o.era] ?? ERA_PLANES["1942"];
  const world = buildWorld(base.id, base.terrain, base.solids ?? []);
  const R = rng(seed);
  const foes = base.targets.filter((t) => !t.friendly);
  const cx = foes.reduce((s, t) => s + t.x, 0) / Math.max(1, foes.length),
    cz = foes.reduce((s, t) => s + t.z, 0) / Math.max(1, foes.length);
  let target = o.target;
  // Ships need water: search outward for a wide stretch of it.
  let sx = cx,
    sz = cz;
  if (target === "ships") {
    let found = false;
    for (let r = 0; r < 3600 && !found; r += 150)
      for (let k = 0; k < 16 && !found; k++) {
        const x = cx + Math.cos((k / 16) * 2 * Math.PI) * r,
          z = cz + Math.sin((k / 16) * 2 * Math.PI) * r;
        if (Math.abs(x) > 4000 || Math.abs(z) > 4000) continue;
        let wet = true;
        for (const [dx, dz] of [[0, 0], [150, 0], [-150, 0], [0, 150], [0, -150]]) if (groundAt(world, x + dx, z + dz) > 0.01) wet = false;
        if (wet) {
          sx = x;
          sz = z;
          found = true;
        }
      }
    if (!found) target = "depot";
  }
  const t: TargetDef[] = [];
  const kinds: Record<InstantOpts["target"], TargetKind[]> = { ships: ["cargo", "cargo", "cruiser"], bridge: ["bridge"], depot: ["depot", "depot", "depot", "railcar"], radar: ["radar", "radar", "radar"], airfield: ["runway", "runway", "parked", "parked", "hangar"] };
  const solids = [...(base.solids ?? []).filter((s) => s.kind !== "bridge")];
  kinds[target].forEach((k, i) => {
    const a = (i / kinds[target].length) * Math.PI * 2 + R() * 0.5;
    const d = k === "runway" ? (i - 0.5) * 260 : 90 + R() * 160;
    const x = target === "ships" ? sx + Math.cos(a) * (150 + R() * 200) : k === "runway" ? cx + d : cx + Math.cos(a) * d,
      z = target === "ships" ? sz + Math.sin(a) * (150 + R() * 200) : k === "runway" ? cz : cz + Math.sin(a) * d;
    if (k === "bridge") {
      const y = groundAt(world, cx, cz) + 6;
      solids.push({ kind: "bridge", x: cx, y: y - 3, z: cz, hx: 9, hy: 3, hz: 130, yaw: R() * Math.PI });
      t.push({ kind: "bridge", x: cx, z: cz, y, group: "target" });
    } else t.push({ kind: k, x, z, h: R() * Math.PI * 2, group: "target" });
  });
  const objectives: ObjectiveDef[] = [
    { id: "target", text: `Destroy the ${INSTANT_TARGETS.find((x) => x.id === target)!.name.toLowerCase()}`, primary: true, kind: "destroy", group: "target" },
    { id: "quick", text: "Bonus: within 3 minutes", primary: false, kind: "time", t: 180 },
  ];
  const f = HEAVY[era.plane];
  const startH = Math.atan2(cz - base.start.z, cx - base.start.x);
  const startY = Math.max(base.start.y, 250) + (era.plane === "arrowhead" ? 300 : 0);
  return {
    ...base,
    id: "instant",
    title: "Instant Action",
    year: era.year,
    plane: era.plane,
    foe: era.foe,
    terrain: base.terrain,
    solids,
    start: { x: base.start.x, y: startY, z: base.start.z, h: startH, v: f.cruise },
    load: { bombs: Math.max(8, f.bombs), torpedoes: target === "ships" && era.plane === "pelican" ? 2 : 0, rockets: era.plane === "arrowhead" || era.plane === "kite" ? 12 : 0 },
    targets: t,
    rings: undefined,
    objectives,
    triggers: [
      say("hello", { on: "start" }, "Navigator", "Instant action! Targets ahead."),
      say("fighters", { on: "time", t: 45 }, "Gunner", "Fighters inbound!", { do: "spawn", wave: "w" }),
    ],
    waves: { w: { fighters: [{ type: era.foe, n: 2, from: "behind", dist: 1000 }] } },
    flak: [{ x: target === "ships" ? sx : cx, z: target === "ships" ? sz : cz, r: 700, power: 0.4 }],
    lights: base.time === "night" ? [{ x: cx + 200, z: cz }] : undefined,
    avoid: base.avoid,
    par: 240,
    briefing: `Instant action over ${base.place}: a ${HEAVY[era.plane].name} against ${INSTANT_TARGETS.find((x) => x.id === target)!.name.toLowerCase()}.`,
    music: era.music,
    special: era.plane === "pelican" && target === "ships" ? "torpedo" : era.plane === "arrowhead" || era.plane === "kite" ? "rockets" : "none",
    dive: era.plane === "pelican",
  };
}
export type { Recipe };

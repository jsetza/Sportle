// Screenshots of SUNBOUND on this machine's GPU, for looking at by eye. Tests only: it uses the
// server's test aid (SPORTLE_TEST=1) to jump to a stage. Usage:
//   node scripts/dev/sunbound-shots.mjs <outDir> [name,name…] [quality]
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { height } from "../../src/shared/sunboundworld.ts";
import { gunshipAt, siteAt, standOf } from "../../src/shared/sunboundworld.ts";
const WELL = siteAt("well");
const out = process.argv[2] || "shots",
  only = (process.argv[3] || "").split(",").filter(Boolean),
  quality = process.argv[4] || "high";
await mkdir(out, { recursive: true });
const port = process.env.PORT || String(31800 + (process.pid % 900)),
  base = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["src/server/index.ts"], { env: { ...process.env, HOST: "127.0.0.1", PUBLIC_ORIGIN: "https://sand.example", PORT: port, DATA_DIR: await mkdtemp(join(tmpdir(), "sunbound-shots-")), SPORTLE_TEST: "1" }, stdio: "inherit" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const field = (x, z, yaw, pitch) => ({ at: [1700 + x, -620 + z], yaw, pitch, hp: 100 });
/** Somewhere in a later mission's place, in metres from its middle. */
const stand = (m, stage, wait, x, z, yaw, pitch = 0, more = {}, how = undefined) => { const p = standOf(m); return [m, stage, wait, { at: [p.x + x, p.z + z, p.gy + (more.y ?? 0.1)], yaw, pitch, hp: 100, ...more }, how]; };
/** name: [mission, stage, seconds to wait, extra test aids] */
const SHOTS = {
  // The creature laid out on the sand like a model on a stand, seen from a tripod: [ahead, right, up], what it looks at, the lens.
  worm: ["ashes", "cross", 1.5, { at: [-215, 3425], yaw: 0, pitch: 0 }, { worm: { cam: [66, -20, 7], to: [0, 5, 11], fov: 40 }, late: 900 }], wormmouth: ["ashes", "cross", 1.5, { at: [-215, 3425], yaw: 0, pitch: 0 }, { worm: { cam: [30, 5, 10], to: [6, 0, 10], fov: 50 }, late: 900 }],
  wormside: ["ashes", "cross", 1.5, { at: [-215, 3425], yaw: 0, pitch: 0 }, { worm: { cam: [10, -78, 16], to: [-52, 0, 4], fov: 60 }, late: 900 }], wormhide: ["ashes", "cross", 1.5, { at: [-215, 3425], yaw: 0, pitch: 0 }, { worm: { cam: [-22, -24, 7], to: [-34, 0, 7], fov: 50 }, late: 900 }],
  wormback: ["ashes", "cross", 1.5, { at: [-215, 3425], yaw: 0, pitch: 0 }, { worm: { cam: [-60, 10, 26], to: [0, 0, 8], fov: 60 }, late: 900 }], wormshut: ["ashes", "cross", 1.5, { at: [-215, 3425], yaw: 0, pitch: 0 }, { worm: { cam: [66, -20, 7], to: [0, 5, 11], fov: 40, gape: 0.05 }, late: 900 }],
  menu: null, map: "map", comfort: "options",
  fall: ["ashes", "fall", 9], fall2: ["ashes", "fall", 2, { st: 20 }],
  wake: ["ashes", "wake", 5.5], blade: ["ashes", "blade", 1.5],
  cut: ["ashes", "cut", 1.2, { yaw: 0, pitch: 0 }], cutout: ["ashes", "cut", 1, { at: [0, -9], yaw: 0 }],
  supplies: ["ashes", "supplies", 2, { at: [6, -34], yaw: 0.6, pitch: 0.02 }], ship: ["ashes", "supplies", 2, { at: [26, -40], yaw: -2.6, pitch: 0.06 }],
  patrol: ["ashes", "patrol", 9], cross: ["ashes", "cross", 2, { at: [44, -135], yaw: 0, pitch: 0.08 }],
  statue: ["ashes", "cross", 2, { at: [-40, -262], yaw: -1.1, pitch: 0.14 }], temple: ["ashes", "cross", 2, { at: [30, -385], yaw: 0, pitch: 0.06 }],
  boss: ["ashes", "boss", 5], swallow1: ["ashes", "swallow", 9], swallow2: ["ashes", "swallow", 5, { st: 20 }], swallow3: ["ashes", "swallow", 7, { st: 20 }], swallow4: ["ashes", "swallow", 9, { st: 20 }],
  swallow0: ["ashes", "swallow", 3, { st: 9 }], mount: ["horizon", "mount", 3], run0: ["horizon", "run", 2], run: ["horizon", "run", 5], arrive: ["horizon", "arrive", 3],
  prepare: ["back", "prepare", 3], call: ["back", "call", 2], sprint: ["back", "sprint", 5], board: ["back", "board", 1.6],
  rocks: ["back", "rocks", 5], ravine: ["back", "ravine", 4], storm: ["back", "storm", 5], guns: ["back", "guns", 6], crest: ["back", "crest", 6], reveal: ["back", "arrive", 5],
  across: ["lessons", "across", 3], parry: ["lessons", "parry", 4], stones: ["master", "stones", 4], nahl: ["master", "nahl", 6], oath: ["master", "oath", 4],
  watch: ["shadow", "watch", 4], yard: ["shadow", "watch", 2, { at: [2368, -604], yaw: -1.1, pitch: 0.02 }], cells: ["shadow", "cells", 3, { at: [2362, -622], yaw: 1.4, pitch: 0 }], mark: ["shadow", "mark", 3], terrace: ["shadow", "mark", 2, { at: [2345, -622], yaw: 0, pitch: 0.05 }], ledger: ["shadow", "ledger", 3], out: ["shadow", "out", 4],
  slab: ["master", "stones", 2, { at: [-2048, 907], yaw: 0.35, props: { slab0: 1 } }], opened: ["shadow", "cells", 3, { at: [2362, -622], yaw: 1.4, pitch: 0, props: { cell0: 1, cell1: 1 } }],
  line: ["banners", "saddle", 13],
  saddle: ["banners", "saddle", 8], first: ["banners", "first", 5], second: ["banners", "second", 5], third: ["banners", "third", 5], marshal: ["banners", "marshal", 5], garrison: ["banners", "garrison", 4],
  // What a blow says before it lands, and each way out of it, held almost still.
  tellwhite: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0.02, foe: { k: "infantry", atk: "sweep", f: 0.7, d: 2.8 }, stop: 9 }], tellgold: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0.02, foe: { k: "sentinel", atk: "hammer", f: 0.75, d: 3 }, stop: 9 }], tellred: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0.02, foe: { k: "executioner", atk: "silence", f: 0.8, d: 3.4 }, stop: 9 }], tellviolet: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0.02, foe: { k: "duelist", atk: "fall", f: 0.75, d: 2.8 }, stop: 9 }],
  tellring: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0.02, foe: { k: "marshal", atk: "quake", f: 0.75, d: 4.6 }, stop: 9 }], tellside: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0.02, foe: { k: "guardian", atk: "slam", f: 0.8, d: 3, side: 1.7 }, stop: 9 }],
  ward: ["training", "ring", 1.4, { yaw: 0.2, pitch: -0.08, foe: { k: "marshal", atk: "gate", f: 0.1, d: 5 }, ward: true, blasts: [[0.4, -3.4, 0.9], [-4.5, -6, 0.4], [5, -7, 0.65]], stop: 9 }], blast: ["training", "ring", 0.1, { yaw: 0.2, pitch: -0.05, blasts: [[1, -5, 0.7], [-3, -7, 0.72], [4, -8, 0.71]] }],
  // Sand: what it looks like, and what is left in it.
  sand: ["ashes", "cross", 1.5, { at: [52, -160], yaw: 0.4, pitch: -0.5 }], sandfar: ["ashes", "cross", 1.5, { at: [52, -160], yaw: 0.4, pitch: -0.1 }], prints: ["ashes", "cross", 1, { at: [52, -160], yaw: 0.3, pitch: -0.05 }, { walk: 1800, back: { yaw: 0.3 + Math.PI, pitch: -0.45 }, late: 200 }],
  ruts: ["horizon", "run", 5, undefined, { third: true, late: 100 }], uphill: ["ashes", "cross", 1, { at: [52, -160], yaw: 0.3, pitch: 0 }, { walk: 1200, third: true, late: 10 }],
  goleft: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0.02, foe: { k: "infantry", atk: "chop", f: 0.9, d: 2.8 }, stop: 9, dodge: "left" }], goright: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0.02, foe: { k: "infantry", atk: "chop", f: 0.9, d: 2.8 }, stop: 9, dodge: "right" }], goback: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0.02, foe: { k: "infantry", atk: "sweep", f: 0.9, d: 2.8 }, stop: 9, dodge: "back" }], goroll: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0.02, foe: { k: "infantry", atk: "sweep", f: 0.9, d: 2.8 }, stop: 9, dodge: "roll" }], goslide: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0.02, foe: { k: "infantry", atk: "sweep", f: 0.9, d: 2.8 }, stop: 9, dodge: "slide" }],
  // Guns and gear. `kit` says what to do with them once there: see hold() below.
  glass: ["training", "ring", 1.5, { yaw: 0.2, pitch: 0.02 }, { arm: 2 }], glassaim: ["training", "ring", 1.5, { yaw: 0.1, pitch: 0.06 }, { arm: 2, guard: true }], glassfire: ["training", "ring", 1.5, { yaw: 0.1, pitch: 0.05 }, { arm: 2, hold: true }], glassload: ["training", "ring", 1.5, { yaw: 0.1, pitch: 0 }, { arm: 2, taps: ["attack", "attack", "reload"], late: 380 }],
  noon: ["training", "ring", 1.5, { yaw: 0.2, pitch: 0.02 }, { arm: 3 }], noonaim: ["training", "ring", 1.5, { yaw: 0.05, pitch: 0.07 }, { arm: 3, guard: true }], noonfire: ["training", "ring", 1.5, { yaw: 0.2, pitch: 0 }, { arm: 3, taps: ["attack"], late: 10 }],
  sink: ["training", "ring", 1.5, { at: [-884, 582], yaw: 0.6, pitch: -0.06 }, { taps: ["throw"], late: 1700 }], mirage: ["training", "ring", 1.5, { yaw: 0.15, pitch: -0.15 }, { taps: ["nextGear", "throw"], late: 1900 }], drink: ["training", "ring", 1.5, { hp: 40, pitch: 0 }, { taps: ["drink"], late: 420 }],
  arc: ["training", "ring", 1.5, { at: [-884, 582], yaw: 0.6, pitch: -0.02 }, { keep: "throw" }], burst: ["training", "ring", 1.5, { at: [-897, 582], yaw: 0.72, pitch: -0.07 }, { arm: 2, guard: true, hold: true, late: 260 }],
  jars: ["training", "ring", 1.5, { at: [-894, 582], yaw: 0.5, pitch: -0.05 }, { arm: 2 }], jugs: ["horizon", "arrive", 9.6, { at: [WELL.x + 13, WELL.z - 4.4], yaw: 1.28, pitch: 0.02, props: { given: 0.1 } }, { arm: 3 }], eye: ["back", "guns", 6, null, { arm: 3, guard: true, aim: "eye", late: 60 }], hip: ["back", "guns", 6, null, { arm: 2, aim: "eye", hold: true, late: 60 }],
  nightgun: ["shadow", "watch", 2, { at: [2368, -604], yaw: -1.1, pitch: 0.02 }, { arm: 2, hold: true }],
  // The best move just now: a shell about to land, a blow to guard, a wound to drink for.
  bestrun: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0.02, blasts: [[0.9, 0.2, 0.1]] }, { late: 420 }], bestdodge: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0.02, foe: { k: "executioner", atk: "silence", f: 0.45, d: 3.4 } }, { late: 420 }], bestguard: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0.02, foe: { k: "infantry", atk: "sweep", f: 0.3, d: 2.4 } }, { late: 420 }], bestdrink: ["horizon", "arrive", 3, { hp: 30 }, { late: 400 }],
  // What shots leave in a wall, and what a jar going off does to the place it stood in.
  pocks: ["shadow", "watch", 2, { at: [2344, -604], yaw: -1.57, pitch: 0.02 }, { arm: 2, hold: true, late: 1100 }], pocksand: ["training", "ring", 1.5, { yaw: 0.2, pitch: -0.5 }, { arm: 2, hold: true, late: 1100 }],
  // The Field of Mirrors, in metres from its middle.
  ridge: ["mirrors", "ridge", 3, field(-12, 149, 0, -0.16)], ridgelens: ["mirrors", "ridge", 3, field(-12, 149, 0.16, -0.17), { arm: 3, guard: true }], lookout: ["mirrors", "ridge", 3, field(-30, 60, 0.4, 0)],
  glare: ["mirrors", "glare", 1.2, { ...field(14, 64, -0.2, 0.06), beam: { mode: "prowl", x: 1700 - 6, z: -620 + 40, to: [1700 + 2, -620 + 36], on: 1 } }], shade: ["mirrors", "glare", 1.2, { ...field(-7, 40, 0.1, 0.12), beam: { mode: "prowl", x: 1700 + 4, z: -620 + 22, to: [1700 - 6, -620 + 26], on: 1 } }],
  rope: ["mirrors", "glare", 2, field(-6, 2, 0.02, 0.02)], front: ["mirrors", "glare", 2, field(4, -34, Math.PI, 0.06)], loose: ["mirrors", "glare", 1, field(-5.6, -4.6, -0.12, 0.3), { cut: 1, late: 1500 }], caught: ["mirrors", "glare", 1, { ...field(10, 47, -0.1, 0.1), beam: { mode: "hunt", x: 1700 + 10, z: -620 + 45.5, on: 1 } }, { late: 500 }],
  turned: ["mirrors", "glare", 1, field(-5.6, -4.6, -0.12, 0.3), { cut: 1, back: field(12, 14, -0.62, 0.22), late: 900 }], bearer: ["mirrors", "glare", 1, field(33, 11, 0, 0), { aim: "foe", late: 300 }], shatter: ["mirrors", "glare", 1, field(33, 12, 0, 0), { arm: 2, hold: true, aim: "foe", late: 60 }],
  whole: ["mirrors", "glare", 1, field(-6, 31, -0.1, 0.02), { late: 200 }], breaking: ["mirrors", "glare", 1, field(-6, 31, -0.1, 0.02), { back: { props: { mir18: 1 } }, late: 90 }], broken: ["mirrors", "glare", 1, field(-6, 31, -0.1, 0.02), { back: { props: { mir18: 1 } }, late: 1500 }],
  eyeopen: ["mirrors", "eye", 1, { ...field(6, -26, -0.17, 0.56), beam: { mode: "open", t: 0.6 } }], eyeburn: ["mirrors", "eye", 1, { ...field(14, -18, -0.3, 0.34), beam: { mode: "burn", t: 0.1, x: 1700 + 4, z: -620 - 30, on: 1, open: 1 } }], eyelens: ["mirrors", "eye", 1, { ...field(10, 0, -0.16, 0.4), beam: { mode: "burn", t: 0, x: 1700 + 2, z: -620 - 24, on: 1, open: 1 } }, { arm: 3, guard: true }],
  dusk1: ["mirrors", "dusk", 2.4, field(6, -22, 0, 0.2)], dusk2: ["mirrors", "dusk", 4.2, { ...field(8, 6, 0, 0), st: 7.4 }], dusk3: ["mirrors", "dusk", 2, { ...field(-12, 149, 0, -0.16), st: 11 }],
  // Poses, the stance before a quick draw, a last cut, and the other cameras.
  ...Object.fromEntries(["sheathe", "inspect", "shoulder", "arms", "bow", "challenge", "raise", "victory", "horizon", "cloak", "sit", "meditate", "walk"].map((k) => ["p" + k, ["training", "ring", 1.4, { yaw: 0.2, pitch: 0 }, { pose: k, often: 2, late: k === "sheathe" ? 1000 : 1300 }]])),
  handsheathe: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0 }, { pose: "sheathe", late: 1000 }], handinspect: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0 }, { pose: "inspect", late: 1000 }],
  iai: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0 }, { taps: ["sheathe"], late: 60, then: "guard", view: "shoulder" }], iaihand: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0 }, { taps: ["sheathe"], late: 60, then: "guard" }],
  wheel: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0 }, { keep: "poses" }],
  finish: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0, foe: { k: "champion", atk: "", f: 0.05, d: 1.9, hp: 1 } }, { cut: 2, late: 300 }], entrance: ["shadow", "watch", 0.2, null, { often: 2, late: 1000 }], kneel: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0, foe: { k: "champion", atk: "", f: 0.05, d: 1.9, hp: 1 } }, { taps: ["attack"], late: 900 }],
  follow: ["ashes", "cross", 1, { at: [52, -160], yaw: 0.3, pitch: 0 }, { walk: 900, third: true, view: "follow", late: 10 }], wide: ["ashes", "cross", 1, { at: [52, -160], yaw: 0.3, pitch: 0 }, { walk: 900, third: true, view: "wide", late: 10 }],
  rideshoulder: ["back", "guns", 5, null, { view: "shoulder", late: 900 }], ridefollow: ["back", "guns", 5, null, { view: "follow", late: 900 }], ridewide: ["back", "guns", 5, null, { view: "wide", late: 900 }], sledfollow: ["horizon", "run", 5, null, { view: "follow", late: 900 }],
  photo: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0 }, { photo: 0, late: 700 }], photoblur: ["training", "ring", 1.4, { yaw: 0.2, pitch: 0 }, { photo: 0.12, late: 2600 }], replay: ["training", "ring", 3, { yaw: 0.2, pitch: 0, foe: { k: "infantry", d: 2.4 } }, { cut: 1, replay: true, late: 900 }],
  // The later missions.
  tempest1: stand("tempest", "shelter", 1.4, -8, 78, 0.1, 0.05), tempest2: stand("tempest", "masts", 1.2, -26, 4, -0.35, 0.16), tempest3: stand("tempest", "hollow", 1.2, 0, -68, 0, 0.04, { props: { bare: 1 } }), tempest4: stand("tempest", "clearing", 2, 0, -60, 0, 0.12),
  sleeping1: ["sleeping", "descend", 1.6], sleeping2: stand("sleeping", "valves", 1.4, -18, 19, -1.4, -0.06), sleeping3: stand("sleeping", "captain", 1.4, -4, -8, 0.5, 0),
  caravan1: ["caravan", "depart", 1.6], caravan2: stand("caravan", "haul", 1.6, 14, 96, -1.1, 0, { props: { haul: 45 } }), caravan3: stand("caravan", "haul", 1.4, 2, 66, -0.5, -0.05, { props: { haul: 66 } }),
  siege1: ["siege", "field", 1.6], siege2: stand("siege", "winches", 1.4, 5, 32, -0.1, 0.12), siege3: ["siege", "yard", 1.6], siege4: ["siege", "vashkar", 3], siege5: ["siege", "verdict", 3.4],
  fleet1: ["fleet", "boarding", 1.6], fleet2: stand("fleet", "engines", 1.4, -24, 34, -0.6, -0.02), fleet3: stand("fleet", "bridge", 1.4, 0, -48, 0, 0.08), fleet4: stand("fleet", "engines", 1.4, 11, 40, 0.9, -0.2),
  furnace1: ["furnace", "hammers", 1.6], furnace2: stand("furnace", "bellows", 1.4, -8, 16, -1.1, 0), furnace3: ["furnace", "king", 3], furnace4: ["furnace", "choir", 3], furnace5: stand("furnace", "king", 2, -4, -50, 0.2, 0, { props: { quenched: 1e6 } }),
  tide1: ["tide", "landing", 1.6], tide2: stand("tide", "bells", 1.4, 8, 54, 0.6, 0), tide5: stand("tide", "bells", 14, 8, 60, 0.2, -0.1), tide6: stand("tide", "bells", 18.5, 8, 60, 0.2, 0.1), tide3: ["tide", "sanctum", 1.6], tide4: stand("tide", "surface", 1.4, 0, -60, 0, 0.05, { y: 3.1 }),
  garden1: ["garden", "path", 2], garden2: ["garden", "names", 2], garden3: ["garden", "self", 3], garden4: ["garden", "lanterns", 3.4],
  blades1: ["blades", "pair", 3.6], blades2: ["blades", "closing", 7], blades3: ["blades", "teacher", 3], blades4: ["blades", "ruin", 4],
  moon1: ["moon", "drift", 1.6], moon2: stand("moon", "relays", 1.4, -40, 6, -0.6, 0.1, { y: 1.5 }), moon3: stand("moon", "beacon", 1.4, 8, 12, -0.55, 0.3, { props: { call: 0.8 } }), moon4: ["moon", "answer", 2],
  descent1: ["descent", "dive", 3], descent2: ["descent", "dive", 9], descent3: ["descent", "steps", 1.6],
  sovereign1: ["sovereign", "seals", 1.6], sovereign2: stand("sovereign", "seals", 1.4, 0, 31, 0, 0.08, { props: { door0: 1 } }), sovereign3: ["sovereign", "throne", 3], sovereign4: ["sovereign", "crown", 4], sovereign5: ["sovereign", "people", 4], sovereign6: ["sovereign", "dawn", 4],
  mapcity: stand("sleeping", "valves", 1.2, -18, 19, -1.4, 0, {}, { taps: ["map"], late: 900 }), mapgarden: ["garden", "path", 2, null, { taps: ["map"], late: 900 }],
  ring: ["training", "ring", 3], karn: ["ashes", "cross", 2, { at: [700, -1100], yaw: 0.6, pitch: 0.04 }],
};
/** The creature's joints and the tripod: head up, the rest going down into the dunes behind it. */
const laid = ({ cam, to, fov, gape }) => {
  const [X, Z] = [-280, 3440], S = [], f = [Math.SQRT1_2, 0, Math.SQRT1_2], r = [-f[2], 0, f[0]];
  for (let i = 0; i < 17; i++) { const x = X - i * 10.2, z = Z - i * 10.2 + 9 * Math.sin(i * 0.42); S.push(x, height(X, Z) + 1.6 - i * 0.3 + 10.5 * Math.max(0, 1 - i / 4) ** 2, z); }
  const at = ([p, q, u]) => { const x = X + f[0] * p + r[0] * q, z = Z + f[2] * p + r[2] * q; return [x, Math.max(height(x, z) + 1.2, height(X, Z) + u), z]; },
    e = at(cam), t = at(to), d = [t[0] - e[0], t[1] - e[1], t[2] - e[2]];
  return { S, gape, shot: { eye: e, yaw: Math.atan2(d[0], -d[2]), pitch: Math.atan2(d[1], Math.hypot(d[0], d[2])), roll: 0, fov } };
};
/** In the page: press the game's own keys, as a player would. Buttons are numbers in BUTTONS. */
const hold = async ({ worm, arm, guard, hold, keep, cut, walk, third, view, often = 1, photo, replay, taps = [] }) => {
  const c = window.sun.controls,
    key = (a) => c.keys.map[a].find(Boolean),
    wait = (ms) => new Promise((r) => setTimeout(r, ms));
  c.release();
  await wait(90);
  const sc = window.sun.scene;
  if (worm) {
    const own = Object.getPrototypeOf(sc).worm;
    sc.worm = function (items, a, b, ...more) { const got = own.call(this, items, { ...a, worm: worm.S }, { ...b, worm: worm.S }, ...more); for (const i of items) if (i.spine && worm.gape !== undefined) i.gape = worm.gape; return got; };
    sc.over = { shot: worm.shot, body: false, pose: null };
  } else if (Object.hasOwn(sc, "worm")) delete sc.worm, (sc.over = null);
  if (arm) c.press(key(["", "blade", "glass", "noon"][arm])), await wait(420);
  if (guard) c.press(key("guard"));
  if (hold) c.press(key("attack"));
  if (keep) c.press(key(keep));
  window.sun.scene.opt.view = view ?? (third ? "shoulder" : "first");
  window.sun.scene.opt.often = often;
  if (walk) c.press(key("forward")), await wait(walk);
  if (walk && !third) c.release();
  if (cut) for (let i = 0; i < (cut > 1 ? cut : 3); i++) c.press(key("attack")), c.lift(key("attack")), await wait(420);
  for (const a of taps) c.press(key(a)), c.lift(key(a)), await wait(130);
  if (photo !== undefined) {
    c.press(key("photo"));
    await wait(500);
    const b = document.getElementById("phBlur");
    b.value = photo;
    b.dispatchEvent(new Event("input"));
  }
  if (replay) {
    document.dispatchEvent(new KeyboardEvent("keydown", { code: "Escape", bubbles: true }));
    await wait(600);
    document.getElementById("pauseReplay").click();
  }
};
let browser;
try {
  for (let i = 0; i < 80 && !(await fetch(base + "/healthz").then((r) => r.ok, () => false)); i++) await sleep(100);
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
  const names = Object.keys(SHOTS).filter((n) => !only.length || only.includes(n));
  // A few pages at once, each with its own room, so the whole set takes under a minute.
  const lanes = Math.min(4, names.length);
  await Promise.all(Array.from({ length: lanes }, (_, i) => lane(names.filter((_, k) => k % lanes === i))));
  async function lane(list) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
    page.on("pageerror", (e) => console.log("PAGE ERROR", e.stack || String(e)));
    page.on("console", (m) => ["error", "warning"].includes(m.type()) && console.log("console:", m.text().slice(0, 900)));
    await page.addInitScript((q) => localStorage.setItem("pov-quality", q), quality);
    await page.goto(base + "/sunbound?debug=1");
    await page.waitForFunction(() => window.sun?.scene.times.length > 90);
    for (const n of list.filter((n) => !Array.isArray(SHOTS[n]))) {
      // Menu screens, with half a campaign behind them.
      if (n !== "menu") await page.evaluate(() => localStorage.setItem("sunbound-save", JSON.stringify({ v: 1, done: { ashes: { t: 431, d: 1 }, horizon: { t: 96, d: 0 }, back: { t: 260, d: 2 }, master: { t: 180, d: 0 }, shadow: { t: 240, d: 0 } }, at: null, echoes: [], picks: { oath: "return", water: "thalari" }, skills: ["riposte"] }))), await page.reload(), await page.waitForFunction(() => window.sun?.scene.times.length > 60);
      if (n === "map") await page.click("#start"), await page.click("#slotMap_original");
      if (n === "comfort") await page.click("#settings");
      await sleep(500);
      await page.screenshot({ path: join(out, n + ".png") });
      if (n !== "menu") await page.evaluate(() => localStorage.removeItem("sunbound-save")), await page.reload(), await page.waitForFunction(() => window.sun?.scene.times.length > 60);
    }
    list = list.filter((n) => Array.isArray(SHOTS[n]));
    if (!list.length) return;
    const made = page.waitForResponse((r) => r.url().endsWith("/api/create"));
    await page.click("#training");
    const { code, credential } = await (await made).json();
    const act = (o) => fetch(base + "/api/sunbound/act?room=" + code, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify({ do: "test", ...o }) }).then((r) => r.json());
    await sleep(900);
    if (process.env.VIEW === "shoulder") await page.evaluate(() => (window.sun.scene.opt.view = "shoulder"));
    for (const n of list) {
      const [mission, stage, wait, more, kit] = SHOTS[n];
      await page.evaluate((o) => (window.sun.scene.opt.often = o), kit?.often ?? 1);
      await act({ mission, stage });
      if (more) await sleep(250), await act(more);
      await sleep(wait * 1000 + 500);
      if (kit) await page.evaluate(hold, kit.worm ? { ...kit, worm: laid(kit.worm) } : kit);
      if (kit?.pose) await act({ do: "pose", k: kit.pose });
      if (kit?.then) await page.evaluate((a) => { const c = window.sun.controls; c.press(c.keys.map[a].find(Boolean)); }, kit.then), await sleep(1100);
      if (kit?.aim === "eye") {
        // Keep the gunship in the middle for a moment, as a player would.
        for (let i = 0; i < 14; i++) {
          const s = await page.evaluate(() => { const v = window.sun.scene.view; return { s: v.ride.s, off: v.ride.off, t: v.time, x: v.x, y: v.y + 1.42, z: v.z }; });
          const p = gunshipAt(s.s, s.off, s.t);
          await act({ yaw: Math.atan2(p[0] - s.x, -(p[2] - s.z)), pitch: Math.atan2(p[1] - s.y, Math.hypot(p[0] - s.x, p[2] - s.z)) });
        }
      }
      for (let i = 0; kit?.aim === "foe" && i < 10; i++) {
        // Whoever is nearest, in the middle.
        const s = await page.evaluate(() => { const v = window.sun.scene.view, f = v.foes.filter((f) => f.s !== "dead").sort((a, b) => Math.hypot(a.x - v.x, a.z - v.z) - Math.hypot(b.x - v.x, b.z - v.z))[0]; return f ? [f.x - v.x, f.y + 1.25 - v.y - 1.66, f.z - v.z] : null; });
        if (s) await act({ yaw: Math.atan2(s[0], -s[2]), pitch: Math.atan2(s[1], Math.hypot(s[0], s[2])) });
      }
      if (kit?.back) await sleep(500), await act(kit.back);
      if (kit) await sleep(kit.late ?? 700);
      await page.screenshot({ path: join(out, n + ".png") });
      // BURST=5: more, straight after one another, to see what flickers.
      for (let i = 1; i < Number(process.env.BURST || 1); i++) await page.screenshot({ path: join(out, n + "-" + i + ".png") });
      console.log(n, JSON.stringify(await page.evaluate(() => { const s = window.sun.scene; return { stage: s.view?.stage, phase: s.view?.phase, motes: s.motes.n }; })));
    }
    await page.close();
  }
} finally {
  await browser?.close();
  server.kill();
}

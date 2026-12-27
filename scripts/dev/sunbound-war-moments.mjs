/**
 * Where to stop in The Hundred-Ship War, for sunbound-reenacted.mjs. `fly`: seconds into the flight;
 * `st`: seconds into the stage; `look`: seconds into the stage's picture.
 */
export const WAR_MOMENTS = {
  // R01: the drop
  first: { m: "r_drop", stage: "contact", wait: 0, st: [0.4, 2, 4, 5.5, 7] },
  screen: { m: "r_drop", stage: "screen", fly: [9.5, 13, 18, 23] },
  planet: { m: "r_drop", stage: "breach", fly: [27, 34, 44, 53] },
  storm: { m: "r_drop", stage: "storm", fly: [57, 66, 74, 81, 87, 93] },
  bay: { m: "r_drop", stage: "storm", fly: [72, 84], yaw: Math.PI, pitch: -0.1 },
  guns: { m: "r_drop", stage: "guns", fly: [97, 108, 120, 133, 143] },
  land: { m: "r_drop", stage: "land", fly: [147, 156, 164, 170, 176, 180.5, 184] },
  hatch: { m: "r_drop", stage: "exit", st: [1.5, 4] },
  // R02: the shore
  arch: { m: "r_shore", stage: "beach", st: [0.6, 1.6, 2.8, 5, 9] },
  // A minute of the two armies with Ren standing still.
  stand: { m: "r_shore", stage: "beach", x: 9, z: 103, yaw: -0.12, still: [2, 14, 26, 38, 50, 60] },
  near: { m: "r_shore", stage: "wall", x: -20, z: 74, yaw: 0.9, pitch: 0.02, still: [2, 14, 26, 38, 50, 60] },
  shields: { m: "r_shore", stage: "wall", st: [2, 6] },
  port: { m: "r_shore", stage: "port", st: [2, 6] },
  rail: { m: "r_shore", stage: "return", st: [2, 6] },
  coast: { m: "r_shore", stage: "return", look: [1, 3, 5.4] },
  yard: { m: "r_shore", stage: "port", x: -62, z: 8, yaw: -0.9, y: -3, st: [3, 6] },
  battery: { m: "r_shore", stage: "port", x: 50, z: -18, yaw: 0.6, y: 20, st: [3, 6] },
  back: { m: "r_shore", stage: "beach", yaw: Math.PI, st: [2, 5] },
  // R03: the capital
  bitten: { m: "r_crown", stage: "climb", props: { rise: 34, wave: 3 }, st: [3, 6] },
  answers: { m: "r_crown", stage: "claim", x: -3, z: -32, yaw: 0.1, pitch: 0.12, props: { slot: 1, push: 3, rises: 1, cities: 4, city0: 2, city1: 3, city2: 4, city3: 5, cityAt: 5 }, st: [4, 6] },
  climb: { m: "r_crown", stage: "climb", st: [2, 6] },
  crossing: { m: "r_crown", stage: "bridge", st: [2, 5] },
  gatehouse: { m: "r_crown", stage: "bridge", x: 0, z: 52, props: { barrier: 1 }, st: [3] },
  square: { m: "r_crown", stage: "square", st: [2, 5] },
  marshal: { m: "r_crown", stage: "marshal", st: [2, 5] },
  claim: { m: "r_crown", stage: "claim", st: [2, 5] },
  orbit: { m: "r_crown", stage: "claim", look: [0.8, 2.2, 3.6, 5.4, 7.4] },
  truth: { m: "r_crown", stage: "record", st: [2, 5] },
  passage: { m: "r_crown", stage: "passage", st: [2, 5] },
  launch: { m: "r_crown", stage: "passage", look: [0.8, 2.4, 4.4, 6.6, 7.8, 8.6] },
  cabin: { m: "r_crown", stage: "passage", look: [11, 17.4, 22, 27, 30.4] },
  // R06: a year on
  year: { m: "r_line", stage: "inspect", st: [6] },
  yearyard: { m: "r_line", stage: "inspect", props: { stood: 0.1 }, x: -36, z: 8, yaw: -1.57, y: -3, st: [3] },
  yearport: { m: "r_line", stage: "inspect", props: { stood: 0.1 }, x: 0, z: 24, yaw: Math.PI, st: [3] },
  plate6: { m: "r_line", stage: "inspect", props: { stood: 0.1 }, x: 4, z: 98, yaw: 1.9, pitch: -0.05, st: [3] },
  officers: { m: "r_line", stage: "cutoff", x: -9, z: 72, yaw: 0.35, y: 3, st: [4.6, 6.5] },
  council: { m: "r_line", stage: "vote", x: 0, z: 18, yaw: 0, y: -3, props: { polled: 0.2 }, st: [4, 12] },
  homecoming: { m: "r_line", stage: "descent", st: [2, 12, 24] },
  sky4: { m: "r_line", stage: "after", picks: { crown: "break", people: "free" }, x: 1.2, z: 97, yaw: -0.25, pitch: -0.08, props: { did: 0.6 }, st: [3, 10] },
  crown4: { m: "r_line", stage: "after", picks: { crown: "take", people: "free" }, x: 1.2, z: 97, yaw: -0.25, pitch: -0.08, props: { did: 0.6 }, st: [3, 10] },
  flame4: { m: "r_line", stage: "after", picks: { crown: "break", people: "bind" }, x: 1.2, z: 97, yaw: -0.25, pitch: -0.08, props: { did: 0.6 }, st: [3, 10] },
  sun4: { m: "r_line", stage: "after", picks: { crown: "take", people: "bind" }, x: -5, z: 98, yaw: -0.45, pitch: -0.08, props: { did: 0.6 }, st: [3, 10] },
};

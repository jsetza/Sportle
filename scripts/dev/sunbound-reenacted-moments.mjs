/** Where to stop, for sunbound-reenacted.mjs. `look`: seconds into the stage's picture; `st`: seconds into the stage. */
const L = "r_lift";
export const MOMENTS = {
  open1: { m: L, stage: "brake", look: [1.2, 3.2, 5, 5.9] },
  open2: { m: L, stage: "brake", look: [7, 8.4, 9.9, 10.6] },
  open3: { m: L, stage: "brake", look: [11.2, 12, 12.8, 13.7] },
  brake: { m: L, stage: "brake", st: [2, 5], x: 1.15, z: 1.35, yaw: Math.PI / 2, pitch: 0 },
  braked: { m: L, stage: "brake", x: 1.15, z: 1.35, yaw: Math.PI / 2, pitch: 0.05, props: { brake: 0.2 }, wait: 0, st: [0.6, 1.4, 3.4, 11] },
  title: { m: L, stage: "trim", look: [14.2] },
  trim0: { m: L, stage: "trim", x: 0.75, z: -1.7, props: { wave: 0, waveAt: 1 }, st: [3, 6] },
  trim1: { m: L, stage: "trim", x: 0.75, z: -1.7, props: { wave: 1, waveAt: 1, hold: 0 }, st: [2.6, 4.4, 6.4, 8] },
  trim2: { m: L, stage: "trim", x: 0.75, z: -1.7, props: { wave: 2, waveAt: 1, vane: 5, sit: 3, sitAt0: 7, sitAt1: 7.5, sitAt2: 8 }, st: [5.6, 6.8, 7.4, 9] },
  fork: { m: L, stage: "fork", x: 1.5, z: 9.3, yaw: Math.PI / 2, st: [2, 3] },
  berth: { m: L, stage: "berth", x: 1.4, z: 9, yaw: Math.PI / 2 - 0.1, st: [3, 5, 7, 9, 12, 16, 20] },
  survey1: { m: L, stage: "trim", look: [1, 2.6, 3.6, 4.6, 7.5] },
  survey2: { m: L, stage: "trim", look: [10.8, 13, 15.4, 17] },
  survey3: { m: L, stage: "trim", look: [18.8, 19.8, 20.9, 21.7] },
};

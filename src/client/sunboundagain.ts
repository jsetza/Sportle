/**
 * SUNBOUND, Reenacted: the one image each of the nineteen missions gains. Tables, as in
 * sunboundlives.ts, laid over a mission's own; every row says what this run has to remember
 * before it is there, and none of it can be walked into or changes what a mission asks.
 */
import { lerp, smooth, type SunView } from "../shared/sunbound.ts";
import { HAUL, roadPoint } from "../shared/sunboundplaces.ts";
import { BANNERS, ECHOES, SAEL, TERRACE, TOLL, siteAt } from "../shared/sunboundworld.ts";
import { FLATS } from "../shared/sunboundworld.ts";
import { flying } from "./sunboundorris.ts";
import type { Soul, Thing } from "./sunboundlives.ts";
import { knows } from "./sunbounddawn.ts";

type More = { things?: Thing[]; souls?: Soul[] };
/** Only in the second campaign, only there, and only if it was lived. */
const when = (fact: string, stages: string[], more: (v: SunView) => boolean = () => true) => (v: SunView) =>
  v.campaign === "reenacted" && stages.includes(v.stage) && (!fact || knows(v, fact)) && more(v);
const SEEN = "r_witness", CITY = "r_lift", QUAY = "r_quay";

const AGAIN: Record<string, () => More> = {
  // Beside the helmet, whether or not anybody asks it anything.
  ashes: () => ({ things: [{ mesh: "halfglove", at: [ECHOES[0].x + 0.55, 0.03, ECHOES[0].z + 0.3], face: 200, s: 1.25, r: 0.3, max: 60, sand: 0.25, when: when("", ["cut", "supplies", "patrol", "cross"]) }] }),
  horizon: () => {
    const w = siteAt("well");
    return { things: [{ mesh: "knotwrap", at: [w.x - 5.06, 0.45, w.z - 4.64], face: 140, r: 0.4, max: 70, when: when(QUAY, ["arrive"], (v) => !!v.props.given && v.st - v.props.given > 2.4) }] };
  },
  shadow: () => ({ things: [{ mesh: "vellum", at: [TERRACE.x + 6.22, TOLL.terrace + 0.914, TERRACE.z - 2.95], face: -14, r: 0.5, max: 40, sand: 0, when: when(QUAY, ["mark", "ledger"]) }] }),
  mirrors: () => {
    const X = FLATS.x, Z = FLATS.z;
    return {
      things: [
        { mesh: "plateout", at: [X - 26 + 0.883, 0.62, Z + 163 + -0.51], face: 60, r: 0.4, max: 90, when: when("witness=public", ["ridge", "glare", "eye"]) },
        { mesh: "refusal", at: [X - 26 + 0.90066, 1.35, Z + 163 + -0.5202], face: 60, r: 0.4, max: 90, when: when("witness=sealed", ["ridge", "glare", "eye"]) },
      ],
    };
  },
  banners: () => ({
    souls: [0, 1, 2].map((i): Soul => ({ style: i % 2 ? "ally" : "ally2", at: [BANNERS[0].x + 3.4 + i * 1.3, 0, BANNERS[0].z + 5 + i * 0.5], face: "ren", act: "salute", when: when("witness=sealed", ["first"], (v) => v.mission === "banners") })),
  }),
  sleeping: () => ({
    // The same three at a dry tap. This time the smallest hears it first.
    souls: [
      { style: "folk", at: [24.6, 2.4, -41.6], face: 65, act: "join", when: when(CITY, ["captain", "stair"], (v) => v.stage !== "stair" || v.st < 4.6) },
      { style: "folk", at: [24.6, 2.4, -41.6], face: 65, act: "stand", when: when(CITY, ["stair"], (v) => v.st >= 4.6) },
      { style: "folk", at: [25.3, 2.4, -40.7], face: 65, act: "join", s: 0.66, when: when(CITY, ["captain", "stair"], (v) => v.stage !== "stair" || v.st < 1.6) },
      { style: "folk", at: [25.3, 2.4, -40.7], face: 65, act: "reach", s: 0.66, when: when(CITY, ["stair"], (v) => v.st >= 1.6) },
    ],
  }),
  caravan: () => {
    const p = roadPoint(HAUL.stuck);
    return { souls: [{ style: "folk2", at: [p.x - Math.cos(p.h) * 2.7, 0, p.z - Math.sin(p.h) * 2.7], face: (p.h * 180) / Math.PI + 90, act: "tap", when: when("shadow", ["stuck"], (v) => knows(v, CITY)) }] };
  },
  siege: () => ({
    things: [{ mesh: "receipt6", at: [3.95, 1.05, -31.4], face: 262, tip: Math.PI / 2, s: 0.5, r: 0.5, max: 60, when: when(SEEN, ["verdict"]) }],
    souls: [[5.4, -30.2, "folk"], [6.2, -29, "folk2"], [6.4, -31.2, "folk"], [5.9, -27.6, "ally"]].map(([x, z, style]): Soul => ({ style: style as string, at: [x as number, 0, z as number], face: 262, act: "stand", when: when(SEEN, ["verdict"]) })),
  }),
  furnace: () => ({ things: [{ mesh: "openhinge", at: [1.55, 0.49, -53.85], face: 200, r: 0.5, max: 60, when: when(SEEN, ["choir"]), move: ({ v }) => ({ y: 0.5 * (1 - smooth(18.5, 20.6, v.st)), s: 0.001 + smooth(18, 18.6, v.st) }) }] }),
  tide: () => ({
    things: [
      { mesh: "windowhand", at: [-13.2, 0.07, 48.4], tip: -Math.PI / 2, face: 200, r: 1, max: 160, when: when(CITY, ["landing", "bells"]) },
      // Further down the street, and lower. No lamp behind this one until it is answered.
      { mesh: "windowhand", at: [7.4, 0.05, 40.6], tip: -Math.PI / 2, face: 20, r: 1, max: 160, when: when(CITY, ["bells"], (v) => v.st > 9.4) },
    ],
  }),
  descent: () => ({
    things: [
      { mesh: "sixlines", at: [-10, 120, -250], s: 1.25, r: 160, max: 4000, far: true, when: when(SEEN, ["steps", "threshold"]) },
      { mesh: "seven", at: [96, 235, -430], face: 205, tip: 0.06, s: 0.6, r: 70, bones: flying, max: 4000, far: true, when: when(SEEN, ["steps", "threshold"]), move: ({ t }) => ({ x: 7 * Math.sin(t * 0.13), y: 2 * Math.sin(t * 0.31), roll: 0.03 * Math.sin(t * 0.5) }) },
    ],
  }),
  sovereign: () => ({
    // In the arm of the chair; and then in Ren's hand, and then on the step.
    things: [{ mesh: "chairvoice", at: [0.95, 2.36, -56.3], r: 0.6, max: 90, when: when(SEEN, ["throne", "crown", "people"]), move: ({ v }) => {
      const k = v.stage === "people" ? 1 : v.stage === "crown" ? smooth(11, 11.9, v.st) : 0, d = v.stage === "people" ? 1 : v.stage === "crown" ? smooth(12.2, 12.8, v.st) : 0;
      return { y: 0.5 * k * (1 - d) - 1.36 * d, z: lerp(0, 1.9, d), x: 0.5 * d, roll: 1.57 * d };
    } }],
  }),
};
/** What this mission gains, or nothing. */
export const again = (mission: string): More => AGAIN[mission]?.() ?? {};

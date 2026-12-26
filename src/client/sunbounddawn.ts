/** SUNBOUND: the people and things of the four final images. When and where is src/shared/sunbounddawn.ts. */
import { clamp, smooth, type SunView, type V3 } from "../shared/sunbound.ts";
import { DAWN, DAWN_START, endingId, type Ending } from "../shared/sunbounddawn.ts";
import type { Act, Life, Shot3, Soul, Thing } from "./sunboundlives.ts";
import { standOf } from "../shared/sunboundworld.ts";

/** Does the leader's run remember it: a mission finished, or an answer given ("oath=claim")? */
export const knows = (v: SunView, fact: string) => ("," + v.past + ",").includes("," + fact + ",");
const ending = (v: SunView): Ending => endingId(knows(v, "crown=take") ? "take" : "break", knows(v, "people=bind") ? "bind" : "free");
const is = (e: Ending) => (v: SunView) => v.stage === "dawn" && ending(v) === e;
/** Arrives by `till`, having set out from `d` away. */
const from = (v: SunView, d: [number, number], t0: number, till: number) => { const k = 1 - smooth(t0, till, v.st); return { x: d[0] * k, z: d[1] * k }; };

/** A stool carried in and put down, and whoever carries it. */
function carried(e: Ending, i: number, at: [number, number], d: [number, number], face: number, then: Act, far = false): { things: Thing[]; souls: Soul[] } {
  const t0 = i * 0.35,
    till = 4.6 + i * 0.3,
    way = (Math.atan2(-d[0], d[1]) * 180) / Math.PI,
    a = (face * Math.PI) / 180,
    style = ["folk", "folk2", "ally", "folk", "folk2", "ally2"][i % 6];
  // Facing the way they walk with it in front of them; then they turn and sit.
  const w = (way * Math.PI) / 180;
  return {
    things: [{ mesh: i % 4 === 3 ? "crates" : "stool", at: [at[0], 0, at[1]], face, s: i % 4 === 3 ? 0.42 : 1, r: 0.8, max: 160, when: is(e), move: ({ v }) => { const m = from(v, d, t0, till), up = 1 - smooth(till, till + 0.6, v.st); return { x: m.x + Math.sin(w) * 0.45 * up, z: m.z - Math.cos(w) * 0.45 * up, y: 0.62 * up }; } }],
    souls: (["carry", then] as const).map((act, j): Soul => ({ style, at: [at[0] - (j ? Math.sin(a) * 0.08 : 0), 0, at[1] + (j ? Math.cos(a) * 0.08 : 0)], face: j ? face : way, act, far, when: (v) => is(e)(v) && v.st > till + 0.6 === !!j, move: ({ v }) => from(v, d, t0, till) })),
  };
}
const join = (...l: { things: Thing[]; souls: Soul[] }[]) => ({ things: l.flatMap((o) => o.things), souls: l.flatMap((o) => o.souls) });

/** The cup: on Teshin's blue cloth if this run has been there, else on a stool in the hall. */
function cupAt(e: Ending, x: number, z: number): Thing[] {
  return [
    { mesh: "cupTable", at: [x, 0, z], face: 0, r: 1.5, max: 160, when: (v) => is(e)(v) && knows(v, "horizon") },
    { mesh: "stool", at: [x + 0.2, 0, z], r: 0.6, max: 160, when: (v) => is(e)(v) && !knows(v, "horizon") },
    { mesh: "cup", at: [x + 0.2, 0.49, z], r: 0.3, max: 60, when: is(e), move: ({ v }) => ({ y: knows(v, "horizon") ? -0.04 : 0 }) },
  ];
}

/** No throne, no master: an argument about a bench. */
function open(): { things: Thing[]; souls: Soul[] } {
  const e = "open",
    on = is(e),
    // Carried off toward the light once Ren has let go.
    off = (v: SunView) => 2 * smooth(6, DAWN.bench, v.st),
    low = (v: SunView) => 0.52 * (1 - smooth(DAWN.bench, DAWN.bench + 0.7, v.st));
  // Three pairs, talking at once from the same moment.
  const pairs: [number, number, number, number][] = [[-3.9, -35.4, -2.9, -34.6], [2.3, -36, 3.3, -35.3], [-0.6, -33.6, 0.7, -33.2]];
  const facing = (ax: number, az: number, bx: number, bz: number) => (Math.atan2(bx - ax, -(bz - az)) * 180) / Math.PI;
  const talk = pairs.flatMap(([ax, az, bx, bz], i): Soul[] =>
    ([[ax, az, bx, bz, 0], [bx, bz, ax, az, 1]] as const).flatMap(([x, z, tx, tz, k]): Soul[] => {
      const style = ["folk", "ally", "folk2", "folk", "ally2", "folk2"][i * 2 + k],
        // Until then one points one way and one the other, and the rest watch the bench come.
        before: Act = i < 2 && !k ? "wave" : i < 2 ? "stand" : "carry",
        look = i === 0 ? 20 : i === 1 ? 330 : 0;
      return [
        { style, at: [x, 0, z], face: look, act: before, when: (v) => on(v) && v.st < DAWN.talk },
        { style, at: [x, 0, z], face: facing(x, z, tx, tz), act: k ? "reach" : "wave", when: (v) => on(v) && v.st >= DAWN.talk },
      ];
    }),
  );
  return join(
    {
      things: [{ mesh: "bench", at: [-1.15, 0, -39.1], face: 0, r: 1.6, max: 200, when: on, move: ({ v }) => ({ y: low(v), z: off(v) }) }, ...cupAt(e, -4.4, -37.8)],
      souls: [
        ...talk,
        { style: "folk", at: [-2.7, 0, -39.1], face: 90, act: "carry", when: on, move: ({ v }) => ({ z: off(v) }) },
        // Seli, taking the end Ren is holding.
        { style: "folk2", at: [0.42, 0, -39.1], face: 270, act: "carry", when: on, move: ({ v }) => { const k = 1 - smooth(1.4, DAWN.seli + 0.4, v.st); return { x: 3 * k, z: 0.9 * k + off(v) }; } },
      ],
    },
    carried(e, 1, [-5.6, -33], [-1.5, 12], 40, "sit"), carried(e, 2, [5.8, -32.4], [1, 13], 310, "sit"), carried(e, 3, [-6.6, -37.6], [-1, 15], 70, "work"),
  );
}
/** No throne, and everyone takes the same step. */
function hollow(): { things: Thing[]; souls: Soul[] } {
  const e = "hollow",
    on = is(e),
    [sx, sz] = DAWN_START.hollow;
  const spots: [number, number][] = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) spots.push([-6.6 + c * 4.4 + (r % 2) * 1.1, -51.5 + r * 3.4]);
  const same = (v: SunView) => { const p = standOf(v.mission)!; return { x: clamp(v.x - p.x - sx, -3, 3), z: clamp(v.z - p.z - sz, -2, 5) }; };
  return {
    things: [
      ...cupAt(e, 1.5, -50.4).map((t): Thing => (t.mesh === "cup" ? { ...t, move: ({ v }) => ({ y: (knows(v, "horizon") ? -0.04 : 0) + 0.62 * smooth(DAWN.lift, DAWN.lift + 0.9, v.st) }) } : t)),
      { mesh: "stool", at: [0.2, 0, -50], r: 0.6, max: 160, when: on },
      { mesh: "cup", at: [0.2, 0.49, -50], r: 0.3, max: 60, when: on, move: ({ v }) => ({ y: 0.62 * smooth(DAWN.follow, DAWN.follow + 0.9, v.st) }) },
    ],
    souls: spots.flatMap(([x, z], i): Soul[] => (["stand", "reach"] as const).map((act, j) => ({ style: ["folk", "ally", "folk2", "folk2", "folk", "ally2"][i % 6], at: [x, 0, z], face: 0, act, when: (v: SunView) => on(v) && v.st > DAWN.follow === !!j, move: ({ v }) => ({ ...same(v), turn: v.yaw }) }))),
  };
}
/** A chair that will not come down to them, and a stool that will do. */
function exile(): { things: Thing[]; souls: Soul[] } {
  const e = "exile",
    on = is(e),
    C: [number, number] = [0, -50.3];
  const seats = [38, 80, 122, -38, -80, -122].map((deg, i) => {
    const a = (deg * Math.PI) / 180,
      x = C[0] + Math.sin(a) * 3.2,
      z = C[1] - Math.cos(a) * 3.2;
    return carried(e, i, [x, z], [Math.sign(x) * 5, 9], deg + 180, "sit");
  });
  const push = (v: SunView) => 1 - smooth(DAWN.slide, DAWN.slide + 1.3, v.st);
  return join(...seats, {
    things: [{ mesh: "chairBolts", at: [0, 0.5, -56.7], r: 3, max: 200, when: on }, { mesh: "stool", at: [0.1, 0, -47.6], r: 0.6, max: 160, when: on, move: ({ v }) => ({ x: 3.4 * push(v), z: 1.1 * push(v) }) }, ...cupAt(e, -4.9, -53.4)],
    souls: [{ style: "nahl", at: [1, 0, -47.4], face: 285, act: "carry", when: on, move: ({ v }) => ({ x: 3.4 * push(v), z: 1.1 * push(v) }) }],
  });
}
/** Five streets, one moment; and a hand that waits to be told. */
const CUP: V3 = [-6, 0.436, -44];
function sun(): { things: Thing[]; souls: Soul[] } {
  const e = "sun",
    on = is(e),
    wide = (v: SunView) => 1.9 * smooth(DAWN.shutters, DAWN.shutters + 0.35, v.st);
  const streets = [-10, -5, 0, 5, 10].map((x, i) => ({
    things: [
      { mesh: "streetSlice", at: [x, 0, -28], face: 0, s: 1.45, r: 3, max: 300, when: on },
      { mesh: "shutter", at: [x - 0.9, 1.26, -28.36], face: 0, s: 1.8, r: 1, max: 300, when: on, move: ({ v }) => ({ turn: -wide(v) }) },
      { mesh: "shutter", at: [x + 0.9, 1.26, -28.36], face: 180, s: 1.8, r: 1, max: 300, when: on, move: ({ v }) => ({ turn: wide(v) }) },
    ] as Thing[],
    souls: (["bow", "stand"] as const).map((act, j): Soul => ({ style: i % 2 ? "folk" : "folk2", at: [x + 1.5, 0, -29.2], face: 0, act, when: (v) => on(v) && v.st > DAWN.shutters === !!j })),
  }));
  const turn = (v: SunView) => smooth(DAWN.turn, DAWN.touch - 0.25, v.st);
  return join(...streets, {
    things: [
      { mesh: "cupTable", at: [CUP[0] - 0.28, 0, CUP[2]], face: 0, r: 1.5, max: 160, when: (v) => on(v) && knows(v, "horizon") },
      { mesh: "stool", at: [CUP[0], 0, CUP[2]], face: 0, r: 0.6, max: 160, when: (v) => on(v) && !knows(v, "horizon") },
      { mesh: "cup", at: [CUP[0], CUP[1] + 0.006, CUP[2]], r: 0.3, max: 60, when: on, move: ({ v }) => { const k = turn(v); return { y: (knows(v, "horizon") ? 0 : 0.054) + 0.076 * (1 - k) + 0.13 * Math.sin(Math.PI * k), roll: Math.PI * (1 - k) }; } },
    ],
    souls: [{ style: "folk2", at: [CUP[0] + 0.06, 0, CUP[2] - 0.43], face: 180, act: "kneel", when: on, move: ({ v }) => { const r = smooth(DAWN.reach, DAWN.reach + 1.1, v.st), k = turn(v); return { hand: [0.06 + 0.12 * (1 - r), 0.56 + 0.12 * (1 - r) + 0.12 * Math.sin(Math.PI * k), -0.16 - 0.28 * r] }; } }],
  });
}
/** Everything of the ending, to be added to the last mission's own. */
export const dawn = (): Pick<Life, "things" | "souls"> => join(open(), hollow(), exile(), sun());
/** The one picture that is not Ren's to look for: the hand over the cup, at the very end. */
export const dawnShot = (v: SunView): Shot3 | null =>
  is("sun")(v) && v.st > DAWN.insert ? { till: 99, from: [CUP[0] + 0.62, 0.86, CUP[2] + 1.0], at: [CUP[0] + 0.02, 0.5, CUP[2] - 0.06], fov: 34 } : null;

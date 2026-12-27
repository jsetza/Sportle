/**
 * SUNBOUND, Reenacted: what the first three missions and the witness change in the nineteen that
 * follow. Sounds, looks and the time to hear them; the words are in sunboundscript.ts and the
 * pictures in src/client/sunboundagain.ts. No objective, reward or gate is touched, and a run
 * that never played what is remembered gets the scene as it was.
 */
import { ECHOES, height, standOf } from "../shared/sunboundworld.ts";
import { MASTS } from "../shared/sunboundplaces.ts";
import { heardOf } from "../shared/sunboundscript.ts";
import type { V3 } from "../shared/sunbound.ts";
import { converse, event, say, type Sun } from "./sunboundstate.ts";

/** Sounds at their own moments: [seconds into the stage, sound, where from the middle of the place]. */
const HEARD: Record<string, { knows: string; at: [number, string, V3][] }> = {
  "tide.bells": { knows: "r_lift", at: [[2.2, "tapped", [-9, 0.8, 46]], [9.6, "tapped", [9, -2, 30]]] },
  "garden.self": { knows: "r_quay", at: [[6.2, "breathclean", [0, 1.5, -37]], [12.4, "breathrag", [0, 1.5, -37]]] },
  "moon.answer": { knows: "r_lift", at: [[14.2, "tapped", [0, 2, 0]]] },
  "sovereign.crown": { knows: "r_witness", at: [[11, "cylout", [1.4, 1.8, -54]]] },
  "fleet.helm": { knows: "r_lift", at: [[0.3, "aligned", [0, 1.6, -70]]] },
};
/** How much longer a stage stays, for what is said in it now. */
export const longer = (g: Sun, seconds: number, knows: string) => (heardOf(g.save, knows) ? seconds : 0);

export function callbacks(g: Sun) {
  if (g.save.c !== "reenacted") return;
  const on = g.mission + "." + g.stage,
    h = HEARD[on];
  if (h && heardOf(g.save, h.knows))
    h.at.forEach(([t, cue, at], i) => {
      if (g.st < t || g.props["cb" + i]) return;
      g.props["cb" + i] = 1;
      const p = standOf(g.mission)!;
      event(g, "cue", [p.x + at[0], p.gy + at[1], p.z + at[2]], 1, cue);
    });
  switch (on) {
    // Her recording ends, and this time it is answered.
    case "ashes.cross":
    case "ashes.supplies":
    case "ashes.patrol": {
      if (!g.props.echo_helm || g.props.answered2 || !heardOf(g.save, "r_lift")) return;
      g.props.heardHelm ??= g.time;
      if (g.time - g.props.heardHelm < 11.2) return;
      g.props.answered2 = 1;
      const e = ECHOES[0];
      event(g, "cue", [e.x, height(e.x, e.z) + 0.3, e.z], 1, "tapped");
      return;
    }
    case "master.stones":
      // Only the first question: the answer they were taught to give, and then their own.
      if ((g.props.asked ?? 0) >= 1 && !g.props.own && heardOf(g.save, "r_quay")) {
        g.props.own = 1;
        if (g.props.asked === 1) g.sub = "", converse(g, "own");
      }
      if (g.props.asked > 1) g.queue = [];
      return;
    case "tempest.masts": {
      const n = MASTS.filter((m) => g.props[m.id]).length;
      if (n > (g.props.freed ?? 0)) {
        g.props.freed = n;
        event(g, "cue", [g.x, g.y + 9, g.z], 1, "fragment" + (n - 1));
        say(g, FRAGMENTS[n - 1], 4.6);
      }
      return;
    }
    case "siege.verdict": {
      const f = g.foes.find((q) => q.tag === "boss");
      if (!f || !heardOf(g.save, "r_witness")) return;
      // He looks to the people behind the clerk for the answer, and then has to look back.
      const to = g.sub.startsWith("GOVERNOR VASHKAR: You.") ? 1.77 : Math.atan2(g.x - f.x, -(g.z - f.z));
      f.h += Math.atan2(Math.sin(to - f.h), Math.cos(to - f.h)) * 0.02;
      return;
    }
  }
}
/** What was being said to three districts when it was put into the storm. */
export const FRAGMENTS = [
  "A VOICE FROM THE MAST: …will remain at their tables until the count is—",
  "A VOICE FROM THE MAST: …regrets the correction to the water of Low Obol, which was—",
  "A VOICE FROM THE MAST: …all is well. All is well. All is—",
] as const;

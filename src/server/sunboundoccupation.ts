/**
 * SUNBOUND, Reenacted: The Occupation. A year after the landing, on the same shore. The way the
 * charge went, walked back; the invitation that started it, stopped by hand; six councils asked,
 * this time; and the ships that bring people home. What the throne came to decides how it ends,
 * and nothing here takes back that the port was taken.
 */
import { clamp, smooth } from "../shared/sunbound.ts";
import { KNOWN } from "../shared/sunboundarmy.ts";
import { CITIES, HOME, KIDRAIL, deedAt, PORT } from "../shared/sunboundshore.ts";
import { MOUNTS } from "../shared/sunboundfleet.ts";
import type { Ending } from "../shared/sunbounddawn.ts";
import { endingOf } from "./sunboundafter.ts";
import { anyPressed, next, type Scene } from "./sunboundmission.ts";
import { P, aim, alive, bringIn, close, leave, need, out, put2, type Spot } from "./sunboundsaga.ts";
import { bandOf, heard, holds, once, pullAt, r3, speak, trimmed, turning } from "./sunboundhands.ts";
import { offerCue } from "./sunboundreveal.ts";
import { event, leadOf, quiet, say, spawn, type Sun } from "./sunboundstate.ts";

const drop = (g: Sun, ...keys: string[]) => { for (const k of keys) delete g.props[k]; };
const pick = (g: Sun, id: "witness" | "market") => leadOf(g).save.picks?.[id];
/** In the glass under her nose again, with a trigger that is locked. */
function seated(g: Sun) {
  const p = P(g);
  g.mode = "still";
  g.props.seat = 1;
  for (const q of g.party) {
    const m = MOUNTS[q.seat];
    Object.assign(q, { x: p.x + m.x, y: p.gy + m.y, z: p.z + m.z, vx: 0, vy: 0, vz: 0, floor: true, drawn: false });
    q.armed = false;
  }
}
/** On the ground, a year on. Nobody is at war here until somebody says so. */
function year(x: number, z: number, yaw: number, y: number, keep?: (g: Sun) => void): Scene["enter"] {
  return (g, resumed) => {
    const sat = !!g.props.seat;
    g.mode = "walk";
    g.tod = 0.4;
    g.arena = null;
    g.army = null;
    g.foes = [];
    g.allies = [];
    drop(g, "seat", "mount", "lean", "leaving", "hold", "yield");
    const war = leadOf(g).save.war;
    Object.assign(g.props, { hatch: 1, shutter: 1, year: 1, twelve: war?.t || 1, passes: war?.x ?? 0, felled: war?.f ?? 0, ...(war?.c ? { scrape: -1 } : {}) });
    for (const p of g.party) (p.armed = true), (p.drawn = false);
    if (resumed || sat || Math.hypot(g.x - P(g).x - x, g.z - P(g).z - z) > 26) {
      put2(g, x, z, yaw, y);
      g.fade = 1;
      g.hp = 100;
    }
    keep?.(g);
  };
}
const TAVI = (g: Sun, x: number, z: number) => {
  let f = g.allies.find((o) => o.tag === "tavi");
  if (!f) f = spawn(g, "ally", P(g).x + x, P(g).z + z, { h: 0, y: g.y + 1.5, s: "idle", tag: "tavi", man: KNOWN.tavi });
  f.hp = 90;
  return f;
};
/** What is asked about on the way back, from the rail to the water. */
const sites = (g: Sun): { id: string; at: Spot; y: number; says: (readonly [number, string])[] }[] => [
  { id: "site0", at: HOME.yard, y: PORT.low, says: [[0.2, "YARD KEEPER: Fishing boats. We hang them where the skimmers hung. Same hooks."], [5, "Who holds it?"], [6.6, "YARD KEEPER: You do. We just work here."]] },
  { id: "site1", at: HOME.pump, y: PORT.mid, says: [[0.2, g.props.twelve === 2 ? "TWELVE'S PILOT: Remember me? Wet through, both boots gone. I look after the pump now." : "TWELVE'S PILOT: Remember me? I came down over the shutter. I look after the pump now."], [5.2, "TWELVE'S PILOT: It was the battery. The wind turns it. The Companies still keep the key."]] },
  { id: "site2", at: HOME.plate, y: 1, says: [[0.2, "TAVI: All the crews that didn't come home. I read it when I can't sleep."], [4.6, "Forty."], [6.2, g.props.passes ? "TAVI: And seventy-eight" + (g.props.passes > 1 ? ", and eighty-four." : ".") : g.props.felled ? "TAVI: She was the first." : "TAVI: Just Forty. I still count her."], ...(g.props.felled ? [[10, "TAVI: And the ones the tower took. Seventy-three was somebody's cousin."] as const] : [])] },
];
const OCCUPATION: Record<string, Scene> = {
  "r_line.inspect": {
    enter(g, resumed) {
      year(0, -66, Math.PI, 5, (h) => drop(h, "site0", "site1", "site2", "siteAt", "stood", "kid", "kidback"))!(g, resumed);
      seated(g);
      for (const p of g.party) (p.yaw = 0), (p.pitch = 0);
      g.fade = 0.6;
      speak(g, [[1, "TAVI: They want the port back."], [3.6, "How long did you tell them we'd stay?"], [6.6, "TAVI: I said until you came back."], [10, "OFFICER WITH THE BIRD, radio: Bay four, families. Bay five, families. …Bay six, a goat."]]);
    },
    step(g) {
      const p = g.props;
      if (!p.stood) {
        seated(g);
        if (g.st > 3 && (g.party.some((q) => q.press.fire))) once(g, "locked2", true, () => (heard(g, "stop", 0, 1.4, 132), say(g, "[The trigger is locked. Somebody has tied a ribbon on it.]", 3)));
        if (g.st < 9) return;
        g.prompt = { x: g.x, y: g.y + 0.9, z: g.z + 0.4, t: "Leave the gun", act: "interact" };
        if (!anyPressed(g, "interact") && !(g.cinema && g.st > 14)) return;
        p.stood = r3(g.st);
        g.mode = "walk";
        delete p.seat;
        g.prompt = null;
        for (const q of g.party) q.armed = true;
        put2(g, 0, -66, Math.PI, 5);
        g.fade = 1;
        TAVI(g, 1.8, -62);
        speak(g, [[1.4, "TAVI: Walk it back with me. From where we stopped to where we started."]]);
        return;
      }
      // A child on the rail by the street, two taps. She answers on her own arm and doesn't break step.
      once(g, "kid", g.party.some((q) => Math.hypot(q.x - P(g).x - KIDRAIL.kid.x, q.z - P(g).z - KIDRAIL.kid.z) < 11), () => heard(g, "railtap", KIDRAIL.x, PORT.mid + KIDRAIL.h, KIDRAIL.kid.z));
      if (p.kid && !p.kidback && g.st > p.kid + 0.95) {
        const her = TAVI(g, 0, 0);
        p.kidback = r3(g.st);
        heard(g, "platetap", her.x - P(g).x, PORT.mid + 1.2, her.z - P(g).z);
      }
      const list = sites(g), left = list.filter((s) => !p[s.id] && (s.id !== "site2" || (p.site0 && p.site1)));
      TAVI(g, 0, 0);
      if (left.length) return aim(g, [...left].sort((a, b) => close(g, a.at) - close(g, b.at))[0].at, list.filter((s) => p[s.id]).length + " of 3");
      aim(g, PORT.customs);
      once(g, "three", quiet(g), () => speak(g, [[0.4, "TAVI: The wall, the yard, the battery. All ours. I sign for them every morning."]]));
      if (p.three && quiet(g)) next(g);
    },
    things: (g) => (g.props.stood ? sites(g).filter((s) => !g.props[s.id] && (s.id !== "site2" || (g.props.site0 && g.props.site1)) && g.st - (g.props.siteAt ?? -9) > 3).map((s) => ({ ...need(s.at.x, s.at.z, s.id === "site2" ? "Read the plate" : "Ask how it is", 2.8, () => {
      g.props[s.id] = g.props.siteAt = r3(g.st || 0.01);
      g.queue = [];
      heard(g, "chalk", s.at.x, s.y + 1, s.at.z);
      speak(g, s.says);
    })(g), y: P(g).gy + s.y + 1 })) : []),
  },
  "r_line.cutoff": {
    enter: year(0, 94, 0, 1, (g) => {
      drop(g, "ring0", "ring1", "hands0", "hands1", "tries", "revoked", "band0", "band1");
      g.props.stood = 1;
      g.props.ring0 = HOME.start[0];
      g.props.ring1 = HOME.start[1];
      TAVI(g, 1.6, 92);
    }),
    step(g) {
      const p = g.props;
      TAVI(g, 0, 0);
      once(g, "goes", g.st > 0.4, () => {
        event(g, "alarm", null, 0.8, "far");
        speak(g, [[0.4, "YOUR VOICE, over the port speakers: I stood before the six councils. Each asked us to come."], [6, "MARO, radio: The reserve's turning in. All of them. They think it's an order."], [10, "TAVI: The receiver's in the wall. Two wheels. Come on!"]]);
      });
      if (g.st > 4 && !p.band0) (p.band0 = 1), bringIn(g, [["infantry", -5, 62, { hp: 44 }], ["infantry", 5, 61, { hp: 44 }], ["duelist", 0, 52, { hp: 80 }]]);
      if (p.band0 && !p.band1 && alive(g) < 2) (p.band1 = 1), bringIn(g, [["warden", -4, 38], ["infantry", 5, 36], ...(g.party.length > 1 ? [["duelist", 0, 34] as ["duelist", number, number]] : [])]);
      aim(g, PORT.customs);
      turning(g, HOME.wheels, HOME.meet, 5);
      if (!p.revoked && [0, 1].every((i) => p["ring" + i] === HOME.meet[i] && !p["hands" + i])) {
        p.revoked = r3(g.st);
        g.queue = [];
        heard(g, "relayed", 0, 4, 57);
        speak(g, [[0.4, "TAVI: That order is withdrawn. All ships, hold where you are. This is Tavi Orr, in my own voice."], [6, "RESERVE COMMAND: …Holding. For whom?"]]);
      }
      if (p.revoked && !alive(g) && quiet(g)) next(g);
    },
    things: (g) => (g.props.revoked || alive(g) ? [] : holds(g, HOME.wheels, HOME.meet, HOME.start, "the wheel")),
  },
  "r_line.vote": {
    enter: year(0, 44, 0, 3, (g) => { drop(g, "packet", "taught", "polled", "n", "nextAt"); g.props.revoked = -1; TAVI(g, 2, 42); }),
    step(g) {
      const p = g.props, open = pick(g, "witness") !== "sealed", crews = pick(g, "market") !== "ren";
      TAVI(g, 0, 0);
      aim(g, HOME.table);
      once(g, "asks", g.st > 0.6, () => speak(g, open
        ? [[0.2, "RESIDENT: That's not my mother's name. That's how a machine writes my mother's name."], [5.4, "TAVI: Ask them, then. Yourself."]]
        : [[0.2, "TAVI: Six of them, one from each city. Nobody's opened it since the day."], [4.4, "TAVI: Go on. In front of them."]]));
      if (!p.polled) return;
      p.n ??= 0;
      if (p.n < 6 && g.st > (p.nextAt ?? p.polled + 2)) {
        const i = p.n, says = ["Brine. Go home, and leave us the pumps.", "Leth. Go home.", "Old Stair. Some of you have children here. Those can stay. The guns can't.", "Coil says go.", "Varo. Go. Thank you for asking. Go.", "Breakwater. …Go. Keep the boats running."][i];
        p.n = i + 1;
        p["city" + i] = r3(g.st);
        p.nextAt = r3(g.st + 3.4);
        heard(g, "citybell" + i, HOME.table.x + (i - 2.5) * 2, 3, HOME.table.z - 5);
        say(g, CITIES[i].name.toUpperCase() + ", on its own channel: " + says, 3.2);
      }
      once(g, "counted", p.n === 6 && g.st > p.city5 + 3.8, () => speak(g, [[0.2, "TAVI: Six. That's what it sounds like when they answer."], ...(crews ? [[4.2, "TAVI: One bell each, like the well crews. Nobody rang twice."] as const] : [])]));
      if (p.counted && quiet(g)) leave(g);
    },
    things(g) {
      const p = g.props, t = HOME.table, open = pick(g, "witness") !== "sealed", crews = pick(g, "market") !== "ren";
      if (p.polled || g.st < 2) return [];
      if (!open && !p.packet) return [need(t.x, t.z, "Open the packet", 2.6, () => ((p.packet = r3(g.st)), heard(g, "paper", t.x, 1, t.z), speak(g, [[0.6, "REPRESENTATIVE: That's our no. That's my own hand. I wondered where it went."]])))(g)];
      if (!crews && !p.taught) return [need(t.x, t.z, "Show them: one bell, one answer", 2.6, () => ((p.taught = r3(g.st)), heard(g, "citybell5", t.x, 2, t.z), speak(g, [[1.2, "OPERATOR: Once? And then we wait for the others? …All right."]])))(g)];
      return [need(t.x, t.z, "Ask all six", 2.6, () => ((p.polled = r3(g.st)), (g.queue = []), heard(g, "relayed", t.x, 2, t.z)))(g)];
    },
  },
  "r_line.descent": {
    enter(g, resumed) {
      year(0, 141, 0, 3, (h) => drop(h, "pull", "mark", "hold", "miss", "wave", "waveAt", "help", "tryAt", "home", "aloft"))!(g, resumed);
      seated(g);
      g.fade = 0.8;
      g.props.aloft = 0;
      for (const p of g.party) (p.yaw = 0), (p.pitch = -0.05);
      speak(g, [[1, "MARO: Same approach. Listen to it."], [4.6, "[Maro is tapping his teeth]"], [8, "TAVI, radio: Forty-one bays. Put yourself between them and the reserve, and bring them in level."]]);
    },
    step(g, dt) {
      const p = g.props;
      seated(g);
      p.pull ??= p.mark ??= p.hold ??= p.miss ??= p.wave ??= 0;
      p.band = r3(bandOf(g));
      p.waveAt ??= 11;
      const t = g.st - p.waveAt;
      if (p.wave < 3) {
        once(g, "sw" + p.wave, t >= 0, () => heard(g, ["gust", "wake", "gust"][p.wave], 20, 6, 120, 0.6));
        p.pull = r3(t < 0 ? p.pull * Math.exp(-dt * 0.7) : p.help ? p.pull + (p.help - p.pull) * Math.min(1, dt * 1.5) : pullAt(p.wave, t, 0));
        trimmed(g, dt, t, 2, "MARO: I have the weight. Bring them level.", "MARO: That's the last of them down.");
      } else {
        p.home ??= r3(g.st);
        p.pull = r3(p.pull * Math.exp(-dt * 0.8));
        p.mark = r3(p.mark * Math.exp(-dt * 0.8));
      }
      p.lean = r3(clamp(p.pull - p.mark, -1, 1));
      // Up off the flats, a while over the water, and down again.
      p.aloft = r3(p.home ? smooth(9, 1, g.st - p.home) : smooth(1, 9, g.st));
      if (p.home && g.st - p.home > 10) next(g);
    },
  },
  "r_line.after": {
    enter: year(5, 112, 0, 2, (g) => { drop(g, "did", "whistle", "deed"); delete g.props.aloft; TAVI(g, 2.4, 104); }),
    step(g) {
      const p = g.props, e = endingOf(g);
      TAVI(g, 0, 0);
      p.end = ENDS.indexOf(e);
      once(g, "walk", g.st > 0.8, () => speak(g, FIRST[e]));
      if (!p.did) return aim(g, deedAt(p.end));
      aim(g, PORT.arch);
      once(g, "after2", quiet(g) && g.st > p.did + 2, () => speak(g, LAST[e]));
      if (!p.whistle && p.after2 && quiet(g) && close(g, { x: 0, z: 99 }) < 5) {
        p.whistle = r3(g.st);
        heard(g, "birdwhistle", 0, 4, PORT.arch.z);
        void offerCue(g, "r_line.kettle");
      }
      if (p.whistle && !g.reveal && g.st > p.whistle + 5) leave(g);
    },
    things: (g) => (g.props.did ? [] : [need(deedAt(g.props.end).x, deedAt(g.props.end).z, DEED[endingOf(g)][0], 3, () => {
      g.props.did = r3(g.st);
      g.queue = [];
      heard(g, DEED[endingOf(g)][1], deedAt(g.props.end).x, 1.2, deedAt(g.props.end).z);
      speak(g, SAID[endingOf(g)]);
    })(g)]),
  },
};
const ENDS: readonly Ending[] = ["open", "exile", "hollow", "sun"];
const DEED: Record<Ending, readonly [string, string]> = { open: ["Give back the customs book", "paper"], exile: ["Take your seal off the order", "stampdown"], hollow: ["Open your hand", "palm"], sun: ["Read the names under the windows", "sheets"] };
const FIRST: Record<Ending, readonly (readonly [number, string])[]> = {
  open: [[0.1, "TAVI: They each came for their own key. All six. This is the last door."]],
  exile: [[0.1, "TAVI: They voted us out. You could still say no to it. Nobody's forgotten that."]],
  hollow: [[0.1, "TAVI: Six crews won't lower the flag. Not till they've seen you do it."]],
  sun: [[0.1, "MARO, radio: The reserve's filled the gaps. A hundred again. Look at Forty."]],
};
const SAID: Record<Ending, readonly (readonly [number, string])[]> = {
  open: [[0.6, "OFFICER WITH THE BIRD: Who's first in line?"], [3, "WOMAN IN THE QUEUE: I've been first in line since last winter."], [6.6, "OFFICER WITH THE BIRD: Then it's yours."]],
  exile: [[0.6, "TAVI: It was only holding the page down."], [3.4, "Sign it."]],
  hollow: [[1.6, "A CHILD: Like this?"], [3.6, "You don't have to do it because I did."], [7, "A CHILD: …Like this?"]],
  sun: [[0.8, "It's a new hull."], [2.8, "MARO, radio: Somebody painted the old crew on it. In the night. Nobody's owned up."]],
};
const LAST: Record<Ending, readonly (readonly [number, string])[]> = {
  open: [[0.2, "TAVI: I don't know what I do tomorrow."], [3, "Come and look at the sea."]],
  exile: [[0.2, "TAVI: Withdrawn. As of now. It says so."]],
  hollow: [[0.2, "TAVI: They're all doing it."]],
  sun: [[0.2, "TAVI: A hundred. I counted twice."]],
};
export { OCCUPATION };
/** For the guide: where the next of them is. */
export const asked = (g: Sun): { id: string; at: Spot; y: number; n: number } | null => {
  const list = sites(g), left = list.filter((s) => !g.props[s.id] && (s.id !== "site2" || (g.props.site0 && g.props.site1)));
  return left.length ? { ...[...left].sort((a, b) => Math.hypot(g.x - out(g, a.at).x, g.z - out(g, a.at).z) - Math.hypot(g.x - out(g, b.at).x, g.z - out(g, b.at).z))[0], n: 3 - list.filter((s) => !g.props[s.id]).length } : null;
};

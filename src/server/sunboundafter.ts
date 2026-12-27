/**
 * SUNBOUND, Reenacted: after the throne. The Tomorrow Market, where people queue for what Ren is
 * going to decide; the dock where a voice with nobody behind it is still landing ships; and Orris,
 * a year on, asking to be let down. The ending the campaign was given changes the last of them.
 */
import { TUNING as C, clamp, type V3 } from "../shared/sunbound.ts";
import { DIALS, DOCK, LAND, LATCHES, MARKET, PULSE, SITES, lowered, padAt } from "../shared/sunboundafter.ts";
import { BELLS_OF, QUAY } from "../shared/sunboundorris.ts";
import { endingId, type Ending } from "../shared/sunbounddawn.ts";
import { bandOf, heard, holds, once, pullAt, r3, speak, trimmed, turning } from "./sunboundhands.ts";
import { hurt } from "./sunboundfight.ts";
import { next, type Scene } from "./sunboundmission.ts";
import { P, aim, alive, bringIn, close, from, leave, need, open, put2 } from "./sunboundsaga.ts";
import { heardOf } from "../shared/sunboundscript.ts";
import { ask, type Ask } from "./sunboundscenes.ts";
import { offerCue } from "./sunboundreveal.ts";
import { converse, event, leadOf, levelOf, quiet, say, standing, type Sun } from "./sunboundstate.ts";

const drop = (g: Sun, ...keys: string[]) => { for (const k of keys) delete g.props[k]; };
/** Everything is answered from the save of whoever's campaign this is, and never from what a file might be missing. */
const pick = (g: Sun, id: "witness" | "market") => leadOf(g).save.picks?.[id];
/** How it ended. A run that comes here without a throne behind it gets the open sky. */
export const endingOf = (g: Sun): Ending => endingId(leadOf(g).save.picks?.crown, leadOf(g).save.picks?.people);

// ——— The Tomorrow Market ———
const marketAt = (x: number, z: number, yaw: number, y: number, keep?: (g: Sun) => void) =>
  open({ tod: 0.62, start: [x, z, yaw, y], hp: true, keep: (g) => { const n = ["paper", "queue", "audit", "hour"].indexOf(g.stage); if (n > 0) for (const s of MARKET.stalls) g.props[s.id] = -1; if (n > 1) Object.assign(g.props, { shade0: 1, shade1: 1, wellgate: 1, cart: 1, way: g.props.way ?? 1 }); keep?.(g); } }, (g) => { g.foes = []; });
const SLIPS: Record<string, (g: Sun) => readonly (readonly [number, string])[]> = {
  slip0: () => [[0.2, "SELLER: Bread's four today. Nine tomorrow. You're closing a well in the morning."], [5, "Which one?"], [6.6, "SELLER: It doesn't say. Which one's extra."]],
  slip1: () => [[0.2, "SELLER: Six, here. You were kinder in this morning's."], [4, "TAVI: Same mark in the paper. Same signature. Different you."]],
  slip2: (g) => pick(g, "witness") === "public"
    ? [[0.2, "TRADER: That's the real voice, that is. Cut from the recording. Two coins a hand's width."], [5.6, "What does it say?"], [7.2, "TRADER: That bit's just breathing."]]
    : [[0.2, "CLERK: Nobody's opened the envelope. So I sell what I think is in it."], [4.8, "What's in it?"], [6.4, "CLERK: This week? A flood."]],
};
/** The way somebody is going about it: over the roofs, once they have started up. */
export const onRoof = (g: Sun) => g.y - P(g).gy > MARKET.low + 0.9 && g.z - P(g).z < 1 && g.x - P(g).x > 15;

const TOMORROW: Record<string, Scene> = {
  "r_market.paper": {
    enter: marketAt(0, 40.4, 0.1, 1, (g) => drop(g, "slip0", "slip1", "slip2", "held", "heldAt", "slips")),
    step(g) {
      const p = g.props, left = MARKET.stalls.filter((s) => p[s.id] === undefined);
      g.goal!.n = 3 - left.length + " of 3";
      once(g, "mark", g.st > 0.8, () => speak(g, [[0.1, "TAVI: There's a mark in the paper. An open hand. Hold it up to the low sun."]]));
      if (p.held && g.st - p.heldAt > 3.4) delete p.held;
      if (left.length) return aim(g, left.sort((a, b) => close(g, a) - close(g, b))[0], g.goal!.n);
      aim(g, { x: 0, z: 9 });
      once(g, "same", quiet(g), () => speak(g, [[0.2, "Three prices. One signature. Every loop the same."], [4, "TAVI: Isn't it yours?"], [5.8, "It's mine. I've never once written it the same way twice."]]));
      if (p.same && quiet(g) && g.st - (p.lastSlip ?? 0) > 4) next(g);
    },
    things: (g) => MARKET.stalls.filter((s) => g.props[s.id] === undefined && !g.props.held).map((s) => need(s.x + Math.sign(s.x) * 1.4, s.z, "Hold the slip to the low sun", 2.6, () => {
      g.props[s.id] = r3(g.st || 0.01);
      g.props.held = MARKET.stalls.indexOf(s) + 1;
      g.props.heldAt = g.props.lastSlip = r3(g.st);
      g.queue = [];
      heard(g, "slip", s.x, 1.4, s.z);
      speak(g, SLIPS[s.id](g));
    })(g)),
  },

  "r_market.queue": {
    enter: marketAt(0, 3, 0, -3, (g) => drop(g, "shade0", "shade1", "wellgate", "cart", "way", "pushed")),
    step(g) {
      const p = g.props, left = MARKET.shades.filter((s) => !p[s.id]);
      once(g, "row", g.st > 0.5, () => speak(g, [[0.1, "A WOMAN IN THE QUEUE: It's shut tomorrow! It says so! Hold your place!"], [4.6, "TAVI: That cart's full. It can't get to them through their own shades."], [9, "TAVI: Roll them aside. Or there's a weight on the roof. It says PUBLIC on it."]]));
      if (left.length) return aim(g, onRoof(g) ? MARKET.weight : left[0], onRoof(g) ? "" : 2 - left.length + " of 2");
      // Whichever it was, both are done: the lane is open, and the crew sees to the gate.
      p.way ??= 1;
      p.rollAt ??= r3(g.st);
      const t = g.st - p.rollAt;
      once(g, "off2", t > 0.8, () => ((g.queue = []), heard(g, "trolley", 0, L + 1, 0), speak(g, [[0.2, "WATER CREW: Mind your feet! Mind your feet!"], [3, p.way === 2 ? "A CHILD: They came over the roof!" : "A WOMAN IN THE QUEUE: …Go on, then. Go on. Let it through."]])));
      p.cart = r3(clamp((t - 1.2) / 13, 0, 1));
      if (p.cart > 0.62 && !p.wellgate) (p.wellgate = 1), heard(g, "gate2", 0, L + 2, MARKET.gate.z);
      aim(g, { x: 1.8, z: Math.max(-46, MARKET.cart.z0 + (MARKET.cart.z1 - MARKET.cart.z0) * p.cart + 3) });
      if (p.cart >= 1 && quiet(g) && close(g, { x: 0, z: -43 }) < 9) next(g);
    },
    things: (g) => {
      const p = g.props;
      if (MARKET.shades.every((s) => p[s.id])) return [];
      return [
        ...MARKET.shades.filter((s) => !p[s.id]).map((s) => ({ ...need(s.x, s.z + 0.8, "Roll the shade aside", 2.7, () => {
          p[s.id] = r3(g.st || 0.01);
          heard(g, "shade", s.x, L + 1, s.z);
        })(g), y: P(g).gy + L + 1.2 })),
        { ...need(MARKET.weight.x, MARKET.weight.z, "Pull the public counterweight", 2.4, () => {
          // It lifts the gate, and the two shades go up with it on the same rope.
          p.way = 2;
          p.shade0 ??= p.shade1 ??= r3(g.st || 0.01);
          p.wellgate = 1;
          p.weight = r3(g.st);
          heard(g, "weight", MARKET.weight.x, 0, MARKET.weight.z);
          say(g, "TAVI: That's what it's for. It's been painted shut nine years.");
        })(g), y: P(g).gy + MARKET.roof + 1.2 },
      ];
    },
  },

  "r_market.audit": {
    enter: marketAt(0, -46, 0, -4, (g) => { drop(g, "matched", "tries", "hands0", "hands1", "turnAt0", "turnAt1", "plateUp", "ask2"); [g.props.ring0, g.props.ring1] = DIALS.start; }),
    step(g) {
      const p = g.props;
      once(g, "meter", g.st > 0.5, () => speak(g, [[0.1, "PRESS FOREMAN: The meter says what's in the ground. The slip says what's allowed. Don't mix them up."], [5.2, "TAVI: Two dials. Like the wheels at the gatehouse. Bring the marks together."]]));
      if (p.matched === undefined) {
        turning(g, MARKET.dials, DIALS.meet, DIALS.stops);
        const good = (i: number) => p["ring" + i] === DIALS.meet[i];
        aim(g, MARKET.dials[good(0) ? 1 : 0]);
        if (good(0) && good(1) && !p.hands0 && !p.hands1) {
          p.matched = r3(g.st);
          g.queue = [];
          heard(g, "aligned", 0, L + 1, -53);
          speak(g, [[0.8, "TAVI: They match. The meter and the slip. There's plenty down there."], [4.8, "Then why is it shut?"], [6.6, "TAVI: There's a number on that plate. It was on every crate at the port."]]);
        }
        return;
      }
      aim(g, MARKET.plate);
      if (!p.plateUp) return;
      const t = g.st - p.plateUp;
      once(g, "block", t > 1, () => speak(g, [
        [0.1, "TAVI: Sun. Hand. Fish. …That's all six of us. Cut into one block."],
        [5, "PRESS FOREMAN: Registry bureau. They wanted the Strand, and a fleet needs asking. So they wrote the asking themselves."],
        [12.2, heardOf(leadOf(g).save, "r_crown") ? "We flew a hundred ships in on that letter." : "Nobody at Orris sent for the fleet."],
        [16, "PRESS FOREMAN: I printed the surrender before the first one launched. They paid on time."],
        [22, "TAVI: And these? Are these lies too?"],
        [24.6, "PRESS FOREMAN: The figures are good. It's everybody drawing a week's water on the same day."],
        [30.4, "Because of tomorrow."],
      ]));
      if (t > 32 && quiet(g)) next(g);
    },
    things(g) {
      const p = g.props;
      if (p.matched !== undefined) return p.plateUp || g.st - p.matched < 8 ? [] : [{ ...need(MARKET.plate.x, MARKET.plate.z, "Lift the plate under the meter", 2.2, () => ((p.plateUp = r3(g.st)), heard(g, "plate", 0, L + 0.6, -52.6)))(g), y: P(g).gy + L + 0.8 }];
      const list = holds(g, MARKET.dials, DIALS.meet, DIALS.start, "the dial").map((o) => ({ ...o, y: P(g).gy + L + 1.2 }));
      if ((p.tries ?? 0) >= 2 && !p.hands0 && !p.hands1) list.push({ ...need(0, MARKET.plate.z + 0.6, "Let the foreman set them", 1.6, () => (([p.ring0, p.ring1] = DIALS.meet), heard(g, "detent", 0, L + 1, -52)))(g), y: P(g).gy + L + 1.2 });
      return list;
    },
  },

  "r_market.hour": {
    enter: marketAt(4, -44.6, 1.2, -4, (g) => { drop(g, "aired", "strip"); Object.assign(g.props, { matched: -1, plateUp: -1, ring0: DIALS.meet[0], ring1: DIALS.meet[1] }); }),
    step(g) {
      const p = g.props;
      aim(g, MARKET.booth);
      once(g, "slot", g.st > 0.4, () => speak(g, [[0.1, "CLERK: You have the next hour. Every speaker on the plateau. They're expecting a decision."]]));
      if (!p.sworn && (g.st < 4 || (!g.choice && close(g, MARKET.booth) > 5.5))) return;
      const t = ask(g, HOUR);
      if (!t) return;
      if (t > 1 && !p.aired) (p.aired = r3(g.st)), heard(g, "speaker", MARKET.booth.x, L + 3, MARKET.booth.z);
      once(g, "after2", t > 6.4, () => speak(g, p.answer
        ? [[0.1, "OVER THE SPEAKERS, Ren: I haven't closed anything. Go home."], [4.4, "TAVI: Look at that. Gone, the lot of them."], [7.8, "TAVI: …There's another one starting. Outside the palace."]]
        : [[0.1, "OVER THE SPEAKERS, a well crew: Right. Is this on? Well four's fine. We'll do it by streets."], [6, "A WOMAN IN THE QUEUE: Whose street's first?"], [8.4, "TAVI: Listen to that. They're arguing about it. Properly."]]));
      if (t > 8 && quiet(g) && !p.strip) (p.strip = r3(g.st)), void offerCue(g, "r_market.strip");
      if (p.strip && !g.reveal) leave(g);
    },
  },
};
const L = MARKET.low;
const HOUR: Ask = {
  id: "market", q: "The palace has given you the next hour on every speaker.",
  a: "Give the hour to the well crews", an: "Order comes back slowly. The queue begins to run itself, and nobody in it is waiting for you.",
  b: "Use it to correct the slip", bn: "The queue is gone in minutes. The next one forms outside the palace.",
  values: ["crews", "ren"], said: ["CLERK: The crews? They'll only say what they know.", "CLERK: Thank you. They do so like to hear it from you."],
};

// ——— A Voice With No Lungs ———
const dockAt = (pad: number, x: number, z: number, yaw: number, keep?: (g: Sun) => void) =>
  open({ tod: 0.04, start: [x, z, yaw, 1], hp: true, keep: (g) => { g.props.pad = pad; keep?.(g); } }, (g) => { g.foes = []; });
/** How many are waiting on the courier: fewer where people have begun to sort out their own hours. */
export const waiting = (g: Sun) => (pick(g, "market") === "ren" ? 31 : 9);
const PROMPTS: Record<string, { t: string; says: (g: Sun) => readonly (readonly [number, string])[] }> = {
  flight: { t: "Ask for the flight number", says: () => [[0.05, "ESKA'S VOICE: Seven-one-one-four. Clear to land."]] },
  glove: { t: "Ask what happened to the glove", says: () => [[1.6, "ESKA'S VOICE: Glove, left, one. Charged to hull maintenance. Paid."]] },
  taps: { t: "Tap twice on the panel", says: () => [[2.2, "ESKA'S VOICE: …Destination?"]] },
};
const NO_LUNGS: Record<string, Scene> = {
  "r_return.cross": {
    enter: dockAt(0, 0, 46.4, 0, (g) => drop(g, "best")),
    step(g) {
      const p = g.props, at = P(g),
        n = Math.max(...standing(g).map((s) => (s.floor ? padAt(s.x - at.x, s.z - at.z) : -1)));
      if (n > (p.best ?? 0)) (p.best = n), heard(g, "padlit", DOCK.pads[n].x, 0, DOCK.pads[n].z);
      once(g, "calls", g.st > 1, () => speak(g, [[0.1, "ESKA'S VOICE: You're drifting. Bring her in on my mark."], [4.4, "MARO, radio: There's no one on that dock. I've looked twice."], [8.4, "Run, and press {dodge} at the edge."]]));
      const to = Math.min(3, (p.best ?? 0) + 1);
      p.pad = to;
      aim(g, DOCK.pads[to], (p.best ?? 0) + " of 3");
      if ((p.best ?? 0) >= 3 && standing(g).every((s) => padAt(s.x - at.x, s.z - at.z) === 3)) next(g);
    },
  },

  "r_return.tow": {
    enter: dockAt(3, DOCK.bay.x, DOCK.bay.z, Math.PI / 2, (g) => drop(g, "pull", "mark", "hold", "miss", "wave", "waveAt", "help", "tryAt", "w0", "w1", "w2", "atBay")),
    step(g, dt) {
      const p = g.props;
      once(g, "maro", g.st > 0.5, () => speak(g, [[0.1, "MARO, radio: There's a courier in the far shed and the doors are shutting. I've got her on a line."], [5.4, `COURIER, radio: ${waiting(g) === 31 ? "Thirty-one aboard. They all came at once. They'd read they should." : "Nine aboard. The rest gave up their places."}`]]));
      if (!p.atBay) {
        // The needles are on the wall beside the opening; somebody has to go and stand at them.
        aim(g, DOCK.bay);
        if (standing(g).some((s) => from(g, s, DOCK.bay) < 1.7)) (p.atBay = r3(g.st)), heard(g, "clip", DOCK.bay.x, 1.3, DOCK.bay.z);
        return;
      }
      g.mode = "still";
      aim(g, { x: 40, z: DOCK.bay.z });
      p.pull ??= p.mark ??= p.hold ??= p.miss ??= p.wave ??= 0;
      p.band = r3(bandOf(g));
      p.waveAt ??= r3(g.st + 3.4);
      const t = g.st - p.waveAt;
      if (p.wave >= 3) {
        p.pull = r3(p.pull * Math.exp(-dt * 0.8));
        p.mark = r3(p.mark * Math.exp(-dt * 0.8));
        once(g, "clear3", g.st - p.waveAt > 0.8, () => (heard(g, "clear", 30, 2, DOCK.bay.z), speak(g, [[2.6, "COURIER, radio: We're out. Who was that on the trim?"], [5.4, "MARO, radio: Passenger."]])));
        if (g.st - p.waveAt > 9 && quiet(g)) next(g);
        return;
      }
      if (t < 0) p.pull = r3(p.pull * Math.exp(-dt * 0.7));
      else {
        once(g, "w" + p.wave, true, () => {
          heard(g, ["carrier", "gust", "vane"][p.wave], 30, 4, DOCK.bay.z);
          if (p.wave === 1) speak(g, [[0.4, "ESKA'S VOICE: Cut the line. You're cleared to cut the line."], [4.4, "MARO, radio: Nobody touch that line."]]);
          if (p.wave === 2) event(g, "quake", null, 0.6);
        });
        p.pull = r3(p.help ? p.pull + (p.help - p.pull) * Math.min(1, dt * 1.5) : pullAt(p.wave, t, 0));
      }
      trimmed(g, dt, t, p.wave === 1 ? 5 : 2, "MARO, radio: I've got most of it. Bring the marks together.", "MARO, radio: Level. She's through the doors!");
    },
  },

  "r_return.test": {
    enter: dockAt(3, 0, -19.4, 0, (g) => drop(g, "flight", "glove", "taps", "asked3", "talkAt", "lastAsk")),
    step(g) {
      const p = g.props, n = DOCK.prompts.filter((q) => p[q.id]).length;
      once(g, "tapNew", g.st > 0.5, () => speak(g, [[0.1, "ESKA'S VOICE: Passenger. Bring her in. Bring her in. Bring her in."], [4.6, "MARO, radio: It's her. Isn't it?"], [6.8, "Ask it something she never sent."]]));
      p.talk = quiet(g) ? 0 : 1;
      if (n < 2) return aim(g, DOCK.prompts.filter((q) => !p[q.id]).sort((a, b) => close(g, a) - close(g, b))[0], n + " of 2");
      aim(g, DOCK.speaker);
      once(g, "knows", quiet(g) && g.st - p.lastAsk > 3.4, () => speak(g, [[0.3, "MARO, radio: Well?"], [2, "It has every word she ever sent."], [5, "It hasn't got one she didn't."]]));
      if (p.knows && quiet(g)) next(g);
    },
    things: (g) => {
      const p = g.props;
      if (!p.tapNew || g.st < 1.6 || DOCK.prompts.filter((q) => p[q.id]).length > 1 || (p.lastAsk && g.st - p.lastAsk < 3.6)) return [];
      return DOCK.prompts.filter((q) => !p[q.id]).map((q) => need(q.x, q.z, PROMPTS[q.id].t, 1.65, () => {
        p[q.id] = p.lastAsk = r3(g.st);
        g.queue = [];
        g.sub = "";
        heard(g, q.id === "taps" ? "tapped" : "key", q.x, 1.2, q.z);
        speak(g, PROMPTS[q.id].says(g));
      })(g));
    },
  },

  "r_return.refuse": {
    enter: dockAt(3, DOCK.stand.x, DOCK.stand.z, 0, (g) => drop(g, "dead0", "dead1", "dead2", "pAt", "pMiss", "breaker", "still2", "plateOut", "stay", "tapCue", "turned", "from")),
    step(g) {
      const p = g.props, dead = [0, 1, 2].filter((i) => p["dead" + i]).length;
      once(g, "order", g.st > 0.4, () => speak(g, [[0.1, "ESKA'S VOICE: All ships. Release your lines. Release your lines."], [4.2, "MARO, radio: It's on the wide channel. If anyone does what she says—"]]));
      if (dead < 3 && !p.breaker) {
        aim(g, DOCK.stand, dead + " of 3");
        if (p.pAt === undefined) return void (p.pAt = r3(g.st + 3.4));
        const t = g.st - p.pAt;
        if (t < 0) return;
        once(g, "warn" + dead + "_" + (p.pMiss ?? 0), true, () => heard(g, "charge", DOCK.horn.x, DOCK.horn.y, DOCK.horn.z));
        once(g, "fly" + dead + "_" + (p.pMiss ?? 0), t > PULSE.warn, () => heard(g, "pulse", DOCK.horn.x, DOCK.horn.y, DOCK.horn.z));
        if (t < PULSE.warn + PULSE.fly) return;
        // It goes for whoever stands nearest the horn, and it is turned the way a blade is turned.
        const s = standing(g).sort((a, b) => from(g, a, DOCK.horn) - from(g, b, DOCK.horn))[0];
        p.pAt = r3(g.st + PULSE.gap);
        if (!s) return;
        const k = Math.min(3, p.pMiss ?? 0), window = C.parry * levelOf(s).parry * (1 + 0.5 * k),
          shut = s.x - P(g).x < -9.4 && s.z - P(g).z < -25,
          at: V3 = [s.x, s.y + 1.3, s.z];
        if (shut) return;
        if ((s.guard && (s.time - s.guardAt <= window || k >= 3)) || (s.cinema && k >= 1)) {
          p["dead" + dead] = r3(g.st);
          p.fromX = r3(s.x - P(g).x), p.fromZ = r3(s.z - P(g).z);
          p.pMiss = 0;
          event(g, "parry", at, 1);
          heard(g, "receiver", DOCK.dead[dead].x, 1.8, DOCK.dead[dead].z);
          say(g, ["ESKA'S VOICE: Release your—", "ESKA'S VOICE: Release—", "ESKA'S VOICE: —"][dead], 2);
          return;
        }
        p.pMiss = (p.pMiss ?? 0) + 1;
        if (s.guard) event(g, "guard", at, 0.7);
        else if (s.hp > 24) hurt(s, 7);
        if (!g.sub) say(g, p.pMiss > 1 ? "MARO, radio: There's a breaker behind the padded screen, if you'd rather." : "MARO, radio: Guard as it reaches you. Not before.");
        return;
      }
      p.still2 ??= r3(g.st);
      once(g, "hush2", g.st - p.still2 > 0.4, () => ((g.queue = []), heard(g, "breaker", DOCK.breaker.x, 1.4, DOCK.breaker.z, p.breaker ? 1 : 0.4), speak(g, [[1, "MARO, radio: They heard it. Nobody let go."], [4, "MARO, radio: You could wipe it. All of it. There's a switch."], [7.6, "Those are hers. The plate isn't."]])));
      aim(g, DOCK.plate);
      if (!p.plateOut) return;
      const t = g.st - p.plateOut;
      once(g, "last", t > 1.4, () => speak(g, [[0.1, "ESKA'S VOICE: Passenger. Where are we going?"], [3.6, "You get to stay."]]));
      if (t > 8.4 && quiet(g) && !p.tapCue) (p.tapCue = r3(g.st)), void offerCue(g, "r_return.tap");
      if (p.tapCue && !g.reveal) leave(g);
    },
    things: (g) => {
      const p = g.props;
      if (p.plateOut) return [];
      if (p.still2) return g.st - p.still2 > 1 ? [need(DOCK.plate.x, DOCK.plate.z, "Lift out the plate that gives orders", 2, () => ((p.plateOut = r3(g.st)), (g.queue = []), heard(g, "plate", 0, 1.1, -27)))(g)] : [];
      return [need(DOCK.breaker.x, DOCK.breaker.z, "Pull the insulated breaker", 2.2, () => ((p.breaker = r3(g.st || 0.01)), say(g, "ESKA'S VOICE: Release your—", 2)))(g)];
    },
  },
};

export const AFTER_SCENES: Record<string, Scene> = { ...TOMORROW, ...NO_LUNGS };

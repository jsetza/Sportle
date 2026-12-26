/**
 * SUNBOUND, Reenacted: the scenes only the second campaign has. Seven Above Us, Everybody
 * Downstairs and In My Name before the fall; the Tomorrow Market, the voice with no lungs and the
 * eighth line after the throne. Nothing here waits on the wall clock for the player: a scene goes
 * on when what it asks for has been done, and what is said is said in between.
 */
import { clamp, lerp, smooth } from "../shared/sunbound.ts";
import { HERON, PASS, cageFall, jawAt } from "../shared/sunboundorris.ts";
import { anyPressed, leaning, next, type Scene } from "./sunboundmission.ts";
import { P, aim, leave, need, open, out, put2, type Cut } from "./sunboundsaga.ts";
import { event, forwardish, quiet, say, type Sun } from "./sunboundstate.ts";

/** Kept short on the wire: nobody sees a thousandth of a needle. */
const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** Lines, each so many seconds from now. */
const speak = (g: Sun, list: readonly (readonly [number, string])[]) => list.forEach(([t, s]) => g.queue.push({ t: g.time + t, s }));
/** Once, when its moment comes. */
function once(g: Sun, key: string, when: boolean, go: () => void) {
  if (!when || g.props[key]) return;
  g.props[key] = 1;
  go();
}
/** A sound with a place, in the place's own numbers. */
const heard = (g: Sun, t: string, x: number, y: number, z: number, p = 1) => event(g, "cue", [P(g).x + x, P(g).gy + y, P(g).z + z], p, t);

// ——— Seven Above Us ———
/** Three things that happen to the tow: how hard each pulls, and the uneasy part of it. */
export const WAVES = [{ pull: 0.55, sway: 0.07 }, { pull: -0.62, sway: 0.09 }, { pull: 0.88, sway: 0.05 }] as const;
export const TRIM = { band: 0.22, kind: 0.07, hold: 1.5, miss: 4, help: 8, rate: 0.8 } as const;
/** How far apart the marks may be and still count, kinder after each miss. */
export const bandOf = (g: Sun) => TRIM.band + TRIM.kind * Math.min(3, g.props.miss ?? 0);
/** What the load does at the disturbance's own time, before anyone answers it. */
function pullAt(wave: number, t: number, sat: number) {
  const w = WAVES[wave],
    from = wave === 2 ? 1.5 : 0,
    full = w.pull * smooth(from, from + (wave === 2 ? 0.9 : 1.8), t);
  // Three rooms of people sit down, and the needles feel it.
  return lerp(full, w.pull * 0.4, sat) + w.sway * (1 - sat) * Math.sin(t * 1.7) * smooth(from, from + 2, t);
}
const cruise = (g: Sun, to: number, dt: number) => (g.props.way = r3(Math.min(to, (g.props.way ?? 0) + dt * 0.012)));
/** Where aboard, which way round, and what is already behind us. */
const aboard = (x: number, z: number, yaw: number, way: number) =>
  open({ tod: 0.38, start: [x, z, yaw, 1], keep: (g) => { if (g.stage !== "brake") g.props.brake = -1; if (g.stage === "berth") Object.assign(g.props, { red0: 1, red1: 1, vane: -1 }); if (g.stage === "fork") g.props.vane = -1; } }, (g, resumed) => {
    g.armed = g.stage === "fork";
    g.drawn = g.armed;
    g.props.tool = g.armed ? 1 : 0;
    if (resumed) g.props.way = way;
    // Nobody's hurt before the fall, and nothing aboard can hurt them.
    g.hp = 100;
  });

const LIFT: Record<string, Scene> = {
  "r_lift.brake": {
    enter: aboard(HERON.seat.x, HERON.seat.z, Math.PI / 2 - 0.12, 0),
    step(g, dt) {
      aim(g, HERON.brake);
      const b = g.props.brake;
      if (b === undefined) {
        // The handle chatters where it is, and Eska taps it for anyone who hasn't found it.
        const n = Math.floor(g.st / 1.1);
        if (n > (g.props.chat ?? -1)) (g.props.chat = n), heard(g, "chatter", HERON.brake.x, HERON.brake.y, HERON.brake.z, 0.6);
        const k = Math.floor(g.st / 6);
        if (k > (g.props.taps ?? 0)) (g.props.taps = k), (g.props.tapAt = r3(g.st)), heard(g, "tapped", HERON.brake.x, HERON.brake.y, HERON.brake.z);
        return;
      }
      const t = g.st - b;
      once(g, "stripe", t > 0.35, () => heard(g, "winch", 12, 4, 6));
      once(g, "hush", t > 2.4, () => heard(g, "palm", HERON.cable.x, 1, HERON.cable.z, 0.5));
      if (t > 13.6 && quiet(g)) next(g);
      void dt;
    },
    things: (g) => (g.props.brake === undefined ? [{ ...need(HERON.brake.x, HERON.brake.z, "Pull the yellow brake", 2.6, () => {
      g.props.brake = r3(g.st || 0.01);
      g.props.cage = r3(cageFall(g.st));
      event(g, "lever", [P(g).x + HERON.brake.x, P(g).gy + HERON.brake.y, P(g).z + HERON.brake.z], 1, "brake");
      g.queue = [];
      g.sub = "";
      speak(g, [[4.4, "MARO, radio: Who's got us?"], [6.2, "ESKA: Courier. One passenger."], [8.3, "TAVI: Tell your passenger I owe them a window."]]);
    })(g), y: P(g).gy + HERON.brake.y }] : []),
  },

  "r_lift.trim": {
    enter: aboard(HERON.glass.x, HERON.glass.z, 0, 0.05),
    step(g, dt) {
      const p = g.props;
      g.mode = "still";
      aim(g, { x: 0, z: -30 });
      cruise(g, 0.12 + 0.2 * (p.wave ?? 0), dt * 1.6);
      p.pull ??= p.mark ??= p.hold ??= p.miss ??= p.wave ??= 0;
      p.band = r3(bandOf(g));
      p.waveAt ??= r3(g.st + 4.6);
      const t = g.st - p.waveAt;
      if (p.wave >= 3) {
        p.pull = r3(p.pull * Math.exp(-dt * 0.8));
        p.mark = r3(p.mark * Math.exp(-dt * 0.8));
        if (g.st - p.waveAt > 2.6 && quiet(g)) next(g);
        return;
      }
      if (t < 0) {
        p.pull = r3(p.pull * Math.exp(-dt * 0.7));
      } else {
        once(g, "w" + p.wave, true, () => {
          if (p.wave === 0) heard(g, "gust", 14, 2, -2);
          if (p.wave === 1) heard(g, "carrier", -30, 60, -40);
          if (p.wave === 2) {
            // Seen first, heard when the sound has come all that way.
            p.vane = r3(g.st || 0.01);
            speak(g, [[3, "MARO: The weight keeps changing."], [5.1, "TAVI: They're running to the high side."], [7.5, "Tell them to sit."], [9.5, "TAVI, over the city speakers: Orris. On the floor. Hold someone's hand."]]);
          }
        });
        if (p.wave === 2) {
          once(g, "blow", t > 1.4, () => (heard(g, "vane", 10, 40, 0), event(g, "quake", null, 0.7)));
          for (const [i, at] of [12.2, 13.5, 14.8].entries()) once(g, "sat" + i, t > at, () => ((p.sit = i + 1), (p["sitAt" + i] = r3(g.st))));
        }
        const sat = p.wave === 2 ? smooth(12.2, 16.4, t) : 0;
        p.pull = r3(p.help ? p.pull + (p.help - p.pull) * Math.min(1, dt * 1.5) : pullAt(p.wave, t, sat));
      }
      // The trim itself: held over, it goes on moving; let go, it stays.
      const lean = clamp(leaning(g)[0], -1, 1),
        gap = p.pull - p.mark,
        right = Math.sign(lean) === Math.sign(gap),
        eager = (p.miss >= 2 || g.assist === 2) && right ? 1.35 : 1;
      if (Math.abs(lean) > 0.08) p.mark = r3(clamp(p.mark + lean * TRIM.rate * eager * dt, -1.1, 1.1));
      else if (g.cinema && Math.abs(gap) > 0.02) p.mark = r3(p.mark + Math.sign(gap) * Math.min(Math.abs(gap), 0.5 * dt));
      if (t < 0) return;
      const inside = Math.abs(p.pull - p.mark) < p.band,
        // The last one is not over until everyone has sat down, whatever the needles say.
        ready = p.wave === 0 ? t > 1.6 : p.wave === 1 ? t > 7 : t > 15;
      if (!ready) return;
      p.tryAt ??= r3(g.st);
      if (inside) p.hold = r3(p.hold + dt);
      else {
        if (p.hold > 0.4) p.miss++;
        p.hold = 0;
        if (g.st - p.tryAt > TRIM.miss * (1 + p.miss)) p.miss++;
        if (!p.help && g.st - p.tryAt > TRIM.help) {
          // Eska takes the weight of it and leaves the last touch to whoever is at the glass.
          p.help = r3(clamp(p.mark + Math.sign(gap || 1) * (p.band + 0.16), -1, 1)) || 0.01;
          say(g, "ESKA: I have the weight. Bring the marks together.");
        }
      }
      if (p.hold < TRIM.hold) return;
      event(g, "lesson", null, 1, "trim");
      p.wave++;
      p.hold = p.miss = 0;
      p.waveAt = r3(g.st + (p.wave === 3 ? 0 : 5));
      delete p.help;
      delete p.tryAt;
      if (p.wave === 3) say(g, "ESKA: That's level. That was you.");
    },
  },

  "r_lift.fork": {
    enter: aboard(0.9, 0.6, Math.PI, 0.7),
    step(g, dt) {
      const p = g.props;
      g.mode = "walk";
      cruise(g, 0.86, dt);
      once(g, "hook", g.st > 0.3, () => speak(g, [[0.1, "ESKA: Fork's fouled. Take the cutter. Red wraps only."]]));
      const n = HERON.wraps.filter((w) => p[w.id]).length;
      if (n > (p.freed ?? 0)) {
        p.freed = n;
        p["free" + n] = r3(g.st);
        heard(g, n === 1 ? "fairing" : "clear", 6, 1, 9.4);
        if (n === 2) (g.queue = []), speak(g, [[2.6, "ESKA: What did you cut?"], [4.6, "The red ones."], [6.4, "ESKA: Good. The white one's us."]]);
      }
      const w = HERON.wraps.find((q) => !p[q.id]);
      aim(g, w ?? HERON.pedal);
      const at = w && out(g, w);
      if (at && Math.hypot(at.x - g.x, at.z - g.z) < 2.6) g.prompt = { ...at, y: g.y + 1.5, t: w.line ? "Cut straight down through the wrap" : "Cut straight across the wrap", act: "slash" };
    },
    things: (g) => ((g.props.freed ?? 0) > 1 ? [need(HERON.pedal.x, HERON.pedal.z, "Step on the docking pedal", 2, () => {
      event(g, "lever", null, 1, "pedal");
      next(g);
    })(g)] : []),
  },

  "r_lift.berth": {
    enter(g, resumed) {
      aboard(HERON.pedal.x - 0.45, HERON.pedal.z, Math.PI / 2, 0.86)!(g, resumed);
      // The way in from the gallery is short; the view turns to the opening by itself.
      if (!resumed) put2(g, HERON.pedal.x - 0.45, HERON.pedal.z, Math.PI / 2, 1);
      g.props.pass = 0;
    },
    step(g, dt) {
      const p = g.props;
      g.mode = "still";
      aim(g, HERON.jaw);
      cruise(g, p.latched === undefined ? 0.97 : 1, dt * 2);
      if (p.latched === undefined) {
        p.passAt ??= r3(g.st + 2.6);
        const pass = PASS[Math.min(p.pass, PASS.length - 1)],
          t = g.st - p.passAt,
          off = jawAt(p.pass, t),
          over = t > 0 && Math.abs(off) < pass.ok;
        once(g, "wave" + p.pass, t > 0, () => { if (!p.pass) speak(g, [[0.2, "TAVI: Slow. Slow. When they meet."]]); });
        p.over = over ? 1 : 0;
        const kind = g.cinema || p.pass >= 3 || (g.level === "story" && p.pass > 0);
        if (over) g.prompt = { x: P(g).x + HERON.jaw.x, y: P(g).gy + HERON.jaw.y + 0.4, z: P(g).z + HERON.jaw.z, t: "Lock the fork", act: "interact" };
        const now = anyPressed(g, "interact");
        if (over && (now || (kind && off > -0.05))) {
          p.latched = r3(g.st);
          p.off = r3(off);
          g.prompt = null;
          event(g, "lever", [P(g).x + HERON.jaw.x, P(g).gy + 1, P(g).z + HERON.jaw.z], 1, "latch");
          return;
        }
        if (now && t > 0.4 && off < 0) say(g, "ESKA: Not yet.");
        if (t > pass.half * 2) {
          p.pass++;
          p.passAt = r3(g.st + 1.4);
          p.scrapeAt = r3(g.st);
          heard(g, "scrape", HERON.jaw.x, 0.6, HERON.jaw.z);
          event(g, "quake", null, 0.35);
          speak(g, [[0.6, p.pass > 2 ? "ESKA: I'll catch it this time." : "ESKA: Coming round. Slower."]]);
        }
        return;
      }
      const t = g.st - p.latched;
      once(g, "foot0", t > 1.5, () => (heard(g, "bite", -3, -4, -6), event(g, "quake", null, 0.45)));
      once(g, "foot1", t > 2.7, () => (heard(g, "bite", 4, -4, 8), event(g, "quake", null, 0.3)));
      once(g, "tiles", t > 4.2, () => heard(g, "tiles", 6, 2, 9));
      once(g, "said", t > 8.6, () => {
        heard(g, "speaker", 30, 12, 0, 0.6);
        speak(g, [[0.6, "WITNESS, over the city speakers: I have walked the lower streets. I found no one there."], [6, "I've never been here."], [8.2, "TAVI: Then come downstairs."]]);
      });
      if (t > 19.4 || g.props.leaving) leave(g);
    },
  },
};

/** What a blade, a hook or a baton can part here. Only the one being faced, and never two in a stroke. */
export function orrisCuts(g: Sun): Cut[] {
  if (g.mission === "r_lift" && g.stage === "fork") {
    const left = HERON.wraps.filter((w) => !g.props[w.id]);
    if (g.props.cutAt && g.time - g.props.cutAt < 0.55) return [];
    const w = left.sort((a, b) => forwardish(g, out(g, b)) - forwardish(g, out(g, a)))[0];
    return w ? [{ id: w.id, ...out(g, w), y: P(g).gy, half: 0, r: 0.55, line: w.line, go: () => void (g.props.cutAt = r3(g.time)) }] : [];
  }
  return [];
}

export const REENACTED: Record<string, Scene> = { ...LIFT };


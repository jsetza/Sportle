/**
 * SUNBOUND, Reenacted: the scenes only the second campaign has. Seven Above Us, Everybody
 * Downstairs and In My Name before the fall; the Tomorrow Market, the voice with no lungs and the
 * eighth line after the throne. Nothing here waits on the wall clock for the player: a scene goes
 * on when what it asks for has been done, and what is said is said in between.
 */
import { clamp, lerp, smooth } from "../shared/sunbound.ts";
import { ARCHIVE, BELLS_OF, BRIDGE, RINGS, HERON, PASS, QUAY, along, cageFall, jawAt, pathLength } from "../shared/sunboundorris.ts";
import { wind } from "./sunboundai.ts";
import { fell } from "./sunboundfight.ts";
import { anyPressed, leanBy, leaning, next, type Scene } from "./sunboundmission.ts";
import { P, aim, alive, bringIn, close, leave, need, open, out, put2, type Cut, type Spot } from "./sunboundsaga.ts";
import { ask, type Ask } from "./sunboundscenes.ts";
import { offerCue } from "./sunboundreveal.ts";
import { SPECS, event, foeAlive, forwardish, gapTo, quiet, say, type Sun } from "./sunboundstate.ts";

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

// ——— Everybody Downstairs ———
/** Somebody who keeps a few steps ahead, and waits to be caught up with. */
function lead(g: Sun, key: string, path: readonly (readonly [number, number])[], dt: number) {
  const s = g.props[key] ?? 0,
    q = along(path, s);
  if (s < pathLength(path) && close(g, q) < 6.5) g.props[key] = r3(s + dt * (close(g, q) < 3.5 ? 4.4 : 3));
  return q;
}
/** What the last ticks brought, once each. */
const fresh = (g: Sun) => {
  const from = g.props.evAt ?? g.eventId;
  g.props.evAt = g.eventId;
  return g.events.filter((e) => e.id > from);
};
/** What is in Ren's hands on the quay: nothing, or the baton Tavi slid along the counter. */
const hold = (g: Sun, on: boolean) => {
  for (const p of g.party) p.armed = p.drawn = on;
  g.props.tool = on ? 2 : 0;
};
const quayAt = (x: number, z: number, yaw: number, y = 1, baton = true, keep?: (g: Sun) => void) =>
  open({ tod: 0.4, start: [x, z, yaw, y], keep: (g) => { g.props.bridgegate = 1; g.props.liftdoor = 1; g.props.evAt = g.eventId; if (g.stage !== "step" && g.stage !== "shutters") g.props.shutter = 1; keep?.(g); } }, (g, resumed) => {
    hold(g, baton);
    if (resumed) g.foes = [];
    g.hp = Math.max(g.hp, 60);
  });
const rung = (g: Sun) => BELLS_OF.filter((b) => g.props[b.id]).length;
function ring(g: Sun, i: number) {
  const b = BELLS_OF[i];
  g.props[b.id] = r3(g.st || 0.01);
  g.props.rungAt = r3(g.st);
  event(g, "cue", [P(g).x + b.at.x, P(g).gy + b.y + 3, P(g).z + b.at.z], 1, b.id);
  const n = rung(g);
  const line = ["TAVI, radio: Two strokes. That's the laundry. Forty-one people who don't exist.", "TAVI, radio: One long. Clinic. She let you ring it?", "TAVI, radio: Three. That's my niece. She counts fast."][i];
  speak(g, [[1.6, line], ...(n === 3 ? [[5.2, "TAVI, radio: That's all of them. Come and see what the desk says."] as [number, string]] : [])]);
}
/** Whoever is left on their feet has had enough of this. */
const standDown = (g: Sun) => g.foes.filter(foeAlive).forEach((f) => fell(g, f));

const DOWNSTAIRS: Record<string, Scene> = {
  "r_quay.step": {
    enter: quayAt(QUAY.door.x, QUAY.door.z, 0, 1, false, (g) => { if (g.stage === "step") delete g.props.bridgegate; g.props.tavi = 0; }),
    step(g, dt) {
      const p = g.props;
      once(g, "slide", g.st > 0.4, () => heard(g, "bridge", 0, 1, 74));
      once(g, "planted", g.st > BRIDGE.feet[0], () => heard(g, "bite", 0, 0, 66));
      if (!p.bridgegate) {
        aim(g, { x: 0, z: 79 });
        if (g.st > BRIDGE.ready) p.bridgegate = 1;
        return;
      }
      const at = P(g).z,
        q = lead(g, "tavi", QUAY.toShed, dt);
      once(g, "looked", g.z - at < QUAY.look && g.z - at > QUAY.bridge.z0, () => void offerCue(g, "r_quay.look"));
      once(g, "kettle", close(g, QUAY.kettle) < 7.5, () => speak(g, [[0.3, "You tie down the kettle?"], [2.4, "TAVI: Last crossing it went through a wall."]]));
      aim(g, close(g, QUAY.shed) < 16 ? QUAY.shed : q);
      if (close(g, { x: -12, z: 46 }) < 3.6 && !g.reveal) next(g);
    },
  },

  "r_quay.shutters": {
    enter: quayAt(-10.5, 46, -Math.PI / 2, 1, false, (g) => { g.props.ph = 0; for (const k of ["craft", "crank", "strap", "disarmed", "blow", "laugh", "shut", "seen2"]) delete g.props[k]; if (g.stage === "shutters") delete g.props.shutter; }),
    step(g, dt) {
      const p = g.props,
        now = fresh(g);
      once(g, "slidin", g.st > 0.5, () => {
        p.craft = r3(g.st);
        heard(g, "craft", 0, 6, 46);
        speak(g, [[3.4, "ASSESSOR: This floor was evacuated at dawn."], [6.4, "TAVI: Maro, what did you have for breakfast?"], [8.8, "MARO: Nothing."], [10.2, "TAVI: You're a terrible witness."]]);
      });
      once(g, "laugh", g.st > 12.4, () => {
        p.laughAt = r3(g.st);
        heard(g, "laugh", QUAY.shutter.x - 1, 1, QUAY.shutter.z, 0.6);
        if (p.ph === 0) offerCue(g, "r_quay.face");
      });
      once(g, "slidOver", g.st > 15 || (g.st > 4 && p.ph > 0), () => ((p.slid = r3(g.st)), heard(g, "slid", QUAY.baton.x, 1, QUAY.baton.z)));
      if (p.ph === 0) return aim(g, QUAY.baton);
      if (p.ph === 1) {
        const f = g.foes.find((o) => o.tag === "first"),
          two = g.foes.find((o) => o.tag === "second");
        if (!f) {
          // He has already decided. He comes from the street door, and the first thing he does can be seen coming.
          bringIn(g, [["infantry", -9.6, 45.4, { tag: "first", hp: 34, next: g.time + 1.4 }]]);
          if (!p.laughAt) say(g, "ASSESSOR: Close it.");
          return;
        }
        aim(g, foeAlive(f) ? { x: f.x - P(g).x, z: f.z - P(g).z } : two && foeAlive(two) ? { x: two.x - P(g).x, z: two.z - P(g).z } : QUAY.shed);
        if (!p.blow) {
          f.next = Math.max(f.next, g.time + 0.4);
          if (gapTo(g, f) < 2.5 && f.s !== "stagger" && f.s !== "broken" && g.time > (p.blowAt ??= g.time + 0.7)) {
            // One great overhead blow, slow enough to be read by somebody who has never held anything but a brake.
            p.blow = 1;
            wind(g, f, { ...SPECS.infantry.attacks[2], wind: g.level === "story" ? 1.7 : 1.35 });
          }
        }
        if (foeAlive(f) && now.some((e) => e.k === "parry")) {
          p.disarmed = r3(g.st);
          heard(g, "slid", f.x - P(g).x, 0.4, f.z - P(g).z);
          fell(g, f);
        }
        if (!foeAlive(f) && !p.seen2) {
          p.seen2 = r3(g.st);
          speak(g, [[0.3, p.disarmed ? "TAVI: He won't want that back." : "TAVI: That's him sat down."]]);
          bringIn(g, [["infantry", 6, 47, { tag: "second", hp: 42 }]]);
        }
        if (p.seen2 && !alive(g)) {
          p.ph = 2;
          p.crank = r3(g.st);
          heard(g, "crank", QUAY.crank.x, 1, QUAY.crank.z);
          speak(g, [[0.8, "MARO: It goes up halfway. Then it's the strap."]]);
        }
        return;
      }
      if (p.ph === 2) {
        aim(g, QUAY.strap);
        const o = out(g, QUAY.strap);
        if (g.st - p.crank > 1.2 && Math.hypot(o.x - g.x, o.z - g.z) < 3) g.prompt = { ...o, y: P(g).gy + 1.5, t: "Cut straight down through the strap", act: "slash" };
        if (p.strap) {
          p.ph = 3;
          p.shutter = 1;
          p.openAt = r3(g.st);
          heard(g, "roller", QUAY.shutter.x, 2, QUAY.shutter.z);
        }
        return;
      }
      // Nobody says anything. They are doing what they were told, three minutes ago, by somebody they had never seen.
      aim(g, QUAY.shelter);
      const t = g.st - p.openAt;
      if (g.x - P(g).x < QUAY.shutter.x - 0.6) p.inAt ??= r3(g.st);
      once(g, "asked", t > 6 || (p.inAt !== undefined && g.st - p.inAt > 3.2), () => speak(g, [[0.2, "TAVI: You can let go now."], [2.6, "TAVI: They've been told to wait for the one who said it."]]));
      if (p.asked && quiet(g) && (t > 16 || (p.inAt !== undefined && g.st - p.inAt > 8.5))) next(g);
      void dt;
    },
    things: (g) => ((g.props.ph ?? 0) === 0 && g.st > 2 ? [need(QUAY.baton.x, QUAY.baton.z, "Take the dock baton", 2.4, () => {
      hold(g, true);
      g.props.ph = 1;
      g.queue = [];
      event(g, "pickup", null, 1, "baton");
    })(g)] : []),
  },

  "r_quay.count": {
    enter: quayAt(-10, 46, Math.PI / 2, 1, true, (g) => { for (const k of ["bell0", "bell1", "bell2", "clip0", "clip1", "cart", "cartOn", "clap", "zero", "cloth", "clothAt", "panel", "sheet"]) delete g.props[k]; }),
    step(g, dt) {
      const p = g.props,
        n = rung(g);
      once(g, "asked2", g.st > 0.6, () => speak(g, [[0.2, "TAVI: Three blocks, three bells. If it rings, it's lived in. They can't argue with a bell."], [4.6, "ASSESSOR: The register shows zero."]]));
      g.goal!.n = n + " of 3";
      // The medic sets the pace; the cart only moves while somebody has the other handle.
      if (p.cartOn && !p.bell1) {
        const at = QUAY.cart.x0 - (p.cart ?? 0),
          close2 = g.party.find((q) => Math.hypot(q.x - P(g).x - at + 1.1, q.z - P(g).z - QUAY.cart.z) < 1.9);
        const way = QUAY.cart.x0 - QUAY.cart.x1;
        if (close2 && (p.cart ?? 0) < way) (p.cart = r3(Math.min(way, (p.cart ?? 0) + dt * 0.95))), (p.rolling = r3(g.st));
        if ((p.cart ?? 0) >= way && !p.reach) (p.reach = r3(g.st)), speak(g, [[0.2, "MEDIC: Brake's on. Let her do it."]]);
        if (p.reach && g.st - p.reach > 2.2) ring(g, 1);
      }
      if (p.clip0 && p.clip1 && !p.sheet) (p.sheet = r3(g.st)), heard(g, "sheets", QUAY.laundry.x + 3, 2, QUAY.laundry.z);
      // The baton comes back at the top of the school's yard.
      if (p.clap && p.bell2 && !g.armed && g.st - p.bell2 > 1.6) hold(g, true), speak(g, [[2.8, "TEACHER: Here. We kept it dry."]]);
      if (n < 3) {
        const far = (b: (typeof BELLS_OF)[number]) => (p.cartOn && b.id === "bell1" ? 0 : p.clap && b.id === "bell2" ? 0 : Math.hypot(g.x - P(g).x - b.at.x, g.z - P(g).z - b.at.z) + (Math.abs(P(g).gy + b.y - g.y) > 3 ? 46 : 0)),
          left = BELLS_OF.filter((b) => !p[b.id]).sort((a, b) => far(a) - far(b))[0];
        const spot: Spot = left.id === "bell0" ? (!p.clip0 ? QUAY.clips[0] : !p.clip1 ? QUAY.clips[1] : QUAY.laundry) : left.id === "bell1" ? { x: QUAY.cart.x0 - (p.cart ?? 0) - 1.1, z: QUAY.cart.z } : p.clap ? QUAY.schoolbell : QUAY.clapper;
        return aim(g, spot, n + " of 3");
      }
      aim(g, QUAY.court);
      if (!p.zero && g.st - p.rungAt > 2.4 && quiet(g) && close(g, QUAY.court) < 9) {
        p.zero = r3(g.st);
        g.queue = [];
        heard(g, "zero", 0, 2, 22);
        speak(g, [[0.4, "ASSESSOR: Zero."], [2, "TAVI: Three out of three. Something's eating them. Open the back."]]);
      }
      if (p.cloth) {
        const t = g.st - p.cloth;
        once(g, "overlap", t > 1.4, () => {
          BELLS_OF.forEach((b, i) => event(g, "cue", [P(g).x, P(g).gy + 3, P(g).z + 22], 0.7, "bell" + i));
          speak(g, [[2.2, "MARO: It's been ringing in there all morning."], [5, "TAVI: Sign the correction."], [7, "ASSESSOR: I don't sign corrections. I measure doors."]]);
        });
        once(g, "folds", t > 4.4, () => (p.folds = r3(g.st)));
        if (t > 3 && p.folds && quiet(g)) next(g);
      }
    },
    things(g) {
      const p = g.props,
        list = [];
      if (!p.bell0) {
        for (const c of QUAY.clips) if (!p[c.id]) list.push(need(c.x, c.z, "Release the striped clip", 2.1, () => ((p[c.id] = 1), heard(g, "clip", c.x, 1.6, c.z)))(g));
        if (p.sheet && g.st - p.sheet > 1.1) list.push(need(QUAY.laundry.x, QUAY.laundry.z, "Pull the bell rope", 2.4, () => ring(g, 0))(g));
      }
      if (!p.bell1 && !p.cartOn) list.push(need(QUAY.cart.x0 - 1.1, QUAY.cart.z, "Take the other handle", 2.2, () => ((p.cartOn = 1), heard(g, "clip", QUAY.cart.x0, 1, QUAY.cart.z), speak(g, [[0.2, "MEDIC: My pace. Not yours."]])))(g));
      if (!p.bell2 && !p.clap) list.push({ ...need(QUAY.clapper.x, QUAY.clapper.z, "Ask for the bell's clapper", 2.4, () => {
        p.clap = 1;
        hold(g, false);
        speak(g, [[0.2, "TEACHER: That's holding my door. I'll have yours, then, till you bring it back."]]);
      })(g), y: P(g).gy + QUAY.low + 1 });
      if (!p.bell2 && p.clap) list.push({ ...need(QUAY.schoolbell.x, QUAY.schoolbell.z, "Hang the clapper and ring", 2.4, () => ring(g, 2))(g), y: P(g).gy + QUAY.low + 1 });
      if (p.zero && !p.cloth && g.st - p.zero > 1) list.push(need(QUAY.court.x, QUAY.court.z, "Remove the cloth at the receiver", 2.8, () => ((p.cloth = r3(g.st)), heard(g, "sheets", 0, 1.4, 22)))(g));
      return list;
    },
  },

  "r_quay.stay": {
    enter: quayAt(3.4, 25, -0.6, 1, true, (g) => { for (const k of ["sent", "loose", "team", "done2"]) delete g.props[k]; for (const b of BELLS_OF) g.props[b.id] = -1; g.props.cloth = -1; }),
    step(g, dt) {
      const p = g.props;
      p.sent ??= 0;
      aim(g, QUAY.court);
      once(g, "wire", g.st > 0.4, () => speak(g, [[0.1, "TAVI: The archive has to hear it live. Twenty seconds. Don't let them pull the clamps."], [5, "TAVI: The technician at the far end is holding the other one with her hands."]]));
      once(g, "team1", g.st > 3, () => bringIn(g, [["infantry", -2.6, 57, { hp: 40 }], ["infantry", 2.2, 59, { hp: 40 }]]));
      once(g, "team2", p.sent > 6.5, () => {
        bringIn(g, [["infantry", 19, 52, { hp: 40 }], ["infantry", 21, 55, { hp: 40 }], ...(g.party.length > 1 || g.level === "master" ? [["duelist", 20, 58] as ["duelist", number, number]] : [])]);
        event(g, "alarm", null, 0.5, "far");
      });
      if (p.done2 === undefined) {
        const near = g.foes.filter((f) => foeAlive(f) && f.s !== "broken" && f.s !== "stagger" && Math.hypot(f.x - P(g).x, f.z - P(g).z - 22) < 4.4);
        // Somebody left alone beside it for long enough has the clamp off.
        p.fuss = near.length ? r3((p.fuss ?? 0) + dt) : r3(Math.max(0, (p.fuss ?? 0) - dt * 0.5));
        if (!p.loose && g.st > 5 && ((p.fuss > 4.5 && p.sent - (p.fixAt ?? -9) > 4) || (p.sent > 11 && !p.knocked))) {
          p.loose = 1 + ((p.knocked ?? 0) % 2);
          p.knocked = (p.knocked ?? 0) + 1;
          p.fuss = 0;
          heard(g, "clampOff", QUAY.clamps[p.loose - 1].x, 1.4, 22);
          say(g, "TAVI: Clamp's off. Put it back, anyone.");
        }
        if (!p.loose && g.st > 1.4) p.sent = r3(Math.min(20, p.sent + dt));
        if (p.sent >= 20) {
          p.done2 = r3(g.st);
          standDown(g);
          g.queue = [];
          heard(g, "relayed", 0, 2, 22);
          speak(g, [[1.2, "TAVI: It's through. They have to file it."], [4.4, "RECEIVER: I have walked the lower streets."], [7.2, "I found no one there."], [8.4, "RECEIVER: I found no one there."], [10.8, "I was twelve when I said that."], [13, "TAVI: Where?"], [14.8, "In a room where we practised telling the truth."]]);
        }
        return;
      }
      once(g, "throat", g.st - p.done2 > 3.7, () => heard(g, "throat", 0, 2, 22));
      once(g, "echoed", g.st - p.done2 > 6.6, () => heard(g, "throat", 0.4, 1.6, 24, 0.6));
      if (g.st - p.done2 > 16 && quiet(g)) next(g);
    },
    things(g) {
      const c = g.props.loose ? QUAY.clamps[g.props.loose - 1] : null;
      return c ? [need(c.x, c.z, "Put the clamp back", 2.6, () => ((g.props.loose = 0), (g.props.fixAt = g.props.sent), heard(g, "clampOn", c.x, 1.4, c.z)))(g)] : [];
    },
  },

  "r_quay.lift": {
    enter: quayAt(3.4, 20, 0.9, 1, true, (g) => { g.props.tavi = 0; delete g.props.ride; delete g.props.inside; for (const b of BELLS_OF) g.props[b.id] = -1; }),
    step(g, dt) {
      const p = g.props;
      if (p.ride === undefined) {
        const q = lead(g, "tavi", QUAY.toLift, dt);
        once(g, "off", g.st > 0.5, () => speak(g, [[0.1, "TAVI: The archive's under the reservoir. The freight lift still goes."], [3.8, "MARO: I'll stay with the receiver. Somebody should."]]));
        const arrived = close(g, QUAY.lift) < 13;
        // His own measuring stick, laid between the doors so they can't shut on her. He doesn't wait to be thanked.
        if (arrived) p.stick ??= r3(g.st);
        aim(g, arrived ? QUAY.lift : q);
        // Everybody who can stand is inside before anything shuts.
        const all = g.party.filter((s) => !s.away && !s.down),
          aboard2 = (s: Sun) => Math.abs(s.x - P(g).x - QUAY.lift.x) < QUAY.lift.hw - 0.3 && Math.abs(s.z - P(g).z - QUAY.lift.z) < QUAY.lift.hd - 0.5;
        if (all.every(aboard2) && all.length) {
          p.ride = r3(g.st);
          p.tavi = r3(pathLength(QUAY.toLift));
          delete p.liftdoor;
          heard(g, "doors", QUAY.lift.x, QUAY.low + 1, QUAY.lift.z + 3);
          speak(g, [[4.2, "MARO, radio: They're all still sat down. Nobody wants to go first."], [8, "TAVI: Tell them the kettle's on."], [10.6, "MARO, radio: It is?"], [12.2, "TAVI: It's tied down. It's not going anywhere."]]);
        }
        return;
      }
      const t = g.st - p.ride;
      aim(g, QUAY.lift);
      if (t > 15.5 && quiet(g)) leave(g);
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
  if (g.mission === "r_quay" && g.stage === "shutters" && g.props.ph === 2 && g.st - g.props.crank > 1) return [{ id: "strap", ...out(g, QUAY.strap), y: P(g).gy, half: 0, r: 0.8, line: Math.PI / 2 }];
  return [];
}

// ——— In My Name ———
const witnessAt = (x: number, z: number, yaw: number, keep?: (g: Sun) => void) =>
  open({ tod: 0.4, start: [x, z, yaw, 1], keep: (g) => { g.props.evAt = g.eventId; keep?.(g); } }, (g, resumed) => {
    hold(g, g.stage === "assessor" || g.stage === "publish");
    if (g.stage === "publish") g.props.tool = 3;
    if (resumed) g.foes = [];
    g.hp = Math.max(g.hp, 70);
  });
const TWICE = "(A throat is cleared, twice.)";
/** What each cylinder has in it. Neither of them is the order. */
const EXERCISES: Record<string, readonly (readonly [number, string])[]> = {
  west: [[0.6, "RECORDING, a student: I have walked the lower streets."], [3.8, "(A chair scrapes.)"], [5.6, "RECORDING: Can I say I haven't? I haven't."], [8.6, TWICE]],
  east: [[0.6, "RECORDING, the same student: The lamp was out, so I counted the chairs by hand."], [4.8, TWICE], [6.8, "RECORDING: I found no one there."]],
};
const NAMES = ["One.", "Two.", "Three.", "Four.", "Five.", "Six. That's all of them."];
/** The overhand rush: his heel goes back and the water shows it before he does. */
const RUSH = { ...SPECS.warden.attacks[0], wind: 1.15, strike: 0.36, rest: 1.35, lunge: 4.6, reach: 2.9, damage: 15 };

const IN_MY_NAME: Record<string, Scene> = {
  "r_witness.listen": {
    enter: witnessAt(ARCHIVE.lift.x, ARCHIVE.lift.z - 1, 0, (g) => { for (const k of ["west", "east", "playing", "playAt", "still"]) delete g.props[k]; }),
    step(g) {
      const p = g.props;
      once(g, "arrive", g.st > 1.6, () => speak(g, [[0.1, "MARO, radio: There's a voice under the water. I can hear it on this end."], [3.6, "TAVI: It's not under it. It's bouncing off it. Follow the light."]]));
      const left = ARCHIVE.cylinders.filter((c) => !p[c.id]);
      g.goal!.n = 2 - left.length + " of 2";
      if (p.playing) {
        const id = ARCHIVE.cylinders[p.playing - 1].id, end = id === "west" ? 11.4 : 9.6, t = g.st - p.playAt;
        aim(g, ARCHIVE.cylinders[p.playing - 1], g.goal!.n);
        once(g, "scrape_" + id, id === "west" && t > 3.6, () => heard(g, "chair", 0, -1, 12));
        once(g, "throat_" + id, t > (id === "west" ? 8.6 : 4.8), () => heard(g, "throat", ARCHIVE.cylinders[p.playing - 1].x, 2, 8));
        if (id === "west") once(g, "token", t > 6.9, () => void offerCue(g, "r_witness.token"));
        if (t > end && !g.reveal) {
          p[id] = r3(g.st);
          delete p.playing;
          if (left.length > 1) speak(g, [[0.3, "TAVI: That's half an order. Where's the other half?"]]);
          else speak(g, [[0.3, "The same breath. Both times."], [2.6, "TAVI: Somebody's cut you in two and sewn you up wrong."]]);
        }
        return;
      }
      if (left.length) return aim(g, left.sort((a, b) => close(g, a) - close(g, b))[0], g.goal!.n);
      aim(g, ARCHIVE.desk);
      if (quiet(g) && close(g, ARCHIVE.desk) < 7) next(g);
    },
    things: (g) => (g.props.playing ? [] : ARCHIVE.cylinders.flatMap((c, i) => (g.props[c.id] ? [] : [need(c.x, c.z, "Lay a hand on the brass", 2.7, () => {
      g.props.playing = i + 1;
      g.props.playAt = r3(g.st);
      g.props.still ??= r3(g.st);
      heard(g, "cylinder", c.x, 1.4, c.z);
      speak(g, EXERCISES[c.id]);
    })(g)]))),
  },

  "r_witness.compare": {
    enter: witnessAt(0, -5.4, 0, (g) => { for (const k of ["matched", "open", "tries", "hands0", "hands1", "turnAt0", "turnAt1"]) delete g.props[k]; g.props.west = g.props.east = -1; g.props.ring0 = RINGS.start[0]; g.props.ring1 = RINGS.start[1]; }),
    step(g) {
      const p = g.props;
      once(g, "desk", g.st > 0.4, () => speak(g, [[0.1, "TAVI: Two wheels, one for each. Bring the raised marks together and it'll play them as they really were."]]));
      if (p.matched === undefined) {
        // Holding a wheel is a thing you do with your whole weight: whoever has it stays at it, and it turns the way they lean.
        g.party.forEach((s) => {
          const i = [0, 1].find((k) => p["hands" + k] === s.seat + 1);
          if (i === undefined) return;
          const w = ARCHIVE.wheels[i];
          if (s.down || s.away) return void delete p["hands" + i];
          const o = out(g, w);
          [s.x, s.z] = [o.x, o.z + 0.75];
          s.vx = s.vz = 0;
          // One-handed play turns by itself, and lets go by itself when it is there.
          const l = g.cinema ? RINGS.meet[i] - p["ring" + i] : leanBy(s)[0], way = l > 0.45 ? 1 : l < -0.45 ? -1 : 0;
          if (!way) return void delete p["turnAt" + i];
          if (g.st - (p["turnAt" + i] ?? -9) < 0.42) return;
          p["turnAt" + i] = r3(g.st);
          const n = clamp(p["ring" + i] + way, 0, RINGS.stops - 1);
          if (n !== p["ring" + i]) (p["ring" + i] = n), heard(g, "detent", w.x, 1, w.z);
          else heard(g, "stop", w.x, 1, w.z);
        });
        const good = (i: number) => p["ring" + i] === RINGS.meet[i];
        aim(g, ARCHIVE.wheels[good(0) ? 1 : 0]);
        if (good(0) && good(1) && !p.hands0 && !p.hands1) {
          p.matched = r3(g.st);
          g.queue = [];
          heard(g, "aligned", 0, 1, -12);
          speak(g, [
            [1, "RECORDING: I have walked the lower streets."], [3.6, "RECORDING: Can I say I haven't? I haven't."], [6.4, "RECORDING, a teacher: Again. As if you had."], [9.4, TWICE],
            [11.4, "RECEIVER, the order: I have walked the lower streets. I found no one there."], [15.4, "TAVI: They took out the part where you said no."],
          ]);
        }
        return;
      }
      const t = g.st - p.matched;
      aim(g, ARCHIVE.desk);
      once(g, "scraped", t > 5.6, () => heard(g, "chair", 0, 0, -14));
      for (const [i, at] of [9.4, 13.9].entries()) once(g, "cleared" + i, t > at, () => heard(g, "throat", 0, 1.4, -12));
      if (t > 17.6 && !p.open) {
        p.open = r3(g.st);
        heard(g, "drawer", 0, 1, -12);
        speak(g, [[1.6, "Six more. All dead. All still allowed to give orders."], [5, "TAVI: That one's got the courier's mark on it."], [7.8, "Eska. When did you last give them your voice?"], [11, "ESKA, radio: Every time I land."]]);
      }
      if (p.open && g.st - p.open > 13 && quiet(g)) next(g);
    },
    things(g) {
      const p = g.props;
      if (p.matched !== undefined) return [];
      const list = ARCHIVE.wheels.flatMap((w, i) => {
        if (g.cinema && !!p["hands" + i] !== (p["ring" + i] === RINGS.meet[i])) return [];
        const who = p["hands" + i], o = out(g, w);
        return need(w.x, w.z, who ? "Let go of the wheel" : "Take hold of the wheel", 1.7, () => {
          if (who) {
            delete p["hands" + i];
            heard(g, "clip", w.x, 1, w.z);
            if (!([0, 1] as const).every((k) => p["ring" + k] === RINGS.meet[k]) && [0, 1].every((k) => p["ring" + k] !== RINGS.start[k])) p.tries = (p.tries ?? 0) + 1;
            return;
          }
          // Whoever is nearest and has their hands free.
          const s = g.party.filter((q) => !q.down && !q.away && ![0, 1].some((k) => p["hands" + k] === q.seat + 1)).sort((a, b) => Math.hypot(a.x - o.x, a.z - o.z) - Math.hypot(b.x - o.x, b.z - o.z))[0];
          if (s) p["hands" + i] = s.seat + 1;
        })(g);
      });
      if ((p.tries ?? 0) >= 2 && !p.hands0 && !p.hands1) list.push(need(ARCHIVE.desk.x, ARCHIVE.desk.z + 0.8, "Let the desk line them up", 1.9, () => ((p.ring0 = RINGS.meet[0]), (p.ring1 = RINGS.meet[1]), heard(g, "detent", 0, 1, -11)))(g));
      return list;
    },
  },

  "r_witness.assessor": {
    enter: witnessAt(0, -6, Math.PI, (g) => { for (const k of ["drain", "grate", "done3", "caught", "rushAt", "counted"]) delete g.props[k]; g.props.west = g.props.east = g.props.matched = g.props.open = -1; g.props.ring0 = RINGS.meet[0]; g.props.ring1 = RINGS.meet[1]; }),
    step(g) {
      const p = g.props;
      if (!p.guard) {
        aim(g, ARCHIVE.stair);
        once(g, "shut", g.st > 0.5, () => speak(g, [[0.1, "ASSESSOR, behind the glass: It won't stop. I've turned it off twice."], [3.4, "TAVI: There's one on the stairs. He's big."]]));
        if (g.st > 4.6) {
          p.guard = r3(g.st);
          bringIn(g, [["warden", 14.5, 25, { tag: "guard", hp: 190, next: g.time + 2 }]]);
          event(g, "alarm", null, 0.5, "far");
        }
        return;
      }
      const f = g.foes.find((o) => o.tag === "guard");
      if (f && foeAlive(f)) {
        aim(g, { x: f.x - P(g).x, z: f.z - P(g).z });
        const d = gapTo(g, f);
        // His heel first, then the shield.
        if (d > 3.4 && d < 8.5 && g.time > (p.rushAt ?? 0) && (f.s === "chase" || f.s === "circle")) {
          p.rushAt = r3(g.time + 6.5);
          p.heel = r3(g.time);
          wind(g, f, RUSH);
          heard(g, "heel", f.x - P(g).x, 0, f.z - P(g).z);
        }
        if (!p.drain && f.hp < 95) {
          p.drain = r3(g.st);
          p.grate = 1;
          heard(g, "burst", -11, 1, 22);
          event(g, "quake", null, 0.5);
          speak(g, [[0.6, "MARO, radio: You've got a pipe gone. The water's leaving."], [3.4, "TAVI: The grate's down behind the fish. Go round him!"]]);
        }
        return;
      }
      if (!p.done3) {
        p.done3 = r3(g.st);
        g.queue = [];
        heard(g, "slid", 0, 1, -11);
        speak(g, [[0.7, "TAVI: I've got it. I've got it. My hands are full — how many plates?"], ...NAMES.map((s, i) => [3.6 + i * 0.95, s] as [number, string]), [10.6, "TAVI: Thank you."]]);
      }
      aim(g, ARCHIVE.desk);
      p.counted = clamp(Math.floor((g.st - p.done3 - 3.6) / 0.95) + 1, 0, 6);
      if (g.st - p.done3 > 11.5 && quiet(g)) next(g);
    },
  },

  "r_witness.publish": {
    enter: witnessAt(0.6, -7.6, 0, (g) => { for (const k of ["shown", "told2"]) delete g.props[k]; Object.assign(g.props, { west: -1, east: -1, matched: -1, open: -1, done3: -1, counted: 6, drain: -99, grate: 1, ring0: RINGS.meet[0], ring1: RINGS.meet[1] }); }),
    step(g) {
      const p = g.props;
      aim(g, ARCHIVE.desk);
      once(g, "told2", g.st > 0.5, () => speak(g, [[0.1, "TAVI: They'll believe you."], [2.4, "That's how they did it."]]));
      if (g.st < 5 && !p.sworn) return;
      const t = ask(g, WITNESS);
      if (!t) return;
      if (t > 1.8 && !p.shown) {
        p.shown = r3(g.st);
        if (offerCue(g, p.answer ? "r_witness.sealed" : "r_witness.public")) return;
      }
      if (p.shown && !g.reveal && g.st - p.shown > 1.2 && quiet(g)) next(g);
    },
  },

  "r_witness.depart": {
    enter: witnessAt(0, -9, 0, (g) => { for (const k of ["lock0", "lock1", "tail", "palm", "fist", "launch", "receipt", "pdoor", "trolley", "early"]) delete g.props[k]; Object.assign(g.props, { west: -1, east: -1, matched: -1, open: -1, done3: -1, counted: 6, drain: -99, grate: 1, sealed: g.save.picks?.witness === "sealed" ? 1 : 0 }); }),
    step(g) {
      const p = g.props;
      once(g, "trolley", g.st > 0.3, () => ((p.trolleyAt = r3(g.st)), heard(g, "trolley", 0, 0, -28), speak(g, [[0.3, "MARO: Trolley. It pulls left."], [2.6, "TAVI: On. …No. Off. It belongs here."], [6, p.sealed ? "TAVI: Here's your receipt. One thumb. Yours." : "TAVI: Here's your receipt. Six thumbs. None of them yours."]])));
      if (!p.pdoor && g.st > 2) (p.pdoor = 1), (p.doorAt = r3(g.st)), heard(g, "pressure", 0, 1, -30);
      if (g.st > 6.2) p.receipt ??= r3(g.st);
      once(g, "running", close(g, { x: 0, z: -46 }) < 5, () => speak(g, [[0.1, "ESKA: Two locks, passenger. Port side first, it's the kind one."]]));
      const near2 = g.z - P(g).z < -42;
      if (!near2) return aim(g, { x: 0, z: -48 });
      if (!p.lock0) return aim(g, ARCHIVE.locks[0]);
      const t = g.st - p.lock0;
      once(g, "tail", t > 0.35, () => (heard(g, "tail", 0, -1, -70), event(g, "quake", null, 0.7), speak(g, [[1, "ESKA: Wait for my hand."]])));
      // One palm up until the weight is off the pin. Then it closes.
      if (t > 1.6) p.palm ??= r3(g.st);
      if (t > 7.2 && !p.fist) (p.fist = r3(g.st)), heard(g, "fist", ARCHIVE.eska.x, 1.6, ARCHIVE.eska.z);
      aim(g, ARCHIVE.locks[1]);
      if (!p.lock1) return;
      const s = g.st - p.lock1;
      once(g, "goodbye", s > 0.4, () => speak(g, [[0.1, "TAVI: Passenger! …Come back and count us."]]));
      if (s > 3.2 && !p.launch) (p.launch = r3(g.st)), void offerCue(g, "r_witness.launch");
      if (p.launch && !g.reveal) next(g);
    },
    things(g) {
      const p = g.props, [a, b] = ARCHIVE.locks;
      if (!p.lock0) return g.z - P(g).z < -44 ? [need(a.x, a.z, "Release the berth lock", 2.3, () => ((p.lock0 = r3(g.st)), heard(g, "lock", a.x, 1, a.z)))(g)] : [];
      if (p.lock1) return [];
      return [need(b.x, b.z, p.fist ? "Release the last lock" : "Wait for Eska's hand", 2.3, () => {
        if (!p.fist) {
          // Too soon: it will not move with the ship hanging on it. Nothing is lost by trying.
          if (g.st - (p.early ?? -9) > 2.4) (p.early = r3(g.st)), heard(g, "stop", b.x, 1, b.z), say(g, "ESKA: Not yet. Look at me.");
          return;
        }
        p.lock1 = r3(g.st);
        heard(g, "lock", b.x, 1, b.z);
      })(g)];
    },
  },
};
const WITNESS: Ask = {
  id: "witness", q: "The proof is in one cylinder. Who gets it?",
  a: "Give every district a copy", an: "Anyone can check it. The residents' recorded names go with it, wherever it goes.",
  b: "Send the proof under seal", bn: "The names stay with Tavi. Until it is opened, yours is the only word they have.",
  values: ["public", "sealed"], said: ["TAVI: Six copies. Then nobody can lose it for us.", "TAVI: One envelope. Then nobody else has to be in it."],
};

export const REENACTED: Record<string, Scene> = { ...LIFT, ...DOWNSTAIRS, ...IN_MY_NAME };


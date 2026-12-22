/**
 * Sportle River Rowing on the server: rooms' races at 120 Hz. Every boat, stroke, gate, drop,
 * placing and drill is decided here; phones only send strokes (side, power, forward/back, each
 * with its own id, applied once) and the rudder they hold.
 */
import {
  TUNING as C,
  SEATS,
  COURSES,
  BOT_NAMES,
  DRILLS,
  buildCourse,
  courseById,
  newBoat,
  placeBoat,
  gridSpot,
  stepBoat,
  collideBoats,
  checkGates,
  addStroke,
  botDecide,
  type Row,
  type Boat,
  type Paddler,
  type BotMind,
  type Hooks,
} from "../shared/rowing.ts";
import { randomInt } from "node:crypto";

type Control = {
  seq: number;
  last: number;
  seen: number;
  window: number;
  count: number;
  strokeId: number;
  seatAt: number;
  account?: string;
};
const controls = new WeakMap<Paddler, Control>();
type Drill = { alt: number; turn: number; armed: boolean; backAt: number; rudder: number; rudderTurn: number };
type Race = {
  seed: number;
  nextEvent: number;
  minds: Map<string, BotMind>;
  drills: Map<string, Drill>;
};
const races = new WeakMap<Row, Race>();
function random(g: Row) {
  const m = races.get(g)!;
  m.seed = (Math.imul(m.seed, 1664525) + 1013904223) >>> 0;
  return m.seed / 4294967296;
}
const pick = (v: unknown, n: number, d = 0) => (Number.isInteger(v) && Number(v) >= 0 && Number(v) < n ? Number(v) : d);
/** Options a host may set in the lobby or after a race. */
function options(g: Row, a: Record<string, unknown>) {
  const lab = g.mode === 0;
  if (typeof a.course === "string" && COURSES.some((c) => c.id === a.course && !!c.loop === lab)) g.course = a.course;
  if (lab) g.course = "lab";
  else if (courseById(g.course).loop) g.course = "willow";
  g.level = pick(a.level, 3, g.level);
  if (a.craft === "kayak" || a.craft === "canoe") g.craft = a.craft;
  if (g.mode === 5) g.craft = "canoe";
  const def = courseById(g.course);
  // -1 = the course's own time of day / weather.
  g.hour = a.hour === undefined ? g.hour : Number.isInteger(a.hour) && Number(a.hour) >= 0 && Number(a.hour) < 4 ? Number(a.hour) : def.hour;
  g.weather = a.weather === undefined ? g.weather : Number.isInteger(a.weather) && Number(a.weather) >= 0 && Number(a.weather) < 4 ? Number(a.weather) : def.weather;
}
export function newRowing(a: Record<string, unknown> = {}, seed = randomInt(4294967296)): Row {
  const mode = pick(a.mode, 6, 2);
  const g: Row = {
    mode,
    course: "willow",
    level: 1,
    craft: "kayak",
    hour: -1,
    weather: -1,
    phase: "lobby",
    paused: false,
    away: false,
    time: 0,
    clock: 0,
    firstFinish: -1,
    boats: [],
    players: [],
    events: [],
    message: "",
    until: 0,
    round: 0,
  };
  races.set(g, { seed, nextEvent: 0, minds: new Map(), drills: new Map() });
  options(g, { hour: -1, weather: -1, ...a });
  return g;
}
export const humans = (g: Row) => g.players.filter((p) => !p.bot);
export function addPaddler(g: Row, id: string, name: string, display = "host", keys = false, account?: string) {
  if (g.phase !== "lobby") throw Error("This race has started. Wait for the next one.");
  if (humans(g).length >= SEATS[g.mode][1]) throw Error("Every seat is taken");
  const p: Paddler = { id, name, display, bot: false, online: true, ready: keys, boat: "", seat: 0, keys, last: null };
  controls.set(p, { seq: -1, last: 0, seen: Date.now(), window: 0, count: 0, strokeId: -1, seatAt: -10, account });
  g.players.push(p);
  return p;
}
export function rejoin(p: Paddler) {
  const c = controls.get(p)!;
  c.seen = Date.now();
  p.online = true;
  // A fresh page sets up its grip again; the autopilot paddles until it's ready.
  p.ready = false;
  return { seq: c.seq, strokeId: c.strokeId };
}
export function disconnect(p: Paddler) {
  const c = controls.get(p);
  if (c) c.seen = 0;
  p.online = false;
}
function event(g: Row, kind: Row["events"][number]["kind"], b: Boat, x: number, y: number, z: number, side: number, power: number, text?: string) {
  const m = races.get(g)!;
  g.events.push({ id: ++m.nextEvent, kind, boat: b.id, x, y, z, side, power, time: g.time, ...(text ? { text } : {}) });
  if (g.events.length > 24) g.events.shift();
}
const hooksFor = (g: Row): Hooks => ({ event: (kind, b, x, y, z, side, power, text) => event(g, kind, b, x, y, z, side, power, text) });
function say(g: Row, text: string, duration = 1.4) {
  g.message = text;
  g.until = g.time + duration;
}
export function canStart(g: Row) {
  const h = humans(g);
  const [lo, hi] = SEATS[g.mode];
  return (
    h.length >= lo &&
    h.length <= hi &&
    h.every((p) => p.online && p.ready) &&
    (g.mode !== 4 || new Set(h.map((p) => p.display)).size >= 2) &&
    (g.mode !== 5 || h.length % 2 === 0)
  );
}
/** Build the boats for this race: tandem crews in pairs, one boat per paddler otherwise, bots to fill. */
function crew(g: Row) {
  const c = buildCourse(g.course);
  const h = humans(g);
  const boats: Boat[] = [];
  if (g.mode === 5) {
    // Pair paddlers from the same TV first, in join order.
    const left = [...h];
    while (left.length) {
      const a = left.shift()!;
      const k = left.findIndex((p) => p.display === a.display);
      const b = left.splice(k >= 0 ? k : 0, 1)[0];
      const boat = newBoat("b" + boats.length, "canoe", boats.length, a.name + " & " + b.name, [a.id, b.id], false);
      a.boat = b.boat = boat.id;
      a.seat = 0;
      b.seat = 1;
      boats.push(boat);
    }
  } else
    for (const p of h) {
      const boat = newBoat("b" + boats.length, g.craft, boats.length, p.name, [p.id], false);
      p.boat = boat.id;
      p.seat = 0;
      boats.push(boat);
    }
  const fill = g.mode === 2 || g.mode === 5 ? 6 : g.mode === 3 ? 4 : 0;
  for (let i = 0; boats.length < fill; i++) {
    const id = "b" + boats.length;
    boats.push(newBoat(id, g.mode === 5 ? "canoe" : g.craft, boats.length, BOT_NAMES[i % BOT_NAMES.length], ["bot:" + id], true));
  }
  // Humans start in the middle of the grid, bots around them.
  const order = [...boats].sort((a, b) => Number(a.bot) - Number(b.bot));
  const n = order.length;
  const slots = Array.from({ length: n }, (_, i) => i).sort((a, b) => Math.abs(a - (Math.min(5, n) - 1) / 2) - Math.abs(b - (Math.min(5, n) - 1) / 2));
  order.forEach((b, i) => {
    const spot = gridSpot(c, slots[i], n);
    placeBoat(c, b, spot.s, spot.off);
  });
  return boats;
}
export function startRowing(g: Row) {
  if ((g.phase !== "lobby" && g.phase !== "over") || !canStart(g)) throw Error("Connect and set up every paddle first");
  const m = races.get(g)!;
  m.minds.clear();
  m.drills.clear();
  g.boats = crew(g);
  for (const b of g.boats) m.drills.set(b.id, { alt: 0, turn: 0, armed: false, backAt: -10, rudder: 0, rudderTurn: 0 });
  g.events = [];
  g.time = 0;
  g.round++;
  g.firstFinish = -1;
  g.paused = g.away = false;
  g.phase = g.mode === 0 ? "race" : "countdown";
  g.clock = g.mode === 0 ? 0 : -C.countdown;
  say(g, g.mode === 0 ? "Practice: try the drills" : "Ready…", 1.2);
}
/** Host: end a practice session or a race early (results by distance). */
export function endRowing(g: Row) {
  if (g.phase === "lobby" || g.phase === "over") return;
  finish(g);
}
export function setOptions(g: Row, a: Record<string, unknown>) {
  if (g.phase !== "lobby" && g.phase !== "over") throw Error("Change the course between races");
  options(g, a);
}
export function rowingInput(g: Row, p: Paddler, a: Record<string, unknown>, now = Date.now()) {
  const c = controls.get(p),
    { seq, t } = a;
  if (
    !c ||
    !g.players.includes(p) ||
    p.bot ||
    typeof seq !== "number" ||
    !Number.isSafeInteger(seq) ||
    seq <= c.seq ||
    typeof t !== "number" ||
    !Number.isFinite(t) ||
    t <= c.last ||
    t > now + C.future ||
    now - t > C.stale
  )
    return false;
  if (now - c.window >= 1000) {
    c.count = 0;
    c.window = now;
  }
  if (++c.count > C.rate) return false;
  const rudder = a.rudder;
  if (rudder !== undefined && (typeof rudder !== "number" || !Number.isFinite(rudder) || Math.abs(rudder) > 1)) return false;
  const strokes = a.strokes;
  if (strokes !== undefined) {
    if (!Array.isArray(strokes) || strokes.length > 6) return false;
    for (const s of strokes)
      if (
        !s ||
        typeof s !== "object" ||
        !Number.isSafeInteger(s.id) ||
        s.id < 0 ||
        (s.side !== -1 && s.side !== 1) ||
        typeof s.power !== "number" ||
        !Number.isFinite(s.power) ||
        s.power < 0 ||
        s.power > 1 ||
        typeof s.back !== "boolean"
      )
        return false;
  }
  c.seq = seq;
  c.last = t;
  c.seen = now;
  p.online = true;
  if (typeof a.ready === "boolean") p.ready = a.ready;
  const boat = g.boats.find((b) => b.id === p.boat && b.crew.includes(p.id));
  const live = g.phase === "race" && !g.paused && !g.away && !!boat && boat.finish < 0 && p.ready;
  if (boat && boat.seats[p.seat]) boat.seats[p.seat].rudder = live && typeof rudder === "number" ? rudder : 0;
  if (strokes)
    for (const s of strokes as { id: number; side: number; power: number; back: boolean }[]) {
      // Each stroke id counts once, however many times the phone resends it.
      if (s.id <= c.strokeId) continue;
      c.strokeId = s.id;
      p.last = { side: s.side, power: s.power, back: s.back };
      if (!live || g.time - c.seatAt < C.minStroke) continue;
      c.seatAt = g.time;
      stroke(g, boat!, p.seat, s.side, s.power, s.back);
    }
  return true;
}
function stroke(g: Row, b: Boat, seat: number, side: number, power: number, back: boolean) {
  const first = b.count === 0,
    prev = b.lastSide;
  addStroke(b, seat, side, power, back, g.time, hooksFor(g));
  if (first && g.mode !== 0 && !back && g.clock < 0.5) {
    b.boost = 0.6;
    event(g, "start", b, b.x, b.y, b.z, 0, 1, "GOOD START!");
  }
  const d = races.get(g)!.drills.get(b.id);
  if (g.mode !== 0 || !d) return;
  if (!back) d.alt = side !== prev ? d.alt + 1 : 1;
  else d.backAt = g.time;
  drill(g, b, 0, d.alt >= 6);
  drill(g, b, 1, !back && power >= 0.8);
}
function drill(g: Row, b: Boat, k: number, ok: boolean) {
  if (!ok || b.drills[k]) return;
  b.drills[k] = true;
  event(g, "drill", b, b.x, b.y, b.z, 0, 1, "✓ " + DRILLS[k]);
}
function placings(g: Row) {
  const sorted = [...g.boats].sort((a, b) => {
    if (a.finish >= 0 && b.finish >= 0) return a.finish + a.penalty - (b.finish + b.penalty);
    if (a.finish >= 0) return -1;
    if (b.finish >= 0) return 1;
    return b.s + b.laps * 1e4 - (a.s + a.laps * 1e4);
  });
  sorted.forEach((b, i) => (b.place = i + 1));
}
function finish(g: Row) {
  placings(g);
  g.phase = "over";
  const winner = [...g.boats].sort((a, b) => a.place - b.place)[0];
  say(g, g.mode === 0 ? "Practice over" : winner ? winner.name + " wins!" : "Finished", 4);
}
/** Paddle a seat with no phone (a bot boat, or a paddler whose phone dropped). */
function autopilot(g: Row, b: Boat, seat: number, key: string, level: number) {
  const m = races.get(g)!;
  let mind = m.minds.get(key);
  if (!mind) {
    mind = { next: g.time + random(g) * 0.3, level, err: 0, errAt: 0 };
    m.minds.set(key, mind);
  }
  const c = buildCourse(g.course);
  const d = botDecide(c, b, mind, g.time, () => random(g));
  b.seats[seat].rudder = d.rudder;
  if (d.stroke) stroke(g, b, seat, d.stroke.side, d.stroke.power, d.stroke.back);
}
export function stepRowing(g: Row, now = Date.now()) {
  for (const p of g.players) if (!p.bot && !p.keys && now - controls.get(p)!.seen > C.timeout) p.online = false;
  if (g.phase === "lobby" || g.phase === "over") return;
  const h = humans(g);
  g.away = h.length > 0 && h.every((p) => !p.online || !p.ready);
  if (g.paused || g.away) return;
  const dt = C.dt;
  g.time += dt;
  g.clock += dt;
  if (g.phase === "countdown") {
    if (g.clock >= 0) {
      g.phase = "race";
      say(g, "GO!", 1);
      for (const b of g.boats) event(g, "go", b, b.x, b.y, b.z, 0, 1);
    } else return;
  }
  const c = buildCourse(g.course),
    hooks = hooksFor(g),
    m = races.get(g)!;
  for (const b of g.boats) {
    if (b.finish >= 0) {
      // Past the line: glide to a stop.
      b.strokes = [];
      for (const s of b.seats) s.rudder = 0;
      b.rx *= Math.exp(-dt * 0.8);
      b.rz *= Math.exp(-dt * 0.8);
      stepBoat(c, b, g.time, dt);
      continue;
    }
    if (b.bot) autopilot(g, b, 0, b.id, g.level);
    else
      b.crew.forEach((id, seat) => {
        const p = g.players.find((q) => q.id === id);
        if (p && (!p.online || !p.ready)) autopilot(g, b, seat, b.id + ":" + seat, 1);
      });
    const h0 = b.h;
    const { s0 } = stepBoat(c, b, g.time, dt, hooks);
    checkGates(c, b, s0, hooks);
    if (g.mode === 0) {
      const d = m.drills.get(b.id)!;
      const turn = Math.atan2(Math.sin(b.h - h0), Math.cos(b.h - h0));
      d.turn = d.turn * Math.exp(-dt / 20) + turn;
      drill(g, b, 2, Math.abs(d.turn) >= Math.PI);
      const u = b.rx * Math.cos(b.h) + b.rz * Math.sin(b.h);
      if (u > 1.8) d.armed = true;
      drill(g, b, 3, d.armed && g.time - d.backAt < 2 && Math.abs(u) < 0.35);
      if (Math.abs(b.seats[0]?.rudder ?? 0) > 0.2 && u > 1) {
        d.rudder += dt;
        d.rudderTurn += turn;
      } else d.rudder = d.rudderTurn = 0;
      drill(g, b, 4, d.rudder >= 0.8 && Math.abs(d.rudderTurn) > 0.45);
    } else if (b.s >= c.length - 2.5) {
      b.finish = g.clock;
      if (g.firstFinish < 0) g.firstFinish = g.clock;
      event(g, "finish", b, b.x, b.y, b.z, 0, 1, b.name + " finishes");
    }
  }
  collideBoats(g.boats, g.time, hooks);
  placings(g);
  if (g.mode === 0) return;
  const people = g.boats.filter((b) => !b.bot);
  if (
    people.every((b) => b.finish >= 0) ||
    (g.firstFinish >= 0 && g.clock - g.firstFinish > C.finishWait) ||
    g.clock > 600
  )
    finish(g);
}

import {
  TUNING as C,
  body,
  target,
  stepPuck,
  moveBat,
  clamp,
  sign,
  L,
  W,
  R,
  M,
  G,
  type Game,
  type Player,
  type XY,
} from "../shared/hockey.ts";
import { randomInt } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
const file = join(process.env.DATA_DIR || "data", "hockey-ratings.json");
const ratings = new Map<string, number>();
try {
  for (const [id, r] of Object.entries(
    JSON.parse(readFileSync(file, "utf8")) as Record<string, number>,
  ))
    ratings.set(id, r);
} catch {}
type Control = {
  seq: number;
  last: number;
  seen: number;
  window: number;
  count: number;
  aim: XY;
  lunge: number;
  think: number;
  account?: string;
};
const controls = new WeakMap<Player, Control>();
type Match = {
  seed: number;
  trap: number;
  dead: number;
  banks: number;
  last?: Player;
  nextEvent: number;
  feed: number;
  lastGoal?: Player;
  streak: number;
  nextGame: boolean;
};
const matches = new WeakMap<Game, Match>();
function random(g: Game) {
  const m = matches.get(g)!;
  m.seed = (Math.imul(m.seed, 1664525) + 1013904223) >>> 0;
  return m.seed / 4294967296;
}
const pick = (v: unknown, n: number, d = 0) =>
  Number.isInteger(v) && Number(v) >= 0 && Number(v) < n ? Number(v) : d;
export function newHockey(
  a: Record<string, unknown> = {},
  seed = randomInt(4294967296),
): Game {
  const mode = pick(a.mode, 7, 1),
    ranked = mode === 6;
  const g: Game = {
    mode,
    level: ranked ? 2 : pick(a.level, 3, 1),
    style: pick(a.style, 3),
    table: pick(a.table, 4),
    to: ranked ? 7 : [5, 7, 11, 0].includes(Number(a.to)) ? Number(a.to) : 7,
    best: ranked ? 1 : a.best === 3 || a.best === 5 ? a.best : 1,
    limit: ranked || a.limit === true,
    phase: "lobby",
    paused: false,
    away: false,
    players: [],
    puck: body(),
    score: [0, 0],
    wins: [0, 0],
    game: 1,
    remain: C.timed,
    serve: 0,
    side: 0,
    held: 0,
    time: 0,
    wait: 0,
    events: [],
    message: "",
    until: 0,
    target: 0,
    winner: -1,
    round: 0,
  };
  matches.set(g, {
    seed,
    trap: 0,
    dead: 0,
    banks: 0,
    nextEvent: 0,
    feed: 0,
    streak: 0,
    nextGame: false,
  });
  return g;
}
export const required = (g: Game) => [1, 1, 2, 2, 2, 4, 2][g.mode];
export function addHockey(
  g: Game,
  id: string,
  name: string,
  display = "host",
  bot = false,
  account?: string,
) {
  const seats = g.players.filter((p) => !p.bot);
  if (g.phase !== "lobby" || (!bot && seats.length >= required(g)))
    throw Error("No open mallet");
  if (
    g.mode === 6 &&
    account &&
    seats.some((p) => controls.get(p)?.account === account)
  )
    throw Error("Use a different account for the second player");
  let team = bot ? 1 : g.mode === 4 ? 0 : seats.length % 2;
  if (g.mode === 5) {
    const local = seats.find((p) => p.display === display);
    if (local) team = local.team;
    else if (seats.length) team = 1 - seats[0].team;
    if (seats.filter((p) => p.team === team).length === 2) team = 1 - team;
  }
  const p: Player = {
    ...body(-sign(team) * 0.83),
    id,
    name,
    display,
    team,
    bot,
    ready: bot,
    online: true,
    hits: 0,
    speed: 0,
    goals: 0,
    rating: account ? (ratings.get(account) ?? 1000) : 1000,
  };
  controls.set(p, {
    seq: -1,
    last: 0,
    seen: Date.now(),
    window: 0,
    count: 0,
    aim: { x: p.x, y: p.y },
    lunge: -10,
    think: 0,
    account,
  });
  g.players.push(p);
  return p;
}
export function rejoin(p: Player) {
  const c = controls.get(p)!;
  c.seen = Date.now();
  p.online = true;
  // A fresh page still needs to restore its grip before play can resume.
  p.ready = false;
  return c.seq;
}
export function disconnect(p: Player) {
  controls.get(p)!.seen = 0;
  p.online = false;
}
export function hockeyInput(
  g: Game,
  p: Player,
  a: Record<string, unknown>,
  now = Date.now(),
) {
  const c = controls.get(p),
    { seq, t, x, y } = a;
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
  if (x !== undefined || y !== undefined) {
    if (
      typeof x !== "number" ||
      typeof y !== "number" ||
      !Number.isFinite(x) ||
      !Number.isFinite(y)
    )
      return false;
    c.aim = target(p.team, x, y);
  }
  if (
    a.flick === true &&
    g.phase === "playing" &&
    !g.paused &&
    !g.away &&
    g.time - c.lunge >= C.cooldown
  )
    c.lunge = g.time;
  c.seq = seq;
  c.last = t;
  c.seen = now;
  p.online = true;
  if (typeof a.ready === "boolean") p.ready = a.ready;
  return true;
}
export function canStart(g: Game) {
  const humans = g.players.filter((p) => !p.bot);
  return (
    humans.length === required(g) &&
    humans.every((p) => p.online && p.ready) &&
    (g.mode !== 3 || new Set(humans.map((p) => p.display)).size === 2)
  );
}
function say(g: Game, text: string, duration = 1.1) {
  g.message = text;
  g.until = g.time + duration;
}
function event(
  g: Game,
  kind: string,
  x: number,
  y: number,
  power: number,
  team = -1,
) {
  const m = matches.get(g)!;
  g.events.push({ kind, x, y, power, team, id: ++m.nextEvent, time: g.time });
  if (g.events.length > 8) g.events.shift();
}
function serve(g: Game, team: number) {
  const m = matches.get(g)!;
  g.phase = "playing";
  g.side = g.serve = team;
  g.held = g.wait = 0;
  m.dead = m.trap = m.banks = 0;
  m.last = undefined;
  m.feed = g.time + 3.6;
  g.puck = body(-sign(team) * C.serve, (random(g) - 0.5) * 0.22);
  if (!g.mode) {
    g.puck = body(
      0.83,
      (random(g) - 0.5) * 0.45,
      -(1.3 + random(g) * 2.8),
      (random(g) - 0.5) * 3,
    );
    g.target = random(g) > 0.5 ? 0.31 : -0.31;
  }
  for (const p of g.players) {
    const c = controls.get(p)!,
      side = g.players.filter((q) => q.team === p.team);
    Object.assign(
      p,
      body(
        -sign(p.team) * 0.84,
        side.length > 1 ? (side[0] === p ? -0.18 : 0.18) : 0,
      ),
    );
    c.think = g.time + C.botDelay[g.level];
    c.lunge = -10;
    c.aim = { x: p.x, y: p.y };
  }
  say(
    g,
    g.mode
      ? (team ? "Double ring" : "Single ring") + " serves"
      : "Hit the lit bank target",
    0.8,
  );
}
export function startHockey(g: Game) {
  if ((g.phase !== "lobby" && g.phase !== "over") || !canStart(g))
    throw Error("Connect and set up every mallet first");
  if (g.phase === "lobby" && (g.mode === 1 || g.mode === 4))
    for (let i = 0; i < (g.mode === 4 ? 2 : 1); i++)
      addHockey(g, "bot" + i, ["Nova", "Flux"][i], "cpu", true);
  g.wins = [0, 0];
  g.score = [0, 0];
  g.game = 1;
  g.winner = -1;
  g.events = [];
  g.time = 0;
  g.round++;
  g.remain = C.timed;
  g.paused = g.away = false;
  const m = matches.get(g)!;
  m.streak = 0;
  m.nextGame = false;
  for (const p of g.players) {
    p.hits = p.speed = p.goals = 0;
  }
  serve(g, random(g) < 0.5 ? 0 : 1);
}
function rank(g: Game) {
  if (g.mode !== 6) return;
  const [a, b] = g.players;
  const delta = Math.round(
    24 *
      ((g.winner === 0 ? 1 : 0) -
        1 / (1 + 10 ** ((b.rating - a.rating) / 400))),
  );
  a.rating += delta;
  b.rating -= delta;
  for (const p of g.players) {
    const id = controls.get(p)?.account;
    if (id) ratings.set(id, p.rating);
  }
  if (ratings.size)
    try {
      mkdirSync(process.env.DATA_DIR || "data", { recursive: true });
      writeFileSync(file + ".tmp", JSON.stringify(Object.fromEntries(ratings)));
      renameSync(file + ".tmp", file);
    } catch (e) {
      console.error("Saving Hockey ratings", e);
    }
}
function endGame(g: Game, team: number) {
  g.wins[team]++;
  if (g.wins[team] > g.best / 2) {
    g.phase = "over";
    g.winner = team;
    rank(g);
  } else {
    matches.get(g)!.nextGame = true;
    g.phase = "goal";
    g.wait = 2.4;
  }
}
function goal(g: Game, team: number) {
  const m = matches.get(g)!;
  g.score[team]++;
  g.serve = 1 - team;
  g.phase = "goal";
  g.wait = g.mode === 6 ? C.pause : 2.3;
  const p = m.last?.team === team ? m.last : undefined;
  m.streak = p && m.lastGoal === p ? m.streak + 1 : 1;
  m.lastGoal = p;
  if (p) p.goals++;
  say(
    g,
    m.streak === 3
      ? "HAT TRICK!"
      : m.banks >= 2
        ? "DOUBLE BANK!"
        : m.banks
          ? "BANK!"
          : "GOAL!",
    g.wait,
  );
  event(g, "goal", g.puck.x, g.puck.y, 11, team);
  if (g.to ? g.score[team] >= g.to : g.remain <= 0) endGame(g, team);
}
// React on a discrete cadence. Plan in table coordinates and drive the same limited mallet as a phone.
function bot(g: Game, p: Player, c: Control) {
  if (c.think > g.time) return;
  const k = g.level,
    delay = C.botDelay[k],
    d = sign(p.team),
    q = g.puck;
  c.think = g.time + delay;
  const projected = { ...q };
  let intercept = q.y;
  const approaching = q.vx * d < -0.05;
  if (approaching) {
    for (let t = 0; t < C.horizon[k]; t += C.dt) {
      if (stepPuck(projected) >= 0 || projected.x * d < -0.83) break;
    }
    intercept = projected.y;
  }
  const error = (2 * random(g) - 1) * C.error[k];
  const teammate = g.players.find(
    (other) => other.team === p.team && other !== p,
  );
  const guard = teammate && Math.abs(teammate.y - q.y) < Math.abs(p.y - q.y);
  const slow = Math.hypot(q.vx, q.vy) < 0.4;
  const chance =
    (g.style === 0 ? 0.55 : g.style === 1 ? 1.15 : 1) * C.attack[k];
  const aggressive =
    !guard &&
    d * q.x < 0.03 &&
    (slow || (approaching && random(g) < chance) || g.held > 3);
  if (aggressive) {
    const enemy = g.players.find((other) => other.team !== p.team)!;
    const bank = g.style === 2 && Math.abs(q.x) < 0.82;
    const goal = (enemy.y > 0 ? -1 : 1) * 0.065;
    const aim = bank ? (q.y > 0 ? 1 : -1) * 2 * (W - R) - goal : goal;
    const slope = (aim - q.y) / (L - d * q.x);
    const offset = ((M + R) * slope) / Math.hypot(1, slope);
    const behind = d * (q.x - p.x);
    if (slow && Math.abs(q.x) > 0.79) {
      c.aim = target(p.team, q.x, q.y);
    } else if (slow && behind < 0.09 && Math.abs(q.x) < 0.79 && g.held < 2.5) {
      c.aim = target(p.team, q.x - d * 0.19, q.y - offset + error);
    } else {
      c.aim = target(
        p.team,
        q.x + d * (slow ? 0.25 : 0.03),
        q.y - offset + error + (slow ? 0 : q.vy * delay * 0.46),
      );
    }
  } else {
    const py = guard
      ? -0.1 * Math.sign(q.y || 1)
      : clamp(intercept * (approaching ? 0.86 : 0.34) + error, -0.26, 0.26);
    c.aim = target(
      p.team,
      -d * (0.94 - Math.sqrt(Math.max(0.001, 0.024 - py * py * 0.21))),
      py,
    );
  }
}
export function stepHockey(g: Game, now = Date.now()) {
  const dt = C.dt,
    m = matches.get(g)!;
  for (const p of g.players)
    if (!p.bot && now - controls.get(p)!.seen > C.timeout) p.online = false;
  if (g.phase === "lobby" || g.phase === "over") return;
  g.away = g.players.some((p) => !p.online || !p.ready);
  if (g.paused || g.away) return;
  g.time += dt;
  if (g.phase === "goal") {
    if ((g.wait -= dt) > 0) return;
    if (m.nextGame) {
      m.nextGame = false;
      g.game++;
      g.score = [0, 0];
      g.remain = C.timed;
    }
    serve(g, g.serve);
    return;
  }
  if (g.mode && g.to === 0 && g.remain > 0) {
    g.remain = Math.max(0, g.remain - dt);
    if (!g.remain && g.score[0] !== g.score[1]) {
      endGame(g, g.score[0] > g.score[1] ? 0 : 1);
      return;
    }
  }
  for (const p of g.players) {
    const c = controls.get(p)!;
    if (p.bot) bot(g, p, c);
    let x =
        c.aim.x + sign(p.team) * (g.time - c.lunge < C.flickTime ? C.flick : 0),
      y = c.aim.y;
    for (const q of g.players)
      if (q.team === p.team && q !== p) {
        const dx = p.x - q.x,
          dy = p.y - q.y,
          d = Math.hypot(dx, dy);
        if (d < 2.6 * M) {
          const w = (2.6 * M - d) * 1.45;
          x += (w * dx) / (d || 1);
          y += w * (d ? dy / d : p.id < q.id ? 1 : -1);
        }
      }
    moveBat(p, { x, y }, C.dt, p.bot ? C.botAcceleration[g.level] ?? C.botAcceleration[1] : C.acceleration);
  }
  const puck = g.puck;
  const scored = stepPuck(puck, dt, g.players, (kind, x, y, speed) => {
    const p = g.players.find((p) => p.id === kind);
    if (p) {
      const save =
        puck.vx * sign(p.team) > 0 && Math.abs(x) > 0.78 && Math.abs(y) < 0.21;
      m.last = p;
      m.banks = 0;
      p.hits++;
      p.speed = Math.hypot(puck.vx, puck.vy);
      if (g.time > g.until && (save || p.speed > 9))
        say(g, p.speed > 9 ? "ROCKET!" : "SAVE!", 0.67);
    } else {
      if (kind === "north" || kind === "south") m.banks++;
      if (!g.mode && kind === "east" && Math.abs(y - g.target) < 0.085) {
        say(g, "ON TARGET!");
        m.feed = g.time + 0.6;
      }
    }
    if (speed > 0.18) event(g, p ? "hit" : kind, x, y, speed, p?.team);
  });
  if (!g.mode) {
    if (scored >= 0 || g.time > m.feed) serve(g, 0);
    return;
  }
  if (scored >= 0) {
    goal(g, scored);
    return;
  }
  const side = puck.x > 0 ? 1 : 0;
  if (side !== g.side) {
    g.side = side;
    g.held = 0;
  }
  g.held += dt;
  const slow = Math.hypot(puck.vx, puck.vy) < C.deadSpeed;
  m.dead = slow && Math.abs(puck.x) < R ? m.dead + dt : 0;
  const wall =
    (Math.hypot(
      Math.max(0, Math.abs(puck.x) - L + C.corner),
      Math.max(0, Math.abs(puck.y) - W + C.corner),
    ) >=
      C.corner - R - 0.006 &&
      Math.abs(puck.y) > G) ||
    Math.abs(puck.y) > W - R - 0.006 ||
    (Math.abs(puck.x) > L - R - 0.006 && Math.abs(puck.y) >= G);
  const pinned =
    wall &&
    g.players.some(
      (p) => Math.hypot(p.x - puck.x, p.y - puck.y) < M + R + 0.006,
    );
  m.trap = pinned ? m.trap + dt : 0;
  if (m.dead >= C.deadTime) {
    serve(g, random(g) < 0.5 ? 0 : 1);
    say(g, "DEAD PUCK");
  } else if (m.trap >= C.trapTime || (g.limit && g.held >= C.limit)) {
    const reason = m.trap >= C.trapTime ? "TRAPPED" : "7 SECONDS";
    serve(g, 1 - side);
    say(g, reason + " · NEW SERVE");
  }
}

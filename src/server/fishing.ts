import {
  angler,
  cast,
  clamp,
  bag,
  fish,
  type Book,
  type Lake,
  type Player,
} from "../shared/fishing.ts";
import { readFileSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const owners = new WeakMap<Player, string>();
const folder = join(process.env.DATA_DIR || "data", "fishing");
export function identify(p: Player, id?: string) {
  if (!id) return;
  owners.set(p, id);
  try {
    p.book = JSON.parse(
      readFileSync(join(folder, encodeURIComponent(id) + ".json"), "utf8"),
    );
  } catch {}
}
function save(p: Player) {
  const id = owners.get(p);
  if (!id) return;
  const path = join(folder, encodeURIComponent(id) + ".json");
  try {
    mkdirSync(folder, { recursive: true });
    writeFileSync(path + ".tmp", JSON.stringify(p.book));
    renameSync(path + ".tmp", path);
  } catch (e) {
    console.error("Catch book", e);
  }
}
const dt = 1 / 120;
function rand(g: Lake) {
  g.seed = (Math.imul(g.seed, 1664525) + 1013904223) >>> 0;
  return g.seed / 4294967296;
}
const opt = (n: unknown, max: number) =>
  Number.isInteger(n) ? clamp(Number(n), 0, max) : 0;
export function lake(a: Record<string, unknown>, daily = false): Lake {
  return {
    seed:
      process.env.SPORTLE_TEST === "1" && process.env.FISHING_SMOKE === "1"
        ? 22
        : (Math.random() * 2 ** 32) >>> 0,
    mode: opt(a.mode, 3),
    spot: a.mode === 3 ? 0 : opt(a.spot, 3),
    time: opt(a.time, 3),
    weather: 0,
    shoal: Array.from({ length: 6 }, (_, i) => ({
      x: -7 + i * 2.8,
      z: 7 + i * 3,
    })),
    level: opt(a.level, 2),
    bots: daily || a.mode === 3 ? 0 : opt(a.bots, 3),
    seconds:
      process.env.SPORTLE_TEST === "1" && process.env.FISHING_SMOKE === "1"
        ? 32
        : a.minutes === 10
          ? 600
          : 300,
    elapsed: 0,
    paused: false,
    phase: "lobby",
    players: [],
    daily,
    winner: "",
  };
}
export function add(g: Lake, id: string, name: string) {
  if (
    g.phase !== "lobby" ||
    g.players.length >= (g.daily || g.mode === 3 ? 1 : 4 - g.bots)
  )
    throw Error("No open rods in this room");
  const p = angler(id, name);
  g.players.push(p);
  return p;
}
export function start(g: Lake) {
  if (
    g.phase !== "lobby" ||
    !g.players.length ||
    g.players.some((p) => !p.connected || !p.ready)
  )
    throw Error("Waiting for ready rods");
  for (let i = 0; i < g.bots; i++)
    g.players.push(
      angler("bot" + i, ["Patient Pat", "Lucky Lu", "Pro Ray"][i], true),
    );
  g.phase = "play";
  g.players.forEach((p, i) => {
    p.origin = p.x = (i - (g.players.length - 1) / 2) * 2.6;
    p.stage = g.spot === 3 ? "drill" : "idle";
    p.wait = rand(g) * 2;
  });
}
export function pick(g: Lake, p: Player) {
  const habitat =
    p.z < 9 ? "dock" : p.x < -2 ? "weeds" : p.x > 2 ? "rocks" : "open";
  const weights = fish.map((f) => {
    if (
      !f.spots.includes(g.spot) ||
      (f.hour === 3 && g.time !== 3) ||
      (f.active && p.worked <= 0) ||
      (f.rare && !f.bait.includes(p.bait))
    )
      return 0;
    return (
      ((f.rare ? (g.mode === 2 ? 0.65 : 0.045) : 1) *
        (f.hour === g.time ? 2 : 1) *
        (f.habitat === habitat ? 2 : 1) *
        (f.bait.includes(p.bait) ? 3 : 1)) /
      (1 + Math.abs(f.depth + p.y))
    );
  });
  let roll = rand(g) * weights.reduce((a, b) => a + b, 0);
  return weights.findIndex((w) => (roll -= w) < 0);
}
export function weight(k: number, r: number) {
  const f = fish[k];
  return Math.round((f.min + (f.max - f.min) * r * r) * 100) / 100;
}
function stage(p: Player, s: string, msg = "") {
  p.stage = s;
  p.age = 0;
  p.message = msg;
}
export const windowMs = (p: Player) => 800 - fish[p.kind].nibbles * 110;
function act(
  g: Lake,
  p: Player,
  key: string,
  t: number,
  power = 0.65,
  aim = 0,
  lag = 60,
) {
  if (key === "drill" && p.stage === "drill" && p.age > 0.18) {
    p.drills = p.age > 1.5 ? 1 : p.drills + 1;
    p.age = 0;
    if (p.drills >= 4) stage(p, "idle");
    return;
  }
  if (key === "cast" && p.stage === "idle") {
    const c = cast(power, aim, lag);
    p.range = g.spot === 3 ? 2 : c.range * [1.08, 1, 0.8][p.rod];
    p.aim = g.spot === 3 ? 0 : aim;
    p.perfect = c.perfect;
    p.kind = -1;
    p.worked = 0;
    p.line = p.z = p.y = p.jump = 0;
    p.tension = 0.38;
    p.energy = 1;
    p.dipped = false;
    p.x = p.origin;
    p.nibbles = 0;
    p.wait = 1.8 + rand(g) * 2;
    if (
      g.shoal.some(
        (q) =>
          Math.hypot(q.x - p.aim * p.range * 0.48 - p.origin, q.z - p.range) <
          2,
      )
    )
      p.wait *= 0.65;
    stage(
      p,
      "flight",
      lag < 0 ? "Early" : c.perfect ? "Perfect cast!" : "Late",
    );
  } else if (["wait", "nibble", "bite"].includes(p.stage)) {
    if (key === "retrieve") stage(p, "idle");
    if (key === "twitch") {
      p.worked = 6;
      p.y = Math.min(0, p.y + 0.6);
      p.x += 0.12;
    }
    if (key === "hook") {
      if (p.stage !== "bite" || t < p.biteAt) stage(p, "lost", "Spooked!");
      else if (t > p.biteAt + windowMs(p)) stage(p, "lost", "Bait stolen");
      else {
        p.energy = 1;
        p.tension = 0.38;
        p.red = p.slack = p.jump = p.run = 0;
        p.line = Math.hypot(p.z, p.y, p.x - p.origin);
        stage(p, "fight", "HOOKED!");
      }
    }
  }
}
export function input(
  g: Lake,
  p: Player | undefined,
  a: Record<string, any>,
  now = Date.now(),
) {
  if (
    !p ||
    !g.players.includes(p) ||
    p.bot ||
    !Number.isSafeInteger(a.seq) ||
    a.seq <= p.seq ||
    !Number.isFinite(a.t) ||
    Math.abs(now - a.t) > 1500 ||
    a.t > now + 150
  )
    return false;
  if (
    ![a.reel, a.lean, a.power, a.aim].every(
      (v) => Number.isFinite(v) && Math.abs(v) <= 1,
    ) ||
    !Number.isFinite(a.lag) ||
    typeof a.dip !== "boolean"
  )
    return false;
  p.seq = a.seq;
  p.lastSeen = now;
  p.connected = true;
  if (g.paused || g.phase === "over") {
    if (Number.isSafeInteger(a.action)) p.action = Math.max(a.action, p.action);
    return true;
  }
  if (g.phase === "lobby" && a.ready === true) {
    if (!g.daily) {
      const saved = owners.has(p) ? p.book.count : opt(a.unlocked, 10);
      p.bait = Math.min(opt(a.bait, 4), saved >= 5 ? 4 : saved >= 2 ? 3 : 1);
      p.rod = a.rod === 0 ? 0 : a.rod === 2 && saved >= 3 ? 2 : 1;
    }
    p.ready = true;
  }
  p.lean = a.lean;
  p.reel = clamp(a.reel);
  p.dip = a.dip;
  if (
    g.phase === "play" &&
    Number.isSafeInteger(a.action) &&
    a.action > p.action
  ) {
    p.action = a.action;
    act(g, p, a.key, a.t, a.power, a.aim, a.lag);
  }
  return true;
}
function land(g: Lake, p: Player) {
  const f = fish[p.kind],
    old = p.book.best[p.kind];
  p.landed++;
  p.biggest = Math.max(p.biggest, p.kg);
  p.bag.push(p.kg);
  p.bag.sort((a, b) => b - a);
  p.bag.length = Math.min(3, p.bag.length);
  p.book.count++;
  const pb = !old || old.kg < p.kg;
  if (pb) p.book.best[p.kind] = { kg: p.kg, spot: g.spot };
  save(p);
  stage(
    p,
    "photo",
    "LANDED! " +
      f.name +
      " · " +
      p.kg +
      " kg" +
      (f.rare ? " · RARE CATCH!" : "") +
      (pb ? " · NEW PB!" : ""),
  );
  if (g.mode === 2 && f.rare) {
    g.winner = p.name;
    g.phase = "over";
  }
  if (
    g.mode === 3 &&
    (p.ladder === 0 ||
      (p.ladder === 1 && p.aim * p.range * 0.48 < -2) ||
      (p.ladder === 2 && p.landed >= 3))
  )
    p.ladder++;
  if (p.ladder === 3) {
    g.phase = "over";
    g.winner = p.name;
  }
}
export function fight(g: Lake, p: Player) {
  const f = fish[p.kind];
  const cycle = p.age % 5;
  p.run = cycle < 1.5 || cycle > 3.8 ? 0 : Math.floor(p.age / 5) % 2 ? 1 : -1;
  if (f.style === "dives" && p.run) p.y = Math.max(-3, p.y - dt);
  if ((f.style === "jumps" || p.kg > 4) && cycle >= 3 && cycle < 3.95) {
    p.jump = Math.sin(((cycle - 3) * Math.PI) / 0.95);
    if (p.dip) p.dipped = true;
  } else {
    if (p.jump > 0 && !p.dipped && p.tension > 0.6)
      return stage(p, "lost", "Jumped free! Dip the rod");
    p.jump = 0;
    p.dipped = false;
  }
  const counter = p.run ? p.lean * p.run < -0.24 : Math.abs(p.lean) < 0.6;
  p.tension = clamp(
    p.tension +
      dt *
        (p.reel * (p.run ? 0.82 : 0.43) * [1.22, 1, 0.82][p.rod] +
          (p.run && !counter ? 0.23 : 0) -
          0.31),
  );
  p.red = p.tension > 0.88 ? p.red + dt : 0;
  p.slack = p.tension < 0.07 ? p.slack + dt : 0;
  if (p.red > 0.85) return stage(p, "lost", "SNAP! It got away…");
  if (p.slack > 2.6) return stage(p, "lost", "Too slack!");
  if (counter && p.tension > 0.12)
    p.energy = Math.max(0, p.energy - dt / (4 + p.kg * (f.rare ? 2 : 0.85)));
  p.line = clamp(
    p.line + dt * ((p.run ? 1.2 : 0) - p.reel * 5),
    p.energy * 1.6,
    36,
  );
  p.x = clamp(
    p.x + dt * (p.run * 1.7 + p.lean),
    p.origin - p.line * 0.6,
    p.origin + p.line * 0.6,
  );
  p.z = Math.sqrt(Math.max(0, p.line ** 2 - (p.x - p.origin) ** 2));
  p.message = p.jump
    ? "DIP NOW!"
    : p.red
      ? "Ease off!"
      : p.run
        ? "RUN! Lean " + (p.run > 0 ? "left" : "right")
        : p.energy === 0
          ? "Reel in!"
          : "HOOKED!";
  if (p.line < 0.8 && !p.energy) land(g, p);
}
function bot(g: Lake, p: Player, now: number) {
  const skill = g.level * 0.2 + Number(p.id.slice(-1)) * 0.06;
  if (p.stage === "drill") act(g, p, "drill", now);
  if (p.stage === "idle" && p.age > p.wait) {
    p.bait = 1;
    act(g, p, "cast", now, rand(g), rand(g) * 2 - 1);
  }
  if (p.stage === "wait" && p.worked < 1) act(g, p, "twitch", now);
  if (
    p.stage === "bite" &&
    p.age > 0.41 - skill * 0.35 &&
    p.age <= 0.41 - skill * 0.35 + dt &&
    rand(g) < 0.58 + skill * 0.65
  )
    act(g, p, "hook", now);
  if (p.stage === "fight" && p.age % 0.32 < dt) {
    p.lean = -p.run;
    p.reel = p.tension < 0.61 || rand(g) < 0.48 - skill ? 1 : 0;
    p.dip = rand(g) < 0.5 + skill;
  }
}
export function stepFishing(g: Lake, now = Date.now()) {
  if (g.phase === "lobby")
    for (const p of g.players) if (now - p.lastSeen > 4000) p.connected = false;
  if (g.paused) {
    for (const p of g.players) if (p.stage === "bite") p.biteAt += dt * 1000;
    return;
  }
  // The winning catch still gets its release animation after scoring stops.
  if (g.phase === "over") {
    for (const p of g.players) {
      if (p.stage === "photo" && (p.age += dt) > 4)
        stage(p, "release", "Swimming home");
      else if (p.stage === "release" && (p.age += dt) > 1.6) stage(p, "idle");
    }
    return;
  }
  if (g.phase !== "play") return;
  const old = g.elapsed;
  g.elapsed += dt;
  if (!g.daily && Math.floor(old / 150) !== Math.floor(g.elapsed / 150))
    g.time = (g.time + 1) % 4;
  g.weather = Math.floor(g.elapsed / 60) % 3;
  for (let i = 0; i < g.shoal.length; i++)
    g.shoal[i].x = -7 + i * 2.8 + 1.3 * Math.sin(g.elapsed * 0.6 + i * 12);
  if (g.mode === 1 && g.elapsed >= g.seconds) {
    const best = Math.max(...g.players.map(bag));
    g.winner = g.players
      .filter((p) => bag(p) === best)
      .map((p) => p.name)
      .join(" & ");
    g.phase = "over";
    return;
  }
  for (const p of g.players) {
    if (!p.bot && (!p.connected || now - p.lastSeen > 1800)) {
      p.connected = false;
      if (p.stage === "bite") p.biteAt += dt * 1000;
      continue;
    }
    if (!p.bot && now - p.lastSeen > 350) {
      p.reel = 0;
      p.lean = 0;
      p.dip = false;
    }
    p.age += dt;
    if (p.bot) bot(g, p, now);
    switch (p.stage) {
      case "flight": {
        const u = clamp(p.age / (g.spot === 3 ? 0.3 : 1));
        p.z = p.range * u;
        p.x = p.origin + p.aim * p.z * 0.48;
        p.y =
          (1 - u) *
          (1.8 + u * (p.perfect ? 12 : p.message === "Early" ? 20 : 3));
        p.line = Math.hypot(p.z, p.x - p.origin);
        if (u >= 1) {
          if (p.perfect) p.casts++;
          stage(p, "wait", g.spot === 3 ? "Jig the lure" : "Watch the float");
        }
        break;
      }
      case "wait":
        p.worked -= dt;
        p.y = Math.max(-2.4, p.y - dt * [0.32, 0.5, 0.03, 0.9, 0.12][p.bait]);
        p.x = Math.min(12, p.x + dt * (g.spot === 1 ? 0.5 : 0.024));
        if (p.age > p.wait) {
          p.kind = pick(g, p);
          if (p.kind < 0) {
            p.wait += 1;
            break;
          }
          p.kg = weight(p.kind, rand(g));
          stage(p, "nibble", "Nibble… wait!");
        }
        break;
      case "nibble":
        if (p.age > 0.68 * fish[p.kind].nibbles) {
          p.biteAt = now;
          stage(p, "bite", "BITE!");
        }
        break;
      case "bite":
        if (now > p.biteAt + windowMs(p) + 650) stage(p, "lost", "Bait stolen");
        break;
      case "fight":
        fight(g, p);
        break;
      case "photo":
        if (p.age > 4) stage(p, "release", "Swimming home");
        break;
      case "release":
      case "lost":
        if (p.age > 1.6) {
          stage(p, "idle");
          p.line = 0;
          p.wait = rand(g) * 2;
          p.kind = -1;
        }
        break;
    }
    if (g.winner) break;
  }
}

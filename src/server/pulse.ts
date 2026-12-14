import {
  clamp,
  empty,
  judge,
  score,
  profile,
  recordKey,
  award,
  type State,
  type Pad,
  type Performer,
  type Sample,
  type Profile,
} from "../shared/pulse.ts";
import { chart, lengthMs, windows, type Note } from "../shared/pulsecharts.ts";
import { tracks } from "../shared/pulsetracks.ts";
import { mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
const folder = join(process.env.DATA_DIR || "data", "pulse");
const file = (id: string) => join(folder, encodeURIComponent(id) + ".json");
export const soloHost = new WeakMap<State, string>();
const owners = new WeakMap<Performer, string>();
export function records(id?: string): Profile {
  if (id)
    try {
      return JSON.parse(readFileSync(file(id), "utf8"));
    } catch {}
  return profile();
}
function save(g: State, p: Performer) {
  const id = owners.get(p);
  if (!id || g.mode === 3) return;
  const b = records(id);
  award(b, g, p);
  try {
    mkdirSync(folder, { recursive: true });
    writeFileSync(file(id) + ".tmp", JSON.stringify(b));
    renameSync(file(id) + ".tmp", file(id));
  } catch (e) {
    console.error("Pulse record", e);
  }
}
const index = (n: unknown, max: number, d = 0) =>
  Number.isInteger(n) && Number(n) >= 0 && Number(n) <= max ? Number(n) : d;
export function pulse(a: Record<string, unknown>, daily = false): State {
  const mode = index(a.mode, 6),
    song = index(a.song, 5),
    dual = a.dual === true && !daily && mode < 4;
  const drill = mode === 3 ? index(a.drill, 8, -1) : -1;
  return {
    song,
    mode,
    dual,
    daily,
    level: index(a.level, 3),
    venue: index(a.venue, 4, tracks[song].venue),
    speed:
      mode === 3 && [0.55, 0.75, 0.9].includes(Number(a.speed))
        ? Number(a.speed)
        : 1,
    drill: !dual && drill === 6 ? -1 : drill,
    section: mode === 3 ? index(a.section, 7) : 0,
    phase: "lobby",
    start: 0,
    round: 0,
    players: [],
    seed: 0,
  };
}
const histories = new WeakMap<Pad, Sample[]>();
const sheets = new WeakMap<Performer, Note[]>();
const offsets = new WeakMap<Pad, number>();
export function attach(
  g: State,
  id: string,
  name: string,
  hand: number,
  account?: string,
) {
  if (g.phase !== "lobby") throw Error("Already started");
  let p = g.dual ? g.players[0] : undefined;
  if (!p) {
    if (g.players.length >= (g.mode >= 4 ? 4 : 1)) throw Error("No open slots");
    if (g.mode < 4) account = soloHost.get(g) ?? account;
    const b = records(account);
    if (g.mode === 1 && account && g.song > b.unlocked)
      throw Error("Complete the previous tour stop first.");
    p = {
      name,
      pads: [],
      stats: empty(),
      skin: 0,
      previous: b.best[recordKey(g)] || 0,
    };
    g.players.push(p);
    if (account) owners.set(p, account);
  }
  hand = g.dual && hand === 1 ? 1 : 0;
  if (p.pads.some((q) => q.hand === hand))
    throw Error("That hand is taken. Choose the other hand.");
  const pad: Pad = {
    id,
    hand,
    t: 0,
    x: 0,
    y: 0,
    roll: 0,
    intensity: 0,
    ready: false,
    connected: true,
    seq: -1,
    seen: Date.now(),
  };
  p.pads.push(pad);
  histories.set(pad, []);
  return pad;
}
export const pads = (g: State) => g.players.flatMap((p) => p.pads);
export function startPulse(g: State, now = Date.now(), continuing = false) {
  if (
    !continuing &&
    (g.phase === "play" ||
      g.players.length < (g.mode >= 4 ? 2 : 1) ||
      (g.dual && pads(g).length !== 2) ||
      pads(g).some((p) => !p.ready || !p.connected || now - p.seen > 3000))
  )
    throw Error("Wait for all players and hands to be ready.");
  g.phase = "play";
  g.start = now + (continuing ? 1600 : 3500);
  g.round++;
  for (const [i, p] of g.players.entries()) {
    if (!continuing) {
      if (g.round > 1) p.previous = Math.max(p.previous, p.stats.score);
      p.stats = empty();
    }
    sheets.set(p, chart(g, g.mode === 5 ? i : 0));
    for (const pad of p.pads) histories.set(pad, []);
  }
}
export function pulseInput(
  g: State,
  pad: Pad | undefined,
  a: Record<string, any>,
  now = Date.now(),
) {
  if (
    !pad ||
    !histories.has(pad) ||
    !g.players.some((p) => p.pads.includes(pad)) ||
    !Number.isSafeInteger(a.seq) ||
    a.seq <= pad.seq ||
    !Number.isFinite(a.t) ||
    a.t <= pad.t ||
    a.t > now + 100 ||
    now - a.t > 350 ||
    ![a.x, a.y, a.roll].every((v) => Number.isFinite(v) && Math.abs(v) <= 1)
  )
    return false;
  if (g.phase === "lobby") {
    pad.ready = a.ready === true;
    if (a.ready === true) {
      pad.ready = true;
      offsets.set(pad, clamp(Number.isFinite(a.bias) ? a.bias : 0, -180, 240));
      const p = g.players.find((p) => p.pads.includes(pad))!;
      if (!g.dual || pad.hand === 0) p.skin = index(a.skin, 3);
    }
  }
  Object.assign(pad, {
    intensity: clamp(Number.isFinite(a.intensity) ? a.intensity : 0, 0, 1),
    seq: a.seq,
    t: a.t,
    x: a.x,
    y: a.y,
    roll: a.roll,
    seen: now,
    connected: true,
  });
  if (g.phase === "play") {
    const h = histories.get(pad)!;
    h.push({
      x: a.x,
      y: a.y,
      roll: a.roll,
      t: a.t - g.start - (offsets.get(pad) || 0),
    });
    while (h.length > 240 || h[0].t < h[h.length - 1].t - 6200) h.shift();
  }
  return true;
}
export function finish(g: State) {
  if (g.phase !== "play") return;
  g.phase = "over";
  for (const p of g.players) {
    if (!p.stats.counts[3] && p.stats.judged && !sheets.get(p)?.length)
      p.stats.score += 500;
    save(g, p);
  }
}
export function stepPulse(g: State, now = Date.now()) {
  for (const p of g.players)
    for (const pad of p.pads) if (now - pad.seen > 3000) pad.connected = false;
  if (g.phase !== "play") return;
  const elapsed = now - g.start;
  for (const p of g.players) {
    const sheet = sheets.get(p)!;
    while (sheet.length) {
      const n = sheet[0],
        pad = p.pads.find((h) => h.hand === n.hand)!;
      const h = histories.get(pad)!;
      const end = n.t + n.duration + (n.duration ? 0 : windows(g.level)[2]);
      if (
        elapsed < end + 350 + (offsets.get(pad) || 0) &&
        (h.at(-1)?.t ?? -Infinity) < end
      )
        break;
      // All hands/parts must cross on the same beat. Resolve the entire chord once.
      if (n.kind === "Harmony") {
        const chord = g.dual
          ? sheet.slice(0, 2).map((note) => ({ player: p, note }))
          : g.players.map((player) => ({
              player,
              note: sheets.get(player)![0],
            }));
        if (chord.some((c) => c.note?.kind !== "Harmony" || c.note.t !== n.t))
          break;
        const voices = chord.map((c) => {
          const q = c.player.pads.find((x) => x.hand === c.note.hand)!;
          return { ...c, q, samples: histories.get(q)! };
        });
        if (
          voices.some(
            ({ q, samples }) =>
              elapsed < end + 350 + (offsets.get(q) || 0) &&
              (samples.at(-1)?.t ?? -Infinity) < end,
          )
        )
          break;
        const results = voices.map((v) => judge(v.note, v.samples, g.level));
        const times = results.map((r) => r.delta);
        const synced =
          results.every((r) => r.grade !== 3) &&
          Math.max(...times) - Math.min(...times) <= windows(g.level)[2];
        voices.forEach(({ player, note }, i) => {
          score(
            player.stats,
            synced ? results[i] : { grade: 3, points: 0, delta: 0 },
            note,
            now,
          );
          sheets.get(player)!.shift();
        });
        continue;
      }
      score(p.stats, judge(n, h, g.level), n, now);
      if (!n.duration && p.stats.last !== 3) {
        const cutoff = n.t + p.stats.delta;
        while (h.length > 1 && h[0].t < cutoff) h.shift();
      }
      sheet.shift();
    }
  }
  if (elapsed < lengthMs(g) + 850) return;
  if (g.mode === 2 && pads(g).every((p) => p.connected)) {
    g.song = (g.song + 1) % 6;
    g.level = Math.min(g.level + 1, 3);
    g.seed = (g.seed + 1) % 4;
    startPulse(g, now, true);
  } else finish(g);
}

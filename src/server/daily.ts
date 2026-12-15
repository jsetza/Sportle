import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  dailyFor,
  metGoal,
  type Challenge,
  type DailyResult,
  type History,
} from "../shared/daily.ts";
import { scoreSheet } from "../shared/bowling.ts";
import type { Room } from "./rooms.ts";

type Attempt = {
  challenge: Challenge;
  account?: string;
  result?: DailyResult;
  gaveUp?: boolean;
};
const attempts = new WeakMap<Room, Attempt>();
const folder = process.env.DATA_DIR || "data";
const file = join(folder, "daily.json");
const histories = new Map<string, History>();
try {
  for (const [id, history] of Object.entries(
    JSON.parse(readFileSync(file, "utf8")) as Record<string, History>,
  ))
    histories.set(id, history);
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT")
    console.error("Daily history:", error);
}
export const historyFor = (account: string) => histories.get(account) ?? {};
export const attemptFor = (room: Room) => attempts.get(room);
export function attachDaily(
  room: Room,
  challenge: Challenge,
  account?: string,
) {
  attempts.set(room, { challenge, account });
  const state =
    room.pulse ??
    room.slice ??
    room.fishing ??
    room.bowl ??
    room.kart ??
    room.box ??
    room.golf ??
    room.derby ??
    room.glide ??
    room.jets ??
    room.bomber ??
    room.state;
  state.seed = challenge.seed;
}
function valueFor(r: Room): number | undefined {
  if(r.pulse){
    if(r.pulse.phase!=="over")return
    const stats=r.pulse.players[0].stats,id=attemptFor(r)?.challenge.id
    return id==="pulse-1"?stats.max:id==="pulse-2"?stats.counts[0]:stats.accuracy
  }
  if (r.slice) {
    const g = r.slice,
      p = g.players[0],
      c = attemptFor(r)!.challenge;
    if (!p || (g.phase !== "play" && g.phase !== "over")) return;
    const over = g.phase === "over";
    // Every value is the server's own count; a goal reached mid-round finishes the attempt early,
    // except the no-hazard score, which can only be judged when the round is over.
    if (c.id === "slice-0") return p.slices >= c.target || over ? p.slices : undefined;
    if (c.id === "slice-1") return p.bestStroke >= c.target || over ? p.bestStroke : undefined;
    if (c.id === "slice-2") return over ? (p.hazards ? 0 : p.score) : undefined;
    return p.cores >= c.target || over ? p.cores : undefined;
  }
  if(r.fishing){
    const p=r.fishing.players[0],c=attemptFor(r)!.challenge
    if(!p)return
    const value=c.id==="fishing-2"?p.casts:p.landed
    return value>=c.target||r.fishing.phase==="over"?value:undefined
  }
  if (r.bowl) {
    const bowler = r.bowl.players.find((p) => !p.bot);
    return r.bowl.phase === "over" && bowler
      ? scoreSheet(bowler.rolls).total
      : undefined;
  }
  if (r.kart)
    return r.kart.phase === "results"
      ? r.kart.racers.find((p) => !p.bot)?.place
      : undefined;
  if (r.box)
    return r.box.phase === "over"
      ? r.box.fighters.find((p) => !p.bot)?.stats.landed
      : undefined;
  if (r.golf) {
    const golfer = r.golf.players.find((p) => !p.bot);
    const strokes = golfer?.card[0];
    if (typeof strokes === "number" && strokes > 0)
      return golfer?.holed ? strokes : 99;
    return undefined;
  }
  if (r.derby)
    return r.derby.phase === "over" ? r.derby.batters[0]?.hrs : undefined;
  if (r.poker) {
    const p = r.poker;
    return p.phase === "over" || (p.handNo >= 10 && p.street === "done")
      ? (p.seats.find((s) => s && !s.bot)?.stack ?? 0)
      : undefined;
  }
  if (r.glide)
    return r.glide.phase === "results"
      ? r.glide.flyers.find((p) => !p.bot)?.rings
      : undefined;
  if (r.jets)
    return r.jets.phase === "results"
      ? r.jets.jets.find((p) => !p.bot)?.wins
      : undefined;
  if (r.bomber)
    return r.bomber.phase === "debrief" ? r.bomber.result?.stars : undefined;
  return r.state.phase === "over"
    ? r.state.winner === 0
      ? r.state.score[0]
      : 0
    : undefined;
}
function record(attempt: Attempt) {
  if (!attempt.account) return;
  const c = attempt.challenge;
  const history = historyFor(attempt.account);
  const entry = history[c.date] ?? { tries: 0, solved: false };
  entry.tries++;
  const result = attempt.result;
  if (result) {
    if (
      entry.best === undefined ||
      (c.atMost ? result.value < entry.best : result.value > entry.best)
    )
      entry.best = result.value;
    if (result.solved && !entry.solved) {
      entry.solved = true;
      entry.solvedIn = entry.tries;
    }
  }
  history[c.date] = entry;
  histories.set(attempt.account, history);
  try {
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      file + ".tmp",
      JSON.stringify(Object.fromEntries(histories)),
      { mode: 0o600 },
    );
    renameSync(file + ".tmp", file);
  } catch (error) {
    console.error("Daily history save:", error);
  }
}
export function completeDaily(room: Room, giveUp = false) {
  const attempt = attempts.get(room);
  if (!attempt || attempt.result || attempt.gaveUp) return;
  if (giveUp) attempt.gaveUp = true;
  else {
    const value = valueFor(room);
    if (value === undefined) return;
    attempt.result = { value, solved: metGoal(attempt.challenge, value) };
  }
  record(attempt);
}
export const publicDaily = (date: string) => {
  const { seed: _seed, ...challenge } = dailyFor(date);
  return challenge;
};

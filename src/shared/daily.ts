export const GAMES = [
  "pickleball",
  "bowling",
  "kart",
  "boxing",
  "golf",
  "derby",
  "poker",
  "glide",
  "jets",
  "bomber",
  "fishing",
  "pulse",
  "slice",
] as const;
export type DailyGame = (typeof GAMES)[number];
type Goal = { title: string; target: number; atMost?: boolean };
const games: Record<
  DailyGame,
  { name: string; hint: string; setup: Record<string, unknown>; goals: Goal[] }
> = {
  pickleball: {
    name: "Pickleball",
    hint: "Swing your phone like a paddle.",
    setup: { mode: "solo", difficulty: "easy", map: "arena" },
    goals: [5, 7, 9, 11].map((n) => ({
      title: `Win a match and score at least ${n} points`,
      target: n,
    })),
  },
  bowling: {
    name: "Bowling",
    hint: "Swing your phone underhand, keeping a firm grip.",
    setup: { mode: "game", players: "single", lane: "neon" },
    goals: [70, 90, 110, 130].map((n) => ({
      title: `Bowl ${n} or more in ten frames`,
      target: n,
    })),
  },
  kart: {
    name: "Kart",
    hint: "Tilt your phone like a steering wheel.",
    setup: {
      mode: "race",
      track: "court",
      bot: "rookie",
      laps: 1,
      items: false,
    },
    goals: [5, 4, 3, 2].map((n) => ({
      title: `Finish in the top ${n} without items`,
      target: n,
      atMost: true,
    })),
  },
  boxing: {
    name: "Boxing",
    hint: "Use compact punches with your phone as a glove.",
    setup: { mode: "solo", level: "rookie", opponent: "zola", roundTime: 35 },
    goals: [8, 12, 16, 20].map((n) => ({
      title: `Land ${n} punches in one fight`,
      target: n,
    })),
  },
  golf: {
    name: "Golf",
    hint: "Swing your phone like a golf club.",
    setup: {
      mode: "course",
      course: "gull",
      players: "single",
      calm: true,
      bots: 0,
    },
    goals: [7, 6, 5, 4].map((n) => ({
      title: `Hole out in ${n} strokes or fewer on Lighthouse`,
      target: n,
      atMost: true,
    })),
  },
  derby: {
    name: "Home Run Derby",
    hint: "Time a compact swing as the pitch reaches you.",
    setup: { mode: "solo" },
    goals: [1, 2, 3, 4].map((n) => ({
      title: `Hit ${n} home ${n === 1 ? "run" : "runs"} in ten pitches`,
      target: n,
    })),
  },
  poker: {
    name: "Poker",
    hint: "Play your hand on your phone, or on this computer. Play chips only.",
    setup: {
      mode: "bots",
      bots: 3,
      options: { stack: 1000, botLevel: "rookie" },
    },
    goals: [1000, 1050, 1100, 1150].map((n) => ({
      title: `Hold ${n} chips after ten hands`,
      target: n,
    })),
  },
  glide: {
    name: "Sky Glide",
    hint: "Tilt your phone to steer through the rings.",
    setup: {
      mode: "trial",
      course: "islands",
      laps: 1,
      bots: 0,
      level: "rookie",
    },
    goals: [2, 4, 6, 8].map((n) => ({
      title: `Finish Islands with ${n} rings or more`,
      target: n,
    })),
  },
  jets: {
    name: "Sky Aces",
    hint: "Tilt your phone to fly and use the fire button.",
    setup: {
      mode: "duel",
      map: "archipelago",
      level: "rookie",
      bots: 1,
      best: 3,
    },
    goals: [
      { title: "Win a round in a Duel", target: 1 },
      { title: "Win two rounds in a Duel", target: 2 },
      { title: "Win a round in a Canyon Duel", target: 1 },
      { title: "Win two rounds in a Canyon Duel", target: 2 },
    ],
  },
  pulse: {
    name:"Pulse",hint:"Sweep through each ring as its halo closes. Hold on sustained notes.",
    setup:{mode:0,song:0,level:0,dual:false},
    goals:[{title:"Reach 75% accuracy on First Light",target:75},{title:"Build a 40-note combo on First Light",target:40},{title:"Earn 25 Perfect ratings on First Light",target:25},{title:"Reach 90% accuracy on First Light",target:90}]
  },
  fishing: {
    name: "Fishing",
    hint: "Cast, lift on BITE and reel in short bursts.",
    setup: { mode: 1, spot: 0, time: 2, bots: 0, minutes: 5 },
    goals: [
      { title: "Land 2 fish in five minutes", target: 2 },
      { title: "Land 3 fish in five minutes", target: 3 },
      { title: "Make 5 perfect casts in five minutes", target: 5 },
    ],
  },
  slice: {
    name: "Slice",
    hint: "Point your phone at the TV and flick your wrist to slice.",
    setup: { mode: "harvest", env: "sunpeak", layout: "shared" },
    goals: [
      { title: "Slice 75 objects in 60 seconds", target: 75 },
      { title: "Cut 6 objects in one continuous slice", target: 6 },
      { title: "Score 1,500 without touching a hazard", target: 1500 },
      { title: "Hit 20 precision cores", target: 20 },
    ],
  },
  bomber: {
    name: "Bomber Missions",
    hint: "Tilt to fly and use the phone’s drop button.",
    setup: {},
    goals: [
      { title: "Complete First Flight", target: 1 },
      { title: "Earn two stars on First Flight", target: 2 },
      { title: "Earn three stars on First Flight", target: 3 },
      { title: "Earn two stars on Supply Line", target: 2 },
    ],
  },
};
export const LAUNCH = "2026-12-10";
export const DAY = 86_400_000;
export const dailyPath = (game: DailyGame) =>
  game === "pickleball" ? "/pickleball" : "/" + game;
export function dayIndex(key: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return NaN;
  const ms = Date.parse(key + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === key
    ? ms / DAY
    : NaN;
}
function hash(text: string) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
// Keep the original ten days, followed by Fishing and Pulse. Each sport rotates through its own goals. A date has no dependency on saved state.
const order12 = GAMES.filter((g) => g !== "slice").sort((a, b) =>
  a === b
    ? 0
    : a === "pulse"?1:b==="pulse"?-1:a === "fishing"
      ? 1
      : b === "fishing"
        ? -1
        : hash("sportle-v1:" + a) - hash("sportle-v1:" + b),
);
/**
 * Slice joins the rotation on SLICE_FROM, the start of a twelve-day cycle, so every date before
 * it keeps the challenge it already had. From then on the cycle is Slice followed by the same
 * twelve sports in the same order, and each sport carries on through its goals where it left off.
 */
export const SLICE_FROM = "2027-01-03";
const order = ["slice", ...order12] as DailyGame[];
function slot(offset: number) {
  const from = dayIndex(SLICE_FROM) - dayIndex(LAUNCH);
  if (offset < from) return { game: order12[offset % 12], cycle: Math.floor(offset / 12) };
  const k = offset - from;
  return { game: order[k % 13], cycle: from / 12 + Math.floor(k / 13) };
}
export function dailyFor(date: string) {
  const offset = dayIndex(date) - dayIndex(LAUNCH);
  if (!Number.isInteger(offset) || offset < 0)
    throw Error("Invalid Sportle date");
  const { game, cycle } = slot(offset);
  const { name, hint, setup, goals } = games[game];
  const variant = (cycle + (hash(game) % goals.length)) % goals.length;
  return {
    id: game + "-" + variant,
    game,
    number: offset + 1,
    date,
    name,
    hint,
    ...goals[variant],
    difficulty: variant === 0 ? "easy" : variant === 3 ? "hard" : "medium",
    setup: {
      ...setup,
      ...(game === "jets" && variant >= 2
        ? { map: "canyon", time: "noon" }
        : {}),
      ...(game === "bomber"
        ? { mission: variant === 3 ? "supply-line" : "first-flight" }
        : {}),
      ...(game === "slice"
        ? [{ duration: 60 }, {}, {}, { mode: "precision" }][variant]
        : {}),
      ...(game === "pickleball"
        ? { rules: { to: variant === 0 ? 5 : variant === 1 ? 7 : 11 } }
        : {}),
    },
    seed: hash("daily-sportle:" + date) | 0,
  };
}
export type Challenge = ReturnType<typeof dailyFor>;
export const metGoal = (c: Challenge, value: number) =>
  c.atMost ? value <= c.target : value >= c.target;
export function allowedDate(date: string, now = Date.now()) {
  return (
    dayIndex(date) >= dayIndex(LAUNCH) &&
    Math.abs(dayIndex(date) - Math.floor(now / DAY)) <= 1
  );
}
export type DailyResult = { value: number; solved: boolean };
export type DayProgress = {
  tries: number;
  solved: boolean;
  solvedIn?: number;
  best?: number;
};
export type History = Record<string, DayProgress>;
export function streaks(history: History, today: string) {
  const dates = Object.keys(history)
    .filter((d) => history[d].solved && dayIndex(d) <= dayIndex(today))
    .sort();
  let run = 0,
    best = 0,
    previous = -Infinity;
  for (const date of dates) {
    const day = dayIndex(date);
    run = day === previous + 1 ? run + 1 : 1;
    best = Math.max(best, run);
    previous = day;
  }
  return { current: previous >= dayIndex(today) - 1 ? run : 0, best };
}

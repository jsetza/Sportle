import { dailyFor, type History } from "../shared/daily.ts";
const KEY = "sportle-daily-history";
export function localDate(d = new Date()) {
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("-");
}
export function readHistory(): History {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
}
export function writeHistory(history: History) {
  localStorage.setItem(KEY, JSON.stringify(history));
}
export async function mergedHistory() {
  const local = readHistory();
  const response = await fetch("/api/daily/me").catch(() => null);
  if (!response?.ok) return local;
  const { history } = (await response.json()) as { history: History };
  const merged = { ...local };
  for (const [date, remote] of Object.entries(history)) {
    const own = local[date];
    if (!own) {
      merged[date] = remote;
      continue;
    }
    const best =
      own.best === undefined
        ? remote.best
        : remote.best === undefined
          ? own.best
          : dailyFor(date).atMost
            ? Math.min(own.best, remote.best)
            : Math.max(own.best, remote.best);
    const solvedIn = Math.min(
      own.solvedIn ?? Infinity,
      remote.solvedIn ?? Infinity,
    );
    merged[date] = {
      tries: Math.max(own.tries, remote.tries),
      solved: own.solved || remote.solved,
      best,
      solvedIn: Number.isFinite(solvedIn) ? solvedIn : undefined,
    };
  }
  return merged;
}

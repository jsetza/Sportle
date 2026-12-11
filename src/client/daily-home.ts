import { dailyFor, dailyPath, streaks, GAMES } from "../shared/daily.ts";
import { localDate, mergedHistory } from "./daily-progress.ts";
import { mountHub } from "./hub.ts";

const today = localDate();
const get = (id: string) => document.getElementById(id)!;
const preference = get("daily-preference") as HTMLInputElement;
preference.checked = localStorage.getItem("sportle-unlimited") === "1";
preference.onchange = () =>
  localStorage.setItem("sportle-unlimited", preference.checked ? "1" : "0");
if (preference.checked && !new URLSearchParams(location.search).has("daily"))
  location.replace("/unlimited");
else
  void load().catch((error) => {
    get("daily-title").textContent =
      error instanceof Error
        ? error.message
        : "Could not load today’s challenge";
  });
async function load() {
  const response = await fetch("/api/daily?date=" + today);
  const c = await response.json();
  if (!response.ok) throw Error(c.error);
  get("daily-number").textContent = `Daily Sportle #${c.number} · ${c.name}`;
  get("daily-title").textContent = c.title;
  get("daily-hint").textContent = c.hint;
  const play = get("daily-play") as HTMLAnchorElement;
  play.href = dailyPath(c.game) + "?daily=" + today;
  play.hidden = false;
  mountHub(document.body, {
    intro: false,
    startOpen: true,
    onPickleball: () => {},
    previewGame: c.game,
  });
  const history = await mergedHistory();
  const streak = streaks(history, today);
  const played = Object.keys(history).length;
  const solved = Object.values(history).filter((x) => x.solved).length;
  get("daily-stats").textContent =
    `${streak.current} day streak · Best ${streak.best} · ${played} played · ${played ? Math.round((solved / played) * 100) : 0}% solved`;
  for (const game of GAMES) {
    const count = Object.entries(history).filter(
      ([d, p]) => p.solved && dailyFor(d).game === game,
    ).length;
    const item = document.createElement("li");
    item.textContent = `${game[0].toUpperCase() + game.slice(1)} · ${count}`;
    get("daily-games").append(item);
  }
  function countdown() {
    const now = new Date(),
      next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const seconds = Math.floor((next.getTime() - now.getTime()) / 1000);
    get("daily-clock").textContent =
      `Next challenge in ${Math.floor(seconds / 3600)}h ${Math.floor(seconds / 60) % 60}m`;
    if (localDate(now) !== today) location.reload();
  }
  countdown();
  setInterval(countdown, 1000);
}

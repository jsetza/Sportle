import { dailyFor, dailyPath, streaks, GAMES } from "../shared/daily.ts";
import { localDate, mergedHistory } from "./daily-progress.ts";
import { mountHub } from "./hub.ts";
import { Scene } from "./scene.ts";
import { getAccount, onAccount, openAccount } from "./account.ts";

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
  if (c.game === "pickleball") {
    const canvas = document.createElement("canvas");
    canvas.className = "daily-court-preview";
    canvas.setAttribute("aria-hidden", "true");
    document.body.prepend(canvas);
    try {
      new Scene(canvas);
    } catch {
      canvas.remove();
    }
  }
  mountHub(document.body, {
    intro: false,
    startOpen: true,
    onPickleball: () => {},
    previewGame: c.game,
  });
  const account = document.createElement("button");
  account.type = "button";
  account.className = "link";
  account.onclick = () => openAccount();
  document.querySelector(".daily-card nav")!.append(account);
  onAccount((a) => {
    account.textContent = a?.name ?? "Sign in";
    void showStats().catch(() => {});
  });
  account.textContent = (await getAccount())?.name ?? "Sign in";
  await showStats();
  function countdown() {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const minutes = Math.max(
      0,
      Math.ceil((next.getTime() - now.getTime()) / 60000),
    );
    get("daily-clock").textContent =
      `Next challenge in ${Math.floor(minutes / 60)}h ${minutes % 60}m`;
    if (localDate(now) !== today) location.reload();
  }
  countdown();
  setInterval(countdown, 1000);
}
async function showStats() {
  const history = await mergedHistory();
  const streak = streaks(history, today);
  const played = Object.keys(history).length;
  const solved = Object.values(history).filter((x) => x.solved).length;
  get("daily-stats").textContent =
    `${streak.current} day streak · Best ${streak.best} · ${played} played · ${played ? Math.round((solved / played) * 100) : 0}% solved`;
  get("daily-games").replaceChildren();
  for (const game of GAMES) {
    const count = Object.entries(history).filter(
      ([d, p]) => p.solved && dailyFor(d).game === game,
    ).length;
    const item = document.createElement("li");
    item.textContent = `${game[0].toUpperCase() + game.slice(1)} · ${count}`;
    get("daily-games").append(item);
  }
}

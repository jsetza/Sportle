import { dailyFor, dailyPath, streaks, GAMES } from "../shared/daily.ts";
import { localDate, mergedHistory } from "./daily-progress.ts";
import { mountHub } from "./hub.ts";
import { Scene } from "./scene.ts";
import { getAccount, onAccount, openAccount } from "./account.ts";

// Daily Sportle front page (owner request): the games fill the screen in an action tour (the
// hub's own live previews, auto-advancing until someone touches it), and today's challenge is a
// compact card that pops in on top. The card can be hidden to a small pill.
const today = localDate();
const get = (id: string) => document.getElementById(id)!;
const preference = get("daily-preference") as HTMLInputElement;
preference.checked = localStorage.getItem("sportle-unlimited") === "1";
preference.onchange = () =>
  localStorage.setItem("sportle-unlimited", preference.checked ? "1" : "0");

// Hide / show the challenge card (remembered for today only).
const card = get("daily-card");
const pill = get("daily-pill") as HTMLButtonElement;
const HIDE_KEY = "sportle-daily-hidden";
const setHidden = (hide: boolean) => {
  card.classList.toggle("dc-hidden", hide);
  pill.hidden = !hide;
  try {
    if (hide) sessionStorage.setItem(HIDE_KEY, today);
    else sessionStorage.removeItem(HIDE_KEY);
  } catch {}
};
get("daily-min").onclick = () => setHidden(true);
pill.onclick = () => setHidden(false);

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
  get("daily-number").textContent = `#${c.number}`;
  get("daily-game").textContent = c.name;
  get("daily-title").textContent = c.title;
  get("daily-hint").textContent = c.hint;
  card.dataset.game = c.game;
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
    // Pickleball lives on the Unlimited page: open its menu there.
    onPickleball: () => (location.href = "/unlimited#pickleball"),
    previewGame: c.game,
    tour: 6500,
  });
  const account = document.createElement("button");
  account.type = "button";
  account.className = "link";
  account.onclick = () => openAccount();
  document.querySelector(".dh-top nav")!.append(account);
  onAccount((a) => {
    account.textContent = a?.name ?? "Sign in";
    void showStats().catch(() => {});
  });
  account.textContent = (await getAccount())?.name ?? "Sign in";
  await showStats();
  // The card pops in once the first game is on screen.
  setTimeout(() => {
    card.classList.add("dc-in");
    if (sessionStorage.getItem(HIDE_KEY) === today) setHidden(true);
  }, 700);
  function countdown() {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const s = Math.max(0, Math.ceil((next.getTime() - now.getTime()) / 1000));
    const two = (n: number) => String(n).padStart(2, "0");
    get("daily-clock").textContent =
      `New challenge in ${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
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
  get("daily-streak").textContent = `🔥 ${streak.current}`;
  get("daily-streak").title = `${streak.current} day streak · best ${streak.best}`;
  get("daily-stats").textContent =
    `${streak.current} day streak · Best ${streak.best} · ${played} played · ${played ? Math.round((solved / played) * 100) : 0}% solved`;
  const mine = history[today];
  const play = get("daily-play");
  card.classList.toggle("dc-solved", !!mine?.solved);
  get("daily-badge").textContent = mine?.solved
    ? mine.solvedIn
      ? `✓ Solved in ${mine.solvedIn} ${mine.solvedIn === 1 ? "try" : "tries"}`
      : "✓ Solved today"
    : mine?.tries
      ? `${mine.tries} ${mine.tries === 1 ? "try" : "tries"} so far`
      : "Today’s challenge";
  const label = mine?.solved ? "Play again" : mine?.tries ? "Try again" : "Play today’s Sportle";
  play.lastChild!.textContent = " " + label;
  play.setAttribute("aria-label", label);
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

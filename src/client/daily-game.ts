import { dailyFor, type DailyResult } from "../shared/daily.ts";
import {
  mergedHistory,
  readHistory,
  writeHistory,
  localDate,
} from "./daily-progress.ts";
import { streaks } from "../shared/daily.ts";

export const dailyDate = new URLSearchParams(location.search).get("daily");
export const dailyStorageKey = (key: string) =>
  dailyDate ? key + "-daily-" + dailyDate : key;
type Snapshot = {
  code: string;
  daily?: { date: string; result?: DailyResult; gaveUp?: boolean };
};
let banner: HTMLElement | undefined;
let presented = "";
let giveUp: (() => Promise<unknown>) | undefined;

addEventListener("DOMContentLoaded", () => {
  const style = document.createElement("link");
  style.rel = "stylesheet";
  style.href = "/daily.css";
  document.head.append(style);
  const nav = document.createElement("nav");
  nav.className = "daily-nav";
  nav.innerHTML =
    '<a href="/?daily">Daily</a><a href="/unlimited">Unlimited</a>';
  document.body.append(nav);
  if (!dailyDate) return;
  try {
    const c = dailyFor(dailyDate);
    banner = document.createElement("aside");
    banner.className = "daily-banner";
    banner.textContent = "Daily · " + c.title + " · fixed setup";
    const end = document.createElement("button");
    end.type = "button";
    end.textContent = "Give up";
    end.hidden = true;
    end.onclick = () =>
      void giveUp?.().catch((error) => {
        banner!.textContent = String(error);
      });
    banner.append(end);
    document.body.append(banner);
    const hostKeys = [
      "visual",
      "bowl",
      "kart",
      "box",
      "golf",
      "derby",
      "poker",
      "glide",
      "jets",
      "bomber",
    ];
    if (
      !hostKeys.some((k) =>
        sessionStorage.getItem(dailyStorageKey(k + "-host")),
      )
    ) {
      document
        .getElementById(c.game === "derby" ? "goSolo" : "create")
        ?.click();
    }
  } catch {
    /* The create endpoint also validates the date. */
  }
});

export function showDaily(snapshot: Snapshot, end: () => Promise<unknown>) {
  const state = snapshot.daily;
  if (!dailyDate || !state || state.date !== dailyDate) return;
  giveUp = end;
  const button = banner?.querySelector("button");
  if (button) button.hidden = !!(state.result || state.gaveUp);
  if ((!state.result && !state.gaveUp) || presented === snapshot.code) return;
  presented = snapshot.code;
  const c = dailyFor(dailyDate);
  const seen = "sportle-daily-recorded-" + c.date + "-" + snapshot.code;
  const history = readHistory(),
    entry = history[c.date] ?? { tries: 0, solved: false };
  if (!localStorage.getItem(seen)) {
    const r = state.result;
    entry.tries++;
    if (
      r &&
      (entry.best === undefined ||
        (c.atMost ? r.value < entry.best : r.value > entry.best))
    )
      entry.best = r.value;
    if (r?.solved && !entry.solved) {
      entry.solved = true;
      entry.solvedIn = entry.tries;
    }
    history[c.date] = entry;
    writeHistory(history);
    localStorage.setItem(seen, "1");
  }
  void mergedHistory()
    .catch(() => history)
    .then((all) => {
      const day = all[c.date] ?? entry,
        streak = streaks(all, localDate()).current;
      const share = `Sportle #${c.number} · ${c.name} — ${day.solved ? "✅ in " + day.solvedIn + " tries" : "❌"} · 🔥 streak ${streak} · ${location.host}`;
      const modal = document.createElement("dialog");
      modal.className = "daily-card daily-result";
      modal.innerHTML =
        '<h1></h1><p></p><button class="daily-play">Share</button><p role="status"></p><div class="daily-links"><a href="/?daily">Daily Sportle</a><a href="/unlimited">Keep playing in Sportle Unlimited</a></div>';
      modal.querySelector("h1")!.textContent = state.result?.solved
        ? "Challenge solved"
        : state.gaveUp
          ? "Gave up for today"
          : "Challenge missed";
      const best =
        day.best === undefined
          ? ""
          : day.best === 99 && c.game === "golf"
            ? " · no hole out"
            : ` · best ${day.best}`;
      modal.querySelector("p")!.textContent =
        `${day.tries} ${day.tries === 1 ? "try" : "tries"}${best} · ${streak} day streak`;
      modal.querySelector("button")!.onclick = async () => {
        try {
          if (navigator.share) await navigator.share({ text: share });
          else await navigator.clipboard.writeText(share);
          modal.querySelector('[role="status"]')!.textContent = "Result shared";
        } catch {
          modal.querySelector('[role="status"]')!.textContent = share;
        }
      };
      const retry = document.createElement("button");
      retry.textContent = "Try again";
      retry.onclick = () => {
        for (const k of [
          "visual",
          "bowl",
          "kart",
          "box",
          "golf",
          "derby",
          "poker",
          "glide",
          "jets",
          "bomber",
        ])
          sessionStorage.removeItem(dailyStorageKey(k + "-host"));
        location.reload();
      };
      modal.querySelector(".daily-links")!.prepend(retry);
      document.body.append(modal);
      modal.showModal();
    });
}

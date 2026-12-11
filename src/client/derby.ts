import {dailyStorageKey} from "./net.ts";
/**
 * Sportle Home Run Derby: the TV page (/derby) and the phone bat (/derby/phone).
 * Same transport as the other games (authenticated HTTP input + SSE snapshots, reconnect) and the
 * same pairing QR. The server owns the pitches, the timing judgement, the ball flight and the
 * score. The phone only reads a swing (src/shared/derby.ts BatReader) and sends it once, with its
 * own timestamp and the pitch it is for. Space and the on-screen Swing button on the TV go
 * through the same server path with the fallback power.
 */
import { getAccount, onAccount } from "./account.ts"; // adds Sign in to the top bar and the phone join card
import { Connection } from "./net.ts";
import { MotionFilter } from "../shared/motion.ts";
import { BatReader, MAX_BATTERS, SCORING, TARGETS, TUNING, calibrate } from "../shared/derby.ts";
import type { BatSample, Batter, Derby, DerbyMode, Play } from "../shared/derby.ts";
import type { Input } from "../shared/types.ts";
import { DerbyScene } from "./derbyscene.ts";
import { drawQR } from "./qr.ts";
import { mountSound } from "./soundpanel.ts";

const app = document.querySelector<HTMLDivElement>("#app")!;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const lastWrite = new Map<string, string>();
/** Only touch the DOM when a value changed (snapshots arrive ~30×/s). */
const put = (id: string, html: string) => {
  if (lastWrite.get(id) === html) return;
  lastWrite.set(id, html);
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
};
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const net = new Connection();
const params = new URLSearchParams(location.search),
  hash = new URLSearchParams(location.hash.slice(1));
function error(e: unknown) {
  const el = document.getElementById("error");
  if (el) el.textContent = e instanceof Error ? e.message : String(e);
}
const ordinal = (n: number) => n + (["th", "st", "nd", "rd"][((n % 100) - 20) % 10] || ["th", "st", "nd", "rd"][n % 100] || "th");
/** Icons with the words for each result (never colour alone). */
const OUTCOME: Record<Play["outcome"], { icon: string; word: string }> = {
  hr: { icon: "★", word: "HOME RUN" },
  inplay: { icon: "●", word: "FAIR BALL" },
  foul: { icon: "⚑", word: "FOUL" },
  miss: { icon: "✕", word: "SWING AND MISS" },
  taken: { icon: "—", word: "TAKEN" },
};
const LOG_ICON: Record<string, string> = { H: "★", T: "◎", F: "●", X: "⚑", M: "✕", K: "—" };
const logDots = (b: Batter) => Array.from({ length: TUNING.pitches }, (_, i) => `<i class="dl-${b.log[i] ?? "n"}" title="${b.log[i] ?? ""}">${b.log[i] ? LOG_ICON[b.log[i]] : ""}</i>`).join("");

if (location.pathname === "/derby/phone") phone();
else tv();

// ——————————————————————————— TV ———————————————————————————
function tv() {
  void getAccount();
  app.innerHTML = `<canvas id="court" aria-label="3D ballpark"></canvas>
<header class="topbar"><span></span><nav><a class="link" href="/unlimited" id="allGames">All games</a><button class="link" id="music">Music: Chill pop</button><button class="link" id="settingsOpen">Music &amp; sound</button><button class="link" id="sound">Sound on</button><button class="link" id="howtoOpen">How to play</button><button class="link" id="fullscreen">Fullscreen</button></nav></header>
<aside class="panel" id="panel">
  <div class="wordmark" aria-label="Sportle"><span><b>SPORT</b>LE</span><i></i></div>
  <p class="tagline">Home Run Derby. <b>Your phone is the bat.</b></p>
  <div id="setup">
    <div class="step" id="stepPlayers">
      <a class="link back" href="/unlimited">← All games</a>
      <h2 class="stephead">Who's batting?</h2>
      <button class="choice" id="goSolo"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg><span><b>Solo Derby</b><small>10 pitches · beat your personal best</small></span><i>→</i></button>
      <button class="choice" id="goPass"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="8" r="3.4"/><circle cx="16.5" cy="8.5" r="3"/><path d="M2 21c1-3.6 3.4-5.4 6-5.4s5 1.8 6 5.4M14 15.8c2.6-.4 5.6 1 7 5.2"/></svg><span><b>Pass-and-Play</b><small>2–4 players · one phone · same pitches</small></span><i>→</i></button>
    </div>
    <div class="step hidden" id="stepNames">
      <button class="link back" id="backPlayers">← Solo / Pass-and-Play</button>
      <h2 class="stephead">Batters</h2>
      <div id="names" class="dnames"></div>
      <div class="row"><button class="ghost" id="addName">+ Add a batter</button><button class="ghost" id="dropName">− Remove</button></div>
      <button class="cta" id="createPass">Create derby <span>→</span></button>
    </div>
  </div>
  <div id="lobby" class="hidden">
    <div class="eyebrow" id="connection">Connecting</div>
    <div id="pairing" class="pairing"><div class="qrtile"><canvas id="qr" class="qr"></canvas></div><div><small>Room code</small><div class="roomcode" id="roomcode"></div><p class="fine" id="pairHint">Scan with your phone camera.</p><button class="link" id="refreshPair">Refresh pairing link</button></div></div>
    <p class="fine" id="lobbyMode"></p>
    <h3 class="bhead">Batting order</h3>
    <ol id="order" class="border"></ol>
    <h3 class="bhead">Phone bat <small id="phoneHint"></small></h3>
    <ul id="phones" class="border"></ul>
    <div class="bcontrols"><button id="start" class="cta">Play ball <span>→</span></button><div class="row inplay"><button id="pause" class="ghost">Pause</button><button id="resume" class="ghost">Resume</button><button id="toLobby" class="ghost">Restart / change</button></div></div>
    <p class="fine">No phone? Press <kbd>Space</kbd> or the Swing button to swing.</p>
    <button id="leave" class="link">← Leave the ballpark</button>
  </div>
  <div id="error" role="alert"></div>
</aside>
<button class="paneltab" id="panelToggle" aria-controls="panel">Room</button>
<div class="dhud hidden" id="hud" aria-live="polite"></div>
<div class="dready hidden" id="ready" aria-live="polite"></div>
<div class="dresult hidden" id="result" aria-live="assertive"></div>
<div class="dctl hidden" id="ctl"><button class="ghost hidden" id="keepKb">Keep playing with the keyboard</button><button class="ghost hidden" id="skipPractice">Skip practice ▸▸</button><button class="ghost hidden" id="next">Next pitch ▸</button><button class="dswing" id="swingBtn" aria-keyshortcuts="Space"><b>SWING</b><small>or press Space</small></button></div>
<div class="message" id="message" aria-live="polite">Pick Solo Derby or Pass-and-Play to start.</div>
<div class="gameover dover hidden" id="gameover" role="dialog" aria-labelledby="goTitle"><small>FINAL</small><h2 id="goTitle">Derby over</h2><div id="goBody"></div><button class="cta" id="again">Play again <span>↻</span></button><p class="fine goerr" id="goErr" role="alert"></p><a class="link" href="/unlimited" id="backGames">Back to Games</a></div>
<dialog id="howto"><h2>How to play</h2><ol><li><b>Create a derby</b>. Scan the QR with your phone for a motion bat, or just press <kbd>Space</kbd> (or the Swing button) to swing.</li><li><b>Set up the phone</b>: turn on motion, pick your batting hand, hold the phone still for a moment, then make one comfortable practice swing. Hold the phone securely and clear some space around you.</li><li><b>Watch the pitcher</b>: same windup every time. Swing as the ball reaches the plate. One swing per pitch.</li><li><b>Timing aims the ball</b>: a little early pulls it (left field for a right-hander), right on time goes to center, a little late goes the other way. Too early or late misses or fouls.</li><li><b>Score</b>: fair hit ${SCORING.inPlay}, home run ${SCORING.homeRun}, glowing target on a home run +${SCORING.target}, ${SCORING.longBallFt}+ ft +${SCORING.longBall}. Ten pitches; three slower practice pitches first (skippable).</li></ol><p class="fine">Distances are the game's feet on an imaginary ballpark. The phone's sensors tell the game when you swing and how hard compared with your own practice swing; they don't measure real bat speed.</p><button class="cta" id="howtoClose">Got it</button></dialog>`;
  let scene: DerbyScene;
  try {
    scene = new DerbyScene($<HTMLCanvasElement>("court"));
  } catch (e) {
    error(e);
    return;
  }
  if (location.hash.includes("test")) (window as any).__derbyScene = scene;
  let cur: Derby | null = null;
  let host = false,
    pair = "",
    publicOrigin: string | null = null;
  const step = (id: string) => document.querySelectorAll(".step").forEach((el) => el.classList.toggle("hidden", el.id !== id));
  // Pass-and-play names (2–4).
  const names: string[] = (() => {
    try {
      const n = JSON.parse(localStorage.getItem("derby-names") || "null");
      return Array.isArray(n) && n.length >= 2 ? n.slice(0, MAX_BATTERS).map(String) : ["Player 1", "Player 2"];
    } catch {
      return ["Player 1", "Player 2"];
    }
  })();
  const drawNames = () => {
    $("names").innerHTML = names.map((n, i) => `<label for="dn${i}">Batter ${i + 1}</label><input id="dn${i}" maxlength="16" value="${esc(n)}">`).join("");
    names.forEach((_, i) => ($<HTMLInputElement>("dn" + i).oninput = (e) => (names[i] = (e.target as HTMLInputElement).value)));
    $("addName").classList.toggle("hidden", names.length >= MAX_BATTERS);
    $("dropName").classList.toggle("hidden", names.length <= 2);
  };
  $("addName").onclick = () => {
    if (names.length < MAX_BATTERS) names.push(`Player ${names.length + 1}`);
    drawNames();
  };
  $("dropName").onclick = () => {
    if (names.length > 2) names.pop();
    drawNames();
  };
  $("goSolo").onclick = () => create("solo").catch(error);
  $("goPass").onclick = () => {
    drawNames();
    step("stepNames");
  };
  $("backPlayers").onclick = () => step("stepPlayers");
  $("createPass").onclick = () => {
    localStorage.setItem("derby-names", JSON.stringify(names));
    create("pass").catch(error);
  };
  $("howtoOpen").onclick = () => $<HTMLDialogElement>("howto").showModal();
  $("howtoClose").onclick = () => $<HTMLDialogElement>("howto").close();
  $("fullscreen").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  $("panelToggle").onclick = () => {
    document.body.classList.toggle("panel-open");
    scene.panelOpen = !document.body.classList.contains("playing") || document.body.classList.contains("panel-open");
  };
  const music = mountSound({ scene, musicBtn: $("music"), soundBtn: $("sound"), openBtn: $("settingsOpen"), sfxNote: "bat, crowd, ballpark organ" });
  fetch("/api/config")
    .then((r) => r.json())
    .then((c) => {
      publicOrigin = c.publicOrigin;
      if (net.room) pairing();
    })
    .catch(() => {});
  const act = (id: string, fn: () => unknown) =>
    ($(id).onclick = () => {
      error("");
      Promise.resolve().then(fn).catch(error);
    });
  function pairing() {
    $("roomcode").textContent = net.room;
    const qr = $<HTMLCanvasElement>("qr");
    qr.classList.add("hidden");
    if (!pair) return;
    if (publicOrigin) {
      const url = publicOrigin + "/derby/phone?room=" + net.room + "#pair=" + pair;
      try {
        drawQR(qr, url);
        qr.classList.remove("hidden");
        $("pairHint").textContent = "Scan to use your phone as the bat. Manual code: " + net.room + ".";
      } catch (e) {
        $("pairHint").textContent = String(e);
      }
    } else {
      $("pairHint").textContent = "Phone pairing needs HTTPS. Run npm run tunnel (or deploy and set PUBLIC_ORIGIN). Localhost is only a desktop preview: play with Space.";
      $("pairHint").classList.add("notice");
    }
  }
  function entered() {
    $("setup").classList.add("hidden");
    $("lobby").classList.remove("hidden");
    document.body.classList.add("in-room");
    pairing();
    net.clock().catch(error);
    net.stream();
    // This page's swing ids start again; the signed-in account (if any) owns the personal best.
    net.api("derby/hello", {}).catch(() => {});
  }
  async function create(mode: DerbyMode) {
    const r = await net.api("create", { game: "derby", mode, names: mode === "pass" ? names.map((n) => n.trim() || "Player") : [] });
    net.room = r.code;
    net.credential = r.credential;
    host = true;
    pair = r.pair;
    publicOrigin = r.publicOrigin;
    sessionStorage.setItem(dailyStorageKey("derby-host"), JSON.stringify({ room: r.code, credential: r.credential, pair: r.pair }));
    render(r.state);
    entered();
  }
  try {
    const saved = JSON.parse(sessionStorage.getItem(dailyStorageKey("derby-host")) || "null");
    if (saved?.room && saved.credential) {
      net.room = saved.room;
      net.credential = saved.credential;
      pair = saved.pair;
      host = true;
      entered();
    }
  } catch {
    /* fresh start */
  }
  onAccount(() => {
    if (net.credential) net.api("derby/hello", {}).catch(() => {});
  });
  net.onStatus = (s) => put("connection", esc(s) + " · " + net.room);
  net.onGone = () => {
    sessionStorage.removeItem(dailyStorageKey("derby-host"));
    location.reload();
  };
  net.onState = (s) => {
    if (s.game === "derby") render(s.state as Derby);
  };
  act("refreshPair", async () => {
    pair = (await net.api("pair", {})).pair;
    pairing();
  });
  act("start", () => net.api("start", {}));
  $("again").onclick = () => {
    $("goErr").textContent = "";
    net.api("rematch", {}).catch((e) => ($("goErr").textContent = e instanceof Error ? e.message : String(e)));
  };
  act("pause", () => net.api("pause", {}));
  act("resume", () => net.api("resume", {}));
  act("toLobby", () => net.api("derby/lobby", {}));
  act("skipPractice", () => net.api("derby/skip", {}));
  act("next", () => net.api("derby/next", {}));
  act("leave", () => {
    sessionStorage.removeItem(dailyStorageKey("derby-host"));
    net.stop();
    location.href = "/derby";
  });
  $("order").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-hand]");
    if (!b || !host) return;
    net.api("derby/batterhand", { id: b.dataset.id, hand: b.dataset.hand }).catch(error);
  });
  // ——— Swinging from the TV: Space and the on-screen button, one server path ———
  let kbId = 0;
  const kbSwing = () => {
    if (!cur || !net.credential) return;
    scene.wakeAudio();
    const t = Date.now() + net.offset;
    net.api("derby/swing", { id: ++kbId, t, pk: cur.pitch?.id ?? -1 }).catch(() => {});
  };
  $("keepKb").onclick = kbSwing;
  // Test hook (#test only): the TV's snapshot, and a keyboard swing stamped at a chosen server time.
  if (location.hash.includes("test"))
    (window as any).__derbyTv = {
      get state() {
        return cur;
      },
      get offset() {
        return net.offset;
      },
      swingAt: (t: number) => net.api("derby/swing", { id: ++kbId, t, pk: cur?.pitch?.id ?? -1 }),
    };
  addEventListener("keydown", (e) => {
    if (e.code !== "Space" || e.repeat) return; // auto-repeat never swings again
    const el = e.target as HTMLElement;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el instanceof HTMLButtonElement && el.id !== "swingBtn")) return;
    if (!cur || cur.phase === "lobby" || cur.phase === "over") return;
    e.preventDefault();
    kbSwing();
  });
  $("swingBtn").addEventListener("pointerdown", (e) => {
    e.preventDefault();
    kbSwing();
  });
  $("swingBtn").addEventListener("keydown", (e) => {
    if (e.code === "Enter") kbSwing();
  });
  // ——— Personal best: the signed-in account's on the server, else this browser's ———
  const LOCAL_BEST = "sportle-derby-best";
  const localBest = () => {
    try {
      return Number(localStorage.getItem(LOCAL_BEST)) || 0;
    } catch {
      return 0;
    }
  };
  let bestRound = -1,
    localNew = false;
  // ——— Rendering ———
  let resultTimer = 0;
  function render(d: Derby) {
    cur = d;
    scene.update(d);
    const playing = d.phase !== "lobby";
    const live = d.phase !== "lobby" && d.phase !== "over";
    music.intensity = live ? 1 : 0;
    document.body.classList.toggle("playing", playing);
    scene.panelOpen = !playing || document.body.classList.contains("panel-open");
    $("start").classList.toggle("hidden", !host || d.phase !== "lobby");
    $("pause").classList.toggle("hidden", !host || !live || d.paused);
    $("resume").classList.toggle("hidden", !host || !d.paused);
    $("toLobby").classList.toggle("hidden", !host || !playing);
    put("lobbyMode", d.mode === "solo" ? "Solo Derby · 10 pitches · 3 practice pitches first" : `Pass-and-Play · ${d.batters.length} batters · 10 pitches each, the same pitches for everyone`);
    put(
      "order",
      d.batters
        .map(
          (b, i) =>
            `<li class="${i === d.turn && live ? "up" : ""}"><span class="num">${i + 1}</span><b>${esc(b.name)}</b><small><span class="seg">${(["right", "left"] as const).map((h) => `<button class="${b.hand === h ? "on" : ""}" data-id="${b.id}" data-hand="${h}" ${host && !live ? "" : "disabled"}>${h === "right" ? "Right" : "Left"}-handed</button>`).join("")}</span></small></li>`,
        )
        .join(""),
    );
    const now = Date.now();
    put(
      "phones",
      d.phones.length
        ? d.phones.map((p) => `<li><b>${esc(p.name)}</b><small>${!p.connected || now - p.lastSeen > TUNING.awayMs ? "phone away" : p.ready ? (p.sensors ? "motion bat ready ✓" : "Tap to Swing ✓") : "setting up…"} · ${p.hand === "left" ? "left" : "right"}-handed</small></li>`).join("")
        : `<li class="empty">No phone yet: scan the QR, or play with Space.</li>`,
    );
    $("start").innerHTML = (d.phones.some((p) => p.ready && p.connected) ? "Play ball" : "Play with the keyboard") + " <span>→</span>";
    // ——— HUD: pitch, score, home runs, streak ———
    const b = d.batters[d.turn];
    $("hud").classList.toggle("hidden", !live);
    if (live && b) {
      const practice = d.practiceLeft > 0;
      put(
        "hud",
        `${d.mode === "pass" ? `<div class="dh who"><small>BATTING</small><b>${esc(b.name)}</b></div>` : ""}<div class="dh"><small>${practice ? "PRACTICE" : "PITCH"}</small><b>${practice ? `${TUNING.practice - d.practiceLeft + (d.phase === "ready" || d.phase === "windup" ? 1 : 1)}/${TUNING.practice}` : `${Math.min(TUNING.pitches, d.pitchNo + 1)}/${TUNING.pitches}`}</b></div><div class="dh"><small>SCORE</small><b>${b.score}</b></div><div class="dh"><small>HOME RUNS</small><b>${b.hrs}</b></div><div class="dh"><small>STREAK</small><b>${b.streak ? "🔥 " + b.streak : "0"}</b></div><div class="dlog" aria-label="Pitches so far">${logDots(b)}</div>`,
      );
    }
    // ——— Ready state / waiting for the phone ———
    const showReady = live && (d.phase === "ready" || d.phase === "windup") && !d.paused;
    $("ready").classList.toggle("hidden", !showReady);
    if (showReady) {
      const tname = TARGETS[d.activeTarget].name.toLowerCase();
      put(
        "ready",
        d.waiting
          ? `<b>Waiting for the phone…</b><small>Reconnect it, or keep playing with Space / Swing.</small>`
          : `<small>${d.practiceLeft > 0 ? "PRACTICE · DOESN'T COUNT" : d.mode === "pass" ? esc(b.name.toUpperCase()) : "OFFICIAL PITCH"}</small><b>${d.phase === "ready" ? (d.practiceLeft > 0 ? `Practice ${TUNING.practice - d.practiceLeft + 1} of ${TUNING.practice}` : `Pitch ${d.pitchNo + 1} of ${TUNING.pitches}`) : "Here's the pitch…"}</b><small>◎ Target: ${tname} field</small>`,
      );
    }
    // ——— Result ———
    const pl = d.play;
    const showResult = d.phase === "result" && !!pl;
    $("result").classList.toggle("hidden", !showResult);
    if (showResult && pl) {
      const o = OUTCOME[pl.outcome];
      put(
        "result",
        `<div class="dr-head kind-${pl.outcome}${pl.target ? " target" : ""}"><span class="dr-icon" aria-hidden="true">${pl.target ? "◎" : o.icon}</span><b>${pl.target ? "TARGET HOME RUN!" : o.word}${pl.practice ? " <em>practice</em>" : ""}</b></div><p class="dr-words">${esc(pl.words)}</p>${pl.flight && pl.outcome !== "foul" ? `<div class="dr-dist"><b>${pl.distance}</b><small>FT</small></div>` : ""}<div class="dr-awards">${pl.awards.map((a) => `<span>+${a.pts} ${esc(a.label)}</span>`).join("")}${pl.awards.length > 1 ? `<span class="tot">= ${pl.points}</span>` : ""}${pl.practice && pl.awards.length ? `<span class="tot">practice · not scored</span>` : ""}</div>`,
      );
    }
    // ——— Controls ———
    $("ctl").classList.toggle("hidden", !live);
    $("keepKb").classList.toggle("hidden", !(d.waiting && d.phase === "ready"));
    $("skipPractice").classList.toggle("hidden", !(d.practiceLeft > 0 && live));
    $("next").classList.toggle("hidden", d.phase !== "result");
    clearTimeout(resultTimer);
    put("message", esc(d.paused ? "Paused · press Resume" : d.message));
    // ——— Final ———
    $("gameover").classList.toggle("hidden", d.phase !== "over");
    if (d.phase === "over") {
      let best = d.best;
      let isNew = d.newBest;
      if (d.mode === "solo" && !d.signedIn) {
        // Not signed in: this browser keeps the solo personal best (saved once per round).
        const round = d.pitchSeq;
        const s = d.batters[0].score;
        if (round !== bestRound) {
          bestRound = round;
          localNew = s > localBest();
          if (localNew)
            try {
              localStorage.setItem(LOCAL_BEST, String(s));
            } catch {
              /* private mode */
            }
        }
        best = localBest();
        isNew = localNew;
      }
      const row = (b: Batter) => `<div class="dstat"><span><small>POINTS</small><b>${b.score}</b></span><span><small>HOME RUNS</small><b>${b.hrs}<em>/${TUNING.pitches}</em></b></span><span><small>LONGEST HR</small><b>${b.longest ? b.longest + " ft" : "—"}</b></span><span><small>BEST STREAK</small><b>${b.bestStreak}</b></span></div><div class="dlog big">${logDots(b)}</div>`;
      if (d.mode === "solo") {
        put("goTitle", isNew ? "New personal best!" : "Derby over");
        put("goBody", row(d.batters[0]) + `<p class="fine">Personal best: <b>${best ?? 0}</b>${d.signedIn ? " · saved to your account" : " · saved in this browser (sign in to keep it on your account)"}</p>`);
      } else {
        const first = d.ranking.filter((r) => r.place === 1).map((r) => d.batters.find((x) => x.id === r.id)!.name);
        put("goTitle", esc(first.join(" & ")) + (first.length > 1 ? " share 1st!" : " wins!"));
        put(
          "goBody",
          `<table class="drank"><thead><tr><th></th><th>Batter</th><th>Pts</th><th>HR</th><th>Longest</th><th>Streak</th></tr></thead><tbody>${d.ranking
            .map((r) => {
              const x = d.batters.find((q) => q.id === r.id)!;
              return `<tr><td>${ordinal(r.place)}</td><th>${esc(x.name)}</th><td>${x.score}</td><td>${x.hrs}</td><td>${x.longest ? x.longest + " ft" : "—"}</td><td>${x.bestStreak}</td></tr>`;
            })
            .join("")}</tbody></table><p class="fine">Ranked by points, then home runs, then longest home run.</p>`,
        );
      }
      $("again").classList.toggle("hidden", !host);
    }
  }
}

// ——————————————————————————— PHONE ———————————————————————————
function phone() {
  app.innerHTML = `<div class="phone bphone dphone"><header class="phead"><div class="logo"><b>Sport</b>le</div><span class="pstat"><span>BAT</span>·<i class="dot" id="pDot"></i><span id="connection">NOT CONNECTED</span></span></header>
<div id="join" class="card"><div class="ruler" aria-hidden="true"></div><h1>A baseball bat.<br>In your hand.</h1><p>Swing your phone like a bat. The ball flies on the TV.</p><div class="number">01 / STEP UP TO THE PLATE</div><label for="code">Room code</label><input id="code" maxlength="6" autocomplete="off" placeholder="ABC123"><label for="nickname">Your name</label><input id="nickname" maxlength="20" placeholder="Batter"><button class="full" id="connect">Join the derby</button></div>
<div id="controls" class="hidden">
<section id="setup" class="setup"><div class="stephead"><span class="stepno"><b id="stepNo">01</b> / 03</span><span class="dashes" aria-hidden="true"><i></i><i></i><i></i></span><span class="steptag" id="stepTag">MOTION</span></div><h2 class="big" id="stepTitle">Turn on motion.</h2><p class="lead" id="stepText"></p>
<p class="dsafety">Hold the phone securely (use a wrist strap if you have one) and clear space around you.</p>
<div class="bhands hidden" id="handPick"><button class="choice" data-hand="right"><b>RIGHT</b><small>bat right-handed</small></button><button class="choice" data-hand="left"><b>LEFT</b><small>bat left-handed</small></button></div>
<div class="gauge hidden" id="gauge"><div class="gtop"><span>SWING</span><b id="gValue">0.0</b><small>rad/s</small></div><div class="gstatus"><span id="gText">HOLD STILL…</span></div><div class="gsegs" id="gSegs"></div></div>
<button class="hold" id="hold"><span class="htop"><b id="holdLabel">TAP TO START</b><small id="holdHint">TURNS ON MOTION</small></span></button>
<button class="linkbig hidden" id="skipCal">Skip: use the standard setting</button><button class="linkbig" id="tapOnly">No motion? Use Tap to Swing only</button></section>
<div id="ingame" class="card hidden"><div class="number" id="igNum">YOU’RE IN</div><h2 id="igTitle">Ready ✓</h2><p class="status" id="igStatus">Watch the TV.</p>
<button class="bowlbtn dtap" id="tapBtn"><b>TAP TO SWING</b><small id="tapHint">or swing the phone</small></button>
<div class="dlast hidden" id="last"></div>
<div class="row dprow"><span class="seg" id="handSeg"><button data-hand="right">Right-handed</button><button data-hand="left">Left-handed</button></span></div>
<div class="row dprow"><button class="ghost" id="recal">Calibrate</button><button class="ghost hidden" id="skipPr">Skip practice</button><button class="ghost" id="phonePause">Pause</button></div>
<p class="dsafety">Hold on tight and keep clear of people and things.</p></div></div><div id="error" role="alert"></div><div class="gflash" id="flash"></div></div>`;
  document.body.classList.add("controller");
  const PROFILE = "sportle-derby";
  type Saved = { hand: "left" | "right"; normal: number; dir: number; noise: number };
  const saved = (): Saved | null => {
    try {
      const p = JSON.parse(localStorage.getItem(PROFILE) || "null");
      return p && (p.hand === "left" || p.hand === "right") && Number.isFinite(p.normal) && (p.dir === 1 || p.dir === -1) ? p : null;
    } catch {
      return null;
    }
  };
  $<HTMLInputElement>("code").value = params.get("room") || "";
  {
    const name = localStorage.getItem("derby-name");
    if (name) $<HTMLInputElement>("nickname").value = name;
  }
  const filter = new MotionFilter();
  const reader = new BatReader();
  let enabled = false,
    enabledAt = 0,
    orientationAt = 0,
    motionAt = 0,
    seq = 0,
    inflight = 0,
    swingId = 0,
    repeats = 0,
    gaugeRad = 0,
    ready = false,
    tapOnly = false,
    calibrated = false,
    wake: any = null;
  let hand: "left" | "right" = saved()?.hand ?? "right";
  let sent: { power: number; pk: number; pt: number; tap: boolean } | null = null;
  let state: Derby | null = null;
  let orient = { alpha: 0, beta: 0, gamma: 0 };
  type Step = "motion" | "hand" | "calibrate" | "done";
  let stepNow: Step = "motion";
  /** Calibration: still samples, then the practice swing's samples. */
  let calStage: "still" | "swing" | "" = "";
  const still: BatSample[] = [],
    calSwing: BatSample[] = [];
  let calTimer = 0;
  const sensorLive = () => enabled && performance.now() - orientationAt < 1200 && performance.now() - motionAt < 1200;
  const showStep = (s: Step) => {
    stepNow = s;
    const k = Math.min(2, ["motion", "hand", "calibrate", "done"].indexOf(s));
    $("stepNo").textContent = "0" + (k + 1);
    $("stepTag").textContent = { motion: "MOTION", hand: "HAND", calibrate: "CALIBRATE", done: "SAVED" }[s];
    document.querySelectorAll(".stephead .dashes i").forEach((d, i) => (d.className = i <= k ? "on" : ""));
    $("stepTitle").textContent = { motion: "Turn on motion.", hand: "Which way do you bat?", calibrate: "Hold still, then one swing.", done: "You're set." }[s];
    $("stepText").textContent =
      s === "motion"
        ? "Tap the button to let this page read your phone's motion."
        : s === "hand"
          ? "Right-handed batters pull the ball to left field; left-handed to right field."
          : s === "calibrate"
            ? "Hold the phone comfortably in your batting hand like a bat handle. Keep it still for a moment, then make one comfortable practice swing."
            : "";
    $("handPick").classList.toggle("hidden", s !== "hand");
    document.querySelectorAll<HTMLButtonElement>("#handPick button").forEach((b) => b.classList.toggle("on", b.dataset.hand === hand));
    $("hold").classList.toggle("hidden", s !== "motion" && s !== "calibrate");
    $("holdLabel").textContent = s === "motion" ? "TAP TO START" : "START CALIBRATION";
    $("holdHint").textContent = s === "motion" ? "TURNS ON MOTION" : "HOLD STILL, THEN SWING";
    $("gauge").classList.toggle("hidden", s !== "calibrate");
    $("skipCal").classList.toggle("hidden", s !== "calibrate");
    $("tapOnly").classList.toggle("hidden", s === "done");
  };
  const segs = (el: HTMLElement, n: number) => {
    if (el.children.length !== n) el.innerHTML = "<i></i>".repeat(n);
  };
  segs($("gSegs"), 20);
  const goReady = () => {
    showStep("done");
    ready = true;
    $("setup").classList.add("hidden");
    $("ingame").classList.remove("hidden");
    $("tapHint").textContent = tapOnly ? "motion is off on this phone" : "or swing the phone";
    syncHand();
    if (state) phoneState(state);
  };
  // ——— Sensors ———
  const screenAngle = () => screen.orientation?.angle ?? Number((window as any).orientation || 0);
  function orientation(e: DeviceOrientationEvent) {
    if (e.alpha === null || e.beta === null || e.gamma === null) return;
    orientationAt = performance.now();
    orient = { alpha: e.alpha, beta: e.beta, gamma: e.gamma };
    filter.orientation(e.alpha, e.beta, e.gamma, screenAngle(), orientationAt);
  }
  function motion(e: DeviceMotionEvent) {
    const r = e.rotationRate,
      a = e.acceleration;
    if (!r || r.alpha === null || r.beta === null || r.gamma === null) return;
    motionAt = performance.now();
    filter.motion({ x: a?.x || 0, y: a?.y || 0, z: a?.z || 0 }, { alpha: r.alpha, beta: r.beta, gamma: r.gamma }, screenAngle(), motionAt);
    gaugeRad = Math.max(filter.rad, gaugeRad * 0.92);
    const s: BatSample = { t: motionAt, ...orient, ra: r.alpha, rb: r.beta, rg: r.gamma };
    if (calStage === "still") still.push(s);
    else if (calStage === "swing") calSwing.push(s);
    if (!ready || tapOnly || !calibrated) return;
    const out = reader.feed(s);
    if (out) phoneSwing(out.power, out.t);
  }
  const say = (msg: string) => put("igStatus", esc(msg));
  /** Contact: a buzz on Android; iPhone has no web vibration, so the screen flashes instead. */
  const flash = () => {
    if (navigator.vibrate) navigator.vibrate(50);
    const f = $("flash");
    f.classList.remove("on");
    void f.offsetWidth;
    f.classList.add("on");
  };
  /** The pitch a swing now is for (the next one during the windup; the server ignores swings before release). */
  const pitchFor = () => (!state ? -1 : state.phase === "pitch" && state.pitch ? state.pitch.id : state.phase === "windup" ? state.pitchSeq + 1 : -1);
  function send(power: number, atPerf: number, tap: boolean) {
    const pk = pitchFor();
    if (pk < 0) {
      say(state?.phase === "result" ? "Wait for the next pitch" : "Wait for the pitch");
      return;
    }
    // The swing's own time on the server's clock (when it happened, not when it was sent).
    const pt = Date.now() - (performance.now() - atPerf) + net.offset;
    sent = { power, pk, pt: Math.round(pt), tap };
    swingId++;
    repeats = 3;
    flash();
  }
  function phoneSwing(power: number, atPerf: number) {
    send(power, atPerf, false);
  }
  $("tapBtn").addEventListener("pointerdown", (e) => {
    e.preventDefault();
    send(TUNING.fallbackPower, performance.now(), true);
  });
  $("tapBtn").addEventListener("contextmenu", (e) => e.preventDefault());
  // ——— Setup ———
  const enable = async () => {
    try {
      if (!window.isSecureContext) throw Error("Motion controls need HTTPS. Open the link from the TV's QR code. Tap to Swing still works.");
      const D = (window as any).DeviceMotionEvent,
        O = (window as any).DeviceOrientationEvent;
      if (!D || !O) throw Error("This browser has no motion sensors. Use Tap to Swing.");
      const asks = [];
      if (typeof D.requestPermission === "function") asks.push(D.requestPermission());
      if (typeof O.requestPermission === "function") asks.push(O.requestPermission());
      const res = await Promise.all(asks);
      if (res.some((v) => v !== "granted")) throw Error("Motion permission denied. You can still play with Tap to Swing, or allow Motion & Orientation in the browser settings and reload.");
      if (!enabled) {
        addEventListener("deviceorientation", orientation);
        addEventListener("devicemotion", motion);
      }
      enabled = true;
      enabledAt = performance.now();
      if ("wakeLock" in navigator) wake = await (navigator as any).wakeLock.request("screen").catch(() => null);
      const sv = saved();
      if (sv) {
        Object.assign(reader, { normal: sv.normal, dir: sv.dir, noise: sv.noise });
        hand = sv.hand;
        calibrated = true;
        filter.calibrated = true;
        net.api("derby/hand", { hand }).catch(() => {});
        goReady();
      } else showStep("hand");
    } catch (e) {
      error(e);
      $("tapOnly").classList.add("pulse");
    }
  };
  $("hold").addEventListener("click", () => {
    if (!enabled) return void enable();
    if (stepNow === "calibrate") startCal();
  });
  $("tapOnly").onclick = () => {
    tapOnly = true;
    calibrated = false;
    error("");
    goReady();
  };
  document.querySelectorAll<HTMLButtonElement>("#handPick button").forEach(
    (b) =>
      (b.onclick = () => {
        hand = b.dataset.hand === "left" ? "left" : "right";
        net.api("derby/hand", { hand }).catch(() => {});
        showStep("calibrate");
      }),
  );
  function startCal() {
    if (!sensorLive()) return ($("gText").textContent = "WAITING FOR SENSORS…");
    still.length = 0;
    calSwing.length = 0;
    calStage = "still";
    $("gText").textContent = "HOLD STILL…";
    clearTimeout(calTimer);
    calTimer = window.setTimeout(() => {
      calStage = "swing";
      navigator.vibrate?.(40);
      $("gText").textContent = "NOW ONE COMFORTABLE SWING";
      calTimer = window.setTimeout(finishCal, 3500);
    }, 1000);
  }
  // Finish as soon as the practice swing is over (it peaked and slowed down), or after 3.5 s.
  setInterval(() => {
    if (calStage !== "swing" || calSwing.length < 10) return;
    const v = calSwing.map((s) => Math.abs(BatReader.vertical(s).v));
    const top = Math.max(...v);
    if (top > TUNING.triggerMin * 1.2 && v[v.length - 1] < top * 0.25) {
      clearTimeout(calTimer);
      finishCal();
    }
  }, 100);
  function finishCal() {
    calStage = "";
    const c = calibrate(still, calSwing);
    if (!c.ok) {
      $("gText").textContent = c.reason.toUpperCase() + " · TRY AGAIN";
      return;
    }
    Object.assign(reader, { normal: c.normal, dir: c.dir, noise: c.noise });
    calibrated = true;
    tapOnly = false;
    filter.calibrated = true;
    const lit = Math.round((Math.min(20, c.normal) / 20) * 20);
    $("gSegs").querySelectorAll("i").forEach((x, i) => x.classList.toggle("on", i < lit));
    $("gText").textContent = `✓ SAVED · ${c.normal.toFixed(1)} RAD/S`;
    localStorage.setItem(PROFILE, JSON.stringify({ hand, normal: c.normal, dir: c.dir, noise: c.noise }));
    setTimeout(goReady, 700);
  }
  $("skipCal").onclick = () => {
    Object.assign(reader, { normal: TUNING.defaultNormal, dir: hand === "left" ? -1 : 1, noise: 0.3 });
    calibrated = true;
    tapOnly = false;
    filter.calibrated = true;
    localStorage.setItem(PROFILE, JSON.stringify({ hand, normal: reader.normal, dir: reader.dir, noise: reader.noise }));
    goReady();
  };
  $("recal").onclick = () => {
    ready = false;
    $("ingame").classList.add("hidden");
    $("setup").classList.remove("hidden");
    if (!enabled) return showStep("motion");
    showStep("calibrate");
  };
  const syncHand = () => document.querySelectorAll<HTMLButtonElement>("#handSeg button").forEach((b) => b.classList.toggle("on", b.dataset.hand === hand));
  document.querySelectorAll<HTMLButtonElement>("#handSeg button").forEach(
    (b) =>
      (b.onclick = () => {
        const h = b.dataset.hand === "left" ? "left" : "right";
        net
          .api("derby/hand", { hand: h })
          .then(() => {
            hand = h;
            const sv = saved();
            if (sv) localStorage.setItem(PROFILE, JSON.stringify({ ...sv, hand }));
            syncHand();
          })
          .catch(error);
      }),
  );
  $("skipPr").onclick = () => net.api("derby/skip", {}).catch(error);
  $("phonePause").onclick = () => net.api(state?.paused ? "resume" : "pause", {}).catch(error);
  // ——— Joining ———
  async function claim(credential?: string) {
    const room = (params.get("room") || $<HTMLInputElement>("code").value).trim().toUpperCase();
    if (!/^[A-F0-9]{6}$/.test(room)) throw Error("Enter the six-character room code from the TV.");
    net.room = room;
    const name = ($<HTMLInputElement>("nickname")?.value || localStorage.getItem("derby-name") || "Batter").trim();
    const r = await net.api("join", { name, hand, pair: hash.get("pair") || undefined, credential });
    localStorage.setItem("derby-controller-" + room, r.credential);
    if (!credential) {
      localStorage.setItem("derby-name", name);
      // A fresh page after typing. (Tests keep their hooks: a different query, so a real page load.)
      location.replace("/derby/phone?room=" + room + (location.hash.includes("test") ? "&test=1#test" : ""));
      return;
    }
    net.credential = r.credential;
    seq = r.seq + 1;
    document.body.classList.add("joined");
    $("join").replaceChildren();
    $("join").classList.add("hidden");
    $("controls").classList.remove("hidden");
    await net.clock();
    net.stream();
    showStep("motion");
  }
  $("connect").onclick = () => claim().catch(error);
  {
    const room = (params.get("room") || "").toUpperCase();
    const savedCred = localStorage.getItem("derby-controller-" + room);
    if (/^[A-F0-9]{6}$/.test(room) && savedCred) {
      $("join").replaceChildren();
      claim(savedCred).catch(() => {
        localStorage.removeItem("derby-controller-" + room);
        location.replace("/derby/phone?room=" + room);
      });
    }
  }
  net.onStatus = (s) => {
    put("connection", esc(s.toUpperCase()));
    $("pDot").className = "dot" + (s === "Connected" ? " live" : " wait");
  };
  net.onGone = (reason) => error(reason + ". Scan the QR on the TV again.");
  let shownPlay = -1;
  function phoneState(d: Derby) {
    state = d;
    const b = d.batters[d.turn];
    const live = d.phase !== "lobby" && d.phase !== "over";
    let num = "YOU’RE IN",
      title = "Ready ✓",
      status = "The TV starts the derby.";
    if (d.phase === "over") {
      num = "FINAL";
      title = d.mode === "solo" ? `${b?.score ?? 0} points` : "Derby over";
      status = d.message;
    } else if (live) {
      num = d.practiceLeft > 0 ? `PRACTICE ${TUNING.practice - d.practiceLeft + 1}/${TUNING.practice}` : `PITCH ${Math.min(10, d.pitchNo + 1)}/10`;
      title = d.mode === "pass" ? `${b.name} is up` : `${b.score} pts · ${b.hrs} HR`;
      status = d.waiting ? "The TV is waiting for this phone: you're back, swing away." : d.phase === "pitch" ? "Swing!" : d.phase === "windup" ? "Here's the pitch…" : d.phase === "ready" ? "Eyes on the TV." : "";
    }
    if (d.paused) status = "Paused. " + status;
    put("igNum", esc(num));
    put("igTitle", esc(title));
    if (d.phase !== "result") put("igStatus", esc(status));
    $("skipPr").classList.toggle("hidden", !(d.practiceLeft > 0 && live));
    $("phonePause").textContent = d.paused ? "Resume" : "Pause";
    $("phonePause").classList.toggle("hidden", !live);
    document.body.classList.toggle("myturn", d.phase === "pitch");
    const pl = d.play;
    if (pl && d.phase === "result" && pl.pitchId !== shownPlay) {
      shownPlay = pl.pitchId;
      put("last", `<b>${esc(OUTCOME[pl.outcome].icon + " " + OUTCOME[pl.outcome].word)}</b><small>${esc(pl.words)}${pl.points ? ` · +${pl.points}` : ""}</small>`);
      $("last").classList.remove("hidden");
      put("igStatus", esc(pl.practice ? "Practice pitch · not scored" : pl.points ? `+${pl.points} points` : "No points this time"));
      if (pl.outcome === "hr") navigator.vibrate?.([60, 40, 60, 40, 120]);
    }
    if (b && live && b.hand !== hand && d.phase === "ready") {
      // Pass-and-play: the phone shows the hand of whoever is up.
      hand = b.hand;
      syncHand();
    }
  }
  net.onState = (s) => {
    if (s.game === "derby") phoneState(s.state as Derby);
  };
  setInterval(() => {
    if (stepNow === "calibrate") put("gValue", gaugeRad.toFixed(1));
    if (enabled && !sensorLive() && performance.now() - enabledAt > 5000 && !tapOnly) error("No live sensor data. Check the browser's motion permission, or use Tap to Swing.");
  }, 80);
  // ~25 Hz input: status; a swing rides in three packets (applied once by its id).
  setInterval(async () => {
    if (!net.credential || net.gone || inflight >= 2 || document.hidden) return;
    inflight++;
    const live = sensorLive();
    const swing = repeats > 0 && !!sent;
    if (swing) repeats--;
    const input: Input & Record<string, unknown> = {
      seq: seq++,
      t: Date.now() + net.offset,
      pitch: 0,
      roll: 0,
      yaw: 0,
      strength: swing && sent ? sent.power : 0,
      direction: 0,
      swing,
      swingId,
      sensors: live && !tapOnly,
      calibrated: calibrated && live && !tapOnly,
      ready,
    };
    if (swing && sent) Object.assign(input, { dp: sent.power, pk: sent.pk, pt: sent.pt, tap: sent.tap });
    try {
      await net.api("input", input);
    } catch {
      put("connection", "RECONNECTING");
    } finally {
      inflight--;
    }
  }, 40);
  setInterval(() => {
    if (net.credential) net.clock().catch(() => {});
  }, 5000);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      reader.reset();
      net.api("background", {}).catch(() => {});
      wake?.release?.();
      wake = null;
    } else if (net.credential) {
      net.kick();
      if ("wakeLock" in navigator && enabled) (navigator as any).wakeLock.request("screen").then((w: any) => (wake = w)).catch(() => {});
    }
  });
  if (location.hash.includes("test"))
    (window as any).__derbyPhone = {
      reader,
      get state() {
        return state;
      },
      get step() {
        return stepNow;
      },
      get ready() {
        return ready;
      },
      get swings() {
        return swingId;
      },
    };
}

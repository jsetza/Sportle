import {dailyStorageKey} from "./net.ts";
/**
 * Sportle Golf: the TV page (/golf) and the phone club (/golf/phone).
 * Same transport as the other games (authenticated HTTP input + SSE snapshots, reconnect), same
 * pairing QR and phone setup style. Every rule, turn and ball flight runs on the server; the phone
 * only reads the swing (src/shared/golf.ts ClubReader) and sends it once, repeated in a few packets.
 */
import { getAccount } from "./account.ts"; // adds Sign in to the top bar and the phone join card
import { Connection } from "./net.ts";
import { MotionFilter } from "../shared/motion.ts";
import {
  BOT_NAMES,
  CLUBS,
  CLUB_IDS,
  COURSES,
  ClubReader,
  MAX_STROKES,
  OVERSWING,
  SURF,
  WAIT_LIMIT,
  atAddress,
  bearing,
  coursePar,
  holeOf,
  learnNormal,
  slopeAt,
  suggestClub,
  toParText,
  totals,
} from "../shared/golf.ts";
import type { ClubId, CourseId, Golf, Golfer, GolfMode, GolfSwing, Shot } from "../shared/golf.ts";
import { OUTFITS, PADDLES, cleanGear } from "../shared/types.ts";
import type { Input } from "../shared/types.ts";
import { GolfScene, GOLF_VIEW_LABELS } from "./golfscene.ts";
import type { GolfView } from "./golfscene.ts";
import { drawQR } from "./qr.ts";
import { mountSound } from "./soundpanel.ts";

void getAccount;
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
const m = (v: number) => (v < 10 ? v.toFixed(1) : String(Math.round(v)));
export const pars = (g: Golf) => (g.mode === "course" ? (COURSES.find((c) => c.id === g.course) ?? COURSES[0]).holes.map((h) => h.par) : []);
export const distOf = (g: Golf, p: { x: number; y: number }) => Math.hypot(p.x - g.pin.x, p.y - g.pin.y);
/** Wind relative to the line to the pin: along (+ helping), across (+ to the right). */
export function windRel(g: Golf, p: { x: number; y: number }) {
  const b = (bearing(p.x, p.y, g.pin.x, g.pin.y) * Math.PI) / 180;
  const fx = Math.sin(b),
    fy = Math.cos(b);
  return { along: g.wind.x * fx + g.wind.y * fy, across: g.wind.x * fy - g.wind.y * fx, speed: Math.hypot(g.wind.x, g.wind.y) };
}
/** Wind as an arrow (screen-up = toward the pin) and words. */
export function windHtml(g: Golf, p: { x: number; y: number }) {
  const w = windRel(g, p);
  if (w.speed < 0.3) return `<span class="gwind calm"><b>Calm</b></span>`;
  const ang = (Math.atan2(w.across, w.along) * 180) / Math.PI;
  const word = Math.abs(w.along) >= Math.abs(w.across) ? (w.along > 0 ? "helping" : "against") : w.across > 0 ? "to the right" : "to the left";
  return `<span class="gwind"><svg viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(${ang.toFixed(0)}deg)"><path d="M12 3 L18 12 H14 V21 H10 V12 H6 Z"/></svg><b>${w.speed.toFixed(1)} m/s</b><small>${word}</small></span>`;
}
/** Green slope at the ball, relative to the putt: up/downhill and which way it breaks. */
export function slopeText(g: Golf, p: { x: number; y: number }) {
  const h = holeOf(g);
  const [gx, gy] = slopeAt(h, p.x, p.y);
  const b = (bearing(p.x, p.y, g.pin.x, g.pin.y) * Math.PI) / 180;
  const fx = Math.sin(b),
    fy = Math.cos(b);
  const up = (gx * fx + gy * fy) * 100,
    side = (gx * fy - gy * fx) * 100;
  const grade = Math.hypot(gx, gy) * 100;
  if (grade < 0.4) return { grade, html: "Flat", ang: 0 };
  // The ball breaks downhill: toward the lower side.
  const breaks = Math.abs(side) < 0.3 ? "" : side > 0 ? " · breaks left" : " · breaks right";
  const ang = (Math.atan2(-side, -up) * 180) / Math.PI;
  return { grade, ang, html: `${up > 0.3 ? "Uphill" : up < -0.3 ? "Downhill" : "Level"} ${grade.toFixed(1)}%${breaks}` };
}
const SCORE_CLASS: Record<string, string> = { "-3": "alb", "-2": "eagle", "-1": "birdie", "0": "par", "1": "bogey" };
/** The classic scorecard: holes, par, each golfer's strokes (coloured by score) and totals. */
export function cardHtml(g: Golf, compact = false) {
  if (g.mode !== "course") return "";
  const P = pars(g);
  const course = COURSES.find((c) => c.id === g.course) ?? COURSES[0];
  const cols = P.map((_, i) => `<th class="${i === g.hole && g.phase !== "over" ? "now" : ""}">${i + 1}</th>`).join("");
  const parRow = `<tr class="par"><th>Par</th>${P.map((p) => `<td>${p}</td>`).join("")}<td class="tot">${coursePar(g.course)}</td>${compact ? "" : "<td></td>"}</tr>`;
  const rows = g.players
    .map((p) => {
      const t = totals(p.card, P);
      const cells = P.map((par, i) => {
        const s = p.card[i];
        if (s === null || s === undefined) return `<td class="${i === g.hole && !p.holed && g.phase !== "over" ? "now" : ""}">${i === g.hole && p.strokes && !p.holed && !p.picked ? `<i>${p.strokes}</i>` : ""}</td>`;
        const d = s - par;
        return `<td class="sc ${s >= MAX_STROKES && !p.holed && i === g.hole ? "pick" : SCORE_CLASS[String(Math.max(-3, Math.min(1, d)))] ?? "dbl"}"><b>${s}</b></td>`;
      }).join("");
      const up = g.players[g.turn] === p && (g.phase === "aim" || g.phase === "flight" || g.phase === "result");
      return `<tr class="${up ? "up" : ""} ${p.bot ? "bot" : !p.connected ? "away" : ""}"><th>${esc(p.name)}${p.bot ? " <small>BOT</small>" : ""}${!p.bot && !p.connected ? " <small>AWAY</small>" : ""}</th>${cells}<td class="tot">${t.played ? t.strokes : "–"}</td>${compact ? "" : `<td class="topar">${t.played ? toParText(t.toPar) : ""}</td>`}</tr>`;
    })
    .join("");
  return `<table class="gcard${compact ? " compact" : ""}"><caption>${esc(course.name)}</caption><thead><tr><th>Hole</th>${cols}<th>TOT</th>${compact ? "" : "<th>±</th>"}</tr></thead><tbody>${parRow}${rows}</tbody></table>`;
}
const SHOT_WORDS: Record<string, string> = {
  "HOLE IN ONE": "HOLE IN ONE!",
  ALBATROSS: "ALBATROSS!",
  EAGLE: "EAGLE!",
  BIRDIE: "BIRDIE!",
  PAR: "PAR",
  BOGEY: "BOGEY",
  "DOUBLE BOGEY": "DOUBLE BOGEY",
  "NICE SHOT": "NICE SHOT!",
  "GREAT SHOT": "GREAT SHOT!",
  "ON THE GREEN": "ON THE GREEN",
  "IN THE HOLE": "IN THE HOLE!",
  SPLASH: "SPLASH!",
  "OUT OF BOUNDS": "OUT OF BOUNDS",
  BUNKER: "IN THE BUNKER",
  TREE: "OFF THE TREE",
  "PICKED UP": "PICKED UP",
  "LIP OUT": "LIPPED OUT",
  CLOSE: "SO CLOSE",
};
export const shotLine = (s: Shot) =>
  s.putt
    ? `<span>Putt <b>${m(s.power)}</b> m</span><span>Rolled <b>${m(s.total)}</b> m</span><span>Left <b>${m(s.left)}</b> m</span>`
    : `<span>${CLUBS[s.club].name} <b>${Math.round(s.power * 100)}%</b>${s.overswing ? " OVERSWING" : ""}</span><span>Carry <b>${Math.round(s.carry)}</b> m</span><span>Total <b>${Math.round(s.total)}</b> m</span><span>${s.shape} <b>${Math.abs(s.curve) < 0.5 ? "0" : m(Math.abs(s.curve))}</b> m${s.curve > 0.5 ? " →" : s.curve < -0.5 ? " ←" : ""}</span>`;

if (location.pathname === "/golf/phone") phone();
else tv();

// ——————————————————————————— TV ———————————————————————————
function tv() {
  const modeLabel: Record<GolfMode, string> = { course: "9 holes", range: "Driving range", putting: "Putting green" };
  app.innerHTML = `<canvas id="court" aria-label="3D golf course"></canvas>
<header class="topbar"><span></span><nav><a class="link" href="/unlimited" id="allGames">All games</a><button class="link" id="music">Music: Chill pop</button><button class="link" id="view" title="Change camera (V)">View: Auto</button><button class="link" id="settingsOpen">Music &amp; sound</button><button class="link" id="sound">Sound on</button><button class="link" id="howtoOpen">How to play</button><button class="link" id="fullscreen">Fullscreen</button></nav></header>
<aside class="panel" id="panel">
  <div class="wordmark" aria-label="Sportle"><span><b>SPORT</b>LE</span><i></i></div>
  <p class="tagline">Golf. <b>Your phone is the club.</b></p>
  <div id="setup">
    <div class="step" id="stepPlayers">
      <a class="link back" href="/unlimited">← All games</a>
      <h2 class="stephead">Who's playing?</h2>
      <button class="choice" id="goSingle"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg><span><b>Solo</b><small>A round, the range or the putting green · optional bots</small></span><i>→</i></button>
      <button class="choice" id="goMulti"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="8" r="3.4"/><circle cx="16.5" cy="8.5" r="3"/><path d="M2 21c1-3.6 3.4-5.4 6-5.4s5 1.8 6 5.4M14 15.8c2.6-.4 5.6 1 7 5.2"/></svg><span><b>Multiplayer</b><small>Up to 4 golfers · one QR · take turns</small></span><i>→</i></button>
    </div>
    <div class="step hidden" id="stepOptions">
      <button class="link back" id="backPlayers">← Solo / Multiplayer</button>
      <h2 class="stephead" id="optHead">Solo</h2>
      <div class="difficulty" role="radiogroup" aria-label="Mode"><span>Play</span>${(["course", "range", "putting"] as GolfMode[]).map((x, i) => `<input type="radio" name="gmode" id="gm-${x}" value="${x}" ${i ? "" : "checked"}><label for="gm-${x}">${modeLabel[x]}</label>`).join("")}</div>
      <div class="difficulty mappick" role="radiogroup" aria-label="Course" id="courseRow"><span>Course</span>${COURSES.map((c, i) => `<input type="radio" name="gcourse" id="gc-${c.id}" value="${c.id}" ${i ? "" : "checked"}><label for="gc-${c.id}">${c.name}</label>`).join("")}</div>
      <p class="fine" id="courseHint"></p>
      <div class="difficulty" role="radiogroup" aria-label="Bot golfers" id="botRow"><span>Bots</span>${(["", "rookie", "club", "pro"] as const).map((b, i) => `<input type="radio" name="gbot" id="gb-${b || "none"}" value="${b}" ${i ? "" : "checked"}><label for="gb-${b || "none"}">${b ? b[0].toUpperCase() + b.slice(1) : "None"}</label>`).join("")}</div>
      <div class="difficulty" role="radiogroup" aria-label="How many bots" id="botsRow"><span>How many</span>${[1, 2, 3].map((n) => `<input type="radio" name="gbots" id="gn-${n}" value="${n}" ${n === 1 ? "checked" : ""}><label for="gn-${n}">${n}</label>`).join("")}</div>
      <button class="cta" id="create">Create game <span>→</span></button>
      <p class="fine">No app to install. Scan, address the ball, swing your phone.</p>
    </div>
  </div>
  <div id="lobby" class="hidden">
    <div class="eyebrow" id="connection">Connecting</div>
    <div id="pairing" class="pairing"><div class="qrtile"><canvas id="qr" class="qr"></canvas></div><div><small>Room code</small><div class="roomcode" id="roomcode"></div><p class="fine" id="pairHint">Scan with your phone camera.</p><button class="link" id="refreshPair">Refresh pairing link</button></div></div>
    <p class="fine" id="lobbyMode"></p>
    <h3 class="bhead">Golfers <small id="orderHint"></small></h3>
    <ol id="order" class="border"></ol>
    <div class="bcontrols"><button id="start" class="cta">Tee off <span>→</span></button><div class="row inplay"><button id="pause" class="ghost">Pause</button><button id="resume" class="ghost">Resume</button><button id="toLobby" class="ghost">Change game</button></div><div class="row hidden" id="waitBtns"><button id="botFor" class="ghost">Let a bot play this hole</button></div></div>
    <button id="leave" class="link">← Leave the course</button>
  </div>
  <div id="error" role="alert"></div>
</aside>
<button class="paneltab" id="panelToggle" aria-controls="panel">Room</button>
<div class="gcardwrap" id="card" aria-live="polite"></div>
<div class="gholeinfo hidden" id="holeInfo"></div>
<div class="bturn gturn hidden" id="turn" aria-live="polite"></div>
<div class="bread gread hidden" id="readout"></div>
<div class="gpractice hidden" id="practice"></div>
<div class="tcall bcall gcall hidden" id="callout" aria-live="assertive"></div>
<div class="message" id="message" aria-live="polite">Pick solo or multiplayer to start.</div>
<div class="gameover gover hidden" id="gameover" role="dialog" aria-labelledby="goTitle"><small>FINAL</small><h2 id="goTitle">Winner</h2><div id="goCard"></div><button class="cta" id="again">Play again <span>↻</span></button><p class="fine goerr" id="goErr" role="alert"></p><button class="link" id="changeGame">Change course</button></div>
<dialog id="howto"><h2>How to play</h2><ol><li><b>Create a game</b> and scan the QR with each phone (up to four golfers, one QR). Pick a name and an outfit.</li><li><b>Set up the phone</b>: choose your hand, then hold the phone like a club grip in both hands: screen facing you, top edge pointing down at the ball. Hold still to address the ball, then take two practice swings so the phone learns your normal swing. Saved on the phone for next time.</li><li><b>Aim and pick a club</b> on your phone when it says YOUR SHOT. The TV shows the aim line and where a normal full swing would land. The game suggests a club; change it if you like.</li><li><b>Swing</b>: press and hold SWING with the phone at address, take the club back, and swing through. Your normal swing is a full shot; a gentle swing goes shorter; swinging harder than normal adds a little distance and a little error. Swinging across the ball curves it (fade or draw); a face turned open or closed at impact slices or hooks it.</li><li><b>Putt</b> with a small, smooth pendulum stroke: a bigger stroke rolls further. The phone shows the distance and the slope.</li><li>Furthest from the hole plays next. Water and out of bounds cost a stroke. After ${MAX_STROKES} strokes the ball is picked up.</li></ol><p class="fine">Distances are the game's metres, not measurements of your swing. The phone's sensors estimate how fast and which way you swing; they don't track the club or your hands exactly.</p><button class="cta" id="howtoClose">Got it</button></dialog>`;
  let scene: GolfScene;
  try {
    scene = new GolfScene($<HTMLCanvasElement>("court"));
  } catch (e) {
    error(e);
    return;
  }
  if (location.hash.includes("test")) (window as any).__golfScene = scene;
  let cur: Golf | null = null;
  let host = false,
    pair = "",
    publicOrigin: string | null = null;
  let players: "single" | "multi" = "single";
  const step = (id: string) => document.querySelectorAll(".step").forEach((el) => el.classList.toggle("hidden", el.id !== id));
  const options = (p: "single" | "multi") => {
    players = p;
    $("optHead").textContent = p === "single" ? "Solo" : "Multiplayer";
    step("stepOptions");
  };
  $("goSingle").onclick = () => options("single");
  $("goMulti").onclick = () => options("multi");
  $("backPlayers").onclick = () => step("stepPlayers");
  const pick = (name: string, dflt: string) => document.querySelector<HTMLInputElement>(`input[name=${name}]:checked`)?.value ?? dflt;
  const syncOpts = () => {
    const mode = pick("gmode", "course") as GolfMode,
      course = pick("gcourse", "maple") as CourseId;
    const c = COURSES.find((x) => x.id === course)!;
    $("courseRow").classList.toggle("hidden", mode !== "course");
    $("courseHint").textContent = mode === "course" ? `${c.name} · par ${coursePar(c.id)} · ${c.note}` : mode === "range" ? "Hit as many as you like: every shot shows carry, total and curve." : "Putts from 2 to 12 m on a rolling green: the cup moves each time you hole one.";
    $("botsRow").classList.toggle("hidden", pick("gbot", "") === "" || mode !== "course");
    $("botRow").classList.toggle("hidden", mode !== "course");
    if (!cur) scene.setHole(mode, course, 0);
  };
  document.querySelectorAll("input[name=gmode],input[name=gcourse],input[name=gbot]").forEach((r) => r.addEventListener("change", syncOpts));
  syncOpts();
  $("howtoOpen").onclick = () => $<HTMLDialogElement>("howto").showModal();
  $("howtoClose").onclick = () => $<HTMLDialogElement>("howto").close();
  $("fullscreen").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  $("panelToggle").onclick = () => {
    document.body.classList.toggle("panel-open");
    scene.panelOpen = !document.body.classList.contains("playing") || document.body.classList.contains("panel-open");
  };
  // ——— Camera ———
  const VIEWS: GolfView[] = ["auto", "overhead"];
  const setView = (v: GolfView) => {
    scene.viewMode2 = v;
    $("view").textContent = "View: " + GOLF_VIEW_LABELS[v];
    try {
      localStorage.setItem("golf-view", v);
    } catch {
      /* ignore */
    }
  };
  setView(VIEWS.includes(localStorage.getItem("golf-view") as GolfView) ? (localStorage.getItem("golf-view") as GolfView) : "auto");
  $("view").onclick = () => setView(VIEWS[(VIEWS.indexOf(scene.viewMode2) + 1) % VIEWS.length]);
  addEventListener("keydown", (e) => {
    if (e.code === "KeyV" && !(e.target instanceof HTMLInputElement)) setView(VIEWS[(VIEWS.indexOf(scene.viewMode2) + 1) % VIEWS.length]);
  });
  const music = mountSound({ scene, musicBtn: $("music"), soundBtn: $("sound"), openBtn: $("settingsOpen"), sfxNote: "club, ball, crowd" });
  fetch("/api/config")
    .then((r) => r.json())
    .then((c) => {
      publicOrigin = c.publicOrigin;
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
      const url = publicOrigin + "/golf/phone?room=" + net.room + "#pair=" + pair;
      try {
        drawQR(qr, url);
        qr.classList.remove("hidden");
        $("pairHint").textContent = "Everyone scans this one QR (up to 4 phones). Manual code: " + net.room + ".";
      } catch (e) {
        $("pairHint").textContent = String(e);
      }
    } else {
      $("pairHint").textContent = "Phone pairing needs HTTPS. Run npm run tunnel (or deploy and set PUBLIC_ORIGIN). Localhost is only a desktop preview.";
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
  }
  act("create", async () => {
    const mode = pick("gmode", "course");
    const r = await net.api("create", {
      game: "golf",
      mode,
      course: pick("gcourse", "maple"),
      bot: mode === "course" ? pick("gbot", "") : "",
      bots: Number(pick("gbots", "1")),
      players: players === "single" ? "single" : "multi",
      // Quick tests only (?calm=1): no wind.
      ...(params.get("calm") === "1" ? { calm: true } : {}),
    });
    net.room = r.code;
    net.credential = r.credential;
    host = true;
    pair = r.pair;
    publicOrigin = r.publicOrigin;
    sessionStorage.setItem(dailyStorageKey("golf-host"), JSON.stringify({ room: r.code, credential: r.credential, pair: r.pair }));
    render(r.state, r.serverTime);
    entered();
  });
  try {
    const saved = JSON.parse(sessionStorage.getItem(dailyStorageKey("golf-host")) || "null");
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
  net.onStatus = (s) => put("connection", esc(s) + " · " + net.room);
  net.onGone = () => {
    sessionStorage.removeItem(dailyStorageKey("golf-host"));
    location.reload();
  };
  net.onState = (s) => {
    if (s.game === "golf") render(s.state as Golf, s.serverTime);
  };
  act("refreshPair", async () => {
    const r = await net.api("pair", {});
    pair = r.pair;
    pairing();
  });
  act("start", () => net.api("start", {}));
  $("again").onclick = () => {
    $("goErr").textContent = "";
    net.api("rematch", {}).catch((e) => ($("goErr").textContent = e instanceof Error ? e.message : String(e)));
  };
  const leave = () => {
    sessionStorage.removeItem(dailyStorageKey("golf-host"));
    net.stop();
    location.href = "/golf";
  };
  $("changeGame").onclick = () => net.api("golf/lobby", {}).catch((e) => ($("goErr").textContent = e instanceof Error ? e.message : String(e)));
  act("pause", () => net.api("pause", {}));
  act("resume", () => net.api("resume", {}));
  act("toLobby", () => net.api("golf/lobby", {}));
  act("botFor", () => net.api("golf/bot", {}));
  act("leave", leave);
  $("order").addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const opt = t.closest<HTMLElement>("[data-opt]");
    if (!opt || !host) return;
    const [k, v] = opt.dataset.opt!.split("=");
    net.api("golf/options", { [k]: k === "bots" ? Number(v) : v }).catch(error);
  });
  // ——— Rendering ———
  let calloutTimer = 0,
    waitOpened = false,
    lastShotAt = -1;
  const practiceLog: Shot[] = [];
  scene.onShot = (g) => {
    const s = g.shot!;
    if (s.at === lastShotAt) return;
    lastShotAt = s.at;
    if (g.mode !== "course") {
      practiceLog.unshift(s);
      practiceLog.length = Math.min(practiceLog.length, 6);
    }
    if (!s.callout) return;
    const word = SHOT_WORDS[s.callout] ?? s.callout;
    $("callout").className = "tcall bcall gcall kind-" + s.callout.toLowerCase().replace(/ /g, "-");
    $("callout").innerHTML = `<div class="callout-name">${word}</div>${s.extra ? `<div class="callout-why"><i></i>${esc(s.extra)}</div>` : ""}`;
    $("callout").classList.remove("hidden");
    clearTimeout(calloutTimer);
    calloutTimer = window.setTimeout(() => $("callout").classList.add("hidden"), 2400);
  };
  let logKey = "";
  function render(g: Golf, serverTime?: number) {
    // The practice log belongs to one practice session.
    const key = g.mode + (g.phase === "lobby" ? ":lobby" : "");
    if (key !== logKey) {
      logKey = key;
      practiceLog.length = 0;
    }
    cur = g;
    scene.update(g, serverTime);
    const playing = g.phase !== "lobby";
    music.intensity = playing && g.phase !== "over" ? 1 : 0;
    document.body.classList.toggle("playing", playing);
    $("start").classList.toggle("hidden", !host || g.phase !== "lobby");
    $("start").innerHTML = (g.mode === "course" ? "Tee off" : g.mode === "range" ? "Open the range" : "Start putting") + " <span>→</span>";
    $("pause").classList.toggle("hidden", !host || !playing || g.phase === "over" || g.paused);
    $("resume").classList.toggle("hidden", !host || !g.paused);
    $("toLobby").classList.toggle("hidden", !host || !playing);
    const course = COURSES.find((c) => c.id === g.course)!;
    const seg = (k: string, vals: [string, string][], now: string) =>
      `<span class="seg">${vals.map(([v, l]) => `<button class="${v === now ? "on" : ""}" data-opt="${k}=${v}" ${host && g.phase === "lobby" ? "" : "disabled"}>${l}</button>`).join("")}</span>`;
    put(
      "lobbyMode",
      g.mode === "course" ? `${esc(course.name)} · 9 holes · par ${coursePar(g.course)}` : g.mode === "range" ? "Driving range · every shot's numbers" : "Putting green · putts from 2–12 m",
    );
    // Golfers, with each phone's setup state; the host can change the game here in the lobby.
    const humans = g.players.filter((p) => !p.bot);
    put(
      "order",
      g.players
        .map(
          (p, i) =>
            `<li class="${i === g.turn && playing ? "up" : ""}"><span class="num">${i + 1}</span><b>${esc(p.name)}</b><small>${p.bot ? "Bot · " + p.bot[0].toUpperCase() + p.bot.slice(1) : (p.hand === "left" ? "Left-handed" : "Right-handed") + " · " + (!p.connected ? "phone away" : p.ready ? "ready ✓" : "setting up the phone…")}</small></li>`,
        )
        .join("") +
        (g.phase === "lobby" && g.bot ? `<li class="botrow"><b>${g.bots} × ${g.bot[0].toUpperCase() + g.bot.slice(1)} bot${g.bots > 1 ? "s" : ""}</b><small>${BOT_NAMES[g.bot].slice(0, g.bots).join(", ")}</small></li>` : "") +
        (g.phase === "lobby" && host
          ? `<li class="botrow gopts">${seg("mode", [["course", "9 holes"], ["range", "Range"], ["putting", "Putting"]], g.mode)}${g.mode === "course" ? seg("course", COURSES.map((c) => [c.id, c.name]), g.course) + seg("bot", [["", "No bots"], ["rookie", "Rookie"], ["club", "Club"], ["pro", "Pro"]], g.bot) + (g.bot ? seg("bots", [["1", "1"], ["2", "2"], ["3", "3"]], String(g.bots)) : "") : ""}</li>`
          : "") ||
        `<li class="empty">Scan the QR with a phone to join.</li>`,
    );
    if (!humans.length && g.phase === "lobby") put("order", `<li class="empty">Scan the QR with a phone to join${g.cap > 1 ? " · up to 4" : ""}.</li>` + (host ? `<li class="botrow gopts">${seg("mode", [["course", "9 holes"], ["range", "Range"], ["putting", "Putting"]], g.mode)}${g.mode === "course" ? seg("course", COURSES.map((c) => [c.id, c.name]), g.course) + seg("bot", [["", "No bots"], ["rookie", "Rookie"], ["club", "Club"], ["pro", "Pro"]], g.bot) + (g.bot ? seg("bots", [["1", "1"], ["2", "2"], ["3", "3"]], String(g.bots)) : "") : ""}</li>` : ""));
    // Scorecard: compact at the top during play, full between holes.
    const showCard = g.mode === "course" && playing && g.phase !== "over";
    document.body.classList.toggle("bigcard", g.phase === "holeover");
    put("card", showCard ? cardHtml(g, g.phase !== "holeover") : "");
    // Hole info (top left): hole, par, length, name, wind.
    const h = holeOf(g);
    const up = g.players[g.turn];
    const showInfo = playing && g.phase !== "over";
    $("holeInfo").classList.toggle("hidden", !showInfo);
    if (showInfo)
      put(
        "holeInfo",
        g.mode === "course"
          ? `<div class="gnum"><small>HOLE</small><b>${g.hole + 1}</b></div><div class="gname"><span>Par ${h.par} · ${Math.round(Math.hypot(h.pin.x, h.pin.y))} m</span><em>${esc(h.name)}</em></div>${up ? windHtml(g, up) : ""}`
          : `<div class="gnum"><small>${g.mode === "range" ? "RANGE" : "PUTTING"}</small><b>${g.mode === "range" ? "◎" : "●"}</b></div><div class="gname"><span>${g.mode === "range" ? "Targets at 50–250 m" : "Hole as many as you can"}</span><em>${g.mode === "range" ? "Every shot's numbers" : "2–12 m putts"}</em></div>${up && g.mode === "range" ? windHtml(g, up) : ""}`,
      );
    // Turn banner: who's up, stroke, club, distance, lie.
    const showTurn = !!up && (g.phase === "aim" || g.phase === "flight");
    $("turn").classList.toggle("hidden", !showTurn);
    if (up && showTurn) {
      const d = distOf(g, up);
      const sl = up.lie === "green" ? slopeText(g, up) : null;
      put(
        "turn",
        `<div class="bwho"><small>${g.mode === "course" ? `Hole ${g.hole + 1} · Stroke ${up.strokes + (g.phase === "aim" ? 1 : 0)}` : g.mode === "range" ? "Driving range" : "Putting green"}</small><b>${esc(up.name)}</b>${up.bot ? "<small>BOT PLAYING</small>" : up.botFor ? "<small>A BOT PLAYS FOR THEM</small>" : `<small>${g.phase === "aim" ? "SWING YOUR PHONE" : "IN FLIGHT"}</small>`}</div><div class="gstat"><span><small>CLUB</small><b>${CLUBS[up.club].name}</b></span><span><small>TO PIN</small><b>${m(d)} m</b></span><span><small>LIE</small><b>${SURF[up.lie].name}</b></span>${sl ? `<span><small>SLOPE</small><b>${sl.html}</b></span>` : ""}</div>`,
      );
    }
    // After each shot: the numbers.
    const s = g.shot;
    const showRead = !!s && (g.phase === "result" || (g.phase === "flight" && false));
    $("readout").classList.toggle("hidden", !showRead);
    if (s && showRead) put("readout", `<span class="who">${esc(s.name)}</span>${shotLine(s)}${s.penalty ? `<span class="foul">+${s.penalty} PENALTY</span>` : ""}`);
    // Practice: the last few shots' numbers.
    const showLog = g.mode !== "course" && playing && practiceLog.length > 0;
    $("practice").classList.toggle("hidden", !showLog);
    if (showLog)
      put(
        "practice",
        `<table><thead><tr><th>${g.mode === "range" ? "Last shots" : "Last putts"}</th>${g.mode === "range" ? "<th>Club</th><th>Power</th><th>Carry</th><th>Total</th><th>Curve</th>" : "<th>Strength</th><th>Rolled</th><th>Left</th>"}</tr></thead><tbody>${practiceLog
          .map((q) =>
            g.mode === "range"
              ? `<tr><th>${esc(q.name)}</th><td>${CLUBS[q.club].name}</td><td>${Math.round(q.power * 100)}%</td><td>${Math.round(q.carry)} m</td><td>${Math.round(q.total)} m</td><td>${q.shape} ${m(Math.abs(q.curve))} m</td></tr>`
              : `<tr><th>${esc(q.name)}</th><td>${m(q.power)} m</td><td>${m(q.total)} m</td><td>${q.callout === "IN THE HOLE" ? "IN ✓" : m(q.left) + " m"}</td></tr>`,
          )
          .join("")}</tbody></table>`,
      );
    // Waiting for a missing golfer: after a while the host may let a bot play the hole.
    const waited = g.waitSince ? (Date.now() - g.waitSince) / 1000 : 0;
    const waitShown = !!host && !!g.waitSince && waited >= WAIT_LIMIT && g.phase === "aim";
    $("waitBtns").classList.toggle("hidden", !waitShown);
    if (waitShown && !waitOpened && !document.body.classList.contains("panel-open")) {
      waitOpened = true;
      document.body.classList.add("panel-open");
    } else if (!waitShown && waitOpened) {
      waitOpened = false;
      document.body.classList.remove("panel-open");
    }
    scene.panelOpen = !playing || document.body.classList.contains("panel-open");
    let message = g.message;
    if (g.phase === "lobby" && humans.length) {
      const setting = humans.filter((p) => !p.ready || !p.connected).map((p) => p.name);
      message = setting.length ? `Waiting for ${setting.join(" & ")} to set up their phone` : `Everyone's ready · ${host ? "press Tee off" : "the host starts the round"}`;
    }
    put("message", esc(message));
    $("gameover").classList.toggle("hidden", g.phase !== "over");
    if (g.phase === "over") {
      const win = g.players.filter((p) => g.winners.includes(p.id));
      put("goTitle", esc(win.map((p) => p.name).join(" & ")) + (win.length > 1 ? " tie!" : " wins!"));
      put("goCard", cardHtml(g));
      $("again").classList.toggle("hidden", !host);
      $("changeGame").classList.toggle("hidden", !host);
    }
  }
  void leave;
}

// ——————————————————————————— PHONE ———————————————————————————
function phone() {
  app.innerHTML = `<div class="phone bphone gphone"><header class="phead"><div class="logo"><b>Sport</b>le</div><span class="pstat"><span>CLUB</span>·<i class="dot" id="pDot"></i><span id="connection">NOT CONNECTED</span></span></header>
<div id="join" class="card"><div class="ruler" aria-hidden="true"></div><h1>A golf club.<br>In your hands.</h1><p>Hold your phone like a club grip and swing it. The ball flies on the TV.</p><div class="number">01 / STEP UP TO THE TEE</div><label for="code">Room code</label><input id="code" maxlength="6" autocomplete="off" placeholder="ABC123"><label for="nickname">Your name</label><input id="nickname" maxlength="20" placeholder="Golfer"><label for="outfit">Outfit</label><select id="outfit">${OUTFITS.map((o) => `<option value="${o.id}">${o.name}</option>`).join("")}</select><label for="ballColor">Ball colour</label><select id="ballColor">${PADDLES.map((g, i) => `<option value="${i}">${i ? g.name : "Classic white"}</option>`).join("")}</select><button class="full" id="connect">Join the round</button></div>
<div id="controls" class="hidden">
<section id="setup" class="setup"><div class="stephead"><span class="stepno"><b id="stepNo">01</b> / 04</span><span class="dashes" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="steptag" id="stepTag">MOTION</span></div><div class="eyebrow hidden" id="welcomeBack">WELCOME BACK · YOUR SWING IS SAVED</div><h2 class="big" id="stepTitle">Turn on motion.</h2><p class="lead" id="stepText"></p>
<div class="bhands hidden" id="handPick"><button class="choice" data-hand="right"><b>RIGHT</b><small>right-handed golfer</small></button><button class="choice" data-hand="left"><b>LEFT</b><small>left-handed golfer</small></button></div>
<div class="gauge hidden" id="gauge"><div class="gtop"><span>SWING SPEED</span><b id="gValue">0.0</b><small>rad/s</small></div><div class="gstatus"><span class="gdashes" id="gDashes"><i></i><i></i></span><span id="gText">WAITING FOR A SWING</span></div><div class="gsegs" id="gSegs"></div><p class="ghint">Hold SWING, take the club back, swing through. A normal, full swing.</p></div>
<button class="hold" id="hold"><span class="htop"><b id="holdLabel">TAP TO START</b><small id="holdHint">TURNS ON MOTION</small></span><span class="segs" id="holdSegs"></span></button>
<button class="linkbig hidden" id="skipSwings">Skip: use a standard swing</button><div class="savedcard hidden" id="savedCard"><span class="savedtick">✓</span><b>Saved on this phone</b><small>Next time: address the ball and you're in.</small></div></section>
<div id="ingame" class="card hidden"><div class="number" id="igNum">YOU’RE IN</div><h2 id="igTitle">Ready ✓</h2><p class="status" id="igStatus">The TV starts the round.</p>
<div class="ginfo hidden" id="info"><div class="gdist"><small>TO THE PIN</small><b id="dist">—</b></div><div id="windBox"></div><div class="glie" id="lie"></div></div>
<div class="gclubs hidden" id="clubs" role="radiogroup" aria-label="Club">${CLUB_IDS.map((c, i) => `<button data-club="${i}" role="radio"><b>${CLUBS[c].name}</b><small>${c === "putter" ? "green" : "~" + CLUBS[c].full + " m"}</small></button>`).join("")}</div>
<div class="gaim hidden" id="aim"><button class="gaimbtn" id="aimL" aria-label="Aim left">◀</button><div class="gaimpad" id="aimPad" aria-label="Drag to aim"><i id="aimKnob"></i><span id="aimText">AIM 0°</span></div><button class="gaimbtn" id="aimR" aria-label="Aim right">▶</button></div>
<div class="gmeter hidden" id="meter"><div class="gbar"><i id="meterFill"></i><em></em></div><div class="glabels"><span id="meterStage">ADDRESS</span><span id="meterPct"></span></div></div>
<button class="bowlbtn gswing hidden" id="swingBtn"><b id="swingLabel">HOLD TO SWING</b><small id="swingHint">Hold · club back · swing through</small></button>
<div class="gresult hidden" id="result"></div>
<p class="savednote">✓ Your swing is saved on this phone</p><button class="full secondary" id="phonePause">Pause</button><details class="more"><summary>Settings</summary><button class="link" id="readdress">Address the ball again</button><button class="link" id="redo">Take my practice swings again</button></details></div></div><div id="error" role="alert"></div><div class="gflash" id="flash"></div></div>`;
  document.body.classList.add("controller");
  const PROFILE = "sportle-golf";
  type Saved = { hand: "left" | "right"; normal: number };
  const saved = (): Saved | null => {
    try {
      const p = JSON.parse(localStorage.getItem(PROFILE) || "null");
      return p && (p.hand === "left" || p.hand === "right") && Number.isFinite(p.normal) ? p : null;
    } catch {
      return null;
    }
  };
  {
    const o = $<HTMLSelectElement>("outfit"),
      c = $<HTMLSelectElement>("ballColor");
    const so = localStorage.getItem("pov-outfit");
    if (OUTFITS.some((x) => x.id === so)) o.value = so!;
    c.value = String(cleanGear(JSON.parse(localStorage.getItem("golf-gear") || "{}")).paddle);
    o.onchange = () => localStorage.setItem("pov-outfit", o.value);
    c.onchange = () => localStorage.setItem("golf-gear", JSON.stringify({ paddle: Number(c.value) }));
    $<HTMLInputElement>("code").value = params.get("room") || "";
    const name = localStorage.getItem("golf-name");
    if (name) $<HTMLInputElement>("nickname").value = name;
  }
  const filter = new MotionFilter();
  const reader = new ClubReader();
  let enabled = false,
    enabledAt = 0,
    orientationAt = 0,
    motionAt = 0,
    seq = 0,
    playerId = "",
    inflight = 0,
    swingId = 0,
    repeats = 0,
    gaugeRad = 0,
    ready = false,
    redo = false,
    wake: any = null;
  let hand: "left" | "right" = saved()?.hand ?? "right";
  let sent: (GolfSwing & { club: ClubId; ck: number; pt: number }) | null = null;
  let state: Golf | null = null;
  let club: ClubId = "driver",
    aim = 0,
    ck = -1;
  let orient = { alpha: 0, beta: 0, gamma: 0 };
  let holding = false;
  type Step = "motion" | "hand" | "address" | "practice" | "done";
  let stepNow: Step = "motion";
  const peaks: number[] = [];
  const sensorLive = () => enabled && performance.now() - orientationAt < 1200 && performance.now() - motionAt < 1200;
  const STEPS: Step[] = ["motion", "hand", "address", "practice"];
  const showStep = (s: Step) => {
    stepNow = s;
    const k = Math.min(3, STEPS.indexOf(s === "done" ? "practice" : s));
    $("stepNo").textContent = "0" + (k + 1);
    $("stepTag").textContent = { motion: "MOTION", hand: "HAND", address: "ADDRESS", practice: "PRACTICE SWINGS", done: "SAVED" }[s];
    document.querySelectorAll(".stephead .dashes i").forEach((d, i) => (d.className = i <= k ? "on" : ""));
    $("welcomeBack").classList.toggle("hidden", !(s === "address" && saved() && !redo));
    $("stepTitle").textContent = { motion: "Turn on motion.", hand: "Which hand?", address: "Address the ball.", practice: "Two practice swings.", done: "You're set." }[s];
    $("stepText").textContent =
      s === "motion"
        ? "Tap the button to let this page read your phone's motion."
        : s === "hand"
          ? "Pick how you play golf. Left-handed golfers' shots curve the mirror way."
          : s === "address"
            ? "Hold the phone in both hands like a club grip: screen facing you, top edge pointing down at the ball. Press and hold the button and keep still."
            : s === "practice"
              ? peaks.length === 0
                ? "Swing 1: hold SWING, take the club back, and swing through: your normal, full swing."
                : "Swing 2: the same normal swing again."
              : "";
    $("handPick").classList.toggle("hidden", s !== "hand");
    document.querySelectorAll<HTMLButtonElement>("#handPick button").forEach((b) => b.classList.toggle("on", b.dataset.hand === hand));
    $("hold").classList.toggle("hidden", s !== "motion" && s !== "address");
    $("holdLabel").textContent = s === "motion" ? "TAP TO START" : "HOLD TO ADDRESS";
    $("holdHint").textContent = s === "motion" ? "TURNS ON MOTION" : "TOP OF THE PHONE DOWN · STILL";
    $("gauge").classList.toggle("hidden", s !== "practice");
    $("skipSwings").classList.toggle("hidden", s !== "practice");
    $("savedCard").classList.toggle("hidden", s !== "done");
    // The real SWING button is used for the practice swings too.
    if (s === "practice") {
      $("gauge").after($("swingBtn"));
      $("swingBtn").classList.remove("hidden");
    }
    document.querySelectorAll("#gDashes i").forEach((d, i) => (d.className = i < peaks.length ? "done" : ""));
  };
  const segs = (el: HTMLElement, n: number) => {
    if (el.children.length !== n) el.innerHTML = "<i></i>".repeat(n);
  };
  segs($("holdSegs"), 20);
  segs($("gSegs"), 20);
  const goReady = async () => {
    showStep("done");
    ready = true;
    redo = false;
    $("result").before($("swingBtn"));
    for (let i = 0; i < 20; i++) {
      try {
        await net.api("ready", { ready: true });
        break;
      } catch {
        await new Promise((ok) => setTimeout(ok, 500));
      }
    }
    await new Promise((ok) => setTimeout(ok, 1000));
    $("setup").classList.add("hidden");
    $("ingame").classList.remove("hidden");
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
    if (!holding || !reader.armed) return;
    const out = reader.feed({ t: motionAt, ...orient, ra: r.alpha, rb: r.beta, rg: r.gamma });
    if (out) swung(out);
  }
  const myTurn = () => {
    const up = state?.players[state.turn];
    return !!state && up?.id === playerId && state.phase === "aim" && !up.botFor && !state.paused;
  };
  let flashUntil = 0;
  const say = (msg: string) => {
    put("igStatus", esc(msg));
    flashUntil = performance.now() + 1800;
  };
  /** Contact: a buzz on Android; iPhone has no web vibration, so the screen flashes instead. */
  const contact = () => {
    if (navigator.vibrate) navigator.vibrate(60);
    const f = $("flash");
    f.classList.remove("on");
    void f.offsetWidth;
    f.classList.add("on");
  };
  function swung(out: GolfSwing) {
    holding = false;
    $("swingBtn").classList.remove("held");
    if (stepNow === "practice") return practiceSwing(out);
    if (!myTurn()) return say("Not your shot yet");
    if (club !== "putter" && out.power < 0.22) return say("Too gentle to hit · swing through the ball");
    sent = { ...out, club, ck, pt: Date.now() + net.offset };
    swingId++;
    repeats = 3;
    contact();
    showMeter(out.peak, "STRIKE");
    put(
      "result",
      club === "putter"
        ? `<b>Putt: ${m(out.putt)} m</b><small>stroke strength on a flat green</small>`
        : `<b>${Math.round(Math.min(out.power, OVERSWING) * 100)}%${out.power > 1.02 ? " · OVERSWING" : ""}</b><small>${pathWords(out)}</small>`,
    );
    $("result").classList.remove("hidden");
  }
  const pathWords = (o: GolfSwing) => {
    const p = Math.abs(o.path) < 0.2 ? "straight path" : o.path > 0 ? "in-to-out path (draw)" : "out-to-in path (fade)";
    const f = Math.abs(o.face) < 0.2 ? "square face" : o.face > 0 ? "open face (slice)" : "closed face (hook)";
    return `${p} · ${f} · tempo ${o.tempo.toFixed(1)} s`;
  };
  const practiceSwing = (out: GolfSwing) => {
    if (out.peak < 4) {
      $("gText").textContent = "A LITTLE HARDER · A NORMAL, FULL SWING";
      return;
    }
    peaks.push(out.peak);
    navigator.vibrate?.(30);
    const lit = Math.round((Math.min(24, out.peak) / 24) * 20);
    $("gSegs").querySelectorAll("i").forEach((x, i) => x.classList.toggle("on", i < lit));
    $("gText").textContent = `SWING ${peaks.length} OF 2 ✓ · ${out.peak.toFixed(1)} RAD/S`;
    if (peaks.length < 2) return showStep("practice");
    const res = learnNormal(peaks);
    if (!res.ok) {
      peaks.length = 0;
      showStep("practice");
      $("gText").textContent = res.reason.toUpperCase();
      return;
    }
    reader.normal = res.normal;
    localStorage.setItem(PROFILE, JSON.stringify({ hand, normal: res.normal }));
    setTimeout(goReady, 600);
  };
  // ——— SWING: hold with the phone at address, swing, the shot is read at the strike ———
  const btn = $("swingBtn");
  const showMeter = (rad: number, stage: string) => {
    const k = Math.min(OVERSWING, rad / reader.normal);
    $("meterFill").style.width = ((k / OVERSWING) * 100).toFixed(1) + "%";
    $("meterFill").classList.toggle("over", k > 1.02);
    $("meterStage").textContent = stage;
    $("meterPct").textContent = reader.putting ? m(rad * 3.2) + " m" : Math.round(k * 100) + "%";
  };
  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    if (stepNow !== "practice" && !myTurn()) return say("Not your shot yet");
    if (!sensorLive()) return say("Waiting for motion sensors…");
    reader.hand = hand === "left" ? -1 : 1;
    reader.putting = stepNow !== "practice" && club === "putter";
    if (!atAddress(orient.alpha, orient.beta, orient.gamma) || !reader.address(orient.alpha, orient.beta, orient.gamma)) {
      if (stepNow === "practice") $("gText").textContent = "POINT THE TOP OF THE PHONE DOWN AT THE BALL";
      return say("Address the ball: top of the phone pointing down");
    }
    try {
      btn.setPointerCapture(e.pointerId);
    } catch {}
    holding = true;
    btn.classList.add("held");
    navigator.vibrate?.(15);
    $("swingLabel").textContent = reader.putting ? "STROKE IT…" : "SWING…";
    $("swingHint").textContent = reader.putting ? "Small, smooth pendulum" : "Club back, then through the ball";
    $("result").classList.add("hidden");
  });
  const letGo = () => {
    if (holding) {
      holding = false;
      reader.cancel();
      if (stepNow === "practice") $("gText").textContent = "KEEP HOLDING SWING UNTIL YOU'VE SWUNG THROUGH";
      else say("Keep holding SWING until you've swung through");
    }
    btn.classList.remove("held");
    $("swingLabel").textContent = club === "putter" ? "HOLD TO PUTT" : "HOLD TO SWING";
    $("swingHint").textContent = club === "putter" ? "Hold · small pendulum stroke" : "Hold · club back · swing through";
  };
  btn.addEventListener("pointerup", letGo);
  btn.addEventListener("pointercancel", letGo);
  btn.addEventListener("contextmenu", (e) => e.preventDefault());
  // ——— Setup ———
  const enable = async () => {
    try {
      if (!window.isSecureContext) throw Error("Motion controls need HTTPS. Open the link from the TV's QR code.");
      const D = DeviceMotionEvent as any,
        O = DeviceOrientationEvent as any;
      const asks = [];
      if (typeof D.requestPermission === "function") asks.push(D.requestPermission());
      if (typeof O.requestPermission === "function") asks.push(O.requestPermission());
      const res = await Promise.all(asks);
      if (res.some((v) => v !== "granted")) throw Error("Motion permission denied. Allow Motion & Orientation in browser settings, then reload.");
      if (!enabled) {
        addEventListener("deviceorientation", orientation);
        addEventListener("devicemotion", motion);
      }
      enabled = true;
      enabledAt = performance.now();
      if ("wakeLock" in navigator) wake = await (navigator as any).wakeLock.request("screen").catch(() => null);
      const sv = saved();
      showStep(sv && !redo ? "address" : "hand");
    } catch (e) {
      error(e);
    }
  };
  $("hold").addEventListener("click", () => {
    if (!enabled) enable();
  });
  document.querySelectorAll<HTMLButtonElement>("#handPick button").forEach(
    (b) =>
      (b.onclick = () => {
        hand = b.dataset.hand === "left" ? "left" : "right";
        net.api("golf/hand", { hand }).catch(() => {});
        showStep("address");
      }),
  );
  let holdStart = 0,
    holdTimer: number | undefined;
  const holdReset = (hint = "TOP OF THE PHONE DOWN · STILL") => {
    clearInterval(holdTimer);
    holdStart = 0;
    $("holdSegs").querySelectorAll("i").forEach((x) => x.classList.remove("on"));
    $("holdHint").textContent = hint;
  };
  $("hold").addEventListener("pointerdown", (e) => {
    if (!enabled || stepNow !== "address") return;
    e.preventDefault();
    if (!sensorLive()) return holdReset("WAITING FOR SENSORS");
    holdStart = performance.now();
    clearInterval(holdTimer);
    holdTimer = window.setInterval(() => {
      const ok = atAddress(orient.alpha, orient.beta, orient.gamma),
        still = filter.rad < 0.9;
      if (!ok || !still) holdStart = Math.min(performance.now(), holdStart + 80);
      $("holdHint").textContent = !ok ? "POINT THE TOP DOWN AT THE BALL" : !still ? "HOLD STILL…" : "ADDRESSING…";
      const k = Math.min(1, (performance.now() - holdStart) / 900);
      $("holdSegs").querySelectorAll("i").forEach((x, i) => x.classList.toggle("on", i < Math.round(k * 20)));
      if (k < 1) return;
      holdReset("SET ✓");
      filter.calibrated = true;
      navigator.vibrate?.(40);
      const sv = saved();
      if (sv && !redo) {
        reader.normal = sv.normal;
        hand = sv.hand;
        net.api("golf/hand", { hand }).catch(() => {});
        goReady();
      } else {
        peaks.length = 0;
        showStep("practice");
      }
    }, 40);
  });
  for (const ev of ["pointerup", "pointercancel", "pointerleave"])
    $("hold").addEventListener(ev, () => {
      if (holdStart) holdReset();
    });
  $("skipSwings").onclick = () => {
    reader.normal = 13;
    localStorage.setItem(PROFILE, JSON.stringify({ hand, normal: reader.normal }));
    goReady();
  };
  $("readdress").onclick = () => {
    ready = false;
    $("ingame").classList.add("hidden");
    $("setup").classList.remove("hidden");
    $("swingBtn").classList.add("hidden");
    showStep("address");
  };
  $("redo").onclick = () => {
    redo = true;
    $("readdress").click();
  };
  $("phonePause").onclick = () => net.api(state?.paused ? "resume" : "pause", {}).catch(error);
  // ——— Club and aim ———
  const setClub = (c: ClubId) => {
    club = c;
    document.querySelectorAll<HTMLButtonElement>("#clubs button").forEach((b) => {
      b.classList.toggle("on", CLUB_IDS[Number(b.dataset.club)] === c);
      b.setAttribute("aria-checked", String(CLUB_IDS[Number(b.dataset.club)] === c));
    });
    letGo();
  };
  document.querySelectorAll<HTMLButtonElement>("#clubs button").forEach((b) => (b.onclick = () => setClub(CLUB_IDS[Number(b.dataset.club)])));
  const aimMax = () => (club === "putter" ? 30 : 75);
  const setAim = (v: number) => {
    aim = Math.max(-aimMax(), Math.min(aimMax(), Math.round(v * 2) / 2));
    $("aimKnob").style.left = (50 + (aim / aimMax()) * 46).toFixed(1) + "%";
    $("aimText").textContent = `AIM ${aim > 0 ? aim + "° →" : aim < 0 ? "← " + -aim + "°" : "0°"}`;
  };
  let nudge = 0,
    nudgeTimer = 0;
  for (const [id, dir] of [
    ["aimL", -1],
    ["aimR", 1],
  ] as const) {
    $(id).addEventListener("pointerdown", (e) => {
      e.preventDefault();
      nudge = dir;
      setAim(aim + dir * (club === "putter" ? 0.5 : 1));
      clearInterval(nudgeTimer);
      let n = 0;
      nudgeTimer = window.setInterval(() => setAim(aim + nudge * (club === "putter" ? 0.5 : ++n > 8 ? 2 : 1)), 110);
    });
    for (const ev of ["pointerup", "pointercancel", "pointerleave"]) $(id).addEventListener(ev, () => clearInterval(nudgeTimer));
  }
  const pad = $("aimPad");
  const padAim = (x: number) => {
    const r = pad.getBoundingClientRect();
    setAim((((x - r.left) / r.width) * 2 - 1) * aimMax());
  };
  pad.addEventListener("pointerdown", (e) => {
    pad.setPointerCapture(e.pointerId);
    padAim(e.clientX);
  });
  pad.addEventListener("pointermove", (e) => {
    if (pad.hasPointerCapture(e.pointerId)) padAim(e.clientX);
  });
  pad.addEventListener("dblclick", () => setAim(0));
  // ——— Joining ———
  async function claim(credential?: string) {
    const room = (params.get("room") || $<HTMLInputElement>("code").value).trim().toUpperCase();
    if (!/^[A-F0-9]{6}$/.test(room)) throw Error("Enter the six-character room code from the TV.");
    net.room = room;
    const name = ($<HTMLInputElement>("nickname")?.value || localStorage.getItem("golf-name") || "Golfer").trim();
    const r = await net.api("join", {
      name,
      hand,
      outfit: localStorage.getItem("pov-outfit") || "classic",
      gear: cleanGear(JSON.parse(localStorage.getItem("golf-gear") || "{}")),
      pair: hash.get("pair") || undefined,
      credential,
    });
    localStorage.setItem("golf-controller-" + room, r.credential);
    if (!credential) {
      localStorage.setItem("golf-name", name);
      // A fresh page after typing (no iOS "Undo Typing" when the phone is swung).
      // (Tests keep their hooks: a different query, so this is a real page load, not a hash change.)
      location.replace("/golf/phone?room=" + room + (location.hash.includes("test") ? "&test=1#test" : ""));
      return;
    }
    net.credential = r.credential;
    playerId = r.player.id;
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
    const savedCred = localStorage.getItem("golf-controller-" + room);
    if (/^[A-F0-9]{6}$/.test(room) && savedCred) {
      $("join").replaceChildren();
      claim(savedCred).catch(() => {
        localStorage.removeItem("golf-controller-" + room);
        location.replace("/golf/phone?room=" + room);
      });
    }
  }
  net.onStatus = (s) => {
    put("connection", esc(s.toUpperCase()));
    $("pDot").className = "dot" + (s === "Connected" ? " live" : " wait");
  };
  net.onGone = (reason) => error(reason + ". Scan the QR on the TV again.");
  let wasUp = false,
    shownShot = -1;
  function phoneState(g: Golf) {
    state = g;
    const me = g.players.find((p) => p.id === playerId);
    if (!me) return;
    const up = g.players[g.turn];
    const playing = g.phase !== "lobby" && g.phase !== "over";
    const mine = myTurn();
    // A new shot of mine: take the server's suggested club and aim straight at the pin.
    if (mine && ck !== g.shots) {
      ck = g.shots;
      setClub(me.club);
      setAim(0);
      $("result").classList.add("hidden");
    }
    if (mine && !wasUp) navigator.vibrate?.([60, 40, 60]);
    wasUp = mine;
    document.body.classList.toggle("myturn", mine);
    const show = ready && (mine || (up?.id === playerId && playing));
    $("info").classList.toggle("hidden", !(ready && playing && g.phase !== "holeover" && g.phase !== "flyover"));
    $("clubs").classList.toggle("hidden", !(ready && mine));
    $("aim").classList.toggle("hidden", !(ready && mine));
    $("meter").classList.toggle("hidden", !(ready && mine));
    $("swingBtn").classList.toggle("hidden", !(ready && mine) && stepNow !== "practice");
    if (!mine && holding && stepNow !== "practice") letGo();
    const where = me.holed || me.picked ? me : me;
    const d = distOf(g, where);
    put("dist", g.mode === "putting" || me.lie === "green" ? `${d.toFixed(1)} m` : `${Math.round(d)} m`);
    put("windBox", windHtml(g, where));
    const sl = me.lie === "green" ? slopeText(g, me) : null;
    put("lie", `<small>LIE</small><b>${SURF[me.lie].name}</b>${sl ? `<span class="gslope"><svg viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(${sl.ang.toFixed(0)}deg)"><path d="M12 3 L18 12 H14 V21 H10 V12 H6 Z"/></svg>${sl.html}</span>` : ""}`);
    // Suggested club gets a dot.
    const sug = suggestClub(d, me.lie, me.lie === "tee");
    document.querySelectorAll<HTMLButtonElement>("#clubs button").forEach((b) => b.classList.toggle("sug", CLUB_IDS[Number(b.dataset.club)] === sug));
    // The result of my last shot.
    const s = g.shot;
    if (s && s.by === playerId && g.phase === "result" && s.at !== shownShot) {
      shownShot = s.at;
      put("result", `<div class="gnums">${shotLine(s)}</div>${s.callout ? `<b class="gcallout">${SHOT_WORDS[s.callout] ?? s.callout}</b>` : ""}${s.extra ? `<small>${esc(s.extra)}</small>` : ""}`);
      $("result").classList.remove("hidden");
    }
    const P = pars(g);
    const t = totals(me.card, P);
    const score = g.mode === "course" ? (t.played ? `Total ${t.strokes} (${toParText(t.toPar)})` : "") : `${me.shots} shots`;
    let num = "YOU’RE IN",
      title = "Ready ✓",
      status = "The TV starts the round.";
    const h = holeOf(g);
    if (g.phase === "lobby") {
      const n = g.players.findIndex((p) => p.id === playerId) + 1;
      status = `You're golfer ${n}. The TV starts the round.`;
    } else if (g.phase === "over") {
      num = "FINAL";
      title = g.winners.includes(playerId) ? "You win! 🏆" : "Round over";
      status = score;
    } else if (g.phase === "flyover" || g.phase === "holeover") {
      num = g.phase === "flyover" ? `HOLE ${g.hole + 1}` : "SCORECARD";
      title = g.phase === "flyover" ? `Par ${h.par} · ${h.name}` : me.card[g.hole] != null ? `${me.card[g.hole]} on hole ${g.hole + 1}` : "Hole done";
      status = score;
    } else if (mine) {
      num = "YOUR SHOT";
      title = g.mode === "course" ? `Hole ${g.hole + 1} · Stroke ${me.strokes + 1}` : g.mode === "range" ? "Driving range" : "Putting green";
      status = club === "putter" ? "Pick your line, hold SWING, then a smooth pendulum stroke." : "Aim, pick a club, hold SWING and swing through.";
    } else if (up?.id === playerId) {
      num = "YOUR BALL";
      title = g.phase === "flight" ? "In flight…" : s ? `${m(s.total)} m` : "…";
      status = score;
    } else if (me.holed || me.picked) {
      num = g.mode === "course" ? "HOLED OUT" : "WAIT";
      title = me.card[g.hole] != null ? `${me.card[g.hole]} on this hole` : "Waiting";
      status = `Up now: ${up?.name ?? "—"}. ${score}`;
    } else {
      num = "WAIT";
      title = up ? `${up.name} is up` : "Waiting";
      status = `Furthest from the hole plays next. ${score}`;
    }
    if (g.paused) status = "Paused. " + status;
    put("igNum", esc(num));
    put("igTitle", esc(title));
    if (performance.now() > flashUntil) put("igStatus", esc(status));
    $("phonePause").textContent = g.paused ? "Resume" : "Pause";
    $("phonePause").classList.toggle("hidden", !playing);
    void show;
  }
  net.onState = (s) => {
    if (s.game === "golf") phoneState(s.state as Golf);
  };
  setInterval(() => {
    if (stepNow === "practice") put("gValue", gaugeRad.toFixed(1));
    if (holding) showMeter(reader.live.rad, reader.live.stage === "back" ? "BACKSWING" : reader.live.stage === "down" ? "DOWNSWING" : "ADDRESS");
    if (enabled && !sensorLive() && performance.now() - enabledAt > 5000) error("No live sensor data. Check the browser's motion permission, or use another phone.");
  }, 60);
  // ~30 Hz input: aim and club; a swing rides in three packets (applied once).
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
      strength: swing && sent ? Math.min(1, sent.power) : 0,
      direction: 0,
      swing: swing && live,
      swingId,
      sensors: live,
      calibrated: filter.calibrated && live,
      aim,
      club: CLUB_IDS.indexOf(swing && sent ? sent.club : club),
      // The shot this aim/club/swing is for (none known yet: a number no shot will have).
      ck: swing && sent ? sent.ck : ck < 0 ? 2 ** 31 : ck,
    };
    if (swing && sent) Object.assign(input, { gp: sent.power, gpath: sent.path, gface: sent.face, gputt: Math.min(40, sent.putt), gtempo: Math.min(10, sent.tempo), pt: sent.pt });
    try {
      await net.api("input", input);
    } catch {
      put("connection", "RECONNECTING");
    } finally {
      inflight--;
    }
  }, 33);
  setInterval(() => {
    if (net.credential) net.clock().catch(() => {});
  }, 5000);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      reader.cancel();
      holding = false;
      btn.classList.remove("held");
      net.api("background", {}).catch(() => {});
      wake?.release?.();
      wake = null;
    } else if (net.credential) {
      net.kick();
      if ("wakeLock" in navigator && enabled) (navigator as any).wakeLock.request("screen").then((w: any) => (wake = w)).catch(() => {});
    }
  });
  if (location.hash.includes("test"))
    (window as any).__golfPhone = {
      filter,
      reader,
      get state() {
        return state;
      },
      get step() {
        return stepNow;
      },
      get practice() {
        return peaks.length;
      },
      get club() {
        return club;
      },
      get aim() {
        return aim;
      },
      setAim,
      setClub,
      /** Tests: send a swing even when this phone isn't up (the server must ignore it). */
      inject(out: GolfSwing) {
        sent = { ...out, club, ck: state ? state.shots : 0, pt: Date.now() + net.offset };
        swingId++;
        repeats = 3;
      },
    };
}

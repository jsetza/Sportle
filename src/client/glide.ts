import {dailyStorageKey} from "./net.ts";
/**
 * Sportle Sky Glide: the TV page (/glide) and the phone yoke (/glide/phone). Same transport as the
 * other games (authenticated HTTP input + SSE snapshots, reconnect), same pairing QR and the same
 * phone setup style. Flight, rings, checkpoints, crashes and placings all run on the server; the
 * phone sends bank and pitch ~40 times a second and button presses with ids the server applies once.
 */
import { getAccount } from "./account.ts"; // adds Sign in to the top bar and the phone join card
import { Connection } from "./net.ts";
import { BOT_LEVELS, CHALLENGE_TIME, CHECKS, COURSES, MODES, WINGS, WING_NAMES, course, ordinal } from "../shared/glide.ts";
import type { Flyer, Glide, GlideMode } from "../shared/glide.ts";
import { DEFAULT_YOKE, YokeGestures, YokeReader, learnYoke, upOf } from "../shared/glideyoke.ts";
import type { Sensitivity, Vec3, YokeProfile } from "../shared/glideyoke.ts";
import { OUTFITS, cleanGear } from "../shared/types.ts";
import type { Input } from "../shared/types.ts";
import { wrap } from "../shared/motion.ts";
import { GlideScene, GLIDE_VIEW_LABELS } from "./glidescene.ts";
import { QUALITY_LABELS } from "./renderer.ts";
import type { QualityPref } from "./renderer.ts";
import type { GlideView } from "./glidescene.ts";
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
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const net = new Connection();
const params = new URLSearchParams(location.search),
  hash = new URLSearchParams(location.hash.slice(1));
function error(e: unknown) {
  const el = document.getElementById("error");
  if (el) el.textContent = e instanceof Error ? e.message : String(e);
}
const rgb = (c: readonly number[]) => `rgb(${c.map((v) => Math.round(v * 255)).join(",")})`;
const wing = (f: Pick<Flyer, "color">) => WINGS[f.color] ?? WINGS[0];
/** A colour dot (SVG, since the page's CSP allows no inline style attributes). */
const dot = (c: readonly number[]) => `<svg class="kdot" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="5" fill="${rgb(c)}"/></svg>`;
const time = (s: number) => (s >= 60 ? Math.floor(s / 60) + ":" + (s % 60).toFixed(2).padStart(5, "0") : s.toFixed(2));
const C = CHECKS.length;
/** Boost charges as pips (max 3). */
const pips = (n: number) => `<span class="gpips" aria-label="${n} boosts">${[0, 1, 2].map((i) => `<i class="${i < n ? "on" : ""}"></i>`).join("")}</span>`;
/** Checkpoint progress in this lap, e.g. "CP 2/4". */
const cpOf = (g: Glide, f: Flyer) => (f.cps <= 0 ? 0 : ((f.cps - 1) % C) + 1);
/** Arrow toward the next checkpoint, in the glider's own frame (up = straight ahead). */
function arrowTo(g: Glide, f: Flyer) {
  const c = course(g.course);
  const ck = c.checks[f.cps % C];
  const dx = ck.x - f.x,
    dz = ck.z - f.z;
  const fwd = dx * Math.cos(f.h) + dz * Math.sin(f.h),
    right = -dx * Math.sin(f.h) + dz * Math.cos(f.h);
  const deg = (Math.atan2(right, fwd) * 180) / Math.PI;
  return `<svg viewBox="-30 -30 60 60" aria-hidden="true"><g transform="rotate(${deg.toFixed(0)})"><path d="M0 -26 L18 4 H7 V24 H-7 V4 H-18 Z" fill="#ff8a1f" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></g></svg>`;
}

/** Minimap: the racing line, checkpoints and every glider. */
function minimap(g: Glide, mine: string[]) {
  const c = course(g.course);
  const t = c.line;
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (let i = 0; i < t.n; i++) {
    x0 = Math.min(x0, t.x[i]);
    x1 = Math.max(x1, t.x[i]);
    z0 = Math.min(z0, t.z[i]);
    z1 = Math.max(z1, t.z[i]);
  }
  const W = 200,
    H = 160,
    sc = Math.min((W - 20) / (x1 - x0), (H - 20) / (z1 - z0));
  const X = (x: number) => (10 + (x - x0) * sc).toFixed(1),
    Y = (z: number) => (10 + (z - z0) * sc).toFixed(1);
  let d = "";
  for (let i = 0; i < t.n; i += 3) d += (i ? "L" : "M") + X(t.x[i]) + " " + Y(t.z[i]);
  const next = new Set(g.flyers.filter((f) => mine.includes(f.id)).map((f) => f.cps % C));
  const cps = c.checks.map((k, i) => `<rect x="${(+X(k.x) - 4).toFixed(1)}" y="${(+Y(k.z) - 4).toFixed(1)}" width="8" height="8" fill="${next.has(i) ? "#ff8a1f" : "#fff"}" stroke="#000" stroke-width="1"/>`).join("");
  const dots = g.flyers
    .filter((f) => !f.waiting)
    .sort((a, b) => b.place - a.place)
    .map((f) => `<circle cx="${X(f.x)}" cy="${Y(f.z)}" r="${mine.includes(f.id) ? 6 : 4.2}" fill="${rgb(wing(f))}" stroke="${mine.includes(f.id) ? "#fff" : "#000"}" stroke-width="${mine.includes(f.id) ? 2 : 1}"/>`)
    .join("");
  return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${d}Z" fill="none" stroke="rgba(0,0,0,.55)" stroke-width="9" stroke-linejoin="round"/><path d="${d}Z" fill="none" stroke="rgba(255,255,255,.85)" stroke-width="3" stroke-linejoin="round" stroke-dasharray="2 5"/>${cps}${dots}</svg>`;
}

if (location.pathname === "/glide/phone") phone();
else tv();

// ——————————————————————————— TV ———————————————————————————
function tv() {
  app.innerHTML = `<canvas id="court" aria-label="3D sky course"></canvas>
<header class="topbar"><span></span><nav><a class="link" href="/unlimited" id="allGames">All games</a><button class="link" id="music">Music: Chill pop</button><button class="link" id="view" title="Change camera (V)">View: Chase</button><button class="link" id="layout" title="Split screen or one shared view">Screen: Split</button><button class="link" id="quality" title="Graphics quality (saved in this browser)">Graphics: Auto</button><button class="link" id="settingsOpen">Music &amp; sound</button><button class="link" id="sound">Sound on</button><button class="link" id="howtoOpen">How to fly</button><button class="link" id="fullscreen">Fullscreen</button></nav></header>
<aside class="panel" id="panel">
  <div class="wordmark" aria-label="Sportle"><span><b>SPORT</b>LE</span><i></i></div>
  <p class="tagline">Sky Glide. <b>Your phone is the yoke.</b></p>
  <div id="setup">
    <div class="step" id="stepPlayers">
      <a class="link back" href="/unlimited">← All games</a>
      <h2 class="stephead">Who's flying?</h2>
      <button class="choice" id="goSingle"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg><span><b>Single player</b><small>Race the bots · time trial · Ring Challenge</small></span><i>→</i></button>
      <button class="choice" id="goMulti"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="8" r="3.4"/><circle cx="16.5" cy="8.5" r="3"/><path d="M2 21c1-3.6 3.4-5.4 6-5.4s5 1.8 6 5.4M14 15.8c2.6-.4 5.6 1 7 5.2"/></svg><span><b>Multiplayer</b><small>Up to 8 phones · one QR · split screen up to 4</small></span><i>→</i></button>
    </div>
    <div class="step hidden" id="stepOptions">
      <button class="link back" id="backPlayers">← Single / Multiplayer</button>
      <h2 class="stephead" id="optHead">Single player</h2>
      <div class="difficulty" role="radiogroup" aria-label="Mode"><span>Mode</span>${MODES.map((m, i) => `<input type="radio" name="gmode" id="gm-${m.id}" value="${m.id}" ${i === 0 ? "checked" : ""}><label for="gm-${m.id}">${m.name}</label>`).join("")}</div>
      <div class="difficulty mappick" role="radiogroup" aria-label="Course"><span>Course</span>${COURSES.map((c, i) => `<input type="radio" name="gcourse" id="gc-${c.id}" value="${c.id}" ${i === 0 ? "checked" : ""}><label for="gc-${c.id}">${c.name}</label>`).join("")}</div>
      <p class="fine" id="courseHint"></p>
      <div class="difficulty" role="radiogroup" aria-label="Laps" id="lapsRow"><span>Laps</span>${[1, 2, 3].map((n) => `<input type="radio" name="glaps" id="gl-${n}" value="${n}" ${n === 2 ? "checked" : ""}><label for="gl-${n}">${n}</label>`).join("")}</div>
      <div class="difficulty" role="radiogroup" aria-label="Bots" id="botsRow"><span>Bots</span>${[0, 3, 5, 7].map((n) => `<input type="radio" name="gbots" id="gn-${n}" value="${n}" ${n === 5 ? "checked" : ""}><label for="gn-${n}">${n}</label>`).join("")}</div>
      <div class="difficulty" role="radiogroup" aria-label="Bot level" id="levelRow"><span>Level</span>${BOT_LEVELS.map((b) => `<input type="radio" name="glevel" id="gv-${b.id}" value="${b.id}" ${b.id === "club" ? "checked" : ""}><label for="gv-${b.id}">${b.name}</label>`).join("")}</div>
      <div class="difficulty" role="radiogroup" aria-label="Screen" id="screenRow"><span>Screen</span><input type="radio" name="gscreen" id="gs-split" value="split" checked><label for="gs-split">Split screen</label><input type="radio" name="gscreen" id="gs-shared" value="shared"><label for="gs-shared">One shared view</label></div>
      <button class="cta" id="create">Create flight <span>→</span></button>
      <p class="fine">No app to install. Scan, hold your phone sideways like a yoke, fly. No phone? Add a keyboard flyer in the room.</p>
    </div>
  </div>
  <div id="lobby" class="hidden">
    <div class="eyebrow" id="connection">Connecting</div>
    <div id="pairing" class="pairing"><div class="qrtile"><canvas id="qr" class="qr"></canvas></div><div><small>Room code</small><div class="roomcode" id="roomcode"></div><p class="fine" id="pairHint">Scan with your phone camera.</p><button class="link" id="refreshPair">Refresh pairing link</button></div></div>
    <div class="opts" id="courseOpts"><div class="optrow"><span>Course</span><div class="seg" id="courseSeg">${COURSES.map((c) => `<button data-v="${c.id}">${c.name.split(" ").slice(-1)[0]}</button>`).join("")}</div></div><div class="optrow"><span>Mode</span><div class="seg" id="modeSeg">${MODES.map((m) => `<button data-v="${m.id}">${m.name.replace("Ring ", "")}</button>`).join("")}</div></div><div class="optrow"><span>Laps</span><div class="seg" id="lapSeg">${[1, 2, 3].map((n) => `<button data-v="${n}">${n}</button>`).join("")}</div></div></div>
    <h3 class="bhead">Flyers <small id="lobbyHint"></small></h3>
    <ol id="flyers" class="border"></ol>
    <button class="link" id="addKey">+ Add a keyboard flyer (arrows/WASD · Space = boost · Shift = brake)</button>
    <div class="bcontrols"><button id="start" class="cta">Start <span>→</span></button><div class="row inplay"><button id="pause" class="ghost">Pause</button><button id="resume" class="ghost">Resume</button><button id="toLobby" class="ghost">Change course</button></div></div>
    <button id="leave" class="link">← Leave</button>
  </div>
  <div id="error" role="alert"></div>
</aside>
<button class="paneltab" id="panelToggle" aria-controls="panel">Room</button>
<div class="khud ghud" id="ghud" aria-live="polite"></div>
<div class="kmap hidden" id="gmap"></div>
<div class="kboard hidden" id="gboard"></div>
<div class="kcount hidden" id="gcount" aria-live="assertive"></div>
<div class="message" id="message" aria-live="polite">Pick single player or multiplayer to start.</div>
<div class="gameover kresults hidden" id="results" role="dialog" aria-labelledby="resTitle"><small id="resSmall">RESULTS</small><h2 id="resTitle">Winner</h2><table id="resTable"></table><p class="fine" id="resNote"></p><div class="row"><button class="cta" id="again">Fly again <span>→</span></button><button class="ghost" id="resLobby">Change course</button></div></div>
<dialog id="howto"><h2>How to fly</h2><ol><li><b>Create a flight</b> and scan the QR with each phone (everyone scans the same code, up to 8). Pick a name, an outfit and a wing colour.</li><li><b>Hold the phone sideways</b>, screen toward you, both hands, like a yoke. Set the centre, then bank all the way left and right and tip it forward and back once. Saved on the phone for next time.</li><li><b>Bank</b> by turning the phone like a wheel. <b>Dive</b> by tipping the top edge away from you (you speed up); <b>climb</b> by tipping it toward you (you slow down). Ride the updrafts above glowing vents to climb for free.</li><li><b>Right thumb: BOOST</b> (up to 3 charges; gold rings refill them). <b>Left thumb: BRAKE</b> (hold to flare: slower and a sharper turn).</li><li><b>Rings:</b> gold rings give a little speed and build a streak; blue rings give a big burst; checkpoint rings (orange and white) must be flown in order. Miss one and an arrow points you back.</li><li><b>No phone?</b> Add a keyboard flyer: arrows or WASD (Up = dive, Down = climb), Space = boost, Shift = brake.</li></ol><p class="fine">Phone sensors read how far you turn and tip the phone, not its exact position. The yoke is smoothed a little on the phone and on the server. A gentle nose-up assist near the ground is on by default.</p><button class="cta" id="howtoClose">Got it</button></dialog>`;
  let scene: GlideScene;
  try {
    scene = new GlideScene($<HTMLCanvasElement>("court"));
  } catch (e) {
    error(e);
    return;
  }
  if (location.hash === "#test") (window as any).__glideScene = scene;
  // Graphics quality: Auto (adapts to the frame rate), High, Medium or Low; saved in this browser.
  const qualityLabel = () => {
    const r = scene.gl;
    $("quality").textContent = "Graphics: " + QUALITY_LABELS[r.pref] + (r.pref === "auto" ? " (" + QUALITY_LABELS[r.quality] + ")" : "");
  };
  const askQ = new URLSearchParams(location.search).get("quality") as QualityPref | null;
  if (askQ && askQ in QUALITY_LABELS) scene.gl.setQuality(askQ);
  qualityLabel();
  setInterval(qualityLabel, 2000);
  $("quality").onclick = () => {
    const order: QualityPref[] = ["auto", "high", "medium", "low"];
    scene.gl.setQuality(order[(order.indexOf(scene.gl.pref) + 1) % order.length]);
    qualityLabel();
  };
  if (!scene.gl.webgl2) put("message", "Sky Glide needs WebGL2 · try an up-to-date Chrome, Safari, Edge or Firefox");
  let cur: Glide | null = null;
  let host = false,
    pair = "",
    publicOrigin: string | null = null;
  const displayId = "host";
  let players: "single" | "multi" = "single";
  const step = (id: string) => document.querySelectorAll(".step").forEach((el) => el.classList.toggle("hidden", el.id !== id));
  const pick = (name: string, fallback: string) => document.querySelector<HTMLInputElement>(`input[name=${name}]:checked`)?.value || fallback;
  const syncOptions = () => {
    const c = COURSES.find((x) => x.id === pick("gcourse", "islands"))!;
    const mode = pick("gmode", "race") as GlideMode;
    $("courseHint").textContent = c.name + " · " + c.note + " · " + MODES.find((m) => m.id === mode)!.note;
    $("lapsRow").classList.toggle("hidden", mode === "challenge");
    $("botsRow").classList.toggle("hidden", mode !== "race");
    $("levelRow").classList.toggle("hidden", mode !== "race");
    if (!cur) scene.setCourse(c.id);
  };
  const options = (p: "single" | "multi") => {
    players = p;
    $("optHead").textContent = p === "single" ? "Single player" : "Multiplayer";
    $("screenRow").classList.toggle("hidden", p === "single");
    document.querySelector<HTMLElement>("label[for=gm-trial]")!.classList.toggle("hidden", p !== "single");
    if (p !== "single" && $<HTMLInputElement>("gm-trial").checked) $<HTMLInputElement>("gm-race").checked = true;
    syncOptions();
    step("stepOptions");
  };
  $("goSingle").onclick = () => options("single");
  $("goMulti").onclick = () => options("multi");
  $("backPlayers").onclick = () => step("stepPlayers");
  document.querySelectorAll("input[name=gcourse], input[name=gmode]").forEach((r) => r.addEventListener("change", syncOptions));
  syncOptions();
  $("howtoOpen").onclick = () => $<HTMLDialogElement>("howto").showModal();
  $("howtoClose").onclick = () => $<HTMLDialogElement>("howto").close();
  $("fullscreen").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  $("panelToggle").onclick = () => document.body.classList.toggle("panel-open");
  // ——— Camera and layout ———
  const VIEWS: GlideView[] = ["chase", "first", "close", "broadcast"];
  const setView = (v: GlideView) => {
    scene.viewMode2 = v;
    $("view").textContent = "View: " + GLIDE_VIEW_LABELS[v];
    try {
      localStorage.setItem("glide-view", v);
    } catch {}
  };
  setView(VIEWS.includes(localStorage.getItem("glide-view") as GlideView) ? (localStorage.getItem("glide-view") as GlideView) : "chase");
  $("view").onclick = () => setView(VIEWS[(VIEWS.indexOf(scene.viewMode2) + 1) % VIEWS.length]);
  $("layout").onclick = () => {
    if (!cur) return;
    net.api("glide/layout", { shared: !cur.shared }).catch(error);
  };
  const music = mountSound({ scene, musicBtn: $("music"), soundBtn: $("sound"), openBtn: $("settingsOpen"), sfxNote: "wind, rings, boosts" });
  fetch("/api/config")
    .then((r) => r.json())
    .then((c) => {
      publicOrigin = c.publicOrigin;
      if (net.room) pairing();
    })
    .catch(() => {});
  // ——— Room ———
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
      const url = publicOrigin + "/glide/phone?room=" + net.room + "#pair=" + pair;
      try {
        drawQR(qr, url);
        qr.classList.remove("hidden");
        $("pairHint").textContent = "Everyone scans this one QR (up to 8 phones). Manual code: " + net.room + ".";
      } catch (e) {
        $("pairHint").textContent = String(e);
      }
    } else {
      $("pairHint").textContent = "Phone pairing needs HTTPS. Run npm run tunnel (or deploy and set PUBLIC_ORIGIN). Localhost is only a desktop preview; a keyboard flyer works here.";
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
    const mode = pick("gmode", "race");
    const r = await net.api("create", {
      game: "glide",
      mode,
      course: pick("gcourse", "islands"),
      level: pick("glevel", "club"),
      // Quick flights for tests: /glide?laps=1.
      laps: Number(params.get("laps")) || Number(pick("glaps", "2")),
      bots: params.has("bots") ? Number(params.get("bots")) : Number(pick("gbots", "5")),
      shared: players === "multi" && pick("gscreen", "split") === "shared",
    });
    net.room = r.code;
    net.credential = r.credential;
    host = true;
    pair = r.pair;
    publicOrigin = r.publicOrigin;
    sessionStorage.setItem(dailyStorageKey("glide-host"), JSON.stringify({ room: r.code, credential: r.credential, pair: r.pair }));
    render(r.state);
    entered();
  });
  try {
    const saved = JSON.parse(sessionStorage.getItem(dailyStorageKey("glide-host")) || "null");
    if (saved?.room && saved.credential) {
      net.room = saved.room;
      net.credential = saved.credential;
      pair = saved.pair;
      host = true;
      entered();
    }
  } catch {}
  net.onStatus = (s) => put("connection", esc(s) + " · " + net.room);
  net.onGone = () => {
    sessionStorage.removeItem(dailyStorageKey("glide-host"));
    location.reload();
  };
  net.onState = (s) => {
    if (s.game === "glide") render(s.state as Glide, (s as { serverTime?: number }).serverTime);
  };
  act("refreshPair", async () => {
    pair = (await net.api("pair", {})).pair;
    pairing();
  });
  act("start", () => net.api(cur?.phase === "results" ? "glide/again" : "start", {}));
  act("again", () => net.api("glide/again", {}));
  act("resLobby", () => net.api("glide/lobby", {}));
  act("toLobby", () => net.api("glide/lobby", {}));
  act("pause", () => net.api("pause", {}));
  act("resume", () => net.api("resume", {}));
  act("leave", () => {
    sessionStorage.removeItem(dailyStorageKey("glide-host"));
    net.stop();
    location.href = "/glide";
  });
  const opt = (sel: string, key: string, num = false) =>
    document.querySelectorAll<HTMLButtonElement>(sel + " button").forEach((b) => (b.onclick = () => net.api("glide/options", { [key]: num ? Number(b.dataset.v) : b.dataset.v }).catch(error)));
  opt("#courseSeg", "course");
  opt("#modeSeg", "mode");
  opt("#lapSeg", "laps", true);
  // ——— Keyboard flyers (no phone): arrows/WASD, Space = boost, Shift = brake ———
  const kb = { id: "", seq: 1, boostId: 0, keys: new Set<string>() };
  try {
    const k = JSON.parse(sessionStorage.getItem("glide-kb") || "null");
    if (k?.room === net.room && k.id) kb.id = k.id;
  } catch {}
  act("addKey", async () => {
    if (kb.id) {
      await net.api("glide/keyboard", { remove: true, id: kb.id });
      kb.id = "";
      sessionStorage.removeItem("glide-kb");
      return;
    }
    const r = await net.api("glide/keyboard", { name: "Keyboard", color: 1 });
    kb.id = r.id;
    sessionStorage.setItem("glide-kb", JSON.stringify({ room: net.room, id: r.id }));
  });
  const typing = (e: Event) => e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
  addEventListener("keydown", (e) => {
    if (typing(e)) return;
    if (e.code === "KeyV") setView(VIEWS[(VIEWS.indexOf(scene.viewMode2) + 1) % VIEWS.length]);
    if (!kb.id) return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
    if (e.code === "Space" && !e.repeat) kb.boostId++;
    kb.keys.add(e.code);
  });
  addEventListener("keyup", (e) => kb.keys.delete(e.code));
  addEventListener("blur", () => kb.keys.clear());
  /** Keyboard bank and pitch ease toward the keys held (like a yoke, not on/off). */
  let kbBank = 0,
    kbPitch = 0,
    kbInflight = false;
  setInterval(() => {
    if (!kb.id || !net.credential || kbInflight) return;
    const k = kb.keys;
    const bank = (k.has("ArrowRight") || k.has("KeyD") ? 1 : 0) - (k.has("ArrowLeft") || k.has("KeyA") ? 1 : 0);
    const pitch = (k.has("ArrowUp") || k.has("KeyW") ? 1 : 0) - (k.has("ArrowDown") || k.has("KeyS") ? 1 : 0);
    kbBank += (bank - kbBank) * 0.35;
    kbPitch += (pitch * 0.8 - kbPitch) * 0.35;
    kbInflight = true;
    net
      .api("glide/key", { id: kb.id, seq: kb.seq++, mx: +kbBank.toFixed(3), mz: +kbPitch.toFixed(3), brake: k.has("ShiftLeft") || k.has("ShiftRight"), boostId: kb.boostId, assist: true })
      .catch(() => {})
      .finally(() => (kbInflight = false));
  }, 33);
  // ——— HUD per view ———
  let rects: { id: string; x: number; y: number; w: number; h: number }[] = [];
  const shownCall = new Map<string, number>();
  const callTimers = new Map<string, number>();
  scene.onViews = (r) => {
    document.body.classList.toggle("kquad", r.length >= 3);
    const key = r.map((q) => `${q.id}:${q.x | 0},${q.y | 0},${q.w | 0},${q.h | 0}`).join("|");
    if (key !== rects.map((q) => `${q.id}:${q.x | 0},${q.y | 0},${q.w | 0},${q.h | 0}`).join("|")) {
      rects = r;
      layoutHud();
    }
  };
  function layoutHud() {
    $("ghud").innerHTML = rects
      .map(
        (q, i) =>
          `<div class="kview gview${rects.length > 1 ? " small" : ""}${q.y < 40 ? " top" : ""}${q.x < 40 && q.y + q.h > innerHeight - 40 ? " left" : ""}${rects.length >= 3 ? (q.x > 40 ? " quad qright" : " quad qleft") : ""}" id="gview${i}"><div class="kplace" id="gplace${i}"></div><div class="klap" id="glap${i}"></div><div class="gstats" id="gstats${i}"></div><div class="garrow hidden" id="garrow${i}"></div><div class="kwait hidden" id="gwait${i}"></div><div class="tcall kcall hidden" id="gcall${i}"></div></div>`,
      )
      .join("");
    rects.forEach((q, i) => {
      const s = document.getElementById("gview" + i)!.style;
      s.left = q.x + "px";
      s.top = q.y + "px";
      s.width = q.w + "px";
      s.height = q.h + "px";
    });
    lastWrite.clear();
    if (cur) hudState(cur);
  }
  function hudState(g: Glide) {
    const flying = g.phase === "race" || g.phase === "countdown";
    rects.forEach((q, i) => {
      const f = q.id === "shared" ? undefined : g.flyers.find((x) => x.id === q.id);
      if (!f || !flying || f.waiting) {
        for (const p of ["gplace", "glap", "gstats"]) put(p + i, "");
        $("garrow" + i)?.classList.add("hidden");
        $("gwait" + i)?.classList.add("hidden");
        return;
      }
      const field = g.flyers.filter((x) => !x.waiting).length;
      put("gplace" + i, g.mode === "trial" ? "" : `<b>${ordinal(f.place).replace(/\D+$/, "")}</b><i>${ordinal(f.place).replace(/^\d+/, "")}</i><small>/${field}</small>`);
      put(
        "glap" + i,
        g.mode === "challenge"
          ? `TIME <b>${Math.ceil(g.left)}</b><small>${f.rings} rings</small>`
          : f.finished
            ? `<b>FINISHED</b><small>${time(f.finished)}</small>`
            : `LAP <b>${Math.max(1, Math.min(g.laps, f.lap))}</b>/${g.laps}<small>CP ${cpOf(g, f)}/${C} · ${time(Math.max(0, g.clock))}</small>`,
      );
      put("gstats" + i, `${pips(f.boosts)}<span>STREAK <b>${f.streak}</b></span><span>${Math.round(f.v * 3.6)} <small>km/h</small></span>`);
      const lost = (f.missed || f.wrong) && !f.finished && g.mode !== "challenge";
      $("garrow" + i)?.classList.toggle("hidden", !lost);
      if (lost) put("garrow" + i, `${arrowTo(g, f)}<b>${f.missed ? "MISSED CHECKPOINT · LOOP BACK" : "WRONG WAY"}</b>`);
      $("gwait" + i)?.classList.toggle("hidden", !f.auto);
      if (f.auto) put("gwait" + i, `Autopilot is flying for ${esc(f.name)} · ${f.kb ? "press a key" : "rejoin with the same phone"} to take over`);
    });
    for (const c of g.callouts) {
      if (shownCall.has(c.who) && shownCall.get(c.who)! >= c.at) continue;
      shownCall.set(c.who, c.at);
      let i = rects.findIndex((q) => q.id === c.who);
      if (i < 0 && (c.who === "*" || (rects.length === 1 && rects[0].id === "shared"))) i = 0;
      if (i < 0) continue;
      const el = $("gcall" + i);
      if (!el) continue;
      const who = rects[i].id === "shared" && c.who !== "*" ? g.flyers.find((f) => f.id === c.who)?.name ?? "" : "";
      el.className = "tcall kcall kind-" + (c.kind || "good");
      el.innerHTML = `<div class="callout-name">${esc(c.text)}</div>${who ? `<div class="callout-why"><i></i>${esc(who)}</div>` : ""}`;
      clearTimeout(callTimers.get(c.who));
      callTimers.set(c.who, window.setTimeout(() => el.classList.add("hidden"), 1500));
    }
  }
  // ——— Time trial ghost: the best run on this course and lap count, saved in this browser ———
  let rec: number[] = [],
    recStart = 0,
    recPhase = "";
  const ghostKey = (g: Glide) => `glide-ghost-${g.course}-${g.laps}`;
  function ghost(g: Glide) {
    const me = g.flyers.find((f) => !f.bot);
    if (g.mode !== "trial" || !me) return;
    const now = performance.now();
    if (g.phase === "race" && recPhase !== "race") {
      rec = [];
      recStart = now;
      try {
        scene.ghost = JSON.parse(localStorage.getItem(ghostKey(g)) || "null")?.samples ?? null;
      } catch {
        scene.ghost = null;
      }
      scene.ghostStart = now;
    }
    if (g.phase === "results" && recPhase === "race" && me.finished) {
      let best: { time: number } | null = null;
      try {
        best = JSON.parse(localStorage.getItem(ghostKey(g)) || "null");
      } catch {}
      if (!best || me.finished < best.time) {
        try {
          localStorage.setItem(ghostKey(g), JSON.stringify({ time: me.finished, samples: rec }));
          put("resNote", best ? `New best! ${time(me.finished)} beats ${time(best.time)} · your ghost is saved in this browser.` : "Your ghost is saved in this browser: race it next time.");
        } catch {}
      } else put("resNote", `Best on this course: ${time(best.time)}.`);
    }
    recPhase = g.phase;
    if (g.phase !== "race") return;
    const tt = (now - recStart) / 1000;
    if (!rec.length || tt - rec[rec.length - 7] > 0.1) rec.push(+tt.toFixed(2), me.x, me.y, me.z, me.h, me.p, me.b);
  }
  // ——— Rendering the state ———
  let lastCount = 99;
  function render(g: Glide, serverTime?: number) {
    cur = g;
    scene.update(g, serverTime);
    const mine = g.flyers.filter((f) => !f.bot && !f.waiting && (f.display || "host") === displayId).map((f) => f.id);
    scene.local = mine;
    scene.shared = g.shared || mine.length > 4;
    $("layout").textContent = "Screen: " + (scene.shared ? "Shared" : "Split");
    if (kb.id && !g.flyers.some((f) => f.id === kb.id)) {
      kb.id = "";
      sessionStorage.removeItem("glide-kb");
    }
    $("addKey").textContent = kb.id ? "− Remove the keyboard flyer" : "+ Add a keyboard flyer (arrows/WASD · Space = boost · Shift = brake)";
    $("addKey").classList.toggle("hidden", g.phase === "race" || g.phase === "countdown");
    const flying = g.phase === "race" || g.phase === "countdown";
    document.body.classList.toggle("playing", flying);
    music.intensity = flying ? 1 : 0;
    $("start").classList.toggle("hidden", !host || flying);
    $("start").innerHTML = (g.phase === "results" ? "Fly again" : g.mode === "challenge" ? "Start the challenge" : g.mode === "trial" ? "Start the time trial" : "Start race") + " <span>→</span>";
    $("pause").classList.toggle("hidden", !host || !flying || g.paused);
    $("resume").classList.toggle("hidden", !host || !g.paused);
    $("toLobby").classList.toggle("hidden", !host || flying || g.phase === "lobby");
    $("courseOpts").classList.toggle("hidden", !host || flying);
    const segOn = (sel: string, v: string) => document.querySelectorAll<HTMLButtonElement>(sel + " button").forEach((x) => x.classList.toggle("on", x.dataset.v === v));
    segOn("#courseSeg", g.course);
    segOn("#modeSeg", g.mode);
    segOn("#lapSeg", String(g.laps));
    put(
      "flyers",
      g.flyers
        .filter((f) => !f.bot || g.phase !== "lobby")
        .map((f) => {
          const status = f.bot
            ? "Bot · " + BOT_LEVELS.find((b) => b.id === f.bot)!.name
            : f.waiting
              ? "flies from the next race"
              : f.kb
                ? "keyboard ✓"
                : !f.connected
                  ? "phone away"
                  : f.auto
                    ? "autopilot"
                    : f.ready
                      ? "ready ✓"
                      : "setting up the phone…";
          return `<li><span class="num">${dot(wing(f))}</span><b>${esc(f.name)}</b><small>${esc(WING_NAMES[f.color] ?? "")} · ${status}</small></li>`;
        })
        .join("") || `<li class="empty">Scan the QR with a phone to join · up to ${g.mode === "trial" ? 1 : 8}.</li>`,
    );
    const def = COURSES.find((c) => c.id === g.course)!;
    $("lobbyHint").textContent = `${def.name} · ${MODES.find((m) => m.id === g.mode)!.name}${g.mode === "challenge" ? ` · ${CHALLENGE_TIME} s` : ` · ${g.laps} lap${g.laps > 1 ? "s" : ""}`}${g.mode === "race" ? ` · ${g.bots} bots` : ""}`;
    // Start-of-race words ("GO!", "Collect every ring…", "Flying") fade after a couple of seconds; an empty message hides the pill.
    const passing = /^(GO!|Collect every ring|Flying|3 · 2 · 1)/.test(g.message) && g.phase === "race" && g.clock > 2.5;
    put("message", passing ? "" : esc(g.message));
    $("message").classList.toggle("hidden", passing || !g.message);
    // Countdown: 3, 2, 1, GO.
    const cd = g.phase === "countdown" ? Math.ceil(-g.clock) : g.phase === "race" && g.clock < 0.8 ? 0 : -1;
    $("gcount").classList.toggle("hidden", cd < 0 || cd > 3);
    if (cd >= 0 && cd <= 3) {
      put("gcount", cd ? `<b class="n${cd}">${cd}</b><small>Tip forward to dive · fly through the rings</small>` : `<b class="go">GO!</b>`);
      if (cd !== lastCount) scene.tone(cd ? 440 : 880, cd ? 440 : 880, cd ? 0.18 : 0.5, 0.08, "square");
    }
    lastCount = cd;
    $("gmap").classList.toggle("hidden", !flying);
    if (flying) put("gmap", minimap(g, mine));
    const board = flying && (scene.shared || !mine.length);
    $("gboard").classList.toggle("hidden", !board);
    if (board)
      put(
        "gboard",
        [...g.flyers]
          .filter((f) => !f.waiting)
          .sort((a, b) => a.place - b.place)
          .map((f) => `<div class="${f.bot ? "" : "human"}">${dot(wing(f))}<b>${f.place}</b>${esc(f.name)}<small>${g.mode === "challenge" ? f.rings + " rings" : f.finished ? time(f.finished) : "L" + Math.max(1, Math.min(g.laps, f.lap))}</small></div>`)
          .join(""),
      );
    hudState(g);
    ghost(g);
    const over = g.phase === "results";
    $("results").classList.toggle("hidden", !over);
    if (over) {
      const rows = [...g.flyers].filter((f) => !f.waiting).sort((a, b) => a.place - b.place);
      const win = rows[0];
      put("resSmall", `${def.name.toUpperCase()} · ${MODES.find((m) => m.id === g.mode)!.name.toUpperCase()}`);
      put("resTitle", !win ? "Results" : g.mode === "trial" ? `${win.finished ? time(win.finished) : "Did not finish"}` : g.mode === "challenge" ? `${esc(win.name)}: ${win.rings} rings!` : `${esc(win.name)} wins!`);
      put(
        "resTable",
        `<thead><tr><th></th><th>Flyer</th><th>${g.mode === "challenge" ? "" : "Time"}</th><th>Best lap</th><th>Rings</th><th>Best streak</th></tr></thead><tbody>${rows
          .map(
            (f) =>
              `<tr class="${f.bot ? "" : "human"}"><td>${f.place}</td><td>${dot(wing(f))}${esc(f.name)}${f.bot ? " <small>BOT</small>" : ""}</td><td>${g.mode === "challenge" ? "" : f.finished ? time(f.finished) : "—"}</td><td>${f.best ? time(f.best) : "—"}</td><td>${f.rings}</td><td>${f.bestStreak}</td></tr>`,
          )
          .join("")}</tbody>`,
      );
      $("again").classList.toggle("hidden", !host);
      $("resLobby").classList.toggle("hidden", !host);
    } else put("resNote", "");
  }
  setInterval(() => cur && hudState(cur), 500);
}

// ——————————————————————————— PHONE ———————————————————————————
function phone() {
  app.innerHTML = `<div class="phone kphone gphone"><header class="phead"><div class="logo"><b>Sport</b>le</div><span class="pstat"><span>YOKE</span>·<i class="dot" id="pDot"></i><span id="connection">NOT CONNECTED</span></span></header>
<div id="join" class="card"><div class="ruler" aria-hidden="true"></div><h1>A flight yoke.<br>In your hands.</h1><p>Hold your phone sideways. Turn it to bank, tip it to dive and climb.</p><div class="number">01 / SPREAD YOUR WINGS</div><label for="code">Room code</label><input id="code" maxlength="6" autocomplete="off" placeholder="ABC123"><label for="nickname">Your name</label><input id="nickname" maxlength="16" placeholder="Flyer"><label for="outfit">Outfit</label><select id="outfit">${OUTFITS.map((o) => `<option value="${o.id}">${o.name}</option>`).join("")}</select><label for="wing">Wings</label><select id="wing">${WING_NAMES.map((n, i) => `<option value="${i}">${n}</option>`).join("")}</select><button class="full" id="connect">Join the flight</button></div>
<div id="turn" class="kturn hidden"><svg viewBox="0 0 120 80" aria-hidden="true"><rect x="40" y="8" width="40" height="64" rx="8" fill="none" stroke="#ebf538" stroke-width="4"/><path d="M92 40 a34 34 0 0 1 -34 34" fill="none" stroke="#fff" stroke-width="3"/><path d="M52 70 l6 4 -2 6" fill="none" stroke="#fff" stroke-width="3"/></svg><b>Turn your phone sideways</b><small>Hold it like a yoke, screen toward you. Either way round works.</small></div>
<div id="controls" class="hidden">
<section id="setup" class="setup ksetup"><div class="stephead"><span class="stepno"><b id="stepNo">01</b> / 04</span><span class="dashes" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="steptag" id="stepTag">MOTION</span></div><div class="eyebrow hidden" id="welcomeBack">WELCOME BACK · YOUR YOKE IS SAVED</div><div class="kcols"><div><h2 class="big" id="stepTitle">Turn on motion.</h2><p class="lead" id="stepText"></p></div><div class="kgauge" id="sGauge"></div></div>
<button class="hold" id="hold"><span class="htop"><b id="holdLabel">TAP TO START</b><small id="holdHint">TURNS ON MOTION</small></span><span class="segs" id="holdSegs"></span></button>
<button class="linkbig hidden" id="skipRange">Skip: use my saved yoke</button><button class="linkbig hidden" id="useTouch">No motion? Use touch controls</button><div class="savedcard hidden" id="savedCard"><span class="savedtick">✓</span><b>Saved on this phone</b><small>Next time: set the centre and you're in (or tap Skip).</small></div></section>
<div id="race" class="krace grace hidden">
  <button class="kbtn gbrake" id="brakeBtn"><b>BRAKE</b><small>hold = flare</small></button>
  <div class="kmid">
    <div class="ktop"><div class="kplacep" id="pPlace">—</div><button class="kpause" id="menuBtn" aria-label="Menu">❚❚</button><div class="klapp" id="pLap"></div></div>
    <div class="gatt" id="pAtt"></div>
    <div class="gpad hidden" id="pPad"><i id="pKnob"></i><small>Drag: left/right = bank · up = dive · down = climb</small></div>
    <div class="gphonestats" id="pStats"></div>
    <div class="kstatus" id="pStatus">Waiting for the race to start</div>
  </div>
  <button class="kbtn gboost" id="boostBtn"><span id="pBoosts"></span><b>BOOST</b><small id="pBoostHint">tap</small></button>
  <div class="kcallp hidden" id="pCall"></div>
</div>
<dialog id="menu" class="kmenu gmenu"><h2>Menu</h2><div class="kmcol"><button class="cta" id="pauseRace">Pause</button><p class="fine" id="pauseNote"></p><button class="link" id="recenter">Set the centre again</button><button class="link" id="redo">Set up the yoke again</button><button class="link" id="touchToggle">Use touch controls</button><button class="ghost" id="menuClose">Back to the flight</button></div><div class="kmcol gopts"><div class="optrow"><span>Yoke</span><div class="seg" id="sensSeg"><button data-v="gentle">Gentle</button><button data-v="normal">Normal</button><button data-v="sharp">Sharp</button></div></div><div class="optrow"><span>Pitch</span><div class="seg" id="invSeg"><button data-v="off">Normal</button><button data-v="on">Inverted</button></div></div><div class="optrow"><span>Ground assist</span><div class="seg" id="assistSeg"><button data-v="on">On</button><button data-v="off">Off</button></div></div><div class="optrow"><span>Flick = barrel roll</span><div class="seg" id="flickSeg"><button data-v="on">On</button><button data-v="off">Off</button></div></div><div class="optrow"><span>Shake = recover</span><div class="seg" id="shakeSeg"><button data-v="on">On</button><button data-v="off">Off</button></div></div></div></dialog>
</div><div id="error" role="alert"></div></div>`;
  document.body.classList.add("controller", "glidephone");
  const PROFILE = "sportle-glide";
  const savedProfile = (): YokeProfile | null => {
    try {
      const p = JSON.parse(localStorage.getItem(PROFILE) || "null");
      return p && (p.sign === 1 || p.sign === -1) && p.left > 0 && p.right > 0 && p.fwd > 0 && p.back > 0 ? p : null;
    } catch {
      return null;
    }
  };
  {
    const o = $<HTMLSelectElement>("outfit"),
      w = $<HTMLSelectElement>("wing");
    const so = localStorage.getItem("pov-outfit");
    if (OUTFITS.some((x) => x.id === so)) o.value = so!;
    w.value = localStorage.getItem("glide-wing") || "0";
    o.onchange = () => localStorage.setItem("pov-outfit", o.value);
    w.onchange = () => localStorage.setItem("glide-wing", w.value);
    $<HTMLInputElement>("code").value = params.get("room") || "";
    const name = localStorage.getItem("glide-name");
    if (name) $<HTMLInputElement>("nickname").value = name;
  }
  const opt = (k: string, d: string) => localStorage.getItem("glide-" + k) ?? d;
  const reader = new YokeReader();
  const gestures = new YokeGestures();
  reader.sensitivity = (["gentle", "normal", "sharp"].includes(opt("sens", "")) ? opt("sens", "") : "normal") as Sensitivity;
  reader.invert = opt("invert", "off") === "on";
  let assist = opt("assist", "on") !== "off";
  let flickOn = opt("flick", "off") === "on";
  let shakeOn = opt("shake", "off") === "on";
  let touchMode = false;
  let up: Vec3 = [0, 1, 0];
  let enabled = false,
    enabledAt = 0,
    orientAt = 0,
    seq = 0,
    playerId = "",
    inflight = 0,
    ready = false,
    redo = false,
    wake: any = null,
    brakeHeld = false,
    boostId = 0,
    flickId = 0,
    shakeId = 0;
  let padX = 0,
    padY = 0;
  let state: Glide | null = null;
  type Step = "motion" | "center" | "left" | "right" | "fwd" | "back" | "done";
  let stepNow: Step = "motion";
  let leftAngle = 0,
    rightAngle = 0,
    fwdPitch = 0;
  const sensorLive = () => enabled && performance.now() - orientAt < 1200;
  const portrait = () => matchMedia("(orientation: portrait)").matches;
  const syncTurn = () => $("turn").classList.toggle("hidden", !(playerId && portrait() && !touchMode));
  addEventListener("resize", syncTurn);
  screen.orientation?.addEventListener?.("change", syncTurn);
  const lockLandscape = async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen({ navigationUI: "hide" } as any);
      await (screen.orientation as any)?.lock?.("landscape");
    } catch {
      /* iPhone Safari and others: the turn card covers it */
    }
  };
  // ——— Setup steps ———
  const showStep = (s: Step) => {
    stepNow = s;
    const n = s === "motion" ? 1 : s === "center" ? 2 : s === "left" || s === "right" ? 3 : 4;
    $("stepNo").textContent = "0" + n;
    $("stepTag").textContent = { motion: "MOTION", center: "CENTRE", left: "BANK", right: "BANK", fwd: "PITCH", back: "PITCH", done: "SAVED" }[s];
    document.querySelectorAll(".stephead .dashes i").forEach((d, i) => (d.className = i < n ? "on" : ""));
    $("welcomeBack").classList.toggle("hidden", !(s === "center" && savedProfile() && !redo));
    $("stepTitle").textContent = {
      motion: "Turn on motion.",
      center: "Hold it level, like a yoke.",
      left: "Bank all the way left.",
      right: "Now all the way right.",
      fwd: "Tip the top edge away.",
      back: "Now tip it toward you.",
      done: "You're set.",
    }[s];
    $("stepText").textContent = {
      motion: "Phone sideways, screen toward you, both hands. Tap the button to allow motion.",
      center: "Hold the phone level and still, the way you'd hold it flying straight. Tap the button and hold still a moment.",
      left: "Turn the phone like a steering wheel, as far left as feels comfortable, and hold it there.",
      right: "Same to the right, as far as feels comfortable, and hold it there.",
      fwd: "That's a dive. Tip the top edge away from you as far as feels comfortable and hold it.",
      back: "That's a climb. Tip the top edge toward you as far as feels comfortable and hold it.",
      done: "",
    }[s];
    $("hold").classList.toggle("hidden", s !== "motion" && s !== "center");
    $("holdLabel").textContent = s === "motion" ? "TAP TO START" : "TAP TO SET";
    $("holdHint").textContent = s === "motion" ? "TURNS ON MOTION" : "THEN HOLD STILL";
    const range = s === "left" || s === "right" || s === "fwd" || s === "back";
    $("skipRange").classList.toggle("hidden", !range && !(s === "center" && savedProfile() && !redo));
    $("skipRange").textContent = savedProfile() && !redo ? "Skip: use my saved yoke" : "Skip: use the standard yoke";
    $("useTouch").classList.toggle("hidden", s !== "motion");
    $("savedCard").classList.toggle("hidden", s !== "done");
    $("sGauge").classList.toggle("hidden", s === "motion");
  };
  const segs = (el: HTMLElement, n: number) => {
    if (el.children.length !== n) el.innerHTML = "<i></i>".repeat(n);
  };
  segs($("holdSegs"), 20);
  /** Attitude indicator: horizon tilted by bank, moved by pitch (the yoke's own reading). */
  const attitude = (bank: number, pitch: number, big = false) => {
    const deg = bank * 45,
      dy = pitch * 22;
    return `<svg viewBox="-60 -60 120 120" class="gattsvg${big ? " big" : ""}" aria-hidden="true"><defs><clipPath id="attc"><circle r="56"/></clipPath></defs><g clip-path="url(#attc)"><g transform="rotate(${(-deg).toFixed(1)}) translate(0 ${(-dy).toFixed(1)})"><rect x="-120" y="-120" width="240" height="120" fill="#54a8fa"/><rect x="-120" y="0" width="240" height="120" fill="#5b8a3a"/><path d="M-120 0 H120" stroke="#fff" stroke-width="2"/>${[-20, -10, 10, 20].map((p) => `<path d="M-12 ${p} H12" stroke="rgba(255,255,255,.7)" stroke-width="1.5"/>`).join("")}</g></g><circle r="56" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="3"/><path d="M-34 0 H-12 L-6 8 L0 0 L6 8 L12 0 H34" fill="none" stroke="#ebf538" stroke-width="4" stroke-linejoin="round"/></svg>`;
  };
  const goReady = async () => {
    showStep("done");
    ready = true;
    redo = false;
    for (let i = 0; i < 20; i++) {
      try {
        await net.api("ready", { ready: true });
        break;
      } catch {
        await new Promise((ok) => setTimeout(ok, 500));
      }
    }
    await new Promise((ok) => setTimeout(ok, 900));
    $("setup").classList.add("hidden");
    $("race").classList.remove("hidden");
  };
  // ——— Sensors ———
  function orientation(e: DeviceOrientationEvent) {
    if (e.alpha === null || e.beta === null || e.gamma === null) return;
    orientAt = performance.now();
    up = upOf(e.alpha, e.beta, e.gamma);
    reader.feed(up, orientAt);
    rangeStep();
  }
  function motion(e: DeviceMotionEvent) {
    const a = e.acceleration;
    if (!a || a.x === null || a.y === null || a.z === null || !ready || touchMode) return;
    const g = gestures.feed([a.x, a.y, a.z], up, performance.now());
    if (g === "flick" && flickOn) {
      flickId++;
      tap("att", 30);
    } else if (g === "shake" && shakeOn) {
      shakeId++;
      tap("att", 30);
    }
  }
  // Range steps: moved well past the centre and held still there for 0.6 s.
  let holdAt = 0,
    holdVal = 0;
  function rangeStep() {
    if (stepNow !== "left" && stepNow !== "right" && stepNow !== "fwd" && stepNow !== "back") return;
    const pitchStep = stepNow === "fwd" || stepNow === "back";
    const delta = pitchStep ? reader.lean - reader.pitch0 : wrap(reader.angle - reader.center);
    put("sGauge", pitchStep ? attitude(0, Math.max(-1, Math.min(1, delta / 30)), true) : attitude(Math.max(-1, Math.min(1, (-delta * reader.profile.sign) / 40)), 0, true));
    const far = pitchStep ? (stepNow === "fwd" ? delta >= 10 : delta <= -10) : Math.abs(delta) >= 15;
    const now = performance.now();
    if (!far || Math.abs(delta - holdVal) > 4) {
      holdVal = delta;
      holdAt = now;
      return;
    }
    if (now - holdAt < 600) return;
    holdAt = now;
    holdVal = 0;
    navigator.vibrate?.(40);
    if (stepNow === "left") {
      leftAngle = reader.angle;
      return showStep("right");
    }
    if (stepNow === "right") {
      rightAngle = reader.angle;
      return showStep("fwd");
    }
    if (stepNow === "fwd") {
      fwdPitch = reader.lean;
      return showStep("back");
    }
    holdAt = now + 1e9;
    const res = learnYoke(reader.center, reader.pitch0, leftAngle, rightAngle, fwdPitch, reader.lean);
    if (!res.ok) {
      error(res.reason);
      holdAt = now;
      return showStep("left");
    }
    error("");
    reader.profile = res.profile;
    localStorage.setItem(PROFILE, JSON.stringify(res.profile));
    goReady();
  }
  const enable = async () => {
    try {
      if (!window.isSecureContext) throw Error("Motion controls need HTTPS. Open the link from the TV's QR code, or use touch controls.");
      if (typeof DeviceOrientationEvent === "undefined") throw Error("This browser has no motion sensors. Use touch controls.");
      const D = (typeof DeviceMotionEvent !== "undefined" ? DeviceMotionEvent : {}) as any,
        O = DeviceOrientationEvent as any;
      const asks = [];
      if (typeof D.requestPermission === "function") asks.push(D.requestPermission());
      if (typeof O.requestPermission === "function") asks.push(O.requestPermission());
      const res = await Promise.all(asks);
      if (res.some((v) => v !== "granted")) throw Error("Motion permission denied. Allow Motion & Orientation in browser settings and reload, or use touch controls.");
      if (!enabled) {
        addEventListener("deviceorientation", orientation);
        addEventListener("devicemotion", motion);
      }
      enabled = true;
      enabledAt = performance.now();
      lockLandscape();
      if ("wakeLock" in navigator) wake = await (navigator as any).wakeLock.request("screen").catch(() => null);
      showStep("center");
    } catch (e) {
      error(e);
      $("useTouch").classList.remove("hidden");
    }
  };
  $("hold").addEventListener("click", () => {
    if (!enabled) return void enable();
    if (stepNow === "center") setCenter();
  });
  // Centre: one tap, then the phone must be still (and upright) for 0.6 s.
  let centerTimer: number | undefined;
  const setCenter = () => {
    if (!sensorLive()) {
      $("holdHint").textContent = "WAITING FOR SENSORS";
      return;
    }
    clearInterval(centerTimer);
    let still = performance.now(),
      lastA = reader.angle,
      lastL = reader.lean;
    centerTimer = window.setInterval(() => {
      const moved = Math.abs(wrap(reader.angle - lastA)) > 2.5 || Math.abs(reader.lean - lastL) > 2.5;
      lastA = reader.angle;
      lastL = reader.lean;
      const upright = Math.abs(up[2]) < 0.8;
      if (moved || !upright) still = performance.now();
      $("holdHint").textContent = !upright ? "HOLD IT UP, SCREEN TOWARD YOU" : "HOLD STILL…";
      const k = Math.min(1, (performance.now() - still) / 600);
      $("holdSegs").querySelectorAll("i").forEach((x, i) => x.classList.toggle("on", i < Math.round(k * 20)));
      if (k < 1) return;
      clearInterval(centerTimer);
      $("holdSegs").querySelectorAll("i").forEach((x) => x.classList.remove("on"));
      $("holdHint").textContent = "SET ✓";
      reader.setCenter(up);
      navigator.vibrate?.(40);
      const prof = savedProfile();
      if (prof && !redo) {
        reader.profile = prof;
        goReady();
      } else {
        holdAt = performance.now();
        holdVal = 0;
        showStep("left");
      }
    }, 40);
  };
  $("skipRange").onclick = () => {
    if (stepNow === "center") {
      if (!sensorLive()) return error("Waiting for the phone's sensors…");
      reader.setCenter(up);
    }
    reader.profile = (!redo && savedProfile()) || { ...DEFAULT_YOKE };
    localStorage.setItem(PROFILE, JSON.stringify(reader.profile));
    goReady();
  };
  // ——— Touch fallback: a thumb pad for bank and pitch ———
  const useTouch = (on: boolean) => {
    touchMode = on;
    $("pPad").classList.toggle("hidden", !on);
    $("pAtt").classList.toggle("hidden", on);
    $("touchToggle").textContent = on ? "Use the motion yoke" : "Use touch controls";
    syncTurn();
    if (on) {
      error("");
      if (!ready) goReady();
    } else if (!enabled) {
      ready = false;
      $("race").classList.add("hidden");
      $("setup").classList.remove("hidden");
      showStep("motion");
    }
  };
  $("useTouch").onclick = () => useTouch(true);
  const pad = $("pPad");
  const padMove = (e: PointerEvent) => {
    const r = pad.getBoundingClientRect();
    padX = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
    padY = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
    $("pKnob").style.transform = `translate(${(padX * r.width * 0.4).toFixed(0)}px, ${(padY * r.height * 0.4).toFixed(0)}px)`;
  };
  pad.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    try {
      pad.setPointerCapture(e.pointerId);
    } catch {}
    padMove(e);
  });
  pad.addEventListener("pointermove", (e) => {
    if (pad.hasPointerCapture(e.pointerId)) padMove(e);
  });
  const padUp = () => {
    padX = padY = 0;
    $("pKnob").style.transform = "";
  };
  pad.addEventListener("pointerup", padUp);
  pad.addEventListener("pointercancel", padUp);
  // ——— Buttons: BRAKE (left thumb) and BOOST (right thumb) ———
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  /** Haptics where the phone supports it (Android); a visual flash on iPhone. */
  const tap = (what: string, ms = 18) => {
    if (!isIOS && navigator.vibrate) navigator.vibrate(ms);
    const el = what === "boost" ? $("boostBtn") : what === "brake" ? $("brakeBtn") : $("pAtt");
    el.classList.remove("flash");
    void el.offsetWidth;
    el.classList.add("flash");
  };
  const brake = $("brakeBtn"),
    boost = $("boostBtn");
  brake.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    try {
      brake.setPointerCapture(e.pointerId);
    } catch {}
    brakeHeld = true;
    brake.classList.add("held");
    tap("brake");
  });
  const brakeUp = () => {
    brakeHeld = false;
    brake.classList.remove("held");
  };
  brake.addEventListener("pointerup", brakeUp);
  brake.addEventListener("pointercancel", brakeUp);
  boost.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    boostId++;
    boost.classList.add("held");
    tap("boost", 30);
  });
  const boostUp = () => boost.classList.remove("held");
  boost.addEventListener("pointerup", boostUp);
  boost.addEventListener("pointercancel", boostUp);
  for (const b of [brake, boost, pad]) b.addEventListener("contextmenu", (e) => e.preventDefault());
  // ——— Menu ———
  const menu = $<HTMLDialogElement>("menu");
  const seg = (id: string, on: (v: string) => boolean) => document.querySelectorAll<HTMLButtonElement>(`#${id} button`).forEach((b) => b.classList.toggle("on", on(b.dataset.v!)));
  const syncMenu = () => {
    seg("sensSeg", (v) => v === reader.sensitivity);
    seg("invSeg", (v) => (v === "on") === reader.invert);
    seg("assistSeg", (v) => (v === "on") === assist);
    seg("flickSeg", (v) => (v === "on") === flickOn);
    seg("shakeSeg", (v) => (v === "on") === shakeOn);
    const solo = !!state && state.flyers.filter((f) => !f.bot).length === 1;
    ($("pauseRace") as HTMLButtonElement).disabled = !solo;
    $("pauseRace").textContent = state?.paused ? "Resume" : "Pause";
    $("pauseNote").textContent = solo ? "" : "Only the host's screen can pause a flight with several flyers.";
  };
  $("menuBtn").onclick = () => {
    syncMenu();
    menu.showModal();
  };
  $("menuClose").onclick = () => menu.close();
  $("pauseRace").onclick = () => net.api(state?.paused ? "resume" : "pause", {}).then(syncMenu).catch(error);
  const bind = (id: string, fn: (v: string) => void) =>
    document.querySelectorAll<HTMLButtonElement>(`#${id} button`).forEach(
      (b) =>
        (b.onclick = () => {
          fn(b.dataset.v!);
          syncMenu();
        }),
    );
  bind("sensSeg", (v) => localStorage.setItem("glide-sens", (reader.sensitivity = v as Sensitivity)));
  bind("invSeg", (v) => localStorage.setItem("glide-invert", (reader.invert = v === "on") ? "on" : "off"));
  bind("assistSeg", (v) => localStorage.setItem("glide-assist", (assist = v === "on") ? "on" : "off"));
  bind("flickSeg", (v) => localStorage.setItem("glide-flick", (flickOn = v === "on") ? "on" : "off"));
  bind("shakeSeg", (v) => localStorage.setItem("glide-shake", (shakeOn = v === "on") ? "on" : "off"));
  $("recenter").onclick = () => {
    menu.close();
    if (touchMode) useTouch(false);
    ready = false;
    $("race").classList.add("hidden");
    $("setup").classList.remove("hidden");
    showStep(enabled ? "center" : "motion");
  };
  $("redo").onclick = () => {
    redo = true;
    $("recenter").click();
  };
  $("touchToggle").onclick = () => {
    menu.close();
    useTouch(!touchMode);
  };
  // ——— Joining ———
  async function claim(credential?: string) {
    const room = (params.get("room") || $<HTMLInputElement>("code").value).trim().toUpperCase();
    if (!/^[A-F0-9]{6}$/.test(room)) throw Error("Enter the six-character room code from the TV.");
    net.room = room;
    const name = ($<HTMLInputElement>("nickname")?.value || localStorage.getItem("glide-name") || "Flyer").trim();
    const r = await net.api("join", {
      name,
      outfit: localStorage.getItem("pov-outfit") || "classic",
      gear: cleanGear({}),
      color: Number($<HTMLSelectElement>("wing")?.value || localStorage.getItem("glide-wing") || 0),
      pair: hash.get("pair") || undefined,
      credential,
    });
    localStorage.setItem("glide-controller-" + room, r.credential);
    if (!credential) {
      localStorage.setItem("glide-name", name);
      // A fresh page after typing; the flyer is kept with the saved credential.
      const to = "/glide/phone?room=" + room + (location.hash.includes("test") ? "#test" : "");
      if (to === location.pathname + location.search + location.hash) location.reload();
      else location.replace(to);
      return;
    }
    net.credential = r.credential;
    playerId = r.player.id;
    seq = r.seq + 1;
    document.body.classList.add("joined");
    $("join").replaceChildren();
    $("join").classList.add("hidden");
    $("controls").classList.remove("hidden");
    syncTurn();
    await net.clock();
    net.stream();
    showStep("motion");
  }
  $("connect").onclick = () => claim().catch(error);
  {
    const room = (params.get("room") || "").toUpperCase();
    const saved = localStorage.getItem("glide-controller-" + room);
    if (/^[A-F0-9]{6}$/.test(room) && saved) {
      $("join").replaceChildren();
      claim(saved).catch(() => {
        localStorage.removeItem("glide-controller-" + room);
        location.replace("/glide/phone?room=" + room);
      });
    }
  }
  net.onStatus = (s) => {
    put("connection", esc(s.toUpperCase()));
    $("pDot").className = "dot" + (s === "Connected" ? " on" : " wait");
  };
  net.onGone = (reason) => error(reason + ". Scan the QR on the TV again.");
  let callSeen = -1,
    callTimer = 0,
    lastPhase = "";
  const flash = (text: string, kind: string, ms: number) => {
    $("pCall").textContent = text;
    $("pCall").className = "kcallp kind-" + kind;
    clearTimeout(callTimer);
    callTimer = window.setTimeout(() => $("pCall").classList.add("hidden"), ms);
  };
  function phoneState(g: Glide) {
    state = g;
    const me = g.flyers.find((f) => f.id === playerId);
    if (!me) return;
    const flying = (g.phase === "race" || g.phase === "countdown") && !me.waiting;
    document.body.classList.toggle("racing", flying);
    const field = g.flyers.filter((f) => !f.waiting).length;
    put("pPlace", (flying || g.phase === "results") && g.mode !== "trial" ? `<b>${me.place}</b><small>${ordinal(me.place).replace(/^\d+/, "")}/${field}</small>` : "—");
    put(
      "pLap",
      !flying
        ? ""
        : g.mode === "challenge"
          ? `TIME <b>${Math.ceil(g.left)}</b>`
          : me.finished
            ? "FINISHED"
            : `LAP <b>${Math.max(1, Math.min(g.laps, me.lap))}</b>/${g.laps} · CP ${cpOf(g, me)}/${C}`,
    );
    put("pBoosts", pips(me.boosts));
    put("pBoostHint", me.boosts ? `${me.boosts} left` : "fly through rings");
    boost.classList.toggle("has", me.boosts > 0);
    put("pStats", `<span>STREAK <b>${me.streak}</b></span><span>RINGS <b>${me.rings}</b></span><span><b>${Math.round(me.v * 3.6)}</b> km/h</span>`);
    if (g.phase === "race" && lastPhase === "countdown") flash("GO!", "good", 900);
    lastPhase = g.phase;
    let status = "";
    if (me.waiting) status = "You fly from the next race. Watch the TV!";
    else if (g.phase === "lobby") status = ready ? "You're in. The TV starts the flight." : "Finish setup to be ready.";
    else if (g.phase === "countdown") status = "Get ready… tip forward to dive at GO";
    else if (g.phase === "race")
      status = me.respawn > 0 ? "CRASH · back at the checkpoint in a moment" : me.missed ? "MISSED CHECKPOINT · loop back (see the TV arrow)" : me.wrong ? "WRONG WAY" : me.finished ? "Finished! " + ordinal(me.place) : g.paused ? "Paused" : me.auto ? "Autopilot is flying · hold the yoke to take over" : "";
    else if (g.phase === "results") status = g.mode === "challenge" ? `${me.rings} rings · best streak ${me.bestStreak}` : `${ordinal(me.place)} · ${me.finished ? time(me.finished) : "—"} · best streak ${me.bestStreak}`;
    put("pStatus", esc(status));
    for (const c of g.callouts)
      if ((c.who === playerId || c.who === "*") && c.at > callSeen) {
        callSeen = c.at;
        if (c.who === "*") continue;
        flash(c.text, c.kind || "good", 1300);
        if (c.kind === "bad") tap("att", 60);
      }
  }
  net.onState = (s) => {
    if (s.game === "glide") phoneState(s.state as Glide);
  };
  setInterval(() => {
    if (stepNow === "center") put("sGauge", attitude(0, 0, true));
    if (ready && !touchMode) put("pAtt", attitude(reader.bank, reader.pitch));
    if (enabled && !touchMode && !sensorLive() && performance.now() - enabledAt > 5000) {
      error("No live sensor data. Check the browser's motion permission, or use touch controls (menu).");
      $("useTouch").classList.remove("hidden");
    }
  }, 60);
  // ~40 Hz input: bank, pitch, brake held, and presses with ids (applied once on the server).
  setInterval(async () => {
    if (!net.credential || net.gone || inflight >= 2 || document.hidden) return;
    inflight++;
    const live = sensorLive();
    const mx = !ready ? 0 : touchMode ? padX : reader.bank;
    const mz = !ready ? 0 : touchMode ? padY : reader.pitch;
    const input: Input & Record<string, unknown> = {
      seq: seq++,
      t: Date.now() + net.offset,
      pitch: 0,
      roll: wrap(reader.angle - reader.center),
      yaw: 0,
      strength: 0,
      direction: 0,
      swing: false,
      sensors: live,
      calibrated: ready && live,
      mx: Math.round(mx * 1000) / 1000,
      mz: Math.round(mz * 1000) / 1000,
      brake: brakeHeld,
      assist,
      touch: touchMode && ready,
      boostId,
      flickId,
      shakeId,
    };
    try {
      await net.api("input", input);
    } catch {
      put("connection", "RECONNECTING");
    } finally {
      inflight--;
    }
  }, 25);
  setInterval(() => {
    if (net.credential) net.clock().catch(() => {});
  }, 5000);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      brakeUp();
      net.api("background", {}).catch(() => {});
      wake?.release?.();
      wake = null;
    } else if (net.credential) {
      net.kick();
      if ("wakeLock" in navigator && enabled) (navigator as any).wakeLock.request("screen").then((w: any) => (wake = w)).catch(() => {});
    }
  });
  void rightAngle;
  if (location.hash.includes("test"))
    (window as any).__glidePhone = {
      reader,
      gestures,
      get state() {
        return state;
      },
      get ready() {
        return ready;
      },
      get id() {
        return playerId;
      },
    };
}


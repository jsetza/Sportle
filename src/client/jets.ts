import {dailyStorageKey} from "./net.ts";
/**
 * Sportle Sky Aces: the TV page (/jets) and the phone flight stick (/jets/phone). Same transport as
 * the other games (authenticated HTTP input + SSE snapshots, reconnect), the same pairing QR, and
 * the same phone setup style as Sky Glide (whose yoke reader it reuses). Flight, guns, missiles,
 * damage, the storm and placings all run on the server; the phone sends the stick ~40 times a
 * second with held buttons, and presses (missile, flares, switch, roll) with ids applied once.
 * Play is family friendly: jets burst into smoke and every pilot ejects under a parachute.
 */
import { getAccount } from "./account.ts";
import { Connection } from "./net.ts";
import { BOT_LEVELS, CRATE_NAMES, FACTIONS, MAPS, MODES, SECONDARIES, TIMES, TUNING, WEAPON_NAMES, WEAPON_SHORT, ordinal } from "../shared/jets.ts";
import type { Aces, Jet, Mode } from "../shared/jets.ts";
import { AIRFRAMES, JET_TYPES } from "../shared/aircraft.ts";
import type { JetType } from "../shared/aircraft.ts";
import { DEFAULT_YOKE, YokeGestures, YokeReader, learnYoke, upOf } from "../shared/glideyoke.ts";
import type { Sensitivity, Vec3, YokeProfile } from "../shared/glideyoke.ts";
import { OUTFITS, cleanGear } from "../shared/types.ts";
import type { Input } from "../shared/types.ts";
import { wrap } from "../shared/motion.ts";
import { JetScene, JET_VIEW_LABELS, friendly } from "./jetscene.ts";
import type { HudView, JetView } from "./jetscene.ts";
import { QUALITY_LABELS } from "./renderer.ts";
import type { QualityPref } from "./renderer.ts";
import { drawQR } from "./qr.ts";
import { mountSound } from "./soundpanel.ts";

void getAccount;
const app = document.querySelector<HTMLDivElement>("#app")!;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const lastWrite = new Map<string, string>();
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
const rgb = (c: readonly number[]) => `rgb(${c.map((v) => Math.round(Math.min(1, v) * 255)).join(",")})`;
const paint = (j: Pick<Jet, "color">) => FACTIONS[j.color % FACTIONS.length] ?? FACTIONS[0];
const dot = (c: readonly number[]) => `<svg class="kdot" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="5" fill="${rgb(c)}"/></svg>`;
/** A meter 0..1 as SVG (the page's CSP forbids inline style attributes). */
const meter = (cls: string, k: number) => `<svg class="${cls}" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect class="bg" width="100" height="10"/><rect width="${(Math.max(0, Math.min(1, k)) * 100).toFixed(1)}" height="10"/></svg>`;
const clock = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;
/** Health and armour as two bars (and a shield pip). */
function bars(j: Jet) {
  const f = AIRFRAMES[j.type];
  const hp = Math.max(0, j.hp) / f.hp,
    ar = Math.max(0, j.armor) / Math.max(1, f.armor);
  return `<div class="jbars">${meter("jbar arm", ar)}${meter("jbar hp" + (hp < 0.35 ? " low" : ""), hp)}${j.shield ? `<b class="jshield">SHIELD</b>` : ""}</div>`;
}
/** Weapon, ammo, flares and boost in one line. */
function weaponLine(j: Jet) {
  const total = j.ammo[j.weapon];
  const others = SECONDARIES.filter((k) => k !== j.weapon && j.ammo[k] > 0).map((k) => `${WEAPON_SHORT[k]} ${j.ammo[k]}`);
  return `<span class="jw">${esc(WEAPON_NAMES[j.weapon])} <b>${total}</b></span>${others.length ? `<small>${others.join(" · ")}</small>` : ""}<span class="jf">FLARES <b>${j.flares}</b></span>${meter("jboost", j.boost)}`;
}
function lockLine(j: Jet) {
  if (j.warn !== null) return `<b class="jwarn">MISSILE ${dirWord(j.warn)} · ${(j.warnD / 1000).toFixed(1)} km</b>`;
  if (j.lockedBy > 0) return `<b class="jwarn soft">SOMEONE IS LOCKING YOU</b>`;
  if (j.lock.locked) return `<b class="jlocked">LOCKED · FIRE!</b>`;
  if (j.lock.target) return `<b class="jlocking">LOCKING ${Math.round(j.lock.k * 100)}%</b>`;
  if (j.weapon === "heat" || j.weapon === "radar") return `<small>${j.weapon === "heat" ? "Get behind a jet to lock" : "Keep a jet in front to lock"}</small>`;
  return "";
}
/** A bearing (rad, + right, 0 ahead) in words. */
function dirWord(b: number) {
  const d = ((b * 180) / Math.PI + 360) % 360;
  return d < 30 || d > 330 ? "AHEAD" : d < 150 ? "RIGHT" : d < 210 ? "BEHIND" : "LEFT";
}
/** The map in a box: storm circle, next circle, jets, crates. */
function minimap(a: Aces, mine: string[]) {
  const W = 180,
    R = a.radius * 1.08;
  const X = (x: number) => (W / 2 + ((x - a.cx) / R) * (W / 2)).toFixed(1),
    Y = (z: number) => (W / 2 + ((z - a.cz) / R) * (W / 2)).toFixed(1);
  const sc = (r: number) => ((r / R) * (W / 2)).toFixed(1);
  let s = `<circle cx="${W / 2}" cy="${W / 2}" r="${W / 2 - 1}" fill="rgba(10,14,24,.55)" stroke="rgba(255,255,255,.35)"/>`;
  const z = a.zone;
  if (z) {
    s += `<circle cx="${X(z.x)}" cy="${Y(z.z)}" r="${sc(z.r)}" fill="none" stroke="#c48bff" stroke-width="2"/>`;
    if (z.shrinking || z.left > 0) s += `<circle cx="${X(z.nx)}" cy="${Y(z.nz)}" r="${sc(z.nr)}" fill="none" stroke="#fff" stroke-width="1" stroke-dasharray="3 3"/>`;
  }
  for (const c of a.crates) if (c.until <= a.clock) s += `<rect x="${(+X(c.x) - 2.5).toFixed(1)}" y="${(+Y(c.z) - 2.5).toFixed(1)}" width="5" height="5" fill="${c.drop ? "#ff6b3d" : "#ebf538"}"/>`;
  const me = a.jets.filter((j) => mine.includes(j.id));
  for (const j of a.jets) {
    if (j.down || j.out || j.waiting) continue;
    const own = mine.includes(j.id);
    const fr = me.some((m) => friendly(a, m, j));
    const col = own ? "#fff" : fr ? "#5aff8c" : "#ff5040";
    if (own) s += `<g transform="translate(${X(j.x)} ${Y(j.z)}) rotate(${((j.h * 180) / Math.PI + 90).toFixed(0)})"><path d="M0 -7 L5 5 L0 2 L-5 5 Z" fill="${col}" stroke="#000"/></g>`;
    else s += `<circle cx="${X(j.x)}" cy="${Y(j.z)}" r="3" fill="${col}"/>`;
  }
  return `<svg viewBox="0 0 ${W} ${W}" aria-hidden="true">${s}</svg>`;
}

if (location.pathname === "/jets/phone") phone();
else tv();

// ——————————————————————————— TV ———————————————————————————
function tv() {
  const jetPick = (name: string) => `<div class="difficulty" role="radiogroup" aria-label="${name}">` + "";
  void jetPick;
  app.innerHTML = `<canvas id="court" aria-label="3D sky battle"></canvas>
<header class="topbar"><span></span><nav><a class="link" href="/unlimited" id="allGames">All games</a><button class="link" id="music">Music</button><button class="link" id="view" title="Change camera (V)">View: Chase</button><button class="link" id="layout" title="Split screen or one shared view">Screen: Split</button><button class="link" id="quality" title="Graphics quality (saved in this browser)">Graphics: Auto</button><button class="link" id="settingsOpen">Music &amp; sound</button><button class="link" id="sound">Sound on</button><button class="link" id="howtoOpen">How to fly</button><button class="link" id="fullscreen">Fullscreen</button></nav></header>
<aside class="panel" id="panel">
  <div class="wordmark" aria-label="Sportle"><span><b>SPORT</b>LE</span><i></i></div>
  <p class="tagline">Sky Aces. <b>Your phone is the flight stick.</b></p>
  <div id="setup">
    <div class="step" id="stepPlayers">
      <a class="link back" href="/unlimited">← All games</a>
      <h2 class="stephead">Who's flying?</h2>
      <button class="choice" id="goSingle"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg><span><b>Single player</b><small>Battle royale vs bots · Duel a bot · Training</small></span><i>→</i></button>
      <button class="choice" id="goMulti"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="8" r="3.4"/><circle cx="16.5" cy="8.5" r="3"/><path d="M2 21c1-3.6 3.4-5.4 6-5.4s5 1.8 6 5.4M14 15.8c2.6-.4 5.6 1 7 5.2"/></svg><span><b>Multiplayer</b><small>Up to 8 phones · split screen up to 4 · online with another home</small></span><i>→</i></button>
      <button class="choice" id="goWatch"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/></svg><span><b>Join another home's game</b><small>Online: this TV shows your own phones' views</small></span><i>→</i></button>
    </div>
    <div class="step hidden" id="stepWatch">
      <button class="link back" id="backWatch">← Back</button>
      <h2 class="stephead">Join online</h2>
      <label for="watchCode">Room code from the other TV</label><input id="watchCode" maxlength="6" autocomplete="off" placeholder="ABC123">
      <button class="cta" id="watchGo">Join with this TV <span>→</span></button>
      <p class="fine">This screen gets its own QR. Phones that scan it fly in the same match and are shown here.</p>
    </div>
    <div class="step hidden" id="stepOptions">
      <button class="link back" id="backPlayers">← Single / Multiplayer</button>
      <h2 class="stephead" id="optHead">Single player</h2>
      <div class="difficulty" role="radiogroup" aria-label="Mode"><span>Mode</span>${MODES.map((m, i) => `<input type="radio" name="jmode" id="jm-${m.id}" value="${m.id}" ${i === 0 ? "checked" : ""}><label for="jm-${m.id}">${m.name}</label>`).join("")}</div>
      <p class="fine" id="modeHint"></p>
      <div class="difficulty mappick" role="radiogroup" aria-label="Map"><span>Map</span>${MAPS.map((m, i) => `<input type="radio" name="jmap" id="jp-${m.id}" value="${m.id}" ${i === 0 ? "checked" : ""}><label for="jp-${m.id}">${m.name}</label>`).join("")}</div>
      <div class="difficulty" role="radiogroup" aria-label="Time of day"><span>Time</span>${TIMES.map((t) => `<input type="radio" name="jtime" id="jt-${t.id}" value="${t.id}" ${t.id === "sunset" ? "checked" : ""}><label for="jt-${t.id}">${t.name}</label>`).join("")}</div>
      <div class="difficulty" role="radiogroup" aria-label="Squads" id="squadRow"><span>Squads</span><input type="radio" name="jsq" id="jq-solo" value="solo" checked><label for="jq-solo">Solo</label><input type="radio" name="jsq" id="jq-duos" value="duos"><label for="jq-duos">Duos</label></div>
      <div class="difficulty" role="radiogroup" aria-label="Bots" id="botsRow"><span>Bots</span>${[3, 7, 11, 15].map((n) => `<input type="radio" name="jbots" id="jn-${n}" value="${n}" ${n === 11 ? "checked" : ""}><label for="jn-${n}">${n}</label>`).join("")}</div>
      <div class="difficulty" role="radiogroup" aria-label="Bot level" id="levelRow"><span>Level</span>${BOT_LEVELS.map((b) => `<input type="radio" name="jlevel" id="jv-${b.id}" value="${b.id}" ${b.id === "veteran" ? "checked" : ""}><label for="jv-${b.id}">${b.name}</label>`).join("")}</div>
      <div class="difficulty" role="radiogroup" aria-label="Rounds" id="bestRow"><span>Rounds</span><input type="radio" name="jbest" id="jb-3" value="3" checked><label for="jb-3">Best of 3</label><input type="radio" name="jbest" id="jb-5" value="5"><label for="jb-5">Best of 5</label><input type="checkbox" id="jPickups"><label for="jPickups">Pickups</label></div>
      <div class="difficulty" role="radiogroup" aria-label="Teams" id="teamRow"><span>Teams</span><input type="radio" name="jteam" id="jz-2" value="2" checked><label for="jz-2">2 v 2</label><input type="radio" name="jteam" id="jz-4" value="4"><label for="jz-4">4 v 4</label></div>
      <div class="difficulty" role="radiogroup" aria-label="Screen" id="screenRow"><span>Screen</span><input type="radio" name="jscreen" id="js-split" value="split" checked><label for="js-split">Split screen</label><input type="radio" name="jscreen" id="js-shared" value="shared"><label for="js-shared">One shared view</label></div>
      <button class="cta" id="create">Create the match <span>→</span></button>
      <p class="fine" id="firstTime">New to flying? Try <b>Training</b> first: a two-minute lesson with harmless drones.</p>
      <p class="fine">No app to install. Scan, hold your phone sideways like a flight stick, fly. No phone? Add a keyboard pilot in the room.</p>
    </div>
  </div>
  <div id="lobby" class="hidden">
    <div class="eyebrow" id="connection">Connecting</div>
    <div id="pairing" class="pairing"><div class="qrtile"><canvas id="qr" class="qr"></canvas></div><div><small>Room code</small><div class="roomcode" id="roomcode"></div><p class="fine" id="pairHint">Scan with your phone camera.</p><button class="link" id="refreshPair">Refresh pairing link</button></div></div>
    <div class="opts" id="matchOpts"><div class="optrow"><span>Map</span><div class="seg" id="mapSeg">${MAPS.map((m) => `<button data-v="${m.id}">${m.name.split(" ").slice(-1)[0]}</button>`).join("")}</div></div><div class="optrow"><span>Time</span><div class="seg" id="timeSeg">${TIMES.map((t) => `<button data-v="${t.id}">${t.name}</button>`).join("")}</div></div><div class="optrow"><span>Mode</span><div class="seg" id="modeSeg">${MODES.map((m) => `<button data-v="${m.id}">${m.name.replace("Battle ", "").replace("Team ", "").replace("1v1 ", "")}</button>`).join("")}</div></div></div>
    <h3 class="bhead">Pilots <small id="lobbyHint"></small></h3>
    <ol id="pilots" class="border"></ol>
    <div class="row"><button class="link" id="addKey">+ Add a keyboard pilot</button><select id="keyJet" aria-label="Keyboard pilot's jet">${JET_TYPES.map((t) => `<option value="${t}">${AIRFRAMES[t].name}</option>`).join("")}</select></div>
    <div class="bcontrols"><button id="start" class="cta">Start <span>→</span></button><div class="row inplay"><button id="pause" class="ghost">Pause</button><button id="resume" class="ghost">Resume</button><button id="toLobby" class="ghost">Change match</button></div></div>
    <button id="leave" class="link">← Leave</button>
  </div>
  <div id="error" role="alert"></div>
</aside>
<button class="paneltab" id="panelToggle" aria-controls="panel">Room</button>
<div class="khud jhud" id="jhud" aria-live="polite"></div>
<div class="kmap jmap hidden" id="jmap"></div>
<div class="jfeed hidden" id="jfeed" aria-live="polite"></div>
<div class="jzone hidden" id="jzone"></div>
<div class="jlesson hidden" id="jlesson"></div>
<div class="kcount hidden" id="jcount" aria-live="assertive"></div>
<div class="message" id="message" aria-live="polite">Pick single player or multiplayer to start.</div>
<div class="gameover kresults hidden" id="results" role="dialog" aria-labelledby="resTitle"><small id="resSmall">RESULTS</small><h2 id="resTitle">Champion</h2><table id="resTable"></table><p class="fine" id="resNote"></p><div class="row"><button class="cta" id="again">Fly again <span>→</span></button><button class="ghost" id="resLobby">Change match</button></div></div>
<dialog id="howto"><h2>How to fly</h2><ol><li><b>Create a match</b> and scan the QR with each phone (up to 8). Pick a name, a jet (Swift: fast and agile · Talon: all-rounder · Bulwark: tough, more missiles) and a paint.</li><li><b>Hold the phone sideways</b>, screen toward you, like a flight stick. Set the centre, then tilt left, right, forward and back once. Saved on the phone for next time.</li><li><b>Bank</b> by turning the phone like a wheel; <b>dive</b> by tipping the top edge away, <b>climb</b> by tipping it toward you. A gentle nudge keeps you off the ground (on by default).</li><li><b>Right thumb: FIRE GUNS</b> (hold; they overheat) and <b>MISSILE</b> (tap when LOCKED). <b>SWITCH</b> changes missiles. <b>Left thumb: AFTERBURNER</b> (hold), <b>AIR BRAKE</b> (hold, turn tighter) and <b>FLARES</b> (tap to fool a heat-seeker).</li><li><b>Missiles:</b> heat-seekers lock from behind; radar missiles from any angle (break with a hard turn). Pickups float in the sky: missiles, repair, shield, flares, boost and overdrive.</li><li><b>Battle Royale:</b> the storm shrinks the safe zone. Stay inside. Last jet flying wins. Every pilot ejects with a parachute.</li><li><b>No phone?</b> Add a keyboard pilot: WASD/arrows (W/Up = dive), Space = guns, F = missile, Q = switch, Shift = afterburner, B = air brake, E = flares, R = barrel roll, C = look at target, V = camera. Mouse: left button guns, right button missile.</li></ol><p class="fine">Phone sensors read how far you turn and tip the phone, not its exact position. The stick is smoothed a little on the phone and on the server.</p><button class="cta" id="howtoClose">Got it</button></dialog>`;
  let scene: JetScene;
  try {
    scene = new JetScene($<HTMLCanvasElement>("court"));
  } catch (e) {
    error(e);
    return;
  }
  scene.preview = true;
  if (location.hash.includes("test")) (window as any).__jetScene = scene;
  const qualityLabel = () => {
    const r = scene.gl;
    $("quality").textContent = "Graphics: " + QUALITY_LABELS[r.pref] + (r.pref === "auto" ? " (" + QUALITY_LABELS[r.quality] + ")" : "");
  };
  const askQ = params.get("quality") as QualityPref | null;
  if (askQ && askQ in QUALITY_LABELS) scene.gl.setQuality(askQ);
  qualityLabel();
  setInterval(qualityLabel, 2000);
  $("quality").onclick = () => {
    const order: QualityPref[] = ["auto", "high", "medium", "low"];
    scene.gl.setQuality(order[(order.indexOf(scene.gl.pref) + 1) % order.length]);
    qualityLabel();
  };
  if (!scene.gl.webgl2) put("message", "Sky Aces needs WebGL2 · try an up-to-date Chrome, Safari, Edge or Firefox");
  let cur: Aces | null = null;
  let host = false,
    watching = false,
    pair = "",
    publicOrigin: string | null = null;
  let displayId = "host";
  let players: "single" | "multi" = "single";
  const step = (id: string) => document.querySelectorAll(".step").forEach((el) => el.classList.toggle("hidden", el.id !== id));
  const pick = (name: string, fallback: string) => document.querySelector<HTMLInputElement>(`input[name=${name}]:checked`)?.value || fallback;
  const syncOptions = () => {
    const mode = pick("jmode", "royale") as Mode;
    $("modeHint").textContent = MODES.find((m) => m.id === mode)!.note;
    $("squadRow").classList.toggle("hidden", mode !== "royale");
    $("botsRow").classList.toggle("hidden", mode !== "royale");
    $("levelRow").classList.toggle("hidden", mode === "training" || mode === "free");
    $("bestRow").classList.toggle("hidden", mode !== "duel");
    $("teamRow").classList.toggle("hidden", mode !== "team");
    $("firstTime").classList.toggle("hidden", !!localStorage.getItem("jets-trained") || mode === "training");
    if (!cur) scene.setMap(pick("jmap", "archipelago"), pick("jtime", "sunset") as any);
  };
  const options = (p: "single" | "multi") => {
    players = p;
    $("optHead").textContent = p === "single" ? "Single player" : "Multiplayer";
    $("screenRow").classList.toggle("hidden", p === "single");
    syncOptions();
    step("stepOptions");
  };
  $("goSingle").onclick = () => options("single");
  $("goMulti").onclick = () => options("multi");
  $("goWatch").onclick = () => step("stepWatch");
  $("backWatch").onclick = () => step("stepPlayers");
  $("backPlayers").onclick = () => step("stepPlayers");
  document.querySelectorAll("input[name=jmode], input[name=jmap], input[name=jtime]").forEach((r) => r.addEventListener("change", syncOptions));
  syncOptions();
  $("howtoOpen").onclick = () => $<HTMLDialogElement>("howto").showModal();
  $("howtoClose").onclick = () => $<HTMLDialogElement>("howto").close();
  $("fullscreen").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  $("panelToggle").onclick = () => document.body.classList.toggle("panel-open");
  // ——— Camera and layout ———
  const VIEWS: JetView[] = ["chase", "cockpit", "missile", "cinematic"];
  const setView = (v: JetView) => {
    scene.viewMode2 = v;
    $("view").textContent = "View: " + JET_VIEW_LABELS[v];
    try {
      localStorage.setItem("jets-view", v);
    } catch {}
  };
  setView(VIEWS.includes(localStorage.getItem("jets-view") as JetView) ? (localStorage.getItem("jets-view") as JetView) : "chase");
  $("view").onclick = () => setView(VIEWS[(VIEWS.indexOf(scene.viewMode2) + 1) % VIEWS.length]);
  $("layout").onclick = () => {
    if (!cur) return;
    net.api("jets/layout", { shared: !cur.shared }).catch(error);
  };
  const music = mountSound({ scene, musicBtn: $("music"), soundBtn: $("sound"), openBtn: $("settingsOpen"), sfxNote: "jet engines, lock tones, guns, explosions" });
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
      const url = publicOrigin + "/jets/phone?room=" + net.room + "#pair=" + pair;
      try {
        drawQR(qr, url);
        qr.classList.remove("hidden");
        $("pairHint").textContent = (watching ? "This home's phones scan this QR. " : "Everyone here scans this one QR (up to 8 phones). ") + "Another home joins online with code " + net.room + ".";
      } catch (e) {
        $("pairHint").textContent = String(e);
      }
    } else {
      $("pairHint").textContent = "Phone pairing needs HTTPS. Run npm run tunnel (or deploy and set PUBLIC_ORIGIN). Localhost is only a desktop preview; a keyboard pilot works here.";
      $("pairHint").classList.add("notice");
    }
  }
  function entered() {
    $("setup").classList.add("hidden");
    $("lobby").classList.remove("hidden");
    document.body.classList.add("in-room");
    scene.preview = false;
    pairing();
    net.clock().catch(error);
    net.stream();
  }
  act("create", async () => {
    const mode = pick("jmode", "royale") as Mode;
    const r = await net.api("create", {
      game: "jets",
      mode,
      map: pick("jmap", "archipelago"),
      time: pick("jtime", "sunset"),
      squads: pick("jsq", "solo"),
      level: pick("jlevel", "veteran"),
      bots: params.has("bots") ? Number(params.get("bots")) : mode === "duel" ? 1 : mode === "team" ? 3 : Number(pick("jbots", "11")),
      best: Number(pick("jbest", "3")),
      pickups: mode === "duel" ? $<HTMLInputElement>("jPickups").checked : true,
      teamSize: Number(pick("jteam", "2")),
      shared: players === "multi" && pick("jscreen", "split") === "shared",
    });
    net.room = r.code;
    net.credential = r.credential;
    host = true;
    pair = r.pair;
    publicOrigin = r.publicOrigin;
    displayId = r.displayId || "host";
    if (mode === "training") localStorage.setItem("jets-trained", "1");
    sessionStorage.setItem(dailyStorageKey("jets-host"), JSON.stringify({ room: r.code, credential: r.credential, pair: r.pair, displayId }));
    render(r.state);
    entered();
  });
  async function watch(code: string) {
    const room = code.trim().toUpperCase();
    if (!/^[A-F0-9]{6}$/.test(room)) throw Error("Enter the six-character room code from the other TV.");
    net.room = room;
    const r = await net.api("join", { role: "display" });
    net.credential = r.credential;
    pair = r.pair;
    displayId = r.displayId;
    watching = true;
    publicOrigin = r.publicOrigin ?? publicOrigin;
    sessionStorage.setItem(dailyStorageKey("jets-watch"), JSON.stringify({ room, credential: r.credential, pair, displayId }));
    render(r.state);
    entered();
  }
  act("watchGo", () => watch($<HTMLInputElement>("watchCode").value));
  try {
    const saved = JSON.parse(sessionStorage.getItem(dailyStorageKey("jets-host")) || "null") ?? JSON.parse(sessionStorage.getItem(dailyStorageKey("jets-watch")) || "null");
    if (saved?.room && saved.credential) {
      net.room = saved.room;
      net.credential = saved.credential;
      pair = saved.pair;
      displayId = saved.displayId || "host";
      host = !!sessionStorage.getItem(dailyStorageKey("jets-host"));
      watching = !host;
      entered();
    } else if (params.get("watch")) watch(params.get("watch")!).catch(error);
  } catch {}
  net.onStatus = (s) => put("connection", esc(s) + " · " + net.room + (watching ? " · online guest screen" : ""));
  net.onGone = () => {
    sessionStorage.removeItem(dailyStorageKey("jets-host"));
    sessionStorage.removeItem(dailyStorageKey("jets-watch"));
    location.reload();
  };
  net.onState = (s) => {
    if (s.game === "jets") render(s.state as Aces, (s as { serverTime?: number }).serverTime);
  };
  act("refreshPair", async () => {
    pair = (await net.api("pair", {})).pair;
    pairing();
  });
  act("start", () => net.api(cur?.phase === "results" ? "jets/again" : "start", {}));
  act("again", () => net.api("jets/again", {}));
  act("resLobby", () => net.api("jets/lobby", {}));
  act("toLobby", () => net.api("jets/lobby", {}));
  act("pause", () => net.api("pause", {}));
  act("resume", () => net.api("resume", {}));
  act("leave", () => {
    sessionStorage.removeItem(dailyStorageKey("jets-host"));
    sessionStorage.removeItem(dailyStorageKey("jets-watch"));
    net.stop();
    location.href = "/jets";
  });
  const opt = (sel: string, key: string) =>
    document.querySelectorAll<HTMLButtonElement>(sel + " button").forEach((b) => (b.onclick = () => net.api("jets/options", { [key]: b.dataset.v }).catch(error)));
  opt("#mapSeg", "map");
  opt("#timeSeg", "time");
  opt("#modeSeg", "mode");
  // ——— Keyboard pilot (no phone) ———
  const kb = { id: "", seq: 1, missileId: 0, flareId: 0, switchId: 0, rollId: 0, keys: new Set<string>(), mouse: false };
  try {
    const k = JSON.parse(sessionStorage.getItem("jets-kb") || "null");
    if (k?.room === net.room && k.id) kb.id = k.id;
  } catch {}
  act("addKey", async () => {
    if (kb.id) {
      await net.api("jets/keyboard", { remove: true, id: kb.id });
      kb.id = "";
      sessionStorage.removeItem("jets-kb");
      return;
    }
    const r = await net.api("jets/keyboard", { name: "Keyboard", color: 1, jet: $<HTMLSelectElement>("keyJet").value });
    kb.id = r.id;
    sessionStorage.setItem("jets-kb", JSON.stringify({ room: net.room, id: r.id }));
  });
  const typing = (e: Event) => e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
  addEventListener("keydown", (e) => {
    if (typing(e)) return;
    if (e.code === "KeyV") setView(VIEWS[(VIEWS.indexOf(scene.viewMode2) + 1) % VIEWS.length]);
    if (!kb.id) return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
    if (!e.repeat) {
      if (e.code === "KeyF") kb.missileId++;
      if (e.code === "KeyE") kb.flareId++;
      if (e.code === "KeyQ") kb.switchId++;
      if (e.code === "KeyR") kb.rollId++;
    }
    kb.keys.add(e.code);
  });
  addEventListener("keyup", (e) => kb.keys.delete(e.code));
  addEventListener("blur", () => {
    kb.keys.clear();
    kb.mouse = false;
  });
  $("court").addEventListener("mousedown", (e) => {
    if (!kb.id) return;
    if (e.button === 0) kb.mouse = true;
    if (e.button === 2) kb.missileId++;
  });
  addEventListener("mouseup", (e) => {
    if (e.button === 0) kb.mouse = false;
  });
  $("court").addEventListener("contextmenu", (e) => kb.id && e.preventDefault());
  let kbBank = 0,
    kbPitch = 0,
    kbInflight = false;
  setInterval(() => {
    if (!kb.id || !net.credential || kbInflight) return;
    const k = kb.keys;
    const bank = (k.has("ArrowRight") || k.has("KeyD") ? 1 : 0) - (k.has("ArrowLeft") || k.has("KeyA") ? 1 : 0);
    const pitch = (k.has("ArrowUp") || k.has("KeyW") ? 1 : 0) - (k.has("ArrowDown") || k.has("KeyS") ? 1 : 0);
    kbBank += (bank - kbBank) * 0.3;
    kbPitch += (pitch * 0.85 - kbPitch) * 0.3;
    kbInflight = true;
    net
      .api("jets/key", {
        id: kb.id,
        seq: kb.seq++,
        mx: +kbBank.toFixed(3),
        mz: +kbPitch.toFixed(3),
        fire: k.has("Space") || kb.mouse,
        burner: k.has("ShiftLeft") || k.has("ShiftRight"),
        brake: k.has("KeyB") || k.has("ControlLeft"),
        look: k.has("KeyC"),
        missileId: kb.missileId,
        flareId: kb.flareId,
        switchId: kb.switchId,
        rollId: kb.rollId,
        assist: true,
      })
      .catch(() => {})
      .finally(() => (kbInflight = false));
  }, 33);
  // ——— HUD per view ———
  let rects: HudView[] = [];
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
    $("jhud").innerHTML = rects
      .map(
        (q, i) =>
          `<div class="kview jview${rects.length > 1 ? " small" : ""}${rects.length >= 3 ? (q.x > 40 ? " quad qright" : " quad qleft") : ""}" id="jview${i}"><div class="kplace" id="jplace${i}"></div><div class="jtop" id="jtop${i}"></div><div class="jstat" id="jstat${i}"></div><div class="jweap" id="jweap${i}"></div><div class="jlock" id="jlock${i}"></div><div class="kwait hidden" id="jwait${i}"></div><div class="tcall kcall hidden" id="jcall${i}"></div></div>`,
      )
      .join("");
    rects.forEach((q, i) => {
      const s = document.getElementById("jview" + i)!.style;
      s.left = q.x + "px";
      s.top = q.y + "px";
      s.width = q.w + "px";
      s.height = q.h + "px";
    });
    lastWrite.clear();
    if (cur) hudState(cur);
  }
  function hudState(a: Aces) {
    const flying = a.phase === "play" || a.phase === "countdown" || a.phase === "round";
    const left = a.jets.filter((j) => !j.out && !j.waiting).length;
    rects.forEach((q, i) => {
      const j = q.id === "shared" ? undefined : a.jets.find((x) => x.id === q.id);
      if (!j || !flying || j.waiting) {
        for (const p of ["jplace", "jtop", "jstat", "jweap", "jlock"]) put(p + i, "");
        $("jwait" + i)?.classList.add("hidden");
        return;
      }
      put(
        "jplace" + i,
        a.mode === "royale"
          ? `<b>${left}</b><small> jets left</small>`
          : a.mode === "duel"
            ? `<b>${j.wins}</b><small> – ${Math.max(0, ...a.jets.filter((x) => x.id !== j.id).map((x) => x.wins))} · round ${a.round}</small>`
            : a.mode === "team"
              ? `<b>${a.teamScore[j.team as 0 | 1] ?? 0}</b><small> – ${a.teamScore[(1 - j.team) as 0 | 1] ?? 0} · first to ${a.target}</small>`
              : "",
      );
      put("jtop" + i, `<span>${Math.round(j.v * 3.6)} <small>km/h</small></span><span>${Math.round(j.y)} <small>m</small></span>${j.kills ? `<span>✈ ${j.kills}</span>` : ""}`);
      put("jstat" + i, j.down || j.out ? `<b class="jdown">${j.out ? "OUT · SPECTATING" : j.respawn > 0 ? "BACK IN " + Math.ceil(j.respawn) : j.relaunch > 0 ? "RE-LAUNCH IN " + Math.ceil(j.relaunch) : "PARACHUTE OPEN"}</b>` : bars(j));
      put("jweap" + i, j.down || j.out ? "" : weaponLine(j));
      put("jlock" + i, j.down || j.out ? "" : lockLine(j));
      $("jwait" + i)?.classList.toggle("hidden", !j.auto);
      if (j.auto) put("jwait" + i, `Autopilot is flying for ${esc(j.name)} · ${j.kb ? "press a key" : "rejoin with the same phone"} to take over`);
    });
    for (const c of a.callouts) {
      if (shownCall.has(c.who) && shownCall.get(c.who)! >= c.at) continue;
      shownCall.set(c.who, c.at);
      let i = rects.findIndex((q) => q.id === c.who);
      if (i < 0 && (c.who === "*" || (rects.length === 1 && rects[0].id === "shared"))) i = 0;
      if (i < 0) continue;
      const el = $("jcall" + i);
      if (!el) continue;
      const who = rects[i].id === "shared" && c.who !== "*" ? a.jets.find((f) => f.id === c.who)?.name ?? "" : "";
      el.className = "tcall kcall kind-" + (c.kind || "good");
      el.innerHTML = `<div class="callout-name">${esc(c.text)}</div>${who ? `<div class="callout-why"><i></i>${esc(who)}</div>` : ""}`;
      if (c.kind === "down" || /SPLASH|TAKEDOWN|CHAMPION/.test(c.text)) scene.tone(660, 990, 0.25, 0.06, "triangle");
      clearTimeout(callTimers.get(c.who));
      callTimers.set(c.who, window.setTimeout(() => el.classList.add("hidden"), 1600));
    }
  }
  // ——— Rendering the state ———
  let lastCount = 99;
  function render(a: Aces, serverTime?: number) {
    cur = a;
    scene.update(a, serverTime);
    const mine = a.jets.filter((j) => !j.bot && !j.waiting && (j.display || "host") === displayId).map((j) => j.id);
    scene.local = mine;
    scene.shared = a.shared || mine.length > 4;
    $("layout").textContent = "Screen: " + (scene.shared ? "Shared" : "Split");
    if (kb.id && !a.jets.some((j) => j.id === kb.id)) {
      kb.id = "";
      sessionStorage.removeItem("jets-kb");
    }
    const flying = a.phase === "play" || a.phase === "countdown" || a.phase === "round";
    $("addKey").textContent = kb.id ? "− Remove the keyboard pilot" : "+ Add a keyboard pilot";
    $("addKey").classList.toggle("hidden", flying);
    $("keyJet").classList.toggle("hidden", flying || !!kb.id);
    document.body.classList.toggle("playing", flying);
    music.intensity = flying ? 1 : 0;
    $("start").classList.toggle("hidden", !host || flying);
    $("start").innerHTML = (a.phase === "results" ? "Fly again" : a.mode === "training" ? "Start the lesson" : a.mode === "free" ? "Take off" : "Start the match") + " <span>→</span>";
    $("pause").classList.toggle("hidden", !host || !flying || a.paused);
    $("resume").classList.toggle("hidden", !host || !a.paused);
    $("toLobby").classList.toggle("hidden", !host || flying || a.phase === "lobby");
    $("matchOpts").classList.toggle("hidden", !host || flying);
    const segOn = (sel: string, v: string) => document.querySelectorAll<HTMLButtonElement>(sel + " button").forEach((x) => x.classList.toggle("on", x.dataset.v === v));
    segOn("#mapSeg", a.map);
    segOn("#timeSeg", a.time);
    segOn("#modeSeg", a.mode);
    put(
      "pilots",
      a.jets
        .filter((j) => !j.bot || a.phase !== "lobby")
        .map((j) => {
          const status = j.bot
            ? "Bot · " + BOT_LEVELS.find((b) => b.id === j.bot)!.name
            : j.waiting
              ? "flies from the next match"
              : j.kb
                ? "keyboard ✓"
                : !j.connected
                  ? "phone away"
                  : j.auto
                    ? "autopilot"
                    : j.ready
                      ? "ready ✓"
                      : "setting up the phone…";
          const where = j.display && j.display !== displayId ? " · online" : "";
          return `<li><span class="num">${dot(paint(j).body)}</span><b>${esc(j.name)}</b><small>${AIRFRAMES[j.type].name} · ${status}${where}</small></li>`;
        })
        .join("") || `<li class="empty">Scan the QR with a phone to join · up to 8.</li>`,
    );
    const def = MAPS.find((m) => m.id === a.map)!;
    $("lobbyHint").textContent = `${def.name} · ${TIMES.find((t) => t.id === a.time)!.name} · ${MODES.find((m) => m.id === a.mode)!.name}${a.mode === "royale" ? ` · ${a.bots} bots · ${a.squads}` : a.mode === "duel" ? ` · best of ${a.best}` : a.mode === "team" ? ` · ${a.teamSize} v ${a.teamSize}` : ""}`;
    const passing = /^(GO!|Flight lesson|Take off)/.test(a.message) && a.phase === "play" && a.clock > 2.5;
    put("message", passing ? "" : esc(a.message));
    $("message").classList.toggle("hidden", passing || !a.message);
    const cd = a.phase === "countdown" ? Math.ceil(-a.clock) : a.phase === "play" && a.clock < 0.8 ? 0 : -1;
    $("jcount").classList.toggle("hidden", cd < 0 || cd > 3);
    if (cd >= 0 && cd <= 3) {
      put("jcount", cd ? `<b class="n${cd}">${cd}</b><small>${a.mode === "royale" ? "Last jet flying wins" : "Hold the stick level for take-off"}</small>` : `<b class="go">GO!</b>`);
      if (cd !== lastCount) scene.tone(cd ? 440 : 880, cd ? 440 : 880, cd ? 0.18 : 0.5, 0.08, "square");
    }
    lastCount = cd;
    $("jmap").classList.toggle("hidden", !flying);
    if (flying) put("jmap", minimap(a, mine));
    // Kill feed: the last few, friendly words.
    const feed = a.feed.slice(-5);
    $("jfeed").classList.toggle("hidden", !flying || !feed.length);
    put("jfeed", feed.map((f) => `<div class="kind-${f.kind}">${esc(f.text)}</div>`).join(""));
    // Storm timer.
    const z = a.zone;
    $("jzone").classList.toggle("hidden", !z || !flying);
    if (z) put("jzone", z.shrinking ? `<b>STORM CLOSING</b> ${clock(z.left)}` : z.left > 0 ? `ZONE ${z.stage + 1} · shrinks in <b>${clock(z.left)}</b>` : `<b>FINAL CIRCLE</b>`);
    // Training lesson.
    const l = a.lesson;
    $("jlesson").classList.toggle("hidden", !l || !flying);
    if (l) put("jlesson", `<small>LESSON ${Math.min(l.step + 1, l.of)} / ${l.of}</small><b>${esc(l.done ? "Lesson complete!" : l.title)}</b><p>${esc(l.done ? "You're ready for a real match. Try Battle Royale or a Duel." : l.text)}</p>${meter("jprog", l.k)}`);
    hudState(a);
    const over = a.phase === "results";
    $("results").classList.toggle("hidden", !over);
    if (over) {
      const rows = [...a.jets].filter((j) => !j.waiting).sort((x, y) => x.place - y.place);
      put("resSmall", `${def.name.toUpperCase()} · ${MODES.find((m) => m.id === a.mode)!.name.toUpperCase()}`);
      put("resTitle", a.winner ? `${esc(a.winner)}: CHAMPION!` : "Results");
      put(
        "resTable",
        `<thead><tr><th></th><th>Pilot</th><th>Jet</th><th>Takedowns</th><th>Downed</th><th>Damage</th><th>Accuracy</th>${a.mode === "duel" ? "<th>Rounds</th>" : ""}</tr></thead><tbody>${rows
          .map(
            (j) =>
              `<tr class="${j.bot ? "" : "human"}"><td>${j.place || "—"}</td><td>${dot(paint(j).body)}${esc(j.name)}${j.bot ? " <small>BOT</small>" : ""}</td><td>${AIRFRAMES[j.type].name}</td><td>${j.kills}</td><td>${j.deaths}</td><td>${j.damage}</td><td>${j.shots ? Math.round((100 * j.hits) / j.shots) + "%" : "—"}</td>${a.mode === "duel" ? `<td>${j.wins}</td>` : ""}</tr>`,
          )
          .join("")}</tbody>`,
      );
      put("resNote", "Every pilot ejected safely. Good flying!");
      $("again").classList.toggle("hidden", !host);
      $("resLobby").classList.toggle("hidden", !host);
    }
  }
  setInterval(() => cur && hudState(cur), 500);
  void CRATE_NAMES;
}

// ——————————————————————————— PHONE ———————————————————————————
function phone() {
  app.innerHTML = `<div class="phone kphone gphone jphone"><header class="phead"><div class="logo"><b>Sport</b>le</div><span class="pstat"><span>STICK</span>·<i class="dot" id="pDot"></i><span id="connection">NOT CONNECTED</span></span></header>
<div id="join" class="card"><div class="ruler" aria-hidden="true"></div><h1>A flight stick.<br>In your hands.</h1><p>Hold your phone sideways. Turn it to bank, tip it to dive and climb. Thumbs on the buttons.</p><div class="number">01 / SCRAMBLE</div><label for="code">Room code</label><input id="code" maxlength="6" autocomplete="off" placeholder="ABC123"><label for="nickname">Your name</label><input id="nickname" maxlength="16" placeholder="Pilot"><label for="outfit">Outfit</label><select id="outfit">${OUTFITS.map((o) => `<option value="${o.id}">${o.name}</option>`).join("")}</select><label for="jet">Jet</label><select id="jet">${JET_TYPES.map((t) => `<option value="${t}">${AIRFRAMES[t].name} · ${AIRFRAMES[t].note}</option>`).join("")}</select><label for="paint">Paint</label><select id="paint">${FACTIONS.map((f, i) => `<option value="${i}">${f.name}</option>`).join("")}</select><button class="full" id="connect">Join the match</button></div>
<div id="turn" class="kturn hidden"><svg viewBox="0 0 120 80" aria-hidden="true"><rect x="40" y="8" width="40" height="64" rx="8" fill="none" stroke="#ebf538" stroke-width="4"/><path d="M92 40 a34 34 0 0 1 -34 34" fill="none" stroke="#fff" stroke-width="3"/><path d="M52 70 l6 4 -2 6" fill="none" stroke="#fff" stroke-width="3"/></svg><b>Turn your phone sideways</b><small>Hold it like a flight stick, screen toward you. Either way round works.</small></div>
<div id="controls" class="hidden">
<section id="setup" class="setup ksetup"><div class="stephead"><span class="stepno"><b id="stepNo">01</b> / 04</span><span class="dashes" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="steptag" id="stepTag">MOTION</span></div><div class="eyebrow hidden" id="welcomeBack">WELCOME BACK · YOUR STICK IS SAVED</div><div class="kcols"><div><h2 class="big" id="stepTitle">Turn on motion.</h2><p class="lead" id="stepText"></p></div><div class="kgauge" id="sGauge"></div></div>
<button class="hold" id="hold"><span class="htop"><b id="holdLabel">TAP TO START</b><small id="holdHint">TURNS ON MOTION</small></span><span class="segs" id="holdSegs"></span></button>
<button class="linkbig hidden" id="skipRange">Skip: use my saved stick</button><button class="linkbig hidden" id="useTouch">No motion? Use touch controls</button><div class="savedcard hidden" id="savedCard"><span class="savedtick">✓</span><b>Saved on this phone</b><small>Next time: set the centre and you're in (or tap Skip).</small></div></section>
<div id="fly" class="krace grace jrace hidden">
  <div class="jcol left">
    <button class="kbtn jburn" id="burnBtn"><b>AFTER&shy;BURNER</b><small id="pBoost">hold</small></button>
    <div class="jrow"><button class="kbtn jsmall jbrake" id="brakeBtn"><b>AIR BRAKE</b><small>hold</small></button><button class="kbtn jsmall jflare" id="flareBtn"><b>FLARES</b><small id="pFlares">tap</small></button></div>
  </div>
  <div class="kmid">
    <div class="ktop"><div class="kplacep" id="pPlace">—</div><button class="kpause" id="menuBtn" aria-label="Menu">❚❚</button><div class="klapp" id="pZone"></div></div>
    <div class="jpbars" id="pBars"></div>
    <div class="gatt" id="pAtt"></div>
    <div class="gpad hidden" id="pPad"><i id="pKnob"></i><small>Drag: left/right = bank · up = dive · down = climb</small></div>
    <div class="jplock" id="pLock"></div>
    <div class="kstatus" id="pStatus">Waiting for the match to start</div>
    <div class="jspec hidden" id="pSpec"><button class="ghost" id="nextBtn">Watch next</button><button class="ghost" id="cheerBtn">Cheer 🎉</button></div>
  </div>
  <div class="jcol right">
    <button class="kbtn jfire" id="fireBtn"><b>FIRE GUNS</b><small id="pHeat">hold</small></button>
    <div class="jrow"><button class="kbtn jsmall jmissile" id="missileBtn"><b>MISSILE</b><small id="pAmmo">tap</small></button><button class="kbtn jsmall jswitch" id="switchBtn"><b>SWITCH</b><small id="pWeapon"></small></button></div>
  </div>
  <div class="jedge hidden" id="pEdge" aria-hidden="true"></div>
  <div class="kcallp hidden" id="pCall"></div>
</div>
<dialog id="menu" class="kmenu gmenu"><h2>Menu</h2><div class="kmcol"><button class="cta" id="pauseRace">Pause</button><p class="fine" id="pauseNote"></p><button class="link" id="recenter">Set the centre again</button><button class="link" id="redo">Set up the stick again</button><button class="link" id="touchToggle">Use touch controls</button><button class="ghost" id="menuClose">Back to the flight</button></div><div class="kmcol gopts"><div class="optrow"><span>Stick</span><div class="seg" id="sensSeg"><button data-v="gentle">Gentle</button><button data-v="normal">Normal</button><button data-v="sharp">Sharp</button></div></div><div class="optrow"><span>Pitch</span><div class="seg" id="invSeg"><button data-v="off">Normal</button><button data-v="on">Inverted</button></div></div><div class="optrow"><span>Ground nudge</span><div class="seg" id="assistSeg"><button data-v="on">On</button><button data-v="off">Off</button></div></div><div class="optrow"><span>Auto-level</span><div class="seg" id="levelSeg"><button data-v="on">On</button><button data-v="off">Off</button></div></div><div class="optrow"><span>Flick = barrel roll</span><div class="seg" id="flickSeg"><button data-v="on">On</button><button data-v="off">Off</button></div></div><div class="optrow"><span>Jet (between matches)</span><select id="jetPick" aria-label="Jet">${JET_TYPES.map((t) => `<option value="${t}">${AIRFRAMES[t].name}</option>`).join("")}</select></div><div class="optrow"><span>Look at target</span><div class="seg" id="lookSeg"><button data-v="on">Hold the dial</button><button data-v="off">Off</button></div></div></div></dialog>
</div><div id="error" role="alert"></div></div>`;
  document.body.classList.add("controller", "glidephone", "jetsphone");
  const PROFILE = "sportle-jets";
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
      jt = $<HTMLSelectElement>("jet"),
      pt = $<HTMLSelectElement>("paint");
    const so = localStorage.getItem("pov-outfit");
    if (OUTFITS.some((x) => x.id === so)) o.value = so!;
    jt.value = localStorage.getItem("jets-jet") || "talon";
    pt.value = localStorage.getItem("jets-paint") || "0";
    o.onchange = () => localStorage.setItem("pov-outfit", o.value);
    jt.onchange = () => localStorage.setItem("jets-jet", jt.value);
    pt.onchange = () => localStorage.setItem("jets-paint", pt.value);
    $<HTMLInputElement>("code").value = params.get("room") || "";
    const name = localStorage.getItem("jets-name");
    if (name) $<HTMLInputElement>("nickname").value = name;
  }
  const opt = (k: string, d: string) => localStorage.getItem("jets-" + k) ?? d;
  const reader = new YokeReader();
  const gestures = new YokeGestures();
  reader.sensitivity = (["gentle", "normal", "sharp"].includes(opt("sens", "")) ? opt("sens", "") : "normal") as Sensitivity;
  reader.invert = opt("invert", "off") === "on";
  let assist = opt("assist", "on") !== "off";
  let autoLevel = opt("level", "off") === "on";
  let flickOn = opt("flick", "off") === "on";
  let lookOn = opt("look", "on") === "on";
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
    wake: any = null;
  const held = { fire: false, burner: false, brake: false, look: false };
  const ids = { missileId: 0, flareId: 0, switchId: 0, rollId: 0, cheerId: 0, nextId: 0 };
  let padX = 0,
    padY = 0;
  let state: Aces | null = null;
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
  const showStep = (s: Step) => {
    stepNow = s;
    const n = s === "motion" ? 1 : s === "center" ? 2 : s === "left" || s === "right" ? 3 : 4;
    $("stepNo").textContent = "0" + n;
    $("stepTag").textContent = { motion: "MOTION", center: "CENTRE", left: "RANGE", right: "RANGE", fwd: "PITCH", back: "PITCH", done: "SAVED" }[s];
    document.querySelectorAll(".stephead .dashes i").forEach((d, i) => (d.className = i < n ? "on" : ""));
    $("welcomeBack").classList.toggle("hidden", !(s === "center" && savedProfile() && !redo));
    $("stepTitle").textContent = { motion: "Turn on motion.", center: "Hold it level, like a stick.", left: "Bank all the way left.", right: "Now all the way right.", fwd: "Tip the top edge away.", back: "Now tip it toward you.", done: "You're set." }[s];
    $("stepText").textContent = {
      motion: "Phone sideways, screen toward you, both hands. Tap the button to allow motion.",
      center: "Hold the phone level and still, the way you'd hold it flying straight. Tap and hold still a moment.",
      left: "Turn the phone like a steering wheel, as far left as feels comfortable, and hold it there.",
      right: "Same to the right, as far as feels comfortable, and hold it.",
      fwd: "That's a dive. Tip the top edge away from you as far as feels comfortable and hold it.",
      back: "That's a climb. Tip the top edge toward you as far as feels comfortable and hold it.",
      done: "",
    }[s];
    $("hold").classList.toggle("hidden", s !== "motion" && s !== "center");
    $("holdLabel").textContent = s === "motion" ? "TAP TO START" : "TAP TO SET";
    $("holdHint").textContent = s === "motion" ? "TURNS ON MOTION" : "THEN HOLD STILL";
    const range = s === "left" || s === "right" || s === "fwd" || s === "back";
    $("skipRange").classList.toggle("hidden", !range && !(s === "center" && savedProfile() && !redo));
    $("skipRange").textContent = savedProfile() && !redo ? "Skip: use my saved stick" : "Skip: use the standard stick";
    $("useTouch").classList.toggle("hidden", s !== "motion");
    $("savedCard").classList.toggle("hidden", s !== "done");
    $("sGauge").classList.toggle("hidden", s === "motion");
  };
  const segs = (el: HTMLElement, n: number) => {
    if (el.children.length !== n) el.innerHTML = "<i></i>".repeat(n);
  };
  segs($("holdSegs"), 20);
  const attitude = (bank: number, pitch: number, big = false) => {
    const deg = bank * 45,
      dy = pitch * 22;
    return `<svg viewBox="-60 -60 120 120" class="gattsvg${big ? " big" : ""}" aria-hidden="true"><defs><clipPath id="attc${big ? "B" : "S"}"><circle r="56"/></clipPath></defs><g clip-path="url(#attc${big ? "B" : "S"})"><g transform="rotate(${(-deg).toFixed(1)}) translate(0 ${(-dy).toFixed(1)})"><rect x="-120" y="-120" width="240" height="120" fill="#54a8fa"/><rect x="-120" y="0" width="240" height="120" fill="#7a6a4a"/><path d="M-120 0 H120" stroke="#fff" stroke-width="2"/>${[-20, -10, 10, 20].map((p) => `<path d="M-12 ${p} H12" stroke="rgba(255,255,255,.7)" stroke-width="1.5"/>`).join("")}</g></g><circle r="56" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="3"/><path d="M-34 0 H-12 L-6 8 L0 0 L6 8 L12 0 H34" fill="none" stroke="#ebf538" stroke-width="4" stroke-linejoin="round"/></svg>`;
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
    $("fly").classList.remove("hidden");
  };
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
      ids.rollId++;
      tap("att", 30);
    }
  }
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
  // ——— Touch fallback ———
  const useTouch = (on: boolean) => {
    touchMode = on;
    $("pPad").classList.toggle("hidden", !on);
    $("pAtt").classList.toggle("hidden", on);
    $("touchToggle").textContent = on ? "Use the motion stick" : "Use touch controls";
    syncTurn();
    if (on) {
      error("");
      if (!ready) goReady();
    } else if (!enabled) {
      ready = false;
      $("fly").classList.add("hidden");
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
  // ——— Buttons ———
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  /** Haptics where supported (Android); a visual flash elsewhere (iPhone). */
  const tap = (what: string, ms = 18) => {
    if (!isIOS && navigator.vibrate) navigator.vibrate(ms);
    const el = what === "att" ? $("pAtt") : $(what);
    el?.classList.remove("flash");
    void el?.offsetWidth;
    el?.classList.add("flash");
  };
  const hold = (id: string, key: keyof typeof held) => {
    const b = $(id);
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      try {
        b.setPointerCapture(e.pointerId);
      } catch {}
      held[key] = true;
      b.classList.add("held");
      tap(id);
    });
    const off = () => {
      held[key] = false;
      b.classList.remove("held");
    };
    b.addEventListener("pointerup", off);
    b.addEventListener("pointercancel", off);
    b.addEventListener("contextmenu", (e) => e.preventDefault());
  };
  const press = (id: string, key: keyof typeof ids) => {
    const b = $(id);
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      ids[key]++;
      b.classList.add("held");
      tap(id, 30);
    });
    const off = () => b.classList.remove("held");
    b.addEventListener("pointerup", off);
    b.addEventListener("pointercancel", off);
    b.addEventListener("contextmenu", (e) => e.preventDefault());
  };
  hold("fireBtn", "fire");
  hold("burnBtn", "burner");
  hold("brakeBtn", "brake");
  press("missileBtn", "missileId");
  press("flareBtn", "flareId");
  press("switchBtn", "switchId");
  $("nextBtn").onclick = () => ids.nextId++;
  $("cheerBtn").onclick = () => ids.cheerId++;
  // Hold the attitude dial to look at the target.
  for (const el of [$("pAtt"), $("pLock")]) {
    el.addEventListener("pointerdown", (e) => {
      if (!lookOn) return;
      e.preventDefault();
      held.look = true;
    });
    el.addEventListener("pointerup", () => (held.look = false));
    el.addEventListener("pointercancel", () => (held.look = false));
  }
  // ——— Menu ———
  const menu = $<HTMLDialogElement>("menu");
  const seg = (id: string, on: (v: string) => boolean) => document.querySelectorAll<HTMLButtonElement>(`#${id} button`).forEach((b) => b.classList.toggle("on", on(b.dataset.v!)));
  const syncMenu = () => {
    seg("sensSeg", (v) => v === reader.sensitivity);
    seg("invSeg", (v) => (v === "on") === reader.invert);
    seg("assistSeg", (v) => (v === "on") === assist);
    seg("levelSeg", (v) => (v === "on") === autoLevel);
    seg("flickSeg", (v) => (v === "on") === flickOn);
    seg("lookSeg", (v) => (v === "on") === lookOn);
    const solo = !!state && state.jets.filter((j) => !j.bot).length === 1;
    ($("pauseRace") as HTMLButtonElement).disabled = !solo;
    $("pauseRace").textContent = state?.paused ? "Resume" : "Pause";
    $("pauseNote").textContent = solo ? "" : "Only the host's screen can pause a match with several pilots.";
    const me = state?.jets.find((j) => j.id === playerId);
    if (me) $<HTMLSelectElement>("jetPick").value = me.type;
    $<HTMLSelectElement>("jetPick").disabled = !state || (state.phase !== "lobby" && state.phase !== "results");
  };
  $("menuBtn").onclick = () => {
    syncMenu();
    menu.showModal();
  };
  $("menuClose").onclick = () => menu.close();
  $("pauseRace").onclick = () => net.api(state?.paused ? "resume" : "pause", {}).then(syncMenu).catch(error);
  $<HTMLSelectElement>("jetPick").onchange = () => {
    const t = $<HTMLSelectElement>("jetPick").value as JetType;
    localStorage.setItem("jets-jet", t);
    net.api("jets/jet", { jet: t }).catch(error);
  };
  const bind = (id: string, fn: (v: string) => void) =>
    document.querySelectorAll<HTMLButtonElement>(`#${id} button`).forEach(
      (b) =>
        (b.onclick = () => {
          fn(b.dataset.v!);
          syncMenu();
        }),
    );
  bind("sensSeg", (v) => localStorage.setItem("jets-sens", (reader.sensitivity = v as Sensitivity)));
  bind("invSeg", (v) => localStorage.setItem("jets-invert", (reader.invert = v === "on") ? "on" : "off"));
  bind("assistSeg", (v) => localStorage.setItem("jets-assist", (assist = v === "on") ? "on" : "off"));
  bind("levelSeg", (v) => localStorage.setItem("jets-level", (autoLevel = v === "on") ? "on" : "off"));
  bind("flickSeg", (v) => localStorage.setItem("jets-flick", (flickOn = v === "on") ? "on" : "off"));
  bind("lookSeg", (v) => localStorage.setItem("jets-look", (lookOn = v === "on") ? "on" : "off"));
  $("recenter").onclick = () => {
    menu.close();
    if (touchMode) useTouch(false);
    ready = false;
    $("fly").classList.add("hidden");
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
    const name = ($<HTMLInputElement>("nickname")?.value || localStorage.getItem("jets-name") || "Pilot").trim();
    const r = await net.api("join", {
      name,
      outfit: localStorage.getItem("pov-outfit") || "classic",
      gear: cleanGear({}),
      color: Number($<HTMLSelectElement>("paint")?.value || localStorage.getItem("jets-paint") || 0),
      jet: $<HTMLSelectElement>("jet")?.value || localStorage.getItem("jets-jet") || "talon",
      pair: hash.get("pair") || undefined,
      credential,
    });
    localStorage.setItem("jets-controller-" + room, r.credential);
    if (!credential) {
      localStorage.setItem("jets-name", name);
      const to = "/jets/phone?room=" + room + (location.hash.includes("test") ? "#test" : "");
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
    const saved = localStorage.getItem("jets-controller-" + room);
    if (/^[A-F0-9]{6}$/.test(room) && saved) {
      $("join").replaceChildren();
      claim(saved).catch(() => {
        localStorage.removeItem("jets-controller-" + room);
        location.replace("/jets/phone?room=" + room);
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
    lastPhase = "",
    lastHurt = -1,
    edgeTimer = 0;
  const flash = (text: string, kind: string, ms: number) => {
    $("pCall").textContent = text;
    $("pCall").className = "kcallp kind-" + kind;
    clearTimeout(callTimer);
    callTimer = window.setTimeout(() => $("pCall").classList.add("hidden"), ms);
  };
  /** Getting hit: a buzz on Android, a red edge flash on iPhone (no vibration there). */
  const hurtFx = () => {
    if (!isIOS && navigator.vibrate) navigator.vibrate([30, 20, 40]);
    $("pEdge").classList.remove("hidden");
    clearTimeout(edgeTimer);
    edgeTimer = window.setTimeout(() => $("pEdge").classList.add("hidden"), 350);
  };
  function phoneState(a: Aces) {
    state = a;
    const me = a.jets.find((j) => j.id === playerId);
    if (!me) return;
    const flying = (a.phase === "play" || a.phase === "countdown" || a.phase === "round") && !me.waiting;
    document.body.classList.toggle("racing", flying);
    const left = a.jets.filter((j) => !j.out && !j.waiting).length;
    put(
      "pPlace",
      !flying && a.phase !== "results"
        ? "—"
        : a.mode === "royale"
          ? me.out
            ? `<b>${me.place}</b><small>${ordinal(me.place).replace(/^\d+/, "")}</small>`
            : `<b>${left}</b><small> left</small>`
          : a.mode === "duel"
            ? `<b>${me.wins}</b><small>–${Math.max(0, ...a.jets.filter((x) => x.id !== me.id).map((x) => x.wins))}</small>`
            : a.mode === "team"
              ? `<b>${a.teamScore[me.team as 0 | 1] ?? 0}</b><small>–${a.teamScore[(1 - me.team) as 0 | 1] ?? 0}</small>`
              : "—",
    );
    const z = a.zone;
    put("pZone", z && flying ? (z.shrinking ? `STORM <b>${clock(z.left)}</b>` : z.left > 0 ? `ZONE <b>${clock(z.left)}</b>` : "FINAL") : a.lesson && flying ? `LESSON <b>${Math.min(a.lesson.step + 1, a.lesson.of)}/${a.lesson.of}</b>` : "");
    put("pBars", me.down || me.out ? "" : bars(me));
    put("pBoost", meter("jboost", me.boost));
    put("pFlares", `${me.flares} left`);
    put("pHeat", me.over ? "OVERHEATED" : meter("jboost heat", me.heat));
    $("fireBtn").classList.toggle("over", me.over);
    put("pAmmo", `${WEAPON_SHORT[me.weapon]} ${me.ammo[me.weapon]}`);
    put("pWeapon", SECONDARIES.filter((k) => me.ammo[k] > 0).map((k) => (k === me.weapon ? `<b>${WEAPON_SHORT[k]}</b>` : WEAPON_SHORT[k])).join(" ") || "none");
    $("missileBtn").classList.toggle("has", me.lock.locked || ((me.weapon === "swarm" || me.weapon === "mine") && me.ammo[me.weapon] > 0));
    put("pLock", lockLine(me));
    $("fly").classList.toggle("warned", me.warn !== null);
    if (a.phase === "play" && lastPhase === "countdown") flash("GO!", "good", 900);
    lastPhase = a.phase;
    if (lastHurt >= 0 && me.hurt > lastHurt) hurtFx();
    lastHurt = me.hurt;
    $("pSpec").classList.toggle("hidden", !(flying && (me.down || me.out)));
    let status = "";
    if (me.waiting) status = "You fly from the next match. Watch the TV!";
    else if (a.phase === "lobby") status = ready ? "You're in. The TV starts the match." : "Finish setup to be ready.";
    else if (a.phase === "countdown") status = "Get ready… hold the stick level";
    else if (a.phase === "round") status = "Round over · next round in a moment";
    else if (a.phase === "play")
      status =
        me.launch > 0
          ? "CATAPULT LAUNCH…"
          : me.out
            ? "You're out · watching " + (a.jets.find((j) => j.id === me.spec)?.name ?? "the match")
            : me.down
              ? me.respawn > 0
                ? `Parachute open · back in ${Math.ceil(me.respawn)}`
                : me.relaunch > 0
                  ? `Parachute open · re-launch in ${Math.ceil(me.relaunch)} if your partner holds on`
                  : "Parachute open"
              : a.paused
                ? "Paused"
                : me.auto
                  ? "Autopilot is flying · hold the stick to take over"
                  : a.lesson
                    ? a.lesson.text
                    : "";
    else if (a.phase === "results") status = `${me.place ? ordinal(me.place) : ""} · ${me.kills} takedowns · ${me.damage} damage`;
    put("pStatus", esc(status));
    for (const c of a.callouts)
      if ((c.who === playerId || c.who === "*") && c.at > callSeen) {
        callSeen = c.at;
        if (c.who === "*" && !/ZONE|FINAL|CHAMPION/.test(c.text)) continue;
        flash(c.text, c.kind || "good", 1300);
        if (c.kind === "bad") tap("att", 60);
      }
  }
  net.onState = (s) => {
    if (s.game === "jets") phoneState(s.state as Aces);
  };
  setInterval(() => {
    if (stepNow === "center") put("sGauge", attitude(0, 0, true));
    if (ready && !touchMode) put("pAtt", attitude(reader.bank, reader.pitch));
    if (enabled && !touchMode && !sensorLive() && performance.now() - enabledAt > 5000) {
      error("No live sensor data. Check the browser's motion permission, or use touch controls (menu).");
      $("useTouch").classList.remove("hidden");
    }
  }, 60);
  // ~40 Hz input: stick, held buttons, and presses with ids (applied once on the server).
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
      fire: held.fire,
      burner: held.burner,
      brake: held.brake,
      look: held.look,
      assist,
      autoLevel,
      touch: touchMode && ready,
      ...ids,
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
      held.fire = held.burner = held.brake = held.look = false;
      net.api("background", {}).catch(() => {});
      wake?.release?.();
      wake = null;
    } else if (net.credential) {
      net.kick();
      if ("wakeLock" in navigator && enabled) (navigator as any).wakeLock.request("screen").then((w: any) => (wake = w)).catch(() => {});
    }
  });
  void rightAngle;
  void TUNING;
  if (location.hash.includes("test"))
    (window as any).__jetsPhone = {
      reader,
      gestures,
      held,
      ids,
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

import {dailyStorageKey} from "./net.ts";
/**
 * Sportle Bomber Missions: the TV page (/bomber) and the crew phones (/bomber/phone). Same
 * transport as the other games (authenticated HTTP input + SSE snapshots, reconnect) and the same
 * pairing QR. Flight, weapons, flak, fighters, triggers, objectives and stars all run on the server.
 *
 * Crew phones: the pilot holds the phone sideways like a yoke (the Sky Glide yoke reader: allow
 * motion, set the centre, learn the range, saved per phone, Skip); the gunner holds the phone
 * upright and points it to aim the tail turret; an optional navigator taps the map to mark
 * targets in the bombsight. Touch controls stand in when there are no motion sensors, and the TV
 * keyboard flies when no pilot phone is aboard. Progress saves to the signed-in account, else to
 * this browser.
 *
 * Family friendly: fictional sides, military targets only, and every crew parachutes out.
 */
import { getAccount } from "./account.ts";
import { Connection } from "./net.ts";
import { BomberScene, BOMBER_CAM_LABELS, missionOf } from "./bomberscene.ts";
import type { BomberCam } from "./bomberscene.ts";
import { EraScore } from "./bomberscore.ts";
import { AVOID_NAMES, MEDALS, TARGET_INFO, TUNING, cleanProgress, emptyProgress, turretAim, unlocked } from "../shared/bomber.ts";
import type { Bomber, Era, Plane, Progress, Role, Seat } from "../shared/bomber.ts";
import { CHAPTERS, ERA_PLANES, INSTANT_TARGETS, MISSIONS, ORDER, missionById } from "../shared/bombermissions.ts";
import { HEAVY, HEAVY_TUNING } from "../shared/aircraft.ts";
import { DEFAULT_YOKE, YokeReader, learnYoke, upOf } from "../shared/glideyoke.ts";
import type { Sensitivity, Vec3, YokeProfile } from "../shared/glideyoke.ts";
import { OUTFITS } from "../shared/types.ts";
import type { Input } from "../shared/types.ts";
import { wrap } from "../shared/motion.ts";
import { QUALITY_LABELS } from "./renderer.ts";
import type { QualityPref } from "./renderer.ts";
import { drawQR } from "./qr.ts";
import { mountSound } from "./soundpanel.ts";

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
const test = location.hash.includes("test");
function error(e: unknown) {
  const el = document.getElementById("error");
  if (el) el.textContent = e instanceof Error ? e.message : e ? String(e) : "";
}
/** A meter 0..1 as SVG (the page's CSP forbids inline style attributes). */
const meter = (cls: string, k: number) => `<svg class="${cls}" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect class="bg" width="100" height="10"/><rect width="${(Math.max(0, Math.min(1, k)) * 100).toFixed(1)}" height="10"/></svg>`;
const clock = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;
const stars = (n: number, of = 3) => `<span class="bstars" aria-label="${n} of ${of} stars">${"★".repeat(n)}<i>${"★".repeat(Math.max(0, of - n))}</i></span>`;
const ROLE_NAME: Record<Role, string> = { pilot: "Pilot", gunner: "Gunner", nav: "Navigator" };
const SPECIAL_NAME = { none: "", torpedo: "TORPEDO", rockets: "ROCKETS", skip: "SKIP BOMB" } as const;
/** Engines as pips: ok, damaged, on fire, out. */
function enginePips(p: Plane) {
  return `<span class="bengs">${p.engines.map((e, i) => `<i class="${e.out ? "out" : e.fire > 0 ? "fire" : e.hp < 60 ? "hurt" : "ok"}" title="Engine ${i + 1}">${i + 1}</i>`).join("")}</span>`;
}
/** Progress kept in this browser (when not signed in). */
const LOCAL = "sportle-bomber-progress";
const loadLocal = (): Progress => {
  try {
    return cleanProgress(JSON.parse(localStorage.getItem(LOCAL) || "null"), ORDER);
  } catch {
    return emptyProgress();
  }
};
const saveLocal = (p: Progress) => {
  try {
    localStorage.setItem(LOCAL, JSON.stringify(p));
  } catch {
    /* private mode */
  }
};

if (location.pathname === "/bomber/phone") phone();
else tv();

// ——————————————————————————— TV ———————————————————————————
function tv() {
  app.innerHTML = `<canvas id="court" aria-label="3D bomber mission"></canvas>
<header class="topbar"><span></span><nav><a class="link" href="/unlimited" id="allGames">All games</a><button class="link" id="view" title="Change camera (V)">View: Chase</button><button class="link" id="film" title="Old-film look on the early missions">Film look: On</button><button class="link" id="score" title="The era's own music">Score: Era</button><button class="link" id="music">Music</button><button class="link" id="quality">Graphics: Auto</button><button class="link" id="settingsOpen">Music &amp; sound</button><button class="link" id="sound">Sound on</button><button class="link" id="howtoOpen">How to fly</button><button class="link" id="fullscreen">Fullscreen</button></nav></header>
<aside class="panel bpanel" id="panel">
  <div class="wordmark" aria-label="Sportle"><span><b>SPORT</b>LE</span><i></i></div>
  <p class="tagline">Bomber Missions. <b>Your phone is the yoke.</b></p>
  <div id="setup">
    <a class="link back" href="/unlimited">← All games</a>
    <h2 class="stephead">A story through aviation history</h2>
    <p class="fine">Twelve missions in four chapters: canvas biplanes in 1918, carrier bombers over the Pacific, four-engine heavies over Europe and the first jet bombers. One phone flies; a second can man the tail turret; a third can navigate.</p>
    <button class="cta" id="create">Open the hangar <span>→</span></button>
    <p class="fine" id="acctLine"></p>
    <p class="fine">Made-up sides (the Sky League and the Iron Pact), military targets only, and every crew parachutes out.</p>
  </div>
  <div id="lobby" class="hidden">
    <div class="eyebrow" id="connection">Connecting</div>
    <div id="pairing" class="pairing"><div class="qrtile"><canvas id="qr" class="qr"></canvas></div><div><small>Room code</small><div class="roomcode" id="roomcode"></div><p class="fine" id="pairHint">Scan with your phone camera.</p><button class="link" id="refreshPair">Refresh pairing link</button></div></div>
    <h3 class="bhead">Crew <small id="crewHint"></small></h3>
    <ol id="crew" class="border"></ol>
    <p class="fine" id="kbHint">No pilot phone? Fly from this keyboard: arrows bank and dive/climb, W/S throttle, B bomb bay, Space drop (hold to stick-drop), Shift bombsight, T special, F flares, X extinguisher, C escort, K skip, P pause, V camera.</p>
    <div class="opts"><div class="optrow"><span>Bombsight</span><div class="seg" id="sightSeg"><button data-v="easy">Easy</button><button data-v="hard">Hard</button></div></div><div class="optrow"><span>Ground nudge</span><div class="seg" id="nudgeSeg"><button data-v="on">On</button><button data-v="off">Off</button></div></div></div>
    <div class="row"><button class="link" id="medalsOpen">Medal case</button><button class="link" id="instantOpen">Instant Action</button><button id="leave" class="link">← Leave</button></div>
  </div>
  <div id="error" role="alert"></div>
</aside>
<button class="paneltab" id="panelToggle" aria-controls="panel">Room</button>
<section class="bmap hidden" id="campaign" aria-label="Mission select"><header><small>MISSION SELECT</small><h2>The Campaign</h2><p id="campTotal"></p></header><div class="bchapters" id="chapters"></div></section>
<section class="bbrief hidden" id="briefing" role="dialog" aria-labelledby="briefTitle"><small id="briefSmall"></small><h2 id="briefTitle"></h2><p class="lead" id="briefText"></p><h3>Objectives</h3><ul id="briefObj"></ul><p class="fine" id="briefPlane"></p><p class="fine bhist" id="briefHist"></p><div class="row"><button class="cta" id="start">Start the mission <span>→</span></button><button class="ghost" id="briefBack">Back to the map</button></div></section>
<div class="bhud hidden" id="bhud"><div class="bobj" id="bobj"></div><div class="bradio" id="bradio" aria-live="polite"></div><div class="bgauges" id="bgauges"></div><div class="bcue hidden" id="bcue"></div><div class="bintro hidden" id="bintro"><b id="introText"></b><button class="ghost" id="skipIntro">Skip ›</button></div><button class="ghost bskipcam hidden" id="skipCam">Skip bomb cam ›</button></div>
<div class="bcallout hidden" id="bcallout" aria-live="assertive"></div>
<div class="bpause hidden" id="bpause" role="dialog"><h2>Paused</h2><p class="fine" id="pauseMsg"></p><div class="row"><button class="cta" id="resume">Resume</button><button class="ghost" id="restart">Restart</button><button class="ghost" id="toMap">Mission select</button></div></div>
<section class="bdebrief hidden" id="debrief" role="dialog" aria-labelledby="debTitle"><small id="debSmall">DEBRIEF</small><h2 id="debTitle"></h2><div class="bdstars" id="debStars"></div><p class="lead" id="debWhy"></p><table id="debTable"></table><div id="debMedals"></div><div class="row"><button class="cta" id="next">Next mission <span>→</span></button><button class="ghost" id="retryCp">Retry from checkpoint</button><button class="ghost" id="retry">Fly it again</button><button class="ghost" id="debMap">Mission select</button></div></section>
<div class="message" id="message" aria-live="polite"></div>
<dialog id="medals" class="bmedals"><h2>Medal case</h2><div id="medalList" class="bmlist"></div><button class="cta" id="medalsClose">Close</button></dialog>
<dialog id="instant" class="binstant"><h2>Instant Action</h2><p class="fine">Any map you've unlocked, any era's bomber, any target.</p><label for="iMap">Map</label><select id="iMap"></select><label for="iEra">Era</label><select id="iEra">${(Object.keys(ERA_PLANES) as Era[]).map((e) => `<option value="${e}">${ERA_PLANES[e].year} · ${HEAVY[ERA_PLANES[e].plane].name}</option>`).join("")}</select><label for="iTarget">Target</label><select id="iTarget">${INSTANT_TARGETS.map((t) => `<option value="${t.id}">${t.name}</option>`).join("")}</select><div class="row"><button class="cta" id="instantGo">Brief me <span>→</span></button><button class="ghost" id="instantClose">Cancel</button></div></dialog>
<dialog id="howto"><h2>How to fly</h2><ol><li><b>Open the hangar</b> and scan the QR. The first phone is the <b>pilot</b>, the second the <b>gunner</b>, a third the <b>navigator</b> (pick a seat on the phone).</li><li><b>Pilot:</b> hold the phone sideways like a yoke. Turn it to bank, tip the top edge away to dive and toward you to climb. Set the centre and your range once; it's saved on the phone.</li><li><b>Bombing:</b> open the <b>BOMB BAY</b>, hold <b>BOMBSIGHT</b> to look down from the plane, and tap <b>DROP</b> when the marker sits on the target (hold DROP to drop a stick). The marker already allows for speed, height and wind (Easy sight).</li><li><b>Specials:</b> torpedoes need you low (under 60 m), slow and level; skip-bombs need you low and fast; rockets fire straight ahead. The HUD shows when the window is right.</li><li><b>Gunner:</b> hold the phone upright and point it: the tail turret follows. Hold <b>FIRE</b>; the guns overheat. With no gunner phone, an AI gunner covers the tail.</li><li><b>Navigator:</b> tap a target on the phone's map to mark it in the bombsight.</li><li><b>Damage:</b> engines can be hit, slow down or catch fire (use the <b>EXTINGUISHER</b>); a dead engine pulls the plane to that side. Watch the fuel and head home when RTB shows.</li></ol><p class="fine">Phone sensors read how far you turn and tip the phone, not its exact position. Phone controls have so far been tested with synthetic sensors only.</p><button class="cta" id="howtoClose">Got it</button></dialog>`;
  let scene: BomberScene;
  try {
    scene = new BomberScene($<HTMLCanvasElement>("court"));
  } catch (e) {
    error(e);
    return;
  }
  scene.preview = true;
  if (!scene.gl.webgl2) put("message", "Bomber Missions needs WebGL2 · try an up-to-date Chrome, Safari, Edge or Firefox");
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
  let cur: Bomber | null = null;
  let pair = "",
    publicOrigin: string | null = null;
  let signedIn = false;
  getAccount()
    .then((a) => {
      signedIn = !!a;
      $("acctLine").textContent = a ? `Signed in as ${a.name}: your stars and medals are saved to your account.` : "Not signed in: progress is saved in this browser. Sign in on the home page to keep it in your account.";
    })
    .catch(() => {});
  // ——— Sound: effects, the shared music and the era score ———
  const music = mountSound({ scene, musicBtn: $("music"), soundBtn: $("sound"), openBtn: $("settingsOpen"), sfxNote: "engines, flak, bombs, guns" });
  const score = new EraScore();
  let scoreOn = localStorage.getItem("bomber-score") !== "off";
  const syncScore = () => {
    $("score").textContent = scoreOn ? "Score: Era" : "Score: Off";
    if (scoreOn) music.stop();
  };
  const musicVol = () => Number(localStorage.getItem("pov-music-vol") ?? 80) / 100;
  // Picking shared music turns the era score off (only one tune at a time).
  $("music").addEventListener("click", () => {
    scoreOn = false;
    localStorage.setItem("bomber-score", "off");
    score.stop();
    syncScore();
  });
  $("score").onclick = () => {
    scoreOn = !scoreOn;
    localStorage.setItem("bomber-score", scoreOn ? "era" : "off");
    if (!scoreOn) score.stop();
    else score.start();
    syncScore();
  };
  // The first gesture starts audio (browser rule); the era score wins over the shared music.
  const gesture = () => {
    if (scoreOn) {
      music.stop();
      score.setVolume(musicVol());
      score.start();
    }
  };
  addEventListener("pointerdown", gesture);
  addEventListener("keydown", gesture);
  document.addEventListener("visibilitychange", () => setTimeout(() => scoreOn && music.stop(), 50));
  syncScore();
  // ——— Camera and film ———
  const VIEWS: BomberCam[] = ["chase", "cockpit", "cinematic"];
  const setView = (v: BomberCam) => {
    scene.camMode = v;
    $("view").textContent = "View: " + BOMBER_CAM_LABELS[v];
    localStorage.setItem("bomber-view", v);
  };
  setView(VIEWS.includes(localStorage.getItem("bomber-view") as BomberCam) ? (localStorage.getItem("bomber-view") as BomberCam) : "chase");
  $("view").onclick = () => setView(VIEWS[(VIEWS.indexOf(scene.camMode) + 1) % VIEWS.length]);
  scene.film = localStorage.getItem("bomber-film") !== "off";
  const filmLabel = () => ($("film").textContent = "Film look: " + ((cur ? cur.settings.film : scene.film) ? "On" : "Off"));
  $("film").onclick = () => {
    const on = !(cur ? cur.settings.film : scene.film);
    scene.film = on;
    localStorage.setItem("bomber-film", on ? "on" : "off");
    filmLabel();
    if (net.credential) net.api("bomber/settings", { film: on }).catch(error);
  };
  filmLabel();
  $("howtoOpen").onclick = () => $<HTMLDialogElement>("howto").showModal();
  $("howtoClose").onclick = () => $<HTMLDialogElement>("howto").close();
  $("fullscreen").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  $("panelToggle").onclick = () => document.body.classList.toggle("panel-open");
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
      const url = publicOrigin + "/bomber/phone?room=" + net.room + "#pair=" + pair;
      try {
        drawQR(qr, url);
        qr.classList.remove("hidden");
        $("pairHint").textContent = "Scan with each crew phone (pilot, gunner, navigator).";
      } catch (e) {
        $("pairHint").textContent = String(e);
      }
    } else {
      $("pairHint").textContent = "Phone pairing needs HTTPS. Run npm run tunnel (or deploy and set PUBLIC_ORIGIN). Localhost is only a desktop preview; the keyboard flies here.";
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
    // Tell the room this screen is back (keyboard counters restart) and offer this browser's progress.
    net.api("bomber/hello", { progress: loadLocal() }).catch(() => {});
  }
  act("create", async () => {
    const r = await net.api("create", { game: "bomber", progress: loadLocal() });
    net.room = r.code;
    net.credential = r.credential;
    pair = r.pair;
    publicOrigin = r.publicOrigin;
    sessionStorage.setItem(dailyStorageKey("bomber-host"), JSON.stringify({ room: r.code, credential: r.credential, pair: r.pair }));
    render(r.state, r.serverTime);
    entered();
    if (scoreOn) gesture();
  });
  try {
    const saved = JSON.parse(sessionStorage.getItem(dailyStorageKey("bomber-host")) || "null");
    if (saved?.room && saved.credential) {
      net.room = saved.room;
      net.credential = saved.credential;
      pair = saved.pair;
      entered();
    }
  } catch {}
  net.onStatus = (s) => put("connection", esc(s) + " · " + net.room);
  net.onGone = () => {
    sessionStorage.removeItem(dailyStorageKey("bomber-host"));
    location.reload();
  };
  net.onState = (s) => {
    if (s.game === "bomber") render(s.state as Bomber, s.serverTime);
  };
  act("refreshPair", async () => {
    pair = (await net.api("pair", {})).pair;
    pairing();
  });
  act("leave", () => {
    sessionStorage.removeItem(dailyStorageKey("bomber-host"));
    net.stop();
    location.href = "/bomber";
  });
  act("start", () => net.api("start", {}));
  act("briefBack", () => net.api("bomber/map", {}));
  act("skipIntro", () => net.api("bomber/skip", {}));
  act("skipCam", () => net.api("bomber/skip", {}));
  act("resume", () => net.api("resume", {}));
  act("restart", () => net.api("bomber/retry", { checkpoint: false }));
  act("toMap", () => net.api("bomber/map", {}));
  act("retry", () => net.api("bomber/retry", { checkpoint: false }));
  act("retryCp", () => net.api("bomber/retry", { checkpoint: true }));
  act("debMap", () => net.api("bomber/map", {}));
  act("next", async () => {
    const id = cur?.result?.unlocked ?? ORDER[ORDER.indexOf(cur?.mission ?? "") + 1];
    if (id) await net.api("bomber/select", { mission: id });
    else await net.api("bomber/map", {});
  });
  const seg = (id: string, on: (v: string) => boolean) => document.querySelectorAll<HTMLButtonElement>(`#${id} button`).forEach((b) => b.classList.toggle("on", on(b.dataset.v!)));
  document.querySelectorAll<HTMLButtonElement>("#sightSeg button").forEach((b) => (b.onclick = () => net.api("bomber/settings", { sight: b.dataset.v }).catch(error)));
  document.querySelectorAll<HTMLButtonElement>("#nudgeSeg button").forEach((b) => (b.onclick = () => net.api("bomber/settings", { nudge: b.dataset.v === "on" }).catch(error)));
  // Medal case and Instant Action.
  $("medalsOpen").onclick = () => {
    const have = new Set(cur?.progress.medals ?? loadLocal().medals);
    put("medalList", MEDALS.map((m) => `<div class="bmedal${have.has(m.id) ? " on" : ""}"><svg viewBox="0 0 40 56" aria-hidden="true"><rect x="8" y="0" width="24" height="22" fill="${m.color[0]}"/><rect x="16" y="0" width="8" height="22" fill="${m.color[1]}"/><circle cx="20" cy="38" r="15" fill="${have.has(m.id) ? "#ebc04a" : "#3a3a48"}" stroke="#fff" stroke-opacity=".4"/><path d="M20 28 l3 6 7 1 -5 5 1 7 -6-3 -6 3 1-7 -5-5 7-1z" fill="${have.has(m.id) ? "#fff7cf" : "#55556a"}"/></svg><b>${esc(m.name)}</b><small>${esc(m.text)}</small></div>`).join(""));
    $<HTMLDialogElement>("medals").showModal();
  };
  $("medalsClose").onclick = () => $<HTMLDialogElement>("medals").close();
  $("instantOpen").onclick = () => {
    const p = cur?.progress ?? loadLocal();
    put("iMap", ORDER.filter((id) => unlocked(p, ORDER, id)).map((id) => `<option value="${id}">${esc(missionById(id)!.title)} · ${esc(missionById(id)!.place)}</option>`).join(""));
    $<HTMLDialogElement>("instant").showModal();
  };
  $("instantClose").onclick = () => $<HTMLDialogElement>("instant").close();
  act("instantGo", async () => {
    await net.api("bomber/instant", { map: $<HTMLSelectElement>("iMap").value, era: $<HTMLSelectElement>("iEra").value, target: $<HTMLSelectElement>("iTarget").value });
    $<HTMLDialogElement>("instant").close();
  });
  // ——— Keyboard pilot (no pilot phone aboard) ———
  const kb = { seq: 1, ids: { dropId: 0, specialId: 0, flareId: 0, extId: 0, escortId: 0, skipId: 0, menuId: 0 }, keys: new Set<string>(), throttle: HEAVY_TUNING.startThrottle as number, bay: false, spaceAt: 0 };
  const typing = (e: Event) => e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
  addEventListener("keydown", (e) => {
    if (typing(e)) return;
    if (e.code === "KeyV") return setView(VIEWS[(VIEWS.indexOf(scene.camMode) + 1) % VIEWS.length]);
    if (!cur || (cur.phase !== "play" && cur.phase !== "intro")) return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
    if (!e.repeat) {
      if (e.code === "KeyB") kb.bay = !kb.bay;
      if (e.code === "Space") kb.spaceAt = performance.now();
      if (e.code === "KeyT") kb.ids.specialId++;
      if (e.code === "KeyF") kb.ids.flareId++;
      if (e.code === "KeyX") kb.ids.extId++;
      if (e.code === "KeyC") kb.ids.escortId++;
      if (e.code === "KeyK") kb.ids.skipId++;
      if (e.code === "KeyP" || e.code === "Escape") kb.ids.menuId++;
    }
    kb.keys.add(e.code);
  });
  addEventListener("keyup", (e) => {
    // A short Space press is one bomb; holding it stick-drops.
    if (e.code === "Space" && performance.now() - kb.spaceAt < 350) kb.ids.dropId++;
    kb.keys.delete(e.code);
  });
  addEventListener("blur", () => kb.keys.clear());
  let kbBank = 0,
    kbPitch = 0,
    kbBusy = false;
  setInterval(() => {
    if (!cur || !net.credential || kbBusy || (cur.phase !== "play" && cur.phase !== "intro")) return;
    if (cur.seats.some((s) => s.role === "pilot" && !s.kb && s.connected)) return;
    const k = kb.keys;
    const bank = (k.has("ArrowRight") || k.has("KeyD") ? 1 : 0) - (k.has("ArrowLeft") || k.has("KeyA") ? 1 : 0);
    const pitch = (k.has("ArrowUp") ? 1 : 0) - (k.has("ArrowDown") ? 1 : 0);
    kbBank += (bank * 0.8 - kbBank) * 0.25;
    kbPitch += (pitch * 0.7 - kbPitch) * 0.25;
    if (k.has("KeyW")) kb.throttle = Math.min(1, kb.throttle + 0.02);
    if (k.has("KeyS")) kb.throttle = Math.max(0, kb.throttle - 0.02);
    kbBusy = true;
    net
      .api("bomber/key", { seq: kb.seq++, mx: Math.round(kbBank * 1000) / 1000, mz: Math.round(kbPitch * 1000) / 1000, throttle: Math.round(kb.throttle * 100) / 100, bay: kb.bay, sight: k.has("ShiftLeft") || k.has("ShiftRight"), stick: k.has("Space") && performance.now() - kb.spaceAt >= 350, brake: k.has("KeyG"), ...kb.ids })
      .catch(() => {})
      .finally(() => (kbBusy = false));
  }, 40);
  // ——— Rendering the room ———
  let calloutSeen = -1,
    calloutTimer = 0,
    lastPhase = "";
  function render(b: Bomber, serverTime?: number) {
    cur = b;
    scene.update(b, serverTime);
    if (test) (window as any).__bomber = { state: b, scene };
    if (!b.signedIn && b.phase === "debrief") saveLocal(b.progress);
    if (b.phase !== lastPhase) {
      lastPhase = b.phase;
      document.body.dataset.bphase = b.phase;
      document.body.classList.toggle("playing", b.phase === "play" || b.phase === "intro");
      score.setStyle(missionOf(b).music);
      if (b.phase === "intro" || b.phase === "briefing") kb.throttle = HEAVY_TUNING.startThrottle;
      if (b.phase === "intro") kb.bay = false;
    }
    filmLabel();
    seg("sightSeg", (v) => v === b.settings.sight);
    seg("nudgeSeg", (v) => (v === "on") === b.settings.nudge);
    // Crew.
    put(
      "crew",
      b.seats.length
        ? b.seats.map((s: Seat) => `<li class="${s.connected ? "" : "away"}"><b>${esc(ROLE_NAME[s.role])}</b> ${esc(s.name)}${s.kb ? " <small>KEYBOARD</small>" : ""}${s.auto && (b.phase === "play" || b.phase === "intro") ? ` <small>${s.role === "pilot" ? "AUTOPILOT" : "AI"}</small>` : ""}${!s.ready && !s.kb && (b.phase === "play" || b.phase === "intro") ? " <small>JOINS NEXT MISSION</small>" : ""}${s.lag > 0 && !s.kb ? ` <small>${Math.round(s.lag)} ms</small>` : ""}</li>`).join("")
        : `<li class="away">No crew yet: scan the QR, or fly from the keyboard.</li>`,
    );
    put("crewHint", b.seats.some((s) => s.role === "gunner") ? "" : "· an AI gunner covers the tail");
    // Panels by phase.
    $("campaign").classList.toggle("hidden", b.phase !== "campaign");
    $("briefing").classList.toggle("hidden", b.phase !== "briefing");
    $("bhud").classList.toggle("hidden", b.phase !== "play" && b.phase !== "intro");
    $("debrief").classList.toggle("hidden", b.phase !== "debrief");
    $("bpause").classList.toggle("hidden", !b.paused);
    put("pauseMsg", esc(b.message || ""));
    put("message", "");
    if (b.phase === "campaign") campaign(b);
    if (b.phase === "briefing") briefing(b);
    if (b.phase === "play" || b.phase === "intro") hud(b);
    if (b.phase === "debrief") debrief(b);
    for (const c of b.callouts)
      if (c.at > calloutSeen) {
        calloutSeen = c.at;
        if (b.phase !== "play") continue;
        $("bcallout").textContent = c.text;
        $("bcallout").className = "bcallout kind-" + c.kind;
        clearTimeout(calloutTimer);
        calloutTimer = window.setTimeout(() => $("bcallout").classList.add("hidden"), c.kind === "big" ? 2600 : 1600);
      }
  }
  function campaign(b: Bomber) {
    const total = ORDER.reduce((s, id) => s + (b.progress.stars[id] ?? 0), 0);
    put("campTotal", `${total} / ${ORDER.length * 3} stars · ${b.progress.medals.length} / ${MEDALS.length} medals${b.signedIn ? " · saved to your account" : " · saved in this browser"}`);
    put(
      "chapters",
      CHAPTERS.map(
        (c) =>
          `<div class="bchap ch${c.n}"><small>CHAPTER ${c.n} · ${esc(c.years)}</small><h3>${esc(c.title)}</h3>${c.missions
            .map((id) => {
              const m = missionById(id)!;
              const open = unlocked(b.progress, ORDER, id);
              const s = b.progress.stars[id] ?? 0;
              return `<button class="bmis${open ? "" : " locked"}${s ? " done" : ""}" data-m="${id}" ${open ? "" : "disabled"}><b>${esc(m.title)}</b><small>${esc(m.place)} · ${esc(m.year)}</small>${open ? stars(s) : `<span class="block">LOCKED</span>`}</button>`;
            })
            .join("")}</div>`,
      ).join(""),
    );
    document.querySelectorAll<HTMLButtonElement>("#chapters .bmis").forEach((el) => (el.onclick = () => net.api("bomber/select", { mission: el.dataset.m }).catch(error)));
  }
  function briefing(b: Bomber) {
    const m = missionOf(b);
    const ch = CHAPTERS.find((c) => c.n === m.chapter);
    put("briefSmall", b.mission === "instant" ? "INSTANT ACTION" : `CHAPTER ${m.chapter} · ${esc(ch?.title ?? "")} · ${esc(m.place.toUpperCase())} · ${esc(m.year)}`);
    put("briefTitle", esc(m.title));
    put("briefText", esc(m.briefing));
    put("briefObj", m.objectives.filter((o) => !o.hidden).map((o) => `<li class="${o.primary ? "" : "bonus"}">${esc(o.text)}</li>`).join("") + m.avoid.map((a) => `<li class="avoid">Leave ${esc(AVOID_NAMES[a.kind])} untouched</li>`).join(""));
    const f = HEAVY[m.plane];
    put("briefPlane", `Your aircraft: <b>${esc(f.name)}</b> · ${esc(f.note)}. ${m.load.bombs} bombs${m.load.torpedoes ? ` · ${m.load.torpedoes} torpedoes` : ""}${m.load.skips ? ` · ${m.load.skips} bouncing bombs` : ""}${m.load.rockets ? ` · ${m.load.rockets} rockets` : ""}. Best: ${stars(b.progress.stars[m.id] ?? 0)}`);
    put("briefHist", m.history ? "History: " + esc(m.history) : "");
  }
  function hud(b: Bomber) {
    const p = b.plane;
    const m = missionOf(b);
    $("bintro").classList.toggle("hidden", b.phase !== "intro");
    put("introText", esc(m.intro || m.title));
    $("skipCam").classList.toggle("hidden", !(b.phase === "play" && b.bombCam));
    put("bobj", `<b>${esc(m.title)}</b><small>${clock(b.clock)}</small><ul>${b.objectives.map((o) => `<li class="${o.state}${o.primary ? "" : " bonus"}">${o.state === "done" ? "✓" : o.state === "failed" ? "✕" : "○"} ${esc(o.text)}${o.of > 1 ? ` <small>${o.n}/${o.of}</small>` : ""}</li>`).join("")}</ul>`);
    put("bradio", b.radio.slice(-3).map((r) => `<p><b>${esc(r.who)}:</b> ${esc(r.text)}</p>`).join(""));
    if (!p) return;
    const f = HEAVY[p.type];
    const special = m.special !== "none" ? `<span>${SPECIAL_NAME[m.special]} <b>${m.special === "torpedo" ? p.torpedoes : m.special === "skip" ? p.skips : p.rockets}</b></span>` : "";
    put(
      "bgauges",
      `<div class="bg1"><span>SPEED <b>${Math.round(p.v * 3.6)}</b> km/h</span><span>ALT <b>${Math.round(p.y)}</b> m</span><span>THROTTLE <b>${Math.round(p.throttle * 100)}%</b></span></div>` +
        `<div class="bg2"><span>HULL ${meter("bmeter hull" + (p.hp < p.max * 0.3 ? " low" : ""), p.hp / p.max)}</span><span>FUEL ${meter("bmeter fuel" + (p.fuel < 0.2 ? " low" : ""), p.fuel)}</span><span>ENGINES ${enginePips(p)}</span></div>` +
        `<div class="bg3"><span class="${p.bay ? "on" : ""}">BAY ${p.bay ? "OPEN" : "SHUT"}</span><span>BOMBS <b>${p.bombs}</b></span>${special}${p.flares || f.era === "1950" ? `<span>FLARES <b>${p.flares}</b></span>` : ""}<span>EXT <b>${p.extinguishers}</b></span>${p.escortCd > 0 ? `<span>ESCORT <b>${p.escortCd}s</b></span>` : ""}</div>` +
        (p.rtb ? `<div class="brtb">RETURN TO BASE · FUEL LOW</div>` : "") +
        (p.auto ? `<div class="bauto">AUTOPILOT HOLDING COURSE · the pilot's phone isn't live</div>` : "") +
        (p.ground ? `<div class="bauto">THROTTLE UP AND PULL BACK TO TAKE OFF</div>` : "") +
        (p.lit ? `<div class="brtb">SEARCHLIGHT! FLAK IS MORE ACCURATE</div>` : ""),
    );
    const w = p.window;
    $("bcue").classList.toggle("hidden", w.kind === "none");
    $("bcue").className = "bcue" + (w.kind === "none" ? " hidden" : "") + (w.ok ? " ok" : "");
    put("bcue", w.kind === "none" ? "" : `${w.kind === "dive" ? "DIVE" : w.kind === "torpedo" ? "TORPEDO" : "SKIP BOMB"} · <b>${esc(w.cue || (w.ok ? "RELEASE" : "…"))}</b>`);
  }
  function debrief(b: Bomber) {
    const r = b.result;
    const m = missionOf(b);
    if (!r) return;
    put("debSmall", `DEBRIEF · ${esc(m.title.toUpperCase())}`);
    put("debTitle", r.ok ? "Mission complete!" : "Mission failed");
    put("debStars", stars(r.stars));
    put("debWhy", esc(r.ok ? (r.stars === 3 ? "A perfect sortie." : r.stars === 2 ? "Every bonus done. Precision, a safe crew and par time give the third star." : "Primary objectives done. Bonuses earn the second star.") : r.why));
    put("debTable", `<tbody><tr><td>Time</td><td>${clock(r.time)} <small>par ${clock(m.par)}</small></td></tr><tr><td>Drops / hits</td><td>${r.drops} / ${r.hits} <small>${Math.round(r.precision * 100)}% precision</small></td></tr><tr><td>Bonus objectives</td><td>${r.bonusDone} / ${r.bonusOf}</td></tr><tr><td>Crew</td><td>${r.crewOk ? "All safe" : "Parachuted out safely"}</td></tr><tr><td>Score</td><td><b>${r.score}</b></td></tr></tbody>`);
    put("debMedals", (r.medals.length ? `<p class="bnew">New: ${r.medals.map((id) => esc(MEDALS.find((x) => x.id === id)?.name ?? id)).join(" · ")}</p>` : "") + (r.unlocked ? `<p class="bnew">Unlocked: ${esc(missionById(r.unlocked)?.title ?? "")}</p>` : ""));
    const nextId = r.unlocked ?? ORDER[ORDER.indexOf(b.mission) + 1];
    $("next").classList.toggle("hidden", !r.ok || !nextId || b.mission === "instant");
    $("retryCp").classList.toggle("hidden", r.ok || !b.checkpoint);
  }
  void TARGET_INFO;
  void TUNING;
  void MISSIONS;
}

// ——————————————————————————— PHONE ———————————————————————————
function phone() {
  app.innerHTML = `<div class="phone kphone gphone jphone bphone"><header class="phead"><div class="logo"><b>Sport</b>le</div><span class="pstat"><span id="pRole">CREW</span>·<i class="dot" id="pDot"></i><span id="connection">NOT CONNECTED</span></span></header>
<div id="join" class="card"><div class="ruler" aria-hidden="true"></div><h1>Bomber crew.<br>In your hands.</h1><p>The pilot holds the phone sideways like a yoke. The gunner holds it upright and points it. A navigator marks targets on the map.</p><div class="number">01 / CREW UP</div><label for="code">Room code</label><input id="code" maxlength="6" autocomplete="off" placeholder="ABC123"><label for="nickname">Your name</label><input id="nickname" maxlength="16" placeholder="Crew"><label for="seat">Seat</label><select id="seat"><option value="auto">First free seat</option><option value="pilot">Pilot (the yoke)</option><option value="gunner">Tail gunner</option><option value="nav">Navigator</option></select><label for="outfit">Outfit</label><select id="outfit">${OUTFITS.map((o) => `<option value="${o.id}">${o.name}</option>`).join("")}</select><button class="full" id="connect">Join the crew</button></div>
<div id="turn" class="kturn hidden"><svg viewBox="0 0 120 80" aria-hidden="true"><rect x="40" y="8" width="40" height="64" rx="8" fill="none" stroke="#ebf538" stroke-width="4"/><path d="M92 40 a34 34 0 0 1 -34 34" fill="none" stroke="#fff" stroke-width="3"/></svg><b>Turn your phone sideways</b><small>Hold it like a yoke, screen toward you.</small></div>
<div id="controls" class="hidden">
<section id="setup" class="setup ksetup"><div class="stephead"><span class="stepno"><b id="stepNo">01</b> / 04</span><span class="dashes" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="steptag" id="stepTag">MOTION</span></div><div class="eyebrow hidden" id="welcomeBack">WELCOME BACK · YOUR YOKE IS SAVED</div><div class="kcols"><div><h2 class="big" id="stepTitle">Turn on motion.</h2><p class="lead" id="stepText"></p></div><div class="kgauge" id="sGauge"></div></div>
<button class="hold" id="hold"><span class="htop"><b id="holdLabel">TAP TO START</b><small id="holdHint">TURNS ON MOTION</small></span><span class="segs" id="holdSegs"></span></button>
<button class="linkbig hidden" id="skipRange">Skip: use my saved yoke</button><button class="linkbig hidden" id="useTouch">No motion? Use touch controls</button><div class="savedcard hidden" id="savedCard"><span class="savedtick">✓</span><b>Saved on this phone</b><small>Next time: set the centre and you're in (or tap Skip).</small></div></section>
<div id="fly" class="krace grace jrace bfly hidden">
  <div class="jcol left">
    <div class="jrow"><button class="kbtn jsmall" id="thrDown"><b>THROTTLE −</b></button><button class="kbtn jsmall" id="thrUp"><b>THROTTLE +</b></button></div>
    <div class="bthr" id="pThr"></div>
    <div class="jrow"><button class="kbtn jsmall bbay" id="bayBtn"><b>BOMB BAY</b><small id="pBay">SHUT</small></button><button class="kbtn jsmall" id="sightBtn"><b>BOMB&shy;SIGHT</b><small>hold</small></button></div>
    <div class="jrow"><button class="kbtn jsmall" id="extBtn"><b>EXTIN&shy;GUISHER</b><small id="pExt"></small></button><button class="kbtn jsmall" id="escortBtn"><b>ESCORT,<br>COVER ME!</b><small id="pEsc"></small></button></div>
  </div>
  <div class="kmid">
    <div class="ktop"><div class="kplacep" id="pMission">—</div><button class="kpause" id="menuBtn" aria-label="Pause and menu">❚❚</button><div class="klapp" id="pClock"></div></div>
    <div class="bdmg" id="pDmg"></div>
    <div class="gatt" id="pAtt"></div>
    <div class="gpad hidden" id="pPad"><i id="pKnob"></i><small id="padHint">Drag: left/right = bank · up = dive · down = climb</small></div>
    <canvas class="bnavmap hidden" id="navMap" width="320" height="320" aria-label="Mission map: tap a target to mark it"></canvas>
    <canvas class="bscope hidden" id="scope" width="300" height="200" aria-label="Turret view"></canvas>
    <div class="bcuep" id="pCue"></div>
    <div class="kstatus" id="pStatus">Waiting for the mission</div>
  </div>
  <div class="jcol right">
    <button class="kbtn jfire bdrop" id="dropBtn"><b>DROP</b><small id="pBombs">tap · hold = stick</small></button>
    <div class="jrow"><button class="kbtn jsmall hidden" id="specialBtn"><b id="specialName">SPECIAL</b><small id="pSpecial"></small></button><button class="kbtn jsmall hidden" id="flareBtn"><b>FLARES</b><small id="pFlares"></small></button></div>
    <button class="kbtn jfire hidden" id="fireBtn"><b>FIRE</b><small id="pHeat">hold</small></button>
  </div>
  <div class="jedge hidden" id="pEdge" aria-hidden="true"></div>
  <div class="kcallp hidden" id="pCall"></div>
</div>
<dialog id="menu" class="kmenu gmenu"><h2>Menu</h2><div class="kmcol"><button class="cta" id="pauseBtn">Pause</button><button class="link" id="skipBtn">Skip the flyover / bomb cam</button><button class="link" id="recenter">Set the centre again</button><button class="link" id="redo">Set up again</button><button class="link" id="touchToggle">Use touch controls</button><button class="ghost" id="menuClose">Back to the mission</button></div><div class="kmcol gopts"><div class="optrow"><span>Seat</span><div class="seg" id="roleSeg"><button data-v="pilot">Pilot</button><button data-v="gunner">Gunner</button><button data-v="nav">Navigator</button></div></div><div class="optrow"><span>Yoke</span><div class="seg" id="sensSeg"><button data-v="gentle">Gentle</button><button data-v="normal">Normal</button><button data-v="sharp">Sharp</button></div></div><div class="optrow"><span>Pitch</span><div class="seg" id="invSeg"><button data-v="off">Normal</button><button data-v="on">Inverted</button></div></div></div></dialog>
</div><div id="error" role="alert"></div></div>`;
  document.body.classList.add("controller", "glidephone", "jetsphone", "bomberphone");
  const PROFILE = "sportle-bomber-yoke";
  const savedProfile = (): YokeProfile | null => {
    try {
      const p = JSON.parse(localStorage.getItem(PROFILE) || "null");
      return p && (p.sign === 1 || p.sign === -1) && p.left > 0 && p.right > 0 && p.fwd > 0 && p.back > 0 ? p : null;
    } catch {
      return null;
    }
  };
  {
    const o = $<HTMLSelectElement>("outfit");
    const so = localStorage.getItem("pov-outfit");
    if (OUTFITS.some((x) => x.id === so)) o.value = so!;
    o.onchange = () => localStorage.setItem("pov-outfit", o.value);
    $<HTMLInputElement>("code").value = params.get("room") || "";
    const name = localStorage.getItem("bomber-name");
    if (name) $<HTMLInputElement>("nickname").value = name;
    const seat = localStorage.getItem("bomber-seat");
    if (seat) $<HTMLSelectElement>("seat").value = seat;
  }
  const reader = new YokeReader();
  reader.sensitivity = (["gentle", "normal", "sharp"].includes(localStorage.getItem("bomber-sens") || "") ? localStorage.getItem("bomber-sens") : "normal") as Sensitivity;
  reader.invert = localStorage.getItem("bomber-invert") === "on";
  let role: Role = "pilot";
  let touchMode = false;
  let up: Vec3 = [0, 1, 0];
  let orient = { a: 0, b: 90, g: 0 };
  let turretCenter = { yaw: 0, pitch: 0 };
  let aim = { mx: 0, mz: 0 };
  let enabled = false,
    enabledAt = 0,
    orientAt = 0,
    seq = 0,
    playerId = "",
    inflight = 0,
    ready = false,
    redo = false,
    wake: any = null,
    throttle: number = HEAVY_TUNING.startThrottle,
    bay = false;
  const held = { sight: false, stick: false, fire: false };
  const ids = { dropId: 0, specialId: 0, flareId: 0, extId: 0, escortId: 0, menuId: 0, skipId: 0, markId: 0 };
  let mark = { mx: 0, mz: 0 };
  let padX = 0,
    padY = 0;
  let state: Bomber | null = null;
  type Step = "motion" | "center" | "left" | "right" | "fwd" | "back" | "done";
  let stepNow: Step = "motion";
  let leftAngle = 0,
    rightAngle = 0,
    fwdPitch = 0;
  const sensorLive = () => enabled && performance.now() - orientAt < 1200;
  const portrait = () => matchMedia("(orientation: portrait)").matches;
  const syncTurn = () => $("turn").classList.toggle("hidden", !(playerId && role === "pilot" && portrait() && !touchMode));
  addEventListener("resize", syncTurn);
  const lockLandscape = async () => {
    try {
      if (role !== "pilot") return;
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen({ navigationUI: "hide" } as any);
      await (screen.orientation as any)?.lock?.("landscape");
    } catch {
      /* iPhone Safari: the turn card covers it */
    }
  };
  /** Each seat's own buttons and setup words. */
  const syncRole = () => {
    document.body.dataset.role = role;
    $("pRole").textContent = ROLE_NAME[role].toUpperCase();
    const pilot = role === "pilot",
      gunner = role === "gunner",
      nav = role === "nav";
    for (const id of ["thrDown", "thrUp", "bayBtn", "sightBtn", "extBtn", "dropBtn", "pThr"]) $(id).classList.toggle("hidden", !pilot);
    $("escortBtn").classList.toggle("hidden", nav);
    $("fireBtn").classList.toggle("hidden", !gunner);
    $("scope").classList.toggle("hidden", !gunner);
    $("navMap").classList.toggle("hidden", !nav);
    $("pAtt").classList.toggle("hidden", !pilot || touchMode);
    $("pPad").classList.toggle("hidden", !(touchMode && !nav));
    put("padHint", gunner ? "Drag to aim the turret" : "Drag: left/right = bank · up = dive · down = climb");
    $("useTouch").textContent = gunner ? "No motion? Aim by touch" : "No motion? Use touch controls";
    syncTurn();
  };
  const showStep = (s: Step) => {
    stepNow = s;
    const n = s === "motion" ? 1 : s === "center" ? 2 : s === "left" || s === "right" ? 3 : 4;
    $("stepNo").textContent = "0" + n;
    $("stepTag").textContent = { motion: "MOTION", center: "CENTRE", left: "RANGE", right: "RANGE", fwd: "PITCH", back: "PITCH", done: "SAVED" }[s];
    document.querySelectorAll(".stephead .dashes i").forEach((d, i) => (d.className = i < n ? "on" : ""));
    $("welcomeBack").classList.toggle("hidden", !(s === "center" && role === "pilot" && savedProfile() && !redo));
    const gunner = role === "gunner";
    $("stepTitle").textContent = gunner
      ? { motion: "Turn on motion.", center: "Point it at the screen.", left: "", right: "", fwd: "", back: "", done: "Guns ready." }[s]
      : { motion: "Turn on motion.", center: "Hold it level, like a yoke.", left: "Bank all the way left.", right: "Now all the way right.", fwd: "Tip the top edge away.", back: "Now tip it toward you.", done: "You're set." }[s];
    $("stepText").textContent = gunner
      ? { motion: "Hold the phone upright, screen toward you, like a camera. Tap to allow motion.", center: "Point the back of the phone at the TV and hold still: that's straight out of the tail. Turn and tilt to aim.", left: "", right: "", fwd: "", back: "", done: "" }[s]
      : {
          motion: "Phone sideways, screen toward you, both hands. Tap the button to allow motion.",
          center: "Hold the phone level and still, the way you'd hold it flying straight. Tap and hold still a moment.",
          left: "Turn the phone like a wheel, as far left as feels comfortable, and hold it there.",
          right: "Same to the right, as far as feels comfortable, and hold it.",
          fwd: "That's a dive. Tip the top edge away from you as far as feels comfortable and hold it.",
          back: "That's a climb. Tip the top edge toward you as far as feels comfortable and hold it.",
          done: "",
        }[s];
    $("hold").classList.toggle("hidden", s !== "motion" && s !== "center");
    $("holdLabel").textContent = s === "motion" ? "TAP TO START" : "TAP TO SET";
    $("holdHint").textContent = s === "motion" ? "TURNS ON MOTION" : "THEN HOLD STILL";
    const range = s === "left" || s === "right" || s === "fwd" || s === "back";
    $("skipRange").classList.toggle("hidden", !(role === "pilot" && (range || (s === "center" && savedProfile() && !redo))));
    $("skipRange").textContent = savedProfile() && !redo ? "Skip: use my saved yoke" : "Skip: use the standard yoke";
    $("useTouch").classList.toggle("hidden", s !== "motion");
    $("savedCard").classList.toggle("hidden", s !== "done" || role !== "pilot");
    $("sGauge").classList.toggle("hidden", s === "motion" || gunner);
  };
  const segs = (el: HTMLElement, n: number) => {
    if (el.children.length !== n) el.innerHTML = "<i></i>".repeat(n);
  };
  segs($("holdSegs"), 20);
  const attitude = (bank: number, pitch: number, big = false) => {
    const deg = bank * 45,
      dy = pitch * 22;
    return `<svg viewBox="-60 -60 120 120" class="gattsvg${big ? " big" : ""}" aria-hidden="true"><defs><clipPath id="attc${big ? "B" : "S"}"><circle r="56"/></clipPath></defs><g clip-path="url(#attc${big ? "B" : "S"})"><g transform="rotate(${(-deg).toFixed(1)}) translate(0 ${(-dy).toFixed(1)})"><rect x="-120" y="-120" width="240" height="120" fill="#54a8fa"/><rect x="-120" y="0" width="240" height="120" fill="#7a6a4a"/><path d="M-120 0 H120" stroke="#fff" stroke-width="2"/></g></g><circle r="56" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="3"/><path d="M-34 0 H-12 L-6 8 L0 0 L6 8 L12 0 H34" fill="none" stroke="#ebf538" stroke-width="4" stroke-linejoin="round"/></svg>`;
  };
  const goReady = async () => {
    showStep("done");
    ready = true;
    redo = false;
    await new Promise((ok) => setTimeout(ok, 700));
    $("setup").classList.add("hidden");
    $("fly").classList.remove("hidden");
  };
  function orientation(e: DeviceOrientationEvent) {
    if (e.alpha === null || e.beta === null || e.gamma === null) return;
    orientAt = performance.now();
    orient = { a: e.alpha, b: e.beta, g: e.gamma };
    up = upOf(e.alpha, e.beta, e.gamma);
    reader.feed(up, orientAt);
    if (role === "gunner") {
      const t = turretAim(e.alpha, e.beta, e.gamma, turretCenter);
      // A little smoothing so the turret doesn't shiver.
      aim = { mx: aim.mx + (t.mx - aim.mx) * 0.5, mz: aim.mz + (t.mz - aim.mz) * 0.5 };
    }
    rangeStep();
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
      const O = DeviceOrientationEvent as any;
      if (typeof O.requestPermission === "function" && (await O.requestPermission()) !== "granted") throw Error("Motion permission denied. Allow Motion & Orientation in browser settings and reload, or use touch controls.");
      if (!enabled) addEventListener("deviceorientation", orientation);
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
      if (moved) still = performance.now();
      $("holdHint").textContent = "HOLD STILL…";
      const k = Math.min(1, (performance.now() - still) / 600);
      $("holdSegs").querySelectorAll("i").forEach((x, i) => x.classList.toggle("on", i < Math.round(k * 20)));
      if (k < 1) return;
      clearInterval(centerTimer);
      $("holdSegs").querySelectorAll("i").forEach((x) => x.classList.remove("on"));
      $("holdHint").textContent = "SET ✓";
      navigator.vibrate?.(40);
      if (role === "gunner") {
        const c = turretAim(orient.a, orient.b, orient.g, { yaw: 0, pitch: 0 });
        turretCenter = { yaw: c.yaw, pitch: c.pitch };
        aim = { mx: 0, mz: 0 };
        return void goReady();
      }
      reader.setCenter(up);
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
    $("touchToggle").textContent = on ? "Use motion" : "Use touch controls";
    syncRole();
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
    // The pilot's stick springs back; the gunner's aim stays where it was left.
    if (role !== "gunner") {
      padX = padY = 0;
      $("pKnob").style.transform = "";
    }
  };
  pad.addEventListener("pointerup", padUp);
  pad.addEventListener("pointercancel", padUp);
  // ——— Buttons ———
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  /** Haptics where supported (Android); a visual flash elsewhere (iPhone). */
  const tap = (what: string, ms = 18) => {
    if (!isIOS && navigator.vibrate) navigator.vibrate(ms);
    const el = $(what);
    el?.classList.remove("flash");
    void el?.offsetWidth;
    el?.classList.add("flash");
  };
  const holdBtn = (id: string, on: (v: boolean) => void) => {
    const b = $(id);
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      try {
        b.setPointerCapture(e.pointerId);
      } catch {}
      on(true);
      b.classList.add("held");
      tap(id);
    });
    const off = () => {
      on(false);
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
  holdBtn("sightBtn", (v) => (held.sight = v));
  holdBtn("fireBtn", (v) => (held.fire = v));
  // DROP: a tap drops one bomb; holding it drops a stick.
  {
    const b = $("dropBtn");
    let downAt = 0,
      timer = 0;
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      downAt = performance.now();
      b.classList.add("held");
      tap("dropBtn", 30);
      timer = window.setTimeout(() => (held.stick = true), 350);
    });
    const off = () => {
      clearTimeout(timer);
      if (!held.stick && downAt) ids.dropId++;
      held.stick = false;
      downAt = 0;
      b.classList.remove("held");
    };
    b.addEventListener("pointerup", off);
    b.addEventListener("pointercancel", off);
    b.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  press("specialBtn", "specialId");
  press("flareBtn", "flareId");
  press("extBtn", "extId");
  press("escortBtn", "escortId");
  $("bayBtn").onclick = () => {
    bay = !bay;
    tap("bayBtn", 30);
  };
  const thr = (d: number) => {
    throttle = Math.max(0, Math.min(1, Math.round((throttle + d) * 10) / 10));
    put("pThr", `THROTTLE <b>${Math.round(throttle * 100)}%</b>` + meter("jboost", throttle));
  };
  thr(0);
  for (const [id, d] of [
    ["thrUp", 0.1],
    ["thrDown", -0.1],
  ] as const) {
    let rep = 0;
    $(id).addEventListener("pointerdown", (e) => {
      e.preventDefault();
      thr(d);
      tap(id);
      rep = window.setInterval(() => thr(d), 220);
    });
    for (const ev of ["pointerup", "pointercancel", "pointerleave"]) $(id).addEventListener(ev, () => clearInterval(rep));
  }
  // The navigator's map: tap to mark a target.
  const navMap = $<HTMLCanvasElement>("navMap");
  navMap.addEventListener("pointerdown", (e) => {
    const r = navMap.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 2 - 1,
      z = ((e.clientY - r.top) / r.height) * 2 - 1;
    mark = { mx: Math.max(-1, Math.min(1, x)), mz: Math.max(-1, Math.min(1, z)) };
    ids.markId++;
    tap("navMap", 30);
  });
  function drawNav(b: Bomber) {
    const g = navMap.getContext("2d")!;
    const W = navMap.width;
    const X = (x: number) => ((x / 5000) * 0.5 + 0.5) * W,
      Z = (z: number) => ((z / 5000) * 0.5 + 0.5) * W;
    g.fillStyle = "#0f1a24";
    g.fillRect(0, 0, W, W);
    g.strokeStyle = "rgba(255,255,255,.08)";
    for (let k = 1; k < 10; k++) {
      g.beginPath();
      g.moveTo((k / 10) * W, 0);
      g.lineTo((k / 10) * W, W);
      g.moveTo(0, (k / 10) * W);
      g.lineTo(W, (k / 10) * W);
      g.stroke();
    }
    const m = missionOf(b);
    g.fillStyle = "rgba(235,245,56,.35)";
    g.beginPath();
    g.arc(X(m.home.x), Z(m.home.z), (m.home.r / 5000) * W * 0.5, 0, Math.PI * 2);
    g.fill();
    for (const t of b.targets) {
      if (t.hidden) continue;
      g.fillStyle = t.dead ? "#555" : t.friendly ? "#5aff8c" : "#ff5040";
      g.fillRect(X(t.x) - 4, Z(t.z) - 4, 8, 8);
    }
    for (const a of m.avoid) {
      g.strokeStyle = "#9fe0ff";
      g.beginPath();
      g.arc(X(a.x), Z(a.z), 6, 0, Math.PI * 2);
      g.stroke();
    }
    for (const mk of b.marks) {
      g.strokeStyle = "#5aff8c";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(X(mk.x) - 8, Z(mk.z));
      g.lineTo(X(mk.x) + 8, Z(mk.z));
      g.moveTo(X(mk.x), Z(mk.z) - 8);
      g.lineTo(X(mk.x), Z(mk.z) + 8);
      g.stroke();
    }
    const p = b.plane;
    if (p) {
      g.save();
      g.translate(X(p.x), Z(p.z));
      g.rotate(p.h + Math.PI / 2);
      g.fillStyle = "#fff";
      g.beginPath();
      g.moveTo(0, -9);
      g.lineTo(6, 6);
      g.lineTo(-6, 6);
      g.closePath();
      g.fill();
      g.restore();
    }
  }
  // The gunner's scope: fighters around the tail and where the guns point.
  const scope = $<HTMLCanvasElement>("scope");
  function drawScope(b: Bomber) {
    const g = scope.getContext("2d")!;
    const W = scope.width,
      H = scope.height;
    g.fillStyle = "#0b0f18";
    g.fillRect(0, 0, W, H);
    const p = b.plane;
    if (!p) return;
    const ty = TUNING.turret;
    // x: −yaw .. +yaw, y: up .. down.
    const SX = (yaw: number) => W / 2 + (yaw / ty.yaw) * (W / 2 - 10),
      SY = (pitch: number) => H * 0.6 - (pitch / ty.up) * (H * 0.55);
    g.strokeStyle = "rgba(255,255,255,.15)";
    g.strokeRect(6, 6, W - 12, H - 12);
    for (const f of b.foes) {
      if (f.down || f.side !== 1) continue;
      const back = p.h + Math.PI;
      const dx = f.x - p.x,
        dz = f.z - p.z,
        dy = f.y - p.y;
      const yaw = Math.atan2(Math.sin(Math.atan2(dz, dx) - back), Math.cos(Math.atan2(dz, dx) - back));
      const el = Math.atan2(dy, Math.hypot(dx, dz));
      if (Math.abs(yaw) > ty.yaw * 1.2) continue;
      g.fillStyle = "#ff5040";
      g.beginPath();
      g.arc(SX(yaw), SY(el), Math.max(3, 9 - Math.hypot(dx, dz) / 150), 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = p.turret.over ? "#ff5040" : "#ebf538";
    g.lineWidth = 2;
    const cx = SX(p.turret.yaw),
      cy = SY(p.turret.pitch);
    g.beginPath();
    g.arc(cx, cy, 12, 0, Math.PI * 2);
    g.moveTo(cx - 20, cy);
    g.lineTo(cx + 20, cy);
    g.moveTo(cx, cy - 20);
    g.lineTo(cx, cy + 20);
    g.stroke();
  }
  // ——— Menu ———
  const menu = $<HTMLDialogElement>("menu");
  const seg = (id: string, on: (v: string) => boolean) => document.querySelectorAll<HTMLButtonElement>(`#${id} button`).forEach((b) => b.classList.toggle("on", on(b.dataset.v!)));
  const syncMenu = () => {
    seg("roleSeg", (v) => v === role);
    seg("sensSeg", (v) => v === reader.sensitivity);
    seg("invSeg", (v) => (v === "on") === reader.invert);
    $("pauseBtn").textContent = state?.paused ? "Resume" : "Pause";
    ($("pauseBtn") as HTMLButtonElement).disabled = role !== "pilot";
  };
  $("menuBtn").onclick = () => {
    syncMenu();
    menu.showModal();
  };
  $("menuClose").onclick = () => menu.close();
  $("pauseBtn").onclick = () => {
    ids.menuId++;
    menu.close();
  };
  $("skipBtn").onclick = () => {
    ids.skipId++;
    menu.close();
  };
  document.querySelectorAll<HTMLButtonElement>("#roleSeg button").forEach(
    (b) =>
      (b.onclick = async () => {
        const r = await net.api("bomber/role", { role: b.dataset.v }).catch(() => ({ ok: false }));
        if (!r.ok) return error("That seat is taken");
        role = b.dataset.v as Role;
        localStorage.setItem("bomber-seat", role);
        menu.close();
        $("recenter").click();
      }),
  );
  const bind = (id: string, fn: (v: string) => void) =>
    document.querySelectorAll<HTMLButtonElement>(`#${id} button`).forEach(
      (b) =>
        (b.onclick = () => {
          fn(b.dataset.v!);
          syncMenu();
        }),
    );
  bind("sensSeg", (v) => localStorage.setItem("bomber-sens", (reader.sensitivity = v as Sensitivity)));
  bind("invSeg", (v) => localStorage.setItem("bomber-invert", (reader.invert = v === "on") ? "on" : "off"));
  $("recenter").onclick = () => {
    menu.close();
    syncRole();
    if (role === "nav") return goReady();
    if (touchMode) return;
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
    const name = ($<HTMLInputElement>("nickname")?.value || localStorage.getItem("bomber-name") || "Crew").trim();
    const want = ($<HTMLSelectElement>("seat")?.value || localStorage.getItem("bomber-seat") || "auto") as Role | "auto";
    const r = await net.api("join", { name, role: want, outfit: localStorage.getItem("pov-outfit") || "classic", pair: hash.get("pair") || undefined, credential });
    localStorage.setItem("bomber-controller-" + room, r.credential);
    if (!credential) {
      localStorage.setItem("bomber-name", name);
      localStorage.setItem("bomber-seat", want);
      const to = "/bomber/phone?room=" + room + (test ? "#test" : "");
      if (to === location.pathname + location.search + location.hash) location.reload();
      else location.replace(to);
      return;
    }
    net.credential = r.credential;
    playerId = r.player.id;
    role = r.player.role;
    seq = (r.seq ?? 0) + 1;
    document.body.classList.add("joined");
    $("join").replaceChildren();
    $("join").classList.add("hidden");
    $("controls").classList.remove("hidden");
    syncRole();
    await net.clock();
    net.stream();
    if (role === "nav") goReady();
    else showStep("motion");
  }
  $("connect").onclick = () => claim().catch(error);
  {
    const room = (params.get("room") || "").toUpperCase();
    const saved = localStorage.getItem("bomber-controller-" + room);
    if (/^[A-F0-9]{6}$/.test(room) && saved) {
      $("join").replaceChildren();
      claim(saved).catch(() => {
        localStorage.removeItem("bomber-controller-" + room);
        location.replace("/bomber/phone?room=" + room);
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
    lastHurt = -1,
    edgeTimer = 0,
    lastPhase = "";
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
  function phoneState(b: Bomber) {
    state = b;
    const me = b.seats.find((s) => s.id === playerId);
    if (me && me.role !== role) {
      role = me.role;
      syncRole();
    }
    if (b.phase !== lastPhase) {
      if (b.phase === "intro") {
        throttle = HEAVY_TUNING.startThrottle;
        bay = false;
        thr(0);
      }
      lastPhase = b.phase;
    }
    const m = missionOf(b);
    const p = b.plane;
    put("pMission", esc(m.title));
    put("pClock", b.phase === "play" ? clock(b.clock) : "");
    if (p) {
      put("pDmg", `${enginePips(p)}${meter("bmeter hull" + (p.hp < p.max * 0.3 ? " low" : ""), p.hp / p.max)}${meter("bmeter fuel" + (p.fuel < 0.2 ? " low" : ""), p.fuel)}`);
      put("pBay", bay ? "OPEN" : "SHUT");
      $("bayBtn").classList.toggle("on", bay);
      put("pBombs", `${p.bombs} left · tap · hold = stick`);
      const sp = m.special;
      $("specialBtn").classList.toggle("hidden", role !== "pilot" || sp === "none");
      put("specialName", SPECIAL_NAME[sp] || "SPECIAL");
      put("pSpecial", String(sp === "torpedo" ? p.torpedoes : sp === "skip" ? p.skips : p.rockets));
      $("specialBtn").classList.toggle("has", p.window.ok);
      $("flareBtn").classList.toggle("hidden", role !== "pilot" || HEAVY[p.type].era !== "1950");
      put("pFlares", `${p.flares} left`);
      put("pExt", `${p.extinguishers} left`);
      $("extBtn").classList.toggle("has", p.engines.some((e) => e.fire > 0) && p.extinguishers > 0);
      put("pEsc", p.escortCd > 0 ? `${p.escortCd}s` : "ready");
      put("pHeat", p.turret.over ? "OVERHEATED" : meter("jboost heat", p.turret.heat));
      $("fireBtn").classList.toggle("over", p.turret.over);
      put("pCue", p.window.kind !== "none" && role === "pilot" ? `<b class="${p.window.ok ? "ok" : ""}">${p.window.kind.toUpperCase()} · ${esc(p.window.cue || (p.window.ok ? "RELEASE" : "…"))}</b>` : p.rtb ? `<b class="bad">RETURN TO BASE</b>` : "");
      if (lastHurt >= 0 && p.hurt > lastHurt) hurtFx();
      lastHurt = p.hurt;
    }
    if (role === "nav") drawNav(b);
    if (role === "gunner") drawScope(b);
    let status = "";
    if (me && !me.ready && (b.phase === "play" || b.phase === "intro")) status = "You join from the next mission. Watch the TV!";
    else if (b.phase === "campaign") status = "Pick a mission on the TV.";
    else if (b.phase === "briefing") status = ready ? "Briefing on the TV · the host starts the mission." : "Finish setup while the briefing is on.";
    else if (b.phase === "intro") status = "Flying in… (menu: skip)";
    else if (b.phase === "debrief") status = b.result ? (b.result.ok ? `Mission complete · ${"★".repeat(b.result.stars)}` : "Mission failed · " + b.result.why) : "";
    else if (b.paused) status = "Paused";
    else if (p?.down) status = "Crew parachuting out safely";
    else if (me?.auto) status = role === "pilot" ? "Autopilot is flying · hold the phone to take over" : "AI is covering for you";
    else if (p?.ground && role === "pilot") status = "Throttle up, then tip the top toward you to lift off";
    else if (role === "gunner") status = p?.turret.human ? "Point the phone to aim · hold FIRE" : "";
    else if (role === "nav") status = "Tap a target on the map to mark it in the bombsight";
    put("pStatus", esc(status));
    for (const c of b.callouts)
      if (c.at > callSeen) {
        callSeen = c.at;
        if (b.phase !== "play") continue;
        flash(c.text, c.kind === "bad" ? "bad" : "good", 1300);
      }
  }
  net.onState = (s) => {
    if (s.game === "bomber") phoneState(s.state as Bomber);
  };
  setInterval(() => {
    if (stepNow === "center" && role === "pilot") put("sGauge", attitude(0, 0, true));
    if (ready && !touchMode && role === "pilot") put("pAtt", attitude(reader.bank, reader.pitch));
    if (enabled && !touchMode && !sensorLive() && performance.now() - enabledAt > 5000) {
      error("No live sensor data. Check the browser's motion permission, or use touch controls (menu).");
      $("useTouch").classList.remove("hidden");
    }
  }, 60);
  // ~40 Hz input: role's stick or aim, held buttons, and presses with ids (applied once on the server).
  setInterval(async () => {
    if (!net.credential || net.gone || inflight >= 2 || document.hidden) return;
    inflight++;
    const live = sensorLive() || role === "nav";
    let mx = 0,
      mz = 0;
    if (ready) {
      if (role === "pilot") {
        mx = touchMode ? padX : reader.bank;
        mz = touchMode ? padY : reader.pitch;
      } else if (role === "gunner") {
        mx = touchMode ? padX : aim.mx;
        mz = touchMode ? -padY : aim.mz;
      } else {
        mx = mark.mx;
        mz = mark.mz;
      }
    }
    const input: Input & Record<string, unknown> = {
      seq: seq++,
      t: Date.now() + net.offset,
      pitch: 0,
      roll: role === "pilot" ? wrap(reader.angle - reader.center) : 0,
      yaw: 0,
      strength: 0,
      direction: 0,
      swing: false,
      sensors: live,
      calibrated: ready && live,
      mx: Math.round(Math.max(-1, Math.min(1, mx)) * 1000) / 1000,
      mz: Math.round(Math.max(-1, Math.min(1, mz)) * 1000) / 1000,
      throttle,
      bay,
      sight: held.sight,
      stick: held.stick,
      fire: held.fire,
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
      held.sight = held.stick = held.fire = false;
      net.api("background", {}).catch(() => {});
      wake?.release?.();
      wake = null;
    } else if (net.credential) {
      net.kick();
      if ("wakeLock" in navigator && enabled) (navigator as any).wakeLock.request("screen").then((w: any) => (wake = w)).catch(() => {});
    }
  });
  void rightAngle;
  if (test)
    (window as any).__bomberPhone = {
      reader,
      held,
      ids,
      orient: (a: number, b: number, g: number) => orientation({ alpha: a, beta: b, gamma: g } as DeviceOrientationEvent),
      setThrottle: (v: number) => thr(v - throttle),
      setBay: (v: boolean) => (bay = v),
      get aim() {
        return aim;
      },
      get role() {
        return role;
      },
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

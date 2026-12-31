/**
 * SUNBOUND's two pages. This file is the display: title, pairing, settings, keyboard and mouse,
 * the on-screen display, map and saves. The phone's page is sunboundphone.ts.
 */
import { DISCIPLINES, clamp, smooth, type SunView, type Tell, POSES, POSE_LIST } from "../shared/sunbound.ts";
import { BOSS_BAR, CAMPAIGNS, FLOWS, campaignOf, emptySave, isCampaign, missionOf, readSave, readSlot, routeOf, unlocked, type CampaignId, type Save, type Slots } from "../shared/sunboundstory.ts";
import { LEVELS, type Level } from "../shared/sunboundwar.ts";
import { AWAY, ROAD, WALK, placeOf } from "../shared/sunboundplaces.ts";
import { courseOf, RIDE, SITES, height, ridePoint, standOf } from "../shared/sunboundworld.ts";
import { Connection } from "./net.ts";
import { Line } from "./sunboundline.ts";
import { Unpack } from "../shared/sunbounddelta.ts";
import { drawQR } from "./qr.ts";
import { SunAudio } from "./sunboundaudio.ts";
import { Voices } from "./sunboundvoice.ts";
import { Tapes } from "./sunboundtapes.ts";
import { Warnings, sign, tellColour } from "./sunboundwarn.ts";
import { FONT, KitHud, Tips, cap, yielded, type Pen } from "./sunboundhud.ts";
import { OperationHud, heldOver, reportRows } from "./sunboundophud.ts";
import { Controls } from "./sunboundinput.ts";
import { ACTIONS, Bindings, GROUPS, nameOf, plain, usable, words, type Action } from "./sunboundkeys.ts";
import { VIEWS, type View } from "./sunboundcine.ts";
import { SunScene } from "./sunboundscene.ts";
import { Screen } from "./sunboundscreen.ts";
import { report } from "./sunboundperf.ts";
import { CUES, GUIDE_MODES, REVEALS, amount, cuesOf, type GuideMode } from "../shared/sunboundguide.ts";
import { Helion, caption, firstMode } from "./sunboundguide.ts";
import { PRESETS, PRESET_NAME, cleanOver, isPreset, type Gfx, type Preset } from "./sunboundquality.ts";
import { Studio } from "./sunboundstudio.ts";
import { Coach } from "./sunboundcoach.ts";
import { TAUGHT, lessonOf, type Lesson } from "../shared/sunboundadvice.ts";
import { phonePage } from "./sunboundphone.ts";
import { clock, spoils, warMap } from "./sunboundwarmap.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const text = (id: string, s: string) => {
  const e = $(id);
  if (e.textContent !== s) e.textContent = s;
};
export const store = {
  get(k: string) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* private mode: not kept */
    }
  },
};
/** A colour for each place in the party. Names always go with them. */
const SEAT = ["#f7dfae", "#8fdccb", "#ffab9a", "#c3bdf5"];
let errorTimer = 0;
export function fail(e: unknown) {
  text("error", e instanceof Error ? e.message : String(e));
  clearTimeout(errorTimer);
  errorTimer = window.setTimeout(() => text("error", ""), 6000);
}

if (location.pathname.startsWith("/sunbound/phone") || location.pathname === "/phone") phonePage();
else display();

type Options = { mode: string; level: string; view: string; /** The views have been a choice since this was saved. */ seen: number; shake: number; flash: number; widen: boolean; hand: string; fov: number; mouse: number; invert: boolean; calm: boolean; full: boolean; autoFull: boolean; preset: string; ease: boolean; over: Record<string, unknown>; limit: number; bright: number; gamma: number; immersive: boolean; cine: number; smooth: number; steadyWorm: number; steadySled: number; hud: boolean; subs: boolean; spoken: boolean; sfx: number; music: number; talk: number; amb: number; diag: boolean; aimSpeed: number; raw: boolean; sprintTap: boolean; guardTap: boolean; draw: boolean; tips: boolean; warn: number; timing: boolean; palette: string; assist: number; hints: number; bob: number; breath: number; sway: number; landing: number; rush: number; tilt: number; often: number; blur: number; auto: boolean; guide: string; looks: string; caps: boolean };
function display() {
  const canvas = $<HTMLCanvasElement>("view"),
    hud = $<HTMLCanvasElement>("hud"),
    pen = hud.getContext("2d")!;
  $("tv").hidden = false;
  canvas.hidden = hud.hidden = false;
  const audio = new SunAudio();
  const voices = new Voices(), tapes = new Tapes();
  void tapes.ready();
  let scene: SunScene;
  try {
    scene = new SunScene(canvas);
  } catch (e) {
    canvas.hidden = true;
    fail("This browser can’t draw SUNBOUND’s world (it needs WebGL 2). Try a current Chrome, Edge, Firefox or Safari. " + (e as Error).message);
    return;
  }
  if (new URLSearchParams(location.search).has("debug")) (window as unknown as { sun: unknown }).sun = { scene, audio };
  const net = new Connection(),
    line = new Line(net);
  net.ask = "&delta=1";
  net.reader = () => {
    const u = new Unpack();
    return (m) => u.take(m);
  };
  // The phone's own movement comes ahead of the world's pictures.
  net.onNote = (k, d) => k === "b" && scene.held2(d);
  line.onClear = () => send();
  let v: SunView | null = null;
  const helion = new Helion(),
    opHud = new OperationHud();
  let screen = "title";
  let origin = "",
    place = "/sunbound";
  /** A friend has their own menu open while the others play on. */
  let aside = false;
  const guest = () => !!v && v.seat > 0;
  /** Two campaigns, each with a save of its own. The original's keeps the name it always had. */
  const KEY: Record<CampaignId, string> = { original: "sunbound-save", reenacted: "sunbound-save-reenacted" },
    SEEN: Record<CampaignId, string> = { original: "sunbound-seen", reenacted: "sunbound-seen-reenacted" },
    BOTH: CampaignId[] = ["original", "reenacted"];
  /** Moving to another address brings the campaigns along, once, unless they have already begun here. */
  const carried = /^#save=([\w%.*!~'()-]+)$/.exec(location.hash);
  if (carried) {
    try {
      const raw = JSON.parse(decodeURIComponent(carried[1])) as unknown;
      for (const o of Array.isArray(raw) ? raw.slice(0, 2) : [raw]) {
        const there = readSave(o),
          key = KEY[campaignOf(there)],
          here = readSlot(store.get(key), campaignOf(there));
        if (!here.at && Object.keys(here.done).length < Object.keys(there.done).length + (there.at ? 1 : 0)) store.set(key, JSON.stringify(there));
      }
    } catch {
      /* not a save: start fresh */
    }
    history.replaceState(null, "", location.pathname + location.search);
  }
  const slots: Slots = { original: readSlot(store.get(KEY.original), "original"), reenacted: readSlot(store.get(KEY.reenacted), "reenacted") };
  const lastPlayed = store.get("sunbound-campaign");
  let campaign: CampaignId = isCampaign(lastPlayed) ? lastPlayed : "original";
  /** The save of the campaign being looked at: always one of the two above. */
  let save: Save = slots[campaign];
  /** Into the slot it says it is for, whichever campaign is on the screen now. */
  const keep = (s: Save) => {
    const c = campaignOf(s);
    slots[c] = s;
    if (c === campaign) save = s;
    store.set(KEY[c], JSON.stringify(s));
  };
  function choose(c: CampaignId) {
    campaign = c;
    save = slots[c];
    store.set("sunbound-campaign", c);
    title();
  }
  let savedMark = "";

  // ——— settings ———
  const gentle = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const opt: Options = { mode: "full", level: "warrior", view: "auto", seen: 0, shake: gentle ? 0.2 : 0.8, flash: gentle ? 0.35 : 1, widen: true, hand: "right", fov: 60, mouse: 1, invert: false, calm: gentle, full: false, autoFull: true, preset: "", ease: true, over: {}, limit: 0, bright: 1, gamma: 1, immersive: false, cine: gentle ? 0.3 : 1, smooth: 0, steadyWorm: 0.4, steadySled: 0.4, hud: false, subs: true, spoken: true, sfx: 0.9, music: 0.7, talk: 0.9, amb: 0.8, diag: false, aimSpeed: 1, raw: false, sprintTap: false, guardTap: false, draw: false, tips: true, warn: 2, timing: true, palette: "usual", assist: 1, hints: 2, bob: gentle ? 0.3 : 0.8, breath: 0.8, sway: 0.8, landing: gentle ? 0.3 : 0.8, rush: gentle ? 0 : 1, tilt: gentle ? 0.2 : 0.8, often: gentle ? 0 : 1, blur: 0, auto: false, guide: "guided", looks: "once", caps: false };
  const usual = { ...opt };
  try {
    const o = JSON.parse(store.get("sunbound-options") || "{}");
    for (const k of Object.keys(opt) as (keyof Options)[]) if (typeof o[k] === typeof opt[k]) (opt as Record<string, unknown>)[k] = o[k];
    // Saved before there was a choice: "your own eyes" was only what everybody had.
    if (!opt.seen && opt.view === "first") opt.view = "auto";
    opt.seen = 1;
    opt.guide = firstMode(o);
  } catch {
    /* unreadable: use the defaults */
  }
  if (!Object.hasOwn(LEVELS, opt.level)) opt.level = "warrior";
  if (!GUIDE_MODES.includes(opt.guide as GuideMode)) opt.guide = "guided";
  for (const [k, l] of Object.entries(LEVELS)) {
    const o = document.createElement("option");
    o.value = k;
    o.textContent = l.name;
    $("optLevel").append(o);
  }
  const rebinds: (() => unknown)[] = [];
  const bind = (id: string, k: keyof Options) => {
    const e = $<HTMLInputElement>(id),
      put = () => (e.type === "checkbox" ? (e.checked = opt[k] as boolean) : (e.value = String(opt[k])));
    put();
    rebinds.push(put);
    e.oninput = () => {
      (opt as Record<string, unknown>)[k] = e.type === "checkbox" ? e.checked : typeof opt[k] === "number" ? Number(e.value) : e.value;
      store.set("sunbound-options", JSON.stringify(opt));
      applyOptions();
      if (k === "tips" && opt.tips) {
        // Turning them on again tells them all again.
        tips.forget();
        store.set("sunbound-tips", "");
      }
      if ((k === "mode" || k === "hand" || k === "level" || k === "assist" || k === "hints" || k === "auto") && net.credential) sendOptions().catch(fail);
    };
  };
  const applyOptions = () => {
    scene.opt.fov = opt.fov;
    scene.opt.calm = opt.calm;
    scene.opt.shake = clamp(opt.shake, 0, 1);
    scene.opt.flash = clamp(opt.flash, 0, 1);
    scene.opt.widen = opt.widen;
    scene.opt.view = VIEWS.some((o) => o.id === opt.view) ? (opt.view as View) : "auto";
    scene.opt.often = opt.often;
    scene.opt.blur = opt.calm ? 0 : clamp(opt.blur, 0, 1);
    scene.opt.warn = opt.warn;
    scene.opt.palette = opt.palette;
    Object.assign(scene.opt.move, { bob: opt.bob, breath: opt.breath, sway: opt.sway, landing: opt.landing, rush: opt.rush, tilt: opt.tilt });
    Object.assign(scene.opt, { cine: clamp(opt.cine, 0, 1), smooth: clamp(opt.smooth, 0, 1), steadyWorm: clamp(opt.steadyWorm, 0, 1), steadySled: clamp(opt.steadySled, 0, 1) });
    scene.gfx.bright = clamp(opt.bright, 0.5, 2);
    scene.gfx.gamma = clamp(opt.gamma, 0.6, 1.6);
    drawSigns();
    text("levelNote", LEVELS[opt.level as Level]?.note ?? "");
    audio.levels(opt.sfx, opt.music, opt.talk, opt.amb);
    helion.mode = opt.guide as GuideMode;
    $("diag").hidden = !opt.diag;
  };
  const sendOptions = () => net.api("sunbound/act", { do: "options", cinema: opt.mode === "cinema", hand: opt.hand, level: opt.level, assist: opt.assist, hints: opt.hints, auto: opt.auto });
  bind("optOften", "often"), bind("optBlur", "blur"), bind("optAutoFull", "autoFull"), bind("optBright", "bright"), bind("optGamma", "gamma"), bind("optImmersive", "immersive");
  bind("optGuide", "guide"), bind("optLooks", "looks"), bind("optCaps", "caps");
  bind("optCine", "cine"), bind("optSmooth", "smooth"), bind("optSteadyWorm", "steadyWorm"), bind("optSteadySled", "steadySled"), bind("optAuto", "auto");
  bind("optMode", "mode"), bind("optHand", "hand"), bind("optFov", "fov"), bind("optMouse", "mouse"), bind("optInvert", "invert"), bind("optCalm", "calm");
  bind("optLevel", "level"), bind("optView", "view"), bind("optShake", "shake"), bind("optFlash", "flash"), bind("optWiden", "widen");
  bind("optHud", "hud"), bind("optSubs", "subs"), bind("optSpoken", "spoken"), bind("optSfx", "sfx"), bind("optMusic", "music"), bind("optTalk", "talk"), bind("optAmb", "amb"), bind("optDiag", "diag");
  bind("optAim", "aimSpeed"), bind("optRaw", "raw"), bind("optSprint", "sprintTap"), bind("optGuard", "guardTap"), bind("optDraw", "draw"), bind("optTips", "tips");
  bind("optWarn", "warn"), bind("optTiming", "timing"), bind("optPalette", "palette"), bind("optAssist", "assist"), bind("optHints", "hints");
  bind("optBob", "bob"), bind("optBreath", "breath"), bind("optSway", "sway"), bind("optLanding", "landing"), bind("optRush", "rush"), bind("optTilt", "tilt");
  // What each signal means, drawn exactly as it is in a fight.
  const MEANS = ["Guard, parry or dodge", "Heavy: parry it as it falls", "No guard holds: dodge", "Not the usual way: a feint, a shot or a shock through the ground"];
  const drawSigns = () => {
    $("signs").replaceChildren(
      ...MEANS.map((m, i) => {
        const li = document.createElement("li"),
          c = document.createElement("canvas"),
          x = c.getContext("2d")!;
        c.width = c.height = 52;
        x.lineCap = "round";
        x.lineWidth = 6;
        x.strokeStyle = tellColour(opt.palette, i as Tell);
        sign(x, i as Tell, 26, 26, 17);
        x.stroke();
        li.append(c, m);
        return li;
      }),
    );
  };
  const saveOptions = () => store.set("sunbound-options", JSON.stringify(opt));
  // ——— how much is drawn ———
  /** A first guess from what the browser says of the graphics card. Auto Optimize corrects it. */
  const guess = (): Preset => {
    const gl = scene.gfx.gl,
      e = gl.getExtension("WEBGL_debug_renderer_info"),
      card = String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    if (/swiftshader|llvmpipe|software|basic render/i.test(card)) return "performance";
    if (/mali-[gt]\d{2}\b|adreno.*\b[3-5]\d{2}\b|intel.*(hd|uhd) graphics/i.test(card)) return "low";
    if (/intel|adreno|mali|powervr/i.test(card)) return "medium";
    return "high";
  };
  if (!isPreset(opt.preset)) {
    // The setting this page had before had three steps and "auto".
    const old = scene.r.pref;
    opt.preset = old === "auto" ? guess() : old;
    if (old !== "auto") opt.ease = false;
  }
  const quality = $<HTMLSelectElement>("optQuality"),
    parts: { k: keyof Gfx; e: HTMLSelectElement }[] = [];
  for (const [k, n] of Object.entries(PRESET_NAME)) quality.append(new Option(n, k));
  const OFF = ["Off", "Some", "Full"];
  const PARTS: [keyof Gfx, string, [string, number | boolean][]][] = [
    ["scale", "Sharpness of the picture", [["50%", 0.5], ["60%", 0.6], ["67%", 0.67], ["75%", 0.75], ["85%", 0.85], ["100%", 1]]],
    ["surface", "Texture of sand, stone and metal", [["Plain", 0], ["Near you", 1], ["Everywhere", 2]]],
    ["shadow", "Shadows", [["Off", 0], ["Minimal", 1], ["Low", 2], ["High", 3], ["Ultra", 4]]],
    ["draw", "How far things are drawn", [["Near", 0.6], ["Shorter", 0.75], ["Nearly all", 0.9], ["As designed", 1], ["Farther", 1.35]]],
    ["sand", "Sand thrown up", [["A little", 0.35], ["Some", 0.5], ["Most", 0.8], ["Full", 1], ["More", 1.25]]],
    ["motes", "Particles at once", [["380", 380], ["650", 650], ["1200", 1200], ["1900", 1900], ["2350", 2350]]],
    ["detail", "Fineness of the dunes and stones", [["Coarse", 0], ["Low", 1], ["Medium", 2], ["High", 3]]],
    ["reflect", "Reflections", [["Off", 0], ["The sky", 1], ["Sky, suns and storm", 2]]],
    ["aa", "Smooth edges", [["Off", false], ["On", true]]],
    ["ao", "Soft shadow where things meet", [["Off", false], ["On", true]]],
    ["bloom", "Glow of bright things", OFF.map((n, i) => [n, i])],
    ["air", "Heat, haze and running sand", OFF.map((n, i) => [n, i])],
    ["cloth", "Cloaks that move", [["Hanging", 0], ["Near you", 1], ["All", 2]]],
    ["people", "Movement of far-off people", [["Half as often", 0], ["Half as often, far off", 1], ["Every frame", 2]]],
    ["vehicle", "Wakes, dust and tracks of the sled and the creature", [["Few", 0.4], ["Some", 0.6], ["Most", 0.8], ["Full", 1], ["More", 1.25]]],
  ];
  const lookNow = () => ({ ...PRESETS[opt.preset as Preset], ...cleanOver(opt.over) });
  for (const [k, name, picks] of PARTS) {
    const l = document.createElement("label"),
      e = document.createElement("select");
    l.append(name, e);
    for (const [n, v] of picks) e.append(new Option(n, String(v)));
    e.onchange = () => {
      const v = picks[e.selectedIndex][1];
      if (PRESETS[opt.preset as Preset][k] === v) delete opt.over[k];
      else opt.over[k] = v;
      applyLook();
    };
    parts.push({ k, e });
    $("gfxList").append(l);
  }
  let before: string = opt.preset === "performance" ? guess() : opt.preset;
  function applyLook(first = false) {
    const over = cleanOver(opt.over),
      g = lookNow();
    opt.over = over;
    scene.setLook({ preset: opt.preset as Preset, over, auto: opt.ease, limit: opt.limit });
    quality.value = opt.preset;
    $<HTMLInputElement>("optPerf").checked = opt.preset === "performance";
    $<HTMLInputElement>("optEase").checked = opt.ease;
    $<HTMLSelectElement>("optLimit").value = String(opt.limit);
    for (const { k, e } of parts) {
      const i = PARTS.find((p) => p[0] === k)![2].findIndex((p) => p[1] === g[k]);
      e.selectedIndex = i;
    }
    if (!first) saveOptions();
    lookNote();
  }
  function lookNote() {
    const g = scene.governor,
      n = Object.keys(opt.over).length;
    text("easeNote", (n ? n + (n === 1 ? " part is" : " parts are") + " set by you. " : "") + (opt.ease && (g.level || g.pace === 2) ? "Easing now: " + (g.level ? "step " + g.level + " of 8" : "") + (g.pace === 2 ? (g.level ? ", " : "") + "every second refresh" : "") + "." : ""));
    const shown = 1000 / g.want();
    text("limitNote", opt.limit && Math.abs(shown - opt.limit) > 2 ? `This screen refreshes ${g.rate} times a second, so the nearest even beat is ${Math.round(shown)}.` : "");
  }
  const pick = (p: string) => {
    if (p === "performance" && opt.preset !== p) before = opt.preset;
    opt.preset = p;
    opt.over = {};
    applyLook();
  };
  quality.onchange = () => pick(quality.value);
  $("optPerf").onchange = () => pick($<HTMLInputElement>("optPerf").checked ? "performance" : before === "performance" ? "medium" : before);
  $("optEase").onchange = () => ((opt.ease = $<HTMLInputElement>("optEase").checked), applyLook());
  $("optLimit").onchange = () => ((opt.limit = Number($<HTMLSelectElement>("optLimit").value)), applyLook());
  setInterval(() => screen === "options" && lookNote(), 700);
  applyLook(true);
  $("optReset").onclick = () => {
    const keep = opt.full;
    Object.assign(opt, usual, { over: {}, preset: guess(), full: keep });
    tips.forget();
    saveOptions();
    for (const f of rebinds) f();
    applyOptions();
    applyLook();
    if (net.credential) sendOptions().catch(fail);
    text("optReset", "Defaults restored");
    setTimeout(() => text("optReset", "Restore defaults"), 2500);
  };
  // ——— the whole screen ———
  const whole = new Screen(opt.full, (on) => {
    opt.full = on;
    saveOptions();
  });
  const showFull = () => {
    document.documentElement.classList.toggle("filled", whole.on);
    document.querySelectorAll<HTMLElement>("[data-full]").forEach((b) => {
      b.hidden = !whole.able;
      b.firstElementChild!.textContent = whole.on ? "Leave fullscreen" : "Fullscreen";
    });
    text("fullNote", whole.able ? "" : "This browser can’t give a page the whole screen. The game fills its window instead.");
  };
  whole.onChange = showFull;
  showFull();
  document.querySelectorAll<HTMLElement>("[data-full]").forEach((b) => (b.onclick = () => void whole.toggle()));
  /** At a click that starts or resumes play. */
  const fill = () => {
    if (whole.wanted || opt.autoFull) void whole.enter();
  };
  applyOptions();

  // ——— screens ———
  const SCREENS = ["title", "campaigns", "missions", "party", "pairing", "options", "keysScreen", "pauseScreen", "mapScreen", "deadScreen", "doneScreen", "photo", "replay"];
  let back = "title";
  function show(s: string) {
    if (s === screen && s && !$(s).hidden) return;
    if (studio.mode && s !== "photo" && s !== "replay") studio.close();
    screen = s;
    for (const id of SCREENS) $(id).hidden = id !== s;
    canvas.classList.toggle("aim", !s);
    if (s && document.pointerLockElement) document.exitPointerLock();
    if (s) (s === "title" && !$("continue").hidden ? $("continue") : $(s).querySelector<HTMLElement>("nav button:not([hidden]), button:not([hidden]):not(:disabled)"))?.focus({ preventScroll: true });
    else (document.activeElement as HTMLElement | null)?.blur();
    scene.calib = s === "pairing";
  }
  /** Leaving a photograph or a replay: to the menu it was opened from, or straight back into the world. */
  let direct = false,
    /** On the way back in, waiting for the server's word (which going it is, 0 for none); and whether Escape was pressed meanwhile. */
    leaving = 0,
    goings = 0,
    stopAgain = false;
  const leaveStudio = async () => {
    if (leaving) return;
    studio.close();
    if (!direct) return show(home());
    aside = false;
    if (v?.paused && !v.seat) {
      const me = (leaving = ++goings), from = screen;
      await net.api("resume", {}).catch(fail);
      // The newest picture may still say paused: the answer can overtake it.
      for (let i = 0; i < 60 && v?.paused && !stopAgain && leaving === me && screen === from; i++) await new Promise((r) => setTimeout(r, 50));
      // A late word never takes away what the player has opened since.
      if (leaving !== me) return;
      leaving = 0;
      if (screen && screen !== from) return void (stopAgain = false);
    }
    show(home());
    if (stopAgain) {
      stopAgain = false;
      return void (guest() ? pause() : net.api("pause", {}).catch(fail));
    }
    if (!screen && v?.phone !== "ready") lockMouse();
  };
  const studio: Studio = new Studio(scene, canvas, () => void leaveStudio());
  const photo = async () => {
    if (!v || v.phase !== "play" || studio.mode) return;
    direct = !screen;
    leaving = 0;
    controls.release();
    // Alone, the world waits. With friends it goes on, and only this picture stands still.
    if (v.crew.length > 1) {
      if (direct) (aside = true), send(true);
    } else if (!v.paused) await net.api("pause", {}).catch(fail);
    studio.photo();
    show("photo");
  };
  const replay = () => {
    if (!v || studio.mode) return;
    direct = false;
    leaving = 0;
    if (!studio.replay()) return fail("There is nothing to look back at yet.");
    show("replay");
  };
  /** Paused in the middle of the war: what it has cost so far, counted from the roll itself. */
  const operation = (s: SunView) => {
    const box = $("opReport"),
      sum = s.army ? scene.orris.front.ranks.count() : null;
    box.hidden = !sum;
    if (!sum) return;
    const rows = reportRows(sum[0], sum[1], s.props.ships ?? 0),
      mark = rows.join();
    if (box.dataset.s === mark) return;
    box.dataset.s = mark;
    box.replaceChildren(...rows.map((r, i) => {
      const tr = document.createElement("tr");
      tr.append(...r.map((c, k) => { const e = document.createElement(i && k ? "td" : "th"); e.textContent = c; return e; }));
      return tr;
    }));
  };
  const home = () => (v && v.phase !== "menu" ? (v.phase === "dead" ? "deadScreen" : v.phase === "done" ? "doneScreen" : v.paused || aside ? "pauseScreen" : "") : guest() ? "party" : "title");
  const goBack = () => {
    // The world may have moved on under a menu.
    show(guest() || back === "party" ? home() : back === "pauseScreen" || back === "title" ? back : home());
  };
  document.querySelectorAll<HTMLElement>("[data-back]").forEach((b) => (b.onclick = goBack));
  const open = (s: string) => {
    back = screen;
    show(s);
  };
  const click = (id: string, f: () => unknown) =>
    ($(id).onclick = async () => {
      audio.wake();
      try {
        await f();
      } catch (e) {
        fail(e);
      }
    });
  /** The first mission still to be done, on its own campaign's road. */
  const nextIn = (s: Save) => routeOf(s.c).find((m) => !s.done[m.id] && unlocked(s, m.id))?.id;
  function title() {
    text("campaignName", CAMPAIGNS[campaign].title);
    for (const c of BOTH) {
      const s = slots[c],
        n = nextIn(s);
      text("slotGo_" + c, s.at ? "Continue" : n ? (Object.keys(s.done).length ? "Next mission" : "Start") : "Choose a mission");
      text("slotNext_" + c, (s.at ? "At: " : n ? "Next: " : "") + (missionOf(s.at?.m ?? n ?? "")?.name ?? "Every mission is finished. All of them are still on the map.") + (Object.keys(s.done).length ? ` (${Object.keys(s.done).length} of ${routeOf(c).length} finished)` : ""));
      $("slotMap_" + c).hidden = !s.at && !Object.keys(s.done).length;
    }
    $("continue").hidden = !save.at;
    if (save.at) {
      const m = missionOf(save.at.m);
      text("continueAt", m ? m.name : "");
    }
    text("lessonState", slots.original.taught || slots.reenacted.taught ? "Done. Again whenever you like" : "About three minutes");
    text("start", BOTH.some((c) => slots[c].at || Object.keys(slots[c].done).length) ? "Campaigns" : "Start campaign");
  }
  title();

  // ——— room ———
  let opening: Promise<void> | null = null;
  async function sync() {
    let best = Infinity,
      off = 0;
    for (let i = 0; i < 3; i++) {
      await net.clock();
      if (net.latency < best) {
        best = net.latency;
        off = net.offset;
      }
    }
    net.offset = off;
  }
  function attach(r: { code: string; credential?: string; publicOrigin?: string; home?: string; state?: SunView; serverTime?: number }) {
    net.room = r.code;
    if (r.credential) net.credential = r.credential;
    origin = r.publicOrigin || "";
    place = r.home ?? "/sunbound";
    try {
      sessionStorage.setItem("sunbound-host", JSON.stringify({ room: net.room, credential: net.credential }));
    } catch {
      /* no session storage: a refresh starts a new room */
    }
    if (r.state) got(r.state, r.serverTime ?? Date.now());
    net.gone = false;
    void net.stream();
  }
  /** The room is made the first time it is needed, then kept for the whole visit. */
  function room() {
    if (net.credential) return Promise.resolve();
    return (opening ??= (async () => {
      try {
        await sync();
        const r = await net.api("create", { game: "sunbound", save: { slots } });
        seq = 0;
        controls.resume(0);
        attach(r);
        showQR(r.pair);
        await sendOptions();
      } finally {
        opening = null;
      }
    })());
  }
  /** After a refresh: take the same room, and the same katana, back. */
  async function reattach() {
    let old: { room: string; credential: string } | null = null;
    try {
      old = JSON.parse(sessionStorage.getItem("sunbound-host") || "null");
    } catch {
      return;
    }
    if (!old?.room || !old.credential) return;
    net.room = old.room;
    net.credential = old.credential;
    try {
      await sync();
      const d = await net.api("sunbound/display", {});
      seq = d.seq;
      controls.resume(d.slash);
      const s = await net.api("state");
      // Whatever is being played here is the campaign on this page, too.
      if (s.state.phase !== "menu") choose(s.state.campaign);
      if (s.state.phase === "play" && !s.state.paused && !s.state.seat) await net.api("pause", {});
      attach({ code: old.room, publicOrigin: d.publicOrigin, home: d.home, state: s.state, serverTime: s.serverTime });
      if (s.state.phase !== "menu") await scene.load(s.state.mission);
    } catch {
      net.room = net.credential = "";
      sessionStorage.removeItem("sunbound-host");
    }
  }
  net.onGone = () => {
    const was = guest();
    aside = false;
    net.room = net.credential = "";
    sessionStorage.removeItem("sunbound-host");
    v = null;
    scene.menu = true;
    scene.view = null;
    title();
    show("title");
    fail(was ? "That party is over for you: it ended, or the host removed you. The missions you finished are kept." : "The game server restarted. Your progress is saved here: choose Continue.");
  };
  let link = "";
  net.onStatus = (s) => (link = s);
  net.onState = (s) => got(s.state, s.serverTime);

  function showQR(token: string) {
    $("qr").hidden = !origin;
    // A friend's phone goes to the friend's own sword: the code carries their place in the party.
    const code = net.room + (guest() ? "-" + (v!.seat + 1) : "");
    if (origin) drawQR($<HTMLCanvasElement>("qr"), origin + place + "/phone?room=" + code + "#pair=" + token);
    text("pairUrl", (origin || location.origin).replace(/^https?:\/\//, "") + place + "/phone");
    text("pairCode", code);
    text("pairNote", origin ? "The phone and this display can be on different networks." : "This server has no public HTTPS address, so phones can’t share motion with it. Keyboard and mouse play everything.");
  }
  async function pair() {
    open("pairing");
    text("pairStatus", "Opening a room…");
    await room();
    showQR((await net.api("pair", {})).pair);
    pairState();
  }
  function pairState() {
    const p = v?.phone ?? "none";
    text("pairStatus", { none: "Waiting for a phone…", away: "The phone dropped out. Open its page again.", setup: "Phone connected. Follow the steps on it and match this blade.", ready: "Mourning Star is in your hand. Move it." }[p]);
    text("katanaState", { none: "No katana paired", away: "Katana away", setup: "Katana being set up", ready: "Katana ready" }[p]);
  }

  // ——— friends ———
  const nameBox = $<HTMLInputElement>("partyName"),
    codeBox = $<HTMLInputElement>("partyCode");
  nameBox.value = store.get("sunbound-name") || "";
  nameBox.oninput = () => store.set("sunbound-name", nameBox.value);
  codeBox.onkeydown = (e) => {
    if (e.key === "Enter") $("partyJoin").click();
  };
  const PHONES = { none: "No katana", away: "Katana away", setup: "Setting up a katana", ready: "Katana ready" };
  let crewKey = "";
  function partyState() {
    const s = v,
      many = !!s && s.crew.length > 1,
      inside = !!s && (s.open || many),
      mine = guest();
    text("friendState", many ? s!.crew.length + " swords, code " + net.room : s?.open ? "Open, code " + net.room : "Up to four, by code");
    $("partyDoor").hidden = inside;
    $("partyRoom").hidden = !inside;
    $("partyInvite").hidden = !s?.open;
    $("partyLeave").hidden = !mine;
    $("partyBack").hidden = mine && s!.phase === "menu";
    $("partyGo").hidden = mine || s?.phase !== "menu";
    $("partyClose").hidden = mine;
    text("partyClose", s?.open ? "Close to new friends" : "Open to friends again");
    text("partyTitle", !inside ? "Play with friends" : mine ? s!.crew[0].n + "’s party" : "Your party");
    if (!inside || !s) return;
    text("partyShown", net.room);
    const c = CAMPAIGNS[mine || s.phase !== "menu" ? s.campaign : campaign];
    text("partyCampaign", "Campaign: " + c.name + ", " + c.title + ".");
    text("partyUrl", (origin || location.origin).replace(/^https?:\/\//, "") + place);
    text("partyStatus", mine ? (s.phase === "menu" ? "Waiting for " + s.crew[0].n + " to choose a mission." : "") : many ? "" : "Waiting for a friend. You can start without them: they can join partway through.");
    const key = JSON.stringify([s.crew, s.seat]);
    if (key === crewKey) return;
    crewKey = key;
    $("crew").textContent = "";
    for (const c of s.crew) {
      const li = document.createElement("li"),
        n = document.createElement("b"),
        p = document.createElement("span");
      n.textContent = c.n + (c.seat === s.seat ? " (you)" : c.seat ? "" : " (host)");
      n.style.color = SEAT[c.seat];
      p.textContent = c.away ? "Screen closed" : PHONES[c.phone];
      li.append(n, p);
      if (!mine && c.seat) {
        const b = document.createElement("button");
        b.textContent = "Remove";
        b.setAttribute("aria-label", "Remove " + c.n);
        b.onclick = () => net.api("sunbound/act", { do: "remove", seat: c.seat }).catch(fail);
        li.append(b);
      }
      $("crew").append(li);
    }
  }
  const party = () => {
    partyState();
    open("party");
  };
  click("friends", party);
  click("pauseFriends", party);
  click("partyHost", async () => {
    await room();
    await net.api("sunbound/act", { do: "party", open: true, name: nameBox.value });
  });
  click("partyClose", () => net.api("sunbound/act", { do: "party", open: !v?.open }));
  click("partyGo", () => $("start").click());
  click("partyPair", pair);
  click("partyCopy", async () => {
    const url = (origin || location.origin) + (place || "/") + "?join=" + net.room;
    try {
      await navigator.clipboard.writeText(url);
      text("partyStatus", "Copied. Send it to your friends.");
    } catch {
      text("partyStatus", url);
    }
  });
  const remember = (code: string, credential: string) => sessionStorage.setItem("sunbound-host", JSON.stringify({ room: code, credential }));
  const joinWith = (code: string, more: Record<string, unknown>) => fetch("/api/join?room=" + code, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: "display", ...more }) });
  /** Which code has been looked up: joining is a second press, once they know what it is they join. */
  let looked = "";
  codeBox.oninput = () => {
    looked = "";
    $("partyLook").hidden = true;
    text("partyJoin", "Join");
  };
  click("partyJoin", async () => {
    const code = codeBox.value.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      codeBox.focus();
      return fail("Enter the six letters and numbers from your friend’s screen.");
    }
    if (code === net.room) return fail("That is this game’s own code. Give it to a friend.");
    const refuse = (r: Response, a: { error?: string }) => {
      if (!r.ok) throw Error(r.status === 404 ? "No game has that code. Check it with your friend." : a.error || "Couldn’t join. Try again.");
    };
    if (looked !== code) {
      text("partyJoin", "Looking…");
      try {
        const r = await joinWith(code, { look: true }),
          a = (await r.json().catch(() => ({}))) as { error?: string; party?: { host: string; campaign: CampaignId; mission: string; open: boolean } };
        refuse(r, a);
        if (!a.party || !isCampaign(a.party.campaign)) throw Error("That code belongs to another game.");
        if (!a.party.open) throw Error("That game isn’t open to friends. Ask the host to choose Play with friends.");
        const c = CAMPAIGNS[a.party.campaign];
        looked = code;
        text("partyLook", `${a.party.host} is playing ${c.name}: ${c.title}${a.party.mission ? ", in " + a.party.mission : ""}. The missions you finish go to your own ${c.name} campaign.`);
        $("partyLook").hidden = false;
      } finally {
        text("partyJoin", looked === code ? "Join this party" : "Join");
      }
      return;
    }
    text("partyJoin", "Joining…");
    try {
      const r = await joinWith(code, { name: nameBox.value, save: { slots } });
      const a = await r.json().catch(() => ({}));
      refuse(r, a);
      if (new URLSearchParams(location.search).has("join")) history.replaceState(null, "", location.pathname);
      if (net.credential) {
        // This page was already hosting a room of its own: start clean in the new one.
        remember(a.code, a.credential);
        return location.reload();
      }
      await sync();
      seq = 0;
      controls.resume(0);
      attach(a);
      showQR(a.pair);
      await sendOptions();
      partyState();
    } finally {
      looked = "";
      $("partyLook").hidden = true;
      text("partyJoin", "Join");
    }
  });
  const leave = async () => {
    net.stop();
    await net.api("sunbound/act", { do: "leave" }).catch(() => {});
    sessionStorage.removeItem("sunbound-host");
    location.reload();
  };
  click("partyLeave", leave);
  click("pauseLeave", leave);
  click("regroup", async () => {
    await net.api("sunbound/act", { do: "regroup" });
    await resume();
  });

  // ——— getting ready ———
  const HINTS = ["A dodge at the last moment opens a counter. Cut straight away.", "Stone leaves no tracks, and hides none.", "Hold guard as a gold blow falls to turn it aside.", "Red means no guard will hold. Move.", "Stand still and gather light: the next strike lands harder.", "A cut across the line of a guard goes through it.", "The creature answers the hand that is calm. Lean, don’t pull.", "A Sinkstone pulls them together. Then one cut is enough.", "Small wrist cuts are as quick as big ones, and kinder to the lamp.", "Small, sharp turns of the phone are read best. It feels turning, not distance.", "F fills the screen. Escape gives it back.", "Friends can lift you when you fall. So can the end of the fight.", "If the blade on the screen has wandered, press Recentre while you hold it still."];
  let hint = Math.floor(Math.random() * HINTS.length),
    closing = 0;
  /** Every kind of lettering on the page, laid out once behind the loading picture: the first use of each stops the page for 10 to 40 ms, and in play that was a dropped frame with the first words. */
  let set = false;
  function faces() {
    if (set) return;
    set = true;
    const e = document.createElement("div");
    e.setAttribute("aria-hidden", "true");
    e.style.cssText = "position:fixed;left:0;top:0;opacity:0;pointer-events:none;white-space:nowrap";
    const kinds = new Set<string>();
    for (const q of Array.from(document.body.querySelectorAll("*"))) {
      const c = getComputedStyle(q);
      kinds.add(["font-family", "font-size", "font-weight", "font-style", "font-variant-numeric", "font-variant-caps", "letter-spacing", "text-transform"].map((k) => k + ":" + c.getPropertyValue(k)).join(";"));
    }
    for (const kind of kinds) {
      const s = document.createElement("span");
      s.style.cssText = kind;
      s.textContent = "Aa Zz 0123456789 .,:;!?'’“”…—–-+×·•±◆[]()%/←→↑↓";
      e.append(s);
    }
    document.body.append(e);
    void e.offsetWidth;
    e.remove();
  }
  function loading(mission: string) {
    faces();
    const m = missionOf(mission),
      e = $("loading");
    clearTimeout(closing);
    e.className = "";
    e.hidden = false;
    text("ldAct", m?.act ?? "");
    text("ldName", m?.name ?? "SUNBOUND");
    text("ldTip", HINTS[hint++ % HINTS.length]);
    text("ldHand", v?.phone === "ready" ? "Your phone is the katana." : v?.phone === "setup" ? "The katana is being set up on the phone." : v?.phone === "away" ? "The katana’s phone isn’t answering. Keyboard and mouse work." : "Playing with keyboard and mouse.");
    loaded(0, "");
  }
  function loaded(k: number, step: string) {
    ($("ldBar").firstElementChild as HTMLElement).style.transform = `scaleX(${clamp(k, 0, 1)})`;
    $("ldBar").setAttribute("aria-valuenow", String(Math.round(k * 100)));
    text("ldStep", step ? step + "  " + Math.round(k * 100) + "%" : "");
  }
  function loadingOver() {
    const e = $("loading");
    if (e.hidden) return;
    e.classList.add("going");
    clearTimeout(closing);
    closing = window.setTimeout(() => (e.hidden = true), 620);
  }
  /** Two pictures of the new place, drawn behind the cover. */
  const drawnTwice = () => Promise.race([new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => r())))), new Promise<void>((r) => setTimeout(r, 400))]);
  /** The host is about to start something: get it ready here too. */
  let readyFor = "";
  async function prepare(mission: string) {
    readyFor = mission;
    loading(mission);
    await scene.load(mission, (n, of) => loaded((n / of) * 0.95, "Raising the world"));
    if (readyFor !== mission) return;
    loaded(1, "Ready. Waiting for the others");
    await net.api("sunbound/act", { do: "ready", mission }).catch(() => {});
  }

  // ——— starting ———
  async function begin(act: Record<string, unknown>, mission: string) {
    // Straight from the click, or the browser won't allow it.
    fill();
    loading(mission);
    if (v?.phone !== "ready") lockMouse();
    try {
      await room();
      const many = !!v && v.crew.length > 1;
      if (many) await net.api("sunbound/act", { do: "prepare", mission });
      await scene.load(mission, (n, of) => loaded((n / of) * (many ? 0.8 : 0.95), n < of ? "Raising " + (n < of / 2 ? "the world" : "the sand") : ""));
      // Nobody is left behind in a world that has already begun, but nobody can hold it up for long.
      for (let i = 0; many && i < 100 && v!.crew.some((c) => c.seat && !c.away && !c.set); i++) {
        loaded(0.9, "Waiting for " + v!.crew.filter((c) => c.seat && !c.away && !c.set).map((c) => c.n).join(", "));
        await new Promise((r) => setTimeout(r, 80));
      }
      loaded(1, "Drawing the blade");
      $("loading").classList.add("dark");
      await new Promise((r) => setTimeout(r, 180));
      await net.api("sunbound/act", act);
      for (let i = 0; i < 60 && !(v?.phase === "play" && v.mission === mission); i++) await new Promise((r) => setTimeout(r, 16));
      await drawnTwice();
      // Whoever has paused already keeps their menu: it was hidden here and brought back a moment later.
      const now = v && v.phase !== "menu" ? home() : "";
      if (now !== screen) show(now);
      if (!now && v?.phone !== "ready" && !document.pointerLockElement) lockMouse();
    } finally {
      loadingOver();
    }
  }
  /** Missions whose opening look has been seen on this computer. Kept beside the settings, never in the campaign. */
  const lookedAt = (c: CampaignId) => new Set((store.get(SEEN[c]) ?? "").split(",").filter((m) => m in REVEALS || (c === "reenacted" && m in CUES)));
  const seenIn: Record<CampaignId, Set<string>> = { original: lookedAt("original"), reenacted: lookedAt("reenacted") };
  /** Whether to hold the start for a look at the place. The free practice ground only when asked for every time. */
  const looks = (mission: string) => opt.often > 0 && opt.looks !== "never" && (opt.looks === "always" || (!seenIn[campaign].has(mission) && mission !== "training"));
  /** What a start or a continue asks for: this campaign, its save, and the pictures not seen yet in it. */
  const wish = (mission: string) => ({ campaign, save, reveal: looks(mission), cues: (campaign === "reenacted" ? Object.keys(CUES) : cuesOf(mission)).filter(looks) });
  const start = (mission: string) => begin({ do: "start", mission, ...wish(mission) }, mission);
  const lockMouse = () => controls.lock();
  const keepSave = () => keep(save);
  const missions = () => warMap(save, (id) => (audio.wake(), start(id).catch(fail)), keepSave);
  $("unlockAll").onchange = () => {
    if ($<HTMLInputElement>("unlockAll").checked) save.all = true;
    else delete save.all;
    keepSave();
    missions();
  };
  click("start", () => {
    title();
    open("campaigns");
  });
  const goOn = () => begin({ do: "continue", ...wish(save.at!.m) }, save.at!.m);
  click("continue", goOn);
  for (const c of BOTH) {
    const map = () => {
      choose(c);
      missions();
      open("missions");
    };
    click("slotMap_" + c, map);
    click("slotGo_" + c, () => {
      choose(c);
      const n = nextIn(save);
      return save.at ? goOn() : n ? start(n) : map();
    });
  }
  click("training", () => start("training"));
  click("lessons", () => start("lessons"));
  click("skipLesson", async () => {
    await resume();
    await net.api("sunbound/act", { do: "skip" });
  });
  click("doneMap", async () => {
    await toMenu();
    missions();
    open("missions");
  });
  click("connect", pair);
  click("pausePair", pair);
  click("pairNew", async () => showQR((await net.api("pair", {})).pair));
  click("settings", () => open("options"));
  click("pauseSettings", () => open("options"));
  click("resume", resume);
  click("restart", () => begin({ do: "restart" }, v!.mission));
  const toMenu = async () => {
    await net.api("sunbound/act", { do: "menu" });
    title();
    show("title");
  };
  click("quit", toMenu);
  click("doneMenu", toMenu);
  click("again", () => net.api("sunbound/act", { do: "retry" }));
  click("nextMission", () => {
    const road = routeOf(campaign),
      n = road[road.findIndex((m) => m.id === v?.mission) + 1];
    return n ? start(n.id) : toMenu();
  });
  async function resume() {
    fill();
    aside = false;
    if (guest()) {
      show(home());
      if (!screen && v?.phone !== "ready") lockMouse();
      return;
    }
    await net.api("resume", {});
    show("");
    if (v?.phone !== "ready") lockMouse();
  }
  async function pause() {
    if (guest() && v?.phase === "play") {
      // The others play on: this is only this player's own menu.
      aside = true;
      controls.release();
      send(true);
      return got(v, Date.now() + net.offset, true);
    }
    if (v?.phase === "play" && !v.paused) await net.api("pause", {}).catch(fail);
  }

  // ——— the phone's settings, from here ———
  const TN = [["tnSens", "sens"], ["tnSmooth", "smooth"], ["tnSlash", "slash"], ["tnBuzz", "buzz"]] as const;
  let tuneAt = 0;
  for (const [id, k] of TN)
    $(id).oninput = () => {
      clearTimeout(tuneAt);
      tuneAt = window.setTimeout(() => {
        tuneAt = 0;
        void net.api("sunbound/act", { do: "tune", [k]: Number($<HTMLInputElement>(id).value) }).catch(fail);
      }, 120);
    };
  click("tnAgain", () => net.api("sunbound/act", { do: "tune", again: true }));
  function tuneState(s: SunView, was: SunView | null) {
    const linked = s.phone === "ready" || s.phone === "setup";
    if (was && was.tune.n === s.tune.n && was.phone === s.phone && Math.abs(was.lag - s.lag) < 8 && Math.abs(was.hz - s.hz) < 5) return;
    $("tuneBox").hidden = !linked;
    text("tuneNote", linked ? `Linked${s.lag ? ": " + s.lag + " ms there and back" + (s.lag > 140 ? ", slow. Move the phone nearer the Wi-Fi" : "") : ""}. ${s.hz ? s.hz + " motion readings a second." : "No motion readings yet."}` : "Connect a phone to set how its blade feels.");
    if (!tuneAt) for (const [id, k] of TN) if (document.activeElement !== $(id)) $<HTMLInputElement>(id).value = String(s.tune[k]);
  }
  text("tuneNote", "Connect a phone to set how its blade feels.");
  $("tuneBox").hidden = true;

  // ——— snapshots ———
  /** The last few things said, for the map page. */
  let spoken: string[] = [];
  let heardLine = "";
  /** Said by whoever recorded it. The second campaign has its own people and nobody else speaks for them; elsewhere the computer's own voices read what isn't recorded. */
  function aloud(s: SunView) {
    const c = audio.ctx, took = c ? tapes.say(c, audio.speech, s.sub) : 0;
    if (took) return voices.hush(), took;
    return s.campaign === "reenacted" ? 0 : voices.say(s.sub, opt.talk);
  }
  function got(s: SunView, at: number, again = false) {
    const was = v;
    v = s;
    if (!again) scene.push(s, at);
    if (s.seat) {
      if (s.soon && s.soon !== readyFor) void prepare(s.soon);
      else if (!s.soon && readyFor) {
        readyFor = "";
        void drawnTwice().then(loadingOver);
      } else if (s.phase !== "menu" && was?.mission !== s.mission) void scene.load(s.mission);
    }
    // Some missions run straight on into the next: its models are made while this one is played.
    if (s.phase === "play" && (was?.mission !== s.mission || was.phase !== "play") && s.campaign === "reenacted") {
      const on = FLOWS[s.mission];
      void scene.load(s.mission).then(() => (on ? scene.load(on) : undefined));
      // Their voices are fetched while the first of it is played, a little at a time.
      if (opt.spoken) setTimeout(() => void tapes.ahead(() => v?.phase === "play"), 2500);
    }
    tuneState(s, was);
    if (s.phase !== "play") aside = false;
    if (was?.seat !== s.seat || was?.open !== s.open || was?.phase !== s.phase || JSON.stringify(was?.crew) !== JSON.stringify(s.crew)) partyState();
    // A friend is in the host's campaign for as long as they are here.
    if (s.seat && s.campaign !== campaign) choose(s.campaign);
    const number = s.save.split("|", 1)[0],
      mark = s.campaign + number;
    if (s.phase !== "menu" && mark !== savedMark) {
      const got = readSave(s.save.slice(number.length + 1));
      // A picture that comes late, after the other campaign was chosen, still goes where it belongs.
      if (campaignOf(got) === s.campaign) {
        savedMark = mark;
        keep(got);
      }
    }
    if (!was || was.phone !== s.phone) pairState();
    const shownNow = s.reveal ? (s.reveal.id in CUES ? s.reveal.id : s.mission) : "",
      seen = seenIn[s.campaign];
    if (shownNow && !seen.has(shownNow)) {
      seen.add(shownNow);
      store.set(SEEN[s.campaign], [...seen].join());
    }
    if (was?.mission !== s.mission) spoken = [];
    if (s.sub !== heardLine) (heardLine = s.sub), s.sub && s.phase === "play" && audio.line(s.sub, /^[^a-z:{]{3,}, [a-z ]*radio/.test(s.sub), opt.spoken && !document.hidden ? aloud(s) : 0);
    voices.hold(s.paused), tapes.hold(s.paused);
    if (was && (was.mission !== s.mission || (s.phase !== "play" && was.phase === "play"))) voices.hush(), tapes.hush();
    if (s.sub && s.sub !== spoken.at(-1)) spoken = [...spoken.slice(-5), s.sub];
    // Which screen the state asks for, unless the player has something else open on top.
    const want = home();
    if (["pairing", "options", "keysScreen", "campaigns", "missions", "party", "photo", "replay"].includes(screen) && (s.phase === "menu" ? !(s.seat && screen === "party") : s.paused || aside)) return;
    if (screen === "mapScreen" && !want) return;
    if (want === "pauseScreen") {
      operation(s);
      text("pauseTitle", s.lost ? "The katana slipped away" : "Paused");
      text("pauseText", s.lost ? "The phone stopped answering. Wake it and it takes the blade back, or resume with the keyboard and mouse." : (missionOf(s.mission)?.name ?? "") + ". " + (s.guide ? plain(s.guide.t, s.input === "phone" ? null : keys) : (s.goal?.t ?? "")));
      const boss = s.crew[0]?.n ?? "";
      if (s.seat) {
        text("pauseTitle", s.paused ? (s.crew[0]?.away ? "Waiting for " + boss : boss + " paused the game") : "Your menu");
        text("pauseText", s.paused ? (s.crew[0]?.away ? "Their screen has closed or lost its connection. The game goes on when it is back." : "Only the host can resume it.") : "The others are still playing.");
      }
      $("resume").hidden = !!s.seat && s.paused;
      text("resume", s.seat ? "Back to the game" : "Resume");
      $("skipLesson").hidden = s.mission !== "lessons" || !!s.seat;
      $("restart").hidden = $("quit").hidden = !!s.seat;
      $("pauseLeave").hidden = !s.seat;
      $("regroup").hidden = !s.seat || s.paused;
    } else if (want === "deadScreen") text("deadLine", s.sub || "The sand is patient.");
    else if (want === "doneScreen") {
      const m = missionOf(s.mission)!,
        d = save.done[s.mission],
        road = routeOf(s.campaign),
        next = road[road.findIndex((x) => x.id === s.mission) + 1];
      text("doneAct", m.act);
      text("doneName", m.name);
      text("doneLine", (d ? "Best time " + clock(d.t) + (s.count ? ". You fell " + s.count + (s.count === 1 ? " time." : " times.") : ". You never fell.") : "") + (next ? " Next: " + next.name + "." : " That was the last of it. Every mission is still on the map."));
      $("nextMission").hidden = !next;
      text("nextMission", s.mission === "lessons" ? "Begin the campaign" : "Continue");
      text("doneSpoils", spoils(save, s.mission).join(" "));
      if (s.mission === "lessons") text("doneLine", "Seven lessons. The rest is judgement: watch the weapon, not the face.");
      $("doneMap").hidden = s.mission === "lessons" || !!s.seat;
      if (s.seat) {
        $("nextMission").hidden = true;
        text("doneSpoils", (spoils(save, s.mission).join(" ") + " Waiting for " + s.crew[0].n + " to choose what comes next.").trim());
      }
      $("doneMenu").hidden = !!s.seat;
    }
    if (want === "title" && screen !== "" && screen !== "title" && !["pauseScreen", "deadScreen", "doneScreen", "mapScreen"].includes(screen)) return;
    show(want);
  }
  scene.confirm = () => controls.confirm();
  scene.onEvent = (e, s, early) => {
    audio.event(e, s, early);
    if (e.w !== undefined && e.w !== s.seat) return;
    kitHud.note(e, performance.now());
    warnings.note(e, performance.now());
    if (e.k === "down") kitHud.fell(performance.now());
    if (e.k === "route") helion.ask(performance.now());
    const c = opt.caps ? caption(e.k, e.t) : "";
    if (c) heardOf = { t: c, at: performance.now() };
  };

  let heardOf = { t: "", at: -1e9 };
  /** A look at the place is playing and the world is waiting for it. */
  const looking = () => !!v?.reveal && !v.reveal.over;
  /** On with it: for everyone from the host, for one screen from a friend. */
  const enough = () => {
    if (!v?.reveal) return false;
    if (guest()) scene.pass(v.reveal.n);
    else void net.api("sunbound/act", { do: "skip" }).catch(fail);
    return true;
  };
  // ——— keyboard and mouse ———
  let seq = 0,
    lastT = 0,
    sentAt = 0,
    device: "keys" | "phone" = "keys";
  const playing = () => !!v && v.phase === "play" && !v.paused && !screen;
  const keys = new Bindings(store.get("sunbound-keys"));
  const warnings = new Warnings();
  const coach = new Coach();
  const kitHud = new KitHud(),
    tips = new Tips(store.get("sunbound-tips"));
  const controls = new Controls(
    {
      canvas, opt, playing,
      turning: () => performance.now() - whole.turnedAt < 1200,
      view: () => v,
      turn: (x, y) => {
        if (looking()) return;
        // Their own eyes stay where they were left while the place is being shown.
        if (looking()) return;
        scene.turn(x, y);
      },
      send: () => send(true),
      skip: () => void net.api("sunbound/act", { do: "skip" }).catch(fail),
      pause: () => void pause(),
      map: () => openMap(),
      camera: () => {
        // Down, the same key looks in on a friend instead.
        const pals = v?.down ? v.friends.filter((f) => !f.away) : [];
        if (pals.length) {
          const i = pals.findIndex((f) => f.seat === scene.watch);
          scene.watch = pals[i + 1]?.seat ?? null;
          return;
        }
        const i = VIEWS.findIndex((o) => o.id === opt.view);
        opt.view = VIEWS[(i + 1) % VIEWS.length].id;
        $<HTMLSelectElement>("optView").value = opt.view;
        store.set("sunbound-options", JSON.stringify(opt));
        applyOptions();
        said = { t: VIEWS[(i + 1) % VIEWS.length].name, at: performance.now() };
      },
      photo: () => void photo(),
      route: () => helion.ask(performance.now()),
      pose: (i) => void net.api("sunbound/act", { do: "pose", k: POSE_LIST[i] }).catch(fail),
    },
    keys,
  );
  Object.assign((window as unknown as { sun?: object }).sun ?? {}, { controls });
  const skippable = () => !!v && ((v.stage === "fall" && v.st < 30) || v.mission === "lessons") && !v.seat;
  function send(now = false) {
    if (!net.credential || !v || v.phase === "menu" || v.phase === "done") return;
    const t = performance.now();
    if (!now && t - sentAt < 15) return;
    const stamp = Math.max(lastT + 1, Math.round(Date.now() + net.offset));
    lastT = stamp;
    sentAt = t;
    line.send({ seq: ++seq, t: stamp, look: scene.look.map((n) => Math.round(n * 1e5) / 1e5), ready: true, view: Math.round(scene.shownAt * 1e3) / 1e3, ...controls.packet(seq) }, now);
  }
  setInterval(() => send(), 1000 / 60);
  addEventListener("keydown", (e) => {
    audio.wake();
    if (e.code === "F3") {
      e.preventDefault();
      if (!e.repeat) (opt.diag = !opt.diag), ($<HTMLInputElement>("optDiag").checked = opt.diag), saveOptions(), applyOptions();
      return;
    }
    if (studio.key(e, true)) return;
    if (!e.shiftKey) keys.learn(e.code, e.key);
    if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).matches?.("input:not([type=checkbox]):not([type=range]), textarea")) return;
    // The same key everywhere, except where a key is being chosen.
    if (keys.of(e.code) === "full" && !listening) {
      e.preventDefault();
      if (!e.repeat) void whole.toggle();
      return;
    }
    if (screen && screen !== "mapScreen") {
      if (e.code === "Escape") {
        if (leaving && (screen === "photo" || screen === "replay")) stopAgain = true;
        else if (screen === "pauseScreen") resume().catch(fail);
        else if (screen === "keysScreen") $("keysBack").click();
        else if (["pairing", "options", "missions", "party"].includes(screen)) goBack();
        return;
      }
      if (screen === "deadScreen" && (keys.of(e.code) === "interact" || e.code === "Space")) {
        e.preventDefault();
        void net.api("sunbound/act", { do: "retry" }).catch(fail);
        return;
      }
      // Arrow keys, or the keys the hand is already on.
      const step = e.code === "ArrowDown" || keys.of(e.code) === "back" ? 1 : e.code === "ArrowUp" || keys.of(e.code) === "forward" ? -1 : 0;
      if (step) {
        if ((e.target as HTMLElement).matches?.("select")) return;
        const all = Array.from($(screen).querySelectorAll<HTMLElement>("button, a, select, input")).filter((b) => b.offsetParent && !(b as HTMLButtonElement).disabled);
        const i = all.indexOf(document.activeElement as HTMLElement);
        all[(i + step + all.length) % all.length]?.focus();
        e.preventDefault();
      }
      return;
    }
    if (!v || v.phase === "menu") return;
    const a = keys.of(e.code);
    if (a || ["Tab", "Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Quote", "Slash"].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    if (e.code === "Escape") return void (screen === "mapScreen" ? closeMap() : pause());
    if (a === "map" && screen === "mapScreen") return closeMap();
    if (!playing()) return;
    if ((e.code === "Enter" || (guest() && looking())) && v.reveal) return void enough();
    if (e.code === "Enter" && skippable()) return void net.api("sunbound/act", { do: "skip" }).catch(fail);
    controls.press(e.code);
  });
  addEventListener("keyup", (e) => {
    if (!studio.key(e, false)) controls.lift(e.code);
  });
  addEventListener("blur", () => controls.release());
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      controls.release();
      if (v?.phone !== "ready") void pause();
      audio.hush(true);
    } else {
      audio.hush(false);
      if (net.credential) void sync().catch(() => {});
    }
  });
  document.addEventListener("pointerlockchange", () => controls.lockChanged());
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("mousedown", (e) => {
    audio.wake();
    if (guest() && looking() && document.pointerLockElement) return void enough();
    controls.mousedown(e);
  });
  addEventListener("mouseup", (e) => controls.mouseup(e));
  addEventListener("mousemove", (e) => controls.mousemove(e));
  canvas.addEventListener("wheel", (e) => controls.wheelTurn(e), { passive: false });
  // With the mouse free, an answer can also just be clicked.
  $("choiceA").onclick = () => controls.cut(-1, 0, 0.6);
  $("choiceB").onclick = () => controls.cut(1, 0, 0.6);

  // ——— which key does what ———
  /** What the pause screen lists: the keys as they are set now. */
  function keyHelp() {
    const n = (...a: Action[]) => a.map((x) => (keys.key(x) ? keys.label(keys.key(x)) : "–")).join(" ");
    const rows: [string, string][] = [
      [n("forward", "left", "back", "right"), "Move"], ["Mouse", "Look"],
      [n("attack"), opt.draw ? "Hold and drag: cut that way" : "Cut the way the mouse is going"], [n("guard"), "Guard, or aim a gun"],
      [n("attack") + ", held", "Gather light, let go to strike"], [n("thrust"), "Thrust"],
      [n("dodge"), "Dodge, or jump standing"], [n("sprint"), "Sprint"],
      [n("blade", "glass", "noon"), "Sword, Sandglass, Long Noon"], [n("reload"), "Refill the Sandglass"],
      [n("throw"), "Throw gear; " + n("nextGear") + " changes it"], [n("drink"), "Drink"],
      [n("ability"), "Discipline; " + n("nextAbility") + " changes it"], [n("lock"), "Lock on"],
      [n("interact"), "Act"], [n("map"), "Map and mission"], [n("full"), "Fullscreen"], ["F3", "Frame times"], [n("poses") + ", held", "Poses"], [n("camera"), "Change camera"], [n("photo"), "Photo mode"],
      [n("cutLeft", "cutDown", "cutRight", "cutUp"), "Cut by key"], ["Esc", "Pause"],
    ];
    $("keyList").textContent = "";
    for (const [a, b] of rows) {
      const t = document.createElement("dt"),
        d = document.createElement("dd");
      t.textContent = a;
      d.textContent = b;
      $("keyList").append(t, d);
    }
  }
  let listening: { a: Action; slot: 0 | 1; b: HTMLButtonElement } | null = null;
  function keysPage(focus?: [Action, number]) {
    const box = $("keysTable");
    box.textContent = "";
    for (const g of GROUPS) {
      const h = document.createElement("h3");
      h.textContent = g;
      box.append(h);
      for (const a of ACTIONS) {
        if (a.group !== g) continue;
        const name = document.createElement("span");
        name.textContent = a.name;
        box.append(name);
        for (const slot of [0, 1] as const) {
          const b = document.createElement("button"),
            code = keys.map[a.id][slot];
          b.textContent = code ? keys.label(code) : "–";
          b.className = code ? "" : "none";
          b.dataset.key = a.id + slot;
          b.setAttribute("aria-label", a.name + (slot ? ", second key: " : ", key: ") + (code ? keys.label(code) : "none"));
          b.onclick = () => listen(a.id, slot, b);
          box.append(b);
          if (focus && focus[0] === a.id && focus[1] === slot) b.focus({ preventScroll: true });
        }
      }
    }
  }
  function listen(a: Action, slot: 0 | 1, b: HTMLButtonElement) {
    listening = { a, slot, b };
    b.className = "listening";
    b.textContent = "Press a key";
    text("keysSaid", "Now press what you want for " + nameOf(a) + ".");
  }
  /** The next key, button or wheel turn goes to the slot that asked for it. */
  function heard(e: Event, code: string) {
    if (!listening) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const { a, slot } = listening;
    if (code !== "Escape" && !/^(Delete|Backspace)$/.test(code) && !usable(code)) return text("keysSaid", "That one belongs to the browser or the system. Try another.");
    listening = null;
    if (code === "Escape") text("keysSaid", "Left as it was.");
    else if (/^(Delete|Backspace)$/.test(code)) {
      keys.clear(a, slot);
      text("keysSaid", nameOf(a) + (keys.key(a) ? " keeps " + keys.name(a) + "." : " has no key now."));
    } else {
      const lost = keys.bind(a, slot, code);
      text("keysSaid", nameOf(a) + " is now " + keys.label(code) + "." + (lost ? " " + nameOf(lost) + (keys.key(lost) ? " keeps " + keys.name(lost) + "." : " has no key now.") : ""));
    }
    store.set("sunbound-keys", keys.save());
    keysPage([a, slot]);
  }
  addEventListener("keydown", (e) => {
    if (!listening) return;
    if (!e.shiftKey || e.code.startsWith("Shift")) keys.learn(e.code, e.key);
    heard(e, e.code);
  }, true);
  // The rest of that same press (its release, its click, its menu) must do nothing; the next press is an ordinary one.
  let taken = false;
  addEventListener("mousedown", (e) => {
    taken = !!listening;
    if (taken) heard(e, "Mouse" + e.button);
  }, true);
  for (const k of ["click", "auxclick", "contextmenu", "mouseup"])
    addEventListener(k, (e) => {
      // A click with no mouse in it came from Enter or Space.
      if (!taken || (k === "click" && !(e as MouseEvent).detail)) return;
      e.preventDefault();
      if (k !== "mouseup") e.stopImmediatePropagation();
    }, true);
  addEventListener("wheel", (e) => {
    if (listening && Math.abs(e.deltaY) > 2) heard(e, e.deltaY > 0 ? "WheelDown" : "WheelUp");
  }, { capture: true, passive: false });
  let keysFrom = "options";
  const openKeys = () => {
    keysFrom = screen;
    text("keysSaid", "");
    keysPage();
    show("keysScreen");
  };
  click("optKeys", openKeys);
  click("pauseKeys", openKeys);
  click("keysBack", () => {
    listening = null;
    keyHelp();
    show(keysFrom === "options" ? "options" : home());
  });
  click("keysReset", () => {
    keys.reset();
    store.set("sunbound-keys", keys.save());
    keysPage();
    text("keysSaid", "Every key is back where it started.");
  });
  // Where the browser can say what is printed on each key, use that from the start.
  type Layout = { getLayoutMap?: () => Promise<Map<string, string>> };
  void (navigator as unknown as { keyboard?: Layout }).keyboard?.getLayoutMap?.().then((m) => {
    m.forEach((key, code) => keys.learn(code, key));
    keyHelp();
  }, () => {});
  keyHelp();

  // ——— map ———
  function openMap() {
    if (!v) return;
    const m = missionOf(v.mission);
    text("mapMission", m?.name ?? "");
    text("mapLine", m?.line ?? "");
    const n = v.guide,
      kb = v.input === "phone" ? null : keys;
    text("mapNow", n ? plain(n.t, kb) + (n.of ? ": " + amount(n) : "") + (n.name ? ". " + n.name.charAt(0).toUpperCase() + n.name.slice(1) : "") + (n.why ? ". " + plain(n.why, kb) : "") + "." : "");
    $("mapSaid").replaceChildren(...spoken.slice(-4).map((s) => Object.assign(document.createElement("li"), { textContent: s })));
    const ol = $("mapStages");
    ol.textContent = "";
    const at = m?.stages.findIndex((s) => s.id === v!.stage) ?? 0;
    m?.stages.forEach((s, i) => {
      if (i > at) return;
      const li = document.createElement("li");
      li.textContent = s.goal;
      li.className = i === at ? "now" : "done";
      ol.append(li);
    });
    drawMap();
    show("mapScreen");
  }
  /** Back to the world, and the mouse with it. */
  function closeMap() {
    show(home());
    if (!screen && v?.phone !== "ready") lockMouse();
  }
  click("mapClose", closeMap);
  function drawMap() {
    const c = $<HTMLCanvasElement>("map"),
      p = c.getContext("2d")!,
      N = 180,
      to = v!.guide?.to || !v!.guide?.at ? null : v!.guide.at,
      gx = to ? to[0] : (v!.goal?.x ?? v!.x),
      gz = to ? to[2] : (v!.goal?.z ?? v!.z);
    const span = clamp(Math.hypot(gx - v!.x, gz - v!.z) * 2.4, placeOf(v!.mission) && v!.stage !== "dive" ? 230 : 700, 7000),
      cx = (v!.x + gx) / 2,
      cz = (v!.z + gz) / 2;
    // Ink-wash relief from the real ground.
    const img = p.createImageData(N, N),
      d = span / N;
    const row = new Float32Array((N + 1) * (N + 1));
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) row[j * (N + 1) + i] = height(cx + (i - N / 2) * d, cz + (j - N / 2) * d);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const h = row[j * (N + 1) + i],
          s = clamp(0.5 + ((h - row[j * (N + 1) + i + 1]) * 1.1 + (h - row[(j + 1) * (N + 1) + i]) * 0.6) / d, 0, 1);
        const line = Math.floor(h / 9) !== Math.floor(row[j * (N + 1) + i + 1] / 9) ? 0.75 : 1;
        const o = (j * N + i) * 4,
          e = Math.min(i, j, N - i, N - j) / (N * 0.09);
        img.data[o] = (70 + 150 * s) * line;
        img.data[o + 1] = (42 + 98 * s) * line;
        img.data[o + 2] = (25 + 52 * s) * line;
        img.data[o + 3] = 255 * clamp(e, 0, 1);
      }
    const tmp = document.createElement("canvas");
    tmp.width = tmp.height = N;
    tmp.getContext("2d")!.putImageData(img, 0, 0);
    p.clearRect(0, 0, c.width, c.height);
    p.imageSmoothingEnabled = true;
    p.drawImage(tmp, 0, 0, c.width, c.height);
    const X = (x: number) => ((x - cx) / span + 0.5) * c.width,
      Y = (z: number) => ((z - cz) / span + 0.5) * c.height;
    p.strokeStyle = "#f4d9a4";
    p.lineWidth = 3;
    p.setLineDash([10, 9]);
    p.beginPath();
    if (v!.mission === "horizon" || v!.stage === "dive") courseOf(v!.mission).gates.forEach((g, i) => (i ? p.lineTo(X(g.x), Y(g.z)) : p.moveTo(X(g.x), Y(g.z))));
    else if (v!.mission === "back" || v!.stage === "saddle") for (let s = 0; s <= RIDE.length; s += 60) p.lineTo(X(ridePoint(s).x), Y(ridePoint(s).z));
    // The road, or the path, of a later mission; then its walls.
    const pl = placeOf(v!.mission),
      st = standOf(v!.mission);
    if (st && (v!.mission === "caravan" || v!.stage === "path")) (v!.mission === "caravan" ? ROAD : WALK).forEach(([x, z], i) => (i ? p.lineTo(X(st.x + x), Y(st.z + z)) : p.moveTo(X(st.x + x), Y(st.z + z))));
    p.stroke();
    p.setLineDash([]);
    if (pl && st) {
      p.fillStyle = "#1d0f0ab8";
      const k = c.width / span;
      for (const b of pl.boxes) if (!(b.y > 2.5)) p.fillRect(X(st.x + b.x - b.w / 2), Y(st.z + b.z - b.d / 2), b.w * k, b.d * k);
      for (const b of pl.posts) p.beginPath(), p.arc(X(st.x + b.x), Y(st.z + b.z), Math.max(2, b.r * k), 0, 7), p.fill();
    }
    p.font = "500 23px " + FONT;
    p.fillStyle = "#fff1d6";
    const NAMES: Record<string, string> = { wreck: "The Pale Heron", arch: "Sunken gate", statue: "The faceless one", temple: "Ruined temple", karn: "Fort Karn", camp: "Caravan camp", well: "Teshin well", drum: "Drum stone", crest: "The crest", city: "Sael Ombra", thal: "Thalari Stones", toll: "Dray's Toll", sael: "Sael Gate" };
    if (!AWAY.has(v!.mission)) for (const s of SITES) {
      const x = X(s.x),
        y = Y(s.z);
      if (!NAMES[s.id] || x < 60 || y < 50 || x > c.width - 170 || y > c.height - 50) continue;
      p.fillRect(x - 3, y - 3, 6, 6);
      p.fillText(NAMES[s.id], x + 11, y + 8);
    }
    if (v!.goal || to) {
      p.strokeStyle = "#ffb04d";
      p.lineWidth = 4;
      p.beginPath();
      p.arc(X(gx), Y(gz), 16, 0, 7);
      p.stroke();
    }
    p.save();
    p.translate(X(v!.x), Y(v!.z));
    p.rotate(scene.yaw);
    p.fillStyle = "#fff";
    p.beginPath();
    p.moveTo(0, -17);
    p.lineTo(10, 12);
    p.lineTo(0, 6);
    p.lineTo(-10, 12);
    p.fill();
    p.restore();
  }

  // ——— on-screen display ———
  let chipAt = 0;
  let shown = { hp: 100, sta: 100, vit: 0, ab: 0 };
  const label = (s: string, x: number, y: number, size: number, a: number, align: CanvasTextAlign = "center", colour = "#f7e8cb") => {
    pen.globalAlpha = a;
    pen.font = "500 " + size + "px " + FONT;
    pen.textAlign = align;
    pen.fillStyle = colour;
    pen.shadowColor = "#1a0a04";
    pen.shadowBlur = 8;
    pen.fillText(s, x, y);
    pen.shadowBlur = 0;
  };
  /** A name over a head can fall on bright sand or dark stone, so it carries its own dark edge. */
  const tag = (s: string, x: number, y: number, size: number, colour: string, align: CanvasTextAlign = "center") => {
    pen.globalAlpha = 1;
    pen.font = "600 " + size + "px " + FONT;
    pen.textAlign = align;
    pen.lineJoin = "round";
    pen.lineWidth = Math.max(3.5, size * 0.26);
    pen.strokeStyle = "#1a0d08";
    pen.strokeText(s, x, y);
    pen.fillStyle = colour;
    pen.fillText(s, x, y);
  };
  const bar = (x: number, y: number, w: number, k: number, colour: string, a: number, h = 3) => {
    pen.globalAlpha = a * 0.4;
    pen.fillStyle = "#0b0807";
    pen.fillRect(x, y - 1, w, h + 2);
    pen.globalAlpha = a;
    pen.fillStyle = colour;
    pen.fillRect(x, y, w * clamp(k, 0, 1), h);
  };
  /** Put a line of words into the page, with its keys drawn as keys. */
  const speak = (id: string, s: string, phone: boolean, name = "") => {
    const key = s + "|" + phone;
    const e = $(id);
    e.hidden = !s;
    if (!s || e.dataset.s === key) return;
    e.dataset.s = key;
    e.textContent = "";
    if (name) {
      const b = document.createElement("b");
      b.textContent = name + "  ";
      e.append(b);
    }
    for (const w of words(s, phone ? null : keys)) {
      if (!w.key) {
        e.append(w.t);
        continue;
      }
      const k = document.createElement("kbd");
      k.textContent = w.t;
      e.append(k);
    }
  };
  const pencil: Pen = { c: pen, w: 1, h: 1, u: 1, label, bar };
  let taught: Lesson | null = null, taughtUntil = 0;
  let tipMark = "",
    said = { t: "", at: -1e9 };
  /** The wheel of poses, round the middle of the screen. */
  const wheel = (w: number, h: number, u: number) => {
    const o = controls.wheelAsk;
    if (!o) return;
    const n = POSE_LIST.length,
      on = controls.pointed(),
      R = 205 * u,
      wide = 1.35,
      cy = h * 0.42;
    pen.globalAlpha = 0.72;
    pen.fillStyle = "#0a0605";
    pen.beginPath();
    pen.ellipse(w / 2, cy, R * wide + 105 * u, R + 42 * u, 0, 0, 7);
    pen.fill();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      label((i < 10 ? ((i + 1) % 10) + "  " : "") + POSES[POSE_LIST[i]].name, w / 2 + Math.sin(a) * R * wide, cy - Math.cos(a) * R + 6 * u, (i === on ? 20 : 16) * u, i === on ? 1 : 0.75, "center", i === on ? "#ffcf85" : "#f7e8cb");
    }
    pen.globalAlpha = 0.9;
    pen.strokeStyle = "#ffcf85";
    pen.lineWidth = 2;
    pen.beginPath();
    pen.moveTo(w / 2, cy);
    pen.lineTo(w / 2 + o.x * 0.8 * u, cy + o.y * 0.8 * u);
    pen.stroke();
  };
  let chipUntil = 0;
  /**
   * The two needles again, as a game with one rule: keep the arrow in the box. The box goes where the
   * load pulls; the arrow is yours, and the key at each end pushes it that way.
   */
  function trimMarks(s: SunView, w: number, h: number, u: number, phone: boolean) {
    const { pull = 0, mark = 0, band = 0.2, hold = 0, wave = 0 } = s.props,
      x = w / 2,
      y = h * 0.74,
      r = 290 * u,
      gap = pull - mark,
      on = Math.abs(gap) < band,
      c = pen,
      at = (k: number) => x + clamp(k, -1.1, 1.1) * r * 0.86,
      p = at(pull),
      b = band * r * 0.86,
      m = at(mark),
      top = y - 17 * u,
      tall = 34 * u,
      colour = on ? "#8df0a8" : "#ffbf66";
    c.save();
    c.shadowColor = "#1a0a04";
    c.shadowBlur = 8 * u;
    // A dark groove for it to run in, so it reads over sand, sea and sky.
    c.globalAlpha = 0.55;
    c.fillStyle = "#120a06";
    c.fillRect(x - r, top, r * 2, tall);
    c.globalAlpha = 1;
    // The box, filled as it is held.
    c.fillStyle = colour + "38";
    c.fillRect(p - b, top, b * 2, tall);
    c.fillStyle = colour + "a0";
    c.fillRect(p - b, top, b * 2 * clamp(hold / 1.5, 0, 1), tall);
    c.strokeStyle = colour;
    c.lineWidth = 3 * u;
    c.strokeRect(p - b, top, b * 2, tall);
    // Yours.
    c.fillStyle = "#fffaf0";
    c.beginPath();
    c.moveTo(m, y - 5 * u);
    c.lineTo(m - 13 * u, y + 25 * u);
    c.lineTo(m + 13 * u, y + 25 * u);
    c.fill();
    c.fillRect(m - 1.5 * u, top, 3 * u, tall);
    // Which end to push toward, and with what.
    for (const i of [0, 1] as const) {
      const d = i ? 1 : -1, want = !on && Math.sign(gap) === d, X = x + d * (r + 34 * u);
      c.globalAlpha = want ? 1 : 0.35;
      c.fillStyle = want ? "#ffbf66" : "#fffaf0";
      c.beginPath();
      c.moveTo(X + d * 11 * u, y);
      c.lineTo(X - d * 6 * u, y - 12 * u);
      c.lineTo(X - d * 6 * u, y + 12 * u);
      c.fill();
      if (!phone) cap(pencil, keys.label(keys.key(i ? "right" : "left")), X + d * 38 * u, y + 7 * u, 22 * u, want ? 1 : 0.5);
    }
    // How many of the three are behind you.
    c.globalAlpha = 0.95;
    c.fillStyle = c.strokeStyle = "#fffaf0";
    c.lineWidth = 1.5 * u;
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.arc(x + (i - 1) * 20 * u, y + 46 * u, 5 * u, 0, 7);
      if (i < wave) c.fill();
      else c.stroke();
    }
    c.restore();
    label((s.props.waveAt ?? 0) > s.st ? "Wait for the pull" : on ? "Hold it there" : phone ? (gap < 0 ? "Tilt left" : "Tilt right") : gap < 0 ? "Push left" : "Push right", x, top - 14 * u, 22 * u, 1);
  }
  function paint(dt: number) {
    const w = innerWidth,
      h = innerHeight,
      dpr = Math.min(2, devicePixelRatio || 1);
    if (hud.width !== Math.round(w * dpr) || hud.height !== Math.round(h * dpr)) {
      hud.width = Math.round(w * dpr);
      hud.height = Math.round(h * dpr);
    }
    pen.setTransform(dpr, 0, 0, dpr, 0, 0);
    pen.clearRect(0, 0, w, h);
    const s = v;
    const busyNow = !s || s.phase !== "play" || s.paused || !!screen;
    const u = clamp(h / 900, 0.72, 1.6);
    Object.assign(pencil, { w, h, u });
    device = s?.input === "phone" ? "phone" : "keys";
    const phone = device === "phone" ? 1 : 0;
    const t = performance.now();
    // Text layers are real text, so they can be read aloud and scaled.
    const sub = s && opt.subs && !busyNow ? s.sub : "";
    const line = /^([^a-z:{]{3,}(?:, [a-z ]+)?): (.*)$/.exec(sub);
    speak("subtitle", line ? line[2] : sub, !!phone, line ? line[1].toLowerCase().replace(/(^|[\s—])\p{L}/gu, (c) => c.toUpperCase()).replace(/, .*/, (c) => c.toLowerCase()) : "");
    if (busyNow) tips.wait(dt * 1000), helion.wait(dt * 1000);
    else if (s) helion.step(s, t, dt * 1000);
    const hold = !!s?.reveal && !busyNow;
    // The first of a danger has the world slowed for it, and the line to itself.
    const lesson = s?.advice?.first && !busyNow ? lessonOf(s.advice) : null;
    if (lesson) tips.wait(dt * 1000);
    // What was taught stays up a while after the world has picked up again.
    if (lesson) (taught = lesson), (taughtUntil = t + 4500);
    const still = !busyNow && !hold && t < taughtUntil ? taught : null;
    document.body.classList.toggle("outside", scene.outside);
    speak("tip", still ? TAUGHT[still][phone ? "phone" : "keys"] : s && !busyNow && !hold && !s.choice && opt.tips && !opt.hud && !controls.wheelAsk ? tips.step(s, t, !!phone) : "", !!phone);
    if (tips.save() !== tipMark) store.set("sunbound-tips", (tipMark = tips.save()));
    $("freeMouse").hidden = busyNow || !controls.freeSince || !!phone;
    // How the katana is linked: always in sight while a phone is paired.
    // In sight while something is wrong, and for a few seconds after it is put right.
    const fine = !!s && s.phone === "ready" && !s.lost && s.lag <= 140 && s.hz >= 25;
    if (!fine) chipUntil = t + 5000;
    const chip = !!s && s.phone !== "none" && s.phase !== "menu" && !screen && (!opt.immersive || t < chipUntil);
    // Well linked, only its light stays; the words come back when something is wrong.
    $("linkChip").classList.toggle("quiet", t >= chipUntil);
    $("linkChip").hidden = !chip;
    if (chip && s && performance.now() > chipAt) {
      chipAt = performance.now() + 400;
      const off = s.phone === "away" || s.lost,
        slow = !off && (s.lag > 140 || (s.phone === "ready" && s.hz > 0 && s.hz < 25));
      $("linkChip").className = off ? "off" : slow ? "slow" : "";
      text("linkChip", off ? "Katana lost. Waiting for the phone" : s.phone === "setup" ? "Katana being set up" : !s.hz ? "Phone linked, no motion" : (slow ? "Katana slow" : "Katana linked") + (s.lag ? "  " + s.lag + " ms" : "") + "  " + s.hz + " readings/s");
    }
    const ch = s && !busyNow ? s.choice : null;
    $("choice").hidden = !ch;
    if (ch && $("choice").dataset.k !== ch.id + ch.on) {
      $("choice").dataset.k = ch.id + ch.on;
      text("choiceQ", ch.q);
      for (const [id, n, a, b] of [["choiceA", -1, ch.a, ch.an], ["choiceB", 1, ch.b, ch.bn]] as const) {
        const e = $(id);
        e.className = ch.on === n ? "on" : "";
        e.querySelector("b")!.textContent = a;
        e.querySelector("span")!.textContent = b;
      }
    }
    if (ch) {
      const missed = t - controls.nudge < 1600;
      text("choiceHint", s!.seat ? s!.crew[0].n + " answers for the party." : phone ? (ch.on ? "Cut the same way again to swear it. Cut the other way to change your mind." : "Answer with the blade: cut left, or cut right.") : ch.on ? "Enter, or the same way again, to swear it. The other way to change your mind." : missed ? "Left or right: press ← or →, or flick the mouse that way as you click." : "Press ← or →, or flick the mouse that way as you click.");
    }
    canvas.classList.toggle("aim", !screen && !(ch && !document.pointerLockElement));
    const pic = hold ? scene.showing : null;
    if (s && !busyNow && pic) audio.picture(s.reveal!.id, scene.passed(s.reveal!.n) ? 1e9 : pic.t);
    // Ground held is written over the ground itself while it can be seen, and on the card when it cannot.
    const over = s && !busyNow && !hold ? heldOver(s, (p) => scene.project(...p)) : null;
    const card = s && !busyNow && !(hold && s.reveal!.id in CUES) && !(over && opHud.held(pencil, s, { x: over.x * w, y: over.y * h })) ? s.card : null;
    if (card ? $("card").dataset.s !== card.join() : !$("card").hidden) {
      $("card").hidden = !card;
      $("card").dataset.s = card?.join() ?? "";
      $("card").textContent = "";
      card?.forEach((l, i) => {
        const e = document.createElement(i ? "span" : "b");
        e.textContent = l;
        $("card").append(e);
      });
    }
    hud.style.opacity = busyNow ? "0" : "1";
    // While the place is being shown: how to get on with it, and nothing else.
    const mine = hold && scene.passed(s!.reveal!.n);
    text("revealHint", !hold || (s!.reveal!.t < 0.6 && !mine) ? "" : mine ? "Begins in " + Math.max(1, Math.ceil((s!.reveal!.of - s!.reveal!.t) * (s!.reveal!.pace ?? 1))) : phone ? (s!.reveal!.id in CUES ? "Cut to go on" : "Cut to begin") : keys.label("Enter") + (guest() ? " for your own view" : s!.reveal!.id in CUES ? " to go on" : " to begin"));
    $("revealHint").hidden = !hold || !$("revealHint").textContent;
    const heard2 = !busyNow && t - heardOf.at < 2200 ? heardOf.t : "";
    $("sound").hidden = !heard2;
    if (heard2) text("sound", "[" + heard2 + "]");
    const told = s && !busyNow && !hold && !opt.hud ? helion.line(s, t) : null;
    $("guide").hidden = !told?.a;
    if (told?.a) {
      speak("guideT", told.t, !!phone);
      speak("guideW", told.why, !!phone);
      $("guide").style.opacity = String(Math.round(told.a * 20) / 20);
      $("guide").classList.toggle("warn", told.warn);
      $("guide").classList.toggle("low", s!.foes.some((f) => BOSS_BAR[f.k] && f.seen && f.s !== "dead"));
    }
    if (s && !busyNow && hold && s.reveal!.id === "r_crown.victory") opHud.won(pencil, s, scene.showing.t);
    if (busyNow || !s || hold) return;
    const plain = !opt.immersive;
    kitHud.scorch(pencil, s, dt, t);
    const foes = s.foes.filter((f) => f.seen && f.s !== "dead" && f.k !== "dummy");
    // ——— what you may do here ———
    if (s.prompt) {
      const p = s.prompt.act === "slash" || s.prompt.act === "hold" ? null : scene.project(s.prompt.x, s.prompt.y + 0.25, s.prompt.z);
      const x = p ? clamp(p.x * w, 160, w - 160) : w / 2,
        y = p ? clamp(p.y * h, h * 0.22, h * 0.74) : h * 0.7;
      label(s.prompt.t, x, y, 20 * u, 1);
      if (s.prompt.act === "interact" || s.prompt.act === "hold") {
        if (phone) label(s.prompt.act === "hold" ? "RECENTRE" : "ACT", x, y + 27 * u, 16 * u, 1, "center", "#ffbf66");
        else cap(pencil, (keys.key("interact") ? keys.label(keys.key("interact")) : s.prompt.door ? "" : "no key") + (s.prompt.door && keys.key("attack") ? (keys.key("interact") ? "  or  " : "") + keys.label(keys.key("attack")) : ""), x, y + 30 * u, 17 * u);
      } else if (s.prompt.act === "slash" && !phone) cap(pencil, keys.label(keys.key("attack")), x, y + 30 * u, 17 * u);
    }
    const beat = s.ride && (s.stage === "call" || s.stage === "board") && s.prompt ? s.ride.beat : 0;
    if (s.ride && s.prompt && (s.stage === "call" || s.stage === "board")) {
      const R = 34 * u;
      pen.lineWidth = 3;
      pen.globalAlpha = 0.95;
      pen.strokeStyle = "#ffd48a";
      pen.beginPath();
      pen.arc(w / 2, h * 0.52, R, 0, 7);
      pen.stroke();
      pen.globalAlpha = 1 - beat * 0.75;
      pen.strokeStyle = beat < 0.17 ? "#fff" : "#e2702c";
      pen.lineWidth = beat < 0.17 ? 6 : 3;
      pen.beginPath();
      pen.arc(w / 2, h * 0.52, R + 170 * u * beat, 0, 7);
      pen.stroke();
    }
    // The line of the cut just asked for, or the one being drawn with the mouse.
    const drag = controls.drag,
      cutLine = controls.line,
      since = cutLine ? (t - cutLine.t) / 190 : 1;
    if ((drag && Math.hypot(drag.x, drag.y) > 6) || (since < 1 && !phone && !s.sled)) {
      const [dx, dy] = drag ? [drag.x * 1.2, drag.y * 1.2] : [cutLine!.dx * 74 * u, -cutLine!.dy * 74 * u],
        lead = drag ? 1 : 0.35 + 0.65 * since;
      pen.globalAlpha = drag ? 0.8 : 0.55 * (1 - since * since);
      pen.strokeStyle = "#ffd48a";
      pen.lineWidth = 2;
      pen.beginPath();
      pen.moveTo(w / 2 + dx * (drag ? -0.4 : lead * 1.6 - 1.4), h / 2 + dy * (drag ? -0.4 : lead * 1.6 - 1.4));
      pen.lineTo(w / 2 + dx * lead, h / 2 + dy * lead);
      pen.stroke();
    }
    if (s.kit.arm === "blade" && s.phase === "play" && !s.sled && !s.choice) kitHud.blade(pencil, s, w / 2, h / 2, dt, t, controls.tooSoon);
    // Where a shot would go, and what the last one did.
    const at = scene.aimAt(s);
    if (at) kitHud.reticle(pencil, s, at.x * w, at.y * h, at.per * h, dt, t), opHud.heat(pencil, s, at.x * w, at.y * h, t);
    else kitHud.rest();
    const prey = at && helion.mode !== "off" ? scene.orris.front.prey : null, on = prey && scene.project(...prey.at);
    if (on) opHud.prey(pencil, on.x * w, on.y * h, (prey!.r / on.d) * at!.per * h * 1.4);
    opHud.named(pencil, s, w / 2, h / 2);
    // ——— friends: a name over each head, an arrow to the ones out of sight, and who needs help ———
    s.friends.forEach((f, i) => {
      const c = SEAT[f.seat];
      if (!opt.hud) {
        const y = 40 * u + i * 34 * u + (s.sled ? 76 * u : 0);
        tag(f.n, 42 * u, y, 16 * u, c, "left");
        if (f.away || f.down) tag(f.away ? "away" : "down", 42 * u + 132 * u, y + 11 * u, 14 * u, f.down ? "#ffb59c" : "#e8d5b8", "left");
        bar(42 * u, y + 8 * u, 120 * u, f.hp / 100, f.hp < 35 ? "#e24a32" : c, 0.95, 3 * u);
      }
      if (f.away || s.stage === "fall") return;
      const d = Math.hypot(f.x - s.x, f.z - s.z),
        p = scene.project(f.x, f.y + (f.down ? 1.3 : 2.2), f.z);
      if (p && p.x > 0.02 && p.x < 0.98 && p.y > 0 && p.y < 1) {
        if (opt.hud && !f.down) return;
        const x = p.x * w,
          y = p.y * h;
        // A line higher when there are two, so neither covers the face.
        const z = clamp(21 - d * 0.1, 15, 20) * u;
        if (f.down) tag("Down. Lift them up", x, y - 2 * u, 16 * u, "#ffd0bd");
        else if (d > 25) tag(Math.round(d) + " m", x, y - 2 * u, 14 * u, c);
        tag(f.n, x, y - (f.down || d > 25 ? 22 * u : 0), z, c);
      } else if (f.down || d > 12) {
        const a = Math.atan2(f.x - s.x, -(f.z - s.z)) - scene.yaw,
          sd = Math.sin(a) < 0 ? -1 : 1,
          ex = sd < 0 ? 24 * u : w - 24 * u,
          ey = h * (0.36 + i * 0.05);
        pen.globalAlpha = 0.95;
        pen.fillStyle = c;
        pen.beginPath();
        pen.moveTo(ex + sd * 9 * u, ey);
        pen.lineTo(ex - sd * 4 * u, ey - 8 * u);
        pen.lineTo(ex - sd * 4 * u, ey + 8 * u);
        pen.fill();
        tag(f.n + (f.down ? " is down" : ""), ex - sd * 14 * u, ey + 5 * u, 15 * u, c, sd < 0 ? "left" : "right");
      }
    });
    if (s.down) {
      label("You are down", w / 2, h * 0.44, 34 * u, 1);
      tag("A friend can lift you, or you rise when the fighting stops", w / 2, h * 0.44 + 32 * u, 18 * u, "#ffe0bd");
    }
    const danger = s.guide?.k === "danger";
    if (!opt.hud || danger) helion.draw(pencil, s, { ...scene.sight(s, opt.calm, foes.length > 0), sides: phone ? null : [keys.label(keys.key("left")), keys.label(keys.key("right"))] }, t, foes.some((f) => BOSS_BAR[f.k] && s.guide?.k !== "danger" && s.guide?.k !== "cut" && s.guide?.k !== "aim"));
    if (opt.hud) return;
    if (!hold && s.mission === "r_drop" && s.stage === "storm") opHud.needles(pencil, s, opt.calm);
    if (!hold && ((s.mission === "r_shore" && !!s.props.spinBy) || (s.mission === "r_crown" && s.stage === "climb" && s.props.waveAt !== undefined && (s.props.wave ?? 0) < 3) || (s.stage === "tow" && s.props.atBay && (s.props.wave ?? 0) < 3) || (s.mission === "r_line" && s.stage === "descent" && !s.props.level))) trimMarks(s, w, h, u, !!phone);
    // ——— body: shown only while it matters ———
    shown.hp += (s.hp - shown.hp) * (1 - Math.exp(-dt * 9));
    shown.sta += (s.sta - shown.sta) * (1 - Math.exp(-dt * 14));
    const matters = plain ? foes.length > 0 || s.hp < 99 || s.sta < 80 : s.hp < 60 || s.sta < 30;
    shown.vit += ((matters && !s.sled ? 1 : 0) - shown.vit) * (1 - Math.exp(-dt * (matters ? 9 : 1.4)));
    const lx = 42 * u,
      ly = h - 46 * u;
    if (shown.vit > 0.02) {
      bar(lx, ly, 230 * u, shown.hp / 100, s.hp < 35 ? "#e24a32" : "#f3e4c6", shown.vit, 5 * u);
      bar(lx, ly + 11 * u, 230 * u * 0.72, shown.sta / 100, "#e08a3c", shown.vit * 0.95, 3 * u);
      kitHud.carried(pencil, s, phone ? null : keys, lx, ly - 13 * u, shown.vit, t);
    }
    if (!s.sled && !s.ride) warnings.ready(pencil, s, lx + 252 * u, ly + 6 * u, shown.vit, t);
    const fight = foes.length > 0 || s.mission === "training" || s.stage === "still" || s.focus > 0.05;
    const armed = plain && !s.sled && !s.choice && kitHud.weapons(pencil, s, phone ? null : keys, w - 42 * u, ly, dt, t, foes.length > 0);
    shown.ab += ((plain && fight && !s.sled && !s.ride && s.drawn && !armed ? 1 : 0) - shown.ab) * (1 - Math.exp(-dt * (armed ? 20 : 4)));
    if (shown.ab > 0.02) {
      const d = DISCIPLINES[s.ab],
        cool = s.cool[s.ab] ?? 0,
        ready = cool <= 0 && s.sta >= d.cost;
      label(d.name, w - 42 * u, ly + 6 * u, 18 * u, shown.ab * (ready ? 1 : 0.55), "right");
      if (cool > 0 || phone) label(cool > 0 ? cool.toFixed(1) + " s" : "FOCUS", w - 42 * u, ly - 19 * u, 15 * u, shown.ab * (ready ? 1 : 0.6), "right", "#ffbf66");
      else if (keys.key("ability")) cap(pencil, keys.label(keys.key("ability")), w - 42 * u, ly - 19 * u, 14 * u, shown.ab * (ready ? 1 : 0.6), "right");
    }
    // Light gathered by standing still: a ring that closes round the centre.
    if (s.focus > 0.05) {
      pen.globalAlpha = 0.85;
      pen.strokeStyle = s.focus >= 1 ? "#fff0cc" : "#ffb04d";
      pen.lineWidth = 2;
      pen.beginPath();
      pen.arc(w / 2, h / 2, 22 * u, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, s.focus));
      pen.stroke();
    }
    // ——— enemies: the lock, their guard line, and the line of a blow on its way ———
    for (const f of s.foes) {
      if (f.s !== "dead" && !f.seen && f.n > 0.04 && f.k !== "dummy" && f.k !== "partner") {
        // Someone is starting to notice: an eye that opens.
        const p = scene.project(f.x, f.y + 2.25, f.z);
        if (p && p.d < 60) {
          const q = clamp(150 / p.d, 7, 20) * u;
          pen.globalAlpha = 0.95;
          pen.lineWidth = 2;
          pen.strokeStyle = f.n > 0.55 ? "#ff7a4d" : "#ffe2ac";
          pen.fillStyle = pen.strokeStyle;
          pen.beginPath();
          pen.ellipse(p.x * w, p.y * h, q, Math.max(1, q * 0.75 * f.n), 0, 0, 7);
          pen.stroke();
          pen.beginPath();
          pen.arc(p.x * w, p.y * h, q * 0.34 * f.n, 0, 7);
          pen.fill();
        }
      }
      if (f.s === "dead" || !f.seen) continue;
      const mid = scene.project(f.x, f.y + (f.k === "stalker" ? 0.6 : f.k === "executioner" || f.k === "guardian" || f.k === "marshal" || f.k === "furnace" || f.k === "sovereign" ? 1.6 : 1.25), f.z);
      if (!mid || mid.d > (f.k === "marksman" ? 34 : 22) || f.s === "under") continue;
      const x = mid.x * w,
        y = mid.y * h,
        r = clamp((250 * u) / mid.d, 16, 120);
      const line = (a: number, len: number, colour: string, al: number, wide: number) => {
        pen.globalAlpha = al;
        pen.strokeStyle = colour;
        pen.lineWidth = wide;
        pen.beginPath();
        pen.moveTo(x - Math.cos(a) * len, y + Math.sin(a) * len);
        pen.lineTo(x + Math.cos(a) * len, y - Math.sin(a) * len);
        pen.stroke();
      };
      const sight = s.slow > 0,
        tint = tellColour(opt.palette, f.tell ?? (f.heavy ? 2 : 0));
      if (f.id === s.lock) {
        pen.globalAlpha = 0.8;
        pen.strokeStyle = "#ffd48a";
        pen.lineWidth = 1.5;
        for (const a of [-0.5, Math.PI - 0.5]) {
          pen.beginPath();
          pen.arc(x, y, r * 1.25, a, a + 1);
          pen.stroke();
        }
      }
      if (f.s === "wind" && f.c < 8) line(f.c, r * (0.5 + f.f * 0.75), tint, (sight ? 1 : 0.5) * (0.35 + 0.65 * f.f), sight ? 4 : 2.5);
      else if (f.s === "wind") {
        pen.globalAlpha = (sight ? 1 : 0.55) * (0.35 + 0.65 * f.f);
        pen.fillStyle = tint;
        pen.beginPath();
        pen.arc(x, y, r * 0.14 * (1.8 - f.f), 0, 7);
        pen.fill();
      } else if (f.g !== null && (sight || f.id === s.lock || f.k === "dummy")) line(f.g, r * 0.62, "#c9d3cf", sight ? 0.95 : 0.6, sight ? 4 : 2.5);
      if (f.v !== null) line(f.v, r * 0.9, "#58a59a", 0.7, 2);
      if ((f.s === "broken" || (sight && f.g === null)) && f.k !== "dummy") {
        pen.globalAlpha = 0.9;
        pen.strokeStyle = "#fff0cc";
        pen.lineWidth = 2;
        pen.strokeRect(x - 5 * u, y - 5 * u, 10 * u, 10 * u);
      }
      if (plain && !BOSS_BAR[f.k] && f.k !== "dummy" && f.hp < 1) bar(x - r * 0.5, y - r * 1.5, r, f.hp, "#e9d3ab", 0.85, 2.5);
    }
    warnings.draw(pencil, s, (x, y, z) => scene.project(x, y, z), scene.yaw, opt, phone ? null : keys, t);
    if (hold || s.choice) coach.clear();
    else coach.draw(pencil, s, scene.yaw, phone ? null : keys, dt, t, opt.calm);
    for (const a of s.allies) {
      if (a.s === "dead") continue;
      const p = scene.project(a.x, a.y + (a.s === "broken" ? 1.5 : 2.15), a.z);
      if (!p || p.d > 60) continue;
      const q = clamp((130 * u) / p.d, 14, 46);
      if (a.s === "broken") {
        // Down, and how long is left to reach them.
        label("Down", p.x * w, p.y * h - 9 * u, 15 * u, 1, "center", "#9fe0d2");
        bar(p.x * w - 24 * u, p.y * h, 48 * u, 1 - a.f, "#ff8a5c", 1, 4);
        // On a beach with a thousand friends on it, nobody has a mark over their head.
      } else if (a.man === undefined || a.man < 0) bar(p.x * w - q / 2, p.y * h, q, a.hp, "#7fd0c0", 0.8, 3);
    }
    const boss = foes.find((f) => BOSS_BAR[f.k] && f.hp > 0 && !yielded(s, f) && !s.choice && s.stage !== "oath" && (f.k !== "castellan" || Math.hypot(f.x - s.x, f.z - s.z) < 22));
    if (boss) {
      const bw = Math.min(560, w * 0.46);
      label(BOSS_BAR[boss.k].name, w / 2, 50 * u, 21 * u, 1);
      if (boss.ward) {
        label("Warded: strike it together", w / 2, 96 * u, 17 * u, 1, "center", "#bfe6ff");
        bar(w / 2 - bw / 2, 59 * u, bw, boss.ward, "#8fd0ff", 1, 3);
      }
      bar(w / 2 - bw / 2, 63 * u, bw, boss.hp, "#e9d3ab", 1, 4);
      bar(w / 2 - bw / 2, 71 * u, bw * boss.sp, 1, "#e2702c", 0.9, 2);
      pen.globalAlpha = 1;
      pen.fillStyle = "#1a0a04";
      for (const k of BOSS_BAR[boss.k].at) pen.fillRect(w / 2 - bw / 2 + bw * k - 1.5, 61 * u, 3, 8);
    }
    kitHud.watched(pencil, s, scene.yaw, 96 * u, dt);
    if (s.mission === "tide" && s.burn > 0.03) {
      // Breath: only there while it is running out, or coming back.
      const low = s.burn > 0.7;
      label(s.burn >= 1 ? "Up!" : "Breath", w / 2, h * 0.7 - 12 * u, 16 * u, 1, "center", low ? "#ff8a5c" : "#d8f2ee");
      bar(w / 2 - 90 * u, h * 0.7, 180 * u, 1 - s.burn, low ? "#ff7a4d" : "#a9e4dc", 1, 5 * u);
    }
    if (s.sled) {
      const left = Math.max(0, s.sled.left);
      label(clock(left), 42 * u, 62 * u, 36 * u, 1, "left", left < 15 ? "#ff7a4d" : "#f7e8cb");
      label(s.mission === "descent" ? "until the guns find you" : "until the storm", 42 * u, 84 * u, 15 * u, 0.9, "left");
      label(Math.round(s.sled.sp * 3.6) + "", w - 42 * u, h - 40 * u, 40 * u, 1, "right");
      label("km/h", w - 42 * u, h - 18 * u, 14 * u, 0.9, "right");
      bar(lx, ly + 8 * u, 200 * u, s.sled.hull / (s.sled.hull > 1 ? 100 : 1), "#f3e4c6", 1, 4 * u);
      label("Hull", lx, ly, 14 * u, 0.9, "left");
    }
    if (s.ride && !["call", "board", "sprint"].includes(s.stage)) {
      bar(w / 2 - 110 * u, h - 40 * u, 220 * u, s.ride.trust, "#e0a24c", 1, 4 * u);
      label("Trust", w / 2, h - 50 * u, 15 * u, 1);
      // Steering: where you lean, and how far it has turned.
      pen.globalAlpha = 0.9;
      pen.fillStyle = "#fff0cc";
      pen.fillRect(w / 2 + s.ride.steer * 105 * u - 2, h - 48 * u, 4, 20 * u);
      if (s.ride.bolt > 0) label(phone ? "Raise your guard" : "Guard", w / 2, h * 0.42, 26 * u, 0.5 + 0.5 * s.ride.bolt, "center", "#ff8a5c");
    }
    if (t - said.at < 1600) label(said.t, w / 2, h * 0.8, 18 * u, clamp((1600 - (t - said.at)) / 400, 0, 1));
    if (s.down && !phone && s.friends.length) label(keys.label(keys.key("camera")) + (scene.watch === null ? ": watch a friend" : ": watch another"), w / 2, h - 30 * u, 15 * u, 0.85);
    wheel(w, h, u);
    if (!phone && skippable()) label(s.mission === "lessons" ? "Enter to skip this one" : "Enter to skip", w - 42 * u, h - 38 * u, 15 * u, 0.7, "right");
    pen.globalAlpha = 1;
  }

  // ——— loop ———
  let last = performance.now(),
    diagAt = 0;
  click("pausePhoto", photo);
  click("pauseReplay", replay);
  $("phBack").onclick = $("rpBack").onclick = () => void leaveStudio();
  addEventListener("mousemove", (e) => {
    if (studio.mode === "photo" && e.buttons & 1 && !(e.target as HTMLElement).closest?.(".tray")) studio.drag(e.movementX, e.movementY);
  });
  function frame(now: number) {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    if (!scene.due(now)) return;
    const began = performance.now(),
      dt = clamp((now - last) / 1000, 0.001, 0.1);
    last = now;
    controls.frame(performance.now(), dt);
    const shot = controls.trigger(performance.now());
    if (shot) {
      // Seen, felt and heard at once; the server's own word on what it hit follows.
      scene.shoot(shot);
      audio.shot(shot);
    }
    scene.arc = controls.throwing || (!!v && v.input === "phone" && v.kit.arc);
    if (!v?.down) scene.watch = null;
    studio.step(dt);
    scene.feet = controls.walking(line.ping);
    scene.frame(now);
    studio.after();
    studio.copy?.();
    paint(dt);
    audio.war = scene.orris.front.noise;
    audio.update(v, { x: scene.eye[0], y: scene.eye[1] - 1.6, z: scene.eye[2], yaw: scene.yaw }, scene.windNow, dt);
    scene.gfx.timer.every = opt.diag;
    if (opt.diag && now - diagAt > 250) {
      diagAt = now;
      const heap = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      text("diag", report({
        times: scene.times, gap: scene.ms, cpu: scene.work, gpu: scene.gfx.timer.ms, gpuAble: scene.gfx.timer.able, calls: scene.gfx.count.calls, tris: scene.gfx.count.tris, motes: scene.motes.n, foes: v ? v.foes.filter((f) => f.s !== "dead").length : 0,
        w: scene.drawnAt[0], h: scene.drawnAt[1], share: scene.drawnAt[0] / Math.max(1, canvas.clientWidth * (devicePixelRatio || 1)), look: PRESET_NAME[opt.preset as Preset], level: scene.governor.level, why: scene.governor.why,
        ping: line.ping, jitter: line.jitter, buffer: Math.max(21, scene.clock.delay), road: line.up ? "open line" : net.credential ? "a request each time" : "no room yet", stream: link ? net.mode + ", " + link.toLowerCase() : "no stream yet",
        lag: v?.lag ?? 0, hz: v?.hz ?? 0, age: scene.handAge, phone: v?.phone ?? "none", tip: v?.tip ?? 0, missed: scene.missed.length, heap: heap ? heap.usedJSHeapSize / 1048576 : null,
      }));
    }
    // Its own work only: the wait for the next refresh isn't in it.
    const took = performance.now() - began;
    scene.work += (took - scene.work) * 0.12;
  }
  show("title");
  // The dunes behind the title come up when they are ready; the menu can be used at once.
  canvas.style.opacity = "0";
  canvas.style.transition = "opacity 0.5s";
  void Promise.race([scene.load("title", undefined, false), new Promise((r) => setTimeout(r, 6000))]).then(() => {
    requestAnimationFrame(frame);
    canvas.style.opacity = "1";
    // While the player looks at the menu, what every mission shares is made ready.
    void scene.load("land");
  });
  void reattach().then(() => {
    // An invite link: straight to the door, with the code already in.
    const code = new URLSearchParams(location.search).get("join");
    if (!code || net.credential) return;
    codeBox.value = code.toUpperCase().slice(0, 6);
    party();
    (nameBox.value ? $("partyJoin") : nameBox).focus();
  });
  // SUNBOUND may have an address of its own. This one keeps working; the campaign can move.
  void net.api("config").then((c: { sunbound?: string }) => {
    if (!c.sunbound || c.sunbound === location.origin) return;
    const a = $("moved") as HTMLAnchorElement;
    a.hidden = false;
    text("movedTo", c.sunbound.replace(/^https?:\/\//, ""));
    a.href = c.sunbound;
    a.onclick = () => {
      a.href = c.sunbound + "/" + (BOTH.some((k) => Object.keys(slots[k].done).length || slots[k].at) ? "#save=" + encodeURIComponent(JSON.stringify(BOTH.map((k) => slots[k]))) : "");
    };
  }, () => {});
}

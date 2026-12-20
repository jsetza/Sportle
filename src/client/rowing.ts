/**
 * River Rowing pages: the TV (menu, pairing, race HUD, minimap, results, personal-best ghost,
 * keyboard paddler) and the phone (join, paddle setup and calibration, stroke reading, touch
 * pads). The phone reads strokes with StrokeReader (orientation + gyroscope, no position
 * estimate) and sends each one once with an id; the server applies each id at most once.
 */
import { RowScene } from "./rowscene.ts";
import { drawQR } from "./qr.ts";
import { mountSound } from "./soundpanel.ts";
import { QUALITY_LABELS, type QualityPref } from "./renderer.ts";
import { Connection } from "./net.ts";
import { getAccount, openAccount, onAccount } from "./account.ts";
import {
  buildCourse,
  clamp,
  COLORS,
  courseById,
  CRAFTS,
  DRILLS,
  HOURS,
  LEVELS,
  MODES,
  RACE_COURSES,
  SEATS,
  StrokeReader,
  swipeStroke,
  TITLE,
  WEATHERS,
  type Boat,
  type Calibration,
  type Row,
} from "../shared/rowing.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const field = (id: string) => $<HTMLInputElement>(id);
const value = (id: string) => field(id).value;
const text = (id: string, s: string) => {
  if ($(id).textContent !== s) $(id).textContent = s;
};
const hide = (id: string, h = true) => ($(id).hidden = h);
const disable = (id: string, h = true) => ($<HTMLButtonElement>(id).disabled = h);
let alarm = 0;
function error(e: unknown) {
  text("error", e instanceof Error ? e.message : String(e));
  clearTimeout(alarm);
  alarm = window.setTimeout(() => text("error", ""), 5500);
}
const click = (id: string, fn: () => unknown) =>
  ($(id).onclick = () => {
    try {
      Promise.resolve(fn()).catch(error);
    } catch (e) {
      error(e);
    }
  });
let current = "";
function panel(id: string) {
  if (current === id) return;
  current = id;
  scrollTo(0, 0);
  document.querySelectorAll<HTMLElement>("main section").forEach((e) => (e.hidden = e.id !== id));
  hide("hud", id !== "hud");
}
const store = {
  get(key: string) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, v: string) {
    try {
      localStorage.setItem(key, v);
    } catch {
      /* private mode */
    }
  },
};
/** 83.4 → "1:23.4" */
const clock = (t: number) => {
  const m = Math.floor(Math.max(0, t) / 60),
    s = Math.max(0, t) - m * 60;
  return m + ":" + (s < 10 ? "0" : "") + s.toFixed(1);
};
const ordinal = (n: number) => n + (n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th");
const total = (b: Boat) => b.finish + b.penalty;

document.title = TITLE + " · Sportle";
document.querySelectorAll("[data-title]").forEach((e) => (e.textContent = TITLE));
onAccount((a) => {
  text("account", a?.name || "Sign in");
  if (a && !value("name")) field("name").value = a.name.slice(0, 16);
});
void getAccount();
click("account", () => openAccount());

const net = new Connection(),
  phone = location.pathname.endsWith("/phone"),
  params = new URLSearchParams(location.search);
let g: Row | undefined,
  own = "",
  host = false,
  display = "",
  ready = false,
  seq = 0,
  last = 0,
  pending = 0,
  heartbeat = 0,
  strokeId = -1,
  rudder = 0,
  sentRudder = 0;
type Queued = { id: number; side: number; power: number; back: boolean; at: number };
let queue: Queued[] = [];
const me = () => g?.players.find((p) => p.id === own);
const myBoat = () => {
  const p = me();
  return p ? g?.boats.find((b) => b.id === p.boat && b.crew.includes(p.id)) : undefined;
};
net.onStatus = (s) => text("signal", s === "Connected" ? net.latency + " ms" : s);
net.onGone = error;
async function sync() {
  let min = Infinity;
  for (let i = 0; i < 3; i++) {
    const t = Date.now(),
      r = await net.api("clock"),
      end = Date.now();
    if (end - t < min) {
      min = end - t;
      net.offset = r.serverTime - (t + end) / 2;
      net.latency = min;
    }
  }
}
/**
 * Inputs at up to 30 Hz: new strokes at once, then resent for a moment in case a request is
 * lost (the server counts each id once); the rudder while it's held; a heartbeat otherwise.
 */
function send(force = false) {
  if (!own || !g || document.hidden || pending >= 4) return;
  const now = performance.now(),
    t = Date.now() + net.offset;
  queue = queue.filter((q) => now - q.at < 650);
  const busy = queue.length > 0 || rudder !== 0 || rudder !== sentRudder;
  if (t <= last || (!force && !busy && t - heartbeat < 800)) return;
  heartbeat = last = t;
  sentRudder = rudder;
  pending++;
  void net
    .api("rowing/input", {
      t,
      seq: ++seq,
      ready,
      rudder: Math.round(rudder * 100) / 100,
      strokes: queue.slice(-6).map((q) => ({ id: q.id, side: q.side, power: Math.round(q.power * 1000) / 1000, back: q.back })),
    })
    .catch(() => {})
    .finally(() => pending--);
}
setInterval(() => send(), 1000 / 30);
function stroke(side: number, power: number, back: boolean) {
  queue.push({ id: ++strokeId, side: side < 0 ? -1 : 1, power: clamp(power, 0, 1), back, at: performance.now() });
  if (queue.length > 6) queue.shift();
  send(true);
}
document.addEventListener("visibilitychange", () => {
  if (!net.room) return;
  if (document.hidden) {
    rudder = 0;
    if (own && phone) void net.api("background", {}).catch(() => {});
  } else {
    net.kick();
    void sync()
      .then(() => send(true))
      .catch(error);
  }
});
click("pause", () => net.api(g?.paused ? "resume" : "pause", {}));
click("finish", () => net.api("end", {}));
function connect(r: any) {
  if (r.game !== "rowing") throw Error("Enter a " + TITLE + " room code.");
  net.room = r.code;
  net.credential = r.credential;
  display = r.displayId || r.player?.display || "";
  if (r.player) {
    own = r.player.id;
    seq = Math.max(0, r.seq ?? 0);
    strokeId = r.strokeId ?? -1;
    queue = [];
    store.set("rowing-" + r.code, r.credential);
  }
  net.onState(r);
  void net.stream();
}
/** Standings, best first. */
const order = (s: Row) => [...s.boats].sort((a, b) => (a.place || 99) - (b.place || 99));
function results(s: Row, mine: Boat[]) {
  const lines: string[] = [];
  if (s.mode === 0) {
    const b = mine[0] ?? s.boats[0];
    if (b) {
      lines.push("Drills");
      DRILLS.forEach((d, k) => lines.push((b.drills[k] ? "✓  " : "○  ") + d));
      lines.push("", b.count + " strokes · " + b.laps + " laps · " + b.syncs + " sync strokes");
    }
    return { title: "Practice done", body: lines.join("\n") };
  }
  for (const b of order(s)) {
    const t = b.finish >= 0 ? clock(total(b)) + (b.penalty ? "   (+" + b.penalty + " s)" : "") : "did not finish · " + Math.round(b.s) + " m";
    lines.push(ordinal(b.place) + "   " + b.name + "   " + t);
  }
  const first = order(s)[0];
  const title = mine.length === 1 ? (mine[0].finish >= 0 ? "You finished " + ordinal(mine[0].place) : "Out of time") : first ? first.name + " wins" : "Finished";
  return { title, body: lines.join("\n") };
}
function common(s: Row) {
  g = s;
  const p = me();
  hide("pause", !(host || (phone && p && p.display === "host")) || !["countdown", "race"].includes(s.phase));
  text("pause", s.paused ? "Resume" : "Pause");
  hide("finish", phone || !host || !["countdown", "race"].includes(s.phase));
  text("finish", s.mode === 0 ? "End practice" : "End race");
  return s.phase === "over";
}

if (phone) {
  document.body.classList.add("phone");
  panel("joinPanel");
  const reader = new StrokeReader();
  let saved: Calibration | null = null;
  try {
    const c = JSON.parse(store.get("rowing-cal") || "null");
    if (c && [c.zero, c.leftSign, c.yawSign, c.peakRef, c.sweepRef].every(Number.isFinite)) saved = c;
  } catch {
    saved = null;
  }
  if (saved) reader.cal = { ...saved };
  else reader.guessSides(screen.orientation?.angle || 0);
  let enabled = false,
    sensed = 0,
    step: "allow" | "level" | "left" | "right" | "done" = "allow",
    left: ReturnType<StrokeReader["sample"]> = null,
    lastEvent = 0,
    flashed = 0,
    shown: { side: number; power: number; back: boolean; at: number } | null = null;
  field("room").value = params.get("room") || "";
  field("control").value = store.get("rowing-style") === "touch" ? "touch" : "motion";
  const style = () => value("control");
  const describe = (r: { side: number; power: number; back: boolean }) =>
    (r.back ? "Back-paddle " : "Stroke ") + (r.side < 0 ? "LEFT" : "RIGHT") + " · " + (r.power > 0.75 ? "strong" : r.power > 0.4 ? "steady" : "light");
  function guide() {
    const touch = style() === "touch";
    hide("allow", touch || enabled);
    hide("levelBtn", touch || !enabled || step === "allow");
    hide("meter", touch || !enabled);
    hide("grip", touch);
    hide("saved", touch || step !== "done");
    hide("redo", touch || step !== "done");
    disable("ready", !touch && step !== "done");
    text(
      "guide",
      touch
        ? "Two big pads. Swipe DOWN on a pad to stroke on that side, swipe UP to back-paddle, and hold a finger still on a pad to steer like a rudder."
        : !enabled
          ? "Hold the phone sideways in both hands, screen up, like the middle of a paddle. Then enable motion."
          : step === "level"
            ? "Hold the phone level in front of you, then press and hold the button."
            : step === "left"
              ? "Stroke on your LEFT: reach forward, dip the left end down, and pull it back past your hip."
              : step === "right"
                ? "Now the RIGHT end: dip it down and pull it back."
                : "Paddle on both sides to try it" + (shown ? "\n\n" + describe(shown) : "") + "\n\nHold a dipped end still to steer. Press Ready when you’re set.",
    );
    text("setupTitle", touch ? "Touch pads" : step === "done" ? "Paddle ready" : "Set up your paddle");
  }
  function configure() {
    ready = false;
    rudder = 0;
    panel("setup");
    if (style() === "motion" && enabled && step === "allow") step = "level";
    guide();
    send(true);
  }
  $("control").onchange = () => {
    store.set("rowing-style", style());
    configure();
  };
  click("join", async () => {
    net.room = value("room").toUpperCase().trim();
    await sync();
    const credential = store.get("rowing-" + net.room) || undefined;
    const r = await net.api("join", {
      credential,
      pair: new URLSearchParams(location.hash.slice(1)).get("pair") || undefined,
      name: value("name") || "Paddler",
    });
    connect(r);
    configure();
  });
  function fallback(why: string) {
    field("control").value = "touch";
    configure();
    error(why);
  }
  async function enable() {
    try {
      if (!isSecureContext || !window.DeviceOrientationEvent || !window.DeviceMotionEvent) return fallback("Motion isn’t available here. Touch pads are ready.");
      const answers = await Promise.all([window.DeviceOrientationEvent, window.DeviceMotionEvent].map((o: any) => o?.requestPermission?.() ?? "granted"));
      if (answers.some((a) => a !== "granted")) return fallback("Motion was not allowed. Touch pads are ready.");
      enabled = true;
      window.ondeviceorientation = (e) => {
        if (e.beta == null || e.gamma == null) return;
        reader.orientation(e.beta, e.gamma);
        sensed = performance.now();
      };
      window.ondevicemotion = (e) => {
        const r = e.rotationRate;
        if (!r || !reader.oriented) return;
        const raw = reader.sample(r.alpha || 0, r.beta || 0, r.gamma || 0, performance.now());
        if (style() === "motion" && ready) rudder = reader.rudder;
        if (raw) onRaw(raw);
      };
      step = "level";
      configure();
      setTimeout(() => {
        if (!sensed && style() === "motion") {
          enabled = false;
          fallback("No motion readings came. Touch pads are ready.");
        }
      }, 2300);
    } catch {
      fallback("Motion isn’t available here. Touch pads are ready.");
    }
  }
  click("allow", enable);
  function onRaw(raw: NonNullable<ReturnType<StrokeReader["sample"]>>) {
    if (style() !== "motion") return;
    if (step === "left") {
      left = raw;
      reader.learnLeft(raw);
      step = "right";
      buzz(20);
      guide();
      return;
    }
    if (step === "right" && left) {
      const why = reader.learnRight(raw, left);
      if (why) {
        error(why);
        step = "left";
        guide();
        return;
      }
      saved = { ...reader.cal };
      store.set("rowing-cal", JSON.stringify(saved));
      step = "done";
      buzz(40);
      guide();
      return;
    }
    if (step !== "done") return;
    const r = reader.read(raw);
    shown = { ...r, at: performance.now() };
    if (current === "setup") guide();
    if (ready && current === "padPanel") {
      stroke(r.side, r.power, r.back);
      buzz(10 + Math.round(r.power * 14));
      text("lastStroke", describe(r));
    }
  }
  function level() {
    if (!sensed || performance.now() - sensed > 1500) return error("Waiting for a motion reading. Try Touch pads.");
    if (!reader.level()) return error("Hold the phone sideways and level, screen up.");
    step = saved ? "done" : "left";
    buzz(20);
    guide();
  }
  let hold = 0;
  $("levelBtn").onpointerdown = (e) => {
    $("levelBtn").setPointerCapture(e.pointerId);
    text("levelBtn", "Keep it steady…");
    hold = window.setTimeout(() => {
      level();
      text("levelBtn", "Hold level");
    }, 700);
  };
  $("levelBtn").onlostpointercapture = () => {
    clearTimeout(hold);
    text("levelBtn", "Hold level");
  };
  click("redo", () => {
    saved = null;
    step = "level";
    guide();
  });
  click("ready", () => play());
  click("setupAgain", configure);
  click("relevel", () => {
    if (style() !== "motion") return;
    if (!reader.level()) return error("Hold the phone sideways and level, screen up.");
    buzz(20);
    text("lastStroke", "Level set");
  });
  click("reconnect", async () => {
    net.kick();
    await sync();
    send(true);
  });
  function play() {
    ready = true;
    store.set("rowing-style", style());
    panel("padPanel");
    const touch = style() === "touch";
    hide("pads", !touch);
    hide("relevel", touch);
    text(
      "tip",
      touch
        ? "Swipe down to stroke, up to back-paddle. Hold still on a pad to steer."
        : "Dip an end and pull. Alternate sides to build rhythm. Hold a dipped end still to steer.",
    );
    send(true);
  }
  // Touch pads.
  for (const [id, side] of [
    ["padL", -1],
    ["padR", 1],
  ] as [string, number][]) {
    const pad = $(id);
    let y0 = 0,
      t0 = 0,
      pid = -1,
      steer = 0;
    pad.onpointerdown = (e) => {
      if (pid >= 0) return;
      pid = e.pointerId;
      pad.setPointerCapture(pid);
      y0 = e.clientY;
      t0 = performance.now();
      pad.classList.add("on");
      clearTimeout(steer);
      steer = window.setTimeout(() => {
        rudder = side * 0.85;
        text("lastStroke", "Steering " + (side < 0 ? "left" : "right"));
      }, 320);
    };
    pad.onpointermove = (e) => {
      if (e.pointerId === pid && Math.abs(e.clientY - y0) > 14) clearTimeout(steer);
    };
    pad.onpointerup = (e) => {
      if (e.pointerId !== pid) return;
      clearTimeout(steer);
      const h = pad.getBoundingClientRect().height || 1;
      const r = rudder ? null : swipeStroke(side, (e.clientY - y0) / h, performance.now() - t0);
      rudder = 0;
      if (r && ready) {
        stroke(r.side, r.power, r.back);
        shown = { ...r, at: performance.now() };
        buzz(12);
        text("lastStroke", describe(r));
      }
    };
    pad.onlostpointercapture = () => {
      pid = -1;
      rudder = 0;
      clearTimeout(steer);
      pad.classList.remove("on");
    };
  }
  function buzz(ms: number) {
    if (!navigator.vibrate?.(ms)) flashed = performance.now() + 110;
  }
  net.onState = (r) => {
    const s: Row = r.state;
    const over = common(s);
    const p = me();
    if (!p) return;
    const b = myBoat();
    const ink = COLORS[(b?.color ?? 0) % COLORS.length];
    const who = (b ? b.name : p.name) + (b && b.crew.length > 1 ? "  ·  seat " + (p.seat + 1) : "");
    text("seat", who.toUpperCase());
    text("side", who.toUpperCase());
    $("side").style.color = ink;
    if (over && ready) {
      panel("results");
      const res = results(s, b ? [b] : []);
      text("resultKind", s.mode === 0 ? "PRACTICE" : "RESULTS");
      text("result", res.title);
      text("summary", res.body);
      hide("nextRow");
      hide("again");
    } else if (!over && ready && current === "results") panel("padPanel");
    // Returning from results or a new race: this page sets up again only if the server asks.
    if (!p.ready && ready && s.phase === "lobby" && current !== "setup") send(true);
    text(
      "phoneStatus",
      s.away
        ? "Reconnecting…"
        : s.paused
          ? "Paused"
          : s.phase === "lobby"
            ? "Ready · wait for the TV"
            : s.phase === "countdown"
              ? "Get ready · " + Math.max(1, Math.ceil(-s.clock))
              : b && b.finish >= 0
                ? "Finished " + ordinal(b.place) + " · " + clock(total(b))
                : s.mode === 0
                  ? "Practice · " + (b ? b.drills.filter(Boolean).length : 0) + "/" + DRILLS.length + " drills"
                  : (b ? ordinal(b.place) + " · " : "") + clock(s.clock),
    );
    for (const e of s.events)
      if (e.id > lastEvent) {
        lastEvent = e.id;
        if (!b || e.boat !== b.id || s.time - e.time > 0.6) continue;
        if (e.kind === "gate") buzz(30);
        else if (e.kind === "miss") buzz(120);
        else if (e.kind === "bump" || e.kind === "rock" || e.kind === "splash") buzz(60);
        else if (e.kind === "finish") buzz(200);
        else if (e.kind === "sync") buzz(18);
        if (e.text && e.kind !== "stroke") text("lastStroke", e.text);
      }
  };
  // The paddle picture: the shaft's tilt, the last stroke and your rhythm.
  const cv = $<HTMLCanvasElement>("paddle"),
    ctx = cv.getContext("2d")!;
  function draw(now: number) {
    requestAnimationFrame(draw);
    if (current === "setup" && enabled) {
      const tilt = clamp(reader.tilt * (reader.cal.leftSign > 0 ? -1 : 1), -40, 40);
      $("tilt").style.transform = "translateX(" + (tilt * 3).toFixed(1) + "px)";
      $("grip").className = reader.side < 0 ? "left" : reader.side > 0 ? "right" : "";
    }
    if (current !== "padPanel") return;
    const b = myBoat(),
      ink = COLORS[(b?.color ?? 0) % COLORS.length];
    const W = 640,
      H = 360;
    ctx.clearRect(0, 0, W, H);
    // Rhythm bar.
    const rh = clamp(b?.rhythm ?? 0, 0, 1);
    ctx.fillStyle = "#0b2a33";
    ctx.fillRect(40, 320, 560, 16);
    ctx.fillStyle = "#5ef0d2";
    ctx.fillRect(40, 320, 560 * rh, 16);
    ctx.fillStyle = "#c4dde2";
    ctx.font = "700 20px system-ui";
    ctx.textAlign = "center";
    ctx.fillText("RHYTHM", 320, 310);
    // Shaft.
    const motion = style() === "motion";
    const side = motion ? reader.side : rudder ? Math.sign(rudder) : 0;
    const tilt = motion ? clamp(Math.abs(reader.tilt), 0, 40) * side : side * 18;
    ctx.save();
    ctx.translate(320, 150);
    ctx.rotate((tilt * Math.PI) / 180);
    ctx.fillStyle = "#cfe9ee";
    ctx.fillRect(-220, -7, 440, 14);
    for (const s of [-1, 1]) {
      const dipped = side === s;
      ctx.fillStyle = dipped ? "#5ef0d2" : ink;
      ctx.shadowBlur = dipped ? 26 : 0;
      ctx.shadowColor = "#5ef0d2";
      ctx.beginPath();
      ctx.ellipse(s * 250, 0, 52, 24, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#20323a";
    ctx.fillRect(-60, -26, 120, 52);
    ctx.restore();
    // Last stroke as an arrow on its side.
    if (shown && now - shown.at < 900) {
      const k = 1 - (now - shown.at) / 900,
        x = 320 + shown.side * 230,
        dir = shown.back ? -1 : 1;
      ctx.globalAlpha = k;
      ctx.strokeStyle = shown.back ? "#ff6f5e" : "#ffc94a";
      ctx.lineWidth = 8 + shown.power * 14;
      ctx.beginPath();
      ctx.moveTo(x, 150 - 70 * dir);
      ctx.lineTo(x, 150 + 70 * dir);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (rudder) {
      ctx.fillStyle = "#ffc94a";
      ctx.fillText("STEERING " + (rudder < 0 ? "LEFT" : "RIGHT"), 320, 60);
    }
    cv.style.boxShadow = "0 0 0 " + (now < flashed ? "6px #fff" : "2px " + ink);
  }
  requestAnimationFrame(draw);
} else {
  // ——— TV ———
  hide("river", false);
  hide("tvTools", false);
  panel("menu");
  const canvas = $<HTMLCanvasElement>("river"),
    scene = new RowScene(canvas);
  mountSound({ scene, musicBtn: $("music"), soundBtn: $("sound"), openBtn: $("mix"), sfxNote: "splashes, river, gates and crowd" });
  const select = (id: string, list: string[], idx = 0, values?: string[]) => {
    const s = $<HTMLSelectElement>(id);
    s.replaceChildren(...list.map((v, i) => new Option(v, values ? values[i] : String(i))));
    s.selectedIndex = idx;
  };
  select("mode", MODES, Number(store.get("rowing-mode") ?? 2) || 0);
  select("course", RACE_COURSES.map((c) => c.name), 0, RACE_COURSES.map((c) => c.id));
  select("nextCourse", RACE_COURSES.map((c) => c.name), 0, RACE_COURSES.map((c) => c.id));
  select("craft", Object.values(CRAFTS).map((c) => c.name), 0, Object.keys(CRAFTS));
  select("level", LEVELS, 1);
  select("hour", ["Course default", ...HOURS], 0, ["-1", "0", "1", "2", "3"]);
  select("weather", ["Course default", ...WEATHERS], 0, ["-1", "0", "1", "2", "3"]);
  const stored = store.get("rowing-course");
  if (stored && RACE_COURSES.some((c) => c.id === stored)) field("course").value = stored;
  const num = (id: string) => Number(value(id));
  const best = (course: string, craft: string) => {
    try {
      return JSON.parse(store.get("rowing-pb-" + course + "-" + craft) || "null") as { time: number; path: number[] } | null;
    } catch {
      return null;
    }
  };
  function configure() {
    const mode = num("mode");
    store.set("rowing-mode", String(mode));
    store.set("rowing-course", value("course"));
    const practice = mode === 0,
      tandem = mode === 5;
    $("courseRow").hidden = practice;
    $("craftRow").hidden = tandem;
    $("levelRow").hidden = ![2, 3, 5].includes(mode);
    const course = practice ? "lab" : value("course");
    const def = courseById(course);
    text("blurb", def.blurb);
    const [lo, hi] = SEATS[mode];
    text(
      "hint",
      [
        "One paddler · The lagoon loop. Five drills teach strokes, turns, back-paddling and the rudder.",
        "One paddler · Race the clock. Your best run paddles beside you as a ghost.",
        "1–4 paddlers · Race bots down the river. Every gate you miss adds 3 seconds.",
        "2–4 paddlers on this TV · Each boat gets its own view.",
        "2–8 paddlers on two or more TVs · Join the other TV with the room code, then scan its QR.",
        "Two paddlers per canoe · Stroke at the same moment for a sync bonus.",
      ][mode] + (lo !== hi ? "" : ""),
    );
    const pb = practice ? null : best(course, tandem ? "canoe" : value("craft"));
    text("best", pb ? "Your best on " + def.name + ": " + clock(pb.time) : "");
    scene.preview = { course, hour: num("hour"), weather: num("weather") };
    scene.menu = true;
  }
  for (const id of ["mode", "course", "craft", "hour", "weather", "level"]) $(id).onchange = configure;
  configure();
  const cameras = ["Chase", "First person", "Drone"];
  const setView = (v: number) => {
    scene.cam = v;
    text("camera", cameras[v]);
    store.set("rowing-camera", String(v));
  };
  click("camera", () => setView((scene.cam + 1) % 3));
  setView(Number(store.get("rowing-camera")) || 0);
  const options: QualityPref[] = ["auto", "high", "medium", "low"];
  const quality = () => text("quality", QUALITY_LABELS[scene.gl.pref]);
  quality();
  click("quality", () => {
    scene.gl.setQuality(options[(options.indexOf(scene.gl.pref) + 1) % 4]);
    quality();
  });
  const reduce = (v: boolean) => {
    scene.reduced = v;
    text("motion", v ? "Motion reduced" : "Reduce motion");
    $("motion").setAttribute("aria-pressed", String(v));
  };
  reduce(store.get("rowing-motion") === "1" || matchMedia("(prefers-reduced-motion: reduce)").matches);
  click("motion", () => {
    reduce(!scene.reduced);
    store.set("rowing-motion", scene.reduced ? "1" : "0");
  });
  let origin = "";
  function qr(token: string) {
    hide("qr", !origin);
    hide("refresh", !origin);
    if (origin) drawQR($("qr"), origin + "/rowing/phone?room=" + net.room + "#pair=" + token);
    text("pairHint", origin ? "Scan with each phone, or enter the code at /rowing/phone." : "Phone QR needs a public HTTPS address. You can still paddle here with the keyboard.");
  }
  function displayRoom(r: any) {
    connect(r);
    origin = r.publicOrigin || "";
    text("code", r.code);
    qr(r.pair);
  }
  click("create", async () => {
    scene.wakeAudio();
    await sync();
    host = true;
    net.room = "";
    const mode = num("mode");
    displayRoom(
      await net.api("create", {
        game: "rowing",
        mode,
        course: mode === 0 ? "lab" : value("course"),
        level: num("level"),
        craft: mode === 5 ? "canoe" : value("craft"),
        hour: num("hour"),
        weather: num("weather"),
      }),
    );
  });
  click("watch", async () => {
    scene.wakeAudio();
    host = false;
    await sync();
    net.room = value("other").trim().toUpperCase();
    displayRoom(await net.api("join", { role: "display" }));
  });
  click("refresh", async () => qr((await net.api("pair", {})).pair));
  click("keys", async () => {
    const r = await net.api("rowing/keys", {});
    own = r.player.id;
    strokeId = -1;
    ready = true;
    send(true);
  });
  click("start", () => {
    scene.wakeAudio();
    return net.api("start", {});
  });
  click("again", async () => {
    scene.wakeAudio();
    if (g && g.mode !== 0 && value("nextCourse") !== g.course) await net.api("rowing/options", { course: value("nextCourse") });
    return net.api("rematch", {});
  });
  // Per-view race panels, placed over each split-screen view.
  const huds: HTMLDivElement[] = [];
  const hudFor = (i: number) => {
    while (huds.length <= i) {
      const d = document.createElement("div");
      d.className = "rowhud";
      d.innerHTML = '<span class="who"></span><span class="big"></span><span class="time"></span><span class="gates"></span><span class="speed"></span><span class="rhythm"><b></b></span><span class="note"></span>';
      $("hud").appendChild(d);
      huds.push(d);
    }
    return huds[i];
  };
  const set = (el: HTMLElement, sel: string, s: string) => {
    const e = el.querySelector<HTMLElement>(sel)!;
    if (e.textContent !== s) e.textContent = s;
  };
  const notes = new Map<string, { text: string; until: number }>();
  let lastEvent = 0;
  // Personal best + ghost path (recorded for the first boat paddled here).
  let rec: { round: number; course: string; craft: string; pts: number[]; next: number; saved: boolean } | null = null;
  let lastRound = -1;
  let newBest = "";
  function record(s: Row) {
    const b = scene.mine(s)[0];
    if (!b || s.mode === 0 || b.crew.length > 1 || s.mode === 4) return;
    if (!rec || rec.round !== s.round) rec = { round: s.round, course: s.course, craft: b.craft, pts: [], next: 0, saved: false };
    if (s.phase === "race" && b.finish < 0 && s.clock >= rec.next) {
      rec.pts.push(Math.round(s.clock * 100) / 100, Math.round(b.x * 100) / 100, Math.round(b.y * 100) / 100, Math.round(b.z * 100) / 100, Math.round(b.h * 1000) / 1000);
      rec.next = s.clock + 0.2;
    }
    if (b.finish >= 0 && !rec.saved) {
      rec.saved = true;
      const t = total(b),
        pb = best(rec.course, rec.craft);
      if (!pb || t < pb.time) {
        rec.pts.push(b.finish, b.x, b.y, b.z, b.h);
        store.set("rowing-pb-" + rec.course + "-" + rec.craft, JSON.stringify({ time: t, path: rec.pts }));
        newBest = "New personal best on " + courseById(rec.course).name + ": " + clock(t);
      }
    }
  }
  net.onState = (r) => {
    const s: Row = r.state;
    scene.display = display;
    scene.receive(s, r.serverTime);
    scene.menu = s.phase === "lobby";
    if (s.round !== lastRound) {
      lastRound = s.round;
      newBest = "";
      const pb = s.mode === 1 ? best(s.course, s.craft) : null;
      scene.ghost = pb?.path ?? null;
    }
    record(s);
    const over = common(s);
    const humans = s.players.filter((p) => !p.bot);
    if (s.phase === "lobby") {
      panel("lobby");
      const [lo, hi] = SEATS[s.mode];
      const def = courseById(s.course);
      text("session", MODES[s.mode].toUpperCase() + "   /   " + def.name.toUpperCase() + "   /   " + HOURS[s.hour] + (s.weather ? " · " + WEATHERS[s.weather] : ""));
      const labels = humans.map(
        (p) => "🛶  " + p.name + (p.display !== display ? "   (other TV)" : "") + "    " + (!p.online ? "Offline" : p.ready ? "✓ READY" : "Setting up…"),
      );
      for (let i = humans.length; i < lo; i++) labels.push("＋  Waiting for paddler " + (i + 1));
      if (humans.length >= lo && humans.length < hi) labels.push("＋  Room for " + (hi - humans.length) + " more");
      text("roster", labels.join("\n"));
      hide("keys", !host || !!own || humans.length >= hi);
      hide("start", !host);
      const ok =
        humans.length >= lo &&
        humans.every((p) => p.online && p.ready) &&
        (s.mode !== 4 || new Set(humans.map((p) => p.display)).size >= 2) &&
        (s.mode !== 5 || humans.length % 2 === 0);
      disable("start", !ok);
      return;
    }
    if (over) {
      panel("results");
      const mine = scene.mine(s);
      const res = results(s, mine);
      text("resultKind", s.mode === 0 ? "PRACTICE" : "RESULTS · " + courseById(s.course).name.toUpperCase());
      text("result", res.title);
      text("summary", res.body + (newBest ? "\n\n★ " + newBest : ""));
      hide("again", !host);
      hide("nextRow", !host || s.mode === 0);
      if (current !== "results" || !value("nextCourse")) field("nextCourse").value = s.course;
      return;
    }
    panel("hud");
    for (const e of s.events)
      if (e.id > lastEvent) {
        lastEvent = e.id;
        if (e.text && e.kind !== "stroke" && e.kind !== "finish" && s.time - e.time < 0.8) notes.set(e.boat, { text: e.text, until: performance.now() + 1600 });
      }
    const callText = s.away
      ? "Waiting for a paddle…"
      : s.paused
        ? "Paused"
        : s.phase === "countdown"
          ? String(Math.max(1, Math.ceil(-s.clock)))
          : s.time < s.until
            ? s.message
            : "";
    text("call", callText);
    const many = s.boats.length > 1 && s.mode !== 0;
    text(
      "standings",
      many
        ? order(s)
            .map((b) => (b.place + "  " + b.name.slice(0, 12)).padEnd(17) + (b.finish >= 0 ? clock(total(b)) : Math.round(b.s) + " m"))
            .join("\n")
        : "",
    );
    text(
      "instructions",
      own
        ? "A / D stroke left / right  ·  Z / C back-paddle  ·  hold Q / E to steer"
        : "Dip an end of your phone and pull  ·  alternate sides for rhythm  ·  hold a dipped end still to steer",
    );
  };
  // Panel positions and the minimap, every frame.
  const map = $<HTMLCanvasElement>("minimap"),
    mctx = map.getContext("2d")!;
  let mapKey = "",
    mapShape: { pts: number[][]; tf: (x: number, z: number) => number[] } | null = null;
  function hudFrame() {
    requestAnimationFrame(hudFrame);
    const s = g;
    if (!s || current !== "hud") return;
    const dpr = canvas.width / Math.max(1, canvas.clientWidth),
      ch = canvas.clientHeight;
    const views = scene.rowViews;
    huds.forEach((d, i) => (d.hidden = i >= views.length));
    const now = performance.now();
    views.forEach((v, i) => {
      const b = s.boats.find((q) => q.id === v.boat);
      if (!b) return;
      const d = hudFor(i);
      d.hidden = false;
      const [x, y, w, h] = v.rect.map((q) => q / dpr);
      d.style.left = x + 14 + "px";
      d.style.top = ch - (y + h) + 62 + "px";
      d.style.borderLeft = "5px solid " + COLORS[b.color % COLORS.length];
      void w;
      const c = buildCourse(s.course);
      set(d, ".who", b.name);
      set(d, ".big", s.mode === 0 ? "Lap " + (b.laps + 1) : b.finish >= 0 ? ordinal(b.place) + " · done" : ordinal(b.place) + " / " + s.boats.length);
      set(d, ".time", s.mode === 0 ? b.drills.filter(Boolean).length + "/" + DRILLS.length + " drills" : clock(b.finish >= 0 ? b.finish : s.clock) + (b.penalty ? "  +" + b.penalty + " s" : ""));
      set(d, ".gates", s.mode === 0 ? "Buoys " + b.gates : "Gates " + b.gates + " / " + c.gateAt.length + (b.missed ? "  ·  missed " + b.missed : ""));
      set(d, ".speed", Math.hypot(b.vx, b.vz).toFixed(1) + " m/s");
      d.querySelector<HTMLElement>(".rhythm b")!.style.width = Math.round(clamp(b.rhythm, 0, 1) * 100) + "%";
      const n = notes.get(b.id);
      set(d, ".note", n && n.until > now ? n.text : "");
    });
    // Minimap: the river from above, gates and boats.
    const c = buildCourse(s.course);
    const W = map.width,
      H = map.height;
    if (mapKey !== c.id) {
      mapKey = c.id;
      const [x0, z0, x1, z1] = c.box;
      const k = (W - 40) / Math.max(x1 - x0, z1 - z0);
      const tf = (x: number, z: number) => [20 + (x - x0) * k + ((W - 40) - (x1 - x0) * k) / 2, 20 + (z - z0) * k + ((H - 40) - (z1 - z0) * k) / 2];
      const pts: number[][] = [];
      for (let i = 0; i < c.n; i += 3) pts.push(tf(c.x[i], c.z[i]));
      mapShape = { pts, tf };
    }
    const m = mapShape!;
    mctx.clearRect(0, 0, W, H);
    mctx.lineCap = mctx.lineJoin = "round";
    mctx.strokeStyle = "#2b8fa0";
    mctx.lineWidth = 12;
    mctx.beginPath();
    m.pts.forEach((p, i) => (i ? mctx.lineTo(p[0], p[1]) : mctx.moveTo(p[0], p[1])));
    if (c.loop) mctx.closePath();
    mctx.stroke();
    mctx.strokeStyle = "#7fe3e9";
    mctx.lineWidth = 3;
    mctx.stroke();
    const mine = new Set(scene.mine(s).map((b) => b.id));
    for (const gt of c.gateAt) {
      const [x, y] = m.tf(gt.x, gt.z);
      mctx.fillStyle = "#ffc94a";
      mctx.fillRect(x - 3, y - 3, 6, 6);
    }
    if (!c.loop) {
      const [fx, fy] = m.tf(c.x[c.n - 1], c.z[c.n - 1]);
      mctx.fillStyle = "#fff";
      mctx.fillRect(fx - 6, fy - 6, 12, 12);
    }
    for (const b of s.boats) {
      const [x, y] = m.tf(b.x, b.z);
      mctx.fillStyle = COLORS[b.color % COLORS.length];
      mctx.beginPath();
      mctx.arc(x, y, mine.has(b.id) ? 9 : 6, 0, Math.PI * 2);
      mctx.fill();
      if (mine.has(b.id)) {
        mctx.strokeStyle = "#fff";
        mctx.lineWidth = 3;
        mctx.stroke();
      }
    }
  }
  requestAnimationFrame(hudFrame);
  // Keyboard paddler.
  window.onkeydown = (e) => {
    const k = e.key.toLowerCase();
    if (!own || !g || e.repeat || (e.target as HTMLElement)?.tagName === "INPUT") return;
    const map: Record<string, [number, boolean]> = { a: [-1, false], arrowleft: [-1, false], d: [1, false], arrowright: [1, false], z: [-1, true], c: [1, true] };
    if (map[k] && g.phase === "race") {
      stroke(map[k][0], e.shiftKey ? 1 : 0.8, map[k][1]);
      e.preventDefault();
    } else if (k === "q" || k === "e") {
      rudder = k === "q" ? -1 : 1;
      send(true);
    }
  };
  window.onkeyup = (e) => {
    const k = e.key.toLowerCase();
    if ((k === "q" && rudder < 0) || (k === "e" && rudder > 0)) {
      rudder = 0;
      send(true);
    }
  };
  window.onblur = () => (rudder = 0);
}

import { Connection } from "./net.ts";
import { getAccount, openAccount, onAccount } from "./account.ts";
import {
  MalletReader,
  TITLE,
  TUNING as C,
  sign,
  colors,
  clamp,
  fromPad,
  body,
  moveBat,
  stepPuck,
  M,
  R,
  L,
  W,
  G,
  type Game,
  type Player,
  type XY,
} from "../shared/hockey.ts";
const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const field = (id: string) => $<HTMLInputElement>(id);
const value = (id: string) => field(id).value;
const text = (id: string, s: string) => {
  if ($(id).textContent !== s) $(id).textContent = s;
};
const hide = (id: string, h = true) => ($(id).hidden = h);
const disable = (id: string, h = true) =>
  ($<HTMLButtonElement>(id).disabled = h);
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
  document
    .querySelectorAll<HTMLElement>("main section")
    .forEach((e) => (e.hidden = e.id !== id));
  hide("hud", id !== "hud");
}
document.title = TITLE + " · Sportle";
document
  .querySelectorAll("[data-title]")
  .forEach((e) => (e.textContent = TITLE));
onAccount((a) => {
  text("account", a?.name || "Sign in");
  if (a && !value("name")) field("name").value = a.name;
});
void getAccount();
click("account", () => openAccount());
const net = new Connection(),
  phone = location.pathname.endsWith("/phone"),
  params = new URLSearchParams(location.search);
let g: Game | undefined,
  own = "",
  host = false,
  display = "",
  ready = false,
  seq = 0,
  last = 0,
  pending = 0,
  heartbeat = 0,
  move: XY | undefined,
  flick = false,
  sendMotion = false;
const me = () => g?.players.find((p) => p.id === own);
net.onStatus = (s) =>
  text("signal", s === "Connected" ? net.latency + " ms" : s);
net.onGone = error;
async function sync() {
  let min = Infinity;
  for (let i = 0; i < 3; i++) {
    const t = Date.now(),
      clock = await net.api("clock"),
      end = Date.now();
    if (end - t < min) {
      min = end - t;
      net.offset = clock.serverTime - (t + end) / 2;
      net.latency = min;
    }
  }
}
function send(force = false) {
  if (!own || !g || document.hidden || pending >= 5) return;
  const t = Date.now() + net.offset;
  const active = ready && g.phase === "playing" && !g.paused && !g.away;
  const motion = active && sendMotion && move;
  if (t <= last || (!force && !motion && !flick && t - heartbeat < 800)) return;
  heartbeat = last = t;
  pending++;
  void net
    .api("hockey/input", {
      ...(motion || {}),
      flick: active && flick,
      t,
      seq: ++seq,
      ready,
    })
    .catch(() => {})
    .finally(() => pending--);
  flick = false;
}
setInterval(() => send(), 1000 / 60);
document.addEventListener("visibilitychange", () => {
  if (!net.room) return;
  if (document.hidden) {
    sendMotion = false;
    if (own) void net.api("background", {}).catch(() => {});
  } else {
    net.kick();
    void sync()
      .then(() => send(true))
      .catch(error);
  }
});
click("pause", () => net.api(g?.paused ? "resume" : "pause", {}));
function connect(r: any) {
  if (r.game !== "hockey") throw Error("Enter a " + TITLE + " room code.");
  net.room = r.code;
  net.credential = r.credential;
  display = r.displayId || r.player?.display || "";
  if (r.player) {
    own = r.player.id;
    seq = r.seq ?? 0;
    localStorage.setItem("hockey-" + r.code, r.credential);
  }
  net.onState(r);
  void net.stream();
}
function common(s: Game) {
  g = s;
  const p = me();
  hide(
    "pause",
    !(host || (phone && p?.display === "host" && s.players[0] === p)) ||
      !["playing", "goal"].includes(s.phase),
  );
  text("pause", s.paused ? "Resume" : "Pause");
  if (s.phase !== "over") return false;
  panel("results");
  const names = s.players
    .filter((p) => p.team === s.winner)
    .map((p) => p.name)
    .join(" & ");
  text("result", names + " " + (s.players.length === 4 ? "win" : "wins"));
  text(
    "summary",
    "Final game   " +
      s.score.join("  –  ") +
      "\nSeries   " +
      s.wins.join("  –  ") +
      "\n\n" +
      s.players
        .map(
          (p) =>
            p.name +
            "    " +
            p.goals +
            " goals  ·  " +
            p.hits +
            " hits" +
            (s.mode === 6 ? "  ·  " + p.rating + " rating" : ""),
        )
        .join("\n"),
  );
  hide("again", !host);
  return true;
}
if (phone) {
  document.body.classList.add("phone");
  panel("joinPanel");
  const reader = new MalletReader();
  let enabled = false,
    testing = 0,
    setup = false,
    lastEvent = 0,
    touch = -1,
    prev = 0,
    carry = 0,
    flashed = 0;
  const pad = $<HTMLCanvasElement>("pad"),
    ctx = pad.getContext("2d")!;
  const practice = { ...body(-0.8), id: "practice", team: 0 },
    puck = body(-0.07, 0.13, -1.65, 0.54);
  field("room").value = params.get("room") || "";
  field("control").value = localStorage.getItem("hockey-style") || "touch";
  const style = () => value("control");
  function configure() {
    setup = true;
    testing = 0;
    ready = sendMotion = false;
    panel("setup");
    const touch = style() === "touch";
    text(
      "guide",
      touch
        ? "Slide one finger to aim. The mallet sits above your thumb."
        : style() === "tilt"
          ? "Hold the screen flat, then tilt gently in any direction."
          : "Aim the top edge at the TV. Hold steady for a second to re-centre.",
    );
    hide("allow", touch || enabled);
    hide("hold", touch || !enabled);
    disable("test", !touch);
    disable("skip", !touch);
    hide("saved", localStorage.getItem("hockey-style") !== style());
    send(true);
  }
  $("control").onchange = configure;
  click("join", async () => {
    net.room = value("room").toUpperCase().trim();
    await sync();
    const credential = localStorage.getItem("hockey-" + net.room) || undefined;
    const r = await net.api("join", {
      credential,
      pair:
        new URLSearchParams(location.hash.slice(1)).get("pair") || undefined,
      name: value("name") || "Player",
    });
    connect(r);
    configure();
  });
  function fallback() {
    field("control").value = "touch";
    configure();
    text("guide", "Motion denied or unavailable. Touch pad is ready.");
  }
  async function enable() {
    try {
      if (!isSecureContext || !window.DeviceOrientationEvent) return fallback();
      const permission = await Promise.all(
        [window.DeviceOrientationEvent, window.DeviceMotionEvent].map(
          (o: any) => o?.requestPermission?.() ?? "granted",
        ),
      );
      if (permission.some((s) => s !== "granted")) return fallback();
      enabled = true;
      window.ondeviceorientation = (e) => {
        if (
          e.beta == null ||
          e.gamma == null ||
          (style() === "point" && e.alpha == null)
        )
          return;
        reader.orientation(
          e.alpha ?? 0,
          e.beta,
          e.gamma,
          screen.orientation?.angle || 0,
          performance.now(),
          style() === "point",
        );
        if (style() !== "touch" && !setup) {
          move = fromPad(
            me()?.team || 0,
            0.5 + 0.5 * reader.x,
            0.5 + 0.5 * reader.y,
          );
          sendMotion = true;
        }
      };
      window.ondevicemotion = (e) => {
        const r = e.rotationRate;
        if (
          r &&
          reader.rotation(
            Math.hypot(r.alpha || 0, r.beta || 0, r.gamma || 0),
            performance.now(),
          ) &&
          ready
        ) {
          flick = true;
          send(true);
        }
      };
      if (setup) configure();
      setTimeout(() => {
        if (reader.at < 0 && style() !== "touch") {
          enabled = false;
          fallback();
        }
      }, 2300);
    } catch {
      fallback();
    }
  }
  click("allow", enable);
  click("flick", async () => {
    await enable();
    if (enabled) hide("flick");
  });
  function center() {
    if (reader.at < 0 || performance.now() - reader.at > 1200) {
      error("Waiting for a sensor reading. Try Touch pad.");
      return;
    }
    if (!reader.center(performance.now()) && style() === "point") {
      error("Point the top edge toward the TV.");
      return;
    }
    disable("test", false);
    disable("skip", false);
    text("guide", "Centred. Try the pad or skip to play.");
  }
  click("centre", center);
  let hold = 0;
  $("hold").onpointerdown = (e) => {
    $("hold").setPointerCapture(e.pointerId);
    text("hold", "Keep steady…");
    hold = window.setTimeout(() => {
      center();
      text("hold", "Hold to centre");
    }, 650);
  };
  $("hold").onlostpointercapture = () => {
    clearTimeout(hold);
    text("hold", "Hold to centre");
  };
  function play(test = false) {
    setup = false;
    testing = test ? performance.now() + 10000 : 0;
    ready = !test;
    localStorage.setItem("hockey-style", style());
    panel("padPanel");
    hide("centre", style() === "touch");
    hide("flick", enabled || style() !== "touch" || !window.DeviceMotionEvent);
    hide("ready", !test);
    hide("grip", g?.phase !== "lobby");
    text(
      "tip",
      style() === "touch"
        ? "Slide to aim. Lift to hold position."
        : "Small wrist movements move your mallet.",
    );
    send(true);
  }
  click("test", () => play(true));
  click("skip", () => play());
  click("ready", () => play());
  click("grip", configure);
  click("reconnect", async () => {
    net.kick();
    await sync();
    send(true);
  });
  const point = (e: PointerEvent) => {
    const b = pad.getBoundingClientRect();
    move = fromPad(
      me()?.team || 0,
      (e.clientX - b.left) / b.width,
      (e.clientY - b.top - 45) / ((b.height * 6) / 7),
    );
    sendMotion = true;
  };
  pad.onpointerdown = (e) => {
    if (
      style() !== "touch" ||
      !e.isPrimary ||
      touch >= 0 ||
      Math.max(e.width, e.height) > 65
    )
      return;
    touch = e.pointerId;
    pad.setPointerCapture(touch);
    point(e);
    send(true);
  };
  pad.onpointermove = (e) => {
    if (e.pointerId === touch) point(e);
  };
  pad.onlostpointercapture = (e) => {
    if (touch === e.pointerId) {
      send(true);
      touch = -1;
      sendMotion = false;
    }
  };
  function buzz() {
    if (!navigator.vibrate?.(16)) flashed = performance.now() + 100;
  }
  net.onState = (r) => {
    if (common(r.state)) return;
    const p = me()!;
    const s = g!;
    const side =
      (p.team ? "◎  DOUBLE RING" : "○  SINGLE RING") + "   /   " + p.name;
    text("seat", side);
    text("side", side);
    if (ready && current === "results") panel("padPanel");
    hide("grip", s.phase !== "lobby");
    disable("grip", s.phase !== "lobby");
    if (!testing)
      text(
        "phoneScore",
        s.away
          ? "Reconnecting…"
          : s.paused
            ? "Paused"
            : s.phase === "lobby"
              ? "Ready · wait for TV"
              : s.score[p.team] + "  –  " + s.score[1 - p.team],
      );
    text("speed", "Last shot   " + p.speed.toFixed(1) + " m/s · table speed");
    for (const e of s.events)
      if (e.id > lastEvent) {
        lastEvent = e.id;
        if (
          e.kind === "goal" ||
          (e.kind === "hit" &&
            e.team === p.team &&
            Math.hypot(e.x - p.x, e.y - p.y) < 0.19)
        )
          buzz();
      }
  };
  function draw(now: number) {
    requestAnimationFrame(draw);
    if (current !== "padPanel" || !g || !me()) return;
    const p = me()!,
      d = sign(p.team),
      ink = colors[g.table][p.team];
    if (testing) {
      text(
        "phoneScore",
        "Practice · " + Math.ceil((testing - now) / 1000) + "s",
      );
      carry += Math.min(0.05, (now - prev) / 1000);
      while (carry >= C.dt) {
        const dest = move || p;
        moveBat(practice, { x: d * dest.x, y: d * dest.y });
        if (
          stepPuck(puck, C.dt, [practice], (id) => {
            if (id === "practice") buzz();
          }) >= 0
        )
          Object.assign(puck, body(-0.06, 0.1, -1.5, 0.41));
        if (puck.x > -0.04) {
          puck.x = -0.04;
          puck.vx = -Math.abs(puck.vx);
        }
        carry -= C.dt;
      }
      if (now >= testing) play();
    }
    prev = now;
    const c = ctx;
    c.clearRect(0, 0, 600, 700);
    c.strokeStyle = ink;
    c.lineWidth = 5;
    c.strokeRect(3, 3, 594, 594);
    c.beginPath();
    c.arc(300, 0, 156, 0, Math.PI);
    c.stroke();
    c.fillStyle = ink;
    c.fillRect(300 - 600 * G, 588, 1200 * G, 11);
    const disk = (q: XY, s: number, r: number, color: string) => {
      const x = 300 + q.y * s * 600,
        y = -q.x * s * 600;
      c.fillStyle = color;
      c.shadowBlur = 20;
      c.shadowColor = color;
      c.beginPath();
      c.arc(x, y, r * 600, 0, Math.PI * 2);
      c.fill();
      c.shadowBlur = 0;
    };
    const q = testing ? puck : g.puck;
    disk(move || p, d, M, ink);
    disk(
      { x: Math.min(0, q.x * (testing ? 1 : d)), y: q.y * (testing ? 1 : d) },
      1,
      R,
      "#fff",
    );
    pad.style.boxShadow =
      "0 0 0 " + (now < flashed ? "6px white" : "2px " + ink);
  }
  requestAnimationFrame(draw);
} else {
  // TV
}

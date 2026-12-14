// Sportle Slice pages: the TV (/slice) and the phone slicer (/slice/phone).
import { Connection } from "./net.ts";
import { SliceScene } from "./slicescene.ts";
import { drawQR } from "./qr.ts";
import { mountSound } from "./soundpanel.ts";
import { getAccount, openAccount } from "./account.ts";
import {
  ARENA,
  BADGES,
  COSMETICS,
  DEFAULT_COS,
  ENVS,
  KINDS,
  MODES,
  SEAT_COLORS,
  SliceReader,
  TUNING,
  accuracy,
  cleanStats,
  clamp,
  defaultRange,
  modeInfo,
  posAt,
  toArena,
  unlocked,
  type CosKey,
  type Cosmetics,
  type Point,
  type Slice,
  type SliceEvent,
  type SliceStats,
  type Slicer,
} from "../shared/slice.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const text = (id: string, s: string) => {
  if ($(id).textContent !== s) $(id).textContent = s;
};
const hide = (id: string, v = true) => {
  if ($(id).hidden !== v) $(id).hidden = v;
};
const val = (id: string) => $<HTMLInputElement>(id).value;
let errTimer = 0;
function error(e: unknown) {
  text("error", e instanceof Error ? e.message : String(e));
  clearTimeout(errTimer);
  errTimer = window.setTimeout(() => text("error", ""), 5500);
}
const press = (id: string, f: () => unknown) => ($(id).onclick = () => void Promise.resolve().then(f).catch(error));
const store = {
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
      /* private mode */
    }
  },
};
const phone = location.pathname.endsWith("/phone");
const params = new URLSearchParams(location.search);
const net = new Connection();
let g: Slice | null = null;
let mine = "";
let host = false;
let origin = "";
let seq = 0;
let lastKey = "";
const panel = (id: string) => {
  for (const s of Array.from(document.querySelectorAll("main section"))) (s as HTMLElement).hidden = s.id !== id;
};
const fill = (id: string, list: { id: string; name: string }[], value?: string) => {
  const s = $<HTMLSelectElement>(id);
  if (s.options.length !== list.length) s.replaceChildren(...list.map((x) => new Option(x.name, x.id)));
  if (value !== undefined) s.value = value;
};

// ———————————————————————————— shared: locker, account ————————————————————————————
let stats: SliceStats = cleanStats(JSON.parse(store.get("slice-stats") || "{}"));
let cos: Cosmetics = { ...DEFAULT_COS, ...JSON.parse(store.get("slice-cos") || "{}") };
let signedIn = false;
void getAccount().then((a) => {
  signedIn = !!a;
  if (a) text("account", a.name);
});
press("account", () => openAccount());
const COS_LABELS: Record<CosKey, string> = { trail: "Trail", effect: "Slice effect", particles: "Particles", outfit: "Outfit", theme: "Arena theme", look: "Controller look" };
function locker() {
  const me = g?.players.find((p) => p.id === mine);
  const s = me?.stats ?? stats;
  text("lockerNote", me?.signedIn || signedIn ? "Saved to your account on the server." : "Saved in this browser (sign in to keep it on your account).");
  const best = MODES.map((m) => m.name + ": " + (s.best[m.id] ?? "—")).join(" · ");
  $("stats").replaceChildren(
    ...[
      ["Rounds", s.games],
      ["Total slices", s.totalSlices],
      ["Top combo", s.topCombo],
      ["Accuracy", Math.round(accuracy(s) * 100) + "%"],
      ["Rare objects", s.rares],
      ["Precision cores", s.cores],
      ["Energy chains", s.chains],
      ["Longest survival", Math.round(s.survived) + " s"],
    ].map(([k, v]) => {
      const d = document.createElement("div");
      d.className = "stat";
      d.innerHTML = "<b></b><span></span>";
      d.querySelector("b")!.textContent = String(v);
      d.querySelector("span")!.textContent = String(k);
      return d;
    }),
  );
  const bestEl = document.createElement("p");
  bestEl.className = "fine";
  bestEl.textContent = "Bests · " + best;
  $("stats").append(bestEl);
  $("badges").replaceChildren(
    ...BADGES.map((b) => {
      const d = document.createElement("span");
      d.className = "badge" + (s.badges.includes(b.id) ? " got" : "");
      d.textContent = (s.badges.includes(b.id) ? "★ " : "☆ ") + b.name;
      d.title = b.note;
      return d;
    }),
  );
  $("cosmetics").replaceChildren(
    ...(Object.keys(COSMETICS) as CosKey[]).map((key) => {
      const label = document.createElement("label");
      label.textContent = COS_LABELS[key];
      const sel = document.createElement("select");
      for (const item of COSMETICS[key] as { id: string; name: string; unlock: string }[]) {
        const ok = unlocked(key, item.id, s.badges);
        const o = new Option(ok ? item.name : "🔒 " + item.name + " (" + (BADGES.find((b) => b.id === item.unlock)?.name ?? "") + ")", item.id);
        o.disabled = !ok;
        sel.append(o);
      }
      sel.value = (cos as Record<string, string>)[key];
      sel.onchange = () => {
        (cos as Record<string, string>)[key] = sel.value;
        store.set("slice-cos", JSON.stringify(cos));
        lookClass();
        cosDirty = true;
      };
      label.append(sel);
      return label;
    }),
  );
  $<HTMLDialogElement>("locker").showModal();
}
let cosDirty = true;
press("lockerBtn", locker);
press("lockerClose", () => $<HTMLDialogElement>("locker").close());
function lookClass() {
  document.body.dataset.look = cos.look;
}
lookClass();

// ———————————————————————————— connection ————————————————————————————
function connect(r: any) {
  if (r.game !== "slice") throw Error("That room isn't a Slice game");
  net.room = r.code;
  net.credential = r.credential;
  origin = r.publicOrigin || "";
  if (phone) {
    mine = r.player.id;
    store.set("slicer-" + r.code, r.credential);
  } else {
    text("code", r.code);
    pair(r.pair);
  }
  void net.clock().catch(() => {});
  net.onState = (s) => onState(s);
  net.onStatus = (s) => text("signal", s === "Connected" ? "● Live" : s);
  net.onGone = (why) => error(why);
  onState(r);
  void net.stream();
  setInterval(() => void net.clock().catch(() => {}), 15000);
}
function pair(token: string) {
  hide("qr");
  hide("refresh");
  if (origin.startsWith("https://")) {
    drawQR($("qr") as HTMLCanvasElement, origin + "/slice/phone?room=" + net.room + "#pair=" + token);
    hide("qr", false);
    hide("refresh", false);
    text("hint", "Scan with your phone, or open " + origin + "/slice/phone and enter the code.");
  } else text("hint", "Phone pairing needs the public HTTPS address (set PUBLIC_ORIGIN). The mouse player works here.");
}
function onState(s: any) {
  if (!s?.state) return;
  g = s.state as Slice;
  if (phone) phoneState(g);
  else tvState(g, s.serverTime);
}

// ———————————————————————————— TV ————————————————————————————
let scene: SliceScene | null = null;
let mode = "harvest";
function tvState(st: Slice, serverTime: number) {
  scene?.show(st, serverTime, net.offset);
  const key = [st.phase, st.paused, st.event, st.players.map((p) => p.score + ":" + p.connected + p.ready).join()].join("|");
  const playing = st.phase === "countdown" || st.phase === "play";
  hide("pause", !playing || !host);
  text("pause", st.paused ? "Resume" : "Pause");
  if (st.phase === "lobby") {
    panel("lobby");
    hide("hud");
    hide("results");
  } else {
    panel("");
    hide("hud", false);
    hide("results", st.phase !== "over");
  }
  hud(st);
  // Score callouts belong to play: none floating over the results.
  if (scene) scene.calloutLayer.hidden = st.phase === "over";
  if (key === lastKey) return;
  lastKey = key;
  const info = modeInfo(st.mode);
  text("summary", info.name + " · " + (ENVS.find((e) => e.id === st.env)?.name ?? "") + " · " + (st.layout === "split" ? "side by side" : "shared arena") + (st.coop ? " · co-op" : "") + (st.daily ? " · Daily Sportle" : ""));
  fill("lmode", MODES, st.mode);
  fill("lenv", ENVS, st.env);
  $<HTMLSelectElement>("llayout").value = st.layout;
  $<HTMLInputElement>("lcoop").checked = st.coop;
  for (const id of ["lmode", "lenv", "llayout", "lcoop"]) $<HTMLInputElement>(id).disabled = !host || st.daily;
  hide("start", !host);
  hide("mouse", !host || st.players.some((p) => p.id === "mouse"));
  $("roster").replaceChildren(
    ...st.players.map((p) => {
      const d = document.createElement("div");
      d.className = "slot" + (p.ready ? " ready" : "") + (p.connected ? "" : " away");
      d.style.setProperty("--seat", SEAT_COLORS[p.seat] ?? "#fff");
      d.textContent = p.name + " · " + (p.source === "mouse" ? "mouse" : p.source === "touch" ? "touch" : p.calibrated ? "aimed" : "setting up") + (p.ready ? " · ready" : "") + (p.connected ? "" : " · away");
      return d;
    }),
  );
  if (st.phase === "over") results(st);
}
function clock(st: Slice) {
  if (st.phase === "countdown") return "";
  const left = st.mode === "survival" ? st.s - st.phaseAt : Math.max(0, st.duration - (st.s - st.phaseAt));
  const m = Math.floor(left / 60),
    s = Math.floor(left % 60);
  return (st.mode === "survival" ? "⏱ " : "") + m + ":" + String(s).padStart(2, "0");
}
function hud(st: Slice) {
  text("clock", st.phase === "play" ? clock(st) : "");
  text("current", st.current && st.phase === "play" ? (st.current > 0 ? "Current →" : "← Current") : "");
  text("msg", st.paused ? st.message : st.phase === "countdown" ? "" : st.coop ? "Team " + st.players.reduce((a, p) => a + p.score, 0) + " / " + st.target : "");
  const cd = st.phase === "countdown" ? Math.ceil(TUNING.countdown - (st.s - st.phaseAt)) : 0;
  hide("count", !cd);
  text("count", String(cd || ""));
  const board = $("board");
  if (board.children.length !== st.players.length) {
    board.replaceChildren(
      ...st.players.map(() => {
        const d = document.createElement("div");
        d.className = "card";
        d.innerHTML = '<i class="dot"></i><b class="nm"></b><span class="sc"></span><span class="mu"></span><progress class="oc" max="1"></progress><span class="sh"></span>';
        return d;
      }),
    );
  }
  st.players.forEach((p, i) => {
    const d = board.children[i] as HTMLElement;
    d.style.setProperty("--seat", SEAT_COLORS[p.seat] ?? "#fff");
    d.classList.toggle("away", !p.connected);
    d.classList.toggle("over", st.s < p.overUntil);
    const set = (sel: string, v: string) => {
      const e = d.querySelector(sel)!;
      if (e.textContent !== v) e.textContent = v;
    };
    set(".nm", p.name);
    set(".sc", String(p.score));
    set(".mu", p.mult > 1 ? "×" + p.mult : p.stroke >= 2 ? p.stroke + " in a slice" : "");
    set(".sh", st.mode === "survival" ? "◆".repeat(p.shields) + "◇".repeat(Math.max(0, 3 - p.shields)) : "");
    (d.querySelector(".oc") as HTMLProgressElement).value = p.overcharge;
  });
}
function results(st: Slice) {
  const top = st.players.find((p) => p.id === st.ranking[0]);
  text("resTitle", st.coop ? st.message : st.players.length > 1 ? (top?.name ?? "") + " wins!" : "Score " + (top?.score ?? 0));
  const team = st.players.reduce((a, p) => a + p.score, 0);
  text("resTeam", st.coop ? "Team total " + team + " of " + st.target : modeInfo(st.mode).name);
  const rows = [["#", "Player", "Score", "Slices", "Accuracy", "Top combo", "Cores", "Rare", "Chains", "Hazards"]];
  st.ranking.forEach((id, i) => {
    const p = st.players.find((q) => q.id === id)!;
    rows.push([String(i + 1), p.name + (p.newBadges.length ? " ★" : ""), String(p.score), String(p.slices), Math.round(accuracy(p) * 100) + "%", String(p.topCombo), String(p.cores), String(p.rares), String(p.chains), String(p.hazards)]);
  });
  $("resTable").replaceChildren(
    ...rows.map((r, i) => {
      const tr = document.createElement("tr");
      for (const c of r) {
        const td = document.createElement(i ? "td" : "th");
        td.textContent = c;
        tr.append(td);
      }
      return tr;
    }),
  );
  hide("again", !host);
}
// The TV's own mouse/keyboard player.
const mouse = { x: 0, y: -0.3, pts: [] as Point[], keys: new Set<string>(), lastT: 0 };
function mousePoint() {
  const t = Date.now() + net.offset;
  if (t <= mouse.lastT) return;
  mouse.lastT = t;
  mouse.pts.push({ t, x: mouse.x, y: mouse.y, w: 0.7 });
  if (mouse.pts.length > TUNING.maxPoints) mouse.pts.shift();
}
let mouseBusy = false;
function sendMouse() {
  if (!g || !host || mouseBusy || !g.players.some((p) => p.id === "mouse")) return;
  const points = mouse.pts.splice(0);
  mouseBusy = true;
  void net
    .api("slice/input", { seq: ++seq, points })
    .catch(() => {})
    .finally(() => (mouseBusy = false));
}
function tv() {
  hide("lockerBtn");
  const canvas = $("arena") as HTMLCanvasElement;
  try {
    scene = new SliceScene(canvas);
    scene.startDemo("sunpeak");
  } catch {
    text("error", "This browser can't draw 3D (WebGL). Try another browser.");
  }
  if (scene)
    mountSound({ scene, musicBtn: $("music"), soundBtn: $("sound"), openBtn: $("mix"), sfxNote: "slices, combos and hazards" });
  // Mode cards.
  $("modes").replaceChildren(
    ...MODES.map((m) => {
      const b = document.createElement("button");
      b.className = "mode" + (m.id === mode ? " on" : "");
      b.setAttribute("role", "radio");
      b.dataset.id = m.id;
      b.innerHTML = "<b></b><span></span>";
      b.querySelector("b")!.textContent = m.name;
      b.querySelector("span")!.textContent = m.line;
      b.onclick = () => {
        mode = m.id;
        for (const x of Array.from($("modes").children)) x.classList.toggle("on", (x as HTMLElement).dataset.id === mode);
      };
      return b;
    }),
  );
  fill("env", ENVS, "sunpeak");
  $<HTMLSelectElement>("env").onchange = () => scene?.startDemo(val("env") as never);
  if (params.get("daily")) {
    for (const id of ["modes"]) hide(id);
    for (const el of Array.from(document.querySelectorAll("#setup .grid, #setup details"))) (el as HTMLElement).hidden = true;
    text("create", "Start today's Daily →");
  }
  press("create", async () => {
    host = true;
    net.room = "";
    connect(
      await net.api("create", {
        game: "slice",
        mode,
        env: val("env"),
        layout: val("layout"),
        coop: $<HTMLInputElement>("coop").checked,
        ...(params.get("seed") ? { seed: Number(params.get("seed")) } : {}),
        // Round length in seconds (20–300, clamped on the server); used by short test rounds.
        ...(params.get("duration") ? { duration: Number(params.get("duration")) } : {}),
      }),
    );
  });
  press("watch", async () => {
    net.room = val("other").trim().toUpperCase();
    host = false;
    connect(await net.api("join", { role: "display" }));
  });
  press("refresh", async () => pair((await net.api("pair", {})).pair));
  press("start", () => net.api("start", {}));
  press("again", () => net.api("rematch", {}));
  press("pause", () => net.api(g?.paused ? "resume" : "pause", {}));
  press("mouse", () => net.api("slice/mouse", {}));
  const opts = () =>
    void net
      .api("slice/options", { mode: val("lmode"), env: val("lenv"), layout: val("llayout"), coop: $<HTMLInputElement>("lcoop").checked })
      .catch(error);
  for (const id of ["lmode", "lenv", "llayout", "lcoop"]) $(id).onchange = opts;
  canvas.addEventListener("pointermove", (e) => {
    if (!scene) return;
    const r = canvas.getBoundingClientRect();
    [mouse.x, mouse.y] = scene.toCursor(e.clientX - r.left, e.clientY - r.top);
    mousePoint();
  });
  addEventListener("keydown", (e) => {
    if (e.key.startsWith("Arrow") && g && g.phase !== "lobby") e.preventDefault();
    mouse.keys.add(e.key);
  });
  addEventListener("keyup", (e) => mouse.keys.delete(e.key));
  let last = performance.now();
  setInterval(() => {
    const now = performance.now(),
      dt = (now - last) / 1000;
    last = now;
    // Arrow keys move the cursor (Shift = a quick slash).
    const sp = (mouse.keys.has("Shift") ? 4.5 : 1.8) * dt;
    const kx = (mouse.keys.has("ArrowRight") ? 1 : 0) - (mouse.keys.has("ArrowLeft") ? 1 : 0),
      ky = (mouse.keys.has("ArrowUp") ? 1 : 0) - (mouse.keys.has("ArrowDown") ? 1 : 0);
    if (kx || ky) {
      mouse.x = clamp(mouse.x + kx * sp, -1, 1);
      mouse.y = clamp(mouse.y + ky * sp, -1, 1);
    }
    mousePoint();
  }, 16);
  setInterval(sendMouse, 33);
  if (scene)
    scene.onEvent = (e) => {
      if (e.type === "hazard") canvas.classList.add("shake");
      setTimeout(() => canvas.classList.remove("shake"), 260);
    };
  panel("setup");
}

// ———————————————————————————— phone ————————————————————————————
const reader = new SliceReader();
let motion = false;
let touchMode = false;
let ready = false;
let calibrated = false;
let lastMotion = 0;
const pts: Point[] = [];
let busy = 0;
let hand: "left" | "right" = (store.get("slice-hand") as "left" | "right") || "right";
reader.setHand(hand);
const savedRange = JSON.parse(store.get("slice-range") || "null");
if (savedRange && ["left", "right", "up", "down"].every((k) => typeof savedRange[k] === "number")) reader.range = savedRange;
reader.sensitivity = clamp(Number(store.get("slice-sens")) || 1, 0.5, 2);
function point(x: number, y: number, w: number) {
  const t = Date.now() + net.offset;
  const last = pts[pts.length - 1];
  if (last && t - last.t < 6) return;
  pts.push({ t, x, y, w });
  if (pts.length > TUNING.maxPoints) pts.shift();
}
function sendPad() {
  if (!mine || document.hidden || busy >= 2) return;
  const a: Record<string, unknown> = { seq: ++seq, points: pts.splice(0), ready, calibrated: calibrated || touchMode, source: touchMode ? "touch" : "motion", hand };
  if (cosDirty) {
    a.cos = cos;
    cosDirty = false;
  }
  busy++;
  void net
    .api("slice/input", a)
    .catch(() => {})
    .finally(() => busy--);
}
function setHand(h: "left" | "right") {
  hand = h;
  store.set("slice-hand", h);
  reader.setHand(h);
  for (const [id, v] of [
    ["handL", "left"],
    ["handR", "right"],
    ["hand2L", "left"],
    ["hand2R", "right"],
  ] as const)
    $(id).classList.toggle("on", v === h);
  document.body.dataset.hand = h;
}
function setSens(v: number) {
  reader.sensitivity = clamp(v, 0.5, 2);
  store.set("slice-sens", String(reader.sensitivity));
  for (const id of ["sens", "sens2"]) $<HTMLInputElement>(id).value = String(reader.sensitivity);
  text("sensV", reader.sensitivity.toFixed(1) + "×");
  text("sens2V", reader.sensitivity.toFixed(1) + "×");
}
let shownEnd = false;
let lastBuzz = 0;
function phoneState(st: Slice) {
  const me = st.players.find((p) => p.id === mine);
  if (!me) return;
  // Haptics for my own cuts and hazards (Android; iPhone Safari has no web vibration).
  for (const e of st.events) {
    if (e.n <= lastBuzz) continue;
    if (e.pid === mine && navigator.vibrate) {
      if (e.type === "hazard") navigator.vibrate(140);
      else if (e.type === "combo" || e.type === "chain") navigator.vibrate([20, 40, 30]);
      else if (e.type === "cut" || e.type === "core" || e.type === "rare" || e.type === "collect") navigator.vibrate(12);
    }
  }
  lastBuzz = Math.max(lastBuzz, ...st.events.map((e) => e.n), 0);
  if (st.phase === "over") {
    if (!shownEnd) {
      shownEnd = true;
      panel("end");
      const place = st.ranking.indexOf(mine) + 1;
      text("endTitle", st.coop ? st.message : st.players.length > 1 ? (place === 1 ? "You win!" : "Place " + place) : me.score + " points");
      text("endStats", me.score + " points · " + me.slices + " slices · " + Math.round(accuracy(me) * 100) + "% accuracy · top combo " + me.topCombo + " · " + me.cores + " cores · " + me.rares + " rare");
      text("endBadges", me.newBadges.length ? "New badges: " + me.newBadges.map((b) => BADGES.find((x) => x.id === b)?.name).join(", ") : "");
      // Guests keep their record in this browser; signed-in players' records live on the server.
      stats = me.stats;
      store.set("slice-stats", JSON.stringify(stats));
    }
    return;
  }
  if (shownEnd && st.phase === "lobby") {
    shownEnd = false;
    ready = false;
    panel("pad");
  }
  text("padScore", String(me.score));
  text("padMult", me.mult > 1 ? "×" + me.mult : "×1");
  $<HTMLProgressElement>("padOver").value = me.overcharge;
  text("padShields", st.mode === "survival" ? "◆".repeat(me.shields) : "");
  text("padState", st.paused ? "PAUSED" : st.phase === "lobby" ? (ready ? "READY · waiting for the host" : "PRACTICE") : st.phase === "countdown" ? "GET READY" : st.s < me.stunUntil ? "ZAPPED!" : st.s < me.overUntil ? "OVERCHARGE" : modeInfo(st.mode).name.toUpperCase());
  text("padReady", ready ? "Not ready" : "Ready");
  hide("padReady", st.phase !== "lobby");
  text("padPause", st.paused ? "Resume" : "Pause");
  hide("padPause", st.phase === "lobby");
}
/** Mini view on the phone: your cursor, its trail and the targets in your arena. */
function drawMini() {
  requestAnimationFrame(drawMini);
  const c = $("mini") as HTMLCanvasElement;
  if ($("pad").hidden) return;
  const w = c.clientWidth,
    h = c.clientHeight;
  if (!w || !h) return;
  if (c.width !== w * 2) {
    c.width = w * 2;
    c.height = h * 2;
  }
  const x = c.getContext("2d")!;
  x.setTransform(2, 0, 0, 2, 0, 0);
  x.clearRect(0, 0, w, h);
  const me = g?.players.find((p) => p.id === mine);
  const sx = (ax: number) => w / 2 + (ax / (ARENA.w * 1.05)) * (w / 2),
    sy = (ay: number) => h - (ay / (ARENA.h * 1.05)) * h;
  if (g && me) {
    const s = g.s + (g.phase === "play" && !g.paused ? Math.min(0.2, (performance.now() - recvAt) / 1000) : 0);
    for (const o of g.objs) {
      if (o.state !== "fly" || o.lane !== me.lane || o.t0 > s) continue;
      const [ox, oy] = posAt(o, s);
      const k = KINDS[o.kind];
      x.fillStyle = k.hazard ? "#ff4d4d" : k.skin;
      x.beginPath();
      x.arc(sx(ox), sy(oy), Math.max(3, k.r * 9), 0, Math.PI * 2);
      x.fill();
      if (k.hazard) {
        x.strokeStyle = "#fff";
        x.lineWidth = 1.5;
        x.stroke();
      }
    }
  }
  // My cursor: the reader (motion) or my finger (touch), drawn immediately for feedback.
  const cx = touchMode ? touchAt[0] : reader.x,
    cy = touchMode ? touchAt[1] : reader.y;
  const [ax, ay] = toArena(cx, cy);
  x.strokeStyle = SEAT_COLORS[me?.seat ?? 0];
  x.lineWidth = 3;
  x.beginPath();
  x.arc(sx(ax), sy(ay), 9 + 10 * reader.intensity, 0, Math.PI * 2);
  x.stroke();
}
let recvAt = 0;
const touchAt: [number, number] = [0, 0];
function startMotion() {
  window.addEventListener("deviceorientation", (e) => {
    const now = performance.now();
    reader.orientation(e.alpha || 0, e.beta || 0, e.gamma || 0, now);
    if (calibrated && !touchMode) point(reader.x, reader.y, reader.intensity);
    if (reader.learningRange) $<HTMLProgressElement>("reachBar").value = Math.min(1, (now - learnAt) / 4000);
  });
  window.addEventListener("devicemotion", (e) => {
    const r = e.rotationRate;
    if (!r || r.alpha == null) return;
    lastMotion = performance.now();
    const a = e.acceleration ?? { x: 0, y: 0, z: 0 };
    reader.motion({ x: a.x || 0, y: a.y || 0, z: a.z || 0 }, { alpha: r.alpha || 0, beta: r.beta || 0, gamma: r.gamma || 0 }, lastMotion);
  });
}
let learnAt = 0;
function setupDone(msg: string) {
  text("guide", msg);
  $<HTMLButtonElement>("ready").disabled = false;
  hide("sensRow", false);
}
function phoneUI() {
  for (const id of ["music", "sound", "mix"]) hide(id);
  hide("arena");
  document.body.classList.add("phone");
  panel("pair");
  $<HTMLInputElement>("room").value = params.get("room") || "";
  $<HTMLInputElement>("name").value = store.get("slice-name") || "";
  setHand(hand);
  setSens(reader.sensitivity);
  press("handL", () => setHand("left"));
  press("handR", () => setHand("right"));
  press("hand2L", () => setHand("left"));
  press("hand2R", () => setHand("right"));
  $("sens").oninput = () => setSens(Number(val("sens")));
  $("sens2").oninput = () => setSens(Number(val("sens2")));
  press("join", async () => {
    net.room = val("room").trim().toUpperCase();
    if (!net.room) throw Error("Enter the room code from the TV");
    store.set("slice-name", val("name"));
    const credential = store.get("slicer-" + net.room) || undefined;
    let r;
    try {
      r = await net.api("join", { name: val("name") || "Slicer", hand, credential, stats, pair: new URLSearchParams(location.hash.slice(1)).get("pair") || undefined });
    } catch (e) {
      if (!credential) throw e;
      // An old credential for this code: join fresh.
      r = await net.api("join", { name: val("name") || "Slicer", hand, stats, pair: new URLSearchParams(location.hash.slice(1)).get("pair") || undefined });
    }
    connect(r);
    panel("calib");
  });
  press("enable", async () => {
    const sensors = [window.DeviceMotionEvent, window.DeviceOrientationEvent] as any[];
    if (sensors.some((x) => !x) || !isSecureContext) throw Error("Motion needs HTTPS and phone sensors. Use touch controls.");
    const results = await Promise.all(sensors.map((x) => x.requestPermission?.() ?? "granted"));
    if (results.some((r) => r !== "granted")) throw Error("Motion permission was declined. Allow it in settings, or use touch controls.");
    motion = true;
    startMotion();
    hide("enable");
    hide("aim", false);
    text("calibTitle", "01 · Aim");
    text("guide", "Hold the phone in portrait, top edge toward the TV, and point at the middle of the screen. Then press and hold.");
    setTimeout(() => {
      if (!lastMotion) text("guide", "No gyroscope readings yet. If nothing changes, use touch controls.");
    }, 1800);
  });
  // Hold to aim: keep still for ~0.7 s while pointing at the middle.
  let holdAt = 0,
    holdTimer = 0;
  const aim = $("aim");
  const stopHold = () => {
    holdAt = 0;
    clearInterval(holdTimer);
    $("aimFill").style.setProperty("--k", "0");
  };
  aim.onpointerdown = (e) => {
    e.preventDefault();
    holdAt = performance.now();
    clearInterval(holdTimer);
    holdTimer = window.setInterval(() => {
      const k = (performance.now() - holdAt) / 700;
      $("aimFill").style.setProperty("--k", String(Math.min(1, k)));
      if (reader.rad > 1.2) {
        holdAt = performance.now();
        text("guide", "Keep still while you hold…");
      }
      if (k >= 1) {
        stopHold();
        if (!reader.calibrate()) return error("Couldn't read the phone's direction. Point the top edge at the TV and try again.");
        calibrated = true;
        hide("aim");
        hide("reach", false);
        text("calibTitle", "02 · Your reach");
        text("guide", "✓ Aimed. Learn your reach, or skip to use " + (savedRange ? "your saved reach." : "the standard small-wrist reach."));
        $<HTMLButtonElement>("ready").disabled = false;
        hide("sensRow", false);
      }
    }, 30);
  };
  aim.onpointerup = aim.onpointercancel = aim.onpointerleave = stopHold;
  press("learn", () => {
    reader.startRange();
    learnAt = performance.now();
    text("guide", "Trace round the edge of the TV… (4 s)");
    setTimeout(() => {
      if (reader.finishRange()) {
        store.set("slice-range", JSON.stringify(reader.range));
        setupDone("✓ Reach saved on this phone. Tap Ready.");
      } else setupDone("That was a very small circle, so the standard reach stays. Try again or tap Ready.");
      reader.recenter();
    }, 4000);
  });
  press("skipReach", () => setupDone("Using " + (savedRange ? "your saved reach" : "the standard reach (" + JSON.stringify(defaultRange(hand)).replace(/[{}"]/g, "") + "°)") + ". Tap Ready."));
  press("touch", () => {
    touchMode = true;
    calibrated = true;
    setupDone("Touch controls: drag your finger across the pad to slice. Tap Ready.");
  });
  press("ready", () => {
    ready = true;
    panel("pad");
    padHint();
  });
  press("padReady", () => {
    ready = !ready;
  });
  press("padPause", () => net.api(g?.paused ? "resume" : "pause", {}));
  press("recenter", () => {
    if (touchMode) return;
    reader.recenter();
    pts.length = 0;
    text("padHint", "Recentred: the TV's middle is where you point now.");
  });
  press("modeSwitch", () => {
    if (!touchMode) {
      touchMode = true;
      calibrated = true;
    } else if (motion && reader.calibrated) touchMode = false;
    else return error("Set up motion first (Set up again).");
    padHint();
  });
  press("redo", () => {
    ready = false;
    touchMode = false;
    panel("calib");
    hide("enable", motion);
    hide("aim", !motion);
    hide("reach");
  });
  press("lockerBtn", locker);
  // Touch pad: the finger's place on the pad is the cursor.
  const pad = $("touchpad");
  let lastTouch = { x: 0, y: 0, t: 0 };
  pad.addEventListener("pointermove", (e) => {
    if (!touchMode || !(e.buttons || e.pointerType === "touch")) return;
    const r = pad.getBoundingClientRect();
    const x = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1),
      y = clamp(1 - ((e.clientY - r.top) / r.height) * 2, -1, 1);
    const now = performance.now();
    const speed = Math.hypot(x - lastTouch.x, y - lastTouch.y) / Math.max(0.001, (now - lastTouch.t) / 1000);
    lastTouch = { x, y, t: now };
    touchAt[0] = x;
    touchAt[1] = y;
    point(x, y, clamp(speed / 8, 0, 1));
  });
  pad.addEventListener("pointerdown", (e) => {
    if (touchMode) pad.setPointerCapture(e.pointerId);
  });
  setInterval(sendPad, 33);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (mine) void net.api("background", {}).catch(() => {});
    } else if (net.room) {
      net.kick();
      void net.clock().catch(() => {});
    }
  });
  requestAnimationFrame(drawMini);
  const keepState = net.onState;
  void keepState;
}
function padHint() {
  text("padHint", touchMode ? "Drag across this pad to slice." : "Point at the TV. Flick your wrist through the fruit. Avoid the hazards with warning rings.");
  text("modeSwitch", touchMode ? "Switch to motion" : "Switch to touch");
  document.body.classList.toggle("touchmode", touchMode);
}

if (phone) {
  phoneUI();
  const keep = onState;
  net.onState = (s) => {
    recvAt = performance.now();
    keep(s);
  };
} else tv();
// Tests read the page's own event log (short-lived events, recorded as they arrive).
(window as unknown as { sliceLog: SliceEvent[] }).sliceLog = [];
const origShow = SliceScene.prototype.show;
SliceScene.prototype.show = function (st: Slice, serverTime: number, offset: number) {
  const log = (window as unknown as { sliceLog: SliceEvent[] }).sliceLog;
  const seen = log.length ? log[log.length - 1].n : 0;
  for (const e of st.events) if (e.n > seen) log.push(e);
  if (log.length > 400) log.splice(0, log.length - 400);
  return origShow.call(this, st, serverTime, offset);
};
void (null as unknown as Slicer);

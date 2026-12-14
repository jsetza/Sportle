import { Connection } from "./net.ts";
import { drawQR } from "./qr.ts";
import { getAccount, openAccount, onAccount } from "./account.ts";
import { PulseAudio } from "./pulseaudio.ts";
import { PulseScene } from "./pulsescene.ts";
import { Board, layout } from "./pulseboard.ts";
import {
  PulseReader,
  clamp,
  median,
  bias,
  profile,
  rank,
  award,
  recordKey,
  grades,
  type Profile,
  type State,
  type Pad,
} from "../shared/pulse.ts";
import {
  modes,
  difficulties,
  kinds,
  chart,
  lengthMs,
  type Note,
  pointAt,
  radius,
} from "../shared/pulsecharts.ts";
import {
  tracks,
  venues,
  sectionNames,
  beatMs,
  parts,
} from "../shared/pulsetracks.ts";
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const field = (id: string) => el<HTMLInputElement>(id);
const num = (id: string) => Number(field(id).value);
const hide = (id: string, yes = true) => (el(id).hidden = yes);
const label = (id: string, s: string) => {
  if (el(id).textContent !== s) el(id).textContent = s;
};
const disable = (id: string, v: boolean) =>
  (el<HTMLButtonElement>(id).disabled = v);
const select = (id: string, names: readonly string[], index = 0) => {
  const s = el<HTMLSelectElement>(id);
  s.replaceChildren(...names.map((name, i) => new Option(name, String(i))));
  s.selectedIndex = index;
};
let errorClock = 0;
function error(e: unknown) {
  label("err", e instanceof Error ? e.message : String(e));
  clearTimeout(errorClock);
  errorClock = window.setTimeout(() => label("err", ""), 6000);
}
const click = (id: string, fn: () => unknown) =>
  (el(id).onclick = () => void Promise.resolve().then(fn).catch(error));
const phone = location.pathname.endsWith("/phone"),
  params = new URLSearchParams(location.search),
  net = new Connection(),
  audio = new PulseAudio(),
  reader = new PulseReader();
const now = () => Date.now() + net.offset;
let scene: PulseScene | undefined,
  board: Board | undefined,
  game: State | undefined,
  host = false,
  own = "",
  seq = 0,
  ready = false,
  enabled = false,
  sampledAt = 0,
  lastSensor = 0,
  pending = 0,
  offset = 0,
  song = 0,
  preview = 0,
  epoch = 0,
  finished = -1,
  cues: Note[] = [],
  pairedHand = 0;
let data: Profile =
  JSON.parse(localStorage.getItem("pulse-profile") || "null") || profile();
const pose = { x: 0, y: 0, roll: 0 };
let active = "";
function panel(id: string) {
  if (active === id) return;
  active = id;
  scrollTo(0, 0);
  for (const e of Array.from(
    document.querySelectorAll<HTMLElement>("main section"),
  ))
    e.hidden = e.id !== id;
  hide("record", id !== "menu");
  hide("play", id !== "play");
  if (scene) scene.playing = id === "play";
  hide("account", id === "play");
  hide("help", id === "play");
}
function unlock() {
  select(
    "skin",
    ["Mint", "Solar · 1 star", "Bloom · 3 stars", "Comet · 5 stars"].slice(
      0,
      1 +
        Number(data.stars >= 1) +
        Number(data.stars >= 3) +
        Number(data.stars >= 5),
    ),
  );
  select(
    "deskSkin",
    Array.from(el<HTMLSelectElement>("skin").options, (o) => o.text),
  );
  field("skin").value = String(
    Math.min(
      el<HTMLSelectElement>("skin").length - 1,
      Number(localStorage.getItem("pulse-skin") || 0),
    ),
  );
}
unlock();
let signedIn = false;
onAccount(async (a) => {
  signedIn = !!a;
  label("account", a ? a.name : "Sign in");
  try {
    data = a
      ? await net.api("pulse/profile")
      : JSON.parse(localStorage.getItem("pulse-profile") || "null") ||
        profile();
    unlock();
    if (!phone) options();
  } catch (e) {
    error(e);
  }
});
void getAccount();
click("account", () => openAccount());
click("help", () => el<HTMLDialogElement>("tutorial").showModal());
click("ok", () => el<HTMLDialogElement>("tutorial").close());
let clicks: number[] = [],
  suggest = 0;
field("shift").value = localStorage.getItem("pulse-advance") || "0";
field("volume").value = String(audio.volume * 100);
field("reduced").checked =
  localStorage.getItem("pulse-reduced") === "1" ||
  matchMedia("(prefers-reduced-motion: reduce)").matches;
field("light").value = localStorage.getItem("pulse-light") || "70";
function settings() {
  label("shiftLabel", String(num("shift")));
  if (scene) {
    scene.power = num("light") / 100;
    scene.reduced = field("reduced").checked;
  }
  localStorage.setItem("pulse-light", field("light").value);
  localStorage.setItem("pulse-reduced", field("reduced").checked ? "1" : "0");
  localStorage.setItem("pulse-advance", field("shift").value);
}
for (const id of ["shift", "light", "reduced"]) el(id).oninput = settings;
el("volume").oninput = () => audio.volumeTo(num("volume") / 100);
click("settings", () => el<HTMLDialogElement>("options").showModal());
click("clicks", async () => {
  await audio.enable();
  preview = 0;
  clicks = [];
  audio.metronome();
  label("suggest", "Tap at least four times.");
  hide("use");
});
el("tap").onpointerdown = () => {
  if (!audio.ctx || !audio.clickAt) return;
  const age = 1000 * (audio.ctx.currentTime - audio.clickAt);
  if (age < -180 || age > 7450) return;
  clicks.push(bias(age));
  suggest = Math.round(median(clicks) / 5) * 5;
  label("suggest", clicks.length + " taps · estimated " + suggest + " ms");
  hide("use", clicks.length < 4);
};
click("use", () => {
  field("shift").value = String(suggest);
  settings();
});
click("close", () => el<HTMLDialogElement>("options").close());
el<HTMLDialogElement>("options").onclose = () => {
  if (game?.phase !== "play") audio.stop();
};
async function sync() {
  const samples = [];
  for (let i = 0; i < 4; i++) {
    const begin = Date.now(),
      r = await net.api("clock"),
      end = Date.now();
    samples.push({
      lag: end - begin,
      offset: r.serverTime - (begin + end) / 2,
    });
  }
  const best = samples.sort((a, b) => a.lag - b.lag)[0];
  net.offset = best.offset;
  net.latency = best.lag;
}
function configureSong(i: number) {
  song = i;
  const tr = tracks[i];
  label("title", tr.name);
  field("venue").value = String(tr.venue);
  Array.from(el("tracks").children).forEach((e, j) =>
    e.classList.toggle("active", i === j),
  );
  if (scene) {
    scene.song = i;
    scene.venue = tr.venue;
  }
  label("stageName", venues[tr.venue] + " / " + tr.bpm + " BPM");
  if (preview) {
    preview = 0;
    audio.stop();
    label("preview", "▶ Preview");
  }
  options();
}
function options() {
  const m = num("mode"),
    d = num("dual") === 1 && m < 4;
  if (!scene) return;
  if (m === 1) {
    field("venue").value = String(tracks[song].venue);
    disable("create", song > data.unlocked);
  } else disable("create", false);
  if (m >= 4) field("dual").value = "0";
  disable("dual", m >= 4);
  disable("venue", m === 1);
  for (const id of ["section", "speed", "drill"])
    el(id).parentElement!.hidden = m !== 3;
  el<HTMLSelectElement>("drill").options[7].disabled = !d;
  if (!d && num("drill") === 7) field("drill").value = "0";
  scene.venue = num("venue");
  label("stageName", venues[scene.venue] + " / " + tracks[song].bpm + " BPM");
  label(
    "goal",
    [
      "One song · " +
        (d ? "Pair both hands separately." : "Phone, mouse or keyboard."),
      "Earn 60% to advance · " +
        data.unlocked +
        "/6 stops cleared. " +
        (song > data.unlocked ? "Pick an earlier track." : ""),
      "Songs get faster each round. End your set at any time.",
      "Replay a 4-bar phrase at your speed. No penalties.",
      "2–4 players on the same TV. Highest score wins.",
      "2–4 players. Build a shared mix with different parts.",
      "Open Pulse on another TV and enter this room’s code.",
    ][m],
  );
}
function qr(pair: string, origin: string) {
  hide("qr");
  hide("refresh", !origin?.startsWith("https://"));
  if (origin?.startsWith("https://")) {
    drawQR(
      el("qr"),
      origin + "/pulse/phone?room=" + net.room + "#pair=" + pair,
    );
    hide("qr", false);
  } else
    label(
      "how",
      "QR pairing needs a public HTTPS address. Enter the code on /pulse/phone for local testing.",
    );
}
let publicOrigin = "";
function connect(r: any) {
  if (r.game !== "pulse") throw Error("Use a Pulse room code");
  net.room = r.code;
  net.credential = r.credential;
  if (phone) {
    own = r.pad.id;
    seq = r.pad.seq + 1;
    pairedHand = r.pad.hand;
    localStorage.setItem("pulse-" + net.room, r.credential);
    label(
      "handName",
      r.state.dual
        ? pairedHand
          ? "RIGHT · VIOLET"
          : "LEFT · MINT"
        : "STREAM / " + r.code,
    );
  } else {
    publicOrigin = r.publicOrigin;
    label("code", net.room);
    qr(r.pair, publicOrigin);
  }
  net.onState(r);
  void net.stream();
}
net.onStatus = (s) =>
  label("signal", s === "Connected" ? Math.round(net.latency) + " ms" : s);
net.onGone = error;
const keys = new Set<string>();
let last = 0;
function send() {
  if (
    !own ||
    !game ||
    document.hidden ||
    pending >= 5 ||
    (game.phase === "over" && phone && !ready)
  )
    return;
  // Stamp the most recent physical reading. Repeat a held position between slow events.
  const t = sampledAt > last ? sampledAt : now();
  if (game.phase === "over" && t - last < 850) return;
  if (t <= last) return;
  last = t;
  const skin = num(phone ? "skin" : "deskSkin");
  pending++;
  void net
    .api("pulse/input", {
      ...pose,
      intensity: enabled ? clamp(reader.gyro / 240, 0, 1) : 0,
      t,
      seq: ++seq,
      ready,
      bias: offset,
      skin,
    })
    .catch(() => {})
    .finally(() => pending--);
}
let crossing = false,
  calibrating = false,
  calHits: number[] = [],
  lastCross = 0;
function position(x: number, y: number, roll = 0) {
  sampledAt = now();
  Object.assign(pose, { x: clamp(x), y: clamp(y), roll });
  if (phone) {
    const marker = el(ready ? "finger" : "tip");
    marker.style.left = (pose.x + 1) * 50 + "%";
    marker.style.top = (pose.y + 1) * 50 + "%";
    if (
      calibrating &&
      game?.syncAt &&
      x > 0 !== crossing &&
      now() - lastCross > 320
    ) {
      const age = now() - game.syncAt;
      if (age > -200 && age < 7450) {
        lastCross = now();
        calHits.push(bias(age));
        if (calHits.length >= 4) {
          offset = clamp(Math.round(median(calHits)), -180, 240);
          calibrating = false;
          label("calMotion", "Saved " + offset + " ms · repeat");
        }
      }
    }
    crossing = x > 0;
  }
}
setInterval(() => {
  if (own === "desktop" && keys.size) {
    const dx = Number(keys.has("ArrowRight")) - Number(keys.has("ArrowLeft")),
      dy = Number(keys.has("ArrowDown")) - Number(keys.has("ArrowUp"));
    position(pose.x + dx * 0.09, pose.y + dy * 0.09);
  }
  send();
}, 1000 / 35);
document.addEventListener("visibilitychange", () => {
  if (!net.room) return;
  if (document.hidden) {
    keys.clear();
    if (own) void net.api("background", {}).catch(() => {});
  } else {
    net.kick();
    void sync().catch(error);
  }
});
function renderResults(s: State) {
  const mine = s.players.find((p) => p.pads.some((q) => q.id === own));
  const container = el("resultsList");
  container.replaceChildren();
  label(
    "summary",
    s.mode === 5
      ? "Team · " + s.players.reduce((t, p) => t + p.stats.score, 0)
      : tracks[s.song].name,
  );
  for (const p of [...s.players].sort(
    (a, b) => b.stats.score - a.stats.score,
  )) {
    const article = document.createElement("article"),
      v = p.stats;
    const before =
      p === mine
        ? Math.max(data.best[recordKey(s)] || 0, p.previous)
        : p.previous;
    const head = document.createElement("strong");
    head.textContent =
      p.name +
      " · " +
      rank(v.accuracy) +
      " · " +
      v.score.toLocaleString() +
      " pts";
    article.append(head);
    const summary = document.createElement("p");
    summary.textContent =
      v.accuracy +
      "% accuracy · " +
      v.max +
      " streak · " +
      (s.mode === 3
        ? "Practice"
        : v.score > before
          ? "New best!"
          : "Best " + before);
    const detail = document.createElement("div");
    detail.textContent = v.counts
      .map((n, i) => n + " " + grades[i])
      .join(" · ");
    detail.textContent += " · " + v.longestPerfect + " Perfect in a row";
    const graph = document.createElement("div");
    graph.className = "hist";
    graph.setAttribute("aria-label", "Timing, early to late");
    for (const [i, n] of v.hist.entries()) {
      const bar = document.createElement("i");
      bar.style.height = 2 + (24 * n) / Math.max(1, ...v.hist) + "px";
      bar.title = n + " hits near " + (i - 5) * 35 + "ms";
      graph.append(bar);
    }
    const totals = document.createElement("small");
    totals.textContent = v.early + " EARLY · " + v.late + " LATE";
    article.append(summary, detail, graph, totals);
    container.append(article);
  }
  const performer =
    mine || (host && s.players.length === 1 ? s.players[0] : undefined);
  if (performer) {
    award(data, s, performer);
    if (!signedIn) localStorage.setItem("pulse-profile", JSON.stringify(data));
    label(
      "progression",
      "★ " +
        data.stars +
        " stars · " +
        data.unlocked +
        "/6 tour stops · " +
        ["Opening act", "Solar soloist", "Bloom artist", "Comet headliner"][
          Number(data.stars >= 1) +
            Number(data.stars >= 3) +
            Number(data.stars >= 5)
        ] +
        " · stream sets at 1, 3 and 5 stars.",
    );
  }
  hide("selectSong", phone);
  hide("again", !host || s.daily);
  hide("next", !host || s.mode !== 0 || s.daily);
}
let lastHit = 0;
net.onState = (r) => {
  const s: State = (game = r.state);
  const mine = s.players.find((p) => p.pads.some((q) => q.id === own));
  if (scene) {
    scene.venue = s.venue;
    scene.song = s.song;
    scene.streak = Math.min(
      40,
      Math.max(0, ...s.players.map((p) => p.stats.combo)),
    );
  }
  if (epoch !== s.start) {
    epoch = s.start;
    cues = chart(s, s.mode === 5 && mine ? s.players.indexOf(mine) : 0).filter(
      (n) => n.hand === pairedHand,
    );
    if (epoch) audio.stop();
  }
  hide("finish", !host || s.phase !== "play" || ![2, 3].includes(s.mode));
  disable("clicks", s.phase === "play");
  if (s.phase === "over") {
    if (finished !== s.start) {
      finished = s.start;
      audio.stop();
      panel("results");
      renderResults(s);
    }
    return;
  }
  if (phone) {
    panel(ready ? "pad" : "train");
    hide("calMotion", s.phase !== "lobby");
    const st = mine?.stats;
    if (st)
      label(
        "mobileStats",
        st.score +
          " pts · " +
          st.combo +
          " streak · " +
          (st.last >= 0 ? grades[st.last] : ""),
      );
    const note = cues.find((n) => n.t + n.duration > now() - s.start);
    label(
      "cue",
      s.phase === "lobby"
        ? calibrating
          ? "Cross center on clicks"
          : "Ready · wait for TV"
        : note?.kind || "Finale",
    );
    if (st && st.at > lastHit) {
      lastHit = st.at;
      if (st.last === 0) navigator.vibrate?.(12);
    }
    return;
  }
  if (s.phase === "lobby") {
    panel("lobby");
    label("song", tracks[s.song].name);
    label("session", modes[s.mode] + " · " + difficulties[s.level]);
    const pads = s.players.flatMap((p) => p.pads);
    label(
      "lobbyNote",
      s.dual
        ? "Pair one phone per hand. Choose left or right on each."
        : s.mode >= 4
          ? "Pair 2–4 players. Share the room code to connect a second TV."
          : "Scan to join or play on this desktop.",
    );
    label(
      "roster",
      s.players
        .flatMap((p, i) =>
          p.pads.map(
            (q) =>
              p.name +
              (s.dual ? (q.hand ? " · Right" : " · Left") : "") +
              (s.mode === 5 ? " · " + parts[i] : "") +
              "  /  " +
              (!q.connected ? "Offline" : q.ready ? "Ready" : "Setting up"),
          ),
        )
        .join("\n"),
    );
    hide("start", !host);
    hide("desktopSkin", !host || s.dual || !!own || data.stars === 0);
    disable(
      "start",
      pads.length < (s.dual || s.mode >= 4 ? 2 : 1) ||
        pads.some((p) => !p.ready || !p.connected),
    );
    hide(
      "desktop",
      !host || s.dual || !!own || pads.length >= (s.mode >= 4 ? 4 : 1),
    );
    return;
  }
  panel("play");
  const hit = Math.max(...s.players.map((p) => p.stats.at));
  if (hit > lastHit) {
    lastHit = hit;
    audio.accent(
      s.players.some((p) => p.stats.at === hit && p.stats.last !== 3),
    );
  }
};
click("refresh", async () =>
  qr((await net.api("pair", {})).pair, publicOrigin),
);
click("desktop", async () => {
  await audio.enable();
  const r = await net.api("pulse/desktop", {});
  own = r.pad.id;
  ready = true;
  send();
});
for (const id of ["start", "again", "next"])
  click(id, async () => {
    await audio.enable();
    await sync();
    await net.api(id === "next" ? "pulse/next" : "start", {});
  });
click("finish", () => net.api("pulse/finish", {}));
click("share", async () => {
  const c = document.createElement("canvas");
  c.width = 960;
  c.height = 640;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, 960, 640);
  grad.addColorStop(0, "#301969");
  grad.addColorStop(1, "#06091e");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 960, 640);
  ctx.fillStyle = "#76ffdf";
  ctx.font = "bold 27px system-ui";
  ctx.fillText("SPORTLE   /   PULSE", 55, 75);
  ctx.fillStyle = "white";
  ctx.font = "bold 68px system-ui";
  ctx.fillText(tracks[game!.song].name, 55, 170);
  ctx.font = "bold 32px system-ui";
  game!.players.forEach((p, i) =>
    ctx.fillText(
      p.name +
        "  ·  " +
        p.stats.score +
        "  ·  " +
        p.stats.accuracy +
        "%  ·  " +
        rank(p.stats.accuracy),
      55,
      265 + i * 80,
      850,
    ),
  );
  const link = document.createElement("a");
  link.href = c.toDataURL();
  link.download = "pulse.png";
  link.click();
});
let clickEpoch = 0;
if (phone) {
  panel("joinPanel");
  hide("world");
  hide("settings");
  field("room").value = params.get("room") || "";
  click("join", async () => {
    net.room = field("room").value.trim().toUpperCase();
    const credential = localStorage.getItem("pulse-" + net.room) || undefined;
    await sync();
    connect(
      await net.api("join", {
        credential,
        hand: num("hand"),
        name: field("name").value || "Player",
        pair:
          new URLSearchParams(location.hash.slice(1)).get("pair") || undefined,
      }),
    );
  });
  click("enable", async () => {
    if (!isSecureContext || !window.DeviceOrientationEvent)
      throw Error(
        "Motion needs HTTPS and orientation sensors. Use touch instead.",
      );
    const status = await Promise.all(
      [window.DeviceOrientationEvent, window.DeviceMotionEvent].map(
        (k: any) => k?.requestPermission?.() ?? "granted",
      ),
    );
    if (status.some((s) => s !== "granted"))
      throw Error("Permission denied. Allow motion in settings or use touch.");
    enabled = true;
    hide("center", false);
    hide("enable");
    window.ondevicemotion = (e) => {
      const r = e.rotationRate;
      if (!r) return;
      reader.gyro = Math.hypot(r.alpha || 0, r.beta || 0, r.gamma || 0);
    };
    window.ondeviceorientation = (e) => {
      if (!enabled || e.alpha == null || e.beta == null || e.gamma == null)
        return;
      reader.sensitivity =
        num("sensitivity") * (field("seated").checked ? 1.6 : 1);
      const p = reader.sample(
        e.alpha,
        e.beta,
        e.gamma,
        screen.orientation?.angle || 0,
        performance.now(),
      );
      lastSensor = performance.now();
      position(p.x * (field("mirror").checked ? -1 : 1), p.y, p.roll);
    };
    setTimeout(() => {
      if (!lastSensor)
        label("guide", "No orientation readings. Try touch controls.");
    }, 1700);
  });
  click("center", () => {
    if (!lastSensor)
      throw Error("No orientation readings yet. Try touch controls.");
    reader.center();
    hide("learn", false);
    const range = Number(localStorage.getItem("pulse-range"));
    if (range) {
      reader.range = range;
      disable("ready", false);
    }
    label(
      "guide",
      (range ? "Range saved. " : "") +
        "Move gently to each edge of your comfortable reach, then save.",
    );
  });
  click("learn", () => {
    if (reader.peak < 7)
      throw Error("Move your wrist a little farther, then try again.");
    reader.train();
    localStorage.setItem("pulse-range", String(reader.range));
    disable("ready", false);
    label("guide", "Saved. Point at the center and tap Ready.");
  });
  click("touch", () => {
    enabled = false;
    disable("ready", false);
    label("guide", "Drag on the controller pad to move the ribbon.");
  });
  click("ready", () => {
    ready = true;
    reader.center();
    localStorage.setItem("pulse-skin", field("skin").value);
    send();
  });
  click("recenter", () => reader.center());
  click("relink", async () => {
    net.kick();
    await sync();
    send();
  });
  click("calMotion", async () => {
    calibrating = true;
    calHits = [];
    lastCross = 0;
    await net.api("pulse/calibrate", {});
  });
  const touch = el("touchpad");
  touch.onpointerdown = (e) => {
    touch.setPointerCapture(e.pointerId);
    move(e);
  };
  touch.onpointermove = (e) => {
    if (touch.hasPointerCapture(e.pointerId)) move(e);
  };
  function move(e: PointerEvent) {
    const r = touch.getBoundingClientRect();
    position(
      (2 * (e.clientX - r.left)) / r.width - 1,
      (2 * (e.clientY - r.top)) / r.height - 1,
    );
  }
} else {
  scene = new PulseScene(el("world"));
  board = new Board(el("play"));
  settings();
  select("mode", modes);
  select("level", difficulties);
  select("section", sectionNames);
  select("venue", venues);
  select("drill", ["All gestures", ...kinds]);
  for (const id of ["mode", "venue", "dual"]) el(id).onchange = options;
  for (const [i, tr] of tracks.entries()) {
    const btn = document.createElement("button");
    const art = Array.from(
      { length: 8 },
      (_, j) =>
        `<ellipse cx="30" cy="30" rx="${9 + i * 2}" ry="26" transform="rotate(${i * 9 + j * (12 + i * 3)} 30 30)" fill="none" stroke="${tr.color}" stroke-width="1.6"/>`,
    ).join("");
    btn.innerHTML = `<svg viewBox="0 0 60 60"><rect width="60" height="60" fill="#100f29"/>${art}<circle cx="30" cy="30" r="5" fill="white"/></svg><div>${tr.name}<small>${tr.bpm} BPM</small></div>`;
    btn.onclick = () => configureSong(i);
    el("tracks").append(btn);
  }
  panel("menu");
  configureSong(0);
  click("preview", async () => {
    await audio.enable();
    audio.stop();
    preview = preview ? 0 : now() + 100;
    label("preview", preview ? "Stop" : "▶ Preview");
  });
  click("create", async () => {
    if (!params.has("daily")) await audio.enable();
    preview = 0;
    audio.stop();
    net.room = "";
    host = true;
    await sync();
    connect(
      await net.api("create", {
        game: "pulse",
        song,
        mode: num("mode"),
        level: num("level"),
        dual: !!num("dual"),
        speed: num("speed"),
        section: num("section"),
        drill: num("drill") - 1,
        venue: num("venue"),
      }),
    );
  });
  click("watch", async () => {
    await audio.enable();
    await sync();
    host = false;
    net.room = field("other").value.trim().toUpperCase();
    connect(await net.api("join", { role: "display" }));
  });
  el("play").onpointermove = (e) => {
    if (!game || !own) return;
    const i = game.players.findIndex((p) => p.pads.some((q) => q.id === own));
    const box = layout(innerWidth, innerHeight, game.players.length, i);
    position((e.clientX - box.x) / box.sx, (e.clientY - box.y) / box.sy);
  };
  window.onkeydown = (e) => {
    if (!own || game?.phase !== "play" || e.repeat) return;
    if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      keys.add(e.key);
    }
    const k = "qweasdzxc".indexOf(e.key.toLowerCase());
    if (k >= 0) position(((k % 3) - 1) * 0.51, (Math.floor(k / 3) - 1) * 0.49);
  };
  window.onkeyup = (e) => keys.delete(e.key);
  window.onblur = () => keys.clear();
  setInterval(() => {
    const s = game;
    if (
      s?.phase === "lobby" &&
      s.syncAt &&
      s.syncAt !== clickEpoch &&
      audio.ctx
    ) {
      clickEpoch = s.syncAt;
      audio.metronome((s.syncAt - now() - num("shift")) / 1000);
    }
    if (s?.phase === "play") {
      const layers: number[] =
        s.mode === 5 ? s.players.map((p) => (p.stats.combo ? 0.99 : 0.45)) : [];
      const at = now() - s.start;
      const holding = board!.sheets.some((notes, i) =>
        notes.some((n) => {
          if (n.kind !== "Sustain" || at < n.t || at > n.t + n.duration)
            return false;
          const q = s.players[i]?.pads.find((q) => q.hand === n.hand);
          const point = pointAt(n, (at - n.t) / n.duration);
          return (
            q?.connected &&
            Math.hypot(q.x - point.x, q.y - point.y) < radius(s.level)
          );
        }),
      );
      if (holding) layers[3] = 1.8;
      audio.tick(
        now(),
        s.start,
        s.song,
        s.speed,
        s.section,
        128 * (s.mode === 3 ? 0.125 : 1),
        num("shift"),
        layers,
      );
    } else if (preview) {
      audio.tick(now(), preview, song, 1, 3, 16, 0, []);
      if (now() - preview > beatMs(song) * 16) {
        audio.stop();
        preview = 0;
        label("preview", "▶ Preview");
      }
    }
  }, 40);
  function draw() {
    if (game?.phase === "play") {
      scene!.beat = Math.max(
        0,
        (now() - game.start) / beatMs(game.song, game.speed),
      );
      board!.draw(game, now(), own ? pose : undefined, scene!.reduced);
    } else scene!.beat = -1;
    requestAnimationFrame(draw);
  }
  draw();
}

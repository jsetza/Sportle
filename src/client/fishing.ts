import { Connection } from "./net.ts";
import { FishScene } from "./fishscene.ts";
import {
  RodReader,
  spots,
  times,
  modes,
  rods,
  lures,
  colors,
  fish,
  bag,
  clamp,
  type Lake,
  type Player,
  type Book,
} from "../shared/fishing.ts";
import { drawQR } from "./qr.ts";
import { mountSound } from "./soundpanel.ts";
import { getAccount, openAccount } from "./account.ts";
const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const text = (id: string, s: string) => {
  if ($(id).textContent !== s) $(id).textContent = s;
};
const hide = (id: string, v = true) => ($(id).hidden = v);
const val = (id: string) => $<HTMLInputElement>(id).value;
const n = (id: string) => Number(val(id));
const press = (id: string, f: () => unknown) =>
  ($(id).onclick = () => void Promise.resolve().then(f).catch(error));
let timeout = 0;
function error(e: unknown) {
  text("error", String(e));
  clearTimeout(timeout);
  timeout = window.setTimeout(() => text("error", ""), 5500);
}
const phone = location.pathname.endsWith("/phone"),
  net = new Connection(),
  reader = new RodReader();
const params = new URLSearchParams(location.search);
let scene: FishScene | undefined,
  g: Lake | undefined,
  me: Player | undefined,
  mine = "",
  host = false,
  origin = "",
  seq = 0,
  action = 0,
  trained = false,
  motion = false,
  ready = false,
  held = -1,
  lean = 0,
  dip = false,
  thumb = 0,
  spin = 0,
  lastMotion = 0,
  prev = "",
  lastCatch = 0;
let book: Book = JSON.parse(
  localStorage.getItem("sportle-fish") || '{"count":0,"best":{}}',
);
let packet = { key: "", t: 0, power: 0, aim: 0, lag: 0 };
function go(key: string, power = 0, aim = 0, lag = 0) {
  action++;
  packet = { key, power, aim, lag, t: Date.now() + net.offset };
  send();
}
let pending = 0;
function send() {
  if (!mine || document.hidden || pending >= 3 || g?.phase === "over") return;
  const now = Date.now() + net.offset;
  const live = motion && performance.now() - lastMotion < 175;
  const reel = Math.max(
    thumb,
    held >= 0 && me?.stage === "fight" ? 1 : 0,
    live ? reader.reel : 0,
  );
  const a = {
    ...packet,
    seq: ++seq,
    action,
    t: now - packet.t < 500 ? packet.t : now,
    key: now - packet.t < 500 ? packet.key : "",
    lean: lean || (motion ? reader.lean : 0),
    dip: dip || (motion && reader.filter.angle.pitch < -15),
    reel,
    ready,
    unlocked: book.count,
    bait: n("bait"),
    rod: n("rod"),
  };
  pending++;
  void net
    .api("fishing/input", a)
    .catch(() => {})
    .finally(() => pending--);
}
function panel(id: string) {
  for (const e of Array.from(document.querySelectorAll("main section")))
    (e as HTMLElement).hidden = e.id !== id;
}
function fill(id: string, options: string[], index = 0) {
  const s = $<HTMLSelectElement>(id);
  s.replaceChildren(...options.map((v, i) => new Option(v, String(i))));
  s.selectedIndex = index;
}
function gear() {
  fill("rod", rods.slice(0, book.count >= 3 ? 3 : 2), 1);
  fill("bait", lures.slice(0, book.count >= 5 ? 5 : book.count >= 2 ? 3 : 2));
}
gear();
void getAccount().then((a) => {
  if (a) text("account", a.name);
});
press("account", () => openAccount());
press("book", () => {
  text(
    "entries",
    fish
      .map((f, i) => {
        const b = book.best[i];
        return b
          ? (f.rare ? "★ " : "● ") +
              f.name +
              " · " +
              b.kg +
              " kg · " +
              spots[b.spot]
          : "◀⬤  ??? · " + spots[f.spots[0]];
      })
      .join("\n"),
  );
  $<HTMLDialogElement>("journal").showModal();
});
press("close", () => $<HTMLDialogElement>("journal").close());
function pair(token: string) {
  hide("qr");
  if (origin?.startsWith("https://")) {
    drawQR(
      $("qr"),
      origin + "/fishing/phone?room=" + net.room + "#pair=" + token,
    );
    hide("qr", false);
    text(
      "hint",
      "Scan to join, or enter the code at " + origin + "/fishing/phone",
    );
  } else
    text(
      "hint",
      "Keyboard available. Set PUBLIC_ORIGIN to your HTTPS address for phone pairing.",
    );
}
function connect(r: any) {
  if (r.game !== "fishing") throw Error("Choose a Fishing room");
  net.room = r.code;
  net.credential = r.credential;
  origin = r.publicOrigin;
  if (phone) {
    mine = r.player.id;
    seq = r.seq + 1;
    action = r.player.action + 1;
    localStorage.setItem("rod-" + r.code, r.credential);
    lastCatch = r.player.landed;
    if (r.player.book.count) {
      book = r.player.book;
      gear();
    }
  } else {
    text("code", r.code);
    pair(r.pair);
    hide("keyboard", !host);
    hide("start", !host);
  }
  if (r.state.mode === 2) $<HTMLSelectElement>("bait").value = "1";
  void net.clock().catch(error);
  net.onState(r);
  void net.stream();
}
function inset(p: Player) {
  const f = fish[p.kind],
    x = 115 + Math.max(0, 1 - p.age) * 100 + 12 * p.run,
    y = 60 - 34 * p.jump + 5 * Math.sin(p.age * 5);
  return `<svg viewBox="0 0 260 119"><defs><linearGradient id="deep" x2="0" y2="1"><stop stop-color="#42cfc2"/><stop offset="1" stop-color="#042644"/></linearGradient></defs><rect width="260" height="119" fill="url(#deep)"/><path d="M0 0H76L130 119H90M99 0H114L169 119H154" fill="#ffffff22"/><path d="M65 0V60" stroke="white"/><circle cx="65" cy="61" r="5" fill="orange"/><g transform="translate(${x} ${y})"><path d="M28 0L60 -20V18Z" fill="${f.color}"/><ellipse rx="40" ry="${14 + (p.kind % 4) * 3}" fill="${f.color}"/><circle cx="-23" cy="-4" r="4"/><path d="M-5 -14L0 6 M6 -14L10 3 M18 -11L21 1" stroke="#17384680" stroke-width="5"/></g><text fill="white" x="12" y="107" font-size="13" font-weight="700">${f.name} · ${Math.round(p.energy * 100)}% energy</text></svg>`;
}
function standings(id: string, players: Player[]) {
  const box = $(id);
  box.replaceChildren();
  for (const p of players) {
    const row = document.createElement("div");
    row.style.color = colors[g!.players.indexOf(p)];
    row.textContent =
      p.name +
      " · " +
      (g?.phase === "lobby"
        ? !p.connected
          ? "Offline"
          : p.ready
            ? "Ready"
            : "Setting up"
        : bag(p).toFixed(2) +
          " kg · " +
          p.landed +
          " caught" +
          (!p.connected ? " · Line held" : ""));
    if (p.stage === "fight") {
      const m = document.createElement("meter");
      m.value = p.tension;
      m.classList.toggle("danger", p.tension > 0.88 || p.tension < 0.07);
      m.low = 0.12;
      m.high = 0.78;
      m.optimum = 0.45;
      row.append(m);
    }
    box.append(row);
  }
}
net.onState = (r) => {
  const s: Lake = (g = r.state);
  if (scene) scene.lake = s;
  me = s.players.find((p) => p.id === mine);
  hide("pause", s.phase !== "play" || (!host && !mine));
  text("pause", s.paused ? "Resume" : "Pause");
  if (me) {
    if (me.landed > lastCatch) {
      lastCatch = me.landed;
      for (const [k, v] of Object.entries(me.book.best))
        if ((book.best[k]?.kg || 0) < v.kg) book.best[k] = v;
      book.count = Math.max(book.count + 1, me.book.count);
      localStorage.setItem("sportle-fish", JSON.stringify(book));
    }
    if (s.phase === "lobby" && me.book.count > book.count) {
      book = me.book;
      gear();
      if (s.mode === 2) $<HTMLSelectElement>("bait").value = "1";
    }
    if (prev !== me.stage) {
      if (phone && ["bite", "nibble", "photo"].includes(me.stage))
        navigator.vibrate?.(me.stage === "bite" ? 160 : 40);
      prev = me.stage;
      held = -1;
    }
  }
  const sorted = [...s.players].sort((a, b) => bag(b) - bag(a));
  if (s.phase === "over") {
    hide("photo", phone || !s.players.some((p) => p.stage === "photo"));
    panel("end");
    hide("hud");
    text("winner", s.winner + (s.winner.includes(" & ") ? " tie!" : " wins!"));
    standings("final", sorted);
    return;
  }
  if (phone && me) {
    hide("gearPanel", s.daily);
    if (s.mode === 2 && !trained)
      text(
        "gearHint",
        "For the giant, choose Spinner and twitch during the wait.",
      );
    if (s.daily) text("gearHint", "Daily uses a Medium rod and Worm.");
    panel(!trained ? "train" : "pad");
    const stage = me.stage,
      fighting = stage === "fight";
    text(
      "state",
      s.paused
        ? "PAUSED"
        : s.phase === "lobby"
          ? "Ready · wait for TV"
          : stage.toUpperCase(),
    );
    text(
      "call",
      me.message ||
        (stage === "drill"
          ? "Tap four beats"
          : s.phase === "lobby"
            ? "Rod ready"
            : "Hold, flick & release"),
    );
    $("pad").classList.toggle("pulse", ["nibble", "bite"].includes(stage));
    text(
      "meters",
      me.line.toFixed(1) + " m · " + Math.round(me.tension * 100) + "% tension",
    );
    $<HTMLMeterElement>("stress").value = me.tension;
    $("stress").classList.toggle(
      "danger",
      me.tension > 0.88 || me.tension < 0.07,
    );
    hide("action", fighting);
    hide("crank", !fighting);
    hide("retrieve", !["nibble", "wait"].includes(stage));
    text(
      "action",
      stage === "idle"
        ? "CAST"
        : stage === "drill"
          ? "DRILL"
          : stage === "wait"
            ? "TWITCH"
            : stage === "nibble"
              ? "Wait…"
              : "HOOK",
    );
    $("handle").style.transform = "rotate(" + (reader.turn + spin) + "deg)";
    return;
  }
  if (s.phase === "lobby") {
    panel("lobby");
    text(
      "summary",
      spots[s.spot] + " · " + modes[s.mode] + " · " + s.bots + " bots",
    );
    if (mine === "keyboard" && !s.daily && !$("kit").children.length)
      $("kit").append($("rod").parentElement!, $("bait").parentElement!);

    standings("roster", s.players);
    $<HTMLButtonElement>("start").disabled =
      !s.players.length || s.players.some((p) => !p.ready || !p.connected);
    hide(
      "keyboard",
      !host ||
        !!mine ||
        s.players.length >= (s.daily || s.mode === 3 ? 1 : 4 - s.bots),
    );
    return;
  }
  panel("");
  hide("hud", false);
  standings("board", sorted);
  const title = document.createElement("small");
  title.textContent =
    spots[s.spot] +
    " · " +
    times[s.time] +
    " · " +
    (s.mode === 1
      ? Math.ceil(s.seconds - s.elapsed) + "s · Best 3"
      : modes[s.mode]);
  $("board").prepend(title);
  const hooked = s.players.filter((p) =>
    ["nibble", "fight", "bite"].includes(p.stage),
  );
  $("sub").innerHTML = hooked
    .sort((a, b) => Number(b.stage === "fight") - Number(a.stage === "fight"))
    .slice(0, 2)
    .map(inset)
    .join("");
  const photo = s.players.find((p) => p.stage === "photo");
  hide("photo", !photo);
  const messages = s.players
    .filter((p) => p.message && p.stage !== "wait")
    .map(
      (p) =>
        p.name +
        " · " +
        (p.stage === "fight" && p.kg >= 4 ? "BIG FISH! " : "") +
        p.message,
    );
  text(
    "news",
    s.paused
      ? "Paused"
      : messages.join("  /  ") ||
          (s.mode === 3
            ? [
                "Catch one · ↑ on BITE, reel in bursts and lean against runs",
                "Land a fish left by the pads",
                "Land three fish",
              ][s.players[0].ladder]
            : s.mode === 2
              ? "Hunt " +
                fish.find((f) => f.rare && f.spots.includes(s.spot))?.name +
                " · use a spinner and twitch"
              : s.spot === 3
                ? "Tap four beats, cast, then twitch"
                : "Hold to cast · lift only on BITE!"),
  );
};
net.onGone = error;
net.onStatus = (status) => text("signal", status === "Connected" ? "" : status);
window.addEventListener("blur", () => {
  held = -1;
  thumb = lean = 0;
  dip = false;
  reader.capture.cancel();
});
press("pause", () => net.api(g?.paused ? "resume" : "pause", {}));
press("refresh", async () => pair((await net.api("pair", {})).pair));
press("keyboard", async () => {
  await net.api("fishing/keyboard", {});
  mine = "keyboard";
  ready = true;
  send();
});
press("start", () => net.api("start", {}));
press("reconnect", () => {
  net.kick();
  void net.clock().catch(error);
  send();
});
function hold() {
  if (held >= 0 || g?.paused || g?.phase !== "play") return;
  if (me?.stage === "drill") return go("drill");
  if (me?.stage === "wait" && phone) return go("twitch");
  if (phone && ["nibble", "bite"].includes(me?.stage || "")) return go("hook");
  held = performance.now();
  if (motion && me?.stage === "idle") reader.start(held);
}
const power = () => clamp((performance.now() - held) / 1150);
function release() {
  if (held < 0) return;
  if (me?.stage === "idle") {
    const a = motion
      ? reader.release(performance.now())
      : {
          power: power(),
          aim: lean,
          lag: power() < 0.25 ? -1 : power() > 0.95 ? 220 : 60,
        };
    if (a) go("cast", a.power, a.aim, a.lag);
    else error("Try a short forward flick.");
  }
  held = -1;
}
function bind(id: string, down: () => void, up: () => void) {
  const el = $(id);
  el.onpointerdown = (e) => {
    el.setPointerCapture(e.pointerId);
    down();
  };
  el.onpointerup = up;
  el.onpointercancel = () => {
    held = -1;
    lean = 0;
    dip = false;
    reader.capture.cancel();
  };
}
bind("action", hold, release);
bind(
  "left",
  () => (lean = -1),
  () => (lean = 0),
);
bind(
  "right",
  () => (lean = 1),
  () => (lean = 0),
);
bind(
  "dip",
  () => (dip = true),
  () => (dip = false),
);
press("retrieve", () => go("retrieve"));
press("recenter", () => reader.filter.calibrate());
let angle = 0;
const crank = $("crank");
const direction = (e: PointerEvent) => {
  const b = crank.getBoundingClientRect();
  return Math.atan2(
    e.clientY - b.top - b.height / 2,
    e.clientX - b.left - b.width / 2,
  );
};
crank.onpointerdown = (e) => {
  angle = direction(e);
  crank.setPointerCapture(e.pointerId);
};
crank.onpointermove = (e) => {
  if (!crank.hasPointerCapture(e.pointerId)) return;
  const a = direction(e),
    da = Math.atan2(Math.sin(a - angle), Math.cos(a - angle));
  angle = a;
  spin += da * 57.3;
  thumb = clamp(thumb + Math.abs(da) * 0.9);
};
setInterval(() => {
  if (mine) send();
  thumb *= 0.74;
  hide("power", held < 0 || me?.stage !== "idle");
  if (held >= 0) $<HTMLProgressElement>("power").value = power();
}, 45);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    held = -1;
    lean = thumb = 0;
    dip = false;
    if (mine) void net.api("background", {}).catch(() => {});
  } else if (net.room) {
    net.kick();
    void net.clock().catch(error);
  }
});
if (phone) {
  hide("water");
  for (const id of ["music", "sound", "mix"]) hide(id);
  panel("pair");
  $<HTMLInputElement>("room").value = params.get("room") || "";
  press("joinRod", async () => {
    net.room = val("room").trim().toUpperCase();
    const credential = localStorage.getItem("rod-" + net.room) || undefined;
    connect(
      await net.api("join", {
        name: val("name") || "Angler",
        credential,
        pair:
          new URLSearchParams(location.hash.slice(1)).get("pair") || undefined,
      }),
    );
  });
  function usable(msg: string) {
    text("guide", msg);
    $<HTMLButtonElement>("ready").disabled = false;
  }
  press("touch", () => {
    motion = false;
    usable(
      "Hold CAST to charge. Tap Hook on BITE. Spin the dial and steer with arrows.",
    );
  });
  press("enable", async () => {
    const sensors = [
      window.DeviceMotionEvent,
      window.DeviceOrientationEvent,
    ] as any[];
    if (sensors.some((x) => !x) || !isSecureContext)
      throw Error("Motion needs HTTPS and phone sensors. Use touch controls.");
    const results = await Promise.all(
      sensors.map((x) => x.requestPermission?.() ?? "granted"),
    );
    if (results.some((r) => r !== "granted"))
      throw Error(
        "Permission denied. Allow motion in settings or use touch controls.",
      );
    motion = true;
    hide("enable");
    hide("center", false);
    window.ondeviceorientation = (e) =>
      reader.filter.orientation(
        e.alpha || 0,
        e.beta || 0,
        e.gamma || 0,
        screen.orientation?.angle || 0,
        performance.now(),
      );
    window.ondevicemotion = (e) => {
      if (!e.rotationRate || e.rotationRate.beta == null) return;
      lastMotion = performance.now();
      const k = reader.sample(
        lastMotion,
        e.rotationRate.beta,
        e.rotationRate.gamma || 0,
        e.rotationRate.alpha || 0,
      );
      if (
        motion &&
        trained &&
        k &&
        me &&
        ["wait", "nibble", "bite"].includes(me.stage)
      )
        go(k);
    };
    setTimeout(() => {
      if (!lastMotion)
        text("guide", "No gyroscope readings. Use touch controls.");
    }, 1600);
  });
  press("center", () => {
    if (!lastMotion)
      throw Error("Waiting for gyroscope. Try touch controls if unavailable.");
    reader.filter.calibrate();
    hide("practice", false);
    const range = Number(localStorage.getItem("rodRange"));
    if (range) {
      reader.range = range;
      usable("✓ Saved on this phone · Ready or practice again");
    } else
      text(
        "guide",
        "One gentle practice cast. Hold the button, move back, flick forward and release.",
      );
  });
  bind(
    "practice",
    () => reader.start(performance.now()),
    () => {
      if (!reader.release(performance.now()))
        return error("No flick detected. Try again.");
      reader.range = clamp(reader.peak * 1.25, 120, 700);
      localStorage.setItem("rodRange", String(reader.range));
      usable("✓ Saved on this phone");
    },
  );
  press("ready", () => {
    trained = ready = true;
    send();
  });
} else {
  panel("setup");
  scene = new FishScene($("water"));
  mountSound({
    scene,
    musicBtn: $("music"),
    soundBtn: $("sound"),
    openBtn: $("mix"),
    sfxNote: "water, reel and catch chimes",
  });
  fill("mode", modes);
  fill("spot", spots);
  fill("time", times, 2);
  fill("bots", ["None", "1", "2", "3"]);
  fill("level", ["Easy", "Normal", "Expert"], 1);
  function options() {
    const ladder = n("mode") === 3;
    for (const key of ["spot", "bots"]) {
      const select = $<HTMLSelectElement>(key);
      select.disabled = ladder;
      if (ladder) select.value = "0";
    }
    hide("timer", n("mode") !== 1);
    hide("skill", !n("bots"));
    scene!.spot = n("spot");
    scene!.hour = n("time");
  }
  for (const k of ["mode", "bots", "spot", "time"]) $(k).onchange = options;
  options();
  press("create", async () => {
    host = true;
    const data = Object.fromEntries(
      ["mode", "spot", "time", "bots", "level", "minutes"].map((k) => [
        k,
        n(k),
      ]),
    );
    if (data.mode === 3) Object.assign(data, { spot: 0, bots: 0 });
    net.room = "";
    connect(await net.api("create", { game: "fishing", ...data }));
  });
  press("watch", async () => {
    net.room = val("other").trim().toUpperCase();
    host = false;
    connect(await net.api("join", { role: "display" }));
  });
  window.onkeydown = (e) => {
    if (mine !== "keyboard" || g?.phase !== "play") return;
    if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
    if (e.repeat) return;
    switch (e.code) {
      case "Space":
        hold();
        break;
      case "ArrowUp":
        go("hook");
        break;
      case "ArrowDown":
        dip = true;
        break;
      case "ArrowLeft":
        lean = -1;
        break;
      case "ArrowRight":
        lean = 1;
        break;
      case "KeyT":
        go("twitch");
        break;
      case "KeyR":
        go("retrieve");
    }
  };
  window.onkeyup = (e) => {
    if (e.code === "Space") release();
    if (["ArrowLeft", "ArrowRight"].includes(e.code)) lean = 0;
    if (e.code === "ArrowDown") dip = false;
  };
  press("photo", () => {
    const p = g?.players.find((p) => p.stage === "photo");
    if (!p) return;
    const c = document.createElement("canvas");
    c.width = 1000;
    c.height = 620;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#10394c";
    ctx.fillRect(0, 0, 1000, 620);
    ctx.fillStyle = fish[p.kind].color;
    ctx.beginPath();
    ctx.ellipse(510, 280, 235, 105, 0, 0, Math.PI * 2);
    ctx.moveTo(325, 280);
    ctx.lineTo(172, 165);
    ctx.lineTo(172, 395);
    ctx.fill();
    ctx.fillStyle = "#102541";
    ctx.beginPath();
    ctx.arc(635, 255, 19, 0, 7);
    ctx.fill();
    ctx.fillStyle = "white";
    ctx.font = "bold 38px system-ui";
    ctx.fillText("SPORTLE    /    " + spots[g!.spot], 50, 70);
    ctx.fillText(fish[p.kind].name + "   ·   " + p.kg + " kg", 50, 493);
    ctx.font = "28px system-ui";
    ctx.fillText("Caught and released by " + p.name, 50, 548);
    const a = document.createElement("a");
    a.href = c.toDataURL();
    a.download = "sportle-catch.png";
    a.click();
  });
}

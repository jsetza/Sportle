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
/** Underwater view cards: a frame and caption round a window the scene draws a live 3D view into. */
function insets(list: Player[]) {
  const box = $("sub");
  const keep = new Set(list.map((p) => p.id));
  for (const el of Array.from(box.children) as HTMLElement[])
    if (!keep.has(el.dataset.id || "")) el.remove();
  list.forEach((p, i) => {
    let card = Array.from(box.children).find(
      (el) => (el as HTMLElement).dataset.id === p.id,
    ) as HTMLElement | undefined;
    if (!card) {
      card = document.createElement("div");
      card.className = "uw";
      card.dataset.id = p.id;
      card.innerHTML =
        '<div class="uw-win"></div><div class="uw-cap"><b></b><span></span><i><em></em></i></div>';
      box.append(card);
    }
    if (box.children[i] !== card) box.insertBefore(card, box.children[i]);
    const f = fish[p.kind],
      fighting = p.stage === "fight";
    card.style.setProperty("--c", colors[g!.players.indexOf(p)] || "#fff");
    card.classList.toggle("fight", fighting);
    card.classList.toggle("rare", !!f?.rare);
    text0(
      card.querySelector("b")!,
      p.name +
        " · " +
        (fighting ? (f?.name ?? "Fish") : p.stage === "bite" ? "BITE!" : "Something’s curious…"),
    );
    text0(
      card.querySelector("span")!,
      fighting
        ? Math.round(p.energy * 100) + "% energy"
        : f?.rare
          ? "★ rare shadow"
          : "",
    );
    card.querySelector("em")!.style.width =
      Math.round((fighting ? p.energy : 1) * 100) + "%";
  });
}
function text0(el: Element, s: string) {
  if (el.textContent !== s) el.textContent = s;
}
function standings(id: string, players: Player[]) {
  const box = $(id);
  box.replaceChildren();
  players.forEach((p, rank) => {
    const row = document.createElement("div"),
      lobby = g?.phase === "lobby";
    row.className = "st";
    row.style.setProperty("--c", colors[g!.players.indexOf(p)]);
    const who = document.createElement("b"),
      what = document.createElement("span");
    who.textContent = (lobby ? "" : rank + 1 + ". ") + p.name;
    what.textContent = lobby
      ? !p.connected
        ? "Offline"
        : p.ready
          ? "Ready"
          : "Setting up"
      : bag(p).toFixed(2) +
        " kg · " +
        p.landed +
        " caught" +
        (!p.connected ? " · Line held" : "");
    row.append(who, what);
    if (p.stage === "fight") {
      const bar = document.createElement("i"),
        fill = document.createElement("em");
      bar.className = "tbar";
      bar.classList.toggle("danger", p.tension > 0.88 || p.tension < 0.07);
      fill.style.width = Math.round(p.tension * 100) + "%";
      bar.append(fill);
      row.append(bar);
    }
    box.append(row);
  });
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
    if (!phone) catchCard(undefined);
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
    document.body.dataset.stage = s.paused ? "paused" : stage;
    $("pad").style.setProperty("--t", String(me.tension));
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
  insets(
    hooked
      .filter((p) => p.kind >= 0)
      .sort((a, b) => Number(b.stage === "fight") - Number(a.stage === "fight"))
      .slice(0, 2),
  );
  const photo = s.players.find((p) => p.stage === "photo");
  hide("photo", !photo);
  catchCard(photo);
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
  callout(messages.length ? $("news").textContent || "" : "");
};
/** Colour the callout by what happened, and pop it each time the message changes. */
let lastCall = "",
  lastPop = 0;
function callout(msg: string) {
  const el = $("news");
  const kind = /SNAP|got away|lost|spooked/i.test(msg)
    ? "bad"
    : /LANDED|PB|RARE|caught/i.test(msg)
      ? "gold"
      : /BITE|HOOK/i.test(msg)
        ? "hot"
        : /RUN|lean|jump|dip/i.test(msg)
          ? "fight"
          : msg
            ? "info"
            : "tip";
  // Pop only when the kind of news changes (not on every small text update).
  if (msg && kind !== lastCall && performance.now() - lastPop > 900) {
    lastPop = performance.now();
    el.classList.remove("pop");
    void el.offsetWidth;
    el.classList.add("pop");
  }
  el.dataset.kind = kind;
  lastCall = msg ? kind : "";
}
/** The TV's catch card while a fish is shown off for the photo. */
let shownCatch = "";
function catchCard(p: Player | undefined) {
  const el = $("catch");
  if (!p || p.kind < 0) {
    el.hidden = true;
    shownCatch = "";
    return;
  }
  const f = fish[p.kind],
    key = p.id + ":" + p.landed;
  if (key === shownCatch) return;
  shownCatch = key;
  el.style.setProperty("--fc", f.color);
  el.style.setProperty("--c", colors[g!.players.indexOf(p)] || "#fff");
  el.classList.toggle("rare", f.rare);
  text("catchWho", p.name + " landed");
  text("catchName", f.name);
  text("catchKg", p.kg.toFixed(2) + " kg");
  const pb = /PB|best/i.test(p.message);
  text(
    "catchTags",
    [f.rare ? "★ RARE CATCH" : "", pb ? "NEW PB" : "", "Released home ↩"]
      .filter(Boolean)
      .join("   ·   "),
  );
  el.hidden = false;
  el.classList.remove("pop");
  void el.offsetWidth;
  el.classList.add("pop");
}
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
  scene.windows = () =>
    Array.from(document.querySelectorAll<HTMLElement>("#hud:not([hidden]) #sub .uw")).map(
      (el) => ({
        id: el.dataset.id || "",
        rect: el.querySelector(".uw-win")!.getBoundingClientRect(),
      }),
    );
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
    if (!p || !scene) return;
    // The 3D catch moment, grabbed right after a frame is drawn, framed as a card.
    scene.capture = (shot) => {
      const c = document.createElement("canvas");
      c.width = 1080;
      c.height = 1350;
      const ctx = c.getContext("2d")!;
      const grd = ctx.createLinearGradient(0, 0, 0, 1350);
      grd.addColorStop(0, "#0b3a4c");
      grd.addColorStop(1, "#04121f");
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, 1080, 1350);
      // Crop the middle of the TV frame to a 4:3.5 picture.
      const sw = shot.width,
        sh = shot.height,
        cw = Math.min(sw, sh * 1.15),
        ch = cw / 1.15;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(60, 150, 960, 835, 36);
      ctx.clip();
      ctx.drawImage(shot, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 60, 150, 960, 835);
      ctx.restore();
      ctx.strokeStyle = fish[p.kind].color;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.roundRect(60, 150, 960, 835, 36);
      ctx.stroke();
      ctx.fillStyle = "#73edcf";
      ctx.font = "800 40px system-ui";
      ctx.fillText("SPORTLE  /  FISHING  ·  " + spots[g!.spot].toUpperCase(), 60, 100);
      ctx.fillStyle = "white";
      ctx.font = "900 92px system-ui";
      ctx.fillText(fish[p.kind].name, 60, 1110);
      ctx.fillStyle = fish[p.kind].color;
      ctx.font = "900 64px system-ui";
      ctx.fillText(p.kg.toFixed(2) + " kg" + (fish[p.kind].rare ? "   ★ RARE" : ""), 60, 1190);
      ctx.fillStyle = "#cae2e8";
      ctx.font = "500 40px system-ui";
      ctx.fillText("Caught and released by " + p.name, 60, 1265);
      const a = document.createElement("a");
      a.href = c.toDataURL("image/png");
      a.download = "sportle-catch.png";
      a.click();
    };
  });
}

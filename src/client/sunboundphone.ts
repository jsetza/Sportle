/**
 * SUNBOUND on the phone: the katana. Safety, permission, neutral hold, a short motion test, then
 * controls laid out to be used without looking. Everything it sends is checked by the server.
 */
import { BUTTONS, DIR_LABEL, DODGE, clamp, type Button, type Slash, type SunPhone, POSES, POSE_LIST } from "../shared/sunbound.ts";
import { GEAR, isGun, meant } from "../shared/sunboundarms.ts";
import { BladeReader, cleanOptions, type BladeEvent, type BladeOptions } from "../shared/sunboundblade.ts";
import { Connection } from "./net.ts";
import { Line } from "./sunboundline.ts";
import { Screen } from "./sunboundscreen.ts";
import { Unpack } from "../shared/sunbounddelta.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const text = (id: string, s: string) => {
  const e = $(id);
  if (e.textContent !== s) e.textContent = s;
};
const keep = (k: string, v?: string) => {
  try {
    if (v === undefined) return localStorage.getItem(k);
    localStorage.setItem(k, v);
  } catch {
    /* private mode */
  }
  return null;
};
const PANELS = ["pJoin", "pSafety", "pSensors", "pNeutral", "pTest", "pPlay", "pPause"] as const;
type Panel = (typeof PANELS)[number];
type Prefs = BladeOptions & { look: number; buzz: number; click: boolean; ease: boolean; arrows: boolean; dodgeAt: string; dodgeSize: number };

export function phonePage() {
  document.title = "Mourning Star · SUNBOUND";
  $("phone").hidden = false;
  const net = new Connection(),
    line = new Line(net);
  net.ask = "&delta=1";
  net.reader = () => {
    const u = new Unpack();
    return (m) => u.take(m);
  };
  line.onClear = () => send();
  let panel: Panel = "pJoin",
    s: SunPhone | null = null,
    linked = false;
  let stored: Record<string, unknown> = {};
  try {
    stored = JSON.parse(keep("sunbound-blade") || "{}");
  } catch {
    /* unreadable: defaults */
  }
  const prefs: Prefs = { ...cleanOptions(stored), ease: stored.ease !== false, arrows: stored.arrows === true, look: typeof stored.look === "number" ? clamp(stored.look, 0.4, 2.5) : 1, buzz: typeof stored.buzz === "number" ? clamp(stored.buzz, 0, 1.5) : stored.haptic === false ? 0 : 1, click: stored.click !== false, dodgeAt: ["bar", "left", "right"].includes(stored.dodgeAt as string) ? (stored.dodgeAt as string) : "bar", dodgeSize: typeof stored.dodgeSize === "number" ? clamp(stored.dodgeSize, 64, 190) : 92 };
  const reader = new BladeReader(prefs);
  const savePrefs = () => keep("sunbound-blade", JSON.stringify(prefs));
  let errorTimer = 0;
  const fail = (e: unknown) => {
    text("error", e instanceof Error ? e.message : String(e));
    clearTimeout(errorTimer);
    errorTimer = window.setTimeout(() => text("error", ""), 6000);
  };
  const click = (id: string, f: () => unknown) =>
    ($(id).onclick = async () => {
      sound();
      try {
        await f();
      } catch (e) {
        fail(e);
      }
    });
  function show(p: Panel) {
    panel = p;
    for (const id of PANELS) $(id).hidden = id !== p;
    $("phone").scrollTop = 0;
  }

  // ——— feedback ———
  let ctx: AudioContext | null = null;
  function sound() {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (C) ctx ??= new C();
    if (ctx?.state === "suspended") void ctx.resume();
  }
  function tick(f: number, t: number, g: number) {
    if (!prefs.click || ctx?.state !== "running") return;
    const o = ctx.createOscillator(),
      a = ctx.createGain(),
      n = ctx.currentTime;
    o.type = "triangle";
    o.frequency.setValueAtTime(f, n);
    o.frequency.exponentialRampToValueAtTime(f * 0.5, n + t);
    a.gain.setValueAtTime(g, n);
    a.gain.exponentialRampToValueAtTime(0.0001, n + t);
    o.connect(a).connect(ctx.destination);
    o.start(n);
    o.stop(n + t + 0.02);
  }
  const canBuzz = typeof navigator.vibrate === "function";
  const buzz = (p: number | number[]) => {
    // Phones only know on and off: a longer pulse is a stronger one. The gaps stay as they are.
    if (canBuzz && prefs.buzz > 0) navigator.vibrate(Array.isArray(p) ? p.map((n, i) => (i % 2 ? n : Math.round(n * prefs.buzz))) : Math.round(p * prefs.buzz));
  };
  function flash(bad = false) {
    const e = $("pFlash");
    e.className = "";
    void e.offsetWidth;
    e.className = bad ? "bad on" : "on";
  }
  const FEEL: Record<string, [number | number[], number, number]> = {
    // Told apart in the hand: a pulse that climbs for a blow to dodge, two small taps for a no, one long soft one for a dodge at the last moment.
    warn2: [[30, 40, 45], 330, 0.16], warn: [14, 520, 0.05], refuse: [[6, 45, 6], 160, 0.08], evade: [[10, 25, 55], 1480, 0.2],
    hit: [18, 320, 0.05], block: [[12, 20, 12], 900, 0.05], guard: [35, 620, 0.09], parry: [[8, 18, 70], 1240, 0.2], clash: [[8, 18, 70], 1240, 0.2], hurt: [[70, 30, 90], 110, 0.25],
    break: [[20, 30, 120], 180, 0.3], impact: [60, 90, 0.2], cut: [[14, 20, 40], 520, 0.15], anchor: [[30, 40, 60], 240, 0.2], drum: [80, 80, 0.2], gate: [14, 880, 0.06], draw: [[10, 30, 20], 1500, 0.12],
    fire: [[14, 10, 26], 210, 0.12], empty: [10, 700, 0.05], load: [[12, 30, 20], 500, 0.08], throw: [16, 400, 0.06], swap: [[10, 20, 10], 760, 0.06], sip: [12, 260, 0.05], struck: [12, 1300, 0.05],
    alarm: [[90, 60, 90], 300, 0.25], banner: [[20, 40, 90], 200, 0.2], swear: [[30, 40, 120], 1100, 0.2], lesson: [[14, 30, 14], 990, 0.12],
  };

  // ——— joining ———
  let mine = "";
  const params = new URLSearchParams(location.search);
  $<HTMLInputElement>("pRoom").value = (params.get("room") || "").toUpperCase();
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
  click("pConnect", async () => {
    // "ABC123" is the host's sword; "ABC123-2" belongs to the friend in second place.
    const code = $<HTMLInputElement>("pRoom").value.trim().toUpperCase(),
      [, base, seat] = /^([A-Z0-9]+)(?:-(\d))?$/.exec(code) ?? [];
    if (!base) return fail("Enter the code shown on the display.");
    net.room = base;
    mine = "sunbound-phone-" + code;
    text("pConnect", "Connecting…");
    try {
      await sync();
      const hand = prefs.hand === -1 ? "left" : "right";
      const key = mine,
        pair = new URLSearchParams(location.hash.slice(1)).get("pair") || undefined,
        old = keep(key) || undefined;
      let r;
      try {
        if (!old) throw Error();
        r = await net.api("join", { credential: old, hand });
      } catch {
        r = await net.api("join", { pair, hand, seat });
      }
      net.credential = r.credential;
      keep(key, r.credential);
      seq = Math.max(seq, r.seq);
      reader.resume(r.slash);
      got(r.state);
      void net.stream();
      show("pSafety");
    } finally {
      text("pConnect", "Connect");
    }
  });
  net.onState = (a) => got(a.state);
  net.onStatus = (t) => {
    linked = t === "Connected";
    link();
  };
  net.onGone = () => {
    keep(mine, "");
    net.credential = "";
    show("pJoin");
    fail("That game has ended. Scan the new code on the display.");
  };

  // ——— sensors ———
  let sensing = false,
    readAt = 0,
    armed = false,
    wake: { release(): Promise<void> } | null = null;
  async function stayAwake() {
    const n = navigator as unknown as { wakeLock?: { request(k: string): Promise<{ release(): Promise<void> }> } };
    wake = (await n.wakeLock?.request("screen").catch(() => null)) ?? wake;
  }
  click("pSafe", () => {
    if (sensing) show("pNeutral");
    else {
      const why = !isSecureContext ? "This page isn’t on HTTPS, so the phone won’t share motion with it. You can still play with the buttons." : !window.DeviceOrientationEvent ? "This phone or browser has no motion sensors to share. You can still play with the buttons." : "";
      if (why) text("pSensorText", why);
      $("pAllow").hidden = !!why;
      show("pSensors");
    }
  });
  const touchOnly = () => {
    void stayAwake();
    begin();
  };
  click("pTouchOnly", touchOnly);
  click("pTouchOnly2", touchOnly);
  $("pAllow").onclick = async () => {
    sound();
    try {
      // iOS shows its question only when asked straight from a tap, so ask before anything else.
      const ask = [window.DeviceOrientationEvent, window.DeviceMotionEvent].map((o) => (o as unknown as { requestPermission?: () => Promise<string> })?.requestPermission?.() ?? Promise.resolve("granted"));
      const got = await Promise.all(ask);
      if (got.some((g) => g !== "granted")) {
        text("pSensorText", "Motion was refused. On iPhone, close this tab and open the page again to be asked again; on Android, allow Motion sensors in the site settings.");
        return;
      }
      listen();
      void stayAwake();
      text("pSensorText", "Waiting for the first reading…");
      const t0 = performance.now();
      while (!readAt && performance.now() - t0 < 2500) await new Promise((r) => setTimeout(r, 60));
      if (!readAt) {
        text("pSensorText", "No motion readings came. Check that motion sensors are allowed for this site, then try again.");
        return;
      }
      show("pNeutral");
    } catch (e) {
      fail(e);
    }
  };
  function listen() {
    if (sensing) return;
    sensing = true;
    addEventListener("deviceorientation", (e) => {
      if (e.beta === null || e.gamma === null) return;
      readAt = performance.now();
      const hit = reader.orientation(e.alpha ?? 0, e.beta, e.gamma, e.timeStamp || readAt);
      if (hit) struck(hit);
      // Straight away: waiting for a timer would only make the reading older.
      else send();
    });
    addEventListener("devicemotion", (e) => {
      const v = (a: DeviceMotionEventAcceleration | null): [number, number, number] | null => (a && a.x !== null && a.y !== null && a.z !== null ? [a.x, a.y, a.z] : null);
      const hit = reader.motion(v(e.acceleration), v(e.accelerationIncludingGravity), e.timeStamp || performance.now());
      if (hit) struck(hit);
    });
  }
  // ——— neutral hold and test ———
  let testing: Record<string, boolean> = {};
  click("pHold", async () => {
    text("pNeutralText", "Hold it there…");
    const t0 = performance.now();
    // Wait for the tap's own shake to pass, then for a moment of stillness.
    await new Promise((r) => setTimeout(r, 450));
    const why = performance.now() - readAt > 1000 ? "The motion readings stopped. Lock and unlock the phone, then try again." : reader.calibrate();
    void t0;
    if (why) {
      text("pNeutralText", why);
      flash(true);
      return;
    }
    text("pNeutralText", "");
    buzz(30);
    tick(900, 0.15, 0.2);
    testing = {};
    testState();
    text("pTestText", "Cut in any direction with your wrist. Watch the blade on the display follow you.");
    text("pTestRead", "");
    show("pTest");
  });
  function testState() {
    document.querySelectorAll<HTMLElement>("#pTestList li").forEach((l) => l.classList.toggle("done", !!testing[l.dataset.t!]));
    const n = Object.keys(testing).length;
    if (n >= 3) text("pTestText", "The blade knows your hand.");
    text("pTestDone", n >= 3 ? "Begin" : "Begin anyway");
  }
  click("pTestRedo", () => show("pNeutral"));
  click("pTestDone", begin);
  click("pRedo", () => {
    if (!sensing) return show("pSensors");
    armed = false;
    show("pNeutral");
  });
  const layCuts = () => ($("pTouchCuts").hidden = reader.calibrated && !prefs.arrows);
  function begin() {
    armed = true;
    layCuts();
    show("pPlay");
    if (s?.paused) void net.api("resume", {}).catch(() => {});
    link();
    send(true);
  }
  // ——— attacks ———
  let slash: (Slash & { auto?: boolean }) | null = null,
    slashUntil = 0,
    cutAt = -1e9;
  function struck(e: BladeEvent) {
    const mine = Math.round(e.speed * 10) / 10;
    if (panel === "pTest") {
      testing.slash = true;
      if (e.dir.startsWith("down")) testing.down = true;
      if (e.dir.endsWith("left") || e.dir.endsWith("right")) testing.side = true;
      text("pTestRead", DIR_LABEL[e.dir] + (e.k === "slash" ? ", tip " + mine + " rad/s" : ""));
      testState();
      buzz(16);
      tick(600, 0.08, 0.12);
      return;
    }
    // With a gun up the phone points. Only a cut that is clearly meant brings the sword back.
    if (panel !== "pPlay" || !meant(s?.arm ?? "blade", trigger, e.p)) return;
    text("pRead", DIR_LABEL[e.dir]);
    strike({ id: e.id, dx: e.dx, dy: e.dy, p: e.p, k: e.k });
  }
  function strike(a: Slash & { auto?: boolean }) {
    slash = a;
    cutAt = performance.now();
    slashUntil = performance.now() + 260;
    send(true);
  }

  // ——— sending ———
  let seq = 0,
    lastT = 0,
    sentAt = 0;
  const btn = BUTTONS.map(() => 0);
  const look: [number, number] = [0, 0];
  let mv: [number, number] = [0, 0],
    sprint = false,
    guard = false,
    trigger = false,
    aiming = false,
    lob = false,
    /** Walk to the next step by itself, until the stick says otherwise. */
    going = false;
  /** A pose asked for, repeated for a moment in case a message is lost: when, and which. */
  let poseAsk: [number, number] = [0, 0],
    poseUntil = 0;
  const poses = $("pPoseList");
  const showPoses = (on: boolean) => {
    poses.hidden = !on;
    if (on) more(false);
    $("pPoses").setAttribute("aria-expanded", String(on));
  };
  POSE_LIST.forEach((k, i) => {
    const b = document.createElement("button");
    b.textContent = POSES[k].name;
    b.onclick = () => {
      poseAsk = [Math.max(poseAsk[0] + 1, Math.round(Date.now() + net.offset)), i];
      poseUntil = performance.now() + 500;
      showPoses(false);
      send(true);
    };
    poses.append(b);
  });
  const shut = document.createElement("button");
  shut.textContent = "Close";
  shut.onclick = () => showPoses(false);
  poses.append(shut);
  $("pPoses").onclick = () => showPoses(poses.hidden);
  const r4 = (n: number) => Math.round(n * 1e4) / 1e4;
  function send(now = false) {
    if (!net.credential || !linked && !now) return;
    const t = performance.now();
    const fresh = reader.calibrated && t - readAt < 1500;
    // Moving: as fast as the readings come. Resting on a menu: a slow heartbeat.
    const quick = panel === "pPlay" || panel === "pTest" || panel === "pNeutral";
    if (!now && t - sentAt < (quick ? 7 : 400)) return;
    lastT = Math.max(lastT + 1, Math.round(Date.now() + net.offset));
    sentAt = t;
    // How long a message takes to get there and back is shown here and on the display.
    const l = Math.hypot(...reader.q);
    line.send(
      {
        seq: ++seq, t: lastT, mv: mv.map(r4), look: look.map(r4), btn, sprint, guard: guard || aiming, hold: trigger, lob, ease: prefs.ease, go: going,
        // Without motion a sword held still is one that nobody is doing anything with.
        still: fresh ? reader.still : !reader.calibrated && !guard && !trigger && !mv[0] && !mv[1] && t - cutAt > 700, ready: armed && panel === "pPlay",
        ...(fresh ? { q: reader.q.map((n) => r4(n / l)), off: reader.off.map((n) => r4(clamp(n, -0.29, 0.29))), lag: Math.ceil(line.ping), hz: Math.round(reader.hz), tip: r4(Math.min(reader.speed, 200)) } : {}),
        ...(t < poseUntil ? { pose: poseAsk } : {}),
        ...(slash && t < slashUntil ? { slash: { ...slash, dx: r4(slash.dx), dy: r4(slash.dy), p: r4(slash.p) } } : {}),
      },
      now,
    );
  }
  // Without fresh readings (buttons only, or the sensors asleep) a timer keeps the beat instead.
  setInterval(() => performance.now() - readAt > 45 && performance.now() - sentAt >= 14 && send(), 1000 / 60);

  // ——— controls ———
  // ——— the dodge button ———
  const dodge = $("pDodge"),
    gauge = dodge.querySelector("i")!,
    says = dodge.querySelector("span")!;
  let filling: Animation | null = null,
    downAt = -1e9,
    noUntil = 0;
  /** Empty, then full again when the next one is ready. */
  function fill(left: number) {
    filling?.cancel();
    filling = gauge.animate([{ transform: `scaleX(${clamp(1 - left / DODGE.cool, 0, 1)})` }, { transform: "scaleX(1)" }], { duration: Math.max(1, left * 1000) });
    filling.onfinish = () => (filling = null);
  }
  function layDodge() {
    const e = prefs.dodgeAt === "left" ? $("pLeft") : prefs.dodgeAt === "right" ? $("pRight") : $("pBig");
    if (dodge.parentElement !== e) prefs.dodgeAt === "bar" ? e.prepend(dodge) : e.append(dodge);
    $("phone").style.setProperty("--dodge", prefs.dodgeSize + "px");
  }
  layDodge();
  dodge.onpointerdown = (ev) => {
    ev.preventDefault();
    const now = performance.now();
    // One finger, one dodge: a screen that reports the same touch twice doesn't get two.
    if (now - downAt < 80) return;
    downAt = now;
    sound();
    press("dodge");
    dodge.classList.add("press");
    if (s && s.phase === "play" && s.wait <= 0 && s.breath && !filling && s.mode === "blade") fill(DODGE.cool);
  };
  for (const e of ["pointerup", "pointercancel"] as const) dodge.addEventListener(e, () => dodge.classList.remove("press"));
  function refused(why: string) {
    noUntil = performance.now() + 700;
    says.textContent = why === "breath" ? "Out of breath" : why === "hurt" ? "Stunned" : why === "air" ? "In the air" : "Not yet";
    dodge.classList.remove("no");
    void dodge.offsetWidth;
    dodge.classList.add("no");
    // It never went: show what is really left.
    if (s) s.wait > 0 ? fill(s.wait) : filling?.finish();
  }
  const press = (b: Button) => {
    btn[BUTTONS.indexOf(b)]++;
    buzz(8);
    send(true);
  };
  document.querySelectorAll<HTMLElement>("#pButtons [data-b]").forEach((e) => {
    if (e === dodge) return;
    e.onpointerdown = (ev) => {
      ev.preventDefault();
      sound();
      const b = e.dataset.b as Button;
      if (b === "recentre" && sensing) {
        const why = reader.calibrate();
        if (why) return text("pRead", why);
        text("pRead", "Blade matched");
      }
      press(b);
    };
  });
  const more = (on: boolean) => {
    $("pMoreList").hidden = !on;
    $("pMore").classList.toggle("on", on);
    $("pMore").setAttribute("aria-expanded", String(on));
  };
  $("pMore").onpointerdown = (e) => {
    e.preventDefault();
    buzz(8);
    more($("pMoreList").hidden);
  };
  const setSprint = (on: boolean) => {
    sprint = on;
    $("pSprint").classList.toggle("on", on);
    $("pSprint").setAttribute("aria-pressed", String(on));
  };
  $("pSprint").onpointerdown = (e) => {
    e.preventDefault();
    setSprint(!sprint);
    buzz(8);
  };
  const setGo = (on: boolean) => {
    if (on === going) return;
    going = on;
    $("pGo").classList.toggle("on", on);
    $("pGo").setAttribute("aria-pressed", String(on));
    send(true);
  };
  $("pGo").onpointerdown = (e) => {
    e.preventDefault();
    sound();
    buzz(8);
    setGo(!going);
  };
  const stick = $("pStick"),
    knob = stick.querySelector("b")!;
  let sid = -1,
    sx = 0,
    sy = 0,
    // Pushed on past its ring the stick runs, and eases back to a walk with the thumb.
    ran = false;
  stick.onpointerdown = (e) => {
    if (sid >= 0) return;
    sid = e.pointerId;
    stick.setPointerCapture(sid);
    // The stick centres wherever the thumb lands: no need to look for it.
    sx = e.clientX;
    sy = e.clientY;
    const r = stick.getBoundingClientRect();
    knob.style.left = e.clientX - r.left - 37 + "px";
    knob.style.top = e.clientY - r.top - 37 + "px";
  };
  stick.onpointermove = (e) => {
    if (e.pointerId !== sid) return;
    const R = 52,
      dx = (e.clientX - sx) / R,
      dy = (e.clientY - sy) / R,
      l = Math.hypot(dx, dy),
      k = l < 0.16 ? 0 : (Math.min(1, l) - 0.16) / 0.84 / l;
    mv = [dx * k, -dy * k];
    if (k) setGo(false);
    if (l > 1.42 && !sprint) (ran = true), setSprint(true), buzz(6);
    else if (l < 1.12 && ran) (ran = false), setSprint(false);
    knob.style.transform = `translate(${(dx / Math.max(1, l)) * R}px, ${(dy / Math.max(1, l)) * R}px)`;
  };
  stick.onlostpointercapture = () => {
    sid = -1;
    mv = [0, 0];
    knob.removeAttribute("style");
    ran = false;
    setSprint(false);
    send(true);
  };
  const pad = $("pLook");
  let lid = -1,
    px = 0,
    py = 0;
  pad.onpointerdown = (e) => {
    if (lid >= 0) return;
    lid = e.pointerId;
    pad.setPointerCapture(lid);
    px = e.clientX;
    py = e.clientY;
  };
  pad.onpointermove = (e) => {
    if (e.pointerId !== lid) return;
    look[0] += (e.clientX - px) * 0.0085 * prefs.look;
    look[1] -= (e.clientY - py) * 0.006 * prefs.look;
    px = e.clientX;
    py = e.clientY;
  };
  pad.onlostpointercapture = () => (lid = -1);
  const CUTS: Record<string, [number, number]> = { left: [-1, 0], right: [1, 0], down: [0, -1] };
  let own = 0;
  const tapped = (dx: number, dy: number, k: "slash" | "thrust", auto = false) => {
    own = Math.max(own, slash?.id ?? 0, reader.last?.id ?? 0) + 1;
    reader.resume(own);
    strike({ id: own, dx, dy, p: 0.62, k, ...(auto ? { auto } : {}) });
  };
  document.querySelectorAll<HTMLElement>("[data-cut]").forEach((e) => {
    e.onpointerdown = (ev) => {
      ev.preventDefault();
      sound();
      const c = CUTS[e.dataset.cut!];
      tapped(c?.[0] ?? 0, c?.[1] ?? 0, c ? "slash" : "thrust");
    };
  });
  // A question on the display: one tap picks an answer, the same again swears it.
  document.querySelectorAll<HTMLElement>("[data-answer]").forEach((e) => {
    e.onpointerdown = (ev) => {
      ev.preventDefault();
      sound();
      buzz(10);
      tapped(e.dataset.answer === "left" ? -1 : 1, 0, "slash");
    };
  });
  // ——— the Cut button: a tap cuts the way that works here, a flick across it cuts the way it went ———
  const cut = $("pCut");
  let edgeWas = 0, dulled: Animation | null = null;
  let cutting = { id: -1, x: 0, y: 0, done: false, timer: 0 };
  const cutNow = (dx: number, dy: number, auto: boolean) => {
    if (cutting.done) return;
    cutting.done = true;
    clearTimeout(cutting.timer);
    buzz(12);
    tapped(dx, dy, "slash", auto);
  };
  cut.onpointerdown = (e) => {
    e.preventDefault();
    sound();
    cut.setPointerCapture(e.pointerId);
    cut.classList.add("on");
    cutting = { id: e.pointerId, x: e.clientX, y: e.clientY, done: false, timer: window.setTimeout(() => cutNow(1, 0, true), 90) };
  };
  cut.onpointermove = (e) => {
    if (e.pointerId !== cutting.id || cutting.done) return;
    const dx = e.clientX - cutting.x, dy = e.clientY - cutting.y, l = Math.hypot(dx, dy);
    if (l > 16) cutNow(dx / l, -dy / l, false);
  };
  cut.onlostpointercapture = () => {
    cut.classList.remove("on");
    cutNow(1, 0, true);
    cutting.id = -1;
  };
  const g = $("pGuard");
  g.onpointerdown = (e) => {
    g.setPointerCapture(e.pointerId);
    guard = true;
    g.classList.add("on");
    send(true);
  };
  g.onlostpointercapture = () => {
    guard = false;
    g.classList.remove("on");
    send(true);
  };

  // ——— guns and gear ———
  const fire = $("pFire");
  fire.onpointerdown = (e) => {
    e.preventDefault();
    sound();
    fire.setPointerCapture(e.pointerId);
    fire.classList.add("on");
    trigger = true;
    press("fire");
  };
  fire.onlostpointercapture = () => {
    trigger = false;
    fire.classList.remove("on");
    send(true);
  };
  const setAim = (on: boolean) => {
    aiming = on;
    $("pAim").classList.toggle("on", on);
    $("pAim").setAttribute("aria-pressed", String(on));
  };
  // Pressed once, not held: the thumb that would hold it has a trigger to pull.
  $("pAim").onpointerdown = (e) => {
    e.preventDefault();
    setAim(!aiming);
    buzz(8);
    send(true);
  };
  const toss = $("pThrow");
  toss.onpointerdown = (e) => {
    e.preventDefault();
    sound();
    toss.setPointerCapture(e.pointerId);
    toss.classList.add("on");
    lob = true;
    buzz(8);
    send(true);
  };
  /** Let go on the button to throw; slide off it first to think better of it. */
  const over = (e: PointerEvent) => {
    const r = toss.getBoundingClientRect();
    return e.clientX > r.left - 14 && e.clientX < r.right + 14 && e.clientY > r.top - 14 && e.clientY < r.bottom + 14;
  };
  toss.onpointermove = (e) => {
    if (!toss.hasPointerCapture(e.pointerId)) return;
    lob = over(e);
    toss.classList.toggle("on", lob);
  };
  toss.onpointerup = (e) => {
    if (lob && over(e)) press("throw");
  };
  toss.onlostpointercapture = () => {
    lob = false;
    toss.classList.remove("on");
    send(true);
  };

  // ——— pause and settings ———
  click("pMenu", async () => {
    show("pPause");
    if (s?.phase === "play" && !s.paused) await net.api("pause", {});
  });
  click("pResume", async () => {
    show("pPlay");
    // Ask even if the last snapshot says it is running: a quick tap can be ahead of the news.
    await net.api("resume", {});
    send(true);
  });
  const range = (id: string, k: "sensitivity" | "smoothing" | "deadZone" | "slash" | "thrust" | "look" | "dodgeSize" | "buzz") => {
    const e = $<HTMLInputElement>(id);
    e.value = String(prefs[k]);
    e.oninput = () => {
      prefs[k] = Number(e.value);
      reader.opt = cleanOptions(prefs);
      layDodge();
      savePrefs();
      if (net.credential) tellTune();
    };
  };
  const showPrefs = () => {
    for (const [id, k] of [["pSens", "sensitivity"], ["pSmooth", "smoothing"], ["pSlash", "slash"], ["pBuzz", "buzz"]] as const) $<HTMLInputElement>(id).value = String(prefs[k]);
  };
  range("pBuzz", "buzz");
  range("pSens", "sensitivity"), range("pSmooth", "smoothing"), range("pDead", "deadZone"), range("pSlash", "slash"), range("pThrust", "thrust"), range("pLookSpeed", "look"), range("pDodgeSize", "dodgeSize");
  $<HTMLSelectElement>("pDodgeAt").value = prefs.dodgeAt;
  $("pDodgeAt").onchange = () => {
    prefs.dodgeAt = $<HTMLSelectElement>("pDodgeAt").value;
    layDodge();
    savePrefs();
  };
  for (const [id, k] of [["pClick", "click"], ["pEase", "ease"], ["pArrows", "arrows"]] as const) {
    const e = $<HTMLInputElement>(id);
    e.checked = prefs[k];
    e.onchange = () => {
      prefs[k] = e.checked;
      layCuts();
      savePrefs();
    };
  }
  if (!canBuzz) {
    $("pBuzz").closest("label")!.firstChild!.textContent = "Vibration: not possible in this phone’s browser, so the screen flashes instead";
    $("pBuzz").hidden = true;
  }
  // The address bar out of the way, where the phone allows it.
  const whole = new Screen(false, () => {});
  $("pFull").hidden = !whole.able;
  $("pFull").onclick = () => void (whole.on ? whole.leave() : whole.enter());
  whole.onChange = (on) => text("pFull", on ? "Show the browser again" : "Fill this phone’s screen");
  $("pMode").onchange = () => net.api("sunbound/act", { do: "options", cinema: $<HTMLSelectElement>("pMode").value === "cinema" }).catch(fail);
  $("pHand").onchange = () => {
    const left = $<HTMLSelectElement>("pHand").value === "left";
    prefs.hand = left ? -1 : 1;
    savePrefs();
    net.api("sunbound/act", { do: "options", hand: left ? "left" : "right" }).catch(fail);
  };

  // ——— what the game says ———
  let felt = -1, tipped: string | undefined;
  const button = (b: Button) => document.querySelector<HTMLElement>(`#pButtons [data-b="${b}"]`)!;
  const word = (e: HTMLElement, w: string, wait = false, away = false) => {
    if (e.textContent !== w) e.textContent = w;
    e.classList.toggle("wait", wait);
    e.hidden = away;
  };
  /** Buttons for what is carried: each appears once there is something behind it. */
  function carried(a: SunPhone) {
    const gun = isGun(a.arm);
    $("pGun").hidden = !gun;
    // The same two places under the same thumb: strike and ward with the sword, fire and aim with a gun.
    $("pBlade").hidden = gun || a.mode === "sled" || !!a.choice;
    if ($("pBlade").hidden) guard = false;
    word($("pCut"), a.reveal ? "Begin" : a.act === "slash" && a.prompt.length < 26 ? a.prompt : "Cut");
    $("pCut").classList.toggle("now", (a.act === "slash" || a.counter) && !a.edge);
    const left = a.edge ?? 0;
    // Dark until the blade is ready again.
    if (left > 0.04 && left > edgeWas) dulled = $("pCut").animate([{ opacity: 0.35 }, { opacity: 0.6 }], { duration: left * 1000 });
    else if (left <= 0) dulled?.cancel();
    edgeWas = left;
    $("pChoice").hidden = !a.choice;
    if (a.choice) document.querySelectorAll<HTMLElement>("[data-answer]").forEach((e, i) => word(e, a.choice![i]));
    $("pGo").hidden = a.mode !== "blade" || !!a.choice;
    if (going && (a.phase !== "play" || a.down)) setGo(false);
    if (!gun && aiming) setAim(false);
    word(button("arm"), "Weapon", false, !a.guns.length);
    word($("pThrow"), "Throw" + (a.left ? " " + a.left : ""), !a.left, !a.gear);
    word(button("gear"), a.gear ? GEAR[a.gear].name : "", false, a.gears < 2);
    word(button("drink"), "Drink" + (a.sips ? " " + a.sips : ""), !a.sips || a.hp >= 99, !a.flask);
    word(button("sheathe"), a.drawn ? "Sheathe" : "Draw", false, a.arm === "glass");
    word(button("reload"), "Refill", a.load >= 1, a.arm !== "glass");
    if (gun) word(fire, a.n ? "Fire " + a.n : a.arm === "noon" ? "Filling" : "Refilling");
    fire.classList.toggle("dry", gun && !a.n);
    // The best move, as the button that does it.
    const tip = a.tip, by: Record<string, HTMLElement> = { dodge: button("dodge"), run: $("pSprint"), back: $("pSprint"), drink: button("drink"), cut: $("pCut"), refill: button("reload") };
    if (tip !== tipped) {
      for (const e of Object.values(by)) e.classList.remove("best");
      if (tip && by[tip]) by[tip].classList.add("best");
      tipped = tip;
    }
  }
  function link() {
    const lag = Math.ceil(line.ping);
    const e = $("pLink");
    const stale = armed && reader.calibrated && performance.now() - readAt > 1500;
    e.className = linked && !stale ? (lag > 140 ? "slow" : "") : "off";
    text("pLink", !linked ? "Reconnecting" : stale ? "No motion readings" : lag > 140 ? "Slow link " + Math.round(lag) + " ms" : lag ? "Linked " + Math.round(lag) + " ms" : "Connected");
    text("pStats", linked && reader.calibrated ? `Round trip ${Math.round(line.ping)} ms${line.up ? "" : " (slower road)"}. ${Math.round(reader.hz)} motion readings a second.` : linked ? "Linked. No blade matched yet." : "Not linked.");
  }
  setInterval(link, 700);
  // ——— settings shared with the display ———
  let tuned = -1,
    asked = -1,
    tellAt = 0;
  /** Tell the display how this phone reads the hand, a moment after the last change. */
  function tellTune() {
    clearTimeout(tellAt);
    tellAt = window.setTimeout(() => void net.api("sunbound/act", { do: "tune", by: "phone", sens: prefs.sensitivity, smooth: prefs.smoothing, slash: prefs.slash, buzz: prefs.buzz }).catch(() => {}), 250);
  }
  function heed(t: SunPhone["tune"]) {
    if (tuned < 0) {
      // Just linked: this phone knows its owner's hand better than the display does.
      tuned = t.n;
      asked = t.again;
      return tellTune();
    }
    if (t.n === tuned) return;
    tuned = t.n;
    if (t.by === "tv") {
      Object.assign(prefs, { sensitivity: t.sens, smoothing: t.smooth, slash: t.slash, buzz: t.buzz });
      reader.opt = cleanOptions(prefs);
      savePrefs();
      showPrefs();
    }
    if (t.again !== asked) {
      asked = t.again;
      buzz([20, 60, 20]);
      if (sensing) (armed = false), show("pNeutral");
    }
  }
  function got(a: SunPhone) {
    const was = s;
    s = a;
    heed(a.tune);
    $("pHp").style.transform = `scaleX(${clamp(a.hp / 100, 0, 1)})`;
    $("pSta").style.transform = `scaleX(${clamp(a.sta / 100, 0, 1)})`;
    text("pGoal", a.phase === "menu" ? "Start on the display" : a.phase === "dead" ? "Act returns to the checkpoint" : a.phase === "done" ? "Mission complete" : a.down ? "Down. A friend can lift you" : a.choice ? "← " + a.choice[0] + "   |   " + a.choice[1] + " →" : a.reveal && !a.seat ? "Cut to begin" : a.mode === "blade" ? a.guide || a.goal : "Lean the blade to steer");
    // One light touch on getting there, and nothing on the way.
    if (was?.near && !a.near && a.guide && a.guide !== was.guide && a.phase === "play") buzz(9);
    text("pPauseTitle", a.seat && !a.paused ? "Settings" : "Paused");
    const act = document.querySelector<HTMLElement>('[data-b="interact"]')!,
      word = a.phase === "dead" ? "Rise" : a.prompt && a.prompt.length < 26 ? a.prompt : "Act";
    if (act.textContent !== word) act.textContent = word;
    const now = a.phase === "dead" || (!!a.prompt && a.act !== "slash");
    act.classList.toggle("wait", !now);
    act.classList.toggle("now", now);
    $("pBig").classList.toggle("act", now);
    text("pHint", a.steer && a.phase === "play" ? (reader.calibrated ? "Tilt the phone, or use the stick, to steer" : "Use the stick to steer") : "");
    const ab = document.querySelector<HTMLElement>('[data-b="ability"]')!,
      cool = a.cool[a.ab] ?? 0;
    const name = cool ? "Focus " + cool : "Focus";
    if (ab.textContent !== name) ab.textContent = name;
    ab.classList.toggle("wait", cool > 0);
    dodge.classList.toggle("dry", !a.breath);
    dodge.classList.toggle("counter", a.counter);
    if (a.wait > 0.06 && !filling) fill(a.wait);
    if (performance.now() > noUntil) {
      const d = a.phase === "dead" ? "Rise" : a.counter ? "Counter: cut now" : a.mode === "sled" ? "Jump" : "Dodge";
      if (says.textContent !== d) says.textContent = d;
      dodge.classList.remove("no");
    }
    document.querySelector('[data-b="lock"]')!.classList.toggle("on", a.lock);
    carried(a);
    $("phone").classList.toggle("cinema", a.cinema);
    $("phone").classList.toggle("lefty", a.handSet === -1);
    if (document.activeElement !== $("pMode")) $<HTMLSelectElement>("pMode").value = a.cinema ? "cinema" : "full";
    if (document.activeElement !== $("pHand")) $<HTMLSelectElement>("pHand").value = a.handSet === -1 ? "left" : "right";
    if (panel === "pPause" && was?.paused && !a.paused) show("pPlay");
    if (a.buzz && a.buzz.id !== felt) {
      if (felt >= 0 && panel === "pPlay") {
        if (a.buzz.k === "refuse") refused(a.buzz.t ?? "");
        const f = FEEL[a.buzz.k + (a.buzz.t ?? "")] ?? FEEL[a.buzz.k];
        if (f) {
          buzz(f[0]);
          tick(f[1], 0.12, f[2]);
          if (!canBuzz && ["hurt", "parry", "clash", "guard", "break"].includes(a.buzz.k)) flash(a.buzz.k === "hurt" || a.buzz.k === "break");
        }
      }
      felt = a.buzz.id;
    }
  }
  document.addEventListener("visibilitychange", () => {
    if (!net.credential) return;
    if (document.hidden) {
      mv = [0, 0];
      setSprint(false);
      fetch("/api/background?room=" + encodeURIComponent(net.room), { method: "POST", keepalive: true, headers: { "Content-Type": "application/json", Authorization: "Bearer " + net.credential }, body: "{}" }).catch(() => {});
    } else {
      net.kick();
      void stayAwake();
      void sync().then(() => send(true), () => {});
      if (panel === "pPlay") text("pRead", "Blade off? Match it, then press Recentre.");
    }
  });
  addEventListener("online", () => net.kick());
  show("pJoin");
  $("pRoom").onkeydown = (e) => {
    if (e.key === "Enter") $("pConnect").click();
  };
}

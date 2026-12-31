/**
 * SUNBOUND: what the keyboard and mouse are doing right now. It turns presses, clicks and mouse
 * movement into the same few numbers a phone sends (a cut, a guard, a trigger) and the server
 * decides what comes of them. Which key does what lives in sunboundkeys.ts.
 *
 * Two promises: a click always does something at once, and the mouse never needs to be dragged.
 */
import { TUNING, BUTTONS, clamp, lerp, type Button, type Slash, type SunView, POSE_LIST } from "../shared/sunbound.ts";
import { ARMS, GUN, HELD, SWAP, isGun, type ArmId, type GunId } from "../shared/sunboundarms.ts";
import { CLICK, CUTS, Hand, clickCut, type Action, type Bindings, type Click } from "./sunboundkeys.ts";

export type HandOptions = {
  /** How far the view turns for a movement, and how much of that is left while aiming. */
  mouse: number;
  aimSpeed: number;
  invert: boolean;
  /** Straight from the mouse, without the system's acceleration, where the browser can. */
  raw: boolean;
  /** Press once instead of holding. */
  sprintTap: boolean;
  guardTap: boolean;
  /** The older way: hold the button and draw the line of the cut. */
  draw: boolean;
};
export type Packet = { mv: [number, number]; btn: number[]; sprint: boolean; guard: boolean; still: boolean; hold: boolean; pick?: number; arm?: number; slash?: Slash };
type Host = {
  canvas: HTMLCanvasElement;
  opt: HandOptions;
  view: () => SunView | null;
  playing: () => boolean;
  /** The screen is just now going into or out of fullscreen by the player's own key or button. */
  turning: () => boolean;
  turn: (dx: number, dy: number) => void;
  send: () => void;
  skip: () => void;
  pause: () => void;
  map: () => void;
  camera: () => void;
  photo: () => void;
  /** Show the way again. */
  route: () => void;
  pose: (i: number) => void;
};
/** Radians the view turns for one count of the mouse at speed 1. */
const TURN = 0.0021;

/**
 * Steps of the mouse that nobody made: some browsers now and then report one of hundreds of counts
 * out of nowhere, often backwards. A step far larger than the last few waits for the next one: a
 * real flick goes on the same way and gets it all, a false one is dropped.
 */
export class Doubt {
  private usual = 0;
  private last = -1e9;
  private held: [number, number, number] | null = null;
  take(x: number, y: number, t: number): [number, number] | null {
    const l = Math.hypot(x, y), idle = t - this.last;
    this.last = t;
    this.usual *= Math.exp(-Math.max(0, idle) / 120);
    const h = this.held;
    this.held = null;
    if (h && t - h[2] < 60 && l > 0) {
      const long = Math.hypot(h[0], h[1]);
      if (h[0] * x + h[1] * y > 0.6 * long * l && l > long * 0.12) {
        this.usual = Math.max(this.usual, l);
        return [h[0] + x, h[1] + y];
      }
    }
    if (l > 340 && l > 6 * this.usual + 120) {
      this.held = [x, y, t];
      return null;
    }
    this.usual = Math.max(this.usual, l);
    return [x, y];
  }
}

export class Controls {
  keys: Bindings;
  /** The last cut asked for, and when, so its line can be shown for a moment. */
  line: { dx: number; dy: number; t: number } | null = null;
  /** The line being drawn, in the older way of cutting. */
  drag: { x: number; y: number; t: number } | null = null;
  /** Holding the throwing key: the arc is showing. */
  throwing = false;
  /** A choice was answered with a click that went neither way: when. */
  nudge = -1e9;
  /** The mouse is free although we asked for it, since when (0: it isn't). */
  freeSince = 0;
  slashId = 0;
  /** The wheel of poses is open, and how far the hand has gone from its middle. */
  wheelAsk: { x: number; y: number } | null = null;
  /** Which pose the hand points at, or -1. */
  pointed() {
    const w = this.wheelAsk;
    if (!w || Math.hypot(w.x, w.y) < 34) return -1;
    const n = POSE_LIST.length;
    return Math.round((Math.atan2(w.x, -w.y) / (Math.PI * 2)) * n + n) % n;
  }
  private host: Host;
  private down = new Set<string>();
  private btn = BUTTONS.map(() => 0);
  private hand = new Hand();
  private pick = 0;
  private pickUntil = 0;
  /** The weapon last asked for and the last cut, each with the message it first went out in (0: none yet). */
  private arm: { id: ArmId; t: number; key: string; seq: number } | null = null;
  private slash: Slash | null = null;
  private slashSeq = 0;
  private slashUntil = 0;
  private pending: { t: number; choice: boolean } | null = null;
  private struck = 0;
  private attackAt = 0;
  /** The attack button is down on a door's button: it fires and gathers nothing until it is let go. */
  private knock = false;
  private doubt = new Doubt();
  private sprintOn = false;
  private guardOn = false;
  private flow = 0;
  private wheel = 0;
  private wheelAt = 0;
  /** The last cut sent, and an oath waiting for the breath it needs after one (0: none). */
  private cutAt = -1e9;
  /** When a cut was last asked for with the blade not ready. */
  tooSoon = -1e9;
  private vow = 0;
  private asked = -1e9;
  private fired = -1e9;
  private shots: number[] = [];
  private ctrlClick = false;
  private lockFails = 0;
  private lockAt = 0;
  /** The mouse really is ours, and since when the browser owes an answer about it. */
  private taken = false;
  private askedAt = -1e9;
  private lockTimer = 0;

  constructor(host: Host, keys: Bindings) {
    this.host = host;
    this.keys = keys;
  }
  on(a: Action) {
    return this.keys.map[a].some((c) => c !== "" && this.down.has(c));
  }
  /** Whether the picture is older than something this page has sent. It always is by a little, and on a slow line or a slow computer by a lot. */
  private late(seq: number) {
    return !seq || (this.host.view()?.seq ?? 0) < seq;
  }
  /** What is in the hand, or is about to be: until the picture has caught up, what was asked for counts. */
  get holding(): ArmId {
    const v = this.host.view(),
      a = this.arm;
    if (!v || v.choice) return "blade";
    if (a && this.late(a.seq) && (!isGun(a.id) || v.kit.has.includes(a.id))) return a.id;
    if (this.slash && this.late(this.slashSeq)) return "blade";
    return v.kit.want || v.kit.arm;
  }
  /** The answer picked so far: -1, 1, or 0 for none. */
  private get picked() {
    const c = this.host.view()?.choice;
    return !c ? 0 : this.slash && this.slash.k === "slash" && this.late(this.slashSeq) ? Math.sign(this.slash.dx) : c.on;
  }
  private tap(b: Button) {
    this.btn[BUTTONS.indexOf(b)]++;
  }
  release() {
    this.down.clear();
    this.drag = this.pending = null;
    this.throwing = this.sprintOn = this.guardOn = false;
    this.attackAt = this.vow = 0;
    this.knock = false;
    this.hand.clear();
  }

  // ——— cuts ———
  cut(dx: number, dy: number, p: number, k: Slash["k"] = "slash") {
    const l = Math.hypot(dx, dy) || 1,
      t = performance.now();
    this.slash = { id: ++this.slashId, dx: dx / l, dy: dy / l, p: clamp(p, 0, 1), k };
    this.slashUntil = t + 260;
    this.slashSeq = 0;
    this.cutAt = t;
    this.vow = 0;
    // The server says whether it counts; this is only what the picture shows of the asking.
    const v = this.host.view(), left = v?.edge && !v.choice ? v.edge[0] : 0;
    if (left > TUNING.early) this.tooSoon = t;
    this.line = k === "thrust" || left > TUNING.early ? null : { dx: dx / l, dy: dy / l, t };
    this.arm = null;
    this.host.send();
  }
  /** What the feet are being asked, for the picture to set off with at once. */
  walking(lag: number) {
    const live = this.host.playing(),
      o = this.host.opt;
    return { mv: live ? this.feet() : ([0, 0] as [number, number]), sprint: live && (o.sprintTap ? this.sprintOn : this.on("sprint")), guard: live && (o.guardTap ? this.guardOn : this.on("guard")), lag };
  }
  private feet(): [number, number] {
    return [(this.on("right") ? 1 : 0) - (this.on("left") ? 1 : 0), (this.on("forward") ? 1 : 0) - (this.on("back") ? 1 : 0)];
  }
  private land(c: Click, p = c.p) {
    const t = performance.now();
    this.pending = null;
    if (c.how === "flow") this.flow++;
    this.struck = t;
    this.cut(c.dx, c.dy, p);
  }
  /** The attack button went down with the sword in hand. */
  private strike(t: number) {
    const v = this.host.view()!;
    if (this.host.opt.draw && !v.choice) {
      this.drag = { x: 0, y: 0, t };
      return;
    }
    this.attackAt = t;
    const m = this.hand.since(t - CLICK.before);
    if (v.choice) return this.answer(m, t, false);
    // A beat to be met doesn't wait to see where the hand is going.
    if (m[2] >= CLICK.flick || v.prompt?.act === "slash") return this.land(clickCut(m, CLICK.before, this.feet(), this.flow));
    this.pending = { t, choice: false };
  }
  /** A question is answered by a cut to one side. A click that goes neither way answers nothing. */
  private answer(m: readonly [number, number, number], t: number, late: boolean) {
    const side = Math.abs(m[0]) >= CLICK.flick ? Math.sign(m[0]) : this.feet()[0];
    if (side) {
      this.pending = null;
      this.cut(side, 0, 0.6);
    } else if (late) {
      this.pending = null;
      this.nudge = t;
    } else this.pending = { t, choice: true };
  }
  private settle(t: number, now = false) {
    const w = this.pending;
    if (!w) return;
    const m = this.hand.since(w.t - CLICK.before),
      late = now || t - w.t >= (w.choice ? 150 : CLICK.after);
    if (w.choice) {
      if (late || Math.abs(m[0]) >= CLICK.flick) this.answer(m, t, late);
    } else if (late || m[2] >= CLICK.flick) this.land(clickCut(m, t - w.t + CLICK.before, this.feet(), this.flow));
  }

  // ——— weapons ———
  private take(id: ArmId, key: string) {
    const t = performance.now();
    // A click still waiting to see where the hand was going was meant for the sword.
    if (this.pending && !this.pending.choice) this.settle(t, true);
    this.arm = { id, t, key, seq: 0 };
  }
  private nextArm(way: number) {
    const v = this.host.view();
    if (!v?.kit.has.length) return;
    const list: ArmId[] = ["blade", ...v.kit.has],
      i = list.indexOf(this.holding);
    this.take(list[(i + way + list.length) % list.length], "");
  }
  /**
   * Whether a gun goes off on this page right now, before the server has said so: only the flash,
   * the kick and the sound, never what it hits. Called every frame.
   */
  trigger(t: number): GunId | null {
    const v = this.host.view(),
      id = this.holding;
    this.shots = this.shots.filter((s) => t - s < 700);
    if (!v || !isGun(id) || v.kit.arm !== id || !this.host.playing()) return null;
    const k = v.kit,
      asked = t - this.asked < 200;
    if ((!asked && (this.knock || !this.on("attack"))) || k.swap > 0.05 || k.drink || k.n - this.shots.length <= 0 || t - this.fired < GUN[id].every * 1000 * (asked ? 1 : HELD)) return null;
    this.fired = t;
    this.asked = -1e9;
    this.shots.push(t);
    return id;
  }
  /** The server fired: was it already shown here? */
  confirm() {
    return this.shots.shift() !== undefined;
  }

  // ——— presses ———
  private begin(a: Action, code: string, t: number) {
    const v = this.host.view()!,
      gun = isGun(this.holding);
    const cut = CUTS[a];
    if (cut) return this.cut(cut[0], cut[1], 0.65);
    switch (a) {
      case "attack":
        // Beside a shut door with nobody to fight, the click is a hand on its button.
        if (v.prompt?.door && !v.choice) (this.knock = true), this.tap("interact");
        else if (gun) {
          this.tap("fire");
          this.asked = t + v.kit.swap * SWAP * 1000;
          this.throwing = false;
        } else if (v.choice && code === "Enter") {
          // Arrow keys pick, Enter swears. Pressed in a hurry it still counts, once the last cut is over.
          if (this.picked || t - this.cutAt < 300) this.vow ||= Math.max(t, this.cutAt + 460);
          else this.nudge = t;
        } else this.strike(t);
        break;
      case "guard":
        this.throwing = false;
        if (this.host.opt.guardTap) this.guardOn = !this.guardOn;
        break;
      case "sprint":
        if (this.host.opt.sprintTap) this.sprintOn = !this.sprintOn;
        break;
      case "thrust":
        this.cut(0, 0, 0.7, "thrust");
        break;
      case "dodge": case "interact": case "lock": case "ability": case "sheathe": case "reload": case "drink":
        this.tap(a);
        break;
      case "throw":
        this.throwing = true;
        break;
      case "nextGear":
        this.tap("gear");
        break;
      case "nextAbility":
        this.pick = ((v.ab + 1) % 3) + 1;
        this.pickUntil = t + 200;
        break;
      case "blade": case "glass": case "noon":
        this.take(a, code);
        break;
      case "nextArm": case "prevArm":
        this.nextArm(a === "nextArm" ? 1 : -1);
        break;
      case "lookLeft": case "lookRight":
        if (v.choice) this.cut(a === "lookLeft" ? -1 : 1, 0, 0.6);
    }
  }
  private end(a: Action, t: number) {
    if (a === "throw" && this.throwing) {
      this.throwing = false;
      this.tap("throw");
    }
    if (a !== "attack") return;
    this.knock = false;
    if (this.drag) {
      const d = this.drag;
      // A plain click cuts too, so it never does nothing.
      if (Math.hypot(d.x, d.y) < CLICK.flick) this.land(clickCut([0, 0, 0], 16, this.feet(), this.flow));
      else this.drawn();
      this.drag = null;
    }
    // Held long enough to gather light: letting go is the blow.
    if (this.attackAt && t - this.attackAt > 560 && !isGun(this.holding)) this.land(clickCut(this.hand.since(t - CLICK.before), CLICK.before, this.feet(), this.flow), 1);
    this.attackAt = 0;
  }
  private drawn() {
    const d = this.drag!,
      l = Math.hypot(d.x, d.y),
      ms = Math.max(16, performance.now() - d.t);
    this.drag = null;
    this.cut(d.x, -d.y, clamp((l / ms - 0.25) / 1.9, 0.25, 1));
  }

  // ——— events from the page ———
  /** A key or button went down in play. True when the game used it. */
  press(code: string): boolean {
    const a = this.keys.of(code);
    if (!a) return false;
    if (this.down.has(code)) return true;
    if (a === "map" || a === "camera" || a === "photo" || a === "route") {
      this.host[a]();
      return true;
    }
    if (a === "poses") this.wheelAsk = { x: 0, y: 0 };
    else if (this.wheelAsk && /^Digit\d$/.test(code)) {
      this.host.pose((Number(code.slice(5)) + 9) % 10);
      this.wheelAsk = null;
      return true;
    }
    this.down.add(code);
    this.begin(a, code, performance.now());
    this.host.send();
    return true;
  }
  lift(code: string) {
    if (!this.down.delete(code)) return;
    const a = this.keys.of(code);
    if (a === "poses" && this.wheelAsk) {
      const i = this.pointed();
      this.wheelAsk = null;
      if (i >= 0 && this.host.playing()) this.host.pose(i);
    }
    if (a && this.host.playing() && !this.on(a)) this.end(a, performance.now());
    if (this.host.playing()) this.host.send();
  }
  /** Which button that was. A click with Control held is a right click on a Mac. */
  private button(e: MouseEvent, down: boolean) {
    if (e.button !== 0) return "Mouse" + e.button;
    if (down) this.ctrlClick = e.ctrlKey;
    return this.ctrlClick ? "Mouse2" : "Mouse0";
  }
  mousedown(e: MouseEvent) {
    if (!this.host.playing()) return;
    e.preventDefault();
    if (!document.pointerLockElement) {
      const could = this.lockFails < 2;
      this.lock();
      // The click that takes the mouse back is only that.
      if (could && this.freeSince) return;
    }
    this.press(this.button(e, true));
  }
  mouseup(e: MouseEvent) {
    if (this.host.playing() && e.button > 2) e.preventDefault();
    this.lift(this.button(e, false));
  }
  mousemove(e: MouseEvent) {
    if (!this.host.playing()) return;
    const held = !!document.pointerLockElement;
    if (!held && e.target !== this.host.canvas) return;
    const t = performance.now();
    let x = e.movementX,
      y = e.movementY;
    // Browsers now and then report one enormous step nobody made. A real flick goes on; this one stands alone.
    const m = this.doubt.take(x, y, t);
    if (!m) return;
    [x, y] = m;
    if (this.wheelAsk) {
      const w = this.wheelAsk;
      w.x += x;
      w.y += y;
      const l = Math.hypot(w.x, w.y);
      if (l > 120) (w.x *= 120 / l), (w.y *= 120 / l);
      return;
    }
    this.hand.move(x, y, t);
    if (this.drag) {
      this.drag.x += x;
      this.drag.y += y;
      // The view holds still while the hand draws the cut; it goes as soon as its line is clear.
      if (Math.hypot(this.drag.x, this.drag.y) > 88) this.drawn();
      return;
    }
    this.settle(t);
    const v = this.host.view(),
      o = this.host.opt;
    let k = TURN * o.mouse;
    if (v && isGun(v.kit.arm) && v.kit.aim > 0) k *= lerp(1, GUN[v.kit.arm].zoom * o.aimSpeed, v.kit.aim);
    x *= k;
    y *= k;
    this.host.turn(x, -y * (o.invert ? -1 : 1));
  }
  wheelTurn(e: WheelEvent) {
    if (!this.host.playing()) return;
    e.preventDefault();
    const t = performance.now();
    if (t - this.wheelAt > 260) this.wheel = 0;
    this.wheelAt = Math.max(this.wheelAt, t);
    this.wheel += e.deltaY * (e.deltaMode === 1 ? 30 : 1);
    if (Math.abs(this.wheel) < 60 || t - this.notch < 170) return;
    const code = this.wheel > 0 ? "WheelDown" : "WheelUp";
    this.notch = t;
    this.wheel = 0;
    const a = this.keys.of(code);
    if (!a) return;
    this.begin(a, code, t);
    // A wheel has no "let go".
    this.end(a, t);
    this.host.send();
  }
  private notch = -1e9;

  // ——— the mouse, taken and given back ———
  lock() {
    const c = this.host.canvas,
      t = performance.now();
    // One request at a time: asked again before it has answered, a browser reports a change that isn't one.
    if (t - this.askedAt < 4000) return;
    clearTimeout(this.lockTimer);
    this.lockAt = t;
    const answered = () => void (this.askedAt = -1e9);
    const ask = (raw: boolean) => {
      const f = c.requestPointerLock as unknown as ((o?: object) => Promise<void> | undefined) | undefined;
      if (!f) return Promise.reject(Error("none"));
      this.askedAt = performance.now();
      return Promise.resolve(f.call(c, raw ? { unadjustedMovement: true } : undefined)).then(answered, (e) => {
        answered();
        throw e;
      });
    };
    const failed = (e: unknown) => {
      answered();
      if (this.host.opt.raw && (e as Error)?.name === "NotSupportedError") return void ask(false).catch(() => this.lockFails++);
      this.lockFails++;
      // Just after Escape the browser makes everyone wait a moment: try once more by itself.
      if (this.lockFails < 2)
        this.lockTimer = window.setTimeout(() => {
          if (this.host.playing() && !document.pointerLockElement && document.hasFocus()) void ask(this.host.opt.raw).catch(() => {});
        }, 1350);
    };
    try {
      ask(this.host.opt.raw).catch(failed);
    } catch (e) {
      failed(e);
    }
  }
  lockChanged() {
    const had = this.taken;
    this.taken = !!document.pointerLockElement;
    if (this.taken) {
      this.lockFails = 0;
      this.freeSince = 0;
      this.hand.clear();
    } else if (had && this.host.turning()) {
      // Going into or out of fullscreen can drop the mouse: that is no wish to stop. Take it back.
      this.lock();
    } else if (had && this.host.playing() && document.hasFocus()) {
      // Escape while the mouse is taken only gives it back, so pause here.
      this.host.pause();
    }
  }

  /** Once a frame: arrow keys turn the view, waiting clicks are settled. */
  frame(t: number, dt: number) {
    if (!this.host.playing()) {
      this.freeSince = 0;
      return;
    }
    this.settle(t);
    // A browser that has refused twice isn't asked again: the cursor and the keys do.
    if (document.pointerLockElement || this.lockFails >= 2) this.freeSince = 0;
    else if (t - this.lockAt > 1700) this.freeSince ||= t;
    if (this.vow && t >= this.vow) {
      this.vow = 0;
      if (this.picked) this.cut(this.picked, 0, 0.6);
    }
    const v = this.host.view(),
      k = dt * 1.9 * (v && isGun(v.kit.arm) ? lerp(1, GUN[v.kit.arm].zoom * 0.8, v.kit.aim) : 1);
    if (v?.choice) return;
    const x = (this.on("lookRight") ? k : 0) - (this.on("lookLeft") ? k : 0),
      y = (this.on("lookUp") ? k : 0) - (this.on("lookDown") ? k : 0);
    if (x || y) this.host.turn(x, y * 0.7);
  }
  /** What to send, in the message with this number. */
  packet(seq = 0): Packet {
    const t = performance.now(),
      live = this.host.playing(),
      o = this.host.opt,
      gun = isGun(this.holding);
    const [x, y] = live ? this.feet() : [0, 0];
    if (!x && !y) this.sprintOn = false;
    if (!live) this.guardOn = false;
    // The key's own press lasts at least this long, so a lost packet can't swallow it.
    const arm = this.arm && (t - this.arm.t < 190 || (this.arm.key && this.down.has(this.arm.key))) ? ARMS.indexOf(this.arm.id) + 1 : 0,
      slash = this.slash && t < this.slashUntil ? this.slash : null;
    if (arm) this.arm!.seq ||= seq;
    if (slash) this.slashSeq ||= seq;
    return {
      mv: [x, y],
      btn: this.btn,
      sprint: live && (o.sprintTap ? this.sprintOn : this.on("sprint")),
      guard: live && (o.guardTap ? this.guardOn : this.on("guard")),
      still: live && (this.on("focus") || (!gun && !!this.attackAt && t - this.attackAt > CLICK.hold && t - this.struck > CLICK.hold)),
      hold: live && gun && !this.knock && this.on("attack"),
      ...(this.pick && t < this.pickUntil ? { pick: this.pick } : {}),
      ...(live && arm ? { arm } : {}),
      ...(slash ? { slash } : {}),
    };
  }
  /** The page took a room back: carry on counting from where the server is. */
  resume(slash: number) {
    this.slashId = slash;
    this.slash = this.arm = null;
  }
}

/**
 * SUNBOUND: the part of the on-screen display that belongs to what is in the hand. The reticle and
 * what a shot did, shots left, gear, the flask, key caps, and tips that each show once. Everything
 * here appears while it matters and leaves again.
 */
import { clamp, type SunEvent, type SunView } from "../shared/sunbound.ts";
import { GEAR, GUN, isGun, type ArmId } from "../shared/sunboundarms.ts";
import type { Action, Bindings } from "./sunboundkeys.ts";

export const FONT = '"Avenir Next", Avenir, "Segoe UI", "Helvetica Neue", Roboto, system-ui, sans-serif';
export type Pen = {
  c: CanvasRenderingContext2D;
  w: number;
  h: number;
  /** Size of everything, 1 on a 900-high window. */
  u: number;
  label: (s: string, x: number, y: number, size: number, a: number, align?: CanvasTextAlign, colour?: string) => void;
  bar: (x: number, y: number, w: number, k: number, colour: string, a: number, h?: number) => void;
};
/** A key, drawn as a key. `y` is the baseline of its letter. Returns its width. */
export function cap(p: Pen, s: string, x: number, y: number, size: number, a = 1, align: "left" | "center" | "right" = "center") {
  const c = p.c;
  c.font = "600 " + size + "px " + FONT;
  const wide = Math.max(size * 1.5, c.measureText(s).width + size * 0.85),
    x0 = align === "left" ? x : align === "right" ? x - wide : x - wide / 2;
  c.beginPath();
  c.roundRect(x0, y - size * 1.08, wide, size * 1.46, size * 0.3);
  c.globalAlpha = a * 0.8;
  c.fillStyle = "#1a0d08";
  c.fill();
  c.globalAlpha = a;
  c.strokeStyle = "#e0ab5e";
  c.lineWidth = 1.5;
  c.stroke();
  c.fillStyle = "#ffe2b0";
  c.textAlign = "center";
  c.fillText(s, x0 + wide / 2, y);
  return wide;
}
/** A light line on a dark one, so it reads against sand and against stone. */
function stroke(p: Pen, a: number, colour: string, width: number, path: () => void) {
  const c = p.c;
  c.lineCap = "round";
  for (const [w, col, k] of [[width + 2.4, "#140a06", 0.55], [width, colour, 1]] as const) {
    c.globalAlpha = a * k;
    c.lineWidth = w;
    c.strokeStyle = col;
    c.beginPath();
    path();
    c.stroke();
  }
  c.lineCap = "butt";
}
const ARM_NAME = (a: ArmId) => (isGun(a) ? GUN[a].name : "Sword");

export class KitHud {
  private arm = "";
  private had = 0;
  private armAt = -1e9;
  private vis = 0;
  private mark: { t: number; k: "hit" | "head" | "down" | "no" } | null = null;
  private lens = 0;
  /** Something one of this player's shots did. */
  note(e: SunEvent, t: number) {
    if (e.k !== "struck") return;
    const k = e.t === "head" ? "head" : ["shield", "turned", "mirror"].includes(e.t ?? "") ? "no" : "hit";
    this.mark = { t, k };
  }
  /** A body fell just after our shot reached it. */
  fell(t: number) {
    if (this.mark && t - this.mark.t < 120) this.mark = { t, k: "down" };
  }
  /** Nothing to aim: whatever the lens darkened comes back. */
  rest() {
    this.lens = 0;
  }
  private heat = 0;
  private eyeOpen = 0;
  private eyeVis = 0;
  /** What the light is doing to you. Painted before anything that has to be read, and shown even with the read-outs hidden. */
  scorch(p: Pen, v: SunView, dt: number, t: number) {
    const { c, w, h } = p;
    this.heat += ((v.beam && v.phase === "play" ? v.burn : 0) - this.heat) * (1 - Math.exp(-dt * 14));
    if (this.heat < 0.02) return;
    // Heat comes in from the edges, and the edges char: dark there, so the life bar stays readable.
    const k = Math.min(1, this.heat),
      beat = v.burn >= 1 ? 0.12 * Math.sin(t * 0.03) : 0,
      g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * (0.62 - 0.3 * k), w / 2, h / 2, Math.hypot(w, h) * 0.56);
    g.addColorStop(0, "#ff7a1c00");
    g.addColorStop(0.45, "#f8701c70");
    g.addColorStop(0.72, "#8a2c08b8");
    g.addColorStop(1, "#1c0703f0");
    c.globalAlpha = clamp(k * 0.88 + beat, 0, 1);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  /** The tower: whether it can see you, and which way its light is. */
  watched(p: Pen, v: SunView, yaw: number, y: number, dt: number) {
    const { c, u, w } = p,
      b = v.beam && v.beam.k !== "dark" && v.beam.lens < 3 && v.phase === "play" ? v.beam : null;
    this.eyeVis += ((b ? 1 : 0) - this.eyeVis) * (1 - Math.exp(-dt * 6));
    this.eyeOpen += ((v.lit ? 1 : 0) - this.eyeOpen) * (1 - Math.exp(-dt * 18));
    if (this.eyeVis < 0.02 || !v.beam) return;
    const a = this.eyeVis,
      o = this.eyeOpen,
      R = 15 * u,
      x = w / 2,
      hot = v.burn > 0.35,
      colour = !v.lit ? "#cfd9d6" : hot ? "#ff7a3d" : "#ffc460";
    // An eye: shut while something solid is in the way.
    for (const s of [-1, 1]) {
      const lift = s * R * (0.12 + 0.78 * o);
      stroke(p, a * (0.7 + 0.3 * o), colour, 2, () => (c.moveTo(x - R * 1.25, y), c.quadraticCurveTo(x, y + (s < 0 && o < 0.5 ? R * 0.55 * (1 - o * 2) : lift), x + R * 1.25, y)));
    }
    if (o > 0.4) {
      c.globalAlpha = a * o;
      c.fillStyle = colour;
      c.beginPath();
      c.arc(x, y, R * 0.3 * o, 0, 7);
      c.fill();
    }
    if (v.burn > 0.02) stroke(p, a, "#ff7a3d", 3, () => c.arc(x, y, R * 1.75, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, v.burn)));
    // Which side the light is on, and how near.
    const dx = v.beam.x - v.x,
      dz = v.beam.z - v.z,
      d = Math.hypot(dx, dz),
      f = clamp(1.25 - d / 45, 0, 1) * v.beam.on;
    if (f > 0.05 && d > 4) {
      const e = Math.atan2(dx, -dz) - yaw,
        // Wider than it is tall, so it never lands on the word below.
        px = x + Math.sin(e) * R * 3.1,
        py = y - Math.cos(e) * R * 1.55,
        s = (3 + 4 * f) * u;
      c.globalAlpha = a * (0.35 + 0.65 * f);
      c.fillStyle = "#ffb04a";
      c.beginPath();
      c.moveTo(px + Math.sin(e) * s * 1.4, py - Math.cos(e) * s * 1.4);
      c.lineTo(px + Math.cos(e) * s, py + Math.sin(e) * s);
      c.lineTo(px - Math.cos(e) * s, py - Math.sin(e) * s);
      c.fill();
    }
    p.label(!v.lit ? "In shade" : v.burn >= 1 ? "Burning" : hot ? "It has you" : "In the open", x, y + R * 3, 16 * u, a * 0.95, "center", v.lit && hot ? "#ffe6cf" : colour);
  }
  private edge = { left: 0, all: 1, seen: null as SunView["edge"], ready: -1e9 };
  /**
   * The katana on its way back from a cut: a thin ring round the middle of the view that closes, and
   * a glint when the blade is ready. A click too soon shakes it. Nothing at all while it is ready.
   */
  blade(p: Pen, v: SunView, x: number, y: number, dt: number, t: number, tooSoon: number) {
    const e = this.edge, { c, u } = p, was = e.left;
    e.left = Math.max(0, e.left - dt);
    if (v.edge !== e.seen) {
      e.seen = v.edge;
      if (v.edge) [e.left, e.all] = v.edge;
      else e.left = 0;
    }
    if (was > 0 && e.left <= 0) e.ready = t;
    const no = Math.max(0, 1 - (t - tooSoon) / 220), glint = 1 - (t - e.ready) / 170, R = 19 * u;
    if (e.left > 0) {
      const f = 1 - e.left / e.all, sx = x + Math.sin(t / 14) * 3 * u * no;
      stroke(p, 0.3, "#0b0705", 5, () => c.arc(sx, y, R, 0, 7));
      stroke(p, 0.35, "#fff3d9", 1.5, () => c.arc(sx, y, R, 0, 7));
      stroke(p, 0.95, no > 0 ? "#ff8a5c" : "#ffbf66", 3, () => c.arc(sx, y, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f));
    } else if (glint > 0 && glint <= 1) stroke(p, 0.9 * glint, "#fff3d9", 2.5, () => c.arc(x, y, R + (1 - glint) * 7 * u, 0, 7));
  }
  /** The reticle, at `x`,`y` in pixels; `per` is how many pixels a radian is there. */
  reticle(p: Pen, v: SunView, x: number, y: number, per: number, dt: number, t: number) {
    const k = v.kit,
      { c, u } = p;
    const looking = k.arm === "noon" ? k.aim * (1 - k.swap) : 0;
    this.lens += (looking - this.lens) * (1 - Math.exp(-dt * 16));
    if (!isGun(k.arm)) return;
    if (this.lens > 0.02) {
      // Looking through the lens: the edges fall away.
      const R = p.h * 0.4,
        g = c.createRadialGradient(x, y, R * 0.94, x, y, R * 1.5);
      g.addColorStop(0, "#0b070500");
      g.addColorStop(0.12, "#0b0705a8");
      g.addColorStop(1, "#0b0705e8");
      c.globalAlpha = this.lens;
      c.fillStyle = g;
      c.fillRect(0, 0, p.w, p.h);
      stroke(p, this.lens * 0.85, "#d7a55a", 2, () => c.arc(x, y, R * 0.95, 0, 7));
      for (const s of [-1, 1]) stroke(p, this.lens * 0.7, "#ffe2b0", 1.5, () => (c.moveTo(x + s * R * 0.95, y), c.lineTo(x + s * R * 0.72, y)));
    }
    const a = 0.95 * (1 - k.swap) * (k.drink ? 0.25 : 1),
      dry = k.n <= 0,
      colour = dry ? "#ff9a6b" : "#fff3d9",
      r = Math.max((k.arm === "glass" ? 5 : 8) * u, k.sp * per);
    if (a > 0.02) {
      if (k.arm === "glass") {
        for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) stroke(p, a, colour, 2, () => (c.moveTo(x + sx * r, y + sy * r), c.lineTo(x + sx * (r + 7 * u), y + sy * (r + 7 * u))));
      } else {
        stroke(p, a * (1 - this.lens * 0.4), colour, 1.8, () => c.arc(x, y, r, 0, 7));
        stroke(p, a, colour, 1.5, () => (c.moveTo(x, y + r * 0.5), c.lineTo(x, y + r + 9 * u)));
      }
      c.globalAlpha = a;
      c.fillStyle = colour;
      c.beginPath();
      c.arc(x, y, 1.6, 0, 7);
      c.fill();
      // Filling: a ring that closes. For the Long Noon, the next shot from the suns.
      const fill = k.arm === "glass" ? k.load : dry ? k.next : 0;
      if (fill > 0) stroke(p, a, "#ffbf66", 2.5, () => c.arc(x, y, r + 14 * u, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fill));
    }
    const m = this.mark,
      age = m ? (t - m.t) / (m.k === "down" ? 320 : 210) : 1;
    if (m && age < 1) {
      const al = 1 - age * age;
      if (m.k === "no") {
        // Turned away: two flat bars, nothing like a hit.
        for (const s of [-1, 1]) stroke(p, al, "#c9d3cf", 3, () => (c.moveTo(x - 9 * u, y + s * (r + 5 * u)), c.lineTo(x + 9 * u, y + s * (r + 5 * u))));
      } else {
        const big = m.k === "hit" ? 1 : m.k === "head" ? 1.5 : 1.9,
          i = (5 + 4 * age) * u,
          o = i + 7 * u * big;
        for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) stroke(p, al, m.k === "hit" ? "#fff3d9" : m.k === "head" ? "#ffc14d" : "#ff6a3d", 1.6 + big * 0.7, () => (c.moveTo(x + sx * i, y + sy * i), c.lineTo(x + sx * o, y + sy * o)));
      }
    }
  }
  /** Bottom right: what is out and what is left in it. True when it took the place of the discipline. */
  weapons(p: Pen, v: SunView, keys: Bindings | null, x: number, y: number, dt: number, t: number, fight: boolean) {
    const k = v.kit,
      { u } = p;
    if (this.arm !== k.arm || this.had !== k.has.length) {
      if (this.arm) this.armAt = t;
      this.arm = k.arm;
      this.had = k.has.length;
    }
    if (!k.has.length) return false;
    const recent = t - this.armAt < 3600 || (fight && this.armAt < 0);
    if (fight && this.armAt < 0) this.armAt = t;
    this.vis += ((recent ? 1 : 0) - this.vis) * (1 - Math.exp(-dt * (recent ? 12 : 3)));
    if (this.vis > 0.02) {
      // Everything carried, for a moment after anything changes.
      let at = x;
      const all: ArmId[] = ["blade", ...k.has];
      for (const a of [...all].reverse()) {
        const on = a === k.arm;
        p.label(ARM_NAME(a), at, y - 52 * u, 15 * u, this.vis * (on ? 1 : 0.72), "right", on ? "#ffe2ac" : "#e6d2b2");
        p.c.font = "500 " + 15 * u + "px " + FONT;
        at -= p.c.measureText(ARM_NAME(a)).width + 7 * u;
        if (keys && keys.key(a as Action)) at -= cap(p, keys.label(keys.key(a as Action)), at, y - 52 * u, 13 * u, this.vis * (on ? 1 : 0.8), "right");
        at -= 18 * u;
      }
    }
    if (!isGun(k.arm)) return false;
    const g = GUN[k.arm];
    p.label(g.name, x, y + 6 * u, 18 * u, 1, "right");
    const c = p.c,
      top = y - 27 * u;
    let at = x;
    for (let i = g.mag - 1; i >= 0; i--) {
      const full = i < k.n,
        part = i === k.n ? (k.arm === "noon" ? k.next : k.load) : 0;
      if (k.arm === "glass") {
        // Grains.
        at -= 6 * u;
        c.globalAlpha = 0.5;
        c.fillStyle = "#140a06";
        c.fillRect(at - 1.5, top - 1.5, 6 * u + 3, 14 * u + 3);
        c.globalAlpha = full ? 1 : 0.3;
        c.fillStyle = "#ffd48a";
        c.fillRect(at, top, 6 * u, 14 * u);
        if (part) {
          c.globalAlpha = 0.9;
          c.fillRect(at, top + 14 * u * (1 - part), 6 * u, 14 * u * part);
        }
        at -= 4 * u;
      } else {
        // Suns.
        at -= 7 * u;
        const cy = top + 7 * u;
        stroke(p, full ? 1 : 0.55, "#ffd48a", 1.6, () => c.arc(at, cy, 6.5 * u, 0, 7));
        c.globalAlpha = 1;
        c.fillStyle = "#ffd48a";
        c.beginPath();
        if (full) c.arc(at, cy, 6.5 * u, 0, 7);
        else if (part) (c.moveTo(at, cy), c.arc(at, cy, 6.5 * u, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * part));
        c.fill();
        at -= 13 * u;
      }
    }
    if (keys && k.arm === "glass" && k.n < g.mag && !k.load && keys.key("reload")) cap(p, keys.label(keys.key("reload")), at - 4 * u, y - 14 * u, 13 * u, k.n < 3 ? 1 : 0.6, "right");
    return true;
  }
  /** Above the life bar: the flask, and what there is to throw. */
  carried(p: Pen, v: SunView, keys: Bindings | null, x: number, y: number, a: number, t: number) {
    const k = v.kit,
      { u } = p;
    if (a < 0.02 || k.shut) return;
    const item = (act: Action, name: string, n: number, more: number, urge: boolean) => {
      const al = a * (n ? 1 : 0.5) * (urge ? 0.7 + 0.3 * Math.sin(t / 130) : 1);
      if (keys && keys.key(act)) x += cap(p, keys.label(keys.key(act)), x, y, 13 * u, al, "left") + 7 * u;
      const s = name + " " + n;
      p.label(s, x, y, 15 * u, al, "left", urge ? "#ffd0a0" : "#f7e8cb");
      p.c.font = "500 " + 15 * u + "px " + FONT;
      const w = p.c.measureText(s).width;
      if (more > 0) p.bar(x, y + 5 * u, w, more, "#d7a55a", a * 0.7, 2);
      x += w + 20 * u;
    };
    if (k.sips || k.drink) item("drink", "Water", k.sips, k.drink, v.hp < 45 && k.sips > 0);
    if (k.gear) item("throw", GEAR[k.gear].name, k.left, k.left ? 0 : k.more, false);
  }
}

// ——— tips: each one once, when it is first of use ———
/** `arm`: the tip is about this weapon, and leaves when something else is in the hand. */
type Tip = { id: string; arm?: ArmId; keys: string; phone?: string; when: (v: SunView) => boolean };
/** Somebody who has laid the blade down is not a foe any longer. */
export const yielded = (v: SunView, f: { k: string }) => f.k === "valech" && (!!v.props.yield || v.stage === "claim" || v.stage === "record");
const near = (v: SunView, r: number) => v.foes.filter((f) => !yielded(v, f) && f.seen && f.s !== "dead" && f.s !== "under" && f.k !== "dummy" && f.k !== "partner" && Math.hypot(f.x - v.x, f.z - v.z) < r);
export const TIPS: readonly Tip[] = [
  { id: "cut", arm: "blade", keys: "{attack} cuts. Flick the mouse as you click and the blade goes that way.", when: (v) => v.kit.arm === "blade" && near(v, 11).length > 0 },
  { id: "red", keys: "A red cross goes through any guard. {dodge} takes you clear of it. Hold {sides} to choose the side.", phone: "A red cross goes through any guard. Press Dodge. Push the stick to choose the side.", when: (v) => near(v, 5).some((f) => f.tell === 2) },
  { id: "gold", keys: "A gold diamond is a heavy blow. Raise {guard} as it falls, not before, and it opens them wide.", phone: "A gold diamond is a heavy blow. Raise the blade across it as it falls, not before, and it opens them wide.", when: (v) => near(v, 5).some((f) => f.tell === 1) },
  { id: "purple", keys: "A violet wave doesn’t come the way you expect. Watch the ring, not the arm.", when: (v) => near(v, 30).some((f) => f.tell === 3) },
  { id: "late", keys: "Dodge as the ring closes, not before. Time stretches, and your next cut lands harder.", when: (v) => (v.props.dodged ?? 0) > 1 && !v.props.perfect && near(v, 6).length > 0 },
  { id: "guard", keys: "Hold {guard} to block. Press it just as the blow falls and it throws them open.", when: (v) => near(v, 4.5).some((f) => f.s === "wind" && !f.heavy) },
  { id: "drink", keys: "{drink} drinks. Get clear first: a blow spills it.", phone: "Drink is on your phone. Get clear first: a blow spills it.", when: (v) => v.hp < 45 && v.kit.sips > 0 && !near(v, 4).length },
  { id: "glass", arm: "glass", keys: "{attack} fires, {guard} aims, {reload} refills it from the sand. {blade} or {thrust} brings the sword back.", phone: "Point with the phone, press Fire. A real cut brings the sword back.", when: (v) => v.kit.arm === "glass" },
  { id: "noon", arm: "noon", keys: "{guard} looks through the lens. Only sunlight fills it, so make each one count.", phone: "Aim, on your phone, looks through the lens. Only sunlight fills it, so make each one count.", when: (v) => v.kit.arm === "noon" },
  { id: "sink", keys: "{throw} throws a Sinkstone. Hold it to see where it will land.", phone: "Throw is on your phone. Hold it to see where it will land, and let go.", when: (v) => v.kit.gear === "sink" && v.kit.left > 0 && near(v, 16).length > 0 },
  { id: "mirage", keys: "{gear} changes what you throw. A Mirage sends them the wrong way.", phone: "Press the gear’s name on your phone to change it. A Mirage sends them the wrong way.", when: (v) => v.kit.gears.length > 1 && near(v, 16).length > 1 },
  { id: "bar", arm: "blade", keys: "The bar on them is their guard. Cut along it and the blade slides past.", phone: "The bar on them is their guard. Cut along it and the blade slides past.", when: (v) => v.kit.arm === "blade" && near(v, 4).some((f) => f.g !== null) },
  { id: "lock", keys: "{lock} keeps your eyes on one of them. Again for the next.", when: (v) => !v.lock && near(v, 12).length > 1 },
  { id: "light", arm: "blade", keys: "{ability} uses your discipline, {arm} changes weapon, and holding {attack} gathers light for a harder blow.", when: (v) => v.kit.arm === "blade" && v.drawn && near(v, 9).length > 0 && v.sta > 60 },
];
export class Tips {
  private told: Set<string>;
  private tip: Tip | null = null;
  private until = 0;
  private free = 0;
  constructor(raw: string | null) {
    this.told = new Set((raw ?? "").split(" ").filter((s) => TIPS.some((t) => t.id === s)));
  }
  /** The line to show now, still with its slots, or nothing. */
  step(v: SunView, t: number, phone: boolean): string {
    if (this.tip?.arm && t < this.until && v.kit.arm !== this.tip.arm) {
      // Gone before it could be read: it may come again.
      if (this.until - t > 4000) this.told.delete(this.tip.id);
      this.tip = null;
      this.free = t + 800;
    }
    if (this.tip && t < this.until) return (phone ? this.tip.phone : this.tip.keys) ?? "";
    this.tip = null;
    if (t < this.free || v.mission === "lessons" || v.choice || v.card || v.bars > 0.3 || v.phase !== "play") return "";
    const next = TIPS.find((q) => !this.told.has(q.id) && (!phone || q.phone) && q.when(v));
    if (!next) return "";
    this.told.add(next.id);
    this.tip = next;
    this.until = t + 11500;
    this.free = this.until + 5200;
    return (phone ? next.phone : next.keys)!;
  }
  /** Playing on: the clock of a tip doesn't run while the game is paused. */
  wait(ms: number) {
    this.until += ms;
    this.free += ms;
  }
  save() {
    return [...this.told].join(" ");
  }
  forget() {
    this.told.clear();
    this.free = 0;
  }
}

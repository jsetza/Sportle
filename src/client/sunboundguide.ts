/**
 * SUNBOUND: the Helion guide as it is seen. The server says what is next and where; this decides
 * how loudly to say it. One line of words, and a small crystal at the next place that can really be
 * reached: turquoise, two faces, an ivory edge, and its shadow on the ground. It folds away when
 * the thing itself is in reach, turns into a hollow mark at the edge of the screen when it is
 * behind you, and is never drawn solid through stone.
 */
import { clamp, smooth, wrap, type SunView, type V3 } from "../shared/sunbound.ts";
import { NUDGE, amount, type Guide, type GuideMode } from "../shared/sunboundguide.ts";
import { cap, type Pen } from "./sunboundhud.ts";

const LIT = "#5fd8cc",
  DEEP = "#1f8f8a",
  EDGE = "#fff4dc",
  DARK = "#140a06",
  WARN = "#ffb04d";
/** A step has to last this long before it replaces the last one (ms); a warning doesn't wait. */
const SETTLE = 140;
/** Steps that are a way to go, and so can be lost. */
const TRAVEL = new Set(["route", "act", "cut", "hold", "aim"]);
/** With the guide off: what is still said. */
const vital = (s: Guide) => s.k === "danger" || s.k === "beat" || s.k === "down" || (s.k === "act" && s.left !== undefined && !s.at) || (s.k === "steer" && s.t.startsWith("Guard"));
export type Said = { t: string; why: string; a: number; warn: boolean };
type View = Pick<SunView, "x" | "y" | "z" | "guide" | "prompt" | "sub" | "guard" | "goal" | "choice">;
export type Look = {
  project: (x: number, y: number, z: number) => { x: number; y: number; d: number } | null;
  /** How high the ground is under a mark, and whether anything solid stands between it and the eye. */
  floor: (x: number, y: number, z: number) => number;
  hidden: (p: V3) => boolean;
  yaw: number;
  /** Nothing moves by itself. */
  calm: boolean;
  foes: boolean;
  /** What the keys that lean left and right are called; null with a phone in the hand. */
  sides?: readonly [string, string] | null;
  /** From a gun in the air: what is in sight has a sight of its own round it, and only what isn't is pointed at. */
  flown?: boolean;
};

export class Helion {
  mode: GuideMode = "guided";
  /** The step on show, and since when. */
  now: Guide | null = null;
  since = -1e9;
  /** 0 nothing, 1 the place is named, 2 the way to turn is called out. */
  nudge = 0;
  private next = "";
  private nextAt = 0;
  private best = Infinity;
  private quiet = 0;
  private bestAt = 0;
  private asked = -1e9;
  private split: { p: V3; t: number } | null = null;
  private blind = 0;
  private solid = true;
  private lookAt = 0;
  /** Which side the mark at the edge is on, whether it is at the edge at all, and how far it has faded in there. */
  private side = 0;
  private out = false;
  private inAt = 0;

  /** "Show route" was pressed. */
  ask(t: number) {
    this.asked = t;
  }
  /** The world isn't running, or somebody is talking: nobody is lost meanwhile. */
  wait(dt: number) {
    this.bestAt += dt;
    this.quiet += dt;
  }
  get called() {
    return this.asked;
  }
  step(s: View, t: number, dt: number) {
    const g = s.guide;
    if ((g?.id ?? "") !== (this.now?.id ?? "")) {
      if (this.next !== (g?.id ?? "")) (this.next = g?.id ?? ""), (this.nextAt = t);
      if (t - this.nextAt >= SETTLE || g?.k === "danger" || !this.now) {
        const was = this.now;
        // Done, and close by: it splits once and settles where it was.
        if (was?.at && !was.to && Math.hypot(was.at[0] - s.x, was.at[2] - s.z) < 7 && g?.k !== "danger" && was.k !== "danger") this.split = { p: was.at, t };
        this.now = g;
        this.since = t;
        this.best = Infinity;
        this.bestAt = t;
        this.nudge = 0;
      }
    } else {
      this.now = g;
      this.next = g?.id ?? "";
    }
    const n = this.now;
    if (!n?.at) return void (this.nudge = 0);
    const d = Math.hypot(n.at[0] - s.x, n.at[2] - s.z);
    // Listening, aiming, hiding and waiting are not being lost.
    if (s.sub || s.guard || n.quiet || !TRAVEL.has(n.k) || s.prompt || s.choice) this.wait(dt);
    if (d < this.best - 1.5) (this.best = d), (this.bestAt = t);
    const stuck = (t - this.bestAt) / 1000;
    this.nudge = this.mode === "off" || !TRAVEL.has(n.k) ? 0 : stuck > NUDGE.turn ? 2 : stuck > NUDGE.name ? 1 : 0;
  }
  /** The line at the top: what it says, and how strongly. */
  line(s: View, t: number): Said {
    const n = this.now,
      none = { t: "", why: "", a: 0, warn: false };
    if (!n || s.choice || n.k === "choice" || n.k === "auto") return none;
    const asked = t - this.asked < NUDGE.asked * 1000,
      warn = n.k === "danger" || (n.k === "steer" && n.t.startsWith("Guard") && !!n.id.endsWith(":bolt"));
    if (this.mode === "off" && !asked && !vital(n)) return none;
    const age = (t - this.since) / 1000,
      soft = this.mode === "subtle" && !asked && !this.nudge && !vital(n),
      a = soft ? Math.max(clamp(5 - age, 0, 1), n.of !== undefined || n.pct !== undefined || n.left !== undefined ? 0.75 : 0) : 1;
    if (!a) return none;
    // Those who asked for less are given the riddle before the answer.
    const riddle = n.clue && this.mode === "subtle" && !asked && this.nudge < 2,
      words = riddle ? (s.goal?.t ?? n.t) : n.t;
    const bits = [words];
    if (n.of !== undefined && n.of > 0) bits.push(amount(n));
    if (n.pct !== undefined) bits.push(n.pct + "%");
    if (n.left !== undefined) bits.push(n.left + " s");
    const why = [n.why ?? "", (asked || this.nudge || n.to) && n.name && n.name !== words ? sentence(n.name) : ""].filter(Boolean).join(". ");
    return { t: bits.join("  ·  "), why, a, warn };
  }
  /** The crystal, its shadow and whatever it has turned into. */
  draw(p: Pen, s: View, l: Look, t: number, bossy: boolean) {
    this.fall(p, l, t);
    const n = this.now;
    if (!n || s.choice || bossy || n.k === "choice" || n.k === "auto" || n.k === "duel") return;
    const asked = t - this.asked < NUDGE.asked * 1000;
    if (this.mode === "off" && !asked && !vital(n)) return;
    if (n.k === "steer" && /:ring\d/.test(n.id)) this.turn(p, l);
    const riddle = n.clue && this.mode === "subtle" && !asked && this.nudge < 2;
    if (!n.at || riddle) return this.lean(p, n, l);
    const [x, y, z] = n.at,
      d = Math.hypot(x - s.x, z - s.z),
      warn = n.k === "danger",
      loud = asked || this.nudge > 1;
    if (n.k === "fight") {
      // Whoever is in sight has marks of their own. Only somebody out of sight is pointed at.
      const q = l.project(x, y, z);
      if (n.to) this.crystal(p, n, l, d, false, loud, t);
      else if (!q || q.x < 0.02 || q.x > 0.98) this.edge(p, n, l, s, d, false, false);
      return;
    }
    // Quieter: only for a moment when it changes, and never in a fight.
    if (this.mode === "subtle" && !loud && !warn && !this.nudge && (l.foes || (t - this.since) / 1000 > 5) && d < 12) return this.close(p, n, l, d);
    if (this.close(p, n, l, d)) return;
    if (n.k === "steer") this.lean(p, n, l);
    // In reach: the button at the thing itself says the rest.
    if (s.prompt && Math.hypot(s.prompt.x - x, s.prompt.z - z) < 4) return;
    const q = l.project(x, y, z);
    // It leaves the view a little later than it comes back into it, so on the border it doesn't jump to and fro.
    const m = this.out ? 0.075 : 0.02;
    if (!q || q.x < m || q.x > 1 - m || q.y < 0.03) return this.edge(p, n, l, s, d, warn, loud);
    if (this.out) (this.out = false), (this.inAt = t);
    if (l.flown) return void (q.y > 0.97 && this.edge(p, n, l, s, d, warn, loud));
    if (q.y > 0.94 && d < 4) return;
    if (asked) this.trail(p, s, n, l);
    this.crystal(p, n, l, d, warn, loud, t);
  }
  /** Close enough to act on: the crystal folds into a line to cut or a circle to stand in. */
  private close(p: Pen, n: Guide, l: Look, d: number): boolean {
    if (n.ring && (n.k === "hold" || n.k === "fight" || n.k === "danger" || n.k === "aim" || n.k === "cut")) {
      this.ring(p, n, l);
      if (n.k === "hold" && d < n.ring) return true;
    } else if (n.k === "hold" && d < 5) return true;
    if (n.k !== "cut" || n.to || d > 4.2) return false;
    const q = l.project(...n.at!);
    if (!q) return false;
    const c = p.c,
      x = clamp(q.x, 0.08, 0.92) * p.w,
      y = clamp(q.y, 0.16, 0.76) * p.h,
      r = clamp(300 / Math.max(1.6, q.d), 60, 118) * p.u;
    if (n.line === undefined) {
      // Any line will do: four short ticks round it.
      for (const [w, col] of [[6, DARK], [3, EDGE]] as const) {
        c.globalAlpha = 0.95;
        c.lineWidth = w * p.u;
        c.strokeStyle = col;
        c.beginPath();
        for (let i = 0; i < 4; i++) {
          const a = Math.PI / 4 + (i * Math.PI) / 2;
          c.moveTo(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55);
          c.lineTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
        }
        c.stroke();
      }
      return true;
    }
    const cx = Math.cos(n.line),
      sy = -Math.sin(n.line);
    c.lineCap = "round";
    for (const [w, col, dash] of [[8, DARK, 0], [4, LIT, 1], [1.5, EDGE, 0]] as const) {
      c.globalAlpha = 0.9;
      c.lineWidth = w * p.u;
      c.strokeStyle = col;
      c.setLineDash(dash ? [14 * p.u, 9 * p.u] : []);
      c.beginPath();
      c.moveTo(x - cx * r, y - sy * r);
      c.lineTo(x + cx * r, y + sy * r);
      c.stroke();
    }
    c.setLineDash([]);
    c.lineCap = "butt";
    // Which way, when only one will do.
    if (n.lean) this.head(p, x + cx * r * n.lean, y + sy * r * n.lean, Math.atan2(sy * n.lean, cx * n.lean), 13 * p.u, EDGE);
    return true;
  }
  private ring(p: Pen, n: Guide, l: Look) {
    const c = p.c,
      [x, , z] = n.at!,
      N = 44,
      k = n.pct === undefined ? 1 : n.pct / 100,
      pts = Array.from({ length: N + 1 }, (_, i) => {
        const a = (i / N) * Math.PI * 2,
          px = x + Math.sin(a) * n.ring!,
          pz = z - Math.cos(a) * n.ring!;
        return l.project(px, l.floor(px, n.at![1], pz) + 0.08, pz);
      });
    for (const [w, col, part] of [[5, DARK, 1], [2.5, n.k === "danger" ? WARN : DEEP, 1], [3.5, n.k === "danger" ? WARN : LIT, k]] as const) {
      c.globalAlpha = col === DARK ? 0.45 : 0.85;
      c.lineWidth = w * p.u;
      c.strokeStyle = col;
      c.beginPath();
      let pen = false;
      for (let i = 0; i <= N * part; i++) {
        const q = pts[i];
        if (!q || q.x < -1 || q.x > 2) pen = false;
        else pen ? c.lineTo(q.x * p.w, q.y * p.h) : (c.moveTo(q.x * p.w, q.y * p.h), (pen = true));
      }
      c.stroke();
    }
  }
  /** Both hands on a wheel or a dial: what turns it. Which way is for the ticks to say. */
  private turn(p: Pen, l: Look) {
    const x = p.w / 2, y = p.h * 0.7, u = p.u;
    if (l.sides) for (const i of [0, 1] as const) cap(p, l.sides[i], x + (i ? 1 : -1) * 64 * u, y, 24 * u);
    for (const i of [-1, 1]) this.head(p, x + i * (l.sides ? 106 : 90) * u, y - 7 * u, i > 0 ? 0 : Math.PI, 13 * u, LIT);
    p.label(l.sides ? "turn" : "Tilt to turn", x, y, 20 * u, 0.95);
  }
  /** Lean this way: for the ride and the sled, and for a wind. */
  private lean(p: Pen, n: Guide, l: Look) {
    // The strip with the arrow and the box says it for itself.
    if (n.k !== "steer" || !n.lean || Math.abs(n.lean) < 4 || (/:trim\d/.test(n.id) && !n.id.startsWith("r_drop"))) return;
    const s = Math.sign(n.lean),
      k = clamp(Math.abs(n.lean) / 40, 0.35, 1),
      x = p.w / 2 + s * 150 * p.u,
      y = p.h * 0.62;
    for (let i = 0; i < (k > 0.6 ? 3 : 2); i++) this.head(p, x + s * i * 22 * p.u, y, s > 0 ? 0 : Math.PI, 15 * p.u, i ? LIT : EDGE);
    p.label(s > 0 ? "Lean right" : "Lean left", x + s * 20 * p.u, y + 34 * p.u, 16 * p.u, 0.95);
    if (l.sides) cap(p, l.sides[s > 0 ? 1 : 0], x + s * 20 * p.u, y + 62 * p.u, 17 * p.u);
  }
  private head(p: Pen, x: number, y: number, a: number, r: number, colour: string, alpha = 1) {
    const c = p.c;
    c.save();
    c.translate(x, y);
    c.rotate(a);
    c.beginPath();
    c.moveTo(r, 0);
    c.lineTo(-r * 0.6, -r * 0.8);
    c.lineTo(-r * 0.15, 0);
    c.lineTo(-r * 0.6, r * 0.8);
    c.closePath();
    c.globalAlpha = 0.95 * alpha;
    c.lineWidth = 3 * p.u;
    c.strokeStyle = DARK;
    c.stroke();
    c.fillStyle = colour;
    c.fill();
    c.restore();
  }
  private crystal(p: Pen, n: Guide, l: Look, d: number, warn: boolean, loud: boolean, t: number) {
    const q = l.project(...n.at!);
    if (!q) return;
    // Looked for ten times a second: a hidden one is only an outline.
    if (t > this.lookAt) {
      this.lookAt = t + 100;
      this.solid = !l.hidden(n.at!);
    }
    this.blind += ((this.solid ? 0 : 1) - this.blind) * 0.2;
    const c = p.c,
      far = n.to || d > 6,
      size = clamp(190 / Math.max(6, q.d), 7.5, 17) * p.u * (loud ? 1.45 : 1),
      bob = l.calm ? 0 : Math.sin(t / 620) * size * 0.16,
      x = clamp(q.x, 0.04, 0.96) * p.w,
      y = clamp(q.y * p.h, p.h * 0.17, p.h * 0.82) + bob,
      foot = l.project(n.at![0], l.floor(...n.at!) + 0.04, n.at![2]);
    if (foot && foot.y < 0.98 && foot.y * p.h > y + size && this.solid) {
      c.globalAlpha = 0.42;
      c.fillStyle = DARK;
      c.beginPath();
      c.ellipse(foot.x * p.w, foot.y * p.h, size * 0.95, size * 0.3, 0, 0, 7);
      c.fill();
    }
    this.gem(p, x, y, size, warn ? WARN : LIT, warn ? "#b5641a" : DEEP, this.solid ? 1 : 0, 0);
    if (loud && !l.calm) {
      c.globalAlpha = 0.6 * (1 - ((t / 900) % 1));
      c.strokeStyle = EDGE;
      c.lineWidth = 2 * p.u;
      c.beginPath();
      c.arc(x, y, size * (1.4 + 1.6 * ((t / 900) % 1)), 0, 7);
      c.stroke();
    }
    if (far) p.label(Math.round(d) + " m" + (n.to ? " " + n.to : ""), x, y - size * 1.75, 15 * p.u, 0.95);
    if (this.nudge && n.name) p.label(sentence(n.name), x, y - size * 1.75 - 19 * p.u, 16 * p.u, 1, "center", "#c9f4ec");
  }
  /** Two faces, one lit and one in shade, with a light edge. Open it is an outline; `apart` pulls the halves away. */
  private gem(p: Pen, x: number, y: number, r: number, lit: string, deep: string, solid: number, apart: number, a = 1) {
    const c = p.c,
      w = r * 0.62;
    for (const s of [-1, 1]) {
      const ox = x + s * apart;
      c.beginPath();
      c.moveTo(ox, y - r * 1.25);
      c.lineTo(ox + s * w, y - r * 0.12);
      c.lineTo(ox, y + r * 1.25);
      c.closePath();
      c.globalAlpha = a * 0.75;
      c.lineWidth = 4.5 * p.u;
      c.strokeStyle = DARK;
      c.lineJoin = "round";
      c.stroke();
      if (solid) {
        c.globalAlpha = a;
        c.fillStyle = s < 0 ? lit : deep;
        c.fill();
      }
      c.globalAlpha = a * (solid ? 0.95 : 0.8);
      c.lineWidth = 1.6 * p.u;
      c.strokeStyle = solid ? EDGE : lit;
      c.stroke();
    }
  }
  /** It has been done: two halves part and settle into the ground. */
  private fall(p: Pen, l: Look, t: number) {
    const s = this.split;
    if (!s) return;
    const k = (t - s.t) / 700;
    if (k >= 1 || this.mode === "off") return void (this.split = null);
    const y = l.floor(...s.p),
      q = l.project(s.p[0], l.calm ? s.p[1] : s.p[1] + (y + 0.15 - s.p[1]) * smooth(0, 1, k), s.p[2]);
    if (!q || q.x < 0 || q.x > 1 || q.y > 1) return;
    const r = clamp(190 / Math.max(6, q.d), 7.5, 17) * p.u;
    this.gem(p, q.x * p.w, q.y * p.h, r * (1 - 0.35 * k), LIT, DEEP, 1, l.calm ? r * 0.4 : r * (0.2 + 1.1 * k), 1 - smooth(0.55, 1, k));
  }
  /** Behind you, or off to a side: a hollow shape at the edge, and which way to turn. */
  private edge(p: Pen, n: Guide, l: Look, s: View, d: number, warn: boolean, loud: boolean) {
    const a = wrap(Math.atan2(n.at![0] - s.x, -(n.at![2] - s.z)) - l.yaw),
      // Straight behind, either side is as good: it stays on the one it is on until the other is plainly shorter.
      side = !this.out || !this.side || Math.abs(a) < Math.PI - 0.7 ? (a < 0 ? -1 : 1) : this.side,
      x = side < 0 ? 34 * p.u : p.w - 34 * p.u,
      y = p.h * 0.5,
      c = p.c,
      r = (loud ? 17 : 13) * p.u;
    if (!this.out || side !== this.side) this.inAt = performance.now();
    this.out = true;
    this.side = side;
    const shown = clamp((performance.now() - this.inAt) / 260, 0, 1);
    if (l.flown && Math.abs(a) < 0.6) {
      const q = l.project(...n.at!), up = !q || q.y < 0.5, Y = up ? p.h * 0.17 : p.h * 0.8;
      this.gem(p, p.w / 2, Y, r, LIT, DEEP, 0, 0);
      this.head(p, p.w / 2, Y + (up ? -17 : 17) * p.u, up ? -Math.PI / 2 : Math.PI / 2, 8 * p.u, EDGE);
      return p.label(up ? "Look up" : "Look down", p.w / 2 + 20 * p.u, Y + 5 * p.u, 15 * p.u, 1, "left");
    }
    this.gem(p, x, y, r, warn ? WARN : LIT, DEEP, 0, 0, shown);
    this.head(p, x + side * 17 * p.u, y, side > 0 ? 0 : Math.PI, 8 * p.u, EDGE, shown);
    const align = side < 0 ? "left" : "right",
      tx = x - side * 20 * p.u;
    p.label(Math.abs(a) > 2.2 ? "Behind you" : side < 0 ? "Turn left" : "Turn right", tx, y - 2 * p.u, (loud ? 19 : 15) * p.u, shown, align);
    if (d > 4) p.label(Math.round(d) + " m" + (n.to ? " " + n.to : ""), tx, y + 17 * p.u, 14 * p.u, 0.9 * shown, align);
    if (loud && !l.calm) {
      c.globalAlpha = (0.4 + 0.12 * Math.sin(performance.now() / 700)) * shown;
      c.strokeStyle = EDGE;
      c.lineWidth = 3 * p.u;
      c.beginPath();
      c.arc(x, y, r * 2, 0, 7);
      c.stroke();
    }
  }
  /** Asked for: a few small lights on the ground, from your feet toward it. */
  private trail(p: Pen, s: View, n: Guide, l: Look) {
    const [x, y, z] = n.at!,
      d = Math.hypot(x - s.x, z - s.z),
      c = p.c;
    for (let k = 3; k < Math.min(d - 1, 27); k += 3) {
      const px = s.x + ((x - s.x) / d) * k,
        pz = s.z + ((z - s.z) / d) * k,
        f = l.floor(px, s.y + (y - s.y) * (k / d) + 0.6, pz),
        q = l.project(px, f + 0.06, pz);
      if (!q || q.y > 1) continue;
      const r = clamp(46 / q.d, 2, 7) * p.u;
      c.globalAlpha = 0.85 * (1 - k / 32);
      c.fillStyle = DARK;
      c.beginPath();
      c.ellipse(q.x * p.w, q.y * p.h, r * 1.5, r * 0.75, 0, 0, 7);
      c.fill();
      c.fillStyle = LIT;
      c.beginPath();
      c.ellipse(q.x * p.w, q.y * p.h, r, r * 0.5, 0, 0, 7);
      c.fill();
    }
  }
}
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** What a page that has never heard of the guide starts with: whoever asked for a bare screen keeps one. */
export const firstMode = (old: { immersive?: unknown; guide?: unknown }): GuideMode => (old.guide === "subtle" || old.guide === "off" || old.guide === "guided" ? old.guide : old.immersive === true ? "subtle" : "guided");
/** Sounds that mean something, in words, for anyone who can't hear them. */
export const CAPTIONS: Readonly<Record<string, string>> = {
  alarm: "A horn", "alarm:far": "A horn, far off", "drum:bell": "A bell under the water", lever: "Iron gives way", "lever:sluice": "The sluice grinds open", quake: "The ground shakes", tapped: "Water in the pipes", "cue:tapped": "Two taps", "cue:railtap": "A child taps the railing, twice", "cue:platetap": "Tavi taps back, twice", "cue:seabell": "A bell on the wall: they are about to fire", "cue:gunlock": "The gun locks forward", "cue:drain": "Water runs out of the square", "cue:birdwhistle": "A clay bird whistles in the wind", "cue:buckles": "Two rows of buckles open", "cue:train": "A train, coming fast",
  "cue:citybell0": "Brine's bell", "cue:citybell1": "Leth's bell", "cue:citybell2": "Old Stair's bell", "cue:citybell3": "Coil's bell", "cue:citybell4": "Varo's bell", "cue:citybell5": "Breakwater's bell",
};
export const caption = (k: string, t?: string) => CAPTIONS[k + (t ? ":" + t : "")] ?? CAPTIONS[k] ?? "";

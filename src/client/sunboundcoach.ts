/**
 * SUNBOUND: the best move, drawn. A faint arrow round the middle of the view for which way, and
 * under it the key and one or two words. It is only as plain as it is urgent, and it says nothing
 * the eye isn't already looking at. What to say is the server's (sunboundadvice.ts).
 */
import { clamp, type SunView } from "../shared/sunbound.ts";
import { sideOf, urgency, wordsOf, type Advice, type Move } from "../shared/sunboundadvice.ts";
import { bearing } from "./sunboundmove.ts";
import { cap, type Pen } from "./sunboundhud.ts";
import type { Action, Bindings } from "./sunboundkeys.ts";

const KEY: Record<Move, Action> = { dodge: "dodge", run: "sprint", guard: "guard", cut: "attack", drink: "drink", back: "sprint", refill: "reload" };
const STEP: readonly Action[] = ["forward", "right", "back", "left"];
const TONE: Record<Move, string> = { dodge: "#ffd9b8", run: "#ffd9b8", guard: "#ffe7ab", cut: "#fff6e2", drink: "#c8efe6", back: "#dfe6ee", refill: "#f7e8cb" };

export class Coach {
  private tip: Advice | null = null;
  private vis = 0;
  private turn = 0;
  private left = 0;
  /** Which move, and since when: a new one comes in with a small step forward. */
  private since = 0;
  private said = "";
  /** Not taken away before it can be read: until when, and what comes next has to wait this long too. */
  private until = 0;
  clear() {
    this.tip = null;
    this.vis = 0;
  }
  /** `y`: where the words stand. `keys` is null when a phone is in the hand. */
  draw(p: Pen, v: SunView, yaw: number, keys: Bindings | null, dt: number, t: number, calm: boolean) {
    const next = v.advice ?? null, fresh = !next || next.k + next.why !== this.said, stay = this.tip && fresh && this.vis > 0.3;
    // A word that has only just come up is not pushed out by another, unless that one is urgent.
    const now = stay && next && t < this.since + 700 && urgency(next) < 0.7 ? this.tip : next;
    if (now) this.until = Math.max(this.since + 2800, t + 1500);
    if (now) {
      if (now.k + now.why !== this.said || this.vis < 0.05) (this.since = t), (this.said = now.k + now.why);
      this.tip = now;
    }
    const a = this.tip;
    const up = !!now || t < this.until;
    this.vis += ((up ? 1 : 0) - this.vis) * (1 - Math.exp(-dt * (now ? 16 : 3.5)));
    if (!a || this.vis < 0.02) return;
    const { c, u, w, h } = p, strong = a.first ? 1 : urgency(a), al = this.vis * clamp(0.42 + 0.5 * strong, 0, 0.92), tone = TONE[a.k], pop = calm ? 0 : Math.max(0, 1 - (t - this.since) / 160);
    const x = w / 2, y = h * 0.695, big = a.first ? 1.3 : 1;
    if (a.x !== undefined && a.z !== undefined) {
      const to = bearing(yaw, a.x, a.z), fresh = this.vis < 0.2;
      // It turns to follow the head, and never the long way round.
      this.turn = fresh ? to : this.turn + Math.atan2(Math.sin(to - this.turn), Math.cos(to - this.turn)) * (1 - Math.exp(-dt * 20));
      const r = (104 + (calm ? 0 : 7 * Math.sin(t / 130)) - 16 * pop) * u * big, s = 15 * u * big, nudge = 0.62;
      c.save();
      c.translate(x, h / 2);
      // Lying in the picture's own perspective: an arrow back is nearer, not lower.
      c.scale(1, 0.72);
      c.rotate(this.turn);
      for (const [i, k] of [[0, 1], [1, 0.45]] as const) for (const [wide, col, m] of [[8, "#160c07", 0.7], [4.2, tone, 1]] as const) {
        c.globalAlpha = al * k * m;
        c.strokeStyle = col;
        c.lineWidth = wide * u * big;
        c.lineJoin = c.lineCap = "round";
        c.beginPath();
        const o = -r + i * s * 0.95;
        c.moveTo(-s, o + s * nudge);
        c.lineTo(0, o);
        c.lineTo(s, o + s * nudge);
        c.stroke();
      }
      c.restore();
    }
    const size = 21 * u * big * (1 + 0.12 * pop), word = wordsOf(a, yaw);
    // The keys to the left of the word, the way they are pressed: a direction, then the move.
    const list: string[] = [];
    if (keys) {
      const side = a.x === undefined ? null : STEP[sideOf(yaw, a.x, a.z!)];
      for (const act of [side, KEY[a.k]]) { const k = act && keys.key(act); if (k) list.push(keys.label(k)); }
    }
    // Words and keys carry a little dark of their own: bright sand is behind them as often as night.
    const wide = 150 * u * big, dark = c.createRadialGradient(0, 0, 0, 0, 0, wide);
    dark.addColorStop(0, "#120a0699");
    dark.addColorStop(0.55, "#120a0655");
    dark.addColorStop(1, "#120a0600");
    c.save();
    c.translate(x - (keys ? 34 * u * big : 0), y - 6 * u);
    c.scale(1, 0.2);
    c.globalAlpha = al;
    c.fillStyle = dark;
    c.fillRect(-wide, -wide, wide * 2, wide * 2);
    c.restore();
    c.font = "600 " + size + "px sans-serif";
    let at = x - c.measureText(word).width / 2 - 14 * u;
    p.label(word, x, y, size, al, "center", tone);
    for (const k of list.reverse()) at -= cap(p, k, at, y - 1 * u, 15 * u * big, al, "right") + 6 * u;
    // How long there is: a line under the word that runs out.
    if (a.t !== undefined && a.t < 1.6) {
      this.left = now ? a.t : this.left;
      const len = 58 * u * big * clamp(this.left / 1.2, 0, 1);
      c.globalAlpha = al;
      c.strokeStyle = tone;
      c.lineCap = "round";
      c.lineWidth = 3 * u;
      c.beginPath();
      c.moveTo(x - len, y + 12 * u);
      c.lineTo(x + len, y + 12 * u);
      c.stroke();
      c.lineCap = "butt";
    }
    c.globalAlpha = 1;
  }
}

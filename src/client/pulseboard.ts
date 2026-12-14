import {
  chart,
  pointAt,
  lengthMs,
  radius,
  type Note,
  type Point,
} from "../shared/pulsecharts.ts";
import { clamp, hue, grades, type State, type Pad } from "../shared/pulse.ts";
import { beatMs, parts, tracks } from "../shared/pulsetracks.ts";
const tau = Math.PI * 2;
export function layout(w: number, h: number, count: number, i: number) {
  const cols = count === 1 ? 1 : 2,
    rows = count < 3 ? 1 : 2;
  const width = w / cols,
    height = (h - 110) / rows;
  return {
    x: width * ((i % cols) + 0.5),
    y: 87 + height * (Math.floor(i / cols) + 0.55),
    sx: width * 0.41,
    sy: height * 0.385,
    width,
    height,
  };
}
export class Board {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  sheets: Note[][] = [];
  epoch = 0;
  paths = new Map<string, Point[]>();
  constructor(c: HTMLCanvasElement) {
    this.canvas = c;
    this.ctx = c.getContext("2d")!;
  }
  draw(s: State, now: number, desktop?: Point, reduced = false) {
    const elapsed = now - s.start,
      c = this.ctx,
      w = innerWidth,
      h = innerHeight,
      ratio = Math.min(devicePixelRatio, 2);
    if (
      this.canvas.width !== Math.round(w * ratio) ||
      this.canvas.height !== Math.round(h * ratio)
    ) {
      this.canvas.width = Math.round(w * ratio);
      this.canvas.height = Math.round(h * ratio);
    }
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, w, h);
    if (this.epoch !== s.start) {
      this.epoch = s.start;
      this.paths.clear();
      this.sheets = s.players.map((p, i) => chart(s, s.mode === 5 ? i : 0));
    }
    function circle(x: number, y: number, r: number, color: string, line = 0) {
      c.beginPath();
      c.arc(x, y, r, 0, tau);
      if (line) {
        c.lineWidth = line;
        c.strokeStyle = color;
        c.stroke();
      } else {
        c.fillStyle = color;
        c.fill();
      }
    }
    function label(
      str: string,
      x: number,
      y: number,
      size = 17,
      color = "white",
    ) {
      c.font = "800 " + size + "px system-ui";
      c.textAlign = "center";
      c.fillStyle = color;
      c.fillText(str, x, y);
    }
    const beat = beatMs(s.song, s.speed),
      progress = clamp(elapsed / lengthMs(s), 0, 1);
    c.fillStyle = "#a885ff";
    c.fillRect(0, 65, w * progress, 3);
    const team =
      s.mode === 5
        ? " · Team " + s.players.reduce((sum, p) => sum + p.stats.score, 0)
        : "";
    if (w > (s.mode === 5 ? 1120 : 920))
      label(
        tracks[s.song].name +
          " · " +
          Math.round(tracks[s.song].bpm * s.speed * 10) / 10 +
          " BPM" +
          team,
        w / 2,
        37,
        15,
      );
    s.players.forEach((p, i) => {
      const box = layout(w, h, s.players.length, i),
        { x, y, sx, sy, width, height } = box;
      const size = Math.min(sx, sy),
        r = Math.max(17, size * radius(s.level) * 0.72),
        color = hue[i];
      c.save();
      c.translate(x, y);
      c.beginPath();
      c.rect(-width / 2, -height * 0.55, width, height);
      c.clip();
      c.fillStyle = "#05071baa";
      c.fillRect(-width / 2 + 9, -height * 0.55, width - 18, height - 6);
      const st = p.stats;
      label(
        p.name +
          (s.mode === 5 ? " / " + parts[i] : "") +
          "    " +
          st.score.toLocaleString() +
          "    ×" +
          st.combo +
          (p.pads.some((q) => !q.connected) ? " · offline" : ""),
        0,
        -height * 0.55 + 23,
        Math.max(12, Math.min(20, width / 29)),
        color,
      );
      for (const u of [-0.51, 0, 0.51])
        for (const v of [-0.49, 0, 0.49])
          circle(u * sx, v * sy, 3, "#ffffff48");
      const sheet = this.sheets[i];
      for (let j = sheet.length - 1; j >= 0; j--) {
        const n = sheet[j],
          dt = n.t - elapsed;
        if (elapsed < n.show || dt < -n.duration - 170) continue;
        const u = clamp((elapsed - n.show) / (n.t - n.show), 0, 1),
          travel = 1 - u;
        const pos = pointAt(n, -dt / (n.duration || 1)),
          X = pos.x * sx * (reduced ? 1 : 1 - 0.16 * travel),
          Y = pos.y * sy - (reduced ? 0 : travel * travel * sy * 0.32);
        const tint = s.dual ? hue[n.hand] : n.duration ? "#ffda88" : color;
        c.globalAlpha = clamp(u * 1.8, 0.12, 1);
        if (n.kind === "Flow" || n.kind === "Orbit" || n.kind === "Sustain") {
          for (let k = 0; k <= 32; k++) {
            const a = pointAt(n, k / 32);
            circle(a.x * sx, a.y * sy, k % 4 ? 2 : 4, tint);
          }
          const a = pointAt(n, 0.17);
          const next = pointAt(n, 0.19);
          c.save();
          c.translate(a.x * sx, a.y * sy);
          c.rotate(Math.atan2((next.y - a.y) * sy, (next.x - a.x) * sx));
          label("›", 0, 6, 24);
          c.restore();
        }
        const ghost = n.kind === "Echo" && dt > beat * 0.8;
        if (ghost) {
          c.globalAlpha = 0.6;
          label("ECHO", X, Y - 1.4 * r, 12, tint);
          if (Math.abs(dt - beat * 1.5) < 90) circle(X, Y, r * 1.3, "white", 4);
        }
        circle(X, Y, r + travel * r * 0.96, tint, 2);
        circle(X, Y, r, "#111430ec");
        circle(X, Y, r, dt < 0 ? "white" : tint, 4);
        if (n.duration && dt < 0) {
          c.beginPath();
          c.arc(
            X,
            Y,
            r * 0.76,
            -Math.PI / 2,
            -Math.PI / 2 + tau * clamp(-dt / n.duration, 0, 1),
          );
          c.strokeStyle = "white";
          c.lineWidth = 4;
          c.stroke();
        }
        if (n.kind === "Burst")
          label(n.dx === 1 ? "→" : "←", X, Y + 7, 25, tint);
        else circle(X, Y, r * 0.18, tint);
        if (u > 0.54)
          label(
            (s.dual ? (n.hand ? "R · " : "L · ") : "") +
              (n.kind === "Silence" ? "FREEZE" : n.kind.toUpperCase()),
            X,
            Y + r + 17,
            12,
            tint,
          );
        c.globalAlpha = 1;
      }
      for (const q of p.pads) {
        const v = q.id === "desktop" && desktop ? desktop : q;
        const path = this.paths.get(q.id) || [];
        path.push({ x: v.x * sx, y: v.y * sy });
        if (path.length > (reduced ? 3 : 14)) path.shift();
        this.paths.set(q.id, path);
        const ink = s.dual
          ? hue[q.hand]
          : [color, "#ffe18a", "#ff8ce1", "#9ab6ff"][p.skin];
        c.lineCap = "round";
        for (let k = 1; k < path.length; k++) {
          const a = path[k - 1],
            b = path[k];
          c.globalAlpha = k / path.length;
          c.strokeStyle = ink;
          c.lineWidth = 3 + (10 * k) / path.length + Math.abs(q.roll) * 4;
          c.beginPath();
          c.moveTo(a.x, a.y);
          c.lineTo(b.x, b.y);
          c.stroke();
        }
        c.globalAlpha = 1;
        const last = path.at(-1)!;
        // The stream tip is a small masked performer. Its fins follow wrist roll.
        c.save();
        c.translate(last.x, last.y);
        c.rotate(q.roll * 1.2);
        const span = 20 + q.intensity * 13;
        c.fillStyle = ink;
        for (const side of [-1, 1]) {
          c.beginPath();
          c.moveTo(0, 8);
          c.lineTo(side * span, -5 - 4 * p.skin);
          c.lineTo(side * 11, -4);
          c.fill();
        }
        circle(0, 0, 14, ink);
        if (p.skin === 1) circle(0, -17, 6, ink, 2);
        if (p.skin === 2)
          for (const side of [-1, 1]) circle(side * 10, -12, 6, ink);
        if (p.skin === 3)
          for (let j = -1; j <= 1; j++)
            circle(j * 8, -15 + Math.abs(j) * 3, 4, "white");
        c.restore();
        if (!reduced && now - st.at < 420 && st.last >= 0 && st.last < 3) {
          const age = (now - st.at) / 420;
          c.globalAlpha = 1 - age;
          const count = 8 + 4 * p.skin;
          for (let j = 0; j < count; j++) {
            const theta = (j * tau) / count + age * p.skin;
            const dist = 21 + age * (38 + 14 * (j % 2));
            circle(
              last.x + Math.cos(theta) * dist,
              last.y + Math.sin(theta) * dist,
              2 + (j % 3),
              ink,
              p.skin === 2 ? 1 : 0,
            );
          }
          c.globalAlpha = 1;
        }
        circle(last.x, last.y, 10, "#140e30");
        for (const side of [-1, 1])
          circle(last.x + 4 * side, last.y, 2.4, "white");
        if (p.skin > 0) circle(last.x, last.y, 20, ink, 2);
      }
      if (now - st.at < 520 && st.last >= 0)
        label(
          grades[st.last] +
            (st.delta
              ? " " + (st.delta > 0 ? "+" : "") + st.delta + " ms"
              : ""),
          0,
          height * 0.39,
          20,
          st.last === 3 ? "#ff9fba" : "#ffdf87",
        );
      if (elapsed < -950)
        label("Get ready · " + Math.ceil(-elapsed / 1000), 0, 0, 26);
      c.restore();
    });
  }
}

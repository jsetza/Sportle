/**
 * SUNBOUND: what an enemy's wind-up looks like on the screen. Four signals, each with its own
 * colour and its own sign, so nothing depends on colour alone; the word DODGE and a closing ring
 * for the ones that must be; and the small mark that says whether a dodge is ready.
 */
import { DODGE, clamp, type SunEvent, type SunView, type Tell } from "../shared/sunbound.ts";
import { bearing } from "./sunboundmove.ts";
import { cap, type Pen } from "./sunboundhud.ts";
import type { Bindings } from "./sunboundkeys.ts";

export type WarnOptions = { /** 2 everything, 1 only what must be dodged, 0 nothing. */ warn: number; /** The closing ring. */ timing: boolean; palette: string };
export const PALETTES: Record<string, readonly [string, string, string, string]> = {
  usual: ["#fff1d2", "#ffc233", "#ff4a30", "#c08bff"],
  // Told apart by people who see red and green alike: they differ in lightness as well.
  clear: ["#ffffff", "#ffe14d", "#ff7a00", "#58b4ff"],
};
export const tellColour = (palette: string, t: Tell) => (PALETTES[palette] ?? PALETTES.usual)[t];
/** The same as light in the world (linear, brighter than white). */
export function tellLight(palette: string, t: Tell, k = 6): [number, number, number] {
  const c = tellColour(palette, t),
    n = (i: number) => (parseInt(c.slice(i, i + 2), 16) / 255) ** 2.2 * k;
  return [n(1), n(3), n(5)];
}
/** Circle, diamond, cross, wave. */
export function sign(c: CanvasRenderingContext2D, t: Tell, x: number, y: number, r: number) {
  c.beginPath();
  if (t === 0) c.arc(x, y, r * 0.8, 0, 7);
  else if (t === 1) {
    c.moveTo(x, y - r);
    c.lineTo(x + r, y);
    c.lineTo(x, y + r);
    c.lineTo(x - r, y);
    c.closePath();
  } else if (t === 2) {
    c.moveTo(x - r * 0.8, y - r * 0.8);
    c.lineTo(x + r * 0.8, y + r * 0.8);
    c.moveTo(x + r * 0.8, y - r * 0.8);
    c.lineTo(x - r * 0.8, y + r * 0.8);
  } else {
    c.moveTo(x - r, y + r * 0.3);
    c.bezierCurveTo(x - r * 0.5, y - r * 1.2, x - r * 0.1, y - r * 0.6, x, y);
    c.bezierCurveTo(x + r * 0.1, y + r * 0.6, x + r * 0.5, y + r * 1.2, x + r, y - r * 0.3);
  }
}
const WHY: Record<string, string> = { wait: "Not yet", breath: "Out of breath", hurt: "Stunned", air: "Feet off the ground" };

export class Warnings {
  private no = { at: -1e9, why: "" };
  private slip = -1e9;
  private pip = 0;
  note(e: SunEvent, t: number) {
    if (e.k === "refuse") this.no = { at: t, why: WHY[e.t ?? ""] ?? "" };
    if (e.k === "evade") this.slip = t;
  }
  /** `project` gives screen fractions. */
  draw(p: Pen, v: SunView, project: (x: number, y: number, z: number) => { x: number; y: number; d: number } | null, yaw: number, opt: WarnOptions, keys: Bindings | null, t: number) {
    const c = p.c,
      u = p.u;
    c.lineCap = "round";
    let must: { in: number; a: number } | null = null;
    const late = Math.min(0.12, v.lag / 2000);
    for (const f of v.foes) {
      if (f.tell === undefined || f.in === undefined || f.s === "dead") continue;
      const mine = f.at === v.seat || !v.friends.length,
        far = Math.hypot(f.x - v.x, f.z - v.z),
        near = far < (f.area ?? 0) + 2.2 || (f.tell === 3 && far < 34) || far < 6.5;
      if (!near || f.at === -1 || (!mine && !(f.area && f.wide && f.wide > 3))) continue;
      const left = Math.max(0, f.in - late);
      if (f.tell === 2 && (!must || left < must.in)) must = { in: left, a: 1 };
      if (opt.warn < 1 || (opt.warn < 2 && f.tell !== 2)) continue;
      const col = tellColour(opt.palette, f.tell);
      const s = project(f.x, f.y + 1.2, f.z);
      if (!s || s.x < 0.02 || s.x > 0.98) {
        // From outside the picture: its sign at the edge, on the side it comes from.
        const a = bearing(yaw, f.x - v.x, f.z - v.z),
          sd = Math.sin(a) < 0 ? -1 : 1,
          x = sd < 0 ? 40 * u : p.w - 40 * u,
          y = p.h * (0.5 + 0.16 * (1 - Math.cos(a))),
          z = (13 + 9 * f.f) * u;
        c.globalAlpha = 0.6 + 0.4 * f.f;
        c.fillStyle = col;
        c.beginPath();
        c.moveTo(x + sd * z, y);
        c.lineTo(x - sd * z * 0.5, y - z);
        c.lineTo(x - sd * z * 0.5, y + z);
        c.fill();
        c.strokeStyle = col;
        c.lineWidth = 3 * u;
        sign(c, f.tell, x - sd * z * 1.6, y, 8 * u);
        c.stroke();
        continue;
      }
      const x = s.x * p.w,
        y = s.y * p.h,
        r = clamp((250 * u) / s.d, 18, 120);
      // The sign rides above the head, dark behind so it reads against bright sand.
      const head = project(f.x, f.y + (f.k === "stalker" ? 1.5 : f.k === "furnace" || f.k === "guardian" ? 3.25 : 2.35), f.z),
        sx = head ? head.x * p.w : x,
        sy = head ? Math.max(26 * u, head.y * p.h - 8 * u) : y - r * 1.4,
        size = clamp(r * 0.2, 8, 15) * (0.85 + 0.35 * f.f);
      for (const [w, colour, a] of [[6, "#140a06", 0.6], [3, col, 1]] as const) {
        c.globalAlpha = a * (0.55 + 0.45 * f.f);
        c.strokeStyle = colour;
        c.lineWidth = w * u;
        sign(c, f.tell, sx, sy, size);
        c.stroke();
      }
      if (opt.timing && mine && f.tell !== 0 && left < 0.95) this.ring(p, x, y, r * 0.95, left, col, 0.75);
    }
    // The best move says it already, with the way to go (sunboundcoach.ts).
    if (must && opt.warn > 0 && !v.dodge && v.advice?.k !== "dodge") {
      const x = p.w / 2,
        y = p.h * 0.7,
        soon = clamp(1.2 - must.in, 0, 1);
      if (must.in < 1.05) {
        if (opt.timing) this.ring(p, x, y, 40 * u, must.in, tellColour(opt.palette, 2), 0.95);
        p.label("DODGE", x, y + 7 * u, 20 * u, 0.5 + 0.5 * soon, "center", "#fff1e0");
        const k = keys?.key("dodge");
        if (k) cap(p, keys!.label(k), x, y + 66 * u, 15 * u, 0.9);
      }
    }
    c.lineCap = "butt";
    // A perfect one: what it opened, while it is open.
    if (v.counter > 0) {
      p.label("Counter", p.w / 2, p.h * 0.62, 22 * u, clamp(v.counter * 3, 0, 1), "center", "#dff2ff");
      p.bar(p.w / 2 - 44 * u, p.h * 0.62 + 9 * u, 88 * u, v.counter / DODGE.counter, "#dff2ff", 0.9, 3 * u);
    } else if (t - this.slip < 900) p.label("Perfect dodge", p.w / 2, p.h * 0.62, 20 * u, 1 - (t - this.slip) / 900, "center", "#dff2ff");
  }
  /** A ring that closes on a smaller one. Where they meet is the last good moment. */
  private ring(p: Pen, x: number, y: number, r: number, left: number, colour: string, a: number) {
    const c = p.c,
      hot = left <= DODGE.perfect + 0.03;
    c.globalAlpha = a * 0.5;
    c.strokeStyle = colour;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.stroke();
    c.globalAlpha = a;
    c.strokeStyle = hot ? "#ffffff" : colour;
    c.lineWidth = hot ? 5 : 3;
    c.beginPath();
    c.arc(x, y, r * (1 + 1.9 * Math.max(0, left - DODGE.perfect * 0.5)), 0, 7);
    c.stroke();
  }
  /** Ready, filling, or refused and why: a small mark beside the bars. */
  ready(p: Pen, v: SunView, x: number, y: number, a: number, t: number) {
    const c = p.c,
      u = p.u,
      since = t - this.no.at,
      shake = since < 260 ? Math.sin(since / 14) * 4 * u * (1 - since / 260) : 0,
      full = v.wait <= 0,
      dry = v.sta < DODGE.cost * 0.5;
    this.pip += ((full && !dry ? 1 : 0) - this.pip) * 0.2;
    const al = Math.max(a, since < 900 ? 1 : 0);
    if (al < 0.02) return;
    c.lineWidth = 2.5 * u;
    c.strokeStyle = "#1a0d08";
    c.globalAlpha = al * 0.6;
    c.beginPath();
    c.arc(x + shake, y, 9 * u, 0, 7);
    c.stroke();
    c.strokeStyle = dry ? "#b5694a" : full ? "#ffe2ac" : "#e08a3c";
    c.globalAlpha = al;
    c.beginPath();
    c.arc(x + shake, y, 9 * u, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(1 - v.wait / DODGE.cool, 0, 1));
    c.stroke();
    if (full && !dry) {
      c.fillStyle = "#ffe2ac";
      c.globalAlpha = al * this.pip;
      c.beginPath();
      c.arc(x + shake, y, 4 * u, 0, 7);
      c.fill();
    }
    if (since < 900 && this.no.why) p.label(this.no.why, x + 18 * u, y + 5 * u, 15 * u, 1 - since / 900, "left", "#ffd0a0");
  }
}

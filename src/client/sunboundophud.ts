/**
 * SUNBOUND, Reenacted: what the assault on Orris writes on the glass. The heat of the twin gun, the
 * two needles of the descent lane, the planet's name, the result when it is over, and the report of
 * what it cost. Nothing here decides anything: every number comes from the server's picture.
 */
import { clamp, lerp, smooth, type SunView, type V3 } from "../shared/sunbound.ts";
import { ARMY, FATES, type Count } from "../shared/sunboundarmy.ts";
import { PORT } from "../shared/sunboundshore.ts";
import { standOf } from "../shared/sunboundworld.ts";
import type { Pen } from "./sunboundhud.ts";

const INK = "#f7e8cb", WHITE = "#fffaf0", HOT = "#ff8a4a", CLEAR = "#bfe6ff";
type Spot = { x: number; y: number } | null;
type Seen = { x: number; y: number; d: number } | null;
/** Where on the picture the ground just taken is, if it is in it. */
export function heldOver(v: SunView, project: (p: V3) => Seen): Seen {
  const place = v.mission === "r_shore" && v.card && v.props.heldAt !== undefined ? v.card[1] ?? "" : "", p = standOf(v.mission), at = !p ? null : /WALL/.test(place) ? { ...PORT.customs, y: 11 } : /YARD/.test(place) ? { ...PORT.shutter, y: 9 } : /BATTERY/.test(place) ? { ...PORT.spindle, y: 27 } : null, s = at && p ? project([p.x + at.x, p.gy + at.y, p.z + at.z]) : null;
  return s && s.x > 0.22 && s.x < 0.78 && s.y > 0.12 && s.y < 0.6 ? s : null;
}

export class OperationHud {
  /** Round the sight: how hot the gun is, and that it is breathing. */
  heat(p: Pen, v: SunView, x: number, y: number, t: number) {
    if (v.kit.arm !== "helion") return;
    const { c, u } = p, k = clamp(v.kit.load, 0, 1), r = 30 * u;
    c.save();
    c.lineCap = "round";
    c.globalAlpha = 0.28;
    c.strokeStyle = INK;
    c.lineWidth = 2 * u;
    c.beginPath();
    c.arc(x, y, r, Math.PI * 0.68, Math.PI * 1.32);
    c.stroke();
    if (k > 0.01) {
      c.globalAlpha = v.kit.vent ? 0.55 + 0.4 * Math.sin(t / 60) : 0.95;
      c.strokeStyle = v.kit.vent || k > 0.8 ? HOT : INK;
      c.lineWidth = 3.5 * u;
      c.beginPath();
      c.arc(x, y, r, Math.PI * 1.32 - Math.PI * 0.64 * k, Math.PI * 1.32);
      c.stroke();
    }
    c.restore();
    if (v.kit.vent) p.label("Venting", x - r - 12 * u, y + 5 * u, 15 * u, 0.95, "right", HOT);
  }
  /** Round what there is to shoot: four corners, open enough to see it through. */
  prey(p: Pen, x: number, y: number, r: number) {
    const { c, u } = p, R = clamp(r, 15 * u, 90 * u), k = R * 0.42;
    c.save();
    c.lineCap = "round";
    for (const [wide, col] of [[4.5, "#04070c"], [2, CLEAR]] as const) {
      c.globalAlpha = 0.85;
      c.lineWidth = wide * u;
      c.strokeStyle = col;
      c.beginPath();
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) (c.moveTo(x + sx * R, y + sy * (R - k)), c.lineTo(x + sx * R, y + sy * R), c.lineTo(x + sx * (R - k), y + sy * R));
      c.stroke();
    }
    c.restore();
  }
  /** The name, beside the sight, once the way down is open. */
  named(p: Pen, v: SunView, x: number, y: number) {
    const at = v.props.named;
    if (v.mission !== "r_drop" || v.stage !== "breach" || at === undefined) return;
    const s = v.st - at, a = smooth(0, 0.25, s) * (1 - smooth(1.8, 2.2, s));
    if (a > 0.01) p.label("ORRIS", x + 54 * p.u, y + 11 * p.u, 34 * p.u, a, "left", WHITE);
  }
  /** On the windscreen: the lane to be in, and two white needles to bring together inside it. */
  needles(p: Pen, v: SunView, calm: boolean) {
    const { pull = 0, mark = 0, band = 0.2, hold = 0, wave = 0, waveAt = 0 } = v.props;
    if (wave >= 3) return;
    const { c, u, w, h } = p, x = w / 2, y = h * 0.52, span = 250 * u, soon = clamp(v.st - waveAt + 1.4, 0, 1), a = 0.35 + 0.6 * soon, on = Math.abs(pull - mark) < band,
      at = (k: number) => x + clamp(k, -1.15, 1.15) * span;
    c.save();
    c.shadowColor = "#04070c";
    c.shadowBlur = 7 * u;
    // The lane goes away from you: gates that get smaller, leaning the way the next push will send you.
    const next = [1, -1, 1][wave] ?? 0;
    for (let i = 0; i < 4; i++) {
      const k = ((i + (calm ? 0 : (v.time / 700) % 1)) % 4) / 4, s = lerp(1, 0.16, 1 - (1 - k) ** 2), W = span * (0.35 + band) * s, H = 92 * u * s, gx = at(pull) + next * 26 * u * (1 - s), gy = y - 40 * u * (1 - s);
      c.globalAlpha = a * 0.5 * smooth(0, 0.2, k) * (1 - 0.6 * k);
      c.strokeStyle = CLEAR;
      c.lineWidth = Math.max(1, 2.2 * u * s);
      c.beginPath();
      for (const d of [-1, 1]) (c.moveTo(gx + d * (W - 16 * u * s), gy - H), c.lineTo(gx + d * W, gy - H), c.lineTo(gx + d * W, gy + H), c.lineTo(gx + d * (W - 16 * u * s), gy + H));
      c.stroke();
    }
    // The upper needle is where the wind has her; the lower one is your own hands.
    const needle = (k: number, up: number, wide: number) => {
      const X = at(k);
      c.beginPath();
      c.moveTo(X, y + up * 5 * u);
      c.lineTo(X - wide, y + up * 30 * u);
      c.lineTo(X, y + up * 86 * u);
      c.lineTo(X + wide, y + up * 30 * u);
      c.closePath();
      c.fill();
    };
    c.globalAlpha = a;
    c.fillStyle = WHITE;
    needle(pull, -1, 5 * u);
    needle(mark, 1, on ? 7 * u : 5 * u);
    if (on && hold > 0) {
      c.strokeStyle = WHITE;
      c.lineWidth = 3 * u;
      c.beginPath();
      c.moveTo(at(pull) - 60 * u * clamp(hold, 0, 1), y);
      c.lineTo(at(pull) + 60 * u * clamp(hold, 0, 1), y);
      c.stroke();
    }
    c.restore();
  }
  /** Ground held, written over the place itself. True when it has been written there. */
  held(p: Pen, v: SunView, at: Spot) {
    const s = v.st - (v.props.heldAt ?? -99), card = v.card;
    if (v.mission !== "r_shore" || !card || !at || s > 2.4) return false;
    const a = smooth(0, 0.2, s) * (1 - smooth(2, 2.4, s));
    p.label(card[0] ?? "", at.x, at.y - 26 * p.u, 17 * p.u, a, "center", INK);
    p.label(card.slice(1).join("  •  "), at.x, at.y, 26 * p.u, a, "center", WHITE);
    return true;
  }
  /** Over the planet, when all six have answered. */
  won(p: Pen, v: SunView, r: number) {
    const a = smooth(3.9, 4.5, r) * (1 - smooth(7.5, 8, r)), { u } = p;
    if (a < 0.01) return;
    p.label("ORRIS TAKEN", p.w / 2, p.h * 0.8, 46 * u, a, "center", WHITE);
    p.label("6/6 cities  •  " + (v.props.ships !== undefined ? v.props.ships + "/100" : ""), p.w / 2, p.h * 0.8 + 38 * u, 22 * u, a, "center", INK);
  }
}

const SAID: Record<(typeof FATES)[number], string> = { fit: "Standing", wounded: "Wounded", captured: "Captured", withdrawn: "Withdrawn", lost: "Lost" };
/** The report: both sides, all thousand of each, and the ships. Every row adds up. */
export const reportRows = (us: Count, them: Count, ships: number): [string, string, string][] => [
  ["", "Free Companies", "Crown of Iron"],
  ...FATES.map((f): [string, string, string] => [SAID[f], String(us[f]), String(them[f])]),
  ["Altogether", String(ARMY.side), String(ARMY.side)],
  ...(ships ? [["Ships still flying or landed", ships + " of 100", ""] as [string, string, string]] : []),
];

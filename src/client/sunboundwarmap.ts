/**
 * SUNBOUND: the war map. Who holds which part of Veyra, the missions, and what the player carries:
 * skills and blades. It edits the save held by this browser; the server checks it when a mission
 * starts, so nothing here can hand out more than was earned.
 */
import { clamp } from "../shared/sunbound.ts";
import { GEAR, GUN } from "../shared/sunboundarms.ts";
import { CAMPAIGNS, afterOf, campaignOf, missionOf, routeOf, unlocked, type Save } from "../shared/sunboundstory.ts";
import { shipsLeft } from "../shared/sunboundoperation.ts";
import { drawOrris } from "./sunboundorrismap.ts";
import { height } from "../shared/sunboundworld.ts";
import { BLADES, FACTIONS, REGIONS, SKILLS, WORLDS, bladeOf, freed, has, holderOf, marksLeft, ownsBlade, standing, type FactionId, type Region } from "../shared/sunboundwar.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, words = "", cls = "") => {
  const e = document.createElement(tag);
  if (words) e.textContent = words;
  if (cls) e.className = cls;
  return e;
};
export const clock = (t: number) => Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
const FONT = '"Avenir Next", Avenir, "Segoe UI", "Helvetica Neue", Roboto, system-ui, sans-serif';
/** The part of Veyra the map shows, in metres. */
const VIEW = { x0: -7300, z0: -4100, w: 10400, h: 6400 };
let relief: HTMLCanvasElement | null = null;
function ink() {
  if (relief) return relief;
  const W = 260,
    H = Math.round((W * VIEW.h) / VIEW.w),
    d = VIEW.w / W;
  relief = document.createElement("canvas");
  relief.width = W;
  relief.height = H;
  const p = relief.getContext("2d")!,
    img = p.createImageData(W, H);
  const at = new Float32Array((W + 1) * (H + 1));
  for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) at[j * (W + 1) + i] = height(VIEW.x0 + i * d, VIEW.z0 + j * d);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const h = at[j * (W + 1) + i],
        s = clamp(0.5 + ((h - at[j * (W + 1) + i + 1]) * 1.3 + (h - at[(j + 1) * (W + 1) + i]) * 0.8) / d, 0, 1),
        o = (j * W + i) * 4;
      img.data[o] = 48 + 118 * s;
      img.data[o + 1] = 28 + 78 * s;
      img.data[o + 2] = 18 + 44 * s;
      img.data[o + 3] = 255 * clamp(Math.min(i, j, W - i, H - j) / 16, 0, 1);
    }
  p.putImageData(img, 0, 0);
  return relief;
}
/**
 * Where each region's name goes: below, above or beside its mark, whichever touches no other name
 * and no other mark. `at` gives a mark's place on a map `w` by `h`, `half` half the width of a name.
 */
export function namePlaces(at: (r: Region) => [number, number], half: (name: string) => number, w: number, h: number) {
  type Box = [number, number, number, number];
  const meet = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3],
    marks = REGIONS.map((r): Box => { const [x, y] = at(r); return [x - 18, y - 18, x + 18, y + 18]; }),
    names: Box[] = [];
  return REGIONS.map((r, i) => {
    const [x, y] = at(r),
      k = half(r.name),
      boxOf = (q: readonly [number, number]): Box => [q[0] - k - 5, q[1] - 14, q[0] + k + 5, q[1] + 14],
      cost = (q: readonly [number, number]) => {
        const b = boxOf(q);
        return [...names, ...marks].filter((o) => meet(b, o)).length + (meet(b, marks[i]) ? 3 : 0) + (b[1] < 0 || b[3] > h ? 5 : 0);
      };
    const tries = ([[0, 37], [0, -35], [k + 24, 1], [-k - 24, 1]] as const).map(([dx, dy]) => [clamp(x + dx, k + 8, w - k - 8), y + dy] as const),
      best = tries.reduce((a, q) => (cost(q) < cost(a) ? q : a));
    names.push(boxOf(best));
    return best;
  });
}
function draw(save: Save) {
  const c = $<HTMLCanvasElement>("warMap"),
    p = c.getContext("2d")!;
  p.clearRect(0, 0, c.width, c.height);
  p.imageSmoothingEnabled = true;
  p.drawImage(ink(), 0, 0, c.width, c.height);
  const X = (x: number) => ((x - VIEW.x0) / VIEW.w) * c.width,
    Y = (z: number) => ((z - VIEW.z0) / VIEW.h) * c.height;
  p.textBaseline = "middle";
  p.font = "500 23px " + FONT;
  const places = namePlaces((r) => [X(r.x), Y(r.z)], (name) => p.measureText(name).width / 2, c.width, c.height);
  const next = routeOf(save.c).find((m) => !save.done[m.id] && unlocked(save, m.id));
  REGIONS.forEach((r, i) => {
    const x = X(r.x),
      y = Y(r.z),
      ours = holderOf(save, r) === "free",
      now = r.by && r.by === next?.id;
    p.globalAlpha = r.by || ours ? 1 : 0.6;
    p.lineWidth = 5;
    p.strokeStyle = ours ? "#ffe2ac" : "#d8452c";
    p.fillStyle = "#d8452c";
    p.beginPath();
    // Hollow sun for the free, closed sun for the Throne: shape as well as colour.
    p.arc(x, y, 13, ours ? -0.9 : 0, ours ? 4.6 : 7);
    p.stroke();
    if (!ours) p.fill();
    if (now) {
      p.lineWidth = 2;
      p.strokeStyle = "#fff1d6";
      p.beginPath();
      p.arc(x, y, 24, 0, 7);
      p.stroke();
    }
    p.textAlign = "center";
    p.shadowColor = "#0a0605";
    p.shadowBlur = 9;
    p.fillStyle = ours ? "#ffe9c4" : "#f0b9a2";
    p.fillText(r.name, ...places[i]);
    p.shadowBlur = 0;
  });
  p.globalAlpha = 1;
  c.setAttribute("aria-label", "Map of Veyra. " + REGIONS.map((r) => r.name + ": " + (holderOf(save, r) === "free" ? "free" : "held by the Throne")).join(". "));
}
const MOOD = (n: number) => (n >= 3 ? "sworn to you" : n === 2 ? "with you" : n === 1 ? "warming to you" : n === 0 ? "waiting to see" : "against you");
/** Two ways lead on from the governor's toll: which one the story waits for, and which it doesn't. */
const ROLE: Record<string, string> = { back: "Continue the campaign", mirrors: "Optional • Reopen the daylight road" };
export function warMap(save: Save, start: (id: string) => void, changed: () => void) {
  draw(save);
  drawOrris(save, $<HTMLCanvasElement>("orrisMap"), $("orrisLine"));
  const again = () => (changed(), warMap(save, start, changed));
  const box = $("missionList"),
    focus = (document.activeElement as HTMLElement | null)?.dataset;
  const was = focus?.mission ?? focus?.skill ?? focus?.blade;
  box.textContent = "";
  let act = "";
  const road = routeOf(save.c);
  $("warCampaign").textContent = CAMPAIGNS[campaignOf(save)].name + ": " + CAMPAIGNS[campaignOf(save)].title;
  for (const m of road) {
    if (m.act !== act) box.append(el("h3", (act = m.act)));
    const b = el("button"),
      d = save.done[m.id],
      open = unlocked(save, m.id);
    b.append(el("strong", m.name), el("em", d ? "Best " + clock(d.t) : ""), el("small", [ROLE[m.id], afterOf(save.c, m.id) ? "After " + (missionOf(afterOf(save.c, m.id)!)?.name ?? "") : ""].filter(Boolean).join(" · ")), el("span", open ? m.line : m.kind));
    b.disabled = !open;
    b.dataset.mission = m.id;
    b.onclick = () => start(m.id);
    box.append(b);
  }
  const held = freed(save);
  $("warLine").textContent = held ? `${held} of ${REGIONS.length} regions of Veyra ${held === 1 ? "is" : "are"} free.` : "The Throne holds every part of Veyra.";
  const worlds = $("worlds");
  worlds.textContent = "";
  for (const w of WORLDS) {
    const open = unlocked(save, w.by),
      li = el("li", "", open ? "open" : "");
    li.append(el("b", w.name), el("span", w.line + (open ? "" : " Not reached yet.")));
    worlds.append(li);
  }
  const st = standing(save),
    fac = $("factions");
  fac.textContent = "";
  for (const id of Object.keys(FACTIONS) as FactionId[]) fac.append(el("dt", FACTIONS[id].name), el("dd", id === "throne" ? (st.throne > 0 ? "some of its soldiers would rather go home" : st.throne < 0 ? "afraid of you" : "hunting you") : MOOD(st[id])));
  const left = marksLeft(save),
    sk = $("skills");
  $("marks").textContent = left ? `${left} skill ${left === 1 ? "point" : "points"} to spend. Choose again whenever you like.` : "Finish missions to earn skill points. Choose again whenever you like.";
  sk.textContent = "";
  for (const s of SKILLS) {
    const on = has(save, s.id),
      b = el("button", "", on ? "on" : "");
    b.append(el("strong", s.name), el("em", on ? "Learned" : ""), el("span", s.note));
    b.dataset.skill = s.id;
    b.setAttribute("aria-pressed", String(on));
    b.disabled = !on && !left;
    b.onclick = () => {
      save.skills = on ? save.skills!.filter((q) => q !== s.id) : [...(save.skills ?? []), s.id];
      again();
    };
    sk.append(b);
  }
  const bl = $("blades");
  bl.textContent = "";
  for (const q of BLADES) {
    const own = ownsBlade(save, q.id),
      on = bladeOf(save.blade).id === q.id,
      b = el("button", "", on ? "on" : "");
    b.append(el("strong", q.name), el("em", on ? "In hand" : own ? "" : "From " + (missionOf(q.from ?? "")?.name ?? "")), el("span", q.note));
    b.dataset.blade = q.id;
    b.setAttribute("aria-pressed", String(on));
    b.disabled = !own;
    b.onclick = () => {
      if (q.id === BLADES[0].id) delete save.blade;
      else save.blade = q.id;
      again();
    };
    bl.append(b);
  }
  $<HTMLInputElement>("unlockAll").checked = !!save.all;
  if (was) document.querySelector<HTMLElement>(`[data-mission="${was}"],[data-skill="${was}"],[data-blade="${was}"]`)?.focus({ preventScroll: true });
}
/** What finishing a mission just changed, in a few plain sentences. */
export function spoils(save: Save, id: string): string[] {
  const out: string[] = [];
  const r = REGIONS.find((q) => q.by === id),
    b = BLADES.find((q) => q.from === id),
    p = save.picks ?? {};
  if (r) out.push(id === "back" ? "The deep sand lets you pass." : r.name + " is free.");
  if (id === "master") out.push(p.oath === "claim" ? "You claimed the ring: two skill points, and fewer friends." : "You returned the blade: a Thalari fighter will stand with you.");
  if (id === "shadow") out.push(p.water === "caravan" ? "The Iron Caravan holds the wells. Their healers follow your banner." : "The Thalari hold the wells. One more of them will fight for you.");
  if (id === "banners") out.push(p.garrison === "fear" ? "Word of the garrison travels. Throne soldiers lose their footing sooner." : "The garrison went home. One stayed, and asked for a spear.");
  if (id === "siege") out.push(p.governor === "blade" ? "Vashkar is dead. Nobody will say who gave the order." : "Vashkar will stand trial at the wells.");
  if (id === "garden") out.push(p.names === "release" ? "Five lanterns are on the water." : "You carry five names.");
  if (id === "blades") out.push(p.teacher === "end" ? "Ilsabet Orrin is dead." : "Ilsabet Orrin walks out of the ring beside you.");
  if (b) out.push("New blade: " + b.name + ".");
  for (const g of Object.values(GUN)) if (g.from === id) out.push("New gun: " + g.name + ".");
  for (const g of Object.values(GEAR)) if (g.from === id) out.push("New gear: " + g.name + ".");
  if (id === "r_shore") out.push("The port is held. The way up is open.");
  if (id === "r_crown" && save.war) out.push(`Orris is taken. ${shipsLeft(save.war)} of 100 ships are still flying or landed.`);
  if (id === "mirrors") out.push("The Long Noon fills twice as fast.");
  const n = marksLeft(save);
  if (n) out.push(n + (n === 1 ? " skill point" : " skill points") + " to spend on the war map.");
  return out;
}

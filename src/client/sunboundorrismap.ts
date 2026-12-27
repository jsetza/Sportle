/**
 * SUNBOUND, Reenacted: Orris on the war map. Three things and no more: the way down through the
 * storm, the three parts of the port, and the six cities. It reads the save and changes nothing;
 * the original's worlds and the nine marks on Veyra are drawn elsewhere and know nothing of it.
 */
import { campaignOf, type Save } from "../shared/sunboundstory.ts";
import { CITIES } from "../shared/sunboundshore.ts";
import { shipsLeft, type Operation } from "../shared/sunboundoperation.ts";
import { isSpire } from "../shared/sunboundspire.ts";
import { endingId } from "../shared/sunbounddawn.ts";

const FONT = '"Avenir Next", Avenir, "Segoe UI", "Helvetica Neue", Roboto, system-ui, sans-serif',
  OURS = "#ffe2ac", THEIRS = "#d8452c", INK = "#ffe9c4", FAINT = "#f0b9a2";
/** What the page may say of Orris: which of the ten places are held, and how it stands in one line. */
export function orrisOf(save: Save) {
  const taken = !!save.war?.o, now: Operation | undefined = save.at?.o, op = taken ? save.war : now;
  const port = op?.p ?? "", down = taken || !!save.done.r_drop || !!(save.at && ["r_shore", "r_crown"].includes(save.at.m)), wall = taken || !!save.done.r_shore || !!port || save.at?.m === "r_crown" || (save.at?.m === "r_shore" && ["port", "return"].includes(save.at.s));
  const places = [
    { name: "Approach corridor", held: down },
    { name: "Customs wall", held: wall }, { name: "Fleet yard", held: taken || port.includes("y") }, { name: "Cliff battery", held: taken || port.includes("b") },
    ...CITIES.map((c, i) => ({ name: c.name, held: taken || (op?.n ?? 0) > i })),
  ];
  const back = save.done.r_line && taken ? { open: "Given back. Each city keeps its own key.", exile: "Given back, by an order you could have refused.", hollow: "The flag is down. Everybody is still copying your hand.", sun: "Yours. A hundred ships over it again." }[endingId(save.picks?.crown, save.picks?.people)] : "";
  const line = taken ? `Orris taken: six of six cities, ${shipsLeft(save.war!)} of 100 ships still flying or landed. ${back}`.trim()
    : down ? `The fleet is through. ${places.slice(1, 4).filter((p) => p.held).length} of 3 districts of the port held.` : "Orris: a hundred ships are on their way.";
  const tower = !taken && save.at?.m === "r_shore" && isSpire(save.at.s);
  return { places, taken, line: tower ? "The port is held, all of it. Something has stood up out of the sea wall behind the rail: Stormspire." : line };
}
/** Draws it, or hides it: only the second campaign has one. */
export function drawOrris(save: Save, c: HTMLCanvasElement, line: HTMLElement) {
  const on = campaignOf(save) === "reenacted";
  c.hidden = line.hidden = !on;
  if (!on) return;
  const { places, line: words } = orrisOf(save), p = c.getContext("2d")!, W = c.width, H = c.height;
  line.textContent = words;
  c.setAttribute("aria-label", "Map of Orris. " + places.map((q) => q.name + ": " + (q.held ? "held by the Free Companies" : "held by the Crown")).join(". "));
  p.clearRect(0, 0, W, H);
  const sky = p.createLinearGradient(0, 0, W * 0.4, H);
  sky.addColorStop(0, "#07090f");
  sky.addColorStop(1, "#1b2229");
  p.fillStyle = sky;
  p.fillRect(0, 0, W, H);
  // Above the weather on the left; the coast runs down the middle, the plateau and its crater lie to the right.
  for (let i = 0; i < 70; i++) { const x = (i * 97.3) % 300, y = (i * 53.7) % 200; p.globalAlpha = 0.25 + ((i * 7) % 10) / 18; p.fillStyle = "#dfe6f2"; if (x + y < 330) p.fillRect(x, y, 2, 2); }
  p.globalAlpha = 1;
  const land = p.createLinearGradient(400, 0, W, 0);
  land.addColorStop(0, "#2d2b28");
  land.addColorStop(1, "#5b3423");
  p.fillStyle = land;
  p.beginPath();
  p.moveTo(505, 0);
  p.bezierCurveTo(400, 90, 455, 160, 400, 235);
  p.bezierCurveTo(360, 300, 430, 350, 372, H);
  p.lineTo(W, H);
  p.lineTo(W, 0);
  p.fill();
  p.strokeStyle = "#8b8a80";
  p.lineWidth = 2;
  p.stroke();
  const mid = [785, 205] as const, R = [150, 118] as const;
  p.strokeStyle = "#2a1811";
  p.lineWidth = 16;
  p.beginPath();
  p.ellipse(mid[0], mid[1], R[0] * 0.55, R[1] * 0.55, 0, 0, 7);
  p.stroke();
  // The way down: a dashed line through the opening in the weather.
  const down = places[0].held;
  p.strokeStyle = "#8f9dad";
  p.globalAlpha = 0.6;
  p.lineWidth = 3;
  for (const r of [46, 58, 71]) { p.beginPath(); p.ellipse(222, 150, r, r * 0.42, -0.5, 0.5, 5.6); p.stroke(); }
  p.globalAlpha = 1;
  p.strokeStyle = down ? OURS : THEIRS;
  p.lineWidth = 5;
  p.setLineDash(down ? [] : [12, 11]);
  p.beginPath();
  p.moveTo(56, 44);
  p.quadraticCurveTo(200, 120, 384, 262);
  p.stroke();
  p.setLineDash([]);
  const text = (s: string, x: number, y: number, held: boolean, align: CanvasTextAlign = "center") => { p.font = "500 23px " + FONT; p.textAlign = align; p.textBaseline = "middle"; p.shadowColor = "#0a0605"; p.shadowBlur = 9; p.fillStyle = held ? INK : FAINT; p.fillText(s, x, y); p.shadowBlur = 0; };
  /** Hollow for what is held, filled for the Crown's: the shapes the map of Veyra uses. */
  const mark = (x: number, y: number, held: boolean, square = false) => {
    p.lineWidth = 5;
    p.strokeStyle = held ? OURS : THEIRS;
    p.fillStyle = THEIRS;
    p.beginPath();
    if (square) p.rect(x - 11, y - 11, 22, 22);
    else p.arc(x, y, 12, held ? -0.9 : 0, held ? 4.6 : 7);
    p.stroke();
    if (!held) p.fill();
  };
  text(places[0].name, 150, 226, down);
  [[446, 236], [418, 336], [430, 286]].forEach(([x, y], i) => { mark(x, y, places[i + 1].held, true); text(places[i + 1].name, x + 24, y, places[i + 1].held, "left"); });
  const all = places.slice(4).every((q) => q.held);
  CITIES.forEach((city, i) => {
    const q = places[4 + i], x = mid[0] + Math.sin(city.a) * R[0], y = mid[1] - Math.cos(city.a) * R[1];
    if (q.held) { p.strokeStyle = OURS; p.globalAlpha = 0.75; p.lineWidth = 3; p.beginPath(); p.moveTo(...mid); p.lineTo(x, y); p.stroke(); p.globalAlpha = 1; }
    mark(x, y, q.held);
    const side = Math.sin(city.a);
    text(q.name, x + (Math.abs(side) > 0.3 ? Math.sign(side) * 24 : 0), y + (Math.abs(side) > 0.3 ? 0 : -Math.sign(Math.cos(city.a)) * 30), q.held, Math.abs(side) > 0.3 ? (side > 0 ? "left" : "right") : "center");
  });
  mark(mid[0], mid[1], all);
  text("High Orris", mid[0], mid[1] + 32, all);
}

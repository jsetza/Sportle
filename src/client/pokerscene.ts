/**
 * Sportle Poker's 3D view: an original neon lounge on the shared Scene renderer (lighting, bloom,
 * box/blob builders, capsule characters, sounds). An oval felt table, capsule players on stools in
 * up to eight seats, chip stacks, bets in front of each seat, the pot, card backs, the dealer
 * button, and a glowing ring under the seat to act. Card faces and seat panels are crisp HTML laid
 * over the table by the page (src/client/poker.ts) using `project()`.
 *
 * The scene draws only what the snapshot it's given contains: on the TV that is public state, so
 * hidden cards are drawn as backs and never exist on this page.
 */
import { Scene, camera, palette } from "./scene.ts";
import { calm, SURF } from "./surfaces.ts";
import type { Lighting } from "./renderer.ts";
import { MAX_SEATS, suitOf } from "../shared/poker.ts";
import type { Card, PokerView, SeatView } from "../shared/poker.ts";

type V = number[];
const lin = (c: V): [number, number, number] => [c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2];
const unit = (x: number, y: number, z: number): [number, number, number] => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
/** Table: an oval, felt top at TABLE_Y. */
export const RX = 2.35,
  RZ = 1.3,
  TABLE_Y = 0.8;
/** Seat angles (degrees from the far side, clockwise seen from above); the front stays open for the camera. */
const ANGLES = [-150, -112, -68, -24, 24, 68, 112, 150];
const rad = (d: number) => (d * Math.PI) / 180;
/** A point on the table ring at seat `i`, `k` = 1 the rail, < 1 toward the middle, > 1 outside. */
export function seatPoint(i: number, k: number): [number, number] {
  const a = rad(ANGLES[i]);
  return [Math.sin(a) * RX * k, -Math.cos(a) * RZ * k];
}
/** Board card slots along the middle of the table. */
export const boardPoint = (i: number): [number, number] => [(i - 2) * 0.36, -0.05];
const SEAT_COLORS: V[] = [
  [0.33, 0.66, 0.98],
  [0.95, 0.35, 0.55],
  [0.98, 0.72, 0.25],
  [0.4, 0.85, 0.55],
  [0.72, 0.48, 0.98],
  [0.98, 0.5, 0.25],
  [0.3, 0.85, 0.9],
  [0.92, 0.92, 0.95],
];
export const seatColor = (i: number) => SEAT_COLORS[i % SEAT_COLORS.length];
const NEON_PINK: V = [1, 0.25, 0.75],
  NEON_CYAN: V = [0.2, 0.95, 1];
const FELT: V = [0.06, 0.36, 0.3],
  FELT2: V = [0.05, 0.3, 0.26],
  RAIL: V = [0.16, 0.08, 0.1],
  WOOD: V = [0.36, 0.2, 0.12];
/** Chip colours by value (play chips only). */
const CHIP = [
  { v: 500, c: [0.55, 0.25, 0.75] },
  { v: 100, c: [0.1, 0.1, 0.12] },
  { v: 25, c: [0.15, 0.6, 0.3] },
  { v: 5, c: [0.85, 0.2, 0.25] },
  { v: 1, c: [0.95, 0.95, 0.95] },
];
const LIGHT: Lighting = {
  sky: lin([0.05, 0.03, 0.09]),
  fogNear: 9,
  fogFar: 26,
  sunDir: unit(0.2, -1, -0.3),
  sunColor: [0.25, 0.2, 0.35],
  skyAmb: [0.16, 0.12, 0.22],
  groundAmb: [0.05, 0.03, 0.06],
  spots: [
    { pos: [0, 4.2, 0], dir: [0, -1, 0], color: [2.4, 2.1, 1.7], inner: 26, outer: 44, range: 9 },
    { pos: [-3.2, 3.4, 2.5], dir: unit(0.7, -1, -0.5), color: [0.9, 0.3, 0.8], inner: 25, outer: 50, range: 9 },
    { pos: [3.2, 3.4, 2.5], dir: unit(-0.7, -1, -0.5), color: [0.25, 0.75, 0.95], inner: 25, outer: 50, range: 9 },
  ],
  exposure: 1.1,
  bloom: 0.35,
};
type Fly = { from: V; to: V; at: number; dur: number; amount: number; card?: boolean };

export class PokerScene extends Scene {
  poker: PokerView | null = null;
  reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  /** Latest view-projection and canvas size (for HTML overlays). */
  vp: number[] = [];
  lastFrameAt = 0;
  cam: { eye: V; target: V; fov: number } | null = null;
  flies: Fly[] = [];
  prevBets = new Map<number, number>();
  prevHand = -1;
  prevBoard = 0;
  prevResult = -1;
  resultAt = 0;
  prevTurn = -1;
  prevActionN = new Map<number, number>();
  /** Someone's hand lies along the bottom of the screen: the table sits lower and closer in what is left. */
  low = false;
  /** Seat on this screen to keep at the front (the phone's compact view does not use the scene). */
  onTurn: (seat: number) => void = () => {};
  build() {
    this.vertices = [];
    this.fxv = [];
    this.mat = [0.15, 0, 0, 0];
    this.lounge();
    this.gl.setStatic(new Float32Array(this.vertices));
    this.vertices = [];
    this.gl.setStaticFx(new Float32Array(0));
    this.mat = [0.15, 0, 0, 0];
  }
  update(v: PokerView | any) {
    const p = v as PokerView;
    const now = performance.now();
    const old = this.poker;
    // New hand: cards fly from the dealer to each seat.
    if (p.handNo !== this.prevHand && p.street === "preflop") {
      this.prevHand = p.handNo;
      this.prevBets.clear();
      let k = 0;
      for (const s of p.seats)
        if (s?.inHand) {
          const [x, z] = seatPoint(s.seat, 0.72);
          this.flies.push({ from: [0, TABLE_Y + 0.02, 0.55], to: [x, TABLE_Y + 0.02, z], at: now + k * 90, dur: 380, amount: 0, card: true });
          k++;
        }
      this.cardSound(k);
    }
    // Bets: chips slide from the stack to the bet line; at the end of a street, into the pot.
    for (const s of p.seats) {
      if (!s) continue;
      const was = this.prevBets.get(s.seat) ?? 0;
      if (s.bet > was) {
        const [x0, z0] = seatPoint(s.seat, 0.86),
          [x1, z1] = seatPoint(s.seat, 0.58);
        this.flies.push({ from: [x0, TABLE_Y, z0], to: [x1, TABLE_Y, z1], at: now, dur: 320, amount: s.bet - was });
        this.chipSound();
      } else if (s.bet === 0 && was > 0 && old && old.handNo === p.handNo) {
        const [x1, z1] = seatPoint(s.seat, 0.58);
        this.flies.push({ from: [x1, TABLE_Y, z1], to: [0, TABLE_Y, 0.35], at: now, dur: 420, amount: was });
      }
      this.prevBets.set(s.seat, s.bet);
      // A sound per action.
      if (s.last && s.last.n !== this.prevActionN.get(s.seat)) {
        this.prevActionN.set(s.seat, s.last.n);
        if (old && s.last.kind === "check") this.click(1800, 4, 0.05, 0.22, "bandpass");
        if (old && s.last.kind === "fold") this.click(700, 0.8, 0.12, 0.1, "lowpass");
        if (old && s.last.kind === "allin") this.tone(220, 660, 0.4, 0.07, "sawtooth");
      }
    }
    if (p.board.length > this.prevBoard) this.cardSound(p.board.length - this.prevBoard);
    this.prevBoard = p.board.length;
    if (p.result && p.result.hand !== this.prevResult) {
      this.prevResult = p.result.hand;
      this.resultAt = now;
      setTimeout(() => this.winTune(), 500);
    }
    if (p.toAct !== this.prevTurn) {
      this.prevTurn = p.toAct;
      if (p.toAct >= 0) this.onTurn(p.toAct);
    }
    this.poker = p;
    this.state = null;
  }
  cardSound(n: number) {
    for (let i = 0; i < Math.min(n, 8); i++) setTimeout(() => this.click(2600, 1.2, 0.05, 0.12, "highpass"), i * 90);
  }
  chipSound() {
    for (let i = 0; i < 3; i++) setTimeout(() => this.click(4200 + i * 300, 6, 0.03, 0.14, "bandpass"), i * 45);
  }
  winTune() {
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.tone(f, f * 1.01, 0.28, 0.05, "triangle"), i * 110));
    for (let i = 0; i < 8; i++) setTimeout(() => this.click(4000 + (i % 3) * 400, 6, 0.03, 0.1, "bandpass"), 300 + i * 40);
  }

  // ——— Static lounge ———
  ellipse(y: number, rx: number, rz: number, col: V, n = 64, up = true) {
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2,
        a1 = ((i + 1) / n) * Math.PI * 2;
      const p0 = [Math.cos(a0) * rx, y, Math.sin(a0) * rz],
        p1 = [Math.cos(a1) * rx, y, Math.sin(a1) * rz];
      if (up) this.tri([0, y, 0], p1, p0, col);
      else this.tri([0, y, 0], p0, p1, col);
    }
  }
  railRing(y: number, rx: number, rz: number, w: number, h: number, col: V, n = 72) {
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      const x = Math.cos(a) * rx,
        z = Math.sin(a) * rz;
      const tx = -Math.sin(a) * rx,
        tz = Math.cos(a) * rz;
      const seg = (Math.hypot(tx, tz) * 2 * Math.PI) / n + 0.02;
      this.box(x, y, z, seg, h, w, col, 0, 0, Math.atan2(-tz, tx));
    }
  }
  lounge() {
    this.dress(calm(LIGHT.sky, { room: [0.8, 0.55, 0.6], foot: [0.05, 0.05] }), { r: 9, back: 20, far: 50, snap: true, aim: true });
    const k = this.rich ? 1 : 0;
    // Floor: dark carpet with a soft pattern, and a round rug under the table.
    this.surf(SURF.carpet, 0.08);
    this.box(0, -0.05, 0, 40, 0.1, 40, [0.07, 0.05, 0.09]);
    this.with([0.05, 0, 0, k * SURF.carpet], () => this.ellipse(0.005, 4.6, 3.6, [0.16, 0.06, 0.18], 64));
    this.with([0.3, 0.9], () => this.railRing(0.012, 4.55, 3.55, 0.06, 0.012, NEON_PINK, 96));
    // Walls with neon strips and a few lit frames.
    this.surf(SURF.brick, 0.1);
    this.box(0, 3, -7, 18, 6, 0.2, [0.1, 0.06, 0.14]);
    this.box(-8, 3, 0, 0.2, 6, 16, [0.09, 0.05, 0.12]);
    this.box(8, 3, 0, 0.2, 6, 16, [0.09, 0.05, 0.12]);
    this.with([0.3, 1.6], () => {
      this.box(0, 3.6, -6.88, 16, 0.06, 0.04, NEON_CYAN);
      this.box(0, 0.4, -6.88, 16, 0.05, 0.04, NEON_PINK);
      this.box(-7.88, 3.6, 0, 0.04, 0.06, 14, NEON_PINK);
      this.box(7.88, 3.6, 0, 0.04, 0.06, 14, NEON_CYAN);
    });
    // Neon sign: a big spade and heart outline on the back wall (original art, no lettering).
    this.with([0.3, 1.8], () => {
      for (let i = 0; i < 24; i++) {
        const t = (i / 24) * Math.PI * 2;
        const hx = 16 * Math.sin(t) ** 3,
          hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        this.box(2.2 + hx * 0.045, 3.0 + hy * 0.045, -6.86, 0.09, 0.09, 0.04, NEON_PINK);
        this.box(-2.2 + hx * 0.045, 3.0 - hy * 0.045 + 0.1, -6.86, 0.09, 0.09, 0.04, NEON_CYAN);
      }
      this.box(-2.2, 2.25, -6.86, 0.08, 0.5, 0.04, NEON_CYAN);
    });
    // Lounge sofas along the walls and little side tables with lamps.
    for (const x of [-5.6, 5.6]) {
      this.surf(SURF.felt, 0.2);
      this.box(x, 0.3, -5.2, 2.6, 0.6, 1, [0.32, 0.1, 0.22]);
      this.box(x, 0.75, -5.65, 2.6, 0.9, 0.25, [0.28, 0.08, 0.2]);
      this.box(x + 1.9 * Math.sign(-x), 0.35, -5.4, 0.5, 0.7, 0.5, WOOD);
      this.with([0.2, 1.4], () => this.blob(x + 1.9 * Math.sign(-x), 0.95, -5.4, 0.18, 0.22, 0.18, [1, 0.8, 0.5]));
    }
    // A hanging lamp over the table.
    this.material(0.4);
    this.box(0, 4.6, 0, 0.04, 1.2, 0.04, [0.1, 0.1, 0.1]);
    this.blob(0, 3.95, 0, 1.0, 0.12, 0.55, [0.12, 0.08, 0.1]);
    this.with([0.2, 2.2], () => this.ellipse(3.86, 0.9, 0.48, [1, 0.88, 0.62], 40, false));
    // ——— The table ———
    this.material(0.25);
    this.box(0, 0.38, 0, 0.7, 0.76, 0.5, [0.08, 0.05, 0.07]);
    this.box(0, 0.04, 0, 1.6, 0.08, 1.1, [0.08, 0.05, 0.07]);
    // Wooden apron, then the padded rail, then the felt.
    this.surf(SURF.wood, 0.35);
    for (let k = 0; k < 4; k++) this.ellipse(TABLE_Y - 0.12 + k * 0.02, RX + 0.2 - k * 0.01, RZ + 0.2 - k * 0.01, WOOD, 64);
    this.ellipse(TABLE_Y - 0.16, RX + 0.2, RZ + 0.2, [0.2, 0.11, 0.07], 64, false);
    this.material(0.45);
    this.railRing(TABLE_Y + 0.01, RX + 0.08, RZ + 0.08, 0.26, 0.12, RAIL, 96);
    this.surf(SURF.felt, 0.05);
    this.ellipse(TABLE_Y - 0.005, RX, RZ, FELT, 72);
    this.ellipse(TABLE_Y, RX * 0.62, RZ * 0.52, FELT2, 64);
    // A thin gold betting line.
    this.with([0.5, 0.4], () => this.railRing(TABLE_Y + 0.004, RX * 0.72, RZ * 0.68, 0.012, 0.004, palette.gold, 96));
    // Card outlines on the felt where the board goes.
    for (let i = 0; i < 5; i++) {
      const [x, z] = boardPoint(i);
      this.box(x, TABLE_Y + 0.002, z, 0.29, 0.004, 0.4, [0.08, 0.42, 0.35]);
    }
    // Stools at every seat.
    for (let i = 0; i < MAX_SEATS; i++) {
      const [x, z] = seatPoint(i, 1.52);
      this.material(0.3);
      this.box(x, 0.28, z, 0.06, 0.56, 0.06, [0.15, 0.15, 0.17]);
      this.blob(x, 0.58, z, 0.3, 0.07, 0.3, [0.3, 0.1, 0.2], 0, 3, 14);
    }
  }

  // ——— Dynamic: players, chips, cards ———
  chips(x: number, z: number, amount: number, y = TABLE_Y) {
    if (amount <= 0) return;
    let left = amount;
    let col = 0,
      n = 0;
    const max = 14;
    for (const c of CHIP) {
      let k = Math.floor(left / c.v);
      left -= k * c.v;
      k = Math.min(k, 6);
      for (let i = 0; i < k && n < max; i++, n++) {
        const cx = x + (col % 2) * 0.075 - 0.035,
          cz = z + Math.floor(col / 2) * 0.075;
        const h = y + 0.012 + (n % 7) * 0.022;
        this.blob(cx, h, cz, 0.034, 0.011, 0.034, c.c, 0, 2, 10);
        this.blob(cx, h + 0.0115, cz, 0.024, 0.001, 0.024, [0.95, 0.95, 0.9], 0, 1, 8);
        if (n % 7 === 6) col++;
      }
      if (k > 0) col++;
    }
  }
  cardBack(x: number, z: number, yaw: number, lift = 0) {
    this.material(0.3);
    this.box(x, TABLE_Y + 0.006 + lift, z, 0.2, 0.006, 0.28, [0.75, 0.12, 0.35], 0, 0, yaw);
    this.box(x, TABLE_Y + 0.0095 + lift, z, 0.16, 0.002, 0.24, [0.95, 0.4, 0.65], 0, 0, yaw);
  }
  cardFace(x: number, z: number, c: Card | null, yaw = 0, y = TABLE_Y) {
    this.material(0.3);
    this.box(x, y + 0.006, z, 0.26, 0.006, 0.36, [0.97, 0.96, 0.93], 0, 0, yaw);
    if (c) {
      const red = suitOf(c) === "h" || suitOf(c) === "d";
      this.blob(x, y + 0.012, z, 0.05, 0.003, 0.06, red ? [0.85, 0.12, 0.2] : [0.08, 0.08, 0.1], 0, 2, 8);
    }
  }
  /** Demo table for the start screen (no game yet). */
  demoView(): PokerView {
    const names = ["Pip", "Clover", "Marlo", "Nova", "Sunny"];
    const seats: (SeatView | null)[] = Array(8).fill(null);
    [0, 2, 3, 5, 7].forEach((k, i) => {
      seats[k] = { id: "d" + k, seat: k, name: names[i], outfit: ["cap", "classic", "headband"][i % 3], gear: { paddle: 0, shoes: 0, eyes: i % 3 }, bot: true, stack: 600 + i * 230, bet: i === 1 ? 80 : i === 3 ? 80 : 0, committed: 80, inHand: i !== 4, folded: i === 4, allIn: false, sittingOut: false, sitOutNext: false, away: false, leaving: false, cards: i === 4 ? 0 : 2, shown: null, last: null, won: 0, busted: false };
    });
    return { phase: "playing", mode: "bots", options: {} as never, handNo: 1, street: "flop", seats, board: ["Ah", "Ks", "7d"], button: 3, sbSeat: 5, bbSeat: 7, sb: 10, bb: 20, level: 0, nextLevelIn: 0, toAct: 2, deadline: 0, turnNo: 0, currentBet: 80, minRaise: 80, pots: [{ amount: 240, eligible: [0, 2, 3, 5] }], potTotal: 400, log: [], result: null, standings: [], message: "", paused: false, event: 0, time: 0, me: null };
  }
  render = () => {
    this.raf = requestAnimationFrame(this.render);
    const canvas = this.canvas,
      dpr = this.gl.scale;
    const w = Math.round(canvas.clientWidth * dpr),
      h = Math.round(canvas.clientHeight * dpr);
    if (w !== canvas.width || h !== canvas.height) {
      canvas.width = w;
      canvas.height = h;
    }
    const now = performance.now();
    const dt = clamp((now - (this.lastFrameAt || now)) / 1000, 0, 0.1);
    this.lastFrameAt = now;
    this.vertices = [];
    this.fxv = [];
    this.decals = [];
    const v = this.poker ?? this.demoView();
    // ——— Players ———
    for (const s of v.seats) if (s) this.player(s, v, now);
    // ——— Pot (slides to the winners after a hand) ———
    const potAmount = v.pots.reduce((a, p) => a + p.amount, 0);
    if (v.result && v.street === "done") {
      const k = ease((now - this.resultAt - 700) / 900);
      for (const a of v.result.awards) {
        const [wx, wz] = seatPoint(a.seat, 0.82);
        this.chips(0 + (wx - 0) * k, 0.35 + (wz - 0.35) * k, a.amount);
      }
    } else if (potAmount > 0) this.chips(-0.1, 0.38, potAmount);
    // ——— Board ———
    v.board.forEach((c, i) => {
      const [x, z] = boardPoint(i);
      this.cardFace(x, z, c);
    });
    // ——— Dealer button ———
    if (v.button >= 0 && v.seats[v.button]) {
      const [x, z] = seatPoint(v.button, 0.7);
      const [ox, oz] = seatPoint((v.button + 1) % 8, 0.7);
      const bx = x + (ox - x) * 0.22,
        bz = z + (oz - z) * 0.22;
      this.material(0.5);
      this.blob(bx, TABLE_Y + 0.02, bz, 0.09, 0.018, 0.09, [0.97, 0.97, 0.95], 0, 2, 16);
      this.blob(bx, TABLE_Y + 0.039, bz, 0.05, 0.002, 0.05, [0.1, 0.1, 0.12], 0, 1, 10);
    }
    // ——— Flying chips and cards ———
    this.flies = this.flies.filter((f) => now < f.at + f.dur + 50);
    for (const f of this.flies) {
      const k = ease((now - f.at) / f.dur);
      if (k <= 0) continue;
      const x = f.from[0] + (f.to[0] - f.from[0]) * k,
        z = f.from[2] + (f.to[2] - f.from[2]) * k,
        lift = Math.sin(k * Math.PI) * 0.12;
      if (f.card) this.cardBack(x, z, 0, lift);
      else if (k < 1) this.chips(x, z, f.amount, TABLE_Y + lift);
    }
    // ——— Turn glow ———
    if (v.toAct >= 0 && v.seats[v.toAct]) {
      const [x, z] = seatPoint(v.toAct, 1.52);
      const pulse = this.reduced ? 0.6 : 0.5 + 0.5 * Math.sin(now / 180);
      const prev = this.vertices;
      this.vertices = this.fxv;
      this.with([0, 1.2 + pulse], () => this.ring(x, z, 0.55, NEON_CYAN, 0.02, 0.07, 28));
      this.fxv = this.vertices;
      this.vertices = prev;
      this.with([0.2, 0.9 + pulse * 0.6], () => this.ring(x, z, 0.55, NEON_CYAN, 0.015, 0.05, 28));
    }
    // ——— Camera: high, from the open front of the table ———
    const want = this.low ? { eye: [0, 5.6, 5.9], target: [0, 1.2, 0.15], fov: 38 } : { eye: [0, 5.6, 5.9], target: [0, 0.75, 0.15], fov: 42 };
    if (!this.cam) this.cam = { eye: [...want.eye], target: [...want.target], fov: want.fov };
    const k = 1 - Math.exp(-dt * 3);
    for (let i = 0; i < 3; i++) {
      this.cam.eye[i] += (want.eye[i] - this.cam.eye[i]) * k;
      this.cam.target[i] += (want.target[i] - this.cam.target[i]) * k;
    }
    this.cam.fov += (want.fov - this.cam.fov) * k;
    const aspect = w / Math.max(1, h);
    // Narrow screens pull back so the whole table fits.
    const fov = aspect < 1.2 ? 60 : aspect < 1.5 ? 48 : this.cam.fov;
    const vp = camera(aspect, this.cam.eye, this.cam.target, fov, 0);
    this.vp = vp;
    this.view = { eye: this.cam.eye, target: this.cam.target, fov, shift: 0 } as never;
    for (const [, el] of this.tagEls) el.style.display = "none";
    this.gl.frame(w, h, LIGHT, [{ rect: [0, 0, w, h], vp, eye: this.cam.eye, dynamic: new Float32Array(this.vertices), fx: new Float32Array(this.fxv), decals: this.decals }], { rgbSplit: 0, speedLines: 0, flash: 0, vignette: 0.4, focus: [0.5, 0.5] }, now / 1000);
  };
  /** Turn the vertices added since `start` by `yaw` about the vertical and move them to (x, h, z). */
  place(start: number, x: number, h: number, z: number, yaw: number, k = 1) {
    this.rich?.stand(x, 0, z);
    const v = this.vertices,
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    for (let i = start; i < v.length; i += 13) {
      const px = v[i] * k,
        pz = v[i + 2] * k;
      const nx = v[i + 3],
        nz = v[i + 5];
      v[i + 1] *= k;
      v[i] = px * c + pz * s + x;
      v[i + 1] += h;
      v[i + 2] = -px * s + pz * c + z;
      v[i + 3] = nx * c + nz * s;
      v[i + 5] = -nx * s + nz * c;
    }
  }
  /** Screen position (CSS px) of a world point, or null when behind the camera. */
  project(x: number, y: number, z: number): [number, number] | null {
    const vp = this.vp;
    if (!vp.length) return null;
    const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12],
      cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13],
      cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
    if (cw <= 0.05) return null;
    return [((cx / cw + 1) / 2) * this.canvas.clientWidth, ((1 - cy / cw) / 2) * this.canvas.clientHeight];
  }
  player(s: SeatView, v: PokerView, now: number) {
    const [x, z] = seatPoint(s.seat, 1.52);
    const yaw = Math.atan2(x, z);
    const won = v.result && v.street === "done" && v.result.awards.some((a) => a.seat === s.seat) && now - this.resultAt > 900;
    const start = this.vertices.length;
    this.material(0.55);
    const col = seatColor(s.seat);
    const dim = s.folded || s.sittingOut || s.busted ? 0.55 : 1;
    this.mascotBody(
      { team: 0, hand: "right", bot: s.bot, id: s.id, outfit: s.outfit as never, gear: s.gear, body: col.map((c) => c * dim) },
      { x: 0, y: 0, z: 0 },
      {
        swing: 0,
        pitch: 0,
        roll: 0,
        yaw: 0,
        moving: 0,
        server: false,
        owner: false,
        noRing: true,
        cheer: won ? 1 : 0,
        arms: (y0, c) => {
          // Forearms resting toward the table.
          for (const side of [-1, 1]) {
            this.blob(side * 0.33, y0 + 0.86, -0.12, 0.09, 0.09, 0.2, c, 0, 5, 8);
            this.blob(side * 0.24, y0 + 0.84, -0.36, 0.08, 0.08, 0.08, [0.97, 0.93, 0.86], 0, 4, 8);
          }
        },
      },
    );
    this.place(start, x, 0.12, z, yaw, 0.8);
    // Stack in front of the seat, bet toward the middle.
    const [sx, sz] = seatPoint(s.seat, 0.86);
    this.chips(sx, sz, s.stack);
    if (s.bet > 0) {
      const [bx, bz] = seatPoint(s.seat, 0.58);
      this.chips(bx, bz, s.bet);
    }
    // Cards: backs in front of seats still in the hand (shown cards face up).
    const [cx, cz] = seatPoint(s.seat, 0.72);
    const ry = -yaw;
    if (s.shown) {
      this.cardFace(cx - Math.cos(yaw) * 0.15, cz + Math.sin(yaw) * 0.15, s.shown[0], ry);
      this.cardFace(cx + Math.cos(yaw) * 0.15, cz - Math.sin(yaw) * 0.15, s.shown[1], ry);
    } else if (s.cards === 2) {
      const dealing = this.flies.some((f) => f.card && now < f.at + f.dur);
      if (!dealing) {
        this.cardBack(cx - Math.cos(yaw) * 0.06, cz + Math.sin(yaw) * 0.06, ry + 0.12);
        this.cardBack(cx + Math.cos(yaw) * 0.06, cz - Math.sin(yaw) * 0.06, ry - 0.1, 0.004);
      }
    }
  }
}

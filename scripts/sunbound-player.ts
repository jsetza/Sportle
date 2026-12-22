/**
 * Test-only player for SUNBOUND: plays through the same checked input path as the display's
 * keyboard and mouse (never part of the game). Used by the unit tests to prove that every mission
 * can be finished, and lost, by input alone.
 */
import { BUTTONS, lineGap, wrap, yawTo, crosses, type V3 } from "../src/shared/sunbound.ts";
import { GATES, GUNS, OBSTACLES, RAVINE, RIDE_ROCKS, STONES, TEMPLE } from "../src/shared/sunboundworld.ts";
import { sunInput, stepSun, type Sun } from "../src/server/sunbound.ts";
import { SPECS } from "../src/server/sunboundstate.ts";

export class Player {
  g: Sun;
  now = 1_700_000_000_000;
  seq = 0;
  slash = 0;
  btn = BUTTONS.map(() => 0);
  look: [number, number] = [0, 0];
  mv: [number, number] = [0, 0];
  sprint = false;
  guard = false;
  still = false;
  /** 0..1: how often it reacts to a blow it could stop. */
  skill = 1;
  n = 0;
  private reacted = new Map<number, number>();
  private last = -9;
  constructor(g: Sun) {
    this.g = g;
  }
  press(b: (typeof BUTTONS)[number]) {
    this.btn[BUTTONS.indexOf(b)]++;
  }
  send(extra: Record<string, unknown> = {}) {
    return sunInput(this.g, "tv", { seq: ++this.seq, t: this.now, mv: this.mv, look: this.look, btn: [...this.btn], sprint: this.sprint, guard: this.guard, still: this.still, ready: true, ...extra }, this.now);
  }
  cut(dx: number, dy: number, p = 0.7, k: "slash" | "thrust" = "slash") {
    const l = Math.hypot(dx, dy) || 1;
    return this.send({ slash: { id: ++this.slash, dx: dx / l, dy: dy / l, p, k } });
  }
  /** Run the server for a while, thinking 40 times a second. */
  run(seconds: number, think?: () => void, until?: () => boolean) {
    for (let i = 0; i < seconds * 120; i++) {
      this.now += 1000 / 120;
      if (this.n++ % 3 === 0) {
        think?.();
        this.send();
      }
      stepSun(this.g, this.now);
      if (until?.()) return true;
    }
    return !until;
  }
  faceTo(x: number, z: number) {
    this.look[0] += Math.max(-0.3, Math.min(0.3, wrap(yawTo(this.g.x, this.g.z, x, z) - this.g.yaw)));
  }
  walkTo(x: number, z: number, near = 1) {
    const d = Math.hypot(x - this.g.x, z - this.g.z);
    this.faceTo(x, z);
    this.mv = d > near ? [0, 1] : [0, 0];
    this.sprint = d > 12 && this.g.sta > 25;
    return d <= near;
  }
  /** Fight whatever has noticed us. Returns false when nothing has. */
  fight() {
    const g = this.g;
    const foes = g.foes.filter((f) => f.s !== "dead" && f.k !== "dummy" && f.k !== "partner" && (f.seen || Math.hypot(f.x - g.x, f.z - g.z) < 9) && f.s !== "idle");
    if (!foes.length) return false;
    foes.sort((a, b) => Math.hypot(a.x - g.x, a.z - g.z) - Math.hypot(b.x - g.x, b.z - g.z));
    const threat = foes.find((f) => (f.s === "wind" || f.s === "strike") && !f.done && Math.hypot(f.x - g.x, f.z - g.z) < f.atk!.reach + (f.atk!.lunge ?? 0) + 0.6);
    this.guard = false;
    const f = threat ?? foes[0];
    const d = Math.hypot(f.x - g.x, f.z - g.z);
    this.faceTo(f.x, f.z);
    this.look[1] += (Math.max(-0.4, Math.min(0.2, Math.atan2(f.y + SPECS[f.k].h * 0.6 - g.y - 1.66, d))) - g.pitch) * 0.3;
    if (threat) {
      const a = threat.atk!,
        left = threat.s === "wind" ? threat.span - threat.a + a.strike * 0.5 : a.strike * 0.5 - threat.a;
      if (!this.reacted.has(threat.id) || this.reacted.get(threat.id)! < g.time - 1.2) if (left < 0.6) this.reacted.set(threat.id, g.time * (Math.sin(g.time * 991) * 0.5 + 0.5 < this.skill ? 1 : -1));
      const will = (this.reacted.get(threat.id) ?? 0) > 0;
      this.mv = [0, 0];
      if (!will) return true;
      if (a.raw) {
        if (left < 0.2 && left > 0) {
          this.mv = [1, -0.2];
          this.press("dodge");
        }
      } else if (left < 0.16) {
        // Across the blow: a level guard for a falling blade, an upright one for a sweep.
        g.props.upright = a.line !== null && lineGap(a.line, 0) < 0.8 ? 1 : 0;
        this.guard = true;
      }
      return true;
    }
    if (d > 2.5) this.mv = [0, 1];
    else if (d < 1.4) this.mv = [0, -1];
    else this.mv = [0, 0];
    this.sprint = d > 9;
    if (d < 2.9 && g.time - this.last > 0.42 && g.sta > 14 && f.s !== "under") {
      this.last = g.time;
      const n = Math.floor(g.time * 7) % 4;
      const lines: [number, number][] = [[1, 0], [0, -1], [-1, -1], [1, -1]];
      // Along its guard, not across it, and off any line its armour has hardened on.
      let pick = lines.findIndex((l) => {
        const a = Math.atan2(l[1], l[0]);
        return (f.g === null || !crosses(f.g, a)) && (f.v === null || f.v === 9 || lineGap(f.v, a) > 0.6);
      });
      if (pick < 0 || (f.g === null && f.v === null)) pick = n;
      if (f.k === "guardian" && (f.s === "recover" || f.s === "broken")) this.cut(0, 0, 0.8, "thrust");
      else this.cut(lines[pick][0], lines[pick][1], 0.75);
    }
    return true;
  }
  /** One thought: do whatever this stage asks. */
  play() {
    const g = this.g;
    this.guard = false;
    this.sprint = false;
    this.mv = [0, 0];
    if (g.phase !== "play") return;
    if (g.mode === "ride") return this.steer();
    if (g.mode === "sled") return this.drive();
    if (g.stage === "call" || g.stage === "board") {
      if (g.ride && !g.props.up && Math.abs(g.st - g.ride.next) < 0.05 && g.time - this.last > 0.4) {
        this.last = g.time;
        this.cut(0, -1);
      }
      return;
    }
    if (g.prompt?.act === "interact") this.press("interact");
    if (g.stage === "blade" && g.st > 1 && !g.props.katana) this.press("recentre");
    if (g.stage === "cut") {
      const o = OBSTACLES.find((q) => !g.props[q.id]);
      if (!o) return void this.walkTo(0, -18);
      if (this.walkTo(0, o.z + 1.9, 0.5)) {
        this.faceTo(0, o.z);
        if (Math.abs(wrap(g.yaw)) < 0.2 && g.time - this.last > 0.6) {
          this.last = g.time;
          if (o.need === "side") this.cut(1, 0);
          else this.cut(0, -1);
        }
      }
      return;
    }
    if (this.fight()) return;
    if (g.stage === "swallow") return void this.walkTo(TEMPLE.x, TEMPLE.z, 3);
    if (g.goal) this.walkTo(g.goal.x, g.goal.z, 1.2);
  }
  steer() {
    const g = this.g,
      r = g.ride!;
    let want = 0;
    const ahead = r.s + 21;
    // Pick the clearest lane past the next rocks.
    let best = Infinity;
    for (let off = -90; off <= 90; off += 6) {
      let c = Math.abs(off - r.off) * 0.25 + Math.abs(off) * 0.02;
      for (const [s, o, rr] of RIDE_ROCKS) if (s > ahead - 25 && s < ahead + 260) c += Math.max(0, rr + 16 - Math.abs(o - off)) * 6 * (1 - (s - ahead) / 400);
      if (c < best) {
        best = c;
        want = off;
      }
    }
    if (r.s > 1400 && r.s < RAVINE.s + 30) want = RAVINE.gap;
    const e = want - (r.off + r.vOff * 0.9);
    this.mv = [Math.max(-1, Math.min(1, e / 22)), 0];
    if (r.warn > 0.25) this.mv[0] = -0.6;
    else if (r.warn < -0.25) this.mv[0] = 0.6;
    if (Math.abs(r.vOff) > 15) this.mv[0] = -Math.sign(r.vOff) * 0.4;
    this.guard = r.s > GUNS.from && r.boltAt > 0 && r.boltAt - g.st < 0.2;
  }
  drive() {
    const g = this.g,
      s = g.sled!,
      n = GATES[Math.min(s.gate, GATES.length - 1)];
    let to = yawTo(g.x, g.z, n.x, n.z);
    for (const [x, z, r] of STONES) {
      const d = Math.hypot(x - g.x, z - g.z);
      const e = wrap(yawTo(g.x, g.z, x, z) - to);
      if (d < 75 && Math.abs(e) * d < r + 5) to -= Math.sign(e || 1) * ((r + 6) / d - Math.abs(e) + 0.02);
    }
    const e = wrap(to - s.h);
    this.mv = [Math.max(-1, Math.min(1, e * 3)), Math.abs(e) > 0.7 ? -0.4 : 1];
  }
}
export const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

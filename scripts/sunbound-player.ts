/**
 * Test-only player for SUNBOUND: plays through the same checked input path as the display's
 * keyboard and mouse (never part of the game). Used by the unit tests to prove that every mission
 * can be finished, and lost, by input alone.
 */
import { BUTTONS, lineGap, wrap, yawTo, crosses, type V3 } from "../src/shared/sunbound.ts";
import { ARMS, GUN, type GunId } from "../src/shared/sunboundarms.ts";
import { FIELD, RIDGE } from "../src/shared/sunboundfield.ts";
import { BANNERS, GATES, GUNS, JUGS, LINE, OBSTACLES, PYLONS, RAVINE, RIDE_ROCKS, SLABS, STONES, TEMPLE, TOLL, TOLL_CELLS, EYE_AT, SHADES, castWorld, gunshipAt, inLight, roundTo, siteAt, wayTo, skirt, goneFrom } from "../src/shared/sunboundworld.ts";
import { sunInput, stepSun, type Sun } from "../src/server/sunbound.ts";
import { hasGun } from "../src/server/sunboundguns.ts";
import { crossing } from "../src/server/sunboundlight.ts";
import { SPECS, eyeOf } from "../src/server/sunboundstate.ts";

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
  hold = false;
  /** Which weapon key is down: 0 none, then the places in ARMS. */
  arm = 0;
  /** Plays with guns where it has them. Off, it is a sword and nothing else. */
  guns = false;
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
    return sunInput(this.g, "tv", { seq: ++this.seq, t: this.now, mv: this.mv, look: this.look, btn: [...this.btn], sprint: this.sprint, guard: this.guard, still: this.still, hold: this.hold, arm: this.arm, view: this.g.time, ready: true, ...extra }, this.now);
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
    // Round what stands in the way, as anyone would.
    const [ux, uz] = this.g.mission === "shadow" || this.g.mission === "mirrors" ? [x, z] : skirt(this.g.x, this.g.y, this.g.z, x, z, 0.42, goneFrom(this.g));
    this.faceTo(ux, uz);
    this.mv = d > near ? [0, 1] : [0, 0];
    this.sprint = d > 12 && this.g.sta > 25;
    return d <= near;
  }
  /** Take a gun out, bring it to bear and fire when it is steady. True once a shot has been asked for. */
  shoot(at: V3, id: GunId, near = 0.012) {
    const g = this.g,
      e = eyeOf(g),
      dx = at[0] - e[0],
      dy = at[1] - e[1],
      dz = at[2] - e[2],
      yaw = wrap(yawTo(0, 0, dx, dz) - g.yaw),
      pitch = Math.atan2(dy, Math.hypot(dx, dz)) - g.pitch;
    this.arm = g.kit.arm === id ? 0 : ARMS.indexOf(id) + 1;
    this.look[0] += Math.max(-0.3, Math.min(0.3, yaw));
    this.look[1] += Math.max(-0.2, Math.min(0.2, pitch));
    this.guard = true;
    if (g.kit.arm !== id || g.kit.swap > 0 || g.kit.aim < 0.95 || !g.kit.mags[id] || Math.hypot(yaw, pitch) > near || g.time - g.kit.fired < GUN[id].every) return false;
    this.press("fire");
    return true;
  }
  /** Something it would rather shoot than walk to: far off, in the open, and not behind a shield. */
  private mark() {
    const g = this.g;
    if (!this.guns || !hasGun(g, "glass")) return null;
    const e = eyeOf(g);
    return g.foes.find((f) => {
      const d = Math.hypot(f.x - g.x, f.z - g.z),
        m: V3 = [f.x, f.y + SPECS[f.k].h * 0.55, f.z],
        far = Math.hypot(m[0] - e[0], m[1] - e[1], m[2] - e[2]);
      if (f.s === "dead" || f.s === "under" || !f.seen || !["infantry", "marksman", "stalker"].includes(f.k) || d < 6 || d > (hasGun(g, "noon") ? 60 : 24)) return false;
      return castWorld(e, [(m[0] - e[0]) / far, (m[1] - e[1]) / far, (m[2] - e[2]) / far], far, goneFrom(g)).d > far - 0.4;
    });
  }
  /** Fight whatever has noticed us. Returns false when nothing has. */
  fight() {
    const g = this.g;
    const foes = g.foes.filter((f) => f.s !== "dead" && f.k !== "dummy" && (f.k !== "partner" || g.mission === "lessons") && !g.props.yield && (f.seen || Math.hypot(f.x - g.x, f.z - g.z) < 9) && f.s !== "idle" && (f.y - g.y < 5 || f.s === "wind" || f.s === "strike"));
    if (!foes.length) return false;
    foes.sort((a, b) => Math.hypot(a.x - g.x, a.z - g.z) - Math.hypot(b.x - g.x, b.z - g.z));
    const threat = foes.find((f) => (f.s === "wind" || f.s === "strike") && !f.done && !f.mark && Math.hypot(f.x - g.x, f.z - g.z) < f.atk!.reach + (f.atk!.lunge ?? 0) + 0.6);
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
    const aim = this.mark();
    if (aim && d > 4) {
      this.mv = [0, d < 9 ? -1 : 0];
      this.shoot([aim.x, aim.y + SPECS[aim.k].h * 0.55, aim.z], g.kit.mags.noon && hasGun(g, "noon") && Math.hypot(aim.x - g.x, aim.z - g.z) > 20 ? "noon" : "glass", 0.03);
      return true;
    }
    if (g.mission === "shadow" && d > 3) {
      // Round the walls, not into them.
      const [x, z] = wayTo(g.x, g.y, g.z, f.x, f.y, f.z);
      if (x !== f.x) return this.walkTo(x, z, 0.6), true;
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
    this.arm = 0;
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
    if (g.choice) {
      // Left, and left again.
      if (g.st > 1.7 && g.time - this.last > 0.9) {
        this.last = g.time;
        this.cut(this.answer, 0);
      }
      return;
    }
    if (g.mission === "lessons") return this.learn();
    if (g.stage === "stones") {
      const s = SLABS.find((q) => !g.props[q.id]);
      if (s) {
        if (this.walkTo(s.x, s.z, 2.1)) this.chop(Math.cos(s.line), Math.sin(s.line));
        return;
      }
    }
    if (g.mission === "mirrors") return this.field();
    const down = g.allies.find((a) => a.s === "broken");
    if (down && !g.foes.some((f) => f.s === "wind" && !f.mark && Math.hypot(f.x - g.x, f.z - g.z) < 5)) return void this.walkTo(down.x, down.z, 1.5);
    if (this.fight()) return;
    if (g.stage === "cells") {
      const c = TOLL_CELLS.filter((q) => !g.props[q.id])[0];
      const [x, z] = wayTo(g.x, g.y, g.z, c.x - 2.4, g.y, c.z);
      if (x === c.x - 2.4 && Math.hypot(x - g.x, z - g.z) < 0.6) {
        this.faceTo(c.x, c.z);
        if (Math.abs(wrap(g.yaw - Math.PI / 2)) < 0.3) this.chop(0, -1);
      } else this.walkTo(x, z, 0.4);
      return;
    }
    if (g.mission === "banners" && g.props.standard) {
      const b = BANNERS[g.props.standard - 1];
      if (this.walkTo(b.x, b.z, 1.8)) this.chop(1, 0);
      return;
    }
    if (g.mission === "shadow" && g.goal) {
      // The last two errands are up on the terrace.
      const up = g.stage === "ledger" || g.stage === "mark";
      const [x, z] = wayTo(g.x, g.y, g.z, g.goal.x, up ? TOLL.y + TOLL.terrace : TOLL.y, g.goal.z);
      return void this.walkTo(x, z, 0.8);
    }
    if (g.stage === "swallow") return void this.walkTo(TEMPLE.x, TEMPLE.z, 3);
    if (g.stage === "arrive" && g.props.noon) {
      const i = JUGS.findIndex((_, k) => !g.props["jug" + k]),
        w = siteAt("well");
      if (this.guns && i >= 0) return void this.shoot(JUGS[i], "noon", 0.004);
      return void this.walkTo(w.x, w.z, 3);
    }
    if (g.goal) this.walkTo(g.goal.x, g.goal.z, 1.2);
  }
  /** The Field of Mirrors: from shade to shade while the light looks elsewhere, and at the eye when it opens. */
  private field() {
    const g = this.g,
      b = g.beam,
      gone = goneFrom(g),
      seen = inLight(g.x, g.y, g.z, gone),
      close = g.foes.some((f) => f.s !== "dead" && f.seen && Math.hypot(f.x - g.x, f.z - g.z) < 7);
    const via = (x: number, z: number, near: number) => {
      const [wx, wz] = roundTo(g.x, g.y, g.z, x, z, gone);
      return this.walkTo(wx, wz, wx === x && wz === z ? near : 0.4) && wx === x && wz === z;
    };
    if (g.stage === "ridge") {
      const f = g.foes.filter((q) => q.s !== "dead" && q.tag === "post").sort((p, q) => Math.hypot(p.x - g.x, p.z - g.z) - Math.hypot(q.x - g.x, q.z - g.z))[0];
      if (close && this.fight()) return;
      if (f && this.guns && hasGun(g, "noon")) {
        const m: V3 = [f.x, f.y + SPECS[f.k].h * 0.55, f.z],
          e = eyeOf(g),
          far = dist(m, e);
        if (castWorld(e, [(m[0] - e[0]) / far, (m[1] - e[1]) / far, (m[2] - e[2]) / far], far, gone).d > far - 0.4) return void this.shoot(m, "noon", 0.003);
        return void this.walkTo(FIELD.x + RIDGE.x, FIELD.z + RIDGE.z - 3, 1);
      }
      if (g.burn < 0.3 && close && this.fight()) return;
    } else if (g.stage === "eye") {
      const [hx, hz] = SHADES.find((s) => s[2] === "great2")!;
      if (b && b.lens < 3 && (b.mode === "open" || b.mode === "burn")) {
        // Open: a gun from where it can be seen, or a blade held up into it.
        if (!seen) return void via(EYE_AT[0] + 9, EYE_AT[2] + 34, 1);
        const id = !this.guns ? null : hasGun(g, "noon") && g.kit.mags.noon ? "noon" : hasGun(g, "glass") ? "glass" : null;
        if (id && g.burn < 0.7) return void this.shoot(EYE_AT, id, 0.02);
        this.faceTo(EYE_AT[0], EYE_AT[2]);
        this.guard = b.mode === "burn" || b.t > 1.4;
        return;
      }
      if (this.fight()) return;
      return void via(hx, hz, 1);
    }
    if (g.burn < 0.3 && close && this.fight()) return;
    if (!g.goal) return;
    const t = g.stage === "glare" && Math.hypot(g.goal.x - g.x, g.goal.z - g.z) < 2;
    if (t) {
      this.faceTo(g.goal.x, g.goal.z);
      return this.chop(1, 0);
    }
    const w = crossing(g, g.goal.x, g.goal.z);
    if (w.go) this.walkTo(w.x, w.z, 0.4);
    else this.faceTo(g.goal.x, g.goal.z);
    this.sprint = w.go && g.sta > 8;
  }
  /** Which way it answers the game's questions: -1 left, 1 right. */
  answer = -1;
  private chop(dx: number, dy: number) {
    if (this.g.time - this.last < 0.7) return;
    this.last = this.g.time;
    this.cut(dx, dy);
  }
  learn() {
    const g = this.g,
      f = g.foes[0];
    this.still = false;
    if (g.stage === "walk") return void (g.goal && this.walkTo(g.goal.x, g.goal.z, 0.8));
    if (["guard", "parry", "dodge"].includes(g.stage)) {
      if (!this.fight() && f) this.walkTo(f.x, f.z, 2.2);
      return;
    }
    if (!f || !this.walkTo(f.x, f.z, 2.2)) return;
    if (g.stage === "across") this.chop(g.props.left ? 1 : -1, 0);
    else if (g.stage === "along") this.chop(Math.cos(f.g ?? 0), Math.sin(f.g ?? 0));
    else if (g.focus >= 1) this.chop(1, 0);
    else this.still = true;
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
      for (const [s, o, rr] of g.mission === "banners" ? PYLONS : RIDE_ROCKS) if (s > ahead - 25 && s < ahead + 260) c += Math.max(0, rr + 16 - Math.abs(o - off)) * 6 * (1 - (s - ahead) / 400);
      if (c < best) {
        best = c;
        want = off;
      }
    }
    if (r.s > 1400 && r.s < RAVINE.s + 30) want = RAVINE.gap;
    if (g.mission === "banners" && r.s > 3440) want = LINE.gap;
    const e = want - (r.off + r.vOff * 0.9);
    this.mv = [Math.max(-1, Math.min(1, e / 22)), 0];
    if (r.warn > 0.25) this.mv[0] = -0.6;
    else if (r.warn < -0.25) this.mv[0] = 0.6;
    if (Math.abs(r.vOff) > 15) this.mv[0] = -Math.sign(r.vOff) * 0.4;
    this.guard = r.s > GUNS.from && r.boltAt > 0 && r.boltAt - g.st < 0.2;
    if (this.guns && !g.props.blind && r.s > GUNS.from + 20 && r.s < GUNS.to - 40 && hasGun(g, "noon")) this.shoot(gunshipAt(r.s, r.off, g.time), "noon", 0.03);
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

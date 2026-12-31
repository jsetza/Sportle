/**
 * Test-only player for SUNBOUND: plays through the same checked input path as the display's
 * keyboard and mouse (never part of the game). Used by the unit tests to prove that every mission
 * can be finished, and lost, by input alone.
 */
import { BUTTONS, lineGap, wrap, yawTo, crosses, type V3 } from "../src/shared/sunbound.ts";
import { ARMS, GUN, type GunId } from "../src/shared/sunboundarms.ts";
import { FIELD, RIDGE } from "../src/shared/sunboundfield.ts";
import { BANNERS, GUNS, JUGS, LINE, OBSTACLES, PYLONS, RAVINE, RIDE_ROCKS, SLABS, TEMPLE, TOLL, EYE_AT, SHADES, castWorld, ground, gunshipAt, inLight, roundTo, siteAt, wayTo, skirt, goneFrom, clearWay, courseOf, pathTo, standOf } from "../src/shared/sunboundworld.ts";
import { doorsOf } from "../src/shared/sunbounddoors.ts";
import { NAMES } from "../src/shared/sunboundplaces.ts";
import { sagaCuts, sagaWish } from "../src/server/sunboundsaga.ts";
import { sunInput, stepSun, type Sun } from "../src/server/sunbound.ts";
import { hasGun } from "../src/server/sunboundguns.ts";
import { flightMarks } from "../src/server/sunboundassault.ts";
import { crossing } from "../src/server/sunboundlight.ts";
import { guide } from "../src/server/sunboundguide.ts";
import { SPECS, eyeOf, foeAlive } from "../src/server/sunboundstate.ts";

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
  protected last = -9;
  private spot: [number, number] = [0, 0];
  private wedged = 0;
  private ran = -9;
  private aside = -9;
  private side = 1;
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
  private before: [number, number] = [0, 0];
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
    this.before = [...this.look];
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
      // One turn towards it, not two: turned twice, the sights swing past it and back for ever.
      if (!(this instanceof Thumb)) this.look = this.before;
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
    if (d < 2.9 && g.time - this.last > 0.42 && g.time >= g.readyAt && g.sta > 14 && f.s !== "under") {
      this.last = g.time;
      // A different way each time, as a click has it.
      const n = this.slash % 4;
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
    if (standOf(g.mission)) return this.saga();
    const down = g.allies.find((a) => a.s === "broken");
    if (down && !g.foes.some((f) => f.s === "wind" && !f.mark && Math.hypot(f.x - g.x, f.z - g.z) < 5)) return void this.walkTo(down.x, down.z, 1.5);
    if (this.fight()) return;
    if (g.stage === "cells") {
      const d = doorsOf(g.mission, g.stage).find((q) => !g.props[q.id])!, [x, z] = wayTo(g.x, g.y, g.z, d.sx, g.y, d.sz);
      return void this.walkTo(x, z, 0.4);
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
  /** The later missions: go where the place lets you go, cut what the stage names, fight what comes. */
  private saga() {
    const g = this.g,
      gone = goneFrom(g),
      near = (x: number, z: number) => Math.hypot(x - g.x, z - g.z);
    const go = (x: number, z: number, d: number) => {
      const [wx, wz] = pathTo(g.mission, g.x, g.y, g.z, x, z, gone);
      if (near(x, z) <= d) return true;
      this.faceTo(wx, wz);
      this.mv = [0, 1];
      this.sprint = near(x, z) > 9 && g.sta > 25;
      return false;
    };
    // Someone is on the floor beside us: a friend in arms, or one of ours.
    const down = g.allies.find((a) => a.s === "broken");
    const foe = g.foes.some((f) => f.s !== "dead" && f.s !== "idle" && f.seen && near(f.x, f.z) < 11 && Math.abs(f.y - g.y) < 3 && (!standOf(g.mission)!.up || clearWay(g.x, g.y, g.z, f.x, f.z, gone)));
    const cuts = sagaCuts(g).filter((c) => !g.props[c.id] && !c.id.startsWith("lamp"));
    const boss = g.foes.find((f) => f.tag === "boss" && f.s !== "dead");
    if (g.mission === "furnace" && boss && (g.props.quenched ?? 0) < g.time) {
      const c = cuts.sort((a, b) => near(a.x, a.z) - near(b.x, b.z))[0];
      if (c && this.dodging()) return;
      if (c) {
        if (near(c.x, c.z) > 2) return void go(c.x, c.z, 1.9);
        if (Math.hypot(boss.x - c.x, boss.z - c.z) < 7.5) return this.faceTo(c.x, c.z), this.chop(1, 0);
        return;
      }
    }
    if (g.stage === "throne" && g.props.lifting && g.props.edict - g.st < 0.45 && boss) {
      this.faceTo(boss.x, boss.z);
      this.guard = true;
      return;
    }
    if (foe || (boss && !g.props.yield)) {
      // Round corners first; across a gap, let them come.
      const f = g.foes.filter((q) => q.s !== "dead" && (q.seen || q === boss)).sort((a, b) => near(a.x, a.z) - near(b.x, b.z))[0];
      const [wx, wz] = pathTo(g.mission, g.x, g.y, g.z, f.x, f.z, gone);
      if (near(f.x, f.z) > 4 && (wx !== f.x || wz !== f.z)) return void go(f.x, f.z, 2);
      const fighting = this.fight();
      if (standOf(g.mission)!.up && fighting) this.brink();
      if (fighting) return;
    }
    if (down) return void go(down.x, down.z, 1.5);
    const c = g.stage === "names" ? cuts.find((q) => NAMES.find((n) => n.id === q.id)!.order === (g.props.spoken ?? 0)) : cuts.sort((a, b) => near(a.x, a.z) - near(b.x, b.z))[0];
    if (c && near(c.x, c.z) < 6 && Math.abs(c.y - g.y) < 2.5) {
      if (go(c.x, c.z, c.r + 1.1)) {
        this.faceTo(c.x, c.z);
        this.chop(Math.cos(c.line ?? 0), Math.sin(c.line ?? 0));
      }
      return;
    }
    const w = sagaWish(g, g.stage === "names" && c ? c : g.goal);
    if (!w || w.hold) return;
    if (w.jump) this.press("dodge");
    if (near(w.x, w.z) < 0.35) return;
    this.faceTo(w.x, w.z);
    const e = wrap(yawTo(g.x, g.z, w.x, w.z) - g.yaw);
    this.mv = [Math.sin(e), Math.cos(e)];
    this.sprint = w.run;
  }
  /** Step out of a blow that cannot be stopped. */
  private dodging() {
    const g = this.g,
      f = g.foes.find((q) => q.s === "wind" && q.atk && !q.mark && Math.hypot(q.x - g.x, q.z - g.z) < q.atk.reach + (q.atk.lunge ?? 0) + 0.8);
    if (!f) return false;
    const left = f.span - f.a;
    this.faceTo(f.x, f.z);
    if (left < 0.22 && f.atk!.raw) (this.mv = [1, -0.2]), this.press("dodge");
    else if (left < 0.16) {
      g.props.upright = f.atk!.line !== null && lineGap(f.atk!.line, 0) < 0.8 ? 1 : 0;
      this.guard = true;
    }
    return left < 0.35;
  }
  /** Never fight your way off an edge. */
  private brink() {
    const g = this.g,
      c = Math.cos(g.yaw),
      s = Math.sin(g.yaw),
      dx = this.mv[0] * c + this.mv[1] * s,
      dz = this.mv[0] * s - this.mv[1] * c;
    for (const k of [1.2, 2.6]) if (ground(g.x + dx * k, g.z + dz * k, g.y + 0.5) < g.y - 1.2) this.mv = [0, 0];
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
  /**
   * One thought of somebody who has never played and only does what the guide says: walk to the
   * mark, press or cut when told to, stand still when told to wait. It knows no maps and no goals.
   */
  /** Out of the way of a machine that has made up its mind: across its path, once it can't turn any more. */
  sidestep(): boolean {
    const g = this.g, P = standOf(g.mission)!;
    for (const m of g.spire!.m) {
      const dx = g.x - P.x - m.x, dz = g.z - P.z - m.z, d = Math.hypot(dx, dz);
      const now = (m.s === "click" && m.a > m.span * 0.74 && d < 7) || (m.s === "scrape" && m.a > m.span * 0.7) || (m.s === "charge" && d < 9 && m.a < 0.7);
      if (!now) continue;
      const fx = Math.sin(m.h), fz = -Math.cos(m.h), off = -dx * fz + dz * fx, side = off < 0 ? -1 : 1, x = -fz * side, z = fx * side, e = yawTo(0, 0, x, z) - g.yaw;
      this.mv = [Math.sin(e), Math.cos(e)];
      if (Math.abs(off) < 1.4) this.press("dodge");
      return true;
    }
    return false;
  }
  follow() {
    const g = this.g,
      s = guide(g);
    this.guard = this.sprint = this.still = false;
    this.mv = [0, 0];
    this.arm = 0;
    if (g.phase !== "play" || !s) return;
    if (g.props.mount) return this.gunner();
    const dials = ["r_crown.bridge", "r_market.audit", "r_line.cutoff"].includes(g.mission + "." + g.stage);
    if (g.prompt?.act === "interact" && !g.prompt.t.startsWith("Read the echo") && g.prompt.t !== "Let go" && !(s.k === "steer" && dials)) {
      // A wheel is taken and let go with the same button: once is enough.
      if (!dials || g.time - this.last > 0.5) (this.last = dials ? g.time : this.last), this.press("interact");
    }
    const run = (near = 1) => {
      if (!s.at) return true;
      // A corner on the way is gone right up to; only the end of it has a distance to stop at.
      if (s.to === "to the way round") near = Math.min(near, 0.5);
      const d = Math.hypot(s.at[0] - g.x, s.at[2] - g.z);
      this.faceTo(s.at[0], s.at[2]);
      const e = wrap(yawTo(g.x, g.z, s.at[0], s.at[2]) - g.yaw);
      if (d > near && Math.abs(e) < 1.2) this.mv = [Math.sin(e), Math.cos(e)];
      // Pressed against a corner, as anybody would: a step to the side.
      if (Math.hypot(g.x - this.spot[0], g.z - this.spot[1]) > 0.5 || d <= near || g.time - this.ran > 0.2) (this.spot = [g.x, g.z]), (this.wedged = g.time);
      this.ran = g.time;
      if (g.time - this.wedged > 1.5) (this.wedged = g.time), (this.aside = g.time + 0.5), (this.side = -this.side);
      if (g.time < this.aside && d > near) this.mv = [this.side, 0.2];
      this.sprint = d > 5 && g.sta > 25 && !s.quiet;
      return d <= near && Math.abs(e) < 0.3;
    };
    if (s.k === "steer" && dials) return void (this.mv = [Math.sign(s.lean ?? 0), 0]);
    if (g.spire && g.stage.startsWith("spire") && this.sidestep()) return;
    // At the bar: face the way it goes, lean on it, and bring it back to the middle.
    if (s.k === "steer" && (g.stage === "spirepush" || g.stage === "spirelock")) return this.faceTo(g.x, g.z - 10), void (this.mv = [Math.max(-1, Math.min(1, (s.lean ?? 0) / 12)), 1]);
    if (s.k === "steer") {
      this.mv = [Math.max(-1, Math.min(1, ((s.lean ?? 0) - (g.ride?.vOff ?? 0) * 0.9) / 22)), 1];
      if (g.mode === "sled" && s.at) this.mv = [Math.max(-1, Math.min(1, wrap(yawTo(g.x, g.z, s.at[0], s.at[2]) - g.sled!.h) * 2.4)), 1];
      return;
    }
    if (s.k === "beat") {
      if (g.ride && Math.abs(g.st - g.ride.next) < 0.05 && g.time - this.last > 0.4) (this.last = g.time), this.cut(0, -1);
      return;
    }
    if (s.k === "choice") {
      if (g.choice && g.st > 1.7 && g.time - this.last > 0.9) (this.last = g.time), this.cut(this.answer, 0);
      return;
    }
    if (g.stage === "blade" && g.st > 1 && !g.props.katana) return this.press("recentre");
    if (s.k === "wait" || s.k === "auto" || s.k === "free") return;
    if (s.k === "danger") {
      if (g.mode === "ride") return void (this.guard = true);
      if (g.stage === "throne" && !s.at) return void (this.guard = true);
      if (s.t.startsWith("Raise your guard")) return void (this.guard = true);
      // With both hands on something, a dodge is what lets go of it.
      if (s.t.startsWith("Let go and dodge") && run(0.4) === false && this.mv[1] + Math.abs(this.mv[0]) !== 0) this.press("dodge");
      return void run(0.4);
    }
    // Whoever is close and has seen us comes first, whatever else there is to do.
    const by = g.mission !== "lessons" && !g.props.yield && g.foes.some((f) => foeAlive(f) && f.seen && Math.hypot(f.x - g.x, f.z - g.z) < 7 && Math.abs(f.y - g.y) < 2.5 && (!standOf(g.mission) || clearWay(g.x, g.y, g.z, f.x, f.z, goneFrom(g))));
    if (s.k === "duel" || s.k === "fight" || by) {

      if (g.mission === "lessons" || s.k === "duel" || by) {
        const fought = this.fight();
        if (standOf(g.mission)?.up && fought) this.brink();
        if (fought) return;
      }
      // Too far to fight: the way there, as the arrow at the edge of the screen shows it.
      const f = g.foes.filter(foeAlive).sort((a, b) => Math.hypot(a.x - g.x, a.z - g.z) - Math.hypot(b.x - g.x, b.z - g.z))[0];
      if (!f) return;
      const [x, z] = g.mission === "shadow" ? wayTo(g.x, g.y, g.z, f.x, f.y, f.z) : standOf(g.mission) ? pathTo(g.mission, g.x, g.y, g.z, f.x, f.z, goneFrom(g)) : [f.x, f.z];
      return void this.walkTo(x, z, x === f.x && z === f.z ? 1.4 : 0.3);
    }
    if (g.stage === "still" && s.k === "hold") return void (run(1.9) && (this.still = true));
    if (s.id === "mirrors.eye:eye" && s.k === "aim") {
      if (!inLight(g.x, g.y, g.z, goneFrom(g))) return void this.walkTo(...roundTo(g.x, g.y, g.z, EYE_AT[0] + 9, EYE_AT[2] + 34, goneFrom(g)), 1);
      this.faceTo(s.at![0], s.at![2]);
      // Raised as the light arrives, not held up for it.
      this.guard = g.beam!.mode === "burn" || g.beam!.t > 1.4;
      return;
    }
    if (s.k === "hold" && s.why?.includes(" at her")) {
      const f = g.foes.filter((q) => foeAlive(q) && q.seen).sort((a, b) => Math.hypot(a.x - g.x, a.z - g.z) - Math.hypot(b.x - g.x, b.z - g.z))[0];
      if (f) return void this.walkTo(...pathTo(g.mission, g.x, g.y, g.z, f.x, f.z, goneFrom(g)), 1.4);
    }
    if (s.k === "cut" && !s.to) {
      const line = s.line ?? 0;
      if (g.mission === "furnace" && g.stage === "king") return void (run(2) && this.chop(1, 0));
      if (run(g.stage === "cut" ? 2 : g.mission === "sovereign" ? 1 : 1.9)) this.chop(Math.cos(line) * (s.lean || 1), Math.sin(line));
      return;
    }
    if (s.k === "hold" && s.id === "r_return.refuse:pulse") return void (run(5) && (this.guard = (s.pct ?? 0) > 92));
    const edge = s.to === "to the next shard" || s.to === "to the next platform";
    run(s.k === "aim" ? 1.6 : 0.5);
    if (edge) this.press("dodge");
  }
  /** In the glass: bring the sight onto whatever can be hit and hold the trigger while it is there. */
  gunner() {
    const g = this.g, e = eyeOf(g), m = flightMarks(g, 0).sort((a, b) => dist(a.at, e) - dist(b.at, e))[0];
    if (!m) return;
    const yaw = wrap(yawTo(e[0], e[2], m.at[0], m.at[2]) - g.yaw), pitch = Math.atan2(m.at[1] - e[1], Math.hypot(m.at[0] - e[0], m.at[2] - e[2])) - g.pitch;
    this.look[0] += Math.max(-0.12, Math.min(0.12, yaw * 0.6));
    this.look[1] += Math.max(-0.12, Math.min(0.12, pitch * 0.6));
    if (Math.hypot(yaw, pitch) < (m.r / dist(m.at, e)) * 0.8 && !g.kit.vent) this.press("fire");
  }
  /** Which way it answers the game's questions: -1 left, 1 right. */
  answer = -1;
  chop(dx: number, dy: number) {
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
      { gates, stones } = courseOf(g.mission),
      n = gates[Math.min(s.gate, gates.length - 1)];
    let to = yawTo(g.x, g.z, n.x, n.z);
    for (const [x, z, r] of stones) {
      const d = Math.hypot(x - g.x, z - g.z);
      const e = wrap(yawTo(g.x, g.z, x, z) - to);
      if (d < 75 && Math.abs(e) * d < r + 5) to -= Math.sign(e || 1) * ((r + 6) / d - Math.abs(e) + 0.02);
    }
    const e = wrap(to - s.h);
    this.mv = [Math.max(-1, Math.min(1, e * 3)), Math.abs(e) > 0.7 ? -0.4 : 1];
  }
}
/**
 * The same, on a phone with no motion and no camera hand: a stick, and the buttons. It never
 * touches the look pad but at the ship's guns. Whatever it can finish, a thumb can.
 */
export class Thumb extends Player {
  private shown = -9;
  private was = 0;
  /** Lets the Walk button do the walking. */
  go = false;
  /** Pressed by `send` for as long as this thought lasts. */
  private trigger = false;
  constructor(g: Sun) {
    super(g);
    this.now = Date.now();
  }
  send(extra: Record<string, unknown> = {}) {
    const g = this.g, s = guide(g), go = this.go && g.mode === "walk" && Math.hypot(...this.mv) > 0 && !g.lock && !!s?.at && !s.to?.startsWith("to the next") && s.k !== "danger" && s.k !== "steer" && !g.foes.some((f) => foeAlive(f) && f.seen && Math.hypot(f.x - g.x, f.z - g.z) < 16);
    const ok = sunInput(this.g, "phone", { seq: ++this.seq, t: this.now, mv: go ? [0, 0] : this.mv, go, look: this.look, btn: [...this.btn], sprint: this.sprint, guard: this.guard, still: this.still, hold: this.trigger, ready: true, ease: true, ...extra }, this.now);
    this.trigger = false;
    return ok;
  }
  /** The Cut button, except where a side is asked for. */
  cut(dx: number, dy: number, p = 0.62, k: "slash" | "thrust" = "slash") {
    const l = Math.hypot(dx, dy) || 1, own = !!this.g.choice;
    return this.send({ slash: { id: ++this.slash, dx: dx / l || 1, dy: dy / l, p: Math.min(p, 0.62), k: own ? k : "slash", ...(own ? {} : { auto: true }) } });
  }
  /** Nobody to hold a camera: ask to be shown, and not every moment. */
  faceTo(x: number, z: number) {
    const e = Math.abs(wrap(yawTo(this.g.x, this.g.z, x, z) - this.g.yaw));
    if (e > 0.28 && this.g.time - this.shown > 1.2) (this.shown = this.g.time), this.press("route");
  }
  walkTo(x: number, z: number, near = 1) {
    const d = Math.hypot(x - this.g.x, z - this.g.z), [ux, uz] = ["shadow", "mirrors"].includes(this.g.mission) ? [x, z] : skirt(this.g.x, this.g.y, this.g.z, x, z, 0.42, goneFrom(this.g)), e = wrap(yawTo(this.g.x, this.g.z, ux, uz) - this.g.yaw);
    this.mv = d > near ? [Math.sin(e), Math.cos(e)] : [0, 0];
    this.sprint = d > 12 && this.g.sta > 25;
    return d <= near;
  }
  shoot(_at: V3, id: GunId) {
    const g = this.g;
    if (g.kit.arm !== id) { if (g.time - this.was > 0.6) (this.was = g.time), this.press("arm"); return false; }
    this.guard = this.trigger = true;
    return true;
  }
  gunner() {
    const g = this.g, e = eyeOf(g), m = flightMarks(g, 0).sort((a, b) => dist(a.at, e) - dist(b.at, e))[0];
    this.trigger = !g.kit.vent;
    if (!m) return void (this.trigger = false);
    const yaw = wrap(yawTo(e[0], e[2], m.at[0], m.at[2]) - g.yaw), pitch = Math.atan2(m.at[1] - e[1], Math.hypot(m.at[0] - e[0], m.at[2] - e[2])) - g.pitch;
    // A thumb brings it roughly there; the rest is the help's.
    if (Math.hypot(yaw, pitch) > 0.3) (this.look[0] += Math.max(-0.05, Math.min(0.05, yaw * 0.3))), (this.look[1] += Math.max(-0.05, Math.min(0.05, pitch * 0.3)));
  }
}
export const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

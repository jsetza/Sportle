import { Scene, camera } from "./scene.ts";
import { SnapClock } from "./snapclock.ts";
import { HockeyGfx } from "./hockeygfx.ts";
import {
  body,
  clamp,
  colors,
  stepPuck,
  target,
  TUNING as C,
  sign,
  type Body,
  type Game,
  type XY,
} from "../shared/hockey.ts";
const themes = colors.map((row) =>
  row.map((s) =>
    [1, 3, 5].map((i) => (parseInt(s.slice(i, i + 2), 16) / 255) ** 2.2),
  ),
);
const white = [1, 1, 1],
  dark = [0.023, 0.034, 0.09];
function predict(s: Game, dt: number) {
  const p = { ...s.puck };
  if (s.phase === "playing" && !s.paused && !s.away)
    while (dt > 1e-7) {
      const h = Math.min(C.dt, dt);
      if (stepPuck(p, h) !== -1) break;
      dt -= h;
    }
  return p;
}
export class HockeyScene extends Scene {
  gfx: HockeyGfx;
  snaps = new SnapClock<Game>(95);
  matchState?: Game;
  table = 0;
  angleMode = 0;
  end = 0;
  menu = true;
  reduced = false;
  replays = true;
  replayAt = -1;
  replayBuffer: Game[] = [];
  lastTime = 0;
  lastId = 0;
  flashEnd = 0;
  freezeEnd = 0;
  shakeEnd = 0;
  previous = body();
  dx = 0;
  dy = 0;
  vp: number[] = [];
  hum?: GainNode;
  build() {
    this.gl.setStatic(new Float32Array(0));
    this.gl.setStaticFx(new Float32Array(0));
  }
  constructor(canvas: HTMLCanvasElement) {
    super(canvas);
    cancelAnimationFrame(this.raf);
    this.gfx = new HockeyGfx(this.gl);
    this.gl.hooks = this.gfx;
    this.render();
  }
  mapMouse(u: number, v: number): XY {
    // Invert the table's planar projection, including the perspective of the end camera.
    const m = this.vp,
      x = 2 * u - 1,
      y = 1 - 2 * v;
    const a = m[0] - x * m[3],
      b = m[8] - x * m[11],
      c = x * m[15] - m[12],
      d = m[1] - y * m[3],
      e = m[9] - y * m[11],
      f = y * m[15] - m[13];
    const k = (a * e - d * b) * 6;
    return { x: (c * e - b * f) / k, y: (a * f - d * c) / k };
  }
  receive(s: Game, stamp: number) {
    const old = this.matchState,
      now = performance.now();
    if (
      old &&
      old.round === s.round &&
      old.phase === "playing" &&
      s.phase === "playing" &&
      !s.away &&
      !s.paused
    ) {
      const ahead = this.snaps.presentAhead(now, 0.09);
      const a = predict(old, ahead),
        b = predict(
          s,
          clamp(ahead + (this.snaps.latestSt - stamp) / 1000, 0, 0.09),
        );
      this.dx = clamp(this.dx + a.x - b.x, -0.1, 0.1);
      this.dy = clamp(this.dy + a.y - b.y, -0.1, 0.1);
    } else {
      this.dx = this.dy = 0;
    }
    if (
      old?.phase === "playing" &&
      s.phase === "goal" &&
      this.replays &&
      !this.reduced &&
      s.mode !== 6 &&
      s.events.at(-1)?.kind === "goal"
    ) {
      this.replayBuffer = this.snaps.snaps
        .map((x) => x.s)
        .filter(
          (x) =>
            x.round === s.round &&
            x.time >= s.time - 1 &&
            x.phase === "playing",
        );
      if (this.replayBuffer.length > 3) this.replayAt = now;
    }
    this.snaps.push(s, stamp);
    this.matchState = s;
    this.table = s.table;
    if (s.phase !== "goal") this.replayAt = -1;
    for (const h of s.events)
      if (h.id > this.lastId) {
        this.lastId = h.id;
        if (s.time - h.time > 0.18) continue;
        if (h.kind === "goal") {
          this.shakeEnd = now + 240;
          this.tone(248, 329, 0.66, 0.145, "sawtooth");
          this.tone(372, 493, 0.72, 0.075, "square");
          this.click(990, 0.42, 0.9, 0.23, "lowpass");
        } else if (h.kind === "hit") {
          this.flashEnd = now + 60;
          if (h.power > 8) this.freezeEnd = now + 20;
          this.click(
            1300 + h.power * 190,
            0.7,
            0.065,
            Math.min(0.34, h.power * 0.04),
            "bandpass",
          );
          this.tone(370 + h.power * 47, 147, 0.067, 0.08, "triangle");
        } else
          this.tone(
            157 + Math.min(170, h.power * 12),
            56,
            0.087,
            Math.min(0.12, h.power * 0.022),
          );
      }
    if (!this.hum && this.audio) {
      const a = this.audio,
        o = a.createOscillator();
      this.hum = a.createGain();
      this.hum.gain.value = 0;
      o.frequency.value = 72;
      o.connect(this.hum).connect(this.sfxOut());
      o.start();
    }
    if (this.hum && this.audio)
      this.hum.gain.setTargetAtTime(
        s.phase === "playing" && !s.paused && !s.away && !this.muted
          ? 0.018
          : 0,
        this.audio.currentTime,
        0.065,
      );
  }
  cached(name: string, key: string, build: () => void) {
    this.gl.layer(name, key, () => {
      const prev = this.vertices;
      this.vertices = [];
      build();
      const out = new Float32Array(this.vertices);
      this.vertices = prev;
      return out;
    });
  }
  rink(s: Game | undefined, palette: number[][]) {
    this.cached("table", this.table + "-" + (s?.players.length || 2), () => {
      this.material(0.45);
      this.box(0, -0.225, 0, 12.28, 0.34, 6.32, dark);
      for (const d of [-1, 1]) {
        const side = d > 0 ? 1 : 0,
          ink = palette[side];
        for (const z of [-1, 1]) {
          this.material(0.55);
          this.box(d * 2.79, 0.015, z * 3.08, 5.55, 0.24, 0.16, dark);
          this.box(d * 6.08, 0.018, z * 1.91, 0.16, 0.23, 2.13, dark);
          this.with([0.1, 2.3], () => {
            this.box(d * 2.78, 0.141, z * 3.05, 5.54, 0.028, 0.042, ink);
            this.box(d * 6.04, 0.142, z * 1.86, 0.052, 0.032, 2.1, ink);
            this.blob(
              d * 6,
              0.09,
              z * 0.78,
              0.066,
              0.12,
              0.066,
              white,
              0,
              4,
              10,
            );
            this.box(d * 6.14, 0.012, 0, 0.06, 0.05, 1.53, ink);
            for (let j = 0; j < 9; j++) {
              const a = (j * Math.PI) / 16;
              this.blob(
                d * (5.52 + 0.51 * Math.cos(a)),
                0.12,
                z * (2.52 + 0.51 * Math.sin(a)),
                0.058,
                0.035,
                0.058,
                ink,
                0,
                3,
                6,
              );
            }
          });
        }
        // The arena mascots stand outside the rails, facing into the table.
        const count = s?.players.filter((p) => p.team === side).length ?? 1;
        for (let i = 0; i < count; i++) {
          const begin = this.vertices.length;
          this.mascotBody(
            {
              team: side,
              hand: "right",
              bot: false,
              id: "bench" + side + i,
              body: ink,
              outfit: "cap",
            },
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
              arms: () => {
                for (const u of [-1, 1])
                  this.blob(0.42 * u, 0.77, -0.18, 0.18, 0.19, 0.23, white);
              },
            },
          );
          for (let k = begin; k < this.vertices.length; k += 13) {
            const a = this.vertices[k],
              b = this.vertices[k + 2],
              nx = this.vertices[k + 3];
            this.vertices[k] = d * 6.7 + b * 0.76;
            this.vertices[k + 1] = this.vertices[k + 1] * 0.76 - 0.3;
            this.vertices[k + 2] =
              (count > 1 ? (i ? 1 : -1) * 1.27 : 0) - a * 0.76;
            this.vertices[k + 3] = this.vertices[k + 5];
            this.vertices[k + 5] = -nx;
          }
        }
      }
    });
    const name = (team: number) =>
      s?.players
        .filter((p) => p.team === team)
        .map(
          (p) =>
            p.name
              .toUpperCase()
              .replace(/[^A-Z0-9]/g, "")
              .slice(0, s.players.length > 2 ? 3 : 6) || "P" + (team + 1),
        )
        .join(" ") || "";
    const label =
      s && s.mode !== 0
        ? name(0) +
          "  " +
          s.score[0] +
          "   G" +
          s.game +
          (s.to === 0 ? "  " + Math.ceil(s.remain) : "") +
          "   " +
          s.score[1] +
          "  " +
          name(1)
        : "SPORTLE";
    this.cached("led", label + "-" + this.table, () => {
      this.material(0.6);
      const half = s?.mode ? 4.3 : 2.5;
      this.box(0, 0.5, -3.52, half * 2, 0.93, 0.16, dark);
      const size = Math.min(
        0.083,
        (half * 2 - 0.6) / this.text(label, 0, 0, 0, 1, 1, 0, white, false),
      );
      this.with([0.2, 0.79], () => {
        const w = this.text(label, 0, 0, 0, size, 1, 0, white, false);
        this.text(label, -w / 2, 0.5 - 3 * size, -3.42, size, 1, 0, white);
        for (const d of [-1, 1])
          this.box(
            (half - 0.09) * d,
            0.5,
            -3.42,
            0.038,
            0.8,
            0.022,
            palette[d > 0 ? 1 : 0],
          );
      });
    });
  }
  render = () => {
    this.raf = requestAnimationFrame(this.render);
    const canvas = this.canvas,
      w = Math.round(canvas.clientWidth * this.gl.scale),
      h = Math.round(canvas.clientHeight * this.gl.scale);
    if (!w || !h) return;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const now = performance.now(),
      t = now / 1000,
      dt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const palette = themes[this.table];
    let s = this.matchState;
    if (this.replayAt >= 0) {
      const a = (now - this.replayAt) / 2000;
      if (a >= 1) this.replayAt = -1;
      else s = this.replayBuffer[Math.floor(a * this.replayBuffer.length)];
    }
    const live = s && s.phase !== "lobby";
    const ahead =
      s && s.phase === "playing" && !s.away && !s.paused && this.replayAt < 0
        ? this.snaps.presentAhead(now, 0.09)
        : 0;
    let puck =
      s && live
        ? predict(s, ahead)
        : body(0.71 * Math.sin(t * 1.96), 0.365 * Math.sin(t * 3.92), 1.5, 1);
    const decay = Math.exp(-dt / 0.08);
    this.dx *= decay;
    this.dy *= decay;
    puck.x += this.dx;
    puck.y += this.dy;
    if (now < this.freezeEnd && !this.reduced) puck = this.previous;
    this.previous = puck;
    const players =
      s && live
        ? s.players.map((p) => ({
            ...p,
            ...target(
              p.team,
              p.x + p.vx * Math.min(0.06, ahead),
              p.y + p.vy * Math.min(0.06, ahead),
            ),
          }))
        : [
            body(-0.811, 0.23 * Math.cos(t * 2)),
            body(0.811, -0.23 * Math.cos(t * 2)),
          ];
    this.vertices = [];
    this.fxv = [];
    this.rink(live ? s : undefined, palette);
    this.gfx.home = palette[0];
    this.gfx.away = palette[1];
    this.gfx.ice = Number(this.table === 2);
    this.gfx.reduced = this.reduced;
    this.gfx.update(live ? s : undefined, puck, players);
    const low = this.gl.quality === "low",
      n = low ? 16 : 28;
    for (let i = 0; i < players.length; i++) {
      const b = players[i],
        team = live ? s!.players[i].team : i,
        ink = palette[team],
        x = 6 * b.x,
        z = 6 * b.y;
      this.material(1.1, 0.12);
      this.blob(x, 0.092, z, 0.289, 0.102, 0.289, dark, 0, 5, n);
      this.blob(x, 0.176, z, 0.21, 0.107, 0.21, ink, 0, 5, n);
      this.with([0.4, 2.6], () => {
        this.ring(x, z, 0.275, ink, 0.121, 0.038, n);
        if (team) this.ring(x, z, 0.213, white, 0.19, 0.023, n);
      });
      this.blob(
        x + b.vx * 0.008,
        0.295,
        z + b.vy * 0.008,
        0.102,
        0.119,
        0.102,
        dark,
        0.045,
        5,
        14,
      );
      this.with([0.5, 0.85], () =>
        this.blob(
          x + b.vx * 0.008,
          0.428,
          z + b.vy * 0.008,
          0.079,
          0.021,
          0.079,
          ink,
          0,
          3,
          12,
        ),
      );
    }
    const x = puck.x * 6,
      z = puck.y * 6;
    this.with([0.5, 2.5], () => {
      this.blob(
        x,
        0.077,
        z,
        0.192,
        0.076,
        0.192,
        now < this.flashEnd && !this.reduced ? white : [0.52, 0.84, 1],
        0,
        5,
        n,
      );
      this.ring(x, z, 0.183, white, 0.105, 0.037, n);
    });
    if (s?.limit && s.held >= 4 && s.phase === "playing")
      this.with([0.1, 2], () => {
        for (let i = 0; i < (7 - s!.held) * 8; i++)
          this.box(
            x + 0.37 * Math.sin((i * Math.PI) / 12),
            0.05,
            z - 0.37 * Math.cos((i * Math.PI) / 12),
            0.055,
            0.023,
            0.055,
            [1, 0.52, 0.03],
          );
      });
    const aspect = w / h,
      menu = this.menu && aspect > 1.15;
    const distance = Math.max(12.15, 19.4 / aspect) * (menu ? 1.48 : 1);
    const shake = this.reduced
      ? 0
      : Math.max(0, (this.shakeEnd - now) / 240) * 0.075 * Math.sin(now * 0.11);
    const eye =
      this.angleMode === 2
        ? [-sign(this.end) * 9.8, 16.3, shake]
        : this.angleMode === 1
          ? [0, distance, 0.01]
          : [shake, distance * 0.82, distance * 0.574];
    this.vp = camera(
      aspect,
      eye,
      [0, 0, 0],
      this.angleMode === 2 ? 48 : 44,
      menu ? 0.355 : 0,
    );
    this.gl.frame(
      w,
      h,
      {
        sky: [0.005, 0.009, 0.028],
        fogNear: 32,
        fogFar: 75,
        sunDir: [0.28, -0.86, 0.45],
        sunColor: [0.23, 0.34, 0.63],
        skyAmb: [0.47, 0.55, 0.78],
        groundAmb: [0.04, 0.07, 0.22],
        spots: [],
        exposure: 1,
        bloom: 0.235,
      },
      [
        {
          rect: [0, 0, w, h],
          vp: this.vp,
          eye,
          dynamic: new Float32Array(this.vertices),
          fx: new Float32Array(0),
        },
      ],
      {
        rgbSplit: 0,
        speedLines: 0,
        flash: 0,
        vignette: 0.37,
        focus: [0.5, 0.5],
      },
      t,
    );
  };
}

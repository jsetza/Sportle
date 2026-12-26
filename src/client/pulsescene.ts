import { Scene, camera } from "./scene.ts";
import { calm, SURF } from "./surfaces.ts";
import type { Lighting } from "./renderer.ts";
import { tracks, energy, barAt } from "../shared/pulsetracks.ts";
const { sin, cos, PI } = Math;
const mint = [0.28, 1, 0.83],
  lilac = [0.66, 0.35, 1],
  gold = [1, 0.75, 0.31];
export class PulseScene extends Scene {
  venue = 0;
  song = 0;
  beat = -1;
  power = 0.78;
  reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  playing = false;
  streak = 0;
  dressed = -1;
  build() {
    this.gl.setStatic(new Float32Array(0));
    this.gl.setStaticFx(new Float32Array(0));
  }
  constructor(c: HTMLCanvasElement) {
    super(c);
    cancelAnimationFrame(this.raf);
    this.render();
  }
  render = () => {
    this.raf = requestAnimationFrame(this.render);
    const c = this.canvas,
      w = Math.round(c.clientWidth * this.gl.scale),
      h = Math.round(c.clientHeight * this.gl.scale);
    if (!w || !h) return;
    if (w !== c.width) c.width = w;
    if (h !== c.height) c.height = h;
    const clock = performance.now() / 1000,
      b = this.beat < 0 ? (clock * tracks[this.song].bpm) / 60 : this.beat;
    const v = this.venue,
      t = this.reduced ? 0.6 : b * 0.29,
      p = this.reduced ? 0.18 : this.power * (1 - (b % 1)) ** 3;
    const glow =
      0.34 + this.power * energy[barAt(b)] * 0.72 + this.streak * 0.009;
    const ink = [0.034, 0.038, 0.126],
      a = [mint, lilac, gold, lilac, mint][v],
      secondary = [lilac, mint, lilac, mint, gold][v];
    const light: Lighting = {
      sky: [
        [0.012, 0.033, 0.108],
        [0.045, 0.009, 0.086],
        [0.21, 0.067, 0.048],
        [0.009, 0.005, 0.042],
        [0.008, 0.065, 0.069],
      ][v] as Lighting["sky"],
      fogNear: 12,
      fogFar: 59,
      sunDir: [0.35, -0.81, 0.46],
      sunColor: [0.58, 0.55, 0.95],
      skyAmb: [0.54, 0.56, 0.85],
      groundAmb: [0.1, 0.1, 0.32],
      spots: [],
      exposure: 1.1,
      bloom: 0.42 * this.power,
    };
    if (this.dressed !== v) {
      this.dressed = v;
      const sky = light.sky.map((x) => x ** 1.9) as [number, number, number],
        glowing = a.map((x) => x ** 2.2 * 0.07) as [number, number, number];
      this.dress(calm(sky, { horizon: sky.map((x, i) => x * 1.3 + glowing[i]) as [number, number, number], stars: 0.8, clouds: 0.5, cloudLit: glowing.map((x) => x * 0.8 + 0.01) as [number, number, number], cloudShade: sky, room: a.map((x) => x * 0.8) as [number, number, number], ridge: [1, 4, 3, 0, 1][v], ridgeHigh: [0.07, 0.3, 0.2, 0.1, 0.12][v], ridgeCol: sky.map((x) => x * 0.35) as [number, number, number] }));
    }
    this.vertices = [];
    this.fxv = [];
    this.mat = [0.4, 0, 0, 0];
    const dot = (x: number, y: number, z: number, r: number, col: number[]) =>
      this.blob(x, y, z, r, r, r, col, 0, 3, 6);
    this.with([0.15, glow], () => {
      for (let i = 0; i < 100; i++)
        dot(
          28 * sin(i * 42),
          12 * cos(i * 16.4) + 3,
          -15 - (i % 18),
          0.026 + (i % 5) * 0.009,
          i % 3 ? a : secondary,
        );
    });
    if (v !== 3) {
      this.surf(v === 0 ? SURF.water : v === 4 ? SURF.grass : SURF.acrylic, v === 0 ? 0.35 : 0.8);
      this.box(0, -3.1, -9, 68, 0.2, 64, this.rich && v === 4 ? [0.03, 0.2, 0.16] : ink);
      this.mat = [0.4, 0, 0, 0];
    }
    for (let i = 0; i < 48; i++) {
      const side = i % 2 ? 1 : -1,
        z = 6 - i * 0.72,
        x = side * (6 + sin(i * 48) * 1.5);
      if (v === 0) {
        this.with([0.35, 0.4], () => {
          for (let j = 0; j < 4; j++)
            this.box(
              sin(i * 13 + j * 61) * 8,
              -2.92 + 0.035 * sin(t + i),
              z - j * 0.23,
              0.35 + 1.6 * Math.abs(cos(j * 3 + i + t)),
              0.022,
              0.049,
              j === 1 ? a : secondary,
            );
        });
      } else if (v === 1 || v === 2) {
        const height = v === 1 ? 3 + 3 * cos(i * 19) + 1.4 * p : 6 + 0.5 * p;
        this.box(x, height / 2 - 3, z, 1, height, 1, ink);
        this.with([0.5, glow], () => {
          this.box(x, height - 3, z, 1.03, 0.1, 1.03, i % 3 ? a : secondary);
          this.box(x - side * 0.515, height / 2 - 3, z, 0.035, height, 0.13, a);
        });
      } else if (v === 3) {
        if (i % 6 < 2)
          dot(
            x * 1.28,
            4 * sin(i * 9),
            z - 7,
            0.31 + (i % 5) * 0.21,
            i % 2 ? a : secondary,
          );
      } else {
        const y = 2 + 2.2 * sin(i * 1.6) + p;
        this.box(x, y / 2 - 3, z, 0.06, y, 0.06, a);
        this.with([0.25, glow], () => {
          for (let j = 0; j < 5; j++)
            dot(
              x + 0.27 * cos(j * 1.257 + t),
              y - 3 + 0.27 * sin(j * 1.257 + t),
              z,
              0.17,
              j % 2 ? a : secondary,
            );
        });
      }
    }
    const focus = this.playing ? 0 : Math.min(4.6, (w / h) * 2.55);
    for (let j = 0; j < 4; j++) {
      const r = (this.playing ? 5.5 : 2.65) + j * 0.38 + 0.19 * p,
        steps = this.gl.quality === "low" ? 50 : 84;
      this.with([0.28, glow], () => {
        for (let i = 0; i < steps; i++) {
          const u = (i * PI * 2) / steps,
            tilt = t * (j % 2 ? 1 : -1) + j * 1.51;
          const x = cos(u) * r,
            y = sin(u) * r * (0.45 + 0.38 * sin(tilt)),
            z = sin(u) * r * 0.78 * cos(tilt);
          const width =
            0.042 + 0.085 * (1 + sin(u * 8 + t * 4 + j)) * (0.4 + p);
          this.box(
            focus + x * cos(tilt) - y * sin(tilt),
            0.42 + y * cos(tilt) + x * sin(tilt),
            z - 6,
            width,
            width,
            0.16,
            j === 0 ? gold : j % 2 ? a : secondary,
            0,
            u,
            tilt,
          );
          if (i % 13 === 0)
            dot(
              focus + x * cos(tilt) - y * sin(tilt),
              0.42 + y * cos(tilt) + x * sin(tilt),
              z - 6,
              0.115,
              a,
            );
        }
      });
    }
    if (!this.playing) {
      this.with([0.3, 1.12], () => dot(focus, 0.42, -6, 0.85 + 0.17 * p, a));
      for (let i = -38; i <= 38; i++) {
        const y =
          0.1 +
          (0.6 + p * 0.65) * Math.abs(sin(i * 1.4 + t * 5) * cos(i * 0.27 + t));
        this.with([0.25, 0.83], () =>
          this.box(
            focus + i * 0.148,
            -2.9 + y / 2,
            -3,
            0.069,
            y,
            0.07,
            i % 4 ? a : secondary,
          ),
        );
      }
    }
    const eye = [0, 1.05, 9],
      vp = camera(w / h, eye, [0, 0.1, -6], 43, 0);
    this.gl.frame(
      w,
      h,
      light,
      [
        {
          rect: [0, 0, w, h],
          vp,
          eye,
          dynamic: new Float32Array(this.vertices),
          fx: new Float32Array(this.fxv),
        },
      ],
      { ...this.fx.post(performance.now()), vignette: 0.45, focus: [0.5, 0.5] },
      clock,
    );
  };
}

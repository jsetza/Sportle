import { surface, wave } from "../shared/fishing.ts";
import { Scene, camera } from "./scene.ts";
import {
  colors,
  fish,
  angler,
  type Lake,
  type Player,
} from "../shared/fishing.ts";
import type { Lighting } from "./renderer.ts";
const rgb = (c: string) =>
  [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
const { sin, cos, PI } = Math;
const preview = angler("preview", "");
preview.stage = "wait";
preview.z = 11;
preview.x = -2;
export class FishScene extends Scene {
  lake?: Lake;
  spot = 0;
  hour = 2;
  eyePos = [5, 4, 9];
  look = [0, 1, -9];
  prev = "";
  nextClick = 0;
  nextBird = 0;
  build() {
    this.gl.setStatic(new Float32Array(0));
    this.gl.setStaticFx(new Float32Array(0));
  }
  constructor(canvas: HTMLCanvasElement) {
    super(canvas);
    cancelAnimationFrame(this.raf);
    this.render();
  }
  segment(a: number[], b: number[], r: number, c: number[]) {
    const [x, y, z] = b.map((v, i) => v - a[i]),
      length = Math.hypot(x, y, z);
    this.box(
      a[0] + x / 2,
      a[1] + y / 2,
      a[2] + z / 2,
      r,
      r,
      length,
      c,
      -Math.atan2(y, Math.hypot(z, x)),
      0,
      Math.atan2(x, z),
    );
  }
  creature(k: number, x: number, y: number, z: number, t: number, s = 1) {
    const col = rgb(fish[k].color),
      h = s * (0.14 + 0.038 * (k % 4));
    this.blob(x, y, z, 0.48 * s, h, 0.14 * s, col, 0, 5, 10);
    this.blob(
      x + 0.26 * s,
      y + 0.03,
      z + 0.11 * s,
      0.04 * s,
      0.04 * s,
      0.04 * s,
      [0.04, 0.09, 0.16],
    );
    this.blob(
      x - 0.46 * s,
      y,
      z + sin(13 * t) * s * 0.09,
      0.13 * s,
      h * 1.2,
      0.06 * s,
      col,
      0,
      3,
      4,
    );
    for (let j = 0; j < 1 + (k % 4); j++)
      this.blob(
        x - j * 0.08 * s,
        y + 0.02,
        z,
        0.024 * s,
        h * 0.92,
        0.15 * s,
        [1, 0.93, 0.64],
        0,
        4,
        6,
      );
  }
  render = () => {
    this.raf = requestAnimationFrame(this.render);
    const c = this.canvas,
      w = Math.round(c.clientWidth * this.gl.scale),
      h = Math.round(c.clientHeight * this.gl.scale);
    if (!w || !h) return;
    if (c.width !== w) c.width = w;
    if (c.height !== h) c.height = h;
    const t = performance.now() / 1000,
      g = this.lake,
      ps = g?.players.length ? g.players : [preview],
      spot = g?.spot ?? this.spot,
      ice = spot === 3,
      sea = spot === 2,
      low = this.gl.quality === "low";
    const hour = g?.time ?? this.hour,
      night = hour === 3;
    const sky = (
      [
        [0.84, 0.69, 0.65],
        [0.34, 0.72, 1],
        [1, 0.48, 0.23],
        [0.014, 0.035, 0.11],
      ] as Lighting["sky"][]
    )[hour];
    const light: Lighting = {
      sky,
      fogNear: hour === 0 ? 10 : 26,
      fogFar: hour === 0 ? 52 : 82,
      sunDir: [0.36, -0.8, -0.48],
      sunColor: night ? [0.24, 0.32, 0.55] : [1, 0.82, 0.65],
      skyAmb: night ? [0.22, 0.28, 0.46] : [0.68, 0.76, 0.85],
      groundAmb: [0.15, 0.21, 0.25],
      spots: [],
      exposure: 1,
      bloom: 0.36,
    };
    this.vertices = [];
    this.fxv = [];
    this.mat = [0.18, 0, 0, 0];
    const dot = (x: number, y: number, z: number, r: number, col: number[]) =>
      this.blob(x, y, z, r, r, r, col, 0, 4, 7);
    this.with([0.2, 1.2], () =>
      dot(4, 9, -43, night ? 2 : 4, night ? [0.75, 0.91, 1] : [1, 0.87, 0.47]),
    );
    for (let i = -14; i < 15; i++) {
      const x = i * 3;
      if (!sea) {
        this.blob(
          x,
          0,
          -42,
          8,
          4 + sin(i * 4) * 2.6,
          7,
          ice ? [0.83, 0.94, 1] : [0.18, 0.34, 0.42],
          0,
          4,
          5,
        );
        for (let j = 0; j < 3; j++)
          this.blob(
            x,
            (1 + j) * (0.9 + 0.35 * cos(i * 41)),
            -31 + sin(i * 31) * 2,
            1.9 - j * 0.47,
            2,
            1.9 - j * 0.47,
            ice ? [0.71, 0.91, 1] : [0.07, 0.33 + j * 0.04, 0.29],
            0,
            2,
            6,
          );
      } else if (i % 4 === 0)
        for (const side of [-1, 1])
          this.segment(
            [x, 5 + cos(i), -25],
            [x + side, 5 + cos(i) + sin(t * 3 + i) * 0.5, -25],
            0.08,
            [1, 1, 1],
          );
    }
    const height = (x: number, z: number) =>
      ice ? 0 : wave(spot) * sin(x * 1.3 + t * 2 + z) * cos(z * 2 + t);
    this.mat = [low ? 0.1 : 0.84, 0, 0, 0];
    for (let z = -54; z < 14; z += 2)
      for (let x = -50; x < 50; x += 2) {
        const pt = (a: number, b: number) => [a, height(a, b), b],
          a = pt(x, z),
          b = pt(x + 2, z),
          d = pt(x, z + 2),
          e = pt(x + 2, z + 2);
        const u = Math.max(0, 1 - Math.abs(z) / 35),
          sun =
            !low &&
            Math.abs(x + z * 0.32) < 2 + sin(t + z) &&
            cos(z * 5 + t) > 0.3;
        const water = ice
          ? [0.65, 0.86, 0.94]
          : sun && !night
            ? [0.25, 0.55 + u * 0.2, 0.65]
            : [0.045 + 0.12 * u, 0.31 + 0.4 * u, 0.51 + 0.23 * u].map(
                (v, i) => v * 0.88 + (low ? 0 : sky[i] * 0.12),
              );
        this.tri(a, d, b, water);
        this.tri(b, d, e, water);
      }
    if (!low && !ice)
      for (let i = 0; i < 80; i++) {
        const z = -2 - i * 0.5,
          x = sin(i * 39) * 2.8 - z * 0.1;
        this.blob(
          x,
          height(x, z) + 0.065,
          z,
          0.16 + 0.14 * cos(i + t * 2),
          0.012,
          0.035,
          night ? [0.45, 0.63, 0.89] : [1, 0.89, 0.65],
          0,
          2,
          6,
        );
      }
    this.mat = [0.15, 0, 0, 0];
    if (!ice) {
      for (let j = 0; j < 16; j++)
        this.box(
          0,
          surface.dockY,
          j * 0.48 - 0.28,
          11,
          surface.dockThickness,
          0.46,
          [0.58 + 0.04 * (j % 2), 0.36, 0.23],
        );
      for (const x of [-5.25, 5.25])
        this.box(x, 0.32, 0, 0.3, 1.6, 0.3, [0.33, 0.21, 0.14]);
    }
    if (g && !ice && !sea)
      for (const q of g.shoal)
        this.blob(
          q.x,
          0.05,
          -q.z,
          0.56,
          0.012,
          0.15,
          [0.06, 0.4, 0.44],
          0,
          3,
          6,
        );
    if (g?.weather === 1) light.fogFar = 42;
    if (g?.weather === 2 && !low)
      for (let j = 0; j < 80; j++) {
        const y = 8 - ((t * (ice ? 1 : 5) + j * 7.81) % 8);
        this.blob(
          13 * sin(j * 81) + 0.2 * y,
          y,
          -j % 28,
          0.018,
          ice ? 0.025 : 0.12,
          0.018,
          [0.81, 0.94, 1],
          0,
          2,
          4,
        );
      }
    if (spot === 0) {
      for (let j = 0; j < 22; j++) {
        const x = -5 + sin(j * 25) * 2,
          z = -13 + cos(j * 3) * 4;
        this.blob(
          x,
          surface.padY + j * 0.002,
          z,
          0.45,
          surface.padRadiusY,
          0.34,
          [0.28, 0.64, 0.27],
          0,
          3,
          8,
        );
        if (j % 3 === 0) dot(x, 0.2, z, 0.13, [1, 0.63, 0.8]);
      }
      this.blob(8, 0.3, -16, 2.3, 0.65, 1, [0.75, 0.28, 0.14], 0, 4, 8);
      this.blob(8, 0.64, -16, 2, 0.42, 0.85, [0.95, 0.72, 0.44], 0, 4, 8);
    }
    if (spot === 1)
      for (let j = 0; j < 12; j++)
        this.blob(
          5 + sin(j * 7) * 2,
          0,
          -j * 2,
          1,
          0.6 + sin(j) * 0.3,
          0.68,
          [0.35, 0.4, 0.44],
          0,
          4,
          6,
        );
    if (night)
      for (let i = 0; i < 45; i++)
        this.with([0.3, 2], () =>
          dot(sin(i * 5) * 12, 1 + cos(i + t), -i * 0.5, 0.035, [1, 1, 0.3]),
        );
    const photo = ps.find((p) => p.stage === "photo"),
      active =
        photo ||
        ps.find((p) => p.stage === "bite" || p.stage === "nibble") ||
        ps.find((p) => p.stage === "fight" || p.stage === "flight") ||
        ps[0];
    ps.forEach((p, i) => {
      const x = p.origin,
        col = rgb(colors[i]),
        skin = [0.98, 0.7, 0.49],
        y = ice ? 0 : 0.37;
      if (ice)
        this.blob(
          x,
          surface.iceY,
          -2,
          0.85,
          surface.iceRadiusY,
          0.85,
          [0.04, 0.2, 0.3],
          0,
          3,
          14,
        );
      this.blob(x, 0.65 + y, 0, 0.36, 0.57, 0.31, col);
      dot(x, 1.36 + y, 0, 0.35, skin);
      this.blob(x, 1.61 + y, 0, 0.43, 0.18, 0.43, col);
      for (const side of [-1, 1]) {
        this.blob(
          x + side * 0.19,
          y + 0.14,
          0,
          0.15,
          0.17,
          0.22,
          [0.1, 0.14, 0.21],
        );
        dot(x + side * 0.12, 1.38 + y, 0.33, 0.035, [0.04, 0.09, 0.12]);
        this.segment(
          [x + side * 0.25, y + 0.83, 0],
          [x + side * 0.33, y + 0.93, photo === p ? 0.42 : -0.34],
          0.14,
          skin,
        );
      }
      if (p.stage === "photo") {
        this.creature(p.kind, x, y + 0.98, 0.55, t, 1.25);
        return;
      }
      if (p.stage === "release") {
        this.creature(
          p.kind,
          x + p.age * 2,
          0.43 - p.age * 0.28,
          -1 - p.age,
          t,
        );
        return;
      }
      const tip = [x + 0.35 + p.lean, p.dip ? 1.1 : 2.54, -1.75];
      this.segment([x + 0.3, y + 0.94, -0.35], tip, 0.048, [0.13, 0.15, 0.22]);
      if (["idle", "drill", "lost"].includes(p.stage)) return;
      const z = -p.z,
        by =
          p.stage === "flight"
            ? p.y
            : p.stage === "bite"
              ? -0.16
              : 0.16 + 0.045 * sin(t * (p.stage === "nibble" ? 35 : 3));
      const end = [p.x, by, z];
      let last = tip;
      for (let j = 1; j <= 14; j++) {
        const u = j / 14,
          v = end.map(
            (v, k) =>
              tip[k] +
              u * (v - tip[k]) -
              (k === 1 ? sin(PI * u) * (1 - p.tension) : 0),
          );
        this.segment(last, v, 0.029, p.tension > 0.87 ? [1, 0.1, 0.12] : col);
        last = v;
      }
      this.with([0.2, night ? 2 : 0.3], () => dot(p.x, by, z, 0.19, col));
      if (p.stage !== "flight") {
        const r = 0.3 + (t % 1) * 0.84;
        for (let j = 0; j < 16; j++)
          this.blob(
            p.x + cos((j * PI) / 8) * r,
            0.1,
            z + sin((j * PI) / 8) * r,
            0.078,
            0.012,
            0.072,
            [0.73, 0.97, 1],
            0,
            2,
            4,
          );
        if (p.kind >= 0)
          this.blob(
            p.x + Math.max(0, 1 - p.age),
            0.048,
            z,
            0.58,
            0.018,
            0.2,
            [0.06, 0.27, 0.32],
            0,
            2,
            6,
          );
        if (p.stage === "wait" && p.age < 0.45)
          for (let j = 0; j < 10; j++)
            dot(
              p.x + cos(j) * p.age * 2,
              3 * p.age * (1 - p.age / 0.45),
              z + sin(j) * p.age * 2,
              0.05,
              [0.85, 1, 1],
            );
        if (p.jump > 0) {
          this.creature(p.kind, p.x, p.jump * 1.8, z, t);
          for (let j = 0; j < 12; j++)
            dot(
              p.x + sin(j) * 0.6,
              p.jump * Math.abs(cos(j)),
              z + cos(j) * 0.6,
              0.055,
              [0.8, 1, 1],
            );
        }
      }
    });
    const near =
        ps.length === 1 &&
        (active.stage === "nibble" || active.stage === "bite"),
      follow =
        !!g &&
        g.phase === "play" &&
        ps.length === 1 &&
        ["flight", "fight", "wait"].includes(active.stage);
    const eye =
      !g || g.phase === "lobby"
        ? [-2, 3.4, 7]
        : photo
          ? [photo.origin + 1, 1.9, 4.3]
          : near
            ? [active.x + 1, 1.8, 4 - active.z]
            : follow
              ? [active.x * 0.7 + 2, 4, 7 - active.z * 0.66]
              : [3, 4.3, 9];
    const target =
      !g || g.phase === "lobby"
        ? [-5, 2, -14]
        : photo
          ? [photo.origin, 1.5, 0]
          : near || follow
            ? [active.x, 0.36, -active.z]
            : [0, 1, -9];
    for (let i = 0; i < 3; i++) {
      this.eyePos[i] += (eye[i] - this.eyePos[i]) * 0.14;
      this.look[i] += (target[i] - this.look[i]) * 0.14;
    }
    const vp = camera(w / h, this.eyePos, this.look, 49, 0);
    this.tags = ps
      .filter((p) => p.name)
      .map((p, i) => ({
        id: p.id,
        name: p.name,
        team: i % 2,
        x: p.origin,
        y: 2.6,
        z: 0,
      }));
    for (const el of this.tagEls.values()) el.style.display = "none";
    this.placeTags(vp, 0, c.clientWidth, 0, new Set());
    this.tags.forEach((tag, i) => {
      const label = this.tagEls.get(tag.id + "@0");
      if (label) label.style.color = label.style.borderColor = colors[i];
    });
    this.gl.frame(
      w,
      h,
      light,
      [
        {
          rect: [0, 0, w, h],
          vp,
          eye: this.eyePos,
          dynamic: new Float32Array(this.vertices),
          fx: new Float32Array(this.fxv),
        },
      ],
      { ...this.fx.post(performance.now()), vignette: 0.25, focus: [0.5, 0.5] },
      t,
    );
    if (!g || g.paused) return;
    const sig = ps.map((p) => p.stage).join();
    if (sig !== this.prev) {
      this.prev = sig;
      if (photo)
        [523, 659, 784, 1046].forEach((n, i) =>
          setTimeout(() => this.tone(n, n, 0.38, 0.09), i * 105),
        );
      else if (active.stage === "bite") this.tone(360, 72, 0.26, 0.22);
      else this.click(950, 1, 0.24, 0.13, "lowpass");
    }
    if (t > this.nextClick && active.reel > 0.05) {
      this.nextClick = t + 0.085 / active.reel;
      this.click(2200, 2, 0.035, 0.12, "bandpass");
      if (active.tension > 0.8) this.tone(770, 1150, 0.12, 0.035);
    }
    if (t > this.nextBird) {
      this.nextBird = t + 3.7;
      if (ice || sea) this.click(ice ? 950 : 390, 0.6, 2, 0.08, "lowpass");
      else this.tone(night ? 3100 : 1480, night ? 3000 : 2120, 0.18, 0.028);
    }
  };
}

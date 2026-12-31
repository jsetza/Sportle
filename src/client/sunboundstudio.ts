/**
 * SUNBOUND: photographs, and the last twenty seconds again. Both live on this computer only:
 * a picture or a clip is saved by the browser as a download, when asked, and goes nowhere else.
 */
import { POSES, add, clamp, forward, isPose, rightOf, type PoseKind, type V3 } from "../shared/sunbound.ts";
import { height } from "../shared/sunboundworld.ts";
import { ANGLES, type Angle, type Shot } from "./sunboundcine.ts";
import type { SunScene } from "./sunboundscene.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const GRADES: Record<string, { sat: number; warm: number }> = { film: { sat: 1, warm: 0 }, bleach: { sat: 0.55, warm: 0 }, ember: { sat: 1.12, warm: 0.5 }, night: { sat: 0.8, warm: -0.6 }, ink: { sat: 0, warm: 0 } };
const LENS = 28;

export class Studio {
  mode: "" | "photo" | "reel" = "";
  private scene: SunScene;
  private canvas: HTMLCanvasElement;
  private shot: Shot = { eye: [0, 0, 0], yaw: 0, pitch: 0, roll: 0, fov: 50 };
  private from: V3 = [0, 0, 0];
  private down = new Set<string>();
  private pose: PoseKind | null = null;
  private body = true;
  private aperture = 0;
  private focus = 4;
  private taken = 0;
  private stillFor = 0;
  private rec: MediaRecorder | null = null;
  private quit: () => void;
  constructor(scene: SunScene, canvas: HTMLCanvasElement, quit: () => void) {
    this.scene = scene;
    this.canvas = canvas;
    this.quit = quit;
    const pose = $<HTMLSelectElement>("phPose");
    pose.append(new Option("As they stood", ""));
    for (const [k, p] of Object.entries(POSES)) if (isPose(k)) pose.append(new Option(p.name, k));
    const angle = $<HTMLSelectElement>("rpAngle");
    for (const a of ANGLES) angle.append(new Option(a.name, a.id));
    const on = (id: string, f: (v: string) => void) => ($<HTMLInputElement>(id).oninput = () => (f($<HTMLInputElement>(id).value), (this.stillFor = 0)));
    on("phFov", (v) => (this.shot.fov = Number(v)));
    on("phRoll", (v) => (this.shot.roll = (Number(v) * Math.PI) / 180));
    on("phBlur", (v) => (this.aperture = Number(v)));
    on("phFocus", (v) => (this.focus = Math.exp(Number(v))));
    on("phLight", (v) => (this.scene.tone.exposure = 2 ** Number(v)));
    on("phGrade", (v) => Object.assign(this.scene.tone, GRADES[v]));
    on("phPose", (v) => (this.pose = isPose(v) ? v : null));
    $<HTMLInputElement>("phBody").onchange = (e) => ((this.body = (e.target as HTMLInputElement).checked), (this.stillFor = 0));
    $("phTake").onclick = () => void this.save();
    $("phHide").onclick = () => $("photo").classList.add("bare");
    on("rpAngle", (v) => this.scene.reel && (this.scene.reel.angle = v as Angle));
    on("rpSpeed", (v) => this.scene.reel && (this.scene.reel.speed = Number(v)));
    on("rpAt", (v) => {
      const r = this.scene.reel;
      if (r) (r.at = r.from + Number(v) * (r.to - r.from)), (r.playing = false);
    });
    $("rpPlay").onclick = () => this.scene.reel && (this.scene.reel.playing = !this.scene.reel.playing);
    $("rpHide").onclick = () => $("replay").classList.add("bare");
    $("rpSave").onclick = () => void this.film();
    $("rpSave").hidden = typeof MediaRecorder === "undefined" || !("captureStream" in canvas);
  }
  /** Freeze what is on the screen and step outside it. */
  photo() {
    const s = this.scene,
      v = s.view!;
    this.mode = "photo";
    s.still = true;
    this.from = [v.x, v.y + 1.3, v.z];
    const f = forward(s.yaw),
      r = rightOf(s.yaw);
    // From in front and to one side: the picture people usually want first.
    const eye = add(this.from, [f[0] * 3 + r[0] * 1.6, 0.15, f[2] * 3 + r[2] * 1.6]);
    this.shot = { eye, yaw: Math.atan2(this.from[0] - eye[0], -(this.from[2] - eye[2])), pitch: -0.05, roll: 0, fov: 50 };
    this.pose = null;
    this.body = true;
    this.aperture = 0;
    this.focus = 3.4;
    for (const [id, x] of [["phFov", 50], ["phRoll", 0], ["phBlur", 0], ["phFocus", Math.log(3.4)], ["phLight", 0]] as const) $<HTMLInputElement>(id).value = String(x);
    $<HTMLInputElement>("phGrade").value = "film";
    $<HTMLInputElement>("phPose").value = "";
    $<HTMLInputElement>("phBody").checked = true;
  }
  replay(): boolean {
    if (!this.scene.startReel()) return false;
    this.mode = "reel";
    $<HTMLInputElement>("rpAngle").value = this.scene.reel!.angle;
    $<HTMLInputElement>("rpSpeed").value = "1";
    return true;
  }
  close() {
    this.mode = "";
    this.scene.still = false;
    this.scene.over = null;
    this.scene.tone = { exposure: 1, sat: 1, warm: 0 };
    this.scene.nudge = [0, 0];
    this.scene.stopReel();
    if (this.rec?.state === "recording") this.rec.stop();
    this.rec = null;
    this.down.clear();
    for (const id of ["photo", "replay"]) $(id).classList.remove("bare");
    const c = $<HTMLCanvasElement>("lens");
    c.hidden = true;
  }
  key(e: KeyboardEvent, on: boolean): boolean {
    if (!this.mode) return false;
    if (on && e.code === "Escape") {
      const box = $(this.mode === "photo" ? "photo" : "replay");
      if (box.classList.contains("bare")) box.classList.remove("bare");
      else this.quit();
      return true;
    }
    if ((e.target as HTMLElement)?.matches?.("select, input")) return true;
    if (this.mode === "reel") {
      if (on && e.code === "Space") $("rpPlay").click(), e.preventDefault();
      return true;
    }
    if (on) this.down.add(e.code);
    else this.down.delete(e.code);
    return true;
  }
  drag(x: number, y: number) {
    if (this.mode !== "photo") return;
    const k = this.shot.fov * 0.00006;
    this.shot.yaw -= x * k;
    this.shot.pitch = clamp(this.shot.pitch + y * k, -1.45, 1.45);
    this.stillFor = 0;
  }
  /** Before each frame. */
  step(dt: number) {
    if (this.mode === "reel") {
      const r = this.scene.reel;
      if (!r) return;
      if (document.activeElement !== $("rpAt")) $<HTMLInputElement>("rpAt").value = String((r.at - r.from) / Math.max(1, r.to - r.from));
      $("rpPlay").textContent = r.playing ? "Hold" : "Play";
      return;
    }
    if (this.mode !== "photo") return;
    const has = (...k: string[]) => (k.some((c) => this.down.has(c)) ? 1 : 0),
      fast = has("ShiftLeft", "ShiftRight") ? 9 : 2.6;
    const f = forward(this.shot.yaw),
      r = rightOf(this.shot.yaw),
      go = has("KeyW", "ArrowUp") - has("KeyS", "ArrowDown"),
      si = has("KeyD", "ArrowRight") - has("KeyA", "ArrowLeft"),
      up = has("KeyE") - has("KeyQ");
    if (go || si || up) {
      this.stillFor = 0;
      const e = this.shot.eye,
        c = Math.cos(this.shot.pitch);
      e[0] += (f[0] * go * c + r[0] * si) * fast * dt;
      e[1] += (go * Math.sin(this.shot.pitch) + up) * fast * dt;
      e[2] += (f[2] * go * c + r[2] * si) * fast * dt;
      // On a long lead, and never under the desert.
      const d = Math.hypot(e[0] - this.from[0], e[1] - this.from[1], e[2] - this.from[2]);
      if (d > 45) for (let i = 0; i < 3; i++) e[i] = this.from[i] + ((e[i] - this.from[i]) / d) * 45;
      e[1] = Math.max(e[1], height(e[0], e[2]) + 0.35);
    }
    this.scene.over = { shot: this.shot, body: this.body, pose: this.pose };
    this.stillFor += dt;
    this.expose();
  }
  /**
   * Depth of field the way a lens makes it: the same instant from many points across the glass,
   * all turned to meet at the distance in focus, laid over one another.
   */
  private expose() {
    const c = $<HTMLCanvasElement>("lens");
    if (!this.aperture || this.stillFor < 0.25) {
      this.taken = 0;
      this.scene.nudge = [0, 0];
      c.hidden = true;
      return;
    }
    if (this.taken >= LENS) return;
    const i = this.taken,
      a = i * 2.39996,
      q = Math.sqrt((i + 0.5) / LENS) * this.aperture;
    this.scene.nudge = [Math.cos(a) * q, Math.sin(a) * q];
    this.scene.focus = this.focus;
  }
  /** After each frame: keep this one, if the lens is open. */
  after() {
    if (this.mode !== "photo" || !this.aperture || this.stillFor < 0.25 || this.taken >= LENS) return;
    const c = $<HTMLCanvasElement>("lens"),
      x = c.getContext("2d")!;
    if (!this.taken) (c.width = this.canvas.width), (c.height = this.canvas.height);
    x.globalAlpha = 1 / (this.taken + 1);
    x.drawImage(this.canvas, 0, 0, c.width, c.height);
    x.globalAlpha = 1;
    this.taken++;
    c.hidden = this.taken < 6;
  }
  private async save() {
    const lens = $<HTMLCanvasElement>("lens"),
      out = document.createElement("canvas"),
      x = out.getContext("2d")!;
    if (this.aperture) for (let i = 0; i < 90 && this.taken < LENS; i++) await new Promise((r) => setTimeout(r, 30));
    // Drawn and copied in one breath: the browser clears the picture after showing it.
    if (!this.aperture) this.scene.frame();
    const src = this.aperture ? lens : this.canvas;
    out.width = src.width;
    out.height = src.height;
    
    x.drawImage(src, 0, 0);
    const blob = await new Promise<Blob | null>((r) => out.toBlob(r, "image/png"));
    if (blob) keep(blob, "sunbound.png");
    $("phSaid").textContent = blob ? "Saved to your downloads." : "This browser wouldn’t save the picture.";
  }
  /** From the chosen moment to the end, recorded here as it plays. */
  private async film() {
    const r = this.scene.reel;
    if (!r || this.rec) return;
    const tall = $<HTMLSelectElement>("rpShape").value === "tall",
      out = document.createElement("canvas"),
      x = out.getContext("2d")!;
    out.height = tall ? 1280 : 720;
    out.width = tall ? 720 : 1280;
    const type = ["video/mp4;codecs=avc1.42E01F", "video/webm;codecs=vp9", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
    if (!type) return void ($("rpSaid").textContent = "This browser can’t record video.");
    const rec = (this.rec = new MediaRecorder(out.captureStream(60), { mimeType: type, videoBitsPerSecond: 12e6 })),
      parts: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    rec.onstop = () => {
      this.copy = null;
      this.rec = null;
      const film = new Blob(parts, { type }),
        any = film.size > 1000;
      if (any && this.mode === "reel") keep(film, type.includes("mp4") ? "sunbound.mp4" : "sunbound.webm");
      $("rpSaid").textContent = this.mode !== "reel" ? "" : any ? "Saved to your downloads." : "Nothing was recorded. Try again.";
    };
    // Held at its first picture until the recorder has really begun, which can take seconds on a slow
    // computer: a short clip was over by then, and nothing was saved.
    r.playing = false;
    // Once only: whoever holds the clip later on keeps it held.
    let begun = false;
    const go = () => {
      if (begun || this.rec !== rec || this.scene.reel !== r) return;
      begun = r.playing = true;
    };
    rec.onstart = go;
    setTimeout(go, 20000);
    const end = r.to,
      begin = r.at;
    let last = r.at;
    this.copy = () => {
      const k = Math.max(out.width / this.canvas.width, out.height / this.canvas.height),
        w = this.canvas.width * k,
        h = this.canvas.height * k;
      x.drawImage(this.canvas, (out.width - w) / 2, (out.height - h) / 2, w, h);
      $("rpSaid").textContent = "Recording… " + Math.round(clamp((r.at - begin) / Math.max(1, end - begin), 0, 1) * 100) + "%";
      if (r.at < last - 50 || !this.scene.reel) rec.state === "recording" && rec.stop();
      last = r.at;
    };
    rec.start(500);
  }
  copy: (() => void) | null = null;
}
function keep(b: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(b);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}

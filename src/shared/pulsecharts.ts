import { beatMs, barAt, phraseTime } from "./pulsetracks.ts";
export const modes = [
  "Quick Play",
  "Career Tour",
  "Endless Pulse",
  "Practice Studio",
  "Local Versus",
  "Cooperative Harmony",
  "Online Battles",
];
export const difficulties = ["Beginner", "Normal", "Advanced", "Expert"];
export const kinds = [
  "Ring",
  "Flow",
  "Orbit",
  "Burst",
  "Sustain",
  "Echo",
  "Harmony",
  "Silence",
  "Freestyle",
] as const;
export type Kind = (typeof kinds)[number];
export type Point = { x: number; y: number };
export type Note = Point & {
  id: number;
  t: number;
  show: number;
  duration: number;
  kind: Kind;
  hand: number;
  dx: number;
  dy: number;
  intensity: number;
  value: number;
};
export type Config = {
  song: number;
  level: number;
  mode: number;
  dual: boolean;
  section: number;
  speed: number;
  drill: number;
  venue: number;
  seed: number;
};
export const beats = (c: Config) => (c.mode === 3 ? 16 : 128);
export const lengthMs = (c: Config) =>
  phraseTime(c.song, c.section, beats(c), c.speed);
export const radius = (level: number) => [0.34, 0.28, 0.24, 0.21][level];
export const windows = (level: number) =>
  [45, 90, 145].map((n) => n * [1.4, 1, 0.9, 0.8][level]);
export function pointAt(n: Note, u: number) {
  const k = Math.max(0, Math.min(1, u));
  if (n.kind === "Orbit")
    return {
      x: n.x + 0.32 * Math.cos(k * Math.PI * 2),
      y: n.y + 0.32 * Math.sin(k * Math.PI * 2) * n.dy,
    };
  if (n.kind === "Sustain")
    return {
      x: n.x + 0.22 * k * n.dx,
      y: n.y + 0.11 * Math.sin(k * Math.PI) * n.dy,
    };
  if (n.kind === "Flow")
    return {
      x: n.x + k * n.dx * 0.68,
      y: n.y + 0.22 * Math.sin(k * Math.PI) * n.dy,
    };
  return { x: n.x, y: n.y };
}
// A phrase uses the same contour across four bars, reflected in the answer.
export function chart(c: Config, part = 0): Note[] {
  const list: Note[] = [],
    beat = beatMs(c.song, c.speed);
  const motifs = [
    [0, 1, 2, 1],
    [1, 0, 1, 2],
    [2, 1, 0, 1],
    [1, 2, 1, 0],
  ];
  for (let bar = 0; bar < beats(c) / 4; bar++) {
    const b = bar + 4 * c.section,
      sec = barAt(b * 4),
      phase = (b + c.song + (c.seed & 3) + part) % 4;
    const busy = [2, 3, 5, 6].includes(sec);
    let pattern =
      c.level === 0
        ? [0, 2]
        : c.level === 1
          ? busy
            ? [0, 1, 2, 3]
            : [0, 2]
          : c.level === 2
            ? [0, 1, 2, 3]
            : busy
              ? [0, 0.5, 1, 2, 2.5, 3]
              : [0, 1, 2, 3];
    if (c.song >= 4 && c.level === 1) pattern = [0, 2];
    if (c.mode === 5 && part % 2) pattern = pattern.map((x) => x + 0.5);
    const special: Kind[] = [
      "Ring",
      "Flow",
      "Sustain",
      "Burst",
      "Orbit",
      "Echo",
      "Silence",
      "Freestyle",
    ];
    let kind: Kind =
      c.drill >= 0
        ? kinds[c.drill]
        : b % 4 === 2
          ? special[sec]
          : b % 4 === 3 && busy
            ? "Burst"
            : "Ring";
    if (c.level === 0 && c.drill < 0 && ["Orbit", "Freestyle"].includes(kind))
      kind = "Flow";
    if ((c.dual || c.mode === 5) && b % 8 === 7 && c.drill < 0)
      kind = "Harmony";
    const long = ["Flow", "Orbit", "Sustain", "Silence", "Freestyle"].includes(
      kind,
    );
    if (long) pattern = [0];
    if (kind === "Echo") pattern = [1.5, 3];
    if (kind === "Harmony") pattern = [0, 2];
    for (const [i, tick] of pattern.entries()) {
      const count = (kind === "Harmony" || kind === "Orbit") && c.dual ? 2 : 1;
      for (let j = 0; j < count; j++) {
        const hand = c.dual ? (count === 2 ? j : (i + b) % 2) : 0;
        const col = motifs[phase][i % 4] - 1,
          row = motifs[(phase + 1) % 4][(i + 1) % 4] - 1;
        const x = c.dual ? (hand ? 1 : -1) * (0.43 + col * 0.14) : col * 0.51;
        const y = row * 0.49;
        const t = phraseTime(c.song, c.section, bar * 4 + tick, c.speed);
        const dx = x > 0 ? -1 : 1,
          dy = (phase % 2 ? 1 : -1) * (kind === "Orbit" && hand === 1 ? -1 : 1);
        list.push({
          id: list.length,
          t,
          show: t - Math.min(1900, beat * 2.8),
          x: kind === "Orbit" ? x * 0.9 : x,
          y: kind === "Orbit" ? y * 0.62 : y,
          dx,
          dy,
          hand,
          kind,
          duration: long
            ? phraseTime(c.song, c.section, bar * 4 + tick + 3, c.speed) - t
            : 0,
          intensity: busy ? 1 : 0.55,
          value: 100,
        });
      }
    }
  }
  return list;
}

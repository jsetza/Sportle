// Original 32-bar arrangements. Pitches are MIDI semitones relative to the tonic.
export const venues = [
  "Aurora Bay",
  "Metro Bloom",
  "Solar Temple",
  "Deep Space",
  "Digital Garden",
];
export const tracks = [
  {
    name: "First Light",
    bpm: 90,
    key: 50,
    roots: [0, 7, 9, 5],
    hook: [12, 16, 19, 21, 19, 16, 14, 9],
    wave: "sine",
    color: "#75ffe0",
    venue: 0,
  },
  {
    name: "Summer Circuit",
    bpm: 108,
    key: 53,
    roots: [5, 7, 0, 9],
    hook: [21, 19, 12, 16, 14, 12, 9, 14],
    wave: "triangle",
    color: "#ff937e",
    venue: 1,
  },
  {
    name: "Ultraviolet",
    bpm: 120,
    key: 45,
    roots: [0, 8, 3, 10],
    hook: [12, 15, 22, 19, 20, 19, 15, 10],
    wave: "sawtooth",
    color: "#be96ff",
    venue: 3,
  },
  {
    name: "Skyline Rush",
    bpm: 132,
    key: 48,
    roots: [9, 5, 0, 7],
    hook: [19, 12, 16, 21, 23, 24, 21, 16],
    wave: "square",
    color: "#ffd05d",
    venue: 2,
  },
  {
    name: "Aurora Engine",
    bpm: 150,
    key: 47,
    roots: [0, 5, 8, 10],
    hook: [12, 19, 22, 24, 20, 15, 17, 10],
    wave: "triangle",
    color: "#87f374",
    venue: 4,
  },
  {
    name: "Supernova",
    bpm: 170,
    key: 42,
    roots: [0, 3, 8, 5],
    hook: [24, 22, 19, 15, 12, 10, 17, 19],
    wave: "sawtooth",
    color: "#ff75cf",
    venue: 3,
  },
] as const;
export const sectionNames = [
  "Intro",
  "Verse",
  "Lift",
  "Drop",
  "Break",
  "Build",
  "Finale",
  "Outro",
];
export const parts = ["Drums", "Melody", "Bass", "Chords"];
export const energy = [0.34, 0.63, 0.8, 1, 0.42, 0.82, 1, 0.56];
export const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
export function beatMs(song: number, speed = 1) {
  return 60000 / tracks[song].bpm / speed;
}
export const barAt = (beat: number) => Math.floor(beat / 16) % 8;
// One sixteenth-note of the arrangement, shared by preview, practice and full playback.
export function arrange(song: number, i: number) {
  const tr = tracks[song],
    bar = Math.floor(i / 16) % 32,
    k = i % 16,
    sec = bar >> 2,
    e = energy[sec];
  const root = tr.roots[bar % 4],
    bass = tr.key + root - 12;
  const minor = [2, 4, 5].includes(song) ? [0, 5].includes(root) : root === 9;
  const chord = [bass + 12, bass + (minor ? 15 : 16), bass + 19, bass + 26];
  const notes: { m: number; d: number; gain: number; part: number }[] = [];
  if (k === 0)
    for (const m of chord) notes.push({ m, d: 3.9, gain: 0.047, part: 3 });
  if (bar === 31) return { notes, kick: k === 0, snare: false, hat: false };
  if (k % 4 === 0 || (e > 0.65 && [6, 14].includes(k)))
    notes.push({
      m: bass + (k === 14 ? 12 : 0),
      d: 0.64,
      gain: 0.18 * e,
      part: 2,
    });
  const pattern = [0, 3, 4, 6, 8, 11, 12, 14];
  const ix = pattern.indexOf(k);
  if (ix >= 0 && (e > 0.7 || ix % 2 === 0)) {
    const motif = (ix + (bar % 4 === 3 ? 4 : 0)) % 8;
    notes.push({
      m: tr.key + tr.hook[motif] + (sec === 6 && ix % 3 === 0 ? 12 : 0),
      d: e > 0.7 ? 0.42 : 0.87,
      gain: 0.085,
      part: 1,
    });
  }
  if ((sec === 2 || sec === 5) && k % 2 === 1)
    notes.push({ m: chord[(k >> 1) % 4] + 12, d: 0.15, gain: 0.025, part: 3 });
  const kick = e > 0.5 && (song >= 4 ? [0, 7, 10].includes(k) : k % 4 === 0);
  return {
    notes,
    kick,
    snare:
      e > 0.5 &&
      (k === 4 || k === 12 || (sec === 5 && bar % 4 === 3 && k > 11)),
    hat: e > 0.45 && (k % 2 === 0 || (e === 1 && k > 11)),
  };
}

// The renderer, scheduler and chart generator all measure time from the same downbeat.
// Current songs have one constant tempo each. Extra entries may start on any beat.
export type Tempo = { beat: number; bpm: number };
export type Timeline = { offsetMs: number; tempo: Tempo[] };
export const timelines: Timeline[] = tracks.map(({ bpm }) => ({
  offsetMs: 0,
  tempo: [{ beat: 0, bpm }],
}));
export function atBeat(t: Timeline, beat: number, speed = 1) {
  let time = t.offsetMs;
  for (let i = 0; i < t.tempo.length; i++) {
    const entry = t.tempo[i];
    if (beat <= entry.beat) break;
    time +=
      ((Math.min(beat, t.tempo[i + 1]?.beat ?? beat) - entry.beat) * 60000) /
      entry.bpm;
  }
  return time / speed;
}
export function phraseTime(
  song: number,
  section: number,
  beat: number,
  speed = 1,
) {
  const t = timelines[song],
    begin = section * 16;
  return atBeat(t, begin + beat, speed) - (begin ? atBeat(t, begin, speed) : 0);
}

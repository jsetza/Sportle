// Records what people say in SUNBOUND with ElevenLabs, one small mp3 a line, into src/client/voices/.
//   ELEVENLABS_API_KEY=… node scripts/dev/sunbound-record.mjs           records every line that has no recording yet
//   … dry                                                              says what would be recorded, and what it costs
//   … redo "<words>"                                                   records the lines containing those words again
// The key is read from the environment and never written anywhere. Needs ffmpeg. The game works out by itself which
// recording belongs to a line (src/shared/sunboundsaid.ts), so a changed line is simply recorded again.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { saidId, speaker } from "../../src/shared/sunboundsaid.ts";

const [mode = "go", words = ""] = process.argv.slice(2), key = process.env.ELEVENLABS_API_KEY, OUT = "src/client/voices/";
if (!key && mode !== "dry") throw new Error("Set ELEVENLABS_API_KEY.");
// ElevenLabs' own stock voices: no real person's voice is copied here.
const V = { liam: "TX3LPaxmHKxFdv7VOQHJ", callum: "N2lVS1w4EtoT3dr4eOWO", harry: "SOYHLrjzK2X1ezoPC6cr", charlie: "IKne3meq5aSn9XLyUdCD", will: "bIHbv24MWmeRgasZH58o", eric: "cjVigY5qzO86Huf0OWal", chris: "iP95p4xoKVk53GoZ742B", brian: "nPczCjzI2devNBz1zQrb",
  daniel: "onwK4e9ZLuTAKqWW03F9", bill: "pqHfZKP75CvOlQylNhV4", adam: "pNInz6obpgDQGcFmaJgB", roger: "CwhRBWXzGAHq8TQ4Fs17", george: "JBFqnCBsd6RMkjVDRZzb", river: "SAz9YHcvj6GT2YYXdXww", lily: "pFZP5JQG7iQjIQuC4Bku", sarah: "EXAVITQu4vr4xnSDxMaL", laura: "FGY2WhTYpPnrIDTdsKH5", jessica: "cgSgspJ2msm6clMCkdW9", alice: "Xb7hH8MSUJpSbSDYk0k2", matilda: "XrExE9yKIg1WjnnlVkGX" };
const CAST = {
  TAVI: V.jessica, MARO: V.callum, COMMAND: V.daniel, ESKA: V.lily, "ESKA'S VOICE": V.lily, VALECH: V.brian, "YOUR VOICE": V.river, "THE OTHER REN": V.river, "SOLDIER WITH THE BIRD": V.will, "OFFICER WITH THE BIRD": V.will,
  TWELVE: V.eric, "TWELVE'S PILOT": V.eric, FORTY: V.charlie, "BATTERY CAPTAIN": V.adam, "A WOMAN BY THE ARCH": V.matilda, "SIXTH CITY": V.bill, BRINE: V.roger, LETH: V.alice, "OLD STAIR": V.bill, COIL: V.matilda, VARO: V.george, BREAKWATER: V.laura,
  "RESERVE COMMAND": V.roger, "YARD KEEPER": V.george, REPRESENTATIVE: V.matilda, OPERATOR: V.laura, RESIDENT: V.bill, "WOMAN IN THE QUEUE": V.sarah, "A WOMAN IN THE QUEUE": V.sarah, "A CHILD": V.laura, SELLER: V.sarah, TRADER: V.roger, CLERK: V.alice, "WATER CREW": V.harry, "PRESS FOREMAN": V.bill, "OVER THE SPEAKERS": V.george, COURIER: V.matilda,
  "NAHL SEFANE": V.alice, "CARAVAN MASTER": V.george, "ILSABET ORRIN": V.matilda, ILSABET: V.matilda, "PALE HERON": V.sarah, "GOVERNOR VASHKAR": V.roger, "MARSHAL ORUNE": V.adam, "HARROW VEIL": V.adam, "THE SOVEREIGN": V.brian, SMITH: V.george, SELI: V.laura, BAKER: V.bill, IVEN: V.daniel, GLAZIER: V.chris, TIDEBOUND: V.lily,
};
// Soldiers are many people.
const MANY = [V.harry, V.charlie, V.chris, V.eric];
/** How a line is said, where who and whether it is shouted don't say enough. */
const HOW = [
  [/looking at us\. It's looking right/, "[terrified]"], [/twenty-five people/, "[shaken]"], [/still here\. I'm still|I'm going\. I'm going/, "[panicked, panting]"], [/Did you see (that|what)|They're breaking/, "[excited, shouting]"], [/lost another one|That's Seventy-six/, "[voice breaking]"],
  [/Enough\. …|Lower the iron/, "[defeated]"], [/tired voice|We're putting them down|Holding\. For whom/, "[exhausted]"], [/Sorry we're late|Everybody\. That's everybody|You're bleeding|Behind me, one breath/, "[out of breath]"], [/It's stuck|I can't push|all the way in|Hold it\. Until/i, "[straining]"],
  [/holding my breath|She was the first|I still count|somebody's cousin|can't sleep|before we left|I thought you knew|made it|I'm staying/i, "[quietly]"], [/looking down\.$|Don't look at it|Fourteen arms/, "[whispering, afraid]"], [/^One, two, three, four …/, "[nervous]"], [/That's a speaker|It's her\. Isn't it/, "[uneasy]"], [/Like this/, "[childlike]"],
];
const BASE = { ESKA: "[softly]", "ESKA'S VOICE": "[flat]", VALECH: "[cold, slow]", COMMAND: "[stern]", "YOUR VOICE": "[solemn]", "A CHILD": "[childlike]" };
const ORDER = ["server/sunboundassault", "server/sunboundbarks", "server/sunboundspire", "server/sunboundbarrage", "shared/sunboundguide", "server/sunboundoccupation", "server/sunboundafter", "server/sunboundcallbacks", "shared/sunboundscript", "shared/sunboundstory", "server/sunboundstate", "server/sunboundsaga", "server/sunboundscenes", "server/sunboundlight", "server/sunboundmission", "server/sunboundguns", "server/sunboundfight", "server/sunboundai"];
const WAR = /assault|barks|spire|barrage|guide/;
/** Those that are put together as they are said. */
const MADE = ["COMMAND: Seventy-eight is gone. Silence those guns.", "COMMAND: Eighty-four is gone. Silence those guns.", "BRINE: Brine. Lowering.", "LETH: Leth hears you, Marshal.", "OLD STAIR: Old Stair. It's done.", "COIL: Coil. Coil. Yes.", "VARO: Varo. We've stopped."];
const VOTES = ["BRINE: Brine. Go home, and leave us the pumps.", "LETH: Leth. Go home.", "OLD STAIR: Old Stair. Some of you have children here. Those can stay. The guns can't.", "COIL: Coil says go.", "VARO: Varo. Go. Thank you for asking. Go.", "BREAKWATER: Breakwater. …Go. Keep the boats running."];
const all = new Map();
for (const f of ORDER) {
  const found = [...readFileSync(`src/${f}.ts`, "utf8").matchAll(/"([A-Z][A-Z' ]{2,}(?:, [a-z ]+)?: (?:[^"\\]|\\.)+)"/g)].map((m) => m[1]);
  for (const s of [...found, ...(f.endsWith("assault") ? MADE : f.endsWith("occupation") ? VOTES : [])]) if (!/[{$]/.test(s) && /\p{L}{2}/u.test(speaker(s).words) && !all.has(saidId(s))) all.set(saidId(s), { s, war: WAR.test(f), f });
}
const spoken = ({ s, war }) => {
  const { who, how, words } = speaker(s), h = saidId(s).charCodeAt(6), voice = CAST[who] ?? (who === "SOLDIER" ? MANY[h % 4] : [V.george, V.sarah, V.chris, V.matilda][h % 4]);
  const tag = HOW.find(([r]) => r.test(s))?.[1] ?? (/!/.test(words) && !/ESKA'S/.test(who) ? (war ? "[shouting]" : "[urgent]") : BASE[who] ?? (war && /TAVI|SOLDIER/.test(who) && !how.includes("remembered") ? "[tense]" : ""));
  return { voice, text: (tag + " " + words.replace(/^—/, "").replace(/thou—/, "thou-")).trim(), loud: /shout|urgent/.test(tag) };
};
const listed = existsSync(OUT + "list.json") ? JSON.parse(readFileSync(OUT + "list.json", "utf8")) : {};
const todo = [...all].filter(([id, l]) => (mode === "redo" ? l.s.includes(words) : !listed[id]));
if (mode === "dry") {
  const by = {}; for (const [, l] of todo) (by[l.f] ??= [0, 0]), by[l.f][0]++, (by[l.f][1] += spoken(l).text.length);
  console.log(by); for (const [, l] of todo) console.log(l.f.slice(15).padEnd(11), speaker(l.s).who.padEnd(22), spoken(l).text); process.exit();
}
mkdirSync(OUT, { recursive: true });
const tmp = join(tmpdir(), "sunbound-voices"); mkdirSync(tmp, { recursive: true });
let spent = 0, stop = "";
const save = () => writeFileSync(OUT + "list.json", JSON.stringify(Object.fromEntries(Object.entries(listed).filter(([id]) => all.has(id)).sort()), null, 0).replaceAll(",", ",\n") + "\n");
const one = async ([id, l]) => {
  const { voice, text, loud } = spoken(l);
  let r;
  for (let i = 0; i < 4; i++) {
    r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, { method: "POST", headers: { "xi-api-key": key, "content-type": "application/json" }, body: JSON.stringify({ text, model_id: "eleven_v3", voice_settings: { stability: loud ? 0 : 0.5 } }) });
    if (r.status !== 429) break;
    await new Promise((ok) => setTimeout(ok, 3000 * (i + 1)));
  }
  if (!r.ok) { const why = (await r.text()).slice(0, 260); if (/quota|credit/i.test(why)) stop = why; return console.log("not recorded:", l.s, r.status, why); }
  spent += Number(r.headers.get("character-cost") ?? 0);
  const raw = join(tmp, id + ".mp3"); writeFileSync(raw, Buffer.from(await r.arrayBuffer()));
  // Nothing before the first word or after the last, and everybody as loud as everybody else; shouts a little more.
  const quiet = "silenceremove=start_periods=1:start_threshold=-46dB:start_silence=0.02";
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", raw, "-af", `${quiet},areverse,${quiet.replace("0.02", "0.12")},areverse,loudnorm=I=${loud ? -14 : -17}:TP=-1.5:LRA=9`, "-ac", "1", "-ar", "44100", "-b:a", "64k", "-map_metadata", "-1", OUT + id + ".mp3"]);
  const secs = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", OUT + id + ".mp3"]).toString());
  listed[id] = Math.round(secs * 100) / 100;
  // Much longer or shorter than the words need is a sign that something else was said.
  const need = 0.4 + speaker(l.s).words.length * 0.062; if (secs > need * 2.1 + 1 || secs < need * 0.4) console.log("odd length:", secs.toFixed(1), "s for", l.s);
  save();
};
const queue = [...todo]; await Promise.all([0, 1].map(async () => { while (queue.length && !stop) await one(queue.shift()); }));
// Recordings of lines that are no longer said.
for (const f of readdirSync(OUT)) if (f.endsWith(".mp3") && !all.has(f.slice(0, -4))) rmSync(OUT + f);
save();
console.log(`${Object.keys(listed).length} of ${all.size} lines recorded, ${spent} credits used this time.${stop ? " Stopped: " + stop : ""}`);

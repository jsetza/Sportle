// Which recording belongs to which line. Nobody is heard here; whether they sound right is for a person to say.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { saidId, speaker } from "../src/shared/sunboundsaid.ts";
import { BARKS } from "../src/server/sunboundbarks.ts";

const OUT = "src/client/voices/", list = JSON.parse(readFileSync(OUT + "list.json", "utf8")) as Record<string, number>;
test("a line is known by who says it and what they say, on the radio or off it", () => {
  assert.equal(saidId("MARO: Get on."), saidId("MARO, radio: Get on."));
  assert.notEqual(saidId("MARO: Get on."), saidId("TAVI: Get on."));
  assert.notEqual(saidId("TAVI: Down!"), saidId("TAVI: Down."));
  assert.deepEqual(speaker("TWELVE'S PILOT, dripping: Sorry we're late."), { who: "TWELVE'S PILOT", how: "dripping", words: "Sorry we're late." });
  assert.equal(speaker("I haven't even seen the well.").who, "REN");
});
test("every recording listed is there, is a few seconds long, and none lies about unused", () => {
  const files = readdirSync(OUT).filter((f) => f.endsWith(".mp3")).map((f) => f.slice(0, -4));
  assert.deepEqual(files.sort(), Object.keys(list).sort());
  for (const [id, s] of Object.entries(list)) assert.ok(s > 0.2 && s < 16 && statSync(OUT + id + ".mp3").size > 1200, id + " " + s);
});
test("everybody in the invasion has a voice", () => {
  const said = ["server/sunboundassault", "server/sunboundspire", "server/sunboundbarrage"].flatMap((f) => [...readFileSync(`src/${f}.ts`, "utf8").matchAll(/"([A-Z][A-Z' ]{2,}(?:, [a-z ]+)?: (?:[^"\\]|\\.)+)"/g)].map((m) => m[1]));
  const without = [...said, ...Object.values(BARKS).flat()].filter((s) => !list[saidId(s)]);
  assert.deepEqual(without, []);
});

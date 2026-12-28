import assert from "node:assert/strict";
import test from "node:test";
import { boom, fear, report, wrathSound } from "../src/client/sunbounddread.ts";
import type { Desk } from "../src/client/sunboundspiresound.ts";

type Made = { k: string; f: number; f1: number; t: number; at: number; g: number };
function desk() {
  const made: Made[] = [], note = (k: string) => (_: unknown, o: { f: number; f1?: number; t: number; at?: number; g: number }) => void made.push({ k, f: o.f, f1: o.f1 ?? o.f, t: o.t, at: o.at ?? 0, g: o.g });
  const d = { burst: note("burst"), tone: note("tone"), steel: (_: unknown, f: number, g: number, t: number) => void made.push({ k: "steel", f, f1: f, t, at: 0, g }), drum() {}, rumble() {}, grit: (to: unknown) => to, across: () => ({}), still() {}, speech: {} } as unknown as Desk;
  return { d, made };
}
const to = {} as AudioNode;
test("an explosion is low: no whistle, no rising sweep, and its weight arrives with it", () => {
  for (const kind of ["earth", "ship", "stone"] as const) {
    const { d, made } = desk();
    boom(d, to, { s: 1.4, far: 10, of: kind });
    assert.ok(made.some((m) => m.k === "tone" && m.f1 < 40 && m.at < 0.05), "a blow in the chest");
    for (const m of made) { assert.ok(m.k !== "tone" || m.f < 200, "tone at " + m.f); assert.ok(m.f1 <= m.f + 1, "nothing goes up"); }
  }
});
test("a big one is longer than a small one, a far one has lost its crack, and one of many is only a body", () => {
  const long = (s: number) => { const { d, made } = desk(); boom(d, to, { s }); return Math.max(...made.map((m) => m.at + m.t)); };
  assert.ok(long(2.4) > long(0.6) + 1.5);
  const far = desk(), many = desk();
  boom(far.d, to, { s: 1, far: 400 }), boom(many.d, to, { s: 1, plain: true });
  assert.ok(!far.made.some((m) => m.f > 2000));
  assert.ok(many.made.length <= 4, "voices " + many.made.length);
});
test("every sound the tower's attacks ask for exists", () => {
  for (const n of ["earthopen", "towerup", "towerset", "eyeopen", "raygather", "rayfire", "shipburst", "airkill", "shellburst", "sunburst", "tread", "stride", "stoops"]) {
    const { d, made } = desk();
    assert.ok(wrathSound(d, n, () => to, to, 60, false), n);
    assert.ok(made.length >= 2, n);
  }
  assert.equal(wrathSound(desk().d, "seabell", () => to, to, 60, false), false);
  const g = desk(); report(g.d, to, 1); assert.ok(g.made.every((m) => m.t < 0.4));
});
test("the music is afraid when there is something to be afraid of", () => {
  const calm = { heat: 0, hp: 100, war: true, strike: 0, close: false };
  assert.equal(fear(calm), 0);
  assert.equal(fear({ ...calm, hp: 5 }), 0, "a wound in a quiet place is not a chase");
  const beach = fear({ ...calm, heat: 0.6 });
  assert.ok(beach > 0.3 && beach < 0.6, "on the beach " + beach);
  assert.ok(fear({ ...calm, heat: 0.6, strike: 1 }) > beach + 0.15);
  assert.ok(fear({ ...calm, heat: 0.88, hp: 15, strike: 1, close: true }) === 1);
});

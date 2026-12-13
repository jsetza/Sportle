// Run against a local dev server. Include the HTTP POST and display SSE update, not browser paint.
import { RodReader } from "../src/shared/fishing.ts";
import assert from "node:assert/strict";
const base = "http://127.0.0.1:" + (process.env.PORT || 3000) + "/api/";
let room = "";
async function post(path, data = {}, credential = "") {
  const r = await fetch(base + path + room, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + credential,
    },
    body: JSON.stringify(data),
  });
  const a = await r.json();
  assert.ok(r.ok, JSON.stringify(a));
  return a;
}
const host = await post("create", { game: "fishing" });
room = "?room=" + host.code;
const display = await post("join", { role: "display" });
const phone = await post("join", { pair: display.pair, name: "Loop" });
const frames = await fetch(base + "events" + room, {
  headers: { Authorization: "Bearer " + host.credential },
});
const stream = frames.body.pipeThrough(new TextDecoderStream()).getReader();
let buffer = "";
async function until(fn) {
  for (;;) {
    const { value, done } = await stream.read();
    assert.ok(!done);
    buffer += value;
    while (buffer.includes("\n\n")) {
      const i = buffer.indexOf("\n\n"),
        frame = buffer.slice(0, i);
      buffer = buffer.slice(i + 2);
      if (
        frame.startsWith("data: ") &&
        fn(JSON.parse(frame.slice(6)).state.players[0])
      )
        return;
    }
  }
}
let seq = 0;
const reader = new RodReader();
const send = (key = "") =>
  post(
    "fishing/input",
    {
      ready: true,
      seq: ++seq,
      t: Date.now(),
      action: seq,
      key,
      lean: reader.lean,
      dip: false,
      reel: 0,
      power: 0.6,
      aim: 0,
      lag: 60,
    },
    phone.credential,
  );
await send();
await post("start", {}, host.credential);
await send("cast");
await until((p) => p.stage === "flight" && p.line > 0);
const times = [];
for (let i = 0; i < 30; i++) {
  const begin = performance.now();
  reader.filter.orientation(0, 0, i % 2 ? 25 : -25, 0, begin);
  assert.ok((await send()).accepted);
  await until((p) => p.seq === seq && p.lean === reader.lean);
  times.push(performance.now() - begin);
}
await stream.cancel();
await post("background", {}, phone.credential);
const rejoined = await post("join", { credential: phone.credential });
assert.equal(rejoined.player.id, phone.player.id);
times.sort((a, b) => a - b);
console.log(
  "Synthetic tilt to TV snapshot (30 POST/SSE samples) median",
  times[15].toFixed(1),
  "ms, p95",
  times[28].toFixed(1),
  "ms",
);

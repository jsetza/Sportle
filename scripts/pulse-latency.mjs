// Run against a local dev server. Include the HTTP POST and display SSE update, not browser paint.
import { PulseReader } from "../src/shared/pulse.ts";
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
const host = await post("create", { game: "pulse", mode: 6 });
room = "?room=" + host.code;
const display = await post("join", { role: "display" });
const phone = await post("join", { pair: display.pair, name: "Loop" });
const other = await post("join", { pair: host.pair, name: "Local" });
await post(
  "pulse/input",
  { seq: 0, x: 0, y: 0, roll: 0, t: Date.now(), ready: true },
  other.credential,
);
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
const reader = new PulseReader();
let pose = reader.sample(0, 0, 0, 0, 0);
reader.center();
const send = () =>
  post(
    "pulse/input",
    { ready: true, seq: ++seq, t: Date.now(), ...pose },
    phone.credential,
  );
await send();
await post("start", {}, host.credential);
const snapshot = async (credential) =>
  (
    await (
      await fetch(base + "state" + room, {
        headers: { Authorization: "Bearer " + credential },
      })
    ).json()
  ).state;
const [a, b] = await Promise.all(
  [host.credential, display.credential].map(snapshot),
);
assert.equal(a.players.length, 2);
assert.equal(a.start, b.start);
assert.ok(a.start > Date.now());
assert.equal(a.phase, "play");
const times = [];
for (let i = 0; i < 30; i++) {
  const begin = performance.now();
  pose = reader.sample(i % 2 ? 25 : -25, 0, 0, 0, begin);
  assert.ok((await send()).accepted);
  await until((p) => p.pads[0].seq === seq && p.pads[0].x === pose.x);
  times.push(performance.now() - begin);
}
await stream.cancel();
await post("background", {}, phone.credential);
const rejoined = await post("join", { credential: phone.credential });
assert.equal(rejoined.pad.id, phone.pad.id);
times.sort((a, b) => a - b);
console.log(
  "Synthetic tilt to TV snapshot (30 POST/SSE samples) median",
  times[15].toFixed(1),
  "ms, p95",
  times[28].toFixed(1),
  "ms",
);

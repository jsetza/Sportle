// Read a fresh display stream from a Hockey-capable HTTPS origin. No controller or deployment needed.
const origin = process.argv[2] || "http://127.0.0.1:3000";
const response = await fetch(origin + "/api/create", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ game: "hockey", mode: 0 }),
});
const room = await response.json();
if (room.game !== "hockey") throw Error("This host does not have Hockey.");
const frames = await fetch(origin + "/api/events?room=" + room.code, {
  headers: { Authorization: "Bearer " + room.credential },
  signal: AbortSignal.timeout(30000),
});
const times = [],
  jitter = [];
let last,
  buffer = "";
const decoder = new TextDecoder();
for await (const bytes of frames.body) {
  buffer += decoder.decode(bytes, { stream: true });
  while (buffer.includes("\n\n")) {
    const end = buffer.indexOf("\n\n"),
      line = buffer.slice(0, end);
    buffer = buffer.slice(end + 2);
    if (!line.startsWith("data: ")) continue;
    const st = JSON.parse(line.slice(6)).serverTime,
      t = performance.now();
    if (last) {
      times.push(t - last.t);
      jitter.push(Math.abs(t - last.t - (st - last.st)));
    }
    last = { t, st };
  }
  if (times.length >= 600) break;
}
for (const [name, x] of [
  ["gap", times],
  ["jitter", jitter],
]) {
  x.sort((a, b) => a - b);
  console.log(
    name,
    "ms",
    x.length,
    "samples; median",
    x[x.length >> 1],
    "p95",
    x[Math.floor(x.length * 0.95)],
    "max",
    x.at(-1),
  );
}

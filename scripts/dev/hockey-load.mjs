// Twenty independent, active rooms. Two simulated players per table, two controllers and one TV receiving SSE.
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const dir = await mkdtemp(join(tmpdir(), "rink-"));
const base = "http://127.0.0.1:31646/api/";
const server = spawn(
  process.execPath,
  ["--import", "./scripts/dev/hockey-cpu.mjs", "src/server/index.ts"],
  {
    env: { ...process.env, PORT: "31646", HOST: "127.0.0.1", DATA_DIR: dir },
    stdio: "inherit",
  },
);
let run = true;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const close = new AbortController();
const post = async (path, a, token = "") => {
  const r = await fetch(base + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify(a),
  });
  const s = await r.json();
  assert.ok(r.ok, JSON.stringify(s));
  return s;
};
const tasks = [],
  ticks = [],
  rooms = [];
async function stream(room, token, record) {
  const res = await fetch(base + "events" + room, {
    headers: { Authorization: "Bearer " + token },
    signal: close.signal,
  });
  const dec = new TextDecoder();
  let buf = "";
  for await (const data of res.body) {
    if (!run) return;
    if (record) {
      buf += dec.decode(data, { stream: true });
      while (buf.includes("\n\n")) {
        const i = buf.indexOf("\n\n"),
          part = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (!part.startsWith("data: ")) continue;
        const frame = JSON.parse(part.slice(6));
        assert.ok(
          frame.serverTime && frame.state.puck && frame.game === "hockey",
        );
        ticks.push(performance.now());
      }
    }
  }
}
async function drive(room, p, i) {
  let next = performance.now(),
    seq = 1;
  while (run) {
    await post(
      "hockey/input" + room,
      {
        seq: seq++,
        t: Date.now(),
        x: (i ? 1 : -1) * (0.55 + 0.3 * Math.sin(seq * 0.09)),
        y: 0.35 * Math.cos(seq * 0.085),
        ready: true,
      },
      p.credential,
    );
    next = Math.max(next + 1000 / 60, performance.now());
    await wait(Math.max(0, next - performance.now()));
  }
}
try {
  for (let i = 0; i < 100; i++) {
    if (
      await fetch(base + "clock")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await wait(100);
  }
  for (let i = 0; i < 20; i++) {
    const host = await post("create", { game: "hockey", mode: 2, to: 11 });
    const room = "?room=" + host.code;
    const phones = await Promise.all(
      [0, 1].map((j) =>
        post("join" + room, { pair: host.pair, name: "Load" + j }),
      ),
    );
    for (const [j, p] of phones.entries()) {
      await post(
        "hockey/input" + room,
        { t: Date.now(), seq: 0, ready: true },
        p.credential,
      );
      tasks.push(stream(room, p.credential, false));
    }
    tasks.push(stream(room, host.credential, !i));
    await post("start" + room, {}, host.credential);
    rooms.push({ room, phones });
  }
  for (const { room, phones } of rooms)
    for (const [i, p] of phones.entries()) tasks.push(drive(room, p, i));
  await wait(1500);
  ticks.length = 0;
  const begin = performance.now();
  await wait(8000);
  const elapsed = (performance.now() - begin) / 1000;
  run = false;
  const intervals = ticks
    .slice(1)
    .map((t, i) => t - ticks[i])
    .sort((a, b) => a - b);
  console.log({
    hz: ticks.length / elapsed,
    p50: intervals[Math.floor(intervals.length * 0.5)],
    p95: intervals[Math.floor(intervals.length * 0.95)],
    max: intervals.at(-1),
  });
  // Node's process usage for the completed child is reported by the dev-only preload.
} finally {
  run = false;
  close.abort();
  await Promise.allSettled(tasks);
  server.kill();
  await rm(dir, { recursive: true, force: true });
}

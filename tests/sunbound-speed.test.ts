// What keeps SUNBOUND quick: changes instead of whole pictures, the open line, looks and pacing, the particle pool.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer, connect, type AddressInfo } from "node:net";
import { createServer as http } from "node:http";
import { Pack, Unpack, diff, patched, same } from "../src/shared/sunbounddelta.ts";
import { framesIn, frameOf, listenWire, LONGEST } from "../src/server/wire.ts";
import { Governor, LEVELS_OF_RELIEF, PRESETS, cleanOver, pixels, relieve, type Preset } from "../src/client/sunboundquality.ts";
import { Motes } from "../src/client/sunboundmotes.ts";
import { newSun } from "../src/server/sunboundstate.ts";
import { stepSun, sunAct, sunView } from "../src/server/sunbound.ts";
import { TUNING } from "../src/shared/sunbound.ts";
import { Steps } from "../src/client/sunboundstep.ts";
import { lean } from "../src/client/snapclock.ts";
void createServer;

const json = (v: unknown) => JSON.parse(JSON.stringify(v));
test("a difference put on the old picture gives the new one, whatever changed", () => {
  const was = { a: 1, gone: 2, n: null, list: [1, 2, 3], foes: [{ id: 1, x: 1, atk: { k: "a" } }, { id: 2, x: 5 }], props: { gate: 1, old: 3 }, sw: null, sub: "x" };
  const now = { a: 1, n: { k: 1 }, list: [1, 2], foes: [{ id: 1, x: 2, atk: undefined }, { id: 2, x: 5 }], props: { gate: 2, new: 0 }, sw: { id: 4, f: 0.1 }, sub: "", more: undefined };
  const p = json(diff(was, now));
  assert.deepEqual(json(patched(was, p)), json(now));
  // Only the foe that moved is in it.
  assert.equal(p.l.foes.length, 1);
  // The old picture is untouched, and what didn't change is shared.
  assert.equal(was.foes[0].x, 1);
  assert.equal((patched(was, p).foes as unknown[])[1], was.foes[1]);
  assert.equal(diff(now, now), null);
});
test("random worlds survive a long chain of differences, with some pictures never sent", () => {
  let seed = 7;
  const r = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const thing = (d: number): unknown => (d <= 0 || r(3) === 0 ? [r(9), "s" + r(5), null, r(2) > 0, r(100) / 7][r(5)] : r(2) ? Array.from({ length: r(4) }, (_, i) => (r(2) ? { id: r(3) + i, v: thing(d - 1) } : thing(d - 1))) : Object.fromEntries(Array.from({ length: r(5) }, () => ["k" + r(6), thing(d - 1)])));
  const pack = new Pack(),
    back = new Unpack();
  let state = Object.fromEntries(Array.from({ length: 8 }, (_, i) => ["t" + i, thing(3)]));
  for (let i = 0; i < 400; i++) {
    state = { ...state, ["t" + r(9)]: thing(3) };
    if (r(5) === 0) delete state["t" + r(9)];
    if (r(4) === 0) continue;
    const m = pack.next({ state, serverTime: i * 300, code: "A" });
    const got = back.take(json(m))!;
    assert.deepEqual(json(got.state), json(state), "step " + i);
    assert.equal(got.serverTime, i * 300);
  }
});
test("a value that goes on changing after it was sent is still noticed", () => {
  const props: Record<string, number> = { a: 1 },
    pack = new Pack();
  pack.next({ state: { props }, serverTime: 0 });
  props.a = 2;
  assert.deepEqual(json(pack.next({ state: { props }, serverTime: 5 })), { t: 5, d: { o: { props: { s: { a: 2 } } } } });
});
test("nothing new is nothing sent, but never for long", () => {
  const pack = new Pack();
  pack.next({ state: { a: 1 }, serverTime: 0 });
  assert.equal(pack.next({ state: { a: 1 }, serverTime: 100 }), null);
  assert.ok(pack.next({ state: { a: 1 }, serverTime: 260 }));
  assert.equal(same([1, { a: 2 }], [1, { a: 2, b: undefined }]), true);
  assert.equal(new Unpack().take({ t: 1, d: {} }), null, "a difference with nothing to put it on");
});

/** What a browser sends: masked. */
const masked = (text: string, op = 1) => {
  const b = Buffer.from(text),
    m = Buffer.from([1, 2, 3, 4]),
    head = b.length < 126 ? Buffer.from([0x80 | op, 0x80 | b.length]) : Buffer.from([0x80 | op, 0xfe, b.length >> 8, b.length & 255]);
  return Buffer.concat([head, m, Buffer.from(b.map((c, i) => c ^ m[i & 3]))]);
};
test("frames: short, long, split anywhere and several at once", () => {
  const all = Buffer.concat([masked("hi"), masked("x".repeat(700)), masked("last")]);
  for (const cut of [1, 3, 7, 9, 200, all.length - 1]) {
    const a = framesIn(all.subarray(0, cut))!,
      b = framesIn(Buffer.concat([a.rest, all.subarray(cut)]))!;
    assert.deepEqual([...a.got, ...b.got].map((f) => f.body.toString().slice(0, 5)), ["hi", "xxxxx", "last"]);
    assert.equal(b.rest.length, 0);
  }
  assert.equal(framesIn(masked("x".repeat(LONGEST + 1))), null, "too long");
  assert.equal(framesIn(frameOf(1, Buffer.from("no mask"))), null, "a browser always masks");
  assert.equal(framesIn(Buffer.from([0x01, 0x81, 0, 0, 0, 0, 0])), null, "no fragments");
});
test("the open line: answers, refuses other paths, and says when it is gone", async () => {
  const server = http();
  let gone = 0;
  const heard: string[] = [];
  listenWire(server, "/live", (w) => ({ hear: (t) => (heard.push(t), t === "bye" ? w.end() : w.say("got " + t)), gone: () => gone++ }));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as AddressInfo).port,
    url = `ws://127.0.0.1:${port}`;
  const ws = new WebSocket(url + "/live");
  await new Promise((r) => (ws.onopen = r));
  const answer = new Promise((r) => (ws.onmessage = (e) => r(e.data)));
  ws.send("é one");
  assert.equal(await answer, "got é one");
  const closed = new Promise((r) => (ws.onclose = r));
  ws.send("bye");
  await closed;
  assert.equal(gone, 1);
  const bad = new WebSocket(url + "/other");
  await new Promise((r) => (bad.onerror = r));
  // Rubbish after the handshake ends that line and nothing else.
  const raw = connect(port, "127.0.0.1");
  raw.on("error", () => {});
  raw.write("GET /live HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n");
  const first = await new Promise<Buffer>((r) => raw.once("data", r));
  assert.match(first.toString(), /Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK\+xOo=/);
  raw.write(Buffer.from([0xff, 0xff, 0xff, 0xff, 0xff]));
  await new Promise((r) => raw.once("close", r));
  assert.equal(gone, 2);
  assert.deepEqual(heard, ["é one", "bye"]);
  server.close();
});

const play = (g: Governor, seconds: number, gap: number, gpu: number | null = null) => {
  let n = 0;
  for (let t = 0; t < seconds * 1000; t += gap) if (g.frame(gap, 2, gpu)) n++;
  return n;
};
const at = (hz: number) => {
  const g = new Governor();
  for (let i = 0; i < 400; i++) g.beat(1000 / hz);
  return g;
};
test("auto optimize: leaves a steady game alone, eases a slow one step by step", () => {
  const g = at(60);
  assert.equal(play(g, 30, 1000 / 60, 9), 0);
  assert.equal(g.level, 0);
  // One hitch, or a few scattered ones, is no reason.
  for (let i = 0; i < 60; i++) g.frame(i % 20 ? 16.7 : 40, 2, 9);
  assert.equal(g.level, 0);
  const n = play(g, 2, 33, 30);
  assert.ok(n >= 1 && n <= 5, "gradually, not all at once: " + n);
  play(g, 60, 33, 30);
  assert.equal(g.level, LEVELS_OF_RELIEF);
});
test("auto optimize: gives detail back when there is room, and waits longer each time that fails", () => {
  const g = at(60);
  play(g, 3, 33, 30);
  const low = g.level;
  assert.ok(low > 0);
  play(g, 14, 1000 / 60, 6);
  assert.equal(g.level, low - 1);
  // Every step back up is too much for this computer: count how often it tries in ten minutes.
  let tries = 0;
  for (let t = 0; t < 600; t += 1 / 60) {
    const slow = g.level < low;
    const was = g.level;
    g.frame(slow ? 33 : 16.7, 2, slow ? 30 : 8);
    if (g.level < was) tries++;
  }
  assert.ok(tries <= 7, "no constant switching: " + tries);
});
test("auto optimize: without room to spare it doesn't try, and off means off", () => {
  const g = at(60);
  play(g, 3, 33, 30);
  const was = g.level;
  play(g, 60, 1000 / 60, 15);
  assert.equal(g.level, was);
  const off = at(60);
  off.auto = false;
  play(off, 60, 50, 45);
  assert.equal(off.level, 0);
});
test("a frame limit holds on any display, in an even beat", () => {
  for (const [hz, limit, want] of [[60, 30, 30], [120, 60, 60], [144, 60, 48], [144, 90, 72], [240, 120, 120], [60, 0, 60], [60, 144, 60]]) {
    const g = at(hz);
    g.limit = limit;
    let n = 0;
    for (let i = 0; i < hz * 4; i++) if (g.due((i * 1000) / hz + Math.sin(i * 7) * 0.3)) n++;
    assert.ok(Math.abs(n / 4 - want) <= want * 0.04 + 1, `${limit} on ${hz} Hz gave ${n / 4}`);
  }
});
test("looks: each heavier than the last, relief only ever takes away, bad settings are dropped", () => {
  const order: Preset[] = ["performance", "low", "medium", "high", "ultra"];
  for (let i = 1; i < order.length; i++) for (const k of ["scale", "shadow", "draw", "sand", "motes", "detail", "reflect", "bloom", "air", "cloth", "people"] as const) assert.ok(PRESETS[order[i]][k] >= PRESETS[order[i - 1]][k], order[i] + " " + k);
  for (const p of order)
    for (let n = 1; n <= LEVELS_OF_RELIEF; n++) {
      const a = relieve(PRESETS[p], n - 1),
        b = relieve(PRESETS[p], n);
      for (const k of ["scale", "shadow", "draw", "sand", "motes", "detail", "reflect", "bloom", "air", "cloth", "people"] as const) assert.ok(b[k] <= a[k] + 1e-9, `${p} step ${n} ${k}`);
      assert.ok(b.draw >= 0.4 && b.motes >= 200, "still a desert");
    }
  assert.equal(relieve(PRESETS.high, 8, false).scale, 1, "resolution can be left alone");
  assert.deepEqual(cleanOver({ shadow: 9, sand: "much", aa: false, draw: 1.2, nonsense: 1, __proto__: { ao: 1 } }), { draw: 1.2, aa: false });
  assert.deepEqual(cleanOver(null), {});
  for (const [w, h, d] of [[1920, 1080, 1], [3840, 2160, 2], [3440, 1440, 1], [1280, 800, 2], [1, 1, 1]] as const) {
    const [x, y] = pixels(PRESETS.high, w, h, d);
    assert.ok(x * y <= PRESETS.high.most * 1.03 && x >= 1 && y >= 1);
    if (w > 100) assert.ok(Math.abs(x / y / (w / h) - 1) < 0.02, "shape kept: " + [x, y]);
  }
});

test("particles: a fixed block, farthest first, none behind the eye, the oldest make way", () => {
  const m = new Motes(500);
  const data = m.data;
  for (let i = 0; i < 3000; i++) m.add({ x: Math.sin(i) * 30, y: 0, z: -Math.abs(Math.cos(i * 1.7)) * 90 - 3, life: 2, s0: 0.1, s1: 0.1, drag: 0 });
  assert.equal(m.n, 500);
  let n = m.step(0.01, [0, 0, 0], [0, 0, -1]);
  assert.equal(n, 500);
  const far = (i: number) => Math.hypot(data[i * 12], data[i * 12 + 1], data[i * 12 + 2]);
  for (let i = 1; i < n; i++) assert.ok(far(i) <= far(i - 1) * 1.08 + 0.05, "order at " + i);
  m.add({ x: 0, y: 0, z: 40, life: 5 });
  n = m.step(0.01, [0, 0, 0], [0, 0, -1]);
  assert.equal(n, 499, "the one behind isn't drawn");
  m.cap = 100;
  m.step(3, [0, 0, 0]);
  assert.ok(m.n <= 1);
  for (let i = 0; i < 400; i++) m.add({ x: 0, y: 0, z: -5 });
  assert.equal(m.n, 100);
  assert.equal(m.data, data, "never a new block");
  m.clear();
  assert.equal(m.step(0.01, [0, 0, 0]), 0);
});
test("particles move the same at any frame rate", () => {
  const go = (hz: number) => {
    const m = new Motes(4);
    m.add({ x: 0, y: 0, z: -9, vx: 4, vy: 3, vz: 0, life: 9, drag: 1.4, fall: 5, s0: 1, s1: 1 });
    for (let i = 0; i < hz; i++) m.step(1 / hz, [0, 0, 0]);
    return [...m.data.slice(0, 3)];
  };
  const a = go(30);
  for (const hz of [60, 120, 144]) go(hz).forEach((v, i) => assert.ok(Math.abs(v - a[i]) < 0.12, `${hz}: ${v} against ${a[i]}`));
});

test("whole missions sent as differences, with pictures skipped at random, come out exactly the same", () => {
  let r = 7;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  process.env.SPORTLE_TEST = "1";
  const g = newSun(null, 0),
    out = new Pack(),
    back = new Unpack();
  let sent = 0;
  for (const [mission, stage] of [["ashes", "patrol"], ["ashes", "cross"], ["back", "rocks"], ["horizon", "run"], ["banners", "third"], ["sovereign", "throne"], ["training", "ring"], ["garden", "names"]]) {
    sunAct(g, { do: "test", mission, stage });
    for (let i = 0; i < 260; i++) {
      stepSun(g);
      if (i % 40 === 0) sunAct(g, { do: "test", hp: 100, yaw: rnd() * 6 });
      if (rnd() < 0.6) continue;
      const now = JSON.parse(JSON.stringify(sunView(g))),
        m = out.next({ state: sunView(g) as never, serverTime: i });
      if (!m) continue;
      const got = back.take(JSON.parse(JSON.stringify(m)));
      assert.deepEqual(got!.state, now, mission + " " + i);
      sent++;
    }
  }
  assert.ok(sent > 600);
});

test("your own steps show at once, agree with the server's, and never go through a wall", () => {
  const dt = 1 / 120,
    lag = 100;
  /** The server's own body: the same rule, `lag` later, and a wall it can't pass. */
  const run = (wall: number, stop: number) => {
    const s = new Steps(),
      sv = { x: 0, v: 0 },
      seen: number[] = [];
    let last = 0;
    for (let i = 0; i < 480; i++) {
      const t = i * dt * 1000;
      const want = t < stop ? TUNING.walk : 0,
        late = t >= lag && t < stop + lag ? TUNING.walk : 0;
      sv.v += Math.max(-TUNING.accel * dt, Math.min(TUNING.accel * dt, late - sv.v));
      const was = sv.x;
      sv.x = Math.min(wall, sv.x + sv.v * dt);
      last += ((sv.x - was) / dt - last) * 0.3;
      seen.push(sv.x + s.step(t, dt, [want, 0], lag, last, true)[0]);
    }
    return { seen, sv };
  };
  const free = run(1e9, 2500);
  assert.ok(free.seen[8] > 0.02, "under a tenth of a second after the key: " + free.seen[8]);
  for (let i = 1; i < free.seen.length; i++) assert.ok(free.seen[i] >= free.seen[i - 1] - 0.004, "never backwards, step " + i);
  const v = free.seen.slice(100, 260).map((x, i, a) => (i ? (x - a[i - 1]) / dt : TUNING.walk));
  assert.ok(v.every((n) => Math.abs(n - TUNING.walk) < 0.05), "one even speed");
  assert.ok(Math.abs(free.seen.at(-1)! - free.sv.x) < 0.01, "at rest it is the server's own place");
  const held = run(3, 3500);
  assert.ok(Math.max(...held.seen) < 3.45, "a wall is overstepped by less than the delay's walk: " + Math.max(...held.seen));
  assert.ok(Math.abs(held.seen[380] - 3) < 0.05, "and then held to: " + held.seen[380]);
});

test("what is shown keeps an even beat while the clock under it steps", () => {
  let at = 1000;
  const gaps: number[] = [];
  for (let i = 1; i < 400; i++) {
    const was = at;
    at = lean(at, 1000 + i * 16.667 + (i > 100 ? -6 : 0) + (i > 250 ? 9 : 0), 16.667);
    gaps.push(at - was);
  }
  assert.ok(gaps.every((g) => Math.abs(g - 16.667) < 0.45), "within three in a hundred");
  assert.ok(Math.abs(at - (1000 + 399 * 16.667 + 3)) < 1, "and gets there");
  assert.equal(lean(0, 90000, 16), 90000, "a new clock is taken at once");
});

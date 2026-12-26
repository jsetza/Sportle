import test from "node:test";
import assert from "node:assert/strict";
import { Line } from "../src/client/sunboundline.ts";

/** A socket that, like a browser's, spends a moment closing before it says that it is closed. */
class Socket {
  static last: Socket;
  readyState = 0;
  bufferedAmount = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    Socket.last = this;
  }
  send(s: string) {
    if (this.readyState !== 1) throw Error("sent on a socket that is not open");
    this.sent.push(s);
  }
  close() {
    this.readyState = 3;
  }
}

test("what is sent while the server is closing the quick line goes as an ordinary request", (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const had = Object.getOwnPropertyDescriptor(globalThis, "WebSocket"),
    place = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "WebSocket", { value: Socket, configurable: true, writable: true });
  Object.defineProperty(globalThis, "location", { value: { origin: "http://sand.test" }, configurable: true, writable: true });
  try {
    const posts: unknown[] = [];
    const line = new Line({ room: "ABCD", credential: "k", api: async (_: string, o: unknown) => void posts.push(o) } as never);
    t.mock.timers.tick(500);
    const ws = Socket.last;
    ws.readyState = 1;
    ws.onopen!();
    ws.onmessage!({ data: "ok" });
    line.send({ seq: 1 }, true);
    assert.equal(ws.sent.length, 2, "the key and the first input went by the quick line");
    assert.equal(posts.length, 0);

    ws.readyState = 2; // closing; onclose has not come yet
    line.send({ seq: 2 }, true);
    assert.equal(ws.sent.length, 2);
    assert.deepEqual(posts, [{ seq: 2 }], "not lost");
    assert.equal(line.up, false);
  } finally {
    if (had) Object.defineProperty(globalThis, "WebSocket", had);
    else delete (globalThis as { WebSocket?: unknown }).WebSocket;
    if (place) Object.defineProperty(globalThis, "location", place);
    else delete (globalThis as { location?: unknown }).location;
  }
});

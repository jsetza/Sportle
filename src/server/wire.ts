/**
 * A small WebSocket server, for input that has to arrive soon. It speaks only what SUNBOUND needs
 * of RFC 6455: short text messages, unfragmented, one after another. Who may connect is not decided
 * here: `open` is told of every line, and nothing said on it counts until its first message has
 * shown a session's key (never put in the address, where logs would keep it).
 */
import { createHash } from "node:crypto";
import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";

export type Wire = { say(text: string): void; end(): void };
export type Ends = { hear(text: string): void; gone(): void };
/** The longest message taken, in bytes: an input is under 700. */
export const LONGEST = 4096;
const SALT = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

/** One frame, server to client (unmasked). */
export function frameOf(op: number, body: Buffer): Buffer {
  const n = body.length,
    head = n < 126 ? Buffer.from([0x80 | op, n]) : Buffer.from([0x80 | op, 126, n >> 8, n & 255]);
  return Buffer.concat([head, body]);
}
/** Takes whole frames off the front of `b`. Null when the other end breaks the rules. */
export function framesIn(b: Buffer): { got: { op: number; body: Buffer }[]; rest: Buffer } | null {
  const got: { op: number; body: Buffer }[] = [];
  while (b.length >= 2) {
    const op = b[0] & 15;
    let n = b[1] & 127,
      at = 2;
    // Whole messages only, no extensions, and a browser always masks what it sends.
    if (!(b[0] & 0x80) || b[0] & 0x70 || !(b[1] & 0x80) || n === 127) return null;
    if (n === 126) {
      if (b.length < 4) break;
      n = b.readUInt16BE(2);
      at = 4;
    }
    if (n > LONGEST) return null;
    if (b.length < at + 4 + n) break;
    const body = Buffer.allocUnsafe(n);
    for (let i = 0; i < n; i++) body[i] = b[at + 4 + i] ^ b[at + (i & 3)];
    got.push({ op, body });
    b = b.subarray(at + 4 + n);
  }
  return { got, rest: b };
}

export function listenWire(server: Server, path: string, open: (w: Wire) => Ends) {
  server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const key = req.headers["sec-websocket-key"];
    socket.on("error", () => socket.destroy());
    if ((req.url ?? "").split("?")[0] !== path || (req.headers.upgrade ?? "").toLowerCase() !== "websocket" || typeof key !== "string" || req.headers["sec-websocket-version"] !== "13") return void socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
    (socket as Duplex & { setNoDelay?: (on: boolean) => void }).setNoDelay?.(true);
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash("sha1").update(key + SALT).digest("base64")}\r\n\r\n`);
    let rest: Buffer = Buffer.alloc(0),
      over = false,
      heard = Date.now();
    const close = () => {
      if (over) return;
      over = true;
      clearInterval(pulse);
      ends.gone();
      socket.destroy();
    };
    const put = (op: number, body: Buffer) => {
      // Somebody who has stopped reading is not worth a growing pile.
      if (over || socket.writableLength > 32768) return;
      socket.write(frameOf(op, body));
    };
    const ends = open({ say: (t) => put(1, Buffer.from(t)), end: () => (put(8, Buffer.alloc(0)), close()) });
    const pulse = setInterval(() => {
      if (Date.now() - heard > 40000) close();
      else put(9, Buffer.alloc(0));
    }, 15000);
    const take = (d: Buffer) => {
      heard = Date.now();
      const r = framesIn(rest.length ? Buffer.concat([rest, d]) : d);
      if (!r) return close();
      rest = r.rest;
      for (const f of r.got) {
        if (over) return;
        if (f.op === 1) ends.hear(f.body.toString("utf8"));
        else if (f.op === 9) put(10, f.body);
        else if (f.op !== 10) return put(8, Buffer.alloc(0)), close();
      }
    };
    socket.on("data", take);
    socket.on("close", close);
    socket.on("end", close);
    if (head.length) take(head);
  });
}

/**
 * The quick line to the server: a WebSocket that carries what the hands are doing. One message is
 * whole in itself (the newest pose, running totals of buttons), so when the line is slow the ones
 * in between are never sent: the next to go is always the newest. Without a WebSocket the same
 * messages go as ordinary requests. It measures its own round trip; nothing is estimated.
 */
import type { Connection } from "./net.ts";

export class Line {
  /** Smoothed round trip and how much it varies, ms; 0 before anything has been measured. */
  ping = 0;
  jitter = 0;
  /** The quick line is open. */
  up = false;
  /** Sent, and passed over because a newer one was on its way. */
  sent = 0;
  passed = 0;
  /** Asked for when a held-back message can go: send what is newest now. */
  onClear: () => void = () => {};
  private net: Connection;
  private ws: WebSocket | null = null;
  private away: { n: number; at: number }[] = [];
  private waiting = false;
  private posts = 0;
  private fails = 0;
  private again = 0;
  private key = "";
  constructor(net: Connection) {
    this.net = net;
    setInterval(() => this.look(), 500);
  }
  private look() {
    const { room, credential } = this.net;
    if (this.key !== room + credential && this.ws) this.drop();
    // Nothing answered for a while: that line is dead, whatever the browser thinks.
    if (this.up && this.away.length && performance.now() - this.away[0].at > 2500) this.drop();
    if (!credential || this.ws || typeof WebSocket !== "function" || performance.now() < this.again || (typeof document !== "undefined" && document.hidden)) return;
    this.open();
  }
  private open() {
    const { room, credential } = this.net;
    let ws: WebSocket;
    try {
      ws = new WebSocket(location.origin.replace(/^http/, "ws") + "/api/sunbound/live");
    } catch {
      this.again = performance.now() + 60000;
      return;
    }
    this.ws = ws;
    this.key = room + credential;
    ws.onopen = () => ws.send(JSON.stringify({ room, key: credential }));
    ws.onmessage = (e) => {
      if (this.ws !== ws || typeof e.data !== "string") return;
      if (e.data === "ok") {
        this.up = true;
        this.fails = 0;
        return;
      }
      const n = Number(e.data),
        now = performance.now();
      while (this.away.length && this.away[0].n <= n) {
        const a = this.away.shift()!;
        if (a.n === n) this.measured(now - a.at);
      }
      if (this.waiting) {
        this.waiting = false;
        this.onClear();
      }
    };
    ws.onclose = ws.onerror = () => this.ws === ws && this.drop();
  }
  private drop() {
    const ws = this.ws;
    this.ws = null;
    this.up = this.waiting = false;
    this.away.length = 0;
    this.again = performance.now() + Math.min(30000, 600 * 2 ** this.fails++);
    if (ws) {
      ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
      ws.close();
    }
  }
  private measured(ms: number) {
    this.jitter += (Math.abs(ms - (this.ping || ms)) - this.jitter) * 0.1;
    this.ping = this.ping ? this.ping + (ms - this.ping) * 0.12 : ms;
  }
  /**
   * Send one input. `urgent` (a button, a cut) always goes; anything else gives way while earlier
   * ones are still under way for longer than this line usually takes.
   */
  send(o: { seq: number } & Record<string, unknown>, urgent: boolean) {
    const now = performance.now();
    // The server is closing the line and the browser has not said so yet: what is sent on it is lost.
    if (this.ws && this.ws.readyState > 1) this.drop();
    if (this.up && this.ws) {
      const old = this.away[0];
      if (!urgent && (this.ws.bufferedAmount > 0 || (old && now - old.at > Math.max(50, this.ping * 1.5 + 30)))) {
        this.waiting = true;
        this.passed++;
        return;
      }
      this.ws.send(JSON.stringify(o));
      this.away.push({ n: o.seq, at: now });
      this.sent++;
      return;
    }
    if (!urgent && this.posts >= 4) {
      this.passed++;
      return;
    }
    this.posts++;
    this.sent++;
    void this.net
      .api("sunbound/input", o)
      .then(() => this.measured(performance.now() - now))
      .catch(() => {})
      .finally(() => this.posts--);
  }
}

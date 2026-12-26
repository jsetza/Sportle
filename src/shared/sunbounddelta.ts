/**
 * Only what changed. A display is sent the whole world once, then the differences: both ends keep
 * the last picture sent, so a display whose line is slow can be skipped and still catch up in one
 * message. Snapshots are plain JSON. No DOM, no Node.
 */
type Obj = Record<string, unknown>;
/** `s` new values, `x` keys that went, `o` changes inside an object, `l` changes inside a list of the same things. */
export type Patch = { s?: Obj; x?: string[]; o?: Record<string, Patch>; l?: Record<string, [number, Patch][]> };
const obj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return a !== a && b !== b;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false;
    return true;
  }
  if (Array.isArray(b)) return false;
  for (const k in a) if ((a as Obj)[k] !== undefined && !same((a as Obj)[k], (b as Obj)[k])) return false;
  for (const k in b) if ((b as Obj)[k] !== undefined && (a as Obj)[k] === undefined) return false;
  return true;
}
/** The world goes on changing under a value once sent, so what is remembered is a copy. */
function copy<T>(v: T): T {
  if (!v || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(copy) as T;
  const o: Obj = {};
  for (const k in v) if ((v as Obj)[k] !== undefined) o[k] = copy((v as Obj)[k]);
  return o as T;
}
/** A list of the same things in the same order, told by their ids. */
const alike = (a: unknown[], b: unknown[]) => a.length === b.length && a.length > 0 && b.every((v, i) => obj(v) && v.id !== undefined && obj(a[i]) && (a[i] as Obj).id === v.id);

export function diff(was: Obj, now: Obj): Patch | null {
  let p: Patch | null = null;
  for (const k in now) {
    const a = was[k],
      b = now[k];
    if (b === undefined || same(a, b)) continue;
    p ??= {};
    if (obj(a) && obj(b)) (p.o ??= {})[k] = diff(a, b) ?? {};
    else if (Array.isArray(a) && Array.isArray(b) && alike(a, b)) {
      const l: [number, Patch][] = [];
      for (let i = 0; i < b.length; i++) {
        const d = diff(a[i] as Obj, b[i] as Obj);
        if (d) l.push([i, d]);
      }
      (p.l ??= {})[k] = l;
    } else (p.s ??= {})[k] = copy(b);
  }
  for (const k in was) if (was[k] !== undefined && now[k] === undefined) ((p ??= {}).x ??= []).push(k);
  return p;
}
/** A new picture; the old one is left as it was, and what didn't change is shared between them. */
export function patched<T extends Obj>(was: T, p: Patch): T {
  const o: Obj = { ...was, ...p.s };
  for (const k of p.x ?? []) delete o[k];
  for (const k in p.o) o[k] = patched(o[k] as Obj, p.o[k]);
  for (const k in p.l) {
    const l = [...(o[k] as Obj[])];
    for (const [i, q] of p.l[k]) l[i] = patched(l[i], q);
    o[k] = l;
  }
  return o as T;
}
type Shot = { state: Obj; serverTime: number } & Obj;
/** What goes out on one line. */
export class Pack {
  private was: Obj | null = null;
  private at = 0;
  /** The message for this moment, or null when nothing has changed lately. `quiet`: ms of silence allowed. */
  next(shot: Shot, quiet = 250): Obj | null {
    if (!this.was) {
      this.was = copy(shot.state);
      this.at = shot.serverTime;
      return shot;
    }
    const d = diff(this.was, shot.state);
    if (!d && shot.serverTime - this.at < quiet) return null;
    if (d) this.was = patched(this.was, d);
    this.at = shot.serverTime;
    return { t: shot.serverTime, d: d ?? {}, ...(shot.daily ? { daily: shot.daily } : {}) };
  }
}
/** The other end of a Pack. */
export class Unpack {
  private was: Shot | null = null;
  take(m: Obj): Shot | null {
    if (m.state) return (this.was = m as Shot);
    if (!this.was || !m.d) return null;
    return (this.was = { ...this.was, state: patched(this.was.state, m.d as Patch), serverTime: m.t as number, ...(m.daily ? { daily: m.daily } : {}) });
  }
}

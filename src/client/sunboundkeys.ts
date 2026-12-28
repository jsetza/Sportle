/**
 * SUNBOUND: keys and mouse. What each one does (all of it can be changed), what a key is called on
 * this keyboard, and how a click becomes a cut. No DOM here, so tests can run it; the display page
 * feeds it events.
 */
import { clamp } from "../shared/sunbound.ts";

export type Group = "Move" | "Fight" | "Carry" | "World" | "Cut by key" | "Look by key";
/** Every action, its name in the settings, and the two keys it starts with. Codes are places on the keyboard. */
export const ACTIONS = [
  { id: "forward", name: "Forward", group: "Move", keys: ["KeyW"] },
  { id: "back", name: "Back", group: "Move", keys: ["KeyS"] },
  { id: "left", name: "Left", group: "Move", keys: ["KeyA"] },
  { id: "right", name: "Right", group: "Move", keys: ["KeyD"] },
  { id: "sprint", name: "Sprint", group: "Move", keys: ["ShiftLeft", "ShiftRight"] },
  { id: "dodge", name: "Dodge, or jump standing", group: "Move", keys: ["Space"] },
  { id: "attack", name: "Cut, or fire", group: "Fight", keys: ["Mouse0", "Enter"] },
  { id: "guard", name: "Guard, or aim", group: "Fight", keys: ["Mouse2", "KeyZ"] },
  { id: "thrust", name: "Thrust", group: "Fight", keys: ["Mouse1", "KeyC"] },
  { id: "focus", name: "Gather light (hold)", group: "Fight", keys: ["KeyV"] },
  { id: "lock", name: "Lock on", group: "Fight", keys: ["KeyQ"] },
  { id: "ability", name: "Use discipline", group: "Fight", keys: ["KeyT"] },
  { id: "nextAbility", name: "Next discipline", group: "Fight", keys: ["Digit5"] },
  { id: "blade", name: "Sword", group: "Carry", keys: ["Digit1"] },
  { id: "glass", name: "Sandglass", group: "Carry", keys: ["Digit2"] },
  { id: "noon", name: "Long Noon", group: "Carry", keys: ["Digit3"] },
  { id: "nextArm", name: "Next weapon", group: "Carry", keys: ["WheelDown"] },
  { id: "prevArm", name: "Weapon before", group: "Carry", keys: ["WheelUp"] },
  { id: "reload", name: "Refill, or recentre", group: "Carry", keys: ["KeyR"] },
  { id: "throw", name: "Throw gear (hold to aim)", group: "Carry", keys: ["KeyG"] },
  { id: "nextGear", name: "Next gear", group: "Carry", keys: ["Digit4"] },
  { id: "drink", name: "Drink", group: "Carry", keys: ["KeyH"] },
  { id: "sheathe", name: "Sheathe", group: "Carry", keys: ["KeyX"] },
  { id: "interact", name: "Act", group: "World", keys: ["KeyE"] },
  { id: "poses", name: "Poses (hold, point, let go)", group: "World", keys: ["KeyB"] },
  { id: "camera", name: "Change camera", group: "World", keys: ["KeyY"] },
  { id: "photo", name: "Photo mode", group: "World", keys: ["KeyP"] },
  { id: "map", name: "Map and mission", group: "World", keys: ["KeyM", "Tab"] },
  { id: "route", name: "Show route", group: "World", keys: ["Digit6", "Backquote"] },
  { id: "full", name: "Fullscreen, in or out", group: "World", keys: ["KeyF"] },
  { id: "cutLeft", name: "Cut left", group: "Cut by key", keys: ["KeyJ"] },
  { id: "cutRight", name: "Cut right", group: "Cut by key", keys: ["KeyL"] },
  { id: "cutDown", name: "Cut down", group: "Cut by key", keys: ["KeyK"] },
  { id: "cutUp", name: "Cut up", group: "Cut by key", keys: ["KeyI"] },
  { id: "cutUpLeft", name: "Cut up and left", group: "Cut by key", keys: ["KeyU"] },
  { id: "cutUpRight", name: "Cut up and right", group: "Cut by key", keys: ["KeyO"] },
  { id: "cutDownLeft", name: "Cut down and left", group: "Cut by key", keys: ["KeyN"] },
  { id: "cutDownRight", name: "Cut down and right", group: "Cut by key", keys: ["Comma"] },
  { id: "lookLeft", name: "Look left", group: "Look by key", keys: ["ArrowLeft"] },
  { id: "lookRight", name: "Look right", group: "Look by key", keys: ["ArrowRight"] },
  { id: "lookUp", name: "Look up", group: "Look by key", keys: ["ArrowUp"] },
  { id: "lookDown", name: "Look down", group: "Look by key", keys: ["ArrowDown"] },
] as const satisfies readonly { id: string; name: string; group: Group; keys: readonly string[] }[];
export type Action = (typeof ACTIONS)[number]["id"];
export const GROUPS: readonly Group[] = ["Move", "Fight", "Carry", "World", "Cut by key", "Look by key"];
/** Which way each cutting key cuts: right and up on the screen. */
export const CUTS: Partial<Record<Action, [number, number]>> = {
  cutLeft: [-1, 0], cutRight: [1, 0], cutDown: [0, -1], cutUp: [0, 1], cutUpLeft: [-1, 1], cutUpRight: [1, 1], cutDownLeft: [-1, -1], cutDownRight: [1, -1],
};
/** The browser or the system wants these for itself, and Escape always pauses. */
const TAKEN = /^(Escape|Meta.*|OS.*|Alt.*|Control.*|ContextMenu|CapsLock|F\d+|Fn.*|Power|Sleep|WakeUp|PrintScreen|NumLock|ScrollLock|Pause)$/;
export const usable = (code: string) => /^[A-Za-z][A-Za-z0-9]{0,23}$/.test(code) && !TAKEN.test(code);

const NAMES: Record<string, string> = {
  Mouse0: "Left click", Mouse1: "Middle click", Mouse2: "Right click", Mouse3: "Mouse back", Mouse4: "Mouse forward", WheelUp: "Wheel up", WheelDown: "Wheel down",
  Space: "Space", ShiftLeft: "Shift", ShiftRight: "Right Shift", Enter: "Enter", Tab: "Tab", Backspace: "Backspace", Delete: "Delete", ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓",
  Comma: ",", Period: ".", Slash: "/", Semicolon: ";", Quote: "'", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Minus: "-", Equal: "=", Backquote: "`", IntlBackslash: "<", NumpadEnter: "Num Enter",
};
type Pair = [string, string];
const start = () => Object.fromEntries(ACTIONS.map((a) => [a.id, [a.keys[0], a.keys[1] ?? ""] as Pair])) as Record<Action, Pair>;
export const nameOf = (a: Action) => ACTIONS.find((b) => b.id === a)!.name;

/** Which key does what. One key never does two things: giving it a new job takes the old one away. */
export class Bindings {
  map = start();
  private said = new Map<string, string>();
  constructor(raw: string | null = null) {
    let a: unknown = null;
    try {
      a = JSON.parse(raw || "null");
    } catch {
      /* unreadable: the usual keys */
    }
    if (!a || typeof a !== "object") return;
    const own = Object.entries(a as Record<string, unknown>).filter((e): e is [Action, Pair] => ACTIONS.some((b) => b.id === e[0]) && Array.isArray(e[1]) && e[1].length === 2 && e[1].every((c) => c === "" || (typeof c === "string" && usable(c))));
    // What the player chose wins over what anything else starts with.
    const used = new Set<string>();
    for (const [id, pair] of own) this.map[id] = pair.map((c) => (c && !used.has(c) ? (used.add(c), c) : "")) as Pair;
    for (const b of ACTIONS) if (!own.some(([id]) => id === b.id)) this.map[b.id] = this.map[b.id].map((c) => (used.has(c) ? "" : c)) as Pair;
  }
  /** Only what differs from the start, so new actions keep their own keys. */
  save() {
    const usual = start();
    return JSON.stringify(Object.fromEntries(ACTIONS.filter((a) => this.map[a.id].join() !== usual[a.id].join()).map((a) => [a.id, this.map[a.id]])));
  }
  get changed() {
    return this.save() !== "{}";
  }
  reset() {
    this.map = start();
  }
  of(code: string): Action | null {
    return ACTIONS.find((a) => this.map[a.id].includes(code))?.id ?? null;
  }
  /** Give an action a key in its first or second place. Returns the action that lost it, if any. */
  bind(a: Action, slot: 0 | 1, code: string): Action | null {
    if (!usable(code)) return null;
    const lost = this.of(code);
    if (lost) this.map[lost] = this.map[lost].map((c) => (c === code ? "" : c)) as Pair;
    this.map[a][slot] = code;
    return lost && lost !== a ? lost : null;
  }
  clear(a: Action, slot: 0 | 1) {
    this.map[a][slot] = "";
  }
  /** The key to show for an action: the first that has one. */
  key(a: Action) {
    return this.map[a].find((c) => c) ?? "";
  }
  /** Keyboards differ: what this key really types, from the browser's layout or from a press. */
  learn(code: string, key: string) {
    if (/^(Key|Digit|Comma|Period|Slash|Semicolon|Quote|Bracket|Backslash|Minus|Equal|Backquote|Intl)/.test(code) && [...key].length === 1 && key.trim()) this.said.set(code, key.toUpperCase());
  }
  label(code: string) {
    return this.said.get(code) ?? NAMES[code] ?? code.replace(/^(Key|Digit)/, "").replace(/^Numpad/, "Num ");
  }
  name(a: Action) {
    return this.map[a].filter((c) => c).map((c) => this.label(c)).join(" or ");
  }
}

// ——— how a click becomes a cut ———
export const CLICK = {
  /** The hand's last movement counts for this long before the click, and this long after it (ms). */
  before: 80,
  after: 55,
  /** Mouse counts that make it a direction rather than a tremble. */
  flick: 14,
  /** Kept down this long, the click gathers light, and letting go strikes with it (ms). */
  hold: 260,
  /** A flick for a cut barely turns the head: how much is left of it, and for how long (ms). */
  calm: 0.3,
  calmFor: 130,
};
/** Where the mouse has just been. */
export class Hand {
  private h: { x: number; y: number; t: number }[] = [];
  move(x: number, y: number, t: number) {
    this.h.push({ x, y, t });
    while (this.h.length > 80 || (this.h.length && t - this.h[0].t > 400)) this.h.shift();
  }
  /** Movement since `t0`: right, up, and how far. */
  since(t0: number): [number, number, number] {
    let x = 0,
      y = 0;
    for (const m of this.h)
      if (m.t >= t0) {
        x += m.x;
        y -= m.y;
      }
    return [x, y, Math.hypot(x, y)];
  }
  clear() {
    this.h = [];
  }
}
/** Cuts that follow one another well: no two on the same line. */
export const FLOW: readonly [number, number][] = [[1, -1], [-1, -0.15], [0.12, -1], [-1, -1], [1, -0.15]];
export type Click = { dx: number; dy: number; p: number; how: "flick" | "feet" | "flow" };
/**
 * Which way a click cuts. The way the hand was going, if it was going anywhere; else the way the
 * feet are (left, right, or back for straight down); else the next cut that flows from the last.
 */
export function clickCut(moved: readonly [number, number, number], ms: number, feet: readonly [number, number], n: number): Click {
  const [x, y, far] = moved;
  if (far >= CLICK.flick) return { dx: x / far, dy: y / far, p: clamp(0.45 + (far / Math.max(16, ms) - 0.2) * 0.3, 0.45, 1), how: "flick" };
  if (feet[0]) return { dx: feet[0] * 0.98, dy: -0.18, p: 0.62, how: "feet" };
  if (feet[1] < 0) return { dx: 0.05, dy: -1, p: 0.62, how: "feet" };
  const [dx, dy] = FLOW[((n % FLOW.length) + FLOW.length) % FLOW.length],
    l = Math.hypot(dx, dy);
  return { dx: dx / l, dy: dy / l, p: 0.6, how: "flow" };
}

// ——— words with keys in them ———
/** What a slot in a line of text stands for on the keyboard, and what the phone calls it. */
const SLOTS: Record<string, { keys: readonly Action[]; phone: string }> = {
  attack: { keys: ["attack"], phone: "Fire" },
  guard: { keys: ["guard"], phone: "Aim" },
  thrust: { keys: ["thrust"], phone: "a push" },
  focus: { keys: ["focus"], phone: "holding still" },
  lock: { keys: ["lock"], phone: "Lock on" },
  ability: { keys: ["ability"], phone: "Focus" },
  blade: { keys: ["blade"], phone: "a real cut" },
  glass: { keys: ["glass"], phone: "Weapon" },
  noon: { keys: ["noon"], phone: "Weapon" },
  arm: { keys: ["blade", "glass", "noon"], phone: "Weapon" },
  reload: { keys: ["reload"], phone: "Refill" },
  throw: { keys: ["throw"], phone: "Throw" },
  gear: { keys: ["nextGear"], phone: "the gear button" },
  drink: { keys: ["drink"], phone: "Drink" },
  act: { keys: ["interact"], phone: "Act" },
  dodge: { keys: ["dodge"], phone: "Dodge" },
  sprint: { keys: ["sprint"], phone: "Sprint" },
  map: { keys: ["map"], phone: "Pause" },
  sheathe: { keys: ["sheathe"], phone: "Sheathe" },
  route: { keys: ["route"], phone: "Show me" },
  recentre: { keys: ["reload"], phone: "Recentre" },
  move: { keys: ["forward", "left", "back", "right"], phone: "the stick" },
  sides: { keys: ["left", "right"], phone: "the stick" },
};
/** A line cut into plain words and keys. Unknown slots are left as they are. */
export function words(s: string, keys: Bindings | null): { t: string; key: boolean }[] {
  const out: { t: string; key: boolean }[] = [];
  let at = 0;
  for (const m of s.matchAll(/\{([a-z]+)\}/g)) {
    const slot = SLOTS[m[1]];
    if (!slot) continue;
    if (m.index > at) out.push({ t: s.slice(at, m.index), key: false });
    at = m.index + m[0].length;
    if (!keys) out.push({ t: slot.phone, key: false });
    else
      slot.keys.forEach((a, i) => {
        if (i) out.push({ t: " ", key: false });
        out.push({ t: keys.key(a) ? keys.label(keys.key(a)) : "(no key)", key: true });
      });
  }
  if (at < s.length) out.push({ t: s.slice(at), key: false });
  return out;
}
/** The same, as one plain line. */
export const plain = (s: string, keys: Bindings | null) => words(s, keys).map((w) => w.t).join("");

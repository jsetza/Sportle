/**
 * SUNBOUND: the one thing most worth doing right now, in two words. The server picks it, because it
 * alone knows when a blow lands and where the next shell falls; the display and the phone only say
 * it. The first time each kind of danger comes, the world slows for a moment so that there is time
 * to read it. After that the words still come, and the world doesn't wait.
 */
import { clamp } from "./sunbound.ts";

export type Move = "dodge" | "run" | "guard" | "cut" | "drink" | "back" | "refill";
/** Why: what is coming, or what has just become possible. */
export type Why = "mark" | "red" | "blow" | "heavy" | "ring" | "shot" | "open" | "near" | "low" | "worn" | "empty";
export type Advice = {
  k: Move;
  why: Why;
  /** Which way, on the ground: a direction of length 1. Not there when it doesn't matter. */
  x?: number;
  z?: number;
  /** Seconds until it is too late. Not there when there is no hurry. */
  t?: number;
  /** The first time: the world has slowed for it. */
  first?: true;
};
/** How much is said: nothing, the move, or the move and a slower world for the first of each danger. */
export type Hints = 0 | 1 | 2;
/** What is worth slowing the world for, one bit each in a save. */
export const LESSONS = { mark: 1, red: 2, blow: 4, low: 8 } as const;
export type Lesson = keyof typeof LESSONS;
export const ALL_LESSONS = 15;
export const lessonOf = (a: Advice): Lesson | null =>
  a.why === "mark" ? "mark" : a.why === "red" || a.why === "ring" ? "red" : a.k === "guard" ? "blow" : a.k === "drink" ? "low" : null;
/** A lesson: how slow the world goes, alone and with friends, and how long it may take, in seconds of the room. */
export const TEACH = { alone: 0.2, party: 0.55, most: 3.4, mostParty: 1.6, rest: 5, ease: 7 } as const;
/** The words under a first time. Braces are keys. */
export const TAUGHT: Record<Lesson, { keys: string; phone: string }> = {
  mark: { keys: "The ground glows where it will land. Get out of the light: hold {sprint}, or {dodge}.", phone: "The ground glows where it will land. Get out of the light: stick and Sprint, or Dodge." },
  red: { keys: "This one goes through any guard. {dodge} takes you clear of it.", phone: "This one goes through any guard. Press Dodge." },
  blow: { keys: "Hold {guard} just before it lands. Caught late, it throws them open.", phone: "Raise the blade across it, or hold Guard, just before it lands." },
  low: { keys: "You are badly hurt. {drink} drinks, while nobody is near.", phone: "You are badly hurt. Press Drink, while nobody is near." },
};
/** Which side of somebody looking along `yaw` a direction is: 0 ahead, 1 right, 2 behind, 3 left. */
export function sideOf(yaw: number, x: number, z: number): 0 | 1 | 2 | 3 {
  const ahead = Math.sin(yaw) * x - Math.cos(yaw) * z, right = Math.cos(yaw) * x + Math.sin(yaw) * z;
  return Math.abs(right) > Math.abs(ahead) ? (right > 0 ? 1 : 3) : ahead < 0 ? 2 : 0;
}
const SIDE = ["forward", "right", "back", "left"] as const;
/** The words themselves: never more than four. */
export function wordsOf(a: Advice, yaw: number): string {
  const s = a.x === undefined ? "" : " " + SIDE[sideOf(yaw, a.x, a.z!)];
  switch (a.k) {
    case "dodge": return "Dodge" + s;
    case "run": return "Run" + s;
    case "guard": return a.why === "heavy" ? "Guard as it falls" : "Guard";
    case "cut": return a.why === "open" ? "Cut now" : "Cut";
    case "drink": return "Drink";
    case "back": return a.why === "worn" ? "Catch your breath" : "Fall back";
    default: return "Refill";
  }
}
/** How strongly it is drawn: faint while there is time, plain when there isn't. */
export const urgency = (a: Advice) => (a.t === undefined ? (a.why === "open" || a.why === "low" ? 0.55 : 0.2) : clamp(1.25 - a.t, 0.35, 1));
export const readLessons = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v & ALL_LESSONS : 0);

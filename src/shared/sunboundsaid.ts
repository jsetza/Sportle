/**
 * SUNBOUND: which recording belongs to a line. The recorder (scripts/dev/sunbound-record.mjs) and the
 * game both work it out from who is speaking and what they say, so nothing has to be kept in step by
 * hand: change a line and it simply has no recording until it is recorded again.
 */
/** Who is speaking, how (", radio", ", far off"), and their words. Whoever plays has no name in front. */
export function speaker(sub: string): { who: string; how: string; words: string } {
  const m = /^([^a-z:{]{3,}?)(, [a-z ]+)?: (.*)$/s.exec(sub);
  return m ? { who: m[1].trim(), how: (m[2] ?? "").slice(2), words: m[3] } : { who: "REN", how: "", words: sub };
}
/** The name a line's recording is kept under. The same words by the same person are one recording, on the radio or off it. */
export function saidId(sub: string): string {
  const { who, words } = speaker(sub);
  let a = 0x811c9dc5, b = 0x1b873593;
  for (const c of who + "|" + words) { const k = c.codePointAt(0)!; a = Math.imul(a ^ k, 0x01000193) >>> 0; b = Math.imul(b ^ (k + 0x9e37), 0x85ebca6b) >>> 0; b ^= b >>> 13; }
  return a.toString(36).padStart(7, "0") + (b >>> 0).toString(36).slice(0, 4);
}

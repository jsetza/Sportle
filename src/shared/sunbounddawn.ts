/**
 * SUNBOUND's four final images: where Ren stands, what moves, and when (seconds into "dawn").
 * The server walks Ren and speaks; src/client/sunbounddawn.ts puts the people round them. Places are
 * in the hall's own numbers. Nothing here is a new choice: it reads the last two answers.
 */
export type Ending = "open" | "hollow" | "exile" | "sun";
export const endingId = (crown?: string, people?: string): Ending => (crown === "take" ? (people === "bind" ? "sun" : "exile") : people === "bind" ? "hollow" : "open");
/** Where Ren begins, and which way they look (radians; pi is out through the doors). */
export const DAWN_START: Record<Ending, [number, number, number]> = { open: [0, -40, Math.PI], hollow: [2.9, -57, Math.PI], exile: [0, -46, 0], sun: [0, -40, Math.PI] };
/** Steps Ren takes unless the player is already walking: from, until, and how far along z. */
export const DAWN_STEPS: Record<Ending, [number, number, number][]> = {
  open: [[4, 5.4, -2.1]],
  hollow: [[2, 3, 1.5], [4.6, 5.4, 1.2]],
  exile: [[1, 3.2, -7.4], [6.4, 9, 7.9]],
  sun: [],
};
/** The moments other things keep time with. */
export const DAWN = { seli: 4.8, bench: 9, talk: 10, lift: 12, follow: 13.2, pull: [3.4, 4.4, 5.4], slide: 9.6, shutters: 4, insert: 13.4, reach: 14, bell: 16, turn: 16.3, touch: 17.6 };

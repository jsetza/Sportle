/** SUNBOUND: lamps and explosions travel in one list of x, y, z, strength; a strength above `BURSTS` is an explosion's. */
export const BURSTS = 1e4;
export function sortLights(all: readonly number[]): { lamps: number[]; bursts: number[] } {
  const lamps: number[] = [], bursts: number[] = [];
  for (let i = 0; i < all.length; i += 4) all[i + 3] > BURSTS * 0.5 ? bursts.push(all[i], all[i + 1], all[i + 2], all[i + 3] - BURSTS) : lamps.push(all[i], all[i + 1], all[i + 2], all[i + 3]);
  return { lamps, bursts };
}
/** The four that light most of what is seen from here. The last of them comes in and out softly, so none is ever switched. */
export function strongest(all: readonly number[], most = 4): number[] {
  const n = all.length / 4, worth = (i: number) => all[i * 4 + 3] / (all[i * 4] ** 2 + all[i * 4 + 1] ** 2 + all[i * 4 + 2] ** 2 + 60), order = Array.from({ length: n }, (_, i) => i).sort((a, b) => worth(b) - worth(a));
  const floor = n > most ? worth(order[most]) : 0;
  return order.slice(0, most).flatMap((i) => [all[i * 4], all[i * 4 + 1], all[i * 4 + 2], all[i * 4 + 3] * Math.max(0, 1 - floor / Math.max(1e-9, worth(i)))]);
}

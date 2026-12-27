# SUNBOUND: issue log

Reported against `797175a` before Stormspire. Each was reproduced in the code that runs the game, then fixed, then measured again with the same script.

## 1. Soldiers slide away when you walk at them
- **Reproduce:** The Black Shore, walk slowly at a standing company, turn round, repeat with a friend at your side. `node scripts/dev/sunbound-crowd.ts` does this with the real server and the real view and prints each soldier's intended and drawn place.
- **Cause:** `RanksView.draw` pushed every background soldier out to 6.6 m (enemies) or 3.4 m (allies) from each player, and 1.7 m from each fighter, every frame. A whole rank rippled backward. Two smaller causes: a fighter handed back to the ranks appeared at their place in the ranks in one frame, and step clips ran on a clock instead of on the ground covered.
- **Fix:** `src/client/sunboundmanners.ts` (new). A soldier keeps their place. Only a predicted overlap of bodies within 0.65 s makes them take one half-step, to one side, with limited speed and acceleration, and a wait before changing sides. Enemies within 6.5 m turn to face a player at a limited rate. Released fighters walk home; promoted ones start where they were drawn. `sunboundranks.ts` makes a real fighter of any enemy within 2.7 m.
- **Regression test:** `tests/sunbound-manners.test.ts`.

| Walking at the Guard | Before | After |
|---|---|---|
| Most soldiers moved aside at once | 6 (10 with a friend) | 0 |
| Farthest from their own place | 3.07 m (5.6 m) | 0.41 m |
| Fastest slide | 51.7 m/s | 1.0 m/s |
| Jumps over 35 cm | 3 (9) | 0 |

## 2. Tavi shuttles between friends
- **Cause (read from the code, not filmed):** `follow()` chose the nearest player on every step, and ran back at 9 m and away again at 9 m.
- **Fix:** she stays with one player until another has been 6 m nearer and 5 s have passed; when left behind she stops, looks back and waits; she only fetches somebody who is over 26 m away. Allies who set off arrive before they stop.

## 3. Buildings feel like ghosts
- **Reproduce:** `node scripts/dev/sunbound-ghosts.ts shore` walks outward from the start by the server's own rule and lists every drawn surface a body can stand in.
- **Cause:** hypothesis confirmed. The far shore (sea wall, town, traps, crates, breakwaters, huts, piers, the ramps' stone) was drawn by the client from its own random numbers, and the server had no solids there. The walk bounds reach it.
- **Also found:** an invisible wall under the battery stairs, and a body landing in stone could stay there.
- **Fix:** `sunboundshore.ts` owns one table for each of those; model and solids both come from it. Bodies are swept in steps shorter than the thinnest wall (`walkOn`), and one that starts inside something is moved to the nearest free spot (`freeSpot`). The predicted camera place is swept the same way. The navigation grid now knows stairs, and the battery marker points up them.
- **Regression test:** `tests/sunbound-walls.test.ts` (walk, sprint, dodge, knock-back and a quarter-second frame, 16 directions, every wall of the battlefield).

| Spots where a body stands in something drawn | Before | After |
|---|---|---|
| The Black Shore | 3,258 in 474 places | 55 in 25 (centimetres at edges) |
| High Orris | 163 in 43 places | 10 in 5 |

## 4. Frame pacing
See `docs/SUNBOUND_PERFORMANCE.md`, "Stormspire".

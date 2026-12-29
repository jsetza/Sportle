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

## 5. The view flicks and jumps
- **Reproduce:** `node scripts/dev/sunbound-feel.mjs 8`: a scripted mouse and keyboard over a line that stalls for tenths of a second.
- **Cause:** the predicted body was corrected against pictures without knowing which moment each one answered for, so a stall on the line and the burst after it both showed as jumps. A look past the furthest up or down was kept and came off again as a jump. When the graphics card ran short, quality was only given up after seconds.
- **Fix:** each picture is compared with where the page had the body at that same moment, and the difference is let in over a fifth of a second; the look is held to its limits as it is made; the world is drawn a little smaller within a few frames when the card runs short, and grows back.

## 6. Shaken, held or thrown by the ground
- **Reproduce:** `node scripts/dev/sunbound-shakes.ts all 600` walks every place by key input and reports where somebody shakes, stands fast, or moves further in one step than legs can.
- **Causes:** four. A crack beside the harbour stairs narrower than a body: the ground under it was sand twenty metres below, whose slope pushed. Two walls meeting: the second pushed back into the first, every step. The foot of a steep dune: set foot on it, slid off, set foot on it. Knee-high rubble at exactly the height a foot clears.
- **Fix:** `under` carries a body over a gap it could not fit down; `walkOn` keeps the last good place when walls disagree; steep sand is walked along, not onto; a step already half over something is finished.
- **Before the fix the harbour could not be finished** by a scripted player who took one particular way in.
- **Regression tests:** `tests/sunbound-shakes.test.ts`, `tests/sunbound-havoc.test.ts`, `tests/sunbound-walls.test.ts`.

## 7. Shots and rays go through things
- **Cause:** only people were asked about. Nothing marked what was struck.
- **Fix:** shots, thrown gear, shells and Stormspire's ray end at the first solid (`src/server/sunboundflight.ts`), and `src/client/sunboundhavoc.ts` leaves a pit, glass, a hole, a scorched wall and pieces.
- **Regression test:** `tests/sunbound-havoc.test.ts`, `tests/sunbound-wrath.test.ts`.

## 8. Drawn things with nothing behind them, everywhere else
- **Reproduce:** `ALL=1 DETAIL=1 node scripts/dev/sunbound-solid.mjs [mission]` compares what the page really drew, at every stage of every mission, with where a body may stand.
- **Fix:** landed ships take their solids from their own shape; the rest is measured into `src/shared/sunboundfilled.ts`.
- **Left on purpose:** things that move (hammers, a transport's open ramp, the sled) and cloth.

## 9. Opponents slide, spin, and stand where you cannot fight them
- **Cause:** the crowd's soldiers were drawn at a place worked out from the clock, not walked to; and most of them could not be hurt.
- **Fix:** `sunboundbodies.ts` walks them there in boots. Any Crown soldier can be cut or shot. Only a few fight a player at once (more with more players), and the companies and the ships kill the rest, with losses on both sides.

## 10. "Wait behind the rib", for ever
- **Reproduce:** Into the Black Storm, on Warrior: cut the furthest mast last and follow the guide. In the live version of 2026-12-27 as well.
- **Cause:** the next rib was looked for only among those nearer to the goal; from the furthest mast none was within one calm.
- **Fix:** the whole way is planned from rib to rib, so it may begin by going back.
- **Regression test:** `tests/sunbound-shakes.test.ts`, which also covers opponents that stood for ever at the corner of a deck or a crate.

## 11. Tavi never lifts the barrier
- **Reproduce:** `node scripts/dev/sunbound-thumb.ts r_crown warrior go` before the fix: the bridge stood still for ever.
- **Cause:** five of our own idle soldiers had stopped in a ring round Tavi, and nobody makes way for anybody.
- **Fix:** our idle soldiers step aside for one of ours who has somewhere to be.
- **Regression test:** `tests/sunbound-shakes.test.ts`; it fails without the fix.

## 12. The customs wall is held, and nothing happens
- **Cause:** the last shield-bearer was far off, fighting soldiers who cannot hurt one, while the guide said to stay in the circle.
- **Fix:** an opponent the story sends for the player comes to the player, and the guide points at the last of them.
- **Regression test:** the thumb plays The Black Shore to its end in `tests/sunbound-thumb.test.ts`.

## 13. "Wait behind the rib", out in the open
- **Reproduce:** Into the Black Storm: be away from a rib when the wind comes. In the live version of 2026-12-28 as well.
- **Cause:** once a blow was near, the plan was to stay wherever you stood, sheltered or not.
- **Fix:** the nearest rib while there is time, "Raise your guard and hold it" while it blows, and no walk round a mast already in reach.
- **Regression test:** `tests/sunbound-shakes.test.ts`.

## 14. Grainy and soft on a fast screen
- **Reproduce:** version of 2026-12-28 on a 120 Hz Retina screen, or `node scripts/dev/sunbound-play.mjs . 10 120`: 16% of the screen's pixels.
- **Cause:** Auto asked for every refresh and paid for it with the picture's size; then film grain was sharpened on top.
- **Fix:** an even 60 with every pixel first; the size comes back even when the card says it is busy; no film grain; painted surfaces instead of noise.
- **Regression test:** `tests/sunbound-speed.test.ts`.

## 15. The landing cabin was almost black, its lamps the wrong colour
- **Reproduce:** any version up to 2026-12-28, `r_drop`, stage `land`: shapes barely visible, green patches under the red lamp and red ones under the green.
- **Cause:** the three cabin lamps in `sunboundfront.ts` had a negative strength, so the shader subtracted their colour.
- **Fix:** positive strengths, picked from pictures of every stage that shows the cabin.
- **Regression test:** none; looked at in pictures.

# Handoff status — 2026-12-28 (Claude session)

## Poker: seat colors and the covered Fullscreen link (2026-12-31)

On the `poker-display-fixes` branch, not live yet.

- **Seat colors never showed** on the site: they were written as `style="…"` in HTML, which the site's security policy (`style-src 'self'`) refuses. They are now set from code (`--seat0`…`--seat7`, `[data-seat]`), on the table, in the seat list and on the phone. The policy is unchanged.
- **The floating "Daily / Unlimited" box** covered Fullscreen; Poker hides it, as five other games do. "All games" is in the top bar.
- **Tests:** `npm run check` 933 of 933; `scripts/poker-smoke.mjs` passes and now fails on a refused style, a missing color or a covered Fullscreen link.
- **Same two causes elsewhere, not changed:** the box covers Fullscreen in Bowling, Kart, Boxing, Golf, Derby, Sky Glide, Sky Aces, Bomber and on the games page, and "Sound on" and "Mix" in Slice. Golf turns its wind and slope arrows with `style="…"` too, so they most likely never turn (read in the code, not seen on screen), and the games page has 24 refused styles.

## Poker without a phone (2026-12-31)

**Live since 2026-12-31 (pull request 24).** The owner asked: "can u make it so i can play sportle poker without a phone".

- **Start:** the first choice on `/poker` is now **Play on this computer** (no phone needed, 1–7 bots). It seats you and deals. The phone choices are as they were.
- **Playing:** your two cards, the amounts and the buttons are along the bottom. Fold, check or call, bet or raise with a chosen amount, all-in, check/fold or call any in advance, sit out, next hand and new game, by mouse, touch or key. Only legal moves can be pressed. They are the phone's own controls, taken out into two shared pieces (`cardsPanel` and `betting` in `src/client/poker.ts`), so a phone and a computer can't drift apart. No turn timer unless you choose one.
- **The seat is real:** `poker/seat` ties a seat to that screen's session (`sitAtScreen` in `src/server/rooms.ts`), and `pokerSeatOf` decides whose cards any session is sent. A screen with no seat still gets nobody's. The computer's moves go through the same checks of turn, order, time and amount as a phone's. The host's screen or a watching one can also sit down at an open table from the Room panel.
- **With other people at the table** the computer player's cards lie face down until held (or `P` is held); alone with bots they lie open. The faces are not in the page at all while they are down.
- **Refresh:** same seat, chips and cards. "Next hand" skips the wait only when no other person is at the table.
- **Also changed on the phone:** a question such as "Go all in?" now goes away when its turn has passed (before, a late Yes would have answered the next turn), the far end of the raise slider is always the whole stack, and "to call" is 0 once a hand is over.
- **Tests:** `npm run check` 933 of 933 on this Mac, seven of them new (`tests/poker-screen.test.ts`: the seat, its legal moves, reload, next hand, whose cards go where on the room and over real HTTP and SSE, and Daily's one-player rule). `scripts/poker-smoke.mjs` passed in headless Chrome both with the graphics card and drawn in software as on GitHub: the phone half as before, and a new half with no phone (a hand by keys, one by mouse, a reload, a synthetic phone sitting down, a second screen, and a 390-pixel window by made-up touches). A one-off run also covered two computers at an online table, sitting out and coming back, giving the seat up, and New game after going broke. Screenshots were looked at: start, options, a turn, a raise, showdown and the Room panel, on wide, tablet and phone sizes. The browser is started muted.
- **Not tested:** no real tablet or phone browser by touch, and no real phone at a table with a computer player. Nobody has played it by hand yet.

## SUNBOUND's check on GitHub stops failing by chance, and a replay clip that was never saved (2026-12-29)

**Live since 2026-12-30 (pull request 23).** `browser (sunbound)` failed about every other time, at different steps. GitHub's machines have no graphics card, so a picture takes a second or more, and the check had many limits shorter than that needs.

- **A real bug, found this way:** saving a replay clip began playing before the browser's recorder had begun. A short clip, or any clip on a slow computer, was over by then: no file came, and the page still said "Saved to your downloads". The clip now waits at its first picture for the recorder (`src/client/sunboundstudio.ts`), and an empty recording says so. Repeated with software drawing on this Mac's slow cores: 0 of 24 short clips saved before, 9 of 9 after.
- **The check draws small** (`sunboundLook` in `scripts/patient.mjs`): about three times as fast, with the same things in the picture. `scripts/sunbound-screen-smoke.mjs` still tests the looks at full size.
- **Pages are closed** once their part is over; the third page used to wait behind three others.
- **Waits:** a mission may take four minutes to load on GitHub (60 to 85 s measured here, 80 allowed before). The 11 s victory picture is held until the page shows it, a message that goes away after 6 s is noted as it appears, Escape is pressed again only while the game is not paused, and a cut or a look that a slow phone page missed is made again.
- **Each run takes a free port,** so two folders can run the same check at once.
- **Tests are silent.** The owner heard them: spoken lines use the system's own voice, which the browser's mute doesn't cover. A browser run by a test now speaks at volume 0 (`src/client/sunboundvoice.ts`).
- Nothing the check looks for was taken out.

## SUNBOUND: a blade that needs a moment, doors with buttons, a ramp you can see (2026-12-29)

**Merged to main on 2026-12-30** ([pull request 22](https://github.com/jsetza/Sportle/pull/22)); the owner asked for it to go live the same day. The owner asked for four things: "a cooldown on the katana so players dont just click really fast … make it do more damage per slice", doors that open with a button, the "invisible and weird" ramp of the city in the sky, and the confusing part after "the wheel ticking one".

- **The katana.** 0.6 seconds from one cut to the next (0.48 to 0.75 by blade), kept on the server for mouse, keys, the phone's Cut button and swings of the phone alike. Before, a sensible player cut about every 0.42 seconds and a fast clicker up to every 0.2, for twice the damage a second. Each cut does 36 where it did 24, and staggers 38 where it did 26, so a fight takes as long as before for a sensible pace, and an ordinary soldier falls to two clean cuts instead of three. A cut asked for up to 0.14 seconds early is made when the blade is ready; earlier ones are lost. A parry, a clash or a perfect dodge makes it ready at once, so ripostes never wait; a quick draw needs the sheath anyway. The old rule that skilled foes turn aside a flurry is gone: there can be no flurry. A ring by the aiming mark closes and glints; the phone's Cut button dims.
- **Doors.** Thirteen doors, gates and hatches in both campaigns open by a button with a lamp and a prompt (E, a click, or Act on the phone), never by a cut: `src/shared/sunbounddoors.ts`. A friend can press it, a checkpoint behind it holds, the guide leads to it. On the way a real fault turned up: a patch of "daylight" on the cistern stairs had been made solid. The barrier Tavi lifts, the wheel-worked arch and barricades are not doors and stay as they were.
- **The ramp** was taken to be Seven's boarding ramp at High Orris (*Take the Sky Throne*): about 8 metres of what people walked on had nothing drawn. Floor, rails, battens and lamps now come from one table (`CITY.ramp`), and the company crossing behind you keeps to the bridge instead of the air beside it.
- **After the wheels.** Three places have wheels with raised ticks. All three, and what follows each, can be finished: nothing was broken, much was unclear. The square straight after the gate wheels of the same mission said one thing on the screen and another in Tavi's mouth, about a blue pole among blue flags. It is now two great red flags, "Cut down the two red flags", with a prompt at each. Wheels say which keys turn them. The balancing game (the tow, the ships coming home, the climb to the city, the port spindle) had two small marks and no keys; it is now an arrow to keep in a box, with the keys at its ends. The phone's "tilt the phone or use the stick" was missing in four of these and is there now.
- **Measured** with a scripted player over the whole campaign: total fighting time within 1 to 5% of before. The capital's bridge, 24 runs each: 65 to 72 seconds against 60 to 83, lives lost 21 against 20.
- **Checks**: type check, build, 926 unit tests (new: `sunbound-ready`, `sunbound-doors`, `sunbound-ramp`), eight browser checks with a graphics card, all 25 missions by scripted thumb (Story with one button; Warrior with one button, stick and keys), and no model built late in the twelve missions touched. In a real browser 70 clicks in 5 seconds made 10 cuts. One Warrior run stuck in the siege yard and led to the last point below; that mission then finished six runs of six
- **Not tested**: nobody has played it by hand, so how the new rhythm *feels* is unknown. No real phone: phone swings, the Cut button and the tilt words were tried with synthetic input only. Not measured on the live site.
- **Also mended**: in *The Siege of Veyra*'s yard, a wave cut down from outside the gate left "Survive the assault" on the screen with nobody to fight and no way shown. The guide now leads back in. The old game did it too.

## Pages load faster (2026-12-29)

**Merged to main and live since 2026-12-29** ([pull request 21](https://github.com/jsetza/Sportle/pull/21)). The owner reported that Sportle, and SUNBOUND on a computer, had become hard to load. Two causes, both measured on the live site:

- **The live Mac's connection drops packets in bursts** (45 to 50% lost in one sample, none a few minutes later). The Cloudflare tunnel then loses its connections: requests time out, and a visitor can get a 502 page. Nothing in the code can cure that.
- **Every page was some 150 small files, all sent through that tunnel, uncompressed,** and asked for one layer of imports after another. The front page and the picker loaded every game's scene at once. The files' addresses changed at every restart, and a CDN was told to ask again each time.

What changed (`src/server/assets.ts`, `src/client/hub.ts`, `scripts/build.mjs`):

- An address carries a fingerprint of the build (`?v=`) and may be kept for good by browsers and Cloudflare. Pages themselves are still asked for every time.
- A page names all of its modules (`modulepreload`). Files are sent compressed, from memory.
- The picker fetches a game's scene when that game is on screen.
- `node scripts/warm.mjs https://play.sportle.online` after a deploy fills Cloudflare's copies, trying again when the line drops.

| Simulated line, 200 ms and 4 Mbit/s, one run each | before | after | after, second visit |
| --- | --- | --- | --- |
| Front page | 9.4 s | 1.0 s | 0.2 s |
| Game picker | 10.0 s | 1.6 s | 0.3 s |
| Kart | 2.7 s | 1.6 s | 0.4 s |
| SUNBOUND | 7.6 s | 5.1 s | 0.4 s |

Checked: type check, build, 899 unit tests, and the daily, Pickleball, restart, Bowling, Sky Glide, Kart and SUNBOUND phone browser checks. **On the live site,** from this Mac, before and after: front page 13.8 and 0.6 s, picker 14.3 and 0.6 s, Kart 3.4 and 0.9 s, SUNBOUND 10.6 and 0.6 to 0.8 s in five of six tries (one took 7.7 s). Cloudflare had its own copy of all 203 files. **Not cured:** a game in progress still talks to this Mac all the time, so a bad moment on its line still shows as lag.

## SUNBOUND: seen from behind, when that is the better view (2026-12-29)

**Built, not on the live site.** The owner asked for third person "like Elden Ring, where we can see the animations and movements in 3D", with the game choosing which view suits the moment.

- **"Best for the moment"** is the new camera setting, and the one everybody starts with. Behind the hero for walking, fighting, riding and the sled; over the shoulder with a gun held; the hero's own eyes to aim it, at a ship's gun, with a tool in hand, bent over a letter or a table, and where there is no room for a camera (`bestView`, `Elbow`, `Closely` in `src/client/sunboundbody.ts`). Y still goes round all the views, and a view chosen by hand stays. Somebody whose saved setting was the old default, first person, is moved to the new one once.
- **A whole body to look at** (`Fighter` in the same file): it faces the way it runs while the camera looks elsewhere, squares up when there is somebody to fight, runs with its heels up and leans into turns, cuts with hips, shoulders and feet in every direction, guards, flinches, rolls and falls. The blade's streak follows the drawn blade. Friends move by the same rules. A phone's katana still shows exactly where the phone points it.
- **Pictures only**: where a cut reaches, when it lands and where anybody stands are the server's, as before. Moving the katana still never turns the camera.
- **The camera** keeps out of walls, moving machines and seats, climbs over stairs, tries the other shoulder before it gives up, and pulls back from giants. Whoever stands between it and the hero is left out of the picture. The hero carries a little light, so as not to be lost in the dark. Tips move aside.
- **Checked** by pictures of all 137 stages (`scripts/dev/sunbound-third-stages.mjs`), strips of every move (`sunbound-third.mjs`), and a sweep of every place for things in front of the camera (`sunbound-camera.ts`: under 1% of the views in every place). all 895 tests, all 25 missions by scripted thumb on three levels and by stick, eight browser checks. The fullscreen check failed once while others ran beside it ("the world went on") and passed the three times it was repeated.
- **Speed**, against the live version on the same Mac, two rounds each: the same within the noise. Shore assault at 2560×1440 18.4 and 20.2 ms a picture against 26.2 and 19.4; shield wall 19.8 and 21.4 against 18.9 and 22.1. Turning with the mouse follows the hand as before (0.019 radians behind, both).
- **Not tested**: nobody has played it by hand; no real phone. A corner or a prop may still get in front of the camera somewhere.

## SUNBOUND: a landing half as long, in a cabin with its lights on (2026-12-28)

**Merged to main and live since 2026-12-28, 22:39** ([pull request 18](https://github.com/jsetza/Sportle/pull/18)). The owner: "make the ship land faster it takes way too long".

- **From the storm to the green light and the freed bar: 125 seconds before, 73 now**, for a scripted player who does everything right. The storm goes from 38 to 28, the harbour guns from 39 to 26, the touchdown from 48 to 20. The whole mission goes from 182 to 131.
- **How:** the flight's clock runs faster where nothing is asked of the player (`paceAt` in `src/shared/sunboundfleet.ts`) and eases between speeds. Ships, sounds and weather are told by that clock, so they stay together. It runs at its old speed for Forty's last words and the count of the capsules, which used to be hurried once the ship was level.
- **The cabin was almost black, and its lamps showed the wrong colour**, since the mission was first built: the lamps' strength had a minus sign and took light away. It is now red until she is down and green after, and the soldiers in it can be seen.
- **The army is in its lines when the hatch opens**; anybody still on the way is put there while the door is shut.
- **Checks**: 887 tests, all 25 missions by scripted thumb on three levels and by stick, eight browser checks, no flicker in the storm, the guns or the touchdown.
- **Not tested**: nobody has timed it by hand; no real phone.

## SUNBOUND: no grain, and every pixel of the screen (2026-12-28)

**Merged to main and live since 2026-12-28, 22:03** ([pull request 17](https://github.com/jsetza/Sportle/pull/17)). The owner found the last look "still grainy" and soft. Both were real:

- **Too few pixels.** On a 120 Hz Retina laptop, Auto chased 120 pictures a second by shrinking the picture to 1200×680, 16% of the screen. At 60 Hz it drew about 44%. Now a fast screen gets an even 60 with everything sharp, and more only when there is plain room; the picture is not made smaller than 76% a side while there is other detail to give up.
- **Grain put there on purpose.** Film grain was added and then sharpened, and every material carried noise finer than a pixel. Both are gone. Surfaces are now eight painted, repeating pictures (`src/client/sunboundskin.ts`, made by the card at the start, nothing downloaded), read at the size they are seen.
- **Seventeen versions** were drawn from the same places and compared ([table](SUNBOUND_PERFORMANCE.md#seventeen-looks-side-by-side-2026-12-28)); the last was kept. It also mends dashed joints between stones, speckle on cut corners, dark dots along edges and coloured fringes, gives the shields round edges and the far soldiers proper boots, and brings night scenes up out of the murk. The desert keeps its colours.
- **Speed**, in the thick of the wall battle on Auto while turning: 60 pictures a second, 0 late of 600, at 100% of the screen's pixels ([numbers](SUNBOUND_PERFORMANCE.md#seventeen-looks-side-by-side-2026-12-28)). Each picture is dearer for the card than before, so a weaker one will give up detail sooner.
- **Checks**: 886 tests, all 25 missions by scripted thumb on three levels and by stick, eight browser checks, no flicker found at the beach and wall, no model built late. Without a graphics card the page starts about 1.5 s later than before.
- **Not tested**: a real 120 Hz screen (its beat was imitated), Safari, Firefox, other graphics cards. No real phone.

## SUNBOUND: sharper, heavier, and spoken aloud (2026-12-28)

**Merged to main and live since 2026-12-28** ([pull request 16](https://github.com/jsetza/Sportle/pull/16)). Asked for by the owner after playing: a tower that unfolds and fires, a picture that does not look old or soft, armies that charge together, more bombing, more music, longer hints, no flicking, spoken dialogue, and better graphics and physics. **No person has played or listened to this version yet, and no real phone has been used.**

- **Stormspire unfolds.** Fourteen arms slide out, bend upright and fire. It spares its own soldiers; its shots fall on the player and our side.
- **Both armies charge at once.** Ours wait at the ramps and go when the player is out. Opponents are placed beforehand in ranks and step out of those ranks to fight. Our ships bomb the Crown's side, with more losses there.
- **The flick is gone.** The view was being pulled back from where the player looked. It no longer is.
- **The picture** is gathered over several frames at the screen's own size. Stone, armour and mud are weathered, clouds roll, and soldiers have folds, plates, fingers and boots.
- **Physics:** debris bounces, rolls and can be thrown again, gear is knocked loose, blasts push people back, and smoke moves with whoever walks through it.
- **Voices:** 265 of the 489 fixed spoken lines in both campaigns are recorded with ElevenLabs' stock voices, by `scripts/dev/sunbound-record.mjs`: the whole invasion, the occupation, and some of the later Reenacted missions. The free account's monthly credits ran out there. In Reenacted a line without a recording shows only its words; Original keeps the computer's own voices. In a browser the recordings began within 20 ms of their words. The options screen says the voices are AI-made. **The account is on the Free plan, which has no commercial licence.**
- **Music and hints:** a battle score that follows the fight; hints, lines, cards and openings stay longer.
- **Speed** at 1440p on High: 60 frames a second, no frame over 33 ms, but 0.9 to 1.1 ms dearer in the ground fights than the live version, and the slowest twentieth of the busiest one is just over the limit ([numbers](SUNBOUND_PERFORMANCE.md)).
- **Tests:** `npm run check` clean, **884 of 884**. All eight browser checks pass (synthetic phone). A scripted thumb finishes all 25 missions on Story, Warrior and Master using Walk, and on Warrior by stick alone. The view jumped 0 times in the flick check, storm included.
- **Three ways to get stuck, found by that thumb and fixed** ([issue log](SUNBOUND_ISSUES.md), 11 to 13): Tavi shut in by our own soldiers at the bridge, a last shield-bearer who never came to the customs wall, and the storm mission saying "wait" to somebody the wind was carrying away.
- **Not done:** 224 lines still to record; README.md and CLAUDE.md do not describe this yet.
- **Next:** the owner plays it, listens to the voices, and tries a real phone.

## SUNBOUND: the invasion, after its owner played it (2026-12-28)

**Merged to main and live since 2026-12-28** ([pull request 15](https://github.com/jsetza/Sportle/pull/15)). The owner played the Hundred-Ship War and named what was wrong: lag and flicks, walking and shooting through solid things, opponents moving oddly, no word on what to do, a tower that came too late and too small, plain explosions, and thin, electronic sound. **No person has played or listened to this version yet, and no real phone has been used.** Faults, causes and tests: [issue log](SUNBOUND_ISSUES.md), 5 to 9.

- **Stormspire is the landing's real objective.** It breaks out of the ground as the companies land, 5.2 times its old size, and draws its ray through soldiers, walls, grounded ships and ships in the air, on both sides of the player, while the missions go on. It walks to the harbour and goes over inland.
- **Few opponents at a time.** Only a handful fight one player, more with more players; the companies and the ships kill the rest, with losses on both sides and the edge on ours. Any Crown soldier in reach can be cut or shot.
- **Soldiers move like people.** They walk to their places, step round corners and along edges instead of stopping dead, wait instead of jostling, and never start inside a wall.
- **Solid is solid.** Shots, shells and the ray stop at the first solid thing and leave pits, glass, holes, scorched walls and flying pieces, in every mission. A check walks every stage of every mission against what is drawn; what is left is listed under "Left on purpose" in the issue log.
- **No more shaking ground.** One crack beside the harbour stairs could stop the mission from being finished. A tool now walks every place looking for ground that shakes, traps or throws somebody: 0 places in 25 missions, over 26 hours of simulated walking.
- **The storm mission had a dead end:** from the furthest mast the guide said "wait" for ever. This was in the live version. It now plans the whole way.
- **What to do right now:** a faint arrow, a word or two and the key. The first of each danger slows the world for a few seconds, once. Settings has the hints without the slowing, or neither.
- **Look and sound:** explosions light the whole field, roll, smoke, throw sparks and heavy pieces; wet ground, teal night. Explosions and guns are noise and weight, low; the score is low strings and a heartbeat that follows the danger, no drums of war. Nothing plays past full scale.
- **Smoothness**, against the live version: jolts while walking over a stalling line 29 → 0, no frame over 33 ms, and slightly quicker frames with four players though far more is on screen ([numbers](SUNBOUND_PERFORMANCE.md)). The ground fight has little to spare at 1440p on High.
- **Tests:** `npm run check` clean, **863 of 863**. A scripted thumb finishes every mission on Warrior and on Story. All eight browser checks pass (synthetic phone).
- **Known leftovers:** the great hammers, a transport's open ramp and hanging cloth can be walked through; the toll fort's gate towers can be clipped at the corner.
- **Not done:** README.md and CLAUDE.md do not describe this yet.
- **Next:** the owner plays it again, with a real phone, and listens.

## SUNBOUND: easier by phone, and the battle over Stormspire (2026-12-27)

**Merged to main and live since 2026-12-27** ([pull request 14](https://github.com/jsetza/Sportle/pull/14)). Asked for by the owner: every stage of both campaigns easier with a phone, with new buttons where needed; and a tower that looks threatening, bombs the friendly ships, and is answered. **No person has played it, nobody has heard its sounds, and no real phone was used.** Every phone in the tests is synthetic.

- **By phone:** a **Cut** button that finds the open line, **Aim** that finds the nearest target, **Walk** that goes to the next step, **Show me**, answers by button, and a **More** drawer for what is seldom needed. The view turns to the nearest enemy, a nearly right cut counts, and the sled and the creature lean toward the way through. *Help from the game* on the phone's pause page turns that off. It never guards, dodges, cuts or fires for anybody.
- **Every mission by thumb:** a scripted thumb using Walk finishes 25 of 25 missions on Story. With the stick alone on Warrior it finishes 24; in the Fleet's engine room it goes on shooting at a shielded warden, which is the script's own tactics.
- **Faults this turned up, fixed in both campaigns:** the guide steered riders into a pylon, lost its way on the drowned terraces, sent people into one arch, and said nothing about raising a guard on the gunship ride. A bystander stood in the way at the first banner.
- **The battle:** eight siege ships come back for the tower. Its beam cuts four of them in two, one in each part of the fight, always the same four (Seventy-three, Seventy-nine, Seventy-six, Eighty-eight); they burn, fall for about ten seconds and strike the ground or the harbour. It also throws burning suns, rockets from its shoulders, and flak. After each loss the ships left fire together and gun keeps of the city blow up and come down, nine in all; streets and the rim of High Orris burn. The wrecks still burn in the next mission, and the stumps stand a year later.
- **It is pictures, sound and radio only:** nothing in it can hurt a player, so every danger still has its warning. The four are taken off the count of the hundred everywhere. Saves from before have lost nobody to it.
- **Also fixed:** a blast landing beside you filled the screen with white for a second. The nearer it is now, the thinner its light.
- **Tests:** type check and build clean; **830 of 830** unit tests, 18 of them new. New sounds rendered, none silent or broken; no model built late. In a real browser, all eight checks pass: keyboard, phone (synthetic; it now also answers a question by the phone's buttons), screen, friends, slots, odd cases, The Drop (on the shore after 196 s) and the tower to High Orris (174 s, never lost), both on a keyboard by the on-screen guide.
- **Frame times** at High, 2560×1440, one M5 Mac: 0.8 ms more at the tower on the benchmark's route, no frame over 33 ms. Looking straight at all of it is dearer: 1.4 ms, and **over the 60 a second limit in the slowest twentieth of frames** ([numbers](SUNBOUND_PERFORMANCE.md)). Auto Optimize is what covers that.
- **Captures:** [the battle](screenshots/sunbound/battle.jpg).
- **Next:** a real phone. Ask whether Cut and Walk feel like help or like the game playing itself.

## SUNBOUND: Reenacted, Stormspire (2026-12-27)

**Merged to main and live since 2026-12-27** ([pull request 11](https://github.com/jsetza/Sportle/pull/11)). Asked for by the owner in a written brief, kept whole in [docs/prompts/SUNBOUND_STORMSPIRE.md](prompts/SUNBOUND_STORMSPIRE.md). **No person has played it, nobody has heard its sounds, and no real phone was used.**

- **A tower at the end of The Black Shore.** Stormspire rises behind the rail terminus with one eye for the ground and one for the ships. Reach the blue arch, break two clamps, push a sun bomb thirty metres under it on a sled, alone or two at the bar, lock it, run for the blast doors, press the trigger. Three attacks, each shown before it lands; three machines with one weak place each; cover that breaks and stays broken. The ruin stays for the rest of the campaign.
- **After going live** ([pull request 12](https://github.com/jsetza/Sportle/pull/12)): in each of the two updates one of GitHub's two SUNBOUND browser runs failed and the other passed, on the same code. The first (`slots`) was most likely the check pressing Escape twice. The second (`keys`) could not click the replay button for four minutes, and that is **not explained**: it never happened on this Mac. Looking for it found a real fault: on a slow line, a replay opened soon after leaving photo mode closed by itself about three seconds later. Fixed and live since the same day ([pull request 13](https://github.com/jsetza/Sportle/pull/13)). The check for a slow line had never held the answer back, because its address did not match; now it does.
- **It can be seen from the start** (added after going live, at the owner's word; it was hidden until the rail was won). A dark tower 166 metres over the harbour, from the flight in and from everywhere on the shore. The train comes in between its legs. When the rail is won it heaves itself up another six metres and opens its eyes.
- **Three reported faults, found and fixed** ([issue log](SUNBOUND_ISSUES.md)): soldiers sliding away as you walk at them, Tavi running between friends, buildings you could walk through.
- **The fleet rebuilt** in five outlines with working parts and their own sounds; Seven's hull and the fleet no longer cross her guns' lanes. The terminus looks lived in, residents run to a shelter, and each army has its own mark on the shoulder.
- **Found by playing it from the screen alone:** with hands on the bar and eyes to one side, forward did nothing. Forward now means along the rails. The guide's arrow went through the bomb; it goes round.
- **Saves:** closing the page in every stage of the tower, in both district orders and with both fates of Twelve, comes back to the right place. Older saves enter it before the rail; players past the rail keep their progress.
- **Tests:** type check and build clean; **812 of 812** unit tests; 126 sounds rendered, none silent or broken. In a real browser: The Drop (on the shore after 204 s) and the tower to High Orris (186 s, never lost, page fetched again half way) on a keyboard by the on-screen guide; phone (synthetic), keyboard, screen, friends, slots and odd cases.
- **Frame times** at High, 2560×1440, one M5 Mac: about half a millisecond more on the ground than before. **Four players there sit at the 60 a second limit** ([numbers](SUNBOUND_PERFORMANCE.md)).
- **Not done:** four people finishing the tower in real browsers (on the server alone, one, two, three and four scripted players all finish it, and leaving, dropping and joining late are covered). The storm in flight is still nearly plain grey.
- **Captures:** [before and after, and the tower](screenshots/sunbound/stormspire.jpg).
- **Next:** give somebody the tower without help. Ask where they thought they should stand, and what the water was telling them.

## SUNBOUND: Reenacted, The Hundred-Ship War (2026-12-27)

**Merged to main and live since 2026-12-27** ([pull request 10](https://github.com/jsetza/Sportle/pull/10)). Asked for by the owner in a written brief, kept whole in [docs/prompts/SUNBOUND_HUNDRED_SHIPS.md](prompts/SUNBOUND_HUNDRED_SHIPS.md). **No person has played it, nobody has heard its sounds, and no real phone was used.** Every phone in the tests is synthetic.

- **A new opening in three missions, one operation.** *A Hundred Going In*: the first picture is a gun sight, and you can fire at once. *The Black Shore*: two armies of a thousand; the shield line, two districts in either order, the railway. *Take the Sky Throne*: the flying capital, Marshal Valech, six cities that answer one by one, and a recording to open or seal. Original is untouched.
- **A hundred ships and two thousand soldiers are each somebody.** Every ship has a number, berth and path; every soldier a permanent number and one fate. Both armies go on fighting when Ren stands still: in a minute 740 to 1,290 people moved in every ten seconds, and each side still added up to 1,000. Whoever fights a player is lent from that roll and goes back to it.
- **What a save keeps:** Twelve's outcome, ships lost, the order of the districts, cities that have answered, everybody's fate, and the two answers. The nineteen later missions, the market, the returning ships and the four endings speak of it; the last mission is now *The Occupation*, a year on.
- **Friends:** four guns on Seven, needles held by one person at a time by name, districts taken by two pairs. The wing and roof guns sit in bubbles outside the hull; they were first inside, where a friend saw a slit of sky.
- **Map and card:** Orris has its own map over Veyra's. The campaign card says and shows the new war.
- **Tests:** type check and build clean; **774 of 774** unit tests, 343 of them SUNBOUND's. In a real browser: The Drop from a blank save on a keyboard alone (first shot at 0.0 s, on the shore after 198 s); phone, keyboard, friends and screen checks; `sunbound-reenacted-smoke.mjs slots` (campaigns alternated twice, refresh, friend, new room) and the new `odd` (reduced motion with guidance and sound off, the map, the twin gun by synthetic phone without turning the view, a lost graphics context). No model is built during play in either campaign. 69 sounds rendered, none silent or broken.
- **GitHub's SUNBOUND group failed twice on that pull request,** for two reasons, after it was merged at the owner's word. The new `odd` check read the view's direction before the mission's first picture (the check's fault, repaired). `slots` waited four minutes for the title after quitting; that was not reproduced here in 287 quits on slowed pages, and is **not explained**. The check now says what was on the screen. All other groups and the unit tests passed there.
- **The friends and slots checks time out when other checks run beside them:** two or three pages drawn without a graphics card share one thread. The live version's friends check is as slow (123 to 136 s). Run them alone.
- **Frame times** at High and 2560×1440 on one M5 Mac: 4 to 7 ms in flight, 14 to 15 in the ground battles, with little to spare. **Ultra misses 60 a second there** (18 to 19 ms). Original matches the live version ([numbers](SUNBOUND_PERFORMANCE.md), [pictures](screenshots/sunbound/original-before-after.jpg)).
- **Length:** a scripted player who reads nothing and is never lost takes 181, 497, 247, 131, 105 and 256 seconds for the six new missions, about 24 minutes. People will be slower; nobody knows by how much.
- **Not done:** the brief's test with someone who has never seen it; memory during a single long battle (only across mission changes). Fog is drawn by distance, height and shafts of light, not as separate volumes. Surface relief is computed, not stored in normal maps; skin light uses an estimate. The storm's rags of cloud are faint. The other games' browser checks were not run; none of their files changed.
- **Captures:** [the war](screenshots/sunbound/reenacted.jpg).
- **Next:** give somebody the first seven minutes without help and ask what they took, what it cost, and who asked them to come.

## SUNBOUND: Reenacted, a second campaign (2026-12-26)

**Merged to main and live since 2026-12-26** ([pull request 9](https://github.com/jsetza/Sportle/pull/9)). **Its three missions before the fall are replaced on the `sunbound-hundred-ships` branch** (the entry above); its later ones stay, the last with a new story. Asked for by the owner in a written script and shot list, kept whole in [docs/prompts/SUNBOUND_REENACTED.md](prompts/SUNBOUND_REENACTED.md). **No person has played it, nobody has heard its sounds, and no real phone was used.** Every phone in the tests is synthetic.

- **Two campaigns at Start,** side by side, each with its own Continue, war map, choices, checkpoints and times. Original is as it was, with the same save. Reenacted has 25 missions: three before the fall, the nineteen with callbacks, three after the throne. Settings, keys and calibration are shared.
- **Seven Above Us:** aboard the Pale Heron. Pull the brake that saves a clinic, balance the tow, cut the fouled fork free, land beside the city of Orris. **Everybody Downstairs:** three neighbourhoods prove with bells that they are lived in. **In My Name:** a drowned archive, and orders recorded in Ren's voice; seal the originals or send them. The descent into From the Ashes is rewritten: an early press on the lever now stops at the lever, and does not decide it.
- **After the Throne:** a market that sells tomorrow's water, seven ships that answer to a dead voice, and the last landing, which ends in four ways.
- **The old missions remember it** in small things, and only what the save really holds. A choice never made has no line.
- **Pictures:** water that reflects the real scene and throws light on the walls, sheets of cloud with ships ploughing through them, the planet from outside, breath on glass, cloud shadow on the ground, dust that thins where it meets the floor, light in skin. Performance and Low keep the reflected city, more cheaply, and drop the rest.
- **Tests:** type check, build and **758 of 758** unit tests, with main's new looks merged in. New suites: `sunbound-slots` (8), `sunbound-orris` (20), `sunbound-after` (9). The phone, keyboard, friends and screen browser checks pass; friends timed out loading a page once with everything else running and passed alone. New: `scripts/sunbound-reenacted-smoke.mjs`. Its `slots` part switches between the campaigns twice, refreshes, joins a friend and opens a new room; its `play` part plays from an empty slot past the first fight with nothing but keys, at real pace: 14 seconds from the lift appearing to the first control, 3 minutes to the end of the fight. No model is built during play in either campaign.
- **Frame times:** 4.3 to 9.9 ms in the middle and 10.8 at the 99th percentile in the eight new places, at High and 2560×1440 on one M5 Mac; the longest gap at 60 Hz was 21 ms. The old missions are within the measurement's own spread ([numbers](SUNBOUND_PERFORMANCE.md)).
- **Shorter than the script asked:** a scripted player who reads nothing, looks at nothing and is never lost takes 92, 197, 142, 125, 105 and 201 seconds for the six new missions, about 14 minutes in all, where the script aimed for about an hour. People will be slower; nobody knows by how much.
- **Not done:** the brief's test with someone who has never seen it. Fog is drawn by distance and by shafts of light on High and Ultra, not as separate volumes at each vent. Skin light uses an estimate, not a thickness map. Surface relief is computed, not stored in normal maps. Memory was not measured. The other games' browser checks were not run; none of their code changed.
- **Next:** give somebody the first seven minutes without help and ask what they saved, whose voice they heard and where they are going.

## Every other game: the richer look (2026-12-26)

**In the `kart-look` pull request; the owner asked for it to go live on 2026-12-26.** Asked for by the owner after Kart and SUNBOUND. Judged from pictures of the same moments before and after, on one Mac in Chrome. **No real phone, no other computer, and nobody has played these by hand.** Rules, scoring and controls are unchanged.

- **Pickleball, Bowling, Boxing, Golf, Home Run Derby, Poker, Slice, Pulse** now draw with `surfaces.ts`: grass, clay, felt, canvas, oiled lane boards, brick, rock and leaves; skies with clouds, hills or stars; a lower sun; glossy figures; soft shade under them. Moods are in `src/client/looks.ts`, which also picks surfaces for map scenery from its shape and colour (`guessing()` in `scene.ts`). Slice's light used to come from below; the richer look has it right.
- **Fishing, Rowing, Air Hockey** keep their own sky, water and particles and borrow the surfaces for banks, trees, rocks, docks and figures (`join()` in `scene.ts`). Hockey's first-person view has a dim room round the table.
- **Sky Aces and Bomber** share a land shader: fields, hedges, crop rows and woods on flat country, grit up close, drifting cloud shade.
- **Sky Glide** was already at this level and is unchanged.
- **Menus** have soft shade behind them; small grey text was lost against bright skies.
- **Cost, ms to draw a frame** (1280×720 at 1.5×, one scene each, before → after): High 1.1–4.5 → 1.9–7.3 (heaviest: Pickleball's New York rooftop, 4.5 → 7.3); Medium 0.7–2.7 → 1.3–4.8; Low 0.3–1.6 → 0.6–2.9. All game pages held 60 frames a second on this Mac.
- **Slow machines:** when Auto is on Low and still slow, standing surfaces go back to the old plain shader (Low 0.4–1.7 ms). With no working graphics card, games keep the plain look from the start: with the richer one, three browser checks timed out there even when run alone.
- **Checks:** type check, build, 646 unit tests, all four flicker checks (same report as before), `renderer-same.mjs` identical, every browser check. Those checks draw on the processor, so they cover the plain look; only `kart-smoke.mjs` asks for the richer one. The richer look of the rest was checked with `scripts/dev/look-shots.mjs` and by opening each page on the graphics card.
- **Not done:** Fishing and Rowing changed least; Boxing's crowd is still simple shapes.

## Kart: a richer look, and a surface module other games can use (2026-12-26)

**In the same `kart-look` pull request.** Asked for by the owner: the techniques of [GRAPHICS_NOTES.md](GRAPHICS_NOTES.md) in the other games after SUNBOUND. Kart is the first. Judged from pictures of the same bot-race moments before and after, on one Mac in Chrome. **No real phone, no other computer, and nobody has driven it by hand.** Driving, items and rules are unchanged.

- **Surfaces** (`src/client/surfaces.ts`): every track has its own road (rubbered court, damp neon street, sandy planks, scratched ice, stony dirt, cracked slabs, glass) with bumps that fade with distance; Low has the colours without the bumps. Grass, sand, rock, bark, leaves, walls, water, tyres, paint and metal too.
- **Light** (`src/client/kartlook.ts`): a low sun, sky, clouds, skyline and haze for each track; shade under karts; flames that light the road. Sun shadows now follow each player's view; before, they only fell near the middle of the map.
- **Shapes:** round pipes, tyres with treads and spokes, uneven trees and rocks. Kerbs, edge lines and fences bend with the road. On Frost Pass and Canyon the ground under raised road used to stick up through it on slopes; it now follows the road.
- **Camera** drops back further during a boost.
- **Shared file:** `renderer.ts` gained optional hooks. `renderer-same.mjs` finds the picture pixel for pixel the same for games without hooks.
- **Cost, ms to draw a frame** (1280×720 at 1.5×, range over the eight tracks, before → after): High, one view 1.6–2.7 → 3.1–4.3; High, four views 1.8–3.9 → 3.8–5.9; Medium, one view 1.0–1.6 → 2.1–2.7; Medium, four views 1.3–3.1 → 2.8–4.8; Low, one view 0.6–1.0 → 1.1–1.5; Low, four views 1.0–2.4 → 1.7–2.9. So about 1.2 to 2.5 times as long. This Mac stays at 60 frames a second; a weak graphics card is untested. First picture about 50 ms later.
- **Tests:** type check, build, 646 of 646 unit tests, the flicker check, and every game's browser check pass. Pickleball (twice), Bowling and SUNBOUND friends first failed while several checks ran at once, and passed when run again.
- **Not done:** the glass ramp's side walls are still stepped; item boxes are still plain cubes.
- **Next:** see it on a weaker computer; then the next game.

## SUNBOUND: The empty cup, a campaign revision (2026-12-26)

**Merged to main and live since 2026-12-26** ([pull request 7](https://github.com/jsetza/Sportle/pull/7)). Asked for by the owner in a written brief, kept whole in [docs/prompts/SUNBOUND_EMPTY_CUP.md](prompts/SUNBOUND_EMPTY_CUP.md). Compared with `7eb95b7`, the version that is live. **No person has played it, no real phone was used and nobody has heard the sounds.**

- **A crystal shows the next step** in all 100 stages, lessons and practice included: a mark in the world, one line of words, the count, and why it is waiting when it is. Guided, Subtle (short reminders, clues before answers) or Off, and a key that asks for it now. Off the screen it goes to the edge. It never points through a wall on foot, never at either answer to a question, and only reads the game (`src/server/sunboundguide.ts`).
- **Every mission opens on three pictures:** something small and human, then the land, then Ren's own view of the first thing to do. The world is held still while they run, any deliberate step or cut ends them, and what follows is the same whether they were watched or skipped. With reduced motion they are still pictures.
- **People live there.** Each place has neighbours at work, a street or village behind them and something they keep; most change with what was done. They cannot be hit, targeted or escorted. What can be walked into is solid.
- **What people say** depends on what the run remembers (`src/shared/sunboundscript.ts`): earlier answers, missions done, echoes read. What was never played has a neutral line or none. Every new line has time to be read.
- **Four final images** at dawn, one for each pair of last answers. The player can look round and walk; if they don't, Ren takes a few steps alone. Only The New Sun takes the view, for its last five seconds.
- **War map:** Mirrors is marked optional, and what each mission follows is always shown.
- **Saves:** same version, same keys, same limit. Nothing new is stored. Mission and stage names are unchanged.
- **Tests:** type check, build and 717 of 717 unit tests pass. New: `sunbound-guide` (33), `sunbound-lives` (26), `sunbound-script` (5), `sunbound-dawn` (5) and `sunbound-campaign` (2), which plays the whole campaign in order from an empty save, once with every first answer and once with every second and without Mirrors, and reaches all four endings. It uses the Story setting and tries again when it falls. The phone, keyboard, friends and screen browser checks pass; friends and screen timed out once with six other jobs running and passed on their own. No model is built during play.
- **Frame times** did not move: at most 0.4 ms more at High ([numbers](SUNBOUND_PERFORMANCE.md)).
- **Also fixed:** the phone's page held sideways had its last row of buttons off the screen, and on a 320-pixel phone six buttons had become too narrow.
- **Not done:** the brief's test with first-time players can only be done by people. The other games' browser checks were not run; none of their code or the shared renderer changed. Pictures were judged from stills, not from watching the scenes move.
- **Next:** three to five new players without help, with the crystal on Guided and then Subtle: where do they stop, and do they notice the cup?

## SUNBOUND: a richer look and a new Sahrakai (2026-12-25)

**Merged to main and live since 2026-12-26** ([pull request 6](https://github.com/jsetza/Sportle/pull/6)). Asked for by the owner: the techniques of the graphics notes, and the sandworm rebuilt after a picture. Compared by eye at fixed cameras, before and after, on one Mac in Chrome. **No real phone, no other computer, and nobody has played it by hand.**

- **Surfaces:** bumps from the same pattern as the seams on stone, rock, hull, wood, shell and cloth; rust, bare steel, lacquer and dust shine differently. Every model carries baked shade in its corners and at its foot; people near the camera have a soft patch under them.
- **Light:** cloth glows with a sun behind it, banners have torn edges, haze thickens toward the suns, the hottest fire is white at the middle. Faint shafts of light in the wreck, the cistern, the foundry and the throne room, on High and Ultra only. Patterns of light under the drowned city's water.
- **The Sahrakai** is round, ringed and half buried, with one great mouth that opens and closes and black-glass blades spiralling into a glowing throat. The mouth is deliberately not the one in the picture, which is a fan model of a creature from another work. Rings ripple, sand pours off its back, its head rears when seen from outside. Riders, friends and anchors stand on the new back; the server and the picture share its shape.
- **Not done:** the creature leaves rocks whole; there is no soft screen-space shadow on High (it cost too much); movement was judged from short runs of consecutive pictures, not by watching it; computers without a real graphics card draw about a tenth slower.
- **Frame times** at every look: [SUNBOUND_PERFORMANCE.md](SUNBOUND_PERFORMANCE.md).
- **Tests:** type check, build and 646 of 646 unit tests; the phone, keyboard, friends and screen browser checks pass; no model is built during play. The friends check failed several times on the way. Two things in it were changed: 60 s instead of 30 for its third page (see the report), and it now ignores the WebSocket error of its made-up address, which was a race before this work too.
- **Shared files:** none touched (`renderer.ts` is as it was), so the other games draw as before; their browser checks were not run.
- **Next:** see it on other computers and on a real phone's display, above all Low and Medium on weak graphics.

## SUNBOUND: performance, fullscreen, settings (2026-12-22)

**Merged to main on 2026-12-26 (UTC).** Measured before and after on one Mac with scripted players: [SUNBOUND_PERFORMANCE.md](SUNBOUND_PERFORMANCE.md). No real phone, no other computer, no high-refresh screen, only Chrome.

- **Drawing** takes about 40% less time for the same picture. Models are built in a worker behind a loading screen with true progress; none is built during play.
- **Movement** is even: snapshots carry the world's own moment. Your own steps show at once (`sunboundstep.ts`); the server still decides where you are.
- **Phone:** input goes over a WebSocket (`wire.ts`, HTTP when it can't be had), poses go straight on to the display, and the newest replaces older ones still waiting.
- **Network:** displays are sent only what changed, about a seventh of the traffic alone and a third with four players.
- **Fullscreen** (F, buttons, or at Play and Resume), with a window-filling fallback. F used to use a discipline: that is now T, and 5 changes it. Keys a player had changed stay as they were.
- **Settings:** five looks, fifteen single parts, Auto Optimize (on by default), Performance Mode, frame limit, brightness, gamma, camera comfort, blade settings from either screen, Immersive, Restore defaults. **F3** shows measured figures only.
- **Partly done:** smooth edges are one kind (FXAA); vibration strength is pulse length, and iPhones have none; changing the look by hand can cost two or three frames; a sandstorm's or a boss's lights are not limited separately from the look.
- **Tests:** type check, build and 646 of 646 unit tests pass, and so does every browser check on this Mac. Sky Aces' failed once with several others running at the same time and passed when run again. New: `tests/sunbound-speed.test.ts`, `scripts/sunbound-screen-smoke.mjs`.
- **Next:** the "Still to test by hand" list in the report.

## SUNBOUND: the whole campaign, and the gameplay overhaul (2026-12-22)

**Merged to main and live.** Asked for by the owner: at least ten more missions, and a long list of changes to combat, movement, sand, multiplayer and cameras. **Tested only with synthetic sensors, scripted players and real browser pages on one Mac.** Nobody has played the new missions by hand, no phone has been tried, nobody has heard a sound, and no two computers have shared a world.

**Twelve new missions** (the campaign now has nineteen, and an end): Into the Black Storm, Beneath the Sleeping City, The Iron Caravan, The Siege of Veyra, The First Fleet, The Furnace King, A Kingdom Beneath Water, The Garden of Forgotten Names, A Thousand Blades, The Broken Moon, The Golden Descent, The Last Sovereign. Each has one idea of its own, a place built for it, checkpoints, its own light, air and sounds. New bosses, five more decisions, four endings, two skills, three blades. A scripted player finishes every one alone, and scripted parties of two and four finish them too. Every stage was pictured and looked at.

**The overhaul, finished:**
- Dodges go where they are pushed (sides, back, forward), cost breath, say so when refused, and reward the last moment. Attacks show which answer they need.
- Bosses grow with the number of players, share their attention, and have blows meant for a crowd.
- What is drawn is solid, and nothing invisible is. Riders stand on the creature. Path-finding goes round walls.
- Footprints, grooves, ruts and furrows in the sand; steps, breath, landings and slopes felt in the view, each with its own comfort setting.
- Katana follow-through, trails and impact by weight of the blow; quick draw, sheathing, poses, bosses that kneel and are finished along the line of the cut.
- First person, shoulder, follow and wide cameras, also while riding; watching a friend when down; photo mode; a twenty-second replay with clips.

**Only partly done, or not at all:** cover that breaks (only wards and marked ground); the creature crushing rocks or diving deep; collisions between aircraft; cloth other than cloaks; finishers done by two players together; blur in photo mode is an average of several pictures; clips have no sound.

- **Found and fixed on the way:** the rocks beside the last dive could be walked through; enemies knocked off a height lived on out of reach and stalled a stage; words of a question sat on top of speech; Escape pressed just as photo mode closed was lost (GitHub's keyboard check found this at `4258400`; the check now holds the server's answer back so that moment is always tried).
- **Tests:** type check and build clean; 630 unit tests pass (199 of them SUNBOUND's). The phone, keyboard and party browser checks pass on this Mac. The other games' browser checks were not run again: none of their code changed. GitHub's own run of this commit had not been seen when this was written.
- **Frame times:** headless Chrome on this Mac (Apple M5), High, 2560×1440, vsync off, median ms: patrol fight 9.7, duel 7.2, black storm 7.0, siege yard 8.2, foundry 7.1, drowned city 6.0, garden 8.3, arena 7.0, throne 7.1. The slowest 1% of frames in the new places stayed under 10.2. No other computer has been measured.
- **Next:** real phones and real people (docs/DEVICE_TESTS.md), above all how the new missions feel in the hand.

## SUNBOUND: guns, new keyboard and mouse controls, The Field of Mirrors (2026-12-22)

**On the `sunbound` branch, in an open pull request, not merged, not live.** Asked for by the owner: friendlier keyboard and mouse, and more of a desert war with guns for the missions. The guns, gear and mission are this game's own designs; nothing is named after or modelled on an existing work. **Tested only with synthetic sensors, scripted players and real browser pages on one Mac.** No real phone has pointed a gun, no person has played the new mission, and nobody has heard its sounds. The test browser never hands the mouse over, so playing with the mouse taken by the game has only been checked against a stand-in.

- **Keyboard and mouse.** A click cuts by itself, along the way the mouse was going; it used to need a drag. Right click guards or aims. Every action can be moved to other keys, buttons or the wheel. The game says which click takes the mouse, answers questions by arrow keys and Enter, shuts the map by mouse, shows each tip once with the player's own keys, and plays without a mouse at all.
- **Guns and gear.** Sandglass, Long Noon, Sinkstone, Mirage and a flask, each earned by a mission and used in the others (src/shared/sunboundarms.ts holds every number). Shots are judged on the server at 120 Hz by the picture the player was looking at, at most 0.35 s back.
- **Phone.** Weapon, Aim, Fire, Throw, Drink and Refill, shown only when owned. Pointing never turns the camera. Ten screen sizes were pictured; every button fits and is at least 44 px.
- **The Field of Mirrors**, the seventh mission: snipe from a ridge, cross a field from shade to shade, turn the tower's mirrors on it, break its eye. A scripted player finishes it with the sword alone, with guns, one-handed, and with friends. It opens after The Governor's Shadow and shuts nothing for a save from before it.
- **An older bug, also in the version that is live today:** when the phone's screen locked in a fight, the game did not wait for it. A locking phone says goodbye, and the server took that to mean nobody was missing; only a phone that went silent was waited for. Now both pause the world at once. The old unit test had stepped around it by setting the clock itself.
- **Found by drawing in software, as GitHub does, where the picture runs up to a second late:** pressing 2 and then clicking could cut instead of fire, because the page trusted its own memory of the key for only 0.45 s. The server now returns the number of the last message it used (`seq` in the snapshot) and the page counts on what it asked for until then. A weapon key pressed in the middle of a cut used to be dropped; it now waits for the cut to end.
- **Other bugs found by testing and fixed:** an answer to a question was never taken if the player tapped faster than every 0.4 s; "Click to take the mouse" stayed up for good in a browser that refuses; after giving an action a mouse button, clicks were ignored for 0.7 s; the ridge's quiet advice went on after the alarm; the heat of the light was painted over the life bar, and words were hard to read on bright sand.
- **The game could pause by itself:** a second click before the browser had answered the first one's request for the mouse was taken for Escape, because Chromium reports a change when it is asked twice. Only a mouse the game really had can be lost now, and it is asked for once at a time. The keyboard check found this, drawn in software.
- **Tests:** at `b38e748` GitHub ran `npm run check` twice and passed 582 of 582 both times. One of the two runs passed every browser group, including all three SUNBOUND checks (phone, keyboard, friends) drawn in software. The other failed in two checks' own timing, not in a game: SUNBOUND's phone half asked about a cut after the server had already dropped the event, and Fishing's made-up angler struck in the very instant of the bite while its phone's clock, measured once, ran a little behind. Both checks are corrected and no game code changed for it. Drawn in software on this Mac afterwards, SUNBOUND's phone and keyboard halves pass, and the angler lands its fish with a clock 150 ms late. The keyboard check also changes a key, fires, answers a question and stands in the light; the phone one points, fires, throws and cuts the sword back.
- **Frame times.** The Mac was busy with other programs, so these are only good for comparing. The code before and after this work took turns on the same scenes, High, 2560×1440, median frame interval in ms, before → after: patrol fight 15.7–17.0 → 16.6, temple fight 13.7–13.8 → 13.2, banner battle 14.7–14.9 → 14.8, tollhouse 13.9–14.0 → 14.7, ride to the line 14.4–14.5 → 15.3: no difference beyond the noise. New scenes in the same run: in the light 16.3, under the eye 13.9.
- **Next:** the gun rows in docs/DEVICE_TESTS.md, then the stages in docs/prompts/SUNBOUND.md.

## SUNBOUND, second pass: missions, stealth, conquest, comfort (2026-12-22)

**On the `sunbound` branch, not merged and not live.** Tested only with synthetic sensors, keyboard and a scripted player. No real phone, no human playthrough, nobody new watched, no sound heard by anyone. The owner linked three Reddit discussions; Reddit refuses this machine's tools, so only the owner's own summary of them was used.

- **New to play:** seven lessons; A Blade Without a Master; The Governor's Shadow; The Three Banners. Six missions now, two new three-phase bosses, wardens with shields, marksmen, allies who can be lifted when they fall, three choices sworn with the blade.
- **Progress:** war map with eight regions, faction standing, six skills, three blades. The server cuts a save down to what was earned.
- **Phone:** round trip and readings a second shown on display and phone, slow and lost states named, a Sheathe button, plain words about smoothing and drift.
- **Comfort:** three difficulties, screen shake 0–100 %, flashes full, reduced or off, a view that widens with enemies near, shoulder camera that shortens its arm at walls, posts and dunes, arrows for blows from outside the picture.
- **Feel:** hit-stop, recoil, sparks, sound and shake scale with the damage done; foes are thrown the way the blade went; other people's fights never shake the screen.
- **Skill against flailing** (scripted, six tries each, five fights): a player who answers tells won every fight on every difficulty. One who only swings, as fast as the game allows, still wins on Story; on Warrior it lost all six at the shield banner and against Orune, and three of six against Harrow Veil; on Master it won one or two of six against each boss. It still beats the first patrol, and Nahl Sefane on Warrior five times in six, with little health left. Skilled foes now turn aside four cuts in a row without a breath (five on Story). A script aims perfectly, so real players need watching.
- **Found by testing and fixed:** swinging without pause beat Nahl Sefane every time; the Dray checkpoint stood in lamplight and was spotted within four seconds of standing still; the lookout watched the only ramp nearly all the time; an unseen cut from behind left Dray alive although the goal promised one cut.
- **Tests:** `npm run check` 493 of 493. SUNBOUND has 62 of those: a scripted player finishes all six missions and the lessons, and another reaches and fells Dray without the alarm. Both halves of the browser smoke pass, now with the link status, a choice sworn by phone cuts, the war map, comfort settings and lessons.
- **Frame times**, same method and Mac as below (p50 / p95 / p99 ms): tollhouse at night 8.1 / 8.7 / 9.0 High and 1.6 / 3.1 / 3.2 Low; banner battle 8.2 / 8.6 / 8.7 High, 4.5 / 4.8 / 4.9 Medium, 1.6 / 2.8 / 3.0 Low; ride to the line 7.1 / 8.8 / 9.6 High. The older scenes are no slower than before.
- **Other games:** nine of the ten other browser suites passed in one batch. Bowling/Kart timed out loading a page while the Mac was overloaded (load average 30) and passed when run alone.
- **Next:** the stages in docs/prompts/SUNBOUND.md, starting with real phones and new players (docs/DEVICE_TESTS.md).

## SUNBOUND — The Shattered Dominion: the sixteenth game (2026-12-21)

**Tested only with synthetic sensors, keyboard and a scripted player.** Nobody has held a real phone as the katana, played a mission by hand, or listened to the sound. Merged to `main` and live on play.sportle.online since 2026-12-22, where a simulated phone paired and cut in the training ground.

Built from docs/prompts/SUNBOUND.md (the owner's brief, the design and the milestone table).

- **Playable:** milestones 1–5 and the Drift Sled half of 6: motion katana and training ground; the desert; combat and the whole of From the Ashes; the Sahrakai; The Back of a God; The Moving Horizon.
- **Not built:** Skyrake, conquest, Solar Wraith, rulers, fifteen further missions.
- Pages `/sunbound` and `/sunbound/phone`; hub card after River Rowing with a live backdrop, in the tour.
- Server (120 Hz, 60 Hz snapshots to this display): input checks and rate limit, swept blade against bodies, directional guards, parry, focus, three disciplines, six enemy kinds and a two-phase boss, checkpoints, saves validated piece by piece, pause when the katana drops out.
- Rendering is its own set of passes through renderer.ts hooks: terrain rings whose heights come from the same function as the server's, two suns with four shadow maps, depth-only first pass, haze, blown sand, dynamic resolution on Automatic.
- Tests: tests/sunbound.test.ts (34, including a scripted player finishing every built mission) and tests/sunbound-blade.test.ts (16). scripts/sunbound-smoke.mjs (`npm run test:sunbound`, in `test:browser` and the CI matrix) in two halves, phone and keys.
- Found by the smoke and fixed: a brisk wind-up counted as a cut the wrong way; the phone's Resume could be ignored if tapped quickly.
- Frame times (scripts/dev/sunbound-frames.mjs, headless Chrome, Apple M5 through ANGLE Metal, 1280×720 page at 2×, vsync off, a keyboard player attacking throughout the fights), median / 95th / 99th percentile frame interval in ms:

  | Scene | Quality | p50 | p95 | p99 |
  | --- | --- | --- | --- | --- |
  | Patrol fight (3 enemies) | High, 2560×1440 | 8.80 | 10.00 | 10.40 |
  | Temple fight (7 enemies) | High, 2560×1440 | 7.50 | 8.00 | 9.00 |
  | Temple fight (7 enemies) | Medium, 1600×904 | 4.00 | 4.30 | 4.50 |
  | Temple fight (7 enemies) | Low, 1280×720 | 1.60 | 2.70 | 3.00 |
  | Duel | High, 2560×1440 | 7.40 | 8.00 | 8.80 |
  | Drift sled | High, 2560×1440 | 6.90 | 8.30 | 9.30 |
  | Creature in the storm | High, 2560×1440 | 7.40 | 8.60 | 8.90 |
  | City | High, 2560×1440 | 8.70 | 9.90 | 10.90 |

  Only this Mac was measured. Slower computers and TV browsers are unknown.
- The ten other browser suites pass with this change. Two page loads timed out when three suites ran at once (load average 27); run alone they pass.
- For whoever deploys: the live service serves `dist/` in the main checkout, so `npm run build` or `npm run check` there changes the live site at once. This work was built in a separate worktree for that reason.
- Terrain drawn by the graphics card against the server's height function: at most 0.2 mm apart at 1,600 points.

## Sportle River Rowing: the fifteenth game (2026-12-19)

**Tested only with synthetic sensors**: unit tests, server simulations and headless Chrome pages that fire made-up orientation and gyroscope events. Not tried on a real phone or a TV yet. Merged to `main` and live on play.sportle.online since 2026-12-22.

- Built from `docs/prompts/SPORTLE_ROWING.md` (owner request: a river rowing game played with the phone as the paddle). Original rivers, boats, characters, art and sounds; generated music only.
- Pages `/rowing` (TV) and `/rowing/phone`; hub card **River Rowing** after Air Hockey (original SVG, a live preview of the next river on each pick, in the tour order).
- Shared (src/shared/rowing.ts): five river courses plus the Stroke Lab loop, gates, buoys, rocks, drops, current; Kayak and Canoe; six modes; stroke → thrust and yaw model, back-paddle, rudder; bot levels; StrokeReader (orientation + gyroscope, level / learn-left / learn-right calibration, swipe strokes for touch). No acceleration is integrated.
- Server (src/server/rowing.ts, 120 Hz, 30 Hz snapshots): validates sequence, timestamps, rudder range and stroke ids (each counted once, at most one per 0.2 s, rate-limited); gates, penalties, collisions, drops, countdown with a good-start bonus, finish order, distance ranking when the host ends a race, bots, autopilot for away phones, pause/resume, rematch on a new river, keyboard paddler for TV-only play.
- TV (src/client/rowscene.ts + rowgfx.ts): baked terrain per river and biome (meadow, forest, gorge, night, glacier, lagoon), shader water with flow, bank foam, wakes, reflections, mist at drops; lofted kayak/canoe hulls with animated paddlers; chase, first-person and drone cameras; split screen for 2–4 local boats; minimap, standings, name tags, time-trial ghost, sound and river ambience.
- Phone (src/client/rowing.ts): paddle grip guide, motion permission, hold-level and two-stroke calibration saved on the phone, touch pads fallback, rhythm meter, Re-level, vibration where supported, reconnect.
- Tests: tests/rowing.test.ts (17). Browser smoke scripts/rowing-smoke.mjs (`npm run test:rowing`, in `test:browser` and the CI matrix): hub card → TV; two phones pair and calibrate; left strokes move the boat and turn it right; a backgrounded phone's boat is paddled through a gate by the autopilot; pause stops the clock; a phone reload rejoins with its saved calibration and strokes again; the host ends the race; results; rematch on the next river; no page errors from the Rowing pages. (The hub's existing wordmark logs CSP inline-style errors; that predates this game and is filtered in this smoke only.)
- Frame times (scripts/dev/rowing-frames.mjs, headless Chrome on this Mac's GPU via ANGLE Metal, Apple M5, 1280×720 at 2× = 2560×1440, vsync off, a keyboard paddler racing five bots), median / 95th-percentile frame interval:

  | River | High | Low |
  | --- | --- | --- |
  | Willow Bend | 6.4 / 8.0 ms (161 fps) | 2.4 / 3.2 ms (389 fps) |
  | Foxglove Gorge | 5.7 / 7.2 ms (169 fps) | 2.6 / 3.4 ms (370 fps) |
  | Cedar Falls Run | 6.5 / 7.8 ms (158 fps) | 2.6 / 3.6 ms (360 fps) |
  | Lantern Creek | 6.1 / 7.5 ms (164 fps) | 2.7 / 3.7 ms (352 fps) |
  | Glacier Chute | 6.2 / 7.7 ms (163 fps) | 2.7 / 3.7 ms (351 fps) |
  | Willow, split ×2, Auto | 6.5 / 7.8 ms (154 fps) | |

  A fast laptop GPU, not a TV browser; TV-class hardware is unmeasured.
- Screenshots checked by eye: every river in chase, first person and drone, the lab, lobby, split screen, results, phone setup and phone pads.
- Not done / limits: no real-device test of the stroke thresholds, calibration, left/right reading on iPhone Safari vs Android Chrome, or haptics; latency not measured on Wi-Fi or cellular; online race uses the existing household rooms (no public matchmaking); personal bests and ghosts live in the browser, not in accounts.

## Sportle Slice: the thirteenth game (2026-12-14)

**Tested only with synthetic sensors**: unit tests, server simulations, and headless Chrome pages that fire made-up orientation/motion events and render with software WebGL. Not tried on a real phone, a real GPU or a TV yet. On branch `sportle-slice`, not merged.

- Pages `/slice` (TV) and `/slice/phone`; hub card **Slice** after Fishing (original SVG art; a live self-playing preview built only after you settle on the card; in the tour order).
- Phone: grip-safety notice, motion permission, hold-to-aim calibration, optional reach learning, sensitivity, left/right hand, Recenter, touch fallback, mini view, vibration on Android, Locker. SliceReader (src/shared/slice.ts) maps yaw/pitch through the reach; rotation speed (gyroscope, via MotionFilter + SwingCapture) sets intensity. No acceleration is integrated.
- Server (src/server/slice.ts, 120 Hz): validates sequence numbers, timestamps (stale/future), point count, coordinate range and cursor speed; maps phone time to sim time (slow motion included); sweeps each trail segment against each object's analytic path; decides cores by the blade line's distance from the centre. Combos, resonance, chains, apex/streak/accuracy bonuses, hazards, overcharge (mirrored trail), gravity currents, survival shields, co-op target, ranking, stats/badges/cosmetics per account (guests in the browser). Disconnected phones read as away after 4 s; a round with nobody connected pauses and resumes on reconnect; rejoining keeps seat and score.
- Multiplayer: 1–4 phones plus an optional TV mouse player, shared arena or one identical seeded arena per player (side by side / 2×2), household displays through the existing rooms.
- Daily Sportle: four Slice templates (75 slices in 60 s, 6 in one slice, 1,500 without a hazard, 20 cores) from 2027-01-03, the start of a fresh twelve-day cycle after Pulse; earlier days unchanged (template count 51).
- Tests: tests/slice.test.ts (27: calibration and reach, stationary phone, compass jump, edge drag, horizontal/vertical/diagonal slices, fast swept hits, splitting, combos, resonance, chains, hazards, Moonmelon glance, overcharge, input validation, slow-motion clock, seeded multiplayer sync, modes/rematch/co-op, a full auto round, progression, plane slicing keeps volume, particle cap under heavy load, rooms join/rejoin, disconnect pause). tests/daily.test.ts updated. `npm run check`: 384 tests pass.
- Browser smoke (scripts/slice-smoke.mjs, in `npm run test:browser`): hub card → TV; a motion phone (synthetic gyroscope/orientation) aims, learns its reach and slices; a touch phone slices; still phone holds the cursor; lobby practice; pause/resume from a phone; reload + rejoin keeps seat and score; results and rematch; no page errors.
- Screenshots: docs/screenshots/slice/ (four labs, side-by-side two and four, shared three, results, TV setup/lobby/play/results, phone join/aim/reach/pad/results).
- Not done / limits: no real-device test of pointing feel, reach defaults (18–22° yaw, 14–15° pitch), slash thresholds or haptics; latency not measured on Wi-Fi/cellular; iPhone Safari gives no web vibration.

## Sportle Bomber Missions: the tenth game (2026-12-10)

Built from `docs/prompts/SPORTLE_BOMBER.md`. **Tested only with synthetic sensors**: unit tests, server simulations, and headless Chrome pages that fire made-up orientation events and render with software WebGL (SwiftShader). Not tried on a real phone, a real GPU or a TV yet. Nothing committed.

- 12 missions in four chapters (1918, 1942, 1943–44, 1944–1950s), Instant Action, stars, checkpoints, medals, unlocks; progress per account, else in the browser. Fictional sides with original emblems, military targets only, crews always parachute out.
- Server (src/server/bomber.ts) on the 120 Hz loop; wired additively into rooms.ts (createBomberRoom, joinBomber, input checks) and index.ts (/api/bomber/*, `/bomber`, `/bomber/phone`). A test-only planner (`POST /api/bomber/demo`, only when SPORTLE_TEST=1) flies missions for the smoke test and screenshots.
- Pilot phone (YokeReader setup, throttle, bay, drop tap/hold, sight, era special, flares, extinguisher, escort call), gunner phone (upright pointing → turret, FIRE, scope), navigator phone (map marks). Touch fallback and TV keyboard.
- Hub card **Bomber Missions** after Sky Aces with original SVG art and a flying preview.
- Shared code changed additively: jetgfx.ts (custom-world terrain via `setWorld`, sepia/grain uniforms; Sky Aces unchanged, its smoke passes), aircraft.ts (heavy-craft cruise floor). renderer.ts not changed.
- Tests: tests/bomber.test.ts (30 tests: bombsight vs impact, torpedo/skip/dive windows, engines, fire, fuel/RTB, flak, triggers, every mission winnable by the planner, unlocks, progress per account, Instant Action, turret, AI gunner, late joiners, drop/rejoin).
- Browser smoke (scripts/bomber-smoke.mjs, in `npm run test:browser`): hub → Bomber; pilot + gunner phones join and set up; First Flight starts; take-off; banking banks the plane; turret aims and fires; bay opens and DROP releases; a practice bomb hits; mission complete with stars; Supply Line unlocks; progress saved in the browser; no page, CSP or server errors.
- **Loopback latency (synthetic sensors, one machine, headless Chrome; the delay until the phone page sees the server's change):** tilt → bank 76–100 ms, gunner aim → turret 64–159 ms (includes the turret reader’s smoothing), FIRE → firing 38–78 ms, DROP → bomb released 77–86 ms (four runs). Not measured on real phones or over Wi-Fi/cellular.
- Screenshots: docs/screenshots/bomber/ (campaign map, briefing, one mission per chapter, bombsight, debrief, hub, pilot/gunner/navigator phones), made by scripts/dev/bomber-shots.mjs.
- Not done / limits: no real-device test of the yoke, gunner pointing or haptics; bombing feel not tuned on hardware; the AI planner is a test tool, not a player-facing autopilot beyond the drop-out autopilot.

## Sportle Sky Aces: the ninth game (2026-12-10)

Built from `docs/prompts/SPORTLE_JETS.md`. **Tested only with synthetic sensors**: unit tests, server simulations, and headless Chrome pages that fire made-up orientation events and render with software WebGL (SwiftShader). Not tried on a real phone, a real GPU or a TV yet. Nothing committed.

**What exists**
- Hub card **Sky Aces** after Sky Glide, with original SVG art. Its flying preview is built only after you settle on the card; each pick shows the next map.
- Pages: `/jets` (TV) and `/jets/phone` (phone flight stick).
- Modes: Battle Royale (solo/duos, re-launch once), 1v1 Duel (best of 3/5, head-on, pickups off unless chosen), Team Dogfight (2v2/4v4, respawns, first to N), Training (a six-step lesson with drones) and Free Flight.
- Maps: Archipelago, Red Canyon and Frozen Fjords, each at dawn, noon, sunset or night.
- Bots: Rookie, Veteran and Ace, with personas.
- Server (src/server/jets.ts, 120 Hz):
  - arcade flight from src/shared/aircraft.ts: G-limited turn rate, energy bleed, an afterburner that cancels drag, an air brake, a ground nudge and edge turn-back;
  - guns with heat and overheat, with hits swept between ticks;
  - heat-seekers (rear-aspect lock) and radar missiles (any aspect, notched by a hard turn);
  - flares (one decoy roll per batch), swarm rockets and pulse mines (EMP);
  - crates and supply drops, armour/HP, shield, repair and overdrive;
  - takedowns, with an ejection and parachute every time;
  - a five-stage storm, placings, a friendly kill feed, callouts, autopilot when a phone drops, and household displays for online play.
- Shared modules kept clean for the planned Bomber game: src/shared/aircraft.ts, src/shared/munitions.ts and src/client/aircraftmesh.ts. These have no Sky Aces UI or rules in them.
- Graphics (src/client/jetgfx.ts): Sky Aces' own passes through the renderer's existing opt-in hooks. **renderer.ts was not changed.** jetgfx.ts is imported only by jetscene.ts, and a unit test checks this.
  - PBR-lite (GGX + Fresnel) jets and ships;
  - a procedural sky with sun, moon, stars and aurora;
  - heightfield terrain chunks with three levels of detail, skirts and culling;
  - an ocean with glint and ship wakes;
  - billboard clouds with white-out, afterburner flames with shock diamonds, contrails, cosmetic tracers, missile smoke ribbons, flares, explosions, damage smoke and camera shake;
  - a composite grade with a red damage edge, a storm tint and a light speed blur;
  - a HUD canvas: pipper and heat bar, lock circle/box, enemy and teammate markers, a missile warning arrow, a zone arrow, and the cockpit pitch ladder and canopy frame.

**Tests**
- `tests/jets.test.ts` (19): flight, guns, overheat, heat/radar locks, flares, notching, EMP, damage/eject/respawn, the storm, a royale win, a best-of-3 duel, pickups on every map, bots on every map, input validation (seq, stale, range, bad fields, ghost sessions), autopilot and rejoin, and module isolation. `npm run check`: 314 tests pass.
- `scripts/jets-smoke.mjs` is now part of `npm run test:browser` (port 31533, about 2 minutes). It checks:
  - hub → Sky Aces;
  - two synthetic phones join and finish setup, and the split screen shows two views;
  - banking left turns left;
  - FIRE GUNS fires;
  - Ana chases Ben to LOCKED! and fires a missile;
  - Ben's flares decoy it (it retries once if the 80% flare roll fails);
  - a jet goes down and a parachute appears;
  - the storm shrinks;
  - a Duel against a rookie bot ends a round and shows CHAMPION! results;
  - there are no page or server errors and no CSP errors on the Sky Aces pages.
- `scripts/dev/find-zfighting-jets.ts`: no coplanar overlaps or wrong windings in any jet (3 types × 3 levels of detail), missile, ship or crate mesh. It found and fixed touching canopy-frame cubes. Shorelines: 4.5 ha (Archipelago) and 3.1 ha (Fjords) of terrain lie within 0.5 m of the sea. The terrain shader drops what is under water and the ocean is drawn with a polygon offset.

**Measured** (loopback, synthetic sensors, one Mac, timed inside the phone page; not real-phone numbers):
- tilt → the server's bank first seen on the phone: 50 ms in the full-suite run (this includes the jet's roll response). Earlier runs timed from the test script, with Playwright round trips included, gave 92–96 ms.
- FIRE press → first round in a snapshot: 124 ms in the full-suite run. This is on a loaded machine: SwiftShader was rendering the TV and two phone pages at once.

The server fires its first round within one gun tick (≤ 71 ms at 14 rounds/s).

**Screenshots** (`docs/screenshots/jets/`, headless SwiftShader):
- each map at two times of day (`map-*.png`, from `scripts/dev/jets-shots.mjs`);
- the hub card, lobby, lock, dogfight, takedown, split screen, phone controls, missile warning on the phone, and Duel results (from `SHOTS=docs/screenshots/jets node scripts/jets-smoke.mjs`).

**Simplifications and limits (honest list)**
- Flight is arcade: there is no stall or spin, and pitch is a flight-path angle. Turn rate comes from bank and is G-limited.
- Guns: hits are on the server; tracers on the TV are drawn from each jet's firing flag, not from the server's rounds.
- Online play between households uses the same display-pairing path as Poker. The unit tests cover rooms, but no browser test runs two TVs for Sky Aces yet.
- Not browser-tested: Team Dogfight, Training and Free Flight (unit and server tests only), the cockpit/missile/cinematic cameras (they render, but are not asserted), the keyboard pilot, touch controls and the flick barrel roll.
- Frame rate on a real GPU/TV has not been measured. SwiftShader runs it slowly but correctly. Auto quality and the `/jets?stats=1` readout exist.
- Props (the dam, bridges and sea stacks) are plain shaded geometry and are not covered by the z-fighting script.

## Sportle Sky Glide: the eighth game (2026-12-09)

### Visuals, caves and smoothness (2026-12-09, from `docs/prompts/SPORTLE_GLIDE_VISUALS.md`)

**Tested only headless** (Chromium with SwiftShader software GL, and once with the Mac's GPU through ANGLE Metal) and with synthetic snapshots/sensors. Not yet seen on a real TV or phone.

**Graphics** (src/client/glidegfx.ts, drawn through opt-in hooks in renderer.ts):
- **Block surfaces:** patterns in the shader per block (grass, dirt, strata, cave veins, crystal facets, frost sparkle, ice streaks, planks, brick, shingles, leaves, bark, lava, glow caps); fine detail fades with distance. All original.
- **Light:** per-vertex ambient occlusion baked when chunks are meshed; faces merge only when all four corners match. A sky-light flood (daylight fades over ~24 m past an opening, so caves go dark) and coloured block light from crystals, lanterns, lava and glow caps (steep falloff, so they light nearby walls). Hemisphere ambient, warm bounce, rim light; the sun only where the sky is open, so **no shadow or sun leaks into caves**. Soft shadows (PCF on High), with texel snapping so they don't swim.
- **Sky:** gradient, sun disc and glow, fbm clouds at 900 m (fewer octaves on lower quality), stars at night; fog by height and distance in the sky's colour; a mood per course (day, dusk, golden, desert, night). God rays are cheap only: the sun's glow in the sky and glowing light-shaft volumes under cave roof openings; no screen-space rays.
- **Water:** waves, fresnel sky reflection, sun glints, shore foam and depth tint from a per-column water map; the sea continues past the map to the horizon (a ±7 km frame).
- **Waterfalls:** falling-water blocks drawn with scrolling streaks and foam, mist puffs at the foot, and a rushing sound that rises as you get close.
- **Gliders and effects:** smooth swept wings with dihedral; fading wing-tip ribbons; a soft boost flame; speed lines while boosting and a mild radial blur at high speed. Rings are glowing tori. **The big yellow/white particle cubes are gone:** effects are thin streaks and small sparks, and nothing is drawn within a few metres of any camera.
- **Post:** per-course grade (lift/gamma/gain, saturation, contrast), vignette, the renderer's existing tone map, bloom and FXAA. **MSAA was not added** (FXAA only).
- **GO! pill fixed:** "GO!", "Collect every ring…", "Flying" and "3 · 2 · 1" hide 2.5 s into the race; an empty message hides the pill. The browser smoke test checks it.

**Worlds** (src/shared/glide.ts): every course now has an outside → cave → outside stretch:
- Sky Islands: an ice cave through a snow-capped mountain with pines and ice outcrops; its floating islands' waterfalls now fall all the way to the sea.
- Crystal Caverns: a crystal cave with a lava pocket.
- Canyon Run: a sandstone cave with glow-cap and lava pockets.
- Night Lantern Town: an old mine with timber frames and lanterns.
- Sky Temple: a sea cave.
- Chambers along each cave: a squeeze, a cathedral with columns, an underground lake, and lava or glow-cap pockets; stalactites and stalagmites never enter the flight tube; daylight shafts through cathedral roofs; the exit is a waterfall curtain you fly through (falling water isn't solid). Steep mountain faces are bare rock; snow is only on top surfaces above the snow line.
- Light, fog and sound change smoothly between outside and caves. The eye adapts over ~0.9 s, with a bright bloom on the way out; fog pulls in and takes the cave's colour; a synthetic cave reverb mixes in by depth; the wind quietens in caves.
- **The camera never clips:** in tight places the boom shortens (−35%) and the view widens (+6°); `clearReach` pulls it in at once and lets it out gently; broadcast falls back to a chase view in caves.
- **Fairness:** rings never pass through blocks (cleared at build); the tube is clear; respawns have ground under them. Bots on Rookie, Club and Pro finish every course (2 laps, 7 bots) in **52–110 s with 0 crashes** (seeded):

  | Course | Rookie | Club | Pro |
  |---|---|---|---|
  | Sky Islands | 88–90 s | 62–67 s | 56–57 s |
  | Crystal Caverns | 80–82 s | 56–59 s | 52–54 s |
  | Canyon Run | 109–110 s | 73–81 s | 68–72 s |
  | Night Lantern Town | 96–98 s | 68–73 s | 62–65 s |
  | Sky Temple | 102–103 s | 71–78 s | 65–67 s |

**Smoothness:**
- A Web Worker (src/client/glideworker.ts) generates the course, bakes its light and meshes chunks nearest the camera first. Uploads are spread over frames (~3 ms each). Once a course is up, the worker builds the other courses' worlds too and hands them over, so changing course doesn't build a world on the main thread. There is a main-thread fallback (a few ms of meshing per frame) if workers fail.
- **Snapshot interpolation** on the server's clock (`serverTime` was already in each snapshot): an adaptive jitter buffer (about twice the recent lateness, 0–60 ms, eased), brief extrapolation when a snapshot is late, and corrections folded into an offset that fades out instead of snapping. Cameras are critically damped springs (frame-rate independent).
- **Culling:** frustum and fog-distance culling per chunk (range by quality). Cheap level of detail: surface detail fades out with distance; no geometric LOD.
- **Graphics quality:** an Auto/High/Medium/Low button on the TV top bar. It is the renderer's existing per-browser setting (`pov-quality`), so it is shared with the other games in the same browser. Auto steps down on slow frames, as before.
- **`?stats=1`** shows fps, average/p95/worst frame time, quality, draws, vertices, chunks and the jitter buffer.
- **Measured** with `scripts/dev/glide-fps.mjs` (1280×720, a glider flown through open sky → cave → exit at race speed with snapshots every 50 ms):

  | Machine / GL | High | Medium | Low |
  |---|---|---|---|
  | Mac GPU (Apple M5, ANGLE Metal), Sky Islands | 60 fps, p95 17.5 ms, worst 18 ms | 60 fps, p95 17.6 ms, worst 18 ms | 60 fps, p95 17.5 ms, worst 18 ms |
  | Mac GPU, Sky Temple | 60 fps, p95 17.1 ms, worst 20 ms | 60 fps, p95 16.8 ms, worst 18 ms | 60 fps, p95 16.8 ms, worst 17 ms |
  | SwiftShader (CPU), Sky Islands | 10 fps, p95 105 ms | 10 fps, p95 100 ms | 13 fps, p95 99 ms |

  - 60 fps is the vsync cap.
  - Draws: ≤ 72 a frame, ≤ 0.5 M vertices (Low: ≤ 0.27 M).
  - Course load: about 0.6 s in the worker. The worst frame during the first load is 77–109 ms (first-use shader compiles and the first world on the main thread).
  - A later course change: about 0.5 s, worst frame 34–44 ms (it was ~160 ms before the worker pre-built worlds).
  - SwiftShader numbers are only for comparing runs on this machine; a real TV's GPU and browser decide the real frame rate.
- **Loopback delay re-measured:** 108 ms (synthetic tilt on the phone page → server bank seen back on the phone, same Mac), the same as the earlier 105–110 ms. The renderer changes don't touch the input path.

**Bug checks:**
- `scripts/dev/find-zfighting-glide.ts` now checks all five courses plus the outer ground/sea frame for:
  - coplanar overlapping faces;
  - faces hidden inside blocks;
  - wrong-facing triangles;
  - water or waterfall faces lying on other faces or not bordering air;
  - T-junction cracks (inside chunks, across chunk seams and at the outer frame);
  - rings through blocks.
- It reports **0 problems**. A negative control works: with water edges left unsplit it finds 941 cracks.
- Fixed along the way:
  - water faces weren't split at chunk seams (cracks);
  - sea water inside the map wasn't drawn (a sand "sea floor" showed through);
  - five checkpoint rings clipped hills, a lantern or a crystal;
  - an ice-cave material bug turned most walls into glowing crystal;
  - a split-screen WebGL feedback loop (a reflection target was created before Glide's hooks were installed).
- Particles never cover a view, and the stale GO!/countdown items are gone.
- Not separately instrumented: pop-in, beyond chunks building nearest-first.

**Other games unchanged:** `scripts/dev/renderer-same.mjs` draws a fixed scene through HEAD's `renderer.ts` and this one, at High/Medium/Low, one and two views, and all post effects. The result is **pixel-for-pixel identical** (exact hash per frame). A 1% vignette change is caught. Full-page screenshots of the games (`scripts/dev/other-games-shots.mjs`) differ even between two runs of the same code (live server state, CSS animations), so they aren't used as the proof.

**Screenshots:** `docs/screenshots/glide/before/` (before) and `docs/screenshots/glide/after-*.png`: per course, open sky, cave inside, cave exit, water/waterfall and the snow/mountain approach, plus a split screen. Taken headless with SwiftShader.

**Tests added:**
- `tests/glidecave.test.ts` (6):
  - caves are roofed between the mouths, with an underground lake and an exit waterfall;
  - the flight tube is clear;
  - waterfalls aren't solid and land on water or rock;
  - bots on all three levels finish every course;
  - mesher face rules;
  - light: dark caves, bright sky, glowing blocks.
- The Glide browser smoke test checks that the GO! pill and the countdown are gone mid-race.

**Still needs a real TV or phone:**
- frame rate on a real TV browser and on a 4-way split;
- whether the cave exposure flare and the speed blur feel good;
- the cave reverb and waterfall sound on TV speakers;
- the camera in tight caves with a real yoke;
- latency over Wi-Fi and the tunnel.

### The game (first version)

Built from `docs/prompts/SPORTLE_GLIDE.md`. **Tested only with synthetic sensors** (unit tests, server simulations and headless Chrome pages that fire made-up orientation events). Not tried on a real phone or TV yet.

**What exists:**
- Hub card **Sky Glide** after Poker (original blocky card art); its flying preview is built only after settling on the card, and each pick shows the next course. `/glide` (TV) and `/glide/phone` (phone yoke).
- **Original blocky world:** 2 m blocks (256 × 72 × 256 cells), colours and procedural patterns only. Five courses built from seeded generators: Sky Islands, Crystal Caverns, Canyon Run, Night Lantern Town, Sky Temple (added 2026-12-09: an original course with a long dive from a launch spire, a hollow floating temple flown straight through, sea stacks, a sea-cave tunnel under an island and four updrafts back up; club bots finish 2 laps in ~71–77 s, no crashes). Each has a closed racing line marked by rings, a flight tube carved clear around it, updraft vents, crystals and a giant block SPORTLE sign over the start.
- **Rendering:** 64 greedy-meshed chunks per course, now built in a worker and drawn by Sky Glide's own passes (see above). The shared `find-zfighting.ts` still lists the earlier overlaps in other games' scenes; Glide adds none.
- **Server (src/server/glide.ts, 120 Hz):** arcade flight. Pitch trades speed and height, with a minimum speed and a soft stall. Banking turns, with auto-level. BRAKE/FLARE, BOOST (3 charges), updrafts, a ground nose-up assist (on by default; off in tunnels), barrel roll, and edge turn-back.
- **Rings and progress:** rings are tested on the path between ticks. Gold rings build a streak (a missed one breaks it; every fifth adds a charge), blue rings give a burst. Checkpoints count only in order; missing one shows a loop-back arrow. Wrong-way warnings, laps, FINAL LAP, placings and UP TO Nth callouts.
- **Crashes:** a glancing hit bounces with a 0.7 s tumble. A hard hit, three bumps in 3 s, or water respawns at the last checkpoint after 1.5 s.
- **Modes:** Race (0–7 bots, Rookie/Club/Pro), Time trial (ghost saved in the browser per course and lap count), and Ring Challenge (90 s). Split screen: 2 side by side, 3–4 as quadrants. More than 4 phones, or the shared layout, use one leader camera. Cameras: chase, close and broadcast, all pulled in by `clearReach` so they never sit inside blocks.
- **Phone:** setup is 01 motion (explicit tap for iOS permission), 02 centre (tap, then 0.6 s still), 03 bank left/right, 04 tip forward/back. Then "✓ Saved on this phone" and Skip next time.
  - YokeReader (shared/glideyoke.ts) has a dead zone, a gentle curve and 55 ms time-based smoothing. Both landscape grips work.
  - Menu: Gentle/Normal/Sharp, Invert pitch, ground assist, and the optional flick barrel roll and shake recover (off by default). Pause is available when you are the only flyer.
  - BOOST (right) and BRAKE (left). Haptics on Android, a flash on iPhone.
  - Screen: attitude indicator, place, lap/checkpoint, streak, rings and speed. Touch fallback (thumb pad) when motion is missing.
  - Input runs at ~40 Hz with ids applied once.
- **TV keyboard flyer:** arrows/WASD, Space = boost, Shift = brake, with its own sequence numbers.
- **Connection:** drop → autopilot → rejoin with the same phone. Mid-race joiners wait for the next race. A phone not in the race is ignored. The usual seq/timestamp admission applies.
- **Shared files touched (additive):**
  - src/server/rooms.ts (Room.glide, createGlideRoom, joinFlyer, input, housekeeping)
  - src/server/index.ts (create/join/actions/static routes/loop)
  - src/client/renderer.ts (chunk drawing, pattern 3, lightFocus; 2026-12-09: opt-in `hooks` for extra passes, `shadowBox`, exported `QUAD_VS`/`COMPOSITE_FS`; all off unless a game sets `renderer.hooks`)
  - src/client/hub.ts (card, preview)
  - src/client/style.css (appended; 2026-12-09: `.gfps` stats readout)
  - package.json (test:browser)

**Tests:**
- `tests/glide-yoke.test.ts` (6) covers:
  - the real deviceorientation maths for both grips;
  - centre and range, dead zone and curve, and setup refusing bad ranges;
  - 60 Hz and 120 Hz matching within 0.03;
  - invert and sensitivity;
  - the gestures.
- `tests/glide.test.ts` (15; plus `tests/glidecave.test.ts` (6), above) covers:
  - dive/climb, minimum speed and soft stall, bank/auto-level/brake, updraft, boost (each press once), ground assist on vs off;
  - a ring hit between ticks, streaks and their break, blue rings;
  - checkpoint order, loop-back, laps, FINAL LAP and finish; wrong way;
  - a glancing bump vs a big crash, and respawn at the last checkpoint;
  - course geometry: rings open, respawns clear with ground below, the sign;
  - bots finishing all five courses (2 laps, 7 Club bots: winners in 45–140 s; the same seed gives the same race; Pro beats Rookie);
  - Ring Challenge;
  - room input checks and drop → autopilot → rejoin.
- `scripts/glide-smoke.mjs` (in `npm run test:browser`, port 31532): hub → Sky Glide card, two synthetic phones (one per grip) join and set up, the menu fits 844×390, split screen. It also checks:
  - banking left turns left, summed in server game time only while flying freely: about −0.6 rad in 0.6 s;
  - tipping forward dives;
  - BOOST;
  - a ring, a checkpoint and the one lap (about 40 s), and the results board.
- **Measured loopback delay** (synthetic tilt on the phone page → the server's bank input seen back on the phone, same Mac): **105–110 ms** over two runs. That is the loopback round trip only, not real-phone or Wi-Fi latency, and it does not mean the control feels instant.
- Screenshots: `docs/screenshots/glide/` (hub card, each course, Sky Temple inside the temple and among the sea stacks, lobby, split screen, phone setup and flying, results).

**Not done / limits:**
- No real-phone or real-TV testing.
- No online play between households (the room design is the same as the other games, so it can be added).
- No barrel-roll trick scoring beyond the callout.
- Ghosts are stored only in the TV's browser.
- Sounds are synthesized wind/whoosh/tones, not recorded audio.

## Sportle Poker: the seventh game (2026-12-06)

Built from `docs/prompts/SPORTLE_POKER.md`. **Play chips only** (no real money, purchases or prizes). **Tested only with synthetic phones** (unit tests, real HTTP/SSE tests and headless Chrome pages acting as phones). **Nothing here has been tried on a real phone or TV yet** (checklist: docs/DEVICE_TESTS.md, "Sportle Poker phone checks"); the tilt-to-peek and motion gestures are unmeasured on hardware and off by default.

**What exists:**
- Hub card **Poker** after Home Run Derby with a table preview built only after settling on the card. `/poker` (TV) and `/poker/phone` (phone hand).
- No-limit Hold'em for 2–8 seats: blinds and button (heads-up rules), min-raise, short all-ins that don't reopen betting, uncalled bets returned, side pots, split pots with odd chips left of the button, showdown order with mucking, all-in runouts, blinds going up, a timer (check if possible, else fold, then sit out), pre-actions, sit out, leave seat, end game with standings, play again.
- Tables: Friends here, You vs bots, Online table (remote phones join by room code and play from a compact phone-only table view), Watch a table (a spectator TV).
- Bots at three levels and four styles, deciding only from their own seat's view (Monte Carlo hand strength against random hands, pot odds, position).
- **Per-viewer snapshots:** `pokerView(table, seat)` builds each viewer's state; the deck and hole cards sit in a private WeakMap. index.ts gained `view(room, session)`, used for /api/state, join, the first SSE event and the broadcast; other games ignore the session, so their streams are unchanged (tested).
- Shuffle with crypto.randomInt (Fisher–Yates); seeds and forced cards only with POKER_TEST=1.
- Per-account stats in DATA_DIR/poker-stats.json (hands played, won, biggest pot). No chip balances.
- **Shared files touched (additive):** src/server/rooms.ts, src/server/index.ts, src/client/hub.ts, src/client/style.css (appended), package.json (test:browser), README, CLAUDE.md, SECURITY.md, DEVICE_TESTS.md. scene.ts was not changed.

**Tests:**
- `tests/poker.test.ts` (21 tests): hand evaluator, crypto shuffle, side pots and splits, an engine hand with four all-ins, blinds/button/heads-up, blind levels, min-raise and short all-in, illegal actions with reasons, action ids applied once, timer timeouts, pre-actions, showdown mucking, drop and rejoin, bots legal from their own view, chip conservation over many bot hands, and no viewer ever seeing another's cards over many random hands (snapshots and log).
- `tests/poker-http.test.ts`: real server; host, spectator display and each phone's /api/state and first SSE event carry only that viewer's cards; reconnect keeps seat, stack and cards; wrong-turn, stale and duplicate actions refused; a phone can't force cards; derby snapshots identical for every viewer.
- `scripts/poker-smoke.mjs` (in `npm run test:browser`, port 31522): hub card, local table with a bot, two synthetic phones join by code, own cards only (DOM, aria labels, phone state and stream), hold to peek, raise/call/check/fold from the phones, showdown pays the best hand with the banner, standings, play again keeps seats. Screenshots in `docs/screenshots/poker/`.

**Not done / limits:** no real-phone or real-TV testing; no latency measurements; no tournaments beyond rising blinds; no chat; bots are reasonable but not strong.

## Sportle Home Run Derby: the sixth game (2026-12-02)

Built from `docs/prompts/SPORTLE_DERBY.md`. **Tested only with synthetic sensors** (unit tests, server simulations and headless Chrome pages that fire made-up orientation/motion events). **Nothing here has been tried on a real phone or a real TV yet**: the swing reading, the thresholds, the timing windows and the feel are unverified on hardware (checklist: docs/DEVICE_TESTS.md, "Sportle Home Run Derby phone checks").

**What exists:**
- Hub card **Home Run Derby** after Golf, with a live ballpark preview built only after settling on the card. `/derby` (TV) and `/derby/phone` (phone bat).
- **Solo Derby:** 3 slower practice pitches (skippable, unscored) then 10 pitches; HUD (pitch, score, home runs, streak, a dot per pitch), a result card (timing, distance, awards), final scoreboard with points, home runs, longest, best streak and the personal best (server-side per signed-in account in DATA_DIR/derby-best.json, else the browser's localStorage). **Pass-and-Play:** 2–4 named batters, same pitch list for everyone, hand per batter, ranking by points → home runs → longest.
- **Keyboard:** Space (auto-repeat ignored, not while typing) and an on-screen SWING button, one server path with swing ids applied once; Space during a result moves on.
- **Phone:** 01 motion → 02 hand → 03 calibrate (1 s still, then one practice swing, finished automatically) with "Skip: use the standard setting" and "Tap to Swing only"; in play TAP TO SWING, last result, hand switch, Calibrate, Skip practice, Pause, safety note.
- **Swing reading (`BatReader`, shared/derby.ts):** the phone's turn rate about the world vertical in the calibrated forward direction; trigger at 40 % of the normal swing (clamped 3.2–8 rad/s, and above 5× the still noise); the swing is stamped at its peak (or 120 ms after the trigger) with power = peak ÷ normal; a 700 ms refractory period, backswings (the other direction) ignored.
- **Server (src/server/derby.ts, 120 Hz):** each swing is judged by its own server-clock timestamp against the pitch's contact time (clamped to at most 250 ms old), so packet delay and tick jitter don't change results; one swing per pitch (phone or keyboard, first wins); timing → contact quality, spray (early pulls) and exit speed; a seeded launch angle; 3D flight with drag and gravity; the wall (330 ft lines → 405 ft center, 10 ft high), foul poles, three targets (one lit per pitch). A phone away before a pitch makes the derby wait; Space/SWING takes over with the keyboard.
- **TV:** original night ballpark (banded grass, infield, padded wall with distance markers, foul poles, stands and crowd, light towers, scoreboard), pitcher windup, batter with hand-correct stance and swing, catcher, ball glow and trail, pulsing target with a burst on a hit, contact flash, camera shake (off with reduced motion), cameras: batting view, ball follow, foul view, final orbit. Sounds: bat crack, whoosh, home run tune, crowd.
- **Tuning lives in one place:** `TUNING` (pitch speeds, timing windows edgeMs/perfectMs/forgive, swing sensitivity triggerOfNormal/triggerMin/triggerMax/captureMs/refractoryMs, exit speed and flight constants, phase times) and `SCORING` in src/shared/derby.ts.
- **Shared files touched (additive):** src/server/rooms.ts (Room.derby, createDerbyRoom, joinDerbyPhone, input, housekeeping), src/server/index.ts (create/join/actions/routes/loop, pauseDerby), src/client/hub.ts (card + preview), src/client/style.css (appended), package.json (test:browser), README, CLAUDE.md, DEVICE_TESTS.md. scene.ts was not changed.

**Tests:**
- `tests/derby.test.ts` (23 tests): swing reading, backswing/grip/tap rejection, debounce and calibration; spray for both hands; wall, poles and targets; scoring and ranking; a full solo round; one swing per pitch; a delayed packet judged at its own time (and clamped at 250 ms); pause keeps the contact time in step; keyboard ids and Space advancing; phone drop → wait → keyboard fallback; pass-and-play same pitches; restart; personal best; the shot planner gives the planned result.
- `scripts/derby-smoke.mjs` (in `npm run test:browser`, port 31512): hub → Derby card; Solo Derby; a synthetic phone joins, calibrates (still + one swing), a backswing alone sends nothing, a phone swing timed at contact is read (a practice home run); phone drop → the derby waits → rejoin → drop → Space takes over; the round with keyboard swings timed by the server's planner gives a miss, foul, fair hit, home run and target home run, plus a real Space press and SWING button press; the final score equals the sum of the pitches; Play again; Pass-and-Play lobby with two named batters; no page errors. `SHOTS=<dir>` saves screenshots; `docs/screenshots/derby/` comes from it.

**Not done / limits:** no real-phone measurements (timing feel, thresholds, latency); no online derby between households; no pitch types beyond speed and height; distances are the game's own feet.

## Sportle Golf: the fifth game (2026-11-30)

Built from `docs/prompts/SPORTLE_GOLF.md`. **Tested only with synthetic sensors** (unit tests, server simulations and headless Chrome pages that fire made-up orientation/motion events). **Nothing here has been tried on a real phone or a real TV yet**, so the swing reading (power, path, face, putting), the thresholds and the feel of holding SWING through a swing are unverified on hardware (checklist: docs/DEVICE_TESTS.md, "Sportle Golf phone checks").

**What exists:**
- Hub card **Golf** (original card art: a ball arcing from a capsule golfer to a flag) after Boxing; picking it shows hole 1 of a course behind the picker (each pick shows the next course). `/golf` (TV) and `/golf/phone` (phone club).
- **Modes:** Solo or Multiplayer (up to 4 phones, one QR, turns); **9 holes** on **Maple Hollow** (parkland) or **Gull Point** (seaside cliffs), both par 36 with original hole names and layouts; **Driving range** (every shot's club, power, carry, total, curve); **Putting green** (2–12 m putts, the cup moves when holed). Optional Rookie / Club / Pro bots (1–3; original names). The host can change mode, course and bots in the lobby.
- **Phone:** setup 01 motion → 02 hand → 03 address (button held, top edge down, still) → 04 two practice swings with the real SWING button (learns the normal swing speed) → "✓ Saved on this phone" (returning phones only address). In play: distance to the pin, wind relative to the shot, lie and green slope; club buttons with the suggested club marked; aim ◀ ▶ and a drag pad; hold-to-swing with a live speed meter (overswing zone striped); after the shot power/path/face, then carry/total/curve. Android buzzes on contact; iPhone flashes the screen.
- **Swing reading (`ClubReader`, shared/golf.ts):** pressing SWING takes the address from the phone's pose (its short side faces the target like a club face; the screen points back at the golfer). The clubhead's direction of travel is the rotation rate crossed with the phone's long axis. A backswing away from the target must come first; the downswing is read with `SwingCapture`, and the strike is found between samples (a parabola through the fastest readings), so 60 Hz and 120 Hz phones read the same swing the same way. Power = peak speed ÷ the player's normal swing (cap 1.2; below 0.22 nothing is hit); path = where the head was travelling at the strike (±10° = full draw/fade); face = turn about the long axis since address (±14° = full slice/hook); putting: metres on a flat green = 3.2 × peak rad/s. Left-handers are mirrored by the hand setting.
- **Server (src/server/golf.ts, golfphysics.ts, the 120 Hz loop):** stroke play; everyone tees off in honour order (best score on the last hole first), then furthest from the hole plays; only that phone's swing counts (others ignored; aim/club only for the shot number the phone is looking at; swing ids applied once). Ball flight with drag, spin lift and sidespin (path starts it, face vs path curves it), wind stronger up high; bounces and roll by surface (tee/fairway/rough/sand/green), backspin checks the ball on greens; tilted, gently rolling greens; the cup takes slow balls and lips out fast ones. Water: +1 and a drop behind the entry point on the line from the pin (never past a cliff); out of bounds: +1, stroke and distance; picked up at 10 strokes. Randomness is small (≈1 % distance, ≈0.4° direction, more when overswinging). Bots use a shot planner (club, fairway target or pin, power from a per-club table corrected once for wind/slope, lay-ups short of water) plus level-based misses; a round with 4 bots ends around Rookie +8, Club +3, Pro −3.
- **Drop → wait → rejoin:** a phone away on its turn makes the game wait ("Waiting for …'s phone… 30 s"); after 30 s the host can let a bot play that hole for them (their score keeps counting). Reloading a phone rejoins the same golfer, ball and card.
- **TV:** one terrain mesh per hole coloured by surface (mown fairway stripes, rough shading by distance, sand, greens, ponds, the sea below the cliffs), trees, a gallery by the green, tee markers, the flag flapping downwind, an LED board by the tee (hole, par, leader, big words on birdies). Cameras: hole fly-over, behind the golfer with the aim line and the landing ring of a normal full swing, ball follow, green view with slope dots (blue low → orange high, markers drifting downhill), around the green between holes, and an **Overhead map** (View / V). A long-range camera (far plane 1.4 km) is local to golfscene.ts. Scorecard (circles under par, squares over), callouts, ball trail, claps and the cup sound. `scripts/dev/find-zfighting.ts` now checks every golf hole: 0 coplanar overlaps (the ground is a single heightfield).
- **Shared files touched (additive):** src/server/rooms.ts (Room.golf, createGolfRoom, joinGolfer, input and housekeeping), src/server/index.ts (create/join/actions/routes/loop), src/client/hub.ts (card + preview), src/client/style.css (appended), package.json (test:browser), scripts/dev/find-zfighting.ts, README, CLAUDE.md, DEVICE_TESTS.md. scene.ts was not changed (golfers are drawn with the existing `arms` hook and turned in place).

**Tests:**
- `tests/golf.test.ts` (18 tests): the same swing at 60/120 Hz reads the same (power within 0.02, path/face within 0.06); gentle waves, waggles, walking and very gentle swings hit nothing; power scales and caps; path/face give draw/fade/slice/hook for both hands; putting distance; each club's distance (within 12 % of its nominal), rough/sand cost distance, greens hold, sand plugs; head/tail/crosswind; slopes break putts and speed/slow them; both courses' holes are valid; water penalty and drop, out of bounds, pick-up at 10, score words, totals and the winner of a full 9-hole bot round; turn order with 1–4 golfers, honour, bots; phones that aren't up are ignored, stale shot numbers, bad fields and repeated swings rejected; drop → wait → bot plays → rejoin keeps the card; a fifth golfer refused; range and putting-green practice.
- `scripts/golf-smoke.mjs` (in `npm run test:browser`): hub → Golf; two synthetic phones (right- and left-handed) join one QR and finish setup (motion, hand, address, two practice swings through the real SWING button); turns alternate; the drive lands on the fairway (calm wind via `/golf?calm=1`, test only); the hole is played out with swings planned by the server's own planner, so putts drop; both scores land on the scorecard; a swing sent from the phone that isn't up hits nothing. `SHOTS=<dir>` saves screenshots; `docs/screenshots/golf/` comes from it (hub, menu, lobby, fly-overs and aim views of both courses, green view, overhead map, scorecard, range, putting green, phone screens).
- Bugs found by the browser run and fixed: the phone's post-join reload kept the same URL with only `#test`, so it was a hash change, not a reload; the TV's state updates cancelled the practice swing while SWING was held (the phone isn't "up" during setup).

**Not done / limits:** online golf between two households (the room design keeps one display per room); no per-hole fly-over skip button; the swing feel, every threshold and the 3.2 m per rad/s putting scale are tuned on synthetic motion only; distances and curves are the game's, not measurements; holding SWING with a thumb through a full swing may be awkward on some grips (checklist item 9).

## Optional accounts: email sign-up/log-in and Google (2026-11-28, owner request)

A **Sign in** button on every TV page and a line on every phone join card open a dialog with Log in / Sign up (name, email, password) and **Continue with Google** (shown only when `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` are set). Server: `src/server/accounts.ts` (scrypt password hashes, hashed session tokens in an HttpOnly SameSite=Lax cookie, Secure on HTTPS, Origin required for changes, 10 attempts/min per address, Google OAuth code flow with PKCE and ID-token checks; a Google-verified email takes over an unverified password account of the same email and drops its password and sessions). Client: `src/client/account.ts`. Signed in, the phone fills in your name and pickleball ranked uses the account's ranked key, so your RR follows you to any phone. Guest play is unchanged.

Checked: `tests/accounts.test.ts` (7 tests, including a real HTTP server and the Google start redirect and a forged callback); in headless Chrome, signing up puts the name in the top bar, the Kart phone page fills in the name, log out works, no page errors. **Not checked:** a real Google sign-in (no Google OAuth client exists yet; it needs the owner to create one), and a real phone.

## Sportle Boxing: the fourth game (2026-11-27)

Built from `docs/prompts/SPORTLE_BOXING.md`. **Tested only with synthetic sensors** (unit tests and headless Chrome pages that fire made-up orientation/motion events). **Nothing here has been tried on a real phone or a real TV yet**, so punch reading, guard/dodge thresholds, haptics and the delay are unverified on hardware (checklist: docs/DEVICE_TESTS.md, "Sportle Boxing phone checks").

**What exists:**
- Hub card **Boxing** (original card art: two capsule boxers) after Kart; picking it shows the ring scene behind the picker (each pick shows the next ring). `/boxing` (TV) and `/boxing/phone` (phone glove).
- **Modes:** Solo vs a ladder of six original bots (Zippy Zola, Tank Tortuga, Marsh Mellow, Professor Parry, Disco Dina, Grandpa Gusto; Rookie / Club / Pro), 2 players on one TV with one QR (side-by-side split screen, each from its own fighter, or the broadcast camera), Training (punching bag with type and power per punch; mitt drill where Coach Kip calls a punch, guard, duck or slip).
- **Rings:** Neon Club, Championship Arena (stands full of fans, camera flashes on big hits), Rooftop (the New York rooftop map around a low ring). `scripts/dev/find-zfighting.ts` now checks the rings: 0 coplanar overlaps from the ring geometry (the one hit on Rooftop is the existing NYC-map overlap at y = 30, also listed for `nyc`).
- **Phone:** setup 01 motion → 02 hand → 03 guard (phone upright and still for 1 s: sets the guard pose and "toward the TV") → 04 two jabs, two hooks, two uppercuts → "✓ Saved on this phone" (hand, style centroids, grip direction, power gain 0.9–1.2, guard tilt). Returning phones only redo the guard. Big **SWITCH** button (thumb) throws with the other hand. **Two phones:** "Add a second phone" shows a QR/glove code; the second phone joins the same fighter as the other glove (SWITCH hidden; guard needs both phones up).
- **Punch reading (`PunchReader`, shared/boxing.ts):** linear acceleration and rotation rate are turned into the world frame with the phone's orientation, then into the player's frame (forward from the guard pose). A punch is one burst over 6 m/s²: its velocity is integrated with the real time step (60 Hz and 120 Hz read the same), the peak speed index gives power (floor 1.0, span 3.0, nothing under 1.2), the direction at the peak plus the turn rate gives jab / hook / uppercut (rules, or the player's own learned centroids). Pull-backs are ignored; 0.24 s between punches. Power is the game's scale, not a measurement.
- **Guard and dodges (`PoseReader`):** guard = top edge within ~18° of the saved guard tilt and nearly still for 0.2 s; slips = top edge tipped sideways past ~30°; duck = top edge tipped toward the TV and down. Each tip is one dodge (0.45 s), re-armed when the phone comes back up.
- **Server (src/server/boxing.ts, the 120 Hz loop):** each punch arrives as one input (type, hand, power, server-clock timestamp, id applied once; repeated in the next packets so a lost packet can't drop it). The wind-up starts as far along as the measured phone→server delay (capped), so the network doesn't add to it. At impact it is decided against the defender's state then: guard blocks jabs (20 % chip), hooks go round a guard (75 %) and beat slips but are ducked, uppercuts break a guard (1 s) and beat ducks (+30 %) but are slipped, a hit on a fighter mid-punch is a COUNTER (+50 %, cancels their punch, except Marsh Mellow's telegraphed swings). Damage = base × (0.05 + 0.95·power^1.6) × stamina factor. Stamina drains per punch and comes back after a short rest; tired punches are weaker and wind up slower. Knockdown at 0 → count 1…10 (one a second); the phone's movement fills the get-up meter (slower after each knockdown); 3 knockdowns in a round = TKO, 10 = KO; 3 × 60 s rounds, 8 s breaks, points decision (clean hits + 3 per knockdown).
- **Bots:** react to a thrown punch after their level's reaction time (Rookie 0.45 s, Club 0.30 s, Pro 0.19 s) with the right slip/duck or a guard; each has a style (punch mix, combos, guard, weaving, counters) and a visible tell (Zola's bounce, Tortuga's breather, Mellow's glowing wind-up, Parry's glove taps, Dina's dance steps, Gusto's huffing).
- **Drop → pause → resume:** a fighter whose phones are all away pauses the bout ("Waiting for …'s phone"); it resumes by itself; after 30 s the host can let a bot box for that fighter. Reloading a phone rejoins the same glove (press ids restart).
- **Presentation:** behind-your-fighter camera (your fighter drawn see-through, gloves big, opponent across) and a broadcast camera; health/stamina bars, round clock, callouts (JAB / HOOK / UPPERCUT, COUNTER!, BLOCKED, DODGED!, DOWN!, the count, KO!/TKO!), squash-and-stretch on hits, sparks, stars, bell, crowd, hanging LED scoreboard; stats screen (thrown, landed %, by type, average/best power, counters, dodges, blocks, knockdowns, points). Music & sound via the shared panel. Android buzzes on landed/blocked punches; iPhone flashes.

**Tests:**
- `tests/boxing.test.ts` (17 tests): jab/hook/uppercut from synthetic motion; same result at 60 and 120 Hz; walking, gentle shakes and pull-backs throw nothing; 2 s of waggle spam does less damage than one real hook; learned style; guard and dodge reading; every outcome; stamina; knockdown, count, get-up, KO, TKO; rounds, break and decision; all six bots attack and show their tells (seeded; `BOX_SEED=<n>` tries others, 20 seeds pass); two-phone gloves (guard needs both, the left phone's punches are left, rejoin keeps the glove); drop → pause → resume; phones not in the fight, bad fields, stale and repeated inputs ignored; training bag and mitts.
- `scripts/boxing-smoke.mjs` (in `npm run test:browser`): hub → Boxing; two synthetic phones join one QR and finish the whole setup; split screen; a jab lands and lowers health; a guard blocks; uppercuts knock a fighter down, the count shows on the TV and shaking gets him up; the round ends; a third phone joins as the other glove. State is read from the server's snapshots on a timer (CI-friendly, `scripts/patient.mjs`). `SHOTS=<dir>` saves screenshots; the ones in `docs/screenshots/boxing/` come from it plus a solo/training run.
- Bug found by the browser run and fixed: the second-glove link changed only the URL fragment after joining, so the page never reloaded into setup.

**Behind-you camera fix (same day, peer review):** your own fighter used to cover the opponent. Now the camera sits up and over your left shoulder (`BEHIND` in boxscene.ts), your fighter is a faint see-through glow with only the gloves more solid, rest glove positions are a little lower and wider, callouts sit below the opponent, and name tags show only in the broadcast view. `tests/boxing-view.test.ts` projects the opponent's head, chest and gloves with the renderer's own camera (both corners, full and split screen, at rest and mid-slip) and fails if your gloves or head cover them; it also checks that a jab's glove moves toward the opponent on screen. Split screen is at most 2-way (boxing has two fighters). Screenshots regenerated.

**Latency (honest):** only loopback was measured. Phone page → server (server-measured from the punch's timestamp): ~0–1 ms on the same machine. On top of that a jab's hit is decided 0.11 s after the throw (hooks 0.2 s, uppercuts 0.28 s; less the measured delay), then the next snapshot (≤33 ms) and a frame on the TV. **Wi-Fi and cellular delay from a real phone punch to the hit on the TV have not been measured**; the TV's Room panel shows the measured phone → server part per fighter so it can be read off during the device checks. Don't call it instant until that's done.

**Not done / limits:** fighters don't move around the ring; the punch types and every threshold are tuned on synthetic motion only (real phones may need different floors, especially for hooks, which vary most between people); online boxing between households is not built (one display per room); the ladder isn't saved between rooms (Next opponent moves up within the room).



## Bowling: more consistent and playable (2026-11-30, owner request)

Measured with the new `node --experimental-strip-types scripts/bowling-measure.mjs`. It uses server logic and synthetic releases only, with no phone hardware. The "phone player" in it stands where the predicted trail meets the 1-3 pocket, then bowls with a human-like spread.

| What | Before | After |
|---|---|---|
| Predicted trail vs the real crossing, any effort (hooks) | up to 14 boards off; gentle hooks went into the gutter | under 0.3 boards |
| The same pocket ball, 50 runs | 4–10 pins, 66% strikes | 8–10 pins, 76% strikes |
| Phone player, 60 games: gentle / normal / hard | 142 / 193 / 193 | 181 / 189 / 198 |
| Bots, 40 games: Rookie / Club / Pro | 170 / 206 / 215 | 123 / 169 / 212 |
| Plain ball (roll + result + sweep) | about 6.9 s | about 6.2 s; strikes and spares keep 2.2 s |
| Bot-only game | 133–159 s | 125–146 s |

Changes:
- **Hook is set per metre, not per second** (`bowlphysics.ts`). Sideways speed scales with the ball's speed, and rolling friction slows the ball along its direction of travel. A slow ball now bends along the same path as a normal one, so the dotted trail, which is drawn for a normal bowl, is right at every effort. The normal-speed (8 m/s) break is unchanged to within half a board.
- **Smaller scatter on pin contacts**: ±3.4° and ±5%, down from ±6.3° and ±10%. A good ball usually carries, and a head-on ball still strikes only about 30% of the time.
- **Bots are clearly apart**: a `BOT_MISS` table sets how far each level misses its line, and Pro now uses the steadier line Club had.
- **Snappier flow**:
  - A plain count shows for 1.5 s; strikes and spares keep 2.2 s for the replay.
  - Bots line up for 1.2 s instead of 1.8 s.
  - The roll ends at most 2 s after the ball reaches the pit. A still-sliding pin used to hold it open for up to 4.3 s; the last pin falls within 0.5 s.
- **TV wording**: "SWING TO BOWL" is now "BOWL WITH YOUR PHONE", because the phone's default is hold-to-bowl.
- **Gentle bowls**: they already reached the pins (5 m/s, about 4.5 s to settle). The tests now pin that down.

Tests: `tests/bowling-consistency.test.ts` has 8 tests:
- the same release 50 times;
- trail vs real path at six efforts;
- normal hook unchanged;
- gentle bowls reach the pins;
- bot levels apart;
- result, roll and bot timings.

The bowling smoke test checks the TV wording. Not tested on a physical phone; the feel still needs a real-phone check (docs/DEVICE_TESTS.md).

## Bowling bug hunt (2026-11-26, owner request)

Whole Bowling flow exercised with real browser pages and synthetic phones (`scripts/bowling-phone.mjs`), a full 10-frame game against the Pro bot plus a Bowl again, unit tests, a 20,000-game scoring fuzz against an independent scorer, and 600-ball pin-physics sweeps. **Nothing here was tried on a real phone.** Bowling feel is unchanged (strike rates for pocket / head-on / light hits stay within sampling noise).

Fixed (each with a test that failed before the fix):
- **A phone joining a practice game while the bot was up took over the bot's ball** (inserting the newcomer before the bot shifted the turn index; the bot's pinfall was credited to the newcomer). A phone joining a 10-frame game during a result or sweep also moved the turn early. The turn now stays with the bowler who is up; whose turn it is is only re-picked between balls. Tests: `tests/bowling-bugs.test.ts`.
- **Skip turn after "Let a bot bowl" left the bot bowling that player's later frames too.** Skip now clears it. Test: `tests/bowling-bugs.test.ts`.
- **Fallen pins lay through the side kickbacks** (about 4% of pins in a 600-ball sweep, up to 31 cm through): only a pin's base was kept inside the wall. A pin falling against a wall now lies along it; the base isn't moved, so pin action is unchanged. Test: `tests/bowling-bugs.test.ts` (240 balls, no pin through a wall).
- **The ball floated over the pit** for 30 cm after the pin deck before disappearing; it now drops in. Test: `tests/bowling-bugs.test.ts`.
- **Skip turn / Let a bot bowl were invisible:** after a 30 s wait they appeared inside the Room panel, which is tucked away during play, while the message said "Host: Skip turn or let a bot bowl". The panel now opens when they appear and closes after. Test: `scripts/bowling-smoke.mjs` closes the phone that is up, waits for the buttons to be fully on screen and skips.
- **Bowl again did nothing visible when it couldn't start** (e.g. a phone away): the reason went to the hidden panel. It now shows on the game-over card. **Change game** was a link back to `/bowling`, which rejoined the same finished room on load; it now leaves the room for the bowling menu. Test: `scripts/bowling-smoke.mjs` (a single-player game skipped to the end → game over → Bowl again restarts → with the phone gone Bowl again shows why → Change game reaches the menu).
- **The in-game scoresheet covered the top bar** (All games, View, Music & sound) on 1280–1440 px wide screens; it now sits below it. Test: `scripts/bowling-smoke.mjs` checks no top-bar button overlaps the sheet.
- **The lobby kept saying "Scan the QR to join"** after everyone had joined and was ready; it now says who's still setting up, then "Everyone's ready". Test: `scripts/bowling-smoke.mjs`.
- **The phone's connection dot never turned green** (the page set class `on`; the shared CSS styles `live`). Test: `scripts/bowling-smoke.mjs`.
- Test robustness: the smoke test now waits for the hub's game name to update after → instead of reading it at once (it failed under load).

Checked and found fine: ten-pin scoring incl. 10th frame (fuzz, 0 mismatches), splits, turn order 1–6, a full 10-frame game vs the Pro bot (sheet totals match the server's rolls, winner card), Bowl again, no extra timers across two games on TV or phone, no console errors, phone pages at 390×844 without horizontal overflow.

Not fixed / noted:
- The TV turn banner says "SWING TO BOWL" although phones default to hold-to-bowl (wording only).
- After the game and in the lobby the phone still shows the curve indicator and stand-position strip (harmless).
- `/api/bowl/skip` is accepted by the server at any time during a turn (the TV only offers it after 30 s); fine for a host-only action, left as is.
- Every page logs one 404 for `/favicon.ico` (no page declares an icon); shared by all games, not changed here.

**CI follow-up (same day):** bowling-smoke timed out on GitHub CI at 9641741 waiting for the TV page to show "result" after a ball. Not reproduced locally (it passes with 8× CPU throttling and with the TV rendered at 4× scale in SwiftShader, ~1.5 fps). The wait was fragile: "result" lasts only 2.2 s, and Playwright's default `waitForFunction` checks once per drawn frame, which a GPU-less runner may not produce in time. The smoke test now (a) takes each ball's result from the server's own state, polled every 100 ms, (b) polls the TV on a timer instead of per frame, (c) drains the server's stderr (an unread pipe can block a Linux process) and (d) on any timeout prints the TV state, the server's phase log and server errors. `THROTTLE=<n>` / `SLOWTV=<scale>` reproduce slow machines locally. Whether CI was simply too slow or something else happened will show in that printout if it fails again.

Result: `npm run check` passes (157 tests, including 5 new regression tests in `tests/bowling-bugs.test.ts`); `node scripts/bowling-smoke.mjs` passes (needed reruns while the Mac was heavily loaded: page loads over 30 s).

## Kart: smoke-test steering check made robust to slow machines (CI, 2026-12-06)

- **CI failure (a825ae4, run 47744927064):** "the kart turned left: 0.84 rad". The new diagnostics showed Ana at d −11.5, which is Court Circuit's left barrier (7.5 m half-width + 4 m verge), holding left (−0.88). Her heading stayed at −0.50 (the "at most 0.5 rad into the wall" limit) while she slid along at 8–12 m/s. The +0.9 rad counted in the first sample was the nose lining up with the wall on contact.
- **Cause:** the test's measurement window, not the game.
  - On CI the tilt takes a second or more to reach the server.
  - In that time a kart steering left from the middle of the road reaches the left barrier, so the window opened with the kart already pressed into it.
  - A kart steered into a wall can't turn further into it, and with the soft walls it keeps moving and leaves as soon as it's steered away. That is intended, so the game is unchanged.
- **Test fix (`scripts/kart-smoke.mjs`):**
  - It waits until Ana is racing, over 6 m/s, within 4 m of the middle and not spinning.
  - After the tilt it adds up the turn only while she steers left and is clear of both walls, and stops after 0.5 s of that (race clock).
  - Steering from the middle into the left wall also counts as a left turn.
  - Every sample (time, phase, speed, steering, lateral position, wall limit, heading, clear time, running turn) is printed on failure.
- **More test robustness:**
  - The drift step's autopilot counter-steers at most halfway while holding DRIFT. Hard counter-lock ends a drift by design since 2026-11-30, and the lagging autopilot under load sometimes slammed it.
  - The lap and "no corner reached" waits print Ana's recent laps, position and speed when they time out.
  - New options: `ANA_SECOND=1` (Ben joins first, so Ana starts from the other grid slot) and `DEBUG=1` (Ana's state every 2 s while the autopilot drives).
- **Runs on this Mac:**
  - The steering check passed in every run (−0.81 to −0.94 rad over about 0.5 s clear of the walls): normal runs, `CI=1 THROTTLE=3` and `THROTTLE=4`, from both start slots.
  - Earlier full runs failed at later steps only while the Mac was very loaded by other sessions (load average up to 22): phone setup, the lap wait, and the drift step (fixed above).
- **Final runs (2026-12-06, Mac under load 10–15 from other sessions):** kart-smoke passed 3 normal runs in a row, then `CI=1 THROTTLE=3` from both start slots (steering −0.78 to −0.82 rad over about 0.5 s).
- **`npm run check`:** 268 tests pass. A Kart input test failed once under load: its fake input clock started when the file loaded, while `startKart` checks phones against the real clock. The helper now never falls behind the real clock.

## Kart: full lock always wins over the wall and the assist (CI fix, 2026-12-01)

- **CI failure (3fd8bc6):** kart-smoke reported "the kart turned left: 0.06 rad". The server had Ana steering left, yet over `slow(900)` ≈ 3.6 s her heading went slightly right.
- **Cause (reproduced on the server):**
  - On a slow machine the kart is already at speed when the left turn starts, so it reaches the left wall within about a second.
  - From then on, two things worked against the player. Every tick of wall contact swung the nose to the wall's direction, and the wall curves right after Court Circuit's start straight. The steering assist also pulled right at full strength against a deliberate left turn near the edge (−0.88 steering became −0.53).
  - So a kart held at full left followed the wall to the right: +0.37 rad over 4 s in the reproduction, +0.06 on CI.
- **Game fix (`src/server/kart.ts`):**
  - The assist fades out as the player steers harder (nothing at full lock), so it never overrides a deliberate turn.
  - Against a wall, the nose is aligned once per contact, and held into the wall it may point at most 0.5 rad into it. The kart stays pressed into the wall and slides on (the soft-wall test still passes) instead of following the wall's curve against the player.
- **Test fix (`scripts/kart-smoke.mjs`):**
  - The turn is measured once the kart is moving, over 0.8 s of the server's race clock instead of wall-clock time, so a slow machine can't stretch the window into a wall contact.
  - On failure it prints time, phase, speed, steering, lateral position, heading and the running total for each sample.
  - New `THROTTLE=<n>` slows every page's CPU n× to reproduce slow CI locally.
- **New unit test** (`tests/kart-feel.test.ts`): near the left edge with the assist on, full lock keeps full steering and turns left; held into the wall, the nose stays pointed into it and the kart keeps sliding at over 10 m/s. It fails on the old code (the assist weakened full lock to −0.81).
- **Results:**
  - `npm run check` passes (223 tests).
  - kart-smoke passes, including under `CI=1 THROTTLE=3`. At 6× the run timed out earlier, in phone setup, before reaching the steering check.
  - Fall stress: 400 seeded races (50 per track), 0 falls.

## Kart: measured and tuned for consistency and fairness (2026-11-30, owner request)

Measured headless with `scripts/dev/kart-measure.ts`: seeded 3-lap races with items on all 8 tracks, against each bot level, with a synthetic phone player:
- **plain:** steers toward the road 150 ms late with a little noise, auto-gas, assist on, items used a second after they arrive;
- **beginner:** 300 ms late, sloppy, under-steers;
- **drifter:** also drifts every bend.

Plus `solo` (empty-track lap times) and a steering response check. **No real phones**: the drivers are scripts, so the numbers compare settings and don't predict how a person will place.

**Before → after** (40 races per level after; 32 before):

| | Before | After |
|---|---|---|
| Steering (half lock) | 0.99 rad/s on every track and at 10/18/23 m/s, ice included | unchanged |
| Clean non-drifter vs Rookie / Club / Pro (mean place) | 2.97 / 3.56 / 6.31 (1 win, 4 podiums vs Pro) | 3.13 / 3.40 / 5.10 (3 wins, 12 podiums vs Pro) |
| Beginner vs Rookie / Club / Pro | 2.00 / 5.84 / 7.00 | 1.35 (31 wins of 40) / 4.95 / 6.45 |
| Lapped | 0 | 0 |
| Drift: share of drifts giving a boost | 24 % | 48 % |
| Drift: wall hits per race (drifter) | 13 | 0.9 |
| Drift on an empty track | slower than not drifting on 5 of 8 tracks (up to +6.7 s a lap on Skyline) | about even (−1.4 to +1.6 s; faster on Beach, Frost, Stadium) |
| Time lost to item hits | 1.5 s per race; 1 in 96 races > 6 s | 1.2–1.4 s per race; 1–4 in 120 races > 6 s |
| Neon Lanes pin section (bots) | 13–15 m/s, 4–9 knocks per kart per 3 laps | 17–19 m/s, 1–3 knocks |
| Other slow spots | none | none |

Lap times (bots): 27 s (Neon, Beach, Court) to 37 s (Frost). **Countdown:** the start-boost window is the last 0.7 s before GO; "too early" is 2.8–1.6 s before GO (the first 0.8 s of the countdown doesn't count, since 2026-11-26).

**What changed (`src/server/kart.ts`, `src/shared/kart.ts`, phone in `src/client/kart.ts`):**
- **Drift control:**
  - Counter-steering now unwinds a drift (turn rate −0.3 to +1.6 rad/s; before, the minimum was still +0.24 into the drift).
  - Holding hard against a drift for 0.35 s ends it (any boost earned is paid out).
  - A drift starts only from a fresh DRIFT press (the hop), so holding DRIFT through the countdown no longer drifts the kart at GO.
  - Drift grip 3.2 → 6.5 (the kart goes where it points).
  - Charge 0.85–1.25 per s (level 1 in about 1 s, even while counter-steering).
  - Boosts 0.8 / 1.2 / 1.6 s.
- **Bot levels:** Rookie 0.84 speed, no drifting, rarely throws items; Club 0.92; Pro 0.96 (was 0.86 / 0.93 / 0.975).
- **Rubber band (`catchUp`):** bots ease off (−12 %) before lapping the slowest phone; −5 % when far ahead of the best phone, +4 % when far behind it. A phone more than 60 m behind the leader gets up to +6 % top speed. Nothing for a phone near the front.
- **Item swings:** 1.5 s of protection after a hit, so hits can't chain.
- **Neon Lanes pins:** they slide more slowly (0.65 rad/s, was 0.9), the hit radius is 1.5 m (was 1.7), a knock keeps 70 % of the speed (was 50 %) and wobbles for 0.5 s; bots aim for where the next pin won't be.
- **Feedback:**
  - Hits on phones say what happened, on the TV and the phone, with a buzz on Android: SPUN OUT!, KNOCKED OVER!, WOBBLE!, BUMPED!, PIN!
  - The phone's drift meter says DRIFT 1/2 and "BOOST! LET GO".
  - The phone flashes GO! at the start.

**Tests:**
- New `tests/kart-feel.test.ts` (7 tests):
  - a drift only from a press;
  - counter-steer stops the nose turning in, and hard counter-steer ends the drift;
  - level 1 in about 1 s while counter-steering, and the boost is paid on release;
  - 1.5 s hit protection and the SPUN OUT! callout;
  - the rubber band's values;
  - bot levels on 12 seeded races: the beginner averages at most 3rd against Rookies (measured 2.5), the clean driver gets at least 2 podiums against Pro (measured 4), nobody lapped;
  - a Neon pin knock keeps speed.
- The old drift test now presses DRIFT the way a phone does.
- `npm run check` passes (204 tests). kart-smoke passes. Fall stress: 800 seeded races (100 per track), 0 falls.

**Not done / limits:** these are scripted drivers. Real players will drift selectively, so Pro may be easier or harder for them than measured. The steering assist, drift feel and countdown timing still need checking with real phones (docs/DEVICE_TESTS.md).

## Kart: falls at gap jumps found by CI, fixed; seeded race tests (2026-11-26)

- **What CI saw:** on e2073b5, `tests/kart-tracks.test.ts` "bots: a full race with items on every track" failed with `beach: no falls — 4 !== 0` (2 karts; each fall was counted on two ticks). It passed locally because each race used a random seed.
- **Reproduced:** races depend only on the room's seed (`k.seed`). With seeds, 3 of 300 Beach races had falls (seeds 13, 96 and 146), all at the pier gap.
- **Cause:** a kart hit by a Pin Bowl or Strike Bowl (a tumble) while still on the ramp was thrown into the air at 40 % of its speed (21 → 8.5 m/s). The jump assist only ran for karts leaving the lip normally, and "a hit in the air keeps its speed" only applied to karts already airborne, so it sailed off the ramp slowly and dropped into the water. A Crowd Wave bump or a kart-to-kart bump on any gap's ramp could do the same.
- **Fix (`glideOverGap` in `src/server/kart.ts`):** a kart in the air over a gap, or within 16 samples before one, and moving forward keeps at least 19 m/s, and its lift is topped up just enough to reach the far side. In the air, karts also now follow the road's curve over the gap itself (before, only over solid road).
- **Seeded tests:**
  - The CI test now runs fixed seeds (11, 22, 33) on every track. Every failure message names the seed and the exact replay command.
  - New: a regression test for Beach seeds 13, 96 and 146, and a test that knocks a kart into the air at low speed on every gap's ramp and checks that it lands. With the fix disabled, both new tests fail (seed 13 falls); with it, they pass.
  - Falls are counted once.
- **Stress (dev script `scripts/dev/kart-falls.ts [tracks] [seeds] [firstSeed] [verbose]`):**
  - After the fix: **2,400 seeded races (300 per track, Club bots, 2 laps) with 0 falls** and every race finished.
  - Plus 1,200 more (150 per track on Skyline, Beach, Jungle and Canyon, 3 laps, with Pro bots and with Rookie bots): 0 falls.
  - The script also flags a kart whose road position jumps to another part of the track in one step (e.g. another floor of the garage spiral). 300 Skyline seeds: none.
- **Skyline spiral fall (2026-11-25):** still not reproduced. The spiral has no gap, so this cause doesn't explain it, and the new "wrong floor" check never fired. It may have been one of the edge cases fixed since (soft walls, hits in the air), but that isn't proven.
- `npm run check` passes (160 tests); kart-smoke passes.

## Kart: second bug sweep: menus, phones, split screen, races (2026-11-26, owner request)

Checked headless only: synthetic phones in headless Chrome, server simulations and unit tests. **Not yet tried on real phones or a TV.**

**How it was explored:**
- `scripts/dev/kart-explore.mjs` (developer tool, not in CI):
  - TV menu, cup and track pickers, 4 phones in both landscape grips plus one joining in portrait;
  - the phone menu settings;
  - countdown, 4-way split, the three camera modes and the shared layout;
  - a phone closed mid-race → "Waiting for…" → host's "Let a bot drive" → the phone rejoins and takes its kart back;
  - three races in a row with Race again and Change track, measuring memory and console errors.
- `scripts/dev/kart-explore2.mjs` (developer tool, not in CI): 3 phones, 8 phones plus a refused 9th, a phone joining on the results screen, the phone menu at 844×390, and a 2-lap time trial with the ghost.
- Server stress tests:
  - a fall hunt: 60 Skyline races plus 20 on each of the eight tracks, logging any kart that ends up more than 2 m below its road away from a gap;
  - an item stress run: 24 races where every kart, the leader included, is given and uses an item every 2 s (about 8,000 uses), checking for exceptions, NaN and pile-ups.

**Bugs found and fixed (each with a check that would have caught it):**
1. **Joining between races removed all the bots.** On the results screen, a new phone's join left only the phones, so the next race had 2 karts and the bots' cup points were lost. Bots now stay, and one gives up its place if the grid is full. Check: `tests/kart-client.test.ts` (late join keeps 8 karts and the bots' points).
2. **Auto-gas players could stall at GO.** Phones send full gas in the lobby, and the first packets after Start arrived in the countdown's first moments, which counted as "too early". The server now ignores the countdown's first 0.8 s for that, and the phone sends no gas outside races. Checks: a unit test (timed gas → START BOOST, early → TOO EARLY, none → nothing; FINAL LAP and finish) and kart-smoke asserts no TOO EARLY for auto-gas phones.
3. **Next race in a cup with a phone away moved the cup on and then refused.** Each retry skipped a track. Now the race starts, and a bot drives the missing phone's kart until it's back. Check: unit test.
4. **A phone that left the lobby blocked Start forever.** Phones away for over 30 s are now dropped (they can scan again). Check: unit test.
5. **Switching to the shared view swept the camera across the track from the old lobby position.** For a moment it flew through walls and the leader wasn't on screen. A camera that is idle or far from its goal now jumps there. Checks: unit tests on `easeCam` in the new `src/client/kartview.ts`, and the camera fallback (stays 1.5 m from the kart, not 25 % of a long line).
6. **The bumper camera trailed behind the kart at speed in split screen,** showing your own kart from above. Its eye now stays on the nose. Check: unit test.
7. **The lobby showed four identical split views.** It is one view now. **With 3 drivers, the fourth quadrant was empty;** it now follows the leader. Check: `viewIds` unit test; `kart-explore2.mjs` counts the views.
8. **In 3–4 way split, the minimap covered a quadrant's HUD.** The minimap now sits in the middle, and the right-hand quadrants' HUDs are mirrored to their outer edges. Check: `kart-explore2.mjs` asserts the minimap overlaps no place, lap or item readout.
9. **The phone menu ran off the bottom of an 844×390 landscape screen** (Gas, Set the centre again, Back hidden). It is now two columns. Check: kart-smoke asserts every menu control is on screen at 844×390.
10. **The menu/lobby camera orbited through scenery** (Skyline towers, the Stadium bridge). It now flies slowly along the road. Check: unit test that the lobby camera stays inside the barriers and above the road on all eight tracks.

**Checked and found working:**
- Cup and track pickers (Wild Cup hint, the track list hidden in cup mode, time trial offered for single player only).
- 4 phones with both grips; joining in portrait shows the "turn sideways" card, which goes away in landscape.
- The phone menu saves sensitivity, assist and gas per phone; pause is disabled in multi-driver races.
- Countdown on the TV and the start-boost hint on the phone.
- Drop → "Waiting for Dee's phone… 30 s" → Let a bot drive → rejoin reuses the saved steering and takes the kart back.
- Shared view with the leaderboard; 8 phones force the shared view; a 9th phone gets "All eight kart spots are taken".
- Results with 8 rows, Race again, and Change track to another track.
- Time trial: one kart, the ghost saved after lap 1 and shown on lap 2, and "Best lap" on the results.
- Music already checked (2026-11-25).
- No console or page errors in any run.
- **Memory:** heap 50–112 MB with no growth trend over 3 races; DOM nodes, name tags and camera maps stay constant.
- **Item stress:** no exceptions, NaN or pile-ups.

**Not fixed / still open:**
- The single fall on Skyline's garage spiral (2026-11-25) never happened again in 220 more races (60 + 160) with the fixes in place. Still unexplained; the fall-hunt script is noted here so it can be rerun.
- The 3–4 quadrant layout and late-join flows are covered only by the developer explore scripts, not by CI: they take several minutes.
- Nothing was tried on real phones, so real touch, haptics and orientation lock are unverified.

**Results:** `npm run check` passes (158 tests) and `node scripts/kart-smoke.mjs` passes (2 of 2 runs).

## Kart: track bug sweep and easier, more consistent driving (2026-11-25, owner request)

Checked headless only: bot races, a synthetic "player" that steers like a phone (150 ms reaction delay, small noise), unit tests and headless-Chrome screenshots. **Not yet driven by a person on a real phone**, so the new handling numbers are estimates to confirm with docs/DEVICE_TESTS.md.

**How the tracks were audited.** Every track was raced by 8 bots (with items) and by the synthetic player, logging:
- wall contacts and where;
- stalls (under 2 m/s for over 1.5 s);
- falls and where they happened;
- respawn spots;
- karts outside the barriers;
- checkpoints passed out of order;
- unfinished races.

Static checks covered road width, bend radius, pads, cubes, ramps, seams, LED boards and cameras. A fall hunt of 48 full races with items (6 per track, Rookie/Club/Pro), plus 25 more on Skyline, ended with no falls, no karts outside the barriers, no stalls and every race finished.

**Bugs found and fixed:**
- **Walls stopped karts dead (all tracks):** every tick of wall contact cut 10–30 % of the speed, so a kart touching a barrier ground to a halt. This showed as repeated wall hits on Frost Pass's hairpins and Skyline's spiral entry. Walls are now soft:
  - the push into the wall becomes a small bounce;
  - the kart turns to slide along the wall;
  - speed is lost once per contact (12 %, or 28 % head-on), and at least ~45 % is kept.
- **Frost Pass hairpins were 9–10 m radius:** karts hit the wall there every lap. Both switchbacks are now round, 14–16 m radius on the centre line.
- **Jungle Trail S-bend was 6–11 m radius:** reshaped to about 12 m.
- **Roads as narrow as 10.9 m (Beach boardwalk, Skyline, Frost, Jungle, Canyon):** every road is now at least 13 m (`MIN_WIDTH`). Bends tighter than 30 m radius get up to 4 m extra, eased along the track.
- **Falls at jumps (Beach pier, Jungle river, Skyline rooftops):**
  - A kart that reached a gap's lip slowly (after a hit or a bump) fell in. The launch check looked at the lip, not the gap the kart was already over. Any kart leaving the road over or just before a gap now gets at least 19 m/s and some lift.
  - A kart hit by an item mid-jump lost its speed in the air and fell short. Hits in the air now keep the kart's speed, and spinning only slows a kart on the ground.
- **Jumps on bends (Court Circuit's net jumps at 17–20 m radius, Jungle river at 24 m, Skyline at 43 m) landed wide:** in the air, the kart's direction now follows the road's curve.
- **LED boards cut off or crooked ("1 F" on Canyon Run, crooked or overflowing text on Stadium Eight):**
  - The text was snapped to a world axis, so on a slightly angled board it sank into the board or ran off it diagonally. It is now laid along the board at any angle.
  - The text is sized to fit the board width (`ledSize`).
- **Chase camera clipping into scenery (hairpins, walls, rock under Frost's switchbacks, buildings):** the chase camera is pulled in so it always stays over the road, inside the barriers (`cameraReach`). The TV-broadcast camera stays above any other part of the track near its post.
- **A dropped phone's kart could take 6+ s to stop:** it now brakes gently to a stop while waiting.
- **Not reproduced:** one fall on solid road on Skyline's garage spiral in an early audit run. It didn't happen again in 73 later races, so it isn't explained; watch for it.
- **Checked and found no problems:** checkpoint and lap counting, respawn positions, item cubes and boost pads (all on the road and over solid ground), karts outside the barriers, and flicker (`find-zfighting.ts`: 0 on all eight tracks).

**Driving changes (same handling on every track):**
- **Grip:** 9 → 13.
- **Steering:**
  - One turn rate at any speed above walking pace (2.0 rad/s at full lock); the old drop-off at high speed is removed.
  - A gentler steering curve (0.3u + 0.7u²).
  - Server smoothing of 70 ms (was 50).
- **Steering assist:** on by default, with a phone setting in Menu → Steering assist, saved per phone. Near the road edges it adds a light pull back toward the middle, at most 0.35 of full lock, fading out away from the edge. Bots don't use it.
- **Off-road:** 72 % of top speed (was 50 %, with 45–60 % on some tracks). The same on every track.
- **Surfaces:** ice is still slightly slippery (grip 0.82, was 0.6); dirt is 0.95 (was 0.88).
- **Bots:** unchanged levels; they gain the same grip and soft walls. In the synthetic-player runs, a non-drifting player finishes among the Club bots.

**Regression checks:**
- **New `tests/kart-tracks.test.ts` (8 tests):**
  - Road width, bend radius, no steps in the road surface except ramp lips, no accidental holes, pads and cubes on solid road.
  - LED text fits every board, and no other road passes through a board.
  - The chase camera stays inside the barriers and above the road at every 4th sample, also when the kart is turned ±40°.
  - Soft walls: 35° and near-head-on hits keep speed; steering into a wall slides along it.
  - The same yaw rate at 8, 15 and 23 m/s.
  - The assist pulls in from the edge, and switched off it doesn't.
  - A 7 m/s kart, and a kart hit mid-air, both clear every gap; a kart in a gap respawns on road just past it.
  - A full bot race with items on every track: no falls, no stalls over 1.5 s, checkpoints in order, at most 8 wall hits.
- `tests/kart.test.ts`: frost grip check updated; dropped-phone kart stops in time.
- `scripts/kart-smoke.mjs`: the test autopilot uses the new steering curve and steers into the bend while holding DRIFT. One earlier run had failed to start a drift; after this change it passed 3 of 3 runs.
- `npm run check` passes (145 tests) and kart-smoke passes. Screenshots of all eight tracks regenerated in `docs/screenshots/kart/`.
- bowling-smoke currently fails in its start-screen (hub) section, which is being changed separately in `hub.ts`; that isn't Kart code.

## Kart: eight tracks, each with its own road; music in Bowling and Kart (2026-11-25, owner request)

**Not yet tried on a real phone or a real TV.** Checked with unit tests, headless 8-bot race simulations and headless-Chrome screenshots (synthetic phones).

- **Eight tracks, two cups.** Classic Cup: Court Circuit, Neon Lanes, Beach Boardwalk, Skyline Rooftops. Wild Cup (new): Frost Pass, Jungle Trail, Stadium Eight, Canyon Run. The TV menu lists all eight for single races and time trials; Cup mode asks which cup. The lobby's track switch has all eight.
- **Each road is its own** (`road: { surface, kerb, barrier }` in `src/shared/kart.ts`, drawn in `kartscene.ts`):
  - Court Circuit: blue court surface with white court lines; blue/white kerbs; court fencing with a white top rail.
  - Neon Lanes: dark asphalt with glowing pink/cyan edge lines and violet dashes (wood on the bowling-lane section); glowing kerb lines; neon wall blocks.
  - Beach Boardwalk: wooden boardwalk planks the whole lap; rope-and-post kerbs; wooden railing.
  - Skyline Rooftops: concrete with a double yellow line and tar seams; yellow/black hazard kerbs; steel guardrail.
  - Frost Pass: glossy pale-blue **ice** with frost streaks; ice-block kerbs; snowbank barriers. Tyre grip 0.6, so karts slide wider; off-road 45 % speed.
  - Jungle Trail: **dirt** with two tyre ruts; rock kerbs; stacked log barriers. Grip 0.88; off-road 60 %.
  - Stadium Eight: a **hardwood arena floor** (boards along the road, blue painted borders, white centre line); painted kerb stripes; padded walls in Sportle colours. The crossing is a glowing **glass skybridge** with glass rails and a steel deck underneath.
  - Canyon Run: red **sandstone** with cracks; rock kerbs; boulder barriers.
- **Different layouts:**
  - Frost Pass: two switchback hairpins climbing ~15 m, a crest jump at the summit, then a long sweeping descent.
  - Jungle Trail: S-bends and a river jump (11 m gap over water).
  - Stadium Eight: a figure-8 whose second half climbs onto a bridge 7.5 m above the first.
  - Canyon Run: a 150 m straight with a 12 m canyon jump, a chicane on a raised plateau, and a split path across the infield.
  - Every track has its racing line, 12 in-order checkpoints, 3–4 cube rows, boost pads, a shortcut, a minimap and a start line on a straight.
- **Checks:**
  - `tests/kart.test.ts` now has 15 tests. New: every track is driven for two laps by the server with every checkpoint passed in order and lap times of 18–50 s; no two parts of any track overlap except the stadium's bridge crossing (asserted); all eight surfaces and barriers differ; the Wild Cup runs frost → jungle → stadium → canyon to the podium.
  - In an 8-Club-bot simulation, the new tracks lap in about 30–37 s with no falls.
  - `scripts/dev/find-zfighting.ts`: 0 coplanar overlaps on all eight tracks. That check covers axis-aligned boxes; the road ribbons and rotated kerb/barrier pieces are kept on separate heights by construction.
  - Screenshots of every track (chase, bumper, broadcast), split screen and the phone: `docs/screenshots/kart/`.
- **Music & sound in Bowling and Kart, the same as Pickleball.** `src/client/soundpanel.ts` gives both pages the Music button (cycles House / other styles / Off), Sound on/off and the **Music & sound** dialog (music style, music volume, sound effects on/off and volume). They use the same saved choices as Pickleball (`visual-music`, `pov-music-vol`, `pov-sfx-vol`, `visual-sound`), so a choice carries across games. House is the licensed `src/client/music/house.wav` via `findFiles()`; no new songs were added.
  - Browsers block audio until a tap or key, so music starts on the first one anywhere on the page. If the page was in the background, it picks up again when it comes back.
  - Checked in headless Chrome with autoplay blocked: before any click there is no audio context; after the first click the context is running and house.wav is playing, on both `/kart` and `/bowling`, and it is still playing in the lobby.
  - `npm run check` passes (137 tests) and the full `npm run test:browser` passes on this Mac (2026-11-25).
  - bowling-smoke now checks that music plays once the game starts. kart-smoke checks that it is still playing at the results, after a full race. Not listened to on real speakers or a TV browser.

## Sportle Kart (2026-11-24, third game in the hub)

Built from `docs/prompts/SPORTLE_KART.md`. **Nothing here has been tried on a real phone yet.** Every phone check so far used synthetic orientation/motion events in headless Chrome; steering feel, thresholds and delay must be checked with docs/DEVICE_TESTS.md (Kart section) on iPhone Safari and Android Chrome.

- **Hub:** a **Kart** card (original animated art: a kart on a winding road, a phone-wheel rocking) after Bowling, before "More soon". `/kart` is the TV, `/kart/phone` the phone. Pickleball and Bowling URLs and flows are unchanged (their browser tests still pass).
- **Server (authoritative, `src/server/kart.ts`):** a kart room is the same `Room` (pairing tokens, one QR, sessions, SSE/polling, rate limits, timestamp/sequence validation via `admitInput`) with a `kart` state. 120 Hz arcade driving: speed/accel/grip from three kart bodies (small differences), drift with slip and a 3-level boost, hop, off-road slowdown, wall bounces, ramps and jumps with gravity, gaps with a drone pickup (~1.5 s, put down past the gap), boost pads, kart-to-kart bumps (heavier pushes lighter; nobody gains speed), lap sectors (in order only), wrong-way detection, placings (finish time, then distance), results with points, 4-track cups, time trial. Button presses carry ids applied once (`hopId`, `itemId`, `flickId`, `shakeId`); a reloaded phone starts its ids again. Phones send steering at 40 Hz; the server smooths the latest value (50 ms).
- **Items** (all hits decided on the server): Dink Shot, Pin Bowl, Strike Bowl, Paddle Guard (+ flick to return), Spin Serve ×3 (tilt bends), Pin Fence, Turbo Tape ×3, Sweet Spot, Net Toss (+ shake to break free), Comeback Cannon (last two places), Crowd Wave, Ball Machine. Odds by place (`itemOdds`). Longest loss of control: 1.3 s tumble, 2 s net.
- **Bots:** follow a precomputed racing line (inside of corners), drift tighter corners (Pro most), use attack items on a kart just ahead and defensive ones when someone is close behind. Mild catch-up for bots only (−5 % top speed when far ahead of the best human, +4 % when far behind). In a headless 8-bot simulation, laps take ~25 s (Court Circuit, Neon Lanes, Beach Boardwalk) and ~35 s (Skyline Rooftops); Pro bots run 97.5 % of a human's top speed and only reach drift level 2, so a human with level-3 drifts can beat them (not yet confirmed by a human).
- **Tracks** (`src/shared/kart.ts`, shared so the TV draws exactly what the server drives on): Court Circuit (pickleball complex, two net jumps, scoreboard gantry), Neon Lanes (night city, a bowling-lane section with five sliding giant pins), Beach Boardwalk (sand verges, pier jump over water, boardwalk boost pads), Skyline Rooftops (two rooftop gaps, a 1.5-turn garage spiral, ramp road back up). Each: racing line, 3 cube rows, boost pads, a shortcut strip (slow surface, pays off with a boost or good drift), minimap, start line on a straight. **Zero-flicker check:** `scripts/dev/find-zfighting.ts` now also builds the four kart tracks: 0 coplanar overlaps on all four.
- **Phone (`/kart/phone`):** landscape wheel grip (tries `screen.orientation.lock` after the first tap; a "Turn your phone sideways" card otherwise), setup 01 motion → 02 centre (hold level) → 03 full left, full right (range) → ✓ Saved on this phone (next time only the centre). Steering = angle of "up" in the screen plane from deviceorientation (both long edges up read the same), dead zone 0.06, response curve, `ease()` time-based smoothing (45 ms). Gentle/Normal/Sharp and Automatic gas / Tilt to drive in the menu, saved per phone. DRIFT (left) and ITEM (right) thumb buttons, ❚❚ menu (pause only in a one-driver race), Android vibration / iPhone flash. Gestures: flick (≥13 m/s² along world-up, two readings within 0.12 s) and shake (four ≥15 m/s² jolts alternating within 0.9 s). Phone screen: place, lap, item icon, steering arc, drift meter, your callouts.
- **TV (`/kart`):** same renderer, capsule characters (seated, recoloured to the kart's paint), menus, Music & sound, comic callouts (DRIFT BOOST!, NICE TRICK!, FINAL LAP!, UP TO 2ND!, START BOOST!), 3-2-1-GO countdown with start boost/too-early stall, LED gantry boards with the top three, engine hum rising with speed, item/boost/hit sounds and a crowd roar at the finish, slow-motion finish replay, results/podium. Cameras: chase, bumper, TV broadcast. Split screen for local phones (2 side by side, 3–4 quadrants) or a shared leader view with a leaderboard (option; forced for 5–8). Drop → kart stops and waits ("Waiting for Sam's phone… 30 s") → bot drives → rejoining with the same phone takes it back. Time-trial ghost of the best lap saved in the TV browser's localStorage.
- **Tests:** `tests/kart.test.ts` (13 tests): steering centre/range/dead zone/curve/sensitivity in both landscape grips; the same tilt sequence at 60 Hz and 120 Hz gives the same steering (within 0.04); gestures (brisk steering triggers nothing; flick; shake); drift charge levels 0–3 and boosts; laps (sectors in order, a jump across the infield doesn't count, reversing over the line, wrong way, a server-driven lap with a lap time); shortcut strips clear of the road and shorter; placings with ties; item odds by place; every item's effect and duration (Paddle Guard block + return, Net Toss shake, cannon lands within 40 m behind); only phones in the race steer, malformed kart fields rejected, item ids applied once; drop → wait → bot after 30 s → rejoin takes the kart back; cup over four tracks with points and the podium; time trial setup; track checks. `scripts/kart-smoke.mjs` (in `npm run test:browser`): hub picker → Kart; two synthetic phones (one in each grip) join one room and finish setup; split screen; tilting a phone left turns its kart left on the server; drift + release gives a boost; an item is picked up and used; a lap is counted (1-lap race via `/kart?laps=1`); results shown on the TV. While racing, the test turns each phone like a wheel (synthetic orientation) with a small autopilot. `scripts/screenshots.mjs <dir> kart` shoots each track in chase/bumper/broadcast, split screen and the phone.
- **Steering delay (measured, loopback only):** from setting a synthetic tilt on the phone page to the server's steering (seen in the phone's own SSE snapshot) passing −0.2: **78–119 ms** over five runs on one Mac (phone smoothing + 25 ms send interval + server smoothing + 30 Hz snapshots). **Not measured over Wi-Fi, the tunnel or with real phones**, and not tilt-to-pixels on the TV. The TV extrapolates and eases kart positions for display only (it never changes the server's result). Don't call it instant until DEVICE_TESTS Kart step 12 is done.
- **Results on this Mac (2026-11-24):** `npm run check` passes (135 unit tests, 13 of them Kart). `npm run test:browser` passes in full (pickleball, ranked, keyboard, restart, bowling and kart smoke tests). An earlier run failed only because a leftover test server from an interrupted run held keyboard-smoke's port 31498; once it was gone, the suite passed. GitHub CI not checked (nothing pushed). Screenshots: `docs/screenshots/kart/` (every track in chase/bumper/broadcast, Court Circuit split screen, the phone controls), GPU headless Chrome.
- **Not done / limits:** online racing between households (rooms keep `display` per racer, so a second screen could join later); no real-phone tuning of the range factor (85 %), dead zone, gesture thresholds or drift arcs; sounds are synthesized tones (no recorded audio); the 3–4 player quadrant layout and the shared view were only checked by code and a 2-phone split-screen screenshot, not with 3–4 phones; cups and time trial are unit-tested but not browser-tested; the ghost isn't drawn as a full kart (a glowing marker).

## Public address: play.sportle.online (2026-11-25)

The game is served at **https://play.sportle.online** (and `sportle.online`) through a named Cloudflare Tunnel from the owner's Mac (setup in `docs/DEPLOYMENT.md`). The server and tunnel start at login via two LaunchAgents; the server runs on 127.0.0.1:3111 with `PUBLIC_ORIGIN=https://play.sportle.online` and its own `DATA_DIR`, rebuilding `dist/` on each start. It is only up while that Mac is on and awake. Render was not used: the owner's Render workspace was suspended for bandwidth. Checked from desktop Chrome: `/healthz`, the start screen (QR text says phones join at play.sportle.online) and `/kart` load over HTTPS. **Not yet checked:** a real phone scanning the QR through this address, the SSE stream end to end, or latency.

## GitHub CI is green (2026-11-24)

The GitHub Actions check had failed on every push: its runners have no GPU, so the 3D pages render in software at a frame every few seconds and the browser tests ran out of time. The tests now wait longer on CI only (`scripts/patient.mjs`: default waits 120 s, fixed waits ×4), a missed synthetic swing in the pickleball smoke test is retried on the next ball, and the ball-lock (camera centring) check is skipped on CI, with a printed note, when too few frames are drawn to judge it. On an ordinary machine every check runs as before. First green run: 1f7f88a (ball lock skipped there for first-person view: 1 frame drawn).

## Start screen: welcome intro and game picker (2026-11-23, owner request)

- `src/client/hub.ts`: a full-screen "Welcome to SPORTLE — Motion games with just your phone and a screen" intro (letters pop in, a phone swings at a TV), auto-advancing after ~4 s or on any key/tap, once per browser tab (`sportle-intro` in sessionStorage; `#test` skips it). Then **Pick a game**: a horizontal scroll-snap row of big animated cards (Pickleball, Bowling, a disabled "More soon"), the middle card raised and outlined; swipe, mouse wheel (one game per notch), ← → keys, ‹ › buttons or the dots move; Enter or clicking the middle card plays. The 3D arena keeps running behind it. Pickleball → the existing Offline/Online steps; "← All games" returns to the picker. Card art is original inline SVG. The intro text doesn't name any other console or brand.
- Checked in headless Chrome (bowling smoke): intro shows, a key skips to the picker, Pickleball is first, → selects Bowling, Enter opens `/bowling`, coming back skips the intro; pickleball smoke: "← All games" returns to the picker. Not checked on a real TV remote or phone browser.

## Bowling feel: hold to bowl, steadier reading, predicted trail (2026-11-23)

Owner report: "very inconsistent and hard to get a good bowl in". **Not yet tried on a real phone.**

- **Why it was inconsistent:** the swing's left/right reading set the ball's angle at up to 0.06 rad, which is ±1.1 m at the pins on a lane only 1.05 m wide, so normal sideways wobble in an underhand swing often meant a gutter. The release moment was guessed from the motion (a backswing, then a forward swing over a trigger speed), and wrist twist added up to a quarter of a full hook.
- **Hold to bowl (now the default):** the phone shows **HOLD TO BOWL** on your turn. Press and hold, swing back, let go going forward; the let-go is the release. The curve is locked when the button is pressed (the phone is still then, so the tilt reading is steady). Speed = peak arm speed from 0.45 s before the let-go to 0.11 s after it (`readHeld`, `HELD_AFTER` in `src/shared/bowling.ts`), so letting go 60 ms early or 120 ms late gives nearly the same ball. A let-go with no real swing doesn't bowl ("Swing your arm forward, then let go"). The swing-only release is still in Settings.
- **Steadier line and speed:** sideways readings under 0.25 count as straight (`lineFrom`), and the full sideways swing now moves the ball at most ~0.4 m at the pins (angle ±0.022 rad). From the edge of the approach a sideways swing can still gutter. Game speed range is 5–10 m/s (was 4.5–10.5). Wrist twist adds at most 0.12 of a hook (was 0.25), swing-only mode only.
- **Predicted trail:** the server traces a normal-speed ball from the bowler's spot with their current curve (`trace` in `bowlphysics.ts`) and sends it as `aim`. The TV draws it as glowing dashes on the lane; the phone draws it on a mini lane next to the curve indicator. While the ball rolls, the real path (`trail`) is drawn as a line in the ball's colour, kept until the sweep, so the two can be compared. The curve badge keeps the released hook while the ball rolls.
- **First-person view (owner request):** **View** / `V` now includes **First person**: the camera is the bowler's eyes on the approach (no body drawn for the bowler who is up), the ball shows in the bowling hand, low and to the side; on release the camera steps up and crouches to the foul line, then narrows onto the ball and the rack (fov 56° → 30°) and holds on the pins for the result. Strike replays still use the pin cam. Checked with screenshots of aim, rolling and result (headless Chrome, real GPU).
- **Tests:** new `tests/bowling-feel.test.ts` (6 tests: same swing at 60/120 Hz, early/late let-go, no-swing let-go, locked curve, sideways wobble stays on the lane, the trail ends where the ball really crosses). The bowling browser smoke test now bowls with the real button (pointer down → synthetic swing → pointer up) and checks the button is only on the phone that is up, that the predicted path is sent and bends with a tilt, and that the real path is kept. **122 unit tests pass.** All of this uses synthetic sensor data; the 0.25 dead zone, the 0.45 s/0.11 s window and the speed range are estimates to check with real bowls (docs/DEVICE_TESTS.md).

## Sportle Bowling (2026-11-22, second game in the hub)

Built from `docs/prompts/SPORTLE_BOWLING.md`. **Nothing here has been tried on a real phone yet.**

- **Hub:** the start screen shows **Pickleball** and **Bowling** tiles (a horizontally scrolling row, the start of a game hub). Pickleball's URLs and flow are unchanged (`#play` is the Pickleball tile); Bowling opens `/bowling`. The phone page is `/bowling/phone`.
- **Server (authoritative):** a bowling room is the same `Room` (pairing tokens, QR, sessions, SSE/polling, rate limits, timestamp/sequence validation, per-swing ids applied once) with a `bowl` state instead of the pickleball match. `src/server/bowling.ts`: lobby, bowling order (host reorder), whose turn it is (derived from each bowler's pinfall: lowest unfinished frame, in order), 120 Hz steps, result → sweep → next ball, practice mode, bots (Rookie / Club / Pro aim at the pocket with level-based noise, spare-shoot at what's standing), drop handling (wait ~30 s, then host Skip turn or Let a bot bowl that frame), rejoin to the same seat, late joiners at the next frame with optional handicap. Only the bowler who is up can release; other phones' swings are ignored in `bowlInput`.
- **Physics** (`src/server/bowlphysics.ts`): oil in front / dry back third (hook breaks late), skid → hook → roll, gutters, kickbacks, pit; pins are standing circles that topple into falling capsules (2D + tilt) with pin-to-pin and ball-to-pin impulses and a seeded scatter. Measured over 100 seeds: a hooked pocket ball at 8 m/s strikes ~70% (avg 9.6 pins), a straight pocket ball ~61%, head-on ~20% with many 7–8 counts, light hits ~41%; gutter balls knock nothing. Splits (e.g. 4-6-10, 7-10) happen from the collisions.
- **Scoring** (`src/shared/bowling.ts`): real ten-pin rules, 10th frame up to three balls, scoresheet marks (X, /, -), strike runs (DOUBLE, TURKEY…), split detection (head pin down and the standing pins in separate groups).
- **Phone:** join card (name, hand, outfit, ball colour) → 01 tap + hold to aim (upright, screen to the TV) → 02 two practice bowls (`learnBowls`: forward-swing direction, typical speed, left/right sign) → saved on the phone, Skip available. In play `BowlReader` needs a backswing, then reads the forward swing at its peak with `SwingCapture` (speed from peak rad/s with floor/cap, line from `swingPath` side, hook from tilt at release + wrist twist). Live curve indicator (STRAIGHT / SLIGHT HOOK / BIG HOOK) on phone and TV; thumb strip for the starting board; YOUR TURN buzz; Up next / Nth in line; pause; aim again / redo setup.
- **TV:** `BowlScene` extends the pickleball `Scene` (same WebGL2 renderer, lighting, shadows, bloom, characters with a new bowling-arm pose, name tags, sounds, music styles/files). Lanes: Neon alley (night, neighbouring lanes, neon), Championship (TV arena, stands, crowd), Rooftop (New York scenery), Beach (Hawaii scenery). Lathe-modelled pins, a ball with finger holes, masking unit LED board (flashes STRIKE), sweep bar and pin drop-in animations, pin-crash sound and crowd roar, classic scoresheet, turn banner with the curve indicator, km/h + mph + hook-in-boards readout, STRIKE!/SPARE!/GUTTER/SPLIT callouts, slow-motion pin-cam replay after strikes, winner card after frame 10. Cameras: behind the bowler, ball cam (cuts to the pin cam), broadcast. LED pixel font gained B W N G X D H M F Y, digits, / and -.
- **Checks run (2026-11-22, owner's Mac, Node 26):** `npm run check` **PASS** (typecheck, build, **116 tests**: 103 existing + 13 new in `tests/bowling.test.ts` covering perfect game/all spares/all gutters/10th-frame bonus balls, splits, turn order with 1–6 bowlers, drop/skip/bot-for/rejoin, late joiner, ignored swings from phones not up, one release per swing id, release reading identical at 60/120 Hz, gentle waves and no-backswing don't bowl, practice-bowl learning, straight vs tilted path, pocket strikes often / gutter knocks nothing, Pro bots outscore Rookies). `npm run test:browser` **PASS** including the new `scripts/bowling-smoke.mjs` (TV + two synthetic phones on one QR → setup → turns alternate → each phone armed only on its turn, a bowl from the other phone does nothing (that phone does not send it; the server-side rejection is covered by the unit tests) → tilted release shows a hook on the TV and hooks left → frame scored on the sheet). `node scripts/screenshots.mjs <dir> bowling` shot all four lanes in all three views (aim, roll, pins) with no page errors; `scripts/dev/find-zfighting.ts` now also checks the lanes: no coplanar overlaps in the bowling geometry (remaining hits are the existing NYC/Hawaii scenery ones).
- **Known:** the pickleball `scripts/browser-smoke.mjs` is flaky on this Mac (about 1 in 3 runs time out waiting for practice hits under SwiftShader). The untouched previous commit fails at the same rate, so it isn't caused by bowling; all other browser tests passed every run.
- **Still needs a real phone (docs/DEVICE_TESTS.md, "Sportle Bowling phone checks"):** whether the forward swing reads reliably as a release with the phone held screen-forward, the backswing requirement, the speed floor/cap (`BOWL_FLOOR` 2.5, `BOWL_TRIGGER` 4.5 rad/s, typical bowl ≈ 60%), whether tilt at release is a natural hook control (dead zone 6°, full hook at 40°), the practice-bowl left/right learning, and the TV-to-phone turn buzz. Not built: online bowling between households, ranked bowling, a ball-return animation.

## Implemented

- Real HTTP pairing/join with QR/manual room code, separate host/display/controller sessions, expiring pairing, reconnect tokens, and abandoned-room cleanup.
- **Per-display pairing:** every display (host or another household) gets its own pairing QR; a display can direct its phones to Team 1 or Team 2; the host can switch teams in the lobby; the start gate requires even teams.
- Phone permission UI, neutral orientation, two-swing calibration, live diagnostics, sensitivity, left-hand/screen orientation handling, and background/disconnect pause.
- **Arena redesign (user-directed; original design and branding):** full-screen dark arena with tiered crowd, ad boards with original pixel lettering, spotlight pools and depth fog (static geometry cached in its own GPU buffer); capsule mascots with face plates, shades, jersey stripes, team rings (white ring marks the covering player in doubles), bot antennae; contact bursts (extra flash on sweet-spot hits) and ball trail; cinematic menu camera with a cosmetic attract-mode rally (shown only on the menu, never as a match), lobby camera, broadcast match camera with lens shift beside the panel. Left-panel menu: wordmark, grouped On this screen / Online lists, bot level pills, Create game, keyboard/TV-remote arrows + Enter; lobby pairing card; collapsible panel during play; How to play dialog; fullscreen. Teams are now Blue and Red. Phone controller restyled to match.
- Practice feeds and swing-dependent contact; fixed-step authoritative physics and scoring.
- **Contact quality:** timing/position relative to the forehand side and contact height set shot accuracy; mishits go wide/long or into the net, amplified by hard swings. Human swing windows meet the ball at the best point within 120 ms.
- **Rules additions:** kitchen entry to play bounced balls; volley before both feet re-established outside the NVZ is a fault; time-bounded volley momentum; net-post strikes; ball striking a player. Far-team aim mirroring bug fixed (team 2's left/right was inverted; its paddle was drawn behind the character).
- **Bots:** same Input shape and rule path as phones; drives, rolls, third-shot drops, dinks, lobs, smashes; medium/hard move to the NVZ line; difficulty-scaled accuracy, patience and unforced errors; seeded deterministic RNG. Matches now finish (previously bot rallies never ended because shots could not land out).
- **Keyboard movement (user request):** WASD = this display's player 1, arrow keys = player 2; phones stay the paddle. Server-authoritative (`/api/move`, sequence-checked, host/display sessions only, mapped to phones paired by that display); manual mode starts on first key press; speed limit, own-side clamp, kitchen/momentum rules apply. Verified in unit tests and a headless-Chrome run with real key presses on the display page (D moved player 1 right, ← moved player 2 left).
- **Movement styles (user request):** per player on the phone: thumb pad (phone-only movement, facing-relative, validated `mx/mz/ctl` fields on the existing timestamped input), keyboard on the display, or auto. Display keyboard slots map only to keyboard-style players.
- **Camera views (user request):** third person (default), first person (body hidden, paddle mirrors phone), broadcast; V key / top bar / lobby; remembered per browser; keys camera-relative in player views.
- **Play again (user request):** host-only `/api/rematch` after `over`; same roster/mode, fresh score; result card on the display, status on phones.
- **Music (user request):** procedural Web Audio loop (no files); on by default after first gesture, toggle remembered; intensity rises in play.
- **Removed (user request):** ball-striking-player fault.
- Verified in headless Chrome (synthetic sensors, not a real phone): thumb pad shows during play; full solo match to 11–0; Play again resets to 0:0; first/third/broadcast views render; no page errors. Music output itself was not listened to (headless).
- **Tunnel fix (found during the owner's first real-phone attempt):** Cloudflare quick tunnels don't support SSE and cap in-flight requests at 200; stalled streams led to Cloudflare error pages that iPhone Safari reported as “The string did not match the expected pattern” when tapping Ready. The client now polls `/api/state` on trycloudflare hosts (or when SSE stalls), and non-JSON proxy replies produce a readable error. Verified with a full headless-Chrome match forced onto polling. `npm run tunnel` now waits for a registered connection, picks a free port, and ignores Cloudflare's API hostname.
- **Swing feel (owner feedback after first real-phone session):** forehand/backhand naming from contact side; sideways swing path (`side` input, validated) steers the ball, face angle fine-tunes; Swap left/right toggle and per-swing direction readout on the phone because the sensor sign for this grip is **not yet verified on hardware**; human error spread halved; auto positioning now goes to the post-bounce waist-height intercept on the forehand side (fixes players standing on top of the ball, and a drift that made them back away from it). Tests added (46 passing).
- **Pop-ups (owner request):** poor contact (quality < 0.55) pops up half the time instead of straying wide/long/into the net; `popup`/`popupAt` in the snapshot drive a display callout, target ring and phone alert/vibration; auto movement goes to the smash point (outside the NVZ); smash contact is taken immediately during the swing window and not penalised for height on pop-ups. Tests: pop-up shape, and auto-positioned downward swings smash ≥ 20/30 pop-ups (48 tests passing). Easy bot-vs-bot rallies got longer (easy bots don't smash); medium/hard matches finish with no side bias.
- **Slow bounce (owner request):** post-bounce ball time runs at 0.5× (`BOUNCE_TIME_SCALE`), so the bounce lasts 2× with the same height and path; documented as an assist. Test verifies 2× hang time and unchanged bounce height (49 tests passing).
- **Renamed to POVpickle (owner request)** across the UI, arena lettering, phone, page title, package and Render service; the GitHub repo name is unchanged.
- **Hosting readiness:** `render.yaml` blueprint (free plan, `/healthz` health check, one instance); public origin auto-detected on Render / Railway / Fly; per-platform client address (Render True-Client-IP, Fly Fly-Client-IP, Railway X-Real-IP, `TRUST_PROXY=1` rightmost X-Forwarded-For; headers ignored when running directly). Fixed: wrong room codes were never rate limited (404 came before the limiter); now 20 wrong codes/min per visitor → 429. Verified by a local production build booted with Render's variables (health, origin, create, per-visitor limits). Not yet deployed to a real Render account.
- **Real-phone feedback round 2 (owner):** left/right swing direction was reversed with the screen held as the paddle face. Default sign flipped, grip text now says the screen is the paddle face, and calibration gained a “swing to your RIGHT” step that learns the sign per phone/grip (stored on the phone; Swap switch still available). Browser smoke test sends a reversed “right” swing and checks the phone flips itself.
- **Lag (owner report, over the quick tunnel):** polling now uses three staggered pollers (5 → 15 updates/s at a 200 ms round trip, measured with a delay proxy); phone input allows two packets in flight and repeats each swing in three packets with a swing id the server applies once; display interpolation delay adapts to the arrival rate; unchanged DOM is no longer rewritten 30×/s. Real hosting (Render) uses the SSE stream at ~30 updates/s. Tests: 51 passing.
- **Movement test (owner request, round 3):** directions were still wrong on the owner's phone, so the phone now learns them: a four-swing test (right, left, up, down) records the peak rotation-rate vector of each swing in the device frame, derives side and up axes from the opposite pairs, and verifies opposites, axis separation and per-swing signs (redoing only the swings that fail). Works for any grip. Learned axes + sensitivity are saved on the phone and offered next time. After Ready the phone shows an in-game screen only (status, Pause, thumb pad, two-tap Redo). Aim now comes only from the learned swing side (paddle tilt no longer bends aim). Gentle/stronger calibration swings were replaced by the four-direction test; shot strength still varies with swing speed. Bounce assist changed to 0.8× speed (owner request). Tests: learned axes for three grips + rejection cases; smoke test drives the four-swing test with reversed left/right, checks the tester is gone after Ready and the profile is saved (52 passing). **Still unverified on the owner's real phone.**
- **Display latency (owner: first/third person felt delayed):** the display no longer renders 60–220 ms in the past. It extrapolates the ball (ballistic, ≤ 80 ms) and players (≤ 100 ms) from the latest snapshot's velocities and eases corrections out over ~70 ms; the first-person camera position now tracks instantly (look direction eases), third person tracks ~2× faster. At each contact every view pulls the paddle onto the contact point for ~0.25 s, so hits look the same in first person, third person and broadcast. The practice paddle mirror shows only in the lobby and broadcast view. Verified in headless Chrome (hits register identically in all three views); **feel not yet verified on the owner's machine.**
- **Swing reload (owner request):** players can swing again 0.2 s after their last swing (was 0.32 s), enforced by one shared `SWING_RELOAD` on the phone and the server; bots keep their own 0.5 s limit. Test added (53 passing).
- **Name tags (owner request):** each human player's entered name floats above their head in their team colour (blue/red), as HTML labels projected from the 3D head point every frame; hidden for your own player in first person and for bots. Checked in third-person and broadcast screenshots.
- **Split screen (owner request):** with two players on one screen and a player camera (third/first person), the display splits into left (player 1) and right (player 2) halves, each with its own eased camera, first-person paddle and name tags; broadcast stays a single shared view (V switches). Narrow halves use a straight-behind camera so the player stays in frame. Keys are fixed seats: **WASD = player 1, arrows = player 2**, applied only if that player chose keyboard movement, and camera-relative per half. Every phone has its own thumb pad. Verified with two real phone pages in headless Chrome: both pads visible; → moved only player 2 (relative to his own half), A moved only player 1.
- **Faster volleys and overheads (owner request):** attacking volleys (hit before the bounce) and smashes fly 1.75× faster (`VOLLEY_SPEEDUP`); dink and lob volleys keep their touch; a net-clearance check keeps the flatter ball over the net. Test added (54 passing); bot matches still finish with no side bias.
- **Swing strength sets ball speed (owner request):** forehand/backhand drives travel at a speed proportional to the swing percentage (`GROUND_MAX_SPEED` 12.5 m/s at 100%, scaled by strength^0.8); soft swings are slower, and dinks slow with lower strength too. Test added.
- **Ball slows in flight (owner request):** the ball is fastest off the paddle and loses 15% of its horizontal speed every 0.2 s (`BALL_DRAG`). Launches compensate so shots still land where aimed, capped at 3× the shot's average speed (`MAX_LAUNCH_FACTOR`); bot/auto-positioning predictions use the same slowdown. 56 tests passing; browser smoke passes; bot sims still finish both ways (solo hard 8–4, co-op hard 6–6). Feel on real phones is untested.
- **Consistent hitbox under lag (owner report: "hitbox still isn't consistent"):** players swing at what their screen shows, which runs behind the server (stream + phone network delay). Before, a swing arriving more than ~75 ms after the best moment missed outright, so the same swing hit or missed depending on that moment's lag. Now the server remembers each human's hittable moments for `LATE_GRACE` (0.22 s) and a late swing is played at the best of them (the ball is put back there), as long as nobody touched the ball and it hasn't bounced again since. A second bounce / ball leaving the area waits for that chance before the point is called. Early swings wait `EARLY_WINDOW` (0.25 s, was 0.12) for the ball; human reach 1.3 m (`HUMAN_REACH`, bots unchanged at 1.15 m). Sim (/tmp/sim/lag.ts, 40 practice feeds per timing): old 40/40 hits at 0–50 ms late, 0/40 at ≥100 ms; new 40/40 from 300 ms early to 200 ms late, average quality ≥0.94. Test added (57 passing); bot balance unchanged. Real-phone lag not yet measured.
- **Difficulty sets the hitbox (owner request):** the Difficulty picker (formerly "Bot level") now shows for every mode. Human reach is `HUMAN_REACH` × `HITBOX[difficulty]`: Easy 2.3× (≈3.0 m), Medium 1.6× (≈2.1 m), Hard 1× (1.3 m, the previous hitbox). Contact quality scales the same way, so a ball at the edge of a big hitbox is still a clean hit (fewer pop-ups on Easy). Bots keep their own reach; bot strength still follows the same picker. Test added (58 passing); browser smoke passes. Untested on real phones.
- **Maps (owner request):** Arena (original), Tokyo (neon streets at night, lattice tower, cherry trees, lanterns), Manila rooftop (sunset over the bay, palms, water tank), San Francisco rooftop (fog, red suspension bridge, pyramid tower, hillside houses), Central Park NY (grass, trees, pond, fence, skyline). Original low-poly impressions; no real logos or signage. Picked on the start screen (previewed live behind the menu), stored in the match (`map`) so every household's screen shows the same court. Per-map sky, fog and light (`src/client/maps.ts`).
- **Nicer Tokyo and New York (owner request):** Tokyo is now a sakura avenue — two rows of cherry-blossom trees down each side of the court plus more behind the baselines (kept out of the camera's line), petals carpeting the plaza and drifting down over the court (animated), red torii gates framing both ends, and a five-tier pagoda on the skyline. Central Park has a solid wall of buildings along all four park edges (some with rooftop water tanks), ~160 taller towers behind, and a row of very tall thin glass towers to the south; trees kept closer in so the skyline shows. View distance raised (far plane 220 m, park fog pushed back). Static scene sizes: Tokyo ~67k triangles, Central Park ~102k.
- **Ranked matchmaking with RR (owner request):** Online → Ranked 1 v 1 / Ranked 2 v 2. A screen opens its own ranked lobby, pairs its phone (1v1) or one/two phones (2v2: queue alone or with a friend on the same screen), then Find match. The matchmaker (`src/server/ranked.ts`, ~1/s) pairs households whose ratings are within a window that starts at ±100 RR and widens 10 RR per second of waiting (max ±800); 2v2 keeps parties together and balances team averages. A match room is created, every screen's and phone's existing session is copied into it and clients switch rooms by themselves (`state.moves`), the match starts when every phone is live, and at the end each household returns to its own lobby, still paired and ready. Ratings: Elo on team averages, K = 32, start 1000 (`src/server/ratings.ts`); identity is a random key kept on the phone (only a hash is stored). Ranked uses the standard (Hard) hitbox. A player gone 60 s mid-match forfeits; a match whose players don't all arrive within 60 s is cancelled without rating changes; manual pauses in ranked last at most 60 s. Leaderboard (top 20) in the ranked lobby. **Ratings are saved to `DATA_DIR/ratings.json` (default `./data`); Render's free plan has no persistent disk, so ratings reset whenever the server restarts or redeploys** — add a Render disk (paid) and set `DATA_DIR` to its mount path to keep them. Tests: server unit tests (1v1 match + rating + return, widening window, 2v2 party + solos, forfeit, Elo) and a real-browser ranked 1v1 with two separate homes (synthetic sensors). Not tested with real phones or real strangers yet; no anti-cheat beyond server-side physics/inputs.
- **Phone controller clean-up (owner report: text pop-ups, "Undo Typing" back, bigger thumbstick):** after a typed join the controller reopens as a fresh page (iOS keeps undo history per page), and a page that already has a seat never shows the text fields; no text selection / long-press callouts / look-up pop-ups anywhere on the controller, data detectors off (`format-detection`), and extra explanatory text removed from the in-game card. Thumbstick is now 300 px (owner request; capped at 80% of a narrow screen's width, was 150) with a 112 px knob. Untested on a real iPhone.
- **Outfits (owner request):** Classic jersey, Ball cap, Sweatband, Chef, Astronaut, Cowboy — chosen on the phone's join screen (remembered on the phone), drawn on top of the team-coloured body so teams stay readable. Bots wear Astronaut / Sweatband; the menu court cycles outfits.
- **Start screen (owner request):** big Play button → Offline (this screen) / Online (other homes) → mode list, map, difficulty, Create game. "Change mode" / "Leave court" return to the mode list.
- **No "Undo Typing" while swinging (owner report):** iOS offers Undo Typing on a shake after text entry; after joining, the phone removes its typed-in fields (values kept in memory). Players can also turn off Settings → Accessibility → Touch → Shake to Undo. Untested on a real iPhone.
- **Pausing and reconnecting (owner report: "pausing crashes", "hard to reconnect"):** a phone dropping out (locked screen, app switch, lost signal, reload) no longer un-readies it or sends it back to setup. The match pauses (`pauseReason: "drop"`) and resumes by itself after a 3-second countdown once every phone has a live paddle again. A manual Pause (big screen or any phone; the phone button toggles Pause/Resume) waits for Resume; Resume never errors — if someone is missing it hands over to the automatic resume. A reloaded phone retakes its seat automatically and needs one tap (Enable motion controls) to be back in with its saved swings. Streams that go quiet are reopened (3.5 s stall watchdog). Server: SSE write errors are caught, and `uncaughtException`/`unhandledRejection` are logged instead of stopping the process. Note: every GitHub push redeploys Render, which restarts the server and ends games in progress. Tests: unit + real-HTTP four-phone drop/auto-resume + browser reload → one-tap rejoin → auto resume. 58 passing; untested on real phones.
- **Pickleball-style ball (owner request):** the ball is now optic yellow with 40 round holes (evenly spread, like an outdoor pickleball) and the holes roll with the flight. Generic look only: no brand names or logos. Checked in a close-up headless-Chrome screenshot.
- **Ball lock camera (owner request, replaces the swing look):** in first- and third-person views (every mode, split screen and each household's screen) the camera keeps the ball in the centre of the view, the same way every time. It eases off only when the ball is behind the player or right at their eyes (where following it would spin the view), and looks down-court between points; lobs/feet are clamped so the view never tips too far. Measured in headless Chrome during a practice rally: ball 0.5° (first person) / 1.8° (third person) off centre at the median. The VR-style swing look (camera turning toward each swing) was removed because it made the view feel random. Not yet judged on a real screen.
- **Choose your side of the split screen (owner request):** with two players on one screen, either phone can pick Left or Right (in-game card), or the screen's "⇄ Swap sides" button swaps them (lobby and key hints). The left half always goes with WASD and the right half with the arrow keys. Stored per screen in `state.swapped`, kept for rematches. Test-covered through the server helpers; untested with real players.
- **Timing spark (owner request):** every human contact shows a big spark — green for a clean swing that clears the net (brighter double spark on the sweet spot), red for a mistimed one that pops up or goes into the net. The server decides it at contact (`state.timing`: great/good/early/late) by running the real physics on a copy of the ball, so the colour always matches what the ball then does (test: 400 varied contacts, 0 disagreements). Early = the ball was still in front of you, late = it was behind. The phone shows "Great timing / Good timing / Too early / Too late" for 1.3 s and buzzes on a red one.
- **Comic timing pop-ups (owner request, "KABOOM!"-style; replaced by the timing callout on 2026-11-19):** with the spark, a small comic starburst (jagged star, thick black outline, drop shadow, slanted chunky lettering) pops up just above the contact point for ~1.1 s: yellow with red **EARLY!** / **LATE!** for a mistimed swing, green with white **GOOD!** / **GREAT!** for a clean one. In split screen only the hitter's half shows it. Original drawing (CSS/SVG), no copied artwork.
- **Fancy map (owner request; built as a UC Berkeley Haas courtyard, renamed "Fancy" by the owner, internal id `haas`):** a paved hillside courtyard ringed on three sides by gabled wings in the Haas style — cream walls with brick-red bands, many-paned windows, steep slate roofs with dormers, covered timber walkways — a corner tower with a copper pyramid roof, terraced steps up the hill, a modern glass block (Chou Hall-style), the stadium bowl next door, the campus clock tower in the distance, blue-and-gold banners and eucalyptus on the hills. An original low-poly impression; no logos, lettering or signage.
- **Music styles (owner request: house music, no vocals, and a choice of backgrounds):** the top-bar Music button cycles House (default) → Chill pop (the original loop) → Synthwave → Lo-fi → Off, remembered per browser. All synthesised live with Web Audio (`src/client/music.ts`): House is 124 BPM four-on-the-floor with off-beat open hats, claps, rolling off-beat bass and filtered chord stabs that pump with the kick; Synthwave 100 BPM saw bass, gated snare, arpeggio; Lo-fi 78 BPM swung beat, soft electric piano and vinyl crackle. Levels trimmed so styles play at similar loudness. Checked by rendering each style offline in Chrome: House pulses every 0.48 s (≈125 BPM), Synthwave every 0.6 s (100 BPM). Listening test on real speakers is up to the owner.
- **Point pause, ball marks, 1v1 receiving side, player serves, new maps and gear (owner requests, Nov 18):**
  - After every point the game enters a 2-second `point` phase: the ball keeps flying, bouncing and rolling (it can sail well past the baseline) before players reset. Bots then serve after 1.5 s.
  - When a landing ends the rally (`Out` or `Service court fault`), a dark ball mark with a pulsing red ring is drawn where it touched down, until the next serve.
  - Singles: the receiver is always placed diagonally from the server (positions follow the server's score; before, each side followed its own score and could end up straight across).
  - Players now hit their own serve: the server's phone shows a Drive / Roll / Slice picker and the next swing serves. Swing strength sets depth/pace, a sideways swing steers, harder serves are less exact. Roll = topspin that dips and kicks forward off the bounce; Slice = curves sideways back into the box and breaks further after the bounce. Bots pick serves themselves (easy bots only drive). Legal feet and the low underhand contact point are still generated. There is no auto-serve fallback for humans.
  - Maps: New York rooftop at night, UC Berkeley, UCLA and USC campus impressions (school colours and generic campus-style buildings; no logos, mascots, seals or lettering).
  - Custom gear on the phone's join screen (remembered on the phone): paddle colour (8), shoe colour (6), eyewear (3). Cosmetic only; validated/clamped on the server.
  - Tests: new `tests/serve.test.ts` (diagonal receiver at several scores, human serve waits for the server's swing, each serve type lands in the diagonal box at 25/60/100% power, out ball → mark + 2 s pause with the ball travelling on, gear validation). The four-phone HTTP test now swings to serve and stops its background swings before the jitter checks (they could collide with the 15 ms input gate). A headless-Chrome run confirmed the serve picker, a slice serve, a bot return and gear reaching the server; screenshots of all new maps were reviewed. Not tried on real phones.
- **Hit and bounce sound effects (owner request):** the big screen plays a synthesized paddle "pock" on every contact (louder/brighter for faster or cleaner shots) and a duller "tock" whenever the ball lands (louder for faster-falling balls, including a landing that ends the rally as a fault). Generated live with Web Audio from the existing 30 Hz snapshots (no audio files); the old per-shot beeps were replaced, fault/out tones kept. Sound is now on by default and remembered per browser (top-bar "Sound on/off"), starting on the first click/key like the music. Verified in headless Chrome that hit and bounce sounds fire in rally order; not listened to on real speakers or phones.
- **Renderer upgrade (owner request, "lit TV arena" look, 2026-11-19, milestone 1 of 5):** new native WebGL2 pipeline in `src/client/renderer.ts` (no engine, no dependencies). Every primitive now carries a real normal (flat for boxes, smooth for blobs) and a material (specular, emissive, reflective, pattern). Per-pixel lighting: hemisphere ambient + directional key light + up to four spotlights, Blinn-Phong specular and a Fresnel rim; soft shadows from a 2048 (High) / 1024 (Medium) shadow map with 3×3 PCF for players, paddles, ball, net and scenery; planar court reflection (mirrored scene at half resolution, softened) on High; HDR (RGBA16F) target → bloom (downsample/upsample chain) → ACES tone mapping → vignette → FXAA. Additive light shafts under the arena/night spotlights. Arena is now a deep red carpet (speckled) with glowing LED board lettering and LED edge strips; night maps get glowing windows/neon and floodlights; day maps get sun + sky light with real shadows. **Graphics** button in the top bar: Auto (default; starts High, steps down after ~3 s of slow frames, steps back up after ~10 s of smooth frames — a level that was too slow isn't retried for a minute; throttled frames from a hidden/covered tab are ignored) / High / Medium / Low, remembered per browser. Fallbacks: Low = single forward pass straight to the canvas (lighting kept, no shadows/post); without WebGL2 the same lighting runs on WebGL1 (`?renderer=basic` forces this for testing); if float buffers or framebuffers fail it drops to the direct path. Before/after screenshots: `docs/screenshots/renderer/` (made with `node scripts/screenshots.mjs <dir> [maps]`, real GPU, synthetic phone). Measured only on the owner's Mac (Apple M5, headless Chrome, 1440×900): 60 fps on all five maps checked at High, ~4 ms CPU per frame; WebGL2 Low, Medium and the WebGL1 fallback all render (screenshots checked); the smoke tests also pass under SwiftShader. **Not measured on a typical/older laptop or on Windows/Intel GPUs** — Auto quality is the safety net there.
- **Shot trails, hit effects and timing feedback (owner request, milestone 2 of 5):** `src/client/effects.ts`, drawn as additive glow geometry and bloomed. Camera-facing comet ribbon behind the ball (wide halo + hot core), coloured and sized by the shot: fire with embers for smashes and drives ≥ 58 km/h, cool cyan for touch/backspin shots (dink, slice, chop, drop, reset, block), warm white otherwise; length grows with speed. Ball glow, a coloured ring flash at every contact (orange PERFECT, white GOOD, red EARLY/LATE, team colour for bots), fading floor rings where the ball bounces (red when out). Special effects tied to real shots: lightning sparks on smashes, an ice-crystal burst on slices/chops, a ring shockwave + sparkles on PERFECT. PERFECT by a player on this screen also triggers radial speed lines, RGB split and a brief flash in the post pass, a 75 ms hit-stop and a camera punch (smaller punches on ordinary hits). After every human hit the display shows a bold italic callout ("PERFECT ROLL", "GOOD DRIVE", "LATE DINK", plus "POPPED UP"/"INTO THE NET" when mistimed) over a slim EARLY ↔ LATE meter with an orange sweet-spot zone, a needle at the contact timing and the ball speed in km/h (game speed, not a real measurement); in split screen only in the hitter's half. This replaces the comic EARLY!/LATE!/GOOD!/GREAT! pop-ups and red/green sparks. "RALLY n" counter top right (orange from 8). Server: `Match.timing` now carries `kind` perfect/good/early/late, `offset` (−1 early … +1 late), `kmh`, `stroke` and `why`; early/late still happen exactly when the shot pops up or finds the net (the existing 400-contact agreement test still passes), and perfect additionally requires contact quality > 0.85 and the needle inside the ±0.3 zone (new test). The phone now says e.g. "✓ Perfect roll · 47 km/h". The menu's cosmetic demo rally cycles fire, lightning and ice effects. Checked in GPU headless-Chrome screenshots of real practice hits (synthetic phone) and the menu demo: `docs/screenshots/effects/`. Not judged on a real TV/phone.
- **Scoring celebrations and match presentation (owner request, milestone 3 of 5):**
  - Server: `Match.rules` (game to 5/7/11 with win by 2, 1 game or best of 3, warm-up on/off, bot style), `games`, `gameWinner`, `warmupLeft`, `introUntil`. Validated with `cleanRules`; set at create or by the host in the lobby (`/api/rules`, host-only, lobby-only, refused in ranked — ranked always plays 11, one game, no warm-up, Hard). Best of 3: a game win pauses 3.5 s, then a fresh 0–0 game with the losing team serving. Warm-up: 10 human contacts with no scoring (the bot side serves/feeds; faults just re-serve), then the match starts at 0–0 with its own intro. Match intro: serving waits 2.6 s (`INTRO`) after Start and after a warm-up. Bot styles: attackers hit ~0.12 harder, drive the third ball and push to the kitchen even on Rookie; defenders lob net-rushers, reset/drop more, hit softer and stay back. Opponent Rookie/Club/Pro = the existing Easy/Medium/Hard (bot skill + human hitbox). Tests: new `tests/match.test.ts` (9 tests: rule validation, game to 5, win by two, best of three incl. pause and serve, intro holds the serve, warm-up never scores and hands over to a 0–0 game, bot style differences, lobby-only/no-ranked rules, keyboard flag); serve tests now wait out the intro. 80 unit tests pass.
  - Display: Scoreboard and pills, POINT!/GAME!/MATCH! banners, confetti over the winners (bigger for games/matches), winners cheer (arms up and hop), crowd-roar sound, short camera move toward the winners; slanted "YOU vs …" intro with a close-up on the opponent and a swoop to the play camera; warm-up toast. The existing 2-second point pause is unchanged.
  - Lobby: Option rows (Opponent, Style, Game to, Match, Warm-up), ✓ PAIRED tile with checklist, compact lobby (play-time controls appear once the match runs). "Use the keyboard instead" seat (`src/client/keyboard.ts`): a normal controller session joined with this screen's pairing token, sequenced/timestamped inputs flagged `kb`; new `scripts/keyboard-smoke.mjs` (part of `npm run test:browser`) claims the seat, readies, starts and serves with Space in real Chrome. Optional face photo from the screen's camera (oval guide, preview, "Use a drawn face"), stored only in that browser's localStorage and drawn as a texture decal on this screen's player 1 — never uploaded; other screens see the drawn face. Checked with Chrome's fake camera in headless Chrome.
  - Screenshots: `docs/screenshots/presentation/`. Not checked: real TV, real camera faces, real phones, listening to the crowd roar.
- **Paddle control (owner request, milestone 4 of 5):** `classifyShot()` in `src/server/engine.ts` picks the shot from the paddle face angle (pitch), swing path (direction) and swing speed (strength), plus ball height and where the player stands: smash, lob, slice / chop (backspin), block (volley) / reset (after the bounce), dink (near the kitchen) / drop (from the back), roll / topspin drive, drive. `SHOTS` gives each its depth, pace and spin; launches now account for spin so shots land where aimed while the arc changes (topspin higher and dipping, backspin flatter), and the first bounce applies the spin (topspin kicks forward and stays a little lower, backspin skids low and checks up). Touch shots (dink, drop, block, reset) are never sped up as volleys. New optional input `face` (1 = phone screen toward the TV = forehand, −1 = back toward the TV = backhand), validated on the server and used to name the stroke; the phone starts sending it in milestone 5. Display: a large two-sided paddle (rounded face, bright hitting side with a stripe, white sweet-spot ring on the back, team-colour glowing edge, grip) that follows the phone's pitch/roll/yaw in third person (1.6× scale) and first person (closer, lower right); ball-lock camera unchanged. Tests: new `tests/shots.test.ts` (11 tests: classification table; per shot type spin sign, apex/net clearance, landing zone and bounce — topspin kick vs flat, slice/chop skid vs flat, lob height/depth, smash speed, dink in the kitchen, drop short, block/reset soft and short; forehand/backhand from `face`; and 280 varied contacts across shot types where the timing verdict matches the real outcome with 0 disagreements). One gameplay test now expects "drop" for a gentle swing from the baseline. 91 tests pass. Bot simulations (8 seeds × Rookie/Club/Pro × 3 styles): Club and Pro matches finish with no side bias and each style shows its own shot mix; Rookie-vs-Rookie bot matches never end — **this was already true before this change** (checked on the previous commit), it only affects bot-only simulations, not humans vs a Rookie bot. Not felt on a real phone.
- **Phone setup redone in 4 steps (owner request, milestone 5 of 5):** header "POVPICKLE · PADDLE · P1 · ● LIVE · n MS" with the tick ruler; 01 Allow motion (PLAN/SIDE diagram, ALLOW MOTION, WELCOME BACK + "Set up my swings again" when a profile is saved); 02/04 Aim (hold flat like a TV remote, HOLD TO SET with a 20-segment bar that fills over ~1.2 s only while the phone is flat and still — sets "toward the screen"); 03/04 three forehands (live SWING SPEED gauge 0–30 rad/s with the swing threshold mark and a needle, three dashes + "WAITING FOR A SWING" / "SWING n OF 3 ✓ · x RAD/S", a segmented bar for the last swing, "Swing at your normal rally pace", REDO LAST / NEXT); 04/04 three backhands (turn the phone over, top-down diagram, REDO LAST / FINISH). Mirrored for left-handers. New math in `src/shared/motion.ts`: `aimFrom`, `paddlePose` (face angle open/closed, yaw, roll, and which side faces the TV → `face` = forehand/backhand, sent with every input), `swingPath` (rotation rate → ω × toward-screen → left/right and up/down path), `learnSwings` (left/right sign correction, forehand-face correction, typical swing speed → sensitivity so it's a ~60% shot; refuses swings it can't tell apart). Saved as `pov-paddle`. Reload/rejoin: WELCOME BACK → Allow motion → HOLD TO SET → back in (aiming is needed again because iOS motion headings restart with the page). Connection trouble only changes the small header status, the diagrams scale inside their boxes, iOS fixes kept (no typing fields after joining, no selection/callouts), big touch targets (72 px buttons). The old four-direction movement test code remains only as a fallback path in `MotionFilter` (used if no aim is set). Tests: new `tests/setup.test.ts` (6 tests with synthetic orientation/rotation: aim, pose for forehand/backhand/open/closed at several headings, swing path directions, learning incl. reversed phones and left-handers, refusals, filter end to end); new shared test driver `scripts/phone-setup.mjs`; `browser-smoke` now does the full 4-step setup (with a phone that reads left/right reversed, which the setup must learn), practice shots (now "Forehand roll"/"Forehand topspin"), reload → welcome back → auto resume; `ranked-smoke` and `screenshots.mjs` use the same setup. 97 unit tests + 3 browser smoke tests pass. Screenshots: `docs/screenshots/phone/`. **Nothing here has been tried on a real iPhone or Android phone** — sensor axis conventions, gauge readings, the aim hold and the learned swing feel need real-device checking (see docs/DEVICE_TESTS.md).
- **Fixes after the owner's feedback (2026-11-19, after the merged "Favor low topspin rolls over accidental lobs" PR):**
  - Phone setup "glitchy, keeps asking to redo, slow to start": (1) a race sent a just-finished phone back to aiming — the phone marked itself ready before the server's snapshot did, and the next snapshot read as "un-readied"; now only a ready → not-ready change the server itself reports (more than 3 s after Ready) does that. (2) A forehand's backswing counted as its own swing in the opposite direction, which cancelled the left/right reading and triggered "looked the same, redo"; setup swings now collect the peak over 350 ms (backswing + swing = one swing) with a short quiet time after each. (3) `learnSwings` never asks for a redo any more: it votes on swing directions (one odd swing can't flip it) and falls back to the standard left/right and face when unclear. (4) HOLD TO SET takes 0.8 s, allows more tilt/shake, and a wobble slows the bar instead of restarting it. The synthetic setup driver now includes a real backswing; tests updated.
  - Lobs: the merged PR already made lobs rare (very open face + steep upward swing) and most upward swings rolls (low, ≤ 0.82 s flight); lobs are now also lower (~2.7 m apex instead of ~4.7 m, still deep). The PR had left 3 shot tests failing against the old rules; they now test the new behaviour (a fairly open upward swing is a roll; topspin is low; lob apex 2.3–3.2 m). Bot sims (Club/Pro): rolls/topspin dominate, lobs ~0.5% of shots, matches finish.
  - Maps: the court-area ground layer sat exactly at the maps' path height (−1 cm), so paths flickered in jagged patches (Berkeley, UCLA, USC, Central Park); it now sits at −3.5 cm between lawns and paths. Camera near plane 0.1 → 0.3 m for ~3× depth precision on distant scenery. Shadows fade out at the shadow-map edge (no hard line) and cover more (±18 m). Satin court finish and a softer sunset sun to remove the white glare on Manila/USC. All ten maps re-screenshotted.
  - 97 unit tests + 4 browser smoke tests pass. Not tried on a real phone.
- **Spotify playlist music (owner request, 2026-11-19; removed again at the owner's request the same day — player, styles and the CSP frame-src exception are gone):** "Music: Spotify" in the top-bar cycle shows the official Spotify embed player (bottom-left) for a playlist/album link pasted via "Change playlist"; Hide keeps it playing off-screen; picking another music style unloads it (stops it). CSP gains `frame-src https://open.spotify.com` only. Songs are streamed by Spotify, not copied into the game. Checked in headless Chrome: the embed loads the playlist's track list, unloads when switching away, no page errors; it showed "Preview" because that browser wasn't signed in to Spotify (full tracks need a Spotify login in the screen's browser). Not listened to.
- **Setup made straightforward + swings need effort (owner request, 2026-11-19):** three steps — 01 aim (the hold button's first tap turns motion on, then press and hold), 02 three forehands, 03 three backhands — each moving on by itself ~0.9 s after the third swing (REDO LAST still works); the separate Allow-motion screen and NEXT/FINISH taps are gone. Swing effort now comes from rotation speed in rad/s: nothing below 3 rad/s, a swing counts from ~6 rad/s (`SWING_FLOOR`, `SWING_SPAN`, `SWING_TRIGGER` in `src/shared/motion.ts`), full power at ~16 rad/s (a hard swing). Setup no longer learns a softer "swing feel" (old saved profiles fall back to the standard effort); the in-game slider ranges 0.6–1.6. Setup gauge threshold mark follows the new trigger. Tests: new effort test (250°/s doesn't count, 420°/s does, 500°/s is well short of full power, 950°/s is full), swing tests and synthetic drivers use firmer multi-sample swings; the smoke test's ball-lock frame minimum lowered (SwiftShader draws ~10 frames in the window; the lock itself measured 0.7°). 98 unit tests + 4 browser smoke tests pass. Not tried on a real phone — the effort levels (6 / 16 rad/s) are estimates to tune with real swings.
- **Supplied music files (owner request, 2026-11-19):** support for a licensed music file the owner supplies: `src/client/music/<style>.<mp3|m4a|ogg|wav>` makes that style play the file on loop through Web Audio (menu ~0.55, match ~0.85 gain, eased), falling back to the synthesised loop when absent. Server: `/api/config` lists the files; static audio gets the right MIME type, HEAD support, byte-range (206) responses and a day of caching. Checked with a synthetic test tone in headless Chrome: listed in config, 206 range responses, playback advances and loops, switching style pauses it and starts the synth; tone removed afterwards. House now plays `src/client/music/house.wav`: a 59.4 s instrumental loop (owner request: "only the beats, no lyrics") cut from LOSTBOYJAY – "COULD BE WRONG (Edit)" — decoded in Chrome, tempo 129.2 BPM (exactly 81 920 samples a bar), vocal sections identified from spectrograms (sustained/gliding harmonics in the verse and breakdown; the drops are kick- and synth-led), drop bars 40–55 + 72–87 joined on the bar grid with 12 ms equal-power crossfades, including the loop seam; 16-bit stereo WAV, 10.5 MB. Music files now loop sample-accurately through a Web Audio buffer source (no gap at the loop point). **Lyric-free was judged from spectrograms, not by listening — the owner should listen to confirm.** Used with the artist.s written permission; credited in How to play and `src/client/music/README.md`. **Music & sound settings** (owner request): a top-bar panel with music style/Off, music volume (a final gain stage after the synth and the file), sound effects on/off and sound-effects volume (a gain stage all hit/bounce/crowd sounds go through); saved per browser; the separate Music and Sound top-bar buttons are hidden (their logic stays behind the panel). Checked in headless Chrome: volumes apply live to the playing file, the effects toggle mirrors the old Sound button, Off stops the file, all settings survive a reload.
- **Cache headers (2026-11-20):** pages, JS and CSS are now sent with `Cache-Control: no-cache` (always revalidated after a deploy); audio keeps a day of caching. Correction: the "old music.js" seen while checking the loop on Render was the check browser never reloading (only the URL hash changed), not proven browser caching; with a fresh load the live site ran the new code (59.44 s loop, looping). The header change is a precaution.
- **Map glitches, second pass (owner report, 2026-11-20):** new developer check `scripts/dev/find-zfighting.ts` lists visible coplanar overlapping faces per map (same-facing faces at the same plane, not sealed inside another solid). Fixed: palm trunk segments (UCLA, USC) shared faces → alternate thickness; the two crossing window bands on every building had identical tops/bottoms → second band slightly shorter; neighbouring buildings' window rows lined up (Tokyo, Central Park) → a fixed per-building height offset from its position (same rows and random picks, so layouts are unchanged; box counts identical); Manila/SF horizon water shared the ground slab's edges → 0.4 m narrower. Remaining: one hidden overlap inside the stepped NYC spire and a 0.2 m² sliver between two USC palms. Floor "wash": the planar reflection used the sky colour where nothing was reflected, which whitened the court at low angles on sunny maps → the mirror pass now clears to black; reflection strength and grazing Fresnel are capped; specular highlights are capped (0.32) so a low sun or spotlight can't wash the floor to white; daytime courts are matte (spec 0.1, reflection 0.08) while the arena and night maps keep the satin, reflective court. All ten maps re-screenshotted from first person, third person and broadcast.
- **Phone setup fixes, saved-swings note, 12 new maps, swing consistency (owner request, 2026-11-21):**
  - Setup (owner report: "still buggy/broken on phone"): setup swings now count from ~4 rad/s, below the in-game shot threshold, so a careful setup swing is never ignored. Ready is retried until the server confirms (up to ~10 s) instead of failing silently on one dropped request. A **Skip: use standard swings** link on the forehand/backhand steps saves the standard profile and goes straight in. Aiming also works with the phone held upright like a paddle (screen toward the TV), not only flat.
  - Saved swings are now stated plainly: a **✓ Swings saved on this phone** card shows for ~1.4 s after setup ("Next time: tap, hold to aim, and you're in."), the in-game card says "✓ Your swings are saved on this phone", and the return screen reads "WELCOME BACK · YOUR SWINGS ARE SAVED".
  - Maps (now 22): Stanford, Harvard Yard, MIT, Michigan, Texas and Notre Dame campus impressions (school colours and generic campus-style buildings: arcades, Georgian halls, domes, clock towers, a bowl stadium; no logos, mascots, seals or lettering), Iceland waterfall (black sand, basalt cliff, animated falling water and spray, moss, glacier peaks, overcast light), Swiss Alps (meadow, chalets, pines, snowy peaks), Hawaii beach (surf, palms, umbrellas, a volcano), Sahara (dunes, mud-brick fort, oasis, camels), Paris (an iron lattice tower down a long park, cream blocks with mansard roofs, the river behind) and the Grand Canyon (court on the rim, layered red-rock buttes and the far wall). `scripts/dev/find-zfighting.ts` now also checks rotated boxes by their true bounds and flags scenery in the play area (over 0.3 m on the apron, or over 1.5 m where players and cameras move). All 12 new maps pass it with no visible coplanar faces; what's left is the existing 2 cm palm-trunk slivers (also on USC) and faces at the world edge past the far plane. Older Tokyo, Manila and Central Park fences/lanterns/trees are flagged near the cameras — intentional side scenery, unchanged. Every new map was screenshotted in third-person and broadcast views plus wide scenery views both ways (real GPU, headless Chrome): no page errors, 60 fps, ~4 ms CPU per frame on the owner's Mac. The map picker wraps to five rows.
  - Swing consistency (owner: "needs more work so it's consistent for players"): a swing used to be read 65 ms after it crossed the trigger speed, with power from wherever it was then, direction from the single most extreme reading, and the face angle from after the swing. Now (`SwingCapture` in `src/shared/motion.ts`) each swing is read at its peak: sent once the rotation speed starts dropping (30–85 ms after it's noticed), power = the swing's peak, direction/side = median over the fast part of the swing (one odd reading can't flip it), face angle/roll/yaw from the peak moment. Smoothing is time-based, so phones reporting at 60, 120 or 200 Hz feel the same. Setup swings use the same reader with the fixed 350 ms window. Synthetic comparison: the same swing at 60/120/200 Hz gives power within 0.06 and direction within 0.12; a long hard swing reads 0.99 instead of 0.93; sends happen ~85–100 ms after a swing is noticed (was 65–98 ms with the 33 ms send tick). Tests: new `tests/swing-consistency.test.ts` (5 tests). **103 unit tests + 4 browser smoke tests pass.** None of this has been felt on a real phone; the 30/85 ms window and the 93% "peaked" point are estimates to check with real swings (docs/DEVICE_TESTS.md).
- **Renamed to Sportle (owner request, 2026-11-22):** menu wordmark, phone header, page title, court label, LED boards and court lettering (R and T added to the LED pixel font), server log and package name. Kept on purpose so nothing resets: saved phone data keys (`pov-…`), the ranked-id salt (players keep their rank), the Render service name in `render.yaml` and the GitHub repo name. 103 unit tests + 4 browser smoke tests pass; menu and LED boards checked in a screenshot.
- Mode paths for singles vs bot, human singles, co-op doubles, and four-human doubles.
- `npm run tunnel`: Cloudflare quick tunnel + server with PUBLIC_ORIGIN set, for no-account phone testing.
- Rate limiting: per-IP only for unauthenticated traffic (strict for manual code joins, looser for QR-token joins); per-session budget for authenticated traffic, so households behind one NAT are not throttled together.
- Strict TypeScript, build script, lockfile, Docker recipe, CI workflow, setup/deployment/device-check docs.

## Actual verification (this session, Linux sandbox, Node 22.23)

- `npm run check` (2026-11-19, owner's Mac, Node 26): **PASS** — strict typecheck, production build, **97 tests** (after milestone 5). `npm run test:browser` with the installed Google Chrome: **PASS** (practice smoke, ranked 1v1, keyboard paddle).
- Earlier session: `npm run check`: **PASS** — strict typecheck, production build, **54 tests**.
- `npm run test:browser` with `CHROME_PATH=/usr/bin/google-chrome`: **PASS** — synthetic sensors, shots at 37% and 65%, both `sweet spot`. (BarcodeDetector unavailable in headless Linux Chrome, so QR decode was skipped there; it was verified by Codex earlier on desktop Chrome.)
- `tests/multiplayer.test.ts`: real Node HTTP/SSE with **two household displays and four controller sessions**: per-display QR tokens, team preference, host team swap, 5th phone refused, host-only actions enforced, both displays receive identical rally state, out-of-order / duplicate / 5 s-stale / out-of-range inputs rejected, silent phone pauses the match, reconnect restores slot and team, resume refused until ready.
- Load probe (`node scripts/load.mjs`, loopback, load generator on the same machine): 10 / 25 / 50 doubles rooms (40 / 100 / 200 controllers at 30 Hz) → 0 rejected inputs; input RTT p50 1.4 / 3.0 / 6.8 ms, p95 8.4 / 17.0 / 39.6 ms; ~30 snapshots/s per display.
- Bot-vs-bot simulation over 12 seeds: no systematic side bias; rallies average roughly 10–22 contacts; matches end at 11 win-by-2.
- Lobby rendering with a remote display inspected via screenshot.

## Not verified / incomplete

0. **Deployed 2026-11-19:** the five milestones were pushed (GitHub Desktop) and Render served them within ~20 s; the live lobby, pairing QR and new options were checked in a browser with no console errors. Found there: Auto quality could drop to Low in a throttled tab and never climb back — fixed afterwards (checked locally: Low → Medium at ~10 s → High at ~20 s); pushed and live (the live page then showed Auto (High)). Also found on the live site: a big screen whose room was wiped by the redeploy kept polling it forever (73 requests in a few seconds) and showed "Reconnecting…" with a dead QR. Fixed: a 404 (room gone) or 401 (session expired) now stops the stream/pollers; the big screen returns to the menu with "Room … has ended (the server restarted or the room expired)", and a phone shows "This room has ended … Scan the new code" and stops sending. New `scripts/restart-smoke.mjs` (in `npm run test:browser`) restarts the server under a lobby + joined phone and checks both stop retrying. This fix needs its own push.
1. **No physical iPhone Safari or Android Chrome tests.** The success criterion is not yet certified on hardware. Contact-quality tuning was done in simulation only.
2. `npm run tunnel` could not be run end to end in the sandbox (no route to Cloudflare). No permanent public deployment exists.
3. No wide-area/cellular latency or jitter measurement with real phones.
4. Remaining rule limits are listed in RULES.md (serve assist, partner contact, tournament procedures, ball footprint).
5. Rooms are memory-only; a server restart drops matches.
6. Docker and GitHub Actions recipes have not been executed here.
7. Browser smoke test passed 3 of 4 consecutive runs after the redesign; the one failure was an aborted request under software (SwiftShader) rendering. Watch for flakiness in CI.

## Environment notes

Playwright's browser download is blocked in the sandbox; the system Chrome was used via CHROME_PATH. Do not commit `node_modules`, `dist`, `.env`, browser profiles, or test session credentials.

## Music: supplied house track removed (2026-12-10)

- Owner request: the supplied `src/client/music/house.wav` loop is removed, along with its credits in the settings dialog, How to play, README and `src/client/music/README.md`.
- All the synthesised styles stay: House, Chill pop, Synthwave and Lo-fi. The default (loading screen, menus and every game) is now **Chill pop**.
- A browser that had already saved "House" plays the synthesised House loop, not the removed file.

## Daily Sportle

Added the Daily front page, the Unlimited route, forty templates, server-owned
room setup and results, stats, and sharing. The focused tests simulate two years
of challenge rotation and verify that results are recorded once. Local TypeScript
and the production build passed. The workspace denied local TCP listeners, so
the HTTP tests and browser smoke could not run here. The Daily browser smoke targets
the keyboard Derby completion and share flow. Successful real-phone play, browser screenshots and completion
coverage for every sport still need verification. Browser and account history are
merged for display. Earlier signed-out results are not imported into the account's
server-side records.

## First-person views for the flying games (2026-12-11)

- **Sky Glide:** a new **First person** view (View button or V): you see from the glider's eyes. The horizon banks with the wings and the view widens with speed. Split screen keeps it per player; the shared leader view falls back to Chase.
  - Checked in Chrome on this Mac with a keyboard flyer, not with a real phone.
- **Sky Aces and Bomber Missions:** the existing cockpit camera is now labelled **First person**, so it's easy to find.
- `npm run check` (348 tests) and the Glide smoke test pass.

## Front page: action tour + compact daily card (2026-12-11)

Owner request: the Daily card took up too much of the screen.

**The tour.** `/` now opens on the game hub as a full-screen **action tour**:
- Each game's live 3D preview takes a turn on screen: Sky Aces, Kart, Boxing, Sky Glide, Bomber, Derby, Golf, then Bowling.
- It switches every 6.5 s, with a big title that slams in, a flash on each cut, a slow push-in and a progress bar.
- It starts on today's daily game. Any touch, click, key or wheel stops the tour.
- Players can browse the strip and play any game. The Pickleball card opens Pickleball's menu on `/unlimited#pickleball`.
- Built with a new `tour` option on `mountHub`.

**The daily card.** Today's challenge is now a compact card at the top right that pops in:
- a glowing animated rim and a pulsing Play button;
- a 🔥 streak, a live countdown, and a "Solved in N tries" / "Try again" state;
- stats behind a toggle;
- an × that hides it to a small "Today's challenge" pill for the rest of the day.

The card has its own class (`dc-card`). Each game's result dialog keeps its original `daily-card` styles.

**Checked:**
- In Chrome on this Mac, at desktop and phone sizes.
- `npm run check`, plus the Daily, Pickleball and Keyboard browser smokes.

## Fishing · development branch

The hub and tour open the fishing renderer. The server runs four waters, ten species, four modes, bots and three Daily templates. Two households use the same room and authoritative fish state. The host can add one keyboard angler. A disconnected rod freezes while the tournament clock continues. The Catch Book uses account files under DATA_DIR/fishing or browser storage for guests. Sign in before pairing. Guest unlocks are for casual play and rely on device storage. Dailies override gear.

- **Synthetic only** for rod calibration, gyro circles, hooks and phone timing. No physical iPhone Safari or Android Chrome measurements yet. Test Wi-Fi and cellular before making responsiveness claims.
- Local browser checks used the keyboard and a separate controller tab with touch controls to create a room, ready, cast and hook. GitHub run [49054128608](https://github.com/jsetza/Sportle/actions/runs/49054128608) passed the two-phone synthetic Fishing browser test. The screenshots under docs/screenshots/fishing come from that run, before the stationary reel label and color adjustments. The brief BITE event was logged but missed by screenshot capture. The local Chrome and Playwright launchers aborted on macOS Mach port registration, so full browser coverage runs in GitHub Actions.
- Built-server loopback check with two displays, two controllers and two bots verified start authority and consistent casts. Remote households still need a WAN test.
- Loopback probe, 30 synthetic tilt samples on the development server, median 35.4 ms and p95 36.5 ms from input through authenticated HTTP to the display SSE snapshot. Run `PORT=31627 node scripts/fishing-latency.mjs` against a dev server on that port. Excludes physical sensor sampling, Wi-Fi, rendering and screen refresh.
- The surface clearance check covers the vertical envelopes of water, dock boards, lily pads and ice holes. It does not detect all mesh overlaps. Graphics are described under "Fishing · graphics pass" below. The optional side cast and a dedicated fishing soundtrack are deferred. The shared music panel and generated ambience are available.

## Fishing · graphics pass

Owner request: the Fishing UI and game looked plain. Rebuilt the look without touching rules, physics or the server.

**Scene (`fishscene.ts`).**
- The world is built once per spot and time of day:
  - shoreline terrain with sand, grass, rock and snowy peaks;
  - pine and leafy trees, and shore rocks;
  - a dock with posts, lanterns, a bucket, a tackle box and rope;
  - scattered lily pads with flowers and a frog;
  - river rocks, a sea island with a lighthouse, and ice shacks with chimney smoke.
- Every frame draws:
  - capsule anglers with hats, vests, faces and blinking eyes, who lean, crank the reel and turn round to hold the fish up for the photo;
  - tapered rods that bend toward the fish with tension;
  - sagging line that glows red near snapping, and two-tone bobbers that glow at night;
  - a modelled fish that swims, thrashes, jumps and swims home;
  - splashes, catch confetti and sparkles;
  - a bobbing rowboat, buoys, swaying cattails, birds or gulls, fireflies, rain or snow, and the lighthouse beam.

**Shaders (`fishgfx.ts`, Fishing only, through `renderer.hooks`).**
- A sky per spot and time of day: a sun or moon disc, drifting clouds, stars, and an aurora over the ice at night.
- Water:
  - layered waves (real height only at the pier);
  - ripples from casts, nibbles, bites, fights, jumps and rain;
  - shoal and hooked-fish shadows, and foam round posts and river rocks with the current;
  - a depth tint, fresnel sky reflection plus the planar scene reflection on High, and a sun or moon glint path;
  - Ice Hole draws frosted ice with cracks and glittering snow instead.
- No other game's rendering changes.

**Underwater views.** The flat SVG insets are replaced by live 3D underwater views drawn into framed cards:
- sand, rocks, swaying weeds (coral at sea), the chosen lure and the line;
- the fish circling in on a nibble, then thrashing on the hook;
- bubbles, depth haze, caustics and light rays.

**TV interface.**
- Glass panels and a ranked scoreboard with live tension bars.
- Colour-coded pop-in callouts (bite, fight, landed, snap).
- An animated catch card with fish, weight, NEW PB and a rainbow rim for rare catches.
- "Save catch photo" now saves the real 3D frame as a framed portrait card.

**Phone.** Each stage has its own accent colour:
- a pill showing the current stage;
- a big round action button that pulses on a nibble and shakes on BITE;
- a reel-style crank;
- a tension bar shown only during a fight.

**Checked:**
- In Chrome on this Mac: all four spots at four times of day, and High, Medium and Low quality.
- A tournament with bots and a keyboard angler.
- A touch-controls phone tab.
- `FISH_SHOTS=1 node scripts/fishing-smoke.mjs`, which passed and refreshed `docs/screenshots/fishing/`.

Not yet seen on a real phone or TV.

## Pulse · codex/pulse

Pulse is an original rhythm game with six synthesized arrangements, five WebGL stages, four difficulties, nine cue types, solo, two-hand, local, online and cooperative play. It adds four Daily goals on a fixed First Light setup. The first eleven days of the rotation retain their previous order. The new twelve-game rotation changes later dates. The menu, practice path and controls are documented in [README](../README.md#pulse).

The server owns a shared start time, progression and timestamp-based hit decisions. The TV draws a curved approach with a 2D playing surface above a 3D stage. Controller movement uses relative orientation. Echo is a ghost cue followed by a timed sweep. Endless uses seeded variations of the six arrangements and raises the difficulty between songs. The playable charts use a fixed BPM per song. Guests keep progress in local storage. Account saves require a persistent writable DATA_DIR.

### Verification on December 14, 2026

- Local `npm run check` passed strict typing, the production build and all 366 tests. Coverage includes four players on Expert, simultaneous chords, offline and invalid input, reconnecting to the same hand, chart bounds, tempo and offset math, goals and scoring.
- A synthetic full-song run on each Normal chart supplied a target-following sample every 26 ms with 57 ms simulated transport delay. Every chart reached results with all notes judged. These ideal trajectories check reach and timing logic, not human difficulty.
- `scripts/pulse-latency.mjs` used a real loopback server with two display credentials, a phone per display, a common scheduled start, 30 synthetic orientation readings and a controller reconnect. Median input-to-SSE time was 35.9 ms and p95 was 51.5 ms. The earlier single-controller probe measured 35.6 and 37.7 ms. Both exclude Wi-Fi, sensor hardware, audio latency and paint. These results support judging by the sample timestamp. They do not establish a human timing threshold.
- Local `npm run test:browser` stopped during Chromium launch when the macOS sandbox denied Mach port registration. The [first GitHub browser run](https://github.com/jsetza/Sportle/actions/runs/49386541990) passed the Pulse practice test in Chrome using two synthetic phones. The test uses separate browser contexts, the real room server and Web Audio. Physical scanning, Bluetooth playback, two-household internet latency, TV hardware and mobile permission behavior remain [pending](DEVICE_TESTS.md#pulse--pending-physical-verification).
- The [second run on the updated code](https://github.com/jsetza/Sportle/actions/runs/49387577955) passed the build, unit suite and Pulse browser check. The browser test compared the QR modules with the expected HTTPS link, used the token for one phone and the manual code for the other, and verified calibration, scheduled play, a running audio context, a combo and complete judging. The QR uses a reserved example domain in a temporary room. It is only a screenshot.

[Track selection](screenshots/pulse/tracks.png) · [Deep Space lobby](screenshots/pulse/stage.png) · [Phone](screenshots/pulse/controller.png) · [Dual play](screenshots/pulse/game.png) · [Results](screenshots/pulse/results.png)

## CI notes (2026-12-15)

Two browser smokes are flaky on GitHub's GPU-less runners. Their code is unchanged, and a re-run of the failed job usually passes:
- `scripts/jets-smoke.mjs` sometimes waits out its 20-minute limit for the bot-flown duel to finish.
  A second cause, fixed 2026-12-22: the scripted pilot overshot its target, and with no respawn in that mode it could be shot down before it got a missile lock. It now uses the air brake, and the test stops at once with the reason if the pilot goes down. In a replay on the server code (60 matches per setting) the old steering got the lock in 49 matches with prompt control and 5 with 250 ms steps; the new one in 59 and 60. The game itself did not change.
- `scripts/fishing-smoke.mjs` sometimes has the second phone's fish spooked before the line can snap.

Both are worth making deterministic later.

## Smoothness pass (2026-12-17)

Owner report: some games felt laggier than others. Measured, then fixed the causes.

**Network smoothness.**
- On the live site, through the tunnel, snapshots reached a browser up to 91 ms off their 30 Hz schedule, with gaps up to 125 ms. Locally they were steady at 35 ms.
- Games that placed things by arrival time stuttered under this: Kart, Bomber, Bowling and Golf.
- New `src/client/snapclock.ts` plays snapshots on the server's own clock, which every snapshot already carried:
  - **Kart** draws the present, extrapolated by each snapshot's server-clock age, and eases corrections by comparing old and new predictions for the same moment. Steering gets no added delay.
  - **Bomber**, **Bowling** and **Golf** play back from a small buffer sized from the recent worst lateness. When a snapshot is late they extrapolate along the planes', ball's and pins' velocity instead of freezing.
- In a simulation replaying live-like jitter, Kart's per-frame speed wobble fell from 5.2 to 0.14 m/s, and its worst frame from 40 to 1.7 m/s off.
- Not measured on real phones or TVs.

**Frame cost.**
- The renderer was sending each frame's moving geometry to the GPU twice: once for the shadow pass and again for the main pass, or once per view in split screen. It now sends it once. Per-frame uploads halved in every game; for example Derby went from 3.27 to 0.85 MB a frame, after the change below.
- New `renderer.layer()` keeps occasionally changing geometry on the GPU until it changes. Derby's scoreboard and target words, and Boxing's LED board, were rebuilt every frame (a third of Derby's vertices). They now rebuild once a pitch or once a second.
- `Scene.blob` works out each grid point once instead of up to six times, so characters cost less CPU in every game.
- Measured in headless Chrome on an Apple M5 at 1280×760 ×2 on High:
  - Derby: 5.1 → 3.8 ms a frame, and its worst 5% from 9.7 → 4.8 ms;
  - Boxing: 5.7 → 4.8 ms;
  - Pulse: 188 → 291 fps.
- Pickleball (about 6.5 ms), Bowling and Fishing are still the heaviest per frame. Their time is GPU-bound. Auto quality steps down on slower machines.

`npm run check` (395 tests) and the browser smokes of every changed game pass.

## Air Hockey · December 17, 2026

The fourteenth game adds the neon table, three views, four palettes, seven room modes including a fixed-rule ranked duel, three bot levels and three play styles. The shared 120 Hz puck solver runs on the server, for bot prediction and for wall-only display extrapolation. Only Hockey emits 60 Hz snapshots. Other sports keep their previous schedule. The renderer uses cached rail, mascot and LED geometry, a procedural surface, an additive trail and up to 256 instanced sparks on WebGL2. Low uses shader light pools. Reduced motion disables replay and impact effects. Daily rotation is unchanged.

- `npm run check` passed all 407 tests, including 12 Hockey tests. Seeded Pro matches for each style finished to seven. A corner stall exposed during testing led to a rounded-rail trap check.
- `node scripts/dev/hockey-load.mjs` ran 20 simultaneous matches with 40 synthetic inputs at a target of 60 updates per player per second and 60 SSE subscribers. The Node server used 10.1–21.2% of one CPU core across four two-second samples, averaging 16.8%. One sampled display averaged 60.0 updates/s over eight seconds. Median, p95 and maximum gaps were 17.04, 18.88 and 25.57 ms.
- `node scripts/dev/hockey-jitter.mjs` measured 600 localhost intervals on a separate server. The absolute difference between arrival spacing and server timestamp spacing had median 0.25 ms, p95 0.82 ms and maximum 1.13 ms. The maximum arrival gap was 25.23 ms. These are loopback results only. A public tunnel test requires a host running this branch. Pass its HTTPS origin to the script after deployment is approved.
- [GitHub Actions run 50229043985](https://github.com/jsetza/Sportle/actions/runs/50229043985) passed the Hockey browser smoke. Two independent controller pages used the displayed room’s pairing token with synthetic tilt and touch, paused, scored, and started a rematch. See the hockey-screenshots artifact. The follow-up smoke also reloads a phone mid-match and checks the same players resume only after setup.
- A temporary local browser harness ran the rink against a live server with one synthetic desktop input and a Pro bot. Apple M5, ANGLE Metal, 1280×760 CSS canvas at DPR 2. Over 140 animation callbacks after 20 warmup frames, median/p95 intervals were 8.30/10.10 ms on High (2560×1520) and 8.30/9.00 on Low (1280×760). Median/p95 CPU submission was 0.90/1.30 ms on High and 0.60/1.10 on Low. Median throughput cost across nine batches of 16 draws followed by a single pixel readback per batch was 1.54 ms/frame High and 0.79 ms/frame Low. That is under the 4 ms budget for this short batched test. It does not measure end-to-end input latency or sustained presentation on a TV.
- Local `npm run test:browser` and `node scripts/dev/hockey-frames.mjs` both stopped at Chromium startup when macOS denied Mach port registration. The M5 measurements used the in-app browser. The headless script measures callback spacing and CPU submission during live warm-up. No physical phones, household networks, older laptops or TVs have been tested.

## Air Hockey: first person, phone movement, less delay (2026-12-17)

Owner report: the side view felt awkward, there was delay, and tilt control was inconsistent ("left and right should match my stroke, not the tilt").

- **First person is the default view.**
  - The camera stands behind your own goal at about 0.7 m above the table.
  - Your sleeve and a gloved hand come in from the side and rest on the mallet knob (shoulder, elbow, wrist; the elbow bends outward). Your body leans in when you reach far.
  - Your gaze tilts toward your own end when the puck comes at you, and toward theirs when it's away.
  - The opponent stands across the table with their arm on their mallet.
  - When both teams play on one TV, the screen splits into two first-person views.
  - The side LED board is hidden in first person; the score stays in the HUD.
  - Broadcast and Top down are still on the camera button, and the choice is saved.
- **Move the phone (new default control).**
  - `StrokeReader` turns each motion sample into a level frame using the phone's orientation, so only sliding moves the mallet and tilting does nothing.
  - It adds acceleration up over each stroke. Speed is zeroed whenever the phone is still, and the sensor's resting offset is learned while still. Only strokes longer than 0.8 s leak.
  - The result is clamped to your half and reset to home after every goal.
  - This is an estimate of each stroke from the sensors, not a measured phone position. It is an owner-requested exception to the "no accelerometer integration" rule used in Slice and Fishing, kept to short strokes as described.
  - Synthetic tests (`tests/hockeystroke.test.ts`, 7 tests):
    - a 20 cm stroke moves the mallet 20 cm × gain, within 15%;
    - forward and back strokes return within 4 cm;
    - the same stroke with the phone tipped 32°/−24° matches within 3 cm;
    - rocking the phone 35° with no hand travel moves the mallet less than 1.5 cm;
    - 10 s held still drifts less than 1 cm;
    - 30 random strokes all go the way the hand went, with a worst error under 9 cm.
  - `scripts/hockey-move-smoke.mjs` drives the real phone page with synthetic sensors. In 9 local runs a 20 cm stroke moved the server's mallet 0.342–0.353 m (Normal gain, expecting 0.35), and the stroke back returned within 1.4 cm.
- **Less delay.**
  - The mallet's acceleration limit rose from 60 to 220 m/s² (top speed 6 → 8 m/s). Catching a 30 cm move now takes 100 ms instead of 183 ms, and a 60 cm move 142 ms instead of 258 ms.
  - Bots get their own limits (70/110/160 m/s² by level).
  - Move has no smoothing filter, where tilt had about 60 ms.
  - The puck trail no longer balloons near the camera or breaks into spikes on repeated positions.
- **Frame time** in first person against a bot (headless Chrome, M5, 1280×760 ×2): High 2.3 ms (about 480 fps), Low 1.2 ms.
- **Not measured:** real phones (iPhone Safari's and Android Chrome's motion axes and noise), real stroke feel and drift over a full game, and end-to-end delay over the public tunnel.

## SUNBOUND with friends, and its own address (2026-12-22)

**On the `sunbound` branch, not live.** Tested with scripted players and browser pages on one Mac only. Never tried with real people, real phones or two separate computers.

- Up to four players share one world, joined by the host's six-character code or an invite link. The host leads (`party[0]`); a friend is a second body whose world fields read the host's (`newFriend` in src/server/sunboundstate.ts, rules in src/server/sunboundparty.ts). Each friend has their own screen, phone katana (code `ABC123-2`), comfort settings and save.
- Fallen friends are lifted with Act; the attempt ends only when all are down. Only the host pauses the world, and it waits if the host's screen closes.
- Looking at four players in 13 scenes (scripts/dev/sunbound-party.mjs) led to three fixes: names had been hard to read on bright sand, a fallen player still saw the world from standing height, and friends could stand inside one another.
- `SUNBOUND_ORIGIN=https://…` gives the game its own address on the same server (docs/DEPLOYMENT.md). Not set anywhere yet: no DNS record, tunnel route or live change has been made.
- **Frame times** (headless Chrome, Apple M5 through ANGLE Metal, 1280×720 page at 2×, High, vsync off, other programs running), median / 95th / 99th percentile in ms, alone then with three friends: duel 10.4 / 11.8 / 14.0 then 10.7 / 12.2 / 14.1; banner battle 11.4 / 12.7 / 14.0 then 11.4 / 13.3 / 15.5; sled 10.8 / 12.6 / 15.5 then 8.2 / 12.4 / 13.7 (the two sled runs see different ground).
- **Tests:** `npm run check` 512 of 512. SUNBOUND has 81 of those: a scripted player finishes all six missions alone, and scripted parties finish them too (three missions with two players, three with four). Every browser suite passed on this Mac: SUNBOUND by phone, by keyboard and with a friend on the final code, and hockey, rowing, pulse, fishing, core, bowling-kart, boxing-golf, derby-poker, flight and bomber-slice just before two last SUNBOUND-only drawing fixes. (core and bowling-kart first timed out while three suites ran at once; each passed when run alone.)
- **Next:** the "Sunbound with friends" list in docs/DEVICE_TESTS.md.

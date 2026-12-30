# SUNBOUND — The Shattered Dominion

Design and roadmap for Sportle's sixteenth game. It expands the owner's brief so later sessions can continue the work. **This file says what the game should become. `docs/STATUS.md` says what exists and what was tested.** The "Built" column in the milestone table below is kept in step with the code.

A first-person sci-fi samurai adventure. The player's real phone is their katana. The computer or TV is the display. Up to four friends can share one world, each with their own display and phone (section 6b). Routes: `/sunbound` (display) and `/sunbound/phone` (katana).

---

## 1. Ground rules

- **Original IP only.** Mood references are epic desert science fiction, first-person samurai games and motion-controlled sword play. No names, designs, scenes, terms, music or sounds from existing works. Everything is written, modelled in code and synthesised for this game.
- **Truthful status.** Never describe an unfinished feature as working. Synthetic sensors belong only in tests. Nothing counts as tested on a phone until a person has done it on a phone (docs/DEVICE_TESTS.md).
- **Stack.** The repo's own: Node 24, TypeScript, native DOM/WebGL2, HTTP POST input, SSE snapshots, a 120 Hz authoritative server. No runtime dependencies. The brief suggested Three.js, Rapier, Vite and Socket.IO; the reasons for not adding them:
  - the renderer already gives shadow, HDR, bloom, tone mapping, FXAA and quality tiers, and opens itself to game-only passes through `RenderHooks`;
  - collision here is capsules, discs, boxes and a height function, which is less code than an engine binding;
  - SSE plus POST is already hardened for tunnels, dropouts and iOS.
  Ask the owner before adding any dependency.
- **Isolation.** SUNBOUND code lives in `sunbound*` files. Shared files only gain wiring. Other games never import `sunbound*` modules, except the hub card.

## 2. Story

**Setting.** The **Aurean Expanse** is a star system tied together by ancient gravitational corridors, called the Strands. Its economy runs on **Helion**, a crystal that stores energy, powers travel, and alters perception when refined. The **Meridian Throne** rules by governors, fleets and control of Helion.

**Player.** **Ren Kaelor**, last heir of the **Order of the Hollow Sun**: sword-keepers who once witnessed treaties and could not be bribed. At the signing of the Concord of Aurelion the hall doors were locked from outside. The Order was killed and then erased from the records. Ren escaped aboard the courier ship **Pale Heron** and falls onto the desert world **Veyra** with a damaged katana, **Mourning Star**.

**Arc.** Exile → warrior → commander → ruler.
**Themes.** Revenge, devotion, manipulation, the cost of power.
**Endings.** Liberator, conqueror, spiritual leader, authoritarian. They follow from who was spared, what was promised, and what was taken.

| Who | Role |
| --- | --- |
| Ren Kaelor | Player. Speaks little. Never described by gender, so the player can be anyone. |
| Ilsabet Orrin | Ren's sword-teacher. Heard in echoes. The one who locked the doors. |
| Nahl Sefane | Blade-speaker of the Thalari. First opponent, then ally or ghost. |
| Harrow Veil | Meridian Executioner sent to confirm the kill. Boss of mission 1. |
| Governor Oren Vashkar | Rules Veyra from the black fortress Karn Obol. |
| The Sovereign | Holds the Meridian Throne. |

**Factions.** Meridian Throne (order through Helion), Thalari (desert people who read the sand), Iron Caravan (haulers and smugglers), Choir of Ash (Korvath's furnace guilds), Tidebound (Nahara), the Unnamed Gardens (Ishara).

## 3. Look

- Grounded, mature, monumental, lonely. The player should feel tiny.
- **Palette:** burnt orange, amber, muted gold, sandstone, obsidian, ivory, dark crimson. Small desaturated turquoise accents for Helion only.
- **Veyra:** sharp-crested dunes, two suns with overlapping shadows, two large moons, black stone fortresses, half-buried gateways, giant statues, wrecks, salt flats, hovering warships, sandstorms visible far away.
- Every area needs a landmark and something that tells a story. No flat ground with scattered props.
- Time of day moves; haze and distance scattering; procedural sand with wind ripples; wind-blown sand; heat distortion; soft shadows; subtle bloom; metallic reflections; cloth movement; footprints.
- **Avoid:** cartoon shapes, heavy neon, generic blue sci-fi UI, floating panels, placeholder geometry.

## 4. The phone is the katana

### 4.1 Flow
Start screen: Start Campaign, Continue Campaign, Connect Controller, Training Grounds, Settings. Pairing shows a QR code, short code, direct URL and live status.
Phone: safety notice (secure grip, clear space) → permission on a tap → sensor check → neutral hold → calibration against the in-game blade → motion test → play. Handles HTTPS, iOS permission, Android, dropouts and reconnection.

### 4.2 Reading the blade
| Stage | Rule |
| --- | --- |
| Orientation | Quaternion from alpha/beta/gamma. The blade is the phone's long axis, out of its top edge. |
| Calibration | Hold the phone like the blade on screen. That pose becomes neutral; heading comes from it, so any compass direction works. |
| Filter | One-euro style: heavy smoothing when still, almost none when fast. |
| Drift | Slow heading correction toward neutral, only while the blade is steady and near neutral, plus a manual Recentre. |
| Swing | From the speed of the blade **tip**, not raw rotation, so rolling the wrist never attacks. Needs both speed and travelled angle. |
| Thrust | A short burst of acceleration along the blade with little rotation. |
| Offsets | Small hand movement from acceleration that always springs back. No unrestricted double integration and no claim of position tracking. |

The blade follows pitch, roll and yaw all the time, including between attacks. A swing does not play a canned animation: it carries on the player's own rotation and extends the arm.

### 4.3 Recognised
Horizontal slashes both ways, overhead, rising, diagonals down and up, thrust, wrist reposition, guard, timed parry, combos, quick-draw, and holding steady for focus. Direction sets the blade's path. Speed changes damage and stagger within limits. Small accidental movements never attack. Tuned for compact wrist and forearm motion.

### 4.4 Settings
Sensitivity, smoothing, dead zone, slash and thrust thresholds, left/right hand, haptics, and optional diagnostics (FPS, frame time, latency, sensor rate, swing direction and speed), hidden by default.

### 4.5 Phone screen
Obsidian with fine gold engraving and an original emblem (a hollow sun broken by a blade). Usable without looking: a large movement joystick; dodge, interact, ability, sprint, lock-on, recentre, pause; connection and stamina indicators. Vibration where supported, picture and sound otherwise.

### 4.6 Modes
- **A. Full motion adventure:** joystick movement plus blade, camera assist and touch-drag look.
- **B. Cinematic combat:** the game handles positioning and facing, so it can be played one-handed.
- Moving the sword never turns the camera in either mode.

### 4.7 Keyboard and mouse, for everything
Two promises: **a click always does something at once, and the mouse never has to be dragged.**

- **Click cuts.** The way the hand was going as it clicked is the line of the cut; if it was still, the way the feet are going; if they are still too, the next line that flows from the last, so clicking on and on never repeats a line. A flick for a cut hardly turns the head. Hold to gather light, let go to strike. Dragging out each cut is still there as an option.
- **Right click** guards with the sword and aims with a gun. The wheel changes weapon.
- Every action can be moved to any two keys, buttons or wheel turns. One key never does two things: giving it a new job takes the old one away, and the page says so. Escape always pauses. Keys are called what is printed on them, whatever the keyboard.
- Questions are answered by the arrow keys and Enter, or by a flick. No oath is sworn by cutting on in a hurry.
- The whole game can be played without a mouse, and with a mouse the browser won't hand over.
- Tips appear once each, when they are first of use, and name the player's own keys (or the phone's buttons). They can be turned off.

What each key starts as is in README.md and `src/client/sunboundkeys.ts`.

### 4.8 Guns from the phone
- The phone points the gun. Pointing is measured from how the phone is held when the gun comes up, so any comfortable grip works.
- **Pointing never turns the camera**, like the blade. The aim moves up to about twenty degrees from the middle; the look pad does the rest. Pressing **Aim** may turn the view, once, onto what was being pointed at.
- With a gun in hand a gentle wave is not a cut, and neither is a jerk while Fire is held. A clearly hard cut always brings the sword back.
- **Throw** is held to see where it will land and let go to throw. Sliding off the button takes it back.
- A button is shown only once the player owns what it is for.

## 5. Combat

- Armoured hands, wrapped forearms, sleeves, and **Mourning Star**: dark steel, thin gold edge, engraved energy channels, black wrap, fractured circular guard, hanging ornament.
- Swept blade collision. One hit per target per swing. Directional enemy guards, clashes, guard break, stamina, dodge, stagger, counters, charged strikes. Damage depends on speed, direction, armour, contact point, stamina and timing.
- **Parry:** metallic hit, sparks, brief hit-stop, small camera impulse, vulnerability window, vibration. Blocking heavy attacks drains stamina and can break guard.
- **Vector Armor** reinforces where it was last hit. Players must change line, chain directions, or strike weak points.
- Shaking the phone must not win fights: stamina, a wait of 0.6 seconds before the blade is ready again (a parry or a perfect dodge ends it at once; the ring by the reticle shows it), falling damage for repeated same-line swings, and enemy guards that learn the line.

| Enemy | Role |
| --- | --- |
| Imperial Infantry | Spear and shield-arm. Holds one line, attacks in turns. |
| Meridian Duelist | Reads the player's line. Feints. Must be parried. |
| Vector Sentinel | Vector Armor. Slow, heavy. |
| Dune Stalker | Six-limbed hunter. Burrows, circles, leaps. |
| Mechanical Guardian | Temple machine with a weak core. |
| Executioner | Greatblade. Unblockable telegraphs. |
| Shield Warden | A tower shield takes everything from the front. Parry, break it with gathered light, or go round. |
| Marksman | Shoulders a bolt-caster and draws a bright line on you. Step off it, or parry the bolt back. |
| Castellan Dray | A good blade who would rather not fight. One unseen cut from behind ends it. |
| Nahl Sefane | Three phases: a duellist, then under the sand, then both at once. She yields; she does not die. |
| Marshal Orune | Three phases: shield and lance, a two-handed glaive with ground shocks, then Vector Armor and reinforcements. |
| Solar Wraith | Only solid while it attacks. |
| Rulers | Multi-phase bosses. |

| Mirror-bearer | A polished shield. Throws light back at whoever sent it; glass shatters it. |

AI: patrol, sight, hearing, investigate, flank, retreat, group coordination (attack tokens), readable telegraphs.

**Guns and gear.** A desert war fought with what a desert has: sand, glass, heat, sunlight and shade. All of it is this game's own design. The rules they follow:

- The sword stays the best answer within reach. Guns are for what the sword can't get to, and each has something it is bad at.
- Nothing is found lying about in numbers. The Sandglass drinks the ground, the Long Noon drinks sunlight, thrown gear comes back with time. Running dry is a pause, not a shopping trip.
- What an enemy does about it is visible: shields stop glass, mirrors send light back, trained blades turn shots aside until they are opened, and everyone hears a Sandglass.
- Friends share what any of them has earned. Shots never hurt friends.

| | From | Job | Weakness |
| --- | --- | --- | --- |
| **Sandglass** | mission 1 | Six quick shots of glass | Loud; weak far away; shields and dunes stop it |
| **Long Noon** | mission 2 | One shot through a line of men, almost silent | Three shots, refilled by sunlight only |
| **Sinkstone** | mission 3 | Turns sand to liquid under whoever stands there | Only a shock on stone; slows its owner too |
| **Mirage** | mission 4 | A double enemies attack instead | Eight seconds, three blows; masters are fooled only briefly |
| **Flask** | mission 1 | Three drinks | A blow spills it |

Jars of stored light burst for a cut or a shot. Lamps, chains and standards can be shot as well as cut.

**Solar Disciplines:** Fractured Sight (slow time; shows attack lines and weak points), Sunstep (dash), Resonance (pressure wave), Echo Reading (memories in objects), Sovereign Stance (late game).

## 6. Sahrakai, vehicles, worlds

- **Sahrakai:** under-sand creatures hundreds of metres long. Changed at the owner's wish on 2026-12-25: round and ringed, 19 m thick, in a weathered grey-brown hide with pale worn patches, tapering for 230 m and half sunk in the sand it pushes aside. The head is one huge round mouth with a thick wrinkled lip that opens and closes. Its own, and not to be traded for anyone else's: rows of broad black-glass blades that spiral down the throat, Helion glowing deep inside, and seams of the same mineral in the hide. No ring of fine pale bristles. They answer vibration, machinery and storms. Warnings: trembling sand, bouncing stones, rumble, moving ridges.
- **Vehicles:** Skyrake (aircraft with four crescent wings), Drift Sled (hover sled with drifting and jumps), Bastion Crawler (walking fortress), Eclipsed Dawn (command ship and hub with a 3D planetary map).
- **Worlds:** Veyra (desert), Korvath (volcanic industry), Nahara (ocean), Ishara (misty forest monasteries), Aurelion (golden capital).

## 6b. Friends

- One host, up to three friends, joined by a six-character code or a link. No public matching.
- One world and one story: the host picks missions, swears the choices and pauses. Each player has their own body, health, blade, phone, settings and save.
- The phone rule still holds for everyone: moving a katana never turns a camera, not even a friend's.
- Falling is not failing. A fallen player kneels until a friend lifts them or the fight ends. The attempt ends when all are down.
- Foes gain health and may attack in greater numbers with more players. The lessons stay with the host. Friends do not block or hurt one another; they ease apart when they stand in one spot.
- On the Sahrakai everyone's lean counts. In the timed run everyone has a sled.

## 7. Campaign

| Act | Missions |
| --- | --- |
| I Exile | 1 From the Ashes · 2 The Moving Horizon · 3 A Blade Without a Master · 4 The Governor's Shadow |
| II Uprising | 5 Into the Black Storm · 6 Beneath the Sleeping City · 7 The Back of a God · 8 The Iron Caravan · 9 The Three Banners · 10 The Siege of Veyra |
| III Dominion | 11 The First Fleet · 12 The Furnace King · 13 A Kingdom Beneath Water · 14 The Garden of Forgotten Names · 15 A Thousand Blades · 16 The Broken Moon · 17 The Golden Descent · 18 The Last Sovereign |

### 1. From the Ashes
Fall through the atmosphere in a failing ship → crash → wake in the wreck → recover the katana (calibration is part of the scene) → cut through obstructions → find supplies → survive a patrol → cross to a ruined temple → the Executioner → a Sahrakai passes beneath and swallows the wreck.

### 2. The Moving Horizon
A Drift Sled run for the Iron Caravan: medicine to a cut-off well before the storm wall closes the route. Beacons, drifting, jumps, a timer. First sight of Karn Obol up close.

### 3. A Blade Without a Master
Answer three oath stones, each with a cut along the line carved in it. Nahl Sefane then challenges Ren in the Thalari ring. She yields, and the blade answers: **return** hers (a Thalari ally) or **claim** the ring (a skill point, fewer friends).

### 4. The Governor's Shadow
Enter Dray's Toll by night through a broken wall. Lamps can be cut, a sheathed sword throws no light, guards look and listen. Free three well-keepers, fell Castellan Dray, read the order he kept: it is countersigned by Ilsabet, Ren's teacher. Decide who holds the wells: the **Thalari** or the **Iron Caravan**. Get out. Being heard makes it a fight, not a failure.

### 4b. The Field of Mirrors
Not in the first plan; written when guns were. The Throne burns the Shadow Road by day with one great eye on a tower, fed by a field of mirrors. The glass in it was the Order's.
- **The ridge.** Four lookouts and a patrol, about a hundred metres off. Put them out with the Long Noon before anyone shouts. Being seen, or a body being found, only wakes the light sooner.
- **The glare.** The light hunts whoever it can see; behind a mirror or a burnt wagon it can't. Once it has seen someone it comes slower than a sprint, burns its own soldiers too, and glass breaks the mirrors people shelter behind. Cut or shoot the ropes of three great mirrors: each blinds it for a moment and slows it for good.
- **The eye.** Shut, nothing marks it. It must open to burn. Break its three lenses with a noon, with glass, or by holding its own light on a raised blade. Men come out of the gate after each.
- **Dusk.** The mirrors let go of the sky and the ring falls. A piece of the eye makes the Long Noon fill twice as fast.

It can be finished with the sword alone, and one-handed.

### 7. The Back of a God
Prepare the pulse drum → call the creature with a pulse sequence → sprint to the interception point → board by placing anchors → steer by phone tilt (left/right, forward to speed up, back to steady) with momentum, delay, resistance, balance and trust → cross the desert past rocks, storms, ravines and aircraft → crest a dune and see the city → dismount. A checkpoint at each stage; real failure and retry.

### 9. The Three Banners
The Sahrakai is transport now: ride it through the thin place in the Throne's wall. At Sael Gate cut down each Throne standard and hold the ground while allies raise yours; lift the ones who fall. Then Marshal Orune. Last, two hundred prisoners: **mercy** or **fear**.

### The rest, as built
Places and numbers are in `src/shared/sunboundplaces.ts`, scenes in `src/server/sunboundsaga.ts`. One idea each:

| Mission | Idea | Ends with |
| --- | --- | --- |
| 5 Into the Black Storm | Wind that throws whoever is not behind something. The air thickens before it blows | The storm's heart: strike its keepers down, then cut it |
| 6 Beneath the Sleeping City | Silence. Valves scream when opened; lamps can be cut | The captain's key, and water in the city |
| 8 The Iron Caravan | Something slow to look after. It rolls only with a friend beside it | The hauler home |
| 10 The Siege of Veyra | A charge, a gate held by two chains, a yard to hold | Oren Vashkar: the **wells** judge him, or the **blade** does |
| 11 The First Fleet | A deck in the sky and a clock | The flagship turned around |
| 12 The Furnace King | Hammers to pass between, then heat no blade can bite: cut a steam pipe while he stands by it | The Choir of Ash falls silent |
| 13 A Kingdom Beneath Water | A tide that comes and goes. Breath | The sluice opened |
| 14 The Garden of Forgotten Names | Following, reading, remembering an order | Yourself; then **keep** the names or let them **go** |
| 15 A Thousand Blades | Five bouts, five rules, one closing ring of fire | Ilsabet Orrin: **spare** or not |
| 16 The Broken Moon | A quarter of the weight, and gaps to leap | A beacon held while a message goes out |
| 17 The Golden Descent | The sled again, downhill, under guns | The palace steps |
| 18 The Last Sovereign | Seals cut along their one line; a ruler who lifts his hand before the noon falls | The throne: **break** or **take**. The worlds: **free** or **bind**. Four endings |

**Choices.** Answered with the blade: cut left or right to pick, the same way again to swear. They change who fights beside you, what the enemy is like and how factions speak of you (`src/shared/sunboundwar.ts`).

**The empty cup.** The revision of 2026-12-26 ties the missions together with ordinary things people keep: a cup left upright for a brother, a hinge with six holes, a loaf of brass, a hook hung too high. The brief is [SUNBOUND_EMPTY_CUP.md](SUNBOUND_EMPTY_CUP.md). How it is built:

- *Guide* (`sunboundguide.ts`, shared words and server readers): one reader for every mission and stage. It only reads. It gives a step (cut, reach, wait, danger, choice…), a place, a count and a reason. A new stage needs both its words and a reader, or a test fails.
- *Openings* (`sunboundreveal.ts`, `sunboundlives.ts`): three pictures a mission. The server holds the world while they run; the rides and the sled show theirs without holding.
- *People* (`sunboundlives.ts` tables, `sunboundlivesview.ts` drawing, `sunboundlivesmesh.ts` models): a thing or a person, a place, when it is there and how it moves, from the snapshot alone. Never part of the fight.
- *Words* (`sunboundscript.ts`): lines and short exchanges chosen from `done`, `picks` and `echoes`. Nothing is stored for them.
- *Dawn* (`sunbounddawn.ts`, shared times and client people):

| Last two answers | Ending | The picture |
| --- | --- | --- |
| break, free | The Open Sky | An argument about a bench. Seli takes the end Ren is holding and asks for room |
| break, bind | The Hollow Flame | Ren takes a step and everyone takes the same one. No cup is lifted until Ren's is |
| take, free | The Crowned Exile | Stools in a circle. The chair is bolted down. Nahl slides an ordinary stool into the gap |
| take, bind | The New Sun | Five streets open their shutters at once. A hand waits for a bell before it turns a cup |

### Reenacted
A second campaign with its own slot. The script is [SUNBOUND_HUNDRED_SHIPS.md](SUNBOUND_HUNDRED_SHIPS.md); it replaced the opening of the earlier [SUNBOUND_REENACTED.md](SUNBOUND_REENACTED.md), whose market, returning ships and callbacks stay. `r_drop → r_shore → r_crown → ashes → the usual route → r_market → r_return → r_line`. One idea each: a gun that looks where you look, among a hundred ships; ground that is held, not just crossed; a capital that has to answer six times; paper sold for water; an order that answers to nobody living; asking the people who live there.

- **The fleet** (`src/shared/sunboundfleet.ts`): a hundred ships, each one number, one berth, one flight path and one of a few states. A total is always counted from the list, never kept beside it. Forty is always lost; Twelve and up to two siege ships depend on the gunner.
- **The armies** (`sunboundarmy.ts`, `src/server/sunboundbattle.ts`): two thousand people with permanent numbers, 40 companies of five teams of five a side. The server moves companies and decides fates; the page works out where each person stands. Whoever fights a player is taken off the same roll and put back on it. Every promotion, casualty, checkpoint and surrender keeps the sum.
- **The operation** (`sunboundoperation.ts`, `war` in the save, `at.o` in a checkpoint): the battle's seed, Twelve, ships lost, which district fell first, cities that have answered. Both armies are drawn again from it.
- **Seats:** the pilot, forward gun, two wings and tail are places in Seven; one person at a time has the needles, by name.
- **The gun** looks where the player looks. Pointing it with a phone never turns the camera.
- **The map of Orris** (`src/client/sunboundorrismap.ts`): the corridor, three districts, six cities. Veyra's nine marks and the five worlds are as they were.

- Two more answers, `witness` (sealed or public) and `market` (a name or nobody), which only this campaign's reader accepts. The six missions give no skill points.
- `campaign` is in the save (`c`) and in every snapshot. Without it, a save is Original's. The page writes a snapshot's save only to the slot it names.
- A lever, guard or steering window is never frozen for a picture.

**Progress.** One skill point a mission, six skills, always re-spendable. Three blades, each with a price. The war map shows who holds each of Veyra's eight regions.

**Later systems.** Territories; resources (Helion, water, credits, loyalty, influence); recruitable troops with simple orders; factions that remember; armour, clothing and weapons (Dusk Fang, Sunbreaker, Hollow Moon, Twin Embers, The Sovereign's Edge); Samurai Trials, Sahrakai Trials, Sky Trials, Conquest, Daily Challenge.

## 8. Interface and sound

- **Main menu:** real-time scene. A lone samurai on a dune with a moving cloak, two setting suns, a ship passing overhead, a distant Sahrakai, a widely spaced SUNBOUND title.
- **HUD:** minimal and contextual; can be mostly hidden. Location cards such as `VEYRA / THE SOUTHERN SAND OCEAN / 17 DAYS AFTER THE FALL`.
- **Audio:** synthesised. Deep drums, strings, breath flute, low synths; near silence when exploring; rumble for creatures; music that builds in combat; spatial sound; sharp, heavy blade clashes.

### Keeping it quick
- A snapshot's `serverTime` is the moment the world stands at, never the time of sending: the difference shows as jitter in everything that moves.
- A model a mission can show belongs in the scene's `needs()` list, or in `LAND` if it stands in the desert. `scripts/dev/sunbound-late.mjs` finds what is missing.
- What the player does is shown at once and corrected quietly (`sunboundstep.ts` for walking, `handNow()` for the blade). The server alone decides damage, dodges and hits.
- A look may take away detail, never anything a player needs to see.

## 9. Milestones

| # | Milestone | Built |
| --- | --- | --- |
| 1 | Motion katana: display, phone, pairing, permissions, live blade, arms, swings, guard, recentre, fallback, training ground | yes; no real phone tried yet |
| 1b | First Lessons: seven hands-on lessons, skippable one by one | yes |
| 2 | Cinematic desert: dunes, two suns, sky, blown sand, ruins, crashed ship, fortress, audio, exploration | yes |
| 3 | Combat and the complete From the Ashes | yes; Solar Wraith and rulers not built |
| 4 | Sahrakai: animation, burrowing, sand displacement, warnings, pursuit, encounter | yes |
| 5 | The Back of a God | yes |
| 6 | Drift Sled and Skyrake, with a timed mission | Drift Sled and its timed mission yes; Skyrake not built |
| 7 | Conquest: one fortress, allies, a boss duel, territory, planetary map | yes: Sael Gate, three banners, allies, Marshal Orune, a war map of Veyra. Only Veyra can be fought over |
| 7a | Guns, thrown gear and a flask; keyboard and mouse controls that can all be changed; phone buttons for them; The Field of Mirrors | yes; no real phone tried yet |
| 7b | Friends: up to four in one world by code or link, all built missions | yes; never tried by real people or on separate computers |
| 7c | Dodges with a direction, attack warnings, bosses for a crowd, solid scenery, marks in the sand, poses, cameras, photo mode, replay | yes; feel never judged by a person with a phone |
| 7d | The empty cup: a guide for every step, openings, neighbours, words that remember, four final images | yes; no new player has tried it |
| 8 | Campaign expansion | all eighteen missions and 4b, on five worlds, with four endings; no human playthrough yet |

### Next stages

Each stage should end in something a person can play from start to finish. Stage 0 comes first: everything after it depends on how the sword really feels.

| Stage | What | Done when |
| --- | --- | --- |
| 0 | **Real hands.** Phone checklist and three to five fresh players (docs/DEVICE_TESTS.md). Tune cut speed, parry window and smoothing from what is seen. | Each checklist row has a result, and a new player finishes First Lessons without help |
| 1 | Done: every mission of the campaign. | |
| 2 | **Fly.** The Skyrake, and Eclipsed Dawn as a place to stand between missions, with the five-world map. | One mission begins in the air and ends on foot |
| 3 | **Worlds with room in them.** Korvath, Nahara, Ishara and Aurelion are one or two places each: give them terrain, foes and regions of their own. | A second planet can be taken or lost |

**First playable release:** animated menu, QR pairing, permissions, responsive katana, directional attacks, block and parry, fallback, desert, explorable wreck, temple or outpost, several enemy types, one full mission, one boss, the giant creature, a riding challenge, one vehicle, objectives, win/loss, restart and checkpoints, saves, audio, settings, setup docs.

## 10. Architecture

| File | Job |
| --- | --- |
| `src/shared/sunbound.ts` | Tuning, vector and quaternion maths, combat rules, input parsing, snapshot types |
| `src/shared/sunboundblade.ts` | BladeReader: phone orientation → blade; swings, thrust, guard, focus |
| `src/shared/sunboundworld.ts` | Veyra's height function, landmarks, colliders |
| `src/shared/sunboundstory.ts` | Missions, stages, objectives, captions, saves |
| `src/shared/sunboundwar.ts` | Difficulty, skills, blades, choices, factions, regions, worlds |
| `src/shared/sunboundarms.ts` | Guns, gear, flask: numbers, aiming, throws, what a phone may do with them |
| `src/shared/sunboundfield.ts` | The Field of Mirrors: where everything stands, and the light's numbers |
| `src/shared/sunboundplaces.ts` | Places of the later missions: walls, floors, lamps, hammers, tide, wind |
| `src/server/sunboundsaga.ts` | Scenes of the twelve later missions |
| `src/server/sunbounddodge.ts` | Which way a dodge goes, what it costs, what a late one is worth |
| `src/server/sunboundcrowd.ts` | Bosses against more than one player |
| `src/server/sunboundaura.ts` | Sheathing, quick draw, poses, last cuts |
| `src/server/sunboundstate.ts` | Game state, enemy tables, events and helpers |
| `src/server/sunbound.ts` | Rooms' game: input, actions, the step loop, snapshots |
| `src/server/sunboundparty.ts` | Friends: joining, leaving, falling, lifting, staying together, what each sees of the others |
| `src/server/sunboundfight.ts` | The player: swings, blade sweep, damage, guard, abilities, movement |
| `src/server/sunboundai.ts` | Enemies |
| `src/server/sunboundmission.ts` | Mission scripts, checkpoints, the Sahrakai, riding, the sled |
| `src/server/sunboundscenes.ts` | Lessons, A Blade Without a Master, The Governor's Shadow, The Three Banners; choices |
| `src/server/sunboundguns.ts` | What a player carries: shots, refilling, throws, pools, doubles, drinking |
| `src/server/sunboundlight.ts` | The light, the eye and the scenes of The Field of Mirrors |
| `src/client/sunboundforts.ts` | Meshes for the stones, the tollhouse and Sael Gate |
| `src/client/sunboundwarmap.ts` | War map, mission list, skills, blades |
| `src/client/sunbound.ts` | Display page: menu, pairing, settings, the picture over the game |
| `src/client/sunboundkeys.ts` | Which key does what, how a click becomes a cut, words with keys in them. No DOM |
| `src/client/sunboundinput.ts` | Keyboard and mouse as they are now, turned into what a phone would send |
| `src/client/sunboundhud.ts` | Reticle, shots, gear, the light's warning, tips |
| `src/client/sunboundphone.ts` | Phone page |
| `src/client/sunboundscene.ts` | Interpolation, cameras, what to draw |
| `src/client/sunboundgfx.ts` | Shaders and passes (only the scene imports it) |
| `src/client/sunboundquality.ts` | Looks, their parts, Auto Optimize, the frame limit. No DOM |
| `src/client/sunboundmake.ts`, `sunboundworks.ts` | A model by its name; the worker that builds them away from the page |
| `src/client/sunboundshade.ts` | How open to the sky each point of a model is, worked out once when it is built |
| `src/client/sunboundworm.ts` | The Sahrakai's body, mouth and blades |
| `src/client/sunboundmotes.ts` | The one fixed pool of particles |
| `src/client/sunboundstep.ts` | Your own steps, shown before the server answers |
| `src/client/sunboundscreen.ts` | Fullscreen and its fallback |
| `src/client/sunboundperf.ts` | Graphics timer and the F3 display |
| `src/client/sunboundline.ts`, `src/server/wire.ts` | The open line (WebSocket) for input, and the server's end of it; HTTP when it can't be had |
| `src/shared/sunboundorris.ts`, `sunboundafter.ts` | Reenacted: places, sizes and timings of the missions before the fall, and after the throne |
| `src/shared/sunboundfleet.ts`, `sunboundarmy.ts`, `sunboundshore.ts`, `sunboundoperation.ts` | The Hundred-Ship War: the ships, the two armies, the places, and what a save keeps of it |
| `src/server/sunboundassault.ts`, `sunboundbattle.ts`, `sunboundranks.ts` | Its three missions, the battle, and the people lent to a player's fight |
| `src/server/sunboundafter.ts`, `sunboundoccupation.ts` | The three missions after the throne |
| `src/client/sunboundfront.ts`, `sunboundground.ts`, `sunboundranksview.ts`, `sunboundophud.ts`, `sunboundorrismap.ts` | What the war looks like: the sky, the ground, the soldiers, the writing on the glass, the map |
| `src/server/sunboundhands.ts` | Things two people can work: wheels, dials, latches |
| `src/server/sunboundcallbacks.ts` | What the nineteen say and do because of Orris |
| `src/client/sunboundorris.ts` | What Reenacted draws, and its picture cameras; hands over to `sunboundfront.ts`, `sunboundarchive.ts`, `sunboundafter.ts` and `sunboundagain.ts` (the nineteen), each with its `…mesh.ts` |
| `src/client/sunboundskies.ts` | Shaders for cloud sheets, reflecting water, the planet from outside, breath on glass |
| `src/shared/sunbounddelta.ts` | Only what changed, for the pictures of the world |
| `src/client/sunboundmesh.ts` | Models |
| `src/client/sunboundgunmesh.ts`, `sunboundgunview.ts` | Models of guns and gear; how they are held, and the light they leave |
| `src/client/sunboundfieldmesh.ts`, `sunboundfieldview.ts` | The tower, its eye and the mirrors; the light, its shade and its scars |
| `src/client/sunboundplacesmesh.ts`, `sunboundplacesview.ts` | The later missions' places; their light, air and moving parts |
| `src/client/sunboundwarn.ts` | What a wind-up looks like on the screen |
| `src/client/sunboundmove.ts`, `sunboundwalk.ts` | How dodges and cuts look; how walking feels |
| `src/client/sunboundsand.ts` | Prints, grooves, ruts, furrows |
| `src/client/sunboundcine.ts`, `sunboundstudio.ts` | Camera shots; photo mode and replay |
| `src/client/sunboundpose.ts` | Skeletons, arm and leg poses, creature gaits |
| `src/client/sunboundaudio.ts` | Sound and music |

## 11. Verification

- Unit tests: quaternion mapping, slash recognition from synthetic data, no false attacks from small motion, swept hits, one damage per swing, guard and parry, enemies can hurt and be beaten, mission progress, checkpoints, saves, input validation.
- `scripts/sunbound-smoke.mjs`: pairing, combat, disconnect and reconnect, fallback controls, save after refresh.
- `scripts/sunbound-party-smoke.mjs`: two pages and a phone share a world; `scripts/dev/sunbound-party.mjs`: pictures and frame times with four.
- `tests/sunbound-guns.test.ts`, `sunbound-field.test.ts`, `sunbound-keys.test.ts`, `sunbound-draw.test.ts`: guns and the light by their rules; keyboard and mouse through the real server on a made-up clock; every model built and checked.
- `scripts/dev/sunbound-phone-shots.mjs`: the phone page at ten sizes, every button on the screen and big enough.
- Frame times on a real GPU; screenshots checked by eye; no console errors.
- Real-phone checks are listed in docs/DEVICE_TESTS.md and stay unticked until a person does them.

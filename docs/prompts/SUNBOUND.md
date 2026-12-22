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
WASD move · mouse look · left-drag directional slash · right-click guard · Space dodge/jump · Shift sprint · E interact · Q lock · F ability · 1–5 select · R recentre · X sheathe · Tab mission · M map · Esc pause. Prompts follow the input in use.

## 5. Combat

- Armoured hands, wrapped forearms, sleeves, and **Mourning Star**: dark steel, thin gold edge, engraved energy channels, black wrap, fractured circular guard, hanging ornament.
- Swept blade collision. One hit per target per swing. Directional enemy guards, clashes, guard break, stamina, dodge, stagger, counters, charged strikes. Damage depends on speed, direction, armour, contact point, stamina and timing.
- **Parry:** metallic hit, sparks, brief hit-stop, small camera impulse, vulnerability window, vibration. Blocking heavy attacks drains stamina and can break guard.
- **Vector Armor** reinforces where it was last hit. Players must change line, chain directions, or strike weak points.
- Shaking the phone must not win fights: stamina, a minimum gap between swings, falling damage for repeated same-line swings, enemy guards that learn the line, and skilled foes who turn aside a flurry with no pause in it and answer.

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

AI: patrol, sight, hearing, investigate, flank, retreat, group coordination (attack tokens), readable telegraphs.

**Solar Disciplines:** Fractured Sight (slow time; shows attack lines and weak points), Sunstep (dash), Resonance (pressure wave), Echo Reading (memories in objects), Sovereign Stance (late game).

## 6. Sahrakai, vehicles, worlds

- **Sahrakai:** under-sand creatures hundreds of metres long. Flattened and elongated, wide lateral fins, layered obsidian armour, tendrils, glowing minerals, a split shovel-shaped head. They answer vibration, machinery and storms. Warnings: trembling sand, bouncing stones, rumble, moving ridges.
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

### 7. The Back of a God
Prepare the pulse drum → call the creature with a pulse sequence → sprint to the interception point → board by placing anchors → steer by phone tilt (left/right, forward to speed up, back to steady) with momentum, delay, resistance, balance and trust → cross the desert past rocks, storms, ravines and aircraft → crest a dune and see the city → dismount. A checkpoint at each stage; real failure and retry.

### 9. The Three Banners
The Sahrakai is transport now: ride it through the thin place in the Throne's wall. At Sael Gate cut down each Throne standard and hold the ground while allies raise yours; lift the ones who fall. Then Marshal Orune. Last, two hundred prisoners: **mercy** or **fear**.

Missions 5, 6, 8 and 10 to 18 are one-line promises until someone writes them properly.

**Choices.** Answered with the blade: cut left or right to pick, the same way again to swear. They change who fights beside you, what the enemy is like and how factions speak of you (`src/shared/sunboundwar.ts`).

**Progress.** One skill point a mission, six skills, always re-spendable. Three blades, each with a price. The war map shows who holds each of Veyra's eight regions.

**Later systems.** Territories; resources (Helion, water, credits, loyalty, influence); recruitable troops with simple orders; factions that remember; armour, clothing and weapons (Dusk Fang, Sunbreaker, Hollow Moon, Twin Embers, The Sovereign's Edge); Samurai Trials, Sahrakai Trials, Sky Trials, Conquest, Daily Challenge.

## 8. Interface and sound

- **Main menu:** real-time scene. A lone samurai on a dune with a moving cloak, two setting suns, a ship passing overhead, a distant Sahrakai, a widely spaced SUNBOUND title.
- **HUD:** minimal and contextual; can be mostly hidden. Location cards such as `VEYRA / THE SOUTHERN SAND OCEAN / 17 DAYS AFTER THE FALL`.
- **Audio:** synthesised. Deep drums, strings, breath flute, low synths; near silence when exploring; rumble for creatures; music that builds in combat; spatial sound; sharp, heavy blade clashes.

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
| 7b | Friends: up to four in one world by code or link, all built missions | yes; never tried by real people or on separate computers |
| 8 | Campaign expansion | missions 3, 4 and 9 built (six of eighteen in all) |

### Next stages

Each stage should end in something a person can play from start to finish. Stage 0 comes first: everything after it depends on how the sword really feels.

| Stage | What | Done when |
| --- | --- | --- |
| 0 | **Real hands.** Phone checklist and three to five fresh players (docs/DEVICE_TESTS.md). Tune cut speed, parry window and smoothing from what is seen. | Each checklist row has a result, and a new player finishes First Lessons without help |
| 1 | **Finish Act I and II on Veyra.** Into the Black Storm, Beneath the Sleeping City (stealth and exploration), The Iron Caravan (moving defence), The Siege of Veyra (Karn Obol and Governor Vashkar). | All eight regions can be freed |
| 2 | **Fly.** The Skyrake, and Eclipsed Dawn as a place to stand between missions, with the five-world map. | One mission begins in the air and ends on foot |
| 3 | **A second world.** Korvath: its own terrain, two foes, one ruler, three missions, a different consequence for conquest. | A second planet can be taken or lost |
| 4 | **The other three worlds and the four endings.** | The choices already saved decide which ending plays |

**First playable release:** animated menu, QR pairing, permissions, responsive katana, directional attacks, block and parry, fallback, desert, explorable wreck, temple or outpost, several enemy types, one full mission, one boss, the giant creature, a riding challenge, one vehicle, objectives, win/loss, restart and checkpoints, saves, audio, settings, setup docs.

## 10. Architecture

| File | Job |
| --- | --- |
| `src/shared/sunbound.ts` | Tuning, vector and quaternion maths, combat rules, input parsing, snapshot types |
| `src/shared/sunboundblade.ts` | BladeReader: phone orientation → blade; swings, thrust, guard, focus |
| `src/shared/sunboundworld.ts` | Veyra's height function, landmarks, colliders |
| `src/shared/sunboundstory.ts` | Missions, stages, objectives, captions, saves |
| `src/shared/sunboundwar.ts` | Difficulty, skills, blades, choices, factions, regions, worlds |
| `src/server/sunboundstate.ts` | Game state, enemy tables, events and helpers |
| `src/server/sunbound.ts` | Rooms' game: input, actions, the step loop, snapshots |
| `src/server/sunboundparty.ts` | Friends: joining, leaving, falling, lifting, staying together, what each sees of the others |
| `src/server/sunboundfight.ts` | The player: swings, blade sweep, damage, guard, abilities, movement |
| `src/server/sunboundai.ts` | Enemies |
| `src/server/sunboundmission.ts` | Mission scripts, checkpoints, the Sahrakai, riding, the sled |
| `src/server/sunboundscenes.ts` | Lessons, A Blade Without a Master, The Governor's Shadow, The Three Banners; choices |
| `src/client/sunboundforts.ts` | Meshes for the stones, the tollhouse and Sael Gate |
| `src/client/sunboundwarmap.ts` | War map, mission list, skills, blades |
| `src/client/sunbound.ts` | Display page: menu, pairing, HUD, keyboard and mouse |
| `src/client/sunboundphone.ts` | Phone page |
| `src/client/sunboundscene.ts` | Interpolation, cameras, what to draw |
| `src/client/sunboundgfx.ts` | Shaders and passes (only the scene imports it) |
| `src/client/sunboundmesh.ts` | Models |
| `src/client/sunboundpose.ts` | Skeletons, arm and leg poses, creature gaits |
| `src/client/sunboundaudio.ts` | Sound and music |

## 11. Verification

- Unit tests: quaternion mapping, slash recognition from synthetic data, no false attacks from small motion, swept hits, one damage per swing, guard and parry, enemies can hurt and be beaten, mission progress, checkpoints, saves, input validation.
- `scripts/sunbound-smoke.mjs`: pairing, combat, disconnect and reconnect, fallback controls, save after refresh.
- `scripts/sunbound-party-smoke.mjs`: two pages and a phone share a world; `scripts/dev/sunbound-party.mjs`: pictures and frame times with four.
- Frame times on a real GPU; screenshots checked by eye; no console errors.
- Real-phone checks are listed in docs/DEVICE_TESTS.md and stay unticked until a person does them.

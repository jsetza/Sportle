# Prompt: build Sportle Sky Aces (jet battle royale)

Paste everything below the line into a new Claude Code session opened on this repo. Build this **before** Sportle Bomber Missions (`SPORTLE_BOMBER.md`): that game reuses the aircraft, weapons and material code this one creates.

---

Build **Sportle Sky Aces**, the ninth game in Sportle, inside this repo (jsetza/Sportle). Read `CLAUDE.md`, `README.md` and `docs/STATUS.md` first. Every existing game (Pickleball, Bowling, Kart, Boxing, Golf, Home Run Derby, Poker, Sky Glide) must keep working and look exactly as it does now.

## Goal

A fast **fighter-jet battle royale**. Up to 16 jets (humans plus bots) launch into a big open arena of sea, islands, canyons and clouds. Pick up weapons and power-ups, dogfight, and stay inside the shrinking safe zone. The last jet flying wins. It also has a **1v1 Duel** mode and other quick modes.

Your phone is the flight stick, with the same yoke steering as Sky Glide: tilt to bank, pitch to climb and dive. Big thumb buttons handle guns, missiles, afterburner and flares.

**Style: "Sportle, but grown-up realistic."**
- Sky Glide is blocky. Sky Aces should look like a modern military flight game: metal jets with panel lines and decals, glossy canopies, heat shimmer behind the engines, volumetric-looking clouds, a reflective ocean, and dramatic sunsets.
- It still reads as Sportle: the Sportle accent colors on the jets' tails and wingtips, Sportle LED-style HUD callouts, a SPORTLE carrier deck at the start, and the capsule-character pilot visible in the cockpit and on the results screen.
- **Original game only.** No Top Gun, Call of Duty, Ace Combat, Battlefield, War Thunder or other names, logos, music, aircraft liveries or UI.
  - Real aircraft models and military insignia are out. Design your own jet silhouettes (for example a light "Swift", a balanced "Talon" and a heavy "Bulwark").
  - Factions are fictional colors and emblems.
- **Family-friendly.** This is a gift for a kid. A hit jet bursts into sparks, smoke and a fireball, and the pilot **always ejects with a parachute**: no blood, no people hurt. Keep the language clean.

## Reuse, don't rebuild

- **Plug-in:** follow how Sky Glide is built (`src/shared/glide.ts`, `src/shared/glideyoke.ts`, `src/server/glide.ts`, `src/client/glide.ts`, `src/client/glidescene.ts`):
  - pages `/jets` and `/jets/phone`;
  - a `JetScene` on the shared renderer;
  - a server module on the 120 Hz authoritative loop, wired into `rooms.ts`/`index.ts`;
  - `mountSound`;
  - `getAccount` for Sign in;
  - a hub card in `src/client/hub.ts` (`CARDS`) with original card art. Its live preview builds only after the player settles on the card.
- **Steering:** reuse `YokeReader` from `src/shared/glideyoke.ts`. That covers center, range, dead zone, curve, time-based smoothing, both landscape grips, invert pitch and the Gentle/Normal/Sharp settings. Extend it if jets need it; don't fork it. Send input at a steady 30–60 Hz.
- **Shared aircraft code for the next game.** Put code the bomber game will reuse in shared modules:
  - `src/shared/aircraft.ts`: flight model, damage, ejection;
  - `src/shared/munitions.ts`: guns, missiles, bombs, flares, hit tests between ticks;
  - `src/client/aircraftmesh.ts`: jet and plane meshes from parts.
- **Connection:** room QR pairing, `net.ts` HTTP input + SSE, reconnect, drop → autopilot → rejoin, timestamp/sequence validation, each input id applied once.

## Realistic graphics (on the shared renderer)

The renderer today has a shadow map, Blinn-Phong lighting, hemisphere ambient, fog and bloom. Add a **new opt-in material path** that only Sky Aces (and later the bomber game) turns on, so the other eight games render exactly as before:
- **PBR-lite lighting:**
  - per-vertex or per-mesh roughness and metalness;
  - GGX specular with a Fresnel term;
  - reflections from a procedural sky (a small generated cube map or a sky-color lookup);
  - filmic tone mapping.
- **Procedural detail, no texture files copied from anywhere:**
  - panel lines, rivets and number decals on jets;
  - camouflage patterns as generated textures;
  - a scratched-metal roughness variation.
- **Sky and atmosphere:**
  - a sun with atmospheric scattering colors and time of day (dawn, noon, sunset, night with moonlight);
  - layered billboard or impostor clouds you can fly through, with a white-out fade;
  - aerial perspective haze over distance.
- **Ocean:** a moving normal pattern with sun glint and sky reflection, and wakes behind ships.
- **Effects:**
  - afterburner flame cones, plus engine heat shimmer if cheap;
  - contrails at high G;
  - tracer rounds;
  - missile smoke trails that linger and drift;
  - flares;
  - explosions with flash, fireball, smoke and debris;
  - a light camera shake on near misses.
- **Performance:**
  - smooth in a normal laptop browser, and still playable on Medium/Low;
  - reuse the renderer's quality levels and `autoTune`; Low turns off the expensive extras;
  - level of detail (LOD) for far jets;
  - chunked or merged terrain with distance culling;
  - run the z-fighting check (see `scripts/dev/find-zfighting-glide.ts`) on the new scene.

## The phone (flight stick)

- **Grip and setup:** landscape in both hands, the same as Sky Glide.
  1. Allow motion, from an explicit tap (iOS `requestPermission`).
  2. Set the center.
  3. Learn the player's range.
  4. "✓ Saved on this phone", plus Skip next time.
- **Steering:** bank by tilting and pitch by tipping, like Sky Glide.
  - Rolling past a threshold gives a faster roll rate for snappy dogfighting.
  - An optional **auto-level** setting helps beginners.
- **Buttons** (big, thumb-sized, laid out for landscape):
  - **Right thumb:**
    - **FIRE GUNS**: hold to fire, with heat that overheats if you hold too long;
    - **MISSILE**: tap to fire when locked;
    - a small **SWITCH WEAPON** button.
  - **Left thumb:**
    - **AFTERBURNER**: hold, uses a fuel/boost meter;
    - **FLARES**: limited count, recharge;
    - **AIR BRAKE**: hold, for tight turns and overshooting a chaser.
  - **Pause/Menu.**
  - **Feedback:** a haptic tap on Android when hit or locked, and a red edge flash on iPhone.
- **Optional gestures,** off by default and settable: a quick **flick up** does an evasive barrel roll (cooldown, small chance to break a missile lock). Normal flying must never trigger it.
- **Phone screen:**
  - health/armor;
  - current weapon and ammo;
  - missile lock state (searching → locking → LOCKED);
  - a "missile incoming" warning with direction;
  - boost and flares;
  - place / jets left.
  - Keep it glanceable: the fight is watched on the TV.
- **Fallback:** on-screen thumb stick plus buttons when motion isn't available. The TV also takes keyboard and mouse for no-phone play: WASD/arrows, Space to fire, F for missile, Shift for afterburner, E for flares.

## Flying and fighting (server-authoritative)

- **Flight model:** arcade, not a simulator.
  - Jets have speed, turn rate, roll rate and a G "comfort" limit. Hard turns bleed speed. Afterburner restores it. The air brake tightens the turn.
  - No stalls into the ground: a soft terrain-avoidance nudge, on by default.
  - Leaving the arena edge turns you back.
  - Three jet types with honest trade-offs:
    - **Swift:** fast, fragile, agile;
    - **Talon:** balanced;
    - **Bulwark:** slow, tough, more missile slots.
- **Weapons** (original names; tune them in one `TUNING` table, like Derby):
  - **Cannon:** hitscan-ish fast rounds with travel time and tracers. A lead indicator (pipper) shows where to aim on the TV.
  - **Heat-seeker missile:** needs a short lock from behind, and can be decoyed by flares.
  - **Radar missile:** long range, slow lock from any angle, can be broken by hard turns.
  - **Swarm rockets:** a dumb-fire burst, good up close.
  - **Pulse mine:** dropped behind you; a short EMP slows jets and scrambles locks.
  - Missiles turn with a limited rate, so a well-timed break turn or flares really dodge them.
  - All hits are tested along the path between ticks, so fast rounds and missiles can't skip through jets.
- **Damage:**
  - Armor, then health, with visible smoke when damaged.
  - At 0 the jet goes down: the pilot ejects with a parachute and the jet bursts.
  - Repair kits restore health over a few seconds.
  - **Friendly fire:** off by default in team modes.
- **Pickups:** floating glowing crates around the map, plus supply drops by parachute with a beacon. Each crate gives one of:
  - a missile type;
  - a repair kit;
  - a boost refill;
  - a flare pack;
  - a **Shield** (absorbs one missile);
  - **Overdrive** (faster guns for 10 s).
- **Battle royale rules:**
  - 8–16 jets. Bots fill empty slots at Rookie / Veteran / Ace levels with personalities: aggressive, sniper, coward.
  - Everyone launches from carriers or in formation at the start.
  - A visible **storm wall** (a shrinking cylinder of dark cloud and lightning) closes in stages. Outside it you take damage over time. The phone and the TV show the zone timer and direction.
  - Last jet standing wins.
  - Downed players **spectate** (follow the killer or cycle through survivors) and can cheer with an emote button.
  - The results show place, takedowns, damage, accuracy and best streak.
- **Modes:**
  - **Battle Royale:** solo, or Duos where two phones share a team with a shared revive. A downed teammate can be "re-launched" once if their partner survives 30 s.
  - **1v1 Duel:** best of 3 or 5 rounds, head-on start, a small arena, and no pickups (or a "pickups on" option). Works as two phones on one TV, one player vs a bot, or online.
  - **Team Dogfight:** 2v2, 4v4 or bots, with respawns, first to N takedowns.
  - **Training:** a guided flight lesson (steering, guns on drones, missile lock, flares vs a training missile, afterburner). Show it the first time.
  - **Free Flight:** no enemies, just fly the arena.
- **Maps** (2–3 original arenas to start):
  - **Archipelago:** tropical islands, a carrier group, and sea stacks to weave through.
  - **Red Canyon:** a desert canyon network for low, tight chases, plus a dam and bridges.
  - **Frozen Fjords:** snowy cliffs, low clouds, and aurora at night.
  - Each has time-of-day presets.
- **Multiplayer:**
  - **Local:** up to 4 players on one TV with split screen (2 side by side, 3–4 quadrants), each with their own phone from the same QR. Extra phones share a leader camera.
  - **Online:** look at how Pickleball's online/ranked rooms connect two households (`src/server/rooms.ts`). Build online **1v1 Duel** first, then Battle Royale with up to 8 human jets across households plus bots.
    - Keep the server authoritative.
    - Measure and log the delay.
    - If online Battle Royale is too much for this task, ship local + bots + online Duel, and leave the rest clearly written up in `docs/STATUS.md`.
- **Cameras:**
  - a chase cam that leans into turns and pulls back at speed;
  - a cockpit view with a simple Sportle HUD;
  - **look-at-target** (hold a button to swing the camera toward your locked enemy);
  - a missile-cam on a hit;
  - a cinematic camera for spectators;
  - never clip into terrain.
- **Presentation:**
  - **Sportle callouts:** LOCKED!, SPLASH ONE!, MISSILE DODGED!, DOUBLE TAKEDOWN!, ZONE CLOSING, TOP 3!, CHAMPION!
  - **Audio:** an original synth-rock soundtrack (`mountSound`, or generated), a jet roar that rises with afterburner, and lock tones (beeping → solid tone).
  - **Kill feed:** clean and friendly, like "Ava's Talon splashed Bot Rex".

## Latency (be honest)

Steering and aiming are continuous, so delay matters. Measure the loopback delay from tilt to steering, and from button to shot, and record both in `docs/STATUS.md`. Never claim it feels instant until it has been measured on real phones over Wi-Fi and cellular.

## Guardrails (same as the rest of the repo)

- **Server-authoritative:** flight, hits, damage, pickups, zone and placings all run on the server, with timestamp/sequence validation.
- **Stack:** no runtime dependencies, native DOM/WebGL, strict TypeScript, and no TypeScript parameter properties (the type stripper can't handle them).
- **Honest testing:** no simulated multiplayer in place of real connections. Synthetic sensors only in tests. Don't present untested phone behavior as tested.
- **Original, family-friendly:** original art, names and sounds only.

## Tests and checks

- **Unit tests** (`tests/jets*.test.ts`). Seed all randomness so failures replay. Cover:
  - **Flight model:** turn rate vs speed, afterburner, air brake, terrain nudge, arena edge.
  - **Guns:** gun rounds hit between ticks at high closing speed, and overheat.
  - **Missiles:** heat-seeker lock and flare decoy, radar-missile lock broken by a hard turn, pulse-mine EMP.
  - **Damage:** damage → down → ejection, and shields.
  - **Storm:** zone stages and storm damage.
  - **Endings:** last-jet-standing win, and Duel rounds best-of-N.
  - **Pickups:** spawn on open sky, never inside terrain.
  - **Bots:** they fight, use pickups, stay in the zone and never fly into the ground.
  - **Inputs:** a phone not in the match is ignored; drop → autopilot → rejoin.
  - **Isolation:** the new material path is off for every other game.
- **Browser smoke test `scripts/jets-smoke.mjs`,** added to `npm run test:browser`.
  - Use `scripts/patient.mjs`, timer polling and **server state**, not per-frame TV waits: CI has no GPU and is slow.
  - It checks that:
    - the TV opens Sky Aces from the hub;
    - two synthetic phones join and set up;
    - banking left turns left;
    - guns fire;
    - a missile locks and fires;
    - flares break a lock;
    - a jet goes down and ejects;
    - the storm shrinks;
    - a Duel round ends and the results show.
- **Screenshots** go in `docs/screenshots/jets/`:
  - each map at two times of day;
  - a dogfight with tracers and missile trails;
  - split screen;
  - the phone controls.
- **All checks green:** `npm run check` and `npm run test:browser` must pass for all games, and GitHub CI must stay green.
- **Docs:** update:
  - `README.md`;
  - `CLAUDE.md` (file list);
  - `docs/STATUS.md` (honest about what was tested only with synthetic sensors);
  - `docs/DEVICE_TESTS.md` (jet phone checks: both grips, buttons reachable while tilting, iPhone Safari permission, Android Chrome).

## Done looks like

From the Sportle start screen I scroll to Sky Aces and pick Battle Royale on Archipelago at sunset. I scan the QR and hold my phone sideways. My Talon launches off a SPORTLE carrier with 11 bots and my brother's jet. I bank through the clouds, grab a crate (heat-seekers!), lock onto a bot, and get "SPLASH ONE!" as its pilot parachutes out. A missile warning buzzes my phone. I pop flares and break hard. The storm wall closes in, and it's down to me and my brother. I win the final dogfight, and the results board shows CHAMPION. Then we run a best-of-5 1v1 Duel in Red Canyon.

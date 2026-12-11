# Prompt: build Sportle Bomber Missions (history campaign)

Paste everything below the line into a new Claude Code session opened on this repo. Build Sportle Sky Aces (`SPORTLE_JETS.md`) **first**: this game reuses its aircraft, weapons and realistic-material code.

---

Build **Sportle Bomber Missions**, the tenth game in Sportle, inside this repo (jsetza/Sportle). Read `CLAUDE.md`, `README.md` and `docs/STATUS.md` first. Every existing game, Sky Aces included, must keep working and look exactly as it does now.

## Goal

A **story campaign** where you are a bomber pilot flying missions through aviation history. Each mission has a briefing, objectives and a debrief. Completing one unlocks the next, so it feels like a war-movie campaign you work through chapter by chapter. Your phone is the yoke (the same steering as Sky Glide and Sky Aces), with buttons for the bomb bay, the bombsight and more. A second phone can join as your **tail gunner** in co-op.

**Style:** the same realistic material path as Sky Aces, tuned per era:
- WWI: canvas and wood biplanes;
- WWII: riveted aluminum props;
- later eras: jets.

Add era-appropriate film grading (a warm sepia tint for WWI, a slightly desaturated look with film grain for WWII), switchable in settings. It is still Sportle: capsule-character crews with era helmets and goggles, Sportle-style mission cards and stars, and a SPORTLE squadron emblem.

## History, kept respectful and kid-friendly

This is a gift for a kid.
- **Settings:** missions are **inspired by** real eras and theaters (the 1918 Western Front, the 1942 Pacific, 1943 Europe, the 1944 Arctic convoys, the 1950s), with a short "From history" fact card in each briefing.
- **Sides:** use **fictional factions** (for example the Allied "Sky League" vs the "Iron Pact"), with original emblems.
  - Never use real national insignia, swastikas or other hate symbols, or real units' or people's names.
  - Never recreate specific real casualties.
- **Targets are military only:**
  - ships;
  - submarines in port;
  - bridges, rail yards, fuel and ammo depots;
  - radar towers, airfields, gun batteries, dams;
  - the occasional giant enemy prototype weapon.
  - **Never** cities, homes or civilians as targets. Mission text and scoring should reward precision. Optional "avoid the village / lighthouse / hospital ship" bonuses are a good way to teach that.
- **No gore:**
  - Ships list, smoke and sink.
  - Buildings collapse into dust.
  - Downed planes trail smoke, and their crews always parachute out.
  - Clean language.

## Reuse, don't rebuild

- **Plug-in:** follow Sky Glide and Sky Aces:
  - pages `/bomber` and `/bomber/phone`;
  - a `BomberScene` on the shared renderer with the opt-in realistic material path from Sky Aces;
  - a server module on the 120 Hz authoritative loop, wired into `rooms.ts`/`index.ts`;
  - `mountSound`;
  - `getAccount` for Sign in;
  - a hub card in `src/client/hub.ts` with original art and a preview built only after the player settles on the card.
- **Shared code from Sky Aces:** reuse, and extend where needed:
  - `src/shared/aircraft.ts`: add heavier, slower handling and per-plane stats;
  - `src/shared/munitions.ts`: add bombs, torpedoes, skip-bombs and rockets;
  - `src/client/aircraftmesh.ts`: add biplane, propeller bomber and jet-bomber parts;
  - `YokeReader` (`src/shared/glideyoke.ts`).
- **Mission data:**
  - Put missions in data (`src/shared/bombermissions.ts`): terrain recipe, weather and time of day, spawn points, objectives, triggers, scripted events and radio lines.
  - Add a new mission by adding data, not code.
  - Use a small, testable trigger system: when X is destroyed, when the player enters zone Y, after T seconds, spawn wave Z, show radio line W.
- **Connection:** room QR pairing, `net.ts` HTTP input + SSE, reconnect, drop → autopilot holds course → rejoin, timestamp/sequence validation.

## The phones

- **Pilot (phone 1):** landscape yoke, with the same setup as Sky Aces: allow motion, set center, learn range, saved per phone, Skip next time.
  - **Buttons:**
    - **BOMB BAY** (open/close; bombs only drop with it open; an open bay adds drag);
    - **DROP** (one, or hold for a stick of bombs);
    - **BOMBSIGHT** (hold: the TV switches to a downward sight view with drift and lead markers);
    - **THROTTLE +/−** (or a throttle slider);
    - era-specific: **TORPEDO**, **ROCKETS** or **SKIP BOMB**;
    - **FLARES/CHAFF** in later eras.
  - **Pause/Menu.**
- **Tail gunner (phone 2, optional co-op):** joins from the same QR.
  - The phone held upright aims the rear turret by pointing (orientation → turret yaw and pitch, with a set center).
  - **FIRE** button.
  - Sees a small turret view on their phone, and their own inset on the TV.
  - With no gunner, an **AI gunner** covers the tail at a lower skill.
  - A third phone can be a **navigator/bombardier**. It sees the map and marks targets, and the pilot's bombsight shows the marks. Make it optional and simple.
- **Fallback:** on-screen controls when motion isn't available, plus keyboard for no-phone play.
- **Feedback:** a haptic tap on Android when hit, and a red edge flash on iPhone. Show damage on the phone: engines, fuel leak, hydraulics, crew OK.

## Flying, bombing and damage (server-authoritative)

- **Bombers handle heavy:**
  - slower roll, wide turns, and a throttle that matters;
  - fuel for long missions, with an honest RTB ("return to base") warning;
  - per-engine damage: lose one engine and the plane yaws and slows; a fire can be put out with an extinguisher button.
  - Arcade-friendly: no stalls into the ground, and a gentle terrain nudge (setting, on by default).
- **Bomb physics:**
  - Bombs keep the plane's velocity, then fall with gravity and drag.
  - The bombsight predicts the impact point from altitude, speed and wind, and shows it.
  - Easy mode shows the impact marker directly; Hard mode shows only crosshair and drift.
- **Weapon types:**
  - **Torpedoes** need low, slow, level drops and then run through the water.
  - **Skip-bombs** bounce across the water at the right height and speed (tested along the path).
  - **Dive-bombing** missions use a dive brake and a release-altitude cue.
- **Enemies:**
  - flak bursts (puffs that do area damage, harder at low altitude over defended zones);
  - fighters with escort AI;
  - searchlights at night;
  - ship anti-aircraft fire.
  - **Escorts:** friendly AI escort fighters sometimes help, and you can call "Escort, cover me!" with a button.
- **Damage:** health per part. A crash or ditching fails the mission. The crew bails out with parachutes, and you can retry from the last checkpoint.
- **Scoring:**
  - **Stars per mission (1–3):** primary objective, bonus objectives, precision, crew survival, time.
  - **Medals:** a ribbon case on the campaign screen.

## The campaign

Four chapters, 12 missions to start. Each mission takes 3–8 minutes and has a cinematic intro flyover, a briefing card (map, objectives, a "From history" fact), radio chatter from your crew (text plus short generated blips, no real voice clips), and a debrief.

1. **Chapter 1 — Canvas Wings (1918, biplanes):**
   - *First Flight:* the training mission. Taxi, take off, fly rings, drop practice bombs on targets.
   - *Supply Line:* bomb an enemy supply depot and rail cars, with two biplane fighters.
   - *The Observation Balloons:* bring down three balloons with rockets before they spot the troops.
2. **Chapter 2 — Pacific Thunder (1942, propeller bombers):**
   - *Carrier Strike:* launch from your carrier, find the enemy fleet in the clouds, and dive-bomb or torpedo the carriers.
   - *Island Airfield:* crater the runway and destroy parked planes before they launch.
   - *Typhoon Convoy:* sink supply ships in a storm at dusk.
3. **Chapter 3 — Fortress Europe (1943–44, heavy bombers with a co-op gunner):**
   - *The Long Run:* a formation bombing run on a factory complex. Hold the formation, survive the flak.
   - *Bouncing Bomb:* skip-bomb a dam at exactly the right height and speed at night.
   - *Bridge Too Far:* destroy a bridge at low level before an armored column crosses.
4. **Chapter 4 — Northern Lights (1944–1950s, from late props to early jets):**
   - *Arctic Convoy:* protect friendly ships by sinking the submarines surfacing around them.
   - *Radar Shield:* knock out radar towers along a fjord at night under searchlights.
   - *The Iron Fortress:* the finale. Take down a giant fictional prototype weapon on a mountain fortress in stages: radar, defenses, then the core. It's a bit over the top, Sportle style.

Missions unlock in order, and finished ones are replayable for stars. Save progress per account when signed in, otherwise in the browser. Add an **Instant Action** mode (pick any unlocked map, era and target type) and a **Mission Select** map that shows chapters and stars.

## Presentation

- Era-appropriate original music: a brass march for 1918, big-band swing on the carrier deck, a tense orchestral sound for the night raids. Generate it or use `mountSound`; nothing copied.
- Prop and engine sounds that change with throttle, flak thumps and bomb whistles.
- Callouts: TARGET DESTROYED!, DIRECT HIT!, BOMBS AWAY!, ENGINE FIRE!, OBJECTIVE COMPLETE, MISSION ACCOMPLISHED ★★★.
- Cameras:
  - chase;
  - cockpit;
  - **bomb cam** (follow the bomb down; skippable);
  - a cinematic flyover;
  - the gunner's view inset;
  - never clip into terrain.

## Latency (be honest)

Measure the loopback delay from tilt to steering, from DROP to release, and from turret aim to gunner fire, and record them in `docs/STATUS.md`. Don't claim it feels instant until it has been measured on real phones.

## Guardrails (same as the rest of the repo)

- **Server-authoritative:** flight, bombs, hits, objectives and stars all run on the server, with timestamp/sequence validation.
- **Stack:** no runtime dependencies, native DOM/WebGL, strict TypeScript, and no TypeScript parameter properties.
- **Honest testing:** synthetic sensors only in tests. No simulated multiplayer in place of real connections. Don't present untested phone behavior as tested.
- **Content:** original art, names and sounds only, fictional factions, and military targets only.

## Tests and checks

- **Unit tests** (`tests/bomber*.test.ts`). Seed all randomness. Cover:
  - **Weapons:**
    - bomb ballistics and that the bombsight's predicted point matches the real impact;
    - the torpedo run window;
    - the skip-bomb bounce window;
    - dive-bomb release.
  - **Damage:** per-engine damage and yaw, fire and extinguisher, fuel and RTB.
  - **Flak:** flak area damage.
  - **Missions:**
    - the trigger system;
    - **every mission is completable**: a scripted planner flies and bombs each one to 1 star;
    - spawns aren't inside terrain;
    - targets are reachable.
  - **Progress:** campaign unlock order, and save/load of progress and stars.
  - **Co-op:** gunner turret aim from orientation, and the AI gunner when there is no gunner phone.
  - **Inputs:** a phone not in the mission is ignored; drop → autopilot → rejoin.
- **Browser smoke test `scripts/bomber-smoke.mjs`,** added to `npm run test:browser`.
  - Use `scripts/patient.mjs`, timer polling and **server state**: CI has no GPU and is slow.
  - It checks that:
    - the TV opens Bomber Missions from the hub;
    - a pilot phone and a gunner phone join and set up;
    - *First Flight* starts, the plane banks;
    - the bay opens and a bomb drops and hits a practice target;
    - the mission completes with stars;
    - the next mission unlocks.
- **Screenshots** go in `docs/screenshots/bomber/`: one mission per chapter, the bombsight view, the campaign map, and the pilot and gunner phones.
- **All checks green:** `npm run check` and `npm run test:browser` must pass for all games, and GitHub CI must stay green.
- **Docs:** update:
  - `README.md`;
  - `CLAUDE.md` (file list);
  - `docs/STATUS.md` (honest about what was tested only with synthetic sensors);
  - `docs/DEVICE_TESTS.md` (pilot and gunner phone checks, both grips, iPhone Safari permission, Android Chrome).

## Done looks like

I open Bomber Missions from the Sportle start screen and see the campaign map with Chapter 1 unlocked. I fly *First Flight* in a canvas biplane with a sepia film look and earn 3 stars. A few missions later I'm in *Carrier Strike*. I take off from a carrier deck, find the enemy fleet through the clouds, open the bomb bay, hold BOMBSIGHT, and line the marker up on a carrier. "BOMBS AWAY!" The bomb cam follows them down: DIRECT HIT, and the ship lists and sinks. My brother is on his phone as my tail gunner, pointing it to shoot down the fighters chasing us. We make it home on one engine, and the debrief shows MISSION ACCOMPLISHED ★★★ and unlocks the next mission.

# Prompt: build Sportle Fishing (cast, hook, reel)

Paste everything below the line into a new Claude Code session opened on this repo.

---

Build **Sportle Fishing**, the eleventh game in Sportle, inside this repo (jsetza/Sportle). Read `CLAUDE.md`, `README.md` and `docs/STATUS.md` first. Every existing game must keep working and look exactly as it does now: Pickleball, Bowling, Kart, Boxing, Golf, Home Run Derby, Poker, Sky Glide, Sky Aces, Bomber Missions, and Daily Sportle.

## Goal

A relaxing, surprisingly tense **fishing game where your phone is the rod**.
- **Cast:** swing the phone overhead and flick it forward.
- **Wait:** watch the bobber.
- **Hook:** when it dips, yank the phone up to set the hook.
- **Reel:** turn your wrist in circles like a reel crank, and lean the rod against the fish's runs so the line doesn't snap.

The TV shows the lake, the line, a cutaway of the fish underwater and everyone's catches. It's calm enough for a grandparent and competitive enough for a family tournament.

**Style:** the Sportle look, meaning the bright low-poly world and capsule characters of Pickleball and Golf, with gorgeous water.
- Warm golden-hour light, mist on the lake at dawn, fireflies at night.
- Ripples where the lure lands, and a splash and jump when a fish fights.
- Every fish has its own color pattern and silhouette.

**Original and kid-friendly.**
- Make up your own fish species. They can be inspired by real fish (a "Sunny Perch", a "Stripe Bass", a "Moon Trout", a rare "Glass Koi"), but use no real fishing-game names, brands, logos or music.
- **Every fish is released.** After the photo moment, it swims home with a little tail flick. No hooks in mouths shown up close, no blood, nothing gross.

## Reuse, don't rebuild

- **Plug-in:** follow how Golf and Home Run Derby are built:
  - pages `/fishing` and `/fishing/phone`;
  - `src/shared/fishing.ts`: spots, fish species and their behavior, scoring, the `RodReader`, and snapshot types;
  - `src/server/fishing.ts`: the 120 Hz authoritative loop, wired into `rooms.ts`/`index.ts`;
  - `src/client/fishing.ts`: the TV page and the phone rod;
  - `src/client/fishscene.ts`: the scene on the shared renderer;
  - `mountSound`, and `getAccount` for Sign in;
  - a hub card in `src/client/hub.ts` (`CARDS`), with "Your phone is the rod", original card art, and a live preview built only after the player settles on the card. Put it before "More soon".
  - Add it to the front-page tour in `hub.ts` (the `tour` order) as well.
- **Motion:** build `RodReader` on the same base as the others.
  - Use the filtering in `src/shared/motion.ts` (`MotionFilter`, `SwingCapture`).
  - Copy the setup patterns from `ClubReader` (golf) and `BatReader` (derby): calibrate, learn range, "✓ Saved on this phone".
  - Extend shared code instead of forking it.
  - **Never** integrate acceleration into a physical position. Use rotation rates and orientation, the same as every other game.
- **Connection:**
  - room QR pairing;
  - `net.ts` HTTP input + SSE, and reconnect;
  - drop → the line holds slack (the fish can't escape during a short drop) → rejoin;
  - timestamp/sequence validation, with each input id applied once.

## The phone (fishing rod)

- **Grip:** portrait, held like a rod handle: screen facing you, top of the phone pointing at the TV.
- **Setup:** allow motion (an explicit tap, iOS `requestPermission`), then point at the TV to center, then do one practice cast to learn the player's range. Skip next time.
- **Cast:**
  - Hold the big **CAST** button, swing the phone back over your shoulder, then flick it forward and let go of the button.
  - **Distance** comes from the forward flick's peak rotation rate. Map it with a curve so a gentle flick is a short, accurate cast and a big one goes far.
  - **Aim** comes from where the phone points (yaw relative to center) at release.
  - **Release timing** matters: too early and the lure goes high and short; too late and it slaps the water close. Show a small "Perfect cast!" when it's in the window.
  - **Side cast:** an optional gesture for getting under tree branches.
  - Judge the release by the phone's own timestamp, like Derby judges swings, so network delay doesn't change the cast.
- **Wait and work the lure:**
  - Small twitches of the rod tip (a quick small tilt up) make the lure dart. Some fish only bite a lure that's being worked; others like it still.
  - The phone shows the bobber state and a gentle **nibble** buzz on Android. On iPhone, show a pulse on screen, since iPhone Safari can't vibrate.
- **Hook set:**
  - When the fish really bites (the bobber goes under, a thump sound, "BITE!" on the TV), **yank the phone up** within the window (about 0.4–0.8 s depending on species).
  - Too early, on a nibble, spooks the fish. Too late and it steals the bait.
  - The window is judged by the phone's timestamp.
- **Reel:**
  - **Turn the phone in small circles** (wrist rotation, like cranking a reel), read from the gyroscope's rotation rate. Faster circles reel faster.
  - Show the crank on the phone, so the player can see it's working.
  - **Fallback:** a big on-screen crank you spin with a thumb, for players who'd rather not do circles or when motion isn't allowed.
- **Fight:**
  - The fish runs left, right or deep. Tilt the rod **the opposite way** (roll) to steer it and tire it out.
  - A **line tension** meter shows green / yellow / red. Reeling while the fish runs pushes tension up; pausing lets the drag give line.
  - In the red too long, the line snaps ("SNAP! It got away…"). Too slack too long, it shakes off.
  - Big fish **jump**: dip the rod (tip down) when it jumps or the hook can pop.
  - **Stamina:** the fish's stamina drains while the line is tight and the rod is leaning the right way. Landing it brings it to the net automatically.
- **Phone screen:** tension, line out in meters, the bobber or lure state, and a big context button: CAST → (waiting) → REEL IN. Plus Pause/Menu. Keep it glanceable: the action is on the TV.
- **No phone:** the TV takes the keyboard for every action.
  - Hold Space and release to cast, with a power bar.
  - Up arrow to hook.
  - Hold Space to reel.
  - Left/right to lean.

## Fish, spots and gear (server-authoritative)

- **Water physics:**
  - The lure flies on an arc, lands, sinks at the lure's rate and drifts with current.
  - The line is drawn as a sagging curve.
  - The server owns lure position, fish positions, bites, tension and catches.
- **Fish AI:** each species has:
  - preferred depth and spots (weeds, rocks, open water, under the dock);
  - time of day;
  - favorite lures;
  - how cautious it is (how many nibbles before a bite);
  - fight style (runs, dives, jumps);
  - size range, weight curve and rarity.
  - Fish are visible as shadows in clear water, so you can cast at them.
- **Spots** (original, 4 to start, each with a time-of-day cycle and weather):
  - **Sunny Lake:** dock, lily pads, a rowboat. The easy starter spot.
  - **Rapids River:** current pushes the lure, and trout hold behind rocks.
  - **Pier at Sea:** waves, bigger and stronger fish, gulls, and a rare giant.
  - **Ice Hole:** drill a hole (tap rhythm), jig the lure straight down, with a short line and sneaky fish.
  - Night variants with a glowing bobber and the "Moon" species that only show at night.
- **Gear:** a few unlocks earned by catching, never bought.
  - Rods: Light (best feel, snaps easier) / Medium / Heavy (strong, harder to cast far).
  - Lures and bait: worm, spinner, popper, jig, fly.
  - Unlocks are saved to the account when signed in, and on the device when not.
- **Catch Book:** every species, with a silhouette until caught.
  - It records biggest weight and where it was caught.
  - Golden badges for rare fish and personal bests.
- **The catch moment:**
  - The camera swings in.
  - The capsule character lifts the fish, and a weight scale slides in.
  - "NEW PERSONAL BEST!" / "RARE CATCH!" / "First Glass Koi!"
  - A photo card the player can save.
  - Then the release: the fish swims home.

## Modes

- **Free Fishing:** relax, any spot, no timer, music low.
- **Tournament:** 1–4 players on one TV, each with their own phone from the same QR, plus bots if wanted.
  - 5 or 10 minutes, and the heaviest **3-fish bag** wins.
  - Live leaderboard on the TV, with a big-fish alert when someone hooks a monster.
- **Big Fish Hunt:** one giant species per spot. Whoever lands it first wins. It takes patience, the right lure and a long fight.
- **Challenge Ladder:** short goals like "Catch 3 Sunny Perch", "Cast to the lily pad", "Land a 4 kg fish on the Light rod". They're good training, and the first one teaches every motion.
- **Online Tournament:** two households, the same spot and the same fish seed, with a shared leaderboard.
  - Use how Pickleball's online rooms connect two households (`src/server/rooms.ts`).
  - If this is too much for one task, ship local + bots first and write the rest up honestly in `docs/STATUS.md`.
- **Daily Sportle:** add 2–3 fishing templates to the pool in `src/shared/daily.ts`, with server-checked results in `src/server/daily.ts`. For example:
  - "Catch a fish over 3 kg at the Pier";
  - "Land 3 fish in 5 minutes";
  - "Make a Perfect cast 5 times".
  - Keep `tests/daily.test.ts` passing and update the template count it expects.

**Multiplayer on one TV:** all players fish the same spot from the shore or dock, side by side; there's no split screen. Each line and bobber gets its player's color and name tag. The underwater cutaway follows whoever is fighting a fish (picture-in-picture when two fish are on at once).

**Bots:** a few personalities (Patient Pat, Lucky Lu, Pro Ray) at Easy/Normal/Expert. They cast, miss bites and lose fish at believable rates. Seeded so tests replay.

## Graphics and sound (on the shared renderer)

- **Water:**
  - moving normals, sky reflection, sun glint, and depth tint (clear in shallows, dark in deep water);
  - ripples where the lure lands and where fish rise;
  - a splash particle burst on jumps.
- **Underwater cutaway:** an inset or split showing the lure, the fish closing in and the fight. It's the "money shot" that makes waiting exciting.
- **Line:** a thin curve that sags when slack and goes straight and glints when tight, and turns red near snapping.
- **Cameras:**
  - over-the-shoulder for the cast, which follows the lure out;
  - a bobber close-up when a bite is near;
  - a fight cam;
  - a catch photo cam.
  - Never clip into water or terrain.
- **Performance:**
  - Reuse the renderer's quality levels and `autoTune`. Low turns off reflections and the cutaway's extras.
  - Run a z-fighting check on the new scene, like `scripts/dev/find-zfighting-glide.ts`, because water planes, docks and lily pads all stack near the same height.
- **Sound:**
  - lake ambience: birds, insects, waves at the pier, wind on ice;
  - the reel's click, which speeds up with cranking;
  - the drag's screech under high tension;
  - a splash, and a happy jingle on a catch;
  - a calm original soundtrack (`mountSound`, or generated).
  - **No house track.** It's been removed from the project.
- **Callouts:** BITE!, HOOKED!, PERFECT CAST!, HE'S RUNNING!, SNAP!, LANDED!, NEW PB!, RARE CATCH!

## Latency (be honest)

The hook set and cast are timed, so judge them by the phone's own timestamps, like Derby. Reeling and leaning are continuous. Measure the loopback delay from phone motion to line response and record it in `docs/STATUS.md`. Don't claim it feels instant until it has been tried on real phones over Wi-Fi and cellular.

## Guardrails (same as the rest of the repo)

- **Server-authoritative:** fish, bites, tension, snaps, catches and scores all live on the server, with timestamp/sequence validation.
- **Stack:** no runtime dependencies, native DOM/WebGL, and strict TypeScript. No TypeScript parameter properties (the type stripper can't handle them). Relative imports end in `.ts`.
- **Honest testing:**
  - No simulated multiplayer in place of real connections.
  - Synthetic sensors only in tests.
  - Don't present untested phone behavior as tested.
  - In particular, the reel-circle reading must be marked "synthetic only" until it's been tried on a real iPhone and Android.
- **Original, family-friendly:** original names, art and sounds, and every fish is released.

## Tests and checks

- **Unit tests** (`tests/fishing*.test.ts`), with seeded randomness. Cover:
  - **`RodReader`:**
    - the cast flick → distance curve and aim;
    - release timing windows;
    - twitch vs. hook-set told apart;
    - reel circles → reel speed;
    - the lean;
    - normal holding never triggers a cast or hook.
  - **Lure:** arc and landing, sink rate, current drift.
  - **Bites:** nibble → bite → hook window; early and late hook-sets.
  - **Fight:** tension rises when reeling against a run; snap after too long in the red; slack shake-off; jump + dip; stamina drain only while leaning the right way.
  - **Fish:** species pick by spot, depth, time and lure; weights stay inside each species' range; the rare fish's rate.
  - **Modes:** tournament bag (best 3) and ties; the Big Fish Hunt win.
  - **Daily templates:** the new fishing templates pass and fail correctly.
  - **Bots:** they catch fish at believable rates.
  - **Inputs:** a phone not in the match is ignored; drop → slack hold → rejoin.
- **Browser smoke test `scripts/fishing-smoke.mjs`,** added to `npm run test:browser`, plus a synthetic phone helper `scripts/fishing-phone.mjs`.
  - Use `scripts/patient.mjs` (`slow()`), timer polling and **server state**, not per-frame TV waits: CI has no GPU and is slow.
  - Record short-lived events (a bite, a snap) continuously in a page-side log, and only grade events you timed exactly.
  - It checks that:
    - the TV opens Fishing from the hub;
    - two synthetic phones join and set up;
    - a cast lands at the expected range;
    - a bite comes;
    - a hook-set lands it;
    - reeling brings it in;
    - an over-tension fight snaps;
    - a tournament ends and the results show.
- **Screenshots** go in `docs/screenshots/fishing/`:
  - each spot at day and night;
  - a cast in flight;
  - the underwater cutaway during a fight;
  - a catch photo;
  - the phone in each state.
- **All checks green:** `npm run check` and `npm run test:browser` must pass for all games, and GitHub CI must stay green.
- **Docs:** update:
  - `README.md`;
  - `CLAUDE.md` (file list, in the same style as the other games);
  - `docs/STATUS.md` (honest: synthetic sensors only until real phones);
  - `docs/DEVICE_TESTS.md` (rod checks: portrait grip, a cast that doesn't throw the phone, reel circles on iPhone Safari and Android Chrome, the hook-set yank, the on-screen crank fallback).
  - **Safety:** add a one-line on-screen tip at setup: "Hold on tight. Use the wrist strap if your case has one."

## Done looks like

From the Sportle start screen I scroll to Fishing and pick a 5-minute Tournament at Sunny Lake at sunset with my sister and two bots. We scan the QR and hold our phones like rods.
- I swing back and flick, and get "PERFECT CAST!" as my lure lands by the lily pads.
- I twitch it twice. The bobber shivers… then goes under, "BITE!", and I yank up: "HOOKED!"
- The underwater cutaway shows a Stripe Bass diving. I lean left, crank in circles, and ease off when the tension goes red.
- It jumps, I dip the rod, and it's "LANDED! 2.4 kg, NEW PB!"
- My character holds it up for the photo, then lets it swim home.
- With ten seconds left my sister hooks a Glass Koi. "RARE CATCH!" flashes on the TV, and she wins the bag by 300 g.

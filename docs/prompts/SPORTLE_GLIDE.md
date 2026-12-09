# Prompt: build Sportle Sky Glide

Paste everything below the line into a new Claude Code session opened on this repo.

---

Build **Sportle Sky Glide**, the eighth game in Sportle, inside this repo (jsetza/Sportle). Read `CLAUDE.md`, `README.md` and `docs/STATUS.md` first. Every existing game (Pickleball, Bowling, Kart, Boxing, Golf, Home Run Derby, Poker) must keep working exactly as it does now.

## Goal

A third-person aerial gliding race through a **blocky voxel world**. Your Sportle capsule character wears glider wings and dives off a sky island, then swoops through floating rings, canyon tunnels, waterfalls and cave arches, riding warm updrafts to climb back up. Your phone is the flight yoke: tilt it left and right to bank, and pitch it forward and back to dive and climb.

The feel is relaxing to fly but exciting to race, like classic motion-controlled air sports, in a chunky cube-built world with a Sportle twist.

**Style: "Sportle meets voxel."**
- The world is built from cubes: grass-topped dirt islands, stone cliffs, sand and water, tree blocks, glowing crystal blocks, all in Sportle's bright palette and lighting, with clean flat colors and simple per-face shading. Bloom on glowing blocks.
- The Sportle capsule characters stay recognizable: blocky wings, a trail of small cube particles behind them, Sportle LED boards built from blocks, and the SPORTLE wordmark spelled out in giant floating blocks on the start island.
- **This is an original game.** Don't copy Minecraft or any other game: no "Elytra", creepers, endermen, named blocks, textures, sounds, UI or logos, and no Mojang/Microsoft/Nintendo names. Blocky voxel art is a style; every asset, name and sound must be Sportle's own. Use only colors and simple procedural patterns for textures, never copied texture files.

## Reuse, don't rebuild

- **Game plug-in:** Golf, Derby and Poker are the latest examples (`src/*/golf*.ts`, `src/*/derby*.ts`, `src/*/poker*.ts`):
  - TV + phone pages: `/glide` and `/glide/phone`;
  - a `GlideScene` on the shared renderer (`src/client/renderer.ts`);
  - a server module on the 120 Hz authoritative loop, wired into `rooms.ts`/`index.ts`;
  - `mountSound`;
  - `import { getAccount } from "./account.ts"` for Sign in;
  - a start-screen card in `src/client/hub.ts` (`CARDS`) with original blocky card art and a flying preview. The preview is built only after the player settles on the card.
- **Voxel rendering on the shared renderer:**
  - Build terrain as **chunked, merged meshes**: only exposed faces, and one draw call per chunk and material.
  - Cull chunks behind the camera, and add distance fog.
  - It must run smoothly in a normal laptop browser and stay playable on Medium/Low graphics. Reuse the renderer's quality levels.
  - Run `scripts/dev/find-zfighting.ts` so faces don't flicker.
- **Connection:** room QR pairing, `net.ts` HTTP input + SSE, reconnect, drop → glide on autopilot → rejoin, timestamp/sequence validation. Steering is continuous (like Kart): send at a steady 30–60 Hz, and let the server smooth it.
- **Motion:** `src/shared/motion.ts` (`MotionFilter`, time-based smoothing) and Kart's `SteerReader` approach for centring, range and dead zone. Keep yoke reading in its own Glide file.

## The phone (flight yoke)

- **Grip:** both hands, phone in landscape like a small yoke, screen facing you. Handle both landscape orientations.
- **Setup:**
  1. Allow motion. Ask from an explicit tap: iOS needs `DeviceOrientationEvent.requestPermission`.
  2. Hold level and tap to set **center**.
  3. Tilt fully left and right, then pitch forward and back, to learn the player's range.
  4. Show "✓ Saved on this phone".
  5. Offer Skip next time.
- **Controls:**
  - **Bank (roll):** tilt left or right turns.
  - **Pitch:** tip the top away to dive (gains speed) and toward you to climb (costs speed).
  - Dead zone, gentle response curve, sensitivity setting (Gentle/Normal/Sharp) and an **Invert pitch** option, all saved per phone.
  - Smooth time-based, so 60 Hz and 120 Hz phones fly the same.
- **Buttons:**
  - Big **BOOST** button (right thumb): uses a boost charge from rings or crystals.
  - **BRAKE / FLARE** (left thumb): slows sharply for tight tunnels.
  - Small **Pause/Menu**.
  - Haptic tap on Android, visual flash on iPhone.
- **Optional gestures,** off by default and settable: a quick **flick up** does a barrel roll (a small speed burst, with a cooldown). A **shake** recovers faster after a crash. Normal flying must never trigger them.
- **Screen:** your place, ring streak, boost charges, a little attitude indicator of your current bank and pitch, and lap/checkpoint progress. Keep it glanceable: the race is watched on the TV.
- **Fallback:** if motion isn't available, show on-screen controls (a thumb pad for bank/pitch plus BOOST), so it's still playable. The TV also accepts keyboard controls for no-phone play: arrows/WASD plus Space for boost.

## Flying and the race (server-authoritative)

- **Flight model:** arcade, not simulation.
  - Speed comes from pitch, like real gliding: diving trades height for speed, and climbing spends it.
  - A gentle minimum speed, so you never stall into frustration.
  - **Updrafts** (glowing columns of rising cube particles) lift you.
  - Boost adds a short burst.
  - Banking turns, with a little auto-level when the phone is held near center.
  - A soft "nose-up" assist near the ground, so beginners skim rather than crash. It's a setting, on by default.
- **Rings:**
  - **Gold rings** on the racing line give a small boost and build a **streak**; a missed ring breaks it.
  - **Blue boost rings** give a big burst.
  - Checkpoint rings count laps and course progress; missing one makes you loop back, with a clear arrow.
  - Ring hits are tested by the flight path between ticks, so a fast glider can't skip through.
- **Crashes:**
  - Hitting a block slows and bounces you, with a short "tumble" and quick recovery.
  - Big crashes respawn you at the last checkpoint after about 1.5 s.
  - No permanent damage: it stays friendly.
- **Courses:** 4 original courses to start, each with its own landmarks and a different line:
  - **Sky Islands:** floating grass islands, waterfalls off the edges, and arches between them.
  - **Crystal Caverns:** dive into a mountain and weave through glowing crystal tunnels, then burst out.
  - **Canyon Run:** a narrow red-stone canyon with a river, rock arches and updraft vents.
  - **Night Lantern Town:** a blocky village at night with lanterns, through towers and under bridges.

  Each course is a point-to-point race or 2–3 laps (a course setting), about 60–120 s per run, with a minimap and the racing line shown by rings.
- **Modes:**
  - **Solo vs bots:** up to 7 bot gliders (Rookie / Club / Pro) following the racing line with personality.
  - **Time trial** with a ghost of your best run, saved in the browser.
  - **Ring Challenge:** free flight on a course, collecting as many rings as possible in 90 s.
  - **Local multiplayer:** up to 4 players on one TV with split screen (2 side by side, 3–4 as quadrants), each with their own phone on the same QR. More phones fall back to a shared leader camera.
  - **Online (later, not this task):** keep the room design ready for two households, but don't build it now.
- **Cameras:**
  - **Chase camera** behind and above your glider. It leans into turns and pulls back at speed.
  - A closer cockpit-ish view.
  - A **broadcast** camera for spectators.
  - It must never clip into blocks: push it in front of terrain.
- **Presentation:**
  - Callouts in Sportle style: RING STREAK x5!, BOOST!, NICE DIVE!, BARREL ROLL!, CHECKPOINT, FINAL LAP!, position changes.
  - Cube-particle trails, wind streaks at speed, and soft wind and whoosh sounds that rise with speed.
  - A results board with times, ring counts and best streaks.

## Latency (be honest)

Steering is continuous, so delay matters, as in Kart. Measure the loopback delay from tilt to steering and record it in `docs/STATUS.md`. Don't claim it feels instant until it's been measured on real phones over Wi-Fi.

## Guardrails (same as the rest of the repo)

- Server-authoritative flight, rings, laps and placings. Timestamp/sequence validation, each input id applied once. No runtime dependencies. Native DOM/WebGL. Strict TypeScript.
- No simulated multiplayer in place of real connections. Synthetic sensors only in tests. Never claim real-world angles or exact phone position. Don't present untested phone behavior as tested.
- Original art, names and sounds only. Nothing from Minecraft or other games.

## Tests and checks

- **Unit tests** (`tests/glide*.test.ts`):
  - **Yoke reading:** center, range, dead zone and curve; both landscape grips; the same tilts at 60/120 Hz give the same input; invert pitch.
  - **Flight model:** diving speeds you up and climbing slows you; minimum speed; updraft lift; boost; ground assist.
  - **Rings:** ring hits found between ticks at high speed; streak building and breaking; checkpoint order, wrong way and loop-back.
  - **Crashes:** crash and respawn.
  - **Courses:** every course has all rings reachable along the racing line, no checkpoints inside blocks, and solid ground under respawns.
  - **Bots:** bots finish every course without getting stuck.
  - **Inputs:** a phone not in the race is ignored; drop → autopilot → rejoin.
  - Seed all randomness so failures replay.
- **Browser smoke test `scripts/glide-smoke.mjs`,** added to `npm run test:browser`. Use `scripts/patient.mjs`, timer polling and **server state**, not per-frame TV waits: GitHub CI has no GPU and is very slow. Measure turns by adding up heading changes in game time, only after the glider is flying freely.
  - The TV opens Sky Glide from the hub.
  - Two synthetic phones join and set up.
  - Banking left turns left and pitching forward dives.
  - BOOST works.
  - A ring is collected.
  - A checkpoint and a lap count.
  - The results show.
- **Screenshots** of each course, split screen, the start island with the block SPORTLE sign, and the phone yoke go in `docs/screenshots/glide/`.
- **All checks green:** `npm run check` and `npm run test:browser` must pass for all games, and GitHub CI must stay green.
- **Docs:** update `README.md`, `CLAUDE.md` (file list), `docs/STATUS.md` (honest about what was tested only with synthetic sensors) and `docs/DEVICE_TESTS.md` (glide phone checks: both grips, iPhone Safari permission, Android Chrome, steering feel).

## Done looks like

From the Sportle start screen I scroll to Sky Glide, pick a course and solo or multiplayer, and scan the QR with my phone. I hold it sideways like a yoke and set the center. My blocky Sportle character dives off a floating island past a giant block SPORTLE sign. Tilting banks me through a string of gold rings, and pitching forward dives me into a crystal cave. I hit BOOST out of the tunnel, ride an updraft over a waterfall, and cross the finish ahead of the bots. The results board shows my time and best ring streak.

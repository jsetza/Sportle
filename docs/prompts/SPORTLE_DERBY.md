# Prompt: build Sportle Home Run Derby

Paste everything below the line into a new Claude Code session opened on this repo.

---

Read `CLAUDE.md`, `README.md` and `docs/STATUS.md` first. Pickleball, Bowling, Kart, Boxing and Golf must keep working exactly as they do now.

## How this maps onto Sportle (notes from the repo, read before the spec)

- **How a game plugs in:** Golf (`src/*/golf*.ts`) and Boxing (`src/*/box*.ts`) are the most recent and complete examples:
  - TV + phone pages (`/derby` and `/derby/phone`) and a scene subclass on the shared renderer;
  - a server module on the 120 Hz authoritative loop, wired into `src/server/rooms.ts` and `src/server/index.ts`;
  - `mountSound` for Music & sound;
  - `import { getAccount } from "./account.ts"` for the optional Sign in button;
  - a card in the start-screen strip (`src/client/hub.ts`, `CARDS`) with original card art and a ballpark preview.
- **Sessions and pairing:** rooms, pairing tokens and the QR (`rooms.ts`, `qr.ts`), and `net.ts` authenticated HTTP input + SSE snapshots with reconnect. Phones keep their seat across "play again" in the other games, so do the same here.
- **Timing and dedup:** every phone input already carries a timestamp and a sequence number, and the server validates both. Swings are applied once per id; follow the bowling/golf swing ids.
- **Server authority:** "the active game instance should decide" means the **server** owns the pitch state, contact timing, ball flight, home-run/fair/foul resolution and scoring, as in every Sportle game. The TV shows server snapshots and the phone only sends swings. Keyboard Space and the on-screen Swing button go through the same server input path, tagged as fallback power.
- **Personal best:** there are optional accounts (`src/server/accounts.ts`). Saving a personal best to the account when signed in, with local browser storage otherwise, is the natural fit. Keep it simple and documented.
- **Motion:** use `src/shared/motion.ts` (`MotionFilter`, `SwingCapture` peak reading), keeping baseball-specific detection in its own Derby file. The existing games' controls must not change.
- **Tests:**
  - Unit tests in `tests/derby*.test.ts`.
  - Browser smoke `scripts/derby-smoke.mjs`, added to `npm run test:browser`. Use `scripts/patient.mjs`, timer polling and **server state** rather than per-frame TV waits, because GitHub CI has no GPU and is very slow. Seed any randomness in tests so failures replay.
  - Screenshots go in `docs/screenshots/derby/`.
  - `npm run check` and `npm run test:browser` must pass for all games, and GitHub CI must stay green.
- **Honesty:** synthetic sensors only in tests. Never claim real bat speed or real distances; feet are the game's scale. Don't present untested phone behavior as tested. Update `README.md`, `CLAUDE.md` (file list), `docs/STATUS.md` and `docs/DEVICE_TESTS.md`.
- **Original look:** an original futuristic ballpark. No real teams, leagues, players or stadium names.

## The spec (from the owner)

# Build Home Run Derby for Sportle

Build a playable 3D Home Run Derby mode inside the existing Sportle web app. The main screen shows the batter, incoming pitch, stadium, and ball flight. Players scan a QR code to use their phone as a motion controller, then physically swing the phone like a baseball bat. Provide a keyboard and on-screen swing button so the full game can also be played without a phone.

The feel should be arcade sports with an original futuristic ballpark. A first-time player should understand how to swing within one pitch. Players who get the timing down should be able to deliberately pull the ball, hit it up the middle, or go opposite field.

Implement this as a working game mode inside Sportle.

## 1. Integrate with the existing app

Inspect the repo before coding. Find how pickleball and bowling handle game selection, 3D rendering, QR pairing, phone motion, controller messages, sessions, and sound. Reuse the existing architecture and dependencies where they fit.

- Add Home Run Derby to the main game selection screen.
- Use Sportle's existing session and QR pairing flow. After pairing, the phone should show the batting controller for the active session.
- Keep the phone connected when the player restarts the derby. If Sportle already supports keeping a controller connected between games, use that behavior here too.
- Make the game playable from the main screen while a phone is disconnected.
- Keep baseball-specific motion detection and tuning scoped to Home Run Derby so the existing sports retain their controls.

## 2. Game setup and round flow

Make **Solo Derby** the default. Each player gets **10 pitches**. The goal is to earn the highest score, with home runs, longest home run, and best streak tracked separately.

1. The player opens Home Run Derby and pairs a phone or starts with keyboard controls.
2. Offer a short, skippable practice session with three slower pitches. Practice swings and practice pitches leave the official score untouched.
3. Before each official pitch, show a clear ready state, then animate the pitcher's windup and delivery.
4. Allow one committed swing per pitch. A pitch ends when the ball is hit, missed, fouled, or passes the plate without a swing. Each outcome consumes one pitch.
5. Show the result after the play resolves. Give home runs enough screen time to watch the ball clear the wall or hit a target. Move through misses and fouls more quickly.
6. At the end, show total points, home runs out of 10 pitches, longest fair home run, and best home run streak. Include **Play Again** and **Back to Games**.
7. Save the solo personal best through Sportle's existing persistence if available. Otherwise, use local browser storage.

For the first few pitches, throw recognizable fastballs near the center of the zone. Later pitches can vary speed and location within a hittable range. Use the same windup rhythm so players can learn to read the ball after release. Tune pitch speed, spacing, and contact windows from one place.

If the existing session system supports multiple named players, add **Pass-and-Play Derby** for two to four players on the same screen. Players take turns with one paired phone, each gets 10 pitches, and everyone sees the same pitch sequence. Rank by total score, then home runs, then longest home run. Show a shared place if all three are tied. Finish and verify Solo Derby first.

## 3. Phone controller and swing detection

Design the phone as a simple handheld controller. Show connection status, the currently active player, handedness, **Calibrate**, and a large **Tap to Swing** fallback. The ball and most game feedback belong on the main screen so the player can keep their eyes on the pitch.

### Setup and calibration

- Request motion sensor permission from an explicit tap when the browser requires it.
- Ask the player to hold the phone comfortably in their batting hand, keep it still briefly, and make one comfortable practice swing. Use calibration to estimate the resting sensor noise and a usable motion range.
- Offer right- and left-handed batting. Mirror the batter stance, input mapping, and relevant camera composition. The same timing concept should apply to both hands.
- Provide an easy recalibration button. If motion permission is denied, motion data is unavailable, or the browser lacks a sensor, keep **Tap to Swing** usable.
- Include one short instruction to hold the phone securely and clear space around the player. Tune the motion so a compact swing can reach full in-game power.

### Swing recognition

- Use the motion inputs available in the browser, such as rotation rate and acceleration, with the repo's existing sensor pipeline where possible. Treat them as signals for detecting a swing and estimating relative intensity.
- Distinguish a deliberate swing from sensor noise, ordinary grip movement, a tap on the phone, and the backswing. A backswing followed by a forward swing should produce one game action.
- Capture the action near the qualifying forward motion. Avoid waiting for the entire follow-through before sending the swing.
- Estimate power from the brief motion around the swing, smooth noise, normalize against calibration, and cap the effect. Use a forgiving default when the sensor signal is incomplete.
- Attach timing information and a unique input ID to the swing event. Use the existing synchronization or latency compensation if available. Otherwise, use available latency measurements conservatively and keep a small, bounded tolerance so a little network jitter does not ruin a well-timed hit.
- Debounce on the controller and deduplicate on the main screen. Ignore stale events, duplicate messages, and any swing tied to a previous pitch. The active game instance should decide whether input counts and record at most one swing per pitch.
- If a controller disconnects between pitches, pause before throwing the next pitch until it reconnects or the player chooses a fallback. If the ball is already in flight, let that pitch resolve. Keep the round score after reconnecting.
- Map **Space** and the on-screen **Swing** button through the same game input path. Give these controls a consistent baseline power that can hit home runs with good timing. Ignore keyboard auto-repeat.

## 4. Batting and ball flight

Make timing the most important skill. Use the actual progress of the pitch toward the contact point to judge the swing. Keep the first few pitches forgiving and tune timing so players can improve by watching the release and ball approach.

| Swing result | Expected outcome |
| --- | --- |
| Very early or very late | Swing and miss |
| Early edge of contact | Weak pull-side contact or pull-side foul |
| Slightly early with good contact | Fair ball to the pull side |
| Centered contact | Strong hit toward center field |
| Slightly late with good contact | Fair ball to the opposite field |
| Late edge of contact | Weak opposite-field contact or foul |

For a right-handed batter, pull side is left field. For a left-handed batter, pull side is right field. Mirror this mapping without changing the stadium or its foul poles.

- Use contact quality to drive exit speed and a plausible range of launch angles. Add a capped contribution from phone swing intensity. A compact, well-timed swing should be capable of a home run. A hard swing at the wrong time should still miss or make weak contact.
- Vary trajectory based on the actual hit inputs. Good contact should produce both lower line drives and towering fly balls as launch conditions vary. Keep optional phone angle input subtle and use it only if it feels consistent across supported devices.
- Simulate the ball in 3D with gravity and use the actual trajectory to resolve whether the hit is fair, clears the wall, or strikes a target. Check crossings between simulation steps where needed so a fast ball cannot skip through a wall or target at a lower frame rate.
- Count a home run when a fair airborne ball clears the top of the outfield wall. A fair ball that lands inside the field is an in-play hit. A ball that hits the wall below the top stays in play. A target bonus requires a valid home run.
- Display estimated home run distance in feet using the field scale. Measure from home plate to the projected landing point. Use that same definition for the round record and personal best.
- Give feedback after each pitch. Examples include **Early · Pulled foul**, **Late · Opposite-field fly ball**, and **Perfect timing · 412 ft home run**. Keep the ball visible while the feedback appears.

Default tuning should make a home run reliably achievable with the fallback input on a clean center pitch. Verify that intentionally early and late swings produce different spray directions.

## 5. Scoring and stadium targets

Use these starting rules and keep the scoring values configurable.

| Result | Points |
| --- | --- |
| Fair hit that stays in the park | 25 |
| Home run | 100 |
| Active target hit on a home run | +50 |
| Home run of at least 425 ft | +25 |
| Swing and miss, taken pitch, or foul | 0 |

Do not stack the fair-hit points on top of the home run base score. Award each bonus once per pitch. For example, a 430-foot home run that hits the active target earns **175 points**. Show each award as the score updates so the player knows what earned it.

Track consecutive home runs and show the current streak. Any pitch without a home run breaks the streak. Keep streaks as a round stat for the first version.

Place reachable targets beyond the outfield wall in left, center, and right field. Mark one as active per pitch. Change the active target **between pitches**, so players can see it before swinging and learn which timing sends the ball there. Use shape, glow, and a label to show the active target. Detect a target hit with the ball's trajectory. If the ball flies close without intersecting it, award the standard home run points.

## 6. Ballpark, camera, and presentation

Create an original stadium with a dark evening sky, strong stadium lights, a clear foul line on each side, readable distance markers, and a lively scoreboard. Use Sportle's existing art direction where it fits. Keep the incoming baseball high contrast against the pitcher and background.

- Start with a camera just behind and slightly beside the batter, positioned so the pitcher, ball, and plate are visible.
- Play a readable pitching windup and batting swing. Sync the bat crack and impact effects to the contact event.
- After contact, smoothly follow the ball toward the outfield while keeping the wall and active target in view. Return to the batting camera before the next delivery.
- Use a brief trail on strong contact so the ball stays readable in flight. Give home runs a distinct sound and crowd reaction. Make target hits visibly different from ordinary home runs.
- Give great hits enough time to land or visibly clear the wall. Let players advance past celebration once the result is known.
- Keep the live HUD focused on **pitch number, score, home runs, and streak**. Put distance and contact feedback near the result. Keep controls readable on smaller displays.
- Respect reduced-motion preferences by using a steadier camera with less shake and fewer effects. Use clear text or icons alongside color for important states. Support mute through Sportle's existing setting or a local toggle.
- Make this run smoothly in a normal laptop browser. Prefer reusable geometry and modest particle counts. Keep the device controller screen lightweight.

## 7. Round state and edge cases

Use explicit round and pitch states for setup, ready, pitch in flight, ball in play, result, and round complete. Drive pitch consumption and scoring from the resolved outcome. Keep animations and sound tied to state changes so rerenders and repeated messages cannot award points twice.

Handle these cases through the normal UI:

- Sensor permission is denied or no usable sensor data arrives.
- The phone pairs after a keyboard-controlled round has started.
- The phone drops connection and reconnects during a round.
- The player taps twice, holds Space, or sends both phone and keyboard input around the same moment.
- A delayed swing from the last pitch arrives during the next pitch.
- The player restarts while a pitch is active or returns to the game menu.
- The last pitch is a home run and its bonuses need to appear before final results.
- A fair fly ball hits below the wall top, clears the wall, or travels outside a foul pole.
- A player starts a second round and all per-round stats reset while their personal best remains saved.

## 8. Verify the finished game

Run the project's relevant build and checks. Open Home Run Derby through the actual Sportle menu and complete a 10-pitch round with the fallback controls. Verify a miss, foul, fair hit, home run, target bonus, final scoreboard, and replay.

If a physical phone and an accessible test server are available, scan the actual QR code and test permission, calibration, a compact forward swing, backswing rejection, left-handed controls, disconnect, and reconnect. Use simulated sensor events to check edge cases where helpful. State clearly which phone behavior was verified on a real device and which was verified only through simulation.

Check that pickleball and bowling still open and their existing controller paths work. Prefer shipping a complete, polished Solo Derby over adding extra features before the core game feels right.

When finished, summarize what was implemented, how to open the game, which checks passed, and which settings control pitch speed, swing sensitivity, timing windows, and scoring.

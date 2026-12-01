# Prompt: build Sportle Golf

Paste everything below the line into a new Claude Code session opened on this repo.

---

Build **Sportle Golf**, the fifth game in Sportle, inside this repo (jsetza/Sportle). Read `CLAUDE.md`, `README.md` and `docs/STATUS.md` first. Pickleball, Bowling, Kart and Boxing must keep working exactly as they do now.

## Goal

A relaxed, family-friendly 3D golf game in the browser. Your phone is the club: you take your stance, swing it like a real golf swing, and the ball flies on the TV. It should look and feel like the same product as the other Sportle games: same renderer, capsule characters, menus, phone pairing and setup feel. Easy to pick up, satisfying to get good at.

This is an **original game**. Don't copy any existing golf game: no borrowed characters, course names or layouts, sounds or looks.

## Reuse, don't rebuild

- **Rendering:** `src/client/renderer.ts` and the scene builders. Add a `GolfScene` like `BowlScene`/`KartScene`/`BoxScene`.
- **Look:** the same characters, outfits, LED boards, callout style, effects, and Music & sound (`mountSound`). Account sign-in comes from importing `./account.ts`, as the other games do.
- **Connection:** rooms, pairing QR, `net.ts` HTTP input + SSE, reconnect, drop → pause → resume, reload → one-tap rejoin, timestamp/sequence validation.
- **Phone:** the same setup style and `src/shared/motion.ts` (`MotionFilter`, `SwingCapture` peak reading).
- **Server:** the fixed 120 Hz authoritative loop. Ball flight, bounces, rolls, wind, lies, strokes and scoring all run on the server.
- **Hub:** add a **Golf** card to the start-screen strip (`src/client/hub.ts`) with original card art; its course previews like the other games. It lives at `/golf` (TV) and `/golf/phone`.

## How the phone plays

- **Grip:** hold the phone in both hands like a club grip, screen facing you, top of the phone pointing down at the ball.
- **Setup:**
  1. Allow motion.
  2. Choose your hand.
  3. Address the ball (hold still): this sets the neutral pose.
  4. Take 2 practice swings so the phone learns your normal swing speed.
  5. Show "✓ Saved on this phone".
- **Aim:** before the shot, a thumb pad or left/right tilt rotates the aim line on the TV. Pick a club with a big button (Driver, Wood, Iron, Wedge, Putter). The game suggests a club for the distance, and the player can change it.
- **Swing:** press and hold the big SWING button, take the backswing, then swing through. The swing is read with `SwingCapture` at the swing's peak.
  - **Power:** from the peak swing speed relative to this player's saved normal swing. A gentle swing is a short shot; there's a cap and an "overswing" zone that adds a bit of error.
  - **Direction:** from the swing path's left/right component. Swinging across the ball gives a fade or draw, and the face angle (phone roll) at impact adds a slice or hook, mirrored for left-handers.
  - **Putting:** a small, smooth pendulum stroke. Power maps to distance on the green, with a clear distance readout and a slope arrow.
  - Gentle waves and walking with the phone must not hit the ball.
- **Feedback on the phone:** the club, the distance to the pin, the wind, a live tempo/power meter while swinging, and after the shot: carry, total and how far it curved. Buzz on contact on Android; a visual flash on iPhone, which has no web vibration.

## The game

- **Ball physics (server):** launch angle per club, carry, a simple spin model (backspin stops it, sidespin curves it), wind, bounce and roll that depend on the surface (fairway, rough, sand, green, water, out of bounds), and the slope on greens. The same swing should give a similar result: keep randomness small and explainable.
- **Rules:** stroke play, 9 holes (par 3–5), penalty strokes for water and out of bounds with a sensible drop, a "pick up" after 10 strokes so nobody gets stuck. Show a classic scorecard on the TV with par, strokes and over/under for every player.
- **Courses:** 2 original courses of 9 holes each to start, in Sportle style, e.g. a sunny parkland course and a seaside cliffs course (or a playful night course with neon flags). Every hole has a tee, a fairway, rough, bunkers or water, a green with a flag, and a hole camera fly-over before the first shot. Use `scripts/dev/find-zfighting.ts` so floors don't flicker.
- **Cameras:** behind the golfer for aiming; follow the ball in flight, then land near it; a green view for putting with a grid showing slope; an overhead map for the whole hole.
- **Presentation:** callouts like NICE SHOT!, ON THE GREEN, BIRDIE! / PAR / BOGEY, HOLE IN ONE!, SPLASH!, OUT OF BOUNDS; a ball trail; the flag flapping in the wind; crowd claps; LED boards with the hole, par and leaderboard.

## Modes

- **Solo:** play a course, plus a **Driving range** and a **Putting green** practice mode that show the numbers for every shot.
- **Multiplayer, one TV, one QR:** up to 4 players take turns, ordered by who is furthest from the hole (the server decides). Only the player who is up has an armed phone; the others see who's up and the scorecard, as in Bowling.
- **Bots:** optional Rookie/Club/Pro bot golfers to play against.
- **Online (later, not this task):** keep the room design ready for two households, but don't build it now.

## Guardrails (same as the rest of the repo)

- Server-authoritative play. Keep timestamp/sequence validation and per-swing ids applied once. No runtime dependencies. Native DOM/WebGL. Strict TypeScript.
- No simulated multiplayer in place of real connections. Synthetic sensors only in tests.
- Never claim real club speed, distance or ball physics from the phone. Distances are the game's, not measurements. Don't present untested phone behavior as tested.
- Original art, names and sounds only.

## Tests and checks

- **Unit tests:**
  - Swing reading: the same swing at 60/120 Hz gives the same shot; gentle waves hit nothing; power scales with effort; path and face give fade/draw/slice/hook for both hands; putting distance.
  - Ball physics per club and surface; wind; slopes on greens.
  - Rules: penalties, drops, pick-up, par and scorecard totals.
  - Turn order by distance with 1–4 players and bots.
  - Drop/rejoin.
  - Inputs from a phone that isn't up are ignored.
- **Browser smoke test `scripts/golf-smoke.mjs`** (use `scripts/patient.mjs`, timer polling and server state for CI):
  - The TV opens Golf from the hub, and two synthetic phones join and finish setup.
  - Turns alternate.
  - A drive lands on the fairway.
  - A putt drops.
  - The hole's score is recorded.
- Add it to `npm run test:browser`. Screenshots of each course, the cameras, the scorecard and the phone page go in `docs/screenshots/golf/`.
- `npm run check` and `npm run test:browser` must pass, with every other game included, and GitHub CI must stay green.
- Update `README.md`, `CLAUDE.md` (file list), `docs/STATUS.md` (honestly: what was tested and what still needs a real phone) and `docs/DEVICE_TESTS.md` with golf phone checks.

## Done looks like

From the Sportle start screen I scroll to Golf, pick solo or multiplayer and a course, and scan the QR with my phone. The hole flies by, I aim, pick a club, and swing my phone like a club. The ball flies down the fairway, curving a little if I swung across it. I chip onto the green, read the slope and putt it in. The scorecard shows my par or birdie, and after 9 holes the winner is shown.

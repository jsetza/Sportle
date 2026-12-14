# Claude project context

Read README.md and docs/STATUS.md before editing. Preserve the working phone-to-practice path while extending the game.

## Goal

A browser-based 3D pickleball game named Sportle (formerly POVpickle and “visual”; the GitHub repo is jsetza/Sportle), with phones as motion-controlled paddles, shared or remote household displays, solo bots, online singles, co-op doubles, and four-human doubles. The most important acceptance criterion is a real phone scanning a public HTTPS QR, enabling sensors, calibrating, moving a visible paddle, and hitting a practice ball differently with gentle and stronger swings.

## Stack and commands

Node 24+, TypeScript, native DOM/WebGL, HTTP POST input + persistent SSE snapshots. No runtime dependencies. `npm ci`, `npm run check`, `npm run dev`. Browser test: `npx playwright install chromium && npm run test:browser`.

- src/client/app.ts: display and controller UI + sensor flow.
- src/client/scene.ts: WebGL court/characters and interpolation.
- src/client/qr.ts: locally generated version-6-L QR; verified with Chrome decoder.
- src/client/net.ts: authenticated HTTP and streaming reconnect.
- src/shared/motion.ts: motion filtering/calibration, no physical-position integration.
- src/shared/rules.ts: scoring, service order and contact/landing faults.
- src/server/engine.ts: fixed 120 Hz physics, contacts, bots, movement policy.
- src/server/rooms.ts: assignments, per-display pairing tokens with team preference, host team switching, start gates, stale input and reconnect.
- src/server/index.ts: HTTP/SSE server, static delivery and lifecycle loop.
- src/server/accounts.ts + src/client/account.ts: optional accounts (email/password with scrypt, hashed session cookie, Google OAuth code flow with PKCE when GOOGLE_CLIENT_ID/SECRET are set). See SECURITY.md.
- Sportle Bowling (second game, `/bowling` and `/bowling/phone`): src/shared/bowling.ts (scoring, splits, BowlReader release reading), src/server/bowling.ts (turns, bots, lobby), src/server/bowlphysics.ts (ball and pins), src/client/bowling.ts (TV + phone pages), src/client/bowlscene.ts (lane on the shared renderer). Browser check: scripts/bowling-smoke.mjs.
- Sportle Kart (third game, `/kart` and `/kart/phone`): src/shared/kart.ts (tracks, SteerReader, GestureReader, item odds, laps/placings), src/server/kart.ts (120 Hz driving, items, bots, cups), src/client/kart.ts (TV + phone wheel), src/client/kartscene.ts (track, karts, split screen on the shared renderer). Browser check: scripts/kart-smoke.mjs; synthetic phone helper scripts/kart-phone.mjs.
- Sportle Boxing (fourth game, `/boxing` and `/boxing/phone`): src/shared/boxing.ts (punch table, outcomes, bots, PunchReader/PoseReader for the phone), src/server/boxing.ts (120 Hz fights, gloves, stamina, knockdowns, rounds, bots, training), src/client/boxing.ts (TV + phone glove), src/client/boxscene.ts (rings and fighters on the shared renderer). Browser check: scripts/boxing-smoke.mjs; synthetic phone helper scripts/boxing-phone.mjs.
- Sportle Golf (fifth game, `/golf` and `/golf/phone`): src/shared/golf.ts (two courses + range + putting green, ground surface/height, scoring words, ClubReader swing reading), src/server/golf.ts (turns by distance, strokes, penalties and drops, pick-up, practice modes, bots and the shot planner), src/server/golfphysics.ts (ball flight with spin and wind, bounces, roll, green slopes, cup), src/client/golf.ts (TV + phone club), src/client/golfscene.ts (terrain mesh, flag, golfers, cameras on the shared renderer). Browser check: scripts/golf-smoke.mjs; synthetic swing helper scripts/golf-phone.mjs.
- Sportle Home Run Derby (sixth game, `/derby` and `/derby/phone`): src/shared/derby.ts (TUNING and SCORING, ballpark, wall and targets, pitches, timing → contact → ball flight, BatReader swing reading and calibration), src/server/derby.ts (120 Hz round: practice, 10 pitches, one swing per pitch judged by its own timestamp, keyboard fallback, pass-and-play, personal best, planSwing shot planner for tests), src/client/derby.ts (TV + phone bat), src/client/derbyscene.ts (ballpark, pitcher, batter, ball flight and cameras on the shared renderer). Browser check: scripts/derby-smoke.mjs; synthetic swing helper scripts/derby-phone.mjs.
- Sportle Poker (seventh game, `/poker` and `/poker/phone`, play chips only): src/shared/poker.ts (cards, hand evaluator, side pots and splits, legal actions, snapshot types, GestureReader/PeekTilt), src/server/poker.ts (No-limit Hold'em engine, secrets kept in a private WeakMap, `pokerView(p, seat)` per-viewer snapshots, bots, stats), src/client/poker.ts (TV + phone hand), src/client/pokerscene.ts (lounge, table, players on the shared renderer). index.ts `view(r, session)` sends each poker phone only its own cards; other games' streams are unchanged. Browser check: scripts/poker-smoke.mjs.
- Sportle Sky Glide (eighth game, `/glide` and `/glide/phone`): src/shared/glide.ts (block world, five courses, racing line, rings, checkpoints, updrafts, snapshot types), src/shared/glideyoke.ts (YokeReader: bank/pitch from orientation, dead zone, curve, time-based smoothing; YokeGestures), src/server/glide.ts (120 Hz arcade flight, rings tested between ticks, checkpoints/laps, crashes and respawns, bots/autopilot, modes), src/client/glide.ts (TV + phone yoke), src/client/glidescene.ts (greedy-meshed chunks drawn through renderer.ts addChunk/drawChunks, gliders, cameras). Browser check: scripts/glide-smoke.mjs; synthetic yoke helper scripts/glide-phone.mjs; flicker check scripts/dev/find-zfighting-glide.ts.
- Sportle Sky Aces (ninth game, `/jets` and `/jets/phone`): src/shared/aircraft.ts (airframes, arcade flight step, damage, ejection/parachute; shared with the planned Bomber game), src/shared/munitions.ts (guns, swept hits, missiles, locks, flares, notching, mines; shared), src/shared/jets.ts (maps/terrain, modes, tuning, snapshot types), src/server/jets.ts (120 Hz matches, storm, pickups, bots, duel rounds, training lesson), src/client/aircraftmesh.ts (jet/missile/ship/crate meshes; shared), src/client/jetgfx.ts (Sky Aces' own render passes through renderer.ts hooks; only jetscene.ts imports it), src/client/jetscene.ts (interpolation, cameras, effects, HUD canvas, sound), src/client/jets.ts (TV + phone stick). Browser check: scripts/jets-smoke.mjs; synthetic stick helper scripts/jets-phone.mjs; flicker check scripts/dev/find-zfighting-jets.ts; map shots scripts/dev/jets-shots.mjs.
- Sportle Bomber Missions (tenth game, `/bomber` and `/bomber/phone`): src/shared/bomber.ts (TUNING, bomb ballistics and bombsight, torpedo/skip/dive windows, turret aim, stars, progress), src/shared/bombermissions.ts (12 missions in four chapters + Instant Action), src/server/bomber.ts (120 Hz missions, triggers, fighters, flak, engines/fire/fuel, AI gunner, test-only planner via POST /api/bomber/demo when SPORTLE_TEST=1), src/client/bomber.ts (TV + pilot/gunner/navigator phones), src/client/bomberscene.ts (cameras, bombsight, gunner inset, HUD, sound), src/client/bombermesh.ts (bombers, targets, chutes), src/client/bomberscore.ts (era music). Reuses aircraft.ts, munitions.ts, aircraftmesh.ts, jetgfx.ts (additive: setWorld custom terrain, sepia/grain) and YokeReader. Tests tests/bomber.test.ts. Browser check: scripts/bomber-smoke.mjs; synthetic phone helper scripts/bomber-phone.mjs; screenshots scripts/dev/bomber-shots.mjs.
- Sportle Fishing (eleventh game, `/fishing` and `/fishing/phone`): src/shared/fishing.ts (species, RodReader, cast curve, bag and snapshots), src/server/fishing.ts (120 Hz lure, bite, run, scoring, bots and account catch books), src/client/fishing.ts + fishing.html + fishing.css (TV and phone), src/client/fishscene.ts (world, anglers, rods, fish, particles, underwater inset views on the shared renderer), src/client/fishgfx.ts (Fishing-only render hooks: shader sky, water with ripples/reflection/glints, frosted ice, underwater backdrop and caustics; only fishscene.ts imports it), tests/fishing.test.ts, scripts/fishing-smoke.mjs + fishing-phone.mjs (synthetic only), scripts/fishing-latency.mjs and scripts/dev/find-zfighting-fishing.ts. Keep gear and scores authoritative for signed-in players. Never integrate accelerometer readings for rod position.
- Pulse is game 12. The two routes are `/pulse` and `/pulse/phone`. Read the Pulse sections of README.md and docs/STATUS.md. Charts and audio share the beat timeline in src/shared/pulsetracks.ts. Keep server scoring in src/server/pulse.ts and the shared motion and judging math in src/shared/pulse.ts. Run npm run test:pulse for the two-hand practice path. Keep synthetic motion inside tests.


## Priorities

1. Deploy this server at a real trusted HTTPS origin and set PUBLIC_ORIGIN (`npm run tunnel` is the no-account dev path). Do not generate localhost pairing QR codes or claim local loopback is remote hosting.
2. Complete docs/DEVICE_TESTS.md on real iPhone Safari and Android Chrome. Tune compact-swing feel using real measurements.
3. Measure wide-area/cellular latency and jitter with real phones (loopback load + four-phone/two-household HTTP tests exist).
4. Remaining rule limits in docs/RULES.md, phone-based movement option (keyboard movement exists), visual/contact effects and audio polish.

## Guardrails

Do not replace real connectivity with simulated multiplayer. Synthetic sensors belong only in tests. Do not claim exact paddle position or real-world velocity. Keep authoritative rules/physics on the server and retain timestamp/sequence validation. Do not present untested physical-device behavior as tested. Explain assisted serving and other simplifications honestly. Prefer incremental improvements over a full stack rewrite unless measurements justify it.

Current milestone implementations are functional local prototype paths; hardware and public-host acceptance are still pending. Use docs/STATUS.md as the truthful handoff, and update it with actual results after each meaningful change.

## Daily Sportle

- `src/shared/daily.ts` defines the 47 templates, daily selection, date guard and streak math.
- `src/server/daily.ts` binds attempts to rooms and evaluates authoritative game outcomes.
- `src/client/daily-home.ts`, `daily-game.ts` and `daily-progress.ts` handle the landing page, game banner, results and local history.
- `tests/daily.test.ts` and `scripts/daily-smoke.mjs` cover selection, results and navigation.

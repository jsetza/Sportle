# Prompt: build Sportle River Rowing

Paste everything below the line into a new Claude Code session opened on this repo.

---

Build **Sportle River Rowing**, the fifteenth game in Sportle, inside this repo (jsetza/Sportle). Read `CLAUDE.md`, `README.md` and `docs/STATUS.md` first. Every existing game must keep working exactly as it does now.

## Goal

A 3D river paddling game in the browser. Each player holds their phone **sideways in both hands like the shaft of a paddle**. Dipping one end and pulling it back paddles on that side. Strong, steady, alternating strokes make the boat fly down the river. The TV shows a lit river valley with whitewater, waterfalls, gates and wildlife. It should look and feel like the same product as the other Sportle games: same renderer, menus, phone pairing and setup style.

This is an **original game**. Motion-controlled canoe and kayak paddling is a genre. Don't copy any existing console paddling game: no borrowed names, courses, characters, art, music, sounds or menu layouts. Courses, boats, paddlers and sounds are Sportle's own.

## Reuse, don't rebuild

- **Rendering:** `src/client/renderer.ts` (lighting, shadows, bloom, quality levels, `layer()` cached geometry, split views) and the box/blob/text builder in `scene.ts`.
- **Game-only graphics:** a `src/client/rowgfx.ts` hooks module installed through `renderer.hooks`, imported only by `rowscene.ts`, the way `fishgfx.ts` and `jetgfx.ts` work. `renderer.ts` must not change.
- **Smooth playback:** `src/client/snapclock.ts`. Draw boats in the present, as the Kart scene does: extrapolate each boat by the newest snapshot's age on the server clock, and ease corrections out over a few frames instead of snapping.
- **Connection:** `src/server/rooms.ts` pairing tokens and QR, `src/client/net.ts` HTTP input + SSE snapshots and reconnect, rate limits, timestamp/sequence validation, rejoin with the same phone.
- **Server:** the fixed 120 Hz authoritative loop in `src/server/index.ts`. Follow how Hockey, Slice and Fishing are wired into `rooms.ts` and `index.ts`.
- **Phone setup style:** header, big hold button, a "✓ Saved on this phone" card, Skip. Saved phone data stays on the phone.
- **Hub:** a **River Rowing** card after Air Hockey in `src/client/hub.ts`, with original SVG art and a live self-paddling preview built only after you settle on the card. Add it to the preview paths and the tour. The routes are `/rowing` (TV) and `/rowing/phone`.

## The phone is the paddle

- **Grip:** both hands on the phone, held sideways and level in front of you like a paddle shaft, screen facing you.
- **What is read:** each stroke comes from the phone's **orientation** (which end is dipped, from gravity) and its **rotation rate** (the gyroscope: how fast the shaft sweeps around the vertical). Never add up acceleration into a position or a speed. The phone's position in the room is unknown and is never claimed.
- **Side:** the dipped end decides the side, left or right. A level phone (inside a small dead zone) paddles nowhere, so twisting a level phone does nothing.
- **Forward stroke:** dip one end and sweep it back. The boat goes forward and its bow swings away from that side, like a real stroke.
- **Strength:** from the sweep's peak rotation rate and its swept angle (rotation rate × time). Map it to 0..1 against the player's own calibrated strong stroke. Gentle strokes glide; strong strokes surge.
- **Back-paddle:** dip one end and push it forward. The boat brakes, and the bow swings toward that side. Back-paddling on one side is a quick turn.
- **Rudder:** dip one end and hold it still. The paddle drags on that side. The boat turns toward it and slows a little; the deeper the dip, the stronger the turn. A rudder only turns a moving boat.
- **Rhythm:** alternating sides at a steady cadence builds a rhythm meter that adds speed. Same-side spamming or ragged timing lets it fall.
- **Smoothing:** time-based (not per event), so 60 Hz and 120 Hz phones read the same stroke the same way.
- **Calibration flow, same style as the other games:**
  1. Allow motion (the iOS permission tap).
  2. Hold the phone level like a shaft, then hold the button to set level.
  3. Do one strong stroke on the left. This learns which end is your left on this phone and browser and which way its gyroscope turns.
  4. Do one strong stroke on the right. This learns your strong-stroke size, used to scale power.
  5. Show "✓ Saved on this phone" and offer Skip next time.
- **Touch fallback:** two big pads. Swipe down on a side for a stroke (swipe speed sets the power), swipe up to back-paddle, press and hold for the rudder. Also offer a TV keyboard paddler for desktop play.
- **On the phone while racing:** a big left/right blade indicator showing the current dip, the last stroke's power bar, the rhythm meter, place, time and gates. A short vibration on each registered stroke on Android, and a visual flash on iPhone (Safari has no web vibration).

## Modes (mirroring the other games)

- **Practice lab:** a calm lagoon loop with buoys and a live stroke readout (side, type, power and rhythm). Drills, judged by the server: alternate six strokes, land a strong stroke, turn half a circle with strokes, back-paddle to a stop, rudder-turn while gliding. No clock.
- **Time trial:** one paddler against the clock, with a **ghost** of the best run on this TV (saved in the browser, drawn on the TV only, not a server object) and a personal best per course.
- **Race vs bots:** 1–4 phones; bots fill up to six boats. Rookie, Club or Pro.
- **Split-screen race:** 2–4 phones on one TV. The views split side by side or into quadrants, each following its own boat.
- **Online race:** two or more households. Each TV joins with the room code, pairs its own phones with its own QR and shows its own paddlers.
- **Co-op tandem:** two phones in one canoe (front and back seat). Each seat's stroke alone is weaker than a solo stroke, so the canoe only goes fast when both paddle. Strokes that land together, within a short window, give an **IN SYNC!** bonus. Race bot canoes.
- **Boats:** a nimble kayak and a steadier canoe, with small stat differences.

## Courses (original)

Five river courses and the lab lagoon. Each has its own look, flow and features:

- **Willow Bend:** a gentle meadow river in the morning, with a few gates, rocks, one current ribbon and small eddies.
- **Foxglove Gorge:** red rock walls with rapids, rocks and a small drop.
- **Cedar Falls Run:** a forest with eddies, rapids and a big waterfall drop.
- **Lantern Creek:** a night creek lit by lanterns and fireflies, with tight bends and gates.
- **Glacier Chute:** fast blue meltwater with ice floes as rocks, two drops and snow.

Every course has:
- **gates** (slalom-style hanging poles; a missed gate adds 3 s);
- **rapids** (stronger flow, cross-currents, whitewater);
- **currents** (faster in the middle, slower near the banks);
- **eddies** (swirls that push upstream);
- **rocks** (bounce and lose speed);
- **drops or waterfalls** (airborne for a moment: land straight for a boost, land sideways for a big splash and a wobble; kid-friendly, nobody capsizes or gets hurt);
- **boost lines** (current ribbons that carry you faster);
- a start pontoon, a finish arch with a standings board, a racing line for the bots, and a minimap.

## Server (authoritative, 120 Hz)

- All boat physics, strokes, rhythm and sync, gates, collisions, drops, placings and drills run on the server.
- The physics is arcade:
  - speed relative to the water with drag;
  - strong sideways grip from the keel;
  - turning from stroke torque, back-paddles and rudder drag;
  - the river's flow field added on top (centre-fast profile, ribbons, rapids with deterministic cross-currents, eddies).
- Collisions: banks, rocks and other boats.
- Phones send stroke events (side, power, forward/back, each with its own id, applied once) and the held rudder amount, with sequence numbers and timestamps. Reject stale, future, out-of-range, non-finite, too-frequent or foreign input.
- Bots paddle with the same strokes a phone sends, following the course's racing line with cadence and power by level.
- A phone that drops is paddled by an autopilot until it rejoins. A room where every human is away pauses. Reloading and rejoining keeps the seat.

## Look and sound (high quality, on the shared renderer)

All of the following runs through `rowgfx.ts` hooks plus scene geometry:

- **Sky:** a shader sky with sun or moon, clouds and stars by time of day.
- **Water:** shader water that flows downstream. It has:
  - two-phase flow-mapped ripples;
  - foam lines on the banks and around rocks with downstream wakes;
  - whitewater in rapids and at drops;
  - waterfall sheets with mist;
  - boat wakes and stroke ripples;
  - fresnel reflections of the sky and the tree line;
  - sun glints, a depth tint and caustics in the shallows.
- **Splashes:** paddle splashes and droplets from every stroke, spray at drops and bumps.
- **Banks:** a heightfield valley shaped by the distance to the river (meadow, gorge walls, forest, snow), with trees, reeds, rocks and lanterns.
- **Wildlife:** ducks, herons, deer, birds overhead, jumping fish and fireflies.
- **Weather and time of day:** dawn, day, sunset or night; clear, rain or fog (snow on the glacier).
- **Cameras:** a chase camera (default), first person with your own arms and paddle in view, and a drone broadcast camera. Each is critically damped.
- **Audio:**
  - a river rush that rises in rapids and near falls;
  - stroke splashes by power;
  - gate chimes, bumps and the drop whoosh and splash;
  - birds by day, a countdown and a finish crowd.
  - Use the shared Music & sound panel. Don't use a house track.

## Performance

- Budget: a 1280×720 TV frame at 60 fps on a laptop GPU at High.
  - Terrain, trees, the water mesh and signs are static or cached.
  - Scoreboards and banners are drawn through `renderer.layer()`, rebuilt only when their text changes.
  - Particles come from a fixed pool.
- Auto quality steps down on slow frames: fewer particles, a cheaper sky, no shadows on Low.
- Add a `?stats=1` readout.
- Measure frame times with headless Chrome on the real GPU (`--use-angle=metal` on a Mac, like `scripts/dev/hockey-frames.mjs`) and record them in `docs/STATUS.md`.

## Guardrails

- Server-authoritative. No runtime dependencies. Native DOM/WebGL. TypeScript that `stripTypeScriptTypes` can serve (no enums or parameter properties).
- Synthetic sensors only in tests. No simulated multiplayer in place of real connections.
- Never claim real-world paddle position, speed or force. Don't present untested phone behaviour as tested.
- Original IP, kid-friendly. No real brands or copied course layouts.

## Tests and checks

- **`tests/rowing.test.ts`:**
  - stroke reading with synthetic sensor data: left and right; forward and back; power from gentle to strong; level twists ignored; rudder holds; the same stroke reads the same at 60 and 120 Hz; calibration learns the sides;
  - physics: alternating strokes go straight; one-sided strokes turn the right way; back-paddle brakes; rudder turns toward its side; banks and rocks bounce; drops judge the landing;
  - gates and penalties, rhythm and tandem sync;
  - input validation: seq, stale, future, range, rate and foreign ids, and stroke ids applied once;
  - bots of every level finish every course;
  - drills; rooms join and rejoin; autopilot and pause.
- **`scripts/rowing-smoke.mjs`** (in `npm run test:browser` as `npm run test:rowing`, and its own CI group), using the synthetic phone helper `scripts/rowing-phone.mjs`. It checks:
  - hub card → TV;
  - two phones pair and calibrate with synthetic sensors;
  - a left stroke moves a boat and turns it the right way;
  - a lap of gates is counted;
  - pause and resume, reload and rejoin;
  - results and a rematch;
  - no page errors.
- Screenshots of every course, the cameras, split screen and the phone screens, checked by eye.
- `npm run check` and all browser smokes must pass. Update `README.md`, `CLAUDE.md`, `docs/STATUS.md` (honestly: what was tested only with synthetic sensors) and `docs/DEVICE_TESTS.md` (grip, sides on iPhone Safari and Android Chrome, power feel, rudder, tandem sync).

## Done looks like

I pick River Rowing on the Sportle start screen, scan the QR and hold my phone like a paddle. A short calibration later, dipping the left end and pulling back paddles my kayak on the left, and alternating strokes send it down a glittering river. I steer through gates with back-paddles and rudders, ride a current ribbon, drop over a waterfall with a splash and race my family's boats to the finish arch, in split screen on the TV.

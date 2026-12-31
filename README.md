# Sportle — motion-controlled browser games

_(Formerly “visual”.)_

An experimental browser-based hub of sixteen 3D phone-controlled games. A TV or laptop renders the game; phones scan a QR code and become the controller by sending orientation and swing intent. No phone app and no runtime packages are required. The start screen offers:

- **Pickleball**: your phone is the paddle. Practice, solo bots, online singles, co-op doubles and four-human doubles.
- **Bowling**: your phone is the ball ([details](#sportle-bowling)).
- **Kart**: your phone is the steering wheel ([details](#sportle-kart)).
- **Boxing**: your phone is the glove ([details](#sportle-boxing)).
- **Golf**: your phone is the club ([details](#sportle-golf)).
- **Home Run Derby**: your phone is the bat ([details](#sportle-home-run-derby)).
- **Poker**: your phone is your hand, or play on the computer with no phone ([details](#sportle-poker)). No-limit Hold'em with play chips only.
- **Sky Glide**: your phone is the flight yoke ([details](#sportle-sky-glide)).
- **Sky Aces**: your phone is the flight stick ([details](#sportle-sky-aces)). A family-friendly jet battle royale: jets burst into smoke and every pilot ejects under a parachute.
- **Bomber Missions**: your phone is the yoke and the bomb bay ([details](#sportle-bomber-missions)). A 12-mission story campaign through aviation history for 1–3 crew phones (pilot, gunner, navigator), with fictional sides and military targets only; crews always parachute out.

- **Fishing** uses your phone as a rod for casting, hooking and reeling ([details](#fishing)).
- **Pulse** turns your phone into a ribbon of light. Play original music alone or with friends ([details](#pulse)).
- **Slice**: your phone is the slicer ([details](#sportle-slice)). Point it at the TV and flick your wrist through flying fruit and crystals; 1–4 players.

- **Air Hockey** is played in first person; slide your phone like a mallet, or use touch, pointing or tilt ([details](#sportle-air-hockey)).

- **River Rowing**: your phone is the paddle ([details](#sportle-river-rowing)).
- **Sunbound**: your phone is the katana ([details](#sunbound--the-shattered-dominion)). A first-person story campaign on a desert world with two suns, alone or with up to three friends.

A single Node/TypeScript server runs the rules and physics for every game at 120 Hz. Phones send input over HTTP POST, and the TV and phones receive snapshots over SSE. Optional accounts (email/password or Google) keep ratings and personal bests.

**Status:** Working prototype. TypeScript, the build and 481 automated tests pass, including a real-HTTP/SSE four-phone, two-household doubles scenario. Headless-Chrome smoke tests (`npm run test:browser`) drive each game with a synthetic phone. `npm run tunnel` provides a no-account public HTTPS URL for phone testing. **No physical iPhone/Android testing or permanent public deployment has been completed.** Do not interpret browser sensor simulation as device validation.

**Play:** [play.sportle.online](https://play.sportle.online). It runs from the owner's computer, so it is only up while that computer is on. Open it on a TV or laptop and scan the QR with your phone.

## Run

Use Node.js 24 or newer.

```sh
npm ci
cp .env.example .env
npm run dev
```

Open `http://localhost:3000` for a **desktop preview only**. The UI deliberately does not generate a localhost QR code.

### Put it online for everyone (Render)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/jsetza/Sportle)

1. Sign in at render.com with GitHub and allow access to this repository.
2. Click the button above (or Dashboard → **New → Blueprint** → this repo). `render.yaml` creates one web service, `sportle`, with a health check at `/healthz`.
3. Open the `https://sportle….onrender.com` address Render shows. The phone QR address is detected automatically from Render's `RENDER_EXTERNAL_URL`, so no settings are needed. For a custom domain, set `PUBLIC_ORIGIN` to it.
4. The blueprint uses the **free** plan, which sleeps after 15 idle minutes (the first visit then takes about a minute). Switch the service to **Starter** for an always-on game. Keep it at **one instance**: rooms live in memory.

Railway and Fly.io also work with zero configuration of the phone address (detected from `RAILWAY_PUBLIC_DOMAIN` / `FLY_APP_NAME`); the Dockerfile builds the same server. On these hosts the server reads the visitor address from the platform's own header (Render: `True-Client-IP`, Fly: `Fly-Client-IP`, Railway: `X-Real-IP`) so per-visitor limits work behind their proxies.

### Play with real phones today (no hosting account)

Install [`cloudflared`](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) (`brew install cloudflared` on macOS, `winget install --id Cloudflare.cloudflared` on Windows), then:

```sh
npm ci
npm run tunnel
```

It opens a free Cloudflare quick tunnel (`https://<random>.trycloudflare.com`, a real trusted certificate), starts the server with `PUBLIC_ORIGIN` set to that URL, and prints it. Open **that URL** on the computer/TV (not localhost), create a room, and scan the QR. The URL changes on every run; for a stable address, deploy as described in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

```sh
npm run check         # strict TypeScript, production build, unit + real HTTP tests
npm run build
npm start            # serves the built client AND persistent authoritative server
npx playwright install chromium
npm run test:browser # synthetic sensors, NOT physical-device testing
npm run test:load    # loopback load probe: node scripts/load.mjs [rooms] [seconds]
```

An existing Chrome installation may be used with `CHROME_PATH=/absolute/path/to/chrome npm run test:browser`.

## Play

The start screen opens with a short **Welcome to Sportle** intro (any key or tap skips it; it plays once per browser tab), then **Pick a game**: a side-scrolling row of game cards (swipe, scroll, ← → or the ‹ › buttons; Enter or a click on the middle card plays). Pickleball opens the steps below; Bowling opens `/bowling`; Kart opens `/kart`; Boxing opens `/boxing`; Golf opens `/golf`. **← All games** in the side panel goes back to the picker.

1. Create a **Motion lab** room on the display.
2. Scan its QR code on a phone, or open `/controller` on the same public origin and enter its six-character room code.
3. Choose nickname and hand, then the three setup steps: **01 Aim** — hold the phone flat like a TV remote, top edge at the screen; tap **TAP TO START** (allow motion if asked), then press and hold until the bar fills · **02 three forehands** (screen facing the TV, swing across your body) · **03 three backhands** (turn the phone over). Each step moves on by itself after the third swing. Your swings are then saved on that phone (it says so), so next time it's just tap, hold to aim, and you're in. **Skip: use standard swings** goes straight in without the swing steps.
4. You're in (no separate Ready tap). Next time it says **WELCOME BACK**: tap, hold to aim, and you're in; **Set up my swings again** redoes the swings. Swings take real effort: gentle waves don't count, and full power needs a hard swing.
5. Tap **Ready**. On the display, select **Start practice**. Let the practice ball bounce and swing when it comes within your character's reach.
6. For matches, create a new room in the desired mode. Every required human slot must be connected and ready before starting.

| Mode            | Phones | Assignment                                |
| --------------- | -----: | ----------------------------------------- |
| Motion lab      |      1 | Repeating practice feeds; no scoring      |
| You vs. Orbit   |      1 | Human vs. bot singles                     |
| Head to head    |      2 | One human on each team                    |
| Better together |      2 | Both humans on team 1, two bots on team 2 |
| The full court  |      4 | Two per team; by display choice or host   |

Another household opens the same origin, expands **Join another household’s display**, and enters the room code. That display gets **its own pairing QR** for its own phones. In Head to head and The full court, each display can set **Phones paired on this screen join: Team 1 / Team 2**, so a household's phones land on the same team; otherwise teams auto-balance. The host can move players with the **→ Team** buttons in the lobby, and the start gate requires even teams. Display sessions cannot start/pause a game; the original host controls it.

Phones must stay visible. Backgrounding, lost sensor data, or a disconnected phone pauses the match and clears readiness. Reconnect restores the reserved player slot using a credential stored on that phone; recalibrate and ready, then the host resumes. Refreshing the host tab restores its session within that browser tab.

## Sportle Bowling

Pick **Bowling** on the start screen (or open `/bowling`). Choose **Single player** (one phone; practice or a 10-frame game, optional bot: Rookie / Club / Pro) or **Multiplayer** (up to six phones on one TV, all scanning the **same QR**), then a lane: **Neon alley**, **Championship**, **Rooftop** (New York scenery) or **Beach** (Hawaii scenery).

1. Each phone scans the QR (`/bowling/phone`), enters a name, bowling hand, outfit and ball colour.
2. **Setup, two steps:** 01 hold the phone in your bowling hand, upright, screen toward the TV; tap, then press and hold until the bar fills. 02 two practice bowls (one normal, one a little toward the left) teach the phone which way is your forward swing, your normal swing speed and its left/right sign. It's saved on that phone (**✓ Saved on this phone**); **Skip** uses a standard bowl.
3. The host starts the game; the bowling order is the join order and the host can drag (or ▲) to reorder it in the lobby.
4. **Turns are run by the server.** Only the bowler who is up is armed: that phone buzzes and shows **YOUR TURN · Frame 4 · Ball 1**; every other phone shows **You're up next** / **3rd in line** and its score. Swings from a phone that isn't up are ignored on the server.
5. **Bowl (hold to bowl, the default):** when it's your turn the phone shows a big **HOLD TO BOWL** button. Press and hold it (this locks the curve from how the phone is tilted), swing back, and let go as you swing forward: letting go is the release. Speed is the fastest part of the swing from just before the let-go to ~0.1 s after it (so letting go a touch early or late gives nearly the same ball); the line only shifts if you clearly swing across your body (small sideways wobble reads straight). **Predicted trail:** before each bowl, a dotted yellow path on the lane (and on the phone's mini lane) shows where a normal-speed ball from your spot with your current curve will go; after the bowl, a solid line shows where it really went. Settings → *Bowl without the button* switches to the swing-only release below.

   **Swing only (optional):** a backswing, then an underhand forward swing. The release is read at the swing's peak (`SwingCapture`). Speed comes from the peak forward-swing speed (gentle → slow, hard → fast, with a floor and a cap); the line comes from the swing path's left/right part; the **hook** comes from the phone's tilt (roll) at release, plus a little from wrist twist: upright = straight, tilted = hooks toward that side, more tilt = more hook (capped). A live curve indicator on the phone and the TV reads STRAIGHT / SLIGHT HOOK / BIG HOOK before you bowl. Drag the strip on the phone to choose where you stand.
6. Real ten-pin scoring: strikes, spares, bonuses, a 10th frame with up to three balls, and a classic scoresheet on the TV. STRIKE! / SPARE! / GUTTER / SPLIT callouts, the LED board flashes on strikes, a slow-motion pin-cam replay plays after a strike, and each ball shows its speed (km/h and mph) and hook in boards. The winner shows after frame 10.
7. Cameras (**View** or `V`): ball cam (follows the ball and cuts to the pin cam), **first person** (through the bowler's eyes with the ball in hand; you step up to the line as you bowl and the view tightens on the pins as the ball rolls), behind the bowler, broadcast.

If the bowler who is up drops out or locks their phone, the game waits (“Waiting for Sam's phone…”); after 30 s the host can **Skip turn** (scores an open frame of zeros) or **Let a bot bowl** that frame for them. Rejoining with the same phone resumes the same seat and score. Late joiners start at the next frame; their missed frames count as empty, or, with **Handicap** on, they're credited with the field's average per frame.

Simplifications (honest list): the ball is simulated as sliding on the oiled front and hooking on the dry back third, then rolling; pins are simulated on the deck as standing circles that tip over into falling capsules (2D plus tilt, not full 3D rigid bodies), with a seeded random scatter so the same bowl gives a similar, not identical, result. Stepping over the foul line is a warning only (casual), triggered by very hard bowls since the phone can't see your feet. The km/h readout is the game's ball speed, not a measurement of your arm, and the phone does not track your hand's exact position. Online bowling between households is not built yet; the turn system is per room and could take a second display later.

## Sportle Kart

Pick **Kart** on the start screen (or open `/kart`). Choose **Single player** (you vs 7 bots, or a time trial) or **Multiplayer** (up to 8 phones, all scanning the **same QR**), then **Single race** (3 laps), **Cup** (Classic or Wild: four tracks in a row, points per race) or **Time trial** (single player, no bots, best lap kept as a ghost in this browser), a track, bot level (Rookie / Club / Pro), items on/off and the screen layout. Music & sound works as in Pickleball (same button, dialog and saved choices; music starts on the first tap or key).

1. Each phone scans the QR (`/kart/phone`), enters a name, outfit, kart (**Classic go-kart**, **Paddle cart**, **Ball roller**: small stat differences) and paint colour.
2. **Hold the phone sideways like a steering wheel**, both hands, screen toward you. The page tries to lock landscape; where the browser won't (iPhone Safari), a "Turn your phone sideways" card shows until you do. Either long edge can be up.
3. **Setup:** 01 tap to allow motion; 02 hold the phone level like a wheel and press and hold (sets the centre); 03 turn it all the way left and hold, then all the way right and hold (your comfortable range). **✓ Saved on this phone**: next time only the centre is needed (**Skip** uses the saved or a standard range).
4. **Steering = tilt:** turning the phone like a wheel steers (the angle of "up" within the screen's plane, from the orientation sensor), with a small dead zone, a gentle response curve (small tilts = fine control, big tilts = full lock) and time-based smoothing, so 60 Hz and 120 Hz phones steer the same. **Steering: Gentle / Normal / Sharp** in the phone's menu, saved per phone.
5. **Gas:** automatic by default. Menu → **Tilt to drive**: top edge away from you = gas, toward you = brake/reverse (from the centre you set), saved per phone.
6. **Left thumb: DRIFT.** Tap to hop; hold while steering to drift. Sparks go blue → orange → pink (3 levels); letting go gives a short boost. Steering into the drift tightens it and charges faster; counter-steering widens it. **Right thumb: ITEM.** Tap to use it forward; hold, tilt the phone toward you and let go to throw it behind. **❚❚ (top centre):** menu; pausing works only for the host's screen or in a one-driver race. Android buzzes on presses; iPhone Safari has no web vibration, so the button flashes instead.
7. **Gestures on top of the buttons:** a sharp upward flick while airborne off a ramp does a trick (small boost on landing); a sharp flick right after a **Paddle Guard** blocks something sends it back; shaking the phone breaks free of a **Net Toss** faster. Thresholds are strict (a sharp jolt, not a rotation), so steering doesn't trigger them.
8. The phone shows your place (3rd/8), lap, held item (big icon), a steering arc with your current tilt and the drift charge meter. The race itself is watched on the TV.

**Tracks (eight, in two cups):** Classic Cup: **Court Circuit** (blue court surface with court lines and fencing; jumps over two giant nets), **Neon Lanes** (glowing-edged night asphalt and a bowling-lane section with sliding pins), **Beach Boardwalk** (wooden boardwalk planks, rope kerbs, a pier jump over the water), **Skyline Rooftops** (concrete with yellow lines and guardrails; rooftop gaps and a garage spiral). Wild Cup: **Frost Pass** (slippery ice with snowbanks; switchback hairpins up a mountain and a summit jump), **Jungle Trail** (rutted dirt between log barriers; S-bends and a river jump), **Stadium Eight** (a hardwood arena floor in a figure-8 that crosses itself on a glass skybridge), **Canyon Run** (cracked sandstone between boulders; a long straight with a canyon jump, a chicane and a split path). Each has a racing line for the bots, in-order lap checkpoints, item cube rows, boost pads, a shortcut and a minimap. Ice and dirt grip less. Falling into a gap: a little drone lifts you back after ~1.5 s.

**Sportle power-ups** (original, from glowing Sportle item cubes; odds depend on place: the leader mostly gets defensive items, the back gets catch-up items): **Dink Shot** (a lobbed pickleball that bounces twice; spin-out), **Pin Bowl** (rolls straight down its lane; knocks karts over) and the uncommon **Strike Bowl** (a giant ball along the centre line through the leaders), **Paddle Guard** (blocks the next item; flick to send it back), **Spin Serve ×3** (curving balls: the tilt as you tap bends them), **Pin Fence** (three pins dropped behind; karts wobble), **Turbo Tape ×3** (short boosts), **Sweet Spot** (glow: nothing knocks you over, boost pads doubled), **Net Toss** (sticks to the kart ahead until its driver shakes free or ~2 s pass), **Comeback Cannon** (last two places only: fires you to just behind the kart ahead), **Crowd Wave** (bumps karts ahead in range into the air, no spin; you get a boost), **Ball Machine** (fires pickleballs across the road for 6 s). Hits are short: at most ~1.3 s of spin, 2 s of net.

**Race:** 8 karts (players + bots), a 3-2-1 countdown with a start boost (hold DRIFT, or tilt to gas, in the last ~0.7 s; too early stalls), FINAL LAP / DRIFT BOOST / NICE TRICK / position-change callouts, LED boards showing the top three, a slow-motion finish replay, results with points (15-12-10-8-6-4-2-1), cups with standings. **Cameras** (**View** / `V`): chase (default), bumper and TV broadcast (trackside cameras). On the shared TV, 2 local drivers get side-by-side split screen and 3–4 get quadrants; **Screen: Shared** shows one view following the leader with a leaderboard (forced for 5–8 drivers).

If a phone drops out mid-race, its kart slows to a stop and waits ("Waiting for Sam's phone… 30 s"); then a bot drives it (the host can also do this right away). Rejoining with the same phone takes the kart back mid-race.

Simplifications (honest list): arcade driving on a 2D track with heights (ramps, jumps, gaps, the spiral), not a vehicle simulation; karts bump as circles; bots follow a precomputed racing line with a mild catch-up (bots more than ~70 m ahead of the best human lose 5 % top speed, far behind gain 4 %; nothing for humans); shortcuts are separate strips, not free off-road driving. The phone reads how far it is turned (orientation), never its position or the real steering-wheel angle. Online racing between households is not built.

## Sportle Boxing

Pick **Boxing** on the start screen (or open `/boxing`). Choose **Solo vs bots** (a ladder of six original opponents at Rookie / Club / Pro), **2 players** (one TV, one QR, side-by-side split screen) or **Training** (a punching bag, or a mitt drill with Coach Kip), and a ring: **Neon Club**, **Championship Arena** or **Rooftop**. Music & sound works as in the other games.

1. Each phone scans the QR (`/boxing/phone`), enters a name, outfit and glove colour.
2. **Hold the phone in your punching hand like a glove**: in your fist, screen facing sideways toward your thumb.
3. **Setup:** 01 tap to allow motion; 02 choose **left** or **right** hand; 03 **guard up**: hold the phone upright in front of your face and keep still for a second (this sets the guard pose and which way the TV is); 04 throw **2 jabs, 2 hooks and 2 uppercuts** so the phone learns your style. **✓ Saved on this phone**: next time, guard up and you're in (**Teach my punches again** redoes step 04).
4. **Punches:** a quick straight thrust = **jab**; a sideways swing that arcs round = **hook**; an upward swing = **uppercut**. The phone reads one short burst of movement: its direction (from the forward direction set by your guard) and how quick it was (power, with a floor and a cap). Gentle shakes and walking throw nothing; little waggles read as very weak punches. Each punch is sent at once as one input (type, hand, power, timestamp, id).
5. **The other hand:** hold the big **SWITCH** button with your thumb while you punch. Or **two phones, one per hand**: on your phone tap **Add a second phone**; the second phone scans that code (or types the glove code) and joins the same fighter as the other glove. With two gloves, SWITCH disappears and the guard needs both phones up.
6. **Guard:** the phone upright and still for ~0.2 s raises the gloves. **Dodge:** tip the phone left or right to **slip**, or tip the top toward the TV and down to **duck**. Each tip is one quick dodge.
7. **Knocked down?** Shake (or raise) your phone: the faster you move, the faster the meter fills. Android buzzes when a punch lands or is blocked; iPhone Safari has no web vibration, so the screen flashes.

**The fight (decided on the server):** jabs are fast and weak; hooks are stronger and go round a guard (for less), but can be ducked; uppercuts are the strongest and slowest and break a guard, but a slip beats them and ducking into one hurts more. A guard blocks jabs (chip damage). A punch landing while the other fighter is mid-punch is a **COUNTER** (+50 %). **Stamina:** every punch uses some; tired punches are weaker and slower; it comes back when you stop. **Health and knockdowns:** at zero, a knockdown and a 10-count; three knockdowns in a round is a **TKO**, staying down through 10 is a **KO**. **Rounds:** 3 × 60 s with an 8 s break; without a KO, a **points decision** (clean hits landed + 3 per knockdown scored). After the fight: punches thrown/landed, power, counters, dodges, blocks, knockdowns.

**Ladder (original characters, each with a tell):** **Zippy Zola** (fast jabs, slips; bounces quicker before a flurry), **Tank Tortuga** (turtles behind a big guard; drops it to breathe), **Marsh Mellow** (slow, soft, huge punches; glows on the wind-up, and a counter doesn't stop it), **Professor Parry** (waits and counters; taps his gloves when set), **Disco Dina** (two dance steps, then jab-jab-hook), **Grandpa Gusto** (every trick, but huffs after a flurry). After a win, **Next opponent** moves up the ladder.

**Cameras** (**View** / `V`): **Behind you** (just behind your own see-through fighter, gloves big on screen, the opponent across the ring; split screen with two local fighters) and **Broadcast**. Callouts: JAB / HOOK / UPPERCUT, COUNTER!, BLOCKED, DODGED!, DOWN!, the count, KO! / TKO!; faces squash on hits, sparks, stars, the bell, a crowd and an LED scoreboard with the round, clock and clean hits. Quick matches for testing: `/boxing?round=30&hp=40`.

If a phone drops mid-fight, the fight pauses ("Waiting for Sam's phone…") and resumes when it's back; reloading the phone rejoins the same glove. After 30 s the host can let a bot box for it.

Simplifications (honest list): fighters stand in place (no footwork); a punch is one of three types read from one burst of movement, not a tracked fist; power is the game's own scale, never a measured force or speed; the phone never knows where your hand is. The wind-up of each punch is shortened by the measured phone→server delay so the network doesn't add to it. Online boxing between households is not built (the room design keeps one display per room for now). **None of this has been tried on a real phone yet** (see docs/DEVICE_TESTS.md).

## Sportle Golf

Pick **Golf** on the start screen (or open `/golf`). Choose **Solo** or **Multiplayer** (up to 4 golfers, one TV, one QR, taking turns), then **9 holes** on one of two original courses, **Maple Hollow** (sunny parkland: tree-lined fairways, ponds, white bunkers) or **Gull Point** (seaside cliffs: the ocean along one side, pot bunkers, more wind), or practise on the **Driving range** or the **Putting green**. Optional **Rookie / Club / Pro** bot golfers (1–3) play the round with you. Music & sound works as in the other games.

1. Each phone scans the QR (`/golf/phone`), enters a name, outfit and ball colour.
2. **Grip:** hold the phone in both hands like a club grip, **screen facing you, top edge pointing down at the ball**.
3. **Setup:** 01 tap to allow motion; 02 choose **right- or left-handed**; 03 **address the ball**: hold the button with the phone in the grip, top pointing down, and keep still; 04 take **two practice swings** (hold SWING, club back, swing through) so the phone learns your normal swing speed. **✓ Saved on this phone**: next time, address the ball and you're in.
4. **Your shot:** the phone shows the distance to the pin, the wind (helping / against / across), the lie and, on the green, the slope. **Aim** with ◀ ▶ or by dragging the pad (the TV turns the aim line and shows where a normal full swing would land). **Pick a club** (Driver, Wood, Iron, Wedge, Putter): the game suggests one for the distance (the dot), and you can change it.
5. **Swing:** press and hold **SWING** with the phone at address, take the club back, swing through. The shot is read at the fastest point of the downswing: **power** is that speed compared with your own normal swing (a gentle swing goes short; harder than normal is the striped **overswing** zone: a little more distance and a little more error, capped); **path** (swinging out toward the ball or across it) starts the ball out or across and gives a **draw or fade**; the **face** (turning the phone about its long axis by impact) adds a **slice or hook**. Left-handed golfers get the mirror. A live meter shows the swing; afterwards the phone shows power, path and face, then carry, total and curve. Gentle waves and walking with the phone don't hit the ball.
6. **Putting:** with the putter, a small, smooth pendulum stroke: a bigger stroke rolls further (the phone shows the stroke's strength in metres on a flat green). The TV switches to a green view with the slope drawn on the green (blue low, orange high, markers drifting downhill) and the phone says uphill/downhill and which way it breaks.
7. Contact buzzes on Android; iPhone Safari has no web vibration, so the screen flashes.

**The round (decided on the server):** stroke play over 9 holes (par 3–5, par 36 on each course). Everyone tees off (the best score on the last hole first), then **whoever is furthest from the hole plays next**; only that golfer's phone can hit. The ball flies with launch angle and backspin per club, sidespin curves it, the **wind** pushes it (more up high), and it bounces and rolls differently on fairway, rough, sand and green; greens are tilted and gently rolling. **Water:** +1 stroke and a drop behind where it went in, on the line from the pin. **Out of bounds:** +1 stroke and play again from the same spot. After **10 strokes** the ball is picked up (scores 10). The **scorecard** shows par, strokes (circles under par, squares over) and the total ± par; after 9 holes the winner is shown. On the range every shot shows club, power, carry, total and curve; on the putting green each putt starts 2–12 m from the cup, and the cup moves when you hole one.

**Cameras** (**View** / `V`): **Auto** (a fly-over of the hole before the first shot, behind the golfer to aim, following the ball, a green view for putting, around the green between holes) and an **Overhead map** of the hole. Callouts: NICE SHOT! / GREAT SHOT!, ON THE GREEN, IN THE BUNKER, SPLASH!, OUT OF BOUNDS, LIPPED OUT, BIRDIE! / PAR / BOGEY / EAGLE!, HOLE IN ONE!; a glowing ball trail, the flag flapping downwind, claps from the gallery and an LED board by the tee with the hole, par and leader.

If the phone that is up drops, the game waits ("Waiting for Sam's phone…"); reloading the phone rejoins the same golfer, ball and card. After 30 s the host can let a bot play the rest of that hole for them.

Simplifications (honest list): distances, ball speeds and curves are the game's own numbers, never a measured club speed or ball flight; the phone reads how fast it turns and which way, not where the club or your hands are. Randomness is small (about 1 % of distance and half a degree of direction, more when overswinging). Online golf between two households is not built yet (the room design keeps one display per room). **None of this has been tried on a real phone yet** (see docs/DEVICE_TESTS.md).

## Sportle Home Run Derby

Pick **Home Run Derby** on the start screen (or open `/derby`). Choose **Solo Derby** (10 pitches, beat your personal best) or **Pass-and-Play** (2–4 named batters share one phone or the keyboard and face the same pitches in turn). The ballpark is original: no real teams, leagues, players or stadiums.

1. **Swing with the keyboard:** press **Space** (or the on-screen **SWING** button) as the ball reaches the plate. Holding Space never swings twice.
2. **Or with the phone as the bat:** scan the QR (`/derby/phone`), enter a name, then 01 allow motion → 02 pick **right- or left-handed** → 03 **calibrate**: hold the phone like a bat handle (top edge up, screen toward you), keep still for a moment, then make one comfortable practice swing. It is saved on the phone. "No motion? Use Tap to Swing only" and "Skip: use the standard setting" are always there. In play the phone shows **TAP TO SWING**, your last result, the hand switch, Calibrate, Skip practice and Pause.
3. **The swing is read** as a fast turn of the phone about the vertical in your forward direction (the calibration learns which way that is and how fast your normal swing is). A slow backswing, grip shuffles and taps don't swing. One swing per pitch.
4. **Timing aims the ball:** a little early pulls it (left field for a right-hander, right field for a left-hander), on time goes to center, a little late goes the other way; too early or late is a foul or a miss. Swing strength compared with your own practice swing adds a little exit speed.
5. **Round:** 3 slower practice pitches (skippable, never scored), then 10 pitches. The first 3 are slower and over the middle; later ones vary a little in speed and height. Same windup every time.

**Scoring (configurable):** fair ball 25, home run 100, home run through the **glowing target** +50 (one of three targets lights up and moves between pitches), 425+ ft +25. Streaks, longest home run and a personal best (saved for a signed-in account on the server, otherwise in this browser). Pass-and-Play ranks by points, then home runs, then longest.

If the phone drops, the derby waits before the next pitch ("Waiting for the phone… or press Space / Swing to keep playing with the keyboard"); the phone takes over again when it's back.

Simplifications (honest list): distances are the game's own feet on an imaginary ballpark; the phone reports when you swing and how hard compared with your own practice swing, never a real bat speed or bat path. Contact quality and spray come from timing; a small seeded random part varies the launch angle. **Tested only with synthetic sensors; not tried on a real phone yet** (see docs/DEVICE_TESTS.md).

## Sportle Poker

Pick **Poker** on the start screen (or open `/poker`). No-limit Texas Hold'em for 2–8 seats, **play chips only**: no real money, no buying chips, no prizes; chips reset every game. The lounge and cards are original (no casino or brand names).

- **No phone?** **Play on this computer** seats you against 1–7 bots with nothing to scan. Your cards and buttons are along the bottom of the screen: mouse or touch, or the keys shown on the buttons (`F` fold, `C` check or call, `R` bet or raise with the arrows and `Enter`, `A` all-in, `N` next hand or new game). There is no turn timer unless you pick one. Refreshing the page keeps your seat, chips and cards. In any other table, the host or a watching screen can sit down the same way from the **Room** panel.
- **Whose eyes are on the screen:** alone with bots, your cards lie open. As soon as another person has a seat they stay face down on the computer until you hold them, or hold `P`.
- **Tables:** **Friends here** (phones scan the QR), **You vs bots** (with your phone), **Online table** (other households join with the room code or invite link on their phones, no TV needed: the phone shows a compact table with the board, pots and every seat) and **Watch a table** (a second TV joins someone's online table as a spectator). Options: starting stack, blinds, blinds going up every N hands, time to act (or none), bot level and filling empty seats with bots.
- **Your phone is your hand.** Your two cards stay face down: **press and hold** to peek (an optional tilt-to-peek is in the phone menu). On your turn the phone buzzes or flashes and offers **Fold**, **Check/Call**, **Bet/Raise** (slider with Min, ½ pot, Pot, All-in, then confirm) and **All-in** (confirm). Illegal moves are greyed out with the reason ("Can't check, the bet is $40"). Pre-actions (check/fold, call any), sit out next hand, leave seat and optional motion gestures (off by default, each needs a confirm) are in the menu.
- **Rules on the server:** blinds and the button (heads-up the button posts the small blind and acts first preflop), minimum raises, short all-ins that don't reopen betting, uncalled bets returned, side pots, split pots (odd chips left of the button), the showdown order and mucking, an all-in runout, and a timer that checks or folds and then sits the player out.
- **Bots** at three levels (Rookie, Club, Pro) with styles (Tight, Loose, Aggressive, Calling station). They decide from their own seat's view only (estimated hand strength against random hands, pot odds, position).
- **Hidden cards:** each phone's snapshot carries only its own hole cards, and a computer whose player took a seat gets only that seat's. A TV with no seat, spectators and other phones get only public state until the rules show a hand. See [SECURITY.md](SECURITY.md).

Signed-in players keep light stats (hands played, hands won, biggest pot), never a chip balance. **Phones are tested only with synthetic ones in headless Chrome; not tried on a real phone yet** (see docs/DEVICE_TESTS.md). Playing with no phone is tested in headless Chrome with keys, mouse and made-up touches, not on a real tablet.

## Sportle Sky Glide

Pick **Sky Glide** on the start screen (or open `/glide`). A third-person gliding race through an original blocky world (colours and procedural block patterns only; no textures, names or art from any other game).

- **Your phone is the yoke.** Hold it sideways in both hands, screen toward you (either way round). Turn it like a wheel to **bank**; tip the top edge **away to dive** (you speed up) and **toward you to climb** (you slow down, never below a minimum speed). **BOOST** on the right thumb (up to 3 charges), **BRAKE/FLARE** on the left (slower, tighter turns), a small menu button. Android buzzes, iPhone flashes.
- **Setup:** tap to allow motion (iPhone asks), hold level and tap to set the centre, bank fully left and right, tip forward and back. "✓ Saved on this phone", and **Skip** next time. Gentle/Normal/Sharp, Invert pitch, the ground nose-up assist (on by default) and the optional flick-up barrel roll and shake-to-recover (both off) are in the phone menu, saved per phone. A dead zone and a gentle response curve; smoothing is time-based, so 60 Hz and 120 Hz phones fly the same. No motion sensors? **Touch controls** (a thumb pad + BOOST). No phone? Add a **keyboard flyer** on the TV (arrows/WASD, Up = dive, Space = boost, Shift = brake).
- **Courses:** Sky Islands, Crystal Caverns, Canyon Run, Night Lantern Town and Sky Temple (launch off a sky spire, fly through a floating temple, slalom the sea stacks, then ride an updraft chain home). Every course flies outside → through a cave → back out: an ice cave under a snowy mountain, a crystal cave, a sandstone cave with glowing caps and lava, an old lantern-lit mine and a sea cave. Each cave has a narrow squeeze, a tall cathedral chamber, an underground lake, and a waterfall curtain at the exit that you fly straight through. 1–3 laps of roughly 40–60 s each, with a minimap. Gold rings give a little speed and build a streak (a missed gold ring breaks it; every 5 in a row adds a boost charge), blue rings give a big burst, crystals add a charge, updraft vents lift you. **Checkpoint rings** must be flown in order: miss one and an arrow sends you back. A glancing hit bounces you with a short tumble; a big crash puts you back at the last checkpoint after about 1.5 s. No damage.
- **Modes:** Race against up to 7 bots (Rookie/Club/Pro), Time trial with a ghost of your best run saved in this browser, and Ring Challenge (90 s, most rings). Up to 8 phones; split screen for 2 (side by side) or 3–4 (quadrants); more, or "One shared view", follow the leader. Cameras: Chase, Close and TV broadcast (V); they stop short of blocks.
- **Server-authoritative:** flight, rings (tested along the path between ticks), checkpoints, crashes and placings run on the server at 120 Hz. A phone that drops is flown by the autopilot until it rejoins. Online play between households is not built yet (the room design is the same as the other games).

The world is built from 2 m blocks. A background worker builds and greedy-meshes it, nearest the camera first, into one mesh per 64 m chunk with only the faces next to air, so a course loads without freezing the screen. Chunks behind the camera or past the fog are skipped.

Sky Glide's own shaders give it its look:
- patterned block surfaces and baked ambient occlusion;
- sky light that leaves caves dark, and glowing crystals and lanterns that light the walls;
- a cloudy sky and fog;
- animated water out to the horizon, and waterfalls;
- wing-tip trails and a per-course colour grade.

Flying into a cave, the eye adapts; on the way out there is a bright flare. In tight spots the camera pulls in and widens. Caves echo.

**Graphics** in the top bar picks Auto, High, Medium or Low (saved in this browser), and `/glide?stats=1` shows the frame rate.

**Tested only with synthetic sensors in headless Chrome, plus one GPU run on a Mac; not tried on a real phone or TV yet.** See docs/DEVICE_TESTS.md, and the Sky Glide section of docs/STATUS.md for measurements.

## Sportle Sky Aces

Pick **Sky Aces** on the start screen (or open `/jets`). A family-friendly fighter-jet battle for up to 16 jets (phones plus bots), with original jets, maps and art. Jets burst into smoke when they go down and every pilot ejects under a parachute. There is no blood and no real-world militaries, aircraft or insignia.

- **Your phone is the flight stick.** Hold it sideways, screen toward you, like Sky Glide's yoke (the same stick reader): turn it like a wheel to **bank**, tip the top edge away to **dive** and toward you to **climb**.
  - Right thumb: **FIRE GUNS** (hold; they heat up and overheat) and **MISSILE** (tap when LOCKED).
  - **SWITCH** cycles heat-seekers, radar missiles, swarm rockets and pulse mines.
  - Left thumb: **AFTERBURNER** (hold, uses boost), **AIR BRAKE** (hold, turn tighter) and **FLARES** (tap to fool heat-seekers).
  - A pause/menu button. Hold the attitude dial to look at your target.
  - Android buzzes; iPhone flashes a red edge when you're hit.
  - The phone shows health and armour, weapon and ammo, lock state, a missile warning with its direction, boost, flares, jets left and the storm timer.
- **Setup:** allow motion, set the centre, bank left and right, tip forward and back. You'll see "✓ Saved on this phone", and **Skip** next time.
  - The menu has Gentle/Normal/Sharp, Invert pitch, the ground nudge (on), Auto-level (off), "Flick = barrel roll" (off) and Look at target. These are saved per phone.
  - No motion sensors? Use **touch controls**.
  - No phone? Add a **keyboard pilot** on the TV: WASD/arrows (W/Up = dive), Space = guns, F = missile, Q = switch, Shift = afterburner, B = air brake, E = flares, R = barrel roll, C = look at target, V = camera. With the mouse, the left button fires the guns and the right button fires a missile.
- **Jets:**
  - **Swift**: fast and agile, but fragile.
  - **Talon**: all-rounder.
  - **Bulwark**: slow and tough, with more missile slots.
  - Each comes in a choice of paint, with Sportle yellow on the tail and wing tips. The Sportle capsule pilot sits under the canopy.
- **Modes:**
  - **Battle Royale**, solo or duos (a downed partner re-launches once if the other survives). It holds 8–16 jets with bots at Rookie/Veteran/Ace. The storm closes in over five stages; stay inside the safe zone; last jet flying wins.
  - **1v1 Duel**: a head-on start, best of 3 or 5, with no pickups unless you turn them on. It can be played online between two homes.
  - **Team Dogfight**: 2v2 or 4v4 with respawns, first to N takedowns.
  - **Training**: a guided lesson with harmless drones.
  - **Free Flight**.
- **Maps:**
  - **Archipelago**: islands, sea stacks, and a SPORTLE carrier you launch from.
  - **Red Canyon**: a canyon run with a dam and bridges.
  - **Frozen Fjords**: narrow fjords and snowy peaks.
  - Each map can be flown at dawn, noon, sunset or night (stars, a moon and an aurora).
  - Pickup crates float in open sky: missiles, repair, shield, flares, boost and overdrive. Supply drops come in mid-match.
- **Cameras** (V): Chase, Cockpit (with a pitch ladder and canopy frame), Missile cam and Cinematic. Hold C or the phone's dial to look at the target. The camera never goes inside terrain.
  - Split screen: 2 side by side, 3–4 in quadrants.
  - "One shared view" follows the action.
  - **Online:** another home's TV picks "Join another home's game" with the room code. It gets its own QR, and shows its own phones' views.
- **Server-authoritative:** flight (arcade, G-limited turns, energy bleed, afterburner), guns (swept hits between ticks), missile guidance, locks, flares, radar notching, damage, ejection, the storm and placings all run on the server at 120 Hz. Gun tracers on screen are cosmetic. A phone that drops is flown by the autopilot until it rejoins.

**Graphics:** Sky Aces has its own shader path (src/client/jetgfx.ts), drawn through the renderer's existing opt-in hooks:
- PBR-lite metal and paint on the jets and ships;
- a procedural sky with sun, moon, stars and aurora;
- billboard clouds you can fly through (white-out);
- an ocean with sun glint and ship wakes;
- heightfield terrain in chunks, with level of detail and culling;
- afterburner flames, contrails, tracers, missile smoke, flares, explosions, damage smoke and camera shake.

Graphics Auto/High/Medium/Low is in the top bar; `/jets?stats=1` shows the frame rate.

**Tested only with synthetic sensors in headless Chrome (software WebGL); not tried on a real phone, a real GPU or a TV yet.** See docs/DEVICE_TESTS.md and the Sky Aces section of docs/STATUS.md.

## Sportle Bomber Missions

Pick **Bomber Missions** on the start screen (or open `/bomber`). The TV opens the hangar and shows a QR for `/bomber/phone`. A story campaign of 12 missions in four chapters, flown by the fictional Sportle League against the fictional Iron Pact (original emblems, no real insignia; military targets only, and every downed crew parachutes out):

- **Canvas Wings (1918):** First Flight (take-off, rings, practice targets), Supply Line, The Observation Balloons.
- **Pacific Thunder (1942):** Carrier Strike (dive-bomb or torpedo), Island Airfield, Typhoon Convoy.
- **Fortress Europe (1943–44):** The Long Run (four-engine formation), Bouncing Bomb (skip bombing at a dam), Bridge Too Far.
- **Northern Lights (1944–1950s):** Arctic Convoy, Radar Shield (flares), The Iron Fortress (made up, three stages).

Each mission has objectives, bonus goals, things to leave alone, 1–3 stars, checkpoints and medals; finishing one unlocks the next. Progress is saved to your account when signed in, otherwise in the browser. **Instant Action** builds a random sortie; the **Mission Select** map shows the chapters.

**Crew phones:** the **pilot** holds the phone like a yoke (the same YokeReader setup as Sky Glide: centre, bank range, tip range) with THROTTLE −/+, BOMB BAY, DROP (tap = one bomb, hold = stick), BOMBSIGHT (hold), the era's special (TORPEDO, ROCKETS or SKIP BOMB), FLARES (1950s), the fire EXTINGUISHER and "Escort, cover me!". The **gunner** points the phone upright at the screen: it aims the turret, FIRE shoots, and a small turret view shows on the phone and as an inset on the TV (an AI gunner fills in when no one is there). The optional **navigator** taps targets on a map to mark them in the bombsight. Touch fallback on every phone; keyboard flying on the TV (arrows bank and climb, W/S throttle, B bay, Space drop, Shift bombsight, V camera).

**Bombing:** the server computes where a bomb would land (with drag and wind); the bombsight shows it on **Easy**, or a no-wind sight on **Hard**. Terrain nudge (on by default) keeps you off hills. Engines can be hurt, catch fire and stop; fuel runs down and a low tank calls you home.

**TV:** chase, cockpit, bombsight and cinematic cameras, a skippable bomb cam and flyover, the gunner inset; an era film look (sepia and grain, switchable); original WebAudio era music (march, swing, night, arctic, finale) or the hub's music, engine drone, flak, bomb whistles and radio callouts.

Code: src/shared/bomber.ts (TUNING, ballistics, bombsight, torpedo/skip/dive windows, turret aim, scoring and stars, progress), src/shared/bombermissions.ts (the 12 missions and Instant Action), src/server/bomber.ts (120 Hz missions, triggers, fighters, flak, damage, AI gunner, planner), src/client/bomber.ts (TV + phones), src/client/bomberscene.ts, src/client/bombermesh.ts, src/client/bomberscore.ts. It reuses Sky Aces' src/shared/aircraft.ts, src/shared/munitions.ts, src/client/aircraftmesh.ts and src/client/jetgfx.ts (additive: a custom-world terrain and a film-grade pass). Screenshots: docs/screenshots/bomber/.

**Tested only with synthetic sensors in headless Chrome (software WebGL); not tried on a real phone, a real GPU or a TV yet.** See docs/DEVICE_TESTS.md and the Bomber section of docs/STATUS.md.

## Fishing

Open **Fishing** from Unlimited or visit `/fishing`. Create a game, scan the same QR on each phone and enter a name. A second TV can join via **Join another household’s TV** with the room code. Either display can pair rods, and the host starts once everyone is ready. For phone testing, serve from a public HTTPS origin and set PUBLIC_ORIGIN. Use **+ Keyboard player** on the host to try it locally.

Hold the phone in portrait with the top pointing toward the TV. Allow motion, center, then hold the practice button for one compact backswing and forward flick. Release the button as the flick peaks. Keep hold of the phone. The saved range sets your power curve. You can also select touch controls.

| Action | Phone | Keyboard |
| --- | --- | --- |
| Cast | Hold CAST, flick and release, or hold to charge in touch mode | Hold Space, aim with ← → and release |
| Work the lure | Small lift or tap Twitch | T |
| Retrieve before a bite | Reel in | R |
| Set on BITE, after the nibble | Quick lift or tap Hook | ↑ |
| Reel | Small wrist circles or spin the dial | Hold Space in bursts |
| Counter a run or jump | Lean away, dip on jumps or use buttons | ← → and ↓ |
| Drill on ice | Four rhythmic taps, then cast and jig | Tap Space four times, cast and tap T |

Keep tension near the middle. Ease off when the line goes red. Free Fishing has no timer. Tournament compares the three heaviest fish per player after 5 or 10 minutes and shares tied wins. Big Fish Hunt rewards the first rare catch at each spot. Equip a Spinner and twitch it. Challenge Ladder trains one angler at Sunny Lake. Daily adds three solo goals with fixed gear. All catches are released. Save a card during the catch display. Sign in **before joining** to keep the rod’s Catch Book and unlocks across devices. Guests keep them in browser storage.

Run `node --test tests/fishing.test.ts`, `node scripts/dev/find-zfighting-fishing.ts` and `node scripts/fishing-smoke.mjs`. Set FISH_SHOTS=1 for browser screenshots. The smoke test shortens its tournament on an isolated test server. See docs/DEVICE_TESTS.md before tuning motion.

## Sportle Slice

Open **Slice** from Unlimited (the card after Fishing) or visit `/slice`. Pick a mode, a lab and shared or side-by-side screens, then **Create game**. Phones scan the QR (`/slice/phone`) or enter the room code. Up to four phones play; **+ Mouse player** adds the TV's own mouse/keyboard slicer. Another household's TV joins with **Join another household’s TV** and the same code: every screen plays the same seeded patterns.

**Phone setup:** a grip-safety reminder, **Enable motion**, then hold the button while pointing the phone's top edge at the middle of the TV. Optionally **Learn my reach** (trace the TV's edges for 4 s; saved on the phone) and set the sensitivity and hand. **Use touch controls instead** turns the phone into a touch pad. During play: **Recenter** whenever the cursor drifts, **Pause**, and a controls drawer (sensitivity, hand, touch/motion, set up again).

**How it reads the phone:** heading (yaw) moves the cursor left/right and tilt (pitch) up/down, mapped through your reach; wrist rotation speed from the gyroscope sets the trail's intensity. Acceleration is never integrated into a position. A one-euro filter keeps latency low, a stationary dead zone holds a still hand exactly still, pointing past an edge drags the centre along (slow drift correction), and a compass jump with a still gyroscope is absorbed. The TV draws a fading trail; the server tests each trail segment against every object's own path between readings (swept collision), so fast flicks do not tunnel through.

| | Mouse / keyboard on the TV |
| --- | --- |
| Slice | Move the mouse across the arena, or arrow keys (Shift = quick) |

**Objects:** Sunberry, Moonmelon (heavy: a soft slice glances off), Prism Peach, Starpod (bursts into starbits), Cloudpear (floaty), Voltfruit, Crystal Bloom (rare), Golden Orb (bonus harvest), Spiral Plum (curving path) and Twinseed (splits in two). Hazards wear warning rings: reactor cell, corrupted crystal (static: half points), electric sphere (zaps your trail) and energy parasite (drains overcharge). Cut objects split along the real blade plane into capped halves that keep their momentum and spin; nothing just disappears.

**Scoring** (server-authoritative; every value is in `SCORING` in src/shared/slice.ts): slice 10, precision core +25, rare 50; 3/5/8 objects in one continuous slice pay ×2/×3/×5; same-colour runs build resonance; energy chains pay when every link is cut in one motion; hazards cost points and reset the multiplier. Plus apex, streak and accuracy bonuses. A full overcharge meter adds a mirrored second trail for a few seconds. Big cuts trigger a short slow-motion.

**Modes:** Harvest Run (90 s), Survival (3 shields, speeds up), Precision Lab, Chain Reaction, Relaxed (no hazards or penalties). Shared arena or side by side (one identical arena per player), co-op challenge (team target), live scoreboard and results ranking. **Labs:** Sunpeak Gardens, Neon Greenhouse, Lunar Orchard, Crystal Caverns.

**Progression:** stats, 10 badges and unlockable cosmetics (trails, slice effects, particles, outfits, arena themes, controller looks) in the phone's **Locker**. Signed in before joining, they are saved on the server (`DATA_DIR/slice/`); guests keep them in this browser. Daily Sportle has four Slice templates.

Code: src/shared/slice.ts (tables, objects, paths, swept test, waves, SliceReader, progression), src/server/slice.ts (120 Hz engine), src/client/slice.ts + slice.html + slice.css (TV and phone), src/client/slicescene.ts (labs, objects, trails, effects, sound), src/client/slicemesh.ts (convex shapes, plane slicing, particles). Run `node --test tests/slice.test.ts` and `node scripts/slice-smoke.mjs` (`SLICE_SHOTS=1` saves phone and TV screenshots); `node scripts/dev/slice-shots.mjs` makes the lab and multiplayer screenshots in docs/screenshots/slice/.

**Tested only with synthetic sensors in headless Chrome; not tried on a real phone or a TV yet.** See docs/DEVICE_TESTS.md.

## Accounts (optional)

The **Sign in** button (top right on the TV, and on each phone's join card) offers **Log in**, **Sign up** (name, email, password) and, when the server has Google credentials, **Continue with Google**. Playing never needs an account. Signed in, your name is filled in when you join and your ranked rating follows you to any phone you sign in on. To enable Google, create an OAuth client (Web application) in Google Cloud Console with the redirect URI `<PUBLIC_ORIGIN>/api/auth/google/callback`, and set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (see `.env.example`). How accounts are stored and protected: [SECURITY.md](SECURITY.md).

## Controls and simulation

- Acceleration, rotation rate, and relative orientation estimate **intent**, not real-world velocity or position. There is no sustained acceleration integration.
- Orientation filtering, a neutral dead zone, screen-axis normalization, left-hand mirroring, a rearm threshold, a 320 ms cooldown, and a 65 ms peak capture reduce noise.
- Gentle/stronger swings change shot speed and depth. Face angle changes placement; upward intent produces roll/lob behavior. Downward intent only produces a smash above 1.8 m. Very soft swings are dinks into the opponent's kitchen.
- A 120 ms server-side swing window still requires valid ball height and reach. It cannot teleport the paddle to the ball. Within that window, contact happens where the ball is closest to the paddle side of the body.
- **Phone setup (4 steps):** step 02 records which horizontal direction points at the screen. From then on the paddle face angle (open/closed), which side of the phone faces the TV (screen = forehand, back = backhand) and the swing path (the rotation rate as ω × "toward the screen": left/right and low-to-high/high-to-low) are all screen-relative, whatever the grip. The three forehands and three backhands teach the phone its left/right sign (corrected if this phone reads it reversed), which side counts as the forehand face, and the player's normal swing speed (set as a medium, ~60% shot). Saved on the phone (`pov-paddle`). Header: SPORTLE · PADDLE · P1 · ● LIVE · ms; losing the connection only changes that status (no banner over the setup). Left-handed players get mirrored diagrams and instructions. The in-game card keeps Pause, the thumb pad and a "Paddle settings" drawer (how you move, swing feel, two-tap "Aim at the screen again" / "Set up my swings again").
- **Old movement test (replaced 2026-11-19, kept as a fallback in code only):** after Enable, the phone asks for four swings — **right, left, up, down** — and records how this phone reports each one, so any grip works (screen forward or back). It checks that right/left and up/down are truly opposite and different from each other, and asks to redo any swing that doesn't fit; each confirmed swing gets a ✓. The learned swings are saved on the phone and offered next time (**Use my saved swings**). After **Ready** the phone switches to an in-game screen with only the status, Pause, the thumb pad (if used) and a two-tap **Redo movement test**, so settings can't be changed by accident.
- **Forehand / backhand and swing direction:** each shot is named by the side of the body it was hit on (relative to the paddle hand), e.g. “Backhand drive”. The _sideways path_ of the swing aims the ball: swinging left→right sends it to your right, right→left to your left; the paddle-face angle fine-tunes. The phone reads this from the rotation rate about its long axis (an intent estimate). If it comes out reversed for your grip, turn on **Swap left / right** on the phone; the phone shows the direction of each swing.
- **Slow bounce (assist):** after the ball bounces it follows the same path at 0.8× speed until it is hit, so it stays in the hitting zone about 1.25× as long — same height and landing spot, more time to swing. This is a deliberate game assist, not real ball physics (`BOUNCE_TIME_SCALE = 0.8` in `src/server/engine.ts`; 1 = realistic).
- **Pop-ups and smashes:** badly timed contact (for players and bots alike) can pop the ball up — high, short and past the kitchen. The display shows **POP-UP! Swing down to smash** and a pulsing target ring where the ball drops to smash height; the receiving player's phone shows an alert (and buzzes where the browser supports vibration). In auto movement the player runs to that spot. A downward swing above 1.8 m smashes; on a pop-up a softer downward swing counts. Easy bots don't smash pop-ups.
- **Contact quality** (timing/position of the ball relative to the forehand side, and height) decides how true a shot flies. Off-centre contact spreads the shot wide/long and flattens its arc into the net; hard swings magnify the error. Human players get half the error spread that bots do. This is what makes compact, well-timed swings the reliable choice. The banner shows `sweet spot` / `off-centre`.
- **Movement styles (each player picks on their phone under “How you move”):**
  - **Phone · thumb pad:** a joystick on the phone screen, relative to your facing: thumb up runs toward the net, down backs off, sideways slides. The phone's tilt still aims the paddle, which is why movement is on the thumb instead of tilt.
  - **Keyboard + phone:** WASD / arrow keys on the display (below).
  - **Auto:** the character positions itself.
    In every style, a player stays on auto-positioning until they first move, and the server applies the same speed limit, own-side clamp and kitchen/momentum rules.
- **Camera views:** Third person (chase camera behind this screen's player 1, default), First person (your eyes, with your paddle in the lower right mirroring the phone), or Broadcast. Pick from **View** in the top bar, the lobby, or press **V**. In player views, movement keys are camera-relative.
- **Play again:** when a match ends, the display shows the result and the host's **Play again** starts a rematch with the same players and mode (every phone must still be connected). **Change mode** returns to the menu.
- **Shot types (server-decided from the paddle):** face angle + swing path + swing speed choose the shot — topspin drive/roll (low-to-high, closed face), slice/chop (high-to-low, open face; backspin), dink (gentle near the kitchen) / drop (gentle from the back), drive (fast, flat), lob (big upward, open face), smash (high ball, downward), block/reset (firm face, little swing, hard incoming ball). Spin changes the flight (topspin dips from a higher arc, backspin floats flatter) and the bounce (topspin kicks forward, backspin skids low). Forehand/backhand is named from which side of the phone faced the screen when the phone reports it, otherwise from the contact side. The paddle is drawn large and two-sided (bright hitting face with a stripe, sweet-spot ring on the back, team-colour edge) and follows the phone's orientation.
- **Match setup (lobby):** Opponent Rookie / Club / Pro (bot modes; "Hitbox" otherwise), bot Style All-round / Attacker / Defender, Game to 5 / 7 / 11 (win by 2), 1 game or Best of 3, Warm-up On / Off (10 warm-up hits with no score, bots feed). Start match stays disabled until every phone is set up; the pairing card turns into a big ✓ PAIRED with a checklist (Phone connected · Motion sensors on · Set up). Ranked keeps the fixed rules (11, one game, no warm-up).
- **Use the keyboard instead:** the lobby can give one seat a keyboard paddle on this screen (Space = swing, hold longer = harder; Shift dink, E topspin, Q slice, R lob, F smash; A/D aim; 1/2/3 serve type). It uses the same server rules and input validation as a phone; inputs are flagged as keyboard, not sensors.
- **Face photo (optional):** "Your face on the player" opens the screen's camera with an oval guide; the photo is kept in this browser only (localStorage), never uploaded, and only this screen shows it on its player 1. "Use a drawn face" removes it.
- **Presentation:** Scoreboard (YOU [0][0] OPPONENT, team-coloured edges, serving dot, game pips), context pills (WARM-UP · n TO GO, GAME/MATCH POINT, SIDE OUT), slanted "YOU vs …" match intro with a close-up then a swoop to the play camera (serving waits 2.6 s), POINT!/GAME!/MATCH! banners with confetti in the winner's colour, cheering characters, a crowd roar and a short camera move, flip-animated score digits.
- **Graphics:** lit 3D arena on WebGL2 (per-pixel lighting, soft shadows, court reflections, bloom, tone mapping, FXAA). The top-bar **Graphics** button picks Auto (default, lowers itself if frames run slow), High, Medium or Low. Browsers without WebGL2 get a simpler lit view.
- **Music & sound settings:** the top-bar **Music & sound** button opens a panel with the music style (or Off), music volume, sound effects on/off and sound-effects volume (a sample hit plays when you let go of the slider). Saved per browser.
- **Your own music file:** put a licensed audio file at `src/client/music/house.mp3` (or .m4a/.ogg/.wav; also `chill`, `synthwave`, `lofi`) and that Music style plays it on loop instead of the synthesised loop — quieter on the menu, fuller in a match. The server lists available files in `/api/config` and serves audio with byte ranges (needed by Safari). Only add music you have the rights to publish (see `src/client/music/README.md`).
- **Music:** original background music synthesised live in the browser (Web Audio, no audio files), louder drums during play. It starts on your first click/key; toggle with **Music** in the top bar (remembered).
- **Keyboard movement:** on each display, <kbd>W A S D</kbd> moves that screen's player 1 and the <kbd>arrow keys</kbd> move player 2 (screen-relative: up = away from the camera). "Player 1/2" means the phones paired through that screen's QR, in join order; the host screen also controls phones that joined by typing the room code. The phone remains the paddle. A player switches to manual movement on their first key press and keeps it for the match; the server applies the same speed limit (4.3 m/s), keeps players on their own side, and still enforces kitchen volley and momentum faults. With four phones on one screen, players 3–4 stay on auto-positioning.
- Without keys, characters auto-position with bounded speed and reaction updates, standing beside the ball's path on their forehand side. They may enter the kitchen to play a ball that bounces there, then recover outside. Doubles chooses one covering player. Movement is isolated in `movementTarget()` for a later manual-movement implementation.
- 120 Hz physics; gravity, drag, rebound, simple topspin; swept net-plane collision; interpolated display snapshots around 30 Hz. This is intentionally a lightweight sports simulation, not a calibrated equipment simulator.
- Bots produce the same input shape a phone sends and go through the same contact/rules functions, with speed/reaction limits. They choose drives, rolls, third-shot drops, dinks, lobs and (medium/hard) smashes; medium/hard bots advance to the kitchen line after the return. Difficulty changes placement accuracy, patience for clean contact, and unforced-error rate (easy 9%, medium 7%, hard 4.5% mishits). Bot randomness is a seeded per-match generator, so simulations replay deterministically.
- **Split screen:** two players on one screen in third- or first-person view get a half each (player 1 left, player 2 right). Player 1 moves with **WASD**, player 2 with the **arrow keys** (if they chose Keyboard on their phone); every phone also has its own thumb pad. Broadcast view stays one shared picture.
- **Volleys and overheads** (hit before the bounce) fly 1.75× faster; soft volleys (dinks) and lob volleys don't.
- **Swing strength sets speed:** weaker forehand/backhand swings send slower balls.
- **Ball slowdown:** the ball leaves the paddle fastest (up to 3× its average speed) and loses 15% of its speed every 0.2 s, still landing where aimed.
- **Difficulty** (every mode) sets your hitbox: Easy 2.3×, Medium 1.6×, Hard normal. In bot modes it also sets bot strength.
- **Maps (22):** Arena, Tokyo, Manila rooftop, San Francisco rooftop, Central Park NY, NYC rooftop at night, Fancy, campus impressions (Berkeley, UCLA, USC, Stanford, Harvard, MIT, Michigan, Texas, Notre Dame — school colours only, no logos), Iceland waterfall, Swiss Alps, Hawaii beach, Sahara, Paris and the Grand Canyon — pick one on the start screen.
- **Outfits:** pick one on your phone when you join (jersey, cap, sweatband, chef, astronaut, cowboy).
- **Dropouts:** if a phone drops out the game pauses and resumes by itself when it's back; a reloaded phone needs one tap to rejoin.
- **Ranked:** Online → Ranked 1 v 1 or 2 v 2 finds players near your rating (RR), each on their own screen and phone. Ratings live on the server in `DATA_DIR` (they reset on hosts without a persistent disk, like Render's free plan).
- Each player's name floats above their head in their team colour (hidden for your own player in first person).
- Sound is opt-in (contact and fault tones). The scoreboard and status banner announce service and faults visually.
- The display is a full-screen 3D arena. The menu shows a cosmetic demo rally between two mascots; it is decoration only and never presented as a match. During play the panel tucks away behind a **Room** tab. Arrow keys + Enter navigate the menu (TV remotes).

## Rules

Baseline: **2026 USA Pickleball Official Rulebook**, consulted November 17, 2026, especially sections 3–7, 8, 10, 11, and 13: https://usapickleball.org/docs/rules/USAP-Official-Rulebook.pdf?court=2026

Court dimensions, diagonal service, two-bounce restrictions, kitchen volleys/momentum, line calls, traditional side-out scoring, singles/doubles service rotation, and 11 win-by-two are modeled. Opening doubles score is 0–0–2.

**Serving assist:** the server generates the player's legal position and a low underhand serve after the score banner. The phone does not measure feet, waist, release legality, or paddle/wrist relationship. Serve timing and trajectory are automated. Players may enter the kitchen to play bounced balls; volleys inside it, volleys before both feet are re-established outside, and volley momentum carrying into it are faults. Net-post strikes are faults. A ball striking a player is deliberately _not_ a fault in this game (see docs/RULES.md). See [rules and remaining limits](docs/RULES.md). This is not a tournament-certified or exhaustive rulebook implementation.

## Architecture

```text
src/client/    Typed DOM menus, phone sensors, WebGL renderer, QR encoder, transport
               (bowling: bowling.ts TV + phone pages, bowlscene.ts lane/pins on the same renderer)
               (kart: kart.ts TV + phone wheel, kartscene.ts track/karts/split screen, kartlook.ts light per track, surfaces.ts surfaces, shared by most games; looks.ts light and sky for the others)
               (boxing: boxing.ts TV + phone glove, boxscene.ts ring/fighters/split screen)
               (golf: golf.ts TV + phone club, golfscene.ts terrain/flag/golfers/cameras)
src/shared/    Shared types, motion filter, pure scoring and rule decisions
src/server/    Node HTTP/SSE transport, rooms/auth, authoritative simulation
               (bowling: bowling.ts turns/scoring/bots, bowlphysics.ts ball and pins)
               (kart: kart.ts 120 Hz driving, items, bots, laps; shared/kart.ts tracks, steering)
               (boxing: boxing.ts punches, guard, rounds, bots; shared/boxing.ts punch reading, rules)
               (golf: golf.ts turns/strokes/penalties/bots, golfphysics.ts ball flight and roll;
                shared/golf.ts courses, ground, swing reading)
scripts/       Type-stripping build, browser smoke test, HTTPS tunnel launcher, load probe
tests/         Rules, physics, input/room lifecycle and real HTTP integration
```

The stack is TypeScript + native browser/WebGL APIs + Node HTTP. It uses persistent Server-Sent Events for state and small authenticated POSTs for controller inputs at up to 30 Hz in most games and 60 Hz in Hockey. There are no runtime dependencies; TypeScript, Playwright, and Prettier are development tools. The build strips erasable types and rewrites module extensions. Strict checking runs separately with `tsc`.

Rooms have separate host/display/controller roles, random credentials, ten-minute pairing credentials, and 24-hour reconnect sessions. The short room code also permits manual pairing during the pairing window. Controller packets include clock-corrected timestamps and sequence numbers; stale, duplicate, non-finite and out-of-range inputs are rejected. Credentials are excluded from snapshots. The QR stores its pairing credential in the URL fragment. Request limits apply per IP only to unauthenticated traffic (strict for guessable manual room-code joins, looser for QR-token joins); authenticated traffic is budgeted per session, so several households behind one NAT are not throttled together. One-hour abandoned-room cleanup is implemented.

Room state is in memory, so a server restart loses matches. Use one server instance; horizontal scaling would require shared room ownership and session/state storage. A loopback load probe sustains 50 doubles rooms (200 controllers at 30 Hz) with no rejected input and ~30 snapshots/s per display; wide-area and cellular behaviour has not been measured.

## Hosting and GitHub

GitHub stores the source. **GitHub Pages alone cannot run this game server.** Use a persistent Node/container host behind a trusted HTTPS reverse proxy. The simplest deployment serves both frontend and backend from this server; splitting onto a static host requires routing `/api/*` to the same backend and adjusting origin policy deliberately.

[Deployment instructions](docs/DEPLOYMENT.md) include a Docker option and proxy requirements. No hosting account, domain, or paid service has been provisioned. `npm run tunnel` is the no-account development path.

## Verification and handoff

- [Test results and implementation status](docs/STATUS.md)
- [iPhone Safari / Android Chrome checklist](docs/DEVICE_TESTS.md)
- [Claude project context](CLAUDE.md)
- [Copy-paste continuation prompt](docs/CLAUDE_PROMPT.md)

## Daily Sportle and Unlimited

The home page opens today's solo challenge. Everybody using the same local date gets
the same sport, setup and goal. Your day changes at local midnight. Follow **Play
today’s Sportle**, then pair a phone as usual. Results come from the game server.
You can retry, share a spoiler-free result, or open every game directly via **Sportle
Unlimited** at `/unlimited`. Pickleball is also at `/pickleball`.

Signed-out progress stays in the browser. Signed-in attempts also save to
`DATA_DIR/daily.json`. The stats view combines browser and account progress.

## Pulse

Select **Pulse** in Unlimited or open `/pulse`. Start with **First Light**, **Beginner** and **Practice Studio**. Choose Ring as the focus and press **Create game**. The host can play immediately using **Mouse or keyboard**, then **Start performance**. Move through each target as its outer halo closes. Retry the phrase to practice, then choose Quick Play for a full song.

### Connect a phone

1. Run the same Node service behind HTTPS using the deployment instructions above. Set `PUBLIC_ORIGIN` to the public HTTPS origin when the host cannot detect it. For temporary testing use `npm run tunnel`. A localhost URL will not produce a pairing QR.
2. Scan the display QR or enter the room code at `/pulse/phone`. Choose a nickname. For two hands, pair two phones to one player, one left and one right. Keep both screens awake.
3. Tap **Enable motion controls**. Aim comfortably at center and tap **Center here**. Move gently to each edge of your range, tap **Save range**, point at center again and press **Ready**. Use **Seated** for smaller motions, or choose touch and drag on the phone pad. Recenter between phrases as needed.
4. For Bluetooth or TV delay, use **Mix & timing** on each display. Start the metronome, tap along at least four times and apply the suggested audio advance. Positive values start audio earlier. In the lobby, tap **Check rhythm** on each paired phone and cross the center alternately on four beats. Each phone learns its own timing bias. Repeat after changing your speaker setup.
5. Start from the host after everyone is ready. If a phone backgrounds, the song keeps playing. Missing input can cost notes. Return and tap **Reconnect** or reopen the same room in the same browser and repeat setup. The room credential restores the hand. A server restart ends live rooms.

### Play a set

| Session | What to do |
| --- | --- |
| Quick Play | Pick any of six original tracks and four difficulties. Preview a phrase before creating the room. |
| Career Tour | Earn at least 60% on each stop to open the next song and stage in the tour. |
| Endless Pulse | Continue through songs with increasing difficulty up to Expert. The host can end the set. |
| Practice Studio | Pick one four-bar phrase, a gesture and 55%, 75%, 90% or full speed. Retry without affecting records. |
| Local Versus | Two to four players share a screen. Each player has a separate play area. |
| Cooperative Harmony | Two to four players perform different parts. Streaks bring out instruments. Harmony chords require everyone on time. |
| Online Battles | Join from a second TV with the host's room code. Each household scans its own QR. Each display plays local audio against a shared start time. |

The first four sessions allow two phones for a single player. In multiplayer use one phone per person. A desktop player can use the mouse, arrows or the nine keys QWE / ASD / ZXC. Each key jumps to the corresponding location.

Sweep through a **Ring**, follow the arrow for **Burst**, or repeat the ghost cue on **Echo**. Trace **Flow** and **Orbit** paths. Keep the cursor inside a moving **Sustain** to add a musical layer. Cross together on **Harmony**, stay still during **Silence** and vary your movement in time during **Freestyle**. Normal grades use 45, 90 and 145 ms windows for Perfect, Great and Good. Beginner adds 40% tolerance. Advanced and Expert reduce the windows by 10% and 20%. Long gestures use coverage and movement quality. Every ten consecutive hits increases the multiplier up to 4×. Finishing a full chart without a miss adds 500 points.

Outside practice, 50% accuracy earns a star. At one, three and five stars, Solar, Bloom and Comet sets change the palette, particles, stream character and badge. In two-hand play, mint and violet always identify the hands. Guest progress stays in the browser. Sign in before creating a solo room on the TV or before pairing a multiplayer phone to save progress under that Sportle account. The signed-in TV owns solo progress. The share button downloads a PNG locally.

### Timing and implementation

The original six arrangements range from 90 to 170 BPM. They use synthesized voices and generated percussion. Each track uses a fixed tempo. The chart generator and Web Audio scheduler share a beat timeline with offset and tempo-change support. Each display and phone samples the server clock independently. The display schedules audio ahead on the AudioContext clock. The server scores swept crossings using timestamped input and bounded per-hand history. It discards duplicate sequences, samples older than 350 ms and samples over 100 ms into the future. Gaps over 110 ms cannot create an artificial crossing. Phone pose estimates use orientation relative to neutral and rotation rate for visual intensity. They do not measure physical hand position.

- Run `npm run check` for the strict TypeScript check, build and unit tests.
- Run `npm run test:pulse` for the Chromium practice flow. Set `PULSE_SHOTS=1` to write captures under `pulse-shots/`. Run `npm run test:browser` for the entire hub.
- Run `PORT=3000 node scripts/pulse-latency.mjs` with a dev server on that port to exercise two displays, two controller credentials, 30 loopback samples and reconnection.
- See [device checks](docs/DEVICE_TESTS.md) and [verification notes](docs/STATUS.md). The screens and automated tests use synthetic input.

## Sportle Air Hockey

Choose **Air Hockey** after Slice in Unlimited, or visit `/hockey`. Start with Warm-up lab and return the feeder’s pucks toward the gold marker. For TV-only play choose **+ Mouse player**, move the mouse on your half or use WASD or the arrow keys. The camera button cycles **First person** (default: from behind your own goal, your gloved hand on the mallet and the opponent across the table; your eyes follow the puck; two teams on one TV split the screen), Broadcast and Top down.

1. Choose a table and mode and press **Create game**. For phone play, run the existing server with a trusted HTTPS public origin. Scan the TV code or enter the room code at `/hockey/phone`.
2. **Move the phone** (default) works like a real mallet: hold the phone in your hand, top edge toward the TV, and slide it left, right, forward and back. Tilting it does nothing. Hold to centre sets your home spot; **Stroke size** (Short, Normal, Long) sets how far the mallet goes per hand movement. The mallet returns home after every goal. The phone estimates each stroke from its motion sensors (acceleration turned level using the phone's orientation, speed reset whenever the phone is still), so it is a short-range estimate, not a measured position; Re-centre if it drifts. Touch pad uses one finger. Aim slightly below the desired position. Lift to keep the last target. Tilt table uses a flat grip. Point uses the phone like a remote. Both motion modes ask for permission. Hold to centre, then try the ten-second practice pad or skip. Re-centre if needed. Holding the pointer steady for one second also recentres it. A compact, sharp wrist flick briefly advances the mallet when motion is enabled. Speeds are simulated table speeds.
3. Start after every required player shows **✓ PAIRED**. For local 1v1 scan one TV twice. For Online 1v1 use **Join another household’s TV** on the second display, enter the same code and use each household’s own QR. For four-human doubles pair partners on the same TV first. Co-op pairs two people against two bots. Bot styles favour defence, direct shots or banks. A dropped mallet pauses the match until it returns. Rejoin on the same phone in the same browser to reclaim a slot.
4. Choose first to 5, 7 or 11, or three minutes with sudden death for ties. Play one game or a best-of-three or five series. Ranked is a room-based duel with one game to seven and the possession limit enabled. Use two phones or one phone and a desktop mallet. Sign in before joining to keep a Hockey rating. Guest ratings last for the room. No public matchmaking queue is used.
5. Play again keeps the players. Change mode returns to setup. The host and first home controller can pause. Goal replays can be skipped. Reduce motion disables replays, shake and impact flashes.

The full puck must cross inside the slot. The player who conceded serves next. The optional seven-second rule awards the puck to the opponent for staying on one side too long. A rail trap or a slow centre puck triggers a new serve after three seconds. The simulation uses a simplified air cushion without spin or flipping. There are no palming, topping or referee calls. See [rules](docs/RULES.md#air-hockey) and the [physical checklist](docs/DEVICE_TESTS.md#air-hockey).

Run `node --test tests/hockey.test.ts`, `npm run check` and `npm run test:hockey`. The latter drives real browser pages using synthetic controls. Set `HOCKEY_SHOTS=1` for screenshots.

## Sportle River Rowing

Choose **River Rowing** after Air Hockey in Unlimited, or visit `/rowing`. Paddle a kayak or an open canoe down five original rivers, each with its own weather and time of day: Willow Bend (meadow), Foxglove Gorge (cliffs and drops), Cedar Falls Run (forest at sunset), Lantern Creek (night, lanterns and glow bugs) and Glacier Chute (snow and ice). A sixth water, Stroke Lab Lagoon, is a loop for drills.

1. Choose a mode (Practice lab, Time trial, Race vs bots, Split-screen race, Online race or Co-op tandem), a river, a craft, a bot level (Rookie, Club, Pro), the hour and the weather, then **Create**. Phones need the server at a trusted HTTPS public origin. Scan the TV code or enter the room code at `/rowing/phone`. For TV-only play press **+ Keyboard paddler**: A/← and D/→ stroke left and right (Shift for a full stroke), Z/C back-paddle, hold Q/E to steer.
2. **Paddle** (default): hold the phone sideways in both hands, screen up, like the middle of a paddle. Hold level, then make one stroke on the left and one on the right so the phone learns which end is which. A stroke is a dip of one end plus a sweep around the vertical, read from the orientation and gyroscope only; the phone never integrates acceleration and does not know where it is in the room. Stroke strength comes from how fast you sweep. The same sweep the other way is a back-paddle. The calibration is saved on that phone. **Touch** is the fallback: swipe down on the left or right pad to stroke, up to back-paddle, hold still on a pad to steer.
3. Strokes on one side push the boat forward and turn it the other way, like a real paddle. Alternate for a straight line; a steady rhythm keeps speed. Pass every numbered gate (a missed gate adds 3 seconds), avoid buoys and rocks, and keep paddling over drops for a clean landing. Co-op tandem puts two phones in one canoe.
4. The camera button cycles Chase, First person (your own arms and paddle) and Drone. Two to four local paddlers split the screen. Time trial shows your best run as a ghost (saved in that browser). A phone that leaves the race is paddled by the autopilot until it returns. The host can pause, resume and end the race; results list everybody by finish time or distance, and **Race again** can move to the next river.

Bots and the autopilot use the same stroke model as players. Speeds and the river current are simplified arcade values, not measured real-world paddling.

Run `node --test tests/rowing.test.ts`, `npm run check` and `npm run test:rowing`. The browser check drives real pages with synthetic sensors (scripts/rowing-phone.mjs, tests only). `node scripts/dev/rowing-shots.mjs [folder]` takes screenshots; `node scripts/dev/rowing-frames.mjs` measures frame times on the local GPU.

## SUNBOUND — The Shattered Dominion

Choose **Sunbound** after River Rowing in Unlimited, or visit `/sunbound`. A first-person science-fantasy samurai adventure for one to four players: the display is your eyes, your phone is the katana Mourning Star. The world, story, creatures and sound are original and made in code.

**What is built.** Two campaigns, seven short lessons and a training ground. **Original** has nineteen missions on five worlds with four endings. **Reenacted** tells the same war with six more: a hundred-ship assault on the planet Orris in three parts before the fall, and three after the throne. Start asks which; each keeps its own save, war map and choices, and neither needs the other.

- **Learn the blade**: cuts, guard, parry, dodge and gathered light, about three minutes. Enter skips a lesson.
- **From the Ashes**: the crash, the wreck, a search party, the temple, the duel with Harrow Veil, the Sahrakai.
- **The Moving Horizon**: a timed run on the Drift Sled.
- **A Blade Without a Master**: three oath stones and a three-phase duel.
- **The Governor's Shadow**: a tollhouse by night. Go in quietly, or don't.
- **The Field of Mirrors**: a tower that burns whatever it sees. Put out its lookouts from a ridge, cross from shade to shade, turn its own mirrors on it, then break the eye.
- **The Back of a God**: call, board and ride the Sahrakai.
- **The Three Banners**: ride it through the Throne's wall, take three banners beside allies, face Marshal Orune.
- **Into the Black Storm**: move from shelter to shelter between gusts, cut three masts, then the storm's heart.
- **Beneath the Sleeping City**: dark cisterns, noisy valves, a captain with a key.
- **The Iron Caravan**: walk a water hauler down a road full of barricades. It rolls only while you are beside it.
- **The Siege of Veyra**: Karn Obol's gate, its yard, and Governor Vashkar.
- **The First Fleet**: board the flagship in the air and stop her three engines before she reaches the city.
- **The Furnace King** (Korvath): under the great hammers, then a king who must be quenched with steam before he can be hurt.
- **A Kingdom Beneath Water** (Nahara): a city the tide covers and uncovers. Ring its bells; mind your breath.
- **The Garden of Forgotten Names** (Ishara): follow a lantern, cut five names in the right order, meet yourself.
- **A Thousand Blades** (Korvath): five bouts, one in a ring of closing fire, the last against your teacher.
- **The Broken Moon**: light jumps from shard to shard, three relays, a beacon to hold.
- **The Golden Descent** and **The Last Sovereign** (Aurelion): dive on the palace, cut its seals, end the war, say what comes after.

Only in Reenacted:

- **A Hundred Going In**: you begin at the forward gun of ship Seven, one of a hundred, with a piece of the last ship coming at the glass. Clear the way, ride the storm down, silence the harbour guns.
- **The Black Shore**: a thousand soldiers on each side. Break the shield line at the customs wall, take the fleet yard and the cliff battery in either order, hold the railway. Then a tower stands up out of the sea wall. **Stormspire** has two eyes, one for the ground and one for the ships. Reach the blue arch between its volleys, break two clamps off a sun bomb, push it thirty metres on a sled under the tower, alone or two at the bar, lock it in, run for the blast doors and press the trigger. All the while it fights the fleet over your head: a beam that cuts siege ships in two, burning suns, rockets and flak. The ships left answer with broadsides, and the city's gun keeps come down.
- **Take the Sky Throne**: board the flying capital, cross its bridge, face Marshal Valech in a flooded square, and hear six cities answer. Then find out whose voice asked you to come.
- **The Tomorrow Market**, **A Voice With No Lungs**, **The Occupation**: a market that sells water it hasn't got, seven ships obeying a dead voice, and Orris a year later, when somebody finally asks it what it wants.

Missions open in order on the **war map**, which also shows who holds each region and is where skills and blades are chosen; **Open every built mission** skips the order. The Field of Mirrors is optional. Decisions are made with the blade: cut left or right to pick, the same way again to swear. They change who fights beside you later, what people say to you, and what you see at the end.

**Where to go next.** A small crystal marks the next step, with one line of words. In Settings choose **Guided** (always there), **Subtle** (short reminders, clues before answers) or **Off**; *Show route* on the keyboard or the phone calls it at any time. Each mission opens with three short pictures of the place; a cut or a step skips them.

**What is not built.** The Skyrake (the flying craft), the Solar Wraith, open travel on the other four worlds (each is one or two missions' worth of place), resources, recruiting and trials. They are designed in [docs/prompts/SUNBOUND.md](docs/prompts/SUNBOUND.md), which also lists milestones.

### Set up and play

1. Keyboard and mouse need nothing else: `npm ci`, `npm run dev`, open `http://localhost:3000/sunbound`, press **Start campaign** and pick one. It needs WebGL 2.
2. A phone shares its motion only with a trusted HTTPS page. Use `npm run tunnel` for a temporary address or follow [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Open that address on the display, not localhost.
3. **Connect controller** shows a QR code, a six-character room code and the address to type. The phone and display can be on different networks.
4. On the phone: read the safety notice, tap **Allow motion** (iPhone asks once per page; on Android allow Motion sensors for the site), hold the phone upright like a hilt with the screen toward you and its top tipped toward the display, match the blade on screen, tap **Hold still, then tap**, then make three test cuts.
5. Progress is kept in the display's browser: checkpoints, finished missions, best times. **Continue campaign** also works after a refresh or a server restart. Clearing site data clears it.

### Play with friends

Up to four players share one world. Each needs their own computer or TV; each may add their own phone.

1. One player presses **Play with friends**, then **Get a code for your friends**, and shares the six characters or **Copy invite link**.
2. The others open the same address, press **Play with friends**, type the code and press **Join**. The invite link fills it in.
3. To add a phone, each player presses **Connect your katana** on their own screen and scans the code there. To type it instead, the host's phone uses the six characters and a friend's adds their number (`ABC123-2`).
4. The host chooses missions, makes the story's choices, pauses the world and can remove a friend or close the party to new ones. If the host's screen closes, the world waits. If a friend's does, the others go on.

A player who falls kneels: stand beside them and press **Act** (E) to lift them, or they rise when the fighting stops. The attempt ends only when everyone is down. Enemies are tougher and more of them attack at once as the party grows. Blades never hurt friends. Everyone keeps the missions they finish, in their own browser. There is no voice or text chat and no matching with strangers.

**Its own address.** Set `SUNBOUND_ORIGIN` to a second HTTPS address that reaches the same server and SUNBOUND opens there by itself; see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#a-second-address-for-sunbound).

### Guns and gear

The sword is still the answer up close. These are for everything further away, and each is kept once the mission that gives it is finished. The training ground has all of them, and discs to shoot at.

| | From | What it does |
| --- | --- | --- |
| **Sandglass** | From the Ashes | Six quick shots of glass, loud. Refills from the ground: faster standing on sand than on stone |
| **Long Noon** | The Moving Horizon | Three stored noons. One goes through a line of men, almost silently. Only sunlight refills it |
| **Sinkstone** | A Blade Without a Master | Thrown. Sand runs like water and holds whoever stands there; on stone it staggers them |
| **Mirage** | The Governor's Shadow | Thrown. A double made of heat that enemies go for instead of you |
| **Flask** | From the Ashes | Three sips. Each heals; a blow spills it |

Shields and mirrors stop glass. Skilled fighters turn shots aside until they are opened, and nothing but steel is welcome in the Thalari ring. A cut always brings the sword back, whatever is in the hand.

### Controls

| | Phone | Keyboard and mouse |
| --- | --- | --- |
| Cut | A compact wrist cut in any of eight directions, or **Cut**, which finds the line that is open | **Click.** Flick the mouse as you click to choose the line, or use J L I K (U O N , for diagonals) |
| Thrust | A short push along the blade | C or middle click |
| Guard, parry | Hold the blade level across the body or upright, or hold **Guard**; just before a blow it parries | Hold right click or Z |
| Gather light | Hold the blade steady | Hold the click, let go to strike; or hold V |
| Take a gun | **Weapon** | 2 or 3, or the wheel; 1 for the sword |
| Aim and fire | Point with the phone; **Aim** finds the nearest target, **Fire** | Right click, click |
| Sword back in hand | A real cut; a gentle wave is ignored | A cutting key, C or 1 |
| Throw | Hold **Throw** to see where, let go; the gear's name changes it | Hold G, let go; 4 changes it |
| Drink, refill | **Drink**, **Refill** | H, R |
| Move, look | Stick, look pad; or **Walk**, which goes to the next step by itself | W A S D, mouse or arrow keys |
| Dodge, sprint, act | Buttons; the stick picks the side | Space with a direction (standing still it jumps), Shift, E |
| Lock on, discipline | **Lock on**, **Focus** | Q, T; 5 changes it (Fractured Sight, Sunstep, Resonance) |
| Where to go next | **Show me** turns you toward it | The marker on the screen |
| Fill the screen, frame times | **Fill this phone’s screen** on the pause page, where the phone can | F, F3 |
| Answer a question | Cut left or right, then the same way again, or tap the answer | ← or →, then Enter |
| Steer the creature or sled | Lean the blade | A and D, W and S |
| Recentre, sheathe, map, pause | **Recentre**, **More** then **Sheathe**, –, **Pause** | R with the sword out, X, M or Tab, Esc |
| Poses, camera, photo mode | **More**, then **Poses** | Hold B, Y, P |

**The blade needs a moment.** After a cut it takes about 0.6 seconds to be ready again; each cut is worth the wait. A ring beside the aiming mark closes and glints when it is ready, and the phone's Cut button dims until then. Clicking faster gains nothing. A parry, a clash of blades or a perfect dodge makes it ready at once.

**Doors** have a button beside them with a lamp over it: walk up and press **E**, click, or tap **Act** on the phone. One player opens a door for everybody.

**What a wind-up tells you.** Every attack shows its answer before it lands, in a colour and a shape of its own, so nothing depends on colour alone: guard it, parry it, step to a side, or get back from it. A dodge at the last moment slows the world and opens the attacker. Sheathe with someone in front of you, wait, and the next cut is a quick draw.

**Pictures.** Photo mode (P) frees the camera; **Replay** on the pause page plays the last twenty seconds from any side at any speed and saves a wide or tall clip without sound. Both are saved by your browser as downloads. Nothing is uploaded.

**Every key can be changed**: Settings, *Keyboard and mouse*, **Change keys**. Two keys, mouse buttons or wheel turns for each action, named as they are printed on your keyboard. The same place has mouse speed, aiming speed, inverted look, sprint and guard by one press instead of holding, the older way of drawing each cut by dragging, mouse input without the system's acceleration, and tips on or off. The whole game can be played without a mouse.

The phone shows a button only once you own what it is for.

**Help from the game** (the phone's pause page, on by default) makes one hand enough in every stage: the view turns to the nearest enemy, a cut that is nearly along the open line counts as along it, and the sled and the creature lean a little toward the way through. It never guards, dodges, cuts or fires for you, and your thumb on the look pad always wins.

**Play style** (Settings, or the phone's pause page): *Full motion adventure* gives the thumbs movement and looking; *Cinematic combat* walks and faces the enemy for you, so one hand is enough. It never attacks or guards for you. Moving the katana never turns the camera. Without motion the phone still works: it shows cut and guard buttons.

The phone's pause page has blade sensitivity, smoothing, dead zone, the speed needed for a cut and a thrust, look speed, sword hand, vibration and sounds. The display has difficulty (Story, Warrior, Master), screen shake and flashes down to none, a view that widens in crowded fights (or doesn't), your own eyes or a camera behind the shoulder, field of view, mouse speed, reduced camera motion, how film-like dodges and cuts are, easing of the view, a steadier picture on the sled and the creature, subtitles, sound levels and a hidden HUD. While a phone is linked, its sensitivity, smoothing, cut speed and vibration can be set from either screen. **Restore defaults** puts every setting back but keeps your keys and campaign.

**Fullscreen.** F, or the button in the main menu, the friends and pairing pages, Settings and Pause. Going in or out never pauses, restarts or unlinks anything. By default the game also goes fullscreen when you press Play or Resume (Settings, *Screen*). Esc leaves, as browsers insist. A browser that can't do it gets the game filling its window instead.

**Graphics.** Five looks, Performance, Low, Medium, High and Ultra, with fifteen parts that can be set one by one. **Auto Optimize** is on by default: when frames run long for a while it gives up a little detail, step by step, and takes it back when there is room. **Performance Mode** is for a computer that struggles. No look changes an enemy, a rule or a wall. Frames can be limited to 30, 60, 90, 120 or 144 a second, rounded to an even beat of your screen. Smooth edges are one kind only (FXAA), on or off. **Immersive** hides everything but warnings, health in danger, and what you can do where you stand.

**F3** shows the frame rate, its average and slowest 1%, the page's and the graphics card's time, triangles, particles, resolution, the trip to the server and the katana's. Every figure is measured; what a browser won't tell is said to be unknown.

**Link status.** While a phone is paired, a small light at the top right of the display says the katana is linked. For a few seconds after linking, and whenever something is wrong, it adds the round trip in milliseconds and the motion readings a second. The phone shows the same. Over 140 ms it says the link is slow. The figure is network time only, not the full delay from hand to screen.

### How it reads the phone

Orientation becomes a quaternion, and the blade is the phone's long axis. A cut is read from the speed of the blade's **tip** and the angle it covers, so rolling the wrist, small shakes and an ordinary wind-up do not attack. Harder cuts hit harder within limits; repeating one line does less. Acceleration is used only for a thrust and a small hand offset that springs back. The phone does not know where it is in the room and the game does not claim it does. The server checks every packet and decides every hit at 120 Hz.

### Trouble

- **No QR code:** the server has no public HTTPS address (step 2).
- **Motion was refused on iPhone:** close the tab and open the page again. **On Android:** site settings, Motion sensors, Allow.
- **The blade points the wrong way:** hold the neutral pose and press **Recentre**, or **Match the blade again** on the phone's pause page.
- **The mouse is loose:** click the picture to give it to the game, Esc to take it back. If your browser won't hand it over, the game plays with the cursor and keys.
- **The katana slipped away:** the phone slept or lost its connection. The game waits. Wake the phone, or press Resume and use the keyboard.
- **Slow:** Settings, *Graphics*: leave **Auto Optimize** on and turn on **Performance Mode**. F3 shows whether the page, the graphics card or the line is slow. Check that the browser uses hardware acceleration.
- **iPhone does not vibrate:** Safari has no vibration; the screen flashes and clicks instead.

### Tests

`node --test tests/sunbound*.test.ts`, then `npm run test:sunbound` (real pages, synthetic sensors from scripts/sunbound-phone.mjs, tests only). `npm run test:sunbound:reenacted` plays the second campaign's first mission, and then Stormspire to High Orris, at real pace with a keyboard alone, about three and a half minutes; `node scripts/dev/sunbound-reenacted.mjs <folder> [names] [quality]` pictures its scenes. `node scripts/dev/sunbound-frames.mjs` measures frame times on the local GPU and compares the drawn terrain with the server's; `node scripts/dev/sunbound-shots.mjs <folder> [names]` takes screenshots; `node scripts/dev/sunbound-openings.mjs <folder> [missions]` pictures how each mission opens and `node scripts/dev/sunbound-moments.mjs <folder> [names]` the endings and the scenes that change with earlier answers; `node scripts/dev/sunbound-party.mjs shots <folder> [names]` and `… frames` do both with four players; `node scripts/dev/sunbound-phone-shots.mjs <folder>` pictures the phone page at ten sizes and fails if a button is off the screen, too small or too narrow for its words. `node scripts/dev/sunbound-bench.mjs cpu|gpu|play|hitch|switch|smooth|net|phone|memory [checkout] [delay ms]` measures one thing at a time, on this checkout or an older one ([results](docs/SUNBOUND_PERFORMANCE.md)); `node scripts/dev/sunbound-late.mjs [0|1|2]` visits every stage of a third of the missions and lists models that weren't ready. **No physical phone has been tried yet:** see [the checklist](docs/DEVICE_TESTS.md#sunbound).

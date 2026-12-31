# Physical-device acceptance checklist

**Not run on physical phones in the initial session.** Chromium tests injected synthetic sensor events. They cannot validate Safari permission prompts, gyroscope direction, device noise, comfort, background lifecycle, or real wireless latency.

Record for every run: phone model, OS/browser version, screen orientation, dominant hand, network (same Wi-Fi / separate cellular), public server origin, approximate RTT, pass/fail and notes.

Run on **iPhone Safari** and **Android Chrome**, with both left/right hand selections and portrait/landscape calibration.

## Connect and calibrate

- [ ] Desktop shows a public HTTPS QR and six-character room code.
- [ ] Camera scan opens the controller; manual room-code entry works.
- [ ] Nickname and team slot appear on the correct display.
- [ ] Enable motion is an explicit gesture. Safari grants the required motion/orientation permissions; Android receives actual samples.
- [ ] Permission denial gives a useful explanation; no false claim of live sensors.
- [ ] Unsupported sensor device stays unready and shows the sensor message.
- [ ] Neutral calibration gives a stable paddle; holding still for 30 seconds creates zero shots.
- [ ] Gentle then moderately quicker compact swings complete onboarding without full-force motion.
- [ ] Sensitivity works at comfortable range; a too-strong first calibration swing can be retried.
- [ ] Pitch/roll/yaw visibly track the paddle. Left hand does not invert intended aim incorrectly.
- [ ] Rotating the screen requires recalibration and does not silently swap shot axes.

## Initial success criterion

- [ ] Scan → join → enable → calibrate → visible paddle follows angle.
- [ ] Start Motion lab, let the ball bounce, and hit it inside the reach window.
- [ ] Gentle and stronger compact swings produce visibly different trajectories/speeds.
- [ ] Open-face upward motion lobs; upward brushing rolls; downward low-ball motion never smashes.
- [ ] Early/late/out-of-reach swings miss; one swing cannot double-hit.
- [ ] Sensor/test display values reflect actual samples and readable estimated intent.

## Game and multiplayer

- [ ] Solo bot sustains beginner rallies and can miss. Medium/hard stay within movement limits.
- [ ] Serve and return must bounce; side-out scoring is correct; 11 requires a two-point margin.
- [ ] All required human slots must ready before singles / co-op / doubles start.
- [ ] Two phones on one display work. Four-phone doubles has predictable coverage and clear teams.
- [ ] A second household display sees the same rally and score over a different network.
- [ ] The second display shows its own QR; with **Team 2** selected there, its phones join team 2.
- [ ] Host **→ Team** buttons move players; Start stays disabled while teams are uneven.
- [ ] A far-team (team 2) player tilting the paddle right sends the ball to their own right.
- [ ] Well-timed compact swings show `sweet spot`; early/late swings show `off-centre` and stray more.
- [ ] On one screen, WASD moves player 1 and arrow keys move player 2 while both phones swing; a remote display's keys move only its own phones' players.
- [ ] Phone thumb pad: thumb up runs toward the net for both Blue and Red players; holding the pad while swinging is comfortable.
- [ ] First-person and third-person views are comfortable (no motion sickness) on a TV and a laptop.
- [ ] Music is pleasant and balanced against hit sounds; Music toggle is remembered.
- [ ] Play again starts a rematch with the same phones; Change mode returns to the menu.
- [ ] Swinging left→right shows “→” on the phone and sends the ball to the player's right; right→left goes left. If reversed, Swap left / right fixes it. Record which grip (screen facing net / facing you).
- [ ] Shots are announced as Forehand/Backhand correctly for right- and left-handed players.
- [ ] Auto positioning: the character waits beside and slightly behind the ball's path, not on top of it.
- [ ] A mistimed shot sometimes pops up; the display shows POP-UP and a target ring; the receiving phone alerts (Android also vibrates); a downward swing smashes it.
- [ ] A soft dink lands in the opponent's kitchen; the opponent's character steps in to play it after the bounce.
- [ ] Invalid/stale inputs cannot move the score or impersonate another player's slot.

## Lifecycle and performance

- [ ] Screen lock, app switch, permission loss, and network disconnect pause the match.
- [ ] Reconnect restores the original slot. Recalibration and readiness precede host resume.
- [ ] Returning from background does not fire a stored swing.
- [ ] Refresh the host and controller tabs; sessions recover or show a clear expiry error.
- [ ] Ten-minute pairing expiry and refresh behave as described.
- [ ] Measure Wi-Fi/cellular RTT and perceived swing-to-contact delay. Record jitter, not only averages.
- [ ] Run 20 minutes with two and four controllers: check dropped packets, heating, battery, memory, and screen wake lock.
- [ ] Small screens remain usable without overlapping buttons; buttons and sensor status are accessible.

Do not mark an unchecked item complete based on unit tests. Add dated device results here after actual testing.


## Four-step phone setup (added 2026-11-19, not yet tried on a real phone)

1. Scan the QR, join, tap **ALLOW MOTION** and Allow. The header should read PADDLE · P1 · ● LIVE · <ms>.
2. Step 02: hold the phone flat like a TV remote, top edge at the screen; press and hold **HOLD TO SET**. The bar should fill in about a second (it restarts if the phone is tilted or moving).
3. Step 03: three forehands with the screen facing the TV. The SWING SPEED gauge should move live and each swing should fill one dash. REDO LAST removes one.
4. Step 04: turn the phone over (back toward the TV), three backhands, FINISH. The phone should switch to the in-game card.
5. In play: open-face high-to-low swings should come out as slices/chops, low-to-high closed-face swings as rolls/topspin, gentle swings near the kitchen as dinks. The display's paddle should tilt with the phone, and the timing callout should name the shot.
6. Reload the controller page mid-match: it should show WELCOME BACK; Allow motion + HOLD TO SET should put you back in, and the match should resume by itself.
7. Turn off Wi-Fi for a few seconds: only the header status should change (RECONNECTING); the screen should stay usable.
8. Left hand: the diagrams and instructions should be mirrored.

## Sportle Bowling phone checks (added 2026-11-22, not yet tried on a real phone)

Use `npm run tunnel`, pick **Bowling** on the TV, then Multiplayer and a lane.

1. Two or more phones scan the **same** QR; each lands on `/bowling/phone`, enters a name/hand/outfit/ball colour, and the page reloads once into setup (no text fields left).
2. Step 01: hold the phone upright in your bowling hand, screen to the TV. Tap (allow motion), then press and hold: the bar should fill in about a second.
3. Step 02: two practice bowls. Each should fill one dash and show the peak rad/s. Note the typical values for a gentle, normal and hard bowl: ____ / ____ / ____ rad/s. Check that walking around or waving the phone gently never counts.
4. The TV lists everyone in join order; drag (or ▲) to reorder; Start.
5. Only the bowler who is up should see **YOUR TURN** (orange card, a buzz). The others show Up next / Nth in line. A swing from a phone that isn't up must not bowl (it shows "Not your turn yet").
6. Bowl with the phone upright: the curve indicator should read STRAIGHT and the ball should go straight. Tilt the top edge left by ~20–40° before releasing: SLIGHT/BIG HOOK and the ball hooks left late on the lane. Repeat to the right, and with a left-handed player.
7. Gentle vs hard bowls: the km/h readout should clearly differ (it is game speed, not your real arm speed). Swing across your body: the ball should start across the lane.
8. Drag the strip to stand left/right; the bowler and the ball's starting point should move.
9. Lock one phone during its turn: the TV says "Waiting for <name>'s phone…"; after 30 s the host gets **Skip turn** / **Let a bot bowl**. Unlock: the turn resumes. Reload a phone: it rejoins the same seat and score after aim (tap, hold).
10. Play a full 10-frame game with two phones: check the scoresheet (strikes/spares/10th frame) and the winner card.
11. **Hold to bowl:** on your turn, press and hold the orange button, swing back, let go swinging forward. Bowl 10 normal straight balls from the centre: how many reach the pins without a gutter? ____ / 10. Do the ball's speed and line feel the same ball to ball? Does the dotted predicted path match where the ball goes (the solid line after)? Does the thumb slip off the button during a hard swing (pointer cancel)?
12. Record: does underhand bowling feel right with the phone screen-forward? Is the hook amount controllable? Any accidental releases during the backswing?

## Sportle Kart phone checks (added 2026-11-24, not yet tried on a real phone)

Use `npm run tunnel`, pick **Kart** on the TV, then Multiplayer and a track. Do each check on **iPhone Safari** and **Android Chrome**.

1. Two or more phones scan the **same** QR; each lands on `/kart/phone`, enters a name/outfit/kart/paint, and reloads once into setup.
2. **Landscape:** after the tap in step 01, does the page lock to landscape (Android Chrome goes full screen)? On iPhone, does the "Turn your phone sideways" card show in portrait and go away in landscape?
3. **Both grips:** do the setup and a lap with the phone's left edge up, then again with the right edge up. Left must steer left in both. Record any grip where it is mirrored: ____.
4. Step 02 (centre): hold level like a wheel; the bar fills in about a second. Step 03: full left and hold, full right and hold. Note the range it saved (`localStorage["sportle-kart"]`): left ____° right ____°.
5. **Steering feel:** drive a few laps of Court Circuit. Is the dead zone right (straight when holding still, no drift on the straights)? Are small corrections fine enough? Is full lock reachable without straining the wrists? Try Gentle / Normal / Sharp and note the favourite: ____.
6. **Buttons:** are DRIFT and ITEM reachable with the thumbs while holding the phone like a wheel? Any accidental presses? Does the hop/drift feel responsive? Do Android presses buzz, and do iPhone presses flash?
7. **Drift:** hold DRIFT around the long right-hander after the start: the sparks should go blue → orange → pink; letting go gives a boost. Is the arc controllable (counter-steer widens it)?
8. **Items:** tap ITEM to throw forward; hold, tilt the phone toward you, let go to throw back. Does a normal grip ever throw backwards by accident?
9. **Gestures:** flick the phone up sharply off the Court Circuit net jumps (NICE TRICK!). Shake to break free of a Net Toss. Check that hard steering never triggers either.
10. **Tilt to drive** (menu): top edge away = gas, toward you = brake/reverse. Is the neutral zone comfortable?
11. **Drop and rejoin:** lock one phone mid-race: the TV says "Waiting for <name>'s phone…", the kart stops; after 30 s a bot drives it. Unlock/reload: the same kart comes back to the phone.
12. **Delay:** film the phone and the TV together at 120/240 fps and count frames from a quick tilt to the kart turning on the TV, over home Wi-Fi and over the tunnel. Wi-Fi: ____ ms. Tunnel: ____ ms. Does steering feel late?
13. Split screen with 2, 3 and 4 phones on one TV: does each quarter follow its own kart, and are the place/lap/item readable from the couch?

## Sportle Boxing phone checks (added 2026-11-27, not yet tried on a real phone)

Use `npm run tunnel`, pick **Boxing** on the TV, then 2 players (or Solo) and a ring. Do each check on **iPhone Safari** and **Android Chrome**, holding the phone in your fist like a glove, screen toward your thumb.

1. The phone scans the QR, lands on `/boxing/phone`, enters a name/outfit/gloves and reloads once into setup. Step 01 asks for motion (iPhone shows the permission prompt).
2. Step 02: pick your hand. Step 03: hold the phone upright in front of your face; the ring fills in about a second (if it doesn't, note what the hint says: "turn the screen to the side", "hold it upright", "keep still").
3. Step 04: two jabs, two hooks, two uppercuts. Note the power shown for each: jabs ____ ____ hooks ____ ____ uppercuts ____ ____. Then "✓ Saved on this phone".
4. **Reading:** throw 10 jabs, 10 hooks and 10 uppercuts (Training → Punching bag shows each). How many read as the right type? Jabs __/10 hooks __/10 uppercuts __/10. Does a gentle punch read clearly weaker than a hard one?
5. **No ghost punches:** walk across the room holding the phone, then shake it gently: nothing should be thrown. Fast small waggles: what power do they read? ____
6. **SWITCH:** hold SWITCH with your thumb and punch: the TV shows the other hand punching.
7. **Guard:** phone upright, still: GUARD lights on the phone and the fighter's gloves go up within ~0.2 s. Does a normal fighting stance (top tipped toward the TV) stay out of guard?
8. **Dodges:** tip left, tip right, tip forward and down: SLIP LEFT / SLIP RIGHT / DUCK on the phone and the fighter moves. Any slips while punching? ____
9. **Two phones:** on phone 1 tap **Add a second phone**; phone 2 scans it and joins the same fighter as the other glove (the TV lists L + R gloves). SWITCH disappears; the guard needs both phones up.
10. **Knockdown:** get knocked down (a short test match: `/boxing?hp=30`) and shake the phone: the meter fills and the fighter gets up before 10.
11. **Haptics:** Android buzzes when your punch lands or is blocked and when you're hit; iPhone flashes the screen.
12. **Drop and rejoin:** lock a phone mid-fight: the TV pauses ("Waiting for <name>'s phone…") and resumes when it's unlocked. Reload the phone: it rejoins the same glove by itself.
13. **Delay:** film the phone and the TV together at 120/240 fps and count frames from the start of a jab to the hit on the TV, over home Wi-Fi and over the tunnel. Wi-Fi: ____ ms. Tunnel: ____ ms. The TV's Room panel also shows the measured phone → server part ("Phone → server punch delay"): ____ ms. Does it feel late?
14. Split screen on one TV from the couch: are the health bars, clock, callouts and the count readable?

## Sportle Golf phone checks (added 2026-11-30, not yet tried on a real phone)

Use `npm run tunnel`, pick **Golf** on the TV, then Solo or Multiplayer and a course (the **Driving range** is best for checks 4–7). Do each check on **iPhone Safari** and **Android Chrome**, holding the phone in both hands like a club grip, screen facing you, top edge pointing down.

1. The phone scans the QR, lands on `/golf/phone`, enters a name/outfit/ball colour and reloads once into setup. Step 01 asks for motion (iPhone shows the permission prompt).
2. Step 02: pick your hand. Step 03: hold the button at address; the bar fills in about a second (if not, note the hint: "point the top down at the ball", "hold still").
3. Step 04: two practice swings. Note the speeds shown: ____ ____ rad/s. Then "✓ Saved on this phone".
4. **Power:** on the range with the Iron, take 5 half swings, 5 normal swings and 5 hard swings. Powers shown: half ____ normal ____ hard ____. Does a normal swing read near 100 %, and do harder swings reach the striped overswing zone?
5. **Repeatability:** 10 normal Iron swings: carry range ____–____ m. Is it consistent enough to feel fair?
6. **Path and face:** 5 swings deliberately across the ball (out-to-in), 5 from inside out, 5 with the phone turned open at impact, 5 turned closed. Does the phone say fade / draw / slice / hook for most of each? __/5 __/5 __/5 __/5. Repeat as a left-handed golfer.
7. **No ghost shots:** with SWING held, waggle the phone gently and walk a few steps: nothing should be hit. Without SWING held, a full swing hits nothing.
8. **Putting:** on the putting green, 10 putts of different sizes: does a bigger stroke roll clearly further? Can you hole a 3 m putt in a few tries? Is the stroke readable when it's very small (under 1 m)?
9. **Holding SWING while swinging:** is the button comfortable to keep pressed with a thumb through the whole swing? Does letting go early happen often? Does iOS show a callout/selection on long press?
10. **Turns:** with two phones, only the phone that is up shows YOUR SHOT, aim, clubs and SWING; the other shows who's up. Swinging the other phone hits nothing.
11. **Haptics:** Android buzzes on contact and when it's your turn; iPhone flashes the screen.
12. **Drop and rejoin:** lock the phone that is up: the TV shows "Waiting for <name>'s phone…" and the game resumes when it's unlocked. Reload the phone: it rejoins the same golfer, ball and scorecard.
13. **Delay:** film the phone and the TV together at 120/240 fps and count frames from the strike to the ball leaving on the TV. Wi-Fi: ____ ms. Tunnel: ____ ms.
14. From the couch: are the scorecard, the hole info, wind arrow, distance and the slope dots on the green readable?

## Sportle Home Run Derby phone checks (added 2026-12-02, not yet tried on a real phone)

Use `npm run tunnel`, pick **Home Run Derby** on the TV, then Solo Derby. Do each check on **iPhone Safari** and **Android Chrome**, holding the phone like a bat handle (top edge up, screen toward you), with space around you.

1. The phone scans the QR, lands on `/derby/phone`, enters a name and reloads once into setup. Step 01 asks for motion (iPhone shows the permission prompt).
2. Step 02: pick your hand. Step 03: hold still, then one comfortable swing; it finishes by itself. Speed shown: ____ rad/s. If it says "try again", note the reason.
3. **Timing:** 10 pitches swinging "on time" by feel: how many read Perfect/Slightly early/Slightly late? ____ /10. Does the swing feel registered at the moment of the swing, not after it?
4. **Direction:** 5 deliberately early swings and 5 deliberately late: does the ball go to the pull side and the opposite side? __/5 __/5. Repeat left-handed.
5. **Strength:** 5 gentle and 5 strong swings on time: are strong swings longer on average? Gentle ____ ft, strong ____ ft.
6. **No ghost swings:** hold the phone and shuffle the grip, take a slow backswing and stop, tap the screen, walk a few steps: nothing should swing.
7. **One swing per pitch:** swing twice quickly on one pitch: only the first counts.
8. **TAP TO SWING** works with motion off ("No motion? Use Tap to Swing only").
9. **Drop and rejoin:** lock the phone: the TV waits before the next pitch; Space/SWING on the TV keeps playing; unlock: the phone takes over again.
10. **Delay:** film the phone and the TV at 120/240 fps; frames from the swing to the contact flash on the TV. Wi-Fi: ____ ms. Tunnel: ____ ms. Is a perfect swing by feel judged Perfect?
11. Haptics: Android buzzes on a swing; iPhone flashes the screen.
12. From the couch: is the HUD (pitch, score, home runs, streak) and the result card readable? Does the windup give a fair read of when to swing?

## Sportle Sky Glide phone checks (added 2026-12-09, not yet tried on a real phone)

Use `npm run tunnel`, pick **Sky Glide** on the TV, then Multiplayer. Use at least two real phones, ideally one **iPhone Safari** and one **Android Chrome**.

1. Each phone scans the QR, picks a name, outfit and wing colour, and appears on the TV.
2. **Setup:** iPhone asks for motion permission after the tap. Hold level and tap: the centre is set after a moment of stillness. Bank full left, full right, tip forward, tip back: each step moves on by itself. "✓ Saved on this phone"; reload: Skip works.
3. **Both grips:** set up with the phone one way round, then the other. Does banking left always bank left, and tipping away always dive?
4. **Feel:** Gentle / Normal / Sharp, Invert pitch. Is the dead zone right (straight flight without trying)? Can you hold a gentle bank? Comfortable range measured in setup: left ____°, right ____°, forward ____°, back ____°.
5. **60 vs 120 Hz:** a high-refresh phone next to a 60 Hz one: do they feel the same?
6. **Buttons:** BOOST and BRAKE with thumbs while holding the phone like a yoke; Android buzzes, iPhone flashes. The menu button is reachable but not hit by accident.
7. **Optional gestures** (menu, off by default): flick up = barrel roll, shake = recover. Any false triggers while flying normally? ____
8. **Touch fallback:** deny motion permission: "Use touch controls" works with the thumb pad.
9. **Drop and rejoin:** lock a phone mid-race: the TV says autopilot is flying; unlock: the player is back in control of the same glider.
10. **Delay:** film the phone and the TV at 120/240 fps; frames from a quick bank to the glider banking on the TV. Wi-Fi: ____ ms. Tunnel: ____ ms. (Loopback with synthetic sensors on one machine only: about 105–110 ms from the tilt to the server's bank seen on the phone page; 108 ms again after the 2026-12-09 visuals work.)
11. From the couch: split screen for 2 and 4, the HUD (place, lap/checkpoint, streak, boosts), the loop-back arrow and the minimap. Does the chase camera ever go inside blocks? TV frame rate: ____ fps.
12. **Look and smoothness on the real TV** (added 2026-12-09; measured so far only headless and on one Mac GPU):
    - Open `/glide?stats=1` on the TV browser.
    - Frame rate and p95 frame time: open sky ____, in a cave ____, at a cave exit ____, 4-way split ____.
    - With Graphics on Auto, which level does it settle on? ____
    - Any hitch at the start, a respawn or a course change?
    - Any shimmer, cracks between blocks, or flicker on water or waterfalls?
13. **Caves:**
    - Does the screen get too dark or too bright going in?
    - Is the exit flare pleasant or blinding?
    - Is the camera ever inside rock, or too close in the squeeze?
    - Can every ring in the cave be flown with a real yoke?
14. **Sound** on TV speakers: the cave echo, the waterfall rush near a curtain, and the wind dropping in caves. Too loud or too quiet? ____
15. **Gliders across the network:** over Wi-Fi and the tunnel, do other flyers move smoothly (no stutter or snapping)? Jitter buffer shown on the stats line: ____ ms.

## Sportle Poker phone checks (added 2026-12-06, not yet tried on a real phone)

Use `npm run tunnel`, pick **Poker** on the TV, then Friends here (and later Online table). Use at least two real phones, ideally one **iPhone Safari** and one **Android Chrome**. Play chips only.

1. Each phone scans the QR (or types the room code at `/poker/phone`), enters a name and gets a seat on the TV.
2. **Hidden cards:** the cards show face down. Press and hold: both faces show; let go: hidden again. Does the phone stay hidden if it auto-locks or the browser goes to the background mid-peek?
3. Hand the phones around: can anyone see someone else's cards on the TV or another phone before showdown? (Expected: never.)
4. **Turn alert:** Android buzzes, iPhone flashes when it is your turn. The timer bar on the phone matches the TV.
5. **Actions:** Fold (asks to confirm when a check is free), Check, Call, Bet/Raise with the slider and Min / ½ pot / Pot / All-in, then confirm; All-in confirm. Greyed-out moves show a reason. Are the buttons big enough to hit without looking?
6. **Pre-actions:** tick check/fold or call any before your turn: it plays itself when the turn comes and is cleared at the next card.
7. **Drop and rejoin:** lock a phone during its turn: the TV shows it away; unlock or reload: same seat, same stack, same two cards.
8. **Online:** a phone in another household (cellular) joins with the room code and plays from the compact table view only. Is the board, pot and every seat readable? Action delay: ____ ms.
9. **Optional:** tilt-to-peek (tilt the phone toward you) and the motion gestures (double tap face down = check, flick = fold, push = all-in, each confirmed): any false triggers while holding the phone normally? ____
10. From the couch: are the seat panels, board, pots and the win banner readable on the TV?
11. **No phone (added 2026-12-31):** open `/poker` on a real tablet and in a phone's own browser, pick **Play on this computer** and play a few hands by touch, upright and sideways. Is every button reachable, does the raise slider follow the finger, and does holding the cards peek without the browser's own long-press menu? ____

## Sportle Bomber Missions phone checks (added 2026-12-10, not yet tried on a real phone)

Use `npm run tunnel`, pick **Bomber Missions** on the TV and open the hangar. Use up to three real phones (pilot, gunner, navigator), ideally one **iPhone Safari** and one **Android Chrome**.

1. Pilot: scan the QR, pick Pilot, enable motion, finish the yoke setup (centre, bank, tip). Does the plane bank and climb the way the phone does? Tilt → bank delay felt: ____
2. Pilot: THROTTLE +/−, BOMB BAY, DROP tap (one bomb) and hold (stick), BOMBSIGHT hold. Any missed taps? DROP → release felt: ____
3. Gunner: pick Gunner, hold the phone upright pointing at the TV, set centre. Does the turret follow? Is FIRE responsive? Is the phone scope readable?
4. Navigator: tap a target on the map; does the mark show in the bombsight on the TV?
5. Hits: Android vibrates on a hit; iPhone shows a red edge flash instead.
6. First Flight to the end: rings and practice targets; stars shown and Supply Line unlocked.
7. Carrier Strike: torpedo window and dive cue readable? Bouncing Bomb: skip-bomb window readable?
8. Drop a phone mid-mission (lock it): autopilot takes over; unlock and rejoin.
9. From the couch: HUD, objectives, radio lines and the bombsight readable on the TV? Film look on/off?

## Sportle Sky Aces phone checks (added 2026-12-10, not yet tried on a real phone)

Use `npm run tunnel`, pick **Sky Aces** on the TV, then Multiplayer. Use at least two real phones, ideally one **iPhone Safari** and one **Android Chrome**.

1. **Join and setup:** scan the QR, pick a name, jet and paint. The phone asks to turn sideways (landscape) until it is. Tap to allow motion (iPhone asks). Set the centre, bank left and right, tip forward and back. "✓ Saved on this phone" appears. Rejoin next match: the centre tap or **Skip** is enough.
2. **Stick feel:** banking the phone left banks and turns the jet left; tipping the top edge away dives and toward you climbs. Is Normal right for a couch? Try Gentle and Sharp. Any drift when held still? ____
3. **Buttons with thumbs:** check that FIRE GUNS (hold), MISSILE, SWITCH, AFTERBURNER (hold), AIR BRAKE (hold) and FLARES can be pressed without looking, while holding the phone as a stick. Do held buttons ever stick on (release outside the button, a second finger)? ____
4. **Lock and missile:** get behind a bot until LOCKED! (the MISSILE button glows), tap MISSILE: FOX TWO! and the missile flies on the TV.
5. **Missile warning:** when a bot fires at you, does the phone show MISSILE LEFT/RIGHT/BEHIND with a red frame? Do FLARES plus a hard turn give MISSILE DODGED!?
6. **Haptics:** Android buzzes on presses and hits. iPhone (no vibration in Safari) flashes a red edge when hit.
7. **Takedown:** being shot down shows the parachute, then spectating (Watch next, Cheer). In Duos, the partner re-launches if the other survives.
8. **Optional:** with "Flick = barrel roll" on, does a quick flick roll the jet, and are there any false rolls in normal flying? Auto-level on/off. ____
9. **Touch controls:** on a phone without motion (or menu → Use touch controls), does the thumb pad fly the jet?
10. **Drop and rejoin:** lock a phone mid-match: the TV says autopilot is flying; unlock: the player is back in control of the same jet.
11. **Delay:** film the phone and the TV at 120/240 fps.
    - Frames from a quick bank to the jet banking on the TV. Wi-Fi: ____ ms. Tunnel: ____ ms.
    - Frames from pressing FIRE to tracers on the TV: ____ ms.
    - Loopback with synthetic sensors on one machine only, timed in the phone page, for comparison: tilt → server bank 50 ms (this includes the jet's roll rate); FIRE press → first round in a snapshot 124 ms (on a loaded machine).
12. **Online Duel:** a second home's TV picks "Join another home's game" with the room code, and its phone joins from that TV's QR. Both TVs show their own pilot. Is it smooth over cellular? ____
13. **TV performance:** open `/jets?stats=1` on the TV browser in Battle Royale with 15 bots. Note fps, p95 and the Auto level, and whether split screen for 2 and 4 stays smooth. ____
14. From the couch: are the HUD (health, weapon, lock, storm timer, jets left), the kill feed and the minimap readable? Is the cockpit view comfortable?

## Fishing · repeat on iPhone Safari and Android Chrome

Record model, OS, browser, network and sample rate. These are pending physical checks.

- [ ] Open the HTTPS lobby and scan from both phones. Try manual room code, duplicate nicknames, a second TV, backgrounding mid-fight and rejoining the original slot. Confirm only the host can start and that a held line survives a short drop.
- [ ] Hold in portrait, screen toward you, top toward TV. Hold on tight. Use the wrist strap if your case has one. Allow motion on a tap. Center and perform one compact practice flick. Release only the button. Confirm range persists after reload. Test denial and touch-only setup.
- [ ] Compare gentle/strong casts, left/right aim, early/perfect/late release and 30 seconds of stillness. Try both hands. Confirm a small twitch differs from a quick upward hook set. Watch for false triggers on a slow lift.
- [ ] Verify Android nibble buzz where supported, iOS pulse and the short BITE window. Compare Wi-Fi and cellular using a recording of both screens. Log physical movement to visible response including display delay.
- [ ] Test wrist circles in both directions at two speeds, stopping, and alternating tilts that should not crank. Repeat with thumb crank and touch steering. Counter a run, dip during a jump, force slack, force a snap and land a fish.
- [ ] Complete a family tournament. Verify best three, simultaneous fights, catch photo download, release, signed-in PB and guest unlocks. Test all spots at night, drill rhythm, ladder and Daily retry.

## Pulse · pending physical verification

Repeat each phone check on iPhone Safari and Android Chrome. Use the actual public HTTPS host. Record browser, OS, device, display, audio route, transport, offset, difficulty and observed early/late distribution.

- [ ] Scan a live QR, try manual entry, wait for a QR to expire and refresh it. Confirm the fresh token works and the old one fails for a new player.
- [ ] Test permission approval and denial on a fresh origin. Confirm touch works when permission is denied or no readings arrive.
- [ ] Center in portrait, learn a comfortable range, test corners, turn to landscape and recenter. Check mirrored aim, left/right assignment, seated mode and minimal drift at rest for a minute.
- [ ] Play First Light in one-hand practice. Compare deliberate early, centered and late sweeps. Test each drill with relaxed motions. Verify stillness misses Rings, controlled circles follow Orbit and random shaking does not pass Freestyle.
- [ ] Pair two phones, run Check rhythm together, move each hand separately, then try Harmony with one hand late. Swap the device types between hands. Check for left/right bias.
- [ ] Background, lock, restore and reconnect a phone during play. Confirm the other hands continue, the original slot returns and old gestures are not replayed.
- [ ] Compare built-in speakers, HDMI television audio and Bluetooth. Calibrate each route separately. Measure audible beat versus visible halo at the beginning and end of a song using a high-frame-rate recording. Note drift and jitter after calibration.
- [ ] Use a TV-connected browser in game mode and normal processing mode. Check 720p, 1080p and 4K readability, reduced motion, contrast, pointer controls, playback stalls and sustained frame rate on Supernova.
- [ ] Run two households on separate networks. Confirm both TVs play the same chart, finish with identical standings and remain synchronized through a network interruption. Repeat with four players and cooperative parts.
- [ ] Complete a tour stop, check signed-in progress on another device and guest progress after a reload. Verify the Daily result, streak and downloaded performance card.

## Sportle Slice phone checks (added 2026-12-14, not yet tried on a real phone)

Only synthetic sensors in headless Chrome have been tested. Record the phone model, OS and browser version for each run.

### iPhone Safari

- [ ] Scan the TV's QR on an iPhone (Safari); the join page opens at the public HTTPS origin.
- [ ] The grip-safety reminder shows before setup.
- [ ] **Enable motion** asks for permission once (iOS motion & orientation prompt); declining explains how to use touch controls.
- [ ] Hold to aim while pointing at the TV centre: the cursor sits in the middle of the TV.
- [ ] Small wrist turns (about 15–20° left/right, 12–15° up/down) reach every edge; no arm swing needed.
- [ ] **Learn my reach** saves a reach that feels comfortable; Skip keeps the default.
- [ ] Phone held still on a table for 30 s: the cursor does not creep.
- [ ] Slow pointing moves the cursor without slicing; a quick flick slices.
- [ ] Fast flicks through small fruit (Starbits, Twinlets) still register.
- [ ] Moonmelon glances off a soft slice and splits on a firm one.
- [ ] Recenter fixes a drifted cursor; pointing past an edge carries the centre along.
- [ ] Sensitivity slider and left/right hand change the feel as expected.
- [ ] Touch controls: dragging across the pad slices.
- [ ] No vibration expected (Safari has no web vibration).
- [ ] Locking the phone pauses that player's input; unlocking resumes; reopening the page rejoins the same seat.
- [ ] Two to four phones at once: each trail has its own colour; side-by-side arenas get identical patterns.
- [ ] Measure: time from a flick to the trail on the TV (slow-motion video), and note Wi-Fi vs cellular.

### Android Chrome

- [ ] Scan the TV's QR on an Android phone (Chrome); the join page opens at the public HTTPS origin.
- [ ] The grip-safety reminder shows before setup.
- [ ] **Enable motion** asks for permission once; declining explains how to use touch controls.
- [ ] Hold to aim while pointing at the TV centre: the cursor sits in the middle of the TV.
- [ ] Small wrist turns (about 15–20° left/right, 12–15° up/down) reach every edge; no arm swing needed.
- [ ] **Learn my reach** saves a reach that feels comfortable; Skip keeps the default.
- [ ] Phone held still on a table for 30 s: the cursor does not creep.
- [ ] Slow pointing moves the cursor without slicing; a quick flick slices.
- [ ] Fast flicks through small fruit (Starbits, Twinlets) still register.
- [ ] Moonmelon glances off a soft slice and splits on a firm one.
- [ ] Recenter fixes a drifted cursor; pointing past an edge carries the centre along.
- [ ] Sensitivity slider and left/right hand change the feel as expected.
- [ ] Touch controls: dragging across the pad slices.
- [ ] Short vibration on cuts, longer on hazards.
- [ ] Locking the phone pauses that player's input; unlocking resumes; reopening the page rejoins the same seat.
- [ ] Two to four phones at once: each trail has its own colour; side-by-side arenas get identical patterns.
- [ ] Measure: time from a flick to the trail on the TV (slow-motion video), and note Wi-Fi vs cellular.

## Air Hockey

No physical phone tests have been performed. Record model, OS, browser version, connection, refresh rate, audio and observed issues for every row.

| Grip | iPhone Safari | Android Chrome | Check |
| --- | --- | --- | --- |
| Move the phone | Pending | Pending | Hold to centre flat and held upright, strokes of 10–30 cm in each direction match on the TV, tilting alone does nothing, drift over a 2-minute game, home after each goal, three stroke sizes, sign of left/right on both browsers |
| Touch pad | Pending | Pending | First finger only, thumb clearance, own goal at bottom, hold on lift, hit feedback, optional flick |
| Tilt table | Pending | Pending | Explicit permission, flat calibration, slow tilt, dead zone, rotated screen, compact flick and cooldown |
| Point | Pending | Pending | Point at TV, hold centre, all corners, one-second stillness, compass drift, manual re-centre |

- [ ] Try permission denial, missing sensors, saved style, the ten-second local practice and Skip. Check the edge flash where vibration is unavailable.
- [ ] Scan from a real HTTPS origin. Test two phones on one TV, two households with opposite views, four-player doubles, reconnect after sleep, and host pause and resume.
- [ ] Compare rapid banks, full-speed hits and goal replays on TV and laptop. Check all four palettes, team rings, the possession timer, Low and Auto quality, reduced motion and sound levels.

## River Rowing

No physical phone tests have been performed (added 2026-12-19). Record model, OS, browser version, connection and observed issues for every row.

| Grip | iPhone Safari | Android Chrome | Check |
| --- | --- | --- | --- |
| Paddle (motion) | Pending | Pending | Permission prompt, hold level, left and right calibration strokes, left/right never swapped, gentle vs full strokes give clearly different speed, back-paddle, no strokes while holding still or walking, saved calibration after reload, Re-level |
| Touch | Pending | Pending | Swipe down strokes on each pad, swipe up back-paddles, hold to steer, thumbs clear of the edges, no page scroll or zoom |

- [ ] Scan from a real HTTPS origin. Race two phones on one TV in split screen, Co-op tandem in one canoe, and an Online race between two households.
- [ ] Lock and unlock a phone mid-race (autopilot takes over, the phone rejoins), host pause and resume, end race, Race again on the next river.
- [ ] Check frame rate and readability on a real TV browser at Auto and Low quality, all three cameras, reduced motion, music and sound levels.
- [ ] Measure stroke-to-TV delay on Wi-Fi and cellular.

## Sunbound

No physical phone tests have been performed (added 2026-12-21). Everything so far used synthetic sensor events in headless Chrome. Record model, OS, browser version, connection and observed issues for every row.

| Check | iPhone Safari | Android Chrome |
| --- | --- | --- |
| Permission prompt, refusal message, reload after refusal | Pending | Pending |
| Neutral hold matches the blade on screen from any compass direction, left and right hand | Pending | Pending |
| Eight cut directions named correctly in the motion test; an ordinary wind-up is not a cut | Pending | Pending |
| Gentle and hard cuts clearly differ; thrust is recognised; neither fires while walking the room or resting | Pending | Pending |
| Level and upright guard; parry timing feels fair with real delay | Pending | Pending |
| Drift after ten minutes; Recentre; magnetic interference near a TV or speaker | Pending | Pending |
| Stick, look pad and buttons usable without looking; no page scroll, zoom or edge swipe | Pending | Pending |
| Vibration (Android), flash and clicks (iPhone) | Pending | Pending |
| Lock and unlock mid-fight: the game waits and the blade comes back | Pending | Pending |
| Point the Sandglass at the training discs: the aim goes where the hand goes, does not creep, and never turns the view | Pending | Pending |
| With a gun up, moving about never cuts by accident, and a deliberate cut brings the sword every time | Pending | Pending |
| Aim, Fire, Weapon, Throw and Drink reached by thumb without looking; hold Throw, see the arc, let go | Pending | Pending |

- [ ] Scan from a real HTTPS origin with the phone on cellular and the display on Wi-Fi. Measure hand-to-screen delay with a slow-motion video.
- [ ] Play From the Ashes from start to finish with the phone only. Note every death that felt unfair.
- [ ] Steer the Drift Sled and the Sahrakai by leaning. Check for arm fatigue.
- [ ] Cinematic combat with one hand, seated and standing.
- [ ] Check frame rate, text size and sound levels on a real TV browser and an older laptop with built-in graphics: which look does it pick, and what does Auto Optimize settle on? Then Performance Mode.
- [ ] Listen to every sound. The audio was written without being heard by anyone.
- [ ] First Lessons with the phone only: every lesson passes without the skip button.
- [ ] Oath stones: across, down and slanted cuts each part the right stone. Swear a choice with two cuts; no choice is ever sworn by accident.
- [ ] The Governor's Shadow with the phone: reach Castellan Dray unseen and end it with one cut.
- [ ] The Field of Mirrors with the phone only: put out a lookout with the Long Noon, cross to all three ropes, break the eye. Is it clear what is shade and what is not? Was any burn unfair?
- [ ] The same mission with a keyboard and mouse, by someone who has not seen it.
- [ ] A real mouse in Chrome, Safari and Firefox: a click takes it, Esc gives it back and pauses, Resume takes it again, and flicks to all eight sides cut the way the hand went. Then a trackpad.
- [ ] The twelve later missions with the phone only. Note every place where it wasn't clear what to do, and every death that felt unfair.
- [ ] Attack warnings: does each player know, without being told, when to guard, parry, step aside or back off? Try the colour-blind palettes.
- [ ] Dodge to each side with the thumb stick in the middle of a fight. Quick draw: sheathe, wait, cut.
- [ ] The Broken Moon and The First Fleet: is any fall a surprise? Does walking near an edge make anyone sick?
- [ ] A Kingdom Beneath Water: is there time to reach high ground? Is the breath bar noticed?
- [ ] The Golden Descent by leaning the phone.
- [ ] Walk for five minutes at the default head movement, then with every comfort setting at zero. Which would people keep?
- [ ] Replay: save a wide and a tall clip in Chrome, Safari and Firefox, and open both on a phone.
- [ ] Compare the round trip shown on the display with a slow-motion video of hand and screen, on Wi-Fi and cellular.
- [ ] Film phone and display together at 240 frames a second, on Wi-Fi and cellular. The game's own figures leave out the phone's sensor delay and the screen's.
- [ ] Vibration at half, normal and one and a half on Android; blade settings changed from the display, then from the phone.
- [ ] Fullscreen in Chrome, Safari, Firefox, Edge and a TV browser: F, the buttons, Esc, Play and Resume. The mouse stays taken and the phone stays linked. Then an ultrawide screen, 16:10, 4K and an iPad.
- [ ] A 120 or 144 Hz screen: F3 shows its full rate, movement is as fast as at 60 Hz, a limit of 60 gives an even beat.
- [ ] Safari on the display: F3 says "open line", and nothing was built late.
- [ ] An hour of play without a reload: F3's frame time (and memory, in Chrome) at the start and the end.
- [ ] Shoulder camera against first person: which one do people keep? Does anyone feel sick in either?

### Sunbound, Reenacted

- [ ] Someone who has never seen it plays the first seven minutes with no help. Ask afterwards: what did you just take, what did it cost, who asked you to come?
- [ ] With a phone: aim and fire the twin gun, hold the needles together with the thumb stick, cut the hatch's two catches. Did pointing the gun or moving the blade ever turn the view? Is the gun tiring after three minutes?
- [ ] Listen, with speakers and then with headphones: the two taps, the cases, the wall's bell before it fires, shields meeting along the line, the six city bells, the silence in orbit. Is anything too loud? Then play it muted with captions. Is anything lost?
- [ ] The storm, the capital rising, the departure and the last landing: does any of it make anyone feel sick? Again with reduced motion.
- [ ] On the beach: can people tell whose side is whose at a glance, including anyone who is colour-blind?
- [ ] Four phones and four screens: who gets which gun, whose turn it is at the needles, and the two districts taken by two pairs.
- [ ] Original on one screen, Reenacted on another, the same browser after a day: both Continue where they were.

### Sunbound with friends

Nothing here has been tried with real people, real phones or separate computers. So far: scripted players, and browser pages on one Mac.

- [ ] Two homes, two computers: join by code, then by invite link. Note the time from "send the link" to both standing in the world.
- [ ] Each player pairs their own phone. Each phone moves only its owner's blade, and typing `ABC123-2` works as well as the QR code.
- [ ] Finish From the Ashes together. Did anyone wonder where their friend was, or who was fallen?
- [ ] Lift a fallen friend in the middle of a fight, with the phone.
- [ ] Close the host's laptop for ten seconds, then a friend's. The world waits for the host, goes on without the friend, and both come back.
- [ ] Ride the Sahrakai and race the sleds with four. Is steering together clear?
- [ ] The Iron Caravan and The Broken Moon with two or more: does the hauler wait for the right person, does anyone get left on a shard?
- [ ] Group victory pose, lifting a friend, and watching a friend while down.
- [ ] Are fights with two, three and four players about as hard as alone?

### Watching new players

Three to five people who have not seen the game, one at a time, about 20 minutes each. Say nothing unless they are stuck for a minute. Film the hand and the screen if they agree.

| Watch for | Note |
| --- | --- |
| Time from opening the page to the first intended cut | |
| Cuts the game named differently from what they meant | |
| Do they wait for the enemy's blow, or swing without stopping? Does swinging without stopping win? | |
| First parry: on purpose or by luck? Do they try again? | |
| Every moment they look at the phone instead of the display | |
| Anything they say out loud when a hit lands | |
| Keyboard and mouse: do they find the flick by themselves? Do they ever try to drag? | |
| When do they reach for a gun, and when do they go back to the sword? | |
| Where they lose sight of an enemy or the sword | |
| Where they stop knowing what to do | |

Then ask: What killed you last, and what would you do differently? Would you play another mission now?

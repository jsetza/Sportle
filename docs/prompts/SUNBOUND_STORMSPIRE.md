# SUNBOUND • REENACTED
## Stormspire

Claude, work in jsetza/Sportle. Implement this revision of the existing Sunbound campaign Reenacted • The Hundred-Ship War. Inspect the current code, reproduce the reported bugs, fix them, build the encounter, play it, then revise what fails. Deliver working changes and evidence. Keep Original • The Shattered Dominion playable and unchanged.

**The moment to build** — I’m pushing a bomb the size of a car through shin-deep water. In the reflection I see two yellow lights turn toward me. My squad dives. I let go. A line of fire cuts the railing clean off beside my hand. Above us, the same weapon has an interceptor in its grip. The sled rolls half a metre and catches on its brake. Tavi looks back at me. “Ren. I can’t push this thing alone.” I grab the other handle.

Keep the immediate first-person gunfight aboard Seven, the invasion of Orris by 100 numbered ships, 1,000 soldiers on each side, solo and 1–4 player co-op, the district choice, the assault on the flying capital and the later consequences. Add Stormspire as the playable climax of **The Black Shore**. Preserve campaign selection and existing saves. Use the following as a complete revision brief even if the reference image is unavailable.

## 1 / Find the cause before changing the feel

Use [Sportle at 797175a](https://github.com/jsetza/Sportle/tree/797175a0e445bc1bbbbd0c1c0d848f0b4b455ca3) as a reference. Compare against your checkout, follow its project instructions and read docs/STATUS.md. The file observations below are leads from source inspection. Reproduce the symptoms in the running game and record the actual causes. Keep the current TypeScript, WebGL2, Web Audio, server simulation and input architecture.

- **Soldiers slide away.** Start at src/client/sunboundranksview.ts around lines 154–161. Each frame, nearby background ranks get pushed to a radius of 6.6 m for enemies or 3.4 m for allies around each player, then 1.7 m around close fighters. Record a slow walk toward a stationary formation, a reversal and two friends squeezing the same rank. Overlay the intended position, displayed position, soldier ID and combat ownership. Check named followers separately.
- **Buildings feel like ghosts.** Distinguish a body passing through solid geometry, camera penetration, a visible wall with no collider, invisible collision in an open passage and a server correction after prediction. Log the mission, stage, local and world coordinates, velocity, solid ID, orientation, collision mask and last valid pose on both sides.
- **Frame pacing.** Capture the exact same seeded 60 seconds in flight, the busiest ground fight and a four-player approach. Record frame intervals, CPU simulation and rendering, GPU cost where available, memory, draw calls, active audio voices and long tasks. Reuse that route for the final comparison.

Keep a short issue log with reproduction steps, observed cause, changed files, regression test and retest result. Fix and test the baseline before turning up the effects.

## 2 / Make the world solid and the soldiers stand their ground

### Collision and navigation

Compare src/shared/sunboundshore.ts and sunboundworld.ts with src/client/sunboundshoremesh.ts. HOMES and STALLS already have shared boxes. Verify their footprints, base heights, roofs and openings. Audit farshore() around lines 257–260. It draws walls and buildings beyond the central battlefield. The shore walk bounds extend much farther than the central navigation grid. Test which facades can actually be reached, including the western wall near local x = −200, z ≈ 26. Treat that mismatch as a hypothesis until reproduced.

Use one shared definition per reachable solid for rendering, body collision, camera obstruction, bullet and sight tests, AI navigation and destruction. Use stable IDs and the same local-to-world transform. Move unreachable scenery beyond a natural boundary or build proper collision for it. Keep the market, doorways, ramps and boarding hatch open where the art promises passage.

Check collide, ground, walled, clearWay, pathTo, HERE and goneFrom, then client prediction and camera movement in sunboundstep.ts and sunboundscene.ts. Sweep the player body over its movement or bound substeps against the thinnest solid. Resolve the earliest hit, slide along the surface, handle corners and recover embedded starts to a nearby valid point. Clamp the camera separately. Test diagonals, dodge, sprint, knockback, a long frame, a moving door, a reconnect and a wall breaking mid-step.

### Crowds and companions

Replace the hard radial shove with local avoidance only where bodies are going to overlap. Give each nearby soldier a persistent formation slot, heading, velocity and intent. A soldier holding a doorway braces, pivots to face a threat or takes a planted half-step to one side. A patrol chooses a short pass on one side and finishes it. A frightened retreat needs a battle event and a visible destination. Stop an entire rank from rippling backward when I walk toward one person.

Use bounded acceleration, foot contacts, short turn clips, obstacle checks and a cooldown before switching sides. Preserve the same soldier ID, pose and position across background and live combat handoffs in sunboundarmy.ts, sunboundbattle.ts and sunboundranks.ts. Promote threatened nearby enemies into actual combat within budget. Make allies yield a single lane when needed. If a door is blocked, let one person step through at a time. Keep a single authoritative body per fighter. Never hide someone because I approached.

Give Tavi, medics and allied escorts a reserved position by useful cover. Have Tavi look back, point at the next opening and wait when I fall behind. In co-op, keep her assigned to one task until it ends. Check the nearest-player selection in follow() for oscillation. Nobody should shuttle between two friends, stand inside the sled or walk through a wall to reach me.

## 3 / Rebuild the fleet around weight and purpose

[British GQ’s interview with Patrice Vermette and Linus Sandgren](https://www.gq-magazine.co.uk/article/dune-part-three-battle-scene-intermission-19-12-26) describes the utilitarian landing craft, a full interior and exterior, and practical rain and reflections in Dune Part Three. Apply those principles to original Orris ships. The bay width, people, seats, gun mounts, open hatch and landing feet must agree inside and outside. Keep Sunbound’s own hulls, names and story.

Use the existing roles and lengths in src/shared/sunboundfleet.ts. Update sunboundfleetmesh.ts and the flight presentation. Make each class recognizable in silhouette against a white sky at thumbnail size.

|Hull|Shape and surface|Signature movement and sound|
|---|---|---|
|Transport • 40 m|A deep armored ferry with a split keel, recessed belly lights, thick ceramic cheeks and dark ribs. Give Seven a hand-painted numeral and one replacement jaw plate.|Brake vanes flare in sequence. Water blows sideways, struts compress unevenly and the roof straps swing once after touchdown. A low pump cough travels through the deck.|
|Interceptor • 15 m|Two swept blades around a narrow pilot pod, exposed copper cooling fins and a bright slit underneath.|The inside blade folds during a bank. A thin whistle arrives ahead of a tearing flyby. Vapor peels off the outside edge.|
|Siege • 150 m|A descending cliff with a suspended central keel, inset galleries and tiny maintenance lamps that establish scale.|A row of shutters opens from stern to nose. The whole hull recoils a fraction. The report reaches ground observers late.|
|Command • 92 m|A tall off-centre bridge above three stepped slabs. Rain spills from the lips in continuous sheets.|It corrects its heading almost imperceptibly. Nearby escorts visibly lean into its wake. Give it a slow, uneven engine pulse.|
|Courier • 27 m|The Pale Heron has a pale folded shell, dark joints and a needle tail. Keep its outline visible through fog.|The shell opens just enough for the landing gear. Its high, clean engine note cuts through the transport rumble.|

Keep hull numbers, gun seats, firing arcs and flight timing. Put real hinges at the moving parts. Bake panel seams, heat stains, service marks and rivet normals into shared materials. Use instanced distant hulls. A player in any of Seven’s four gun positions must see a clear firing lane during every bank.

## 4 / Make the crew afraid before the player sees why

The opening still begins at a live sight with a fragment closing on the glass. Let the first shot land immediately. Give the nervous energy to hands, voices and things moving inside the cabin. Use the following original lines as event-driven dialogue. Edit the current queue so the new lines replace competing filler. Preserve instruction timing, the distress call from Forty and Eska’s two taps.

**FIRST FRAME • TAVI, too loud in Ren’s headset** — “Seven! Shoot it!”

**FIRST HIT • MARO, fighting the controls** — “Good. Now tell me why it’s still shaking.”

A bolt rattles down the inside of the glass. Tavi catches it against the frame. Her fingers tremble. She pockets it as Ren turns. Keep the reticle steady.

**TWELVE CLEAR • TWELVE, breath returning** — “Seven, I can see your roof. I’m staying right here.”

**TWELVE GROUNDED • TWELVE, cutting the engine** — “Taking her down. Tell the others to leave us a gap.”

**STORM • ESKA, close on the radio** — “Two taps. Means I’ve got you.” Two knocks. Ren’s thumb answers twice on the gun grip.

**FORTY’S SIGNAL CUTS OUT** — Cut the chatter. Leave the breathing and one loose buckle. Wait for the five capsule strobes before Maro counts them.

**MARO, counting faster than he breathes** — “One, two, three, four …” Hold until the fifth light is visible. “Five. Five out.”

**TAVI, almost to herself** — “I was holding my breath for somebody I’ve never met.”

**ROUGH LANDING • MARO** — “Ramp’s buried.” Tavi looks at the bent hatch, shoulders it once and points sideways. “Then we go sideways.”

Reuse these beats later. Two taps come back when the bomb locks beneath the tower. Let spoken lines yield to an urgent dodge warning. Use speaker-labelled subtitles, timed mouths and glances, radio distance, pauses and interrupt rules. Keep instructions readable with audio muted. Use project-authorized performances where available and clearly mark any temporary voice work.

## 5 / The Black Shore • the victory that gets interrupted

In src/server/sunboundassault.ts, r_shore.return currently resolves the train ambush and rail defense, sets won, gives city, plays r_shore.victory, places the party by Seven and offers boarding. **Split this transition.** Keep the empty train, waves and rail hold. On success, save the rail checkpoint and interrupt the celebration. Delay all victory, relocation, award and boarding side effects until the Stormspire is down. Preserve r_crown.climb after boarding.

Seed the reveal during the descent. Below the rail lies a pair of unlit slits in the sea wall. Rainwater runs upward along their edges for half a second. Nobody explains it. At the rail, the train’s lights go out one carriage at a time toward the sea.

### The reveal, timed from rail secure

- **0.0–1.2 s.** A cheer starts prematurely. The puddle beside Ren goes still, then lifts into droplets. A colossal black shape rises behind the terminus. Tavi’s smile fades. “Maro. Get off the ground.”
- **1.2–3.8 s.** Match the supplied image’s sense of scale. Start at knee height behind running infantry. Let a drone camera skim wet black stone along the reflected yellow lights, slip between soldiers and rise past a broken rail. Keep the left side open for low, flat ship silhouettes. On the right, a tapered, fluted black tower disappears into sheets of grey-green rain. Two offset gold-white eyes turn independently.
- **3.8–5.8 s.** The high eye follows two interceptors. The lower eye draws orange tracer fans down both sides. One fan stitches a row of bright splashes toward the lens. A transport-sized shadow crosses the ranks. A roof shears away and reveals a blue-white service arch in the dust. Show the bomb sled framed inside it.
- **5.8–7.0 s.** Return precisely to the player’s heading. The skimming shot can be skipped instantly. No damaging lock until control has returned and the full warning has played. In co-op, run the reveal on a shared harmless opening beat with local camera opt-out. Reduced motion stays in the player’s view.

**MARO, radio, struggling to be heard** — “I’ve got one on my wing. Ren, that thing’s looking at the ground too.”

**TAVI, reaching for your sleeve behind the rail block** — “Watch the water. It tells you where it’s going to hit.”

Play Tavi’s grab as a nearby gesture. Keep control of the player’s body with the player. Let the first practice sweep sever the railing they just saw, then start live attacks.

## 6 / Give the Stormspire three attacks at once

Build a single server-controlled machine with two independent tracking heads and a ring of opening launch vents. Expose the attack windup, committed target, impact time, recovery, cover checks and event ID to every client. Start with the timings below on normal difficulty. Tune against measured movement speed and latency. The player should learn each attack by watching it happen once.

|Attack|What players see and hear|What it actually does and how to survive|
|---|---|---|
|Sky hook|The upper eye narrows. Three rising ticks sweep overhead. Two thin orange lines converge on a pair of airborne hulls.|Maintain air pressure while fighting on foot. One interceptor rolls through the gap. The other takes a hit, loses an outer fin, trails vapor and withdraws from its attack run. Its partner takes over.|
|Raking fire|The lower eye turns toward a player. For 1.6 s, parallel lines ripple across the water and a hard metallic scrape pans in the sweep direction.|Lock a strip through the last marked position, then rake it over 1.2 s. Leave the marked strip or get behind intact heavy cover. Resolve damage once per pass. Stop at the first blocking surface.|
|Falling suns|Three vents peel open with a low intake. Descending whistles, segmented rings and outward splashes mark three impact points for at least 2.4 s.|Lob one burst toward a flight path and the others onto separated ground positions. Show a ship banking through a midair detonation. Ground rings freeze before impact. Escape the circles or reach marked overhead shelter.|

Start with the sky attack and one harmless rake, then teach a live rake and a volley separately. On the last push all three systems operate at once. Keep the sky fight visible while a ground sweep crosses one lane and a falling round threatens another. Show one full sequence from behind the player’s shoulder without interrupting combat.

**Move or get hit.** In exposed ground, holding the same spot through a warning must hurt. Aim at a committed position, never chase a successful dodge. A stationary player behind a real intact support is protected from direct fire. Use lobbed rounds to flush that cover with advance warning. Reserve at least one reachable escape per targeted player, including someone releasing the sled. Validate against solid walls, rubble, movement speed, party positions and a reaction plus latency allowance. Delay or drop one ground attack if the combined pattern would trap anyone. Never target a fresh spawn, a camera-locked player or an unavoidable interaction.

Stagger hit windows and cap overlapping damage. Give a short recovery after each cycle to fight or push. Master increases pattern variety. Easier settings extend warnings. With sound off, shape and timing still distinguish the attacks. With guidance off, keep danger indicators. Target actual flying hull IDs using the fleet ledger. Respect Twelve’s result, Forty’s loss, withdrawn siege ships, Seven and the Pale Heron. Persist any new damage state consistently without inventing another ship.

## 7 / Shove the sun bomb under it

Build a four-to-six-minute objective sequence inside r_shore. The following are proposed stage IDs. Register them wherever stages, save validation, resume, guide text, mission order, map, cues and tests expect them. Use shore-local coordinates and verify clearances in the actual scene. Lay out the route from PORT.rail at (0, −72) through the terminus to the tower beyond the end wall at z = −97. Author a real opening and supporting floor there. Adjust boundaries and navigation if required.

|Stage|Player-facing objective|What changes in the world|
|---|---|---|
|r_shore.spirewake|**Reach the blue arch**|A first sweep breaks the awning. Two routes appear around the sheds. The arch shelters the recovered sun bomb, a glowing cargo-sized cylinder mounted on a freight sled.|
|r_shore.spirebase|**Break the two clamps • 0/2**|A pair of hostile machines locks the sled to the track. Defeat each or expose and strike its lit clasp. The brake handle rises when both release.|
|r_shore.spirepush|**Push the bomb under the tower • 0 m / 30 m**|Take the handle, move forward and steer between rail guides. Pass two brake catches, cross the open firing lane, then shove the nose into the lit cradle directly beneath the tower. Use the measured route length in the HUD.|
|r_shore.spirelock|**Lock the bomb into the cradle**|The sled settles onto a physical stop. A final heavy push seats the cylinder. Two locking arms close. Eska answers with two taps. The eye immediately above the player turns down.|
|r_shore.spirerun|**Get behind the blast doors**|A retreat path lights up along the underside of the rail. Lead Tavi and surviving crew into shelter. Open the final trigger only when the party is safely accounted for.|
|r_shore.spirefall|**Trigger the sun bomb**, then **Board Seven**|The player chooses the moment. Destroy the tower once, expose the skyline, finish the victory sequence and restore the existing boarding transition.|

Show one active instruction and a faceted crystal over the **next reachable action**. When a wall intervenes, move the crystal to the relevant corner, ramp or opening. Show distance, elevation, the player’s actual bound control and a small off-screen notch. When a player loses the sled, point back to its handle. When the sled is held, move the marker to the next catch. After eight seconds without progress, offer one specific hint, such as “Release the handle and dodge left when the water stripes appear.” Respect Guided, Subtle, Off and Show route. Keep the crystal visually distinct from gold danger lights.

### The weight has to be playable

Use the existing interaction binding and an accessible toggle. Gripping the sled brings both hands into view. A boot slips, a shoulder takes the weight, the runners hiss and water heaps up in front. Forward input builds speed over half a second. Releasing, firing or dodging disengages immediately. The sled coasts at most half a metre and brakes. Catch points near 10 m and 20 m checkpoint progress. Return to the last safe catch after a wipe. Never reset the whole invasion.

When Ren plays solo and releases the grip under fire, Tavi takes it. If the player stays away after the danger passes, she plants both boots and calls, “Ren. I can’t push this thing alone.” She covers Ren once they rejoin her. One person can finish every action. In co-op a second pusher can recover speed faster while others fight, protect the flanks or revive. Make grip ownership atomic and release it on disconnect, death or excessive separation. Never multiply travel by player count. Sweep the sled footprint against obstacles and reserve space for hands, dismounts and two passing bodies. Recover a stuck sled to a verified clear catch with visible feedback.

Keep the shelter in sight of the base through a protected viewing slit. Show the whole collapse from here even in first person. At shelter, give stragglers their own marker, allow rescue and provide a bounded regroup for disconnected or incapacitated players. Stop spawning reinforcements once everyone is safe. Bring up a single shared trigger. Simultaneous presses, skip, reload and reconnect must resolve to the same saved result.

## 8 / Enemies that change how I move

Introduce one new threat at a time, then combine two in the final lane. Telegraph each with a different gait, shape and sound. These are machines with their own IDs and a capped active count. Keep both human armies’ original headcounts and combat logic intact.

- **Latch crabs** cling to the sled on six ceramic feet. A double click announces a sideways pounce. Sidestep and the crab bites the rail, exposing its luminous underside for a melee strike. Breaking the clamp also releases it. A disabled crab folds flat and clears the path.
- **Kite spotters** hang in the rain like creased metal sails. A fluttering buzz precedes a narrow scanning cone. Break sight under an awning or hit the exposed hinge as it opens. A successful scan adds a marked volley on the next eligible cycle. Destroying one buys a longer push window.
- **Breakwater rams** are broad, low, armored engines with paired shields. They lower their heads, scrape both feet and commit to a straight charge. Dodge sideways. A ram that strikes a cracked buttress opens a flanking passage and exposes its rear vent. Always provide a way around it if the player defeats it early.

Keep some soldiers covering the machines, others carrying wounded allies, holding a doorway or signaling through rain. Coordinate the machine windups with the existing attacker budget and the tower. Prevent stun chains. Never let one last unreachable background soldier block progress.

## 9 / Give the player a few moments worth replaying

Extend the interruptible poses in sunboundaura.ts, the animation in sunboundpose.ts and the existing reveal and replay systems. Give each beat a clear anticipation, a sharp action and a small recovery. Trigger it from something the player actually achieved. Show hands and equipment in first person, the full pose to friends and in replay. Do not switch a fighting player to third person without their input.

- **Thread the fire.** On the first perfectly timed dodge clear of a rake, Ren drops to one knee and slides inside the existing dodge distance. One glove skims the water. The orange reflection splits around the fingers. Ren comes up facing the threat as the cut railing falls behind. Let water and fabric carry the follow-through.
- **The silent draw.** On a clean quick-draw kill against a charging ram’s exposed vent, hold the blade low for 0.35 s. The machine slides to rest behind Ren, its two shields toppling separately. A line of rain boils off the blade. Cancel on any input. The pose grants no extra damage or invulnerability.
- **One last shove.** In the cradle, the bomb sticks briefly. Tavi gets her shoulder under the frame. Ren’s heel digs in. Both lean on the same count. The sled slams home, their hands spring clear and the entire tower rings like a bell. In co-op, show the actual second pusher.
- **Walk away.** Once safe, let the player trigger the bomb and keep walking toward Seven. In the wet armor of the squad facing Ren, show the tower coming apart behind them. A teammate looks up. Tavi watches Ren instead. Offer a short skippable alternate angle at the safe reveal and a replay camera afterward.

### Direct the final explosion like a sequence of consequences

|Time after trigger|Picture, physics and sound|
|---|---|
|0.00–0.18 s|Both gold eyes snap to pinpoints. A thin white line escapes beneath the base. The rain goes dark against it. Cut engine rumble and leave the small click of the trigger.|
|0.18–0.85 s|The base lifts, then buckles inward. A ring races over the water. A warm flash lights the undersides of ships, helmets, arches and rain. Keep the highlights readable and offer reduced flash.|
|0.85–2.2 s|The pressure front reaches the doors. Slats flex, coats kick outward and the impact arrives through the floor. Separate the close metal slam from the rolling low report. Loose sheets peel off roofs in order of distance.|
|2.2–4.5 s|The upper eye fires one last broken streak harmlessly into the clouds. The spire folds toward the empty basin. The rain disappears behind a wall of steam. Three huge shell sections hit at different times.|
|4.5–8.0 s|A break in the steam reveals the capital climbing away. The tower’s reflection has vanished. Only expanding rings, broken gold fragments and the reflection of Seven remain. Two quiet taps answer from the headset.|

**REN, after the taps** — “Eska? Do that again.”

**ESKA** — Two taps. “Still here.”

**TAVI, finally opening her hand** — “You want this back?” She holds up the bolt from the cockpit.

**MARO, over the radio** — “Depends where you found it.”

Let the laugh catch halfway as the city clears the smoke. Resume the existing call about the city rising, the boarding prompt and the flight to High Orris. In The Occupation, on the later return to the port, leave the foundation flooded and the missing roof repaired in a different material. A child taps twice on a railing. Tavi answers without stopping.

## 10 / Make every hit leave evidence

### Real destruction on a controlled budget

Author intact, damaged and broken states for the rail awning, two parapets, the power gantry, the cracked buttress and tower sections. Model visible fracture edges, rebar, torn fasteners and wet stone interiors. Small hits chip the surface and throw material-specific sparks, dust or water. A heavy impact breaks a marked segment, alters cover or opens a route. Give ordinary stone, armor, glass, water and the tower different reactions. A hit under a canopy should blow dust out of its sides.

The server chooses the damaged piece and transition tick. Use that same transition to update collision, line of sight, projectile blocking, navigation, guidance and save state. Let a few large prebuilt pieces settle into defined solid rubble shapes. Keep tiny shards local, pooled and harmless. Confirm a slab that looks protective blocks fire and a visibly open gap admits the player. Never bury the sled, close the only escape or leave an invisible wall. Make the destruction readable on Low with the same gameplay footprint.

### Buildings, people and weather at three distances

[The Credits interview with Vermette](https://www.motionpictures.org/2026/12/a-monument-to-power-dune-part-three-production-designer-patrice-vermette-on-rebuilding-arrakis/) discusses how housing reveals the effects of conquest. Give Orris its own version of that idea. At a distance show immense basalt shelves, narrow canyons, terraces and cliff homes. At street level show an older harbor underneath new fortifications. At arm’s length show the family tile pattern that continues behind an armored plate.

- **Buildings.** Use world-space or triplanar rock strata, layered procedural noise, chipped bevels, packed occlusion and roughness maps, proper normal maps, sheltered dry areas, wet darkened bases, salt crust, rain streaks under drains, painted door numbers and patched ceramic. Give the shelters warm interiors, tied shutters, hanging work clothes and evacuation marks. Civilians move toward signed shelters before the firing lane opens. Maintain visible safe routes.
- **Faces and bodies.** Close crew need varied skin tones, fine normal detail, roughness variation, damp brows, wet lower eyelids, stubble, individual scars, lip movement, blinking and eyes that focus on the speaker. Add subtle subsurface scattering or an affordable thickness-based approximation around ears and fingers. Show breath, jaw tension, weight shifts, recoil, flinches and feet adapting to slopes. Avoid synchronized loops across a formation.
- **Soldiers and armor.** Separate woven fabric, soft boots, brushed metal, matte ceramic, rubber seals and visor glass. Add directional scratches near weapon contact, pitted edges, grime inside joints, rain beading on plates and cloth darkening from the cuffs upward. Give allied shoulder plates a split pale stripe and defenders a raised chevron. Use seeded variation in packs, repairs, helmets, straps and insignia. Keep silhouettes and markings legible beyond close-detail range.
- **Light and water.** Use soft directional shadows, contact occlusion, restrained Fresnel rim light, depth-faded spray, local volumetric fog lit by blasts, wind-driven rain and expanding impact ripples. On capable hardware use one clipped, reduced-resolution planar reflection for the flooded apron. Use a cheaper sky and light reflection elsewhere. Reserve caustics for shallow illuminated water. Make the two eyes and orange trails readable in the water even on Low.
- **Clarity.** Keep the playable image free of artificial black bars. Limit bloom, color wash, camera shake, distortion and motion blur. Rain should streak past faces, never obscure them. Preserve readable reticles, enemy anticipation and the next crystal through smoke. Treat muted sound, reduced motion and reduced flash as real ways to play.

Use sunboundgfx.ts through the existing scene boundary, sunboundshade.ts, sunboundskies.ts, sunboundmotes.ts and sunboundquality.ts. Register models in needs() or LAND and prepare them in the worker before play. If terrain changes, keep the TypeScript and GLSL height functions synchronized.

## 11 / Give every weapon a sound players can recognize

[Mix’s conversation with the Dune Part Three sound team](https://www.mixonline.com/news/video-the-sound-of-dune-part-three-mix-sound-for-film-awards-season-2026) covers the separate palettes for weapons, vehicles and battle. Build original sounds with the project’s audio tools. Establish three signatures a player can identify with eyes closed. Seven punches twice, the tower draws a long metallic breath and the sun bomb briefly takes the whole battlefield quiet.

**Seven’s Helion guns.** In src/client/sunboundaudio.ts, gun("helion") already layers noise, a dropping tone, steel and delayed tray sounds. Listen to a single shot, a two-second burst and all four seats firing together before replacing layers. Keep the immediate local report and reconcile it with the server event so the shooter never hears a duplicate.

- **0–35 ms.** Use a dry latch snap and short pressure crack matched to the barrel flash and recoil frame. Let the other barrel answer from its actual mount only when fired. Vary the two mechanisms enough to follow them in a sustained burst.
- **35–180 ms.** Give the shot chest weight plus a low-mid hull knock audible on a phone speaker. Send a small shiver through the sight housing, leaving the aim point stable. At high fire rates, share the rolling mechanical bed and cap overlapping hits.
- **180–700 ms.** A spent mechanism rattles back into place. A short cabin reflection gives way to an exterior canyon answer. On release, a spinning part winds down, a cooling valve exhales and the last casing rolls across the deck.
- **At the target.** Delay distant impacts by travel and listening distance. Armor rings, ceramic snaps, water cracks upward and a punctured flight engine coughs unevenly before falling away. Match the sound to the actual hit material and location.

Build separate cues for the tower turning, each lock and release, passing rounds, a near miss above the left ear, buckling beams, crab feet on the sled, the brake pawl, the cradle locks, wet boots and the pressure front reaching cover. Give the warning tones priority over engines and explosions. Duck effects gently under critical dialogue. Add separate persistent speech, effects and ambience controls within current settings. Limit simultaneous voices, use short gain ramps and clean up nodes on restart. Check mono, headphones, phone speakers and sustained fire. Report which tests were genuinely heard.

## 12 / Revise until the game passes these checks

### Wire the entire journey

Update src/shared/sunboundstory.ts, sunboundoperation.ts and the shared and server guide tables. Check sunboundassault.ts, sunboundmission.ts, sunboundreveal.ts, sunboundhands.ts, sunboundstate.ts, sunboundfront.ts, sunboundground.ts, sunboundophud.ts and sunboundorrismap.ts. Reuse the existing sled, two-person interactions, warnings and campaign machinery where appropriate. Keep per-player fields in OWN and shared encounter facts on the host. Preserve phone aiming independently of the camera.

Store compact, validated state for the checkpoint, clamps, brake catch, structural damage, ship outcome and detonation. Use stable event IDs. Older saves before the rail can enter the new encounter. Players already past the rail victory keep their progress. Preserve district order, army totals, earlier choices, the city count and ending logic. Save each campaign only to its own slot. Reconnect into the current phase with correct geometry, locks and guidance. Never reroll casualties, replay a reward or require another detonation.

### Make the fight smooth first

The repository’s docs/STATUS.md records High ground battles around 14–15 ms and Ultra around 18–19 ms on one M5 Mac at 2560×1440. Re-measure locally. Aim for a stable 60 fps on comparable High hardware with a 16.7 ms frame budget and a stable 30 fps option on constrained hardware. Report actual results by device, browser, resolution and quality. Keep authoritative 120 Hz simulation, warning windows, collisions, difficulty and movement independent of display rate.

Profile the per-frame near list and filter/sort in sunboundranksview.ts. If costly, reuse buffers, bin neighbors spatially and select only the bounded group needing detailed animation. Batch distant ranks and buildings, stagger distant poses, pool effects, cap transparent overdraw, warm shaders before combat and avoid rebuilding meshes during explosions. Scale reflection frequency, fog samples, distant shadows and cosmetic debris first. Use quality hysteresis so frame rate and resolution do not oscillate. Follow [MDN’s WebGL performance guidance](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices).

### Required verification and second pass

- **World.** Add an automated pass across reachable walls and corners at walk, sprint, dodge and knockback speeds. Repeat at 30, 60 and 120 rendered fps with a long frame and network delay. Verify collision, camera, bullets and AI before and after destruction. Walk through every intended new opening.
- **People.** Walk toward both armies, circle them, reverse suddenly, stop and bring a friend from the other side. Record before and after. No expanding empty circle, sliding feet, identity swaps or mass retreat. Confirm both sides total 1,000 and the fleet totals 100 through every branch.
- **Boss.** Run deterministic stationary, evasive and cover tests. Standing in a committed strike hurts. Leaving it before impact works. Intact cover blocks a direct rake. Broken cover stops protecting. Verify simultaneous sky and ground attacks, safe routes, a solo win and four-player completion. Defeat each machine before and after its expected trigger.
- **Progress.** Try both district orders, both Twelve outcomes, each checkpoint reload, an interrupted shove, a late join, a dropped pusher, a dead teammate, two trigger presses and a skip during detonation. Confirm the ruined tower persists, boarding happens once and High Orris starts. Load an older Original and Reenacted save.
- **Presentation.** Capture the same views on Low and High. Compare a face, a full soldier, a wet facade, a ship beside a person, the tower in reflection, a shattered wall and the aftermath. Test audio disabled, keyboard, phone, co-op, guidance off, reduced motion, graphics-context restoration and all four gun seats.
- **Performance.** Repeat the seeded captures and a 20-minute battle loop. Report median, p95 and p99 frame times, frames over 33 ms, memory growth, draw calls and peak voices. Isolate the single worst spike, correct it and repeat. Check that the first explosion and the first new enemy cause no compilation hitch.

Use Node 24 or the supported project version. Run npm run check, node --test tests/sunbound*.test.ts, npm run test:sunbound and npm run test:sunbound:reenacted. Extend the Reenacted smoke path to actually finish the new encounter. Run browser suites serially, especially friends and slots. Use scripts/dev/sunbound-frames.mjs, sunbound-bench.mjs, sunbound-sounds.mjs, sunbound-reenacted.mjs and sunbound-late.mjs where supported.

Finish with a fresh playthrough using only the information shown to the player. At every pause ask where to go, what is dangerous and what just changed. If the answer needs developer knowledge, revise the visual cue or instruction and play that section again. Deliver the changed files, bug causes, before-and-after captures and measurements, tests run, what still needs a human or real device and any remaining limitations. Distinguish measured results from targets.

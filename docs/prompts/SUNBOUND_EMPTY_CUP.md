# SUNBOUND / The Shattered Dominion
## The empty cup
Campaign revision and implementation prompt • Contains spoilers through all four endings

A keeper at Teshin lays out cups for the medicine Ren brings. One stays upside down. Months later, as Ren tries to reach five worlds from a broken moon, a voice comes through the static. “Two cups on the table, Ren.”

That is the scale of this revision. Give players a city worth looking at, a person they can pick out of the crowd, and a clear next action that matters to that person.

## Implementation prompt
Work in jsetza/Sportle on SUNBOUND. Read the current checkout, compare it with the pinned baseline below, and implement the supplied mission scripts in the existing TypeScript game. Keep other games untouched. Reconcile any newer work before editing. Preserve playable content, saves, mission IDs, co-op, input modes, difficulty, unlocks and all four endings. Use the existing procedural WebGL2 renderer, server simulation and test tools. Add no runtime dependency. Update the design, tests and status with what actually shipped.

Deliver a working campaign revision. Start with one complete playable pass through Shadow, Mirrors, Back and Sleeping to prove stealth, hazard routing, the city reveal and the household payoff. Use the war map’s mission override for isolated development. Then carry the same systems through every supplied scene and test in campaign order without the override. The catalogue is in war-map order. Every stage row pairs the current default string with its proposed replacement. Arrows mean successive states. Show only the applicable phrase, resolve counters from live state and never show template braces. Dialogue and setting additions are proposals. Use the current code for exact parameters.

## Current build
Source snapshot of main at [7eb95b7](https://github.com/jsetza/Sportle/commit/7eb95b7ab6f3c01c3b2af82cb4789b683eed6418), the merge of the Sahrakai and surface-lighting update. Sportle package 0.1.0. SUNBOUND save format v1. This identifies repository content only. Deployment was not checked.

- Four acts, five worlds, 19 campaign missions, 92 campaign stages, 78 checkpoint stages, seven First Lessons and the separate Hollow Ring. The Broken Moon is above Veyra. The two Korvath missions visit different places.
- Ren Kaelor, heir of the Order of the Hollow Sun, escaped the locked Concord hall on the Pale Heron. The Order once witnessed treaties. The Meridian Throne controls Helion. Nahl Sefane speaks for the Thalari. Ilsabet Orrin taught Ren and turned the key. Keep Ren’s gender open. Reveal the signature at Dray’s Toll and the bargain only in the pits.
- Current route through Act I is Ashes → Horizon → Master → Shadow. Shadow opens both Mirrors and Back. Back alone gates Banners. Then Tempest → Sleeping → Caravan → Siege → Fleet → Furnace → Tide → Garden → Blades → Moon → Descent → Sovereign. On the war map label Back “Continue the campaign” and Mirrors “Optional • Reopen the daylight road”. Show the actual dependency even with every mission open.
- The nine Veyra regions below switch from Throne to free with completion. The war map also handles skills and blades. Standing tracks Thalari, Iron Caravan and Meridian Throne. Other worlds use authored mission spaces. Keep the roadmap’s Skyrake, Solar Wraith, recruitment, trials and free travel outside this pass.
- One to four players, each on a display at /sunbound, using a phone at /sunbound/phone or keyboard and mouse. Host controls campaign, story decisions and pause. Friends can revive one another. Their own unrelated checkpoint remains intact. Support full control and existing assisted Cinema play.
- Preserve Story, Warrior and Master. One mark per finished mission plus one for claiming the ring. Skills are Returning Edge, Long Breath, Sand Step, Second Sun, Hollow Heart, No Footprints, Stone Wrist and No Breath Wasted.
- Start with Mourning Star. Dusk Fang comes from Shadow, Sunbreaker from Banners, Twin Ember from Furnace, Hollow Moon from Moon and The Sovereign’s Edge from Sovereign. Keep the Sandglass, Long Noon, Sinkstone, Mirage, Flask and the Fractured Sight, Sunstep and Resonance disciplines.
- Optional echoes are the courier’s helmet, stone hand, broken sun, worn carving and water tally. Their saved IDs are helm, hand, sun, slab and tally. Keep them optional. Use a neutral line when a necessary memory is absent.

## The Helion guide
The current display gives the goal strong emphasis for about seven seconds in normal view or four in immersive view, including the fade. The small gold diamond requires distance over five metres and disappears when the HUD sees foes or the player rides. The existing goal may name a destination beyond a wall. The next useful action can be much closer.

1. Keep one short objective visible by default. Put a small, two-faceted turquoise Helion crystal with an ivory edge at the next reachable point. Give it a dark foot shadow, readable silhouette and distance. Inside interaction range fold it into the real prompt, a cut line, hold ring or button. A completed point splits once and settles into the surface. Use a static mark for reduced motion.
2. Point offscreen with a hollow edge shape and turn direction. When blocked, mark the approach, stair, side of cover, bridge or next landing. Use the appropriate walkable surface for Y, including decks and raised floors. Never paint a solid crystal through stone. Keep the destination name while showing the distance to the intermediate point. Label that distance “to cover” or “to stair” where needed.
3. Choose a stable target for each player, with progress shared by the party. Prefer a valid nearby interaction over a previously selected identical target. Remove completed, spent and invalid points immediately. Avoid oscillation between equally good targets. Never show a travel marker on a duel opponent. Preserve the objective during combat and use the boss bar, threat cues and separate revive icon.
4. Prioritize an immediate survival instruction, then an actionable interaction, a blocked requirement, then the next route point. Resume the interrupted task after danger. Hide guidance for a story choice, cutaway or automatic scene. Don’t suppress a timed Act prompt under cinematic bars, especially the crash lever.
5. Guided is the suggested default for new players. Subtle retains the current quieter feel and clue-first puzzles. Off keeps essential input and danger warnings. Preserve existing immersive preferences on upgrade. Offer a remappable “Show route” action on the display and phone. After 12 s without progress in a noncombat navigation state, name the landmark. After 25 s highlight the nearest safe turn. Suppress during dialogue, aiming, deliberate stealth, pausing or waiting out hazards. Never move the player or auto-select a choice.
6. Use the selected controls. Default Act is E or the phone button. A phone choice uses two cuts to the same side. Keyboard uses arrows and Enter. Localize the hint through the existing binding helpers. Supply text and shape alongside colour, captions for sound cues, and an optional light haptic for arrival only.

## Camera and objective cues
Every mission has a three-shot direction below. Unless timed separately, use the first quarter for a human detail, middle half for the landscape and last quarter for the next action. Make each shot with in-engine geometry, smooth restrained motion, a steady horizon, no forced roll and no change to the player’s actual yaw. Use a cut across matching shapes for long distances. Collision-check the path and prewarm what will be seen. A blocked shot falls back to a safe still or straight to play.

- At a fresh mission start hold simulation before its first active tick. For an interior reveal only enter the hold at a safe authored transition. Keep connections, pause and loss handling alive. Freeze AI, damage, timers, detection, physics, stamina, attacks, subtitles, objective progress, run time and checkpoint writes. Animate only presentation effects on a separate clock. Merge the location card into the shot. Resume the correct current view, hand, FOV and controls, with the first actionable target in frame or direction indicated. Consume the skip and clear stale attack input.
- The exception is back.arrive. Choreograph the new camera over the existing automatic first nine seconds. Keep the scene’s motion, dialogue and dismount running. Skip restores player view and safely advances to the existing dismount transition once, accounting for lost scene time consistently. Never freeze the ride while it still needs steering.
- In solo a deliberate movement, cut or Skip dismisses a reveal. Ignore sensor drift. In a party the host starts and ends a shared hold. Each guest can cut locally to a stationary player view with a short countdown. Server expiry prevents an abandoned wait. Rejoining clients receive the remaining time. Pause or host loss suspends the reveal clock. A guest never starts or ends the shared hold. Respect camera frequency, reduced motion and photo/replay modes. Off uses no solo hold. Never replay a flyover on death, checkpoint continue or ordinary reconnect.
- For secondary objectives show a 0.6 s in-world cue without stealing control. In Shadow a chain drops and the next one catches reflected light. In Sleeping each collar ticks as a distant tap opens. In Furnace steam outlines the King. After the last seal the crystal extinguishes. Never stop a live timer, danger window or fight for these cues.
- Fit new dialogue into a quiet slot or replace a conflicting caption. Keep essential facts, reward timings and prompts. Allow roughly a second plus one second per three spoken words. Where a scene is too short, move the exchange into a safe approach or an optional linger. Never stack subtitles. On skip, make indispensable instructions available in the objective log. Give new lines to existing caption and sound systems.

## Landscape and civilian direction
Use original Aurean Expanse architecture. Veyra’s two suns cast long offset shadows across eroded sediment, plateaus and canyons. Thalari houses occupy the shaded side of what survives erosion. A family leaves mismatched repairs, a patched wind screen, a bowl catching condensation. The Throne can afford to waste shade. Give it vastly oversized thresholds, narrow openings, seamless obsidian planes and huge empty setbacks. Later worlds follow their own materials and weather. Avoid importing another franchise’s silhouettes, characters, terminology or scenes.

Build one landmark visible from far away, one middle-distance working neighbourhood and one close human action for each populated site. Give civilians a job, a response to danger and an after-state tied to real mission flags. Make shelters and routes physically credible. Keep noncombatants outside attack, targeting, collision and escort logic. Use silhouettes and static clustered geometry in the distance. Pool nearby animated figures, cull occluded groups and remove far activity first on low quality. Keep route cues, hazard edges and consequential gestures at all quality levels.

## Character continuity
Seli and Iven are proposed names and relationships, as are Low Kiln and Spindle Row. Seli is the existing Teshin keeper, Iven one of the existing captives. Track the cup, height marks, three cut directions and hinge through props and saved facts. When played out of sequence, use neutral role names and skip unearned memories. The host’s run supplies shared story facts. No relationship meter, extra collectible requirement or ninth decision.

- oath • return or claim changes Nahl’s posture at the banner and her words at the palace. Preserve the existing ally calculation and bonus mark.
- water • thalari or caravan changes how Iven accounts for the cans. Preserve the existing support and healing differences.
- garrison • mercy or fear changes the door markings. At the siege show a returned soldier pointing out a home or a family covering its address, respectively.
- governor • trial or blade changes what the clerk asks Ren to save aboard the flagship.
- names • keep or release changes the receiver lights and the existing dawn memory.
- teacher • spare or end changes who recognizes the seals. Never let a dead teacher speak live.
- crown and people • retain the four exact outcomes below. Give both inputs equal weight and leave time for the consequences of the first answer to register.

## Four final images
Keep endingOf and the existing title cards. Stage each image as part of dawn. Match the first cup at Teshin if that visit is in the save. Otherwise establish the cup in the final hall as an ordinary household object.

- break + free • THE OPEN SKY. Two people argue over where to put the first public bench. Seli takes the end Ren is holding and asks for room. Ren steps back. Three conversations start at once.
- break + bind • THE HOLLOW FLAME. Ren steps past the broken chair. Every person in the square takes the same step. Ren hesitates. So do they. A cup sits untouched until Ren lifts theirs.
- take + free • THE CROWNED EXILE. The council carries stools into a circle below the throne. Ren drags the chair forward. It is bolted down. Nahl slides an ordinary stool into the gap.
- take + bind • THE NEW SUN. Five streets open their shutters at precisely the same moment. At Teshin, a hand reaches to turn over a cup and stops until a bell sounds. Cut on porcelain touching stone.

---

## Veyra / current war map

Region coordinates are map pins. Use the individual mission geometry for gameplay. Coordinates in diagrams and lists are X, Z, rounded to 0.1. Local offsets use the named origin. Connections indicate a sequence or jump graph, never a collision-tested walkable path.

- Southern Sand Ocean (30, -330) • Where the Pale Heron fell. Freed by From the Ashes.
- The Caravan Road (2000, 900) • Every litre and every letter on Veyra goes by it. Freed by The Moving Horizon.
- Thalari Stones (-2100, 760) • Older than the Throne. Older than the well. Freed by A Blade Without a Master.
- Dray's Toll (2350, -620) • The Throne's hand on the water. Freed by The Governor's Shadow.
- The Field of Mirrors (1100, -420) • A road, until they lit it. Freed by The Field of Mirrors.
- The Deep Sand (-2300, -1500) • Nobody holds it. It lets some people pass. Freed by The Back of a God.
- Sael Gate (-4692, -2480) • The line before the city. Freed by The Three Banners.
- Karn Obol (1500, -2300) • Governor Vashkar's black fortress. Freed by The Siege of Veyra.
- Sael Ombra (-6300, -2500) • Forty thousand people under one roof of ships. Freed by Beneath the Sleeping City.

---

## 01 / From the Ashes — The empty seat

ACT I · EXILE • VEYRA / THE SOUTHERN SAND OCEAN / 17 DAYS AFTER THE FALL OF THE ORDER

### Current build

ashes • Survival and a duel • Campaign start

“Fall. Wake. Find the blade. Learn who was sent to make sure.”

Wreck (0, 0) → arch (40, −190) → temple (30, −430). Keep the interactive crash, Harrow Veil and the Sahrakai swallowing the wreck. Sandglass and Flask unlock here.

Map anchors • World • Pale Heron (0, 0) · Lander (58, -96) · Arch (40, -190) · Statue (-88, -292) · Temple (30, -430)

### Proposed mission revision

Change the patrol opening to show the lander’s moving shadow before any soldier fires. On the temple platform, switch from travel guidance to a nearby pursuer if one blocks the duel. Test approaching at the right X/Z while still below the steps.

### Environment prompt

Carve the Southern Sand Ocean into two shelves of rust sandstone. Give the lower shelf a scalloped lip casting a second, narrower shadow. Cut a clean sightline through a natural keyhole toward the arch. Leave the wreck’s entire collapse footprint clear. Two salvage workers on the skyline lower their flag when the search ship arrives.

### Camera / supplies · on the first exit through the hull · 6 s

1. A strip of seat webbing snaps in the open hull. Pull backward through the breach.
2. Rise past torn plating. Four separate trails of debris interrupt the sand. A distant arch frames the temple.
3. Drop behind Ren’s shoulder. Hold on a glint in the nearest reachable debris pile, then match the player’s view.

### Character scene

While searching, Ren finds the courier’s empty seat with a second harness fastened around a parcel. If the helmet echo has played, Ren unclips the courier’s nameplate. Otherwise leave the nameplate in place and let the torn strap carry the image.

> REN, after the helmet echo / “I thought you were taking me somewhere safe.”
>
> REN, after the wreck goes under, replacing the last thought / “I’ll tell them you came back for me.” Without the echo retain the original resolve.

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| fall | fall | Hold on | Brace for impact → Pull the ballast lever | Show Act only in the existing 17.5–25.5 s window. Retire it on use or timeout. |
| wake | fall | Find Mourning Star | Take Mourning Star | Hilt inside the wreck once movement returns. |
| blade | fall | Match the blade | Match your grip | Use the phone’s Recentre prompt or the keyboard interaction. No travel marker. |
| cut | cut | Cut a way out | Slash cables → Cut down through the strut → Cut sideways through the hull → Step outside | Trace the next intact obstruction, then the opening. |
| supplies | supplies | Search the wreckage | Collect the four supplies · {n}/4 | Name the nearest reachable unclaimed Sandglass, water skins, Helion cell or field salve. |
| patrol | patrol | Survive the search party | Survive the landing party → Defeat the duelist and remaining troops | Threat direction, never a pickup crystal on an enemy. |
| cross | cross | Reach the ruined temple | Pass under the arch → Climb the temple steps → Clear nearby pursuers | Gate, stairs, then platform. Only show the last instruction if blocked. |
| boss | boss | Defeat Harrow Veil | Defeat Harrow Veil | Boss bar and attack tells take priority. |
| swallow | boss | Do not move | Stay on the temple stone | Outline the safe platform through danger. Dismiss once safe. No objective on the wreck. |

---

## 02 / The Moving Horizon — A cup set aside

ACT I · EXILE • VEYRA / THE CARAVAN ROAD / 21 DAYS AFTER THE FALL OF THE ORDER

### Current build

horizon • A race • Opens after From the Ashes

“Medicine for a cut-off well. A Drift Sled. A storm that does not care.”

Caravan camp (900, 520) → Teshin well (3290, 1370). Drift Sled, 13 gates, base clock 98 s. Good pass adds 0.6 s, missed lamps cost 3 s. Long Noon follows delivery.

Map anchors • World • Sled (900, 520) · Gate 1 (1122.1, 621.8) · Gate 2 (1326.7, 666.1) · Gate 3 (1504, 635.1) · Gate 4 (1657.2, 572.2) · Gate 5 (1800.4, 547.6) · Gate 6 (1952.2, 605.5) · Gate 7 (2127.5, 733.9) · Gate 8 (2330.1, 879.6) · Gate 9 (2551.5, 993.2) · Gate 10 (2774.3, 1066.5) · Gate 11 (2980.6, 1132.9) · Gate 12 (3160.1, 1231.4) · Gate 13 (3260.7, 1316.2) · Teshin (3290, 1370)

### Proposed mission revision

After the handoff, split required delivery from the optional shooting lesson. During the race never turn the camera toward Teshin. Test a missed gate and a player who walks straight past the jugs.

### Environment prompt

Build a high road between flat-topped ochre mesas with a wind-cut slot at the midpoint. Teshin is a stepped bowl of lime-plastered homes, sunken courtyards and reed shades. Porters cross the rear lane, an awning unfurls at the well. Keep posts, boulders and the race line readable against pale sand.

### Camera / mount · before the sled is usable · 6 s

1. At Teshin, a keeper turns an empty cup upside down on a blue cloth.
2. Match cut from its circular foot to a lamp ring. Fly backwards past two gates, catching a glimpse of the storm in the gap.
3. A caravan hand ties the medicine to the sled with the same blue cloth. Rest on the saddle.

### Character scene

Give the existing Teshin well-keeper a name, Seli. She counts doses before thanking Ren. On delivery, change the first empty cup to upright. Leave one inverted at the edge of the cloth. Let players notice it while they try Long Noon.

> SELI, on handoff / “Eight. Nine. You kept every bottle whole.”
>
> REN / “That cup?”
>
> SELI / “My brother’s. They took him to Dray’s.”

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| mount | mount | Take the Drift Sled | Mount the medicine sled | Saddle, then first lamps at handoff. |
| run | run | Reach the well before the storm | Steer between the lamps · {n}/13 | Each rider’s next gate. Flash the time change once, then advance even on a counted miss. |
| arrive | run | Deliver the medicine | Give Seli the medicine → Try Long Noon or say goodbye | Well first. Mark jugs as optional and show goodbye only when available. Preserve auto-finish. |

---

## 03 / A Blade Without a Master — A question left open

ACT I · EXILE • VEYRA / THE THALARI STONES / 33 DAYS AFTER THE FALL OF THE ORDER

### Current build

master • Exploration, a duel, an oath • Opens after The Moving Horizon

“The Thalari have heard of you. They would like to know if it is true.”

Thalari Stones (−2100, 760). Three carved slabs, the ring, Nahl Sefane’s three phases, oath. Sinkstone becomes available. Return gains support, claim awards one extra mark.

Map anchors • World • Arrival (-2084, 966) · Stone I (-2046, 902) · Stone II (-2166, 862) · Stone III (-2092, 806) · Ring (-2100, 760)

### Proposed mission revision

The crystal moves to whichever intact slab the player approaches. Use the actual groove angle. On a wrong stroke, animate a grain of sand running down the groove once. Test taking the far stone first and both oath paths.

### Environment prompt

Build an inhabited cliff face of thin red strata split by three vertical fissures. Suspend narrow drying racks between doorways. Give each stone a different silhouette, a lintel, a needle, a split fin. Keep the ring’s floor empty. At a cut, the mason stops work and someone higher up repeats the motion with a wooden practice blade.

### Camera / stones · on arrival · 5 s

1. A mason sweeps red grit out of a horizontal score.
2. Circle a half-buried amphitheatre just far enough to see the next two stones step down toward the ring.
3. Flatten the perspective until the first groove reads as a stroke. Return to the approach, keeping that stone in frame.

### Character scene

Keep the stones’ questions about teacher, service and desire. On the third answer let a child try the same stroke badly. Nahl corrects the child with the outside of her empty hand. Ren recognizes the familiar gesture. During the oath she offers the hilt without looking away.

> NAHL / “You waited for me to say you’d done it right.”
>
> REN / “I still do that.”
>
> NAHL, return / “Then tomorrow you teach.” Claim / “Then tomorrow you teach yourself.”

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| stones | stones | Answer the three stones | Cut along each carved line · {n}/3 | Any uncut slab. Trace its line in world space. |
| circle | circle | Enter the ring | Enter Nahl’s ring | Ring entrance, then centre. |
| nahl | nahl | Stand against Nahl Sefane | Defeat Nahl with the blade | No gun hint in the ring. Keep phase tells. |
| oath | oath | Answer with the blade | Return Nahl’s blade or claim the ring | Show both consequences equally and confirm the chosen side. |

---

## 04 / The Governor's Shadow — The count

ACT I · EXILE • VEYRA / DRAY'S TOLL / 47 DAYS AFTER THE FALL OF THE ORDER

### Current build

shadow • Stealth, a rescue, an assassination • Opens after A Blade Without a Master

“One tollhouse, one castellan, one signature. Go in quietly.”

Dray’s Toll (2350, −620). Broken east wall, three cells, Dray’s terrace, signed order naming I. Orrin, keys to nine wells, escape. Mirage seeds on the terrace.

Map anchors • TOLL offsets • Watch (88, 46) · East gap (28, 5.5) · Cell 1 (20.4, -18.5) · Cell 2 (20.4, -11.5) · Cell 3 (20.4, -4.5) · Order (2, -23) · Escape (96, 30)

### Proposed mission revision

Let the lamps teach stealth by their moving shadows. Route out through the breach and then to the actual escape radius, even when guards pursue. Check a loud entry, a silent kill, a ledger restart and both water choices.

### Environment prompt

Wedge a dark tax office across a narrow gypsum gorge. Above its brass scales, carve deep square windows that seem to look down into the queue. Across the gorge, families eat in shallow chalk alcoves. During alarm they pinch their lights out in sequence. Only real stealth lamps may illuminate gameplay space.

### Camera / watch · before detection starts · 7 s

1. A guard sweeps a shuttered lamp across the front road. The beam dies at a black wall.
2. Slide sideways behind a rooftop laundry line. Through the gap, see three chain shadows and a pen scratching high above them.
3. Descend outside the broken east wall. The nearest loose cloth points into the breach.

### Character scene

Seli’s brother Iven is the last of the three keepers to speak, regardless of rescue order. A matching strip of blue cloth identifies him. He turns to cut another chain, finds everyone free and runs for the breach. On the terrace keep the original three lines and the silence around Orrin’s signature.

> IVEN, replacing the last rescue line / “Seli still saves me a cup? …Dray’s on the terrace.”
>
> REN, after the keys are sworn / “I signed things for her too.”
>
> If Teshin was skipped, use “I’m Iven. Dray’s on the terrace.”

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| watch | watch | Find a way into the tollhouse | Slip through the broken east wall | Guide through the gap. Accept any valid entry. Suggest sheathing only while unseen. |
| cells | cells | Cut the well-keepers free | Cut the three sets of chains · {n}/3 | Nearest remaining cell, then its chain. |
| mark | mark | End Castellan Dray | Find Dray on the terrace → Defeat Dray | Stair or approach first. Show the sheathed attack hint only when eligible. |
| ledger | ledger | Take the signed order | Read the signed order → Choose who holds the wells | Paper, separate from optional seeds. After the reading offer Thalari or Iron Caravan. |
| out | out | Get clear of the walls | Leave the compound → Reach the rocks beyond the wall | East opening, then the escape area near (2446, −590). Keep it through combat. |

---

## 05 / The Field of Mirrors — The first crossing

ACT II · UPRISING • VEYRA / THE FIELD OF MIRRORS / 55 DAYS AFTER THE FALL OF THE ORDER

### Current build

mirrors • Marksmanship, shade to shade, a giant eye • Opens after The Governor's Shadow

“A tower that burns whatever crosses the road by day. Its glass was stolen from your order.”

Field centre (1700, −620). Four lookouts, three great mirrors, three lenses. This branch and The Back of a God both open after Shadow. Mirrors is optional.

Map anchors • FIELD offsets • Ridge start (-15, 158) · Post 1 (-44, 47) · Post 2 (-6, 55) · Post 3 (30, 50) · Post 4 (62, 38) · Rope 1 (-44.7, 13.3) · Rope 2 (41, -3.5) · Rope 3 (-6, -6.5) · Tower (0, -60)

### Proposed mission revision

In glare, mark a shaded stopping place before exposing the rope. Teach the first safe crossing without stopping the beam in mid-sweep. Test alarm on the ridge and a player who shoots the eye while it is shut.

### Environment prompt

Split the plain into matte white salt pans and burned circular tracks. Far beyond the beam, build a glassworkers’ town called Low Kiln with chimneys like stacks of uneven plates. Keep every functional shadow true to the beam solver. A handcart waits behind the last safe ridge until dusk.

### Camera / ridge · before exposure · 6 s

1. From the cool side of a stranded wagon, watch a coin of sunlight crawl up a wheel.
2. Crane up to reveal the black scorch strip, then track its edge to a rope and the great mirror it restrains.
3. Cut to the ridge behind Ren. The first lookout crosses the sightline. Leave the eye high in the distance.

### Character scene

At dusk an old glazier rolls the cart into the road. His daughter steps into the sun before him. He calls her back, realizes what he is doing and lowers his hand. If this mission is complete, show his cart again at the caravan. No later gate depends on him.

> GLAZIER / “Back in the shade!”
>
> DAUGHTER, waiting / “How far can I go?”
>
> GLAZIER / “I don’t know. Let’s see.”

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| ridge | ridge | Put out the lookouts | Eliminate the four lookouts · {n}/4 | Track only remaining post guards. If alarmed, keep the count and show cover. |
| glare | glare | Turn its mirrors on the tower | Reach shade → Cut a great mirror’s rope · {n}/3 | Verified cover, then the tie point. Never the reflective face. |
| eye | eye | Break the eye | Take cover → Hit the open eye · {n}/3 | Switch with the lens state. Aim at eye height. Allow reflected light or Long Noon. |
| dusk | eye | Watch it go dark | Watch the road reopen | Automatic. Clear icons and let the cart cross. |

---

## 06 / The Back of a God — Forty thousand windows

ACT II · UPRISING • VEYRA / THE DEEP SAND / 63 DAYS AFTER THE FALL OF THE ORDER

### Current build

back • Taming and riding the Sahrakai • Opens after The Governor's Shadow

“No army crosses the deep sand. So do not cross it as an army.”

Drum (−1000, −1200) → ridePoint(0) → 4.3 km route toward Sael Ombra. Four beats, 38 s sprint, two anchors, black rocks, bridge, storm, gunship, crest. Keep the rebuilt Sahrakai.

Map anchors • World • Drum (-1000, -1200) · Board (-1150, -1250) · Fins (-1726.1, -1495.9) · Bridge (-2842, -1728.7) · Storm (-3589.5, -1806.1) · Gunship (-4520.4, -2196.2) · Crest (-5018.5, -2385) · City site (-6236.8, -2552.7)

### Proposed mission revision

Use the ride’s timing rings as the crystal’s outline. In the ravine show the single viable lane early enough to steer, with lateral correction relative to the rider. Test a missed beat, a missed anchor, wrong lane and retry at guns. The arrival uses the running scene clock.

### Environment prompt

Shape the Deep Sand as a sea broken by inverted black fins. One right-of-centre sand bridge survives the ravine. At the crest hide the lower city until the final rise. Build Sael Ombra from grounded ship keels spanning a cliff bowl, counterweight lifts, smoke vents and hundreds of recessed window dots. The creature stays the largest moving form.

### Camera / arrive · replace the first 9 s of the existing reveal after the crest · 9 s

1. 0–2 s. Stay inches above one ridge of the Sahrakai. The foreground falls away, exposing a line of light under rock.
2. 2–6 s. Match cut to beneath the hull roof of Sael Ombra. Orbit a ship’s broken bow, revealing an entire town stacked inside its shadow. A cook reaches up to relight an oven.
3. 6–9 s. A child opens a shutter. Match the bright rectangle to the distant city seen from the saddle. Return before the existing dismount.

### Character scene

When the rider releases the anchors, the animal turns slightly toward the empty sand. Nahl admits she was afraid. Put a breath between her admission and Ren’s answer. Keep the city title and population. Do not play a second flyover on dismount.

> NAHL, over the roof / “Forty thousand people. I used to know which window was ours.”
>
> REN, on the ground / “Used to?”
>
> NAHL / “They moved us when they shut the water off.”

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| prepare | prepare | Set the pulse drum | Set the pulse drum on the stone | Drum site. Frame the tall stone beyond it. |
| call | call | Strike the drum on the pulse | Strike as the ring closes · {n}/4 | Use the real hit count, including lost beats. Give early or late feedback. |
| sprint | sprint | Run to the standing stone | Sprint to the standing stone · {s}s | ridePoint(0), not the moving ridge. |
| board | board | Place both anchors | Strike on each closing ring · {n}/2 anchors | No travel arrow. Mark the next anchor window. |
| rocks | rocks | Steer between the black rocks | Steer through the black fins | Guide to the next open lane, preserving trust feedback. |
| ravine | ravine | Cross where the sand still holds | Cross the narrow sand bridge | Project RAVINE.gap relative to the current lane. |
| storm | storm | Hold the creature through the storm | Lean against the wind | Show drift and the corrective side. |
| guns | guns | Turn aside the gunship's fire | Guard when the gunship flashes | Prioritize the bolt cue. Allow the existing ranged counter. |
| crest | crest | Ride to the crest | Ride over the last dune | Mark the crest until the reveal begins. |
| arrive | crest | Let it go | Let the Sahrakai go | Automatic dismount. No extra input. |

---

## 07 / The Three Banners — The wrong side of the wall

ACT II · UPRISING • VEYRA / SAEL GATE / 71 DAYS AFTER THE FALL OF THE ORDER

### Current build

banners • A ride to battle, allies, a warlord • Opens after The Back of a God

“It carries you now. Land behind their line, and take the gate before the city.”

Sael Gate, ridePoint(LINE.s, LINE.gap) → SAEL and BANNERS. Red lamps, three captures, Orune, garrison choice. Hold within 8 m for 13, 14 and 17 uncontested seconds. Sunbreaker unlocks.

Map anchors • SAEL offsets · after breach • Approach (50, 36) · Banner 1 (30, 22) · Banner 2 (6, -30) · Banner 3 (-26, 6) · Arena (0, 0)

### Proposed mission revision

Give each court a visible capture boundary made from sewn cloth. Stop filling when contested, visibly unravel outside it, and mark the last contesting guard. Test all three captures without kills outside the boundary being mistaken for progress.

### Environment prompt

Stack black basalt blocks against a long blue-grey escarpment. Behind the military facade reveal three lived-in courts, a bread oven, a rope lift and a half-finished house with an exposed staircase. Change the skyline at each banner. Keep all civilian routes behind masonry away from the breach.

### Camera / saddle · before forward motion · 5 s

1. Follow a red pennant over the parapet. Below it, a family passes bundles through a hatch.
2. Track along a monumental wall. Every solid buttress fills the frame until two red lamps appear together on an unbraced seam.
3. Cut back to the animal facing the pair. The crystal brackets both lamps as one opening.

### Character scene

An ally knots the first banner upside down. Nahl fixes it if the blade was returned. If claimed, the ally quietly fixes it alone. At the third court Orune’s sergeant recognizes a door bearing a child’s height marks. Stage the surrender at that door.

> SERGEANT / “That last mark was mine.”
>
> NAHL, mercy / “Show us which doors are homes.”
>
> NAHL, fear / “They’ve started painting over the names.”

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| saddle | saddle | Ride to the Throne's line | Steer between the red lamps | Weak wall seam, then fade before impact resolves. |
| first | first | Take the first banner | Cut the standard → Stay inside the cloth ring | Show hold %, contested or return. Use the oven as landmark. |
| second | second | Take the second banner | Take the lift court → Cut and hold | Mark shielded contesters inside the ring. Recover the same progress display. |
| third | third | Hold the third banner | Take the unfinished house court → Cut and hold | Keep the ring visible under fire. Warn if only one ally is still standing. Friend revival uses a separate sign. |
| marshal | marshal | Defeat Marshal Orune | Defeat Marshal Orune | Boss stance and phase cues. |
| garrison | garrison | Answer with the blade | Release the soldiers or make an example of them | Show mercy and fear without a recommended answer. |

---

## 08 / Into the Black Storm — A room without wind

ACT II · UPRISING • VEYRA / THE BLACK STORM / 78 DAYS AFTER THE FALL OF THE ORDER

### Current build

tempest • Shelter to shelter, a machine to unmake • Opens after The Three Banners

“The storm between you and the city never moves. Somebody built it.”

Storm (−900, −2900). Gust cycle of 7.5 s calm, 1.8 s warning, 4.2 s blow. Reach the approach marker, cut three stays, clear resistance, enter the hollow, defeat the keepers and cut the heart.

Map anchors • Storm offsets • Start (0, 91) · Approach (-8, 11) · Mast 1 (-33, -15) · Mast 2 (35, -23) · Mast 3 (2, -38) · Heart (0, -78) · Outlook (0, -92)

### Proposed mission revision

Replace the first vague mast instruction with a safe intermediate destination. If the player cannot cross before the blow, show the protected side and a countdown. Test leaving cover on the warning frame and cutting the third mast with enemies still alive.

### Environment prompt

Stand broken ribs of petrified coral in a basalt slot canyon. The windward surface is polished to a silver edge, the lee is thick with red dust. Build a survey hamlet in the undercuts, its windows plugged with round wool pads. Surveyors pull the pads inward when the machine stops. Keep shelter coverage identical to the wind test.

### Camera / shelter · before the gust clock starts advancing · 5 s

1. Hold behind a rib with a strip of wool hanging slack.
2. Rise over its edge into a horizontal torrent of grit. Three mast tips emerge for a moment through the black.
3. Slip down the sheltered side to frame the first safe pocket. Match the live gust phase on return.

### Character scene

Nahl has been navigating by the pitches of three wires strung across the canyon as a child. Each mast removes one harsh overtone. In the sudden quiet she tries to whistle the remaining note and misses. Ren finishes it. Show the shrinking wire vibration for deaf players.

> NAHL, after the heart / “We’d race home before the high one stopped ringing.”
>
> REN / “Which way?”
>
> NAHL / “I can see it from here.”

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| shelter | shelter | Reach the first mast between gusts | Wait behind the rib → Cross to the next shelter | Protected point, then local (−8, 11). No mast cut yet. |
| masts | masts | Cut down the storm's masts | Cut the three mast stays · {n}/3 → Clear the remaining guards | One reachable stay via shelter. Use the server’s remaining enemy condition. |
| hollow | hollow | Get inside the storm | Enter the still centre → Defeat both keepers → Cut the heart | Circle edge, threats, then exposed core. Stop marking the core when cut. |
| clearing | hollow | Listen | Look toward the city | Optional overlook. End on arrival or the existing timeout. |

---

## 09 / Beneath the Sleeping City — The fourth tap

ACT II · UPRISING • VEYRA / THE CISTERNS OF SAEL OMBRA / 84 DAYS AFTER THE FALL OF THE ORDER

### Current build

sleeping • Stealth in the dark, three valves • Opens after Into the Black Storm

“Forty thousand people are thirsty over a full cistern. Go in under them.”

Sael Ombra cistern (−7100, −700). Entry, three noisy valves, watch captain, exit stair. A valve alerts nearby unaware patrols within 17 m. The captain’s key is automatic.

Map anchors • Cistern offsets • Start (0, 34) · Entry (-6, 14) · Wheel 1 (-23.6, 18) · Wheel 2 (23.6, 0) · Wheel 3 (-23.6, -21) · Captain spawn (10, -26) · Stair (20, -33)

### Proposed mission revision

Turn valve noise into a readable action. As each wheel turns, pulse the collar, let guards investigate, then point to cover if threatened. At the top add a short playable landing contiguous with the exit. Stage the exchange there, with an immediate exit available. Test a stealth run, alarm and a player searching for a dropped key.

### Environment prompt

Hollow out a blue-black limestone sink beneath a city of salvaged ships. Riveted ribs carry an upside-down street of kitchens. Give each pipe a fired-clay collar bearing a distinct stamp, a hand, a grain stalk, a fish. Through narrow grates show the corresponding house filling its basin. Keep the stealth lanes dark.

### Camera / descend · before the patrols move · 7 s

1. A child opens a dry tap above a basin. The parent beneath it keeps washing with a rag.
2. Follow the pipe down the outside of the house. Match cut across a dark flange into a cavern full of water. Three branch pipes climb into the ceiling.
3. Track the first branch back toward the entry walkway. Return on the dry lip before the descent.

### Character scene

Each opened valve changes a household overhead. First a hand rinses flour away, then a wet rag unfurls, then water runs into an unattended bucket. On the stair Nahl recognizes the third kitchen. A family she has never seen lives there now. She stops Ren from knocking.

> NAHL / “My father put that hook up too high. Had to stand on a pan.”
>
> REN / “Shall I knock?”
>
> NAHL / “No. They’ve just got the little one down.”

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| descend | descend | Go down into the cisterns | Enter the lower cistern | Dry walkway to local (−6, 14). |
| valves | valves | Open the three valves | Open a valve → Slip into cover · {n}/3 | Use Act on each wheel. Offer a safe recess after a turn if patrols are closing. Moving away is advice. |
| captain | captain | Take the captain's key | Defeat the watch captain → Key secured | Mark the captain’s approach. No loose key pickup. |
| stair | captain | Climb to the city | Climb the exit stair | Local (20, −33). Trigger the landing and let the player leave. |

---

## 10 / The Iron Caravan — What the wheels cost

ACT II · UPRISING • VEYRA / THE LONG ROAD NORTH / 91 DAYS AFTER THE FALL OF THE ORDER

### Current build

caravan • Walk with the hauler and keep it alive • Opens after Beneath the Sleeping City

“One hauler, nine wells of water, one road. Everybody wants it stopped.”

Road (2500, −1750). Escort within 17 m, three barricades at road distances 74, 122, 158. Axle stop at 205. Repair requires 34 s nearby plus three waves. Surviving riflemen drain hull.

Map anchors • Road offsets • Road start (0, 128) · Bar 1 (-3, 60.1) · Bar 2 (1.7, 15.8) · Bar 3 (1.4, -18.4) · Axle (12.9, -61.9) · Road end (0, -132)

### Proposed mission revision

Replace a static escort diamond with a band beside the wheel. When the player leaves range, freeze the fill and explain why. If full and still stuck, point to outstanding attackers. Test walking ahead, returning, and finishing repair before the last wave.

### Environment prompt

Cut a switchback through stacked red shale and chalk. On the cliff opposite, assemble Spindle Row, a line of houses that lower water cans on pulley ropes. One family has joined three short ropes with bright knots. As the vehicle passes, each can rises in turn. Keep the road width, enemy entries and moving collision clear.

### Camera / depart · before escort activation · 6 s

1. Start inside a wooden wheel as grease squeezes around the pin.
2. Rise vertically. The road bends between shelves of red rock, and a barricade cuts a hard straight line across it.
3. Descend beside the hauler. The driver taps the rail where Ren should walk.

### Character scene

Put Iven on the running board. He makes a spare axle pin out of the iron from his chain. Under Thalari custody he checks a household list for anyone missed. Under Caravan custody he weighs every sealed can and breaks a seal to top up a short measure. Show the optional glazier cart at the siding only if Mirrors is complete.

> IVEN, during repair / “Hold this end.”
>
> REN / “That was on your wrist.”
>
> IVEN / “Fits better here.”
>
> If Shadow was skipped, use a driver and an ordinary pin.

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| depart | depart | Meet the hauler | Meet the driver at the hauler | Approach the running board. |
| haul | haul | Walk with the hauler | Walk beside the hauler → Cut the roadblock → Return to the wheel | Prioritize the blocking bar when close. At the axle stop clear surviving attackers. |
| stuck | stuck | Hold while they mend the axle | Stay close for repairs · {pct}% → Finish the attackers | Return if nobody is nearby. Show hull and repair separately. |
| home | home | Bring it in | Escort the hauler into Spindle Row | Keep the moving flank as target until the existing arrival trigger. |

---

## 11 / The Siege of Veyra — A price in stone

ACT II · UPRISING • VEYRA / KARN OBOL / 98 DAYS AFTER THE FALL OF THE ORDER

### Current build

siege • A siege, a governor, a verdict • Opens after The Iron Caravan

“Karn Obol has never been taken. It has never been asked by everyone at once.”

Karn Obol, siege origin (1500, −1990), distinct from the regional pin. Field approach, two chains, three waves, Oren Vashkar with phase-two reinforcements, verdict.

Map anchors • Obol offsets • Start (0, 72) · Approach (0, 26) · West chain (-23, 20.5) · East chain (23, 20.5) · Court (0, -30)

### Proposed mission revision

On the field, show which condition still blocks the advance. Keep the chain preview until the yard opens. During the verdict lay the rod beside the governor without directing a choice. Verify both verdicts in the fleet scene.

### Environment prompt

Cut Karn Obol into one block of dark volcanic rock on an elevated plateau. Express power through absence of joints. At its foot pack cramped brick registries and thin balconies into the drainage grooves. Behind thick parapets clerks pass ledgers hand to hand. Keep both chain housings pale and equally visible.

### Camera / field · before the riflemen engage · 7 s

1. An ivory measuring rod is lifted from a doorway by a clerk.
2. Follow identical marks up an impossibly high retaining wall. The fortress is a black dam above worker housing. Split the frame between two taut chains.
3. Drop to the first covered approach. Let the allied column pass on either side of the lens.

### Character scene

The measuring rod records the price of a household’s water in days of labour. A clerk recognizes Vashkar’s hand on it. At the verdict the clerk is already writing. If the wells judge, the clerk sets out a second stool. If Ren kills him, the clerk turns the page over and starts a new list.

> CLERK / “I’ll need his name.”
>
> REN / “Everyone knows his name.”
>
> CLERK / “So did everyone who erased yours.”

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| field | field | Cross the killing ground | Reach the gate approach → Thin the field guard | Match the approach radius and remaining field guard check. Distinguish wall fire. |
| winches | winches | Cut the gate's chains | Cut both gate chains · {n}/2 → Gate falling | Left or right winch, then clear the prompt. |
| yard | yard | Hold the yard | Enter the yard → Survive the assault · {wave}/3 | Court entry, then wave threats. |
| vashkar | vashkar | Defeat Governor Vashkar | Defeat Governor Vashkar | Keep him primary when reinforcements arrive. |
| verdict | verdict | Answer with the blade | Send Vashkar to the wells or end it here | Trial or blade. No recommendation. |

---

## 12 / The First Fleet — The same wheel

ACT II · UPRISING • THE SKY OVER VEYRA / THE FLAGSHIP MERIDIAN DAWN / 99 DAYS AFTER THE FALL OF THE ORDER

### Current build

fleet • Boarding a flagship against the clock • Opens after The Siege of Veyra

“Helion's answer is already in the air. It will be over the city by morning.”

Meridian Dawn deck (9000, −6000). Forward deck must be occupied and cleared. Engines start a 190 s clock. Three cores, bridge assault and helm interaction.

Map anchors • Fleet offsets • Start (0, 76) · Muster (-7, 32) · Core 1 (-31, 26) · Core 2 (31, -2) · Core 3 (-31, -30) · Bridge (0, -56) · Helm (0, -70)

### Proposed mission revision

Preserve the full timer by placing every camera beat before engine activation. After boarding, explicitly send a player who fought from afar back to the marked deck. Test taking the engines in reverse order and falling from a wing.

### Environment prompt

Build the sky above Veyra in distinct altitude layers, city shadow under a split cloud shelf, ochre plateau beyond, chain of darker escorts above. Add an exposed galley behind reinforced glass. As each engine goes dark, its exhaust dwindles and one galley light switches to battery amber. Keep deck edges sharply outlined.

### Camera / boarding · before combat · 6 s

1. A loose dispatch sheet flattens against the exterior glass, briefly superimposing a map over the actual city.
2. Bank gently along the ship’s keel. Three separate exhaust plumes stripe the cloud deck above Sael Ombra.
3. Pass the forward railing. The landing party is small against the deck. Settle on the port-side muster paint.

### Character scene

At the helm let the player recognize the Pale Heron maker’s stamp. If the governor faces trial, the clerk requests the ship’s log. If killed, the clerk requests the crew list. Ren opens a channel to the galley before turning. Keep the Heron recording on the actual turn.

> CLERK, trial / “Keep the log intact. We’ll need it.” Blade / “Send the names. All the names.”
>
> REN, before Act / “Anyone standing, hold on to someone who isn’t.”
>
> If no verdict, use the crew bracing silently.

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| boarding | boarding | Take the forward deck | Take the forward deck → Clear it and stand on the mark | Local (−7, 32). Re-mark it after the last guard if outside. |
| engines | engines | Cut out her three engines | Cut the three engine cores · {n}/3 · {clock} | Next reachable unbroken wing core via the deck. Leave timer visible. |
| bridge | bridge | Take the bridge | Reach the bridge → Defeat its defenders | Bridge entry, then two waves. |
| helm | bridge | Turn her around | Turn the flagship away from the city | Act at the helm. Clear once turned. |

---

## 13 / The Furnace King — The gate maker

ACT III · FIVE WORLDS • KORVATH / THE CHOIR OF ASH / 112 DAYS AFTER THE FALL OF THE ORDER

### Current build

furnace • A forge, great hammers, a burning giant • Opens after The First Fleet

“The Throne's blades come from one forge. Its master has not put down his hammer in sixty years.”

Korvath, foundry (−9000, 7000). Four hammers, four bellows, four reusable quench pipes. King must be within 8.5 m of the struck pipe. Cold for 9 s, spent pipes return after 22 s. Twin Ember unlocks.

Map anchors • Foundry offsets • Hammer 1 (0, 70) · Hammer 2 (0, 57) · Hammer 3 (0, 44) · Hammer 4 (0, 31) · Bellows 1 (-20, 9) · Bellows 2 (20, 3) · Bellows 3 (-20, -17) · Bellows 4 (19, -21) · Pit (0, -58)

### Proposed mission revision

During the fight draw a quench radius at a ready pipe and convey when the King crosses it. Switch the target to him for the cold window. If all pipes are spent show time to the first return. Test a wasted cut just beyond range, then a successful quench.

### Environment prompt

Carve an inverted industrial city into a columnar basalt caldera. Bridges hug the crater rim while the forge hangs below on chains thick as towers. Hang copper laundry cages from blackened balconies. Workers shield one eye before each impact. Keep steam white against the red pit and cooling iron unmistakably dark.

### Camera / hammers · before the first crossing · 6 s

1. Start on sparks reflected in a smith’s goggles.
2. Ride a cold billet past all four hammer bays. Overhead, a vertical neighbourhood turns tiny shutters against the glare.
3. Settle beside the first waiting line. Match the first hammer’s real height on handoff.

### Character scene

Give the existing smith a recurring object, a hinge leaf with six empty holes. Before the fight she cannot lay it flat because the floor shakes. After the King falls she finally lines up the holes. Keep her original wish to build a gate. Show her hinge in the capital.

> SMITH / “Put your hand here.”
>
> REN / “It’s hot.”
>
> SMITH / “I know. Feel how still it is.”

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| hammers | hammers | Pass under the hammers | Wait at the stripe → Cross as the hammer rises | Mark the safe side of each bay, then exit toward local (0, 24). |
| bellows | bellows | Silence the bellows | Cut four bellows · {n}/4 → Enter the pit | Remaining bellows, then opened passage. |
| king | king | Defeat the Furnace King | Lure him to a pipe → Cut the pipe now → Strike cold iron · {s}s | Use the real proximity, availability and quench clocks. Do not invite a cut too early. |
| choir | king | Let it cool | Watch the forge cool | Automatic. Clear combat UI for the hinge. |

---

## 14 / A Kingdom Beneath Water — The upstairs street

ACT III · FIVE WORLDS • NAHARA / THE DROWNED TERRACES / 126 DAYS AFTER THE FALL OF THE ORDER

### Current build

tide • Rising water, three bells • Opens after The Furnace King

“The Throne drowned a city and kept its hand on the drain.”

Nahara, drowned terraces (9000, 7000). Water cycles every 26 s. High landing, three bells, raised sanctum with two waves, sluice wheel.

Map anchors • Drowned offsets • Start (0, 80) · High ground (-17, 52) · Bell 1 (14, 47) · Bell 2 (-16, 24) · Bell 3 (15, 1) · Sanctum (0, -60) · Wheel (0, -70)

### Proposed mission revision

Redirect to a reachable dry terrace before breath runs out and resume the same bell afterward. Sound has a visible counterpart in the answering windows. Test a submerged interaction, depleted breath, and reaching sanctum X/Z at the wrong height.

### Environment prompt

Sculpt a pale limestone staircase down into a turquoise sea. Cut windows twice in every house, one set at the original street and another in the roof. Add railings made from old bed frames and boats tied to chimney pots. At each bell another set of windows lights under the water. Keep the dry tops warm ivory.

### Camera / landing · before breath drains · 6 s

1. Follow a fish through a submerged doorframe. Tilt up toward the wavering underside of a street.
2. Break the surface beside a bell. What looked like a row of rafts is a street of occupied roofs.
3. Track a rope ladder to the first high terrace. The last frame shows its pale waterline above the sea.

### Character scene

A Tidebound resident rings a little kitchen bell in response to the second great bell. At the wheel Ren asks which houses will be saved. The resident points down to the bakery, still marked by a brass loaf. Someone has already ordered bread.

> REN / “How long has it been under?”
>
> BAKER / “Six years.”
>
> REN / “And you kept the key?”
>
> BAKER / “I owe a man two loaves.”

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| landing | landing | Reach high ground | Climb to the high terrace | First high point at local (−17, 52). |
| bells | bells | Ring the three drowned bells | Ring the drowned bells · {n}/3 ↔ Climb for air | Use Act on each bell. Override with a dry landing during danger. |
| sanctum | sanctum | Take the sanctum | Climb onto the sanctum → Clear the sluice guards | Require actual elevation. Switch to defenders only after entry. |
| surface | sanctum | Open the sluice | Turn the sluice wheel | Act at local (0, −70), then let the water answer. |

---

## 15 / The Garden of Forgotten Names — The sound on the other side

ACT III · FIVE WORLDS • ISHARA / THE GARDEN OF FORGOTTEN NAMES / 140 DAYS AFTER THE FALL OF THE ORDER

### Current build

garden • A lantern, five names, yourself • Opens after A Kingdom Beneath Water

“The Order buried its dead here. Someone has been waiting among them.”

Ishara, garden (−9500, −7500). Lantern advances within 7 m. Straying beyond 13 m risks harm. A wrong name resets progress and brings a stalker. The Other Ren and the names choice follow.

Map anchors • Garden offsets • Lantern (0, 82) · Bend 1 (-10, 66) · Bend 2 (6, 50) · Bend 3 (-7, 34) · Bend 4 (9, 18) · Bend 5 (2, 2) · Path end (0, -8) · Aru (-11, -40) · Joren (12, -21) · Sena (-12, -22) · Children (12, -39) · Teo (0, -46)

### Proposed mission revision

Show a clue caption and number immediately. Guided mode marks the correct groove. In subtle mode retain the clue-first delay and offer Reveal early. On error remove progress lights without erasing the captions the player has learned. Test a mistake on the fifth cut and a return by checkpoint.

### Environment prompt

Grow a submerged memorial orchard inside a sinkhole of folded green slate. Roots lift five slabs from the water. One set of small clay bowls has been placed together, three touching rims. Gardeners in distant stilt houses draw curtains one at a time. Preserve the dense mist between lantern pools.

### Camera / path · before the lantern starts · 5 s

1. A moth circles a lantern resting just above black water.
2. Follow the reflection sideways. For one breath it contains a figure who is standing still while Ren moves.
3. Tilt up to the actual lantern, stopped at the start of a root bridge. The crystal folds into its wick.

### Character scene

Every correct cut briefly restores an ordinary sound from that person’s day. Aru rattles keys, Joren sorts hinge pins, Sena kneads dough, three children argue over a stool, Teo takes a long breath. Keep the spoken names. In the duel the reflection turns toward the remembered door knock once, even when Ren is facing away.

> OTHER REN / “You remember the key turning.”
>
> REN / “I remember being glad it wasn’t my door.”
>
> OTHER REN / “There. That’s the part you leave out.”

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| path | path | Follow the lantern | Stay beside the lantern → Clear the stalkers at the ring | Follow the moving light. Warn before damaging fog. |
| names | names | Cut the names in the order they were lost | Trace the carving for {name} · {n}/5 | Aru → Joren → Sena → the three children → Master Teo. Read NAMES.order. Use “Trace the three children’s carving” for the group. |
| self | self | Face the one who stayed | Face the Other Ren | Use the opponent’s reflection as a story cue only. Keep attack tells clear. |
| lanterns | lanterns | Answer with the blade | Carry the names or release the lanterns | Keep or release. No guidance over either answer. |

---

## 16 / A Thousand Blades — Lower your elbow

ACT III · FIVE WORLDS • KORVATH / THE THOUSAND PITS / 151 DAYS AFTER THE FALL OF THE ORDER

### Current build

blades • Five bouts, one old teacher • Opens after The Garden of Forgotten Names

“Win the ring and the ring's fighters are yours. The last of them taught you.”

Korvath, arena (4500, 10500). Two duelists, three wardens, Brannoc, Isk in a shrinking ring, then Ilsabet Orrin and the decision to spare or end her.

Map anchors • Arena offsets · bouts 1–3 • Start (0, 10) · Duelist A (-5, -8) · Duelist B (5, -8) · Warden A (-6, -8) · Warden B (0, -10) · Warden C (6, -8) · Champion (0, -9)

### Proposed mission revision

Show one opponent rule per bout as they enter. At the shrinking ring show the actual inner safe edge. Place the conversation after the confession and before the choice, allowing the player to skip directly to the decision. Test both decisions without carrying an old cut into confirmation.

### Environment prompt

Excavate a vast quarry of concentric fighting pits joined by inclined rail lifts. Give each gallery a separate trade, stitchers in cream, haulers in rust, bookkeepers in black. Welded kitchen boxes protrude from the quarry walls. In the fourth bout heat eats inward along existing radius marks. For Ilsabet, every spectator stands in silence.

### Camera / pair · before the first bout · 6 s

1. A hand wraps a split knuckle. The light changes as a lift passes overhead.
2. Ride the lift up through galleries of increasingly well-dressed spectators. From the top, the arena is a small round hole in a city of pits.
3. Cut to sand level between two shadows. The fighters separate. Return control before either attacks.

### Character scene

During the introductions, Ilsabet raises two fingers. Ren lowers their elbow by reflex. Keep the confession that she chose who survived. For the first time Ren asks for the missing detail. At the choice the lowered arm belongs to the player again. If spared, Ilsabet sets down the key. If killed, it falls from her hand.

> REN / “Did you say my name?”
>
> ILSABET / “Yes.”
>
> REN / “While they could hear?”
>
> ILSABET / “Yes.”

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| pair | pair | Win the first bout | Defeat both duelists | Count only surviving opponents. |
| shields | shields | Win the second bout | Flank or open the three shield guards | Highlight an exposed side only when it exists. |
| ruin | ruin | Win the third bout | Dodge Brannoc’s blows → Counter | Show dodge on the unblockable tell. |
| closing | closing | Win before the ring closes | Stay inside the fire → Defeat Isk | Show safe radius as it shrinks from 17 to 6.5 m. |
| teacher | teacher | Defeat Ilsabet Orrin | Defeat Ilsabet Orrin | Let the familiar correction finish before combat. |
| debt | debt | Answer with the blade | Spare Ilsabet or end her life | Spare or end. Wait for a fresh choice input. |

---

## 17 / The Broken Moon — Leave the channel open

ACT III · FIVE WORLDS • ABOVE VEYRA / THE BROKEN MOON / 163 DAYS AFTER THE FALL OF THE ORDER

### Current build

moon • Long leaps, low weight, a message • Opens after A Thousand Blades

“One old beacon can speak to every world. It is on a moon that came apart.”

Above Veyra, moon (−4000, 10500). Low-gravity leaps, three relays, beacon within 14 m for 36 cumulative seconds plus three waves. Hollow Moon unlocks.

Map anchors • Moon offsets · shard centres • Start (0, 92) · Leap 1 (-7, 74) · Leap 2 (6, 58) · Leap 3 (-5, 42) · Leap 4 (3, 26) · Hub (0, 0) · West span (-28, 4) · West island (-44, 0) · East span (28, -4) · East island (44, 0) · North span (0, -24) · North island (0, -40)

### Proposed mission revision

Use the existing leap graph. At the rim aim for a reachable landing, never the distant objective through empty space. During defence show whether absence or the last attacker is holding progress. Test a fall, recovery, leaving the circle and returning at 100%.

### Environment prompt

Make the moon a broken cross-section of a once inhabited place. A tiled bathroom on one shard faces the other half of its mirror across vacuum. Broken brass optical rings frame Veyra. No live crowd. At each relay shutdown, a section of static clears from a bank of household receiver screens.

### Camera / drift · before the first leap · 6 s

1. Track a loose hinge pin drifting across Veyra’s bright disc.
2. Change focus to a shattered observatory. Its surviving corridor is now a sequence of floating landings.
3. Follow the pin across the first gap and cut back to the takeoff edge. The next landing carries a single crystal.

### Character scene

When the beacon opens, replace the generic replies with people from the places Ren touched. Keep the four reply slots. After the last voice the receiver remains lit. If names were released, five moving pinpoints cross it. If kept, five steady ones remain. Missing-history fallback is the original world reply.

> SELI, 1 s / “Two cups on the table, Ren.”
>
> SMITH, 3.8 s / “Got your hinges made.”
>
> BAKER, 6.4 s / “We’re open early.”
>
> GARDENER, 9 s / “Stay on the line a little longer.”

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| drift | drift | Cross the shards | Run and dodge at the edge → Land on the lit shard | Use the next connected shard and local (0, 8) as destination. |
| relays | relays | Cut the Throne's three relays | Cut the three relays · {n}/3 | Route across LEAPS to the chosen live relay, then back toward the hub. |
| beacon | beacon | Hold the beacon | Stay by the beacon · {pct}% → Clear the last wave | Local (0, 4). Pause progress outside range and show Return. |
| answer | beacon | Listen | Listen to the four replies | Automatic. Keep captions clear for the full 13 s. |

---

## 18 / The Golden Descent — A door held open

ACT IV · THE HOLLOW SUN • AURELION / THE GOLDEN CAPITAL / 170 DAYS AFTER THE FALL OF THE ORDER

### Current build

descent • A dive, then the palace steps • Opens after The Broken Moon

“Five worlds answered. Now somebody has to open the door.”

Aurelion, dive start (5000, −9500) → steps origin (7760, −8530). 15 gates, base 92 s, then three waves on the steps with allies. The threshold line depends on Ilsabet’s fate.

Map anchors • World · dive and steps • Start (5000, -9500) · Gate 1 (5230.9, -9350.1) · Gate 2 (5437.6, -9233.8) · Gate 3 (5608.6, -9172.3) · Gate 4 (5750.5, -9164.7) · Gate 5 (5884.9, -9188.8) · Gate 6 (6037.4, -9209.4) · Gate 7 (6224.1, -9193.7) · Gate 8 (6443.7, -9125.5) · Gate 9 (6677.8, -9012.5) · Gate 10 (6900.7, -8881.7) · Gate 11 (7092.4, -8765.9) · Gate 12 (7248.9, -8686.8) · Gate 13 (7384.4, -8643.9) · Gate 14 (7523.8, -8615) · Gate 15 (7690, -8570) · Stair zone (7760, -8530)

### Proposed mission revision

Let a player passing the steps see the allies actually hold the open route. Use the existing threshold approach for the exchange. Never mask a missed gate with scenery. Test optional mission skipped, both teacher states, and a late join during flight.

### Environment prompt

Build a vertical capital over a canyon so deep the lower city has its own clouds. Gild only the sunward faces. Underneath, expose patched brick, rooftop allotments, scaffold homes and public kitchens. Bridges cast giant moving bars across the lower walls. Keep surfaces behind the flight corridor subdued so lamps stay legible.

### Camera / dive · before the first timed tick · 7 s

1. A gold facade fills the frame. Pull back until its windows become thousands of narrow flecks.
2. Dip below a ceremonial causeway into the workers’ quarter. A crowd is wedging side gates open with new hinges.
3. Cut to the approach high above the avenue. Frame the first lamp pair under the guns. Release on a steady horizon.

### Character scene

At the landing, Nahl gives the order for civilians to pass before soldiers. A hinge leaf with six holes holds a side gate open. If Ilsabet lives, let her give the original instruction about the seals. If dead, Ren recognizes the cuts unaided. Nahl stays outside on purpose.

> NAHL, blade returned / “I’ll hold it. You choose when to come back.”
>
> NAHL, ring claimed / “You can order me inside. I’ll still hold this door.”
>
> REN / “Leave it wide.”

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| dive | dive | Dive for the palace | Fly between the lamps · {n}/15 | Use each rider’s actual gate and shared time. Keep the palace secondary. |
| steps | steps | Take the palace steps | Reach the main stair → Break the defence · {wave}/3 | Move through the encounter trigger, then mark the remaining wave. |
| threshold | steps | Go in | Reach the open palace door | STEPS at local (0, −34). Play the correct voice on approach. |

---

## 19 / The Last Sovereign — Who gets to close it

ACT IV · THE HOLLOW SUN • AURELION / THE MERIDIAN THRONE / 170 DAYS AFTER THE FALL OF THE ORDER

### Current build

sovereign • The last duel, and what comes after • Opens after The Golden Descent

“Three doors, locked from the outside. You know whose hand that was.”

Meridian Throne, hall (10500, 400). Three ordered seals at local Z 52, 26, 0. Sovereign, crown choice, people choice, dawn. The Sovereign’s Edge unlocks. Only the last two picks determine the ending title.

Map anchors • Hall offsets • Start (0, 74) · Seal 1 (0, 52) · Seal 2 (0, 26) · Seal 3 (0, 0) · Entry (0, -18) · Dais (0, -38)

### Proposed mission revision

Make both decisions readable and equally lit. Replace the implied walk requirement at dawn with a free look and optional walk. Keep automatic completion. Test all four ending combinations, a guard against the edict, pillar cover, and reloading between decisions.

### Environment prompt

Carve a long court out of translucent honey stone with a bright exterior at one end. Leave the throne small in an immense circle of worn floor. The underside of the gold is visibly rough quarry rock. Keep every usable pillar solid and legible. The civilians outside arrive carrying ordinary stools, tools and cups.

### Camera / seals · before the outer door · 6 s

1. Start inside the room on the worn impressions of hands at the seam.
2. Track the key’s path out through three match cuts, one for each door. The grooves turn level, vertical, diagonal, just like the lesson.
3. End on Ren’s side of the first door. Dust draws the line that the player can cut.

### Character scene

Keep Aru and Joren’s door callbacks. After the duel, return to the third stone’s question. Ren has spent the campaign waiting to be told whether a cut was right. Now the crystal goes dark and stays dark for both choices. At dawn use the selected final image below alongside the existing names and teacher callbacks.

> NAHL, outside / “What do you want?”
>
> REN / “I wanted her to tell me I’d done it right.”
>
> NAHL / “I know.”
>
> Allow a full breath. Present the chair first, then the five worlds.

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| seals | seals | Cut the three seals | Cut along the seal · {n}/3 → Enter the hall | Next intact DOORS line only. Keep the route under attack. Advance to local (0, −18). |
| throne | throne | Defeat the Sovereign | Defeat the Sovereign ↔ Guard or take cover behind a pillar | React to the raised hand from phase two. Only offer geometrically valid cover. |
| crown | crown | Answer with the blade | Break the throne or take it | Break or take. Show both options, then confirm. |
| people | people | Answer with the blade | Let the worlds choose or ask them to follow | Free or bind. Require a fresh selection. |
| dawn | people | Walk out into it | Look out through the doors | No compulsory marker. Keep the ending card and 18 s scene. |

---

## T1 / First Lessons — Before the key turned

TRAINING GROUNDS • VEYRA / THE HOLLOW RING / A MEMORY OF BEING TAUGHT

### Current build

lessons • Learning • Training menu

“Seven short lessons, sword in hand. About three minutes.”

Hollow Ring (−900, 600), a memory. Seven lessons. Preserve skipping and the taught flag.

Map anchors • YARD offsets • Entry (0, 10) · Light 1 (-6.5, 2) · Light 2 (6.5, -3) · Post (0, -3)

### Proposed mission revision

Teach the crystal by having it contract to a footprint at the first light and a groove at the post. Show the missing direction if a player repeats the same stroke. Test skip on every lesson.

### Environment prompt

Cut the practice ring into a sheltered shelf of layered sandstone. Incise three grooves in a low teaching rail. A windbreak of white sailcloth marks the back edge. Keep the training post silhouette clean.

### Camera / walk · first visit · 3 s

1. A wooden sword taps the rim of a water bowl.
2. The ripple passes through a reflection of two figures, one taller than the other.
3. Tilt to the first light and return.

### Character scene

Make the elbow correction a fond memory. The identical two-finger gesture returns in the pits. On the last lesson Ilsabet takes a step back so the player has room.

> ILSABET / “Lower your elbow. There. Now you can change your mind.”

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| walk | — | Walk to the light | Walk through both lights · {n}/2 | Next LIGHTS position. |
| across | — | Cut across, both ways | Land one left cut and one right cut | Mark only the missing direction. |
| along | — | Cut along the bar, not across it | Match the bar · {n}/3 | Level, upright, diagonal. |
| guard | — | Hold a guard across the blow | Block two blows | Show the guard pose. |
| parry | — | Raise the guard as the blow falls | Raise guard just before impact · {n}/2 | Show timing feedback after a miss. |
| dodge | — | Dodge what cannot be blocked | Dodge two unblockable attacks | Show a safe direction. |
| still | — | Stand still, then strike | Gather light, then hit the post · {n}/2 | Confirm charge before the strike. |

---

## T2 / The Hollow Ring — Room to try again

TRAINING GROUNDS • VEYRA / THE HOLLOW RING / A MEMORY

### Current build

training • Practice • Training menu

“Cuts, guards, parries and disciplines. Nothing here can kill you.”

The Hollow Ring. Free practice, guns, gear and target discs. No campaign completion.

Map anchors • YARD offsets • Centre (0, 0) · Disc 1 (-9, -20) · Disc 2 (-3.5, -31) · Disc 3 (3, -24) · Disc 4 (6.5, -42) · Disc 5 (-14, -52)

### Proposed mission revision

Offer a manual replay of crystal guidance here. Never turn practice into another checklist.

### Environment prompt

Use the same ring in warmer afternoon light. Add discarded practice grips and repaired scoring boards outside the active floor. In the distance a student resets a disc by hand.

### Camera / ring · opt-in demonstration only · 3 s

1. A training disc spins on its spindle.
2. Pan past the post and the open sparring floor.
3. Return to the weapon the player has selected.

### Character scene

Let a player who has met Ilsabet see the two-finger posture in the shadow on the sail. No new choice or unlock.

> No required dialogue. Leave room for practice.

### Objective script

| Stage | Resume from | Current default | Revised action | Crystal or cue |
|---|---|---|---|---|
| ring | — | Practise freely | Practise freely | Crystal off until the player requests a target. |

---

## Implementation and verification

### Where to work
- Keep shared mission identity, default objectives, echo keys, caption schedule and readSave in src/shared/sunboundstory.ts. Preserve checkpointFor and unlocked. Leave choice values, region ownership, standing, blade rewards and marks in src/shared/sunboundwar.ts. Use mission.stage keys for new cues, especially the two different arrive stages.
- Keep enter, checkpoint, resume, finish, sled and ride in src/server/sunboundmission.ts. Lessons, oath, toll and banners live in sunboundscenes.ts, Mirrors in sunboundlight.ts, the twelve later missions and endingOf in sunboundsaga.ts. Generate a small typed guide from each live scene’s own predicates. Never parse translated goal strings or make client distance the arbiter of completion.
- In src/server/sunbound.ts process connection checks and manual pause before a reveal hold. Return before advancing time, st, run, stepPlayer, stepFoes and stepMission while held. Snapshot a stable reveal ID, stage generation, elapsed ticks, duration and skip state. A frozen game clock cannot drive reveal progress. Keep spectator, phone and WebSocket fallback updates flowing. Verify snapshot and delta round trips in src/shared/sunbound.ts and sunbounddelta.ts, plus guest handling in src/server/sunboundparty.ts.
- Derive a guide per seat with a stable target ID, action, reason for waiting, optional world XYZ, remaining count, maximum, and relevant timer. Preserve goal and prompt for legacy readers. Resolve real interaction range per player and keep each sled’s gate. A downed player sees recovery information. Recompute on state changes and throttle expensive routing. Reuse pathTo where the mission has a stand. For other locations use authored approach points and clearWay or roundTo where appropriate. Consult crossing, sagaWish and leapTo for hazard logic. Extract pure helpers where needed. Never invoke an autopilot routine with side effects to draw a hint.
- Keep the existing Director for combat shots. Add authored reveal paths using Shot and aim in src/client/sunboundcine.ts and blend in sunboundscene.ts. Use grounded anchors and validate every sampled segment. Keep existing view preferences. Render the physical crystal in world space and the edge indicator in the display HUD. Replace the old diamond block in src/client/sunbound.ts to prevent double drawing. Coordinate sunboundhud.ts, sunboundkeys.ts, sunboundphone.ts and sunboundwarmap.ts. Include the next verb and reason in pause and map views.
- Use src/shared/sunboundworld.ts for terrain, cover and collision, sunboundfield.ts for the beam field and sunboundplaces.ts for later spaces. If changing height update TypeScript and HEIGHT_GLSL together. Check floors, walls, line of sight, starter positions and nav paths. Use the existing mesh worker and quality tiers. Extend sunboundforts.ts, sunboundfieldmesh.ts, sunboundplacesmesh.ts and sunboundplacesview.ts with the appropriate scene hooks. Keep the updated worm, terrain shading and quality controls.
- Preserve v1 saves and the current 4,000-character string guard. Derive story reactions from done, picks and echoes. Store cosmetic replay preferences outside campaign state. Confirm a real old save loads, including a mid-mission checkpoint. Keep training out of campaign completion.

### Acceptance pass
1. Enumerate all campaign and training stages directly from MISSIONS. Fail a test if any stage has neither a next action nor an explicit automatic, choice, duel or free-practice state. Check the runtime overrides as well as the default text. Exercise an invalid target, blocked stairs, offscreen turn, nearby threat, changed binding, wrong cut and simultaneous co-op interaction.
2. Compare identical runs with every reveal watched and skipped. At the first playable frame, compare clocks, health, stamina, weather, guard state, enemy detection and initial target. Check resumed saves, party host loss, guest join, phone reconnect, held skip, reduced motion and photo mode. Never consume a choice or attack on exit. Match back.arrive at dismount.
3. Play from Ashes through both Shadow routes, including a campaign that never visits Mirrors. For each mission perform the specific checks in its revision. Check all eight choices in both directions and all four final cards. Verify missing-history runs using Open every built mission. Keep cards legible over bright sky and dark stone.
4. Run npm run check, node --test tests/sunbound*.test.ts and npm run test:sunbound. Use scripts/dev/sunbound-shots.mjs, sunbound-party.mjs, sunbound-phone-shots.mjs and sunbound-frames.mjs for representative captures and performance comparisons with the same device, settings and views. Check terrain agreement and frame times with the new districts visible. Record actual results, regressions and any gaps. Synthetic sensor passes do not establish physical phone play.
5. Put a first-time player at the toll, in the mirror field and beside the stopped hauler without coaching. Within five seconds ask what they need to do and where. If they name a destination but cannot name the next action, revise the cue. After the moon ask whose voice they recognized. Use the answer to tune the writing.

### Source index

- [package.json](https://github.com/jsetza/Sportle/blob/7eb95b7ab6f3c01c3b2af82cb4789b683eed6418/package.json)
- [README.md](https://github.com/jsetza/Sportle/blob/7eb95b7ab6f3c01c3b2af82cb4789b683eed6418/README.md)
- [docs/prompts/SUNBOUND.md](https://github.com/jsetza/Sportle/blob/7eb95b7ab6f3c01c3b2af82cb4789b683eed6418/docs/prompts/SUNBOUND.md)
- [src/shared/sunboundstory.ts](https://github.com/jsetza/Sportle/blob/7eb95b7ab6f3c01c3b2af82cb4789b683eed6418/src/shared/sunboundstory.ts)
- [src/shared/sunboundwar.ts](https://github.com/jsetza/Sportle/blob/7eb95b7ab6f3c01c3b2af82cb4789b683eed6418/src/shared/sunboundwar.ts)
- [src/shared/sunboundworld.ts](https://github.com/jsetza/Sportle/blob/7eb95b7ab6f3c01c3b2af82cb4789b683eed6418/src/shared/sunboundworld.ts)
- [src/shared/sunboundfield.ts](https://github.com/jsetza/Sportle/blob/7eb95b7ab6f3c01c3b2af82cb4789b683eed6418/src/shared/sunboundfield.ts)
- [src/shared/sunboundplaces.ts](https://github.com/jsetza/Sportle/blob/7eb95b7ab6f3c01c3b2af82cb4789b683eed6418/src/shared/sunboundplaces.ts)
- [src/server/sunboundmission.ts](https://github.com/jsetza/Sportle/blob/7eb95b7ab6f3c01c3b2af82cb4789b683eed6418/src/server/sunboundmission.ts)
- [src/server/sunboundscenes.ts](https://github.com/jsetza/Sportle/blob/7eb95b7ab6f3c01c3b2af82cb4789b683eed6418/src/server/sunboundscenes.ts)
- [src/server/sunboundlight.ts](https://github.com/jsetza/Sportle/blob/7eb95b7ab6f3c01c3b2af82cb4789b683eed6418/src/server/sunboundlight.ts)
- [src/server/sunboundsaga.ts](https://github.com/jsetza/Sportle/blob/7eb95b7ab6f3c01c3b2af82cb4789b683eed6418/src/server/sunboundsaga.ts)
- [src/server/sunbound.ts](https://github.com/jsetza/Sportle/blob/7eb95b7ab6f3c01c3b2af82cb4789b683eed6418/src/server/sunbound.ts)
- [src/client/sunbound.ts#L1599-L1624](https://github.com/jsetza/Sportle/blob/7eb95b7ab6f3c01c3b2af82cb4789b683eed6418/src/client/sunbound.ts#L1599-L1624)
- [src/client/sunboundcine.ts](https://github.com/jsetza/Sportle/blob/7eb95b7ab6f3c01c3b2af82cb4789b683eed6418/src/client/sunboundcine.ts)
- [src/client/sunboundscene.ts](https://github.com/jsetza/Sportle/blob/7eb95b7ab6f3c01c3b2af82cb4789b683eed6418/src/client/sunboundscene.ts)

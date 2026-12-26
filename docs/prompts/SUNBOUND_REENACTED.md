# SUNBOUND • REENACTED
## The city on the end of a rope

Claude, implement this alternate campaign in jsetza/Sportle. Work directly in the game. Read the checkout and its instructions, build the scenes, test them, and report what actually works. This document is the script, shot list and gameplay specification. All dialogue, ships, places and new missions below are original to this version of Sunbound.

Start with one image. A city hangs upside down above a desert. A boot steps into the sky and breaks it into rings. We have been looking down into the last centimetre of water on a landing deck. Something enormous is going wrong overhead.

The player should get to do something about it within fifteen seconds.

## 1 / What the player selects

Keep the game title SUNBOUND. On Start campaign offer two equally prominent choices. Show an in-engine still, the next mission and a separate Continue for each slot. Do not play a trailer before the choice.

**Original • The Shattered Dominion**  
“Your ship is falling. Somewhere in the wreck is your sword.”  
Preserve the current 19 missions, The Empty Cup revision, original progression, save, preferences, lessons and practice.

**Reenacted • The City on the End of a Rope**  
“Seven ships carry a city through a storm. Someone aboard is giving orders in your voice.”  
Start immediately on the reflected city. Three new opening missions lead into a rewritten descent in From the Ashes. Continue through all 19 existing missions with the new callbacks in section 8. After the existing ending offer three new missions under After the Throne. Keep the ending the player earned.

A fresh Reenacted run has 25 campaign missions in total. Give it a separate war map history, checkpoints, choices, best times and reveal history. Share controls, calibration, accessibility and hardware settings. Let the player change campaign at the title screen without erasing either. Never require finishing Original. Host selects for the party. Show guests the campaign name before they join.

**First implementation milestone** — make the first seven playable minutes work from a fresh slot through the first ground encounter, with real inputs, sound, ship motion, objectives and recovery. Then complete the rest of this specification. A camera reel alone does not satisfy the brief.

## 2 / Rules of this world

Seventeen days after the fall of the Order of the Hollow Sun, the courier ship Pale Heron reaches Veyra. Ren Kaelor is its only passenger. The courier is still alive. The two are trying to cross the planet’s weather boundary without identifying themselves.

Below them hangs **Orris**, a mining settlement built around a cluster of abandoned ore carriers. Seven enormous lift ships move it between plateau moorings twice a year. Most of the residents have never seen Orris from outside. Its school, bakery and laundry all have flight restraints. Children learn to tie furniture down before they learn to write.

The Meridian Throne has declared six of its districts empty. Empty districts can be cut loose to save fuel. The evacuation certificate bears the voice of Ren, last surviving witness of an order that was supposed to make such a lie impossible.

Ren’s voice was copied from a training archive. The assessor authorized the evacuation based on the resulting certificate. Let the player uncover this in the reservoir, and keep the author of the forgery unknown until the market.

The player’s first problem is the weight on a cable. By the end, it is the weight given to a voice.

### Speaking parts and physical direction

- **Ren Kaelor.** Keep Ren’s gender open. A trained hand can do almost anything except sit still when someone asks about the Concord. Use first-person wrists, gaze, hesitation and breath. Let the player choose where to look whenever a task is live.
- **The courier, Eska Vale.** The person behind the existing helmet echo. Missing the tip of the left glove’s index finger. Uses that finger to feel vibration in a hull. Never looks at a warning lamp until she has listened to the ship. Calls Ren “passenger” until the final approach.
- **Tavi Orr, loadmaster of Orris.** Counts every occupied deck by touching the knuckles of one hand with the opposite thumb. On the sixth deck she runs out of fingers and cups the first fist with her other hand. A plain, repeatable gesture we can recognize much later in a crowd.
- **Maro, her adult apprentice.** Knows how to keep seven engines level and has never landed one. Finishes other people’s sentences when afraid. At the first successful landing, give him silence and a face that slowly realizes nobody needs to hold on.
- **The witness.** The player’s own voice assembled in-world from old legal exercises. Same original performer as Ren, unnervingly even breaths. One small throat-clear repeats exactly. Never imply Ilsabet’s role in the locked doors before the original campaign reveals it.
- **The field assessor.** A Meridian clerk with a folding measuring stick. Wants the city to separate on schedule so the other ships can clear the storm. He has counted fuel accurately. He has never counted people.

During conversation turn eyes first, then head, then shoulders. Let listeners keep working. Match elbows, wrists and grips to props. Plant the feet before a heavy pull. On a banking deck let everyone compensate with hips and knees at slightly different times. Use authored mouth shapes and jaw motion for voiced close-ups, with a restrained idle and readable subtitles if recordings are unavailable. Do not synthesize a film actor’s likeness or voice.

## 3 / Ship and motion bible

All dimensions and times below are design targets. Use metres, seconds and the engine’s existing orientation conventions. Plan the route with named transforms and shared splines. Ship motion should remain coherent when seen from a different seat or in replay.

**Pale Heron • courier • approximately 38 m.** Keep its existing crashed outline and wreck landmarks. Develop an intact version backwards from the wreck. Two folding radiator leaves protect a recessed cockpit. A white service stripe continues across a hatch and breaks when it opens. The port leaf has a replacement panel in a different white. Make that panel recognizable in the sand after the crash.

**Seven lift ships • approximately 180 m each.** Broad stone-coloured bodies with a deep rectangular opening through the middle. The city’s main cable passes through this opening. A bank of lifting vanes changes pitch in sequence from inside to outside. Each hull carries a different giant repair number visible from below. Six ships sit around the perimeter. Seven is directly over the reservoir. The player must identify Seven by its split tail, even with all colours removed.

**Orris • about 1.4 km across.** Three occupied shelves step down around a circular catch basin. The uppermost roofs are under tension, the lower streets hang from pairs of chains. A central schoolyard has a painted flight diagram used as a hopscotch court. Streetlights swing opposite a change in velocity then settle. Heavy infrastructure moves together. Homes should never wobble like jelly.

**Meridian inspection craft • approximately 24 m.** Flat, dark undersides. Two small stabilizers fold outward only while braking. An assessor steps out sideways onto a telescoping bridge. These craft look perfectly level against the imperfect, labouring city.

**How a lift ship takes strain**

1. At rest, the winch turns a quarter revolution to take slack. The pulley jolts before the cable rises. A worker removes a locking pin with both hands.
2. The central vanes open, then the outer vanes follow over 1.2 s. Loose cloth responds first. A low band of mist is drawn sideways under the hull. Fine spray begins at exposed edges.
3. Cable sag decreases. The lifting ship settles a fraction under load. Its neighbour corrects a moment later. Only then does the loaded district rise. Follow the chain of consequences all the way down to water moving in a kitchen cup.
4. On loss of thrust, preserve forward momentum. The ship drops at its heavy end. A slack cable bows before snapping taut. The attached street rolls several degrees and the load travels into the next ship. Let metal creak before anything visibly fractures.
5. On landing, damp the vertical approach, compress the first foot, rotate the body onto the others and let the deck unload. Stone dust lifts from the far side of each pad. One final loose chain hits the ground after everything else stops.

For flight paths use smooth acceleration and deceleration, look-ahead banking and a slight lag between hull rotation and engine correction. Distant carriers cross a small fraction of the frame. Nearby rigging crosses fast. Use relative motion for scale. Only give small craft quick changes of direction. Keep one recognizable feature in view through every large cut.

## 4 / R01 — Seven Above Us

**Mission ID** r_lift. **Target duration** 4–5 minutes. **Purpose** Get one occupied district safely onto the plateau. The first successful action saves a person the player can see.

Use the following timecodes as editorial targets. Measured time starts on the first rendered frame. Live sections advance on success. A group that takes longer shifts every following cue. Never jump to the next stage on wall time.

### 00:00–00:14 • Cold open • held reveal

**00:00–00:04.** No logo. A black screen resolves into individual points of amber light. Hold the camera 7 cm above a thin sheet of water. A whole district appears to hang upside down. A tiny figure in a kitchen crosses the ceiling of the frame. No score. One dry click, then the deep vibration of a loaded winch.

**00:04–00:08.** Tavi’s boot enters. The image breaks into circles. The camera tilts up across her hand tightening the strap of a harness. Beyond the rail, six cables climb straight into blue-black cloud. The seventh drags across the edge of the deck, throwing sparks.

**TAVI** — “Seven’s gone slack.”

**00:08–00:11.** Look straight up the seventh line. A gap in the cloud shows the underside of a ship so wide that it takes the entire gap to reveal one corner. Three kitchen windows go dark in succession. A passenger cage drops a metre and catches.

**00:11–00:14.** Cut on the shock to the same cable in the Pale Heron’s docking fork. Eska catches herself against Ren’s seat. Her bare fingertip rests on the emergency brake. She takes Ren’s hand, puts it on the handle and goes back to flying. Settle into the player’s normal FOV. Give control.

**ESKA** — “Keep that cage out of the water.”

### 00:14–00:45 • r_lift.brake • playable

**Objective** — Pull the yellow brake.

Place the guide on the handle, then fold it into Act at arm’s reach. Keyboard and phone use their current bindings. One press latches it. A player looking the wrong way hears the handle chattering on the correct side and sees the edge marker. After six seconds Eska taps the handle again. The cage has a secondary catch. No death during orientation.

On success the brake moves 32 degrees, the player’s wrist follows, and a white stripe runs out along the cable. Show this in first person through the glass. The cage slows. Tavi puts a flat palm against its window. The hand inside meets it. Do not cut away before the player sees the result.

**MARO, radio** — “Who’s got us?”  
**ESKA** — “Courier. One passenger.”  
**TAVI** — “Tell your passenger I owe them a window.”

The passenger lifts their palm. There is a star-shaped crack beneath it.

### 00:45–01:07 • r_lift.survey • planet and fleet reveal

Use the following 22-second sequence once. The action gate is complete. Give the player a visible Skip. These are editorial cuts across distance.

- **0–5 s.** Follow the tightening cable upward from the cage. Clouds swallow the street. At the top, a pulley the size of a house changes direction. The camera passes through the lift ship’s open centre.
- **5–10 s.** Above the cloud sheet, the first sun catches the hull seams. Seven enormous wakes carve dark radial channels into the cloud. The Pale Heron is a white fleck at the centre. Let the audience find it before Eska speaks.
- **10–16 s.** Match the circular formation to a weather spiral seen from orbit. Show Veyra’s curvature, its copper atmosphere, the jagged shadow of the broken moon and the narrow blue-white dawn of the second sun. One edge of the planet is night. A thin necklace of city lights follows the canyon system. Place the small title SUNBOUND / REENACTED in the quiet dark beside the limb.
- **16–22 s.** Cut to the windscreen. The same spiral is etched in condensation by Eska’s finger. She wipes out one section. Through that gap, a plateau comes into view. A landing cradle is going by on the wrong side of the ship.

**ESKA** — “That was our berth.”  
**REN** — “Can you turn us?”  
**ESKA** — “Already did.”

Let the horizon catch up with her last word.

### 01:07–02:25 • r_lift.trim • playable flight

**Objective** — Balance the tow. Keep the two white marks together.

Use a short assisted flight corridor. Eska owns forward speed, yaw and altitude. The player trims lateral tension using left/right movement or calibrated lean, with keyboard and touch alternatives. Keep the camera independently steerable. Show the load with two physical needles beside the glass. The HUD repeats the same information with shapes. No compulsory roll.

Use three authored disturbances. A gentle crosswind, a neighbouring carrier passing above, then the actual loss of Seven’s outer vane bank. Award each recovery after 1.5 continuous seconds inside a generous band. Increase assistance after two misses. After eight seconds struggling on a disturbance, Eska stabilizes it and lets the player complete the final small correction. Never loop a timed cutscene to wait for a perfect input.

On the second pass, let a cloud briefly erase the whole fleet. A line of warm lights travels across the fog. It resolves into occupied apartment windows passing level with Ren. At the third, a vane comes apart far overhead. A silent orange streak crosses the glass. The impact reaches the hull later. Have Eska duck after the sound, not before it.

**MARO** — “The weight keeps changing.”  
**TAVI** — “They’re running to the high side.”  
**REN** — “Tell them to sit.”  
**TAVI, over the city speakers** — “Orris. On the floor. Hold someone’s hand.”

Through three successive windows see a shopkeeper, two mechanics and a class of students sit. The needles visibly settle. Give the player credit for the last correction.

### 02:25–03:35 • r_lift.fork • playable repair

**Objective** — Free the docking fork. Cut the two red wraps.

Walk six metres down the shuddering gallery. Eska passes a blunt emergency hook cutter back over her shoulder. It uses the blade direction reader, requires no inventory unlock and cannot hurt civilians. Teach one horizontal and one downward cut along visible seams. Reuse the calibration affordance if needed. Keep Mourning Star sealed in its case for the wreck.

First cut releases a bent fairing. Mist streams in sideways. Second cut opens the sightline straight through the fork. Seven’s broken vane slides past close enough to fill the opening. One bolt stays on the sill, rolling back and forth with the bank. The guide switches to the docking pedal.

**ESKA** — “What did you cut?”  
**REN** — “The red ones.”  
**ESKA** — “Good. The white one’s us.”

### 03:35–04:30 • r_lift.berth • playable landing

**Objective** — Lock the fork when the jaws overlap.

Tavi gestures through the glass. Make both jaws visible against a pale rock wall. Use Act in a forgiving window. A miss produces a scraping pass and another approach with a longer window. Assistance can latch automatically on request. Hold the camera in the player’s view for contact.

One landing foot bites. Then another. The city grows suddenly quiet. A dozen small clay roof tiles slide over a gutter and fall past the cockpit one by one. Maro is still gripping a rail after everyone else has let go. Tavi uncurls his hand.

A civic announcement begins in Ren’s own voice.

**WITNESS** — “I have walked the lower streets. I found no one there.”  
**REN** — “I’ve never been here.”  
**TAVI** — “Then come downstairs.”

Save completion and offer an immediate continuous transition into the next mission. Put the title on the opening door. No forced return to the hub.

## 5 / R02 — Everybody Downstairs

**Mission ID** r_quay. **Target duration** 8–11 minutes. **Purpose** Prove that the district is occupied before the city sheds its load. Introduce ground combat, improvised cover and the human cost of treating a forecast as a fact.

### Map and art direction

Build the Hanging Quay as a compact, continuous space in local X/Z metres. Positive Y is up. Use a separate place transform, clear of the original campaign. Put the berth at (0, 68), the customs shed at (−16, 46), the bell court at (0, 22), west laundry at (−32, 6), east clinic at (31, 0), school on the lower tier at (0, −28), and the old freight lift at (9, −55). Connect the lower tier by a broad switchback with real collision. Provide a sheltered alternative along the market awnings. A railing is a railing in both physics and the picture.

One side of the canyon is a black wall of exposed ore. The other is stacked ochre shelves containing cliff dwellings, ladders, shade sails and old engine bells repurposed as ovens. Across the gap, an entire suburb hangs at an angle. Water from the ruptured catch basin rains upward relative to one banking window, then falls in silver curtains over the dock. Make it a local, finite release of stored water. The desert beyond remains dry.

### Approximately 04:30–05:15 from Start • r_quay.step

**Objective** — Follow Tavi to the customs shed.

Start in first person. The telescoping bridge extends in three lengths. Its far end feels for stone and plants two feet. The safety rail rises. A deckhand touches the seam with the sole of his boot before waving Ren across. Only enable the crossing when the shared floor is in place.

At midspan, take a skippable six-second look from outside the bridge. The camera crabs sideways beneath the rail. It reveals a canyon so deep the water vanishes into sunlit mist before reaching the bottom. Far below, families pull their beds along old cargo tracks. Return looking at Tavi fastening a rope around a kettle.

**REN** — “You tie down the kettle?”  
**TAVI** — “Last crossing it went through a wall.”

She gives the knot a second tug. The same kettle will still be there when we return.

### 05:15–07:00 • r_quay.shutters • first fight

**Objective sequence** — Take the dock baton → Guard the first blow → Open the school shelter.

A Meridian inspection craft slides into the gap between the two sides of the street. Its air wash folds an awning over a shopkeeper’s face. As he pulls it down, two inspectors are already standing on the counterweight platform. Their clerk unfolds his measuring stick against the doorway.

**ASSESSOR** — “This floor was evacuated at dawn.”  
**TAVI** — “Maro, what did you have for breakfast?”  
**MARO** — “Nothing.”  
**TAVI** — “You’re a terrible witness.”

Someone behind the shutter laughs. The assessor hears it. Hold on his face until he decides to close the shutter anyway.

Tavi slides a short insulated baton along the counter. Use the existing sword guard, parry, dodge and directional cut controls. Teach one readable overhead blow in the dry customs shed, then a second fighter approaches from the market. A successful parry disarms the first inspector. A player who misses can still dodge and strike until the inspector yields. Use surrender animations and lowered weapons. No scripted hit on the player during the camera move.

The school has an emergency shelter under customs. Maro cranks its shutter halfway up. Ren cuts a striped locking strap. A room full of people appears in complete silence, seated on the floor, still holding hands exactly as instructed aboard the ship. Let the player walk among them. This is the payoff for an order they gave three minutes earlier.

If players finish early, advance immediately. These times describe a representative run. Never hold the shutter closed to hit a timestamp.

### r_quay.count • playable proof in any order

**Objective** — Ring the occupied blocks • 0/3.

Each block has an old mechanical census bell whose cable physically runs back to the court. Tavi counts returning strokes. Every bell adds a district of amber windows to the city model above the customs desk. Make the sounds and shapes distinct. A wrong turn should reveal a useful route, never a blank wall.

1. **Laundry.** Wind locks sheets around the bell wheel. Release two striped clips in either order. Maro catches the cloth while Ren pulls the rope. A sheet momentarily fills the screen. When it clears, one hundred wind-dried work shirts rise on lines across the gorge. Two short strikes.
2. **Clinic.** A portable oxygen cart occupies the bell track. Act to take its handle. A medic takes the other. Walk with her for five metres. She sets the pace. On release she brakes rather than sliding away. The patient reaches up to ring the bell personally. One long strike. No separate escort health bar.
3. **School.** Follow the chalk flight diagram down the switchback. The missing clapper is being used as a doorstop. Ask for it with Act. A teacher trades it for Ren’s baton for a moment. Children cover their ears before the sound. Three quick strikes. The baton is returned on leaving.

After the third bell, the court still registers zero. Tavi opens a panel and finds cloth jammed into the receiver. This happens every run, once. It is a reveal, never an unexplained progress reset. Retain 3/3 and switch the objective to **Remove the cloth at the receiver**.

**MARO** — “It’s been ringing in there all morning.”

Pull the cloth out. All three patterns overlap. The assessor folds up the measuring stick, puts it away and helps a resident stand. He still refuses to sign the correction.

### r_quay.stay • defend the connection

**Objective** — Keep the receiver connected • 20 seconds.

Two inspection teams come to sever the line. One approaches on the upper street, the other takes the awnings. Let the player intercept or defend beside the receiver. When a clamp is knocked off, pause the transmission, mark the loose clamp and let any standing player reattach it. Preserve accumulated time. Give the remaining enemy count only when defenders are truly blocking completion. A remote technician holds the far clamp in solo play.

At full transmission the original live voice is routed to the archive. The receiver speaks the false certificate again, complete with the identical little throat-clear. Ren quietly imitates it half a beat in advance.

**REN** — “I was twelve when I said that.”  
**TAVI** — “Where?”  
**REN** — “In a room where we practised telling the truth.”

### r_quay.lift • transition

**Objective** — Take the freight lift below the reservoir.

The assessor places his measuring stick between the lift doors so they cannot close on Tavi. He walks away before she can thank him. The lift descends past the undersides of homes, then an exposed wall of water held behind glass. The second sun turns every bubble into a moving coin. Maro stays at the receiver. Keep his voice on the radio.

## 6 / R03 — In My Name

**Mission ID** r_witness. **Target duration** 9–12 minutes. **Purpose** Choose who can use the evidence. Escape the archive and deliver the damaged Heron to the existing crash site.

**Map.** Reservoir intake (0, 44), archive pool (0, 12), west cylinder (−18, 8), east cylinder (18, 8), witness chair (0, −12), pressure door (0, −30), emergency berth (0, −62). One visible ring walkway. Two floor heights. Three pillars cast reliable cover across the water. Give each pillar a unique cutout so people can call directions to friends.

### r_witness.listen • playable investigation

**Objective** — Find the original recording.

A voice appears to come from underneath the pool. Follow its reflected light to the west cylinder. When Ren touches the brass shell, the water’s surface becomes still. Hear a young student repeating a witness exercise, with a teacher sliding a wooden token across a desk. No face or identifying voice for the teacher. Show the token rolling in an abstract reflection, then cut back to Ren’s adult hand holding a real one.

**YOUNG REN, recording** — “I have walked the lower streets.”  
**A chair scrapes.**  
**YOUNG REN** — “Can I say I haven’t? I haven’t.”

The east cylinder contains an unrelated sentence from another exercise, ending in the same throat-clear and the declaration that no one was there. The signed order is assembled out of the two exercises. Let players swap which cylinder they hear first. Mark each one individually and caption the repeated sound. No audio-only puzzle.

### r_witness.compare • playable deduction

**Objective** — Align the two recordings at the desk.

Turn two brass wheels using left/right and Act, or drag the corresponding phone controls. Each has five indexed stops. Raised ticks on the rings visibly meet at the matching breath. Give a tactile detent at each stop and an optional direct alignment after two attempts. Cooperative players can take opposite wheels. A solo player locks one and walks to the other. Once aligned, the machine plays the complete training exchange and the false order back to back.

The desk opens. Inside are six more metal nameplates, each bearing the name of someone whose voice can still command a fleet after death. Do not read six biographies. Let one plate bear the mark of the courier service.

**REN** — “Eska. When did you last give them your voice?”  
**ESKA, over radio** — “Every time I land.”

### r_witness.assessor • combat with a changing room

**Objective** — Get the cylinder past the guard.

A Meridian warden descends the spiral stair. The assessor stays behind the glass and can be seen trying to shut down the machine. Telegraph a shield rush by the reflection of the warden’s heel disturbing the water. The same wind-up must be readable directly when reflections are disabled.

At half guard strength, a pressure pipe ruptures and the shallow pool drains from one side. Footsteps change from splashes to wet slaps. The exposed floor reveals a flanking route behind a pillar. Use the existing guard-break rules. A successful flank shortens the encounter. An ordinary duel also works.

At surrender, Tavi catches the falling cylinder with both forearms. For the first time she cannot count with her hands. Ren counts the six nameplates aloud for her.

### r_witness.publish • consequential choice

Freeze combat. No crystal on either response. Host selects, then confirms using the existing choice controls. Preview the actual cost.

**TAVI** — “They’ll believe you.”  
**REN** — “That’s how they did it.”

**Left • Give every district a copy.** The forgery can be challenged publicly. The residents’ recorded names will also travel with it. Store witness = public. Across the valley six rival channels begin playing the evidence at slightly different times. The streetlights answer in uneven groups. Later, families must challenge people selling copies of their voices.

**Right • Send the proof under seal.** Tavi keeps the names private. The city must accept Ren as its only public witness for now. Store witness = sealed. One clean reply comes back from the capital. Every light comes on at precisely the same moment. Later, people queue for Ren’s personal verdict on matters they could decide together.

Neither side changes the four existing endings. Both save Orris. Do not colour one option as virtuous.

### r_witness.depart • launch under load

**Objective** — Get back to the Pale Heron → Release the two berth locks.

Maro arrives with the emergency trolley. Tavi puts the cylinder aboard, then takes it off again. It belongs in Orris. Ren goes back to the ship with a little stamped receipt instead. If public, it carries six separate thumbprints. If sealed, one.

On the first lock, the Heron’s tail drops into empty air and the second lock screams. Eska transfers thrust to the intact side. She holds up one palm until the weight comes off the pin. Allow the second release only then. The marker should read **Wait for Eska’s hand** and change to **Release the last lock** when she closes her fist. Give the same cue through text, animation and a soft mechanical click.

The Heron falls nose-first under the city, turns on its side between two immense suspension lines, then straightens below the cloud base. The camera follows from a fixed mount on the damaged radiator. The ship fills half the image. Beyond it, Orris is finally standing on the plateau. The kettle hangs motionless.

A Meridian patrol crosses above. Its search beam catches the ship’s stripe. Eska rolls behind a rock needle. A strike cuts through the radiator hinge and seals the cockpit off from the passenger cabin. A pressure door slides between Ren and Eska. Ren tries to reach through before it shuts. Eska taps twice on her side, with the bare fingertip.

**ESKA** — “Ren. You know what two taps means?”  
**REN** — “I’ve got you.”  
**ESKA** — “Good.”

Two taps answer from Ren. Eska reaches for the manual attitude control. Cut with the pressure door still closed. Transition seamlessly into Reenacted’s version of ashes.fall. Commit the branch and a resumable descent checkpoint atomically. Do not play the old opening first.

## 7 / Replacing the first 34 seconds of From the Ashes

Only change ashes.fall for Reenacted. Reuse the original simulation trajectory, lever predicate, impact, checkpoint and health logic. Match the previous shot to fallAt(0) with a cut on the pressure door. Do not teleport across visible terrain. This is live gameplay. A presentation skip never skips the lever.

| Stage time | Picture and motion | Dialogue and input |
|---|---|---|
| 0–5 s | Ren’s hand is still against the glass. A white panel peels off into the second sunrise. The ship’s warning lights go dark in order from front to back. | Ship computer — “Forward cabin lost.” |
| 5–10 s | A tiny vibration in the door. Ren leans closer. It is a loose buckle repeating the two taps. Let the player look away. | Ship computer — “One survivor aboard.” |
| 10–17.5 s | The split cloud opens to the vast Southern Sand Ocean. Two sun shadows of the same needle slide over the cockpit. Inside the sword case a metal clasp begins to lift. | Ren — “Eska?” Leave the rest empty. |
| 17.5–25.5 s | The amber brake handle from the first interaction is mirrored in the shape of the ballast lever. Frame the lever at the edge of the hand. | Keep the existing live Act window strictly after 17.5 and before 25.5. “Pull the ballast lever.” On success, one solid clunk and a visible change in pitch. |
| 25.5–31 s | The lower hull clips the crest of a dune. Sand advances over the glass in a single dense sheet. When the ballast was pulled show the nose lifting. Otherwise let the ground fill the view. | No repeated voice line. A case latch cracks. At 31 s fire the existing impact once. |
| 31–34 s | Black. Let fine grit patter down inside the cabin. One grain at a time. | Hand off once to ashes.wake. Keep the existing 80 versus 55 health outcome on a fresh run. |

Rejoin the current campaign at wake. Mourning Star is still where players expect. Keep blade matching, three directional obstructions, all four supplies, the search party, temple, Harrow and Sahrakai. Retain the six-second supplies reveal. Replace the spare tool with the real katana through the existing pickup. Keep the helmet echo optional. Beside it lies the other half of the glove.

The original branch must still play its current crash unchanged.

## 8 / Carry the opening through the existing campaign

Keep every existing mission’s win conditions and reward. In Reenacted add one specific consequence or image to each. Tie details to actual completion and witness state. If the player jumps ahead, fall back to the current scene instead of assuming a relationship.

| Mission ID | Direction for the Reenacted branch |
|---|---|
| ashes | With the helmet echo, Ren answers Eska’s recording by tapping the helmet twice. Without it, let the player discover the glove without an explanation. |
| horizon | At Teshin, Seli wraps the loose cup in a knotted strap from Orris. She refuses to put a name on the delivery receipt until she has counted the bottles. Keep Iven’s empty cup. |
| master | At the stone asking who taught Ren, let Ren start the polished legal answer, stop and try again in their own words. Nahl hears the difference. |
| shadow | The vellum beneath Dray’s order carries the same registration holes as the childhood exercise. Keep Orrin’s countersignature as the first hard evidence of her part. |
| mirrors | The glazier has blacked out his cart’s registry number if public. If sealed, he shows Ren a rejected request to see the evidence. Never require this optional mission. |
| back | Beyond the crest, Sael Ombra’s stationary ship roofs echo Orris. Nahl says, “Those ones never learned to land.” Keep the existing ride, dismount and city timing. |
| banners | A fighter recognizes Ren’s public voice and asks for a live answer before raising the first banner. If sealed, the fighter is already saluting. No extra input gate. |
| tempest | Each fallen mast briefly releases a trapped fragment of a different civic announcement. After the last, restore the silence that makes Nahl’s whistle carry. |
| sleeping | Show the same family posture by a dry tap, hands joined. This time the first person to stand is a child hearing water in the pipe. |
| caravan | Iven tests the axle by touching it with one fingertip. Ren starts to say Eska’s name and changes it to “Hold it there.” Keep the chain-pin interaction. |
| siege | Vashkar recognizes the archive receipt. “I was told the witness had been there.” Let him look to the crowd for an answer before the existing verdict. |
| fleet | The flagship’s turn order arrives in Eska’s voice before Ren reaches the helm. It gives the wrong heading. Her real old recording after the turn stays intact. |
| furnace | The smith makes the first replacement part for Seven from the King’s cooling stock. It is stamped with an open hand beside the six-hole hinge. |
| tide | The baker recognizes the two-tap signal through a submerged window. Let a second unseen hand answer from below. The existing bells still carry the objective. |
| garden | The Other Ren repeats the breath from the cylinder. Then an unpractised, ragged breath. The real fear is being remembered more cleanly than one lived. Keep the five names in order. |
| blades | After Ilsabet’s confession, Ren asks, “Did you keep the practice cylinders?” She replies, “I kept every mistake. You were so proud when you fixed one.” Preserve her fate choice. |
| moon | Retain Seli, the smith, the baker and the gardener. After their replies, let two quiet knocks travel over the empty channel. Caption them. Do not confirm a resurrection. |
| descent | Allied ships hold the avenue by sharing the load on six lines. Seven’s repaired split tail is visible high above the opening. Let Maro fly it. |
| sovereign | At the vacant chair the voice system offers to finish Ren’s sentence. Ren removes the cylinder. Keep crown and people as two unassisted decisions. Preserve the original four final images and title cards. |

## 9 / After the Throne

Build these as a selectable continuation after sovereign.dawn, not an interruption to the ending. The premise is that a whole society learned to anticipate what Ren would say. Now it is dangerous to disagree even when Ren wants to be contradicted. Make arguments playable through witnesses, traffic, machinery and decisions. Carry the original result into every level.

### R04 • The Tomorrow Market • r_market • 10–13 minutes

**Place.** A city built down the shaded face of a plateau on Aurelion. In the upper stalls officials sell printed forecasts. Down below, families buy food according to the decisions those forecasts say Ren will make tomorrow. Thousands of paper strips blow in a single direction, then reverse together as a passing carrier draws air up the shaft.

**Opening shot, 8 s.** Follow a warm strip out of a press. It wraps around Ren’s hand. The paper announces a well closure scheduled for tomorrow, signed by Ren. Below, a queue is already fighting over water.

**TAVI** — “You haven’t decided yet?”  
**REN** — “I haven’t even seen the well.”

- **r_market.paper.** Follow the same watermark through three stalls. Hold each slip to the second sun. The prices differ. The alleged witness signature is identical. If public, traders have sold pieces of the original recording. If sealed, a clerk is selling guesses about what is hidden.
- **r_market.queue.** Open a path for the water cart by moving two shade frames, or follow the roof route and use a public counterweight to open the lower gate. The crystal follows the chosen approach. Completing either retires both.
- **r_market.audit.** Compare the meter reading with the printed allocation. Align two physical dials as in R03. The plate beneath the meter bears a familiar serial number. Lift it to reveal the six district stamps from Orris, all carved into one printing block. The press foreman admits the registry bureau made the first certificate to meet a fuel quota. His job was to print the result before anyone asked the residents. The figures are accurate. The emergency is caused by everybody drawing a week’s water on the same day.
- **r_market.hour.** Give up the next official speaking slot to the well crews or issue a personal correction. Store market = crews or ren. Show the costs before confirmation. Crews take longer to restore order but the queue begins managing itself. Ren empties the queue immediately and creates a new one outside the palace.

End on a printer rolling out a fresh strip. The clerk looks at it, looks at Ren and turns it facedown.

### R05 • A Voice With No Lungs • r_return • 12–15 minutes

**Place.** The interior of a moving repair dock above the dark side of Veyra. A field of retired courier ships drifts through a ribbon of reflected sunrise. Every hull has a different patch covering the same weak joint.

**Opening shot, 9 s.** Frame a familiar white repair strip through a cabin window. Eska’s voice asks Ren to bring the ship in. The camera withdraws through a missing wall. The cabin is open to space. The voice comes from a tiny dock speaker still trying to complete a landing.

- **r_return.cross.** Traverse three connected service platforms using the moon’s low-gravity launch and recovery rules. Mark the next safe platform. Let a failed leap recover at the last solid footing.
- **r_return.tow.** Maro flies Seven. Ren works the same two-needle trim system from the opening, this time pulling an abandoned courier out of a closing dock. The number of waiting civilians on the radio reflects the choice in the market.
- **r_return.test.** Select two of three memory prompts at the console. Flight number receives an immediate answer. The question about the glove returns a maintenance invoice. Two taps cause the machine to ask for a destination. It knows every word Eska ever transmitted, and nothing she taught Ren behind the sealed door.
- **r_return.refuse.** Dock security tries to issue a launch command in her voice. Deflect its three marked pulses into dead receivers using real guard timing, with an alternate insulated breaker route. Preserve Eska’s personal messages while physically removing the authority plate that lets them command a ship. Do not make the player delete her memory to win.

**VOICE** — “Passenger. Where are we going?”  
**REN** — “You get to stay.”

The dock speaker falls quiet. Ren taps twice anyway. No answer. Hold on the fingertip for two seconds, then give the view back.

### R06 • The Eighth Line • r_line • 15–18 minutes

**Place.** Return to Orris a year after the first landing. Children now use the old restraints as swings. The crack in the passenger cage window has been repaired with a neat brass star. The kettle has a dent. The school’s painted fleet diagram now has a line leading to a hand-drawn house outside the circle.

**Opening shot, 7 s.** Repeat the first reflection from exactly the same low camera. This time the water shows the people standing beside Ren. Tavi steps around the pool, leaving the image intact.

**TAVI** — “They want you to tell us where to land.”  
**REN** — “And you?”  
**TAVI** — “I’d like to learn how to be wrong without taking a city with me.”

- **r_line.inspect.** Visit the school, clinic and laundry. Each resident proposes a different landing site and names a real drawback. Record all three before the vote. Repeat the earlier gestures with different people in charge.
- **r_line.cutoff.** An automated evacuation begins under an archived voice. Reach the old receiver as whole streets lift. Defend the two mechanical disconnects while Maro takes Seven out of automatic flight. One player can latch them sequentially. Co-op can split up.
- **r_line.vote.** Hear each district answer on its original bell. If the crews spoke in R04, their operators already know the procedure. If Ren spoke, teach the first responder by ringing the matching pattern once. Include visible pulses, captions and Act equivalents. No rhythm-only progression.
- **r_line.descent.** The safe eighth line is a ground cable the residents have built themselves. Put the player on the winch. Use the learned trim, wait for Tavi’s closed fist, then release. This time Ren’s hands are below the ships. The enormous city moves away from the camera, throwing a moving eclipse across the valley. A strip of sunlight travels from Ren’s hand up the cable to the schoolyard.
- **r_line.after.** Apply the existing ending, then persist completion and return to the Reenacted map. No extra throne decision. No golden ending.

| Existing outcome | Final playable consequence |
|---|---|
| break + free • The Open Sky | Different bells choose different berths. The neighbourhoods separate into three safe settlements. Ren can walk the new footbridge between two of them. |
| take + free • The Crowned Exile | The city chooses a berth Ren advised against. The clerk holds out a veto stamp. Ren uses its heavy base to hold the map flat while Tavi draws the route. |
| break + bind • The Hollow Flame | Six crews refuse to let go until they see Ren do it. Ren opens an empty palm. A child copies it. The gesture is already becoming another command. |
| take + bind • The New Sun | The city lands perfectly in unison. A seventh bell tries to answer late and is cut off. The player walks to the receiver and finds the same cloth from the first visit, freshly folded. |

Last sound in all four branches — an ordinary kettle boiling in a house whose floor has stopped moving.

## 10 / Rendering brief for the playable build

Use Sportle’s native WebGL2 renderer and procedural mesh pipeline. Review [sunboundgfx.ts](https://github.com/jsetza/Sportle/blob/a4890a38672a0edf6a8b4cc2ea95ed866e003e22/src/client/sunboundgfx.ts) before adding passes. The current code already has two solar shadow systems, procedural material wear and bump detail, roughness variation, sky response, cloth transmission, caustic patterns and atmospheric effects. Keep what works. The water currently reflects the sky through its material response. The opening needs an actual recognizable district in the reflection.

Treat these numbers as starting budgets to profile. The test for success is whether the picture tells the story in motion on a real display.

### Surfaces, faces and light

1. **Procedural noise.** Separate continent-scale drainage, plateau strata, wind scour and individual grit. Use stable seeded coordinates. Anchor the rock to the world and paint wear to ship-local space so texture does not slide down a moving hull. Derive related seam, colour and roughness changes from the same underlying masks. Fade fine octaves with pixel footprint.
2. **Normal mapping.** Generate a tileable, mipmapped detail normal for hammered metal, cloth weave and sandstone. Blend it with the existing broad height-based normal. Use a consistent tangent frame or a correctly reoriented triplanar blend on steep rock. Keep actual geometry on hull outlines, cable grooves and broken ledges. Below a few pixels suppress high-frequency sparkle.
3. **Roughness mapping.** Pack linear material masks for wear, wetness and roughness where useful. Start dry rock at roughly 0.8, dusty paint 0.6, polished grip 0.28 and still water 0.08 perceptual roughness. Adjust in context. A thumb wipes condensation off a handle. Wet stone darkens unevenly and dries first at exposed edges. Keep paint dielectric and exposed metal metallic.
4. **Ambient occlusion.** Reuse the model shade bake in sunboundshade.ts for recesses, shoes, bracket joints and window reveals. Supplement with restrained moving contact shadows at landing pads, hands and the cage. Apply most occlusion to indirect light. Preserve eye sockets and readable faces in dark cabins.
5. **Soft directional shadows.** Stabilize the near shadow projection against sub-texel shimmer. Filter shadow comparisons with cost tied to quality. Keep two offset suns on high settings, giving one a softer, weaker contribution. When Seven passes over the dock let the cool secondary shadow remain. Use a broad moving occlusion mask for the far hull if a full second shadow pass is too expensive.
6. **Subsurface scattering and transmission.** Approximate scattered light with a thickness mask and softened diffuse response on ears, fingers and cheeks. Preserve the surface specular highlight separately. Use the existing thin-cloth path on sails. The critical shot is the warm, translucent edge of Eska’s fingertip against cold glass. Never apply the skin effect to steel.
7. **Fresnel rim light and specular stability.** Use view-dependent reflection already in the shader. Catch the hull bevel, glazing, cable fibres and water at grazing angles. Avoid a constant luminous outline. Broaden undersampled specular lobes based on normal variation to calm distant highlights. See [Filament’s material and lighting overview](https://google.github.io/filament/), [GPU Gems on skin shading](https://developer.nvidia.com/gpugems/gpugems3/part-iii-rendering/chapter-14-advanced-techniques-realistic-real-time-skin) and [Microsoft’s shadow-map guidance](https://learn.microsoft.com/en-us/windows/desktop/DxTechArts/cascaded-shadow-maps).

### The pool and the atmosphere

8. **Planar reflection.** One visible hero water plane at a time. Reflect the camera across it, clip geometry on the wrong side, correct winding and exclude water, UI, first-person arms and recursive effects. Limit the pass to the district, lit windows, cable and relevant actors. On High start at half width and height. Refresh on camera or subject motion. Blend toward the existing sky response at distance. On Performance use a pre-rendered in-engine view of the district projected into the fixed opening pool, with the same live boot ripple. The opening illusion must survive every preset. [Planar reflection principle and cost](https://dev.epicgames.com/documentation/unreal-engine/planar-reflections-in-unreal-engine?application_version=5.9).
9. **Ripples, refraction and water caustics.** A foot contact spawns expanding rings at its actual intersection. Use larger slow waves for reservoir motion and tiny normal ripples for rain. Distort reflected UVs with edge falloff. Below water, attenuate colour by depth. Adapt the existing caustic function to the local pool footprint and sun visibility. The archive pattern must retreat with the drain line. Keep the shelter shutter and floors outside the pool dry. [GPU Gems on layered water motion](https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-1-effective-water-simulation-physical-models).
10. **Volumetric fog.** At High and Ultra, integrate a short depth-bounded ray through local storm and vent volumes at reduced resolution. Start with 6–10 samples, jitter gently and use depth-aware upsampling. Brighten where sunlight travels through cloud openings. Reset any accumulated history after cuts, projection changes or skips. Use height fog and moving cards below High. Never hide a compulsory interaction in a cloud.
11. **Orbital atmosphere.** Use a planet sphere with a thin scattering shell and a separate drifting cloud layer. Precompute a small transmittance lookup for the limb. Give the two suns distinct directions and relative intensity. Use a consistent storm spiral and canyon lights across orbital, aerial and ground views. Keep orbit in a separate render space to preserve precision. [GPU Gems on atmospheric scattering](https://developer.nvidia.com/gpugems/gpugems2/part-ii-shading-lighting-and-shadows/chapter-16-accurate-atmospheric-scattering).
12. **Cloud shadows and aerial perspective.** Advect a broad weather field across the region. Sample it in both sky and ground shading. Cut a moving opening in the clouds above each straining carrier. At distance lose contrast before losing the silhouette. A strip of light on the plateau should warn us the clouds are opening before we see the sun. [Guerrilla’s real-time cloud research](https://www.guerrilla-games.com/read/the-real-time-volumetric-cloudscapes-of-horizon-zero-dawn).
13. **Soft particles and wakes.** Sort the big layers, use pooled instances for dense local debris and depth-fade soft spray at hard intersections. Render broad smoke at reduced resolution and keep bright near sparks sharp. Drive water spray, cloth, dust and winch steam from one wind field plus localized engine wash. Use hollow turbulent columns with intermittent clear pockets. Reserve opaque debris for pieces near the player. [GPU Gems on off-screen particles and overdraw](https://developer.nvidia.com/gpugems/gpugems3/part-iv-image-effects/chapter-23-high-speed-screen-particles).
14. **Exposure, colour and focus.** Keep the palette graphite blue in the storm, warm white inside occupied homes and oxidized copper on exposed Veyra. Save turquoise for Helion guidance. Adapt exposure slowly when the bridge opens, clamp bright sparks and leave highlight headroom for the second sun. Use restrained bloom. Keep during-play focus sharp. Reserve shallow depth of field for the glove, recording token and final bell when controls are held. Disable motion blur, forced roll, flashes and focus pulls under reduced motion.

### Sound, camera and performance

Use the existing audio system for original effects. Build a recognizable rhythm of two taps, a strained wire rubbing against a pulley and three district bells. Attenuate exterior sound through thick cabin glass. On the orbital cut drop exterior sound altogether and carry a single hull vibration across the edit. Make each cut understandable with sound muted. Caption voices and plot-critical sounds. Do not use film audio, a borrowed score or fake spoken dialogue with electronic babble.

For character exchanges keep a shoulder or working hand in the near foreground and the listener in the middle distance. For aerial views use a readable horizon, constant focal length during a move and a clear foreground object for parallax. Stabilize the camera separately from the simulated deck. Never shake captions, aim reticle or control glyphs. Settle to the actual player view before taking fresh input.

Prebuild meshes and procedural textures in the existing worker. Instance neighbourhood windows, moorings and vanes. Switch distant crowds to grouped silhouettes. Cull the interior behind opaque hulls. Prewarm shader variants before their first shot. Profile before adding any global pass. Follow [MDN’s WebGL performance guidance](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices).

| Preset | Preserve | First savings |
|---|---|---|
| Performance / Low | Same event timing, city reflection illusion, cable motion, silhouettes, guide and two-tap cue | Projected pool image, baked occlusion, layered fog, fewer particles and static distant crowds |
| Medium | Dynamic local ripples, moving cloud shadow, material response and near workers | Lower-density wakes, analytic fog and selective reflection refresh |
| High / Ultra | Live planar pool, local volumetrics, two-sun shadow detail, near face and hand scattering | Scale expensive buffers before reducing gameplay readability |

Use the existing frame limiter and Auto Optimize. For a 60 fps target the whole frame has about 16.7 ms. Compare like-for-like against the current branch on the same hardware and render scale. Report median and p95 frame times, worst hitch, GPU time when available and memory during the reflected city, storm, archive pool and final landing. Do not claim a target until measured.

## 11 / Implementation contract

Baseline reviewed on [Sportle main at a4890a3](https://github.com/jsetza/Sportle/commit/a4890a38672a0edf6a8b4cc2ea95ed866e003e22), including The Empty Cup. Reconcile newer changes first. Keep native Node 24+, TypeScript, WebGL2, one to four players and the 120 Hz authoritative simulation. No new runtime dependencies.

**Campaign identity.** Use an explicit original or reenacted campaign ID on start, continue, replay, stage lookup, war map and party snapshots. Treat absent campaign identity as Original. Keep existing sunbound-save and sunbound-seen keys for Original. Use distinct Reenacted keys and validate each slot independently. Audit URL save handoff, joining, reconnects, host loss and menu changes. A late snapshot from one slot must never write to the other. No silent reset, global rewrite or cross-slot unlock.

**Progression.** In src/shared/sunboundstory.ts use a campaign-aware catalogue. Original still begins with ashes. Reenacted opens r_lift → r_quay → r_witness → ashes → existing route. Preserve shadow unlocking both mirrors and back independently. Use r_lift.brake as the first checkpoint with the opening as its entry reveal. Treat r_lift.survey as a presentation cue before r_lift.trim. Keep the original 19 mission IDs and all original stage IDs. After sovereign optionally unlock r_market → r_return → r_line. Add witness and market to Reenacted’s validated choices. Keep existing crown and people logic. Review marksEarned in sunboundwar.ts, which counts completed keys. Grant marks only for the original eligible missions plus the existing oath bonus. Preserve blade and gear unlocks. Keep the v1 Original parser, its 4,000-character guard and the current campaign tests intact. Test a maximal Reenacted save against the actual transport limits.

**Authoritative staging.** Register the new mission.stage keys with the scene dispatcher in src/server/sunboundmission.ts. Put new scenes in a focused server module. Give each playable stage a clean restart. Restore the correct tool, open paths, ship pose and required companions on checkpoint entry. On retry within a stage, rebuild its starting situation deterministically. Save completed decisions before a cut. Never ask again on a downstream resume. Pure reveal stages resume at their next playable state without duplicating rewards. Persist no raw animation frames or camera positions.

**Reveals.** Extend src/shared/sunboundguide.ts, src/server/sunboundreveal.ts and the client picture path in sunboundlives.ts and sunboundscene.ts. Current offerReveal consumes g.show once per mission. R01 requires both the opening and the post-brake survey. Add explicit cue IDs and independent seen flags for the new branch. Keep existing Original behavior. Drive held presentation from the reveal clock. Do not wait for frozen g.st to advance. Return the same playable state watched or skipped. The server can release a held shot even when a client disconnects. Host skips for the party, guest skip returns to a local steady view. Consume skip input. Preserve pause, recentre and lost-phone behaviour. Under reduced motion offer stable frames. Never freeze an active guard, lever or steering window to show a cutaway.

**Cooperation.** Host owns narrative choices. First valid action from an eligible standing player resolves a shared latch exactly once. Assign trim control to one seat and display the operator’s name. Offer transfer when the operator falls or disconnects. Helpers can operate the brake, align a second wheel, guard a clamp or carry the clinic cart. Nobody needs a second human. Keep allies and civilians out of hostile target selection. Preserve revive, individual look, hand settings, camera mode, replay, photo mode and existing Cinema assistance.

**Navigation and dialogue.** Extend src/server/sunboundguide.ts with every new playable stage and an explicit auto, choice or wait state for noninteractive beats. Reuse Guided, Subtle, Off and Show route. One clear verb plus one reachable point. Guide to an approach or stair before the object. While airborne use the physical instrument, never a point thousands of metres away. Reuse src/shared/sunboundscript.ts for conditional lines and reading time. Names, captions, controller button labels and changed key bindings must agree. If a line would overlap the next critical instruction, move it earlier, let the speaker finish during traversal or omit the optional line.

**World and rendering.** Author the new places in shared coordinates with the existing sunboundplaces.ts and sunboundworld.ts conventions. Keep the player and collision in stable deck-local coordinates during flight. Transform sky, external ships and scenery around that frame. A moving walkable bridge must have matching server and client transforms. If terrain changes, match the CPU height function and HEIGHT_GLSL. Reuse the pose, cinematic, mesh worker, lives, quality, audio and graphics modules. Keep ship clocks deterministic so reconnecting players see the same cable load and landing phase. Avoid per-frame network streams of debris, faces or bones.

## 12 / Definition of done

- Verify Original still starts on the current fall, reads an existing mid-mission save and reaches its original endings. Open Reenacted, create a checkpoint, then alternate between slots twice, including a refresh and an invite.
- Test R01 from a blank save on keyboard, synthetic phone and party modes. Check input by 14 s, missed brake, missed trim, cutter calibration, repeated latch input, both reveals skipped individually, and a host loss between them.
- Test all six bell orders, both archive orders, both witness choices, both market choices and all four endings. Confirm later scenes never invent a missing memory. Play the original route with Mirrors skipped. Confirm no early skill, sword or gear reward.
- Test the descent with Act before, inside and after the current lever window. Confirm a single impact, the correct fresh health and exactly one entry into wake. Resume from the new checkpoint and verify the Original path remains separate.
- Compare the first actionable state after every watched and skipped shot. Test reduced motion, disabled guidance, mute, reassigned controls, guest skip, a downed operator, a late join, simultaneous actions, low graphics and lost WebGL context. A stripped-down weather preset must still communicate all hazards and choices.
- Run npm run check, node --test tests/sunbound*.test.ts and npm run test:sunbound. Extend the current campaign, guide, lives and script suites for the new content. Use the existing development capture and frame-time scripts. Review actual motion at the brake, fleet reveal, first step, false order, pressure door and final landing. Do not claim physical phone testing based on synthetic sensors.
- Give an uncoached player the first seven minutes. Ask what they just saved, whose voice they heard and where they are going next. If any answer is unclear, change the staging or objective before adding more exposition.
- Deliver the working implementation, changed-file summary, test results, comparison captures and known limitations. Keep all other Sportle games untouched.

### Creative reference notes for the developer

[Justin Pearson’s Blender and Houdini recreation](https://www.youtube.com/watch?v=rOgQJiyCdB0) is a visual reference for mass, formation spacing, obscured silhouettes, hot particles in cold weather and the shift to human scale. [TheWrap’s account of the screened opening](https://www.thewrap.com/industry-news/business/dune-3-denis-villeneuve-unveils-the-films-first-seven-minutes-at-cinemacon/) gives context for the weather and military scale. [Penguin Random House’s description of Frank Herbert’s Dune Messiah](https://www.penguinrandomhouse.com/books/342568/dune-messiah-deluxe-hardcover-edition-by-frank-herbert/9781101157879/) informs the questions about concentrated authority, public devotion and conspiracy. Express those ideas through the original dialogue, playable systems and consequences above. All timestamps belong to this game script.

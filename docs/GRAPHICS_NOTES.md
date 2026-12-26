# Graphics notes from two "make it realistic" videos

Notes for making Sportle's games look better, taken from two Instagram reels watched on 25 December 2026.

| | Video 1: desert race | Video 2: rainy street |
|---|---|---|
| Link | https://www.instagram.com/reel/DhVKMwOzeMP/ | https://www.instagram.com/reel/DhVpJ4YObnr/ |
| Creator | ali.builds.things | rigmatik |
| Length | 47 s | 29 s |
| Made with (their captions) | Opus 5.6 and Blender, tagged Three.js | Code only, Three.js |
| Techniques | 12 | 7 (all also in video 1, except its volumetric light is a lamp beam, not fog) |

**How these were made:** I looked at a frame from every second of both videos, plus close-ups of the before/after moments, and read both captions. I did not hear the audio, so anything said only in the voice-over is missing. Neither video shows its code or prompts. Notes on *how* an effect was probably built are my reading of the picture.

## The main idea

Both videos say the same thing: **"make it realistic" is too vague for an AI. Name the exact technique, the exact object, and the result you want.**

- Weak: "Make the ground look realistic."
- Strong: "Add procedural noise to the sand: large colour patches, small grains, and tyre tracks. Fade the small detail out with distance."

Both also keep the same scene and camera and add one technique at a time. That is a good way to work as well as a good video: you can see what each step adds and drop the ones that don't help.

## Video 1: desert race, step by step

| Time | On screen | What changes |
|---|---|---|
| 0:00 | "You Asked For This" | The finished look: low sun, dust, glowing exhaust |
| 0:02 | "You Got This" | The flat version: plain orange ground, plain blue sky, dust drawn as solid balls |
| 0:04 | "make it realistic", crossed out | "Use these twelve words" |
| 0:07 | **1. Procedural noise**: "Turns flat orange into sand" | Sand gets colour patches and tracks, cliffs get rock layers, the car gets rust, the flag gets torn edges |
| 0:10 | **2. Normal mapping**: "Cuts cracks in the boulders" | Rocks and ground catch light on small cracks; the shapes stay the same |
| 0:12 | **3. Roughness map**: "Splits chrome from rust" | The bumper and engine reflect the sky; rust and paint stay dull |
| 0:14 | **4. Ambient occlusion**: "Darkens every gap" | Darker under the car, in the wheel arches and between rocks |
| 0:17 | **5. Soft directional shadows**: "Put the cars on the ground" | Long, soft shadows. The sky also turns from blue to gold here |
| 0:20 | **6. Subsurface scattering**: "Lights the flag from behind" | The flag goes from dark red to glowing orange-red when the sun is behind it |
| 0:23 | **7. Planar reflection**: "Gives you the race twice" | Flat blue ground becomes a wet mirror showing cliffs, cars and sky |
| 0:25 | **8. Water caustics**: "Ripple over the sunken rocks" | A moving net of light on the lake bed, with stones visible under the water |
| 0:28 | **9. Fresnel rim light**: "Traces every spike" | A thin bright edge on the vehicles while they are in shade |
| 0:30 | **10. Volumetric fog**: "Buries the cliffs in dust" | Far cliffs fade into gold haze that is brightest near the sun |
| 0:34 | No label | Nitro starts with flat yellow triangles for flames |
| 0:36 | **11. Emissive bloom**: "Now it burns" | The flames turn white-hot, glow, and light the ground |
| 0:38 | **12. ACES filmic tone mapping**: "Balances it all" | The blown-out sun and sand calm down and the colours settle |
| 0:41 | "Same Race, twelve words later" | The finished look |
| 0:44 | "Comment NITRO" | Asks viewers to comment for the prompts |

### Details worth copying

- **One strong colour contrast.** A teal car on orange sand is easy to follow at any size.
- **One object that shows off the light.** The flag moves all the time and shows both the wind and the backlight.
- **A low sun ahead of the player.** It gives long shadows, a glowing flag, bright dust and rim light all at once. This does more for the look than most single effects.
- **Three layers of depth.** Sharp car, softer rivals, hazy cliffs.
- **Speed you can feel.** The ground near the camera is streaked. During nitro the car looks smaller in the frame, as if the camera drops back, while the speed climbs from 108 to 162 mph.
- **A tiny HUD.** Just place and speed, in plain white text. Nothing covers the action.
- **Progress during the demo.** The car climbs from 6th to 1st, so there is a reason to keep watching.
- **Light and shade take turns.** The car drives through cliff shadow and back into sun, which makes the lighting feel real.

### Where the video oversells

- Several steps change more than the named technique. "Procedural noise" also brings new dust, rust and a torn flag. "Soft shadows" also swaps in a sunset sky. Asking for one word alone won't give you the whole change.
- The rim light step is hard to notice. Treat it as a finishing touch.
- The fog is so thick at 0:31 that it hides the rivals, and it is much thinner two seconds later. A playable game needs the thin version.

## Video 2: rainy street, step by step

| Time | On screen | What changes |
|---|---|---|
| 0:00 | "Don't tell AI to make it realistic" | A before/after slider over the whole street, then "Use these 7 words" |
| 0:04 | **1. Normal map**: "Carves the joints between bricks" | Flat painted bricks get deep joints and rough faces |
| 0:07 | **2. Roughness map**: "Wet ground shines, dry stays matte" | A dull road becomes wet cobbles reflecting shop lights and windows |
| 0:10 | **3. Soft shadows**: "Objects sit on the ground" | A road barrier stops floating once it has a shadow |
| 0:13 | **4. Ambient occlusion**: "Corners and gaps get darker" | Fruit crates gain depth between the slats and behind the stack |
| 0:16 | **5. Volumetric light**: "You can see light in the air" | A street lamp gets a visible cone of light in the rain |
| 0:19 | **6. Emissive bloom**: "Neon spills onto what's around it" | A flat fish sign becomes glowing neon, with colour on the wall around it |
| 0:22 | **7. ACES tone mapping**: "Tames highlights, settles colour" | White-hot lamps and crossing stripes get their detail back |
| 0:25 | "Save it for your next scene" | A list of all seven |

### Details worth copying

- **Each technique gets the object that shows it best:** bricks for normals, a wet road for roughness, a barrier for shadows, crates for occlusion, a lamp for light beams, neon for bloom. Test each effect the same way.
- **Warm against cool.** Orange shop light against a dark blue city, with one yellow umbrella as the focus.
- **Wet ground doubles every light.** It is a cheap way to make a night scene look rich.
- **Simple shapes are fine.** The people and props are basic. Light and surfaces do the work.
- **Clear teaching layout:** big technique name, one short line, a thin pointer to the exact spot, and a progress bar.

### Where the video oversells

- The wet road needs a real reflection as well as a roughness map. Roughness only decides *where* it shows and how blurry it is.
- The normal map is too strong on the wooden window frames, which turn stripy. Wood needs far less than brick.
- The light beam also washes out the tram and the building behind it. Keep beams faint.

## What each technique is, and what Sportle already has

I checked `src/client/renderer.ts` and the per-game graphics files. "Shared" means every game that uses the common renderer gets it.

| Technique | In plain words | Sportle today |
|---|---|---|
| Procedural noise | Surface colour made by maths, not image files | In Sky Glide, Sky Aces, Fishing, Rowing and SUNBOUND. The shared material only has carpet speckle, faint court grain and block edges |
| Normal mapping | Fakes small bumps by bending the light | SUNBOUND's sand ripples and grains, Sky Aces' terrain. SUNBOUND's stone and metal draw their seams as dark lines, not bumps. **Not in the shared material** |
| Roughness map | Some parts shiny, some dull, on one object | SUNBOUND has worn stone, hull plates, steel and gold with uneven shine. The shared material has one shine value per surface. **No variation within a surface** |
| Ambient occlusion | Darkens corners and gaps | Only Sky Glide's blocks. **Biggest gap** |
| Soft directional shadows | Soft-edged shadows from the sun | Shared, on High and Medium. Off on Low |
| Subsurface scattering | Light glowing through thin things: cloth, leaves, ears | A simple version for SUNBOUND's cloth, plus a glow across its sand. **Not in the shared material** |
| Planar reflection | Draws the scene again, mirrored in a flat floor | Shared, High only |
| Water caustics | Moving light net under shallow water | Fishing and Rowing |
| Fresnel rim light | Edges catch more light than the middle | Shared, but very faint. Stronger in SUNBOUND and Sky Glide |
| Volumetric fog and light | Haze and beams you can see in the air | Shared distance fog and simple light beams. SUNBOUND and the flying games have richer haze that follows the sky's colour |
| Emissive bloom | Bright things glow past their edges | Shared, on High and Medium |
| ACES tone mapping | Squeezes very bright light into screen range, like film | Shared, on every quality level |

So the finishing steps are already in place. **What the shared look mostly lacks is surface detail**: bumps, uneven shine and dark gaps.

**SUNBOUND is the example to copy from.** `src/client/sunboundgfx.ts` already draws weathered stone, plated metal, woven cloth and wind-blown sand with maths alone. Much of the work below is bringing a lighter version of that to the other games.

## Recommended order for Sportle

1. **Surface patterns in the shared material: noise, bumps and uneven shine together.** The shader already picks a `pattern` number for each surface, so new ones (sand, asphalt, brick, wood, rusty metal) can be added without changing any existing game. Biggest gain, no image files needed.
2. **Contact shadows and occlusion.** Start cheap: a soft dark patch under karts, players and props, plus darker lower edges on buildings. Try full-screen occlusion later, on High only.
3. **Better light direction per map.** A lower sun ahead of the player costs nothing.
4. **Sun-coloured haze.** Tint the distance fog toward the sun's colour when looking toward it.
5. **Hotter flames and sparks.** Very bright core, coloured edge, plus a small light on the ground.
6. **Glow-through cloth and leaves.** Flags, sails, banners and trees.
7. **Wet or icy areas** using the reflection that already exists, broken up by puddle noise.

**Best first test: Sportle Kart.** It is the closest match to video 1, it draws with the shared material, and most of its surfaces are plain colour.

### Things to watch in this codebase

- **Patterns must stick to moving objects.** The current patterns use world position. That works for ground and walls, but rust on a kart would slide across it as it drives. Moving things need object-space positions. SUNBOUND already does this (`vO` in its solid shader).
- **Fade small detail with distance.** Maths-made detail shimmers far away because it has no smaller versions the way image textures do.
- **Shine is capped on purpose** (`specular` is limited to 0.32) so floors don't wash out. Chrome needs its own exception.
- **Spotlights don't cast shadows**, so lamp-lit scenes need contact shadows more.
- **Tune with tone mapping on from the start.** The videos add it last for effect, but it changes how every other setting looks.
- **Measure on High, Medium and Low.** Split-screen games draw the scene more than once, so any cost multiplies.

## Ready-to-paste prompts

These are mine, written for this repo. They are not the creators' prompts, which they only send to people who comment.

**Ground and rock detail**
> In `src/client/renderer.ts`, add new surface patterns to the shared material for sand, asphalt, rock and brick. Build each from world-space noise at three sizes: large colour patches, medium shapes, fine grain. Work out the bumps from the same noise and bend the surface normal with them. Fade the fine grain and bumps out with distance so nothing shimmers. Existing pattern numbers must look exactly the same as before. Show me before/after screenshots from the same camera.

**Chrome against rust**
> Give kart bodywork uneven shine, using the wear and roughness code in `src/client/sunboundgfx.ts` as the starting point. Paint is medium gloss, rust is fully dull, and the bumper and exhaust are sharp chrome that reflects the sky colour. Place rust near edges, seams and the bottom of the body. Anchor the pattern to the kart, not the world, so it does not slide when the kart moves.

**Grounding objects**
> Every kart, driver and trackside prop should look like it touches the ground. Add a soft contact shadow that is darkest where it touches and fades within half a metre. Darken wheel arches and the underside of the body. Keep the sun shadows we already have, and do not double-darken where both overlap.

**Low sun and haze**
> Move this map's sun low and ahead of the main straight. Tint the distance fog toward the sun colour when the camera looks toward the sun, and toward the sky colour when it looks away. Rivals and the next corner must stay clearly visible at racing distance.

**Boost flames**
> Replace the boost flames with a white-hot core, an orange middle and thin flickering tips. Make the core bright enough to trigger the existing bloom. Cast a warm flickering glow on the ground behind the kart. While boosting, pull the camera back slightly and widen the view, then ease it back.

**Glowing flags**
> Make flags and banners glow when the sun is behind them. Brighten and warm the cloth based on how directly the camera looks through it toward the sun, and darken it when the sun is behind the camera. Add a slow wind wave and torn edges.

**Wet night street**
> Make a night version of this track after rain. Use noise to decide where puddles are. Puddles are smooth and use the existing floor reflection; dry road stays dull. Keep the light beams from lamps faint so they do not wash out the scenery behind them.

**Always add this line**
> Change one technique at a time, keep the camera fixed, and give me a before/after screenshot and the frame time on High, Medium and Low for each step.

## Ideas for Sportle's own videos

- Open on the finished look for one second, then wipe to the plain version.
- Keep one game and one camera for the whole clip and change one thing every two to three seconds.
- Use one short name and one short line per step, with a pointer to the exact spot.
- Let something build in the background, such as climbing from 6th to 1st.
- End with the full list so people save it.
- Both creators posted about AI-built scenes, and video 1 carries Instagram's "AI content" label. Label Sportle's the same way where it applies.
- At the time of watching, video 1 had 352K likes and 96.3K shares, and video 2 had 4,450 likes and 2,877 shares.

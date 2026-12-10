# Prompt: make Sportle Sky Glide beautiful and smooth

Paste everything below the line into a new Claude Code session opened on this repo.

---

Upgrade **Sportle Sky Glide** (`/glide`, `/glide/phone`) so it looks great and feels smooth to fly. Read `CLAUDE.md`, `README.md`, `docs/STATUS.md` (the Sky Glide section) and `docs/prompts/SPORTLE_GLIDE.md` first. Every other game (Pickleball, Bowling, Kart, Boxing, Golf, Home Run Derby, Poker) must keep looking and working exactly as it does now.

**The most important result:** flying any course feels silky and looks pleasant and polished on a TV: rich light, depth, texture and atmosphere. A good test: would someone watching over the player's shoulder say "that looks nice"?

## Where things are

- **World:** `src/shared/glide.ts` builds the world. It has 2 m blocks in a 256 × 72 × 256 grid, five courses, seeded generators, and a flight tube carved clear around each racing line.
- **Rendering:**
  - `src/client/glidescene.ts` does greedy meshing in 32 × 32 chunks, lighting per course, cameras, gliders, effects and the minimap.
  - `src/client/renderer.ts` is the WebGL2 renderer shared by all eight games. Glide's block look is fragment-shader pattern 3 (a tint per block and a darker edge). It also has a shadow map, bloom, FXAA, fog, and the chunk list (`addChunk`/`drawChunks`).
- **Server and flight:** `src/server/glide.ts` runs flight at 120 Hz on the server. The screen gets 30 Hz SSE snapshots and interpolates between them.
- **Checks:**
  - `scripts/dev/find-zfighting-glide.ts` finds overlapping faces.
  - `scripts/glide-smoke.mjs` runs a browser check.
  - `tests/glide*.test.ts` hold the unit tests.

## 1. Graphics quality (top priority)

Keep the blocky voxel style, but make it look like a premium, cosy voxel game rather than flat cubes. Do it all with **procedural patterns in shaders and vertex data, not texture files**. The style must stay original (see the originality rules below).

- **Block surfaces:** give each block type a recognisable procedural surface, worked out in world space and shown in a stable way at every distance:
  - grass with a lighter top and darker blades on its sides;
  - layered strata in stone, and speckles in dirt and sand;
  - veins in cave rock;
  - facets and an inner glow in crystals;
  - brick and timber patterns;
  - frost sparkle on snow.
  - Fade the fine detail out with distance so nothing shimmers or shows moiré.
- **Light and shading:**
  - **Ambient occlusion per vertex**, baked when a chunk is meshed (the classic voxel corner-AO, with merges only between faces whose AO matches), so corners, overhangs and tunnel walls read as having depth.
  - Better sun and sky lighting: a hemisphere ambient, a gentle rim or back light, and warmer bounce light near the ground.
  - Soft, stable shadows that follow the glider without swimming or flickering.
- **Sky and atmosphere:**
  - A real sky: a gradient from the horizon up to the top, a sun disc with a glow, and soft procedural clouds.
  - Height fog and distance fog that blend into the sky colour. Distant terrain should fade into the haze, never pop in.
  - A day, dusk, desert, night or golden-hour mood on each course, each worked through with care.
  - Light shafts or god rays where they're cheap.
- **Water:**
  - An animated surface with waves, fresnel reflection of the sky, sun glints, shoreline foam where water meets blocks, and depth tint.
  - The sea must reach the horizon. It must **not end at the map edge**: today the water plane stops and you can see sky under it.
- **Waterfalls:** animated falling water (scrolling streaks), white foam and mist where they land, and a soft rushing sound when nearby.
- **Glow:** crystals and lanterns glow with bloom, light the walls around them (small fake point lights or light baked into vertices), and pulse gently.
- **Gliders:**
  - Smoother capsule characters and wings, and soft wing-tip trails that fade.
  - A speed-lines effect when boosting, and a subtle motion blur or speed blur at high speed (it must stay readable).
- **Post-processing:**
  - Tone mapping and colour grading for each course, and gentle vignette and contrast.
  - FXAA or better edge smoothing, and optional MSAA when the device can handle it.
- **Clutter to fix:** remove or rework the big flat yellow and white cubes that drift in front of the camera. Particles must never cover the view. Also make sure the "GO!" pill disappears after the start.

## 2. Richer worlds: mountains, caves, lakes and transitions

Make each course a **journey that changes scene**. You fly in open sky, then into something enclosed and exciting, then back out. Every course needs at least one strong outside → inside → outside transition.

- **Mountains:** big ranges with real snow caps (snow on top surfaces above a height, never on sheer sides), cliffs and ledges, ice blocks, scattered pine trees, and waterfalls pouring off ledges into lakes.
- **Caves (the highlight):**
  - The flight path dives into a cave mouth and passes through varied chambers: a tall cathedral cavern with crystal columns, a low narrow squeeze, an underground lake with glowing reflections, hanging stalactites and rising stalagmites (always outside the flight tube), and lava or glowing-fungus pockets as accents.
  - Then you burst back out into the sky through a waterfall or a cliff face.
  - Cave walls need depth (AO and strata) and light (crystals, lanterns, shafts of daylight through holes in the roof).
- **Lakes and rivers:** mountain lakes with reflections, rivers that wind through valleys, and the sea with beaches and sea stacks.
- **Biomes along a lap:** for example meadow islands → snowy peaks → ice cave → crystal lake → canyon → back to the sky. Each course gets its own sequence. Upgrade the current five (Sky Islands, Crystal Caverns, Canyon Run, Night Lantern Town, Sky Temple) and keep their identities.
- **Transitions must feel good:**
  - Light and fog adapt smoothly going into caves and coming out: darker and cooler inside, then a bright exposure bloom on the way out.
  - Sound changes too: an echo or reverb in caves, open wind outside.
  - The camera must never clip into walls in tight sections. Shorten the camera boom and widen the field of view slightly there.
- **Fairness:**
  - The flight tube stays clear.
  - Rings stay reachable.
  - Respawn points have ground under them.
  - Bots finish every course on Rookie, Club and Pro with almost no crashes. A two-lap race must still take about 45–140 s.

## 3. Bugs and quality checks

- **Overlapping faces and double walls:**
  - Run `node scripts/dev/find-zfighting-glide.ts` and extend it to catch duplicate or coplanar faces, faces hidden inside solid blocks, gaps or T-junction cracks between chunks, and transparent blocks (water, clouds) drawing faces against each other.
  - It must report 0 problems on every course.
  - Look for flicker by eye too, with screenshots of tunnel walls, water edges and chunk borders.
- **Other bugs to look for:**
  - geometry that pops in;
  - cracks at chunk seams;
  - shadows that leak through cave walls (a cave must not be lit by the sun through solid rock);
  - fog that doesn't match the sky;
  - particles that stay on screen;
  - HUD items left over from an earlier state;
  - camera jitter.
- Fix what you find, and list anything you leave open in STATUS.md.

## 4. Smoothness (equal top priority)

- **Frame pacing:**
  - Hold a steady frame rate, and measure it.
  - Add an FPS and frame-time readout behind a `?stats=1` flag.
  - Measure in headless Chrome and report numbers. Headless timing is only indicative, so say so.
- **Smooth motion:**
  - Snapshot interpolation without stutter: a small adaptive jitter buffer, time-based smoothing (the same at 60, 120 and 144 Hz), and no snapping when a snapshot arrives late.
  - Smooth camera springs.
  - No hitch when a race starts, a glider respawns or the course changes.
- **Performance:**
  - Build chunks on idle or spread across frames, so courses don't freeze while loading.
  - Frustum and distance culling, plus a cheap level of detail for far chunks.
  - Keep draw calls in check.
  - Add a **Quality setting (Low / Medium / High)** that is saved and adapts automatically when frames drop. Low must still look pleasant.
- **Phone feel:** keep the yoke smoothing and the delay from input to screen at least as good as now. Measure the loopback delay again, and record it in STATUS.md next to the old 105–110 ms.

## Rules

- **Shared renderer:**
  - Changes to `renderer.ts` must be additive and opt-in. For example, new shader patterns or modes used only by Glide, behind flags that are off by default.
  - Every other game must render pixel-for-pixel the same. Check this with screenshots of each game before and after.
  - Run `npm run test:browser` for all eight games.
- **Originality:** no Minecraft or other game's textures, block names, sounds, mobs or UI. Everything is procedural and Sportle's own.
- **Constraints:**
  - No runtime dependencies.
  - Native WebGL2.
  - Authoritative physics stays on the server.
  - Synthetic sensors only in tests.
- **Shared checkout:** other sessions may be working in this folder. Touch only Glide files plus small, additive edits to shared ones. Add only to the Sky Glide section of STATUS.md.

## Done means

- `npm run check` and `npm run test:browser` pass. Extend the Glide tests for the new world features: caves, lakes, the clear tube, respawns and bot finishes.
- The overlap finder reports 0 problems on every course.
- **Before and after screenshots** for every course are in `docs/screenshots/glide/`: open sky, a cave interior, a cave exit, water and a waterfall, snow, and split screen.
- FPS and frame-time numbers are given at each quality level.
- README, CLAUDE.md, the Sky Glide section of STATUS.md and DEVICE_TESTS.md are updated. STATUS.md says plainly what was only tested headless or with synthetic sensors.
- Final reply: what changed, the screenshots, the measured smoothness numbers, and what still needs a real TV or phone to judge.

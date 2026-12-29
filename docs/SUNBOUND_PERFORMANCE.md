# SUNBOUND: performance, before and after (2026-12-22)

"Before" is the version merged to main as `6240a7b`. Both were measured with the same script, `scripts/dev/sunbound-bench.mjs`, on one Mac (Apple M5), in headless Chrome, one part at a time. Players and phones were scripted.

**Not measured: any real phone, any other computer, a TV, a 120 or 144 Hz screen, or a real internet connection.** The slow line below is a simulated one. See "Still to test by hand".

## Drawing: ms for one whole frame

2560×1440, High, not held to the screen's pace. Lower is better; 16.7 ms is 60 frames a second, 6.9 is 144.

| Moment | Before, median / 99th | After, median / 99th | Slowest 1%, before → after |
| --- | --- | --- | --- |
| Standing in the desert | 10.7 / 11.6 | 6.3 / 7.0 | 85 → 143 fps |
| Walking the dunes | 10.5 / 11.1 | 6.2 / 8.1 | 86 → 120 |
| Sprinting past people | 8.0 / 8.4 | 4.7 / 6.4 | 117 → 147 |
| Turning fast | 10.1 / 12.1 | 6.0 / 7.9 | 82 → 125 |
| Cut after cut | 9.2 / 9.9 | 5.9 / 6.9 | 101 → 138 |
| Several enemies | 10.1 / 11.2 | 6.1 / 7.9 | 84 → 124 |
| Boss, alone | 7.5 / 8.3 | 4.6 / 5.6 | 120 → 168 |
| Boss, three players | 9.8 / 10.8 | 6.1 / 7.6 | 91 → 131 |
| Boss, four players | 10.0 / 10.4 | 6.5 / 8.3 | 95 → 115 |
| Sandworm at full speed | 10.2 / 11.1 | 6.5 / 7.4 | 88 → 135 |
| Aircraft and guns | 8.2 / 9.0 | 4.9 / 6.4 | 110 → 152 |
| Sandstorm | 8.5 / 9.5 | 5.2 / 7.8 | 99 → 128 |

The other looks at the same window, across eight places: Performance 2.2 to 2.5 ms (drawn at 1400×784), Ultra 7.2 to 8.4 ms (with soft shadow where things meet, new). High looks as it did: pictures from both versions were compared side by side by eye.

## Stutter

| | Before | After |
| --- | --- | --- |
| Frames over 25 ms in the first 4.5 s of eight places | 3 (longest 37 ms); 11 (longest 70 ms) in an earlier run without the page's preparation | 0 (longest 23 ms) |
| Window made wider in play | 3 frames over 25 ms, longest 40 ms | 0, longest 18 ms |
| Into and out of fullscreen | not possible | longest 18 ms |
| Mission started again | longest 19 ms | longest 18 ms |
| Changing the look in play | not comparable | up to 3 frames over 25 ms, longest 31 ms |

Preparing a mission takes a little longer than before (up to 120 ms against 58) because more is made ready, behind the loading screen. No stage of any mission builds a model once play has begun (`scripts/dev/sunbound-late.mjs`).

## Movement

How far each frame's movement is from perfectly even, with the screen at 60 Hz.

| | Before | After | After, 40 ms uneven delay each way (before: 16%) |
| --- | --- | --- | --- |
| Walking the dunes | 15.8% | 1 to 8% | 6% |
| Sprinting | 14.6% | 4 to 8% | 7% |
| On the sandworm | 13.7% | 2 to 5% | 2% |
| On the sled | 14.1% | 4 to 6% | 4% |
| Frames off by a quarter or more | 9 to 15% | 0% | 0% |
| Key to first step (2 cm), no delay | 50 ms | 43 to 49 ms | |
| Key to first step, 40 ms delay each way | 150 ms | | 32 ms |

The cause was the server stamping each picture with the time it was sent, while the world in it was up to 8 ms older, by a different amount each time.

## Phone to picture

From the (synthetic) sensor event to the picture, median ms.

| | Before | After | Before, 40 ms each way | After, 40 ms each way |
| --- | --- | --- | --- | --- |
| Blade starts to move | 28 | 16 | 132 | 109 |
| Half way through the turn | 46 | 32 | 144 | 129 |
| Nine tenths | 78 | 38 | 174 | 140 |
| Dodge seen | 14 | 11 | 111 | 113 |

Of the delayed figures about 90 ms is the line itself. A dodge from the phone can't be faster than the line, because the server decides it.

## Network and server, a battle with scripted players

| Players | KB a second to each display | Bytes a picture | Server CPU |
| --- | --- | --- | --- |
| 1 | 183 → 27 | 3118 → 457 | 8% → 8% |
| 2 | 219 → 57 | 3731 → 926 | 11% → 13% |
| 3 | 262 → 83 | 4470 → 1375 | 12% → 14% |
| 4 | 303 → 113 | 5166 → 1830 | 11% → 15% |

Working out what changed costs the server a little more time.

## Long sessions

After 32 missions in one page: 7.7 MB of scripts, steady (7.1 after 8; before: 8.1 to 8.5). Page nodes, listeners and models did not grow in either version.

## The new look and the new Sahrakai (2026-12-25)

What the richer surfaces, light and creature cost, against the version before them (`a296ec5`). Same Mac (Apple M5), same script (`sunbound-bench.mjs gpu`), one look at a time, nothing else running. Median ms for a frame, before → after, in a 2560×1440 window; the lighter looks draw fewer pixels.

| Place | Performance | Low | Medium | High | Ultra |
| --- | --- | --- | --- | --- | --- |
| Open desert | 2.2 → 2.3 | 2.9 → 3.1 | 4.5 → 4.7 | 6.4 → 6.6 | 8.6 → 7.8 |
| Temple fight | 2.3 → 2.3 | 2.6 → 2.8 | 3.3 → 3.8 | 4.8 → 5.4 | 7.3 → 6.6 |
| Sandworm ride | 2.3 → 2.2 | 2.5 → 2.7 | 3.5 → 3.7 | 4.8 → 5.4 | 7.3 → 6.8 |
| Sandstorm | 2.2 → 2.3 | 2.7 → 3.0 | 3.7 → 4.0 | 5.2 → 5.8 | 7.6 → 7.1 |
| Sled | 2.2 → 2.1 | 2.7 → 2.7 | 3.8 → 3.9 | 5.5 → 5.5 | 8.2 → 6.8 |
| Banner battle | 2.3 → 2.6 | 2.9 → 3.2 | 4.2 → 4.5 | 6.2 → 6.4 | 8.3 → 7.7 |
| Garden | 2.5 → 2.4 | 2.9 → 2.9 | 4.1 → 4.2 | 5.9 → 6.2 | 8.3 → 7.4 |
| Throne boss | 2.3 → 2.2 | 2.3 → 2.6 | 3.2 → 3.7 | 4.6 → 5.9 | 8.2 → 6.9 |

- **Performance and Low** cost up to 0.3 ms more, **Medium** up to 0.5.
- **High** costs 0 to 1.3 ms more, most in the throne room, which has shafts of light now. Its longest 99th percentile is 7.9 ms.
- **Ultra** is faster: its soft shadow where things meet is worked out at half size now, in the same pass as the shafts.
- That soft shadow was tried on High and left out. It cost about 1 ms, and High has the kind baked into the models.
- Baking the shade adds up to about 135 ms for the largest model, in the worker, behind the loading screen. No model is built during play (`sunbound-late.mjs`, all missions).
- Time spent by the page's own scripts did not change (1.1 to 1.2 ms).
- **Without a graphics card** (drawn in software, as GitHub does it; also the nearest thing here to a very weak computer), at Low: the menu 73 → 77 ms a frame, the training ring 97 → 108. The first picture of the menu took 2.4 s before and 3.3 s after, because the surface shaders are longer to prepare.
- That made one browser check too slow for its limit: a third page opened while two others were being drawn took 24.5 s before and 29 s after, against 30 allowed. That one page load now gets 60 s.

## The empty cup (2026-12-26)

What the neighbourhoods, people and crystal cost, against the version before them (`7eb95b7`). Same Mac and script, run one after the other. Median ms for a frame, before → after.

| Place | Performance | High (2560×1440) |
| --- | --- | --- |
| Open desert | 2.2 → 2.3 | 6.4 → 6.5 |
| Temple fight | | 5.4 → 5.2 |
| Sandworm ride | | 5.4 → 5.6 |
| Sandstorm | | 5.8 → 6.0 |
| Sled | | 5.5 → 5.6 |
| Banner battle | 2.5 → 2.6 | 6.3 → 6.4 |
| Garden | 2.4 → 2.5 | 6.1 → 6.5 |
| Throne boss | | 5.9 → 5.9 |
| Drowned streets | | 5.2 → 5.4 |
| Caravan road | 2.3 → 2.3 | 5.6 → 5.6 |
| The dawn | 2.2 → 2.5 | 5.9 → 5.9 |

The page's own work stayed at 1.2 to 1.5 ms. Low, Medium and Ultra were not measured this time. The longest 99th percentile at High is 8.1 ms.

## Reenacted: The Hundred-Ship War (2026-12-26)

A hundred ships overhead and two armies of a thousand on the ground. One Apple M5 Mac, Chrome, each frame waited for until the graphics chip had finished it, one measurement at a time. Median / 95th percentile, ms. `REENACTED=1 LOOK=high node scripts/dev/sunbound-bench.mjs gpu`.

| Place | Performance, 1400×784 | Low, 1632×920 | Medium, 2064×1160 | High, 2560×1440 | Ultra, 2560×1440 |
| --- | --- | --- | --- | --- | --- |
| First exchange in orbit | 3.4 / 4.7 | 3.7 / 5.0 | 4.4 / 5.5 | 5.8 / 6.7 (6.8 / 7.6 on another run) | 6.8 / 7.5 |
| The storm | 2.7 / 4.5 | 3.3 / 4.8 | 3.1 / 4.7 | 3.9 / 6.0 | 5.1 / 7.2 |
| Shore assault | 6.3 / 7.6 | 7.5 / 9.3 | 9.4 / 10.2 | 13.9 / 14.9 | 17.7 / 18.6 |
| Shield wall | 6.9 / 8.5 | 7.5 / 9.2 | 9.7 / 10.8 | 14.6 / 15.3 | 18.9 / 20.4 |
| Flooded square | 5.5 / 7.7 | 6.3 / 9.0 | 9.7 / 14.1 | 14.2 / 15.0 | 18.6 / 19.2 |
| Victory from orbit | 2.3 / 3.5 | 2.2 / 2.5 | 2.9 / 4.3 | 4.0 / 4.7 | 5.0 / 5.7 |

**Ultra does not hold 60 frames a second in the ground battles** at this size on this Mac. High does, but barely: the heaviest place, the gate bridge, takes 15.1 / 16.4, with 17.0 at the 99th percentile. Two savings came last, for every look but Ultra: soldiers cast a simpler shape's shadow, and on High the flooded square reflects at half size.

- **Also at High,** before those savings: two waves 5.5 / 6.3, harbour guns 7.9 / 8.7, market 9.5 / 10.1, seven returns 4.1 / 5.1, a year after 12.3 / 13.2, last landing 12.3 / 13.3.
- **The page's own work:** 1.1 to 1.8 ms, 95% within 3.2 ms.
- **Hitches:** 13 places entered at the screen's own 60 Hz: no frame over 25 ms, the longest 22 ms.
- **Memory:** 10.1 to 11.0 MB of page memory over 52 missions one after another; 225 models, steady.
- **Original against the live version** at High: desert 6.7 / 7.6 against 6.7 / 7.0, temple 5.5 / 6.2 against 5.6 / 6.0, sled 5.7 / 6.0 against 5.6 / 5.9, banner 6.3 / 6.6 against 6.4 / 6.9. The same, within the measurement's own spread.
- **Without a graphics card** (drawn on the processor, Low, 720×408): the battle settles at about 110 ms a frame, the title screen the same. The first seconds after it loads are far slower.

## Stormspire (2026-12-27)

"Before" is `797175a`, the live version. Both were driven by the same seeded script (`sunbound-bench.mjs route`) for 20 seconds a leg on one Mac (Apple M5), in Chrome without a window, at 2560×1440 on High. "Whole" is one frame drawn to its end, graphics card included; the target is under 16.7 ms.

| ms, median / 95th / 99th | Before | After |
| --- | --- | --- |
| In flight | 11.7 / 13.2 / 13.8 | 11.9 / 13.4 / 13.9 |
| Busiest ground fight | 15.1 / 16.0 / 16.5 | 15.6 / 16.5 / 16.9 |
| Four players (three scripted) | 15.6 / 16.7 / 17.3 | 16.2 / 17.3 / 17.9 |
| At the tower | not there | 13.5 / 14.5 / 15.0 |

- **It costs about half a millisecond more on the ground.** The houses, the solid shore and the ships' working parts are paid for there. No frame in those legs took over 33 ms, before or after. **Four players at 1440p on High now have nothing to spare**: the slowest twentieth of frames are over the 16.7 ms target.
- **Draw calls**, median: 138 → 209 in flight, 185 → 234 on the ground, 216 → 263 with four, 197 at the tower.
- **Voices at once**, most: 188 → 104 on the ground, 155 → 104 with four, 95 at the tower.
- **The worst spike:** 53 ms, with the first warning of a game, in both campaigns. The mark ◆ is not in the typeface, so the browser searched every font on the computer. All lettering is now laid out once behind the loading picture. Longest frame at that moment since: 18 to 20 ms in three runs.
- **First explosions** of the war, in fresh browsers: longest frame 17 and 18 ms. **The tower's fall:** 26 and 27 ms, none over 33.
- **Twenty minutes of battle** (four legs of five minutes, ground and tower in turn): memory 9 → 14, 14 → 13, 13 → 16 and 14 → 13 MB, so it does not grow. Voices at once, most: 104. **Its frame times are not a fair figure:** another 3D game was running on the same Mac, on battery, by the end of it, and the ground legs gave a median of 18.7 to 19.8 ms, with 63 of 64,438 frames over 33 ms and one stop of 562 ms that is not explained. Under that load the live version and this one were then run in turn, twice each: 17.8 and 18.2 ms against 18.3 and 18.4. Worth repeating on a quiet machine.
- **Models built during play:** none, in any stage of the second campaign.
- **The tower in view from the start** (added later the same day): switched on and off every 40 frames within one run of the ground fight, twice, it cost 0 and 0.3 ms at the median, on a Mac that was busy with other things.

- **The battle over the tower** (added later the same day), High, 2560×1440. On the benchmark's route, whole frame, without it and with it: 13.9 / 14.8 / 15.1 → 14.7 / 15.3 / 15.7; draw calls 184 → 242; no frame of 960 over 33 ms either way. Standing in the basin and looking at all of it, two runs each: 14.7 to 15.1 / 16.0 to 16.6 → 16.1 to 16.5 / 17.8 to 18.1 (median / 95th), which is **over the limit in the slowest frames**. At 1400×784 it cost 1.0 ms on High and nothing that could be measured on Low. Its far smoke gives way first when particles run short, so what happens near the player keeps its sparks.

**Not measured:** Ultra or Low times, constrained hardware or its 30 fps option, a phone, another computer or browser, and a real connection.

## The invasion, after its owner played it (2026-12-28)

"Before" is `3d89073`, the live version. Same seeded script for both, 10 seconds a leg, run in turn on one Apple M5 Mac, Chrome without a window, 2560×1440 on High. There are far more explosions, pieces and lights on screen after than before. "Whole" is one frame drawn to its end.

| Whole frame, ms, median / 95th / 99th | Before | After |
| --- | --- | --- |
| Busiest ground fight | 15.6 / 16.5 / 17.1 | 15.8 / 16.9 / 17.4 |
| Four players (three scripted) | 16.3 / 17.3 / 18.2 | 14.8 / 17.0 / 17.5 |
| At the tower | 14.6 / 15.3 / 15.6 | 13.2 / 15.4 / 16.0 |
| In flight | 12.0 / 13.8 / 14.4 | 11.4 / 12.8 / 13.2 |

- **No frame over 33 ms** in any leg of any run, before or after. Longest gap with four players: 20–21 ms before, 19 after.
- **The slowest frames were the problem, and two things made them.** Smoke lay over itself up to forty times in front of the eye; it now has a budget and the surplus thins out. The water's reflection and the large shadow map could fall on the same frames; they now alternate.
- **The ground fight and four players still have little to spare at 1440p on High.** Auto draws the world slightly smaller within a few frames when the card falls behind, and brings it back.
- **Aim and steps over a line that stalls** (`sunbound-feel.mjs`): jolts in 478 frames 29 → 0; fastest single step 19.8 → 3.9 m/s; the view at its worst 0.91 → 0.29 radians from the hand.
- **Not measured:** a slower computer, a phone's own screen, a real network.

## The new look (2026-12-28)

"Before" is `3a6d71b`, the live version. Same script for both, 6 seconds a leg, one Apple M5 Mac, Chrome without a window, 2560×1440 on High.

| Whole frame, ms, median / 95th / 99th | Before | After |
| --- | --- | --- |
| Busiest ground fight | 14.3 / 15.5 / 16.4 | 15.4 / 17.0 / 17.7 |
| Four players (three scripted) | 14.2 / 15.7 / 16.3 | 15.1 / 16.5 / 17.2 |
| At the tower | 13.3 / 14.6 / 15.2 | 13.2 / 14.2 / 15.0 |
| In flight | 11.6 / 14.1 / 15.1 | 11.4 / 13.1 / 14.1 |

- **No frame over 33 ms** in any leg, before or after; longest gap 19 to 20 ms.
- **The ground fight is over 16.7 ms in its slowest twentieth.** Auto Optimize covers that by drawing the world slightly smaller.
- **The first version of the new look was much slower** (ground 22.7 median, four players 25.5). Causes: debris asked every wall on the map, soldiers were whole at every distance and in every pass, the sky was drawn under everything, and patterns were worked out finer than a pixel.
- **Not measured:** a slower computer, a phone's own screen, a real network.

## Seventeen looks, side by side (2026-12-28)

Same four places, one M5 Mac, 1512×860 at two pixels to a point. "Calm" is how rough the quiet parts of the picture are (grain; less is better), "edges" how hard its edges are (sharpness; more is better), at the wall. The times wait for the card after every picture, so they only compare with each other. Drawn with `scripts/dev/sunbound-looks.mjs`.

| | Version | ms | Calm | Edges | Verdict |
|---|---|---|---|---|---|
| 1 | The live one | 16.1 | 10.0 | 21 | grainy |
| 2 | The live one as Auto left it at 120 Hz | 13.9 | 9.8 | 18.5 | grainy and soft: what the owner saw |
| 3 | Every pixel, old surfaces | 19.6 | 10.1 | 24 | sharp grain |
| 4 | Plain surfaces, no film grain | 20.1 | 1.6 | 20.8 | clean, but a toy |
| 5 | Four samples a pixel | 81 | | | far too slow |
| 6 | Painted surfaces | 19.1 | 2.6 | 23.5 | right idea; blobs in the mud |
| 7 | Natural stones, round shields, boots | 19.1 | 2.6 | 24.0 | still murky |
| 8, 9 | Contrast against the surroundings, a little and more | 20.2 | 2.4 | 25.7 | clearer |
| 10 to 13 | Brighter; three strengths of sharpening; shaded corners | 20.1 | 3.5 | 35.2 | clear; bright skies burn out |
| 14 | Slopes worked out exactly | 20.3 | 4.1 | 35.2 | solid; speckled corners |
| 15, 16 | Only the dark brought up | 20.2 | 3.1 | 36.1 | good; dots along edges |
| **17** | **Joints, corners and dots mended** | **19.9** | **3.9** | **32.9** | **kept** |

Real play, nothing waiting for the card (`scripts/dev/sunbound-play.mjs`): the wall battle on Auto, turning, ten seconds.

| Screen | Version | Pictures a second | Late | Worst in a hundred | Pixels drawn |
|---|---|---|---|---|---|
| 60 Hz | live | 60.0 | 0 of 600 | 18.6 ms | 44% |
| 60 Hz | new | 60.0 | 0 of 600 | 18.0 ms | 100% |
| 120 Hz, imitated | live | 72.9 | 0 of 729 | 17.3 ms | 16% |
| 120 Hz, imitated | new | 60.0 | 0 of 600 | 18.9 ms | 100% |

It is not free: at 2560×1440 on High the card needs 17.0 ms against 14.0 in the ground battle, 14.5 against 12.1 at the tower and 11.6 against 11.4 in flight, for 42% more pixels. The second sun's shadows are the dearest single thing left.

What the automatic setting goes by has changed too: late pictures, not the card's own times, which read high whenever the card has time to spare; and a late picture counts only when the card or the page was busy.

## Still to test by hand

- Any phone: hand-to-screen delay filmed in slow motion, on Wi-Fi and cellular; vibration; Safari's use of the WebSocket line and the worker.
- Weak computers, built-in graphics, 120 and 144 Hz screens, ultrawide, 4K, TV browsers. The aims of 30 to 60 and 120 to 144 frames a second there are **not confirmed**.
- Fullscreen in Safari, Firefox and Edge. Only Chrome has been tried.
- Two homes playing together over the internet.
- An hour of real play.

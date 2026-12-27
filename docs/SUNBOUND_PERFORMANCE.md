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
| The storm | 2.7 / 4.5 | undefined / undefined | 3.1 / 4.7 | 3.9 / 6.0 | 5.1 / 7.2 |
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

## Still to test by hand

- Any phone: hand-to-screen delay filmed in slow motion, on Wi-Fi and cellular; vibration; Safari's use of the WebSocket line and the worker.
- Weak computers, built-in graphics, 120 and 144 Hz screens, ultrawide, 4K, TV browsers. The aims of 30 to 60 and 120 to 144 frames a second there are **not confirmed**.
- Fullscreen in Safari, Firefox and Edge. Only Chrome has been tried.
- Two homes playing together over the internet.
- An hour of real play.

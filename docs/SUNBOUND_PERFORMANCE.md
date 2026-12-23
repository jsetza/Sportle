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

## Still to test by hand

- Any phone: hand-to-screen delay filmed in slow motion, on Wi-Fi and cellular; vibration; Safari's use of the WebSocket line and the worker.
- Weak computers, built-in graphics, 120 and 144 Hz screens, ultrawide, 4K, TV browsers. The aims of 30 to 60 and 120 to 144 frames a second there are **not confirmed**.
- Fullscreen in Safari, Firefox and Edge. Only Chrome has been tried.
- Two homes playing together over the internet.
- An hour of real play.

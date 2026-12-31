# Prompt: the Sportle ad baseline

This is the standard for every Sportle social ad (Instagram Reels, TikTok, YouTube Shorts). Give it to any coding agent (Qoder, Codex, Claude) **before** the brief for a particular ad. The brief says *what* the ad is; this file says *how every ad is made and what it must never do*.

Paste everything below the line, then add the brief for that ad.

---

## 1. What Sportle is (say it the same way every time)

Sportle (https://play.sportle.online, repo `jsetza/Sportle`) is a browser game hub. A TV or laptop shows the game. Players scan a QR code and **their phone becomes the controller**, using its motion sensors. There's no app and no console.

The phone's role in each game. **Use exactly these words.** They come from each game's own page; re-check them with `grep -rhoE "Your phone is (the|your) [a-z ]+" src/client`.

| Game | Phone is the… |
| --- | --- |
| Pickleball | paddle |
| Bowling | ball |
| Kart | wheel |
| Boxing | glove |
| Golf | club |
| Home Run Derby | bat |
| Poker (play chips only) | your hand (cards) |
| Sky Glide | yoke |
| Sky Aces | flight stick |
| Bomber Missions | yoke + bomb bay |
| Fishing | rod |

**Daily Sportle** (`src/shared/daily.ts`, `docs/prompts/SPORTLE_DAILY.md`):
- one challenge a day, in one game, the same for everyone;
- numbered "Sportle #N";
- unlimited tries;
- a 🔥 streak;
- a spoiler-free Share text.

**Sportle Unlimited** is the full hub.

Check `CLAUDE.md` for the current game list before you write. Games get added.

## 2. The format

| Item | Standard |
| --- | --- |
| Frame | 1080×1920 vertical, 30 fps, H.264 (`libx264 -crf 17 -pix_fmt yuv420p`), AAC 192k 48 kHz, `+faststart` |
| Length | main ad 30–60 s, **plus** a 15 s cut of the same ad |
| Loudness | −14 LUFS integrated, −1.5 dBTP (`loudnorm=I=-14:TP=-1.5`) |
| Hook | something moving and readable in the **first second**; the title by 1.5 s |
| Safe zones | keep important text out of the bottom 20% and the right 12% (platform buttons and captions) |
| Title boxes | black box, white uppercase Arial Black, top-left, below the top 9% |
| Stamp | `PLAY.SPORTLE.ONLINE` (and the date for recaps), bottom-right above the safe zone |
| Captions | burned-in 1–2 word pop-ins, white with a thick black outline; words with numbers and player handles in yellow `#ebf538`; just above the middle of the frame |
| End card | SPORTLE logo, `PLAY.SPORTLE.ONLINE`, one call to action |
| Cover | `cover.jpg`, 1080×1920, a big two-line title over the best frame |

### The narrator
Every ad uses the same narrator:
- **Voice:** Piper TTS `en_US-john-medium`, `lengthScale 0.6`, pitch ×1.077 (`asetrate=rate*1.077,aresample=rate,atempo=1/1.077`), 0.14 s between lines. This is a generic TTS voice; **never clone a real person's voice.**
- **Tone:** calm, matter-of-fact, a little dry and funny, like a sports recap. About 4 words per second.
- **Lines:** keep each line under about 6 s so the edit can cut on line boundaries.
- **Two versions of every line** in `script.json`:
  - `text` is what's written;
  - `say` is spelled for the voice: `Sport'l` for Sportle, `play. dot. Sportul. dot. online.` for the site, numbers written out, handles respelled. A list of pieces is joined with short pauses.
- **Check by ear:** run every voice file through whisper (`whisper-cli`, `ggml-small.en`) and respell until the transcript matches.

### Music
- **Generated from scratch** (synthesised in a script), so it's royalty-free by construction.
- No downloaded tracks, and not the old house track (it was removed on purpose).
- Duck it under the voice with a sidechain compressor, and fade it out over the last 1.5 s.

## 3. Proven ad shapes (pick one, or say why you're doing something new)

1. **Crowd recap** ("Every Sky Glide glider from today's race", "100 jets, 1 survivor"):
   - a hook, then the count ("500 started, only 389 finished");
   - one "how it works" line;
   - 2–3 named funny moments, with top-5 cards;
   - the winner, then the call to action.
   - The crowd is simulated, so it's labelled (see §5).
2. **Showcase** ("This is Sportle. Eleven games…"): one line per game over real footage, with a title box "GAME / Your phone is the X". Then how to start (open the site, scan, play), then the call to action.
3. **Quiz / guess** ("Guess the game from the phone"): the phone screen as the clue, the TV as the reveal, and "comment your score".
4. **Countdown** ("Top 10 most satisfying"): #10 down to #1, with a slow-motion impact and #1 played twice.
5. **Daily dare** ("Bet you can't beat today's Daily Sportle"): the real challenge, funny failed tries, the real solve with ✅ and the streak, then "your turn". It can be made for any date.
6. **Problem → solution** ("Turn any TV into a game console"): a crossed-out "no console / no controllers / no downloads" list, three real setup steps, then "your phone becomes…" one game per beat.

**Calls to action, in order of preference:**
1. "Play today's Daily Sportle at play.sportle.online."
2. "If you want to be featured in our next video, play at play.sportle.online."
3. "Comment your score / tries / guess."

Use only one or two per ad.

## 4. How an ad is built

The working tools live in the local `ads/` folder. It isn't committed, because it holds large renders. Each ad gets its own folder `ads/<ad-name>/` with an `out/` subfolder (git-ignored), a `README.md`, and these steps:

1. **Footage.** One of two kinds:
   - **Filmed live** (preferred). Start the real server on its own port and data folder (`DATA_DIR`). Open TV pages in GPU headless Chromium (`--use-angle=metal --enable-gpu --ignore-gpu-blocklist --force-device-scale-factor=2`, viewport 540×960 at a pixel ratio of 2, which gives true 1080×1920 frames). Record with the DevTools `Page.startScreencast`, and turn the timestamped frames into constant 30 fps with an ffmpeg concat list.
     - Hide the site menu (`.topbar`).
     - Play the games with the keyboard or the **synthetic phone helpers** `scripts/*-phone.mjs`, using the same start flows as `scripts/*-smoke.mjs`.
     - Film the phone page and the TV page at the same moment when the ad needs both.
   - **Simulated crowd replay.** Drive N synthetic players through the game's **own server functions** (for example `newGlide`, `stepGlide`, `glideInput`), with a fixed seed, and save a binary track and `meta.json`. Replay it on a capture page that uses the game's real renderer, on a virtual clock. Re-roll seeds until the story is good, and log why you chose the seed you kept.
2. **Facts.** Compute every number from the recording or the game's own results: never from narration callouts, never by hand. Print them, and keep a table in the README of each fact and where it came from.
3. **Script** (`script.json`). Write it after the facts are known. Then voice it and check it with whisper.
4. **Edit.** Lay the shots and overlays on the narration timing. Draw overlays (boxes, cards, stamps, end card) as transparent PNGs with Playwright, and lay them out with the ffmpeg concat demuxer + `overlay`. (Homebrew ffmpeg has no drawtext, ass or subtitles filters.)
5. **Mix.** Put each voice line at its start time (`adelay`), add the music bed, and apply loudnorm.
6. **Captions.** Word timings come from whisper per line. If whisper's word count differs from the script, align the script's words to what whisper heard, in proportion. Burn them in last.
7. **Deliverables** in `out/`: `<name>-captions.mp4` (the one to post), `<name>-15s.mp4`, `cover.jpg`. Copy the final versions to `ads/final/`.

**Before calling it done, check the frames.** Make a contact sheet (one frame every 2–4 s) and look at it. Check for:
- no camera inside terrain;
- no debug text, menus or black slabs;
- overlays readable at phone size;
- captions not covering the title boxes;
- the label visible in every frame (if there is one).

**Two agents must never write into the same `ads/<name>/out/` at once.** Render into a copy if another job is running.

## 5. Honesty rules (the owner's rules; never bend them)

- **Real screens only.** Every Sportle screen in an ad is the real game, filmed from the running server. **Never mock, redraw or invent a screen.** If the ad needs a screen that doesn't exist yet, stop and say so.
- **Simulated players are always labelled.**
  - A small "Simulated race" / "Simulated battle" / "Simulated players" label stays on screen for the whole ad.
  - **Never say or imply they are real players.**
  - Don't call them "AI" either.
  - Their handles are made up and kid-safe.
- **Simulated sizes are framed as specials.** Real lobbies have limits (Sky Aces is 16 jets). Say "we put 100 jets in one sky", never "join a 100-player lobby".
- **No made-up social proof:** no invented player counts, reviews, ratings, "#1 game", "millions of players" or testimonials.
- **Claims match the code.** That covers the phone roles (§1), the Daily rules, the modes and player counts. Say "free" only if the site really is free to play.
- **Synthetic sensors make the footage.** Nothing may say or imply that a real person or a real phone was filmed, and no timed result from synthetic phones is shown as a real-world time.
  - **Never generate or fake hands, faces or people.**
  - Use real people only in clips the owner supplies (`ads/<name>/broll/`), and note in the README that they were used.
- **"Be featured" is a promise.** Only use that call to action if a later video really will feature real players' results.
- **Poker is play chips only:** no money, betting or gambling language.
- **Kid-friendly:** jets' pilots always parachute out, there's no blood, and names and art are original. Don't recreate another game's look, characters or narrator.
- **Ad work never changes the game.** Don't touch game code, `package.json` or CI for an ad. If the game needs a change, stop and say what and why.

## 6. Hand-off

When an ad is finished, report:
- the output files and their lengths;
- the ad shape used;
- the fact table (§4 step 2);
- whether the "Simulated" label or owner footage was used;
- anything skipped and why.

Don't post anything. The owner reviews and posts.

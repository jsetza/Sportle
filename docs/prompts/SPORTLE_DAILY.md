# Prompt for Codex: Daily Sportle + Sportle Unlimited

Paste everything below the line into Codex, opened on this repo (jsetza/Sportle).

---

## Context: what Sportle is

Sportle (repo `jsetza/Sportle`, live at https://play.sportle.online) is a browser game hub. A TV or laptop shows the game, and players scan a QR code so their **phones become motion controllers**. The phone's sensors swing a paddle, roll a ball, steer a kart, throw punches, swing a club or bat, or fly a plane.

**Stack:**
- Node 24 and strict TypeScript, run with Node's built-in type stripping. That means **no TypeScript parameter properties**, and relative imports must end in `.ts`.
- Native DOM and WebGL, with **no runtime dependencies**.
- Phones send input as HTTP POSTs to `/api/...`. Displays and phones receive state over Server-Sent Events.
- Each game runs a **server-authoritative 120 Hz loop**, with timestamp and sequence checks on input.
- Optional accounts: email/password or Google, in `src/server/accounts.ts` and `src/client/account.ts`.

**Commands:**
- `npm ci`
- `npm run check`: typecheck plus unit tests in `tests/`.
- `npm run dev`
- `npm run test:browser`: Playwright smoke tests, one `scripts/*-smoke.mjs` per game.

**Read these first:**
- `CLAUDE.md`: the file map for every game, and the guardrails.
- `README.md`
- `docs/STATUS.md`: the honest record of what was tested, and how.

**The ten games.** Each game is `src/shared/<game>.ts` (rules and data), `src/server/<game>.ts` (the 120 Hz room), `src/client/<game>.ts` (the TV page and phone page) and `src/client/<game>scene.ts` (the WebGL scene on the shared `renderer.ts`).

| Game | TV page | Phone is the… | Natural "result" |
|---|---|---|---|
| Pickleball | `/` (Play) | paddle | win/loss vs a bot, points, rally length |
| Bowling | `/bowling` | ball | frame score, strikes, spares |
| Kart | `/kart` | steering wheel | place, lap time |
| Boxing | `/boxing` | glove | KO/decision, round, punches landed |
| Golf | `/golf` | club | strokes on a hole, distance to pin |
| Home Run Derby | `/derby` | bat | home runs out of 10 pitches, longest HR |
| Poker | `/poker` | hand of cards | chips after N hands vs bots (play chips only) |
| Sky Glide | `/glide` | flight yoke | course time, rings, ring streak |
| Sky Aces | `/jets` | flight stick | Duel win, takedowns, battle-royale place |
| Bomber Missions | `/bomber` | yoke + bomb bay | mission stars, targets hit |

**The hub** is `src/client/hub.ts`. A bottom strip of game cards (`CARDS`) has a live 3D preview of the selected game behind it. Picking a card navigates to that game.

**Guardrails** (from `CLAUDE.md`; keep them):
- Results are decided on the server, never trusted from the client.
- No simulated multiplayer in place of real connections.
- Synthetic phone sensors only in tests.
- Don't claim real phones were tested if they weren't.
- Original names and art only.
- Kid-friendly content.
- No runtime dependencies.

**Git:** commit your work on a branch. Don't push to `main` unless told to.

## The task: add **Daily Sportle** (the new default) and keep **Sportle Unlimited**

Today, Sportle is unlimited free play of every game. Add a once-a-day challenge, and make it the **front door**:

1. **Daily Sportle (default):**
   - Opening play.sportle.online lands on today's challenge.
   - **Everyone in the world gets the same challenge on the same day**, like a daily puzzle.
   - It is one short, straightforward task in one randomly chosen game, for example:
     - "Beat the Club-level bot in Pickleball to 5 points."
     - "Finish the 'Lighthouse' hole in 4 strokes or fewer."
     - "Win a 1v1 Duel in Sky Aces."
2. **Sportle Unlimited:** the current hub, unchanged. Every game, any mode, as much as you like. It's one tap away from the daily screen, and the hub can still be opened directly at `/unlimited`. Existing deep links like `/kart` and `/golf` keep working exactly as now.

### Picking today's challenge

- Make a **challenge pool** in `src/shared/daily.ts`. It is a typed list of challenge templates spread across all ten games: at least **3 per game, about 40 in all**.
- Each template has:
  - `id` and `game`;
  - a short, plain **title** (≤ 60 characters) and a one-line **how**;
  - the **fixed setup** it forces: map, course, hole, bot level, mode, seed, number of pitches or hands;
  - a **goal check** written as a pure function of the game's server-side result, for example `({ strokes }) => strokes <= 4`;
  - a **difficulty** tag: easy, medium or hard.
- **Example templates** (adjust them to what each game's server really reports):
  - **Pickleball:** beat the Rookie bot to 5; win a rally of 8+ shots; win a game without faulting a serve.
  - **Bowling:** score 100+ in a 5-frame game; roll 2 strikes in one game; pick up a spare.
  - **Kart:** finish top 3 on a named track; set a lap under X s; win without using an item.
  - **Boxing:** KO the Rookie bot; win by decision; land 30 punches in a round.
  - **Golf:** par or better on a named hole; land the tee shot within 10 m on a par 3; sink a 5 m putt on the putting green.
  - **Derby:** hit 4 HRs from 10 pitches; hit one 130 m+ HR; hit a target.
  - **Poker:** finish 20 hands vs 3 bots with more chips than you started with; win a showdown with a flush or better.
  - **Sky Glide:** finish a named course under X s; get a 10-ring streak.
  - **Sky Aces:** win a 1v1 Duel vs a Veteran bot; get 3 takedowns in Team Dogfight; finish top 5 in Battle Royale.
  - **Bomber:** 2+ stars on the *First Flight* mission; destroy every target in a given mission.
- **Daily selection is deterministic:**
  - `dailyFor(dateKey)` hashes the date key (`YYYY-MM-DD`) with a fixed salt to pick a template and any parameters.
  - Avoid repeating the same **game** two days in a row, and the same **template** within 30 days.
  - **The day rolls over at local midnight in the player's time zone.** The client sends its local date key. The server accepts only today ±1 day around UTC, so nobody can fetch far-future dailies.
  - Number each daily like a daily puzzle ("Sportle #1" = the launch date).
- **Fair setup:** the daily forces the same map, course, bot level and **seed** for everyone, so the challenge is the same for every player.
- **Content check:** templates only use modes that work with a single player. Tasks need one player plus bots: never "beat a friend".

### Playing the daily

- **Landing page `/` for Daily Sportle.** Keep the existing hub style and the 3D preview of today's game behind it. It shows:
  - **"Daily Sportle #N"**, today's game, the task in big text and a one-line how;
  - a big **PLAY TODAY'S SPORTLE** button;
  - a smaller **Sportle Unlimited →** link;
  - the streak, a countdown to the next daily, and a short "how your phone works" hint for that game.
- **PLAY** opens the game page in a **daily mode**: `/<game>?daily=YYYY-MM-DD`.
  - The game reads the daily setup and locks the lobby to it: you can't change the map, bot level or mode.
  - It shows a small persistent banner: "Daily: Finish Lighthouse in ≤ 4".
  - Phones pair by QR exactly as normal.
- **Checking the goal.** When the game's round ends, the **server** checks the goal against its own authoritative result. Add a small hook in each game's server module that hands the end-of-round result to `src/server/daily.ts`.
  - The client never says "I won".
  - Record the play on the server under a daily attempt id tied to that room.
- **Attempts:**
  - Unlimited tries. The **first success** counts for the streak.
  - Record **tries until success** and the best result, for example "Solved in 3 tries · best 3 strokes".
  - A "Give up" button shows the result as failed for the day.
- **Result screen:** success or fail, tries, best result, streak, and a **Share** button.
  - Share copies a spoiler-free text, for example:
    `Sportle #42 ⛳ Golf — ✅ in 3 tries · 🔥 streak 5 · play.sportle.online`
  - Use the Web Share API on phones and fall back to the clipboard.
  - After the daily, offer **"Keep playing in Sportle Unlimited"**.

### Saving progress

- **Signed out:** store the streak, best streak, played/solved counts and history in `localStorage`. This saves on the TV or laptop that shows the game.
- **Signed in:**
  - Store the same data on the server with the account, in the existing data store used by `accounts.ts`.
  - On sign-in, merge it with the local history by taking the better of each day.
- **Streak:** consecutive local days with a solve. Missing a day resets it.
- **Stats panel:** played, solved %, current and best streak, and a per-game solve count. A small bar chart of "solved in N tries" is optional.

### Hub and navigation

- **`/` becomes Daily Sportle.**
  - The current hub moves to `/unlimited`, with the same bottom card strip and previews and no change in behaviour.
  - `?unlimited` or a saved preference can make Unlimited the landing page for people who want it.
- **Header:** add a small toggle in the header of every game page: **Daily | Unlimited**.
- **Pickleball:** it lives on `/` today. Move or alias its entry carefully so Pickleball, its phone page, room codes and ranked play keep working. The Pickleball QR and phone flow is the project's most important path: don't break it.
- **Online play:** keep Ranked and the online rooms working as they do now.

### Server API

Add these under `src/server/index.ts`, next to the existing `/api/...` routes:

- `GET /api/daily?date=YYYY-MM-DD` returns the challenge number, game, title, how and setup. It never returns secrets.
- `POST /api/daily/result` is server-internal: the result is recorded from the game's own end-of-round hook, not from the client.
- `GET /api/daily/me` returns the signed-in player's stats and history.
- Rate-limit and validate like the existing auth routes, including the Origin check on POST requests.

## Tests

- **Unit tests** (`tests/daily.test.ts`):
  - **Selection:**
    - `dailyFor` is deterministic for a date;
    - there's no same-game repeat on consecutive days, and no template repeat within 30 days, checked over a simulated 2 years;
    - every template's setup is valid for its game: the map, course or hole exists, and the bot level and mode exist.
  - **Goal checks:** each template's check passes and fails on hand-made results.
  - **Streaks:** streak math, with day boundaries in two time zones and a missed day.
  - **Account merge:** local and account histories merge correctly.
  - **Date guard:** the server rejects a date key that's too far from today.
  - **Server-side truth:** a daily result is only recorded from a server round, and a forged client POST is rejected.
- **Browser smoke test `scripts/daily-smoke.mjs`,** added to `npm run test:browser`.
  - Use `scripts/patient.mjs` (CI has no GPU and is slow), timer polling and server state, not per-frame waits.
  - It checks that:
    - `/` shows today's Daily with a PLAY button;
    - PLAY opens the game in locked daily mode;
    - a synthetic phone, or the keyboard fallback, completes an **easy** template, for example a Bowling or Derby one;
    - the result screen shows success;
    - the streak is 1;
    - Share text is produced;
    - **Sportle Unlimited** still opens the normal hub, and a game opens from it.
- **Keep every existing check green:** `npm run check` and `npm run test:browser` must pass, including all ten game smoke tests.

## Docs

- **`README.md`:** explain Daily Sportle vs Sportle Unlimited.
- **`CLAUDE.md`:** add the new files to the file map.
- **`docs/STATUS.md`:** what was built and how it was tested. Be honest that phones were synthetic in tests.
- **Screenshot:** save a screenshot of the Daily landing page and a result screen to `docs/screenshots/daily/`.

## Done looks like

I open play.sportle.online and see **Daily Sportle #12 — Golf: "Par or better on Lighthouse"** with the golf course behind it. I tap PLAY, scan the QR and swing my phone. On my third try I make par, and I get "✅ Solved in 3 tries · 🔥 streak 4". I tap Share and send it to my brother. He gets the same challenge on his TV. Then I tap **Sportle Unlimited** and play Kart and Sky Aces as much as I want, exactly like before.

# Prompt: build Sportle Poker

Paste everything below the line into a new Claude Code session opened on this repo.

---

Build **Sportle Poker**, the seventh game in Sportle, inside this repo (jsetza/Sportle). Read `CLAUDE.md`, `README.md` and `docs/STATUS.md` first. Pickleball, Bowling, Kart, Boxing, Golf and Home Run Derby must keep working exactly as they do now.

## Goal

No-limit Texas Hold'em for friends and family. The TV shows the table: seats, chip stacks, community cards, the pot and whose turn it is. Each player's phone is their private hand. You scan the QR, peek at your two hole cards on the phone, and act from the phone: **Fold, Check, Call, Bet/Raise, All-in**. Play against bots, people in the same room, or people online. It should look and feel like the same product as the other Sportle games: same renderer, capsule characters seated around the table, menus, pairing and music.

**Play chips only.** No real money, no buying chips, no cash prizes, no gambling prompts or ads. Chips reset per game, and the only thing kept is fun stats, like hands won or biggest pot. Say this plainly on the menu ("Play chips · just for fun").

## Reuse, don't rebuild

- **Game plug-in:** Golf and Derby (`src/*/golf*.ts`, `src/*/derby*.ts`) are the most recent examples: TV + phone pages (`/poker` and `/poker/phone`), a scene subclass on the shared renderer, a server module on the authoritative loop wired into `rooms.ts`/`index.ts`, `mountSound`, `import { getAccount } from "./account.ts"` for Sign in, and a start-screen card in `src/client/hub.ts` (`CARDS`) with original art and a table preview.
- **Connection:** room QR pairing (`rooms.ts`, `qr.ts`) and `net.ts` authenticated HTTP input + SSE, with reconnect, drop → sit out → rejoin, and reload → one-tap rejoin. Inputs carry timestamps and sequence numbers, and each action id is applied once.
- **Accounts:** signed-in players get their name filled in. Optional, light stats per account, such as hands played and won. No chip balances carried between games.

## Hidden information (the most important technical rule)

Every other Sportle game sends the same snapshot to every client. **Poker must not.**

- **The server is the only place that knows the deck and all hole cards.** Shuffle with `crypto.randomInt` (Fisher–Yates), never `Math.random`.
- **Build each client's snapshot per session:**
  - the TV gets public state only: no hole cards until showdown;
  - each phone gets public state plus **only its own** two cards.
  - The SSE stream and `/api/state` must use these per-viewer views.
  - Folded or mucked hands are never revealed.
  - At showdown, only the hands that must be shown are revealed, by the standard rules.
- **Tests must prove it:** a phone's or TV's snapshot never contains another player's cards, at any phase, including after reconnects and for spectators.
- **No hidden data in the open:** no hole cards in logs, error messages or URLs.

## The phone (your hand and your buttons)

- **Join:** scan the QR, enter a name and pick an outfit, as in the other games.
- **Your cards:** shown big, hidden by default. **Press and hold to peek**, or tilt the phone up toward you to peek (motion via `src/shared/motion.ts`), so people nearby can't see. A small "cards are hidden" indicator.
- **Actions, only when it's your turn** (the phone buzzes on Android or flashes on iPhone): **Fold**, **Check / Call $X**, **Bet / Raise** (a slider with quick buttons: min, ½ pot, pot, all-in, plus +/-), and **All-in**.
  - Invalid actions are disabled with a reason, e.g. "can't check, bet is $40".
  - Raising asks for one confirm tap. The server validates everything.
- **Fun motion gestures**, optional and settable in the phone menu:
  - tap the phone face-down on the table twice → check;
  - flick it away from you → fold, with a confirm;
  - push it forward → all-in, with a confirm.

  Buttons always work. Gestures must never trigger by accident from normal handling. Test with synthetic sensors only.
- **Always visible:** your stack, the amount to call, the pot, the current bet, the time left to act, and a short history of the hand.
- **Pre-actions:** "Check/Fold" and "Call any" toggles while waiting.
- **Sitting out and seats:** "Sit out next hand" and "Leave seat".

## The TV (the table)

- **The table:** an original stylish table, e.g. a neon lounge or a cozy game night, with the capsule characters in seats, name tags, stacks and dealer, small and big blind markers.
- **On the table:** community cards dealt with animation; the pot (with side pots split out when needed); bets as chip stacks in front of players.
- **Turns:** a glowing turn timer on the active seat.
- **Callouts:** FOLD / CHECK / CALL / RAISE TO $X / ALL IN! appear on the seat as players act.
- **Showdown:** flip the shown cards, highlight the winning 5 cards, and show a "Full House, Kings over 7s" label. Chips slide to the winner.
- **Game end:** a final standings screen. Play again keeps the same phones seated.
- **Spectators:** a TV can join an online table as a spectator view, public state only.

## Rules and game modes

- **Rules:** No-limit Texas Hold'em done correctly.
  - Blinds and a dealer button that moves.
  - Heads-up blind rules.
  - Min-raise rules.
  - All-ins with **side pots**.
  - Split pots, and odd chips going to the first seat left of the button.
  - Showdown order.
  - Correct hand ranking: wheel straight A-2-3-4-5, kickers, flush vs flush.
- **Optional blind increases** every N hands for a tournament feel.
- **Turn timer:** for example 30 s, settable. On timeout the player checks if possible, otherwise folds, then is marked "sitting out" until they act again.
- **Seats:** 2–8 per table. Bots fill empty seats if the host wants.
- **Modes:**
  - **Local table:** one TV, everyone's phone scans the same QR, plus optional bots.
  - **Bots only:** you against 1–7 bots, with Rookie / Club / Pro levels and different styles (tight, loose, aggressive, calling station). Bots use simple, believable logic: hand strength, pot odds, position and some randomness. They never peek at hidden cards: bots only see their own hand and public state. Their actions take a short, human-like time.
  - **Online:** a host creates a table, and other households join with a room code or link, each on their own phone. A remote player can play phone-only, so the phone page needs a compact table view: community cards, pot, seats and stacks. Optionally a second household TV joins as a spectator display. Reuse the existing online/room infrastructure; no matchmaking or ranked needed. Reconnect keeps your seat and stack.
- **Ending:** the game ends when one player has all the chips, or the host ends it, showing standings by stack.

## Guardrails

- Server-authoritative rules, deck and chips. Timestamp/sequence validation, and each action id applied once. No runtime dependencies. Native DOM/WebGL. Strict TypeScript.
- No simulated multiplayer in place of real connections. Synthetic sensors only in tests. Don't present untested phone behavior as tested.
- **Play chips only.** No real money, payments, chip purchases, prizes or gambling ads. An original look: no real casino or brand names or logos.

## Tests and checks

- **Unit tests** (`tests/poker*.test.ts`):
  - hand evaluator, against a known set of hands including edge cases;
  - side pots with 3–4 all-ins at different stacks;
  - split pots and odd chips;
  - blinds and button movement, including heads-up;
  - min-raise and illegal actions rejected;
  - turn timer timeouts;
  - **per-viewer snapshots never leak hole cards** (TV, other phones, spectators, after reconnect);
  - deck uses `crypto` and has 52 unique cards;
  - bots only act on legal moves and never see hidden cards;
  - drop and rejoin keeps seat and stack;
  - each action id is applied once.
- **Browser smoke test `scripts/poker-smoke.mjs`**, added to `npm run test:browser`. Use `scripts/patient.mjs`, timer polling and **server state** (GitHub CI has no GPU and is slow), with seeded or forced decks in tests.
  - The TV opens Poker from the hub.
  - Two synthetic phones and a bot sit down.
  - Each phone sees only its own cards (check the DOM and the network snapshots).
  - Fold, call and raise work from the phones.
  - A hand reaches showdown and the pot goes to the right player.
  - Play again keeps the seats.
- **Screenshots** of the table, a showdown, the phone hand (hidden and peeked), and the remote phone-only view go in `docs/screenshots/poker/`.
- **All checks green:** `npm run check` and `npm run test:browser` must pass for all games, and GitHub CI must stay green.
- **Docs:** update `README.md`, `CLAUDE.md` (file list), `docs/STATUS.md` (honest about what was tested only with synthetic phones), `docs/DEVICE_TESTS.md` (poker phone checks) and `SECURITY.md` (how hidden cards are protected).

## Done looks like

From the Sportle start screen I scroll to Poker, start a table, add two bots, and scan the QR with my phone. A friend scans too, and a cousin joins from another house with the room code. My phone shows my two cards when I hold to peek. When it's my turn it buzzes, and I tap Raise, slide to pot, and confirm. The TV shows my chips sliding in, the flop, turn and river, and at showdown the winning hand lights up and the pot slides over. Nobody's phone or TV ever saw anyone else's cards.

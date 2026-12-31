# Security

Playing Sportle never needs an account. Rooms, players and nicknames live only in the server's
memory and disappear when a room closes or the server restarts.

**Optional accounts** (`src/server/accounts.ts`) keep a player's name and ranked rating:

- Stored in `DATA_DIR/accounts.json` (outside the repository, file mode 600): email, name, an
  optional Google user id, and a ranked key. Nothing else.
- Passwords are never stored: only a scrypt hash with a per-user salt. Logins for unknown emails
  take the same time and get the same message as a wrong password.
- Sign-in sessions are random tokens in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` when the
  site is served over HTTPS). The server stores only a SHA-256 of each token. Sessions last 30
  days and end on Log out.
- Account changes are accepted only from the site's own pages (the `Origin` header must be
  present and match). Sign-up and log-in attempts are limited to 10 per minute per address.
- "Continue with Google" is the standard OAuth 2.0 authorization code flow with PKCE, done on
  the server, with a one-time state bound to the browser by a short-lived cookie. The ID token
  comes straight from Google's token endpoint and is checked for issuer, audience, expiry and a
  verified email. When Google verifies an email that already has a password account (sign-up
  does not verify email), that password and its sessions are removed, so an earlier sign-up by
  someone else can't keep access.
- Enabled only when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set in the server's
  environment (a local `.env`, ignored by git, or the host's dashboard), never in a commit.

Other protections:

- Room, host and controller credentials are random tokens created at runtime; none are in this repository.
- The server validates every phone input (timestamps, sequence numbers, ranges), rate-limits
  joins and requests, and only serves files from its own client folder.

**Sportle Poker hidden cards** (play chips only; no real money, purchases or prizes):

- The deck and every hole card live only in server memory, in a private `WeakMap` beside the
  table, never on the table object that is turned into snapshots.
- Each viewer gets its own snapshot built by `pokerView(table, seat)`: a phone gets its own two
  cards; the TV, spectator screens and other phones get only a card count until the rules show a
  hand (showdown or an all-in runout). A screen gets hole cards only when its own person took a seat
  there (no phone), and then only that seat's; giving the seat up ends it at once. Mucked hands are never sent. The same rule applies to
  `/api/state`, the event stream, polling and the reconnect/join response.
- Hole cards never appear in logs, error messages or URLs; bots decide from their own seat's view.
- The deck is shuffled with `crypto.randomInt` (Fisher–Yates). Forcing cards and seeds exist only
  for tests and are refused unless the server runs with `POKER_TEST=1`.
- Actions are accepted only from the seat to act, for the current turn, with a fresh timestamp
  and an id higher than the last one; tests check that no viewer ever receives another's cards.

Found a problem? Please open a GitHub issue without exploit details, or contact the repository
owner through GitHub, and allow time for a fix before sharing details publicly.

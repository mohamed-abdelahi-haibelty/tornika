# Architecture

## Stack

- Next.js 16 static export with React 19 and TypeScript, served by the Worker's static
  assets with a single-page fallback
- Tailwind CSS v4, shadcn/ui, the Web Animations API and CSS keyframes for table motion, Web Audio, Zustand,
  `use-intl` (ar, fr, en)
- Cloudflare Workers (free plan): one Worker serves the app, `/api/*` and WebSocket
  upgrades
- Durable Objects with WebSocket Hibernation and SQLite storage: `TableDO` (one per
  table, the authoritative game server), `LobbyDO` (quick-play queues), `UserHubDO`
  (presence and live notices per account), `CapacityDO` (daily free-budget counters)
- D1 with Drizzle ORM and committed migrations
- Better Auth: anonymous guests, Google, passkeys (no password sign-in: scrypt does not fit
  the free plan's 10 ms CPU, see [decisions](decisions.md))
- Cloudflare Realtime SFU for voice, behind a `VoiceTransport` interface
- Sentry Developer in the EU for error monitoring and masked browser replays
- Serwist service worker; Web Push with VAPID sent directly from the Worker
- Vitest, fast-check, `@cloudflare/vitest-plugin`, Testing Library, Playwright, Lighthouse CI, axe

## Installed versions

| Tool             | Version                                                                 |
| ---------------- | ----------------------------------------------------------------------- |
| Node.js          | 24 (24.18.0 used to build)                                              |
| pnpm             | 10.34.9                                                                 |
| TypeScript       | 6.0.3                                                                   |
| Next.js          | 16.4.6                                                                  |
| React, React DOM | 19.3.1                                                                  |
| Sentry SDKs      | React, Replay and Cloudflare 11.20.0, CLI 3.8.2                         |
| Wrangler         | 4.168.0 (workerd 1.20261123.1), compatibility date 2026-11-23           |
| ESLint           | 9.39.5, with typescript-eslint 8.74.0 and eslint-config-next 16.4.6     |
| Prettier         | 3.10.1                                                                  |
| Vitest           | 5.1.2, with `@cloudflare/vitest-plugin` 1.9.2 and fast-check 4.11.0     |
| Playwright       | 1.65.1, with `@axe-core/playwright` 4.14.1                              |
| Lighthouse CI    | `@lhci/cli` 0.16.1                                                      |
| Tailwind CSS     | 4.3.5 (`@tailwindcss/postcss`), `tw-animate-css` 1.4.0                  |
| shadcn/ui        | CLI 4.23.1 (style `radix-nova`), `radix-ui` 1.8.1, `cn` 0.5.2           |
| UI libraries     | `lucide-react` 1.81.0, `sonner` 2.0.8, `class-variance-authority` 0.7.1 |
| Friend QR        | `lean-qr` 2.7.4 for generation and `jsqr` 1.4.0 for scanning            |
| App runtime      | `use-intl` 4.15.1, `zustand` 5.1.0, `zod` 4.6.7                         |

## Built so far

- **Workspace**: a pnpm workspace with `apps/web`, `apps/server`, `packages/engine` and
  `packages/protocol`; strict TypeScript through `tsconfig.base.json` and project
  references.
- **Web app** (`apps/web`): Next.js with `output: "export"`; entry routes `/` and
  `/r/[code]` both render the app entry. `/r/[code]` is exported once with the
  placeholder parameter `_`; real invite codes reach the app through the Worker's
  fallback.
- **App shell** (`apps/web/src/screens`): the HTML carries an inline splash (cards,
  wordmark and tagline on the table background, styled by inline critical CSS); the
  client app marks `<html data-ready>` once its first screen is rendered, which fades the
  splash out. Screens live in an in-memory stack (a Zustand store: `push`, `pop`,
  `replace`, `reset`, bottom sheets) and never change the URL; on Android each open sheet
  adds one same-URL history entry so the back gesture closes it. The first launch shows
  the language picker. A signed-in session goes to Home once the language is confirmed.
  Other players see Sign in or Continue as a guest (the guest picks a character).
  Every screen sits in an error boundary that shows the friendly error screen with a
  reference ID and posts
  the reference to telemetry. On large screens the phone layout is centred in a frame.
- **App installation and offline Home**. The build bundles a Serwist service worker
  and precaches the public shell, hashed chunks, fonts and card art from the static
  export. Offline navigation falls back to a marked copy of Home. API requests,
  upgraded connections and other private traffic bypass it. A waiting worker checks
  the open app tabs before it activates. The requesting tab reloads on approval.
- **Notifications and matchmaking**. UserHubDO delivers live notices over its account
  socket. If the socket is absent, it uses Web Push for invitations, friend requests
  and received coins. The Worker sends an encrypted message with VAPID to the browser
  provider. A LobbyDO for each mode and stake uses the account socket for commands and
  results. It saves the allocation and reserves seats for authenticated users. TableDO
  deals once the reserved players connect and locks stakes through the ledger. Its alarm
  plays a timed-out turn through the normal action path. Practice bypasses match-record
  and coin writes. Quick pairs are counted in the D1 batch that records the match start.
- **Languages** (`apps/web/src/i18n`, `src/lib/i18n.ts`): `use-intl` with one ICU
  catalogue per language, each loaded as its own chunk. The choice is kept in
  `localStorage` (`app.locale`); an inline `<head>` script applies it to `<html lang
dir>` before the first paint. Numbers use Western digits in every language (`nu-latn`).
- **Errors** (`apps/web/src/lib/errors.ts`): every protocol error code maps to a
  catalogue key and a presentation (field, toast, banner, sheet or silent); the
  presenter shows toasts (Sonner), the Home banner, or the error sheet.
- **Worker** (`apps/server`, Worker name `tornika`): serves `apps/web/out` through the
  `ASSETS` binding with `not_found_handling: "single-page-application"`, so any unknown
  path (such as `/r/ABC123`) returns the app shell. Only `/api/*` runs the Worker code
  first (`run_worker_first`, with `/dev/*`); `GET /api/health` answers `{ "ok": true }`
  and other `/api/*` paths answer 404 with `{ "ok": false, "code": "NOT_FOUND" }`.
  `/dev/*` (the component gallery) answers 404 unless the `E2E` var is `1`. Every API
  reply carries a reference ID (`X-Request-Id`); an unexpected error becomes
  `500 { ok: false, code: "INTERNAL", ref }` and one error log line. `POST
/api/telemetry` accepts a strict summary (launch time, or a caught error's reference)
  and writes one log line; the JSON API guard (`lib/http.ts`) checks `Origin` (same
  origin, plus `ALLOWED_ORIGINS`), `Content-Type: application/json`, a 4 KB body limit
  and the Zod schema.
- **Security headers**: one definition (`apps/server/src/lib/security-headers.ts`). The
  Worker adds them to its own replies; after `next build`, `scripts/csp-headers.ts`
  hashes every inline script of the export and writes `apps/web/out/_headers`, which
  Cloudflare applies to every static response. Pages get a CSP whose `script-src` is
  `'self'` plus those SHA-256 hashes (no `'unsafe-inline'`).
- **Design system** (`apps/web`): Tailwind CSS v4 whose theme is exactly the design
  tokens, self-hosted fonts, shadcn/ui components in `src/components/ui/`, shared pieces
  in `src/components/`, table pieces in `src/features/table/components/` (always inside
  the left-to-right `TableContainer`). See [Design system](design-system.md).
- **Database**: D1 bound as `DB` — `tornika` in production (default environment),
  `tornika-staging` in `env.staging`, and Miniflare's local D1 for development and tests.
  Drizzle schema in `apps/server/src/lib/db/schema.ts` (only `_meta` so far), client
  from `getDb(env)`, SQL migrations generated by drizzle-kit into
  `apps/server/migrations/`. All-or-nothing writes go through `runGuardedBatch` (one D1
  batch; a guarded statement that changes no row rolls everything back). See
  [Development](development.md#database).
- **Shared values**: `packages/protocol/src/config.ts` holds the product name, the
  feature flags (`iosHaptics`, `spectatorAudio`, `quickPlay`, `push`, `shop`, all off
  until their features exist), size limits, stake tiers and private-stake rules, coin
  amounts, progression, shop prices, timers, rate limits, name rules and the table-code
  alphabet; `apps/web/src/lib/config.ts` and `apps/server/src/lib/config.ts` re-export
  them as `flags` and add app-only flags. `packages/protocol` also holds the error codes,
  reference IDs and the telemetry schema.

- **Voice lab (staging only)**: the staging Worker's entry (`apps/server/src/staging.ts`,
  `env.staging.main`) is the production Worker plus `GET /api/lab/rooms/<CODE>/ws`, which
  upgrades to `LabRoomDO` (`src/lab/`, SQLite-backed Durable Object bound as `LAB_ROOM`
  in `env.staging` only). The room uses WebSocket Hibernation (per-socket state in the
  socket attachment), echoes and broadcasts, keeps the last 20 messages in its storage and
  sends a snapshot of at most 2 KB on every join or reconnect. It brokers Realtime SFU
  calls with the `SFU_APP_ID`/`SFU_APP_SECRET` secrets: one publishing and one receiving
  session per socket, `tracks/new` local for players and remote for everyone, listeners
  refused before any SFU call, and one SDP exchange per session at a time (`SFU_BUSY`
  otherwise). The `/lab` page (`apps/web/src/lab/`) is exported only when the web build
  runs with `TORNIKA_LAB=1`, which adds the `lab.tsx` page extension for
  `app/lab/page.lab.tsx`; it measures RTT, jitter, loss, concealment, ICE state and the
  time to recover after the page was hidden, with DTX and 24/32 kbps Opus toggles. The
  production Worker is bundled from `src/index.ts` and its web build has no lab; an e2e
  spec checks both. Message schemas: `@tornika/protocol/lab`.
- **Game engine core** (`packages/engine/src`): pure TypeScript with no imports outside
  itself; a lint rule forbids `Math.random`, `Date`, timers, `fetch` and package imports
  in engine source. A card is an integer 0–51 (`suit × 13 + rank`; suits Carreau,
  Trèfle, Pique, Cœur; ranks As … Roi) with the French names table (`cards.ts`).
  Randomness is an injected `Rng`: `createCryptoRng()` (`crypto.getRandomValues` with
  rejection sampling, no modulo bias) in production and `createSeededRng(seed)` in
  tests; `shuffle` is Fisher–Yates (`rng.ts`). Seats S0–S3 pass to the right; teams are
  the seat's parity (S0+S2, S1+S3), partners sit opposite (`seats.ts`). `GameState` is
  plain JSON (arrays, no `Set`), with the requirement kept apart from the top card and
  each pile's top at the end of its array (`state.ts`). `newMatch` shuffles and deals
  5 cards each from the dealer's right, flips the opening card and applies its effect
  (7/9 sleep, an Ace attacks and counts as played, a Valet nothing); `dealFromDeck` does
  the same from a given deck; `rematch` moves the dealer one seat right and keeps the
  table's `version` growing (`setup.ts`). `project(state, viewer)` gives a seat its own
  hand, everyone's card counts and the public table, and never another hand, the
  draw-pile order or the played-Ace flags; a spectator gets no hand. `projectEvent`
  shows drawn faces only to the drawer (`project.ts`, `events.ts`).
- **Game engine rules** (`packages/engine/src`): `apply(state, action, rng)` returns
  `{ state, events }` or `{ error }` and never changes its input; each accepted action
  raises `version` by one (`apply.ts`). Actions are `PlayCard { card, declareSuit? }`,
  `Draw`, `Pass` and `CallLastCard`, each with its seat (`actions.ts`); a refusal is
  `NOT_YOUR_TURN` (wrong seat, not in play, match over) or `INVALID_ACTION` (a second
  draw, a pass before drawing, a card not held, a Valet without a suit, a Last card call
  without exactly one card). A misplay is never refused: the card lies on top with no
  effect, the requirement stays, the player draws 1, or 4 under an attack. The rules
  live in `rules/r<N>-<topic>.ts` by rule group: turn and draws (R2), legality (R3),
  Valet (R4), Ace attacks (R5), suit change (R6), sleep (R7, R8), recycling (R9), Last
  card (R10), winning and the empty-hand turn (R11), misplays (R14). `partnerMayWin` in
  the state marks the one partner turn in 2v2 that can win after a sleep last card.
  `legalMoves(state, seat)` lists accepted non-misplay actions, for the bot and tests.
- **Bot** (`bot.ts`, `simulate.ts`): `chooseBotAction({ projection, memory }, rng)`
  decides from its seat's projection and its memory of the Aces it saw played
  (`createBotMemory`, `rememberEvents`), never the full state (Invariant 18). It calls
  Last card on one card, counters with a live Ace or takes the penalty, prefers plain
  legal cards, declares its longest suit, else draws, then passes; it never misplays.
  `simulateMatch(mode, seed)` plays a seeded match with bots in every seat. The table
  must keep each seat's memory from the deal, so a bot that takes over mid-match knows
  which Aces are spent.
- **Protocol** (`packages/protocol/src`): strict Zod schemas (unknown fields refused) for
  the table socket in both directions (`table.ts`: `hello`, `sit`, `stand`, `ready`,
  `start`, `action`, `rematch`, `leave`, `chat.*`, `voice.*`, `telemetry`; `welcome`,
  `snapshot`, `events`, `ack`, `error`, `lobby`, `chat.*`, `voice.*`), the UserHub socket
  (`hub.ts`) and the API replies (`api.ts`). A client action has no seat: the table
  binds the socket's seat. `PROTOCOL_VERSION` (`version.ts`) refuses another major.
  `encode` and `decode` (`codec.ts`) refuse a message over 4 KB of UTF-8, or 16 KB for
  `voice.offer` and `voice.answer`, which carry SDP. The protocol depends on the engine
  (types and the projection shape); the engine depends on nothing.
- **Quality gate**: `scripts/gate.ts` runs four levels locally (`pnpm test:related`,
  `pnpm check`, `pnpm verify`, `pnpm verify:full`) with Vitest projects for unit,
  component and Workers-runtime integration tests, Playwright e2e against the built app,
  Lighthouse CI and axe. See [Development](development.md#quality-gate).

- **Tables** (`apps/server/src/durable/table-do.ts`, `table-storage.ts`): one `TableDO`
  per code (`idFromName(code)`), WebSocket Hibernation, SQLite tables `meta`, `seats`,
  `snapshot` and `actions` created with the table and deleted with it. `POST /api/tables`
  (10 per hour per IP, `CapacityDO.canOpenTable()` first) returns `{ code }`;
  `GET /api/tables/<CODE>/ws` checks the Origin, then 30 joins per IP per 10 minutes
  (`RateLimitDO`, one per key, sliding window). The first message is `hello` with the
  guest identity (`lib/identity.ts`, `resolveUser`; the user ID is a hash of the token)
  and optionally a seat token. A socket is a visitor (lobby only), a player (bound to one
  seat) or a spectator (`watch`, at most 8, never a hand). Seat tokens are 128-bit, stored
  as SHA-256, returned once on `sit`. The host starts with every seat filled and ready,
  closes the table, toggles spectator chat. Every frame passes the 20-per-second limit
  and `decode` (4 KB) before anything else; a violation closes with 1008.
- **Action path**: a known `actionId` gets its stored reply; a stale `baseVersion` gets
  `STALE` and the current view; only the socket's own seat, while taken, may act (a bot
  only for a seat it plays); `apply`; snapshot and action row in one `transactionSync`;
  `ack` to the sender, then `events` and `snapshot` per viewer. Refusals come with the
  current view; the engine's `INVALID_ACTION` is sent as `VALIDATION`.
- **Seats and the alarm**: a seat is `taken`, `away` (socket closed), `bot` (60 s later)
  or `left` (Leave); `features/table/lib/seat-state.ts`. One alarm, set to the earliest
  of: a seat's grace, the next bot move (1.2 s pacing), the playout when no human is left
  (at once after the last Leave, or 30 minutes away), and storage deletion 30 minutes
  after the last socket closed. The bot decides from its seat's projection and the Ace
  memory kept in the snapshot row. Rematch: every present player sends `rematch`, then
  `engine.rematch`. D1 `match` and `match_player` rows are written at the deal and at the
  win (`features/matches/service.ts`, guarded batches, safe to repeat); the playout marks
  the match `abandoned` and leavers `forfeited`. One `match_finished` log line per match.

- **Table client** (`apps/web/src/lib/ws.ts`, `features/table/`): `TableSocket` sends
  `hello` (guest identity, seat token, `lastVersion`), keeps an outbox of actions by
  `actionId` that is flushed only after `welcome` and resent on the next socket until
  answered, reconnects with doubling, jittered backoff (0.5–10 s), stops on close codes
  4000/4004/1008, and can be suspended (offline) and reconnected at once (online, back
  from background after 2 s). Every message is parsed with the protocol schemas. The
  Zustand table store applies server messages through a pure reducer: snapshots replace
  the view wholesale and settle the optimistic card; refusals spring it back. The
  device's guest identity (`lib/guest.ts`) and its held seat (`table.seat`) live in
  `localStorage`, parsed with Zod. When account loading confirms a signed-in session
  on a device without a guest identity, it creates the default local identity before
  publishing the account state.
- **Game screens** (`apps/web/src/screens/`): first launch is language, then sign in or guest (then character);
  Home's Play tab opens the New table and Join sheets (navigator sheets, so Android back
  closes them; `replaceSheet` swaps one for the next without touching history). Every
  visit to a table is one `table` screen whose view follows the table state: guest name,
  sit, lobby, game, results, closed. The game view is the design's 390 × 844 stage, left
  to right, scaled uniformly to fit; seat positions come from `seatPosition` (viewer at
  the bottom, next seat on the right). The hand's gestures, the suit picker (the engine's
  `mustDeclareSuit`/`mayDeclareSuit`) and the turn ring are components in
  `features/table/components/`. The Sit and Create taps call `unlockTableMedia`
  (AudioContext resume, iPhone `audioSession.type`, Wake Lock) synchronously.

- **Motion, sound and haptics** (`features/table/animation-queue.ts`, `animations.ts`,
  `effects.ts`; `screens/table/animation-layer.tsx`; `styles/motion.css`): the session
  applies every server message to the store first, then `followTableUpdate` turns it
  into animation jobs. Each kind has a minimum dwell (`DWELL`: another player's play
  1.55 s, a pass 1.2 s, a K.O. 0.8 s + 0.35 s per card…); jobs run in order behind any
  still running; the waiting jobs are dropped only when three or more wait and the
  backlog is over 3 s, and the newest showcase is then replayed in full; `speed` 0.6 is
  the "Fast" setting; a snapshot whose version differs from the last events batch (a
  resync) cancels everything; a fresh deal after the lobby or a win queues the deal. A
  batch with only a turn change is a pass, and the turn after a sleep is quiet (no banner,
  no sound). Moments run through `features/table/motion/` (`element.animate()` steps at
  the queue's speed, reduced to short fades under reduced motion); captions are in
  `screens/table/table-captions.tsx`, the turn banner and cues in
  `features/table/components/turn-banner.tsx` and `styles/turn-cues.css`, the control
  rules in `features/table/controls.ts`, and the card geometry in
  `features/table/table-geometry.ts`. The deal (`features/table/deal-timeline.ts`: three
  riffles, cards dealt alternately every 130 ms, your hand flipping face up, then the
  opening card, about 4 s, tap to skip)
  runs beside the other jobs: it never delays a move made meanwhile and the backlog drop
  never removes it. While it plays, hand cards and seat backs fade in as their flying
  backs land; they are in the DOM and playable throughout. Elements mount at once with a fixed delay and only `transform`/`opacity`
  animate; the overlay never takes taps. `data-motion` on the table (from
  `lib/use-motion.ts`: setting or `prefers-reduced-motion`) swaps every keyframe for a
  fade, stops moving transitions, and shows captions. Recorded sounds from `public/sfx/`
  are decoded once into `AudioBuffer`s after the unlock and played by cue (`playCue`,
  `effects.ts` maps each job to its cues and haptic) in `lib/audio.ts` through one effects gain (volume × 0.25, mute, `duckEffects` for voice)
  and the context is resumed or rebuilt on `visibilitychange`. `lib/haptics.ts` never
  vibrates for another seat's event; iPhone uses the switch-input tick on own taps only,
  behind `flags.iosHaptics`. Device settings live in `lib/settings.ts` (`app.settings`).
- **How to play** (`features/howto/`, `screens/howto/`, `app/how-to-play/`): the rules
  are data (`content.ts`, three languages, each section with its rule IDs); the in-app
  screens and the static page render the same sections. The page has its own root layout
  per language (`[[...lang]]`, static params `[]`, `fr`, `en`), so its HTML carries the
  right `lang`/`dir`, canonical and hreflang links; the app moved into the `(app)` route
  group. The walkthrough's eight positions are built with the engine's `scenario` (and
  one real `apply`), rendered locally. Steps that wait for a gesture show no Next button
  but "Try it on the table", and `TapHint` draws a tapping finger on the element to touch
  (a legal card, then the lifted card; a suit; Last card), measured from the real
  element. `tornika.howto.v1` marks the first-launch prompt
  as answered. `CREDIT_URL` and `CREDIT_NAME` live in `lib/config.ts`.

- **Accounts** (`apps/server/src/lib/auth.ts`, `lib/auth-plugins.ts`,
  `features/auth/`): Better Auth 1.7.28 at `/api/auth/*` on D1 (Drizzle adapter) with
  Google, passkeys (relying party = the environment's own host), anonymous users for
  guests and usernames as public handles; no password or email routes. A guest gets an
  anonymous user the first time they open a table; linking Google (`/link-social`) or
  adding a passkey turns that same user into an account (hooks clear `isAnonymous`), so
  everything keyed by the user ID stays. Sessions are a 30-day rolling HttpOnly, Secure,
  SameSite=Lax cookie. Limits: sign-in 5 per 15 min per IP, new guests 30 per 10 min per
  IP (Better Auth's limiter, `rate_limit` table), new accounts 3 per 24 h per salted IP
  hash and per device hash (`signup_event`, device ID in the `tornika_device` cookie).
  Every user has a `profile` row (language from the app's `tornika_lang` cookie, else
  `Accept-Language`). Routes: `GET /api/account/me`, `PATCH /api/account/profile`,
  `POST /api/account/username` (+ `/check`), `POST /api/account/sign-out-others`,
  `DELETE /api/account` (match rows keep an anonymous `deleted_<uuid>` placeholder).
  `lib/authz.ts` holds the permission matrix (`decide`, `authorize`). In local test runs
  (`E2E=1`) `POST /api/test/sign-in?as=<name>` signs in as, or upgrades a guest to, that
  username.
- **Table identity**: the Worker resolves the session cookie on the socket upgrade and
  passes the user to the TableDO in `X-Tornika-User` (always overwritten); `hello` only
  says how a guest appears. Protocol 4.1.0 includes voice signaling, voice problem reports and the validated chat envelope. Table
  creation needs a session.
- **Account screens** (`apps/web/src/screens/account`, `features/account`): sign-in sheet
  (Continue with Google, Use a passkey, Create an account), Create account (live username
  check, then a passkey), the Profile tab, Edit profile, Settings rows (Add a passkey,
  Sign out, Sign out other devices, Delete account with a typed confirmation) and the
  privacy page. The Better Auth browser client loads only when a sign-in action needs it.
  An account's saved language becomes the language of every phone it signs in on.

- **Coin ledger** (`apps/server/src/features/economy/`): double entry in D1
  (`coin_account`, `ledger_txn`, `ledger_entry`, `daily_claim`, `reconciliation_run`;
  migration 0004 seeds the `mint` and `burn` accounts). `lib/ledger.ts` builds each
  transaction kind (entries sum to 0) with its idempotency key (`start:<userId>`,
  `bonus:<userId>:<day>`, `rescue:<userId>:<day>`, `stake:<matchId>:<seat>`,
  `payout:<matchId>`, `transfer:<id>`, `purchase:<userId>:<itemId>`, `admin:<uuid>`,
  `close:<accountId>`). `service.ts` `post()` is the only writer of `balance`: one batch
  of the guarded `ledger_txn` insert (an existing key changes 0 rows), the entries, and a
  guarded balance update per entry (`balance + amount >= 0` for user and escrow
  accounts). A failed guard writes nothing; the key then tells a repeat (original result
  returned) from `INSUFFICIENT_COINS`. Guests get no coin account. Escrow accounts are
  `escrow:<matchId>`; `lock`, `settle` (must leave the escrow at exactly 0) and
  `refundEscrow` are idempotent by key. A Cron Trigger at 00:05 UTC runs `reconcile()`
  (each balance against its entries, each transaction sums to 0, no negative user or
  escrow balance, totals agree) and records a `reconciliation_run`; a mismatch logs
  `ledger_reconciliation_mismatch`. Deleting an account burns its balance first; the
  foreign keys then null `coin_account.user_id` and `ledger_txn.actor_user_id`.
- **Grants and wallet**: the starting 10,000 is granted on sign-up, guest upgrade and
  every sign-in (once, by key). `GET /api/wallet`, `GET /api/wallet/history?cursor=`,
  `POST /api/wallet/daily-bonus`, `POST /api/wallet/rescue` (one claim per UTC day by
  key and `daily_claim`; the rescue batch re-checks the balance). Pure rules in
  `lib/grants.ts`.
- **Staked tables**: `POST /api/tables` takes `stake`; sitting needs an account that
  covers it. At the deal the TableDO locks every seat's stake (a `deal` job in its
  `stake_jobs` table lets the alarm refund an interrupted deal); a failed lock refunds
  the others and no match starts. At the win `lib/payout.ts` computes the shares and the
  TableDO stores a `settle` job before settling, so the alarm retries until it is paid
  (once, by key); storage is kept while a job is pending. `match_player.net_coins` and
  `profile.biggest_pot` are recorded. A running staked match cannot be closed by the
  host; a staked rematch needs every seat's player present.
- **Wallet screens** (`apps/web/src/features/wallet`, `screens/wallet`): the Home chip,
  the wallet sheet (bonus, rescue, paged history), the daily greeting, the stake step of
  New table, stake states in the lobby and invite view, the pot, the results coin
  count-up and flying coins, and the staked Leave confirmation.

### Table communication

- TableDO keeps the Realtime SFU credentials server-side, authorizes each publication
  against the current seat and gives spectators receiving sessions only. Publishing and
  receiving use separate WebRTC connections. The broker serializes SFU updates and
  completes a pending receive exchange before changing its subscriptions.
- A completed seated session can survive a brief signaling disconnect. The table holds
  it for 15 seconds and reattaches it only after validating the seat token and a
  voice-specific resume key. Standing and leaving close the publication. Failed media
  sessions can be rebuilt while the game socket stays open: the phone retries by
  itself (at once, then after 1, 3, 10 and 30 seconds) and shows one "voice is
  unavailable" notice per outage. Each failed SFU call, each refusal and each phone's
  own problem report (`voice.problem`: enums and a browser error name only, at most
  once a minute per reason) is logged; the events are listed in the development guide.
- The microphone is requested by every way of taking a seat: Sit, creating a table, and
  a seat that comes back without a tap (a reload or a seat change). In that last case it
  starts by itself when the browser already allows it, and otherwise "Tap to resume
  voice" asks for it.
- Chat uses a table-local SQLite ring of 100 messages, a per-user token bucket and
  batches of four entries for history. The table chooses the channel and keeps
  spectator-only messages separate until the host merges new messages.
- Reports copy up to 20 visible messages from the reported player into D1. The table
  resolves the seat and evidence from its own records. Account blocks are durable.
  Guest blocks are stored on the device. The table alarm deletes transient chat and
  signaling state with the rest of the table.

### Friends, presence and transfers

- The `friendship` pair has one row in D1 with a unique request ID. The API checks
  the addressee before accepting or declining. A block and the removal of the
  friendship commit together. Both directions are checked when requesting, inviting
  or transferring. Account deletion cascades to both sides of a friendship.
- `USER_HUB` binds one hibernating UserHubDO per account in all environments. The Worker
  uses the session cookie to route the socket, and the hub validates that session at
  hello. Socket attachments survive hibernation. Tables update live presence as seats
  are taken, cleared or rematched. D1 stores last seen when the final hub socket closes.
  The app reads the private list again after reconnect and applies live presence events
  locally.
- Friend QR codes expire after five minutes. The Worker signs them with a
  purpose-specific HMAC key derived from `BETTER_AUTH_SECRET`. The browser scans
  camera frames and images locally. Username search uses the normalized username index.
- `GET /api/wallet/transfers` supplies the sender's balance, daily spending and progress.
  `POST /api/wallet/transfers` posts through the same ledger path as stakes and grants.
  Its guarded insert checks the accepted pair, blocks and outgoing total in the
  same batch as the two balance updates. Each UTC day's total comes from the sender's
  negative transfer entries. An idempotency key is bound to its original sender and
  only a newly posted transfer emits a live receipt.

### Progression, leaderboards and shop

- Pure rules live in `features/progression/lib` (XP and level curve, the daily mission
  assignment by user and UTC day, mission progress, achievements, and the per-seat
  match facts collected from engine events), `features/leaderboard/lib` (ISO week,
  ranking) and `features/shop/lib` (catalogue rules). The catalogue itself is shared
  with the phone (`SHOP_ITEMS` in the protocol config).
- At the end of a match the TableDO hands the snapshot's per-seat facts to
  `applyMatchProgress`. For each human seat that won or lost (not practice, at least two
  people, accounts only), one guarded D1 batch writes these together: the
  `match_player.progressed_at` marker, XP, level, match and win counters (guarded on the
  XP read, retried on a race), mission progress, the 500-coin mission rewards through
  the ledger (`ledgerSteps`, key `mission:<user>:<day>:<slot>`), level unlocks into
  `owned_item`, new achievements and the week's `weekly_score`. A repeat for the same
  match changes nothing. The table then sends that player a `progress` message
  (protocol 4.2.0).
- The 7-day streak and 10-friends achievements join the bonus claim and the friend
  accept batches. `GET /api/progress` returns the level, XP, today's missions and badges.
- `GET /api/leaderboards` ranks weekly net coins or all-time wins. Global rows are
  cached at the edge for 60 seconds under a key without user data; the friends scope and
  the caller's own standing are computed per request. `profile.leaderboard_hidden`
  removes a player from every board. The daily job deletes weeks older than eight.
- `POST /api/shop/purchases` posts one ledger transaction per item (key
  `purchase:<user>:<item>`) with the `owned_item` row in the same batch, guarded so an
  owned item is never paid for. `PATCH /api/profile/equipped` accepts owned items only.
  Accounts receive the free defaults at sign-in. The table keeps each seat's equipped
  frame and card back in a `looks` table and sends them in the lobby seat state
  (protocol 4.3.0). Protocol 5.0.0 adds `openPlay` to the table projection; since the
  2026-11-29 rule corrections it marks the free card after a pair (7 on 7, 9 on 9, Ace on
  Ace); stored matches without it load with the play closed. The bot thinks 0.8–1.3 s
  (`lib/bot-pacing.ts`, `TIMERS.botThinkMinMs`/`botThinkMaxMs`).

## Moderation

- The Worker checks the owner allowlist and the time of the current session's
  verified passkey sign-in on every admin route. Static dashboard responses and
  the admin API use `no-store`. Reports expose message evidence only to the owner.
- Three distinct reporters in a rolling 24-hour period produce a 24-hour chat
  mute in the report batch. Report review, manual mutes, bans, lifts, and coin
  corrections each record an audit entry in their action's D1 batch.
- A suspension revokes every session and detaches the account from tables and
  voice. Bots finish any running seats, with normal stake settlement. A signed
  notice cookie allows the device to see the reason and end date after sign-out.
  Expired notice records are pruned daily.
- Corrections use the coin ledger. Positive amounts draw from mint and negative
  amounts go to burn. A request key lets the dashboard retry without repeating
  the movement. Alerts list failed reconciliation runs and quick-play pairs that
  met more than five times in one UTC day.

## Capacity

CapacityDO records sampled Worker, Durable Object, and D1 usage, estimated
Realtime egress and concurrent table leases. Private tables, quick play, and
practice use the same admission check. The guard sheds spectator audio before
refusing new tables. Counters roll over at midnight UTC and running tables can
finish. The local cost report reads Cloudflare's account-wide analytics.

## Security and privacy

Every protection runs on the server. Each threat has a test that proves it:

| Threat                               | Test                                                                                                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Seeing other hands or the draw order | `project.test.ts` (X2 projection properties); `lifecycle.test.ts` "a socket bound to S0 never receives S1's hand…"                                            |
| Forged cards or out-of-turn moves    | `gameplay.test.ts` "…a card the seat does not hold is refused" and "…acting on the other seat's turn gets NOT_YOUR_TURN"                                      |
| Choosing draws                       | `rng.test.ts` (injected source, rejection sampling); `gameplay.test.ts` "is refused without E2E=1" for the seed hook                                          |
| Replayed or duplicated actions       | `gameplay.test.ts` scenarios 5 and 6 (same `baseVersion`, same `actionId`)                                                                                    |
| Seat hijacking                       | `lifecycle.test.ts` "a seat is taken back only with its token, by its own user; tokens are stored hashed"                                                     |
| Account takeover                     | `accounts.test.ts` "has no password sign-up or sign-in", the session cookie attributes and "sign-out-others"                                                  |
| Fake accounts farming coins          | `accounts.test.ts` sign-up limits per IP and per device; `authorize` refuses coin routes to guests; `transfer.test.ts`, `transfers.test.ts`, `grants.test.ts` |
| Coin exploits                        | `ledger.test.ts` idempotency; `escrow.test.ts` settlement and reconciliation; `economy/property.test.ts`                                                      |
| Collusion in quick play              | `pairing.test.ts` (friends never opponents); `collusion.test.ts` pair log; `moderation/admin.test.ts` alerts                                                  |
| Harassment                           | `moderation/admin.test.ts` "mutes only after three distinct reporters…"; `chat.test.ts` blocks and mutes                                                      |
| Impersonation                        | `username.test.ts`; `account-data.test.ts` taken and reserved usernames                                                                                       |
| Guessing table codes                 | `lifecycle.test.ts` "refuses the 31st join from one IP within 10 minutes" and the 30-minute cleanup                                                           |
| Spectator speaking or seeing hands   | `lifecycle.test.ts` spectator tests; `voice.test.ts` receiving-only spectator sessions                                                                        |
| Outsiders listening                  | `voice.test.ts` "…refuses voice requests from visitors"                                                                                                       |
| Chat script injection                | `chat-message.test.tsx` escapes markup; `table.test.ts` length limit; `bucket.test.ts` and `chat.test.ts` rate limit                                          |
| Cross-site WebSocket use             | `lifecycle.test.ts` "refuses a wrong Origin before the upgrade"; `accounts.test.ts` "an upgrade cannot claim a user with its own header"                      |
| Quota burning and floods             | `lifecycle.test.ts` table creation limit, 4.1 KB message and 21st message; `table/capacity.test.ts`                                                           |
| Leaked secrets                       | `secret-scan.test.ts`, and the web build fails if its output holds a secret value, a `NEXT_PUBLIC_` copy of a secret or a private key                         |

- **Headers**: every page and API reply carries the CSP (self, the Realtime SFU and
  TURN hosts, Google sign-in), `Permissions-Policy` (microphone and camera for self
  only), HSTS, `X-Content-Type-Options` and `Referrer-Policy`
  (`security-headers.test.ts`, `app-shell.spec.ts`).
- **No recording**: a source scan fails the tests if `MediaRecorder` or an SFU
  recording call appears (`scripts/lib/no-recording.test.ts`).
- **No raw IP addresses**: sessions do not store the IP address or browser string.
  Sign-up limits use salted hashes.
- **Account deletion**: one D1 batch after the remaining coins are burned. Match
  rows point to a `deleted_<uuid>` placeholder. Foreign keys remove the profile,
  sessions, sign-in methods, friendships, blocks, push subscriptions, owned items,
  missions and reports. The quick-play pair log is cleared too. The ledger keeps
  its rows with the user link set to null and still reconciles
  (`account-data.test.ts`).
- **Retention** (daily Cron Trigger, `retention.test.ts`): sign-up records after
  30 days, rate-limit rows after a day, reviewed reports and their chat evidence
  90 days after review, and up to 50 guests a day who have had no session, presence
  or profile change for 90 days. Quick-play pairs (30 days), weekly scores and
  expired suspension notices are pruned by their own jobs.

## Monitoring

Workers Logs and `/api/telemetry` retain their existing diagnostic paths. Sentry adds
browser, Worker and Durable Object exceptions with the release SHA, environment and
runtime. The browser includes its current screen, table and seat, connection status,
installed mode, and service-worker version when available. Authorized requests and
bound table sockets supply the account ID. Worker requests initialize the SDK on
failure to stay within the CPU budget. Scheduled work and Durable Objects use the
Cloudflare SDK's handler instrumentation.

The browser emits each distinct fingerprint once per tab session. Durable Objects
emit a repeated fingerprint once per minute and include the skipped count the next
time it is emitted. Voice failures have a stable `voice.event` fingerprint. Unexpected
launch delays, service-worker failures and abnormal socket reconnects are also reported.

The browser starts its error hooks before rendering and loads the SDK on an error or
after the first interaction in a session selected for replay. Selected sessions buffer
replay locally and send it after an error. Replay masks input and text, blocks
forms and media, and excludes HTTP bodies and headers. Error payloads strip credentials,
cookies, request bodies, URLs' query strings and private game fields. Deploys upload
source maps privately and publish assets with the maps removed. [Debugging runbook](debugging.md)

## Planned

- **Tables**: wider device verification.
- **Environments**: local (Miniflare), staging (`tornika-staging.maryass.workers.dev`,
  deployed from the laptop) and production (`tornika.maryass.workers.dev`,
  deployed from `main` by Cloudflare Workers Builds, D1 migrations first, verified by a
  production smoke test with automatic rollback). `GET /api/version` reports the
  deployed commit.

## Invariants

1. At every engine state, all 52 cards are present exactly once across hands, draw pile
   and discard pile.
2. No message to a client contains another seat's hand, the draw-pile order or the
   played-Ace flags; spectator views contain no hand at all.
3. A table applies actions one at a time; each `actionId` is applied at most once; an
   action with a stale `baseVersion` is never applied; `version` strictly increases.
4. Only the socket bound to a seat can act for that seat, and only when the engine says
   that seat may act.
5. Coins move only through balanced ledger transactions (entries sum to 0) written
   atomically with the balance updates; no user or escrow balance is ever negative.
6. Every ledger transaction has a unique idempotency key; repeating a request with the
   same key changes nothing and returns the original result.
7. The sum of all coin-account balances equals the sum of all ledger entries, and each
   account's balance equals the sum of its entries (checked daily).
8. A disconnect never forfeits a stake; only an explicit Leave does.
9. Guests never hold, send, receive or stake coins.
10. A transfer happens only between accepted friends, from an account at least 3 days old
    with at least 10 finished human matches, within 10,000 sent per UTC day.
11. Only seated players can publish audio; the SFU App Secret never leaves the server.
12. Secrets live only in Worker secrets and `.dev.vars`; they are never logged, committed
    or sent to the client.
13. No audio is recorded or stored; chat is kept only while the table lives, except
    messages attached to a report.
14. No paid resource is created; new tables are refused at 80% of any daily free budget.
15. Schema changes happen only through committed migrations, never edited after commit.
16. Every input is parsed by a schema at the boundary, and authorization runs before any
    data access.
17. While a player is seated, the app never changes the URL.
18. A bot decides only from its own seat's projection.
19. Every user-visible string exists in `ar`, `fr` and `en`; the interface mirrors in
    Arabic, but the table layout and the turn direction never mirror.
20. No per-user data is stored in a shared cache; the service worker never caches
    `/api/*`, WebSockets or voice.

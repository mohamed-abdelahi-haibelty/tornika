# Product

Tornika: a real-time card game for phones, played by Mauritanian rules with live voice
and chat, for groups of friends first and then for anyone through quick play. Coins are
play money only: they can never be bought, sold or cashed out.

## Built

The app shell, before any game feature: the app opens on a splash with the logo, asks
for the language on first launch (Arabic first, the whole screen switching as the
player taps a language) and remembers it, then shows Home with its tab bar (Play,
Friends, Leaderboard, Shop, Profile — each still empty). Arabic mirrors the interface.
Moving between tabs never changes the address, invite links (`/r/<CODE>`) open the app,
going offline shows a notice, and a failing screen shows a friendly error with a
reference to quote instead of a blank page. On a computer the phone layout is shown
centred. The visual system exists: the night-table look, the owner's deck and
characters, and every shared component in all three languages (see
[Design system](design-system.md)). For the team only, staging has a voice lab that
measures live voice between phones (delay, loss, recovery after switching apps); players
never see it.

The game's rules exist inside the server's engine, not yet on a screen: every Tornika
rule and worked example (Ace attacks and counters, sleep cards, suit changes, recycling,
the Last card call, every misplay and its penalty, every way to win in 1v1 and 2v2), a
bot that plays any seat without seeing hidden cards, and the message formats between
phone and server. Rulings settled by the owner while building it: a wrong card against
an Ace attack costs 4 cards and ends the attack; a Last card call lapses when the hand
grows past one card; after an empty-hand draw the player must call Last card again; in
2v2 a partner can win only on the turn right after the last sleep card.

Tables run on the server, ready for the table screens: a host creates a private
friendly table (1v1 or 2v2) and gets a 6-character code; players join over the table
socket, pick a seat, mark ready, and the host starts; the match plays to the end with
each action applied once and in order. A player who drops keeps the seat: the bot plays
for them after 60 seconds, and they take it back with their seat token. Leave hands the
seat to the bot for the rest of the match; when no human is left, the bots finish it and
the table closes. Up to eight spectators watch without seeing any hand. When every
present player asks, a rematch deals with the dealer one seat to the right. Each match
and each seat's result are recorded. The host can close the table, and an empty table is
deleted after 30 minutes. Guests are identified by a random token kept in the browser
until accounts exist.

## Planned

- **The game**: the full Tornika rules enforced by the server, in 1v1 and 2v2; every
  misplay allowed and penalized as at a real table.
- **Private tables (screens)**: create a table, share it by link (WhatsApp), code or QR;
  the lobby with seats and ready; the table and results screens; rematch.
- **Interruptions**: a held seat on disconnect, a bot that plays for an absent player
  after 60 seconds, and Leave with confirmation; a disconnect never loses a stake.
- **Spectators**: up to eight per table; they hear the players and see no hand.
- **Voice**: live voice for seated players, mute, speaking indicators, an away state, and
  fast resume after switching apps.
- **Chat**: speech bubbles, history, emoji reactions, stickers, a typing indicator;
  mute, block and report.
- **Silent mode**: mic and game sounds off, chat open, for playing at night.
- **Accounts**: play at once as a guest, or sign in with Google or a passkey (no password: it cannot be hashed safely within the free plan's CPU limit), and pick a username as a public handle;
  upgrade a guest without losing anything; recovery through the linked Google account
  or passkey, no email.
- **Coins**: starting coins, a daily bonus with a streak, rescue coins when broke, staked
  matches with escrow and payouts, a wallet with full history.
- **Friends**: requests by username, QR or from a table; presence; table invites; coin
  transfers with anti-farming limits; push notifications for invites, requests and
  transfers.
- **Quick play**: matched with strangers by stake tier; a practice game against bots
  when nobody is waiting.
- **Progression**: XP and levels, daily missions, achievements, weekly and all-time
  leaderboards, and a shop of avatars, frames, card backs, table themes and stickers.
- **App**: installable on Android and iPhone, an offline shell, updates only between
  matches, sound effects and haptics quieter than voice.
- **Care**: moderation tools for the owner, account deletion, and a privacy page.
- **Languages and access**: Arabic, French and English complete at launch; WCAG 2.2 AA;
  suits by shape and colour, an optional four-colour deck, reduced motion.

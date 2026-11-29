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

Friendly tables are playable on phones. On first launch the player picks a language.
If the iPhone installation inherited a signed-in session, Continue takes them to Home.
Other players can sign in or continue as a guest and pick a character (15, all free). An invite
link on a new phone asks a guest name, with Sign in offered instead. Home's Play tab offers New table (1v1 or 2v2, Friendly; coins
come with accounts), Join with code, a "Back to your table" card while a seat is held,
and Quick play for signed-in players. Creating a table seats the host and opens the
invite panel: the 6-character code, a QR code, and Share (or Copy). A friend who opens the
link types a name once per device, sees who is at the table, and taps Sit at the table;
that same tap unlocks sound and keeps the screen awake. In the lobby players tap seats to
sit or move, mark ready, and the host starts when every seat is ready; a full table
offers Watch. The table follows the design: the other players with card counts and
faces that react (surprised when attacked, annoyed after a misplay), the turn ring, the
piles and the suit to follow ("declared by", or "required" in red after a misplay), and
your hand: tap to lift, tap again or drag up to play, hold to enlarge; a draw from the
pile, Pass only after drawing (or when nothing is left to draw), a pulsing Draw 3 against
an Ace attack (a lifted live Ace shows Play, to counter), four large suit discs after a
Valet or a card of the top card's rank (an 8 on an 8, with "Keep" as the default), and
Last card whenever you hold one card, on anyone's turn. A last card wins at once, so it
never asks for a suit. 7 and 9 are different ranks with the same sleep effect. A 7 on a
7, a 9 on a 9 or an Ace on an Ace is a pair: no suit picker, and the next card is free
("★ Any card allowed" on the badge) for whoever plays next. An opening Ace cannot be
countered: the first player takes 3 at the deal. Cards are big (104 × 152 in a fan of up
to 7, a row up to 12, a scrolling strip beyond) with a large corner index on every face.
Whose turn it is shows everywhere at once: a turning ring and halo on the avatar, a glow
from that seat's edge of the table, a dimmed hand when it is not yours, and a short
banner, which never shows when the turn comes straight back after your own sleep card.
Other players' moves stay on screen long enough to follow: their card grows face up
above the piles for about 1.5 s with a caption naming it, a draw or a "I pass" bubble is
announced, and a misplay is stamped and named ("9 ♣ doesn't go on 4 ♦") before its
penalty card arrives. The draw pile is reshuffled from the played cards the moment its
last card is taken. After a win the winning card stays in view for about two seconds
before the results appear.
No card ever hints whether it is playable. Results slide over the table with Play again
(waits for everyone; the dealer moves right) and Home. Leave asks first. Losing the
network shows "No connection — your seat is held" and pauses actions; the others see the
player as away, the bot plays after 60 seconds, and the player comes straight back to
the live table when the network returns, also on the next launch. Spectators see no hand
and no controls. The address never changes while seated, and the table never mirrors,
also in Arabic.

The table feels alive without slowing play. Every move animates from the server's
events, after the state is already on screen: the shuffle and deal (tap to skip), the
showcase of other players' cards, your own play and draw, passes, the Last card ribbon,
the misplay stamp, Ace attacks and counters with rings and a vignette, the K.O. with its
three cards, sleep with a moon and a combo count, the suit disc, and the win (letters and
confetti) or loss. The queue skips ahead only when three or more moments wait and it is
over three seconds behind, and always shows the newest card played in full. A "Fast"
speed runs everything at 0.6. Recorded sounds (card places and slides with variations,
shuffle, turn chimes, Ace, K.O., sleep, suit, pass, Last card, win and loss) play well
below voice and have their own volume and mute; a valid sleep card makes only the sleep
sound. Android phones vibrate on your own lift and play, when you are attacked
and when you misplay, never for other players' moves; iPhone haptics exist behind a
switch that is off. With reduced motion (the phone's setting, or overridden in the
table's settings sheet) nothing moves: effects fade and a caption says what happened
("Mika sleeps").

New players learn the game without help. After picking a character on first launch,
"New to Tornika?" offers a two-minute walkthrough, I know the game, or Read the rules,
once per device. The walkthrough has eight coach marks on a practice table with no
server, coins or XP; the player really lifts and plays a card in step 2 and taps Last
card in step 7. The rules are three screens in the app (from the Home help button,
Profile and Settings) and a public, indexable page at `/how-to-play` (Arabic),
`/how-to-play/fr` and `/how-to-play/en`. Settings has the language, game sounds, How to
play and About; About shows the version and the designer credit with Visit website. The
credit "Designed & built by Mohamed Abdellahi Haibelty" links to his website from the
splash, Settings, About, the desktop frame and the rules page.

Tables run on the server: a host creates a private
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

Coins are play money held by accounts (never by guests). A new account receives 10,000
once. Each UTC day a player can collect a daily bonus (1,000 on day 1 of a streak, 500
more for each consecutive day, 3,500 from day 7; a missed day restarts the streak) and,
while below 500, 2,000 rescue coins. The first launch of a day greets the player with
the bonus. The wallet chip on Home shows the balance; the wallet lists every movement
with its reason. A private table can be Friendly or staked (a multiple of 100 from 100
to 1,000,000): only accounts that can cover the stake may sit; every stake locks when
the cards are dealt, the pot shows on the table, and the winners are paid once at the
end (1v1: both stakes; 2v2: each winner their stake back plus one opponent's). Leave
forfeits the stake (a winner who left gets nothing and their share is burned); a
disconnect never does. Leave on a staked table names the amount at risk.

Seated players can talk and see who is speaking, muted or away. Spectators listen and
have their own chat unless the host merges it with the table chat. Messages appear over
the sender's avatar. The chat sheet offers reactions, starter stickers and recent history.
Players can mute, block or report someone from their avatar. Silent mode turns off the
microphone and game sounds and opens the chat keyboard. Holding its toggle also mutes
incoming voice.

Friends can add each other by username, by scanning a short-lived QR code, or from a
player card at a table. Requests and invitations arrive as small cards. The Friends
tab shows online, in a match, and last-seen states. Blocking someone removes the
friendship and stops new requests and invitations in both directions.

Accepted friends can send each other 100 to 10,000 coins in steps of 100. The sender
needs an account at least three days old and ten finished matches with other players.
The daily sending limit is 10,000 coins and resets at UTC midnight. The receiver sees a
live receipt and both players can see the transfer in their wallet history.

Tornika installs as a standalone app. Android offers installation after the first
finished match. The iPhone guide in Profile and Settings shows how to add Tornika to
the Home Screen. The installed app supports notifications. The Safari tab is recommended
for playing with voice. Home can open offline with online actions disabled. A waiting
version offers a restart between matches.

Signed-in players can enable notifications from Profile or Friends and manage them in
Settings. Table invitations open their table. Friend requests and coin receipts open
Friends. The live account connection handles these events when the app is open.

Quick play groups signed-in players who choose the same mode and stake. In 2v2,
friends can be partners. The server plays a timed-out turn after 30 seconds. After
20 seconds of searching, the player can keep waiting or play a free match against
labelled bots. Practice leaves coins and progression intact.

Every finished match between people moves each signed-in player forward. A finished
match gives 10 XP and a win 15 more. Level L to L+1 takes 100 × L more XP. Reaching
level 5, 10, 15 and 20 unlocks the Sage frame, the Midnight card back, the Night frame
and the Gold frame. Each UTC day brings three missions from a pool of six (win with a
Valet as the last card, counter an Ace attack, play 3 matches, win 2 matches, finish a
staked match, win a 2v2 match). Each completed mission pays 500 coins once. Seven
achievements unlock once each: first win, 10 wins, 100 wins, surviving a 4-Ace chain,
winning at a 100,000 table, a 7-day bonus streak and 10 friends. Practice games, matches
against bots only, guests, and players who pressed Leave never count.

Profile shows the level, the XP bar, wins, win rate, biggest pot and badges. Missions &
badges lists today's missions and when new ones arrive. The results sheet shows the XP
gained beside the coins and each mission the match completed. A level-up card and
badge toasts follow. The daily greeting lists today's missions. Player cards show the
same stats and badges.

The Leaderboard tab shows this week's coins won from staked matches (resetting Monday
00:00 UTC) and all-time wins, globally or among friends, with the player's own rank
pinned. A Settings switch, on by default, lets a player leave every board.

The Shop sells card backs (15,000 coins) and frames (10,000 coins). Ember waits for
level 55. An item is paid for once, and never when a level already unlocked it. Owned
items are worn from the Shop or Edit profile. Other players see a player's card back
on that player's cards at the table, and their frame on the player card and profile.
Table themes and sticker packs show "Coming soon" until their art exists.

## Planned

- **The game**: the full Tornika rules enforced by the server, in 1v1 and 2v2; every
  misplay allowed and penalized as at a real table.
- **Table polish**: practice against bots from the walkthrough's last step; the credit on the
  Privacy page and the admin sidebar, and Privacy and licences links on About, once
  those pages exist.
- **Accounts**: play at once as a guest, or sign in with Google or a passkey (no password: it cannot be hashed safely within the free plan's CPU limit), and pick a username as a public handle;
  upgrade a guest without losing anything; recovery through the linked Google account
  or passkey, no email.
- **Shop art**: table themes and sticker packs, and final art for the card backs and
  frames (today tinted and gradient placeholders).
- **Care**: moderation tools for the owner, account deletion, and a privacy page.
- **Languages and access**: Arabic, French and English complete at launch; WCAG 2.2 AA;
  suits by shape and colour, an optional four-colour deck, reduced motion.

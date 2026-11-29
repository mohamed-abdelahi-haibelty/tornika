# Design System

The approved design ("night table": deep slate ground, parchment ink, one copper accent,
sage for voice and turn direction, serif type, seigaiha waves in the corners) as code.
Screens are built from these pieces; they never invent their own colours or sizes.

## Tokens

- `apps/web/src/styles/tokens.css` is the design's token file, copied unchanged (only the
  font import path differs). Its `@theme` block is the whole Tailwind theme:
  `apps/web/src/styles/theme-reset.css` removes Tailwind's default palette first, so
  only design colours exist as utilities (`bg-surface`, `text-copper-text`,
  `border-line-2`, `fill-suit-red`).
- `apps/web/src/styles/tokens.json` holds the same values for tests;
  `design-tokens.test.ts` fails if the two differ.
- Type scale: `text-caption` 12.5 · `text-small` 13.5 · `text-body` 16 · `text-body-lg` 17
  · `text-title` 19 · `text-h2` 24 · `text-h1` 34 · `text-hero` 44 px. A design size that
  is off the scale (for example 15.5 px) uses the nearest token.
- Spacing is a 4 px base, so `h-13` is 52 px and quarter steps work (`h-31.25` = 125 px).
- Radii: `rounded-xs` 5 (card back) · `sm` 7 (card face) · `md` 12 · `lg` 14 · `xl` 18 ·
  `2xl` 26 · `rounded-table` 38.
- Shadows: `shadow-card`, `shadow-sheet`, `shadow-glow-copper|sage|red`.
- Motion: easings `ease-spring` and `ease-out`; durations are CSS variables
  (`duration-(--duration-play)`). Under `prefers-reduced-motion` every animation and
  transition is cut to 1 ms.
- One dark theme only; there is no light theme.

### Rules (enforced by `style-rules.test.ts`)

- No raw hex colours and no arbitrary pixel classes (`w-[86px]`) in `src/components/`
  or `src/features/`. Positions computed from the design geometry (the hand fan, the
  piles) are inline styles with their constants named in one place.
- App chrome uses logical directions only (`ms-`, `pe-`, `start-`, `end-`, `text-start`).
  The table uses physical positions on purpose and sits in `TableContainer`
  (`dir="ltr"`), so it never mirrors.
- Merge classes with `cn` from `@/lib/utils`; it knows the design's type scale, so
  `text-caption` and `text-ink` do not cancel out.

## Fonts

EB Garamond (400–700) and Cormorant Garamond (600/700, with italics for the wordmark)
for Latin text, and Thmanyah Serif Text (400/500/700) and Thmanyah Serif Display (700)
for Arabic, self-hosted as woff2 in `apps/web/src/styles/fonts/` with
`font-display: swap`. The Thmanyah faces declare only the Arabic Unicode range, so Latin
characters in Arabic text stay in Garamond. Next.js bundles the files, so no font is
fetched from a third party. The Garamond licences (SIL Open Font License 1.1) are next to
their files. Arabic text uses Thmanyah Serif Text, and Thmanyah Serif Display for
`font-display`, through `:lang(ar)`.

## Components

| Where                                               | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/components/ui/` (shadcn/ui on Radix, restyled) | `Button` (primary, danger, secondary, ghost; `app` 52 high, `bar` 44, `sm`, `icon`; disabled; `loading`), `Sheet` (bottom only, grab handle), `Dialog` (+ `DialogIcon`), `AlertDialog`, `Toaster` (Sonner), `Alert` (red top banner), `Tabs`, `ToggleGroup` (segmented control), `Toggle` (pill), `Badge` (tags copper/dark/red/green and the seat `chip`), `Input` (focus, `valid`, `error`, disabled), `Avatar` (team ring, glow/talk/hit, dim), `Progress`, `Switch`, `Slider` |
| `src/components/`                                   | `Backdrop` (night gradient, seigaiha corners, sheen), `CoinAmount` and `CoinIcon`, `WalletChip`, `Panel`, `ListGroup` and `ListRow`                                                                                                                                                                                                                                                                                                                                               |
| `src/features/table/components/`                    | `Card` (52 faces, back with four tints, sizes, lifted/new/misplay), `Hand` (fan of 1–6, strip above 6), `Pile`, `SuitSymbol`, `SuitBadge`, `SeatAvatar`, `MicChip`, `Pot`, `ChatBubble`, `TableContainer`                                                                                                                                                                                                                                                                         |
| `src/lib/`                                          | `characters.ts` (the 15 characters and their six expressions; names are placeholders, renamed here only), `locale.ts` (`ar`/`fr`/`en`, direction, `applyLocale`)                                                                                                                                                                                                                                                                                                                  |

Composite pieces that belong to one screen (table header and bottom bar, tab bar, turn
ring and pill, drop zone, suit picker, Last card button, attack banner, reactions tray,
turn timer, coach marks, rules sections, avatar picker, code boxes, admin table, credit
link) are built with their screens from these parts.

Notes for screen work:

- Text is passed in as props until the message catalogues exist; no component holds a
  user-visible string. Card labels read like "Valet Cœur" (English and French) and
  «فالي كير» (Arabic) and never hint whether a card can be played.
- Coin amounts always render through `CoinAmount`: Western digits in every locale, the
  locale's grouping, inside an LTR isolate.
- Radix components that depend on direction (Slider, Tabs and ToggleGroup keyboard
  order) read it from `Direction.Provider` (`radix-ui`); wrap the screen in it with the
  locale's direction.
- `Backdrop` sits first inside a `relative isolate` container.
- Four-colour suits (`palette="four"` on `SuitSymbol` and `SuitBadge`) borrow `team-b`
  and `sage` and stay behind `flags.fourColourDeck` (off) until four-colour art and
  colours exist. Card faces have only the two-colour art.

## Assets

- Cards: `apps/web/public/cards/<rank>_<suit>.webp` (240 × 350) and `card_back.webp`.
- Characters: `apps/web/public/characters/<key>-<0..5>.webp` (256 px); expressions 0
  neutral, 1 talking, 2 laughing, 3 surprised, 4 smug, 5 annoyed.
- App icons and social preview: `apps/web/public/icons/` (favicon and Apple touch icon
  are wired in the root layout).
- Icons: `lucide-react`, plus the design's coin glyph and suit shapes inline.

## Component gallery

`/dev/components` shows every component in every state, with `?lang=ar|fr|en` and
`?open=sheet|dialog|alert|toast`. `next dev` always serves it; the Worker serves `/dev/*`
only when `E2E=1` (local e2e runs), so staging and production answer 404. The e2e spec
`tests/e2e/design-system.spec.ts` checks it, and the axe sweep covers it in `ar` and
`en` with dialogs open.

/** Product values shared by the web app and the server. */
export const PRODUCT_NAME = "Tornika";

/**
 * Feature flags shared by both apps: a broken or unfinished area is switched off here,
 * without a code change anywhere else.
 */
export const FLAGS: Readonly<{
  iosHaptics: boolean;
  spectatorAudio: boolean;
  quickPlay: boolean;
  push: boolean;
  shop: boolean;
}> = {
  /** Haptic feedback on iPhone (the vibration API is missing there; a fallback is planned). */
  iosHaptics: false,
  /** Spectators hear the table's voice. */
  spectatorAudio: true,
  /** Quick play against strangers at a stake tier. */
  quickPlay: true,
  /** Web Push notifications. */
  push: true,
  /** The cosmetics shop. */
  shop: true,
};

/** Size limits at the boundaries (security-privacy: message limits). */
export const LIMITS = {
  /** Largest JSON body the API accepts, in bytes. */
  jsonBodyBytes: 4096,
  /** Largest socket message, in UTF-8 bytes, both directions. */
  socketMessageBytes: 4096,
  /** Largest `voice.offer` / `voice.answer` message: SDP runs to several kilobytes. */
  voiceSignalBytes: 16_384,
  /** Chat message length, in characters. */
  chatChars: 200,
  /** Display names (guest names and usernames), in characters. */
  nameChars: 20,
  /** Spectators per table (S1). */
  spectators: 8,
  /** Emoji reactions in the fixed set (Interpretation 3). */
  reactions: 6,
  /** Events in one `events` message. */
  eventsPerMessage: 64,
} as const;

/** Private-table stakes (Interpretation 14): Friendly, or a whole multiple of `step`. */
export const PRIVATE_STAKE = { min: 100, max: 1_000_000, step: 100 } as const;

/** Table codes (data model): 6 characters from this alphabet (no I, L, O, 0, 1). */
export const TABLE_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const TABLE_CODE_LENGTH = 6;

/** Quick-play stake tiers (P21). */
export const STAKE_TIERS = [500, 1_000, 5_000, 25_000, 100_000] as const;

/** Coin amounts (P7, P23, P24, P28, Interpretations 12 and 13). */
export const COINS = {
  /** Granted once on an account's first sign-in. */
  starting: 10_000,
  /** Daily bonus: `first` on day 1 of a streak, + `step` per consecutive UTC day, capped at `max` (day 7 on). */
  dailyBonus: { first: 1_000, step: 500, max: 3_500 },
  /** Rescue: once per UTC day while the balance is below `below`. */
  rescue: { amount: 2_000, below: 500 },
  /** Transfers to friends. */
  transfer: {
    minAmount: 100,
    step: 100,
    dailyCap: 10_000,
    minAccountAgeDays: 3,
    minFinishedMatches: 10,
  },
} as const;

/** What a coin movement is for (data model: `ledger_txn.kind`); the wallet history labels each. */
export const LEDGER_TXN_KINDS = [
  "start_grant",
  "daily_bonus",
  "rescue",
  "stake_lock",
  "payout",
  "forfeit",
  "transfer",
  "purchase",
  "mission_reward",
  "admin_correction",
  "account_closure",
] as const;

/** Progression (Interpretations 6 and 7). Level L → L+1 needs `levelStep × L` more XP. */
export const PROGRESSION = {
  xpPerMatch: 10,
  xpWinBonus: 15,
  levelStep: 100,
  missionsPerDay: 3,
  missionReward: 500,
} as const;

/** The daily mission pool (Interpretation 7); the phone names each with a catalogue key. */
export const MISSION_KEYS = [
  "valet_win",
  "counter_ace",
  "play_3",
  "win_2",
  "staked_finish",
  "win_2v2",
] as const;

/** The achievements (Interpretation 9), in badge order. */
export const ACHIEVEMENT_KEYS = [
  "first_win",
  "wins_10",
  "wins_100",
  "four_aces",
  "big_table",
  "streak_7",
  "friends_10",
] as const;

/** Shop prices in coins (Interpretation 10). */
export const SHOP_PRICES = {
  avatar: 5_000,
  frame: 10_000,
  cardBack: 15_000,
  tableTheme: 25_000,
  stickerPack: 5_000,
} as const;

/**
 * The cosmetics catalogue (P35, data model: `owned_item`). `free` items everyone owns from
 * the start (the defaults); `unlockLevel` grants the item free on reaching that level (the
 * owner's level ladder) and it can be bought before; `requiresLevel` keeps it out of the
 * shop until then. Table themes and sticker packs wait for their art (owner, 2026-11-28).
 */
export const SHOP_ITEM_IDS = [
  "back-classic",
  "back-midnight",
  "back-sage",
  "back-ember",
  "frame-copper",
  "frame-sage",
  "frame-night",
  "frame-gold",
] as const;
export type ShopItemId = (typeof SHOP_ITEM_IDS)[number];
export type ShopItemKind = "cardBack" | "frame";

export interface ShopItem {
  id: ShopItemId;
  kind: ShopItemKind;
  price: number;
  free?: true;
  unlockLevel?: number;
  requiresLevel?: number;
}

export const SHOP_ITEMS: readonly ShopItem[] = [
  { id: "back-classic", kind: "cardBack", price: 0, free: true },
  { id: "back-midnight", kind: "cardBack", price: SHOP_PRICES.cardBack, unlockLevel: 10 },
  { id: "back-sage", kind: "cardBack", price: SHOP_PRICES.cardBack },
  { id: "back-ember", kind: "cardBack", price: SHOP_PRICES.cardBack, requiresLevel: 55 },
  { id: "frame-copper", kind: "frame", price: 0, free: true },
  { id: "frame-sage", kind: "frame", price: SHOP_PRICES.frame, unlockLevel: 5 },
  { id: "frame-night", kind: "frame", price: SHOP_PRICES.frame, unlockLevel: 15 },
  { id: "frame-gold", kind: "frame", price: SHOP_PRICES.frame, unlockLevel: 20 },
];

/** The item worn when nothing else is equipped. */
export const DEFAULT_ITEMS = { frame: "frame-copper", cardBack: "back-classic" } as const;

/** Timers in milliseconds (P15, P18, P21, Interpretations 3 and 17, security-privacy). */
export const TIMERS = {
  /** A disconnected seat is played by the bot after this long. */
  reconnectGraceMs: 60_000,
  /** The same grace in local test runs only (`E2E=1`); never in production. */
  e2eReconnectGraceMs: 3_000,
  /** Quick-play turn limit; the bot plays the turn on timeout. */
  quickPlayTurnMs: 30_000,
  /** Quick play offers a bot practice game after this long without a match. */
  quickPlayBotOfferMs: 20_000,
  /**
   * A bot-played seat "thinks" a random time in this range before each move, so people can
   * follow (task 047 section 4: 0.8–1.3 s).
   */
  botThinkMinMs: 800,
  botThinkMaxMs: 1_300,
  /** Interpretation 15: with every human gone this long, the bots play the match out. */
  allAwayPlayoutMs: 30 * 60_000,
  /** Table storage is deleted this long after the table empties. */
  emptyTableDeleteMs: 30 * 60_000,
  /** A chat bubble shows over the sender's avatar for this long. */
  chatBubbleMs: 4_000,
  /** An emoji reaction floats for this long. */
  reactionMs: 2_000,
} as const;

/** Abuse limits (security-privacy). Each is `count` per `windowMs`. */
export const RATE_LIMITS = {
  socketMessages: { count: 20, windowMs: 1_000 },
  /** Chat: 1 per second with a burst of 5. */
  chat: { perSecond: 1, burst: 5 },
  tableJoinPerIp: { count: 30, windowMs: 10 * 60_000 },
  tableCreate: { count: 10, windowMs: 60 * 60_000 },
  /** Google or passkey sign-in, per IP (security-privacy: Authentication and Sessions). */
  signIn: { count: 5, windowMs: 15 * 60_000 },
  /** New accounts, per IP hash and per device hash. */
  signUp: { count: 3, windowMs: 24 * 60 * 60_000 },
  /** New guest (anonymous) users, per IP: as loose as joining tables. */
  guestCreate: { count: 30, windowMs: 10 * 60_000 },
} as const;

/** Name rules (Interpretations 2 and 18). */
export const NAMES = {
  guest: { min: 2, max: 20 },
  username: { min: 3, max: 20 },
  /** Refused as usernames, ignoring case; their Arabic forms live with the server's rules. */
  reserved: ["admin", PRODUCT_NAME.toLowerCase(), "moderator", "support", "system"],
} as const;

/** The 15 characters, all free for everyone (Interpretation 5); their names live in the app. */
export const AVATARS = [
  "yuki",
  "seira",
  "mika",
  "riku",
  "nara",
  "zuri",
  "amara",
  "theo",
  "kai",
  "jalen",
  "noor",
  "ren",
  "sol",
  "ines",
  "jun",
] as const;

/** The avatar of a new profile: the first of the free characters. */
export const DEFAULT_AVATAR = AVATARS[0];

/** The interface languages; Arabic first and the default. */
export const LANGUAGES = ["ar", "fr", "en"] as const;

/** Sessions: 30 days, extended at most once a day while the player keeps coming back. */
export const SESSION = { expiresInS: 30 * 24 * 60 * 60, updateAgeS: 24 * 60 * 60 } as const;

/** Chat history kept while the table lives (P18). */
export const CHAT_HISTORY = 100;

/** The six table reactions from the design. */
export const CHAT_REACTIONS = ["😂", "👏", "🔥", "😮", "😠", "❤️"] as const;
/** Starter stickers use the free character's approved expression artwork. */
export const STARTER_STICKERS = [
  "neutral",
  "laughing",
  "surprised",
  "talking",
  "smug",
  "annoyed",
] as const;
export const CHAT_HISTORY_BATCH = 4;

/**
 * The 15 original characters. Names are placeholders (open question 10): rename them here
 * only. Yuki is the player's default.
 */
export const CHARACTERS = [
  { key: "yuki", name: "Yuki" },
  { key: "seira", name: "Seira" },
  { key: "mika", name: "Mika" },
  { key: "riku", name: "Riku" },
  { key: "nara", name: "Nara" },
  { key: "zuri", name: "Zuri" },
  { key: "amara", name: "Amara" },
  { key: "theo", name: "Theo" },
  { key: "kai", name: "Kai" },
  { key: "jalen", name: "Jalen" },
  { key: "noor", name: "Noor" },
  { key: "ren", name: "Ren" },
  { key: "sol", name: "Sol" },
  { key: "ines", name: "Ines" },
  { key: "jun", name: "Jun" },
] as const;

export type CharacterKey = (typeof CHARACTERS)[number]["key"];

export function isCharacterKey(value: unknown): value is CharacterKey {
  return CHARACTERS.some((c) => c.key === value);
}

/** A character's display name (placeholders, open question 10). */
export function characterName(key: CharacterKey): string {
  return CHARACTERS.find((c) => c.key === key)?.name ?? key;
}

/** Expression index: 0 neutral · 1 talking · 2 laughing · 3 surprised · 4 smug · 5 annoyed. */
export const EXPRESSIONS = [
  "neutral",
  "talking",
  "laughing",
  "surprised",
  "smug",
  "annoyed",
] as const;
export type Expression = (typeof EXPRESSIONS)[number];

export function avatarSrc(key: CharacterKey, expression: Expression = "neutral"): string {
  return `/characters/${key}-${String(EXPRESSIONS.indexOf(expression))}.webp`;
}

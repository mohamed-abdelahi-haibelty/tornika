import { describe, expect, it } from "vitest";
import {
  ACE,
  DECK_SIZE,
  JACK,
  NINE,
  RANK_NAMES,
  SEVEN,
  SUIT_NAMES,
  cardOf,
  fullDeck,
  isAce,
  isJack,
  isSevenOrNine,
  rankOf,
  suitOf,
} from "./cards";

describe("cards", () => {
  it("Terms: a card is suit × 13 + rank index, and round-trips", () => {
    for (let card = 0; card < DECK_SIZE; card++) {
      expect(cardOf(suitOf(card), rankOf(card))).toBe(card);
    }
    expect(cardOf(3, JACK)).toBe(49);
    expect(suitOf(49)).toBe(3);
    expect(rankOf(49)).toBe(JACK);
  });

  it("Terms: the deck has 52 unique cards with exactly one Ace per suit", () => {
    const deck = fullDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck).size).toBe(52);
    expect(deck.filter(isAce).map(suitOf)).toEqual([0, 1, 2, 3]);
  });

  it("Terms: classifies Aces, Valets and the sleep ranks 7 and 9", () => {
    const deck = fullDeck();
    expect(deck.filter(isJack)).toEqual([0, 1, 2, 3].map((s) => cardOf(s as 0, JACK)));
    expect(deck.filter(isSevenOrNine).map(rankOf)).toEqual([
      SEVEN,
      NINE,
      SEVEN,
      NINE,
      SEVEN,
      NINE,
      SEVEN,
      NINE,
    ]);
    expect(isAce(cardOf(2, ACE))).toBe(true);
    expect(isAce(cardOf(2, JACK))).toBe(false);
  });

  it("Terms: French names for ranks and suits", () => {
    expect(RANK_NAMES[ACE]).toBe("As");
    expect(RANK_NAMES[SEVEN]).toBe("7");
    expect(RANK_NAMES.slice(JACK)).toEqual(["Valet", "Dame", "Roi"]);
    expect(SUIT_NAMES).toEqual(["Carreau", "Trèfle", "Pique", "Cœur"]);
  });
});

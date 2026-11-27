import { apply, card, type GameState, NO_RANDOMNESS, scenario } from "@tornika/engine";

/**
 * The first-launch walkthrough: eight coach marks on a local practice table (2v2, no
 * server, no coins, no XP). Seats: you 0, Mika 1 (right, next in turn), Seira 2 (your
 * partner, top), Riku 3 (left). Every position is built by the engine, so what the
 * walkthrough shows is a position the real game can reach.
 */

export type StepKind =
  "match" | "lift" | "valet" | "attack" | "sleep" | "draw" | "lastCard" | "ready";

/** The players at the practice table (characters), by seat; seat 0 is the player's own. */
export const PRACTICE_SEATS = { 1: "mika", 2: "seira", 3: "riku" } as const;

export interface WalkStep {
  kind: StepKind;
  state: GameState;
  /** A gesture the player must make before the walkthrough moves on (steps 2 and 7). */
  gesture?: "play" | "lastCard";
  /** What the coach card's example row shows: a card, then cards marked allowed or not. */
  example?: {
    top: string; /** `"back"` is a face-down card. */
    options: readonly { code: string; ok: boolean | null }[];
  };
  /** Where the spotlight falls. */
  spotlight: "pile" | "hand" | "picker" | "attack" | "sleeper" | "drawPile" | "lastCard" | null;
  /** The coach card's place: under the table, or at the top so the hand stays visible. */
  coach: "bottom" | "top" | "centre";
}

const OTHERS = { 1: "4H 10S QC 3C", 2: "6S 8S 10D 2H KD", 3: "3S 4S 6D 10H QH" };

function hands(you: string, others: Partial<Record<1 | 2 | 3, string>> = {}): string[] {
  const all = { ...OTHERS, ...others };
  return [you, all[1], all[2], all[3]];
}

/** Match the top card: 5 of Carreau on top; a Carreau, a 5 or a Valet may follow (R3.1). */
const matching = scenario({
  mode: "2v2",
  turnSeat: 0,
  hands: hands("2D 5S JH 9S KC"),
  top: "5D",
  under: "3D",
});

/** You played the 7 of Carreau on the 7 of Trèfle: Mika sleeps, Seira plays (R7.1, R7.3). */
const sleeping = (() => {
  const before = scenario({
    mode: "2v2",
    turnSeat: 0,
    hands: hands("7D 2C KS 8H 4D"),
    top: "7C",
  });
  const result = apply(before, { type: "PlayCard", seat: 0, card: card("7D") }, NO_RANDOMNESS);
  if ("error" in result) throw new Error(`the sleep step is not a legal play: ${result.error}`);
  return result.state;
})();

export const WALKTHROUGH: readonly WalkStep[] = [
  {
    kind: "match",
    state: matching,
    example: {
      top: "5D",
      options: [
        { code: "2D", ok: true },
        { code: "5S", ok: true },
        { code: "JH", ok: true },
        { code: "9S", ok: false },
      ],
    },
    spotlight: "pile",
    coach: "bottom",
  },
  { kind: "lift", state: matching, gesture: "play", spotlight: "hand", coach: "top" },
  {
    kind: "valet",
    state: scenario({ mode: "2v2", turnSeat: 0, hands: hands("JC 9H 4C KH"), top: "9D" }),
    spotlight: "picker",
    coach: "bottom",
  },
  {
    // Riku's live Ace attacks you; your own live Ace can counter (R5.1, R5.2).
    kind: "attack",
    state: scenario({
      mode: "2v2",
      turnSeat: 0,
      hands: hands("AH 3H 9C 6C KS"),
      top: "AS",
      under: "8C",
      pendingAttack: 0,
      playedAces: [2],
    }),
    example: {
      top: "AS",
      options: [
        { code: "AH", ok: true },
        { code: "back", ok: null },
        { code: "back", ok: null },
        { code: "back", ok: null },
      ],
    },
    spotlight: "attack",
    coach: "bottom",
  },
  {
    kind: "sleep",
    state: sleeping,
    example: { top: "7D", options: [{ code: "9S", ok: null }] },
    spotlight: "sleeper",
    coach: "bottom",
  },
  {
    // You drew one card and may now play a matching card or pass (R2.2).
    kind: "draw",
    state: scenario({
      mode: "2v2",
      turnSeat: 0,
      hands: hands("8C 2S KH 10C 4C 6H"),
      top: "5D",
      drewThisTurn: true,
    }),
    spotlight: "drawPile",
    coach: "bottom",
  },
  {
    // One card left: call Last card before playing it (R10.1, R10.2).
    kind: "lastCard",
    state: scenario({
      mode: "2v2",
      turnSeat: 0,
      hands: hands("JD", { 1: "4H 10S", 3: "3S 4S 6D" }),
      top: "5D",
    }),
    gesture: "lastCard",
    spotlight: "lastCard",
    coach: "top",
  },
  {
    kind: "ready",
    state: scenario({
      mode: "2v2",
      turnSeat: 0,
      hands: hands("", { 1: "4H 10S 3C", 2: "", 3: "3S 4S" }),
      top: "4D",
    }),
    spotlight: null,
    coach: "centre",
  },
];

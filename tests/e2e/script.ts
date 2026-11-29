import {
  type Action,
  apply,
  createSeededRng,
  firstDealer,
  type GameEvent,
  type GameState,
  isAce,
  legalMoves,
  mayDeclareSuit,
  type Mode,
  newMatch,
  rankOf,
  type Seat,
  suitOf,
} from "@tornika/engine";

/**
 * Plans scripted matches for the e2e specs. The table deals a seeded match from
 * `seed + version × 2` (TableDO `rngFor`), so the same engine here replays exactly what
 * the server will do, and a policy picks each move with full knowledge of the cards.
 */

export interface Step {
  action: Action;
  /** The state before the action (what the acting player's phone shows). */
  before: GameState;
  /** The table's version once the action is applied. */
  version: number;
  events: GameEvent[];
}

export interface Plan {
  seed: number;
  steps: Step[];
  final: GameState;
}

const rngAt = (seed: number, version: number) => createSeededRng((seed + version * 2) >>> 0);

export function dealt(seed: number, mode: Mode): GameState {
  const rng = rngAt(seed, 0);
  return newMatch({ mode, dealerSeat: firstDealer(rng, mode), rng });
}

type Policy = (state: GameState, seat: Seat, seen: Set<GameEvent["type"]>) => Action;

/**
 * The action as the screen sends it: where a play may name a suit (R6.1), the screen
 * always asks, so a planned play without a suit names the card's own.
 */
function asTapped(state: GameState, action: Action): Action {
  if (action.type !== "PlayCard" || action.declareSuit !== undefined) return action;
  const handSize = state.hands[action.seat]?.length ?? 0;
  if (!mayDeclareSuit(state, action.card, handSize)) return action;
  return { ...action, declareSuit: suitOf(action.card) };
}

/**
 * R10.1: a seat (not the turn's) holding one card it has not announced; with
 * `callOffTurn` it taps Last card at once, during the other player's turn.
 */
function offTurnCaller(state: GameState): Seat | null {
  const seat = state.seats.find(
    (s) => s !== state.turnSeat && state.hands[s]?.length === 1 && state.lastCardCalled[s] !== true,
  );
  return seat ?? null;
}

/** Plays `policy` from the seeded deal to a win; `null` if it runs too long. */
export function simulate(
  seed: number,
  mode: Mode,
  policy: Policy,
  maxSteps = 120,
  callOffTurn = false,
): Plan | null {
  let state = dealt(seed, mode);
  const steps: Step[] = [];
  const seen = new Set<GameEvent["type"]>();
  while (state.winner === null) {
    if (steps.length >= maxSteps) return null;
    const caller = callOffTurn ? offTurnCaller(state) : null;
    const chosen: Action =
      caller === null
        ? policy(state, state.turnSeat, seen)
        : { type: "CallLastCard", seat: caller };
    const action = asTapped(state, chosen);
    const result = apply(state, action, rngAt(seed, state.version + 1));
    if ("error" in result) throw new Error(`policy chose a refused action: ${result.error}`);
    for (const event of result.events) seen.add(event.type);
    steps.push({ action, before: state, version: result.state.version, events: result.events });
    state = result.state;
  }
  return { seed, steps, final: state };
}

/** The shortest plan over `seeds` that passes `accept`. */
export function findPlan(
  mode: Mode,
  policy: Policy,
  accept: (plan: Plan) => boolean,
  seeds = 3000,
  callOffTurn = false,
): Plan {
  let best: Plan | null = null;
  for (let seed = 1; seed <= seeds; seed++) {
    const plan = simulate(seed, mode, policy, 120, callOffTurn);
    if (plan !== null && accept(plan) && (best === null || plan.steps.length < best.steps.length)) {
      best = plan;
    }
  }
  if (best === null) throw new Error("no seed gives the scripted match");
  return best;
}

const isSleepRank = (card: number) => rankOf(card) === 6 || rankOf(card) === 8;
const plays = (moves: Action[]) =>
  moves.filter((m): m is Extract<Action, { type: "PlayCard" }> => m.type === "PlayCard");

/** The move every policy makes first: call Last card, answer an attack, or nothing. */
function obligatory(state: GameState, seat: Seat, moves: Action[]): Action | null {
  const call = moves.find((m) => m.type === "CallLastCard");
  if (call !== undefined) return call;
  if (state.pendingAttack === seat) {
    return plays(moves).find((m) => m.declareSuit === undefined) ?? { type: "Draw", seat };
  }
  return null;
}

function ordinary(seat: Seat, moves: Action[]): Action {
  const play =
    plays(moves).find((m) => m.declareSuit === undefined) ?? plays(moves)[0] ?? undefined;
  if (play !== undefined) return play;
  return moves.find((m) => m.type === "Draw") ?? { type: "Pass", seat };
}

/**
 * Journey 1 (1v1): one deliberate misplay, a sleep, a suit change, Last card calls, then
 * play to a win.
 */
export const journeyOnePolicy: Policy = (state, seat, seen) => {
  const moves = legalMoves(state, seat);
  const forced = obligatory(state, seat, moves);
  if (forced !== null) return forced;
  const hand = state.hands[seat] ?? [];
  const legal = new Set(plays(moves).map((m) => m.card));
  if (!seen.has("MisplayPenalized") && state.version >= 2 && hand.length >= 3) {
    const wrong = hand.find((card) => !legal.has(card) && !isAce(card) && rankOf(card) !== 10);
    if (wrong !== undefined) return { type: "PlayCard", seat, card: wrong };
  }
  if (!seen.has("PlayerSlept")) {
    const sleep = plays(moves).find((m) => isSleepRank(m.card) && m.declareSuit === undefined);
    if (sleep !== undefined) return sleep;
  }
  if (!seen.has("SuitDeclared")) {
    const change = plays(moves).find(
      (m) => m.declareSuit !== undefined && m.declareSuit !== state.requiredSuit,
    );
    if (change !== undefined) return change;
  }
  return ordinary(seat, moves);
};

/**
 * Table v2 (1v1): pairs are chained whenever possible (R15), and the free card that
 * follows is a plain card when one is held; otherwise the ordinary policy.
 */
export const pairPolicy: Policy = (state, seat) => {
  const moves = legalMoves(state, seat);
  const forced = obligatory(state, seat, moves);
  if (forced !== null) return forced;
  const pair = plays(moves).find(
    (m) =>
      !state.openPlay &&
      (isSleepRank(m.card) || isAce(m.card)) &&
      rankOf(m.card) === state.requiredRank &&
      m.declareSuit === undefined,
  );
  if (pair !== undefined) return pair;
  if (state.openPlay) {
    const plain = plays(moves).find(
      (m) => !isSleepRank(m.card) && !isAce(m.card) && rankOf(m.card) !== 10,
    );
    if (plain !== undefined) return plain;
  }
  return ordinary(seat, moves);
};

/** Journey 2 (2v2): Aces are played and countered whenever possible. */
export const aceChainPolicy: Policy = (state, seat) => {
  const moves = legalMoves(state, seat);
  const forced = obligatory(state, seat, moves);
  if (forced !== null) return forced;
  const ace = plays(moves).find((m) => isAce(m.card) && m.declareSuit === undefined);
  return ace ?? ordinary(seat, moves);
};

/** The longest run of Aces in one attack (AttackStarted, then each AttackPassed). */
export function longestAceChain(plan: Plan): number {
  let longest = 0;
  let chain = 0;
  for (const step of plan.steps) {
    for (const event of step.events) {
      if (event.type === "AttackStarted") chain = 1;
      if (event.type === "AttackPassed") chain += 1;
      if (event.type === "AttackResolved") chain = 0;
      longest = Math.max(longest, chain);
    }
  }
  return longest;
}

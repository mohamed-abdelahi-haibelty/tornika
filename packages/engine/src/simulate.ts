import { apply } from "./apply";
import { chooseBotAction, createBotMemory, rememberEvents, type BotMemory } from "./bot";
import { project, projectEvent } from "./project";
import { createSeededRng } from "./rng";
import type { Mode } from "./seats";
import { firstDealer, newMatch } from "./setup";
import type { GameState } from "./state";

export interface SimulatedMatch {
  state: GameState;
  /** Accepted actions. */
  steps: number;
  misplays: number;
}

/**
 * Plays one seeded match with a bot in every seat, each deciding from its own projection
 * and memory of public events (Invariant 18). Stops at a win or after `maxSteps`.
 * Throws if a bot's action is refused, which would be a bot or engine bug.
 */
export function simulateMatch(mode: Mode, seed: number, maxSteps = 5_000): SimulatedMatch {
  const rng = createSeededRng(seed);
  let state = newMatch({ mode, dealerSeat: firstDealer(rng, mode), rng });
  let memories: BotMemory[] = state.seats.map((seat) => createBotMemory(project(state, seat)));
  let steps = 0;
  let misplays = 0;
  while (state.winner === null && steps < maxSteps) {
    const seat = state.turnSeat;
    const memory = memories[seat] ?? { seenAces: [] };
    const action = chooseBotAction({ projection: project(state, seat), memory }, rng);
    if (action === null) throw new Error(`the bot at S${String(seat)} had nothing to do`);
    const result = apply(state, action, rng);
    if ("error" in result) throw new Error(`a bot action was refused: ${result.error}`);
    const { events } = result;
    state = result.state;
    steps++;
    misplays += events.filter((event) => event.type === "MisplayPenalized").length;
    memories = state.seats.map((viewer) =>
      rememberEvents(
        memories[viewer] ?? { seenAces: [] },
        events.map((event) => projectEvent(event, viewer)),
      ),
    );
  }
  return { state, steps, misplays };
}

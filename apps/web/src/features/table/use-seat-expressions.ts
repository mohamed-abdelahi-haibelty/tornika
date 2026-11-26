import { useEffect, useRef, useState } from "react";
import type { Expression } from "@/lib/characters";
import type { ProjectedEvent, Seat } from "./store";

/** How long an event's expression shows before the face returns to neutral (game-ux). */
export const EXPRESSION_MS = 3_000;

type Faces = Partial<Record<Seat, Expression>>;

/**
 * The faces an update calls for (game-ux "Seat expressions"): surprised when attacked,
 * smug after an attack lands or a Last card call, annoyed after a misplay or when put to
 * sleep, laughing for the winning team. `attacker` is who sent the current attack.
 */
export function expressionsFor(
  events: readonly ProjectedEvent[],
  attacker: Seat | null,
): { faces: Faces; attacker: Seat | null } {
  const faces: Faces = {};
  let by = attacker;
  for (const event of events) {
    switch (event.type) {
      case "AttackStarted":
      case "AttackPassed":
        faces[event.target] = "surprised";
        by = event.by;
        break;
      case "AttackResolved":
        if (by !== null) faces[by] = "smug";
        by = null;
        break;
      case "LastCardCalled":
        faces[event.seat] = "smug";
        break;
      case "MisplayPenalized":
      case "PlayerSlept":
        faces[event.seat] = "annoyed";
        break;
      case "MatchWon":
        for (const seat of [0, 1, 2, 3] as const) {
          if (seat % 2 === event.team % 2) faces[seat] = "laughing";
        }
        break;
      case "CardPlayed":
      case "CardsDrawn":
      case "SuitDeclared":
      case "PileRecycled":
      case "TurnChanged":
        break;
    }
  }
  return { faces, attacker: by };
}

/** Each seat's face now: the event's expression for 3 s, then neutral. */
export function useSeatExpressions(events: readonly ProjectedEvent[]): Faces {
  const [faces, setFaces] = useState<Faces>({});
  const attacker = useRef<Seat | null>(null);
  useEffect(() => {
    const next = expressionsFor(events, attacker.current);
    attacker.current = next.attacker;
    if (Object.keys(next.faces).length === 0) return;
    setFaces((current) => ({ ...current, ...next.faces }));
    const timer = setTimeout(() => {
      setFaces((current) => {
        const kept: Faces = {};
        for (const seat of [0, 1, 2, 3] as const) {
          const face = current[seat];
          if (face !== undefined && !(seat in next.faces)) kept[seat] = face;
        }
        return kept;
      });
    }, EXPRESSION_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [events]);
  return faces;
}

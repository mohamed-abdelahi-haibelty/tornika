import { type Effect, playEffect } from "@/lib/audio";
import { haptic } from "@/lib/haptics";
import type { AnimationJob, AnimationKind } from "./animation-queue";
import type { Projection } from "./store";

/** The sound each animation starts with (the turn glow and suit flip ride on the play). */
const SOUND: Record<AnimationKind, Effect | null> = {
  deal: "deal",
  play: "place",
  draw: "draw",
  misplay: "draw",
  sleep: "sleep",
  attack: "attack",
  counter: "attack",
  suit: null,
  turn: null,
  win: "win",
};

/**
 * Sound and haptic for an animation as it starts, so all three cues stay together. Only
 * events about this player's own seat vibrate (attacked, penalised); others never do.
 * Own taps vibrate in the tap itself (`haptic(…, "tap")` in the hand), not here.
 */
export function startEffects(job: AnimationJob, viewer: Projection["viewer"] | null): void {
  const sound = SOUND[job.kind];
  if (sound !== null) playEffect(sound);
  const event = job.event;
  if (event === undefined) return;
  if (event.type === "AttackStarted" || event.type === "AttackPassed") {
    haptic("attacked", event.target === viewer ? "self" : "remote");
  }
  if (event.type === "MisplayPenalized") {
    haptic("misplay", event.seat === viewer ? "self" : "remote");
  }
}

import { DWELL, FAST_FACTOR } from "../animation-queue";

/** How the pile's top card arrives: under a flight drawn by the animation layer. */
export type LandKind = "remote" | "own" | "misplay";

/** The CSS keyframes per landing (`motion.css`): hidden until the flight lands, then settle. */
export const LAND_ANIMATION: Record<LandKind, string> = {
  remote: "tk-land-remote",
  own: "tk-land-own",
  misplay: "tk-land-misplay",
};

/**
 * Which landing a pile card plays, from its job's length: another player's showcase
 * (1.55 s), this phone's own play (0.56 s) or a misplay (0.65 s), at either speed.
 */
export function landKind(duration: number): LandKind {
  const matches = (base: number) =>
    [1, FAST_FACTOR].some((speed) => Math.abs(duration - base * speed) < 1);
  if (matches(DWELL.misplay)) return "misplay";
  if (matches(DWELL.ownPlay)) return "own";
  return "remote";
}
